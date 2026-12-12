import { expect, it } from 'vitest';
import { CooklangParser } from '@cooklang/cooklang';
import { recipeSections, recipePdfDetails } from './recipePdfModel';

const parser = new CooklangParser();
const parse = (source: string, scale = 1) => parser.parse(source, scale)[0];
const separate = '---\ntime: 45\nyield: 12\n---\n>> [mode]: ingredients\n@flour{100%g}\n@water{50%ml}\n@-salt{1%g}\n\n>> [mode]: steps\nMix.';

it.each([
    [separate, 1, false, [{ ingredients: ['100 g flour', '50 ml water'] }]],
    ['== Dough ==\nAdd @flour{100%g}.\n\n== Sauce ==\nAdd @&flour{50%g}.', 2, false,
        [{ ingredients: ['300 g flour'] }, { ingredients: [], entries: [{ text: 'Add flour.' }] }]],
    ['Add @-water{1%L}.', 1, false, [{ ingredients: [], entries: [{ text: 'Add water.' }] }]],
    ['>> [mode]: ingredients\n@flour{100%g}', 1, false, [{ ingredients: ['100 g flour'] }]],
    ['>> [mode]: ingredients\n@flour{100%g}\n@flour{50%g}', 1, false, [{ ingredients: ['150 g flour'] }]],
    ['Add @flour{100%g}(sifted) and @flour{50%g}.', 1, false, [{ ingredients: ['150 g flour (100 g sifted)'] }]],
    ['Add @flour{1-2%g} and @flour{some} and @flour{3%cups}.', 1, false, [{ ingredients: ['3 c + 1-2 g + some flour'] }]],
    ['== Dough ==\nAdd @flour{100%g}(sifted) and @flour{50%g}(unsifted).\n\n== Sauce ==\nAdd @&flour{25%g} and @water{20%ml}.',
        2, false, [{ ingredients: ['350 g flour (200 g sifted; 150 g unsifted)'] }, { ingredients: ['40 ml water'] }]],
    ['Mix @salt{0.1%g}.', 3, true, [{ entries: [{ text: 'Mix salt (300 mg).', ingredientRanges: [[4, 8]] }] }]],
    ['Mix @salt{1/2%tsp} and @flour{1-2%g} for ~{3-5%minutes}.', 1, true,
        [{ entries: [{ text: 'Mix salt (1/2 tsp) and flour (1-2 g) for 3-5 minutes.', timers: ['3-5 minutes'] }] }]],
])('formats PDF sections for %s', (source, scale, inline, expected) =>
    expect(recipeSections(parse(source, scale), inline)).toMatchObject(expected));

it.each([
    [separate, undefined, ['12', '45 min']],
    ['---\nprep time: 10\ncook time: 80\n---\nMix.', undefined, ['Prep 10 min', 'Cook 1 h 20 min']],
    ['---\nservings: 2\nyield: 12\n---\nMix.', { scale: 2, displayServings: 4 }, ['Serves 4']],
])('formats scaled PDF details for %s', (source, state, expected) =>
    expect(recipePdfDetails(parse(source), state)).toEqual(expected));
