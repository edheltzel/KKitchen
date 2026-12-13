import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { previewRecipe } from '../src/lib/recipe-preview.ts';
import { createRecipeStore, savedRecipeLink } from '../src/lib/recipe-store.ts';
import { readRecipeEdit, recipeEditVersion } from '../src/lib/recipe-edit.ts';

// A bucket in memory, standing in for the RECIPES bucket the endpoint writes to.
const memoryBucket = () => {
  const objects = new Map();
  const etagOf = (value) => createHash('md5').update(typeof value === 'string' ? value : Buffer.from(value)).digest('hex');
  return {
    objects,
    async get(key) {
      const value = objects.get(key);
      return value === undefined ? null : { text: async () => value };
    },
    async head(key) {
      return objects.has(key) ? { etag: etagOf(objects.get(key)) } : null;
    },
    async put(key, value, options) {
      const match = options?.onlyIf?.etagMatches;
      const absent = options?.onlyIf?.etagDoesNotMatch === '*';
      const current = objects.get(key);
      if ((absent && current !== undefined) || (match && (current === undefined || match !== etagOf(current)))) return null;
      objects.set(key, value);
    },
    async delete(key) {
      objects.delete(key);
    },
    async list() {
      return { objects: [...objects.keys()].map((key) => ({ key })) };
    },
  };
};

const soup = {
  id: 'tomato-soup',
  name: 'Tomato soup',
  minutes: 30,
  meal: 'lunch',
  ingredients: '4 tomatoes\n1 onion',
  method: 'Chop the onion.\nSimmer everything.',
};

test('a name and link are enough for a draft; publishing can replace the link and editing can clear it', async () => {
  const bucket = memoryBucket();
  const store = createRecipeStore(bucket);
  const source = 'https://www.instagram.com/reel/abc/?igsh=ABC&x=1';
  const read = async () => (await store.list()).find(({ id }) => id === soup.id);
  await store.save({ ...soup, draft: true, source: ' ' + source + ' ', ingredients: '', method: '' });
  const draft = await read();
  assert.equal(draft.source, source);
  assert.equal(draft.approved, false);
  const form = await editForm(draft);
  form.append('ingredient-0:', 'Tomatoes');
  form.append('step:', 'Simmer.');
  const video = 'https://vm.tiktok.com/ABC/';
  const edit = { id: soup.id, name: soup.name, minutes: 30, meal: soup.meal };
  const etag = async () => (await bucket.head(soup.id + '.md')).etag;
  await store.save({ ...edit, previous: draft, ...await readRecipeEdit(draft, form), source: video }, await etag());
  const published = await read();
  assert.equal(published.source, video);
  assert.equal(published.approved, true);
  await store.save({ ...edit, previous: published, ...await readRecipeEdit(published, await editForm(published)), source: '' }, await etag());
  assert.equal((await read()).source, undefined);
});

test('invalid recipe links never reach storage', async () => {
  const bucket = memoryBucket();
  const store = createRecipeStore(bucket);
  for (const source of ['javascript:alert(1)', 'not a URL', 'https://', 'data:text/html,hello']) {
    await assert.rejects(store.save({ ...soup, source }), /link/i);
  }
  assert.equal(bucket.objects.size, 0);
});

test('saving a new recipe makes it available to read back', async () => {
  const bucket = memoryBucket();
  const store = createRecipeStore(bucket);
  const saved = await store.save(soup);
  const read = (await store.list()).find((recipe) => recipe.id === saved.id);
  assert.ok(read);
  assert.equal(read.name, 'Tomato soup');
  assert.deepEqual(read.ingredients, ['4 tomatoes', '1 onion']);
  assert.deepEqual(read.steps.map((step) => step.text), ['Chop the onion.', 'Simmer everything.']);
  assert.equal(read.approved, true);
});

const icon = await readFile(new URL('../public/apple-touch-icon.png', import.meta.url));
const photo = { type: 'image/png', size: icon.byteLength, data: Uint8Array.from(icon).buffer };

test('pasting a shared link publishes a real card with a local copy of the preview', async () => {
  const source = 'https://vm.tiktok.com/short/';
  const calls = [];
  const preview = await previewRecipe(source, async (url, options) => {
    assert.equal(options.redirect, 'manual');
    calls.push(String(url));
    if (calls.length === 1) return Response.redirect('https://www.tiktok.com/@cook/video/123');
    if (calls.length === 2) return new Response('<meta property="og:title" content="Rice &amp; beans"><meta property="og:image" content="/cover.png?a=b&amp;c=d">', { headers: { 'content-type': 'text/html' } });
    return new Response(icon, { headers: { 'content-type': 'image/png' } });
  });
  assert.equal(calls[2], 'https://www.tiktok.com/cover.png?a=b&c=d');
  const bucket = memoryBucket();
  const store = createRecipeStore(bucket);
  const saved = await store.save({ id: 'rice', name: preview.title, source, photo: preview.photo, ingredients: '', method: '', meal: 'unspecified', minutes: 0 });
  const recipe = (await store.list()).find((item) => item.id === saved.id);
  assert.equal(recipe.approved, true);
  assert.equal(recipe.name, 'Rice & beans');
  assert.equal(recipe.source, source);
  assert.deepEqual(bucket.objects.get(recipe.photo), photo.data);
  assert.equal(recipe.steps.length, 0);
});

test('TikTok cover and caption are read from public page data when Open Graph is missing', async () => {
  const itemStruct = { desc: 'Roast potatoes', video: { cover: 'https://images.example.org/cover.png' } };
  const data = JSON.stringify({ __DEFAULT_SCOPE__: { 'webapp.video-detail': { itemInfo: { itemStruct } } } });
  const preview = await previewRecipe('https://www.tiktok.com/@kitchen/video/123', async (url) =>
    url.hostname === 'images.example.org' ? new Response(icon, { headers: { 'content-type': 'image/png' } }) :
      new Response(`<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${data}</script>`, { headers: { 'content-type': 'text/html' } }));
  assert.equal(preview.title, 'Roast potatoes');
  assert.deepEqual(preview.photo, photo);
});

test('a truncated video payload and a stale image do not mask a working alternative', async () => {
  const html = '<title>Pasta</title><meta property="og:image:secure_url" content="/expired"><meta name="twitter:image" content="/pasta"><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">{';
  const preview = await previewRecipe('https://www.tiktok.com/@cook/video/123', async (url) => {
    if (url.pathname === '/expired') return new Response(null, { status: 404 });
    if (url.pathname === '/pasta') return new Response(icon, { headers: { 'content-type': 'image/png' } });
    return new Response(html, { headers: { 'content-type': 'text/html' } });
  });
  assert.equal(preview.title, 'Pasta');
  assert.deepEqual(preview.photo, photo);
});

test('unavailable covers and private redirects fall back without losing the link', async () => {
  const source = 'https://www.instagram.com/reel/abc/';
  for (const response of [new Response(null, { status: 403 }), Response.redirect('https://127.0.0.1/'),
    new Response('<meta property="og:image" content="http://localhost/a">', { headers: { 'content-type': 'text/html' } })]) {
    let calls = 0;
    const preview = await previewRecipe(source, async () => { calls++; return response; });
    assert.equal(calls, 1);
    assert.match(preview.title, /Instagram/);
    assert.equal(preview.photo, undefined);
  }
});

test('a recipe saved with a photo stores the photo under photos/ and the list still reads only recipes', async () => {
  const bucket = memoryBucket();
  const store = createRecipeStore(bucket);
  const saved = await store.save({ ...soup, photo });
  assert.match(saved.photo, /^photos\/tomato-soup-[a-f0-9-]+\.png$/);
  assert.deepEqual(bucket.objects.get(saved.photo), photo.data);
  const read = (await store.list()).find((recipe) => recipe.id === 'tomato-soup');
  assert.equal(read.photo, saved.photo);
});

test('an edit without a new photo keeps the old one', async () => {
  const bucket = memoryBucket();
  const store = createRecipeStore(bucket);
  const first = await store.save({ ...soup, photo });
  const { etag } = await bucket.head(`${first.id}.md`);
  await store.save({ ...soup, name: 'Red soup', previous: first, groups: first.groups, steps: first.steps }, etag);
  const read = (await store.list()).find((recipe) => recipe.id === first.id);
  assert.equal(read.photo, first.photo);
});

test('a photo that is not an image, or is over 10 MB, is refused and nothing is saved', async () => {
  const bucket = memoryBucket();
  const store = createRecipeStore(bucket);
  const svg = await readFile(new URL('../public/favicon.svg', import.meta.url));
  await assert.rejects(store.save({ ...soup, photo: { type: 'image/svg+xml', size: svg.byteLength, data: Uint8Array.from(svg).buffer } }), /needs to be a JPEG/);
  await assert.rejects(store.save({ ...soup, photo: { ...photo, size: 11 * 1024 * 1024 } }), /at most 10 MB/);
  assert.equal(bucket.objects.size, 0);
});

test('a recipe with no name is rejected and nothing is written', async () => {
  const bucket = memoryBucket();
  const store = createRecipeStore(bucket);
  await assert.rejects(store.save({ ...soup, name: '   ' }), /needs a name/);
  assert.equal(bucket.objects.size, 0);
});

async function editForm(recipe) {
  const form = new FormData();
  form.set('version', await recipeEditVersion(recipe));
  recipe.groups.forEach((group, i) => {
    for (const item of group.items) form.set(`ingredient-${i}:${item.id}`, item.text);
  });
  recipe.steps.forEach((step, i) => form.set(`step:${i}`, step.text));
  return form;
}

// The recipe editor must preserve the IDs saved by the checklist and the links shown under Use now.
test('a title edit keeps source, notes and prep, and retains the ingredient IDs and step links used by cooking mode', async () => {
  const store = createRecipeStore(memoryBucket());
  const recipes = await store.list();
  for (const previous of recipes) {
    const name = `${previous.name}, revised`;
    const edit = await readRecipeEdit(previous, await editForm(previous));
    await store.save({ id: previous.id, name, minutes: previous.minutes, meal: previous.meal, previous, ...edit });
    const read = (await store.list()).find((recipe) => recipe.id === previous.id);
    assert.equal(read.name, name);
    assert.equal(read.source, previous.source);
    assert.deepEqual(read.notes, previous.notes);
    assert.equal(read.prep, previous.prep);
    assert.deepEqual(read.groups, previous.groups, `${previous.id}: ingredient groups and IDs`);
    assert.deepEqual(read.steps, previous.steps, `${previous.id}: cooking step links`);
  }
});

test('changing, moving and removing rows keeps the links of the remaining rows', async () => {
  const store = createRecipeStore(memoryBucket());
  const previous = (await store.list()).find((recipe) => recipe.id === 'fried-chicken');
  const form = await editForm(previous);
  form.set('ingredient-0:milk', '4 cups milk');
  form.set('ingredient-0:marinade-salt', '');
  form.append('ingredient-0:', '2 teaspoons salt');
  form.set('step:1', '');
  const firstStep = 'Whisk together the milk, white vinegar, salt and pepper. Add the chicken and refrigerate.';
  form.delete('step:0');
  form.append('step:0', firstStep);
  form.append('step:', 'Serve with lemon wedges.');

  const edit = await readRecipeEdit(previous, form);
  await store.save({ id: previous.id, name: previous.name, minutes: previous.minutes, meal: previous.meal, previous, ...edit });
  const read = (await store.list()).find((recipe) => recipe.id === previous.id);
  const marinade = read.groups.find((group) => group.title === 'Marinade');
  assert.deepEqual(marinade.items.find((item) => item.id === 'milk'), { id: 'milk', text: '4 cups milk' });
  assert.equal(marinade.items.some((item) => item.id === 'marinade-salt'), false);
  assert.equal(marinade.items.at(-1).text, '2 teaspoons salt');
  assert.ok(!previous.groups.some((group) => group.items.some((item) => item.id === marinade.items.at(-1).id)));
  assert.deepEqual(read.groups.find((group) => group.title === 'Breading'), previous.groups.find((group) => group.title === 'Breading'));
  assert.deepEqual(read.steps, [
    ...previous.steps.slice(2),
    { text: firstStep, uses: ['milk', 'white-vinegar', 'marinade-pepper', 'chicken-thighs', 'drumsticks'] },
    { text: 'Serve with lemon wedges.' },
  ]);
});

test('omitting a field is not mistaken for deliberately clearing it', async () => {
  const previous = (await createRecipeStore(memoryBucket()).list()).find((recipe) => recipe.id === 'fried-chicken');
  const form = await editForm(previous);
  form.delete('ingredient-0:milk');
  await assert.rejects(readRecipeEdit(previous, form), /missing an ingredient or step/);
});

test('a stale form cannot attach its step links to a newer version of the recipe', async () => {
  const store = createRecipeStore(memoryBucket());
  const previous = (await store.list()).find((recipe) => recipe.id === 'fried-chicken');
  const stale = await editForm(previous);
  const edit = await editForm(previous);
  edit.set('step:0', '');
  await store.save({ id: previous.id, name: previous.name, minutes: previous.minutes, meal: previous.meal, previous, ...await readRecipeEdit(previous, edit) });
  const current = (await store.list()).find((recipe) => recipe.id === previous.id);
  await assert.rejects(readRecipeEdit(current, stale), /changed since you opened it/);
});

test('a save that loses a recipe write conflict leaves the winning recipe and photo intact', async () => {
  const bucket = memoryBucket();
  const store = createRecipeStore(bucket);
  const previous = (await store.list()).find((recipe) => recipe.id === 'fried-chicken');
  const edit = { id: previous.id, name: previous.name, minutes: previous.minutes, meal: previous.meal, previous, groups: previous.groups, steps: previous.steps };
  await store.save({ ...edit, name: 'Fried Chicken, first save' });
  await assert.rejects(store.save({ ...edit, name: 'Fried Chicken, stale first save' }), /changed since you opened it/);
  const { etag } = await bucket.head(`${previous.id}.md`);
  const winner = await store.save({ ...edit, name: 'Fried Chicken, with photo', photo }, etag);
  await assert.rejects(store.save({ ...edit, name: 'Fried Chicken, stale photo', photo }, etag), /changed since you opened it/);
  const saved = (await store.list()).find((recipe) => recipe.id === previous.id);
  assert.equal(saved.name, 'Fried Chicken, with photo');
  assert.equal(saved.photo, winner.photo);
  assert.deepEqual([...bucket.objects.keys()].filter((key) => key.startsWith('photos/')), [winner.photo]);
});

test('a recipe with no ingredient is rejected', async () => {
  const store = createRecipeStore(memoryBucket());
  await assert.rejects(store.save({ ...soup, ingredients: '\n  \n' }), /at least one ingredient/);
});

test('an empty bucket falls back to the bundled recipes', async () => {
  const store = createRecipeStore(memoryBucket());
  const recipes = await store.list();
  assert.ok(recipes.length >= 3);
  assert.ok(recipes.some((recipe) => recipe.id === 'fried-chicken'));
});

test('saving one recipe keeps the bundled ones', async () => {
  const store = createRecipeStore(memoryBucket());
  await store.save(soup);
  const recipes = await store.list();
  assert.ok(recipes.some((recipe) => recipe.id === 'tomato-soup'));
  assert.ok(recipes.some((recipe) => recipe.id === 'fried-chicken'));
});

const countingBucket = () => {
  const bucket = memoryBucket();
  let reads = 0;
  return { reads: () => reads, wrapped: { ...bucket, list: async (options) => (reads += 1, bucket.list(options)) } };
};

test('the link for a saved recipe is decided from the one catalog read the save already did', async () => {
  const fresh = countingBucket();
  const created = createRecipeStore(fresh.wrapped);
  const before = await created.catalog();
  await created.save(soup);
  assert.equal(savedRecipeLink(before, 'tomato-soup'), '/recipe/saved/tomato-soup/');
  assert.equal(fresh.reads(), 1);

  const again = countingBucket();
  const edited = createRecipeStore(again.wrapped);
  const catalog = await edited.catalog();
  const bundled = catalog.find(({ recipe }) => recipe.id === 'fried-chicken').recipe;
  await edited.save({ id: bundled.id, name: 'Renamed chicken', minutes: bundled.minutes, meal: bundled.meal, previous: bundled, groups: bundled.groups, steps: bundled.steps });
  assert.equal(savedRecipeLink(catalog, bundled.id), '/recipe/fried-chicken/');
  assert.equal(again.reads(), 1);
});

test('a draft saves with only a name and stays unapproved', async () => {
  const store = createRecipeStore(memoryBucket());
  const draft = await store.save({ ...soup, ingredients: '', method: '', draft: true });
  assert.equal(draft.approved, false);
  await assert.rejects(store.save({ ...soup, id: 'empty', ingredients: '', method: '' }), /at least one ingredient/);
});

test('a deleted recipe keeps its ID reserved', async () => {
  const store = createRecipeStore(memoryBucket());
  await store.save(soup);
  await store.remove(soup.id);
  assert.ok((await store.takenIds()).has(soup.id));
});

test('a delete loses to a save that landed after the editor read it', async () => {
  const bucket = memoryBucket();
  const store = createRecipeStore(bucket);
  await store.save(soup);
  const { etag } = await bucket.head(`${soup.id}.md`);
  const [previous] = (await store.list()).filter((recipe) => recipe.id === soup.id);
  await store.save({ ...soup, previous, groups: previous.groups, steps: previous.steps, name: 'Tomato soup, better' }, etag);
  await assert.rejects(store.remove(soup.id, etag), /changed since you opened it/);
  assert.equal((await store.list()).find((recipe) => recipe.id === soup.id)?.name, 'Tomato soup, better');
});

test('a deleted ID cannot be claimed by a save that checked before the delete', async () => {
  const store = createRecipeStore(memoryBucket());
  await store.save(soup);
  await store.remove(soup.id);
  assert.equal((await store.list()).some((recipe) => recipe.id === soup.id), false);
  await assert.rejects(store.save(soup), /already uses this ID/);
});

test('a delete of a bundled recipe loses to its first save', async () => {
  const store = createRecipeStore(memoryBucket());
  const [bundled] = await store.list();
  await store.save({ id: bundled.id, name: 'Saved first', minutes: 10, meal: 'dinner', ingredients: 'salt', method: 'Cook.' });
  await assert.rejects(store.remove(bundled.id, null), /changed since you opened it/);
  assert.equal((await store.list()).find((recipe) => recipe.id === bundled.id)?.name, 'Saved first');
});
