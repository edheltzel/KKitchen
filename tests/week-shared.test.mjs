import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createSharedWeek } from '../src/lib/week-shared.ts';

// Exercise the same ordered rows, foreign keys and transactional SQL as D1.
function database(t) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  return {
    sql,
    prepare(query) {
      const statement = sql.prepare(query);
      return {
        bind(...args) {
          return {
            all: () => ({ results: statement.all(...args) }),
            run: () => ({ meta: statement.run(...args) }),
          };
        },
      };
    },
    async batch(statements) {
      sql.exec('BEGIN');
      try {
        const results = statements.map((statement) => statement.run());
        sql.exec('COMMIT');
        return results;
      } catch (error) {
        sql.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

test('adding a recipe to an empty dinner writes it', async (t) => {
  const week = createSharedWeek(database(t));
  const saved = await week.set('2026-11-16', 'dinner', ['roast'], []);
  assert.deepEqual(saved.recipes, ['roast']);
  assert.equal(saved.week, '2026-11-16');
});

test('a write that last saw a different list is refused and changes nothing', async (t) => {
  const week = createSharedWeek(database(t));
  await week.set('2026-11-16', 'dinner', ['roast'], []);
  const result = await week.set('2026-11-16', 'dinner', ['soup'], []);
  assert.equal(result.conflict, true);
  assert.deepEqual(result.current, ['roast']);
  assert.deepEqual((await week.get('2026-11-16', 'dinner')).recipes, ['roast']);
});

test('a replace that confirms the current list overwrites it', async (t) => {
  const week = createSharedWeek(database(t));
  await week.set('2026-11-16', 'dinner', ['roast'], []);
  const saved = await week.set('2026-11-16', 'dinner', ['soup'], ['roast']);
  assert.deepEqual(saved.recipes, ['soup']);
});

test('two dinners added at the same moment cannot both win', async (t) => {
  const week = createSharedWeek(database(t));
  const [first, second] = await Promise.all([
    week.set('2026-11-16', 'dinner', ['roast'], []),
    week.set('2026-11-16', 'dinner', ['soup'], []),
  ]);
  const saved = [first, second].filter((result) => !result.conflict);
  assert.equal(saved.length, 1);
  assert.deepEqual((await week.get('2026-11-16', 'dinner')).recipes, saved[0].recipes);
});

test('a meal from an older week is still there', async (t) => {
  const week = createSharedWeek(database(t));
  await week.set('2026-10-05', 'breakfast', ['oats', 'eggs'], []);
  const slot = await week.get('2026-10-05', 'breakfast');
  assert.equal(slot.week, '2026-10-05');
  assert.deepEqual(slot.recipes, ['oats', 'eggs']);
});

test('repeats survive replacement, removal and Undo on a different date', async (t) => {
  const week = createSharedWeek(database(t));
  const sunday = '2026-11-22';
  const monday = '2026-11-23';
  const first = await week.set(sunday, 'dinner', ['soup'], []);
  assert.equal(first.week, '2026-11-16');
  await week.set(monday, 'dinner', ['soup'], []);
  await week.set(sunday, 'dinner', ['roast'], ['soup']);
  await week.set(sunday, 'dinner', [], ['roast']);
  assert.deepEqual(await week.dinners(sunday, monday), { [monday]: ['soup'] });
  await week.set(sunday, 'dinner', ['roast'], []);
  assert.deepEqual(await week.dinners(sunday, monday), { [sunday]: ['roast'], [monday]: ['soup'] });
  assert.deepEqual(await week.dinners(monday, monday), { [monday]: ['soup'] });
});

test('older multi-dish dinners survive edits, even with a stale migration token', async (t) => {
  const db = database(t);
  const week = createSharedWeek(db);
  const day = '2026-11-16';
  db.sql.exec(`
    INSERT INTO weeks VALUES ('2026-11-16');
    INSERT INTO meal_slots (week, day, meal) VALUES ('2026-11-16','2026-11-16','dinner');
    INSERT INTO slot_items VALUES
      ('2026-11-16','2026-11-16','dinner',1,'slow-cooker-roast'),
      ('2026-11-16','2026-11-16','dinner',0,'fried-chicken');`);
  const dishes = ['fried-chicken', 'slow-cooker-roast'];
  for (const seen of [[], ['fried-chicken'], dishes]) {
    assert.deepEqual(await week.set(day, 'dinner', [], seen), { conflict: true, current: dishes });
  }
  await assert.rejects(week.set(day, 'dinner', dishes, []), TypeError);
  assert.deepEqual(await week.dinners(day, day), { [day]: dishes });
  assert.deepEqual(await week.set(day, 'dinner', [], [...dishes].reverse(), true), { conflict: true, current: dishes });
  assert.deepEqual((await week.set(day, 'dinner', [], dishes, true)).recipes, []);
  assert.deepEqual(await week.dinners(day, day), {});
});

test('failed item insertion rolls back the whole replacement and can be retried', async (t) => {
  const db = database(t);
  const week = createSharedWeek(db);
  const day = '2026-11-16';
  await week.set(day, 'dinner', ['soup'], []);
  db.sql.exec(`CREATE TRIGGER fail BEFORE INSERT ON slot_items BEGIN SELECT RAISE(ABORT, 'write failed'); END`);
  await assert.rejects(week.set(day, 'dinner', ['roast'], ['soup']), /write failed/);
  assert.deepEqual((await week.get(day, 'dinner')).recipes, ['soup']);
  db.sql.exec('DROP TRIGGER fail');
  assert.deepEqual((await week.set(day, 'dinner', ['roast'], ['soup'])).recipes, ['roast']);
});
