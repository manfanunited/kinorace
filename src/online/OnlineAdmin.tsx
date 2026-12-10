import { useEffect, useState, type FormEvent } from 'react';
import { maxOnlinePlayers, type OnlineSlot } from '../game/online';
import { boardCells, getRouteCellLabel, routeCells } from '../game/model';
import { api, ApiError, errorMessage } from './api';

type SlotList = { slots: OnlineSlot[] };

export function OnlineAdmin() {
  const [slots, setSlots] = useState<OnlineSlot[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [rotation, setRotation] = useState<number | null>(null);
  const [removal, setRemoval] = useState<number | null>(null);
  const [move, setMove] = useState<{ id: number; destination: string } | null>(null);

  useEffect(() => {
    let active = true;
    api<SlotList>('/admin/players').then(({ slots }) => {
      if (active) setSlots(slots);
    }).catch((failure: unknown) => {
      if (active && !(failure instanceof ApiError && failure.status === 401)) setError(errorMessage(failure));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) setSlots(null);
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = new FormData(event.currentTarget).get('password');
    void run(async () => {
      await api('/admin/login', { password });
      setSlots((await api<SlotList>('/admin/players')).slots);
    });
  }

  function changePlayer(id: number, action: 'move' | 'remove', destination?: string) {
    void run(async () => {
      const { slots } = await api<SlotList>(`/admin/players/${id}/${action}`, { destination });
      setSlots(slots);
      setMove(null);
      setRemoval(null);
      setNotice(action === 'move' ? 'Игрок перемещён.' : 'Игрок удалён.');
    });
  }

  return (
    <main className="online-screen">
      <section className="film-result online-panel">
        <h1>Панель администратора</h1>
        {loading ? <p>Загрузка…</p> : slots === null ? (
          <form className="online-form" onSubmit={login}>
            <label>
              Пароль
              <input
                type="password"
                name="password"
                autoComplete="current-password"
                required
              />
            </label>
            <button type="submit" className="gold-primary-action" disabled={busy}>Войти</button>
          </form>
        ) : (
          <>
            <div className="online-actions">
              <button
                type="button"
                className="gold-primary-action"
                disabled={busy || slots.length >= maxOnlinePlayers}
                onClick={() => void run(async () => {
                  setSlots((await api<SlotList>('/admin/players', {})).slots);
                })}
              >
                Добавить игрока
              </button>
              <button
                type="button"
                className="film-result__secondary-action"
                disabled={busy}
                onClick={() => void run(async () => {
                  await api('/admin/logout', {});
                  setSlots(null);
                  setRotation(null);
                })}
              >
                Выйти
              </button>
            </div>
            <p>Игроки: {slots.length} из {maxOnlinePlayers}</p>
            <ul className="online-slots">
              {slots.map((slot) => {
                const link = `${location.origin}/join#${slot.inviteToken}`;
                return (
                  <li key={slot.id}>
                    <strong>{slot.name || `Игрок ${slot.id} · ожидает входа`}</strong>
                    <input
                      aria-label={`Ссылка игрока ${slot.id}`}
                      value={link}
                      readOnly
                      onFocus={(event) => event.target.select()}
                    />
                    {rotation === slot.id ? (
                      <>
                        <p>Старая ссылка и открытые сессии игрока перестанут работать.</p>
                        <div className="online-actions">
                          <button
                            type="button"
                            className="gold-primary-action"
                            disabled={busy}
                            onClick={() => void run(async () => {
                              setSlots((await api<SlotList>(`/admin/players/${slot.id}/invite`, {})).slots);
                              setRotation(null);
                              setNotice('Ссылка заменена.');
                            })}
                          >
                            Заменить
                          </button>
                          <button type="button" className="film-result__secondary-action" onClick={() => setRotation(null)} disabled={busy}>
                            Отмена
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="online-actions">
                        <button
                          type="button"
                          className="film-result__secondary-action"
                          disabled={busy}
                          onClick={() => void run(async () => {
                            await navigator.clipboard.writeText(link);
                            setNotice('Ссылка скопирована.');
                          })}
                        >
                          Копировать
                        </button>
                        <button type="button" className="film-result__secondary-action" onClick={() => setRotation(slot.id)} disabled={busy}>
                          Сменить ссылку
                        </button>
                      </div>
                    )}
                    <div className="online-actions">
                      {slot.name && (
                        <button
                          type="button"
                          className="film-result__secondary-action"
                          disabled={busy}
                          onClick={() => {
                            setRemoval(null);
                            setMove({ id: slot.id, destination: slot.destination || 'main:0' });
                          }}
                        >
                          Переместить
                        </button>
                      )}
                      <button
                        type="button"
                        className="film-result__secondary-action"
                        disabled={busy}
                        onClick={() => {
                          setMove(null);
                          setRemoval(slot.id);
                        }}
                      >
                        Удалить игрока
                      </button>
                    </div>
                    {move?.id === slot.id && (
                      <form className="online-form" onSubmit={(event) => {
                        event.preventDefault();
                        changePlayer(slot.id, 'move', move.destination);
                      }}>
                        <label>
                          Клетка назначения
                          <select
                            value={move.destination}
                            onChange={(event) => setMove({ id: slot.id, destination: event.target.value })}
                          >
                            <optgroup label="Основное поле">
                              {boardCells.map((cell) => <option key={cell.id} value={`main:${cell.id}`}>{cell.name || `Клетка ${cell.id}`}</option>)}
                            </optgroup>
                            <optgroup label="Развилки и штрафные пути">
                              {routeCells.map((cell) => <option key={cell.id} value={`route:${cell.id}`}>{getRouteCellLabel(cell.id)}</option>)}
                            </optgroup>
                          </select>
                        </label>
                        <p>Незавершённый ход или просмотр будет отменён.</p>
                        <div className="online-actions">
                          <button type="submit" className="gold-primary-action" disabled={busy}>Подтвердить перенос</button>
                          <button type="button" className="film-result__secondary-action" disabled={busy} onClick={() => setMove(null)}>Отмена</button>
                        </div>
                      </form>
                    )}
                    {removal === slot.id && (
                      <>
                        <p>Удалить профиль и историю игрока? Его ссылка и сессии перестанут работать.</p>
                        <div className="online-actions">
                          <button type="button" className="gold-primary-action" disabled={busy} onClick={() => changePlayer(slot.id, 'remove')}>Подтвердить удаление</button>
                          <button type="button" className="film-result__secondary-action" disabled={busy} onClick={() => setRemoval(null)}>Отмена</button>
                        </div>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
        {error && <p className="film-review__error" role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
      </section>
    </main>
  );
}
