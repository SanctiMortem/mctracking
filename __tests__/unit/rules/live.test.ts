/**
 * The rules engine at a real (solo) table: every engine step becomes table events that the
 * game core applies, so replaying them rebuilds the same game (sync and undo).
 */
import { fixedRolls } from '@/game/actions';
import { apply, createTable, type CardDef, type TableEvent, type TableState } from '@/game';
import { readCard } from '@/rules/behaviour/read';
import { rulesStep, snapshotOf, type RulesAction } from '@/rules/engine/live';
import { withTokens } from '@/rules/engine/tokens';
import { keywordMatcher } from '@/rules/oracle/analyze';

const ctx = { keywords: keywordMatcher(['Flying']) };
const CARDS: Record<string, [string, string, [string, string]?]> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  'Grizzly Bears': ['Creature — Bear', '', ['2', '2']],
  'Soul Warden': ['Creature — Human Cleric', 'Whenever another creature enters, you gain 1 life.', ['1', '1']],
  'Lightning Bolt': ['Instant', 'Lightning Bolt deals 3 damage to any target.'],
  Divination: ['Sorcery', 'Draw two cards.'],
  Opt: ['Instant', 'Scry 1. Draw a card.'],
  Murder: ['Instant', 'Destroy target creature.'],
};
const def = (name: string): CardDef => {
  const [typeLine, oracleText, pt] = CARDS[name];
  return { id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null };
};
const behaviours = Object.fromEntries(Object.keys(CARDS).map((n) => [n, readCard({ oracle_id: n, name: n, oracle_text: CARDS[n][1], type_line: CARDS[n][0] }, ctx)]));
const behaviourOf = withTokens((id) => behaviours[id] ?? null);

/** A solo table: the hand holds one of each card, the library some Forests. */
function table(): TableState {
  const names = Object.keys(CARDS);
  let t = createTable([{ name: 'Gabo', deck: { deckId: 'd', name: 'd', commanders: [], library: [...names.map((n) => ({ def: def(n), quantity: 1 })), { def: def('Forest'), quantity: 6 }] } }]);
  t = { ...t, phase: 'playing', turn: 1 };
  const lib = t.players[0].zones.library;
  return apply(t, { type: 'move', seat: 0, iids: lib.slice(0, names.length), to: 'hand' });
}

class Game {
  t: TableState;
  log: TableEvent[] = [];
  start: TableState;
  constructor() { this.t = table(); this.start = this.t; }
  act(action: RulesAction) {
    const r = rulesStep(this.t, action, behaviourOf, fixedRolls(20, 1, 1, 1));
    if (r.error) throw new Error(r.error);
    for (const e of r.events) this.t = apply(this.t, e);
    this.log.push(...r.events);
    return this;
  }
  hand(name: string) { return this.t.players[0].zones.hand.find((i) => this.t.defs[this.t.cards[i].defId].name === name)!; }
  field(name: string) { return this.t.players[0].zones.battlefield.filter((i) => this.t.defs[this.t.cards[i].defId].name === name); }
  get snap() { return snapshotOf(this.t)!; }
}

describe('the rules engine at a solo table', () => {
  it('cast, pass, resolve, triggers, state-based actions; replaying the events rebuilds the game', () => {
    const g = new Game().act({ kind: 'start' });
    expect(g.t.step).toBe('main1');
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Forest')], to: 'battlefield', played: true }] });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Soul Warden') });
    expect(g.snap.stack.items.map((i) => i.source.name)).toEqual(['Soul Warden']);
    expect(g.t.players[0].zones.hand).toContain(g.snap.stack.items[0].source.iid); // stays in hand while on the stack
    g.act({ kind: 'pass', seat: 0 });
    expect(g.field('Soul Warden')).toHaveLength(1);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Grizzly Bears') }).act({ kind: 'pass', seat: 0 });
    // Soul Warden triggered on the Bears entering.
    expect(g.snap.stack.items.map((i) => i.source.name)).toEqual(['Soul Warden']);
    g.act({ kind: 'pass', seat: 0 });
    expect(g.t.players[0].life).toBe(41);
    // Lightning Bolt with no target picked: the engine asks.
    const bears = g.field('Grizzly Bears')[0];
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Lightning Bolt') });
    expect(g.snap.pending).toMatchObject({ kind: 'targets', seat: 0 });
    expect(g.snap.private['0'].question).toMatchObject({ kind: 'choose_objects' });
    g.act({ kind: 'answer', seat: 0, answer: [bears] }).act({ kind: 'pass', seat: 0 });
    expect(g.field('Grizzly Bears')).toEqual([]);
    expect(g.t.players[0].zones.graveyard.map((i) => g.t.defs[g.t.cards[i].defId].name).sort()).toEqual(['Grizzly Bears', 'Lightning Bolt']);
    // Replaying the events from the start gives the same table.
    let replayed = g.start;
    for (const e of g.log) replayed = apply(replayed, e);
    expect(replayed).toEqual(g.t);
  });

  it('questions while resolving (scry), then next turn with untap, draw and the stack reset', () => {
    const g = new Game().act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Opt') }).act({ kind: 'pass', seat: 0 });
    expect(g.snap.pending).toMatchObject({ kind: 'resolve', seat: 0 });
    const q = g.snap.private['0'].question!;
    expect(q.kind).toBe('order_library');
    const hand = g.t.players[0].zones.hand.length;
    g.act({ kind: 'answer', seat: 0, answer: { top: [], away: (q as { cards: string[] }).cards } });
    expect(g.t.players[0].zones.hand.length).toBe(hand); // Opt left, a card came in
    expect(g.snap.pending).toBeUndefined();
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    expect(g.t).toMatchObject({ turn: 2, step: 'main1' });
    expect(g.t.players[0].zones.hand.length).toBe(hand + 1);
  });

  it('a manual move still works and the engine settles it; stop switches the engine off', () => {
    const g = new Game().act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Soul Warden'), g.hand('Grizzly Bears')], to: 'battlefield' }] });
    // Each entered with the other there: Soul Warden saw the Bears.
    expect(g.snap.stack.items.length).toBeGreaterThan(0);
    g.act({ kind: 'stop' });
    expect(g.t.rules).toBeUndefined();
    expect(rulesStep(g.t, { kind: 'pass', seat: 0 }, behaviourOf).error).toMatch(/off/);
  });
});
