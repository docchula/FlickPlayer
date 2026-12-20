import '@videojs/html/video/player';
import './flick-video-skin';
import {FlickVideoSkinElement} from './flick-video-skin';

function pointer(type: string, init: PointerEventInit = {}): PointerEvent {
    return new PointerEvent(type, {bubbles: true, composed: true, isPrimary: true, pointerId: 1, button: 0, ...init});
}

describe('FlickVideoSkinElement hold-for-speed', () => {
    let player: HTMLElement & { store: { state: { paused: boolean; playbackRate: number; setPlaybackRate: (r: number) => void } } };
    let skin: FlickVideoSkinElement;
    let video: HTMLVideoElement;
    let paused = false;

    beforeEach(async () => {
        paused = false;
        player = document.createElement('video-player') as typeof player;
        skin = document.createElement('flick-video-skin') as FlickVideoSkinElement;
        video = document.createElement('video');
        Object.defineProperty(video, 'paused', {get: () => paused, configurable: true});
        skin.appendChild(video);
        player.appendChild(skin);
        document.body.appendChild(player);
        // The menu item wires its click handler on the first update, so wait for it before faking timers.
        await new Promise(resolve => setTimeout(resolve, 0));
        jasmine.clock().install();
        video.dispatchEvent(new Event('play'));
        video.playbackRate = 1.25;
        video.dispatchEvent(new Event('ratechange'));
    });

    afterEach(() => {
        player.remove();
        jasmine.clock().uninstall();
    });

    const videoSurface = (): Element => skin.shadowRoot!.querySelector('.media-container')!;
    const holdSwitch = (): HTMLElement => skin.shadowRoot!.getElementById('flick-hold-speed')!;
    const turnOn = (): void => holdSwitch().click();
    const badge = (): string => getComputedStyle(videoSurface(), '::before').content;

    it('is off by default: a 500 ms hold leaves the speed alone and shows no badge', () => {
        expect(holdSwitch().getAttribute('aria-checked')).toBe('false');
        // Panzoom (#122) already makes the player unselectable for any <video>, so check the switch's own attribute
        expect(skin.hasAttribute('data-hold-enabled')).toBeFalse();

        videoSurface().dispatchEvent(pointer('pointerdown'));
        jasmine.clock().tick(600);
        expect(video.playbackRate).toBe(1.25);
        expect(badge()).not.toContain('×');

        window.dispatchEvent(pointer('pointerup'));
        expect(video.playbackRate).toBe(1.25);
    });

    it('turning the Settings item on makes a hold play at 2x with the badge', async () => {
        videoSurface().dispatchEvent(pointer('pointerdown'));
        jasmine.clock().tick(500);
        expect(video.playbackRate).toBe(1.25);
        window.dispatchEvent(pointer('pointerup'));

        turnOn();
        await Promise.resolve();
        expect(holdSwitch().getAttribute('aria-checked')).toBe('true');
        expect(skin.hasAttribute('data-hold-enabled')).toBeTrue();
        videoSurface().dispatchEvent(pointer('pointerdown'));
        jasmine.clock().tick(500);
        expect(video.playbackRate).toBe(2);
        expect(badge()).toBe('"2×"');

        window.dispatchEvent(pointer('pointerup'));
        expect(video.playbackRate).toBe(1.25);
        expect(badge()).not.toContain('×');
    });

    it('turning the item off again stops the hold, even in the middle of one', () => {
        turnOn();
        videoSurface().dispatchEvent(pointer('pointerdown'));
        jasmine.clock().tick(500);
        expect(video.playbackRate).toBe(2);

        holdSwitch().click();
        expect(video.playbackRate).toBe(1.25);
        expect(badge()).not.toContain('×');
        window.dispatchEvent(pointer('pointerup'));

        videoSurface().dispatchEvent(pointer('pointerdown'));
        jasmine.clock().tick(600);
        expect(video.playbackRate).toBe(1.25);
        expect(badge()).not.toContain('×');
        expect(skin.hasAttribute('data-hold-enabled')).toBeFalse();
    });

    it('holds at 2x after 500 ms while playing and restores exact speed on release anywhere', () => {
        turnOn();
        videoSurface().dispatchEvent(pointer('pointerdown', {clientX: 100, clientY: 100}));
        jasmine.clock().tick(499);
        expect(video.playbackRate).toBe(1.25);

        jasmine.clock().tick(1);
        expect(video.playbackRate).toBe(2);
        expect(skin.getAttribute('data-hold-speed')).toBe('2');

        window.dispatchEvent(pointer('pointerup', {clientX: 10, clientY: 10}));
        expect(video.playbackRate).toBe(1.25);
        expect(skin.hasAttribute('data-hold-speed')).toBeFalse();
    });

    it('holds at 3x when speed is already 2x or faster and restores it', () => {
        turnOn();
        video.playbackRate = 2.25;
        video.dispatchEvent(new Event('ratechange'));
        videoSurface().dispatchEvent(pointer('pointerdown'));
        jasmine.clock().tick(500);

        expect(video.playbackRate).toBe(3);
        expect(skin.getAttribute('data-hold-speed')).toBe('3');

        window.dispatchEvent(pointer('pointerup'));
        expect(video.playbackRate).toBe(2.25);
    });

    it('does nothing while paused', () => {
        turnOn();
        paused = true;
        video.dispatchEvent(new Event('pause'));
        videoSurface().dispatchEvent(pointer('pointerdown', {pointerType: 'mouse'}));
        jasmine.clock().tick(600);

        expect(video.playbackRate).toBe(1.25);
        expect(skin.hasAttribute('data-hold-speed')).toBeFalse();
    });

    it('cancels when pointer moves more than 10 px before 500 ms', () => {
        turnOn();
        videoSurface().dispatchEvent(pointer('pointerdown', {clientX: 100, clientY: 100}));
        window.dispatchEvent(pointer('pointermove', {clientX: 112, clientY: 100}));
        jasmine.clock().tick(500);

        expect(video.playbackRate).toBe(1.25);
        expect(skin.hasAttribute('data-hold-speed')).toBeFalse();
    });

    it('ignores minor jitter under 10 px and cancels/restores on pointercancel', () => {
        turnOn();
        videoSurface().dispatchEvent(pointer('pointerdown', {clientX: 100, clientY: 100}));
        window.dispatchEvent(pointer('pointermove', {clientX: 105, clientY: 105}));
        jasmine.clock().tick(500);
        expect(video.playbackRate).toBe(2);

        window.dispatchEvent(pointer('pointercancel'));
        expect(video.playbackRate).toBe(1.25);
        expect(skin.hasAttribute('data-hold-speed')).toBeFalse();
    });

    it('ignores presses starting on interactive controls', () => {
        turnOn();
        const button = skin.shadowRoot!.querySelector('media-play-button')!;
        const slider = skin.shadowRoot!.querySelector('media-time-slider')!;
        const custom = document.createElement('div');
        custom.setAttribute('data-interactive', '');
        skin.shadowRoot!.appendChild(custom);

        for (const target of [button, slider, custom]) {
            target.dispatchEvent(pointer('pointerdown'));
            jasmine.clock().tick(500);
            expect(video.playbackRate).toBe(1.25);
        }
    });
});

describe('FlickVideoSkinElement panzoom', () => {
    let player: HTMLElement;
    let skin: FlickVideoSkinElement;

    beforeEach(() => {
        player = document.createElement('video-player');
        skin = document.createElement('flick-video-skin') as FlickVideoSkinElement;
        player.appendChild(skin);
        document.body.appendChild(player);
    });

    afterEach(() => {
        player.remove();
    });

    const zoomButton = (): HTMLButtonElement =>
        skin.shadowRoot!.getElementById('flick-zoom-slide-trigger') as HTMLButtonElement;
    const tooltipText = (): string =>
        skin.shadowRoot!.querySelector('media-tooltip[trigger="flick-zoom-slide-trigger"] span')!.textContent ?? '';
    const zoomLock = (): HTMLElement & {checked: boolean, disabled: boolean} =>
        skin.shadowRoot!.getElementById('flick-zoom-lock') as HTMLElement & {checked: boolean, disabled: boolean};

    it('keeps zoom locked by default, leaving touch gestures to the browser, while Zoom to slide still works', async () => {
        const video = document.createElement('video');
        skin.appendChild(video);
        await new Promise(resolve => setTimeout(resolve, 0));

        expect(zoomLock().checked).toBeTrue();
        expect(zoomLock().getAttribute('aria-checked')).toBe('true');
        expect(video.style.touchAction).toBe('');
        const ctrlWheel = new WheelEvent('wheel', {deltaY: -120, ctrlKey: true, cancelable: true, bubbles: true});
        video.dispatchEvent(ctrlWheel);
        expect(ctrlWheel.defaultPrevented).toBeFalse();

        const button = zoomButton();
        expect(button.disabled).toBeFalse();
        button.click();
        expect(button.getAttribute('aria-pressed')).toBe('true');
        expect(tooltipText()).toBe('Show whole video');
        expect(video.style.touchAction).toBe('');

        button.click();
        expect(button.getAttribute('aria-pressed')).toBe('false');
        expect(tooltipText()).toBe('Zoom to slide');
    });

    it('zooms on ctrl+wheel once unlocked from the settings menu, and ignores plain wheel', async () => {
        const video = document.createElement('video');
        skin.appendChild(video);
        await new Promise(resolve => setTimeout(resolve, 0));
        zoomLock().click();
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(zoomLock().getAttribute('aria-checked')).toBe('false');
        expect(video.style.touchAction).toBe('pan-y');

        const plainWheel = new WheelEvent('wheel', {deltaY: -100, cancelable: true, bubbles: true});
        video.dispatchEvent(plainWheel);
        expect(plainWheel.defaultPrevented).toBeFalse();
        expect(zoomButton().getAttribute('aria-pressed')).toBe('false');

        const ctrlWheel = new WheelEvent('wheel', {deltaY: -120, ctrlKey: true, cancelable: true, bubbles: true});
        video.dispatchEvent(ctrlWheel);
        expect(ctrlWheel.defaultPrevented).toBeTrue();
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        expect(zoomButton().getAttribute('aria-pressed')).toBe('true');
        expect(video.style.touchAction).toBe('none');
    });

    it('skips YouTube lectures', async () => {
        const yt = document.createElement('youtube-video');
        skin.appendChild(yt);
        await new Promise(resolve => setTimeout(resolve, 0));

        expect(zoomButton().disabled).toBeTrue();
        expect(zoomLock().disabled).toBeTrue();
        expect(yt.style.touchAction).toBe('');
    });

    it('resets on lecture change, keeps the lock choice, and cleans up in detachZoom()', async () => {
        const first = document.createElement('video');
        skin.appendChild(first);
        await new Promise(resolve => setTimeout(resolve, 0));
        zoomLock().click();
        zoomButton().click();
        expect(zoomButton().getAttribute('aria-pressed')).toBe('true');

        skin.detachZoom();
        expect(first.style.touchAction).toBe('');
        expect(first.style.transform).toBe('');
        expect(zoomButton().getAttribute('aria-pressed')).toBe('false');

        first.remove();
        const second = document.createElement('video');
        skin.appendChild(second);
        await new Promise(resolve => setTimeout(resolve, 0));

        expect(zoomButton().disabled).toBeFalse();
        expect(zoomButton().getAttribute('aria-pressed')).toBe('false');
        expect(second.style.touchAction).toBe('pan-y');
    });

    it('keeps the whole projector picture inside the 2:1 inline player', async () => {
        skin.style.cssText = 'display: block; width: 600px; aspect-ratio: 2 / 1';
        const video = document.createElement('video');
        skin.appendChild(video);
        await new Promise(resolve => setTimeout(resolve, 0));
        zoomButton().click();
        // Panzoom applies its transform in the next animation frame
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        expect(video.hasAttribute('data-zoom-slide')).toBeTrue();

        const player = skin.getBoundingClientRect();
        const frame = video.getBoundingClientRect();
        // An E-Learning frame is 2:1: the lecturer in the left third, then a 16:9 projector picture over the middle 3/4 of the height.
        const picture = {
            left: frame.left + frame.width / 3,
            right: frame.right,
            top: frame.top + frame.height / 8,
            bottom: frame.top + frame.height * 7 / 8,
        };
        expect(picture.top).toBeCloseTo(player.top, 0);
        expect(picture.bottom).toBeCloseTo(player.bottom, 0);
        expect(picture.left).toBeGreaterThan(player.left);
        expect((picture.left + picture.right) / 2).toBeCloseTo(player.left + player.width / 2, 0);
    });

    it('ends the Zoom to slide framing when a free zoom takes over', async () => {
        const video = document.createElement('video');
        skin.appendChild(video);
        await new Promise(resolve => setTimeout(resolve, 0));
        zoomLock().click();
        zoomButton().click();
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        expect(video.hasAttribute('data-zoom-slide')).toBeTrue();

        video.dispatchEvent(new WheelEvent('wheel', {deltaY: -120, ctrlKey: true, cancelable: true, bubbles: true}));
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        expect(video.hasAttribute('data-zoom-slide')).toBeFalse();
        expect(zoomButton().getAttribute('aria-pressed')).toBe('true');
    });

    it('shows the button only on a skin marked slide-zoom', () => {
        expect(getComputedStyle(zoomButton()).display).toBe('none');
        skin.toggleAttribute('slide-zoom', true);
        expect(getComputedStyle(zoomButton()).display).not.toBe('none');
    });
});
