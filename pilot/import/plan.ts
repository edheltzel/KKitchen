// Plans a runtime import. It never writes. A saved Markdown file wins by parsed recipe id, not by filename.
import { recipeFromFile } from '../../src/lib/recipe-file.ts';
import { PHOTO_KEY, PHOTO_TYPES } from '../../src/lib/recipe-store.ts';
import type { ExampleRecipe } from '../../src/data/examples.ts';

const MEALS = ['breakfast', 'lunch', 'dinner', 'snack', 'unspecified'];
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class ImportRejected extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImportRejected';
  }
}

export interface ListingObject {
  key: string;
  text?: string;
  contentType?: string;
}

export interface ListingPage {
  /** Cursor from the previous page. Absent on the first page. */
  after?: string;
  cursor?: string;
  truncated: boolean;
  objects: ListingObject[];
}

export interface SnapshotImage {
  key: string;
  contentType: string;
  bytes: Uint8Array;
  checksum: string;
}

export interface Snapshot {
  bundled: { name: string; text: string }[];
  pages: ListingPage[];
  images: SnapshotImage[];
}

export interface PhotoInventory {
  key: string | null;
  contentType: string | null;
  checksum: string | null;
  /** False when the recipe names a photo that was not supplied. Missing is not migrated. */
  migrated: boolean;
}

export interface PlannedRecipe {
  kitchenId: string;
  source: 'bundled' | 'saved';
  sourceName: string;
  rawMarkdown: string;
  sourceHash: string;
  recipe: ExampleRecipe;
  title: string;
  notes: string;
  approved: boolean;
  /** Stable pilot slug. Never the kitchen id, and never an EmDash entry id. */
  slug: string;
  photo: PhotoInventory;
}

export interface ImportPlan {
  recipes: PlannedRecipe[];
  images: SnapshotImage[];
}

export interface StoredMapping {
  kitchenId: string;
  entryId: string;
  sourceHash: string;
}

const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text);

const arrayBuffer = (bytes: Uint8Array): ArrayBuffer => {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
};

export const sha256 = async (bytes: Uint8Array): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', arrayBuffer(bytes));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
};

function reject(message: string): never {
  throw new ImportRejected(message);
}

const parseOne = (name: string, text: string): ExampleRecipe => {
  let recipe: ExampleRecipe;
  try {
    recipe = recipeFromFile(text);
  } catch (error) {
    throw new ImportRejected(`${name}: ${error instanceof Error ? error.message : 'unreadable recipe'}`);
  }
  if (!recipe.id || !ID.test(recipe.id)) reject(`${name}: missing or invalid recipe id`);
  if (!recipe.name?.trim()) reject(`${name}: missing name`);
  if (!MEALS.includes(recipe.meal)) reject(`${recipe.id}: invalid meal`);
  if (typeof recipe.approved !== 'boolean') reject(`${recipe.id}: approved must be true or false`);
  if (!Array.isArray(recipe.groups) || !Array.isArray(recipe.steps)) reject(`${recipe.id}: invalid groups or steps`);
  const ids: string[] = [];
  for (const group of recipe.groups) {
    if (!Array.isArray(group.items)) reject(`${recipe.id}: invalid ingredient group`);
    for (const item of group.items) {
      if (!item?.id || !item.text) reject(`${recipe.id}: invalid ingredient`);
      ids.push(item.id);
    }
  }
  if (new Set(ids).size !== ids.length) reject(`${recipe.id}: duplicate ingredient id`);
  for (const [index, step] of recipe.steps.entries()) {
    if (!step?.text) reject(`${recipe.id}: empty step ${index + 1}`);
    if (!step.uses) continue;
    if (new Set(step.uses).size !== step.uses.length) reject(`${recipe.id}: repeated step link`);
    for (const id of step.uses) {
      if (!ids.includes(id)) reject(`${recipe.id}: step link ${id} is not an ingredient`);
    }
  }
  if (recipe.photo !== undefined && !PHOTO_KEY.test(recipe.photo)) reject(`${recipe.id}: rejected photo key`);
  return recipe;
};

const byId = (label: string, files: { name: string; text: string }[]): Map<string, { name: string; text: string; recipe: ExampleRecipe }> => {
  const found = new Map<string, { name: string; text: string; recipe: ExampleRecipe }>();
  for (const file of files) {
    const recipe = parseOne(file.name, file.text);
    if (found.has(recipe.id)) reject(`${label}: duplicate recipe id ${recipe.id}`);
    found.set(recipe.id, { name: file.name, text: file.text, recipe });
  }
  return found;
};

const readPages = (pages: ListingPage[]): ListingObject[] => {
  if (pages.length === 0) reject('the listing has no pages');
  const objects: ListingObject[] = [];
  for (const [index, page] of pages.entries()) {
    const previous = pages[index - 1];
    if (!previous && page.after) reject('the first listing page must not continue a cursor');
    if (previous && !previous.truncated) reject('a listing page follows a completed page');
    if (previous && page.after !== previous.cursor) reject('a listing page does not follow the previous cursor');
    if (page.truncated && !page.cursor) reject('a truncated listing page has no cursor');
    if (page.truncated && index === pages.length - 1) reject('the listing is truncated and has no next page');
    objects.push(...page.objects);
  }
  return objects;
};

const checkImages = async (images: SnapshotImage[], listed: Set<string>): Promise<void> => {
  const seen = new Set<string>();
  for (const image of images) {
    if (seen.has(image.key)) reject(`duplicate supplied image ${image.key}`);
    seen.add(image.key);
    if (!PHOTO_KEY.test(image.key)) reject(`rejected photo key ${image.key}`);
    if (!listed.has(image.key)) reject(`supplied image ${image.key} is not in the listing`);
    if (!PHOTO_TYPES[image.contentType]) reject(`rejected photo type ${image.contentType}`);
    if ((await sha256(image.bytes)) !== image.checksum) reject(`checksum mismatch for ${image.key}`);
  }
};

export const planSnapshot = async (snapshot: Snapshot): Promise<ImportPlan> => {
  const bundled = byId('bundled', snapshot.bundled);
  const savedFiles: { name: string; text: string }[] = [];
  const listed = new Set<string>();
  for (const object of readPages(snapshot.pages)) {
    listed.add(object.key);
    if (!object.key.endsWith('.md')) continue;
    if (object.text === undefined) reject(`${object.key}: unreadable saved recipe`);
    savedFiles.push({ name: object.key, text: object.text });
  }
  const saved = byId('saved', savedFiles);
  await checkImages(snapshot.images, listed);
  const imagesByKey = new Map(snapshot.images.map((image) => [image.key, image]));
  const ids = [...bundled.keys(), ...saved.keys()];
  const recipes: PlannedRecipe[] = [];
  for (const id of ids) {
    if (recipes.some((recipe) => recipe.kitchenId === id)) continue;
    const winner = saved.get(id) ?? bundled.get(id);
    if (!winner) reject(`${id}: missing winning copy`);
    const chosen = winner;
    const photoKey = chosen.recipe.photo ?? null;
    const supplied = photoKey ? imagesByKey.get(photoKey) : undefined;
    const photo: PhotoInventory = supplied
      ? { key: photoKey, contentType: supplied.contentType, checksum: supplied.checksum, migrated: true }
      : { key: photoKey, contentType: null, checksum: null, migrated: false };
    const sourceHash = await sha256(bytesOf(`${chosen.text}\n${photo.key ?? '-'}\n${photo.checksum ?? 'missing'}`));
    recipes.push({
      kitchenId: id,
      source: saved.has(id) ? 'saved' : 'bundled',
      sourceName: chosen.name,
      rawMarkdown: chosen.text,
      sourceHash,
      recipe: chosen.recipe,
      title: chosen.recipe.name,
      notes: (chosen.recipe.notes ?? []).join('\n'),
      approved: chosen.recipe.approved,
      slug: `p${sourceHash.slice(0, 16)}`,
      photo,
    });
  }
  return { recipes, images: snapshot.images };
};

export interface ContentWriter {
  list(): Promise<StoredMapping[]>;
  create(recipe: PlannedRecipe): Promise<{ id: string }>;
  publish(id: string): Promise<void>;
  putPhoto(image: SnapshotImage): Promise<void>;
}

export interface AppliedImport {
  created: { kitchenId: string; entryId: string }[];
  skipped: string[];
}

// Writes only after the snapshot and the stored mapping both check out.
// An unchanged mapping is left alone, including a draft an editor saved.
export const applyImport = async (snapshot: Snapshot, writer: ContentWriter): Promise<AppliedImport> => {
  const plan = await planSnapshot(snapshot);
  const stored = await writer.list();
  const byKitchen = new Map<string, StoredMapping>();
  for (const mapping of stored) {
    if (byKitchen.has(mapping.kitchenId)) reject(`duplicate mapping for ${mapping.kitchenId}`);
    if (mapping.entryId === mapping.kitchenId) reject(`mapping uses the kitchen id as the EmDash id for ${mapping.kitchenId}`);
    byKitchen.set(mapping.kitchenId, mapping);
  }
  for (const recipe of plan.recipes) {
    const current = byKitchen.get(recipe.kitchenId);
    if (current && current.sourceHash !== recipe.sourceHash) {
      reject(`changed source for ${recipe.kitchenId}`);
    }
  }
  for (const image of plan.images) await writer.putPhoto(image);
  const created: { kitchenId: string; entryId: string }[] = [];
  const skipped: string[] = [];
  for (const recipe of plan.recipes) {
    const current = byKitchen.get(recipe.kitchenId);
    if (current) {
      skipped.push(recipe.kitchenId);
      continue;
    }
    const entry = await writer.create(recipe);
    if (!entry.id || entry.id === recipe.kitchenId) reject(`${recipe.kitchenId}: EmDash id must be its own id`);
    if (recipe.approved) await writer.publish(entry.id);
    created.push({ kitchenId: recipe.kitchenId, entryId: entry.id });
  }
  return { created, skipped };
};
