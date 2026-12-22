import { useEffect, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { wheelLabelStyle } from '../game/wheelLabels';
import {
  bonusCategoryColors,
  finalCellBacktrack,
  finalCellBacktrackChance,
  gameBonuses,
  type BonusRouletteRequest,
  type GameBonus,
} from '../game/bonuses';

type BonusRouletteProps = {
  request: BonusRouletteRequest;
  playerName: string;
  onClose: (sectors: GameBonus[]) => void;
  onAward: (bonus: GameBonus, spunAt?: string) => void;
  savedWinnerId?: string | null;
  onSpinRequest?: () => Promise<string | null | undefined>;
  busy?: boolean;
  error?: string;
  kinoVidX?: number;
};

type Phase = 'ready' | 'spinning' | 'result';

function shuffleBonuses(request: BonusRouletteRequest) {
  const shuffled = [...(request.sectors || gameBonuses)];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

function getTargetRotation(current: number, sliceCenter: number) {
  const alignment = (360 - ((current + sliceCenter) % 360)) % 360;
  return current + 360 * 9 + alignment;
}

function getSectorColor(bonus: GameBonus, index: number) {
  const palette = bonusCategoryColors[bonus.category];
  return palette[(bonus.number + Math.floor(index / 4)) % palette.length];
}

function getSectorLabel(bonus: GameBonus) {
  return bonus.title;
}

export function BonusRoulette({ request, playerName, onClose, onAward, savedWinnerId, onSpinRequest, busy, error, kinoVidX }: BonusRouletteProps) {
  const [sectors] = useState(() => onSpinRequest ? request.sectors || [] : shuffleBonuses(request));
  const specialAngle = sectors.some(({ id }) => id === finalCellBacktrack.id) ? 360 * finalCellBacktrackChance / 100 : 0;
  let nextStart = 0;
  const slices = sectors.map((bonus) => {
    const start = nextStart;
    const angle = sectors.length === 1 ? 360 : bonus.id === finalCellBacktrack.id
      ? specialAngle : (360 - specialAngle) / (sectors.length - Number(specialAngle > 0));
    nextStart += angle;
    return { start, end: nextStart, center: start + angle / 2 };
  });
  const savedIndex = sectors.findIndex((sector) => sector.id === savedWinnerId);
  const [phase, setPhase] = useState<Phase>(() => savedIndex >= 0 ? 'result' : 'ready');
  const [rotation, setRotation] = useState(() => savedIndex >= 0
    ? getTargetRotation(0, slices[savedIndex].center) % 360 : 0);
  const [winner, setWinner] = useState<GameBonus | null>(() => sectors[savedIndex] ?? null);
  const wheelRef = useRef<HTMLDivElement>(null);
  const spunAt = useRef<string>(undefined);
  const rotationRef = useRef(0);
  const timersRef = useRef<number[]>([]);

  useEffect(() => () => {
    timersRef.current.forEach((timer) => window.clearTimeout(timer));
  }, []);

  const spin = async () => {
    if (phase !== 'ready' || busy) return;
    const winnerId = onSpinRequest ? await onSpinRequest() : undefined;
    const winnerIndex = onSpinRequest ? sectors.findIndex((sector) => sector.id === winnerId)
      : Math.floor(Math.random() * sectors.length);
    if (winnerIndex < 0) return;
    const selectedBonus = sectors[winnerIndex];
    const nextRotation = getTargetRotation(rotationRef.current, slices[winnerIndex].center);

    spunAt.current = new Date().toISOString();
    setWinner(selectedBonus);
    setPhase('spinning');
    wheelRef.current?.getBoundingClientRect();
    window.requestAnimationFrame(() => {
      rotationRef.current = nextRotation;
      setRotation(nextRotation);
    });

    timersRef.current.push(window.setTimeout(() => {
      setPhase('result');
    }, 10000));
  };

  const colorStops = sectors
    .map((bonus, index) => {
      const { start, end } = slices[index];
      return `${getSectorColor(bonus, index)} ${start + 0.4}deg ${end - 0.4}deg, #fff1c6 ${end - 0.4}deg ${end}deg`;
    })
    .join(', ');

  return (
    <div className="film-roulette-overlay film-roulette-overlay--wheel" role="dialog" aria-modal="true">
      <section className="film-roulette bonus-roulette">
        <div className="film-roulette__heading">
          <div className="film-roulette__heading-copy">
            <p>{playerName}</p>
            <h1>Колесо приколов</h1>
          </div>
        </div>

        <div className="film-wheel">
          <div
            ref={wheelRef}
            className="film-wheel__disc bonus-wheel__disc"
            style={{
              transform: `rotate(${rotation}deg)`,
              background: sectors.length === 1 ? getSectorColor(sectors[0], 0) : `conic-gradient(${colorStops})`,
              transitionDuration: phase === 'spinning' ? '10s' : '0s',
            }}
          >
            {sectors.map((bonus, index) => (
              <span
                key={bonus.id}
                className="film-wheel__label bonus-wheel__label"
                style={wheelLabelStyle(slices[index].center, slices[index].end - slices[index].start)}
                title={bonus.title}
              >
                <span className="film-wheel__label-text">{getSectorLabel(bonus)}</span>
              </span>
            ))}
            <div className="film-wheel__hub bonus-wheel__hub"><Sparkles size={28} /></div>
          </div>
          <div className="film-wheel__pointer" aria-label="Указатель выбранного бонуса" />
          {phase === 'result' && winner && (
            <div className="bonus-wheel__announcement" role="status">
              <span>Выпало</span>
              <strong>{winner.title}</strong>
              <p>
                {winner.description.replace(/\s*\*+/g, '').trim()}
                {winner.id === 'kinovid-26' && kinoVidX !== undefined && (
                  <> Текущее значение: {kinoVidX === 0 ? '0' : `−${kinoVidX}`}.</>
                )}
              </p>
              <button
                className="gold-primary-action"
                type="button"
                disabled={busy}
                onClick={() => onAward(winner, spunAt.current)}
              >
                Продолжить
              </button>
            </div>
          )}
        </div>

        {error && <p className="film-review__error" role="alert">{error}</p>}
        <button
          className="film-wheel__spin-button gold-primary-action"
          type="button"
          onClick={() => void spin()}
          disabled={phase !== 'ready' || busy}
        >
          {phase === 'spinning' ? 'Крутим колесо…' : 'Халява приди'}
        </button>
          {phase === 'ready' && !busy && (
          <button
            className="film-roulette__close"
            type="button"
            aria-label="Закрыть колесо приколов"
            onClick={() => onClose(sectors)}
          >
            <X size={18} />
          </button>
        )}
      </section>
    </div>
  );
}
