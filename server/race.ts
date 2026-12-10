import type { DatabaseSync } from 'node:sqlite';
import { branchConfigs, getRouteCellLabel, penaltyConfigs } from '../src/game/model.ts';
import type { BoardPosition } from '../src/game/forwardMovement.ts';
import type { OnlineRace, RacePlace } from '../src/game/online.ts';
import { GameConflict } from './viewing.ts';

type RaceRow = {
  duration_seconds: number;
  deadline: number | null;
  ended_at: number | null;
  winner_id: number | null;
  reason: OnlineRace['reason'];
  results: string | null;
};

function progress(position: BoardPosition) {
  if (!position.routePosition) return position.position;
  const penalty = penaltyConfigs.find(({ id }) => id === position.penaltyRouteId);
  const branch = branchConfigs.find(({ entry }) => entry === position.branchId);
  const route = penalty?.route ?? (position.branchKind === 'short' ? branch?.short : branch?.long);
  const index = route?.indexOf(position.routePosition) ?? -1;
  const exit = penalty?.exit ?? branch?.checkpoint;
  return route && index >= 0 && exit !== undefined
    ? position.position + (exit - position.position) * (index + 1) / (route.length + 1)
    : position.position;
}

export function createRaceStore(db: DatabaseSync) {
  const row = () => db.prepare('SELECT * FROM race WHERE id = 1').get() as RaceRow;
  const remaining = () => db.prepare('SELECT player_id FROM race_last_turns ORDER BY player_id').all()
    .map(({ player_id }) => Number(player_id));

  function standings(winnerId: number | null): RacePlace[] {
    const players = db.prepare(`
      SELECT p.id, p.name, p.position, p.route_state,
        COUNT(e.watched_movie) AS total,
        SUM(CASE WHEN json_extract(e.watched_movie, '$.skipped') = 1 THEN 1 ELSE 0 END) AS skipped
      FROM players p LEFT JOIN player_events e ON e.player_id = p.id AND e.watched_movie IS NOT NULL
      WHERE p.name IS NOT NULL GROUP BY p.id
    `).all() as { id: number; name: string; position: number; route_state: string; total: number; skipped: number }[];
    return players.map(({ id, name, position, route_state, total, skipped }) => {
      const location = { ...JSON.parse(route_state), position } as BoardPosition;
      const watched = total - skipped;
      return {
        id, name, watched, skipped, distance: progress(location),
        cell: location.routePosition ? getRouteCellLabel(location.routePosition) : String(position),
        points: (watched * position - skipped * 100) / 100,
      };
    }).sort((a, b) => Number(b.id === winnerId) - Number(a.id === winnerId)
      || b.distance - a.distance || b.points - a.points || a.id - b.id)
      .map(({ distance: _distance, ...place }) => place);
  }

  function finish() {
    db.prepare('UPDATE race SET results = ? WHERE id = 1').run(JSON.stringify(standings(row().winner_id)));
    db.exec('DELETE FROM race_last_turns');
  }

  function selectWinner(id: number, reason: 'finish' | 'time') {
    db.prepare('UPDATE race SET winner_id = ?, reason = ?, ended_at = ? WHERE id = 1').run(id, reason, Date.now());
    db.prepare('INSERT INTO race_last_turns (player_id) SELECT id FROM players WHERE name IS NOT NULL AND id != ?').run(id);
    if (!remaining().length) finish();
  }

  function sync(now = Date.now()) {
    const state = row();
    if (state.results || state.winner_id !== null || state.deadline === null || state.deadline > now) return;
    const leader = standings(null)[0];
    if (leader) selectWinner(leader.id, 'time');
    else finish();
  }

  function read(now = Date.now()): OnlineRace {
    const state = row();
    return {
      phase: state.results ? 'finished' : state.winner_id !== null ? 'last-turns' : state.deadline === null ? 'waiting' : 'running',
      durationSeconds: state.duration_seconds, deadline: state.deadline, serverTime: now, endedAt: state.ended_at,
      winnerId: state.winner_id, reason: state.reason, remaining: remaining(),
      results: state.results ? JSON.parse(state.results) : state.winner_id === null ? [] : standings(state.winner_id),
    };
  }

  function manage(action: 'save' | 'start' | 'finish', duration?: number) {
    sync();
    const state = read();
    if (action === 'finish') {
      if (state.phase !== 'last-turns') throw new GameConflict('Этап последних ходов ещё не открыт.');
      finish();
    } else {
      if (state.phase !== 'waiting' && (action !== 'save' || state.phase !== 'running')) {
        throw new GameConflict('Сейчас изменить таймер нельзя.');
      }
      if (duration === undefined || !Number.isSafeInteger(duration) || duration < 1 || duration > 366 * 86400) {
        throw new GameConflict('Укажи длительность от 1 секунды до 366 дней.');
      }
      const deadline = action === 'start' || state.phase === 'running' ? Date.now() + duration * 1000 : null;
      db.prepare('UPDATE race SET duration_seconds = ?, deadline = ? WHERE id = 1').run(duration, deadline);
    }
    return read();
  }

  function requireAction(id: number) {
    const state = read();
    if (state.phase === 'waiting') throw new GameConflict('Администратор ещё не запустил гонку.');
    if (state.phase === 'finished' || (state.phase === 'last-turns' && !state.remaining.includes(id))) {
      throw new GameConflict('Твои ходы в этой гонке закончились.');
    }
  }

  function completeLastTurn(id: number) {
    const result = db.prepare('DELETE FROM race_last_turns WHERE player_id = ?').run(id);
    if (result.changes && !remaining().length) finish();
  }

  function recordLastMove(id: number, rollId: string) {
    db.prepare('UPDATE race_last_turns SET roll_id = ? WHERE player_id = ?').run(rollId, id);
  }

  function isLastMove(id: number, rollId: string) {
    return db.prepare('SELECT 1 FROM race_last_turns WHERE player_id = ? AND roll_id = ?').get(id, rollId) !== undefined;
  }

  function canRecoverLastTurn(id: number) {
    return db.prepare('SELECT 1 FROM race_last_turns WHERE player_id = ? AND roll_id IS NULL').get(id) !== undefined;
  }

  function reachedFinish(id: number) {
    if (read().phase === 'running') selectWinner(id, 'finish');
  }

  return { read, sync, manage, requireAction, reachedFinish, completeLastTurn, recordLastMove, isLastMove, canRecoverLastTurn };
}
