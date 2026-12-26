/**
 * "Choose a card name": the list is of what the player knows, their own cards and what lies open. It listed every card at
 * the table, and so told them the other players' decks (found by the leak check of the stability games). Made-up cards.
 */
import { apply } from '@/game';
import { choiceOptions } from '@/rules/stack/resolve';
import { BASE, LiveTable } from './newDecksHelpers';

const CARDS: typeof BASE = {
  ...BASE,
  'Own Secret': ['Creature — Otter', '', ['1', '1']],
  'Their Secret': ['Creature — Badger', '', ['1', '1']],
  'Their Creature': ['Creature — Mole', '', ['1', '1']],
};
const table = () => new LiveTable(CARDS, [['Own Secret'], ['Their Secret', 'Their Creature']]).put(1, 'Their Creature');

test('names: my own hand and library, and what is in the open; not what another player holds', () => {
  const g = table();
  const names = choiceOptions(g.t, 'card_name', 0);
  expect(names).toEqual(expect.arrayContaining(['Own Secret', 'Their Creature']));
  expect(names).not.toContain('Their Secret');
  expect(choiceOptions(g.t, 'card_name', 1)).toContain('Their Secret');
  expect(choiceOptions(g.t, 'card_name', 1)).not.toContain('Own Secret');
  // Face down on the battlefield it is nobody's to name.
  const down = apply(g.t, { type: 'flip', seat: 1, iid: g.field('Their Creature', 1)[0], faceDown: true } as never);
  expect(down.cards[g.field('Their Creature', 1)[0]].faceDown).toBe(true);
  expect(choiceOptions(down, 'card_name', 0)).not.toContain('Their Creature');
});

test('creature types: all of them, and the ones put first say nothing about hidden cards', () => {
  const types = choiceOptions(table().t, 'creature_type', 0);
  expect(types).toContain('Badger');
  expect(types.indexOf('Badger')).toBeGreaterThan(types.indexOf('Otter'));
  expect(types.slice(0, 5)).toEqual(expect.arrayContaining(['Mole', 'Otter']));
  expect(types.slice(0, 5)).not.toContain('Badger');
});
