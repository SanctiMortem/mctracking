/**
 * The checks for hidden information (docs/ENGINE_SECRETS.md) with a leak planted for each: what a player is sent is given one thing
 * more, and the check has to find it. Without it the same play has to be silent.
 */
import type { TableState } from '../../../game/types';

let mockPlant: ((view: Record<string, unknown>, t: TableState, v: number | null) => void) | null = null;
jest.mock('../../../game/view', () => {
  const real = jest.requireActual('../../../game/view');
  return { ...real, viewFor: (t: TableState, v: number | null) => { const { kept, ...rules } = (t.rules ?? {}) as { kept?: unknown; pending?: unknown }, x = { ...real.viewFor(kept === undefined ? t : { ...t, rules }, v) };
    // (Nothing while the question is open; once it is answered, in the view or in the words everybody reads.)
    if (kept !== undefined && !rules.pending && mockTell === 'view') x.leak = kept;
    if (kept !== undefined && !rules.pending && mockTell === 'text') x.rules = { ...x.rules, recent: [`It was ${kept}`] };
    mockPlant?.(x, t, v); return x; } };
});
/** What the engine is made to keep of a secret, in the step that begins to ask something, for as long as it asks (it gives it back with `mockTell`). */
let mockKeep: ((t: TableState) => unknown) | null = null, mockTell: 'view' | 'text' | null = null;
jest.mock('../../../rules/engine/live', () => {
  const real = jest.requireActual('../../../rules/engine/live');
  return { ...real, rulesStep: (t: TableState, a: unknown, b: unknown, r: () => number) => {
    if (!mockKeep) return real.rulesStep(t, a, b, r);
    // (The first number of chance the step is given is used up on the way, as a shuffle would.)
    const was = (t.rules as { kept?: unknown } | undefined)?.kept, now = was ?? mockKeep(t), at = mockRolls ? r() : 0, done = real.rulesStep(t, a, b, r);
    return { ...done, events: done.events.map((e: { type: string; state?: { pending?: unknown } }) => (e.type === 'rules' && e.state && (e.state.pending || was !== undefined) ? { ...e, state: { ...e.state, kept: was ?? (mockRolls ? at : now) } } : e)) };
  } };
});
let mockRolls = false;
import { Stage, stageWatch } from '../../../rules/scripts/audit/stage';
import { Watch } from '../../../rules/scripts/invariants';
import { chanceSecret, choiceSecret, maskedValues, placeSecret } from '../../../rules/scripts/invariants/secret';
import { secrets } from '../../../rules/scripts/invariants/twin';
import type { Check } from '../../../rules/scripts/invariants/types';
import { LAB } from '../../../rules/scripts/seams/kit';

jest.setTimeout(180000);
beforeAll(() => { jest.spyOn(console, 'log').mockImplementation(() => undefined); });
afterAll(() => { jest.restoreAllMocks(); });
afterEach(() => { mockPlant = null; mockKeep = null; mockTell = null; mockRolls = false; delete stageWatch.step; });

const CREATURES = ['Lab Bear', 'Lab Elf', 'Lab Dragon', 'Grizzly Bears'];
const nameOf = (t: TableState, x: string) => t.defs[t.cards[x]?.defId]?.name;
/** Seat 0 casts the card; every question is answered with the first that fits. What the check says on the way. */
function found(check: Check, card: string, lands: string[], more: object = {}): string[] {
  const s = new Stage('t', [{ hand: [card, 'Lab Bear', 'Lab Elf'], battlefield: lands, library: [...CREATURES, 'Forest', 'Island', 'Swamp'], ...more }, { hand: ['Lab Elf'], library: CREATURES }, { library: CREATURES }], { extra: LAB });
  s.will(/./, (q) => (q.kind === 'may' ? true : q.kind === 'number' ? 1 : 'among' in q ? q.among.slice(0, Math.max(1, ('min' in q ? q.min : 1) ?? 1)) : q.kind === 'dig' ? { top: q.fit.slice(0, 1), away: q.cards.filter((x) => x !== q.fit[0]) } : q.kind === 'order_library' ? { top: q.cards.slice(0, 1), away: q.cards.slice(1) } : false) as never, 0, true);
  const w = new Watch(s.behaviourOf, [check]), out: string[] = [];
  stageWatch.step = (_s, before, action, events, after) => { out.push(...w.step(before, action, events, after).map((v) => v.what)); };
  s.put(card, 0, {}, { pay: lands }); s.resolveTop();
  return [...out, ...w.end().map((v) => v.what)];
}

describe('a planted leak is found, and none without it', () => {
  it('which card a player searched for (701.23e)', () => {
    const play = () => found(choiceSecret, 'Demonic Tutor', ['Swamp', 'Swamp']);
    expect(play()).toEqual([]);
    mockPlant = (view, t, v) => { if (v !== 0) view.leak = nameOf(t, t.players[0].zones.hand[t.players[0].zones.hand.length - 1]); };
    expect(play().join()).toMatch(/view|leak/);
  });
  it('what lies in a hand or on top of a library (400.2)', () => {
    const play = () => found(placeSecret, 'Night\'s Whisper', ['Swamp', 'Swamp']);
    expect(play()).toEqual([]);
    mockPlant = (view, t, v) => { if (v !== 1) view.leak = nameOf(t, t.players[1].zones.hand[0]); };
    expect(play().join()).toMatch(/hand/);
    mockPlant = (view, t, v) => { if (v !== 0) view.leak = nameOf(t, t.players[0].zones.library[3]); };
    expect(play().join()).toMatch(/library/);
  });
  it('how a shuffle came out (701.24a)', () => {
    const play = () => found(chanceSecret, 'Rampant Growth', ['Forest', 'Forest']);
    expect(play()).toEqual([]);
    mockPlant = (view, t, v) => { if (v !== 0) view.leak = t.players[0].zones.library.map((x) => nameOf(t, x)); };
    expect(play().join()).toMatch(/random/);
  });
  it('what a card put down face down is (708.2)', () => {
    const play = () => found(maskedValues, 'Soul Summons', ['Plains', 'Plains']);
    expect(play()).toEqual([]);
    mockPlant = (view, t, v) => {
      const down = t.players[0].zones.battlefield.find((x) => t.cards[x].faceDown);
      if (v !== 0 && down) view.rules = { ...(view.rules as object), leak: { iid: down, manaCost: t.defs[t.cards[down].defId].manaCost } };
    };
    expect(play().join()).toMatch(/manaCost/);
  });
});

/** 28 December 2026: a check that looks only at the step misses what the step keeps and tells one answer later (R9-167, `orderSecret`). */
describe('and found when it is told only after the question that follows is answered', () => {
  it('what lies in a hand or a library', () => {
    const play = () => found(placeSecret, 'Demonic Tutor', ['Swamp', 'Swamp']);
    mockKeep = (t) => nameOf(t, t.players[1].zones.hand[0]);
    // (Kept and told to nobody is no leak.)
    expect(play()).toEqual([]);
    mockTell = 'view';
    expect(play().join()).toMatch(/hand changed/);
    mockKeep = (t) => nameOf(t, t.players[1].zones.library[0]);
    expect(play().join()).toMatch(/library/);
  });
  it('how chance came out', () => {
    const play = () => found(chanceSecret, 'Demonic Tutor', ['Swamp', 'Swamp']);
    mockRolls = true; mockKeep = () => 1;
    expect(play()).toEqual([]);
    mockTell = 'view';
    expect(play().join()).toMatch(/random/);
  });
  it('a name nobody may know, told in the last steps of a scene', () => {
    const play = () => found(secrets, 'Demonic Tutor', ['Swamp', 'Swamp']);
    mockKeep = (t) => nameOf(t, t.players[1].zones.hand[0]);
    expect(play()).toEqual([]);
    mockTell = 'text';
    expect(play().join()).toMatch(/it reads "Lab Elf", a card hidden from it/);
  });
  it('what a card put down face down is', () => {
    let down = '';
    const play = () => found(maskedValues, 'Soul Summons', ['Plains', 'Plains']);
    let seen = 0;
    mockPlant = (view, t, v) => {
      down = t.players[0].zones.battlefield.find((x) => t.cards[x].faceDown) ?? '';
      // (Not as it is put down: only once the turn has gone on a step.)
      if (v !== 0 && down && (t.rules as { pending?: unknown }).pending === undefined && seen++ > 0) view.rules = { ...(view.rules as object), leak: { iid: down, manaCost: t.defs[t.cards[down].defId].manaCost } };
    };
    expect(play().join()).toMatch(/manaCost/);
  });
});
