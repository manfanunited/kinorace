import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { SkipTitleButton } from './SkipTitleButton';

type Props = {
  theme: string;
  actionError?: string;
  busy?: boolean;
  allowLongDurationChoice?: boolean;
  onClose: () => void;
  onSkip?: () => void;
  onSubmit: (links: string[], rating: number, review: string, longerThanTwoHoursThirty: boolean) => void;
};

export function YoutubeReviewModal({ theme, onClose, onSubmit, onSkip, actionError, busy, allowLongDurationChoice }: Props) {
  const [links, setLinks] = useState(['']);
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [review, setReview] = useState('');
  const [error, setError] = useState('');
  const [longDuration, setLongDuration] = useState(false);

  const updateLink = (index: number, value: string) => {
    setLinks((current) => {
      const next = [...current];
      next[index] = value;
      if (value.trim() && index === current.length - 1 && next.length < 5) next.push('');
      return next;
    });
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const savedLinks = links.map((link) => link.trim()).filter(Boolean);
    if (!savedLinks.length || !rating || !review.trim()) {
      setError('Добавь ссылку на видео, оценку и отзыв.');
      return;
    }
    onSubmit(savedLinks, rating, review.trim(), Boolean(allowLongDurationChoice && longDuration));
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
        <div className="film-result__topline"><p>Видео просмотрено?</p></div>
        <h1>{theme}</h1>
        <form className="film-review__form" onSubmit={submit}>
          <div className="youtube-review__links">
            {links.map((link, index) => (
              <label key={index} className="film-review__review-field">
                <span>Ссылка на видео {index + 1}</span>
                <input
                  type="text"
                  value={link}
                  onChange={(event) => updateLink(index, event.target.value)}
                />
              </label>
            ))}
          </div>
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
                    <span
                      className="film-review__star-shape"
                      style={{
                        color: isHalf ? 'transparent' : fill,
                        background: isHalf ? fill : 'none',
                        backgroundClip: isHalf ? 'text' : undefined,
                      }}
                    >★</span>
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
            <span>Отзыв</span>
            <textarea
              value={review}
              onChange={(event) => setReview(event.target.value)}
              placeholder="Поделись впечатлениями — можно написать хоть одно слово, хоть несколько абзацев 🙂"
              rows={5}
            />
          </label>
          {(error || actionError) && <p className="film-review__error" role="alert">{error || actionError}</p>}
          <div className="film-review__actions">
            {onSkip && <SkipTitleButton disabled={busy} onSkip={onSkip}>Не посмотрел</SkipTitleButton>}
            <button className="gold-primary-action" type="submit" disabled={busy}>Просмотрено</button>
          </div>
          {allowLongDurationChoice && <label className="film-review__long-duration">
            <input type="checkbox" checked={longDuration} onChange={(event) => setLongDuration(event.target.checked)} />
            Продолжительность более 2ч 30мин
          </label>}
        </form>
      </section>
    </div>
  );
}
