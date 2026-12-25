/**
 * Where the cards are drawn (components/table/fieldLayout.ts) and what the camera frames (tableLayout.ts
 * battlefieldBox): Gabo, 2026-12-24, "too small and too far apart when on different lines", land stacks
 * "should go downwards not sideways", a tapped one to the side so the others can still be tapped.
 */
import { apply, createTable, type CardDef, type TableState } from '@/game';
import { arrangeField, BAND_GAP, cardPoints, dropPosition, type Field, type FieldView, LINE_GAP, PHONE_VIEW, PILE_SHOWN, PILE_STEP, STEP } from '@/components/table/fieldLayout';
import { battlefieldBox, CARD_H, CARD_W, cardsBox, layoutTable } from '@/components/table/tableLayout';

const def = (id: string, typeLine: string): CardDef => ({ id, name: id, typeLine, oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: [] });
const DEFS: [string, string][] = [['Bear', 'Creature — Bear'], ['Blade', 'Artifact — Equipment'], ['Rock', 'Artifact'], ['Forest', 'Basic Land — Forest'], ['Island', 'Basic Land — Island'], ['Tower', 'Land']];

function table(): TableState {
  const deck = { deckId: 'd', name: 'd', commanders: [], library: DEFS.map(([n, t]) => ({ def: def(n, t), quantity: 14 })) };
  let t = createTable([{ name: 'Gabo', deck }, { name: 'Ana', deck: { ...deck, deckId: 'e' } }]);
  t = { ...t, phase: 'playing', turn: 1 };
  for (const seat of [0, 1]) t = apply(t, { type: 'draw', seat, count: 14 * DEFS.length });
  return t;
}
/** Puts `n` of a card onto a player's battlefield, one at a time as in a game. */
function put(t: TableState, name: string, n: number, seat = 0): { t: TableState; ids: string[] } {
  const ids = t.players[seat].zones.hand.filter((i) => t.cards[i].defId === name).slice(0, n);
  for (const id of ids) t = apply(t, { type: 'move', seat, iids: [id], to: 'battlefield' });
  return { t, ids };
}
const build = (what: [string, number][], seat = 0) => {
  let t = table();
  const by: Record<string, string[]> = {};
  for (const [name, n] of what) { const r = put(t, name, n, seat); t = r.t; by[name] = r.ids; }
  return { t, by };
};
const tap = (t: TableState, ids: string[], tapped = true, seat = 0) => apply(t, { type: 'tap', seat, iids: ids, tapped });

const layout = layoutTable([0, 1], 0);
const mine = layout.mats.find((m) => m.seat === 0)!;
const theirs = layout.mats.find((m) => m.seat === 1)!;
const SMALL: FieldView = { width: 320, height: 326, maxCard: 92 };
const points = (t: TableState, view = PHONE_VIEW, mat = mine) => cardPoints(battlefieldBox(t, mat, view), view);
const cardsPerLine = (f: Field) => f.lines.map((l) => l.slots.length);

/** No drawn card overlaps another, except inside a pile. */
function clear(t: TableState, f: Field, own: (id: string) => string) {
  const r = f.order.map((id) => {
    const s = f.spots.get(id)!;
    const [w, h] = t.cards[id].tapped ? [CARD_H, CARD_W] : [CARD_W, CARD_H];
    const cx = s.x + CARD_W / 2; const cy = s.y + CARD_H / 2;
    return { id, x0: cx - w / 2, x1: cx + w / 2, y0: cy - h / 2, y1: cy + h / 2 };
  });
  for (const a of r) for (const b of r) {
    if (a.id >= b.id || own(a.id) === own(b.id)) continue;
    const over = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 1;
    expect([a.id, b.id, over]).toEqual([a.id, b.id, false]);
  }
}

describe('the lines', () => {
  it('creatures above lands with a small gap, and an empty middle line takes no room', () => {
    const { t, by } = build([['Bear', 1], ['Forest', 1]]);
    const f = arrangeField(t, mine);
    const gap = f.spots.get(by.Forest[0])!.y - (f.spots.get(by.Bear[0])!.y + CARD_H);
    expect(gap).toBeCloseTo(BAND_GAP, 3);
    expect(gap).toBeLessThan(CARD_H * 0.2); // it was more than a whole card
    const rock = put(t, 'Rock', 1);
    const g = arrangeField(rock.t, mine);
    const y = (id: string) => g.spots.get(id)!.y;
    expect(y(by.Bear[0])).toBeLessThan(y(rock.ids[0]));
    expect(y(rock.ids[0])).toBeLessThan(y(by.Forest[0]));
    // The creatures stay where they were when a line comes in under them.
    expect(y(by.Bear[0])).toBeCloseTo(f.spots.get(by.Bear[0])!.y, 3);
  });

  it("another player's side is the other way up: their lands at the far edge, creatures toward the middle", () => {
    const { t, by } = build([['Bear', 2], ['Rock', 1], ['Forest', 3]], 1);
    const f = arrangeField(t, theirs);
    const y = (id: string) => f.spots.get(id)!.y;
    expect(y(by.Forest[0])).toBeLessThan(y(by.Rock[0]));
    expect(y(by.Rock[0])).toBeLessThan(y(by.Bear[0]));
  });

  it('a long line wraps on a phone held upright, and stays one line on a wide screen', () => {
    const { t } = build([['Bear', 8]]);
    const f = arrangeField(t, mine);
    expect(f.lines.length).toBeGreaterThan(1);
    expect(Math.max(...cardsPerLine(f))).toBeLessThanOrEqual(5);
    expect(f.lines[1].cy - f.lines[0].cy).toBeCloseTo(CARD_H + LINE_GAP, 3);
    expect(cardsPerLine(arrangeField(t, mine, { width: 620, height: 180, maxCard: 92 }))).toEqual([8]);
  });

  it('nothing overlaps, tapped or not, however full the board, and it stays on its mat', () => {
    const { t: t0, by } = build([['Bear', 14], ['Rock', 6], ['Forest', 6], ['Island', 5], ['Tower', 1]]);
    const t = tap(t0, [...by.Bear.slice(0, 1), by.Bear[4], ...by.Forest.slice(0, 2), ...by.Island]);
    for (const view of [PHONE_VIEW, SMALL, { width: 876, height: 600, maxCard: 150 }]) {
      const f = arrangeField(t, mine, view);
      clear(t, f, (id) => (['Forest', 'Island'].includes(t.cards[id].defId) ? t.cards[id].defId : id));
      expect(f.bounds!.y).toBeGreaterThanOrEqual(mine.y - 1);
      expect(f.bounds!.y + f.bounds!.height).toBeLessThanOrEqual(mine.y + mine.height + 1);
      expect(f.bounds!.x).toBeGreaterThanOrEqual(mine.x - 1);
    }
  });
});

describe('how big the cards come out, in points', () => {
  it('375 x 812: an early board near the cap, a mid board well over twice a fingertip, a busy one far above the old 30', () => {
    expect(points(build([['Forest', 3], ['Bear', 1]]).t)).toBeGreaterThanOrEqual(85);
    expect(points(build([['Forest', 3], ['Island', 2], ['Rock', 2], ['Bear', 4]]).t)).toBeGreaterThanOrEqual(65);
    expect(points(build([['Forest', 5], ['Island', 4], ['Tower', 1], ['Rock', 4], ['Bear', 9]]).t)).toBeGreaterThanOrEqual(44);
  });

  it('320 x 568: tapped piles slide partly behind the untapped ones rather than shrink every card, and still show enough to tap', () => {
    const { t: t0, by } = build([['Tower', 1], ['Forest', 4], ['Island', 2], ['Rock', 2], ['Bear', 3]]);
    const t = tap(t0, [...by.Forest.slice(0, 2), by.Island[0]]);
    expect(points(t, SMALL)).toBeGreaterThanOrEqual(55);
    const f = arrangeField(t, mine, SMALL);
    const up = f.spots.get(by.Island[1])!; const turned = f.spots.get(by.Island[0])!;
    const shows = turned.x + CARD_W / 2 + CARD_H / 2 - (up.x + CARD_W);
    expect(shows).toBeGreaterThan(CARD_W * 0.6);
    // The untapped one lies in front.
    expect(f.order.indexOf(by.Island[1])).toBeGreaterThan(f.order.indexOf(by.Island[0]));
  });

  it('two cards never fill the screen', () => {
    expect(points(build([['Bear', 1]]).t)).toBeLessThanOrEqual(PHONE_VIEW.maxCard + 0.01);
    expect(points(table(), SMALL)).toBeLessThanOrEqual(SMALL.maxCard + 0.01);
  });
});

describe('land piles', () => {
  it('fan downward, each title showing, the count on the front one; no more than a few drawn', () => {
    const { t, by } = build([['Forest', 3]]);
    const s = by.Forest.map((id) => arrangeField(t, mine).spots.get(id)!);
    expect(new Set(s.map((p) => p.x)).size).toBe(1);
    expect(s[1].y - s[0].y).toBeCloseTo(PILE_STEP, 3);
    expect(s[2].y - s[1].y).toBeCloseTo(PILE_STEP, 3);
    expect(s.map((p) => p.count)).toEqual([undefined, undefined, 3]);
    const many = arrangeField(build([['Forest', 9]]).t, mine);
    expect(many.spots.size).toBe(PILE_SHOWN);
    expect([...many.spots.values()].pop()!.count).toBe(9);
  });

  it('a tapped copy goes to its own pile beside it, so an untapped one is always in front', () => {
    const { t: t0, by } = build([['Forest', 4]]);
    const front = (t: TableState) => { const f = arrangeField(t, mine); return f.order.filter((id) => !t.cards[id].tapped).pop()!; };
    let t = t0;
    for (let left = 3; left >= 0; left--) {
      t = tap(t, [front(t)]);
      const f = arrangeField(t, mine);
      const up = f.order.filter((id) => !t.cards[id].tapped);
      const turned = f.order.filter((id) => t.cards[id].tapped);
      expect([up.length, turned.length > 0]).toEqual([left, true]);
      if (left > 1) expect(f.spots.get(up[up.length - 1])!.count).toBe(left);
      if (left < 3) expect(f.spots.get(turned[turned.length - 1])!.count).toBe(4 - left);
      if (left) {
        const right = f.spots.get(up[0])!.x + CARD_W;
        for (const id of turned) expect(f.spots.get(id)!.x + CARD_W / 2 - CARD_H / 2).toBeGreaterThan(right);
      }
    }
    // Untapping one brings it back to the pile.
    t = tap(t, [by.Forest[0]], false);
    expect(arrangeField(t, mine).order.filter((id) => !t.cards[id].tapped)).toEqual([by.Forest[0]]);
  });

  it('different lands, a land with a counter and a dragged-out copy are not in the pile', () => {
    const { t: t0, by } = build([['Forest', 3], ['Island', 1]]);
    let t = apply(t0, { type: 'counter', seat: 0, iid: by.Forest[0], kind: 'charge', delta: 1 });
    expect(arrangeField(t, mine).lines[0].slots).toHaveLength(3);
    // Dragged to the far left of the line, beside the others.
    t = t0;
    const f = arrangeField(t, mine);
    const pos = dropPosition(t, f, mine, by.Forest[1], { x: mine.x + 200, y: f.lines[0].cy });
    t = apply(t, { type: 'arrange', seat: 0, iid: by.Forest[1], pos });
    const g = arrangeField(t, mine);
    expect(g.lines[0].slots).toHaveLength(3);
    expect(g.lines[0].slots[0].ids).toEqual([by.Forest[1]]);
    // And dropped on them again, it joins them.
    const pile = g.lines[0].slots.find((s) => s.ids.length === 2)!;
    t = apply(t, { type: 'arrange', seat: 0, iid: by.Forest[1], pos: dropPosition(t, g, mine, by.Forest[1], { x: pile.x, y: g.lines[0].cy }) });
    expect(arrangeField(t, mine).lines[0].slots).toHaveLength(2);
  });

  it('dragged out right beside its pile it still comes apart', () => {
    const { t: t0, by } = build([['Forest', 4], ['Island', 1]]);
    const f = arrangeField(t0, mine);
    const pile = f.lines[0].slots.find((s) => s.ids.length === 4)!;
    const t = apply(t0, { type: 'arrange', seat: 0, iid: by.Forest[3], pos: dropPosition(t0, f, mine, by.Forest[3], { x: pile.x + STEP * 0.6, y: f.lines[0].cy }) });
    expect(arrangeField(t, mine).lines[0].slots.map((s) => s.ids.length).sort()).toEqual([1, 1, 3]);
  });
});

describe('dropping a card', () => {
  it('goes between its neighbours on the line under the finger, on both sides of the table', () => {
    const { t, by } = build([['Bear', 4], ['Rock', 1]]);
    const f = arrangeField(t, mine);
    const line = f.lines.find((l) => l.band === 0)!;
    const ids = line.slots.map((s) => s.ids[0]);
    const between = { x: (line.slots[0].x + line.slots[1].x) / 2, y: line.cy };
    const moved = apply(t, { type: 'arrange', seat: 0, iid: ids[3], pos: dropPosition(t, f, mine, ids[3], between) });
    expect(arrangeField(moved, mine).lines.find((l) => l.band === 0)!.slots.map((s) => s.ids[0])).toEqual([ids[0], ids[3], ids[1], ids[2]]);
    // The artifact pulled well above the creatures' line, or onto it, joins them.
    const up = apply(t, { type: 'arrange', seat: 0, iid: by.Rock[0], pos: dropPosition(t, f, mine, by.Rock[0], { x: line.slots[0].x, y: line.cy }) });
    expect(new Set(arrangeField(up, mine).lines.map((l) => l.band))).toEqual(new Set([0]));
  });
});

describe('what the camera frames', () => {
  it('everything drawn is inside, tapped cards at their turned size', () => {
    const { t: t0, by } = build([['Bear', 5], ['Forest', 3]]);
    const t = tap(t0, [by.Bear[4], by.Forest[0]]);
    const box = battlefieldBox(t, mine);
    for (const [id, s] of arrangeField(t, mine).spots) {
      const over = t.cards[id].tapped ? (CARD_H - CARD_W) / 2 : 0;
      expect(s.x - over).toBeGreaterThan(box.x);
      expect(s.x + CARD_W + over).toBeLessThan(box.x + box.width);
      expect(s.y).toBeGreaterThan(box.y);
      expect(s.y + CARD_H).toBeLessThan(box.y + box.height);
    }
  });

  it('attachments peek up on my mat and down on a mirrored one', () => {
    for (const [seat, mat] of [[0, mine], [1, theirs]] as const) {
      const { t, by } = build([['Bear', 1], ['Blade', 1]], seat);
      const on = apply(t, { type: 'attach', seat, iid: by.Blade[0], to: by.Bear[0] });
      const f = arrangeField(on, mat);
      const y = f.spots.get(by.Bear[0])!.y;
      expect(f.spots.has(by.Blade[0])).toBe(false);
      if (mat.mirrored) expect(f.bounds!.y + f.bounds!.height).toBeCloseTo(y + CARD_H + CARD_W * 0.3, 3);
      else expect(f.bounds!.y).toBeCloseTo(y - CARD_W * 0.3, 3);
    }
  });

  it("a question's cards: a box around them on any mat, none when they are not on a battlefield", () => {
    const { t, by } = build([['Bear', 3]]);
    const r = put(t, 'Bear', 1, 1);
    const box = cardsBox(r.t, layout.mats, [by.Bear[0], r.ids[0]])!;
    expect(box.y).toBeLessThan(arrangeField(r.t, theirs).spots.get(r.ids[0])!.y);
    expect(box.y + box.height).toBeGreaterThan(arrangeField(r.t, mine).spots.get(by.Bear[0])!.y + CARD_H);
    expect(cardsBox(t, layout.mats, [t.players[0].zones.hand[0]])).toBeNull();
  });
});
