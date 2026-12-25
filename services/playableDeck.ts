/**
 * Which decks can be played on the virtual table: the ones with a card list. Every place that picks a deck for a
 * table game asks here, so they all agree. (No imports: it runs on the phone and on the server.)
 */

/** A deck as the list responses carry it. `hasList` is set by the server (services/deckHasList.ts). */
export type MaybePlayable = { hasList?: boolean };

/** False only when the server says there is no list: an answer without the flag hides nothing. */
export const hasPlayableList = (deck: MaybePlayable): boolean => deck.hasList !== false;

export const playableDecks = <T extends MaybePlayable>(decks: T[]): T[] => decks.filter(hasPlayableList);
