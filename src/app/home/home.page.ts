import {Component, inject, OnInit, ChangeDetectionStrategy} from '@angular/core';
import {Observable, of, Subject, timer} from 'rxjs';
import {CourseListResponse, DocumentSearchHit, Lecture, ManService, PlayStats, SearchVideoResult} from '../man.service';
import {Router, RouterLink} from '@angular/router';
import {AuthService} from '../auth.service';
import {colorByFolderName, contrastByFolderName, formatDuration, snippetToHtml} from '../../helpers';
import {addIcons} from "ionicons";
import {documentTextOutline, filmOutline, logOutOutline, playOutline, searchOutline} from "ionicons/icons";
import {catchError, debounce, distinctUntilChanged, map, switchMap, tap} from 'rxjs/operators';
import {AlertController} from '@ionic/angular/alert-controller';
import {IonButton} from '@ionic/angular/ion-button';
import {IonButtons} from '@ionic/angular/ion-buttons';
import {IonCard} from '@ionic/angular/ion-card';
import {IonCardContent} from '@ionic/angular/ion-card-content';
import {IonCardHeader} from '@ionic/angular/ion-card-header';
import {IonCardTitle} from '@ionic/angular/ion-card-title';
import {IonCol} from '@ionic/angular/ion-col';
import {IonContent} from '@ionic/angular/ion-content';
import {IonGrid} from '@ionic/angular/ion-grid';
import {IonHeader} from '@ionic/angular/ion-header';
import {IonIcon} from '@ionic/angular/ion-icon';
import {IonItem} from '@ionic/angular/ion-item';
import {IonLabel} from '@ionic/angular/ion-label';
import {IonList} from '@ionic/angular/ion-list';
import {IonRouterLink, IonRouterLinkWithHref} from '@ionic/angular/ion-router-link';
import {IonRow} from '@ionic/angular/ion-row';
import {IonSearchbar} from '@ionic/angular/ion-searchbar';
import {IonSegment} from '@ionic/angular/ion-segment';
import {IonSegmentButton} from '@ionic/angular/ion-segment-button';
import {IonSpinner} from '@ionic/angular/ion-spinner';
import {IonText} from '@ionic/angular/ion-text';
import {IonTitle} from '@ionic/angular/ion-title';
import {IonToolbar} from '@ionic/angular/ion-toolbar';
import {ModalController} from '@ionic/angular/modal-controller';
import {AsyncPipe, DatePipe, NgStyle} from '@angular/common';
import {ThemeMenuComponent} from '../shared/theme-menu.component';
import {Analytics, logEvent} from '@angular/fire/analytics';
import {ConsentService} from '../consent.service';
import {ModalPlayStatsComponent} from './modal-play-stats.component';
import {buildRecentGrid, formatDay, HourCell, RecentRow, serverNow} from './play-stats';

// `title` searches videos by title, lecturer or date; `content` searches the AI-generated transcript documents.
export type SearchMode = 'title' | 'content';

export interface EnrichedSearchResult extends SearchVideoResult {
    courseName?: string;
    courseYear?: string;
}

export interface EnrichedDocumentHit extends DocumentSearchHit {
    courseName?: string;
    courseYear?: string;
    snippetHtml: string;
}

export type SearchResults =
    | { mode: 'title', items: EnrichedSearchResult[], error?: boolean }
    | { mode: 'content', items: EnrichedDocumentHit[], error?: boolean };

@Component({
    selector: 'app-home',
    templateUrl: 'home.page.html',
    styleUrls: ['home.page.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [
        IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonIcon,
        IonContent, IonGrid, IonRow, IonCol, IonCard, RouterLink, IonRouterLink, IonRouterLinkWithHref, NgStyle,
        IonCardHeader, IonCardTitle, AsyncPipe, DatePipe, IonCardContent, IonItem,
        ThemeMenuComponent,
        IonLabel, IonText, IonSpinner, IonSearchbar, IonList, IonSegment, IonSegmentButton,
    ]
})
export class HomePage implements OnInit {
    private manService = inject(ManService);
    private router = inject(Router);
    private authService = inject(AuthService);
    private analytics = inject(Analytics);
    private consentService = inject(ConsentService);
    private modalCtrl = inject(ModalController);
    private alertController = inject(AlertController);

    response$!: Observable<CourseListResponse | null>;
    playStats: PlayStats | null = null;
    recentRows: RecentRow[] = [];
    /** Totals of the 7-day grid, in seconds */
    recentTotals = {video: 0, actual: 0};
    searchQuery = '';
    searchMode: SearchMode = 'title';
    // The mode switch is only shown while the search box is focused or holds a query
    searchFocused = false;
    searchResults$: Observable<SearchResults | null> = of(null);
    isSearching = false;

    /** Map of course_id (string) → { name, year } built from video list */
    private courseLookup = new Map<string, { name: string; year: string }>();

    private searchInput$ = new Subject<{ query: string, mode: SearchMode }>();

    constructor() {
        addIcons({documentTextOutline, filmOutline, logOutOutline, playOutline, searchOutline});
    }

    logout() {
        this.authService.signOut().then(() => {
            this.router.navigate(['/']);
        }).catch(e => console.log('Reject', e));
    }

    // Runs each time the page is shown, so the activity is up to date after watching a video
    ionViewWillEnter() {
        this.manService.getPlayStats().pipe(catchError(() => of(null))).subscribe(stats => {
            this.playStats = stats;
            this.recentRows = stats ? buildRecentGrid(stats, undefined, serverNow(stats)) : [];
            const cells = this.recentRows.flatMap(row => row.cells).filter((c): c is HourCell => c !== null);
            this.recentTotals = {
                video: cells.reduce((sum, c) => sum + c.video_seconds, 0),
                actual: cells.reduce((sum, c) => sum + c.actual_seconds, 0),
            };
        });
    }

    ngOnInit() {
        this.response$ = this.manService.getVideoList();

        // Build course lookup map once video list loads
        this.response$.subscribe(response => {
            if (!response?.years) return;
            this.courseLookup.clear();
            for (const year of Object.keys(response.years)) {
                for (const course of response.years[year]) {
                    this.courseLookup.set(String(course.id), {name: course.name, year});
                }
            }
        });

        this.searchResults$ = this.searchInput$.pipe(
            // Content search is slower and rate-limited, so wait a little longer for the user to stop typing
            debounce(({mode}) => timer(mode === 'content' ? 600 : 300)),
            distinctUntilChanged((a, b) => a.query === b.query && a.mode === b.mode),
            tap(() => this.isSearching = true),
            switchMap(({query, mode}): Observable<SearchResults | null> => {
                if (!query.trim()) {
                    this.isSearching = false;
                    return of(null);
                }
                if (this.consentService.current === 'granted') {
                    logEvent(this.analytics, 'search', {search_term: query, search_mode: mode});
                }
                if (mode === 'content') {
                    return this.manService.searchDocuments(query).pipe(
                        map(hits => ({
                            mode,
                            items: hits.map(h => ({...h, ...this.courseInfo(h.course_id), snippetHtml: snippetToHtml(h.snippet)})),
                        })),
                        catchError(() => of({mode, items: [], error: true} as SearchResults)),
                    );
                }
                return this.manService.searchVideos(query).pipe(
                    map(results => ({mode, items: results.map(r => ({...r, ...this.courseInfo(r.course_id)}))})),
                    catchError(() => of({mode, items: [], error: true} as SearchResults)),
                );
            }),
            tap(() => this.isSearching = false),
        );
    }

    private courseInfo(courseId: string): { courseName?: string, courseYear?: string } {
        const course = this.courseLookup.get(String(courseId));
        return {courseName: course?.name, courseYear: course?.year};
    }

    onSearchChange(event: Event) {
        const target = event.target as HTMLIonSearchbarElement;
        this.searchQuery = target.value ?? '';
        this.searchInput$.next({query: this.searchQuery, mode: this.searchMode});
    }

    onSearchModeChange(mode: SearchMode) {
        this.searchMode = mode;
        this.searchInput$.next({query: this.searchQuery, mode});
    }

    goToVideo(result: SearchVideoResult | Pick<DocumentSearchHit, 'video_id' | 'course_id'>, seconds?: number) {
        const video = 'video_id' in result ? result.video_id : result.id;
        return this.router.navigate(['home', 'course', result.course_id], {
            queryParams: seconds !== undefined ? {video, t: seconds} : {video},
        });
    }

    async openDocument(hit: DocumentSearchHit) {
        // Loaded on demand: the document viewer brings in KaTeX and marked.
        const {confirmAiDisclaimer, ModalDocumentComponent} = await import('./course/modal-document.component');
        if (!await confirmAiDisclaimer(this.alertController)) {
            return;
        }
        const modal = await this.modalCtrl.create({
            component: ModalDocumentComponent,
            cssClass: 'modal-document',
            componentProps: {
                video: {id: Number(hit.video_id), title: hit.title, lecturer: hit.lecturer.join(', ')},
                headingPath: hit.heading_path,
                showWatchButton: true,
            },
        });
        await modal.present();
        if (this.consentService.current === 'granted') {
            logEvent(this.analytics, 'view_transcript', {video_id: hit.video_id, video_title: hit.title, source: 'search'});
        }
        const {role, data} = await modal.onDidDismiss<{seconds?: number}>();
        if (role === 'watch') {
            await this.goToVideo(hit);
        } else if (role === 'seek' && typeof data?.seconds === 'number') {
            await this.goToVideo(hit, data.seconds);
        }
    }

    async openPlayStats() {
        if (!this.playStats) {
            return;
        }
        const modal = await this.modalCtrl.create({
            component: ModalPlayStatsComponent,
            componentProps: {stats: this.playStats},
            cssClass: 'play-stats-modal',
        });
        await modal.present();
        if (this.consentService.current === 'granted') {
            logEvent(this.analytics, 'view_play_stats');
        }
    }

    protected readonly colorByFolderName = colorByFolderName;
    protected readonly contrastByFolderName = contrastByFolderName;
    protected readonly formatDay = formatDay;
    protected readonly Object = Object;

    goToLastVideo(lastVideo: Lecture) {
        if (!lastVideo.course) {
            return Promise.resolve(false);
        }
        return this.router.navigate(['home', 'course', lastVideo.course.id]);
    }

    protected readonly formatDuration = formatDuration;
}
