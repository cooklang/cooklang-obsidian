import { type CooklangRecipe, type Quantity, ingredient_should_be_listed, quantity_display } from '@cooklang/cooklang';
import { formatDuration } from './heroModel';
import { aggregateIngredients, type AggInput } from './ingredientAggregator';
import { ingredientToAggInput } from './ingredientRows';
import { getSections, type SectionEntry } from './sectionHelpers';

export type TextRange = [number, number];
const words = (...parts: (string | null)[]) => parts.filter(Boolean).join(' ');

function pdfEntry(entry: SectionEntry, inline: boolean) {
    if (entry.type === 'note') return entry;
    const timers: string[] = [], ingredientRanges: TextRange[] = [];
    let text = '';
    for (const part of entry.step.parts) {
        if (part.type === 'text') text += part.value;
        else if (part.type === 'inlineQuantity') text += quantity_display(part.quantity);
        else if (part.type === 'cookware') text += part.cookware.alias || part.cookware.name;
        else if (part.type === 'timer') {
            const duration = part.timer.quantity && quantity_display(part.timer.quantity);
            if (duration) timers.push(duration);
            text += words(duration, part.timer.name);
        } else {
            const label = part.ingredient.alias || part.ingredient.name;
            ingredientRanges.push([text.length, text.length + label.length]);
            text += label;
            if (inline && part.ingredient.quantity) text += ' (' + quantity_display(part.ingredient.quantity) + ')';
        }
    }
    return { type: 'step' as const, number: entry.step.globalIndex + 1, text, timers, ingredientRanges };
}

export function recipeSections(recipe: CooklangRecipe, inline = false) {
    const sections = getSections(recipe);
    if (!sections.length) sections.push({ name: null, entries: [], ingredientIndices: [] });
    const rows: AggInput[][] = sections.map(() => []);
    for (const [ingredient, totals] of recipe.groupedIngredients) {
        if (!ingredient_should_be_listed(ingredient)) continue;
        const index = recipe.ingredients.indexOf(ingredient);
        const section = sections.findIndex(s => s.ingredientIndices.includes(index));
        const amounts = [...Object.values(totals.known), ...Object.values(totals.unknown), totals.no_unit, ...totals.other]
            .filter((quantity): quantity is Quantity => quantity != null);
        for (const quantity of amounts.length ? amounts : [null]) rows[Math.max(0, section)].push(ingredientToAggInput({ ...ingredient, quantity }));
    }
    return sections.map(({ name, entries }, i) => ({
        name, entries: entries.map(entry => pdfEntry(entry, inline)),
        ingredients: aggregateIngredients(rows[i]).map(({ name, displayQty, preparations }) => {
            const notes = preparations.map(p => preparations.length === 1 && p.displayQty === displayQty
                ? p.name : words(p.displayQty, p.name)).join('; ');
            return words(displayQty, name, notes && '(' + notes + ')');
        }),
    }));
}

export function recipePdfDetails(recipe: CooklangRecipe, state?: { scale: number; displayServings: number | null }) {
    const { rawMetadata, time } = recipe;
    const servings = state?.displayServings ?? recipe.servings;
    const yieldText = (state?.scale ?? 1) === 1 ? String(rawMetadata.get('yield') ?? '').trim() : '';
    const details = [servings != null && !/servings?/i.test(yieldText) ? 'Serves ' + servings : '', yieldText];
    const total = time ?? rawMetadata.get('total_time') ?? rawMetadata.get('time');
    if (typeof time === 'object' && time) {
        if (time.prep_time != null) details.push('Prep ' + formatDuration(time.prep_time));
        if (time.cook_time != null) details.push('Cook ' + formatDuration(time.cook_time));
    } else details.push(typeof total === 'number' ? formatDuration(total) : String(total ?? ''));
    return details.filter(value => value.trim());
}
