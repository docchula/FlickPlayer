import {Component, inject, OnInit, ChangeDetectionStrategy} from '@angular/core';
import {ActivatedRoute, Router, RouterLink} from '@angular/router';
import {EMPTY, Observable, of, ReplaySubject, timer} from 'rxjs';
import {catchError, distinctUntilChanged, map, startWith, switchMap} from 'rxjs/operators';
import {ManService, SearchVideoResult} from '../../man.service';
import {colorByFolderName, contrastByFolderName} from '../../../helpers';
import {IonBackButton} from '@ionic/angular/ion-back-button';
import {IonButtons} from '@ionic/angular/ion-buttons';
import {IonContent} from '@ionic/angular/ion-content';
import {IonHeader} from '@ionic/angular/ion-header';
import {IonIcon} from '@ionic/angular/ion-icon';
import {IonItem} from '@ionic/angular/ion-item';
import {IonLabel} from '@ionic/angular/ion-label';
import {IonList} from '@ionic/angular/ion-list';
import {IonListHeader} from '@ionic/angular/ion-list-header';
import {IonRouterLink} from '@ionic/angular/ion-router-link';
import {IonSearchbar} from '@ionic/angular/ion-searchbar';
import {IonSegment} from '@ionic/angular/ion-segment';
import {IonSegmentButton} from '@ionic/angular/ion-segment-button';
import {IonSpinner} from '@ionic/angular/ion-spinner';
import {IonTitle} from '@ionic/angular/ion-title';
import {IonToolbar} from '@ionic/angular/ion-toolbar';
import {AsyncPipe, NgStyle} from '@angular/common';
import {Analytics, logEvent} from '@angular/fire/analytics';
import {ConsentService} from '../../consent.service';
import {ThemeMenuComponent} from '../../shared/theme-menu.component';
import {addIcons} from 'ionicons';
import {bookOutline, filmOutline} from 'ionicons/icons';

export interface EnrichedSearchResult extends SearchVideoResult {
    courseName?: string;
    courseYear?: string;
}

interface SearchState {
    loading: boolean;
    results: EnrichedSearchResult[];
}

// `title` searches videos on the server; `course` filters the year's course list in the browser.
type SearchMode = 'title' | 'course';

// Only U+0300 to U+036F go, so the vowel and tone marks that tell Thai words apart stay.
const fold = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function filterCourseGroups<C extends { name: string }>(groups: { year: string, courses: C[] }[], query: string) {
    const needle = fold(query.trim());
    if (!needle) return groups;
    return groups
        .map(group => ({...group, courses: group.courses.filter(course => fold(course.name).includes(needle))}))
        .filter(group => group.courses.length);
}

@Component({
    selector: 'app-list',
    templateUrl: './list.page.html',
    styleUrls: ['./list.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [
        IonHeader, IonToolbar, RouterLink, IonRouterLink, IonBackButton, IonTitle, NgStyle,
        IonButtons,
        IonContent, IonList, IonListHeader, IonItem, IonLabel, AsyncPipe,
        ThemeMenuComponent,
        IonSearchbar, IonSpinner, IonSegment, IonSegmentButton, IonIcon,
    ]
})
export class ListPage implements OnInit {
    private route = inject(ActivatedRoute);
    private router = inject(Router);
    private manService = inject(ManService);
    private analytics = inject(Analytics);
    private consentService = inject(ConsentService);

    year: string | null = null;
    groupedList$!: Observable<{ year: string, courses: { name: string, is_remote: boolean, id: number, link: string[] }[] }[]>;

    searchQuery = '';
    searchMode: SearchMode = 'course';
    // The mode switch is only shown while the search box is focused or holds a query
    searchFocused = false;
    searchState$: Observable<SearchState> = of({loading: false, results: []});

    /** Map of course_id (string) → { name, year } built from video list */
    private courseLookup = new Map<string, { name: string; year: string }>();

    // Replays the latest query, so the results view picks it up when it is shown again after Course mode
    private searchInput$ = new ReplaySubject<string>(1);

    constructor() {
        addIcons({bookOutline, filmOutline});
    }

    ngOnInit() {
        this.groupedList$ = this.route.paramMap.pipe(
            switchMap(s => {
                const year = s.get('year');
                this.year = year;
                if (!year) {
                    this.router.navigate(['home']);
                    return EMPTY;
                }
                return this.manService.getVideoList().pipe(map(list => {
                    // Build course lookup while we have the data
                    if (list?.years) {
                        this.courseLookup.clear();
                        for (const y of Object.keys(list.years)) {
                            for (const course of list.years[y]) {
                                this.courseLookup.set(String(course.id), {name: course.name, year: y});
                            }
                        }
                    }
                    const courses = list?.years[year]?.map(course => ({
                        ...course,
                        link: ['/', 'home', 'course', String(course.id)]
                    })) ?? [];
                    return this.groupByAcademicYear(courses);
                }));
            })
        );

        this.searchState$ = this.searchInput$.pipe(
            map(q => q.trim()),
            distinctUntilChanged(),
            switchMap(query => {
                if (!query) {
                    return of<SearchState>({loading: false, results: []});
                }
                return timer(300).pipe(
                    switchMap(() => {
                        if (this.consentService.current === 'granted') {
                            logEvent(this.analytics, 'search', {search_term: query});
                        }
                        return this.manService.searchVideos(query).pipe(
                            map(results => ({
                                loading: false,
                                results: results
                                    .map(r => ({
                                        ...r,
                                        courseName: this.courseLookup.get(r.course_id)?.name,
                                        courseYear: this.courseLookup.get(r.course_id)?.year,
                                    }))
                                    .filter(r => r.courseYear === this.year),
                            })),
                            catchError(() => of<SearchState>({loading: false, results: []})),
                        );
                    }),
                    startWith<SearchState>({loading: true, results: []}),
                );
            }),
        );
    }

    onSearchChange(event: Event) {
        const target = event.target as HTMLIonSearchbarElement;
        this.searchQuery = target.value ?? '';
        this.searchInput$.next(this.searchQuery);
    }

    onSearchModeChange(mode: SearchMode) {
        this.searchMode = mode;
    }

    goToVideo(result: SearchVideoResult) {
        this.router.navigate(['home', 'course', result.course_id], {
            queryParams: {video: result.id}
        });
    }

    formatDuration(seconds: number): string {
        if (!seconds) return '';
        const m = Math.floor(seconds / 60);
        if (m < 60) return `${m} min`;
        const h = Math.floor(m / 60);
        const rem = m % 60;
        return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
    }

    protected readonly colorByFolderName = colorByFolderName;
    protected readonly contrastByFolderName = contrastByFolderName;
    protected readonly filterCourseGroups = filterCourseGroups;

    private groupByAcademicYear(courses: { name: string, is_remote: boolean, id: number, link: string[] }[]) {
        const groups = new Map<string, typeof courses>();
        for (const course of courses) {
            const match = course.name.match(/\((25\d{2})\)/);
            const yearKey = match ? match[1] : 'Others';
            let group = groups.get(yearKey);
            if (!group) {
                group = [];
                groups.set(yearKey, group);
            }
            group.push(course);
        }
        // Sort year keys descending (numeric years first, 'Others' last)
        return Array.from(groups, ([year, courses]) => ({ year, courses })).sort((a, b) => {
            if (a.year === 'Others') return 1;
            if (b.year === 'Others') return -1;
            return Number(b.year) - Number(a.year);
        });
    }
}
