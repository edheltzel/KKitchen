import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import astro from '@astrojs/vite-plugin-astro';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { editorFrom, editorProofMatches, identityFrom, isPrivatePhoto, mayOpenEditorSession, privatePhotoHeaders, signIdentity, signIn, withoutEditorContext } from '../pilot/src/gate.ts';
import { bindNotesForm, createNotesFlight, createNotesGuard } from '../pilot/src/notes-save.ts';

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
const media = new URL('http://127.0.0.1:8788/_emdash/api/media/file/photos/fried-chicken.jpg');
const wrongMedia = new URL('http://127.0.0.1:8788/_emdash/media/photos/fried-chicken.jpg');

const cookies = (response) => response.headers.getSetCookie?.() ?? [];

const annotation = (value, fields = {}) => new Proxy(fields, {
  get(target, prop) {
    if (prop === 'data-emdash-ref') return value;
    return target[prop];
  },
  ownKeys: () => ['data-emdash-ref'],
  getOwnPropertyDescriptor: (_, prop) => (prop === 'data-emdash-ref' ? { configurable: true, enumerable: true, value } : undefined),
});

let server;
const rendered = async (entry) => {
  if (!server) {
    server = await createServer({
      root: './pilot',
      server: { middlewareMode: true },
      appType: 'custom',
      logLevel: 'error',
      plugins: [astro()],
    });
  }
  const mod = await server.ssrLoadModule('/src/components/RecipeArticle.astro');
  const container = await AstroContainer.create();
  return container.renderToString(mod.default, { props: { entry } });
};
after(async () => { if (server) await server.close(); });

test('an address accepted by the sign-in form is not enough to open an editor session', async () => {
  assert.equal(editorProofMatches('editor@pilot.test', env), false);
  assert.equal(editorProofMatches(env.PILOT_SECRET, env), false);
  assert.equal(editorProofMatches(env.PILOT_EDITOR_SECRET, env), true);
  assert.equal(editorProofMatches(env.PILOT_EDITOR_SECRET, { ...env, PILOT_EDITOR_SECRET: '' }), false);
  const forged = await signIdentity('editor@pilot.test', env.PILOT_SECRET);
  const forgedEditor = await signIdentity('editor@pilot.test', env.PILOT_SECRET);
  const forgedRequest = new Request(setup, { headers: { cookie: `pilot-identity=${encodeURIComponent(forged)}; pilot-editor=${encodeURIComponent(forgedEditor)}; astro-session=editor-session; emdash-edit-mode=true` } });
  assert.equal(await editorFrom(forgedRequest, env), null);
  assert.equal(mayOpenEditorSession(setup, await editorFrom(forgedRequest, env)), false);
  assert.equal(mayOpenEditorSession(auth, null), false);
  assert.equal(mayOpenEditorSession(save, null), false);
  assert.equal(mayOpenEditorSession(publish, null), false);
  assert.equal(mayOpenEditorSession(restore, null), false);
  assert.equal(mayOpenEditorSession(previewPage, null), true);
  assert.equal(withoutEditorContext(forgedRequest).headers.get('cookie'), `pilot-identity=${encodeURIComponent(forged)}; pilot-editor=${encodeURIComponent(forgedEditor)}`);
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
  const identityCookie = cookies(editor).find((cookie) => cookie.startsWith('pilot-identity='));
  const editorCookie = cookies(editor).find((cookie) => cookie.startsWith('pilot-editor='));
  const editorRequest = new Request(setup, { headers: { cookie: `${identityCookie.split(';')[0]}; ${editorCookie.split(';')[0]}` } });
  assert.equal(await editorFrom(editorRequest, env), 'editor@pilot.test');
  assert.equal(mayOpenEditorSession(setup, await editorFrom(editorRequest, env)), true);
  const previewerIdentity = await signIdentity('previewer@pilot.test', env.PILOT_SECRET);
  const mismatched = new Request(setup, { headers: { cookie: `pilot-identity=${encodeURIComponent(previewerIdentity)}; ${editorCookie.split(';')[0]}; astro-session=editor-session` } });
  assert.equal(await editorFrom(mismatched, env), null);
  assert.equal(mayOpenEditorSession(setup, await editorFrom(mismatched, env)), false);
  assert.equal(withoutEditorContext(mismatched).headers.get('cookie')?.includes('astro-session'), false);
  assert.equal(isPrivatePhoto(photo), true);
  assert.equal(isPrivatePhoto(media), true);
  assert.equal(isPrivatePhoto(wrongMedia), false);
  assert.equal(mayOpenEditorSession(media, null), false);
  assert.equal(mayOpenEditorSession(photo, null), true);
  const hidden = privatePhotoHeaders(new Headers({ 'cache-control': 'public, max-age=31536000, immutable' }));
  assert.equal(hidden.get('cache-control'), 'private, no-store');
  assert.equal(hidden.get('cdn-cache-control'), 'no-store');
  const broken = new Request(photo, { headers: { cookie: `pilot-identity=${encodeURIComponent(previewerIdentity)}; pilot-editor=%` } });
  assert.equal(await identityFrom(broken, env), 'previewer@pilot.test');
  assert.equal(await editorFrom(broken, env), null);
  const allowedSignature = `${btoa('editor@pilot.test')}.%%%`;
  const badSignature = new Request(photo, { headers: { cookie: `pilot-identity=${encodeURIComponent(previewerIdentity)}; pilot-editor=${encodeURIComponent(allowedSignature)}` } });
  assert.equal(await editorFrom(badSignature, env), null);
  assert.equal(await identityFrom(badSignature, env), 'previewer@pilot.test');
});

const entry = (editing, notes) => ({
  id: 'p760f19ca2924f3fb',
  edit: editing
    ? annotation(JSON.stringify({ collection: 'recipes', id: '01ENTRY', status: 'published', hasDraft: true }), {
      title: { 'data-emdash-ref': JSON.stringify({ collection: 'recipes', id: '01ENTRY', field: 'title', status: 'published', hasDraft: true }) },
    })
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

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

test('a newer notes save stays held when an earlier write is still running or fails', async () => {
  const calls = [];
  const waiting = [];
  const flight = createNotesFlight((notes) => {
    calls.push(notes);
    return new Promise((resolve) => { waiting.push(resolve); });
  });
  let released = false;
  flight.hold().then(() => { released = true; });
  flight.submit('older draft');
  flight.submit('newer draft');
  await flush();
  assert.deepEqual(calls, ['older draft']);
  waiting.shift()(true);
  await flush();
  assert.equal(released, false);
  assert.deepEqual(calls, ['older draft', 'newer draft']);
  waiting.shift()(false);
  await flush();
  assert.equal(released, false);
  flight.submit('retried draft');
  await flush();
  assert.deepEqual(calls, ['older draft', 'newer draft', 'retried draft']);
  waiting.shift()(true);
  const firstHold = flight.hold();
  await firstHold;
  assert.equal(released, true);
  const laterHold = flight.hold();
  assert.notEqual(laterHold, firstHold);
  let laterReleased = false;
  laterHold.then(() => { laterReleased = true; });
  flight.submit('later draft');
  await flush();
  assert.equal(laterReleased, false);
  assert.equal(calls.at(-1), 'later draft');
  waiting.shift()(false);
  await flush();
  assert.equal(laterReleased, false);
  flight.submit('later retry');
  await flush();
  waiting.shift()(true);
  await laterHold;
  assert.equal(laterReleased, true);
});

test('an unsaved notes edit holds publish until that text is saved', async () => {
  // Publish reloads away notes typed after the last save, including edits made while a save is running.
  const guard = createNotesGuard('saved notes');
  const typed = guard.edit('saved notes plus more');
  assert.equal(typed?.fresh, true);
  let released = false;
  typed.hold.then(() => { released = true; });
  const duringSave = guard.finish(true, 'saved notes', 'saved notes plus more');
  assert.equal(duringSave.status, 'unsaved');
  assert.equal(duringSave.hold?.hold, typed.hold);
  await flush();
  assert.equal(released, false);
  const saved = guard.finish(true, 'saved notes plus more', 'saved notes plus more');
  assert.equal(saved.status, 'saved');
  await typed.hold;
  assert.equal(released, true);
  const again = guard.edit('another replacement');
  assert.equal(again?.fresh, true);
  assert.notEqual(again.hold, typed.hold);
});

test('a failed notes save says it was not saved and remembers the last completed write', async () => {
  const guard = createNotesGuard('old');
  guard.wrote('saved while queued');
  const matched = guard.finish(false, 'newer failed', 'saved while queued');
  assert.equal(matched.status, 'failed');
  assert.equal(matched.hold, null);
  const stillTyped = guard.finish(false, 'typed', 'typed');
  assert.equal(stillTyped.status, 'failed');
  assert.notEqual(stillTyped.hold, null);
});

test('a queued newer notes save still records the earlier success', async () => {
  const waiting = [];
  const seen = [];
  const flight = createNotesFlight((notes) => new Promise((resolve) => waiting.push({ notes, resolve })), (ok, notes, latest) => {
    seen.push({ ok, notes, latest });
  });
  const first = flight.hold();
  flight.submit('older');
  await flush();
  flight.submit('newer');
  waiting[0].resolve(true);
  await flush();
  assert.deepEqual(seen, [{ ok: true, notes: 'older', latest: false }]);
  let firstReleased = false;
  first.then(() => { firstReleased = true; });
  await flush();
  assert.equal(firstReleased, false);
  waiting[1].resolve(false);
  await flush();
  assert.deepEqual(seen[1], { ok: false, notes: 'newer', latest: true });
  await flush();
  assert.equal(firstReleased, false);
});

const bindForm = (field, status, fetchImpl) => {
  const holds = [];
  const form = {
    dataset: { entryId: 'entry-1' },
    querySelector(sel) {
      if (sel === 'textarea') return field;
      if (sel === '[data-notes-status]') return status;
      return null;
    },
    addEventListener(type, fn) { this.listeners[type] = fn; },
    listeners: {},
  };
  const previous = { document: globalThis.document, fetch: globalThis.fetch, FormData: globalThis.FormData };
  globalThis.document = { dispatchEvent(event) { if (event.type === 'emdash:save-pending') holds.push(event.detail.done); } };
  globalThis.fetch = fetchImpl;
  globalThis.FormData = class { get() { return field.value; } };
  bindNotesForm(form);
  return {
    holds,
    submit() { form.listeners.submit({ preventDefault() {} }); },
    restore() {
      globalThis.document = previous.document;
      globalThis.fetch = previous.fetch;
      globalThis.FormData = previous.FormData;
    },
  };
};

test('a failed notes save keeps its retry message after the notes are restored', async () => {
  const field = { value: 'saved notes', listeners: {}, addEventListener(type, fn) { this.listeners[type] = fn; } };
  const status = { textContent: '' };
  let resolveSave;
  const bound = bindForm(field, status, () => new Promise((resolve) => { resolveSave = resolve; }));
  try {
    field.value = 'attempt that fails';
    bound.submit();
    resolveSave({ ok: false });
    await flush();
    field.value = 'saved notes';
    field.listeners.input();
    assert.equal(status.textContent, 'Draft was not saved');
  } finally {
    bound.restore();
  }
});

test('the notes form remembers an earlier success when a later save fails', async () => {
  const field = { value: '', listeners: {}, addEventListener(type, fn) { this.listeners[type] = fn; } };
  const status = { textContent: '' };
  const waiting = [];
  const bound = bindForm(field, status, () => new Promise((resolve) => waiting.push(resolve)));
  try {
    field.value = 'older success';
    bound.submit();
    await flush();
    field.value = 'newer failed';
    bound.submit();
    await flush();
    waiting[0]({ ok: true });
    await flush();
    waiting[1]({ ok: false });
    await flush();
    const failedHold = bound.holds.at(-1);
    let released = false;
    failedHold.then(() => { released = true; });
    field.value = 'older success';
    field.listeners.input();
    await flush();
    assert.equal(released, true);
    assert.equal(status.textContent, 'Draft was not saved');
  } finally {
    bound.restore();
  }
});

test('the announced notes hold stays open until the current text is saved', async () => {
  const holds = [];
  const field = { value: 'saved notes', listeners: {}, addEventListener(type, fn) { this.listeners[type] = fn; } };
  const status = { textContent: '' };
  const form = {
    dataset: { entryId: 'entry-1' },
    querySelector(sel) {
      if (sel === 'textarea') return field;
      if (sel === '[data-notes-status]') return status;
      return null;
    },
    addEventListener() {},
  };
  const previous = globalThis.document;
  globalThis.document = { dispatchEvent(event) { if (event.type === 'emdash:save-pending') holds.push(event.detail.done); } };
  try {
    bindNotesForm(form);
    field.value = 'unsaved replacement';
    field.listeners.input();
    const hold = holds.at(-1);
    let released = false;
    hold.then(() => { released = true; });
    await flush();
    assert.equal(released, false);
    assert.equal(status.textContent, 'Notes are not saved');
  } finally {
    globalThis.document = previous;
  }
});

test('edit mode keeps the native title mark and a notes field', async () => {
  const html = await rendered(entry(true, '\nBoil the water.\nSalt it.'));
  const title = html.match(/<h1\b([^>]*)>/);
  const article = html.match(/<article([^>]*)>/);
  const titleRef = JSON.parse(title[1].match(/data-emdash-ref="([^"]+)"/)[1].replaceAll('&quot;', '"'));
  const entryRef = JSON.parse(article[1].match(/data-emdash-ref="([^"]+)"/)[1].replaceAll('&quot;', '"'));
  assert.equal(titleRef.field, 'title');
  assert.equal(titleRef.id, '01ENTRY');
  assert.equal(titleRef.hasDraft, true);
  assert.equal(entryRef.status, 'published');
  assert.equal(entryRef.hasDraft, true);
  assert.equal(html.includes('data-notes-editor'), true);
  assert.match(html, /<textarea\b(?=[^>]*\bid="pilot-notes")(?=[^>]*\bname="notes")[^>]*>\s*\n\nBoil the water\.\nSalt it\.<\/textarea>/);
  assert.equal(html.includes('data-ingredient-id="spaghetti"'), true);
  assert.equal(html.includes('data-ingredient-id="spaghetti" data-emdash-ref'), false);
  assert.equal(html.includes('<img src="/photos/fried-chicken.jpg"'), true);
  assert.equal(html.includes('<img data-emdash-ref'), false);
  assert.equal(html.includes('>Notes</h2>'), false);
});

test('a viewer does not see edit marks or an empty notes section', async () => {
  const empty = await rendered(entry(false, ''));
  assert.equal(empty.includes('data-emdash-ref'), false);
  assert.equal(empty.includes('data-notes-editor'), false);
  assert.equal(empty.includes('>Notes</h2>'), false);
  const notes = await rendered(entry(false, '\nBoil the water.\nSalt it.'));
  assert.equal(notes.includes('data-emdash-ref'), false);
  assert.equal(notes.includes('data-notes-editor'), false);
  assert.match(notes, /<p\b(?=[^>]*\bdata-notes\b)(?=[^>]*white-space:\s*pre-wrap)[^>]*>\s*\nBoil the water\.\nSalt it\.<\/p>/);
});
