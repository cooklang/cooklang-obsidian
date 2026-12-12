import { expect, it } from 'vitest';
import { lineRanges, textDirection } from './pdfTextLayout';

it.each([
    ['اخلط الدقيق مع الماء', 100, 'rtl', ['اخلط الدقيق مع الماء']],
    ['מערבבים flour עם 50 g מים', 100, 'rtl', ['מערבבים flour עם 50 g מים']],
    ['Mix 50 g מים', 100, 'ltr', ['Mix 50 g מים']],
    ['אחד שני שלוש\nארבע', 8, 'rtl', ['אחד שני', 'שלוש', 'ארבע']],
    ['a\u0301b\u0301', 2, 'ltr', ['a\u0301', 'b\u0301']],
    ['מערבבים flour עם 1 minute to 2 minutes עכשיו', 25, 'rtl', ['מערבבים flour עם', '1 minute to 2 minutes', 'עכשיו']],
    ['Cook 豆腐 for 3-5 minutes.', 100, 'ltr', ['Cook 豆腐 for 3-5 minutes.']],
])('wraps logical text without breaking graphemes or timers: %s', (text, width, direction, expected) => {
    const timer = /1 minute to 2 minutes|3-5 minutes/.exec(text);
    const lines = lineRanges(text, width, (a,b) => b-a, timer ? [[timer.index, timer.index + timer[0].length]] : []);
    expect(textDirection(text)).toBe(direction);
    expect(lines.map(([a,b]) => text.slice(a,b))).toEqual(expected);
});
