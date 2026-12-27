/**
 * The random sample of one audit round (docs/ENGINE_AUDIT.md): interactions of one, two or three cards of the same app deck,
 * drawn with a seed, so the same command on the same deck export writes the same sample.
 *
 *   npx tsx rules/scripts/audit/sample.ts --round 1 --seed 20261225 [--only casting,combat --count 10 --part b]
 *
 * How it draws. Each kind of interaction (WANT) gets a fixed share. For each one: a deck (each deck comes up about equally
 * often), then a first card of it that has something to do with the kind (read from its behaviour record), then one or two
 * partners from the same deck, by weight: partners that make happen what the first card waits for (or the other way round)
 * weigh more than ones with a loose tie. No set of cards of an earlier round comes back (rules/data/audit/round*). The
 * `spare` list replaces, in order, the ones whose cards an auditor finds have nothing to do with each other.
 *
 * `--with names.json`: only sets with at least one of these cards (a deck's own rate, apart from the gate's).
 * "not_reached" (from round 9 on): instructions no judged play has carried out, from reach.ts; before, the census's list, which is used up.
 */
import fs from 'node:fs';
import path from 'node:path';
import RECORDS from '../../data/records.json';
import type { CardBehaviour } from '../../behaviour/types';
import { behaviourFor, type CouncilRecords } from '../../engine/catalog';
import { AUDIT_DIR, type Kind, type SampleItem } from './items';
import { appDecks, defOf, oracleCards } from '../judge-sim/decks';
import { load as seamScenes } from '../seams/suite';

/** How many of each kind (weighted toward what real games do), and how many spares. */
const WANT = { casting: 28, triggers: 40, replacement: 24, layers: 26, combat: 30, stack: 24, zones: 18, multiplayer: 14, not_reached: 16 } satisfies Record<Kind, number>;
const SPARE = { casting: 3, triggers: 4, replacement: 4, layers: 4, combat: 4, stack: 3, zones: 3, multiplayer: 3, not_reached: 2 } satisfies Record<Kind, number>;

const args = process.argv.slice(2);
const opt = (k: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };

/** mulberry32: a small seeded generator. */
function random(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

type Obj = Record<string, unknown>;
const walk = (x: unknown, f: (o: Obj) => void) => { if (Array.isArray(x)) x.forEach((y) => walk(y, f)); else if (x && typeof x === 'object') { f(x as Obj); Object.values(x).forEach((y) => walk(y, f)); } };

/** What a card does, waits for and is, in coarse words read from its record. */
interface Traits { name: string; does: Set<string>; waits: Set<string>; is: Set<string>; plainLand: boolean }

/** An instruction → what it makes happen. */
const MAKES: Record<string, string[]> = {
  create_token: ['enters', 'token_created'], return_from_graveyard: ['enters', 'graveyard'], destroy: ['dies', 'leaves'], sacrifice: ['dies', 'leaves', 'sacrifices'], sacrifice_rest: ['dies', 'sacrifices'],
  damage: ['dealt_damage', 'deals_damage'], fight: ['dealt_damage', 'dies'], draw: ['draws'], discard: ['discards', 'graveyard'], mill: ['graveyard'], surveil: ['graveyard'], add_counters: ['counter_placed'], move_counters: ['counter_placed'], double: ['counter_placed'],
  gain_life: ['gains_life'], lose_life: ['loses_life'], pay_life: ['loses_life'], bounce: ['leaves'], exile: ['leaves'], tap: ['becomes_tapped'], untap: ['untaps'], extra_combat: ['attacks'], search_library: ['searches_library'], extra_land: ['landfall'], cast_free: ['cast'], cast_now: ['cast'],
  add_mana: ['mana_spent'], turn_face_up: ['turned_face_up'], transform: ['transform'], attach: ['attached'], gain_control: ['control'], copy_spell: ['copy'],
};
const LAYER = ['pump_all', 'grant_all', 'set_pt', 'animate', 'add_types', 'becomes', 'grant', 'pump', 'gain_control', 'exchange_control', 'attached', 'damage_by_toughness'];
const COMBAT_WORDS = /flying|trample|menace|deathtouch|first strike|double strike|lifelink|vigilance|reach|indestructible|defender|ninjutsu|myriad|mentor|exalted|annihilator|firebending|infect|toxic|shadow|protection|saddle|crew|afflict|dethrone|prowess|sneak|dash/;
const CAST_WORDS = /cascade|flashback|kicker|overload|convoke|affinity|bestow|dash|escape|spree|escalate|replicate|strive|warp|foretell|cleave|evoke|madness|miracle|plot|suspend|prototype|offspring|squad|gift|morph|megamorph|disguise|fuse|aftermath|disturb|retrace|emerge|impending|tiered|casualty|storm|conspire|offering|sneak|cumulative upkeep|backup/;
const ATTACK = ['attacks', 'attack_declared', 'deals_combat_damage_to_player', 'blocks', 'becomes_blocked', 'becomes_unblocked', 'player_attacked'];
const SPECIFIC = ['token_created', 'dies', 'leaves', 'sacrifices', 'dealt_damage', 'deals_damage', 'draws', 'discards', 'counter_placed', 'gains_life', 'loses_life', 'becomes_tapped', 'untaps', 'attacks', 'searches_library', 'landfall', 'turned_face_up', 'graveyard', 'cast', 'copy', 'put_into_graveyard', 'destroyed'];

export function traitsOf(name: string, typeLine: string, b: CardBehaviour | null): Traits {
  const t: Traits = { name, does: new Set(), waits: new Set(), is: new Set(), plainLand: false };
  for (const w of ['Creature', 'Instant', 'Sorcery', 'Artifact', 'Enchantment', 'Land', 'Planeswalker', 'Legendary', 'Aura', 'Equipment', 'Vehicle', 'Saga', 'Battle']) if (typeLine.includes(w)) t.is.add(w);
  let real = 0;
  for (const f of b?.faces ?? []) for (const a of f.abilities as unknown as Obj[]) {
    t.is.add(`has:${a.kind as string}`);
    if (a.kind === 'keyword') { const k = String(a.name).toLowerCase(); t.is.add(`kw:${k}`); if (COMBAT_WORDS.test(k)) t.is.add('fighter'); if (CAST_WORDS.test(k)) t.is.add('odd_cast'); }
    if (a.kind === 'triggered') walk(a.event, (o) => { if (typeof o.on === 'string') t.waits.add(o.on); });
    if (a.kind === 'activated' && !a.isManaAbility) t.is.add('has:real_activated');
    // (Entering tapped and fetching a land are what every deck's lands do: no lead of an interaction.)
    if (!(a.isManaAbility || (t.is.has('Land') && /enters_tapped|"search_library"/.test(JSON.stringify(a))))) real++;
    walk(a, (o) => {
      const k = o.kind; if (typeof k !== 'string') return;
      for (const m of MAKES[k] ?? []) t.does.add(m);
      if (LAYER.includes(k)) t.is.add('layer');
      if (k === 'replacement' || k === 'instead' || k === 'multiply' || k === 'prevent' || k === 'prevent_damage' || k === 'enters_with_counters' || k === 'enters_as_copy' || k === 'exile_if_dies' || k === 'regenerate') t.is.add('replaces');
      if (k === 'cost_change' || k === 'alt_cost' || k === 'cast_free' || k === 'cast_now' || k === 'may_play' || k === 'play_from' || k === 'impulse' || k === 'free_cast' || k === 'cast_as_though_flash' || k === 'keep_mana') t.is.add('cost');
      if (k === 'multiply') t.is.add('doubles');
      if (k === 'cant' || k === 'must') t.is.add('restricts');
      if (k === 'move' || k === 'return_from_graveyard' || k === 'exile' || k === 'bounce' || k === 'phase_out') t.is.add('moves');
      if (k === 'counter_spell' || k === 'copy_spell' || k === 'change_targets') t.is.add('stacky');
      if (k === 'copy_spell' || k === 'enters_as_copy' || o.copyOf) t.is.add('copies');
    });
    const text = JSON.stringify(a);
    if (/"each_opponent"|"each_other|"each_player"|"opponent"|"who":"any|"any_player"|"defending|"choose_player|"target_player"|"target_opponent"/.test(text)) t.is.add('players');
  }
  t.plainLand = t.is.has('Land') && real === 0;
  return t;
}

/** Whether a card can lead an interaction of this kind. */
const LEADS: Record<Kind, (t: Traits) => number> = {
  casting: (t) => (t.is.has('odd_cast') ? 4 : 0) + (t.is.has('cost') ? 3 : 0),
  triggers: (t) => (t.is.has('has:triggered') ? 3 : 0),
  replacement: (t) => (t.is.has('doubles') ? 5 : t.is.has('replaces') && !t.is.has('Land') ? 2 : 0),
  layers: (t) => (t.is.has('copies') ? 4 : 0) + (t.is.has('layer') ? 2 : 0),
  combat: (t) => (t.is.has('fighter') ? 2 : 0) + (ATTACK.some((x) => t.waits.has(x)) ? 2 : 0) + (t.is.has('restricts') ? 1 : 0),
  stack: (t) => (t.is.has('Instant') ? 3 : 0) + (t.is.has('stacky') ? 4 : 0) + (t.is.has('has:real_activated') ? 1 : 0),
  zones: (t) => (t.is.has('moves') ? 3 : 0),
  multiplayer: (t) => (t.is.has('players') ? 3 : 0),
  not_reached: () => 0,
};
/** How much two cards have to do with each other. */
function tie(a: Traits, b: Traits, kind: Kind): number {
  let n = 0;
  for (const [x, y] of [[a, b], [b, a]]) {
    for (const m of x.does) if (y.waits.has(m)) n += SPECIFIC.includes(m) ? 4 : 1;
    if (y.waits.has('landfall') && (x.is.has('Land') || x.does.has('landfall'))) n += 3;
    if ((y.waits.has('enters') || y.waits.has('cast')) && !x.is.has('Land')) n += 1;
    if (ATTACK.some((m) => y.waits.has(m)) && (x.is.has('fighter') || x.is.has('layer') || x.is.has('Equipment'))) n += 2;
    if (y.is.has('doubles') && (x.does.has('enters') || x.does.has('counter_placed') || x.does.has('gains_life') || x.does.has('dealt_damage'))) n += 4;
  }
  if (kind === 'layers' && b.is.has('layer')) n += 4;
  if (kind === 'layers' && b.is.has('Creature')) n += 1;
  if (kind === 'replacement' && b.is.has('replaces')) n += 3;
  if (kind === 'combat' && (b.is.has('fighter') || b.is.has('layer'))) n += 3;
  if (kind === 'stack' && (b.is.has('Instant') || b.is.has('stacky') || b.is.has('has:real_activated') || b.is.has('has:triggered'))) n += 2;
  if (kind === 'casting' && b.is.has('cost')) n += 4;
  if (kind === 'casting' && b.waits.has('cast')) n += 3;
  if (kind === 'zones' && (b.is.has('Legendary') || b.is.has('moves') || b.waits.has('leaves') || b.waits.has('dies'))) n += 3;
  if (kind === 'multiplayer' && b.is.has('players')) n += 3;
  return b.plainLand ? 0 : n;
}

const round = Number(opt('round') ?? 1), seed = Number(opt('seed') ?? 20261225 + round), part = opt('part') ?? '';
const only = opt('only')?.split(',') as Kind[] | undefined, count = opt('count') ? Number(opt('count')) : undefined;
const rnd = random(seed);
const pick = <T>(xs: readonly T[], weight: (x: T) => number): T | undefined => {
  const w = xs.map(weight), sum = w.reduce((a, b) => a + b, 0);
  if (sum <= 0) return undefined;
  let at = rnd() * sum;
  for (let i = 0; i < xs.length; i++) { at -= w[i]; if (at < 0) return xs[i]; }
  return xs[xs.length - 1];
};
const keyOf = (cards: readonly string[]) => [...cards].sort().join(' + ');

/** Every set of cards an earlier round drew, spares included; and every instruction asked for by name. */
const used = new Set<string>(), reached = new Set<string>();
for (const d of fs.existsSync(AUDIT_DIR) ? fs.readdirSync(AUDIT_DIR).filter((x) => /^round/.test(x)).sort() : []) for (const f of fs.readdirSync(path.join(AUDIT_DIR, d)).filter((x) => /^sample.*\.json$/.test(x))) {
  if (d === `round${round}` && f === `sample${part}.json`) continue;
  const s = JSON.parse(fs.readFileSync(path.join(AUDIT_DIR, d, f), 'utf8')) as { items: SampleItem[]; spare: SampleItem[] };
  for (const x of [...s.items, ...s.spare]) { used.add(keyOf(x.cards)); if (x.reach) reached.add(`${x.cards[0]} ${x.reach.key}`); }
}
/** From round 7 on: no two or three cards that already meet in a seam scene (docs/ENGINE_SEAMS.md). Earlier samples stay as they were drawn. */
const staged = round >= 7 ? seamScenes().map((d) => new Set(d.seats.flatMap((x) => Object.values(x).flat() as string[]))) : [];
const inScene = (cards: readonly string[]) => cards.length > 1 && staged.some((x) => cards.every((c) => x.has(c)));

const by = oracleCards(), traits = new Map<string, Traits>();
const withCards = opt('with') ? new Set(JSON.parse(fs.readFileSync(opt('with')!, 'utf8')) as string[]) : null;
// (A deck without any of them would never fill a place, and the draw prefers the decks drawn least.)
const decks = appDecks().filter((d) => !withCards || [...d.commanders, ...d.cards].some((n) => withCards.has(by.get(n)!.name))).map((d) => {
  const names = [...new Set([...d.commanders, ...d.cards].map((n) => by.get(n)!.name))].sort();
  for (const n of names) if (!traits.has(n)) { const def = defOf(by.get(n)!); traits.set(n, traitsOf(n, def.typeLine ?? '', behaviourFor(def, RECORDS as unknown as CouncilRecords))); }
  return { name: `${d.commanders.join(' + ')}${d.name ? ` (${d.name})` : ''}`, commanders: new Set(d.commanders.map((n) => by.get(n)!.name)), names, times: 0 };
}).sort((a, b) => a.name.localeCompare(b.name));
interface Hard { name: string; key: string; what: string; notReached: string[] }
const hard: Hard[] = round >= 9 ? (JSON.parse(fs.readFileSync(path.join(AUDIT_DIR, 'unplayed.json'), 'utf8')) as { name: string; key: string; what: string; instructions: string[] }[]).map((x) => ({ name: x.name, key: x.key, what: x.what, notReached: x.instructions })) : (JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'data', 'census', 'coverage.json'), 'utf8')) as { name: string; abilities: { key: string; what: string; notReached?: string[] }[] }[])
  .flatMap((c) => c.abilities.filter((a) => a.notReached?.length).map((a) => ({ name: c.name, key: a.key, what: a.what, notReached: a.notReached! })));

function draw(kind: Kind): Omit<SampleItem, 'id'> | null {
  // Fewer times drawn, more likely: every deck gets its turn.
  const least = Math.min(...decks.map((d) => d.times));
  const deck = pick(decks, (d) => 1 / (1 + 6 * (d.times - least)))!;
  let first: Traits | undefined, reach: SampleItem['reach'];
  if (kind === 'not_reached') {
    const h = pick(hard.filter((x) => deck.names.includes(x.name) && !reached.has(`${x.name} ${x.key}`)), () => 1);
    if (!h) return null;
    first = traits.get(h.name); reach = { key: h.key, what: h.what, instructions: h.notReached };
  } else first = pick(deck.names.map((n) => traits.get(n)!), (t) => (t.plainLand ? 0 : LEADS[kind](t) * (t.is.has('Land') ? 0.3 : 1) * (deck.commanders.has(t.name) ? 4 : 1)));
  if (!first) return null;
  const roll = rnd(), size = roll < (kind === 'not_reached' ? 0.6 : 0.15) ? 1 : roll < 0.75 ? 2 : 3;
  const cards = [first];
  while (cards.length < size) {
    const next = pick(deck.names.map((n) => traits.get(n)!), (t) => (cards.includes(t) ? 0 : cards.reduce((n, c) => n + tie(c, t, kind), 0) ** 1.5 * (deck.commanders.has(t.name) ? 2.5 : 1)));
    if (!next) break;
    cards.push(next);
  }
  const names = cards.map((c) => c.name);
  if (used.has(keyOf(names)) || inScene(names) || (withCards && !names.some((n) => withCards.has(n)))) return null;
  used.add(keyOf(names)); if (reach) reached.add(`${names[0]} ${reach.key}`);
  deck.times++;
  const many = kind === 'multiplayer' || rnd() < 0.3;
  return { kind, deck: deck.name, seats: many ? (rnd() < 0.5 ? 3 : 4) : 2, cards: names, ...(reach ? { reach } : {}) };
}

const items: SampleItem[] = [], spare: SampleItem[] = [];
for (const [into, want, mark] of [[items, WANT, ''], [spare, SPARE, 's']] as const) for (const kind of only ?? (Object.keys(WANT) as Kind[])) for (let i = 0, tries = 0; i < (count && into === items ? count : want[kind]) && tries < (withCards ? 20000 : 500); tries++) {
  const x = draw(kind);
  if (!x) continue;
  into.push({ id: `R${round}${part}-${mark}${String(into.length + 1).padStart(3, '0')}`, ...x }); i++;
}
// From round 8 on: the instructions no census game reaches run out (each is asked for once), and what is missing goes to the other kinds in turn.
if (round >= 8 && !only) for (const [into, want, mark] of [[items, WANT, ''], [spare, SPARE, 's']] as const) {
  const kinds = (Object.keys(WANT) as Kind[]).filter((k) => k !== 'not_reached'), whole = Object.values(want).reduce((a, b) => a + b, 0);
  for (let k = 0, tries = 0; into.length < whole && tries < (withCards ? 100000 : 5000); tries++) {
    const x = draw(kinds[k % kinds.length]);
    if (x) { into.push({ id: `R${round}${part}-${mark}${String(into.length + 1).padStart(3, '0')}`, ...x }); k++; }
  }
}
const dir = path.join(AUDIT_DIR, `round${round}`);
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, `sample${part}.json`), `{"round":${round},"seed":${seed},"command":${JSON.stringify(`npx tsx rules/scripts/audit/sample.ts ${args.join(' ')}`)},"items":[\n${items.map((x) => JSON.stringify(x)).join(',\n')}\n],"spare":[\n${spare.map((x) => JSON.stringify(x)).join(',\n')}\n]}\n`);
console.log(`${items.length} items, ${spare.length} spare; decks ${decks.filter((d) => d.times).length}/${decks.length}; sizes ${[1, 2, 3].map((n) => items.filter((x) => x.cards.length === n).length).join('/')}; seats ${[2, 3, 4].map((n) => items.filter((x) => x.seats === n).length).join('/')}; distinct cards ${new Set(items.flatMap((x) => x.cards)).size}`);
