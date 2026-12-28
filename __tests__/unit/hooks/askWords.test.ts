/** UX council 2026-12-24: the engine's questions and notes in a player's words, changed only as they are drawn. */
import { askKind, askSub, askWords, notesToDo, plainWords } from '@/components/table/askWords';
import { nextStepSub, stepAfter } from '@/components/table/steps';

it('drops rule numbers, keeps the other words in the brackets', () => {
  expect(plainWords('Your triggers happened at once (603.3b)')).toBe('Your triggers happened at once');
  expect(plainWords('it is removed (700.2b, 603.3c)')).toBe('it is removed');
  expect(plainWords('Bear (tapped, 508.1h) attacks (2/2)')).toBe('Bear (tapped) attacks (2/2)');
});

it('asks attacks and blocks as a question to you, without your name in front', () => {
  expect(askWords('You: attack Computer with which creatures?', 'You')).toBe('Which creatures attack Computer?');
  expect(askWords('You: block with which creatures?', 'You')).toBe('Which creatures block?');
  expect(askWords('You: Bolt, target which player?', 'You')).toBe('Bolt: which player?');
  expect(askWords('You: something the engine words its own way', 'You')).toBe('Something the engine words its own way');
  // Somebody else's name is not dropped.
  expect(askWords('Ana: something', 'You')).toBe('Ana: something');
});

it('knows what kind of question it is', () => {
  expect(askKind('You: attack Ana with which creatures?')).toBe('attack');
  expect(askKind('You: block with which creatures?')).toBe('block');
  expect(askKind('You: exile a card')).toBe('other');
  expect(askSub('x', 'targets', false)).toBe('Choose a target');
});

it('only notes that ask for something are listed as to do', () => {
  expect(notesToDo([
    'Bear: draw a card — do it by hand', 'You wins the game (104.2a)', 'Bolt: 3 damage prevented', 'By hand: Bear gets +1/+1',
    "Bear: the engine can't tell whether you attacked", 'Ninja: ninjutsu — it enters tapped and attacking Ana',
  ])).toEqual(['Bear: draw a card — do it by hand', "Bear: the engine can't tell whether you attacked"]);
});

it('says where Next step goes', () => {
  expect(stepAfter('main1')).toBe('beginning_of_combat');
  expect(nextStepSub('main1')).toBe('to combat');
  expect(nextStepSub('declare_blockers')).toBe('to combat damage');
  expect(stepAfter('end')).toBeNull();
  expect(nextStepSub('end')).toBe('end the turn');
});

it('says plainly why you discard at the end of your turn', () => {
  expect(askWords('You: discard 1 — your maximum hand size is 7 (514.1)', 'You')).toBe('Discard 1: you can keep 7 cards');
});
