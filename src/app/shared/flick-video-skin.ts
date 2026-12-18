import '@videojs/html/video/skin';
import '@videojs/html/ui/playback-rate-button';
import '@videojs/html/ui/menu-checkbox-item';
import {VideoSkinElement} from '@videojs/html/video';

/**
 * The default `<video-skin>` with a playback rate button next to the settings button, so the speed can be changed
 * without opening the settings menu first. Markup follows the default audio skin's playback rate button.
 */
const PLAYBACK_RATE_CONTROLS = `
<media-playback-rate-button commandfor="flick-playback-rate-popup" class="media-button media-playback-rate-button video-controls-playback-rate-button" id="flick-playback-rate-trigger">
</media-playback-rate-button>
<media-tooltip trigger="flick-playback-rate-trigger" side="top" class="media-popup media-popup-safe-area media-popup-transition media-popup-surface media-tooltip">
<media-tooltip-label>
</media-tooltip-label>
<media-tooltip-shortcut class="media-tooltip-shortcut">
</media-tooltip-shortcut>
</media-tooltip>
<media-menu side="top" align="center" class="media-popup media-popup-surface media-menu-popup video-playback-rate-menu-popup" id="flick-playback-rate-popup">
<media-menu-content class="media-menu-content">
<media-playback-rate-radio-group class="media-menu-radio-group">
<template>
<media-menu-radio-item class="media-menu-radio-item">
<span data-part="label">
</span>
<media-menu-item-indicator force-mount class="media-menu-item-indicator">
<media-icon name="check" class="media-menu-radio-item-icon">
</media-icon>
</media-menu-item-indicator>
</media-menu-radio-item>
</template>
</media-playback-rate-radio-group>
</media-menu-content>
</media-menu>`;

// The video skin's stylesheet has no rules for the playback rate button, so these are taken from the audio skin.
const PLAYBACK_RATE_STYLES = `
.media-playback-rate-button {
  font-variant-numeric: tabular-nums;
}

@supports not (text-fit: shrink) {
  .media-playback-rate-button {
    font-size: min(1em, calc(4em / (var(--media-playback-rate-length, 3) + 1)));
  }
}

.media-playback-rate-button::after {
  text-align: center;
  white-space: nowrap;
  content: attr(data-rate) "×";
  text-fit: shrink;
  width: 80%;
  min-width: 0;
}

.video-playback-rate-menu-popup {
  min-width: 0 !important;
}

@container media-root (width < 15rem) {
  .video-controls-playback-rate-button {
    display: none;
  }
}
`;

/**
 * video.js keeps the controls visible for as long as the media is paused, but its idle tracking still runs: after the
 * idle delay `<media-controls>` drops `data-user-active` while keeping `data-visible`. Hide the controls in that state
 * so a paused frame can be viewed (or captured) without them, just like during playback. Any pointer, touch or key
 * activity sets `data-user-active` again and brings them back. The video title, which video.js shows alongside the
 * controls, is hidden with them. Controls stay up before the first play, after the media
 * has ended (for the replay button) and while a menu or other popup is open.
 */
const IDLE_CONTROLS = 'media-controls[data-started][data-visible]:not([data-user-active])';
const KEEP_CONTROLS = ':is([data-open]:not(media-tooltip), media-play-button[data-ended])';
const PAUSED_IDLE = `.media-skin:not(:has(${KEEP_CONTROLS})) ${IDLE_CONTROLS}`;
const PAUSED_IDLE_STYLES = `
${PAUSED_IDLE} :is(.video-controls-center, .video-controls-backdrop, .video-controls-content) {
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--media-duration-controls, .3s);
}

${PAUSED_IDLE} :is(.video-controls-center, .video-controls-backdrop, .video-controls-content) * {
  pointer-events: none !important;
}

.media-skin:has(${IDLE_CONTROLS}):not(:has(${KEEP_CONTROLS})) .media-title {
  opacity: 0;
  transition: opacity var(--media-duration-controls, .3s);
}

@media (pointer: fine) {
  .media-skin:has(${IDLE_CONTROLS}):not(:has(${KEEP_CONTROLS})) {
    cursor: none;
  }
}
`;

const INTERACTIVE_SELECTOR = 'button,input,select,textarea,a[href],[role="button"],[role="menu"],[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"],[role="slider"],[data-interactive]';
// Holding the video to speed it up stays off until a student turns it on, so a long press can't speed it up by accident.
const HOLD_SPEED_ITEM = `
<media-menu-checkbox-item id="flick-hold-speed" class="media-menu-trigger-item flick-hold-speed">
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="media-menu-trigger-item-icon" aria-hidden="true"><path d="m6 17 5-5-5-5"/><path d="m13 17 5-5-5-5"/></svg>
<span>Hold for 2× speed</span>
<media-menu-item-indicator force-mount class="media-menu-item-indicator"><media-icon name="check" class="media-menu-radio-item-icon"></media-icon></media-menu-item-indicator>
</media-menu-checkbox-item>`;
const HOLD_STYLES = `
:host([data-hold-enabled]) .media-container { -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; }
.flick-hold-speed[aria-checked="true"] .media-menu-item-indicator { opacity: 1; }
:host([data-hold-speed]) .media-container::before {
  position: absolute; top: 12px; left: 50%; transform: translateX(-50%); z-index: 25; pointer-events: none;
  padding: 4px 10px; border-radius: 999px; background: rgb(0 0 0 / .72); color: #fff; font: 600 13px/1.2 inherit;
}
:host([data-hold-speed="2"]) .media-container::before { content: "2×"; }
:host([data-hold-speed="3"]) .media-container::before { content: "3×"; }
`;

function createTemplate(): HTMLTemplateElement {
    const template = VideoSkinElement.template!.cloneNode(true) as HTMLTemplateElement;
    const controls = document.createElement('template');
    controls.innerHTML = PLAYBACK_RATE_CONTROLS;
    template.content.querySelector('.video-controls-settings-button')!.before(controls.content);
    const holdItem = document.createElement('template');
    holdItem.innerHTML = HOLD_SPEED_ITEM;
    template.content.querySelector('.media-menu-resizable-popup > .media-menu-content')!.append(holdItem.content);
    return template;
}

let playbackRateSheet: CSSStyleSheet | undefined;

interface SkinStore {
    state: { paused?: boolean; playbackRate?: number; setPlaybackRate?: (r: number) => void; toggleControls?: (f?: boolean) => boolean };
}
type HoldState = { phase: 'idle' } | { phase: 'pending'; timer: number; abort: AbortController } | { phase: 'active'; previousRate: number; abort: AbortController };

export class FlickVideoSkinElement extends VideoSkinElement {
    static override template = createTemplate();
    #hold: HoldState = {phase: 'idle'};

    constructor() {
        super();
        if (!playbackRateSheet) {
            playbackRateSheet = new CSSStyleSheet();
            playbackRateSheet.replaceSync(PLAYBACK_RATE_STYLES + PAUSED_IDLE_STYLES + HOLD_STYLES);
        }
        this.shadowRoot!.adoptedStyleSheets = [...this.shadowRoot!.adoptedStyleSheets, playbackRateSheet];
        this.shadowRoot!.getElementById('flick-hold-speed')!.addEventListener('checked-change', (event) => {
            const enabled = (event as CustomEvent<{checked: boolean}>).detail.checked;
            this.toggleAttribute('data-hold-enabled', enabled);
            if (!enabled) this.#endHold();
        });

        // While paused, video.js treats the controls as visible, so its touch tap always hides them (again). When they
        // are hidden by PAUSED_IDLE_STYLES, take that tap over and show the controls instead. Listening on the shadow
        // root in the capture phase runs before the skin's own container listeners and gestures.
        let revealing = false;
        this.shadowRoot!.addEventListener('pointerdown', (event: Event) => {
            const pointer = event as PointerEvent;
            revealing = pointer.pointerType === 'touch' && this.#isPausedIdle() && this.#showControls();
            if (revealing) event.stopPropagation();
            else this.#startHold(pointer);
        }, {capture: true});
        // A pause that comes without user activity (e.g. from the app) should still show the controls for a moment.
        // 'pause' does not bubble, but the capture phase reaches this ancestor of the media element.
        this.addEventListener('pause', () => { this.#endHold(); this.#showControls(); }, {capture: true});
        for (const type of ['pointerup', 'pointercancel'] as const) {
            this.shadowRoot!.addEventListener(type, (event) => {
                if (revealing && (event as PointerEvent).pointerType === 'touch') {
                    revealing = false;
                    event.stopPropagation();
                }
            }, {capture: true});
        }
    }

    override disconnectedCallback() { this.#endHold(); super.disconnectedCallback(); }
    #isPausedIdle(): boolean { return !!this.shadowRoot!.querySelector(PAUSED_IDLE); }
    #store(): SkinStore | undefined { return (this.closest('video-player') as (Element & { store?: SkinStore }) | null)?.store; }

    #startHold(event: PointerEvent) {
        if (!this.hasAttribute('data-hold-enabled') || this.#hold.phase !== 'idle' || !event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
        if (event.composedPath().some((n) => n instanceof Element && n.matches(INTERACTIVE_SELECTOR))) return;
        const store = this.#store();
        if (store?.state.paused !== false || typeof store.state.setPlaybackRate !== 'function') return;
        const abort = new AbortController();
        window.addEventListener('pointermove', (e) => {
            if (this.#hold.phase === 'pending' && e.pointerId === event.pointerId && Math.hypot(e.clientX - event.clientX, e.clientY - event.clientY) > 10) this.#endHold();
        }, {signal: abort.signal});
        for (const type of ['pointerup', 'pointercancel', 'blur'] as const) {
            window.addEventListener(type, (e) => { if (!(e instanceof PointerEvent) || e.pointerId === event.pointerId) this.#endHold(); }, {signal: abort.signal});
        }
        const timer = window.setTimeout(() => {
            const current = this.#store();
            if (this.#hold.phase !== 'pending' || current?.state.paused !== false) { this.#endHold(); return; }
            const previousRate = current.state.playbackRate ?? 1;
            const holdRate = previousRate >= 2 ? 3 : 2;
            current.state.setPlaybackRate?.(holdRate);
            this.setAttribute('data-hold-speed', String(holdRate));
            this.#hold = {phase: 'active', previousRate, abort};
        }, 500);
        this.#hold = {phase: 'pending', timer, abort};
    }

    #endHold() {
        if (this.#hold.phase === 'idle') return;
        this.#hold.abort.abort();
        if (this.#hold.phase === 'pending') window.clearTimeout(this.#hold.timer);
        else { this.#store()?.state.setPlaybackRate?.(this.#hold.previousRate); this.removeAttribute('data-hold-speed'); }
        this.#hold = {phase: 'idle'};
    }

    #showControls(): boolean {
        const store = this.#store();
        if (typeof store?.state.toggleControls !== 'function') {
            return false;
        }
        store.state.toggleControls(true);
        return true;
    }
}

if (!customElements.get('flick-video-skin')) {
    customElements.define('flick-video-skin', FlickVideoSkinElement);
}
