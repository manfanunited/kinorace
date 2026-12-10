import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { Player, PlayerBonus } from '../game/model';
import { canStealBonus, togetherTrapId } from '../game/bonuses';
import type { CustomTitleType } from '../game/customWheelMovie';

type Props = {
  owner: Player;
  bonus: PlayerBonus;
  players: Player[];
  busy?: boolean;
  actionError?: string;
  chooseTitleType?: boolean;
  onCancel: () => void;
  onConfirm: (details: {
    targetPlayerId: number;
    values?: [number, number];
    customTitle?: string;
    customImdbUrl?: string;
    customType?: CustomTitleType;
    targetBonusId?: string;
  }) => void;
};

export function BonusTargetModal({ owner, bonus, players, busy, actionError, chooseTitleType, onCancel, onConfirm }: Props) {
  const [targetPlayerId, setTargetPlayerId] = useState<number | null>(null);
  const [firstValue, setFirstValue] = useState('1');
  const [secondValue, setSecondValue] = useState('6');
  const [customTitle, setCustomTitle] = useState('');
  const [customImdbUrl, setCustomImdbUrl] = useState('');
  const [customType, setCustomType] = useState<CustomTitleType>('movie');
  const [targetBonusId, setTargetBonusId] = useState('');
  const [error, setError] = useState('');
  const targets = players.filter((player) => player.id !== owner.id);
  const effectId = bonus.effectId;
  const eligibleTargets = targets.filter((player) => {
    const active = player.activeBonuses || [];
    if (effectId === 'disorientation') return !active.some((item) =>
      item.effectId === 'disorientation' && item.targetPlayerId === player.id,
    );
    if (effectId === 'pickpocket') return active.some((item) => item.category === 'positive');
    if (effectId === 'negativist') return active.filter((item) => item.effectId === 'negativist' && item.targetPlayerId === player.id).length < 2;
    if (effectId === 'thief-not-steal') return active.some((item) => canStealBonus(owner, item));
    return true;
  });
  const selectedTarget = eligibleTargets.find((player) => player.id === targetPlayerId);
  const selectedBonuses = (selectedTarget?.activeBonuses || []).filter((item) => canStealBonus(owner, item));

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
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
      ...(effectId === 'green-elephant' ? { customTitle: customTitle.trim(), customImdbUrl: customImdbUrl.trim() || undefined, customType } : {}),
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
          disabled={busy}
          onClick={onCancel}
        >
          <X size={20} />
        </button>
        <div className="film-result__topline"><p>УСТАНОВКА ЛОВУШКИ</p></div>
        <h1>{bonus.title}</h1>
        <p>{bonus.description}</p>
        <p>{effectId === togetherTrapId ? 'Примени ловушку во время выбора или просмотра своего тайтла.' : 'Ловушку можно применить в любой момент.'}
          {' '}Если закрыть окно, она останется во вкладке «Действующие эффекты».</p>
        {effectId === togetherTrapId && !eligibleTargets.length && <p>Сейчас нет подходящих игроков в пределах трёх шагов.</p>}
        <form className="film-review__form" onSubmit={submit}>
          <label className="film-review__review-field">
            <span>Выбери игрока</span>
            <select
              className="bonus-target__select"
              value={selectedTarget?.id ?? ''}
              disabled={busy || !eligibleTargets.length}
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
            {chooseTitleType && <label className="film-review__review-field">
              <span>Тип тайтла</span>
              <select className="bonus-target__select" value={customType} onChange={(event) => setCustomType(event.target.value as CustomTitleType)}>
                <option value="movie">Фильм</option>
                <option value="series">Сериал</option>
              </select>
            </label>}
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
          {!eligibleTargets.length && <p>Пока нет игроков, на которых можно применить ловушку.</p>}
          {(error || actionError) && <p className="film-review__error" role="alert">{error || actionError}</p>}
          <button className="gold-primary-action" type="submit" disabled={busy || !eligibleTargets.length}>Подтвердить ловушку</button>
        </form>
      </section>
    </div>
  );
}
