// EmDash drops a settled hold, so each save cycle registers a new one and keeps it through a failed retry.
export const createNotesFlight = (send: (notes: string) => Promise<boolean>, onResult?: (saved: boolean) => void) => {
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
        if (pending !== null) continue;
        onResult?.(saved);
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
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const notes = String(new FormData(form).get('notes') ?? '');
    if (status) status.textContent = 'Saving draft';
    document.dispatchEvent(new CustomEvent('emdash:save-pending', { detail: { done: flight.hold() } }));
    document.dispatchEvent(new CustomEvent('emdash:save', { detail: { state: 'saving' } }));
    flight.submit(notes);
  });
};
