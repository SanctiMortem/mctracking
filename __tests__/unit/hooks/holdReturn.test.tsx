/**
 * The pass setting a player finds when they come back to a table (Gabo, 2026-12-26): the phone's own path, with
 * useSharedTable on a fake line to real tables (game engine + rules plug) and the bar's pass button drawn from it.
 * Leaving for another table, the background, a dropped line; and a saved game against the computer.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@clerk/clerk-expo', () => ({ useAuth: () => ({ getToken: async () => 'token' }) }));

import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState } from 'react-native';

import { TurnButtons } from '@/components/table/RulesPanel';
import type { SavedSolo } from '@/components/table/soloSave';
import type { CardDef, TableDeck } from '@/game';
import { fixedRolls } from '@/game/actions';
import { TableEngine, type ClientAction, type ServerMessage } from '@/game/engine';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import { useSharedTable } from '@/hooks/useSharedTable';
import { ACT_FOR_WAIT_MS } from '@/rules/engine/actFor';
import { buildCatalog } from '@/rules/engine/catalog';
import { snapshotOf, type RulesAction } from '@/rules/engine/live';
import { rulesPlug } from '@/rules/engine/server';

const GAIN: CardDef = { id: 'Gain', name: 'Gain', typeLine: 'Instant', oracleText: 'You gain 5 life.', imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null };
const DECK: TableDeck = { deckId: 'd', name: 'D', commanders: [], library: [{ def: GAIN, quantity: 40 }] };
const catalog = buildCatalog([{ seat: 0, defs: [GAIN] }], {});

/** One table on the server: Ana hosts (seat 0), this phone is Gabo (seat 1). Presence as the Durable Object keeps it. */
class Room {
  away: number | undefined = 0;
  now = 1_000_000;
  engine: TableEngine;
  constructor() {
    let s = 3;
    this.engine = TableEngine.create(['Ana', 'Gabo'].map((name) => ({ name, deck: DECK })), () => (s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31,
      rulesPlug(catalog, fixedRolls(20, 1), { awaySince: (seat) => (seat === 1 ? this.away : undefined), now: () => this.now }));
    this.engine.start(new Date(0));
    for (const seat of [0, 1]) this.engine.handle(seat, { kind: 'events', events: [{ type: 'keep', seat }] });
    this.ana({ kind: 'start', flow: 'auto' });
  }
  gone(yes: boolean) { this.away = yes ? this.away ?? this.now : undefined; }
  get snap() { return snapshotOf(this.engine.state)!; }
  handle(seat: number, action: ClientAction, id?: string) {
    const out = this.engine.handle(seat, action, id).messages;
    for (const w of lines) if (w.room === this && w.seated && w.readyState === 1) w.tell(out.get(1));
  }
  ana(action: RulesAction) { this.handle(0, { kind: 'rules', action }); }
  cast() { this.ana({ kind: 'cast', seat: 0, iid: this.engine.state.players[0].zones.hand[0], pay: { self: true } }); this.ana({ kind: 'pass', seat: 0 }); }
}
let rooms: Record<string, Room>;
let lines: Line[] = [];
class Line {
  static OPEN = 1;
  readyState = 0;
  seated = false;
  room: Room;
  onopen?: () => void;
  onmessage?: (e: { data: string }) => void;
  onclose?: (e: { code: number }) => void;
  constructor(url: string) { this.room = rooms[url]; lines.push(this); setTimeout(() => { this.readyState = 1; this.onopen?.(); }, 0); }
  tell(m: ServerMessage | undefined) { if (m) setTimeout(() => this.onmessage?.({ data: JSON.stringify(m) }), 0); }
  send(raw: string) {
    const m = JSON.parse(raw);
    if (m.t === 'hello') { this.seated = true; this.room.gone(false); this.tell(this.room.engine.welcome(1)); }
    if (m.t === 'app') this.room.gone(m.state === 'background');
    if (m.t === 'act') this.room.handle(1, m.action, m.id);
  }
  close(code = 1000) { if (this.readyState === 3) return; this.readyState = 3; this.room.gone(true); setTimeout(() => this.onclose?.({ code }), 0); }
}

function Seat({ url }: { url: string }) {
  const t = useSharedTable(url);
  const { game, rules } = useRulesEngine(t, t.ready ? catalog : null);
  return t.ready && rules ? <TurnButtons state={game.state} rules={rules} /> : null;
}
const wait = (ms = 50) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const setting = () => screen.getByTestId('pass-setting-name').props.children;
const pick = async (label: string) => { fireEvent.press(screen.getByTestId('pass-setting')); fireEvent.press(screen.getByLabelText(label)); await wait(); };
const ALL = 'Hold every priority';
const COULD = 'Hold in any step if I could answer';
const NEXT = 'Hold next priority (once)';
/** What the app's screens hear when the phone goes to the background or comes back. */
let appTo: (s: 'active' | 'background') => void;

beforeEach(() => {
  jest.useFakeTimers();
  rooms = { a: new Room(), b: new Room() };
  lines = [];
  (global as unknown as { WebSocket: unknown }).WebSocket = Line;
  const heard = new Set<(s: never) => void>();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, f: (s: never) => void) => { heard.add(f); return { remove: () => heard.delete(f) }; }) as never);
  appTo = (s) => heard.forEach((f) => f(s as never));
});
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

it.each([[ALL, 'Hold all'], [COULD, 'If I can answer'], [NEXT, 'Hold 1']])('%s: off to another table and back, the host having passed for him: the button still says it, and it works', async (label, face) => {
  const v = render(<Seat url="a" />);
  await wait();
  await pick(label);
  expect(setting()).toBe(face);
  v.unmount();
  // The other table has its own setting.
  const other = render(<Seat url="b" />);
  await wait();
  expect(setting()).toBe('Until targeted');
  const a = rooms.a;
  a.cast();
  expect(a.snap.stack.priority).toBe(1);
  a.now += ACT_FOR_WAIT_MS + 1;
  a.ana({ kind: 'act_for', seat: 0, for: 1 });
  expect(a.snap.stack.items).toHaveLength(0);
  other.unmount();
  render(<Seat url="a" />);
  await wait();
  expect(setting()).toBe(face);
  // The next cast stops for him: he can answer it, and the button is his to press.
  await act(async () => { a.cast(); });
  await wait();
  expect(a.snap.stack.items).toHaveLength(1);
  expect(screen.getByLabelText('Pass').props.accessibilityState.disabled).toBe(false);
  // His own Pass: Hold all is still on, on the server and on the button; Hold 1 was for that stop.
  fireEvent.press(screen.getByLabelText('Pass'));
  await wait();
  expect(a.snap.stack.items).toHaveLength(0);
  expect(a.snap.holdAll).toEqual(label === ALL ? [1] : undefined);
  expect(a.snap.holdCould).toEqual(label === COULD ? [1] : undefined);
  expect(setting()).toBe(label === NEXT ? 'Until targeted' : face);
});

it('the background and a dropped line keep it too', async () => {
  render(<Seat url="a" />);
  await wait();
  await pick(ALL);
  const a = rooms.a;
  await act(async () => { appTo('background'); });
  a.now += ACT_FOR_WAIT_MS + 1;
  a.cast();
  a.ana({ kind: 'act_for', seat: 0, for: 1 });
  await act(async () => { appTo('active'); });
  await wait();
  expect(setting()).toBe('Hold all');
  await act(async () => { a.cast(); });
  await wait();
  expect(a.snap.stack.priority).toBe(1);
  // The line drops with his priority waiting; the host passes for him; it comes back by itself.
  lines[lines.length - 1].close(1006);
  a.now += ACT_FOR_WAIT_MS + 1;
  a.ana({ kind: 'act_for', seat: 0, for: 1 });
  await wait(2000);
  expect(lines).toHaveLength(2);
  expect(setting()).toBe('Hold all');
  await act(async () => { a.cast(); });
  expect(a.snap.stack.priority).toBe(1);
});

it('the end of the turn and what is picked under it: both still there after another table and a dropped line', async () => {
  const v = render(<Seat url="a" />);
  await wait();
  await pick('Pass everything, even aimed at me');
  await pick('Hold before the turn ends: always');
  v.unmount();
  const a = rooms.a;
  a.now += ACT_FOR_WAIT_MS + 1;
  render(<Seat url="a" />);
  await wait();
  lines[lines.length - 1].close(1006);
  await wait(2000);
  expect(setting()).toBe('Pass all');
  fireEvent.press(screen.getByTestId('pass-setting'));
  const on = screen.getAllByRole('button').filter((b) => b.props.accessibilityState?.selected).map((b) => b.props.accessibilityLabel);
  expect(on).toEqual(['Pass everything, even aimed at me', 'Hold before the turn ends: always', 'When nothing in my hand fits: Always ask me']);
  expect(a.snap.holdEnd).toEqual({ '1': 'always' });
});

it('against the computer: a game saved and resumed has the setting he left', async () => {
  let state!: SavedSolo['state'];
  function Solo({ saved }: { saved?: SavedSolo }) {
    const g = useGoldfish(DECK, 'Gabo', saved ? { deckId: 'd', saved } : undefined, { name: 'Computer', deck: DECK });
    const { game, rules } = useRulesEngine(g, catalog);
    state = game.state;
    if (game.state.phase === 'mulligan') return <TurnKeep keep={() => { game.dispatch({ type: 'keep', seat: 0 }); game.dispatch({ type: 'keep', seat: 1 }); }} />;
    return rules ? <TurnButtons state={game.state} rules={rules} /> : null;
  }
  const v = render(<Solo />);
  fireEvent.press(screen.getByLabelText('keep'));
  await wait();
  expect(setting()).toBe('If I can respond');
  await pick(ALL);
  expect(setting()).toBe('Hold all');
  const saved = JSON.parse(JSON.stringify({ v: 1, deckId: 'd', savedAt: '', state, log: [] })) as SavedSolo;
  v.unmount();
  render(<Solo saved={saved} />);
  await wait();
  expect(setting()).toBe('Hold all');
});

function TurnKeep({ keep }: { keep: () => void }) {
  const { Pressable } = require('react-native');
  return <Pressable accessibilityLabel="keep" onPress={keep} />;
}
