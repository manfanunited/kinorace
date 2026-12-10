import { EffectBadges, seriesDiscountTitle } from './EffectBadges';

type Props = {
  minutes: 120 | 240;
  shared?: boolean;
  effects?: string[];
};

export function SeriesWatchDuration({ minutes, shared, effects = [] }: Props) {
  return (
    <div className="series-watch-details">
      <p className="series-watch-duration">
        <span>{shared ? 'Время совместного просмотра' : 'Время просмотра'}</span>
        <strong>{minutes} минут</strong>
      </p>
      {effects.includes(seriesDiscountTitle) && <EffectBadges
        titles={[seriesDiscountTitle]}
        details={effects.includes('Накат') ? { [seriesDiscountTitle]: 'Компенсируется эффектом «Накат».' } : undefined}
      />}
    </div>
  );
}
