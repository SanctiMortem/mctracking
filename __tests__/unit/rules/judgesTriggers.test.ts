/**
 * Judges' council 2026-12-24, area triggers (CR 603), and keywords-04: each test is one confirmed finding.
 * Council records by card name, or made-up cards.
 */
import { Scene, eagerAnswer } from '../../../rules/scripts/judge-sim/scene';
import type { Answer, Question } from '../../../rules/stack/resolve';

jest.setTimeout(120000);

const made = (name: string, typeLine: string, oracleText: string, extra: Record<string, unknown> = {}) =>
  ({ id: name, name, typeLine, oracleText, manaCost: '{1}', manaValue: 1, colors: [], imageNormal: null, imageSmall: null, faces: null, ...extra }) as never;
const rec = (name: string, abilities: unknown[]) => ({ oracleId: `x-${name}`, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as never;
/** Pass (answering eagerly) until no item whose text has `name` is left on the stack. */
function resolveThrough(s: Scene, name: string, answer: (q: Question) => Answer = eagerAnswer) {
  for (let i = 0; i < 30 && (s.snap!.pending || s.snap!.stack.items.some((x) => x.text.includes(name))); i++) {
    const p = s.snap!.pending;
    if (p) { s.act({ kind: 'answer', seat: p.seat, answer: answer(s.snap!.private[String(p.seat)]!.question!) }); continue; }
    s.act({ kind: 'pass', seat: s.snap!.stack.priority! });
  }
}

// 603.6c, 603.10: "put into your graveyard from anywhere" never looks back: a listener that leaves with the land doesn't trigger.
it('triggers-01: Gitrog and Turntimber Sower leaving with the land do not trigger', () => {
  const s = new Scene([{ hand: ['Badgermole Cub', 'Wrath of God'], battlefield: ['The Gitrog Monster', 'Turntimber Sower', 'Swamp'], library: ['Island', 'Island', 'Island', 'Island'] }, { library: ['Island'] }]);
  s.start();
  s.cast('Badgermole Cub');
  s.drain('cub');
  expect(s.chars(s.find('Swamp', 0, 'battlefield'))?.typeLine).toMatch(/Creature/);
  const hand = s.t.players[0].zones.hand.length; // Wrath of God
  s.cast('Wrath of God');
  resolveThrough(s, 'Wrath');
  s.drain('rest');
  expect(s.t.players[0].zones.hand.length).toBe(hand - 1); // no Gitrog draw
  expect(s.all('Plant', 0).length).toBe(0); // no Sower Plant
});

// 603.2, 603.6a, 603.6c: "from anywhere" is heard by the permanents there right after that one event, not at the end of the whole
// resolution. One entry per case: the spell's effects, and how many cards The Gitrog Monster draws.
const each = (...anyTypes: string[]) => ({ quantifier: 'each', anyTypes });
const GITROG: [string, unknown[], number][] = [
  ['the land goes, then a later instruction exiles it: it saw the land go', [{ kind: 'destroy', what: each('land') }, { kind: 'exile', what: each('creature') }], 1],
  ['a land is milled, then a later instruction destroys it: it saw the land go', [{ kind: 'mill', who: 'you', amount: 1 }, { kind: 'destroy', what: each('creature') }], 1],
  ['it is exiled first, then the land goes', [{ kind: 'exile', what: each('creature') }, { kind: 'destroy', what: each('land') }], 0],
  ['it dies together with the land', [{ kind: 'destroy', what: each('land', 'creature') }], 0],
  ['one instruction written as two destroys (Decimate) takes the land and it', [{ kind: 'destroy', what: each('land') }, { kind: 'destroy', what: each('creature') }], 0],
  ['it stays', [{ kind: 'destroy', what: each('land') }, { kind: 'gain_life', who: 'you', amount: 1 }], 1],
];
for (const [what, effects, draws] of GITROG) it(`triggers-01: Gitrog: ${what}`, () => {
  const s = new Scene([{ hand: ['Fell'], battlefield: ['The Gitrog Monster', 'Swamp'], library: ['Island', 'Island', 'Island', 'Island'] }, { library: ['Island'] }], {
    extra: [made('Fell', 'Sorcery', 'Made up.')], behaviours: { Fell: rec('Fell', [{ kind: 'spell', effects }]) },
  });
  s.start();
  const hand = s.t.players[0].zones.hand.length - 1; // the spell itself
  s.cast('Fell');
  s.drain('fell');
  expect(s.errors).toEqual([]);
  expect(s.t.players[0].zones.hand.length - hand).toBe(draws);
});

it('triggers-01: Gitrog put onto the battlefield after the land went, in the same resolution, does not trigger', () => {
  const s = new Scene([{ hand: ['Fell'], battlefield: ['Swamp'], graveyard: ['The Gitrog Monster'], library: ['Island', 'Island', 'Island'] }, { library: ['Island'] }], {
    extra: [made('Fell', 'Sorcery', 'Made up.')],
    behaviours: { Fell: rec('Fell', [{ kind: 'spell', effects: [{ kind: 'destroy', what: each('land') }, { kind: 'move', what: { quantifier: 'each', types: ['creature'], zone: 'graveyard', owner: 'you' }, to: 'battlefield' }] }]) },
  });
  s.start();
  const hand = s.t.players[0].zones.hand.length - 1; // the spell itself
  s.cast('Fell');
  s.drain('fell');
  expect(s.errors).toEqual([]);
  expect(s.zoneOf(s.find('The Gitrog Monster', 0, 'battlefield'))).toBe('battlefield');
  expect(s.zoneOf(s.find('Swamp', 0, 'graveyard'))).toBe('graveyard');
  expect(s.t.players[0].zones.hand.length).toBe(hand);
});

// 603.6c: "from anywhere" about the card itself works from the graveyard, where it has the ability again. The controls guard triggers-01.
for (const card of ['Kozilek, Butcher of Truth', 'Vigor']) for (const blank of [false, true]) it(`triggers-X03: ${card} ${blank ? 'without abilities' : 'with its abilities (control)'} dies: shuffled into the library`, () => {
  const R = 'Hush', D = 'Fell';
  const s = new Scene([{ hand: [R, D], battlefield: [card], library: ['Island', 'Island'] }, { library: ['Island'] }], {
    extra: [made(R, 'Sorcery', 'Creatures lose all abilities until end of turn.'), made(D, 'Sorcery', 'Destroy all creatures.')],
    behaviours: { [D]: rec(D, [{ kind: 'spell', effects: [{ kind: 'destroy', what: { quantifier: 'each', types: ['creature'] } }] }]) },
  });
  s.start();
  const k = s.find(card, 0, 'battlefield');
  if (blank) { s.cast(R); s.drain('r'); expect(s.chars(k)?.noAbilities).toBe(true); }
  s.cast(D);
  s.drain('d');
  expect(s.errors).toEqual([]);
  expect(s.zoneOf(k)).toBe('library');
});

it('triggers-X03: Ulamog, the Infinite Gyre without abilities dies: shuffled into the library', () => {
  const card = 'Ulamog, the Infinite Gyre';
  const s = new Scene([{ hand: ['Hush', 'Fell'], battlefield: [card], library: ['Island', 'Island'] }, { library: ['Island'] }], {
    extra: [made('Hush', 'Sorcery', 'Creatures lose all abilities until end of turn.'), made('Fell', 'Sorcery', 'Destroy all creatures.')],
    behaviours: { Fell: rec('Fell', [{ kind: 'spell', effects: [{ kind: 'destroy', what: { quantifier: 'each', types: ['creature'] } }] }]) },
  });
  s.start();
  const k = s.find(card, 0, 'battlefield');
  s.cast('Hush');
  s.drain('r');
  expect(s.chars(k)?.noAbilities).toBe(true);
  s.cast('Fell');
  s.drain('d');
  expect(s.errors).toEqual([]);
  expect(s.zoneOf(k)).toBe('library');
});

// 603.2c: two instructions of one resolution are two events (Tempt with Vengeance: yours, then one more for each opponent who accepted).
it('triggers-02: Staff of the Storyteller gets a story counter for each creation event', () => {
  const s = new Scene([{ hand: ['Tempt with Vengeance'], battlefield: ['Staff of the Storyteller'], library: ['Island', 'Island'] }, { library: ['Island'] }]);
  const staff = s.find('Staff of the Storyteller', 0, 'battlefield');
  s.start();
  s.cast('Tempt with Vengeance', 0, { info: { x: 1 } as never });
  resolveThrough(s, 'Tempt'); // the opponent accepts (eager yes)
  s.drain('rest');
  expect(s.all('Elemental', 1).length).toBe(1);
  expect(s.all('Elemental', 0).length).toBe(2);
  expect(s.t.cards[staff].counters.story ?? 0).toBe(2);
});

// 603.2c, 608.2f: with two of two opponents accepting, three creation events for you.
it('triggers-02: two opponents accept: Staff of the Storyteller gets three story counters', () => {
  const s = new Scene([{ hand: ['Tempt with Vengeance'], battlefield: ['Staff of the Storyteller'], library: ['Island'] }, { library: ['Island'] }, { library: ['Island'] }]);
  const staff = s.find('Staff of the Storyteller', 0, 'battlefield');
  s.start();
  s.cast('Tempt with Vengeance', 0, { info: { x: 1 } as never });
  resolveThrough(s, 'Tempt');
  s.drain('rest');
  expect(s.all('Elemental', 0).length).toBe(3);
  expect(s.t.cards[staff].counters.story ?? 0).toBe(3);
});

// 603.7a: a delayed trigger doesn't see what its own resolution did before creating it.
it('triggers-03: the token made before the delayed trigger existed does not trigger it', () => {
  const R = 'Sprout Ritual';
  const s = new Scene([{ hand: [R, 'Lab Bear'], library: ['Island', 'Island', 'Island'] }, { library: ['Island'] }], {
    extra: [made(R, 'Instant', 'Create a 1/1 green Saproling creature token. Whenever a creature you control enters this turn, draw a card.')],
    behaviours: { [R]: rec(R, [{ kind: 'spell', effects: [
      { kind: 'create_token', who: 'you', amount: 1, token: { name: 'Saproling', power: '1', toughness: '1', colors: ['green'], types: ['creature', 'Saproling'] } },
      { kind: 'delayed', event: { on: 'enters', what: { quantifier: 'a', types: ['creature'], controller: 'you' } }, effects: [{ kind: 'draw', who: 'you', amount: 1 }], repeatsUntil: 'end_of_turn' },
    ] }]) },
  });
  s.start();
  s.cast(R);
  s.drain('r');
  expect(s.all('Saproling', 0).length).toBe(1);
  expect(s.t.players[0].zones.hand.length).toBe(1); // Lab Bear only: no draw for the Saproling
  s.cast('Lab Bear');
  s.drain('bear');
  expect(s.t.players[0].zones.hand.length).toBe(1); // drew one for the Bear
});

// 603.10a: a card's own "when this leaves your graveyard" is heard from where the card was.
it("triggers-04: a card's own leaves-the-graveyard ability triggers", () => {
  const B = 'Restless Bones', W = 'Grave Watcher';
  const s = new Scene([{ hand: ['Bojuka Bog'], battlefield: [W], graveyard: [B], library: ['Island', 'Island'] }, { library: ['Island'] }], {
    extra: [made(B, 'Creature — Skeleton', 'When this card leaves your graveyard, draw a card.', { power: '1', toughness: '1' }), made(W, 'Enchantment', 'Whenever a card leaves your graveyard, you gain 1 life.')],
    behaviours: {
      [B]: rec(B, [{ kind: 'triggered', zone: 'graveyard', event: { on: 'leaves_graveyard', what: { quantifier: 'this' } }, effects: [{ kind: 'draw', who: 'you', amount: 1 }] }]),
      [W]: rec(W, [{ kind: 'triggered', event: { on: 'leaves_graveyard', what: { quantifier: 'a', noun: 'card', controller: 'you' } }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]),
    },
  });
  s.start();
  s.act({ kind: 'play_land', seat: 0, iid: s.find('Bojuka Bog', 0, 'hand') });
  s.drain('bog', (q) => (q.kind === 'choose_objects' && q.among.includes('p0') ? ['p0'] : q.kind === 'choose_objects' ? q.among.slice(0, 1) : eagerAnswer(q)) as never);
  expect(s.zoneOf(s.find(B, 0))).toBe('exile');
  expect(s.t.players[0].life).toBe(41); // control: the battlefield watcher saw it
  expect(s.t.players[0].zones.hand.length).toBe(1); // Restless Bones drew
});

// 603.6, 400.7: the card left the graveyard and came back: a new object, the old trigger does nothing to it.
it("triggers-05: the old dies trigger doesn't return the card that came back to the graveyard", () => {
  const s = new Scene([{ hand: ['Wrath of God', 'Dr. Leonard "Bones" McCoy'], battlefield: ['Unstoppable Slasher', 'Key to the City'], library: ['Island', 'Island'] }, { library: ['Island'] }]);
  s.start();
  s.cast('Wrath of God');
  for (let i = 0; i < 6 && s.snap!.stack.items.some((x) => x.text.includes('Wrath')); i++) s.act({ kind: 'pass', seat: s.snap!.stack.priority! });
  const sl = s.find('Unstoppable Slasher', 0, 'graveyard');
  expect(s.snap!.stack.items.map((i) => i.text)).toEqual(['Unstoppable Slasher (trigger)']);
  s.cast('Dr. Leonard "Bones" McCoy');
  for (let i = 0; i < 12 && s.zoneOf(sl) !== 'hand'; i++) {
    const p = s.snap!.pending;
    if (p) { const q = s.snap!.private[String(p.seat)]!.question!; s.act({ kind: 'answer', seat: p.seat, answer: q.kind === 'choose_objects' && q.among.includes(sl) ? [sl] : eagerAnswer(q) }); continue; }
    s.act({ kind: 'pass', seat: s.snap!.stack.priority!, one: true } as never);
  }
  expect(s.zoneOf(sl)).toBe('hand');
  s.act({ kind: 'activate', seat: 0, iid: s.find('Key to the City', 0, 'battlefield'), index: 0, pay: { self: true } });
  // Its target is asked first (601.2c), then the discard that pays for it.
  for (let i = 0; i < 4 && s.snap!.pending; i++) { const q = s.snap!.private['0']!.question!; s.act({ kind: 'answer', seat: 0, answer: (q.kind === 'choose_objects' && q.among.includes(sl) ? [sl] : eagerAnswer(q)) as never }); }
  expect(s.zoneOf(sl)).toBe('graveyard');
  s.drain('d');
  expect(s.zoneOf(sl)).toBe('graveyard');
});

// 603.4, 601.2h: "no mana was spent to cast them" about several creatures: added up, never asked.
it('triggers-08: Satoru with creatures that were not cast draws without a question', () => {
  const M = 'Mass Raise';
  const s = new Scene([{ hand: [M], graveyard: ['Satoru, the Infiltrator', 'Lab Bear', 'Lab Elf'], library: ['Island', 'Island', 'Island'] }, { library: ['Island'] }], {
    extra: [made(M, 'Sorcery', 'Return all creature cards from your graveyard to the battlefield.')],
    behaviours: { [M]: rec(M, [{ kind: 'spell', effects: [{ kind: 'return_from_graveyard', what: { quantifier: 'each', zone: 'graveyard', controller: 'you', noun: 'card', types: ['creature'] }, to: 'battlefield' }] }]) },
  });
  s.start();
  s.cast(M);
  const asked: string[] = [];
  s.drain('m', (q) => { if (q.kind === 'may') asked.push(q.text); return eagerAnswer(q); });
  expect(asked).toEqual([]);
  expect(s.t.players[0].zones.hand.length).toBe(1);
});

// 603.2c: "one or more opponents are dealt noncombat damage" is one trigger for all of it.
it('triggers-09: Master of Barbs triggers once when both opponents are dealt noncombat damage', () => {
  const s = new Scene([{ hand: ['Master of Barbs', 'Lab Rite'], battlefield: ['Magmakin Artillerist'], library: ['Island'] }, { library: ['Island'] }, { library: ['Island'] }]);
  s.start();
  s.cast('Master of Barbs');
  s.drain('m');
  s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [s.find('Lab Rite', 0, 'hand')], to: 'graveyard' } as never] });
  s.drain('d');
  expect(s.t.players[1].life).toBe(39);
  expect(s.chars(s.find('Magmakin Artillerist', 0, 'battlefield'))?.power).toBe(2);
});

// 603.4: a condition that is part of the trigger event isn't checked again on resolution.
const gone = (s: Scene, iid: string) => s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [iid], to: 'graveyard' } as never] });
for (const removed of [false, true]) it(`triggers-X01: Fire Lord Azula ${removed ? 'gone in response' : 'still attacking (control)'}: the spell is copied`, () => {
  const s = new Scene([{ hand: ['Lab Bolt'], battlefield: ['Fire Lord Azula'], library: ['Island', 'Island'] }, { library: ['Island'] }]);
  s.start();
  const azula = s.find('Fire Lord Azula', 0, 'battlefield');
  s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: azula, defender: 1 }], blockers: [] } as never);
  s.drain('firebending');
  s.cast('Lab Bolt');
  if (s.question?.kind === 'choose_objects') s.act({ kind: 'answer', seat: 0, answer: ['p1'] as never });
  expect(s.errors).toEqual([]);
  expect(s.snap!.stack.items.map((i) => i.text).join()).toContain('Azula');
  if (removed) gone(s, azula);
  // Honest answers: Azula is attacking only in the control; the copy keeps its target.
  const asked: string[] = [];
  s.drain('d', (q) => { if (q.kind === 'may') asked.push(q.text); return (q.kind === 'choose_objects' ? (q.among.includes('p1') && q.min > 0 ? ['p1'] : []) : !removed) as never; });
  expect(s.errors).toEqual([]);
  expect(asked).toEqual([]);
  expect(s.t.players[1].life).toBe(removed ? 38 : 34); // bolt and copy; the control also deals 4 in combat
});
for (const removed of [false, true]) it(`triggers-X01: Ugin's Mastery, ${removed ? 'an attacker gone in response' : 'control'}: the face-down creature turns up`, () => {
  const s = new Scene([{ battlefield: ["Ugin's Mastery", 'Lab Dragon', 'Lab Bear', 'Lab Elf'], library: ['Island', 'Island'] }, { library: ['Island'] }]);
  const elf = s.find('Lab Elf', 0, 'battlefield'), dragon = s.find('Lab Dragon', 0, 'battlefield');
  s.setup({ type: 'flip', seat: 0, iid: elf, faceDown: true } as never);
  s.start();
  s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: dragon, defender: 1 }, { iid: s.find('Lab Bear', 0, 'battlefield'), defender: 1 }], blockers: [] } as never);
  expect(s.errors).toEqual([]);
  expect(s.snap!.stack.items.map((i) => i.text).join()).toContain('Mastery');
  if (removed) gone(s, dragon);
  s.drain('d');
  expect(!!s.t.cards[elf].faceDown).toBe(false);
});

// 603.2c: a spell that targets a permanent twice made it "become the target" once.
it('triggers-X02: Goldspan Dragon targeted twice by one spell makes one Treasure', () => {
  const s = new Scene([{ hand: ['Inscription of Abundance'], battlefield: ['Goldspan Dragon'], library: ['Island'] }, { battlefield: ['Lab Bear'], library: ['Island'] }]);
  s.start();
  const g = s.find('Goldspan Dragon', 0, 'battlefield'), bear = s.find('Lab Bear', 1, 'battlefield');
  s.cast('Inscription of Abundance', 0, { info: { kicked: 1 } as never, modes: [0, 2] as never });
  const picks: string[] = [];
  const pick = (q: { kind: string; among?: string[] }) => { const x = q.among!.includes(g) ? g : bear; picks.push(x); return [x]; };
  s.drain('d', (q) => (q.kind === 'choose_objects' ? pick(q) : eagerAnswer(q)) as never);
  expect(s.errors).toEqual([]);
  expect(picks).toEqual([g, g, bear]);
  expect(s.all('Treasure', 0).length).toBe(1);
});

// The other tempting offers, with the opponents' part first and yours after it: the opponent who searched and found
// nothing still counts as having searched.
it('triggers-02: Tempt with Discovery, an opponent searches and finds nothing: you search again', () => {
  const s = new Scene([{ hand: ['Tempt with Discovery'], library: ['Island', 'Forest', 'Swamp'] }, { library: ['Lab Bear'] }]);
  s.start();
  s.cast('Tempt with Discovery');
  const lands: string[] = ['Island', 'Forest', 'Swamp'].map((n) => s.find(n, 0));
  resolveThrough(s, 'Tempt', (q) => {
    if (q.kind === 'may') return true;
    const among = (q as { among?: string[] }).among ?? [];
    const land = among.find((x) => lands.includes(x));
    return land ? ([land] as Answer) : eagerAnswer(q);
  });
  s.drain('rest');
  expect(s.errors).toEqual([]);
  expect(lands.filter((x) => s.zoneOf(x) === 'battlefield').length).toBe(2);
});
it('triggers-02: Tempt with Bunnies, an opponent accepts: two draws, two Rabbits, two events', () => {
  const s = new Scene([{ hand: ['Tempt with Bunnies'], battlefield: ['Staff of the Storyteller'], library: ['Island', 'Island', 'Island'] }, { library: ['Island', 'Island'] }]);
  const staff = s.find('Staff of the Storyteller', 0, 'battlefield');
  s.start();
  s.cast('Tempt with Bunnies');
  resolveThrough(s, 'Tempt');
  s.drain('rest');
  expect([s.all('Rabbit', 0).length, s.all('Rabbit', 1).length]).toEqual([2, 1]);
  expect([s.t.players[0].zones.hand.length, s.t.players[1].zones.hand.length]).toEqual([2, 1]);
  expect(s.t.cards[staff].counters.story ?? 0).toBe(2);
});

// "Create an X. Then create a Y." (as the reader reads it) is two events; "create an X and a Y" (one instruction, two
// effects in the record) is one.
const TOKENS = [
  { kind: 'create_token', who: 'you', amount: 1, token: { name: 'Soldier', power: '1', toughness: '1', colors: ['white'], types: ['creature', 'Soldier'] } },
  { kind: 'create_token', who: 'you', amount: 1, token: { name: 'Treasure', types: ['artifact', 'Treasure'] } },
];
for (const times of [2, 1]) it(`triggers-02: ${times === 2 ? 'two instructions, read from the card: two triggers' : 'one instruction with two effects: one trigger'}`, () => {
  const R = 'Muster', W = 'Token Watcher';
  const s = new Scene([{ hand: [R], battlefield: [W], library: ['Island'] }, { library: ['Island'] }], {
    extra: [made(R, 'Sorcery', 'Create a 1/1 white Soldier creature token. Then create a Treasure token.'), made(W, 'Enchantment', '')],
    behaviours: {
      [W]: rec(W, [{ kind: 'triggered', event: { on: 'token_created', who: 'you', what: { quantifier: 'one_or_more', noun: 'token' } }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]),
      ...((times === 1 ? { [R]: rec(R, [{ kind: 'spell', effects: TOKENS }]) } : {}) as Record<string, never>),
    },
  });
  s.start();
  s.cast(R);
  s.drain('r');
  expect([s.all('Soldier', 0).length, s.all('Treasure', 0).length]).toEqual([1, 1]);
  expect(s.t.players[0].life).toBe(40 + times);
});

// 702.21a, 603.2c: two "target" words on the same warded creature are one targeting: one ward trigger, one payment.
it('keywords-04: a spell targeting a ward creature with both its targets makes one ward trigger', () => {
  const W = 'Ward Turtle', T = 'Twofold Trick';
  const s = new Scene([{ hand: [T], library: ['Island'] }, { battlefield: [W], library: ['Island'] }], {
    extra: [made(W, 'Creature — Turtle', 'Ward {4}', { power: '4', toughness: '4' }), made(T, 'Instant', 'Tap target creature. Put a +1/+1 counter on target creature.')],
  });
  s.start();
  const turtle = s.find(W, 1, 'battlefield');
  s.cast(T);
  let asked = 0;
  for (; asked < 3 && s.question?.kind === 'choose_objects'; asked++) s.act({ kind: 'answer', seat: 0, answer: [turtle] as never });
  expect(asked).toBe(2);
  expect(s.errors).toEqual([]);
  expect(s.snap!.stack.items.some((i) => i.source.name === T)).toBe(true);
  expect(s.snap!.stack.items.filter((i) => /ward/.test(i.text)).length).toBe(1);
});
it('keywords-04: two different ward creatures targeted by one spell make a ward trigger each', () => {
  const W = 'Ward Turtle', V = 'Ward Tortoise', T = 'Twofold Trick';
  const s = new Scene([{ hand: [T], library: ['Island'] }, { battlefield: [W, V], library: ['Island'] }], {
    extra: [...[W, V].map((n) => made(n, 'Creature — Turtle', 'Ward {4}', { power: '4', toughness: '4' })), made(T, 'Instant', 'Tap target creature. Put a +1/+1 counter on target creature.')],
  });
  s.start();
  s.cast(T);
  for (const n of [W, V]) s.act({ kind: 'answer', seat: 0, answer: [s.find(n, 1, 'battlefield')] as never });
  // (Both triggered before anyone gets priority: their controller orders them, 603.3b.)
  const q = s.snap!.private['1']?.question;
  expect(q?.kind).toBe('order_items');
  s.act({ kind: 'answer', seat: 1, answer: (q as { items: { id: string }[] }).items.map((i) => i.id) as never });
  expect(s.errors).toEqual([]);
  expect(s.snap!.stack.items.filter((i) => /ward/.test(i.text)).length).toBe(2);
});
