import { DiceCube } from './DiceCube';

type EffectResultModalProps = {
  title: string;
  message?: string;
  items?: string[];
  busy?: boolean;
  error?: string;
  d8?: { value: number | null; onRoll: () => void };
  onContinue: () => void;
};

export function EffectResultModal({ title, message, items, busy, error, d8, onContinue }: EffectResultModalProps) {
  return (
    <div className="branch-choice-overlay effect-result-overlay">
      <section
        className="film-result"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <h1>{title}</h1>
        {d8 && (
          <div className="effect-result__dice">
            <DiceCube
              sides={8}
              value={d8.value}
              rolling={busy && d8.value === null}
              autoFocus={d8.value === null}
              onRoll={d8.onRoll}
            />
          </div>
        )}
        {message && <p>{message}</p>}
        {items && <ul className="effect-result__items">
          {items.map((item, index) => <li key={index}>{item}</li>)}
        </ul>}
        {error && <p className="film-review__error" role="alert">{error}</p>}
        {d8?.value !== null && <button
          className="gold-primary-action"
          type="button"
          onClick={onContinue}
          disabled={busy}
          autoFocus
        >
          Продолжить
        </button>}
      </section>
    </div>
  );
}
