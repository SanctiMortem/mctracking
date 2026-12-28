/** What is left behind for a while is told with its end (603.7b, 611.2a), and to a player alone at the table as "you". */
import type { Effect } from '../../../rules/behaviour/types';
import type { OverlayEvent } from '../../../rules/state/overlay';
import { overlayLines } from '../../../rules/engine/overlayWords';
import { effectWords } from '../../../rules/stack/words';
import { DURATION_WORDS } from '../../../rules/stack/durations';

const said = (d: object, who = 'Ana') => overlayLines([{ type: 'delayed_add', delayed: { id: 'd', controller: 0, source: 's', sourceName: 'Src', objects: [], turn: 1, effects: [{ kind: 'draw', who: 'you', amount: 1 }], ...d } } as unknown as OverlayEvent],
  { name: () => 'Egg', player: () => who, source: 'Src', controller: 0 })[0];
const cast = { on: 'cast', what: { quantifier: 'a', noun: 'spell' }, who: 'you' };

it.each(['end_of_turn', 'this_combat', 'until_your_next_turn', 'until_end_of_your_next_turn'] as const)('a delayed trigger that ends (%s), once or each time', (until) => {
  const end = DURATION_WORDS[until].you.trim().replace('your', "Ana's");
  expect(said({ event: cast, until })).toContain(`${end}, draw 1 card`);
  expect(said({ event: cast, until, repeats: true })).toContain(`${end}, draw 1 card`);
});
it('one with no end says none', () => {
  expect(said({ event: cast })).toBe('the next time Ana casts a spell, draw 1 card');
});
it('goading for longer than it lasts by itself says so (701.15a)', () => {
  const goad = (duration?: string) => effectWords({ kind: 'keyword_action', name: 'goad', what: { quantifier: 'that' }, ...(duration ? { duration } : {}) } as unknown as Effect);
  expect(goad()).toBe('goad it');
  expect(goad('until_your_next_turn')).toBe('goad it');
  expect(goad('rest_of_game')).toBe('goad it for the rest of the game');
});
it('through the notes', () => expect(said({ event: cast, until: 'end_of_turn' }, 'You')).toBe('the next time you cast a spell this turn, draw 1 card'));
