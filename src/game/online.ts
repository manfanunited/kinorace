import type { MovementAnimationType, Player } from './model';
import type { CellContentType } from './cellRules';
import type { WheelMovie } from './wheelMovies';
import type { FilmRouletteRequest } from './filmRoulette';
import type { GameHistoryEntry } from './history';
import type { GameBonus } from './bonuses';
import type { BoardTrap } from './effectState';

export const maxOnlinePlayers = 10;
export const dailyRollLimitMessage = 'Пора отдохнуть, лимит бросков исчерпан';

export type FogPath = { from: string; to: string; animation?: MovementAnimationType };

export type RacePlace = {
  id: number;
  name: string;
  cell: string;
  watched: number;
  skipped: number;
  points: number;
};

export type OnlineRace = {
  phase: 'waiting' | 'running' | 'last-turns' | 'finished';
  durationSeconds: number;
  deadline: number | null;
  serverTime: number;
  endedAt: number | null;
  winnerId: number | null;
  reason: 'finish' | 'time' | null;
  remaining: number[];
  results: RacePlace[];
};

export type OnlinePlayer = Pick<Player, 'id' | 'name' | 'color' | 'icon' | 'position'
  | 'branchId' | 'branchKind' | 'routePosition' | 'penaltyRouteId' | 'completedPenaltyRoutes' | 'watchedMovies'
  | 'activeBonuses' | 'appliedBonuses' | 'bonusWheelCounts'>;

export type OnlineViewing = {
  id: string;
  theme: string;
  cellLabel: string;
  contentType: CellContentType;
  isPenalty: boolean;
  isFinalZone: boolean;
  duration?: 120 | 240;
  sectors?: WheelMovie[];
  movie?: WheelMovie;
  watching?: boolean;
  openReview?: boolean;
  adminAssigned?: boolean;
  rewatch?: boolean;
  lowestRated?: boolean;
  forcedTitle?: boolean;
  extraCustomCount?: 1 | 2;
  cellTrapTitle?: string;
  luckWheel?: boolean;
  luckWheelStarted?: boolean;
  specialThemeFlow?: FilmRouletteRequest['specialThemeFlow'];
  selectedLetter?: string;
  skipping?: boolean;
  sharedDeclined?: boolean;
  sharedTitle?: boolean;
  forcedShared?: boolean;
  sharedDuration?: 120 | 240;
  excludedMovieIds?: string[];
  reroll?: { movie: WheelMovie; reason: string; sectors: WheelMovie[]; excludedMovieIds: string[] };
};

export type LuckWheelEntry = { title: string; contentType: 'movie' | 'series'; sourceUrl?: string };

export type ViewingAction = { taskId: string } & (
  | { type: 'view-shared-choice'; hostId: number; hostTaskId: string; accept: boolean }
  | { type: 'view-duration'; duration: 120 | 240; watchedAt?: string; watchedImdbId?: string }
  | { type: 'view-spin'; entries?: LuckWheelEntry[] }
  | { type: 'view-start' }
  | { type: 'view-letter'; letter: string }
  | { type: 'view-link'; imdbId: string; title?: string }
  | { type: 'view-skip'; movieId: string }
  | { type: 'view-reroll'; movieId: string; reason: string }
  | { type: 'view-undo-reroll' }
  | { type: 'view-review'; rating: number; review: string; links?: string[]; duration?: string; longerThanTwoHoursThirty?: boolean }
);

export type RollModifier = { value: number; label: string };
export type EffectNotice = { id: string; title: string; message: string; d8: { value: number | null } | null };
export type BonusAction = { type: 'bonus-spin' | 'bonus-confirm'; wheelId: string };

export type OnlineGame = {
  race: OnlineRace;
  fogPaths: FogPath[];
  trapAheadCells: string[];
  players: OnlinePlayer[];
  history: GameHistoryEntry[];
  boardTraps: BoardTrap[];
  pendingRoll: {
    id: string;
    values: number[];
    sides: number[];
    reverse: boolean;
    modifier: number;
    modifiers: RollModifier[];
    consumedEffects: string[];
    halted: boolean;
    disorientationValues?: [number, number];
  } | null;
  bonusWheel: { id: string; sectors: GameBonus[]; winnerId: string | null } | null;
  pendingChallenge: { awardId: string; bonus: GameBonus } | null;
  effectNotice: EffectNotice | null;
  cinephileActive: boolean;
  holdOnUntil: number | null;
  bonusLosses: { id: number; title: string; activity: number }[];
  kinoVidX: number;
  nextDiceCount: 1 | 2;
  nextDiceSides: number[];
  nextRollEffects: string[];
  sharedBonus: number;
  sharedInvite: { hostId: number; hostTaskId: string; hostNames: string[]; joining: boolean } | null;
  sharedStatus: 'waiting-title' | 'waiting-reviews' | null;
  canRerollShared: boolean;
  reversePending: boolean;
  lastMoveId: string | null;
  branchChoice: number | null;
  movesLeft: number | null;
  togetherTargets: number[];
  viewing: OnlineViewing | null;
};
export type OnlineSlot = {
  id: number;
  name: string | null;
  inviteToken: string;
  destination: string;
  stage: string | null;
  title: string | null;
  currentTitle: AdminTitleDetails | null;
  bonuses: { id: string; title: string; state: 'active' | 'used' | 'placed' }[];
};

export type AdminTitleDetails = {
  taskId: string;
  contentType: 'movie' | 'series';
  minutes: number | null;
};

export const adminPlayerStages = {
  roll: 'Готов к броску кубика',
  rolled: 'Кубик брошен · подтвердить движение',
  arrival: 'Начало клетки',
  branch: 'Выбор маршрута на развилке',
  selection: 'Выбор тайтла',
  assigned: 'Тайтл выпал · начать просмотр',
  watching: 'Просмотр тайтла',
  review: 'Окно оценки и отзыва',
  bonus: 'Колесо приколов',
  reverse: 'Бросок назад после пропуска',
} as const;

export type AdminPlayerStage = keyof typeof adminPlayerStages;
export type AdminPlayerSetup = {
  destination: string;
  stage: AdminPlayerStage;
  title?: string;
  contentType?: 'movie' | 'series';
  duration?: 120 | 240;
};
