/**
 * The combat lane (Gabo's pick, 2026-12-27, docs/design/combat: "the line opens, sent at a person"): what stands in the
 * lane between the two boards. Choosing attackers, each player or planeswalker you may attack has a place with the
 * creatures sent there and what they add up to; once there is a combat, each attacker stands with its blockers and
 * what still gets through. Pure: the hook is useCombatPick.ts; stageModel.ts puts it on the stage (CombatStage.tsx).
 *
 * Nothing here decides the rules: the places are the engine's own choices (combatPick.ts readCombat), the fights are
 * the engine's combat state, the amounts come from whoever calls (the engine's damage plan).
 */
import type { SeatId, TableState } from '@/game';
import { twinsAmong } from '@/game/tokenGroups';
import { snapshotOf } from '@/rules/engine/live';
import type { CombatState } from '@/rules/state/overlay';

import type { CombatAsk, Pairs } from './combatPick';
import { whomName } from './combatMarks';

/** One card drawn in the lane: a creature, or identical tokens as one card with a count. */
export interface LaneCard { key: string; iids: string[] }

/** Somebody you may attack, with what is sent there so far. */
export interface LanePlace {
  /** The target's key, as combatPick names it (`p1`, `p1:iid`). */
  key: string;
  name: string;
  /** A planeswalker (or battle): its card. */
  planeswalker?: string;
  cards: LaneCard[];
  /** How many creatures are sent there. */
  count: number;
  /** What they add up to (each creature's combat damage now). */
  total: number;
  /** How many more of yours could still go there: "+ All here". */
  more: number;
  /** What attacking there costs (Propaganda), in words. */
  tax?: string;
}

/** One attacker (or identical unblocked attackers) with what blocks it. */
export interface LaneFight {
  attacker: LaneCard;
  blockers: LaneCard[];
  /** Blocked, even when no blocker is left (509.1h): it deals its damage to no player. */
  blocked: boolean;
  /** What it still deals to whom it attacks, as far as known. */
  through: number | null;
}

/** Everything attacking one player (or their planeswalker). */
export interface LaneGroup { key: string; name: string; you: boolean; total: number | null; fights: LaneFight[] }

const pile = (state: TableState, ids: string[]): LaneCard[] => [...twinsAmong(state, ids).values()].map((g) => ({ key: g[0], iids: g }));

/** Blockers piled the same way, but one that is hurt stands apart from those that are not: a pile shows one creature's numbers for all of it. */
function pileOfBlockers(state: TableState, ids: string[]): LaneCard[] {
  const hurt = snapshotOf(state)?.overlay.damage ?? {};
  return pile(state, ids).flatMap((c) => {
    const by = new Map<number, string[]>();
    for (const id of c.iids) { const n = hurt[id] ?? 0; by.set(n, [...(by.get(n) ?? []), id]); }
    return [...by.values()].map((g) => ({ key: g[0], iids: g }));
  });
}

/** The places while attackers are chosen: every target, in the engine's order, with the creatures picked for it. */
export function attackPlaces(state: TableState, ask: CombatAsk, pairs: Pairs, damage: (iid: string) => number): LanePlace[] {
  return ask.targets.map((t) => {
    const sent = [...pairs].filter(([, at]) => at[0] === t.key).map(([id]) => id);
    return {
      key: t.key, name: t.name, ...(t.planeswalker ? { planeswalker: t.planeswalker } : {}), ...(t.tax ? { tax: t.tax } : {}),
      cards: pile(state, sent), count: sent.length, total: sent.reduce((n, id) => n + damage(id), 0),
      more: ask.among.filter((id) => !pairs.has(id) && ask.options[id]?.includes(t.key)).length,
    };
  });
}

/**
 * The fights of the combat on the table, by whom is attacked: this phone's player first, then turn order.
 * `picked`: this phone's own blocks, chosen and not sent yet (they stand under their attackers already).
 * `through`: what each attacker still deals to whom it attacks (the engine's damage plan), when known.
 */
export function laneGroups(state: TableState, combat: CombatState, viewer: SeatId, o: { picked?: Pairs; /** Attackers whose blockers each stand by themselves, identical or not: their damage is divided among them. */ apart?: ReadonlySet<string>; through?: (iid: string) => number | null; damage: (iid: string) => number }): LaneGroup[] {
  const live = combat.attackers.filter((a) => state.cards[a.iid] && !a.lost);
  const keyOf = (a: CombatState['attackers'][number]) => (a.planeswalker ? `p${a.defender}:${a.planeswalker}` : `p${a.defender}`);
  const mine = new Map<string, string[]>();
  for (const [b, at] of o.picked ?? []) for (const a of at) mine.set(a, [...(mine.get(a) ?? []), b]);
  const groups = new Map<string, { a: CombatState['attackers'][number]; list: CombatState['attackers'] }>();
  for (const a of live) { const k = keyOf(a); if (!groups.has(k)) groups.set(k, { a, list: [] }); groups.get(k)!.list.push(a); }
  const order = (seat: SeatId) => (seat === viewer ? -1 : (seat - combat.attackingSeat + state.players.length) % state.players.length);
  return [...groups].sort(([, x], [, y]) => order(x.a.defender) - order(y.a.defender) || Number(!!x.a.planeswalker) - Number(!!y.a.planeswalker)).map(([key, g]) => {
    const blockersOf = (a: CombatState['attackers'][number]) => [...a.blockedBy.filter((b) => state.cards[b]), ...(mine.get(a.iid) ?? [])];
    // Identical tokens nobody blocks stand as one card with a count; a blocked one stands by itself.
    const free = g.list.filter((a) => !a.blocked && !blockersOf(a).length);
    const busy = g.list.filter((a) => !free.includes(a));
    const amount = (ids: string[]) => { let n: number | null = 0; for (const id of ids) { const t = o.through ? o.through(id) : null; n = n === null || t === null ? null : n + t; } return n; };
    const fights: LaneFight[] = [
      ...busy.map((a) => ({ attacker: { key: a.iid, iids: [a.iid] }, blockers: o.apart?.has(a.iid) ? blockersOf(a).map((b) => ({ key: b, iids: [b] })) : pileOfBlockers(state, blockersOf(a)), blocked: true, through: o.through ? o.through(a.iid) : null })),
      ...pile(state, free.map((a) => a.iid)).map((c) => ({ attacker: c, blockers: [], blocked: false, through: o.through ? amount(c.iids) : c.iids.reduce((n, id) => n + o.damage(id), 0) })),
    ];
    // In the order they were declared, a pile where its first creature stood.
    const at = (f: LaneFight) => live.findIndex((a) => a.iid === f.attacker.iids[0]);
    fights.sort((x, y) => at(x) - at(y));
    const known = fights.every((f) => f.through !== null);
    const who = g.a.planeswalker ? (state.defs[state.cards[g.a.planeswalker]?.copyOf ?? state.cards[g.a.planeswalker]?.defId ?? '']?.name ?? whomName(state, g.a.defender, viewer)) : whomName(state, g.a.defender, viewer);
    return { key, name: who, you: g.a.defender === viewer && !g.a.planeswalker, total: known ? fights.reduce((n, f) => n + (f.through ?? 0), 0) : null, fights };
  });
}

/**
 * How tall the band is. Choosing attackers it is one row of cards under the names (the other boards still matter: what
 * could block); in a combat, two rows, the attackers and what stands under each. A short table gets a lower band.
 */
export function laneHeight(tableHeight: number, kind: 'attack' | 'fight'): number {
  const short = tableHeight < 380;
  if (kind === 'attack') return short ? 104 : 124;
  return short ? 120 : Math.max(130, Math.min(162, Math.round(tableHeight * 0.27)));
}
