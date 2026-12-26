import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { isValidId } from '../../scripts/ratings';

export const prerender = false;
const prefix = 'want-to-try/';
const headers = { 'Cache-Control': 'private, no-store' };

export const GET: APIRoute = async ({ locals, url }) => {
  if (!locals.person) return new Response('Sign in first.', { status: 401 });
  const bucket = env.RECIPES;
  const id = url.searchParams.get('id');
  if (id === null) {
    const ids: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await bucket.list({ prefix, cursor });
      for (const object of page.objects) ids.push(object.key.slice(prefix.length));
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    return Response.json(ids, { headers });
  }
  if (!isValidId(id)) return new Response('Invalid recipe', { status: 400 });
  const [note, bookmark] = await Promise.all([bucket.get(`notes/${locals.person}/${id}`), bucket.head(prefix + id)]);
  return Response.json({ note: note ? await note.text() : '', version: note?.etag ?? '', wanted: !!bookmark }, { headers });
};

export const POST: APIRoute = async ({ locals, request }) => {
  if (!locals.person) return new Response('Sign in first.', { status: 401 });
  const { id, note, version, wanted } = await request.json();
  if (!isValidId(id)) return new Response('Invalid recipe', { status: 400 });
  const bucket = env.RECIPES;
  if (typeof wanted === 'boolean') {
    if (wanted) await bucket.put(prefix + id, '1');
    else await bucket.delete(prefix + id);
    return Response.json({ wanted });
  }
  if (typeof note !== 'string' || note.length > 4000 || typeof version !== 'string') {
    return new Response('Invalid note', { status: 400 });
  }
  const result = await bucket.put(`notes/${locals.person}/${id}`, note, {
    onlyIf: version ? { etagMatches: version } : { etagDoesNotMatch: '*' },
  });
  if (!result) return new Response('Note changed on another device.', { status: 409 });
  return Response.json({ version: result.etag });
};
