/// <reference lib="es2022.intl" />
import type { TextRange } from './recipePdfModel';

export const bidi = /[\p{Script=Arabic}\p{Script=Hebrew}]/u;
export const textDirection = (text: string) => bidi.test(text.match(/\p{Letter}/u)?.[0] ?? '') ? 'rtl' : 'ltr';

// Keep offsets for styling and bidirectional shaping. Only split oversized words at grapheme boundaries.
export function lineRanges(text: string, width: number, measure: (a: number, b: number) => number, phrases: TextRange[] = []) {
    const lines: TextRange[] = [];
    function append(start: number, end: number) {
        const last = lines[lines.length - 1];
        if (last && !text.slice(last[1], start).includes('\n') && measure(last[0], end) <= width) last[1] = end;
        else lines.push([start, end]);
    }
    for (const { index, 0: word } of text.matchAll(/\S+/gu)) {
        if (index < (lines[lines.length - 1]?.[1] ?? 0)) continue;
        const end = phrases.find(([start]) => start === index)?.[1];
        const phraseEnd = end && end + /^\S*/u.exec(text.slice(end))![0].length;
        if (phraseEnd && measure(index, phraseEnd) <= width) append(index, phraseEnd);
        else if (measure(index, index + word.length) <= width) append(index, index + word.length);
        else for (const part of new Intl.Segmenter().segment(word))
            append(index + part.index, index + part.index + part.segment.length);
    }
    return lines;
}
