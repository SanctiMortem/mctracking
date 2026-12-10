/**
 * Night 2, Rooms (709.5), at the live table. Made-up cards only, read by the reader.
 *
 *  - 709.5i: "whenever you fully unlock a Room" triggers when a Room that has one unlocked designation
 *    gets the other — not when it enters with one door unlocked (709.5d), not for the first door of a
 *    Room that entered with both locked, and only for the player who controls the Room.
 *  - One ability, two events ("whenever … enters and whenever you fully unlock a Room"): either one triggers it.
 *  - 709.5e: the unlock cost is the locked door's mana cost; "unlock costs you pay cost {1} less" takes
 *    generic mana off it, never below zero, and only for the player who controls that permanent.
 */
import { LiveTable, type CardSpec } from './liveTable';

const pool = (g: LiveTable, seat = 0) => g.snap.pool?.[String(seat)] ?? {};
const notes = (g: LiveTable) => (g.snap.recent ?? []).join('\n');
function settle(g: LiveTable) {
  for (let i = 0; i < 60; i++) {
    const s = g.snap;
    if (s.pending) { g.act({ kind: 'answer', seat: s.pending.seat, answer: true as never }); continue; }
    if (!s.stack.items.length) return g;
    g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
  }
  throw new Error('the stack never emptied');
}

const ROOM = 'Coat Closet // Long Gallery';
const CELLAR = 'Root Cellar // Wine Rack';
const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Plains: ['Basic Land — Plains', '({T}: Add {W}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  [ROOM]: ['Enchantment — Room // Enchantment — Room', '\n//\n', undefined, 6, '{1}{W} // {3}{W}'],
  [CELLAR]: ['Enchantment — Room // Enchantment — Room', '\n//\n', undefined, 3, '{1} // {2}'],
  Doorman: ['Creature — Human', 'Whenever you fully unlock a Room, you gain 2 life.', ['1', '1'], 1, '{W}'],
  Usher: ['Creature — Human', 'Whenever an enchantment you control enters and whenever you fully unlock a Room, you gain 1 life.', ['1', '1'], 1, '{W}'],
  Keyring: ['Artifact', 'Unlock costs you pay cost {1} less.', undefined, 1, '{1}'],
};
const plains = (g: LiveTable, n: number) => ({ sources: g.field('Plains').filter((iid) => !g.t.cards[iid].tapped).slice(0, n).map((iid) => ({ iid, index: 0 })) });
const table = (mine: string[], theirs: string[] = ['Bear']) =>
  new LiveTable(CARDS, [[ROOM, ...mine, 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'], theirs])
    .put(0, ...mine, 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains').put(1, ...theirs).act({ kind: 'start' });

describe('fully unlocking a Room (709.5i)', () => {
  it('the reader reads the trigger, alone and as one of two events of one ability', () => {
    const g = table(['Doorman', 'Usher']);
    const fully = { on: 'unlocked', fully: true, what: { quantifier: 'a', subtypes: ['Room'], controller: 'you' } };
    expect(g.behaviourOf('Doorman')!.faces[0].abilities).toMatchObject([{ kind: 'triggered', event: fully, effects: [{ kind: 'gain_life' }] }]);
    expect(g.behaviourOf('Usher')!.faces[0].abilities).toMatchObject([{ kind: 'triggered', event: { on: 'any_of', events: [{ on: 'enters' }, fully] } }]);
  });

  it('entering with one door unlocked is not fully unlocking; unlocking the second door is, once', () => {
    const g = table(['Doorman']);
    g.act({ kind: 'cast', seat: 0, iid: g.hand(ROOM), info: { half: 0 }, pay: plains(g, 2) });
    settle(g);
    expect(g.t.players[0].life).toBe(40);
    g.act({ kind: 'unlock', seat: 0, iid: g.field(ROOM)[0], pay: plains(g, 4) });
    // The action uses no stack (116.2m); the trigger does.
    expect(g.stackNames()).toEqual(['Doorman']);
    settle(g);
    expect(g.t.players[0].life).toBe(42);
  });

  it('a Room that entered with both doors locked: the first door is not "fully", the second is', () => {
    const g = new LiveTable(CARDS, [[CELLAR, 'Doorman', 'Plains', 'Plains', 'Plains'], ['Bear']]).put(0, CELLAR, 'Doorman', 'Plains', 'Plains', 'Plains').act({ kind: 'start' });
    const room = g.field(CELLAR)[0];
    expect(g.t.cards[room].chosen?.door0).toBeUndefined();
    g.act({ kind: 'unlock', seat: 0, iid: room, door: 1, pay: plains(g, 2) });
    expect(g.stackNames()).toEqual([]);
    expect(g.t.players[0].life).toBe(40);
    g.act({ kind: 'unlock', seat: 0, iid: room, pay: plains(g, 1) });
    settle(g);
    expect(g.t.players[0].life).toBe(42);
  });

  it('one ability with two events: the Room entering triggers it, and so does fully unlocking it', () => {
    const g = table(['Usher']);
    g.act({ kind: 'cast', seat: 0, iid: g.hand(ROOM), info: { half: 0 }, pay: plains(g, 2) });
    settle(g);
    expect(g.t.players[0].life).toBe(41);
    g.act({ kind: 'unlock', seat: 0, iid: g.field(ROOM)[0], pay: plains(g, 4) });
    expect(g.stackNames()).toEqual(['Usher']);
    settle(g);
    expect(g.t.players[0].life).toBe(42);
  });

  it("another player's Room being fully unlocked doesn't count", () => {
    const g = table([], ['Doorman']);
    g.act({ kind: 'cast', seat: 0, iid: g.hand(ROOM), info: { half: 0 }, pay: plains(g, 2) });
    settle(g);
    g.act({ kind: 'unlock', seat: 0, iid: g.field(ROOM)[0], pay: plains(g, 4) });
    expect(g.stackNames()).toEqual([]);
    expect(g.t.players[1].life).toBe(40);
  });
});

describe('unlock costs that cost less (709.5e)', () => {
  it('one less generic mana for the door, and the log says why', () => {
    const g = table(['Keyring']);
    g.act({ kind: 'cast', seat: 0, iid: g.hand(ROOM), info: { half: 0 }, pay: plains(g, 2) });
    settle(g);
    // {3}{W} is now {2}{W}: three lands pay it exactly.
    g.act({ kind: 'unlock', seat: 0, iid: g.field(ROOM)[0], pay: plains(g, 3) });
    expect(g.t.cards[g.field(ROOM)[0]].chosen).toEqual({ door0: '1', door1: '1' });
    expect(pool(g)).toEqual({});
    expect(g.field('Plains').filter((iid) => !g.t.cards[iid].tapped)).toHaveLength(1);
    expect(notes(g)).toMatch(/unlocked Long Gallery \(\{2\}\{W\}: Keyring\)/);
  });

  it('without it the full cost is charged', () => {
    const g = table([]);
    g.act({ kind: 'cast', seat: 0, iid: g.hand(ROOM), info: { half: 0 }, pay: plains(g, 2) });
    settle(g);
    g.act({ kind: 'unlock', seat: 0, iid: g.field(ROOM)[0], pay: plains(g, 4) });
    expect(pool(g)).toEqual({});
    expect(notes(g)).toMatch(/unlocked Long Gallery \(\{3\}\{W\}\)/);
  });

  it("an opponent's doesn't help", () => {
    const g = table([], ['Keyring']);
    g.act({ kind: 'cast', seat: 0, iid: g.hand(ROOM), info: { half: 0 }, pay: plains(g, 2) });
    settle(g);
    g.act({ kind: 'unlock', seat: 0, iid: g.field(ROOM)[0], pay: plains(g, 4) });
    expect(pool(g)).toEqual({});
    expect(notes(g)).toMatch(/unlocked Long Gallery \(\{3\}\{W\}\)/);
  });

  it('two of them add up, only generic mana comes off, and never below zero', () => {
    const g = new LiveTable(CARDS, [[CELLAR, ROOM, 'Keyring', 'Keyring', 'Plains'], ['Bear']]).put(0, CELLAR, ROOM, 'Keyring', 'Keyring', 'Plains').act({ kind: 'start' });
    // {1} less twice: the {1} door is free, not negative.
    g.act({ kind: 'unlock', seat: 0, iid: g.field(CELLAR)[0], door: 0 });
    expect(g.t.cards[g.field(CELLAR)[0]].chosen).toEqual({ door0: '1' });
    expect(notes(g)).toMatch(/unlocked Root Cellar \(\{0\}: Keyring\)/);
    // {1}{W}: the generic part goes, the coloured mana stays.
    g.act({ kind: 'unlock', seat: 0, iid: g.field(ROOM)[0], door: 0, pay: plains(g, 1) });
    expect(g.t.cards[g.field(ROOM)[0]].chosen).toEqual({ door0: '1' });
    expect(notes(g)).toMatch(/unlocked Coat Closet \(\{W\}: Keyring\)/);
    expect(pool(g)).toEqual({});
  });
});
