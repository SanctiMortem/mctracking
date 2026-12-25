/**
 * Play council (docs/PLAY_COUNCIL.md), part C: what the phones are told. Each finding of the judges
 * of simulated games as a phone-path test with made-up cards: the engine runs on a LiveTable, and
 * the lines each seat reads are the ones the table server makes for it (TableEngine, per viewer).
 */
import { apply } from '@/game';
import { TableEngine, type RulesPlug } from '@/game/engine';
import type { TableEvent } from '@/game/types';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)', undefined, 0],
  'Hidden Vale': ['Basic Land — Forest', '({T}: Add {G}.)', undefined, 0],
  Ogre: ['Creature — Ogre', '', ['3', '3']],
  Wolf: ['Creature — Wolf', '', ['2', '2']],
  'Tin Idol': ['Artifact', '', undefined, 1, '{1}'],
  'Jail Idol': ['Artifact', '', undefined, 0],
  'Land Map': ['Sorcery', 'Search your library for a land card, put it into your hand, then shuffle.', undefined, 0],
  'Twin Map': ['Sorcery', 'Search your library for up to two basic land cards, reveal them, put them into your hand, then shuffle.', undefined, 0],
  'Open Map': ['Sorcery', 'Search your library for a basic land card, reveal it, put it into your hand, then shuffle.', undefined, 0],
  'Quiet Map': ['Sorcery', 'Search your library for a card, put it into your hand, then shuffle.', undefined, 0],
};

// "{T}: Exile target creature." / "Sacrifice this: return all cards exiled with this to their owners' hands."
const JAIL: CardBehaviour = {
  oracleId: 'Jail Idol', name: 'Jail Idol', source: 'reader', version: 1, schema: 1,
  faces: [{ name: 'Jail Idol', abilities: [
    { kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'exile', what: { quantifier: 'target', types: ['creature'] } }], isManaAbility: false },
    { kind: 'activated', costs: [{ kind: 'sacrifice', what: { quantifier: 'this' } }], effects: [{ kind: 'move', what: { quantifier: 'each', noun: 'card', exiledWith: 'this' }, from: 'exile', to: 'hand' }], isManaAbility: false },
  ] }],
} as unknown as CardBehaviour;

/**
 * The log lines each phone was sent for everything that happened at `g`, one record per event
 * (by seat, and `spectator`): the table server's own lines (game/engine.ts), viewer by viewer.
 */
function phoneLines(g: LiveTable): Record<string, string>[] {
  let batch: TableEvent[] = [];
  const plug: RulesPlug = { manualEvents: () => [], step: () => ({ events: batch }) };
  const seats = g.start.players.map((p) => ({ seat: p.seat, name: p.name, deckName: 'd', commanderDefIds: [] }));
  const engine = new TableEngine({ initial: g.start, log: [], seats }, () => 0.5, plug);
  for (const e of g.log) {
    batch = [e];
    const r = engine.handle(0, { kind: 'rules', action: {} } as never);
    const rej = [...r.messages.values()].find((m) => m.t === 'reject');
    if (rej) throw new Error(JSON.stringify(rej));
  }
  return engine.log.map((l) => l.text);
}
const seen = (g: LiveTable, viewer: number | 'spectator') => phoneLines(g).map((t) => t[String(viewer)]).filter(Boolean);
const everyone = (g: LiveTable) => [...g.t.players.map((p) => p.seat), 'spectator' as const];
const byHand = (g: LiveTable, ...events: TableEvent[]) => g.act({ kind: 'manual', seat: 0, events });
/** Pass around until the stack is empty or something is asked. */
function settle(g: LiveTable) {
  for (let i = 0; i < 12 && !g.snap.pending && g.stackNames().length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
}
/** Cast a search spell (free) and take `pick` cards by name from what the search offers. */
function search(g: LiveTable, spell: string, ...pick: string[]) {
  g.act({ kind: 'cast', seat: 0, iid: g.hand(spell) });
  settle(g);
  const q = g.question;
  if (q?.kind !== 'search') throw new Error(`no search asked: ${JSON.stringify(q)}`);
  const text = q.text;
  const left = [...q.among];
  const ids = pick.map((n) => left.splice(left.findIndex((i) => g.t.defs[g.t.cards[i].defId].name === n), 1)[0]);
  g.act({ kind: 'answer', seat: 0, answer: ids });
  return text;
}
/** A table where Gabo's library holds a land nobody else has seen. */
function withSecretLand(spell: string) {
  const g = new LiveTable(CARDS, [[spell, 'Hidden Vale'], ['Ogre'], ['Wolf']]);
  const e: TableEvent = { type: 'move', seat: 0, iids: [g.hand('Hidden Vale')], to: 'library', where: 'top' };
  g.t = apply(g.t, e);
  g.start = g.t;
  return g.act({ kind: 'start' });
}

describe('PC-12: a player who loses: their cards leave the game, nothing is put into a library (800.4a)', () => {
  it('every phone reads "<card> left the game" for each of their permanents, never "on the bottom of the library"', () => {
    const g = new LiveTable(CARDS, [['Ogre'], ['Wolf', 'Tin Idol'], ['Ogre']]).put(0, 'Ogre').put(1, 'Wolf', 'Tin Idol').put(2, 'Ogre').act({ kind: 'start' });
    byHand(g, { type: 'life', seat: 1, delta: -40 });
    expect(g.t.players[1].lost).toBeTruthy();
    // The state is as before: what Ana owned is off the battlefield, the others keep theirs.
    expect(g.t.players[1].zones.battlefield).toEqual([]);
    expect(g.field('Ogre', 0)).toHaveLength(1);
    expect(g.field('Ogre', 2)).toHaveLength(1);
    for (const v of everyone(g)) {
      const lines = seen(g, v);
      expect(lines).toContain('Wolf left the game');
      expect(lines).toContain('Tin Idol left the game');
      expect(lines.join('\n')).not.toMatch(/bottom of the library/);
    }
    expect(g.snap.notes.join('\n')).toMatch(/Ana left the game/);
    expect(g.replayed().players[1].zones.battlefield).toEqual([]);
  });

  it('PC-39: the cards in their graveyard and exile leave too: nothing of theirs is left to target (800.4a)', () => {
    const g = new LiveTable(CARDS, [['Ogre'], ['Wolf', 'Tin Idol', 'Ogre'], ['Ogre']]).put(0, 'Ogre').put(1, 'Wolf').put(2, 'Ogre').act({ kind: 'start' });
    byHand(g, { type: 'move', seat: 1, iids: [g.hand('Tin Idol', 1)], to: 'graveyard' });
    byHand(g, { type: 'move', seat: 1, iids: [g.hand('Ogre', 1)], to: 'exile' });
    byHand(g, { type: 'life', seat: 1, delta: -40 });
    expect(g.t.players[1].lost).toBeTruthy();
    expect(g.t.players[1].zones.graveyard).toEqual([]);
    expect(g.t.players[1].zones.exile).toEqual([]);
    expect(seen(g, 0).join('\n')).toMatch(/Tin Idol, Ogre left the game/);
    expect(seen(g, 0).join('\n')).not.toMatch(/bottom of the library/);
  });

  it('a card really put on the bottom of a library still says so', () => {
    const g = new LiveTable(CARDS, [['Ogre'], ['Wolf']]).put(0, 'Ogre').act({ kind: 'start' });
    byHand(g, { type: 'move', seat: 0, iids: g.field('Ogre'), to: 'library', where: 'bottom' });
    expect(seen(g, 1)).toContain('Put Ogre on the bottom of the library');
  });
});

describe('PC-13: a search is asked in plain words', () => {
  it('"a land card", not "one a land"', () => {
    const g = new LiveTable(CARDS, [['Land Map'], ['Ogre']]).act({ kind: 'start' });
    expect(search(g, 'Land Map', 'Forest')).toBe('Gabo: Land Map — search your library for a land card and put it into your hand');
    // What the other phones read while they wait.
    expect(g.log.map((e) => (e.type === 'rules' ? (e.state as { pending?: { text?: string } } | null)?.pending?.text : undefined)).filter(Boolean)).toContain('Gabo: Land Map — search your library for a land card and put it into your hand');
  });

  it('"up to two basic land cards"; any card is "a card"', () => {
    const g = new LiveTable(CARDS, [['Twin Map', 'Quiet Map'], ['Ogre']]).act({ kind: 'start' });
    expect(search(g, 'Twin Map', 'Forest', 'Forest')).toBe('Gabo: Twin Map — search your library for up to two basic land cards and put them into your hand');
    settle(g);
    expect(search(g, 'Quiet Map', 'Forest')).toBe('Gabo: Quiet Map — search your library for a card and put it into your hand');
    for (const text of g.snap.notes) expect(text).not.toMatch(/\b(one|two|\d) an? \b/);
  });
});

describe('PC-14: a card the engine noted for another card is named, never shown as an id', () => {
  it('a card exiled with a permanent: the line names both cards', () => {
    const g = new LiveTable(CARDS, [['Jail Idol'], ['Wolf'], ['Ogre']], { 'Jail Idol': JAIL }).put(0, 'Jail Idol').put(1, 'Wolf').act({ kind: 'start' });
    const wolf = g.field('Wolf', 1)[0];
    g.act({ kind: 'activate', seat: 0, iid: g.field('Jail Idol')[0], index: 0, targets: { t0: [{ iid: wolf }] } });
    settle(g);
    expect(g.t.players[1].zones.exile).toEqual([wolf]);
    expect(g.t.cards[wolf].chosen?.exiledWith).toBe(g.field('Jail Idol')[0]);
    for (const v of everyone(g)) {
      const lines = seen(g, v);
      expect(lines).toContain('Wolf is exiled with Jail Idol');
      for (const l of lines) expect(l).not.toMatch(/\bc\d+\b/);
    }
  });

  it('a plain choice (a number, a word) reads as before', () => {
    const g = new LiveTable(CARDS, [['Ogre'], ['Wolf']]).put(0, 'Ogre').act({ kind: 'start' });
    byHand(g, { type: 'choose', seat: 0, iid: g.field('Ogre')[0], key: 'creature_type', value: 'Wolf' });
    expect(seen(g, 1)).toContain('Chose Wolf for Ogre');
  });
});

describe('PC-15: a search that reveals what it found names the card on every phone; one that does not stays hidden (701.20a, 701.19)', () => {
  it('"reveal it, put it into your hand": the other seats and the spectator read the name', () => {
    const g = withSecretLand('Open Map');
    search(g, 'Open Map', 'Hidden Vale');
    expect(g.t.players[0].zones.hand.map((i) => g.t.defs[g.t.cards[i].defId].name)).toContain('Hidden Vale');
    for (const v of everyone(g)) expect(seen(g, v)).toContain('Searched their library for Hidden Vale (to hand)');
  });

  it('no "reveal": the card goes to the hand unnamed, on every other phone and for the spectator', () => {
    const g = withSecretLand('Quiet Map');
    search(g, 'Quiet Map', 'Hidden Vale');
    expect(g.t.players[0].zones.hand.map((i) => g.t.defs[g.t.cards[i].defId].name)).toContain('Hidden Vale');
    for (const v of [1, 2, 'spectator'] as const) {
      const lines = seen(g, v);
      expect(lines).toContain('Searched their library and put 1 card into their hand');
      expect(lines.join('\n')).not.toMatch(/Hidden Vale/);
    }
  });
});

describe('PC-16: the last opponent loses: the winner is said and the game stops (104.2a)', () => {
  const lethal = () => {
    const g = new LiveTable(CARDS, [['Ogre'], ['Wolf']]).put(0, 'Ogre').put(1, 'Wolf').act({ kind: 'start' });
    byHand(g, { type: 'life', seat: 1, delta: -38 });
    return g;
  };

  it('"<Name> wins the game" is noted; the turn doesn\'t move on and nothing more is asked', () => {
    const g = lethal();
    // Gabo attacks Ana (at 2 life) with the 3/3; Ana doesn't block.
    g.act({ kind: 'advance', seat: 0, until: 'main2', attackers: [{ iid: g.field('Ogre')[0], defender: 1 }], blockers: [] });
    for (let i = 0; i < 6 && !g.t.players[1].lost; i++) {
      if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: g.question?.kind === 'choose_objects' ? [] : true } as never);
      else if (g.snap.stack.priority !== null) g.act({ kind: 'pass', seat: g.snap.stack.priority });
    }
    expect(g.t.players[1].lost).toBeTruthy();
    expect(g.snap.notes).toContain('Gabo wins the game (104.2a)');
    // No end of combat, no second main phase: the game ended in the combat damage step.
    expect(g.t.step).toBe('combat_damage');
    expect(g.snap.pending).toBeUndefined();
    const after = g.log.slice(g.log.findIndex((e) => e.type === 'player_lost'));
    expect(after.filter((e) => e.type === 'step' || e.type === 'begin_turn')).toEqual([]);
    // Nothing goes on: every seat's action is refused in plain words; a move by hand still goes.
    expect(g.refusal({ kind: 'pass', seat: 0 })).toBe('The game is over');
    expect(g.refusal({ kind: 'advance', seat: 0, until: 'next_turn' })).toBe('The game is over');
    expect(g.refusal({ kind: 'manual', seat: 0, events: [{ type: 'tap', seat: 0, iids: g.field('Ogre'), tapped: false }] })).toBeNull();
  });

  it('a loss that leaves two players in the game names no winner and the game goes on', () => {
    const g = new LiveTable(CARDS, [['Ogre'], ['Wolf'], ['Ogre']]).put(0, 'Ogre').act({ kind: 'start' });
    byHand(g, { type: 'life', seat: 1, delta: -40 });
    expect(g.snap.notes.join('\n')).not.toMatch(/wins the game/);
    expect(g.refusal({ kind: 'advance', seat: 0, until: 'next_turn' })).toBeNull();
  });

  it('everyone loses at once: the game is a draw (104.4a)', () => {
    const g = new LiveTable(CARDS, [['Ogre'], ['Wolf']]).act({ kind: 'start' });
    byHand(g, { type: 'life', seat: 0, delta: -40 }, { type: 'life', seat: 1, delta: -40 });
    expect(g.snap.notes.join('\n')).toMatch(/The game is a draw/);
    expect(g.snap.notes.join('\n')).not.toMatch(/wins the game/);
  });
});
