/**
 * Judges' council 2026-12-24, area records: faults the record judge found by playing the changed cards. Each test name
 * starts with the finding id. Council records by card name, or made-up cards.
 */
import { Scene, eagerAnswer, type Placement } from '../../../rules/scripts/judge-sim/scene';
import { rulesStep } from '../../../rules/engine/live';
import { fixedRolls } from '@/game/actions';
import type { Answer, Question } from '../../../rules/stack/resolve';

jest.setTimeout(120000);

const made = (name: string, typeLine: string, oracleText: string, extra: Record<string, unknown> = {}) =>
  ({ id: name, name, typeLine, oracleText, manaCost: '{1}', manaValue: 1, colors: [], imageNormal: null, imageSmall: null, faces: null, ...extra }) as never;
const rec = (name: string, abilities: unknown[]) => ({ oracleId: `x-${name}`, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as never;
const fill = (n: number) => Array(n).fill('Lab Relic') as string[];
const scene = (seats: Placement[], opts: ConstructorParameters<typeof Scene>[1] = {}, step = 'main1') => {
  const s = new Scene(seats.map((x) => ({ library: Array(6).fill('Island'), ...x })), opts);
  s.setup({ type: 'step', seat: 0, step } as never);
  s.start();
  return s;
};
/** Go on to a step of seat 0's turn, answering on the way (no attacks). */
function goTo(s: Scene, step: string, answer: (q: Question) => Answer = eagerAnswer) {
  for (let i = 0; i < 8 && s.t.step !== step && s.t.activeSeat === 0; i++) {
    s.act({ kind: 'advance', seat: 0, until: step } as never);
    s.drain(step, (q) => (/attack/.test(s.snap?.pending?.text ?? '') && q.kind === 'choose_objects' ? [] : answer(q)));
  }
}
const byName = (s: Scene, ...names: string[]) => (q: Question): Answer =>
  (q.kind === 'choose_objects' ? q.among.filter((x) => names.includes(s.name(x))).slice(0, Math.max(1, q.max)) : eagerAnswer(q));

// ─── records-01: "if you exiled a … card this way" asks about the exiled cards (607.2a, 608.2c) ───────────────
const DRACO: [string, string[], number, number][] = [
  ['land then nonland', ['Forest', 'Lab Bear'], 1, 1],
  ['nonland then land', ['Lab Bear', 'Forest'], 1, 1],
  ['two lands', ['Forest', 'Swamp'], 1, 0],
  ['two nonlands', ['Lab Bear', 'Lab Elf'], 0, 1],
];
for (const [what, top, dinos, treasures] of DRACO) it(`records-01: Bonehoard Dracosaur, ${what}`, () => {
  const s = scene([{ battlefield: ['Bonehoard Dracosaur'], library: [...top, 'Island', 'Island'] }, {}], {}, 'untap');
  goTo(s, 'draw');
  expect(s.errors).toEqual([]);
  expect([s.all('Dinosaur').length, s.all('Treasure').length]).toEqual([dinos, treasures]);
});

for (const [name, seat] of [['Combustible Gearhulk', 0], ['Palantír of Orthanc', 0]] as const) it(`records-01: ${name}: "those cards" are the ones just milled, not the source`, () => {
  const mv = [2, 1, 6]; // Lab Bear, Lab Elf, Lab Dragon
  const lib = ['Lab Bear', 'Lab Elf', 'Lab Dragon', 'Island', 'Island'];
  const s = scene([name === 'Combustible Gearhulk' ? { hand: [name], library: lib } : { battlefield: [name], library: lib }, {}]);
  const no = (q: Question): Answer => (q.kind === 'may' ? false : q.kind === 'order_library' ? { top: q.cards, away: [] } : q.kind === 'choose_objects' && q.among.includes('p1') ? ['p1'] : eagerAnswer(q));
  if (name === 'Combustible Gearhulk') { s.cast(name); s.drain('cast', no); } else goTo(s, 'end', no);
  expect(s.errors).toEqual([]);
  const n = s.t.players[seat].zones.graveyard.length;
  expect(n).toBe(name === 'Combustible Gearhulk' ? 3 : 1);
  expect(s.t.players[1].life).toBe(40 - mv.slice(0, n).reduce((x, y) => x + y, 0));
});

// ─── records-02: the city's blessing arrives the moment there are ten permanents (702.131c) ───────────────────
const lifeFirst = (s: Scene) => { s.cast('Healing Salve'); s.drain('salve', (q) => (q.kind === 'choose_objects' ? [q.among.includes('p0') ? 'p0' : q.among[0]] : eagerAnswer(q))); };
for (const [before, cats] of [[8, 1], [9, 2]] as const) it(`records-02: Ocelot Pride with ${before} permanents before its Cat`, () => {
  const s = scene([{ battlefield: ['Ocelot Pride', ...fill(before - 1)], hand: ['Healing Salve'] }, {}]);
  lifeFirst(s);
  goTo(s, 'end');
  expect(s.errors).toEqual([]);
  expect(s.all('Cat').length).toBe(cats);
  expect(!!s.snap!.overlay.cityBlessing?.['0']).toBe(before >= 9);
});

it('records-02: ten permanents give no blessing once nothing with ascend is left (702.131b)', () => {
  const s = scene([{ battlefield: ['Ocelot Pride', ...fill(8)], hand: ['Healing Salve'] }, {}]);
  lifeFirst(s);
  for (let i = 0; i < 8 && s.t.step !== 'end'; i++) { s.act({ kind: 'advance', seat: 0, until: 'end' } as never); if ((s.t.step as string) !== 'end') s.drain('x', (q) => (q.kind === 'choose_objects' ? [] : eagerAnswer(q))); }
  expect(s.snap!.stack.items.length).toBe(1);
  s.setup({ type: 'move', seat: 0, iids: [s.find('Ocelot Pride')], to: 'graveyard' } as never);
  s.setup({ type: 'token_create', seat: 0, def: made('Rock', 'Artifact', '', { isToken: true }), count: 3 } as never);
  s.drain('end');
  expect(s.all('Cat').length).toBe(1);
});

it('records-02: the blessing gained in the middle stays when permanents go later in the same resolution', () => {
  const s = scene([{ battlefield: ['Tendershoot Dryad', ...fill(8)], hand: ['Fell'] }, {}], {
    extra: [made('Fell', 'Sorcery', '')],
    behaviours: { Fell: rec('Fell', [{ kind: 'spell', effects: [
      { kind: 'create_token', who: 'you', amount: 1, token: { name: 'Cat', power: '1', toughness: '1', colors: ['white'], types: ['creature', 'Cat'] } },
      { kind: 'if', condition: { kind: 'city_blessing' }, then: [{ kind: 'gain_life', who: 'you', amount: 5 }] },
      { kind: 'destroy', what: { quantifier: 'each', types: ['artifact'] } },
    ] }]) },
  });
  s.cast('Fell');
  s.drain('fell');
  expect(s.errors).toEqual([]);
  expect(s.t.players[0].life).toBe(45);
  expect(s.snap!.overlay.cityBlessing?.['0']).toBe(true);
});

// ─── records-03: a comparison inside a resolution reads the board as it is then (608.2c, 608.2h) ──────────────
for (const [what, theirs, plains] of [['two behind', 5, 2], ['one behind', 4, 1], ['even', 3, 0]] as const) it(`records-03: Claim Jumper, ${what}`, () => {
  const s = scene([{ hand: ['Claim Jumper'], battlefield: ['Forest', 'Forest', 'Forest'], library: ['Plains', 'Plains', 'Plains', 'Island'] }, { battlefield: Array(theirs).fill('Forest') }, { battlefield: ['Forest'] }]);
  s.cast('Claim Jumper');
  s.drain('jumper');
  expect(s.errors).toEqual([]);
  expect(s.all('Plains').length).toBe(plains);
});

it('records-03: Castle Locthwain counts the card it just drew', () => {
  const s = scene([{ battlefield: ['Castle Locthwain'], hand: ['Lab Bear', 'Lab Elf'] }, {}]);
  const iid = s.find('Castle Locthwain');
  const index = s.behaviourOf(s.t.cards[iid].defId)!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && !a.isManaAbility);
  expect(s.act({ kind: 'activate', seat: 0, iid, index, pay: { self: true } } as never)).toBe(true);
  s.drain('castle');
  expect(s.errors).toEqual([]);
  expect(s.t.players[0].zones.hand.length).toBe(3);
  expect(s.t.players[0].life).toBe(37);
});

it('records-03: a spell on the stack is not a card in hand (Castle Locthwain with a spell waiting)', () => {
  const s = scene([{ battlefield: ['Castle Locthwain'], hand: ['Lab Rite', 'Lab Bolt', 'Lab Elf'] }, {}]);
  s.cast('Lab Bolt');
  while (s.snap!.pending) s.act({ kind: 'answer', seat: 0, answer: ['p1'] });
  const iid = s.find('Castle Locthwain');
  const index = s.behaviourOf(s.t.cards[iid].defId)!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && !a.isManaAbility);
  s.act({ kind: 'activate', seat: 0, iid, index, pay: { self: true } } as never);
  s.drain('castle');
  expect(s.errors).toEqual([]);
  expect(s.t.players[0].zones.hand.length).toBe(3);
  expect(s.t.players.map((p) => p.life)).toEqual([37, 39]);
});

for (const [saved, copies] of [['Lab Bear', 2], ['Darksteel Myr', 0]] as const) it(`records-03: Saw in Half on ${saved}: "if that creature dies this way" is known in the same resolution`, () => {
  const s = scene([{ hand: ['Saw in Half'], battlefield: [saved] }, {}]);
  s.cast('Saw in Half');
  let asked = 0;
  s.drain('saw', (q) => { if (q.kind === 'may') asked++; return eagerAnswer(q); });
  expect(asked).toBe(0);
  expect(s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].isToken).length).toBe(copies);
});

// ─── records-04: "reveal a card from your hand or the top card of your library … put it" (608.2c, 701.20a) ────
function eladamri(hand: string[], top: string, pick: (s: Scene) => (q: Question) => Answer) {
  const s = scene([{ battlefield: ['Eladamri, Korvecdal', 'Lab Elf', 'Lab Elf'], hand, library: [top, 'Island', 'Island'] }, {}]);
  const iid = s.find('Eladamri, Korvecdal');
  const index = s.behaviourOf(s.t.cards[iid].defId)!.faces[0].abilities.findIndex((a) => a.kind === 'activated');
  expect(s.act({ kind: 'activate', seat: 0, iid, index, pay: { self: true } } as never)).toBe(true);
  const asked: Question[] = [];
  const answer = pick(s);
  s.drain('eladamri', (q) => { asked.push(q); return answer(q); });
  expect(s.errors).toEqual([]);
  return { s, asked };
}
const way = (word: RegExp, s: Scene, ...names: string[]) => (q: Question): Answer => (q.kind === 'choose_option' ? q.options.findIndex((o) => word.test(o)) : byName(s, ...names)(q));

it('records-04: Eladamri puts the creature card revealed from hand onto the battlefield', () => {
  const { s, asked } = eladamri(['Lab Bear', 'Swamp'], 'Lab Dragon', (x) => way(/hand/, x, 'Lab Bear'));
  expect(s.all('Lab Bear').length).toBe(1);
  expect(s.all('Lab Dragon').length).toBe(0);
  expect(asked.some((q) => q.kind === 'choose_option')).toBe(true);
  expect(asked.some((q) => q.kind === 'may')).toBe(false);
});

it('records-04: Eladamri: a land card revealed from hand stays there', () => {
  const { s } = eladamri(['Lab Bear', 'Swamp'], 'Lab Dragon', (x) => way(/hand/, x, 'Swamp'));
  expect(s.all('Swamp', 0, 'hand').length).toBe(1);
  expect(s.t.players[0].zones.battlefield.length).toBe(3);
});

for (const hand of [['Lab Bear'], []]) it(`records-04: Eladamri takes the top card of the library${hand.length ? '' : ', the only card there is with an empty hand'}`, () => {
  const { s, asked } = eladamri(hand, 'Lab Dragon', (x) => way(/library/, x));
  expect(s.all('Lab Dragon').length).toBe(1);
  expect(s.t.players[0].zones.hand.length).toBe(hand.length);
  expect(s.t.players[0].zones.library.length).toBe(2);
  expect(asked.length).toBe(hand.length ? 1 : 0);
});

it('records-04: Eladamri: a noncreature top card stays on top', () => {
  const { s } = eladamri(['Lab Bear'], 'Swamp', (x) => way(/library/, x));
  expect(s.name(s.t.players[0].zones.library[0])).toBe('Swamp');
  expect(s.all('Lab Bear', 0, 'hand').length).toBe(1);
});

// ─── records-05: the card a cost discarded is known (601.2h, 608.2h) ──────────────────────────────────────────
for (const [card, dealt] of [['Forest', 0], ['Lab Bear', 2]] as const) it(`records-05: Grab the Prize, ${card} discarded`, () => {
  const s = scene([{ hand: ['Grab the Prize', card] }, {}, {}]);
  s.cast('Grab the Prize');
  const asked: string[] = [];
  s.drain('prize', (q) => { asked.push(q.kind); return eagerAnswer(q); });
  expect(s.errors).toEqual([]);
  expect(asked).not.toContain('may');
  expect(s.all(card, 0, 'graveyard').length).toBe(1);
  expect(s.t.players.map((p) => p.life)).toEqual([40, 40 - dealt, 40 - dealt]);
});

it('records-05: Grab the Prize still knows the card when it has left the graveyard', () => {
  const s = scene([{ hand: ['Grab the Prize', 'Lab Bear', 'Lab Rite'] }, {}]);
  s.cast('Grab the Prize');
  while (s.snap!.pending) s.act({ kind: 'answer', seat: 0, answer: byName(s, 'Lab Bear')(s.question!) });
  s.setup({ type: 'move', seat: 0, iids: [s.find('Lab Bear', 0, 'graveyard')], to: 'hand' } as never);
  const asked: string[] = [];
  s.drain('prize', (q) => { asked.push(q.kind); return eagerAnswer(q); });
  expect(asked).not.toContain('may');
  expect(s.t.players[1].life).toBe(38);
});

// ─── records-06: Tempt with Discovery shuffles once, at the end (701.24a, 608.2c) ─────────────────────────────
for (const [what, yes, mine] of [['both accept', [1, 2], 3], ['only the second accepts', [2], 2], ['nobody accepts', [], 1]] as [string, number[], number][]) it(`records-06: Tempt with Discovery, ${what}`, () => {
  const library = ['Forest', 'Swamp', 'Island', 'Mountain', 'Plains'];
  const s = scene([{ hand: ['Tempt with Discovery'], library }, { library }, { library }]);
  const shuffles = [0, 0, 0];
  const act = s.act.bind(s);
  s.act = (a, label) => {
    const r = rulesStep(s.t, a, s.behaviourOf, fixedRolls(20, 1, 1, 1));
    if (!r.error) for (const e of r.events) if (e.type === 'shuffle') shuffles[e.seat]++;
    return act(a, label);
  };
  s.cast('Tempt with Discovery');
  s.drain('tempt', (q) => (q.kind === 'may' ? yes.includes(s.snap!.pending!.seat) : eagerAnswer(q)));
  expect(s.errors).toEqual([]);
  expect(s.t.players.map((p) => p.zones.battlefield.length)).toEqual([mine, yes.includes(1) ? 1 : 0, yes.includes(2) ? 1 : 0]);
  expect(shuffles).toEqual([1, yes.includes(1) ? 1 : 0, yes.includes(2) ? 1 : 0]);
});

// ─── records-07: an ability is heard from the board right after its event, not after the whole resolution (603.2, 603.6a, 603.10) ───
const each = (...anyTypes: string[]) => ({ quantifier: 'each', anyTypes });
const LISTENERS: Record<string, unknown> = {
  enters: { on: 'enters', what: { quantifier: 'another', types: ['creature'], controller: 'you' } },
  draw: { on: 'draws', who: 'you' },
  life: { on: 'gains_life', who: 'you' },
  token: { on: 'token_created', who: 'you', what: { quantifier: 'a', noun: 'token' } },
  dies: { on: 'dies', what: { quantifier: 'another', types: ['creature'] } },
};
const bear = { kind: 'move', what: { quantifier: 'each', types: ['creature'], zone: 'graveyard', owner: 'you' }, to: 'battlefield' };
const relicsGo = { kind: 'destroy', what: each('artifact') };
const cat = { kind: 'create_token', who: 'you', amount: 1, token: { name: 'Cat', power: '1', toughness: '1', colors: ['white'], types: ['creature', 'Cat'] } };
const HEARD: [string, string, unknown[], number][] = [
  ['enters', 'a creature enters, then the listener goes', [bear, relicsGo], 1],
  ['enters', 'the listener goes, then a creature enters', [relicsGo, bear], 0],
  ['enters', 'it stays', [bear, { kind: 'gain_life', who: 'you', amount: 1 }], 1],
  ['draw', 'a card is drawn, then the listener goes', [{ kind: 'draw', who: 'you', amount: 1 }, relicsGo], 1],
  ['draw', 'the listener goes, then a card is drawn', [relicsGo, { kind: 'draw', who: 'you', amount: 1 }], 0],
  ['life', 'life is gained, then the listener goes', [{ kind: 'gain_life', who: 'you', amount: 1 }, relicsGo], 1],
  ['token', 'a token is created, then the listener goes', [cat, relicsGo], 1],
  ['dies', 'the listener is exiled, then a creature dies', [{ kind: 'exile', what: each('artifact') }, { kind: 'destroy', what: each('creature') }], 0],
  ['dies', 'both go in one instruction', [{ kind: 'destroy', what: each('artifact', 'creature') }], 1],
  ['dies', 'a creature dies, then the listener goes', [{ kind: 'destroy', what: each('creature') }, relicsGo], 1],
];
for (const [on, what, effects, times] of HEARD) it(`records-07: "${on}": ${what}`, () => {
  const s = scene([{ hand: ['Fell'], battlefield: ['Ear', ...(on === 'dies' ? ['Lab Bear'] : [])], graveyard: on === 'enters' ? ['Lab Bear'] : [] }, { library: ['Island'] }], {
    extra: [made('Fell', 'Sorcery', ''), made('Ear', 'Artifact', '')],
    behaviours: { Fell: rec('Fell', [{ kind: 'spell', effects }]), Ear: rec('Ear', [{ kind: 'triggered', event: LISTENERS[on], effects: [{ kind: 'lose_life', who: 'each_opponent', amount: 1 }] }]) },
  });
  s.cast('Fell');
  s.drain('fell');
  expect(s.errors).toEqual([]);
  expect(40 - s.t.players[1].life).toBe(times);
});

it('records-07: a listener put onto the battlefield first hears a creature die in a later instruction', () => {
  const s = scene([{ hand: ['Fell'], battlefield: ['Lab Bear'], graveyard: ['Ear'] }, { library: ['Island'] }], {
    extra: [made('Fell', 'Sorcery', ''), made('Ear', 'Artifact', '')],
    behaviours: {
      Fell: rec('Fell', [{ kind: 'spell', effects: [{ kind: 'move', what: { quantifier: 'each', types: ['artifact'], zone: 'graveyard', owner: 'you' }, to: 'battlefield' }, { kind: 'destroy', what: each('creature') }] }]),
      Ear: rec('Ear', [{ kind: 'triggered', event: LISTENERS.dies, effects: [{ kind: 'lose_life', who: 'each_opponent', amount: 1 }] }]),
    },
  });
  s.cast('Fell');
  s.drain('fell');
  expect(s.errors).toEqual([]);
  expect(s.t.players[1].life).toBe(39);
});
