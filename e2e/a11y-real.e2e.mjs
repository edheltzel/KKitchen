// Headless-Chrome checks on the real recipes and the recipe editor from the usability audit
// (docs/plans/2026-12-08-usability-audit.md). Builds the real site into a temp folder and serves it from a local Worker.
// Run: node e2e/a11y-real.e2e.mjs   (KK_REAL_DIST=<folder> reuses a real build)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTestHarness } from 'wrangler';
import { startHarness, PHONE_WIDTH } from './harness.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const temp = process.env.KK_REAL_DIST ? null : mkdtempSync(join(tmpdir(), 'kk-a11y-real-'));
const dist = resolve(process.env.KK_REAL_DIST ?? temp);
let worker;
let h;

try {
  if (temp) {
    const env = { ...process.env };
    delete env.KK_DATA;
    execFileSync(join(root, 'node_modules/.bin/astro'), ['build', '--outDir', dist], { cwd: root, env, stdio: 'inherit' });
  }
  worker = createTestHarness({ workers: [{ configPath: join(dist, 'server/wrangler.json') }] });
  const { url } = await worker.listen();
  const { DB } = await worker.getWorker().getEnv();
  await DB.prepare('CREATE TABLE IF NOT EXISTS recipes (id TEXT PRIMARY KEY, name TEXT, created_at TEXT)').run();
  await DB.prepare('CREATE TABLE IF NOT EXISTS ratings (recipe_id TEXT, person TEXT, value TEXT, at TEXT, PRIMARY KEY (recipe_id, person))').run();

  h = await startHarness({ dist });
  const { send, waitFor, check, ev, click, sleep } = h;
  const goto = async (path, ready = 'true') => {
    const target = new URL(path, url).href;
    await send('Page.navigate', { url: target });
    await waitFor(`location.href === ${JSON.stringify(target)} && document.readyState === 'complete' && (${ready})`, 8000);
    await sleep(200);
  };
  const press = async (key, code, keyCode, text) => {
    await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, code, windowsVirtualKeyCode: keyCode, ...(text ? { text, unmodifiedText: text } : {}) });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode });
    await sleep(80);
  };

  await send('Emulation.setDeviceMetricsOverride', { width: PHONE_WIDTH, height: 664, deviceScaleFactor: 2, mobile: true });
  await goto('/cook/fried-chicken/', "!!document.querySelector('#start')");
  await click('#start');
  const offscreen = [];
  for (let step = 0; step < 20 && (await ev("location.hash.startsWith('#step')")); step++) {
    await ev('scrollTo(0, 0)');
    const bottom = await ev("document.querySelector('#next').getBoundingClientRect().bottom");
    if (bottom > 664) offscreen.push(`${await ev('location.hash')} (bottom ${Math.round(bottom)}px)`);
    await click('#next');
  }
  check('C2 at 390x664 (iPhone Safari with its bars) Next step is on screen on every Fried Chicken step without scrolling', offscreen.length === 0, offscreen.join(', '));

  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await goto('/recipe/edit/fried-chicken/', "!!document.querySelector('[data-recipe-rows] [data-drag]:not([hidden])')");
  const steps = "[...[...document.querySelectorAll('[data-recipe-rows]')].pop().querySelectorAll('textarea')].map((t) => t.value.slice(0, 12)).join('|')";
  const before = await ev(steps);
  const handleFocusable = await ev("(() => { const b = [...document.querySelectorAll('[data-recipe-rows]')].pop().querySelector('[data-drag]'); return b.tabIndex >= 0 && !b.disabled; })()");
  if (handleFocusable) {
    await ev("[...document.querySelectorAll('[data-recipe-rows]')].pop().querySelector('[data-drag]').focus()");
    await press('ArrowDown', 'ArrowDown', 40);
    await press(' ', 'Space', 32, ' ');
    await press('ArrowDown', 'ArrowDown', 40);
    await press(' ', 'Space', 32, ' ');
  }
  check('E1 a drag handle in the Tab order also moves its step with the keyboard (or is left out of the Tab order)', !handleFocusable || (await ev(steps)) !== before, handleFocusable ? 'focusable, keys did nothing' : '');

  await goto('/recipe/edit/fried-chicken/', "!!document.querySelector('[data-recipe-rows] [data-move=down]:not([hidden])')");
  const live = "[...document.querySelectorAll('[role=status],[role=alert],[aria-live]')].filter((e) => !e.closest('[hidden]')).map((e) => e.textContent.trim()).join(' | ')";
  const quiet = await ev(live);
  await ev("[...document.querySelectorAll('[data-recipe-rows]')].pop().querySelector('[data-move=down]:not([disabled])').focus()");
  await press('Enter', 'Enter', 13, '\r');
  await sleep(200);
  const said = await ev(live);
  check('E2 moving a step down is announced to a screen reader', said !== quiet && /step/i.test(said), said.slice(0, 120));
} catch (error) {
  if (!h) throw error;
  h.check('the real recipe and editor checks ran to the end', false, error.stack);
} finally {
  if (worker) await worker.close();
  if (temp) rmSync(temp, { recursive: true, force: true });
  if (h) await h.finish();
}
