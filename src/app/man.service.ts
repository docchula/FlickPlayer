import {inject, Injectable} from '@angular/core';
import {HttpClient, HttpHeaders} from '@angular/common/http';
import {combineLatestWith, Observable, of, startWith, takeUntil, timer} from 'rxjs';
import {catchError, map, shareReplay, switchMap, take, tap, timeout} from 'rxjs/operators';
import {PlayHistory, PlayHistoryValue, PlayTrackerService} from './play-tracker.service';
import {AuthService} from './auth.service';


@Injectable({
    providedIn: 'root'
})
export class ManService {
    private http = inject(HttpClient);
    private playTracker = inject(PlayTrackerService);

    private videoList?: Observable<CourseListResponse | null>;
    // Video documents by video ID, so reopening a transcript does not call the API again.
    private videoDocuments = new Map<string, Observable<LectureDocInfo | null>>();
    private endpoint = ['https://flick-man-app.docchula.com/', 'https://flick-man-cdn.docchula.com/'];
    private originalEndpoint = ['https://flick-man-cdn.docchula.com/'];
    private httpOptions = {
        headers: new HttpHeaders({
            Authorization: ''
        })
    };

    constructor() {
        const authService = inject(AuthService);

        // remoteConfig: RemoteConfig
        /* if (environment.production) {
            // Get endpoint config
            getStringChanges(remoteConfig, 'manEndpoint').pipe(filter(v => !!v)).subscribe(v => {
                const w = v.split(',');
                this.endpoint = w;
                this.originalEndpoint = w;
            });
        } */
        // Get authentication data
        authService.idToken.subscribe(idToken => this.setIdToken(idToken));
    }

    setIdToken(idToken: string | null) {
        this.httpOptions.headers = this.httpOptions.headers.set('Authorization', 'Bearer ' + idToken);
    }

    getVideoList(): Observable<CourseListResponse | null> {
        if (!this.videoList) {
            this.videoList = this.graphql<HomeQueryData>(HOME_QUERY).pipe(
                map(data => data ? toCourseListResponse(data) : null),
                shareReplay(1),
            );
        }
        return this.videoList;
    }

    /**
     * Play activity of the signed-in user. Not cached, so it can be refreshed after watching something.
     * Emits null when there is no token or the user has not played any video yet.
     */
    getPlayStats(): Observable<PlayStats | null> {
        return this.graphql<{ me: { playStats: PlayStats } | null }>(PLAY_STATS_QUERY).pipe(
            map(data => data?.me?.playStats ?? null),
        );
    }

    getVideosInCourse(year: string | null, course: string | null, courseId: string | null) {
        return this.resolveCourseId(year, course, courseId).pipe(
            switchMap(id => id ? this.graphql<CourseQueryData>(COURSE_QUERY, {id}) : of(null)),
            map(result => result?.course ? {
                category: result.course.category,
                name: result.course.name,
                isRemote: result.course.is_remote,
                key: result.streamKey,
                lectures: toCourseMembers(result.course.videos),
            } : null),
            map(data => {
                if (!data) {
                    return null;
                }
                let server = this.getEndpointLocation() + 'stream';
                if (!server.endsWith('/')) {
                    server += '/';
                }
                for (const courseKey of Object.keys(data.lectures)) {
                    let thisLecture = data.lectures[courseKey];
                    thisLecture = {
                        ...thisLecture,
                        sources: thisLecture.sources ? thisLecture.sources.map(source => {
                            source.src = source.src
                                ?? ((source.server ?? server) + source.path);
                            if (source.src.includes('docchula.com')) {
                                source.src += (source.src.includes('?') ? '&key=' : '?key=') + encodeURIComponent(data.key);
                            }
                            return source;
                        }) : [],
                        attachments: thisLecture.attachments ? thisLecture.attachments.map(source => {
                            source.src = source.src
                                ?? ((source.server ?? server) + source.path);
                            source.src += (source.src.includes('?') ? '&key=' : '?key=') + encodeURIComponent(data.key);
                            source.name = source.name ?? (source.path.startsWith('DL ') ? source.path.substring(3) : source.path);
                            return source;
                        }) : [],
                        thumbnail_track: thisLecture.thumbnail_track
                            ? thisLecture.thumbnail_track + (thisLecture.thumbnail_track.includes('?') ? '&key=' : '?key=') + encodeURIComponent(data.key)
                            : null,
                        identifier: thisLecture.identifier ?? String(thisLecture.id),
                        durationInMin: thisLecture.duration ? Math.round(thisLecture.duration / 60) : 0,
                    };
                    // External players (VLC, MX Player, Docchula Player) open the URL directly,
                    // so they cannot play DASH manifests or YouTube links.
                    const externalSource = thisLecture.sources.find(source => {
                        const type = source.type.toLowerCase();
                        return !type.startsWith('application/dash+xml') && type !== 'video/youtube';
                    });
                    if (externalSource) {
                        thisLecture.sourceExternal = externalSource.src;
                        thisLecture.sourceExternalType = externalSource.type;
                    }
                    data.lectures[courseKey] = thisLecture;
                }
                return data;
            }),
        );
    }

    getVideo(videoId: string): Observable<LectureDocInfo | null> {
        const body = {
            query: `query GetVideo($id: ID!) {
                video(id: $id) {
                    id
                    document
                }
            }`,
            variables: {id: videoId},
        };
        if (!this.hasIdToken()) {
            console.error('ManService ID token is not set.');
            return of(null);
        }
        const cached = this.videoDocuments.get(videoId);
        if (cached) {
            return cached;
        }
        // Only a response with a document stays cached. An error, or a response without a document
        // (such as a GraphQL error reported with HTTP 200), is dropped so the next call tries again.
        const forget = () => {
            if (this.videoDocuments.get(videoId) === request) {
                this.videoDocuments.delete(videoId);
            }
        };
        const request: Observable<LectureDocInfo | null> = this.http.post<{ data: { video: LectureDocInfo | null } }>(
            this.getEndpointLocation() + 'graphql',
            body,
            this.httpOptions
        ).pipe(
            map(response => response?.data?.video ?? null),
            tap({
                next: video => {
                    if (!video?.document) {
                        forget();
                    }
                },
                error: forget,
            }),
            shareReplay(1),
        );
        this.videoDocuments.set(videoId, request);
        return request;
    }

    getVideoQuiz(videoId: string): Observable<Quiz | null> {
        if (!this.hasIdToken()) {
            console.error('ManService ID token is not set.');
            return of(null);
        }
        return this.http.post<{ data?: { video?: { quiz?: QuizQuestion[] | null, quiz_model?: string | null, quiz_updated_at?: string | null } | null } }>(
            this.getEndpointLocation() + 'graphql',
            {query: 'query GetVideoQuiz($id: ID!) { video(id: $id) { quiz { prompt choices answer explanation } quiz_model quiz_updated_at } }', variables: {id: videoId}},
            this.httpOptions
        ).pipe(
            map(response => {
                const video = response?.data?.video;
                // The date alone, as "Last updated" in the transcript
                return video?.quiz ? {questions: video.quiz, model: video.quiz_model ?? null, updatedAt: video.quiz_updated_at?.slice(0, 10) ?? null} : null;
            }),
            catchError(() => of(null)),
        );
    }

    getPlayRecord(year: string | null, course: string | null, courseId: string | null, stopPolling: Observable<boolean>): Observable<{
        records: PlayHistory,
        evaluations: { [key: number]: EvaluationRecord },
    }> {
        return timer(1, 60000).pipe(
            switchMap(() => this.resolveCourseId(year, course, courseId).pipe(
                switchMap(id => id ? this.graphql<ProgressQueryData>(PROGRESS_QUERY, {id}) : of(null)),
                map(data => data?.course ? toProgress(data.course.videos) : null),
            )),
            // Replace value with update from play tracker if available
            combineLatestWith(this.playTracker.retrieve(this.getEndpointLocation()).pipe(startWith(null))),
            map(([data, update]) => {
                const records = data?.records ?? {};
                if (update?.video_id !== undefined) {
                    if (!records[update.video_id] ||
                        (records[update.video_id].played_at < update.played_at)) {
                        records[update.video_id] = update;
                    }
                }
                return {
                    records,
                    evaluations: data?.evaluations ?? {},
                };
            }),
            takeUntil(stopPolling),
        );
    }

    updatePlayRecord(uid: string, video_id: string | number, progress: number, speed: number, log: object[]): Observable<JSend<null> | null> {
        return this.graphql<{ updatePlayRecord: { video_id: string } }>(UPDATE_PLAY_RECORD, {
            uid,
            video_id: String(video_id),
            progress,
            speed,
            log,
        }).pipe(map(data => data ? {status: 'success'} : null));
    }

    /**
     * Reports a video the player could not play, e.g. because no source type is supported by the browser.
     * Fire and forget: failures to report are ignored.
     */
    logPlayerError(video_id: string | number, code: number | null, message: string | null, sourceTypes: string[]): Observable<boolean> {
        return this.graphql<{ logPlayerError: boolean }>(LOG_PLAYER_ERROR, {
            video_id: String(video_id),
            code,
            message,
            source_types: sourceTypes,
        }).pipe(
            map(data => !!data?.logPlayerError),
            catchError(() => of(false)),
        );
    }

    sendEvaluation(type: string, video: string | number, result: {
        delivery: number | null,
        material: number | null,
        video: number | null
    }): Observable<JSend<null> | null> {
        return this.graphql<{ updateVideoEvaluation: { video_id: string } }>(UPDATE_VIDEO_EVALUATION, {
            video_id: String(video),
            type,
            result,
        }).pipe(map(data => data ? {status: 'success'} : null));
    }

    checkAuthorization(): Observable<boolean> {
        return this.get<object>('v1/auth_check').pipe(timeout(8000), map(a => {
            if (!a) {
                throw new Error('ManService ID token or endpoint is not set.');
            }
            return a.hasOwnProperty('success');
        }));
    }

    changeEndpoint() {
        const current = this.endpoint.shift();
        if (current !== undefined) {
            this.endpoint.push(current);
        }
    }

    get<T>(path: string, options?: object): Observable<T | null> {
        if (!this.hasIdToken()) {
            console.error('ManService ID token is not set.');
        } else if (!this.getEndpointLocation()) {
            console.error('ManService endpoint is not set.');
        } else {
            return this.http.get<T>(this.getEndpointLocation() + path, {...this.httpOptions, ...options});
        }
        return of(null);
    }

    post<T>(path: string, body: object, options?: object): Observable<T | null> {
        if (!this.hasIdToken()) {
            console.error('ManService ID token is not set.');
        } else if (!this.getEndpointLocation()) {
            console.error('ManService endpoint is not set.');
        } else {
            return this.http.post<T>(this.getEndpointLocation() + path, body, {...this.httpOptions, ...options});
        }
        return of(null);
    }

    /**
     * Runs a GraphQL operation. Emits null when no ID token is set, and errors when the response has errors and no data.
     */
    private graphql<T>(query: string, variables: object = {}): Observable<T | null> {
        if (!this.hasIdToken()) {
            console.error('ManService ID token is not set.');
            return of(null);
        }
        return this.http.post<{ data?: T | null, errors?: { message: string }[] }>(
            this.getEndpointLocation() + 'graphql',
            {query, variables},
            this.httpOptions,
        ).pipe(map(response => {
            if (!response?.data && response?.errors?.length) {
                throw new Error(response.errors[0].message);
            }
            return response?.data ?? null;
        }));
    }

    /**
     * The course query takes an ID only, so a course given by year and name is looked up in the video list.
     */
    private resolveCourseId(year: string | null, course: string | null, courseId: string | null): Observable<string | null> {
        if (courseId) {
            return of(courseId);
        }
        return this.getVideoList().pipe(
            take(1),
            map(list => {
                const found = year ? list?.years?.[year]?.find(c => c.name === course) : undefined;
                return found ? String(found.id) : null;
            }),
        );
    }

    searchVideos(query: string): Observable<SearchVideoResult[]> {
        const trimmed = query.trim();
        if (trimmed.length < 2) {
            return of([]);
        }
        const keyword = '%' + trimmed + '%';
        const or: { column: string, operator: string, value: string }[] = [
            {column: 'TITLE', operator: 'LIKE', value: keyword},
            {column: 'LECTURER', operator: 'LIKE', value: keyword},
        ];
        if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
            or.push({column: 'RECORD_DATE', operator: 'EQ', value: trimmed});
        }
        const body = {
            query: `query SearchVideos($where: QueryVideosWhereWhereConditions) {
                videos(where: $where, first: 100) {
                    data { id title lecturer duration course_id }
                }
            }`,
            variables: {where: {OR: or}},
        };
        if (!this.hasIdToken()) {
            console.error('ManService ID token is not set.');
            return of([]);
        }
        return this.http.post<{ data: { videos: { data: SearchVideoResult[] } } }>(
            this.getEndpointLocation() + 'graphql',
            body,
            this.httpOptions
        ).pipe(map(response => response?.data?.videos?.data ?? []));
    }

    // Hybrid keyword + semantic search over the AI-generated video documents. Returns the best section per video.
    searchDocuments(query: string, first = 20): Observable<DocumentSearchHit[]> {
        const trimmed = query.trim();
        if (trimmed.length < 2) {
            return of([]);
        }
        const body = {
            query: `query SearchDocuments($query: String!, $first: Int!) {
                searchDocuments(query: $query, first: $first) {
                    hits { video_id course_id title heading_path snippet score lecturer date }
                }
            }`,
            variables: {query: trimmed.substring(0, 500), first},
        };
        if (!this.hasIdToken()) {
            console.error('ManService ID token is not set.');
            return of([]);
        }
        return this.http.post<{
            data?: { searchDocuments: { hits: DocumentSearchHit[] } | null } | null,
            errors?: { message: string }[],
        }>(
            this.getEndpointLocation() + 'graphql',
            body,
            this.httpOptions
        ).pipe(map(response => {
            const hits = response?.data?.searchDocuments?.hits;
            if (!hits && response?.errors?.length) {
                throw new Error(response.errors[0].message);
            }
            return hits ?? [];
        }));
    }

    /*updateCurrentStudent(requestBody) {
        if (!this.email) {
            console.error('ManService user email is not set.');
        }
        return this.patch('students/' + this.email, requestBody);
    }*/

    private hasIdToken(): boolean {
        return (this.httpOptions.headers.get('Authorization') ?? '').length >= 30;
    }

    private getEndpointLocation(): string {
        if (this.endpoint.length > 0) {
            return this.endpoint[0];
        } else {
            return this.originalEndpoint[0];
        }
    }

    /*patch(path: string, body): Observable<Object> {
        if (this.httpOptions.headers.get('Authorization').length < 5) {
            console.error('ManService ID token is not set.');
        }
        return this.http.patch(ManEndpoint + path, body, this.httpOptions);
    }*/
}

export const ManServiceStub: Partial<ManService> = {
    getVideosInCourse: () => of({lectures: {}, key: '', category: '', name: '', isRemote: false}),
    getVideoList: () => of({years: {}, last_fetched_at: '', last_played: null}),
    getPlayStats: () => of(null),
    setIdToken: () => {},
};

const HOME_QUERY = `query Home {
    categories { name courses { id name is_remote } }
    lastFetchedAt
    me {
        lastPlayed {
            video_id end_time speed played_at
            video { id title lecturer duration course { id category name } }
        }
    }
}`;

const PLAY_STATS_QUERY = `query PlayStats {
    me {
        playStats {
            from to updated_at
            total { sessions video_seconds actual_seconds }
            days { date sessions video_seconds actual_seconds }
            recent_hours { date hour sessions video_seconds actual_seconds }
        }
    }
}`;

const COURSE_QUERY = `query Course($id: ID!) {
    course(id: $id) {
        id category name is_remote
        videos {
            id title lecturer record_date duration thumbnail thumbnail_track has_document
            sources { server path src type }
            attachments { server path name size }
        }
    }
    streamKey
}`;

// Polled while watching a course, so it leaves out everything that does not change.
const PROGRESS_QUERY = `query CourseProgress($id: ID!) {
    course(id: $id) {
        videos {
            id
            myPlayRecord { video_id end_time played_at }
            myEvaluation { id video_id type }
        }
    }
}`;

const UPDATE_PLAY_RECORD = `mutation UpdatePlayRecord($uid: String!, $video_id: ID!, $progress: Float!, $speed: Float!, $log: [PlayLogEntryInput!]) {
    updatePlayRecord(uid: $uid, video_id: $video_id, progress: $progress, speed: $speed, log: $log) { video_id }
}`;

const LOG_PLAYER_ERROR = `mutation LogPlayerError($video_id: ID!, $code: Int, $message: String, $source_types: [String!]) {
    logPlayerError(video_id: $video_id, code: $code, message: $message, source_types: $source_types)
}`;

const UPDATE_VIDEO_EVALUATION = `mutation UpdateVideoEvaluation($video_id: ID!, $type: String!, $result: Mixed) {
    updateVideoEvaluation(video_id: $video_id, type: $type, result: $result) { video_id }
}`;

interface HomeQueryData {
    categories: { name: string, courses: { id: string, name: string, is_remote: boolean }[] }[];
    lastFetchedAt: string | null;
    me: {
        lastPlayed: {
            video_id: string,
            end_time: number,
            played_at: string,
            video: {
                id: string,
                title: string,
                lecturer: string | null,
                duration: number | null,
                course: { id: string, category: string | null, name: string },
            },
        } | null,
    } | null;
}

interface CourseQueryData {
    course: {
        id: string,
        category: string,
        name: string,
        is_remote: boolean,
        videos: {
            id: string,
            title: string,
            lecturer: string | null,
            record_date: string | null,
            duration: number | null,
            thumbnail_track: string | null,
            has_document: boolean,
            sources: Lecture['sources'],
            attachments: Lecture['attachments'],
        }[],
    } | null;
    streamKey: string;
}

interface ProgressQueryData {
    course: {
        videos: {
            id: string,
            myPlayRecord: { video_id: string, end_time: number, played_at: string } | null,
            myEvaluation: { id: string, video_id: string, type: string } | null,
        }[],
    } | null;
}

function toCourseListResponse(data: HomeQueryData): CourseListResponse {
    const lastPlayed = data.me?.lastPlayed;
    return {
        years: Object.fromEntries(data.categories.map(category => [
            category.name,
            category.courses.map(course => ({id: Number(course.id), name: course.name, is_remote: course.is_remote})),
        ])),
        last_fetched_at: data.lastFetchedAt,
        last_played: lastPlayed ? {
            video: {
                id: Number(lastPlayed.video.id),
                title: lastPlayed.video.title,
                lecturer: lastPlayed.video.lecturer,
                date: null,
                duration: lastPlayed.video.duration ?? undefined,
                sources: [],
                attachments: [],
                course: {
                    id: Number(lastPlayed.video.course.id),
                    name: lastPlayed.video.course.name,
                    category: lastPlayed.video.course.category,
                },
            },
            played_at: lastPlayed.played_at,
            end_time: lastPlayed.end_time,
        } : null,
    };
}

function toCourseMembers(videos: NonNullable<CourseQueryData['course']>['videos']): CourseMembers {
    const members: CourseMembers = {};
    for (const video of videos) {
        members[video.id] = {
            id: Number(video.id),
            title: video.title,
            lecturer: video.lecturer,
            date: video.record_date,
            duration: video.duration ?? undefined,
            thumbnail_track: video.thumbnail_track,
            has_document: video.has_document,
            sources: video.sources,
            attachments: video.attachments,
        };
    }
    return members;
}

function toProgress(videos: NonNullable<ProgressQueryData['course']>['videos']): { records: PlayHistory, evaluations: { [key: number]: EvaluationRecord } } {
    const records: PlayHistory = {};
    const evaluations: { [key: number]: EvaluationRecord } = {};
    for (const video of videos) {
        if (video.myPlayRecord) {
            records[video.id] = {
                video_id: Number(video.myPlayRecord.video_id),
                end_time: video.myPlayRecord.end_time,
                played_at: video.myPlayRecord.played_at,
            };
        }
        if (video.myEvaluation) {
            evaluations[Number(video.id)] = {
                id: Number(video.myEvaluation.id),
                type: video.myEvaluation.type,
                video_id: Number(video.myEvaluation.video_id),
            };
        }
    }
    return {records, evaluations};
}

export interface CourseMembers {
    [key: string]: Lecture;
}

export interface CourseListResponse {
    years: {
        [key: string]: {
            id: number;
            name: string;
            is_remote: boolean;
        }[];
    };
    last_fetched_at: string | null; // ISO 8601 with UTC offset
    last_played: { video: Lecture, played_at: string, end_time: number } | null;
}

/** Seconds of video watched (2x speed counts double) and seconds actually spent watching. */
export interface PlayStatValues {
    sessions: number;
    video_seconds: number;
    actual_seconds: number;
}

export interface PlayStatDay extends PlayStatValues {
    date: string; // Y-m-d in the server timezone
}

export interface PlayStatHour extends PlayStatDay {
    hour: number; // 0-23
}

export interface PlayStats {
    from: string; // Y-m-d
    to: string; // Y-m-d
    updated_at: string; // ISO 8601 with UTC offset
    total: PlayStatValues;
    days: PlayStatDay[];
    recent_hours: PlayStatHour[];
}

export interface EvaluationRecord {
    id: number;
    type: string;
    video_id: number;
}

export interface Lecture {
    title: string;
    lecturer: string | null;
    date: string | null;
    id?: number; // Server-side ID
    identifier?: string; // Client-side ID, deprecated
    sources: {
        path?: string,
        type: string,
        server: string | null,
        src: string
    }[];
    attachments: {
        server: string | null,
        path: string,
        src?: string,
        name?: string,
        size?: number | null
    }[];
    sourceExternal?: string;
    /** MIME type of sourceExternal */
    sourceExternalType?: string;
    /** WebVTT track of seek thumbnails made by the server (E-Learning videos), with the stream key */
    thumbnail_track?: string | null;
    duration?: number;
    durationInMin?: number;
    history?: PlayHistoryValue;
    is_evaluated?: boolean;
    has_document?: boolean;
    course?: {
        id: number;
        name: string;
        category: string | null;
    };
}

export interface QuizQuestion {
    prompt: string;
    choices: string[];
    answer: number;
    explanation: string;
}

export interface Quiz {
    questions: QuizQuestion[];
    /** The AI model that wrote the quiz; null for a quiz saved before it was recorded. */
    model: string | null;
    /** The date the quiz was saved, as YYYY-MM-DD; null for a quiz saved before it was recorded. */
    updatedAt: string | null;
}

export interface LectureDocInfo {
    id: number; // Server-side ID
    document: string | null;
}

export interface JSend<A> {
    status: string;
    message?: string;
    data?: A;
}

export interface SearchVideoResult {
    id: string;
    title: string;
    lecturer: string;
    duration: number;
    course_id: string;
}

export interface DocumentSearchHit {
    video_id: string;
    course_id: string;
    title: string;
    heading_path: string; // e.g. `Title > Heading > Subheading`
    snippet: string; // raw Markdown excerpt with matches wrapped in `<mark>`
    score: number | null;
    lecturer: string[];
    date: string | null;
}
