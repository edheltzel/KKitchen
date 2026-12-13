import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createRestWriter } from '../pilot/import/client.ts';
import { applyImport, ImportRejected, planSnapshot, sha256 } from '../pilot/import/plan.ts';
import { deny, identityFrom, signIdentity, signIn } from '../pilot/src/gate.ts';
import { replacePhoto, servePhoto } from '../pilot/src/photos.ts';

const dir = join(import.meta.dirname, '../src/content/recipes');
const bundled = readdirSync(dir).filter((name) => name.endsWith('.md')).map((name) => ({
  name,
  text: readFileSync(join(dir, name), 'utf8'),
}));

const png = Uint8Array.from([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137,
  0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 248, 15, 4, 0, 9, 251, 3, 253, 167, 86, 48, 56, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
]);

const savedOnly = `---
id: example-weeknight-pasta
name: Weeknight Pasta
meal: dinner
approved: true
tags: []
ingredients:
  - spaghetti
prep: 10
cook: 15
minutes: 25
serves: 4
groups:
  - title: Pasta
    items:
      - id: spaghetti
        text: 250 g spaghetti
steps:
  - uses: [spaghetti]
---

1. Boil the spaghetti in salted water until tender.
`;

const unapproved = savedOnly.replace('id: example-weeknight-pasta', 'id: example-hidden-note').replace('approved: true', 'approved: false').replace('name: Weeknight Pasta', 'name: Hidden Note');

const edited = bundled.find((file) => file.text.includes('id: fried-chicken')).text.replace('name: Fried Chicken', 'name: Fried Chicken Pilot Copy');

const image = async (key) => ({ key, contentType: 'image/png', bytes: png, checksum: await sha256(png) });

const snapshot = async () => ({
  bundled,
  pages: [
    { truncated: true, cursor: 'page-2', objects: [{ key: 'saved/fried-chicken.md', text: edited }, { key: 'photos/fried-chicken.jpg', contentType: 'image/jpeg' }] },
    { after: 'page-2', truncated: false, objects: [{ key: 'saved/pasta.md', text: savedOnly }, { key: 'saved/hidden.md', text: unapproved }] },
  ],
  images: [await image('photos/fried-chicken.jpg')],
});

test('a saved recipe link with no meal imports alongside written recipes', async () => {
  const input = await snapshot();
  const text = `---
id: reel
name: Pasta
source: https://www.instagram.com/reel/abc/
meal: unspecified
approved: true
groups: []
steps: []
---
`;
  input.pages[1].objects.push({ key: 'saved/reel.md', text });
  const plan = await planSnapshot(input);
  assert.equal(plan.recipes.find((r) => r.kitchenId === 'reel').recipe.source, 'https://www.instagram.com/reel/abc/');
});

test('the three tracked recipes, a saved overlay, and a saved-only recipe keep ids and the winning copy', async () => {
  const plan = await planSnapshot(await snapshot());
  const ids = plan.recipes.map((recipe) => recipe.kitchenId).sort();
  assert.deepEqual(ids, ['example-hidden-note', 'example-weeknight-pasta', 'fried-chicken', 'high-protein-brownies', 'slow-cooker-roast']);
  const chicken = plan.recipes.find((recipe) => recipe.kitchenId === 'fried-chicken');
  assert.equal(chicken.source, 'saved');
  assert.equal(chicken.title, 'Fried Chicken Pilot Copy');
  assert.equal(chicken.recipe.groups[0].items[0].id, 'chicken-thighs');
  assert.equal(chicken.slug === 'fried-chicken', false);
  assert.equal(chicken.photo.migrated, true);
  assert.equal(chicken.photo.checksum, await sha256(png));
  const roast = plan.recipes.find((recipe) => recipe.kitchenId === 'slow-cooker-roast');
  assert.equal(roast.source, 'bundled');
  assert.equal(roast.photo.migrated, false);
  assert.equal(roast.photo.key, 'photos/slow-cooker-roast.jpg');
  const hidden = plan.recipes.find((recipe) => recipe.kitchenId === 'example-hidden-note');
  assert.equal(hidden.approved, false);
});

test('a second pass of the same snapshot skips stored mappings and does not overwrite a draft', async () => {
  const input = await snapshot();
  const calls = [];
  const writer = {
    async list() {
      const plan = await planSnapshot(input);
      return plan.recipes.map((recipe) => ({ kitchenId: recipe.kitchenId, entryId: `entry-${recipe.kitchenId}`, sourceHash: recipe.sourceHash, title: 'Draft title' }));
    },
    async create() { calls.push('create'); return { id: 'new' }; },
    async publish() { calls.push('publish'); },
    async putPhoto() { calls.push('photo'); },
  };
  const applied = await applyImport(input, writer);
  assert.deepEqual(applied.created, []);
  assert.equal(applied.skipped.length, 5);
  assert.deepEqual(calls, ['photo']);
});

test('a changed source is rejected before any write', async () => {
  const input = await snapshot();
  let writes = 0;
  const writer = {
    async list() { return [{ kitchenId: 'fried-chicken', entryId: 'entry-1', sourceHash: 'old' }]; },
    async create() { writes += 1; return { id: 'new' }; },
    async publish() { writes += 1; },
    async putPhoto() { writes += 1; },
  };
  await assert.rejects(applyImport(input, writer), ImportRejected);
  assert.equal(writes, 0);
});

test('a duplicate id or a bad step link fails without a writer', async () => {
  const input = await snapshot();
  await assert.rejects(planSnapshot({ ...input, bundled: [...input.bundled, input.bundled[0]] }), /duplicate recipe id/);
  const broken = savedOnly.replace('uses: [spaghetti]', 'uses: [missing-pan]');
  await assert.rejects(planSnapshot({
    bundled: [],
    pages: [{ truncated: false, objects: [{ key: 'saved/pasta.md', text: broken }] }],
    images: [],
  }), /step link missing-pan/);
});

test('an unapproved local identity is refused before a photo bucket read', async () => {
  const env = { PILOT_SECRET: 'local-pilot', PILOT_IDENTITIES: 'editor@pilot.test' };
  const token = await signIdentity('editor@pilot.test', env.PILOT_SECRET);
  const request = new Request('http://127.0.0.1/', { headers: { cookie: `pilot-identity=${encodeURIComponent(token)}` } });
  assert.equal(await identityFrom(request, env), 'editor@pilot.test');
  const stranger = new Request('http://127.0.0.1/photos/fried-chicken.jpg');
  assert.equal(await identityFrom(stranger, env), null);
  assert.equal(deny().status, 403);
  const refused = await signIn(new Request('http://127.0.0.1/_pilot/sign-in', { method: 'POST', body: 'email=stranger@pilot.test' }), env);
  assert.equal(refused.status, 403);
  let reads = 0;
  const missing = await servePhoto('fried-chicken.jpg', { async get() { reads += 1; return null; } });
  assert.equal(missing.status, 404);
  assert.equal(reads, 1);
  reads = 0;
  const rejected = await servePhoto('../secret', { async get() { reads += 1; return null; } });
  assert.equal(rejected.status, 400);
  assert.equal(reads, 0);
  const found = await servePhoto('fried-chicken.jpg', { async get() { reads += 1; return { body: png, httpMetadata: { contentType: 'image/png' } }; } });
  assert.equal(found.status, 200);
  assert.equal(found.headers.get('cache-control'), 'private, no-store');
  assert.equal(found.headers.get('cdn-cache-control'), 'no-store');
  assert.deepEqual(new Uint8Array(await found.arrayBuffer()), png);
});

test('a sign-in cookie cannot replace a photo, and the importer will not send its cookie off this computer', async () => {
  const env = {
    PILOT_SECRET: 'local-pilot',
    PILOT_IDENTITIES: 'editor@pilot.test,previewer@pilot.test',
    PILOT_IMPORT_SECRET: 'local-pilot-import',
  };
  let writes = 0;
  const editorCookie = await signIdentity('editor@pilot.test', env.PILOT_SECRET);
  const refused = await replacePhoto(editorCookie, env, {
    key: 'photos/fried-chicken.jpg',
    contentType: 'image/png',
    checksum: 'present',
    bytes: 'aa',
  }, async () => { writes += 1; });
  assert.equal(refused.status, 403);
  assert.equal(writes, 0);
  const checksum = await sha256(png);
  let copied = '';
  const accepted = await replacePhoto('local-pilot-import', env, {
    key: 'photos/fried-chicken.jpg',
    contentType: 'image/png',
    checksum,
    bytes: Buffer.from(png).toString('base64'),
  }, async (key) => { writes += 1; copied = key; });
  assert.equal(accepted.status, 204);
  assert.equal(writes, 1);
  assert.equal(copied, 'photos/fried-chicken.jpg');
  assert.throws(() => createRestWriter('https://example.test', 'pilot-identity=local', 'local-pilot-import'), /loopback/);
  const writer = createRestWriter('http://127.0.0.1:9', 'pilot-identity=local', 'local-pilot-import');
  const seen = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    seen.push(init);
    return new Response(JSON.stringify({ success: true, data: { items: [] } }), { status: 200 });
  };
  try {
    await writer.list();
  } finally {
    globalThis.fetch = original;
  }
  assert.equal(seen[0].redirect, 'error');
  assert.equal(seen[0].headers['x-pilot-import'], 'local-pilot-import');
});
