/** What is left behind for a while is told with its end (603.7b, 611.2a), and to a player alone at the table as "you". */
import type { Effect } from '../../../rules/behaviour/types';
import type { OverlayEvent } from '../../../rules/state/overlay';
import { overlayLines, toYou } from '../../../rules/engine/overlayWords';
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
it.each([
  ['the next time You casts a spell this turn, copy it (You may choose new targets)', 'the next time you cast a spell this turn, copy it (you may choose new targets)'],
  ["Opp can't attack until You's next turn", "Opp can't attack until your next turn"],
  ['You skips their next turn', 'You skip your next turn'],
  ['damage dealt to You and permanents they control is multiplied by 2', 'damage dealt to you and permanents you control is multiplied by 2'],
  ['damage dealt to You is multiplied by 2', 'damage dealt to you is multiplied by 2'],
  ['Src: You may play Egg this turn', 'Src: You may play Egg this turn'],
  ['T\u00fa controls Egg until end of turn', 'You control Egg until end of turn'],
  ['You Come to a River gains flying', 'You Come to a River gains flying'],
  ['Egg gains "You draws" until end of turn', 'Egg gains "You draws" until end of turn'],
  ['Youssef casts a spell', 'Youssef casts a spell'],
])('%s', (from, to) => expect(toYou(from)).toBe(to));
it('through the notes', () => expect(said({ event: cast, until: 'end_of_turn' }, 'You')).toBe('the next time you cast a spell this turn, draw 1 card'));
