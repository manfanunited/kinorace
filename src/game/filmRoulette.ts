import type { Player } from './model';
import type { WheelMovie } from './wheelMovies';
import type { CellContentType } from './cellRules';

export function isLuckWheelCell(position: number, contentType: CellContentType) {
  return contentType !== 'youtube' && (
    (position >= 30 && position <= 55) || (position >= 80 && position <= 100)
  );
}

export function usesFinalZoneRules(position: Pick<Player, 'position' | 'routePosition'>) {
  if (position.routePosition) return /^penalty-1[1-4]$/.test(position.routePosition);
  return position.position >= 81 && position.position <= 100;
}

export type FilmRouletteRequest = {
  player: Player;
  theme: string;
  cellLabel: string;
  contentType?: CellContentType;
  isPenalty?: boolean;
  isFinalZone?: boolean;
  luckWheel?: boolean;
  extraCustomCount?: 1 | 2;
  luckWheelStarted?: boolean;
  seriesDiceCount?: 1 | 2;
  seriesMinutes?: 120 | 240;
  sectors?: WheelMovie[];
  excludedMovieIds?: string[];
  selectedMovie?: WheelMovie;
  selectedLetter?: string;
  specialThemeFlow?: 'letter' | 'first-place' | 'own-movie' | 'own-series';
};
