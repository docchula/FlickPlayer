import {ComponentFixture, TestBed, fakeAsync, tick} from '@angular/core/testing';
import {ActivatedRoute, convertToParamMap, provideRouter, Router} from '@angular/router';
import {Analytics} from '@angular/fire/analytics';
import {provideIonicAngular} from '@ionic/angular/provide';
import {of, throwError} from 'rxjs';
import {EnrichedSearchResult, filterCourseGroups, ListPage} from './list.page';
import {ManService, SearchVideoResult} from '../../man.service';
import {ConsentService} from '../../consent.service';
import {ThemeService} from '../../theme.service';

describe('ListPage.groupByAcademicYear (pure)', () => {
    function groupByAcademicYear(courses: {name: string; is_remote: boolean; id: number; link: string[]}[]) {
        return (ListPage.prototype as unknown as {
            groupByAcademicYear: (c: typeof courses) => {year: string; courses: typeof courses}[];
        }).groupByAcademicYear.call(null, courses);
    }

    it('extracts the (25xx) year and buckets non-matching names as Others', () => {
        const courses = [
            {name: 'Anatomy (2567)', is_remote: false, id: 1, link: []},
            {name: 'Physiology (2568)', is_remote: false, id: 2, link: []},
            {name: 'Elective Seminar', is_remote: false, id: 3, link: []},
        ];

        const result = groupByAcademicYear(courses);

        expect(result.map(g => g.year)).toEqual(['2568', '2567', 'Others']);
        expect(result[2].courses.map(c => c.id)).toEqual([3]);
    });

    it('sorts numeric years descending with Others always last', () => {
        const courses = [
            {name: 'A (2565)', is_remote: false, id: 1, link: []},
            {name: 'B', is_remote: false, id: 2, link: []},
            {name: 'C (2570)', is_remote: false, id: 3, link: []},
        ];

        const result = groupByAcademicYear(courses);

        expect(result.map(g => g.year)).toEqual(['2570', '2565', 'Others']);
    });
});

describe('ListPage.formatDuration (pure)', () => {
    function formatDuration(seconds: number): string {
        return ListPage.prototype.formatDuration.call(null, seconds);
    }

    it('returns an empty string for falsy input', () => {
        expect(formatDuration(0)).toBe('');
        expect(formatDuration(null as unknown as number)).toBe('');
    });

    it('formats sub-hour durations in minutes', () => {
        expect(formatDuration(2700)).toBe('45 min');
    });

    it('formats exact-hour durations without minutes', () => {
        expect(formatDuration(7200)).toBe('2h');
    });

    it('formats mixed hour/minute durations', () => {
        expect(formatDuration(5400)).toBe('1h 30m');
    });

    it('handles the 60-minute boundary', () => {
        expect(formatDuration(3600)).toBe('1h');
        expect(formatDuration(3599)).toBe('59 min');
    });
});

describe('filterCourseGroups (pure)', () => {
    const groups = [
        {year: '2568', courses: [{name: 'Anatomy (2568)'}, {name: 'Médecine légale (2568)'}]},
        {year: '2567', courses: [{name: 'Physiology (2567)'}]},
        {year: 'Others', courses: [{name: 'พยาธิวิทยา'}]},
    ];

    function names(result: typeof groups) {
        return result.flatMap(g => g.courses.map(c => c.name));
    }

    it('ignores case', () => {
        expect(names(filterCourseGroups(groups, 'ANATOMY'))).toEqual(['Anatomy (2568)']);
    });

    it('ignores accents in the course name and in the query', () => {
        expect(names(filterCourseGroups(groups, 'medecine'))).toEqual(['Médecine légale (2568)']);
        expect(names(filterCourseGroups(groups, 'MÉDECINE LÉGALE'))).toEqual(['Médecine légale (2568)']);
    });

    it('matches a Thai name against itself but not against a word that differs by one vowel mark', () => {
        expect(names(filterCourseGroups(groups, 'พยาธิวิทยา'))).toEqual(['พยาธิวิทยา']);
        expect(filterCourseGroups(groups, 'พยาธุวิทยา')).toEqual([]);
    });

    it('returns the groups unchanged for an empty or whitespace query', () => {
        expect(filterCourseGroups(groups, '')).toBe(groups);
        expect(filterCourseGroups(groups, '   ')).toBe(groups);
    });

    it('drops a group left without courses', () => {
        expect(filterCourseGroups(groups, 'physiology')).toEqual([{year: '2567', courses: [{name: 'Physiology (2567)'}]}]);
    });
});

describe('ListPage search pipeline', () => {
    let component: ListPage;
    let manService: jasmine.SpyObj<Pick<ManService, 'getVideoList' | 'searchVideos'>>;
    let router: jasmine.SpyObj<Pick<Router, 'navigate'>>;

    const videoList = {
        years: {
            '1st year': [{id: 10, name: 'Anatomy', is_remote: false}],
            '2nd year': [{id: 20, name: 'Physiology', is_remote: false}],
        },
        last_fetched_at: '',
        last_played: null,
    };

    function createComponent(paramMap: Record<string, string>) {
        manService = jasmine.createSpyObj('ManService', ['getVideoList', 'searchVideos']);
        manService.getVideoList.and.returnValue(of(videoList));
        router = jasmine.createSpyObj('Router', ['navigate']);

        TestBed.configureTestingModule({
            providers: [
                ListPage,
                {provide: ActivatedRoute, useValue: {paramMap: of(convertToParamMap(paramMap))}},
                {provide: Router, useValue: router},
                {provide: ManService, useValue: manService},
                {provide: Analytics, useValue: {}},
                {provide: ConsentService, useValue: {current: 'unset'}},
            ],
        });
        component = TestBed.inject(ListPage);
        component.ngOnInit();
    }

    it('navigates home and yields no groups when the year param is missing', done => {
        createComponent({});

        component.groupedList$.subscribe({
            complete: () => {
                expect(router.navigate).toHaveBeenCalledWith(['home']);
                done();
            },
        });
    });

    it('emits loading immediately and scopes search results to the current year only', fakeAsync(() => {
        createComponent({year: '1st year'});
        // Prime the course lookup, which is built as a side effect of groupedList$.
        component.groupedList$.subscribe();

        manService.searchVideos.and.returnValue(of([
            {id: '1', title: 'In year', lecturer: 'A', duration: 100, course_id: '10'},
            {id: '2', title: 'Other year', lecturer: 'B', duration: 100, course_id: '20'},
        ]));

        let state: {loading: boolean; results: EnrichedSearchResult[]} = {loading: false, results: []};
        component.searchState$.subscribe(s => state = s);

        component.onSearchChange({target: {value: 'anatomy'}} as unknown as Event);
        expect(state).toEqual({loading: true, results: []});

        tick(300);

        expect(state.loading).toBe(false);
        expect(state.results.length).toBe(1);
        expect(state.results[0].courseYear).toBe('1st year');
        expect(state.results[0].courseName).toBe('Anatomy');
    }));

    it('clears results and loading state for an empty query', fakeAsync(() => {
        createComponent({year: '1st year'});
        component.groupedList$.subscribe();

        let state: {loading: boolean; results: EnrichedSearchResult[]} = {loading: false, results: []};
        component.searchState$.subscribe(s => state = s);

        component.onSearchChange({target: {value: 'anatomy'}} as unknown as Event);
        expect(state.loading).toBe(true);

        component.onSearchChange({target: {value: '   '}} as unknown as Event);
        tick(300);

        expect(state).toEqual({loading: false, results: []});
        expect(manService.searchVideos).not.toHaveBeenCalled();
    }));

    it('resets loading and clears results when searchVideos errors', fakeAsync(() => {
        createComponent({year: '1st year'});
        component.groupedList$.subscribe();

        manService.searchVideos.and.returnValue(throwError(() => new Error('network error')));

        let state: {loading: boolean; results: EnrichedSearchResult[]} = {loading: false, results: []};
        component.searchState$.subscribe(s => state = s);

        component.onSearchChange({target: {value: 'anatomy'}} as unknown as Event);
        expect(state.loading).toBe(true);

        tick(300);

        expect(state).toEqual({loading: false, results: []});
    }));
});

describe('ListPage search mode (rendered)', () => {
    let component: ListPage;
    let fixture: ComponentFixture<ListPage>;
    let manService: jasmine.SpyObj<Pick<ManService, 'getVideoList' | 'searchVideos'>>;

    function type(value: string) {
        component.onSearchChange({target: {value}} as unknown as Event);
        fixture.detectChanges();
    }

    function setMode(mode: 'title' | 'course') {
        component.onSearchModeChange(mode);
        fixture.detectChanges();
    }

    function placeholder(): string {
        return fixture.nativeElement.querySelector('ion-searchbar').placeholder;
    }

    function spinner(): HTMLElement | null {
        return fixture.nativeElement.querySelector('ion-spinner');
    }

    function courseNames(): string[] {
        return Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('ion-item')).map(el => el.textContent.trim());
    }

    beforeEach(() => {
        manService = jasmine.createSpyObj('ManService', ['getVideoList', 'searchVideos']);
        manService.getVideoList.and.returnValue(of({
            years: {'1st year': [
                {id: 1, name: 'Anatomy (2568)', is_remote: false},
                {id: 2, name: 'Médecine légale (2568)', is_remote: false},
            ]},
            last_fetched_at: '',
            last_played: null,
        }));
        manService.searchVideos.and.returnValue(of([]));

        TestBed.configureTestingModule({
            imports: [ListPage],
            providers: [
                provideRouter([]),
                provideIonicAngular(),
                {provide: ActivatedRoute, useValue: {paramMap: of(convertToParamMap({year: '1st year'}))}},
                {provide: ManService, useValue: manService},
                {provide: Analytics, useValue: {}},
                {provide: ConsentService, useValue: {current: 'unset'}},
                {provide: ThemeService, useValue: {modeOption$: of(undefined), mode$: of('system'), modes: []}},
            ],
        });
        fixture = TestBed.createComponent(ListPage);
        component = fixture.componentInstance;
        // The page only learns its year while the list renders, after the header binding was checked
        component.year = '1st year';
        fixture.detectChanges();
    });

    it('Course mode is the default and filters the rendered list by name without searching videos', fakeAsync(() => {
        expect(courseNames()).toEqual(['Anatomy (2568)', 'Médecine légale (2568)']);
        expect(placeholder()).toBe('Search courses in 1st year by name...');

        type('medecine');
        tick(300);

        expect(courseNames()).toEqual(['Médecine légale (2568)']);
        expect(manService.searchVideos).not.toHaveBeenCalled();

        type('zzz');
        expect(fixture.nativeElement.textContent).toContain('No courses found for “zzz”');
    }));

    it('applies text typed in Title mode to the course list, and back, without searching in between', fakeAsync(() => {
        setMode('title');
        type('anat');
        expect(spinner()).not.toBeNull();

        setMode('course');
        tick(300);

        expect(courseNames()).toEqual(['Anatomy (2568)']);
        expect(manService.searchVideos).not.toHaveBeenCalled();

        setMode('title');
        expect(spinner()).not.toBeNull();

        tick(300);
        fixture.detectChanges();

        expect(manService.searchVideos).toHaveBeenCalledOnceWith('anat');
        expect(spinner()).toBeNull();
    }));
});
