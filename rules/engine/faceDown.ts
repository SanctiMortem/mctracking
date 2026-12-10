/**
 * Face-down permanents (708): what turning one face up costs. Morph / megamorph / disguise: the
 * keyword's cost (702.37e, 702.168d); manifested or cloaked: a creature card's mana cost
 * (701.40b, 701.58c). null when it can't be turned face up that way.
 */
import type { TableState } from '@/game/types';
import type { BehaviourOf } from './run';

export type FaceDownHow = 'morph' | 'megamorph' | 'disguise' | 'manifest' | 'cloak';

export function faceUpCost(table: TableState, behaviourOf: BehaviourOf, iid: string, how?: FaceDownHow): { cost: string; how: FaceDownHow; /** 701.40c-d, 701.58c-d: the other way its controller may use instead (a manifested or cloaked card with morph or disguise: its mana cost). */ other?: { cost: string; how: FaceDownHow } } | null {
  const c = table.cards[iid];
  if (!c) return null;
  const def = table.defs[c.defId];
  // 701.40b: a creature card's mana cost (107.3: an X in it is 0 here).
  const mana = (how === 'manifest' || how === 'cloak') && /\bCreature\b/.test((def?.typeLine ?? '').split(' — ')[0]) && def?.manaCost ? { cost: def.manaCost.replace(/\{X\}/g, '') || '{0}', how } : null;
  const b = behaviourOf(c.copyOf ?? c.defId);
  for (const a of b?.faces[0]?.abilities ?? []) {
    if (a.kind !== 'keyword') continue;
    const k = a.name.toLowerCase();
    if ((k === 'morph' || k === 'megamorph' || k === 'disguise') && a.param && /^(\{[^}]+\})+$/.test(a.param.trim())) return { cost: a.param.trim(), how: k, ...(mana ? { other: mana } : {}) };
  }
  return mana;
}
