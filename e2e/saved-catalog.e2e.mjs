import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTestHarness } from 'wrangler';
import { startHarness } from './harness.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const temp = process.env.KK_REAL_DIST ? null : mkdtempSync(join(tmpdir(), 'kk-saved-catalog-'));
const dist = resolve(process.env.KK_REAL_DIST ?? temp);
const chicken = 'fried-chicken';
const salad = 'lemon-chickpea-salad';
const savedNames = ['Crispy Buttermilk Chicken', 'Lemon Chickpea Salad'];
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
  await DB.prepare('CREATE TABLE recipes (id TEXT PRIMARY KEY, name TEXT, created_at TEXT)').run();
  await DB.prepare('CREATE TABLE ratings (recipe_id TEXT, person TEXT, value TEXT, at TEXT, PRIMARY KEY (recipe_id, person))').run();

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

  // A rename must keep the existing favorite and dinner, not ask either person to add them again.
  await goto('/week/', exists(add(0)));
  await click(add(0));
  await click(option(chicken));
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
    await goto('/week/?week=2026-10-29', exists(name(0)));
    check('A saved-only dinner picked on Tuesday still appears after reopening Week', (await text(name(1))) === savedNames[1], await text(name(1)));
  } else {
    check('A saved-only dinner can be picked and kept on Week', false, 'recipe missing from picker');
  }

  await goto('/recipe/new/', exists('[data-recipe-rows] [data-drag]'));

  await ev(`document.querySelector('#quick-link input[name="source"]').value = 'http://example.org/pasta'`);
  await click('#quick-link button');
  assert.ok(await waitFor('location.pathname.startsWith("/recipe/saved/") && document.querySelector("#recipe")'));
  check('A URL alone opens a published recipe with no empty cooking controls',
    await ev(`!!document.querySelector('#recipe header a[href="http://example.org/pasta"]') && !document.querySelector('#start-cooking') && !document.querySelector('#steps').getClientRects().length`));
  const linkId = await ev('document.querySelector("#recipe").dataset.id');
  await goto('/', exists(favorite(linkId)));
  check('A link without a public preview appears in Recipes without an invented time',
    await ev(`!document.querySelector('article[data-id="${linkId}"]').innerText.includes('0 min')`));
  await goto('/recipe/new/', exists('[data-recipe-rows] [data-drag]'));
  check('The new recipe form has no id field and a close button', !(await ev(exists('input[name="id"]'))) && (await ev(exists('a[aria-label="Close editor"]'))));

  await ev(`(() => {

    const form = document.querySelector('form.kk-form[action="/api/recipes"]');

    form.querySelector('input[name="name"]').value = 'Café Crème Toast';

    form.querySelector('textarea[name="ingredients"]').value = 'bread';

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

  const savedPage = await (await worker.fetch('/recipe/saved/cafe-creme-toast/')).text();

  check('Saving makes the id from the name and keeps the dragged step order', savedPage.includes('Café Crème Toast') && savedPage.indexOf('C third') > 0 && savedPage.indexOf('C third') < savedPage.indexOf('A first'), String(savedPage.length));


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
