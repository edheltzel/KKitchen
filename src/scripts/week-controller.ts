// A retry and its Undo must use the original dinner, never a fresh read of the other phone's edits.

import { createOpQueue, type Op } from './op-queue.ts';
import { dinnerOn, type Plan, type PlanNote } from './week-plan.ts';
import { WeekConflict, type WeekPlanStore } from './week-store.ts';

interface WeekUndo {
  day: string;
  before: string | null;
  after: string | null;
}

interface PlanOptions {
  offerUndo?: boolean;
  expected?: string | null;
  confirmedDishes?: readonly string[];
}

interface WeekView {
  /** null while unavailable (never loaded, or a load/save failed): the pages then show nothing they cannot trust. */
  plan: Plan | null;
  unavailable: boolean;
  pending: 'loading' | 'saving' | null;
  conflict: string | null;
  note: PlanNote | null;
  undo: WeekUndo | null;
}

export function createWeekController({ store, days }: { store: WeekPlanStore; days: readonly string[] }) {
  let data: Plan | null = null;
  let note: PlanNote | null = null;
  let undo: WeekUndo | null = null;
  let pending: WeekView['pending'] = null;
  let conflict: string | null = null;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((fn) => fn());
  const queue = createOpQueue({
    emit: () => {
      pending = null;
      emit();
    },
    onFail: () => {
      undo = null;
      note = null;
    },
  });

  let refreshing: Promise<void> | undefined;
  const loadOp: Op = {
    kind: 'load',
    run: async () => {
      if (!data || queue.unavailable) {
        pending = 'loading';
        emit();
      }
      const fresh = await store.load();
      if (note && data && dinnerOn(data, note.day) !== dinnerOn(fresh, note.day)) note = null;
      data = fresh;
      if (undo && (data[undo.day]?.legacy || dinnerOn(data, undo.day) !== undo.after)) {
        undo = null;
        note = null;
      }
    },
  };

  function change(day: string, recipeId: string | null, { offerUndo, expected, confirmedDishes }: PlanOptions, reversing?: WeekUndo): Promise<void> {
    if (!days.includes(day)) throw new RangeError('That day is not in the calendar');
    let before: Plan | null = null;
    return queue.enqueue({
      kind: 'write',
      run: async () => {
        if (!before) {
          if (!data || (reversing && undo !== reversing)) return;
          const legacy = data[day]?.legacy;
          const matches = confirmedDishes
            ? legacy?.length === confirmedDishes.length && confirmedDishes.every((id, i) => legacy[i] === id)
            : !legacy && (expected === undefined || dinnerOn(data, day) === expected);
          if (!matches) {
            conflict = day;
            undo = null;
            note = null;
            return;
          }
          if (!legacy && dinnerOn(data, day) === recipeId) return;
          before = data;
        }
        conflict = null;
        undo = null;
        note = null;
        pending = 'saving';
        emit();
        try {
          data = await store.set(day, recipeId, before);
        } catch (error) {
          if (!(error instanceof WeekConflict)) throw error;
          data = error.current;
          if (data[day]?.legacy || dinnerOn(data, day) !== recipeId) {
            conflict = day;
            return;
          }
        }
        const previous = confirmedDishes ? null : dinnerOn(before, day);
        if (offerUndo && !confirmedDishes) undo = { day, before: previous, after: recipeId };
        if (recipeId && !reversing) {
          note = previous ? { kind: 'replaced', day, replaced: previous } : { kind: 'planned', day };
        }
      },
    });
  }

  return {
    view: (): WeekView => ({ plan: queue.unavailable ? null : data, unavailable: queue.unavailable, pending, conflict, note, undo }),
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    init: () => queue.enqueue(loadOp),
    /** Reload from the store (page shown again). Does not paper over a failure. */
    refresh: () => {
      if (queue.unavailable) return Promise.resolve();
      return refreshing ??= queue.enqueue(loadOp).finally(() => { refreshing = undefined; });
    },
    retry: () => {
      conflict = null;
      return queue.retry(loadOp);
    },
    plan: (day: string, recipeId: string, options: PlanOptions = {}) => change(day, recipeId, options),
    remove: (day: string, options: PlanOptions = {}) => change(day, null, { offerUndo: true, ...options }),
    undo: () => undo ? change(undo.day, undo.before, {}, undo) : Promise.resolve(),
    dismissUndo(): void {
      undo = null;
      emit();
    },
  };
}
