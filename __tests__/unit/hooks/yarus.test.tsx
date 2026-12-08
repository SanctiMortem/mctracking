/**
 * Yarus, Roar of the Old Gods: "Whenever one or more face-down creatures you control deal combat
 * damage to a player, draw a card." It never triggered: the record says "face-down creatures" and
 * the object matcher couldn't tell whether a creature was face down. Phone path, records by name.
 */
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

import { act } from '@testing-library/react-native';

import { def, game } from './countedManaTable';

const YARUS = def('Yarus, Roar of the Old Gods', 'Legendary Creature — Centaur Druid', "Other creatures you control have haste.\nWhenever one or more face-down creatures you control deal combat damage to a player, draw a card.\nWhenever a face-down creature you control dies, return it to the battlefield face down under its owner's control if it's a permanent card, then turn it face up.", ['4', '4'], '{2}{B}{G}');

it('two face-down creatures deal combat damage to the goldfish: Yarus draws one card (one or more); 2 damage each', async () => {
  const t = await game([YARUS]);
  expect(t.catalog.behaviourOf(YARUS.id)?.source).toBe('council');
  const [, b1, b2] = t.onto('Yarus, Roar of the Old Gods', 'Grizzly Bears', 'Grizzly Bears');
  act(() => { t.g().dispatch([{ type: 'flip', seat: 0, iid: b1, faceDown: true }, { type: 'flip', seat: 0, iid: b2, faceDown: true }]); });
  t.nextTurn();
  const life = t.r().snap.overlay.goldfish!.life;
  const hand = t.g().state.players[0].zones.hand.length;
  for (let i = 0; i < 8 && !t.r().snap.pending; i++) act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
  act(() => { t.r().act({ kind: 'answer', seat: 0, answer: [b1, b2] }); });
  for (let i = 0; i < 12 && t.g().state.step !== 'main2'; i++) {
    if (t.r().snap.pending) act(() => { t.r().act({ kind: 'answer', seat: 0, answer: 0 } as never); });
    else act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
  }
  expect(t.r().snap.overlay.goldfish!.life).toBe(life - 4);
  expect(t.g().state.players[0].zones.hand.length).toBe(hand + 1);
  expect(t.r().snap.stack.history.filter((h) => h.item.source.name.startsWith('Yarus') && h.outcome === 'resolved')).toHaveLength(1);
});

it('a face-up creature dealing combat damage does not trigger it', async () => {
  const t = await game([YARUS]);
  const [, bear] = t.onto('Yarus, Roar of the Old Gods', 'Grizzly Bears');
  t.nextTurn();
  const hand = t.g().state.players[0].zones.hand.length;
  for (let i = 0; i < 8 && !t.r().snap.pending; i++) act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
  act(() => { t.r().act({ kind: 'answer', seat: 0, answer: [bear] }); });
  for (let i = 0; i < 12 && t.g().state.step !== 'main2'; i++) {
    if (t.r().snap.pending) act(() => { t.r().act({ kind: 'answer', seat: 0, answer: 0 } as never); });
    else act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
  }
  expect(t.g().state.players[0].zones.hand.length).toBe(hand);
});
