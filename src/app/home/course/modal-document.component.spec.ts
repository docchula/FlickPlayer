import {ApplicationRef, Component, ChangeDetectionStrategy} from '@angular/core';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {IonApp} from '@ionic/angular/ion-app';
import {ModalController} from '@ionic/angular/modal-controller';
import {provideIonicAngular} from '@ionic/angular/provide';
import {of} from 'rxjs';
import {delay} from 'rxjs/operators';
import {ModalDocumentComponent} from './modal-document.component';
import {renderMermaidForPrint} from './mermaid-diagrms';
import {ManService, QuizQuestion} from '../../man.service';

async function waitFor<T>(check: () => T | null | undefined, timeoutMs = 5000): Promise<T> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        const value = check();
        if (value) {
            return value;
        }
        await new Promise(r => setTimeout(r, 25));
    }
    throw new Error('Timed out waiting for Mermaid diagram to render');
}

import {formatTimestampLabel, markedWithMath, parseTimestampSeconds} from './markdown-math';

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
                {provide: ManService, useValue: {getVideo: () => of({id: 1, document}), getVideoQuiz: () => of(null)}},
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
        expect(buttons.map(b => b.textContent)).toEqual(['0:00', '12:34', '1:02:34']);
        expect(buttons.every(b => !!b.querySelector('ion-icon[name="play-outline"]'))).toBeTrue();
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

    it('removes timestamp buttons from the printout', async () => {
        fixture.autoDetectChanges();
        TestBed.inject(ApplicationRef).tick();
        await fixture.whenStable();

        fixture.componentInstance.printPdf();
        const iframe = window.document.getElementById('__transcript_pdf_frame__') as HTMLIFrameElement | null;
        const srcdoc = iframe?.srcdoc ?? '';
        iframe?.remove();

        const printed = new DOMParser().parseFromString(srcdoc, 'text/html');
        expect(printed.querySelectorAll('button').length).toBe(0);
        expect(printed.querySelector('.markdown-body')?.textContent).not.toContain('[00:12:34]');
        expect(printed.querySelector('.markdown-body')?.textContent).not.toContain('12:34');
        // Live modal DOM keeps its interactive buttons intact
        expect(fixture.nativeElement.querySelectorAll('button.doc-timestamp').length).toBe(3);
    });
});

describe('ModalDocumentComponent mermaid rendering', () => {
    function createFixture(markdown: string): ComponentFixture<ModalDocumentComponent> {
        TestBed.configureTestingModule({
            imports: [ModalDocumentComponent],
            providers: [
                {provide: ManService, useValue: {getVideo: () => of({id: 1, document: markdown}), getVideoQuiz: () => of(null)}},
                {provide: ModalController, useValue: {dismiss: jasmine.createSpy('dismiss')}},
            ],
        });
        const fixture = TestBed.createComponent(ModalDocumentComponent);
        fixture.componentInstance.video = {id: 1, title: 'Antibiotics', lecturer: 'A'};
        fixture.autoDetectChanges();
        TestBed.inject(ApplicationRef).tick();
        return fixture;
    }

    it('renders mermaid code blocks as SVG diagrams and stores source for printing', async () => {
        const source = 'flowchart TD\n    A[Penicillin] --> B[Cell wall]';
        const fixture = createFixture(`# Antibiotics\n\n\`\`\`mermaid\n${source}\n\`\`\``);
        await fixture.whenStable();

        const svg = await waitFor(() => fixture.nativeElement.querySelector('.mermaid-diagram svg') as SVGSVGElement | null);
        const container = fixture.nativeElement.querySelector('.mermaid-diagram') as HTMLElement;

        expect(container.dataset['mermaid']?.trim()).toBe(source);
        expect(svg.textContent).toContain('Penicillin');
        expect(svg.textContent).toContain('Cell wall');
        expect(fixture.nativeElement.querySelector('pre > code.language-mermaid')).toBeNull();
    });

    it('keeps the original code block when mermaid syntax is invalid', async () => {
        const invalidSource = 'not valid mermaid syntax %%%';
        const validSource = 'flowchart LR\n    A[Start] --> B[End]';
        // Place the invalid block before the valid one: once the valid SVG appears,
        // the sequential renderMermaidBlocks loop has already processed and reverted the invalid block.
        const fixture = createFixture(
            `# Diagrams\n\n\`\`\`mermaid\n${invalidSource}\n\`\`\`\n\n\`\`\`mermaid\n${validSource}\n\`\`\``,
        );
        await fixture.whenStable();

        await waitFor(() => fixture.nativeElement.querySelector('.mermaid-diagram svg'));

        const diagrams = fixture.nativeElement.querySelectorAll('.mermaid-diagram');
        const fallbackCode = fixture.nativeElement.querySelector('pre > code.language-mermaid') as HTMLElement | null;

        expect(diagrams.length).toBe(1);
        expect(fallbackCode?.textContent?.trim()).toBe(invalidSource);
    });

    it('re-renders mermaid diagrams to static SVG for printing and falls back on invalid data', async () => {
        const source = 'flowchart TD\n    A[Penicillin] --> B[Cell wall]';
        const fixture = createFixture(`# Antibiotics\n\n\`\`\`mermaid\n${source}\n\`\`\``);
        await fixture.whenStable();
        await waitFor(() => fixture.nativeElement.querySelector('.mermaid-diagram svg'));

        const markdownEl = fixture.nativeElement.querySelector('.markdown-body') as HTMLElement;
        const printBody = markdownEl.cloneNode(true) as HTMLElement;

        // Add an invalid diagram placeholder to also verify print fallback behavior
        const broken = document.createElement('div');
        broken.className = 'mermaid-diagram';
        broken.dataset['mermaid'] = 'not valid mermaid syntax %%%';
        printBody.appendChild(broken);

        await renderMermaidForPrint(printBody);

        const printedSvg = printBody.querySelector('.mermaid-diagram svg');
        const fallbackPre = printBody.querySelector('pre > code');

        expect(printedSvg).not.toBeNull();
        expect(printedSvg?.textContent).toContain('Penicillin');
        expect(printedSvg?.textContent).toContain('Cell wall');
        expect(fallbackPre?.textContent).toBe('not valid mermaid syntax %%%');
    });
});

describe('ModalDocumentComponent quiz tab', () => {
    const sampleDoc = '# Antibiotics\n\nIntro';
    const sampleQuiz: QuizQuestion[] = [
        {
            prompt: 'Which drug inhibits cell wall synthesis?',
            choices: ['Penicillin', 'Gentamicin', 'Ciprofloxacin'],
            answer: 0,
            explanation: 'Penicillin is a beta-lactam antibiotic targeting peptidoglycan cross-linking.',
        },
        {
            prompt: 'Which target does aminoglycoside bind?',
            choices: ['50S subunit', '30S subunit'],
            answer: 1,
            explanation: 'Aminoglycosides bind the bacterial 30S ribosomal subunit.',
        },
    ];

    function createComponent(quiz: QuizQuestion[] | null): ComponentFixture<ModalDocumentComponent> {
        TestBed.configureTestingModule({
            imports: [ModalDocumentComponent],
            providers: [
                {provide: ManService, useValue: {getVideo: () => of({id: 1, document: sampleDoc}), getVideoQuiz: () => of(quiz)}},
                {provide: ModalController, useValue: {dismiss: jasmine.createSpy('dismiss')}},
            ],
        });
        const fixture = TestBed.createComponent(ModalDocumentComponent);
        fixture.componentInstance.video = {id: 1, title: 'Antibiotics', lecturer: 'A'};
        fixture.detectChanges();
        return fixture;
    }

    function switchToQuiz(fixture: ComponentFixture<ModalDocumentComponent>) {
        const segment = fixture.nativeElement.querySelector('ion-segment');
        segment.dispatchEvent(new CustomEvent('ionChange', {detail: {value: 'quiz'}}));
        fixture.detectChanges();
    }

    for (const emptyQuiz of [null, []] as Array<QuizQuestion[] | null>) {
        it(`hides the segment when quiz is ${JSON.stringify(emptyQuiz)}`, () => {
            const fixture = createComponent(emptyQuiz);
            expect(fixture.nativeElement.querySelector('ion-segment')).toBeNull();
        });
    }

    it('shows the segment when quiz has questions and hides Print on the Quiz tab', () => {
        const fixture = createComponent(sampleQuiz);
        const el: HTMLElement = fixture.nativeElement;

        expect(el.querySelector('ion-segment')).not.toBeNull();
        expect(el.querySelector('ion-button[aria-label="Print"]')).not.toBeNull();

        switchToQuiz(fixture);

        expect(el.querySelector('ion-button[aria-label="Print"]')).toBeNull();
        expect(el.querySelector('.quiz-view .ai-disclaimer')?.textContent).toContain('AI-generated');
        const prompts = Array.from(el.querySelectorAll('.quiz-prompt')).map(n => n.textContent?.trim());
        expect(prompts).toEqual([
            '1. Which drug inhibits cell wall synthesis?',
            '2. Which target does aminoglycoside bind?',
        ]);
    });

    it('reveals feedback, explanation, and score for right and wrong picks, and Reset clears them', () => {
        const fixture = createComponent(sampleQuiz);
        const el: HTMLElement = fixture.nativeElement;
        switchToQuiz(fixture);

        expect(el.querySelector('.quiz-score')?.textContent?.trim()).toBe('Score: 0 / 2');
        expect(el.querySelectorAll('.quiz-feedback').length).toBe(0);

        const cards = el.querySelectorAll('.quiz-card');
        cards[0].querySelectorAll<HTMLButtonElement>('.quiz-choice')[0].click();
        fixture.detectChanges();

        expect(cards[0].querySelector('.quiz-feedback')?.textContent).toContain('Correct.');
        expect(cards[0].querySelector('.quiz-feedback')?.textContent).toContain(sampleQuiz[0].explanation);
        expect(cards[0].querySelectorAll('.quiz-choice')[0].classList).toContain('correct');
        expect(el.querySelector('.quiz-score')?.textContent?.trim()).toBe('Score: 1 / 2');

        cards[1].querySelectorAll<HTMLButtonElement>('.quiz-choice')[0].click();
        fixture.detectChanges();

        expect(cards[1].querySelector('.quiz-feedback')?.textContent).toContain('Incorrect.');
        expect(cards[1].querySelector('.quiz-feedback')?.textContent).toContain(sampleQuiz[1].explanation);
        expect(cards[1].querySelectorAll('.quiz-choice')[0].classList).toContain('wrong');
        expect(cards[1].querySelectorAll('.quiz-choice')[1].classList).toContain('correct');
        expect(el.querySelector('.quiz-score')?.textContent?.trim()).toBe('Score: 1 / 2');

        el.querySelector<HTMLElement>('.quiz-bar ion-button')!.click();
        fixture.detectChanges();

        expect(el.querySelectorAll('.quiz-feedback').length).toBe(0);
        expect(el.querySelectorAll('.quiz-choice.correct, .quiz-choice.wrong').length).toBe(0);
        expect(el.querySelector('.quiz-score')?.textContent?.trim()).toBe('Score: 0 / 2');
    });
});

@Component({selector: 'app-host', template: '<ion-app></ion-app>', changeDetection: ChangeDetectionStrategy.Eager,
 imports: [IonApp]})
class HostComponent {}

const filler = Array.from({length: 40}, (_, i) => `Paragraph ${i} of filler text that takes some vertical room.`).join('\n\n');
const longDocument = `# Antibiotics\n\n${filler}\n\n## Penicillin\n\n${filler}\n\n## Mitral valve\n\n${filler}`;
const mermaidDiagram = '```mermaid\nflowchart TD\n    A[Step 1] --> B[Step 2]\n    B --> C[Step 3]\n    C --> D[Step 4]\n```';
const longDocumentWithMermaid = `# Antibiotics\n\n${filler}\n\n## Penicillin\n\n${mermaidDiagram}\n\n${filler}\n\n## Mitral valve\n\n${filler}`;

// Presents the real modal, so scrolling depends on layout like in the app.
describe('ModalDocumentComponent presented', () => {
    // 0ms: the document renders while the modal is still hidden, before it is presented
    for (const ms of [0, 50, 400]) {
        it(`scrolls to the search hit section (response after ${ms}ms)`, async () => {
            TestBed.configureTestingModule({
                imports: [HostComponent],
                providers: [
                    provideIonicAngular(),
                    {provide: ManService, useValue: {getVideo: () => of({id: 1, document: longDocument}).pipe(delay(ms)), getVideoQuiz: () => of(null)}},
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
            const scrollEl = await content!.getScrollElement();
            const heading = Array.from(modal.querySelectorAll('h2')).find(h => h.textContent === 'Mitral valve');
            const headingTop = heading!.getBoundingClientRect().top - scrollEl.getBoundingClientRect().top;
            expect(scrollEl.scrollTop).toBeGreaterThan(1000);
            expect(Math.abs(headingTop)).toBeLessThan(5);
            await modal.dismiss();
        });
    }

    it('renders mermaid diagrams and scrolls to the target heading below them', async () => {
        TestBed.configureTestingModule({
            imports: [HostComponent],
            providers: [
                provideIonicAngular(),
                {provide: ManService, useValue: {getVideo: () => of({id: 1, document: longDocumentWithMermaid}), getVideoQuiz: () => of(null)}},
            ],
        });
        const host = TestBed.createComponent(HostComponent);
        host.autoDetectChanges();
        const modal = await TestBed.inject(ModalController).create({
            component: ModalDocumentComponent,
            componentProps: {video: {id: 1, title: 'Antibiotics', lecturer: 'A'}, headingPath: 'Antibiotics > Mitral valve'},
        });
        try {
            await modal.present();
            const svg = await waitFor(() => modal.querySelector('.mermaid-diagram svg') as SVGSVGElement | null);
            await new Promise(r => setTimeout(r, 300));

            const content = modal.querySelector('ion-content');
            const scrollEl = await content!.getScrollElement();
            const heading = Array.from(modal.querySelectorAll('h2')).find(h => h.textContent === 'Mitral valve');
            const headingTop = heading!.getBoundingClientRect().top - scrollEl.getBoundingClientRect().top;

            expect(svg.getBoundingClientRect().height).toBeGreaterThan(0);
            expect(scrollEl.scrollTop).toBeGreaterThan(1000);
            expect(Math.abs(headingTop)).toBeLessThan(5);
        } finally {
            await modal.dismiss();
        }
    });

    it('dismisses with seek payload when a rendered timestamp button is clicked', async () => {
        const docWithTimestamp = '# Antibiotics\n\n[00:12:34] Penicillin inhibits cell wall synthesis.';
        TestBed.configureTestingModule({
            imports: [HostComponent],
            providers: [
                provideIonicAngular(),
                {provide: ManService, useValue: {getVideo: () => of({id: 1, document: docWithTimestamp}), getVideoQuiz: () => of(null)}},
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
        expect(button?.textContent).toBe('12:34');

        const dismissed = modal.onDidDismiss();
        button!.click();
        const result = await dismissed;

        expect(result.role).toBe('seek');
        expect(result.data).toEqual({seconds: 754});
    });
});
