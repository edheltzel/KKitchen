import { pageSession } from './phone-storage';

export function mountNotebook(id: string) {
  const panel = document.querySelector<HTMLElement>('#notebook');
  if (!panel) return;
  const button = document.querySelector<HTMLButtonElement>('#want')!;
  const note = panel.querySelector('textarea')!;
  const form = panel.querySelector('form')!;
  const submit = form.querySelector('button')!;
  const retry = panel.querySelector<HTMLButtonElement>('#reload-note')!;
  const message = panel.querySelector<HTMLElement>('[role=status]')!;
  const wantStatus = document.querySelector<HTMLElement>('#want-status')!;
  const other = panel.querySelector<HTMLElement>('#other-note')!;
  const discard = panel.querySelector<HTMLButtonElement>('#discard-note')!;
  const session = pageSession();
  const draftKey = `kk:note:${document.documentElement.dataset.person}:${id}`;
  let version = '';
  let saved = '';
  function mark(wanted: boolean) {
    button.setAttribute('aria-pressed', String(wanted));
    button.textContent = wanted ? '✓ Want to try' : 'Want to try';
  }
  async function load() {
    button.disabled = note.disabled = submit.disabled = true;
    retry.hidden = true;
    message.textContent = 'Loading…';
    try {
      const response = await fetch(`/api/notebook?id=${encodeURIComponent(id)}`);
      if (!response.ok) throw new Error('Unavailable');
      const result = await response.json();
      saved = result.note;
      version = result.version;
      const raw = session.getItem(draftKey);
      const draft: { note: string; version: string | null } | null = raw ? JSON.parse(raw) : null;
      note.value = draft?.note ?? saved;
      note.disabled = button.disabled = false;
      submit.disabled = note.value === saved;
      mark(result.wanted);
      const conflict = draft && draft.version !== version && note.value !== saved;
      other.hidden = discard.hidden = !conflict;
      other.textContent = conflict ? `Saved on another device: ${saved || '(empty)'}` : '';
      submit.textContent = conflict ? 'Replace saved note' : 'Save note';
      message.textContent = conflict ? 'Note changed on another device. Compare before replacing.' : submit.disabled ? '' : 'Unsaved note restored.';
      wantStatus.textContent = '';
    } catch {
      message.textContent = 'Could not load your notes or list.';
      wantStatus.textContent = 'List unavailable. Retry under My cooking notes.';
      retry.hidden = false;
    }
  }
  async function save(data: { wanted: boolean } | { note: string; version: string }) {
    const action = 'wanted' in data ? button : submit;
    action.disabled = true;
    const status = action === button ? wantStatus : message;
    status.textContent = 'Saving…';
    if (action === submit) note.readOnly = true;
    try {
      const response = await fetch('/api/notebook', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, ...data }),
      });
      if (response.status === 409) {
        await load();
        return;
      }
      if (!response.ok) throw new Error('Save failed');
      const result = await response.json();
      if ('wanted' in data) {
        mark(result.wanted);
        wantStatus.textContent = result.wanted ? 'Added to Favorites → Want to try.' : 'Removed from Want to try.';
      } else {
        version = result.version;
        saved = data.note;
        other.hidden = discard.hidden = true;
        submit.textContent = 'Save note';
        if (saved === note.value) session.removeItem(draftKey);
        message.textContent = saved === note.value ? 'Note saved.' : 'Unsaved changes.';
      }
    } catch {
      status.textContent = 'Could not save. Check your connection and try again.';
    } finally {
      if (action === submit) note.readOnly = false;
      action.disabled = action === submit && (note.disabled || note.value === saved);
    }
  }
  note.addEventListener('input', () => {
    submit.disabled = note.value === saved;
    if (submit.disabled) session.removeItem(draftKey);
    else session.setItem(draftKey, JSON.stringify({ note: note.value, version: other.hidden ? version : null }));
    message.textContent = submit.disabled ? '' : 'Unsaved changes.';
  });
  discard.addEventListener('click', () => {
    note.value = saved;
    other.hidden = discard.hidden = submit.disabled = true;
    submit.textContent = 'Save note';
    message.textContent = '';
    session.removeItem(draftKey);
  });
  form.addEventListener('submit', event => { event.preventDefault(); void save({ note: note.value, version }); });
  button.addEventListener('click', () => void save({ wanted: button.getAttribute('aria-pressed') !== 'true' }));
  retry.addEventListener('click', load);
  void load();
}
