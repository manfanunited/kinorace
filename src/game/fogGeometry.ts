import { getSpecialMovementPosition } from './movementGeometry.ts';
import { boardCells, routeCells } from './model.ts';
import type { FogPath } from './online.ts';

export type FogPoint = { left: number; top: number };
export const fogRadius = 170;
export const fogFeather = 7;
export const fogCoreRadius = fogRadius - fogFeather * 3;
const boardAspect = 3400 / 1400;

export const fogCells = new Map<string, FogPoint>([
  ...boardCells.map((cell): [string, FogPoint] => [`board:${cell.id}`, cell]),
  ...routeCells.map((cell): [string, FogPoint] => [`route:${cell.id}`, cell]),
]);

export function fogBoardHeight(height: number) {
  return Math.min(4320, Math.max(240, height));
}

export function fogTrace({ from, to, animation }: FogPath, height: number): FogPoint[][] {
  const start = fogCells.get(from);
  const end = fogCells.get(to);
  if (!start || !end) return [];
  if (from === to) return [[start]];
  if (animation === 'teleport') return [[start], [end]];
  if (animation && from.startsWith('board:') && to.startsWith('board:')) {
    const source = Number(from.slice(6));
    const target = Number(to.slice(6));
    const points = Array.from({ length: 49 }, (_, index) =>
      getSpecialMovementPosition(index / 48, animation, source, target, height),
    ).filter((point): point is FogPoint => point !== null);
    if (points.length) return [[start], points, [end]];
  }
  return [[start, end]];
}

function distanceSquared(point: FogPoint, from: FogPoint, to: FogPoint) {
  const dx = (to.left - from.left) * boardAspect;
  const dy = to.top - from.top;
  const px = (point.left - from.left) * boardAspect;
  const py = point.top - from.top;
  const lengthSquared = dx * dx + dy * dy;
  const fraction = lengthSquared ? Math.min(1, Math.max(0, (px * dx + py * dy) / lengthSquared)) : 0;
  return (px - fraction * dx) ** 2 + (py - fraction * dy) ** 2;
}

export function fogVisibleCells(paths: readonly FogPath[], occupied: readonly string[], height: number) {
  const boardHeight = fogBoardHeight(height);
  const dots = ['board:0', ...occupied].map((key) => fogCells.get(key)).filter((point): point is FogPoint => Boolean(point));
  const traces = [...paths.flatMap((path) => fogTrace(path, boardHeight)), ...dots.map((point) => [point])];
  const visible = new Set<string>();
  const limit = (fogCoreRadius * 100 / boardHeight) ** 2;
  for (const [key, point] of fogCells) {
    if (traces.some((trace) => trace.some((from, index) => distanceSquared(point, from, trace[index + 1] ?? from) <= limit))) {
      visible.add(key);
    }
  }
  return visible;
}
