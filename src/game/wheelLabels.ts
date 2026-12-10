import type { CSSProperties } from 'react';

export function wheelLabelStyle(center: number, angle: number): CSSProperties {
  const halfAngle = Math.min(30, Math.max(0, angle / 2 - 0.6));
  const height = 0.44 * Math.tan(halfAngle * Math.PI / 180);
  return {
    '--wheel-label-height': `calc(var(--wheel-size) * ${height})`,
    '--wheel-label-lines': angle < 14 ? 1 : 2,
    transform: `translate(-50%, -50%) rotate(${center}deg) translateY(calc(var(--wheel-size) * -0.34)) rotate(90deg)`,
  } as CSSProperties;
}
