// Renders ```mermaid blocks with Pele (https://pele.run) and prepares them for printing.
type Pele = typeof import('pele');

// Width of the A4 text area in the print stylesheet (210mm - 2 x 15mm margins ≈ 680 CSS px).
const PRINT_DIAGRAM_WIDTH = 680;
const PRINT_FONT = "'Google Sans', 'Noto Sans Thai', sans-serif";

// Loaded on first use, so the bundle chunk is only fetched for articles that contain a diagram.
let peleLoader: Promise<Pele> | undefined;
const loadPele = () => (peleLoader ??= import('pele'));

function sourceBlock(source: string): HTMLPreElement {
    const pre = document.createElement('pre');
    const code = document.createElement('code');
    code.textContent = source;
    pre.appendChild(code);
    return pre;
}

// Replaces every `<pre><code class="language-mermaid">` under `root` with a live Pele diagram.
// mount() observes its container, so the layout re-adapts when the window, modal or docked pane is resized
// (narrow containers get Pele's vertical/wrapped layouts). A diagram that fails to parse keeps its source block.
export async function renderMermaidBlocks(root: HTMLElement): Promise<void> {
    const codes = Array.from(root.querySelectorAll<HTMLElement>('pre > code.language-mermaid'));
    if (!codes.length) {
        return;
    }
    const {mount} = await loadPele();
    for (const code of codes) {
        const pre = code.parentElement;
        if (!pre?.isConnected) {
            continue; // The article was re-rendered while Pele was loading
        }
        const source = code.textContent ?? '';
        const container = document.createElement('div');
        container.className = 'mermaid-diagram';
        // Kept so that printing can re-render the diagram at the paper width.
        container.dataset['mermaid'] = source;
        pre.replaceWith(container);
        try {
            if (mount(container, source).error) {
                container.replaceWith(pre);
            }
        } catch {
            container.replaceWith(pre);
        }
    }
}

// Re-renders each diagram of the cloned print body at the paper width and swaps in static SVG.
// The on-screen SVG was laid out for the current screen (a phone gets a narrow layout), so it is not reused.
export async function renderMermaidForPrint(printBody: HTMLElement): Promise<void> {
    const diagrams = Array.from(printBody.querySelectorAll<HTMLElement>('.mermaid-diagram[data-mermaid]'));
    if (!diagrams.length) {
        return;
    }
    const {mount} = await loadPele();
    // Pele measures text and the container width, so it needs to be laid out (not display:none).
    const stage = document.createElement('div');
    stage.style.cssText = `position:absolute;left:-99999px;top:0;width:${PRINT_DIAGRAM_WIDTH}px;font-family:${PRINT_FONT}`;
    document.body.appendChild(stage);
    try {
        await document.fonts?.ready.catch(() => undefined);
        for (const diagram of diagrams) {
            const source = diagram.dataset['mermaid'] ?? '';
            const host = document.createElement('div');
            stage.appendChild(host);
            let svg: string | undefined;
            try {
                const mounted = mount(host, source, {zoom: false});
                svg = mounted.error ? undefined : mounted.result?.svg;
                mounted.destroy();
            } catch {
                // Falls back to the source below
            }
            if (svg) {
                diagram.innerHTML = svg;
            } else {
                diagram.replaceWith(sourceBlock(source));
            }
        }
    } finally {
        stage.remove();
    }
}