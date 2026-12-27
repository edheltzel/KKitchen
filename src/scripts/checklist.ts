import { createTicksController } from './ticks-controller';
import { createTicksStore, TICKS_KEY, TicksUnavailableError, type TicksStore } from './ticks-store';
import { phoneStorage } from './phone-storage';
import type { UndoOffer } from './undo-slot';

export function checklist(recipeId: string, boxes: HTMLInputElement[], slot: { offer(next: UndoOffer): void }) {
  const storage = phoneStorage();
  const person = document.documentElement.dataset.person;
  const itemIds = boxes.map((box) => box.dataset.item!);
  const key = person ? `kk:checks:${person}:${recipeId}` : TICKS_KEY;
  const local = createTicksStore({ storage });
  const warning = document.querySelector<HTMLElement>('#checks-sync')!;
  type Snapshot = { checked: string[]; pending: Record<string, boolean> };
  function read(): Snapshot {
    try {
      const data = JSON.parse(storage.getItem(key) ?? 'null');
      return data && Array.isArray(data.checked) && data.pending ? data : { checked: [], pending: {} };
    } catch {
      throw new TicksUnavailableError();
    }
  }
  function save(data: Snapshot) {
    try {
      storage.setItem(key, JSON.stringify(data));
    } catch {
      throw new TicksUnavailableError();
    }
  }
  function change(ids: readonly string[], on: boolean) {
    const data = read();
    const checked = new Set(data.checked);
    for (const id of ids) {
      data.pending[id] = on;
      if (on) checked.add(id);
      else checked.delete(id);
    }
    data.checked = [...checked];
    save(data);
    void sync();
    return data.checked;
  }
  const shared: TicksStore = {
    read: () => read().checked,
    set: (_, id, on) => change([id], on),
    add: (_, ids) => change(ids, true),
    clear: () => change(itemIds, false),
  };
  const ticks = createTicksController({ store: person ? shared : local, recipeId, itemIds, slot });
  let syncing = false;
  async function flush() {
    for (;;) {
      const { pending } = read();
      const changes = Object.entries(pending);
      const response = changes.length
        ? await fetch('/api/ticks', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recipeId, changes }) })
        : await fetch(`/api/ticks?recipe=${encodeURIComponent(recipeId)}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('Checks unavailable');
      const body = await response.json();
      if (!Array.isArray(body.ticks)) throw new Error('Missing checks');
      const data = read();
      for (const [id, value] of changes) if (data.pending[id] === value) delete data.pending[id];
      if (!Object.keys(data.pending).length) {
        data.checked = body.ticks;
        save(data);
        ticks.refresh();
        return;
      }
      save(data);
    }
  }
  async function sync() {
    if (!person || syncing || !itemIds.length) return;
    syncing = true;
    try {
      if (navigator.locks) await navigator.locks.request(key, flush);
      else await flush();
      warning.hidden = true;
    } catch {
      warning.hidden = false;
    } finally {
      syncing = false;
    }
  }
  const refresh = () => { ticks.refresh(); void sync(); };
  addEventListener('storage', (event) => { if (event.key === key) ticks.refresh(); });
  addEventListener('online', refresh);
  addEventListener('pageshow', (event) => { if (event.persisted) refresh(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  warning.querySelector('button')!.addEventListener('click', refresh);
  document.querySelector('#ticks-retry')!.addEventListener('click', ticks.retry);
  for (const box of boxes) box.addEventListener('change', () => ticks.toggle(box.dataset.item!));
  void sync();
  return ticks;
}
