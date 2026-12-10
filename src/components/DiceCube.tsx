const pips: Record<number, number[]> = {
  1: [5],
  2: [1, 9],
  3: [1, 5, 9],
  4: [1, 3, 7, 9],
  5: [1, 3, 5, 7, 9],
  6: [1, 3, 4, 6, 7, 9],
  7: [1, 3, 4, 5, 6, 7, 9],
  8: [1, 2, 3, 4, 6, 7, 8, 9],
};

export function DiceCube({ sides, value, rolling = false, autoFocus, onRoll }: {
  sides: number;
  value: number | null;
  rolling?: boolean;
  autoFocus?: boolean;
  onRoll: () => void;
}) {
  const ready = value !== null;
  const face = pips[value ?? Math.min(5, sides)] ?? [];
  return (
    <div className="dice-tray__die">
      {sides !== 6 && <small className="dice-tray__die-label">D{sides}</small>}
      <button
        type="button"
        className={`dice-cube ${rolling ? 'is-rolling' : ''} ${ready ? 'is-result' : ''}`}
        onClick={onRoll}
        disabled={rolling || ready}
        autoFocus={autoFocus}
        aria-label={ready ? `D${sides}: выпало ${value}` : `Бросить кубик D${sides}`}
      >
        <span className="dice-cube__face" aria-hidden="true">
          {face.map((position) => (
            <i
              key={position}
              style={{ gridRow: Math.ceil(position / 3), gridColumn: ((position - 1) % 3) + 1 }}
            />
          ))}
        </span>
      </button>
    </div>
  );
}
