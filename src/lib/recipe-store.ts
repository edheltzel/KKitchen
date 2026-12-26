// Recipes live in the RECIPES bucket, one markdown file per id. The three files in src/content/recipes are the
// starting set; a save from the form writes here, so the other person sees it on the next request.
import { stringify } from 'yaml';
import { recipeFromFile } from './recipe-file.ts';
import { generatedTitle } from './gluten-free.ts';
import type { ExampleRecipe } from '../data/examples.ts';

type RecipeStructure = Pick<ExampleRecipe, 'groups' | 'steps'>;

export type RecipeInput = {
  id: string;
  name: string;
  minutes: number;
  serves?: number;
  meal: string;
  source?: string;
  photo?: PhotoUpload;
  importedPhoto?: boolean;
  draft?: boolean;
  titleGenerated?: boolean;
} & ({ ingredients: string; method: string; addedBy?: ExampleRecipe['addedBy']; previous?: never } | (RecipeStructure & { previous: ExampleRecipe }));

export interface PhotoUpload {
  type: string;
  size: number;
  data: ArrayBuffer;
}

export const PHOTO_TYPES: Readonly<Record<string, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
};
export const PHOTO_MAX_BYTES = 10 * 1024 * 1024;
export const PHOTO_KEY = /^photos\/[a-z0-9]+(?:-[a-z0-9]+)*\.(?:jpg|png|webp|avif|gif)$/;

export const checkPhoto = (photo: PhotoUpload): string => {
  const ext = PHOTO_TYPES[photo.type];
  if (!ext) throw new RecipeRejected('A photo needs to be a JPEG, PNG, WebP, AVIF or GIF.');
  if (photo.size > PHOTO_MAX_BYTES) throw new RecipeRejected('A photo can be at most 10 MB.');
  return ext;
};

const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const idFor = (name: string, taken: ReadonlySet<string>): string => {
  const base = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '') || 'recipe';
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
};

export class RecipeRejected extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RecipeRejected';
  }
}

const lines = (text: string): string[] => text.split('\n').map((line) => line.trim()).filter(Boolean);

const newStructure = (ingredients: string, method: string): RecipeStructure => ({
  groups: [{ items: lines(ingredients).map((text, i) => ({ id: `i${i + 1}`, text })) }],
  steps: lines(method).map((text) => ({ text })),
});

export function recipeSource(value?: string) {
  const source = value?.trim() || undefined;
  if (source && (!/^https?:\/\//i.test(source) || !URL.canParse(source))) {
    throw new RecipeRejected('Enter a recipe link starting with https:// or http://.');
  }
  return source;
}

export const checkRecipe = (input: RecipeInput): ExampleRecipe => {
  if (!input.name.trim()) throw new RecipeRejected('A recipe needs a name.');
  if (!ID.test(input.id)) throw new RecipeRejected('A recipe needs an id of lowercase letters, numbers and dashes.');
  if (input.meal !== 'unspecified' && !MEALS.includes(input.meal)) throw new RecipeRejected('A recipe needs a meal: breakfast, lunch, dinner or snack.');
  if (!Number.isFinite(input.minutes) || input.minutes < 0) throw new RecipeRejected('Total minutes must be zero or more.');
  if (input.serves !== undefined && (!Number.isInteger(input.serves) || input.serves < 0 || input.serves > 1000)) {
    throw new RecipeRejected('Enter a whole number of servings from 1 to 1000, or leave it blank.');
  }
  const previous = input.previous;
  const source = recipeSource(input.source ?? previous?.source);
  const prep = Math.min(previous?.prep ?? 0, input.minutes);
  const { groups, steps } = input.previous ? input : newStructure(input.ingredients, input.method);
  const ingredients = groups.flatMap((group) => group.items.map((item) => item.text));
  const linked = source && !ingredients.length && !steps.length;
  if (!input.draft && previous?.source && !source && !ingredients.length && !steps.length) {
    throw new RecipeRejected('Keep the link or add ingredients and steps before removing it.');
  }
  if (!input.draft && !linked && ingredients.length === 0) throw new RecipeRejected('A recipe needs at least one ingredient.');
  if (!input.draft && !linked && steps.length === 0) throw new RecipeRejected('A recipe needs at least one step.');
  return {
    ...(input.previous ?? (input.addedBy && { addedBy: input.addedBy })),
    id: input.id,
    name: input.name.trim(),
    titleGenerated: input.titleGenerated ?? (previous ? (previous.name === input.name.trim() ? (typeof previous.titleGenerated === 'boolean' ? previous.titleGenerated : generatedTitle(previous) || undefined) : false) : false),
    source,
    minutes: input.minutes,
    meal: input.meal as ExampleRecipe['meal'],
    ingredients,
    prep,
    cook: input.minutes - prep,
    serves: input.serves ?? previous?.serves ?? 0,
    groups,
    steps,
    tags: previous?.tags ?? [],
    approved: !input.draft,
  };
};

const fileFor = (recipe: ExampleRecipe): string => {
  const front = { ...recipe, steps: recipe.steps.map((step) => (step.uses ? { uses: [...step.uses] } : {})) };
  const body = recipe.steps.map((step, i) => `${i + 1}. ${step.text}`).join('\n\n');
  return `---\n${stringify(front)}---\n\n${body}\n`;
};

export interface RecipeBucket {
  get(key: string): Promise<{ text(): Promise<string> } | null>;
  head(key: string): Promise<{ etag: string } | null>;
  put(key: string, value: string | ArrayBuffer, options?: { httpMetadata?: { contentType: string }; onlyIf?: { etagMatches?: string; etagDoesNotMatch?: string } }): Promise<unknown>;
  delete(key: string): Promise<void>;
  list(options?: { cursor?: string }): Promise<{ objects: { key: string; size?: number }[]; truncated?: boolean; cursor?: string }>;
}

const REMOVED = 'deleted/';
const TOMBSTONE = '';

const bucketObjects = async (bucket: RecipeBucket): Promise<{ key: string; size?: number }[]> => {
  const objects: { key: string; size?: number }[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list(cursor ? { cursor } : undefined);
    objects.push(...page.objects);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return objects;
};

const bucketKeys = async (bucket: RecipeBucket): Promise<string[]> => (await bucketObjects(bucket)).map(({ key }) => key);

// The bundled files, for a bucket that has never been written to. Tests and dev read them from disk; the build bundles them.
const seed = async (): Promise<ExampleRecipe[]> => {
  try {
    const { recipeFiles } = await import('./recipe-files.ts');
    const values = Object.values(recipeFiles);
    if (values.length > 0) return values.map(recipeFromFile);
  } catch {
    // import.meta.glob only exists inside the build.
  }
  const { recipesFromFiles } = await import('./recipes.ts');
  return [...(await recipesFromFiles())];
};

export const listRecipeCatalog = async (bucket: RecipeBucket, { skipUnreadable = false } = {}) => {
  const objects = await bucketObjects(bucket);
  const removed = new Set(objects.filter(({ key }) => key.startsWith(REMOVED)).map(({ key }) => key.slice(REMOVED.length)));
  const catalog = new Map((await seed()).filter((recipe) => !removed.has(recipe.id)).map((recipe) => [recipe.id, { recipe, saved: false }]));
  for (const { key, size } of objects.filter(({ key }) => key.endsWith('.md'))) {
    if (size === 0) {
      catalog.delete(key.slice(0, -'.md'.length));
      continue;
    }
    const file = await bucket.get(key);
    if (!file) continue;
    const text = await file.text();
    if (text === TOMBSTONE) {
      catalog.delete(key.slice(0, -'.md'.length));
      continue;
    }
    try {
      const recipe = recipeFromFile(text);
      catalog.set(recipe.id, { recipe, saved: true });
    } catch (error) {
      if (!skipUnreadable) throw error;
      console.warn('Ignoring unreadable saved recipe:', key);
    }
  }
  return [...catalog.values()];
};

// A bundled recipe keeps its old address after a save. A recipe that exists only in the bucket needs the saved address.
// The catalog is the one the caller already read, so answering the link never lists the bucket again.
export const savedRecipeLink = (catalog: readonly { recipe: { id: string }; saved: boolean }[], id: string): string =>
  catalog.some(({ recipe, saved }) => recipe.id === id && !saved) ? `/recipe/${id}/` : `/recipe/saved/${id}/`;

export const createRecipeStore = (bucket: RecipeBucket) => ({
  catalog: () => listRecipeCatalog(bucket),
  async takenIds(): Promise<Set<string>> {
    const live = (await listRecipeCatalog(bucket)).map(({ recipe }) => recipe.id);
    const keys = await bucketKeys(bucket);
    const removed = keys.filter((key) => key.startsWith(REMOVED)).map((key) => key.slice(REMOVED.length));
    const files = keys.filter((key) => key.endsWith('.md')).map((key) => key.slice(0, -'.md'.length));
    return new Set([...live, ...removed, ...files]);
  },
  async list(): Promise<ExampleRecipe[]> {
    return (await listRecipeCatalog(bucket)).map(({ recipe }) => recipe);
  },
  async save(input: RecipeInput, etag?: string): Promise<ExampleRecipe> {
    const checked = checkRecipe(input);
    if (checked.importedPhoto && checked.source !== input.previous?.source) {
      delete checked.photo;
      delete checked.importedPhoto;
    }
    const photo = input.photo;
    const photoKey = photo && `photos/${checked.id}-${crypto.randomUUID()}.${checkPhoto(photo)}`;
    if (photo && photoKey) await bucket.put(photoKey, photo.data, { httpMetadata: { contentType: photo.type } });
    const recipe = photoKey ? { ...checked, photo: photoKey, importedPhoto: input.importedPhoto } : checked;
    const onlyIf = etag === undefined ? { etagDoesNotMatch: '*' } : { etagMatches: etag };
    const written = await bucket.put(`${recipe.id}.md`, fileFor(recipe), { onlyIf });
    if (written === null) {
      if (photoKey) await bucket.delete(photoKey);
      throw new RecipeRejected(input.previous
        ? 'This recipe changed since you opened it. Reopen the editor and try again.'
        : 'A recipe already uses this ID. Please choose a different ID.');
    }
    return recipe;
  },
  async remove(id: string, etag?: string | null): Promise<void> {
    const held = etag === undefined ? (await bucket.head(`${id}.md`))?.etag ?? null : etag;
    const entry = (await listRecipeCatalog(bucket)).find(({ recipe }) => recipe.id === id);
    if (!entry) throw new RecipeRejected('This recipe is already gone.');
    const onlyIf = held === null ? { etagDoesNotMatch: '*' } : { etagMatches: held };
    if ((await bucket.put(`${id}.md`, TOMBSTONE, { onlyIf })) === null) {
      throw new RecipeRejected('This recipe changed since you opened it. Reopen the editor and try again.');
    }
    if (!entry.saved) return;
    const photo = entry.recipe.photo;
    if (photo?.startsWith(`photos/${id}-`) && PHOTO_KEY.test(photo)) await bucket.delete(photo);
  },
});
