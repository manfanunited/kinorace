import { branchConfigs, type BranchKind, type Player } from '../game/model';

type BranchChoiceModalProps = {
  branchChoice: { playerId: number; branchId: number } | null;
  players: Player[];
  disabled?: boolean;
  error?: string;
  onChoose: (
    playerId: number,
    branchId: number,
    kind: BranchKind,
    title: string,
  ) => void;
};

const routeOptions: { kind: BranchKind; title: string; details: string }[] = [
  {
    kind: 'long',
    title: 'Простой маршрут',
    details: '15 клеток · Длиннее, но без подводных камней',
  },
  {
    kind: 'normal',
    title: 'Нормальный маршрут',
    details: '9 клеток · Ни туда, ни сюда, для нормисов в общем',
  },
  {
    kind: 'short',
    title: 'Сложный маршрут',
    details: '5 клеток · На каждой клетке своё специальное условие для выхода, иначе ты тут застрянешь. Рискнёшь?',
  },
];

export function BranchChoiceModal({
  branchChoice,
  players,
  disabled,
  error,
  onChoose,
}: BranchChoiceModalProps) {
  if (!branchChoice) return null;

  const branch = branchConfigs.find(
    (item) => item.entry === branchChoice.branchId,
  );
  const player = players.find((item) => item.id === branchChoice.playerId);

  if (!branch || !player) return null;

  return (
    <div className="branch-choice-overlay">
      <section
        className="branch-choice"
        role="dialog"
        aria-modal="true"
        aria-labelledby="branch-choice-title"
      >
        <header className="branch-choice__header">
          <p>РАЗВИЛКА · КЛЕТКА {branch.entry}</p>
          <h2 id="branch-choice-title">Выберите маршрут</h2>
          <span>
            {player.name}, движение по выбранному маршруту начнётся в следующий ход.
          </span>
        </header>
        <div className="branch-choice__options">
          {routeOptions.map((option) => (
            <button
              key={option.kind}
              className={`branch-choice__option branch-choice__option--${option.kind}`}
              type="button"
              disabled={disabled}
              onClick={() =>
                onChoose(
                  player.id,
                  branch.entry,
                  option.kind,
                  option.title,
                )
              }
            >
              <strong>{option.title.replace(' маршрут', '')}</strong>
              <span>{option.details}</span>
            </button>
          ))}
        </div>
        {error && <p className="film-review__error" role="alert">{error}</p>}
      </section>
    </div>
  );
}
