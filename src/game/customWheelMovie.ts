import type { WheelMovie } from './wheelMovies.ts';

export type CustomTitleType = 'movie' | 'series';

export function getWheelMovieId(movie: WheelMovie) {
  return movie.wheelId || movie.imdbId;
}

export function parseTitleLink(value: string) {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;

    if (url.hostname === 'imdb.com' || url.hostname.endsWith('.imdb.com')) {
      const imdbId = url.pathname.match(/\/title\/(tt\d+)/i)?.[1]?.toLowerCase();
      if (!imdbId) return null;
      return {
        url: `https://www.imdb.com/title/${imdbId}/`,
        imdbId,
        wheelId: undefined,
        fallbackTitle: `IMDb ${imdbId}`,
      };
    }

    if (url.hostname === 'kinopoisk.ru' || url.hostname.endsWith('.kinopoisk.ru')) {
      const match = url.pathname.match(/\/(film|series)\/(\d+)/i);
      if (!match) return null;
      const [, titleKind, kinopoiskId] = match;
      return {
        url: `https://www.kinopoisk.ru/${titleKind.toLowerCase()}/${kinopoiskId}/`,
        imdbId: '',
        wheelId: `kinopoisk-${kinopoiskId}`,
        fallbackTitle: `Кинопоиск №${kinopoiskId}`,
      };
    }
  } catch {
    return null;
  }

  return null;
}

export function createManualMovie(title: string, type: CustomTitleType, sourceUrl: string): WheelMovie {
  const normalizedTitle = title.trim();
  const parsedLink = parseTitleLink(sourceUrl);
  return {
    imdbId: parsedLink?.imdbId || '',
    wheelId: parsedLink?.wheelId || parsedLink?.imdbId || `manual-${type}-${normalizedTitle.toLocaleLowerCase()}`,
    title: normalizedTitle || parsedLink?.fallbackTitle || '',
    originalTitle: normalizedTitle || parsedLink?.fallbackTitle || '',
    year: null,
    imdbRating: null,
    kinopoiskRating: null,
    contentType: type,
    isCustom: true,
    sourceUrl: parsedLink?.url,
  };
}
