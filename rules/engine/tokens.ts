/**
 * Predefined tokens (111.10): Treasure, Food, Clue, Blood, Map, Gold, Powerstone, Junk, Shard,
 * Lander, Mutagen, Vibranium, Heartwood, Incubator.
 * Records name them only ("create a Treasure token"); their abilities come from here, read
 * by the same reader as any card, so a Clue's "{2}, Sacrifice this artifact: Draw a card."
 * works like any activated ability.
 *
 * Also the other tokens keyword actions make: the Army (amass, 701.47).
 */
import type { CardDef } from '../../game/types';
import { readCard } from '../behaviour/read';
import { keywordMatcher } from '../oracle/analyze';
import type { CardBehaviour } from '../behaviour/types';
import type { BehaviourOf } from './run';
import { keywordAbilities } from './keywordAbilities';

const PREDEFINED: Record<string, { type: string; text: string; colors?: string[]; keywords?: string[]; /** A double-faced token's back: a creature with this name, type line and size. */ back?: { name: string; type: string; power: string; toughness: string } }> = {
  Treasure: { type: 'Artifact', text: '{T}, Sacrifice this artifact: Add one mana of any color.' },
  Food: { type: 'Artifact', text: '{2}, {T}, Sacrifice this artifact: You gain 3 life.' },
  Clue: { type: 'Artifact', text: '{2}, Sacrifice this artifact: Draw a card.' },
  Blood: { type: 'Artifact', text: '{1}, {T}, Discard a card, Sacrifice this artifact: Draw a card.' },
  Map: { type: 'Artifact', text: '{1}, {T}, Sacrifice this artifact: Target creature you control explores. Activate only as a sorcery.' },
  Gold: { type: 'Artifact', text: 'Sacrifice this artifact: Add one mana of any color.' },
  Powerstone: { type: 'Artifact', text: "{T}: Add {C}. This mana can't be spent to cast a nonartifact spell." },
  Junk: { type: 'Artifact', text: '{T}, Sacrifice this artifact: Exile the top card of your library. You may play that card this turn. Activate only as a sorcery.' },
  Shard: { type: 'Enchantment', text: '{2}, Sacrifice this enchantment: Scry 1, then draw a card.' },
  // 111.10u–x.
  Lander: { type: 'Artifact', text: '{2}, {T}, Sacrifice this artifact: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.' },
  Mutagen: { type: 'Artifact', text: '{1}, {T}, Sacrifice this artifact: Put a +1/+1 counter on target creature. Activate only as a sorcery.' },
  Vibranium: { type: 'Artifact', text: "Indestructible\n{T}: Add {C}. This mana can't be spent to cast a nonartifact spell.", keywords: ['Indestructible'] },
  Heartwood: { type: 'Artifact', text: '{T}: Add {R} or {G}.', colors: ['R', 'G'] },
  // 111.10i: a double-faced token; incubate (701.53a) puts the +1/+1 counters on it.
  Incubator: { type: 'Artifact', text: '{2}: Transform this artifact.', back: { name: 'Phyrexian Token', type: 'Token Artifact Creature — Phyrexian', power: '0', toughness: '0' } },
};

export const PREDEFINED_TOKENS = Object.keys(PREDEFINED);

const defId = (name: string) => `token:${name.toLowerCase()}`;

/** The card definition of a predefined token, or null when `name` isn't one. */
export function predefinedTokenDef(name: string): CardDef | null {
  const key = PREDEFINED_TOKENS.find((n) => n.toLowerCase() === name.toLowerCase());
  if (!key) return null;
  const p = PREDEFINED[key];
  return {
    id: defId(key), name: key, typeLine: `Token ${p.type} — ${key}`, oracleText: p.text,
    imageNormal: null, imageSmall: null,
    faces: p.back ? [
      { name: key, typeLine: `Token ${p.type} — ${key}`, oracleText: p.text, imageNormal: null, imageSmall: null, colors: [] },
      { name: p.back.name, typeLine: p.back.type, oracleText: '', imageNormal: null, imageSmall: null, power: p.back.power, toughness: p.back.toughness, colors: [] },
    ] : null,
    power: null, toughness: null, colors: p.colors ?? [], manaValue: 0,
  };
}

/** A 0/0 black <Type> Army creature token (amass, 701.47a). */
export function armyTokenDef(type: string): CardDef {
  return {
    id: `token:army:${type.toLowerCase()}`, name: `${type} Army`, typeLine: `Token Creature — ${type} Army`, oracleText: null,
    imageNormal: null, imageSmall: null, faces: null, power: '0', toughness: '0', colors: ['B'], manaValue: 0,
  };
}

/** Card types and supertypes as records write them in a token's `types` (lower case); everything else there is a subtype. */
const TOKEN_CARD_TYPES = new Set(['legendary', 'basic', 'snow', 'world', 'artifact', 'battle', 'creature', 'enchantment', 'land', 'planeswalker', 'kindred', 'tribal', 'instant', 'sorcery']);

/**
 * The type line of a token a record describes (111.4, 205.1): "Token", its supertypes and card types,
 * then its subtypes after the dash. A token's name is not a subtype ("a Wizard Soldier creature token
 * named Cadet" is a Wizard and a Soldier, not a Cadet; "an artifact token named Meteorite" has no
 * subtype). Only a creature token whose record lists no subtype at all takes its creature types from
 * its name (111.4: with no name given, the name is the subtypes).
 */
export function tokenTypeLine(token: { name: string; types: string[] }): string {
  const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
  const front = token.types.filter((t) => TOKEN_CARD_TYPES.has(t.toLowerCase())).map((t) => cap(t.toLowerCase()));
  let subs = token.types.filter((t) => t && !TOKEN_CARD_TYPES.has(t.toLowerCase())).map(cap);
  if (!subs.length && front.includes('Creature') && token.name.trim()) subs = [token.name.trim()];
  return `Token ${front.join(' ')}`.trim() + (subs.length ? ` — ${subs.join(' ')}` : '');
}

const cache = new Map<string, CardBehaviour>();

/** The behaviour of a token this module defines; null for anything else. */
export function tokenBehaviour(id: string): CardBehaviour | null {
  if (!id.startsWith('token:')) return null;
  const hit = cache.get(id);
  if (hit) return hit;
  // A custom token created with keywords or abilities (111.4, "a 1/1 Thopter with flying"): they're in its id.
  const kw = id.startsWith('token:custom:') ? id.match(/:kw=([^:]+)/) : null;
  const ab = id.startsWith('token:custom:') ? id.match(/:ab=([^:]+)$/) : null;
  if (kw || ab) {
    const name = id.split(':')[2] ?? 'token';
    let extra: unknown[] = [];
    try { extra = ab ? (JSON.parse(decodeURIComponent(ab[1])) as unknown[]) : []; } catch { extra = []; }
    const kws = kw ? kw[1].split('|').map((k) => ({ kind: 'keyword' as const, name: k })) : [];
    // A keyword that stands for an ability ("crew 1" on a Vehicle token, 702.122a): spelled out, as on a card.
    const spelled = kws.flatMap((k) => {
      const m = k.name.match(/^([a-z]+) (\d+)$/i);
      return m ? keywordAbilities({ kind: 'keyword', name: m[1], param: m[2] }, { name, typeLine: '', manaCost: null, manaValue: null }) : [];
    });
    const abilities = [...kws, ...extra, ...spelled];
    const b = { oracleId: id, name, faces: [{ name, abilities }], source: 'reader', version: 1, schema: 1 } as unknown as CardBehaviour;
    cache.set(id, b);
    return b;
  }
  const key = PREDEFINED_TOKENS.find((n) => defId(n) === id);
  if (!key) return null;
  const def = predefinedTokenDef(key)!;
  const front = readCard({ oracle_id: id, name: key, oracle_text: def.oracleText ?? '', type_line: def.typeLine ?? '' }, { keywords: keywordMatcher(PREDEFINED[key].keywords ?? []) });
  const back = PREDEFINED[key].back;
  const b = back ? { ...front, faces: [...front.faces, { name: back.name, abilities: [] }] } as CardBehaviour : front;
  cache.set(id, b);
  return b;
}

/** `behaviourOf` that also knows the predefined tokens. */
export function withTokens(behaviourOf: BehaviourOf): BehaviourOf {
  return (id) => behaviourOf(id) ?? tokenBehaviour(id);
}
