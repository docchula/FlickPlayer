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

    it('keeps the whole projector picture inside the 2:1 inline player', () => {
        skin.style.cssText = 'display: block; width: 600px; aspect-ratio: 2 / 1';
        const video = document.createElement('video');
        skin.appendChild(video);
        zoomButton().click();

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

    it('shows the button only on a skin marked slide-zoom', () => {
        expect(getComputedStyle(zoomButton()).display).toBe('none');
        skin.toggleAttribute('slide-zoom', true);
        expect(getComputedStyle(zoomButton()).display).not.toBe('none');
    });
});
