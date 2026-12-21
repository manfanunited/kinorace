import type { Dispatch, SetStateAction } from 'react';

export type GameHistoryEntry = {
  message: string;
  createdAt: string;
  playerId?: number;
  type?: 'dice-roll' | 'title-skip';
  diceValues?: number[];
};

export function appendGameHistory(
  setHistory: Dispatch<SetStateAction<GameHistoryEntry[]>>,
  message: string,
) {
  const entry: GameHistoryEntry = {
    message,
    createdAt: new Date().toISOString(),
  };

  setHistory((current) => [...current, entry]);
}

export function appendDiceRollHistory(
  setHistory: Dispatch<SetStateAction<GameHistoryEntry[]>>,
  playerName: string,
  diceValues: number[],
) {
  setHistory((current) => [
    ...current,
    {
      message: `${playerName} бросил кубик`,
      createdAt: new Date().toISOString(),
      type: 'dice-roll',
      diceValues: [...diceValues],
    },
  ]);
}

export function formatGameHistoryTime(createdAt: string) {
  return new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Asia/Yekaterinburg',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(createdAt));
}
