/**
 * What stands on the combat stage (CombatStage.tsx), from the table and this phone's own picks: whose combat it is, which
 * step, who is choosing, every opponent's part with their creatures as pictures, and who fights in it. Pure, and it
 * decides no rule: the places are the engine's own choices, the fights its combat state, the amounts the caller's.
 */
import type { SeatId, TableState } from '@/game';
import { tokenGroups } from '@/game/tokenGroups';
import type { RulesSnapshot } from '@/rules/engine/live';

import { askKind } from './askWords';
import { DAMAGE } from './damageAsk';
import { attackPlaces, laneGroups, type LaneFight, type LaneGroup } from './laneModel';
import { glanceOf } from './OpponentGlance';
import type { StageFight, StageInput, StagePart } from './stageLayout';
import type { CombatPick } from './useCombatPick';

const SEAT = 0;

/** One card on the stage: a creature, or identical ones as one with a count. */
export interface StageCardInfo { key: string; iids: string[]; role: 'picture' | 'attacker' | 'blocker'; mine: boolean; /** A blocker: whom it blocks. */ of?: string }
/** The card of a creature that stands a second time, in front of this attacker; and the creature a card's key is about. */
const blockKey = (iid: string, at: string) => `${iid}@${at}`;
export const keyCard = (key: string): string => key.split('@')[0];
export interface StageTotal { key: string; part: number | null; name: string; planeswalker?: string; total: number | null; /** How many more of yours can go there: "+ All". */ more: number; tax?: string }
export interface StageModel {
  kind: 'attack' | 'defend' | 'watch';
  /** 0 attackers, 1 blockers, 2 damage. */
  step: 0 | 1 | 2;
  /** Somebody else is choosing attackers or blocks (their seat). */
  choosing: number | null;
  /** Attack: this phone is choosing. */
  picking: 'attack' | 'block' | null;
  input: Omit<StageInput, 'width' | 'height' | 'line'>;
  cards: Map<string, StageCardInfo>;
  totals: StageTotal[];
  fights: Map<string, LaneFight>;
  /** Blocks are known: what gets through is said. */
  blocked: boolean;
  /** The last damage is dealt and somebody is still asked something: no number says more is coming. */
  dealt?: boolean;
  /** The end of combat step: the track says so. */
  ending?: boolean;
  /** `watch`: who attacks. */
  attacker: number | null;
  /** By opponent: how many of their lands are untapped. */
  lands: Map<number, number>;
}

/** The same combat with the lane folded ("Whole table"): its step and its players, and nobody standing in it. (The small pictures stay in `cards`, with no place: out of sight, ready to come back without being made again.) */
export const foldOf = (m: StageModel): StageModel => ({ ...m, cards: new Map([...m.cards].filter(([, c]) => c.role === 'picture')), fights: new Map(), totals: [], input: { ...m.input, fold: true, parts: m.input.parts.map((p) => ({ ...p, pictures: [], groups: [] })), foes: undefined, others: undefined } });

/**
 * An attack with one opponent's part at the full width (`seat`; null: everybody's). The others' cards stay in `cards`, with no
 * place: out of sight, ready to come back without being made again. The same model when that can't be: another combat than
 * yours, one opponent only, or they left the game.
 */
export const wideOf = (m: StageModel, seat: number | null): StageModel => (seat === null || m.kind !== 'attack' || m.input.parts.length < 2 || !m.input.parts.some((p) => p.seat === seat) ? m : { ...m, input: { ...m.input, wide: seat } });

/** The open attack or block question, whoever is asked (public). */
export function combatAsked(snap: RulesSnapshot | null | undefined): { seat: number; kind: 'attack' | 'block' | 'other' } | null {
  const p = snap?.pending;
  return p?.kind === 'combat' ? { seat: p.seat, kind: askKind(p.text) } : null;
}
/** Attackers are named and the engine still asks about them, one question after another (at whom each goes): nobody is in the combat yet. */
export const declaring = (state: TableState, snap: RulesSnapshot | null | undefined): boolean => combatAsked(snap)?.kind === 'other' && !snap!.overlay.combat?.attackers.some((a) => state.cards[a.iid]);
/** The lane is open: somebody chooses attackers (until all of it is answered), or a combat has attackers on the table. */
export function stageOpen(state: TableState, snap: RulesSnapshot | null | undefined): boolean {
  if (!snap) return false;
  return !!snap.overlay.combat?.attackers.some((a) => state.cards[a.iid]) || combatAsked(snap)?.kind === 'attack' || declaring(state, snap);
}

export interface StageLook {
  pick: Pick<CombatPick, 'ask' | 'active' | 'pairs' | 'sent' | 'follows'>;
  damage: (iid: string) => number;
  through?: (iid: string) => number | null;
  ptFor?: (iid: string) => { power: number } | null;
  isCreature?: (iid: string) => boolean;
  tramples?: (iid: string) => boolean;
  /** Attackers whose identical blockers stand one by one (laneModel.ts). */
  apart?: ReadonlySet<string>;
  /** What becomes of each blocker in the blow: a pile is one card for those it is the same for (laneModel.ts). */
  fate?: (iid: string) => number;
  dealt?: boolean;
}

export function stageModel(state: TableState, snap: RulesSnapshot, look: StageLook): StageModel {
  const n = state.players.length;
  const seats = Array.from({ length: n - 1 }, (_, k) => (SEAT + 1 + k) % n).filter((s) => !state.players[s].lost);
  const combat = snap.overlay.combat?.attackers.some((a) => state.cards[a.iid]) ? snap.overlay.combat : null;
  const asked = combatAsked(snap);
  const picking = look.pick.active && look.pick.ask ? look.pick.ask.kind : null;
  const cards: StageModel['cards'] = new Map(), fightsOf: StageModel['fights'] = new Map(), totals: StageTotal[] = [];
  const mineIs = (iid: string) => state.cards[iid]?.controller === SEAT;
  const put = (fight: LaneFight): StageFight => {
    // (A creature that blocks two stands in front of each: the second time under a name of its own, blockKey.)
    const f = fight.blockers.some((b) => cards.has(b.key)) ? { ...fight, blockers: fight.blockers.map((b) => (cards.has(b.key) ? { ...b, key: blockKey(b.key, fight.attacker.key) } : b)) } : fight;
    fightsOf.set(f.attacker.key, f);
    cards.set(f.attacker.key, { key: f.attacker.key, iids: f.attacker.iids, role: 'attacker', mine: mineIs(f.attacker.key) });
    for (const b of f.blockers) cards.set(b.key, { key: b.key, iids: b.iids, role: 'blocker', mine: mineIs(b.iids[0]), of: f.attacker.key });
    return { key: f.attacker.key, blockers: f.blockers.map((b) => b.key), past: f.blockers.length > 0 && f.attacker.iids.some((x) => !!look.tramples?.(x)) };
  };

  const attackSeat = combat?.attackingSeat ?? (asked && asked.kind !== 'block' ? asked.seat : null);
  const atMe = (g: LaneGroup) => g.key === `p${SEAT}` || g.key.startsWith(`p${SEAT}:`);
  const byPart = new Map<number, StagePart['groups'][number][]>();
  const others: { key: string; ids: string[] }[] = [];
  let foes: StageFight[] | undefined;
  let kind: StageModel['kind'];
  if (!combat && picking === 'attack') {
    kind = 'attack';
    for (const p of attackPlaces(state, look.pick.ask!, look.pick.pairs, look.damage)) {
      const seat = Number(p.key.slice(1).split(':')[0]);
      totals.push({ key: p.key, part: seat, name: p.name, total: p.total, more: p.more, ...(p.planeswalker ? { planeswalker: p.planeswalker } : {}), ...(p.tax ? { tax: p.tax } : {}) });
      if (p.planeswalker && !p.count) continue;
      byPart.set(seat, [...(byPart.get(seat) ?? []), { key: p.key, fights: p.cards.map((c) => put({ attacker: c, blockers: [], blocked: false, through: null })) }]);
    }
  } else if (combat) {
    const groups = laneGroups(state, combat, SEAT, { picked: picking === 'block' ? look.pick.pairs : undefined, through: look.through, damage: look.damage, apart: look.apart, fate: look.fate });
    kind = attackSeat === SEAT ? 'attack' : groups.some(atMe) ? 'defend' : 'watch';
    for (const g of groups) {
      const seat = Number(g.key.slice(1).split(':')[0]);
      const coming = g.fights.reduce((t, f) => t + f.attacker.iids.reduce((a, id) => a + look.damage(id), 0), 0);
      if (kind === 'defend' && !atMe(g)) {
        // Attackers at somebody else: small, at the edge.
        others.push({ key: g.key, ids: g.fights.map((f) => f.attacker.key) });
        g.fights.forEach((f) => cards.set(f.attacker.key, { key: f.attacker.key, iids: f.attacker.iids, role: 'attacker', mine: false }));
        totals.push({ key: g.key, part: null, name: g.name, total: coming, more: 0 });
        continue;
      }
      const fights = g.fights.map(put);
      if (kind === 'defend') (foes ??= []).push(...fights);
      else byPart.set(seat, [...(byPart.get(seat) ?? []), { key: g.key, fights }]);
      const pw = g.key.split(':')[1];
      totals.push({ key: g.key, part: kind === 'defend' ? null : seat, name: g.name, total: coming, more: 0, ...(pw ? { planeswalker: pw } : {}) });
    }
  } else kind = attackSeat === SEAT ? 'attack' : 'defend';

  // Everybody's other creatures, as pictures under their name (a pile without the ones that fight), and first what of
  // theirs can be attacked by itself.
  const busy = new Set([...cards.values()].flatMap((c) => c.iids));
  const lands = new Map<number, number>();
  const parts: StagePart[] = seats.map((seat) => {
    const g = glanceOf(state, seat, look as Parameters<typeof glanceOf>[2]);
    lands.set(seat, g.landsUp);
    const piles = tokenGroups(state, seat);
    const pictures: string[] = [];
    for (const t of totals) if (t.planeswalker && t.part === seat && state.cards[t.planeswalker]) { cards.set(t.planeswalker, { key: t.planeswalker, iids: [t.planeswalker], role: 'picture', mine: false }); pictures.push(t.planeswalker); busy.add(t.planeswalker); }
    for (const c of g.cards) {
      const left = (piles.get(c.iid) ?? [c.iid]).filter((x) => !busy.has(x));
      if (!left.length) continue;
      cards.set(left[0], { key: left[0], iids: left, role: 'picture', mine: false });
      pictures.push(left[0]);
    }
    return { seat, pictures, groups: byPart.get(seat) ?? [] };
  });

  // (The engine asks how damage is divided before the step has turned: on the track that is the damage already.)
  const dividing = DAMAGE.has(snap.pending?.ask?.key ?? '');
  const at = dividing || state.step === 'combat_damage' || state.step === 'end_of_combat' ? 2 : state.step === 'declare_blockers' || asked?.kind === 'block' ? 1 : 0;
  const choosing = asked && asked.seat !== SEAT && (asked.kind !== 'other' || at < 2 || dividing) ? asked.seat : null;
  const blocked = !!combat && at >= 1 && asked?.kind !== 'block' && !(asked && at === 1);
  // (One row until there are blocks to stand in the other; the player attacked has both at once, to block in.)
  const two = kind === 'defend' || blocked;
  return {
    kind, step: at, choosing, picking, cards, totals, fights: fightsOf, blocked, attacker: attackSeat, lands, ...(look.dealt ? { dealt: true } : {}), ...(look.dealt && state.step === 'end_of_combat' ? { ending: true } : {}),
    input: { kind, two, sent: !!combat, parts, ...(foes || kind === 'defend' ? { foes: foes ?? [] } : {}), ...(others.length ? { others } : {}) },
  };
}
