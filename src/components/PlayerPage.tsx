import { useState } from 'react';
import { ArrowUp, X } from 'lucide-react';
import {
  boardCells,
  routeCells,
  type Player,
  type PlayerBonus,
} from '../game/model';
import { formatGameHistoryTime, type GameHistoryEntry } from '../game/history';
import { getPlayerRank } from '../game/playerProgress';
import { getMoviePosterUrl } from '../game/wheelMovies';

type PlayerPageProps = {
  player?: Player | null;
  players: Player[];
  history: GameHistoryEntry[];
  onClose: () => void;
  onEditMarker?: () => void;
  onApplyBonus?: (playerId: number, bonusId: string) => void;
};

type ProfileTab = 'history' | 'effects';

const sourceLabels = {
  wheel: 'Из колеса',
  player: 'От другого игрока',
  'cell-trap': 'С клетки-ловушки',
  admin: 'От администратора',
};

const categoryLabels = {
  positive: 'Положительный',
  neutral: 'Нейтральный',
  negative: 'Негативный',
  trap: 'Ловушка',
};

function EffectSourceBadge({ bonus }: { bonus: PlayerBonus }) {
  const source = bonus.source ?? (bonus.effectId === 'sticky-slime-penalty' || bonus.targetCell
    ? 'cell-trap'
    : bonus.ownerPlayerId !== undefined || bonus.targetPlayerId !== undefined ? 'player' : 'wheel');
  if (source === 'transfer') return null;
  return <span className={`player-profile__effect-source player-profile__effect-source--${source}`}>{sourceLabels[source]}</span>;
}

const dicePipPositions: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function getHistoryForPlayer(history: GameHistoryEntry[], player: Player) {
  const entries = history.filter((entry) => entry.playerId !== undefined ? entry.playerId === player.id
    : entry.message.startsWith(`${player.name} `) || entry.message.startsWith(`${player.name}:`)).reverse();
  const skipTurns = new Set(entries.filter(({ type }) => type === 'title-skip').map(({ createdAt }) => createdAt));
  const orderInSkipTurn = (entry: GameHistoryEntry) => entry.type === 'title-skip' ? 0 : entry.type === 'dice-roll' ? 1 : 2;
  return entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt) ||
    (skipTurns.has(a.createdAt) ? orderInSkipTurn(a) - orderInSkipTurn(b) : 0));
}

function getCurrentCellLabel(player: Player) {
  if (!player.routePosition) return String(player.position);
  return '';
}

function getCurrentCellColor(player: Player) {
  if (player.routePosition) {
    const route = routeCells.find((cell) => cell.id === player.routePosition)?.route;
    if (route === 'long') return '#03b329';
    if (route === 'short') return '#da1d1d';
    if (route === 'penalty') return '#e0bb02';
  }

  return boardCells.find((cell) => cell.id === player.position)
    ? '#f16625'
    : player.color;
}

function getCurrentCellAriaLabel(player: Player) {
  if (!player.routePosition) return `Клетка ${player.position}`;
  const route = routeCells.find((cell) => cell.id === player.routePosition)?.route;
  if (route === 'long') return 'Клетка лёгкого маршрута';
  if (route === 'short') return 'Клетка сложного маршрута';
  if (route === 'penalty') return 'Клетка штрафного пути';
  return 'Клетка дополнительного маршрута';
}

export function PlayerPage({
  player,
  players,
  history,
  onClose,
  onEditMarker,
  onApplyBonus,
}: PlayerPageProps) {
  const renderHistoryMessage = (message: string) => message.split(/(https?:\/\/[^\s,)]+)/g).map((part, index) =>
    /^https?:\/\//.test(part)
      ? <a href={part} target="_blank" rel="noreferrer" key={`${part}-${index}`}>{part}</a>
      : part,
  );
  const [activeTab, setActiveTab] = useState<ProfileTab>('history');
  const playerHistory = player ? getHistoryForPlayer(history, player) : [];

  return (
    <div className="player-profile-backdrop" onMouseDown={onClose}>
      <aside
        className="player-profile"
        role="dialog"
        aria-modal="true"
        aria-label={player ? `Профиль игрока ${player.name}` : 'Профиль игрока'}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="player-profile__topline">
          <h2>Профиль игрока</h2>
          {onEditMarker && (
            <button
              className="header-nav-button player-profile__edit"
              type="button"
              onClick={onEditMarker}
            >
              Изменить маркер
            </button>
          )}
          <button
            className="player-profile__close"
            type="button"
            aria-label="Закрыть профиль"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>

        {player ? (
          <>
            <header className="player-profile__header">
              <div
                className="player-profile__cell"
                style={{ backgroundColor: getCurrentCellColor(player) }}
                aria-label={getCurrentCellAriaLabel(player)}
              >
                {getCurrentCellLabel(player)}
              </div>
              <div className="player-profile__identity">
                <h1>{player.name}</h1>
                <p>
                  Текущее место в гонке: {getPlayerRank(player, players)} из {players.length}
                </p>
              </div>
            </header>

            <div className="player-profile__body">
              <section className="player-profile__movies">
                <h3>Просмотренные тайтлы</h3>
                {player.watchedMovies?.length ? (
                  <ol className="player-profile__watched-list">
                    {player.watchedMovies.map((movie, index) => (
                      <li key={`${movie.imdbId}-${movie.watchedAt}`}>
                        <div className="player-profile__watched-heading">
                          <div className="player-profile__watched-copy">
                            <strong>{index + 1}. {movie.title}{movie.year ? ` (${movie.year})` : ''}</strong>
                            {movie.contentType !== 'youtube' && <span>Продолжительность: {movie.duration || '—'}</span>}
                            {movie.skipped ? (
                              <span>Пропущен, засчитан как просмотр</span>
                            ) : (
                              <span>Оценка игрока: {movie.rating?.toFixed(1) || '—'} / 5</span>
                            )}
                          </div>
                          {movie.imdbId && <img
                            className="player-profile__watched-poster"
                            src={getMoviePosterUrl(movie)}
                            loading="lazy"
                            alt={`Постер фильма «${movie.title}»`}
                            onError={(event) => { event.currentTarget.style.display = 'none'; }}
                          />}
                        </div>
                        {movie.links?.map((link) => <a
                          className="player-profile__video-link"
                          href={link}
                          key={link}
                          target="_blank"
                          rel="noreferrer"
                        >{link}</a>)}
                        {movie.sourceUrl && <a
                          className="player-profile__video-link"
                          href={movie.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                        >Открыть источник тайтла</a>}
                        {movie.review && <p>{movie.review}</p>}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="player-profile__empty">
                    Игрок ещё не добавил просмотренные фильмы.
                  </p>
                )}
              </section>

              <section className="player-profile__activity">
                <div
                  className="player-profile__tabs"
                  role="tablist"
                  aria-label="Разделы профиля"
                >
                  <button
                    id="profile-history-tab"
                    className={activeTab === 'history' ? 'is-active' : ''}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'history'}
                    aria-controls="profile-history-panel"
                    onClick={() => setActiveTab('history')}
                  >
                    История действий
                  </button>
                  <button
                    id="profile-effects-tab"
                    className={activeTab === 'effects' ? 'is-active' : ''}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'effects'}
                    aria-controls="profile-effects-panel"
                    onClick={() => setActiveTab('effects')}
                  >
                    Действующие эффекты
                  </button>
                </div>

                {activeTab === 'history' ? (
                  <div
                    id="profile-history-panel"
                    className="player-profile__tab-panel"
                    role="tabpanel"
                    aria-labelledby="profile-history-tab"
                  >
                    {playerHistory.length > 0 ? (
                      <div className="player-profile__history-flow">
                        {playerHistory.map((entry, index) => (
                          <div
                            className={`player-profile__history-node ${entry.type === 'dice-roll'
                              ? 'player-profile__history-node--dice'
                              : ''}`}
                            key={`${entry.createdAt}-${index}`}
                          >
                            {entry.type === 'dice-roll' ? (
                              <div className="player-profile__dice-roll">
                                <div className="player-profile__dice-list">
                                  {entry.diceValues?.map((value, dieIndex) => (
                                    <div
                                      className="player-profile__die-face"
                                      key={`${entry.createdAt}-${dieIndex}`}
                                      role="img"
                                      aria-label={`Выпало ${value}`}
                                    >
                                      {Array.from({ length: 9 }, (_, pipIndex) => (
                                        <span
                                          className={dicePipPositions[value]?.includes(pipIndex)
                                            ? 'is-visible'
                                            : ''}
                                          key={pipIndex}
                                        />
                                      ))}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ) : (
                              <p>{renderHistoryMessage(entry.message)}</p>
                            )}
                            {index < playerHistory.length - 1 ? (
                              <div className="player-profile__history-connector">
                                <ArrowUp size={16} aria-hidden="true" />
                                <time dateTime={entry.createdAt}>
                                  {formatGameHistoryTime(entry.createdAt)}
                                </time>
                              </div>
                            ) : (
                              <time
                                className="player-profile__history-oldest-time"
                                dateTime={entry.createdAt}
                              >
                                {formatGameHistoryTime(entry.createdAt)}
                              </time>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="player-profile__empty">
                        История действий пока пуста.
                      </p>
                    )}
                  </div>
                ) : (
                  <div
                    id="profile-effects-panel"
                    className="player-profile__tab-panel"
                    role="tabpanel"
                    aria-labelledby="profile-effects-tab"
                  >
                    {player.activeBonuses?.length ? (
                      <ul className="player-profile__effects-list">
                        {player.activeBonuses.map((bonus) => (
                          <li key={bonus.id}>
                            <div className="player-profile__effect-copy">
                              <div className="player-profile__effect-badges">
                                <EffectSourceBadge bonus={bonus} />
                                <span className={`player-profile__effect-category player-profile__effect-category--${bonus.category}`}>
                                  {categoryLabels[bonus.category]}
                                </span>
                              </div>
                              <strong>{bonus.title}</strong>
                              <span>{bonus.description}</span>
                              <small>{bonus.targetPlayerId !== undefined || bonus.ownerPlayerId !== undefined
                                ? 'Эффект наложен на игрока'
                                : bonus.timing === 'anytime'
                                ? bonus.armed ? 'Подготовлен к следующему просмотру' : 'Можно активировать в удобный момент'
                                : bonus.category === 'trap'
                                  ? 'Активируй, чтобы установить ловушку'
                                  : 'Ожидает подходящего события'}</small>
                            </div>
                            {onApplyBonus && !bonus.armed && bonus.ownerPlayerId === undefined && bonus.targetPlayerId === undefined &&
                              (bonus.timing === 'anytime' || bonus.category === 'trap') && <button
                                type="button"
                                onClick={() => onApplyBonus(player.id, bonus.id)}
                              >
                                {bonus.category === 'trap' ? 'Установить' : 'Применить'}
                              </button>}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="player-profile__empty">
                        Действующих бонусов пока нет.
                      </p>
                    )}
                  </div>
                )}
              </section>
            </div>
          </>
        ) : (
          <p className="player-profile__empty">Игрок не найден.</p>
        )}
      </aside>
    </div>
  );
}
