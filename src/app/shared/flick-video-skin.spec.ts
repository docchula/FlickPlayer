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
        expect(getComputedStyle(videoSurface()).userSelect).not.toBe('none');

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
        expect(getComputedStyle(videoSurface()).userSelect).toBe('none');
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
        expect(getComputedStyle(videoSurface()).userSelect).not.toBe('none');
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
