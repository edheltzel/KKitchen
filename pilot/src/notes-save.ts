// One notes write at a time. A newer submit waits, and publish stays held until that latest write saves.
export const createNotesFlight = (send: (notes: string) => Promise<boolean>, onResult?: (saved: boolean) => void) => {
  let running = false;
  let pending: string | null = null;
  let release: (() => void) | null = null;
  const hold = new Promise<void>((resolve) => { release = resolve; });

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
        if (pending !== null) continue;
        onResult?.(saved);
        if (saved) release?.();
      }
    } finally {
      running = false;
      if (pending !== null) void pump();
    }
  };

  return {
    hold: () => hold,
    submit(notes: string) {
      pending = notes;
      void pump();
    },
  };
};

export const bindNotesForm = (form: HTMLFormElement): void => {
  const draftEntryId = form.dataset.entryId ?? '';
  const status = form.querySelector('[data-notes-status]');
  const flight = createNotesFlight(async (notes) => {
    const response = await fetch(`/_emdash/api/content/recipes/${encodeURIComponent(draftEntryId)}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-emdash-request': '1' },
      body: JSON.stringify({ data: { notes } }),
    });
    return response.ok;
  }, (saved) => {
    if (status) status.textContent = saved ? 'Draft saved' : 'Draft was not saved';
    document.dispatchEvent(new CustomEvent('emdash:save', { detail: { state: saved ? 'saved' : 'error' } }));
    if (saved) document.dispatchEvent(new CustomEvent('emdash:content-changed', { detail: { collection: 'recipes', id: draftEntryId } }));
  });
  let announced = false;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const notes = String(new FormData(form).get('notes') ?? '');
    if (status) status.textContent = 'Saving draft';
    if (!announced) {
      announced = true;
      document.dispatchEvent(new CustomEvent('emdash:save-pending', { detail: { done: flight.hold() } }));
    }
    document.dispatchEvent(new CustomEvent('emdash:save', { detail: { state: 'saving' } }));
    flight.submit(notes);
  });
};
