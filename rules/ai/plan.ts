/**
 * LABS "Smart AI": a game plan for the computer's deck, written by Claude once before the game (with the
 * player's own key, services/labs/smartAi.ts) and played by the built-in opponent (player.ts). The plan is
 * data the opponent executes, never prose it follows: card priorities and roles, sequencing rules,
 * mulligan criteria, what to remove first, how hard to attack, and the other ways to cast cards it relies
 * on (face down, overload, dash…).
 *
 * Pure: the schema sent to Claude, the validation against the actual deck (unknown cards are dropped; a
 * plan with nothing usable is rejected, and the game uses the default weights), the deck's content key for
 * the cache, and which "ways to play" the engine and the opponent can carry out today.
 */
import type { CardDef, TableDeck } from '@/game/types';

/**
 * 2 (December 2026): the deck's role, combos, what threatens it, what to search for, when to cast the commander, deaths
 * it is glad of, what a keep needs. The version is in the phone's saved plan: an older one is studied again, and goes on
 * being used if that study fails (services/labs/smartAi.ts). Everything new is optional here, so old plans still work.
 */
export const PLAN_VERSION = 2;

export const ROLES = ['engine', 'payoff', 'ramp', 'draw', 'removal', 'wipe', 'protection', 'finisher', 'utility', 'outlet', 'tutor'] as const;
export type Role = (typeof ROLES)[number];

/** The other ways to cast a card a plan may rely on. */
export const WAYS = ['face_down', 'kicker', 'overload', 'flashback', 'escape', 'dash', 'foretell', 'other'] as const;
export type Way = (typeof WAYS)[number];

export const RULE_KINDS = ['cast_before', 'only_with', 'hold_for_response'] as const;
export type RuleKind = (typeof RULE_KINDS)[number];

export const TARGET_KINDS = ['commander', 'creature', 'planeswalker', 'artifact', 'enchantment', 'land'] as const;
export type TargetKind = (typeof TARGET_KINDS)[number];

export const DECK_ROLES = ['beatdown', 'control', 'combo', 'midrange'] as const;
export type DeckRole = (typeof DECK_ROLES)[number];

/** What a combo gives once its pieces are together. */
export const PAYOFFS = ['win', 'damage', 'mana', 'cards', 'tokens', 'board'] as const;
export type Payoff = (typeof PAYOFFS)[number];

export const AGAINST = ['any', 'creatures', 'combo', 'control'] as const;
export type Against = (typeof AGAINST)[number];

export const COMMANDER_WHEN = ['early', 'protected', 'late'] as const;
export type CommanderWhen = (typeof COMMANDER_WHEN)[number];

export const DEATHS = ['none', 'listed', 'nontoken', 'any'] as const;
export type Deaths = (typeof DEATHS)[number];

export interface PlanCombo {
  /** The cards it needs, in the order to put them into play. */
  cards: string[];
  /** …and one of these (whichever sacrifice outlet, say). */
  oneOf?: string[];
  payoff: Payoff;
  /** The damage it deals at once, when that is a fixed number: a win from that life total down. */
  damage?: number;
  /** How it goes, in a few words. */
  note?: string;
}
export interface PlanThreat {
  against: Against;
  /** Cards of OTHER decks to answer first when they turn up. */
  cards: string[];
  note?: string;
}
export interface PlanCard {
  name: string;
  role: Role;
  /** 1 (cast it whenever) … 10 (the deck is built around it). */
  priority: number;
}
export interface PlanRule {
  kind: RuleKind;
  /** The card the rule is about. */
  card: string;
  /** cast_before: the card to cast after it; only_with: the card that must be on its battlefield; hold_for_response: null. */
  other: string | null;
}
export interface PlanWay {
  card: string;
  way: Way;
  /** A card that must be on its battlefield for this (Yarus for face-down creatures), or null. */
  needs: string | null;
}
export interface GamePlan {
  v: number;
  /** Two or three sentences, shown to the player as "How the computer will play this deck". */
  strategy: string;
  cards: PlanCard[];
  rules: PlanRule[];
  mulligan: { minLands: number; maxLands: number; /** Keep a hand with any of these (a key card) even at the edges. */ wants: string[]; /** …and it holds a card with one of these roles (or one it wants). */ needs?: Role[] };
  /** What to remove first among the opponents' permanents. */
  targets: TargetKind[];
  attack: 'aggressive' | 'balanced' | 'defensive';
  ways: PlanWay[];
  /** Who it is in the game: the one that must win early, or the one that wins late. */
  role?: DeckRole;
  combos?: PlanCombo[];
  threats?: PlanThreat[];
  /** What to search for first, best first. */
  fetch?: string[];
  commander?: CommanderWhen;
  /** Creatures of its own better dead than alive, while `needs` (null: always) is in play. */
  deaths?: { good: Deaths; cards: string[]; needs: string | null };
  /** What the deck asks that the computer can't do yet, found in the deck itself (not from Claude). */
  deckGaps?: string[];
}

const str = { type: 'string' } as const;
const strs = { type: 'array', items: str } as const;
const nullableStr = { type: ['string', 'null'] } as const;

/**
 * Structured output for Claude (strict JSON schema: every property required, no extras; the API allows few optional or
 * nullable ones, so the newer fields say "none" with an empty list or string).
 */
export const PLAN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['strategy', 'role', 'combos', 'cards', 'rules', 'commander', 'fetch', 'deaths', 'threats', 'mulligan', 'targets', 'attack', 'ways'],
  properties: {
    strategy: str,
    role: { type: 'string', enum: [...DECK_ROLES] },
    combos: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['cards', 'oneOf', 'payoff', 'damage', 'note'],
        properties: { cards: strs, oneOf: strs, payoff: { type: 'string', enum: [...PAYOFFS] }, damage: { type: 'integer' }, note: str },
      },
    },
    cards: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'role', 'priority'],
        properties: { name: str, role: { type: 'string', enum: [...ROLES] }, priority: { type: 'integer' } },
      },
    },
    rules: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['kind', 'card', 'other'],
        properties: { kind: { type: 'string', enum: [...RULE_KINDS] }, card: str, other: nullableStr },
      },
    },
    commander: { type: 'string', enum: [...COMMANDER_WHEN] },
    fetch: strs,
    deaths: {
      type: 'object',
      additionalProperties: false,
      required: ['good', 'cards', 'needs'],
      properties: { good: { type: 'string', enum: [...DEATHS] }, cards: strs, needs: str },
    },
    threats: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['against', 'cards', 'note'],
        properties: { against: { type: 'string', enum: [...AGAINST] }, cards: strs, note: str },
      },
    },
    mulligan: {
      type: 'object',
      additionalProperties: false,
      required: ['minLands', 'maxLands', 'wants', 'needs'],
      properties: { minLands: { type: 'integer' }, maxLands: { type: 'integer' }, wants: strs, needs: { type: 'array', items: { type: 'string', enum: [...ROLES] } } },
    },
    targets: { type: 'array', items: { type: 'string', enum: [...TARGET_KINDS] } },
    attack: { type: 'string', enum: ['aggressive', 'balanced', 'defensive'] },
    ways: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['card', 'way', 'needs'],
        properties: { card: str, way: { type: 'string', enum: [...WAYS] }, needs: nullableStr },
      },
    },
  },
} as const;

/** What the opponent can do with each way today (engine support, and whether the opponent chooses it). */
export const WAY_SUPPORT: Record<Way, { engine: boolean; ai: boolean; note: string }> = {
  face_down: { engine: true, ai: true, note: 'cast face down for {3} (morph, megamorph, disguise) and turned face up when it can pay' },
  kicker: { engine: true, ai: true, note: 'kicked whenever it can pay the kicker' },
  overload: { engine: true, ai: true, note: 'cast overloaded when the plan says so and it can pay' },
  dash: { engine: true, ai: true, note: 'cast with dash when the plan says so and it can pay' },
  flashback: { engine: true, ai: true, note: 'cast from the graveyard' },
  escape: { engine: true, ai: true, note: 'cast from the graveyard' },
  foretell: { engine: true, ai: false, note: 'the engine foretells, but the computer never chooses to yet' },
  other: { engine: false, ai: false, note: 'not something the computer can do yet' },
};

/** Names compared loosely (case, curly quotes, a DFC's front name). */
export const normName = (n: string) => n.toLowerCase().replace(/[’‘]/g, "'").split(' // ')[0].trim();

/** Every card name in a deck (front faces too), normalised. */
export function deckNames(deck: TableDeck): Map<string, string> {
  const out = new Map<string, string>();
  for (const d of [...deck.commanders, ...deck.library.map((l) => l.def)]) {
    out.set(normName(d.name), d.name);
    out.set(normName(d.name.split(' // ')[0]), d.name);
  }
  return out;
}

const oracleOf = (d: CardDef) => [d.oracleText ?? '', ...(d.faces ?? []).map((f) => f.oracleText ?? '')].join('\n');
/** "… can attack as though it didn't have defender" for as long as it's out (Arcades, the Strategist). */
const LETS_DEFENDERS_ATTACK = /can attack (?:this turn )?as though (?:it|they) didn'?t have defender/i;
/** The same permission for one turn, from a spell or an ability someone must use first (High Alert's, Assault Formation's). */
const DEFENDERS_FOR_A_TURN = /creatures?\b[^.]{0,40}\bcan attack this turn as though (?:it|they) didn'?t have defender/i;

/**
 * What the deck itself says about combat that Claude's posture must agree with, and what the computer
 * can't do with it yet. Pure.
 */
export function deckCombatFacts(deck: TableDeck): { defendersAttack: boolean; forATurn: string[] } {
  const defs = [...deck.commanders, ...deck.library.map((l) => l.def)];
  return {
    defendersAttack: defs.some((d) => LETS_DEFENDERS_ATTACK.test(oracleOf(d))),
    forATurn: [...new Set(defs.filter((d) => DEFENDERS_FOR_A_TURN.test(oracleOf(d))).map((d) => d.name))],
  };
}

/**
 * The deck's content key for the cache: the commanders and the list (names and counts), sorted, hashed.
 * A new deck version with any change gets a new key (the plan is studied again).
 */
export function deckKey(deck: TableDeck): string {
  const parts = [
    ...deck.commanders.map((c) => `C:${c.name}`),
    ...deck.library.map((l) => `${l.quantity}x${l.def.name}`),
  ].sort();
  // FNV-1a, 32 bits, twice with different seeds: short and stable across runs.
  const h = (seed: number) => {
    let x = seed >>> 0;
    for (const ch of parts.join('\n')) { x ^= ch.charCodeAt(0); x = Math.imul(x, 16777619) >>> 0; }
    return x.toString(36);
  };
  return `${h(2166136261)}${h(84696351)}`;
}

/** One of a schema's values, whatever its capitals (the API doesn't promise them). */
const oneOfThem = <T extends string>(x: unknown, all: readonly T[]): T | undefined => (typeof x === 'string' ? all.find((v) => v === x.trim().toLowerCase()) : undefined);
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const words = (x: unknown, n: number) => (typeof x === 'string' ? x.trim().slice(0, n) : '');
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const clampInt = (x: unknown, lo: number, hi: number, d: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : d);

export interface Validated { plan: GamePlan; /** Names the plan used that aren't in the deck (dropped). */ unknown: string[] }

/**
 * Check a plan against its schema and the deck. Unknown cards are dropped (and listed); a rule or way about
 * an unknown card goes with it. Null when it isn't a plan at all or keeps nothing the opponent can use.
 */
export function validatePlan(raw: unknown, deck: TableDeck): Validated | null {
  if (!isObj(raw)) return null;
  const names = deckNames(deck);
  const unknown = new Set<string>();
  const known = (n: unknown): string | null => {
    if (typeof n !== 'string' || !n.trim()) return null;
    const hit = names.get(normName(n));
    if (!hit) unknown.add(n);
    return hit ?? null;
  };
  const cards: PlanCard[] = [];
  const seen = new Set<string>();
  for (const c of Array.isArray(raw.cards) ? raw.cards : []) {
    if (!isObj(c)) continue;
    const name = known(c.name);
    const role = oneOfThem(c.role, ROLES);
    if (!name || seen.has(name) || !role) continue;
    seen.add(name);
    cards.push({ name, role, priority: clampInt(c.priority, 1, 10, 5) });
  }
  const rules: PlanRule[] = [];
  for (const r of Array.isArray(raw.rules) ? raw.rules : []) {
    if (!isObj(r) || !RULE_KINDS.includes(r.kind as RuleKind)) continue;
    const card = known(r.card);
    if (!card) continue;
    if (r.kind === 'hold_for_response') { rules.push({ kind: 'hold_for_response', card, other: null }); continue; }
    const other = known(r.other);
    if (!other || other === card) continue;
    rules.push({ kind: r.kind as RuleKind, card, other });
  }
  const ways: PlanWay[] = [];
  for (const w of Array.isArray(raw.ways) ? raw.ways : []) {
    if (!isObj(w) || !WAYS.includes(w.way as Way)) continue;
    const card = known(w.card);
    if (!card) continue;
    const needs = w.needs === null || w.needs === undefined ? null : known(w.needs);
    if (w.needs && !needs) continue;
    ways.push({ card, way: w.way as Way, needs });
  }
  const m = isObj(raw.mulligan) ? raw.mulligan : {};
  const minLands = clampInt(m.minLands, 0, 7, 2);
  const maxLands = Math.max(minLands, clampInt(m.maxLands, 0, 7, 5));
  const wants = (Array.isArray(m.wants) ? m.wants : []).map(known).filter((x): x is string => !!x);
  const targets = [...new Set((Array.isArray(raw.targets) ? raw.targets : []).filter((t): t is TargetKind => TARGET_KINDS.includes(t as TargetKind)))];
  const facts = deckCombatFacts(deck);
  // A deck whose walls may attack (and hit for their toughness) is an attacking deck: never "defensive".
  const posture = raw.attack === 'aggressive' || raw.attack === 'defensive' ? raw.attack : 'balanced';
  const attack = facts.defendersAttack && posture === 'defensive' ? 'balanced' : posture;
  const deckGaps = facts.forATurn.length ? [`using ${facts.forATurn.join(', ')} first so a creature with defender may attack that turn: it attacks with defenders only while a permanent lets them (Arcades), and does not cast or activate that permission before combat yet`] : [];
  const names1 = (x: unknown) => [...new Set(list(x).map(known).filter((n): n is string => !!n))];
  // A combo with a card the deck hasn't got is no combo; of the interchangeable ones, those it has.
  const combos = list(raw.combos).flatMap((c): PlanCombo[] => {
    if (!isObj(c)) return [];
    const asked = list(c.cards), all = names1(c.cards), oneOf = names1(c.oneOf).filter((n) => !all.includes(n));
    const payoff = oneOfThem(c.payoff, PAYOFFS);
    if (!payoff || all.length < asked.length || all.length + (oneOf.length ? 1 : 0) < 2 || (list(c.oneOf).length > 0 && !oneOf.length)) return [];
    const damage = clampInt(c.damage, 0, 200, 0), note = words(c.note, 160);
    return [{ cards: all, ...(oneOf.length ? { oneOf } : {}), payoff, ...(damage ? { damage } : {}), ...(note ? { note } : {}) }];
  }).slice(0, 12);
  // (Cards of other decks: nothing to check them against.)
  const threats = list(raw.threats).flatMap((t): PlanThreat[] => {
    if (!isObj(t)) return [];
    const named = [...new Set(list(t.cards).map((n) => words(n, 60)).filter(Boolean))].slice(0, 12), note = words(t.note, 160);
    return named.length ? [{ against: oneOfThem(t.against, AGAINST) ?? 'any', cards: named, ...(note ? { note } : {}) }] : [];
  }).slice(0, 6);
  const fetch = names1(raw.fetch).slice(0, 10);
  const role = oneOfThem(raw.role, DECK_ROLES), commander = oneOfThem(raw.commander, COMMANDER_WHEN);
  const d = isObj(raw.deaths) ? raw.deaths : {};
  const good = oneOfThem(d.good, DEATHS), needs = d.needs ? known(d.needs) : null, dying = names1(d.cards);
  // (What it needs isn't in the deck: never true.)
  const deaths = good && good !== 'none' && (!d.needs || needs) && (good !== 'listed' || dying.length) ? { good, cards: dying, needs } : undefined;
  const handNeeds = [...new Set(list(m.needs).flatMap((r) => oneOfThem(r, ROLES) ?? []))];
  const strategy = typeof raw.strategy === 'string' ? raw.strategy.trim().slice(0, 800) : '';
  if (!strategy || (!cards.length && !ways.length && !rules.length)) return null;
  return { plan: { v: PLAN_VERSION, strategy, cards, rules, mulligan: { minLands, maxLands, wants, ...(handNeeds.length ? { needs: handNeeds } : {}) }, targets, attack, ways, ...(role ? { role } : {}), ...(combos.length ? { combos } : {}), ...(threats.length ? { threats } : {}), ...(fetch.length ? { fetch } : {}), ...(commander ? { commander } : {}), ...(deaths ? { deaths } : {}), ...(deckGaps.length ? { deckGaps } : {}) }, unknown: [...unknown] };
}

/** The parts of a plan the computer can't follow yet, in words (shown with the strategy). */
export function planGaps(plan: GamePlan): string[] {
  const out: string[] = [];
  const byWay = new Map<Way, string[]>();
  for (const w of plan.ways) if (!WAY_SUPPORT[w.way].ai) byWay.set(w.way, [...(byWay.get(w.way) ?? []), w.card]);
  for (const [way, cards] of byWay) out.push(`${way.replace('_', ' ')} (${cards.join(', ')}): ${WAY_SUPPORT[way].note}`);
  const holds = plan.rules.filter((r) => r.kind === 'hold_for_response').map((r) => r.card);
  if (holds.length) out.push(`holding ${holds.join(', ')} for a response: it keeps them, but answers only with counterspells today (removal is cast on its own turn when it has nothing else to cast)`);
  out.push(...(plan.deckGaps ?? []));
  return out;
}

/** "How the computer will play this deck": the strategy, the key cards, and what it can't follow yet. */
export function planWords(plan: GamePlan): { strategy: string; keys: string[]; gaps: string[] } {
  const keys = [...plan.cards].sort((a, b) => b.priority - a.priority).slice(0, 6).map((c) => `${c.name} (${c.role})`);
  return { strategy: plan.strategy, keys, gaps: planGaps(plan) };
}
