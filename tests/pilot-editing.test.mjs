import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editorFrom, editorProofMatches, isPrivatePhoto, mayOpenEditorSession, privatePhotoHeaders, signIdentity, signIn, withoutEditorContext } from '../pilot/src/gate.ts';
import { renderRecipeArticle, textareaSource } from '../pilot/src/recipe-article.ts';

const env = {
  PILOT_SECRET: 'local-pilot',
  PILOT_IDENTITIES: 'editor@pilot.test,previewer@pilot.test',
  PILOT_EDITORS: 'editor@pilot.test',
  PILOT_EDITOR_SECRET: 'local-editor-proof',
  PILOT_IMPORT_SECRET: 'local-pilot-import',
};

const setup = new URL('http://127.0.0.1:8788/_emdash/api/setup/dev-bypass?content=0');
const auth = new URL('http://127.0.0.1:8788/_emdash/api/auth/dev-bypass');
const save = new URL('http://127.0.0.1:8788/_emdash/api/content/recipes/entry-1');
const publish = new URL('http://127.0.0.1:8788/_emdash/api/content/recipes/entry-1/publish');
const restore = new URL('http://127.0.0.1:8788/_emdash/api/revisions/rev-1/restore');
const previewPage = new URL('http://127.0.0.1:8788/recipes/entry-1?_preview=token');
const photo = new URL('http://127.0.0.1:8788/photos/fried-chicken.jpg');
const media = new URL('http://127.0.0.1:8788/_emdash/media/photos/fried-chicken.jpg');

const cookies = (response) => response.headers.getSetCookie?.() ?? [];

test('an address accepted by the sign-in form is not enough to open an editor session', async () => {
  assert.equal(editorProofMatches('editor@pilot.test', env), false);
  assert.equal(editorProofMatches(env.PILOT_SECRET, env), false);
  assert.equal(editorProofMatches(env.PILOT_EDITOR_SECRET, env), true);
  assert.equal(editorProofMatches(env.PILOT_EDITOR_SECRET, { ...env, PILOT_EDITOR_SECRET: '' }), false);
  const forged = await signIdentity('editor@pilot.test', env.PILOT_SECRET);
  const forgedRequest = new Request(setup, { headers: { cookie: `pilot-identity=${encodeURIComponent(forged)}; astro-session=editor-session; emdash-edit-mode=true` } });
  assert.equal(await editorFrom(forgedRequest, env), null);
  assert.equal(mayOpenEditorSession(setup, await editorFrom(forgedRequest, env)), false);
  assert.equal(mayOpenEditorSession(auth, null), false);
  assert.equal(mayOpenEditorSession(save, null), false);
  assert.equal(mayOpenEditorSession(publish, null), false);
  assert.equal(mayOpenEditorSession(restore, null), false);
  assert.equal(mayOpenEditorSession(previewPage, null), true);
  assert.equal(withoutEditorContext(forgedRequest).headers.get('cookie'), `pilot-identity=${encodeURIComponent(forged)}`);
  const addressOnly = await signIn(new Request('http://127.0.0.1:8788/_pilot/sign-in', {
    method: 'POST',
    body: 'email=editor@pilot.test',
  }), env);
  assert.equal(addressOnly.status, 403);
  assert.equal(cookies(addressOnly).length, 0);
  const previewer = await signIn(new Request('http://127.0.0.1:8788/_pilot/sign-in', {
    method: 'POST',
    body: 'email=previewer@pilot.test',
  }), env);
  assert.equal(previewer.status, 303);
  assert.equal(new URL(previewer.headers.get('location'), 'http://127.0.0.1:8788').pathname, '/_pilot/preview');
  const cleared = cookies(previewer).join('\n');
  assert.match(cleared, /pilot-editor=; Path=\/; Max-Age=0/);
  assert.match(cleared, /astro-session=; Path=\/; Max-Age=0/);
  assert.match(cleared, /emdash-edit-mode=; Path=\/; Max-Age=0/);
  const editor = await signIn(new Request('http://127.0.0.1:8788/_pilot/sign-in', {
    method: 'POST',
    body: `email=editor@pilot.test&editor_key=${env.PILOT_EDITOR_SECRET}`,
  }), env);
  assert.equal(new URL(editor.headers.get('location'), 'http://127.0.0.1:8788').pathname, '/_emdash/admin');
  const editorCookie = cookies(editor).find((cookie) => cookie.startsWith('pilot-editor='));
  const editorRequest = new Request(setup, { headers: { cookie: editorCookie.split(';')[0] } });
  assert.equal(await editorFrom(editorRequest, env), 'editor@pilot.test');
  assert.equal(mayOpenEditorSession(setup, await editorFrom(editorRequest, env)), true);
  assert.equal(isPrivatePhoto(photo), true);
  assert.equal(isPrivatePhoto(media), true);
  assert.equal(mayOpenEditorSession(media, null), false);
  assert.equal(mayOpenEditorSession(photo, null), true);
  const hidden = privatePhotoHeaders(new Headers({ 'cache-control': 'public, max-age=3600' }));
  assert.equal(hidden.get('cache-control'), 'private, no-store');
  assert.equal(hidden.get('cdn-cache-control'), 'no-store');
});

const entry = (editing, notes) => ({
  id: 'p760f19ca2924f3fb',
  edit: editing
    ? {
      'data-emdash-ref': JSON.stringify({ collection: 'recipes', id: '01ENTRY', status: 'published', hasDraft: true }),
      title: { 'data-emdash-ref': JSON.stringify({ collection: 'recipes', id: '01ENTRY', field: 'title', status: 'published', hasDraft: true }) },
    }
    : {},
  data: {
    title: 'Weeknight Pasta',
    notes,
    kitchen_id: 'example-weeknight-pasta',
    payload: {
      minutes: 25,
      serves: 4,
      meal: 'dinner',
      groups: [{ title: 'Pasta', items: [{ id: 'spaghetti', text: '250 g spaghetti' }] }],
      steps: [{ text: 'Boil the spaghetti.' }],
    },
    photo_inventory: { key: 'photos/fried-chicken.jpg', migrated: true },
  },
});

test('edit mode keeps the native title mark and a notes form that can publish', () => {
  const html = renderRecipeArticle(entry(true, '\nBoil the water.\nSalt it.'));
  const title = html.match(/<h1 data-emdash-ref="([^"]+)">/);
  const article = html.match(/<article[^>]*data-emdash-ref="([^"]+)"/);
  const titleRef = JSON.parse(title[1].replaceAll('&quot;', '"'));
  const entryRef = JSON.parse(article[1].replaceAll('&quot;', '"'));
  assert.equal(titleRef.field, 'title');
  assert.equal(titleRef.id, '01ENTRY');
  assert.equal(titleRef.hasDraft, true);
  assert.equal(entryRef.status, 'published');
  assert.equal(entryRef.hasDraft, true);
  assert.equal(html.includes('data-notes-editor'), true);
  assert.equal(html.includes('<textarea id="pilot-notes" name="notes" rows="6">\n\nBoil the water.\nSalt it.</textarea>'), true);
  assert.equal(textareaSource('\nBoil the water.\nSalt it.'), '\n\nBoil the water.\nSalt it.');
  assert.equal(html.includes('data-ingredient-id="spaghetti"'), true);
  assert.equal(html.includes('<li data-ingredient-id="spaghetti" data-emdash-ref'), false);
  assert.equal(html.includes('<ol><li data-emdash-ref'), false);
  assert.equal(html.includes('<img src="/photos/fried-chicken.jpg" alt="">'), true);
  assert.equal(html.includes('<img data-emdash-ref'), false);
  assert.equal(html.includes('>Notes</h2>'), false);
});

test('a viewer does not see edit marks or an empty notes section', () => {
  const empty = renderRecipeArticle(entry(false, ''));
  assert.equal(empty.includes('data-emdash-ref'), false);
  assert.equal(empty.includes('data-notes-editor'), false);
  assert.equal(empty.includes('>Notes</h2>'), false);
  const notes = renderRecipeArticle(entry(false, '\nBoil the water.\nSalt it.'));
  assert.equal(notes.includes('data-emdash-ref'), false);
  assert.equal(notes.includes('data-notes-editor'), false);
  assert.equal(notes.includes('<p data-notes style="white-space: pre-wrap">\nBoil the water.\nSalt it.</p>'), true);
});
