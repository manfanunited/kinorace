import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { boardThemeOptions, type CellContentType } from '../src/game/cellRules.ts';
import { conflictsWithBoardTrap, isThemeTrap, themeTrapIds, themeTrapPresets, type BoardTrap, type BoardTrapKind } from '../src/game/effectState.ts';
import type { BoardPosition } from '../src/game/forwardMovement.ts';
import { boardCellKey, isTransitionTrapCell, isTrapBoardCell, trapTrackDistances, trapTracks } from '../src/game/boardTrapTargets.ts';
import { GameConflict } from './viewing.ts';

type TrapRow = {
  id: string;
  owner_id: number;
  cell_key: string;
  effect_id: BoardTrapKind;
  theme: string | null;
  content_type: CellContentType | null;
  placed_at: string;
};

export type TrappedTheme = { theme: string; contentType: CellContentType; trapTitle: string };

const [mainTrack, ...easyTracks] = trapTracks;

export function createBoardTrapStore(db: DatabaseSync) {
  const themes = boardThemeOptions();

  function list(): BoardTrap[] {
    return (db.prepare('SELECT * FROM board_traps ORDER BY rowid').all() as TrapRow[])
      .map((row) => ({
        id: row.id, effectId: row.effect_id, cellKey: row.cell_key, ownerPlayerId: row.owner_id,
        themeOverride: row.theme ?? undefined, placedAt: row.placed_at,
      }));
  }

  function place(ownerId: number, effectId: BoardTrapKind, cellKeys: string[], selectedTheme?: string) {
    if (effectId === 'sticky-slime'
      ? cellKeys.length !== 2 || !trapTrackDistances(cellKeys[0], cellKeys[1]).some((distance) => Math.abs(distance) === 1)
      : cellKeys.length !== 1) {
      throw new GameConflict(effectId === 'sticky-slime' ? 'Выбери две соседние клетки.' : 'Выбери одну клетку.');
    }
    const occupied = new Set(db.prepare('SELECT position, route_state FROM players WHERE name IS NOT NULL').all()
      .map(({ position, route_state }) => boardCellKey({ ...JSON.parse(String(route_state)), position })));
    const checkExisting = db.prepare('SELECT effect_id FROM board_traps WHERE cell_key = ?');
    for (const cellKey of cellKeys) {
      if (!isTrapBoardCell(cellKey)) throw new GameConflict('На этой клетке нельзя установить ловушку.');
      if (isThemeTrap(effectId) && isTransitionTrapCell(cellKey)) {
        throw new GameConflict('Ловушки, которые меняют тему, нельзя ставить на клетку-переход.');
      }
      if (effectId !== 'one-way-magnet' && occupied.has(cellKey)) throw new GameConflict('Эта клетка занята игроком.');
      if (checkExisting.all(cellKey).some(({ effect_id }) => conflictsWithBoardTrap(effectId, String(effect_id)))) {
        throw new GameConflict(isThemeTrap(effectId)
          ? 'На этой клетке уже есть ловушка, меняющая тему.'
          : 'На клетке уже есть такая ловушка.');
      }
    }

    if (effectId === 'one-way-magnet') {
      const [cellKey] = cellKeys;
      if (cellKey.startsWith('board:') && Number(cellKey.slice(6)) >= 95) {
        throw new GameConflict('Магнит нельзя установить на клетках 95–100.');
      }
      const tooClose = db.prepare("SELECT cell_key FROM board_traps WHERE effect_id = 'one-way-magnet'").all()
        .some(({ cell_key }) => trapTrackDistances(cellKey, String(cell_key)).some((distance) => Math.abs(distance) < 4));
      if (tooClose) throw new GameConflict('До другого магнита должно быть не меньше четырёх клеток.');
    }

    const theme = effectId === 'manipulator' ? selectedTheme
      : isThemeTrap(effectId) ? themeTrapPresets[effectId] : undefined;
    const contentType = effectId === 'manipulator' ? theme && themes.get(theme) : theme ? 'movie' : undefined;
    if (isThemeTrap(effectId) && (!theme || !contentType)) throw new GameConflict('Выбери существующую тему.');
    const insert = db.prepare(`
      INSERT INTO board_traps (id, owner_id, cell_key, effect_id, theme, content_type, placed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const now = new Date().toISOString();
    for (const cellKey of cellKeys) insert.run(randomUUID(), ownerId, cellKey, effectId, theme ?? null, contentType ?? null, now);
    return theme;
  }

  function take(position: BoardPosition, effectIds: readonly BoardTrapKind[]) {
    const placeholders = effectIds.map(() => '?').join(', ');
    const trap = db.prepare(`SELECT * FROM board_traps WHERE cell_key = ? AND effect_id IN (${placeholders}) ORDER BY rowid LIMIT 1`)
      .get(boardCellKey(position), ...effectIds) as TrapRow | undefined;
    if (trap) db.prepare('DELETE FROM board_traps WHERE id = ?').run(trap.id);
    return trap;
  }

  function takeMagnet(position: BoardPosition) {
    const key = boardCellKey(position);
    const track = position.routePosition ? easyTracks.find((cells) => cells.includes(key)) : mainTrack;
    if (!track) return;
    const index = track.indexOf(key);
    const magnets = db.prepare("SELECT * FROM board_traps WHERE effect_id = 'one-way-magnet' ORDER BY rowid").all() as TrapRow[];
    const magnet = magnets.find(({ cell_key }) =>
      cell_key.startsWith(key.slice(0, key.indexOf(':') + 1)) && [track[index - 1], track[index - 2]].includes(cell_key));
    if (magnet) db.prepare('DELETE FROM board_traps WHERE id = ?').run(magnet.id);
    return magnet && { ...magnet, distance: index - track.indexOf(magnet.cell_key) };
  }

  function takeAll(position: BoardPosition) {
    const key = boardCellKey(position);
    const traps = db.prepare('SELECT * FROM board_traps WHERE cell_key = ? ORDER BY rowid').all(key) as TrapRow[];
    if (traps.length) db.prepare('DELETE FROM board_traps WHERE cell_key = ?').run(key);
    return traps;
  }

  return { list, place, takeAll, takeSlime: (position: BoardPosition) => take(position, ['sticky-slime']),
    takeTheme: (position: BoardPosition) => take(position, themeTrapIds), takeMagnet };
}
