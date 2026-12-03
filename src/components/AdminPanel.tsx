import type { Dispatch, SetStateAction } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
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

const playerIcons = [
  'wave.svg', 'wave.png', 'tree.svg', 'tree.png', 'teddy_bear.svg',
  'tank.svg', 'tank.png', 'sword.svg', 'sword.png', 'stickman.svg',
  'stickman.png', 'soccer_ball.svg', 'smartphone.svg', 'rubber_duck.svg',
  'pendant.svg', 'music_note.svg', 'microphone.svg', 'headphones.svg',
  'headphones.png', 'golf_club.svg', 'flower.svg', 'flower.png', 'fish.svg',
  'fish.png', 'dog_face.svg', 'deer.svg', 'deer.png', 'computer.svg',
  'clown.svg', 'clown.png', 'clapperboard.svg', 'chicken_leg.svg',
  'cat_face.svg', 'cat.svg', 'cat.png', 'car.svg', 'car.png', 'candy.svg',
  'candy.png', 'cactus.svg', 'cactus.png', 'phone.png', 'pc.png', 'nota.png',
  'micro.png', 'kulon.png', 'golf.png', 'duck.png', 'dogface.png', 'clap.png',
  'chicken.png', 'catface.png', 'bear.png', 'ball.png',
];

function getPlayerIconLabel(fileName: string) {
  return fileName
    .replace(/\.(svg|png)$/i, '')
    .replace(/_/g, ' ');
}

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
  const [customName, setCustomName] = useState('');
  const [customColor, setCustomColor] = useState('#ff5d5d');
  const [customIcon, setCustomIcon] = useState(playerIcons[0]);
  const [iconDirection, setIconDirection] = useState<'left' | 'right'>('right');
  const [customizationError, setCustomizationError] = useState('');
  const firstPlayer = players[0];
  const hasUniqueName = customName.trim() && !players.some((player) =>
    player.id !== firstPlayer?.id &&
    player.name.trim().toLocaleLowerCase('ru') === customName.trim().toLocaleLowerCase('ru'),
  );

  const openFirstPlayerCustomization = () => {
    if (!firstPlayer) return;
    setCustomName(firstPlayer.name);
    setCustomColor(firstPlayer.color);
    const savedIcon = firstPlayer.icon && playerIcons.includes(firstPlayer.icon)
      ? firstPlayer.icon
      : firstPlayer.icon
        ? `${firstPlayer.icon}.svg`
        : playerIcons[0];
    setCustomIcon(savedIcon);
    setCustomizationError('');
    setCustomizationOpen(true);
  };

  const changeIcon = (direction: 'left' | 'right') => {
    const currentIndex = playerIcons.indexOf(customIcon);
    const offset = direction === 'right' ? 1 : -1;
    const nextIndex = (currentIndex + offset + playerIcons.length) % playerIcons.length;
    setIconDirection(direction);
    setCustomIcon(playerIcons[nextIndex]);
  };

  const saveFirstPlayerCustomization = () => {
    if (!firstPlayer || !hasUniqueName) {
      setCustomizationError(customName.trim()
        ? 'Это имя уже занято.'
        : 'Введите имя или никнейм.');
      return;
    }

    const duplicateMarker = players.some((player) =>
      player.id !== firstPlayer.id &&
      player.icon === customIcon &&
      player.color.toLocaleLowerCase() === customColor.toLocaleLowerCase(),
    );
    if (duplicateMarker) {
      setCustomizationError('Эта комбинация цвета и иконки уже занята.');
      return;
    }

    onCustomizeFirstPlayer(customName.trim(), customColor, customIcon);
    setCustomizationOpen(false);
  };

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
        <div
          className="first-player-customization-backdrop"
          onMouseDown={() => setCustomizationOpen(false)}
        >
          <section
            className="first-player-customization"
            role="dialog"
            aria-modal="true"
            aria-labelledby="first-player-customization-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <header className="first-player-customization__header">
              <div>
                <span>ПЕРВЫЙ ИГРОК · ДЕМО</span>
                <h2 id="first-player-customization-title">Кастомизация</h2>
              </div>
              <button
                className="first-player-customization__close"
                type="button"
                aria-label="Закрыть кастомизацию"
                onClick={() => setCustomizationOpen(false)}
              >
                <X size={19} />
              </button>
            </header>

            <label className="first-player-customization__name">
              <span>1. Введи имя или никнейм</span>
              <input
                autoFocus
                value={customName}
                onChange={(event) => {
                  setCustomName(event.target.value);
                  setCustomizationError('');
                }}
                maxLength={24}
                placeholder="Твоё имя"
              />
            </label>

            <fieldset className="first-player-customization__color">
              <legend>2. Выбери цвет маркера</legend>
              <label>
                <span>Цвет фишки</span>
                <input
                  aria-label="Цвет маркера"
                  type="color"
                  value={customColor}
                  onChange={(event) => {
                    setCustomColor(event.target.value);
                    setCustomizationError('');
                  }}
                />
              </label>
            </fieldset>

            <fieldset className="first-player-customization__icon-picker">
              <legend>3. Выбери иконку маркера</legend>
              <div className="first-player-customization__icon-carousel">
                <button
                  type="button"
                  aria-label="Предыдущая иконка"
                  onClick={() => changeIcon('left')}
                >
                  <ChevronLeft />
                </button>
                <div className="first-player-customization__preview">
                  <svg viewBox="0 0 100 130" aria-hidden="true">
                    <path
                      d="M50 126 C43 113 12 75 7 53 C1 25 21 4 50 4 C79 4 99 25 93 53 C88 75 57 113 50 126 Z"
                      style={{ fill: customColor }}
                    />
                  </svg>
                  <img
                    key={customIcon}
                    className={`first-player-customization__preview-icon is-entering-from-${iconDirection}`}
                    src={`/playerIcons/${customIcon}`}
                    alt={getPlayerIconLabel(customIcon)}
                  />
                </div>
                <button
                  type="button"
                  aria-label="Следующая иконка"
                  onClick={() => changeIcon('right')}
                >
                  <ChevronRight />
                </button>
              </div>
              <span className="first-player-customization__icon-name">
                {getPlayerIconLabel(customIcon)} · {playerIcons.indexOf(customIcon) + 1} из {playerIcons.length}
              </span>
            </fieldset>

            {customizationError && (
              <p className="first-player-customization__error" role="alert">
                {customizationError}
              </p>
            )}
            <button
              className="first-player-customization__save"
              type="button"
              onClick={saveFirstPlayerCustomization}
            >
              Сохранить изменения
            </button>
          </section>
        </div>
      )}
    </>
  );
}
