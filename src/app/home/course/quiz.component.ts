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
import {chevronDown, chevronUp} from 'ionicons/icons';
import {map, startWith, switchMap} from 'rxjs';
import {ManService, QuizQuestion} from '../../man.service';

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
    answers = linkedSignal<number, Record<number, number>>({source: this.videoId, computation: () => ({})});
    quiz = toSignal(
        toObservable(this.videoId).pipe(
            switchMap(id => this.manService.getVideoQuiz(String(id)).pipe(map(quiz => quiz ?? []), startWith<QuizQuestion[]>([]))),
        ),
        {initialValue: []},
    );
    answeredCount = computed(() => Object.keys(this.answers()).length);
    correctCount = computed(() => this.quiz().filter((q, i) => this.answers()[i] === q.answer).length);

    constructor() {
        addIcons({chevronDown, chevronUp});
    }

    selectChoice(questionIndex: number, choiceIndex: number) {
        if (this.answers()[questionIndex] !== undefined) {
            return;
        }
        this.answers.update(prev => ({...prev, [questionIndex]: choiceIndex}));
    }

    resetQuiz() {
        this.answers.set({});
    }
}
