import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, MouseEvent } from 'react';
import {
  boardCells,
  branchConfigs,
  penaltyConfigs,
  routeCells,
  type BoardCell,
  type Player,
  type RouteCell,
} from '../game/model';
import { boardThemeOptions, cellRules, type CellContentType } from '../game/cellRules';
import type { BoardTrap, BoardTrapKind } from '../game/effectState';
import type { FogPath } from '../game/online';
import { BoardFog, isFogClear } from './BoardFog';
import { fogCells, fogVisibleCells } from '../game/fogGeometry';
import { isAvailableTrapCell } from '../game/boardTrapTargets';
import { gameBonuses } from '../game/bonuses';
import { isLuckWheelCell } from '../game/filmRoulette';
import { getSpecialThemeFlow } from '../game/specialThemes';
import {
  getSpecialMovementPosition,
  getSpecialMovementStyle,
  type SpecialMovementType,
} from '../game/usePlayerMovement';
import {
  BoardArrows,
  BoardClickVideos,
  BoardRides,
  BoardUnderBackground,
} from './BoardDecorations';

export type BoardTooltip = {
  left: number;
  top: number;
  number: string;
  theme?: string;
  bonuses: { icon: string; name: string }[];
  players: Player[];
};

type GameBoardProps = {
  players: Player[];
  fogPaths?: readonly FogPath[];
  fogFinished?: boolean;
  fogTrapAheadCells?: readonly string[];
  boardTraps: BoardTrap[];
  trapPlacementActive: boolean;
  placementTrap?: BoardTrapKind;
  selectedTrapCells: string[];
  active: number;
  isMoving: boolean;
  specialSlide: boolean;
  specialSlideType: SpecialMovementType | null;
  slideFrom: number | null;
  slideProgress: number;
  isDragging: boolean;
  onPlayerSelect: (player: Player) => void;
  onTrapCellSelect: (cellKey: string, hidden?: boolean, boardHeight?: number) => void;
  onMouseDown: (event: MouseEvent<HTMLDivElement>) => void;
  onMouseMove: (event: MouseEvent<HTMLDivElement>) => void;
  onMouseUp: () => void;
};

const themeTypes = boardThemeOptions();
const mainCells = boardCells.filter(({ id }) => id !== 101);
const boardDecorations = <>
  <BoardUnderBackground />
  <div className="board-background" />
  <BoardArrows />
  <BoardRides />
  <BoardClickVideos />
</>;

function TrapMarker({ trap }: { trap: BoardTrap }) {
  return (
    <span className={`board-trap-marker board-trap-marker--${trap.effectId}`} aria-hidden="true">
      {trap.effectId === 'sticky-slime'
        ? <>{/* <span>🟢</span> — прежний маркер липкой жижи */}<img src="/assets/sticky-slime.png" alt="" /></>
        : trap.effectId === 'one-way-magnet' || trap.effectId === 'manipulator'
          ? <span className="emoji-icon">{trap.effectId === 'one-way-magnet' ? '🧲' : '🔥'}</span>
        : <span className="board-trap-marker__orb" />}
    </span>
  );
}

export function GameBoard({
  players,
  fogPaths,
  fogFinished = false,
  fogTrapAheadCells,
  boardTraps,
  trapPlacementActive,
  placementTrap,
  selectedTrapCells,
  active,
  isMoving,
  specialSlide,
  specialSlideType,
  slideFrom,
  slideProgress,
  isDragging,
  onPlayerSelect,
  onTrapCellSelect,
  onMouseDown,
  onMouseMove,
  onMouseUp,
}: GameBoardProps) {
  const [hoverTooltip, setHoverTooltip] = useState<BoardTooltip | null>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLElement>(null);
  const fogCanvasRef = useRef<HTMLCanvasElement>(null);
  const [boardHeight, setBoardHeight] = useState(0);
  const fogEnabled = fogPaths !== undefined;
  const draggingRef = useRef(isDragging);
  const followingPlayerRef = useRef<number | null>(null);
  const activePlayer = players.find(({ id }) => id === active);
  const trapsByCell = useMemo(() => {
    const groups = new Map<string, BoardTrap[]>();
    for (const trap of boardTraps) {
      const current = groups.get(trap.cellKey);
      if (current) current.push(trap);
      else groups.set(trap.cellKey, [trap]);
    }
    return groups;
  }, [boardTraps]);
  const occupiedCells = useMemo(() => players.map(({ position, routePosition }) =>
    routePosition ? `route:${routePosition}` : `board:${position}`), [players]);
  const visibleForTraps = useMemo(() => trapPlacementActive && fogPaths && boardHeight > 0
    ? fogVisibleCells(fogPaths, occupiedCells, boardHeight) : null,
  [trapPlacementActive, fogPaths, occupiedCells, boardHeight]);
  const occupied = useMemo(() => new Set(occupiedCells), [occupiedCells]);
  const eligible = (key: string) => !placementTrap || isAvailableTrapCell(placementTrap, key, occupied, boardTraps);
  const canTargetCell = (key: string) => trapPlacementActive &&
    (!fogPaths || Boolean(visibleForTraps?.has(key) && eligible(key)));
  const hiddenTargets = visibleForTraps && !fogFinished
    ? (fogTrapAheadCells ?? []).filter((key) => !visibleForTraps.has(key) && eligible(key)) : [];

  useEffect(() => {
    const videos = boardRef.current?.querySelectorAll<HTMLVideoElement>(
      'video.board-under-background, video.board-test-video, video.rocket__clip--shown',
    );
    if (!videos?.length) return;
    const visible = new Set<HTMLVideoElement>();
    const sync = (video: HTMLVideoElement) => {
      if (document.hidden || !visible.has(video)) video.pause();
      else if (video.paused && !video.ended) void video.play().catch(() => undefined);
    };
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const video = entry.target as HTMLVideoElement;
        if (entry.isIntersecting) visible.add(video);
        else visible.delete(video);
        sync(video);
      }
    }, { root: viewportRef.current });
    const syncVisibility = () => videos.forEach(sync);
    videos.forEach((video) => observer.observe(video));
    document.addEventListener('visibilitychange', syncVisibility);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', syncVisibility);
      videos.forEach((video) => video.pause());
    };
  }, []);

  useLayoutEffect(() => {
    if (!trapPlacementActive || !fogEnabled || !boardRef.current) return;
    const board = boardRef.current;
    const measure = () => setBoardHeight(board.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(board);
    return () => observer.disconnect();
  }, [trapPlacementActive, fogEnabled]);

  useLayoutEffect(() => {
    if (!fogPaths || fogFinished) return;
    setHoverTooltip((tooltip) => tooltip && isFogClear(fogCanvasRef.current, tooltip) ? tooltip : null);
  }, [fogPaths, fogFinished]);
  const rightSide = activePlayer && (activePlayer.position >= 45 ||
    (activePlayer.branchId ?? 0) >= 45 || (activePlayer.penaltyRouteId ?? 0) >= 3);
  const focusCell = rightSide && activePlayer
    ? (activePlayer.routePosition
      ? routeCells.find(({ id }) => id === activePlayer.routePosition)
      : boardCells.find(({ id }) => id === activePlayer.position))
    : undefined;

  useLayoutEffect(() => {
    draggingRef.current = isDragging;
  }, [isDragging]);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const board = boardRef.current;
    if (!viewport || !board || !focusCell) {
      followingPlayerRef.current = null;
      return;
    }
    function keepMarkerVisible() {
      if (!viewport || !board || !focusCell || draggingRef.current) return;
      const x = board.offsetWidth * focusCell.left / 100;
      const margin = Math.min(64, viewport.clientWidth / 4);
      const startFollowing = followingPlayerRef.current !== active;
      followingPlayerRef.current = active;
      if (startFollowing || x < viewport.scrollLeft + margin || x > viewport.scrollLeft + viewport.clientWidth - margin) {
        viewport.scrollLeft = x - viewport.clientWidth / 2;
      }
    }
    keepMarkerVisible();
    const observer = new ResizeObserver(keepMarkerVisible);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [active, focusCell]);

  const getTrapTooltipBonuses = (cellKey: string): BoardTooltip['bonuses'] => (trapsByCell.get(cellKey) ?? [])
    .map((trap) => ({
      icon: trap.effectId === 'sticky-slime' ? '🟢' : trap.effectId === 'one-way-magnet' ? '🧲' : trap.effectId === 'author-recommendation' ? '🔴' : trap.effectId === 'old-tape' ? '⚫' : '🔥',
      name: `${gameBonuses.find((bonus) => bonus.id === trap.effectId)?.title || trap.effectId}${trap.themeOverride ? `: ${trap.themeOverride}` : ''}`,
    }));

  function getTooltipBonuses(cellKey: string, position: number, theme?: string, contentType: CellContentType = 'movie') {
    const bonuses = getTrapTooltipBonuses(cellKey);
    const flow = theme && getSpecialThemeFlow(theme);
    if (theme && flow !== 'own-movie' && flow !== 'own-series' && flow !== 'first-place' &&
      isLuckWheelCell(position, contentType)) {
      bonuses.unshift({ icon: '🎡', name: 'Колесо с удачей' });
    }
    return bonuses;
  }

  function getCellTheme(cellKey: string, rulesKey: string, fallback?: string) {
    const trap = trapsByCell.get(cellKey)?.find((item) => item.themeOverride);
    if (trap?.themeOverride) {
      const contentType = trap.effectId === 'manipulator' ? themeTypes.get(trap.themeOverride) : 'movie';
      return { theme: trap.themeOverride, contentType };
    }
    return { theme: cellRules[rulesKey]?.theme ?? fallback, contentType: cellRules[rulesKey]?.contentType };
  }

  const showCellTooltip = (cell: BoardCell) => {
    if (fogPaths && !fogFinished && !isFogClear(fogCanvasRef.current, cell)) {
      setHoverTooltip(null);
      return;
    }
    const cellKey = `board:${cell.id}`;
    const { theme, contentType } = getCellTheme(cellKey, String(cell.id), cell.theme);
    const bonuses = getTooltipBonuses(cellKey, cell.id, cell.transition ? undefined : theme, contentType);
    if (cell.id === 0) bonuses.unshift({ icon: '🏁', name: cell.name ?? 'Старт' });
    if (cell.special) bonuses.unshift({ icon: '⭐', name: cell.special });
    if (cell.transition) {
      bonuses.unshift({ icon: '🔀', name: `Переход на клетку ${cell.transition}` });
    }

    setHoverTooltip({
      left: cell.left,
      top: cell.top,
      number: cell.id === 0 ? 'S' : String(cell.id),
      theme: cell.id === 0 ? undefined : theme || cell.name || 'Обычная клетка',
      bonuses,
      players: players.filter((player) => player.position === cell.id),
    });
  };

  const showRouteTooltip = (cell: RouteCell) => {
    if (fogPaths && !fogFinished && !isFogClear(fogCanvasRef.current, cell)) {
      setHoverTooltip(null);
      return;
    }
    const cellKey = `route:${cell.id}`;
    const { theme, contentType } = getCellTheme(cellKey, cell.id, cell.theme);
    const entry = branchConfigs.find(({ long, short }) => long.includes(cell.id) || short.includes(cell.id))?.entry ??
      penaltyConfigs.find(({ route }) => route.includes(cell.id))?.entry;
    const bonuses = getTooltipBonuses(cellKey, entry ?? 0, theme, contentType);
    if (cell.exitRule) bonuses.unshift({ icon: '🚪', name: cell.exitRule });
    setHoverTooltip({
      left: cell.left,
      top: cell.top,
      number: cell.id.replace(/[^0-9]/g, '') || '↗',
      theme:
        theme ||
        (cell.route === 'long'
          ? 'Длинный маршрут'
          : cell.route === 'short'
            ? 'Короткий маршрут'
            : 'Штрафной маршрут'),
      bonuses,
      players: [],
    });
  };

  const clearTooltip = () => setHoverTooltip(null);

  return (
    <div
      ref={viewportRef}
      className={`game-page ${isDragging ? 'is-dragging' : ''}`}
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
      onMouseLeave={onMouseUp}
    >
      <main ref={boardRef} className={`board ${trapPlacementActive ? 'board--trap-placement' : ''}`}>
        {boardDecorations}

        <div className="board-cells">
          {mainCells.map((cell) => (
            <div
              key={cell.id}
              className={`board-cell-marker ${canTargetCell(`board:${cell.id}`) ? 'board-cell-marker--targetable' : ''} ${selectedTrapCells.includes(`board:${cell.id}`) ? 'board-cell-marker--selected' : ''}`}
              style={{ left: `${cell.left}%`, top: `${cell.top}%` }}
              onClick={() => canTargetCell(`board:${cell.id}`) && onTrapCellSelect(`board:${cell.id}`, false, boardHeight)}
              onMouseEnter={() => showCellTooltip(cell)}
              onMouseLeave={clearTooltip}
              onFocus={() => showCellTooltip(cell)}
              onBlur={clearTooltip}
            >
              <span className="board-cell-number">{cell.id === 0 ? 'S' : cell.id}</span>
              {trapsByCell.get(`board:${cell.id}`)?.map((trap) => <TrapMarker key={trap.id} trap={trap} />)}
            </div>
          ))}
        </div>

        <div className="board-route-cells">
          {routeCells.map((cell) => (
            <div
              key={cell.id}
              className={`board-cell-marker board-route-marker board-route-${cell.route} ${canTargetCell(`route:${cell.id}`) && cell.route === 'long' ? 'board-cell-marker--targetable' : ''} ${selectedTrapCells.includes(`route:${cell.id}`) ? 'board-cell-marker--selected' : ''}`}
              style={{ left: `${cell.left}%`, top: `${cell.top}%` }}
              onClick={() => canTargetCell(`route:${cell.id}`) && cell.route === 'long' && onTrapCellSelect(`route:${cell.id}`, false, boardHeight)}
              onMouseEnter={() => showRouteTooltip(cell)}
              onMouseLeave={clearTooltip}
            >
              {trapsByCell.get(`route:${cell.id}`)?.map((trap) => <TrapMarker key={trap.id} trap={trap} />)}
            </div>
          ))}
        </div>

        {fogPaths && <BoardFog
          canvasRef={fogCanvasRef}
          paths={fogPaths}
          playerCells={occupiedCells}
          movingPlayerId={isMoving || specialSlide ? active : null}
          teleporting={specialSlideType === 'teleport'}
          finished={fogFinished}
        />}
        {hiddenTargets.length > 0 && (
          <div className="board-fog-targets">
            {hiddenTargets.map((key) => {
              const cell = fogCells.get(key)!;
              const selected = selectedTrapCells.includes(key);
              return (
                <button
                  key={key}
                  type="button"
                  className="board-fog-target"
                  style={{ left: `${cell.left}%`, top: `${cell.top}%` }}
                  aria-label="Клетка под туманом"
                  aria-pressed={selected}
                  onMouseEnter={clearTooltip}
                  onClick={() => onTrapCellSelect(key, true, boardHeight)}
                />
              );
            })}
          </div>
        )}
        <div className="board-layer">
          {players.map((player, index) => {
            const routeCell = player.routePosition
              ? routeCells.find((item) => item.id === player.routePosition)
              : undefined;
            const cell =
              routeCell ??
              boardCells.find((item) => item.id === player.position) ??
              boardCells[0];
            const playersOnCell = players.filter(
              (item) =>
                item.routePosition === player.routePosition &&
                item.position === player.position,
            );
            const stackIndex = playersOnCell.findIndex(
              (item) => item.id === player.id,
            );
            const isThisPlayerSliding =
              specialSlide && active === player.id;
            const slidePosition =
              isThisPlayerSliding && specialSlideType
                ? getSpecialMovementPosition(
                    slideProgress,
                    specialSlideType,
                    slideFrom ?? player.position,
                    player.position,
                  )
              : null;
            const slideStyle =
              isThisPlayerSliding && specialSlideType
                ? getSpecialMovementStyle(slideProgress, specialSlideType)
                : null;
            const isMovingPlayer = isMoving && active === player.id;
            const stepNumber = routeCell ? Number(routeCell.id.match(/\d+$/)?.[0]) : player.position;
            const stackOffset = isMovingPlayer ? 0 : stackIndex * 20;

            return (
              <button
                key={player.id}
                data-board-token={player.id}
                className={`token ${
                  active === player.id ? 'token-active' : ''
                } ${
                  isMovingPlayer && !isThisPlayerSliding
                    ? `token-moving${stepNumber % 2 ? ' token-moving--alternate' : ''}`
                    : ''
                } ${isThisPlayerSliding ? 'token-slide' : ''}`}
                style={{
                  left: `${slidePosition?.left ?? cell.left}%`,
                  top: slidePosition ? `${slidePosition.top}%` : `calc(${cell.top}% - ${stackOffset}px)`,
                  '--token-color': player.color,
                  '--token-layer': isMovingPlayer ? 20 : 10 - stackIndex,
                  transform: slideStyle
                    ? `translate(-50%, -100%) scale(${slideStyle.scale})`
                    : undefined,
                  opacity: slideStyle?.opacity,
                  transition: slidePosition
                    ? 'none'
                    : 'left .38s cubic-bezier(.2,.8,.2,1), top .38s cubic-bezier(.2,.8,.2,1)',
                  animation: isThisPlayerSliding ? 'none' : undefined,
                  pointerEvents: isThisPlayerSliding ? 'none' : 'auto',
                } as CSSProperties}
                title={`${player.name} — ${
                  player.routePosition || `клетка ${player.position}`
                }`}
                onClick={() => {
                  if (isMoving) return;
                  onPlayerSelect(player);
                }}
              >
                <svg
                  className="token__shape"
                  viewBox="0 0 100 130"
                  aria-hidden="true"
                >
                  <path d="M50 126 C43 113 12 75 7 53 C1 25 21 4 50 4 C79 4 99 25 93 53 C88 75 57 113 50 126 Z" />
                </svg>
                <span className="token__icon">
                  {player.icon ? (
                    <img
                      src={`/playerIcons/${player.icon.includes('.')
                        ? player.icon
                        : `${player.icon}.svg`}`}
                      alt=""
                    />
                  ) : (
                    ['★', '◆', '☾', '✦', '♛', '⚡'][index % 6]
                  )}
                </span>
              </button>
            );
          })}
        </div>

        {hoverTooltip && (
          <div className="board-cell-tooltip-layer">
            <div
              className={`board-cell-tooltip ${
                hoverTooltip.top < 22 ? 'board-cell-tooltip--below' : ''
              }`}
              style={{
                left: `${Math.min(Math.max(hoverTooltip.left, 12), 88)}%`,
                top: `${hoverTooltip.top}%`,
                transform:
                  hoverTooltip.top < 22
                    ? 'translate(-50%, 0)'
                    : 'translate(-50%, -100%)',
                marginTop: hoverTooltip.top < 22 ? 26 : -27,
              }}
            >
              <div className="board-cell-tooltip__header">
                <span className="board-cell-tooltip__number">
                  {hoverTooltip.number}
                </span>
                <div className="board-cell-tooltip__players">
                  {hoverTooltip.players.map((player, index) => (
                    <span
                      key={player.id}
                      className="board-cell-tooltip__player"
                      title={player.name}
                      style={{ background: player.color }}
                    >
                      {index + 1}
                    </span>
                  ))}
                </div>
              </div>
              {hoverTooltip.theme && <div className="board-cell-tooltip__theme">
                {hoverTooltip.theme}
              </div>}
              <hr className="board-cell-tooltip__divider" />
              <div className="board-cell-tooltip__bonuses">
                {hoverTooltip.bonuses.length ? (
                  hoverTooltip.bonuses.map((bonus, index) => (
                    <div
                      className="board-cell-tooltip__bonus"
                      key={`${bonus.name}-${index}`}
                    >
                      <span className="emoji-icon" aria-hidden="true">{bonus.icon}</span>
                      <span>{bonus.name}</span>
                    </div>
                  ))
                ) : (
                  <div className="board-cell-tooltip__empty">
                    Нет активных бонусов
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
