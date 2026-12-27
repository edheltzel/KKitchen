// Keep the original ordered lists for older plans and other meals. New dinners have one recipe.
import type { D1Database } from '@cloudflare/workers-types';
import { ensureRecipe } from './recipes-row.ts';
import { isValidId } from '../scripts/ratings.ts';
import { isValidDay, weekDays } from '../scripts/week-plan.ts';

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export type Meal = (typeof MEALS)[number];

export interface Slot {
  week: string;
  day: string;
  meal: Meal;
  recipes: string[];
}

export interface MealConflict {
  conflict: true;
  current: string[];
}

const mondayOf = (day: string): string => weekDays(new Date(`${day}T12:00:00`))[0].key;

export const validRecipes = (value: unknown): value is string[] => Array.isArray(value) && value.every(isValidId);

export const createSharedWeek = (db: D1Database) => {
  const read = async (day: string, meal: Meal): Promise<string[]> => {
    const { results } = await db
      .prepare('SELECT recipe_id FROM slot_items WHERE day = ? AND meal = ? ORDER BY position')
      .bind(day, meal)
      .all<{ recipe_id: string }>();
    return results.map((row) => row.recipe_id);
  };

  const matches = 'EXISTS (SELECT 1 FROM meal_slots WHERE week = ? AND day = ? AND meal = ? AND seen = ?)';
  return {
    async dinners(from: string, through: string): Promise<Record<string, string[]>> {
      const { results } = await db
        .prepare("SELECT day, recipe_id FROM slot_items WHERE day BETWEEN ? AND ? AND meal = 'dinner' ORDER BY day, position")
        .bind(from, through)
        .all<{ day: string; recipe_id: string }>();
      const dinners: Record<string, string[]> = {};
      for (const { day, recipe_id } of results) (dinners[day] ??= []).push(recipe_id);
      return dinners;
    },

    async get(day: string, meal: Meal): Promise<Slot> {
      return { week: mondayOf(day), day, meal, recipes: await read(day, meal) };
    },

    // `seen` is the list the device last read. It must still be what is stored, or the write is refused.
    async set(day: string, meal: Meal, recipes: string[], seen: readonly string[], resolveLegacy = false): Promise<Slot | MealConflict> {
      if (!isValidDay(day) || !MEALS.includes(meal) || !validRecipes(recipes) || !validRecipes(seen)) throw new TypeError('bad meal');
      if (meal === 'dinner') {
        if (recipes.length > 1) throw new TypeError('one dinner per day');
        if (seen.length > 1 && !resolveLegacy) return { conflict: true, current: await read(day, meal) };
      }
      const week = mondayOf(day);
      const expected = [week, day, meal, JSON.stringify(seen)];
      const next = JSON.stringify(recipes);
      for (const id of recipes) await ensureRecipe(db, id);

      // Rebuild the token from the ordered items inside the same D1 transaction. Older rows
      // can have the migration default '[]' even when there are dishes. Every mutation,
      // including the final token change, must match what the person actually saw.
      const results = await db.batch([
        db.prepare('INSERT OR IGNORE INTO weeks (monday) VALUES (?)').bind(week),
        db.prepare(`INSERT INTO meal_slots (week, day, meal, seen)
          VALUES (?, ?, ?, (SELECT json_group_array(recipe_id) FROM
            (SELECT recipe_id FROM slot_items WHERE day = ? AND meal = ? ORDER BY position)))
          ON CONFLICT (week, day, meal) DO UPDATE SET seen = excluded.seen`).bind(week, day, meal, day, meal),
        db.prepare(`DELETE FROM slot_items WHERE week = ? AND day = ? AND meal = ? AND ${matches}`)
          .bind(week, day, meal, ...expected),
        db.prepare(`INSERT INTO slot_items (week, day, meal, position, recipe_id)
          SELECT ?, ?, ?, key, value FROM json_each(?) WHERE ${matches}`).bind(week, day, meal, next, ...expected),
        db.prepare('UPDATE meal_slots SET seen = ? WHERE week = ? AND day = ? AND meal = ? AND seen = ?')
          .bind(next, ...expected),
      ]);
      if (!results[4].meta.changes) return { conflict: true, current: await read(day, meal) };
      return { week, day, meal, recipes };
    },
  };
};
