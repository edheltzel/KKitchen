import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { createSharedTicks } from '../../lib/ticks-shared';
import { isValidId } from '../../scripts/ratings';

export const prerender = false;

export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.person) return new Response("Sign in first.", { status: 401 });
  const recipeId = url.searchParams.get('recipe') ?? '';
  const ticks = await createSharedTicks(env.DB).read(recipeId, locals.person);
  return Response.json({ ticks });
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.person) return new Response("Sign in first.", { status: 401 });
  const body = await request.json();
  const changes = body.changes ?? [[body.itemId, body.checked]];
  if (!isValidId(body.recipeId) || !Array.isArray(changes) || !changes.length ||
    !changes.every(pair => Array.isArray(pair) && isValidId(pair[0]) && typeof pair[1] === 'boolean')) {
    return new Response('Invalid checklist', { status: 400 });
  }
  const ticks = await createSharedTicks(env.DB).apply(body.recipeId, locals.person, changes);
  return Response.json({ ticks });
};
