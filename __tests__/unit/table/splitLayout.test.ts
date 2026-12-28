/**
 * The split table (Gabo, 2026-12-25): where the line between the boards goes, how long a dragged one holds, and which
 * opponent is drawn large when there are several.
 */
import { apply, createTable, type CardDef, type TableState } from '@/game';
import { fitTo, freeView, refit } from '@/components/table/cameraMath';
import { arrangeField } from '@/components/table/fieldLayout';
import { glanceFit, glanceOf } from '@/components/table/OpponentGlance';
import { AUTO_SHARE, autoShare, clampLine, holdLine, lineLimits, MIN_MINE, MIN_THEIRS, momentOf, nextLine, nextShown, releaseLine, ROOM_MINE, settleSize, type Shown, shownCause } from '@/components/table/splitLayout';
import { battlefieldBox, layoutTable, neededHeight } from '@/components/table/tableLayout';

jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));

const def = (id: string, typeLine: string): CardDef => ({ id, name: id, typeLine, oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: [] });
const DEFS = [def('Bear', 'Creature — Bear'), def('Forest', 'Basic Land — Forest'), def('Rock', 'Artifact')];

function table(n: number, active = 0): TableState {
  const names = ['Gabo', 'Ana', 'Beto', 'Caro'].slice(0, n);
  let t = createTable(names.map((name) => ({ name, deck: { deckId: name, name, commanders: [], library: DEFS.map((d) => ({ def: d, quantity: 14 })) } })));
  t = { ...t, phase: 'playing', turn: 1, activeSeat: active };
  for (const p of t.players) t = apply(t, { type: 'draw', seat: p.seat, count: 42 });
  return t;
}
function put(t: TableState, seat: number, name: string, n: number): TableState {
  for (const id of t.players[seat].zones.hand.filter((i) => t.cards[i].defId === name).slice(0, n)) t = apply(t, { type: 'move', seat, iids: [id], to: 'battlefield' });
  return t;
}
const turnOf = (t: TableState, seat: number, turn: number): TableState => ({ ...t, activeSeat: seat, turn });
/** Combat as the engine keeps it. */
const fight = (t: TableState, attackingSeat: number, defenders: number[]): TableState =>
  ({ ...t, rules: { overlay: { combat: { attackingSeat, attackers: defenders.map((defender, i) => ({ iid: t.players[attackingSeat].zones.battlefield[i] ?? `x${i}`, defender, blockedBy: [], blocked: false })), blockers: {}, struckFirst: [], damageSteps: 0 } } } } as unknown as TableState);

describe('the line', () => {
  it('gives the room to the board that matters now', () => {
    expect(AUTO_SHARE.mine).toBeLessThan(AUTO_SHARE.combat);
    expect(AUTO_SHARE.combat).toBeLessThan(AUTO_SHARE.theirs);
    expect(autoShare('mine', 560)).toBeCloseTo(0.4);
    expect(autoShare('theirs', 560)).toBeCloseTo(0.58);
  });

  it('a board already at full size gives the rest to the other', () => {
    // They have two creatures: 170 points is all they need, even on their turn.
    expect(autoShare('theirs', 560, { theirs: 170, mine: Infinity }) * 560).toBeCloseTo(170);
    // I have little: theirs takes more than its part, up to what it can use.
    expect(autoShare('mine', 560, { theirs: 400, mine: 200 }) * 560).toBeCloseTo(360);
    expect(autoShare('mine', 560, { theirs: 300, mine: 200 }) * 560).toBeCloseTo(300);
  });

  it('on a short table (the smallest phone with a question up) mine keeps room to tap, whatever the moment', () => {
    for (const m of ['mine', 'combat', 'theirs'] as const) expect(264 - autoShare(m, 264) * 264).toBeGreaterThanOrEqual(ROOM_MINE - 0.01);
  });

  it.each([560, 460, 380, 290, 200, 90])('neither board is ever squeezed away (%d points)', (span) => {
    const { lo, hi } = lineLimits(span);
    expect(lo).toBeGreaterThan(0);
    expect(hi).toBeGreaterThanOrEqual(lo);
    expect(hi).toBeLessThan(span);
    for (const at of [-500, 0, span / 2, span, 5000]) { const c = clampLine(at, span); expect(c).toBeGreaterThanOrEqual(lo); expect(c).toBeLessThanOrEqual(hi); }
    if (span >= 460) { expect(lo).toBe(MIN_THEIRS); expect(span - hi).toBe(MIN_MINE); }
  });

  it('dragged, it holds through the moment whatever is played, moves with the next, and comes back with its moment', () => {
    let l = nextLine(null, 'mine', 0.4);
    l = holdLine(l, 0.7);
    expect(nextLine(l, 'mine', 0.3).share).toBe(0.7);
    l = nextLine(l, 'theirs', 0.58);
    expect(l.share).toBe(0.58);
    l = nextLine(l, 'mine', 0.4);
    expect(l.share).toBe(0.7);
    // Double tap: back to the rule, for this moment only.
    l = releaseLine(l, 0.4);
    expect(l.share).toBe(0.4);
    expect(nextLine(l, 'theirs', 0.58).share).toBe(0.58);
  });

  it('does not twitch at every card, and settles (the same object: no render loop)', () => {
    const l = nextLine(null, 'mine', 0.4);
    expect(nextLine(l, 'mine', 0.43)).toBe(l);
    const m = nextLine(l, 'mine', 0.3);
    expect(m.share).toBe(0.3);
    expect(nextLine(m, 'mine', 0.3)).toBe(m);
  });

  it('a banner of a few points moves no card; the hand opening or a rotation does', () => {
    expect(settleSize(500, 470)).toBe(500);
    expect(settleSize(500, 300)).toBe(300);
    expect(settleSize(0, 470)).toBe(470);
  });

  it('what a board needs: a full lane fills the width at that height, and more lines need more', () => {
    const view = { width: 375, height: 0, maxCard: 92 };
    const mat = layoutTable([0, 1], 0).mats[1];
    const one = neededHeight(put(table(2), 1, 'Bear', 2), mat, view, 50);
    const three = neededHeight(put(put(put(table(2), 1, 'Bear', 9), 1, 'Forest', 6), 1, 'Rock', 5), mat, view, 50);
    expect(one).toBeGreaterThan(92);
    expect(three).toBeGreaterThan(one * 1.5);
  });
});

describe('the moment', () => {
  it('my turn, their turn, a combat I am in, one I am not', () => {
    const t = table(3);
    expect(momentOf(t)).toBe('mine');
    expect(momentOf(turnOf(t, 2, 2))).toBe('theirs');
    expect(momentOf(fight(t, 0, [1]))).toBe('combat');
    expect(momentOf(fight(turnOf(t, 1, 2), 1, [0]))).toBe('combat');
    expect(momentOf(fight(turnOf(t, 1, 2), 1, [2]))).toBe('theirs');
    expect(momentOf(t, { watching: true })).toBe('theirs');
    expect(momentOf(t, { watching: true, picking: true })).toBe('combat');
  });
});

describe('who is drawn large (three or four players)', () => {
  const step = (t: TableState, s: Shown | null, on = {}) => nextShown(t, s, shownCause(t, s?.seat ?? null, on));

  it('nobody to show alone', () => expect(step(table(1), null)).toBeNull());

  it('follows the turn, stays on my own turn, and goes to whoever attacks me', () => {
    const t = table(4);
    let s = step(t, null);
    expect(s?.seat).toBe(1);
    s = step(turnOf(t, 2, 2), s);
    expect(s?.seat).toBe(2);
    s = step(fight(turnOf(t, 3, 3), 3, [1, 0]), s);
    expect(s?.seat).toBe(3);
    s = step(turnOf(t, 0, 4), s);
    expect(s?.seat).toBe(3);
  });

  it('whom I am sending creatures at, planeswalkers too, and then whom I attacked', () => {
    const t = table(4);
    let s = step(t, null, { to: 'p2' });
    expect(s?.seat).toBe(2);
    s = step(t, s, { to: 'p3:walker' });
    expect(s?.seat).toBe(3);
    s = step(fight(t, 0, [2, 3]), s);
    expect(s?.seat).toBe(3); // one of the two, and the one on screen already
  });

  it('one I tapped stays until something else takes over', () => {
    const t = turnOf(table(4), 1, 2);
    let s = step(t, null)!;
    s = { ...s, seat: 3 };
    expect(step(put(t, 1, 'Bear', 1), s)).toBe(s);
    expect(step(turnOf(t, 2, 3), s)?.seat).toBe(2);
  });

  it('whoever has the cards a question asks about, unless some are on screen already', () => {
    let t = put(put(table(4), 1, 'Bear', 1), 3, 'Bear', 1);
    t = put(t, 0, 'Bear', 1);
    const s = step(t, null)!;
    const [mine, ana, caro] = [0, 1, 3].map((x) => t.players[x].zones.battlefield[0]);
    expect(step(t, s, { choices: [caro] })?.seat).toBe(3);
    expect(step(t, s, { choices: [caro, ana] })?.seat).toBe(1);
    expect(step(t, s, { choices: [caro, mine] })?.seat).toBe(1);
  });

  it('someone who lost gives way to someone still playing', () => {
    const t = table(3);
    const gone = { ...t, players: t.players.map((p) => (p.seat === 1 ? { ...p, lost: true } : p)) } as TableState;
    expect(step(gone, { key: 'mine:1', seat: 1 })?.seat).toBe(2);
  });
});

describe('a small board', () => {
  it('counts what is untapped, puts attackers first, and says it is attacked', () => {
    let t = put(put(table(3), 1, 'Bear', 3), 1, 'Forest', 2);
    const bears = t.players[1].zones.battlefield.filter((i) => t.cards[i].defId === 'Bear');
    const forest = t.players[1].zones.battlefield.find((i) => t.cards[i].defId === 'Forest')!;
    t = apply(t, { type: 'tap', seat: 1, iids: [bears[0], bears[2], forest], tapped: true });
    const g = glanceOf(t, 1);
    expect([g.untapped, g.creatures, g.landsUp, g.lands]).toEqual([1, 3, 1, 2]);
    expect(g.cards[0].iid).toBe(bears[1]);
    const f = { ...fight(turnOf(t, 1, 2), 1, [2]) };
    const at = (f.rules as unknown as { overlay: { combat: { attackers: { iid: string }[] } } }).overlay.combat.attackers[0].iid;
    expect(glanceOf(f, 1).cards[0].iid).toBe(at);
    expect(glanceOf(f, 2).attacked).toBe(true);
    expect(glanceOf(f, 1).attacked).toBe(false);
    // Whoever fights in the lane comes before all the others: "+N" never hides them.
    const all = glanceOf(t, 1).cards.map((c) => c.iid), lastOne = all[all.length - 1];
    expect(all.length).toBeGreaterThan(1);
    expect(glanceOf(t, 1, { first: new Set([lastOne]) }).cards.map((c) => c.iid)).toEqual([lastOne, ...all.slice(0, -1)]);
  });

  it.each([24, 40, 55, 70, 90, 130, 200])('nothing in it overlaps, however short (%d points)', (h) => {
    const f = glanceFit(88, h, 23);
    const used = 15 + (f.foot ? 14 : 0) + (f.lines ? f.lines * 25 + (f.lines - 1) * 3 : 0);
    expect(used).toBeLessThanOrEqual(Math.max(h, 15));
    expect(f.perLine).toBeGreaterThanOrEqual(3);
  });
});

describe('the camera of each part', () => {
  it('a large board of twenty stays inside its part, clear of the handle, the zones and the small boards', () => {
    const t = put(put(put(table(4), 1, 'Bear', 9), 1, 'Forest', 7), 1, 'Rock', 6);
    const mat = layoutTable([0, 1, 2, 3], 0).mats[1];
    for (const [w, h] of [[375, 230], [320, 180], [320, 130], [420, 280]]) {
      const inset = { top: 40, bottom: 13, left: 62, right: 96 };
      const free = freeView(w, h, inset);
      const view = { width: free.width, height: free.height, maxCard: 92 };
      const box = battlefieldBox(t, mat, view, arrangeField(t, mat, view));
      const to = fitTo(box, w, h, undefined, inset);
      expect(box.x * to.scale + to.tx).toBeGreaterThanOrEqual(free.left - 0.5);
      expect((box.x + box.width) * to.scale + to.tx).toBeLessThanOrEqual(free.left + free.width + 0.5);
      expect(box.y * to.scale + to.ty).toBeGreaterThanOrEqual(free.top - 0.5);
      expect((box.y + box.height) * to.scale + to.ty).toBeLessThanOrEqual(free.top + free.height + 0.5);
    }
  });

  it('following the line there and back lands where it was', () => {
    const v = (value: number) => ({ value });
    const c = { tx: v(0), ty: v(0), scale: v(1), vw: v(0), vh: v(0), intent: { value: { x: 100, y: 200, width: 900, height: 500, inset: { top: 40, bottom: 13 } } } };
    refit(c, 375, 240);
    const was = [c.tx.value, c.ty.value, c.scale.value];
    refit(c, 375, 130);
    expect(c.scale.value).toBeLessThan(was[2]);
    refit(c, 375, 240);
    expect([c.tx.value, c.ty.value, c.scale.value]).toEqual(was);
  });
});
