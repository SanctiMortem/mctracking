/** The deck for soloResume.test.tsx (the screen's mocked API serves it too). */
import type { CardDef, TableDeck } from '@/game';

const def = (name: string, typeLine: string, oracleText: string, pt: [string, string] | null, manaCost: string): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, manaCost });
export const STUDY = def('Quick Study', 'Sorcery', 'Draw two cards, then discard a card.', null, '{0}');
export const BEAR = def('Grizzly Bears', 'Creature — Bear', '', ['2', '2'], '{1}{G}');
export const FOREST = def('Forest', 'Basic Land — Forest', '({T}: Add {G}.)', null, '');
export const DECK: TableDeck = { deckId: 'deck-1', name: 'Bears', commanders: [], library: [{ def: STUDY, quantity: 10 }, { def: BEAR, quantity: 15 }, { def: FOREST, quantity: 15 }] };
