// Headless-Chrome checks of structure, focus and haptics on Week, Favorites and Cook mode from the usability audit
// (docs/plans/2026-12-08-usability-audit.md).
// Run: npm run build:fixture && node e2e/a11y-pages.e2e.mjs   (the page believes it is Thursday 29 Oct 2026)
import { startHarness } from './harness.mjs';

const h = await startHarness();
const { ev, check, goto, click, sleep, send, waitFor } = h;
const TUE = '2026-10-27';
const press = async (key, code, keyCode, text) => {
  await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, code, windowsVirtualKeyCode: keyCode, ...(text ? { text, unmodifiedText: text } : {}) });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode });
  await sleep(80);
};
const enter = () => press('Enter', 'Enter', 13, '\r');
const stubVibrate = "window.__vib = []; Object.defineProperty(Navigator.prototype, 'vibrate', { configurable: true, value: (p) => { window.__vib.push(p); return true; } }); 0";

try {
  await goto('/favorites/');
  const tabs = await ev("(() => { const l = document.querySelector('#lists'); if (!l) return 'no #lists'; if (l.getAttribute('role') !== 'tablist') return 'ok'; const kids = [...l.children]; return kids.every((k) => k.getAttribute('role') === 'tab' && k.hasAttribute('aria-selected')) ? 'ok' : kids.map((k) => k.tagName + ' role=' + k.getAttribute('role')).join(', '); })()");
  check('F1 the Favorites list switch is a valid tablist: every child is role=tab with aria-selected', tabs === 'ok', tabs);
  if (tabs === 'ok' && (await ev("document.querySelector('#lists').getAttribute('role')")) === 'tablist') {
    await ev("document.querySelector('#lists [aria-selected=\"true\"]').focus()");
    const before = await ev('document.activeElement.textContent.trim()');
    await press('ArrowRight', 'ArrowRight', 39);
    check('F1 arrow keys move between the Favorites tabs', (await ev('document.activeElement.textContent.trim()')) !== before);
  }

  await goto('/cook/example-1/');
  check('C1 cook mode has exactly one h1', (await ev("document.querySelectorAll('h1').length")) === 1, String(await ev("document.querySelectorAll('h1').length")));

  await goto('/week/');
  check('T1 the Earlier link is a 44px tall target', (await ev("document.querySelector('#week-prev').getBoundingClientRect().height")) >= 44, String(await ev("Math.round(document.querySelector('#week-prev').getBoundingClientRect().height)")));
  await ev(stubVibrate);
  await ev(`document.querySelector('#week-list li[data-day="${TUE}"] [data-role="add"]').focus()`);
  await enter();
  await waitFor("document.querySelector('#add-sheet').open");
  await sleep(350);
  await ev("document.querySelector('#add-sheet button[data-id]').focus()");
  await enter();
  await waitFor("!document.querySelector('#add-sheet').open", 2000);
  await sleep(300);
  const where = await ev(`(() => { const e = document.activeElement; if (!e || e === document.body) return 'body'; return e.closest('#week-list li[data-day="${TUE}"]') ? 'tuesday' : (e.id || e.tagName); })()`);
  check('W1 after picking a dinner with the keyboard, focus lands on that day, not <body>', where === 'tuesday', where);
  check('K1 adding a dinner on Week gives a haptic tap', (await ev('window.__vib.splice(0).length')) > 0);
  await click(`#week-list li[data-day="${TUE}"] [data-role="remove"]`);
  await sleep(300);
  check('K1 removing a dinner on Week gives a haptic tap', (await ev('window.__vib.splice(0).length')) > 0);
  const removedFocus = await ev("document.activeElement === document.body ? 'body' : (document.activeElement.id || document.activeElement.dataset.role || document.activeElement.tagName)");
  check('W1 after Remove, focus stays on the page instead of falling to <body>', removedFocus !== 'body', removedFocus);

} catch (error) {
  check('the Week, Favorites and Cook checks ran to the end', false, error.stack);
} finally {
  await h.finish();
}
