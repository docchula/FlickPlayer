import '@videojs/html/video/player';
import './flick-video-skin';
import {FlickVideoSkinElement} from './flick-video-skin';

describe('FlickVideoSkinElement zoom-to-slide', () => {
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

    it('toggles data-zoom-slide on the media element along with aria-pressed and tooltip', () => {
        const video = document.createElement('video');
        skin.appendChild(video);
        const button = zoomButton();

        expect(button.getAttribute('aria-pressed')).toBe('false');
        expect(tooltipText()).toBe('Zoom to slide');

        button.click();
        expect(video.hasAttribute('data-zoom-slide')).toBeTrue();
        expect(button.getAttribute('aria-pressed')).toBe('true');
        expect(button.getAttribute('aria-label')).toBe('Show whole video');
        expect(tooltipText()).toBe('Show whole video');

        button.click();
        expect(video.hasAttribute('data-zoom-slide')).toBeFalse();
        expect(button.getAttribute('aria-pressed')).toBe('false');
        expect(button.getAttribute('aria-label')).toBe('Zoom to slide');
        expect(tooltipText()).toBe('Zoom to slide');
    });

    it('resets when another lecture media element replaces the slotted one', async () => {
        const first = document.createElement('video');
        skin.appendChild(first);
        zoomButton().click();
        expect(zoomButton().getAttribute('aria-pressed')).toBe('true');

        first.remove();
        const second = document.createElement('video');
        skin.appendChild(second);
        await new Promise(resolve => setTimeout(resolve, 0));

        expect(second.hasAttribute('data-zoom-slide')).toBeFalse();
        expect(zoomButton().getAttribute('aria-pressed')).toBe('false');
        expect(tooltipText()).toBe('Zoom to slide');
    });
});
