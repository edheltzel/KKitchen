import type { ContentWriter, PlannedRecipe, SnapshotImage, StoredMapping } from './plan.ts';

const b64 = (bytes: Uint8Array): string => {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
};

interface ContentItem {
  id: string;
  data: { kitchen_id?: string; source_hash?: string };
}

// The supported content API. Session cookies need the EmDash request header.
export const createRestWriter = (origin: string, cookie: string): ContentWriter => {
  const headers = { cookie, 'content-type': 'application/json', 'x-emdash-request': '1' };
  const read = async (response: Response): Promise<{ data?: { id?: string; item?: { id?: string }; items?: ContentItem[] } }> => {
    const body = await response.json() as { success?: boolean; data?: { id?: string; item?: { id?: string }; items?: ContentItem[] }; error?: { message?: string } };
    if (!response.ok || body.success === false) throw new Error(body.error?.message ?? `content API ${response.status}`);
    return body;
  };
  return {
    async list(): Promise<StoredMapping[]> {
      const items: ContentItem[] = [];
      let cursor: string | undefined;
      do {
        const url = new URL('/_emdash/api/content/recipes', origin);
        url.searchParams.set('status', 'all');
        url.searchParams.set('limit', '100');
        if (cursor) url.searchParams.set('cursor', cursor);
        const body = await read(await fetch(url, { headers }));
        items.push(...(body.data?.items ?? []));
        cursor = (body.data as { nextCursor?: string } | undefined)?.nextCursor;
      } while (cursor);
      return items.map((item) => ({
        kitchenId: String(item.data.kitchen_id ?? ''),
        entryId: item.id,
        sourceHash: String(item.data.source_hash ?? ''),
      }));
    },
    async create(recipe: PlannedRecipe): Promise<{ id: string }> {
      const body = await read(await fetch(new URL('/_emdash/api/content/recipes', origin), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          slug: recipe.slug,
          status: 'draft',
          data: {
            title: recipe.title,
            notes: recipe.notes,
            kitchen_id: recipe.kitchenId,
            source_hash: recipe.sourceHash,
            raw_markdown: recipe.rawMarkdown,
            payload: recipe.recipe,
            photo_inventory: recipe.photo,
          },
        }),
      }));
      const id = body.data?.id ?? body.data?.item?.id;
      if (!id) throw new Error('content API returned no id');
      return { id };
    },
    async publish(id: string): Promise<void> {
      await read(await fetch(new URL(`/_emdash/api/content/recipes/${id}/publish`, origin), { method: 'POST', headers, body: '{}' }));
    },
    async putPhoto(image: SnapshotImage): Promise<void> {
      const response = await fetch(new URL('/api/pilot/photos', origin), {
        method: 'PUT',
        headers,
        body: JSON.stringify({ key: image.key, contentType: image.contentType, checksum: image.checksum, bytes: b64(image.bytes) }),
      });
      if (!response.ok) throw new Error(`photo copy ${response.status}`);
    },
  };
};
