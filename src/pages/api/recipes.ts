import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { createRecipeStore, idFor, savedRecipeLink, RecipeRejected, type PhotoUpload } from '../../lib/recipe-store';
import { readRecipeEdit, recipeEditVersion } from '../../lib/recipe-edit';
import { ensureRecipe } from '../../lib/recipes-row';

export const prerender = false;

const photoOf = async (value: FormDataEntryValue | null): Promise<PhotoUpload | undefined> => {
  if (!(value instanceof File) || value.size === 0) return undefined;
  return { type: value.type, size: value.size, data: await value.arrayBuffer() };
};

const stepsText = (form: FormData): string =>
  form.getAll('step:').map((step) => String(step).trim().replace(/\s*\r?\n\s*/g, ' ')).join('\n');

export const GET: APIRoute = async ({ locals }) => {
  const bucket = env.RECIPES;
  if (!bucket) return Response.json([]);
  const recipes = (await createRecipeStore(bucket).list()).filter((recipe) => recipe.approved === true);
  return Response.json(recipes.map((recipe) => ({ id: recipe.id, name: recipe.name, meal: recipe.meal, minutes: recipe.minutes, ingredients: recipe.ingredients, photo: recipe.photo })));
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.person) return new Response("Sign in to add a recipe.", { status: 401 });
  const bucket = env.RECIPES;
  if (!bucket) return new Response('Recipes are unavailable.', { status: 503 });
  try {
    const form = await request.formData();
    const text = (name: string) => String(form.get(name) ?? '');
    const editing = form.has('version');
    const draft = form.has('draft');
    const store = createRecipeStore(bucket);
    const taken = editing ? new Set<string>() : await store.takenIds();
    const id = editing || text('id') || !text('name').trim() ? text('id') : idFor(text('name'), taken);
    // Read the write token first so a save between this read and list() cannot be overwritten.
    const etag = (await bucket.head(`${id}.md`))?.etag;
    const catalog = await store.catalog();
    const existing = catalog.find(({ recipe }) => recipe.id === id)?.recipe;
    if (!existing && editing) throw new RecipeRejected('This recipe is no longer available to edit.');
    if (!editing && (taken.has(id) || etag !== undefined)) throw new RecipeRejected('A recipe already uses this ID. Please choose a different ID.');
    const input = { id, name: text('name'), minutes: Number(text('minutes')) || 0, meal: text('meal'), photo: await photoOf(form.get('photo')), draft };
    const recipe = await store.save(existing
      ? { ...input, previous: existing, ...await readRecipeEdit(existing, form) }
      : { ...input, ingredients: text('ingredients'), method: form.has('method') ? text('method') : stepsText(form) }, etag);
      await ensureRecipe(env.DB, recipe.id);
    const location = draft ? '/recipe/new/#drafts' : savedRecipeLink(catalog, recipe.id);
    return new Response(null, { status: 303, headers: { location } });
  } catch (error) {
    if (error instanceof RecipeRejected) return new Response(error.message, { status: 422 });
    throw error;
  }
};

export const DELETE: APIRoute = async ({ url, locals }) => {
  if (!locals.person) return new Response('Sign in to delete a recipe.', { status: 401 });
  const bucket = env.RECIPES;
  if (!bucket) return new Response('Recipes are unavailable.', { status: 503 });
  try {
    const store = createRecipeStore(bucket);
    const id = url.searchParams.get('id') ?? '';
    const version = url.searchParams.get('version');
    const etag = (await bucket.head(`${id}.md`))?.etag ?? null;
    const current = (await store.list()).find((recipe) => recipe.id === id);
    if (current && version !== null && version !== await recipeEditVersion(current)) {
      throw new RecipeRejected('This recipe changed since you opened it. Reopen the editor and try again.');
    }
    await store.remove(id, etag);
    return new Response(null, { status: 204 });
  } catch (error) {
    if (error instanceof RecipeRejected) return new Response(error.message, { status: 422 });
    throw error;
  }
};
