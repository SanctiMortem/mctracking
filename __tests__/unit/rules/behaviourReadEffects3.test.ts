/**
 * Reader wordings for the effects of the second night pass: each case is made-up card text; a
 * reading must be exact or stay in the card's words.
 */
import { readCard } from '@/rules/behaviour/read';
import type { Ability, Effect } from '@/rules/behaviour/types';
import { keywordMatcher } from '@/rules/oracle/analyze';

const ctx = {
  keywords: keywordMatcher(['Flying', 'Haste', 'Defender', 'Flash', 'Vigilance', 'First strike']),
  keywordRules: new Map([['flying', '702.9'], ['defender', '702.3']]),
};
const card = (name: string, oracle_text: string, type_line = 'Creature — Test') => readCard({ oracle_id: `id-${name}`, name, oracle_text, type_line }, ctx);
const abilities = (name: string, text: string, type?: string): Ability[] => card(name, text, type).faces[0].abilities;
const spell = (text: string, name = 'Test Spell'): Effect[] => {
  const a = abilities(name, text, 'Sorcery').find((x) => x.kind === 'spell');
  return a && a.kind === 'spell' ? a.effects : [];
};
const unparsed = (v: unknown) => JSON.stringify(v).includes('"unparsed"');

describe('pass-2 effect wordings', () => {
  it('"if that creature would die this turn, exile it instead" rides on the damage before it', () => {
    expect(spell('Ember Dart deals 2 damage to target creature. If that creature would die this turn, exile it instead.', 'Ember Dart')).toEqual([
      { kind: 'damage', to: { quantifier: 'target', types: ['creature'] }, amount: 2, exileIfWouldDie: true },
    ]);
    expect(spell('Cinder Flick deals 1 damage to any target. If a permanent dealt damage this way would die this turn, exile it instead.', 'Cinder Flick')).toEqual([
      { kind: 'damage', to: 'any_target', amount: 1, exileIfWouldDie: true },
    ]);
  });

  it('turn face down, end the combat phase, choose target opponent', () => {
    const [a] = abilities('Veil Idol', '{1}{G}: Turn Veil Idol face down.', 'Enchantment');
    expect(a).toMatchObject({ kind: 'activated', effects: [{ kind: 'turn_face_down', what: { quantifier: 'this' } }] });
    expect(spell('End the combat phase.')).toEqual([{ kind: 'end_combat' }]);
    expect(spell('Choose target opponent. That player loses 3 life.')[0]).toEqual({ kind: 'target', who: 'target_opponent' });
  });

  it('exchanges (701.12)', () => {
    const [, tree] = abilities('Old Oak', 'Defender\n{T}: Exchange your life total with Old Oak\'s toughness.', 'Creature — Plant');
    expect(tree).toMatchObject({ kind: 'activated', effects: [{ kind: 'exchange_life', who: 'you', with: { quantifier: 'this' } }] });
    expect(spell('Exchange life totals with target opponent.')).toEqual([{ kind: 'exchange_life', who: 'you', with: 'target_opponent' }]);
    const [swap] = abilities('Trickster', 'When Trickster enters, exchange control of Trickster and target creature an opponent controls.');
    expect(swap).toMatchObject({ kind: 'triggered', effects: [{ kind: 'exchange_control', a: { quantifier: 'this' }, b: { quantifier: 'target', types: ['creature'], controller: 'opponent' } }] });
  });

  it('distribute counters; remove any number of counters', () => {
    expect(spell('Distribute two +1/+1 counters among one or two target creatures you control.')).toEqual([
      { kind: 'add_counters', what: { quantifier: 'target', types: ['creature'], controller: 'you', count: 2, min: 1 }, counter: '+1/+1', amount: 2, distribute: true },
    ]);
    expect(spell('Distribute three +1/+1 counters among one, two, or three target creatures.')).toEqual([
      { kind: 'add_counters', what: { quantifier: 'target', types: ['creature'], count: 3, min: 1 }, counter: '+1/+1', amount: 3, distribute: true },
    ]);
    expect(spell('Remove any number of counters from target creature you control.')).toEqual([
      { kind: 'remove_counters', what: { quantifier: 'target', types: ['creature'], controller: 'you' }, counter: 'any', amount: 'any_number' },
    ]);
  });

  it('"doesn\'t untap during its controller\'s next untap step", "assigns no combat damage", "can block any number"', () => {
    expect(spell('Tap target creature. It doesn\'t untap during its controller\'s next untap step.')).toEqual([
      { kind: 'tap', what: { quantifier: 'target', types: ['creature'] } },
      { kind: 'rule', rule: { kind: 'cant', what: { quantifier: 'that' }, action: 'untap' }, duration: 'until_controllers_next_untap' },
    ]);
    const [, glare] = abilities('Bright Wall', 'Defender\nBright Wall can block any number of creatures.', 'Creature — Wall');
    expect(glare).toEqual({ kind: 'static', effect: { kind: 'extra_block', what: { quantifier: 'this' }, amount: 'any' } });
    expect(spell('Target creature assigns no combat damage this turn.')).toEqual([
      { kind: 'rule', rule: { kind: 'cant', what: { quantifier: 'target', types: ['creature'] }, action: 'assign_combat_damage' }, duration: 'end_of_turn' },
    ]);
  });
});
