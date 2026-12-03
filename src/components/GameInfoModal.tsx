import { X } from 'lucide-react';
import type { Player } from '../game/model';
import type { GameHistoryEntry } from '../game/history';
import { getPlayerProgressLabel, getPlayerRank, getRaceProgress } from '../game/playerProgress';
import { gameBonuses } from '../game/bonuses';
import { EffectCards } from './EffectCards';
import { RulesContent } from './RulesContent';

type GameInfoModalProps = {
  tab: string;
  onClose: () => void;
  players: Player[];
  history: GameHistoryEntry[];
};

const informationTabs = ['effects', 'rules', 'players'];
const informationTitles: Record<string, string> = {
  effects: 'Эффекты',
  rules: 'Правила',
  players: 'Игроки',
};

export function GameInfoModal({
  tab,
  onClose,
  players,
  history,
}: GameInfoModalProps) {
  if (!informationTabs.includes(tab) && tab !== 'statistics') return null;

  const title = informationTitles[tab] ?? 'Статистика игры';
  const showStatistics = tab === 'statistics';
  const rankedPlayers = players
    .slice()
    .sort((left, right) =>
      getRaceProgress(right) - getRaceProgress(left) || left.id - right.id,
    );

  const getPlayerStats = (player: Player) => {
    const playerHistory = history.filter((entry) =>
      entry.message.startsWith(`${player.name} `) || entry.message.startsWith(`${player.name}:`),
    );
    const diceRolls = playerHistory.filter((entry) => entry.type === 'dice-roll');
    const rollResults = diceRolls.map((entry) =>
      (entry.diceValues || []).reduce((sum, value) => sum + value, 0),
    );
    const watchedMovies = (player.watchedMovies || []).filter((movie) =>
      !movie.skipped && movie.rating !== undefined && Boolean(movie.review?.trim()),
    );
    const skippedMovies = (player.watchedMovies || []).filter((movie) => movie.skipped);
    const bonuses = [
      ...(player.activeBonuses || []),
      ...(player.appliedBonuses || []),
    ];
    const uniqueBonuses = [...new Map(bonuses.map((bonus) => [bonus.id, bonus])).values()];
    const inferredWheelCounts = {
      positive: uniqueBonuses.filter((bonus) => bonus.category === 'positive' && gameBonuses.some((entry) => entry.id === bonus.effectId)).length,
      neutral: uniqueBonuses.filter((bonus) => bonus.category === 'neutral' && gameBonuses.some((entry) => entry.id === bonus.effectId)).length,
      negative: uniqueBonuses.filter((bonus) => bonus.category === 'negative' && gameBonuses.some((entry) => entry.id === bonus.effectId)).length,
      trap: uniqueBonuses.filter((bonus) => bonus.category === 'trap' && gameBonuses.some((entry) => entry.id === bonus.effectId) && (!bonus.targetPlayerId || bonus.targetPlayerId === player.id)).length,
    };
    const bonusWheelCounts = {
      positive: player.bonusWheelCounts?.positive ?? inferredWheelCounts.positive,
      neutral: player.bonusWheelCounts?.neutral ?? inferredWheelCounts.neutral,
      negative: player.bonusWheelCounts?.negative ?? inferredWheelCounts.negative,
      trap: player.bonusWheelCounts?.trap ?? inferredWheelCounts.trap,
    };
    const trapCount = history.filter(({ message }) => {
      const appliedToPlayer = (
        message.includes(' установил ловушку «') &&
        (message.endsWith(` на ${player.name}`) || message.includes(` на ${player.name}:`))
      ) || (
        message.startsWith(`Fast-pass игрока ${player.name} сработал: отменил ловушку`)
      );
      const pocketpickingOutcome = message.slice(message.indexOf(' сработал: ') + ' сработал: '.length);
      const pocketpickingPlayer = message.startsWith('Карманник игрока ')
        && (pocketpickingOutcome.startsWith(`Страховка игрока ${player.name} `)
          || pocketpickingOutcome.startsWith(`${player.name} потерял`)
          || pocketpickingOutcome.startsWith(`у ${player.name} не было`));
      const thiefTargetedPlayer = message.startsWith('Жулик, не воруй сработал:')
        && (message.includes(` украл у ${player.name} `) || message.startsWith(`Жулик, не воруй сработал: Страховка ${player.name} `));
      const playerCaughtCellTrap = (message.startsWith(`${player.name} `) || message.startsWith(`${player.name}:`))
        && (message.includes(' попал под магнит игрока ')
          || message.includes(' наступил на липкую жижу игрока ')
          || message.includes(' активировал ловушку «'));
      return appliedToPlayer || pocketpickingPlayer || thiefTargetedPlayer || playerCaughtCellTrap;
    }).length;

    return {
      watchedCount: watchedMovies.length,
      skippedCount: skippedMovies.length,
      rerollCount: playerHistory.filter((entry) =>
        entry.message.includes(' запросил рерол '),
      ).length,
      rollCount: diceRolls.length,
      averageRoll: rollResults.length
        ? rollResults.reduce((sum, value) => sum + value, 0) / rollResults.length
        : null,
      bonusCounts: {
        ...bonusWheelCounts,
      },
      trapCount,
    };
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className={`modal info-modal ${showStatistics ? 'statistics-modal' : tab === 'effects' ? 'effects-modal' : tab === 'rules' ? 'rules-modal' : ''}`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <h2>{title}</h2>
          <button className="player-profile__close" onClick={onClose} aria-label="Закрыть">
            <X />
          </button>
        </div>
        {showStatistics ? (
          <div className="statistics-table-wrap">
            <table className="statistics-table">
              <thead>
                <tr>
                  <th scope="col">Позиция</th>
                  <th scope="col">Маркер</th>
                  <th scope="col">Игрок</th>
                  <th scope="col">Прогресс</th>
                  <th scope="col">Просмотрено</th>
                  <th scope="col">Пропущено</th>
                  <th scope="col">Рерол</th>
                  <th scope="col">Броски</th>
                  <th scope="col">Ср. бросок</th>
                  <th scope="col">Бонусы по типам</th>
                  <th scope="col">Ловушки (попался)</th>
                </tr>
              </thead>
              <tbody>
                {rankedPlayers.map((player) => {
                  const stats = getPlayerStats(player);
                  const playerIndex = players.findIndex((item) => item.id === player.id);
                  return (
                    <tr key={player.id}>
                      <td className="statistics-table__rank">
                        {getPlayerRank(player, players)}
                      </td>
                      <td>
                        <span
                          className="statistics-player-marker"
                          style={{ '--marker-color': player.color } as React.CSSProperties}
                          role="img"
                          aria-label={`Маркер игрока ${player.name}`}
                        >
                          <svg viewBox="0 0 100 130" aria-hidden="true">
                            <path d="M50 126 C43 113 12 75 7 53 C1 25 21 4 50 4 C79 4 99 25 93 53 C88 75 57 113 50 126 Z" />
                          </svg>
                          <span>
                            {player.icon ? (
                              <img
                                src={`/playerIcons/${player.icon.includes('.')
                                  ? player.icon
                                  : `${player.icon}.svg`}`}
                                alt=""
                              />
                            ) : (
                              ['★', '◆', '☾', '✦', '♛', '⚡'][playerIndex % 6]
                            )}
                          </span>
                        </span>
                      </td>
                      <th scope="row" className="statistics-table__player">
                        {player.name}
                      </th>
                      <td>{getPlayerProgressLabel(player)}</td>
                      <td>{stats.watchedCount}</td>
                      <td>{stats.skippedCount}</td>
                      <td>{stats.rerollCount}</td>
                      <td>{stats.rollCount}</td>
                      <td>{stats.averageRoll === null ? '—' : stats.averageRoll.toFixed(1)}</td>
                      <td>
                        <div className="statistics-bonus-counts" aria-label="Полученные бонусы по типам">
                          <span className="statistics-bonus-count statistics-bonus-count--positive" title="Положительные">
                            {stats.bonusCounts.positive}
                          </span>
                          <span className="statistics-bonus-count statistics-bonus-count--neutral" title="Нейтральные">
                            {stats.bonusCounts.neutral}
                          </span>
                          <span className="statistics-bonus-count statistics-bonus-count--negative" title="Отрицательные">
                            {stats.bonusCounts.negative}
                          </span>
                          <span className="statistics-bonus-count statistics-bonus-count--trap" title="Ловушки, выпавшие из колеса приколов">
                            {stats.bonusCounts.trap}
                          </span>
                        </div>
                      </td>
                      <td>
                        <strong className="statistics-traps-count" title="Активные и уже сработавшие ловушки игрока">
                          {stats.trapCount}
                        </strong>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="statistics-table__legend">
              Бонусы по типам: <span>положительные</span> · <span>нейтральные</span> · <span>отрицательные</span> · <span>ловушки из колеса приколов</span>.
              <small> Просмотр засчитывается при наличии оценки и отзыва. Среднее считается по результатам принятых бросков. В ловушках считаются эффекты, применённые к игроку, и срабатывания ловушек на клетках.</small>
            </p>
          </div>
        ) : tab === 'effects' ? (
          <div className="statistics-content">
            <EffectCards />
          </div>
        ) : tab === 'rules' ? (
          <div className="statistics-content">
            <RulesContent />
          </div>
        ) : (
          <div className="statistics-content">
            <p>Раздел игроков — наполнение добавим позже.</p>
          </div>
        )}
      </div>
    </div>
  );
}
