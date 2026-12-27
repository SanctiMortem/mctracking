/**
 * The cards at one table and what each one does: the council's record when there is one
 * (fetched once when the table opens), otherwise the reader on the card's own text. Built on
 * the phone (solo) or the table server; plain TypeScript, no network.
 */
import type { CardDef } from '@/game/types';
import { readCard, readObject } from '../behaviour/read';
import type { CardBehaviour, ObjectSpec } from '../behaviour/types';
import KEYWORDS from '../data/keywords.json';
import { compileMatch, type MatchIndex } from '../match/compile';
import { withBattleRules } from './battles';
import { expandFace } from './keywordAbilities';
import { defManaValue, layoutOf } from './halves';
import { keywordMatcher } from '../oracle/analyze';
import type { BehaviourOf } from './run';
import { tokenBehaviour } from './tokens';

export type CouncilRecords = Record<string, { name: string; faces: CardBehaviour['faces'] }>;

const kw = KEYWORDS as { keywords: { name: string; kind: string; rule: string | null }[] };
const READER = {
  keywords: keywordMatcher(kw.keywords.filter((k) => k.kind === 'ability').map((k) => k.name)),
  keywordRules: new Map(kw.keywords.filter((k) => k.rule).map((k) => [k.name.toLowerCase(), k.rule!])),
};

const BASIC_MANA: Record<string, string> = { Plains: '{W}', Island: '{U}', Swamp: '{B}', Mountain: '{R}', Forest: '{G}' };

/**
 * 305.6: a land with basic land types has "{T}: Add …" for each of them, printed only as reminder
 * text (which records and the reader skip). Added when the face has no mana ability yet.
 */
function withIntrinsicMana(b: CardBehaviour, def: CardDef): CardBehaviour {
  const faces = b.faces.map((f, i) => {
    const tl = def.faces?.[i]?.typeLine ?? (i === 0 ? def.typeLine : null) ?? '';
    const [front, sub = ''] = tl.split(' — ');
    if (!/\bLand\b/.test(front)) return f;
    const produces = sub.split(/\s+/).flatMap((t) => (BASIC_MANA[t] ? [BASIC_MANA[t]] : []));
    if (!produces.length || f.abilities.some((a) => a.kind === 'activated' && a.isManaAbility)) return f;
    const ability = { kind: 'activated' as const, costs: [{ kind: 'tap' as const }], isManaAbility: true,
      effects: [{ kind: 'add_mana' as const, produces, ...(produces.length > 1 ? { choice: 'one_of' as const } : {}) }] };
    return { ...f, abilities: [ability, ...f.abilities] };
  });
  return { ...b, faces } as CardBehaviour;
}

/**
 * Keyword abilities that are activated abilities (702.6a Equip): spelled out in place, at the same
 * index, so the menu can activate them and the stack resolves them. "Equip {2}": {2}, sorcery speed,
 * attach this to target creature you control; "Equip legendary creature {1}" narrows the target.
 */
export function withKeywordAbilities(b: CardBehaviour, def?: CardDef): CardBehaviour {
  let changed = false;
  const faces = b.faces.map((f) => ({
    ...f,
    abilities: f.abilities.map((a) => {
      if (a.kind === 'keyword' && a.name.toLowerCase() === 'ninjutsu' && /^(\{[^}]+\})+$/.test(a.param ?? '')) {
        // 702.49a: "{cost}, Return an unblocked attacker you control to hand: Put this card onto the
        // battlefield from your hand tapped and attacking." Activated from the hand.
        changed = true;
        return { kind: 'activated' as const, costs: [{ kind: 'mana' as const, mana: a.param! }], effects: [], isManaAbility: false, zone: 'hand' as const, keyword: 'ninjutsu' };
      }
      if (a.kind !== 'keyword' || a.name.toLowerCase() !== 'equip') return a;
      const m = (a.param ?? '').match(/^(?:(legendary )?(creature|planeswalker) )?((?:\{[^}]+\})+)$/i);
      // 702.6c: "Equip [quality] {cost}": worthy (700.16: legendary, not a Villain, red and/or white), legendary, or a creature type.
      const q = m ? null : (a.param ?? '').match(/^(worthy|legendary|[A-Z][a-z]+)(?: creature)? ((?:\{[^}]+\})+)$/);
      if (q) {
        changed = true;
        const w = q[1].toLowerCase();
        const to = { quantifier: 'target' as const, types: ['creature'], controller: 'you' as const,
          ...(w === 'worthy' ? { supertypes: ['legendary' as const], notSubtypes: ['Villain'], colors: ['red', 'white'] } : w === 'legendary' ? { supertypes: ['legendary' as const] } : { subtypes: [q[1]] }) };
        return { kind: 'activated' as const, costs: [{ kind: 'mana' as const, mana: q[2] }], effects: [{ kind: 'attach' as const, what: { quantifier: 'this' as const }, to }], isManaAbility: false, timing: 'sorcery' as const, keyword: 'equip' };
      }
      if (!m) {
        // 702.6a: "Equip—{2}, Pay 2 life": the cost is whatever the keyword's `cost` lists. 702.6c: "Equip [quality] {1}":
        // only a creature you control with that quality; a quality the engine can't judge stays in words (`other`),
        // so the players are told to check the creature.
        const q2 = (a.param ?? '').match(/^(?:([A-Za-z][A-Za-z' -]*?) )?((?:\{[^}]+\})+)?$/);
        const costs = a.cost?.length ? a.cost : q2?.[2] ? [{ kind: 'mana' as const, mana: q2[2] }] : null;
        if (!q2 || !costs) return a;
        const quality = (q2[1] ?? '').replace(/ ?creature$/i, '').trim();
        // "Worthy": a legendary creature that is red and/or white and isn't a Villain (the card's own definition).
        const read = !quality ? null : quality.toLowerCase() === 'worthy' ? { supertypes: ['legendary'], colors: ['red', 'white'], notSubtypes: ['Villain'] } : readObject(`target ${quality} creature you control`);
        const known = read && !('other' in read && read.other) ? { ...read, quantifier: undefined, zone: undefined, controller: undefined, types: undefined } : quality ? { other: quality } : {};
        changed = true;
        return { kind: 'activated' as const, costs, effects: [{ kind: 'attach' as const, what: { quantifier: 'this' as const }, to: { ...known, quantifier: 'target' as const, types: ['creature'], controller: 'you' as const } as ObjectSpec }], isManaAbility: false, timing: 'sorcery' as const, keyword: 'equip' };
      }
      changed = true;
      const to = { quantifier: 'target' as const, types: [m[2]?.toLowerCase() ?? 'creature'], controller: 'you' as const, ...(m[1] ? { supertypes: ['legendary' as const] } : {}) };
      return { kind: 'activated' as const, costs: [{ kind: 'mana' as const, mana: m[3] }], effects: [{ kind: 'attach' as const, what: { quantifier: 'this' as const }, to }], isManaAbility: false, timing: 'sorcery' as const, keyword: 'equip' };
    }),
  }));
  // 702.85a/c: cascade is a triggered ability ("When you cast this spell, …"), one per instance (Call
  // Forth the Tempest has two). The keyword stays (for "spells with cascade"); the trigger is added after it.
  const withCascade = faces.map((f) => {
    const n = f.abilities.filter((a) => a.kind === 'keyword' && a.name.toLowerCase() === 'cascade').length;
    // 702.75a: "Hideaway N" is "When this permanent enters, look at the top N cards of your library, exile
    // one of them face down and put the rest on the bottom of your library in a random order."
    const hide = f.abilities.find((a) => a.kind === 'keyword' && a.name.toLowerCase() === 'hideaway');
    if (!n && !hide) return f;
    changed = true;
    const trigger = { kind: 'triggered' as const, event: { on: 'cast' as const, what: { quantifier: 'this' as const }, who: 'you' as const }, zone: 'stack' as const, effects: [{ kind: 'keyword_action' as const, name: 'cascade', rule: '702.85' }] };
    // (Each instance triggers by itself: a permanent with two hides two cards.)
    const hideaway = f.abilities.flatMap((h) => (h.kind === 'keyword' && h.name.toLowerCase() === 'hideaway'
      ? [{ kind: 'triggered' as const, event: { on: 'enters' as const, what: { quantifier: 'this' as const } }, effects: [{ kind: 'keyword_action' as const, name: 'hideaway', param: h.param && /^\d+$/.test(h.param) ? h.param : '4', rule: '702.75' }] }]
      : []));
    return { ...f, abilities: [...f.abilities, ...Array.from({ length: n }, () => trigger), ...hideaway] };
  });
  // Every other keyword that stands for abilities (cycling, exalted, undying, crew…): appended after the rest.
  const expanded = withCascade.map((f, i) => {
    const front = i === 0 || !def?.faces?.[i];
    const face = { name: f.name, typeLine: def?.faces?.[i]?.typeLine ?? def?.typeLine ?? '', manaCost: front ? def?.manaCost ?? null : null, manaValue: front ? defManaValue(def) ?? null : null };
    const abilities = expandFace(f.abilities, face);
    if (abilities !== f.abilities) changed = true;
    return abilities === f.abilities ? f : { ...f, abilities };
  });
  return changed ? ({ ...b, faces: expanded } as CardBehaviour) : b;
}

/**
 * What an Aura can enchant (702.5a "Enchant creature", "Enchant land you control"), as a target
 * description; null when it isn't an Aura with an object to enchant ("Enchant player" is by hand).
 */
export function enchantSpec(b: CardBehaviour | null, face = 0): ObjectSpec | null {
  const k = b?.faces[face]?.abilities.find((a) => a.kind === 'keyword' && a.name.toLowerCase() === 'enchant');
  if (!k || k.kind !== 'keyword' || !k.param || /\bplayer|opponent\b/i.test(k.param)) return null;
  return readObject(`target ${k.param}`);
}

/** A card's behaviour: its council record, else the reader's draft of its text. */
export function behaviourFor(def: CardDef, records: CouncilRecords): CardBehaviour | null {
  const b = behaviourBase(def, records);
  return b ? withKeywordAbilities(withBattleRules(withIntrinsicMana(asRoom(b, def), def), def), def) : null;
}

/**
 * A Room (709.5) is one permanent with two doors: both doors' abilities sit on its one face, each
 * marked with its door, and work only while that door is unlocked (`CardInstance.chosen.door0` /
 * `door1`). "When you unlock this door" is the door the line is printed on.
 */
export function asRoom(b: CardBehaviour, def: CardDef): CardBehaviour {
  if (layoutOf(def) !== 'room' || b.faces.length !== 2) return b;
  const abilities = b.faces.flatMap((f, door) => f.abilities.map((a) => {
    if (a.kind !== 'triggered' && a.kind !== 'activated' && a.kind !== 'static' && a.kind !== 'replacement') return a;
    return a.kind === 'triggered' && a.event.on === 'unlocked' && !a.event.fully ? { ...a, door, event: { ...a.event, door } } : { ...a, door };
  }));
  return { ...b, faces: [{ ...b.faces[0], name: def.name, abilities }] } as CardBehaviour;
}

/**
 * A split card's halves (709.1: "Wear // Tear"): name, mana cost, type line and text of each, when
 * the card is one ("Instant // Sorcery", not an adventure or a double-faced card). Null otherwise.
 */
export function splitHalves(def: CardDef | undefined): { name: string; manaCost: string | null; typeLine: string; text: string }[] | null {
  if (!def || !def.name.includes(' // ')) return null;
  const types = (def.typeLine ?? '').split(' // ');
  if (types.length !== 2 || !types.every((t) => /^(Instant|Sorcery)\b/.test(t.trim()))) return null;
  const names = def.name.split(' // ');
  const costs = (def.manaCost ?? '').split(' // ');
  const texts = (def.oracleText ?? '').split(/\n\/\/\n/);
  return names.map((name, i) => ({ name, manaCost: costs.length === 2 ? costs[i].trim() || null : null, typeLine: types[i].trim(), text: texts[i] ?? '' }));
}

/** Records by card name, for cards whose oracle id the deck didn't carry (older card rows). */
const byNameCache = new WeakMap<CouncilRecords, Map<string, [string, CouncilRecords[string]]>>();
/**
 * Card name (lower case) → oracle id of its record. Two records can share a name (a real card and an art or
 * theme card printed with it, "Savage Lands"): the one with rules (abilities) wins, so a deck card matched by
 * name gets the playable card.
 */
export function recordNames(records: CouncilRecords): Map<string, string> {
  const out = new Map<string, string>();
  const empty = (id: string) => !(records[id]?.faces ?? []).some((f) => f.abilities?.length);
  for (const [id, r] of Object.entries(records)) {
    const k = r.name.toLowerCase();
    const prev = out.get(k);
    if (!prev || (empty(prev) && !empty(id))) out.set(k, id);
  }
  return out;
}

function recordFor(def: CardDef, records: CouncilRecords): [string, CouncilRecords[string]] | null {
  if (def.oracleId && records[def.oracleId]) return [def.oracleId, records[def.oracleId]];
  let names = byNameCache.get(records);
  if (!names) { names = new Map([...recordNames(records)].map(([k, id]) => [k, [id, records[id]] as [string, CouncilRecords[string]]])); byNameCache.set(records, names); }
  return names.get(def.name.toLowerCase()) ?? null;
}

/** A card's reading before its keywords are spelled out (the census keeps the reader's). */
export const baseOf = (def: CardDef, records: CouncilRecords): CardBehaviour | null => behaviourBase(def, records);
function behaviourBase(def: CardDef, records: CouncilRecords): CardBehaviour | null {
  const found = recordFor(def, records);
  if (found) return { oracleId: found[0], name: found[1].name, faces: found[1].faces, source: 'council', version: 1, schema: 1 } as CardBehaviour;
  // 709.3: each half of a split card is read on its own (its own spell, targets and cost).
  const halves = splitHalves(def);
  if (halves) {
    const read = halves.map((h) => readCard({ oracle_id: def.oracleId ?? def.id, name: h.name, oracle_text: h.text, type_line: h.typeLine }, READER));
    return { ...read[0], name: def.name, faces: read.map((r, i) => ({ ...r.faces[0], name: halves[i].name })) } as CardBehaviour;
  }
  if (!def.oracleText && !def.faces?.some((f) => f.oracleText)) return null;
  const faces = def.faces?.length && def.faces.some((f) => f.oracleText)
    ? def.faces.map((f) => ({ name: f.name, oracle_text: f.oracleText ?? '', type_line: f.typeLine ?? def.typeLine ?? '' }))
    : undefined;
  return readCard({ oracle_id: def.oracleId ?? def.id, name: def.name, oracle_text: def.oracleText ?? '', type_line: def.typeLine ?? '', ...(faces ? { card_faces: faces } : {}) }, READER);
}

export interface TableCatalog {
  behaviourOf: BehaviourOf;
  /** The per-match index (listeners, statics, what still needs a person). */
  index: MatchIndex;
  /** Cards whose every ability the engine understands, of all distinct cards. */
  understood: number;
  distinct: number;
}

/** Everything the engine needs to know about the cards in these decks. */
export function buildCatalog(decks: { seat: number; defs: CardDef[] }[], records: CouncilRecords): TableCatalog {
  const byId = new Map<string, CardBehaviour | null>();
  for (const d of decks) for (const def of d.defs) if (!byId.has(def.id)) byId.set(def.id, behaviourFor(def, records));
  const index = compileMatch(decks.flatMap((d) => d.defs.flatMap((def) => {
    const b = byId.get(def.id);
    return b ? [{ behaviour: b, typeLine: def.typeLine ?? '', seat: d.seat }] : [];
  })));
  const unsure = new Set(index.toConfirm.map((a) => a.oracleId));
  const known = [...byId.values()].filter((b): b is CardBehaviour => !!b);
  return {
    behaviourOf: (id) => (byId.has(id) ? byId.get(id)! : tokenBehaviour(id)),
    index,
    understood: known.filter((b) => !unsure.has(b.oracleId)).length + [...byId.values()].filter((b) => b === null).length,
    distinct: byId.size,
  };
}

/** Oracle ids of the cards in these defs, for fetching their records. */
export function oracleIdsOf(defs: CardDef[]): string[] {
  return [...new Set(defs.flatMap((d) => (d.oracleId ? [d.oracleId] : [])))];
}

/** Names of the cards without an oracle id (older card rows): their records are looked up by name. */
export function namesWithoutOracleId(defs: CardDef[]): string[] {
  return [...new Set(defs.flatMap((d) => (!d.oracleId && !d.id.startsWith('token:') ? [d.name] : [])))];
}
