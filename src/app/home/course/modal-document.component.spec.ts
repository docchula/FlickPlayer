import {ApplicationRef, Component} from '@angular/core';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {IonApp} from '@ionic/angular/ion-app';
import {ModalController} from '@ionic/angular/modal-controller';
import {provideIonicAngular} from '@ionic/angular/provide';
import {of} from 'rxjs';
import {delay} from 'rxjs/operators';
import {ModalDocumentComponent} from './modal-document.component';
import {formatTimestampLabel, markedWithMath, parseTimestampSeconds} from './markdown-math';
import {ManService} from '../../man.service';

describe('timestamp helpers and Markdown parsing', () => {
    it('parses valid HH:MM:SS timestamps and rejects invalid ones', () => {
        expect(parseTimestampSeconds('00:00:00')).toBe(0);
        expect(parseTimestampSeconds('00:12:34')).toBe(754);
        expect(parseTimestampSeconds('[00:12:34]')).toBe(754);
        expect(parseTimestampSeconds('01:02:34')).toBe(3754);
        expect(parseTimestampSeconds('1:02:34')).toBe(3754);
        expect(parseTimestampSeconds('00:60:00')).toBeNull();
        expect(parseTimestampSeconds('00:12:60')).toBeNull();
        expect(parseTimestampSeconds('12:34')).toBeNull();
        expect(parseTimestampSeconds('[00:12:34')).toBeNull();
        expect(parseTimestampSeconds('not a time')).toBeNull();
    });

    it('formats seconds as MM:SS under an hour and H:MM:SS at an hour or above', () => {
        expect(formatTimestampLabel(0)).toBe('0:00');
        expect(formatTimestampLabel(65)).toBe('1:05');
        expect(formatTimestampLabel(754)).toBe('12:34');
        expect(formatTimestampLabel(3600)).toBe('1:00:00');
        expect(formatTimestampLabel(3754)).toBe('1:02:34');
    });

    it('turns prose [HH:MM:SS] markers into span placeholders and skips code and links', () => {
        const md = [
            '[00:12:34] Paragraph start and [01:02:34] inline.',
            '',
            'Inline `[00:05:00]` stays code, and [00:06:00](https://example.com) stays a link.',
            '',
            '```',
            '[00:07:00] fenced code',
            '```',
            '',
            'Invalid [00:60:00] and [12:34] stay text.',
        ].join('\n');

        const html = markedWithMath.parse(md, {async: false});
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const spans = Array.from(doc.querySelectorAll('span.doc-timestamp')).map(el => el.textContent);

        expect(spans).toEqual(['00:12:34', '01:02:34']);
        expect(doc.querySelector('p code')?.textContent).toBe('[00:05:00]');
        expect(doc.querySelector('a')?.getAttribute('href')).toBe('https://example.com');
        expect(doc.querySelector('pre code')?.textContent).toContain('[00:07:00]');
        expect(doc.body.textContent).toContain('Invalid [00:60:00] and [12:34] stay text.');
    });
});

describe('ModalDocumentComponent', () => {
    let fixture: ComponentFixture<ModalDocumentComponent>;
    let modalDismiss: jasmine.Spy;
    const document = [
        '# Antibiotics',
        '',
        '[00:00:00] Intro',
        '',
        '## Penicillin',
        '',
        '[00:12:34] Text with `[00:99:00]` code',
        '',
        '## Mitral valve',
        '',
        '[01:02:34] Text',
    ].join('\n');

    beforeEach(() => {
        modalDismiss = jasmine.createSpy('dismiss');
        TestBed.configureTestingModule({
            imports: [ModalDocumentComponent],
            providers: [
                {provide: ManService, useValue: {getVideo: () => of({id: 1, document})}},
                {provide: ModalController, useValue: {dismiss: modalDismiss}},
            ],
        });
        fixture = TestBed.createComponent(ModalDocumentComponent);
        fixture.componentInstance.video = {id: 1, title: 'Antibiotics', lecturer: 'A'};
    });

    it('highlights the section from the search hit without changing it after rendering', async () => {
        fixture.componentInstance.headingPath = 'Antibiotics > Mitral Valve';

        // Throws ExpressionChangedAfterItHasBeenCheckedError (NG0100) if the highlight changes after the render
        // Like the app, run a full application tick, which also runs the afterNextRender callbacks
        fixture.autoDetectChanges();
        TestBed.inject(ApplicationRef).tick();
        await fixture.whenStable();
        TestBed.inject(ApplicationRef).tick();

        expect(fixture.componentInstance.activeHeading()).toBe(2);
        expect(fixture.nativeElement.querySelector('.doc-outline a.active')?.textContent).toBe('Mitral valve');
    });

    it('highlights the first heading when there is no search hit', async () => {
        fixture.detectChanges();
        await fixture.whenStable();

        expect(fixture.componentInstance.activeHeading()).toBe(0);
    });

    it('upgrades timestamps to accessible buttons and dismisses with seek seconds on click', async () => {
        fixture.autoDetectChanges();
        TestBed.inject(ApplicationRef).tick();
        await fixture.whenStable();

        const buttons = Array.from(
            fixture.nativeElement.querySelectorAll('button.doc-timestamp') as NodeListOf<HTMLButtonElement>
        );
        expect(buttons.map(b => b.textContent)).toEqual(['Play from 0:00', 'Play from 12:34', 'Play from 1:02:34']);
        expect(buttons.map(b => b.getAttribute('aria-label'))).toEqual([
            'Play from 0:00',
            'Play from 12:34',
            'Play from 1:02:34',
        ]);
        expect(buttons.every(b => b.type === 'button')).toBeTrue();

        buttons[1].click();
        expect(modalDismiss).toHaveBeenCalledWith({seconds: 754}, 'seek');

        buttons[0].click();
        expect(modalDismiss).toHaveBeenCalledWith({seconds: 0}, 'seek');
    });

    it('beside the video, emits seek, full screen at the section being read and close instead of dismissing', async () => {
        const component = fixture.componentInstance;
        component.docked = true;
        const seekTo = jasmine.createSpy('seekTo');
        const fullScreen = jasmine.createSpy('fullScreen');
        const closed = jasmine.createSpy('closed');
        component.seekTo.subscribe(seekTo);
        component.fullScreen.subscribe(fullScreen);
        component.closed.subscribe(closed);
        fixture.autoDetectChanges();
        TestBed.inject(ApplicationRef).tick();
        await fixture.whenStable();

        expect(fixture.nativeElement.classList).toContain('docked');
        fixture.nativeElement.querySelectorAll('button.doc-timestamp')[1].click();
        expect(seekTo).toHaveBeenCalledWith(754);

        component.scrollTo(1);
        fixture.nativeElement.querySelector('ion-icon[name="expand-outline"]').closest('ion-button').click();
        expect(fullScreen).toHaveBeenCalledWith('Penicillin');

        fixture.nativeElement.querySelector('ion-icon[name="close-outline"]').closest('ion-button').click();
        expect(closed).toHaveBeenCalledTimes(1);
        expect(modalDismiss).not.toHaveBeenCalled();
    });

    it('has no full-screen button in the modal', async () => {
        fixture.detectChanges();
        await fixture.whenStable();

        expect(fixture.nativeElement.classList).not.toContain('docked');
        expect(fixture.nativeElement.querySelector('ion-icon[name="expand-outline"]')).toBeNull();
    });

    it('replaces timestamp buttons with plain text when printing', async () => {
        fixture.autoDetectChanges();
        TestBed.inject(ApplicationRef).tick();
        await fixture.whenStable();

        fixture.componentInstance.printPdf();
        const iframe = window.document.getElementById('__transcript_pdf_frame__') as HTMLIFrameElement | null;
        const srcdoc = iframe?.srcdoc ?? '';
        iframe?.remove();

        const printed = new DOMParser().parseFromString(srcdoc, 'text/html');
        expect(printed.querySelectorAll('button').length).toBe(0);
        expect(printed.querySelector('.markdown-body')?.textContent).toContain('[00:12:34]');
        expect(printed.querySelector('.markdown-body')?.textContent).not.toContain('Play from 12:34');
        // Live modal DOM keeps its interactive buttons intact
        expect(fixture.nativeElement.querySelectorAll('button.doc-timestamp').length).toBe(3);
    });
});

@Component({selector: 'app-host', template: '<ion-app></ion-app>', imports: [IonApp]})
class HostComponent {}

const filler = Array.from({length: 40}, (_, i) => `Paragraph ${i} of filler text that takes some vertical room.`).join('\n\n');
const longDocument = `# Antibiotics\n\n${filler}\n\n## Penicillin\n\n${filler}\n\n## Mitral valve\n\n${filler}`;

// Presents the real modal, so scrolling depends on layout like in the app.
describe('ModalDocumentComponent presented', () => {
    // 0ms: the document renders while the modal is still hidden, before it is presented
    for (const ms of [0, 50, 400]) {
        it(`scrolls to the search hit section (response after ${ms}ms)`, async () => {
            TestBed.configureTestingModule({
                imports: [HostComponent],
                providers: [
                    provideIonicAngular(),
                    {provide: ManService, useValue: {getVideo: () => of({id: 1, document: longDocument}).pipe(delay(ms))}},
                ],
            });
            const host = TestBed.createComponent(HostComponent);
            host.autoDetectChanges();
            const modal = await TestBed.inject(ModalController).create({
                component: ModalDocumentComponent,
                componentProps: {video: {id: 1, title: 'Antibiotics', lecturer: 'A'}, headingPath: 'Antibiotics > Mitral valve'},
            });
            await modal.present();
            await new Promise(r => setTimeout(r, 1500));
            const content = modal.querySelector('ion-content');
            const scrollEl = await content.getScrollElement();
            const heading = Array.from(modal.querySelectorAll('h2')).find(h => h.textContent === 'Mitral valve');
            const headingTop = heading.getBoundingClientRect().top - scrollEl.getBoundingClientRect().top;
            expect(scrollEl.scrollTop).toBeGreaterThan(1000);
            expect(Math.abs(headingTop)).toBeLessThan(5);
            await modal.dismiss();
        });
    }

    it('dismisses with seek payload when a rendered timestamp button is clicked', async () => {
        const docWithTimestamp = '# Antibiotics\n\n[00:12:34] Penicillin inhibits cell wall synthesis.';
        TestBed.configureTestingModule({
            imports: [HostComponent],
            providers: [
                provideIonicAngular(),
                {provide: ManService, useValue: {getVideo: () => of({id: 1, document: docWithTimestamp})}},
            ],
        });
        const host = TestBed.createComponent(HostComponent);
        host.autoDetectChanges();
        const modal = await TestBed.inject(ModalController).create({
            component: ModalDocumentComponent,
            componentProps: {video: {id: 1, title: 'Antibiotics', lecturer: 'A'}},
        });
        await modal.present();
        await new Promise(r => setTimeout(r, 300));

        const button = modal.querySelector<HTMLButtonElement>('button.doc-timestamp');
        expect(button?.textContent).toBe('Play from 12:34');

        const dismissed = modal.onDidDismiss();
        button!.click();
        const result = await dismissed;

        expect(result.role).toBe('seek');
        expect(result.data).toEqual({seconds: 754});
    });
});
