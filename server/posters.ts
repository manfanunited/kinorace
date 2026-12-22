import { getKinopoiskPoster } from './kinopoisk.ts';

type Poster = { type: string; bytes: Buffer };
const cache = new Map<string, { poster: Poster | null; until: number }>();
const pending = new Map<string, Promise<Poster | null>>();
const types = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);
const maxBytes = 512 * 1024;
const cacheLimit = 64;
const yandexPoster = /^https:\/\/avatars\.mds\.yandex\.net\/get-kinopoisk-image\//;

async function fetchPoster(url: string, allowYandexRedirect = false): Promise<Poster | null> {
  try {
    const signal = AbortSignal.timeout(2500);
    let response = await fetch(url, { signal, redirect: allowYandexRedirect ? 'manual' : 'error' });
    if (allowYandexRedirect && response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!location || !yandexPoster.test(location)) return null;
      response = await fetch(location, { signal, redirect: 'error' });
    }
    const type = response.headers.get('content-type')?.split(';')[0] ?? '';
    if (!response.ok || !response.body || !types.has(type) ||
      Number(response.headers.get('content-length')) > maxBytes) {
      await response.body?.cancel();
      return null;
    }

    const chunks: Uint8Array[] = [];
    let bytes = 0;
    for await (const chunk of response.body) {
      bytes += chunk.byteLength;
      if (bytes > maxBytes) return null;
      chunks.push(chunk);
    }
    return bytes ? { type, bytes: Buffer.concat(chunks, bytes) } : null;
  } catch {
    return null;
  }
}

async function getImdbPoster(imdbId: string) {
  try {
    const response = await fetch(`https://v3.sg.media-imdb.com/suggestion/t/${imdbId}.json`, {
      signal: AbortSignal.timeout(1800),
      redirect: 'error',
    });
    if (!response.ok) {
      await response.body?.cancel();
      return null;
    }
    const { d } = await response.json() as { d?: { id: string; i?: { imageUrl?: string } }[] };
    const url = d?.find(({ id }) => id === imdbId)?.i?.imageUrl;
    if (!url || !/^https:\/\/m\.media-amazon\.com\/images\/M\/[\w%+.@-]+\.jpe?g$/i.test(url)) return null;
    return fetchPoster(url.replace(/_V1_.*\.jpe?g$/i, '_V1_QL75_UY480_.jpg'));
  } catch {
    return null;
  }
}

export async function getPoster(imdbId: string) {
  if (!/^tt\d{7,12}$/.test(imdbId)) return null;
  const cached = cache.get(imdbId);
  if (cached && cached.until > Date.now()) return cached.poster;
  const existing = pending.get(imdbId);
  if (existing) return existing;
  if (pending.size >= 12) return null;

  const request = (async () => {
    const fromImdb = await getImdbPoster(imdbId);
    const backupUrl = fromImdb ? null : await getKinopoiskPoster(imdbId);
    const poster = fromImdb ?? (backupUrl ? await fetchPoster(backupUrl, true) : null);
    if (cache.size >= cacheLimit) cache.delete(cache.keys().next().value!);
    cache.set(imdbId, { poster, until: Date.now() + (poster ? 60 : 1) * 60_000 });
    return poster;
  })().finally(() => pending.delete(imdbId));
  pending.set(imdbId, request);
  return request;
}
