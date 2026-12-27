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

/**
 * What a card is anywhere but on the battlefield and the stack: its front face (712.8a), its permanent half (716.4), a split
 * card's two halves together (709.4). A land with an Adventure has no mana cost: the one printed is its Adventure's.
 */
export function cardFront(def: Def | undefined | null): { name: string; typeLine: string; manaCost: string | null } {
  const f = def?.faces?.[0];
  if (f) return { name: f.name, typeLine: f.typeLine ?? '', manaCost: f.manaCost ?? def!.manaCost ?? null };
  if (!def || layoutOf(def) !== 'adventure') return { name: def?.name ?? '', typeLine: ownTypeLine(def), manaCost: def?.manaCost ?? null };
  const typeLine = ownTypeLine(def);
  return { name: ownName(def), typeLine, manaCost: (def.manaCost ?? '').includes(' // ') || !/\bLand\b/.test(typeLine.split(' — ')[0]) ? ownManaCost(def) : '' };
}

/** Every name a card can be named by (201.4b: one half's or one face's, never both together). */
export const namesOf = (def: Def | undefined | null): string[] => (def?.faces?.length ? def.faces.map((f) => f.name) : halvesOf(def)?.map((h) => h.name) ?? (def ? [def.name] : []));

/** "{2}{W}{W}" → 4 (X as 0; a hybrid symbol counts its largest part, 202.3f: {W/U} 1, {2/B} 2): a half's mana value. */
export function halfManaValue(cost: string | null): number {
  let n = 0;
  for (const m of (cost ?? '').matchAll(/\{([^}]+)\}/g)) n += m[1] === 'X' ? 0 : Math.max(...m[1].split('/').map((x) => (/^\d+$/.test(x) ? Number(x) : 1)));
  return n;
}

/**
 * A card's printed mana value (202.3): the number its card data gives, else worked out from its mana cost (a saved game, or a
 * card row, that lacks the number). A double-faced card's is its front's (202.3b), an adventurer card's its permanent half's,
 * a split card's or a Room's both halves' together (202.3d). Undefined when neither is known: that is never 0 by default.
 * The one place that reads `CardDef.manaValue` (guard: __tests__/unit/rules/printedReads.test.ts).
 */
export function defManaValue(def: CardDef | undefined | null): number | undefined {
  if (!def) return undefined;
  if (typeof def.manaValue === 'number') return def.manaValue;
  const { manaCost, typeLine } = cardFront(def);
  // 202.3a: a land, and a token made by hand or by an effect, has no mana cost, whether or not its data says so.
  if (manaCost === null) return def.id.startsWith('token:') || /\bLand\b/.test(typeLine.split(' — ')[0]) ? 0 : undefined;
  const layout = layoutOf(def);
  return halfManaValue(layout === 'split' || layout === 'room' ? manaCost : ownManaCost({ manaCost }));
}

/** The colours of a mana cost (202.2): "{1}{R}{W/U}" → W, U, R (in WUBRG order). */
export function costColors(cost: string | null | undefined): string[] {
  const seen = new Set<string>();
  for (const m of (cost ?? '').matchAll(/\{([^}]+)\}/g)) for (const ch of m[1].split('/')) if ('WUBRG'.includes(ch) && ch.length === 1) seen.add(ch);
  return [...'WUBRG'].filter((ch) => seen.has(ch));
}

/**
 * What a card is as a spell: the part of it that is cast, and the way it is cast. `half`: one half of a split card, adventurer
 * card or Room (709.3b, 716.3a); `back`: a double-faced card's back face (712.8c); `alt`: 'disturb' (its back face with the
 * front's mana value, 702.146a), 'bestow' (an Aura, not a creature, 702.103b), 'prototype' (its second set of values, 719.3b).
 */
export interface CastAs { half?: 0 | 1 | 'fuse'; back?: boolean; alt?: string }

/** `face`: the part of the card's record with the part's own abilities. `size`: a prototype's power and toughness. */
export interface SpellPart { name: string; typeLine: string; manaValue: number; manaCost?: string | null; colors?: string[]; text?: string; face?: number; size?: { power: number; toughness: number } }

/** 702.103b: the type line of a card cast bestowed: an Aura enchantment spell, not a creature spell. */
export const bestowedLine = (typeLine: string): string => `${typeLine.split(' — ')[0].replace(/\s*\bCreature\b/i, '').trim()} — Aura`;

/** The part of a card a spell is, when that isn't the card as printed (its front, its permanent half); undefined when it is. */
export function spellPart(def: CardDef | undefined, how: CastAs): SpellPart | undefined {
  if (!def) return undefined;
  if (how.back || how.alt === 'disturb') {
    const f = def.faces?.[1];
    if (!f) return undefined;
    // (202.3b: a back face without a mana cost of its own, cast as a spell, has its front's mana value.)
    const own = how.back && (isModalDfc(def) || !!f.manaCost);
    return { name: f.name, typeLine: f.typeLine ?? '', manaCost: how.back ? f.manaCost : def.manaCost, manaValue: own ? halfManaValue(f.manaCost ?? null) : defManaValue(def) ?? 0, colors: f.colors ?? (f.manaCost ? costColors(f.manaCost) : def.colors ?? []), text: f.oracleText ?? '', face: 1 };
  }
  if (how.half === 0 || how.half === 1) {
    const h = halvesOf(def)?.[how.half];
    return h ? { name: h.name, typeLine: h.typeLine, manaCost: h.manaCost, manaValue: halfManaValue(h.manaCost), colors: costColors(h.manaCost), text: h.text, face: layoutOf(def) === 'room' ? 0 : how.half } : undefined;
  }
  if (how.alt !== 'bestow' && how.alt !== 'prototype') return undefined;
  const front = def.faces?.[0];
  const card = { name: front?.name ?? ownName(def), typeLine: front?.typeLine ?? ownTypeLine(def), text: front?.oracleText ?? def.oracleText ?? '', face: 0 };
  if (how.alt === 'bestow') return { ...card, typeLine: bestowedLine(card.typeLine), manaCost: ownManaCost(def), manaValue: defManaValue(def) ?? 0, colors: def.colors ?? [] };
  const m = card.text.match(/^prototype ((?:\{[^}]+\})+)\s*[—-]\s*(\d+)\/(\d+)/im);
  return m ? { ...card, manaCost: m[1], manaValue: halfManaValue(m[1]), colors: costColors(m[1]), size: { power: Number(m[2]), toughness: Number(m[3]) } } : undefined;
}

/** The part of its card a spell on the stack is, from how it was cast (`spellPart`). */
export const castPart = (def: CardDef | undefined, cast: { half?: 0 | 1 | 'fuse'; face?: number; alt?: string } | undefined): SpellPart | undefined =>
  spellPart(def, { half: cast?.half, back: cast?.face === 1, alt: cast?.alt });

/** 708.2a, 708.4: a spell cast face down: a creature spell with no name, colour, text or mana cost, whatever the card is. */
export const FACE_DOWN_PART: SpellPart = { name: '', typeLine: 'Creature', manaCost: null, manaValue: 0, colors: [], text: '', size: { power: 2, toughness: 2 } };

/** What the engine's object matcher reads of a part (rules/engine/objects.ts ObjInfo); its size is for the caller to work out. */
export const partInfo = (part: SpellPart) => ({
  name: part.name, typeLine: part.typeLine, manaValue: part.manaValue, manaCost: part.manaCost ?? '', hasXInCost: /\{X\}/.test(part.manaCost ?? ''),
  ...(part.colors ? { colors: part.colors } : {}), power: part.size?.power, toughness: part.size?.toughness,
});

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
  // (A transforming back has no mana cost of its own; one that has is cast for it, whatever else the text says, 712.3.)
  if (def.faces[1]?.manaCost && !/\bprepared\b/i.test(text)) return true;
  // (A preparation card's inset spell can't be cast from the card either, 723.3.)
  return !/\btransform|\bconvert|\bdisturb\b|\bdaybound\b|\bnightbound\b|\bcraft with\b|\bmeld|\bflip\b|\bprepared\b/i.test(text);
}

/** One of the spells a card can be cast as: a half (709.3), its Adventure (716.3a), a face (712.8b), or the whole card. `part` undefined: the card as printed. */
export interface CastForm { k: 0 | 1; name: string; manaCost?: string | null; manaValue?: number; part?: SpellPart }

const LAND = /\bLand\b/;
const landLine = (t: string | undefined | null): boolean => LAND.test((t ?? '').split(' — ')[0]);

/** Every spell a card can be cast as; none for a card that is only a land (305.9). */
export function castForms(def: CardDef | undefined | null): CastForm[] {
  if (!def) return [];
  const halves = halvesOf(def), layout = layoutOf(def);
  if (halves && layout) {
    return ([0, 1] as const).flatMap((k) => {
      const h = halves[k];
      if (landLine(h.typeLine)) return [];
      // (An adventurer card cast as its permanent is the card itself, with its own mana value.)
      return [{ k, name: h.name, manaCost: h.manaCost, manaValue: layout === 'adventure' && k === 0 ? defManaValue(def) ?? halfManaValue(h.manaCost) : halfManaValue(h.manaCost), part: spellPart(def, { half: k }) }];
    });
  }
  if (isModalDfc(def)) {
    const f = def.faces![0], back = spellPart(def, { back: true });
    return [
      ...(landLine(f.typeLine) ? [] : [{ k: 0 as const, name: f.name, manaCost: f.manaCost ?? def.manaCost, manaValue: f.manaCost ? halfManaValue(f.manaCost) : defManaValue(def) }]),
      ...(!back || landLine(back.typeLine) ? [] : [{ k: 1 as const, name: back.name, manaCost: back.manaCost, manaValue: back.manaValue, part: back }]),
    ];
  }
  if (landLine(def.faces?.[0]?.typeLine ?? def.typeLine)) return [];
  return [{ k: 0, name: def.faces?.[0]?.name ?? def.name, manaCost: def.faces?.[0]?.manaCost ?? def.manaCost, manaValue: defManaValue(def) }];
}

/** How the cast names that form: a half or a back face; nothing for the card as printed. */
export const formInfo = (def: CardDef | undefined | null, k: 0 | 1): { half?: 0 | 1; face?: 1 } => (layoutOf(def) ? { half: k } : k === 1 ? { face: 1 } : {});

/** The faces a card can be played as a land with (305.1, 712.12): an adventurer land's own part, either face of a modal card, else its front. */
export function landForms(def: CardDef | undefined | null): { face: 0 | 1; name: string }[] {
  if (!def) return [];
  const halves = halvesOf(def);
  if (halves) return landLine(halves[0].typeLine) ? [{ face: 0, name: halves[0].name }] : [];
  const fs = def.faces?.length ? def.faces : [{ name: def.name, typeLine: def.typeLine }];
  return fs.slice(0, isModalDfc(def) ? 2 : 1).flatMap((f, k) => (landLine(f.typeLine) ? [{ face: k as 0 | 1, name: f.name }] : []));
}
