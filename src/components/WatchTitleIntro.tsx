import type { WheelMovie } from '../game/wheelMovies';
import { EffectBadges, seriesDiscountTitle } from './EffectBadges';
import { SeriesWatchDuration } from './SeriesWatchDuration';

export function WatchTitleIntro({ movie, onContinue, disabled, label = 'Посмотрел?', error, seriesMinutes, sharedSeries, viewingEffects = [] }: {
  movie: WheelMovie;
  onContinue: () => void;
  disabled?: boolean;
  label?: string;
  error?: string;
  seriesMinutes?: 120 | 240;
  sharedSeries?: boolean;
  viewingEffects?: string[];
}) {
  return (
    <div className="film-roulette-overlay" role="dialog" aria-modal="true" aria-label={movie.title}>
      <section className="film-result youtube-intro">
        <div className="film-result__topline"><p>ПЕРЕЙТИ К ПРОСМОТРУ</p></div>
        <h1>{movie.title}</h1>
        {movie.sourceUrl && (
          <a
            className="luck-wheel-entry__external-link"
            href={movie.sourceUrl}
            target="_blank"
            rel="noreferrer"
          >
            Открыть страницу IMDb
          </a>
        )}
        <p>Посмотри выбранный тайтл, а после просмотра вернись сюда, чтобы оставить оценку и отзыв.</p>
        <EffectBadges titles={viewingEffects?.filter((title) => !seriesMinutes || title !== seriesDiscountTitle) ?? []} />
        {seriesMinutes && <SeriesWatchDuration minutes={seriesMinutes} shared={sharedSeries} effects={viewingEffects} />}
        {error && <p className="film-review__error" role="alert">{error}</p>}
        <button className="gold-primary-action" type="button" disabled={disabled} onClick={onContinue}>{label}</button>
      </section>
    </div>
  );
}
