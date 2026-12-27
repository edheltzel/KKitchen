import { tap } from './haptic';
import { pageSession, phoneStorage } from './phone-storage';
import { editorCopy, matchesEditor } from './recipe-copy';

const storage = phoneStorage();
const person = document.documentElement.dataset.person;
const forms = document.querySelectorAll<HTMLFormElement>('#quick-link, .kk-form');
const remove = document.querySelector<HTMLButtonElement>('#delete-recipe');
const sheet = document.querySelector<HTMLDialogElement>('#delete-sheet');
const confirmDelete = document.querySelector<HTMLButtonElement>('#delete-confirm');
const atRisk = new Set<HTMLFormElement>();
let busy = false;

function restore(form: HTMLFormElement, data: URLSearchParams) {
  for (const field of form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea')) {
    if (field.type === 'hidden' || field.closest('[data-recipe-rows]')) continue;
    field.value = field.type === 'file' ? '' : data.get(field.name) ?? '';
  }
  for (const group of form.querySelectorAll<HTMLElement>('[data-recipe-rows]')) {
    const list = group.querySelector('ol')!;
    const template = list.querySelector('li')!;
    const rows = [];
    for (const [name, text] of data) {
      if (!name.startsWith(group.dataset.prefix!)) continue;
      const row = template.cloneNode(true);
      if (!(row instanceof HTMLLIElement)) continue;
      const field = row.querySelector('textarea')!;
      field.name = name;
      field.value = text;
      rows.push(row);
    }
    list.replaceChildren(...rows);
    group.dispatchEvent(new Event('rowsrestored'));
  }
}

function protect(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = true;
}

const dirty = new Set<HTMLFormElement>();
function trackChanges(form: HTMLFormElement, changed: boolean) {
  if (changed) dirty.add(form);
  else dirty.delete(form);
  if (dirty.size) addEventListener('beforeunload', protect);
  else removeEventListener('beforeunload', protect);
}

function keepChanges(form: HTMLFormElement) {
  const original = editorCopy(new FormData(form));
  const start = original.toString();
  const key = person && `kk:editor:${person}:${form.getAttribute('id')}:${original.get('id') ?? ''}`;
  const recovery = form.querySelector<HTMLElement>('[data-recovery]')!;
  const status = recovery.querySelector('p')!;
  const resume = form.closest('details')?.querySelector<HTMLElement>('[data-resume]');
  const photo = form.querySelector<HTMLInputElement>('[name=photo]');
  let missingPhoto = false;

  function notice(message: string) {
    recovery.hidden = !message;
    if (status.textContent !== message) status.textContent = message;
    if (resume) resume.hidden = !message;
  }

  function forget() {
    try {
      if (key) storage.removeItem(key);
    } catch {
      alert('This device could not remove the local copy. It may appear next time.');
    }
    trackChanges(form, false);
    atRisk.delete(form);
    notice('');
  }

  let raw;
  try {
    raw = key && storage.getItem(key);
  } catch {
    notice('This device could not load unsaved changes.');
  }
  if (raw && raw !== start) {
    const copy = new URLSearchParams(raw);
    if (matchesEditor(original, copy)) {
      restore(form, copy);
      missingPhoto = copy.has('photo');
      trackChanges(form, true);
      notice(missingPhoto ? 'Text restored. Choose your photo again.' : 'Unsaved changes restored from this device.');
    } else {
      notice('The recipe changed. Copy any earlier text you need before editing.');
      const previous = document.createElement('textarea');
      previous.readOnly = true;
      previous.className = 'textarea textarea-bordered w-full';
      previous.setAttribute('aria-label', 'Earlier changes');
      previous.value = [...copy].filter(([name]) => !['version', 'id', 'photo'].includes(name)).map(([, value]) => value).join('\n');
      recovery.append(previous);
    }
  }

  function remember() {
    const data = editorCopy(new FormData(form));
    if (missingPhoto) data.set('photo', 'reselect');
    const text = data.toString();
    if (text === start) return forget();
    trackChanges(form, true);
    atRisk.add(form);
    if (key) {
      try {
        storage.setItem(key, text);
        if (!photo?.files?.length) atRisk.delete(form);
        if (missingPhoto) notice('Choose your photo again.');
        else notice(data.has('photo') ? 'Only text is kept on this device.' : 'Unsaved changes kept on this device.');
        return;
      } catch {
        // The browser may deny storage or run out of space while the form is open.
      }
    }
    notice('This device cannot keep your changes. Save before leaving.');
  }

  form.addEventListener('input', (event) => {
    if (event.target === photo) missingPhoto = false;
    remember();
  });
  recovery.querySelector('[data-discard]')!.addEventListener('click', () => {
    if (!confirm('Discard your unsaved changes on this device?')) return;
    missingPhoto = false;
    recovery.querySelector('textarea')?.remove();
    restore(form, original);
    form.dispatchEvent(new Event('input'));
    form.querySelector<HTMLInputElement>('input:not([type=hidden])')?.focus();
  });
  return { forget, missingPhoto: () => missingPhoto };
}

function rejectedField(message: string) {
  if (message.includes('at least one step')) return '[name^="step:"]';
  if (message.includes('at least one ingredient')) return '[name=ingredients], [name^="ingredient-"]';
  if (message.includes('link')) return '[name=source]';
  if (message.includes('photo')) return '[name=photo]';
  if (message.includes('needs a name')) return '[name=name]';
  if (message.includes('minutes')) return '[name=minutes]';
  if (/serving/i.test(message)) return '[name=serves]';
}

function saved(path: string, message: string) {
  const session = pageSession();
  const key = `kk-recipe-saved:${path}`;
  try {
    session.setItem(key, message);
    if (session.getItem(key) === message) return;
  } catch {
    // A successful save must still be confirmed when session storage is unavailable.
  }
  alert(message);
}

for (const form of forms) {
  const copy = keepChanges(form);
  const error = form.querySelector<HTMLElement>('.kk-form-error')!;
  const message = error.querySelector('p')!;
  const retry = error.querySelector<HTMLButtonElement>('[data-retry]')!;
  const actions = form.querySelector('.kk-save-row, button[type=submit]')!;
  let invalid: HTMLElement | null = null;
  let hint: string | null = null;

  function clearError() {
    if (invalid) {
      invalid.removeAttribute('aria-invalid');
      if (hint) invalid.setAttribute('aria-describedby', hint);
      else invalid.removeAttribute('aria-describedby');
      invalid = null;
    }
    error.hidden = true;
  }
  form.addEventListener('input', clearError);

  function showError(text: string, field?: string) {
    const section = form.closest('details');
    if (section) section.open = true;
    invalid = field ? form.querySelector<HTMLElement>(field) : null;
    if (invalid) {
      hint = invalid.getAttribute('aria-describedby');
      invalid.setAttribute('aria-invalid', 'true');
      invalid.setAttribute('aria-describedby', hint ? `${hint} ${message.id}` : message.id);
    }
    (invalid?.closest('[data-recipe-rows], label') ?? invalid ?? actions).before(error);
    message.textContent = text;
    error.hidden = false;
    const target = invalid ?? message;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'center' });
  }

  async function send(button: HTMLElement | null) {
    if (busy) return;
    const deleting = !!confirmDelete && button === confirmDelete;
    const draft = button?.getAttribute('name') === 'draft';
    if (draft) {
      for (const field of form.querySelectorAll<HTMLInputElement>('input')) if (!field.reportValidity()) return;
    }
    if (!deleting && copy.missingPhoto() && !confirm('Your photo was not restored. Save without uploading a photo?')) return;
    if ([...atRisk].some((other) => other !== form) && !confirm('The other form has changes this device cannot keep. Save and leave anyway?')) return;
    clearError();
    const data = new FormData(form, deleting ? null : button);
    const quick = data.has('linkOnly');
    const params = deleting && new URLSearchParams({ id: String(data.get('id')), version: String(data.get('version')) });
    const label = button?.textContent ?? '';
    if (button) button.textContent = deleting ? 'Deleting…' : 'Saving…';
    busy = true;
    for (const editor of forms) editor.inert = true;
    if (remove) remove.disabled = true;
    tap();
    let rejection = '';
    let destination = '';
    try {
      const response = deleting
        ? await fetch(`${form.action}?${params}`, { method: 'DELETE', mode: 'same-origin' })
        : await fetch(form.action, { method: 'POST', body: data, mode: 'same-origin' });
      if (response.status === 422 || response.status === 401) rejection = await response.text();
      if (deleting && response.status === 204) destination = '/';
      if (!deleting && response.ok && response.redirected) {
        const path = new URL(response.url).pathname;
        if (draft ? path === '/recipe/new/' : /^\/recipe\/(?:saved\/)?[a-z0-9-]+\/$/.test(path)) destination = path;
      }
    } catch {
      // Network failures use the same in-place retry as an unavailable service.
    }
    if (destination) {
      copy.forget();
      removeEventListener('beforeunload', protect);
      if (!deleting) saved(destination, draft ? 'Draft saved.' : quick ? 'Link saved.' : 'Recipe saved.');
      if (draft && destination === location.pathname) {
        history.replaceState(null, '', '#drafts');
        location.reload();
      } else location.replace(draft ? `${destination}#drafts` : destination);
      return;
    }
    busy = false;
    for (const editor of forms) editor.inert = false;
    if (remove) remove.disabled = false;
    if (button) button.textContent = label;
    retry.hidden = !!rejection || deleting;
    retry.onclick = () => form.requestSubmit(button);
    const failure = deleting ? 'Could not delete. Try again.' : 'Could not save. Your entries are still here.';
    showError(rejection || failure, rejectedField(rejection));
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void send(event.submitter);
  });
  remove?.addEventListener('click', () => sheet?.showModal());
  confirmDelete?.addEventListener('click', () => {
    sheet?.close();
    void send(confirmDelete);
  });
}
