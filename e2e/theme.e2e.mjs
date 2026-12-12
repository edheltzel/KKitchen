// Headless-Chrome check of the Light / Dark / Auto theme picker: the choice carries to the next page,
// and Auto drops it so the page follows the phone again.
// Run: rm -rf dist && npm run build:fixture && timeout 40 node e2e/theme.e2e.mjs
import { startHarness } from './harness.mjs';

const h = await startHarness({ scheme: 'light' });
const { ev, check, goto, send } = h;
const settle = () => new Promise((r) => setTimeout(r, 700));
const state = () => ev(`JSON.stringify({ theme: document.documentElement.dataset.theme ?? null, bg: getComputedStyle(document.body).backgroundColor, scheme: document.querySelector('meta[name="color-scheme"]').content, bar: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.content), chosen: [...document.querySelectorAll('[data-theme-choice]:checked')].map((b) => b.value), icon: document.querySelector('#theme-picker summary')?.dataset.themeNow, open: document.querySelector('#theme-picker')?.open, corner: (() => { const r = document.querySelector('#theme-picker summary')?.getBoundingClientRect(); if (!r) return false; return r.right > innerWidth - 40 && r.top < 80; })() })`).then(JSON.parse);
const DARK_BG = 'rgb(51, 37, 27)', LIGHT_BG = 'rgb(250, 246, 239)';
const tap = async (sel) => {
  const { x, y } = await ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
};
const key = async (name, code) => {
  for (const type of ['rawKeyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: name, code: name, windowsVirtualKeyCode: code });
  await new Promise((r) => setTimeout(r, 150));
};
const focused = () => ev("document.activeElement.dataset.themeChoice ?? (document.activeElement.matches('#theme-picker summary') ? 'summary' : document.activeElement.tagName)");
try {
  await goto('/');
  let s = await state();
  check('Auto is the default and follows a light phone', s.theme === null && s.bg === LIGHT_BG && s.chosen.join() === 'auto' && s.icon === 'auto', JSON.stringify(s));
  check('the theme button sits in the top right corner, menu closed', s.corner && !s.open, JSON.stringify(s));
  await tap('#theme-picker summary');
  check('tapping the theme button opens the Light / Dark / Auto menu', await ev(`document.querySelector('#theme-picker').open && document.querySelector('[data-theme-choice="dark"]').getBoundingClientRect().height > 0`));
  await tap('#theme-picker label:has([data-theme-choice="dark"])');
  await settle();
  check('tapping Dark closes the menu and puts focus back on the theme button', (await focused()) === 'summary');
  s = await state();
  check('Dark turns the page dark and marks Dark', s.theme === 'kk-dark' && s.bg === DARK_BG && s.chosen.join() === 'dark' && s.icon === 'dark' && !s.open, JSON.stringify(s));
  await goto('/week/');
  s = await state();
  check('Dark carries to the next page, browser bar and color-scheme included', s.theme === 'kk-dark' && s.bg === DARK_BG && s.scheme === 'dark' && s.bar.every((c) => c === '#33251B'), JSON.stringify(s));
  await goto('/');
  await ev(`document.querySelector('[data-theme-choice="light"]').click()`);
  await settle();
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  s = await state();
  check('Light stays light on a dark phone', s.theme === 'kk-light' && s.bg === LIGHT_BG, JSON.stringify(s));
  await ev(`document.querySelector('[data-theme-choice="auto"]').click()`);
  await settle();
  s = await state();
  check('Auto clears the choice and follows the dark phone', s.theme === null && s.bg === DARK_BG && s.scheme === 'light dark' && (await ev("localStorage.getItem('kk-theme')")) === null, JSON.stringify(s));
  await goto('/');
  await tap('#theme-picker summary');
  await key('Tab', 9);
  const start = await focused();
  await key('ArrowUp', 38);
  await key('ArrowUp', 38);
  await settle();
  s = await state();
  check('arrow keys walk Auto, Dark, Light with the menu open and focus kept in it', start === 'auto' && s.open && (await focused()) === 'light' && s.theme === 'kk-light', JSON.stringify({ start, ...s }));
  await key('Escape', 27);
  check('Escape closes the menu and returns focus to the theme button', !(await state()).open && (await focused()) === 'summary');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await ev(`window.__vt = 0; const vt = document.startViewTransition.bind(document); document.startViewTransition = (cb) => { window.__vt++; return vt(cb); }; document.querySelector('[data-theme-choice="dark"]').click()`);
  await settle();
  check('switching the theme plays a circular reveal from the button (a view transition)', (await ev('window.__vt')) === 1 && (await state()).theme === 'kk-dark');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await ev(`window.__vt = 0; document.querySelector('[data-theme-choice="light"]').click()`);
  s = await state();
  check('with reduced motion the theme switches at once, no reveal', (await ev('window.__vt')) === 0 && s.theme === 'kk-light' && s.bg === LIGHT_BG, JSON.stringify(s));
  await ev(`document.querySelector('[data-theme-choice="auto"]').click()`);
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await goto('/week/');
  s = await state();
  check('Auto carries to the next page', s.theme === null && s.bg === DARK_BG, JSON.stringify(s));
} catch (e) {
  check('e2e did not crash: ' + e.message, false);
}
await h.finish();
