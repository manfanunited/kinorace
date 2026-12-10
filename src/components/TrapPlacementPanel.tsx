import type { BoardTrapKind } from '../game/effectState';
import { getRouteCellLabel, type PlayerBonus } from '../game/model';
import { X } from 'lucide-react';

type Props = {
  bonus: PlayerBonus;
  selectedCells: string[];
  hiddenCells?: string[];
  requiredCells: number;
  error: string;
  busy?: boolean;
  themeOptions: string[];
  selectedTheme: string;
  onThemeChange: (theme: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
};

const targetTrapTypes: Record<string, BoardTrapKind> = {
  'sticky-slime': 'sticky-slime',
  'one-way-magnet': 'one-way-magnet',
  'author-recommendation': 'author-recommendation',
  'old-tape': 'old-tape',
  manipulator: 'manipulator',
};

export function TrapPlacementPanel({
  bonus,
  selectedCells,
  hiddenCells = [],
  requiredCells,
  error,
  busy,
  themeOptions,
  selectedTheme,
  onThemeChange,
  onConfirm,
  onCancel,
}: Props) {
  const isManipulator = targetTrapTypes[bonus.effectId] === 'manipulator';
  const ready = selectedCells.length === requiredCells && (!isManipulator || selectedTheme);

  return (
    <aside className="trap-placement-panel" role="dialog" aria-live="polite">
      <button className="film-review__close trap-placement-panel__close" type="button" onClick={onCancel} disabled={busy} aria-label="Отменить установку"><X size={20} /></button>
      <strong>{bonus.title}</strong>
      <p>Нажми на разрешённую клетку поля (обведена кругом), чтобы выбрать место ловушки.</p>
      {bonus.effectId === 'sticky-slime' && (
        <p>Выбери {requiredCells} соседние клетки. Каждая лужа сработает на первом остановившемся.</p>
      )}
      <p>Ловушку можно установить в любой момент. Она находится в профиле, во вкладке «Действующие эффекты».</p>
      <p>Выбрано: {selectedCells.length
        ? selectedCells.map((cell) => hiddenCells.includes(cell) ? 'клетка под туманом'
          : cell.startsWith('board:') ? cell.slice(6) : getRouteCellLabel(cell.slice(6))).join(', ')
        : '—'} ({selectedCells.length} / {requiredCells})</p>
      {isManipulator && selectedCells.length > 0 && <label>
        Тема клетки
        <select className="bonus-target__select" value={selectedTheme} disabled={busy} onChange={(event) => onThemeChange(event.target.value)}>
          <option value="">Выбери тему…</option>
          {themeOptions.map((theme) => <option key={theme}>{theme}</option>)}
        </select>
      </label>}
      {error && <p className="trap-placement-panel__error" role="alert">{error}</p>}
      <div>
        <button className="gold-secondary-action" type="button" onClick={onCancel} disabled={busy}>Отмена</button>
        <button className="gold-primary-action" type="button" onClick={onConfirm} disabled={!ready || busy}>Подтвердить</button>
      </div>
    </aside>
  );
}
