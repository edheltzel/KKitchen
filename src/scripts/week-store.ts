// The same dinner operations back the shared calendar and local fixture pages.

import { isValidId } from './ratings.ts';
import { dinnerOn, isValidDay, mergePlans, sanitizePlan, type Plan } from './week-plan.ts';
import type { StorageLike } from './phone-storage.ts';

export const WEEK_KEY = 'kk:week';

export interface WeekPlanStore {
  /** The current merged plan. Rejects with WeekPlanUnavailableError when the store cannot be read. */
  load(): Promise<Plan>;
  /** Only replace the dinner shown when the person made the change. */
  set(day: string, recipeId: string | null, before: Plan): Promise<Plan>;
}

export class WeekConflict extends Error {
  readonly current: Plan;

  constructor(current: Plan) {
    super('Dinner changed');
    this.current = current;
  }
}

export class WeekPlanUnavailableError extends Error {
  constructor(message = 'Week plan unavailable') {
    super(message);
    this.name = 'WeekPlanUnavailableError';
  }
}

interface LocalWeekStoreOptions {
  storage: StorageLike;
  key?: string;
  /** Injectable clock (milliseconds). */
  now?: () => number;
  /** Injectable failure mode for tests: flip a flag and that operation rejects as unavailable. */
  failures?: { load?: boolean; save?: boolean };
  /** When given, only these recipes can be planned (what the server will do). */
  knownRecipeIds?: ReadonlySet<string>;
}

export function createLocalWeekStore(options: LocalWeekStoreOptions): WeekPlanStore {
  const { storage, key = WEEK_KEY, now = Date.now, failures = {}, knownRecipeIds } = options;

  const read = (): Plan => {
    let raw: string | null;
    try {
      raw = storage.getItem(key);
    } catch {
      throw new WeekPlanUnavailableError();
    }
    if (raw === null) return {};
    try {
      const parsed = JSON.parse(raw);
      // A garbled or unknown-version value is treated as empty, never as an error.
      return parsed && parsed.v === 1 ? sanitizePlan(parsed.entries) : {};
    } catch {
      return {};
    }
  };

  return {
    async load() {
      if (failures.load) throw new WeekPlanUnavailableError();
      return read();
    },
    async set(day, recipeId, before) {
      if (!isValidDay(day)) throw new TypeError(`bad day: ${String(day)}`);
      if (recipeId !== null && !isValidId(recipeId)) throw new TypeError(`bad recipe id: ${String(recipeId)}`);
      if (recipeId !== null && knownRecipeIds && !knownRecipeIds.has(recipeId)) throw new TypeError(`unknown recipe id: ${recipeId}`);
      if (failures.save) throw new WeekPlanUnavailableError();

      const current = read();
      if (before && dinnerOn(current, day) !== dinnerOn(before, day)) throw new WeekConflict(current);
      const at = Math.max(Math.floor(now()), (current[day]?.at ?? 0) + 1);
      const merged = mergePlans(current, { [day]: { recipeId, at } });
      try {
        storage.setItem(key, JSON.stringify({ v: 1, entries: merged }));
      } catch {
        throw new WeekPlanUnavailableError();
      }
      return merged;
    },
  };
}
