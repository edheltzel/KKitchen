// The ticks of ONE recipe, shared by the recipe page and cooking mode. What is on screen is kept in memory, so a tick always
// shows even when the phone refuses to save it; then the view says `unavailable` (a banner with Retry, like ratings and the
// week plan) and Retry saves what is on screen. Reset and the Undo that follows go through the shared Undo slot.
import { TicksUnavailableError, type TicksStore } from './ticks-store.ts';
import type { UndoOffer } from './undo-slot.ts';

interface TicksView {
  checked: ReadonlySet<string>;
  /** The phone could not read or save the checks; they last until this page closes unless Retry works. */
  unavailable: boolean;
}

interface TicksControllerOptions {
  store: TicksStore;
  recipeId: string;
  /** Every item id this recipe has: anything else saved is ignored. */
  itemIds: readonly string[];
  slot: { offer(offer: UndoOffer): void };
}

export function createTicksController({ store, recipeId, itemIds, slot }: TicksControllerOptions) {
  const known = new Set(itemIds);
  let checked = new Set<string>();
  let unavailable = false;
  const pending = new Map<string, boolean>();
  let resetPending = false;
  const listeners = new Set<() => void>();
  const changed = () => listeners.forEach((fn) => fn());
  const mine = (ids: readonly string[]) => new Set(ids.filter((id) => known.has(id)));
  const attempt = (save: () => string[] | void): void => {
    try {
      const merged = save();
      if (merged) checked = mine(merged);
      unavailable = false;
    } catch (error) {
      if (!(error instanceof TicksUnavailableError)) throw error;
      unavailable = true;
    }
  };

  const api = {
    view(): TicksView {
      return { checked: new Set(checked), unavailable };
    },
    subscribe(fn: () => void): () => void {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    init(): void {
      try {
        checked = mine(store.read(recipeId));
        unavailable = false;
      } catch (error) {
        if (!(error instanceof TicksUnavailableError)) throw error;
        unavailable = true;
      }
      changed();
    },
    /** Re-read after another tab or a returning page may have changed them. Does nothing while unsaved checks are on screen. */
    refresh(): void {
      if (unavailable) return;
      api.init();
    },
    toggle(itemId: string): void {
      if (!known.has(itemId)) return;
      const on = !checked.has(itemId);
      if (on) checked.add(itemId);
      else checked.delete(itemId);
      if (!unavailable) attempt(() => store.set(recipeId, itemId, on));
      if (unavailable) pending.set(itemId, on);
      changed();
    },
    /** Untick everything and offer Undo. Returns false when nothing was ticked. */
    reset({ text = 'Checks cleared' }: { text?: string } = {}): boolean {
      if (checked.size === 0) return false;
      const before = [...checked];
      checked = new Set();
      const previous = new Map(pending);
      const alreadyReset = resetPending;
      if (!unavailable) attempt(() => void store.clear(recipeId));
      if (unavailable) {
        resetPending = true;
        pending.clear();
      }
      changed();
      slot.offer({
        text,
        run: () => {
          before.forEach((id) => checked.add(id));
          if (resetPending && !alreadyReset) {
            resetPending = false;
            for (const [id, on] of previous) if (!pending.has(id)) pending.set(id, on);
          }
          if (!unavailable) attempt(() => store.add(recipeId, before));
          if (unavailable) before.forEach(id => pending.set(id, true));
          changed();
        },
        drop: () => {},
      });
      return true;
    },
    /** Replay only local edits so other devices' checks survive a retry. */
    retry(): void {
      attempt(() => {
        if (resetPending) {
          store.clear(recipeId);
          resetPending = false;
        }
        for (const [id, on] of pending) {
          store.set(recipeId, id, on);
          pending.delete(id);
        }
        return store.read(recipeId);
      });
      changed();
    },
  };
  return api;
}
