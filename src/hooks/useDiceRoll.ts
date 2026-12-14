import { useCallback, useEffect, useRef, useState } from 'react';

const pendingDiceRollKey = 'kinogonka_pending_dice_roll';

type PendingDiceRoll = {
  values: number[];
  count: number;
  sides: number[];
  modifier: number;
  modifierLabel?: string;
  consumedEffects?: string[];
};

function readPendingDiceRoll(): PendingDiceRoll | null {
  try {
    const raw = localStorage.getItem(pendingDiceRollKey);
    if (!raw) return null;
    const pending = JSON.parse(raw) as PendingDiceRoll;
    return Array.isArray(pending.values) && typeof pending.modifier === 'number'
      ? pending
      : null;
  } catch {
    return null;
  }
}

export function useDiceRoll() {
  const [restoredRoll] = useState(readPendingDiceRoll);
  const [diceOpen, setDiceOpen] = useState(Boolean(restoredRoll));
  const [diceRolling, setDiceRolling] = useState(false);
  const [diceReady, setDiceReady] = useState(Boolean(restoredRoll));
  const [diceClosing, setDiceClosing] = useState(false);
  const [diceValues, setDiceValues] = useState<number[]>(restoredRoll?.values || []);
  const [diceCount, setDiceCount] = useState(restoredRoll?.count || 1);
  const [diceSides, setDiceSides] = useState<number[]>(restoredRoll?.sides || [6]);
  const [diceModifier, setDiceModifier] = useState(restoredRoll?.modifier || 0);
  const [diceModifierLabel, setDiceModifierLabel] = useState(restoredRoll?.modifierLabel || '');
  const [diceConsumedEffects, setDiceConsumedEffects] = useState(restoredRoll?.consumedEffects || []);
  const rollTimeout = useRef<number | null>(null);
  const diceTotal = diceValues.reduce((sum, value) => sum + value, 0) + diceModifier;

  useEffect(() => () => {
    if (rollTimeout.current !== null) window.clearTimeout(rollTimeout.current);
  }, []);

  const resetDiceRoll = () => {
    if (rollTimeout.current !== null) window.clearTimeout(rollTimeout.current);
    rollTimeout.current = null;
    setDiceOpen(false);
    setDiceRolling(false);
    setDiceReady(false);
    setDiceClosing(false);
    setDiceValues([]);
    setDiceCount(1);
    setDiceSides([6]);
    setDiceModifier(0);
    setDiceModifierLabel('');
    setDiceConsumedEffects([]);
    localStorage.removeItem(pendingDiceRollKey);
  };

  const clearPendingDiceRoll = useCallback(() => localStorage.removeItem(pendingDiceRollKey), []);

  const openDiceTray = (isMoving: boolean, count = 1, modifier = 0, sides: number[] = Array.from({ length: count }, () => 6), effects: string[] = []) => {
    if (isMoving || diceRolling || diceOpen) return;
    clearPendingDiceRoll();
    setDiceValues([]);
    setDiceCount(count);
    setDiceSides(sides);
    setDiceModifier(modifier);
    setDiceModifierLabel('');
    setDiceConsumedEffects(effects);
    setDiceReady(false);
    setDiceClosing(false);
    setDiceOpen(true);
  };

  const rollDice = (isMoving: boolean, count = 1, modifier = 0, sides: number[] = Array.from({ length: count }, () => 6), modifierLabel = '', effects: string[] = []) => {
    if (diceRolling || diceReady || isMoving) return;
    setDiceCount(count);
    setDiceModifier(modifier);
    setDiceModifierLabel(modifierLabel);
    setDiceConsumedEffects(effects);
    setDiceSides(sides);
    setDiceRolling(true);
    const result = Array.from(
      { length: count },
      (_, index) => Math.floor(Math.random() * (sides[index] || 6)) + 1,
    );
    try {
      localStorage.setItem(pendingDiceRollKey, JSON.stringify({
        values: result,
        count,
        sides,
        modifier,
        modifierLabel,
        consumedEffects: effects,
      } satisfies PendingDiceRoll));
    } catch {
      // Keep the current roll available in memory when browser storage is unavailable.
    }
    rollTimeout.current = window.setTimeout(() => {
      rollTimeout.current = null;
      setDiceValues(result);
      setDiceRolling(false);
      setDiceReady(true);
    }, 5000);
  };

  return {
    diceOpen,
    setDiceOpen,
    diceRolling,
    diceReady,
    setDiceReady,
    diceClosing,
    setDiceClosing,
    diceValues,
    setDiceValues,
    diceCount,
    diceSides,
    diceModifier,
    diceModifierLabel,
    diceConsumedEffects,
    diceTotal,
    resetDiceRoll,
    clearPendingDiceRoll,
    openDiceTray,
    rollDice,
  };
}
