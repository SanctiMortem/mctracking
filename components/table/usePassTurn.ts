/**
 * "Pass this turn", on an opponent's turn: one tap and this phone passes every priority until that turn ends.
 * The player's standing pass setting (AUTO_PASS_DESIGN §9) is left as it was, "Hold every priority" too: its stops go
 * by during this turn, and it counts again from the next one. It waits, still on, whenever the player
 * is attacked, targeted, or has just acted, and before the turn ends if they asked to hold there; a question (blocks, a choice) is never answered here. Undo switches it off.
 */
import { attackedSeat } from '@/rules/engine/battles';
import { needsSecondDamageStep } from '@/rules/engine/combat';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { TableState } from '@/game';
import type { RulesControls } from '@/hooks/useRulesEngine';

const SEAT = 0;
/** Long enough to see what goes by, and to tap the button off. */
export const PASS_TURN_MS = 350;

type Snap = RulesControls['snap'];

/** Why the passing waits here for the player, or null when nothing at this priority concerns them. */
export function passTurnStop(state: TableState, snap: Snap): 'attacked' | 'targeted' | 'acted' | 'end' | null {
  if (snap.justActed === SEAT) return 'acted';
  const items = snap.stack.items;
  const top = items[items.length - 1];
  if (top) {
    if (top.controller === SEAT) return null;
    const mine = (t: { iid?: string; seat?: number; stackId?: string }) => (t.seat !== undefined ? t.seat === SEAT
      : t.iid ? state.cards[t.iid]?.controller === SEAT
      : items.find((i) => i.id === t.stackId)?.controller === SEAT);
    return Object.values(top.targets).some((list) => list.some((t) => mine(t))) ? 'targeted' : null;
  }
  // "Hold before the turn ends": picked for just this, casting at the end of someone's turn. It is their own stop, so it waits.
  if (state.step === 'end' && snap.holdEnd?.[String(SEAT)]) return 'end';
  const attacked = !!snap.overlay.combat?.attackers.some((a) => a.defender === SEAT || (a.planeswalker !== undefined && !a.lost && attackedSeat(state, a.planeswalker) === SEAT));
  // (Damage: only between first-strike and regular (510.4). A held stop after it all is not about the attack any more.)
  const between = state.step === 'combat_damage' && needsSecondDamageStep({ table: state, overlay: snap.overlay });
  return attacked && (state.step === 'declare_attackers' || state.step === 'declare_blockers' || between) ? 'attacked' : null;
}

/** This phone's Pass. `keep` under Hold every priority: a table server from before 2026-12-26 lowers the hand without it. */
export const passAction = (holdAll: boolean, one?: boolean) => ({ kind: 'pass' as const, seat: SEAT, ...(one ? { one } : {}), ...(holdAll ? { keep: true } : {}) });

export interface PassTurn {
  /** An opponent's turn, the engine running: the button is offered. */
  offered: boolean;
  on: boolean;
  /** On, and this priority goes by without the player: nothing calls for them. */
  passing: boolean;
  toggle: () => void;
  off: () => void;
}

export function usePassTurn(state: TableState, rules: RulesControls | null): PassTurn {
  const snap = rules?.snap;
  const offered = !!snap && !rules?.stuck && state.phase === 'playing' && state.players.length > 1 && state.activeSeat !== SEAT && !state.players[SEAT]?.lost;
  // For that one turn: the next turn has another key, so it is off by itself.
  const key = `${state.turn}|${state.activeSeat}`;
  const [armed, setArmed] = useState<{ key: string; /** The tap itself passes what waits now, whatever it is. */ first: Snap | null } | null>(null);
  const on = offered && armed?.key === key;
  const mine = on && !snap!.pending && snap!.stack.priority === SEAT;
  const passing = mine && (armed!.first === snap || !passTurnStop(state, snap!));
  const act = useRef(rules?.act);
  act.current = rules?.act;
  const holdNext = !!snap?.holds?.includes(SEAT);
  const holdAll = !!snap?.holdAll?.includes(SEAT);
  const wasFirst = armed?.first === snap;
  useEffect(() => {
    if (!on) return;
    // "Hold next" asks for the very next stop, which this passes: it comes down (the tap goes on for what waits after that).
    if (holdNext) {
      if (!act.current?.({ kind: 'hold', seat: SEAT, on: false, mode: 'next' })) setArmed(null);
      return;
    }
    if (!passing) return;
    const t = setTimeout(() => { if (!act.current?.(passAction(holdAll))) setArmed(null); }, wasFirst ? 0 : PASS_TURN_MS);
    return () => clearTimeout(t);
  }, [on, passing, holdNext, holdAll, wasFirst, snap]);
  const off = useCallback(() => setArmed(null), []);
  return { offered, on, passing, off, toggle: () => setArmed(on ? null : { key, first: snap && !holdNext ? snap : null }) };
}
