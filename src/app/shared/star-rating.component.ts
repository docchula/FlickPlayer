import {ChangeDetectionStrategy, Component, forwardRef, input, signal} from '@angular/core';
import {ControlValueAccessor, NG_VALUE_ACCESSOR} from '@angular/forms';
import {IonIcon} from '@ionic/angular/ion-icon';
import {addIcons} from 'ionicons';
import {star, starOutline} from 'ionicons/icons';

/**
 * A star rating input bound with ngModel. The value is 1..stars, or null when unrated;
 * choosing the current rating again clears it.
 */
@Component({
    selector: 'app-star-rating',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [IonIcon],
    providers: [{provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => StarRatingComponent), multi: true}],
    template: `
        <div role="radiogroup" [attr.aria-label]="label()" class="stars" (focusout)="onTouched()">
            @for (n of range(); track n) {
                <button type="button" role="radio" class="star"
                        [attr.aria-checked]="value() === n"
                        [attr.aria-label]="n + (n === 1 ? ' star' : ' stars')"
                        [tabIndex]="n === (value() ?? 1) ? 0 : -1"
                        [disabled]="disabled()"
                        (click)="select(n)"
                        (keydown)="onKeydown($event)">
                    <ion-icon [name]="n <= (value() ?? 0) ? 'star' : 'star-outline'" aria-hidden="true"/>
                </button>
            }
        </div>
    `,
    styles: `
        .stars {
            display: inline-flex;
            gap: 0.25rem;
        }

        .star {
            display: inline-flex;
            padding: 0.125rem;
            border: none;
            border-radius: 4px;
            background: none;
            color: var(--ion-color-warning, #f5b400);
            font-size: 1.375rem;
            cursor: pointer;
        }

        .star:focus-visible {
            outline: 2px solid var(--ion-color-primary);
            outline-offset: 1px;
        }

        .star:disabled {
            opacity: 0.5;
            cursor: default;
        }
    `,
})
export class StarRatingComponent implements ControlValueAccessor {
    readonly stars = input(5);
    readonly label = input<string>();

    protected readonly value = signal<number | null>(null);
    protected readonly disabled = signal(false);

    private onChange: (value: number | null) => void = () => {};
    protected onTouched: () => void = () => {};

    constructor() {
        addIcons({star, starOutline});
    }

    protected range() {
        return Array.from({length: this.stars()}, (_, i) => i + 1);
    }

    protected select(n: number) {
        this.set(this.value() === n ? null : n);
    }

    protected onKeydown(event: KeyboardEvent) {
        const current = this.value() ?? 0;
        let next: number | null;
        switch (event.key) {
            case 'ArrowRight':
            case 'ArrowUp':
                next = Math.min(current + 1, this.stars());
                break;
            case 'ArrowLeft':
            case 'ArrowDown':
                next = Math.max(current - 1, 1);
                break;
            case 'Home':
                next = 1;
                break;
            case 'End':
                next = this.stars();
                break;
            default:
                return;
        }
        event.preventDefault();
        this.set(next);
        // Keep focus on the newly selected star (roving tabindex).
        const group = (event.currentTarget as HTMLElement).parentElement;
        (group?.children[next - 1] as HTMLElement | undefined)?.focus();
    }

    private set(value: number | null) {
        this.value.set(value);
        this.onChange(value);
    }

    writeValue(value: number | null): void {
        this.value.set(value ?? null);
    }

    registerOnChange(fn: (value: number | null) => void): void {
        this.onChange = fn;
    }

    registerOnTouched(fn: () => void): void {
        this.onTouched = fn;
    }

    setDisabledState(isDisabled: boolean): void {
        this.disabled.set(isDisabled);
    }
}
