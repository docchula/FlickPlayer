export const DIAGRAM_CLASS = 'mermaid-diagram';

type ColorScheme = 'light' | 'dark';

const FONT_FAMILY = "'Google Sans', 'Noto Sans Thai', -apple-system, BlinkMacSystemFont, sans-serif";

const THEME_PALETTES: Record<ColorScheme, Record<string, string>> = {
    light: {
        fontFamily: FONT_FAMILY,
        primaryColor: '#f4f5f7',
        primaryBorderColor: '#7a8190',
        primaryTextColor: '#1d2330',
        lineColor: '#7a8190',
        secondaryColor: '#eef0f4',
        tertiaryColor: '#ffffff',
        background: '#ffffff',
        textColor: '#1d2330',
        edgeLabelBackground: '#ffffff',
    },
    dark: {
        fontFamily: FONT_FAMILY,
        primaryColor: '#1e232e',
        primaryBorderColor: '#9aa2b1',
        primaryTextColor: '#e5e8ef',
        lineColor: '#9aa2b1',
        secondaryColor: '#252b38',
        tertiaryColor: '#171b24',
        background: '#171b24',
        textColor: '#e5e8ef',
        edgeLabelBackground: '#1e232e',
    },
};

let diagramSeq = 0;
let initializedScheme: ColorScheme | null = null;

function currentScheme(): ColorScheme {
    const attr = document.documentElement.getAttribute('data-theme');
    if (attr === 'dark' || attr === 'light') {
        return attr;
    }
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function wrapMermaidCodeBlocks(root: HTMLElement): void {
    root.querySelectorAll<HTMLElement>('pre > code').forEach(code => {
        const isMermaid = Array.from(code.classList).some(c => c.toLowerCase() === 'language-mermaid');
        const pre = code.parentElement;
        if (!isMermaid || !pre || pre.parentElement?.classList.contains(DIAGRAM_CLASS)) {
            return;
        }
        const wrapper = document.createElement('div');
        wrapper.className = DIAGRAM_CLASS;
        pre.replaceWith(wrapper);
        wrapper.appendChild(pre);
    });
}

// Lazily loads Mermaid only when mermaid code blocks exist. Invalid diagrams remain as raw source in <pre><code>.
export async function renderDiagrams(root: HTMLElement): Promise<void> {
    wrapMermaidCodeBlocks(root);
    const containers = Array.from(root.querySelectorAll<HTMLElement>(`.${DIAGRAM_CLASS}:not(.diagram-rendered)`));
    if (!containers.length) {
        return;
    }

    const {default: mermaid} = await import('mermaid');
    const scheme = currentScheme();
    if (initializedScheme !== scheme) {
        mermaid.initialize({
            startOnLoad: false,
            securityLevel: 'strict',
            suppressErrorRendering: true,
            layout: 'layered',
            htmlLabels: false,
            theme: 'base',
            themeVariables: THEME_PALETTES[scheme],
            flowchart: {
                layout: 'layered',
                htmlLabels: false,
                wrappingWidth: 340,
                curve: 'linear',
            },
        });
        initializedScheme = scheme;
    }

    for (const container of containers) {
        if (container.classList.contains('diagram-rendered')) {
            continue;
        }
        const source = container.querySelector('code')?.textContent?.trim() ?? '';
        if (!source) {
            continue;
        }
        const id = `mermaid-diagram-${++diagramSeq}`;
        try {
            const {svg, bindFunctions} = await mermaid.render(id, source);
            if (!svg.includes('<svg')) {
                continue;
            }
            container.innerHTML = svg;
            bindFunctions?.(container);
            container.classList.add('diagram-rendered');
        } catch {
            document.getElementById(id)?.remove();
        } finally {
            document.getElementById(`d${id}`)?.remove();
        }
    }
}
