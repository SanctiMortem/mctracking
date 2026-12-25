/**
 * An ability another card gives a permanent could not be used on the phone (card audit F3): Ragost gives every artifact
 * "{2}, {T}, sacrifice it: gain 3 life", and the artifact had no button for it. It is a button now, a {T} ability on the
 * long-press list, and pressing it does what it says.
 */
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

import { act } from '@testing-library/react-native';

import { def, game } from './countedManaTable';

const RAGOST = def('Ragost, Deft Gastronaut', 'Legendary Creature — Lobster Citizen', 'Your artifacts have "{2}, {T}, Sacrifice this: You gain 3 life."', ['2', '2'], '{R}{W}');
const ROCK = def('Plain Rock', 'Artifact', '', null, '{1}');

it('the given ability is a button on the card, and using it works', async () => {
  const t = await game([RAGOST, ROCK]);
  const [rock] = t.onto('Plain Rock', 'Ragost, Deft Gastronaut', 'Forest', 'Forest');
  t.nextTurn();
  const words = '{2}, {T}, Sacrifice this: You gain 3 life';
  expect(t.r().cardActions(rock).filter((a) => a.label === 'Activate').map((a) => a.hint)).toEqual([words]);
  expect(t.r().tapAbilities(rock).map((a) => a.label)).toEqual([words]);
  expect(t.r().abilitiesOf(rock).map((a) => a.label)).toContain(words);

  const life = t.g().state.players[0].life;
  const ab = t.r().tapAbilities(rock)[0];
  act(() => { t.r().act({ kind: 'activate', seat: 0, iid: rock, index: ab.index, face: ab.face, pay: { self: true } } as never); });
  for (let i = 0; i < 10 && t.r().snap.stack.items.length; i++) act(() => { t.r().act({ kind: 'pass', seat: t.r().snap.stack.priority ?? 0 }); });
  expect(t.g().state.players[0].life).toBe(life + 3);
  expect(t.g().state.players[0].zones.graveyard).toContain(rock);
});

it('without the card that gives it, the button is gone', async () => {
  const t = await game([RAGOST, ROCK]);
  const [rock] = t.onto('Plain Rock');
  expect(t.r().cardActions(rock).filter((a) => a.label === 'Activate')).toEqual([]);
});

it('"put a trigger on the stack" takes a given ability by hand', async () => {
  const t = await game([RAGOST, ROCK]);
  const [rock] = t.onto('Plain Rock', 'Ragost, Deft Gastronaut');
  const ab = t.r().abilitiesOf(rock).find((a) => /gain 3 life/.test(a.label))!;
  act(() => { t.r().act({ kind: 'put_ability', seat: 0, iid: rock, index: ab.index, face: ab.face } as never); });
  expect(t.r().snap.stack.items).toHaveLength(1);
});
