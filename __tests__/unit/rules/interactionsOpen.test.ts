/**
 * Interactions council 2026-12-25: the open items J-22 (603.2c), J-66 (613.7m) and J-75 (208.3) of docs/RULES_COUNCIL.md.
 * Council records by card name, or made-up cards.
 */
import { Scene, eagerAnswer } from '../../../rules/scripts/judge-sim/scene';
import type { Answer, Question } from '../../../rules/stack/resolve';

jest.setTimeout(120000);

const made = (name: string, typeLine: string, extra: Record<string, unknown> = {}) =>
  ({ id: name, name, typeLine, oracleText: '', manaCost: '{1}', manaValue: 1, colors: [], imageNormal: null, imageSmall: null, faces: null, ...extra }) as never;
const rec = (name: string, abilities: unknown[]) => ({ oracleId: `x-${name}`, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as never;
const spell = (name: string, effects: unknown[]) => rec(name, [{ kind: 'spell', effects }]);
const LIB = ['Island', 'Island', 'Island', 'Island'];
/** Attack player 1 with these and go on to the end of combat, everything answered. */
function toDamage(s: Scene, attackers: string[], answer: (q: Question) => Answer = eagerAnswer) {
  s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: attackers.map((iid) => ({ iid, defender: 1 })) } as never);
  s.drain('attack', answer);
  for (let i = 0; i < 6 && s.t.step !== 'main2'; i++) { s.act({ kind: 'advance', seat: 0, until: 'main2' } as never); s.drain('combat', answer); }
}

describe('J-22: instructions followed one after another are separate events for "one or more" (603.2c, 608.2c)', () => {
  /** Gains 1 life for each time the event happens. */
  const watcher = (event: unknown) => rec('Watcher', [{ kind: 'triggered', event, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]);
  const DIES = { on: 'dies', what: { quantifier: 'one_or_more', types: ['creature'] } };
  const YARD = { on: 'put_into_graveyard', what: { quantifier: 'one_or_more', noun: 'card', zone: 'graveyard' } };
  const TOKENS = { on: 'token_created', who: 'you', what: { quantifier: 'one_or_more', noun: 'token' } };
  const COUNTERS = { on: 'counter_placed', counter: '+1/+1', what: { quantifier: 'a', types: ['creature'], controller: 'you' } };
  const SOLDIER = { kind: 'create_token', who: 'you', amount: 1, token: { name: 'Soldier', power: '1', toughness: '1', colors: ['white'], types: ['creature', 'Soldier'] } };
  const TREASURE = { kind: 'create_token', who: 'you', amount: 1, token: { name: 'Treasure', types: ['artifact', 'Treasure'] } };
  /** Life gained by a Watcher of `event` while the made-up spell with these effects resolves. */
  const times = (event: unknown, effects: unknown[], mine: string[] = [], answer: (q: Question) => Answer = eagerAnswer, more: Record<string, unknown> = {}) => {
    const s = new Scene([{ hand: ['Rite', 'Island'], battlefield: ['Watcher', ...mine], library: LIB }, { library: LIB }], {
      extra: [made('Rite', 'Sorcery'), made('Watcher', 'Enchantment')], behaviours: { Rite: spell('Rite', effects), Watcher: watcher(event) },
    });
    s.start();
    s.cast('Rite', 0, more as never);
    s.drain('rite', answer);
    expect(s.errors).toEqual([]);
    return s.t.players[0].life - 40;
  };

  it('Austere Command, small creatures then big ones: The Skullspore Nexus triggers for each mode', () => {
    const s = new Scene([{ hand: ['Austere Command'], battlefield: ['The Skullspore Nexus', 'Lab Bear', 'Lab Elf', 'Lab Dragon'], library: LIB }, { library: LIB }]);
    s.start();
    s.cast('Austere Command', 0, { modes: [2, 3] } as never);
    s.drain('command');
    expect(s.errors).toEqual([]);
    const made = s.t.players[0].zones.battlefield.filter((i) => s.t.cards[i].isToken).map((i) => `${s.chars(i)?.power}/${s.chars(i)?.toughness}`);
    expect(made.sort()).toEqual(['3/3', '5/5']);
  });
  it('Austere Command: a watcher destroyed by the first mode does not see the second', () => {
    const s = new Scene([{ hand: ['Austere Command'], battlefield: ['Watcher', 'Lab Bear'], library: LIB }, { library: LIB }], { extra: [made('Watcher', 'Enchantment')], behaviours: { Watcher: watcher(DIES) } });
    s.start();
    s.cast('Austere Command', 0, { modes: [1, 2] } as never);
    s.drain('command');
    expect(s.zoneOf(s.find('Lab Bear', 0))).toBe('graveyard');
    expect(s.t.players[0].life).toBe(40);
  });
  it('sacrifice a creature, discard a card: two events', () => {
    expect(times(YARD, [{ kind: 'sacrifice', who: 'you', what: { quantifier: 'a', types: ['creature'] } }, { kind: 'discard', who: 'you', amount: 1 }], ['Lab Bear'])).toBe(3); // and the Rite itself, after
  });
  it('one instruction written as two effects stays one event', () => {
    expect(times(DIES, [{ kind: 'destroy', what: { quantifier: 'each', named: ['Lab Bear'] } }, { kind: 'destroy', what: { quantifier: 'each', named: ['Lab Elf'] } }], ['Lab Bear', 'Lab Elf'])).toBe(1);
    expect(times(TOKENS, [SOLDIER, TREASURE])).toBe(1);
  });
  it('counters on the token just made do not cut "create an X and a Y" in two', () => {
    expect(times(TOKENS, [SOLDIER, { kind: 'add_counters', what: { quantifier: 'that' }, counter: '+1/+1', amount: 1 }, TREASURE])).toBe(1);
  });
  it('create, do something else, create: two events', () => {
    expect(times(TOKENS, [SOLDIER, { kind: 'draw', who: 'you', amount: 1 }, TREASURE])).toBe(2);
  });
  it('"for each" is judged as a whole: all its passes are one event (608.2f)', () => {
    expect(times(YARD, [{ kind: 'for_each', of: 'each_player', effects: [{ kind: 'mill', who: 'that_player', amount: 1 }] }])).toBe(2); // the mills, and the Rite
  });
  it('what is sacrificed to pay is an event of its own', () => {
    const effects = [{ kind: 'may', who: 'you', effects: [{ kind: 'pay', who: 'you', costs: [{ kind: 'sacrifice', what: { quantifier: 'a', named: ['Lab Elf'] } }] }], ifDo: [{ kind: 'destroy', what: { quantifier: 'each', named: ['Lab Bear'] } }] }];
    expect(times(DIES, effects, ['Lab Bear', 'Lab Elf'], (q) => (q.kind === 'pay' ? true : eagerAnswer(q)))).toBe(2);
  });
  it('a counter, then proliferate: the creature gets counters twice', () => {
    expect(times(COUNTERS, [{ kind: 'add_counters', what: { quantifier: 'chosen', controller: 'you', types: ['creature'] }, counter: '+1/+1', amount: 1 }, { kind: 'keyword_action', name: 'proliferate', who: 'you', rule: '701.34' }], ['Lab Bear'], (q) => (q.kind === 'choose_objects' ? q.among.slice(0, Math.max(1, q.min)) : eagerAnswer(q)))).toBe(2);
  });
  it('Cracked Earth Technique on one land twice: two events', () => {
    const s = new Scene([{ hand: ['Cracked Earth Technique'], battlefield: ['Watcher', 'Forest'], library: LIB }, { library: LIB }], { extra: [made('Watcher', 'Enchantment')], behaviours: { Watcher: watcher(COUNTERS) } });
    s.start();
    s.cast('Cracked Earth Technique');
    s.drain('technique');
    expect(s.t.cards[s.find('Forest', 0, 'battlefield')].counters['+1/+1']).toBe(6);
    expect(s.t.players[0].life).toBe(40 + 3 + 2);
  });
  it('Sword of Hearth and Home: the land and the creature enter together, one event', () => {
    const s = new Scene([{ battlefield: ['Watcher', 'Sword of Hearth and Home', 'Lab Bear', 'Lab Elf'], library: ['Forest', ...LIB] }, { library: LIB }], {
      extra: [made('Watcher', 'Enchantment')], behaviours: { Watcher: watcher({ on: 'enters', what: { quantifier: 'one_or_more', noun: 'permanent', controller: 'you' } }) },
    });
    const bear = s.find('Lab Bear', 0, 'battlefield'), sword = s.find('Sword of Hearth and Home', 0, 'battlefield'), elf = s.find('Lab Elf', 0, 'battlefield'), forest = s.find('Forest', 0, 'library');
    s.setup({ type: 'attach', seat: 0, iid: sword, to: bear } as never);
    s.start();
    const answer = (q: Question): Answer => (q.kind === 'choose_objects' && q.among.includes(elf) ? [elf] : q.kind === 'search' ? [forest] : eagerAnswer(q));
    toDamage(s, [bear], answer);
    expect([s.zoneOf(elf), s.zoneOf(forest)]).toEqual(['battlefield', 'battlefield']);
    expect(s.t.players[0].life).toBe(41);
  });
});
