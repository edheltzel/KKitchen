// EmDash drops a settled hold, so each save cycle registers a new one and keeps it through a failed retry.
export const createNotesFlight = (send: (notes: string) => Promise<boolean>, onResult?: (saved: boolean, notes: string, latest: boolean) => void) => {
  let running = false;
  let pending: string | null = null;
  let cycle: { hold: Promise<void>; release: () => void } | null = null;

  const currentCycle = () => {
    if (cycle) return cycle;
    let release = () => {};
    const hold = new Promise<void>((resolve) => { release = resolve; });
    cycle = { hold, release };
    return cycle;
  };

  const pump = async (): Promise<void> => {
    if (running) return;
    running = true;
    try {
      while (pending !== null) {
        const notes = pending;
        pending = null;
        let saved = false;
        try {
          saved = await send(notes);
        } catch {
          saved = false;
        }
        const latest = pending === null;
        onResult?.(saved, notes, latest);
        if (!latest) continue;
        if (saved && cycle) {
          cycle.release();
          cycle = null;
        }
      }
    } finally {
      running = false;
      if (pending !== null) void pump();
    }
  };

  return {
    hold: () => currentCycle().hold,
    submit(notes: string) {
      currentCycle();
      pending = notes;
      void pump();
    },
  };
};

type NotesHold = { hold: Promise<void>; fresh: boolean };

export const createNotesGuard = (initial: string) => {
  let saved = initial;
  let open: { hold: Promise<void>; release: () => void } | null = null;

  const openHold = (): NotesHold => {
    if (open) return { hold: open.hold, fresh: false };
    let release = () => {};
    const hold = new Promise<void>((resolve) => { release = resolve; });
    open = { hold, release };
    return { hold, fresh: true };
  };

  const release = () => {
    if (!open) return;
    open.release();
    open = null;
  };

  return {
    wrote(text: string) {
      saved = text;
    },
    edit(value: string): NotesHold | null {
      if (value === saved) {
        release();
        return null;
      }
      return openHold();
    },
    finish(ok: boolean, written: string, field: string): { status: 'saved' | 'unsaved' | 'failed'; hold: NotesHold | null } {
      if (ok) saved = written;
      if (!ok) {
        if (field === saved) release();
        return { status: 'failed', hold: field === saved ? null : openHold() };
      }
      if (field === saved) {
        release();
        return { status: 'saved', hold: null };
      }
      return { status: 'unsaved', hold: openHold() };
    },
  };
};

export const bindNotesForm = (form: HTMLFormElement): void => {
  const draftEntryId = form.dataset.entryId ?? '';
  const status = form.querySelector('[data-notes-status]');
  const field = form.querySelector('textarea');
  const guard = createNotesGuard(field?.value ?? '');
  let announced: Promise<void> | null = null;
  const announce = (next: NotesHold | null) => {
    if (!next?.fresh || announced === next.hold) return;
    announced = next.hold;
    document.dispatchEvent(new CustomEvent('emdash:save-pending', { detail: { done: next.hold } }));
    next.hold.then(() => {
      if (announced === next.hold) announced = null;
    });
  };
  let retrying = false;
  field?.addEventListener('input', () => {
    const next = guard.edit(field.value);
    if (status && !retrying) status.textContent = next ? 'Notes are not saved' : '';
    announce(next);
  });
  const flight = createNotesFlight(async (notes) => {
    const response = await fetch(`/_emdash/api/content/recipes/${encodeURIComponent(draftEntryId)}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-emdash-request': '1' },
      body: JSON.stringify({ data: { notes } }),
    });
    return response.ok;
  }, (saved, notes, latest) => {
    if (saved) guard.wrote(notes);
    if (!latest) return;
    const result = guard.finish(saved, notes, field?.value ?? '');
    retrying = result.status === 'failed';
    if (status) status.textContent = result.status === 'saved' ? 'Draft saved' : result.status === 'failed' ? 'Draft was not saved' : 'Notes are not saved';
    announce(result.hold);
    document.dispatchEvent(new CustomEvent('emdash:save', { detail: { state: saved ? 'saved' : 'error' } }));
    if (saved) document.dispatchEvent(new CustomEvent('emdash:content-changed', { detail: { collection: 'recipes', id: draftEntryId } }));
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const notes = String(new FormData(form).get('notes') ?? '');
    retrying = false;
    if (status) status.textContent = 'Saving draft';
    document.dispatchEvent(new CustomEvent('emdash:save-pending', { detail: { done: flight.hold() } }));
    document.dispatchEvent(new CustomEvent('emdash:save', { detail: { state: 'saving' } }));
    flight.submit(notes);
  });
};
