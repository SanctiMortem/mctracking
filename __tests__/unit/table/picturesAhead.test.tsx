/**
 * What a phone asks for before it is drawn (components/table/pictures.ts): what everybody sees and this player's own deck
 * by name, never another player's hidden card, a few at a time, and nothing while the app is away. Made-up cards.
 */
import { act, renderHook } from '@testing-library/react-native';
import { AppState, Image } from 'react-native';

import { came, deckPictures, forgetPictures, publicPictures, usePicturesAhead, wanting } from '@/components/table/pictures';
import { apply, createTable, type CardDef, type TableDeck, type TableEvent, type TableState } from '@/game';

const pic = (name: string) => `https://cards.scryfall.io/small/front/${name}.jpg`;
const def = (name: string): CardDef => ({ id: name, name, typeLine: 'Creature — Bear', oracleText: '', imageNormal: pic(name).replace('small', 'normal'), imageSmall: pic(name), faces: null, colors: [] });
const deck = (s: string): TableDeck => ({ deckId: s, name: s, commanders: [def(`${s}-chief`)], library: Array.from({ length: 12 }, (_, k) => ({ def: def(`${s}-${k}`), quantity: 1 })) });
/** The whole table, every hidden card in it (more than any phone is sent). */
function table() {
  let t = createTable(['a', 'b', 'c'].map((s) => ({ name: s, deck: deck(s) })));
  const go = (e: unknown) => { t = apply(t, e as TableEvent); };
  for (const p of t.players) { go({ type: 'draw', seat: p.seat, count: 4 }); go({ type: 'keep', seat: p.seat }); }
  return t;
}
const nameOf = (t: TableState, iid: string) => t.defs[t.cards[iid].defId].name;
const flush = () => act(async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); });

let ask: jest.SpyInstance;
let waiting: (() => void)[] = [];
beforeEach(() => { forgetPictures(); waiting = []; ask = jest.spyOn(Image, 'prefetch').mockImplementation(() => new Promise((done) => { waiting.push(() => done(true)); })); (AppState as { currentState: string }).currentState = 'active'; });
afterEach(() => { ask.mockRestore(); });
const asked = () => ask.mock.calls.map(([u]) => u as string);
const answerAll = async () => { for (let i = 0; i < 100 && waiting.length; i++) { waiting.splice(0).forEach((f) => f()); await flush(); } };

it("only what everybody sees: commanders, battlefields, a spell on the stack, a card revealed; no hand, no library, nothing face down", () => {
  let t = table();
  expect(publicPictures(t).sort()).toEqual(['a', 'b', 'c'].map((s) => pic(`${s}-chief`)));
  const [open, down, spell, shown] = t.players[1].zones.hand;
  t = apply(t, { type: 'move', seat: 1, iids: [open], to: 'battlefield' });
  t = apply(t, { type: 'move', seat: 1, iids: [down], to: 'battlefield', faceDown: true } as TableEvent);
  t = { ...t, rules: { stack: { items: [{ kind: 'spell', source: { iid: spell } }, { kind: 'activated', source: { iid: t.players[2].zones.hand[0] } }] }, revealed: { iids: [shown] } } as unknown as TableState['rules'] };
  expect(publicPictures(t).sort()).toEqual([...['a', 'b', 'c'].map((s) => `${s}-chief`), ...[open, spell, shown].map((i) => nameOf(t, i))].map(pic).sort());
});

it('the own deck in the order of the names, whatever the library or the hand, each picture once', () => {
  const cards = deck('a').library.map((l) => ({ name: l.def.name, small: l.def.imageSmall }));
  const other = [...cards.slice(5), ...cards.slice(0, 5), cards[3]];
  expect(deckPictures(other)).toEqual(deckPictures(cards));
  expect(deckPictures(cards)).toEqual([...cards.map((c) => c.small)].sort());
});

it('two at a time, after what the screen waits for, each once; nothing of the others', async () => {
  const t = table();
  const own = deckPictures(deck('a').library.map((l) => ({ name: l.def.name, small: l.def.imageSmall })));
  came(own[0]);
  const drawn = wanting();
  const h = renderHook(({ s }: { s: TableState }) => usePicturesAhead(s, own), { initialProps: { s: t } });
  await flush();
  expect(asked()).toEqual([]);
  drawn();
  await flush();
  expect(asked()).toHaveLength(2);
  h.rerender({ s: apply(t, { type: 'move', seat: 1, iids: [t.players[1].zones.hand[0]], to: 'battlefield' }) });
  await answerAll();
  const played = pic(nameOf(t, t.players[1].zones.hand[0]));
  expect(new Set(asked()).size).toBe(asked().length);
  expect(new Set(asked())).toEqual(new Set([...['a', 'b', 'c'].map((s) => pic(`${s}-chief`)), played, ...own.slice(1)]));
  expect(asked().filter((u) => own.includes(u))).toEqual(own.slice(1));
});

it('nothing more once the app is away or the table is left', async () => {
  const own = deckPictures(deck('a').library.map((l) => ({ name: l.def.name, small: l.def.imageSmall })));
  const h = renderHook(() => usePicturesAhead(table(), own));
  await flush();
  (AppState as { currentState: string }).currentState = 'background';
  await answerAll();
  expect(asked()).toHaveLength(2);
  (AppState as { currentState: string }).currentState = 'active';
  h.unmount();
  await answerAll();
  expect(asked()).toHaveLength(2);
});
