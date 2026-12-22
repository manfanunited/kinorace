import { wheelLabelStyle } from '../game/wheelLabels';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from 'react';
import { ArrowLeft, Film, X } from 'lucide-react';
import { EffectBadges, seriesDiscountTitle, viewingEffectTitles } from './EffectBadges';
import { SeriesWatchDuration } from './SeriesWatchDuration';
import {
  formatMovieDuration,
  fetchWheelMovieMeta,
  getMoviePosterUrl,
  getRussianTitle,
  wheelMovies,
  wheelSeries,
  type WheelMovie,
} from '../game/wheelMovies';
import type { FilmRouletteRequest } from '../game/filmRoulette';
import { createManualMovie, getWheelMovieId, parseTitleLink, type CustomTitleType } from '../game/customWheelMovie';
import { getCatalogPool } from '../game/titleCatalog';

type FilmRouletteProps = {
  request: FilmRouletteRequest;
  onStartWatching: (movie: WheelMovie) => void;
  onSkip: (movie: WheelMovie, excludedMovieIds: string[]) => void;
  allowSkip?: boolean;
  allowReroll?: boolean;
  onSpinRequest?: (custom: WheelMovie[]) => Promise<{ movie: WheelMovie; sectors: WheelMovie[] } | undefined>;
  onRerollRequest?: (movie: WheelMovie, reason: string) => void;
  onUndoReroll?: () => void;
  busy?: boolean;
  actionError?: string;
  seriesMinutes?: 120 | 240;
  sharedSeries?: boolean;
  viewingEffects?: string[];
  kinopoisk?: { rating: number; url: string } | null;
  onReroll: (movie: WheelMovie, reason: string) => void;
  onSelectionChange: (
    movie: WheelMovie | null,
    sectors: WheelMovie[],
    excludedMovieIds: string[],
  ) => void;
  onClose: (sectors: WheelMovie[], excludedMovieIds: string[]) => void;
};

type Phase = 'ready' | 'spinning' | 'result' | 'reroll';

const sectorColors = [
  '#d84a52', '#e4773d', '#d5a83e', '#779b4d', '#398d83',
  '#397d9e', '#526ba8', '#765b9c', '#a44f86', '#c14f68',
  '#dd8d43', '#b3a943', '#5d965f', '#378d99', '#4c77ad',
  '#765eab', '#a655a0', '#ce5b7e', '#ce784e', '#b58d47',
];

function getRoulettePool(contentType: FilmRouletteRequest['contentType']) {
  if (contentType === 'series') return wheelSeries;
  if (contentType === 'mixed') return [...wheelMovies, ...wheelSeries];
  return wheelMovies;
}

function chooseWheelMovies(
  excludedMovieIds: string[],
  contentType: FilmRouletteRequest['contentType'],
  requestLetter?: string,
  theme?: string,
) {
  const excluded = new Set(excludedMovieIds);
  const catalogue = getCatalogPool(theme, contentType, requestLetter);
  const shuffled = (catalogue ?? getRoulettePool(contentType)).filter((movie) =>
    !excluded.has(movie.imdbId || getWheelMovieId(movie)) &&
    (catalogue || !requestLetter || movie.title.trim().toLocaleLowerCase('ru-RU').startsWith(requestLetter.toLocaleLowerCase('ru-RU'))),
  );
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled.slice(0, 20);
}


function getRotationTarget(
  currentRotation: number,
  sectorCenter: number,
) {
  const alignment = (360 - ((currentRotation + sectorCenter) % 360)) % 360;
  return currentRotation + 360 * 8 + alignment;
}

export function FilmRoulette({
  request,
  onStartWatching,
  onSkip,
  allowSkip = true,
  allowReroll = true,
  onSpinRequest,
  onRerollRequest,
  onUndoReroll,
  busy = false,
  actionError,
  seriesMinutes,
  sharedSeries,
  viewingEffects = [],
  kinopoisk,
  onReroll,
  onSelectionChange,
  onClose,
}: FilmRouletteProps) {
  const initialCustomMovie = request.sectors?.find((movie) => movie.isCustom && (movie.customSlot ?? 0) === 0);
  const initialCustomMovie2 = request.sectors?.find((movie) => movie.isCustom && movie.customSlot === 1);
  const allowedCustomCount = request.luckWheel && !(onSpinRequest && request.luckWheelStarted)
    ? Math.max(1, request.extraCustomCount || 0)
    : request.extraCustomCount || 0;
  const requiredCustomCount = onSpinRequest ? Number(Boolean(request.luckWheel && !request.luckWheelStarted)) : allowedCustomCount;
  const randomSectorCount = request.luckWheel ? 20 - requiredCustomCount : 20;
  const [sectors, setSectors] = useState(
    () => request.sectors?.map((movie) => movie.isCustom && movie.customSlot === undefined
      ? { ...movie, customSlot: 0 }
      : movie) || chooseWheelMovies(
      request.excludedMovieIds || [],
      request.contentType,
      request.selectedLetter,
      request.theme,
    )
      .slice(0, randomSectorCount),
  );
  const personalSectors = sectors.filter(({ isCustom }) => isCustom);
  const personalTitlesReady = personalSectors.length >= requiredCustomCount &&
    (!requiredCustomCount || personalSectors.some(({ customSlot }) => customSlot === 0));
  const visibleSectors = onSpinRequest && sectors.length > 20
    ? [...sectors.filter(({ isCustom }) => !isCustom).slice(0, 20 - personalSectors.length), ...personalSectors]
    : sectors;
  const [excludedMovieIds, setExcludedMovieIds] = useState(
    () => request.excludedMovieIds || [],
  );
  const excludedPersonalTitle = personalSectors.some((movie) =>
    excludedMovieIds.includes(movie.imdbId || getWheelMovieId(movie)),
  );
  const [phase, setPhase] = useState<Phase>(() =>
    request.selectedMovie ? 'result' : 'ready',
  );
  const phaseRef = useRef<Phase>(request.selectedMovie ? 'result' : 'ready');
  const [rotation, setRotation] = useState(0);
  const [winner, setWinner] = useState<WheelMovie | null>(
    request.selectedMovie || null,
  );
  const [posterFailed, setPosterFailed] = useState(false);
  const [rerollReason, setRerollReason] = useState('');
  const [rerollError, setRerollError] = useState('');
  const [rerollReturn, setRerollReturn] = useState<{
    movie: WheelMovie;
    sectors: WheelMovie[];
    excludedMovieIds: string[];
  } | null>(null);
  const [pendingRerollAudit, setPendingRerollAudit] = useState<{
    movie: WheelMovie;
    reason: string;
  } | null>(null);
  const [customTitle, setCustomTitle] = useState(initialCustomMovie?.title || '');
  const [customLink, setCustomLink] = useState(initialCustomMovie?.sourceUrl || '');
  const [customType, setCustomType] = useState<CustomTitleType>(
    initialCustomMovie?.contentType || (request.contentType === 'series' ? 'series' : 'movie'),
  );
  const [customTitle2, setCustomTitle2] = useState(initialCustomMovie2?.title || '');
  const [customLink2, setCustomLink2] = useState(initialCustomMovie2?.sourceUrl || '');
  const [customType2, setCustomType2] = useState<CustomTitleType>(
    initialCustomMovie2?.contentType || (request.contentType === 'series' ? 'series' : 'movie'),
  );
  const wheelRef = useRef<HTMLDivElement>(null);
  const rotationRef = useRef(0);
  const timersRef = useRef<number[]>([]);

  const changePhase = (nextPhase: Phase) => {
    phaseRef.current = nextPhase;
    setPhase(nextPhase);
  };

  useEffect(() => () => {
    timersRef.current.forEach((timer) => window.clearTimeout(timer));
  }, []);

  useEffect(() => {
    if (!winner || !winner.imdbId.startsWith('tt')) return;
    const controller = new AbortController();

    const metaType = winner.contentType === 'series' ? 'series' : 'movie';
    fetchWheelMovieMeta(winner.imdbId, metaType, controller.signal)
      .then((meta) => {
        if (!meta) return;
        const rating = Number.parseFloat(String(meta.imdbRating || ''));
        setWinner((current) => current && getWheelMovieId(current) === getWheelMovieId(winner)
          ? {
              ...current,
              title: current.wheelId?.startsWith('catalog:') ? current.title
                : getRussianTitle(current.title, typeof meta.name === 'string' ? meta.name : undefined, typeof meta.originalTitle === 'string' ? meta.originalTitle : undefined),
              originalTitle: typeof meta.originalTitle === 'string' ? meta.originalTitle : current.originalTitle,
              year: current.wheelId?.startsWith('catalog:') && current.year !== null
                ? current.year : Number.parseInt(String(meta.year || ''), 10) || current.year,
              imdbRating: Number.isFinite(rating) ? rating : current.imdbRating,
              duration: current.adminEditedDuration ? current.duration : formatMovieDuration(meta.runtime) || current.duration,
              posterUrl: typeof meta.poster === 'string' ? meta.poster : current.posterUrl,
            }
          : current);
      })
      .catch(() => undefined);

    return () => controller.abort();
  }, [winner?.imdbId, winner?.wheelId]);

  const saveCustomSector = (
    title: string,
    type: CustomTitleType,
    sourceUrl: string,
    slot = 0,
  ) => {
    const baseSectors = sectors.filter((movie) => !movie.isCustom || (movie.customSlot || 0) !== slot);
    const customMovie = { ...createManualMovie(title, type, sourceUrl), customSlot: slot };
    const hasCustomValue = Boolean(title.trim() || parseTitleLink(sourceUrl));
    const nextSectors = hasCustomValue
      ? [...baseSectors, customMovie]
      : baseSectors;

    setSectors(nextSectors);
    if (phaseRef.current === 'ready') {
      onSelectionChange(null, nextSectors, excludedMovieIds);
    }
  };

  const changeCustomTitle = (title: string) => {
    setCustomTitle(title);
    if (allowedCustomCount) saveCustomSector(title, customType, customLink, 0);
  };

  const changeCustomLink = (link: string) => {
    setCustomLink(link);
    if (allowedCustomCount) saveCustomSector(customTitle, customType, link, 0);
  };

  const changeCustomType = (type: CustomTitleType) => {
    setCustomType(type);
    if (allowedCustomCount && (customTitle.trim() || parseTitleLink(customLink))) {
      saveCustomSector(customTitle, type, customLink, 0);
    }
  };

  const changeCustomTitle2 = (title: string) => {
    setCustomTitle2(title);
    saveCustomSector(title, customType2, customLink2, 1);
  };

  const changeCustomLink2 = (link: string) => {
    setCustomLink2(link);
    saveCustomSector(customTitle2, customType2, link, 1);
  };

  const changeCustomType2 = (type: CustomTitleType) => {
    setCustomType2(type);
    if (customTitle2.trim() || parseTitleLink(customLink2)) saveCustomSector(customTitle2, type, customLink2, 1);
  };

  const spin = async () => {
    if (
      phase !== 'ready' || busy ||
      sectors.length === 0 ||
      !personalTitlesReady || excludedPersonalTitle
    ) return;
    if (pendingRerollAudit) {
      onReroll(pendingRerollAudit.movie, pendingRerollAudit.reason);
      setPendingRerollAudit(null);
    }
    setRerollReturn(null);
    const serverResult = onSpinRequest ? await onSpinRequest(
      allowedCustomCount ? [...personalSectors].sort((a, b) => (a.customSlot ?? 0) - (b.customSlot ?? 0)) : [],
    ) : undefined;
    if (onSpinRequest && !serverResult) return;
    const spinSectors = serverResult?.sectors || sectors;
    const totalWeight = spinSectors.reduce((sum, movie) => sum + (movie.wheelWeight || 1), 0);
    let ticket = Math.random() * totalWeight;
    const winnerIndex = serverResult
      ? spinSectors.findIndex((movie) => getWheelMovieId(movie) === getWheelMovieId(serverResult.movie))
      : spinSectors.findIndex((movie) => {
          ticket -= movie.wheelWeight || 1;
          return ticket < 0;
        });
    if (winnerIndex < 0) return;
    const selectedMovie = spinSectors[winnerIndex];
    if (serverResult) setSectors(spinSectors);
    onSelectionChange(selectedMovie, spinSectors, excludedMovieIds);
    const anglePerWeight = 360 / totalWeight;
    const sectorStart = spinSectors.slice(0, winnerIndex).reduce((sum, movie) => sum + (movie.wheelWeight || 1), 0);
    const sectorCenter = (sectorStart + (selectedMovie.wheelWeight || 1) / 2) * anglePerWeight;
    const nextRotation = getRotationTarget(rotationRef.current, sectorCenter);

    setWinner(selectedMovie);
    setPosterFailed(false);
    changePhase('spinning');
    wheelRef.current?.getBoundingClientRect();
    window.requestAnimationFrame(() => {
      rotationRef.current = nextRotation;
      setRotation(nextRotation);
    });

    timersRef.current.push(window.setTimeout(() => {
      timersRef.current.push(window.setTimeout(() => changePhase('result'), 3000));
    }, 10000));
  };

  const submitReroll = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!winner || !rerollReason.trim() || busy) return;
    if (onRerollRequest) {
      onRerollRequest(winner, rerollReason.trim());
      return;
    }

    const winnerIndex = sectors.findIndex((movie) => getWheelMovieId(movie) === getWheelMovieId(winner));
    const nextExcludedMovieIds = [...new Set([...excludedMovieIds, winner.imdbId || getWheelMovieId(winner)])];
    const catalogue = getCatalogPool(request.theme, request.contentType, request.selectedLetter);
    const availableMovies = (catalogue ?? getRoulettePool(request.contentType)).filter((movie) =>
      !nextExcludedMovieIds.includes(movie.imdbId || getWheelMovieId(movie)) &&
      !sectors.some((sector) => getWheelMovieId(sector) === getWheelMovieId(movie)),
    );

    if (winnerIndex < 0 || (!request.luckWheel && availableMovies.length === 0)) {
      setRerollError('Нет доступных тайтлов для замены в текущем пуле.');
      return;
    }

    const nextSectors = [...sectors];
    if (request.luckWheel && (winner.isCustom || !availableMovies.length)) {
      nextSectors.splice(winnerIndex, 1);
      if (winner.isCustom && winner.customSlot === 1) {
        setCustomTitle2('');
        setCustomLink2('');
      } else if (winner.isCustom) {
        setCustomTitle('');
        setCustomLink('');
      }
    } else {
      nextSectors[winnerIndex] = availableMovies[Math.floor(Math.random() * availableMovies.length)];
    }
    onSelectionChange(null, nextSectors, nextExcludedMovieIds);
    setRerollReturn({ movie: winner, sectors, excludedMovieIds });
    setSectors(nextSectors);
    setExcludedMovieIds(nextExcludedMovieIds);
    setPendingRerollAudit({ movie: winner, reason: rerollReason.trim() });
    setRerollReason('');
    setRerollError('');
    setWinner(null);
    changePhase('ready');
  };

  const restoreRerolledMovie = () => {
    if (!rerollReturn) return;
    setSectors(rerollReturn.sectors);
    setExcludedMovieIds(rerollReturn.excludedMovieIds);
    setWinner(rerollReturn.movie);
    onSelectionChange(rerollReturn.movie, rerollReturn.sectors, rerollReturn.excludedMovieIds);
    setPendingRerollAudit(null);
    setPosterFailed(false);
    setRerollReturn(null);
    changePhase('result');
  };

  const wheelWeight = visibleSectors.reduce((sum, movie) => sum + (movie.wheelWeight ?? 1), 0);
  const anglePerWeight = wheelWeight ? 360 / wheelWeight : 0;
  const wheel = (
    <div className={`film-wheel ${phase === 'spinning' ? 'is-spinning' : ''}`}>
      {visibleSectors.length > 0 ? (
        <div
          ref={wheelRef}
          className="film-wheel__disc"
          style={{
            '--sector-angle': `${anglePerWeight}deg`,
            transform: `rotate(${rotation}deg)`,
            background: `conic-gradient(${visibleSectors.reduce<Array<string>>((stops, movie, index) => {
              const start = visibleSectors.slice(0, index).reduce((sum, item) => sum + (item.wheelWeight ?? 1), 0) * anglePerWeight;
              const end = start + (movie.wheelWeight ?? 1) * anglePerWeight;
              const color = sectorColors[index % sectorColors.length];
              if (index === 0) stops.push('#e8c974 0deg 0.4deg');
              stops.push(`${color} ${start + 0.4}deg ${Math.max(start + 0.4, end - 0.4)}deg`);
              stops.push(`#e8c974 ${Math.max(start + 0.4, end - 0.4)}deg ${end}deg`);
              return stops;
            }, []).join(', ')})`,
            transitionDuration: phase === 'spinning' ? '10s' : '0s',
          } as CSSProperties}
        >
          {visibleSectors.map((movie, index) => {
            const startWeight = visibleSectors.slice(0, index).reduce((sum, item) => sum + (item.wheelWeight ?? 1), 0);
            const sectorCenter = (startWeight + (movie.wheelWeight ?? 1) / 2) * anglePerWeight;
            return (
              <span
                key={`${getWheelMovieId(movie)}-${index}`}
                className="film-wheel__label"
                style={wheelLabelStyle(sectorCenter, (movie.wheelWeight ?? 1) * anglePerWeight)}
                title={`${movie.title}${movie.year ? ` (${movie.year})` : ''}`}
              >
                <span className="film-wheel__label-text">{movie.wheelWeight && movie.wheelWeight > 1 ? `×${movie.wheelWeight} · ${movie.title}` : movie.title}</span>
              </span>
            );
          })}
          <div className="film-wheel__hub"><Film size={30} /></div>
        </div>
      ) : (
        <p className="film-wheel__empty">
          {request.selectedLetter
            ? `Во временном списке пока нет тайтлов на букву «${request.selectedLetter}».`
            : 'Для этого хода не осталось доступных тайтлов.'}
        </p>
      )}
      <div className="film-wheel__pointer" aria-label="Указатель выигрышного сектора" />
    </div>
  );

  const spinButton = (
    <button
      className="film-wheel__spin-button gold-primary-action"
      type="button"
      onClick={spin}
      disabled={
        phase !== 'ready' || busy ||
        sectors.length === 0 ||
        !personalTitlesReady || excludedPersonalTitle
      }
    >
      {phase === 'spinning' ? 'Крутим колесо…' : 'Халява приди'}
    </button>
  );

  const luckWheelEntry = (allowedCustomCount > 0 || (request.luckWheel && phase === 'spinning')) && (
    <aside className="luck-wheel-entry">
      <h2>Твой вариант{requiredCustomCount ? ' (обязательно)' : ' (необязательно)'}</h2>
      {request.contentType === 'mixed' && (
        <fieldset
          className="luck-wheel-entry__type"
          disabled={phase !== 'ready'}
        >
          <legend>Что добавить в колесо?</legend>
          <label>
            <input
              type="radio"
              name="luck-wheel-content-type"
              checked={customType === 'movie'}
              onChange={() => changeCustomType('movie')}
            />
            Фильм
          </label>
          <label>
            <input
              type="radio"
              name="luck-wheel-content-type"
              checked={customType === 'series'}
              onChange={() => changeCustomType('series')}
            />
            Сериал
          </label>
        </fieldset>
      )}
      <label className="luck-wheel-entry__label" htmlFor="luck-wheel-title">
        Название тайтла
      </label>
      <input
        id="luck-wheel-title"
        className="luck-wheel-entry__input"
        type="text"
        autoComplete="off"
        disabled={phase !== 'ready'}
        value={customTitle}
        onChange={(event) => changeCustomTitle(event.target.value)}
        placeholder="Введи название вручную"
      />
      <label className="luck-wheel-entry__label" htmlFor="luck-wheel-link">
        Ссылка на IMDb или Кинопоиск <span>(необязательно)</span>
      </label>
      <input
        id="luck-wheel-link"
        className="luck-wheel-entry__input"
        type="url"
        autoComplete="url"
        disabled={phase !== 'ready'}
        value={customLink}
        onChange={(event) => changeCustomLink(event.target.value)}
        placeholder="https://…"
      />
      {allowedCustomCount > 1 && <>
        <h2>Твой второй вариант{onSpinRequest ? ' (необязательно)' : ''}</h2>
        {request.contentType === 'mixed' && (
          <fieldset
            className="luck-wheel-entry__type"
            disabled={phase !== 'ready'}
          >
            <legend>Что добавить в колесо?</legend>
            <label>
              <input
                type="radio"
                name="luck-wheel-content-type-2"
                checked={customType2 === 'movie'}
                onChange={() => changeCustomType2('movie')}
              />
              Фильм
            </label>
            <label>
              <input
                type="radio"
                name="luck-wheel-content-type-2"
                checked={customType2 === 'series'}
                onChange={() => changeCustomType2('series')}
              />
              Сериал
            </label>
          </fieldset>
        )}
        <label className="luck-wheel-entry__label" htmlFor="luck-wheel-title-2">
          Название тайтла
        </label>
        <input
          id="luck-wheel-title-2"
          className="luck-wheel-entry__input"
          type="text"
          autoComplete="off"
          disabled={phase !== 'ready'}
          value={customTitle2}
          onChange={(event) => changeCustomTitle2(event.target.value)}
          placeholder="Введи название вручную"
        />
        <label className="luck-wheel-entry__label" htmlFor="luck-wheel-link-2">
          Ссылка на IMDb или Кинопоиск <span>(необязательно)</span>
        </label>
        <input
          id="luck-wheel-link-2"
          className="luck-wheel-entry__input"
          type="url"
          autoComplete="url"
          disabled={phase !== 'ready'}
          value={customLink2}
          onChange={(event) => changeCustomLink2(event.target.value)}
          placeholder="https://…"
        />
      </>}
      <p className="luck-wheel-entry__hint">
        Если вставить ссылку IMDb, приложение попробует загрузить данные по IMDb ID. Ссылка Кинопоиска сохранится как кликабельная; если название не введено, в сектор попадёт номер страницы.
      </p>
    </aside>
  );

  if (phase === 'reroll' && winner) {
    return (
      <div className="film-roulette-overlay film-roulette-overlay--wheel" role="dialog" aria-modal="true">
        <section className="film-result film-result--reroll">
          <button
            className="film-result__back"
            type="button"
            aria-label="Назад к выпавшему тайтлу"
            onClick={() => {
              setRerollError('');
              setRerollReason('');
              setRerollReturn(null);
              changePhase('result');
            }}
          >
            <ArrowLeft size={20} />
          </button>
          <div className="film-result__topline">
            <p>Рерол тайтла</p>
            <span>{request.theme}</span>
          </div>
          <h1>{winner.title}</h1>
          {(winner.originalTitle !== winner.title || winner.year) && <p className="film-result__year">
            {[winner.originalTitle !== winner.title ? winner.originalTitle : '', winner.year || '']
              .filter(Boolean)
              .join(' · ')}
          </p>}
          <form className="film-reroll-form" onSubmit={submitReroll}>
            <label htmlFor="film-reroll-reason">Почему рерол</label>
            <textarea
              id="film-reroll-reason"
              value={rerollReason}
              onChange={(event) => setRerollReason(event.target.value)}
              placeholder="Укажи причину рерола"
              rows={3}
              maxLength={onRerollRequest ? 500 : undefined}
              required
            />
            <p className="film-reroll-form__hint">
              Тайтла нет на просмотровых сайтах; нет русской озвучки; он нарушает законы РФ;
              не соответствует теме спецклетки; игрок уже смотрел его.
            </p>
            {(rerollError || actionError) && <p className="film-reroll-form__error" role="alert">{rerollError || actionError}</p>}
            <button className="gold-primary-action" type="submit" disabled={busy}>Рерол</button>
          </form>
        </section>
      </div>
    );
  }

  if (phase === 'result' && winner) {
    const type = (winner.contentType ?? request.contentType) === 'series' ? 'series' : 'movie';
    const effectTitles = [...viewingEffectTitles(type, request.player.activeBonuses), ...viewingEffects];
    const plannedMinutes = request.isFinalZone || effectTitles.includes('Серийный маньяк')
      ? 240 : seriesMinutes ?? request.seriesMinutes ?? (request.seriesDiceCount === 2 ? 240 : 120);
    return (
      <div className="film-roulette-overlay film-roulette-overlay--wheel" role="dialog" aria-modal="true">
        <section className="film-result">
          <div className="film-result__topline">
            <p>{winner.contentType === 'series' ? 'Сериал выбран' : 'Фильм выбран'}</p>
            <span>{request.theme}</span>
          </div>
          <h1>{winner.title}</h1>
          {(winner.originalTitle !== winner.title || winner.year) && (
            <p className="film-result__year">
              {[winner.originalTitle !== winner.title ? winner.originalTitle : '', winner.year || '']
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
          <p className="film-result__duration">
            Продолжительность: {(!winner.adminEditedDuration && winner.durationLabel) || winner.duration || '—'}
          </p>

          {(winner.posterUrl || winner.imdbId.startsWith('tt') || kinopoisk || winner.imdbRating !== null) && (
            <div className="film-result__details">
              {(winner.posterUrl || winner.imdbId.startsWith('tt')) && <div className="film-result__poster">
                {!posterFailed ? (
                  <img
                    src={getMoviePosterUrl(winner)}
                    alt={`Постер тайтла «${winner.title}»`}
                    onError={() => setPosterFailed(true)}
                  />
                ) : (
                  <div className="film-result__poster-fallback">
                    <Film size={46} />
                    <span>{winner.title}</span>
                  </div>
                )}
              </div>}
              <div className="film-result__ratings">
                {winner.imdbId.startsWith('tt') && <a
                  className="film-rating"
                  href={`https://www.imdb.com/title/${winner.imdbId}/`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Открыть ${winner.title} на IMDb`}
                >
                  <span className="film-rating__logo film-rating__logo--imdb">IMDb</span>
                  <strong>{winner.imdbRating?.toFixed(1) ?? '—'}</strong>
                </a>}
                {!winner.imdbId && winner.imdbRating !== null && <span className="film-rating">
                  <span className="film-rating__logo film-rating__logo--imdb">IMDb</span>
                  <strong>{winner.imdbRating.toFixed(1)}</strong>
                </span>}
                <a
                  className="film-rating"
                  href={kinopoisk?.url ?? `https://www.kinopoisk.ru/index.php?kp_query=${encodeURIComponent(winner.title)}`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Найти ${winner.title} на Кинопоиске`}
                >
                  <span className="film-rating__logo film-rating__logo--kinopoisk">К</span>
                  <strong>{(kinopoisk?.rating ?? winner.kinopoiskRating)?.toFixed(1) ?? '—'}</strong>
                </a>
              </div>
            </div>
          )}
          {winner.sourceUrl && (
            <a
              className="luck-wheel-entry__external-link"
              href={winner.sourceUrl}
              target="_blank"
              rel="noreferrer"
            >
              Открыть на {winner.sourceUrl.includes('kinopoisk.ru') ? 'Кинопоиске' : 'IMDb'}
            </a>
          )}

          <EffectBadges titles={effectTitles.filter((title) => title !== seriesDiscountTitle)} />
          {type === 'series' && <SeriesWatchDuration minutes={plannedMinutes} shared={sharedSeries} effects={effectTitles} />}
          <button
            className="film-result__start gold-primary-action"
            type="button"
            onClick={() => onStartWatching(winner)}
            disabled={busy}
          >
            Что ж, посмотрим
          </button>
          <div className="film-result__decision-actions">
            {!request.isPenalty && allowSkip && <button
              className="film-result__secondary-action"
              type="button"
              onClick={() => onSkip(winner, excludedMovieIds)}
              disabled={busy}
            >
              Не хочу
            </button>}
            {allowReroll && <button
              className="film-result__secondary-action"
              type="button"
              onClick={() => changePhase('reroll')}
            >
              Рерол
            </button>}
          </div>
          {actionError && <p role="alert">{actionError}</p>}
        </section>
      </div>
    );
  }

  const hasBoostNote = sectors.some((movie) => (movie.wheelWeight || 1) > 1);
  const hasExtraChoiceBadge = Boolean(request.extraCustomCount && onSpinRequest);
  const rouletteClassName = [
    'film-roulette',
    request.luckWheel && 'film-roulette--luck',
    (hasBoostNote || hasExtraChoiceBadge) && 'film-roulette--with-effects',
  ].filter(Boolean).join(' ');

  return (
    <div
      className={`film-roulette-overlay film-roulette-overlay--wheel ${request.luckWheel ? 'film-roulette-overlay--luck' : ''}`}
      role="dialog"
      aria-modal="true"
    >
      <section className={rouletteClassName}>
        <div className="film-roulette__heading">
          <div className="film-roulette__heading-copy">
            <p>{request.player.name} · клетка {request.cellLabel}</p>
            <h1>{request.theme}</h1>
          </div>
        </div>

        {hasBoostNote && (
          <p className="film-wheel__boost-note">
            «Из грязи в князи»: тайтл с худшим рейтингом получает шанс ×5
          </p>
        )}
        {hasExtraChoiceBadge && (
          <EffectBadges titles={['Вершитель судеб']} />
        )}

        {luckWheelEntry ? (
          <div className="luck-wheel-layout">
            <div className="luck-wheel-layout__wheel">
              {wheel}
              {spinButton}
            </div>
            {luckWheelEntry}
          </div>
        ) : <>
          {wheel}
          {spinButton}
        </>}
        {actionError && <p className="film-review__error" role="alert">{actionError}</p>}
        {phase === 'ready' && excludedPersonalTitle && (
          <p className="film-review__error" role="alert">Этот вариант уже исключён. Введи другой тайтл.</p>
        )}
        {(rerollReturn || onUndoReroll) && phase === 'ready' && (
          <button
            className="film-roulette__back"
            type="button"
            aria-label="Вернуться к предыдущему тайтлу"
            onClick={onUndoReroll || restoreRerolledMovie}
            disabled={busy}
          >
            <ArrowLeft size={20} />
          </button>
        )}
        {phase === 'ready' && (
          <button
            className="film-roulette__close"
            type="button"
            aria-label="Закрыть"
            onClick={() => {
              if (pendingRerollAudit) {
                onReroll(pendingRerollAudit.movie, pendingRerollAudit.reason);
              }
              onClose(sectors, excludedMovieIds);
            }}
          >
            <X size={18} />
          </button>
        )}
      </section>
    </div>
  );
}
