import { randomInt, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { finalCellBacktrack, finalCellBacktrackChance, gameBonuses } from '../src/game/bonuses.ts';
import { usesFinalZoneRules } from '../src/game/filmRoulette.ts';
import { getGmtPlus5DayKey, getGmtPlus5HoldOnWindow } from '../src/game/effectState.ts';
import { getChallengeResult, isOnlineChallenge, onlineChallengeIds } from '../src/game/bonusChallenges.ts';
import type { BoardPosition, MovementStep } from '../src/game/forwardMovement.ts';
import type { PlayerBonus } from '../src/game/model.ts';
import type { BonusAction, EffectNotice, OnlinePlayer, OnlineSlot, RollModifier } from '../src/game/online.ts';
import { GameConflict } from './viewing.ts';
import type { WheelMovie } from '../src/game/wheelMovies.ts';

const flatModifiers = new Map([
  ['quick-step', 1], ['sprint', 2], ['slow-stroll', -1], ['slow-mo', -2],
]);
const definitions = new Map([...gameBonuses, finalCellBacktrack].map((bonus) => [bonus.id, bonus]));
const dieModifiers = new Map([
  ['mighty-die', 8], ['weak-cubes', 4],
]);
const holdOnNotice = 'Завтра с 00:00 до 18:00 по GMT+5 бросать кубики нельзя.';

type Award = {
  id: string; winner_id: string; awarded_at: string; used_at: string | null;
  is_transfer: number; is_admin: number; challenge_modifier: number | null; armed: number; hold_started: number;
};
type Disorientation = {
  owner_id: number | null;
  owner_name: string;
  first_value: number;
  second_value: number;
  placed_at: string;
};
type SlimeHit = {
  id: string;
  owner_id: number | null;
  owner_name: string;
  cell_key: string;
  triggered_at: string;
};
type PersonalTrapKind = 'negativist' | 'green-elephant';
type PersonalTrap = {
  id: string; effect_id: PersonalTrapKind; owner_id: number | null;
  owner_name: string; placed_at: string; title_data: string | null;
};
type LandingMovement = {
  kind?: 'repulsion' | 'magnet'; position: BoardPosition; steps: MovementStep[];
  rollId: string; excluded: string[]; kinoVid: boolean; ownerName?: string;
  countedSteps?: number;
};
type LandingNotice = LandingMovement | {
  kind: 'slime'; kinoVid: boolean; magnet?: { message: string; movement: LandingMovement };
};

function allowsSector(player: OnlinePlayer, id: string) {
  return !usesFinalZoneRules(player) || (id !== 'quick-step' && id !== 'sprint');
}

function changesRollTotal(id: string) {
  return flatModifiers.has(id) || id === 'accounting-mixup';
}

export function createBonusStore(db: DatabaseSync) {
  function slimeHits(playerId: number) {
    return db.prepare('SELECT * FROM slime_hits WHERE player_id = ? ORDER BY rowid').all(playerId) as SlimeHit[];
  }

  function addSlimeHit(player: OnlinePlayer, trap: { id: string; cell_key: string; owner_id: number }, ownerName: string) {
    db.prepare(`
      INSERT INTO slime_hits (id, player_id, owner_id, owner_name, cell_key, triggered_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(trap.id, player.id, trap.owner_id, ownerName, trap.cell_key, new Date().toISOString());
  }
  function hasDailyCinephile(playerId: number, now: Date) {
    const day = getGmtPlus5DayKey(now);
    return awards(playerId).some(({ winner_id, awarded_at }) =>
      winner_id === 'cinephile' && getGmtPlus5DayKey(new Date(awarded_at)) === day,
    );
  }

  function read(player: OnlinePlayer) {
    const row = db.prepare('SELECT id, sectors, winner_id FROM bonus_wheels WHERE player_id = ? AND awarded_at IS NULL')
      .get(player.id) as { id: string; sectors: string; winner_id: string | null } | undefined;
    if (!row) return null;
    const now = new Date();
    const dailyExcluded = new Set<string>();
    if (!row.winner_id) {
      if (hasDailyCinephile(player.id, now)) dailyExcluded.add('cinephile');
      const day = getGmtPlus5DayKey(now);
      const challengeSpins = db.prepare(`
        SELECT winner_id, COALESCE(spun_at, awarded_at) AS played_at FROM bonus_wheels
        WHERE player_id = ? AND is_admin = 0 AND is_transfer = 0
          AND winner_id IN (${onlineChallengeIds.map(() => '?').join(', ')})
      `).all(player.id, ...onlineChallengeIds) as { winner_id: string; played_at: string | null }[];
      for (const { winner_id, played_at } of challengeSpins) {
        if (played_at && getGmtPlus5DayKey(new Date(played_at)) === day) dailyExcluded.add(winner_id);
      }
    }
    const storedIds = JSON.parse(row.sectors) as string[];
    const ids = !row.winner_id && personalTraps(player.id, 'negativist').length
      ? [...gameBonuses.filter(({ category }) => category === 'negative').map(({ id }) => id),
        ...storedIds.filter((id) => id === finalCellBacktrack.id)]
      : storedIds;
    const sectors = ids
      .filter((id) => row.winner_id !== null || (allowsSector(player, id) && !dailyExcluded.has(id)))
      .map((id) => definitions.get(id)!);
    return { id: row.id, sectors, winnerId: row.winner_id };
  }

  function clear(playerId: number) {
    db.prepare('DELETE FROM bonus_wheels WHERE player_id = ? AND awarded_at IS NULL').run(playerId);
  }

  function schedule(player: OnlinePlayer, negativeOnly = false) {
    const sectors = gameBonuses
      .filter(({ id, category }) => allowsSector(player, id) && (!negativeOnly || category === 'negative'))
      .map(({ id }) => id);
    if (player.position === 100 && !player.routePosition) sectors.push(finalCellBacktrack.id);
    for (let index = sectors.length - 1; index > 0; index--) {
      const other = randomInt(index + 1);
      [sectors[index], sectors[other]] = [sectors[other], sectors[index]];
    }
    db.prepare('INSERT INTO bonus_wheels (id, player_id, sectors) VALUES (?, ?, ?)')
      .run(randomUUID(), player.id, JSON.stringify(sectors));
  }

  function record(player: OnlinePlayer, message: string, now: string) {
    db.prepare('INSERT INTO player_events (player_id, message, created_at) VALUES (?, ?, ?)')
      .run(player.id, `${player.name}: ${message}`, now);
  }

  function act(player: OnlinePlayer, action: BonusAction) {
    const wheel = read(player);
    if (!wheel || wheel.id !== action.wheelId) {
      if (db.prepare('SELECT 1 FROM bonus_wheels WHERE id = ? AND player_id = ? AND awarded_at IS NOT NULL')
        .get(action.wheelId, player.id)) return;
      throw new GameConflict('Колесо приколов уже изменилось. Поле обновлено.');
    }
    if (action.type === 'bonus-spin') {
      if (!wheel.winnerId) {
        const backtrack = wheel.sectors.find(({ id }) => id === finalCellBacktrack.id);
        const normal = wheel.sectors.filter(({ id }) => id !== finalCellBacktrack.id);
        const winner = backtrack && (!normal.length || randomInt(100) < finalCellBacktrackChance)
          ? backtrack : normal[randomInt(normal.length)];
        db.prepare('UPDATE bonus_wheels SET winner_id = ?, sectors = ?, spun_at = ? WHERE id = ?')
          .run(winner.id, JSON.stringify(wheel.sectors.map(({ id }) => id)), new Date().toISOString(), wheel.id);
        const trap = personalTraps(player.id, 'negativist')[0];
        if (trap) consumePersonalTrap(player, trap, 'в колесе приколов остались только негативные эффекты.');
      }
      return;
    }
    if (!wheel.winnerId) throw new GameConflict('Сначала прокрути колесо приколов.');
    const now = new Date().toISOString();
    db.prepare('UPDATE bonus_wheels SET awarded_at = ? WHERE id = ?').run(now, wheel.id);
    record(player, `в колесе приколов выпал эффект «${definitions.get(wheel.winnerId)!.title}».`, now);
    return { id: wheel.id, effectId: wheel.winnerId };
  }

  function awards(playerId: number) {
    return db.prepare(`
      SELECT id, winner_id, awarded_at, used_at, is_transfer, is_admin, challenge_modifier, armed, hold_started FROM bonus_wheels
      WHERE player_id = ? AND awarded_at IS NOT NULL ORDER BY awarded_at, rowid
    `).all(playerId) as Award[];
  }

  function pendingChallenge(playerId: number) {
    const award = awards(playerId).find(({ winner_id, used_at }) => !used_at && isOnlineChallenge(winner_id));
    return award ? { awardId: award.id, bonus: definitions.get(award.winner_id)! } : null;
  }

  function completeChallenge(player: OnlinePlayer, bonusId: string, value: number | null) {
    const award = awards(player.id).find(({ id, winner_id }) => id === bonusId && isOnlineChallenge(winner_id));
    if (!award) throw new GameConflict('Это испытание недоступно.');
    if (award.used_at) return;
    const outcome = getChallengeResult(award.winner_id, value);
    if (!outcome) throw new GameConflict('Введи результат в указанном диапазоне.');
    const title = definitions.get(award.winner_id)!.title;
    const shown = outcome.modifier > 0 ? `+${outcome.modifier}` : String(outcome.modifier);
    consume(player, award.id, `испытание «${title}» завершено (${outcome.label}). К следующему броску: ${shown}.`);
    db.prepare('UPDATE bonus_wheels SET challenge_modifier = ? WHERE id = ?').run(outcome.modifier, award.id);
  }

  function addToProfile(player: OnlinePlayer, now: Date) {
    const counts = { positive: 0, neutral: 0, negative: 0, trap: 0 };
    for (const award of awards(player.id)) {
      if (award.winner_id === finalCellBacktrack.id) continue;
      const definition = definitions.get(award.winner_id)!;
      if (!award.is_transfer && !award.is_admin) counts[definition.category]++;
      const effect: PlayerBonus = {
        ...definition, id: award.id, effectId: definition.id, receivedAt: award.awarded_at,
        source: award.is_admin ? 'admin' : award.is_transfer ? 'transfer' : 'wheel',
        armed: award.armed === 1,
      };
      if (award.used_at || (award.winner_id === 'hold-on' && syncHoldOn(player, award, now))) {
        (player.appliedBonuses ??= []).push(effect);
      } else {
        (player.activeBonuses ??= []).push(effect);
      }
    }
    player.bonusWheelCounts = counts;
    for (const trap of personalTraps(player.id)) {
      const movie = trap.title_data ? JSON.parse(trap.title_data) as WheelMovie : undefined;
      (player.activeBonuses ??= []).push({
        ...definitions.get(trap.effect_id)!, id: trap.id, effectId: trap.effect_id,
        receivedAt: trap.placed_at, ownerPlayerId: trap.owner_id ?? undefined, targetPlayerId: player.id,
        source: 'player', customTitle: movie?.title, customImdbUrl: movie?.sourceUrl,
      });
    }
    for (const hit of slimeHits(player.id)) {
      (player.activeBonuses ??= []).push({
        ...definitions.get('sticky-slime')!,
        id: hit.id, effectId: 'sticky-slime-penalty',
        description: 'Отнимает 1 от результата следующего броска.', category: 'negative', timing: 'automatic',
        receivedAt: hit.triggered_at, targetCell: hit.cell_key, source: 'cell-trap',
        targetPlayerId: player.id, ownerPlayerId: hit.owner_id ?? undefined,
      });
    }
    const trap = disorientation(player.id);
    if (trap) {
      (player.activeBonuses ??= []).push({
        ...definitions.get('disorientation')!,
        id: `disorientation-${player.id}`,
        effectId: 'disorientation',
        receivedAt: trap.placed_at,
        targetPlayerId: player.id,
        ownerPlayerId: trap.owner_id ?? undefined,
        triggerValues: [trap.first_value, trap.second_value],
        source: 'player',
      });
    }
  }

  function holdOnUntil(playerId: number, now: Date) {
    const time = now.getTime();
    const windows = awards(playerId).filter(({ winner_id, used_at }) => winner_id === 'hold-on' && !used_at)
      .map(({ awarded_at }) => getGmtPlus5HoldOnWindow(awarded_at))
      .filter(({ startsAt, endsAt }) => startsAt <= time && time < endsAt);
    return windows.length ? Math.max(...windows.map(({ endsAt }) => endsAt)) : null;
  }

  function syncHoldOn(player: OnlinePlayer, award: Award, now: Date) {
    const { startsAt, endsAt } = getGmtPlus5HoldOnWindow(award.awarded_at);
    if (now.getTime() < startsAt) return false;
    if (!award.hold_started) {
      db.prepare('UPDATE bonus_wheels SET hold_started = 1 WHERE id = ?').run(award.id);
      const appliedAt = award.is_transfer ? now : new Date(startsAt);
      record(player, '«Тааак, падажжи» сработал: бросить кубики можно после 18:00 GMT+5.', appliedAt.toISOString());
    }
    if (now.getTime() < endsAt) return false;
    const expiredAt = new Date(endsAt).toISOString();
    db.prepare('UPDATE bonus_wheels SET used_at = ? WHERE id = ?').run(expiredAt, award.id);
    record(player, '«Тааак, падажжи» закончился. Можно бросать кубики.', expiredAt);
    return true;
  }

  function announceHoldOn(playerId: number, announce = true) {
    if (announce) saveNotice(playerId, 'Тааак, падажжи', holdOnNotice);
  }

  function armTwoForOne(player: OnlinePlayer, bonusId: string) {
    const award = activeAward(player.id, 'two-for-one', bonusId);
    if (!award) throw new GameConflict('Этот бонус недоступен.');
    if (award.armed) return;
    db.prepare('UPDATE bonus_wheels SET armed = 1 WHERE id = ?').run(award.id);
    record(player, 'подготовил «Два по цене одного» к следующему просмотру сериала.', new Date().toISOString());
  }

  function losses(playerId: number) {
    return db.prepare('SELECT id, title, activity FROM bonus_losses WHERE player_id = ? ORDER BY id')
      .all(playerId) as { id: number; title: string; activity: number }[];
  }

  function acknowledgeLosses(playerId: number, throughId: number) {
    db.prepare('DELETE FROM bonus_losses WHERE player_id = ? AND id <= ?').run(playerId, throughId);
  }

  function notifyLoss(target: OnlinePlayer, award: Award) {
    db.prepare('INSERT INTO bonus_losses (player_id, title) VALUES (?, ?)')
      .run(target.id, definitions.get(award.winner_id)!.title);
  }

  function notifyActivity(playerId: number, title: string) {
    db.prepare('INSERT INTO bonus_losses (player_id, title, activity) VALUES (?, ?, 1)').run(playerId, title);
  }

  function lowestRatedAward(playerId: number) {
    return awards(playerId).find(({ winner_id, used_at }) => winner_id === 'maybe-wrong' && !used_at);
  }

  function consume(player: OnlinePlayer, awardId: string, message: string) {
    const now = new Date().toISOString();
    db.prepare('UPDATE bonus_wheels SET used_at = ? WHERE id = ? AND player_id = ?')
      .run(now, awardId, player.id);
    record(player, message, now);
  }

  function notice(playerId: number) {
    const row = db.prepare('SELECT id, title, message, d8_value, repulsion FROM effect_notices WHERE player_id = ?')
      .get(playerId) as {
        id: string; title: string; message: string; d8_value: number | null; repulsion: string | null;
      } | undefined;
    if (!row) return null;
    const { d8_value, repulsion, ...notice } = row;
    const result: EffectNotice & { landing: LandingNotice | null } = {
      ...notice,
      message: row.title === 'Тааак, падажжи' ? holdOnNotice : row.message,
      d8: row.title === 'KinoVid-26' ? { value: d8_value } : null,
      landing: repulsion ? JSON.parse(repulsion) : null,
    };
    return result;
  }

  function prepareLandingNotice(playerId: number, title: string, message: string, sequence: LandingNotice) {
    db.prepare('INSERT INTO effect_notices (player_id, id, title, message, repulsion) VALUES (?, ?, ?, ?, ?)')
      .run(playerId, randomUUID(), title, message, JSON.stringify(sequence));
  }

  function saveNotice(playerId: number, title: string, message: string) {
    db.prepare('INSERT INTO effect_notices (player_id, id, title, message) VALUES (?, ?, ?, ?)')
      .run(playerId, randomUUID(), title, message);
  }

  function clearNotice(playerId: number, noticeId: string) {
    db.prepare('DELETE FROM effect_notices WHERE player_id = ? AND id = ?').run(playerId, noticeId);
  }

  function kinoVidValue() {
    return Number(db.prepare('SELECT kino_vid_x FROM game_effect_state WHERE id = 1').get()?.kino_vid_x);
  }

  function prepareKinoVid(player: OnlinePlayer) {
    saveNotice(player.id, 'KinoVid-26', 'Нажми на D8, чтобы определить новое значение X.');
  }

  function rollKinoVid(player: OnlinePlayer, noticeId: string) {
    const pending = notice(player.id);
    if (pending?.id !== noticeId || !pending.d8) throw new GameConflict('Этот бросок D8 недоступен.');
    if (pending.d8.value !== null) return;
    const result = randomInt(1, 9);
    const previous = kinoVidValue();
    const next = Math.max(0, previous + (result <= 5 ? 1 : -1));
    db.prepare('UPDATE game_effect_state SET kino_vid_x = ? WHERE id = 1').run(next);
    const message = `На D8 выпало ${result}. Значение X: ${previous} → ${next}.`;
    db.prepare('UPDATE effect_notices SET d8_value = ?, message = ? WHERE player_id = ? AND id = ?')
      .run(result, message, player.id, noticeId);
    record(player, `«KinoVid-26» после завершения движения. ${message}`, new Date().toISOString());
  }

  function applySputnik(player: OnlinePlayer, awardId: string, announce = true) {
    const previous = kinoVidValue();
    const next = Math.max(0, previous - 1);
    db.prepare('UPDATE game_effect_state SET kino_vid_x = ? WHERE id = 1').run(next);
    const message = `Значение X для KinoVid-26: ${previous} → ${next}.`;
    consume(player, awardId, `«SputnikVV» сработал. ${message}`);
    if (announce) saveNotice(player.id, 'SputnikVV', message);
  }

  function applyCinephile(player: OnlinePlayer, awardId: string, announce = true) {
    const message = 'Сегодня доступен третий бросок и просмотр. Дополнительный ход действует до конца дня по GMT+5.';
    consume(player, awardId, `«Киноман» сработал. ${message}`);
    if (announce) saveNotice(player.id, 'Киноман', message);
  }

  function activeAward(playerId: number, effectId: string, awardId?: string) {
    return awards(playerId).find(({ id, winner_id, used_at }) =>
      winner_id === effectId && !used_at && (awardId === undefined || id === awardId),
    );
  }

  function applyFastPass(player: OnlinePlayer, awardId: string, announce = true) {
    const negative = awards(player.id).filter(({ winner_id, used_at }) =>
      !used_at && definitions.get(winner_id)?.category === 'negative',
    );
    const traps = personalTraps(player.id);
    const disoriented = disorientation(player.id);
    const total = negative.length + traps.length + Number(Boolean(disoriented));
    if (!total) return;
    const index = randomInt(total);
    const cancelled = negative[index];
    const trap = traps[index - negative.length];
    const title = cancelled ? definitions.get(cancelled.winner_id)!.title
      : trap ? definitions.get(trap.effect_id)!.title : 'Дезориентация';
    const message = `Отменён активный эффект «${title}».`;
    if (cancelled) consume(player, cancelled.id, `Fast-pass. ${message}`);
    else if (trap) db.prepare('DELETE FROM personal_traps WHERE id = ?').run(trap.id);
    else db.prepare('DELETE FROM disorientation_traps WHERE target_id = ?').run(player.id);
    consume(player, awardId, `«Fast-pass» сработал. ${message}`);
    if (announce) saveNotice(player.id, 'Fast-pass', message);
  }

  function cancelNegativeAward(player: OnlinePlayer, award: { id: string; effectId: string }, announce = true) {
    const protection = definitions.get(award.effectId)?.category === 'negative' && activeAward(player.id, 'fast-pass');
    if (!protection) return false;
    const message = `Отменён выпавший эффект «${definitions.get(award.effectId)!.title}».`;
    consume(player, protection.id, `«Fast-pass» сработал. ${message}`);
    consume(player, award.id, `Fast-pass. ${message}`);
    if (announce) saveNotice(player.id, 'Fast-pass', message);
    return true;
  }

  function activePositive(playerId: number) {
    return awards(playerId).filter(({ winner_id, used_at }) =>
      !used_at && definitions.get(winner_id)?.category === 'positive',
    );
  }

  function resolvePositiveLoss(target: OnlinePlayer, positive: Award[], source: string, external = false) {
    if (!positive.length) return 'Активных положительных эффектов не было.';
    const lost = positive[randomInt(positive.length)];
    const title = definitions.get(lost.winner_id)!.title;
    const insurance = positive.find(({ winner_id }) => winner_id === 'insurance');
    if (insurance) {
      const message = lost.id === insurance.id
        ? 'Страховка сработала и израсходована.'
        : `Страховка защитила «${title}» и израсходована.`;
      consume(target, insurance.id, `${source}. ${message}`);
      if (external) notifyLoss(target, insurance);
      return message;
    }
    const message = `Потерян положительный эффект «${title}».`;
    consume(target, lost.id, `${source}. ${message}`);
    if (external) notifyLoss(target, lost);
    return message;
  }

  function applyLeakyPocket(player: OnlinePlayer, awardId: string, announce = true) {
    const message = resolvePositiveLoss(player, activePositive(player.id), '«Дырявый карман»');
    consume(player, awardId, `«Дырявый карман» сработал. ${message}`);
    if (announce) saveNotice(player.id, 'Дырявый карман', message);
  }

  function grantFromAdmin(player: OnlinePlayer, effectId: string) {
    const definition = gameBonuses.find(({ id }) => id === effectId);
    if (!definition) throw new GameConflict('Такого бонуса нет.');
    const id = randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO bonus_wheels (id, player_id, sectors, winner_id, awarded_at, is_admin)
      VALUES (?, ?, '[]', ?, ?, 1)
    `).run(id, player.id, effectId, now);
    record(player, `администратор выдал «${definition.title}».`, now);
    return { id, effectId };
  }

  function adminList(playerId: number): OnlineSlot['bonuses'] {
    const list: OnlineSlot['bonuses'] = awards(playerId).map((award) => ({
      id: award.id, title: definitions.get(award.winner_id)!.title, state: award.used_at ? 'used' : 'active',
    }));
    for (const trap of personalTraps(playerId)) {
      list.push({ id: trap.id, title: definitions.get(trap.effect_id)!.title, state: 'active' });
    }
    if (disorientation(playerId)) list.push({ id: `disorientation-${playerId}`, title: 'Дезориентация', state: 'active' });
    for (const hit of slimeHits(playerId)) {
      list.push({ id: hit.id, title: `Липкая жижа · ${hit.cell_key}`, state: 'active' });
    }
    for (const trap of db.prepare('SELECT id, effect_id, cell_key FROM board_traps WHERE owner_id = ? ORDER BY rowid').all(playerId)) {
      list.push({ id: String(trap.id), title: `${definitions.get(String(trap.effect_id))!.title} · ${trap.cell_key}`, state: 'placed' });
    }
    return list;
  }

  function removeFromAdmin(player: OnlinePlayer, bonusId: string) {
    const entry = adminList(player.id).find(({ id }) => id === bonusId);
    if (!entry) throw new GameConflict('Этот бонус уже недоступен.');
    if (bonusId === `disorientation-${player.id}`) {
      db.prepare('DELETE FROM disorientation_traps WHERE target_id = ?').run(player.id);
    } else {
      db.prepare('DELETE FROM bonus_wheels WHERE id = ? AND player_id = ? AND awarded_at IS NOT NULL').run(bonusId, player.id);
      db.prepare('DELETE FROM personal_traps WHERE id = ? AND target_id = ?').run(bonusId, player.id);
      db.prepare('DELETE FROM slime_hits WHERE id = ? AND player_id = ?').run(bonusId, player.id);
      db.prepare('DELETE FROM board_traps WHERE id = ? AND owner_id = ?').run(bonusId, player.id);
    }
    record(player, `администратор удалил «${entry.title}».`, new Date().toISOString());
  }

  function pendingAdminBacktrack(playerId: number) {
    return awards(playerId).find(({ is_admin, winner_id, used_at }) =>
      is_admin && winner_id === 'forgot-something' && !used_at);
  }

  function blockPersonalTrap(target: OnlinePlayer, source: string) {
    const fastPass = activeAward(target.id, 'fast-pass');
    if (!fastPass) return undefined;
    const outcome = 'Fast-pass отменил ловушку и израсходован.';
    consume(target, fastPass.id, `${source}. ${outcome}`);
    notifyLoss(target, fastPass);
    return outcome;
  }

  function personalTraps(playerId: number, effect?: PersonalTrapKind) {
    const rows = db.prepare('SELECT * FROM personal_traps WHERE target_id = ? ORDER BY rowid')
      .all(playerId) as PersonalTrap[];
    return effect ? rows.filter(({ effect_id }) => effect_id === effect) : rows;
  }

  function consumePersonalTrap(player: OnlinePlayer, trap: PersonalTrap, outcome: string) {
    db.prepare('DELETE FROM personal_traps WHERE id = ?').run(trap.id);
    const title = definitions.get(trap.effect_id)!.title;
    record(player, `«${title}» от игрока ${trap.owner_name} сработал: ${outcome}`, new Date().toISOString());
  }

  function placePersonalTrap(owner: OnlinePlayer, id: string, target: OnlinePlayer, effect: PersonalTrapKind, movie?: WheelMovie) {
    const award = awards(owner.id).find(({ id: bonusId, winner_id }) => bonusId === id && winner_id === effect);
    if (!award) throw new GameConflict('Эта ловушка недоступна.');
    if (award.used_at) return;
    if (effect === 'negativist' && personalTraps(target.id, effect).length >= 2) {
      throw new GameConflict('На этого игрока уже наложены два «Негативщика».');
    }
    const title = definitions.get(effect)!.title;
    const outcome = blockPersonalTrap(target, `«${title}» от игрока ${owner.name}`);
    const details = [movie ? `Тайтл: «${movie.title}».` : '', outcome].filter(Boolean).join(' ');
    if (!outcome) {
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO personal_traps (id, target_id, owner_id, owner_name, effect_id, title_data, placed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(id, target.id, owner.id, owner.name, effect, movie ? JSON.stringify(movie) : null, now);
      record(target, `установлена ловушка «${title}» от игрока ${owner.name}.${details ? ` ${details}` : ''}`, now);
    }
    consume(owner, id, `установил ловушку «${title}» на ${target.name}${details ? `: ${details}` : ''}`);
    saveNotice(owner.id, title, outcome ?? `Ловушка установлена на игрока ${target.name}.`);
  }

  function disorientation(targetId: number) {
    return db.prepare(`
      SELECT owner_id, owner_name, first_value, second_value, placed_at
      FROM disorientation_traps WHERE target_id = ?
    `).get(targetId) as Disorientation | undefined;
  }

  function disorientationValues(targetId: number): [number, number] | undefined {
    const trap = disorientation(targetId);
    return trap ? [trap.first_value, trap.second_value] : undefined;
  }

  function placeDisorientation(player: OnlinePlayer, awardId: string, target: OnlinePlayer, values: [number, number]) {
    const award = awards(player.id).find(({ id, winner_id }) => id === awardId && winner_id === 'disorientation');
    if (!award) throw new GameConflict('Эта ловушка недоступна.');
    if (award.used_at) return;
    if (disorientation(target.id)) throw new GameConflict('На этого игрока уже действует «Дезориентация».');
    const source = `«Дезориентация» от игрока ${player.name}`;
    const selected = `Выбраны значения: ${values.join(' и ')}.`;
    const outcome = blockPersonalTrap(target, source);
    if (!outcome) {
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO disorientation_traps (target_id, owner_id, owner_name, first_value, second_value, placed_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(target.id, player.id, player.name, values[0], values[1], now);
      record(target, `установлена ловушка ${source}. ${selected}`, now);
    }
    consume(player, awardId, `установил ловушку «Дезориентация» на ${target.name}: ${selected}${outcome ? ` ${outcome}` : ''}`);
    saveNotice(player.id, 'Дезориентация', outcome ?? `Ловушка установлена на игрока ${target.name}.`);
  }

  function applyDisorientation(player: OnlinePlayer, values: number[]) {
    const trap = disorientation(player.id);
    if (!trap) return false;
    const halted = values.some((value) => value === trap.first_value || value === trap.second_value);
    db.prepare('DELETE FROM disorientation_traps WHERE target_id = ?').run(player.id);
    const outcome = halted ? 'Маркер остался на месте.' : 'Совпадения не было, ловушка израсходована.';
    record(player, `«Дезориентация» от игрока ${trap.owner_name}. Выбраны значения: ${trap.first_value} и ${trap.second_value}. Выпало: ${values.join(' + ')}. ${outcome}`, new Date().toISOString());
    return halted;
  }

  function applyPlayerTrap(player: OnlinePlayer, awardId: string, target: OnlinePlayer, stolenId?: string) {
    const trap = stolenId === undefined ? 'pickpocket' : 'thief-not-steal';
    const trapTitle = definitions.get(trap)!.title;
    const award = awards(player.id).find(({ id, winner_id }) => id === awardId && winner_id === trap);
    if (!award) throw new GameConflict('Эта ловушка недоступна.');
    if (award.used_at) return;
    const positive = trap === 'pickpocket' ? activePositive(target.id) : [];
    if (trap === 'pickpocket' && !positive.length) throw new GameConflict('У выбранного игрока больше нет положительных эффектов.');
    const stolen = stolenId && awards(target.id).find(({ id, used_at, winner_id, awarded_at }) =>
      id === stolenId && !used_at && winner_id !== finalCellBacktrack.id &&
      (winner_id !== 'hold-on' || getGmtPlus5HoldOnWindow(awarded_at).endsAt > Date.now()),
    );
    if (stolenId && (!stolen || activeAward(player.id, stolen.winner_id))) {
      throw new GameConflict('Этот эффект больше нельзя забрать.');
    }

    const source = `«${trapTitle}» от игрока ${player.name}`;
    let outcome = blockPersonalTrap(target, source);
    if (!outcome && stolen) {
      const title = definitions.get(stolen.winner_id)!.title;
      const insurance = definitions.get(stolen.winner_id)?.category === 'positive' && activeAward(target.id, 'insurance');
      if (insurance) {
        outcome = `Страховка защитила «${title}» и израсходована.`;
        consume(target, insurance.id, `${source}. ${outcome}`);
        notifyLoss(target, insurance);
      } else {
        outcome = `Похищен эффект «${title}».`;
        consume(target, stolen.id, `${source}. ${outcome}`);
        notifyLoss(target, stolen);
        db.prepare(`
          INSERT INTO bonus_wheels (id, player_id, sectors, winner_id, awarded_at, is_transfer, armed)
          VALUES (?, ?, '[]', ?, ?, 1, ?)
        `).run(
          randomUUID(), player.id, stolen.winner_id,
          stolen.winner_id === 'hold-on' ? stolen.awarded_at : new Date().toISOString(), stolen.armed,
        );
      }
    } else if (!outcome) {
      outcome = resolvePositiveLoss(target, positive, source, true);
    }
    consume(player, awardId, `установил ловушку «${trapTitle}» на ${target.name}: ${outcome}`);
    saveNotice(player.id, trapTitle, `${target.name}: ${outcome}`);
  }

  function nextKinoVidAward(active: Award[]) {
    return active.find(({ winner_id }) => winner_id === 'kinovid-26');
  }

  function applyRoll(player: OnlinePlayer, shared: number) {
    const stored = awards(player.id);
    const active = stored.filter((award) => !award.used_at);
    const flat = active.filter((award) => flatModifiers.has(award.winner_id));
    const accounting = active.filter((award) => award.winner_id === 'accounting-mixup');
    const direction = accounting.length ? -1 : 1;
    const modifiers: RollModifier[] = flat.map((award) => ({
      value: direction * flatModifiers.get(award.winner_id)!,
      label: definitions.get(award.winner_id)!.title,
    }));
    if (shared) modifiers.unshift({ value: direction * shared, label: 'Совместный просмотр' });
    const kinoVid = nextKinoVidAward(active);
    if (kinoVid) {
      const value = -direction * kinoVidValue();
      if (value) modifiers.push({ value, label: 'KinoVid-26' });
      consume(player, kinoVid.id, `«KinoVid-26» сработал на броске (${value > 0 ? '+' : ''}${value}).`);
    }
    const now = new Date().toISOString();
    const hits = slimeHits(player.id);
    for (const hit of hits) {
      const value = -direction;
      modifiers.push({ value, label: 'Липкая жижа' });
      record(player, `«Липкая жижа» игрока ${hit.owner_name} сработала на броске (${value > 0 ? '+' : ''}${value}).`, now);
    }
    if (hits.length) db.prepare('DELETE FROM slime_hits WHERE player_id = ?').run(player.id);
    const clearChallenge = db.prepare('UPDATE bonus_wheels SET challenge_modifier = NULL WHERE id = ?');
    for (const award of stored) {
      if (award.challenge_modifier === null) continue;
      const value = direction * award.challenge_modifier;
      const label = definitions.get(award.winner_id)!.title;
      if (value) modifiers.push({ value, label });
      clearChallenge.run(award.id);
      record(player, `«${label}» применён к броску (${value > 0 ? '+' : ''}${value}).`, now);
    }
    const markUsed = db.prepare('UPDATE bonus_wheels SET used_at = ? WHERE id = ?');
    for (const award of flat) {
      markUsed.run(now, award.id);
      const value = direction * flatModifiers.get(award.winner_id)!;
      record(player, `эффект «${definitions.get(award.winner_id)!.title}» сработал на броске (${value > 0 ? '+' : ''}${value}).`, now);
    }
    for (const award of accounting) {
      markUsed.run(now, award.id);
      record(player, modifiers.length
        ? 'эффект «В бухгалтерии всё перепутали» сработал на броске и поменял знаки модификаторов.'
        : 'эффект «В бухгалтерии всё перепутали» израсходован на броске без модификаторов.', now);
    }
    return { modifiers, kinoVid: Boolean(kinoVid) };
  }

  function nextDieAward(active: Award[]) {
    return active.find((award) => dieModifiers.has(award.winner_id));
  }

  function rollEffectNames(player: OnlinePlayer, reverse: boolean, shared: number) {
    if (reverse) return [];
    const names = shared ? ['Совместный просмотр'] : [];
    const diceEffectId = db.prepare('SELECT next_roll_dice_effect FROM players WHERE id = ?').get(player.id)?.next_roll_dice_effect;
    const diceEffect = typeof diceEffectId === 'string' ? definitions.get(diceEffectId) : undefined;
    if (diceEffect) names.push(diceEffect.title);
    if (player.branchKind === 'short') return names;
    if (slimeHits(player.id).length) names.push('Липкая жижа');
    const stored = awards(player.id);
    const active = stored.filter((award) => !award.used_at);
    const die = nextDieAward(active);
    const kinoVid = nextKinoVidAward(active);
    for (const award of active) {
      if (changesRollTotal(award.winner_id) || award.id === die?.id || award.id === kinoVid?.id) {
        names.push(definitions.get(award.winner_id)!.title);
      }
    }
    for (const award of stored) {
      if (award.challenge_modifier !== null) names.push(definitions.get(award.winner_id)!.title);
    }
    return names;
  }

  function applyBrake(player: OnlinePlayer) {
    const award = awards(player.id).find(({ winner_id, used_at }) => winner_id === 'brake' && !used_at);
    if (!award) return false;
    const now = new Date().toISOString();
    db.prepare('UPDATE bonus_wheels SET used_at = ? WHERE id = ?').run(now, award.id);
    record(player, 'эффект «Тормоз» сработал после просмотра фильма. Следующий бросок будет одним кубиком.', now);
    return true;
  }

  function cantRefuseAward(playerId: number) {
    return awards(playerId).find(({ winner_id, used_at }) => winner_id === 'cant-refuse' && !used_at);
  }

  function applyCantRefuse(player: OnlinePlayer, title: string) {
    const award = cantRefuseAward(player.id);
    if (!award) return;
    const now = new Date().toISOString();
    db.prepare('UPDATE bonus_wheels SET used_at = ? WHERE id = ?').run(now, award.id);
    record(player, `эффект «Безотказный тип» сработал на тайтле «${title}»: пропуск был недоступен.`, now);
  }

  function hasSerialManiac(playerId: number) {
    return awards(playerId).some(({ winner_id, used_at }) => winner_id === 'serial-maniac' && !used_at);
  }

  function applySeriesEffects(player: OnlinePlayer, title: string) {
    const active = awards(player.id).filter(({ used_at }) => !used_at);
    const maniac = active.find(({ winner_id }) => winner_id === 'serial-maniac');
    const nakat = active.find(({ winner_id }) => winner_id === 'nakat');
    const discount = active.find(({ winner_id, armed }) => winner_id === 'two-for-one' && armed);
    const now = new Date().toISOString();
    const markUsed = db.prepare('UPDATE bonus_wheels SET used_at = ? WHERE id = ?');
    if (maniac) {
      markUsed.run(now, maniac.id);
      record(player, `эффект «Серийный маньяк» сработал на тайтле «${title}»: 240 минут и один кубик.`, now);
    }
    if (nakat) {
      markUsed.run(now, nakat.id);
      const outcome = discount ? 'требование компенсировано эффектом «Два по цене одного».' : 'просмотр на одну серию больше.';
      record(player, `эффект «Накат» сработал на тайтле «${title}»: ${outcome}`, now);
    }
    if (discount) {
      markUsed.run(now, discount.id);
      const outcome = nakat ? 'требование компенсировано эффектом «Накат».' : 'можно посмотреть на одну серию меньше.';
      record(player, `эффект «Два по цене одного» сработал на тайтле «${title}»: ${outcome}`, now);
    }
    return Boolean(maniac);
  }

  function diceSides(player: OnlinePlayer, count: number, reverse: boolean, consume = false) {
    const award = reverse || player.branchKind === 'short' ? undefined
      : nextDieAward(awards(player.id).filter((item) => !item.used_at));
    const first = award ? dieModifiers.get(award.winner_id)! : 6;
    const sides = count === 2 ? [first, first === 4 ? 4 : 6] : [first];
    if (award && consume) {
      const now = new Date().toISOString();
      db.prepare('UPDATE bonus_wheels SET used_at = ? WHERE id = ?').run(now, award.id);
      const dice = sides.map((value) => `D${value}`).join(' + ');
      record(player, `эффект «${definitions.get(award.winner_id)!.title}» сработал на броске (${dice}).`, now);
    }
    return sides;
  }

  return {
    read, clear, schedule, act, addToProfile, applyRoll, applyBrake, diceSides, rollEffectNames,
    cantRefuseAward, applyCantRefuse, hasSerialManiac, applySeriesEffects, lowestRatedAward, consume,
    notice, clearNotice, prepareKinoVid, rollKinoVid, kinoVidValue, applyLeakyPocket, applySputnik, applyPlayerTrap,
    losses, acknowledgeLosses, hasDailyCinephile, applyCinephile, applyFastPass, cancelNegativeAward,
    activeAward, placeDisorientation, applyDisorientation, disorientationValues, record,
    notifyActivity, prepareLandingNotice, pendingChallenge, completeChallenge,
    holdOnUntil, announceHoldOn, armTwoForOne, addSlimeHit, personalTraps, consumePersonalTrap, placePersonalTrap,
    grantFromAdmin, adminList, removeFromAdmin, pendingAdminBacktrack, blockPersonalTrap, saveNotice,
  };
}
