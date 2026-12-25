/**
 * Combat at a glance (Gabo, 2026-12-12: the sentences were cut off): one row per attacker — a pile of
 * identical unblocked attackers is one row with a count — with whom it attacked or what blocked it, the
 * damage it dealt and took, and what died; then one line per player who was hit: damage taken, commander
 * damage, life. Before damage the amounts are the engine's plan (`planned`), after it what was dealt.
 * Pure: the same snapshot gives the same table on every phone (the viewer is "you").
 */
import { apply, type SeatId, type TableState } from '@/game';
import { charsFor } from '@/rules/engine/characteristics';
import { combatDamage, damagePlan } from '@/rules/engine/combat';
import { snapshotOf } from '@/rules/engine/live';
import type { BehaviourOf } from '@/rules/engine/run';
import { playerCant } from '@/rules/engine/restrictions';
import { applyOverlay, GOLDFISH, type CombatState, type RulesOverlay } from '@/rules/state/overlay';

import { cardName } from './combatMarks';
import { tw } from './words';

const BEFORE_DAMAGE = new Set(['declare_blockers', 'combat_damage']);

export interface CombatRow {
  key: string;
  /** The attackers in this row (more than one: a pile). */
  iids: string[];
  name: string;
  count: number;
  /** Whom it attacked: a player ("you" for this phone) or a planeswalker. */
  against: string;
  blockedBy: { iid: string; name: string }[];
  /** Damage this attacker deals (each, for a pile): to the player, the planeswalker or its blockers. */
  dealt: number;
  /** Damage its blockers deal back to it. */
  taken: number;
  /** What died in this fight: the attacker(s) and/or blockers, by name. */
  died: string[];
  /** It deals its damage in the first of the two damage steps (510.4). */
  firstStrike?: boolean;
}

export interface CombatTotal { seat: SeatId; name: string; took: number; commander: number; lifeBefore: number; life: number; /** This combat takes them out: no life left, 21 from one commander, ten poison. */ lethal?: boolean }

export interface CombatTable {
  title: string;
  /** The amounts are the plan (blockers declared, damage not dealt yet). */
  planned: boolean;
  rows: CombatRow[];
  totals: CombatTotal[];
}

type Line = { source: string; to: { seat: SeatId } | { iid: string }; amount: number; sourceName?: string; toName?: string };

export interface Forecast { lines: Line[]; /** Who strikes in the first step. */ first: Set<string>; /** The players after it. */ after: TableState['players']; /** The seats it takes out. */ lethal: Set<SeatId> }

/**
 * All the damage this combat is about to deal, as the engine would deal it now: both steps when something has first or
 * double strike (what dies in the first deals nothing in the second), with prevention, trample, infect and commander
 * damage. Divisions still to be chosen are the engine's own. Null when it can't be worked out.
 */
export function forecast(state: TableState, overlay: RulesOverlay, behaviourOf: BehaviourOf): Forecast | null {
  try {
    let t = state;
    let o = overlay;
    const lines: Line[] = [];
    const first = new Set<string>();
    for (let k = 0; k < 2; k++) {
      const plan = damagePlan({ table: t, overlay: o }, behaviourOf);
      const r = combatDamage({ table: t, overlay: o }, behaviourOf);
      if (r.problems.length) return null;
      for (const e of r.gameEvents) {
        if (e.kind !== 'damage' || !e.source.iid) continue;
        const to = e.toSeat !== undefined ? { seat: e.toSeat } : e.toObj?.iid ? { iid: e.toObj.iid } : null;
        if (to) lines.push({ source: e.source.iid, to, amount: e.amount });
        if (plan.firstStrike) first.add(e.source.iid);
      }
      for (const e of r.tableEvents) if (!('seat' in e) || e.seat !== GOLDFISH) t = apply(t, e);
      for (const e of r.overlayEvents) o = applyOverlay(o, e);
      if (!plan.firstStrike) break;
      const chars = charsFor({ table: t, overlay: o }, behaviourOf);
      const dead = new Set([...(o.combat?.attackers ?? []).map((a) => a.iid), ...Object.keys(o.combat?.blockers ?? {})].filter((iid) => {
        const c = chars(iid);
        return !!c && c.toughness !== undefined && (c.toughness <= 0 || (!c.keywords.includes('indestructible') && ((o.damage[iid] ?? 0) >= c.toughness || !!o.deathtouch[iid])));
      }));
      if (!dead.size) continue;
      o = applyOverlay(o, { type: 'leave_combat', iids: [...dead] });
      t = { ...t, players: t.players.map((p) => ({ ...p, zones: { ...p.zones, battlefield: p.zones.battlefield.filter((x) => !dead.has(x)) } })) };
    }
    const lethal = new Set(t.players.filter((p) => !p.lost && lines.some((l) => 'seat' in l.to && l.to.seat === p.seat)
      && (p.life <= 0 || p.poison >= 10 || Object.values(p.commanderDamage ?? {}).some((n) => n >= 21))
      && !playerCant({ table: state, overlay }, behaviourOf, p.seat, ['lose'])).map((p) => p.seat));
    return { lines, first, after: t.players, lethal };
  } catch { return null; }
}

const onField = (state: TableState, iid: string) => state.players.some((p) => p.zones.battlefield.includes(iid));

export function combatTable(state: TableState, behaviourOf: BehaviourOf, viewer: SeatId = 0): CombatTable | null {
  const snap = snapshotOf(state);
  if (!snap) return null;
  const combat = snap.overlay.combat ?? null;
  const done: CombatState | null = combat ?? snap.overlay.lastCombat ?? null;
  if (!done || !done.attackers.length) return null;
  const dealtLines: Line[] = done.dealt ?? [];
  let planLines: Line[] = [];
  const blocksKnown = combat && state.step && BEFORE_DAMAGE.has(state.step) && (state.step === 'declare_blockers' || (combat.damageSteps === 1 && combat.struckFirst.length > 0 && !!snap.pending));
  const coming = combat && blocksKnown ? forecast(state, snap.overlay, behaviourOf) : null;
  if (combat && blocksKnown) planLines = coming?.lines ?? damagePlan({ table: state, overlay: snap.overlay }, behaviourOf).lines;
  if (!planLines.length && !dealtLines.length) return null;
  const lines = [...dealtLines, ...planLines];
  const planned = planLines.length > 0;
  const after = dealtLines.length > 0 && !planned;

  // Names: what the dealt lines recorded (a token that died is gone from the state), else the card's.
  const known = new Map<string, string>();
  for (const l of dealtLines) {
    if (l.sourceName) known.set(l.source, l.sourceName);
    if ('iid' in l.to && l.toName) known.set(l.to.iid, l.toName);
  }
  const nameOf = (iid: string) => known.get(iid) ?? cardName(state, iid);
  const whom = (seat: SeatId) => (seat === GOLDFISH ? 'goldfish' : seat === viewer ? tw('combat.you') : state.players[seat]?.name ?? `Seat ${seat + 1}`);
  const dead = (iid: string) => after && !onField(state, iid);

  const single: CombatRow[] = done.attackers.map((a) => {
    // A blocker that died is gone from blockedBy afterwards: the dealt lines still say who fought whom.
    const fought = lines.flatMap((l) => (l.source === a.iid && 'iid' in l.to && l.to.iid !== a.planeswalker ? [l.to.iid] : 'iid' in l.to && l.to.iid === a.iid ? [l.source] : []));
    const blockers = [...new Set([...(a.blockedBy ?? []), ...fought])];
    const dealt = lines.filter((l) => l.source === a.iid).reduce((n, l) => n + l.amount, 0);
    const taken = lines.filter((l) => 'iid' in l.to && l.to.iid === a.iid).reduce((n, l) => n + l.amount, 0);
    const died = [a.iid, ...blockers].filter(dead).map(nameOf);
    const against = a.planeswalker ? nameOf(a.planeswalker) : whom(a.defender);
    return { key: a.iid, iids: [a.iid], name: nameOf(a.iid), count: 1, against, blockedBy: blockers.map((b) => ({ iid: b, name: nameOf(b) })), dealt, taken, died, ...(coming?.first.has(a.iid) || dealtLines.some((l) => l.source === a.iid && (l as { firstStrike?: boolean }).firstStrike) ? { firstStrike: true } : {}) };
  });

  // Piles: identical unblocked attackers (same name, same target, same damage, same fate) are one row.
  const rows: CombatRow[] = [];
  for (const r of single) {
    const same = !r.blockedBy.length && rows.find((o) => !o.blockedBy.length && o.name === r.name && o.against === r.against && o.dealt === r.dealt && o.taken === r.taken && !!o.died.length === !!r.died.length);
    if (same) { same.iids.push(...r.iids); same.count += 1; same.died.push(...r.died); }
    else rows.push({ ...r, iids: [...r.iids], died: [...r.died] });
  }

  const seats = [...new Set(lines.flatMap((l) => ('seat' in l.to ? [l.to.seat] : [])))].filter((s) => s !== GOLDFISH && state.players[s]);
  const totals: CombatTotal[] = seats.map((seat) => {
    const p = state.players[seat];
    const mine = (ls: Line[]) => ls.filter((l) => 'seat' in l.to && l.to.seat === seat);
    const isCommander = (iid: string) => {
      const c = state.cards[iid];
      return !!c && (c.commander || p.commanderDamage?.[`${c.owner}:${c.defId}`] !== undefined);
    };
    const took = mine(lines).reduce((n, l) => n + l.amount, 0);
    const commander = mine(lines).filter((l) => isCommander(l.source)).reduce((n, l) => n + l.amount, 0);
    const pending = mine(planLines).reduce((n, l) => n + l.amount, 0);
    // Before damage: life now → life after the plan. After: life now (other effects may have changed it too).
    return planned
      ? { seat, name: whom(seat), took, commander, lifeBefore: p.life, life: coming?.after[seat]?.life ?? p.life - pending, ...(coming?.lethal.has(seat) ? { lethal: true } : {}) }
      : { seat, name: whom(seat), took, commander, lifeBefore: p.life, life: p.life };
  });

  const title = combat ? (done.attackingSeat === viewer ? tw('combat.titleYou') : tw('combat.titleThem', { name: state.players[done.attackingSeat]?.name ?? '' })) : tw('combat.titleLast');
  return { title, planned, rows, totals };
}
