import type { CellContentType } from './cellRules.ts';
import { titleCatalog } from './titleCatalogData.ts';
import type { WheelMovie } from './wheelMovies.ts';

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

const byTheme = new Map(Object.values(titleCatalog).map((group) => [group.theme, group.entries]));

export function getCatalogPool(theme: string | undefined, type: CellContentType | undefined, letter?: string): WheelMovie[] | undefined {
  const rows = theme ? byTheme.get(theme) : undefined;
  if (!rows?.length) return undefined;
  const selected = letter?.toLocaleUpperCase('ru-RU');
  return rows.filter(([title, , contentType, , , , , bucket]) =>
    (!type || type === 'mixed' || type === contentType) &&
    (!selected || (bucket ? bucket === selected : title.trim().toLocaleUpperCase('ru-RU').startsWith(selected))),
  ).map(([title, year, contentType, imdbId, imdbRating, runtime, originalTitle, , wheelId, durationLabel]) => ({
    title,
    year,
    contentType,
    imdbId: imdbId ?? '',
    imdbRating,
    originalTitle: originalTitle ?? title,
    kinopoiskRating: null,
    duration: runtime ? `${String(Math.floor(runtime / 60)).padStart(2, '0')}:${String(runtime % 60).padStart(2, '0')}:00` : undefined,
    durationLabel,
    wheelId,
  }));
}
