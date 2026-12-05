/**
 * A spell's total cost as cast (601.2f): its mana cost, plus additional costs the engine knows
 * (commander tax, 903.8), minus reductions it understands (cost_change statics: "instant and
 * sorcery spells you cast cost {1} less", affinity-style "costs {1} less for each artifact you
 * control" on the card itself). The arithmetic comes back in words for the pay sheet:
 * "{3}", "− 1 (Goblin Electromancer)", "= {2}". What the engine can't count stays out (the player
 * can still pay less: a shortfall is noted, never blocked).
 */
import { commanderTax } from '@/game/core';
import type { SeatId } from '@/game/types';
import { evalAmount, evalCondition } from './conditions';
import { costTotal, parseCost, type CostParts } from './mana';
import { fitsObject, objInfo } from './objects';
import type { BehaviourOf, EngineView } from './run';
import { activeStatics } from './statics';

export interface SpellCost {
  parts: CostParts;
  total: number;
  /** "{2}{G}{G}", "+ 2 (commander tax)", "− 1 (Goblin Electromancer)", "= 5". Only the first line when nothing changes it. */
  lines: string[];
  /** As printed, or "{n}" when only the mana value is known. */
  printed: string;
}

const deltaOf = (d: string): number | null => {
  const m = d.match(/^([+-])\{(\d+)\}$/);
  return m ? (m[1] === '-' ? -1 : 1) * Number(m[2]) : null;
};

export function spellCost(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, iid: string, x = 0, alt?: { mana: string; label: string } | null): SpellCost | null {
  const { table, overlay } = view;
  const card = table.cards[iid];
  const def = card ? table.defs[card.defId] : undefined;
  if (!card || !def) return null;
  // 118.9: an alternative cost replaces the mana cost (commander tax and changes still apply, 118.9d, 903.8).
  const printed = alt ? alt.mana : def.manaCost ?? (def.manaValue ? `{${def.manaValue}}` : '{0}');
  const parts = parseCost(printed, x);
  const lines = [printed];
  // 903.8: commander tax.
  if (table.players[seat]?.zones.command.includes(iid)) {
    const tax = commanderTax(table, seat, card.defId);
    if (tax) { parts.generic += tax; lines.push(`+ ${tax} (commander tax)`); }
  }
  // Reductions and increases the catalog understands.
  const me = objInfo(table, iid);
  const changes: { n: number; from: string }[] = [];
  const consider = (e: { what: unknown; delta: string; per?: unknown; condition?: unknown; who?: string }, sourceIid: string, controller: SeatId, self: boolean) => {
    if (e.who === 'opponent' ? controller === seat : e.who !== 'any' && controller !== seat) return;
    const d = deltaOf(e.delta);
    if (d === null || !me) return;
    if (!self && fitsObject({ ...(e.what as object), quantifier: 'a', zone: undefined, noun: undefined } as never, me, { controller, sourceIid }) !== true) return;
    if (e.condition !== undefined && evalCondition(e.condition as never, { table, overlay, controller, sourceIid, memory: overlay.memory }) !== true) return;
    const per = e.per === undefined ? 1 : evalAmount(e.per as never, { table, overlay, controller, sourceIid, memory: overlay.memory });
    if (per === null || per === 0) return;
    changes.push({ n: d * per, from: table.defs[table.cards[sourceIid]?.defId]?.name ?? 'an effect' });
  };
  for (const s of activeStatics(view, behaviourOf)) if (s.effect.kind === 'cost_change' && s.sourceIid !== iid) consider(s.effect, s.sourceIid, s.controller, false);
  // The card's own "costs {1} less for each …" (it works while the spell is being cast).
  const own = behaviourOf(card.copyOf ?? card.defId);
  for (const a of own?.faces[card.faceIndex]?.abilities ?? []) {
    if (a.kind === 'static' && a.effect.kind === 'cost_change' && (a.zone === 'stack' || (a.effect.what as { quantifier?: string }).quantifier === 'this')) consider(a.effect, iid, seat, true);
  }
  for (const c of changes) {
    // 601.2f: reductions only take generic mana, never below zero.
    const before = parts.generic;
    parts.generic = Math.max(0, parts.generic + c.n);
    const applied = parts.generic - before;
    if (applied) lines.push(`${applied < 0 ? '−' : '+'} ${Math.abs(applied)} (${c.from})`);
  }
  const total = costTotal(parts);
  if (lines.length > 1) lines.push(`= ${total}`);
  return { parts, total, lines, printed };
}
