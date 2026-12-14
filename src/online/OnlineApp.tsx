import { useCallback, useEffect, useRef, useState } from 'react';
import { GameBoard } from '../components/GameBoard';
import { GameHeader } from '../components/GameHeader';
import { RacePanel, useRaceCountdown } from './RacePanel';
import { GameActionButton } from '../components/GameActionButton';
import { GameInfoModal } from '../components/GameInfoModal';
import { DiceTray } from '../components/DiceTray';
import { EffectResultModal } from '../components/EffectResultModal';
import { BonusRoulette } from '../components/BonusRoulette';
import { BonusTargetModal } from '../components/BonusTargetModal';
import { BonusChallengeModal } from '../components/BonusChallengeModal';
import { TrapPlacementPanel } from '../components/TrapPlacementPanel';
import { BranchChoiceModal } from '../components/BranchChoiceModal';
import { SharedWatchInviteModal } from '../components/SharedWatchInviteModal';
import { PlayerPage } from '../components/PlayerPage';
import { PlayerCustomization } from '../components/PlayerCustomization';
import { boardCells } from '../game/model';
import { boardThemeOptions } from '../game/cellRules';
import { isBoardTrap } from '../game/effectState';
import { togetherTrapId } from '../game/bonuses';
import { dailyRollLimitMessage, type OnlinePlayer, type ViewingAction } from '../game/online';
import { useMapDrag } from '../hooks/useMapDrag';
import { api, ApiError, errorMessage } from './api';
import { OnlineAdmin } from './OnlineAdmin';
import { useOnlineTurn } from './useOnlineTurn';
import { OnlineViewingModal } from './OnlineViewingModal';
import './online.css';

type Me = { profile: OnlinePlayer | null };
type ExpireSession = (message: string) => void;
const expiredMessage = 'Сессия истекла. Открой актуальную личную ссылку.';
const playerTrapIds = ['pickpocket', 'thief-not-steal', 'disorientation', 'negativist', 'green-elephant', togetherTrapId];
const placementThemes = [...boardThemeOptions().keys()].sort((left, right) => left.localeCompare(right, 'ru'));
const unauthorized = (error: unknown) => error instanceof ApiError && error.status === 401;

function ProfileForm({ profile, onSave, onCancel, onExpired }: {
  profile: OnlinePlayer | null;
  onSave: (player: OnlinePlayer) => void;
  onCancel: () => void;
  onExpired: ExpireSession;
}) {
  const [icons, setIcons] = useState<string[] | null>(null);
  const [availabilityError, setAvailabilityError] = useState('');
  const [refreshIcons, setRefreshIcons] = useState(0);

  useEffect(() => {
    let active = true;
    let loading = false;
    async function refresh() {
      if (loading || document.hidden) return;
      loading = true;
      try {
        const { icons } = await api<{ icons: string[] }>('/me/icons');
        if (active) {
          setIcons(icons);
          setAvailabilityError('');
        }
      } catch (failure) {
        if (!active) return;
        if (unauthorized(failure)) onExpired(expiredMessage);
        else setAvailabilityError(errorMessage(failure));
      } finally {
        loading = false;
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 5000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [onExpired, refreshIcons]);

  async function save(name: string, color: string, icon: string) {
    try {
      const { profile: saved } = await api<Me>('/me/profile', { name, color, icon });
      if (saved) onSave(saved);
    } catch (failure) {
      if (unauthorized(failure)) onExpired(expiredMessage);
      else {
        if (failure instanceof ApiError && failure.status === 409) setRefreshIcons((value) => value + 1);
        return errorMessage(failure);
      }
    }
  }

  return (
    <PlayerCustomization
      player={profile}
      subtitle={profile ? 'МОЙ МАРКЕР' : 'ПЕРВЫЙ ВХОД'}
      availableIcons={icons || []}
      availabilityError={availabilityError || (icons === null ? 'Загружаем доступные картинки…' : undefined)}
      onClose={profile?.icon ? onCancel : undefined}
      onSave={save}
    />
  );
}

function OnlineField({ profile, onEdit, onExpired }: {
  profile: OnlinePlayer;
  onEdit: () => void;
  onExpired: ExpireSession;
}) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [section, setSection] = useState('');
  const [diceDirection, setDiceDirection] = useState<'forward' | 'backward' | null>(null);
  const [closedViewing, setClosedViewing] = useState<string | null>(null);
  const [closedBonusWheel, setClosedBonusWheel] = useState<string | null>(null);
  const [closedChallenge, setClosedChallenge] = useState<string | null>(null);
  const [targetBonusId, setTargetBonusId] = useState<string | null>(null);
  const [trapChoices, setTrapChoices] = useState<{ key: string; hidden: boolean }[]>([]);
  const [trapBoardHeight, setTrapBoardHeight] = useState<number>();
  const [trapTheme, setTrapTheme] = useState('');
  const [openReview, setOpenReview] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [leaving, setLeaving] = useState(false);
  const mapDrag = useMapDrag();
  const { game, players, busy, error: turnError, animation, roll, perform } = useOnlineTurn(profile, onExpired);
  const race = game?.race;
  const countdown = useRaceCountdown(race);
  const raceLocked = !race || race.phase === 'waiting' || race.phase === 'finished' ||
    (race.phase === 'last-turns' && !race.remaining.includes(profile.id));
  const selected = players.find((player) => player.id === selectedId) ??
    (selectedId === profile.id ? profile : undefined);
  const currentPlayer = players.find((player) => player.id === profile.id) ?? profile;
  const targetBonus = currentPlayer.activeBonuses?.find(({ id, effectId }) =>
    id === targetBonusId && playerTrapIds.includes(effectId),
  );
  const placementBonus = currentPlayer.activeBonuses?.find(({ id, effectId }) =>
    id === targetBonusId && isBoardTrap(effectId),
  );
  const requiredTrapCells = placementBonus?.effectId === 'sticky-slime' ? 2 : 1;
  const trapCells = trapChoices.map(({ key }) => key);
  const pendingRoll = game?.pendingRoll;
  const reversePending = Boolean(game?.reversePending);
  const holdOnActive = Boolean(game?.holdOnUntil && Date.now() < game.holdOnUntil);
  const disorientationValues = pendingRoll ? pendingRoll.disorientationValues
    : !reversePending && currentPlayer.branchKind !== 'short'
      ? currentPlayer.activeBonuses?.find(({ effectId, targetPlayerId }) =>
        effectId === 'disorientation' && targetPlayerId === currentPlayer.id,
      )?.triggerValues
      : undefined;
  const diceSides = pendingRoll?.sides ?? game?.nextDiceSides ?? (game?.nextDiceCount === 2 ? [6, 6] : [6]);
  const diceOpen = diceDirection === (reversePending ? 'backward' : 'forward');
  const atFinish = (players.find((player) => player.id === profile.id)?.position ?? 0) >= boardCells.length - 1;
  const branchChoice = game?.branchChoice;
  const viewing = game?.viewing;
  const isOwnTitle = viewing?.specialThemeFlow === 'own-movie' || viewing?.specialThemeFlow === 'own-series';
  const sharedInvite = game?.sharedInvite;
  const waitingForTitle = game?.sharedStatus === 'waiting-title';
  const waitingForReviews = game?.sharedStatus === 'waiting-reviews';
  const bonusWheel = game?.bonusWheel;
  const pendingChallenge = game?.pendingChallenge;
  const effectNotice = game?.effectNotice;
  const losses = game?.bonusLosses ?? [];
  const latestLoss = losses[losses.length - 1];
  const hasActivities = losses.some(({ activity }) => activity === 1);
  const hasLosses = losses.some(({ activity }) => !activity);
  const blockingNotice = Boolean(effectNotice || latestLoss);
  const showBonusWheel = bonusWheel && !blockingNotice && !waitingForReviews && !animation && bonusWheel.id !== closedBonusWheel;
  const showViewing = viewing && !blockingNotice && !sharedInvite && !waitingForTitle && branchChoice == null && (viewing.watching
    ? openReview === viewing.id || (viewing.openReview && closedViewing !== viewing.id)
    : closedViewing !== viewing.id);
  const showChallenge = pendingChallenge && !blockingNotice && !viewing && !bonusWheel && !pendingRoll &&
    !reversePending && branchChoice == null && !waitingForReviews && pendingChallenge.awardId !== closedChallenge;
  const actionLabel = raceLocked ? (race?.phase === 'finished' ? 'Гонка завершена'
    : race?.phase === 'last-turns' ? 'Ждём итогов' : 'Ждём начала гонки')
    : busy === 'move' ? 'Игрок делает ход…'
    : blockingNotice ? 'Результат эффекта'
    : reversePending ? 'Бросить кубик назад'
    : branchChoice != null ? 'Выбрать путь'
    : waitingForTitle ? 'Ждём тайтл'
    : waitingForReviews ? 'Ждём участников просмотра'
    : bonusWheel ? 'Колесо приколов'
    : viewing?.watching ? 'Посмотрел?'
    : viewing?.forcedTitle && viewing.contentType === 'series' && !viewing.duration ? 'Выбрать продолжительность'
    : viewing?.movie ? 'Определиться с фильмом'
    : viewing?.sectors ? 'Выбрать тайтл'
    : viewing?.specialThemeFlow === 'letter' ? 'Выбрать букву'
    : viewing?.specialThemeFlow === 'own-movie' || (viewing?.specialThemeFlow === 'own-series' && viewing.duration)
      ? 'Вставить ссылку IMDb'
    : viewing?.contentType === 'youtube' ? 'Перейти к просмотру'
    : viewing ? 'Выбрать параметры просмотра'
    : pendingChallenge ? 'Бонус ждёт'
    : atFinish ? 'Финиш'
    : game?.movesLeft === 0 ? dailyRollLimitMessage
    : 'Бросить кубик';
  const holdOnBlocksRoll = holdOnActive && !pendingRoll &&
    (actionLabel === 'Бросить кубик' || actionLabel === 'Бросить кубик назад');

  function openTrap(bonusId: string) {
    setSelectedId(null);
    setTrapChoices([]);
    setTrapBoardHeight(undefined);
    setTrapTheme('');
    setTargetBonusId(bonusId);
  }

  async function logout() {
    setLeaving(true);
    try {
      await api('/logout', {});
      onExpired('');
    } catch (failure) {
      if (unauthorized(failure)) onExpired('');
      else setError(errorMessage(failure));
    } finally {
      setLeaving(false);
    }
  }

  return (
    <div className="app app--interior online-board">
      <GameBoard
        players={players}
        fogPaths={game?.fogPaths ?? []}
        fogFinished={race?.phase === 'finished'}
        fogTrapAheadCells={game?.trapAheadCells}
        boardTraps={game?.boardTraps ?? []}
        trapPlacementActive={Boolean(placementBonus)}
        placementTrap={placementBonus && isBoardTrap(placementBonus.effectId) ? placementBonus.effectId : undefined}
        selectedTrapCells={placementBonus ? trapCells : []}
        active={profile.id}
        isMoving={busy === 'move' || Boolean(animation)}
        specialSlide={Boolean(animation?.step.animation)}
        specialSlideType={animation?.step.animation ?? null}
        slideFrom={animation?.from ?? null}
        slideProgress={animation?.progress ?? 0}
        isDragging={mapDrag.isDragging}
        onPlayerSelect={(player) => {
          if (!placementBonus) setSelectedId(player.id);
        }}
        onTrapCellSelect={(cellKey, hidden = false, boardHeight) => {
          if (!busy && placementBonus) {
            setTrapBoardHeight(boardHeight);
            setTrapChoices((cells) => cells.some(({ key }) => key === cellKey) ? cells.filter(({ key }) => key !== cellKey)
              : [...cells.slice(Math.max(0, cells.length + 1 - requiredTrapCells)), { key: cellKey, hidden }]);
          }
        }}
        onMouseDown={mapDrag.handleMouseDown}
        onMouseMove={mapDrag.handleMouseMove}
        onMouseUp={mapDrag.handleMouseUp}
      />
      <GameHeader
        tab={section}
        timer={countdown}
        openSection={(nextSection) => {
          setSelectedId(null);
          setSection(nextSection);
        }}
        accountActions={<>
          <button
            type="button"
            className="header-nav-button"
            onClick={() => setSelectedId(profile.id)}
            disabled={Boolean(busy)}
          >
            Мой профиль
          </button>
          <button type="button" className="header-nav-button" onClick={() => void logout()} disabled={leaving || Boolean(busy)}>
            Выйти
          </button>
        </>}
      />
      <GameActionButton
        showCinephile={game?.cinephileActive && actionLabel === 'Бросить кубик' && !holdOnBlocksRoll}
        showHoldOn={holdOnBlocksRoll}
        icon={(bonusWheel && !waitingForReviews) || actionLabel === 'Бонус ждёт' ? '🎉'
          : (viewing || waitingForReviews) && branchChoice == null && busy !== 'move' ? '🎬' : '🎲'}
        disabled={!game || raceLocked || Boolean(busy) || blockingNotice || Boolean(placementBonus) || diceOpen || holdOnBlocksRoll ||
          Boolean(pendingRoll) || Boolean(showViewing) || Boolean(showBonusWheel) || Boolean(showChallenge)
          || Boolean(sharedInvite) || waitingForTitle || waitingForReviews
          || branchChoice != null || (!reversePending && !viewing && !bonusWheel && !pendingChallenge && (atFinish || game.movesLeft === 0))}
        onClick={() => {
          if (bonusWheel) setClosedBonusWheel(null);
          else if (viewing?.watching) setOpenReview(viewing.id);
          else if (viewing) setClosedViewing(null);
          else if (pendingChallenge && !reversePending) setClosedChallenge(null);
          else setDiceDirection(reversePending ? 'backward' : 'forward');
        }}
      >
        {actionLabel}
      </GameActionButton>
      {(error || (turnError && !diceOpen && !pendingRoll && !showViewing && !sharedInvite && branchChoice == null)) && (
        <p className="online-turn-error" role="alert">{error || turnError}</p>
      )}
      <DiceTray
        isOpen={!raceLocked && !blockingNotice && (Boolean(pendingRoll) || (diceOpen && !holdOnActive)) && !animation}
        isClosing={busy === 'move'}
        isRolling={busy === 'roll'}
        isReady={Boolean(pendingRoll)}
        values={pendingRoll?.values ?? []}
        count={diceSides.length}
        sides={diceSides}
        total={pendingRoll && !pendingRoll.halted
          ? pendingRoll.values.reduce((sum, value) => sum + value, pendingRoll.modifier)
          : 0}
        modifier={pendingRoll?.modifier ?? 0}
        modifiers={pendingRoll?.modifiers}
        consumedEffects={pendingRoll ? pendingRoll.consumedEffects : game?.nextRollEffects}
        halted={pendingRoll?.halted}
        disorientationValues={disorientationValues}
        isReverseMove={pendingRoll?.reverse ?? reversePending}
        error={turnError}
        onClose={() => setDiceDirection(null)}
        onRoll={roll}
        onMove={() => {
          if (pendingRoll) {
            setDiceDirection(null);
            void perform({ type: 'move', rollId: pendingRoll.id });
          }
        }}
      />
      <BranchChoiceModal
        branchChoice={!blockingNotice && branchChoice != null ? { playerId: profile.id, branchId: branchChoice } : null}
        players={players}
        error={turnError}
        disabled={Boolean(busy)}
        onChoose={(_playerId, entry, kind) => void perform({ type: 'choose-branch', entry, kind })}
      />
      {!blockingNotice && sharedInvite && viewing && (
        <SharedWatchInviteModal
          joining={sharedInvite.joining}
          hostNames={sharedInvite.hostNames}
          busy={Boolean(busy)}
          error={turnError}
          onChoose={(accept) => void perform({
            type: 'view-shared-choice',
            taskId: viewing.id,
            hostId: sharedInvite.hostId,
            hostTaskId: sharedInvite.hostTaskId,
            accept,
          })}
        />
      )}
      {showViewing && (
        <OnlineViewingModal
          key={viewing.id}
          task={viewing}
          player={players.find((player) => player.id === profile.id) || profile}
          busy={Boolean(busy)}
          allowReroll={game?.canRerollShared}
          error={turnError}
          close={() => {
            if (viewing.watching) setOpenReview(null);
            setClosedViewing(viewing.id);
          }}
          act={async (action: ViewingAction) => {
            const result = await perform(action);
            if (action.type === 'view-skip' && result?.reversePending) setDiceDirection('backward');
            if (action.type === 'view-start' && viewing.movie && !isOwnTitle && !viewing.lowestRated && !viewing.sectors &&
              !viewing.sharedTitle && result?.viewing?.watching) {
              setOpenReview(result.viewing.id);
            }
            return result;
          }}
        />
      )}
      {showBonusWheel && (
        <BonusRoulette
          key={`${bonusWheel.id}:${bonusWheel.sectors.map(({ id }) => id).join(',')}`}
          request={{ playerId: profile.id, sectors: bonusWheel.sectors }}
          playerName={profile.name}
          kinoVidX={game?.kinoVidX}
          savedWinnerId={bonusWheel.winnerId}
          busy={Boolean(busy)}
          error={turnError}
          onClose={() => setClosedBonusWheel(bonusWheel.id)}
          onSpinRequest={async () => (await perform({ type: 'bonus-spin', wheelId: bonusWheel.id }))?.bonusWheel?.winnerId}
          onAward={async (winner) => {
            const result = await perform({ type: 'bonus-confirm', wheelId: bonusWheel.id });
            if (result?.reversePending) setDiceDirection('backward');
            if (result && (playerTrapIds.includes(winner.id) || isBoardTrap(winner.id))) {
              openTrap(bonusWheel.id);
            }
          }}
        />
      )}
      {race && !animation && busy !== 'move' && <RacePanel
        race={race}
        playerId={profile.id}
        busy={Boolean(busy)}
        onDecline={() => void perform({ type: 'decline-last-turn' })}
      />}
      {showChallenge && (
        <BonusChallengeModal
          key={pendingChallenge.awardId}
          bonus={pendingChallenge.bonus}
          busy={Boolean(busy)}
          actionError={turnError}
          onClose={() => setClosedChallenge(pendingChallenge.awardId)}
          onComplete={(_result, _modifier, value) => void perform({
            type: 'complete-bonus-challenge', bonusId: pendingChallenge.awardId, value,
          })}
        />
      )}
      {effectNotice && !animation && (
        <EffectResultModal
          title={effectNotice.title}
          message={effectNotice.message}
          busy={Boolean(busy)}
          error={turnError}
          d8={effectNotice.d8 ? {
            value: effectNotice.d8.value,
            onRoll: () => void perform({ type: 'effect-notice-roll', noticeId: effectNotice.id }),
          } : undefined}
          onContinue={() => void perform({ type: 'effect-notice-close', noticeId: effectNotice.id })}
        />
      )}
      {!effectNotice && !animation && latestLoss && (
        <EffectResultModal
          title={hasActivities
            ? hasLosses ? 'За ваше отсутствие' : 'За ваше отсутствие сработали эффекты'
            : 'За ваше отсутствие вы потеряли бонусы'}
          items={losses.map(({ title, activity }) => hasActivities && !activity ? `Потерян бонус «${title}»` : title)}
          busy={Boolean(busy)}
          error={turnError}
          onContinue={() => void perform({ type: 'acknowledge-bonus-losses', throughId: latestLoss.id })}
        />
      )}
      {!blockingNotice && targetBonus && (
        <BonusTargetModal
          key={targetBonus.id}
          owner={currentPlayer}
          bonus={targetBonus}
          players={targetBonus.effectId === togetherTrapId ? players.filter(({ id }) => game?.togetherTargets.includes(id)) : players}
          busy={Boolean(busy)}
          actionError={turnError}
          chooseTitleType
          onCancel={() => setTargetBonusId(null)}
          onConfirm={async ({ targetPlayerId, targetBonusId: stolenId, values, customTitle, customImdbUrl, customType }) => {
            const target = { bonusId: targetBonus.id, targetId: targetPlayerId };
            let result;
            if (targetBonus.effectId === 'disorientation' && values) {
              result = await perform({ type: 'place-disorientation', ...target, values });
            } else if (targetBonus.effectId === 'thief-not-steal' && stolenId) {
              result = await perform({ type: 'steal-bonus', ...target, stolenId });
            } else if (targetBonus.effectId === 'negativist') {
              result = await perform({ type: 'place-negativist', ...target });
            } else if (targetBonus.effectId === togetherTrapId) {
              result = await perform({ type: 'place-together-trap', ...target });
            } else if (targetBonus.effectId === 'green-elephant' && customTitle && customType) {
              result = await perform({
                type: 'place-green-elephant', ...target,
                entry: { title: customTitle, contentType: customType, sourceUrl: customImdbUrl },
              });
            } else if (targetBonus.effectId === 'pickpocket') {
              result = await perform({ type: 'pickpocket', ...target });
            }
            if (result) setTargetBonusId(null);
          }}
        />
      )}
      {!blockingNotice && placementBonus && (
        <TrapPlacementPanel
          bonus={placementBonus}
          selectedCells={trapCells}
          hiddenCells={trapChoices.filter(({ hidden }) => hidden).map(({ key }) => key)}
          requiredCells={requiredTrapCells}
          error={turnError}
          busy={Boolean(busy)}
          themeOptions={placementThemes}
          selectedTheme={trapTheme}
          onThemeChange={setTrapTheme}
          onCancel={() => setTargetBonusId(null)}
          onConfirm={async () => {
            const result = await perform({
              type: 'place-board-trap', bonusId: placementBonus.id, cellKeys: trapCells,
              boardHeight: trapBoardHeight,
              ...(trapTheme ? { theme: trapTheme } : {}),
            });
            if (result) setTargetBonusId(null);
          }}
        />
      )}
      <GameInfoModal
        tab={section}
        players={players}
        history={game?.history || []}
        onClose={() => setSection('')}
      />
      {!blockingNotice && selected && (
        <PlayerPage
          player={selected}
          players={players}
          history={game?.history || []}
          onClose={() => setSelectedId(null)}
          onEditMarker={selected.id === profile.id && !busy ? onEdit : undefined}
          onApplyBonus={selected.id === profile.id ? (_playerId, bonusId) => {
            const effect = currentPlayer.activeBonuses?.find(({ id }) => id === bonusId);
            if (effect?.effectId === 'two-for-one') void perform({ type: 'arm-two-for-one', bonusId });
            else openTrap(bonusId);
          } : undefined}
        />
      )}
    </div>
  );
}

function OnlinePlayerApp() {
  const [session, setSession] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const startup = useRef<Promise<Me | null> | null>(null);

  useEffect(() => {
    let active = true;
    if (!startup.current) {
      startup.current = (async () => {
        if (/^\/join\/?$/.test(location.pathname)) {
          const token = location.hash.slice(1);
          history.replaceState(null, '', '/');
          await api('/join', { token });
        }
        try {
          return await api<Me>('/me');
        } catch (failure) {
          if (unauthorized(failure)) return null;
          throw failure;
        }
      })();
    }
    startup.current.then((me) => {
      if (active) setSession(me);
    }).catch((failure: unknown) => {
      if (active) setError(errorMessage(failure));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const onExpired = useCallback((message: string) => {
    setSession(null);
    setEditing(false);
    setError(message);
  }, []);

  if (!session) {
    return (
      <main className="online-screen">
        <section className="film-result online-panel">
          <h1>Киногонка</h1>
          <p>{loading ? 'Загрузка…' : 'Открой личную ссылку, которую выдал администратор.'}</p>
          {error && <p className="film-review__error" role="alert">{error}</p>}
        </section>
      </main>
    );
  }

  if (!session.profile?.icon || editing) {
    return (
      <ProfileForm
        profile={session.profile}
        onSave={(profile) => {
          setSession({ profile });
          setEditing(false);
        }}
        onCancel={() => setEditing(false)}
        onExpired={onExpired}
      />
    );
  }

  return <OnlineField profile={session.profile} onEdit={() => setEditing(true)} onExpired={onExpired} />;
}

export function OnlineApp() {
  return /^\/admin\/?$/.test(location.pathname) ? <OnlineAdmin /> : <OnlinePlayerApp />;
}
