import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekDays, weekRange, isValidDay, dinnerOn, mergePlans, sanitizePlan, noteText } from '../src/scripts/week-plan.ts';

const keys = (today) => weekDays(today).map((d) => d.key);

test('the week runs Monday to Sunday and contains today', () => {
  assert.deepEqual(keys(new Date(2026, 9, 29)), ['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01']);
  assert.deepEqual(weekDays(new Date(2026, 9, 29)).map((d) => d.short), ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  assert.deepEqual(weekDays(new Date(2026, 9, 29)).map((d) => d.long)[1], 'Tuesday');
});

test('Saturday still belongs to the week that is underway; Monday starts a new one', () => {
  assert.equal(keys(new Date(2026, 9, 24))[0], '2026-10-19');
  assert.equal(keys(new Date(2026, 9, 26))[0], '2026-10-26');
});

test('Sunday remains available and Monday can be picked in the next week', () => {
  const sunday = new Date(2026, 11, 6);
  assert.equal(keys(sunday).at(-1), '2026-12-06');
  assert.equal(weekDays(sunday, 1)[0].key, '2026-12-07');
  assert.equal(weekDays(sunday, -1)[6].key, '2026-11-29');
});

test('weeks cross month, year and daylight-saving changes without skipping or repeating a day', () => {
  assert.deepEqual(keys(new Date(2026, 11, 31)), ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
  assert.deepEqual(keys(new Date(2026, 9, 31, 23, 59)).slice(5), ['2026-10-31', '2026-11-01']);
  assert.equal(new Set(keys(new Date(2026, 2, 12))).size, 7); // 2026-03-08 is the spring-forward Sunday
});

test('ranges include both years when a week crosses New Year', () => {
  assert.equal(weekRange(weekDays(new Date(2026, 9, 29))), 'Oct 26 – Nov 1, 2026');
  assert.equal(weekRange(weekDays(new Date(2026, 11, 31))), 'Dec 28, 2026 – Jan 3, 2027');
});

test('isValidDay accepts real calendar dates only', () => {
  assert.equal(isValidDay('2026-10-29'), true);
  for (const bad of ['2026-02-30', '2026-13-01', '26-10-29', '2026-10-29T00:00', '', 5, null, '__proto__']) assert.equal(isValidDay(bad), false, String(bad));
});

test('merging two phones: a newer removal beats the older dinner, in either order', () => {
  const phoneA = { '2026-10-28': { recipeId: 'r-soup', at: 100 }, '2026-10-29': { recipeId: 'r-pasta', at: 100 } };
  const phoneB = { '2026-10-28': { recipeId: null, at: 200 } }; // B removed Wednesday after A planned it
  for (const merged of [mergePlans(phoneA, phoneB), mergePlans(phoneB, phoneA)]) {
    assert.deepEqual(merged['2026-10-28'], { recipeId: null, at: 200 });
    assert.equal(dinnerOn(merged, '2026-10-28'), null, 'the removed dinner does not come back');
    assert.equal(dinnerOn(merged, '2026-10-29'), 'r-pasta', 'days nobody touched are kept');
  }
});

test('merging two phones: a newer plan beats an older removal, and the empty entry is kept with its time', () => {
  const removedEarly = { '2026-10-28': { recipeId: null, at: 100 } };
  const plannedLater = { '2026-10-28': { recipeId: 'r-oats', at: 300 } };
  assert.equal(dinnerOn(mergePlans(removedEarly, plannedLater), '2026-10-28'), 'r-oats');
  assert.deepEqual(mergePlans(removedEarly, {}), removedEarly);
});

test('merging with the same time picks the same winner in either order (a removal wins a tie)', () => {
  const a = { '2026-10-28': { recipeId: 'r-a', at: 50 } };
  const b = { '2026-10-28': { recipeId: null, at: 50 } };
  const c = { '2026-10-28': { recipeId: 'r-b', at: 50 } };
  assert.deepEqual(mergePlans(a, b), mergePlans(b, a));
  assert.equal(dinnerOn(mergePlans(a, b), '2026-10-28'), null);
  assert.deepEqual(mergePlans(a, c), mergePlans(c, a));
});

test('merging does not change its inputs', () => {
  const a = { '2026-10-28': { recipeId: 'r-a', at: 1 } };
  const b = { '2026-10-28': { recipeId: 'r-b', at: 2 } };
  const copyA = JSON.stringify(a);
  const out = mergePlans(a, b);
  out['2026-10-28'].recipeId = 'changed';
  assert.equal(JSON.stringify(a), copyA);
  assert.equal(b['2026-10-28'].recipeId, 'r-b');
});

test('sanitizePlan keeps good days and drops anything malformed, including prototype keys', () => {
  const raw = JSON.parse(
    '{"2026-10-28":{"recipeId":"r1","at":5},"2026-10-29":{"recipeId":null,"at":6},"nope":{"recipeId":"r1","at":1},"2026-10-30":{"recipeId":"bad id!","at":1},"2026-10-31":{"recipeId":"r1","at":"x"},"2026-11-01":{"recipeId":7,"at":2},"__proto__":{"recipeId":"r1","at":1},"2026-02-30":{"recipeId":"r1","at":1}}',
  );
  assert.deepEqual(sanitizePlan(raw), { '2026-10-28': { recipeId: 'r1', at: 5 }, '2026-10-29': { recipeId: null, at: 6 } });
  for (const junk of [null, 'x', 7, [], undefined]) assert.deepEqual(sanitizePlan(junk), {});
});

test('the replacement note names the old dinner, plain plans need no note', () => {
  const wed = '2026-10-28';
  const name = (id) => ({ r1: 'Weeknight Pasta', r2: 'Tomato Soup' })[id];
  assert.equal(noteText({ kind: 'replaced', day: wed, replaced: 'r2' }, name), 'Replaced Tomato Soup');
  assert.equal(noteText({ kind: 'replaced', day: wed, replaced: 'r1' }, name), 'Replaced Weeknight Pasta');
  assert.equal(noteText({ kind: 'planned', day: wed }, name), null);
  assert.equal(noteText(null, name), null);
});
