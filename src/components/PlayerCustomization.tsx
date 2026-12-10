import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import type { Player } from '../game/model';
import { getPlayerIconLabel, playerIcons } from '../game/playerIcons';

type Props = {
  player?: Pick<Player, 'name' | 'color' | 'icon'> | null;
  subtitle: string;
  availableIcons?: string[];
  availabilityError?: string;
  onClose?: () => void;
  onSave: (name: string, color: string, icon: string) => string | void | Promise<string | void>;
};

export function PlayerCustomization({ player, subtitle, availableIcons = playerIcons, availabilityError, onClose, onSave }: Props) {
  const titleId = useId();
  const [name, setName] = useState(player?.name || '');
  const [color, setColor] = useState(player?.color || '#ff5d5d');
  const [icon, setIcon] = useState(() => {
    const saved = player?.icon || '';
    const file = saved.includes('.') ? saved : `${saved}.svg`;
    return playerIcons.includes(file) ? file : playerIcons[0];
  });
  const [direction, setDirection] = useState<'left' | 'right'>('right');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const selectedIcon = availableIcons.includes(icon) ? icon : availableIcons[0];
  const index = availableIcons.indexOf(selectedIcon);

  function changeIcon(nextDirection: 'left' | 'right') {
    if (availableIcons.length < 2) return;
    const offset = nextDirection === 'right' ? 1 : -1;
    setIcon(availableIcons[(index + offset + availableIcons.length) % availableIcons.length]);
    setDirection(nextDirection);
    setError('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !selectedIcon) return;
    if (!name.trim()) {
      setError('Введите имя или никнейм.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      setError(await onSave(name.trim(), color, selectedIcon) || '');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="first-player-customization-backdrop"
      onMouseDown={busy ? undefined : onClose}
    >
      <form
        className="first-player-customization"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onSubmit={(event) => void submit(event)}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="first-player-customization__header">
          <div>
            <span>{subtitle}</span>
            <h2 id={titleId}>Кастомизация</h2>
          </div>
          {onClose && (
            <button
              className="first-player-customization__close"
              type="button"
              aria-label="Закрыть кастомизацию"
              onClick={onClose}
              disabled={busy}
            >
              <X size={19} />
            </button>
          )}
        </header>
        <label className="first-player-customization__name">
          <span>1. Введи имя или никнейм</span>
          <input
            autoFocus
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setError('');
            }}
            maxLength={24}
            placeholder="Твоё имя"
            disabled={busy}
          />
        </label>
        <fieldset className="first-player-customization__color" disabled={busy}>
          <legend>2. Выбери цвет маркера</legend>
          <label>
            <span>Цвет фишки</span>
            <input
              aria-label="Цвет маркера"
              type="color"
              value={color}
              onChange={(event) => {
                setColor(event.target.value);
                setError('');
              }}
            />
          </label>
        </fieldset>
        <fieldset className="first-player-customization__icon-picker" disabled={busy}>
          <legend>3. Выбери иконку маркера</legend>
          <div className="first-player-customization__icon-carousel">
            <button type="button" aria-label="Предыдущая иконка" disabled={availableIcons.length < 2} onClick={() => changeIcon('left')}>
              <ChevronLeft />
            </button>
            <div className="first-player-customization__preview">
              <svg viewBox="0 0 100 130" aria-hidden="true">
                <path
                  d="M50 126 C43 113 12 75 7 53 C1 25 21 4 50 4 C79 4 99 25 93 53 C88 75 57 113 50 126 Z"
                  style={{ fill: color }}
                />
              </svg>
              {selectedIcon && <img
                key={selectedIcon}
                className={`first-player-customization__preview-icon is-entering-from-${direction}`}
                src={`/playerIcons/${selectedIcon}`}
                alt={getPlayerIconLabel(selectedIcon)}
              />}
            </div>
            <button type="button" aria-label="Следующая иконка" disabled={availableIcons.length < 2} onClick={() => changeIcon('right')}>
              <ChevronRight />
            </button>
          </div>
          <span className="first-player-customization__icon-name">
            {selectedIcon ? `${getPlayerIconLabel(selectedIcon)} · ${index + 1} из ${availableIcons.length}` : 'Нет доступных картинок'}
          </span>
        </fieldset>
        {(error || availabilityError) && <p className="first-player-customization__error" role="alert">{error || availabilityError}</p>}
        <button className="first-player-customization__save" type="submit" disabled={busy || !selectedIcon}>
          Сохранить изменения
        </button>
      </form>
    </div>
  );
}
