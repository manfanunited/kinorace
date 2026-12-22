import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import type { FogPath } from '../game/online';
import { fogCells, fogCoreRadius, fogFeather, fogRadius, fogTrace, type FogPoint as Point } from '../game/fogGeometry';

export function isFogClear(canvas: HTMLCanvasElement | null, point: Point) {
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx || !canvas.width || !canvas.height) return false;
  const x = Math.min(canvas.width - 1, Math.max(0, Math.round(point.left * canvas.width / 100)));
  const y = Math.min(canvas.height - 1, Math.max(0, Math.round(point.top * canvas.height / 100)));
  return ctx.getImageData(x, y, 1, 1).data[3] < 128;
}

function reveal(ctx: CanvasRenderingContext2D, points: Point[]) {
  const [first, ...rest] = points;
  if (!first) return;
  ctx.beginPath();
  if (rest.length) {
    ctx.lineWidth = fogCoreRadius * 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.moveTo(first.left, first.top);
    for (const point of rest) ctx.lineTo(point.left, point.top);
    ctx.stroke();
  } else {
    ctx.arc(first.left, first.top, fogCoreRadius, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function BoardFog({ canvasRef, paths, playerCells, movingPlayerId, teleporting, finished }: {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  paths: readonly FogPath[];
  playerCells: string[];
  movingPlayerId: number | null;
  teleporting: boolean;
  finished: boolean;
}) {
  const pathKey = useMemo(() => JSON.stringify(paths), [paths]);
  const playerKey = playerCells.join(',');
  const data = useRef({ paths, playerCells, pathKey, playerKey });
  const painted = useRef({ pathKey: '', playerKey: '' });
  const redraw = useRef<() => void>(() => {});
  const revealLive = useRef<(points: Point[]) => void>(() => {});

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const mask = document.createElement('canvas');
    const maskCtx = mask.getContext('2d');
    const background = document.createElement('canvas');
    const backgroundCtx = background.getContext('2d');
    if (!canvas || !ctx || !maskCtx || !backgroundCtx) return;
    const image = new Image();
    let scale = 1;
    let backgroundReady = false;
    const composite = (left = 0, top = 0, right = canvas.width, bottom = canvas.height) => {
      left = Math.max(0, left);
      top = Math.max(0, top);
      right = Math.min(canvas.width, right);
      bottom = Math.min(canvas.height, bottom);
      if (right <= left || bottom <= top) return;
      const width = right - left;
      const height = bottom - top;
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, width, height);
      ctx.clip();
      ctx.clearRect(left, top, width, height);
      ctx.drawImage(background, left, top, width, height, left, top, width, height);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.filter = `blur(${fogFeather * scale}px)`;
      const pad = Math.ceil(3 * fogFeather * scale);
      const maskLeft = Math.max(0, left - pad);
      const maskTop = Math.max(0, top - pad);
      const maskWidth = Math.min(canvas.width, right + pad) - maskLeft;
      const maskHeight = Math.min(canvas.height, bottom + pad) - maskTop;
      ctx.drawImage(mask, maskLeft, maskTop, maskWidth, maskHeight, maskLeft, maskTop, maskWidth, maskHeight);
      ctx.restore();
    };
    const draw = () => {
      const { clientWidth: width, clientHeight: height } = canvas;
      if (!width || !height) return;
      scale = Math.min(window.devicePixelRatio || 1, 1.5);
      const pixelWidth = Math.round(width * scale);
      const pixelHeight = Math.round(height * scale);
      const resized = background.width !== pixelWidth || background.height !== pixelHeight;
      if (resized || !backgroundReady) {
        canvas.width = mask.width = background.width = pixelWidth;
        canvas.height = mask.height = background.height = pixelHeight;
        if (image.naturalWidth) backgroundCtx.drawImage(image, 0, 0, pixelWidth, pixelHeight);
        else {
          backgroundCtx.fillStyle = '#17171d';
          backgroundCtx.fillRect(0, 0, pixelWidth, pixelHeight);
        }
        backgroundReady = true;
      }
      maskCtx.resetTransform();
      maskCtx.clearRect(0, 0, pixelWidth, pixelHeight);
      maskCtx.setTransform(scale, 0, 0, scale, 0, 0);
      const pixels = (point: Point) => ({ left: point.left * width / 100, top: point.top * height / 100 });
      for (const path of data.current.paths) {
        for (const stroke of fogTrace(path, height)) reveal(maskCtx, stroke.map(pixels));
      }
      for (const key of ['board:0', ...data.current.playerCells]) {
        const point = fogCells.get(key);
        if (point) reveal(maskCtx, [pixels(point)]);
      }
      composite();
      painted.current = { pathKey: data.current.pathKey, playerKey: data.current.playerKey };
    };
    revealLive.current = (points) => {
      reveal(maskCtx, points);
      const left = Math.floor((Math.min(...points.map((point) => point.left)) - fogRadius) * scale);
      const top = Math.floor((Math.min(...points.map((point) => point.top)) - fogRadius) * scale);
      const right = Math.ceil((Math.max(...points.map((point) => point.left)) + fogRadius) * scale);
      const bottom = Math.ceil((Math.max(...points.map((point) => point.top)) + fogRadius) * scale);
      composite(left, top, right, bottom);
    };
    const observer = new ResizeObserver(draw);
    redraw.current = draw;
    image.onload = () => {
      backgroundReady = false;
      draw();
    };
    image.src = '/tuman.png';
    observer.observe(canvas);
    draw();
    return () => {
      observer.disconnect();
      image.onload = null;
      redraw.current = () => {};
      revealLive.current = () => {};
    };
  }, [canvasRef]);

  useLayoutEffect(() => {
    data.current = { paths, playerCells, pathKey, playerKey };
    if (painted.current.pathKey !== pathKey || (movingPlayerId === null && painted.current.playerKey !== playerKey)) {
      redraw.current();
    }
  }, [pathKey, paths, playerKey, playerCells, movingPlayerId]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const marker = canvas?.parentElement?.querySelector(`[data-board-token="${movingPlayerId}"]`);
    if (!canvas || !marker || finished) return;
    let frame: number;
    let previous: Point | null = null;
    const tick = () => {
      const board = canvas.getBoundingClientRect();
      const pin = marker.getBoundingClientRect();
      const point = { left: pin.left + pin.width / 2 - board.left, top: pin.bottom - board.top };
      if (!previous || point.left !== previous.left || point.top !== previous.top) {
        revealLive.current(previous && !teleporting ? [previous, point] : [point]);
        previous = point;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [canvasRef, finished, movingPlayerId, teleporting]);

  return <canvas ref={canvasRef} className={`board-fog${finished ? ' board-fog--finished' : ''}`} aria-hidden="true" />;
}
