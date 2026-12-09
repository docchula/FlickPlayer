import {Component, inject, OnInit, ChangeDetectionStrategy} from '@angular/core';
import {ActivatedRoute, Router, RouterLink} from '@angular/router';
import {EMPTY, Observable, of, Subject} from 'rxjs';
import {debounceTime, distinctUntilChanged, map, switchMap, tap} from 'rxjs/operators';
import {ManService, SearchVideoResult} from '../../man.service';
import {colorByFolderName, contrastByFolderName} from '../../../helpers';
import {IonBackButton} from '@ionic/angular/ion-back-button';
import {IonButtons} from '@ionic/angular/ion-buttons';
import {IonContent} from '@ionic/angular/ion-content';
import {IonHeader} from '@ionic/angular/ion-header';
import {IonItem} from '@ionic/angular/ion-item';
import {IonLabel} from '@ionic/angular/ion-label';
import {IonList} from '@ionic/angular/ion-list';
import {IonListHeader} from '@ionic/angular/ion-list-header';
import {IonRouterLink} from '@ionic/angular/ion-router-link';
import {IonSearchbar} from '@ionic/angular/ion-searchbar';
import {IonSpinner} from '@ionic/angular/ion-spinner';
import {IonTitle} from '@ionic/angular/ion-title';
import {IonToolbar} from '@ionic/angular/ion-toolbar';
import {AsyncPipe, NgStyle} from '@angular/common';
import {Analytics, logEvent} from '@angular/fire/analytics';
import {ConsentService} from '../../consent.service';
import {ThemeMenuComponent} from '../../shared/theme-menu.component';

export interface EnrichedSearchResult extends SearchVideoResult {
    courseName?: string;
    courseYear?: string;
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
        IonSearchbar, IonSpinner,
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
    searchResults$: Observable<EnrichedSearchResult[]> = of([]);
    isSearching = false;

    /** Map of course_id (string) → { name, year } built from video list */
    private courseLookup = new Map<string, { name: string; year: string }>();

    private searchInput$ = new Subject<string>();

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
                                this.courseLookup.set(String(course.id), { name: course.name, year: y });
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

        this.searchResults$ = this.searchInput$.pipe(
            debounceTime(300),
            distinctUntilChanged(),
            tap(() => this.isSearching = true),
            switchMap(query => {
                if (!query.trim()) {
                    this.isSearching = false;
                    return of([]);
                }
                if (this.consentService.current === 'granted') {
                    logEvent(this.analytics, 'search', {search_term: query});
                }
                return this.manService.searchVideos(query).pipe(
                    map(results => results.map(r => ({
                        ...r,
                        courseName: this.courseLookup.get(r.course_id)?.name,
                        courseYear: this.courseLookup.get(r.course_id)?.year,
                    })).filter(r => r.courseYear === this.year))
                );
            }),
            tap(() => this.isSearching = false),
        );
    }

    onSearchChange(event: Event) {
        const target = event.target as HTMLIonSearchbarElement;
        this.searchQuery = target.value ?? '';
        this.searchInput$.next(this.searchQuery);
    }

    goToVideo(result: SearchVideoResult) {
        this.router.navigate(['home', 'course', result.course_id], {
            queryParams: { video: result.id }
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
