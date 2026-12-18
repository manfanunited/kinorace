import { boardCells, routeCells } from './model.ts';
import { titleCatalog } from './titleCatalogData.ts';

export type CellContentType = 'movie' | 'series' | 'mixed' | 'youtube';

export function boardThemeOptions() {
  const themes = new Map<string, CellContentType>();
  for (const cell of [...boardCells, ...routeCells]) {
    if (cell.theme && !cellRules[String(cell.id)]) themes.set(cell.theme, 'movie');
  }
  for (const { theme, contentType } of Object.values(cellRules)) themes.set(theme, contentType);
  return themes;
}

export const cellRules: Record<string, { theme: string; contentType: CellContentType }> = {
  "penalty-1": { "theme": "Мультфильмы и мультсериалы (не аниме)", "contentType": "mixed" },
  "penalty-2": { "theme": "Мультфильмы и мультсериалы (не аниме)", "contentType": "mixed" },
  "penalty-3": { "theme": "Мультфильмы и мультсериалы (не аниме)", "contentType": "mixed" },
  "penalty-4": { "theme": "Аниме: полнометражные и многосерийные", "contentType": "mixed" },
  "penalty-5": { "theme": "Аниме: полнометражные и многосерийные", "contentType": "mixed" },
  "penalty-6": { "theme": "Аниме: полнометражные и многосерийные", "contentType": "mixed" },
  "penalty-7": { "theme": "Ютуб-ролики длительностью от 1 до 2 часов", "contentType": "youtube" },
  "penalty-8": { "theme": "Ютуб-ролики длительностью от 1 до 2 часов", "contentType": "youtube" },
  "penalty-9": { "theme": "Ютуб-ролики длительностью от 1 до 2 часов", "contentType": "youtube" },
  "penalty-10": { "theme": "Ютуб-ролики длительностью от 1 до 2 часов", "contentType": "youtube" },
  "penalty-11": { "theme": "Фильмы длительностью от 2 до 3 часов", "contentType": "movie" },
  "penalty-12": { "theme": "Фильмы длительностью от 2 до 3 часов", "contentType": "movie" },
  "penalty-13": { "theme": "Фильмы длительностью от 2 до 3 часов", "contentType": "movie" },
  "penalty-14": { "theme": "Фильмы длительностью от 2 до 3 часов", "contentType": "movie" },
  ...Object.fromEntries(Object.entries(titleCatalog).map(([id, { theme, contentType }]) => [id, { theme, contentType }])),
};
