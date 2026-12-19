import {Component, inject, ChangeDetectionStrategy} from '@angular/core';
import {AsyncPipe} from '@angular/common';
import {IonButton} from '@ionic/angular/ion-button';
import {IonIcon} from '@ionic/angular/ion-icon';
import {IonItem} from '@ionic/angular/ion-item';
import {IonLabel} from '@ionic/angular/ion-label';
import {IonList} from '@ionic/angular/ion-list';
import {IonPopover} from '@ionic/angular/ion-popover';
import {ModalController} from '@ionic/angular/modal-controller';
import {addIcons} from 'ionicons';
import {
    checkmark,
    colorPaletteOutline,
    moonOutline,
    phonePortraitOutline,
    sunnyOutline,
} from 'ionicons/icons';
import {ulid} from 'ulid';
import {ThemeService} from '../theme.service';
import {ThemeMode} from '../theme/theme.model';

@Component({
    selector: 'app-theme-menu',
    templateUrl: './theme-menu.component.html',
    styleUrls: ['./theme-menu.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [IonButton, IonIcon, IonPopover, IonList, IonItem, IonLabel, AsyncPipe],
})
export class ThemeMenuComponent {
    protected themeService = inject(ThemeService);
    private modalCtrl = inject(ModalController);

    /** The menu can appear on more than one toolbar, so each trigger needs its own id. */
    protected readonly triggerId = 'theme-menu-' + ulid();

    constructor() {
        addIcons({sunnyOutline, moonOutline, phonePortraitOutline, colorPaletteOutline, checkmark});
    }

    async select(mode: ThemeMode): Promise<void> {
        this.themeService.setMode(mode);
        if (mode === 'custom') {
            await this.openEditor();
        }
    }

    private async openEditor(): Promise<void> {
        // Loaded on demand: the editor's form controls are not needed to paint the first page.
        const {ThemeEditorComponent} = await import('./theme-editor.component');
        const modal = await this.modalCtrl.create({
            component: ThemeEditorComponent,
            breakpoints: [0, 0.9],
            initialBreakpoint: 0.9,
            // Otherwise the content is laid out for the full height while the sheet stops at
            // 0.9, and the last part of the editor can never be scrolled into view.
            expandToScroll: false,
        });
        await modal.present();
    }
}
