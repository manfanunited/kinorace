import { boardCellKey } from './boardTrapTargets.ts';
import type { BoardPosition } from './forwardMovement.ts';
import { branchConfigs, penaltyConfigs } from './model.ts';

function routeFor(position: BoardPosition) {
  if (!position.routePosition) return null;
  const penalty = penaltyConfigs.find(({ route }) => route.includes(position.routePosition!));
  if (penalty) return { entry: penalty.entry, exit: penalty.exit, cells: penalty.route };
  for (const { entry, checkpoint, long, short } of branchConfigs) {
    const cells = [long, short].find((route) => route.includes(position.routePosition!));
    if (cells) return { entry, exit: checkpoint, cells };
  }
  return null;
}

export function withinTogetherRange(host: BoardPosition, target: BoardPosition) {
  const hostRoute = routeFor(host);
  const targetRoute = routeFor(target);
  if (hostRoute && targetRoute && hostRoute.cells !== targetRoute.cells) return false;
  if (hostRoute && !targetRoute && ![hostRoute.entry, hostRoute.exit].includes(target.position)) return false;
  if (targetRoute && !hostRoute && ![targetRoute.entry, targetRoute.exit].includes(host.position)) return false;
  const start = boardCellKey(host);
  const end = boardCellKey(target);
  if (start === end) return true;
  if (hostRoute || targetRoute) {
    const route = (hostRoute ?? targetRoute)!;
    const keys = [`board:${route.entry}`, ...route.cells.map((id) => `route:${id}`), `board:${route.exit}`];
    return Math.abs(keys.indexOf(start) - keys.indexOf(end)) <= 3;
  }
  return Math.abs(host.position - target.position) <= 3;
}
