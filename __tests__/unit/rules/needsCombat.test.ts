/** What needs the combat that is going on (rules/engine/needsCombat.ts), read from records and, unread, from the words. */
import type { Ability } from '@/rules/behaviour/types';
import { needsCombat, wordsNeedCombat } from '@/rules/engine/needsCombat';

const does = (effects: unknown[], more: object = {}) => ({ kind: 'activated', costs: [], isManaAbility: false, effects, ...more }) as unknown as Ability;
const target = (is?: string) => ({ quantifier: 'target', types: ['creature'], ...(is ? { is: [is] } : {}) });
const tap = (is?: string) => ({ kind: 'tap', what: target(is) });

it.each<[string, Ability]>([
  ['an attacking creature as its target', does([tap('attacking')])],
  ['a blocking creature', does([tap('blocking')])],
  ['either, in one target', does([{ kind: 'damage', to: { quantifier: 'target', anyOf: [target('attacking'), target('blocking')] }, amount: 4 }])],
  ['an attacking creature as its cost', does([{ kind: 'draw', who: 'you', amount: 1 }], { costs: [{ kind: 'sacrifice', what: { quantifier: 'a', is: ['attacking'] } }] })],
  ['one mode of several', does([{ kind: 'choose_modes', min: 1, max: 1, modes: [{ effects: [{ kind: 'draw', who: 'you', amount: 1 }] }, { effects: [tap('attacking')] }] }])],
  ['takes a creature out of combat', does([{ kind: 'remove_from_combat', what: target() }])],
  ['activated only if this is attacking', does([{ kind: 'draw', who: 'you', amount: 1 }], { restriction: { kind: 'that_is', what: { quantifier: 'this', is: ['attacking'] } } })],
  ['activated only during combat', does([{ kind: 'draw', who: 'you', amount: 1 }], { restriction: { kind: 'step', step: 'combat' } })],
  ['a condition the reader kept as printed', does([{ kind: 'draw', who: 'you', amount: 1 }], { restriction: 'this is attacking' })],
  ['words nobody read', does([{ kind: 'unparsed', text: 'Target blocked creature deals damage equal to its power.' }])],
])('needs combat: %s', (_n, a) => { for (const step of ['combat_damage', 'end_of_combat'] as const) expect(needsCombat(a, step)).toBe(true); });

it.each<[string, Ability]>([
  ['lasts this combat', does([{ kind: 'pump', what: target(), power: 1, toughness: 1, duration: 'this_combat' }])],
  ['something at end of combat', does([{ kind: 'delayed', event: { on: 'step', step: 'end_combat', whose: 'each' }, effects: [{ kind: 'destroy', what: { quantifier: 'that' } }] }])],
])('in the damage step alone: %s', (_n, a) => { expect(needsCombat(a, 'combat_damage')).toBe(true); expect(needsCombat(a, 'end_of_combat')).toBe(false); });

it.each<[string, Ability]>([
  ['a card drawn', does([{ kind: 'draw', who: 'you', amount: 1 }])],
  ['any creature as its target', does([tap()])],
  ["can't be blocked this turn", does([{ kind: 'rule', rule: { kind: 'cant', what: target(), action: 'be_blocked' }, duration: 'end_of_turn' }])],
  ['only if you attacked this turn', does([{ kind: 'draw', who: 'you', amount: 1 }], { restriction: { kind: 'this_turn', event: { on: 'attacks', what: { quantifier: 'this', is: ['attacking'] } } } })],
  ['an ability it gives to a creature', does([{ kind: 'grant', what: target(), keywords: [], abilities: [{ kind: 'activated', costs: [], effects: [tap('attacking')] }] }])],
  ['a token that can attack', does([{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Mite', abilities: [does([tap('attacking')])] } }])],
  ['something in the end step', does([{ kind: 'delayed', event: { on: 'step', step: 'end', whose: 'next' }, effects: [] }])],
  ['words nobody read about something else', does([{ kind: 'unparsed', text: 'Each player shuffles.' }])],
])('works as well in the main phase: %s', (_n, a) => { expect(needsCombat(a, 'combat_damage')).toBe(false); });

it('words: "can\'t be blocked", "combat damage" and "each combat" say nothing of a creature in this combat', () => {
  for (const w of ["{1}: This creature can't be blocked this turn.", 'must be blocked each combat this turn if able', 'deals combat damage to a player', 'an additional combat phase']) expect(wordsNeedCombat(w)).toBe(false);
  for (const w of ['target unblocked creature', 'only during combat', 'at end of combat']) expect(wordsNeedCombat(w)).toBe(true);
});
