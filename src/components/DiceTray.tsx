import { X } from 'lucide-react';
import { DiceCube } from './DiceCube';
import { EffectBadges } from './EffectBadges';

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
  modifiers?: { value: number; label: string }[];
  consumedEffects?: string[];
  halted?: boolean;
  disorientationValues?: [number, number];
  isReverseMove?: boolean;
  error?: string;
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
  modifiers,
  consumedEffects = [],
  halted = false,
  disorientationValues,
  isReverseMove = false,
  error,
  onClose,
  onRoll,
  onMove,
}: DiceTrayProps) {
  if (!isOpen) return null;
  const steps = Math.abs(total);
  const lastDigit = steps % 10;
  const lastTwoDigits = steps % 100;
  const stepsLabel = lastTwoDigits >= 11 && lastTwoDigits <= 14 ? 'шагов'
    : lastDigit === 1 ? 'шаг' : lastDigit >= 2 && lastDigit <= 4 ? 'шага' : 'шагов';
  const baseRoll = values.join(' + ');
  const result = modifiers?.length
    ? `${baseRoll}${modifiers.map(({ value, label }) =>
      ` ${value < 0 ? '−' : '+'} ${Math.abs(value)} от «${label}»`).join('')} = ${total}`
    : values.length > 1 || modifier || modifierLabel
    ? `${baseRoll}${modifier || modifierLabel ? ` ${modifier < 0 ? '−' : '+'} ${Math.abs(modifier)}${modifierLabel ? ` от «${modifierLabel}»` : ''}` : ''} = ${total}`
    : String(total);
  const resultText = halted
    ? `Выпало ${baseRoll}. «Дезориентация» — маркер остаётся на месте.`
    : `Выпало ${result} ${stepsLabel}${isReverseMove || (modifiers && total < 0) ? ' назад' : ''}`;
  const effectTitles = disorientationValues && !consumedEffects.includes('Дезориентация')
    ? [...consumedEffects, 'Дезориентация']
    : consumedEffects;

  return (
    <div className={`dice-overlay ${isClosing ? 'is-closing' : ''} ${isReverseMove ? 'dice-overlay--skip' : ''}`}>
      <div
        className="dice-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Бросок кубиков"
      >
        <EffectBadges
          heading="Эффекты этого броска"
          titles={effectTitles}
          details={disorientationValues ? { Дезориентация: `Выбраны значения: ${disorientationValues.join(' и ')}.` } : undefined}
        />
        <div className={`dice-tray ${isReady ? 'dice-tray--result' : ''} ${isClosing ? 'is-closing' : ''}`}>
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
              ? resultText
                : isReverseMove
                  ? 'Бросьте кубик, чтобы определить, на сколько клеток вернуться назад.'
                  : 'Нажмите на кубик, чтобы бросить'}
          </p>
          {error && <p className="film-review__error" role="alert">{error}</p>}
          <div className={`dice-tray__dice-row ${isReady ? 'is-result' : ''}`}>
            {(values.length
              ? values
              : Array.from({ length: count }, (_, index) => index)
            ).map((value, index) => (
              <DiceCube
                key={index}
                sides={sides[index] ?? 6}
                value={isReady ? value : null}
                rolling={isRolling}
                onRoll={onRoll}
              />
            ))}
          </div>
          {isReady && (
            <div className="dice-tray__result">
              <span>Итого</span>
              <strong>{total}</strong>
              <button className="dice-tray__go" onClick={onMove} disabled={isClosing}>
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
    </div>
  );
}
