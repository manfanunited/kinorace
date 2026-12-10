import type { MovementAnimationType } from './model';

export function getMovementDuration(type: MovementAnimationType, from: number, to: number) {
  if (type === 'spiral') return Math.min(from, to) === 15 && Math.max(from, to) === 16 ? 1050 : 6150;
  return type === 'teleport' ? 1200 : 1500;
}

export function animateSpecialMovement(
  duration: number,
  onProgress: (progress: number) => void,
  isActive = () => true,
) {
  return new Promise<void>((resolve) => {
    const startedAt = performance.now();
    function frame(now: number) {
      if (!isActive()) {
        resolve();
        return;
      }
      const progress = Math.min((now - startedAt) / duration, 1);
      onProgress(progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2);
      if (progress === 1) resolve();
      else window.requestAnimationFrame(frame);
    }
    window.requestAnimationFrame(frame);
  });
}
