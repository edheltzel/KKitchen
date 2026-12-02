import { PHOTO_KEY, PHOTO_TYPES } from '../../src/lib/recipe-store.ts';

export interface PhotoObject {
  body: ArrayBuffer | Uint8Array;
  httpMetadata?: { contentType?: string };
}

export interface PhotoBucket {
  get(key: string): Promise<PhotoObject | null>;
}

// The key is checked before the bucket is read. A rejected key never opens storage.
export const servePhoto = async (name: string, bucket: PhotoBucket): Promise<Response> => {
  const key = `photos/${name}`;
  if (!PHOTO_KEY.test(key)) return new Response('Rejected photo key.', { status: 400, headers: { 'cache-control': 'private, no-store' } });
  const photo = await bucket.get(key);
  if (!photo) return new Response('Missing photo.', { status: 404, headers: { 'cache-control': 'private, no-store' } });
  const ext = key.slice(key.lastIndexOf('.') + 1);
  const type = photo.httpMetadata?.contentType ?? Object.keys(PHOTO_TYPES).find((mime) => PHOTO_TYPES[mime] === ext) ?? 'application/octet-stream';
  const bytes = photo.body instanceof Uint8Array ? photo.body : new Uint8Array(photo.body);
  return new Response(bytes, {
    headers: {
      'content-type': type,
      'cache-control': 'private, no-store',
      'cdn-cache-control': 'no-store',
    },
  });
};
