import test from 'node:test';
import assert from 'node:assert/strict';
import { recipeFromFile } from '../src/lib/recipe-file.ts';
import { isGlutenFree } from '../src/lib/gluten-free.ts';
import { fallbackTitle } from '../src/lib/recipe-links.ts';
import { previewRecipe } from '../src/lib/recipe-preview.ts';
import { checkRecipe } from '../src/lib/recipe-store.ts';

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
const flagged = (opts) => isGlutenFree(recipeFromFile(file(opts)));
const inNote = (text) => flagged({ notes: [text] });

test('gluten-free language in a saved recipe puts it under the gluten-free filter', () => {
  for (const name of ['Gluten-Free Pancakes', 'Gluten free pancakes', 'GF pancakes', 'Panqueques sin gluten', 'No gluten bread', 'Celiac-safe cake', 'Coeliac friendly cake', 'Gluten-free cake made with rice', 'Gluten\u2011free cake', 'Apto para cel\u00edacos', 'Gluten\u00a0free cake']) {
    assert.equal(flagged({ name }), true, name);
  }
  assert.equal(flagged({ ingredients: ['2 cups gluten-free flour'] }), true, 'ingredient');
  assert.equal(flagged({ ingredients: ['1 cup gluten-free flour or almond flour'] }), true, 'ingredient followed by or');
  assert.equal(flagged({ steps: ['Stir in the GF flour.'] }), true, 'step');
  assert.equal(inNote('Gluten free as written.'), true, 'note');
  assert.equal(inNote("You'll need gluten-free oats."), true, 'need');
  assert.equal(flagged({ source: 'https://example.com/gluten-free-brownies/' }), true, 'link');
  assert.equal(flagged({ source: 'https://example.com/brownies/gluten%20free' }), true, 'encoded link');
  assert.equal(flagged({ source: 'https://example.com/gluten%C2%A0free' }), true, 'encoded nonbreaking space');
  assert.equal(flagged({ ingredients: ['Use 2 cups gluten-free flour'] }), true, 'use in an ingredient');
  assert.equal(inNote('Use GF oats.'), true, 'use with GF');
  assert.equal(inNote('Not only gluten-free but vegan.'), true, 'not only');
  assert.equal(inNote('No bake vegan gluten-free cookies.'), true, 'no bake');
});

test('a recipe that only offers or denies gluten-free stays out', () => {
  for (const text of ['Contains gluten.', 'This is not gluten-free.', 'Not gluten free at all.', 'Use gluten-free flour to make it GF.', 'Can be made gluten-free.', 'Swap in gluten-free pasta if you need it.', 'Optional: gluten-free tortillas.',
    'No gluten-free option available.', 'This isn\u2019t gluten-free.', 'Not gluten-friendly.', 'Not safe for celiac patients.', 'My brother has celiac disease.', 'This cannot be made gluten-free.', 'This is not at all gluten-free.', 'Unsafe for celiacs.', 'Not in the least bit gluten-free.', 'Use GF flour instead of wheat flour.']) {
    assert.equal(inNote(text), false, text);
  }
  assert.equal(flagged({ ingredients: ['1 cup all-purpose or gluten-free flour'] }), false, 'or in ingredient');
  assert.equal(flagged({ name: 'Gif gift gfx' }), false, 'lookalike words');
  assert.equal(flagged({ name: '\u00e9GF\u00e9' }), false, 'GF inside a word');
  assert.equal(flagged({ source: 'https://example.com/wheat?ref=gf' }), false, 'tracking parameter');
});

test('a generated fallback title is not read, and the link path keeps its denial', () => {
  const source = 'https://example.com/not-gluten-free/';
  assert.equal(fallbackTitle(source), 'example.com \u00b7 -gluten-free');
  assert.equal(flagged({ source }), false);
  assert.equal(flagged({ source: 'https://example.com/gluten-free/' }), true);
  assert.equal(inNote('Use GF flour to make it thicker.'), true, 'to make it something else');
  assert.equal(inNote('Press the gluten-free crust firmly in place.'), true, 'in place');
});

test('a title is skipped only when the preview generated it', async () => {
  const source = 'https://gluten-free.example.com/cake';
  const fallback = await previewRecipe(source, async () => { throw new Error('offline'); });
  assert.deepEqual(fallback, { title: fallbackTitle(source), generated: true });
  assert.equal(flagged({ name: fallback.title, source }), true, 'a typed title that looks generated still counts');
  assert.equal(isGlutenFree({ ...recipeFromFile(file({ name: fallback.title, source })), titleGenerated: true }), false, 'a generated title does not');
  const kept = checkRecipe({ id: 'dish', name: fallback.title, minutes: 0, meal: 'unspecified', source, ingredients: '', method: '', draft: true, titleGenerated: true });
  assert.equal(kept.titleGenerated, true);
  const renamed = checkRecipe({ id: 'dish', name: 'Cake', minutes: 0, meal: 'unspecified', previous: kept, groups: [], steps: [], draft: true });
  assert.equal(renamed.titleGenerated, false);
  const typed = checkRecipe({ id: 'dish', name: 'Gluten-free cake', minutes: 0, meal: 'unspecified', ingredients: '', method: '', draft: true });
  assert.equal(typed.titleGenerated, false);
});

test('a saved link recipe from before titleGenerated is backfilled from its legacy fallback title', () => {
  const linkOnly = (props) => ({ ...recipeFromFile(file({ name: 'x' })), groups: [], steps: [], ...props });
  const source = 'https://gluten-free.example.com/cake';
  const legacy = fallbackTitle(source);
  assert.equal(isGlutenFree(linkOnly({ name: legacy, source })), false, 'legacy fallback title, flag absent');
  assert.equal(isGlutenFree(linkOnly({ name: legacy, source, groups: [{ items: [] }] })), false, 'legacy link saved with an empty group');
  assert.equal(isGlutenFree(linkOnly({ name: legacy, source, titleGenerated: false })), true, 'typed on purpose');
  assert.equal(isGlutenFree(linkOnly({ name: 'Gluten-free cake', titleGenerated: 'false' })), true, 'a string is not the flag');
  assert.equal(isGlutenFree(linkOnly({ name: legacy, source, titleGenerated: 'true' })), true, 'a string is not the flag');
  const unchanged = checkRecipe({ id: 'dish', name: legacy, minutes: 0, meal: 'unspecified', source, previous: linkOnly({ name: legacy, source }), groups: [], steps: [], draft: true });
  assert.equal(unchanged.titleGenerated, true, 'a legacy fallback title is resolved when saved unchanged');
  const filled = checkRecipe({ id: 'dish', name: legacy, minutes: 0, meal: 'unspecified', source, previous: linkOnly({ name: legacy, source }), groups: [{ items: [{ id: 'i1', text: 'flour' }] }], steps: [{ text: 'Bake.' }] });
  assert.equal(isGlutenFree(filled), false, 'adding ingredients to a legacy link does not turn its generated title into a match');
  const stringFlag = checkRecipe({ id: 'dish', name: 'Gluten-free cake', minutes: 0, meal: 'unspecified', previous: linkOnly({ name: 'Gluten-free cake', titleGenerated: 'false' }), groups: [], steps: [], draft: true });
  assert.notEqual(stringFlag.titleGenerated, true);
  assert.equal(isGlutenFree(stringFlag), true);
});

test('a clear statement that the recipe contains gluten blocks the label everywhere', () => {
  assert.equal(inNote('This recipe contains gluten. Serve with gluten-free crackers.'), false, 'the review note');
  for (const text of ['Has gluten.', 'This dish includes gluten.', 'May contain gluten.']) {
    assert.equal(flagged({ name: 'Gluten-free cake', notes: [text] }), false, text);
  }
  assert.equal(flagged({ ingredients: ['2 cups gluten-free flour'], steps: ['Warning: this recipe has gluten from the soy sauce.'] }), false, 'step denies an ingredient');
  assert.equal(flagged({ name: 'Cake', ingredients: ['1 cup gluten-free flour'], notes: ['Does not contain gluten.'] }), true, 'a denied contains-gluten is not a claim');
  assert.equal(inNote('Contains gluten-free oats.'), true, 'contains gluten-free oats');
  assert.equal(inNote('Contains no gluten. Gluten-free.'), true, 'contains no gluten');
});

test('qualified contains-gluten statements, no-bake and a hand-set flag cannot earn the label', () => {
  const crackers = 'Serve with gluten-free crackers.';
  for (const text of ['Contains wheat gluten.', 'May contain traces of gluten.', 'Contains: gluten, dairy.', 'Contains vital wheat gluten.', 'This no-bake dessert contains gluten.', 'This is not only tasty, it contains gluten.']) {
    assert.equal(flagged({ notes: [text, crackers] }), false, text);
  }
  assert.equal(flagged({ flag: true, notes: ['Contains gluten.'] }), false, 'hand-set flag overridden');
  for (const text of ['May contain traces of wheat gluten.', 'Contains:gluten, dairy.', 'Contains traces of vital wheat gluten.']) {
    assert.equal(flagged({ notes: [text, crackers] }), false, text);
  }
  for (const text of ['If you have celiac disease, avoid this dish, which contains gluten.', 'For this recipe I use soy sauce that contains gluten.', 'Avoid it, since it contains gluten.', 'Avoid the recipe that contains gluten.', 'If you have celiac disease, avoid this pasta dish, which contains gluten.', 'Avoid soy sauce that contains gluten.']) {
    assert.equal(flagged({ flag: true, notes: [text] }), false, text);
  }
  for (const text of ['This no-knead bread contains gluten.', 'This no-cook dessert contains gluten.', 'Contains: wheat, gluten, dairy.', 'Contains : gluten.']) {
    assert.equal(flagged({ flag: true, notes: [text] }), false, text);
    assert.equal(flagged({ notes: [text, 'Serve with gluten-free crackers.'] }), false, text + ' with crackers');
  }
  assert.equal(flagged({ notes: ['Contains: gluten-free oats, honey.'] }), true, 'allergen list of gluten-free items');
  assert.equal(flagged({ notes: ["It doesn't contain gluten. Gluten-free."] }), true, 'direct negation');
  assert.equal(flagged({ flag: true }), true, 'hand-set flag alone');
  assert.equal(inNote('Contains gluten-free oats.'), true, 'contains gluten-free oats');
});

test('a link category alone is not a claim, only the final slug is', () => {
  assert.equal(flagged({ source: 'https://example.com/gluten-free-recipes/regular-wheat-bread' }), false, 'category segment');
  assert.equal(flagged({ source: 'https://example.com/gluten-free/recipes/wheat-bread/' }), false, 'earlier directory');
  assert.equal(flagged({ source: 'https://example.com/gluten-free-recipes/gluten-free-wheat-bread' }), true, 'slug names it');
  assert.equal(flagged({ source: 'https://example.com/gluten-free-recipes/' }), true, 'the only segment is the slug');
});

test('a hand-set flag is kept', () => {
  assert.equal(flagged({ flag: true }), true);
});

test('the detected flag is never written: editing the text away drops it', () => {
  const previous = recipeFromFile(file({ name: 'GF cake', ingredients: ['rice flour'] }));
  assert.equal(isGlutenFree(previous), true);
  const edited = checkRecipe({
    id: 'dish', name: 'Wheat cake', minutes: 10, meal: 'dinner', previous,
    groups: [{ items: [{ id: 'i0', text: 'wheat flour' }] }], steps: [{ text: 'Bake it.' }],
  });
  assert.equal(edited.glutenFreePerSource, undefined);
  assert.equal(isGlutenFree(edited), false);
  const hand = recipeFromFile(file({ flag: true }));
  assert.equal(checkRecipe({ id: 'dish', name: 'Dish', minutes: 10, meal: 'dinner', previous: hand, groups: hand.groups, steps: hand.steps }).glutenFreePerSource, true);
});
