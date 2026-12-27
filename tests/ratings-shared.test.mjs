import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSharedRatings } from '../src/lib/ratings-shared.ts';

const fakeDb = () => {
  const rows = [];
  return {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async all() {
              return { results: rows };
            },
            async run() {
              const [recipeId, person, value] = args;
              const at = rows.findIndex((row) => row.recipe_id === recipeId && row.person === (person ?? args[1]));
              if (sql.startsWith('DELETE')) {
                const index = rows.findIndex((row) => row.recipe_id === args[0] && row.person === args[1]);
                if (index >= 0) rows.splice(index, 1);
              } else if (at >= 0) rows[at] = { recipe_id: recipeId, person, value };
              else rows.push({ recipe_id: recipeId, person, value });
            },
          };
        },
      };
    },
  };
};

test('a copy brought in by one person writes only that person\'s ratings', async () => {
  const ratings = createSharedRatings(fakeDb());
  await ratings.importFor('ed', [
    { recipeId: 'soup', person: 'ed', value: 'loved' },
    { recipeId: 'roast', person: 'kristina', value: 'loved' },
  ]);
  const saved = await ratings.load();
  assert.equal(saved.soup.ed.value, 'loved');
  assert.equal(saved.roast, undefined);
});

test('a rating saved by one person is what the other person reads', async () => {
  const shared = fakeDb();
  await createSharedRatings(shared).set('soup', 'ed', 'loved');
  const seen = await createSharedRatings(shared).load();
  assert.equal(seen.soup.ed.value, 'loved');
});
