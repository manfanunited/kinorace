import { useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import {
  branchConfigs,
  colors,
  maxPlayers,
  penaltyConfigs,
  type Cell,
  type Genre,
  type Movie,
  type Player,
} from '../game/model';
import { appendGameHistory, type GameHistoryEntry } from '../game/history';

type BranchChoice = { playerId: number; branchId: number } | null;

type UseAdminActionsOptions = {
  players: Player[];
  setPlayers: Dispatch<SetStateAction<Player[]>>;
  setMovies: Dispatch<SetStateAction<Movie[]>>;
  setCells: Dispatch<SetStateAction<Cell[]>>;
  setHistory: Dispatch<SetStateAction<GameHistoryEntry[]>>;
  setBranchChoice: Dispatch<SetStateAction<BranchChoice>>;
};

export function useAdminActions({
  players,
  setPlayers,
  setMovies,
  setCells,
  setHistory,
  setBranchChoice,
}: UseAdminActionsOptions) {
  const [newName, setNewName] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newGenre, setNewGenre] = useState<Genre>('Комедия');
  const [selectedCellNumber, setSelectedCellNumber] = useState(1);
  const [selectedCellGenre, setSelectedCellGenre] = useState<Genre>('Комедия');

  const addPlayer = () => {
    const name = newName.trim();
    if (!name || players.length >= maxPlayers) return;

    setPlayers((current) => [
      ...current,
      {
        id: Date.now(),
        name,
        color: colors[current.length % colors.length],
        position: 0,
      },
    ]);
    setNewName('');
    appendGameHistory(setHistory, `Добавлен игрок ${name}`);
  };

  const removePlayer = (id: number) => {
    setPlayers((current) => current.filter((player) => player.id !== id));
    appendGameHistory(setHistory, 'Удалён игрок');
  };

  const addMovie = () => {
    const title = newTitle.trim();
    if (!title) return;

    setMovies((current) => [
      ...current,
      { id: Date.now(), title, genre: newGenre },
    ]);
    setNewTitle('');
  };

  const removeMovie = (id: number) => {
    setMovies((current) => current.filter((movie) => movie.id !== id));
  };

  const updateCellGenre = () => {
    setCells((current) =>
      current.map((cell) =>
        cell.number === selectedCellNumber
          ? { ...cell, genre: selectedCellGenre }
          : cell,
      ),
    );
  };

  const movePlayerFromAdmin = (playerId: number, destination: string) => {
    const player = players.find((item) => item.id === playerId);
    if (!player) return;

    if (destination.startsWith('main:')) {
      const position = Number(destination.slice(5));
      const normalBranch = branchConfigs.find((branch) =>
        branch.normal.includes(position),
      );
      const checkpointBranch = branchConfigs.find(
        (branch) => branch.checkpoint === position,
      );

      setPlayers((current) =>
        current.map((item) =>
          item.id !== playerId
            ? item
            : {
                ...item,
                position,
                branchId: normalBranch?.entry,
                branchKind: normalBranch ? 'normal' : undefined,
                routePosition: undefined,
                penaltyRouteId: undefined,
              },
        ),
      );
      appendGameHistory(
        setHistory,
        `${player.name} перемещён администратором на клетку ${position}`,
      );
      if (checkpointBranch) setBranchChoice(null);
      return;
    }

    const routeId = destination.slice(6);
    const branch = branchConfigs.find(
      (item) => item.long.includes(routeId) || item.short.includes(routeId),
    );
    const branchKind = branch?.long.includes(routeId)
      ? 'long'
      : branch?.short.includes(routeId)
        ? 'short'
        : undefined;
    const penalty = penaltyConfigs.find((item) =>
      item.route.includes(routeId),
    );

    setPlayers((current) =>
      current.map((item) =>
        item.id !== playerId
          ? item
          : {
              ...item,
              position: branch?.entry ?? penalty?.entry ?? item.position,
              branchId: branch?.entry,
              branchKind,
              penaltyRouteId: penalty?.id,
              completedPenaltyRoutes: penalty
                ? Array.from(
                    new Set([...(item.completedPenaltyRoutes || []), penalty.id]),
                  )
                : item.completedPenaltyRoutes,
              routePosition: routeId,
            },
      ),
    );
    appendGameHistory(
      setHistory,
      `${player.name} перемещён администратором на ячейку ${routeId}`,
    );
  };

  return {
    newName,
    setNewName,
    newTitle,
    setNewTitle,
    newGenre,
    setNewGenre,
    selectedCellNumber,
    setSelectedCellNumber,
    selectedCellGenre,
    setSelectedCellGenre,
    addPlayer,
    removePlayer,
    addMovie,
    removeMovie,
    updateCellGenre,
    movePlayerFromAdmin,
  };
}
