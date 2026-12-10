/**
 * Cards printed with two halves on one face ("A // B"): split cards (709: two instants or
 * sorceries), adventurer and omen cards (a permanent with an instant or sorcery half you may cast
 * instead), and Rooms (709.5: two doors on one enchantment). The table knows such a card by its
 * joined name, type line and mana cost; this file takes them apart.
 */
import type { CardDef } from '@/game/types';

export interface Half { name: string; manaCost: string | null; typeLine: string; text: string }

/** 'adventure' covers Omens too (the same card frame; an Omen is shuffled away instead of exiled). */
export type Layout = 'split' | 'adventure' | 'room';

type Def = Pick<CardDef, 'name' | 'typeLine' | 'manaCost' | 'oracleText' | 'faces'>;

/** The two halves of a card printed that way (not a double-faced card), else null. */
export function halvesOf(def: Def | undefined | null): Half[] | null {
  if (!def || def.faces?.length || !def.name.includes(' // ')) return null;
  const names = def.name.split(' // ');
  const types = (def.typeLine ?? '').split(' // ');
  if (names.length !== 2 || types.length !== 2) return null;
  const costs = (def.manaCost ?? '').split(' // ');
  const texts = (def.oracleText ?? '').split(/\n\/\/\n/);
  return names.map((name, i) => ({ name, manaCost: costs.length === 2 ? costs[i].trim() || null : null, typeLine: types[i].trim(), text: texts[i] ?? '' }));
}

const SPELL = /^(Instant|Sorcery)\b/;

export function layoutOf(def: Def | undefined | null): Layout | null {
  const h = halvesOf(def);
  if (!h) return null;
  if (h.every((x) => SPELL.test(x.typeLine))) return 'split';
  if (!SPELL.test(h[0].typeLine) && SPELL.test(h[1].typeLine) && /—.*\b(Adventure|Omen)\b/.test(h[1].typeLine)) return 'adventure';
  if (h.every((x) => /—.*\bRoom\b/.test(x.typeLine))) return 'room';
  return null;
}

/** An Omen (the second half's subtype): as it resolves it is shuffled into its owner's library, not exiled. */
export const isOmen = (def: Def | undefined | null): boolean => layoutOf(def) === 'adventure' && /\bOmen\b/.test(halvesOf(def)![1].typeLine);

/**
 * The type line a card has when it isn't a spell being cast as its other half: an adventurer card
 * is only its permanent half everywhere but on the stack; a Room's two doors share one type line
 * (709.5a). A split card has both halves' types (709.4c): its joined type line stays.
 */
export function ownTypeLine(def: Pick<CardDef, 'name' | 'typeLine' | 'faces'> | undefined | null): string {
  const tl = def?.typeLine ?? '';
  if (!def || def.faces?.length || !tl.includes(' // ')) return tl;
  const [a, b] = tl.split(' // ');
  return SPELL.test(a) && SPELL.test(b ?? '') ? tl : a;
}

/** The name a card has outside the stack: an adventurer card's is its permanent half's; split cards and Rooms keep both (709.4b). */
export function ownName(def: Pick<CardDef, 'name' | 'typeLine' | 'faces'> | undefined | null): string {
  const name = def?.name ?? '';
  if (!def || def.faces?.length || !name.includes(' // ')) return name;
  const types = (def.typeLine ?? '').split(' // ');
  return types.length === 2 && !SPELL.test(types[0]) && SPELL.test(types[1]) ? name.split(' // ')[0] : name;
}

/** The mana cost a card is cast for when no half is named: the first half's (an adventurer card's permanent half). */
export const ownManaCost = (def: Pick<CardDef, 'manaCost'> | undefined | null): string | null => {
  const c = def?.manaCost ?? null;
  return c && c.includes(' // ') ? c.split(' // ')[0].trim() || null : c;
};

/** "{2}{W}{W}" → 4 (X as 0; a hybrid symbol counts its largest part, 202.3f: {W/U} 1, {2/B} 2): a half's mana value. */
export function halfManaValue(cost: string | null): number {
  let n = 0;
  for (const m of (cost ?? '').matchAll(/\{([^}]+)\}/g)) n += m[1] === 'X' ? 0 : Math.max(...m[1].split('/').map((x) => (/^\d+$/.test(x) ? Number(x) : 1)));
  return n;
}

/** The colours of a mana cost (202.2): "{1}{R}{W/U}" → W, U, R (in WUBRG order). */
export function costColors(cost: string | null | undefined): string[] {
  const seen = new Set<string>();
  for (const m of (cost ?? '').matchAll(/\{([^}]+)\}/g)) for (const ch of m[1].split('/')) if ('WUBRG'.includes(ch) && ch.length === 1) seen.add(ch);
  return [...'WUBRG'].filter((ch) => seen.has(ch));
}

/**
 * A Room on the battlefield has the name and mana cost of its unlocked doors only (709.5): with one
 * door unlocked it is that half, with none it has no name, no mana cost and no colour.
 */
export function roomNow(def: Def | undefined | null, chosen: Record<string, string> | undefined): { name: string; manaCost: string; manaValue: number; colors: string[] } | null {
  if (layoutOf(def) !== 'room') return null;
  const open = halvesOf(def)!.filter((_, i) => chosen?.[`door${i}`] === '1');
  const manaCost = open.map((h) => h.manaCost ?? '').join('');
  return { name: open.map((h) => h.name).join(' // '), manaCost, manaValue: open.reduce((t, h) => t + halfManaValue(h.manaCost), 0), colors: costColors(manaCost) };
}

/** Is this door of a Room locked (709.5c)? An ability tagged with a door works only while that door is unlocked. */
export const doorLocked = (chosen: Record<string, string> | undefined, a: { door?: number }): boolean => a.door !== undefined && chosen?.[`door${a.door}`] !== '1';

/**
 * A modal double-faced card (712.3: either face may be cast or played), as opposed to a transforming
 * one (712.8a: only the front can be cast). The table's card has no layout; a card whose faces talk
 * of transforming, converting, disturb, day and night, craft or meld is the transforming kind.
 */
export function isModalDfc(def: Pick<CardDef, 'faces' | 'oracleText'> | undefined | null): boolean {
  if (!def?.faces || def.faces.length !== 2) return false;
  const text = [def.oracleText ?? '', ...def.faces.map((f) => f.oracleText ?? '')].join('\n');
  // (A preparation card's inset spell can't be cast from the card either, 723.3.)
  return !/\btransform|\bconvert|\bdisturb\b|\bdaybound\b|\bnightbound\b|\bcraft with\b|\bmeld|\bflip\b|\bprepared\b/i.test(text);
}
