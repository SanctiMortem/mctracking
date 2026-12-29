/**
 * The owner's report of 29 December 2026: "suddenly most of the upcoming cards if not all didn't render.. half my hand
 * was white and the board and such". What the player is left looking at when the pictures stop coming, how soon after they
 * can come again they do, and how much the phone asks meanwhile. Made-up cards.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));

import { act, fireEvent, render } from '@testing-library/react-native';
import { AppState, Image, View } from 'react-native';

import { BoardCard } from '@/components/table/BoardCard';
import { SILENT_MS, WORDS_AFTER_MS } from '@/components/table/CardPicture';
import { AT_ONCE, fileName, OTHER_LIMIT_MS, pictureHealth, setOtherWay } from '@/components/table/pictureRoads';
import { came, forgetPictures } from '@/components/table/pictures';
import type { CardDef } from '@/game';

const URL = (size: string, k: number) => `https://cards.scryfall.io/${size}/front/a/b/${k}.jpg?17`;
const def = (k: number): CardDef => ({ id: `d${k}`, name: `Card ${k}`, typeLine: 'Creature', oracleText: '', imageNormal: URL('normal', k), imageSmall: URL('small', k), faces: null, colors: [], manaCost: '{2}{G}' });
/** A download that hangs can't be called off: the system ends it after this. */
const SYSTEM_LIMIT_MS = 60_000;
/** What a request meets (thin: only the small size gets through): a picture, no network, nothing at all, or a refusal. */
type Net = 'ok' | 'offline' | 'silent' | 'thin' | 429 | 404;

/** Cards on a phone whose two ways to the pictures do as told, a second at a time. */
function phone(n: number, start: { system: Net; other: Net | 'none' }, sharp = false) {
  const net = { ...start };
  const asked = { system: 0, other: 0 };
  /** Downloads that hang, now and at most. */
  let open = 0, most = 0;
  /** What was downloaded the other way. */
  const sizes: string[] = [];
  if (start.other === 'none') setOtherWay(null);
  else setOtherWay(async (uri) => {
    asked.other++; open++; sizes.push(uri.split('/')[3]); most = Math.max(most, open);
    const does = net.other === 'thin' ? (uri.includes('/small/') ? 'ok' : 'silent') : net.other;
    if (does === 'silent') return new Promise<string>(() => { setTimeout(() => { open--; }, SYSTEM_LIMIT_MS); });
    open--;
    if (does === 'ok') return `file:///cache/${fileName(uri)}`;
    throw new Error(net.other === 'offline' ? 'The Internet connection appears to be offline.' : `response has status ${net.other}`);
  });
  const all = (count: number) => <View>{Array.from({ length: count }, (_, k) => <BoardCard key={k} def={def(k)} width={80} sharp={sharp} />)}</View>;
  const s = render(all(n));
  const answered = new WeakSet<object>(), seen = new WeakSet<object>();
  /** What the system has kept comes whatever the network does. */
  const kept = new Set<string>();
  const second = async () => {
    for (const i of s.UNSAFE_queryAllByType(Image)) {
      const source = i.props.source as { uri: string };
      const here = source.uri.startsWith('file:') || kept.has(source.uri);
      if (!here && !seen.has(source)) { seen.add(source); asked.system++; }
      const does = here ? 'ok' : net.system;
      if (answered.has(source) || does === 'silent') continue;
      answered.add(source);
      if (does === 'ok') kept.add(source.uri);
      await act(async () => { fireEvent(i, does === 'ok' ? 'load' : 'error', { nativeEvent: { responseCode: typeof does === 'number' ? does : undefined } }); });
    }
    await act(async () => { await jest.advanceTimersByTimeAsync(1000); });
  };
  return {
    s, net, asked, sizes, second, most: () => most,
    run: async (secs: number) => { for (let k = 0; k < secs; k++) await second(); },
    show: (count: number) => s.rerender(all(count)),
    missing: () => s.queryAllByText(/^Card \d+$/).length,
    /** Seconds until every picture is there. */
    whole: async (max = 200) => { let t = 0; while (s.queryAllByText(/^Card \d+$/).length && t < max) { await second(); t++; } return t; },
  };
}
beforeEach(() => { jest.useFakeTimers(); forgetPictures(); });
afterEach(() => { forgetPictures(); jest.useRealTimers(); });

it('a card whose picture is not here says its name and its cost', async () => {
  const p = phone(1, { system: 'offline', other: 'none' });
  await p.run(1);
  expect(p.s.getByText('Card 0')).toBeTruthy();
  expect(p.s.getByLabelText('{2}{G}')).toBeTruthy();
});

it('the connection dies without a word: every card has its picture the other way, and new ones take that way at once', async () => {
  const p = phone(12, { system: 'ok', other: 'ok' });
  await p.run(2);
  expect(p.missing()).toBe(0);
  expect(p.asked.other).toBe(0);
  p.net.system = 'silent';
  p.show(20);
  await p.run(1);
  expect(p.missing()).toBe(8);
  const t = await p.whole();
  expect(t).toBeLessThanOrEqual(SILENT_MS / 1000 + 4);
  // The next cards don't wait for it to be found out again.
  const before = p.asked.system;
  p.show(28);
  await p.run(1);
  expect(await p.whole()).toBeLessThanOrEqual(2);
  expect(p.asked.other).toBe(16);
  expect(p.asked.system).toBe(before);
  // A card drawn again takes the file that is here.
  const files = p.asked.other;
  p.show(0); p.show(28);
  await p.run(2);
  expect(p.missing()).toBe(0);
  expect(p.asked.other).toBe(files);
});

it.each([10, 60, 180, 600])('no network for %i s: they all come within 32 s of its return, and one card at a time asked meanwhile', async (secs) => {
  const p = phone(40, { system: 'offline', other: 'offline' });
  await p.run(2);
  const first = p.asked.system + p.asked.other;
  await p.run(secs);
  // Every card once, then ever more slowly up to one in 30 s for the whole table.
  expect(p.asked.system + p.asked.other - first).toBeLessThanOrEqual(8 + secs / 25);
  p.net.system = p.net.other = 'ok';
  expect(await p.whole()).toBeLessThanOrEqual(32);
});

it('a network that hardly works: the small size is what is asked for again, and it stands while the normal one is waited for', async () => {
  const p = phone(12, { system: 'silent', other: 'thin' }, true);
  await p.run(1);
  expect(await p.whole()).toBeLessThanOrEqual(SILENT_MS / 1000 + 6);
  expect(p.sizes[0]).toBe('small');
  expect(p.sizes.filter((x) => x === 'small')).toHaveLength(12);
  // Opened large later: never white, the small one is there from the first.
  p.s.unmount();
  const again = render(<BoardCard def={def(3)} width={300} large full />);
  act(() => { jest.advanceTimersByTime(100); });
  await act(async () => {});
  expect(again.UNSAFE_getAllByType(Image).map((i) => (i.props.source as { uri: string }).uri)).toContain(`file:///cache/${fileName(URL('small', 3))}`);
  // The network is well again: the sharp ones come over them.
  p.net.other = 'ok';
  await act(async () => { await jest.advanceTimersByTimeAsync(90_000); });
  expect(p.sizes).toContain('large');
});

it('the app opened again: they are asked for at once', async () => {
  let opened: (s: string) => void = () => {};
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, f: typeof opened) => { opened = f; return { remove() {} }; }) as never);
  const p = phone(12, { system: 'offline', other: 'offline' });
  await p.run(300);
  p.net.system = p.net.other = 'ok';
  act(() => opened('active'));
  expect(await p.whole()).toBeLessThanOrEqual(3);
});

it('the host says it is asked too much: one card asks, not forty', async () => {
  const p = phone(40, { system: 429, other: 429 });
  await p.run(2);
  const first = p.asked.system + p.asked.other;
  await p.run(120);
  expect(p.asked.system + p.asked.other - first).toBeLessThanOrEqual(10);
  expect(pictureHealth()).toMatch(/429 x/);
});

it('the other way too hangs: few downloads are left hanging at once', async () => {
  const p = phone(40, { system: 'silent', other: 'silent' });
  await p.run(120);
  expect(p.most()).toBeGreaterThan(0);
  expect(p.most()).toBeLessThanOrEqual(AT_ONCE * SYSTEM_LIMIT_MS / OTHER_LIMIT_MS);
  p.net.other = 'ok';
  expect(await p.whole()).toBeLessThanOrEqual(60);
});

it('one picture the host does not have never slows the others, and is asked for ever less often', async () => {
  const p = phone(1, { system: 404, other: 404 });
  for (let k = 0; k < 600; k++) { if (k % 5 === 0) came(`https://cards.scryfall.io/small/other-${k}.jpg`); await p.second(); }
  expect(p.asked.system + p.asked.other).toBeLessThanOrEqual(12);
  expect(p.missing()).toBe(1);
});

it('a picture that comes in good time asks nothing twice and never shows the words', async () => {
  const p = phone(12, { system: 'ok', other: 'ok' });
  act(() => { jest.advanceTimersByTime(WORDS_AFTER_MS - 50); });
  await p.run(30);
  expect(p.asked).toEqual({ system: 12, other: 0 });
});

it('each address has its own file, safe as a name', () => {
  expect(fileName(URL('small', 7))).toBe('small-front-a-b-7-17.jpg');
  expect(fileName(URL('normal', 7))).not.toBe(fileName(URL('small', 7)));
});
