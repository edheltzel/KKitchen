import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { previewRecipe } from '../../lib/recipe-preview';
import { createRecipeStore, recipeSource, idFor, savedRecipeLink, RecipeRejected, type PhotoUpload } from '../../lib/recipe-store';
import { readRecipeEdit, recipeEditVersion } from '../../lib/recipe-edit';
import { ensureRecipe } from '../../lib/recipes-row';

export const prerender = false;

const photoOf = async (value: FormDataEntryValue | null): Promise<PhotoUpload | undefined> => {
  if (!(value instanceof File) || value.size === 0) return undefined;
  return { type: value.type, size: value.size, data: await value.arrayBuffer() };
};

const stepsText = (form: FormData): string =>
  form.getAll('step:').map((step) => String(step).trim().replace(/\s*\r?\n\s*/g, ' ')).join('\n');

export const GET: APIRoute = async ({ url }) => {
  if (url.searchParams.get('order') === 'recent') {
    const { results } = await env.DB.prepare('SELECT id FROM recipes ORDER BY created_at DESC, rowid DESC').all<{ id: string }>();
    return Response.json(results.map(row => row.id), { headers: { 'Cache-Control': 'private, no-store' } });
  }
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
    const quick = !editing && form.has('linkOnly');
    const source = form.has('source') ? recipeSource(text('source')) ?? '' : undefined;
    if (quick && !source) throw new RecipeRejected('Paste a recipe link.');
    const photo = await photoOf(form.get('photo'));
    const preview = quick && source ? await previewRecipe(source) : undefined;
    const name = preview?.title ?? text('name');
    const taken = editing ? new Set<string>() : await store.takenIds();
    const id = editing || text('id') || !name.trim() ? text('id') : idFor(name, taken);
    // Read the write token first so a save between this read and list() cannot be overwritten.
    const etag = (await bucket.head(`${id}.md`))?.etag;
    const catalog = await store.catalog();
    const existing = catalog.find(({ recipe }) => recipe.id === id)?.recipe;
    if (!existing && editing) throw new RecipeRejected('This recipe is no longer available to edit.');
    if (!editing && (taken.has(id) || etag !== undefined)) throw new RecipeRejected('A recipe already uses this ID. Please choose a different ID.');
    const structure = existing
      ? { previous: existing, ...await readRecipeEdit(existing, form) }
      : { addedBy: locals.person, ingredients: text('ingredients'), method: form.has('method') ? text('method') : stepsText(form) };
    const canImport = source && !photo && (!existing?.photo || (existing.importedPhoto && source !== existing.source));
    const cover = canImport ? (preview ?? await previewRecipe(source)).photo : undefined;
    const recipe = await store.save({
      ...structure, id, name, titleGenerated: preview?.generated, source, draft, photo: photo ?? cover, importedPhoto: !!cover,
      serves: form.has('serves') ? Number(text('serves')) : undefined,
      minutes: Number(text('minutes')) || 0, meal: quick ? 'unspecified' : text('meal'),
    }, etag);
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
