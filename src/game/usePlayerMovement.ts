import { useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import {
  boardCells,
  branchConfigs,
  penaltyConfigs,
  routeCells,
  type BranchKind,
  type MovementAnimationType,
  type Player,
  getRouteCellLabel,
} from './model';
import type { FilmRouletteRequest } from './filmRoulette';
import { cellRules } from './cellRules';
import type { BoardTrap } from './effectState';
import {
  appendDiceRollHistory,
  appendGameHistory,
  type GameHistoryEntry,
} from './history';

type BranchChoice = { playerId: number; branchId: number } | null;

type UsePlayerMovementOptions = {
  players: Player[];
  boardTraps: BoardTrap[];
  active: number;
  diceReady: boolean;
  diceValues: number[];
  diceTotal: number;
  setPlayers: Dispatch<SetStateAction<Player[]>>;
  setHistory: Dispatch<SetStateAction<GameHistoryEntry[]>>;
  setBranchChoice: Dispatch<SetStateAction<BranchChoice>>;
  setDiceClosing: Dispatch<SetStateAction<boolean>>;
  setDiceOpen: Dispatch<SetStateAction<boolean>>;
  setDiceReady: Dispatch<SetStateAction<boolean>>;
  setDiceValues: Dispatch<SetStateAction<number[]>>;
  onMoveLanded: (player: Player, consumedTrapId?: string) => Promise<string | void>;
  onThemeCellLanded: (request: FilmRouletteRequest) => void;
};

type PlayerMoveOptions = {
  direction?: 'forward' | 'backward';
  excludedMovieIds?: string[];
};

type Point = { x: number; y: number };

function getCubicBezierPosition(
  start: Point,
  control1: Point,
  control2: Point,
  end: Point,
  progress: number,
) {
  const t = Math.max(0, Math.min(1, progress));
  const mt = 1 - t;

  return {
    left:
      mt * mt * mt * start.x +
      3 * mt * mt * t * control1.x +
      3 * mt * t * t * control2.x +
      t * t * t * end.x,
    top:
      mt * mt * mt * start.y +
      3 * mt * mt * t * control1.y +
      3 * mt * t * t * control2.y +
      t * t * t * end.y,
  };
}

// Траектория перехода с клетки 15 на клетку 16.
function getTransitionFrom15Position(progress: number) {
  const start = { x: 34.8088235294, y: 13.6785714286 };
  const end = { x: 35.5441176471, y: 25.1071428571 };

  return getCubicBezierPosition(
    start,
    { x: start.x + 5, y: start.y + 2.5 },
    { x: end.x + 5, y: end.y - 3.5 },
    end,
    progress,
  );
}

// Полный рисунок винта повторяется отдельно на переходах 16 → 17 и 17 → 18.
function getSpiralSectionPosition(from: number, progress: number) {
  const startCell = boardCells.find((cell) => cell.id === from);
  const endCell = boardCells.find((cell) => cell.id === from + 1);

  if (!startCell || !endCell) return null;

  const start = { x: startCell.left, y: startCell.top };
  const axisX = endCell.left;
  const verticalDistance = endCell.top - startCell.top;
  const points = [
    start,
    { x: axisX - 4, y: start.y + verticalDistance * -0.3 },
    { x: axisX, y: start.y - verticalDistance * 0.5 },
    { x: axisX + 3, y: start.y + verticalDistance * 0.18 },
    { x: axisX, y: endCell.top },
  ];
  const controls = [
    [
      { x: axisX - 1.5, y: start.y + verticalDistance * 0.02 },
      { x: axisX - 4, y: start.y + verticalDistance * 0.15 },
    ],
    [
      { x: axisX - 4, y: start.y - verticalDistance * 0.4 },
      { x: axisX - 1.2, y: start.y - verticalDistance * 0.58 },
    ],
    [
      { x: axisX + 1.2, y: start.y - verticalDistance * 0.42 },
      { x: axisX + 3, y: start.y + verticalDistance * 0.02 },
    ],
    [
      { x: axisX + 3, y: start.y + verticalDistance * 0.42 },
      { x: axisX + 1.8, y: endCell.top + verticalDistance * 0.04 },
    ],
  ];
  const boundedProgress = Math.max(0, Math.min(1, progress));
  const segmentProgress = boundedProgress * controls.length;
  const segmentIndex = Math.min(
    Math.floor(segmentProgress),
    controls.length - 1,
  );

  return getCubicBezierPosition(
    points[segmentIndex],
    controls[segmentIndex][0],
    controls[segmentIndex][1],
    points[segmentIndex + 1],
    segmentProgress - segmentIndex,
  );
}

export function getSpiralSlidePosition(progress: number, destination = 16) {
  if (destination === 16) {
    return getTransitionFrom15Position(progress);
  }

  if (destination === 17) {
    return getSpiralSectionPosition(16, progress);
  }

  if (destination === 18) {
    return getSpiralSectionPosition(17, progress);
  }

  return null;
}

export type SpecialMovementType = MovementAnimationType;

function getWaveMovementPosition(start: Point, end: Point, progress: number) {
  const t = Math.max(0, Math.min(1, progress));
  const waveAmplitude = 3;
  const interpolateX = (ratio: number) =>
    start.x + (end.x - start.x) * ratio - 2.5 * Math.sin(Math.PI * ratio);
  const points = [
    start,
    {
      x: interpolateX(1 / 3),
      y: start.y + waveAmplitude,
    },
    {
      x: interpolateX(2 / 3),
      y: Math.min(start.y, end.y) - waveAmplitude,
    },
    end,
  ];
  const segmentProgress = t * (points.length - 1);
  const segmentIndex = Math.min(
    Math.floor(segmentProgress),
    points.length - 2,
  );
  const previous = points[Math.max(0, segmentIndex - 1)];
  const current = points[segmentIndex];
  const next = points[segmentIndex + 1];
  const following = points[Math.min(points.length - 1, segmentIndex + 2)];
  const control1 = {
    x: current.x + (next.x - previous.x) / 6,
    y: current.y + (next.y - previous.y) / 6,
  };
  const control2 = {
    x: next.x - (following.x - current.x) / 6,
    y: next.y - (following.y - current.y) / 6,
  };

  return getCubicBezierPosition(
    current,
    control1,
    control2,
    next,
    segmentProgress - segmentIndex,
  );
}

function getArcMovementPosition(start: Point, end: Point, progress: number) {
  const centerCell = routeCells.find((cell) => cell.id === 'route-38');
  if (!centerCell) return getCubicBezierPosition(start, start, end, end, progress);

  const boardAspectRatio = 3400 / 1400;
  const startX = (start.x - centerCell.left) * boardAspectRatio;
  const startY = start.y - centerCell.top;
  const endX = (end.x - centerCell.left) * boardAspectRatio;
  const endY = end.y - centerCell.top;
  const startRadius = Math.hypot(startX, startY);
  const endRadius = Math.hypot(endX, endY);
  const startAngle = Math.atan2(startY, startX);
  const endAngle = Math.atan2(endY, endX);
  const angleDistance =
    ((endAngle - startAngle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
  const t = Math.max(0, Math.min(1, progress));
  const arcRadius = 13;
  const averageEndpointRadius = (startRadius + endRadius) / 2;
  const radius =
    startRadius +
    (endRadius - startRadius) * t +
    (arcRadius - averageEndpointRadius) * Math.sin(Math.PI * t) ** 2;
  const angle = startAngle + angleDistance * t;

  return {
    left: centerCell.left + (radius * Math.cos(angle)) / boardAspectRatio,
    top: centerCell.top + radius * Math.sin(angle),
  };
}

function getVerticalArcMovementPosition(
  start: Point,
  end: Point,
  progress: number,
) {
  const boardHeight =
    typeof window === 'undefined' ? 1000 : Math.max(window.innerHeight, 1);
  const finalTurnDistance = (20 / boardHeight) * 100;
  const turnY = end.y + finalTurnDistance;
  const verticalDistance = start.y - end.y;
  const straightProgress = (start.y - turnY) / verticalDistance;
  const t = Math.max(0, Math.min(1, progress));

  if (t <= straightProgress) {
    return {
      left: start.x,
      top: start.y + (turnY - start.y) * (t / straightProgress),
    };
  }

  const turnPoint = { x: start.x, y: turnY };
  const curveProgress = (t - straightProgress) / (1 - straightProgress);

  return getCubicBezierPosition(
    turnPoint,
    { x: start.x, y: turnY - finalTurnDistance * 0.35 },
    {
      x: end.x + (start.x - end.x) * 0.12,
      y: end.y + finalTurnDistance * 0.12,
    },
    end,
    curveProgress,
  );
}

export function getSpecialMovementPosition(
  progress: number,
  type: SpecialMovementType,
  from: number,
  to: number,
) {
  if (type === 'spiral') {
    return to < from
      ? getSpiralSlidePosition(1 - progress, from)
      : getSpiralSlidePosition(progress, to);
  }

  const startCell = boardCells.find((cell) => cell.id === from);
  const endCell = boardCells.find((cell) => cell.id === to);
  if (!startCell || !endCell) return null;

  const start = { x: startCell.left, y: startCell.top };
  const end = { x: endCell.left, y: endCell.top };

  if (type === 'wave') {
    return to > from
      ? getWaveMovementPosition(end, start, 1 - progress)
      : getWaveMovementPosition(start, end, progress);
  }

  if (type === 'teleport') {
    return progress < 0.5
      ? { left: start.x, top: start.y }
      : { left: end.x, top: end.y };
  }

  if (type === 'vertical-arc') {
    return to > from
      ? getVerticalArcMovementPosition(end, start, 1 - progress)
      : getVerticalArcMovementPosition(start, end, progress);
  }

  return to > from
    ? getArcMovementPosition(end, start, 1 - progress)
    : getArcMovementPosition(start, end, progress);
}

export function getSpecialMovementStyle(
  progress: number,
  type: SpecialMovementType,
) {
  if (type !== 'teleport') return { scale: 1, opacity: 1 };

  const phaseProgress = progress < 0.5
    ? 1 - progress * 2
    : (progress - 0.5) * 2;
  return {
    scale: phaseProgress,
    opacity: phaseProgress,
  };
}

export function usePlayerMovement({
  players,
  boardTraps,
  active,
  diceReady,
  diceValues,
  diceTotal,
  setPlayers,
  setHistory,
  setBranchChoice,
  setDiceClosing,
  setDiceOpen,
  setDiceReady,
  setDiceValues,
  onMoveLanded,
  onThemeCellLanded,
}: UsePlayerMovementOptions) {
  const [specialSlide, setSpecialSlide] = useState(false);
  const [specialSlideType, setSpecialSlideType] =
    useState<SpecialMovementType | null>(null);
  const [slideFrom, setSlideFrom] = useState<number | null>(null);
  const [slideProgress, setSlideProgress] = useState(0);
  const [isMoving, setIsMoving] = useState(false);
  const animateMovement = (duration: number) =>
    new Promise<void>((resolve) => {
      const startedAt = performance.now();

      const frame = (now: number) => {
        const rawProgress = Math.min(
          (now - startedAt) / duration,
          1
        );

        const easedProgress =
          rawProgress < 0.5
            ? 4 * rawProgress * rawProgress * rawProgress
            : 1 - Math.pow(-2 * rawProgress + 2, 3) / 2;

        setSlideProgress(easedProgress);

        if (rawProgress < 1) {
          window.requestAnimationFrame(frame);
        } else {
          resolve();
        }
      };

      window.requestAnimationFrame(frame);
    });

  const startPlayerMove = async (options: PlayerMoveOptions = {}) => {
    if (isMoving) return;

    const movingPlayer = players.find((player) => player.id === active);
    if (!movingPlayer) return;

    const direction = options.direction || (diceTotal < 0 ? 'backward' : 'forward');
    const branchAtPosition = branchConfigs.find(
      (branch) => branch.entry === movingPlayer.position,
    );
    if (
      direction === 'forward' &&
      branchAtPosition &&
      !movingPlayer.branchId &&
      !movingPlayer.branchKind &&
      !movingPlayer.routePosition
    ) {
      setBranchChoice({
        playerId: movingPlayer.id,
        branchId: branchAtPosition.entry,
      });
      return;
    }
    if (!diceReady) return;

    let roll = Math.abs(diceTotal);
    const disorientation = direction === 'forward'
      ? movingPlayer.activeBonuses?.find((bonus) => bonus.effectId === 'disorientation'
        && (bonus.triggerValues || []).some((value) => diceValues.includes(value)))
      : undefined;
    if (disorientation) {
      roll = 0;
      setPlayers((currentPlayers) => currentPlayers.map((player) => player.id === movingPlayer.id
        ? { ...player, activeBonuses: (player.activeBonuses || []).filter((bonus) => bonus.id !== disorientation.id), appliedBonuses: [...(player.appliedBonuses || []), disorientation] }
        : player,
      ));
      appendGameHistory(setHistory, `${movingPlayer.name}: «Дезориентация» от игрока ${players.find((player) => player.id === disorientation.ownerPlayerId)?.name || 'неизвестного игрока'} сработала: выпало одно из заданных значений (${diceValues.join(', ')}), игрок остался на месте`);
    }
    appendDiceRollHistory(setHistory, movingPlayer.name, diceValues);

    setDiceClosing(true);
    setIsMoving(true);

    await new Promise<void>((resolve) => window.setTimeout(resolve, 360));

    setDiceOpen(false);
    setDiceClosing(false);

    const moveStep = async (
      patch: Partial<Player>,
      animationType?: SpecialMovementType,
      fromPosition = current.position,
    ) => {
      if (animationType) {
        setSlideProgress(0);
        setSpecialSlideType(animationType);
        setSlideFrom(fromPosition);
        setSpecialSlide(true);

        setPlayers((currentPlayers) =>
          currentPlayers.map((player) =>
            player.id === movingPlayer.id
              ? { ...player, ...patch }
              : player,
          ),
        );

        const duration =
          animationType === 'spiral'
            ? (fromPosition === 15 && patch.position === 16) ||
              (fromPosition === 16 && patch.position === 15)
              ? 1050
              : 6150
            : animationType === 'teleport'
              ? 1200
              : 1500;

        await animateMovement(duration);

        setSpecialSlide(false);
        setSpecialSlideType(null);
        setSlideFrom(null);
        setSlideProgress(0);
        return;
      }

      await new Promise<void>((resolve) =>
        window.setTimeout(resolve, 420)
      );

      setPlayers((currentPlayers) =>
        currentPlayers.map((player) =>
          player.id === movingPlayer.id
            ? { ...player, ...patch }
            : player,
        ),
      );
    };

    let current = { ...movingPlayer };
    let stepsMoved = 0;

    if (direction === 'backward') {
      for (let index = 0; index < roll; index++) {
        if (current.position <= 0) break;
        let reachedBranchEntry = false;

        if (current.penaltyRouteId && current.routePosition) {
          const penalty = penaltyConfigs.find(
            (item) => item.id === current.penaltyRouteId,
          );
          const routeIndex = penalty?.route.indexOf(current.routePosition) ?? -1;

          if (penalty && routeIndex > 0) {
            current = {
              ...current,
              routePosition: penalty.route[routeIndex - 1],
            };
          } else if (penalty) {
            current = {
              ...current,
              position: penalty.entry,
              routePosition: undefined,
              penaltyRouteId: undefined,
            };
          }
        } else if (current.routePosition && current.branchId && current.branchKind) {
          const branch = branchConfigs.find(
            (item) => item.entry === current.branchId,
          );
          const routeIds = branch
            ? current.branchKind === 'long'
              ? branch.long
              : current.branchKind === 'short'
                ? branch.short
                : branch.normal.map(String)
            : [];
          const routeIndex = routeIds.indexOf(current.routePosition);

          if (branch && routeIndex > 0) {
            current = {
              ...current,
              routePosition: routeIds[routeIndex - 1],
            };
          } else if (branch) {
            current = {
              ...current,
              position: branch.entry,
              routePosition: undefined,
              branchId: undefined,
              branchKind: undefined,
            };
            reachedBranchEntry = true;
          }
        } else {
          const atBranchCheckpoint = branchConfigs.some(
            (branch) => branch.checkpoint === current.position,
          );
          if (atBranchCheckpoint) break;

          current = {
            ...current,
            position: Math.max(0, current.position - 1),
            branchId: undefined,
            branchKind: undefined,
            routePosition: undefined,
            penaltyRouteId: undefined,
          };
        }

        if (
          !current.routePosition &&
          branchConfigs.some((branch) => branch.entry === current.position)
        ) {
          reachedBranchEntry = true;
        }

        await moveStep(current);
        stepsMoved++;

        // Вход развилки завершает обратный ход; оставшиеся шаги сгорают.
        if (reachedBranchEntry) break;
      }
    } else {

      // Обычное движение по основному полю.
      const mainMoveForward = async (count: number) => {
        for (
          let n = 0;
          n < count && current.position < boardCells.length - 1;
          n++
        ) {
          const previousPosition = current.position;
          const next = previousPosition + 1;
          const branch = branchConfigs.find((b) => b.entry === next);

          current = {
            ...current,
            position: next,
            branchId: undefined,
            branchKind: undefined,
            routePosition: undefined,
            penaltyRouteId: undefined,
          };

          const isSpiralSlide =
            (previousPosition === 15 && next === 16) ||
            (previousPosition >= 16 && previousPosition <= 17);

          await moveStep(
            current,
            isSpiralSlide ? 'spiral' : undefined,
            previousPosition,
          );

          stepsMoved++;

          if (branch) {
            await new Promise<void>((resolve) =>
              window.setTimeout(resolve, 2000)
            );
            setBranchChoice({
              playerId: movingPlayer.id,
              branchId: branch.entry,
            });
            break;
          }
        }
      };

      // Если игрок уже выбрал ветку развилки.
      if (current.branchId && current.branchKind) {
        const branch = branchConfigs.find(
          (b) => b.entry === current.branchId
        )!;

        const routeIds =
          current.branchKind === 'long'
            ? branch.long
            : current.branchKind === 'normal'
              ? branch.normal.map(String)
              : branch.short;

        const currentIndex = current.routePosition
          ? routeIds.indexOf(current.routePosition)
          : -1;

        if (current.branchKind === 'normal') {
          await mainMoveForward(roll);
        } else if (current.branchKind === 'short') {
          const cell = routeCells.find(
            (r) => r.id === (current.routePosition || routeIds[0])
          );

          const required = cell?.exitRule?.match(/\b([2-5])\b/)?.[1];
          const isLastShortCell = currentIndex === routeIds.length - 1;

          const canExit = isLastShortCell
            ? roll !== 1
            : (
                cell?.exitRule?.includes('Любой результат') ||
                (required !== undefined && roll === Number(required))
              );

          if (canExit) {
            for (let index = currentIndex + 1; index < routeIds.length; index++) {
              current = {
                ...current,
                routePosition: routeIds[index],
              };

              await moveStep(current);
            }

            current = {
              ...current,
              position: branch.checkpoint,
              branchId: undefined,
              branchKind: undefined,
              routePosition: undefined,
            };

            await moveStep(current);
            stepsMoved++;

            if (isLastShortCell && roll > 1) {
              await mainMoveForward(roll - 1);
            }
          } else {
            const nextRoute = current.routePosition
              ? routeIds[Math.min(currentIndex + 1, routeIds.length - 1)]
              : routeIds[0];

            current = {
              ...current,
              routePosition: nextRoute,
            };

            await moveStep(current);
            stepsMoved++;
          }
        } else {
          let remaining = roll;

          while (remaining > 0) {
            if (current.routePosition) {
              const idx = routeIds.indexOf(current.routePosition);

              if (idx >= routeIds.length - 1) {
                current = {
                  ...current,
                  position: branch.checkpoint,
                  branchId: undefined,
                  branchKind: undefined,
                  routePosition: undefined,
                };
              } else {
                current = {
                  ...current,
                  routePosition: routeIds[idx + 1],
                };
              }
            } else if (current.position === branch.entry) {
              current = {
                ...current,
                routePosition: routeIds[0],
              };
            } else if (current.position === branch.checkpoint) {
              current = {
                ...current,
                branchId: undefined,
                branchKind: undefined,
                routePosition: undefined,
                position: branch.checkpoint + 1,
              };
            } else {
              current = {
                ...current,
                position: current.position + 1,
              };
            }

            await moveStep(current);
            stepsMoved++;
            remaining--;

            if (!current.branchId) {
              await mainMoveForward(remaining);
              remaining = 0;
            }
          }
        }
      } else {
        // Штрафной маршрут.
        let penalty = roll > 0 ? current.penaltyRouteId
          ? penaltyConfigs.find(
              (item) => item.id === current.penaltyRouteId
            )
          : penaltyConfigs.find(
              (item) =>
                item.entry === current.position &&
                !(current.completedPenaltyRoutes || []).includes(item.id)
            ) : undefined;

        if (penalty) {
          if (!current.penaltyRouteId) {
            current = {
              ...current,
              penaltyRouteId: penalty.id,
              routePosition: undefined,
            };
          }

          let remaining = roll;

          while (
            remaining > 0 &&
            current.penaltyRouteId === penalty.id
          ) {
            const routeIndex = current.routePosition
              ? penalty.route.indexOf(current.routePosition)
              : -1;

            if (routeIndex < 0) {
              current = {
                ...current,
                routePosition: penalty.route[0],
              };
            } else if (routeIndex < penalty.route.length - 1) {
              current = {
                ...current,
                routePosition: penalty.route[routeIndex + 1],
              };
            } else {
              current = {
                ...current,
                position: penalty.exit,
                routePosition: undefined,
                penaltyRouteId: undefined,
                completedPenaltyRoutes: [...new Set([
                  ...(current.completedPenaltyRoutes || []),
                  penalty.id,
                ])],
              };
            }

            await moveStep(current);
            stepsMoved++;
            remaining--;
          }

          if (!current.penaltyRouteId && roll > stepsMoved) {
            await mainMoveForward(roll - stepsMoved);
          }
      } else {
          await mainMoveForward(roll);
        }
      }
    }

    const landedCell = current.routePosition
      ? undefined
      : boardCells.find((cell) => cell.id === current.position);

    if (landedCell?.transition !== undefined) {
      // Позже обработать бонусы и эффекты клетки перед перемещением по стрелке.
      const sourcePosition = current.position;
      const animationType =
        landedCell.transitionType === 1
          ? 'wave'
          : landedCell.transitionType === 2
            ? 'teleport'
            : landedCell.transitionType === 3
              ? 'arc'
              : landedCell.transitionType === 4
                ? 'vertical-arc'
              : undefined;

      current = { ...current, position: landedCell.transition };
      await moveStep(current, animationType, sourcePosition);
    }

    let consumedTrapId: string | undefined;
    const penaltyAtLanding = !current.routePosition
      ? penaltyConfigs.find((penalty) => penalty.entry === current.position)
      : undefined;
    const stepwalkers = penaltyAtLanding && !current.penaltyRouteId
      ? movingPlayer.activeBonuses?.find((bonus) => bonus.effectId === 'stepwalkers')
      : undefined;
    if (penaltyAtLanding && stepwalkers) {
      current = {
        ...current,
        completedPenaltyRoutes: [...new Set([...(current.completedPenaltyRoutes || []), penaltyAtLanding.id])],
      };
      await moveStep(current);
      setPlayers((currentPlayers) => currentPlayers.map((player) => player.id === movingPlayer.id
        ? { ...player, activeBonuses: (player.activeBonuses || []).filter((bonus) => bonus.id !== stepwalkers.id), appliedBonuses: [...(player.appliedBonuses || []), stepwalkers] }
        : player,
      ));
      appendGameHistory(setHistory, `${movingPlayer.name}: «Шагоходы» сработали на входе в штрафной круг ${penaltyAtLanding.id} и отменили вход`);
    }
    if (!current.routePosition) {
      const repellerOwner = players.find((player) => player.id !== movingPlayer.id
        && !player.routePosition
        && (player.activeBonuses || []).some((bonus) => bonus.effectId === 'repeller')
        && (current.position === player.position || current.position === player.position - 1));
      if (repellerOwner) {
        const distance = current.position === repellerOwner.position ? 2 : 1;
        const repeller = repellerOwner.activeBonuses?.find((bonus) => bonus.effectId === 'repeller');
        current = { ...current, position: Math.max(0, current.position - distance), branchId: undefined, branchKind: undefined, routePosition: undefined, penaltyRouteId: undefined };
        await moveStep(current);
        if (repeller) {
          setPlayers((currentPlayers) => currentPlayers.map((player) => player.id === repellerOwner.id
            ? { ...player, activeBonuses: (player.activeBonuses || []).filter((bonus) => bonus.id !== repeller.id), appliedBonuses: [...(player.appliedBonuses || []), repeller] }
            : player,
          ));
          appendGameHistory(setHistory, `${repellerOwner.name}: «Отталкиватель» сработал против ${movingPlayer.name}, отбросив его на ${distance} клет${distance === 1 ? 'ку' : 'ки'} назад`);
        }
      }
    }

    const magnet = boardTraps.find((trap) => {
      if (trap.effectId !== 'one-way-magnet') return false;
      if (trap.cellKey.startsWith('board:')) {
        if (current.routePosition) return false;
        const magnetPosition = Number(trap.cellKey.slice('board:'.length));
        return current.position > magnetPosition && current.position - magnetPosition <= 2;
      }
      if (!current.routePosition || !trap.cellKey.startsWith('route:') || current.branchKind !== 'long') return false;
      const branch = branchConfigs.find((item) => item.entry === current.branchId && item.long.includes(current.routePosition!));
      if (!branch || !branch.long.includes(trap.cellKey.slice('route:'.length))) return false;
      const currentIndex = branch.long.indexOf(current.routePosition);
      const magnetIndex = branch.long.indexOf(trap.cellKey.slice('route:'.length));
      return currentIndex > magnetIndex && currentIndex - magnetIndex <= 2;
    });
    if (magnet) {
      if (magnet.cellKey.startsWith('board:')) {
        current = { ...current, position: Number(magnet.cellKey.slice('board:'.length)), branchId: undefined, branchKind: undefined, routePosition: undefined, penaltyRouteId: undefined };
      } else {
        current = { ...current, routePosition: magnet.cellKey.slice('route:'.length) };
      }
      await moveStep(current);
      appendGameHistory(setHistory, `${movingPlayer.name} попал под магнит игрока ${players.find((player) => player.id === magnet.ownerPlayerId)?.name || 'неизвестного игрока'} и притянулся на ${magnet.cellKey}`);
      consumedTrapId = magnet.id;
    }

    appendGameHistory(
      setHistory,
      `${movingPlayer.name} ${direction === 'backward' ? 'вернулся назад на' : 'переместился на'} ${stepsMoved} шаг(ов), остановился на ${
        current.routePosition
          ? getRouteCellLabel(current.routePosition)
          : `клетке ${current.position}`
      }`,
    );

    const finalCell = current.routePosition
      ? routeCells.find((cell) => cell.id === current.routePosition)
      : boardCells.find((cell) => cell.id === current.position);
    const landedPlayer = { ...movingPlayer, ...current };
    const trapTheme = await onMoveLanded(landedPlayer, consumedTrapId);

    const ruleKey = current.routePosition || String(current.position);
    const cellRule = cellRules[ruleKey];
    const landedTheme = trapTheme || cellRule?.theme || finalCell?.theme;
    const activeThemeTrap = boardTraps.find((trap) => trap.cellKey === (current.routePosition ? `route:${current.routePosition}` : `board:${current.position}`)
      && ['author-recommendation', 'old-tape', 'manipulator'].includes(trap.effectId));
    const selectedThemeRule = activeThemeTrap?.effectId === 'manipulator'
      ? Object.values(cellRules).find((rule) => rule.theme === activeThemeTrap.themeOverride)
      : undefined;
    const landedContentType = activeThemeTrap?.effectId === 'manipulator'
      ? selectedThemeRule?.contentType || cellRule?.contentType || 'movie'
      : activeThemeTrap
        ? 'movie'
        : cellRule?.contentType || 'movie';
    const luckWheel = landedContentType !== 'youtube' && (
      (current.position >= 30 && current.position <= 55) ||
      (current.position >= 80 && current.position <= 100)
    );

    if (landedTheme) {
      await new Promise<void>((resolve) =>
        window.setTimeout(resolve, 1000)
      );

      onThemeCellLanded({
        player: landedPlayer,
        theme: landedTheme,
        contentType: landedContentType,
        isPenalty: Boolean(current.penaltyRouteId && current.routePosition),
        isFinalZone: !current.routePosition && current.position >= 81 && current.position <= 100,
        luckWheel,
        cellLabel: current.routePosition
          ? getRouteCellLabel(current.routePosition)
          : String(current.position),
        excludedMovieIds: options.excludedMovieIds,
      });
    }

    setIsMoving(false);
    setDiceReady(false);
    setDiceValues([]);
  };


  const chooseBranchRoute = (
    playerId: number,
    branchId: number,
    kind: BranchKind,
    title: string,
  ) => {
    const player = players.find((item) => item.id === playerId);
    if (!player) return;

    setPlayers((current) =>
      current.map((item) =>
        item.id === player.id
          ? { ...item, branchId, branchKind: kind, routePosition: undefined }
          : item,
      ),
    );
    appendGameHistory(
      setHistory,
      `${player.name} выбрал ${title.toLowerCase()} на развилке ${branchId}`,
    );
    setBranchChoice(null);
  };

  return {
    isMoving,
    specialSlide,
    specialSlideType,
    slideFrom,
    slideProgress,
    startPlayerMove,
    chooseBranchRoute,
  };
}
