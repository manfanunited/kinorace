import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FilmRoulette } from '../components/FilmRoulette';
import { CellContentChoiceModal } from '../components/CellContentChoiceModal';
import { FilmReviewModal } from '../components/FilmReviewModal';
import { YoutubeReviewModal } from '../components/YoutubeReviewModal';
import { SpecialThemePromptModal } from '../components/SpecialThemePromptModal';
import { WatchTitleIntro } from '../components/WatchTitleIntro';
import { viewingEffectTitles } from '../components/EffectBadges';
import { fetchWheelMovieMeta, getMoviePosterUrl } from '../game/wheelMovies';
import { getWheelMovieId } from '../game/customWheelMovie';
import type { OnlineGame, OnlinePlayer, OnlineViewing, ViewingAction } from '../game/online';
import { api } from './api';

type Props = {
  task: OnlineViewing;
  player: OnlinePlayer;
  busy: boolean;
  allowReroll?: boolean;
  error?: string;
  close: () => void;
  act: (action: ViewingAction) => Promise<OnlineGame | undefined>;
};

type KinopoiskRating = { rating: number; url: string };
const recentRatings = new Map<string, KinopoiskRating>();

export function OnlineViewingModal({ task, player, busy, allowReroll, error, close, act }: Props) {
  const taskId = task.id;
  const cantRefuse = player.activeBonuses?.some(({ effectId }) => effectId === 'cant-refuse');
  const allowSkip = Boolean(task.forcedShared) || (!task.isPenalty && !cantRefuse);
  const type = task.movie?.contentType ?? (task.contentType === 'series' ? 'series' : 'movie');
  const effects = task.movie ? viewingEffectTitles(type, player.activeBonuses) : [];
  const selectionEffects = [
    ...(task.lowestRated ? ['А вдруг он ошибся?'] : []),
    ...(task.forcedTitle ? ['Зелёного слоника заказывали?'] : []),
    ...(task.cellTrapTitle ? [task.cellTrapTitle] : []),
  ];
  const serialManiac = type === 'series' && player.activeBonuses?.some(({ effectId }) => effectId === 'serial-maniac');
  const seriesMinutes = serialManiac || task.isFinalZone ? 240 : task.sharedDuration ?? task.duration ?? 120;
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const posterUrl = task.movie ? getMoviePosterUrl(task.movie) : '';
  const ratingKey = task.movie && (task.movie.imdbId || task.movie.sourceUrl)
    ? JSON.stringify([task.movie.imdbId, task.movie.sourceUrl]) : null;
  const [kinopoisk, setKinopoisk] = useState<(KinopoiskRating & { key: string }) | null>(null);
  useEffect(() => {
    if (posterUrl) new Image().src = posterUrl;
  }, [posterUrl]);
  useEffect(() => {
    if (!ratingKey || recentRatings.has(ratingKey)) return;
    let active = true;
    api<{ result: KinopoiskRating | null }>(`/game/kinopoisk-rating?taskId=${encodeURIComponent(taskId)}`)
      .then(({ result }) => {
        if (!result) return;
        if (recentRatings.size >= 80) recentRatings.delete(recentRatings.keys().next().value!);
        recentRatings.set(ratingKey, result);
        if (active) setKinopoisk({ key: ratingKey, ...result });
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [ratingKey, taskId]);
  const currentRating = ratingKey ? recentRatings.get(ratingKey) ?? (kinopoisk?.key === ratingKey ? kinopoisk : null) : null;

  async function submitLink(value: string) {
    if (busy || lookupBusy) return;
    setLookupError('');
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      setLookupError('Нужна ссылка на страницу тайтла на IMDb.');
      return;
    }
    const imdbId = /^\/title\/(tt\d{7,12})(?:\/|$)/i.exec(url.pathname)?.[1]?.toLowerCase();
    if (!imdbId || !['imdb.com', 'www.imdb.com', 'm.imdb.com'].includes(url.hostname) || !['http:', 'https:'].includes(url.protocol)) {
      setLookupError('Нужна ссылка на страницу тайтла на IMDb.');
      return;
    }
    setLookupBusy(true);
    try {
      const meta = await fetchWheelMovieMeta(imdbId, task.contentType === 'series' ? 'series' : 'movie', AbortSignal.timeout(3500))
        .catch(() => null);
      await act({ type: 'view-link', taskId, imdbId, title: typeof meta?.name === 'string' ? meta.name : undefined });
    } finally {
      setLookupBusy(false);
    }
  }
  if (task.watching && task.movie) {
    return (
      <FilmReviewModal
        movie={task.movie}
        contentType={task.movie.contentType}
        allowSkip={allowSkip}
        allowLongDurationChoice={task.movie.contentType !== 'series' && !task.isPenalty && !task.isFinalZone && player.branchKind !== 'short'}
        seriesMinutes={seriesMinutes}
        sharedSeries={task.sharedTitle && !serialManiac}
        viewingEffects={[...effects, ...selectionEffects]}
        kinopoisk={currentRating}
        busy={busy}
        actionError={error}
        onClose={close}
        onNotWatched={() => void act({ type: 'view-skip', taskId, movieId: getWheelMovieId(task.movie!) })}
        onSubmit={(rating, review, longerThanTwoHoursThirty, movie) => void act({
          type: 'view-review', taskId, rating, review,
          duration: movie.duration ?? undefined, longerThanTwoHoursThirty,
        })}
      />
    );
  }
  if (task.watching && task.contentType === 'youtube') {
    return (
      <YoutubeReviewModal
        theme={task.theme}
        allowLongDurationChoice={!task.isPenalty && !task.isFinalZone && player.branchKind !== 'short'}
        busy={busy}
        actionError={error}
        onClose={close}
        onSkip={!task.isPenalty || task.forcedShared
          ? () => void act({ type: 'view-skip', taskId, movieId: '' }) : undefined}
        onSubmit={(links, rating, review, longerThanTwoHoursThirty) => void act({
          type: 'view-review', taskId, rating, review, links, longerThanTwoHoursThirty,
        })}
      />
    );
  }
  const choosingForcedDuration = task.forcedTitle && task.contentType === 'series' && !task.duration;
  const wheelSectors = !choosingForcedDuration && (task.sharedTitle || task.lowestRated || task.forcedTitle) && task.movie
    ? [task.movie] : task.sectors;
  if (wheelSectors) {
    return (
      <FilmRoulette
        key={JSON.stringify([task.excludedMovieIds, task.movie?.adminEditedDuration
          ? [task.movie.contentType, task.movie.duration] : null])}
        request={{
          ...task, player, sectors: wheelSectors, selectedMovie: task.movie,
          luckWheelStarted: task.luckWheelStarted && !task.reroll,
        }}
        allowSkip={allowSkip}
        allowReroll={!task.sharedTitle && !task.lowestRated && !task.forcedTitle && !task.adminAssigned && allowReroll}
        seriesMinutes={seriesMinutes}
        sharedSeries={task.sharedTitle && !serialManiac}
        viewingEffects={selectionEffects}
        kinopoisk={currentRating}
        busy={busy}
        actionError={error}
        onSpinRequest={async (custom) => {
          const entries = custom.map(({ title, contentType, sourceUrl }) => ({ title, contentType: contentType ?? 'movie', sourceUrl }));
          const viewing = (await act({ type: 'view-spin', taskId, entries }))?.viewing;
          if (viewing?.movie && viewing.sectors) return { movie: viewing.movie, sectors: viewing.sectors };
        }}
        onRerollRequest={(movie, reason) => void act({ type: 'view-reroll', taskId, movieId: getWheelMovieId(movie), reason })}
        onUndoReroll={task.reroll ? () => void act({ type: 'view-undo-reroll', taskId }) : undefined}
        onStartWatching={() => void act({ type: 'view-start', taskId })}
        onSelectionChange={() => {}}
        onSkip={(movie) => void act({ type: 'view-skip', taskId, movieId: getWheelMovieId(movie) })}
        onReroll={() => {}}
        onClose={close}
      />
    );
  }
  if (task.movie && !choosingForcedDuration) {
    return (
      <WatchTitleIntro
        movie={task.movie}
        label={task.specialThemeFlow === 'own-movie' || task.specialThemeFlow === 'own-series' ? 'Что ж, посмотрим' : undefined}
        seriesMinutes={type === 'series' ? seriesMinutes : undefined}
        sharedSeries={task.sharedTitle && !serialManiac}
        viewingEffects={[...effects, ...selectionEffects]}
        disabled={busy}
        error={error}
        onContinue={() => void act({ type: 'view-start', taskId })}
      />
    );
  }
  if (task.specialThemeFlow === 'letter' || task.specialThemeFlow === 'own-movie' ||
    (task.specialThemeFlow === 'own-series' && task.duration)) {
    const letter = task.specialThemeFlow === 'letter';
    return (
      <SpecialThemePromptModal
        theme={task.theme}
        mode={letter ? 'letter' : 'imdb'}
        busy={busy || lookupBusy}
        actionError={lookupError || error}
        onClose={close}
        onSubmit={(value) => {
          if (letter) void act({ type: 'view-letter', taskId, letter: value });
          else void submitLink(value);
        }}
      />
    );
  }
  if (task.contentType !== 'youtube') {
    const seen = new Set<string>();
    const watchedSeries = (player.watchedMovies || []).filter((item) => {
      if (item.contentType !== 'series' || item.skipped) return false;
      const key = item.imdbId || item.title.trim().toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return (
      <CellContentChoiceModal
        request={{ ...task, player }}
        watchedSeries={watchedSeries}
        busy={busy}
        actionError={error}
        grantsExtraDie={player.branchKind !== 'short'}
        forcedTitle={choosingForcedDuration ? task.movie?.title : undefined}
        onClose={close}
        onConfirm={(duration, source, watched) => void act({
          type: 'view-duration', taskId,
          duration: duration === 'short' ? 120 : 240,
          ...(source === 'watched' && watched ? { watchedAt: watched.watchedAt, watchedImdbId: watched.imdbId } : {}),
        })}
      />
    );
  }
  return (
    <div className="film-roulette-overlay">
      <section className="film-result film-review" role="dialog" aria-modal="true" aria-label={task.theme}>
        <button className="film-review__close" type="button" onClick={close} aria-label="Закрыть">
          <X size={20} />
        </button>
        <p>Клетка {task.cellLabel}</p>
        <h1>{task.theme}</h1>
        <p>Выбери видео по тематике на любом удобном ресурсе, когда будешь отмечаться о просмотре — нужно будет вставить ссылку на видео (можно несколько). Хорошего просмотра!</p>
        <button
          type="button"
          className="gold-primary-action"
          disabled={busy}
          onClick={() => void act({ type: 'view-start', taskId })}
        >
          Перейти к просмотру
        </button>
        {error && <p role="alert">{error}</p>}
      </section>
    </div>
  );
}
