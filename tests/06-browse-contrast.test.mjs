import { test } from 'node:test';
import assert from 'node:assert/strict';
import { theme, contrast, read } from './helpers.mjs';

const css = read('src/styles/global.css');
const report = (label, ratio) => console.log(`  contrast ${ratio.toFixed(2)}:1  ${label}`);

// Every new text/background pair from branch 2, in both themes, using existing kk tokens only.
for (const name of ['kk-light', 'kk-dark']) {
  test(`${name}: chips, tray, empty state and count badge text >= 4.5:1`, () => {
    const t = theme(name);
    const pairs = [
      ['tray chip text on card', t['--color-base-content'], t['--kk-card']],
      ['selected chip / badge / Clear / Done text on primary', t['--color-primary-content'], t['--color-primary']],
      ['tray title and empty message on page', t['--color-base-content'], t['--color-base-100']],
      ['empty message on empty-state card', t['--color-base-content'], t['--kk-card']],
      ['tray group legend and hint (muted) on page', t['--kk-muted'], t['--color-base-100']],
      ['Clear filters link (accent) on page', t['--kk-accent-text'], t['--color-base-100']],
    ];
    for (const [label, fg, bg] of pairs) {
      const r = contrast(fg, bg);
      report(`${name}: ${label} ${fg} on ${bg}`, r);
      assert.ok(r >= 4.5, `${label} = ${r.toFixed(2)}`);
    }
  });
}

test('chips are daisyUI soft primary buttons, so hover, focus and pressed come from daisyUI', () => {
  const ui = read('src/lib/ui.ts');
  assert.match(ui, /chipClass = 'btn btn-soft btn-primary rounded-full'/);
  assert.ok(!/\.kk-chip\b/.test(css), 'no hand-rolled chip CSS');
});
