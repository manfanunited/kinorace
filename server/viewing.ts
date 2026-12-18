import { randomInt } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { isMovieLongerThan150Minutes, normalizeMovieDuration } from './duration.ts';
import { cellRules } from '../src/game/cellRules.ts';
import { branchToChoose, type BoardPosition } from '../src/game/forwardMovement.ts';
import { boardCells, getRouteCellLabel, routeCells, type WatchedMovie } from '../src/game/model.ts';
import type { OnlinePlayer, OnlineViewing, ViewingAction } from '../src/game/online.ts';
import { getRussianTitle, wheelMovies, wheelSeries, type WheelMovie } from '../src/game/wheelMovies.ts';
import { themeTrapPresets } from '../src/game/effectState.ts';
import type { TrappedTheme } from './boardTraps.ts';
import { getSpecialThemeFlow } from '../src/game/specialThemes.ts';
import { isLuckWheelCell, usesFinalZoneRules } from '../src/game/filmRoulette.ts';
import { createManualMovie, getWheelMovieId } from '../src/game/customWheelMovie.ts';
import { getPlayerRank } from '../src/game/playerProgress.ts';
import { getCatalogPool } from '../src/game/titleCatalog.ts';

export class GameConflict extends Error {}

const lowRatedTestMovies: WheelMovie[] = [
  { imdbId: 'tt0185183', title: 'Поле битвы: Земля', originalTitle: 'Battlefield Earth', year: 2000, imdbRating: 2.5, kinopoiskRating: null },
  { imdbId: 'tt0368226', title: 'Комната', originalTitle: 'The Room', year: 2003, imdbRating: 3.6, kinopoiskRating: null },
  { imdbId: 'tt0327554', title: 'Женщина-кошка', originalTitle: 'Catwoman', year: 2004, imdbRating: 3.5, kinopoiskRating: null },
  { imdbId: 'tt1098327', title: 'Драконий жемчуг: Эволюция', originalTitle: 'Dragonball: Evolution', year: 2009, imdbRating: 2.5, kinopoiskRating: null },
];

function pool(type: OnlineViewing['contentType'], theme?: string) {
  const catalogue = getCatalogPool(theme, type);
  if (catalogue) return catalogue;
  if (theme === themeTrapPresets['author-recommendation']) return lowRatedTestMovies;
  if (theme === themeTrapPresets['old-tape']) return wheelMovies.filter(({ year }) => year !== null && year <= 1985);
  return type === 'mixed' ? [...wheelMovies, ...wheelSeries] : type === 'series' ? wheelSeries : wheelMovies;
}

function eligibleMovies(type: OnlineViewing['contentType'], excluded: string[] = [], letter?: string, theme?: string) {
  const catalogue = getCatalogPool(theme, type, letter);
  const candidates = catalogue ?? pool(type, theme);
  return candidates.filter((movie) => !excluded.includes(movie.imdbId || getWheelMovieId(movie)) &&
    (catalogue || !letter || getRussianTitle(movie.title, movie.originalTitle).toLowerCase().startsWith(letter)));
}

function wheelSectors(type: OnlineViewing['contentType'], excluded: string[] = [], letter?: string, luckWheel?: boolean, theme?: string) {
  const shuffled = eligibleMovies(type, excluded, letter, theme);
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = randomInt(index + 1);
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled.slice(0, luckWheel ? 19 : 20);
}

export function createViewingStore(db: DatabaseSync) {
  function read(playerId: number): OnlineViewing | null {
    const row = db.prepare('SELECT state FROM viewing_tasks WHERE player_id = ?').get(playerId);
    return row ? JSON.parse(String(row.state)) : null;
  }

  function save(playerId: number, task: OnlineViewing) {
    db.prepare(`
      INSERT INTO viewing_tasks (player_id, id, state, arrival_order)
      VALUES (?, ?, ?, (SELECT COALESCE(MAX(arrival_order), 0) + 1 FROM viewing_tasks))
      ON CONFLICT(player_id) DO UPDATE SET id = excluded.id, state = excluded.state
    `).run(playerId, task.id, JSON.stringify(task));
  }

  function clear(playerId: number) {
    db.prepare('DELETE FROM viewing_tasks WHERE player_id = ?').run(playerId);
  }

  function prepareWheel(playerId: number, task: OnlineViewing, weighted: boolean, arbiter: boolean) {
    let sectors = task.sectors!;
    const worst = weighted ? eligibleMovies(task.contentType, task.excludedMovieIds, task.selectedLetter, task.theme)
      .filter(({ imdbRating }) => imdbRating !== null)
      .reduce<WheelMovie | undefined>((lowest, movie) =>
        !lowest || movie.imdbRating! < lowest.imdbRating! ? movie : lowest, undefined) : undefined;
    if (worst) {
      const others = sectors.filter((movie) => getWheelMovieId(movie) !== getWheelMovieId(worst) &&
        (!worst.imdbId || movie.imdbId !== worst.imdbId));
      sectors = [{ ...worst, wheelWeight: 5 }, ...others]
        .slice(0, sectors.length);
    }
    const extraCustomCount = arbiter ? (task.luckWheel ? 2 : 1) : task.extraCustomCount;
    save(playerId, { ...task, sectors, extraCustomCount });
    return { worst, extraCustomCount };
  }

  function assignForcedTitle(playerId: number, task: OnlineViewing, movie: WheelMovie) {
    save(playerId, {
      ...task, movie, forcedTitle: true, contentType: movie.contentType ?? 'movie',
      luckWheel: false, sectors: undefined, specialThemeFlow: undefined, sharedDeclined: true,
      duration: movie.contentType === 'series' ? task.duration : undefined,
    });
  }

  function replaceWithLowestRated(player: OnlinePlayer, task: OnlineViewing) {
    const reviews = db.prepare(`
      SELECT watched_movie FROM player_events WHERE watched_movie IS NOT NULL ORDER BY id
    `).all();
    const lowest = reviews.map((row) => JSON.parse(String(row.watched_movie)) as WatchedMovie)
      .filter(({ rating, contentType, skipped }) => !skipped && contentType !== 'youtube' && typeof rating === 'number')
      .sort((left, right) => left.rating! - right.rating!)[0];
    if (!lowest) return;
    const { imdbId, title, year, imdbRating, kinopoiskRating, duration, sourceUrl } = lowest;
    const contentType = lowest.contentType === 'series' ? 'series' : 'movie';
    const seriesDuration = task.duration ?? (task.isFinalZone ? 240 : 120);
    save(player.id, {
      ...task,
      lowestRated: true,
      luckWheel: false,
      sectors: undefined,
      movie: { imdbId, title, originalTitle: title, year, imdbRating, kinopoiskRating, duration, sourceUrl, contentType },
      duration: contentType === 'series' ? seriesDuration : undefined,
    });
    return lowest;
  }

  function firstRankedMovie(playerId: number, position: BoardPosition) {
    const players = db.prepare('SELECT id, name, color, position, route_state FROM players WHERE name IS NOT NULL ORDER BY id')
      .all().map(({ route_state, ...row }) => ({ ...JSON.parse(String(route_state)), ...row }) as OnlinePlayer);
    const active = players.find((player) => player.id === playerId);
    if (!active) return undefined;
    const rank = getPlayerRank({ ...active, ...position }, players) === 1 ? 2 : 1;
    const target = players.find((player) => player.id !== playerId && getPlayerRank(player, players) === rank);
    if (!target) return undefined;
    const first = db.prepare('SELECT watched_movie FROM player_events WHERE player_id = ? AND watched_movie IS NOT NULL ORDER BY id')
      .all(target.id)
      .map((row) => JSON.parse(String(row.watched_movie)) as WatchedMovie)
      .find((movie) => !movie.skipped && movie.contentType !== 'series' && movie.contentType !== 'youtube');
    return first && {
      imdbId: first.imdbId, title: first.title, originalTitle: first.title, year: first.year,
      imdbRating: first.imdbRating, kinopoiskRating: first.kinopoiskRating,
      duration: first.duration, sourceUrl: first.sourceUrl, contentType: 'movie' as const,
    };
  }

  function assign(playerId: number, id: string, position: BoardPosition, excluded: string[] = [], trapped?: TrappedTheme) {
    const key = position.routePosition || String(position.position);
    const cell = position.routePosition
      ? routeCells.find((item) => item.id === key)
      : boardCells.find((item) => item.id === position.position);
    const theme = trapped?.theme ?? (cellRules[key]?.theme || cell?.theme);
    if (!theme) return;
    const contentType = trapped?.contentType ?? cellRules[key]?.contentType ?? 'movie';
    const excludedMovieIds = eligibleMovies(contentType, excluded, undefined, theme).length ? excluded : [];
    const specialThemeFlow = getSpecialThemeFlow(theme);
    const movie = specialThemeFlow === 'first-place' ? firstRankedMovie(playerId, position) : undefined;
    const requiresPrompt = specialThemeFlow === 'letter' || specialThemeFlow === 'own-movie' || specialThemeFlow === 'own-series';
    const luckWheel = !movie && specialThemeFlow !== 'own-movie' && specialThemeFlow !== 'own-series' &&
      isLuckWheelCell(position.position, contentType);
    save(playerId, {
      id, theme,
      cellLabel: position.routePosition ? getRouteCellLabel(position.routePosition) : key,
      contentType,
      cellTrapTitle: trapped?.trapTitle,
      specialThemeFlow,
      movie,
      luckWheel,
      sectors: contentType === 'movie' && !requiresPrompt && !movie
        ? wheelSectors(contentType, excludedMovieIds, undefined, luckWheel, theme) : undefined,
      excludedMovieIds,
      isPenalty: Boolean(position.penaltyRouteId),
      isFinalZone: usesFinalZoneRules(position),
    });
  }

  function apply(player: OnlinePlayer, action: ViewingAction, forceLongSeries: boolean) {
    const task = read(player.id);
    if (!task || task.id !== action.taskId) throw new GameConflict('Задание изменилось. Поле обновлено.');
    if (task.skipping) throw new GameConflict('Сначала выполни бросок назад.');
    if (branchToChoose(player) !== null) throw new GameConflict('Сначала выбери маршрут.');
    if (action.type === 'view-letter' && task.specialThemeFlow === 'letter' && !task.sectors) {
      const sectors = wheelSectors(task.contentType, task.excludedMovieIds, action.letter, task.luckWheel, task.theme);
      if (!sectors.length) throw new GameConflict('На эту букву в каталоге не осталось тайтлов. Попробуй другую.');
      save(player.id, { ...task, selectedLetter: action.letter, sectors });
      return;
    }
    if (action.type === 'view-link' && !task.movie && (task.specialThemeFlow === 'own-movie' ||
      (task.specialThemeFlow === 'own-series' && task.duration))) {
      const contentType = task.specialThemeFlow === 'own-series' ? 'series' : 'movie';
      const known = pool(contentType).find((movie) => movie.imdbId === action.imdbId);
      const title = known?.title || action.title || `IMDb ${action.imdbId}`;
      save(player.id, { ...task, movie: {
        imdbId: action.imdbId, title, originalTitle: known?.originalTitle || title,
        year: known?.year ?? null, imdbRating: known?.imdbRating ?? null,
        kinopoiskRating: known?.kinopoiskRating ?? null,
        sourceUrl: `https://www.imdb.com/title/${action.imdbId}/`, contentType,
      } });
      return;
    }
    const seriesPossible = task.contentType === 'series' || task.contentType === 'mixed';
    if (action.type === 'view-duration' && seriesPossible && !task.duration && !task.sectors && !task.watching
      && task.specialThemeFlow !== 'letter') {
      const duration = (forceLongSeries && task.contentType === 'series') || task.isFinalZone || usesFinalZoneRules(player)
        ? 240 : task.isPenalty ? 120 : action.duration;
      if (action.watchedAt !== undefined || action.watchedImdbId !== undefined) {
        if (task.forcedTitle) throw new GameConflict('Тайтл уже выбран ловушкой.');
        const watched = db.prepare('SELECT watched_movie FROM player_events WHERE player_id = ? AND watched_movie IS NOT NULL')
          .all(player.id)
          .map((row) => JSON.parse(String(row.watched_movie)) as WatchedMovie)
          .find((item) => item.watchedAt === action.watchedAt && item.imdbId === action.watchedImdbId &&
            item.contentType === 'series' && !item.skipped);
        if (!watched || task.contentType !== 'series' || task.isPenalty) {
          throw new GameConflict('Этот просмотренный сериал недоступен.');
        }
        save(player.id, {
          ...task, duration, watching: true, rewatch: true,
          movie: { ...watched, originalTitle: watched.title, contentType: 'series' },
        });
        return;
      }
      const sectors = task.specialThemeFlow === 'own-series' || task.forcedTitle ? undefined
        : wheelSectors(task.contentType, task.excludedMovieIds, undefined, task.luckWheel, task.theme);
      save(player.id, { ...task, duration, sectors });
      return;
    }
    if (action.type === 'view-skip' && (!task.isPenalty || task.forcedShared) &&
      ((task.movie && getWheelMovieId(task.movie) === action.movieId) ||
       (task.forcedShared && task.contentType === 'youtube' && action.movieId === ''))) {
      save(player.id, { ...task, skipping: true });
      return;
    }
    if (action.type === 'view-reroll' && !task.adminAssigned && !task.watching &&
      task.movie && getWheelMovieId(task.movie) === action.movieId && task.sectors) {
      const { movie, sectors, excludedMovieIds = [] } = task;
      const index = sectors.findIndex((sector) => getWheelMovieId(sector) === action.movieId);
      if (index < 0) throw new GameConflict('Тайтл уже изменился.');
      const nextExcluded = [...new Set([...excludedMovieIds, movie.imdbId || action.movieId])];
      const replacements = eligibleMovies(task.contentType, nextExcluded, task.selectedLetter, task.theme).filter((candidate) =>
        !sectors.some((sector) => getWheelMovieId(sector) === getWheelMovieId(candidate) ||
          (sector.imdbId && sector.imdbId === candidate.imdbId)),
      );
      const nextSectors = [...sectors];
      if (replacements.length) nextSectors[index] = replacements[randomInt(replacements.length)];
      else if (nextSectors.length > 1) nextSectors.splice(index, 1);
      else throw new GameConflict('В каталоге больше нет тайтлов для рерола.');
      save(player.id, {
        ...task, movie: undefined, sectors: nextSectors, excludedMovieIds: nextExcluded,
        reroll: { movie, sectors, excludedMovieIds, reason: action.reason },
      });
      return;
    }
    if (action.type === 'view-undo-reroll' && task.reroll && !task.movie && !task.watching) {
      const { movie, sectors, excludedMovieIds } = task.reroll;
      save(player.id, { ...task, movie, sectors, excludedMovieIds, reroll: undefined });
      return;
    }
    if (action.type === 'view-spin' && task.sectors && !task.watching) {
      if (task.movie) return;
      let sectors = task.sectors;
      if (!task.reroll && !task.luckWheelStarted) {
        const entries = action.entries ?? [];
        const maximum = task.extraCustomCount ?? (task.luckWheel ? 1 : 0);
        if ((task.luckWheel && !entries.length) || entries.length > maximum ||
          entries.some(({ contentType }) => task.contentType !== 'mixed' && contentType !== task.contentType)) {
          throw new GameConflict('Добавь свой вариант подходящего типа.');
        }
        const seen = new Set([...sectors.flatMap((movie) => [getWheelMovieId(movie), movie.imdbId].filter(Boolean)),
          ...(task.excludedMovieIds ?? [])]);
        const customs = entries.map((entry, customSlot) => {
          const custom = createManualMovie(entry.title, entry.contentType, entry.sourceUrl || '');
          if (!custom.title || (entry.sourceUrl && !custom.sourceUrl)) {
            throw new GameConflict('Введи название или ссылку на IMDb или Кинопоиск.');
          }
          const key = getWheelMovieId(custom);
          if (seen.has(key)) throw new GameConflict('Этот тайтл уже есть в колесе или был исключён.');
          seen.add(key);
          return { ...custom, customSlot };
        });
        sectors = [...sectors.slice(0, 20 - customs.length), ...customs];
      }
      if (!sectors.length) throw new GameConflict('В каталоге нет доступных тайтлов.');
      if (task.reroll) {
        const title = getRussianTitle(task.reroll.movie.title, task.reroll.movie.originalTitle);
        db.prepare('INSERT INTO player_events (player_id, message, created_at) VALUES (?, ?, ?)')
          .run(player.id, `${player.name} запросил рерол «${title}»: ${task.reroll.reason}`, new Date().toISOString());
      }
      let ticket = randomInt(sectors.reduce((sum, { wheelWeight }) => sum + (wheelWeight ?? 1), 0));
      const movie = sectors.find(({ wheelWeight }) => (ticket -= wheelWeight ?? 1) < 0)!;
      save(player.id, { ...task, sectors, movie, luckWheelStarted: task.luckWheel, extraCustomCount: undefined, reroll: undefined });
      return;
    }
    if (action.type === 'view-start' && (task.movie || task.contentType === 'youtube')) {
      if (task.forcedTitle && task.contentType === 'series' && !task.duration) {
        throw new GameConflict('Сначала выбери продолжительность сериала.');
      }
      const duration = forceLongSeries && task.movie?.contentType === 'series' ? 240 : task.duration;
      save(player.id, { ...task, duration, watching: true });
      return;
    }
    if (action.type === 'view-review' && task.watching) {
      const links = (action.links || []).map((link) => link.trim()).filter(Boolean);
      if (task.contentType === 'youtube' && (!links.length || links.some((link) => {
        try {
          return !['https:', 'http:'].includes(new URL(link).protocol);
        } catch {
          return true;
        }
      }))) throw new GameConflict('Добавь хотя бы одну корректную ссылку на видео.');
      const movie = task.movie;
      const duration = normalizeMovieDuration(movie?.duration) ||
        (movie?.adminEditedDuration ? undefined : normalizeMovieDuration(action.duration));
      const watched: WatchedMovie = {
        imdbId: movie?.imdbId || '',
        title: movie ? getRussianTitle(movie.title, movie.originalTitle) : task.theme,
        year: movie?.year ?? null,
        imdbRating: movie?.imdbRating ?? null,
        kinopoiskRating: movie?.kinopoiskRating ?? null,
        duration,
        sourceUrl: movie?.sourceUrl,
        contentType: movie?.contentType || (movie ? (task.contentType === 'series' ? 'series' : 'movie') : 'youtube'),
        links: task.contentType === 'youtube' ? links : undefined,
        rating: action.rating,
        review: action.review,
        watchedAt: new Date().toISOString(),
      };
      db.prepare('INSERT INTO player_events (player_id, message, created_at, watched_movie) VALUES (?, ?, ?, ?)')
        .run(player.id, `${player.name} посмотрел «${watched.title}» · ${watched.rating}/5`, watched.watchedAt, JSON.stringify(watched));
      const longMovie = isMovieLongerThan150Minutes(duration, Boolean(action.longerThanTwoHoursThirty));
      const longViewing = watched.contentType === 'series'
        ? (task.sharedDuration ?? task.duration) === 240
        : watched.contentType === 'movie' && longMovie;
      const extraDie = longViewing && !task.isPenalty && !task.isFinalZone && player.branchKind !== 'short';
      db.prepare('UPDATE players SET next_dice_count = ?, next_roll_dice_effect = NULL WHERE id = ?').run(extraDie ? 2 : 1, player.id);
      clear(player.id);
      return watched;
    }
    throw new GameConflict('Это действие сейчас недоступно.');
  }

  function completeSkip(player: OnlinePlayer, now: Date) {
    const task = read(player.id);
    if (!task?.skipping || (!task.movie && !(task.forcedShared && task.contentType === 'youtube'))) {
      throw new GameConflict('Пропуск уже отменён.');
    }
    const movie = task.movie;
    const watchedAt = now.toISOString();
    const title = movie ? getRussianTitle(movie.title, movie.originalTitle) : task.theme;
    const skipped: WatchedMovie = movie ? { ...movie, title, skipped: true, watchedAt } : {
      imdbId: '', title, year: null, imdbRating: null, kinopoiskRating: null,
      contentType: 'youtube', skipped: true, watchedAt,
    };
    db.prepare('INSERT INTO player_events (player_id, message, created_at, watched_movie) VALUES (?, ?, ?, ?)')
      .run(player.id, `${player.name} не посмотрел «${title}». Пропуск тайтла.`, watchedAt, JSON.stringify(skipped));
    clear(player.id);
    return movie ? [...(task.excludedMovieIds || []), movie.imdbId || getWheelMovieId(movie)] : [];
  }

  return { read, save, assign, apply, clear, completeSkip, replaceWithLowestRated, prepareWheel, assignForcedTitle };
}
