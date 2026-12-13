import { Parser } from 'htmlparser2';
import { PHOTO_MAX_BYTES, PHOTO_TYPES, type PhotoUpload } from './recipe-store.ts';
import { sourceLabel } from './recipe-links.ts';

const download = async (url: URL, signal: AbortSignal, request: typeof fetch, image = false) => {
  for (let hop = 0; hop <= 4; hop++) {
    const host = url.hostname.replace(/\.$/, '');
    if (url.protocol !== 'https:' || url.port || url.username || url.password || !host.includes('.') ||
        /(?:^|\.)(?:local|localhost|internal|home|lan|onion|\d+)$/.test(host) || host.includes(':')) return;
    const response = await request(url, { signal, redirect: 'manual' });
    const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel();
      url = new URL(location, url);
      continue;
    }
    if (!response.ok || !response.body || (image ? !Object.hasOwn(PHOTO_TYPES, type) : type !== 'text/html')) {
      await response.body?.cancel();
      return;
    }
    const reader = response.body.getReader();
    const limit = image ? PHOTO_MAX_BYTES : 512 * 1024;
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (size < limit || (image && size === limit)) {
      const { value, done } = await reader.read();
      if (done) break;
      chunks.push(value.subarray(0, limit - size));
      size += value.byteLength;
    }
    if (size > limit || (!image && size === limit)) {
      await reader.cancel();
      if (image) return;
    }
    if (!size) return;
    const bytes = new Uint8Array(Math.min(size, limit));
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { url, type, data: bytes.buffer, size: bytes.byteLength };
  }
};

function videoDetails(data: string) {
  try {
    return JSON.parse(data)?.__DEFAULT_SCOPE__?.['webapp.video-detail']?.itemInfo?.itemStruct;
  } catch {
    return undefined;
  }
}

export async function previewRecipe(source: string, request = fetch): Promise<{ title: string; photo?: PhotoUpload }> {
  const url = new URL(source);
  const suffix = url.pathname.split('/').filter(Boolean).pop()?.slice(-12);
  const preview: { title: string; photo?: PhotoUpload } = { title: [sourceLabel(source), suffix].filter(Boolean).join(' · ') };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const page = await download(url, controller.signal, request);
    if (!page) return preview;
    const meta = new Map<string, string>();
    let title = '';
    let inTitle = false;
    let inVideo = false;
    let videoData = '';
    const tiktok = sourceLabel(page.url.href) === 'TikTok';
    const parser = new Parser({
      onopentag(tag, attrs) {
        inTitle = tag === 'title';
        inVideo = tiktok && tag === 'script' && attrs.id === '__UNIVERSAL_DATA_FOR_REHYDRATION__';
        const key = (attrs.property ?? attrs.name)?.toLowerCase();
        if (tag === 'meta' && key && attrs.content && !meta.has(key)) meta.set(key, attrs.content.trim());
      },
      ontext(text) {
        if (inTitle) title += text;
        if (inVideo) videoData += text;
      },
      onclosetag() { inTitle = inVideo = false; },
    });
    parser.end(new TextDecoder().decode(page.data));
    if (videoData && !meta.get('og:image')) {
      const video = videoDetails(videoData);
      if (typeof video?.video?.cover === 'string') meta.set('og:image', video.video.cover);
      if (typeof video?.desc === 'string') meta.set('og:title', video.desc);
    }
    const raw = meta.get('og:title') || meta.get('twitter:title') || title;
    const caption = raw.replace(/^.{1,100} on Instagram: ["“]?/i, '').replace(/["”]$/, '').split(/\n|\s+#/)[0];
    const name = caption.replace(/\s+/g, ' ').trim();
    if (name && !/^(instagram$|tiktok$|tiktok - make your day|log in|login|sign in|access denied|just a moment)/i.test(name)) {
      preview.title = name.length > 80 ? Array.from(name).slice(0, 77).join('').replace(/\s+\S*$/, '') + '…' : name;
    }
    const covers = new Set(['og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src'].map((key) => meta.get(key)));
    for (const cover of covers) {
      if (!cover || !URL.canParse(cover, page.url)) continue;
      if (controller.signal.aborted) break;
      const image = await download(new URL(cover, page.url), controller.signal, request, true).catch(() => undefined);
      if (image) {
        preview.photo = { type: image.type, size: image.size, data: image.data };
        break;
      }
    }
  } catch {
    return preview;
  } finally {
    clearTimeout(timeout);
  }
  return preview;
}
