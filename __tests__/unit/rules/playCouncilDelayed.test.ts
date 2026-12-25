/**
 * Play council (2026-12-24), PC-49: a delayed trigger outlives the object it was about when it still does something
 * (603.7), "this" never finds the card that came back (400.7, 603.7c), and what the old object did is still known
 * (608.2h). One with nothing left to do isn't kept. Made-up cards.
 */
import type { Effect, TriggerEvent } from '@/rules/behaviour/types';
import { isSpent } from '@/rules/state/delayed';
import { cast, kw, names, rec, settle, setup, spell, table, where, type CardSpec, type LiveTable, type Q } from './liveZonesKit';

const THIS = { quantifier: 'this' } as const;
const THAT = { quantifier: 'that' } as const;
const LIB = Array(6).fill('Forest') as string[];
const END = { on: 'step', step: 'end', whose: 'next' };
const later = (event: object, effects: object[], more: object = {}) => ({ kind: 'delayed', event, effects, ...more });
const attacks = (effects: object[], more: object = {}) => ({ kind: 'triggered', event: { on: 'attacks', what: THIS }, effects, ...more });

const CARDS: Record<string, CardSpec> = {
  Pony: ['Creature — Horse Mount', '', ['2', '2'], 2],
  Martyr: ['Creature — Human', '', ['2', '2'], 2],
  Scholar: ['Creature — Human', '', ['2', '2'], 2],
  Thief: ['Creature — Dog', '', ['2', '2'], 2],
  Blink: ['Instant', ''],
  Slay: ['Instant', ''],
  Howl: ['Instant', ''],
};
const CREATURE = { quantifier: 'target', types: ['creature'] };
const RECORDS = {
  Pony: rec('Pony', [kw('saddle', '1'), attacks([later({ on: 'step', step: 'end_combat', whose: 'next' }, [
    { kind: 'exile', what: THIS },
    { kind: 'exile', what: { quantifier: 'up_to', count: 1, types: ['creature'], saddledThis: true } },
    { kind: 'move', what: { quantifier: 'each', noun: 'card', zone: 'exile', exiledWith: 'this' }, from: 'exile', to: 'battlefield', underControlOf: 'its_owner' },
  ])], { condition: { kind: 'saddled' }, conditionOnTrigger: true })] as never),
  Martyr: rec('Martyr', [attacks([later(END, [{ kind: 'sacrifice', who: 'you', what: THIS }])])] as never),
  Scholar: rec('Scholar', [attacks([later(END, [{ kind: 'sacrifice', who: 'you', what: THIS }, { kind: 'draw', who: 'you', amount: 1 }])])] as never),
  Thief: rec('Thief', [attacks([{ kind: 'exile', what: { quantifier: 'target', types: ['artifact'] } }, later(END, [
    { kind: 'move', what: THAT, from: 'exile', to: 'battlefield', underControlOf: 'its_owner' }, { kind: 'add_counters', what: THIS, counter: '+1/+1', amount: 1 }])])] as never),
  Blink: spell('Blink', [{ kind: 'exile', what: CREATURE }, { kind: 'move', what: THAT, from: 'exile', to: 'battlefield', underControlOf: 'its_owner' }] as never),
  Slay: spell('Slay', [{ kind: 'destroy', what: CREATURE }] as never),
  Howl: spell('Howl', [{ kind: 'pump', what: CREATURE, power: 1, toughness: 0, duration: 'end_of_turn' },
    later({ on: 'deals_combat_damage_to_player', what: THAT }, [{ kind: 'gain_life', who: 'you', amount: 5 }], { repeatsUntil: 'end_of_turn' })] as never),
};

function scene(hand: string[], field: string[]): LiveTable {
  const g = table(CARDS, [[...hand, ...field, ...LIB], []], RECORDS, false);
  g.put(0, ...field);
  setup(g, { type: 'move', seat: 0, iids: [...g.t.players[0].zones.hand].filter((i) => g.t.defs[g.t.cards[i].defId].name === 'Forest').slice(-LIB.length), to: 'library' });
  g.act({ kind: 'start' });
  return g;
}
const delayed = (g: LiveTable) => g.snap.overlay.delayed ?? [];
/** Play on, answering with `answer`, until `done`. Returns what was on the stack on the way. */
function until(g: LiveTable, done: () => boolean, answer: (q: Q) => unknown = () => true): string[] {
  const seen: string[] = [];
  for (let i = 0; i < 80 && !done(); i++) {
    seen.push(...g.stackNames());
    if (g.question) g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: answer(g.question) as never });
    else g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  }
  if (!done()) throw new Error(`stuck in ${g.t.step}`);
  return seen;
}
const attack = (g: LiveTable, iid: string) => g.act({ kind: 'advance', seat: 0, until: 'main2', attackers: [{ iid, defender: 1 }] } as never);
/** Attacked, its trigger resolved, its delayed trigger waiting. */
function waiting(g: LiveTable, name: string) {
  const iid = g.field(name)[0];
  attack(g, iid);
  until(g, () => !g.question && !g.snap.stack.items.length && delayed(g).length > 0, (q) => (q.kind === 'choose_objects' ? q.among.slice(0, 1) : true));
  return iid;
}

describe('PC-49: a Mount that left before end of combat', () => {
  const start = (hand: string) => {
    // (A second instant in hand: the engine stops for its priority instead of running on to the end of combat.)
    const g = scene([hand, 'Howl'], ['Pony', 'Bear', 'Elf']);
    const pony = g.field('Pony')[0], bear = g.field('Bear')[0], elf = g.field('Elf')[0];
    const index = g.behaviourOf(g.t.cards[pony].defId)!.faces[0].abilities.findIndex((a) => a.kind === 'activated');
    g.act({ kind: 'activate', seat: 0, iid: pony, index, pay: { self: true } } as never);
    settle(g, (q) => (q.kind === 'choose_objects' ? [bear] : true));
    const asked: Q[] = [];
    const answer = (q: Q) => { asked.push(q); return q.kind === 'choose_objects' ? q.among : true; };
    return { g, pony, bear, elf, asked, answer };
  };
  /** The Mount that came back is another object: marked, it must still be there, marked, after combat. */
  const mark = (g: LiveTable, pony: string) => setup(g, { type: 'counter', seat: 0, iid: pony, kind: 'mark', delta: 1 });
  const expectBearBlinked = (g: LiveTable, asked: Q[], bear: string) => {
    expect(asked.filter((q) => /that saddled it/.test(q.text))).toEqual([expect.objectContaining({ kind: 'choose_objects', min: 0, max: 1, among: [bear] })]);
    expect(g.t.cards[g.field('Bear')[0]].tapped).toBe(false);
    expect(names(g, 'exile')).toEqual([]);
    expect(delayed(g)).toEqual([]);
  };

  it('it died: the creature that saddled it may still be exiled and returned; the dead Mount stays dead', () => {
    const { g, bear, asked, answer } = start('Slay');
    const pony = waiting(g, 'Pony');
    settle(cast(g, 'Slay', 0, [pony]), answer);
    expect(delayed(g)).toHaveLength(1);
    until(g, () => g.t.step === 'main2', answer);
    expectBearBlinked(g, asked, bear);
    expect(where(g, 'Pony')?.zone).toBe('graveyard');
  });
  it('it was blinked: the one that came back is left alone', () => {
    const { g, bear, asked, answer } = start('Blink');
    const pony = waiting(g, 'Pony');
    settle(cast(g, 'Blink', 0, [pony]), answer);
    mark(g, pony);
    until(g, () => g.t.step === 'main2', answer);
    expectBearBlinked(g, asked, bear);
    expect(g.t.cards[g.field('Pony')[0]].counters).toEqual({ mark: 1 });
  });
  it('it was blinked with the end of combat trigger on the stack: the same', () => {
    const { g, bear, asked, answer } = start('Blink');
    const pony = waiting(g, 'Pony');
    until(g, () => g.t.step === 'end_of_combat' && g.snap.stack.items.length === 1 && g.snap.stack.priority === 0, answer);
    cast(g, 'Blink', 0, [pony]);
    until(g, () => g.snap.stack.items.length === 1, answer);
    mark(g, pony);
    until(g, () => g.t.step === 'main2', answer);
    expectBearBlinked(g, asked, bear);
    expect(g.t.cards[g.field('Pony')[0]].counters).toEqual({ mark: 1 });
  });
  it('it was blinked with the attack trigger on the stack, before the delayed one was made: the same', () => {
    const { g, pony, bear, asked, answer } = start('Blink');
    attack(g, pony);
    until(g, () => g.snap.stack.items.length === 1 && g.snap.stack.priority === 0, answer);
    cast(g, 'Blink', 0, [pony]);
    until(g, () => g.snap.stack.items.length === 1, answer);
    mark(g, pony);
    until(g, () => g.t.step === 'main2', answer);
    expectBearBlinked(g, asked, bear);
    expect(g.t.cards[g.field('Pony')[0]].counters).toEqual({ mark: 1 });
  });
  it('a creature that saddled the one that came back is not one that saddled the old one', () => {
    const { g, bear, elf, asked, answer } = start('Blink');
    const pony = waiting(g, 'Pony');
    settle(cast(g, 'Blink', 0, [pony]), answer);
    const events = g.snap.overlay.memory!.events;
    const old = events.find((e) => e.kind === 'keyword_action' && e.name === 'saddled_by')!;
    events.push({ ...old, by: [elf] } as never);
    until(g, () => g.t.step === 'main2', answer);
    expectBearBlinked(g, asked, bear);
  });
});

describe('PC-49: the other delayed triggers', () => {
  it('"sacrifice this at the next end step": gone once it dies, nothing goes on the stack', () => {
    const g = scene(['Slay'], ['Martyr']);
    settle(cast(g, 'Slay', 0, [waiting(g, 'Martyr')]));
    expect(delayed(g)).toEqual([]);
    expect(until(g, () => g.t.step === 'end')).toEqual([]);
    expect(g.snap.stack.items).toEqual([]);
  });
  it('… and once it is blinked: the one that came back stays', () => {
    const g = scene(['Blink'], ['Martyr']);
    settle(cast(g, 'Blink', 0, [waiting(g, 'Martyr')]));
    expect(delayed(g)).toEqual([]);
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    expect(names(g, 'battlefield')).toEqual(['Martyr']);
  });
  it('"sacrifice this and draw a card": it died, the card is still drawn', () => {
    const g = scene(['Slay'], ['Scholar']);
    settle(cast(g, 'Slay', 0, [waiting(g, 'Scholar')]));
    expect(delayed(g)).toHaveLength(1);
    const hand = names(g, 'hand').length;
    until(g, () => g.t.step === 'end' && g.snap.stack.items.length > 0);
    settle(g);
    expect(names(g, 'hand')).toHaveLength(hand + 1);
  });
  it('about another card: it returns, and the blinked source gets no counter', () => {
    const g = scene(['Blink'], ['Thief', 'Relic']);
    const thief = waiting(g, 'Thief');
    expect(names(g, 'exile')).toEqual(['Relic']);
    settle(cast(g, 'Blink', 0, [thief]));
    until(g, () => g.t.step === 'end' && g.snap.stack.items.length > 0);
    settle(g);
    expect(names(g, 'battlefield').sort()).toEqual(['Relic', 'Thief']);
    expect(g.t.cards[g.field('Thief')[0]].counters).toEqual({});
  });
  it('"whenever that creature deals combat damage this turn": gone with the creature', () => {
    const g = scene(['Howl', 'Slay'], ['Bear']);
    const bear = g.field('Bear')[0];
    settle(cast(g, 'Howl', 0, [bear]));
    expect(delayed(g)).toHaveLength(1);
    settle(cast(g, 'Slay', 0, [bear]));
    expect(delayed(g)).toEqual([]);
  });
});

describe('isSpent: what a delayed trigger still does with its objects gone', () => {
  const both = { source: true, objects: true };
  const sac = { kind: 'sacrifice', who: 'you', what: THAT } as Effect;
  const draw = { kind: 'draw', who: 'you', amount: 1 } as Effect;
  const spent = (effects: Effect[], gone = both, event = END) => isSpent({ event: event as TriggerEvent, effects }, gone);
  it.each([
    ['sacrifice it', [sac], true],
    ['sacrifice it. When you do, draw', [sac, { kind: 'reflexive', effects: [draw] }], true],
    ['sacrifice it unless you pay', [{ kind: 'unless_pays', who: 'you', costs: [], effects: [sac] }], true],
    ['you may draw', [{ kind: 'may', who: 'you', effects: [draw] }], false],
    ['sacrifice it and draw', [sac, draw], false],
    ['return this from the graveyard', [{ kind: 'move', what: { ...THIS, zone: 'graveyard' }, from: 'graveyard', to: 'hand' }], false],
  ] as [string, Effect[], boolean][])('%s', (_words, effects, is) => { expect(spent(effects)).toBe(is); });
  it('"it" is still there when only the source left', () => { expect(spent([sac], { source: true, objects: false })).toBe(false); });
  it('waiting for the source to do something it can no longer do', () => { expect(spent([draw], both, { on: 'dies', what: THIS } as never)).toBe(true); });
});
