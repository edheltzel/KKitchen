import { test } from 'node:test';
import assert from 'node:assert/strict';
import { theme, contrast } from './helpers.mjs';

const light = theme('kk-light');
const dark = theme('kk-dark');
const report = (label, ratio) => console.log(`  contrast ${ratio.toFixed(2)}:1  ${label}`);
const atLeast = (label, fg, bg, min = 4.5) => {
  const r = contrast(fg, bg);
  report(`${label} ${fg} on ${bg}`, r);
  assert.ok(r >= min, `${label} = ${r.toFixed(2)}`);
};

test('light is the earlier cream and terracotta palette', () => {
  assert.equal(light['--color-base-100'], '#FAF6EF');
  assert.equal(light['--color-base-200'], '#F1EADD');
  assert.equal(light['--color-base-content'], '#3B2A20');
  assert.equal(light['--color-primary'], '#B8421F');
  assert.equal(light['--color-primary-content'], '#FFFFFF');
  assert.equal(light['--kk-card'], '#FFFFFF');
  assert.equal(light['--kk-accent-text'], '#A63A1A');
});

test('dark mirrors it: brown surfaces, cream text, light terracotta', () => {
  assert.equal(dark['--color-base-100'], '#33251B');
  assert.equal(dark['--color-base-200'], '#2A1F18');
  assert.equal(dark['--color-base-content'], '#FAF6EF');
  assert.equal(dark['--color-neutral'], '#FAF6EF');
  assert.equal(dark['--color-primary'], '#EE8A5C');
});

for (const [name, t] of [['light', light], ['dark', dark]]) {
  test(`${name}: every theme text pair >= 4.5:1`, () => {
    for (const bg of ['--color-base-100', '--color-base-200', '--kk-card']) {
      atLeast(`${name} base-content on ${bg}`, t['--color-base-content'], t[bg]);
      atLeast(`${name} accent text on ${bg}`, t['--kk-accent-text'], t[bg]);
      atLeast(`${name} muted on ${bg}`, t['--kk-muted'], t[bg]);
    }
    for (const c of ['primary', 'secondary', 'accent', 'neutral', 'info', 'success', 'warning', 'error']) {
      atLeast(`${name} ${c}-content on ${c}`, t[`--color-${c}-content`], t[`--color-${c}`]);
    }
    for (const c of ['primary', 'secondary', 'accent']) {
      atLeast(`${name} ${c} as text on the page`, t[`--color-${c}`], t['--color-base-100']);
    }
    atLeast(`${name} banner text`, t['--kk-banner-text'], t['--kk-banner']);
    atLeast(`${name} banner accent`, t['--kk-banner-accent'], t['--kk-banner']);
  });
}
