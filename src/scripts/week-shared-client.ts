import { validRecipes } from '../lib/week-shared.ts';
import { dinnerOn, type Plan } from './week-plan.ts';
import { WeekConflict, WeekPlanUnavailableError, type WeekPlanStore } from './week-store.ts';

function entry(recipes: unknown): Plan[string] {
  if (!validRecipes(recipes)) throw new WeekPlanUnavailableError();
  const recipeId = recipes.at(-1) ?? null;
  return recipes.length > 1 ? { recipeId, at: 0, legacy: recipes } : { recipeId, at: 0 };
}

export const createWeekClient = (days: readonly string[], fetchImpl: typeof fetch = fetch): WeekPlanStore => ({
  async load() {
    const response = await fetchImpl(`/api/week?from=${days[0]}&through=${days[days.length - 1]}`, {
      cache: 'no-store', signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new WeekPlanUnavailableError();
    const { dinners } = await response.json();
    if (!dinners || typeof dinners !== 'object' || Array.isArray(dinners)) throw new WeekPlanUnavailableError();
    const plan: Plan = {};
    for (const day of days) if (Object.hasOwn(dinners, day)) plan[day] = entry(dinners[day]);
    return plan;
  },
  async set(day, recipeId, before) {
    const previous = dinnerOn(before, day);
    const seen = before[day]?.legacy ?? (previous ? [previous] : []);
    const recipes = recipeId ? [recipeId] : [];
    const response = await fetchImpl('/api/week', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ day, meal: 'dinner', recipes, seen, resolveLegacy: seen.length > 1 || undefined }),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok && response.status !== 409) throw new WeekPlanUnavailableError();
    const result = await response.json();
    if (response.status === 409) throw new WeekConflict({ ...before, [day]: entry(result.current) });
    const saved = entry(result.recipes);
    if (result.day !== day || result.meal !== 'dinner' || saved.legacy || saved.recipeId !== recipeId) throw new WeekPlanUnavailableError();
    return { ...before, [day]: saved };
  },
});
