import {TestBed} from '@angular/core/testing';
import {HttpClient, HttpContext, HttpErrorResponse, provideHttpClient, withInterceptors} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {Auth} from '@angular/fire/auth';
import {idTokenInterceptor, WITH_ID_TOKEN} from './id-token.interceptor';

describe('idTokenInterceptor', () => {
    const FLICKMAN = 'https://flick-man-app.docchula.com/graphql';
    const flagged = {context: new HttpContext().set(WITH_ID_TOKEN, true)};

    let auth: {authStateReady: () => Promise<void>, currentUser: {getIdToken: jasmine.Spy} | null};
    let user: {getIdToken: jasmine.Spy};
    let http: HttpClient;
    let httpMock: HttpTestingController;

    const settle = () => new Promise(resolve => setTimeout(resolve));
    const unauthorized = {status: 401, statusText: 'Unauthorized'};

    beforeEach(() => {
        user = {getIdToken: jasmine.createSpy('getIdToken').and.callFake((forceRefresh?: boolean) => Promise.resolve(forceRefresh ? 'refreshed' : 'current'))};
        auth = {authStateReady: () => Promise.resolve(), currentUser: user};
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(withInterceptors([idTokenInterceptor])),
                provideHttpClientTesting(),
                {provide: Auth, useValue: auth},
            ],
        });
        http = TestBed.inject(HttpClient);
        httpMock = TestBed.inject(HttpTestingController);
    });

    afterEach(() => httpMock.verify());

    it('waits for Firebase to restore the session, then sends the token it holds now', async () => {
        let restored: () => void;
        auth.currentUser = null;
        auth.authStateReady = () => new Promise(resolve => restored = resolve);

        http.get(FLICKMAN, flagged).subscribe();
        await settle();
        httpMock.expectNone(FLICKMAN);

        auth.currentUser = user;
        restored();
        await settle();
        const req = httpMock.expectOne(FLICKMAN);
        expect(req.request.headers.get('Authorization')).toBe('Bearer current');
        req.flush({});
    });

    it('leaves a request to another host without a token', async () => {
        http.get('https://www.googleapis.com/youtube/v3/videos').subscribe();
        await settle();

        const req = httpMock.expectOne('https://www.googleapis.com/youtube/v3/videos');
        expect(req.request.headers.has('Authorization')).toBeFalse();
        expect(user.getIdToken).not.toHaveBeenCalled();
        req.flush({});
    });

    it('retries a 401 once with a refreshed token', async () => {
        let body: unknown;
        http.get(FLICKMAN, flagged).subscribe(b => body = b);
        await settle();
        httpMock.expectOne(FLICKMAN).flush(null, unauthorized);
        await settle();

        const retry = httpMock.expectOne(FLICKMAN);
        expect(retry.request.headers.get('Authorization')).toBe('Bearer refreshed');
        retry.flush({data: 'ok'});
        expect(body).toEqual({data: 'ok'});
    });

    it('passes a second 401 to the caller', async () => {
        let error: HttpErrorResponse;
        http.get(FLICKMAN, flagged).subscribe({error: e => error = e});
        await settle();
        httpMock.expectOne(FLICKMAN).flush(null, unauthorized);
        await settle();
        httpMock.expectOne(FLICKMAN).flush(null, unauthorized);
        await settle();

        httpMock.expectNone(FLICKMAN);
        expect(error.status).toBe(401);
    });

    it('reports a token refresh that fails offline as a network error', async () => {
        user.getIdToken.and.rejectWith({code: 'auth/network-request-failed'});
        let error: HttpErrorResponse;
        http.get(FLICKMAN, flagged).subscribe({error: e => error = e});
        await settle();

        httpMock.expectNone(FLICKMAN);
        expect(error.status).toBe(0);
    });

    it('sends nothing without a signed-in user and gives the caller null', async () => {
        auth.currentUser = null;
        let body: unknown = 'not emitted';
        http.post(FLICKMAN, {query: '{ me { id } }'}, flagged).subscribe(b => body = b);
        await settle();

        httpMock.expectNone(FLICKMAN);
        expect(body).toBeNull();
    });
});
