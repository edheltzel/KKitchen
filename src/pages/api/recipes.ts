import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { createRecipeStore, RecipeRejected, type PhotoUpload } from '../../lib/recipe-store';
import { readRecipeEdit } from '../../lib/recipe-edit';
import { ensureRecipe } from '../../lib/recipes-row';

export const prerender = false;

const photoOf = async (value: FormDataEntryValue | null): Promise<PhotoUpload | undefined> => {
  if (!(value instanceof File) || value.size === 0) return undefined;
  return { type: value.type, size: value.size, data: await value.arrayBuffer() };
};

export const GET: APIRoute = async ({ locals }) => {
  const bucket = env.RECIPES;
  if (!bucket) return Response.json([]);
  const recipes = await createRecipeStore(bucket).list();
  return Response.json(recipes.map((recipe) => ({ id: recipe.id, name: recipe.name, meal: recipe.meal, minutes: recipe.minutes, ingredients: recipe.ingredients, photo: recipe.photo })));
};

export const POST: APIRoute = async ({ request, locals }) => {
  const bucket = env.RECIPES;
  if (!bucket) return new Response('Recipes are unavailable.', { status: 503 });
  try {
    const form = await request.formData();
    const text = (name: string) => String(form.get(name) ?? '');
    const id = text('id');
    const store = createRecipeStore(bucket);
    // Read the write token first so a save between this read and list() cannot be overwritten.
    const etag = (await bucket.head(`${id}.md`))?.etag;
    const existing = (await store.list()).find((recipe) => recipe.id === id);
    const editing = form.has('version');
    if (!existing && editing) throw new RecipeRejected('This recipe is no longer available to edit.');
    if (existing && !editing) throw new RecipeRejected('A recipe already uses this ID. Please choose a different ID.');
    const input = { id, name: text('name'), minutes: Number(text('minutes')) || 0, meal: text('meal'), photo: await photoOf(form.get('photo')) };
    const recipe = await store.save(existing
      ? { ...input, previous: existing, ...await readRecipeEdit(existing, form) }
      : { ...input, ingredients: text('ingredients'), method: text('method') }, etag);
      await ensureRecipe(env.DB, recipe.id);
    const known = (await createRecipeStore(bucket).list()).some((item) => item.id === recipe.id && item === existing);
    const location = known ? `/recipe/${recipe.id}/` : `/recipe/saved/${recipe.id}/`;
    return new Response(null, { status: 303, headers: { location } });
  } catch (error) {
    if (error instanceof RecipeRejected) return new Response(error.message, { status: 422 });
    throw error;
  }
};
