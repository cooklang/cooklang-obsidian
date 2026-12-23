import { isRecipeFile } from './recipeFiles';

/** Read the current buffer, not the metadata cache (which can lag behind edits). */
export function isRecipeSource(path: string, source: string, parseYaml: (yaml: string) => unknown): boolean {
    if (isRecipeFile(path)) return true;
    if (!path.endsWith('.md')) return false;
    const opening = /^(?:\uFEFF)?---[ \t]*\r?\n/.exec(source);
    if (!opening) return false;
    const rest = source.slice(opening[0].length);
    const closing = /^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/m.exec(rest);
    if (!closing) return false;
    try {
        return isRecipeFile(path, parseYaml(rest.slice(0, closing.index)));
    } catch {
        return false;
    }
}

export interface RecipeFileCache {
    frontmatter?: unknown;
}

/**
 * Decide whether a file has to be opened as a Cooklang recipe.
 * A live Markdown buffer is authoritative once loaded; otherwise fall back to
 * the metadata cache so a newly created view does not get marked as non-recipe
 * before its text arrives.
 */
export function recognizeRecipeFile(
    path: string,
    liveSource: string | undefined,
    parseYaml: (yaml: string) => unknown,
    cache: RecipeFileCache | null | undefined,
): boolean | undefined {
    if (isRecipeFile(path)) return true;
    if (liveSource) return isRecipeSource(path, liveSource, parseYaml);
    return cache ? isRecipeFile(path, cache.frontmatter) : undefined;
}
