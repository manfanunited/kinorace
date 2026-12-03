import type { Player } from './model';
import type { WheelMovie } from './wheelMovies';
import type { CellContentType } from './cellRules';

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
  sectors?: WheelMovie[];
  excludedMovieIds?: string[];
  selectedMovie?: WheelMovie;
  selectedLetter?: string;
  specialThemeFlow?: 'letter' | 'first-place' | 'own-movie' | 'own-series';
};
