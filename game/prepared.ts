/**
 * Preparation cards (CR 723): a permanent card with a smaller "prepare spell" (an instant or
 * sorcery) printed inside its text box. The card can't be cast as that spell (723.3). While the
 * permanent is *prepared* (a designation, 723.3a: "enters prepared", "becomes prepared"), a copy of it
 * with only the prepare spell's characteristics lies in exile, and its controller may cast that copy;
 * the permanent stops being prepared as the copy becomes cast (723.3c).
 *
 * The designation is `chosen.prepared` on the permanent. The table keeps the copy with it, whoever sets
 * or takes the designation (the engine, a move by hand): there while the permanent is prepared and on
 * the battlefield, gone when it isn't. The copy names its permanent (`chosen.preparedBy`).
 */
import type { CardDef, CardInstance } from './types';

export interface PrepareSpell { name: string; typeLine: string; manaCost: string; manaValue: number }

const SPELL = /^(Instant|Sorcery)\b/;

/** The prepare spell printed on a card (723.2), or null when it isn't a preparation card. */
export function prepareSpellOf(def: Pick<CardDef, 'faces' | 'oracleText'> | undefined | null): PrepareSpell | null {
  const f = def?.faces;
  if (!f || f.length !== 2 || SPELL.test(f[0].typeLine ?? '') || !SPELL.test(f[1].typeLine ?? '')) return null;
  // (A modal double-faced card with a spell on its back never speaks of being prepared.)
  if (!/\bprepared\b/i.test([def?.oracleText ?? '', f[0].oracleText ?? ''].join('\n'))) return null;
  const manaCost = (f[1] as { manaCost?: string | null }).manaCost ?? '';
  let manaValue = 0;
  for (const m of manaCost.matchAll(/\{([^}]+)\}/g)) manaValue += /^\d+$/.test(m[1]) ? Number(m[1]) : m[1] === 'X' ? 0 : 1;
  return { name: f[1].name, typeLine: f[1].typeLine ?? '', manaCost, manaValue };
}

/** 723.3a: does this permanent have the prepared designation? */
export const isPrepared = (card: Pick<CardInstance, 'chosen'> | undefined | null): boolean => card?.chosen?.prepared === '1';

/** 105.2: the colours of a mana cost. */
const coloursOf = (cost: string): string[] => ['W', 'U', 'B', 'R', 'G'].filter((c) => new RegExp(`\\{[^}]*${c}[^}]*\\}`).test(cost));

/** 723.3c: the copy in exile has only the prepare spell's characteristics: they are its normal ones. */
export function prepareCopyDef(def: CardDef): CardDef | null {
  const p = prepareSpellOf(def);
  if (!p) return null;
  const f = def.faces![1];
  return {
    id: `${def.id}#prepared`, name: p.name, typeLine: p.typeLine, oracleText: f.oracleText ?? null, imageNormal: def.imageNormal, imageSmall: def.imageSmall,
    faces: null, manaCost: p.manaCost, manaValue: p.manaValue, colors: coloursOf(p.manaCost),
  };
}

/** The permanent whose prepare spell this object in exile is the copy of, or null for anything else. */
export const preparedHost = (card: Pick<CardInstance, 'chosen'> | undefined | null): string | null => card?.chosen?.preparedBy ?? null;
