// Local acceptance runner. It talks to the loopback pilot and never to the kitchen.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { applyImport, planSnapshot, sha256 } from './plan.ts';
import { createRestWriter } from './client.ts';

const origin = process.env.PILOT_ORIGIN ?? 'http://127.0.0.1:8788';
const cookie = process.env.PILOT_COOKIE;
const importSecret = process.env.PILOT_IMPORT_SECRET;
if (!cookie) throw new Error('PILOT_COOKIE is required');
if (!importSecret) throw new Error('PILOT_IMPORT_SECRET is required');

const dir = join(import.meta.dirname, '../../src/content/recipes');
const bundled = readdirSync(dir).filter((name) => name.endsWith('.md')).map((name) => ({
  name,
  text: readFileSync(join(dir, name), 'utf8'),
}));
const edited = bundled.find((file) => file.text.includes('id: fried-chicken')).text.replace('name: Fried Chicken', 'name: Fried Chicken Pilot Copy');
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
const snapshot = {
  bundled,
  pages: [
    { truncated: true, cursor: 'page-2', objects: [{ key: 'saved/fried-chicken.md', text: edited }, { key: 'photos/fried-chicken.jpg', contentType: 'image/png' }] },
    { after: 'page-2', truncated: false, objects: [{ key: 'saved/pasta.md', text: savedOnly }] },
  ],
  images: [{ key: 'photos/fried-chicken.jpg', contentType: 'image/png', bytes: png, checksum: await sha256(png) }],
};

const writer = createRestWriter(origin, cookie, importSecret);
const first = await applyImport(snapshot, writer);
const second = await applyImport(snapshot, writer);
const plan = await planSnapshot(snapshot);
const listed = await writer.list();
console.log(JSON.stringify({
  created: first.created,
  skipped: second.skipped,
  mapping: listed.map((item) => ({ kitchenId: item.kitchenId, entryId: item.entryId, same: item.entryId === item.kitchenId })),
  hashes: plan.recipes.map((recipe) => ({ id: recipe.kitchenId, source: recipe.source, hash: recipe.sourceHash })),
}, null, 2));
