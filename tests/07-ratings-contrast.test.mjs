import { test } from 'node:test';
import assert from 'node:assert/strict';
import { theme, contrast, read } from './helpers.mjs';

const css = read('src/styles/global.css');
const report = (label, ratio) => console.log(`  contrast ${ratio.toFixed(2)}:1  ${label}`);

// Branch 3a pairs, both themes, existing kk tokens only. Text needs 4.5:1; a state indicator needs 3:1.
for (const name of ['kk-light', 'kk-dark']) {
  test(`${name}: rating row, badge, picker and notices text >= 4.5:1, state fills >= 3:1`, () => {
    const t = theme(name);
    const text = [
      ['rating status line (muted) on card', t['--kk-muted'], t['--kk-card']],
      ['rating button text on card', t['--color-base-content'], t['--kk-card']],
      ['Loved it pressed / Family favorite badge / Retry / Undo text on primary', t['--color-primary-content'], t['--color-primary']],
      ['Not for us pressed text', t['--color-base-100'], t['--color-base-content']],
      ['notice text on notice background (card)', t['--color-base-content'], t['--kk-card']],
      ['picker hint (muted) on page', t['--kk-muted'], t['--color-base-100']],
    ];
    for (const [label, fg, bg] of text) {
      const r = contrast(fg, bg);
      report(`${name}: ${label} ${fg} on ${bg}`, r);
      assert.ok(r >= 4.5, `${label} = ${r.toFixed(2)}`);
    }
    const states = [
      ['Loved it pressed fill vs card', t['--color-primary'], t['--kk-card']],
      ['Not for us pressed fill vs card', t['--color-base-content'], t['--kk-card']],
      ['badge fill vs the tile it sits on', t['--color-primary'], t['--kk-tile-to']],
      ['notice border vs page', t['--color-primary'], t['--color-base-100']],
    ];
    for (const [label, a, b] of states) {
      const r = contrast(a, b);
      report(`${name}: ${label} ${a} vs ${b}`, r);
      assert.ok(r >= 3, `${label} = ${r.toFixed(2)}`);
    }
  });
}

const rule = (selector) => {
  const start = css.indexOf(selector);
  assert.ok(start >= 0, `${selector} rule exists`);
  return css.slice(start, css.indexOf('}', start) + 1);
};

test('rating buttons are daisyUI soft buttons in a join, one colour each, 44px from the field size', () => {
  const block = read('src/components/RatingBlock.astro');
  assert.match(block, /loved: 'btn-primary', fine: 'btn-accent', 'not-for-us': 'btn-secondary'/);
  assert.match(block, /'btn btn-soft group'/);
  assert.match(block, /class="join w-full"/);
  assert.ok(!/\.kk-rate-btn\b|\.kk-fav-badge\b/.test(css), 'no hand-rolled rating or badge CSS');
  assert.match(css, /--size-field: 0\.275rem;/);
  const notice = rule('.kk-notice {') + rule('.kk-rate-status {');
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(notice), 'no hard-coded colours');
});

for (const name of ['kk-light', 'kk-dark']) {
  test(`${name}: soft rating and chip colours read on the 8% tint daisyUI mixes into the page`, () => {
    const t = theme(name);
    const tint = (fg, bg) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(fg.slice(i, i + 2), 16) * 0.08 + parseInt(bg.slice(i, i + 2), 16) * 0.92).toString(16).padStart(2, '0')).join('').toUpperCase();
    for (const c of ['primary', 'accent', 'secondary']) {
      const fg = t[`--color-${c}`];
      const r = contrast(fg, tint(fg, t['--color-base-100']));
      report(`${name}: soft ${c} ${fg} on its tint`, r);
      assert.ok(r >= 4.5, `soft ${c} = ${r.toFixed(2)}`);
    }
  });
}

test('a paused Who liked it chip is a daisyUI dashed button, so it reads as paused in both themes', () => {
  assert.match(read('src/lib/ui.ts'), /pausedChipClass = 'btn btn-dash rounded-full'/);
});
