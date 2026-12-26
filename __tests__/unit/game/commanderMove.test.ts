/**
 * Which moves by hand ask before a commander goes into a graveyard or a library (game/commanderMove.ts), and what
 * "command zone instead" sends. Made-up cards.
 */
import { apply, commandersToAsk, createTable, toCommandZoneInstead, viewFor, type CardDef, type TableEvent, type TableState } from '@/game';
import { logTextFor } from '@/game/logText';

const card = (name: string): CardDef => ({ id: name, name, typeLine: 'Creature — Bear', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [] });
const seat = (name: string, chiefs: string[]) => ({ name, deck: { deckId: name, name, commanders: chiefs.map(card), library: [{ def: card(`${name} Bear`), quantity: 20 }] } });
const run = (s: TableState, ...events: TableEvent[]) => events.reduce(apply, s);
const commanderOf = (s: TableState, owner: number, k = 0) => Object.values(s.cards).filter((c) => c.commander && c.owner === owner)[k].iid;

function table(chiefs = ['Bear Chief']) {
  let s: TableState = { ...createTable([seat('Gabo', chiefs), seat('Ana', ['Owl Queen'])]), phase: 'playing', turn: 1 };
  const mine = chiefs.map((_, k) => commanderOf(s, 0, k)), theirs = commanderOf(s, 1);
  s = run(s, { type: 'draw', seat: 0, count: 3 }, { type: 'move', seat: 0, iids: mine, to: 'battlefield' }, { type: 'move', seat: 1, iids: [theirs], to: 'battlefield' });
  return { s, mine, theirs, hand: s.players[0].zones.hand };
}
const move = (iids: string[], to: 'graveyard' | 'library' | 'hand' | 'exile' | 'command' | 'battlefield', where?: 'top' | 'bottom'): TableEvent => ({ type: 'move', seat: 0, iids, to, ...(where ? { where } : {}) });

describe('does this move by hand need the commander question', () => {
  it('to a graveyard, and to a library top or bottom: yes; hand, exile, command zone, battlefield: no', () => {
    const { s, mine: [chief] } = table();
    expect(commandersToAsk(s, [move([chief], 'graveyard')], 0)).toEqual([{ iid: chief, owner: 0, from: 'battlefield', to: 'graveyard' }]);
    expect(commandersToAsk(s, [move([chief], 'library', 'top')], 0)).toMatchObject([{ to: 'library', where: 'top' }]);
    expect(commandersToAsk(s, [move([chief], 'library', 'bottom')], 0)).toMatchObject([{ to: 'library', where: 'bottom' }]);
    for (const to of ['hand', 'exile', 'command', 'battlefield'] as const) expect(commandersToAsk(s, [move([chief], to)], 0)).toEqual([]);
  });

  it('any other card: no', () => {
    const { s, hand } = table();
    expect(commandersToAsk(s, [move(hand, 'graveyard'), move([hand[0]], 'library', 'top')], 0)).toEqual([]);
  });

  it('several cards with one commander: that one, once; instead, it goes to the command zone and the rest where they were sent, in order', () => {
    const { s, mine: [chief], hand } = table();
    const batch = [move([hand[0], chief, hand[1]], 'library', 'top'), move([hand[2]], 'exile')];
    expect(commandersToAsk(s, batch, 0).map((x) => x.iid)).toEqual([chief]);
    const after = run(s, ...toCommandZoneInstead(s, batch, 0));
    expect(after.players[0].zones.command).toEqual([chief]);
    expect(after.players[0].zones.library.slice(0, 2)).toEqual([hand[0], hand[1]]);
    expect(after.players[0].zones.exile).toEqual([hand[2]]);
  });

  it('two commanders: one question with both', () => {
    const { s, mine } = table(['Bear Chief', 'Bear Aunt']);
    const batch = [move([mine[0]], 'graveyard'), move([mine[1]], 'library', 'bottom')];
    expect(commandersToAsk(s, batch, 0).map((x) => x.iid)).toEqual(mine);
    expect(toCommandZoneInstead(s, batch, 0)).toEqual([move(mine, 'command')]);
  });

  it("another player's commander, under your control or not: asked, and it goes to its owner's command zone", () => {
    const { s, theirs } = table();
    const stolen = run(s, { type: 'control', seat: 0, iid: theirs, controller: 0 });
    expect(stolen.cards[theirs].controller).toBe(0);
    for (const t of [s, stolen]) {
      expect(commandersToAsk(t, [move([theirs], 'graveyard')], 0)).toMatchObject([{ iid: theirs, owner: 1 }]);
      expect(run(t, ...toCommandZoneInstead(t, [move([theirs], 'graveyard')], 0)).players[1].zones.command).toEqual([theirs]);
    }
  });

  it('from the command zone, "instead" leaves it there; already in the library, moving it inside the library asks nothing', () => {
    const { s, mine: [chief] } = table();
    const home = run(s, move([chief], 'command'));
    expect(commandersToAsk(home, [move([chief], 'graveyard')], 0)).toHaveLength(1);
    expect(toCommandZoneInstead(home, [move([chief], 'graveyard')], 0)).toEqual([]);
    const buried = run(s, move([chief], 'library', 'top'));
    const iid = buried.players[0].zones.library[0];
    expect(commandersToAsk(buried, [move([iid], 'library', 'bottom')], 0)).toEqual([]);
  });

  it('milling: asked only when the top card is a commander this player sees; an unseen one is never pointed out', () => {
    const { s, mine: [chief] } = table();
    const buried = run(s, move([chief], 'library', 'top'));
    const mill: TableEvent = { type: 'mill', seat: 0, count: 3 };
    expect(commandersToAsk(buried, [mill], 0)).toEqual([]);
    const shown = run(buried, { type: 'top_revealed', seat: 0, on: true });
    expect(commandersToAsk(shown, [mill], 0)).toHaveLength(1);
    const after = run(shown, ...toCommandZoneInstead(shown, [mill], 0));
    expect(after.players[0].zones.command).toHaveLength(1);
    expect(after.players[0].zones.graveyard).toHaveLength(2);
  });

  it("a face-down commander: its controller is asked, another player isn't told what it is by a question, and no line names it to them", () => {
    const { s, mine: [chief], theirs } = table();
    const down = run(s, { type: 'flip', seat: 0, iid: chief, faceDown: true }, { type: 'flip', seat: 1, iid: theirs, faceDown: true });
    expect(commandersToAsk(down, [move([chief], 'library', 'top')], 0)).toHaveLength(1);
    expect(commandersToAsk(down, [move([theirs], 'graveyard')], 0)).toEqual([]);
    expect(commandersToAsk(viewFor(down, 0), [move([theirs], 'graveyard')], 0)).toEqual([]);
    for (const events of [[move([chief], 'library', 'top')], toCommandZoneInstead(down, [move([chief], 'library', 'top')], 0)]) {
      const line = logTextFor(down, run(down, ...events), events[0], 1);
      expect(line).toContain('Face-down creature');
      expect(line).not.toContain('Bear Chief');
    }
  });
});
