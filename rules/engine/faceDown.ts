/**
 * Face-down permanents (708): what turning one face up costs. Morph / megamorph / disguise: the
 * keyword's cost (702.37e, 702.168d); manifested or cloaked: a creature card's mana cost
 * (701.40b, 701.58c). null when it can't be turned face up that way.
 */
import type { TableState } from '@/game/types';
import type { Cost } from '../behaviour/types';
import { describeCost } from './altCosts';
import { revealWords } from './replace';
import { cardFront } from './halves';
import type { BehaviourOf } from './run';

export type FaceDownHow = 'morph' | 'megamorph' | 'disguise' | 'manifest' | 'cloak';

export function faceUpCost(table: TableState, behaviourOf: BehaviourOf, iid: string, how?: FaceDownHow): { cost: string; how: FaceDownHow; /** What it costs besides (or instead of) mana. */ costs?: Cost[]; /** 701.40c-d, 701.58c-d: the other way its controller may use instead (a manifested or cloaked card with morph or disguise: its mana cost). */ other?: { cost: string; how: FaceDownHow } } | null {
  const c = table.cards[iid];
  if (!c) return null;
  const def = table.defs[c.defId];
  // 701.40b: a creature card's mana cost (107.3: an X in it is 0 here).
  // (Its front face or permanent half is what the card is, 712.8a, 716.4.)
  const front = cardFront(def);
  const mana = (how === 'manifest' || how === 'cloak') && /\bCreature\b/.test(front.typeLine.split(' — ')[0]) && front.manaCost ? { cost: front.manaCost.replace(/\{X\}/g, '') || '{0}', how } : null;
  const b = behaviourOf(c.copyOf ?? c.defId);
  for (const a of b?.faces[0]?.abilities ?? []) {
    if (a.kind !== 'keyword') continue;
    const k = a.name.toLowerCase();
    if ((k === 'morph' || k === 'megamorph' || k === 'disguise') && a.param && /^(\{[^}]+\})+$/.test(a.param.trim())) return { cost: a.param.trim(), how: k, ...(mana ? { other: mana } : {}) };
    // "Morph—Reveal a green card in your hand" (Temur Charger): a cost that isn't mana (702.37a).
    if ((k === 'morph' || k === 'megamorph' || k === 'disguise') && a.cost?.length) return { cost: '{0}', how: k, costs: a.cost, ...(mana ? { other: mana } : {}) };
  }
  return mana;
}

/** The cost of turning it face up, in words: "{1}{G}", "reveal a green card from your hand". */
export function faceUpWords(up: { cost: string; costs?: Cost[] }): string {
  return up.costs?.length ? up.costs.map((c) => (c.kind === 'mana' ? c.mana : c.kind === 'reveal' ? `reveal ${revealWords(c.what, true)} from your hand` : describeCost(c))).join(', ') : up.cost;
}
