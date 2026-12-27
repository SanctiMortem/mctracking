jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@/components/table/BoardCard', () => ({ BoardCard: () => null }));

/**
 * The art chosen for a token is remembered with the deck on this phone (components/table/tokenArtMemory.ts): the next
 * token of that kind, and the next game, come with it; "Plain" stays plain; a kind that got its picture by itself is
 * offered once. The picker lights one to compare and uses it with one button.
 */
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';

import { TokenArtSheet } from '@/components/table/TableSheets';
import { useTokenArt, type FindTokenArt } from '@/components/table/tokenArt';
import { deckKey, loadTokenArt, setTokenArtFolder } from '@/components/table/tokenArtMemory';
import { apply, createTable, type TableEvent, type TableState } from '@/game';
import { customTokenDef } from '@/game/actions';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import type { TokenPrint } from '@/services/tokenArt';

const files = new Map<string, string>();
beforeEach(() => { files.clear(); setTokenArtFolder({ read: async (k) => files.get(k) ?? null, write: (k, t) => { files.set(k, t); }, remove: (k) => { files.delete(k); } }); });
afterAll(() => setTokenArtFolder(undefined));

const IMG = (id: string) => `https://cards.scryfall.io/normal/front/a/b/${id}.jpg`;
const print = (id: string): TokenPrint => ({ scryfallId: id, name: 'Dragon', typeLine: 'Token Creature — Dragon', oracleText: 'Flying', power: '5', toughness: '5', colors: ['R'], imageNormal: IMG(id), imageSmall: IMG(`${id}s`) });
const DRAGON = customTokenDef({ name: 'Dragon', power: '5', toughness: '5', colors: ['R'], typeLine: 'Token Creature — Dragon' });
const DECK = deckKey({ name: 'Dragons', commanders: [{ id: 'atarka' }] });

function table(): TableState {
  let s = createTable([{ name: 'Me', deck: { deckId: 'd', name: 'Dragons', commanders: [], library: [] } }]);
  s = { ...s, phase: 'playing' } as TableState;
  return apply(s, { type: 'token_create', seat: 0, def: DRAGON, count: 1 } as TableEvent);
}

const T0 = table();

it('a deck is told by its commanders, else by its name', () => {
  expect(deckKey({ name: 'A', commanders: [{ id: 'x' }, { id: 'y' }] })).toBe(deckKey({ name: 'B', commanders: [{ id: 'y' }, { id: 'x' }] }));
  expect(deckKey({ name: 'A', commanders: [] })).not.toBe(deckKey({ name: 'B', commanders: [] }));
});

it('first time: the app finds a picture, and offers the choice once; the choice is remembered and comes back with no lookup', async () => {
  const find: FindTokenArt = jest.fn(async () => ({ best: print('a'), choices: [print('a'), print('b')] }));
  const sent: TableEvent[] = [];
  const first = renderHook(() => useTokenArt(T0, (e) => { sent.push(e); return true; }, find, 0, DECK));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({ type: 'token_art', imageNormal: IMG('a') });
  await waitFor(() => expect(first.result.current.offer).toEqual({ defId: DRAGON.id, name: 'Dragon' }));
  // The player chooses another: kept with the deck.
  act(() => first.result.current.keep(DRAGON.id, { imageNormal: IMG('b'), imageSmall: IMG('bs') }));
  expect((await loadTokenArt(DECK)).art[DRAGON.id]).toEqual({ imageNormal: IMG('b'), imageSmall: IMG('bs') });
  first.unmount();

  // The next game with this deck: that art at once, nothing asked, nothing offered.
  const again: FindTokenArt = jest.fn(async () => ({ best: print('z'), choices: [print('z'), print('b')] }));
  const sent2: TableEvent[] = [];
  const second = renderHook(() => useTokenArt(T0, (e) => { sent2.push(e); return true; }, again, 0, DECK));
  await waitFor(() => expect(sent2).toHaveLength(1));
  expect(sent2[0]).toMatchObject({ type: 'token_art', defId: DRAGON.id, imageNormal: IMG('b'), imageSmall: IMG('bs') });
  expect(again).not.toHaveBeenCalled();
  expect(second.result.current.offer).toBeNull();
  // Another deck knows nothing of it.
  const other: TableEvent[] = [];
  renderHook(() => useTokenArt(T0, (e) => { other.push(e); return true; }, again, 0, deckKey({ name: 'Other', commanders: [] })));
  await waitFor(() => expect(other).toHaveLength(1));
  // (What the app finds by itself, as answered once while it runs: not this deck's choice.)
  expect((other[0] as { imageNormal: string }).imageNormal).not.toBe(IMG('b'));
});

it('"Plain" is remembered too: no picture is put back; "Default art" forgets the choice', async () => {
  const find: FindTokenArt = jest.fn(async () => ({ best: print('a'), choices: [print('a'), print('b')] }));
  const h = renderHook(() => useTokenArt(T0, () => true, find, 0, DECK));
  await waitFor(() => expect(h.result.current.offer).not.toBeNull());
  act(() => h.result.current.keep(DRAGON.id, { imageNormal: null, imageSmall: null }));
  h.unmount();
  const sent: TableEvent[] = [];
  const find2: FindTokenArt = jest.fn(async () => ({ best: print('a'), choices: [print('a')] }));
  const again = renderHook(() => useTokenArt(T0, (e) => { sent.push(e); return true; }, find2, 0, DECK));
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  expect(sent).toEqual([]);
  expect(find2).not.toHaveBeenCalled();
  act(() => again.result.current.keep(DRAGON.id, null));
  expect((await loadTokenArt(DECK)).art[DRAGON.id]).toBeUndefined();
});

it('a phone that cannot keep files still shows tokens with the picture it finds', async () => {
  setTokenArtFolder(null);
  const find: FindTokenArt = jest.fn(async () => ({ best: print('a'), choices: [print('a'), print('b')] }));
  const sent: TableEvent[] = [];
  renderHook(() => useTokenArt(T0, (e) => { sent.push(e); return true; }, find, 0, DECK));
  await waitFor(() => expect(sent).toHaveLength(1));
});

it('the picker: touch one to light it, one button uses it and remembers it; the one in use is marked', async () => {
  const s0 = table();
  const s = apply(s0, { type: 'token_art', seat: 0, defId: DRAGON.id, imageNormal: IMG('a'), imageSmall: IMG('as') } as TableEvent);
  const find: FindTokenArt = jest.fn(async () => ({ best: print('a'), choices: [print('a'), print('b')] }));
  const dispatch = jest.fn(() => true), onKeep = jest.fn(), onClose = jest.fn();
  render(<TokenArtSheet state={s} defId={DRAGON.id} dispatch={dispatch as never} find={find} onPlain={() => {}} onKeep={onKeep} onClose={onClose} />);
  await waitFor(() => expect(screen.getAllByTestId('token-art-tile')).toHaveLength(2));
  expect(screen.getAllByText(en.table.tokenArt.inUse)).toHaveLength(1);
  // Nothing lit yet: the button waits.
  fireEvent.press(screen.getByText(en.table.tokenArt.use));
  expect(dispatch).not.toHaveBeenCalled();
  fireEvent.press(screen.getAllByTestId('token-art-tile')[1]);
  fireEvent.press(screen.getByText(en.table.tokenArt.use));
  expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'token_art', defId: DRAGON.id, imageNormal: IMG('b') }));
  expect(onKeep).toHaveBeenCalledWith(DRAGON.id, { imageNormal: IMG('b'), imageSmall: IMG('bs') });
  expect(onClose).toHaveBeenCalled();
});

it('has the same words in both languages', () => {
  expect(Object.keys(es.table.tokenArt).sort()).toEqual(Object.keys(en.table.tokenArt).sort());
});
