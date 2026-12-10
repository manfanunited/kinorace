import { useEffect, useState } from 'react';
import { Trophy, X } from 'lucide-react';
import type { OnlineRace } from '../game/online';

export function useRaceCountdown(race?: OnlineRace) {
  const [anchor, setAnchor] = useState<{ deadline: number; receivedAt: number; localDeadline: number } | null>(null);
  const [tick, setTick] = useState(() => performance.now());
  const deadline = race?.deadline;
  const serverTime = race?.serverTime;
  const running = race?.phase === 'running';

  useEffect(() => {
    if (!running || deadline == null || serverTime === undefined) return;
    const receivedAt = performance.now();
    const localDeadline = receivedAt + deadline - serverTime;
    setAnchor((current) => current?.deadline === deadline ? current : { deadline, receivedAt, localDeadline });
  }, [running, deadline, serverTime]);

  useEffect(() => {
    if (!running) return;
    const update = () => setTick(performance.now());
    update();
    const timer = window.setInterval(update, 100);
    return () => window.clearInterval(timer);
  }, [running]);

  if (!race) return undefined;
  const remaining = race.deadline === null ? race.durationSeconds * 1000
    : running && anchor?.deadline === race.deadline ? anchor.localDeadline - Math.max(tick, anchor.receivedAt)
      : race.deadline - (race.endedAt ?? race.serverTime);
  const seconds = Math.max(0, Math.ceil(remaining / 1000));
  return [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, '0')).join(':');
}

export function RacePanel({ race, playerId, busy, onDecline }: {
  race: OnlineRace;
  playerId: number;
  busy: boolean;
  onDecline: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [celebrated, setCelebrated] = useState(() => sessionStorage.getItem('kinorace-celebrated'));
  const victory = race.winnerId === playerId;
  const victoryKey = `${playerId}:${race.endedAt}`;
  const celebrate = victory && celebrated !== victoryKey;
  const canDecline = race.remaining.includes(playerId);
  const final = race.phase === 'finished';
  if (race.phase === 'waiting' || race.phase === 'running') return null;

  function close() {
    if (celebrate) {
      sessionStorage.setItem('kinorace-celebrated', victoryKey);
      setCelebrated(victoryKey);
    }
    setOpen(false);
  }

  return (
    <>
      <aside className="online-race-status" aria-label="Результаты гонки">
        <button className="header-nav-button" type="button" onClick={() => setOpen(true)}>
          {final ? 'Итоги гонки' : 'Последние ходы'}
        </button>
        {canDecline && <button className="header-nav-button" type="button" disabled={busy} onClick={onDecline}>
          Отказаться от последнего хода
        </button>}
      </aside>
      {(open || celebrate) && (
        <div className="film-roulette-overlay online-race-overlay" role="dialog" aria-modal="true" aria-label="Результаты гонки">
          <section className={`film-result online-race-results${celebrate ? ' online-race-results--victory' : ''}`}>
            <button type="button" className="film-review__close" aria-label="Закрыть" onClick={close}><X size={24} /></button>
            {celebrate && <Trophy size={52} aria-hidden="true" />}
            <h1>{celebrate ? 'Ты победил в Киногонке!' : final ? 'Итоги Киногонки' : 'Последние ходы'}</h1>
            {!final && <p>Победитель уже определён. Осталось последних ходов: {race.remaining.length}.</p>}
            <div className="online-race-table">
              <table>
                <thead><tr><th>Место</th><th>Игрок</th><th>Клетка</th><th>Просмотры</th><th>Пропуски</th><th>Очки</th></tr></thead>
                <tbody>
                  {race.results.map((place, index) => (
                    <tr key={place.id} className={place.id === playerId ? 'online-race-table__current' : undefined}>
                      <td>{!final && index > 0 ? '—' : index + 1}</td>
                      <td>{place.name}</td>
                      <td>{place.cell}</td>
                      <td>{place.watched}</td>
                      <td>{place.skipped}</td>
                      <td>{place.points.toLocaleString('ru-RU', { maximumFractionDigits: 2 })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button type="button" className="gold-primary-action" onClick={close}>Продолжить</button>
          </section>
        </div>
      )}
    </>
  );
}
