import { matches } from '@/rules/stack/triggers';
import { fitsObject } from '@/rules/engine/objects';
it('m', () => {
  const te = { on: 'counter_placed', what: { quantifier: 'a', noun: 'permanent', orPlayer: 'any' }, by: 'you' } as never;
  const obj = { iid: 'b', name: 'Bear', typeLine: 'Creature — Bear', controller: 0, owner: 0, power: 2, toughness: 2, keywords: [] } as never;
  console.log(matches(te, { kind: 'counter_placed', obj, counter: '+1/+1', amount: 2, by: 0 } as never, { iid: 'a', controller: 0 }));
  console.log(fitsObject({ quantifier: 'a', noun: 'permanent', orPlayer: 'any' } as never, obj, { controller: 0, sourceIid: 'a' }));
});
