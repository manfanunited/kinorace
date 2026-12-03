import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { GameBonus } from '../game/bonuses';

type Props = {
  bonus: GameBonus;
  onClose: () => void;
  onComplete: (result: string, modifier: number) => void;
};

const challengeLinks: Record<string, string> = {
  'word-eater': 'https://wordle.belousov.one/',
  'kino-encyclopedia': 'https://kinoguesser.ru/daily',
  'adults-section': 'https://www.rule34dle.org/ru/daily',
  'doesnt-add-up': 'https://shoditsa.ru/',
};

const challengeOutcomes: Record<string, Array<{ result: string; modifier: number }>> = {
  'word-eater': [
    { result: '1–2 попытки', modifier: 2 },
    { result: '3 попытки', modifier: 1 },
    { result: '4 попытки', modifier: 0 },
    { result: '5 попыток', modifier: -1 },
    { result: '6 попыток', modifier: -2 },
    { result: 'Не отгадал', modifier: -3 },
  ],
  'kino-encyclopedia': [
    { result: '0–150 очков', modifier: -2 },
    { result: '151–300 очков', modifier: -1 },
    { result: '301–400 очков', modifier: 0 },
    { result: '401–525 очков', modifier: 1 },
    { result: '526+ очков', modifier: 2 },
  ],
  'adults-section': [
    { result: '0–1 правильный ответ', modifier: -3 },
    { result: '2–3 правильных ответа', modifier: -2 },
    { result: '4 правильных ответа', modifier: -1 },
    { result: '5 правильных ответов', modifier: 0 },
    { result: '6–7 правильных ответов', modifier: 1 },
    { result: '8–9 правильных ответов', modifier: 2 },
    { result: '10 правильных ответов', modifier: 3 },
  ],
  'doesnt-add-up': [
    { result: '1–2 попытки', modifier: 2 },
    { result: '3–4 попытки', modifier: 1 },
    { result: '5–6 попыток', modifier: 0 },
    { result: '7–8 попыток', modifier: -1 },
    { result: '9–10 попыток', modifier: -2 },
    { result: 'Не отгадал', modifier: -3 },
  ],
};

export function BonusChallengeModal({ bonus, onClose, onComplete }: Props) {
  const [result, setResult] = useState('');
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState('');
  const isScoreChallenge = bonus.id === 'kino-encyclopedia';
  const isRule24 = bonus.id === 'adults-section';
  const link = challengeLinks[bonus.id];
  const outcomes = challengeOutcomes[bonus.id] || [];

  const getModifier = (value: number | null) => {
    if (bonus.id === 'word-eater') {
      if (value === null) return -3;
      if (value <= 2) return 2;
      if (value === 3) return 1;
      if (value === 5) return -1;
      if (value === 6) return -2;
      return 0;
    }
    if (bonus.id === 'kino-encyclopedia') {
      if (value! <= 150) return -2;
      if (value! <= 300) return -1;
      if (value! <= 400) return 0;
      if (value! <= 525) return 1;
      return 2;
    }
    if (bonus.id === 'adults-section') {
      if (value! <= 1) return -3;
      if (value! <= 3) return -2;
      if (value === 4) return -1;
      if (value === 5) return 0;
      if (value! <= 7) return 1;
      if (value! <= 9) return 2;
      return 3;
    }
    if (value === null) return -3;
    if (value <= 2) return 2;
    if (value <= 4) return 1;
    if (value <= 6) return 0;
    if (value <= 8) return -1;
    return -2;
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const numericResult = Number(result);
    const valid = failed || (
      result.trim() !== '' &&
      Number.isFinite(numericResult) &&
      numericResult >= 0 &&
      (isScoreChallenge ? numericResult <= 10000 : isRule24 ? numericResult <= 10 : numericResult <= (bonus.id === 'word-eater' ? 6 : 10))
    );
    if (!valid) {
      setError('Введи результат в указанном диапазоне или отметь, что не получилось отгадать.');
      return;
    }
    const resultValue = failed ? null : numericResult;
    const label = resultValue === null ? 'не отгадал' : `${resultValue}${isScoreChallenge ? ' очков' : isRule24 ? ' правильных ответов' : ' попыток'}`;
    onComplete(label, getModifier(resultValue));
  };

  return (
    <div className="film-roulette-overlay film-review-overlay" role="dialog" aria-modal="true">
      <section className="film-result film-review">
        <div className="film-result__topline"><p>ИСПЫТАНИЕ БОНУСА</p></div>
        <h1>{bonus.title}</h1>
        <p>{bonus.id === 'word-eater' || bonus.id === 'kino-encyclopedia' || bonus.id === 'adults-section' || bonus.id === 'doesnt-add-up'
          ? 'Пройди испытание по ссылке и укажи результат.'
          : bonus.description}</p>
        <a className="bonus-challenge__link" href={link} target="_blank" rel="noreferrer">Перейти к испытанию</a>
        <div className="bonus-challenge__outcomes" aria-label="Влияние результата на следующий бросок">
          {outcomes.map((outcome) => (
            <div className="bonus-challenge__outcome" key={outcome.result}>
              <span>{outcome.result}</span>
              <strong>{outcome.modifier > 0 ? `+${outcome.modifier}` : outcome.modifier} к броску</strong>
            </div>
          ))}
        </div>
        <form className="film-review__form" onSubmit={submit}>
          <label className="film-review__review-field bonus-challenge__field">
            <span>{isScoreChallenge ? 'Количество очков' : isRule24 ? 'Правильных ответов' : 'Количество попыток'}</span>
            <input
              className="bonus-challenge__input"
              type="number"
              min="0"
              max={isScoreChallenge ? 10000 : isRule24 ? 10 : bonus.id === 'word-eater' ? 6 : 10}
              value={result}
              disabled={failed}
              onChange={(event) => { setResult(event.target.value); setError(''); }}
            />
          </label>
          {!isScoreChallenge && <label className="film-review__long-duration">
            <input
              type="checkbox"
              checked={failed}
              onChange={(event) => { setFailed(event.target.checked); setError(''); }}
            />
            <span>Не отгадал</span>
          </label>}
          {error && <p className="film-review__error" role="alert">{error}</p>}
          <button className="gold-primary-action" type="submit">Зафиксировать результат</button>
        </form>
        <button
          className="film-review__close"
          type="button"
          aria-label="Закрыть испытание"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </section>
    </div>
  );
}
