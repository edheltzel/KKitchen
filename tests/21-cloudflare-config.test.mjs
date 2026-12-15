import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { root, distFiles } from './helpers.mjs';
import config from '../cloudflare.config.ts';

const { worker } = config;

test('cloudflare.config.ts is the Worker: server entry, the D1, R2 and session KV bindings, and no routes or account', () => {
  assert.ok(!existsSync(join(root, 'wrangler.jsonc')), 'no leftover Wrangler config');
  assert.equal(worker.entrypoint, '@astrojs/cloudflare/entrypoints/server');
  assert.deepEqual(Object.entries(worker.env).map(([k, b]) => [k, b.type]), [
    ['KK_DATA', 'text'], ['ACCESS_TEAM', 'text'], ['ACCESS_AUD', 'text'], ['DB', 'd1'], ['RECIPES', 'r2'], ['SESSION', 'kv'],
  ]);
  assert.equal(worker.env.DB.name, 'kris-kitchen');
  assert.equal(worker.env.RECIPES.name, 'kris-kitchen-recipes');
  assert.match(worker.env.SESSION.id, /^[0-9a-f]{32}$/, 'the live kriskitchen-session namespace, so a deploy never provisions a new one');
  assert.equal(worker.env.ACCESS_TEAM.value, 'rdmcrew.cloudflareaccess.com');
  assert.match(worker.env.ACCESS_AUD.value, /^[0-9a-f]{64}$/);
  for (const key of ['routes', 'accountId', 'triggers', 'durableObjects', 'migrations']) assert.ok(!(key in worker), `no ${key}`);
  assert.deepEqual(Object.keys(config), ['worker']);
});

test('the Worker name is kriskitchen, which serves kriskitchen.rainyday.workers.dev', () => {
  assert.equal(worker.name, 'kriskitchen');
});

test('it is on the workers.dev address, with a current compatibility date', () => {
  assert.equal(worker.workersDev, true);
  assert.match(worker.compatibilityDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(new Date(worker.compatibilityDate + 'T00:00:00Z').toISOString().slice(0, 10), worker.compatibilityDate, 'a real calendar date');
});

test('the dist leak scan stays clean and dist ships _headers', () => {
  const files = distFiles();
  assert.ok(files.length > 10);
  assert.ok(files.some((f) => f.endsWith('_headers')), '_headers is in dist');
  for (const f of files) {
    if (/\.(png|ico|jpg|woff2?)$/.test(f)) continue;
    const text = readFileSync(f, 'utf8');
    for (const bad of ['Draft-only', 'saffron', 'Hidden Draft Note', 'Nut-free']) assert.ok(!text.includes(bad), `${bad} in ${f}`);
  }
});
