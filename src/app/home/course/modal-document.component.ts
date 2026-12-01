import {afterNextRender, Component, DestroyRef, ElementRef, inject, Injector, Input, OnInit, signal, ViewEncapsulation} from '@angular/core';
import {AlertController} from '@ionic/angular/alert-controller';
import {IonButton} from '@ionic/angular/ion-button';
import {IonButtons} from '@ionic/angular/ion-buttons';
import {IonContent} from '@ionic/angular/ion-content';
import {IonHeader} from '@ionic/angular/ion-header';
import {IonIcon} from '@ionic/angular/ion-icon';
import {IonNote} from '@ionic/angular/ion-note';
import {IonSpinner} from '@ionic/angular/ion-spinner';
import {IonTitle} from '@ionic/angular/ion-title';
import {IonToolbar} from '@ionic/angular/ion-toolbar';
import {ModalController} from '@ionic/angular/modal-controller';
import {addIcons} from 'ionicons';
import {checkmarkOutline, closeOutline, copyOutline, playOutline, printOutline} from 'ionicons/icons';
import {Lecture, ManService} from '../../man.service';
import {attachDiagramSaveButtons} from './diagram-export';
import {markedWithMath, renderMath} from './markdown-math';

// Matches a leading YAML frontmatter block: `---` ... `---` at the very start of the document.
const FRONTMATTER = /^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;
const PRINT_FRAME_ID = '__transcript_pdf_frame__';
const MATH_CSS_RE = /katex|mjx-|mathjax/i;
const RELATIVE_URL_RE = /url\((['"]?)(?!data:|https?:|\/\/)([^)'"]+)\1\)/g;
const HTML_ESCAPE: Record<string, string> = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'};

const PRINT_FONTS_LINK =
    '<link href="https://fonts.googleapis.com/css2?family=Google+Sans:ital,opsz,wght@0,17..18,400..700;1,17..18,400..700&family=Noto+Sans+Thai:wght@100..900&display=swap" rel="stylesheet">';

const PRINT_STYLES = `
@page { size: A4; margin: 18mm 15mm; }
* { -webkit-print-color-adjust: exact; print-color-adjust: exact; box-sizing: border-box; }
body { font-family: 'Google Sans', 'Noto Sans Thai', -apple-system, BlinkMacSystemFont, sans-serif; font-size: 11pt; line-height: 1.65; color: #1f2937; margin: 0; }
.ai-disclaimer { font-size: 9pt; color: #4b5563; background: #f3f4f6; border: 1px solid #e5e7eb; border-radius: 6px; padding: 8px 12px; margin-bottom: 14px; }
.lecture-meta { border-left: 4px solid #1976d2; padding-left: 12px; margin-bottom: 18px; font-size: 10.5pt; }
h1 { font-size: 17pt; color: #111827; border-bottom: 2px solid #2563eb; padding-bottom: 6px; margin-top: 16px; page-break-after: avoid; }
h2 { font-size: 13.5pt; color: #1e40af; margin: 18px 0 6px; page-break-after: avoid; }
h3 { font-size: 11.5pt; color: #374151; margin: 12px 0 4px; page-break-after: avoid; }
p, li { margin-bottom: 6px; }
ul, ol { padding-left: 20px; }
table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 10pt; page-break-inside: avoid; }
th, td { border: 1px solid #d1d5db; padding: 6px 10px; text-align: left; }
th { background: #f3f4f6; font-weight: 700; }
blockquote { margin: 10px 0; padding: 6px 12px; border-left: 3px solid #9ca3af; background: #f9fafb; color: #4b5563; page-break-inside: avoid; }
pre { background: #f3f4f6; border: 1px solid #e5e7eb; border-radius: 4px; padding: 8px 10px; font-size: 9.5pt; white-space: pre-wrap; word-break: break-word; page-break-inside: avoid; }
code { background: #f3f4f6; padding: 1px 4px; border-radius: 3px; font-size: 9.5pt; }
pre code { background: none; padding: 0; }
img { max-width: 100%; height: auto; page-break-inside: avoid; }
.ai-models { display: block; margin-top: 20px; padding-top: 8px; border-top: 1px solid #e5e7eb; font-size: 8.5pt; color: #6b7280; }
`;

export interface DocHeading {
    index: number; // position among the rendered h1-h3 elements
    text: string;
    level: number;
}

export function stripFrontmatter(markdown: string): string {
    return markdown.replace(FRONTMATTER, '');
}

const unquote = (value: string | undefined) => value?.trim().replace(/^(["'])(.*)\1$/, '$2') || null;
const escapeHtml = (value: string) => value.replace(/[&<>"]/g, ch => HTML_ESCAPE[ch]);

const formatTimestamp = (date = new Date()) => {
    const pad = (n: number) => String(n).padStart(2, '0');
    const offset = -date.getTimezoneOffset();
    const sign = offset >= 0 ? '+' : '-';
    const abs = Math.abs(offset);
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
        `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` +
        `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
};

// Reads the AI model names from the frontmatter without a full YAML parser (only two simple scalar fields are needed).
export function extractModels(markdown: string): {transcription: string | null, article: string | null} {
    const lines = (markdown.match(FRONTMATTER)?.[0] ?? '').split(/\r?\n/);
    let article: string | null = null;
    const transcription: string[] = [];
    let inTranscription = false;
    let inModelList = false;
    // Scanned line by line: a single regex over the whole block overflows Firefox's regex stack on long frontmatter.
    for (const line of lines) {
        if (/^\S/.test(line)) {
            inTranscription = /^transcription:[ \t]*$/.test(line);
            inModelList = false;
            article ??= unquote(line.match(/^article_model:[ \t]*(.+?)[ \t]*$/)?.[1]);
        } else if (inTranscription) {
            const model = line.match(/^[ \t]+model:[ \t]*(.*?)[ \t]*$/);
            const item = line.match(/^[ \t]+-[ \t]+(.+?)[ \t]*$/);
            if (model) {
                inModelList = !model[1];
                const value = unquote(model[1]);
                if (value) {
                    transcription.push(value);
                }
            } else if (inModelList && item) {
                transcription.push(unquote(item[1]) ?? '');
            } else {
                inModelList = false;
            }
        }
    }
    return {transcription: transcription.filter(Boolean).join(', ') || null, article};
}

// Loosely compares heading texts, ignoring case, punctuation and the Markdown formatting lost when rendering.
const normalizeHeading = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

// Resolves true only if the user explicitly accepts the AI disclaimer (or accepted it within the last 7 days
// and ticked "don't show again").
export async function confirmAiDisclaimer(alertController: AlertController): Promise<boolean> {
    const storageKey = 'aiDocDisclaimerAcceptedAt';
    try {
        const acceptedAt = Number(localStorage.getItem(storageKey));
        if (acceptedAt && Date.now() - acceptedAt < 7 * 24 * 60 * 60 * 1000) {
            return true;
        }
    } catch {
        // Storage unavailable; just ask again
    }
    const alert = await alertController.create({
        header: 'AI-generated content',
        message: 'This document is generated by AI from the lecture recording. ' +
            'This feature is intended only to assist with content mapping and searching, ' +
            'not as a source of study material or a replacement for the lecture and official course materials. ' +
            'AI can make mistakes, so please verify important information before relying on it.',
        backdropDismiss: false,
        inputs: [
            {type: 'checkbox', label: "Don't show this again for 7 days", value: 'skip', checked: false},
        ],
        buttons: [
            {text: 'Cancel', role: 'cancel'},
            {text: 'I understand and accept', role: 'confirm'},
        ],
    });
    await alert.present();
    const {role, data} = await alert.onDidDismiss();
    if (role !== 'confirm') {
        return false;
    }
    if (data?.values?.includes('skip')) {
        try {
            localStorage.setItem(storageKey, String(Date.now()));
        } catch {
            // Storage unavailable; the user will be asked again next time
        }
    }
    return true;
}

// Copies only KaTeX / MathJax CSS rules (resolving relative font URLs) so math renders cleanly
// in the print iframe without pulling in Ionic layout or dark-mode styles.
function collectMathStyles(): string {
    const chunks: string[] = [];
    for (const sheet of Array.from(document.styleSheets)) {
        try {
            const base = sheet.href || document.baseURI;
            for (const {cssText} of Array.from(sheet.cssRules)) {
                if (MATH_CSS_RE.test(cssText)) {
                    chunks.push(cssText.replace(RELATIVE_URL_RE, (match, quote, path) => {
                        try {
                            return `url(${quote}${new URL(path, base).href}${quote})`;
                        } catch {
                            return match;
                        }
                    }));
                }
            }
        } catch {
            if (sheet.href && MATH_CSS_RE.test(sheet.href)) {
                chunks.push(`@import url("${sheet.href}");`);
            }
        }
    }
    return chunks.join('\n');
}

function printHtml(title: string, bodyHtml: string) {
    document.getElementById(PRINT_FRAME_ID)?.remove();

    const iframe = document.createElement('iframe');
    iframe.id = PRINT_FRAME_ID;
    iframe.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';

    iframe.onload = async () => {
        const win = iframe.contentWindow;
        if (!win) {
            iframe.remove();
            return;
        }
        await Promise.race([
            win.document.fonts?.ready,
            new Promise(resolve => setTimeout(resolve, 1500)),
        ]).catch(() => undefined);

        win.addEventListener('afterprint', () => iframe.remove(), {once: true});
        win.focus();
        win.print();
    };

    iframe.srcdoc = `<!DOCTYPE html>
        <html lang="th">
            <head>
                <meta charset="UTF-8">
                <title>${escapeHtml(title)}</title>
                ${PRINT_FONTS_LINK}
                <style>${collectMathStyles()}\n${PRINT_STYLES}</style>
            </head>
        <body>${bodyHtml}</body>
    </html>`;

    document.body.appendChild(iframe);
}

function extractReadableText(root: HTMLElement): string {
    const buttons = Array.from(root.querySelectorAll<HTMLElement>('.diagram-save-btn'));
    const prev = buttons.map(b => b.style.display);
    buttons.forEach(b => b.style.display = 'none');
    try {
        return (root.innerText || root.textContent || '').trim();
    } finally {
        buttons.forEach((b, i) => b.style.display = prev[i]);
    }
}

function selectAndCopyElement(el: HTMLElement): boolean {
    const selection = window.getSelection();
    if (!selection) {
        return false;
    }
    const range = document.createRange();
    range.selectNodeContents(el);
    selection.removeAllRanges();
    selection.addRange(range);
    try {
        return typeof document.execCommand === 'function' && document.execCommand('copy');
    } catch {
        return false;
    }
}

@Component({
    selector: 'app-modal-document',
    templateUrl: 'modal-document.component.html',
    styleUrls: ['modal-document.component.scss'],
    // [innerHTML] content doesn't get Angular's scoping attributes, so scoped styles would never match it
    encapsulation: ViewEncapsulation.None,
    imports: [IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonNote, IonSpinner, IonTitle, IonToolbar],
})
export class ModalDocumentComponent implements OnInit {
    private manService = inject(ManService);
    private modalCtrl = inject(ModalController);
    private host = inject<ElementRef<HTMLElement>>(ElementRef);
    private injector = inject(Injector);
    private copyTimer?: ReturnType<typeof setTimeout>;

    @Input() video: Pick<Lecture, 'id' | 'title' | 'lecturer'>;
    // Section to scroll to once loaded, as `Title > Heading > Subheading` (from a search hit).
    @Input() headingPath?: string;
    // Shows a button that dismisses the modal with the `watch` role, for when it is opened outside the player.
    @Input() showWatchButton = false;

    constructor() {
        addIcons({checkmarkOutline, closeOutline, copyOutline, playOutline, printOutline});
        inject(DestroyRef).onDestroy(() => clearTimeout(this.copyTimer));
    }

    // Signals, so updates from the HTTP callback re-render the view under zoneless change detection.
    loading = signal(true);
    error = signal(false);
    // Angular's [innerHTML] sanitizes this before rendering.
    html = signal('');
    models = signal<{transcription: string | null, article: string | null}>({transcription: null, article: null});
    headings = signal<DocHeading[]>([]);
    activeHeading = signal(-1);
    copied = signal(false);

    ngOnInit() {
        this.manService.getVideo(String(this.video.id)).subscribe({
            next: info => {
                const document = info?.document?.trim();
                if (document) {
                    const parsed = this.addHeadingIds(markedWithMath.parse(stripFrontmatter(document), {async: false}));
                    this.models.set(extractModels(document));
                    this.html.set(parsed.html);
                    this.headings.set(parsed.headings);
                    const target = this.findHeading(this.headingPath);
                    // Set before rendering: changing it in the render callback below would trip Angular's
                    // ExpressionChangedAfterItHasBeenChecked check.
                    this.activeHeading.set(target ?? (parsed.headings.length ? 0 : -1));
                    // The math placeholders only exist in the DOM once the sanitized HTML has been rendered.
                    afterNextRender(() => {
                        renderMath(this.host.nativeElement);
                        attachDiagramSaveButtons(this.host.nativeElement, this.video?.title || 'Diagram');
                        if (target !== null) {
                            this.scrollWhenShown(target);
                        }
                    }, {injector: this.injector});
                }
                this.loading.set(false);
            },
            error: () => {
                this.error.set(true);
                this.loading.set(false);
            },
        });
    }

    async copyText() {
        const markdownEl = this.host.nativeElement.querySelector<HTMLElement>('.markdown-body');
        if (!markdownEl) {
            return;
        }
        const text = extractReadableText(markdownEl);
        const ok = (navigator.clipboard?.writeText
            ? await Promise.resolve().then(() => navigator.clipboard.writeText(text)).then(() => true, () => false)
            : false) || selectAndCopyElement(markdownEl);
        if (ok) {
            this.copied.set(true);
            clearTimeout(this.copyTimer);
            this.copyTimer = setTimeout(() => this.copied.set(false), 2000);
        }
    }

    printPdf() {
        const markdownEl = this.host.nativeElement.querySelector<HTMLElement>('.markdown-body');
        if (!markdownEl) {
            return;
        }

        const title = (this.video?.title || 'Transcript').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'Transcript';
        const {transcription, article} = this.models();
        const modelText = [transcription, article].filter(Boolean).join(' · ');
        const printedAt = formatTimestamp();

        const metaRows = [
            this.video && `<div><strong>Lecture:</strong> ${escapeHtml(this.video.title ?? '')}</div>`,
            this.video && `<div><strong>Instructor:</strong> ${escapeHtml(this.video.lecturer ?? '')}</div>`,
            `<div><strong>Printed:</strong> ${escapeHtml(printedAt)}</div>`,
        ].filter(Boolean).join('');

        const printBody = document.createElement('div');
        printBody.innerHTML = markdownEl.innerHTML;
        printBody.querySelectorAll('.diagram-save-btn').forEach(btn => btn.remove());

        const bodyHtml = [
            `<div class="ai-disclaimer">
                <strong>AI makes mistakes.</strong>
                This document was generated by AI from the lecture recording and may contain errors or omissions.
                It is based only on the speech in the recording, not the visuals, so diagrams, slides and other important information shown on screen may be missing.
                It is not a substitute for the lecture or official course materials. Please verify important information.
            </div>`,
            `<div class="lecture-meta">${metaRows}</div>`,
            `<div class="markdown-body">${printBody.innerHTML}</div>`,
            modelText && `<small class="ai-models">by ${escapeHtml(modelText)}</small>`,
        ].filter(Boolean).join('');

        printHtml(title, bodyHtml);
    }

    // Collect h1-h3 for the outline. The sanitizer strips id attributes, so headings are looked up by index later.
    private addHeadingIds(html: string): {html: string, headings: DocHeading[]} {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const headings: DocHeading[] = [];
        doc.body.querySelectorAll('h1, h2, h3').forEach((el, index) => {
            headings.push({index, text: el.textContent?.trim() ?? '', level: Number(el.tagName[1])});
        });
        return {html: doc.body.innerHTML, headings};
    }

    // Index of the deepest heading of `headingPath` found in the outline, or null.
    private findHeading(headingPath?: string): number | null {
        const segments = (headingPath ?? '').split(' > ').map(normalizeHeading).filter(Boolean);
        for (const segment of segments.reverse()) {
            const heading = this.headings().find(h => normalizeHeading(h.text) === segment);
            if (heading) {
                return heading.index;
            }
        }
        return null;
    }

    // A fast response renders the document while the modal is still hidden, before it is presented, and scrolling
    // a hidden element does nothing. In that case scroll once the modal has been presented.
    private scrollWhenShown(index: number) {
        const scroll = () => this.renderedHeadings()[index]?.scrollIntoView({block: 'start'});
        const modal = this.host.nativeElement.closest('ion-modal');
        if (modal && !this.host.nativeElement.getClientRects().length) {
            modal.addEventListener('ionModalDidPresent', scroll, {once: true});
        } else {
            scroll();
        }
    }

    private renderedHeadings(): HTMLElement[] {
        return Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('.markdown-body :is(h1, h2, h3)'));
    }

    scrollTo(index: number) {
        this.activeHeading.set(index);
        this.renderedHeadings()[index]?.scrollIntoView({behavior: 'smooth', block: 'start'});
    }

    // Highlight the last heading that has scrolled past the top of the content area.
    onScroll(event: Event) {
        const top = (event.target as HTMLElement).getBoundingClientRect().top + 60;
        let active = this.headings().length ? 0 : -1;
        this.renderedHeadings().forEach((el, i) => {
            if (el.getBoundingClientRect().top <= top) {
                active = i;
            }
        });
        this.activeHeading.set(active);
    }

    close() {
        return this.modalCtrl.dismiss(null, 'cancel');
    }

    watch() {
        return this.modalCtrl.dismiss(null, 'watch');
    }
}