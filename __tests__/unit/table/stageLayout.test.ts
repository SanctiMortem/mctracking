/**
 * The combat lane's layout against the approved board: the fixture is what docs/design/combat/play.html itself worked out
 * for each scene, at 375 x 812, 375 x 667 and iPad upright. A difference here is a difference from the design.
 */
import board from '../../fixtures/combatBoard.json';
import { fightAt, leastLine, partAt, PAST_W, pillRoom, stageLayout, type StageFight, type StageInput } from '@/components/table/stageLayout';

interface Scene { g: { W: number; H: number; L1: number; L2: number; laneH: number; dx: number[]; dw: number[] }; pos: Record<string, { x: number; y: number; w: number; o: number }>; labels: Record<string, { x: number; y: number; text: string }> }
const SCENES = board as unknown as Record<string, Scene>;
const THEIR: Record<string, string[]> = { ana: ['shinobi', 'goldspanA', 'celebrant', 'strix', 'a7', 'spirit'], beto: ['b1', 'b2', 'b4'], caro: ['c1', 'c2', 'c3'] };
const SEATS = ['ana', 'beto', 'caro'];
type Sent = Record<string, [string, string[]?, boolean?][]>;
const fights = (l: [string, string[]?, boolean?][] = []): StageFight[] => l.map(([key, blockers = [], past]) => ({ key, blockers, past }));

function input(s: Scene, o: Partial<StageInput> & { at?: Sent }): StageInput {
  const { at = {}, ...rest } = o;
  const busy = new Set([...Object.values(at).flat(), ...((rest.foes ?? []).map((f) => [f.key, f.blockers] as [string, string[]]))].flatMap(([k, b]) => [k, ...(b ?? [])]));
  for (const a of rest.others ?? []) a.ids.forEach((x) => busy.add(x));
  return { width: s.g.W, height: s.g.H, line: s.g.L2, kind: 'attack', two: false, ...rest, parts: SEATS.map((n, i) => ({ seat: i + 1, pictures: THEIR[n].filter((x) => !busy.has(x)), groups: at[n] ? [{ key: `p${i + 1}`, fights: fights(at[n]) }] : [] })) };
}
const SENT: Sent = { ana: [['hellkite', [], false], ['atarka', [], true], ['tyrant', [], true]], beto: [['knight']] };
const ALL: Sent = { ana: [['shaman'], ['knight'], ['hellkite'], ['atarka'], ['tyrant'], ['viper'], ['goblin@']] };
const BLOCKED: Sent = { ana: [['hellkite', ['strix']], ['atarka', [], true], ['tyrant', ['shinobi', 'a7'], true]], beto: [['knight']] };
const FOES = (b: Record<string, string[]>) => ['shinobi', 'goldspanA', 'celebrant', 'spirit'].map((key) => ({ key, blockers: b[key] ?? [] }));
const CASES: [string, Partial<StageInput> & { at?: Sent }][] = [
  ['open', {}],
  ['sending', { at: { ana: [['hellkite'], ['atarka'], ['goblin@']], beto: [['tyrant']] } }],
  ['three', { at: { ana: [['hellkite'], ['atarka']], beto: [['knight'], ['tyrant']], caro: [['shaman'], ['viper'], ['goblin@']] } }],
  ['threeSent', { sent: true, at: { ana: [['hellkite'], ['atarka']], beto: [['knight'], ['tyrant']], caro: [['shaman'], ['viper'], ['goblin@']] } }],
  ['sent', { sent: true, at: SENT }],
  ['blocked', { sent: true, two: true, at: BLOCKED }],
  ['divide', { sent: true, two: true, at: BLOCKED }],
  // (Question K: one part at the full width, the others as names along the top.)
  ['wide', { wide: 1, at: ALL }],
  ['wideOther', { wide: 2, at: ALL }],
  ['wideBlocked', { wide: 1, sent: true, two: true, at: BLOCKED }],
  ['wait', { kind: 'defend', two: true, foes: [] }],
  ['defend', { kind: 'defend', two: true, foes: FOES({}), others: [{ key: 'beto', ids: ['a7'] }] }],
  ['blocking', { kind: 'defend', two: true, foes: FOES({ goldspanA: ['hellkite'], shinobi: ['shaman', 'tyrant'] }), others: [{ key: 'beto', ids: ['a7'] }] }],
  ['menace', { kind: 'defend', two: true, foes: FOES({ shinobi: ['shaman'] }), others: [{ key: 'beto', ids: ['a7'] }] }],
  ['watch', { kind: 'watch', two: true, at: { beto: [['shinobi'], ['celebrant', ['b4']]] } }],
];

describe.each(['p812', 'p667', 'ipad'])('as the board draws it, %s', (size) => {
  it.each(CASES)('%s', (name, o) => {
    const s = SCENES[`${size}:${name}`];
    const l = stageLayout(input(s, o));
    expect(l.geo.far).toBeCloseTo(s.g.L1, 1);
    l.geo.dw.forEach((w, i) => expect([i, Math.abs(w - s.g.dw[i]) < 0.05]).toEqual([i, true]));
    let seen = 0;
    for (const [id, at] of l.spots) {
      const b = s.pos[id];
      // (The board's own iPad left its pictures 11 points with two rows; the design session, 2026-12-28: never under 22 there.)
      // (And 12 on a phone, into the lane when they were many: 15 at least now, and always clear of it.)
      if (b.w < (size === 'ipad' ? 12 : 15)) { seen++; continue; }
      // (A part with a tile in it: its columns stand further apart, the tile being as wide as it is drawn.)
      if (['blocked', 'divide', 'wideBlocked'].includes(name) && Math.abs(at.x - b.x) > 0.6) { expect(Math.abs(at.x - b.x)).toBeLessThan(14); expect(Math.abs(at.y - b.y) + Math.abs(at.w - b.w)).toBeLessThan(1); seen++; continue; }
      expect([id, at.x, at.y, at.w].map((n) => (typeof n === 'number' ? Math.round(n * 10) / 10 : n))).toEqual([id, ...[b.x, b.y, b.w].map((n) => expect.closeTo(n, 0))]);
      seen++;
    }
    expect(seen).toBeGreaterThanOrEqual({ wideOther: 3, wideBlocked: 9 }[name] ?? 12);
    const near = (a: { x: number; y: number }, key: string) => { const b = s.labels[key]; expect([key, Math.abs(a.x - b.x) < (['blocked', 'divide', 'wideBlocked'].includes(name) ? 14 : 0.6), Math.abs(a.y - b.y) < 0.6]).toEqual([key, true, true]); };
    near(l.track, 'track');
    l.doors.forEach((d, i) => near(d, `door-${SEATS[i]}`));
    expect(l.names).toHaveLength(name.startsWith('wide') ? 4 : 0);
    if (size !== 'ipad') for (const q of l.names) near(q, `chip-${q.seat ? SEATS[q.seat - 1] : 'all'}`);
    // (The design session, 2026-12-29: "All" takes only its own room, the names share the rest alike.)
    if (l.names.length) {
      const own = stageLayout({ ...input(s, o), all: 44 }).names;
      expect(own.map((q) => Math.round(q.width))).toEqual([44, ...own.slice(1).map(() => Math.round((input(s, o).width - 24 - 44) / 3))]);
      own.slice(1).forEach((q, i) => expect(q.x - q.width / 2).toBeCloseTo(own[i].x + own[i].width / 2, 5));
    }
    for (const [k, c] of l.columns) {
      const id = k.replace('@', '');
      if (s.labels[`thr-${id}`]) near({ x: c.x, y: c.place }, `thr-${id}`);
      if (s.labels[`pl-${id}`]) near({ x: c.x, y: c.place }, `pl-${id}`);
      if (s.labels[`need-${id}`]) near({ x: c.x, y: c.word }, `need-${id}`);
      if (id === 'tyrant' && s.labels['num-past']) near({ x: s.labels['num-past'].x, y: c.pastTop }, 'num-past'); // (54 wide, its real width; the board counted 44, and lay against the next number.)
    }
    for (const [k, at] of l.totals) { if (o.kind === 'watch' && k !== 'p2') continue; const key = k === 'you' ? 'atyou' : o.kind === 'watch' ? 'tot-w' : `tot-${SEATS[Number(k.slice(1)) - 1]}`; if (s.labels[key]) near(at, key); }
    for (const at of l.asides.values()) near(at, 'oth');
  });
});

it('one part wide: thirteen different attackers stand clear of each other, and everything under a finger is that part', () => {
  const keys = Array.from({ length: 13 }, (_, i) => `a${i}`);
  for (const [W, H] of [[375, 671], [375, 526], [320, 608], [768, 883]]) for (const n of [7, 10, 13]) {
    const l = stageLayout({ width: W, height: H, line: leastLine(W, H), kind: 'attack', two: false, wide: 2, parts: [1, 2, 3].map((seat) => ({ seat, pictures: [`p${seat}`], groups: seat === 2 ? [{ key: 'p2', fights: keys.slice(0, n).map((key) => ({ key, blockers: [] })) }] : [] })) });
    const at = keys.slice(0, n).map((k) => l.spots.get(k)!);
    // (Thirteen on a phone 320 wide are a sliver over each other: never narrower than 26 at full scale.)
    if (W > 320 || n < 12) at.slice(1).forEach((s, i) => expect(s.x - at[i].x).toBeGreaterThanOrEqual(at[i].w));
    expect(at[0].x).toBeGreaterThanOrEqual(0);
    expect(at[n - 1].x + at[n - 1].w).toBeLessThanOrEqual(W);
    expect([...l.spots.keys()].filter((k) => k[0] === 'p')).toEqual(['p2']);
    expect([0, W / 2, W].map((x) => partAt(l.geo.dx, x))).toEqual([1, 1, 1]);
  }
});

it('the part and the fight under a finger', () => {
  expect([0, 124, 125, 251, 400].map((x) => partAt([0, 125, 250], x))).toEqual([0, 0, 1, 2, 2]);
  const l = stageLayout(input(SCENES['p812:defend'], CASES.find(([n]) => n === 'defend')![1]));
  expect(fightAt(l.columns, 0)).toBe('shinobi');
  expect(fightAt(l.columns, l.columns.get('celebrant')!.x + 5)).toBe('celebrant');
  expect(fightAt(new Map(), 5)).toBeNull();
});

it('where the board draws the line there is room for the lane, one row and two; on the small phone it goes 17 points further', () => {
  const { W, H, L2 } = SCENES['p812:open'].g;
  expect(leastLine(W, H)).toBeLessThanOrEqual(L2);
  // (The board ran its pictures into the lane there.)
  const s = SCENES['p667:open'].g;
  expect(leastLine(s.W, s.H) - s.L2).toBeCloseTo(17, 0);
  // The real phone at 812: a table 608 high whose line lay at 243.
  expect([leastLine(375, 608), leastLine(375, 460)]).toEqual([294, 294 - 35]);
});

it("the tile for what goes past the blockers keeps clear of the next fight's cards", () => {
  const pictures = Array.from({ length: 8 }, (_, i) => `${i}`), other = (seat: number) => ({ seat, pictures, groups: [] });
  const l = stageLayout({ width: 375, height: 608, line: 294, kind: 'attack', two: true, sent: true, parts: [
    { seat: 1, pictures, groups: [{ key: 'p1', fights: [{ key: 'a', blockers: ['x', 'y'], past: true }, { key: 'b', blockers: ['v', 'w'] }] }] }, other(2), other(3)] });
  // (Four blockers and the tile in a third of a phone: more than fit, so even this gap has closed up a little, from 16.)
  const tile = l.columns.get('a')!.past + PAST_W / 2;
  expect(Math.min(l.spots.get('v')!.x, l.spots.get('b')!.x) - tile).toBeGreaterThanOrEqual(14);
  expect(l.spots.get('w')!.x + l.spots.get('w')!.w).toBeLessThanOrEqual(l.geo.dw[0]);
});

it('no picture is under 22 points on a tablet or 15 on a phone, however little room the table leaves or however many stand there; they overlap inside their part', () => {
  for (const [W, H] of [[375, 608], [375, 460], [390, 660], [430, 740], [744, 780], [820, 800], [1024, 1000]]) for (const n of [6, 24]) for (const two of [false, true]) {
    const line = leastLine(W, H);
    expect(H - line).toBeGreaterThan(165);
    const l = stageLayout({ width: W, height: H, line, kind: 'attack', two, parts: [1, 2, 3].map((seat) => ({ seat, pictures: Array.from({ length: n }, (_, i) => `${seat}-${i}`), groups: [] })) });
    for (const [id, at] of l.spots) {
      const j = Number(id[0]) - 1;
      expect(at.w).toBeGreaterThanOrEqual(W < 700 ? 15 : n === 6 && two ? 30 : 22);
      expect(at.x).toBeGreaterThanOrEqual(l.geo.dx[j]);
      expect(at.x + at.w).toBeLessThanOrEqual(l.geo.dx[j] + l.geo.dw[j]);
      expect(at.y + at.w * 1.4).toBeLessThan(l.geo.far - 8);
    }
  }
});

it('more pictures than fit: at least half of each in sight, the first ones in their order, and the rest are a number at the end', () => {
  for (const [W, H] of [[375, 608], [375, 525], [820, 800]]) for (const n of [8, 10, 14, 40]) {
    // The first part fights, so the other two are as narrow as a part gets.
    const fights = Array.from({ length: 6 }, (_, i) => ({ key: `f${i}`, blockers: [`b${i}`] }));
    const l = stageLayout({ width: W, height: H, line: leastLine(W, H), kind: 'attack', two: true, sent: true, parts: [1, 2, 3].map((seat) => ({ seat, pictures: Array.from({ length: n }, (_, i) => `${seat}-${i}`), groups: seat === 1 ? [{ key: 'p1', fights }] : [] })) });
    for (const j of [1, 2]) {
      const m = l.more.find((x) => x.seat === j + 1), gone = m?.ids.length ?? 0, seen = Array.from({ length: n - gone }, (_, i) => l.spots.get(`${j + 1}-${i}`)!);
      if (m) expect(m.ids[0]).toBe(`${j + 1}-${n - gone}`);
      seen.slice(1).forEach((s, i) => { if (s.y === seen[i].y) expect(s.x - seen[i].x).toBeGreaterThanOrEqual(s.w / 2 - 0.01); });
      const end = m ? m.x + 9 : seen[seen.length - 1].x + seen[seen.length - 1].w;
      expect(end).toBeLessThanOrEqual(l.geo.dx[j] + l.geo.dw[j] - 5);
      if (m) expect(m.x - 9).toBeGreaterThanOrEqual(seen[seen.length - 1].x + seen[seen.length - 1].w);
      if (W === 375 && H === 608) expect([n, gone]).toEqual([n, n === 8 ? 0 : n - 6]);
    }
  }
});

it.each([[375, 608, 294], [375, 521, 259], [820, 1010, 488]])('dividing: no number covers another or the tile, and each has room to be read (%i x %i)', (width, height, line) => {
  const pictures = ['p1', 'p2'], other = (seat: number) => ({ seat, pictures, groups: [{ key: `p${seat}`, fights: fights() }] });
  for (const blockers of [['x'], ['x', 'y']]) {
    const l = stageLayout({ width, height, line, kind: 'attack', two: true, sent: true, parts: [
      { seat: 1, pictures, groups: [{ key: 'p1', fights: [{ key: 'a', blockers, past: true }, { key: 'b', blockers: ['v', 'w'], past: false }] }] }, other(2), other(3)] });
    const xs = [...blockers, 'v', 'w'].map((k) => { const s = l.spots.get(k)!; return s.x + s.w / 2; }), tile = l.columns.get('a')!.past;
    const rooms = xs.map((x) => pillRoom(x, xs, [tile]));
    xs.forEach((x, i) => {
      // ("3" and its skull at their full size take 21, and 4 for the frame.)
      expect(rooms[i]).toBeGreaterThanOrEqual(24);
      xs.forEach((y, j) => { if (j > i) expect(Math.abs(y - x) - (rooms[i] + rooms[j]) / 2).toBeGreaterThanOrEqual(1.99); });
      expect(Math.abs(tile - x) - PAST_W / 2 - rooms[i] / 2).toBeGreaterThanOrEqual(1.99);
    });
  }
});

it.each([[375, 608, 294, 266], [375, 521, 259, 231], [820, 1010, 488, 460]])('folded, all that is left is a strip of 28 points above the line, with the track on its edge (%i × %i)', (width, height, line, far) => {
  for (const two of [false, true]) {
    const l = stageLayout({ width, height, line, kind: 'attack', two, fold: true, parts: [{ seat: 1, pictures: [], groups: [] }, { seat: 2, pictures: [], groups: [] }] });
    expect([l.geo.far, l.geo.near, l.geo.lane]).toEqual([far, line, 28]);
    // (On its upper edge, as on the open lane: the board draws it there.)
    expect(l.track.y).toBe(far - 10);
    expect(l.spots.size).toBe(0);
  }
});
