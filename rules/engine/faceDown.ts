/**
 * Face-down permanents (708): what turning one face up costs. Morph / megamorph / disguise: the
 * keyword's cost (702.37e, 702.168d); manifested or cloaked: a creature card's mana cost
 * (701.40b, 701.58c). null when it can't be turned face up that way.
 */
import type { TableState } from '@/game/types';
import type { BehaviourOf } from './run';

export type FaceDownHow = 'morph' | 'megamorph' | 'disguise' | 'manifest' | 'cloak';

export function faceUpCost(table: TableState, behaviourOf: BehaviourOf, iid: string, how?: FaceDownHow): { cost: string; how: FaceDownHow } | null {
  const c = table.cards[iid];
  if (!c) return null;
  const b = behaviourOf(c.copyOf ?? c.defId);
  for (const a of b?.faces[0]?.abilities ?? []) {
    if (a.kind !== 'keyword') continue;
    const k = a.name.toLowerCase();
    if ((k === 'morph' || k === 'megamorph' || k === 'disguise') && a.param && /^(\{[^}]+\})+$/.test(a.param.trim())) return { cost: a.param.trim(), how: k };
  }
  const def = table.defs[c.defId];
  if ((how === 'manifest' || how === 'cloak') && /\bCreature\b/.test((def?.typeLine ?? '').split(' — ')[0]) && def?.manaCost) return { cost: def.manaCost, how };
  return null;
}
