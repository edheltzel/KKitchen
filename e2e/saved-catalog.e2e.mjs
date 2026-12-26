import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { buildInto, kitchenWorker } from '../scripts/test-pages.mjs';
import { startHarness } from './harness.mjs';

const temp = process.env.KK_REAL_DIST ? null : mkdtempSync(join(tmpdir(), 'kk-saved-catalog-'));
const dist = resolve(process.env.KK_REAL_DIST ?? temp);
const chicken = 'fried-chicken';
const salad = 'lemon-chickpea-salad';
const savedNames = ['Crispy Buttermilk Chicken', 'Lemon Chickpea Salad'];
let worker;
let h;

try {
  if (temp) buildInto(dist, { stdio: 'inherit' });
  worker = kitchenWorker(dist);
  const { url } = await worker.listen();
  const { DB } = await worker.getWorker().getEnv();
  const schema = readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
  await DB.batch(schema.split(';').filter((sql) => sql.trim()).map((sql) => DB.prepare(sql)));

  const post = async (path, body, status) => {
    const response = await worker.fetch(path, { method: 'POST', redirect: 'manual', body });
    assert.equal(response.status, status, await response.text());
  };
  const love = async (recipeId) => {
    for (const person of ['ed', 'kristina']) await post('/api/ratings', JSON.stringify({ recipeId, person, value: 'loved' }), 200);
  };
  const save = (recipe) => post('/api/recipes', new URLSearchParams(recipe), 303);
  await love(chicken);

  h = await startHarness({ dist });
  const { send, waitFor, text, click, ev, check } = h;
  const goto = async (path, ready) => {
    const target = new URL(path, url).href;
    await send('Page.navigate', { url: target });
    assert.ok(await waitFor(`location.href === ${JSON.stringify(target)} && document.readyState === 'complete' && (${ready})`), path);
  };
  const add = (slot) => `[data-slot="${slot}"] [data-role="add"]`;
  const name = (slot) => `[data-slot="${slot}"] [data-role="name"]`;
  const option = (id) => `#add-sheet button[data-id="${id}"]`;
  const favorite = (id) => `article[data-id="${id}"]:not([hidden]) h2 a`;
  const exists = (selector) => `!!document.querySelector(${JSON.stringify(selector)})`;
  const compareNames = (label, names) => check(label, names.every((value, i) => value === savedNames[i]), JSON.stringify(names));

  const day = '2026-10-29';
  const roast = 'slow-cooker-roast';
  const tonight = (id) => exists(`[data-tab="tonight"][href="${id ? `/recipe/${id}/` : '/week/'}"]`);
  const shared = async () => (await (await worker.fetch(`/api/week?day=${day}&meal=dinner`)).json()).recipes;
  const plan = `article[data-id="${chicken}"] [data-role="plan"]`;
  await goto('/', exists(`${plan}:enabled`));
  await click(plan);
  await click(`#plan-sheet [data-day="${day}"]`);
  assert.ok(await waitFor(tonight(chicken)), 'Tonight reflects Plan before leaving the page');
  assert.deepEqual(await shared(), [chicken]);
  assert.equal(await ev(`localStorage.getItem('kk:week-plan')`), null);
  await goto('/week/', exists(name(3)));
  await click('[data-today] [data-role="change"]');
  await click(option(roast));
  assert.ok(await waitFor(tonight(roast)), 'Replacing tonight changes the dock');
  assert.deepEqual(await shared(), [roast]);
  await click('#undo-button');
  assert.ok(await waitFor(tonight(chicken)), 'Undo restores the shared dinner');
  assert.deepEqual(await shared(), [chicken]);
  await post('/api/week', JSON.stringify({ day, meal: 'dinner', recipes: [roast], seen: [chicken] }), 200);
  await click('[data-today] [data-role="remove"]');
  check('An edit from another phone survives a stale Remove', await waitFor(`${tonight(roast)} && !document.querySelector('#week-unavailable').hidden && document.querySelector('#undo-bar').hidden`));
  assert.deepEqual(await shared(), [roast]);
  await click('#week-retry');
  await waitFor(exists('[data-today] [data-role="remove"]:enabled'));
  await click('[data-today] [data-role="remove"]');
  assert.ok(await waitFor(tonight(null)), 'Clearing dinner restores the empty Tonight link');
  assert.deepEqual(await shared(), []);

  // A rename must keep the existing favorite and dinner, not ask either person to add them again.
  await goto('/week/', exists(add(0)));
  await click(add(0));
  await click(option(chicken));
  assert.ok(await waitFor(exists(name(0))));
  assert.equal(await text(name(0)), 'Fried Chicken');
  check('the dinner photo leaves dragging to the swipe action',
    await ev(`document.querySelector('[data-slot="0"] .kk-week-tile img')?.draggable === false`));
  await goto(`/recipe/edit/${chicken}/`, exists('form.kk-form[action="/api/recipes"] input[name="name"]'));
  const editStatus = await ev(`(async () => {
    const form = document.querySelector('form.kk-form[action="/api/recipes"]');
    const data = new FormData(form);
    data.set('name', ${JSON.stringify(savedNames[0])});
    return (await fetch(form.action, { method: 'POST', body: data })).status;
  })()`);
  assert.equal(editStatus, 200, 'the rename submitted through the recipe editor');
  await save({
    id: salad, name: savedNames[1], meal: 'lunch', minutes: 15,
    ingredients: '1 can chickpeas, drained\n1 lemon\n2 tablespoons olive oil\n1 handful chopped parsley',
    method: 'Toss the chickpeas with lemon juice, olive oil and parsley.',
  });
  await love(salad);

  await goto('/favorites/', exists(favorite(chicken)));
  compareNames('Family favorites show the latest title and the loved saved-only recipe', await Promise.all([text(favorite(chicken)), text(favorite(salad))]));
  for (const [id, index, label] of [
    [chicken, 0, 'The renamed Favorites card opens the current recipe'],
    [salad, 1, 'The saved-only Favorites card opens its recipe'],
  ]) {
    if (await text(favorite(id))) {
      const link = JSON.stringify(favorite(id));
      await ev(`document.querySelector(${link}).scrollIntoView({ block: 'center' })`);
      const rect = await h.rect(favorite(id));
      const point = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2, button: 'left', clickCount: 1 };
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point });
      const title = await waitFor('location.pathname.startsWith("/recipe/") && document.readyState === "complete" && document.querySelector("h1")?.textContent.trim()');
      check(label, title === savedNames[index], title);
      await goto('/favorites/', exists(favorite(chicken)));
    } else {
      check(label, false, 'recipe missing from Favorites');
    }
  }
  await goto('/week/', exists(name(0)));
  check('The already planned dinner keeps its place and takes its saved name', (await text(name(0))) === savedNames[0], await text(name(0)));
  await click(add(1));
  assert.ok(await waitFor('document.querySelector("#add-sheet").open'), 'the dinner picker opens');
  compareNames('The open dinner picker shows both saved names', await Promise.all([chicken, salad].map((id) => text(`${option(id)} [data-role="name"]`))));
  if (await ev(exists(option(salad)))) {
    await click(option(salad));
    assert.ok(await waitFor(exists(name(1))));
    await goto('/week/?week=2026-10-29', exists(name(0)));
    check('A saved-only dinner picked on Tuesday still appears after reopening Week', (await text(name(1))) === savedNames[1], await text(name(1)));
  } else {
    check('A saved-only dinner can be picked and kept on Week', false, 'recipe missing from picker');
  }

  await goto('/recipe/new/', exists('[data-recipe-rows] [data-drag]'));

  check('Add opens with just the quick link visible', await ev(`document.querySelector('#quick-source').checkVisibility() && !document.querySelector('#recipe-source').checkVisibility()`));
  await ev(`document.querySelector('#quick-link input[name="source"]').value = 'http://example.org/pasta'`);
  await click('#quick-link button[type=submit]');
  assert.ok(await waitFor('location.pathname.startsWith("/recipe/saved/") && document.querySelector("#recipe")'));
  check('A URL alone opens a published recipe with no empty cooking controls',
    await ev(`!!document.querySelector('#recipe header a[href="http://example.org/pasta"]') && !document.querySelector('#start-cooking') && !document.querySelector('#steps').getClientRects().length`));
  check('Link save is confirmed on the destination', await waitFor(`document.body.innerText.includes('Link saved.')`));
  const linkId = await ev('document.querySelector("#recipe").dataset.id');
  await goto('/', exists(favorite(linkId)));
  check('A link without a public preview appears in Recipes without an invented time',
    await ev(`!document.querySelector('article[data-id="${linkId}"]').innerText.includes('0 min')`));
  await goto('/recipe/new/', exists('[data-recipe-rows] [data-drag]'));
  check('The new recipe form has no id field and a close button', !(await ev(exists('input[name="id"]'))) && (await ev(exists('a[aria-label="Close editor"]'))));
  await click('#write summary');
  check('Writing a recipe hides the competing URL field', await ev(`!document.querySelector('#quick-source').checkVisibility() && document.querySelector('#recipe-source').checkVisibility()`));
  await ev(`(() => {
    const form = document.querySelector('#write-recipe');
    form.querySelector('[name=name]').value = 'Café Crème Toast';
    form.querySelector('[name=ingredients]').value = 'bread';
    form.dispatchEvent(new Event('input'));
  })()`);
  await click('#write-recipe button[type=submit]');
  check('A missing method focuses the first step without losing ingredients',
    await waitFor(`document.activeElement?.name === 'step:' && document.querySelector('#write-recipe [role=alert]').innerText.includes('at least one step') && document.querySelector('[name=ingredients]').value === 'bread'`));
  await send('Page.reload');
  assert.ok(await waitFor(`document.querySelector('#write[open] [data-recovery]')?.innerText.includes('restored') && document.querySelector('[name=ingredients]').value === 'bread'`), 'a reload restores the unfinished recipe');

  await ev(`(() => {
    const form = document.querySelector('#write-recipe');
    const addStep = [...form.querySelectorAll('[data-recipe-rows] button')].find((b) => /add/i.test(b.textContent));

    addStep.click();

    addStep.click();

    [...form.querySelectorAll('textarea[name="step:"]')].forEach((t, i) => { t.value = ['A first', 'B second', 'C third'][i]; });

    document.querySelectorAll('[data-drag]')[2].scrollIntoView({ block: 'center' });

  })()`);

  const centre = async (i) => JSON.parse(await ev(`JSON.stringify((() => { const b = document.querySelectorAll('[data-drag]')[${i}].getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })())`));

  const [fx, fy] = await centre(2);

  const [, ty] = await centre(0);

  const mouse = (type, x, y) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });

  await mouse('mousePressed', fx, fy);

  for (let step = 1; step <= 8; step++) await mouse('mouseMoved', fx, fy + ((ty - 10 - fy) * step) / 8);

  await mouse('mouseReleased', fx, ty - 10);

  const order = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('textarea[name="step:"]')].map((t) => t.value))`));

  check('Dragging the third step handle to the top reorders the steps', order.join('|') === 'C third|A first|B second', JSON.stringify(order));

  await click('form.kk-form[action="/api/recipes"] button.btn-primary');

  await waitFor('location.pathname.startsWith("/recipe/saved/cafe-creme-toast")');

  check('Recipe save is confirmed on the destination', await waitFor(`document.body.innerText.includes('Recipe saved.')`));
  const savedPage = await (await worker.fetch('/recipe/saved/cafe-creme-toast/')).text();

  check('Saving makes the id from the name and keeps the dragged step order', savedPage.includes('Café Crème Toast') && savedPage.indexOf('C third') > 0 && savedPage.indexOf('C third') < savedPage.indexOf('A first'), String(savedPage.length));
  await goto('/recipe/new/', exists('#write summary'));
  await click('#write summary');
  check('The saved work no longer appears as an unfinished recipe', await ev(`!document.querySelector('#write [name=name]').value && !document.querySelector('#write [name=ingredients]').value`));
  await ev(`document.querySelector('#write [name=name]').value = 'Toast notes'`);
  await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['*/api/recipes'] });
  await click('#write button[name=draft]');
  check('A failed draft save offers retry with the name intact', await waitFor(`document.querySelector('#write [data-retry]').checkVisibility() && document.querySelector('#write [name=name]').value === 'Toast notes'`));
  await send('Network.setBlockedURLs', { urls: [] });
  await click('#write [data-retry]');
  const draftLink = '#drafts[open] a[href="/recipe/edit/toast-notes/"]';
  check('Retry saves a draft without ingredients or steps and opens the draft list', await waitFor(exists(draftLink)));
  check('Draft save is confirmed beside the reopened list', await waitFor(`document.body.innerText.includes('Draft saved.')`));
  await click(draftLink);
  assert.ok(await waitFor(exists('#delete-recipe')));
  await ev(`(() => {
    const field = document.querySelector('#edit-recipe [name=name]');
    field.value = 'Toast with cinnamon';
    field.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await send('Page.reload');
  check('Unfinished draft edits also survive interruption', await waitFor(`document.querySelector('#edit-recipe [data-recovery]')?.innerText.includes('restored') && document.querySelector('#edit-recipe [name=name]').value === 'Toast with cinnamon'`));
  await click('#delete-recipe');
  check('The draft deletion dialog confirms the same action', (await text('#delete-confirm')) === 'Delete draft');
  await click('#delete-confirm');
  assert.ok(await waitFor('location.pathname === "/" && document.readyState === "complete"'));


  const listed = async () => (await (await worker.fetch('/api/recipes')).json()).map((recipe) => recipe.id);
  for (const [id, label] of [
    [salad, 'Delete on the edit page removes a saved-only recipe'],
    [chicken, 'Delete on the edit page removes a bundled recipe'],
  ]) {
    await goto(`/recipe/edit/${id}/`, exists('#delete-recipe'));
    await click('#delete-recipe');
    await waitFor("document.querySelector('#delete-sheet').open");
    await click('#delete-confirm');
    await waitFor('location.pathname === "/" && document.readyState === "complete"');
    const page = await worker.fetch(`/recipe/${id}/`);
    check(label, !(await listed()).includes(id) && page.status === 404, `${page.status} ${JSON.stringify(await listed())}`);
  }
  await goto('/week/?week=2026-10-29', exists(add(0)));
  check('Week still opens after its planned dinners were deleted', !(await ev(exists(option(chicken)))));
} catch (error) {
  if (!h) throw error;
  h.check('The saved Recipe, Favorites, and Week journey completes', false, error.stack);
} finally {
  if (worker) await worker.close();
  if (temp) rmSync(temp, { recursive: true, force: true });
  if (h) await h.finish();
}
