import { useEffect, useRef, useState } from 'react';
import type { BranchKind } from '../game/model';
import type { MovementStep } from '../game/forwardMovement';
import { animateSpecialMovement, getMovementDuration } from '../game/movementAnimation';
import type { BonusAction, LuckWheelEntry, OnlineGame, OnlinePlayer, ViewingAction } from '../game/online';
import { api, ApiError, errorMessage } from './api';

type Action =
  | { type: 'decline-last-turn' }
  | { type: 'roll'; id: string; previousMoveId: string | null; reverse: boolean }
  | { type: 'move'; rollId: string }
  | { type: 'choose-branch'; entry: number; kind: BranchKind }
  | { type: 'effect-notice-close'; noticeId: string }
  | { type: 'effect-notice-roll'; noticeId: string }
  | { type: 'pickpocket'; bonusId: string; targetId: number }
  | { type: 'steal-bonus'; bonusId: string; targetId: number; stolenId: string }
  | { type: 'place-disorientation'; bonusId: string; targetId: number; values: [number, number] }
  | { type: 'place-negativist'; bonusId: string; targetId: number }
  | { type: 'place-together-trap'; bonusId: string; targetId: number }
  | { type: 'place-green-elephant'; bonusId: string; targetId: number; entry: LuckWheelEntry }
  | { type: 'place-board-trap'; bonusId: string; cellKeys: string[]; theme?: string; boardHeight?: number }
  | { type: 'complete-bonus-challenge'; bonusId: string; value: number | null }
  | { type: 'arm-two-for-one'; bonusId: string }
  | { type: 'acknowledge-bonus-losses'; throughId: number }
  | ViewingAction
  | BonusAction;

type Animation = { step: MovementStep; from: number; progress: number };
type ActionResult = { game: OnlineGame; steps?: MovementStep[] };
const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
const outdatedApiMessage = 'Запущена старая версия API. Перезапусти npm run dev:api.';

export function useOnlineTurn(profile: OnlinePlayer, onExpired: (message: string) => void) {
  const [game, setGame] = useState<OnlineGame | null>(null);
  const [busy, setBusy] = useState<Action['type'] | null>(null);
  const [animation, setAnimation] = useState<Animation | null>(null);
  const [error, setError] = useState('');
  const pendingAction = useRef(false);
  const version = useRef(0);
  const alive = useRef(false);
  const pendingRollId = useRef<string | null>(null);

  function report(failure: unknown) {
    if (failure instanceof ApiError && failure.status === 401) {
      onExpired('Сессия истекла. Открой актуальную личную ссылку.');
    } else {
      setError(errorMessage(failure));
    }
  }

  useEffect(() => {
    alive.current = true;
    let active = true;
    let pending = false;
    async function refresh() {
      if (pending || pendingAction.current || document.hidden) return;
      const requestVersion = version.current;
      pending = true;
      try {
        const snapshot = await api<OnlineGame>('/game');
        if (active && requestVersion === version.current) {
          if (!Object.prototype.hasOwnProperty.call(snapshot, 'nextDiceCount')) {
            setGame(null);
            setError(outdatedApiMessage);
            return;
          }
          setGame(snapshot);
          setError((message) => message === outdatedApiMessage ? '' : message);
        }
      } catch (failure) {
        if (active && requestVersion === version.current) report(failure);
      } finally {
        pending = false;
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 5000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      alive.current = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [onExpired]);

  async function animate(steps: MovementStep[], from: number, firstStepPause = 420) {
    for (const [index, step] of steps.entries()) {
      if (!alive.current) return;
      if (!step.animation) {
        await wait(index === 0 ? firstStepPause : 420);
        if (!alive.current) return;
        setAnimation({ step, from, progress: 1 });
      } else {
        const duration = getMovementDuration(step.animation, from, step.position);
        setAnimation({ step, from, progress: 0 });
        await animateSpecialMovement(duration, (progress) => setAnimation({ step, from, progress }), () => alive.current);
      }
      from = step.position;
    }
  }

  async function perform(action: Action) {
    if (!game || pendingAction.current) return;
    pendingAction.current = true;
    version.current++;
    setBusy(action.type);
    setError('');
    try {
      const result = await api<ActionResult>('/game/actions', action);
      if (!alive.current) return;
      if (action.type === 'roll') {
        pendingRollId.current = null;
        await wait(5000);
      }
      if (action.type === 'effect-notice-roll') await wait(5000);
      if (action.type === 'move' || result.steps?.length) {
        if (result.steps?.length) {
          if (action.type === 'effect-notice-close') setGame({ ...game, effectNotice: null, branchChoice: null });
          const forgotSomething = action.type === 'bonus-confirm' && game.bonusWheel?.winnerId === 'forgot-something';
          if (forgotSomething) setGame({ ...game, bonusWheel: null });
          const start = game.players.find((player) => player.id === profile.id)!.position;
          await animate(result.steps, start, forgotSomething ? 1000 : 420);
          if (!result.steps[result.steps.length - 1].animation) await wait(380);
        }
        if (result.game.branchChoice !== null || result.game.viewing) await wait(2000);
      }
      if (alive.current) {
        setGame(result.game);
        return result.game;
      }
    } catch (failure) {
      if (!alive.current) return;
      if (failure instanceof ApiError && failure.status === 404) {
        setGame(null);
        setError(outdatedApiMessage);
      } else {
        report(failure);
      }
      if (failure instanceof ApiError && failure.status === 409) {
        pendingRollId.current = null;
        try {
          const snapshot = await api<OnlineGame>('/game');
          if (alive.current) setGame(snapshot);
        } catch (refreshFailure) {
          if (alive.current) report(refreshFailure);
        }
      }
    } finally {
      if (alive.current) {
        setBusy(null);
        setAnimation(null);
      }
      pendingAction.current = false;
    }
  }

  function roll() {
    if (!game || pendingAction.current) return;
    pendingRollId.current ??= crypto.randomUUID();
    void perform({ type: 'roll', id: pendingRollId.current, previousMoveId: game.lastMoveId, reverse: game.reversePending });
  }

  const players = game?.players || [profile];
  const movingPlayers = animation
    ? players.map((player) => player.id === profile.id ? {
        ...player,
        position: animation.step.position,
        routePosition: animation.step.routePosition,
        branchKind: animation.step.branchKind,
        branchId: animation.step.branchId,
        penaltyRouteId: animation.step.penaltyRouteId,
      } : player)
    : players;

  return { game, players: movingPlayers, busy, error, animation, roll, perform };
}
