import type { ReactNode } from 'react';
import { EffectBadges } from './EffectBadges';

export function GameActionButton({ icon, children, disabled, showCinephile, showHoldOn, onClick }: {
  icon: string;
  children: ReactNode;
  disabled?: boolean;
  showCinephile?: boolean;
  showHoldOn?: boolean;
  onClick: () => void;
}) {
  return (
    <div className="roll-dice-control">
      {showCinephile && <EffectBadges heading="Действует бонус" titles={['Киноман']} />}
      {showHoldOn && <EffectBadges titles={['Тааак, падажжи']} />}
      <button
        type="button"
        className="roll-dice-trigger gold-primary-action"
        disabled={disabled}
        onClick={onClick}
      >
        <span className="roll-dice-trigger__icon emoji-icon" aria-hidden="true">{icon}</span>
        {children}
      </button>
    </div>
  );
}
