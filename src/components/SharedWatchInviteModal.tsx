type SharedWatchInviteModalProps = {
  joining: boolean;
  hostNames: string[];
  busy?: boolean;
  error?: string;
  onChoose: (accept: boolean) => void;
};

export function SharedWatchInviteModal({ joining, hostNames, busy, error, onChoose }: SharedWatchInviteModalProps) {
  return (
    <div className="branch-choice-overlay shared-watch-invite-overlay">
      <section className="branch-choice" role="dialog" aria-modal="true">
        <header className="branch-choice__header">
          <p>СОВМЕСТНЫЙ ПРОСМОТР</p>
          <h2>{joining
            ? 'Присоединиться к совместному просмотру?'
            : 'Хотите устроить совместный просмотр?'}</h2>
          {hostNames.length > 0 && <span>На этой клетке ждут: {hostNames.join(', ')}</span>}
        </header>
        <div className="shared-watch-invite__actions">
          <button
            className="branch-choice__option"
            type="button"
            disabled={busy}
            onClick={() => onChoose(true)}
          >
            <strong>Да</strong>
          </button>
          <button
            className="branch-choice__option"
            type="button"
            disabled={busy}
            onClick={() => onChoose(false)}
          >
            <strong>Нет</strong>
          </button>
        </div>
        {error && <p className="film-review__error" role="alert">{error}</p>}
      </section>
    </div>
  );
}
