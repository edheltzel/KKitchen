// The week plan with no DOM and no storage: which days make up the week, what one phone's plan looks like,
// how two phones' plans merge, and what planning a dinner changes. One entry per day means one dinner per day.

import { isValidId } from './ratings.ts';

/** One day's dinner. `recipeId: null` is a removal, kept with its time so an older plan cannot bring the dinner back. */
interface DayEntry {
  recipeId: string | null;
  at: number;
  /** Multiple dishes from the old shared planner. Keep the full list read-only. */
  legacy?: readonly string[];
}
/** Keyed by day, "YYYY-MM-DD". */
export type Plan = Record<string, DayEntry>;

export interface WeekDay {
  key: string;
  short: string;
  long: string;
  month: string;
  date: number;
}

const SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad = (n: number): string => String(n).padStart(2, '0');

export const dateKey = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Monday through Sunday on the phone's calendar, including today even on Sunday. */
export function weekDays(today: Date, offset = 0): WeekDay[] {
  const sinceMonday = (today.getDay() + 6) % 7;
  return SHORT.map((short, i) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - sinceMonday + offset * 7 + i, 12);
    return {
      key: dateKey(d),
      short,
      long: LONG[i],
      month: MONTHS[d.getMonth()],
      date: d.getDate(),
    };
  });
}

export function weekRange(days: WeekDay[]): string {
  const first = days[0];
  const last = days[days.length - 1];
  const startYear = first.key.slice(0, 4);
  const endYear = last.key.slice(0, 4);
  return `${first.month} ${first.date}${startYear === endYear ? '' : `, ${startYear}`} – ${last.month} ${last.date}, ${endYear}`;
}

export function isValidDay(key: unknown): key is string {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

const has = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);

export const dinnerOn = (plan: Plan, day: string): string | null => (has(plan, day) ? plan[day].recipeId : null);

// Newer time wins. On a tie a removal wins (a dinner never comes back by accident), then the larger id, so
// merging in either order gives the same result.
function newer(a: DayEntry, b: DayEntry): DayEntry {
  if (a.at !== b.at) return a.at > b.at ? a : b;
  if (a.recipeId === null || b.recipeId === null) return a.recipeId === null ? a : b;
  return a.recipeId >= b.recipeId ? a : b;
}

export function mergePlans(a: Plan, b: Plan): Plan {
  const out: Plan = {};
  for (const source of [a, b]) {
    for (const day of Object.keys(source)) {
      const entry = source[day];
      out[day] = has(out, day) ? { ...newer(out[day], entry) } : { recipeId: entry.recipeId, at: entry.at };
    }
  }
  return out;
}

/** Anything that is not a well-formed plan is dropped, never trusted. */
export function sanitizePlan(raw: unknown): Plan {
  const out: Plan = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const day of Object.keys(raw)) {
    if (!isValidDay(day)) continue;
    const entry = (raw as Record<string, unknown>)[day];
    if (!entry || typeof entry !== 'object') continue;
    const { recipeId, at } = entry as { recipeId?: unknown; at?: unknown };
    if (recipeId !== null && !isValidId(recipeId)) continue;
    if (typeof at !== 'number' || !Number.isFinite(at) || at < 0) continue;
    out[day] = { recipeId: recipeId as string | null, at: Math.floor(at) };
  }
  return out;
}

export type PlanNote =
  | { kind: 'planned'; day: string }
  | { kind: 'replaced'; day: string; replaced: string };

export function noteText(note: PlanNote | null, recipeName: (recipeId: string) => string): string | null {
  return note?.kind === 'replaced' ? `Replaced ${recipeName(note.replaced)}` : null;
}
