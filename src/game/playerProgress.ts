import {
  branchConfigs,
  penaltyConfigs,
  getRouteCellLabel,
  type Player,
} from './model.ts';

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

export function getPlayerProgressLabel(player: Player) {
  return player.routePosition
    ? getRouteCellLabel(player.routePosition)
    : `Клетка ${player.position}`;
}
