import { useId, useRef, type ReactNode } from 'react';

export function SkipTitleButton({ children, disabled, onSkip }: {
  children: ReactNode;
  disabled?: boolean;
  onSkip: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const prompt = useId();

  return (
    <>
      <button
        className="film-result__secondary-action"
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        onClick={() => {
          dialog.current?.showModal();
          cancel.current?.focus();
        }}
      >
        {children}
      </button>
      <dialog ref={dialog} className="film-result skip-title-dialog" aria-labelledby={prompt}>
        <p id={prompt}>Точно не будешь смотреть этот тайтл? Если да, то шагай назад</p>
        <div className="film-result__decision-actions">
          <button
            type="button"
            className="gold-primary-action"
            disabled={disabled}
            onClick={() => {
              dialog.current?.close();
              onSkip();
            }}
          >
            Да
          </button>
          <button
            ref={cancel}
            type="button"
            className="film-result__secondary-action"
            onClick={() => dialog.current?.close()}
          >
            Нет
          </button>
        </div>
      </dialog>
    </>
  );
}
