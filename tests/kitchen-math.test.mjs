import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scaledIngredient, stepTimers } from '../src/scripts/kitchen-math.ts';

test('adjust the amount and equivalent weights, not preparation, pan sizes or package dimensions', () => {
  assert.equal(scaledIngredient('1 1/2 tsp of baking powder (7g)', 2), '3 tsp of baking powder (14g)');
  assert.equal(scaledIngredient('6 carrots, diced into 4 pieces each', 0.5), '3 carrots, diced into 4 pieces each');
  assert.equal(scaledIngredient('2½ cups flour', 0.5), '1 1/4 cups flour');
  assert.equal(scaledIngredient('1-1/2 cups flour', 2), '3 cups flour');
  assert.equal(scaledIngredient('1 (14.5 oz) can diced tomatoes', 2), '2 (14.5 oz) can diced tomatoes');
  assert.equal(scaledIngredient('2 jars (8 oz) salsa', 2), '4 jars (8 oz) salsa');
  for (const description of ['block (8 oz) cream cheese', 'large (8 oz) block cream cheese', 'lb dough, divided into 4 pieces', 'onion, cut into 8 wedges', 'lb beef, cut into 1 inch cubes', 'lb 93/7 ground beef', '(8 oz) block cream cheese', '(28 oz) large can tomatoes', '(8-inch) tortillas', 'cup 2% milk', 'lb 80/20 ground beef']) {
    assert.equal(scaledIngredient(`1 ${description}`, 2), `2 ${description}`);
  }
  assert.equal(scaledIngredient('1-½ cups flour', 2), '3 cups flour');
  assert.equal(scaledIngredient('1 scoop of whey protein (30g)', 2), '2 scoop of whey protein (60g)');
  assert.equal(scaledIngredient('3/4 cup of cottage cheese (170g)', 2), '1 1/2 cup of cottage cheese (340g)');
  assert.equal(scaledIngredient('2 apples (300g)', 2), '2 apples (300g) (not adjusted)');
  assert.equal(scaledIngredient('1 cup sugar, divided into 3/4 cup and 1/4 cup', 2), '2 cup sugar, divided into 1 1/2 cup and 1/2 cup');
  assert.equal(scaledIngredient('1 cup diced onion or 2 tbsp powder', 2), '2 cup diced onion or 4 tbsp powder');
  assert.equal(scaledIngredient('1–2 cloves', 2), '2–4 cloves');
  assert.equal(scaledIngredient('1/8 tsp of salt (1/2g)', 0.5), '1/16 tsp of salt (1/4g)');
  assert.equal(scaledIngredient('9-inch pan', 2), '9-inch pan');
  assert.equal(scaledIngredient('Salt to taste', 2), 'Salt to taste');
});

test('dimensions, package sizes and preparation alternatives stay fixed', () => {
  for (const description of [
    '9-inch pie crust', 'pork chops, 1-inch thick', 'lb beef, cut in 1-inch cubes',
    'unbaked 9-inch pie crust', 'large 10-inch tortillas', 'lb chicken, chopped into 1-inch pieces', 'boneless 1-inch-thick pork chops',
    'lb beef, cut crosswise into 1-inch pieces', 'lb chuck, trimmed, cubed into 1-inch pieces',
    'lb chicken, chopped into about 1-inch pieces',
    '9 inch pie crust', '12 inch tortillas',
    'lb steak, sliced 1/4 inch thick', 'baguette, cut into about 12 slices',
    '(8 oz) blocks cream cheese', '(6 oz) salmon fillets', 'cup whole or 2% milk',
    'lb 80/20 or 85/15 ground beef', 'onion, cut into 6 or 8 wedges',
  ]) assert.equal(scaledIngredient(`2 ${description}`, 2), `4 ${description}`);
});

test('ambiguous totals and secondary ingredients never produce partially scaled amounts', () => {
  for (const line of [
    '2 tbsp soy sauce, fresh 1-inch piece ginger', '1 tbsp garlic & 1-inch piece ginger',
    '1 tbsp garlic with 1-inch piece ginger', '1 tbsp garlic and fresh 1-inch piece ginger',
    '2 tbsp soy sauce, 1-inch piece ginger',
    '2 large eggs (100g)', '2 sticks (1 cup) butter', '2 sticks butter (1 cup)',
    '1 cup diced ham plus 2 slices bacon', '1 tbsp garlic and 1 inch ginger',
    '1 cup sliced ham + 2 slices bacon', '1 tbsp garlic or 1 inch ginger',
  ]) {
    assert.equal(scaledIngredient(line, 2), `${line} (not adjusted)`);
  }
});

test('scale all measurements together or flag the original line', () => {
  assert.equal(scaledIngredient('1 cup plus 2 tbsp flour', 2), '2 cup plus 4 tbsp flour');
  assert.equal(scaledIngredient('2tbsp sugar', 2), '4tbsp sugar');
  assert.equal(scaledIngredient('400g (1 cup)', 2), '800g (2 cup)');
  assert.equal(scaledIngredient('1 cup + 1–2 tsp sugar', 2), '2 cup + 2–4 tsp sugar');
  assert.equal(scaledIngredient('1 cup plus 2 scoops flour', 2), '1 cup plus 2 scoops flour (not adjusted)');
  assert.equal(scaledIngredient('about 2 cups flour', 2), 'about 2 cups flour (not adjusted)');
  assert.equal(scaledIngredient('about 2 cups flour', 1), 'about 2 cups flour');
});

test('give the cook both ends of a time range without suggesting temperatures or counts', () => {
  assert.deepEqual(stepTimers('Rest 1/2 hour, then bake for 1½ hours.'), [1800, 5400]);
  assert.deepEqual(stepTimers('Cook 3 pieces at 350°F for 15–18 minutes. Turn every 2 minutes.'), [900, 1080, 120]);
  assert.deepEqual(stepTimers('Heat for 20 to 25 minutes, then rest 30 seconds.'), [1200, 1500, 30]);
  assert.deepEqual(stepTimers('Cook 6-8 hours.'), [21600, 28800]);
  assert.deepEqual(stepTimers('Simmer for 1-1/2 hours.'), [5400]);
  assert.deepEqual(stepTimers('Simmer for 1-½ hours.'), [5400]);
  assert.deepEqual(stepTimers('Add 4 tablespoons salt.'), []);
});
