import '@videojs/html/video/skin';
import '@videojs/html/ui/playback-rate-button';
import '@videojs/html/ui/menu-checkbox-item';
import {VideoSkinElement} from '@videojs/html/video';
import Panzoom, {PanzoomObject} from '@panzoom/panzoom';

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

const ZOOM_SLIDE_CONTROLS = `
<button type="button" id="flick-zoom-slide-trigger" class="media-button video-controls-zoom-slide-button" aria-pressed="false" aria-label="Zoom to slide">
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="media-button-icon-base" aria-hidden="true">
<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>
</svg>
</button>
<media-tooltip trigger="flick-zoom-slide-trigger" side="top" class="media-popup media-popup-safe-area media-popup-transition media-popup-surface media-tooltip">
<span>Zoom to slide</span>
</media-tooltip>`;

// Free zoom (pinch, Ctrl/⌘ + scroll, drag) stays off until a student turns off Lock zoom, so it can't zoom by accident.
const ZOOM_LOCK_ITEM = `
<media-menu-checkbox-item checked id="flick-zoom-lock" class="media-menu-trigger-item flick-zoom-lock">
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="media-menu-trigger-item-icon" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
<span>Lock zoom</span>
<media-menu-item-indicator force-mount class="media-menu-item-indicator"><media-icon name="check" class="media-menu-radio-item-icon"></media-icon></media-menu-item-indicator>
</media-menu-checkbox-item>`;

// Holding the video to speed it up stays off until a student turns it on, so a long press can't speed it up by accident.
const HOLD_SPEED_ITEM = `
<media-menu-checkbox-item id="flick-hold-speed" class="media-menu-trigger-item flick-hold-speed">
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="media-menu-trigger-item-icon" aria-hidden="true"><path d="m6 17 5-5-5-5"/><path d="m13 17 5-5-5-5"/></svg>
<span>Hold for 2× speed</span>
<media-menu-item-indicator force-mount class="media-menu-item-indicator"><media-icon name="check" class="media-menu-radio-item-icon"></media-icon></media-menu-item-indicator>
</media-menu-checkbox-item>`;

const INTERACTIVE_SELECTOR = 'button,input,select,textarea,a[href],[role="button"],[role="menu"],[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"],[role="slider"],[data-interactive]';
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

/*
 * An E-Learning frame is 2:1. The lecturer fills the left third, and the 16:9 projector picture spans the rest of the
 * width and the middle 3/4 of the height. Zoom to slide centres that picture (see #fitSlide): the 2:1 inline player fits
 * it by height (4/3), a full screen no wider than 16:9 fits it by width (3/2). The clip hides the strip of the lecturer
 * the 4/3 zoom leaves, until a free zoom or drag takes over.
 */
const ZOOM_SLIDE_STYLES = `
:host(:not([slide-zoom])) .video-controls-zoom-slide-button { display: none; }
.media-container > slot::slotted([data-zoom-slide]) { clip-path: inset(0 0 0 calc(100% / 3)); }
.video-controls-zoom-slide-button[aria-pressed="true"] { background-color: var(--media-accent); color: var(--media-accent-foreground); }
.flick-zoom-lock[aria-checked="true"] .media-menu-item-indicator { opacity: 1; }
`;

function createTemplate(): HTMLTemplateElement {
    const template = VideoSkinElement.template!.cloneNode(true) as HTMLTemplateElement;
    const controls = document.createElement('template');
    controls.innerHTML = PLAYBACK_RATE_CONTROLS + ZOOM_SLIDE_CONTROLS;
    template.content.querySelector('.video-controls-settings-button')!.before(controls.content);
    const lock = document.createElement('template');
    lock.innerHTML = ZOOM_LOCK_ITEM;
    template.content.querySelector('.media-menu-resizable-popup > .media-menu-content')!.append(lock.content);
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
    #panzoom: PanzoomObject | null = null;
    #zoomAbort: AbortController | null = null;
    #zoomLocked = true;
    /** Zoom to slide is on, so the media is framed on the projector picture (and kept so as the player resizes) */
    #slideZoomed = false;

    constructor() {
        super();
        if (!playbackRateSheet) {
            playbackRateSheet = new CSSStyleSheet();
            playbackRateSheet.replaceSync(PLAYBACK_RATE_STYLES + PAUSED_IDLE_STYLES + ZOOM_SLIDE_STYLES + HOLD_STYLES);
        }
        this.shadowRoot!.adoptedStyleSheets = [...this.shadowRoot!.adoptedStyleSheets, playbackRateSheet];
        this.shadowRoot!.getElementById('flick-zoom-slide-trigger')!.addEventListener('click', () => {
            const media = this.#mediaElement();
            if (!this.#panzoom || !media) return;
            if (this.#panzoom.getScale() > 1) {
                this.#panzoom.reset({animate: false, contain: undefined});
            } else {
                this.#slideZoomed = true;
                this.#fitSlide();
            }
            this.#syncZoomState();
        });
        this.shadowRoot!.getElementById('flick-zoom-lock')!.addEventListener('checked-change', (event) => {
            this.#zoomLocked = (event as CustomEvent<{checked: boolean}>).detail.checked;
            this.#syncZoomState();
        });
        this.shadowRoot!.getElementById('flick-hold-speed')!.addEventListener('checked-change', (event) => {
            const enabled = (event as CustomEvent<{checked: boolean}>).detail.checked;
            this.toggleAttribute('data-hold-enabled', enabled);
            if (!enabled) this.#endHold();
        });
        this.shadowRoot!.querySelector('slot:not([name])')!.addEventListener('slotchange', () => this.#attachZoom());
        // Entering or leaving full screen changes how far Zoom to slide zooms in
        new MutationObserver(() => this.#fitSlide())
            .observe(this.shadowRoot!, {subtree: true, attributeFilter: ['data-fullscreen']});
        this.addEventListener('wheel', (event) => {
            if (!this.#panzoom || this.#zoomLocked || !(event.ctrlKey || event.metaKey)) return;
            if (event.composedPath().some((n) => n instanceof Element && n.matches(INTERACTIVE_SELECTOR))) return;
            this.#panzoom.zoomWithWheel(event);
        }, {passive: false});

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

    override connectedCallback() {
        super.connectedCallback();
        this.#attachZoom();
    }

    override disconnectedCallback() {
        this.#endHold();
        this.detachZoom();
        super.disconnectedCallback();
    }

    detachZoom() {
        const media = this.#mediaElement() as HTMLElement | null;
        this.#zoomAbort?.abort();
        this.#zoomAbort = null;
        this.#panzoom?.resetStyle();
        this.#panzoom?.destroy();
        this.#panzoom = null;
        this.#endSlideZoom();
        if (media) media.style.transform = '';
        this.#syncZoomState();
    }

    #mediaElement(): Element | null {
        return (this.shadowRoot!.querySelector('slot:not([name])') as HTMLSlotElement | null)?.assignedElements()[0] ?? null;
    }

    #attachZoom() {
        this.detachZoom();
        const media = this.#mediaElement() as HTMLElement | null;
        if (!media?.isConnected || media.tagName === 'YOUTUBE-VIDEO') return;
        this.#zoomAbort = new AbortController();
        this.#panzoom = Panzoom(media, {
            contain: 'outside', minScale: 1, maxScale: 4, panOnlyWhenZoomed: true, touchAction: 'pan-y', cursor: '',
            handleStartEvent: (event) => {
                if ((event as PointerEvent).pointerType === 'mouse' && (this.#panzoom?.getScale() ?? 1) > 1) event.preventDefault();
            },
        });
        const signal = this.#zoomAbort.signal;
        for (const type of ['panzoomzoom', 'panzoompan', 'panzoomreset'] as const) {
            media.addEventListener(type, (event) => {
                // A pinch, Ctrl/⌘ + wheel or drag (anything with an originalEvent) or a reset ends Zoom to slide
                if (type === 'panzoomreset' || (event as CustomEvent<{originalEvent?: Event}>).detail?.originalEvent) {
                    this.#endSlideZoom();
                }
                this.#syncZoomState();
            }, {signal});
        }
        window.addEventListener('resize', () => this.#fitSlide(), {signal});
        this.#syncZoomState();
    }

    /** Frames the projector picture of an E-Learning video, as described above ZOOM_SLIDE_STYLES */
    #fitSlide() {
        const media = this.#mediaElement() as HTMLElement | null;
        if (!this.#slideZoomed || !this.#panzoom || !media) return;
        const fullScreen = !!this.shadowRoot!.querySelector('.media-fullscreen-button[data-fullscreen]');
        const scale = fullScreen && matchMedia('(max-aspect-ratio: 16/9)').matches ? 1.5 : 4 / 3;
        this.#panzoom.zoom(scale, {animate: false, force: true});
        // Panzoom applies scale(s) translate(x), so this moves the picture's centre (2/3 across) to the middle
        this.#panzoom.pan(-media.offsetWidth / 6, 0, {animate: false, force: true, contain: undefined});
        media.toggleAttribute('data-zoom-slide', true);
    }

    #endSlideZoom() {
        this.#slideZoomed = false;
        this.#mediaElement()?.removeAttribute('data-zoom-slide');
    }

    #syncZoomState() {
        const zoomed = (this.#panzoom?.getScale() ?? 1) > 1;
        // Locked, the browser keeps its own touch gestures over the video, as it did before free zoom
        const locked = this.#zoomLocked;
        this.#panzoom?.setOptions({disableZoom: locked, disablePan: locked, touchAction: locked ? '' : zoomed ? 'none' : 'pan-y'});
        const lock = this.shadowRoot!.getElementById('flick-zoom-lock') as (HTMLElement & {disabled: boolean}) | null;
        if (lock) lock.disabled = !this.#panzoom;
        const label = zoomed ? 'Show whole video' : 'Zoom to slide';
        const button = this.shadowRoot!.getElementById('flick-zoom-slide-trigger') as HTMLButtonElement | null;
        if (button) {
            button.disabled = !this.#panzoom;
            button.setAttribute('aria-pressed', String(zoomed));
            button.setAttribute('aria-label', label);
        }
        const tip = this.shadowRoot!.querySelector('media-tooltip[trigger="flick-zoom-slide-trigger"] span');
        if (tip) tip.textContent = label;
    }

    #isPausedIdle(): boolean {
        return !!this.shadowRoot!.querySelector(PAUSED_IDLE);
    }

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
