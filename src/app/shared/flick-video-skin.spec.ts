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

    it('sets up panzoom on video, toggles slide zoom with touchAction sync, and resets', async () => {
        const video = document.createElement('video');
        skin.appendChild(video);
        await new Promise(resolve => setTimeout(resolve, 0));

        const button = zoomButton();
        expect(button.disabled).toBeFalse();
        expect(button.getAttribute('aria-pressed')).toBe('false');
        expect(video.style.touchAction).toBe('pan-y');

        button.click();
        expect(button.getAttribute('aria-pressed')).toBe('true');
        expect(tooltipText()).toBe('Show whole video');
        expect(video.style.touchAction).toBe('none');

        button.click();
        expect(button.getAttribute('aria-pressed')).toBe('false');
        expect(tooltipText()).toBe('Zoom to slide');
        expect(video.style.touchAction).toBe('pan-y');
    });

    it('zooms on ctrl+wheel and ignores plain wheel', async () => {
        const video = document.createElement('video');
        skin.appendChild(video);
        await new Promise(resolve => setTimeout(resolve, 0));

        const plainWheel = new WheelEvent('wheel', {deltaY: -100, cancelable: true, bubbles: true});
        video.dispatchEvent(plainWheel);
        expect(plainWheel.defaultPrevented).toBeFalse();
        expect(zoomButton().getAttribute('aria-pressed')).toBe('false');

        const ctrlWheel = new WheelEvent('wheel', {deltaY: -120, ctrlKey: true, cancelable: true, bubbles: true});
        video.dispatchEvent(ctrlWheel);
        expect(ctrlWheel.defaultPrevented).toBeTrue();
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        expect(zoomButton().getAttribute('aria-pressed')).toBe('true');
    });

    it('skips YouTube lectures', async () => {
        const yt = document.createElement('youtube-video');
        skin.appendChild(yt);
        await new Promise(resolve => setTimeout(resolve, 0));

        expect(zoomButton().disabled).toBeTrue();
        expect(yt.style.touchAction).toBe('');
    });

    it('resets on lecture change and cleans up in detachZoom()', async () => {
        const first = document.createElement('video');
        skin.appendChild(first);
        await new Promise(resolve => setTimeout(resolve, 0));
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
});
