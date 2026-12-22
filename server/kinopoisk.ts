import type { WheelMovie } from '../src/game/wheelMovies.ts';

type Rating = { rating: number; url: string };
type FilmDetails = { rating: Rating | null; poster: string | null };
const recent = new Map<string, { value: FilmDetails | null; until: number }>();
const inFlight = new Map<string, Promise<FilmDetails | null>>();
const service = 'https://kinopoiskapiunofficial.tech/api/v2.2/films';
let retryAfter = 0;

async function fetchRating(url: string, key: string, imdbId: string, kinopoiskId?: string) {
  const response = await fetch(url, {
    headers: { 'X-API-KEY': key, Accept: 'application/json' },
    signal: AbortSignal.timeout(3500),
    redirect: 'error',
  });
  if (!response.ok) {
    if ([401, 403, 402, 429].includes(response.status)) retryAfter = Date.now() + 5 * 60_000;
    if (response.status === 404) return null;
    throw new Error(`Kinopoisk HTTP ${response.status}`);
  }
  const data = await response.json();
  const item = kinopoiskId ? data : data.items?.find((film: { imdbId?: string }) => film.imdbId === imdbId);
  const rating = item?.ratingKinopoisk;
  const id = item?.kinopoiskId;
  const result = typeof rating === 'number' && rating >= 0 && rating <= 10 && Number.isSafeInteger(id) && id > 0
    ? { rating, url: `https://www.kinopoisk.ru/${['TV_SERIES', 'MINI_SERIES', 'TV_SHOW'].includes(item.type) ? 'series' : 'film'}/${id}/` }
    : null;
  const poster = typeof item?.posterUrlPreview === 'string' &&
    /^https:\/\/(?:kinopoiskapiunofficial\.tech\/images\/posters\/|st\.kp\.yandex\.net\/images\/|avatars\.mds\.yandex\.net\/get-kinopoisk-image\/)/i.test(item.posterUrlPreview)
    ? item.posterUrlPreview : null;
  return item ? { rating: result, poster } : null;
}

async function getDetails(movie: Pick<WheelMovie, 'imdbId' | 'sourceUrl'>) {
  const key = process.env.KINORACE_KINOPOISK_API_KEY?.trim();
  if (!key) return null;
  const kpId = /^https:\/\/(?:www\.)?kinopoisk\.ru\/(?:film|series)\/(\d{1,12})(?:[/?#]|$)/i.exec(movie.sourceUrl ?? '')?.[1];
  if (!kpId && !/^tt\d{7,12}$/.test(movie.imdbId)) return null;
  const lookup = kpId ? `kp:${kpId}` : movie.imdbId;
  const cached = recent.get(lookup);
  if (cached && cached.until > Date.now()) return cached.value;
  if (Date.now() < retryAfter) return cached?.value ?? null;
  const pending = inFlight.get(lookup);
  if (pending) return pending;
  const url = kpId ? `${service}/${kpId}` : `${service}?imdbId=${encodeURIComponent(movie.imdbId)}`;
  const request = fetchRating(url, key, movie.imdbId, kpId).then((value) => {
    if (recent.size >= 3000) recent.delete(recent.keys().next().value!);
    recent.set(lookup, { value, until: Date.now() + (value ? 24 * 60 : 60) * 60_000 });
    return value;
  }).catch(() => cached?.value ?? null).finally(() => inFlight.delete(lookup));
  inFlight.set(lookup, request);
  return request;
}

export async function getKinopoiskRating(movie: WheelMovie) {
  return (await getDetails(movie))?.rating ?? null;
}

export async function getKinopoiskPoster(imdbId: string) {
  return (await getDetails({ imdbId }))?.poster ?? null;
}
