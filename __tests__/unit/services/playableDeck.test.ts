/** Which decks a table game may offer (services/playableDeck.ts). */
import { hasPlayableList, playableDecks } from '@/services/playableDeck';

it('a deck with a list plays, one without does not', () => {
  expect(hasPlayableList({ hasList: true })).toBe(true);
  expect(hasPlayableList({ hasList: false })).toBe(false);
});

it('an answer without the flag hides nothing', () => {
  expect(hasPlayableList({})).toBe(true);
});

it('keeps the order of the ones that play', () => {
  expect(playableDecks([{ id: 'a', hasList: true }, { id: 'b', hasList: false }, { id: 'c', hasList: true }]).map((d) => d.id)).toEqual(['a', 'c']);
});
