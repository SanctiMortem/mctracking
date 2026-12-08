/**
 * Where permanents land on the battlefield (game/layout.ts): three home lines in the middle of the mat
 * (creatures, other permanents, lands), each filled from the centre outward with a fixed gap; overflow
 * lines above and below; piles for the same land and identical tokens; face-down cards never give away
 * their type; nothing on the battlefield is moved by a newcomer.
 */
import {
  apply,
  autoPlace,
  CARD_WIDTH,
  CENTER_X,
  COL_STEP,
  createTable,
  replay,
  ROWS,
  slotX,
  snapPosition,
  type CardDef,
  type TableEvent,
  type TableState,
} from '@/game';

function def(id: string, typeLine: string): CardDef {
  return { id, name: id, typeLine, oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: [] };
}

const BEAR = def('Bear', 'Creature — Bear');
const deck = {
  deckId: 'd1',
  name: 'Layout deck',
  commanders: [],
  library: [
    { def: BEAR, quantity: 20 },
    { def: def('Ogre', 'Creature — Ogre'), quantity: 5 },
    { def: def('Relic', 'Artifact'), quantity: 10 },
    { def: def('Shrine', 'Enchantment'), quantity: 2 },
    { def: def('Walker', 'Legendary Planeswalker — Test'), quantity: 1 },
    { def: def('Blade', 'Artifact — Equipment'), quantity: 2 },
    { def: def('Forest', 'Basic Land — Forest'), quantity: 32 },
    { def: def('Island', 'Basic Land — Island'), quantity: 5 },
    { def: def('Golem', 'Artifact Creature — Golem'), quantity: 2 },
  ],
};

/** A table whose seat 0 holds every card in hand (no shuffle: the order is the deck's). */
function table(seats = 1): TableState {
  let t = createTable(Array.from({ length: seats }, (_, i) => ({ name: ['Gabo', 'Ana'][i], deck: { ...deck, deckId: `d${i}` } })));
  t = { ...t, phase: 'playing', turn: 1 };
  for (let i = 0; i < seats; i++) t = apply(t, { type: 'draw', seat: i, count: t.players[i].zones.library.length });
  return t;
}

const inHand = (t: TableState, name: string, n = 1, seat = 0) => t.players[seat].zones.hand.filter((i) => t.cards[i].defId === name).slice(0, n);
const play = (t: TableState, iids: string[], seat = 0, extra: Partial<Extract<TableEvent, { type: 'move' }>> = {}) => apply(t, { type: 'move', seat, iids, to: 'battlefield', ...extra });
const pos = (t: TableState, iid: string) => t.cards[iid].pos!;

describe('home lines from the centre', () => {
  it('the first creature, artifact and land each take the centre slot of rows 1, 2 and 3', () => {
    let t = table();
    const [bear] = inHand(t, 'Bear');
    const [relic] = inHand(t, 'Relic');
    const [forest] = inHand(t, 'Forest');
    t = play(t, [bear, relic, forest]);
    expect(pos(t, bear)).toEqual({ x: CENTER_X, y: ROWS[1] });
    expect(pos(t, relic)).toEqual({ x: CENTER_X, y: ROWS[2] });
    expect(pos(t, forest)).toEqual({ x: CENTER_X, y: ROWS[3] });
  });

  it('next ones go right, then left, with a fixed gap', () => {
    let t = table();
    const bears = inHand(t, 'Bear', 3);
    t = play(t, bears);
    expect(bears.map((b) => pos(t, b).x)).toEqual([CENTER_X, slotX(1), slotX(2)]);
    expect(slotX(1) - CENTER_X).toBeCloseTo(COL_STEP, 4);
    expect(CENTER_X - slotX(2)).toBeCloseTo(COL_STEP, 4);
    // Room for a card and a gap, so a tapped neighbour still fits.
    expect(COL_STEP).toBeGreaterThan(CARD_WIDTH);
  });

  it('planeswalkers and unattached Equipment go to the middle line; artifact creatures to the creature line', () => {
    let t = table();
    const [walker] = inHand(t, 'Walker');
    const [blade] = inHand(t, 'Blade');
    const [golem] = inHand(t, 'Golem');
    t = play(t, [walker, blade, golem]);
    expect(pos(t, walker).y).toBe(ROWS[2]);
    expect(pos(t, blade).y).toBe(ROWS[2]);
    expect(pos(t, golem).y).toBe(ROWS[1]);
  });

  it('twelve creatures: nine in the creature line, then the line above', () => {
    let t = table();
    const bears = inHand(t, 'Bear', 12);
    t = play(t, bears);
    expect(bears.filter((b) => pos(t, b).y === ROWS[1])).toHaveLength(9);
    expect(bears.filter((b) => pos(t, b).y === ROWS[0])).toHaveLength(3);
    expect(new Set(bears.map((b) => `${pos(t, b).x},${pos(t, b).y}`)).size).toBe(12);
  });

  it('a full board still places every card inside the mat', () => {
    let t = table();
    const bears = inHand(t, 'Bear', 20);
    t = play(t, bears);
    const ogres = inHand(t, 'Ogre', 5);
    t = play(t, ogres);
    for (const iid of [...bears, ...ogres]) {
      expect(pos(t, iid).x).toBeGreaterThanOrEqual(0);
      expect(pos(t, iid).x).toBeLessThanOrEqual(1 - CARD_WIDTH);
    }
  });
});

describe('free slots', () => {
  it('a card dragged by hand keeps its spot and blocks that slot', () => {
    let t = table();
    const [first, second] = inHand(t, 'Bear', 2);
    t = play(t, [first], 0, { positions: [{ x: CENTER_X + 0.01, y: ROWS[1] }] });
    t = play(t, [second]);
    expect(pos(t, first)).toEqual({ x: CENTER_X + 0.01, y: ROWS[1] });
    expect(pos(t, second)).toEqual({ x: slotX(1), y: ROWS[1] });
  });

  it('when the centre card leaves, the next creature takes the centre', () => {
    let t = table();
    const [a, b, c] = inHand(t, 'Bear', 3);
    t = play(t, [a, b]);
    t = apply(t, { type: 'move', seat: 0, iids: [a], to: 'graveyard' });
    t = play(t, [c]);
    expect(pos(t, c)).toEqual({ x: CENTER_X, y: ROWS[1] });
    expect(pos(t, b).x).toBe(slotX(1));
  });

  it('a newcomer never moves what is already there', () => {
    let t = table();
    const bears = inHand(t, 'Bear', 5);
    t = play(t, bears.slice(0, 4));
    const before = bears.slice(0, 4).map((b) => pos(t, b));
    t = play(t, [bears[4]]);
    expect(bears.slice(0, 4).map((b) => pos(t, b))).toEqual(before);
  });

  it('a phased-out permanent keeps its slot', () => {
    let t = table();
    const [a, b] = inHand(t, 'Bear', 2);
    t = play(t, [a]);
    // Phased out (702.26): the engine keeps it in the seat's `phased` list, with its position.
    const zones = t.players[0].zones;
    t = { ...t, players: [{ ...t.players[0], zones: { ...zones, battlefield: zones.battlefield.filter((x) => x !== a), phased: [a] } }] };
    expect(autoPlace(t, 0, 'Bear')).not.toEqual({ x: CENTER_X, y: ROWS[1] });
    t = play(t, [b]);
    expect(pos(t, b)).toEqual({ x: slotX(1), y: ROWS[1] });
  });
});

describe('piles', () => {
  it('thirty Forests make one pile no wider than three offsets', () => {
    let t = table();
    const forests = inHand(t, 'Forest', 30);
    t = play(t, forests);
    const xs = forests.map((f) => pos(t, f).x);
    expect(new Set(forests.map((f) => pos(t, f).y))).toEqual(new Set([ROWS[3]]));
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(0.0301);
    // A different land gets its own slot beside the pile.
    const [island] = inHand(t, 'Island');
    t = play(t, [island]);
    expect(pos(t, island)).toEqual({ x: slotX(1), y: ROWS[3] });
  });

  it('five identical tokens share one slot, at distinct offsets; five different tokens take five slots', () => {
    let t = table();
    t = apply(t, { type: 'token_create', seat: 0, def: def('Soldier', 'Token Creature — Soldier'), count: 5 });
    const soldiers = t.players[0].zones.battlefield.filter((i) => t.cards[i].defId === 'Soldier');
    expect(soldiers).toHaveLength(5);
    const ps = soldiers.map((s) => pos(t, s));
    expect(new Set(ps.map((p) => p.y))).toEqual(new Set([ROWS[1]]));
    expect(Math.max(...ps.map((p) => p.x)) - Math.min(...ps.map((p) => p.x))).toBeLessThanOrEqual(0.0301);

    let u = table();
    for (const n of ['A', 'B', 'C', 'D', 'E']) u = apply(u, { type: 'token_create', seat: 0, def: def(`Token ${n}`, 'Token Creature — Spirit'), count: 1 });
    const xs = u.players[0].zones.battlefield.map((i) => pos(u, i).x);
    expect(xs).toEqual([0, 1, 2, 3, 4].map(slotX));
  });
});

describe('hidden information', () => {
  it('a land put onto the battlefield face down goes to the creature line, not the land pile', () => {
    let t = table();
    const [forest, hidden] = inHand(t, 'Forest', 2);
    t = play(t, [forest]);
    t = play(t, [hidden], 0, { faceDown: true });
    expect(t.cards[hidden].faceDown).toBe(true);
    expect(pos(t, hidden)).toEqual({ x: CENTER_X, y: ROWS[1] });
  });
});

describe('attachments', () => {
  it('when the host leaves, each Equipment gets its own slot instead of the host\'s spot', () => {
    let t = table();
    const [bear] = inHand(t, 'Bear');
    const blades = inHand(t, 'Blade', 2);
    t = play(t, [bear, ...blades]);
    for (const b of blades) t = apply(t, { type: 'attach', seat: 0, iid: b, to: bear });
    t = apply(t, { type: 'move', seat: 0, iids: [bear], to: 'graveyard' });
    const [p1, p2] = blades.map((b) => pos(t, b));
    expect(p1.y).toBe(ROWS[2]);
    expect(p2.y).toBe(ROWS[2]);
    expect(p1.x).not.toBe(p2.x);
  });

  it('unattaching puts the Aura or Equipment in its line, not on top of the creature', () => {
    let t = table();
    const [bear] = inHand(t, 'Bear');
    const [blade] = inHand(t, 'Blade');
    t = play(t, [bear, blade]);
    t = apply(t, { type: 'attach', seat: 0, iid: blade, to: bear });
    t = apply(t, { type: 'attach', seat: 0, iid: blade, to: null });
    expect(pos(t, blade).y).toBe(ROWS[2]);
  });
});

describe('determinism and dragging', () => {
  it('replaying the same events gives the same positions', () => {
    const t0 = table();
    const events: TableEvent[] = [
      { type: 'move', seat: 0, iids: inHand(t0, 'Bear', 4), to: 'battlefield' },
      { type: 'move', seat: 0, iids: inHand(t0, 'Forest', 6), to: 'battlefield' },
      { type: 'token_create', seat: 0, def: def('Soldier', 'Token Creature — Soldier'), count: 3 },
    ];
    expect(replay(t0, events)).toEqual(replay(t0, events));
    const a = replay(t0, events);
    const b = events.reduce(apply, t0);
    expect(Object.fromEntries(Object.values(a.cards).map((c) => [c.iid, c.pos]))).toEqual(Object.fromEntries(Object.values(b.cards).map((c) => [c.iid, c.pos])));
  });

  it('a dragged card snaps to a row and to the slot grid', () => {
    expect(snapPosition({ x: 0.33, y: 0.22 }).y).toBe(ROWS[1]);
    // Between two lines a card rests a quarter of a line apart, so it can sit just above another.
    expect(snapPosition({ x: 0.33, y: 0.26 }).y).toBeCloseTo(ROWS[1] + (ROWS[2] - ROWS[1]) / 4, 4);
    expect(snapPosition({ x: 0.33, y: -1 }).y).toBe(ROWS[0]);
    expect(snapPosition({ x: 0.33, y: 9 }).y).toBe(ROWS[ROWS.length - 1]);
    expect(snapPosition({ x: CENTER_X + 0.004, y: 0.6 })).toEqual({ x: CENTER_X, y: ROWS[3] });
    expect(snapPosition({ x: slotX(1) - 0.003, y: 0.2 }).x).toBeCloseTo(slotX(1), 4);
    expect(snapPosition({ x: 2, y: 0.5 }).x).toBeLessThanOrEqual(1 - CARD_WIDTH);
  });
});
