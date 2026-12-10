export const themeTrapIds = ['author-recommendation', 'old-tape', 'manipulator'] as const;
export type ThemeTrapKind = typeof themeTrapIds[number];

export const themeTrapPresets = {
  'author-recommendation': 'Фильмы с оценкой ниже 5 по IMDb',
  'old-tape': 'Фильмы 1985-ого года и ранее',
};

export function isThemeTrap(id: string): id is ThemeTrapKind {
  return themeTrapIds.some((effectId) => effectId === id);
}

export type BoardTrapKind =
  | 'sticky-slime'
  | 'one-way-magnet'
  | ThemeTrapKind;

export function isBoardTrap(id: string): id is BoardTrapKind {
  return id === 'sticky-slime' || id === 'one-way-magnet' || isThemeTrap(id);
}

export function conflictsWithBoardTrap(effectId: string, existingId: string) {
  return effectId === existingId || (isThemeTrap(effectId) && isThemeTrap(existingId));
}

export type BoardTrap = {
  id: string;
  effectId: BoardTrapKind;
  cellKey: string;
  ownerPlayerId: number;
  themeOverride?: string;
  placedAt: string;
};

export type GameEffectState = {
  kinoVid26X: number;
  boardTraps: BoardTrap[];
};

export const initialGameEffectState: GameEffectState = {
  kinoVid26X: 2,
  boardTraps: [],
};

export function getGmtPlus5DayKey(date = new Date()) {
  const shifted = new Date(date.getTime() + 5 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
}

export function getGmtPlus5HoldOnWindow(receivedAt: string) {
  const shifted = new Date(new Date(receivedAt).getTime() + 5 * 60 * 60 * 1000);
  const startsAt = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate() + 1,
  ) - 5 * 60 * 60 * 1000;
  return { startsAt, endsAt: startsAt + 18 * 60 * 60 * 1000 };
}
