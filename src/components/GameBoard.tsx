import { useLayoutEffect, useRef, useState } from 'react';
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
import type { BoardTrap } from '../game/effectState';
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
  instructions: { icon: string; name: string }[];
  bonuses: { icon: string; name: string }[];
  players: Player[];
};

type GameBoardProps = {
  players: Player[];
  boardTraps: BoardTrap[];
  trapPlacementActive: boolean;
  selectedTrapCells: string[];
  active: number;
  isMoving: boolean;
  specialSlide: boolean;
  specialSlideType: SpecialMovementType | null;
  slideFrom: number | null;
  slideProgress: number;
  isDragging: boolean;
  onPlayerSelect: (player: Player) => void;
  onTrapCellSelect: (cellKey: string) => void;
  onMouseDown: (event: MouseEvent<HTMLDivElement>) => void;
  onMouseMove: (event: MouseEvent<HTMLDivElement>) => void;
  onMouseUp: () => void;
};

const themeTypes = boardThemeOptions();

export function GameBoard({
  players,
  boardTraps,
  trapPlacementActive,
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
  const draggingRef = useRef(isDragging);
  const followingPlayerRef = useRef<number | null>(null);
  const activePlayer = players.find(({ id }) => id === active);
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

  const getTrapTooltipBonuses = (cellKey: string): BoardTooltip['bonuses'] => boardTraps
    .filter((trap) => trap.cellKey === cellKey)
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
    const trap = boardTraps.find((item) => item.cellKey === cellKey && item.themeOverride);
    if (trap?.themeOverride) {
      const contentType = trap.effectId === 'manipulator' ? themeTypes.get(trap.themeOverride) : 'movie';
      return { theme: trap.themeOverride, contentType };
    }
    return { theme: cellRules[rulesKey]?.theme ?? fallback, contentType: cellRules[rulesKey]?.contentType };
  }

  const showCellTooltip = (cell: BoardCell) => {
    const cellKey = `board:${cell.id}`;
    const { theme, contentType } = getCellTheme(cellKey, String(cell.id), cell.theme);
    const instructions: BoardTooltip['instructions'] = [];
    const bonuses = getTooltipBonuses(cellKey, cell.id, cell.transition ? undefined : theme, contentType);
    if (cell.special) bonuses.unshift({ icon: '⭐', name: cell.special });
    if (cell.transition) {
      instructions.push({ icon: '🔀', name: `Переход на клетку ${cell.transition}` });
    }

    setHoverTooltip({
      left: cell.left,
      top: cell.top,
      number: cell.id === 0 ? 'S' : String(cell.id),
      theme: theme || cell.name || 'Обычная клетка',
      instructions,
      bonuses,
      players: players.filter((player) => player.position === cell.id),
    });
  };

  const showRouteTooltip = (cell: RouteCell) => {
    const cellKey = `route:${cell.id}`;
    const { theme, contentType } = getCellTheme(cellKey, cell.id, cell.theme);
    const entry = branchConfigs.find(({ long, short }) => long.includes(cell.id) || short.includes(cell.id))?.entry ??
      penaltyConfigs.find(({ route }) => route.includes(cell.id))?.entry;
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
      instructions: cell.exitRule ? [{ icon: '🚪', name: cell.exitRule }] : [],
      bonuses: getTooltipBonuses(cellKey, entry ?? 0, theme, contentType),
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
        <BoardUnderBackground />
        <div className="board-background" />
        <BoardArrows />
        <BoardRides />
        <BoardClickVideos />

        <div className="board-cells">
          {boardCells.map((cell) => (
            <div
              key={cell.id}
              className={`board-cell-marker ${trapPlacementActive ? 'board-cell-marker--targetable' : ''} ${selectedTrapCells.includes(`board:${cell.id}`) ? 'board-cell-marker--selected' : ''}`}
              style={{ left: `${cell.left}%`, top: `${cell.top}%` }}
              onClick={() => trapPlacementActive && onTrapCellSelect(`board:${cell.id}`)}
              onMouseEnter={() => showCellTooltip(cell)}
              onMouseLeave={clearTooltip}
              onFocus={() => showCellTooltip(cell)}
              onBlur={clearTooltip}
            >
              <span className="board-cell-number">{cell.id === 0 ? 'S' : cell.id}</span>
              {boardTraps.filter((trap) => trap.cellKey === `board:${cell.id}`).map((trap) => <span
                key={trap.id}
                className={`board-trap-marker board-trap-marker--${trap.effectId}`}
                title={trap.themeOverride || trap.effectId}
              >{trap.effectId === 'sticky-slime' ? <>{/* <span>🟢</span> — прежний маркер липкой жижи */}<img src="/assets/sticky-slime.png" alt="" /></> : trap.effectId === 'one-way-magnet' ? '🧲' : trap.effectId === 'author-recommendation' ? '🔴' : trap.effectId === 'old-tape' ? '⚫' : '🔥'}</span>)}
            </div>
          ))}
        </div>

        <div className="board-route-cells">
          {routeCells.map((cell) => (
            <div
              key={cell.id}
              className={`board-cell-marker board-route-marker board-route-${cell.route} ${trapPlacementActive && cell.route === 'long' ? 'board-cell-marker--targetable' : ''} ${selectedTrapCells.includes(`route:${cell.id}`) ? 'board-cell-marker--selected' : ''}`}
              style={{ left: `${cell.left}%`, top: `${cell.top}%` }}
              onClick={() => trapPlacementActive && cell.route === 'long' && onTrapCellSelect(`route:${cell.id}`)}
              onMouseEnter={() => showRouteTooltip(cell)}
              onMouseLeave={clearTooltip}
            >
              {boardTraps.filter((trap) => trap.cellKey === `route:${cell.id}`).map((trap) => <span
                key={trap.id}
                className={`board-trap-marker board-trap-marker--${trap.effectId}`}
                title={trap.themeOverride || trap.effectId}
              >{trap.effectId === 'sticky-slime' ? <>{/* <span>🟢</span> — прежний маркер липкой жижи */}<img src="/assets/sticky-slime.png" alt="" /></> : trap.effectId === 'one-way-magnet' ? '🧲' : trap.effectId === 'author-recommendation' ? '🔴' : trap.effectId === 'old-tape' ? '⚫' : '🔥'}</span>)}
            </div>
          ))}
        </div>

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
            const normalLeft =
              cell.left +
              (playersOnCell.length === 1
                ? 0
                : ((stackIndex % 3) - 1) * 1.25);
            const normalTop =
              cell.top +
              (playersOnCell.length === 1
                ? 0
                : (Math.floor(stackIndex / 3) - 0.5) * 1.6);

            return (
              <button
                key={player.id}
                className={`token ${
                  active === player.id ? 'token-active' : ''
                } ${
                  isMoving && active === player.id && !isThisPlayerSliding
                    ? 'token-moving'
                    : ''
                } ${isThisPlayerSliding ? 'token-slide' : ''}`}
                style={{
                  left: `${slidePosition ? slidePosition.left : normalLeft}%`,
                  top: `${slidePosition ? slidePosition.top : normalTop}%`,
                  '--token-color': player.color,
                  transform: slideStyle
                    ? `translate(-50%, -100%) scale(${slideStyle.scale})`
                    : undefined,
                  opacity: slideStyle?.opacity,
                  transition: slidePosition
                    ? 'none'
                    : 'left .38s cubic-bezier(.2,.8,.2,1), top .38s cubic-bezier(.2,.8,.2,1)',
                  animation: isThisPlayerSliding ? 'none' : undefined,
                  pointerEvents: isThisPlayerSliding ? 'none' : 'auto',
                  zIndex: isThisPlayerSliding
                    ? 1500
                    : active === player.id
                      ? 20
                      : 10 + index,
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
              <div className="board-cell-tooltip__theme">
                {hoverTooltip.theme}
              </div>
              {hoverTooltip.instructions.map(({ icon, name }) => (
                <div className="board-cell-tooltip__bonus" key={name}>
                  <span>{icon}</span>
                  <span>{name}</span>
                </div>
              ))}
              <hr className="board-cell-tooltip__divider" />
              <div className="board-cell-tooltip__bonuses">
                {hoverTooltip.bonuses.length ? (
                  hoverTooltip.bonuses.map((bonus, index) => (
                    <div
                      className="board-cell-tooltip__bonus"
                      key={`${bonus.name}-${index}`}
                    >
                      <span>{bonus.icon}</span>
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
