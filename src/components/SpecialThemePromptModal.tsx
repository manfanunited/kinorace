import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';

type Props = {
  theme: string;
  mode: 'letter' | 'imdb';
  busy?: boolean;
  actionError?: string;
  onClose: () => void;
  onSubmit: (value: string) => void;
};

export function SpecialThemePromptModal({ theme, mode, busy, actionError, onClose, onSubmit }: Props) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const isLetter = mode === 'letter';

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = value.trim();
    if (!result) {
      setError(isLetter ? 'Введи букву.' : 'Вставь ссылку на IMDb.');
      return;
    }
    if (!isLetter && !/imdb\.com\/title\/tt\d+/i.test(result)) {
      setError('Нужна ссылка на страницу тайтла на IMDb.');
      return;
    }
    onSubmit(isLetter ? result[0] : result);
  };

  return (
    <div className="film-roulette-overlay film-review-overlay" role="dialog" aria-modal="true">
      <section className="film-result film-review">
        <button className="film-review__close" type="button" aria-label="Закрыть" onClick={onClose}>
          <X size={20} />
        </button>
        <div className="film-result__topline"><p>{isLetter ? 'ВЫБОР БУКВЫ' : 'ТАЙТЛ НА СВОЁ УСМОТРЕНИЕ'}</p></div>
        <h1>{theme}</h1>
        <form className="film-review__form" onSubmit={submit}>
          <label className="film-review__review-field">
            <span>{isLetter ? 'Выбери букву' : 'Ссылка на IMDb'}</span>
            <input
              autoFocus
              type="text"
              value={value}
              onChange={(event) => { setValue(event.target.value); setError(''); }}
              placeholder={isLetter ? 'Например, И' : 'https://www.imdb.com/title/tt...'}
            />
          </label>
          <p>{isLetter
            ? 'Выбери букву, на которую будет начинаться тайтл, не выбирай сложные буквы по типу ъ, ь и подобные'
            : 'Выбери фильм или сериал на своё усмотрение и вставь ссылку на его страницу IMDb.'}</p>
          {(error || actionError) && <p className="film-review__error" role="alert">{error || actionError}</p>}
          <button className="gold-primary-action" type="submit" disabled={busy}>{isLetter ? 'Крутить барабан' : 'Перейти к просмотру'}</button>
        </form>
      </section>
    </div>
  );
}
