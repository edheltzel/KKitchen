import type { ExampleRecipe } from '../data/examples.ts';
import { RecipeRejected } from './recipe-store.ts';

// Step positions identify rows only within the version the editor opened.
export const recipeEditVersion = async (recipe: ExampleRecipe): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(recipe)));
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
};

export const editGroups = (recipe: ExampleRecipe): ExampleRecipe['groups'] => (recipe.groups.length ? recipe.groups : [{ items: [] }]);

function readRows<T extends { text: string }>(
  form: FormData, prefix: string, remaining: Map<string, T>, toRow: (text: string, old?: T) => T,
): T[] {
  const rows: T[] = [];
  for (const [field, value] of form) {
    if (!field.startsWith(prefix)) continue;
    const key = field.slice(prefix.length);
    const old = remaining.get(key);
    if (typeof value !== 'string' || (key && !remaining.delete(key))) {
      throw new RecipeRejected('The edit contains an unexpected ingredient or step. Reopen the editor and try again.');
    }
    const text = old && value.replace(/\r\n/g, '\n') === old.text ? old.text : value.trim().replace(/\s*\r?\n\s*/g, ' ');
    if (text) rows.push(toRow(text, old));
  }
  if (remaining.size) throw new RecipeRejected('The edit is missing an ingredient or step. Reopen the editor and try again.');
  return rows;
}

export async function readRecipeEdit(recipe: ExampleRecipe, form: FormData): Promise<Pick<ExampleRecipe, 'groups' | 'steps'>> {
  if (form.get('version') !== await recipeEditVersion(recipe)) {
    throw new RecipeRejected('This recipe changed since you opened it. Reopen the editor and try again.');
  }
  const groups = editGroups(recipe).map((group, index) => ({
    ...group,
    items: readRows(form, `ingredient-${index}:`, new Map(group.items.map((item) => [item.id, item])), (text, old) => ({
      // Deleted ingredients can still have saved checks, so never reuse their IDs.
      id: old?.id ?? `i-${crypto.randomUUID()}`,
      text,
    })),
  })).filter((group) => group.items.length);
  const retained = new Set(groups.flatMap((group) => group.items.map((item) => item.id)));
  const steps = readRows(form, 'step:', new Map(recipe.steps.map((step, index) => [String(index), step])), (text, old) => {
    const uses = old?.uses?.filter((id) => retained.has(id));
    return uses?.length ? { text, uses } : { text };
  });
  return { groups, steps };
}
