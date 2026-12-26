import { test } from 'node:test';
import assert from 'node:assert/strict';
import { read } from './helpers.mjs';

test('ratings store notes cover ids and server time', () => {
  const doc = read('docs/ratings-store-notes.md');
  assert.match(doc, /fixed `id` field[^\n]*not the title/i);
  assert.match(doc, /example-\d+/);
  assert.match(doc, /stamps the time on the server[^\n]*ignores the phone clock/i);
});

test('real-iphone checklist has the week plan items', () => {
  const doc = read('docs/real-iphone-checklist.md');
  assert.match(doc, /Week plan[^\n]*swipe on a real phone[^\n]*swipe left[^\n]*red Remove[^\n]*Release to remove/i);
  assert.match(doc, /Week plan[^\n]*Undo bar[^\n]*above the tab bar[^\n]*clears Add[^\n]*Week tab stays active/i);
  assert.match(doc, /Week plan[^\n]*planned dinners survive close and reopen/i);
  assert.match(doc, /Week plan[^\n]*Plan button[^\n]*day picker/i);
});

test('real-iphone checklist: a swipe must not open the change sheet, and the last card clears the bars', () => {
  const doc = read('docs/real-iphone-checklist.md');
  assert.match(doc, /a swipe must not also open the change sheet[^\n]*click-swallow timer[^\n]*Safari/i);
  assert.match(doc, /last card clears the bars with the keyboard up and with the Undo bar showing/i);
});

test('real-iphone checklist has the recipe page items', () => {
  const doc = read('docs/real-iphone-checklist.md');
  assert.match(doc, /Recipe page[^\n]*ticks survive closing the home-screen app[^\n]*reopen[^\n]*still ticked/i);
  assert.match(doc, /Recipe page[^\n]*Back[^\n]*same filters and scroll/i);
  assert.match(doc, /Recipe page[^\n]*Reset checks[^\n]*Undo/i);
  assert.match(doc, /Recipe page[^\n]*tick rows[^\n]*thumb/i);
});

test('real-iphone checklist: tapping just outside each button on a card opens the recipe (the whole card is a tap target)', () => {
  const doc = read('docs/real-iphone-checklist.md');
  assert.match(doc, /tap just outside each button on a card[^\n]*what opens[^\n]*whole card is a tap target/i);
});

test('ratings notes record that a tap with nobody picked opens the picker and is not applied', () => {
  const doc = read('docs/ratings-store-notes.md');
  assert.match(doc, /nobody picked[^\n]*in place[^\n]*not (applied|saved)[^\n]*taps again/i);
});

test('real-iphone checklist: cooking mode items (Wake Lock, tap zones, a 10 minute cook, Exit and reload)', () => {
  const doc = read('docs/real-iphone-checklist.md');
  assert.match(doc, /Cooking mode[^\n]*Wake Lock[^\n]*Safari[^\n]*installed home-screen app/i);
  assert.match(doc, /Cooking mode[^\n]*tap zones[^\n]*thumb/i);
  assert.match(doc, /Cooking mode[^\n]*screen stays on[^\n]*10 minute/i);
  assert.match(doc, /Cooking mode[^\n]*Exit[^\n]*reload[^\n]*(keep|keeps)[^\n]*place/i);
});

test('cooking mode notes: why steps use replaceState, the hash, tap zones, the wake lock states, what Done clears', () => {
  const doc = read('docs/cooking-mode-notes.md');
  assert.match(doc, /replaceState[^\n]*Back leaves cooking mode/i);
  assert.match(doc, /`#step-N`[^\n]*`#done`/);
  assert.match(doc, /hashchange[^\n]*Back[^\n]*forward[^\n]*re-render/i, 'browser Back/forward changing the hash re-renders the step');
  assert.match(doc, /left 35%[^\n]*back/i);
  assert.match(doc, /Screen stays on[^\n]*Screen may sleep/i);
  assert.match(doc, /Done clears[^\n]*ticks[^\n]*Undo/i);
  assert.match(doc, /Finish/);
  assert.ok(doc.split('\n').length < 40, 'stays short');
});

test('real-iphone checklist: VoiceOver may read the step twice, and a cmd-click on Exit may release the screen lock (desktop only)', () => {
  const doc = read('docs/real-iphone-checklist.md');
  const voice = doc.split('\n').find((l) => /VoiceOver/.test(l) && /Cooking mode/.test(l));
  assert.ok(voice, 'a Cooking mode VoiceOver item');
  assert.match(voice, /step heading/);
  assert.match(voice, /live region/);
  assert.match(voice, /twice/);
  const cmd = doc.split('\n').find((l) => /cmd-click/i.test(l) && /Exit/.test(l));
  assert.ok(cmd, 'a cmd-click on Exit item');
  assert.match(cmd, /desktop only/i);
  assert.match(cmd, /screen lock|wake lock/i);
});

test('README explains the fixture switch, the approval, the held gluten-free tag and the unshown credit', () => {
  const doc = read('README.md');
  assert.match(doc, /test fixture[^\n]*KK_DATA=fixture[^\n]*npm test/i);
  assert.match(doc, /no `approved: true` marker[^\n]*treated as approved/i);
  assert.match(doc, /gluten-free tag is held until the captain confirms/i);
  assert.match(doc, /`author` is stored only/i);
  assert.match(doc, /week plan offers every recipe/i);
});

test('publishing: the README deploys with cf deploy, which rebuilds after the tests, and no doc here ends a deploy at npm test', () => {
  const doc = read('README.md');
  assert.match(doc, /npm test && npm run deploy/);
  assert.match(doc, /`npm test` leaves the example fixture in `dist` and `\.cloudflare\/output`/);
  assert.match(doc, /never deploy that output with `cf deploy --prebuilt`/);
  for (const f of ['README.md', 'docs/cooking-mode-notes.md', 'docs/ratings-store-notes.md', 'docs/real-iphone-checklist.md', 'docs/ticks-store-notes.md', 'docs/week-store-notes.md']) {
    assert.ok(!/rm -rf dist && npm test\s*$/m.test(read(f)), `${f}: a deploy must not stop at npm test`);
  }
});

test('README says where the gluten-free wording shows: a label on two recipe pages and one "per source" filter chip, no tag, no card badge, nothing inferred', () => {
  const doc = read('README.md');
  assert.match(doc, /`glutenFreePerSource: true`/);
  assert.match(doc, /one small label on the recipe page/);
  assert.match(doc, /Gluten-free per the original recipe/);
  assert.match(doc, /not in the title/);
  assert.match(doc, /"Gluten-free per source" filter chip/);
  assert.match(doc, /reads only `glutenFreePerSource`/);
  assert.match(doc, /nothing is inferred from ingredients or titles/);
  assert.match(doc, /no tag, card badge or search text/);
  assert.match(doc, /`e2e\/gf-filter\.e2e\.mjs`[^\n]*`e2e\/gf-filter-real\.e2e\.mjs`/);
});
