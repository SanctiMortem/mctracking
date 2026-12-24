/**
 * The camera's "your board" frame (components/table/tableLayout.ts battlefieldBox): the cards actually on
 * the battlefield, not the whole mat.
 */
import { apply, CARD_HEIGHT, createTable, type CardDef, type TableState } from '@/game';
import { battlefieldBox, CARD_H, CARD_H_FRAC, CARD_W, cardOrigin, layoutTable, MAT_W } from '@/components/table/tableLayout';

function def(id: string, typeLine: string): CardDef {
  return { id, name: id, typeLine, oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: [] };
}

function table(): TableState {
  const deck = { deckId: 'd', name: 'd', commanders: [], library: [{ def: def('Bear', 'Creature — Bear'), quantity: 12 }, { def: def('Blade', 'Artifact — Equipment'), quantity: 2 }] };
  let t = createTable([{ name: 'Gabo', deck }, { name: 'Ana', deck: { ...deck, deckId: 'e' } }]);
  t = { ...t, phase: 'playing', turn: 1 };
  for (const seat of [0, 1]) t = apply(t, { type: 'draw', seat, count: 14 });
  return t;
}
const bears = (t: TableState, n: number, seat = 0) => t.players[seat].zones.hand.filter((i) => t.cards[i].defId === 'Bear').slice(0, n);

const layout = layoutTable([0, 1], 0);
const mine = layout.mats.find((m) => m.seat === 0)!;
const theirs = layout.mats.find((m) => m.seat === 1)!;

describe('battlefieldBox', () => {
  it('uses the same card height as the placement rules', () => {
    expect(CARD_H_FRAC).toBeCloseTo(CARD_HEIGHT, 6);
  });

  it('an empty battlefield frames the middle of the mat, not all of it', () => {
    const b = battlefieldBox(table(), mine);
    expect(b.width).toBeCloseTo(0.6 * MAT_W, 3);
    expect(b.x).toBeGreaterThan(mine.x);
    expect(b.x + b.width).toBeLessThan(mine.x + mine.width);
  });

  it('one card: at least five cards wide, centred on it', () => {
    let t = table();
    const [b] = bears(t, 1);
    t = apply(t, { type: 'move', seat: 0, iids: [b], to: 'battlefield' });
    const box = battlefieldBox(t, mine);
    expect(box.width).toBeCloseTo(CARD_W * 5, 3);
    expect(box.height).toBeCloseTo(CARD_H * 2.2, 3);
    const o = cardOrigin(mine, t.cards[b].pos!);
    expect(box.x + box.width / 2).toBeCloseTo(o.x + CARD_W / 2, 3);
    expect(box.y + box.height / 2).toBeCloseTo(o.y + CARD_H / 2, 3);
  });

  it('many cards: everything inside, with a sliver of margin at the sides (wide rows make cards small on a phone), and narrower than the mat early on', () => {
    let t = table();
    const ids = bears(t, 5);
    t = apply(t, { type: 'move', seat: 0, iids: ids, to: 'battlefield' });
    const box = battlefieldBox(t, mine);
    for (const id of ids) {
      const o = cardOrigin(mine, t.cards[id].pos!);
      expect(o.x).toBeGreaterThanOrEqual(box.x + CARD_W * 0.15 - 0.01);
      expect(o.x + CARD_W).toBeLessThanOrEqual(box.x + box.width - CARD_W * 0.15 + 0.01);
    }
    expect(box.width).toBeLessThan(mine.width);
    expect(box.height).toBeLessThan(mine.height / 2);
  });

  it('a tapped card counts at its turned size', () => {
    let t = table();
    const ids = bears(t, 6);
    t = apply(t, { type: 'move', seat: 0, iids: ids, to: 'battlefield' });
    const before = battlefieldBox(t, mine);
    // The sixth card sits on the far right (centre, right, left, right, left, right): when it turns, the
    // frame widens on that side by the difference.
    t = apply(t, { type: 'tap', seat: 0, iids: [ids[5]], tapped: true });
    const after = battlefieldBox(t, mine);
    expect(after.x + after.width - (before.x + before.width)).toBeCloseTo((CARD_H - CARD_W) / 2, 3);
  });

  it('attachments peek up on my mat and down on a mirrored one', () => {
    let t = table();
    const [b] = bears(t, 1);
    const [blade] = t.players[0].zones.hand.filter((i) => t.cards[i].defId === 'Blade');
    t = apply(t, { type: 'move', seat: 0, iids: [b, blade], to: 'battlefield' });
    t = apply(t, { type: 'attach', seat: 0, iid: blade, to: b });
    const box = battlefieldBox(t, mine);
    const o = cardOrigin(mine, t.cards[b].pos!);
    expect(box.y).toBeLessThanOrEqual(o.y - CARD_W * 0.3 - CARD_W / 2 + 0.01);

    const [hb] = bears(t, 1, 1);
    const [hblade] = t.players[1].zones.hand.filter((i) => t.cards[i].defId === 'Blade');
    t = apply(t, { type: 'move', seat: 1, iids: [hb, hblade], to: 'battlefield' });
    t = apply(t, { type: 'attach', seat: 1, iid: hblade, to: hb });
    const theirBox = battlefieldBox(t, theirs);
    const ho = cardOrigin(theirs, t.cards[hb].pos!);
    expect(theirBox.y + theirBox.height).toBeGreaterThanOrEqual(ho.y + CARD_H + CARD_W * 0.3 + CARD_W / 2 - 0.01);
    // Inside their own mat.
    expect(theirBox.y).toBeGreaterThanOrEqual(theirs.y - CARD_W);
  });
});
