// Headless-Chrome checks of the Undo bar and haptics from the usability audit (docs/plans/2026-12-08-usability-audit.md).
// Run: npm run build:fixture && node e2e/a11y-undo.e2e.mjs   (the page believes it is Thursday 29 Oct 2026)
import { startHarness } from './harness.mjs';

const h = await startHarness();
const { ev, check, goto, click, choose, sleep, send, waitFor, visible } = h;
const card = (id) => `#recipe-grid [data-id="${id}"]`;
const press = async (key, code, keyCode, text) => {
  await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, code, windowsVirtualKeyCode: keyCode, ...(text ? { text, unmodifiedText: text } : {}) });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode });
  await sleep(80);
};
const enter = () => press('Enter', 'Enter', 13, '\r');
const focused = () => ev("document.activeElement === document.body || !document.activeElement ? 'body' : (document.activeElement.id || document.activeElement.dataset.role || document.activeElement.tagName)");
const stubVibrate = "window.__vib = []; Object.defineProperty(Navigator.prototype, 'vibrate', { configurable: true, value: (p) => { window.__vib.push(p); return true; } }); 0";
const vibrations = () => ev('window.__vib.splice(0).length');
const renderedLiveRegions = "[...document.querySelectorAll('[role=status],[role=alert],[aria-live]')].filter((e) => !e.closest('[hidden]') && getComputedStyle(e).display !== 'none')";
const planWithKeyboard = async (id) => {
  await ev(`document.querySelector('${card(id)} [data-role="plan"]').focus()`);
  await enter();
  await waitFor("document.querySelector('#plan-sheet').open");
  await sleep(350);
  await ev("document.querySelector('#plan-sheet button[data-slot=\"1\"]').focus()");
  await enter();
  await waitFor("!document.querySelector('#plan-sheet').open", 2000);
  await waitFor("!document.querySelector('#undo-bar').hidden", 2000);
};

try {
  await goto('/');
  await ev(stubVibrate);
  await ev(`window.__before = new Set(${renderedLiveRegions}); 0`);
  await planWithKeyboard('example-3');
  check('U3 the Undo offer is spoken by a live region that was already on the page before the plan', await ev(`[...window.__before].some((e) => e.textContent.includes('planned for'))`), await ev(`${renderedLiveRegions}.map((e) => (e.id || e.tagName) + ': ' + e.textContent.trim().slice(0, 60)).join(' | ')`));
  await vibrations();
  await ev("document.querySelector('#undo-button').focus()");
  await enter();
  await sleep(300);
  check('U1 after Undo with the keyboard, focus stays on the page instead of falling to <body>', (await focused()) !== 'body', await focused());
  check('K1 Undo gives a haptic tap', (await vibrations()) > 0);

  await goto('/');
  await ev(stubVibrate);
  await choose('[data-me]', 'ed');
  await vibrations();
  await click(`${card('example-1')} [data-rating="loved"]`);
  check('K1 rating Loved it gives a haptic tap', (await vibrations()) > 0);

  await planWithKeyboard('example-2');
  const motion = await ev("(() => { const s = getComputedStyle(document.querySelector('#undo-bar')); const t = Math.max(...s.transitionDuration.split(',').map(parseFloat), ...s.animationDuration.split(',').map(parseFloat)); return t; })()");
  check('M1 the Undo bar slides or fades in over 150 to 250 ms', motion >= 0.15 && motion <= 0.25, `${motion}s`);

  await ev("document.querySelector('#undo-button').focus()");
  await sleep(11000);
  check('U2 the Undo bar stays while its button has keyboard focus, past the 10 s timeout', await visible('#undo-bar'));

  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await goto('/');
  await planWithKeyboard('example-4');
  const reduced = await ev("(() => { const s = getComputedStyle(document.querySelector('#undo-bar')); return Math.max(...s.transitionDuration.split(',').map(parseFloat), ...s.animationDuration.split(',').map(parseFloat)); })()");
  check('M1 with reduced motion the Undo bar appears without moving', reduced <= 0.01, `${reduced}s`);
} catch (error) {
  check('the Undo and haptics checks ran to the end', false, error.stack);
} finally {
  await h.finish();
}
