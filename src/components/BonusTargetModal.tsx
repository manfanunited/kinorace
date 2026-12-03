import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { Player, PlayerBonus } from '../game/model';
import { canStealBonus } from '../game/bonuses';

type Props = {
  owner: Player;
  bonus: PlayerBonus;
  players: Player[];
  onCancel: () => void;
  onConfirm: (details: {
    targetPlayerId: number;
    values?: [number, number];
    customTitle?: string;
    customImdbUrl?: string;
    targetBonusId?: string;
  }) => void;
};

export function BonusTargetModal({ owner, bonus, players, onCancel, onConfirm }: Props) {
  const [targetPlayerId, setTargetPlayerId] = useState<number | null>(null);
  const [firstValue, setFirstValue] = useState('1');
  const [secondValue, setSecondValue] = useState('6');
  const [customTitle, setCustomTitle] = useState('');
  const [customImdbUrl, setCustomImdbUrl] = useState('');
  const [targetBonusId, setTargetBonusId] = useState('');
  const [error, setError] = useState('');
  const targets = players.filter((player) => player.id !== owner.id);
  const selectedTarget = targets.find((player) => player.id === targetPlayerId);
  const effectId = bonus.effectId;
  const eligibleTargets = targets.filter((player) => {
    const active = player.activeBonuses || [];
    if (effectId === 'disorientation') return !active.some((item) => item.effectId === 'disorientation');
    if (effectId === 'pickpocket') return active.some((item) => item.category === 'positive');
    if (effectId === 'negativist') return active.filter((item) => item.effectId === 'negativist').length < 2;
    if (effectId === 'thief-not-steal') return active.some((item) => canStealBonus(owner, item));
    return true;
  });
  const selectedBonuses = (selectedTarget?.activeBonuses || []).filter((item) => canStealBonus(owner, item));

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedTarget) {
      setError('Выбери игрока.');
      return;
    }
    if (effectId === 'disorientation' && firstValue === secondValue) {
      setError('Выбери два разных значения кубика.');
      return;
    }
    if (effectId === 'green-elephant' && !customTitle.trim()) {
      setError('Введи название тайтла.');
      return;
    }
    if (effectId === 'thief-not-steal' && !selectedBonuses.some((item) => item.id === targetBonusId)) {
      setError('Выбери эффект для кражи.');
      return;
    }
    onConfirm({
      targetPlayerId: selectedTarget.id,
      ...(effectId === 'disorientation' ? { values: [Number(firstValue), Number(secondValue)] as [number, number] } : {}),
      ...(effectId === 'green-elephant' ? { customTitle: customTitle.trim(), customImdbUrl: customImdbUrl.trim() || undefined } : {}),
      ...(effectId === 'thief-not-steal' ? { targetBonusId } : {}),
    });
  };

  return (
    <div className="film-roulette-overlay film-review-overlay" role="dialog" aria-modal="true">
      <section className="film-result film-review">
        <button
          className="film-review__close"
          type="button"
          aria-label="Закрыть выбор цели"
          onClick={onCancel}
        >
          <X size={20} />
        </button>
        <div className="film-result__topline"><p>УСТАНОВКА ЛОВУШКИ</p></div>
        <h1>{bonus.title}</h1>
        <p>{bonus.description}</p>
        <form className="film-review__form" onSubmit={submit}>
          <label className="film-review__review-field">
            <span>Выбери игрока</span>
            <select
              className="bonus-target__select"
              value={targetPlayerId ?? ''}
              onChange={(event) => { setTargetPlayerId(event.target.value ? Number(event.target.value) : null); setTargetBonusId(''); setError(''); }}
            >
              <option value="">Игрок…</option>
              {eligibleTargets.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}
            </select>
          </label>
          {effectId === 'disorientation' && <div className="bonus-target__values">
            <label><span>Значение 1</span>
              <select className="bonus-target__select" value={firstValue} onChange={(event) => setFirstValue(event.target.value)}>
                {[1, 2, 3, 4, 5, 6].map((value) => <option key={value}>{value}</option>)}
              </select>
            </label>
            <label><span>Значение 2</span>
              <select className="bonus-target__select" value={secondValue} onChange={(event) => setSecondValue(event.target.value)}>
                {[1, 2, 3, 4, 5, 6].map((value) => <option key={value}>{value}</option>)}
              </select>
            </label>
          </div>}
          {effectId === 'green-elephant' && <>
            <label className="film-review__review-field">
              <span>Название тайтла</span>
              <input value={customTitle} onChange={(event) => setCustomTitle(event.target.value)} />
            </label>
            <label className="film-review__review-field">
              <span>Ссылка на IMDb (необязательно)</span>
              <input value={customImdbUrl} onChange={(event) => setCustomImdbUrl(event.target.value)} />
            </label>
          </>}
          {effectId === 'thief-not-steal' && selectedTarget && <label className="film-review__review-field">
            <span>Эффект для кражи</span>
            <select
              className="bonus-target__select"
              value={targetBonusId}
              onChange={(event) => setTargetBonusId(event.target.value)}
            >
              <option value="">Эффект…</option>
              {selectedBonuses.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
            </select>
          </label>}
          {error && <p className="film-review__error" role="alert">{error}</p>}
          <button className="gold-primary-action" type="submit">Подтвердить ловушку</button>
        </form>
      </section>
    </div>
  );
}
