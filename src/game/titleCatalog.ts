import type { CellContentType } from './cellRules.ts';
import { titleCatalog } from './titleCatalogData.ts';
import { trapTitlePools } from './trapTitlePools.ts';
import { getCatalogueDisplayNames, type WheelMovie } from './wheelMovies.ts';

type CatalogRow = [
  title: string,
  year: number | null,
  type: 'movie' | 'series',
  imdbId: string | null,
  imdbRating: number | null,
  runtimeMinutes: number | null,
  originalTitle: string | null,
  letter: string | null,
  wheelId: string,
  durationLabel?: string,
];

export type TitleCatalog = Record<string, {
  theme: string;
  contentType: CellContentType;
  entries: CatalogRow[];
}>;

const byTheme = new Map([
  ...Object.values(titleCatalog).map(({ theme, entries }) => [theme, entries] as const),
  ...Object.entries(trapTitlePools),
]);

export function getCatalogPool(theme: string | undefined, type: CellContentType | undefined, letter?: string): WheelMovie[] | undefined {
  const rows = theme ? byTheme.get(theme) ?? byTheme.get(theme.replace('IMDB', 'IMDb')) : undefined;
  if (!rows?.length) return undefined;
  const selected = letter?.toLocaleUpperCase('ru-RU');
  return rows.filter(([title, , contentType, , , , , bucket]) =>
    (!type || type === 'mixed' || type === contentType) &&
    (!selected || (bucket ? bucket === selected : title.trim().toLocaleUpperCase('ru-RU').startsWith(selected))),
  ).map(([title, year, contentType, imdbId, imdbRating, runtime, originalTitle, , wheelId, durationLabel]) => ({
    ...getCatalogueDisplayNames(title, originalTitle),
    year,
    contentType,
    imdbId: imdbId ?? '',
    imdbRating,
    kinopoiskRating: null,
    duration: runtime ? `${String(Math.floor(runtime / 60)).padStart(2, '0')}:${String(runtime % 60).padStart(2, '0')}:00` : undefined,
    durationLabel,
    wheelId,
  }));
}
