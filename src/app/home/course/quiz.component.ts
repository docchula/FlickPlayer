import {Component, computed, inject, input, linkedSignal} from '@angular/core';
import {toObservable, toSignal} from '@angular/core/rxjs-interop';
import {IonButton} from '@ionic/angular/ion-button';
import {IonCard} from '@ionic/angular/ion-card';
import {IonCardContent} from '@ionic/angular/ion-card-content';
import {IonCardHeader} from '@ionic/angular/ion-card-header';
import {IonCardTitle} from '@ionic/angular/ion-card-title';
import {IonIcon} from '@ionic/angular/ion-icon';
import {IonNote} from '@ionic/angular/ion-note';
import {addIcons} from 'ionicons';
import {checkmarkCircle, chevronDown, chevronUp, closeCircle} from 'ionicons/icons';
import {map, startWith, switchMap} from 'rxjs';
import {ManService, Quiz} from '../../man.service';

const MAX_PICKS = 2;
const NO_QUIZ: Quiz = {questions: [], model: null, updatedAt: null};

/** Collapsible AI quiz for a lecture; renders nothing when it has none. */
@Component({
    selector: 'app-quiz',
    templateUrl: './quiz.component.html',
    styleUrl: './quiz.component.scss',
    imports: [IonButton, IonCard, IonCardContent, IonCardHeader, IonCardTitle, IonIcon, IonNote],
})
export class QuizComponent {
    private manService = inject(ManService);

    videoId = input.required<number>();
    open = linkedSignal({source: this.videoId, computation: () => false});
    /** The choices picked for each question, in order. */
    answers = linkedSignal<number, Record<number, number[]>>({source: this.videoId, computation: () => ({})});
    protected data = toSignal(
        toObservable(this.videoId).pipe(
            switchMap(id => this.manService.getVideoQuiz(String(id)).pipe(map(quiz => quiz ?? NO_QUIZ), startWith(NO_QUIZ))),
        ),
        {initialValue: NO_QUIZ},
    );
    quiz = computed(() => this.data().questions);
    /**
     * A wrong first pick asks for another choice; the key is revealed once the
     * question is answered correctly or after the second pick.
     */
    questions = computed(() => this.quiz().map((question, i) => {
        const picks = this.answers()[i] ?? [];
        const solved = picks.includes(question.answer);
        return {question, picks, solved, done: solved || picks.length >= MAX_PICKS};
    }));
    answeredCount = computed(() => Object.keys(this.answers()).length);
    // Only a correct first pick scores.
    correctCount = computed(() => this.questions().filter(q => q.picks[0] === q.question.answer).length);

    constructor() {
        addIcons({checkmarkCircle, chevronDown, chevronUp, closeCircle});
    }

    selectChoice(questionIndex: number, choiceIndex: number) {
        const state = this.questions()[questionIndex];
        if (!state || state.done || state.picks.includes(choiceIndex)) {
            return;
        }
        this.answers.update(prev => ({...prev, [questionIndex]: [...state.picks, choiceIndex]}));
    }

    choiceLetter(index: number) {
        return String.fromCharCode(65 + index);
    }

    resetQuiz() {
        this.answers.set({});
    }
}
