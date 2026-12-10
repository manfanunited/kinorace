import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { GameBonus } from '../game/bonuses';
import { bonusChallenges, getChallengeResult } from '../game/bonusChallenges';

type Props = {
  bonus: GameBonus;
  busy?: boolean;
  actionError?: string;
  onClose: () => void;
  onComplete: (result: string, modifier: number, value: number | null) => void;
};

export function BonusChallengeModal({ bonus, busy, actionError, onClose, onComplete }: Props) {
  const [result, setResult] = useState('');
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState('');
  const challenge = bonusChallenges[bonus.id];
  if (!challenge) return null;
  const outcomes = challenge.failedModifier === undefined ? challenge.outcomes
    : [...challenge.outcomes, { result: 'Не отгадал', modifier: challenge.failedModifier }];

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const value = failed ? null : Number(result);
    const outcome = failed || result.trim() !== '' ? getChallengeResult(bonus.id, value) : undefined;
    if (!outcome) {
      setError('Введи результат в указанном диапазоне.');
      return;
    }
    onComplete(outcome.label, outcome.modifier, value);
  };

  return (
    <div className="film-roulette-overlay film-review-overlay" role="dialog" aria-modal="true">
      <section className="film-result film-review">
        <div className="film-result__topline"><p>ИСПЫТАНИЕ БОНУСА</p></div>
        <h1>{bonus.title}</h1>
        <p>Пройди испытание по ссылке и укажи результат.</p>
        <a className="bonus-challenge__link" href={challenge.link} target="_blank" rel="noreferrer">Перейти к испытанию</a>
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
            <span>{challenge.field}</span>
            <input
              className="bonus-challenge__input"
              type="number"
              min={challenge.min}
              max={challenge.max}
              value={result}
              disabled={failed || busy}
              onChange={(event) => { setResult(event.target.value); setError(''); }}
            />
          </label>
          {challenge.failedModifier !== undefined && <label className="film-review__long-duration">
            <input
              type="checkbox"
              checked={failed}
              disabled={busy}
              onChange={(event) => { setFailed(event.target.checked); setError(''); }}
            />
            <span>Не отгадал</span>
          </label>}
          {(error || actionError) && <p className="film-review__error" role="alert">{error || actionError}</p>}
          <button className="gold-primary-action" type="submit" disabled={busy}>Зафиксировать результат</button>
        </form>
        <button
          className="film-review__close"
          type="button"
          aria-label="Закрыть испытание"
          disabled={busy}
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </section>
    </div>
  );
}
