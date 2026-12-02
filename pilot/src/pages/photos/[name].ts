export const prerender = false;
import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { PHOTO_KEY } from '../../../../src/lib/recipe-store.ts';
import { servePhoto } from '../../photos.ts';

export const GET: APIRoute = async ({ params }) => {
  const name = params.name ?? '';
  const key = `photos/${name}`;
  if (!PHOTO_KEY.test(key)) return new Response('Rejected photo key.', { status: 400, headers: { 'cache-control': 'private, no-store' } });
  const photo = await env.MEDIA.get(key);
  if (!photo) return new Response('Missing photo.', { status: 404, headers: { 'cache-control': 'private, no-store' } });
  return servePhoto(name, { async get() { return { body: await photo.arrayBuffer(), httpMetadata: photo.httpMetadata }; } });
};
