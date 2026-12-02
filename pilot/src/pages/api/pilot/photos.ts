export const prerender = false;
import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { identityFrom } from '../../../gate.ts';
import { replacePhoto } from '../../../photos.ts';

// Copies one already-checked image into the pilot bucket. A previewer can read a photo, not replace it.
export const PUT: APIRoute = async ({ request }) => {
  const body = await request.json() as { key?: string; contentType?: string; checksum?: string; bytes?: string };
  return replacePhoto(await identityFrom(request, env), env, body, (key, bytes, contentType) =>
    env.MEDIA.put(key, bytes, { httpMetadata: { contentType } }).then(() => undefined));
};
