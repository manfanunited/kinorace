import { boardCells, branchConfigs, penaltyConfigs, type Player } from './model.ts';
import { conflictsWithBoardTrap, isThemeTrap, type BoardTrap, type BoardTrapKind } from './effectState.ts';
import type { BoardPosition } from './forwardMovement.ts';
import { getRaceProgress } from './playerProgress.ts';

export function boardCellKey(position: BoardPosition) {
  return position.routePosition ? `route:${position.routePosition}` : `board:${position.position}`;
}

const mainTrack = boardCells.map(({ id }) => `board:${id}`);
const transitionCells = new Set(boardCells.filter(({ transition }) => transition !== undefined).map(({ id }) => `board:${id}`));
const easyTracks = branchConfigs.map(({ entry, long, checkpoint }) =>
  [`board:${entry}`, ...long.map((id) => `route:${id}`), `board:${checkpoint}`]);
export const trapTracks = [mainTrack, ...easyTracks];

export function trapTrackDistances(from: string, to: string) {
  return trapTracks.filter((track) => track.includes(from) && track.includes(to))
    .map((track) => track.indexOf(to) - track.indexOf(from));
}

export function isTrapBoardCell(key: string) {
  return key !== 'board:101' && trapTracks.some((track) => track.includes(key));
}

export function isTransitionTrapCell(key: string) {
  return transitionCells.has(key);
}

export function isAvailableTrapCell(kind: BoardTrapKind, key: string, occupied: ReadonlySet<string>, traps: readonly BoardTrap[]) {
  if (!isTrapBoardCell(key) || (kind !== 'one-way-magnet' && occupied.has(key))) return false;
  if (isThemeTrap(kind) && isTransitionTrapCell(key)) return false;
  if (traps.some((trap) => trap.cellKey === key && conflictsWithBoardTrap(kind, trap.effectId))) return false;
  if (kind !== 'one-way-magnet') return true;
  if (key.startsWith('board:') && Number(key.slice(6)) >= 95) return false;
  return !traps.some(({ effectId, cellKey }) =>
    effectId === 'one-way-magnet' && trapTrackDistances(key, cellKey).some((distance) => Math.abs(distance) < 4));
}

export function cellsAheadOfLeader(players: readonly Player[]) {
  const leader = [...players].sort((a, b) => getRaceProgress(b) - getRaceProgress(a) || a.id - b.id)[0];
  if (!leader || leader.position >= 101) return [];
  const branch = branchConfigs.find(({ entry }) => entry === leader.branchId);
  const penalty = !branch && penaltyConfigs.find(({ id, entry }) =>
    leader.penaltyRouteId === id || (leader.position === entry && !leader.completedPenaltyRoutes?.includes(id)));
  const route = branch && (leader.branchKind === 'long' ? branch.long : leader.branchKind === 'short' ? branch.short : undefined);
  const localRoute = route || (penalty ? penalty.route : undefined);
  const index = leader.routePosition && localRoute ? localRoute.indexOf(leader.routePosition) : -1;
  const remaining = localRoute?.slice(index + 1).map((id) => `route:${id}`) ?? [];
  const nextMain = localRoute ? (branch?.checkpoint ?? (penalty ? penalty.exit : leader.position + 1)) : leader.position + 1;
  return [...remaining, ...mainTrack.slice(nextMain)].slice(0, 6)
    .filter((key) => isTrapBoardCell(key));
}
