/**
 * Shared pieces for the zone-change scenario tests (liveZones*.test.ts): made-up cards with their
 * records given directly, a table that remints ids like a real multi-seat table (`hiddenIds`), and
 * `board()`: the whole table in words, so a scenario can assert the full outcome in one go.
 */
import { apply, type TableEvent } from '@/game';
import { behaviourFor } from '@/rules/engine/catalog';
import { charsFor } from '@/rules/engine/characteristics';
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec, orPlain } from './liveTable';

export { LiveTable, type CardSpec };
export type Q = NonNullable<LiveTable['question']>;

export const rec = (name: string, abilities: Ability[], more: { name: string; abilities: Ability[] }[] = []): CardBehaviour =>
  ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }, ...more] }) as unknown as CardBehaviour;
export const spell = (name: string, effects: Effect[]) => rec(name, [{ kind: 'spell', effects }]);
export const etb = (effects: Effect[], more: Partial<Extract<Ability, { kind: 'triggered' }>> = {}): Ability => ({ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects, ...more });
export const kw = (name: string, param?: string): Ability => ({ kind: 'keyword', name, ...(param ? { param } : {}) });

export const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2],
  Ogre: ['Creature — Ogre', '', ['4', '4'], 4],
  Elf: ['Creature — Elf Druid', '', ['1', '1'], 1],
  Wrath: ['Sorcery', 'Destroy all creatures.'],
  Shock: ['Instant', 'Shock deals 2 damage to any target.'],
  Murder: ['Instant', 'Destroy target creature.'],
  Relic: ['Artifact', '', undefined, 2],
};

/**
 * A table for a scenario. `hidden`: ids are reminted when a card enters a hand or library, as on
 * a real table with several phones (game/engine.ts sets it); solo tables keep ids.
 */
export function table(cards: Record<string, CardSpec>, seats: string[][], records: Record<string, CardBehaviour> = {}, hidden = seats.length > 1): LiveTable {
  const g = new LiveTable({ ...BASE, ...cards }, seats);
  // Records go through the catalog like a council record does: keywords that stand for abilities
  // (undying, cycling, equip…) are spelled out, basic land types get their mana ability.
  const council = Object.fromEntries(Object.entries(records).map(([n, r]) => [n, { name: r.name, faces: r.faces }])) as never;
  for (const n of Object.keys(records)) if (g.t.defs[n]) g.behaviours[n] = behaviourFor({ ...g.t.defs[n], oracleId: n }, council);
  if (hidden) { g.t = { ...g.t, hiddenIds: true }; g.start = g.t; }
  return g;
}

/** Give a made-up card printed values the short spec has no slot for (a planeswalker's loyalty, colours). Call before `start`. */
export function printed(g: LiveTable, name: string, more: Partial<LiveTable['t']['defs'][string]>) {
  g.t = { ...g.t, defs: { ...g.t.defs, [name]: { ...g.t.defs[name], ...more } } };
  g.start = { ...g.start, defs: { ...g.start.defs, [name]: { ...g.start.defs[name], ...more } } };
  return g;
}

/** Apply table events as setup, outside the engine. */
export function setup(g: LiveTable, ...events: TableEvent[]) {
  for (const e of events) { g.t = apply(g.t, e); g.log.push(e); }
  return g;
}

/** Answer the question being asked, or pass priority, until the stack is empty and nothing is asked. */
export function settle(g: LiveTable, answer: (q: Q) => unknown = () => true) {
  for (let i = 0; i < 80; i++) {
    const s = g.snap;
    if (s.pending) { g.act({ kind: 'answer', seat: s.pending.seat, answer: orPlain(g.question!, answer(g.question!)) }); continue; }
    if (!s.stack.items.length) return g;
    g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
  }
  throw new Error(`did not settle: ${g.snap.pending?.text ?? g.stackNames().join(', ')}`);
}

export const nameOf = (g: LiveTable, iid: string) => g.t.defs[g.t.cards[iid]?.defId ?? '']?.name ?? iid;
/** An answer that picks the named cards when objects are asked for, the first legal choice for the rest. */
export const picking = (g: LiveTable, ...prefer: string[]) => (q: Q): unknown => {
  switch (q.kind) {
    case 'choose_objects': {
      const hit = prefer.map((p) => q.among.find((i) => nameOf(g, i) === p || i === p)).filter((x): x is string => !!x);
      return hit.length ? hit.slice(0, q.max) : q.among.slice(0, q.min);
    }
    case 'order_items': return q.items.map((i) => i.id);
    case 'choose_option': return 0;
    case 'choose_modes': return ['0'];
    case 'number': return 0;
    case 'search': return q.among.slice(0, q.max);
    case 'dig': return { top: q.fit.slice(0, q.min), away: q.cards };
    case 'order_library': return { top: q.cards, away: [] };
    default: return true;
  }
};

/**
 * Cast a spell the way the phone does: cast it, then answer each target question with the next of
 * `targets` (a card id or a player), so an illegal target is refused like on the phone.
 */
export function cast(g: LiveTable, name: string, seat = 0, targets: (string | { seat: number })[] = []) {
  g.act({ kind: 'cast', seat, iid: g.hand(name, seat), pay: { self: true } });
  for (const t of targets) {
    if (!g.snap.pending || g.question?.kind !== 'choose_objects') throw new Error(`${name}: no target was asked for (${g.snap.pending?.text ?? 'nothing pending'})`);
    g.act({ kind: 'answer', seat, answer: [typeof t === 'string' ? t : `p${t.seat}`] as never });
  }
  return g;
}
/** The ids offered for the target being asked now. */
export const offered = (g: LiveTable): string[] => (g.question?.kind === 'choose_objects' ? g.question.among : []);

type ZoneName = 'battlefield' | 'graveyard' | 'hand' | 'exile' | 'command' | 'library' | 'phased';
export const names = (g: LiveTable, zone: ZoneName, seat = 0) => ((g.t.players[seat].zones as Record<string, string[]>)[zone] ?? []).map((i) => nameOf(g, i));
export const notes = (g: LiveTable) => g.snap.notes.join('\n');
export const chars = (g: LiveTable, iid: string) => charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(iid);
/** The first card with this name anywhere at the table (any seat, any zone). */
export function where(g: LiveTable, name: string): { iid: string; seat: number; zone: string } | null {
  for (const p of g.t.players) for (const [zone, ids] of Object.entries(p.zones)) for (const iid of ids as string[]) if (nameOf(g, iid) === name) return { iid, seat: p.seat, zone };
  return null;
}

/**
 * One permanent in words: `Bear 3/3 T +1/+1×1 on:Host ctrl:1 flying`. Power/toughness and keywords
 * are the layered ones; `ctrl` shows only when its controller isn't its owner.
 */
export function describe(g: LiveTable, iid: string): string {
  const c = g.t.cards[iid];
  const ch = chars(g, iid);
  const bits = [
    c.faceDown ? '(face down)' : nameOf(g, iid),
    ch?.power !== undefined && /creature/i.test(ch.typeLine) ? `${ch.power}/${ch.toughness}` : '',
    c.isToken ? 'token' : '',
    c.tapped ? 'T' : '',
    ...Object.entries(c.counters).filter(([, n]) => n).sort().map(([k, n]) => `${k}×${n}`),
    c.attachedTo ? `on:${nameOf(g, c.attachedTo)}` : '',
    c.controller !== c.owner ? `owner:${c.owner}` : '',
    ...(ch?.keywords ?? []).filter((k) => k !== 'enchant' && k !== 'equip').sort(),
  ];
  return bits.filter(Boolean).join(' ');
}

/**
 * The whole table in words, per seat: the battlefield (each permanent described), and the names in
 * the graveyard, exile, command zone and hand (sorted; Forests in hand/library aren't listed).
 * A permanent is listed under the player who controls it.
 */
export function board(g: LiveTable): Record<string, string[]>[] {
  const field = g.t.players.flatMap((p) => p.zones.battlefield);
  return g.t.players.map((p) => {
    const out: Record<string, string[]> = {};
    const bf = field.filter((i) => g.t.cards[i].controller === p.seat).map((i) => describe(g, i)).sort();
    if (bf.length) out.battlefield = bf;
    for (const z of ['phased', 'graveyard', 'exile', 'command', 'hand'] as ZoneName[]) {
      const ns = names(g, z, p.seat).filter((n) => !(z === 'hand' && n === 'Forest')).sort();
      if (ns.length) out[z] = ns;
    }
    return out;
  });
}

/** Replaying the event log from the start rebuilds the same table: zones, cards and the engine's own state. */
export function expectReplays(g: LiveTable) {
  const r = g.replayed();
  expect(r.players.map((p) => p.zones)).toEqual(g.t.players.map((p) => p.zones));
  expect(r.cards).toEqual(g.t.cards);
  expect(r.players.map((p) => p.life)).toEqual(g.t.players.map((p) => p.life));
}

export const life = (g: LiveTable) => g.t.players.map((p) => p.life);
/** Pass the turn until `seat`'s next turn begins (their first main phase): no attacks, no blocks, "no" to every "you may". */
export function toTurn(g: LiveTable, seat: number, answer: (q: Q) => unknown = (q) => (q.kind === 'may' ? false : q.kind === 'choose_objects' ? q.among.slice(0, q.min) : picking(g)(q))) {
  const from = g.t.turn;
  for (let i = 0; i < 60; i++) {
    const s = g.snap;
    if (s.pending) { g.act({ kind: 'answer', seat: s.pending.seat, answer: orPlain(g.question!, answer(g.question!)) }); continue; }
    if (g.t.turn > from && g.t.activeSeat === seat && g.t.step === 'main1' && !s.stack.items.length) return g;
    if (s.stack.items.length || (s.stack.priority ?? g.t.activeSeat) !== g.t.activeSeat) { g.act({ kind: 'pass', seat: s.stack.priority ?? 0 }); continue; }
    g.act({ kind: 'advance', seat: g.t.activeSeat, until: 'next_turn' });
  }
  throw new Error(`did not reach seat ${seat}'s turn (turn ${g.t.turn}, ${g.t.step}, active ${g.t.activeSeat})`);
}
/** Skip to the named step of this turn, answering with `answer` on the way. */
export function toStep(g: LiveTable, step: 'end' | 'upkeep' | 'main2' | 'cleanup' | 'declare_attackers' | 'beginning_of_combat', answer: (q: Q) => unknown = (q) => (q.kind === 'may' ? false : q.kind === 'choose_objects' ? q.among.slice(0, q.min) : picking(g)(q))) {
  for (let i = 0; i < 40; i++) {
    const s = g.snap;
    if (s.pending) { g.act({ kind: 'answer', seat: s.pending.seat, answer: orPlain(g.question!, answer(g.question!)) }); continue; }
    if (g.t.step === step) return g;
    if (s.stack.items.length || (s.stack.priority ?? g.t.activeSeat) !== g.t.activeSeat) { g.act({ kind: 'pass', seat: s.stack.priority ?? 0 }); continue; }
    g.act({ kind: 'advance', seat: g.t.activeSeat, until: step });
  }
  throw new Error(`did not reach ${step} (turn ${g.t.turn}, ${g.t.step})`);
}

/**
 * Make a card in `seat`'s hand that seat's commander: marked, and starting in the command zone
 * (which is how the table knows its commanders). Call before `start`. Returns its id.
 */
export function commander(g: LiveTable, name: string, seat = 0): string {
  const iid = g.hand(name, seat);
  g.t = { ...g.t, cards: { ...g.t.cards, [iid]: { ...g.t.cards[iid], commander: true } } };
  g.t = apply(g.t, { type: 'move', seat, iids: [iid], to: 'command' });
  g.start = g.t; g.log = [];
  return iid;
}
/** Put a commander from the command zone onto the battlefield (as if cast earlier; counts as one cast for the tax). */
export function deploy(g: LiveTable, iid: string) {
  return setup(g, { type: 'move', seat: g.t.cards[iid].owner, iids: [iid], to: 'battlefield' });
}

/** Skip to the named step of this turn (or the next turn), answering with `answer` on the way. */
export function advance(g: LiveTable, until: 'end' | 'next_turn' | 'upkeep' | 'main2' | 'cleanup', answer: (q: Q) => unknown = () => []) {
  g.act({ kind: 'advance', seat: g.t.activeSeat, until } as never);
  return settle(g, answer);
}
