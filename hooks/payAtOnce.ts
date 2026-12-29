/**
 * Casting pays at once when there is nothing to choose (table menus, change 5; the owner's yes 2026-12-29): the pay sheet
 * used to open for every spell, nearly always only to press "Tap 3 and cast" on what the game had picked. It still opens
 * whenever its player could want something else than that. In doubt it opens: a tap more, never a land spent by surprise.
 */
import type { SeatId } from '@/game/types';
import { charsFor } from '@/rules/engine/characteristics';
import { otherManaPossible } from '@/rules/engine/manaSources';
import { costTotal, poolOf, poolTotal, unitsOf, type CostParts, type ManaSource } from '@/rules/engine/mana';
import type { RulesSnapshot } from '@/rules/engine/live';
import type { BehaviourOf, EngineView } from '@/rules/engine/run';
import { withGrantedAbilities } from '@/rules/engine/statics';

import type { PayAsk } from './useRulesEngine';

/** What the pay sheet may say besides (the engine's life payments and convoke): each is a choice. */
type Ask = PayAsk & { byLife?: unknown[]; life?: number; helps?: unknown[] };

/** The spell looks at the mana it was cast with (adamant, converge, sunburst, "if {R} was spent"): which mana is a choice. */
const COLOUR_MATTERS = /\b(sunburst|converge|adamant)\b|\bspent to cast\b|\bcolou?rs? of mana\b/i;

/** Could this source pay any part of the cost? One that has several mana abilities is taken as able to. */
function helps(s: ManaSource, cost: CostParts, several: boolean): boolean {
  if (cost.generic > 0 || several || cost.hybrid.some((h) => h.includes('generic2')) || (cost.snow && s.snow)) return true;
  const wanted = new Set([...Object.entries(cost.colored).flatMap(([k, n]) => (n ? [k] : [])), ...cost.hybrid.flat()]);
  return unitsOf(s).some((u) => u.some((k) => wanted.has(k) || (k === 'any' && [...wanted].some((w) => w !== 'C'))));
}

/** The sources to tap when the cast has one sensible payment and nothing else to choose; null: the pay sheet opens. */
export function payAtOnce(ask: Ask, snap: RulesSnapshot, view: EngineView, behaviourOf: BehaviourOf, seat: SeatId): string[] | null {
  const { suggested, parts } = ask;
  if (ask.kind !== 'cast' || !suggested?.length) return null;
  // Something on the sheet to choose: the way to cast it, X, an extra cost, modes, what to sacrifice, life or creatures instead of mana.
  if (ask.way || ask.x !== undefined || ask.extras?.length || ask.modes || ask.choice || ask.emerge || ask.ifTargets?.some((t) => t.mana)) return null;
  if (ask.alt?.costs.length || ask.byLife?.length || ask.life || ask.helps?.length || parts.hybrid.some((h) => h.includes('life'))) return null;
  // Floating mana, or mana kept apart: whether to use it is a choice.
  if (poolTotal(poolOf(snap, seat)) || ask.tied?.length) return null;

  const table = view.table;
  const card = table.cards[ask.iid];
  const def = card && table.defs[card.copyOf ?? card.defId];
  if (!def || COLOUR_MATTERS.test([def.oracleText, ...(def.faces ?? []).map((f) => f.oracleText)].join('\n'))) return null;

  const abilities = (iid: string) => {
    const c = table.cards[iid];
    return withGrantedAbilities(view, behaviourOf, iid, behaviourOf(c.copyOf ?? c.defId))?.faces[c.faceIndex]?.abilities ?? [];
  };
  const picked = ask.sources.filter((s) => suggested.includes(s.iid));
  // Each only taps for mana: nothing sacrificed, no life or damage for it, nothing that happens because it was tapped.
  for (const s of picked) {
    const all = abilities(s.iid), a = all[s.index];
    if (a?.kind !== 'activated' || a.costs.some((c) => c.kind !== 'tap') || a.effects.some((e) => e.kind !== 'add_mana')) return null;
    if (all.some((x) => x.kind === 'triggered' && (x.event.on === 'becomes_tapped' || x.event.on === 'tapped_for_mana'))) return null;
  }
  // Mana left over whose colour somebody has to say.
  if (picked.some((s) => s.makes.any) && picked.reduce((n, s) => n + poolTotal(s.makes), 0) > costTotal(parts)) return null;

  // The only sensible payment: everything that could pay is used, or all of it is the same card (five Mountains, pay with three).
  const able = ask.sources.filter((s) => helps(s, parts, abilities(s.iid).filter((x) => x.kind === 'activated' && x.isManaAbility).length > 1));
  if (able.some((s) => !suggested.includes(s.iid))) {
    const chars = charsFor(view, behaviourOf);
    // (The same in every way that counts: what it makes, whether it is a creature now, what is on it.)
    const same = (s: ManaSource) => { const c = table.cards[s.iid]; return JSON.stringify([chars(s.iid)?.name ?? table.defs[c.copyOf ?? c.defId]?.name, s.makes, s.rank, c.counters, Object.values(table.cards).some((x) => x.attachedTo === s.iid)]); };
    if (new Set(able.map(same)).size > 1) return null;
  }
  // Mana the sheet can't tap by itself (a Signet, a card in hand): its player may want that instead.
  if (otherManaPossible(view, behaviourOf, seat, ask.sources, undefined, { kind: 'spell', iid: ask.iid })) return null;
  return suggested;
}
