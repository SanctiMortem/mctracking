/**
 * Alternative costs a spell can be cast with (118.9): overload (702.96: "target" becomes "each"),
 * dash (702.109: haste, back to hand at the next end step), and a card's own "you may … rather
 * than pay this spell's mana cost" (Deflecting Swat free with a commander, Sephara's {W} and four
 * tapped flyers). The phone offers each one that's possible now; the engine charges it instead of
 * the mana cost. Only one alternative cost at a time (118.9a).
 */
import type { CastInfo, SeatId } from '@/game/types';
import type { Cost, Effect, ObjectSpec } from '../behaviour/types';
import { evalCondition } from './conditions';
import type { BehaviourOf, EngineView } from './run';
import { freeCast } from './restrictions';

export interface AltCost {
  alt: NonNullable<CastInfo['alt']>;
  /** "Overload {2}{W}{W}", "Dash {1}{R}", "Without paying its mana cost". */
  label: string;
  /** The mana it costs instead ("{2}{W}{W}"), '{0}' when free. */
  mana: string;
  /** Other costs it adds ("tap four untapped creatures you control with flying"). */
  costs: Cost[];
}

const describeCost = (c: Cost): string => {
  if (c.kind === 'tap_other') return `tap ${typeof c.what.count === 'number' ? c.what.count : 'a'} untapped ${c.what.hasKeyword ? `${c.what.hasKeyword} ` : ''}creature${c.what.count === 1 ? '' : 's'}`;
  if (c.kind === 'pay_life') return `pay ${c.amount} life`;
  if (c.kind === 'sacrifice') return 'sacrifice a permanent';
  return c.kind.replace(/_/g, ' ');
};

/** The alternative costs `seat` could cast this card with right now. */
export function altCosts(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string): AltCost[] {
  const card = view.table.cards[iid];
  const b = card ? behaviourOf(card.copyOf ?? card.defId) : null;
  if (!card) return [];
  const out: AltCost[] = [];
  for (const a of b ? b.faces[card.faceIndex]?.abilities ?? b.faces[0].abilities : []) {
    if (a.kind === 'keyword' && a.param && /^(\{[^}]+\})+$/.test(a.param)) {
      const k = a.name.toLowerCase();
      if (k === 'overload') out.push({ alt: 'overload', label: `Overload ${a.param}`, mana: a.param, costs: [] });
      if (k === 'dash') out.push({ alt: 'dash', label: `Dash ${a.param}`, mana: a.param, costs: [] });
      // 702.34a: flashback, cast from the graveyard for this cost; exiled as it leaves the stack.
      if (k === 'flashback' && view.table.players[seat]?.zones.graveyard.includes(iid)) out.push({ alt: 'flashback', label: `Flashback ${a.param}`, mana: a.param, costs: [] });
    }
    if (a.kind === 'static' && a.effect.kind === 'alt_cost' && (a.zone ?? 'stack') === 'stack' && !a.effect.what) {
      const e = a.effect;
      if (e.condition !== undefined && evalCondition(e.condition, { table: view.table, overlay: view.overlay, controller: seat, sourceIid: iid, memory: view.overlay.memory }) !== true) continue;
      if (e.costs === 'free') { out.push({ alt: 'other', label: 'Without paying its mana cost', mana: '{0}', costs: [] }); continue; }
      const mana = e.costs.flatMap((c) => (c.kind === 'mana' ? [c.mana] : [])).join('') || '{0}';
      const rest = e.costs.filter((c) => c.kind !== 'mana');
      out.push({ alt: 'other', label: `For ${mana}${rest.length ? ` and ${rest.map(describeCost).join(', ')}` : ''}`, mana, costs: rest });
    }
  }
  // "You may cast spells from your hand without paying their mana costs" (a permanent's standing permission).
  const free = freeCast(view, behaviourOf, seat, iid);
  if (free) out.push({ alt: 'other', label: `Without paying its mana cost (${free.source}${free.oncePerTurn ? ', once each turn' : ''})`, mana: '{0}', costs: [] });
  return out;
}

/** 702.96b: an overloaded spell's "target" is "each" (it has no targets). */
export function overloaded(effects: Effect[]): Effect[] {
  const swap = (o: unknown): unknown => {
    if (Array.isArray(o)) return o.map(swap);
    if (!o || typeof o !== 'object') return o;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(o as Record<string, unknown>)) out[k] = v;
    const spec = out as Partial<ObjectSpec>;
    if (spec.quantifier === 'target' || spec.quantifier === 'up_to_target' || spec.quantifier === 'any_number_target') { spec.quantifier = 'each'; delete spec.count; delete spec.min; }
    for (const [k, v] of Object.entries(out)) if (v && typeof v === 'object') out[k] = swap(v);
    return out;
  };
  return swap(effects) as Effect[];
}
