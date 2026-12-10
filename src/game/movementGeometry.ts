import { boardCells, routeCells, type MovementAnimationType } from './model.ts';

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
  boardHeight: number,
) {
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
  boardHeight = typeof window === 'undefined' ? 1000 : Math.max(window.innerHeight, 1),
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
      ? getVerticalArcMovementPosition(end, start, 1 - progress, boardHeight)
      : getVerticalArcMovementPosition(start, end, progress, boardHeight);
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

