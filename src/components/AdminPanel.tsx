import type { Dispatch, SetStateAction } from 'react';
import { X } from 'lucide-react';
import { useState } from 'react';
import {
  boardCells,
  genres,
  maxPlayers,
  routeCells,
  type Cell,
  type Genre,
  type Movie,
  type Player,
} from '../game/model';
import { formatGameHistoryTime, type GameHistoryEntry } from '../game/history';
import { PlayerCustomization } from './PlayerCustomization';
import { playerIcons } from '../game/playerIcons';

type AdminPanelProps = {
  admin: boolean;
  setAdmin: Dispatch<SetStateAction<boolean>>;
  players: Player[];
  movies: Movie[];
  cells: Cell[];
  history: GameHistoryEntry[];
  newName: string;
  setNewName: Dispatch<SetStateAction<string>>;
  addPlayer: () => void;
  removePlayer: (id: number) => void;
  movePlayerFromAdmin: (playerId: number, destination: string) => void;
  newTitle: string;
  setNewTitle: Dispatch<SetStateAction<string>>;
  newGenre: Genre;
  setNewGenre: Dispatch<SetStateAction<Genre>>;
  addMovie: () => void;
  removeMovie: (id: number) => void;
  selectedCellNumber: number;
  setSelectedCellNumber: Dispatch<SetStateAction<number>>;
  selectedCellGenre: Genre;
  setSelectedCellGenre: Dispatch<SetStateAction<Genre>>;
  updateCellGenre: () => void;
  onCustomizeFirstPlayer: (name: string, color: string, icon: string) => void;
  onStartNewGame: () => void;
  newGameDisabled: boolean;
};

export function AdminPanel({
  admin,
  setAdmin,
  players,
  movies,
  cells,
  history,
  newName,
  setNewName,
  addPlayer,
  removePlayer,
  movePlayerFromAdmin,
  newTitle,
  setNewTitle,
  newGenre,
  setNewGenre,
  addMovie,
  removeMovie,
  selectedCellNumber,
  setSelectedCellNumber,
  selectedCellGenre,
  setSelectedCellGenre,
  updateCellGenre,
  onCustomizeFirstPlayer,
  onStartNewGame,
  newGameDisabled,
}: AdminPanelProps) {
  const [customizationOpen, setCustomizationOpen] = useState(false);
  const firstPlayer = players[0];
  const usedIcons = new Set(players.slice(1).map(({ icon }) =>
    icon && !icon.includes('.') ? `${icon}.svg` : icon,
  ));
  const availableIcons = playerIcons.filter((icon) => !usedIcons.has(icon));
  const openFirstPlayerCustomization = () => {
    if (firstPlayer) setCustomizationOpen(true);
  };

  function saveFirstPlayerCustomization(name: string, color: string, icon: string) {
    if (!firstPlayer) return;
    if (players.some((player) => player.id !== firstPlayer.id &&
      player.name.trim().toLocaleLowerCase('ru') === name.toLocaleLowerCase('ru'))) {
      return 'Это имя уже занято.';
    }
    if (usedIcons.has(icon)) {
      return 'Эту картинку уже выбрал другой игрок.';
    }
    onCustomizeFirstPlayer(name, color, icon);
    setCustomizationOpen(false);
  }

  const getAdminPositionValue = (player: Player) =>
    player.routePosition
      ? `route:${player.routePosition}`
      : `main:${player.position}`;

  return (
    <>
      {admin && (
        <div className="modal-backdrop" onClick={() => setAdmin(false)}>
          <div
            className="modal admin-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2>Админ-панель</h2>
              <button onClick={() => setAdmin(false)}>
                <X />
              </button>
            </div>
            <section className="admin-section">
              <h3>
                Участники ({players.length}/{maxPlayers})
              </h3>
              <button
                className="admin-customize-player-button"
                type="button"
                onClick={openFirstPlayerCustomization}
                disabled={!firstPlayer}
              >
                Кастомизация первого игрока
              </button>
              <div className="admin-add-row">
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Имя нового игрока"
                />
                <button
                  onClick={addPlayer}
                  disabled={players.length >= maxPlayers}
                >
                  Добавить
                </button>
              </div>
              <div className="admin-list">
                {players.map((player) => (
                  <div className="admin-list-item" key={player.id}>
                    <span
                      className="player-color"
                      style={{ background: player.color }}
                    />
                    <span>{player.name}</span>
                    <small>
                      Клетка {player.routePosition || player.position}
                    </small>
                    <select
                      aria-label={`Переместить ${player.name} на ячейку`}
                      value={getAdminPositionValue(player)}
                      onChange={(event) =>
                        movePlayerFromAdmin(player.id, event.target.value)
                      }
                      style={{ maxWidth: 190, marginLeft: 8 }}
                    >
                      <optgroup label="Основное поле">
                        {boardCells.map((cell) => (
                          <option
                            key={`main-${cell.id}`}
                            value={`main:${cell.id}`}
                          >
                            {cell.id === 0 ? 'Старт' : `Клетка ${cell.id}`}
                            {cell.special ? ` — ${cell.special}` : ''}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Дополнительные маршруты">
                        {routeCells.map((cell) => (
                          <option
                            key={cell.id}
                            value={`route:${cell.id}`}
                          >
                            {cell.id}
                            {cell.exitRule ? ` — ${cell.exitRule}` : ''}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                    <button onClick={() => removePlayer(player.id)}>
                      <X size={16} />
                    </button>
                  </div>
                ))}
              </div>
            </section>
            <section className="admin-section">
              <h3>Новая игра</h3>
              <p>Сбросить позиции, просмотренные тайтлы, бонусы и историю действий всех участников. Состав игроков и настройки клетки сохранятся.</p>
              <button
                className="admin-customize-player-button"
                type="button"
                onClick={onStartNewGame}
                disabled={newGameDisabled}
              >
                Начать новую игру
              </button>
            </section>
            <section className="admin-section">
              <h3>Фильмы для рулетки ({movies.length})</h3>
              <div className="admin-add-row">
                <input
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Название фильма"
                />
                <select
                  value={newGenre}
                  onChange={(e) =>
                    setNewGenre(e.target.value as Genre)
                  }
                >
                  {genres.map((genre) => (
                    <option key={genre} value={genre}>
                      {genre}
                    </option>
                  ))}
                </select>
                <button onClick={addMovie}>Добавить</button>
              </div>
              <div className="admin-list">
                {movies.map((movie) => (
                  <div className="admin-list-item" key={movie.id}>
                    <span>{movie.title}</span>
                    <small>{movie.genre}</small>
                    <button onClick={() => removeMovie(movie.id)}>
                      <X size={16} />
                    </button>
                  </div>
                ))}
              </div>
            </section>
            <section className="admin-section">
              <h3>Жанры клеток</h3>
              <div className="admin-add-row">
                <select
                  value={selectedCellNumber}
                  onChange={(e) =>
                    setSelectedCellNumber(Number(e.target.value))
                  }
                >
                  {cells.map((cell) => (
                    <option key={cell.number} value={cell.number}>
                      Клетка {cell.number}
                    </option>
                  ))}
                </select>
                <select
                  value={selectedCellGenre}
                  onChange={(e) =>
                    setSelectedCellGenre(e.target.value as Genre)
                  }
                >
                  {genres.map((genre) => (
                    <option key={genre} value={genre}>
                      {genre}
                    </option>
                  ))}
                </select>
                <button onClick={updateCellGenre}>Сохранить</button>
              </div>
            </section>
            <section className="admin-section">
              <h3>История действий</h3>
              <div className="history-list">
                {history.length ? (
                  history
                    .slice()
                    .reverse()
                    .map((item, index) => (
                      <p key={index}>
                        <time dateTime={item.createdAt}>{formatGameHistoryTime(item.createdAt)}</time>
                        {' · '}{item.message}
                      </p>
                    ))
                ) : (
                  <p>Пока действий нет</p>
                )}
              </div>
            </section>
          </div>
        </div>
      )}
      {admin && customizationOpen && firstPlayer && (
        <PlayerCustomization
          player={firstPlayer}
          availableIcons={availableIcons}
          subtitle="ПЕРВЫЙ ИГРОК · ДЕМО"
          onClose={() => setCustomizationOpen(false)}
          onSave={saveFirstPlayerCustomization}
        />
      )}
    </>
  );
}
