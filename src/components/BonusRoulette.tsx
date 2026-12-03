import { useEffect, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import {
  bonusCategoryColors,
  gameBonuses,
  type BonusRouletteRequest,
  type GameBonus,
} from '../game/bonuses';

type BonusRouletteProps = {
  request: BonusRouletteRequest;
  playerName: string;
  onClose: (sectors: GameBonus[]) => void;
  onAward: (bonus: GameBonus) => void;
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

function getTargetRotation(current: number, winnerIndex: number, sectorAngle: number) {
  const sliceCenter = winnerIndex * sectorAngle + sectorAngle / 2;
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

export function BonusRoulette({ request, playerName, onClose, onAward }: BonusRouletteProps) {
  const [sectors] = useState(() => shuffleBonuses(request));
  const [phase, setPhase] = useState<Phase>('ready');
  const [rotation, setRotation] = useState(0);
  const [winner, setWinner] = useState<GameBonus | null>(null);
  const wheelRef = useRef<HTMLDivElement>(null);
  const rotationRef = useRef(0);
  const timersRef = useRef<number[]>([]);

  useEffect(() => () => {
    timersRef.current.forEach((timer) => window.clearTimeout(timer));
  }, []);

  const spin = () => {
    if (phase !== 'ready') return;
    const winnerIndex = Math.floor(Math.random() * sectors.length);
    const selectedBonus = sectors[winnerIndex];
    const nextRotation = getTargetRotation(rotationRef.current, winnerIndex, 360 / sectors.length);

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
      const sectorAngle = 360 / sectors.length;
      const start = index * sectorAngle;
      const end = (index + 1) * sectorAngle;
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
              background: `conic-gradient(${colorStops})`,
              transitionDuration: phase === 'spinning' ? '10s' : '0s',
            }}
          >
            {sectors.map((bonus, index) => (
              <span
                key={bonus.id}
                className="film-wheel__label bonus-wheel__label"
                style={{
                  transform: `rotate(${index * (360 / sectors.length) + (180 / sectors.length)}deg) translateY(calc(var(--wheel-size) * -0.34)) rotate(90deg)`,
                }}
                title={bonus.title}
              >
                {getSectorLabel(bonus)}
              </span>
            ))}
            <div className="film-wheel__hub bonus-wheel__hub"><Sparkles size={28} /></div>
          </div>
          <div className="film-wheel__pointer" aria-label="Указатель выбранного бонуса" />
          {phase === 'result' && winner && (
            <div className="bonus-wheel__announcement" role="status">
              <span>Выпало</span>
              <strong>{winner.title}</strong>
              <p>{winner.description.replace(/\s*\*+/g, '').trim()}</p>
              <button
                className="gold-primary-action"
                type="button"
                onClick={() => onAward(winner)}
              >
                Продолжить
              </button>
            </div>
          )}
        </div>

        <button
          className="film-wheel__spin-button gold-primary-action"
          type="button"
          onClick={spin}
          disabled={phase !== 'ready'}
        >
          {phase === 'spinning' ? 'Крутим колесо…' : 'Халява приди'}
        </button>
          {phase === 'ready' && (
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
