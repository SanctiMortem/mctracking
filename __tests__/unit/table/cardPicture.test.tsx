/**
 * A permanent whose picture doesn't arrive on this phone. The owner's report from a two-phone game: "an opponent can't
 * see my planeswalker, just the loyalty counter floating over there". The picture was all a card drew under its
 * counters, and React Native never asks again for one that failed. Made-up cards.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));

import { act, fireEvent, render } from '@testing-library/react-native';
import { Image, View } from 'react-native';

import { FADE_MS, SILENT_MS, WORDS_AFTER_MS } from '@/components/table/CardPicture';
import { setOtherWay } from '@/components/table/pictureRoads';
import { forgetPictures } from '@/components/table/pictures';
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
const loads = (s: Drawn, k = 0) => fireEvent(s.UNSAFE_getAllByType(Image)[k], 'load', { nativeEvent: {} });
const hears = (s: Drawn) => fireEvent(s.UNSAFE_getAllByType(Image)[0], 'progress', { nativeEvent: { loaded: 1, total: 9 } });
const wait = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });

// (The system's way alone; both ways: pictureOutage.test.tsx.)
beforeEach(() => { jest.useFakeTimers(); forgetPictures(); setOtherWay(null); });
afterEach(() => jest.useRealTimers());
const small = { uri: URL('small', 'Walker') }, normal = { uri: URL('normal', 'Walker') };

it('a permanent whose picture keeps us waiting shows which card it is under its counter; the picture fades in over it', () => {
  const s = render(<BoardCard def={walker} card={card} width={150} />);
  expect(s.getByLabelText('4 loyalty counters')).toBeTruthy();
  wait(WORDS_AFTER_MS);
  expect(s.getByText('Walker')).toBeTruthy();
  loads(s);
  expect(s.getByText('Walker')).toBeTruthy();
  wait(FADE_MS + 40);
  expect(s.queryByText('Walker')).toBeNull();
  fails(s);
  expect(s.getByText('Walker')).toBeTruthy();
});

it('a picture the phone has kept never shows the words: not the first time, nor when the card comes back under another name', () => {
  const s = render(<View><BoardCard key="c1" def={walker} card={card} width={150} /></View>);
  const words = () => s.queryByText('Walker');
  wait(WORDS_AFTER_MS - 50);
  expect(words()).toBeNull();
  loads(s);
  expect(words()).toBeNull();
  s.rerender(<View><BoardCard key="c900" def={walker} card={{ ...card, iid: 'c900' }} width={150} /></View>);
  // The same address, asked for as ever: the system answers from what it kept.
  expect(pictures(s)).toEqual([small]);
  wait(100);
  loads(s);
  wait(1000);
  expect(words()).toBeNull();
});

it('a picture that failed is asked for again, past what was kept of it, until it comes; the heavier size only every fourth time', () => {
  const s = render(<BoardCard def={walker} card={card} width={150} />);
  expect(pictures(s)).toEqual([small]);
  fails(s); wait(1500);
  expect(pictures(s)).toEqual([{ ...small, cache: 'reload' }]);
  fails(s); wait(5000);
  expect(pictures(s)).toEqual([{ ...small, cache: 'reload' }]);
  fails(s); wait(15_000); fails(s); wait(45_000);
  expect(pictures(s)).toEqual([{ ...normal, cache: 'reload' }]);
  loads(s);
  const asked = s.UNSAFE_getAllByType(Image)[0].props.source;
  wait(600_000);
  // (The very same source: another object that says something else would ask for it again.)
  expect(s.UNSAFE_getAllByType(Image)[0].props.source).toBe(asked);
  expect(s.queryByText('Walker')).toBeNull();
});

it('one the host does not have is asked for in the other size at the second try', () => {
  const s = render(<BoardCard def={walker} card={card} width={150} />);
  const lacks = () => fireEvent(s.UNSAFE_getAllByType(Image)[0], 'error', { nativeEvent: { responseCode: 404 } });
  lacks(); wait(1500); lacks(); wait(5000);
  expect(pictures(s)).toEqual([{ ...normal, cache: 'reload' }]);
});

it('one that had come before and fails now is asked for as ever, never past the cache', () => {
  const s = render(<BoardCard def={walker} card={card} width={150} />);
  loads(s); fails(s); wait(1500); fails(s); wait(5000);
  expect(pictures(s)).toEqual([small]);
});

it('a picture nothing is heard of is asked for again', () => {
  const s = render(<BoardCard def={walker} card={card} width={150} />);
  wait(SILENT_MS - 100);
  expect(pictures(s)).toEqual([small]);
  wait(200); wait(1);
  expect(pictures(s)).toEqual([{ ...small, cache: 'reload' }]);
});

it('one that is slow but arriving is left alone, and one waiting its turn behind others', () => {
  const s = render(<BoardCard def={walker} card={card} width={150} />);
  for (let k = 0; k < 20; k++) { wait(SILENT_MS - 3000); hears(s); }
  expect(pictures(s)).toEqual([small]);
  s.unmount();
  const two = render(<><BoardCard def={def('Other', 'Creature')} card={{ ...card, iid: 'c2' }} width={150} /><BoardCard def={walker} card={card} width={150} /></>);
  for (let k = 0; k < 5; k++) { wait(SILENT_MS - 3000); hears(two); }
  expect(pictures(two)[1]).toEqual(small);
  wait(SILENT_MS); wait(1);
  expect(pictures(two)[1]).toEqual({ ...small, cache: 'reload' });
});

it('one size is asked for: the normal one where it is needed, over the small one only when that is here already', () => {
  const s = render(<BoardCard def={walker} card={card} width={150} sharp />);
  expect(pictures(s)).toEqual([normal]);
  s.unmount();
  const field = render(<BoardCard def={walker} card={card} width={150} />);
  loads(field);
  const hand = render(<BoardCard def={walker} card={card} width={150} large />);
  expect(pictures(hand)).toEqual([small, normal]);
  loads(hand, 1);
  hand.unmount();
  // Both here: the one that is needed.
  expect(pictures(render(<BoardCard def={walker} card={card} width={150} large />))).toEqual([normal]);
  // A board zoomed in and out again keeps what it has.
  field.rerender(<BoardCard def={walker} card={card} width={150} sharp />);
  field.rerender(<BoardCard def={walker} card={card} width={150} />);
  expect(pictures(field)).toEqual([small, normal]);
});

it('another face or another art starts from nothing', () => {
  const s = render(<BoardCard def={walker} card={card} width={150} />);
  loads(s);
  s.rerender(<BoardCard def={{ ...walker, name: 'Turned', imageSmall: URL('small', 'turned') }} card={card} width={150} />);
  expect(pictures(s)).toEqual([{ uri: URL('small', 'turned') }]);
  wait(WORDS_AFTER_MS);
  expect(s.getByText('Turned')).toBeTruthy();
});

it('the small boards of the other opponents: the creature by name while its picture is not there', () => {
  const deck = { deckId: 'd', name: 'd', commanders: [], library: [{ def: def('Bear', 'Creature — Bear'), quantity: 1 }] };
  let t = createTable([{ name: 'Gabo', deck }, { name: 'Ana', deck }]);
  for (const p of t.players) t = apply(t, { type: 'keep', seat: p.seat } as TableEvent);
  t = apply(t, { type: 'move', seat: 1, iids: [t.players[1].zones.library[0]], to: 'battlefield' });
  const s = render(<OpponentGlance state={t} seats={[1]} width={120} height={200} top={0} tile={40} onShow={() => {}} />);
  wait(WORDS_AFTER_MS);
  expect(s.getByText('Bear')).toBeTruthy();
  loads(s);
  wait(FADE_MS + 40);
  expect(s.queryByText('Bear')).toBeNull();
});
