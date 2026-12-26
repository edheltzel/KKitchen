// Headless-Chrome check of the Plan button and day picker on the Recipes page (the page thinks it is Thursday 29 Oct 2026).
// Run: npm run e2e, or npm test && node e2e/plan.e2e.mjs
import { startHarness, PHONE_HEIGHT } from './harness.mjs';

const h = await startHarness();
const { ev, check, goto, text, visible, click, choose, sleep, rect } = h;
const TUE = '2026-10-27', THU = '2026-10-29';
const saved = async () => JSON.parse((await ev("localStorage.getItem('kk:week-plan')")) ?? 'null');
const card = (id) => `#recipe-grid [data-id="${id}"]`;
const status = (id) => text(`${card(id)} [data-role="plan-status"]`);
const plan = async (id, slot) => {
  await click(`${card(id)} [data-role="plan"]`);
  await sleep(450);
  await click(`#plan-sheet button[data-slot="${slot}"]`);
  await sleep(650);
};
try {
  await goto('/');
  check('every card has a Plan button at least 44px tall', await ev(`[...document.querySelectorAll('#recipe-grid [data-role="plan"]')].length === 6 && [...document.querySelectorAll('#recipe-grid [data-role="plan"]')].every((b) => b.getBoundingClientRect().height >= 44 && b.textContent.trim() === 'Plan')`));
  const cardLayout = await ev(`(() => [...document.querySelectorAll('#recipe-grid > article')].map((a) => {
    const ratings = a.querySelector('.join').getBoundingClientRect();
    const plan = a.querySelector('[data-role="plan"]').getBoundingClientRect();
    const body = a.querySelector('.card-body');
    const style = getComputedStyle(body);
    const contentWidth = body.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return { card: a.dataset.id, gap: plan.top - ratings.bottom, left: plan.left - ratings.left, width: plan.width, contentWidth };
  }))()`);
  const misplacedPlan = cardLayout.find(({ gap, left, width, contentWidth }) => gap < 0 || gap >= 16 || Math.abs(left) >= 1 || Math.abs(width - contentWidth) >= 1);
  check('on every card Plan spans the card content below the entire rating group', cardLayout.length > 0 && !misplacedPlan, JSON.stringify(misplacedPlan));
  check('the filter tray is still the first dialog', (await ev("document.querySelector('dialog').id")) === 'filter-tray');
  const historyBefore = await ev('history.length');

  await click(`${card('example-3')} [data-role="plan"]`);
  await sleep(450);
  check('Plan opens the day picker for that recipe', (await ev("document.querySelector('#plan-sheet').open")) && (await text('#plan-title')) === 'Plan Example recipe: Tomato Soup', await text('#plan-title'));
  const labels = await ev("[...document.querySelectorAll('#plan-sheet [data-role=\"day-label\"]')].map((s) => s.textContent)");
  check('seven days with dates from the phone calendar', labels.length === 7 && labels[0] === 'Monday, Oct 26' && labels[3] === 'Thursday, Oct 29' && labels[6] === 'Sunday, Nov 1', JSON.stringify(labels));
  check('every day is a button at least 44px tall', await ev("[...document.querySelectorAll('#plan-sheet button[data-slot]')].every((b) => b.getBoundingClientRect().height >= 44)"));
  check('an empty week says every day is free; today is named', (await ev("[...document.querySelectorAll('#plan-sheet [data-role=\"day-status\"]')].map((s) => s.textContent).join('|')")) === 'Free|Free|Free|Free (today)|Free|Free|Free');
  await click('#plan-sheet button[data-slot="1"]');
  await sleep(100);
  check('the picked day turns solid with a check and says Planned while the sheet stays a moment', (await ev("document.querySelector('#plan-sheet').open")) && (await ev("document.querySelector('#plan-sheet button[data-slot=\"1\"]').dataset.picked")) === 'on' && (await text('#plan-sheet button[data-slot="1"] [data-role="day-status"]')) === 'Planned');
  await sleep(550);
  check("a bar takes the tab bar's place and says what was planned, with Undo", (await visible('#undo-bar')) && (await text('#undo-text')) === 'Tomato Soup planned for Tuesday', await text('#undo-text'));
  check('picking Tuesday closes the sheet, saves it, and the card says where it is', !(await ev("document.querySelector('#plan-sheet').open")) && (await saved()).entries[TUE].recipeId === 'example-3' && (await status('example-3')) === 'On Tue', await status('example-3'));
  const ratingTop = async (id) => (await rect(`${card(id)} .join`)).y;
  check('a plan note keeps neighboring rating controls aligned', Math.abs(await ratingTop('example-3') - await ratingTop('example-4')) < 1);
  check('planning does not change the address or add a Back step', (await ev('location.search')) === '' && (await ev('history.length')) === historyBefore);

  await click(`${card('example-1')} [data-role="plan"]`);
  await sleep(450);
  check('the picker warns that a taken day is replaced', (await text('#plan-sheet button[data-slot="1"] [data-role="day-status"]')) === 'Replaces Tomato Soup');
  await click('#plan-sheet button[data-slot="1"]');
  await sleep(650);
  check('planning on a taken day replaces it: one dinner per day', (await saved()).entries[TUE].recipeId === 'example-1' && (await status('example-3')) === '' && (await status('example-1')).startsWith('On Tue. Replaced Tomato Soup'), await status('example-1'));

  await click(`${card('example-1')} [data-role="plan"]`);
  await sleep(450);
  check('planning another day does not move the original', (await text('#plan-sheet button[data-slot="3"] [data-role="day-status"]')) === 'Free (today)');
  check('the day it is on says "Planned here"', (await text('#plan-sheet button[data-slot="1"] [data-role="day-status"]')) === 'Planned here');
  await click('#plan-sheet button[data-slot="3"]');
  await sleep(650);
  check('today and Tuesday both have pasta', (await status('example-1')) === 'On Tue, Thu' && (await saved()).entries[TUE].recipeId === 'example-1' && (await saved()).entries[THU].recipeId === 'example-1', await status('example-1'));
  const tonight = () => ev(`document.querySelector('[data-tab="tonight"]').getAttribute('href')`);
  check('the bar and Tonight both reflect the added day', (await text('#undo-text')).endsWith('planned for Thursday') && (await tonight()) === '/recipe/example-1/');
  await click('#undo-button');
  await sleep(200);
  check('Undo clears Thursday and Tonight, leaving Tuesday alone', (await saved()).entries[TUE].recipeId === 'example-1' && (await saved()).entries[THU].recipeId === null && (await status('example-1')) === 'On Tue' && (await tonight()) === '/week/', await status('example-1'));
  await plan('example-1', 3);
  await click(`${card('example-1')} [data-role="plan"]`);
  await click('#plan-next');
  check('next Monday is available in the picker', (await text('#plan-sheet button[data-slot="0"] [data-role="day-label"]')) === 'Monday, Nov 2');
  await click('#plan-sheet button[data-slot="0"]');
  await sleep(500);
  check('next Monday is saved without changing Tonight', (await saved()).entries['2026-11-02'].recipeId === 'example-1' && (await tonight()) === '/recipe/example-1/');

  await goto('/week/');
  check('the Week page shows the same plan', (await text('#week-list li[data-day="2026-10-29"] [data-role="name"]')) === 'Weeknight Pasta');
  await goto('/');
  check('after closing and reopening, the cards show both weeks', (await status('example-1')) === 'On Tue, Thu, next Mon', await status('example-1'));

  await ev("window.__fail = true; const set2 = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (window.__fail && k === 'kk:week-plan') throw new Error('full'); return set2.call(this, k, v); };");
  await plan('example-4', 5);
  check('a failed save shows Retry, pauses Plan and offers no Undo', (await visible('#week-unavailable')) && /Tap Retry/.test(await text('#week-unavailable p')) && !(await visible('#undo-bar')) && (await ev("[...document.querySelectorAll('[data-role=\"plan\"]')].every((b) => b.disabled)")));
  check('Retry is at least 44px tall', (await rect('#week-retry')).h >= 44);
  const planHit = await ev(`(() => {
    const plan = document.querySelector('[data-role="plan"]');
    plan.scrollIntoView({ block: 'center' });
    const r = plan.getBoundingClientRect();
    return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('a, button')?.tagName;
  })()`);
  check('a disabled Plan target never opens the underlying recipe link', planHit === 'BUTTON', planHit);
  await ev('window.__fail = false');
  await click('#week-retry');
  await sleep(200);
  check('Retry saves the waiting change and the banner goes', !(await visible('#week-unavailable')) && (await saved()).entries['2026-10-31'].recipeId === 'example-4' && (await status('example-4')) === 'On Sat', await status('example-4'));

  // both banners at once (storage blocked for ratings and the week plan): the stack must not cover the last card
  await choose('[data-me]', 'ed');
  await ev("window.__rfail = true; const set4 = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (window.__rfail && k === 'kk:ratings') throw new Error('full'); return set4.call(this, k, v); }; window.__fail = true;");
  await plan('example-5', 4);
  await click(`${card('example-2')} [data-rating]`);
  await sleep(200);
  check('both the Week plan and the Ratings banner show together', (await visible('#week-unavailable')) && (await visible('#ratings-unavailable')));
  await ev('scrollTo(0, document.documentElement.scrollHeight)');
  await sleep(150);
  const stackTop = (await rect('#bottom-stack')).y;
  const lastCard = await ev("(() => { const c = [...document.querySelectorAll('#recipe-grid > *')].filter((e) => e.getBoundingClientRect().height > 0); const r = c[c.length - 1].getBoundingClientRect(); return { bottom: r.bottom }; })()");
  check('scrolled to the bottom, the last card ends above the two banners and the bars', lastCard.bottom <= stackTop, `${lastCard.bottom} vs ${stackTop}`);
  check('the two banners together do not take over the screen (stack under 40% of the height)', (await rect('#bottom-stack')).h < PHONE_HEIGHT * 0.4, String((await rect('#bottom-stack')).h));
  await ev('window.__rfail = false; window.__fail = false');
  await click('#week-retry');
  await click('#ratings-retry');
  await sleep(250);
  check('Retry on both clears both banners', !(await visible('#week-unavailable')) && !(await visible('#ratings-unavailable')));
} catch (e) {
  h.results.push({ name: 'script ran to the end', ok: false, detail: String(e?.message ?? e) });
} finally {
  await h.finish();
}
