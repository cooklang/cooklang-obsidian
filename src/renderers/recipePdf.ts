import { PDFDocument, StandardFonts, rgb, encodeToBase64, escapeRegExp, type PDFFont, type PDFPage, type PDFImage, type RGB } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { recipeSections, recipePdfDetails, type TextRange } from '../utils/recipePdfModel';
import { bidi, lineRanges, textDirection } from '../utils/pdfTextLayout';
import type { RecipeRenderModel } from '../ui/types';

type Model = Pick<RecipeRenderModel, 'recipe' | 'file'> & {
    state?: Pick<RecipeRenderModel['state'], 'scale' | 'displayServings'>;
    settings?: Pick<RecipeRenderModel['settings'], 'showQuantitiesInline'>;
};
type Line = (x: number, y: number) => Promise<void>;
type Block = { lines: Line[]; note?: boolean; number?: number };
const muted = rgb(.35,.33,.32), ink = rgb(.15,.14,.14), accent = rgb(.31,.40,.48), ingredient = rgb(.29,.23,.20);
const left = 43, right = 569, bottom = 49, method = 230, indent = 20, full = right - left;
const duration = /\b\d+(?:[./]\d+)?(?:\s+\d+\/\d+)?(?:\s*[-–—]\s*\d+(?:[./]\d+)?)?\s*(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|days?)\b/;
const timedPhrase = new RegExp(duration.source + '(?:\\s+(?:to|[-–—])\\s+' + duration.source + ')*', 'gi');

export async function createPdf({ recipe, file, state, settings }: Model, fonts?: { regular: Uint8Array; bold?: Uint8Array }) {
    const pdf = await PDFDocument.create();
    const title = recipe.title || (file?.basename ?? 'Recipe').replace(/\.cook$/i, '');
    pdf.setTitle(title);
    pdf.setCreator('Cooklang PDF');
    if (fonts) pdf.registerFontkit(fontkit);
    const faces = fonts ? [fonts.regular, fonts.bold ?? fonts.regular] : [];
    const body = await pdf.embedFont(faces[0] ?? StandardFonts.Helvetica, { subset: true });
    const bold = await pdf.embedFont(faces[1] ?? StandardFonts.HelveticaBold, { subset: true });
    const coverage = new Map([body, bold].map(font => [font, new Set(font.getCharacterSet())]));
    const family = fonts ? 'cook-pdf-' + Math.random().toString(36).slice(2) : 'sans-serif';
    const images = new Map<string, PDFImage>();
    let page: PDFPage, y = 735, svgFonts: string | undefined;

    function wrap(text: string, font: PDFFont, size: number, width = full, color = ink, timers?: string[], names: TextRange[] = []): Line[] {
        const patterns = timers ? [timedPhrase, ...timers.map(time => new RegExp(escapeRegExp(time), 'g'))] : [];
        const times = patterns.flatMap(pattern => Array.from(text.matchAll(pattern), (m): TextRange => [m.index, m.index + m[0].length]));
        const tint = (a: number, b: number) => {
            const overlaps = ([start,end]: TextRange) => start < b && end > a;
            return times.some(overlaps) ? accent : names.some(overlaps) ? ingredient : null;
        };
        const words = (a: number, b: number) => Array.from(text.slice(a,b).matchAll(/\S+/gu), ({index, 0: word}) => {
            const mark = tint(a + index, a + index + word.length);
            return { word, face: mark ? bold : font, color: mark ?? color };
        });
        if (!bidi.test(text) && words(0, text.length).every(({word, face}) =>
            Array.from(word).every(c => coverage.get(face)!.has(c.codePointAt(0)!)))) {
            const gap = font.widthOfTextAtSize(' ', size);
            function print(a: number, b: number, x?: number, y?: number) {
                let offset = -gap;
                for (const {word, face, color} of words(a,b)) {
                    offset += gap;
                    if (x != null) page.drawText(word, { x: x + offset, y, size, font: face, color });
                    offset += face.widthOfTextAtSize(word, size);
                }
                return offset;
            }
            return lineRanges(text, width, print, times).map(([a,b]) => async (x,y) => { print(a,b,x,y); });
        }

        // Shape whole logical lines so bidi and joining scripts retain context across styles.
        const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas text rendering is unavailable.');
        const direction = textDirection(text), rtl = direction === 'rtl', px = size * 3;
        const face = (heavy: boolean) => (heavy ? 'bold ' : '') + px + 'px ' + family;
        const edges = [...new Set([...times, ...names].flat())].sort((a,b) => a-b);
        const runs = (a: number, b: number) => [...edges.filter(i => i > a && i < b), b].map((end, i, ends) => {
            const start = ends[i - 1] ?? a;
            return { text: text.slice(start, end), mark: tint(start, end) };
        });
        const pixels = (value: string, heavy = font === bold) => {
            ctx.font = face(heavy);
            return ctx.measureText(value).width;
        };
        const measure = (a: number, b: number) => runs(a,b).reduce((w, run) =>
            run.mark ? w - pixels(run.text) + pixels(run.text, true) : w, pixels(text.slice(a,b))) / 3;
        return lineRanges(text, width - 2, measure, times).map(([a,b]) => async (x,y) => {
            const parts = runs(a,b), key = JSON.stringify([parts, font.name, size, direction]);
            const w = (Math.ceil(measure(a,b) * 3) + 6) / 3, h = Math.ceil(size * 4.5) / 3;
            let image = images.get(key);
            if (!image) {
                Object.assign(canvas, { width: w * 3, height: h * 3 });
                const origin = rtl ? canvas.width - 3 : 3;
                if (parts.some(run => run.mark)) {
                    svgFonts ??= faces.map((bytes, i) =>
                        `@font-face{font-family:${family};font-weight:${i ? 700 : 400};src:url(data:font/ttf;base64,${encodeToBase64(bytes)})}`).join('');
                    const fill = ({red,green,blue}: RGB) => `rgb(${[red,green,blue].map(v => Math.round(v * 255))})`;
                    const spans = parts.map(({text, mark}) =>
                        `<tspan font-weight="${mark || font === bold ? 700 : 400}" fill="${fill(mark ?? ink)}">${text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</tspan>`).join('');
                    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}"><style>${svgFonts}</style><text x="${origin}" y="${px}" font-family="${family}" font-size="${px}" direction="${direction}" text-anchor="start" xml:space="preserve">${spans}</text></svg>`;
                    const source = new Image();
                    source.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
                    await source.decode();
                    ctx.drawImage(source, 0, 0);
                } else {
                    Object.assign(ctx, { font: face(font === bold), fillStyle: '#262424', direction, textAlign: rtl ? 'right' : 'left' });
                    ctx.fillText(text.slice(a,b), origin, px);
                }
                image = await pdf.embedPng(canvas.toDataURL());
                images.set(key, image);
            }
            page.drawImage(image, { x: x + (rtl ? Math.max(0, width - w) : 0), y: y + size - h, width: w, height: h });
        });
    }

    async function newPage() {
        page = pdf.addPage([612, 792]);
        y = 735;
        await paragraph(title, body, 9, 12, muted, full, true);
        y--;
    }
    async function room(height: number) { if (y - height < bottom) await newPage(); }
    async function paragraph(text: string, font = bold, size = 15, leading = 21, color = ink, width = full, header = false) {
        const lines = wrap(text, font, size, width, color);
        if (!header && lines.length <= 12) await room(lines.length * leading);
        for (const draw of lines) {
            if (!header) await room(leading);
            await draw(left, y);
            y -= leading;
        }
    }
    const note = (text: string, width: number): Block => ({ note: true, lines: text.split(/\r?\n/).flatMap(line =>
        line.trim() ? wrap(line, body, 10, width - 16) : [async () => {}]) });
    const label = (text: string, x: number, y: number) => page.drawText(text, { x, y, font: bold, size: 9.5, color: accent });
    // Consume only the lines that fit; each column resumes independently on the next page.
    async function column(blocks: Block[], x: number, leading: number) {
        let pos = y;
        while (blocks.length) {
            const {lines, note, number} = blocks[0];
            const top = pos + (x === left ? 0 : 5), advance = note ? 13 : leading;
            const capacity = Math.floor(((note ? top - 16 : pos) - bottom) / advance);
            if (capacity < 1 || (!note && lines.length > capacity && capacity < 3)) break;
            const chunk = lines.splice(0, capacity);
            if (note) {
                const height = 16 + chunk.length * advance;
                const box = { x, y: top - height, height };
                page.drawRectangle({ ...box, width: right - x, color: rgb(.95,.965,.975) });
                page.drawRectangle({ ...box, width: 1.7, color: accent });
                pos = top - 17;
            }
            if (number) label(number + '.', x - indent, pos);
            delete blocks[0].number;
            for (const [i, draw] of chunk.entries()) await draw(x + (note ? 9 : 0), pos - i * advance);
            pos -= chunk.length * advance;
            if (lines.length) break;
            pos -= note ? (x === left ? 6 : 14) : (x === left ? 3 : 6);
            blocks.shift();
        }
        return pos;
    }
    const loaded: FontFace[] = [];
    try {
        if (typeof FontFace !== 'undefined') for (const [i, bytes] of faces.entries()) {
            const face = new FontFace(family, new Uint8Array(bytes).buffer, { weight: i ? '700' : '400' });
            loaded.push(await face.load());
            document.fonts.add(face);
        }
        page = pdf.addPage([612, 792]);
        let width = full;
        const count = wrap(title, bold, 23).length;
        while (count > 1 && width - 6 >= full * .65 && wrap(title, bold, 23, width - 6).length === count) width -= 6;
        await paragraph(title, bold, 23, 26, ink, width);
        y += 4;
        const details = recipePdfDetails(recipe, state).join('   ·   ');
        if (details) await paragraph(details, bold, 10, 17, accent);
        if (recipe.description) await paragraph(recipe.description, body, 10, 13);
        y -= 3;
        for (const { name, entries, ingredients } of recipeSections(recipe, settings?.showQuantitiesInline)) {
            const opening: Block[] = [], steps: Block[] = [];
            for (const entry of entries) {
                if (entry.type === 'step') steps.push({ number: entry.number,
                    lines: wrap(entry.text, body, 11.1, right - method - indent, ink, entry.timers, entry.ingredientRanges) });
                else if (steps.length) steps.push(note(entry.note, right - method - indent));
                else opening.push(note(entry.note, full));
            }
            const items = ingredients.map(text => ({ lines: wrap(text, body, 10.7, method - left - 21) }));
            const height = (blocks: Block[], advance: number, gap: number) => blocks.reduce((sum,b) =>
                sum + (b.note ? 23 + 13 * b.lines.length : gap + advance * b.lines.length), 0);
            const sectionHeight = Math.max(height(items,14,3), height(steps,15.5,6)) + 56;
            async function divider() {
                await room(sectionHeight < 680 ? Math.max(84, sectionHeight) : 84);
                page.drawLine({ start: {x:left,y:y-3}, end: {x:right,y:y-3}, thickness:.5, color:rgb(.80,.83,.85) });
                y -= 23;
            }
            if (name && (items.length || steps.length)) await divider();
            if (name) await paragraph(name);
            for (const block of opening) while (block.lines.length) {
                await room(17 + 13 * Math.min(3, block.lines.length));
                y = await column([block], left, 13);
            }
            if (!items.length && !steps.length) continue;
            if (!name) await divider();
            await room(46);
            while (items.length || steps.length) {
                label('Ingredients', left, y);
                label('Method', method, y);
                y -= 17;
                y = Math.min(await column(items, left, 14), await column(steps, method + indent, 15.5));
                if (!items.length && !steps.length) break;
                await newPage();
                if (name) await paragraph(name + ' (continued)', bold, 14, 20);
            }
        }
        const pages = pdf.getPages();
        if (pages.length > 1) pages.forEach((p,i) => {
            const text = (i + 1) + ' / ' + pages.length;
            p.drawText(text, { x:right - body.widthOfTextAtSize(text,9), y:26, size:9, font:body, color:muted });
        });
        return await pdf.save();
    } finally {
        for (const face of loaded) document.fonts.delete(face);
    }
}
