/**
 * The cards of the app's decks (and the basic lands) out of the Scryfall file, one per line, for ORACLE_CARDS: each
 * simulation process then takes about 150 MB instead of 500. The result holds card text: keep it out of the repository.
 *
 *   npx tsx rules/scripts/slim-cards.ts /tmp/cards.jsonl && ORACLE_CARDS=/tmp/cards.jsonl npx tsx rules/scripts/ai-audit.ts …
 */
import fs from 'node:fs';
import { appDecks, oracleCards } from './judge-sim/decks';

const by = oracleCards();
const names = new Set([...appDecks().flatMap((d) => [...d.cards, ...d.commanders]), 'Forest', 'Mountain', 'Island', 'Swamp', 'Plains']);
const cards = new Set([...names].flatMap((n) => by.get(n) ?? []));
const keep = ['oracle_id', 'name', 'type_line', 'oracle_text', 'mana_cost', 'cmc', 'power', 'toughness', 'loyalty', 'colors', 'layout', 'card_faces'];
fs.writeFileSync(process.argv[2], [...cards].map((c) => JSON.stringify(c, keep)).join('\n'));
console.log(`${cards.size} cards`);
