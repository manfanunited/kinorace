import { randomInt, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { branchToChoose, getBackwardMovement, getBackwardSteps, getForgotSomethingSteps, getForwardMovement, type BoardPosition } from '../src/game/forwardMovement.ts';
import { usesFinalZoneRules } from '../src/game/filmRoulette.ts';
import { getGmtPlus5DayKey as gameDay, isBoardTrap } from '../src/game/effectState.ts';
import { finalCellBacktrack, gameBonuses, togetherTrapId } from '../src/game/bonuses.ts';
import { boardCells, branchConfigs, getRouteCellLabel, penaltyConfigs, type WatchedMovie } from '../src/game/model.ts';
import { adminPlayerStages, dailyRollLimitMessage, type AdminPlayerSetup, type BonusAction, type OnlineGame, type OnlinePlayer, type OnlineViewing, type RollModifier, type ViewingAction } from '../src/game/online.ts';
import { createBonusStore } from './bonuses.ts';
import { createBoardTrapStore } from './boardTraps.ts';
import { createViewingStore, GameConflict } from './viewing.ts';
import { createSharedWatchStore } from './sharedWatch.ts';
import { createRaceStore } from './race.ts';
import { createFogStore } from './fog.ts';
import { boardCellKey, cellsAheadOfLeader } from '../src/game/boardTrapTargets.ts';
import { fogVisibleCells } from '../src/game/fogGeometry.ts';
import { withinTogetherRange } from '../src/game/togetherTrap.ts';
import { createManualMovie, getWheelMovieId } from '../src/game/customWheelMovie.ts';
import type { LuckWheelEntry } from '../src/game/online.ts';
import { getRussianTitle, wheelMovies, wheelSeries, type WheelMovie } from '../src/game/wheelMovies.ts';
import type { GameHistoryEntry } from '../src/game/history.ts';
export { GameConflict } from './viewing.ts';

type PlayerRow = Pick<OnlinePlayer, 'id' | 'name' | 'color' | 'icon' | 'position'> & { route_state: string };
type DiceRow = { value: number; second_value: number | null };
type RollModifiers = { modifier: number; modifier_details: string | null };
type RollRow = DiceRow & RollModifiers & {
  id: string;
  completed_at: string | null;
  reverse: number;
  sides: number;
  second_sides: number | null;
  consumed_effects: string;
  kino_vid: number;
  halted: number;
  disorientation_values: string | null;
};
type HistoryRow = DiceRow & RollModifiers & { player_id: number; name: string; completed_at: string; cell_label: string; steps_moved: number; reverse: number };
const maxPosition = boardCells.at(-1)!.id;
const dailyLimit = 2;
const togetherNotice = 'Кое-кому ты очень понравился';
const branchLabels = { long: 'Простой', normal: 'Нормальный', short: 'Сложный' };

function playerFromRow({ route_state, ...row }: PlayerRow): OnlinePlayer {
  const route: Omit<BoardPosition, 'position'> = JSON.parse(route_state);
  return { ...route, ...row };
}

function diceValues(row: DiceRow) {
  return row.second_value === null ? [row.value] : [row.value, row.second_value];
}

function positionLabel(position: BoardPosition) {
  return position.routePosition ? getRouteCellLabel(position.routePosition) : String(position.position);
}

function sameCell(left: BoardPosition, right: BoardPosition) {
  if (left.routePosition || right.routePosition) return left.routePosition === right.routePosition;
  return left.position === right.position;
}

function rollModifiers(row: RollModifiers): RollModifier[] {
  if (row.modifier_details) return JSON.parse(row.modifier_details);
  return row.modifier ? [{ value: row.modifier, label: 'Совместный просмотр' }] : [];
}

export function createGameStore(db: DatabaseSync) {
  const race = createRaceStore(db);
  const fog = createFogStore(db);
  const bonuses = createBonusStore(db);
  const boardTraps = createBoardTrapStore(db);
  const viewing = createViewingStore(db);
  const shared = createSharedWatchStore(db, viewing);
  const profileQuery = db.prepare('SELECT id, name, color, icon, position, route_state FROM players WHERE id = ? AND name IS NOT NULL');
  const playerQuery = db.prepare('SELECT id, name, color, icon, position, route_state FROM players WHERE name IS NOT NULL ORDER BY id');
  const togetherQuery = db.prepare('SELECT host_id, host_task_id FROM forced_watches WHERE target_id = ?');
  const pendingQuery = db.prepare(`
    SELECT id, value, second_value, sides, second_sides, reverse, modifier,
      modifier_details, consumed_effects, halted, disorientation_values
    FROM rolls WHERE player_id = ? AND completed_at IS NULL
  `);
  const lastMoveQuery = db.prepare('SELECT id FROM rolls WHERE player_id = ? AND completed_at IS NOT NULL ORDER BY completed_at DESC, rowid DESC LIMIT 1');
  const historyQuery = db.prepare(`
    SELECT rolls.player_id, players.name, rolls.value, rolls.second_value, rolls.completed_at, rolls.cell_label, rolls.steps_moved, rolls.reverse, rolls.modifier, rolls.modifier_details
    FROM rolls JOIN players ON players.id = rolls.player_id
    WHERE rolls.completed_at IS NOT NULL ORDER BY rolls.completed_at, rolls.rowid
  `);

  function readProfile(id: number) {
    const row = profileQuery.get(id) as PlayerRow | undefined;
    return row && playerFromRow(row);
  }

  function dailyLimitEnabled() {
    return db.prepare('SELECT daily_limit_enabled FROM game_effect_state WHERE id = 1').get()?.daily_limit_enabled === 1;
  }

  function setDailyLimit(enabled: boolean) {
    db.prepare('UPDATE game_effect_state SET daily_limit_enabled = ? WHERE id = 1').run(Number(enabled));
  }

  function movesLeft(id: number, now: Date) {
    if (!dailyLimitEnabled()) return null;
    const row = db.prepare('SELECT COUNT(*) AS used FROM rolls WHERE player_id = ? AND completed_day = ?')
      .get(id, gameDay(now));
    const extra = Number(bonuses.hasDailyCinephile(id, now));
    return Math.max(0, dailyLimit + extra - Number(row?.used));
  }

  function lastMoveId(id: number) {
    return (db.prepare('SELECT move_revision FROM players WHERE id = ?').get(id)?.move_revision as string | null)
      ?? (lastMoveQuery.get(id)?.id as string | undefined) ?? null;
  }

  function nextDiceCount(player: OnlinePlayer): 1 | 2 {
    if (player.branchKind === 'short' || player.penaltyRouteId || usesFinalZoneRules(player)) return 1;
    return db.prepare('SELECT next_dice_count FROM players WHERE id = ?').get(player.id)?.next_dice_count === 2 ? 2 : 1;
  }

  function snapshot(id: number): OnlineGame {
    const pendingBacktrack = bonuses.pendingAdminBacktrack(id);
    if (pendingBacktrack) {
      const current = readProfile(id);
      if (current && canRunAdminBacktrack(current)) applyBacktrack(current, pendingBacktrack.id);
    }
    prepareTogetherNotice(id);
    const players = (playerQuery.all() as PlayerRow[]).map(playerFromRow);
    const player = players.find((item) => item.id === id);
    if (!player) throw new GameConflict('Сначала настрой профиль.');
    const now = new Date();
    players.forEach((participant) => bonuses.addToProfile(participant, now));
    const history: GameHistoryEntry[] = (historyQuery.all() as HistoryRow[]).flatMap((row) => [
      {
        playerId: row.player_id,
        message: `${row.name} бросил кубик${row.reverse ? ' назад' : ''}${rollModifiers(row)
          .map(({ value, label }) => ` · ${value > 0 ? '+' : ''}${value} от «${label}»`).join('')}`,
        createdAt: row.completed_at,
        type: 'dice-roll' as const,
        diceValues: diceValues(row),
      },
      {
        playerId: row.player_id,
        message: row.reverse || row.value + (row.second_value ?? 0) + row.modifier < 0
          ? `${row.name}: ход назад. Шагов: ${row.steps_moved}. Остановка: ${row.cell_label}.`
          : `${row.name} сделал ход (${row.steps_moved} шагов). Остановка: ${row.cell_label}.`,
        createdAt: row.completed_at,
      },
    ]);
    const events = db.prepare('SELECT player_id, message, created_at, watched_movie FROM player_events ORDER BY id').all();
    for (const event of events) {
      const watchedMovie = event.watched_movie ? JSON.parse(String(event.watched_movie)) as WatchedMovie : undefined;
      history.push({
        playerId: event.player_id === null ? undefined : Number(event.player_id),
        message: String(event.message),
        createdAt: String(event.created_at),
        type: watchedMovie?.skipped ? 'title-skip' : undefined,
      });
      if (watchedMovie) {
        const owner = players.find((item) => item.id === event.player_id);
        if (owner) (owner.watchedMovies ??= []).push(watchedMovie);
      }
    }
    history.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const raceState = race.read(now.getTime());
    const canPlay = raceState.phase === 'running' ||
      (raceState.phase === 'last-turns' && raceState.remaining.includes(id));
    const task = canPlay ? viewing.read(id) : null;
    const group = canPlay ? shared.groupFor(id) : null;
    const pending = (canPlay ? pendingQuery.get(id) : undefined) as Omit<RollRow, 'completed_at' | 'kino_vid'> | undefined;
    const reversePending = canPlay && Boolean(task?.skipping || bonuses.activeAward(id, finalCellBacktrack.id));
    const count = reversePending ? 1 : nextDiceCount(player);
    const notice = canPlay ? bonuses.notice(id) : null;
    return {
      race: raceState,
      fogPaths: fog.paths(),
      trapAheadCells: cellsAheadOfLeader(players),
      togetherTargets: players.filter((target) => canTargetTogether(player, target)).map(({ id: targetId }) => targetId),
      players,
      history,
      boardTraps: boardTraps.list(),
      pendingRoll: pending ? {
        id: pending.id, values: diceValues(pending), reverse: Boolean(pending.reverse),
        sides: pending.second_sides === null ? [pending.sides] : [pending.sides, pending.second_sides],
        modifier: pending.modifier, modifiers: rollModifiers(pending),
        consumedEffects: JSON.parse(pending.consumed_effects),
        halted: Boolean(pending.halted),
        disorientationValues: pending.disorientation_values ? JSON.parse(pending.disorientation_values) : undefined,
      } : null,
      bonusWheel: canPlay ? bonuses.read(player) : null,
      pendingChallenge: canPlay ? bonuses.pendingChallenge(id) : null,
      effectNotice: notice ? { id: notice.id, title: notice.title, message: notice.message, d8: notice.d8 } : null,
      cinephileActive: bonuses.hasDailyCinephile(id, now),
      holdOnUntil: bonuses.holdOnUntil(id, now),
      bonusLosses: canPlay ? bonuses.losses(id) : [],
      kinoVidX: bonuses.kinoVidValue(),
      nextDiceCount: count,
      nextDiceSides: bonuses.diceSides(player, count, reversePending),
      nextRollEffects: bonuses.rollEffectNames(player, reversePending, sharedBonus(id)),
      reversePending,
      sharedInvite: !canPlay || notice?.landing ? null : shared.invite(player, task),
      sharedStatus: group && !task ? 'waiting-reviews'
        : group && group.host_id !== id && !group.movie && task?.contentType !== 'youtube' ? 'waiting-title' : null,
      sharedBonus: player.branchKind === 'short' ? 0 : sharedBonus(id),
      canRerollShared: !group || (group.host_id === id && shared.canReroll(group)),
      lastMoveId: lastMoveId(id),
      branchChoice: !canPlay || reversePending || notice?.landing ? null : branchToChoose(player),
      movesLeft: raceState.phase === 'last-turns' && canPlay ? 1 : movesLeft(id, now),
      viewing: task?.skipping || notice?.landing ? null : task?.sharedTitle ? { ...task, sectors: undefined } : task,
    };
  }

  function transaction<T>(action: () => T) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = action();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function syncRace() {
    const previousWinner = race.read().winnerId;
    race.sync();
    const winner = race.read().winnerId;
    if (winner !== null && winner !== previousWinner) {
      shared.leave(winner);
      viewing.clear(winner);
    }
  }

  function savePosition(id: number, { position, ...route }: BoardPosition) {
    db.prepare('UPDATE players SET position = ?, route_state = ? WHERE id = ?').run(position, JSON.stringify(route), id);
    fog.reveal({ position, ...route });
  }

  function prepareThemedViewing(player: OnlinePlayer, isArrival = false) {
    const task = viewing.read(player.id);
    if (!task || task.watching || task.skipping || task.forcedTitle || task.sharedTitle ||
      branchToChoose(player) !== null) return;
    const forced = isArrival && task.contentType !== 'youtube' && bonuses.personalTraps(player.id, 'green-elephant')[0];
    if (forced?.title_data && !shared.groupFor(player.id)) {
      const movie = JSON.parse(forced.title_data) as WheelMovie;
      viewing.assignForcedTitle(player.id, task, movie);
      bonuses.consumePersonalTrap(player, forced, `назначен тайтл «${movie.title}» вместо темы «${task.theme}».`);
      return;
    }
    if (!task.sectors?.length || task.movie || task.reroll || shared.invite(player, task)) return;
    const lowestAward = bonuses.lowestRatedAward(player.id);
    const lowest = lowestAward && viewing.replaceWithLowestRated(player, task);
    if (lowestAward && lowest) {
      bonuses.consume(player, lowestAward.id,
        `«А вдруг он ошибся?» заменил колесо тайтлом «${lowest.title}» с самой низкой оценкой (${lowest.rating}/5).`);
      return;
    }
    const weighted = !task.sectors.some(({ wheelWeight }) => wheelWeight === 5) && bonuses.activeAward(player.id, 'rags-to-riches');
    const arbiter = !task.extraCustomCount && bonuses.activeAward(player.id, 'arbiter');
    if (!weighted && !arbiter) return;
    const { worst, extraCustomCount } = viewing.prepareWheel(player.id, task, Boolean(weighted), Boolean(arbiter));
    if (weighted && worst) bonuses.consume(player, weighted.id,
      `«Из грязи в князи» повысил шанс тайтла «${worst.title}» в 5 раз на колесе «${task.theme}».`);
    if (arbiter) bonuses.consume(player, arbiter.id,
      `«Вершитель судеб» добавил личный слот в колесо «${task.theme}». Личных слотов: ${extraCustomCount}.`);
  }

  function takeSlime(player: OnlinePlayer, landing: BoardPosition) {
    const now = new Date().toISOString();
    const slime = boardTraps.takeSlime(landing);
    if (!slime) return;
    const ownerName = readProfile(slime.owner_id)?.name ?? 'неизвестного игрока';
    const cell = positionLabel(landing);
    bonuses.addSlimeHit(player, slime, ownerName);
    bonuses.record(player, `наступил на липкую жижу игрока ${ownerName} на клетке ${cell}. К следующему броску: −1.`, now);
    return `На клетке ${cell} сработала «Липкая жижа». К следующему броску: −1.`;
  }

  function finishLanding(player: OnlinePlayer, rollId: string, landing: BoardPosition, excluded: string[], kinoVid: boolean) {
    if (race.isLastMove(player.id, rollId)) {
      race.completeLastTurn(player.id);
      return;
    }
    const slimeMessage = takeSlime(player, landing);
    const trap = boardTraps.takeTheme(landing);
    if (trap?.theme && trap.content_type) {
      const trapTitle = gameBonuses.find(({ id }) => id === trap.effect_id)!.title;
      const ownerName = readProfile(trap.owner_id)?.name;
      bonuses.record(player, `активировал ловушку «${trapTitle}»${ownerName ? ` игрока ${ownerName}` : ''} на клетке ${positionLabel(landing)}. Тема: «${trap.theme}».`, new Date().toISOString());
      viewing.assign(player.id, rollId, landing, excluded, { theme: trap.theme, contentType: trap.content_type, trapTitle });
    } else {
      viewing.assign(player.id, rollId, landing, excluded);
    }
    if (slimeMessage) {
      bonuses.prepareLandingNotice(player.id, 'Блин, опять во что-то вляпался', slimeMessage, { kind: 'slime', kinoVid });
      return;
    }
    prepareThemedViewing({ ...player, ...landing }, true);
    if (kinoVid) bonuses.prepareKinoVid(player);
  }

  function prepareMagnet(player: OnlinePlayer, position: BoardPosition, rollId: string, excluded: string[], kinoVid: boolean) {
    const magnet = boardTraps.takeMagnet(position);
    if (!magnet) return false;
    const steps = getBackwardSteps(position, magnet.distance, false);
    const destination = steps.at(-1) ?? position;
    const ownerName = readProfile(magnet.owner_id)?.name ?? 'неизвестного игрока';
    const message = `Магнит игрока ${ownerName} притягивает маркер на клетку ${positionLabel(destination)}.`;
    const movement = { kind: 'magnet' as const, position: destination, steps, rollId, excluded, kinoVid, ownerName };
    const slimeMessage = takeSlime(player, position);
    if (slimeMessage) {
      bonuses.prepareLandingNotice(player.id, 'Блин, опять во что-то вляпался',
        slimeMessage, { kind: 'slime', kinoVid, magnet: { message, movement } });
    } else {
      bonuses.prepareLandingNotice(player.id, 'Вас примагнитило', message, movement);
    }
    return true;
  }

  function sharedBonus(id: number) {
    return Number(db.prepare('SELECT shared_roll_bonus FROM players WHERE id = ?').get(id)?.shared_roll_bonus ?? 0);
  }

  function requireNoticeClosed(id: number) {
    if (bonuses.notice(id)) throw new GameConflict('Сначала закрой окно результата эффекта.');
  }

  function togetherRequest(id: number) {
    return togetherQuery.get(id) as { host_id: number; host_task_id: string } | undefined;
  }

  function canHostTogether(id: number) {
    const task = viewing.read(id);
    const host = readProfile(id);
    const group = shared.groupFor(id);
    return host && branchToChoose(host) === null && task && !task.skipping && !shared.invite(host, task) &&
      (!group || (group.host_id === id && !group.closed)) &&
      !db.prepare('SELECT 1 FROM forced_watches WHERE host_id = ?').get(id);
  }

  function canTargetTogether(host: OnlinePlayer, target: OnlinePlayer) {
    const state = race.read();
    if (state.phase !== 'running' && (state.phase !== 'last-turns' ||
      !state.remaining.includes(host.id) || !state.remaining.includes(target.id))) return false;
    const hostGroup = shared.groupFor(host.id);
    return host.id !== target.id && host.position < maxPosition && target.position < maxPosition &&
      !togetherRequest(target.id) && !togetherRequest(host.id) &&
      !db.prepare('SELECT 1 FROM forced_watches WHERE host_id = ?').get(target.id) &&
      (!hostGroup || hostGroup.id !== shared.groupFor(target.id)?.id) &&
      Boolean(canHostTogether(host.id)) && withinTogetherRange(host, target);
  }

  function validTogetherHost(request: { host_id: number; host_task_id: string }) {
    const host = readProfile(request.host_id);
    const task = viewing.read(request.host_id);
    const group = shared.groupFor(request.host_id);
    if (!host || !task || task.id !== request.host_task_id || task.skipping ||
      (group && (group.host_id !== host.id || group.closed))) return null;
    return { host, task };
  }

  function clearTogether(id: number) {
    db.prepare(`
      DELETE FROM effect_notices WHERE title = ? AND (
        player_id = ? OR player_id IN (SELECT target_id FROM forced_watches WHERE host_id = ?)
      )
    `).run(togetherNotice, id, id);
    db.prepare('DELETE FROM forced_watches WHERE host_id = ? OR target_id = ?').run(id, id);
  }

  function prepareTogetherNotice(id: number) {
    const request = togetherRequest(id);
    if (!request) return;
    const host = validTogetherHost(request);
    const player = readProfile(id);
    const state = race.read();
    if (!host || !player || state.phase === 'finished' || (state.phase === 'last-turns' &&
      (!state.remaining.includes(id) || !state.remaining.includes(request.host_id)))) {
      db.prepare('DELETE FROM forced_watches WHERE target_id = ?').run(id);
      db.prepare('DELETE FROM effect_notices WHERE player_id = ? AND title = ?').run(id, togetherNotice);
      return;
    }
    const task = viewing.read(id);
    if (task?.watching || task?.skipping || pendingQuery.get(id) || shared.groupFor(id) ||
      bonuses.notice(id) || bonuses.read(player) || bonuses.activeAward(id, finalCellBacktrack.id)) return;
    bonuses.saveNotice(id, togetherNotice, `${host.host.name} притягивает тебя к себе для совместного просмотра.`);
  }

  function completeTogether(id: number) {
    const request = togetherRequest(id);
    const destination = request && validTogetherHost(request);
    const player = readProfile(id);
    db.prepare('DELETE FROM forced_watches WHERE target_id = ?').run(id);
    if (!destination || !player) return { game: snapshot(id), steps: [] };
    const { host, task } = destination;
    const next: BoardPosition = {
      position: host.position, routePosition: host.routePosition, branchId: host.branchId, branchKind: host.branchKind,
      penaltyRouteId: host.penaltyRouteId, completedPenaltyRoutes: player.completedPenaltyRoutes,
    };
    const steps = sameCell(player, next) ? [] : [next];
    savePosition(id, next);
    fog.revealMovement(player, steps);
    const revision = randomUUID();
    db.prepare('UPDATE players SET move_revision = ? WHERE id = ?').run(revision, id);
    shared.forceJoin(id, host.id, task, revision);
    bonuses.record(player, `притянут игроком ${host.name} на клетку ${positionLabel(next)} для совместного просмотра.`, new Date().toISOString());
    return { game: snapshot(id), steps };
  }

  function closeEffectNotice(id: number, noticeId: string) {
    return transaction(() => {
      const notice = bonuses.notice(id);
      if (notice?.id === noticeId && notice.d8?.value === null) {
        throw new GameConflict('Сначала брось D8.');
      }
      bonuses.clearNotice(id, noticeId);
      if (notice?.id === noticeId && notice.title === togetherNotice) return completeTogether(id);
      if (notice?.id !== noticeId || !notice.landing) return { game: snapshot(id) };
      const player = readProfile(id);
      if (!player) throw new GameConflict('Сначала настрой профиль.');
      const sequence = notice.landing;
      if (sequence.kind === 'slime') {
        if (sequence.magnet) {
          bonuses.prepareLandingNotice(id, 'Вас примагнитило', sequence.magnet.message, sequence.magnet.movement);
          return { game: snapshot(id) };
        }
        prepareThemedViewing(player, true);
        if (sequence.kinoVid) bonuses.prepareKinoVid(player);
        return { game: snapshot(id) };
      }
      const { position, rollId, excluded, steps, kinoVid } = sequence;
      const repelled = sequence.kind !== 'magnet';
      const chainedMagnet = repelled && prepareMagnet(player, position, rollId, excluded, kinoVid);
      const landing = chainedMagnet ? position : applyStepwalkers(player, position);
      savePosition(id, landing);
      fog.revealMovement(player, steps);
      const effect = repelled ? 'Отталкиватель' : 'Односторонний магнит';
      const owner = sequence.ownerName ? ` игрока ${sequence.ownerName}` : '';
      bonuses.record(player,
        `Ход назад из-за эффекта «${effect}»${owner}. Шагов: ${sequence.countedSteps ?? steps.length}. Остановка: ${positionLabel(landing)}.`,
        new Date().toISOString());
      if (!chainedMagnet) finishLanding(player, rollId, landing, excluded, kinoVid);
      return { game: snapshot(id), steps };
    });
  }

  function rollEffectNotice(id: number, noticeId: string) {
    return transaction(() => {
      const player = readProfile(id);
      if (!player) throw new GameConflict('Сначала настрой профиль.');
      bonuses.rollKinoVid(player, noticeId);
      return snapshot(id);
    });
  }

  function prepareRoll(id: number, rollId: string, previousMoveId: string | null, reverse: boolean) {
    const player = readProfile(id);
    if (!player) throw new GameConflict('Сначала настрой профиль.');
    const existing = db.prepare('SELECT id FROM rolls WHERE player_id = ? AND id = ?').get(id, rollId);
    if (existing || pendingQuery.get(id)) return snapshot(id);
    if (previousMoveId !== lastMoveId(id)) throw new GameConflict('Ход уже изменился. Поле обновлено.');
    requireNoticeClosed(id);
    const task = viewing.read(id);
    if (bonuses.read(player)) throw new GameConflict('Сначала закончи с колесом приколов.');
    if (reverse !== Boolean(task?.skipping || bonuses.activeAward(id, finalCellBacktrack.id))) {
      throw new GameConflict('Доступное действие изменилось. Поле обновлено.');
    }
    if (bonuses.holdOnUntil(id, new Date())) {
      throw new GameConflict('«Тааак, падажжи»: бросить кубики можно после 18:00 GMT+5.');
    }
    if (!reverse) {
      if (bonuses.pendingChallenge(id)) throw new GameConflict('Сначала зафиксируй результат испытания.');
      if (player.position >= maxPosition) throw new GameConflict('Ты уже на финише.');
      if (branchToChoose(player) !== null) throw new GameConflict('Сначала выбери маршрут.');
      if (task) throw new GameConflict('Сначала заверши просмотр.');
      if (shared.groupFor(id)) throw new GameConflict('Дождись завершения совместного просмотра.');
      if (race.read().phase !== 'last-turns' && movesLeft(id, new Date()) === 0) {
        throw new GameConflict(dailyRollLimitMessage);
      }
    }
    const sharedModifier = sharedBonus(id);
    const consumedEffects = bonuses.rollEffectNames(player, reverse, sharedModifier);
    const { modifiers, kinoVid } = reverse || player.branchKind === 'short'
      ? { modifiers: [], kinoVid: false }
      : bonuses.applyRoll(player, sharedModifier);
    const modifier = modifiers.reduce((sum, entry) => sum + entry.value, 0);
    const [first, second] = bonuses.diceSides(player, reverse ? 1 : nextDiceCount(player), reverse, true);
    const value = randomInt(1, first + 1);
    const secondValue = second === undefined ? null : randomInt(1, second + 1);
    const values = secondValue === null ? [value] : [value, secondValue];
    const disorientation = !reverse && player.branchKind !== 'short' ? bonuses.disorientationValues(id) : undefined;
    const halted = Boolean(disorientation && bonuses.applyDisorientation(player, values));
    if (disorientation) consumedEffects.push('Дезориентация');
    db.prepare(`
      INSERT INTO rolls (
        player_id, id, value, reverse, modifier, second_value,
        modifier_details, sides, second_sides, consumed_effects, kino_vid, halted, disorientation_values
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, rollId, value, Number(reverse), modifier, secondValue, JSON.stringify(modifiers),
      first, second ?? null, JSON.stringify(consumedEffects), Number(kinoVid), Number(halted),
      disorientation ? JSON.stringify(disorientation) : null,
    );
    return snapshot(id);
  }

  function roll(id: number, rollId: string, previousMoveId: string | null, reverse = false) {
    return transaction(() => prepareRoll(id, rollId, previousMoveId, reverse));
  }

  function applyStepwalkers(player: OnlinePlayer, position: BoardPosition): BoardPosition {
    if (position.routePosition || position.penaltyRouteId) return position;
    const penalty = penaltyConfigs.find(({ entry, id }) =>
      entry === position.position && !position.completedPenaltyRoutes?.includes(id),
    );
    if (!penalty) return position;
    const award = bonuses.activeAward(player.id, 'stepwalkers');
    if (!award) return position;
    bonuses.consume(player, award.id, `«Шагоходы» отменили вход в штрафной круг на клетке ${position.position}.`);
    return { ...position, completedPenaltyRoutes: [...(position.completedPenaltyRoutes ?? []), penalty.id] };
  }

  function repelFromLanding(player: OnlinePlayer, position: BoardPosition) {
    for (const owner of (playerQuery.all() as PlayerRow[]).map(playerFromRow)) {
      if (owner.id === player.id) continue;
      const [behind] = getBackwardSteps(owner, 1, false);
      const distance = sameCell(owner, position) ? 2 : behind && sameCell(behind, position) ? 1 : 0;
      if (!distance) continue;
      const award = bonuses.activeAward(owner.id, 'repeller');
      if (!award) continue;
      const result = getBackwardMovement(position, distance, false);
      if (!result.steps.length) continue;
      const activity = `Отталкиватель сработал на игрока ${player.name}.`;
      bonuses.consume(owner, award.id, activity);
      bonuses.notifyActivity(owner.id, activity);
      return { ...result, owner: owner.name };
    }
  }

  function move(id: number, rollId: string) {
    return transaction(() => {
      const player = readProfile(id);
      if (!player) throw new GameConflict('Сначала настрой профиль.');
      const roll = db.prepare('SELECT value, second_value, completed_at, reverse, modifier, kino_vid, halted FROM rolls WHERE player_id = ? AND id = ?')
        .get(id, rollId) as Pick<RollRow, 'value' | 'second_value' | 'completed_at' | 'reverse' | 'modifier' | 'kino_vid' | 'halted'> | undefined;
      if (!roll) throw new GameConflict('Бросок не найден. Поле обновлено.');
      if (roll.completed_at) return { game: snapshot(id), steps: [] };
      const now = new Date();
      const lastTurn = !roll.reverse && race.read().phase === 'last-turns';
      if (!lastTurn && !roll.reverse && movesLeft(id, now) === 0) throw new GameConflict(dailyRollLimitMessage);
      const { id: _id, name: _name, color: _color, icon: _icon, ...start } = player;
      const total = roll.halted ? 0 : roll.value + (roll.second_value ?? 0) + roll.modifier;
      const result = total === 0 ? { position: start, steps: [], countedSteps: 0 }
        : roll.reverse || total < 0 ? getBackwardMovement(start, Math.abs(total))
          : getForwardMovement(applyStepwalkers(player, start), total);
      if (result.steps.length) {
        const from = result.steps.at(-2) ?? start;
        const arrow = !from.routePosition && boardCells.find(({ id, transition }) => id === from.position && transition === result.position.position);
        if (arrow) {
          for (const trap of boardTraps.takeAll(from)) {
            const title = gameBonuses.find(({ id: effectId }) => effectId === trap.effect_id)!.title;
            const ownerName = readProfile(trap.owner_id)?.name ?? 'неизвестного игрока';
            const message = trap.effect_id === 'sticky-slime'
              ? `наступил на липкую жижу игрока ${ownerName} на клетке ${from.position} перед переходом. К следующему броску: −1.`
              : `активировал ловушку «${title}» игрока ${ownerName} на клетке ${from.position} перед переходом.`;
            if (trap.effect_id === 'sticky-slime') bonuses.addSlimeHit(player, trap, ownerName);
            bonuses.record(player, message, now.toISOString());
          }
        }
      }
      const backtrack = roll.reverse ? bonuses.activeAward(id, finalCellBacktrack.id) : undefined;
      const won = !roll.reverse && result.position.position === maxPosition && race.read().phase === 'running';
      const regularLanding = !backtrack && !won;
      const repelled = regularLanding && result.steps.length ? repelFromLanding(player, result.position) : undefined;
      const excluded = roll.reverse && !backtrack ? viewing.completeSkip(player, now) : [];
      const magnet = regularLanding && !repelled && prepareMagnet(player, result.position, rollId, excluded, Boolean(roll.kino_vid));
      const landing = repelled || magnet ? result.position : applyStepwalkers(player, result.position);
      const label = positionLabel(landing);
      savePosition(id, landing);
      fog.revealMovement(start, result.steps);
      if (!roll.reverse) {
        db.prepare('UPDATE players SET shared_roll_bonus = 0, next_dice_count = 1, next_roll_dice_effect = NULL WHERE id = ?').run(id);
      }
      db.prepare('UPDATE players SET move_revision = ? WHERE id = ?').run(rollId, id);
      db.prepare(`
        UPDATE rolls SET completed_at = ?, completed_day = ?, cell_label = ?, steps_moved = ?
        WHERE player_id = ? AND id = ?
      `).run(now.toISOString(), roll.reverse ? null : gameDay(now), label, result.countedSteps, id, rollId);
      if (lastTurn) race.recordLastMove(id, rollId);
      if (won) {
        race.reachedFinish(id);
        shared.leave(id);
      } else if (backtrack) {
        bonuses.consume(player, backtrack.id, `«${finalCellBacktrack.title}». Остановка: ${label}. Просмотр не назначен.`);
      } else if (repelled) {
        const distance = repelled.countedSteps;
        const message = `Сработал «Отталкиватель» игрока ${repelled.owner}. Назад на ${distance} ${distance === 1 ? 'клетку' : 'клетки'}.`;
        bonuses.prepareLandingNotice(id, 'Вас оттолкнули', message, {
          rollId, excluded, position: repelled.position, steps: repelled.steps, kinoVid: Boolean(roll.kino_vid),
          countedSteps: distance, ownerName: repelled.owner,
        });
      } else if (!magnet) {
        finishLanding(player, rollId, landing, excluded, Boolean(roll.kino_vid));
      }
      return { game: snapshot(id), steps: result.steps };
    });
  }

  function chooseBranch(id: number, entry: number, kind: NonNullable<OnlinePlayer['branchKind']>) {
    return transaction(() => {
      requireNoticeClosed(id);
      const player = readProfile(id);
      if (!player || branchToChoose(player) !== entry || pendingQuery.get(id) || viewing.read(id)?.skipping) {
        throw new GameConflict('Выбор маршрута уже изменился. Поле обновлено.');
      }
      const { position, completedPenaltyRoutes } = player;
      const next = { position, completedPenaltyRoutes, branchId: entry, branchKind: kind };
      savePosition(id, next);
      bonuses.record(player, `выбрал путь на развилке ${entry}: «${branchLabels[kind]}».`, new Date().toISOString());
      prepareThemedViewing({ ...player, ...next }, true);
      return snapshot(id);
    });
  }

  function view(id: number, action: ViewingAction) {
    return transaction(() => {
      requireNoticeClosed(id);
      const player = readProfile(id);
      if (!player) throw new GameConflict('Сначала настрой профиль.');
      if (action.type === 'view-shared-choice') {
        shared.choose(player, action.taskId, action.hostId, action.hostTaskId, action.accept);
        if (!action.accept) prepareThemedViewing(player);
        return snapshot(id);
      }
      const before = viewing.read(id);
      if (before?.id === action.taskId && (action.type === 'view-review' || action.type === 'view-skip') &&
        db.prepare('SELECT 1 FROM forced_watches WHERE host_id = ? AND host_task_id = ?').get(id, action.taskId)) {
        if (shared.groupFor(id)?.closed) clearTogether(id);
        else throw new GameConflict('Дождись игрока, которого ты притянул для совместного просмотра.');
      }
      if (shared.invite(player, before)) throw new GameConflict('Сначала ответь на приглашение.');
      const group = shared.groupFor(id);
      if (group && group.host_id !== id && ((!group.movie && before?.contentType !== 'youtube') ||
        !['view-start', 'view-review', 'view-skip'].includes(action.type))) {
        throw new GameConflict('Тайтл для совместного просмотра выбирает первый игрок.');
      }
      if (group && action.type === 'view-reroll' && !shared.canReroll(group)) {
        throw new GameConflict('Совместный просмотр уже начался. Рерол недоступен.');
      }
      if (action.type === 'view-skip' && before?.id === action.taskId && !before.forcedShared && before.movie && bonuses.cantRefuseAward(id)) {
        throw new GameConflict('«Безотказный тип»: этот тайтл нельзя пропустить.');
      }
      const reviewed = viewing.apply(player, action, bonuses.hasSerialManiac(id));
      if (action.type === 'view-duration' || action.type === 'view-letter') prepareThemedViewing(player);
      if (reviewed?.contentType === 'movie' && bonuses.applyBrake(player)) {
        db.prepare('UPDATE players SET next_dice_count = 1, next_roll_dice_effect = ? WHERE id = ?').run('brake', id);
      }
      if (reviewed?.contentType === 'series' && bonuses.applySeriesEffects(player, reviewed.title)) {
        db.prepare('UPDATE players SET next_dice_count = 1, next_roll_dice_effect = ? WHERE id = ?').run('serial-maniac', id);
      }
      if (reviewed && before?.movie) bonuses.applyCantRefuse(player, reviewed.title);
      if (reviewed && before?.movie) {
        const voice = bonuses.activeAward(id, 'voice-randomizer');
        if (voice) bonuses.consume(player, voice.id,
          `«Ублюдок, мать твою…» сработал для тайтла «${reviewed.title}»: просмотр со случайной русской озвучкой.`);
      }
      if (reviewed) bonuses.schedule(player, before?.rewatch === true);
      if (group) {
        if (action.type === 'view-skip') shared.leave(id);
        else if (action.type === 'view-review') shared.review(id, group.id);
        else {
          const task = viewing.read(id);
          if (group.host_id === id && task && (task.movie !== undefined || group.movie) &&
            ['view-spin', 'view-reroll', 'view-undo-reroll', 'view-link', 'view-duration', 'view-letter'].includes(action.type)) {
            shared.publish(group, task);
          }
          if (task?.watching && !before?.watching) shared.recordStart(group.id, task);
        }
      }
      return snapshot(id);
    });
  }

  function canRunAdminBacktrack(player: OnlinePlayer) {
    return race.read().phase === 'running' && !pendingQuery.get(player.id) &&
      !viewing.read(player.id) && !shared.groupFor(player.id) && !bonuses.notice(player.id) &&
      !bonuses.read(player) && !bonuses.activeAward(player.id, finalCellBacktrack.id);
  }

  function applyBacktrack(player: OnlinePlayer, awardId: string, fromAdmin = true) {
    const { id, position, routePosition, branchKind, branchId, penaltyRouteId, completedPenaltyRoutes } = player;
    const start = { position, routePosition, branchKind, branchId, penaltyRouteId, completedPenaltyRoutes };
    const steps = getForgotSomethingSteps(start);
    const landing = steps.at(-1);
    if (landing) {
      savePosition(id, landing);
      fog.revealMovement(start, steps);
      db.prepare('UPDATE players SET move_revision = ? WHERE id = ?').run(randomUUID(), id);
    }
    bonuses.consume(player, awardId,
      `«Кое-что забыл» сработал ${fromAdmin ? 'после выдачи администратором' : 'после колеса приколов'}. Просмотр не назначен.`);
    bonuses.record(player, `Ход назад из-за эффекта «Кое-что забыл». Шагов: ${steps.length}. Остановка: ${positionLabel(landing ?? start)}.`, new Date().toISOString());
    return steps;
  }

  function applyAward(player: OnlinePlayer, awarded: { id: string; effectId: string }, fromAdmin = false) {
    const announce = !bonuses.notice(player.id);
    if (bonuses.cancelNegativeAward(player, awarded, announce)) return;
    switch (awarded.effectId) {
      case 'leaky-pocket': bonuses.applyLeakyPocket(player, awarded.id, announce); break;
      case 'sputnik-vv': bonuses.applySputnik(player, awarded.id, announce); break;
      case 'cinephile': bonuses.applyCinephile(player, awarded.id, announce); break;
      case 'fast-pass': bonuses.applyFastPass(player, awarded.id, announce); break;
      case 'hold-on': bonuses.announceHoldOn(player.id, announce); break;
      case 'forgot-something':
        if (!fromAdmin || canRunAdminBacktrack(player)) return applyBacktrack(player, awarded.id, fromAdmin);
        break;
    }
  }

  function bonus(id: number, action: BonusAction) {
    return transaction(() => {
      const player = readProfile(id);
      if (!player) throw new GameConflict('Сначала настрой профиль.');
      if (shared.groupFor(id)) throw new GameConflict('Дождись завершения совместного просмотра.');
      requireNoticeClosed(id);
      const awarded = bonuses.act(player, action);
      const steps = awarded && applyAward(player, awarded);
      return { game: snapshot(id), steps };
    });
  }

  function manageAdminBonus(id: number, action: 'grant' | 'remove', bonusId: string) {
    return transaction(() => {
      const player = readProfile(id);
      if (!player) throw new GameConflict('Сначала игрок должен настроить профиль.');
      if (action === 'grant') applyAward(player, bonuses.grantFromAdmin(player, bonusId), true);
      else bonuses.removeFromAdmin(player, bonusId);
    });
  }

  function playerTrap(id: number, bonusId: string, targetId: number, selection?: string | [number, number]) {
    return transaction(() => {
      requireNoticeClosed(id);
      const owner = readProfile(id);
      const target = readProfile(targetId);
      if (!owner || !target || id === targetId) throw new GameConflict('Выбери другого участника игры.');
      if (Array.isArray(selection)) bonuses.placeDisorientation(owner, bonusId, target, selection);
      else bonuses.applyPlayerTrap(owner, bonusId, target, selection);
      return snapshot(id);
    });
  }

  function placeTogetherTrap(id: number, bonusId: string, targetId: number) {
    return transaction(() => {
      requireNoticeClosed(id);
      const owner = readProfile(id);
      const target = readProfile(targetId);
      const task = viewing.read(id);
      if (!owner || !target || !task || !bonuses.activeAward(id, togetherTrapId, bonusId)) {
        throw new GameConflict('Ловушка или просмотр больше недоступны.');
      }
      if (!canTargetTogether(owner, target)) {
        throw new GameConflict('Выбери игрока в пределах трёх шагов по общему маршруту во время своего просмотра.');
      }
      const title = gameBonuses.find(({ id: effectId }) => effectId === togetherTrapId)!.title;
      const source = `«${title}» от игрока ${owner.name}`;
      const blocked = bonuses.blockPersonalTrap(target, source);
      bonuses.consume(owner, bonusId, `установил ловушку «${title}» на ${target.name}${blocked ? `: ${blocked}` : ''}`);
      if (!blocked) {
        db.prepare('INSERT INTO forced_watches (target_id, host_id, host_task_id) VALUES (?, ?, ?)').run(targetId, id, task.id);
        prepareTogetherNotice(targetId);
      }
      return snapshot(id);
    });
  }
  function placePersonalTrap(id: number, bonusId: string, targetId: number, entry?: LuckWheelEntry) {
    return transaction(() => {
      requireNoticeClosed(id);
      const owner = readProfile(id);
      const target = readProfile(targetId);
      if (!owner || !target || id === targetId) throw new GameConflict('Выбери другого участника игры.');
      if (!entry) {
        bonuses.placePersonalTrap(owner, bonusId, target, 'negativist');
      } else {
        const manual = createManualMovie(entry.title, entry.contentType, entry.sourceUrl ?? '');
        if (!entry.title.trim() || (entry.sourceUrl && !manual.imdbId)) {
          throw new GameConflict('Укажи название и, при желании, ссылку на тайтл на IMDb.');
        }
        const catalog = entry.contentType === 'series' ? wheelSeries : wheelMovies;
        const known = manual.imdbId && catalog.find(({ imdbId }) => imdbId === manual.imdbId);
        const movie = { ...manual, ...(known || {}), sourceUrl: manual.sourceUrl, contentType: entry.contentType, isCustom: false };
        bonuses.placePersonalTrap(owner, bonusId, target, 'green-elephant', movie);
      }
      return snapshot(id);
    });
  }

  function placeBoardTrap(id: number, bonusId: string, cellKeys: string[], selectedTheme?: string, boardHeight = 900) {
    return transaction(() => {
      requireNoticeClosed(id);
      const player = readProfile(id);
      if (!player) throw new GameConflict('Сначала настрой профиль.');
      const trap = gameBonuses.find((effect) => isBoardTrap(effect.id) &&
        bonuses.activeAward(id, effect.id, bonusId));
      if (!trap || !isBoardTrap(trap.id)) throw new GameConflict('Эта ловушка недоступна.');
      const players = (playerQuery.all() as PlayerRow[]).map(playerFromRow);
      const visible = fogVisibleCells(fog.paths(), players.map(boardCellKey), boardHeight);
      const ahead = cellsAheadOfLeader(players);
      if (cellKeys.some((key) => !visible.has(key) && !ahead.includes(key))) {
        throw new GameConflict('Эта клетка скрыта туманом и находится за пределами зоны установки.');
      }
      const theme = boardTraps.place(id, trap.id, cellKeys, selectedTheme);
      const labels = cellKeys.map((key) => !visible.has(key) ? 'под туманом'
        : key.startsWith('board:') ? key.slice(6) : getRouteCellLabel(key.slice(6)));
      bonuses.consume(player, bonusId, `установил «${trap.title}» на ${labels.length === 1 ? 'клетку' : 'клетки'} ${labels.join(', ')}.${theme ? ` Тема: «${theme}».` : ''}`);
      return snapshot(id);
    });
  }

  function acknowledgeBonusLosses(id: number, throughId: number) {
    return transaction(() => {
      bonuses.acknowledgeLosses(id, throughId);
      return snapshot(id);
    });
  }

  function completeChallenge(id: number, bonusId: string, value: number | null) {
    return transaction(() => {
      requireNoticeClosed(id);
      const player = readProfile(id);
      if (!player) throw new GameConflict('Сначала настрой профиль.');
      bonuses.completeChallenge(player, bonusId, value);
      return snapshot(id);
    });
  }

  function armTwoForOne(id: number, bonusId: string) {
    return transaction(() => {
      requireNoticeClosed(id);
      const player = readProfile(id);
      if (!player) throw new GameConflict('Сначала настрой профиль.');
      bonuses.armTwoForOne(player, bonusId);
      return snapshot(id);
    });
  }

  function adminPlayerState(id: number) {
    const player = readProfile(id);
    if (!player) return { stage: null, title: null, currentTitle: null };
    const task = viewing.read(id);
    const notice = bonuses.notice(id);
    const sharedGroup = shared.groupFor(id);
    const title = task?.movie ? getRussianTitle(task.movie.title, task.movie.originalTitle)
      : task?.contentType === 'youtube' ? task.theme : null;
    const stage = notice ? notice.title
      : pendingQuery.get(id) ? adminPlayerStages.rolled
      : task?.skipping || bonuses.activeAward(id, finalCellBacktrack.id) ? adminPlayerStages.reverse
      : branchToChoose(player) !== null ? adminPlayerStages.branch
      : sharedGroup && !task ? 'Ожидание отзывов участников'
      : sharedGroup && sharedGroup.host_id !== id && !sharedGroup.movie && task?.contentType !== 'youtube' ? 'Ожидание общего тайтла'
      : bonuses.read(player) ? adminPlayerStages.bonus
      : task?.openReview ? adminPlayerStages.review
      : task?.watching ? adminPlayerStages.watching
      : task?.movie ? adminPlayerStages.assigned
      : task ? adminPlayerStages.selection
      : bonuses.pendingChallenge(id)?.bonus.title ?? adminPlayerStages.roll;
    const contentType = task?.movie?.contentType ?? (task?.contentType === 'series' ? 'series' : 'movie');
    const runtime = task?.movie?.duration?.match(/^(\d+):([0-5]\d)/);
    const minutes = contentType === 'series' ? task?.sharedDuration ?? task?.duration ?? 120
      : runtime ? Number(runtime[1]) * 60 + Number(runtime[2]) : null;
    const currentTitle = task?.movie && !task.skipping ? { taskId: task.id, contentType, minutes } : null;
    return { stage, title, currentTitle };
  }

  function editCurrentTitle(id: number, taskId: string, contentType: 'movie' | 'series', minutes: number | null) {
    transaction(() => {
      syncRace();
      const state = race.read();
      if (state.phase === 'finished' || (state.phase === 'last-turns' && !state.remaining.includes(id))) {
        throw new GameConflict('Ход игрока уже завершён.');
      }
      const task = viewing.read(id);
      if (!task?.movie || task.id !== taskId || task.skipping) {
        throw new GameConflict('Текущий тайтл уже изменился. Обнови список игроков.');
      }
      const seriesDuration = contentType === 'series' ? (minutes === 240 ? 240 : 120) : undefined;
      const movieDuration = contentType === 'movie' && minutes !== null
        ? `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}:00`
        : undefined;
      const movie = { ...task.movie, contentType, duration: movieDuration, adminEditedDuration: true };
      const update = (playerId: number, current: OnlineViewing) => {
        const duration = contentType === 'series' && (current.isFinalZone || bonuses.hasSerialManiac(playerId))
          ? 240 : seriesDuration;
        const rewatch = contentType === 'series' ? current.rewatch : undefined;
        viewing.save(playerId, {
          ...current, movie, duration, rewatch,
          sharedDuration: current.sharedTitle ? duration : undefined,
          sectors: current.sectors?.map((sector) => getWheelMovieId(sector) === getWheelMovieId(movie) ? movie : sector),
        });
      };
      const group = shared.groupFor(id);
      if (group) shared.editTitle(group, movie, update);
      else update(id, task);
    });
  }

  function resetProgress() {
    return transaction(() => {
      db.exec(`
        DELETE FROM race_last_turns;
        DELETE FROM forced_watches;
        DELETE FROM fog_paths;
        DELETE FROM shared_watches;
        DELETE FROM viewing_tasks;
        DELETE FROM rolls;
        DELETE FROM player_events;
        DELETE FROM bonus_wheels;
        DELETE FROM bonus_losses;
        DELETE FROM effect_notices;
        DELETE FROM board_traps;
        DELETE FROM disorientation_traps;
        DELETE FROM personal_traps;
        DELETE FROM slime_hits;
        UPDATE players SET position = 0, route_state = '{}', shared_roll_bonus = 0,
          next_dice_count = 1, next_roll_dice_effect = NULL;
        UPDATE game_effect_state SET kino_vid_x = 2 WHERE id = 1;
        UPDATE race SET duration_seconds = 2678400, deadline = NULL, ended_at = NULL,
          winner_id = NULL, reason = NULL, results = NULL WHERE id = 1;
      `);
      db.prepare('UPDATE players SET move_revision = ?').run(randomUUID());
      return race.read();
    });
  }

  function clearPlayerStage(player: OnlinePlayer) {
    const id = player.id;
    clearTogether(id);
    db.prepare('DELETE FROM rolls WHERE player_id = ? AND completed_at IS NULL').run(id);
    shared.leave(id);
    viewing.clear(id);
    bonuses.clear(id);
    const notice = bonuses.notice(id);
    if (notice) bonuses.clearNotice(id, notice.id);
    const backtrack = bonuses.activeAward(id, finalCellBacktrack.id);
    if (backtrack) bonuses.consume(player, backtrack.id, 'Администратор отменил ожидающий бросок назад.');
  }

  function moveFromAdmin(id: number, setup: AdminPlayerSetup) {
    return transaction(() => {
      const player = readProfile(id);
      if (!player) throw new GameConflict('Игрок ещё не настроил профиль или был удалён.');
      const { destination, stage } = setup;
      const previous = viewing.read(id);
      const sameDestination = destination === (player.routePosition ? `route:${player.routePosition}` : `main:${player.position}`);
      const { phase } = race.read();
      if (phase === 'finished' || (phase === 'last-turns' && (!sameDestination || !race.canRecoverLastTurn(id)))) {
        throw new GameConflict('На этапе последних ходов можно восстановить только текущую клетку игрока, который ещё не сделал ход.');
      }
      const { id: _id, name: _name, color: _color, icon: _icon, ...current } = player;
      let next: BoardPosition;
      let label: string;
      const completedPenaltyRoutes = player.completedPenaltyRoutes;
      const main = boardCells.find((cell) => destination === `main:${cell.id}`);
      if (main) {
        const branch = branchConfigs.find((item) => item.normal.includes(main.id));
        next = { position: main.id, completedPenaltyRoutes, branchId: branch?.entry, branchKind: branch ? 'normal' : undefined };
        label = main.name || `клетка ${main.id}`;
      } else {
        const route = destination.startsWith('route:') ? destination.slice(6) : '';
        const branch = branchConfigs.find((item) => item.long.includes(route) || item.short.includes(route));
        const penalty = penaltyConfigs.find((item) => item.route.includes(route));
        if (!branch && !penalty) throw new GameConflict('Такой клетки нет.');
        next = {
          position: (branch?.entry ?? penalty?.entry)!,
          routePosition: route,
          branchId: branch?.entry,
          branchKind: branch ? (branch.long.includes(route) ? 'long' : 'short') : undefined,
          penaltyRouteId: penalty?.id,
          completedPenaltyRoutes,
        };
        label = getRouteCellLabel(route);
      }
      if (sameDestination) next = current;
      if ((stage === 'arrival' || stage === 'branch') && !next.routePosition &&
        branchConfigs.some(({ entry }) => entry === next.position)) {
        next = { position: next.position, completedPenaltyRoutes };
      }
      if (stage === 'branch' && branchToChoose(next) === null) {
        throw new GameConflict('Выбери клетку входа в развилку.');
      }
      if (!['arrival', 'branch', 'roll'].includes(stage) &&
        (branchToChoose(next) !== null || next.position === maxPosition)) {
        throw new GameConflict('Для этого этапа выбери клетку после развилки или перед финишем.');
      }

      clearPlayerStage(player);
      db.prepare('UPDATE players SET next_dice_count = 1, next_roll_dice_effect = NULL WHERE id = ?').run(id);
      savePosition(id, next);
      const revision = randomUUID();
      db.prepare('UPDATE players SET move_revision = ? WHERE id = ?').run(revision, id);
      const moved = { id, name: player.name, color: player.color, icon: player.icon, ...next };
      if (stage === 'arrival' || stage === 'branch' || stage === 'selection') {
        if (sameDestination && previous?.cellTrapTitle) {
          viewing.assign(id, revision, next, [], {
            theme: previous.theme, contentType: previous.contentType, trapTitle: previous.cellTrapTitle,
          });
          prepareThemedViewing(moved, true);
        } else {
          finishLanding(moved, revision, next, [], false);
        }
        if (stage === 'selection' && !viewing.read(id)) throw new GameConflict('На этой клетке нет темы для просмотра.');
      } else if (stage === 'bonus') {
        bonuses.schedule(moved, sameDestination && previous?.rewatch === true);
      } else if (stage === 'roll' || stage === 'rolled') {
        for (let challenge = bonuses.pendingChallenge(id); challenge; challenge = bonuses.pendingChallenge(id)) {
          bonuses.consume(player, challenge.awardId, `Администратор закрыл испытание «${challenge.bonus.title}».`);
        }
        if (stage === 'rolled') prepareRoll(id, randomUUID(), revision, false);
      } else {
        viewing.assign(id, revision, next);
        const theme = viewing.read(id);
        const existing = sameDestination ? previous?.movie : undefined;
        const title = setup.title?.trim();
        const youtube = (theme?.contentType === 'youtube' || (sameDestination && previous?.contentType === 'youtube'))
          && stage !== 'reverse';
        const type = setup.contentType ?? existing?.contentType ?? (theme?.contentType === 'series' ? 'series' : 'movie');
        const catalog = type === 'series' ? wheelSeries : wheelMovies;
        const known = title && catalog.find((item) => [item.title, item.originalTitle]
          .some((name) => name.toLocaleLowerCase() === title.toLocaleLowerCase()));
        const movie = youtube ? undefined : title ? known || createManualMovie(title, type, '')
          : existing ? { ...existing, contentType: type } : undefined;
        if (!youtube && !movie) throw new GameConflict('Укажи название тайтла для этого этапа.');
        const finalZone = usesFinalZoneRules(next);
        const task: OnlineViewing = {
          id: revision,
          theme: youtube ? title || theme?.theme || previous?.theme || 'Видео' : theme?.theme || 'Назначено администратором',
          cellLabel: positionLabel(next),
          contentType: youtube ? 'youtube' : movie?.contentType ?? type,
          movie,
          sectors: movie && stage === 'assigned' ? [movie] : undefined,
          isPenalty: Boolean(next.penaltyRouteId),
          isFinalZone: finalZone,
          duration: movie?.contentType === 'series'
            ? (finalZone || bonuses.hasSerialManiac(id) ? 240 : setup.duration ?? (sameDestination ? previous?.duration : undefined) ?? 120)
            : undefined,
          watching: stage === 'watching' || stage === 'review',
          openReview: stage === 'review',
          adminAssigned: true,
          skipping: stage === 'reverse',
          sharedDeclined: true,
        };
        viewing.save(id, task);
      }
      db.prepare('INSERT INTO player_events (player_id, message, created_at) VALUES (?, ?, ?)')
        .run(id, `${player.name}: администратор задал этап «${adminPlayerStages[stage]}» · ${label}.`, new Date().toISOString());
    });
  }

  function resetPlayerCell(id: number) {
    const player = readProfile(id);
    if (!player) throw new GameConflict('Игрок ещё не настроил профиль или был удалён.');
    const destination = player.routePosition ? `route:${player.routePosition}` : `main:${player.position}`;
    moveFromAdmin(id, { destination, stage: 'arrival' });
  }

  function removePlayer(id: number) {
    return transaction(() => {
      clearTogether(id);
      shared.leave(id);
      return db.prepare('DELETE FROM players WHERE id = ?').run(id).changes;
    });
  }

  function declineLastTurn(id: number) {
    return transaction(() => {
      if (race.read().phase !== 'last-turns' || !race.read().remaining.includes(id)) {
        throw new GameConflict('Последний ход сейчас недоступен.');
      }
      if (bonuses.notice(id)?.landing) throw new GameConflict('Сначала заверши уже начатое движение.');
      shared.leave(id);
      viewing.clear(id);
      race.completeLastTurn(id);
      return snapshot(id);
    });
  }

  return {
    dailyLimitEnabled, setDailyLimit, placeTogetherTrap,
    race: () => transaction(() => { syncRace(); return race.read(); }),
    manageRace: (action: Parameters<typeof race.manage>[0], duration?: number) => {
      transaction(syncRace);
      return transaction(() => race.manage(action, duration));
    },
    requireRaceAction: (id: number) => {
      transaction(syncRace);
      race.requireAction(id);
    },
    declineLastTurn,
    readProfile, snapshot: (id: number) => transaction(() => { syncRace(); return snapshot(id); }), roll, move, chooseBranch, view, bonus, closeEffectNotice,
    rollEffectNotice, playerTrap, placePersonalTrap, placeBoardTrap, acknowledgeBonusLosses, completeChallenge, armTwoForOne,
    moveFromAdmin, resetPlayerCell, resetProgress, adminPlayerState, editCurrentTitle, removePlayer,
    currentViewing: viewing.read,
    adminBonuses: bonuses.adminList, manageAdminBonus,
  };
}
