/**
 * The computer's opening hand (103.5, Commander's free first mulligan 103.5c): each seven is judged by what it would
 * do in the first turns (hand.ts: lands, cheap mana, colours, early plays); the next hand is free after the first
 * one, so a poor seven is shipped then, and only one that doesn't work once a new hand costs a card. At most twice.
 * Cards put on the bottom after a mulligan: those the hand misses least by the same measure.
 */
import { mulliganEvent } from '@/game/actions';
import type { SeatId, TableEvent, TableState } from '@/game/types';
import type { BehaviourOf } from '@/rules/engine/run';
import { parseCost, type ManaKey } from '@/rules/engine/mana';
import { handCard, scoreHand, type HandCard, type HandScore } from './hand';
import type { Rng } from './types';
import type { GamePlan } from './plan';
import { landFaces } from './player';

export const MAX_MULLIGANS = 2;
/** The score a hand must reach, by the mulligans already taken: the first is free (103.5c), the second costs a card. */
const KEEP = [1.3, 0.5];

function readHand(state: TableState, seat: SeatId, behaviourOf?: BehaviourOf): { hand: Map<string, HandCard>; commanders: HandCard[] } {
  const p = state.players[seat];
  const cost = p.zones.command.flatMap((i) => Object.keys(parseCost(state.defs[state.cards[i]?.defId]?.manaCost ?? '').colored) as ManaKey[]);
  const own = [...new Set([...cost, ...p.zones.command.flatMap((i) => (state.defs[state.cards[i]?.defId]?.colors ?? []) as ManaKey[])])];
  const read = (i: string) => { const d = state.defs[state.cards[i].defId]; return handCard(d, behaviourOf?.(d.id) ?? null, own, landFaces(state, i)); };
  const known = (i: string) => !!state.defs[state.cards[i]?.defId];
  return { hand: new Map(p.zones.hand.filter(known).map((i) => [i, read(i)])), commanders: p.zones.command.filter(known).map(read) };
}

/** The hand's score and why, in words. */
export function judgeHand(state: TableState, seat: SeatId, plan?: GamePlan | null, behaviourOf?: BehaviourOf): HandScore {
  const { hand, commanders } = readHand(state, seat, behaviourOf);
  return scoreHand([...hand.values()], commanders, plan);
}

/** Is this opening hand a keep? */
export function keepable(state: TableState, seat: SeatId, plan?: GamePlan | null, behaviourOf?: BehaviourOf): boolean {
  const n = state.players[seat].mulligans;
  return n >= MAX_MULLIGANS || judgeHand(state, seat, plan, behaviourOf).score >= KEEP[n];
}

/** The cards to put on the bottom (`toBottom` of them): one at a time, the one the rest of the hand is best without. */
export function bottomPicks(state: TableState, seat: SeatId, plan?: GamePlan | null, behaviourOf?: BehaviourOf): string[] {
  const p = state.players[seat];
  const { hand, commanders } = readHand(state, seat, behaviourOf);
  const out: string[] = [];
  while (out.length < p.toBottom && out.length < p.zones.hand.length) {
    const rest = p.zones.hand.filter((i) => !out.includes(i));
    const best = rest.map((i) => ({ i, c: hand.get(i), s: scoreHand(rest.flatMap((x) => (x !== i && hand.get(x) ? [hand.get(x)!] : [])), commanders, plan).score }))
      // (Level: the dearest one.)
      .sort((a, b) => b.s - a.s || (b.c?.mv ?? 0) - (a.c?.mv ?? 0))[0];
    out.push(best.i);
  }
  return out;
}

/** The computer's next mulligan-phase events, or null when it has nothing left to do there. */
export function mulliganStep(state: TableState, seat: SeatId, rng?: Rng, plan?: GamePlan | null, behaviourOf?: BehaviourOf): { events: TableEvent[]; text: string; why: string } | null {
  if (state.phase !== 'mulligan') return null;
  const p = state.players[seat];
  if (!p || p.lost) return null;
  if (!p.kept) {
    // (Why stays in the decision log: said aloud it would tell the others about the hand.)
    const keep = keepable(state, seat, plan, behaviourOf);
    const why = p.mulligans >= MAX_MULLIGANS ? 'no more mulligans' : judgeHand(state, seat, plan, behaviourOf).why;
    if (keep) return { events: [{ type: 'keep', seat }], text: `${p.name} keeps ${p.zones.hand.length - p.toBottom > 0 ? 'the hand' : 'nothing'}`, why: `keep: ${why}` };
    return { events: [mulliganEvent(state, seat, rng)], text: `${p.name} takes a mulligan`, why: `mulligan: ${why}` };
  }
  if (p.toBottom > 0) {
    const iids = bottomPicks(state, seat, plan, behaviourOf);
    if (!iids.length) return null;
    return { events: [{ type: 'move', seat, iids, to: 'library', where: 'bottom' }], text: `${p.name} puts ${iids.length} card${iids.length === 1 ? '' : 's'} on the bottom`, why: 'the cards the hand misses least' };
  }
  return null;
}
