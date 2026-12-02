import { importAllowed, type PilotGateEnv } from './gate.ts';
import { PHOTO_KEY, PHOTO_TYPES } from '../../src/lib/recipe-store.ts';
import { sha256 } from '../import/plan.ts';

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
  const view = photo.body instanceof Uint8Array ? photo.body : new Uint8Array(photo.body);
  const bytes = new ArrayBuffer(view.byteLength);
  new Uint8Array(bytes).set(view);
  return new Response(bytes, {
    headers: {
      'content-type': type,
      'cache-control': 'private, no-store',
      'cdn-cache-control': 'no-store',
    },
  });
};

export interface PhotoCopy {
  key?: string;
  contentType?: string;
  checksum?: string;
  bytes?: string;
}

// Permission is checked before the bucket write. A refused copy leaves the stored object untouched.
export const replacePhoto = async (
  importHeader: string | null,
  env: PilotGateEnv,
  body: PhotoCopy,
  put: (key: string, bytes: Uint8Array, contentType: string) => Promise<void>,
): Promise<Response> => {
  if (!importAllowed(importHeader, env)) {
    return new Response('Only the local importer can replace a pilot photo.', { status: 403, headers: { 'cache-control': 'private, no-store' } });
  }
  const key = body.key ?? '';
  const contentType = body.contentType ?? '';
  if (!PHOTO_KEY.test(key) || !PHOTO_TYPES[contentType] || !body.checksum || !body.bytes) {
    return new Response('Rejected photo.', { status: 400, headers: { 'cache-control': 'private, no-store' } });
  }
  const bytes = Uint8Array.from(atob(body.bytes), (char) => char.charCodeAt(0));
  if ((await sha256(bytes)) !== body.checksum) {
    return new Response('Checksum mismatch.', { status: 400, headers: { 'cache-control': 'private, no-store' } });
  }
  await put(key, bytes, contentType);
  return new Response(null, { status: 204, headers: { 'cache-control': 'private, no-store' } });
};
