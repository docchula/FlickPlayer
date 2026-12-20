import '@videojs/html/video/player';
import './flick-video-skin';
import {FlickVideoSkinElement} from './flick-video-skin';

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
