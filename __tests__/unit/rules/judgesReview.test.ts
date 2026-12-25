/** Faults found reading the merged judges' council branches as one (2026-12-24). */
import type { CardDef } from '../../../game/types';
import type { CardBehaviour } from '../../../rules/behaviour/types';
import { Scene, eagerAnswer, type Placement } from '../../../rules/scripts/judge-sim/scene';
import { publicWords } from '../../../rules/engine/live';
jest.setTimeout(120000);
const LANDS: CardDef[] = [['Forest', 'G'], ['Mountain', 'R'], ['Swamp', 'B'], ['Island','U']].map(([n, c]) => ({ id: n, name: n, typeLine: `Basic Land — ${n}`, oracleText: `({T}: Add {${c}}.)`, imageNormal: null, imageSmall: null, faces: null, colors: [] } as CardDef));
const made = (name: string, typeLine: string, oracleText = '', extra: Partial<CardDef> = {}): CardDef => ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], manaCost: '{0}', manaValue: 0, ...extra });
const beh = (name: string, abilities: unknown[]) => ({ [name]: { oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] } as unknown as CardBehaviour });
const lib = Array(8).fill('Island');
function scene(seats: Placement[], extra: CardDef[], behaviours: Record<string, CardBehaviour>) {
  const s = new Scene(seats, { extra: [...LANDS, ...extra], behaviours, turn: 3 }); s.start();
  for (let i = 0; i < 40 && s.t.step !== 'main1'; i++) s.snap!.pending ? s.act({ kind: 'answer', seat: s.snap!.pending.seat, answer: eagerAnswer(s.question!) } as never) : s.act({ kind: 'pass', seat: s.snap!.stack.priority ?? 0 } as never);
  return s;
}
const untilAsked = (s: Scene) => { for (let i = 0; i < 12 && !s.snap!.pending && s.snap!.stack.items.length; i++) s.act({ kind: 'pass', seat: s.snap!.stack.priority! } as never); return s.question; };
const each = (...anyTypes: string[]) => ({ quantifier: 'each', anyTypes });

for (const doubler of [false, true]) test(`603.2, 614.1a: Gitrog sees the land go though a token was made first (doubler ${doubler})`, () => {
  const s = scene([{ hand: ['Fell'], battlefield: ['The Gitrog Monster', 'Swamp', ...(doubler ? ['Parallel Lives'] : [])], library: lib }, { library: lib }], [made('Fell', 'Sorcery')], beh('Fell', [{ kind: 'spell', effects: [
    { kind: 'create_token', who: 'you', amount: 1, token: { name: 'Clue', types: ['artifact'], subtypes: ['Clue'], colors: [] } }, { kind: 'destroy', what: each('land') }, { kind: 'exile', what: each('creature') }] }]));
  const h = s.t.players[0].zones.hand.length - 1; s.cast('Fell'); s.drain('f');
  expect(s.t.players[0].zones.hand.length - h).toBe(1);
});
const TWO = beh('Bell', [{ kind: 'triggered', event: { on: 'cast', who: 'you', what: { quantifier: 'a', noun: 'spell', types: ['creature'] } }, effects: [
  { kind: 'may', who: 'you', effects: [{ kind: 'pay', who: 'you', costs: [{ kind: 'mana', mana: '{G}' }] }, { kind: 'draw', who: 'you', amount: 1 }] },
  { kind: 'may', who: 'you', effects: [{ kind: 'gain_life', who: 'you', amount: 5 }] }] }]);
test('118.3: a yes that can no longer be paid (a question saved without its mana part) does not answer the next question', () => {
  const s = scene([{ hand: ['Elf'], battlefield: ['Bell', 'Forest'], library: lib }, { library: lib }], [made('Elf', 'Creature — Elf', '', { power: '1', toughness: '1' } as never), made('Bell', 'Enchantment')], { ...beh('Elf', []), ...TWO });
  s.cast('Elf'); expect(untilAsked(s)?.kind).toBe('pay');
  s.t.cards[s.find('Forest', 0, 'battlefield')].tapped = true;
  const p = s.snap as any; delete p.pending.pay; const q = p.private['0'].question; delete q.mana; delete q.buys;
  const h = s.t.players[0].zones.hand.length;
  expect(s.act({ kind: 'answer', seat: 0, answer: true } as never)).toBe(true);
  expect(s.question?.kind).toBe('may');
  expect(s.t.players[0].zones.hand.length).toBe(h);
});
const LIFE = beh('Bell', [{ kind: 'triggered', event: { on: 'cast', who: 'you', what: { quantifier: 'a', noun: 'spell', types: ['creature'] } }, effects: [
  { kind: 'may', who: 'you', effects: [{ kind: 'pay', who: 'you', costs: [{ kind: 'pay_life', amount: 2 }] }, { kind: 'draw', who: 'you', amount: 1 }] },
  { kind: 'may', who: 'you', effects: [{ kind: 'gain_life', who: 'you', amount: 5 }] }] }]);
test('118.3: life changed by hand while a life payment is asked', () => {
  const s = scene([{ hand: ['Elf'], battlefield: ['Bell'], library: lib }, { library: lib }], [made('Elf', 'Creature — Elf', '', { power: '1', toughness: '1' } as never), made('Bell', 'Enchantment')], { ...beh('Elf', []), ...LIFE });
  s.cast('Elf'); expect(untilAsked(s)?.kind).toBe('pay');
  expect(s.act({ kind: 'manual', seat: 0, events: [{ type: 'life', seat: 0, delta: 1 - s.t.players[0].life }] } as never)).toBe(true);
  s.act({ kind: 'answer', seat: 0, answer: true } as never);
  expect(s.question?.kind).toBe('may');
});
for (const lands of [3, 1]) test(`601.2c, 601.2f: Torch of Defiance, the card cast targets something that taxes it (${lands} lands)`, () => {
  const s = scene([{ battlefield: ['Chandra, Torch of Defiance', ...Array(lands).fill('Mountain')], library: ['Zap', ...lib] }, { battlefield: ['Jubilant Skybonder'], library: lib }], [made('Zap', 'Instant', 'Zap deals 1 damage to any target.', { manaCost: '{R}', manaValue: 1 })], {});
  const c = s.find('Chandra, Torch of Defiance', 0, 'battlefield'), bird = s.find('Jubilant Skybonder', 1, 'battlefield');
  s.act({ kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid: c, kind: 'loyalty', delta: 4 }] } as never);
  s.act({ kind: 'activate', seat: 0, iid: c, index: 0 } as never);
  const log: string[] = [];
  for (let i = 0; i < 30 && (s.snap!.pending || s.snap!.stack.items.length); i++) {
    const p = s.snap!.pending;
    if (!p) { s.act({ kind: 'pass', seat: s.snap!.stack.priority! } as never); continue; }
    const q = s.question!; log.push(q.text);
    const a = q.kind === 'pay' ? { sources: [{ iid: s.all('Mountain').find((x) => !s.t.cards[x].tapped)!, index: 0 }] } : q.kind === 'choose_objects' && q.among.includes(bird) ? [bird] : eagerAnswer(q);
    if (!s.act({ kind: 'answer', seat: p.seat, answer: a } as never)) { log.push('REFUSED ' + s.errors[s.errors.length - 1]); break; }
  }
  if (lands === 1) { // not enough for that target: refused, nothing taken, another may be chosen
    expect(log.join()).toMatch(/REFUSED/);
    expect(s.t.cards[s.find('Mountain', 0, 'battlefield')].tapped).toBe(false);
    expect(s.question?.kind).toBe('choose_objects');
    return;
  }
  expect(log.join()).not.toMatch(/REFUSED/);
  expect(s.all('Mountain').filter((x) => s.t.cards[x].tapped)).toHaveLength(3);
  expect(s.t.players[0].zones.graveyard.map((x) => s.t.cards[x].defId)).toContain('Zap');
  expect(s.notes.join()).toMatch(/costs 2 more for its targets/);
});
test('601.2a: reveal from hand or top: the resolving spell is no card in hand', () => {
  const s = scene([{ hand: ['Show'], library: lib }, { library: lib }], [made('Show', 'Sorcery')], beh('Show', [{ kind: 'spell', effects: [{ kind: 'reveal', who: 'you', what: { quantifier: 'a', noun: 'card', anyOf: [{ quantifier: 'a', noun: 'card', zone: 'hand' }, { quantifier: 'a', noun: 'card', zone: 'library', position: 'top' }] } }] }]));
  s.cast('Show'); const q = untilAsked(s);
  expect(q).toBeUndefined();
});

const boss = made('Boss', 'Legendary Creature — Giant', '', { power: '3', toughness: '3' } as never);
const sac = [{ kind: 'sacrifice', what: { quantifier: 'a', types: ['creature'], controller: 'you' } }];
const damage = [{ kind: 'damage', amount: 1, to: { quantifier: 'target', noun: 'any' } }];
const WAYS: [string, CardDef, unknown[], (s: Scene) => void][] = [
  ['an ability', made('Altar', 'Artifact'), [{ kind: 'activated', costs: sac, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }], (s) => { s.act({ kind: 'activate', seat: 0, iid: s.find('Altar', 0, 'battlefield'), index: 0 } as never); }],
  ['an ability with a target', made('Altar', 'Artifact'), [{ kind: 'activated', costs: sac, effects: damage }], (s) => { s.act({ kind: 'activate', seat: 0, iid: s.find('Altar', 0, 'battlefield'), index: 0 } as never); }],
  ['a spell', made('Altar', 'Sorcery'), [{ kind: 'spell', additionalCosts: sac, effects: damage }], (s) => { s.cast('Altar'); }],
];
for (const [what, def, abilities, use] of WAYS) for (const yes of [true, false]) test(`704.6d, 903.9a: a commander sacrificed for the cost of ${what}: the command zone is offered once (${yes ? 'taken' : 'declined'})`, () => {
  const onTable = def.typeLine === 'Artifact';
  const s = scene([{ hand: onTable ? [] : ['Altar'], battlefield: onTable ? ['Altar'] : [], command: ['Boss'], library: lib }, { library: lib }], [boss, def], { ...beh('Boss', []), ...beh('Altar', abilities) });
  const c = s.find('Boss', 0, 'command');
  s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [c], to: 'battlefield' }] } as never);
  use(s);
  let asked = 0;
  for (let i = 0; i < 30 && (s.snap!.pending || s.snap!.stack.items.length); i++) {
    const p = s.snap!.pending;
    if (!p) { s.act({ kind: 'pass', seat: s.snap!.stack.priority! } as never); continue; }
    const q = s.question!, cz = /command zone/.test(q.text);
    if (cz) asked++;
    s.t = JSON.parse(JSON.stringify(s.t)); // as the server stores it between two answers
    expect(s.act({ kind: 'answer', seat: p.seat, answer: cz ? yes : eagerAnswer(q) } as never)).toBe(true);
  }
  expect(asked).toBe(1);
  expect(s.t.players[0].zones[yes ? 'command' : 'graveyard']).toContain(c);
});

test('J-116: a land type in a public question stays, a hidden card\'s name does not', () => {
  const s = scene([{ hand: ['Swamp', 'Forest', 'Rat'], library: lib }, { library: lib }], [made('Rat', 'Creature')], {});
  const words = (t: string) => publicWords(s.t, s.snap, t);
  expect(words('You: reveal a Swamp or Forest card from your hand?')).toBe('You: reveal a Swamp or Forest card from your hand?');
  expect(words('You: play Swamp or Rat?')).toBe('You: play a card or a card?');
});

test('J-117 (400.4a): a sorcery card told to return tapped with a counter stays, and the game goes on', () => {
  const s = scene([{ hand: ['Raise'], graveyard: ['Rite'], library: lib }, { library: lib }], [made('Raise', 'Sorcery'), made('Rite', 'Sorcery')], beh('Raise', [{ kind: 'spell', effects: [
    { kind: 'return_from_graveyard', what: { quantifier: 'a', noun: 'card', zone: 'graveyard', controller: 'you' }, to: 'battlefield', tapped: true, withCounters: { counter: '+1/+1', amount: 1 } }, { kind: 'gain_life', who: 'you', amount: 2 }] }]));
  s.cast('Raise'); s.drain('r', (q) => (q.kind === 'choose_objects' ? [s.find('Rite', 0)] : eagerAnswer(q)) as never);
  expect(s.zoneOf(s.find('Rite', 0))).toBe('graveyard');
  expect(s.t.players[0].life).toBe(42);
  expect(s.snap!.stack.items).toHaveLength(0);
});

test('J-120: the proliferate question names no internal ids', () => {
  const s = scene([{ hand: ['Grow'], library: lib }, { library: lib }], [made('Grow', 'Sorcery')], beh('Grow', [{ kind: 'spell', effects: [{ kind: 'add_counters', what: { quantifier: 'each', noun: 'player' }, counter: 'poison', amount: 1 }, { kind: 'keyword_action', name: 'proliferate', rule: '701.34' }] }]));
  const asked: string[] = [];
  s.t.players[1].poison = 1;
  s.cast('Grow'); s.drain('g', (q) => { asked.push(q.text); return eagerAnswer(q) as never; });
  const text = asked.find((x) => /proliferate/.test(x));
  expect(text).toMatch(/players with counters$/);
});
