import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { EffectBadges, seriesDiscountTitle } from './EffectBadges';
import { SeriesWatchDuration } from './SeriesWatchDuration';
import {
  formatMovieDuration,
  fetchWheelMovieMeta,
  getMoviePosterUrl,
  getRussianTitle,
  type WheelMovie,
} from '../game/wheelMovies';

type FilmReviewModalProps = {
  movie: WheelMovie;
  contentType?: 'movie' | 'series';
  allowLongDurationChoice?: boolean;
  allowSkip?: boolean;
  busy?: boolean;
  actionError?: string;
  seriesMinutes?: 120 | 240;
  sharedSeries?: boolean;
  viewingEffects?: string[];
  kinopoisk?: { rating: number; url: string } | null;
  onClose: () => void;
  onNotWatched: () => void;
  onSubmit: (
    rating: number,
    review: string,
    longerThanTwoHoursThirty: boolean,
    reviewedMovie: WheelMovie,
  ) => void;
};

export function FilmReviewModal({ movie, contentType = 'movie', allowLongDurationChoice = false, allowSkip = true, busy = false, actionError, seriesMinutes, sharedSeries, viewingEffects = [], kinopoisk, onClose, onNotWatched, onSubmit }: FilmReviewModalProps) {
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [review, setReview] = useState('');
  const [error, setError] = useState('');
  const [posterFailed, setPosterFailed] = useState(false);
  const [movieMetadata, setMovieData] = useState(movie);
  const movieData = movie.adminEditedDuration
    ? { ...movieMetadata, contentType: movie.contentType, duration: movie.duration }
    : movieMetadata;
  const [longerThanTwoHoursThirty, setLongerThanTwoHoursThirty] = useState(false);

  useEffect(() => {
    if (
      !movie.imdbId.startsWith('tt') ||
      (movie.imdbRating !== null && movie.posterUrl && movie.duration)
    ) return;
    const controller = new AbortController();

    fetchWheelMovieMeta(movie.imdbId, contentType, controller.signal)
      .then((meta) => {
        if (!meta || controller.signal.aborted) return;
        const value = Number.parseFloat(String(meta.imdbRating || ''));
        setMovieData((current) => ({
          ...current,
          title: current.wheelId?.startsWith('catalog:') ? current.title
            : getRussianTitle(current.title, typeof meta.name === 'string' ? meta.name : undefined, typeof meta.originalTitle === 'string' ? meta.originalTitle : undefined),
          originalTitle: typeof meta.originalTitle === 'string' ? meta.originalTitle : current.originalTitle,
          year: current.wheelId?.startsWith('catalog:') && current.year !== null
            ? current.year : Number.parseInt(String(meta.year || ''), 10) || current.year,
          imdbRating: Number.isFinite(value) ? value : current.imdbRating,
          duration: formatMovieDuration(meta.runtime) || current.duration,
          posterUrl: typeof meta.poster === 'string' ? meta.poster : current.posterUrl,
        }));
      })
      .catch(() => undefined);

    return () => controller.abort();
  }, [contentType, movie.imdbId, movie.duration, movie.imdbRating, movie.posterUrl]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (rating === 0 || !review.trim()) {
      setError('Поставь оценку и напиши отзыв, чтобы продолжить.');
      return;
    }
    onSubmit(rating, review.trim(), longerThanTwoHoursThirty, movieData);
  };

  const shownRating = hoverRating ?? rating;

  return (
    <div className="film-roulette-overlay film-review-overlay" role="dialog" aria-modal="true">
      <section className="film-result film-review">
        <button
          className="film-review__close"
          type="button"
          aria-label="Закрыть"
          onClick={onClose}
        >
          <X size={20} />
        </button>
        <div className="film-result__topline">
          <p>{contentType === 'series' ? 'Сериал просмотрен?' : 'Фильм просмотрен?'}</p>
        </div>
        <h1>{movieData.title}{movieData.year ? `, ${movieData.year}` : ''}</h1>
        <p className="film-result__duration">
          Продолжительность: {(!movie.adminEditedDuration && movie.durationLabel) || movieData.duration || '—'}
        </p>
        <EffectBadges titles={viewingEffects.filter((title) => !seriesMinutes || title !== seriesDiscountTitle)} />
        {movieData.originalTitle !== movieData.title && <p className="film-result__year">{movieData.originalTitle}</p>}

        {(movieData.posterUrl || movie.imdbId.startsWith('tt')) && <div className="film-result__poster">
          {!posterFailed ? (
            <img
              src={getMoviePosterUrl(movieData)}
              alt={`Постер фильма «${movieData.title}»`}
              onError={() => setPosterFailed(true)}
            />
          ) : (
            <div className="film-result__poster-fallback">
              <span>{movie.title}</span>
            </div>
          )}
        </div>}

        {movie.sourceUrl && (
          <a
            className="luck-wheel-entry__external-link"
            href={movie.sourceUrl}
            target="_blank"
            rel="noreferrer"
          >
            Открыть источник тайтла
          </a>
        )}

        {(movie.imdbId.startsWith('tt') || kinopoisk || movieData.imdbRating !== null) && <div className="film-result__ratings">
          {movie.imdbId.startsWith('tt') && <a
            className="film-rating"
            href={`https://www.imdb.com/title/${movie.imdbId}/`}
            target="_blank"
            rel="noreferrer"
            aria-label={`Открыть ${movie.title} на IMDb`}
          >
            <span className="film-rating__logo film-rating__logo--imdb">IMDb</span>
            <strong>{movieData.imdbRating?.toFixed(1) ?? '—'}</strong>
          </a>}
          {!movie.imdbId && movieData.imdbRating !== null && <span className="film-rating">
            <span className="film-rating__logo film-rating__logo--imdb">IMDb</span>
            <strong>{movieData.imdbRating.toFixed(1)}</strong>
          </span>}
          <a
            className="film-rating"
            href={kinopoisk?.url ?? `https://www.kinopoisk.ru/index.php?kp_query=${encodeURIComponent(movie.title)}`}
            target="_blank"
            rel="noreferrer"
            aria-label={`Найти ${movie.title} на Кинопоиске`}
          >
            <span className="film-rating__logo film-rating__logo--kinopoisk">К</span>
            <strong>{(kinopoisk?.rating ?? movie.kinopoiskRating)?.toFixed(1) ?? '—'}</strong>
          </a>
        </div>}

        <form className="film-review__form" onSubmit={submit}>
          <fieldset className="film-review__rating-field" onMouseLeave={() => setHoverRating(null)}>
            <legend>Твоя оценка</legend>
            <div className="film-review__stars">
              {Array.from({ length: 5 }, (_, index) => {
                const starRating = index + 1;
                const isFull = shownRating >= starRating;
                const isHalf = shownRating >= starRating - 0.5 && !isFull;
                const fill = isFull
                  ? '#f0c34f'
                  : isHalf
                    ? 'linear-gradient(90deg, #f0c34f 50%, #777a82 50%)'
                    : '#777a82';

                return (
                  <span className="film-review__star" key={starRating}>
                    <span className="film-review__star-shape" style={{
                      color: isHalf ? 'transparent' : fill,
                      background: isHalf ? fill : 'none',
                      backgroundClip: isHalf ? 'text' : undefined,
                    }}>★</span>
                    <button
                      type="button"
                      className="film-review__star-half film-review__star-half--left"
                      aria-label={`Оценка ${starRating - 0.5} из 5`}
                      onMouseEnter={() => setHoverRating(starRating - 0.5)}
                      onFocus={() => setHoverRating(starRating - 0.5)}
                      onBlur={() => setHoverRating(null)}
                      onClick={() => setRating(starRating - 0.5)}
                    />
                    <button
                      type="button"
                      className="film-review__star-half film-review__star-half--right"
                      aria-label={`Оценка ${starRating} из 5`}
                      onMouseEnter={() => setHoverRating(starRating)}
                      onFocus={() => setHoverRating(starRating)}
                      onBlur={() => setHoverRating(null)}
                      onClick={() => setRating(starRating)}
                    />
                  </span>
                );
              })}
            </div>
            <span className="film-review__rating-value">
              {shownRating ? `${shownRating.toFixed(1)} / 5` : 'Выбери от 0,5 до 5'}
            </span>
          </fieldset>

          <label className="film-review__review-field">
            <span>{contentType === 'series' ? 'Отзыв на сериал' : 'Отзыв на фильм'}</span>
            <textarea
              value={review}
              onChange={(event) => setReview(event.target.value)}
              placeholder="Поделись впечатлениями — можно написать хоть одно слово, хоть несколько абзацев 🙂"
              rows={5}
            />
          </label>
          {(error || actionError) && <p className="film-review__error" role="alert">{error || actionError}</p>}
          {contentType === 'series' && seriesMinutes && <SeriesWatchDuration
            minutes={seriesMinutes}
            shared={sharedSeries}
            effects={viewingEffects}
          />}
          <div className="film-review__actions">
            {allowSkip && <button
              className="film-result__secondary-action"
              type="button"
              onClick={onNotWatched}
              disabled={busy}
            >
              Не посмотрел
            </button>}
            <button className="gold-primary-action" type="submit" disabled={busy}>Просмотрено</button>
          </div>
          {contentType === 'movie' && allowLongDurationChoice && !movieData.duration && <label className="film-review__long-duration">
            <input
              type="checkbox"
              checked={longerThanTwoHoursThirty}
              onChange={(event) => setLongerThanTwoHoursThirty(event.target.checked)}
            />
            <span>Фильм был больше 2ч 30мин</span>
          </label>}
        </form>
      </section>
    </div>
  );
}
