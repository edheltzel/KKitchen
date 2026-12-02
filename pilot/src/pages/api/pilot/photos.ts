export const prerender = false;
import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { PHOTO_KEY, PHOTO_TYPES } from '../../../../../src/lib/recipe-store.ts';
import { sha256 } from '../../../../import/plan.ts';

// Copies one already-checked image into the pilot bucket. The worker gate has already required a local identity.
export const PUT: APIRoute = async ({ request }) => {
  const body = await request.json() as { key?: string; contentType?: string; checksum?: string; bytes?: string };
  const key = body.key ?? '';
  const contentType = body.contentType ?? '';
  if (!PHOTO_KEY.test(key) || !PHOTO_TYPES[contentType] || !body.checksum || !body.bytes) {
    return new Response('Rejected photo.', { status: 400 });
  }
  const bytes = Uint8Array.from(atob(body.bytes), (char) => char.charCodeAt(0));
  if ((await sha256(bytes)) !== body.checksum) return new Response('Checksum mismatch.', { status: 400 });
  await env.MEDIA.put(key, bytes, { httpMetadata: { contentType } });
  return new Response(null, { status: 204, headers: { 'cache-control': 'private, no-store' } });
};
