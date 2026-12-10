import { randomInt, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { branchToChoose, getBackwardMovement, getBackwardSteps, getForwardMovement, type BoardPosition } from '../src/game/forwardMovement.ts';
import { usesFinalZoneRules } from '../src/game/filmRoulette.ts';
import { getGmtPlus5DayKey as gameDay, isBoardTrap } from '../src/game/effectState.ts';
import { gameBonuses } from '../src/game/bonuses.ts';
import { boardCells, branchConfigs, getRouteCellLabel, penaltyConfigs, type WatchedMovie } from '../src/game/model.ts';
import type { BonusAction, OnlineGame, OnlinePlayer, RollModifier, ViewingAction } from '../src/game/online.ts';
import { createBonusStore } from './bonuses.ts';
import { createBoardTrapStore } from './boardTraps.ts';
import { createViewingStore, GameConflict } from './viewing.ts';
import { createSharedWatchStore } from './sharedWatch.ts';
import { createManualMovie } from '../src/game/customWheelMovie.ts';
import type { LuckWheelEntry } from '../src/game/online.ts';
import { wheelMovies, wheelSeries, type WheelMovie } from '../src/game/wheelMovies.ts';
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
type HistoryRow = DiceRow & RollModifiers & { name: string; completed_at: string; cell_label: string; steps_moved: number; reverse: number };
const maxPosition = boardCells.at(-1)!.id;
const dailyLimit = process.env.KINORACE_ENFORCE_DAILY_LIMIT === '1' ? 2 : null;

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
  const bonuses = createBonusStore(db);
  const boardTraps = createBoardTrapStore(db);
  const viewing = createViewingStore(db);
  const shared = createSharedWatchStore(db, viewing);
  const profileQuery = db.prepare('SELECT id, name, color, icon, position, route_state FROM players WHERE id = ? AND name IS NOT NULL');
  const playerQuery = db.prepare('SELECT id, name, color, icon, position, route_state FROM players WHERE name IS NOT NULL ORDER BY id');
  const pendingQuery = db.prepare(`
    SELECT id, value, second_value, sides, second_sides, reverse, modifier,
      modifier_details, consumed_effects, halted, disorientation_values
    FROM rolls WHERE player_id = ? AND completed_at IS NULL
  `);
  const lastMoveQuery = db.prepare('SELECT id FROM rolls WHERE player_id = ? AND completed_at IS NOT NULL ORDER BY completed_at DESC, rowid DESC LIMIT 1');
  const historyQuery = db.prepare(`
    SELECT players.name, rolls.value, rolls.second_value, rolls.completed_at, rolls.cell_label, rolls.steps_moved, rolls.reverse, rolls.modifier, rolls.modifier_details
    FROM rolls JOIN players ON players.id = rolls.player_id
    WHERE rolls.completed_at IS NOT NULL ORDER BY rolls.completed_at, rolls.rowid
  `);

  function readProfile(id: number) {
    const row = profileQuery.get(id) as PlayerRow | undefined;
    return row && playerFromRow(row);
  }

  function movesLeft(id: number, now: Date) {
    if (dailyLimit === null) return null;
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
    const players = (playerQuery.all() as PlayerRow[]).map(playerFromRow);
    const player = players.find((item) => item.id === id);
    if (!player) throw new GameConflict('Сначала настрой профиль.');
    const now = new Date();
    players.forEach((participant) => bonuses.addToProfile(participant, now));
    const history = (historyQuery.all() as HistoryRow[]).flatMap((row) => [
      {
        message: `${row.name} бросил кубик${row.reverse ? ' назад' : ''}${rollModifiers(row)
          .map(({ value, label }) => ` · ${value > 0 ? '+' : ''}${value} от «${label}»`).join('')}`,
        createdAt: row.completed_at,
        type: 'dice-roll' as const,
        diceValues: diceValues(row),
      },
      {
        message: `${row.name} сделал ход (${row.steps_moved} шагов${row.reverse || row.value + (row.second_value ?? 0) + row.modifier < 0 ? ' назад' : ''}). Остановка: ${row.cell_label}.`,
        createdAt: row.completed_at,
      },
    ]);
    const events = db.prepare('SELECT player_id, message, created_at, watched_movie FROM player_events ORDER BY id').all();
    for (const event of events) {
      history.push({ message: String(event.message), createdAt: String(event.created_at) });
      if (event.watched_movie) {
        const owner = players.find((item) => item.id === event.player_id);
        if (owner) (owner.watchedMovies ??= []).push(JSON.parse(String(event.watched_movie)) as WatchedMovie);
      }
    }
    history.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const task = viewing.read(id);
    const group = shared.groupFor(id);
    const pending = pendingQuery.get(id) as Omit<RollRow, 'completed_at' | 'kino_vid'> | undefined;
    const reversePending = Boolean(task?.skipping);
    const count = reversePending ? 1 : nextDiceCount(player);
    const notice = bonuses.notice(id);
    return {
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
      bonusWheel: bonuses.read(player),
      pendingChallenge: bonuses.pendingChallenge(id),
      effectNotice: notice ? { id: notice.id, title: notice.title, message: notice.message, d8: notice.d8 } : null,
      cinephileActive: bonuses.hasDailyCinephile(id, now),
      holdOnUntil: bonuses.holdOnUntil(id, now),
      bonusLosses: bonuses.losses(id),
      kinoVidX: bonuses.kinoVidValue(),
      nextDiceCount: count,
      nextDiceSides: bonuses.diceSides(player, count, reversePending),
      nextRollEffects: bonuses.rollEffectNames(player, reversePending, sharedBonus(id)),
      reversePending,
      sharedInvite: notice?.landing ? null : shared.invite(player, task),
      sharedStatus: group && !task ? 'waiting-reviews'
        : group && group.host_id !== id && !group.movie && task?.contentType !== 'youtube' ? 'waiting-title' : null,
      sharedBonus: player.branchKind === 'short' ? 0 : sharedBonus(id),
      canRerollShared: !group || (group.host_id === id && shared.canReroll(group)),
      lastMoveId: lastMoveId(id),
      branchChoice: task?.skipping || notice?.landing ? null : branchToChoose(player),
      movesLeft: movesLeft(id, now),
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

  function savePosition(id: number, { position, ...route }: BoardPosition) {
    db.prepare('UPDATE players SET position = ?, route_state = ? WHERE id = ?').run(position, JSON.stringify(route), id);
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

  function closeEffectNotice(id: number, noticeId: string) {
    return transaction(() => {
      const notice = bonuses.notice(id);
      if (notice?.id === noticeId && notice.d8?.value === null) {
        throw new GameConflict('Сначала брось D8.');
      }
      bonuses.clearNotice(id, noticeId);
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
      db.prepare('UPDATE rolls SET cell_label = ? WHERE player_id = ? AND id = ?')
        .run(positionLabel(landing), id, rollId);
      if (repelled) bonuses.record(player, `«Отталкиватель» отбросил маркер назад. Остановка: ${positionLabel(position)}.`, new Date().toISOString());
      else bonuses.record(player, `попал под магнит игрока ${sequence.ownerName} и притянулся на клетку ${positionLabel(position)}.`, new Date().toISOString());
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

  function roll(id: number, rollId: string, previousMoveId: string | null, reverse = false) {
    return transaction(() => {
      const player = readProfile(id);
      if (!player) throw new GameConflict('Сначала настрой профиль.');
      const existing = db.prepare('SELECT id FROM rolls WHERE player_id = ? AND id = ?').get(id, rollId);
      if (existing || pendingQuery.get(id)) return snapshot(id);
      if (previousMoveId !== lastMoveId(id)) throw new GameConflict('Ход уже изменился. Поле обновлено.');
      requireNoticeClosed(id);
      const task = viewing.read(id);
      if (bonuses.read(player)) throw new GameConflict('Сначала закончи с колесом приколов.');
      if (reverse !== Boolean(task?.skipping)) throw new GameConflict('Доступное действие изменилось. Поле обновлено.');
      if (bonuses.holdOnUntil(id, new Date())) {
        throw new GameConflict('«Тааак, падажжи»: бросить кубики можно после 18:00 GMT+5.');
      }
      if (!reverse) {
        if (bonuses.pendingChallenge(id)) throw new GameConflict('Сначала зафиксируй результат испытания.');
        if (player.position >= maxPosition) throw new GameConflict('Ты уже на финише.');
        if (branchToChoose(player) !== null) throw new GameConflict('Сначала выбери маршрут.');
        if (task) throw new GameConflict('Сначала заверши просмотр.');
        if (shared.groupFor(id)) throw new GameConflict('Дождись завершения совместного просмотра.');
        if (movesLeft(id, new Date()) === 0) throw new GameConflict('Дневные броски закончились.');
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
    });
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
      if (!roll.reverse && movesLeft(id, now) === 0) throw new GameConflict('Дневные броски закончились.');
      const { id: _id, name: _name, color: _color, icon: _icon, ...start } = player;
      const total = roll.halted ? 0 : roll.value + (roll.second_value ?? 0) + roll.modifier;
      const result = total === 0 ? { position: start, steps: [], countedSteps: 0 }
        : roll.reverse || total < 0 ? getBackwardMovement(start, Math.abs(total))
          : getForwardMovement(applyStepwalkers(player, start), total);
      const repelled = result.steps.length ? repelFromLanding(player, result.position) : undefined;
      const excluded = roll.reverse ? viewing.completeSkip(player, now) : [];
      const magnet = !repelled && prepareMagnet(player, result.position, rollId, excluded, Boolean(roll.kino_vid));
      const landing = repelled || magnet ? result.position : applyStepwalkers(player, result.position);
      const label = positionLabel(landing);
      savePosition(id, landing);
      if (!roll.reverse) {
        db.prepare('UPDATE players SET shared_roll_bonus = 0, next_dice_count = 1, next_roll_dice_effect = NULL WHERE id = ?').run(id);
      }
      db.prepare('UPDATE players SET move_revision = ? WHERE id = ?').run(rollId, id);
      db.prepare(`
        UPDATE rolls SET completed_at = ?, completed_day = ?, cell_label = ?, steps_moved = ?
        WHERE player_id = ? AND id = ?
      `).run(now.toISOString(), roll.reverse ? null : gameDay(now), label, result.countedSteps, id, rollId);
      if (repelled) {
        const distance = repelled.countedSteps;
        const message = `Сработал «Отталкиватель» игрока ${repelled.owner}. Назад на ${distance} ${distance === 1 ? 'клетку' : 'клетки'}.`;
        bonuses.prepareLandingNotice(id, 'Вас оттолкнули', message, {
          rollId, excluded, position: repelled.position, steps: repelled.steps, kinoVid: Boolean(roll.kino_vid),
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
      if (shared.invite(player, before)) throw new GameConflict('Сначала ответь на приглашение.');
      const group = shared.groupFor(id);
      if (group && group.host_id !== id && ((!group.movie && before?.contentType !== 'youtube') ||
        !['view-start', 'view-review', 'view-skip'].includes(action.type))) {
        throw new GameConflict('Тайтл для совместного просмотра выбирает первый игрок.');
      }
      if (group && action.type === 'view-reroll' && !shared.canReroll(group)) {
        throw new GameConflict('Совместный просмотр уже начался. Рерол недоступен.');
      }
      if (action.type === 'view-skip' && before?.id === action.taskId && before.movie && bonuses.cantRefuseAward(id)) {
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
        else if (group.host_id === id) {
          const task = viewing.read(id);
          if (task && (task.movie !== undefined || group.movie) &&
            ['view-spin', 'view-reroll', 'view-undo-reroll', 'view-link', 'view-duration', 'view-letter'].includes(action.type)) {
            shared.publish(group, task);
          }
        }
      }
      return snapshot(id);
    });
  }

  function bonus(id: number, action: BonusAction) {
    return transaction(() => {
      const player = readProfile(id);
      if (!player) throw new GameConflict('Сначала настрой профиль.');
      if (shared.groupFor(id)) throw new GameConflict('Дождись завершения совместного просмотра.');
      requireNoticeClosed(id);
      const awarded = bonuses.act(player, action);
      if (awarded && bonuses.cancelNegativeAward(player, awarded)) return { game: snapshot(id) };
      if (awarded?.effectId === 'leaky-pocket') bonuses.applyLeakyPocket(player, awarded.id);
      if (awarded?.effectId === 'sputnik-vv') bonuses.applySputnik(player, awarded.id);
      if (awarded?.effectId === 'cinephile') bonuses.applyCinephile(player, awarded.id);
      if (awarded?.effectId === 'fast-pass') bonuses.applyFastPass(player, awarded.id);
      if (awarded?.effectId === 'hold-on') bonuses.announceHoldOn(id);
      if (awarded?.effectId !== 'forgot-something') return { game: snapshot(id) };
      const steps = getBackwardSteps({
        position: player.position,
        routePosition: player.routePosition,
        branchKind: player.branchKind,
        branchId: player.branchId,
        penaltyRouteId: player.penaltyRouteId,
        completedPenaltyRoutes: player.completedPenaltyRoutes,
      }, 3, false);
      const landing = steps.at(-1);
      if (landing) {
        savePosition(id, landing);
        db.prepare('UPDATE players SET move_revision = ? WHERE id = ?').run(randomUUID(), id);
      }
      bonuses.consume(player, awarded.id,
        `«Кое-что забыл» сработал после колеса приколов. Шагов назад: ${steps.length}. Остановка: ${positionLabel(landing ?? player)}. Просмотр не назначен.`);
      return { game: snapshot(id), steps };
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

  function placeBoardTrap(id: number, bonusId: string, cellKeys: string[], selectedTheme?: string) {
    return transaction(() => {
      requireNoticeClosed(id);
      const player = readProfile(id);
      if (!player) throw new GameConflict('Сначала настрой профиль.');
      const trap = gameBonuses.find((effect) => isBoardTrap(effect.id) &&
        bonuses.activeAward(id, effect.id, bonusId));
      if (!trap || !isBoardTrap(trap.id)) throw new GameConflict('Эта ловушка недоступна.');
      const theme = boardTraps.place(id, trap.id, cellKeys, selectedTheme);
      const labels = cellKeys.map((key) => key.startsWith('board:') ? key.slice(6) : getRouteCellLabel(key.slice(6)));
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

  function moveFromAdmin(id: number, destination: string) {
    return transaction(() => {
      const player = readProfile(id);
      if (!player) throw new GameConflict('Игрок ещё не настроил профиль или был удалён.');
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
      db.prepare('DELETE FROM rolls WHERE player_id = ? AND completed_at IS NULL').run(id);
      shared.leave(id);
      viewing.clear(id);
      bonuses.clear(id);
      const notice = bonuses.notice(id);
      if (notice) bonuses.clearNotice(id, notice.id);
      db.prepare('UPDATE players SET next_roll_dice_effect = NULL WHERE id = ?').run(id);
      savePosition(id, next);
      db.prepare('UPDATE players SET move_revision = ? WHERE id = ?').run(randomUUID(), id);
      db.prepare('INSERT INTO player_events (player_id, message, created_at) VALUES (?, ?, ?)')
        .run(id, `${player.name} перемещён администратором · ${label}`, new Date().toISOString());
    });
  }

  function removePlayer(id: number) {
    return transaction(() => {
      shared.leave(id);
      return db.prepare('DELETE FROM players WHERE id = ?').run(id).changes;
    });
  }

  return {
    readProfile, snapshot: (id: number) => transaction(() => snapshot(id)), roll, move, chooseBranch, view, bonus, closeEffectNotice,
    rollEffectNotice, playerTrap, placePersonalTrap, placeBoardTrap, acknowledgeBonusLosses, completeChallenge, armTwoForOne, moveFromAdmin, removePlayer,
  };
}
