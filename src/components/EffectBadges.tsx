import { useId } from 'react';
import { gameBonuses } from '../game/bonuses';
import type { PlayerBonus } from '../game/model';

const descriptions = new Map(gameBonuses.map(({ title, description }) => [title, description]));
export const seriesDiscountTitle = 'Два по цене одного';
descriptions.set('Совместный просмотр', 'Добавляет к результату броска 1 шаг за двух участников или 2 шага за троих и более.');
descriptions.set('Липкая жижа', 'Отнимает 1 от результата следующего броска.');

export function viewingEffectTitles(type: 'movie' | 'series', effects: PlayerBonus[] = []) {
  const applicable = effects.filter(({ effectId, armed }) => {
    if (effectId === 'cant-refuse' || effectId === 'voice-randomizer') return true;
    if (type === 'movie') return effectId === 'brake';
    return effectId === 'nakat' || effectId === 'serial-maniac' || (effectId === 'two-for-one' && armed);
  });
  return [...new Set(applicable.map(({ title }) => title))];
}

export function EffectBadges({ heading, titles, details }: { heading?: string; titles: string[]; details?: Record<string, string> }) {
  const id = useId();
  if (!titles.length) return null;
  const seriesEffectsCancel = titles.includes(seriesDiscountTitle) && titles.includes('Накат');
  return (
    <div className="effect-badges">
      <p id={id}>{heading ?? (titles.length > 1 ? 'Действуют эффекты' : 'Действует эффект')}</p>
      <ul aria-labelledby={id}>
        {titles.map((title, index) => {
          const cancellation = seriesEffectsCancel && (title === seriesDiscountTitle || title === 'Накат')
            ? 'Эти два эффекта компенсируют друг друга.' : undefined;
          const description = [descriptions.get(title), details?.[title], cancellation].filter(Boolean).join(' ');
          const tooltipId = `${id}-${index}`;
          return (
            <li
              key={index}
              tabIndex={description ? 0 : undefined}
              aria-describedby={description ? tooltipId : undefined}
            >
              {title}
              {description && <span className="effect-badges__tooltip" id={tooltipId} role="tooltip">
                {description}
              </span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
