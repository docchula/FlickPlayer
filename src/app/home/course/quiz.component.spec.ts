import {ComponentFixture, TestBed} from '@angular/core/testing';
import {Observable, of, Subject} from 'rxjs';
import {QuizComponent} from './quiz.component';
import {ManService, Quiz, QuizQuestion} from '../../man.service';

describe('QuizComponent', () => {
    const quizzes: Record<number, QuizQuestion[] | null> = {
        1: [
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
        ],
        2: [
            {prompt: 'Which organ makes insulin?', choices: ['Pancreas', 'Liver'], answer: 0, explanation: 'Beta cells of the pancreas.'},
        ],
        3: null,
        4: [],
    };
    // Only video 1 has a model and a date; the quiz of the others was saved before they were recorded
    const info: Record<number, {model: string | null, updatedAt: string | null}> = {
        1: {model: 'claude-opus-4-7', updatedAt: '2026-12-19'},
    };
    const quizOf = (id: number): Quiz | null => quizzes[id] ? {questions: quizzes[id], ...(info[id] ?? {model: null, updatedAt: null})} : null;
    let pending: Subject<Quiz | null>;
    let fixture: ComponentFixture<QuizComponent>;
    let el: HTMLElement;

    function show(videoId: number) {
        fixture.componentRef.setInput('videoId', videoId);
        fixture.detectChanges();
    }

    function toggle() {
        el.querySelector<HTMLElement>('ion-card-header')!.click();
        fixture.detectChanges();
    }

    function pick(question: number, choice: number) {
        el.querySelectorAll('.quiz-question')[question].querySelectorAll<HTMLButtonElement>('.quiz-choice')[choice].click();
        fixture.detectChanges();
    }

    const icon = () => el.querySelector<HTMLElement & {name: string}>('.collapse-icon')?.name;
    const score = () => el.querySelector('.quiz-score')?.textContent?.trim();

    beforeEach(() => {
        pending = new Subject();
        TestBed.configureTestingModule({
            imports: [QuizComponent],
            providers: [
                {provide: ManService, useValue: {getVideoQuiz: (id: string): Observable<Quiz | null> => id === '5' ? pending : of(quizOf(Number(id)))}},
            ],
        });
        fixture = TestBed.createComponent(QuizComponent);
        el = fixture.nativeElement;
    });

    for (const id of [3, 4]) {
        it(`renders nothing when the quiz is ${JSON.stringify(quizzes[id])}`, () => {
            show(id);

            expect(el.querySelector('ion-card')).toBeNull();
        });
    }

    it('shows a collapsed card with its title and no questions by default', () => {
        show(1);

        expect(el.querySelector('ion-card-title')?.textContent).toContain('AI Quiz');
        expect(icon()).toBe('chevron-down');
        expect(el.querySelector('.quiz-question')).toBeNull();
        expect(el.querySelector('.quiz-disclaimer')).toBeNull();
    });

    it('opens to show the disclaimer and the questions, and closes again', () => {
        show(1);
        toggle();

        expect(icon()).toBe('chevron-up');
        expect(el.querySelector('.quiz-disclaimer')?.textContent).toContain('AI makes mistakes.');
        expect(Array.from(el.querySelectorAll('.quiz-prompt')).map(n => n.textContent?.trim())).toEqual([
            '1. Which drug inhibits cell wall synthesis?',
            '2. Which target does aminoglycoside bind?',
        ]);
        expect(score()).toBe('Score: 0 / 2');
        expect(el.querySelectorAll('.quiz-feedback').length).toBe(0);

        toggle();

        expect(el.querySelector('.quiz-question')).toBeNull();
    });

    const provenance = () => el.querySelector('.quiz-provenance')?.textContent?.replace(/\s+/g, ' ').trim();

    it('says where the quiz comes from, when it was saved and which model wrote it', () => {
        show(1);
        toggle();

        expect(provenance()).toBe("Generated from this lecture's AI transcript · Last updated: 2026-12-19 · by claude-opus-4-7");
    });

    it('leaves out the date and the model of a quiz saved before they were recorded, never guessing them', () => {
        show(2);
        toggle();

        expect(provenance()).toBe("Generated from this lecture's AI transcript");
    });

    it('shows the provenance only while the card is open', () => {
        show(1);

        expect(provenance()).toBeUndefined();
    });

    const questionEl = (i: number) => el.querySelectorAll('.quiz-question')[i];
    const choices = (i: number) => Array.from(questionEl(i).querySelectorAll<HTMLButtonElement>('.quiz-choice'));
    const feedback = (i: number) => questionEl(i).querySelector('.quiz-feedback')?.textContent?.replace(/\s+/g, ' ').trim();
    const choiceIcons = (i: number) => choices(i).map(c => c.querySelector<HTMLElement & {name: string}>('.choice-icon')?.name ?? null);

    it('prefixes each choice with a letter', () => {
        show(1);
        toggle();

        expect(choices(0).map(c => c.querySelector('.choice-letter')?.textContent)).toEqual(['A.', 'B.', 'C.']);
        expect(choices(0).map(c => c.querySelector('.choice-text')?.textContent)).toEqual(['Penicillin', 'Gentamicin', 'Ciprofloxacin']);
        expect(choiceIcons(0)).toEqual([null, null, null]);
    });

    it('marks a correct first pick with a check, explains it, scores it and locks the question', () => {
        show(1);
        toggle();
        pick(0, 0);

        expect(feedback(0)).toBe(`Correct. ${quizzes[1]![0].explanation}`);
        expect(choices(0)[0].classList).toContain('correct');
        expect(choiceIcons(0)).toEqual(['checkmark-circle', null, null]);
        expect(choices(0).every(c => c.disabled)).toBeTrue();
        expect(score()).toBe('Score: 1 / 2');
    });

    it('asks for another choice after a wrong pick without revealing the key, then explains a correct second pick', () => {
        show(1);
        toggle();
        pick(0, 1);

        expect(feedback(0)).toBe('Incorrect. Pick another choice.');
        expect(choices(0)[1].classList).toContain('wrong');
        expect(questionEl(0).querySelector('.quiz-choice.correct')).toBeNull();
        expect(choiceIcons(0)).toEqual([null, 'close-circle', null]);
        expect(choices(0).map(c => c.disabled)).toEqual([false, true, false]);

        pick(0, 0);

        expect(feedback(0)).toBe(`Correct on the second try. ${quizzes[1]![0].explanation}`);
        expect(choiceIcons(0)).toEqual(['checkmark-circle', 'close-circle', null]);
        expect(choices(0).every(c => c.disabled)).toBeTrue();
        expect(score()).toBe('Score: 0 / 2');
    });

    it('reveals the key after a second wrong pick and ignores further picks', () => {
        show(1);
        toggle();
        pick(0, 1);
        pick(0, 2);

        expect(feedback(0)).toBe(`Incorrect. The answer is A. ${quizzes[1]![0].explanation}`);
        expect(choiceIcons(0)).toEqual(['checkmark-circle', 'close-circle', 'close-circle']);
        expect(choices(0).every(c => c.disabled)).toBeTrue();

        fixture.componentInstance.selectChoice(0, 0);
        fixture.detectChanges();

        expect(fixture.componentInstance.answers()[0]).toEqual([1, 2]);
        expect(score()).toBe('Score: 0 / 2');
    });

    it('clears the answers on Reset', () => {
        show(1);
        toggle();
        pick(0, 0);
        pick(1, 0);

        el.querySelector<HTMLElement>('.quiz-bar ion-button')!.click();
        fixture.detectChanges();

        expect(el.querySelectorAll('.quiz-feedback').length).toBe(0);
        expect(el.querySelectorAll('.quiz-choice.correct, .quiz-choice.wrong').length).toBe(0);
        expect(score()).toBe('Score: 0 / 2');
    });

    it('loads the new lecture\'s quiz, clears the answers and collapses the card when videoId changes', () => {
        show(1);
        toggle();
        pick(0, 0);

        show(2);

        expect(el.querySelector('.quiz-question')).toBeNull();
        expect(icon()).toBe('chevron-down');

        toggle();

        expect(Array.from(el.querySelectorAll('.quiz-prompt')).map(n => n.textContent?.trim())).toEqual(['1. Which organ makes insulin?']);
        expect(el.querySelectorAll('.quiz-feedback').length).toBe(0);
        expect(score()).toBe('Score: 0 / 1');

        show(3);

        expect(el.querySelector('ion-card')).toBeNull();
    });

    it('hides the previous lecture\'s quiz while the next one is loading', () => {
        show(1);

        show(5);

        expect(el.querySelector('ion-card')).toBeNull();

        pending.next(quizOf(2));
        fixture.detectChanges();

        expect(el.querySelector('ion-card-title')?.textContent).toContain('AI Quiz');
    });
});
