import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { kitchenWorker, buildInto } from '../scripts/test-pages.mjs';
import { startHarness } from './harness.mjs';

const temp = process.env.KK_REAL_DIST ? null : mkdtempSync(join(tmpdir(), 'kk-ux-'));
const dist = temp ?? process.env.KK_REAL_DIST;
let worker;
let h;
try {
  if (temp) buildInto(dist);
  worker = kitchenWorker(dist);
  const { url } = await worker.listen();
  const { DB } = await worker.getWorker().getEnv();
  for (const sql of readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8').split(';')) {
    if (sql.trim()) await DB.prepare(sql).run();
  }
  h = await startHarness({ dist });
  const { send, waitFor, click, ev, check, choose } = h;
  async function go(path) {
    const href = new URL(path, url).href;
    await send('Page.navigate', { url: href });
    assert.ok(await waitFor(`location.href === ${JSON.stringify(href)} && document.readyState === 'complete'`), path);
  }
  const detail = '/recipe/fried-chicken/';
  await go('/');
  await choose('[data-me]', 'kristina');
  await go(detail);
  check('rater survives opening a recipe', await waitFor(`document.querySelector('#me-picker select').value === 'kristina'`));
  assert.ok(await waitFor(`!document.querySelector('#want').disabled`));
  await click('#want');
  assert.ok(await waitFor(`document.querySelector('#want').getAttribute('aria-pressed') === 'true'`));
  await ev(`const note = document.querySelector('#personal-note'); note.value = 'Extra lemon'; note.dispatchEvent(new Event('input'))`);
  await click('#notebook button');
  assert.ok(await waitFor(`document.querySelector('#notebook [role=status]').innerText.includes('saved')`));
  await go('/favorites/');
  await click('#list-try');
  const card = 'article[data-id="fried-chicken"]:not([hidden])';
  check('Want to try shows an unrated recipe', await waitFor(`!!document.querySelector('${card}')`));
  await click(`${card} h2 a`);
  check('private note follows a recipe and Back leads to Favorites', await waitFor(`document.querySelector('#personal-note')?.value === 'Extra lemon' && document.querySelector('#back').pathname === '/favorites/'`));
  const { version } = await (await worker.fetch('/api/notebook?id=fried-chicken')).json();
  const changed = await worker.fetch('/api/notebook', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: 'fried-chicken', note: 'Add lime', version }),
  });
  assert.equal(changed.status, 200);
  await ev(`const field = document.querySelector('#personal-note'); field.value = 'Less salt'; field.dispatchEvent(new Event('input'))`);
  await click('#notebook button');
  assert.ok(await waitFor(`document.querySelector('#other-note').innerText.includes('Add lime')`));
  await go('/favorites/');
  await go(detail);
  check('a note conflict keeps both versions available after reopening', await waitFor(`document.querySelector('#personal-note').value === 'Less salt' && document.querySelector('#other-note').innerText.includes('Add lime')`));
  await click('#discard-note');
  check('choosing the saved note restores the newer text', await ev(`document.querySelector('#personal-note').value === 'Add lime'`));
  await ev(`const servings = document.querySelector('#servings'); servings.value = '3'; servings.dispatchEvent(new Event('input'))`);
  await click('#start-cooking');
  assert.ok(await waitFor(`!!document.querySelector('#start')`));
  check('Cook has the adjusted amounts', await ev(`document.querySelector('.kk-tick').innerText.includes('3 chicken thighs')`));
  await ev(`const count = document.querySelector('#servings'); count.value = '12'; count.dispatchEvent(new Event('input'))`);
  check('changing servings in Gather rescales from the original', await ev(`document.querySelector('.kk-tick').innerText.includes('12 chicken thighs')`));
  await click('input[data-item]');
  await click('#start');
  check('Use now follows the serving change in Gather', await ev(`document.querySelector('#use-now').innerText.includes('12 chicken thighs')`));
  check('timed instructions offer a matching timer', await waitFor(`document.querySelector('#timer-choices').innerText.includes('2 h')`));
  await click('#timer-choices button');
  await click('#next');
  await click('#exit');
  check('Exit keeps the current step and the check', await waitFor(`document.querySelector('#resume')?.hash === '#step-2' && document.querySelector('input[data-item]').checked`));
  await click('#resume');
  check('resume restores the step, timer and amount checked', await waitFor(`location.hash === '#step-2' && document.querySelector('#active-timers [role=timer]') && document.querySelector('input[data-item]').checked`));
  await go('/');
  check('fresh checks never trigger a migration prompt', await waitFor(`location.pathname === '/' && !document.querySelector('[data-me]').disabled`));
  await go('/favorites/');
  check('the selected collection survives leaving Favorites', await waitFor(`document.querySelector('#list-try').getAttribute('aria-selected') === 'true' && document.querySelector('${card}') !== null`));

  const timerRecipe = await worker.fetch('/api/recipes', {
    method: 'POST', redirect: 'manual',
    body: new URLSearchParams({ name: 'Timed toast', meal: 'breakfast', ingredients: 'Bread', method: 'Toast for 1 second. Rest for 10 seconds.' }),
  });
  assert.equal(timerRecipe.status, 303);
  await go('/cook/timed-toast/#step-1');
  await click('#timer-choices button');
  assert.ok(await waitFor(`!!document.querySelector('#active-timers [role=alert]')`));
  await click('#timer-choices button:last-child');
  const quiet = `document.querySelector('#active-timers').innerText.includes("Time's up!") && !document.querySelector('#active-timers [role=alert]')`;
  check('another timer does not repeat the expiry alert', await ev(quiet));
  await go(detail);
  await go('/cook/timed-toast/#step-1');
  check('reopening Cook keeps expired timers quiet', await waitFor(quiet));
} catch (error) {
  if (!h) throw error;
  h.check('household round trip', false, error.stack);
} finally {
  await worker?.close();
  if (temp) rmSync(temp, { recursive: true, force: true });
  if (h) await h.finish();
}
