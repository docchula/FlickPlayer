const SVG_NS = 'http://www.w3.org/2000/svg';
const EXPORT_SCALE = 2;

function resolveBackground(el: Element): string {
    for (let cur: Element | null = el; cur; cur = cur.parentElement) {
        const bg = getComputedStyle(cur).backgroundColor;
        if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)') {
            return bg;
        }
    }
    return getComputedStyle(document.documentElement).getPropertyValue('--ion-background-color').trim() || '#ffffff';
}

function measureSvg(svg: SVGSVGElement): {width: number; height: number} {
    const rect = svg.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
        return {width: rect.width, height: rect.height};
    }
    const vb = svg.viewBox?.baseVal;
    const w = vb?.width || Number.parseFloat(svg.getAttribute('width') ?? '');
    const h = vb?.height || Number.parseFloat(svg.getAttribute('height') ?? '');
    return {width: w > 0 ? w : 800, height: h > 0 ? h : 600};
}

export async function svgToPngBlob(svg: SVGSVGElement): Promise<Blob> {
    const {width, height} = measureSvg(svg);
    const clone = svg.cloneNode(true);
    if (!(clone instanceof SVGSVGElement)) {
        throw new Error('Failed to clone SVG element');
    }
    clone.setAttribute('xmlns', SVG_NS);
    clone.setAttribute('width', String(width));
    clone.setAttribute('height', String(height));
    clone.style.removeProperty('max-width');
    clone.style.color = getComputedStyle(svg).color;
    if (!clone.getAttribute('viewBox')) {
        clone.setAttribute('viewBox', `0 0 ${width} ${height}`);
    }

    const img = new Image();
    await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Failed to load SVG image'));
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`;
    });

    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width * EXPORT_SCALE);
    canvas.height = Math.ceil(height * EXPORT_SCALE);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
        throw new Error('Canvas 2D context unavailable');
    }
    ctx.fillStyle = resolveBackground(svg);
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) {
        throw new Error('Failed to encode PNG blob');
    }
    return blob;
}

export async function saveSvgAsPng(svg: SVGSVGElement, filename = 'diagram.png', title = 'Diagram'): Promise<void> {
    const blob = await svgToPngBlob(svg);
    const file = new File([blob], filename, {type: 'image/png'});
    if (typeof navigator.canShare === 'function' && typeof navigator.share === 'function' && navigator.canShare({files: [file]})) {
        try {
            await navigator.share({files: [file], title});
            return;
        } catch (err) {
            if (typeof err === 'object' && err !== null && 'name' in err && err.name === 'AbortError') {
                return;
            }
        }
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 100);
}

export function attachDiagramSaveButtons(root: HTMLElement, title = 'Diagram'): void {
    root.querySelectorAll<HTMLElement>('.mermaid-diagram').forEach((container, index) => {
        const svg = container.querySelector<SVGSVGElement>('svg');
        if (!svg || container.querySelector('.diagram-save-btn')) {
            return;
        }
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'diagram-save-btn';
        button.textContent = 'Save image';
        const filename = index === 0 ? 'diagram.png' : `diagram-${index + 1}.png`;
        button.addEventListener('click', () => {
            button.disabled = true;
            void saveSvgAsPng(svg, filename, title).catch(() => undefined).finally(() => {
                button.disabled = false;
            });
        });
        container.appendChild(button);
    });
}
