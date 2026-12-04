import { apply, createTable, replay, type CardDef, type TableDeck, type TableEvent, type TableState } from '@/game';
import {
  checkCommanderStateBasedActions,
  commanderKey,
  deriveCommanderDefIds,
  knownToughness,
  type SbaProposal,
} from '@/rules/sba/commander';

function def(id: string, typeLine: string, extra: Partial<CardDef> = {}): CardDef {
  return { id, name: id, typeLine, oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: [], ...extra };
}

const deck = (commander: string): TableDeck => ({
  deckId: commander,
  name: commander,
  commanders: [def(commander, 'Legendary Creature — Elf')],
  library: [
    { def: def('Forest', 'Basic Land — Forest'), quantity: 5 },
    { def: def('Isamaru', 'Legendary Creature — Dog', { power: '2', toughness: '2' }), quantity: 2 },
    { def: def('Teferi', 'Legendary Planeswalker — Teferi'), quantity: 1 },
  ],
});

function table(): TableState {
  return createTable([
    { name: 'Gabo', deck: deck('Ezuri') },
    { name: 'Ana', deck: deck('Atraxa') },
  ]);
}

const ids = (s: TableState, seat: number, name: string) =>
  s.players[seat].zones.library.filter((iid) => s.cards[iid].defId === name);

const kinds = (ps: SbaProposal[]) => ps.map((p) => `${p.kind}:${p.rule}`);

/** Apply a proposal's events: they must be valid events for game/core. */
const applyAll = (s: TableState, events: TableEvent[] | null) => replay(s, events ?? []);

describe('checkCommanderStateBasedActions', () => {
  it('proposes nothing for a fresh table', () => {
    expect(checkCommanderStateBasedActions(table())).toEqual([]);
  });

  it('a player at 0 life or 10 poison loses (704.5a, 704.5c)', () => {
    let s = table();
    s = apply(s, { type: 'life', seat: 0, delta: -40 });
    s = apply(s, { type: 'poison', seat: 1, delta: 10 });
    const ps = checkCommanderStateBasedActions(s);
    expect(ps).toEqual([
      expect.objectContaining({ kind: 'player_loses', seat: 0, cause: 'life', rule: '704.5a', events: [{ type: 'player_lost', seat: 0, reason: 'life' }] }),
      expect.objectContaining({ kind: 'player_loses', seat: 1, cause: 'poison', rule: '704.5c' }),
    ]);
    // Once out, no more proposals for them.
    s = apply(s, { type: 'player_lost', seat: 0, reason: 'life' });
    expect(checkCommanderStateBasedActions(s).map((p) => ('seat' in p ? p.seat : null))).toEqual([1]);
  });

  it('704.5b: drawing from an empty library since the last check', () => {
    let s = table();
    s = apply(s, { type: 'draw', seat: 1, count: s.players[1].zones.library.length + 1 });
    expect(checkCommanderStateBasedActions(s).map((p) => p.rule)).toEqual(['704.5b']);
    expect(checkCommanderStateBasedActions(s, { previous: s })).toEqual([]);
  });

  it('9 poison and 1 life are fine', () => {
    let s = table();
    s = apply(s, { type: 'life', seat: 0, delta: -39 });
    s = apply(s, { type: 'poison', seat: 0, delta: 9 });
    expect(checkCommanderStateBasedActions(s)).toEqual([]);
  });

  it('21 combat damage from one commander loses; 20 + 20 from two does not (704.6c)', () => {
    const s = table();
    const atraxa = commanderKey(1, 'Atraxa');
    const ps = checkCommanderStateBasedActions(s, { commanderDamage: { 0: { [atraxa]: 21 } } });
    expect(ps).toEqual([
      expect.objectContaining({ kind: 'player_loses', seat: 0, cause: 'commander_damage', commander: atraxa, rule: '704.6c' }),
    ]);
    expect(ps[0].reason).toContain('Atraxa (Ana)');
    const split = { 0: { [atraxa]: 20, [commanderKey(1, 'Partner')]: 20 } };
    expect(checkCommanderStateBasedActions(s, { commanderDamage: split })).toEqual([]);
  });

  it('skips players who have already lost', () => {
    const s = apply(table(), { type: 'life', seat: 0, delta: -50 });
    expect(checkCommanderStateBasedActions(s, { eliminated: [0] })).toEqual([]);
  });

  it('a token creature with toughness 0 goes to the graveyard, and the proposed move applies (704.5f)', () => {
    let s = apply(table(), {
      type: 'token_create', seat: 0, count: 1,
      def: def('token:soldier', 'Token Creature — Soldier', { power: '1', toughness: '1' }),
    });
    const token = s.players[0].zones.battlefield[0];
    expect(checkCommanderStateBasedActions(s)).toEqual([]);
    s = apply(s, { type: 'counter', seat: 0, iid: token, kind: '-1/-1', delta: 1 });
    const [p] = checkCommanderStateBasedActions(s);
    expect(p).toEqual(expect.objectContaining({ kind: 'to_graveyard', iid: token, cause: 'zero_toughness', rule: '704.5f' }));
    // Tokens cease to exist outside the battlefield (704.5d), which game/core already does.
    expect(applyAll(s, p.events).cards[token]).toBeUndefined();
  });

  it('does not guess toughness it does not know', () => {
    const c = { counters: { '-1/-1': 5 }, faceIndex: 0 } as never;
    expect(knownToughness(c, def('x', 'Creature', { toughness: '*' }))).toBeNull();
    expect(knownToughness(c, def('x', 'Creature'))).toBeNull();
    expect(knownToughness(c, def('x', 'Creature', { toughness: '4' }))).toBe(-1);
  });

  it('+1/+1 and -1/-1 counters cancel out (704.5q)', () => {
    let s = table();
    const [isamaru] = ids(s, 0, 'Isamaru');
    s = apply(s, { type: 'move', seat: 0, iids: [isamaru], to: 'battlefield' });
    s = apply(s, { type: 'counter', seat: 0, iid: isamaru, kind: '+1/+1', delta: 3 });
    s = apply(s, { type: 'counter', seat: 0, iid: isamaru, kind: '-1/-1', delta: 2 });
    const [p] = checkCommanderStateBasedActions(s);
    expect(p).toEqual(expect.objectContaining({ kind: 'annihilate_counters', amount: 2, rule: '704.5q' }));
    const after = applyAll(s, p.events);
    expect(after.cards[isamaru].counters['+1/+1']).toBe(1);
    expect(after.cards[isamaru].counters['-1/-1'] ?? 0).toBe(0);
    expect(checkCommanderStateBasedActions(after)).toEqual([]);
  });

  it('a planeswalker that drops to 0 loyalty goes to the graveyard; one with no counters yet does not (704.5i)', () => {
    let s = table();
    const [teferi] = ids(s, 0, 'Teferi');
    s = apply(s, { type: 'move', seat: 0, iids: [teferi], to: 'battlefield' });
    expect(checkCommanderStateBasedActions(s, { previous: s })).toEqual([]);
    s = apply(s, { type: 'counter', seat: 0, iid: teferi, kind: 'loyalty', delta: 4 });
    const before = s;
    s = apply(s, { type: 'counter', seat: 0, iid: teferi, kind: 'loyalty', delta: -4 });
    expect(kinds(checkCommanderStateBasedActions(s, { previous: before }))).toEqual(['to_graveyard:704.5i']);
    // Without `previous`, 0 loyalty can't be told apart from "not set up yet" (game/core drops empty counters).
    expect(checkCommanderStateBasedActions(s)).toEqual([]);
  });

  it('legend rule: two of the same legend under one controller, not across players (704.5j)', () => {
    let s = table();
    const mine = ids(s, 0, 'Isamaru');
    const theirs = ids(s, 1, 'Isamaru');
    s = apply(s, { type: 'move', seat: 0, iids: [mine[0]], to: 'battlefield' });
    s = apply(s, { type: 'move', seat: 1, iids: [theirs[0]], to: 'battlefield' });
    expect(checkCommanderStateBasedActions(s)).toEqual([]);
    s = apply(s, { type: 'move', seat: 0, iids: [mine[1]], to: 'battlefield' });
    const [p] = checkCommanderStateBasedActions(s);
    expect(p).toEqual(expect.objectContaining({ kind: 'legend_rule', controller: 0, name: 'Isamaru', iids: mine, events: null }));
  });

  it('a face-down permanent is nameless, so it never triggers the legend rule', () => {
    let s = table();
    const mine = ids(s, 0, 'Isamaru');
    s = apply(s, { type: 'move', seat: 0, iids: mine, to: 'battlefield' });
    s = apply(s, { type: 'flip', seat: 0, iid: mine[0], faceDown: true });
    expect(checkCommanderStateBasedActions(s)).toEqual([]);
  });

  it('offers to return a commander from the graveyard or exile, once (704.6d)', () => {
    let s = table();
    const ezuri = s.players[0].zones.command[0];
    s = apply(s, { type: 'move', seat: 0, iids: [ezuri], to: 'battlefield' });
    expect(deriveCommanderDefIds(s)[0]).toEqual(['Ezuri']);
    const before = s;
    s = apply(s, { type: 'move', seat: 0, iids: [ezuri], to: 'exile' });
    const [p] = checkCommanderStateBasedActions(s, { previous: before });
    expect(p).toEqual(
      expect.objectContaining({ kind: 'commander_to_command_zone', iid: ezuri, from: 'exile', optional: true, rule: '704.6d' }),
    );
    // Declined: the next check (with this state as `previous`) doesn't ask again.
    expect(checkCommanderStateBasedActions(s, { previous: s })).toEqual([]);
    // Accepted: the move applies and the commander is back.
    expect(applyAll(s, p.events).players[0].zones.command).toEqual([ezuri]);
  });

  it('only looks at commanders, and only the owner gets the offer', () => {
    let s = table();
    const [forest] = ids(s, 0, 'Forest');
    s = apply(s, { type: 'move', seat: 0, iids: [forest], to: 'graveyard' });
    expect(checkCommanderStateBasedActions(s)).toEqual([]);
    expect(checkCommanderStateBasedActions(s, { commanderDefIds: { 0: ['Forest'] } })).toHaveLength(1);
    expect(checkCommanderStateBasedActions(s, { commanderDefIds: { 1: ['Forest'] } })).toEqual([]);
  });

  it('never changes the state it is given', () => {
    const s = apply(table(), { type: 'life', seat: 0, delta: -40 });
    const copy = JSON.parse(JSON.stringify(s));
    checkCommanderStateBasedActions(s, { commanderDamage: { 1: { [commanderKey(0, 'Ezuri')]: 30 } } });
    expect(s).toEqual(copy);
  });
});
