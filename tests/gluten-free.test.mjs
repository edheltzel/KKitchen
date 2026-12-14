import test from 'node:test';
import assert from 'node:assert/strict';
import { recipeFromFile } from '../src/lib/recipe-file.ts';

const file = ({ name = 'Dish', source, ingredients = ['rice'], steps = ['Cook it.'], notes, flag } = {}) => [
  '---', 'id: dish', `name: ${JSON.stringify(name)}`, 'meal: dinner', 'approved: true', 'tags: []',
  ...(flag ? ['glutenFreePerSource: true'] : []),
  ...(source ? [`source: ${JSON.stringify(source)}`] : []),
  'minutes: 10', 'prep: 5', 'cook: 5', 'serves: 2',
  'ingredients:', ...ingredients.map((i) => `  - ${JSON.stringify(i)}`),
  'groups:', '  - items:', ...ingredients.map((i, n) => `      - { id: i${n}, text: ${JSON.stringify(i)} }`),
  ...(notes ? ['notes:', ...notes.map((n) => `  - ${JSON.stringify(n)}`)] : []),
  'steps:', ...steps.map(() => '  - {}'), '---', '', ...steps.map((s, n) => `${n + 1}. ${s}`), '',
].join('\n');
const flagged = (opts) => recipeFromFile(file(opts)).glutenFreePerSource === true;

test('gluten-free language in a saved recipe puts it under the gluten-free filter', () => {
  for (const name of ['Gluten-Free Pancakes', 'Gluten free pancakes', 'GF pancakes', 'Panqueques sin gluten', 'No gluten bread', 'Celiac-safe cake', 'Coeliac friendly cake']) {
    assert.equal(flagged({ name }), true, name);
  }
  assert.equal(flagged({ ingredients: ['2 cups gluten-free flour'] }), true, 'ingredient');
  assert.equal(flagged({ steps: ['Stir in the GF flour.'] }), true, 'step');
  assert.equal(flagged({ notes: ['Gluten free as written.'] }), true, 'note');
  assert.equal(flagged({ source: 'https://example.com/gluten-free-brownies/' }), true, 'link');
});

test('a recipe that only offers or denies gluten-free stays out', () => {
  for (const text of ['Contains gluten.', 'This is not gluten-free.', 'Not gluten free at all.', 'Use gluten-free flour to make it GF.', 'Can be made gluten-free.', 'Swap in gluten-free pasta if you need it.', 'Optional: gluten-free tortillas.']) {
    assert.equal(flagged({ notes: [text] }), false, text);
  }
  assert.equal(flagged({ ingredients: ['1 cup all-purpose or gluten-free flour'] }), false, 'or in ingredient');
  assert.equal(flagged({ name: 'Gif gift gfx' }), false, 'lookalike words');
});

test('a hand-set flag is kept', () => {
  assert.equal(flagged({ flag: true }), true);
});
