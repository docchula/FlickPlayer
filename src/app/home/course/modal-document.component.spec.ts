import {ApplicationRef, Component} from '@angular/core';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {IonApp} from '@ionic/angular/ion-app';
import {ModalController} from '@ionic/angular/modal-controller';
import {provideIonicAngular} from '@ionic/angular/provide';
import {of} from 'rxjs';
import {delay} from 'rxjs/operators';
import {renderDiagrams} from './markdown-diagram';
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
});

describe('ModalDocumentComponent mermaid diagrams', () => {
    const createModal = (doc: string) => {
        TestBed.configureTestingModule({
            imports: [ModalDocumentComponent],
            providers: [
                {provide: ManService, useValue: {getVideo: () => of({id: 1, document: doc})}},
                {provide: ModalController, useValue: {dismiss: jasmine.createSpy('dismiss')}},
            ],
        });
        const fixture = TestBed.createComponent(ModalDocumentComponent);
        fixture.componentInstance.video = {id: 1, title: 'Neuroanatomy', lecturer: 'Dr. A'};
        fixture.autoDetectChanges();
        TestBed.inject(ApplicationRef).tick();
        return fixture;
    };

    const waitUntil = async (predicate: () => boolean, timeoutMs = 5000) => {
        const deadline = Date.now() + timeoutMs;
        while (!predicate() && Date.now() < deadline) {
            await new Promise(resolve => setTimeout(resolve, 25));
        }
    };

    afterEach(() => {
        document.getElementById('__transcript_pdf_frame__')?.remove();
    });

    it('renders plain articles without mermaid blocks with no diagram containers', async () => {
        const fixture = createModal('# Intro\n\nPlain text\n\n```ts\nconst x = 1;\n```');
        await fixture.whenStable();

        expect(fixture.nativeElement.querySelectorAll('.mermaid-diagram').length).toBe(0);
        expect(fixture.nativeElement.querySelector('pre code')?.textContent).toContain('const x = 1;');
    });

    it('renders a valid mermaid fenced block as SVG and preserves it in printPdf() iframe HTML', async () => {
        const md = '# Pathway\n\n```mermaid\nflowchart LR\n  A["ACh Release<br/>หลั่งสารสื่อประสาท"] --> B["Nicotinic Receptor"]\n```\n';
        const fixture = createModal(md);

        await waitUntil(() => Boolean(fixture.nativeElement.querySelector('.mermaid-diagram.diagram-rendered svg')));

        const container = fixture.nativeElement.querySelector('.mermaid-diagram');
        const svg = container?.querySelector('svg');
        expect(container?.classList.contains('diagram-rendered')).toBeTrue();
        expect(svg).toBeTruthy();
        expect(svg?.querySelector('foreignObject')).toBeNull();
        expect(svg?.textContent).toContain('ACh Release');

        fixture.componentInstance.printPdf();
        const iframe = document.getElementById('__transcript_pdf_frame__') as HTMLIFrameElement | null;
        const srcdoc = iframe?.srcdoc ?? '';
        iframe?.remove();

        expect(srcdoc).toContain('<svg');
        expect(srcdoc).toContain('svg { max-width: 100%; height: auto; page-break-inside: avoid; }');
    });

    it('falls back to raw pre/code with no script tags when mermaid syntax is invalid', async () => {
        const md = '# Broken\n\n```mermaid\nflowchart LR\n  A --> --> <script>alert(1)</script>\n```\n';
        const fixture = createModal(md);

        await renderDiagrams(fixture.nativeElement);

        const container = fixture.nativeElement.querySelector('.mermaid-diagram');
        expect(container).toBeTruthy();
        expect(container?.classList.contains('diagram-rendered')).toBeFalse();
        expect(container?.querySelector('svg')).toBeNull();
        expect(container?.querySelector('script')).toBeNull();
        expect(container?.querySelector('pre code')?.textContent).toContain('A --> -->');
        expect(document.querySelector('[id^="dmermaid-diagram-"]')).toBeNull();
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
