import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from 'react';
import { ArrowLeft, Film, X } from 'lucide-react';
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

type FilmRouletteProps = {
  request: FilmRouletteRequest;
  onStartWatching: (movie: WheelMovie) => void;
  onSkip: (movie: WheelMovie, excludedMovieIds: string[]) => void;
  allowSkip?: boolean;
  allowStartWatching?: boolean;
  onReroll: (movie: WheelMovie, reason: string) => void;
  onSelectionChange: (
    movie: WheelMovie | null,
    sectors: WheelMovie[],
    excludedMovieIds: string[],
  ) => void;
  onClose: (sectors: WheelMovie[], excludedMovieIds: string[]) => void;
};

type Phase = 'ready' | 'spinning' | 'result' | 'reroll';
type CustomTitleType = 'movie' | 'series';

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
) {
  const excluded = new Set(excludedMovieIds);
  const shuffled = getRoulettePool(contentType).filter((movie) =>
    !excluded.has(movie.imdbId) &&
    (!requestLetter || movie.title.trim().toLocaleLowerCase('ru-RU').startsWith(requestLetter.toLocaleLowerCase('ru-RU'))),
  );
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled.slice(0, 20);
}

function getWheelMovieId(movie: WheelMovie) {
  return movie.wheelId || movie.imdbId;
}

function parseTitleLink(value: string) {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;

    if (url.hostname === 'imdb.com' || url.hostname.endsWith('.imdb.com')) {
      const imdbId = url.pathname.match(/\/title\/(tt\d+)/i)?.[1]?.toLowerCase();
      if (!imdbId) return null;
      return {
        url: `https://www.imdb.com/title/${imdbId}/`,
        imdbId,
        wheelId: undefined,
        fallbackTitle: `IMDb ${imdbId}`,
      };
    }

    if (url.hostname === 'kinopoisk.ru' || url.hostname.endsWith('.kinopoisk.ru')) {
      const match = url.pathname.match(/\/(film|series)\/(\d+)/i);
      if (!match) return null;
      const [, titleKind, kinopoiskId] = match;
      return {
        url: `https://www.kinopoisk.ru/${titleKind.toLowerCase()}/${kinopoiskId}/`,
        imdbId: '',
        wheelId: `kinopoisk-${kinopoiskId}`,
        fallbackTitle: `Кинопоиск №${kinopoiskId}`,
      };
    }
  } catch {
    return null;
  }

  return null;
}

function createManualMovie(title: string, type: CustomTitleType, sourceUrl: string): WheelMovie {
  const normalizedTitle = title.trim();
  const parsedLink = parseTitleLink(sourceUrl);
  return {
    imdbId: parsedLink?.imdbId || '',
    wheelId: parsedLink?.wheelId || parsedLink?.imdbId || `manual-${type}-${normalizedTitle.toLocaleLowerCase()}`,
    title: normalizedTitle || parsedLink?.fallbackTitle || '',
    originalTitle: normalizedTitle || parsedLink?.fallbackTitle || '',
    year: null,
    imdbRating: null,
    kinopoiskRating: null,
    contentType: type,
    isCustom: true,
    sourceUrl: parsedLink?.url,
  };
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
  allowStartWatching = true,
  onReroll,
  onSelectionChange,
  onClose,
}: FilmRouletteProps) {
  const initialCustomMovie = request.sectors?.find((movie) => movie.isCustom);
  const initialCustomMovie2 = request.sectors?.find((movie) => movie.isCustom && movie.customSlot === 1);
  const requiredCustomCount = request.luckWheel
    ? Math.max(1, request.extraCustomCount || 0)
    : request.extraCustomCount || 0;
  const randomSectorCount = request.luckWheel ? 20 - requiredCustomCount : 20;
  const [sectors, setSectors] = useState(
    () => request.sectors?.map((movie) => movie.isCustom && movie.customSlot === undefined
      ? { ...movie, customSlot: 0 }
      : movie) || chooseWheelMovies(
      request.excludedMovieIds || [],
      request.contentType,
      request.selectedLetter,
    )
      .slice(0, randomSectorCount),
  );
  const [excludedMovieIds, setExcludedMovieIds] = useState(
    () => request.excludedMovieIds || [],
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
              title: getRussianTitle(current.title, typeof meta.name === 'string' ? meta.name : undefined, typeof meta.originalTitle === 'string' ? meta.originalTitle : undefined),
              originalTitle: typeof meta.originalTitle === 'string' ? meta.originalTitle : current.originalTitle,
              year: Number.parseInt(String(meta.year || ''), 10) || current.year,
              imdbRating: Number.isFinite(rating) ? rating : null,
              duration: formatMovieDuration(meta.runtime) || current.duration,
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
    if (requiredCustomCount) saveCustomSector(title, customType, customLink, 0);
  };

  const changeCustomLink = (link: string) => {
    setCustomLink(link);
    if (requiredCustomCount) saveCustomSector(customTitle, customType, link, 0);
  };

  const changeCustomType = (type: CustomTitleType) => {
    setCustomType(type);
    if (requiredCustomCount && (customTitle.trim() || parseTitleLink(customLink))) {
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

  const spin = () => {
    if (
      phase !== 'ready' ||
      sectors.length === 0 ||
      sectors.filter((movie) => movie.isCustom).length < requiredCustomCount ||
      (request.luckWheel && !request.luckWheelStarted && sectors.filter((movie) => movie.isCustom).length < requiredCustomCount)
    ) return;
    if (pendingRerollAudit) {
      onReroll(pendingRerollAudit.movie, pendingRerollAudit.reason);
      setPendingRerollAudit(null);
    }
    setRerollReturn(null);
    const totalWeight = sectors.reduce((sum, movie) => sum + (movie.wheelWeight || 1), 0);
    let ticket = Math.random() * totalWeight;
    const winnerIndex = sectors.findIndex((movie) => {
      ticket -= movie.wheelWeight || 1;
      return ticket < 0;
    });
    const selectedMovie = sectors[winnerIndex];
    onSelectionChange(selectedMovie, sectors, excludedMovieIds);
    const anglePerWeight = 360 / totalWeight;
    const sectorStart = sectors.slice(0, winnerIndex).reduce((sum, movie) => sum + (movie.wheelWeight || 1), 0);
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
    if (!winner || !rerollReason.trim()) return;

    const winnerIndex = sectors.findIndex((movie) => getWheelMovieId(movie) === getWheelMovieId(winner));
    const nextExcludedMovieIds = winner.imdbId
      ? [...new Set([...excludedMovieIds, winner.imdbId])]
      : excludedMovieIds;
    const availableMovies = getRoulettePool(request.contentType).filter((movie) =>
      !nextExcludedMovieIds.includes(movie.imdbId) &&
      !sectors.some((sector) => getWheelMovieId(sector) === getWheelMovieId(movie)),
    );

    if (winnerIndex < 0 || availableMovies.length === 0) {
      setRerollError('Нет доступных тайтлов для замены в текущем пуле.');
      return;
    }

    const replacement = availableMovies[Math.floor(Math.random() * availableMovies.length)];
    const nextSectors = [...sectors];
    nextSectors[winnerIndex] = replacement;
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
    setPendingRerollAudit(null);
    setPosterFailed(false);
    setRerollReturn(null);
    changePhase('result');
  };

  const wheel = (
    <div className={`film-wheel ${phase === 'spinning' ? 'is-spinning' : ''}`}>
      {sectors.length > 0 ? (
        <div
          ref={wheelRef}
          className="film-wheel__disc"
          style={{
            '--sector-angle': `${360 / sectors.reduce((sum, movie) => sum + (movie.wheelWeight || 1), 0)}deg`,
            transform: `rotate(${rotation}deg)`,
            background: `conic-gradient(${sectors.reduce<Array<string>>((stops, movie, index) => {
              const start = sectors.slice(0, index).reduce((sum, item) => sum + (item.wheelWeight || 1), 0) * (360 / sectors.reduce((sum, item) => sum + (item.wheelWeight || 1), 0));
              const end = start + (movie.wheelWeight || 1) * (360 / sectors.reduce((sum, item) => sum + (item.wheelWeight || 1), 0));
              const color = sectorColors[index % sectorColors.length];
              if (index === 0) stops.push('#e8c974 0deg 0.4deg');
              stops.push(`${color} ${start + 0.4}deg ${Math.max(start + 0.4, end - 0.4)}deg`);
              stops.push(`#e8c974 ${Math.max(start + 0.4, end - 0.4)}deg ${end}deg`);
              return stops;
            }, []).join(', ')})`,
            transitionDuration: phase === 'spinning' ? '10s' : '0s',
          } as CSSProperties}
        >
          {sectors.map((movie, index) => {
            const totalWeight = sectors.reduce((sum, item) => sum + (item.wheelWeight || 1), 0);
            const startWeight = sectors.slice(0, index).reduce((sum, item) => sum + (item.wheelWeight || 1), 0);
            const sectorCenter = (startWeight + (movie.wheelWeight || 1) / 2) * (360 / totalWeight);
            return (
              <span
                key={`${getWheelMovieId(movie)}-${index}`}
                className="film-wheel__label"
                style={{
                  transform: `rotate(${sectorCenter}deg) translateY(calc(var(--wheel-size) * -0.34)) rotate(90deg)`,
                }}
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
        phase !== 'ready' ||
        sectors.length === 0 ||
        sectors.filter((movie) => movie.isCustom).length < requiredCustomCount ||
        (request.luckWheel && !request.luckWheelStarted && sectors.filter((movie) => movie.isCustom).length < requiredCustomCount)
      }
    >
      {phase === 'spinning' ? 'Крутим колесо…' : 'Халява приди'}
    </button>
  );

  const luckWheelEntry = requiredCustomCount > 0 && (
    <aside className="luck-wheel-entry">
      <h2>Твой вариант (обязательно)</h2>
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
      {requiredCustomCount > 1 && <>
        <h2>Твой второй вариант</h2>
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
              required
            />
            <p className="film-reroll-form__hint">
              Тайтла нет на просмотровых сайтах; нет русской озвучки; он нарушает законы РФ;
              не соответствует теме спецклетки; игрок уже смотрел его.
            </p>
            {rerollError && <p className="film-reroll-form__error" role="alert">{rerollError}</p>}
            <button className="gold-primary-action" type="submit">Рерол</button>
          </form>
        </section>
      </div>
    );
  }

  if (phase === 'result' && winner) {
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
            Продолжительность: {winner.duration || '—'}
          </p>

          {(winner.posterUrl || winner.imdbId.startsWith('tt')) && (
            <div className="film-result__details">
              <div className="film-result__poster">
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
              </div>
              {winner.imdbId.startsWith('tt') && <div className="film-result__ratings">
                <a
                  className="film-rating"
                  href={`https://www.imdb.com/title/${winner.imdbId}/`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Открыть ${winner.title} на IMDb`}
                >
                  <span className="film-rating__logo film-rating__logo--imdb">IMDb</span>
                  <strong>{winner.imdbRating?.toFixed(1) ?? '—'}</strong>
                </a>
                <a
                  className="film-rating"
                  href={`https://www.kinopoisk.ru/index.php?kp_query=${encodeURIComponent(winner.title)}`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Найти ${winner.title} на Кинопоиске`}
                >
                  <span className="film-rating__logo film-rating__logo--kinopoisk">К</span>
                  <strong>{winner.kinopoiskRating?.toFixed(1) ?? '—'}</strong>
                </a>
              </div>}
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

          <button
            className="film-result__start gold-primary-action"
            type="button"
            onClick={() => onStartWatching(winner)}
            disabled={!allowStartWatching}
          >
            {allowStartWatching ? 'Что ж, посмотрим' : 'Можно начать после 18:00 GMT+5'}
          </button>
          <div className="film-result__decision-actions">
            {!request.isPenalty && allowSkip && <button
              className="film-result__secondary-action"
              type="button"
              onClick={() => onSkip(winner, excludedMovieIds)}
            >
              Не хочу
            </button>}
            <button
              className="film-result__secondary-action"
              type="button"
              onClick={() => changePhase('reroll')}
            >
              Рерол
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div
      className={`film-roulette-overlay film-roulette-overlay--wheel ${request.luckWheel ? 'film-roulette-overlay--luck' : ''}`}
      role="dialog"
      aria-modal="true"
    >
      <section className={`film-roulette ${request.luckWheel ? 'film-roulette--luck' : ''}`}>
        <div className="film-roulette__heading">
          <div className="film-roulette__heading-copy">
            <p>{request.player.name} · клетка {request.cellLabel}</p>
            <h1>{request.theme}</h1>
          </div>
        </div>

        {sectors.some((movie) => (movie.wheelWeight || 1) > 1) && (
          <p className="film-wheel__boost-note">
            «Из грязи в князи»: тайтл с худшим рейтингом получает шанс ×5
          </p>
        )}

        {request.luckWheel || request.extraCustomCount ? (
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
        {rerollReturn && phase === 'ready' && (
          <button
            className="film-roulette__back"
            type="button"
            aria-label="Вернуться к предыдущему тайтлу"
            onClick={restoreRerolledMovie}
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
