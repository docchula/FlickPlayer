import {ComponentFixture, TestBed} from '@angular/core/testing';
import {Observable, of, Subject} from 'rxjs';
import {QuizComponent} from './quiz.component';
import {ManService, QuizQuestion} from '../../man.service';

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
    let pending: Subject<QuizQuestion[] | null>;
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
                {provide: ManService, useValue: {getVideoQuiz: (id: string): Observable<QuizQuestion[] | null> => id === '5' ? pending : of(quizzes[Number(id)])}},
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
        expect(el.querySelector('.quiz-disclaimer')?.textContent).toContain('AI-generated');
        expect(Array.from(el.querySelectorAll('.quiz-prompt')).map(n => n.textContent?.trim())).toEqual([
            '1. Which drug inhibits cell wall synthesis?',
            '2. Which target does aminoglycoside bind?',
        ]);
        expect(score()).toBe('Score: 0 / 2');
        expect(el.querySelectorAll('.quiz-feedback').length).toBe(0);

        toggle();

        expect(el.querySelector('.quiz-question')).toBeNull();
    });

    it('reveals feedback, explanation and score for right and wrong picks, and ignores a second pick', () => {
        show(1);
        toggle();
        pick(0, 0);
        const [first, second] = Array.from(el.querySelectorAll('.quiz-question'));

        expect(first.querySelector('.quiz-feedback')?.textContent).toContain('Correct.');
        expect(first.querySelector('.quiz-feedback')?.textContent).toContain(quizzes[1]![0].explanation);
        expect(first.querySelectorAll('.quiz-choice')[0].classList).toContain('correct');
        expect(score()).toBe('Score: 1 / 2');

        pick(1, 0);

        expect(second.querySelector('.quiz-feedback')?.textContent).toContain('Incorrect.');
        expect(second.querySelector('.quiz-feedback')?.textContent).toContain(quizzes[1]![1].explanation);
        expect(second.querySelectorAll('.quiz-choice')[0].classList).toContain('wrong');
        expect(second.querySelectorAll('.quiz-choice')[1].classList).toContain('correct');
        expect(score()).toBe('Score: 1 / 2');

        pick(1, 1);

        expect(second.querySelectorAll('.quiz-choice')[0].classList).toContain('wrong');
        expect(second.querySelector('.quiz-feedback')?.textContent).toContain('Incorrect.');
        expect(score()).toBe('Score: 1 / 2');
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

        pending.next(quizzes[2]);
        fixture.detectChanges();

        expect(el.querySelector('ion-card-title')?.textContent).toContain('AI Quiz');
    });
});
