/**
 * A permanent whose picture doesn't arrive on this phone. The owner's report from a two-phone game: "an opponent can't
 * see my planeswalker, just the loyalty counter floating over there". The picture was all a card drew under its
 * counters, and React Native never asks again for one that failed. Made-up cards.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));

import { act, fireEvent, render } from '@testing-library/react-native';
import { Image } from 'react-native';

import { BoardCard } from '@/components/table/BoardCard';
import { OpponentGlance } from '@/components/table/OpponentGlance';
import { apply, createTable, type CardDef, type CardInstance, type TableEvent } from '@/game';

const URL = (size: string, name = 'walker') => `https://cards.scryfall.io/${size}/front/a/b/${name}.jpg`;
const def = (name: string, typeLine: string, more: Partial<CardDef> = {}): CardDef => ({ id: name, name, typeLine, oracleText: '', imageNormal: URL('normal', name), imageSmall: URL('small', name), faces: null, colors: [], ...more });
const walker = def('Walker', 'Legendary Planeswalker — Test', { loyalty: '4' });
const card = { iid: 'c1', defId: 'Walker', owner: 0, controller: 0, tapped: false, faceDown: false, faceIndex: 0, counters: { loyalty: 4 } } as unknown as CardInstance;
type Drawn = ReturnType<typeof render>;
const pictures = (s: Drawn) => s.UNSAFE_queryAllByType(Image).map((i) => i.props.source as { uri: string; cache?: string });
const fails = (s: Drawn) => fireEvent(s.UNSAFE_getAllByType(Image)[0], 'error', { nativeEvent: { error: 'offline' } });
const loads = (s: Drawn) => fireEvent(s.UNSAFE_getAllByType(Image)[0], 'load', { nativeEvent: {} });
const wait = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('a permanent shows which card it is under its counter until its picture is there, and again if the picture fails', () => {
  const s = render(<BoardCard def={walker} card={card} width={150} />);
  expect(s.getByLabelText('4 loyalty counters')).toBeTruthy();
  expect(s.getByText('Walker')).toBeTruthy();
  loads(s);
  expect(s.queryByText('Walker')).toBeNull();
  fails(s);
  expect(s.getByText('Walker')).toBeTruthy();
});

it('a picture that failed is asked for again, past what was kept of it, until it comes', () => {
  const s = render(<BoardCard def={walker} card={card} width={150} />);
  expect(pictures(s)).toEqual([{ uri: URL('small', 'Walker') }]);
  fails(s);
  wait(1500);
  expect(pictures(s)).toEqual([{ uri: URL('normal', 'Walker'), cache: 'reload' }]);
  fails(s);
  wait(5000);
  expect(pictures(s)).toEqual([{ uri: URL('small', 'Walker'), cache: 'reload' }]);
  loads(s);
  expect(s.queryByText('Walker')).toBeNull();
  wait(600_000);
  expect(pictures(s)).toEqual([{ uri: URL('small', 'Walker'), cache: 'reload' }]);
});

it('a picture that neither comes nor fails (a stalled line) is asked for again too', () => {
  const s = render(<BoardCard def={walker} card={card} width={150} />);
  wait(19_000);
  expect(pictures(s)[0].cache).toBeUndefined();
  wait(1000);
  expect(pictures(s)[0].cache).toBe('reload');
});

it('another face or another art starts from nothing', () => {
  const s = render(<BoardCard def={walker} card={card} width={150} />);
  loads(s);
  s.rerender(<BoardCard def={{ ...walker, name: 'Turned', imageSmall: URL('small', 'turned') }} card={card} width={150} />);
  expect(s.getByText('Turned')).toBeTruthy();
  expect(pictures(s)).toEqual([{ uri: URL('small', 'turned') }]);
});

it('the small boards of the other opponents: the creature by name while its picture is not there', () => {
  const deck = { deckId: 'd', name: 'd', commanders: [], library: [{ def: def('Bear', 'Creature — Bear'), quantity: 1 }] };
  let t = createTable([{ name: 'Gabo', deck }, { name: 'Ana', deck }]);
  for (const p of t.players) t = apply(t, { type: 'keep', seat: p.seat } as TableEvent);
  t = apply(t, { type: 'move', seat: 1, iids: [t.players[1].zones.library[0]], to: 'battlefield' });
  const s = render(<OpponentGlance state={t} seats={[1]} width={120} height={200} top={0} tile={40} onShow={() => {}} />);
  expect(s.getByText('Bear')).toBeTruthy();
  loads(s);
  expect(s.queryByText('Bear')).toBeNull();
});
