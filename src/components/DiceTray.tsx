import { X } from 'lucide-react';

type DiceTrayProps = {
  isOpen: boolean;
  isClosing: boolean;
  isRolling: boolean;
  isReady: boolean;
  values: number[];
  count: number;
  sides: number[];
  total: number;
  modifier?: number;
  modifierLabel?: string;
  isReverseMove?: boolean;
  onClose: () => void;
  onRoll: () => void;
  onMove: () => void;
};

export function DiceTray({
  isOpen,
  isClosing,
  isRolling,
  isReady,
  values,
  count,
  sides,
  total,
  modifier = 0,
  modifierLabel,
  isReverseMove = false,
  onClose,
  onRoll,
  onMove,
}: DiceTrayProps) {
  if (!isOpen) return null;

  return (
    <div className={`dice-overlay ${isClosing ? 'is-closing' : ''} ${isReverseMove ? 'dice-overlay--skip' : ''}`}>
      <div
        className={`dice-tray ${isClosing ? 'is-closing' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="Бросок кубиков"
      >
        <div className="dice-tray__topline">
          <span>{isReverseMove ? 'ПРОПУСК ТАЙТЛА' : 'ХОД ИГРОКА'}</span>
          {!isRolling && !isReady && (
            <button
              className="dice-tray__close"
              onClick={onClose}
              aria-label="Закрыть"
            >
              <X size={20} />
            </button>
          )}
        </div>
        <h2>{isReady ? 'Ваш результат' : isReverseMove ? 'Бросок назад' : 'Бросок кубика'}</h2>
        <p className="dice-tray__hint">
          {isRolling
            ? 'Кубик вращается…'
            : isReady
              ? `Выпало ${modifier || modifierLabel ? `${total - modifier} ${modifier < 0 ? '−' : '+'} ${Math.abs(modifier)}${modifierLabel ? ` от «${modifierLabel}»` : ''} = ` : ''}${total} ${count > 1 ? 'шага' : 'шагов'}${isReverseMove ? ' назад' : ''}`
              : isReverseMove
                ? 'Бросьте кубик, чтобы определить, на сколько клеток вернуться назад.'
                : 'Нажмите на кубик, чтобы бросить'}
        </p>
        <div className={`dice-tray__dice-row ${isReady ? 'is-result' : ''}`}>
          {(values.length
            ? values
            : Array.from({ length: count }, (_, index) => index)
          ).map((value, index) => (
            <button
              key={index}
              className={`dice-cube ${isRolling ? 'is-rolling' : ''} ${isReady ? 'is-result' : ''}`}
              onClick={onRoll}
              disabled={isRolling || isReady}
              aria-label="Бросить шестигранный кубик"
            >
              {sides[index] !== 6 && <small>D{sides[index]}</small>}
              <span className="dice-cube__face" aria-hidden="true">
                {(isReady ? ({ 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9], 7: [1, 3, 4, 5, 6, 7, 9], 8: [1, 2, 3, 4, 6, 7, 8, 9] } as Record<number, number[]>)[value] || [] : [1, 3, 5, 7, 9]).map((position, pipIndex) => <i key={pipIndex} style={{ gridRow: Math.ceil(position / 3), gridColumn: ((position - 1) % 3) + 1 }} />)}
              </span>
            </button>
          ))}
        </div>
        {isReady && (
          <div className="dice-tray__result">
            <span>Итого</span>
            <strong>{total}</strong>
            <button className="dice-tray__go" onClick={onMove}>
              В путь
            </button>
          </div>
        )}
        {!isRolling && !isReady && (
          <span className="dice-tray__note">
            Кубик остановится через 5 секунд
          </span>
        )}
      </div>
    </div>
  );
}
