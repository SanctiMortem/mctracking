/**
 * A question asked in the middle of answering another one (a land fetched that asks "pay 2 life?"): dropping the
 * second put the first back as "waiting for you" without the question itself. The phone had nothing to choose
 * from, only "Skip it: continue by hand", which stops the engine: the search was lost (found 2026-12-24).
 */
import { act, renderHook } from '@testing-library/react-native';

import type { CardDef, TableDeck } from '@/game';
import { viewFor } from '@/game/view';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { buildCatalog } from '@/rules/engine/catalog';
import { snapshotOf } from '@/rules/engine/live';
import { defaultAnswer } from '@/rules/engine/sandbox';

const card = (name: string, typeLine: string, oracleText: string): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null, manaCost: '', manaValue: 0 });
const FETCH = card('Seeker Path', 'Land', '{T}, Sacrifice this land: Search your library for a Forest card, put it onto the battlefield, then shuffle.');
const SHOCK = card('Thorny Grove', 'Land — Forest Swamp', '({T}: Add {G} or {B}.)\nAs this land enters, you may pay 2 life. If you don\'t, it enters tapped.');
const deck: TableDeck = { deckId: 'd', name: 'd', commanders: [], library: [{ def: FETCH, quantity: 20 }, { def: SHOCK, quantity: 20 }] };
const catalog = buildCatalog([{ seat: 0, defs: [FETCH, SHOCK] }], {});

const setup = () => {
  const h = renderHook(() => { const solo = useGoldfish(deck, 'You'); return { solo, ...useRulesEngine(solo, catalog) }; });
  const r = () => h.result.current;
  const snap = () => snapshotOf(r().solo.state)!;
  const question = () => snap().private['0']?.question as { kind: string; text: string; cards?: string[]; among?: string[] } | undefined;
  act(() => { r().game.dispatch({ type: 'keep', seat: 0 }); });
  const s = r().solo.state;
  const fetch = [...s.players[0].zones.hand, ...s.players[0].zones.library].find((i) => s.cards[i].defId === FETCH.id)!;
  act(() => { r().solo.dispatch({ type: 'move', seat: 0, iids: [fetch], to: 'battlefield' }); });
  act(() => { r().rules!.act({ kind: 'activate', seat: 0, iid: fetch, index: 0, pay: { self: true } } as never); });
  for (let i = 0; i < 4 && !question() && snap().stack.items.length; i++) act(() => { r().rules!.act({ kind: 'pass', seat: 0 }); });
  expect(question()?.kind).toBe('search');
  const found = r().solo.state.players[0].zones.library.find((i) => r().solo.state.cards[i].defId === SHOCK.id)!;
  const first = question();
  act(() => { r().rules!.act({ kind: 'answer', seat: 0, answer: [found] } as never); });
  expect(snap().pending?.kind).toBe('replay');
  expect(question()?.kind).toBe('pay');
  return { r, snap, question, found, first };
};

it('dropping the second question asks the first again, and it can be answered', () => {
  const { r, snap, question, found, first } = setup();
  act(() => { r().rules!.act({ kind: 'cancel', seat: 0 }); });
  expect(snap().pending?.kind).toBe('resolve');
  expect(question()).toEqual(first);
  act(() => { r().rules!.act({ kind: 'answer', seat: 0, answer: [found] } as never); });
  act(() => { r().rules!.act({ kind: 'answer', seat: 0, answer: defaultAnswer(question() as never) }); });
  expect(snap().pending).toBeUndefined();
  expect(r().solo.state.players[0].zones.battlefield).toContain(found);
});

it('while the second question is up, no view has the cards of the first, nor the card just found', () => {
  const { r, first, found } = setup();
  const hidden = (first!.cards ?? first!.among ?? []).filter((i) => r().solo.state.players[0].zones.library.includes(i));
  expect(hidden).toContain(found);
  // (The engine keeps them, and asks the first again whole: the test above.)
  for (const viewer of [0, null]) {
    const rules = JSON.stringify(viewFor(r().solo.state, viewer).rules);
    expect(hidden.filter((i) => rules.includes(`"${i}"`))).toEqual([]);
  }
});
