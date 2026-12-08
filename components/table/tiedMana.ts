/**
 * Virtual table — mana kept apart from the floating pool (106.6, `RulesSnapshot.tied`): mana that
 * may be spent only on certain things, that gives the spell it pays for something, or that stays
 * as steps end. A short plain label for each, for the pips beside the pool and the pay sheet.
 */
import type { TiedMana } from '@/rules/engine/mana';

import { tw } from './words';

/** "only for Dragon spells · stays until end of turn": what is special about this mana, in a few words. */
export function tiedLabel(t: Pick<TiedMana, 'only' | 'spendOnly' | 'spendOn' | 'grantsSpell' | 'persists' | 'onSpent'>): string {
  const parts = [
    t.spendOnly ? tw('mana.onlyTo', { what: t.spendOnly }) : t.only ? tw('mana.onlyFor', { what: t.only }) : t.spendOn ? tw('mana.onlySome') : '',
    t.grantsSpell?.cantBeCountered ? tw('mana.cantBeCountered') : '',
    t.grantsSpell?.keywords?.length ? tw('mana.gives', { what: t.grantsSpell.keywords.join(', ') }) : '',
    t.onSpent ? tw('mana.onSpent') : '',
    t.persists ? (t.persists === 'end_of_turn' ? tw('mana.staysTurn') : tw('mana.stays', { what: String(t.persists).replace(/_/g, ' ') })) : '',
  ].filter(Boolean);
  return parts.join(' · ') || tw('mana.keptApart');
}

/** The tied mana of a seat (none on an old saved game). */
export function tiedOf(snap: { tied?: Record<string, TiedMana[]> } | null | undefined, seat: number): TiedMana[] {
  const list = snap?.tied?.[String(seat)];
  return Array.isArray(list) ? list.filter((t) => t && t.mana) : [];
}
