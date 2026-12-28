/**
 * Combat as every phone draws it (rules engine on): attacking creatures in red with whom they
 * attack, blockers with the attacker they block, attackers with what blocks them. Read from the
 * engine's snapshot, which every seat has, so all phones show the same thing. The board's seat 0
 * is this phone ("you").
 */
import { viewerName } from '@/game/faceDown';
import type { SeatId, TableState } from '@/game';
import { snapshotOf } from '@/rules/engine/live';
import { charsFor, summoningSick } from '@/rules/engine/characteristics';
import type { BehaviourOf } from '@/rules/engine/run';
import { GOLDFISH, type CombatState } from '@/rules/state/overlay';

import { tw } from './words';

export interface CombatMark {
  role: 'attacker' | 'blocker';
  /** Short words for the badge: "→ Ana", "Blocked by Bear", "Blocking Cobra". */
  label: string;
  /** The words already count a whole pile (picking blockers): nothing to add to them. */
  pile?: boolean;
  /** Two or three signs, not words ("→ ?" on a creature lifted and not sent yet): drawn larger, so they read at a glance. */
  big?: boolean;
}

export function combatOf(state: TableState): CombatState | null {
  return snapshotOf(state)?.overlay.combat ?? null;
}

export const cardName = (state: TableState, iid: string) => viewerName(state, iid, tw('sp.aCreature'));

/** "you" for this phone's seat, the goldfish, else the player's name. */
export function whomName(state: TableState, seat: SeatId, viewer: SeatId = 0): string {
  if (seat === GOLDFISH) return tw('sp.goldfish');
  if (seat === viewer) return tw('sp.you');
  return state.players[seat]?.name ?? `Seat ${seat + 1}`;
}

/** Whom an attacker attacks, in words: a player, or their planeswalker. */
export function attackTarget(state: TableState, a: CombatState['attackers'][number], viewer: SeatId = 0): string {
  return a.planeswalker && state.cards[a.planeswalker] ? cardName(state, a.planeswalker) : whomName(state, a.defender, viewer);
}

const list = (names: string[]) => (names.length <= 2 ? names.join(` ${tw('sp.and')} `) : `${names.slice(0, -1).join(', ')} ${tw('sp.and')} ${names[names.length - 1]}`);

/** `dying`: what the coming damage kills (combatTable.ts combatDies), said on the card. */
export function combatMarks(state: TableState, viewer: SeatId = 0, dying?: Set<string>): Map<string, CombatMark> {
  const m = new Map<string, CombatMark>();
  const combat = combatOf(state);
  if (!combat) return m;
  const dies = (iid: string) => (dying?.has(iid) ? tw('sq.dies') : null);
  const words = (...w: (string | null)[]) => w.filter(Boolean).join(' · ');
  // Blocked, it still attacks somebody: said when there is more than one it could be.
  const several = state.players.filter((p) => !p.lost).length > 2;
  for (const a of combat.attackers) {
    const blockers = a.blockedBy.filter((b) => state.cards[b]);
    const aim = `→ ${attackTarget(state, a, viewer)}`;
    const blocked = blockers.length ? tw('sp.blockedBy', { names: list(blockers.map((b) => cardName(state, b))) }) : a.blocked ? tw('sp.blocked') : null;
    m.set(a.iid, { role: 'attacker', label: words(!blocked || several ? aim : null, dies(a.iid), blocked) });
  }
  for (const [b, attackers] of Object.entries(combat.blockers)) {
    if (!state.cards[b]) continue;
    m.set(b, { role: 'blocker', label: words(dies(b), tw('sp.blocking', { names: list(attackers.map((x) => cardName(state, x))) })) });
  }
  return m;
}

/** One line per player in combat for the opponents' strip: who attacks with what, who blocks. */
export function combatLines(state: TableState, seat: SeatId, viewer: SeatId = 0): { attacking: string | null; blocking: string | null } {
  const combat = combatOf(state);
  if (!combat) return { attacking: null, blocking: null };
  const attacking = combat.attackingSeat === seat && combat.attackers.length
    ? tw('sp.attackingList', { list: combat.attackers.map((a) => `${cardName(state, a.iid)} → ${attackTarget(state, a, viewer)}`).join(', ') })
    : null;
  const theirs = Object.entries(combat.blockers).filter(([b]) => state.cards[b]?.controller === seat);
  const blocking = theirs.length ? tw('sp.blockingList', { list: theirs.map(([b, at]) => `${cardName(state, b)} → ${list(at.map((x) => cardName(state, x)))}`).join(', ') }) : null;
  return { attacking, blocking };
}

/**
 * Creatures with summoning sickness right now (302.6: not under their controller's control since
 * that player's most recent turn began, no haste): they can't attack or use {T} abilities. Hidden
 * turn facts the engine keeps (never a counter), drawn as a small mark so players see why.
 */
export function sickCreatures(state: TableState, behaviourOf: BehaviourOf): Set<string> {
  const snap = snapshotOf(state);
  if (!snap || state.phase !== 'playing') return new Set();
  const view = { table: state, overlay: snap.overlay };
  const chars = charsFor(view, behaviourOf);
  return new Set(state.players.flatMap((p) => p.zones.battlefield).filter((iid) => summoningSick(view, chars, iid)));
}

/**
 * The turn marks on creatures (engine on): summoning sick ("zZ", 302.6), and, while a permanent on the battlefield cares
 * about it (Goro-Goro and Satoru: "creatures you control that entered this turn"), "New" on a creature that entered this
 * turn and isn't sick (it has haste). Goro-Goro playtest 2026-12-22: once his ability gives every creature haste the zZ
 * marks vanish, and the player could no longer tell which creatures count. (A Ninja put in by ninjutsu is sick: zZ.)
 */
export function creatureTurnMarks(state: TableState, behaviourOf: BehaviourOf): Map<string, 'sick' | 'fresh'> {
  const out = new Map<string, 'sick' | 'fresh'>();
  const snap = snapshotOf(state);
  if (!snap || state.phase !== 'playing') return out;
  const view = { table: state, overlay: snap.overlay };
  const chars = charsFor(view, behaviourOf);
  const field = state.players.flatMap((p) => p.zones.battlefield);
  for (const iid of field) if (summoningSick(view, chars, iid)) out.set(iid, 'sick');
  const cares = field.some((iid) => {
    const c = state.cards[iid];
    return !!c && !c.faceDown && JSON.stringify(behaviourOf(c.copyOf ?? c.defId)?.faces ?? []).includes('"enteredThisTurn":true');
  });
  if (!cares) return out;
  for (const iid of field) {
    if (out.has(iid) || snap.overlay.entered?.[iid]?.turn !== state.turn) continue;
    if (/\bCreature\b/.test(chars(iid)?.typeLine ?? '')) out.set(iid, 'fresh');
  }
  return out;
}

/**
 * A pile is one drawn card, and its creatures may be doing different things (three attack you, two attack Beto, some
 * stay home): its mark counts them ("3 → you · 2 → Beto") instead of saying the first one's for all of them.
 * `groups`: the drawn card of each pile and the creatures it stands for. Only piles whose mark must change are returned.
 */
export function pileMarksOf(groups: ReadonlyMap<string, readonly string[]>, marks: ReadonlyMap<string, CombatMark> | undefined): Map<string, CombatMark> {
  const out = new Map<string, CombatMark>();
  if (!marks?.size) return out;
  for (const [lead, ids] of groups) {
    if (ids.length < 2) continue;
    const by = new Map<string, number>();
    let role: CombatMark['role'] | null = null;
    for (const x of ids) { const m = marks.get(x); if (m && !m.pile) { by.set(m.label, (by.get(m.label) ?? 0) + 1); role ??= m.role; } }
    const first = marks.get(lead);
    // (All of them the same, and said on the drawn card already: nothing to change.)
    if (!role || (by.size === 1 && first && !first.pile && by.get(first.label) === ids.length)) continue;
    out.set(lead, { role, label: [...by].map(([label, n]) => `${n} ${label}`).join(' · '), pile: true });
  }
  return out;
}
