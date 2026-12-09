import {enableProdMode, importProvidersFrom, inject, provideAppInitializer } from '@angular/core';

import {environment} from './environments/environment';
import {RouteReuseStrategy} from '@angular/router';
import {IonicRouteStrategy} from '@ionic/angular/ionic-route-strategy';
import {provideIonicAngular} from '@ionic/angular/provide';
import {initializeApp, provideFirebaseApp} from '@angular/fire/app';
import {getAuth, provideAuth} from '@angular/fire/auth';
import {getAnalytics, provideAnalytics, ScreenTrackingService, UserTrackingService} from '@angular/fire/analytics';
import {getPerformance, providePerformance} from '@angular/fire/performance';
import {getRemoteConfig, provideRemoteConfig} from '@angular/fire/remote-config';
import {provideHttpClient, withFetch, withInterceptors} from '@angular/common/http';
import {providePrimeNG} from 'primeng/config';
import {bootstrapApplication, BrowserModule} from '@angular/platform-browser';
import {AppRoutingModule} from './app/app-routing.module';
import {WelcomePageModule} from './app/welcome/welcome.module';
import {ServiceWorkerModule} from '@angular/service-worker';
import {AppComponent} from './app/app.component';
import {ThemeService} from './app/theme.service';
import {idTokenInterceptor} from './app/id-token.interceptor';

if (environment.production) {
  enableProdMode();
}

bootstrapApplication(AppComponent, {
    providers: [
        importProvidersFrom(BrowserModule, AppRoutingModule, WelcomePageModule, ServiceWorkerModule.register('ngsw-worker.js', {enabled: environment.production})),
        {provide: RouteReuseStrategy, useClass: IonicRouteStrategy},
        // Start theming before the first page renders, so the saved theme is live from the outset.
        provideAppInitializer(() => {
            inject(ThemeService);
        }),
        provideIonicAngular(),
        provideFirebaseApp(() => initializeApp(environment.firebase)),
        provideAuth(() => getAuth()),
        provideAnalytics(() => getAnalytics()),
        providePerformance(() => getPerformance()),
        provideRemoteConfig(() => getRemoteConfig()),
        provideHttpClient(withFetch(), withInterceptors([idTokenInterceptor])),
        ScreenTrackingService,
        UserTrackingService,
        // The Aura theme preset is applied by ModalEvaluationComponent, the only PrimeNG user,
        // so it stays out of the initial bundle.
        providePrimeNG(),
    ],
})
  .catch(err => console.log(err));
