import {NgModule} from '@angular/core';
import {PreloadAllModules, RouterModule, Routes} from '@angular/router';

import {AuthGuard} from './auth/auth.guard';

const routes: Routes = [
  {path: '', loadComponent: () => import('./welcome/welcome.page').then(m => m.WelcomePage)},
  {path: 'home', loadChildren: () => import('./home/home.module').then( m => m.HomePageModule), canMatch: [AuthGuard]},
  {path: 'privacy-policy', loadComponent: () => import('./privacy-policy/privacy-policy.page').then(m => m.PrivacyPolicyPage)},
];

@NgModule({
  imports: [
    RouterModule.forRoot(routes, { preloadingStrategy: PreloadAllModules })
  ],
  exports: [RouterModule]
})
export class AppRoutingModule { }
