type EffectResultModalProps = {
  title: string;
  message: string;
  onContinue: () => void;
};

export function EffectResultModal({ title, message, onContinue }: EffectResultModalProps) {
  return (
    <div className="branch-choice-overlay effect-result-overlay">
      <section
        className="film-result"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <h1>{title}</h1>
        <p>{message}</p>
        <button
          className="gold-primary-action"
          type="button"
          onClick={onContinue}
          autoFocus
        >
          Продолжить
        </button>
      </section>
    </div>
  );
}
