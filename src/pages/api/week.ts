import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { createSharedWeek, MEALS, validRecipes, type Meal } from '../../lib/week-shared';
import { isValidDay } from '../../scripts/week-plan';

export const prerender = false;

const isMeal = (value: unknown): value is Meal => MEALS.some((meal) => meal === value);
const headers = { 'cache-control': 'private, no-store' };
const badRequest = () => new Response('bad request', { status: 400 });

export const GET: APIRoute = async ({ url }) => {
  const week = createSharedWeek(env.DB);
  const from = url.searchParams.get('from');
  if (from !== null) {
    const through = url.searchParams.get('through');
    if (!isValidDay(from) || !isValidDay(through) || through < from || Date.parse(through) - Date.parse(from) > 13 * 86400000) return badRequest();
    return Response.json({ dinners: await week.dinners(from, through) }, { headers });
  }
  const day = url.searchParams.get('day') ?? '';
  const meal = url.searchParams.get('meal') ?? '';
  if (!isMeal(meal) || !isValidDay(day)) return badRequest();
  return Response.json(await week.get(day, meal), { headers });
};

export const POST: APIRoute = async ({ request }) => {
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' ||
      !('day' in body && isValidDay(body.day)) || !('meal' in body && isMeal(body.meal)) ||
      !('recipes' in body && validRecipes(body.recipes)) || !('seen' in body && validRecipes(body.seen)) ||
      (body.meal === 'dinner' && body.recipes.length > 1)) return badRequest();
  const resolveLegacy = 'resolveLegacy' in body && body.resolveLegacy === true;
  const result = await createSharedWeek(env.DB).set(body.day, body.meal, body.recipes, body.seen, resolveLegacy);
  return Response.json(result, { headers, status: 'conflict' in result ? 409 : 200 });
};
