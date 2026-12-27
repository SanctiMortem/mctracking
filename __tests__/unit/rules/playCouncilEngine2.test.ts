/**
 * Play council (2026-12-24), second engine batch: costs and effects that were left to the players (PC-45 to PC-48).
 * Made-up cards with records written like the council's; the last block checks the council records by name.
 */
import councilRecords from '@/rules/data/records.json';
import { kw, names, nameOf, rec, settle, setup, table, type CardSpec, type LiveTable, type Q } from './liveZonesKit';

const THIS = { quantifier: 'this' };
const LIB = Array(6).fill('Forest') as string[];
const recordOf = (name: string) => Object.values(councilRecords as unknown as Record<string, { name: string; faces: { abilities: Record<string, unknown>[] }[] }>).find((r) => r.name === name)!;

function scene(cards: Record<string, CardSpec>, records: Record<string, ReturnType<typeof rec>>, hand: string[], field: string[], theirs: string[] = []): LiveTable {
  const g = table(cards, [[...hand, ...field, ...LIB], theirs], records, false);
  g.put(0, ...field);
  if (theirs.length) g.put(1, ...theirs);
  setup(g, { type: 'move', seat: 0, iids: [...g.t.players[0].zones.hand].filter((i) => nameOf(g, i) === 'Forest').slice(-LIB.length), to: 'library' });
  g.act({ kind: 'start' });
  return g;
}

describe('PC-45: "sacrifice one or more creatures" as an additional cost asks how many, and the copies follow (601.2b, 707.10)', () => {
  const CARDS: Record<string, CardSpec> = { Pact: ['Instant', '', undefined, 2, '{1}{B}'], Rite: ['Instant', '', undefined, 2, '{1}{B}'] };
  const paying = (quantifier: string) => [
    { kind: 'triggered', event: { on: 'cast', what: THIS, who: 'you' }, zone: 'stack', condition: { kind: 'compare', left: { ref: 'sacrificed_this_way' }, op: '>=', right: 1 }, effects: [{ kind: 'copy_spell', what: THIS, times: { ref: 'sacrificed_this_way' } }] },
    { kind: 'spell', additionalCosts: [{ kind: 'sacrifice', what: { quantifier, types: ['creature'], controller: 'you' } }], effects: [{ kind: 'draw', who: 'you', amount: 1 }] },
  ];
  const RECORDS = { Pact: rec('Pact', paying('any_number') as never), Rite: rec('Rite', paying('one_or_more') as never) };
  const cast = (n: number, field = ['Bear', 'Elf', 'Ogre'], spell = 'Pact') => {
    const g = scene(CARDS, RECORDS, [spell], field);
    const before = names(g, 'hand').length;
    const asked: Q[] = [];
    g.act({ kind: 'cast', seat: 0, iid: g.hand(spell), pay: { self: true } });
    settle(g, (q) => { asked.push(q); return q.kind === 'choose_objects' ? q.among.slice(0, n) : true; });
    return { g, asked, drawn: names(g, 'hand').length - (before - 1) };
  };
  it.each([[0, 1], [1, 2], [2, 3], [3, 4]])('%i sacrificed: %i cards drawn in all', (n, cards) => {
    const { g, asked, drawn } = cast(n);
    expect(asked[0]).toMatchObject({ kind: 'choose_objects', min: 0, max: 3, text: 'Gabo: Pact — sacrifice any number of creatures as an additional cost?' });
    expect(drawn).toBe(cards);
    expect(names(g, 'graveyard')).toHaveLength(n + 1);
  });
  it('with no creature nothing is asked and the spell is cast', () => {
    const { asked, drawn } = cast(0, []);
    expect(asked).toEqual([]);
    expect(drawn).toBe(1);
  });
  it('a mandatory "one or more" needs one', () => {
    expect(cast(1, ['Bear', 'Elf'], 'Rite').asked[0]).toMatchObject({ min: 1, max: 2 });
    const g = scene(CARDS, RECORDS, ['Rite'], []);
    expect(() => g.act({ kind: 'cast', seat: 0, iid: g.hand('Rite'), pay: { self: true } })).toThrow(/nothing to sacrifice/);
  });
  it('the phone can\'t claim a number', () => {
    const g = scene(CARDS, RECORDS, ['Pact'], []);
    const library = names(g, 'library').length;
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Pact'), info: { sacrificed: 5 }, pay: { self: true } } as never);
    settle(g);
    expect(names(g, 'graveyard')).toEqual(['Pact']);
    expect(names(g, 'library')).toHaveLength(library - 1);
  });
});

describe('PC-46: "a creature card and/or a land card from your hand": one question, at most one of each', () => {
  const CARDS: Record<string, CardSpec> = { Door: ['Creature — Turtle', '', ['2', '2'], 2, '{1}{G}'] };
  const RECORDS = { Door: rec('Door', [{ kind: 'triggered', event: { on: 'enters', what: THIS }, effects: [
    { kind: 'move', what: { quantifier: 'up_to', count: 2, anyTypes: ['creature', 'land'], noun: 'card', zone: 'hand', controller: 'you', oneOfEach: true }, from: 'hand', to: 'battlefield' }] }] as never) };
  const open = () => {
    const g = scene(CARDS, RECORDS, ['Door', 'Bear', 'Ogre', 'Relic', 'Forest'], []);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Door'), pay: { self: true } });
    for (let i = 0; i < 6 && !g.question; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    return g;
  };
  const pick = (g: LiveTable, ...ns: string[]) => ns.map((n) => (g.question as Extract<Q, { kind: 'choose_objects' }>).among.find((x) => nameOf(g, x) === n)!);
  it('asks once, 0 to 2, and both enter', () => {
    const g = open();
    expect(g.question).toMatchObject({ kind: 'choose_objects', min: 0, max: 2, text: 'Gabo: Door — put a creature card and/or a land card from your hand onto the battlefield' });
    g.act({ kind: 'answer', seat: 0, answer: pick(g, 'Bear', 'Forest') as never });
    settle(g);
    expect(names(g, 'battlefield').sort()).toEqual(['Bear', 'Door', 'Forest']);
  });
  it('two creatures are refused and the question stays; none is allowed', () => {
    const g = open();
    expect(() => g.act({ kind: 'answer', seat: 0, answer: pick(g, 'Bear', 'Ogre') as never })).toThrow(/at most one creature and one land/);
    expect(g.question?.kind).toBe('choose_objects');
    g.act({ kind: 'answer', seat: 0, answer: [] as never });
    settle(g);
    expect(names(g, 'battlefield')).toEqual(['Door']);
  });
});

describe('PC-47: "a creature that saddled it this turn" (702.171c)', () => {
  const CARDS: Record<string, CardSpec> = { Pony: ['Creature — Horse Mount', '', ['2', '2'], 2, '{1}{W}'] };
  const RECORDS = { Pony: rec('Pony', [kw('saddle', '1'), { kind: 'triggered', event: { on: 'attacks', what: THIS }, condition: { kind: 'saddled' }, conditionOnTrigger: true, effects: [
    { kind: 'delayed', event: { on: 'step', step: 'end_combat', whose: 'next' }, effects: [
      { kind: 'exile', what: THIS },
      { kind: 'exile', what: { quantifier: 'up_to', count: 1, types: ['creature'], saddledThis: true } },
      { kind: 'move', what: { quantifier: 'each', noun: 'card', zone: 'exile', exiledWith: 'this' }, from: 'exile', to: 'battlefield', underControlOf: 'its_owner' }] }] }] as never) };
  const ride = (choose: boolean) => {
    const g = scene(CARDS, RECORDS, [], ['Pony', 'Bear', 'Elf']);
    const pony = g.field('Pony')[0], bear = g.field('Bear')[0];
    const index = g.behaviourOf(g.t.cards[pony].defId)!.faces[0].abilities.findIndex((a) => a.kind === 'activated');
    g.act({ kind: 'activate', seat: 0, iid: pony, index, pay: { self: true } } as never);
    const asked: Q[] = [];
    const answer = (q: Q) => { asked.push(q); return q.kind !== 'choose_objects' ? true : /saddle 1/.test(q.text) ? [bear] : /that saddled it/.test(q.text) && choose ? q.among : []; };
    settle(g, answer);
    expect(g.t.cards[bear].tapped).toBe(true);
    g.act({ kind: 'advance', seat: 0, until: 'main2', attackers: [{ iid: pony, defender: 1 }] } as never);
    for (let i = 0; i < 40 && (g.question || g.t.step !== 'main2'); i++) {
      if (g.question) g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: answer(g.question) as never });
      else g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    }
    return { g, asked, bear, pony };
  };
  it('only the creature that saddled it is offered; both are exiled and come back untapped', () => {
    const { g, asked, bear } = ride(true);
    const q = asked.find((x) => /that saddled it/.test(x.text));
    expect(q).toMatchObject({ kind: 'choose_objects', min: 0, max: 1, among: [bear], text: 'Gabo: Pony — exile up to one creature that saddled it this turn. Then: put each card exiled with this onto the battlefield under its owner\'s control.' });
    expect(names(g, 'battlefield').sort()).toEqual(['Bear', 'Elf', 'Pony']);
    expect(names(g, 'exile')).toEqual([]);
    expect(g.t.cards[g.field('Pony')[0]].tapped).toBe(false);
    expect(g.t.cards[g.field('Bear')[0]].tapped).toBe(false);
  });
  it('choosing none: only the Mount goes and returns', () => {
    const { g } = ride(false);
    expect(names(g, 'battlefield').sort()).toEqual(['Bear', 'Elf', 'Pony']);
    expect(g.t.cards[g.field('Bear')[0]].tapped).toBe(true);
    expect(g.t.cards[g.field('Pony')[0]].tapped).toBe(false);
  });
});

describe('PC-48: suspend is not a cost to cast a card with (702.62a)', () => {
  const CARDS: Record<string, CardSpec> = { Hulk: ['Creature — Beast', '', ['9', '7'], 10, '{9}{R}'] };
  it('casting it from hand "for suspend" is refused, and it stays in hand', () => {
    const g = scene(CARDS, { Hulk: rec('Hulk', [kw('suspend', '10—{R}')]) }, ['Hulk'], []);
    expect(() => g.act({ kind: 'cast', seat: 0, iid: g.hand('Hulk'), info: { alt: 'suspend' }, pay: { self: true } } as never)).toThrow(/suspend isn't a way to cast it/);
    expect(names(g, 'hand')).toContain('Hulk');
    expect(g.snap.stack.items).toHaveLength(0);
  });
});

describe('council records of the batch', () => {
  it.each(['Fortune, Loyal Steed', 'Michelangelo, Improviser', 'Plumb the Forbidden'])('%s has nothing left in words', (name) => {
    expect(JSON.stringify(recordOf(name))).not.toMatch(/"unparsed"/);
  });
});

describe('PC-60: "each opponent exiles a card from their graveyard": the card each one chose is the one exiled', () => {
  it.each([1, 2])('S.S. Botany Bay (the council record), %i cards in the opponent\'s graveyard', (n) => {
    const name = 'S.S. Botany Bay';
    const g = scene({ [name]: ['Legendary Artifact — Spacecraft', '', undefined, 4, '{4}'] }, { [name]: rec(name, recordOf(name).faces[0].abilities as never) }, [], [name, 'Bear'], ['Elf', 'Ogre'].slice(0, n));
    setup(g, { type: 'move', seat: 0, iids: g.field('Bear'), to: 'graveyard' });
    for (const x of ['Elf', 'Ogre'].slice(0, n)) setup(g, { type: 'move', seat: 1, iids: g.field(x, 1), to: 'graveyard' });
    g.act({ kind: 'activate', seat: 0, iid: g.field(name)[0], index: 0, face: 0 });
    const asked: Q[] = [];
    settle(g, (q) => { asked.push(q); return q.kind === 'choose_objects' ? q.among.slice(0, 1) : true; });
    expect(asked.filter((q) => q.seat === 1)).toHaveLength(n - 1);
    expect(names(g, 'exile', 1)).toHaveLength(1);
    expect(names(g, 'graveyard', 1)).toHaveLength(n - 1);
    expect(names(g, 'exile')).toEqual(['Bear']);
  });
});
