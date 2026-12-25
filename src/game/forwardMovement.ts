import { boardCells, branchConfigs, penaltyConfigs, routeCells } from './model.ts';
import type { BranchKind, MovementAnimationType } from './model.ts';

export type BoardPosition = {
  position: number;
  branchId?: number;
  branchKind?: BranchKind;
  routePosition?: string;
  penaltyRouteId?: number;
  completedPenaltyRoutes?: number[];
};

export type MovementStep = BoardPosition & { animation?: MovementAnimationType };

export function branchToChoose(position: BoardPosition) {
  if (position.routePosition || position.branchKind || position.branchId) return null;
  return branchConfigs.find((branch) => branch.entry === position.position)?.entry ?? null;
}

function getArrowStep(position: BoardPosition): MovementStep | undefined {
  const cell = position.routePosition ? undefined : boardCells.find((item) => item.id === position.position);
  if (cell?.transition === undefined) return;
  const animations: Record<number, MovementAnimationType> = {
    1: 'wave', 2: 'teleport', 3: 'arc', 4: 'vertical-arc',
  };
  return {
    ...position,
    position: cell.transition,
    animation: cell.transitionType ? animations[cell.transitionType] : undefined,
  };
}

export function getBackwardSteps(start: BoardPosition, roll: number, stopAtCheckpoints = true) {
  let current = { ...start };
  const steps: BoardPosition[] = [];
  for (let index = 0; index < roll && current.position > 0; index++) {
    if (current.penaltyRouteId && current.routePosition) {
      const penalty = penaltyConfigs.find((item) => item.id === current.penaltyRouteId);
      if (!penalty) break;
      const routeIndex = penalty.route.indexOf(current.routePosition);
      current = routeIndex > 0
        ? { ...current, routePosition: penalty.route[routeIndex - 1] }
        : { ...current, position: penalty.entry, routePosition: undefined, penaltyRouteId: undefined };
    } else if (current.routePosition && current.branchId && current.branchKind) {
      const branch = branchConfigs.find((item) => item.entry === current.branchId);
      if (!branch) break;
      const route = current.branchKind === 'short' ? branch.short : current.branchKind === 'long' ? branch.long : branch.normal.map(String);
      const routeIndex = route.indexOf(current.routePosition);
      current = routeIndex > 0
        ? { ...current, routePosition: route[routeIndex - 1] }
        : { ...current, position: branch.entry, routePosition: undefined, branchId: undefined, branchKind: undefined };
    } else {
      if (stopAtCheckpoints && branchConfigs.some((branch) => branch.checkpoint === current.position)) break;
      current = {
        ...current,
        position: current.position - 1,
        branchId: undefined,
        branchKind: undefined,
        routePosition: undefined,
        penaltyRouteId: undefined,
      };
    }
    steps.push(current);
    if (stopAtCheckpoints && !current.routePosition && branchConfigs.some((branch) => branch.entry === current.position)) break;
  }
  return steps;
}

export function getBackwardMovement(start: BoardPosition, roll: number, stopAtCheckpoints = true) {
  const steps: MovementStep[] = getBackwardSteps(start, roll, stopAtCheckpoints);
  const countedSteps = steps.length;
  const landing = steps[steps.length - 1] ?? start;
  const arrow = getArrowStep(landing);
  if (!arrow) return { position: landing, steps, countedSteps };
  steps.push(arrow);
  const { animation: _animation, ...position } = arrow;
  return { position, steps, countedSteps };
}

export function getForgotSomethingSteps(start: BoardPosition) {
  const { position, routePosition } = start;
  const onBranch = branchConfigs.some((branch) => routePosition
    ? branch.long.includes(routePosition) || branch.short.includes(routePosition)
    : branch.normal.includes(position));
  // На самой развилке новый эффект уже может увести игрока назад по основной дороге.
  return getBackwardSteps(start, 3, onBranch);
}

export function getForwardMovement(start: BoardPosition, roll: number) {
  let current = { ...start };
  const steps: MovementStep[] = [];
  let countedSteps = 0;
  function step(next: BoardPosition, animation?: MovementAnimationType, count = true) {
    current = next;
    steps.push({ ...next, animation });
    if (count) countedSteps++;
  }

  function mainRoute(count: number) {
    for (let index = 0; index < count && current.position < boardCells.length - 1; index++) {
      const { position } = current;
      step({
        ...current,
        position: position + 1,
        branchId: undefined,
        branchKind: undefined,
        routePosition: undefined,
        penaltyRouteId: undefined,
      }, position >= 15 && position <= 17 ? 'spiral' : undefined);
      if (branchToChoose(current) !== null) break;
    }
  }

  const branch = branchConfigs.find((item) => item.entry === current.branchId);
  if (branch && current.branchKind === 'short') {
    const index = current.routePosition ? branch.short.indexOf(current.routePosition) : -1;
    const cell = routeCells.find((item) => item.id === current.routePosition);
    const required = cell?.exitRule?.match(/\b([2-5])\b/)?.[1];
    const last = index === branch.short.length - 1;
    const canExit = last ? roll !== 1 : (
      cell?.exitRule?.includes('Любой результат') || (required !== undefined && roll === Number(required))
    );
    if (canExit) {
      for (const routePosition of branch.short.slice(index + 1)) {
        step({ ...current, routePosition }, undefined, false);
      }
      step({
        ...current, position: branch.checkpoint, branchId: undefined, branchKind: undefined, routePosition: undefined,
      });
      if (last) mainRoute(roll - 1);
    } else {
      step({ ...current, routePosition: branch.short[Math.min(index + 1, branch.short.length - 1)] });
    }
  } else if (branch && current.branchKind === 'long') {
    let remaining = roll;
    while (remaining > 0 && current.branchId) {
      const index = current.routePosition ? branch.long.indexOf(current.routePosition) : -1;
      if (index >= branch.long.length - 1) {
        step({
          ...current, position: branch.checkpoint, branchId: undefined, branchKind: undefined, routePosition: undefined,
        });
      } else {
        step({ ...current, routePosition: branch.long[index + 1] });
      }
      remaining--;
    }
    mainRoute(remaining);
  } else {
    const penalty = !branch && penaltyConfigs.find((item) => current.penaltyRouteId
      ? item.id === current.penaltyRouteId
      : item.entry === current.position && !current.completedPenaltyRoutes?.includes(item.id));
    let remaining = roll;
    if (penalty) {
      while (remaining > 0) {
        const index = current.routePosition ? penalty.route.indexOf(current.routePosition) : -1;
        if (index >= penalty.route.length - 1) {
          step({
            ...current,
            position: penalty.exit,
            routePosition: undefined,
            penaltyRouteId: undefined,
            completedPenaltyRoutes: [...new Set([...(current.completedPenaltyRoutes || []), penalty.id])],
          });
          remaining--;
          break;
        }
        step({ ...current, routePosition: penalty.route[index + 1], penaltyRouteId: penalty.id });
        remaining--;
      }
    }
    mainRoute(remaining);
  }

  const arrow = getArrowStep(current);
  if (arrow) {
    const { animation, ...position } = arrow;
    step(position, animation, false);
  }
  return { position: current, steps, countedSteps };
}
