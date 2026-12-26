/**
 * The engine's coverage ledger (docs/ENGINE_COVERAGE.md, rules/data/census/): every deck card has a result, every
 * card that isn't full is on the by-hand list on purpose, and the committed cards are still what the decks and the
 * reader say. The cards themselves run in engineCensus1-4.test.ts.
 */
import fs from 'node:fs';
import path from 'node:path';

import BY_HAND from '../../../rules/data/census/by-hand.json';
import { baseOf } from '../../../rules/engine/catalog';
import { committed, readDeckFile } from '../../../rules/scripts/census/deckFile';
import { appDecks, defOf, oracleCards } from '../../../rules/scripts/judge-sim/decks';
import { readCoverage } from '../../helpers/censusGuard';

jest.setTimeout(180000);
const GENERATED = path.join(__dirname, '../../../rules/data/generated');
const AGAIN = 'run `npx tsx rules/scripts/engine-census.ts --write`';
const cards = readDeckFile().cards, results = readCoverage();

describe('the coverage ledger', () => {
  it('every deck card has a result, and every result a card', () => {
    expect(results.map((r) => r.id).sort()).toEqual(cards.map((c) => c.def.id).sort());
  });
  it('every card that is not full is left by hand on purpose, and the list holds no other', () => {
    expect(results.filter((r) => r.cls !== 'full').map((r) => r.name).sort()).toEqual((BY_HAND as { name: string }[]).map((c) => c.name).sort());
  });
  it('under 2% of the cards are left by hand', () => {
    expect(results.filter((r) => r.cls !== 'full').length / results.length).toBeLessThan(0.02);
  });
  it('says why, with the rule, what the phone says and what the player does', () => {
    for (const c of BY_HAND as Record<string, string>[]) for (const k of ['name', 'what', 'rule', 'why', 'told', 'step', 'test']) expect(`${c.name} ${k}: ${c[k] ? 'said' : 'missing'}`).toBe(`${c.name} ${k}: said`);
  });

  // The decks and the card file are on the machines that work on the engine, not in the repository.
  const local = fs.existsSync(path.join(GENERATED, 'app-decks.json')) ? it : it.skip;
  local(`no deck card is missing from the census (else ${AGAIN})`, () => {
    const by = oracleCards(), known = new Set(cards.map((c) => c.def.id));
    const missing = new Set(appDecks().flatMap((d) => [...d.cards, ...d.commanders]).filter((n) => !known.has(by.get(n)?.oracle_id ?? '')));
    expect([...missing]).toEqual([]);
  });
  local(`the cards the reader handles are read as they were (else ${AGAIN})`, () => {
    const by = new Map([...oracleCards().values()].map((c) => [c.oracle_id, c]));
    const changed = cards.filter((c) => c.faces).filter((c) => {
      const o = by.get(c.def.id);
      if (!o) return false;
      const def = { ...defOf(o), oracleId: o.oracle_id };
      const now = committed({ def, behaviour: null, source: 'reader' }, baseOf(def, {}));
      return JSON.stringify(now.faces) !== JSON.stringify(c.faces);
    });
    expect(changed.map((c) => c.def.name)).toEqual([]);
  });
});
