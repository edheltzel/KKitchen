import assert from 'node:assert/strict';
import { test } from 'node:test';
import { editorCopy, matchesEditor } from '../src/scripts/recipe-copy.ts';

test('interrupted edits keep the row order, cleared ingredients and photo reminder, not the file', () => {
  const original = new URLSearchParams({ id: 'toast', version: 'a', name: 'Toast', 'ingredient-0:bread': 'Bread', 'step:0': 'Slice', 'step:1': 'Toast' });
  const form = new FormData();
  for (const [key, value] of original) form.set(key, value);
  form.set('ingredient-0:bread', '');
  form.append('ingredient-0:', 'Baguette');
  form.delete('step:0');
  form.append('step:', 'Slice');
  form.append('step:0', 'Butter');
  form.append('step:', 'Serve');
  form.set('photo', new File(['image'], 'private.jpg'));
  const restored = new URLSearchParams(editorCopy(form).toString());
  assert.equal(matchesEditor(original, restored), true);
  assert.deepEqual([...restored].filter(([key]) => key.startsWith('step:')), [['step:1', 'Toast'], ['step:', 'Slice'], ['step:0', 'Butter'], ['step:', 'Serve']]);
  assert.equal(restored.get('ingredient-0:bread'), '');
  assert.equal(restored.get('photo'), 'reselect');
});

test('a local copy cannot overwrite a later revision or drop, replace or duplicate a keyed row', () => {
  const current = new URLSearchParams({ id: 'toast', version: 'b', 'step:0': 'Toast' });
  for (const mutate of [
    (data) => data.set('version', 'a'),
    (data) => data.delete('step:0'),
    (data) => data.append('step:1', 'Old step'),
    (data) => data.append('step:0', 'Another step'),
  ]) {
    const copy = new URLSearchParams(current);
    mutate(copy);
    assert.equal(matchesEditor(current, copy), false);
  }
});
