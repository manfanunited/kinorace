import {
  branchConfigs,
  penaltyConfigs,
  getRouteCellLabel,
  type Player,
  type WatchedMovie,
} from './model.ts';
import { getCatalogueDisplayNames } from './wheelMovies.ts';

export function getRaceProgress(player: Player) {
  if (player.routePosition && player.branchId && player.branchKind) {
    const branch = branchConfigs.find((item) => item.entry === player.branchId);
    if (branch && player.branchKind !== 'normal') {
      const route = player.branchKind === 'long' ? branch.long : branch.short;
      const index = route.indexOf(player.routePosition);

      if (index >= 0) {
        return branch.entry +
          ((index + 1) / (route.length + 1)) *
          (branch.checkpoint - branch.entry);
      }
    }
  }

  if (player.routePosition && player.penaltyRouteId) {
    const penalty = penaltyConfigs.find(
      (item) => item.id === player.penaltyRouteId,
    );
    const index = penalty?.route.indexOf(player.routePosition) ?? -1;

    if (penalty && index >= 0) {
      return penalty.entry +
        ((index + 1) / (penalty.route.length + 1)) *
        (penalty.exit - penalty.entry);
    }
  }

  return player.position;
}

export function getPlayerRank(player: Player, players: Player[]) {
  const progressValues = [...new Set(players.map(getRaceProgress))]
    .sort((left, right) => right - left);

  return progressValues.indexOf(getRaceProgress(player)) + 1;
}

export function getFirstRankedUnwatchedMovie(
  player: Player,
  players: Player[],
  watchedMovies: (id: number) => WatchedMovie[],
) {
  const isMovie = (movie: WatchedMovie) => !movie.skipped && movie.contentType !== 'series' && movie.contentType !== 'youtube';
  const watched = watchedMovies(player.id).filter(isMovie);
  const titleKey = (movie: WatchedMovie) => getCatalogueDisplayNames(movie.title).title
    .normalize('NFC').trim().toLocaleLowerCase('ru-RU').replace(/ё/g, 'е');
  const standings = players.map((candidate) => candidate.id === player.id ? player : candidate);
  const startingRank = getPlayerRank(player, standings) === 1 ? 2 : 1;
  const ranked = players.filter((candidate) => candidate.id !== player.id)
    .map((candidate) => ({ id: candidate.id, rank: getPlayerRank(candidate, standings) }))
    .sort((left, right) => left.rank - right.rank || left.id - right.id);
  const initial = ranked.find((candidate) => candidate.rank === startingRank);
  const candidates = [...(initial ? [initial] : []), ...ranked.filter(({ rank }) => rank >= 3)];

  for (const candidate of candidates) {
    const first = watchedMovies(candidate.id).find(isMovie);
    if (first && !watched.some((movie) =>
      movie.imdbId && first.imdbId
        ? movie.imdbId === first.imdbId
        : (!movie.year || !first.year || movie.year === first.year) && titleKey(movie) === titleKey(first),
    )) return first;
  }
}

export function getPlayerProgressLabel(player: Player) {
  return player.routePosition
    ? getRouteCellLabel(player.routePosition)
    : `Клетка ${player.position}`;
}
