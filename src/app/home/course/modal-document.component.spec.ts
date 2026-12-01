import {ApplicationRef, Component} from '@angular/core';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {IonApp} from '@ionic/angular/ion-app';
import {ModalController} from '@ionic/angular/modal-controller';
import {provideIonicAngular} from '@ionic/angular/provide';
import {of} from 'rxjs';
import {delay} from 'rxjs/operators';
import {attachDiagramSaveButtons, saveSvgAsPng} from './diagram-export';
import {ModalDocumentComponent} from './modal-document.component';
import {ManService} from '../../man.service';

describe('ModalDocumentComponent', () => {
    let fixture: ComponentFixture<ModalDocumentComponent>;
    const document = '# Antibiotics\n\nIntro\n\n## Penicillin\n\nText\n\n## Mitral valve\n\nText';

    beforeEach(() => {
        TestBed.configureTestingModule({
            imports: [ModalDocumentComponent],
            providers: [
                {provide: ManService, useValue: {getVideo: () => of({id: 1, document})}},
                {provide: ModalController, useValue: {dismiss: jasmine.createSpy('dismiss')}},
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

    it('sets user-select to text on .markdown-body and .lecture-meta', async () => {
        fixture.detectChanges();
        await fixture.whenStable();

        const body = fixture.nativeElement.querySelector('.markdown-body');
        const meta = fixture.nativeElement.querySelector('.lecture-meta');
        expect(getComputedStyle(body).userSelect).toBe('text');
        expect(getComputedStyle(meta).userSelect).toBe('text');
    });

    it('copies readable text via navigator.clipboard.writeText and shows confirmation', async () => {
        fixture.detectChanges();
        await fixture.whenStable();

        const writeText = jasmine.createSpy('writeText').and.resolveTo();
        const origClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
        Object.defineProperty(navigator, 'clipboard', {value: {writeText}, configurable: true});
        try {
            await fixture.componentInstance.copyText();
            fixture.detectChanges();

            expect(writeText).toHaveBeenCalledTimes(1);
            const copiedText = writeText.calls.mostRecent().args[0] as string;
            expect(copiedText).toContain('Antibiotics');
            expect(copiedText).toContain('Penicillin');
            expect(fixture.componentInstance.copied()).toBeTrue();
            expect(fixture.nativeElement.querySelector('ion-button[aria-label="Copied"]')).toBeTruthy();
        } finally {
            if (origClipboard) {
                Object.defineProperty(navigator, 'clipboard', origClipboard);
            } else {
                delete (navigator as {clipboard?: unknown}).clipboard;
            }
        }
    });

    it('falls back to DOM selection when navigator.clipboard rejects', async () => {
        fixture.detectChanges();
        await fixture.whenStable();

        const writeText = jasmine.createSpy('writeText').and.rejectWith(new Error('denied'));
        const origClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
        Object.defineProperty(navigator, 'clipboard', {value: {writeText}, configurable: true});
        const execSpy = spyOn(window.document, 'execCommand').and.returnValue(true);
        try {
            await fixture.componentInstance.copyText();

            expect(writeText).toHaveBeenCalled();
            expect(window.getSelection()?.toString()).toContain('Penicillin');
            expect(execSpy).toHaveBeenCalledWith('copy');
            expect(fixture.componentInstance.copied()).toBeTrue();
        } finally {
            window.getSelection()?.removeAllRanges();
            if (origClipboard) {
                Object.defineProperty(navigator, 'clipboard', origClipboard);
            } else {
                delete (navigator as {clipboard?: unknown}).clipboard;
            }
        }
    });

    it('falls back to DOM selection when navigator.clipboard is unavailable', async () => {
        fixture.detectChanges();
        await fixture.whenStable();

        const origClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
        Object.defineProperty(navigator, 'clipboard', {value: undefined, configurable: true});
        const execSpy = spyOn(window.document, 'execCommand').and.returnValue(true);
        try {
            await fixture.componentInstance.copyText();

            expect(window.getSelection()?.toString()).toContain('Mitral valve');
            expect(execSpy).toHaveBeenCalledWith('copy');
        } finally {
            window.getSelection()?.removeAllRanges();
            if (origClipboard) {
                Object.defineProperty(navigator, 'clipboard', origClipboard);
            } else {
                delete (navigator as {clipboard?: unknown}).clipboard;
            }
        }
    });

    it('attaches a single Save image button per diagram and excludes it from printPdf()', async () => {
        fixture.detectChanges();
        await fixture.whenStable();

        const markdownBody = fixture.nativeElement.querySelector('.markdown-body') as HTMLElement;
        const diagram = window.document.createElement('div');
        diagram.className = 'mermaid-diagram';
        diagram.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60" fill="#2563eb"/></svg>';
        markdownBody.appendChild(diagram);

        attachDiagramSaveButtons(fixture.nativeElement, 'Antibiotics');
        attachDiagramSaveButtons(fixture.nativeElement, 'Antibiotics');

        const buttons = diagram.querySelectorAll('.diagram-save-btn');
        expect(buttons.length).toBe(1);
        expect(buttons[0].textContent).toBe('Save image');

        fixture.componentInstance.printPdf();
        const iframe = window.document.getElementById('__transcript_pdf_frame__') as HTMLIFrameElement | null;
        const srcdoc = iframe?.srcdoc ?? '';
        iframe?.remove();

        expect(srcdoc).toContain('mermaid-diagram');
        expect(srcdoc).not.toContain('diagram-save-btn');
    });
});

describe('diagram export', () => {
    function makeDiagramSvg(): SVGSVGElement {
        const container = document.createElement('div');
        container.className = 'mermaid-diagram';
        container.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50" viewBox="0 0 100 50"><rect width="100" height="50" fill="#1976d2"/><text x="10" y="30" fill="#fff">A</text></svg>';
        document.body.appendChild(container);
        return container.querySelector('svg') as SVGSVGElement;
    }

    function stubShare(canShare: unknown, share: unknown): () => void {
        const origCanShare = Object.getOwnPropertyDescriptor(navigator, 'canShare');
        const origShare = Object.getOwnPropertyDescriptor(navigator, 'share');
        Object.defineProperty(navigator, 'canShare', {value: canShare, configurable: true});
        Object.defineProperty(navigator, 'share', {value: share, configurable: true});
        return () => {
            if (origCanShare) {
                Object.defineProperty(navigator, 'canShare', origCanShare);
            } else {
                delete (navigator as {canShare?: unknown}).canShare;
            }
            if (origShare) {
                Object.defineProperty(navigator, 'share', origShare);
            } else {
                delete (navigator as {share?: unknown}).share;
            }
        };
    }

    it('rasterizes SVG to a PNG File and invokes navigator.share when supported', async () => {
        const svg = makeDiagramSvg();
        const shareSpy = jasmine.createSpy('share').and.resolveTo();
        const restore = stubShare(() => true, shareSpy);
        try {
            await saveSvgAsPng(svg, 'diagram.png', 'Antibiotics');

            expect(shareSpy).toHaveBeenCalledTimes(1);
            const payload = shareSpy.calls.mostRecent().args[0] as {files: File[]; title: string};
            expect(payload.title).toBe('Antibiotics');
            expect(payload.files.length).toBe(1);
            const file = payload.files[0];
            expect(file.name).toBe('diagram.png');
            expect(file.type).toBe('image/png');
            const header = new Uint8Array(await file.arrayBuffer()).slice(0, 4);
            expect(Array.from(header)).toEqual([0x89, 0x50, 0x4e, 0x47]);
        } finally {
            restore();
            svg.parentElement?.remove();
        }
    });

    it('falls back to anchor download and revokes object URL when canShare is unavailable', async () => {
        const svg = makeDiagramSvg();
        const restore = stubShare(undefined, undefined);
        const createdUrls: string[] = [];
        const origCreate = URL.createObjectURL.bind(URL);
        spyOn(URL, 'createObjectURL').and.callFake((obj: Blob | MediaSource) => {
            const url = origCreate(obj);
            createdUrls.push(url);
            return url;
        });
        const revokeSpy = spyOn(URL, 'revokeObjectURL').and.callThrough();
        let clickedDownload = '';
        let clickedHref = '';
        spyOn(HTMLAnchorElement.prototype, 'click').and.callFake(function (this: HTMLAnchorElement) {
            clickedDownload = this.download;
            clickedHref = this.href;
        });
        try {
            await saveSvgAsPng(svg, 'diagram.png', 'Antibiotics');
            await new Promise(r => setTimeout(r, 150));

            expect(clickedDownload).toBe('diagram.png');
            expect(clickedHref).toBe(createdUrls[0]);
            expect(revokeSpy).toHaveBeenCalledWith(createdUrls[0]);
        } finally {
            restore();
            svg.parentElement?.remove();
        }
    });

    it('ignores AbortError when the user cancels the share sheet', async () => {
        const svg = makeDiagramSvg();
        const abort = new DOMException('cancelled', 'AbortError');
        const restore = stubShare(() => true, jasmine.createSpy('share').and.rejectWith(abort));
        const clickSpy = spyOn(HTMLAnchorElement.prototype, 'click');
        try {
            await expectAsync(saveSvgAsPng(svg, 'diagram.png', 'Antibiotics')).toBeResolved();
            expect(clickSpy).not.toHaveBeenCalled();
        } finally {
            restore();
            svg.parentElement?.remove();
        }
    });

    it('invokes share when clicking the attached Save image button', async () => {
        const svg = makeDiagramSvg();
        const container = svg.parentElement as HTMLElement;
        let resolveShare!: () => void;
        const shareCalled = new Promise<void>(r => resolveShare = r);
        const shareSpy = jasmine.createSpy('share').and.callFake(() => {
            resolveShare();
            return Promise.resolve();
        });
        const restore = stubShare(() => true, shareSpy);
        try {
            attachDiagramSaveButtons(container.parentElement as HTMLElement, 'Antibiotics');
            const btn = container.querySelector('.diagram-save-btn') as HTMLButtonElement;
            btn.click();
            await shareCalled;
            expect(shareSpy).toHaveBeenCalledTimes(1);
        } finally {
            restore();
            container.remove();
        }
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
});
