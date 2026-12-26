// Headless-Chrome check of the Week page and the Plan sheet on recipe cards, against the built site.
// Run: npm run e2e, or npm test && node e2e/week.e2e.mjs   (the page believes it is Thursday 29 Oct 2026)
import { startHarness } from './harness.mjs';

const h = await startHarness();
const { ev, check, goto, text, visible, click, sleep, waitFor, rect } = h;
const MON = '2026-10-26', TUE = '2026-10-27', WED = '2026-10-28', THU = '2026-10-29', FRI = '2026-10-30', SAT = '2026-10-31', SUN = '2026-11-01';
const row = (day) => `#week-list li[data-day="${day}"]`;
const dinner = (day) => `${row(day)} [data-meal="dinner"]`;
const name = (day) => text(`${dinner(day)} [data-role="name"]`);
const saved = async () => JSON.parse((await ev("localStorage.getItem('kk:week-plan')")) ?? 'null');
const addFor = async (day, recipe) => {
  // an empty dinner slot has "+ Add dinner"; tapping a dinner's name opens the same sheet to change it
  await click(`${dinner(day)} [data-role="add"], ${dinner(day)} [data-role="change"]`);
  await sleep(450); // the sheet slides up
  await click(`#add-sheet button[data-id="${recipe}"]`);
  await sleep(150);
};
try {
  // 1. the week view: Monday to Sunday of the phone's week, today marked, every day empty to start
  await goto('/week/');
  check('header includes the calendar year', (await text('#week-range')) === 'Oct 26 – Nov 1, 2026', await text('#week-range'));
  const days = await ev("[...document.querySelectorAll('#week-list li')].map((li) => li.dataset.day)");
  check('seven rows, Monday 26 Oct to Sunday 1 Nov', JSON.stringify(days) === JSON.stringify([MON, TUE, WED, THU, FRI, SAT, SUN]), JSON.stringify(days));
  check('only Thursday is marked as today', (await ev("[...document.querySelectorAll('#week-list li[data-today]')].map((li) => li.dataset.day).join()")) === THU);
  check('every empty day offers "+ Add a dinner" with a target at least 44px tall', await ev(`[...document.querySelectorAll('#week-list [data-role="add"]')].length === 7 && [...document.querySelectorAll('#week-list [data-role="add"]')].every((b) => b.textContent.trim() === '+ Add a dinner' && b.getBoundingClientRect().height >= 44)`));
  check('the page does not scroll sideways at 390px', await ev('document.documentElement.scrollWidth <= innerWidth'));
  check('today is named with the date', (await text(`${row(THU)} [aria-current=\"date\"]`)) === 'Thu Oct 29 · Today');
  await click('#week-prev');
  check('Previous goes to last week, with no today highlight', await waitFor(`document.querySelector('#week-title')?.textContent === 'Last week' && !document.querySelector('[data-today]')`));
  await click('#week-today');
  check('Today returns to this week', await waitFor(`document.querySelector('[data-today]')?.dataset.day === '${THU}'`));
  await click('#week-next');
  check('Next goes forward seven days', await waitFor(`document.querySelector('#week-title')?.textContent === 'Next week' && !!document.querySelector('[data-day=\"2026-11-02\"]')`));
  await click('#week-today');
  await waitFor(`document.querySelector('[data-today]')?.dataset.day === '${THU}'`);

  // 2. planning from the week: Add a dinner opens the recipe sheet for that day
  await click(`${dinner(TUE)} [data-role="add"]`);
  await sleep(450);
  check('Add a dinner names the weekday and date', (await ev("document.querySelector('#add-sheet').open")) && (await text('#add-title')) === 'Dinner for Tuesday, Oct 27', await text('#add-title'));
  check('every recipe row in the sheet is at least 44px tall', await ev("[...document.querySelectorAll('#add-sheet [data-id]')].every((b) => b.getBoundingClientRect().height >= 44)"));
  const search = (value) => ev(`(() => { const input = document.querySelector('#dinner-search'); input.value = ${JSON.stringify(value)}; input.dispatchEvent(new Event('input')); })()`);
  await search('No such soup');
  check('an empty search has an explanation', await visible('#dinner-empty'));
  await search('  SOUP ');
  check('filtering by name leaves the matching recipe available', !(await visible('#dinner-empty')) && await visible('#add-sheet [data-id=\"example-3\"]') && !(await visible('#add-sheet [data-id=\"example-1\"]')));
  await click('#add-sheet button[data-id="example-3"]');
  await sleep(200);
  check('picking a recipe closes the sheet and the dinner shows on Tuesday', !(await ev("document.querySelector('#add-sheet').open")) && (await name(TUE)) === 'Tomato Soup', await name(TUE));
  const s1 = await saved();
  check('it is saved under the one key kk:week-plan with a time', s1?.v === 1 && s1.entries[TUE]?.recipeId === 'example-3' && typeof s1.entries[TUE].at === 'number', JSON.stringify(s1));
  check('the Remove button is an icon: named "Remove <dish> from <day>", no visible word, no title, a hidden svg, outlined, a box of at least 44 by 44', await ev(`(() => { const b = document.querySelector('${dinner(TUE)} button[aria-label^="Remove "]'); const r = b.getBoundingClientRect(); const v = b.querySelector('svg'); return b.getAttribute('aria-label') === 'Remove Tomato Soup from Tuesday' && !b.hasAttribute('title') && b.textContent.trim() === '' && !!v && v.getAttribute('aria-hidden') === 'true' && r.height >= 44 && r.width >= 44 && getComputedStyle(b).borderTopWidth !== '0px'; })()`), JSON.stringify(await rect(`${row(TUE)} button[aria-label^="Remove "]`)));

  // 3. repeats: the same recipe can be planned for more than one date
  await addFor(THU, 'example-3');
  check('Thursday has the same dinner as Tuesday', (await name(THU)) === 'Tomato Soup' && (await name(TUE)) === 'Tomato Soup');
  check('the live region names the new dinner', (await text('#week-live')) === 'Planned Tomato Soup on Thursday.', await text('#week-live'));
  check('the other dinner stays saved', (await saved()).entries[TUE]?.recipeId === 'example-3');
  const tonight = () => ev(`document.querySelector('[data-tab=\"tonight\"]').getAttribute('href')`);
  check('Tonight updates without a reload', (await tonight()) === '/recipe/example-3/');

  // 4. replacing: planning another recipe on a day that has a dinner replaces it
  await addFor(THU, 'example-1');
  check('a day that has a dinner is replaced (one dinner per day)', (await name(THU)) === 'Weeknight Pasta' && (await ev(`document.querySelectorAll('${dinner(THU)} [data-role="name"]').length`)) === 1);
  check('the row says "Replaced Tomato Soup"', (await text(`${dinner(THU)} [data-role="note"]`)) === 'Replaced Tomato Soup', await text(`${dinner(THU)} [data-role="note"]`));
  check('Tonight follows the replacement', (await tonight()) === '/recipe/example-1/');
  await click('#undo-button');
  check('Undo restores the previous recipe in Week and Tonight', (await name(THU)) === 'Tomato Soup' && (await tonight()) === '/recipe/example-3/');
  await addFor(THU, 'example-1');

  check('tapping a dinner is a 44px-tall button that opens the sheet to change it', await ev(`(() => { const b = document.querySelector('${dinner(THU)} [data-role="change"]'); return !!b && b.getBoundingClientRect().height >= 44 && b.getAttribute('aria-label') === 'Change the dinner on Thursday'; })()`));

  // 5. planned dinners survive closing and reopening; the notes do not
  await goto('/week/');
  check('after a reload Thursday still has its dinner and the note is gone', (await name(THU)) === 'Weeknight Pasta' && !(await ev(`!!document.querySelector('${dinner(THU)} [data-role="note"]')`)));
  // 6. swipe: half way reveals a red Remove, a long swipe stretches to "Release to remove", a tap on Remove removes once
  const card = `${dinner(THU)} [data-role="card"]`, reveal = `${dinner(THU)} [data-role="reveal"]`;
  const swipeY = async () => { const r = await rect(card); return r.y + r.h / 2; };
  const left = async () => (await rect(card)).x;
  const base = await left();
  const primary = await ev("(() => { const p = document.createElement('i'); p.style.background = 'var(--color-primary)'; document.body.append(p); const c = getComputedStyle(p).backgroundColor; p.remove(); return c; })()");
  let y = await swipeY();
  await h.drag(300, y, 300, y + 90);
  check('a vertical drag does not open anything', Math.abs((await left()) - base) < 2 && (await rect(reveal)).w < 2);
  await h.drag(340, y, 255, y); // 85px to the left, then let go
  const open = await left();
  check('a half swipe slides the card left and the red Remove shows', base - open >= 70 && (await rect(reveal)).w >= 70 && (await text(reveal)) === 'Remove', `${base - open}px, "${await text(reveal)}"`);
  check('the Remove icon button is still on screen after the swipe, left of the red area', await ev(`(() => { const b = document.querySelector('${card} button[aria-label^="Remove "]').getBoundingClientRect(); const v = document.querySelector('${reveal}').getBoundingClientRect(); return b.width >= 44 && b.height >= 44 && b.left >= 0 && b.right <= v.left + 0.5; })()`));
  check('the open row\'s icon button is named for its dish and day', (await ev(`document.querySelector('${card} button[aria-label^="Remove "]').getAttribute('aria-label')`)) === 'Remove Weeknight Pasta from Thursday');
  check('the revealed area is the primary red, with a Remove target at least 44px tall', (await ev(`getComputedStyle(document.querySelector('${reveal}')).backgroundColor`)) === primary && (await rect(reveal)).h >= 44);
  check('letting go there keeps it open and removes nothing', (await name(THU)) === 'Weeknight Pasta' && (await saved()).entries[THU].recipeId === 'example-1');
  await h.drag(255, y, 330, y); // a nudge to the right closes it
  y = await swipeY();
  const w = (await rect(`${dinner(THU)} .kk-week-swipe`)).w;
  const release = await h.drag(340, y, 340 - w * 0.75, y, { steps: 10, hold: true });
  check('a long swipe stretches the red area to "Release to remove"', (await text(reveal)) === 'Release to remove' && (await rect(reveal)).w > w * 0.55, `"${await text(reveal)}" ${(await rect(reveal)).w}`);
  check('nothing is removed until the finger lifts', (await name(THU)) === 'Weeknight Pasta');
  await release();
  check('lifting a long swipe removes the dinner', (await visible(`${dinner(THU)} [data-role="add"]`)) && !(await ev(`!!document.querySelector('${dinner(THU)} [data-role="name"]')`)));
  check('and Thursday is kept as a timestamped empty entry', (await saved()).entries[THU].recipeId === null);
  check('removing dinner immediately sends Tonight to Week', (await tonight()) === '/week/');
  await addFor(THU, 'example-1');
  y = await swipeY();
  await h.drag(340, y, 255, y);
  await click(reveal);
  check('tapping the red Remove removes it', !(await ev(`!!document.querySelector('${dinner(THU)} [data-role="name"]')`)));
  await addFor(THU, 'example-1');
  await ev("window.__writes = 0; const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'kk:week-plan') window.__writes++; return set.call(this, k, v); };");
  await ev(`(() => { const b = document.querySelector('${dinner(THU)} button[aria-label^="Remove "]'); b.click(); b.click(); b.click(); })()`);
  await sleep(300);
  check('three quick taps on Remove remove it once (one save)', (await ev('window.__writes')) === 1, String(await ev('window.__writes')));
  // 7. the Undo bar sits above the tab bar; Undo, a tap on nothing else, or 10 seconds, and it goes
  await addFor(THU, 'example-1');
  const dock = await rect('nav[aria-label="Main"]');
  const tabs = () => ev("[...document.querySelectorAll('nav[aria-label=\"Main\"] a')].map((a) => a.getAttribute('aria-current') === 'page' ? a.textContent.trim() : '').join('')");
  check('adding a dinner offers Undo that names it, and the tab bar stays with Week active', (await visible('#undo-bar')) && (await text('#undo-text')) === 'Planned Weeknight Pasta for Thu' && (await visible('nav[aria-label="Main"]')) && (await tabs()) === 'Week', await text('#undo-text'));
  await click('#undo-button');
  check('Undo after adding empties the day again, saved too', (await visible(`${dinner(THU)} [data-role="add"]`)) && !(await visible('#undo-bar')) && !(await saved()).entries[THU]?.recipeId);
  await addFor(THU, 'example-1');
  await click(`${dinner(THU)} button[aria-label^="Remove "]`);
  check('removing shows the Undo bar and keeps the tab bar', (await visible('#undo-bar')) && (await visible('nav[aria-label="Main"]')));
  check('the Undo bar says what came off which day', (await text('#undo-text')) === 'Took Weeknight Pasta off Thu', await text('#undo-text'));
  const bar = await rect('#undo-bar');
  check('the Undo bar is exactly the tab bar\'s height and sits right above it', Math.abs(bar.h - dock.h) < 1 && Math.abs(bar.y + bar.h - dock.y) < 1, `${bar.h} vs ${dock.h}, y ${bar.y} vs ${dock.y}`);
  check('the Undo button is at least 44px tall', (await rect('#undo-button')).h >= 44);
  await click('#undo-button');
  check('Undo puts the dinner back on the same day and the tab bar returns with Week still active', (await name(THU)) === 'Weeknight Pasta' && (await visible('nav[aria-label="Main"]')) && !(await visible('#undo-bar')) && (await tabs()) === 'Week');
  check('the restored dinner is saved, not just drawn', (await saved()).entries[THU].recipeId === 'example-1');
  await ev("window.__delays = []; const st = window.setTimeout; window.setTimeout = (fn, ms, ...a) => { window.__delays.push(ms); return st(fn, ms === 10000 ? 400 : ms, ...a); };");
  await click(`${dinner(THU)} button[aria-label^="Remove "]`);
  check('the Undo offer is set to last 10 seconds', (await ev('window.__delays.includes(10000)')) === true);
  await sleep(800);
  check('after the time runs out the tab bar is back, Week still active, and the dinner stays removed', (await visible('nav[aria-label="Main"]')) && !(await visible('#undo-bar')) && (await tabs()) === 'Week' && (await visible(`${dinner(THU)} [data-role="add"]`)));
  await addFor(THU, 'example-1');
  await click(`${dinner(THU)} button[aria-label^="Remove "]`);
  await addFor(SAT, 'example-2');
  const swapped = await text('#undo-text');
  check('planning something else swaps the removal offer for one about the new dinner', (await visible('#undo-bar')) && swapped.startsWith('Planned ') && swapped.endsWith(' for Sat'), swapped);
  await click('#undo-button');
  check('that Undo only takes the new dinner off, the removed one stays removed', (await visible(`${dinner(SAT)} [data-role="add"]`)) && (await visible(`${dinner(THU)} [data-role="add"]`)));
  // 8. when saving fails: banner, controls paused, the change waits for Retry
  await addFor(THU, 'example-1');
  await ev("window.__fail = true; const set2 = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (window.__fail && k === 'kk:week-plan') throw new Error('full'); return set2.call(this, k, v); };");
  await click(`${dinner(THU)} button[aria-label^="Remove "]`); // fails: the dinner is not removed, no Undo is offered
  check('a failed save explains how to retry without promising a save', (await visible('#week-unavailable')) && /Tap Retry/.test(await text('#week-unavailable p')), await text('#week-unavailable p'));
  check('a failed removal offers no Undo and the dinner is still shown', !(await visible('#undo-bar')) && (await visible('nav[aria-label="Main"]')) && (await name(THU)) === 'Weeknight Pasta');
  check('Retry is at least 44px tall', (await rect('#week-retry')).h >= 44);
  check('Add, change and Remove are paused while it is unavailable', await ev("[...document.querySelectorAll('#week-list button')].every((b) => b.disabled)"));
  await ev(`document.querySelector('${dinner(THU)} button[aria-label^="Remove "]').click()`);
  check('a paused Remove does nothing', (await name(THU)) === 'Weeknight Pasta');
  await ev('window.__fail = false');
  await click('#week-retry');
  await sleep(200);
  check('Retry saves the waiting removal, the banner goes and the controls come back', !(await visible('#week-unavailable')) && (await visible(`${dinner(THU)} [data-role="add"]`)) && (await saved()).entries[THU].recipeId === null && !(await ev("[...document.querySelectorAll('#week-list button')].some((b) => b.disabled)")));

  // 9. room at the bottom: with every day filled, the last day and the hint clear the tab bar and the Undo bar
  const seedAll = () => ev(`(() => { const at = Date.now(); const ids = ['example-1', 'example-2', 'example-3', 'example-4', 'example-5', 'example-6', 'example-1']; const days = ['${MON}', '${TUE}', '${WED}', '${THU}', '${FRI}', '${SAT}', '${SUN}']; localStorage.setItem('kk:week-plan', JSON.stringify({ v: 1, entries: Object.fromEntries(days.map((d, i) => [d, { recipeId: ids[i], at }])) })); })()`);
  await seedAll();
  await goto('/week/');
  const clearance = async (barSel) => {
    await ev('scrollTo(0, document.documentElement.scrollHeight)');
    await sleep(150);
    const bar = await rect(barSel), last = await rect(`${row(SUN)}`), hint = await rect('#week-list + p');
    return { gapRow: bar.y - (last.y + last.h), gapHint: bar.y - (hint.y + hint.h) };
  };
  const tabGap = await clearance('nav[aria-label="Main"]');
  const roomVar = await ev("document.documentElement.style.getPropertyValue('--kk-stack-height')");
  check('after load the stack-height variable is set to a non-zero value', /^[\d.]+px$/.test(roomVar) && parseFloat(roomVar) > 0, roomVar);
  check('and it matches the real bottom stack', Math.abs(parseFloat(roomVar) - (await rect('#bottom-stack')).h) <= 1, roomVar);
  check('all seven dinners are filled for the room check', (await ev(`document.querySelectorAll('#week-list [data-meal="dinner"] [data-role="name"]').length`)) === 7);
  check('scrolled to the bottom, Sunday ends at least 8px above the tab bar', tabGap.gapRow >= 8, JSON.stringify(tabGap));
  check('and the hint line ends above the tab bar too', tabGap.gapHint >= 0, JSON.stringify(tabGap));
  await click(`${dinner(MON)} button[aria-label^="Remove "]`);
  const undoGap = await clearance('#undo-bar');
  check('with the Undo bar showing, Sunday ends at least 8px above it and the hint clears it', (await visible('#undo-bar')) && undoGap.gapRow >= 8 && undoGap.gapHint >= 0, JSON.stringify(undoGap));

  await seedAll();
  await goto('/week/');
  await ev("const set3 = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'kk:week-plan') throw new Error('full'); return set3.call(this, k, v); };");
  await click(`${dinner(MON)} button[aria-label^="Remove "]`);
  const bannerGap = await clearance('#bottom-stack');
  check('with the Week plan unavailable banner on top of the tab bar, Sunday and the hint still clear the whole bottom stack', (await visible('#week-unavailable')) && bannerGap.gapRow >= 8 && bannerGap.gapHint >= 0, JSON.stringify(bannerGap));

  // 10. empty days are one compact row: at least 44px tall and clearly shorter than a day with a dinner
  await goto('/week/');
  await ev(`localStorage.setItem('kk:week-plan', JSON.stringify({ v: 1, entries: { '${TUE}': { recipeId: 'example-3', at: Date.now() } } }))`);
  await goto('/week/');
  const filledH = (await rect(`${dinner(TUE)} [data-role="card"]`)).h, emptyH = (await rect(`${dinner(MON)} [data-role="add"]`)).h;
  check('an empty day is at least 44px tall', emptyH >= 44, String(emptyH));
  check('and clearly shorter than a day with a dinner (under 80% of it)', emptyH < filledH * 0.8, `${emptyH} vs ${filledH}`);
  // 11. desktop width: the icon button keeps its 44 by 44 box, sits at the right end of the card and shows a focus ring from the keyboard
  await h.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await goto('/week/');
  const rm = `${dinner(TUE)} button[aria-label^="Remove "]`;
  const box = await rect(rm), cardBox = await rect(`${dinner(TUE)} [data-role="card"]`);
  const nameBox = await rect(`${dinner(TUE)} [data-role="change"]`);
  check('the dinner name has the width of its day below the thumbnail and Remove button',
    nameBox.w >= cardBox.w - 24 && nameBox.y >= box.y + box.h, JSON.stringify({ nameBox, cardBox, box }));
  check('on desktop the Remove icon button is at least 44 by 44 and the page does not scroll sideways', box.w >= 44 && box.h >= 44 && (await ev('document.documentElement.scrollWidth <= innerWidth')), JSON.stringify(box));
  check('and it sits inside its card', box.x >= cardBox.x && box.y >= cardBox.y && box.x + box.w <= cardBox.x + cardBox.w && box.y + box.h <= cardBox.y + cardBox.h, JSON.stringify({ box, cardBox }));
  await ev(`document.querySelector('${dinner(TUE)} [data-role="change"]').focus()`);
  for (let i = 0; i < 4 && !(await ev(`document.activeElement === document.querySelector('${rm}')`)); i++) {
    await h.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await h.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await sleep(80);
  }
  check('Tab from the dinner name reaches the Remove icon button, and it shows a visible focus ring', await ev(`(() => { const b = document.querySelector('${rm}'); const c = getComputedStyle(b); return document.activeElement === b && b.matches(':focus-visible') && c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) >= 2; })()`));

  await h.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 2, mobile: true });
  await addFor(WED, 'example-4');
  await ev("document.querySelector('#undo-text').textContent = 'Planned Slow Cooker Chicken with Lemon and Garden Vegetables for Wed'");
  const message = await rect('#undo-text');
  const addIcon = await rect('[data-tab="add"] span');
  check('a wrapped confirmation stays above Add on narrow phones',
    (await visible('#undo-bar')) && message.y + message.h <= addIcon.y && message.y >= (await rect('#undo-bar')).y,
    JSON.stringify({ message, addIcon }));
  check('a confirmation that fits adds no tab stop', await ev("document.querySelector('#undo-text').tabIndex < 0"));
  await ev("document.querySelector('#undo-text').textContent = 'Planned ' + 'long name '.repeat(100) + 'for Wed'");
  const undo = await rect('#undo-button');
  check('a very long confirmation keeps Undo visible and usable',
    undo.y >= 0 && undo.y + undo.h <= addIcon.y && undo.h >= 44 && undo.w >= 44, JSON.stringify(undo));
  check('a scrollable confirmation can be reached with the keyboard',
    await waitFor("document.querySelector('#undo-text').tabIndex === 0", 600));
} catch (e) {
  h.results.push({ name: 'script ran to the end', ok: false, detail: String(e?.message ?? e) });
} finally {
  await h.finish();
}
