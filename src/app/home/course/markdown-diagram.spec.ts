import {ApplicationRef} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {ModalController} from '@ionic/angular/modal-controller';
import {of} from 'rxjs';
import {ManService} from '../../man.service';
import {renderDiagrams} from './markdown-diagram';
import {ModalDocumentComponent} from './modal-document.component';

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
