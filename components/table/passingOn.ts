/**
 * What a player lets go by when they pass (the owner, 2026-12-27: "the user needs info in what is passing on"): whose
 * step it is, in the names the table uses for the steps, and what comes next when that is sure. Seat 0 is this phone.
 */
import { seatAfter, type TableState } from '@/game';
import { needsSecondDamageStep } from '@/rules/engine/combat';
import { snapshotOf } from '@/rules/engine/live';
import { phasesAfter } from '@/rules/engine/turn';

import { tw } from './words';

const SEAT = 0;

/** "Ana's end step" / "your end step", to go inside a sentence. Null: no step to name. */
export function stepOf(state: TableState): string | null {
  if (!state.step || state.phase !== 'playing') return null;
  return state.activeSeat === SEAT ? tw(`passingOn.your.${state.step}`) : tw(`passingOn.their.${state.step}`, { name: state.players[state.activeSeat]?.name ?? tw('status.aPlayer') });
}

export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * "then your turn": what this phone's pass brings. Only when the pass surely ends the step (nothing on the stack, all the
 * others have passed, 117.4) and what follows is certain: anything that could change it (an extra or skipped turn, a
 * combat cut short) and it is left out.
 */
export function thenWhat(state: TableState): string | null {
  const snap = snapshotOf(state);
  if (!snap || snap.pending || snap.stack.items.length || snap.stack.priority !== SEAT || !snap.stack.seats.every((s) => s === SEAT || snap.stack.passed.includes(s))) return null;
  const { overlay } = snap;
  if (overlay.combatEnded || overlay.turnEnded) return null;
  if (state.step === 'end') {
    if (overlay.extraTurns?.length || overlay.skips?.some((x) => x.what === 'turn')) return null;
    const next = seatAfter(state, state.activeSeat);
    return next === SEAT ? tw('passingOn.then.yourTurn') : tw('passingOn.then.theirTurn', { name: state.players[next]?.name ?? '' });
  }
  if (state.step === 'main2') return phasesAfter('main2', overlay, [])() === 'end' ? tw('passingOn.then.end') : null;
  if (!overlay.combat?.attackers.length) return null;
  if (state.step === 'declare_attackers') return tw('passingOn.then.blocks');
  if (state.step === 'declare_blockers' || (state.step === 'combat_damage' && needsSecondDamageStep({ table: state, overlay }))) return tw('passingOn.then.damage');
  // The last damage is dealt: what is passed on is the rest of the combat (510.3, 511).
  if (state.step === 'combat_damage') return tw('passingOn.then.endOfCombat');
  if (state.step === 'end_of_combat') return phasesAfter('combat', overlay, [])() === 'main2' ? tw('passingOn.then.main2') : null;
  return null;
}

/**
 * Once combat's last damage is dealt, what the stop is for and where a pass really goes: "Use Trap Door, or pass to end
 * combat" (nobody is stopped again at end of combat unless something happens in between, `letGo` in rules/engine/live.ts),
 * and there "Last chance to use Trap Door, or pass to main phase 2". `uses`: the cards that could still be used.
 */
export function lastUseWords(state: TableState, uses: string[]): string {
  const names = tw(uses.length > 2 ? 'passingOn.useMore' : 'passingOn.useNames', { names: uses.slice(0, 2).join(uses.length > 2 ? ', ' : tw('passingOn.or')), n: uses.length - 2 });
  if (state.step !== 'end_of_combat') return tw('passingOn.use', { names });
  const overlay = snapshotOf(state)?.overlay;
  return tw(overlay && phasesAfter('combat', overlay, [])() === 'main2' ? 'passingOn.useLast' : 'passingOn.useLastOnly', { names });
}

/**
 * A stop inside a combat, said plainly (the owner, 2026-12-28: he tried for minutes to block while the game was still
 * waiting for his pass in the attackers step): what was just declared, and what this phone's pass leads to. Null: not
 * such a stop (no attackers, something asked or on the stack, not this phone's priority).
 */
export function combatStopWords(state: TableState, /** Under a title that already says "Ana attacks you": the short form, so the attackers' names still fit after it. */ short = false, /** Whether blocks will be asked of this phone (rules/engine/live.ts blocksToCome). */ toCome?: () => 'yours' | 'none' | 'other'): string | null {
  const snap = snapshotOf(state), combat = snap?.overlay.combat;
  if (!snap || !combat?.attackers.length || snap.pending || snap.stack.items.length || snap.stack.priority !== SEAT) return null;
  if (state.step === 'declare_attackers') {
    if (combat.attackingSeat === SEAT) return tw('passingOn.stop.attackersYours');
    // (Nothing of yours could block: no blocks will be asked, so nothing says they will.)
    const come = combat.attackers.some((x) => x.defender === SEAT) ? toCome?.() ?? 'yours' : 'other';
    if (come === 'none') return tw('passingOn.stop.noBlockers');
    return tw(come === 'other' ? 'passingOn.stop.attackers' : short ? 'passingOn.stop.attackersAtYouShort' : 'passingOn.stop.attackersAtYou');
  }
  if (state.step === 'declare_blockers') return tw(combat.attackers.some((x) => x.blocked || x.blockedBy.length) ? 'passingOn.stop.blocks' : 'passingOn.stop.noBlocks');
  return null;
}

/** "Ana's end step: respond or pass, then your turn"; `within`: after what is answered, "in Ana's end step: respond or pass". */
export function passWords(state: TableState, within = false): string {
  const step = stepOf(state);
  if (!step) return tw('event.answerOrPass');
  const then = thenWhat(state);
  return `${within ? tw('passingOn.in', { step }) : capital(step)}: ${tw('passingOn.ask')}${then ? `, ${then}` : ''}`;
}
