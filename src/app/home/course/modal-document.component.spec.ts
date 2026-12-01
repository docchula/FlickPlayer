import {ApplicationRef, Component} from '@angular/core';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {IonApp} from '@ionic/angular/ion-app';
import {ModalController} from '@ionic/angular/modal-controller';
import {provideIonicAngular} from '@ionic/angular/provide';
import {of} from 'rxjs';
import {delay} from 'rxjs/operators';
import {ModalDocumentComponent} from './modal-document.component';
import {ManService, QuizQuestion} from '../../man.service';

describe('ModalDocumentComponent', () => {
    let fixture: ComponentFixture<ModalDocumentComponent>;
    const document = '# Antibiotics\n\nIntro\n\n## Penicillin\n\nText\n\n## Mitral valve\n\nText';

    beforeEach(() => {
        TestBed.configureTestingModule({
            imports: [ModalDocumentComponent],
            providers: [
                {provide: ManService, useValue: {getVideo: () => of({id: 1, document}), getVideoQuiz: () => of(null)}},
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
            const scrollEl = await content.getScrollElement();
            const heading = Array.from(modal.querySelectorAll('h2')).find(h => h.textContent === 'Mitral valve');
            const headingTop = heading.getBoundingClientRect().top - scrollEl.getBoundingClientRect().top;
            expect(scrollEl.scrollTop).toBeGreaterThan(1000);
            expect(Math.abs(headingTop)).toBeLessThan(5);
            await modal.dismiss();
        });
    }
});
