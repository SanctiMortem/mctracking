/**
 * Working out the cards (layers) stays cheap on a big board: it runs several times on every
 * table change, so each static must not be checked against every permanent when it can only
 * apply to one ("this creature …"), or when it changes no characteristic at all ("can't block").
 * Counted in filter checks, not milliseconds, so the test says the same thing on any machine.
 */
import { apply } from '@/game';
import type { TableEvent } from '@/game/types';
import { computeChars } from '@/rules/engine/characteristics';
import * as objects from '@/rules/engine/objects';
import { snapshotOf } from '@/rules/engine/live';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Anthem: ['Enchantment', 'Creatures you control get +1/+1.'],
  Grower: ['Creature — Elf', 'Grower gets +2/+2.\nGrower has hexproof.', ['1', '1']],
  Jailer: ['Enchantment', "Creatures with power 1 or less can't block."],
  Taxer: ['Enchantment', "Creatures can't attack you unless their controller pays {1} for each creature they control that's attacking you."],
};
const elf = { id: 'token:Elf Warrior', name: 'Elf Warrior', typeLine: 'Token Creature — Elf Warrior', oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: ['G'], power: '1', toughness: '1' };

it('100 tokens, an anthem, ten "this creature" statics and three "can\'t" rules: about one check per permanent, not nine', () => {
  const t = new LiveTable(CARDS, [['Anthem', 'Grower', 'Grower', 'Grower', 'Grower', 'Grower', 'Jailer', 'Jailer', 'Taxer', 'Forest']]);
  t.put(0, 'Anthem', 'Grower', 'Grower', 'Grower', 'Grower', 'Grower', 'Jailer', 'Jailer', 'Taxer', 'Forest');
  t.t = apply(t.t, { type: 'token_create', seat: 0, def: elf, count: 50 } as TableEvent);
  t.t = apply(t.t, { type: 'token_create', seat: 0, def: elf, count: 50 } as TableEvent);
  t.act({ kind: 'start' });
  const permanents = t.t.players[0].zones.battlefield.length;
  expect(permanents).toBe(110);
  // A fresh table object, so nothing is cached: one whole computation.
  const view = { table: { ...t.t }, overlay: snapshotOf(t.t)!.overlay };
  const spy = jest.spyOn(objects, 'fitsObject');
  const chars = computeChars(view, t.behaviourOf).of;
  const checks = spy.mock.calls.length;
  spy.mockRestore();
  // Right answers first: the anthem and its own bonus on a Grower, the anthem on a token.
  const [grower] = t.field('Grower');
  expect(chars(grower)).toMatchObject({ power: 4, toughness: 4 });
  expect(chars(grower)?.keywords).toContain('hexproof');
  expect(chars(t.t.players[0].zones.battlefield.find((i) => t.t.cards[i].isToken)!)).toMatchObject({ power: 2, toughness: 2 });
  // The anthem is checked against each permanent; the Growers against themselves; the "can't" rules not at all.
  // (Checked against everything, as it was, this is over 1,400.)
  expect(checks).toBeLessThan(permanents * 2.5);
});
