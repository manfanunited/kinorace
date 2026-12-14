import { useEffect, useState, type FormEvent } from 'react';
import { adminPlayerStages, maxOnlinePlayers, type AdminPlayerSetup, type AdminPlayerStage, type OnlineRace, type OnlineSlot } from '../game/online';
import { boardCells, getRouteCellLabel, routeCells } from '../game/model';
import { api, ApiError, errorMessage } from './api';
import { useRaceCountdown } from './RacePanel';
import { AdminBonusControls } from '../components/AdminBonusControls';

type SlotList = { slots: OnlineSlot[] };

function AdminCurrentTitle({ title, busy, onSave }: {
  title: NonNullable<OnlineSlot['currentTitle']>;
  busy: boolean;
  onSave: (title: NonNullable<OnlineSlot['currentTitle']>) => void;
}) {
  const [type, setType] = useState(title.contentType);
  const [minutes, setMinutes] = useState(title.contentType === 'movie' ? title.minutes?.toString() ?? '' : '');
  const [seriesMinutes, setSeriesMinutes] = useState(title.contentType === 'series' ? title.minutes ?? 120 : 120);
  return (
    <details>
      <summary>Изменить тип или длительность тайтла</summary>
      <form className="online-form" onSubmit={(event) => {
        event.preventDefault();
        onSave({
          taskId: title.taskId,
          contentType: type,
          minutes: type === 'series' ? seriesMinutes : minutes ? Number(minutes) : null,
        });
      }}>
        <label>
          Тип тайтла
          <select value={type} onChange={(event) => setType(event.target.value === 'series' ? 'series' : 'movie')}>
            <option value="movie">Фильм</option>
            <option value="series">Сериал</option>
          </select>
        </label>
        {type === 'series' ? (
          <label>
            Время просмотра
            <select value={seriesMinutes} onChange={(event) => setSeriesMinutes(Number(event.target.value))}>
              <option value={120}>120 минут</option>
              <option value={240}>240 минут</option>
            </select>
          </label>
        ) : (
          <label>
            Длительность фильма, минут
            <input
              type="number"
              min={1}
              max={59999}
              value={minutes}
              placeholder="Неизвестна"
              onChange={(event) => setMinutes(event.target.value)}
            />
          </label>
        )}
        <button type="submit" className="gold-primary-action" disabled={busy}>Сохранить тайтл</button>
      </form>
    </details>
  );
}

export function OnlineAdmin() {
  const [slots, setSlots] = useState<OnlineSlot[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [rotation, setRotation] = useState<number | null>(null);
  const [removal, setRemoval] = useState<number | null>(null);
  const [move, setMove] = useState<(AdminPlayerSetup & { id: number }) | null>(null);
  const [resetCell, setResetCell] = useState<number | null>(null);
  const [resetAll, setResetAll] = useState(false);
  const [race, setRace] = useState<OnlineRace | null>(null);
  const [dailyLimitEnabled, setDailyLimitEnabled] = useState(true);
  const signedIn = slots !== null;
  const rosterLocked = race?.phase === 'last-turns' || race?.phase === 'finished';
  const countdown = useRaceCountdown(race ?? undefined);

  useEffect(() => {
    if (!signedIn || busy) return;
    let active = true;
    async function refresh() {
      try {
        const [{ race: current, dailyLimitEnabled: enabled }, players] = await Promise.all([
          api<{ race: OnlineRace; dailyLimitEnabled: boolean }>('/admin/race'),
          api<SlotList>('/admin/players'),
        ]);
        if (active) {
          setRace(current);
          setDailyLimitEnabled(enabled);
          setSlots(players.slots);
        }
      } catch (failure) {
        if (active && failure instanceof ApiError && failure.status === 401) setSlots(null);
      }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [signedIn, busy]);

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

  function changePlayer(id: number, action: 'move' | 'remove' | 'reset-cell', setup?: AdminPlayerSetup) {
    void run(async () => {
      const { slots } = await api<SlotList>(`/admin/players/${id}/${action}`, setup ?? {});
      setSlots(slots);
      setMove(null);
      setRemoval(null);
      setResetCell(null);
      setNotice(action === 'move' ? 'Позиция и этап обновлены.'
        : action === 'reset-cell' ? 'Сценарий текущей клетки начат заново.' : 'Игрок удалён.');
    });
  }

  function resetProgress() {
    void run(async () => {
      const result = await api<SlotList & { race: OnlineRace }>('/admin/reset-progress', { confirm: 'reset-progress' });
      setSlots(result.slots);
      setRace(result.race);
      setResetAll(false);
      setMove(null);
      setRemoval(null);
      setResetCell(null);
      setNotice('Прогресс очищен. Можно запускать новую гонку.');
    });
  }

  function changeRace(action: 'save' | 'start' | 'finish', durationSeconds?: number) {
    void run(async () => {
      const { race: current } = await api<{ race: OnlineRace }>('/admin/race', { action, durationSeconds });
      setRace(current);
      setNotice(action === 'start' ? 'Гонка началась.' : action === 'finish' ? 'Итоги зафиксированы.' : 'Таймер сохранён.');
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
            {race && <section className="online-admin-race">
              <h2>Таймер гонки <output>{countdown}</output></h2>
              <label className="online-daily-limit">
                <input
                  type="checkbox"
                  checked={dailyLimitEnabled}
                  disabled={busy}
                  onChange={(event) => {
                    const enabled = event.target.checked;
                    void run(async () => {
                      const result = await api<{ dailyLimitEnabled: boolean }>('/admin/daily-limit', { enabled });
                      setDailyLimitEnabled(result.dailyLimitEnabled);
                    });
                  }}
                />
                Ограничивать дневные броски (два, плюс один за «Киномана»)
              </label>
              {(race.phase === 'waiting' || race.phase === 'running') && (
                <form key={race.durationSeconds} className="online-form" onSubmit={(event) => {
                  event.preventDefault();
                  const form = new FormData(event.currentTarget);
                  const duration = Number(form.get('days')) * 86400 + Number(form.get('hours')) * 3600
                    + Number(form.get('minutes')) * 60 + Number(form.get('seconds'));
                  const submitter = (event.nativeEvent as SubmitEvent).submitter;
                  changeRace(submitter?.getAttribute('value') === 'start' ? 'start' : 'save', duration);
                }}>
                  <p>{race.phase === 'waiting' ? 'Гонка ещё не началась.' : 'Введи новое оставшееся время и сохрани таймер.'}</p>
                  <div className="online-race-duration">
                    <label>Дни<input name="days" type="number" min={0} max={366} defaultValue={Math.floor(race.durationSeconds / 86400)} required /></label>
                    <label>Часы<input name="hours" type="number" min={0} max={23} defaultValue={Math.floor(race.durationSeconds / 3600) % 24} required /></label>
                    <label>Минуты<input name="minutes" type="number" min={0} max={59} defaultValue={Math.floor(race.durationSeconds / 60) % 60} required /></label>
                    <label>Секунды<input name="seconds" type="number" min={0} max={59} defaultValue={race.durationSeconds % 60} required /></label>
                  </div>
                  <div className="online-actions">
                    <button className="film-result__secondary-action" type="submit" value="save" disabled={busy}>Сохранить таймер</button>
                    {race.phase === 'waiting' && <button className="gold-primary-action" type="submit" value="start" disabled={busy}>Запустить гонку</button>}
                  </div>
                </form>
              )}
              {race.phase === 'last-turns' && <>
                <p>Осталось последних ходов: {race.remaining.length}.</p>
                <button className="gold-primary-action" type="button" disabled={busy} onClick={() => changeRace('finish')}>Зафиксировать итоги</button>
              </>}
              {race.phase === 'finished' && <p>Гонка завершена. Итоги опубликованы игрокам.</p>}
            </section>}
            <section className="online-admin-race">
              <h2>Прогресс партии</h2>
              {resetAll ? <>
                <p>Все игроки вернутся на старт. История, положения и маршруты, бонусы, таймер и результаты будут сброшены. Профили и приглашения сохранятся.</p>
                <div className="online-actions">
                  <button type="button" className="gold-primary-action" disabled={busy} onClick={resetProgress}>Подтвердить сброс всей партии</button>
                  <button type="button" className="film-result__secondary-action" disabled={busy} onClick={() => setResetAll(false)}>Отмена</button>
                </div>
              </> : (
                <button type="button" className="film-result__secondary-action" disabled={busy} onClick={() => setResetAll(true)}>
                  Сбросить прогресс партии
                </button>
              )}
            </section>
            <div className="online-actions">
              <button
                type="button"
                className="gold-primary-action"
                disabled={busy || rosterLocked || slots.length >= maxOnlinePlayers}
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
                const titleStage = move && ['assigned', 'watching', 'review', 'reverse'].includes(move.stage);
                const canRecover = !rosterLocked || (race?.phase === 'last-turns' && race.remaining.includes(slot.id));
                return (
                  <li key={slot.id}>
                    <strong>{slot.name || `Игрок ${slot.id} · ожидает входа`}</strong>
                    {slot.stage && <span>{slot.stage}{slot.title && ` · «${slot.title}»`}</span>}
                    {slot.currentTitle && (
                      <>
                        <span>
                          {slot.currentTitle.contentType === 'movie' ? 'Фильм' : 'Сериал'}
                          {' · '}
                          {slot.currentTitle.minutes === null ? 'Длительность неизвестна' : `${slot.currentTitle.minutes} мин`}
                        </span>
                        {canRecover && (
                          <AdminCurrentTitle
                            key={JSON.stringify(slot.currentTitle)}
                            title={slot.currentTitle}
                            busy={busy}
                            onSave={(title) => void run(async () => {
                              const result = await api<SlotList>(`/admin/players/${slot.id}/edit-title`, title);
                              setSlots(result.slots);
                              setNotice('Данные текущего тайтла обновлены.');
                            })}
                          />
                        )}
                      </>
                    )}
                    {slot.name && <AdminBonusControls
                      bonuses={slot.bonuses}
                      busy={busy}
                      onChange={(action, bonusId) => run(async () => {
                        const result = await api<SlotList>(`/admin/players/${slot.id}/bonuses`, { action, bonusId });
                        setSlots(result.slots);
                        setNotice(action === 'grant' ? 'Бонус выдан.' : 'Бонус удалён.');
                      })}
                    />}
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
                          disabled={busy || !canRecover}
                          onClick={() => {
                            setRemoval(null);
                            setResetCell(null);
                            setMove({ id: slot.id, destination: slot.destination || 'main:0', stage: 'roll' });
                          }}
                        >
                          Позиция и этап
                        </button>
                      )}
                      {slot.name && <button
                        type="button"
                        className="film-result__secondary-action"
                        disabled={busy || !canRecover}
                        onClick={() => {
                          setMove(null);
                          setRemoval(null);
                          setResetCell(slot.id);
                        }}
                      >
                        Сбросить текущую клетку
                      </button>}
                      <button
                        type="button"
                        className="film-result__secondary-action"
                        disabled={busy || rosterLocked}
                        onClick={() => {
                          setMove(null);
                          setResetCell(null);
                          setRemoval(slot.id);
                        }}
                      >
                        Удалить игрока
                      </button>
                    </div>
                    {canRecover && move?.id === slot.id && (
                      <form className="online-form" onSubmit={(event) => {
                        event.preventDefault();
                        changePlayer(slot.id, 'move', move);
                      }}>
                        <label>
                          Клетка назначения
                          <select
                            value={move.destination}
                            disabled={rosterLocked}
                            onChange={(event) => setMove({ ...move, destination: event.target.value })}
                          >
                            <optgroup label="Основное поле">
                              {boardCells.map((cell) => <option key={cell.id} value={`main:${cell.id}`}>{cell.name || `Клетка ${cell.id}`}</option>)}
                            </optgroup>
                            <optgroup label="Развилки и штрафные пути">
                              {routeCells.map((cell) => <option key={cell.id} value={`route:${cell.id}`}>{getRouteCellLabel(cell.id)}</option>)}
                            </optgroup>
                          </select>
                        </label>
                        <label>
                          Этап
                          <select value={move.stage} onChange={(event) => setMove({ ...move, stage: event.target.value as AdminPlayerStage })}>
                            {Object.entries(adminPlayerStages).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                          </select>
                        </label>
                        {titleStage && <>
                          <label>
                            Название тайтла
                            <input
                              value={move.title ?? ''}
                              maxLength={160}
                              placeholder={move.destination === slot.destination && slot.title ? slot.title : 'Название тайтла'}
                              onChange={(event) => setMove({ ...move, title: event.target.value })}
                            />
                          </label>
                          <label>
                            Тип тайтла
                            <select
                              value={move.contentType ?? ''}
                              onChange={(event) => setMove({ ...move, contentType: (event.target.value || undefined) as AdminPlayerSetup['contentType'] })}
                            >
                              <option value="">По теме клетки или текущему тайтлу</option>
                              <option value="movie">Фильм</option>
                              <option value="series">Сериал</option>
                            </select>
                          </label>
                          <label>
                            Продолжительность для сериала
                            <select
                              value={move.duration ?? ''}
                              onChange={(event) => setMove({ ...move, duration: event.target.value ? Number(event.target.value) as 120 | 240 : undefined })}
                            >
                              <option value="">По правилам клетки</option>
                              <option value="120">120 минут</option>
                              <option value="240">240 минут</option>
                            </select>
                          </label>
                        </>}
                        <p>Незавершённые действия будут заменены выбранным этапом. История завершённых действий сохранится.</p>
                        <div className="online-actions">
                          <button type="submit" className="gold-primary-action" disabled={busy}>Применить позицию и этап</button>
                          <button type="button" className="film-result__secondary-action" disabled={busy} onClick={() => setMove(null)}>Отмена</button>
                        </div>
                      </form>
                    )}
                    {canRecover && resetCell === slot.id && (
                      <>
                        <p>Игрок останется на этой клетке и пройдёт её сценарий заново. История завершённых действий сохранится.</p>
                        <div className="online-actions">
                          <button type="button" className="gold-primary-action" disabled={busy} onClick={() => changePlayer(slot.id, 'reset-cell')}>Начать клетку заново</button>
                          <button type="button" className="film-result__secondary-action" disabled={busy} onClick={() => setResetCell(null)}>Отмена</button>
                        </div>
                      </>
                    )}
                    {!rosterLocked && removal === slot.id && (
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
