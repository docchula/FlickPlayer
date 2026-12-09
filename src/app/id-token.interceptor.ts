import {HttpContextToken, HttpErrorResponse, HttpInterceptorFn, HttpResponse} from '@angular/common/http';
import {inject} from '@angular/core';
import {Auth} from '@angular/fire/auth';
import {catchError, from, of, switchMap, throwError} from 'rxjs';

/** Marks a request to FlickMan, the only host that may receive the user's ID token. */
export const WITH_ID_TOKEN = new HttpContextToken<boolean>(() => false);

/**
 * Signs a marked request with the user's current ID token, which the Firebase SDK refreshes near expiry.
 * Without a signed-in user nothing is sent and the caller gets a null body.
 */
export const idTokenInterceptor: HttpInterceptorFn = (req, next) => {
    if (!req.context.get(WITH_ID_TOKEN)) {
        return next(req);
    }
    const auth = inject(Auth);
    const send = (forceRefresh: boolean) => from(auth.authStateReady().then(() => auth.currentUser?.getIdToken(forceRefresh))).pipe(
        // Offline while the token needs a refresh: fail like any request that could not be sent.
        catchError(error => throwError(() => error?.code === 'auth/network-request-failed' ? new HttpErrorResponse({status: 0, error}) : error)),
        switchMap(token => token
            ? next(req.clone({setHeaders: {Authorization: 'Bearer ' + token}}))
            : of(new HttpResponse({body: null}))),
    );
    return send(false).pipe(
        catchError(error => error instanceof HttpErrorResponse && error.status === 401 ? send(true) : throwError(() => error)),
    );
};
