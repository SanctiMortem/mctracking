import {
  apply,
  commanderTax,
  createTable,
  customTokenDef,
  describeEvent,
  discardRandomEvent,
  locate,
  mulliganEvent,
  replay,
  shuffleEvent,
  shuffled,
  snapPosition,
  startEvents,
  TableError,
  type CardDef,
  type TableDeck,
  type TableEvent,
  type TableState,
} from '@/game';

/** Deterministic random numbers for tests. */
function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    return s / 2 ** 31;
  };
}

function def(id: string, typeLine = 'Creature — Bear', faces: CardDef['faces'] = null): CardDef {
  return {
    id,
    name: id,
    typeLine,
    oracleText: null,
    imageNormal: null,
    imageSmall: null,
    faces,
    colors: [],
  };
}

const deck: TableDeck = {
  deckId: 'd1',
  name: 'Test deck',
  commanders: [def('Commander', 'Legendary Creature — Elf')],
  library: [
    { def: def('Forest', 'Basic Land — Forest'), quantity: 30 },
    { def: def('Bear'), quantity: 60 },
    {
      def: def('Delver', 'Creature — Human Wizard // Creature — Human Insect', [
        { name: 'Delver', typeLine: null, oracleText: null, imageNormal: null, imageSmall: null },
        { name: 'Insectile', typeLine: null, oracleText: null, imageNormal: null, imageSmall: null },
      ]),
      quantity: 9,
    },
  ],
};

function started(rng = seeded()): TableState {
  const t = createTable([{ name: 'Gabo', deck }]);
  return replay(t, startEvents(t, rng));
}

/** Keep a 7 with no mulligan: the game starts at turn 1. */
function playing(): TableState {
  return apply(started(), { type: 'keep', seat: 0 });
}

const p0 = (s: TableState) => s.players[0];

describe('createTable', () => {
  it('puts the commander in the command zone and 99 cards in the library', () => {
    const t = createTable([{ name: 'Gabo', deck }]);
    expect(p0(t).zones.command).toHaveLength(1);
    expect(p0(t).zones.library).toHaveLength(99);
    expect(p0(t).life).toBe(40);
    expect(t.phase).toBe('mulligan');
    expect(new Set(Object.keys(t.cards)).size).toBe(100);
  });
});

describe('start, mulligan, keep', () => {
  it('shuffles and draws seven', () => {
    const s = started();
    expect(p0(s).zones.hand).toHaveLength(7);
    expect(p0(s).zones.library).toHaveLength(92);
  });

  it('first mulligan is free, the second puts one on the bottom', () => {
    const rng = seeded(7);
    let s = started(rng);
    s = apply(s, mulliganEvent(s, 0, rng));
    s = apply(s, mulliganEvent(s, 0, rng));
    expect(p0(s).zones.hand).toHaveLength(7);
    expect(p0(s).mulligans).toBe(2);

    s = apply(s, { type: 'keep', seat: 0 });
    expect(p0(s).toBottom).toBe(1);
    expect(s.phase).toBe('mulligan');

    const card = p0(s).zones.hand[0];
    s = apply(s, { type: 'move', seat: 0, iids: [card], to: 'library', where: 'bottom' });
    expect(p0(s).zones.hand).toHaveLength(6);
    expect(p0(s).zones.library.at(-1)).toBe(card);
    expect(s.phase).toBe('playing');
    expect(s.turn).toBe(1);
  });

  it('a single mulligan costs nothing', () => {
    const rng = seeded(3);
    let s = started(rng);
    s = apply(s, mulliganEvent(s, 0, rng));
    s = apply(s, { type: 'keep', seat: 0 });
    expect(s.phase).toBe('playing');
    expect(p0(s).zones.hand).toHaveLength(7);
  });

  it('refuses bottoming more cards than owed', () => {
    const rng = seeded(5);
    let s = started(rng);
    s = apply(s, mulliganEvent(s, 0, rng));
    s = apply(s, mulliganEvent(s, 0, rng));
    s = apply(s, { type: 'keep', seat: 0 });
    const two = p0(s).zones.hand.slice(0, 2);
    expect(() =>
      apply(s, { type: 'move', seat: 0, iids: two, to: 'library', where: 'bottom' }),
    ).toThrow(TableError);
  });
});

describe('apply', () => {
  it('never mutates the state it is given', () => {
    const s = playing();
    const frozen = JSON.stringify(s);
    const card = p0(s).zones.hand[0];
    apply(s, { type: 'move', seat: 0, iids: [card], to: 'battlefield' });
    apply(s, { type: 'draw', seat: 0, count: 3 });
    expect(JSON.stringify(s)).toBe(frozen);
  });

  it('keeps untouched cards identical so React can skip them', () => {
    const s = playing();
    const [a, b] = p0(s).zones.hand;
    const next = apply(s, { type: 'move', seat: 0, iids: [a], to: 'battlefield' });
    expect(next.cards[b]).toBe(s.cards[b]);
    expect(next.cards[a]).not.toBe(s.cards[a]);
  });

  it('draws from the top and stops at an empty library', () => {
    let s = playing();
    const top = p0(s).zones.library.slice(0, 2);
    s = apply(s, { type: 'draw', seat: 0, count: 2 });
    expect(p0(s).zones.hand.slice(-2)).toEqual(top);
    s = apply(s, { type: 'draw', seat: 0, count: 500 });
    expect(p0(s).zones.library).toHaveLength(0);
    expect(p0(s).zones.hand).toHaveLength(99);
  });

  it('puts several cards on top in the order given', () => {
    let s = playing();
    const [a, b] = p0(s).zones.hand;
    s = apply(s, { type: 'move', seat: 0, iids: [a, b], to: 'library', where: 'top' });
    expect(p0(s).zones.library.slice(0, 2)).toEqual([a, b]);
  });

  it('a card leaving the battlefield is untapped, unflipped and loses counters', () => {
    let s = playing();
    const card = p0(s).zones.hand[0];
    s = apply(s, { type: 'move', seat: 0, iids: [card], to: 'battlefield' });
    s = apply(s, { type: 'tap', seat: 0, iids: [card], tapped: true });
    s = apply(s, { type: 'counter', seat: 0, iid: card, kind: '+1/+1', delta: 2 });
    s = apply(s, { type: 'flip', seat: 0, iid: card, faceDown: true });
    s = apply(s, { type: 'move', seat: 0, iids: [card], to: 'graveyard' });
    const c = s.cards[card];
    expect(c).toMatchObject({ tapped: false, faceDown: false, counters: {}, pos: null });
    expect(locate(s, card)?.zone).toBe('graveyard');
  });

  it('counters go away at zero', () => {
    let s = playing();
    const card = p0(s).zones.hand[0];
    s = apply(s, { type: 'move', seat: 0, iids: [card], to: 'battlefield' });
    s = apply(s, { type: 'counter', seat: 0, iid: card, kind: 'charge', delta: 1 });
    s = apply(s, { type: 'counter', seat: 0, iid: card, kind: 'charge', delta: -1 });
    expect(s.cards[card].counters).toEqual({});
  });

  it('tokens stop existing when they leave the battlefield', () => {
    let s = playing();
    s = apply(s, { type: 'token_create', seat: 0, def: customTokenDef({ name: 'Soldier', power: '1', toughness: '1' }), count: 3 });
    const tokens = p0(s).zones.battlefield.filter((id) => s.cards[id].isToken);
    expect(tokens).toHaveLength(3);
    s = apply(s, { type: 'move', seat: 0, iids: [tokens[0]], to: 'graveyard' });
    expect(s.cards[tokens[0]]).toBeUndefined();
    expect(p0(s).zones.graveyard).toHaveLength(0);
  });

  it('copies a card on the battlefield as a token', () => {
    let s = playing();
    const card = p0(s).zones.hand[0];
    s = apply(s, { type: 'move', seat: 0, iids: [card], to: 'battlefield' });
    s = apply(s, { type: 'copy', seat: 0, iid: card });
    const copy = p0(s).zones.battlefield.find((id) => id !== card)!;
    expect(s.cards[copy]).toMatchObject({ defId: s.cards[card].defId, isToken: true });
  });

  it('counts commander casts for tax', () => {
    let s = playing();
    const cmd = p0(s).zones.command[0];
    const defId = s.cards[cmd].defId;
    expect(commanderTax(s, 0, defId)).toBe(0);
    s = apply(s, { type: 'move', seat: 0, iids: [cmd], to: 'battlefield' });
    expect(commanderTax(s, 0, defId)).toBe(2);
    s = apply(s, { type: 'move', seat: 0, iids: [cmd], to: 'command' });
    s = apply(s, { type: 'move', seat: 0, iids: [cmd], to: 'battlefield' });
    expect(commanderTax(s, 0, defId)).toBe(4);
  });

  it('attaches and drops attachments when the host leaves', () => {
    let s = playing();
    const [host, aura] = p0(s).zones.hand;
    s = apply(s, { type: 'move', seat: 0, iids: [host, aura], to: 'battlefield' });
    s = apply(s, { type: 'attach', seat: 0, iid: aura, to: host });
    expect(s.cards[aura].attachedTo).toBe(host);
    s = apply(s, { type: 'move', seat: 0, iids: [host], to: 'exile' });
    expect(s.cards[aura].attachedTo).toBeNull();
    expect(locate(s, aura)?.zone).toBe('battlefield');
  });

  it('transforms only double-faced cards', () => {
    let s = playing();
    s = apply(s, { type: 'draw', seat: 0, count: 92 });
    const hand = p0(s).zones.hand;
    const delver = hand.find((id) => s.cards[id].defId === 'Delver')!;
    const bear = hand.find((id) => s.cards[id].defId === 'Bear')!;
    s = apply(s, { type: 'move', seat: 0, iids: [delver, bear], to: 'battlefield' });
    s = apply(s, { type: 'transform', seat: 0, iid: delver });
    expect(s.cards[delver].faceIndex).toBe(1);
    expect(() => apply(s, { type: 'transform', seat: 0, iid: bear })).toThrow(TableError);
  });

  it('piles basic lands instead of spreading them', () => {
    let s = playing();
    s = apply(s, { type: 'draw', seat: 0, count: 92 });
    const forests = p0(s).zones.hand.filter((id) => s.cards[id].defId === 'Forest').slice(0, 3);
    s = apply(s, { type: 'move', seat: 0, iids: forests, to: 'battlefield' });
    const ys = forests.map((id) => s.cards[id].pos!.y);
    const xs = forests.map((id) => s.cards[id].pos!.x);
    expect(new Set(ys).size).toBe(1);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(0.05);
  });

  it('next turn untaps, draws and counts the turn', () => {
    let s = playing();
    const card = p0(s).zones.hand[0];
    s = apply(s, { type: 'move', seat: 0, iids: [card], to: 'battlefield' });
    s = apply(s, { type: 'tap', seat: 0, iids: [card], tapped: true });
    const handBefore = p0(s).zones.hand.length;
    s = apply(s, { type: 'next_turn', seat: 0 });
    expect(s.turn).toBe(2);
    expect(s.cards[card].tapped).toBe(false);
    expect(p0(s).zones.hand).toHaveLength(handBefore + 1);
  });

  it('rejects a shuffle that is not a reordering of the library', () => {
    const s = playing();
    const lib = p0(s).zones.library;
    expect(() => apply(s, { type: 'shuffle', seat: 0, order: lib.slice(1) })).toThrow(TableError);
    expect(() =>
      apply(s, { type: 'shuffle', seat: 0, order: [lib[0], ...lib.slice(0, -1)] }),
    ).toThrow(TableError);
  });

  it('rejects unknown cards', () => {
    const s = playing();
    expect(() => apply(s, { type: 'tap', seat: 0, iids: ['nope'], tapped: true })).toThrow(TableError);
  });
});

describe('replay', () => {
  it('rebuilds the same table from the same events (undo, reconnect)', () => {
    const rng = seeded(11);
    const t0 = createTable([{ name: 'Gabo', deck }]);
    const events: TableEvent[] = [...startEvents(t0, rng)];
    let s = replay(t0, events);
    const push = (e: TableEvent | null) => {
      if (!e) return;
      events.push(e);
      s = apply(s, e);
    };
    push({ type: 'keep', seat: 0 });
    push({ type: 'move', seat: 0, iids: [p0(s).zones.hand[0]], to: 'battlefield' });
    push(shuffleEvent(s, 0, rng));
    push(discardRandomEvent(s, 0, rng));
    push({ type: 'mill', seat: 0, count: 4 });
    expect(replay(t0, events)).toEqual(s);
  });
});

describe('helpers', () => {
  it('shuffled keeps every item', () => {
    const list = Array.from({ length: 50 }, (_, i) => i);
    expect([...shuffled(list, seeded(9))].sort((a, b) => a - b)).toEqual(list);
  });

  it('snapPosition lands on a row', () => {
    expect(snapPosition({ x: 0.33, y: 0.25 }).y).toBe(0.215);
  });

  it('describes moves with card names', () => {
    const s = playing();
    const card = p0(s).zones.hand[0];
    const line = describeEvent(s, { type: 'move', seat: 0, iids: [card], to: 'battlefield' });
    expect(line).toBe(`Played ${s.defs[s.cards[card].defId].name}`);
  });
});
