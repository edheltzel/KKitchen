import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editorAuthorized, mayOpenEditorSession, signIn } from '../pilot/src/gate.ts';
import { recipeEditSurface } from '../pilot/src/editing.ts';

const env = {
  PILOT_SECRET: 'local-pilot',
  PILOT_IDENTITIES: 'editor@pilot.test,previewer@pilot.test',
  PILOT_EDITORS: 'editor@pilot.test',
  PILOT_IMPORT_SECRET: 'local-pilot-import',
};

const setup = new URL('http://127.0.0.1:8788/_emdash/api/setup/dev-bypass?content=0');
const auth = new URL('http://127.0.0.1:8788/_emdash/api/auth/dev-bypass');
const save = new URL('http://127.0.0.1:8788/_emdash/api/content/recipes/entry-1');
const publish = new URL('http://127.0.0.1:8788/_emdash/api/content/recipes/entry-1/publish');
const restore = new URL('http://127.0.0.1:8788/_emdash/api/revisions/rev-1/restore');
const previewPage = new URL('http://127.0.0.1:8788/recipes/entry-1?_preview=token');
const photo = new URL('http://127.0.0.1:8788/api/pilot/photos');

test('an address accepted by the sign-in form is not enough to open an editor session', async () => {
  assert.equal(editorAuthorized('editor@pilot.test', env), true);
  assert.equal(editorAuthorized('previewer@pilot.test', env), false);
  assert.equal(editorAuthorized('editor@pilot.test', { ...env, PILOT_EDITORS: '' }), false);
  assert.equal(editorAuthorized('local-pilot-import', env), false);
  assert.equal(mayOpenEditorSession(setup, 'GET', 'previewer@pilot.test', env), false);
  assert.equal(mayOpenEditorSession(auth, 'GET', 'previewer@pilot.test', env), false);
  assert.equal(mayOpenEditorSession(setup, 'GET', null, env), false);
  assert.equal(mayOpenEditorSession(setup, 'GET', 'editor@pilot.test', env), true);
  assert.equal(mayOpenEditorSession(save, 'PUT', 'previewer@pilot.test', env), false);
  assert.equal(mayOpenEditorSession(publish, 'POST', 'previewer@pilot.test', env), false);
  assert.equal(mayOpenEditorSession(restore, 'POST', 'previewer@pilot.test', env), false);
  assert.equal(mayOpenEditorSession(previewPage, 'GET', 'previewer@pilot.test', env), true);
  assert.equal(mayOpenEditorSession(photo, 'PUT', 'editor@pilot.test', env), true);
  const previewer = await signIn(new Request('http://127.0.0.1:8788/_pilot/sign-in', {
    method: 'POST',
    body: 'email=previewer@pilot.test',
  }), env);
  assert.equal(previewer.status, 303);
  assert.equal(new URL(previewer.headers.get('location'), 'http://127.0.0.1:8788').pathname, '/_pilot/preview');
  const editor = await signIn(new Request('http://127.0.0.1:8788/_pilot/sign-in', {
    method: 'POST',
    body: 'email=editor@pilot.test',
  }), env);
  assert.equal(new URL(editor.headers.get('location'), 'http://127.0.0.1:8788').pathname, '/_emdash/admin');
});

test('edit mode marks the title and offers notes, including when notes are empty', () => {
  const editing = recipeEditSurface({
    editMode: true,
    entryId: 'entry-1',
    title: 'Weeknight Pasta',
    notes: '',
  });
  const titleRef = JSON.parse(editing.titleRef);
  assert.equal(titleRef.collection, 'recipes');
  assert.equal(titleRef.id, 'entry-1');
  assert.equal(titleRef.field, 'title');
  assert.equal(editing.showNotesSection, false);
  assert.equal(editing.showNotesForm, true);
  assert.equal(editing.notesFormValue, '');
  assert.equal(editing.notesInlineRef, null);

  const multiline = recipeEditSurface({
    editMode: true,
    entryId: 'entry-1',
    title: 'Weeknight Pasta',
    notes: 'Boil the water.\nSalt it.',
  });
  assert.equal(multiline.showNotesSection, false);
  assert.equal(multiline.notesText, 'Boil the water.\nSalt it.');
  assert.equal(multiline.notesFormValue, 'Boil the water.\nSalt it.');
  assert.equal(multiline.notesInlineRef, null);
  assert.equal(multiline.marksIngredients, false);
  assert.equal(multiline.marksSteps, false);
  assert.equal(multiline.marksPhoto, false);
});

test('a viewer does not see edit marks or an empty notes section', () => {
  const viewing = recipeEditSurface({
    editMode: false,
    entryId: 'entry-1',
    title: 'Weeknight Pasta',
    notes: '',
  });
  assert.equal(viewing.titleRef, null);
  assert.equal(viewing.showNotesSection, false);
  assert.equal(viewing.showNotesForm, false);

  const withNotes = recipeEditSurface({
    editMode: false,
    entryId: 'entry-1',
    title: 'Weeknight Pasta',
    notes: 'Boil the water.\nSalt it.',
  });
  assert.equal(withNotes.showNotesSection, true);
  assert.equal(withNotes.notesText, 'Boil the water.\nSalt it.');
  assert.equal(withNotes.showNotesForm, false);
  assert.equal(withNotes.titleRef, null);
});
