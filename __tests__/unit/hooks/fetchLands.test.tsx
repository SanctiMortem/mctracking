/**
 * Fetch lands, the phone's path (records by name from the real /api/table/records handler; solo
 * through useGoldfish + useRulesEngine, and a two-phone table through the table engine with the rules plug):
 *  - {T} and "Sacrifice this" (and "Pay 1 life") are costs, paid as it's activated (602.2): the land
 *    is in the graveyard while the ability waits on the stack;
 *  - Fabled Passage, Evolving Wilds, Terramorphic Expanse: a BASIC land only, onto the battlefield
 *    tapped, shuffle; Fabled Passage then untaps it if you control four or more lands, the fetched
 *    one counted and the Passage gone;
 *  - Prismatic Vista: basic only, untapped; Polluted Delta: any Island or Swamp card (a Watery
 *    Grave too), untapped;
 *  - none of them is a mana source (no mana ability; only basic land types give one, 305.6).
 */
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

import { fixedRolls } from '@/game/actions';
import { act } from '@testing-library/react-native';

import { POST } from '@/app/api/table/records+api';
import type { CardDef, TableDeck } from '@/game';
import { TableEngine, type ServerMessage } from '@/game/engine';
import { buildCatalog, namesWithoutOracleId, oracleIdsOf, type CouncilRecords } from '@/rules/engine/catalog';
import { snapshotOf, type RulesAction } from '@/rules/engine/live';
import { rulesPlug } from '@/rules/engine/server';
import { def, FOREST, game, SWAMP } from './countedManaTable';

const PASSAGE = def('Fabled Passage', 'Land', '{T}, Sacrifice Fabled Passage: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle. Then if you control four or more lands, untap that land.', null, '');
const WILDS = def('Evolving Wilds', 'Land', '{T}, Sacrifice Evolving Wilds: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.', null, '');
const EXPANSE = def('Terramorphic Expanse', 'Land', '{T}, Sacrifice Terramorphic Expanse: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.', null, '');
const VISTA = def('Prismatic Vista', 'Land', '{T}, Pay 1 life, Sacrifice Prismatic Vista: Search your library for a basic land card, put it onto the battlefield, then shuffle.', null, '');
const DELTA = def('Polluted Delta', 'Land', '{T}, Pay 1 life, Sacrifice Polluted Delta: Search your library for an Island or Swamp card, put it onto the battlefield, then shuffle.', null, '');
const ISLAND = def('Island', 'Basic Land — Island', '({T}: Add {U}.)', null, '');
const GRAVE = def('Watery Grave', 'Land — Island Swamp', '({T}: Add {U} or {B}.)\nAs Watery Grave enters, you may pay 2 life. If you don\'t, it enters tapped.', null, '');
const TOWER = def('Command Tower', 'Land', "{T}: Add one mana of any color in your commander's color identity.", null, '');
const FETCHES = [PASSAGE, WILDS, EXPANSE, VISTA, DELTA, ISLAND, GRAVE, TOWER, SWAMP];

type T = Awaited<ReturnType<typeof game>>;
const nameOf = (t: T, iid: string) => t.g().state.defs[t.g().state.cards[iid].defId].name;

/** From the card menu: Activate (not Mana), as the phone does. Returns the search question once the ability resolves. */
function fetch(t: T, iid: string) {
  const actions = t.r().cardActions(iid);
  expect(actions.some((a) => a.label === 'Mana')).toBe(false);
  const activate = actions.find((a) => a.label === 'Activate')!;
  expect(activate.disabled).toBeUndefined();
  act(() => activate.onPress());
  expect(t.r().payAsk).toBeNull(); // no mana to pay
  // 602.2: the costs are paid: it's in the graveyard, the ability waits on the stack.
  expect(t.g().state.players[0].zones.graveyard).toContain(iid);
  expect(t.r().snap.stack.items.map((i) => i.source.name)).toEqual([nameOf(t, iid)]);
  act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
  return t.r().snap.private['0']?.question as { kind: string; among: string[]; unsure: string[] };
}
const choose = (t: T, q: { among: string[] }, name: string) => {
  const pick = q.among.find((i) => nameOf(t, i) === name)!;
  act(() => { t.r().act({ kind: 'answer', seat: 0, answer: [pick] }); });
  return pick;
};

describe('fetch lands solo (useGoldfish + useRulesEngine)', () => {
  it('Fabled Passage with three other lands: costs first, a basic only, enters tapped, then untaps (4 lands)', async () => {
    const t = await game(FETCHES);
    expect(t.catalog.behaviourOf(PASSAGE.id)?.source).toBe('council');
    const [passage] = t.onto('Fabled Passage', 'Forest', 'Forest', 'Forest');
    t.nextTurn();
    // Not a mana source: no row on the Mana sheet.
    expect(t.r().floatSources().map((s) => s.name)).not.toContain('Fabled Passage');
    const q = fetch(t, passage);
    expect(q.kind).toBe('search');
    // Basic lands only: Forests, Swamps, Islands; never Watery Grave, Command Tower or a creature.
    expect(new Set(q.among.map((i) => nameOf(t, i)))).toEqual(new Set(['Forest', 'Swamp', 'Island']));
    expect(q.unsure).toEqual([]);
    const got = choose(t, q, "Island");
    expect(t.g().state.players[0].zones.battlefield).toContain(got);
    expect(t.g().state.cards[got].tapped).toBe(false); // 3 Forests + the Island = 4: untapped
    expect(t.r().snap.stack.items).toHaveLength(0);
    expect(t.g().state.players[0].life).toBe(40);
  });

  it('Fabled Passage with two other lands: 3 lands after (the Passage is gone), so it stays tapped', async () => {
    const t = await game(FETCHES);
    const [passage] = t.onto('Fabled Passage', 'Forest', 'Forest');
    t.nextTurn();
    const got = choose(t, fetch(t, passage), 'Swamp');
    expect(t.g().state.cards[got].tapped).toBe(true);
  });

  it('Evolving Wilds and Terramorphic Expanse: a basic land, tapped, whatever the land count', async () => {
    for (const name of ['Evolving Wilds', 'Terramorphic Expanse']) {
      const t = await game(FETCHES);
      const [land] = t.onto(name, 'Forest', 'Forest', 'Forest', 'Forest');
      t.nextTurn();
      expect(t.r().floatSources().map((s) => s.name)).not.toContain(name);
      const q = fetch(t, land);
      expect(new Set(q.among.map((i) => nameOf(t, i)))).toEqual(new Set(['Forest', 'Swamp', 'Island']));
      const got = choose(t, q, 'Forest');
      expect(t.g().state.cards[got].tapped).toBe(true);
    }
  });

  it('Prismatic Vista: 1 life as a cost, a basic land, untapped', async () => {
    const t = await game(FETCHES);
    const [vista] = t.onto('Prismatic Vista');
    t.nextTurn();
    const q = fetch(t, vista);
    expect(t.g().state.players[0].life).toBe(39);
    expect(new Set(q.among.map((i) => nameOf(t, i)))).toEqual(new Set(['Forest', 'Swamp', 'Island']));
    const got = choose(t, q, 'Swamp');
    expect(t.g().state.cards[got].tapped).toBe(false);
  });

  it('Polluted Delta: 1 life as a cost, any Island or Swamp card (Watery Grave too, not a Forest), untapped', async () => {
    const t = await game(FETCHES);
    const [delta] = t.onto('Polluted Delta');
    t.nextTurn();
    const q = fetch(t, delta);
    expect(t.g().state.players[0].life).toBe(39);
    expect(new Set(q.among.map((i) => nameOf(t, i)))).toEqual(new Set(['Island', 'Swamp', 'Watery Grave']));
    const got = choose(t, q, "Island");
    expect(t.g().state.cards[got].tapped).toBe(false);
  });
});

describe('Fabled Passage at a table (the table engine with the rules plug)', () => {
  it("Ana sees it in Gabo's graveyard while the ability waits; only Gabo is asked; the Island enters and untaps", async () => {
    const cards = [PASSAGE, FOREST, ISLAND, GRAVE];
    const res = await POST(new Request('http://x/api/table/records', { method: 'POST', body: JSON.stringify({ oracle_ids: oracleIdsOf(cards), names: namesWithoutOracleId(cards) }) }));
    const records = ((await res.json()) as { data: CouncilRecords }).data;
    const catalog = buildCatalog([{ seat: 0, defs: cards }, { seat: 1, defs: cards }], records);
    const deck = (seat: number): TableDeck => ({ deckId: `d${seat}`, name: `D${seat}`, commanders: [], library: cards.map((c: CardDef) => ({ def: c, quantity: 10 })) });
    let s = 7;
    const rand = () => { s = (s * 1103515245 + 12345) % 2 ** 31; return s / 2 ** 31; };
    const e = TableEngine.create([{ name: 'Gabo', deck: deck(0) }, { name: 'Ana', deck: deck(1) }], rand, rulesPlug(catalog, fixedRolls(20, 1, 1, 1)));
    e.start(new Date(0));
    for (const seat of [0, 1]) e.handle(seat, { kind: 'events', events: [{ type: 'keep', seat }] });
    const run = (seat: number, action: RulesAction) => {
      const m = e.handle(seat, { kind: 'rules', action }).messages.get(seat) as ServerMessage;
      if (m.t === 'reject') throw new Error(m.reason);
    };
    run(0, { kind: 'start' });
    const mine = (name: string) => [...e.state.players[0].zones.library, ...e.state.players[0].zones.hand].filter((i) => e.state.defs[e.state.cards[i].defId].name === name);
    const passage = mine('Fabled Passage')[0];
    run(0, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [passage, ...mine('Forest').slice(0, 3)], to: 'battlefield' }] });
    const index = catalog.behaviourOf(PASSAGE.id)!.faces[0].abilities.findIndex((a) => a.kind === 'activated');
    run(0, { kind: 'activate', seat: 0, iid: passage, index });
    // Costs paid: on Ana's phone the Passage is in Gabo's graveyard and the ability is on the stack.
    expect(e.view(1).players[0].zones.graveyard).toContain(passage);
    expect(snapshotOf(e.view(1))!.stack.items.map((i) => i.source.name)).toEqual(['Fabled Passage']);
    run(0, { kind: 'pass', seat: 0 });
    run(1, { kind: 'pass', seat: 1 });
    const q = (snapshotOf(e.view(0))!.private as Record<string, { question: { kind: string; among: string[] } }>)['0'].question;
    expect(q.kind).toBe('search');
    expect((snapshotOf(e.view(1))!.private as Record<string, unknown>)['0']).toBeUndefined();
    expect(new Set(q.among.map((i) => e.state.defs[e.state.cards[i].defId].name))).toEqual(new Set(['Forest', 'Island']));
    const island = q.among.find((i) => e.state.defs[e.state.cards[i].defId].name === 'Island')!;
    run(0, { kind: 'answer', seat: 0, answer: [island] });
    expect(e.state.players[0].zones.battlefield).toContain(island);
    expect(e.state.cards[island].tapped).toBe(false); // 3 Forests + Island
    expect(e.view(1).cards[island]?.tapped).toBe(false);
  });
});
