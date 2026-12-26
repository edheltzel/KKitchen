import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scaledIngredient, stepTimers } from '../src/scripts/kitchen-math.ts';

test('adjust the amount and equivalent weights, not preparation, pan sizes or package dimensions', () => {
  assert.equal(scaledIngredient('1 1/2 tsp of baking powder (7g)', 2), '3 tsp of baking powder (14g)');
  assert.equal(scaledIngredient('6 carrots, diced into 4 pieces each', 0.5), '3 carrots, diced into 4 pieces each');
  assert.equal(scaledIngredient('2½ cups flour', 0.5), '1 1/4 cups flour');
  assert.equal(scaledIngredient('1–2 cloves', 2), '2–4 cloves');
  assert.equal(scaledIngredient('1/8 tsp of salt (1/2g)', 0.5), '1/16 tsp of salt (1/4g)');
  assert.equal(scaledIngredient('9-inch pan', 2), '9-inch pan');
  assert.equal(scaledIngredient('Salt to taste', 2), 'Salt to taste');
});

test('give the cook both ends of a time range without suggesting temperatures or counts', () => {
  assert.deepEqual(stepTimers('Rest 1/2 hour, then bake for 1½ hours.'), [1800, 5400]);
  assert.deepEqual(stepTimers('Cook 3 pieces at 350°F for 15–18 minutes. Turn every 2 minutes.'), [900, 1080, 120]);
  assert.deepEqual(stepTimers('Heat for 20 to 25 minutes, then rest 30 seconds.'), [1200, 1500, 30]);
  assert.deepEqual(stepTimers('Cook 6-8 hours.'), [21600, 28800]);
  assert.deepEqual(stepTimers('Add 4 tablespoons salt.'), []);
});
