import {TestBed} from '@angular/core/testing';
import {Auth, User} from '@angular/fire/auth';
import {AuthService} from './auth.service';

describe('AuthService.user', () => {
    type Listener = (user: User | null) => void;
    // AngularFire hands values over on a later task
    const settle = () => new Promise(resolve => setTimeout(resolve));

    it('does not emit again when Firebase only refreshes the ID token', async () => {
        const onSignIn: Listener[] = [];
        const onTokenRefresh: Listener[] = [];
        const listen = (listeners: Listener[]) => (next: Listener) => {
            listeners.push(next);
            return () => {};
        };
        // getRedirectResult rejects on this bare stub; AuthService logs that.
        spyOn(console, 'error');
        TestBed.configureTestingModule({
            providers: [{provide: Auth, useValue: {onAuthStateChanged: listen(onSignIn), onIdTokenChanged: listen(onTokenRefresh)}}],
        });
        const seen: (User | null)[] = [];
        TestBed.inject(AuthService).user.subscribe(user => seen.push(user));
        const student = {uid: 'u1'} as User;
        await settle();

        // Firebase tells both kinds of listener about a sign-in, and only the token listeners about a refresh.
        [...onSignIn, ...onTokenRefresh].forEach(next => next(student));
        await settle();
        onTokenRefresh.forEach(next => next(student));
        await settle();

        expect(seen).toEqual([null, student]);
    });
});
