import { useState } from 'react';
import { X } from 'lucide-react';
import type { FilmRouletteRequest } from '../game/filmRoulette';
import type { WatchedMovie } from '../game/model';
import { EffectBadges, seriesDiscountTitle } from './EffectBadges';

type Props = {
  request: FilmRouletteRequest;
  watchedSeries: WatchedMovie[];
  busy?: boolean;
  actionError?: string;
  allowDirectLink?: boolean;
  grantsExtraDie?: boolean;
  forcedTitle?: string;
  onClose: () => void;
  onConfirm: (
    duration: 'short' | 'long' | 'four-hours',
    source: 'new' | 'watched',
    watched?: WatchedMovie,
  ) => void;
};

export function CellContentChoiceModal({ request, watchedSeries, busy, actionError, allowDirectLink = true, grantsExtraDie = true, forcedTitle, onClose, onConfirm }: Props) {
  const serialManiac = request.player.activeBonuses?.some((bonus) => bonus.effectId === 'serial-maniac') || false;
  const hasSeriesDiscount = request.player.activeBonuses?.some(({ effectId, armed }) => effectId === 'two-for-one' && armed);
  const [duration, setDuration] = useState<'short' | 'long' | 'four-hours' | null>(
    request.contentType === 'series' && serialManiac ? 'long' : null,
  );
  const [source, setSource] = useState<'new' | 'watched' | null>(null);
  const [choosingWatched, setChoosingWatched] = useState(false);
  const isSeries = request.contentType === 'series';
  const isPenalty = request.isPenalty;
  const isFinalZone = request.isFinalZone;
  const isOwnSeries = allowDirectLink && (request.theme === 'Сериал на свое усмотрение' || request.theme === 'Мультсериал на свое усмотрение');
  const selected = duration && (!isSeries || isPenalty || forcedTitle || source);

  return (
    <div className="branch-choice-overlay">
      <section className="branch-choice cell-content-choice" role="dialog" aria-modal="true">
        <header className="branch-choice__header">
          <button
            className="film-review__close"
            type="button"
            onClick={onClose}
            aria-label="Свернуть"
          >
            <X size={20} />
          </button>
          <p>КЛЕТКА {request.cellLabel}</p>
          <h2>{forcedTitle ?? request.theme}</h2>
          <span>{isPenalty
            ? 'На штрафном круге пропуск просмотра недоступен'
            : isSeries
            ? 'Выберите параметры просмотра сериала'
            : 'На случай, если выпадет сериал, выберите продолжительность просмотра'}</span>
        </header>
      <section className="cell-choice__group">
          <h3>{isPenalty && !isFinalZone ? 'Минимальная длительность просмотра' : 'Продолжительность просмотра'}</h3>
          <div className="cell-choice__options">
            {isSeries && serialManiac ? <button
              className="branch-choice__option is-selected"
              type="button"
              onClick={() => setDuration('long')}
            >
              <strong>Серийный маньяк: 240 минут</strong><span>После просмотра бросается только один кубик</span>
            </button> : isPenalty && !isFinalZone ? <button
              className={`branch-choice__option ${duration ? 'is-selected' : ''}`}
              type="button"
              onClick={() => setDuration('short')}
            >
              <strong>{forcedTitle ? '120+ минут' : 'Фильм — 90+ минут · сериал — 120+ минут'}</strong>
          </button> : isFinalZone ? <button
            className={`branch-choice__option ${duration === 'four-hours' ? 'is-selected' : ''}`}
            type="button"
            onClick={() => setDuration('four-hours')}
          >
            <strong>{isSeries ? '4 часа' : 'Если выпадет сериал — 4 часа'}</strong>
          </button> : <>
              <button
                className={`branch-choice__option ${duration === 'short' ? 'is-selected' : ''}`}
                type="button"
                onClick={() => setDuration('short')}
              >
                <strong>Короткий просмотр</strong><span>120 минут</span>
              </button>
              <button
                className={`branch-choice__option ${duration === 'long' ? 'is-selected' : ''}`}
                type="button"
                onClick={() => setDuration('long')}
              >
                <strong>Длинный просмотр</strong>
                <span>240 минут{grantsExtraDie ? ' · плюс один кубик к последующему броску' : ''}</span>
              </button>
            </>}
          </div>
        </section>
        {hasSeriesDiscount && <EffectBadges
          titles={[seriesDiscountTitle]}
          details={!isSeries ? { [seriesDiscountTitle]: 'Сработает, если выпадет сериал.' } : undefined}
        />}
        {isSeries && !isPenalty && !forcedTitle && <>
          <div className="cell-choice__divider" />
          <section className="cell-choice__group">
            <h3>Какой тайтл?</h3>
            <div className="cell-choice__options">
              <button
                className={`branch-choice__option ${source === 'new' ? 'is-selected' : ''}`}
                type="button"
                onClick={() => { setSource('new'); setChoosingWatched(false); }}
              >
                <strong>Новый тайтл</strong><span>{isOwnSeries ? 'Выбрать сериал по ссылке IMDb' : 'Перейти к рулетке сериалов'}</span>
              </button>
              <button
                className={`branch-choice__option ${source === 'watched' ? 'is-selected' : ''}`}
                type="button"
                disabled={!watchedSeries.length}
                onClick={() => { setSource('watched'); setChoosingWatched(false); }}
              >
                <strong>Тайтл, который уже смотрел</strong>
                <span>{watchedSeries.length
                  ? 'Колесо приколов только с негативными эффектами'
                  : 'В просмотренных сериалах пока пусто'}</span>
              </button>
            </div>
          </section>
        </>}
        {source === 'watched' && selected && !choosingWatched && <button
          className="gold-primary-action cell-choice__confirm"
          type="button"
          onClick={() => setChoosingWatched(true)}
        >Выбрать из просмотренного</button>}
        {choosingWatched && duration && <div className="cell-choice__watched-list">
          <strong id="watched-series-title">Выбери просмотренный сериал</strong>
          <div className="cell-choice__watched-items" role="group" aria-labelledby="watched-series-title">
            {watchedSeries.map((item) => {
              const label = `${item.title}${item.year ? ` (${item.year})` : ''}`;
              return (
                <button
                  key={item.watchedAt + item.imdbId}
                  type="button"
                  title={label}
                  disabled={busy}
                  onClick={() => onConfirm(duration, 'watched', item)}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>}
        {!choosingWatched && selected && (isPenalty || source !== 'watched') && <button
          className="gold-primary-action cell-choice__confirm"
          type="button"
          disabled={busy}
          onClick={() => onConfirm(duration!, source ?? 'new')}
        >
          {forcedTitle ? 'Продолжить' : isOwnSeries ? 'Вставить ссылку IMDb' : 'Вращайте барабан'}
        </button>}
        {actionError && <p className="film-review__error" role="alert">{actionError}</p>}
      </section>
    </div>
  );
}
