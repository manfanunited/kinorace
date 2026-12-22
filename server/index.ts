import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { adminPlayerStages, maxOnlinePlayers, type AdminPlayerStage, type LuckWheelEntry, type ViewingAction } from '../src/game/online.ts';
import { playerIcons } from '../src/game/playerIcons.ts';
import { loadCredentials, newToken, tokenHash, validToken } from './credentials.ts';
import { openDatabase } from './database.ts';
import { normalizeMovieDuration } from './duration.ts';
import { getKinopoiskRating } from './kinopoisk.ts';
import { getPoster } from './posters.ts';
import { createGameStore, GameConflict } from './game.ts';

type Role = 'admin' | 'player';
type Session = { role: Role; player_id: number | null };
type SlotRow = { id: number; name: string | null; invite_encrypted: string; position: number; route_state: string };

class RequestError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function readTitleEntry(value: unknown): LuckWheelEntry {
  const entry = value as Record<string, unknown> | null;
  if (!entry || typeof entry.title !== 'string' || entry.title.length > 200 ||
    (entry.contentType !== 'movie' && entry.contentType !== 'series') ||
    (entry.sourceUrl !== undefined && (typeof entry.sourceUrl !== 'string' || entry.sourceUrl.length > 500))) {
    throw new RequestError(400, 'Проверь название, тип и ссылку тайтла.');
  }
  return { title: entry.title, contentType: entry.contentType, sourceUrl: entry.sourceUrl as string | undefined };
}

const directory = resolve(process.env.KINORACE_DATA_DIR || '.kinorace');
const origin = new URL(process.env.KINORACE_ORIGIN || 'http://127.0.0.1:5174');
const secure = origin.protocol === 'https:';
const port = Number(process.env.KINORACE_API_PORT || 8787);
const reset = process.argv.includes('--reset-admin-password');
if (!secure && origin.hostname !== '127.0.0.1') throw new Error('Внешний адрес должен использовать HTTPS.');
mkdirSync(directory, { recursive: true, mode: 0o700 });
const databasePath = join(directory, 'game.sqlite');
const credentials = loadCredentials(directory, reset, existsSync(databasePath), process.env.KINORACE_ADMIN_PASSWORD);
const db = openDatabase(databasePath);
const game = createGameStore(db);

function viewWithRating(playerId: number, action: ViewingAction) {
  const snapshot = game.view(playerId, action);
  if (snapshot.viewing?.movie) void getKinopoiskRating(snapshot.viewing.movie);
  return snapshot;
}

if (reset) {
  db.exec("DELETE FROM sessions WHERE role = 'admin'");
  db.close();
} else {
  createServer((request, response) => {
    void handle(request, response).catch((error: unknown) => {
      if (error instanceof RequestError) {
        send(response, error.status, { error: error.message });
      } else if (error instanceof GameConflict) {
        send(response, 409, { error: error.message });
      } else {
        console.error('Ошибка API:', error instanceof Error ? error.message : 'неизвестная ошибка');
        send(response, 500, { error: 'Ошибка сервера.' });
      }
    });
  }).listen(port, '127.0.0.1', () => console.log(`Киногонка API: 127.0.0.1:${port}`));
}

function send(response: ServerResponse, status: number, data: object) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(JSON.stringify(data));
}

async function readBody(request: IncomingMessage): Promise<Record<string, unknown>> {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
    throw new RequestError(415, 'Ожидается JSON.');
  }
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > 4096) throw new RequestError(413, 'Слишком большой запрос.');
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch {
    // Report invalid JSON with the same message as a non-object body.
  }
  throw new RequestError(400, 'Некорректный запрос.');
}

function cookieName(role: Role) {
  return `kinorace_${role}`;
}

function setCookie(response: ServerResponse, role: Role, token: string, seconds: number) {
  response.setHeader('Set-Cookie',
    `${cookieName(role)}=${token}; Path=${role === 'admin' ? '/api/admin' : '/api'}; HttpOnly; SameSite=Strict; Max-Age=${seconds}${secure ? '; Secure' : ''}`);
}

function requestToken(request: IncomingMessage, role: Role) {
  return request.headers.cookie?.split(';').map((item) => item.trim())
    .find((item) => item.startsWith(`${cookieName(role)}=`))?.slice(cookieName(role).length + 1);
}

function getSession(request: IncomingMessage, role: Role) {
  const token = requestToken(request, role);
  if (!validToken(token)) return undefined;
  return db.prepare('SELECT role, player_id FROM sessions WHERE token_hash = ? AND role = ? AND expires_at > ?')
    .get(tokenHash(token), role, Date.now()) as Session | undefined;
}

function makeSession(response: ServerResponse, role: Role, playerId: number | null = null) {
  const token = newToken();
  const seconds = role === 'admin' ? 8 * 3600 : 30 * 86400;
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
  db.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?)').run(tokenHash(token), role, playerId, Date.now() + seconds * 1000);
  setCookie(response, role, token, seconds);
}

const loginAttempts = new Map<Role, { count: number; resetAt: number }>();
function checkLoginLimit(role: Role) {
  const now = Date.now();
  const attempt = loginAttempts.get(role);
  if (!attempt || now >= attempt.resetAt) loginAttempts.set(role, { count: 1, resetAt: now + 60_000 });
  else if (attempt.count >= (role === 'admin' ? 6 : 30)) throw new RequestError(429, 'Слишком много попыток. Попробуй через минуту.');
  else attempt.count += 1;
}

function inviteValues() {
  const token = newToken();
  return [tokenHash(token), credentials.encryptToken(token)] as const;
}

function listSlots() {
  const slots = db.prepare('SELECT id, name, invite_encrypted, position, route_state FROM players ORDER BY id').all() as SlotRow[];
  return slots.map(({ id, name, invite_encrypted, position, route_state }) => {
    const route = JSON.parse(route_state).routePosition;
    return {
      id, name, inviteToken: credentials.decryptToken(invite_encrypted),
      destination: route ? `route:${route}` : `main:${position}`,
      ...game.adminPlayerState(id),
      bonuses: game.adminBonuses(id),
    };
  });
}

async function handle(request: IncomingMessage, response: ServerResponse) {
  const method = request.method;
  const path = request.url?.split('?')[0] || '';
  if (method !== 'GET' && request.headers.origin !== origin.origin) {
    throw new RequestError(403, 'Запрос с другого сайта запрещён.');
  }

  if (method === 'GET' && path === '/api/health') {
    db.prepare('PRAGMA schema_version').get();
    return send(response, 200, { ok: true });
  }

  if (method === 'POST' && path === '/api/admin/login') {
    const { password } = await readBody(request);
    checkLoginLimit('admin');
    if (typeof password !== 'string' || password.length > 200 || !credentials.verifyPassword(password)) {
      throw new RequestError(401, 'Неверный пароль.');
    }
    loginAttempts.delete('admin');
    makeSession(response, 'admin');
    return send(response, 200, { ok: true });
  }

  if (method === 'POST' && path === '/api/join') {
    const { token } = await readBody(request);
    if (!validToken(token)) throw new RequestError(401, 'Ссылка недействительна. Попроси новую у администратора.');
    const player = db.prepare('SELECT id FROM players WHERE invite_hash = ?').get(tokenHash(token));
    if (!player) {
      checkLoginLimit('player');
      throw new RequestError(401, 'Ссылка недействительна. Попроси новую у администратора.');
    }
    makeSession(response, 'player', Number(player.id));
    return send(response, 200, { ok: true });
  }

  const role: Role = path.startsWith('/api/admin/') ? 'admin' : 'player';
  const session = getSession(request, role);
  if (!session) throw new RequestError(401, 'Вход требуется.');

  if (method === 'POST' && path === `/api/${role === 'admin' ? 'admin/' : ''}logout`) {
    const token = requestToken(request, role)!;
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash(token));
    setCookie(response, role, '', 0);
    return send(response, 200, { ok: true });
  }

  if (role === 'admin') {
    if (method === 'POST' && path === '/api/admin/reset-progress') {
      const { confirm } = await readBody(request);
      if (!getSession(request, 'admin')) throw new RequestError(401, 'Вход требуется.');
      if (confirm !== 'reset-progress') throw new RequestError(400, 'Подтверди сброс прогресса.');
      const race = game.resetProgress();
      return send(response, 200, { race, slots: listSlots() });
    }
    const adminBonus = path.match(/^\/api\/admin\/players\/(\d+)\/bonuses$/);
    if (method === 'POST' && adminBonus) {
      const { action, bonusId } = await readBody(request);
      if (!getSession(request, 'admin')) throw new RequestError(401, 'Вход требуется.');
      if ((action !== 'grant' && action !== 'remove') || typeof bonusId !== 'string' || !bonusId || bonusId.length > 100) {
        throw new RequestError(400, 'Выбери бонус и действие.');
      }
      game.manageAdminBonus(Number(adminBonus[1]), action, bonusId);
      return send(response, 200, { slots: listSlots() });
    }
    if (method === 'GET' && path === '/api/admin/race') {
      return send(response, 200, { race: game.race(), dailyLimitEnabled: game.dailyLimitEnabled() });
    }
    if (method === 'POST' && path === '/api/admin/daily-limit') {
      const { enabled } = await readBody(request);
      if (!getSession(request, 'admin')) throw new RequestError(401, 'Вход требуется.');
      if (typeof enabled !== 'boolean') throw new RequestError(400, 'Не удалось изменить дневной лимит.');
      game.setDailyLimit(enabled);
      return send(response, 200, { dailyLimitEnabled: game.dailyLimitEnabled() });
    }
    if (method === 'POST' && path === '/api/admin/race') {
      const { action, durationSeconds } = await readBody(request);
      if (!getSession(request, 'admin')) throw new RequestError(401, 'Вход требуется.');
      if (action !== 'start' && action !== 'save' && action !== 'finish') {
        throw new RequestError(400, 'Неизвестное действие с гонкой.');
      }
      return send(response, 200, { race: game.manageRace(action, typeof durationSeconds === 'number' ? durationSeconds : undefined) });
    }
    if (method === 'GET' && path === '/api/admin/players') {
      return send(response, 200, { slots: listSlots() });
    }
    if (method === 'POST' && path === '/api/admin/players') {
      const { phase } = game.race();
      if (phase === 'last-turns' || phase === 'finished') throw new RequestError(409, 'Состав участников уже зафиксирован.');
      const { changes } = db.prepare(`
        INSERT INTO players (id, invite_hash, invite_encrypted)
        SELECT last_id + 1, ?, ? FROM player_id_counter WHERE (SELECT COUNT(*) FROM players) < ?
      `).run(...inviteValues(), maxOnlinePlayers);
      if (!changes) throw new RequestError(409, 'Все 10 слотов уже созданы.');
      return send(response, 201, { slots: listSlots() });
    }
    const adminAction = path.match(/^\/api\/admin\/players\/(\d+)\/(move|remove|reset-cell|edit-title)$/);
    if (method === 'POST' && adminAction) {
      const id = Number(adminAction[1]);
      const action = adminAction[2];
      const body = action === 'move' || action === 'edit-title' ? await readBody(request) : {};
      if (!getSession(request, 'admin')) throw new RequestError(401, 'Вход требуется.');
      const { phase } = game.race();
      if (action === 'remove' && (phase === 'last-turns' || phase === 'finished')) {
        throw new RequestError(409, 'Состав участников уже зафиксирован.');
      }
      if (action === 'move') {
        const { destination, stage = 'roll', title, contentType, duration } = body;
        if (typeof destination !== 'string') throw new RequestError(400, 'Выбери клетку.');
        if (typeof stage !== 'string' || !Object.hasOwn(adminPlayerStages, stage)) {
          throw new RequestError(400, 'Выбери существующий этап.');
        }
        if (title !== undefined && (typeof title !== 'string' || title.trim().length > 160)) {
          throw new RequestError(400, 'Название тайтла должно быть не длиннее 160 символов.');
        }
        game.moveFromAdmin(id, {
          destination, stage: stage as AdminPlayerStage, title,
          contentType: contentType === 'movie' || contentType === 'series' ? contentType : undefined,
          duration: duration === 120 || duration === 240 ? duration : undefined,
        });
      } else if (action === 'edit-title') {
        const { taskId, contentType, minutes } = body;
        if (typeof taskId !== 'string' || (contentType !== 'movie' && contentType !== 'series')) {
          throw new RequestError(400, 'Выбери тип текущего тайтла.');
        }
        if (contentType === 'series' ? minutes !== 120 && minutes !== 240
          : minutes !== null && (typeof minutes !== 'number' || !Number.isInteger(minutes) || minutes < 1 || minutes > 59999)) {
          throw new RequestError(400, 'Укажи допустимую продолжительность просмотра.');
        }
        game.editCurrentTitle(id, taskId, contentType, minutes as number | null);
      } else if (action === 'reset-cell') {
        game.resetPlayerCell(id);
      } else {
        const changes = game.removePlayer(id);
        if (!changes) throw new RequestError(404, 'Игрок не найден.');
      }
      return send(response, 200, { slots: listSlots() });
    }
    const rotation = path.match(/^\/api\/admin\/players\/(\d+)\/invite$/);
    if (method === 'POST' && rotation) {
      const id = Number(rotation[1]);
      db.exec('BEGIN IMMEDIATE');
      try {
        const { changes } = db.prepare('UPDATE players SET invite_hash = ?, invite_encrypted = ? WHERE id = ?')
          .run(...inviteValues(), id);
        if (!changes) throw new RequestError(404, 'Игрок не найден.');
        db.prepare('DELETE FROM sessions WHERE player_id = ?').run(id);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      return send(response, 200, { slots: listSlots() });
    }
  } else {
    const id = session.player_id!;
    if (method === 'GET' && path === '/api/me') {
      return send(response, 200, { profile: game.readProfile(id) || null });
    }
    if (method === 'GET' && path === '/api/me/icons') {
      const taken = new Set(db.prepare('SELECT icon FROM players WHERE id != ? AND icon IS NOT NULL')
        .all(id).map((row) => row.icon));
      return send(response, 200, { icons: playerIcons.filter((icon) => !taken.has(icon)) });
    }
    if (method === 'GET' && path === '/api/game') {
      if (!game.readProfile(id)) throw new RequestError(403, 'Сначала настрой профиль.');
      return send(response, 200, game.snapshot(id));
    }
    const posterPath = /^\/api\/posters\/(tt\d{7,12})$/.exec(path);
    if (method === 'GET' && posterPath) {
      const poster = await getPoster(posterPath[1]);
      if (!poster) return send(response, 404, { error: 'Постер недоступен.' });
      response.writeHead(200, {
        'Content-Type': poster.type,
        'Content-Length': poster.bytes.byteLength,
        'Cache-Control': 'private, max-age=86400',
        'X-Content-Type-Options': 'nosniff',
      });
      return response.end(poster.bytes);
    }
    if (method === 'GET' && path === '/api/game/kinopoisk-rating') {
      const task = game.currentViewing(id);
      const taskId = new URL(request.url!, origin).searchParams.get('taskId');
      const result = task?.movie && task.id === taskId ? await getKinopoiskRating(task.movie) : null;
      return send(response, 200, { result });
    }
    if (method === 'POST' && path === '/api/game/actions') {
      const body = await readBody(request);
      if (getSession(request, 'player')?.player_id !== id) throw new RequestError(401, 'Вход требуется.');
      game.requireRaceAction(id);
      if (body.type === 'decline-last-turn') {
        return send(response, 200, { game: game.declineLastTurn(id) });
      }
      const validId = (value: unknown): value is string =>
        typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
      if ((body.type === 'bonus-spin' || body.type === 'bonus-confirm') && validId(body.wheelId)) {
        return send(response, 200, game.bonus(id, { type: body.type, wheelId: body.wheelId }));
      }
      if (body.type === 'effect-notice-close' && validId(body.noticeId)) {
        return send(response, 200, game.closeEffectNotice(id, body.noticeId));
      }
      if (body.type === 'complete-bonus-challenge' && validId(body.bonusId) &&
        (body.value === null || (typeof body.value === 'number' && Number.isSafeInteger(body.value)))) {
        return send(response, 200, { game: game.completeChallenge(id, body.bonusId, body.value) });
      }
      if (body.type === 'arm-two-for-one' && validId(body.bonusId)) {
        return send(response, 200, { game: game.armTwoForOne(id, body.bonusId) });
      }
      if (body.type === 'effect-notice-roll' && validId(body.noticeId)) {
        return send(response, 200, { game: game.rollEffectNotice(id, body.noticeId) });
      }
      if (body.type === 'place-board-trap' && validId(body.bonusId) &&
        Array.isArray(body.cellKeys) && body.cellKeys.length >= 1 && body.cellKeys.length <= 2 &&
        body.cellKeys.every((key: unknown) => typeof key === 'string' && key.length <= 32) &&
        (body.boardHeight === undefined || (typeof body.boardHeight === 'number' && Number.isFinite(body.boardHeight))) &&
        (body.theme === undefined || (typeof body.theme === 'string' && body.theme.length <= 500))) {
        return send(response, 200, { game: game.placeBoardTrap(id, body.bonusId, body.cellKeys, body.theme, body.boardHeight) });
      }
      if (body.type === 'pickpocket' && validId(body.bonusId) &&
        typeof body.targetId === 'number' && Number.isSafeInteger(body.targetId) && body.targetId > 0) {
        return send(response, 200, { game: game.playerTrap(id, body.bonusId, body.targetId) });
      }
      if (body.type === 'place-together-trap' && validId(body.bonusId) &&
        typeof body.targetId === 'number' && Number.isSafeInteger(body.targetId) && body.targetId > 0) {
        return send(response, 200, { game: game.placeTogetherTrap(id, body.bonusId, body.targetId) });
      }
      if (body.type === 'steal-bonus' && validId(body.bonusId) && validId(body.stolenId) &&
        typeof body.targetId === 'number' && Number.isSafeInteger(body.targetId) && body.targetId > 0) {
        return send(response, 200, { game: game.playerTrap(id, body.bonusId, body.targetId, body.stolenId) });
      }
      if (body.type === 'place-disorientation' && validId(body.bonusId) &&
        typeof body.targetId === 'number' && Number.isSafeInteger(body.targetId) && body.targetId > 0 &&
        Array.isArray(body.values) && body.values.length === 2 &&
        body.values.every((value) => Number.isInteger(value) && value >= 1 && value <= 6) &&
        body.values[0] !== body.values[1]) {
        return send(response, 200, {
          game: game.playerTrap(id, body.bonusId, body.targetId, [body.values[0], body.values[1]]),
        });
      }
      if ((body.type === 'place-negativist' || body.type === 'place-green-elephant') && validId(body.bonusId) &&
        typeof body.targetId === 'number' && Number.isSafeInteger(body.targetId) && body.targetId > 0) {
        const entry = body.type === 'place-green-elephant' ? readTitleEntry(body.entry) : undefined;
        return send(response, 200, { game: game.placePersonalTrap(id, body.bonusId, body.targetId, entry) });
      }
      if (body.type === 'acknowledge-bonus-losses' && typeof body.throughId === 'number' &&
        Number.isSafeInteger(body.throughId) && body.throughId > 0) {
        return send(response, 200, { game: game.acknowledgeBonusLosses(id, body.throughId) });
      }
      if (body.type === 'roll' && validId(body.id) && (body.previousMoveId === null || validId(body.previousMoveId))) {
        return send(response, 200, { game: game.roll(id, body.id, body.previousMoveId, body.reverse === true) });
      }
      if (body.type === 'move' && validId(body.rollId)) {
        return send(response, 200, game.move(id, body.rollId));
      }
      if (body.type === 'choose-branch' && typeof body.entry === 'number' &&
        (body.kind === 'long' || body.kind === 'normal' || body.kind === 'short')) {
        return send(response, 200, { game: game.chooseBranch(id, body.entry, body.kind) });
      }
      if (validId(body.taskId)) {
        const taskId = body.taskId;
        if (body.type === 'view-shared-choice' && typeof body.hostId === 'number' && Number.isSafeInteger(body.hostId)
          && validId(body.hostTaskId) && typeof body.accept === 'boolean') {
          return send(response, 200, { game: game.view(id, {
            taskId, type: body.type, hostId: body.hostId, hostTaskId: body.hostTaskId, accept: body.accept,
          }) });
        }
        if (body.type === 'view-letter' && typeof body.letter === 'string') {
          const letter = body.letter.normalize('NFC').trim().toLowerCase();
          if (!/^\p{L}$/u.test(letter)) throw new RequestError(400, 'Введи одну букву.');
          return send(response, 200, { game: game.view(id, { taskId, type: body.type, letter }) });
        }
        if (body.type === 'view-link' && typeof body.imdbId === 'string' && /^tt\d{7,12}$/.test(body.imdbId)) {
          const title = typeof body.title === 'string' ? body.title.trim().slice(0, 200) : undefined;
          return send(response, 200, { game: viewWithRating(id, { taskId, type: body.type, imdbId: body.imdbId, title }) });
        }
        if (body.type === 'view-spin') {
          const entries = body.entries ?? (body.entry === undefined ? [] : [body.entry]);
          if (!Array.isArray(entries) || entries.length > 2) throw new RequestError(400, 'Проверь свои варианты.');
          return send(response, 200, { game: viewWithRating(id, {
            taskId, type: 'view-spin', entries: entries.map(readTitleEntry),
          }) });
        }
        if (body.type === 'view-start' || body.type === 'view-undo-reroll') {
          return send(response, 200, { game: game.view(id, { taskId, type: body.type }) });
        }
        if (body.type === 'view-skip' && typeof body.movieId === 'string') {
          return send(response, 200, { game: game.view(id, { taskId, type: body.type, movieId: body.movieId }) });
        }
        if (body.type === 'view-reroll' && typeof body.movieId === 'string'
          && typeof body.reason === 'string' && body.reason.trim() && body.reason.length <= 500) {
          return send(response, 200, { game: game.view(id, { taskId, type: body.type, movieId: body.movieId, reason: body.reason.trim() }) });
        }
        if (body.type === 'view-duration' && (body.duration === 120 || body.duration === 240)) {
          const watchedAt = typeof body.watchedAt === 'string' ? body.watchedAt : undefined;
          const watchedImdbId = typeof body.watchedImdbId === 'string' ? body.watchedImdbId : undefined;
          return send(response, 200, { game: game.view(id, {
            taskId, type: body.type, duration: body.duration, watchedAt, watchedImdbId,
          }) });
        }
        if (body.type === 'view-review' && typeof body.rating === 'number'
          && body.rating >= 0.5 && body.rating <= 5 && Number.isInteger(body.rating * 2)
          && typeof body.review === 'string' && body.review.trim() && body.review.length <= 2000
          && (body.links === undefined || (Array.isArray(body.links) && body.links.length <= 5 &&
            body.links.every((link) => typeof link === 'string' && link.length <= 1000)))) {
          return send(response, 200, { game: game.view(id, {
            taskId, type: body.type, rating: body.rating, review: body.review.trim(), links: body.links as string[] | undefined,
            duration: normalizeMovieDuration(body.duration),
            longerThanTwoHoursThirty: body.longerThanTwoHoursThirty === true,
          }) });
        }
      }
      throw new RequestError(400, 'Неизвестная команда или некорректные данные хода.');
    }
    if (method === 'POST' && path === '/api/me/profile') {
      const body = await readBody(request);
      if (getSession(request, 'player')?.player_id !== id) throw new RequestError(401, 'Вход требуется.');
      if (!game.readProfile(id)) {
        const { phase } = game.race();
        if (phase === 'last-turns' || phase === 'finished') throw new RequestError(409, 'Состав участников уже зафиксирован.');
      }
      const name = typeof body.name === 'string' ? body.name.normalize('NFKC').trim().replace(/ +/g, ' ') : '';
      const color = typeof body.color === 'string' ? body.color.toLowerCase() : '';
      const icon = body.icon;
      if (!/^[\p{L}\p{N} _.-]{1,24}$/u.test(name) || !/[\p{L}\p{N}]/u.test(name)) {
        throw new RequestError(400, 'Имя: до 24 букв, цифр, пробелов, точек, дефисов или подчёркиваний.');
      }
      if (!/^#[a-f0-9]{6}$/.test(color) || typeof icon !== 'string' || !playerIcons.includes(icon)) {
        throw new RequestError(400, 'Выбери цвет и иконку маркера.');
      }
      const key = name.toLowerCase();
      if (db.prepare('SELECT id FROM players WHERE name_key = ? AND id != ?').get(key, id)) {
        throw new RequestError(409, 'Это имя уже занято.');
      }
      if (db.prepare('SELECT id FROM players WHERE icon = ? AND id != ?').get(icon, id)) {
        throw new RequestError(409, 'Эту картинку уже выбрал другой игрок. Выбери другую.');
      }
      try {
        db.prepare('UPDATE players SET name = ?, name_key = ?, color = ?, icon = ? WHERE id = ?')
          .run(name, key, color, icon, id);
      } catch (error) {
        if (error instanceof Error && error.message === 'UNIQUE constraint failed: players.icon') {
          throw new RequestError(409, 'Эту картинку уже выбрал другой игрок. Выбери другую.');
        }
        throw error;
      }
      return send(response, 200, { profile: game.readProfile(id) });
    }
  }
  throw new RequestError(404, 'Такого действия нет.');
}
