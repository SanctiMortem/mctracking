/**
 * A game of small decks: a dozen cards of one app deck, four of each, and lands that make every colour it needs. Those
 * cards meet each other over and over, which cards of a hundred-card deck hardly ever do. All of it follows from the seed.
 */
import { rngOf } from '@/rules/ai/types';
import RECORDS from '../../data/records.json';
import { buildCatalog, type CouncilRecords } from '../../engine/catalog';
import { appDecks, defOf, oracleCards, tableDeckOf } from '../judge-sim/decks';

export function smallGame(seed: number) {
  const listed = appDecks(), tower = oracleCards().get('Command Tower')!, i = seed % 1000, rng = rngOf(seed), seats = i % 4 === 3 ? 3 : 2;
  const decks = Array.from({ length: seats }, (_, k) => {
    const d = tableDeckOf(listed[(i * 7 + k * (3 + (i % 11))) % listed.length]);
    const spells = d.deck.library.filter((l) => !/\bLand\b/.test(l.def.typeLine ?? '') || (l.def.typeLine ?? '').includes('//')), lands = d.deck.library.filter((l) => !spells.includes(l) && !/Basic/.test(l.def.typeLine ?? ''));
    const some = (list: typeof spells, m: number) => { const left = [...list]; return Array.from({ length: Math.min(m, left.length) }, () => left.splice(Math.floor(rng() * left.length), 1)[0]); };
    return { ...d.deck, library: [...some(spells, 13).map((c) => ({ ...c, quantity: 4 })), ...some(lands, 6).map((c) => ({ ...c, quantity: 2 })), { def: defOf(tower), quantity: 26 }] };
  });
  return { decks, ...buildCatalog(decks.map((d, seat) => ({ seat, defs: [...d.commanders, ...d.library.map((l) => l.def)] })), RECORDS as unknown as CouncilRecords) };
}
