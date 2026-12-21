import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { OnlineGame, OnlinePlayer, OnlineViewing } from '../src/game/online.ts';
import { getRussianTitle, type WheelMovie } from '../src/game/wheelMovies.ts';
import { branchToChoose } from '../src/game/forwardMovement.ts';
import { GameConflict, type createViewingStore } from './viewing.ts';

type Group = { id: string; host_id: number; movie: string | null; closed: number; started_at: string | null };
type Member = { player_id: number; name: string; reviewed: number };
type Candidate = {
  id: number;
  name: string;
  position: number;
  route_state: string;
  state: string;
  group_id: string | null;
};

function cellKey(position: number, routePosition?: string) {
  return routePosition ? `route:${routePosition}` : `board:${position}`;
}

export function createSharedWatchStore(db: DatabaseSync, viewing: ReturnType<typeof createViewingStore>) {
  function groupFor(playerId: number) {
    return db.prepare(`
      SELECT shared_watches.* FROM shared_watches
      JOIN shared_watch_members ON shared_watch_members.group_id = shared_watches.id
      WHERE shared_watch_members.player_id = ?
    `).get(playerId) as Group | undefined;
  }

  function members(groupId: string) {
    return db.prepare(`
      SELECT player_id, name, reviewed FROM shared_watch_members JOIN players ON players.id = player_id
      WHERE group_id = ? ORDER BY shared_watch_members.rowid
    `).all(groupId) as Member[];
  }

  function recordStart(groupId: string, task: OnlineViewing, joiningPlayerId?: number) {
    const now = new Date().toISOString();
    const { changes } = db.prepare('UPDATE shared_watches SET started_at = ? WHERE id = ? AND started_at IS NULL')
      .run(now, groupId);
    if (!changes && joiningPlayerId === undefined) return;

    const title = task.movie ? getRussianTitle(task.movie.title, task.movie.originalTitle) : task.theme;
    const participants = members(groupId);
    const record = db.prepare('INSERT INTO player_events (player_id, message, created_at) VALUES (?, ?, ?)');
    for (const { player_id, name } of participants) {
      if (!changes && player_id !== joiningPlayerId) continue;
      const event = changes ? 'начался совместный просмотр' : 'вход в начавшийся совместный просмотр';
      const names = participants.filter((member) => member.player_id !== player_id).map((member) => member.name).join(', ');
      record.run(player_id, `${name}: ${event} «${title}».${names ? ` Другие участники — ${names}.` : ''}`, now);
    }
  }

  function invite(player: OnlinePlayer, task: OnlineViewing | null): OnlineGame['sharedInvite'] {
    if (!task || task.watching || task.skipping || task.sharedDeclined ||
      branchToChoose(player) !== null || groupFor(player.id)) return null;
    const candidates = db.prepare(`
      SELECT players.id, players.name, players.position, players.route_state, viewing_tasks.state,
        shared_watch_members.group_id
      FROM viewing_tasks JOIN players ON players.id = viewing_tasks.player_id
      LEFT JOIN shared_watch_members ON shared_watch_members.player_id = players.id
      WHERE viewing_tasks.arrival_order < (SELECT arrival_order FROM viewing_tasks WHERE player_id = ?)
        AND players.name IS NOT NULL
      ORDER BY (shared_watch_members.group_id IS NOT NULL) DESC, viewing_tasks.arrival_order
    `).all(player.id) as Candidate[];
    for (const candidate of candidates) {
      if (cellKey(candidate.position, JSON.parse(candidate.route_state).routePosition) !== cellKey(player.position, player.routePosition)) continue;
      const other: OnlineViewing = JSON.parse(candidate.state);
      if (other.skipping || other.forcedTitle || other.adminAssigned || other.theme !== task.theme ||
        (other.contentType === 'youtube') !== (task.contentType === 'youtube')) continue;
      const group = candidate.group_id ? groupFor(candidate.id) : undefined;
      if (group?.closed) continue;
      const hostId = group?.host_id ?? candidate.id;
      const hostTask = hostId === candidate.id ? other : viewing.read(hostId);
      if (!hostTask || hostTask.skipping) continue;
      return {
        hostId,
        hostTaskId: hostTask.id,
        hostNames: group ? members(group.id).map((member) => member.name) : [candidate.name],
        joining: Boolean(group),
      };
    }
    return null;
  }

  function updateGuest(playerId: number, movie: WheelMovie | undefined, duration?: 120 | 240) {
    const task = viewing.read(playerId);
    if (!task || task.skipping) return;
    viewing.save(playerId, {
      ...task, movie, sharedDuration: movie ? duration : undefined, sharedTitle: Boolean(movie),
      reroll: undefined, watching: false, sharedDeclined: true,
    });
  }

  function choose(player: OnlinePlayer, taskId: string, hostId: number, hostTaskId: string, accept: boolean) {
    const task = viewing.read(player.id);
    if (!task || task.id !== taskId) throw new GameConflict('Приглашение уже изменилось.');
    const available = invite(player, task);
    if (!available || available.hostId !== hostId || available.hostTaskId !== hostTaskId) {
      throw new GameConflict('Приглашение уже изменилось.');
    }
    if (!accept) {
      viewing.save(player.id, { ...task, sharedDeclined: true });
      return;
    }

    const hostTask = viewing.read(hostId)!;
    const currentGroup = groupFor(hostId);
    const groupId = currentGroup?.id ?? randomUUID();
    if (!currentGroup) {
      db.prepare('INSERT INTO shared_watches (id, host_id, movie) VALUES (?, ?, ?)')
        .run(groupId, hostId, hostTask.movie ? JSON.stringify(hostTask.movie) : null);
      db.prepare('INSERT INTO shared_watch_members (player_id, group_id) VALUES (?, ?)').run(hostId, groupId);
    }
    db.prepare('INSERT INTO shared_watch_members (player_id, group_id) VALUES (?, ?)').run(player.id, groupId);
    const movie = currentGroup ? (currentGroup.movie ? JSON.parse(currentGroup.movie) as WheelMovie : undefined) : hostTask.movie;
    if (movie) updateGuest(player.id, movie, hostTask.duration);
    if (currentGroup?.started_at || hostTask.watching) recordStart(groupId, hostTask, player.id);
  }

  function canReroll(group: Group) {
    return !group.closed && !members(group.id).some((member) => viewing.read(member.player_id)?.watching);
  }

  function forceJoin(playerId: number, hostId: number, hostTask: OnlineViewing, guestTaskId: string) {
    const currentGroup = groupFor(hostId);
    if (currentGroup && (currentGroup.host_id !== hostId || currentGroup.closed)) {
      throw new GameConflict('Совместный просмотр уже закрыт.');
    }
    leave(playerId);
    const groupId = currentGroup?.id ?? randomUUID();
    if (!currentGroup) {
      db.prepare('INSERT INTO shared_watches (id, host_id, movie) VALUES (?, ?, ?)')
        .run(groupId, hostId, hostTask.movie ? JSON.stringify(hostTask.movie) : null);
      db.prepare('INSERT INTO shared_watch_members (player_id, group_id) VALUES (?, ?)').run(hostId, groupId);
    }
    viewing.save(playerId, {
      id: guestTaskId, theme: hostTask.theme, cellLabel: hostTask.cellLabel,
      contentType: hostTask.contentType, isPenalty: hostTask.isPenalty, isFinalZone: hostTask.isFinalZone,
      movie: hostTask.movie, sharedDuration: hostTask.sharedDuration ?? hostTask.duration,
      sharedDeclined: true, sharedTitle: Boolean(hostTask.movie), forcedShared: true,
    });
    db.prepare('INSERT INTO shared_watch_members (player_id, group_id) VALUES (?, ?)').run(playerId, groupId);
    if (currentGroup?.started_at || hostTask.watching) recordStart(groupId, hostTask, playerId);
  }

  function publish(group: Group, task: OnlineViewing) {
    const movie = task.movie ? JSON.stringify(task.movie) : null;
    if (movie === group.movie) return;
    db.prepare('UPDATE shared_watches SET movie = ? WHERE id = ?').run(movie, group.id);
    for (const member of members(group.id)) {
      if (member.player_id === group.host_id) continue;
      // Keep each guest's original task until the group has a title.
      if (task.movie || group.movie) updateGuest(member.player_id, task.movie, task.duration);
    }
  }

  function editTitle(group: Group, movie: WheelMovie, update: (id: number, task: OnlineViewing) => void) {
    db.prepare('UPDATE shared_watches SET movie = ? WHERE id = ?').run(JSON.stringify(movie), group.id);
    for (const member of members(group.id)) {
      const task = viewing.read(member.player_id);
      if (!member.reviewed && task?.movie && !task.skipping) update(member.player_id, task);
    }
  }

  function finalize(groupId: string) {
    const participants = members(groupId);
    if (participants.some((member) => !member.reviewed)) return;
    const bonus = Math.min(2, Math.max(0, participants.length - 1));
    for (const member of participants) {
      if (bonus) db.prepare('UPDATE players SET shared_roll_bonus = shared_roll_bonus + ? WHERE id = ?').run(bonus, member.player_id);
      db.prepare('INSERT INTO player_events (player_id, message, created_at) VALUES (?, ?, ?)')
        .run(member.player_id, `${member.name}: совместный просмотр · досмотрели ${participants.length}${bonus ? `, +${bonus} к следующему броску` : ', бонус не начислен'}.`, new Date().toISOString());
    }
    db.prepare('DELETE FROM shared_watches WHERE id = ?').run(groupId);
  }

  function review(playerId: number, groupId: string) {
    db.prepare('UPDATE shared_watches SET closed = 1 WHERE id = ?').run(groupId);
    db.prepare('UPDATE shared_watch_members SET reviewed = 1 WHERE player_id = ?').run(playerId);
    finalize(groupId);
  }

  function leave(playerId: number) {
    const group = groupFor(playerId);
    if (!group) return;
    db.prepare('DELETE FROM shared_watch_members WHERE player_id = ?').run(playerId);
    if (group.host_id === playerId) {
      const next = members(group.id).find((member) => !member.reviewed);
      if (next) db.prepare('UPDATE shared_watches SET host_id = ? WHERE id = ?').run(next.player_id, group.id);
    }
    finalize(group.id);
  }

  return { groupFor, invite, choose, forceJoin, publish, editTitle, canReroll, recordStart, review, leave };
}
