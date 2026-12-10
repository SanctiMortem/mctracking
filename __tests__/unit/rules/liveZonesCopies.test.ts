/**
 * Copies and tokens at the live table: a token copy is a plain copy (707.2) with its "except"
 * parts; a copy of a face-down creature is a 2/2 with no name or abilities and NEVER shows what the
 * hidden card is (707.2 / 708.2); the legend rule applies to copies by controller (704.5j); a token
 * copy of a commander is not a commander (903.3).
 *
 * Made-up cards; records given directly.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { board, cast, chars, commander, deploy, type CardSpec, etb, expectReplays, life, nameOf, notes, picking, printed, rec, settle, setup, spell, table, toTurn } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Twin: ['Sorcery', ''],
  Runt: ['Sorcery', ''],
  Mirror: ['Creature — Shapeshifter', '', ['0', '0'], 4],
  Greeter: ['Creature — Cleric', '', ['1', '1'], 1],
  Captain: ['Legendary Creature — Human', '', ['3', '3'], 3],
  Plain: ['Sorcery', ''],
};
const records: Record<string, CardBehaviour> = {
  // "Create a token that's a copy of target creature."
  Twin: spell('Twin', [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'copy', types: [], copyOf: { quantifier: 'target', types: ['creature'] } } }]),
  // "Create a token that's a copy of target creature, except it's 1/1 and it isn't legendary."
  Runt: spell('Runt', [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'copy', types: [], copyOf: { quantifier: 'target', types: ['creature'] }, exceptions: { power: 1, toughness: 1, notLegendary: true } } }]),
  // "You may have this enter as a copy of any creature on the battlefield."
  Mirror: rec('Mirror', [{ kind: 'replacement', effect: { kind: 'enters_as_copy', of: { quantifier: 'a', types: ['creature'] }, optional: true } }]),
  Greeter: rec('Greeter', [etb([{ kind: 'gain_life', who: 'you', amount: 1 }])]),
};
const tokens = (g: ReturnType<typeof table>, seat = 0) => g.t.players.flatMap((p) => p.zones.battlefield).filter((i) => g.t.cards[i].isToken && g.t.cards[i].controller === seat);

describe('token copies (707.2)', () => {
  it('copies the card as printed: its enters ability triggers; counters and what was done to the original aren\'t copied', () => {
    const g = table(CARDS, [['Twin', 'Greeter']], records);
    g.put(0, 'Greeter');
    const greeter = g.field('Greeter')[0];
    setup(g, { type: 'counter', seat: 0, iid: greeter, kind: '+1/+1', delta: 3 }, { type: 'tap', seat: 0, iids: [greeter], tapped: true });
    g.act({ kind: 'start' });
    cast(g, 'Twin', 0, [greeter]); settle(g);
    expect(board(g)[0].battlefield).toEqual(['Greeter 1/1 token', 'Greeter 4/4 T +1/+1×3']);
    expect(life(g)).toEqual([41]);
    expectReplays(g);
  });

  it('"except it\'s 1/1 and isn\'t legendary": the token is 1/1, and the legend rule leaves both alone', () => {
    const g = table(CARDS, [['Runt', 'Captain']], records);
    g.put(0, 'Captain').act({ kind: 'start' });
    const asked: string[] = [];
    cast(g, 'Runt', 0, [g.field('Captain')[0]]);
    settle(g, (q) => { asked.push(q.text); return picking(g)(q); });
    expect(asked).toEqual([]);
    expect(board(g)[0].battlefield).toEqual(['Captain 1/1 token', 'Captain 3/3']);
    expect(chars(g, tokens(g)[0])?.typeLine).not.toMatch(/Legendary/);
    expectReplays(g);
  });

  it('a plain copy of your own legend: the legend rule asks which to keep (704.5j); an opponent\'s copy is left alone', () => {
    const g = table(CARDS, [['Twin', 'Captain'], ['Twin']], records);
    g.put(0, 'Captain').act({ kind: 'start' });
    const cap = g.field('Captain')[0];
    const asked: string[] = [];
    cast(g, 'Twin', 0, [cap]);
    settle(g, (q) => { asked.push(q.text); return q.kind === 'choose_objects' ? [cap] : true; });
    expect(asked.length).toBe(1);
    expect(asked[0]).toMatch(/legend rule/);
    expect(board(g)[0].battlefield).toEqual(['Captain 3/3']);
    // The opponent makes their own copy: two players control one each, no legend rule.
    toTurn(g, 1);
    cast(g, 'Twin', 1, [cap]);
    settle(g, (q) => { asked.push(q.text); return true; });
    expect(asked.length).toBe(1);
    expect(board(g).map((b) => b.battlefield)).toEqual([['Captain 3/3'], ['Captain 3/3 token']]);
    expectReplays(g);
  });
});

describe('a copy of a face-down creature (707.2, 708.2)', () => {
  it('a token copy is a 2/2 creature with no name and no abilities; the hidden card\'s name is nowhere in what the table shows', () => {
    const g = table(CARDS, [['Greeter'], ['Twin']], records);
    g.put(0, 'Greeter');
    const hidden = g.field('Greeter')[0];
    setup(g, { type: 'flip', seat: 0, iid: hidden, faceDown: true });
    g.act({ kind: 'start' });
    toTurn(g, 1);
    cast(g, 'Twin', 1, [hidden]);
    settle(g);
    const made = tokens(g, 1);
    expect(made.length).toBe(1);
    const copy = made[0];
    expect(chars(g, copy)).toMatchObject({ power: 2, toughness: 2 });
    expect(chars(g, copy)?.keywords ?? []).toEqual([]);
    // Not the hidden card: neither its definition nor its name, and its enters ability didn't trigger.
    expect(g.t.cards[copy].defId).not.toBe(g.t.cards[hidden].defId);
    expect(nameOf(g, copy)).not.toMatch(/Greeter/);
    expect(JSON.stringify(g.t.defs[g.t.cards[copy].defId])).not.toMatch(/Greeter/);
    expect(life(g)).toEqual([40, 40]);
    expect(notes(g)).not.toMatch(/Greeter/);
    expectReplays(g);
  });

  it('a creature entering as a copy of a face-down creature becomes a 2/2 with no abilities, and learns nothing about the hidden card', () => {
    const g = table(CARDS, [['Greeter'], ['Mirror']], records);
    g.put(0, 'Greeter');
    const hidden = g.field('Greeter')[0];
    setup(g, { type: 'flip', seat: 0, iid: hidden, faceDown: true });
    g.act({ kind: 'start' });
    toTurn(g, 1);
    cast(g, 'Mirror', 1);
    settle(g, (q) => (q.kind === 'choose_objects' ? [hidden] : true));
    const mirror = g.field('Mirror', 1)[0];
    expect(mirror).toBeDefined();
    // (Council B11a-15: it copies the nameless face-down 2/2 itself, never the hidden card.)
    expect(g.t.cards[mirror].copyOf).toBe('token:face-down-copy');
    expect(chars(g, mirror)).toMatchObject({ name: '', power: 2, toughness: 2 });
    expect(life(g)).toEqual([40, 40]);
    expect(notes(g)).not.toMatch(/Greeter/);
    expectReplays(g);
  });
});

describe('a copy of a commander', () => {
  it('a token copy of a commander is not a commander: when it dies nobody is asked about the command zone', () => {
    const g = table(CARDS, [['Runt', 'Captain', 'Murder']], records);
    const cap = commander(g, 'Captain');
    deploy(g, cap).act({ kind: 'start' });
    cast(g, 'Runt', 0, [cap]); settle(g);
    const token = tokens(g)[0];
    expect(g.t.cards[token].commander).toBeFalsy();
    const asked: string[] = [];
    cast(g, 'Murder', 0, [token]);
    settle(g, (q) => { asked.push(q.text); return true; });
    expect(asked).toEqual([]);
    expect(board(g)).toEqual([{ battlefield: ['Captain 3/3'], graveyard: ['Murder', 'Runt'] }]);
    expectReplays(g);
  });
});

describe('double-faced permanents', () => {
  const DFC: Record<string, CardSpec> = { Villager: ['Creature — Human Werewolf', '', ['2', '2'], 2], Blink: ['Instant', ''] };
  const dfc: Record<string, CardBehaviour> = {
    Villager: rec('Villager', [], [{ name: 'Howler', abilities: [{ kind: 'keyword', name: 'trample' }] }]),
    Blink: spell('Blink', [{ kind: 'exile', what: { quantifier: 'target', types: ['creature'], controller: 'you' } }, { kind: 'move', what: { quantifier: 'that' }, from: 'exile', to: 'battlefield', underControlOf: 'you' }]),
  };
  const faces = [
    { name: 'Villager', typeLine: 'Creature — Human Werewolf', oracleText: '', imageNormal: null, imageSmall: null },
    { name: 'Howler', typeLine: 'Creature — Werewolf', oracleText: 'Trample', imageNormal: null, imageSmall: null },
  ];
  const setupDfc = (hand: string[]) => {
    const g = table({ ...CARDS, ...DFC }, [hand], { ...records, ...dfc });
    printed(g, 'Villager', { faces });
    g.put(0, 'Villager');
    const v = g.field('Villager')[0];
    setup(g, { type: 'transform', seat: 0, iid: v });
    g.act({ kind: 'start' });
    return { g, v };
  };

  it('a transformed permanent that is flickered returns with its front face up (712.8a)', () => {
    const { g, v } = setupDfc(['Villager', 'Blink']);
    expect(g.t.cards[v].faceIndex).toBe(1);
    expect(chars(g, v)?.keywords).toContain('trample');
    cast(g, 'Blink', 0, [v]); settle(g);
    expect(g.t.cards[v].faceIndex).toBe(0);
    expect(chars(g, v)).toMatchObject({ name: 'Villager', power: 2, toughness: 2 });
    expect(chars(g, v)?.keywords ?? []).not.toContain('trample');
    expectReplays(g);
  });

  it('a token copy of a transformed permanent copies the face that is up (707.8)', () => {
    const { g, v } = setupDfc(['Villager', 'Twin']);
    cast(g, 'Twin', 0, [v]); settle(g);
    const token = tokens(g)[0];
    expect(g.t.cards[token]).toMatchObject({ isToken: true, faceIndex: 1 });
    expect(chars(g, token)?.name).toBe('Howler');
    expect(chars(g, token)?.keywords).toContain('trample');
    expectReplays(g);
  });
});
