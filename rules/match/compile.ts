/**
 * Match compiler: the per-match "temporary table" (docs/RULES_ENGINE_PLAN.md §5).
 *
 * At table start, the decks' cards (≈ 400 for 4 players) are pulled from the
 * rules database and compiled into an index that the game consults during
 * play, so nothing during the match touches the full card database:
 *
 *   listeners     event → the abilities that trigger on it ("a creature dies" → Blood Artist)
 *   producers     event → the cards whose abilities can cause it (sacrifice costs, destroy, tokens…)
 *   interactions  card pairs where one can set off or change the other, with why — derived from
 *                 the per-card behaviours, never stored per pair
 *   statics       continuous effects in the match, by rule 613 layer
 *   keywords      every keyword present, with its rule number
 *   toConfirm     abilities nobody has described yet (the council / player confirmation queue)
 *   rulings       Wizards' rulings for each card in the match
 *
 * Pure: takes already-loaded records, returns plain data. Loading from SQLite
 * (local) or Neon / the table server (later) is the caller's job.
 */
import { looseEnds, type Ability, type CardBehaviour, type Effect, type ObjectSpec, type StaticEffect, type TriggerEvent } from '../behaviour/types';

export interface MatchCard {
  behaviour: CardBehaviour;
  typeLine: string;
  /** Seat that brought it. One card can be in several decks; each copy is listed. */
  seat: number;
  rulings?: string[];
  tags?: string[];
}

export type GameEventKind = Exclude<TriggerEvent['on'], 'unparsed' | 'any_of'>;

export interface AbilityRef {
  oracleId: string;
  name: string;
  seat: number;
  face: number;
  index: number;
}

export interface Interaction {
  /** The card whose ability fires or changes. */
  listener: AbilityRef;
  /** The card whose ability causes it. */
  source: AbilityRef;
  via: GameEventKind | 'static';
  why: string;
}

export interface MatchIndex {
  cards: number;
  uniqueCards: number;
  listeners: Partial<Record<GameEventKind, AbilityRef[]>>;
  producers: Partial<Record<GameEventKind, AbilityRef[]>>;
  interactions: Interaction[];
  statics: Record<string, AbilityRef[]>;
  keywords: Record<string, { rule: string | null; cards: string[] }>;
  toConfirm: (AbilityRef & { text: string })[];
  rulings: Record<string, string[]>;
  /** Share of unique cards with every ability understood. */
  complete: number;
}

// ─── What each effect or cost can cause ───────────────────────────────────────

function typesOf(spec: ObjectSpec): string[] {
  return [...(spec.types ?? []), ...(spec.anyTypes ?? [])];
}

/**
 * A game event an ability can cause, with the card types of the objects
 * involved (null = any or unknown), so "create a Treasure" doesn't set off
 * "whenever a creature enters".
 */
export interface Caused {
  kind: GameEventKind;
  types: string[] | null;
}

/** The types of the objects a spec covers; "this" means the producing card itself. */
const objTypes = (spec: ObjectSpec, self: string[] | null = null): string[] | null =>
  spec.quantifier === 'this' ? self : typesOf(spec).length ? typesOf(spec) : null;

/** Game events an effect can cause. Conservative: only the obvious ones. */
export function eventsCausedBy(e: Effect, self: string[] | null = null): Caused[] {
  switch (e.kind) {
    case 'destroy':
    case 'sacrifice': {
      const t = objTypes(e.what, self);
      const out: Caused[] = !t || t.includes('creature') ? [{ kind: 'dies', types: t }, { kind: 'leaves', types: t }] : [{ kind: 'leaves', types: t }];
      return e.kind === 'sacrifice' ? [...out, { kind: 'sacrifices', types: t }] : out;
    }
    case 'move':
      if (e.to === 'battlefield') {
        const t = objTypes(e.what, self);
        return t?.includes('land') ? [{ kind: 'enters', types: t }, { kind: 'landfall', types: t }] : [{ kind: 'enters', types: t }];
      }
      return e.what.zone && e.what.zone !== 'battlefield' ? [] : [{ kind: 'leaves', types: objTypes(e.what, self) }];
    case 'lose_life':
      return [{ kind: 'loses_life', types: null }];
    case 'discard':
      return [{ kind: 'discards', types: null }];
    case 'mill':
      return [{ kind: 'mills', types: null }];
    case 'add_counters':
      // Counters on a player (poison, experience) have no card types.
      return [{ kind: 'counter_placed', types: typeof e.what === 'string' ? null : objTypes(e.what, self) }];
    case 'tap':
      return [{ kind: 'becomes_tapped', types: objTypes(e.what, self) }];
    // Effects that wrap other effects cause whatever those can cause.
    case 'unless_pays':
    case 'for_each':
    case 'delayed':
      return e.effects.flatMap((x) => eventsCausedBy(x, self));
    case 'may':
      return [...e.effects, ...(e.ifDo ?? []), ...(e.ifNot ?? [])].flatMap((x) => eventsCausedBy(x, self));
    case 'if':
      return [...e.then, ...(e.else ?? [])].flatMap((x) => eventsCausedBy(x, self));
    case 'damage':
      // Damage to a player ("each opponent", "you") kills nothing.
      if (typeof e.to === 'string' && e.to !== 'any_target') return [];
      return [{ kind: 'dies', types: typeof e.to === 'string' ? ['creature', 'planeswalker'] : objTypes(e.to, self) ?? ['creature', 'planeswalker'] }];
    case 'exile':
    case 'bounce':
      return [{ kind: 'leaves', types: objTypes(e.what, self) }];
    case 'create_token': {
      const types = e.token.copyOf ? objTypes(e.token.copyOf, self) : e.token.types.map((t) => t.toLowerCase());
      return [{ kind: 'enters', types }, { kind: 'token_created', types }];
    }
    case 'return_from_graveyard':
      return e.to === 'battlefield' ? [{ kind: 'enters', types: objTypes(e.what, self) }] : [];
    case 'search_library':
      if (e.to !== 'battlefield') return [];
      return typesOf(e.what).includes('land')
        ? [{ kind: 'enters', types: ['land'] }, { kind: 'landfall', types: ['land'] }]
        : [{ kind: 'enters', types: objTypes(e.what, self) }];
    case 'draw':
      return [{ kind: 'draws', types: null }];
    case 'gain_life':
      return [{ kind: 'gains_life', types: null }];
    case 'choose_modes':
      return e.modes.flat().flatMap((m) => eventsCausedBy(m, self));
    default:
      return [];
  }
}

function costCauses(what: ObjectSpec, self: string[] | null): Caused[] {
  const t = objTypes(what, self);
  const out: Caused[] = !t || t.includes('creature') ? [{ kind: 'dies', types: t }, { kind: 'leaves', types: t }] : [{ kind: 'leaves', types: t }];
  return [...out, { kind: 'sacrifices', types: t }];
}

export function eventsCausedByAbility(a: Ability, self: string[] | null): Caused[] {
  const effects: Effect[] =
    a.kind === 'triggered' || a.kind === 'activated' || a.kind === 'spell' ? a.effects : [];
  const costs = a.kind === 'activated' ? a.costs : a.kind === 'spell' ? a.additionalCosts ?? [] : [];
  const fromCosts = costs.flatMap((c) => (c.kind === 'sacrifice' ? costCauses(c.what, self) : []));
  const all = [...effects.flatMap((e) => eventsCausedBy(e, self)), ...fromCosts];
  const seen = new Set<string>();
  return all.filter((c) => {
    const k = `${c.kind}:${c.types?.join('/') ?? '*'}`;
    return seen.has(k) ? false : (seen.add(k), true);
  });
}

/**
 * Can something a producer causes set off this listener? The listener's card
 * types must overlap the producer's (unknown on either side = maybe).
 * Self-triggers ("when this enters / dies") only fire for that card itself:
 * "enters" can't be caused by another card's token or search, and "dies"
 * needs the producer to be able to hit a card of this card's type.
 */
export function canSetOff(listener: TriggerEvent, listenerTypeLine: string, caused: Caused): boolean {
  if (listener.on === 'any_of') return listener.events.some((e) => canSetOff(e, listenerTypeLine, caused));
  if (caused.kind !== listener.on || !('what' in listener) || !listener.what || typeof listener.what !== 'object') return caused.kind === listener.on;
  const spec = listener.what;
  if (spec.quantifier === 'this') {
    if (listener.on === 'enters' || listener.on === 'attacks' || listener.on === 'deals_combat_damage_to_player') return false;
    return !caused.types || caused.types.some((t) => typeMatches({ quantifier: 'this', types: [t] }, listenerTypeLine));
  }
  const wanted = typesOf(spec);
  if (!wanted.length || !caused.types) return true;
  return spec.types
    ? spec.types.every((t) => caused.types!.includes(t))
    : wanted.some((t) => caused.types!.includes(t));
}

/** The events a triggered ability waits for ("enters or attacks" is two). */
function listensTo(a: Ability): TriggerEvent[] {
  if (a.kind !== 'triggered') return [];
  const flat = (e: TriggerEvent): TriggerEvent[] => (e.on === 'any_of' ? e.events.flatMap(flat) : e.on === 'unparsed' ? [] : [e]);
  return flat(a.event);
}

/** Does a card with this type line fit the spec's types (ignoring controller, which needs a game)? */
export function typeMatches(spec: ObjectSpec, typeLine: string): boolean {
  const front = typeLine.split(' — ')[0].toLowerCase();
  const has = (t: string) => new RegExp(`\\b${t}\\b`).test(front);
  if (spec.types && !spec.types.every(has)) return false;
  if (spec.anyTypes && !spec.anyTypes.some(has)) return false;
  if (spec.notTypes && spec.notTypes.some(has)) return false;
  return true;
}

function describeTrigger(e: TriggerEvent): string {
  if (e.on === 'step') return `${e.whose} ${e.step}`;
  if ('what' in e && e.what && typeof e.what === 'object') return `${e.on} (${typesOf(e.what).join('/') || 'any'})`;
  return e.on;
}

// ─── Compile ──────────────────────────────────────────────────────────────────

export function compileMatch(cards: MatchCard[]): MatchIndex {
  const listeners: MatchIndex['listeners'] = {};
  const producers: MatchIndex['producers'] = {};
  const statics: MatchIndex['statics'] = {};
  const keywords: MatchIndex['keywords'] = {};
  const toConfirm: MatchIndex['toConfirm'] = [];
  const rulings: MatchIndex['rulings'] = {};
  const seen = new Set<string>();
  let complete = 0;

  const listenerEntries: { ref: AbilityRef; event: TriggerEvent }[] = [];
  const producerEntries: { ref: AbilityRef; caused: Caused[] }[] = [];
  const staticEntries: { ref: AbilityRef; effect: StaticEffect }[] = [];

  for (const card of cards) {
    const b = card.behaviour;
    const first = !seen.has(`${card.seat}:${b.oracleId}`);
    seen.add(`${card.seat}:${b.oracleId}`);
    if (!first) continue; // several copies of a basic land add nothing new
    if (card.rulings?.length) rulings[b.oracleId] = card.rulings;
    let unknown = false;

    b.faces.forEach((face, fi) =>
      face.abilities.forEach((a, ai) => {
        const ref: AbilityRef = { oracleId: b.oracleId, name: b.name, seat: card.seat, face: fi, index: ai };
        const loose = looseEnds(a);
        if (loose.length) {
          unknown = true;
          toConfirm.push({ ...ref, text: loose[0] });
        }
        if (a.kind === 'keyword') {
          const k = (keywords[a.name] ??= { rule: a.rule ?? null, cards: [] });
          if (!k.cards.includes(b.name)) k.cards.push(b.name);
        }
        for (const ev of listensTo(a)) {
          (listeners[ev.on as GameEventKind] ??= []).push(ref);
          listenerEntries.push({ ref, event: ev });
        }
        const caused = eventsCausedByAbility(a, typeTokens(card.typeLine));
        // Casting a spell is itself an event others can listen to.
        if (a.kind === 'spell') caused.push({ kind: 'cast', types: typeTokens(card.typeLine) });
        for (const k of new Set(caused.map((c) => c.kind))) (producers[k] ??= []).push(ref);
        if (caused.length) producerEntries.push({ ref, caused });
        if (a.kind === 'static' && a.effect.kind !== 'unparsed') {
          const layer = 'layer' in a.effect ? a.effect.layer : 'rules';
          (statics[layer] ??= []).push(ref);
          staticEntries.push({ ref, effect: a.effect });
        }
      }),
    );
    if (!unknown) complete++;
  }

  // Interactions, derived: a producer whose event a listener waits for.
  const interactions: Interaction[] = [];
  const typeLineOf = new Map(cards.map((c) => [c.behaviour.oracleId, c.typeLine]));
  const pairSeen = new Set<string>();
  for (const l of listenerEntries) {
    for (const p of producerEntries) {
      const listenerType = typeLineOf.get(l.ref.oracleId) ?? '';
      if (!p.caused.some((c) => canSetOff(l.event, listenerType, c))) continue;
      if (p.ref.oracleId === l.ref.oracleId && p.ref.seat === l.ref.seat) continue;
      const key = `${l.ref.seat}:${l.ref.oracleId}:${l.ref.index}>${p.ref.seat}:${p.ref.oracleId}`;
      if (pairSeen.has(key)) continue;
      pairSeen.add(key);
      interactions.push({ listener: l.ref, source: p.ref, via: l.event.on as GameEventKind, why: `${p.ref.name} can cause ${describeTrigger(l.event)}, which triggers ${l.ref.name}` });
    }
  }
  // Statics that change other cards in the match (anthems, keyword grants).
  for (const s of staticEntries) {
    if (s.effect.kind !== 'pump_all' && s.effect.kind !== 'grant_all') continue;
    const spec = s.effect.what;
    for (const c of cards) {
      if (c.behaviour.oracleId === s.ref.oracleId) continue;
      if (spec.controller === 'you' && c.seat !== s.ref.seat) continue;
      if (spec.controller === 'opponent' && c.seat === s.ref.seat) continue;
      if (!typeMatches(spec, typeLineOf.get(c.behaviour.oracleId) ?? '')) continue;
      const key = `S${s.ref.seat}:${s.ref.oracleId}>${c.seat}:${c.behaviour.oracleId}`;
      if (pairSeen.has(key)) continue;
      pairSeen.add(key);
      interactions.push({
        listener: { oracleId: c.behaviour.oracleId, name: c.behaviour.name, seat: c.seat, face: 0, index: -1 },
        source: s.ref,
        via: 'static',
        why: `${s.ref.name} changes ${c.behaviour.name} (layer ${'layer' in s.effect ? s.effect.layer : '?'})`,
      });
    }
  }

  const uniqueCards = seen.size;
  return {
    cards: cards.length,
    uniqueCards,
    listeners,
    producers,
    interactions,
    statics,
    keywords,
    toConfirm,
    rulings,
    complete: uniqueCards ? Math.round((complete / uniqueCards) * 1000) / 1000 : 1,
  };
}

function typeTokens(typeLine: string): string[] {
  return typeLine.split(' — ')[0].toLowerCase().split(/\s+/).filter(Boolean);
}
