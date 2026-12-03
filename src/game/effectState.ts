export type BoardTrapKind =
  | 'sticky-slime'
  | 'one-way-magnet'
  | 'author-recommendation'
  | 'old-tape'
  | 'manipulator';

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
