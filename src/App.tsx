import { useCallback, useEffect, useRef, useState } from 'react';
import './style.css';
import {
  RotateCcw,
  Shield,
} from 'lucide-react';
import {
  initialCells,
  initialPlayers,
  branchConfigs,
  boardCells,
  routeCells,
  penaltyConfigs,
  getRouteCellLabel,
  seedMovies,
  type Cell,
  type Movie,
  type Player,
  type PlayerBonus,
  type WatchedMovie,
} from './game/model';
import { AdminPanel } from './components/AdminPanel';
import { BranchChoiceModal } from './components/BranchChoiceModal';
import { CellContentChoiceModal } from './components/CellContentChoiceModal';
import { YoutubeReviewModal } from './components/YoutubeReviewModal';
import { WatchTitleIntro } from './components/WatchTitleIntro';
import { viewingEffectTitles } from './components/EffectBadges';
import { SpecialThemePromptModal } from './components/SpecialThemePromptModal';
import { DiceTray } from './components/DiceTray';
import { GameBoard } from './components/GameBoard';
import { GameHeader } from './components/GameHeader';
import { GameActionButton } from './components/GameActionButton';
import { GameInfoModal } from './components/GameInfoModal';
import { PlayerPage } from './components/PlayerPage';
import { FilmRoulette } from './components/FilmRoulette';
import { FilmReviewModal } from './components/FilmReviewModal';
import { BonusRoulette } from './components/BonusRoulette';
import { SharedWatchInviteModal } from './components/SharedWatchInviteModal';
import type { FilmRouletteRequest } from './game/filmRoulette';
import { usesFinalZoneRules } from './game/filmRoulette';
import { fetchWheelMovieMeta, formatMovieDuration, getCatalogueDisplayNames, getRussianTitle, wheelMovies, wheelSeries, type WheelMovie } from './game/wheelMovies';
import { isOnlineChallenge } from './game/bonusChallenges';
import { getCatalogPool } from './game/titleCatalog';
import { canStealBonus, gameBonuses, getTriggeredDisorientation, togetherTrapId, type BonusRouletteRequest, type GameBonus } from './game/bonuses';
import { EffectResultModal } from './components/EffectResultModal';
import { BonusChallengeModal } from './components/BonusChallengeModal';
import { BonusTargetModal } from './components/BonusTargetModal';
import { TrapPlacementPanel } from './components/TrapPlacementPanel';
import { conflictsWithBoardTrap, getGmtPlus5DayKey, getGmtPlus5HoldOnWindow, initialGameEffectState, themeTrapPresets } from './game/effectState';
import type { BoardTrap } from './game/effectState';
import { cellRules } from './game/cellRules';
import { getSpecialThemeFlow } from './game/specialThemes';
import { appendGameHistory, type GameHistoryEntry } from './game/history';
import { usePlayerMovement } from './game/usePlayerMovement';
import { useAdminActions } from './hooks/useAdminActions';
import { useDiceRoll } from './hooks/useDiceRoll';
import { useGameNavigation, playerSlug } from './hooks/useGameNavigation';
import { useLocalStorageState } from './hooks/useLocalStorageState';
import { useMapDrag } from './hooks/useMapDrag';
import { getFirstRankedUnwatchedMovie } from './game/playerProgress';


function getContentType(imdbId: string, explicitType?: 'movie' | 'series') {
  if (wheelSeries.some((series) => series.imdbId === imdbId)) return 'series';
  return explicitType || 'movie';
}

function isWatchedSeries(movie: WatchedMovie) {
  return !movie.skipped && getContentType(
    movie.imdbId,
    movie.contentType === 'youtube' ? undefined : movie.contentType,
  ) === 'series';
}

function uniqueWatchedSeries(movies: WatchedMovie[]) {
  const seen = new Set<string>();
  return movies.filter((movie) => {
    const identities = [
      movie.imdbId ? `id:${movie.imdbId}` : '',
      `title:${movie.title.trim().toLocaleLowerCase().replace(/\s+/g, ' ')}-${movie.year}`,
    ].filter(Boolean);
    if (identities.some((identity) => seen.has(identity))) return false;
    identities.forEach((identity) => seen.add(identity));
    return true;
  });
}

type SharedWatchSession = {
  cellKey: string;
  hostPlayerId: number;
  participantIds: number[];
  reviewOrder: number[];
  reviewedPlayerIds: number[];
  declinedPlayerIds: number[];
  diceCountByPlayer: Record<number, 1 | 2>;
  seriesDiceCount: 1 | 2;
  seriesMinutes?: 120 | 240;
  movie?: WheelMovie;
  bonusQueue: number[];
  repeatSeriesPlayerIds?: number[];
};

type SharedWatchInvite = {
  request: FilmRouletteRequest;
  hostPlayerIds: number[];
  joinExistingSession: boolean;
};

function getPlayerCellKey(player: Player) {
  return player.routePosition ? `route:${player.routePosition}` : `board:${player.position}`;
}

function getPositionThreeCellsBack(player: Player) {
  let position = { ...player };
  let steps = 0;
  for (; steps < 3 && (position.position > 0 || position.routePosition); steps += 1) {
    if (position.routePosition) {
      const penalty = penaltyConfigs.find((item) => item.route.includes(position.routePosition!));
      if (penalty) {
        const index = penalty.route.indexOf(position.routePosition);
        position = index > 0
          ? { ...position, routePosition: penalty.route[index - 1] }
          : { ...position, position: penalty.entry, routePosition: undefined, penaltyRouteId: undefined };
        continue;
      }
      const branch = branchConfigs.find((item) => item.long.includes(position.routePosition!) || item.short.includes(position.routePosition!));
      if (branch) {
        const route = position.branchKind === 'long' ? branch.long : branch.short;
        const index = route.indexOf(position.routePosition);
        position = index > 0
          ? { ...position, routePosition: route[index - 1] }
          : { ...position, position: branch.entry, routePosition: undefined, branchId: undefined, branchKind: undefined };
        continue;
      }
    }
    position = { ...position, position: Math.max(0, position.position - 1), routePosition: undefined, penaltyRouteId: undefined, branchId: undefined, branchKind: undefined };
  }
  return {
    steps,
    destination: {
      position: position.position,
      branchId: position.branchId,
      branchKind: position.branchKind,
      routePosition: position.routePosition,
      penaltyRouteId: position.penaltyRouteId,
    },
  };
}

const rollBonusValues: Record<string, number> = {
  'quick-step': 1,
  sprint: 2,
  'slow-stroll': -1,
  'slow-mo': -2,
  'kinovid-26': 0,
  'sticky-slime-penalty': -1,
};

function getPlayerRollEffects(player: Player, kinoVid26X: number, diceCount: number, isReverseMove: boolean) {
  const activeBonuses = isReverseMove ? [] : player.activeBonuses || [];
  const isHardPath = player.branchKind === 'short';
  const modifierBonuses = activeBonuses.filter((bonus) => Object.prototype.hasOwnProperty.call(rollBonusValues, bonus.effectId));
  const accountingBonuses = activeBonuses.filter((bonus) => bonus.effectId === 'accounting-mixup');
  const hasAccountingMixup = accountingBonuses.length > 0;
  const rawModifiers = isReverseMove ? [] : [
    { value: player.nextRollModifier || 0, title: 'Совместный просмотр' },
    ...(player.nextRollModifiers || []).map((value, index) => ({
      value,
      title: player.nextRollModifierLabels?.[index],
    })),
    ...modifierBonuses.map((bonus) => ({
      value: bonus.effectId === 'kinovid-26' ? -kinoVid26X : rollBonusValues[bonus.effectId],
      title: bonus.title,
      bonusId: bonus.id,
    })),
  ];
  const appliedModifiers = isHardPath
    ? []
    : rawModifiers.filter(({ value }) => value !== 0).map((entry) => ({
      ...entry,
      value: hasAccountingMixup ? -entry.value : entry.value,
    }));
  const pendingDieBonus = activeBonuses.find((bonus) => bonus.effectId === 'mighty-die' || bonus.effectId === 'weak-cubes');
  const dieBonus = isHardPath ? undefined : pendingDieBonus;
  const sides = Array.from({ length: diceCount }, (_, index) => {
    if (!dieBonus || isHardPath) return 6;
    if (dieBonus.effectId === 'weak-cubes') return 4;
    return index === 0 ? 8 : 6;
  });
  const consumedBonuses = isReverseMove ? [] : [
    ...modifierBonuses,
    ...accountingBonuses,
    ...(pendingDieBonus ? [pendingDieBonus] : []),
  ];
  return {
    modifier: appliedModifiers.reduce((total, { value }) => total + value, 0),
    modifierLabel: [...new Set([
      ...appliedModifiers.map(({ title }) => title),
      ...(!isHardPath && appliedModifiers.length ? accountingBonuses.map(({ title }) => title) : []),
    ])].filter(Boolean).join('», «'),
    sides,
    consumedEffects: [
      ...consumedBonuses.map(({ title }) => title),
      ...(!isReverseMove && player.nextRollBraked ? ['Тормоз'] : []),
      ...(!isReverseMove && player.nextRollModifier ? ['Совместный просмотр'] : []),
      ...(!isReverseMove ? player.nextRollModifierLabels || [] : []),
    ],
    consumedBonuses: [...new Map(consumedBonuses.map((bonus) => [bonus.id, bonus])).values()],
    appliedModifiers,
    hasAccountingMixup,
    isHardPath,
  };
}

export default function App() {
  const [players, setPlayers] = useLocalStorageState<Player[]>(
    'kinogonka_players',
    initialPlayers,
  );
  const [movies, setMovies] = useLocalStorageState<Movie[]>(
    'kinogonka_movies',
    seedMovies,
  );
  const [cells, setCells] = useLocalStorageState<Cell[]>(
    'kinogonka_cells',
    initialCells,
  );
  const { tab, openSection, openPlayer } = useGameNavigation();
  const [active, setActive] = useState(1);
  const [sharedWatch, setSharedWatch] = useLocalStorageState<SharedWatchSession | null>(
    'kinogonka_shared_watch',
    null,
  );
  const [sharedWatchInvite, setSharedWatchInvite] = useState<SharedWatchInvite | null>(null);
  const [queuedCellRequests, setQueuedCellRequests] = useLocalStorageState<FilmRouletteRequest[]>(
    'kinogonka_queued_cell_requests',
    [],
  );
  const [branchChoice, setBranchChoice] = useState<{
    playerId: number;
    branchId: number;
  } | null>(null);

  const {
    isDragging: isMapDragging,
    handleMouseDown: handleMapMouseDown,
    handleMouseMove: handleMapMouseMove,
    handleMouseUp: handleMapMouseUp,
  } = useMapDrag();
  const [admin, setAdmin] = useState(false);
  const [history, setHistory] = useLocalStorageState<GameHistoryEntry[]>(
    'kinogonka_history',
    [],
  );
  const [filmRoulette, setFilmRoulette] = useLocalStorageState<FilmRouletteRequest | null>(
    'kinogonka_film_roulette',
    null,
  );
  const [filmRouletteOpen, setFilmRouletteOpen] = useState(false);
  const [deferredCellRequest, setDeferredCellRequest] = useLocalStorageState<FilmRouletteRequest | null>(
    'kinogonka_deferred_cell_request',
    null,
  );
  const [cellChoiceRequest, setCellChoiceRequest] = useLocalStorageState<FilmRouletteRequest | null>(
    'kinogonka_cell_choice',
    null,
  );
  const [cellChoiceOpen, setCellChoiceOpen] = useState(false);
  const [specialThemePrompt, setSpecialThemePrompt] = useState<FilmRouletteRequest | null>(null);
  const [youtubeRequest, setYoutubeRequest] = useLocalStorageState<FilmRouletteRequest | null>(
    'kinogonka_youtube_request',
    null,
  );
  const [youtubeReviewOpen, setYoutubeReviewOpen] = useState(false);
  const [youtubeIntroOpen, setYoutubeIntroOpen] = useState(false);
  const [skipContext, setSkipContext] = useLocalStorageState<{
    playerId: number;
    movie: WheelMovie;
    excludedMovieIds: string[];
    youtube?: boolean;
  } | null>('kinogonka_skip_context', null);
  const [pendingMovie, setPendingMovie] = useLocalStorageState<{
    playerId: number;
    movie: WheelMovie;
    contentType?: 'movie' | 'series';
    diceCountAfter?: 1 | 2;
    seriesMinutes?: 120 | 240;
    isPenalty?: boolean;
    isFinalZone?: boolean;
    repeatSeries?: boolean;
    seriesForcedLong?: boolean;
    needsWatchIntro?: boolean;
    ownTitle?: boolean;
    excludedMovieIds?: string[];
  } | null>('kinogonka_pending_movie', null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [bonusRoulette, setBonusRoulette] = useLocalStorageState<BonusRouletteRequest | null>(
    'kinogonka_bonus_roulette',
    null,
  );
  const [bonusRouletteOpen, setBonusRouletteOpen] = useState(false);
  const [bonusChallenge, setBonusChallenge] = useLocalStorageState<{
    playerId: number;
    bonus: GameBonus;
    awardedBonus: PlayerBonus;
  } | null>('kinogonka_pending_bonus_challenge', null);
  const [bonusChallengeOpen, setBonusChallengeOpen] = useLocalStorageState(
    'kinogonka_pending_bonus_challenge_open',
    false,
  );
  const [kinoVidRollPlayerId, setKinoVidRollPlayerId] = useLocalStorageState<number | null>(
    'kinogonka_kinovid_roll_player',
    null,
  );
  const [effectResult, setEffectResult] = useState<{
    title: string;
    message: string;
    d8?: { value: number | null; onRoll: () => void };
    onContinue?: () => void;
  } | null>(null);
  const [targetBonusRequest, setTargetBonusRequest] = useState<{ ownerPlayerId: number; bonus: PlayerBonus } | null>(null);
  const [trapPlacement, setTrapPlacement] = useState<{
    ownerPlayerId: number;
    bonus: PlayerBonus;
    selectedCells: string[];
    selectedTheme: string;
    error: string;
  } | null>(null);
  const [gameEffectState, setGameEffectState] = useLocalStorageState(
    'kinogonka_effect_state',
    initialGameEffectState,
  );

  const prepareThemedRoulette = (request: FilmRouletteRequest) => {
    const player = players.find((item) => item.id === request.player.id) || request.player;
    const forcedLowest = player.activeBonuses?.find((bonus) => bonus.effectId === 'maybe-wrong');
    if (forcedLowest) {
      const lowest = players.flatMap((participant) => participant.watchedMovies || [])
        .filter((movie) => !movie.skipped && movie.contentType !== 'youtube' && typeof movie.rating === 'number')
        .sort((left, right) => (left.rating || 0) - (right.rating || 0))[0];
      if (lowest) {
        const forcedMovie: WheelMovie = {
          imdbId: lowest.imdbId,
          title: lowest.title,
          originalTitle: lowest.title,
          year: lowest.year,
          imdbRating: lowest.imdbRating,
          kinopoiskRating: lowest.kinopoiskRating,
          duration: lowest.duration || null,
          sourceUrl: lowest.sourceUrl,
          contentType: lowest.contentType === 'series' ? 'series' : 'movie',
        };
        setPlayers((current) => current.map((item) => item.id === player.id
          ? { ...item, activeBonuses: (item.activeBonuses || []).filter((bonus) => bonus.id !== forcedLowest.id), appliedBonuses: [...(item.appliedBonuses || []), forcedLowest] }
          : item,
        ));
        appendGameHistory(setHistory, `${player.name}: «А вдруг он ошибся?» заменил колесо тайтлом «${lowest.title}», получившим самую низкую оценку (${lowest.rating}/5)`);
        return { ...request, selectedMovie: forcedMovie };
      }
    }

    const weighted = player.activeBonuses?.find((bonus) => bonus.effectId === 'rags-to-riches');
    const arbiter = player.activeBonuses?.find((bonus) => bonus.effectId === 'arbiter');
    if (!weighted && !arbiter) return request;
    const customCount = arbiter ? (request.luckWheel ? 2 : 1) : 0;
    if (!weighted && arbiter) {
      setPlayers((current) => current.map((item) => item.id === player.id
        ? { ...item, activeBonuses: (item.activeBonuses || []).filter((bonus) => bonus.id !== arbiter.id), appliedBonuses: [...(item.appliedBonuses || []), arbiter] }
        : item,
      ));
      appendGameHistory(setHistory, `${player.name}: «Вершитель судеб» добавил ${customCount} личный вариант в следующее тематическое колесо «${request.theme}»`);
      return { ...request, extraCustomCount: customCount as 1 | 2 };
    }
    const catalogue = getCatalogPool(request.theme, request.contentType, request.selectedLetter);
    const pool = catalogue ?? (request.contentType === 'series'
      ? wheelSeries
      : request.contentType === 'mixed'
        ? [...wheelMovies, ...wheelSeries]
        : wheelMovies);
    const rated = pool.filter((movie) => movie.imdbRating !== null);
    const lowestRating = Math.min(...rated.map((movie) => movie.imdbRating!));
    const worst = rated.find((movie) => movie.imdbRating === lowestRating);
    if (!worst) return request;
    const otherSectors = [...pool].filter((movie) => movie !== worst && (!worst.imdbId || movie.imdbId !== worst.imdbId))
      .sort(() => Math.random() - 0.5)
      .slice(0, request.luckWheel ? (arbiter ? 17 : 18) : 19);
    const sectors = [
      { ...worst, wheelWeight: 5 },
      ...otherSectors,
    ];
    setPlayers((current) => current.map((item) => item.id === player.id
      ? {
          ...item,
          activeBonuses: (item.activeBonuses || []).filter((bonus) => bonus.id !== weighted?.id && bonus.id !== arbiter?.id),
          appliedBonuses: [...(item.appliedBonuses || []), ...(weighted ? [weighted] : []), ...(arbiter ? [arbiter] : [])],
        }
      : item,
    ));
    appendGameHistory(setHistory, `${player.name}: «Из грязи в князи» повысил шанс тайтла «${worst.title}» в 5 раз на тематическом колесе «${request.theme}»`);
    if (arbiter) appendGameHistory(setHistory, `${player.name}: «Вершитель судеб» добавил ${customCount} личный вариант в тематическое колесо «${request.theme}»`);
    return { ...request, sectors, ...(arbiter ? { extraCustomCount: customCount as 1 | 2 } : {}) };
  };

  useEffect(() => {
    if (skipContext) setActive(skipContext.playerId);
  }, [skipContext]);

  useEffect(() => {
    if (bonusRoulette) setActive(bonusRoulette.playerId);
  }, [bonusRoulette]);

  const {
    newName,
    setNewName,
    newTitle,
    setNewTitle,
    newGenre,
    setNewGenre,
    selectedCellNumber,
    setSelectedCellNumber,
    selectedCellGenre,
    setSelectedCellGenre,
    addPlayer,
    removePlayer,
    addMovie,
    removeMovie,
    updateCellGenre,
    movePlayerFromAdmin,
  } = useAdminActions({
    players,
    setPlayers,
    setMovies,
    setCells,
    setHistory,
    setBranchChoice,
  });

  const {
    diceOpen,
    setDiceOpen,
    diceRolling,
    diceReady,
    setDiceReady,
    diceClosing,
    setDiceClosing,
    diceValues,
    setDiceValues,
    diceCount,
    diceSides,
    diceModifier,
    diceModifierLabel,
    diceConsumedEffects,
    diceTotal,
    resetDiceRoll,
    clearPendingDiceRoll,
    openDiceTray,
    rollDice,
  } = useDiceRoll();
  const activePlayer = players.find((player) => player.id === active);
  useEffect(() => {
    if (diceReady && kinoVidRollPlayerId !== null) setActive(kinoVidRollPlayerId);
  }, [diceReady, kinoVidRollPlayerId]);
  // Сложный путь всегда использует один кубик, даже если на игрока действует бонус.
  const activeDiceCount = activePlayer?.branchKind === 'short'
    ? 1
    : activePlayer?.nextRollDiceCount || 1;
  const activeFilmRoulette = filmRoulette?.player.id === active ? filmRoulette : null;
  const activePendingMovie = pendingMovie?.playerId === active ? pendingMovie : null;
  const pendingMovieEffects = activePendingMovie ? viewingEffectTitles(
    getContentType(activePendingMovie.movie.imdbId, activePendingMovie.contentType || activePendingMovie.movie.contentType),
    activePlayer?.activeBonuses,
  ) : [];
  const pendingSeriesMinutes = pendingMovieEffects.includes('Серийный маньяк') ||
    activePendingMovie?.seriesForcedLong || activePendingMovie?.isFinalZone
    ? 240 : activePendingMovie?.seriesMinutes ?? (activePendingMovie?.diceCountAfter === 2 ? 240 : 120);
  const activeYoutubeRequest = youtubeRequest?.player.id === active ? youtubeRequest : null;
  const activeCellChoiceRequest = cellChoiceRequest?.player.id === active ? cellChoiceRequest : null;
  const activeBonusRoulette = bonusRoulette?.playerId === active ? bonusRoulette : null;
  const activeBonusChallenge = bonusChallenge?.playerId === active ? bonusChallenge : null;
  const holdOnWindows = (activePlayer?.activeBonuses ?? [])
    .filter(({ effectId }) => effectId === 'hold-on')
    .map(({ receivedAt }) => getGmtPlus5HoldOnWindow(receivedAt));
  const [clockNow, setClockNow] = useState(Date.now());
  const holdOnActiveAt = (time: number) => holdOnWindows.some(({ startsAt, endsAt }) => startsAt <= time && time < endsAt);
  const holdOnBlocksRoll = holdOnActiveAt(clockNow);
  const hasCinephileToday = Boolean(activePlayer?.appliedBonuses?.some((bonus) =>
    bonus.effectId === 'cinephile' && getGmtPlus5DayKey(new Date(bonus.receivedAt)) === getGmtPlus5DayKey(new Date(clockNow)),
  ));
  const hasTimedEffect = hasCinephileToday ||
    players.some((player) => player.activeBonuses?.some((bonus) => bonus.effectId === 'hold-on'));

  useEffect(() => {
    if (!hasTimedEffect) return;
    const timer = window.setInterval(() => setClockNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [hasTimedEffect]);

  useEffect(() => {
    const expired = players.flatMap((player) => (player.activeBonuses || [])
      .filter((bonus) => bonus.effectId === 'hold-on' && clockNow >= getGmtPlus5HoldOnWindow(bonus.receivedAt).endsAt)
      .map((bonus) => ({ player, bonus })));
    if (!expired.length) return;
    const expiredIds = new Set(expired.map(({ bonus }) => bonus.id));
    setPlayers((current) => current.map((player) => ({
      ...player,
      activeBonuses: (player.activeBonuses || []).filter((bonus) => !expiredIds.has(bonus.id)),
      appliedBonuses: [...(player.appliedBonuses || []), ...(player.activeBonuses || []).filter((bonus) => expiredIds.has(bonus.id))],
    })));
    expired.forEach(({ player }) => appendGameHistory(setHistory, `${player.name}: эффект «Тааак, падажжи» завершился в 18:00 GMT+5 следующего дня`));
  }, [clockNow, players, setHistory, setPlayers]);

  const openCellRequest = useCallback((request: FilmRouletteRequest) => {
    const greenElephant = request.player.activeBonuses?.find((bonus) => bonus.effectId === 'green-elephant');
    if (greenElephant && request.contentType !== 'youtube') {
      const imdbId = greenElephant.customImdbUrl?.match(/tt\d+/)?.[0] || '';
      const contentType = request.contentType === 'series' ? 'series' : 'movie';
      const forcedMovie: WheelMovie = {
        imdbId,
        title: greenElephant.customTitle || 'Выбранный тайтл',
        originalTitle: greenElephant.customTitle || 'Выбранный тайтл',
        year: null,
        imdbRating: null,
        kinopoiskRating: null,
        contentType,
        sourceUrl: greenElephant.customImdbUrl,
      };
      setPlayers((current) => current.map((player) => player.id === request.player.id
        ? { ...player, activeBonuses: (player.activeBonuses || []).filter((bonus) => bonus.id !== greenElephant.id), appliedBonuses: [...(player.appliedBonuses || []), greenElephant] }
        : player,
      ));
      appendGameHistory(setHistory, `${request.player.name}: ловушка «Зелёного слоника заказывали?» игрока ${players.find((player) => player.id === greenElephant.ownerPlayerId)?.name || 'неизвестного игрока'} заменила тематический тайтл на «${forcedMovie.title}»`);
      setPendingMovie({ playerId: request.player.id, movie: forcedMovie, contentType, isPenalty: request.isPenalty, isFinalZone: request.isFinalZone, needsWatchIntro: true });
      setReviewOpen(false);
      return;
    }
    const specialThemeFlow = getSpecialThemeFlow(request.theme);
    if (specialThemeFlow === 'letter' || specialThemeFlow === 'own-movie') {
      setSpecialThemePrompt({ ...request, specialThemeFlow });
    } else if (specialThemeFlow === 'first-place') {
      const firstMovie = getFirstRankedUnwatchedMovie(request.player, players, (id) =>
        players.find((player) => player.id === id)?.watchedMovies ?? [],
      );
      if (firstMovie) {
        setPendingMovie({
          playerId: request.player.id,
          movie: {
            imdbId: firstMovie.imdbId,
            ...getCatalogueDisplayNames(firstMovie.title),
            year: firstMovie.year,
            imdbRating: firstMovie.imdbRating,
            kinopoiskRating: firstMovie.kinopoiskRating,
            duration: firstMovie.duration,
            sourceUrl: firstMovie.sourceUrl,
            contentType: 'movie',
          },
          contentType: 'movie',
          isPenalty: request.isPenalty,
          isFinalZone: request.isFinalZone,
        });
        setReviewOpen(true);
      } else {
        setFilmRoulette(prepareThemedRoulette(request));
        setFilmRouletteOpen(true);
      }
    } else if (request.contentType === 'youtube') {
      setYoutubeRequest(request);
      setYoutubeIntroOpen(true);
    } else if (request.isPenalty || specialThemeFlow === 'own-series' || request.contentType === 'series' || request.contentType === 'mixed') {
      setCellChoiceRequest(request);
      setCellChoiceOpen(true);
    } else {
      setFilmRoulette(prepareThemedRoulette(request));
      setFilmRouletteOpen(true);
    }
  }, [players, setCellChoiceOpen, setCellChoiceRequest, setFilmRoulette, setFilmRouletteOpen, setYoutubeIntroOpen, setYoutubeRequest, setPlayers, setHistory, setPendingMovie, setReviewOpen]);

  const queueCellRequest = (request: FilmRouletteRequest) => {
    setQueuedCellRequests((current) => current.some((item) => item.player.id === request.player.id)
      ? current
      : [...current, request],
    );
  };

  const resumeNextCellRequest = (movedPlayerId?: number) => {
    const validRequests = queuedCellRequests.filter((request) => {
      if (request.player.id === movedPlayerId) return false;
      const currentPlayer = players.find((player) => player.id === request.player.id);
      return currentPlayer && getPlayerCellKey(currentPlayer) === getPlayerCellKey(request.player);
    });
    const staleRequests = queuedCellRequests.filter((request) =>
      !validRequests.some((validRequest) => validRequest.player.id === request.player.id),
    );
    staleRequests.forEach((request) => appendGameHistory(
      setHistory,
      `${request.player.name}: отложенный просмотр клетки ${getPlayerCellKey(request.player)} отменён, потому что игрок уже переместился на другую клетку`,
    ));
    const [nextRequest, ...remainingRequests] = validRequests;
    setQueuedCellRequests(remainingRequests);
    if (!nextRequest) return;
    setActive(nextRequest.player.id);
    openCellRequest(nextRequest);
  };

  const openOrInviteForCell = (request: FilmRouletteRequest) => {
    const pendingTitleOwnerIds = [
      filmRoulette?.player.id,
      cellChoiceRequest?.player.id,
      specialThemePrompt?.player.id,
      pendingMovie?.playerId,
    ];
    if (request.contentType !== 'youtube') {
      const cellKey = getPlayerCellKey(request.player);
      const sessionClosedForJoin = sharedWatch?.cellKey === cellKey &&
        (sharedWatch.reviewedPlayerIds || []).length > 0;
      const sessionCanJoin = sharedWatch?.cellKey === cellKey &&
        !sharedWatch.participantIds.includes(request.player.id) &&
        (sharedWatch.reviewedPlayerIds || []).length === 0 &&
        (sharedWatch.bonusQueue || []).length === 0;
      const sameCellOwners = players.filter((player) =>
        player.id !== request.player.id &&
        pendingTitleOwnerIds.includes(player.id) &&
        getPlayerCellKey(player) === cellKey,
      );

      if (sessionCanJoin || (!sessionClosedForJoin && sameCellOwners.length > 0)) {
        const hostPlayerIds = sessionCanJoin
          ? sharedWatch.participantIds
          : sameCellOwners.map((player) => player.id);
        setSharedWatchInvite({
          request,
          hostPlayerIds,
          joinExistingSession: Boolean(sessionCanJoin),
        });
        return;
      }
    }

    const pendingOwnerIds = [
      ...pendingTitleOwnerIds,
      youtubeRequest?.player.id,
      bonusRoulette?.playerId,
      bonusChallenge?.playerId,
    ].filter((playerId): playerId is number => playerId !== undefined);
    if (pendingOwnerIds.some((playerId) => playerId !== request.player.id)) {
      queueCellRequest(request);
      return;
    }
    openCellRequest(request);
  };

  const handleCellRequest = (request: FilmRouletteRequest) => {
    const pendingBranch = branchConfigs.some((branch) =>
      branch.entry === request.player.position &&
      !request.player.branchId &&
      !request.player.branchKind &&
      !request.player.routePosition,
    );
    if (pendingBranch) setDeferredCellRequest(request);
    else openOrInviteForCell(request);
  };

  const respondToSharedWatchInvite = (accept: boolean) => {
    if (!sharedWatchInvite) return;
    const { request, hostPlayerIds, joinExistingSession } = sharedWatchInvite;
    const newPlayerId = request.player.id;
    const hostPlayerId = hostPlayerIds[0];

    setSharedWatchInvite(null);
    if (!accept) {
      queueCellRequest(request);
      setActive(hostPlayerId);
      if (filmRoulette?.player.id === hostPlayerId) setFilmRouletteOpen(true);
      if (pendingMovie?.playerId === hostPlayerId && !pendingMovie.needsWatchIntro) setReviewOpen(true);
      if (cellChoiceRequest?.player.id === hostPlayerId) setCellChoiceOpen(true);
      return;
    }

    if (joinExistingSession && sharedWatch?.cellKey === getPlayerCellKey(request.player)) {
      setSharedWatch((current) => current && !current.participantIds.includes(newPlayerId)
        ? {
            ...current,
            participantIds: [...current.participantIds, newPlayerId],
            reviewOrder: current.movie
              ? current.reviewOrder.length
                ? [...current.reviewOrder, newPlayerId]
                : [...current.participantIds, newPlayerId]
              : current.reviewOrder,
          }
        : current,
      );
      appendGameHistory(setHistory, `${request.player.name} присоединился к совместному просмотру`);
    } else {
      const currentFilmRequest = filmRoulette?.player.id === hostPlayerId
        ? filmRoulette
        : null;
      const currentPendingMovie = pendingMovie?.playerId === hostPlayerId
        ? pendingMovie
        : null;
      setSharedWatch({
        cellKey: getPlayerCellKey(request.player),
        hostPlayerId,
        participantIds: [hostPlayerId, newPlayerId],
        reviewOrder: currentPendingMovie ? [hostPlayerId, newPlayerId] : [],
        reviewedPlayerIds: [],
        declinedPlayerIds: [],
        diceCountByPlayer: {},
        seriesDiceCount: currentFilmRequest?.seriesDiceCount || currentPendingMovie?.diceCountAfter || 1,
        seriesMinutes: currentFilmRequest?.seriesMinutes ?? currentPendingMovie?.seriesMinutes,
        movie: currentFilmRequest?.selectedMovie || currentPendingMovie?.movie,
        bonusQueue: [],
      });
      appendGameHistory(setHistory, `${request.player.name} согласился на совместный просмотр с ${players.find((player) => player.id === hostPlayerId)?.name || 'участником'}`);
    }

    setActive(hostPlayerId);
    if (filmRoulette?.player.id === hostPlayerId) setFilmRouletteOpen(true);
    if (pendingMovie?.playerId === hostPlayerId && !pendingMovie.needsWatchIntro) setReviewOpen(true);
    if (cellChoiceRequest?.player.id === hostPlayerId) setCellChoiceOpen(true);
  };

  const createBonusRouletteRequest = (playerId: number, repeatSeries = false): BonusRouletteRequest => {
    const player = players.find((item) => item.id === playerId);
    const dayKey = getGmtPlus5DayKey();
    const alreadyReceivedCinephile = player?.appliedBonuses?.some((bonus) =>
      bonus.effectId === 'cinephile' && getGmtPlus5DayKey(new Date(bonus.receivedAt)) === dayKey,
    );
    const dailyChallenges = new Set([...(player?.activeBonuses ?? []), ...(player?.appliedBonuses ?? [])]
      .filter(({ effectId, source, receivedAt }) => isOnlineChallenge(effectId) &&
        (!source || source === 'wheel') && getGmtPlus5DayKey(new Date(receivedAt)) === dayKey)
      .map(({ effectId }) => effectId));
    const negativeOnly = !repeatSeries && Boolean(player?.activeBonuses?.some((bonus) => bonus.effectId === 'negativist'));
    const sectors = gameBonuses.filter((bonus) =>
      bonus.id !== togetherTrapId && !(player && usesFinalZoneRules(player) && ['quick-step', 'sprint'].includes(bonus.id)) &&
      !(bonus.id === 'cinephile' && alreadyReceivedCinephile) &&
      !dailyChallenges.has(bonus.id) &&
      (!(repeatSeries || negativeOnly) || bonus.category === 'negative'),
    );
    return { playerId, sectors, negativeOnly };
  };

  const advanceSharedWatch = (session: SharedWatchSession) => {
    const nextPlayerId = session.reviewOrder.find((playerId) =>
      !session.reviewedPlayerIds.includes(playerId) &&
      !session.declinedPlayerIds.includes(playerId),
    );
    if (nextPlayerId !== undefined && session.movie) {
      const nextPlayer = players.find((player) => player.id === nextPlayerId);
      if (!nextPlayer) return;
      setPendingMovie({
        playerId: nextPlayerId,
        movie: session.movie,
        contentType: getContentType(session.movie.imdbId, session.movie.contentType),
        diceCountAfter: getContentType(session.movie.imdbId, session.movie.contentType) === 'series'
          ? (nextPlayer.activeBonuses?.some((bonus) => bonus.effectId === 'serial-maniac') ? 1 : session.diceCountByPlayer[nextPlayerId] || session.seriesDiceCount)
          : undefined,
        seriesForcedLong: getContentType(session.movie.imdbId, session.movie.contentType) === 'series'
          && Boolean(nextPlayer.activeBonuses?.some((bonus) => bonus.effectId === 'serial-maniac')),
        seriesMinutes: session.seriesMinutes ?? (session.seriesDiceCount === 2 ? 240 : 120),
        isPenalty: Boolean(nextPlayer.penaltyRouteId && nextPlayer.routePosition),
        isFinalZone: usesFinalZoneRules(nextPlayer),
      });
      setActive(nextPlayerId);
      setReviewOpen(true);
      return;
    }

    const completedPlayerIds = session.reviewedPlayerIds;
    if (!completedPlayerIds.length) {
      setSharedWatch(null);
      resumeNextCellRequest();
      return;
    }

    const sharedBonus = Math.min(Math.max(completedPlayerIds.length - 1, 0), 2);
    appendGameHistory(
      setHistory,
      `Совместный просмотр «${session.movie?.title || 'тайтл'}»: досмотрели ${completedPlayerIds.length}; бонус каждому ${sharedBonus > 0 ? `+${sharedBonus}` : 'не начислен'}`,
    );
    setPlayers((current) => current.map((player) => completedPlayerIds.includes(player.id)
      ? {
          ...player,
          nextRollDiceCount: session.diceCountByPlayer[player.id] || session.seriesDiceCount,
          nextRollModifier: sharedBonus,
        }
      : player,
    ));
    const [firstBonusPlayerId, ...remainingBonusPlayerIds] = completedPlayerIds;
    setSharedWatch({ ...session, bonusQueue: remainingBonusPlayerIds });
    setBonusRoulette(createBonusRouletteRequest(firstBonusPlayerId, session.repeatSeriesPlayerIds?.includes(firstBonusPlayerId)));
    setBonusRouletteOpen(true);
    setActive(firstBonusPlayerId);
  };

  const {
    isMoving,
    specialSlide,
    specialSlideType,
    slideFrom,
    slideProgress,
    startPlayerMove,
    chooseBranchRoute,
  } = usePlayerMovement({
    players,
    boardTraps: gameEffectState.boardTraps,
    active,
    diceReady,
    diceValues,
    diceTotal,
    setPlayers,
    setHistory,
    setBranchChoice,
    setDiceClosing,
    setDiceOpen,
    setDiceReady,
    setDiceValues,
    onMoveLanded: async (player, consumedTrapId) => {
      if (consumedTrapId) {
        const consumedTrap = gameEffectState.boardTraps.find((trap) => trap.id === consumedTrapId);
        setGameEffectState((current) => ({ ...current, boardTraps: current.boardTraps.filter((trap) => trap.id !== consumedTrapId) }));
        if (consumedTrap) appendGameHistory(setHistory, `${player.name} активировал магнит игрока ${players.find((item) => item.id === consumedTrap.ownerPlayerId)?.name || 'неизвестного игрока'}; ловушка исчезла`);
      }
      if (kinoVidRollPlayerId === player.id) {
        await new Promise<void>((resolve) => {
          let rolled = false;
          function rollD8() {
            if (rolled) return;
            rolled = true;
            const result = Math.floor(Math.random() * 8) + 1;
            const previousX = gameEffectState.kinoVid26X;
            const nextX = Math.max(0, previousX + (result <= 5 ? 1 : -1));
            setGameEffectState((current) => ({ ...current, kinoVid26X: nextX }));
            appendGameHistory(setHistory, `KinoVid-26 сработал после завершения движения ${player.name}: на D8 выпало ${result}, X изменился с ${previousX} на ${nextX}`);
            setKinoVidRollPlayerId(null);
            setEffectResult({
              title: 'KinoVid-26',
              message: `На D8 выпало ${result}. Значение X изменилось с ${previousX} на ${nextX}.`,
              d8: { value: result, onRoll: rollD8 },
              onContinue: resolve,
            });
          }
          setEffectResult({
            title: 'KinoVid-26',
            message: 'Нажми на D8, чтобы определить новое значение X.',
            d8: { value: null, onRoll: rollD8 },
            onContinue: resolve,
          });
        });
      }
      const landedKey = player.routePosition ? `route:${player.routePosition}` : `board:${player.position}`;
      let themeOverride: string | undefined;
      const slime = gameEffectState.boardTraps.find((trap) => trap.cellKey === landedKey && trap.effectId === 'sticky-slime');
      if (slime) {
        setGameEffectState((current) => ({ ...current, boardTraps: current.boardTraps.filter((trap) => trap.id !== slime.id) }));
        const owner = players.find((item) => item.id === slime.ownerPlayerId);
        const penalty: PlayerBonus = {
          id: `sticky-slime-penalty-${player.id}-${Date.now()}`, effectId: 'sticky-slime-penalty',
          source: 'cell-trap',
          category: 'negative', number: 0, title: 'Липкая жижа', description: '−1 к следующему броску',
          timing: 'automatic', receivedAt: new Date().toISOString(), ownerPlayerId: slime.ownerPlayerId,
        };
        setPlayers((current) => current.map((item) => item.id === player.id ? { ...item, activeBonuses: [...(item.activeBonuses || []), penalty] } : item));
        appendGameHistory(setHistory, `${player.name} наступил на липкую жижу игрока ${owner?.name || 'неизвестного игрока'} на ${landedKey}; ловушка сработала и исчезла`);
      }
      const themeTrap = gameEffectState.boardTraps.find((trap) => trap.cellKey === landedKey && trap.effectId !== 'sticky-slime' && trap.effectId !== 'one-way-magnet');
      if (themeTrap) {
        setGameEffectState((current) => ({ ...current, boardTraps: current.boardTraps.filter((trap) => trap.id !== themeTrap.id) }));
        appendGameHistory(setHistory, `${player.name} активировал ловушку «${themeTrap.themeOverride}» на ${landedKey}; ловушка игрока ${players.find((item) => item.id === themeTrap.ownerPlayerId)?.name || 'неизвестного игрока'} исчезла`);
        themeOverride = themeTrap.themeOverride;
      }
      if (!skipContext || skipContext.playerId !== player.id) return themeOverride;

      const skippedMovie: WatchedMovie = {
        imdbId: skipContext.movie.imdbId,
        title: getRussianTitle(skipContext.movie.title, skipContext.movie.originalTitle),
        year: skipContext.movie.year,
        imdbRating: skipContext.movie.imdbRating,
        kinopoiskRating: skipContext.movie.kinopoiskRating,
        duration: skipContext.movie.duration || null,
        sourceUrl: skipContext.movie.sourceUrl,
        contentType: skipContext.youtube ? 'youtube' : getContentType(skipContext.movie.imdbId, skipContext.movie.contentType),
        skipped: true,
        watchedAt: new Date().toISOString(),
      };
      setPlayers((current) => current.map((item) =>
        item.id === player.id
          ? { ...item, watchedMovies: [...(item.watchedMovies || []), skippedMovie] }
          : item,
      ));
      appendGameHistory(
        setHistory,
        `${player.name} пропустил «${skippedMovie.title}».`,
      );
      setSkipContext(null);
      if (sharedWatch?.declinedPlayerIds.includes(player.id)) {
        advanceSharedWatch(sharedWatch);
      } else {
        resumeNextCellRequest();
      }
      return themeOverride;
    },
    onThemeCellLanded: (request) => {
      const preparedRequest = {
        ...request,
        excludedMovieIds: request.excludedMovieIds || [],
      };
      handleCellRequest(preparedRequest);
    },
  });

  useEffect(() => {
    if (isMoving) clearPendingDiceRoll();
  }, [isMoving, clearPendingDiceRoll]);

  useEffect(() => {
    if (isMoving || diceOpen || skipContext) return;
    const pendingPlayerIds = new Set([
      filmRoulette?.player.id,
      cellChoiceRequest?.player.id,
      specialThemePrompt?.player.id,
      pendingMovie?.playerId,
      youtubeRequest?.player.id,
      bonusRoulette?.playerId,
      bonusChallenge?.playerId,
      ...queuedCellRequests.map((request) => request.player.id),
    ]);
    // Older saves kept this effect active after closing the bonus wheel.
    const waitingPlayer = players.find((player) =>
      !pendingPlayerIds.has(player.id) &&
      player.activeBonuses?.some((bonus) => bonus.effectId === 'forgot-something'),
    );
    const waitingBonus = waitingPlayer?.activeBonuses?.find((bonus) => bonus.effectId === 'forgot-something');
    if (!waitingPlayer || !waitingBonus) return;
    const { destination, steps } = getPositionThreeCellsBack(waitingPlayer);
    setPlayers((current) => current.map((player) =>
      player.id === waitingPlayer.id && player.activeBonuses?.some((bonus) => bonus.id === waitingBonus.id)
        ? {
            ...player,
            ...destination,
            activeBonuses: player.activeBonuses.filter((bonus) => bonus.id !== waitingBonus.id),
            appliedBonuses: [...(player.appliedBonuses || []), waitingBonus],
          }
        : player,
    ));
    const label = destination.routePosition ? getRouteCellLabel(destination.routePosition) : destination.position;
    appendGameHistory(setHistory, `${waitingPlayer.name}: ход назад из-за эффекта «${waitingBonus.title}». Шагов: ${steps}. Остановка: ${label}. Просмотр не назначен.`);
  }, [isMoving, diceOpen, skipContext, filmRoulette, cellChoiceRequest, specialThemePrompt, pendingMovie, youtubeRequest, bonusRoulette, bonusChallenge, queuedCellRequests, players, setPlayers, setHistory]);

  const playerPage = tab.startsWith('player/')
    ? players.find(
        (player) => playerSlug(player.name) === tab.slice('player/'.length),
      )
    : null;
  const playerAwaitingBranch = players.find(
    (player) =>
      player.id === active &&
      !player.branchId &&
      !player.branchKind &&
      !player.routePosition &&
      branchConfigs.some((branch) => branch.entry === player.position),
  ) || players.find(
    (player) =>
      !player.branchId &&
      !player.branchKind &&
      !player.routePosition &&
      branchConfigs.some((branch) => branch.entry === player.position),
  );
  const branchChoiceToOpen = branchChoice || (!isMoving && playerAwaitingBranch
    ? { playerId: playerAwaitingBranch.id, branchId: playerAwaitingBranch.position }
    : null);
  const rollAction = !activeBonusChallenge && !activeBonusRoulette &&
    (skipContext?.playerId === active || (!branchChoiceToOpen &&
      !activePendingMovie && !activeYoutubeRequest && !activeCellChoiceRequest && !activeFilmRoulette));

  const submitMovieReview = (
    rating: number,
    review: string,
    longerThanTwoHoursThirty: boolean,
    reviewedMovie: WheelMovie,
  ) => {
    if (!pendingMovie) return;
    const player = players.find((item) => item.id === pendingMovie.playerId);
    if (!player) return;

    const movie = { ...pendingMovie.movie, ...reviewedMovie };
    const watchedType = getContentType(movie.imdbId, pendingMovie.contentType || movie.contentType);
    const seriesEffects = watchedType === 'series'
      ? (player.activeBonuses || []).filter((bonus) => bonus.effectId === 'two-for-one' ? bonus.armed : ['nakat', 'serial-maniac'].includes(bonus.effectId))
      : [];
    const brake = watchedType === 'movie'
      ? player.activeBonuses?.find((bonus) => bonus.effectId === 'brake')
      : undefined;
    const voiceRandomizer = player.activeBonuses?.find((bonus) => bonus.effectId === 'voice-randomizer');
    const cantRefuse = player.activeBonuses?.find((bonus) => bonus.effectId === 'cant-refuse');
    const watchedMovie: WatchedMovie = {
      imdbId: movie.imdbId,
      title: getRussianTitle(movie.title, movie.originalTitle),
      year: movie.year,
      imdbRating: movie.imdbRating,
      kinopoiskRating: movie.kinopoiskRating,
      duration: movie.duration || null,
      sourceUrl: movie.sourceUrl,
      contentType: watchedType,
      rating,
      review,
      watchedAt: new Date().toISOString(),
    };

    setPlayers((current) => current.map((item) =>
      item.id === player.id
        ? { ...item, watchedMovies: [...(item.watchedMovies || []), watchedMovie] }
        : item,
    ));
    appendGameHistory(
      setHistory,
      `${player.name} посмотрел ${watchedMovie.contentType === 'series' ? 'сериал' : 'фильм'} «${watchedMovie.title}» (продолжительность ${watchedMovie.duration || '—'}), оценка ${rating}/5: ${review}`,
    );
    setPendingMovie(null);
    setReviewOpen(false);
    const durationMinutes = movie.duration?.match(/^(\d+):(\d{2})/);
    const isLongMovie = durationMinutes
      ? Number(durationMinutes[1]) * 60 + Number(durationMinutes[2]) > 150
      : longerThanTwoHoursThirty;
    const diceCountAfter = pendingMovie.isPenalty || pendingMovie.isFinalZone || player.branchKind === 'short' || pendingMovie.seriesForcedLong || brake
      ? 1
      : pendingMovie.diceCountAfter || (isLongMovie ? 2 : 1);
    setPlayers((current) => current.map((item) => item.id === player.id
      ? {
          ...item,
          nextRollDiceCount: diceCountAfter,
          nextRollBraked: Boolean(brake),
          activeBonuses: (item.activeBonuses || []).filter((bonus) => !seriesEffects.some((used) => used.id === bonus.id) && bonus.id !== brake?.id && bonus.id !== voiceRandomizer?.id && bonus.id !== cantRefuse?.id),
          appliedBonuses: [...(item.appliedBonuses || []), ...seriesEffects, ...(brake ? [brake] : []), ...(voiceRandomizer ? [voiceRandomizer] : []), ...(cantRefuse ? [cantRefuse] : [])],
        }
      : item,
    ));
    seriesEffects.forEach((effect) => appendGameHistory(setHistory, `${player.name}: эффект «${effect.title}» сработал из-за просмотра сериала «${watchedMovie.title}»${effect.effectId === 'two-for-one' ? ' — нужно посмотреть на одну серию меньше' : effect.effectId === 'nakat' ? ' — нужно посмотреть на одну серию больше' : ' — просмотр длится 240 минут, следующий бросок будет с одним кубиком'}`));
    if (brake) appendGameHistory(setHistory, `${player.name}: «Тормоз» сработал после просмотра полнометражного тайтла «${watchedMovie.title}»; следующий бросок будет с одним кубиком`);
    if (voiceRandomizer) appendGameHistory(setHistory, `${player.name}: «Ублюдок, мать твою…» сработал для просмотра «${watchedMovie.title}» — выбрана случайная русская озвучка`);
    if (cantRefuse) appendGameHistory(setHistory, `${player.name}: «Безотказный тип» сработал на тайтле «${watchedMovie.title}» — пропуск был недоступен`);
    if (sharedWatch?.participantIds.includes(player.id)) {
      const updatedSession: SharedWatchSession = {
        ...sharedWatch,
        movie: sharedWatch.movie || movie,
        reviewOrder: sharedWatch.reviewOrder.length
          ? sharedWatch.reviewOrder
          : sharedWatch.participantIds,
        reviewedPlayerIds: [...new Set([...sharedWatch.reviewedPlayerIds, player.id])],
        repeatSeriesPlayerIds: pendingMovie.repeatSeries
          ? [...(sharedWatch.repeatSeriesPlayerIds || []), player.id]
          : sharedWatch.repeatSeriesPlayerIds,
        diceCountByPlayer: {
          ...sharedWatch.diceCountByPlayer,
          [player.id]: diceCountAfter,
        },
      };
      setSharedWatch(updatedSession);
      advanceSharedWatch(updatedSession);
      return;
    }
    setBonusRoulette(createBonusRouletteRequest(player.id, pendingMovie.repeatSeries));
    setBonusRouletteOpen(true);
  };

  const startSkipMove = (
    playerId: number,
    movie: WheelMovie,
    excludedMovieIds: string[],
    youtube = false,
  ) => {
    const player = players.find((item) => item.id === playerId);
    if (!player) return;

    if (sharedWatch?.participantIds.includes(playerId)) {
      setSharedWatch((current) => current
        ? {
            ...current,
            declinedPlayerIds: [...new Set([...current.declinedPlayerIds, playerId])],
          }
        : current,
      );
    }

    setActive(playerId);
    setSkipContext({
      playerId,
      movie,
      excludedMovieIds: [...new Set([...excludedMovieIds, movie.imdbId].filter(Boolean))],
      youtube,
    });
    setPendingMovie(null);
    setReviewOpen(false);
    setFilmRoulette(null);
    setFilmRouletteOpen(false);
    if (youtube) {
      setYoutubeRequest(null);
      setYoutubeReviewOpen(false);
    }
    openDiceTray(isMoving, 1, 0, [6]);
  };

  const confirmCellChoice = (
    duration: 'short' | 'long' | 'four-hours',
    source: 'new' | 'watched',
    watched?: WatchedMovie,
  ) => {
    if (!cellChoiceRequest) return;
    const player = cellChoiceRequest.player;
    const serialManiac = player.activeBonuses?.find((bonus) => bonus.effectId === 'serial-maniac');
    const seriesMinutes = serialManiac || cellChoiceRequest.isFinalZone ||
      (!cellChoiceRequest.isPenalty && duration !== 'short') ? 240 : 120;
    const plannedDiceCount = cellChoiceRequest.isFinalZone || cellChoiceRequest.isPenalty
      ? 1
      : serialManiac
        ? 1
      : duration === 'long'
        ? 2
        : 1;
    setCellChoiceRequest(null);
    setCellChoiceOpen(false);
    if (source === 'watched' && watched) {
      const watchedMovie: WheelMovie = {
        imdbId: watched.imdbId,
        title: watched.title,
        originalTitle: watched.title,
        year: watched.year,
        imdbRating: watched.imdbRating,
        kinopoiskRating: watched.kinopoiskRating,
        duration: watched.duration || null,
        contentType: 'series',
      };
      if (sharedWatch?.participantIds.includes(player.id)) {
        setSharedWatch((current) => current
          ? {
              ...current,
              movie: watchedMovie,
              reviewOrder: current.participantIds,
              seriesDiceCount: plannedDiceCount,
              seriesMinutes,
            }
          : current,
        );
      }
      setPendingMovie({
        playerId: player.id,
        movie: watchedMovie,
        contentType: 'series',
        diceCountAfter: plannedDiceCount,
        seriesMinutes,
        seriesForcedLong: Boolean(serialManiac),
        repeatSeries: true,
        isPenalty: cellChoiceRequest.isPenalty,
        isFinalZone: cellChoiceRequest.isFinalZone,
      });
      appendGameHistory(setHistory, `${player.name} начал повторный просмотр сериала «${watched.title}»`);
      return;
    }
    if (getSpecialThemeFlow(cellChoiceRequest.theme) === 'own-series') {
      setSpecialThemePrompt({
        ...cellChoiceRequest,
        specialThemeFlow: 'own-series',
        seriesDiceCount: plannedDiceCount,
        seriesMinutes,
      });
      return;
    }
    setFilmRoulette(prepareThemedRoulette({
      ...cellChoiceRequest,
      contentType: cellChoiceRequest.contentType === 'mixed'
        ? 'mixed'
        : cellChoiceRequest.contentType === 'movie'
          ? 'movie'
          : 'series',
      seriesDiceCount: plannedDiceCount,
      seriesMinutes,
      isPenalty: cellChoiceRequest.isPenalty,
      isFinalZone: cellChoiceRequest.isFinalZone,
    }));
    setFilmRouletteOpen(true);
  };

  const submitSpecialThemeTitle = async (value: string) => {
    if (!specialThemePrompt) return;
    if (specialThemePrompt.specialThemeFlow === 'letter') {
      setFilmRoulette({
        ...specialThemePrompt,
        selectedLetter: value,
        specialThemeFlow: 'letter',
      });
      setFilmRouletteOpen(true);
      setSpecialThemePrompt(null);
      return;
    }

    const imdbId = value.match(/\/title\/(tt\d+)/i)?.[1]?.toLowerCase() || '';
    const contentType = specialThemePrompt.specialThemeFlow === 'own-series' ? 'series' : 'movie';
    let meta: Record<string, unknown> | null = null;
    if (imdbId) {
      try {
        meta = await fetchWheelMovieMeta(imdbId, contentType, new AbortController().signal);
      } catch {
        meta = null;
      }
    }
    const title = typeof meta?.name === 'string'
      ? meta.name
      : typeof meta?.title === 'string'
        ? meta.title
        : `IMDb ${imdbId}`;
    const movie: WheelMovie = {
      imdbId,
      title,
      originalTitle: typeof meta?.originalTitle === 'string' ? meta.originalTitle : title,
      year: Number.parseInt(String(meta?.year || ''), 10) || null,
      imdbRating: Number.parseFloat(String(meta?.imdbRating || '')) || null,
      kinopoiskRating: null,
      duration: formatMovieDuration(meta?.runtime),
      posterUrl: typeof meta?.poster === 'string' ? meta.poster : undefined,
      sourceUrl: value,
      contentType,
    };
    setPendingMovie({
      playerId: specialThemePrompt.player.id,
      movie,
      contentType,
      diceCountAfter: contentType === 'series' && specialThemePrompt.player.activeBonuses?.some((bonus) => bonus.effectId === 'serial-maniac')
        ? 1
        : contentType === 'series'
          ? specialThemePrompt.seriesDiceCount
          : undefined,
      seriesForcedLong: contentType === 'series' && Boolean(specialThemePrompt.player.activeBonuses?.some((bonus) => bonus.effectId === 'serial-maniac')),
      seriesMinutes: specialThemePrompt.seriesMinutes,
      isPenalty: specialThemePrompt.isPenalty,
      isFinalZone: specialThemePrompt.isFinalZone,
      needsWatchIntro: true,
      ownTitle: true,
    });
    setReviewOpen(false);
    setSpecialThemePrompt(null);
  };

  const handleBranchRouteChoice = (
    playerId: number,
    branchId: number,
    kind: Parameters<typeof chooseBranchRoute>[2],
    title: string,
  ) => {
    chooseBranchRoute(playerId, branchId, kind, title);
    if (deferredCellRequest?.player.id === playerId) {
      openOrInviteForCell(deferredCellRequest);
      setDeferredCellRequest(null);
    }
  };

  useEffect(() => {
    if (!deferredCellRequest) return;
    const player = players.find((item) => item.id === deferredCellRequest.player.id);
    if (
      player &&
      !player.branchId &&
      !player.branchKind &&
      !player.routePosition &&
      branchConfigs.some((branch) => branch.entry === player.position)
    ) {
      setBranchChoice((current) => current?.playerId === player.id && current.branchId === player.position
        ? current
        : { playerId: player.id, branchId: player.position },
      );
      return;
    }
    if (player?.branchId && player.branchId === deferredCellRequest.player.position) {
      openOrInviteForCell(deferredCellRequest);
      setDeferredCellRequest(null);
    }
  }, [deferredCellRequest, players, openCellRequest, setDeferredCellRequest]);

  const awardBonus = (bonus: GameBonus, spunAt?: string) => {
    if (!bonusRoulette) return;
    const player = players.find((item) => item.id === bonusRoulette.playerId);
    if (!player) return;
    setBonusRoulette(null);
    setBonusRouletteOpen(false);

    const awardedBonus: PlayerBonus = {
      ...bonus,
      id: `${bonus.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      effectId: bonus.id,
      source: 'wheel',
      receivedAt: isOnlineChallenge(bonus.id) && spunAt ? spunAt : new Date().toISOString(),
    };

    const fastPass = bonus.category === 'negative'
      ? player.activeBonuses?.find((item) => item.effectId === 'fast-pass')
      : undefined;
    if (fastPass) {
      setPlayers((current) => current.map((item) => item.id === player.id
        ? {
            ...item,
            activeBonuses: (item.activeBonuses || []).filter((activeBonus) => activeBonus.id !== fastPass.id),
            appliedBonuses: [...(item.appliedBonuses || []), fastPass, awardedBonus],
          }
        : item,
      ));
      appendGameHistory(setHistory, `Fast-pass игрока ${player.name} сработал: отменил негативный эффект «${bonus.title}», выпавший на колесе приколов`);
      setEffectResult({
        title: fastPass.title,
        message: `Отменён эффект «${bonus.title}».`,
        onContinue: continueAfterBonusWheel,
      });
      return;
    }

    const previousCounts = player.bonusWheelCounts || {
      positive: (player.activeBonuses || []).concat(player.appliedBonuses || []).filter((item) => item.category === 'positive' && gameBonuses.some((entry) => entry.id === item.effectId)).length,
      neutral: (player.activeBonuses || []).concat(player.appliedBonuses || []).filter((item) => item.category === 'neutral' && gameBonuses.some((entry) => entry.id === item.effectId)).length,
      negative: (player.activeBonuses || []).concat(player.appliedBonuses || []).filter((item) => item.category === 'negative' && gameBonuses.some((entry) => entry.id === item.effectId)).length,
      trap: (player.activeBonuses || []).concat(player.appliedBonuses || []).filter((item) => item.category === 'trap' && gameBonuses.some((entry) => entry.id === item.effectId) && (!item.targetPlayerId || item.targetPlayerId === player.id)).length,
    };
    setPlayers((current) => current.map((item) => item.id === player.id
      ? { ...item, bonusWheelCounts: { ...previousCounts, [bonus.category]: (previousCounts[bonus.category] || 0) + 1 } }
      : item,
    ));

    if (bonusRoulette.negativeOnly) {
      const negativist = player.activeBonuses?.find((item) => item.effectId === 'negativist');
      if (negativist) {
        setPlayers((current) => current.map((item) => item.id === player.id
          ? {
              ...item,
              activeBonuses: (item.activeBonuses || []).filter((activeBonus) => activeBonus.id !== negativist.id),
              appliedBonuses: [...(item.appliedBonuses || []), negativist],
            }
          : item,
        ));
        appendGameHistory(setHistory, `Негативщик игрока ${players.find((item) => item.id === negativist.ownerPlayerId)?.name || 'участника'} сработал: колесо приколов ${player.name} содержало только негативные эффекты`);
      }
    }

    if (bonus.id === 'sputnik-vv') {
      const nextX = Math.max(0, gameEffectState.kinoVid26X - 1);
      setGameEffectState((current) => ({ ...current, kinoVid26X: Math.max(0, current.kinoVid26X - 1) }));
      setPlayers((current) => current.map((item) => item.id === player.id
        ? { ...item, appliedBonuses: [...(item.appliedBonuses || []), awardedBonus] }
        : item,
      ));
      appendGameHistory(setHistory, `${player.name} получил SputnikVV: KinoVid-26 уменьшен с ${gameEffectState.kinoVid26X} до ${nextX}`);
      window.alert(`KinoVid-26 почти излечили, теперь его значение ${nextX}`);
    } else if (bonus.id === 'cinephile') {
      setClockNow(Date.now());
      setPlayers((current) => current.map((item) => item.id === player.id
        ? { ...item, appliedBonuses: [...(item.appliedBonuses || []), awardedBonus] }
        : item,
      ));
      appendGameHistory(setHistory, `${player.name} получил Киноман: доступен дополнительный просмотр до конца дневного цикла GMT+5`);
      window.alert('Киноман: у вас доступен третий просмотр до конца дневного цикла GMT+5. Бросайте кубик ещё раз.');
    } else if (bonus.id === 'fast-pass') {
      const negative = (player.activeBonuses || []).filter((item) => item.category === 'negative');
      const canceled = negative[Math.floor(Math.random() * negative.length)];
      if (canceled) {
        setPlayers((current) => current.map((item) => item.id === player.id
          ? {
              ...item,
              activeBonuses: (item.activeBonuses || []).filter((activeBonus) => activeBonus.id !== canceled.id),
              appliedBonuses: [...(item.appliedBonuses || []), awardedBonus, canceled],
            }
          : item,
        ));
        appendGameHistory(setHistory, `${player.name}: Fast-pass сработал сразу и отменил активный негативный эффект «${canceled.title}»`);
        setEffectResult({
          title: bonus.title,
          message: `Отменён эффект «${canceled.title}».`,
          onContinue: continueAfterBonusWheel,
        });
        return;
      } else {
        setPlayers((current) => current.map((item) => item.id === player.id
          ? { ...item, activeBonuses: [...(item.activeBonuses || []), awardedBonus] }
          : item,
        ));
        appendGameHistory(setHistory, `${player.name} получил Fast-pass: он отменит следующий негативный эффект`);
      }
    } else if (bonus.id === 'leaky-pocket') {
      const positiveBonuses = (player.activeBonuses || []).filter((item) => item.category === 'positive');
      const insurance = (player.activeBonuses || []).find((item) => item.effectId === 'insurance');
      const lostBonus = positiveBonuses[Math.floor(Math.random() * positiveBonuses.length)];
      const activeInsurance = lostBonus ? insurance : undefined;
      const consumedIds = activeInsurance
        ? [awardedBonus.id, activeInsurance.id]
        : [awardedBonus.id, ...(lostBonus ? [lostBonus.id] : [])];
      setPlayers((current) => current.map((item) => item.id !== player.id
        ? item
        : {
            ...item,
            activeBonuses: (item.activeBonuses || []).filter((activeBonus) => !consumedIds.includes(activeBonus.id)),
            appliedBonuses: [...(item.appliedBonuses || []), awardedBonus, ...(activeInsurance ? [activeInsurance] : []), ...(lostBonus && !activeInsurance ? [lostBonus] : [])],
          },
      ));
      const outcome = activeInsurance
        ? lostBonus?.id === activeInsurance.id
          ? 'Страховка сгорела и защитила себя от потери'
          : `Страховка защитила положительный эффект «${lostBonus?.title || 'случайный эффект'}» и тоже сгорела`
        : lostBonus
          ? `потерян положительный эффект «${lostBonus.title}»`
          : 'положительных эффектов не было, потери нет';
      appendGameHistory(setHistory, `${player.name}: Дырявый карман сработал — ${outcome}`);
      setEffectResult({ title: bonus.title, message: outcome, onContinue: continueAfterBonusWheel });
      return;
    } else if (bonus.id === 'forgot-something') {
      const { destination: position, steps } = getPositionThreeCellsBack(player);
      setPlayers((current) => current.map((item) => item.id === player.id
        ? { ...item, ...position, appliedBonuses: [...(item.appliedBonuses || []), awardedBonus] }
        : item,
      ));
      const label = position.routePosition ? getRouteCellLabel(position.routePosition) : position.position;
      appendGameHistory(setHistory, `${player.name}: ход назад из-за эффекта «${bonus.title}». Шагов: ${steps}. Остановка: ${label}. Просмотр не назначен.`);
    } else if (['word-eater', 'kino-encyclopedia', 'adults-section', 'doesnt-add-up'].includes(bonus.id)) {
      setPlayers((current) => current.map((item) => item.id === player.id
        ? { ...item, activeBonuses: [...(item.activeBonuses || []), awardedBonus] }
        : item,
      ));
      appendGameHistory(setHistory, `${player.name} получил бонус «${bonus.title}»: он ждёт результата испытания`);
      setBonusChallenge({ playerId: player.id, bonus, awardedBonus });
      setBonusChallengeOpen(true);
      return;
    } else {
      setPlayers((current) => current.map((item) => item.id === player.id
        ? { ...item, activeBonuses: [...(item.activeBonuses || []), awardedBonus] }
        : item,
      ));
      appendGameHistory(setHistory, `${player.name} получил эффект «${bonus.title}»: ${bonus.description}`);
    }
    continueAfterBonusWheel(bonus.id === 'forgot-something' ? player.id : undefined);
  };

  const continueAfterBonusWheel = (movedPlayerId?: number) => {
    if (sharedWatch) {
      const [nextPlayerId, ...remainingBonusPlayerIds] = sharedWatch.bonusQueue;
      if (nextPlayerId !== undefined) {
        setSharedWatch({ ...sharedWatch, bonusQueue: remainingBonusPlayerIds });
        setBonusRoulette(createBonusRouletteRequest(nextPlayerId, sharedWatch.repeatSeriesPlayerIds?.includes(nextPlayerId)));
        setBonusRouletteOpen(true);
        setActive(nextPlayerId);
      } else {
        setSharedWatch(null);
        resumeNextCellRequest(movedPlayerId);
      }
    } else {
      resumeNextCellRequest(movedPlayerId);
    }
  };

  const applyPlayerBonus = (playerId: number, bonusId: string) => {
    const player = players.find((item) => item.id === playerId);
    const bonus = player?.activeBonuses?.find((item) => item.id === bonusId);
    if (!player || !bonus || bonus.targetPlayerId !== undefined || bonus.ownerPlayerId !== undefined) return;

    if (bonus.effectId === 'two-for-one') {
      setPlayers((current) => current.map((item) => item.id === playerId
        ? { ...item, activeBonuses: (item.activeBonuses || []).map((activeBonus) => activeBonus.id === bonusId ? { ...activeBonus, armed: true } : activeBonus) }
        : item,
      ));
      appendGameHistory(setHistory, `${player.name} подготовил эффект «${bonus.title}» к следующему просмотру сериала`);
      return;
    }
    if (bonus.category === 'trap') {
      const owner = players.find((item) => item.id === playerId);
      if (!owner) return;
      if (['sticky-slime', 'one-way-magnet', 'author-recommendation', 'old-tape', 'manipulator'].includes(bonus.effectId)) {
        setActive(playerId);
        setTrapPlacement({ ownerPlayerId: playerId, bonus, selectedCells: [], selectedTheme: '', error: '' });
        openSection('');
      } else {
        setTargetBonusRequest({ ownerPlayerId: playerId, bonus });
      }
      return;
    }
  };

  const confirmTargetedBonus = (details: {
    targetPlayerId: number;
    values?: [number, number];
    customTitle?: string;
    customImdbUrl?: string;
    targetBonusId?: string;
  }) => {
    if (!targetBonusRequest) return;
    const owner = players.find((item) => item.id === targetBonusRequest.ownerPlayerId);
    const target = players.find((item) => item.id === details.targetPlayerId);
    if (!owner || !target) return;
    const trap = targetBonusRequest.bonus;
    const stolenBonus = trap.effectId === 'thief-not-steal'
      ? target.activeBonuses?.find((item) => item.id === details.targetBonusId && canStealBonus(owner, item))
      : undefined;
    if (trap.effectId === 'thief-not-steal' && !stolenBonus) return;
    const fastPass = target.activeBonuses?.find((item) => item.effectId === 'fast-pass');
    if (fastPass) {
      setPlayers((current) => current.map((item) => item.id === owner.id
        ? {
            ...item,
            activeBonuses: (item.activeBonuses || []).filter((bonus) => bonus.id !== trap.id),
            appliedBonuses: [...(item.appliedBonuses || []), trap],
          }
        : item.id === target.id
          ? {
              ...item,
              activeBonuses: (item.activeBonuses || []).filter((bonus) => bonus.id !== fastPass.id),
              appliedBonuses: [...(item.appliedBonuses || []), fastPass],
            }
          : item,
      ));
      appendGameHistory(setHistory, `Fast-pass игрока ${target.name} сработал: отменил ловушку «${trap.title}», установленную игроком ${owner.name}`);
      setEffectResult({ title: fastPass.title, message: `Отменена ловушка «${trap.title}» игрока ${owner.name}.` });
      setTargetBonusRequest(null);
      return;
    }

    if (trap.effectId === 'pickpocket') {
      const positiveBonuses = (target.activeBonuses || []).filter((item) => item.category === 'positive');
      const insurance = positiveBonuses.length ? target.activeBonuses?.find((item) => item.effectId === 'insurance') : undefined;
      const lostBonus = positiveBonuses[Math.floor(Math.random() * positiveBonuses.length)];
      const removedIds = insurance
        ? [insurance.id]
        : lostBonus
          ? [lostBonus.id]
          : [];
      setPlayers((current) => current.map((item) => {
        if (item.id === owner.id) {
          return {
            ...item,
            activeBonuses: (item.activeBonuses || []).filter((bonus) => bonus.id !== trap.id),
            appliedBonuses: [...(item.appliedBonuses || []), trap],
          };
        }
        if (item.id === target.id) {
          return {
            ...item,
            activeBonuses: (item.activeBonuses || []).filter((bonus) => !removedIds.includes(bonus.id)),
            appliedBonuses: [...(item.appliedBonuses || []), ...(insurance ? [insurance] : []), ...(lostBonus && !insurance ? [lostBonus] : [])],
          };
        }
        return item;
      }));
      const outcome = insurance
        ? lostBonus?.id === insurance.id
          ? `Страховка игрока ${target.name} сгорела и помешала Карманнику украсть её`
          : `Страховка игрока ${target.name} сгорела и защитила эффект «${lostBonus?.title || 'положительный эффект'}» от кражи`
        : lostBonus
          ? `${target.name} потерял положительный эффект «${lostBonus.title}»`
          : `у ${target.name} не было положительных эффектов для потери`;
      appendGameHistory(setHistory, `Карманник игрока ${owner.name} сработал: ${outcome}`);
      setEffectResult({ title: trap.title, message: outcome });
      setTargetBonusRequest(null);
      return;
    }

    if (stolenBonus) {
      const insurance = stolenBonus.category === 'positive'
        ? target.activeBonuses?.find((item) => item.effectId === 'insurance')
        : undefined;
      setPlayers((current) => current.map((item) => {
        if (item.id === owner.id) {
          return {
            ...item,
            activeBonuses: [
              ...(item.activeBonuses || []).filter((bonus) => bonus.id !== trap.id),
              ...(!insurance ? [{ ...stolenBonus, source: 'transfer' as const, id: `${stolenBonus.id}-stolen-${Date.now()}`, receivedAt: new Date().toISOString() }] : []),
            ],
            appliedBonuses: [...(item.appliedBonuses || []), trap],
          };
        }
        if (item.id === target.id) {
          return {
            ...item,
            activeBonuses: (item.activeBonuses || []).filter((bonus) => insurance
              ? bonus.id !== insurance.id
              : bonus.id !== stolenBonus.id),
            appliedBonuses: [...(item.appliedBonuses || []), ...(insurance ? [insurance] : []), ...(insurance ? [] : [stolenBonus])],
          };
        }
        return item;
      }));
      const outcome = insurance
        ? `Страховка ${target.name} сгорела и предотвратила кражу «${stolenBonus.title}»`
        : `${owner.name} украл у ${target.name} эффект «${stolenBonus.title}»`;
      appendGameHistory(setHistory, `Жулик, не воруй сработал: ${outcome}`);
      setEffectResult({ title: trap.title, message: outcome });
      setTargetBonusRequest(null);
      return;
    }

    const targetedBonus: PlayerBonus = {
      ...trap,
      id: `${trap.effectId}-target-${target.id}-${Date.now()}`,
      effectId: trap.effectId,
      source: 'player',
      ownerPlayerId: owner.id,
      targetPlayerId: target.id,
      triggerValues: details.values,
      customTitle: details.customTitle,
      customImdbUrl: details.customImdbUrl,
      receivedAt: new Date().toISOString(),
    };
    setPlayers((current) => current.map((item) => {
      if (item.id === owner.id) {
        return {
          ...item,
          activeBonuses: (item.activeBonuses || []).filter((bonus) => bonus.id !== trap.id),
          appliedBonuses: [...(item.appliedBonuses || []), trap],
        };
      }
      if (item.id === target.id) return { ...item, activeBonuses: [...(item.activeBonuses || []), targetedBonus] };
      return item;
    }));
    appendGameHistory(setHistory, `${owner.name} установил ловушку «${trap.title}» на ${target.name}${details.values ? `: значения кубика ${details.values.join(' и ')}` : ''}${details.customTitle ? `: тайтл «${details.customTitle}»` : ''}`);
    if (details.values) {
      appendGameHistory(setHistory, `${target.name}: установлена «${trap.title}» от игрока ${owner.name}. Выбраны значения: ${details.values.join(' и ')}.`);
    }
    setTargetBonusRequest(null);
  };

  const confirmTrapPlacement = () => {
    if (!trapPlacement) return;
    const owner = players.find((player) => player.id === trapPlacement.ownerPlayerId);
    if (!owner) return;
    const effectId = trapPlacement.bonus.effectId as BoardTrap['effectId'];
    if (gameEffectState.boardTraps.some((trap) =>
      trapPlacement.selectedCells.includes(trap.cellKey) && conflictsWithBoardTrap(effectId, trap.effectId),
    )) {
      setTrapPlacement({ ...trapPlacement, error: 'На выбранной клетке уже есть несовместимая ловушка.' });
      return;
    }
    const now = new Date().toISOString();
    let themeOverride = trapPlacement.selectedTheme;
    if (effectId === 'author-recommendation' || effectId === 'old-tape') themeOverride = themeTrapPresets[effectId];
    const traps = trapPlacement.selectedCells.map((cellKey, index): BoardTrap => ({
      id: `${effectId}-${owner.id}-${Date.now()}-${index}`,
      effectId,
      cellKey,
      ownerPlayerId: owner.id,
      ...(themeOverride ? { themeOverride } : {}),
      placedAt: now,
    }));
    setGameEffectState((current) => ({ ...current, boardTraps: [...current.boardTraps, ...traps] }));
    setPlayers((current) => current.map((player) => player.id === owner.id
      ? {
          ...player,
          activeBonuses: (player.activeBonuses || []).filter((bonus) => bonus.id !== trapPlacement.bonus.id),
          appliedBonuses: [...(player.appliedBonuses || []), trapPlacement.bonus],
        }
      : player,
    ));
    appendGameHistory(setHistory, `${owner.name} установил «${trapPlacement.bonus.title}» на ${traps.map((trap) => `${trap.cellKey}${trap.themeOverride ? ` (${trap.themeOverride})` : ''}`).join(', ')}`);
    setTrapPlacement(null);
  };

  const cancelTrapPlacement = () => setTrapPlacement(null);

  const reset = () => {
    if (!window.confirm('Сбросить позиции всех игроков?')) return;
    setSharedWatch(null);
    setSharedWatchInvite(null);
    setQueuedCellRequests([]);
    setPlayers((current) =>
      current.map((player) => ({
        ...player,
        position: 0,
        branchId: undefined,
        branchKind: undefined,
        routePosition: undefined,
        penaltyRouteId: undefined,
        completedPenaltyRoutes: [],
      })),
    );
    appendGameHistory(setHistory, 'Игра сброшена');
  };

  const startNewGame = () => {
    if (!window.confirm('Начать новую игру? Позиции, просмотренные тайтлы, бонусы и вся история действий будут очищены.')) return;

    setPlayers((current) => current.map((player) => ({
      ...player,
      position: 0,
      branchId: undefined,
      branchKind: undefined,
      routePosition: undefined,
      penaltyRouteId: undefined,
      completedPenaltyRoutes: [],
      watchedMovies: [],
      nextRollDiceCount: undefined,
      nextRollBraked: undefined,
      nextRollModifier: undefined,
      nextRollModifiers: undefined,
      nextRollModifierLabels: undefined,
      activeBonuses: [],
      appliedBonuses: [],
      bonusWheelCounts: undefined,
    })));
    setHistory([]);
    setSharedWatch(null);
    setSharedWatchInvite(null);
    setQueuedCellRequests([]);
    setBranchChoice(null);
    setFilmRoulette(null);
    setFilmRouletteOpen(false);
    setDeferredCellRequest(null);
    setCellChoiceRequest(null);
    setCellChoiceOpen(false);
    setSpecialThemePrompt(null);
    setYoutubeRequest(null);
    setYoutubeReviewOpen(false);
    setYoutubeIntroOpen(false);
    setSkipContext(null);
    setPendingMovie(null);
    setReviewOpen(false);
    setBonusRoulette(null);
    setBonusRouletteOpen(false);
    setGameEffectState(initialGameEffectState);
    setBonusChallenge(null);
    setBonusChallengeOpen(false);
    setKinoVidRollPlayerId(null);
    setEffectResult(null);
    setTargetBonusRequest(null);
    setTrapPlacement(null);
    resetDiceRoll();
    setActive(players[0]?.id ?? 1);
    openSection('');
    setAdmin(false);
  };

  return (
    <div className={`app ${tab ? 'app--interior' : ''}`}>
      <GameHeader tab={tab} openSection={openSection} />
      <GameBoard
        players={players}
        boardTraps={gameEffectState.boardTraps}
        trapPlacementActive={Boolean(trapPlacement)}
        selectedTrapCells={trapPlacement?.selectedCells || []}
        active={active}
        isMoving={isMoving}
        specialSlide={specialSlide}
        specialSlideType={specialSlideType}
        slideFrom={slideFrom}
        slideProgress={slideProgress}
        isDragging={isMapDragging}
        onPlayerSelect={(player) => {
          setActive(player.id);
          openPlayer(player);
        }}
        onTrapCellSelect={(cellKey) => {
          setTrapPlacement((current) => {
            if (!current) return current;
            const existing = gameEffectState.boardTraps.some((trap) =>
              trap.cellKey === cellKey && conflictsWithBoardTrap(current.bonus.effectId, trap.effectId),
            );
            const occupants = players.some((player) => (player.routePosition ? `route:${player.routePosition}` : `board:${player.position}`) === cellKey);
            if (existing || occupants) return { ...current, error: 'Эту клетку нельзя выбрать: на ней уже есть ловушка или игрок.' };
            const id = cellKey.startsWith('board:') ? Number(cellKey.replace('board:', '')) : undefined;
            const specialRoute = cellKey.startsWith('route:') && routeCells.find((cell) => `route:${cell.id}` === cellKey)?.route !== 'long';
            const penaltyCell = cellKey.startsWith('route:') && routeCells.find((cell) => `route:${cell.id}` === cellKey)?.route === 'penalty';
            const difficultCell = cellKey.startsWith('route:') && routeCells.find((cell) => `route:${cell.id}` === cellKey)?.route === 'short';
            if (specialRoute || penaltyCell || difficultCell || (current.bonus.effectId === 'one-way-magnet' && id !== undefined && id >= 95)) return { ...current, error: 'Эффект нельзя установить на эту клетку.' };
            const selectedCells = current.selectedCells.includes(cellKey) ? current.selectedCells.filter((cell) => cell !== cellKey) : [...current.selectedCells, cellKey];
            if (current.bonus.effectId === 'sticky-slime' && selectedCells.length === 2) {
              const indices = selectedCells.map((cell) => Number(cell.match(/\d+/)?.[0]));
              if (!selectedCells.every((cell) => cell.startsWith('board:')) || Math.abs(indices[0] - indices[1]) !== 1) return { ...current, error: 'Липкую жижу нужно поставить на две соседние клетки основного поля.' };
            }
            if (current.bonus.effectId === 'one-way-magnet') {
              const nextRouteId = cellKey.startsWith('route:') ? cellKey.slice('route:'.length) : undefined;
              const nextBranch = nextRouteId && branchConfigs.find((branch) => branch.long.includes(nextRouteId));
              const nextRouteIndex = nextBranch && nextRouteId ? nextBranch.long.indexOf(nextRouteId) : -1;
              const tooClose = gameEffectState.boardTraps.some((trap) => {
                if (trap.effectId !== 'one-way-magnet') return false;
                if (cellKey.startsWith('board:') && trap.cellKey.startsWith('board:')) return Math.abs(Number(trap.cellKey.slice('board:'.length)) - (id || 0)) < 4;
                if (nextBranch && trap.cellKey.startsWith('route:')) {
                  const oldRouteId = trap.cellKey.slice('route:'.length);
                  if (!nextBranch.long.includes(oldRouteId)) return false;
                  return Math.abs(nextBranch.long.indexOf(oldRouteId) - nextRouteIndex) < 4;
                }
                return false;
              });
              if (tooClose) return { ...current, error: 'Магниты должны находиться минимум в четырёх клетках друг от друга.' };
            }
            return { ...current, selectedCells, error: '' };
          });
        }}
        onMouseDown={handleMapMouseDown}
        onMouseMove={handleMapMouseMove}
        onMouseUp={handleMapMouseUp}
      />
      {tab.startsWith('player/') && (
        <PlayerPage
          key={playerPage?.id ?? 'missing-player'}
          player={playerPage}
          players={players}
          history={history}
          onApplyBonus={applyPlayerBonus}
          onClose={() => openSection('')}
        />
      )}
      <GameActionButton
        showHoldOn={holdOnBlocksRoll && rollAction && !isMoving}
        showCinephile={hasCinephileToday && !isMoving && !holdOnBlocksRoll && !branchChoiceToOpen &&
          !activeBonusChallenge && !activeBonusRoulette && skipContext?.playerId !== active &&
          !activePendingMovie && !activeYoutubeRequest && !activeCellChoiceRequest && !activeFilmRoulette}
        icon={activeBonusChallenge || activeBonusRoulette ? '🎉' : activePendingMovie || activeFilmRoulette || activeYoutubeRequest || activeCellChoiceRequest ? '🎬' : '🎲'}
        onClick={() => {
          if (activeBonusChallenge) setBonusChallengeOpen(true);
          else if (activeBonusRoulette) setBonusRouletteOpen(true);
          else if (skipContext?.playerId === active) openDiceTray(isMoving, 1, 0, [6]);
          else if (activePendingMovie) setReviewOpen(true);
          else if (activeYoutubeRequest) setYoutubeReviewOpen(true);
          else if (activeFilmRoulette) setFilmRouletteOpen(true);
          else if (activeCellChoiceRequest) setCellChoiceOpen(true);
          else if (branchChoiceToOpen) {
            setActive(branchChoiceToOpen.playerId);
            setBranchChoice(branchChoiceToOpen);
          } else {
            const diceCountForRoll = activeDiceCount;
            const rollEffects = activePlayer
              ? getPlayerRollEffects(activePlayer, gameEffectState.kinoVid26X, diceCountForRoll, false)
              : { modifier: 0, sides: Array.from({ length: diceCountForRoll }, () => 6), consumedEffects: [] };
            openDiceTray(isMoving, diceCountForRoll, rollEffects.modifier, rollEffects.sides, rollEffects.consumedEffects);
          }
        }}
        disabled={isMoving || diceOpen || filmRouletteOpen || reviewOpen || cellChoiceOpen || youtubeReviewOpen || bonusRouletteOpen || Boolean(specialThemePrompt) || Boolean(activePendingMovie?.needsWatchIntro) || (holdOnBlocksRoll && rollAction)}
      >
        {activeBonusChallenge
          ? 'Бонус ждёт'
          : activeBonusRoulette
          ? 'Крутите барабан'
          : skipContext?.playerId === active
            ? 'Бросить кубик назад'
            : activePendingMovie
            ? 'Посмотрел?'
            : activeYoutubeRequest
              ? 'Посмотрел?'
              : activeCellChoiceRequest
                ? 'Выбрать параметры просмотра'
            : activeFilmRoulette
              ? activeFilmRoulette.selectedMovie
                ? 'Определиться с фильмом'
                : 'Выбрать тайтл'
              : branchChoiceToOpen
                ? 'Выбрать путь'
                : isMoving
                    ? 'Игрок делает ход…'
                    : 'Бросить кубик'}
      </GameActionButton>

      <DiceTray
        isOpen={diceOpen && (!holdOnBlocksRoll || diceRolling || diceReady)}
        isClosing={diceClosing}
        isRolling={diceRolling}
        isReady={diceReady}
        values={diceValues}
        count={diceCount}
        total={diceTotal}
        modifier={diceModifier}
        modifierLabel={diceModifierLabel}
        consumedEffects={[
          ...diceConsumedEffects,
          ...(diceReady && !skipContext && activePlayer
            ? [getTriggeredDisorientation(activePlayer, diceValues)?.title].filter((title): title is string => Boolean(title))
            : []),
        ]}
        sides={diceSides}
        isReverseMove={Boolean(skipContext)}
        disorientationValues={!skipContext ? activePlayer?.activeBonuses?.find(({ effectId, targetPlayerId }) =>
          effectId === 'disorientation' && targetPlayerId === activePlayer.id,
        )?.triggerValues : undefined}
        onClose={() => setDiceOpen(false)}
        onRoll={() => {
          if (holdOnActiveAt(Date.now())) return;
          const diceCountForRoll = skipContext ? 1 : activeDiceCount;
          const rollEffects = activePlayer
            ? getPlayerRollEffects(activePlayer, gameEffectState.kinoVid26X, diceCountForRoll, Boolean(skipContext))
            : { modifier: 0, modifierLabel: '', sides: Array.from({ length: diceCountForRoll }, () => 6), consumedBonuses: [], consumedEffects: [], appliedModifiers: [], hasAccountingMixup: false, isHardPath: false };
          rollDice(isMoving, diceCountForRoll, rollEffects.modifier, rollEffects.sides, rollEffects.modifierLabel, rollEffects.consumedEffects);
          if (!skipContext && activePlayer) {
            const consumedIds = rollEffects.consumedBonuses.map((bonus) => bonus.id);
            setPlayers((current) => current.map((player) => player.id === active
              ? {
                  ...player,
                  nextRollDiceCount: undefined,
                  nextRollBraked: undefined,
                  nextRollModifier: undefined,
                  nextRollModifiers: undefined,
                  nextRollModifierLabels: undefined,
                  activeBonuses: (player.activeBonuses || []).filter((bonus) => !consumedIds.includes(bonus.id)),
                  appliedBonuses: [...(player.appliedBonuses || []), ...rollEffects.consumedBonuses],
                }
              : player,
            ));
            rollEffects.consumedBonuses.forEach((bonus) => {
              const effectValue = rollEffects.appliedModifiers.find((entry) => 'bonusId' in entry && entry.bonusId === bonus.id)?.value ?? 0;
              const outcome = rollEffects.isHardPath
                ? 'не повлиял на бросок: сложный путь всегда использует D6 без модификаторов'
                : bonus.effectId === 'mighty-die'
                  ? `изменил кубики на ${rollEffects.sides.map((side) => `D${side}`).join(' + ')}`
                  : bonus.effectId === 'weak-cubes'
                    ? `изменил кубики на ${rollEffects.sides.map((side) => `D${side}`).join(' + ')}`
                    : `изменил модификатор броска на ${effectValue > 0 ? '+' : ''}${effectValue}`;
              appendGameHistory(setHistory, `${activePlayer.name}: эффект «${bonus.title}» сработал на следующем броске — ${outcome}`);
            });
            if (rollEffects.hasAccountingMixup) {
              appendGameHistory(setHistory, `${activePlayer.name}: «В бухгалтерии всё перепутали» перевернул знаки каждого модификатора перед сложением`);
            }
            if (rollEffects.consumedBonuses.some((bonus) => bonus.effectId === 'kinovid-26')) {
              setKinoVidRollPlayerId(activePlayer.id);
            }
          }
        }}
        onMove={() => {
          if (skipContext) {
            setFilmRouletteOpen(false);
            startPlayerMove({
              direction: 'backward',
              excludedMovieIds: skipContext.excludedMovieIds,
            });
            return;
          }
          startPlayerMove();
        }}
      />
      {activeFilmRoulette && filmRouletteOpen && (
        <FilmRoulette
          key={`${activeFilmRoulette.player.id}-${activeFilmRoulette.cellLabel}-${activeFilmRoulette.player.position}`}
          request={activeFilmRoulette}
          allowSkip={!activeFilmRoulette.player.activeBonuses?.some((bonus) => bonus.effectId === 'cant-refuse')}
          onClose={(sectors, excludedMovieIds) => {
            setFilmRoulette((current) => current
              && current.player.id === active
              ? { ...current, sectors, excludedMovieIds }
              : null);
            setFilmRouletteOpen(false);
          }}
          onSelectionChange={(movie, sectors, excludedMovieIds) => {
            setFilmRoulette((current) => current
              && current.player.id === active
              ? {
                  ...current,
                  sectors,
                  excludedMovieIds,
                  selectedMovie: movie || undefined,
                  luckWheelStarted: Boolean(movie) || current.luckWheelStarted,
                }
              : null);
          }}
          onSkip={(movie, excludedMovieIds) => {
            const request = activeFilmRoulette;
            if (!request) return;
            if (sharedWatch?.participantIds.includes(request.player.id)) {
              setSharedWatch((current) => current
                ? {
                    ...current,
                    movie,
                    reviewOrder: current.participantIds,
                    declinedPlayerIds: [...new Set([...current.declinedPlayerIds, request.player.id])],
                  }
                : current,
              );
            }
            startSkipMove(request.player.id, movie, excludedMovieIds);
          }}
          onReroll={(movie, reason) => {
            appendGameHistory(
              setHistory,
              `${activeFilmRoulette.player.name} запросил рерол ${movie.contentType === 'series' ? 'сериала' : 'фильма'} «${getRussianTitle(movie.title, movie.originalTitle)}»: ${reason}`,
            );
          }}
          onStartWatching={(movie: WheelMovie) => {
            const player = activeFilmRoulette.player;
            if (sharedWatch?.participantIds.includes(player.id)) {
              setSharedWatch((current) => current
                ? {
                    ...current,
                    movie,
                    reviewOrder: current.participantIds,
                    seriesDiceCount: activeFilmRoulette.seriesDiceCount || current.seriesDiceCount,
                    seriesMinutes: activeFilmRoulette.seriesMinutes ?? current.seriesMinutes,
                  }
                : current,
              );
            }
            setPendingMovie({
              playerId: player.id,
              movie,
              contentType: getContentType(movie.imdbId, movie.contentType),
              excludedMovieIds: activeFilmRoulette.excludedMovieIds || [],
              isPenalty: activeFilmRoulette.isPenalty,
              isFinalZone: activeFilmRoulette.isFinalZone,
              diceCountAfter: movie.contentType === 'series'
                ? (player.activeBonuses?.some((bonus) => bonus.effectId === 'serial-maniac') ? 1 : activeFilmRoulette.seriesDiceCount)
                : undefined,
              seriesForcedLong: movie.contentType === 'series' && Boolean(player.activeBonuses?.some((bonus) => bonus.effectId === 'serial-maniac')),
              seriesMinutes: activeFilmRoulette.seriesMinutes,
            });
            appendGameHistory(
              setHistory,
              `${player.name} начал просмотр ${movie.contentType === 'series' ? 'сериала' : 'фильма'} «${getRussianTitle(movie.title, movie.originalTitle)}»`,
            );
            setFilmRoulette(null);
            setFilmRouletteOpen(false);
          }}
        />
      )}
      {activeCellChoiceRequest && cellChoiceOpen && <CellContentChoiceModal
        request={activeCellChoiceRequest}
        watchedSeries={uniqueWatchedSeries((players.find((player) => player.id === activeCellChoiceRequest.player.id)?.watchedMovies
          || activeCellChoiceRequest.player.watchedMovies
          || []).filter(isWatchedSeries))}
        onClose={() => setCellChoiceOpen(false)}
        onConfirm={confirmCellChoice}
      />}
      {specialThemePrompt && specialThemePrompt.player.id === active && <SpecialThemePromptModal
        theme={specialThemePrompt.theme}
        mode={specialThemePrompt.specialThemeFlow === 'letter' ? 'letter' : 'imdb'}
        onClose={() => setSpecialThemePrompt(null)}
        onSubmit={submitSpecialThemeTitle}
      />}
      {youtubeIntroOpen && youtubeRequest && <div className="film-roulette-overlay" role="dialog" aria-modal="true">
        <section className="film-result youtube-intro">
          <div className="film-result__topline"><p>КЛЕТКА {youtubeRequest.cellLabel}</p></div>
          <h1>{youtubeRequest.theme}</h1>
          <p>Выбери видео по тематике на любом удобном ресурсе, когда будешь отмечаться о просмотре — нужно будет вставить ссылку на видео (можно несколько). Хорошего просмотра!</p>
          <button className="gold-primary-action" type="button" onClick={() => setYoutubeIntroOpen(false)}>Перейти к просмотру</button>
        </section>
      </div>}
      {activePendingMovie && reviewOpen && (
      <FilmReviewModal
          movie={activePendingMovie.movie}
          contentType={getContentType(
            activePendingMovie.movie.imdbId,
            activePendingMovie.contentType || activePendingMovie.movie.contentType,
          )}
          allowLongDurationChoice={
            !activePendingMovie.isPenalty && !activePendingMovie.isFinalZone && !activePendingMovie.diceCountAfter && !activePendingMovie.movie.duration && players.find((player) => player.id === activePendingMovie.playerId)?.branchKind !== 'short'
          }
          allowSkip={!activePendingMovie.isPenalty && !players.find((player) => player.id === activePendingMovie.playerId)?.activeBonuses?.some((bonus) => bonus.effectId === 'cant-refuse')}
          viewingEffects={pendingMovieEffects}
          seriesMinutes={pendingSeriesMinutes}
          onClose={() => setReviewOpen(false)}
          onNotWatched={() => {
            if (!activePendingMovie) return;
            startSkipMove(
              activePendingMovie.playerId,
              activePendingMovie.movie,
              activePendingMovie.excludedMovieIds || [],
            );
          }}
          onSubmit={submitMovieReview}
        />
      )}
      {activePendingMovie?.needsWatchIntro && !reviewOpen && (
        <WatchTitleIntro
          movie={activePendingMovie.movie}
          viewingEffects={pendingMovieEffects}
          seriesMinutes={activePendingMovie.contentType === 'series' ? pendingSeriesMinutes : undefined}
          label={activePendingMovie.ownTitle ? 'Что ж, посмотрим' : undefined}
          onContinue={() => {
            setPendingMovie((current) => current && current.playerId === active
              ? { ...current, needsWatchIntro: false }
              : current);
            if (!activePendingMovie.ownTitle) setReviewOpen(true);
          }}
        />
      )}
      {activeYoutubeRequest && youtubeReviewOpen && <YoutubeReviewModal
        theme={activeYoutubeRequest.theme}
        allowLongDurationChoice={!activeYoutubeRequest.isPenalty && !activeYoutubeRequest.isFinalZone &&
          !usesFinalZoneRules(activeYoutubeRequest.player) && activeYoutubeRequest.player.branchKind !== 'short'}
        onClose={() => setYoutubeReviewOpen(false)}
        onSkip={activeYoutubeRequest.isPenalty ? undefined : () => {
          const { player, theme } = activeYoutubeRequest;
          startSkipMove(player.id, {
            imdbId: '',
            title: theme,
            originalTitle: theme,
            year: null,
            imdbRating: null,
            kinopoiskRating: null,
          }, [], true);
        }}
        onSubmit={(links, rating, review, longerThanTwoHoursThirty) => {
          const player = activeYoutubeRequest.player;
          const entry: WatchedMovie = {
            imdbId: '',
            title: activeYoutubeRequest.theme,
            year: new Date().getFullYear(),
            imdbRating: null,
            kinopoiskRating: null,
            contentType: 'youtube',
            links,
            rating,
            review,
            watchedAt: new Date().toISOString(),
          };
          setPlayers((current) => current.map((item) => item.id === player.id
            ? {
                ...item,
                watchedMovies: [...(item.watchedMovies || []), entry],
                nextRollDiceCount: longerThanTwoHoursThirty ? 2 as const : 1 as const,
              }
            : item,
          ));
          appendGameHistory(setHistory, `${player.name} посмотрел видео по теме «${activeYoutubeRequest.theme}» (${links.join(', ')}), оценка ${rating}/5: ${review}`);
          setYoutubeRequest(null);
          setYoutubeReviewOpen(false);
          setBonusRoulette(createBonusRouletteRequest(player.id));
          setBonusRouletteOpen(true);
        }}
      />}
      {activeBonusRoulette && bonusRouletteOpen && (
        <BonusRoulette
          request={activeBonusRoulette}
          playerName={players.find((item) => item.id === activeBonusRoulette.playerId)?.name || 'Игрок'}
          kinoVidX={gameEffectState.kinoVid26X}
          onClose={(sectors) => {
            setBonusRoulette((current) => current
              ? { ...current, sectors }
              : null);
            setBonusRouletteOpen(false);
          }}
          onAward={awardBonus}
        />
      )}
      {targetBonusRequest && <BonusTargetModal
        owner={players.find((player) => player.id === targetBonusRequest.ownerPlayerId)!}
        bonus={targetBonusRequest.bonus}
        players={players}
        onCancel={() => setTargetBonusRequest(null)}
        onConfirm={confirmTargetedBonus}
      />}
      {trapPlacement && <TrapPlacementPanel
        bonus={trapPlacement.bonus}
        selectedCells={trapPlacement.selectedCells}
        requiredCells={trapPlacement.bonus.effectId === 'sticky-slime' ? 2 : 1}
        error={trapPlacement.error}
        themeOptions={[...new Set([
          ...Object.values(cellRules).map((rule) => rule.theme),
          ...boardCells.map((cell) => cell.theme).filter((theme): theme is string => Boolean(theme)),
          ...routeCells.map((cell) => cell.theme).filter((theme): theme is string => Boolean(theme)),
        ])]}
        selectedTheme={trapPlacement.selectedTheme}
        onThemeChange={(selectedTheme) => setTrapPlacement((current) =>
          current ? { ...current, selectedTheme } : current,
        )}
        onConfirm={confirmTrapPlacement}
        onCancel={cancelTrapPlacement}
      />}
      {bonusChallenge && bonusChallenge.playerId === active && bonusChallengeOpen && <BonusChallengeModal
        bonus={bonusChallenge.bonus}
        onClose={() => setBonusChallengeOpen(false)}
        onComplete={(result, modifier) => {
          const player = players.find((item) => item.id === bonusChallenge.playerId);
          if (!player) return;
          const appliedBonus = bonusChallenge.awardedBonus;
          setPlayers((current) => current.map((item) => item.id === player.id
            ? {
                ...item,
                activeBonuses: (item.activeBonuses || []).filter((activeBonus) => activeBonus.id !== appliedBonus.id),
                nextRollModifiers: [...(item.nextRollModifiers || []), modifier],
                nextRollModifierLabels: [...(item.nextRollModifierLabels || []), bonusChallenge.bonus.title],
                appliedBonuses: [...(item.appliedBonuses || []), appliedBonus],
              }
            : item,
          ));
          appendGameHistory(setHistory, `${player.name}: эффект «${bonusChallenge.bonus.title}» завершён (${result}), к следующему броску применено ${modifier > 0 ? '+' : ''}${modifier}`);
          setBonusChallenge(null);
          setBonusChallengeOpen(false);
          continueAfterBonusWheel();
        }}
      />}
      {sharedWatchInvite && <SharedWatchInviteModal
        joining={sharedWatchInvite.joinExistingSession}
        hostNames={sharedWatchInvite.hostPlayerIds.map((playerId) =>
          players.find((player) => player.id === playerId)?.name || 'Участник',
        )}
        onChoose={respondToSharedWatchInvite}
      />}
      {effectResult && (
        <EffectResultModal
          title={effectResult.title}
          message={effectResult.message}
          d8={effectResult.d8}
          onContinue={() => {
            setEffectResult(null);
            effectResult.onContinue?.();
          }}
        />
      )}
      <div className="floating-actions">
        <button
          className="action-button"
          title="Сбросить позиции"
          onClick={reset}
        >
          <RotateCcw />
        </button>
        <button
          className="action-button"
          title="Админ-панель"
          onClick={() => setAdmin(true)}
        >
          <Shield />
        </button>
      </div>
      <AdminPanel
        admin={admin}
        setAdmin={setAdmin}
        players={players}
        movies={movies}
        cells={cells}
        history={history}
        newName={newName}
        setNewName={setNewName}
        addPlayer={addPlayer}
        removePlayer={removePlayer}
        movePlayerFromAdmin={movePlayerFromAdmin}
        newTitle={newTitle}
        setNewTitle={setNewTitle}
        newGenre={newGenre}
        setNewGenre={setNewGenre}
        addMovie={addMovie}
        removeMovie={removeMovie}
        selectedCellNumber={selectedCellNumber}
        setSelectedCellNumber={setSelectedCellNumber}
        selectedCellGenre={selectedCellGenre}
        setSelectedCellGenre={setSelectedCellGenre}
        updateCellGenre={updateCellGenre}
        onCustomizeFirstPlayer={(name, color, icon) => {
          const firstPlayer = players[0];
          if (!firstPlayer) return;
          setPlayers((current) => current.map((player) =>
            player.id === firstPlayer.id
              ? { ...player, name, color, icon }
              : player,
          ));
        }}
        onStartNewGame={startNewGame}
        newGameDisabled={isMoving}
      />
      <GameInfoModal
        tab={tab}
        onClose={() => openSection('')}
        players={players}
        history={history}
      />
      <BranchChoiceModal
        branchChoice={branchChoiceToOpen}
        players={players}
        onChoose={handleBranchRouteChoice}
      />
    </div>
  );
}
