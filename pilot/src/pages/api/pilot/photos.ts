export const prerender = false;
import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { replacePhoto } from '../../../photos.ts';

// Copies one already-checked image into the pilot bucket. The sign-in cookie cannot authorize this write.
export const PUT: APIRoute = async ({ request }) => {
  const body = await request.json() as { key?: string; contentType?: string; checksum?: string; bytes?: string };
  return replacePhoto(request.headers.get('x-pilot-import'), env, body, (key, bytes, contentType) =>
    env.MEDIA.put(key, bytes, { httpMetadata: { contentType } }).then(() => undefined));
};
