import { useState } from 'react';
import { gameBonuses } from '../game/bonuses';
import type { OnlineSlot } from '../game/online';

const stateLabels = { active: 'действует', used: 'израсходован', placed: 'на поле' };

export function AdminBonusControls({ bonuses, busy, onChange }: {
  bonuses: OnlineSlot['bonuses'];
  busy: boolean;
  onChange: (action: 'grant' | 'remove', id: string) => Promise<void>;
}) {
  const [grant, setGrant] = useState('');
  const [remove, setRemove] = useState('');
  const selected = bonuses.find(({ id }) => id === remove);

  return (
    <details className="online-admin-bonuses">
      <summary>Бонусы игрока ({bonuses.length})</summary>
      <form className="online-form" onSubmit={(event) => {
        event.preventDefault();
        if (grant) void onChange('grant', grant).then(() => setGrant(''));
      }}>
        <label>
          Выдать бонус
          <select value={grant} onChange={(event) => setGrant(event.target.value)} required>
            <option value="">Выбери бонус</option>
            {gameBonuses.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
          </select>
        </label>
        <button type="submit" className="gold-primary-action" disabled={busy || !grant}>Выдать</button>
      </form>
      {bonuses.length > 0 && <form className="online-form" onSubmit={(event) => {
        event.preventDefault();
        if (selected) void onChange('remove', selected.id).then(() => setRemove(''));
      }}>
        <label>
          Удалить бонус
          <select value={selected?.id ?? ''} onChange={(event) => setRemove(event.target.value)} required>
            <option value="">Выбери бонус игрока</option>
            {bonuses.map(({ id, title, state }, index) => (
              <option key={id} value={id}>{index + 1}. {title} · {stateLabels[state]}</option>
            ))}
          </select>
        </label>
        <button type="submit" className="film-result__secondary-action" disabled={busy || !selected}>Удалить</button>
      </form>}
    </details>
  );
}
