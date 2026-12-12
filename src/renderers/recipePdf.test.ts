import { afterEach, expect, it, vi } from 'vitest';
import { PDFDocument, PDFFont, PDFPage } from 'pdf-lib';
import { CooklangParser } from '@cooklang/cooklang';
import { createPdf } from './recipePdf';

const parser = new CooklangParser();
const render = async (text: string, title = 'Tea') => {
    const [recipe] = parser.parse(text);
    recipe.title = title;
    return PDFDocument.load(await createPdf({ recipe, file: null }));
};
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it.each(['Steep for ~{3-5%minutes}.', 'Stir gently gently gently gently gently gently for ~{1%minute} to ~{2%minutes}.',
    'Stir well well well well well well well well for 1 minute to ~{2%minutes}.'])('prints bold timer ranges together: %s', async source => {
    const draw = vi.spyOn(PDFPage.prototype, 'drawText');
    const pdf = await render(source);
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getTitle()).toBe('Tea');
    expect(draw.mock.calls.some(([, opts]) => opts?.font?.name === 'Helvetica')).toBe(true);
    const timer = draw.mock.calls.filter(([s]) => /^(1|minute|to|2|3-5|minutes\.)$/.test(s));
    expect(timer.map(([s]) => s).join(' ')).toBe(source.startsWith('Steep') ? '3-5 minutes.' : '1 minute to 2 minutes.');
    expect(new Set(timer.map(([,opts]) => opts?.y)).size).toBe(1);
    expect(timer.every(([,opts]) => opts?.font?.name === 'Helvetica-Bold')).toBe(true);
});

it.each(['豆腐', 'flour'])('keeps Unicode headers, bidi lines and styled fallback for %s', async name => {
    const svg: string[] = [], painted: string[] = [];
    const draw = vi.spyOn(PDFPage.prototype, 'drawImage');
    const coverage = PDFFont.prototype.getCharacterSet;
    vi.spyOn(PDFFont.prototype, 'getCharacterSet').mockImplementation(function(this: PDFFont) {
        return coverage.call(this).filter(code => this.name !== 'Helvetica-Bold' || code !== 'f'.charCodeAt(0));
    });
    vi.stubGlobal('Image', class { src = ''; async decode() { svg.push(decodeURIComponent(this.src.split(',')[1])); } });
    const ctx = { direction: '', measureText: (s: string) => ({ width: [...s].length * 15 }), drawImage() {},
        fillText(s: string) { painted.push(this.direction + ':' + s); } };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx,
        toDataURL: () => 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==' }) });
    const arabic = 'اخلط الدقيق مع الماء.';
    const pdf = await render('Cook @' + name + '{100%g} for ~{3-5%minutes}.\n\n' + Array(90).fill(arabic).join('\n\n'), '麻婆豆腐');
    expect(pdf.getPageCount()).toBeGreaterThan(1);
    expect(painted).toEqual(expect.arrayContaining(['rtl:' + arabic, 'ltr:麻婆豆腐']));
    expect(new Set(draw.mock.contexts).size).toBe(pdf.getPageCount());
    const method = svg.find(s => s.includes('Cook '));
    expect(method).toContain('font-weight="700" fill="rgb(74,59,51)">' + name);
    expect(method).toContain('font-weight="700" fill="rgb(79,102,122)">3-5 minutes');
    expect(method).toContain('direction="ltr"');
});
