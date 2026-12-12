// Headless-Chrome checks of hover (computer) and pressed (phone) states from the usability audit
// (docs/plans/2026-12-08-usability-audit.md). Every key control must look different when the mouse is over it
// and when a finger is down on it.
// Run: npm run build:fixture && node e2e/a11y-states.e2e.mjs
import { startHarness, PHONE_WIDTH, PHONE_HEIGHT } from './harness.mjs';

const h = await startHarness();
const { ev, check, goto, send } = h;
const pages = [
  ['/', ['#recipe-grid [data-rating]', '#recipe-grid [data-role="plan"]', '[data-me]', '#theme-picker summary', '#bottom-stack nav a']],
  ['/recipe/example-1/', ['#back', '#recipe label:has(input[type="checkbox"])']],
  ['/cook/example-1/', ['#exit', 'label:has(input[type="checkbox"])']],
  ['/week/', ['#week-list [data-role="add"]', '#week-prev']],
  ['/favorites/', ['#lists button']],
];
const look = (i) => `(() => {
  const e = document.querySelector('[data-state-probe="${i}"]');
  const s = getComputedStyle(e);
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const paint = (v) => { c.clearRect(0, 0, 1, 1); c.fillStyle = 'rgba(0,0,0,0)'; c.fillStyle = v; c.fillRect(0, 0, 1, 1); return c.getImageData(0, 0, 1, 1).data.join(','); };
  const shadow = /rgba?\\([^)]*,\\s*0\\)|\\/ 0\\)/.test(s.boxShadow) && !/rgba?\\([^)]*,\\s*0?\\.[1-9]|rgb\\(\\d/.test(s.boxShadow) ? 'none' : s.boxShadow;
  return [paint(s.backgroundColor), paint(s.color), paint(s.borderTopColor), shadow, s.outlineStyle === 'none' ? 'none' : s.outlineStyle + s.outlineWidth, s.textDecorationLine, s.transform, s.scale, s.translate.split(' ').some((v) => Math.abs(parseFloat(v)) >= 1) ? s.translate : 'none', s.opacity, s.filter].join('|');
})()`;
const statesFor = async (selectors, pseudo) => {
  const missing = [];
  await ev(`document.head.insertAdjacentHTML('beforeend', '<style>*, *::before, *::after { transition: none !important; }</style>')`);
  const count = await ev(`(() => { document.querySelectorAll('[data-state-probe]').forEach((e) => e.removeAttribute('data-state-probe')); let n = 0; for (const e of document.querySelectorAll(${JSON.stringify(selectors.join(','))})) { const r = e.getBoundingClientRect(); if (r.width && r.height) e.setAttribute('data-state-probe', n++); } return n; })()`);
  const { result } = await send('DOM.getDocument', { depth: -1 });
  for (let i = 0; i < count; i++) {
    const { result: q } = await send('DOM.querySelector', { nodeId: result.root.nodeId, selector: `[data-state-probe="${i}"]` });
    const before = await ev(look(i));
    await send('CSS.forcePseudoState', { nodeId: q.nodeId, forcedPseudoClasses: [pseudo] });
    const after = await ev(look(i));
    await send('CSS.forcePseudoState', { nodeId: q.nodeId, forcedPseudoClasses: [] });
    if (before === after) missing.push(await ev(`(() => { const e = document.querySelector('[data-state-probe="${i}"]'); return (e.getAttribute('aria-label') || e.textContent).replace(/\\s+/g, ' ').trim().slice(0, 28); })()`));
  }
  return { count, missing: [...new Set(missing)] };
};

try {
  await send('DOM.enable');
  await send('CSS.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  for (const [path, selectors] of pages) {
    await goto(path);
    const { count, missing } = await statesFor(selectors, 'hover');
    check(`H1 on ${path} at 1280px every key control changes on mouse hover`, count > 0 && missing.length === 0, `${missing.length}/${count} without hover: ${missing.slice(0, 6).join(' · ')}`);
  }
  await send('Emulation.setDeviceMetricsOverride', { width: PHONE_WIDTH, height: PHONE_HEIGHT, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  for (const [path, selectors] of pages) {
    await goto(path);
    const { count, missing } = await statesFor(selectors, 'active');
    check(`P1 on ${path} at 390px every key control shows a pressed state under the finger`, count > 0 && missing.length === 0, `${missing.length}/${count} without a pressed state: ${missing.slice(0, 6).join(' · ')}`);
  }
} catch (error) {
  check('the hover and pressed state checks ran to the end', false, error.stack);
} finally {
  await h.finish();
}
