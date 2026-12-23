/** J47: notes say conditions and amounts in words, never JSON. */
import { amountWords, conditionWords, specWords } from '@/rules/stack/words';

it('conditions, amounts and objects in words', () => {
  expect(conditionWords({ kind: 'controls', who: 'you', what: { quantifier: 'a', subtypes: ['Bear'] }, atLeast: 3 })).toBe('you control 3 or more Bears');
  expect(conditionWords({ kind: 'compare', left: { ref: 'mana_spent_to_cast', of: { quantifier: 'that' } }, op: '==', right: 0 } as never)).toBe('the mana spent to cast it is 0');
  expect(amountWords({ countOf: { quantifier: 'a', types: ['creature'], controller: 'you' } })).toBe('the number of creatures you control');
  expect(specWords({ quantifier: 'target', notTypes: ['land'], noun: 'permanent', controller: 'opponent' })).toBe('target nonland permanent an opponent controls');
  expect(JSON.stringify(conditionWords({ kind: 'or', of: [{ kind: 'kicked' }, 'it attacked'] } as never))).not.toMatch(/\{/);
});
