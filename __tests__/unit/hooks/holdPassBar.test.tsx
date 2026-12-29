/**
 * One Pass control at a table game (AUTO_PASS_DESIGN §9): the big button passes; the chevron segment
 * beside it shows the pass setting (Auto, Target, Hold 1, Hold all) and a tap pops the four settings
 * up above it, the current one marked, the way the zones button pops the piles.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
import { PickButtons, PileBar } from '@/components/table/CombatPickBar';
import { DamageAskButtons } from '@/components/table/DamageAskBar';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { RulesBar, TurnButtons, passMode } from '@/components/table/RulesPanel';
import type { RulesControls } from '@/hooks/useRulesEngine';
import type { CardSpec } from '../rules/liveTable';
import { LiveTable } from '../rules/liveTable';

const CARDS: Record<string, CardSpec> = { Forest: ['Basic Land — Forest', ''], Heal: ['Instant', 'You gain 5 life.'] };
const controls = (g: LiveTable, act = jest.fn()) => ({ snap: g.snap, act, catalog: { behaviourOf: g.behaviourOf }, showPrompt: jest.fn() } as unknown as RulesControls);
const table = () => new LiveTable(CARDS, [['Heal'], []]).act({ kind: 'start', flow: 'auto' });
const Bars = ({ g, c }: { g: LiveTable; c: RulesControls }) => <><RulesBar state={g.t} rules={c} onStack={() => {}} /><TurnButtons state={g.t} rules={c} /></>;

it('the segment names the setting (Until targeted, the default); a tap pops the settings with it marked; picking one sends it and closes', () => {
  const g = table();
  const act = jest.fn();
  render(<Bars g={g} c={controls(g, act)} />);
  expect(screen.getByText('Until targeted')).toBeTruthy();
  expect(screen.queryByTestId('pass-pop')).toBeNull();
  fireEvent.press(screen.getByTestId('pass-setting'));
  expect(screen.getByTestId('pass-pop')).toBeTruthy();
  const rows = ['Pass until something targets me', 'Pass everything, even aimed at me', 'Hold next priority (once)', 'Hold every priority'];
  for (const r of rows) expect(screen.getByLabelText(r)).toBeTruthy();
  expect(screen.getByLabelText(rows[0]).props.accessibilityState?.selected).toBe(true);
  expect(screen.getByLabelText(rows[3]).props.accessibilityState?.selected).toBe(false);
  fireEvent.press(screen.getByLabelText(rows[3]));
  expect(act).toHaveBeenCalledWith({ kind: 'hold', seat: 0, mode: 'all' });
  expect(screen.queryByTestId('pass-pop')).toBeNull();
  // Tap again closes it, like the zones button.
  fireEvent.press(screen.getByTestId('pass-setting'));
  fireEvent.press(screen.getByTestId('pass-setting'));
  expect(screen.queryByTestId('pass-pop')).toBeNull();
});

it('the face follows the setting; from a hold, the level rows lower the hand (and set the level)', () => {
  const g = table().act({ kind: 'hold', seat: 0, mode: 'all' });
  expect(passMode(g.snap, 0)).toBe('all');
  const act = jest.fn();
  const v = render(<Bars g={g} c={controls(g, act)} />);
  expect(screen.getByText('Hold all')).toBeTruthy();
  expect(screen.getByText(/Holding every priority/)).toBeTruthy();
  fireEvent.press(screen.getByTestId('pass-setting'));
  fireEvent.press(screen.getByLabelText('Pass everything, even aimed at me'));
  expect(act.mock.calls).toEqual([[{ kind: 'hold', seat: 0, on: false, mode: 'all' }], [{ kind: 'pass_level', seat: 0, level: 'casts' }]]);
  v.unmount();
  const n = table().act({ kind: 'hold', seat: 0, mode: 'next' });
  const v2 = render(<Bars g={n} c={controls(n)} />);
  expect(screen.getByText('Hold 1')).toBeTruthy();
  v2.unmount();
  const t = table().act({ kind: 'pass_level', seat: 0, level: 'casts' });
  render(<Bars g={t} c={controls(t)} />);
  expect(screen.getByText('Pass all')).toBeTruthy();
});

it('the big button passes this priority only: Hold all is still on, and still what the button says', () => {
  const g = table().act({ kind: 'hold', seat: 0, mode: 'all' });
  const act = jest.fn((a) => { g.act(a); return true; });
  const v = render(<Bars g={g} c={controls(g, act)} />);
  for (const step of ['beginning_of_combat', 'declare_attackers']) {
    fireEvent.press(screen.getByLabelText('Next step'));
    expect([g.t.step, g.snap.stack.priority]).toEqual([step, 0]); // held at a step the table would pass
    v.rerender(<Bars g={g} c={controls(g, act)} />);
    expect(screen.getByTestId('pass-setting-name').props.children).toBe('Hold all');
  }
  // (`keep`: a table server from before 2026-12-26 would lower the hand at a plain pass.)
  expect(act).toHaveBeenLastCalledWith({ kind: 'pass', seat: 0, keep: true });
});

it('Hold when I could answer: picked in the same control, shown for as long as it is on, passes included; a level row lowers it', () => {
  const g = new LiveTable({ ...CARDS, Forest: ['Basic Land — Forest', '({T}: Add {G}.)'], Sprout: ['Instant', 'You gain 1 life.', undefined, 1, '{G}'] }, [['Sprout', 'Forest'], []]).put(0, 'Forest').act({ kind: 'start', flow: 'auto' });
  const act = jest.fn((a) => { g.act(a); return true; });
  const v = render(<Bars g={g} c={controls(g, act)} />);
  fireEvent.press(screen.getByTestId('pass-setting'));
  fireEvent.press(screen.getByLabelText('Hold in any step if I could answer'));
  expect(act).toHaveBeenLastCalledWith({ kind: 'hold', seat: 0, mode: 'could' });
  v.rerender(<Bars g={g} c={controls(g, act)} />);
  expect(passMode(g.snap, 0)).toBe('could');
  expect(screen.getByTestId('pass-setting-name').props.children).toBe('If I can answer');
  fireEvent.press(screen.getByLabelText('Next step'));
  expect([g.t.step, g.snap.stack.priority]).toEqual(['beginning_of_combat', 0]); // he could cast it there
  v.rerender(<Bars g={g} c={controls(g, act)} />);
  expect(screen.getByTestId('pass-setting-name').props.children).toBe('If I can answer');
  expect(screen.getByText(/Holding when you could answer/)).toBeTruthy();
  fireEvent.press(screen.getByTestId('pass-setting'));
  expect(screen.getByText(/no pause means you don/)).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Pass until something targets me'));
  expect(g.snap.holdCould).toBeUndefined();
});

it('under Hold all there is no "All": each pass resolves one, and the hold stops him before the next', () => {
  const g = new LiveTable(CARDS, [['Heal', 'Heal'], []]).act({ kind: 'start', flow: 'auto' });
  for (const iid of g.t.players[0].zones.hand.filter((i) => g.t.defs[g.t.cards[i].defId].name === 'Heal')) g.act({ kind: 'cast', seat: 0, iid, pay: { self: true } });
  const v = render(<Bars g={g} c={controls(g)} />);
  expect(screen.getByText('All 2')).toBeTruthy();
  g.act({ kind: 'hold', seat: 0, mode: 'all' });
  v.rerender(<Bars g={g} c={controls(g)} />);
  expect(screen.queryByText('All 2')).toBeNull();
  expect(screen.getByLabelText('End turn').props.accessibilityState.disabled).toBe(true);
});

it('solo: no pass setting (nothing auto-passes for you there)', () => {
  const g = new LiveTable(CARDS, [['Heal']]).act({ kind: 'start' });
  render(<Bars g={g} c={controls(g)} />);
  expect(screen.queryByTestId('pass-setting')).toBeNull();
});

it('without the table auto-pass the targeted level is not offered', () => {
  const g = new LiveTable(CARDS, [['Heal'], []]).act({ kind: 'start' });
  render(<Bars g={g} c={controls(g)} />);
  fireEvent.press(screen.getByTestId('pass-setting'));
  expect(screen.queryByLabelText('Pass until something targets me')).toBeNull();
  expect(screen.queryByLabelText('Hold in any step if I could answer')).toBeNull();
  expect(screen.getByLabelText('Hold every priority')).toBeTruthy();
});

it('a narrow phone (Gabo, playing the computer): the bar goes compact — the pass setting is an icon, the labels shrink to fit, nothing is cut', () => {
  const g = table();
  render(<TurnButtons state={g.t} rules={controls(g)} compact />);
  // The pass setting: its icon and its name, small (Gabo on the iPad: only an arrow, the setting unknown).
  expect(screen.getByTestId('pass-setting-name').props.children).toBe('Until targeted');
  expect(screen.getByTestId('pass-setting').props.accessibilityLabel).toMatch(/Pass until something targets me/);
  // The turn area may shrink inside the bar and the big label shrinks to fit (Spanish "Siguiente paso").
  const big = screen.getByText('Next step');
  expect(big.props.adjustsFontSizeToFit).toBe(true);
  const flat = (s: unknown) => Object.assign({}, ...([s].flat(4).filter(Boolean) as object[]));
  expect(flat(screen.getByTestId('pass-setting').props.style).width).toBeLessThanOrEqual(50);
  // UX-06: beside the setting and End turn it used to shrink to "N…"; it keeps its width and says where it goes.
  const btn = flat(screen.getByLabelText('Next step').props.style);
  expect(btn.minWidth).toBeGreaterThanOrEqual(84);
  expect(btn.flexShrink).toBe(0);
  expect(screen.getByText('to combat')).toBeTruthy();
  fireEvent.press(screen.getByTestId('pass-setting'));
  expect(screen.getByTestId('pass-pop')).toBeTruthy();
});

it('in a combat too the main button never gives way: at least 84 wide, no shrinking, and its size does not hang on its words', () => {
  const flat = (s: unknown) => Object.assign({}, ...([s].flat(4).filter(Boolean) as object[]));
  const pick = (n: number) => ({ ask: { kind: 'attack', targets: [{ key: 'p1', name: 'Ana' }] }, pairs: { size: n }, lifted: [], confirm: () => {}, there: { iid: 'x', at: 'p1', n: 1, of: 7, most: 7 } }) as never;
  const kept = (label: string) => expect(flat(screen.getByLabelText(label).props.style)).toMatchObject({ width: 84, minWidth: 84, maxWidth: 120, flexGrow: 1, flexShrink: 0 });
  let v = render(<PickButtons pick={pick(3)} lane compact />);
  kept('Attack with 3');
  expect(flat(screen.getByTestId('pick-buttons').props.style)).toMatchObject({ flexShrink: 0, flexGrow: 100 });
  v.unmount();
  v = render(<DamageAskButtons dmg={{ ok: true } as never} compact />);
  kept('Deal damage');
  expect(flat(screen.getByTestId('damage-buttons').props.style)).toMatchObject({ flexShrink: 0, flexGrow: 100 });
  // How many of a pile: the steps give way down to 44, the count and the main button do not.
  const g = table();
  v.unmount();
  render(<PileBar pick={pick(3)} state={{ ...g.t, cards: { ...g.t.cards, x: Object.values(g.t.cards)[0] } }} />);
  expect(flat(screen.getByTestId('pile-go').props.style)).toMatchObject({ width: 84, flexShrink: 0 });
  expect(flat(screen.getByTestId('pile-more').props.style)).toMatchObject({ minWidth: 44, flexShrink: 1 });
  expect(flat(screen.getByTestId('pile-count').props.style).minWidth).toBeGreaterThanOrEqual(62);
});

it('three groups: just once, every time, questions; the same options in the three cases, and a hint only where it is chosen', () => {
  const g = table();
  const once = ['# Just once', 'Hold next priority (once)', 'Hold before the turn ends: once', 'Hold before the turn ends: always'];
  const asks = ['# Questions', 'When nothing in my hand fits: Always ask me', "When nothing in my hand fits: Skip what I can't do"];
  const T = 'Pass until something targets me', C = 'Hold in any step if I could answer', R = 'Stop for their spells if I could respond (default against the computer)', H = 'Hold every priority', P = 'Pass everything, even aimed at me';
  const flat = (st: unknown) => Object.assign({}, ...([st].flat(4).filter(Boolean) as object[])) as Record<string, unknown>;
  type N = { type?: string; props?: Record<string, unknown>; children?: unknown[] | null };
  const rows = () => {
    const out: string[] = [];
    const walk = (n: unknown): void => {
      if (Array.isArray(n)) { n.forEach(walk); return; }
      const x = n as N;
      if (!x || typeof x !== 'object') return;
      if (x.props?.accessibilityRole === 'button') { out.push(String(x.props.accessibilityLabel)); return; }
      if (x.type === 'Text' && flat(x.props?.style).textTransform === 'uppercase') { out.push(`# ${(x.children ?? []).join('')}`); return; }
      (x.children ?? []).forEach(walk);
    };
    walk(screen.toJSON());
    return out.slice(out.indexOf('# Just once'), out.indexOf(asks[2]) + 1);
  };
  const cases: [Partial<RulesControls>, LiveTable, string[]][] = [
    [{}, g, [T, C, H, P]],
    [{ local: true } as Partial<RulesControls>, g, [T, C, R, H, P]],
    [{}, new LiveTable(CARDS, [['Heal'], []]).act({ kind: 'start' }), [H, P]],
  ];
  for (const [more, at, standing] of cases) {
    const v = render(<Bars g={at} c={{ ...controls(at), ...more } as RulesControls} />);
    fireEvent.press(screen.getByTestId('pass-setting'));
    expect(rows()).toEqual([...once, '# Every time', ...standing, ...asks]);
    // Every option is a whole touch target.
    for (const l of rows().filter((x) => !x.startsWith('#'))) expect(flat(screen.getByLabelText(l).props.style).minHeight).toBeGreaterThanOrEqual(44);
    // Every option says what it does to a screen reader, shown or not.
    for (const l of rows().filter((x) => !x.startsWith('#'))) expect(screen.getByLabelText(l).props.accessibilityHint.length).toBeGreaterThan(10);
    v.unmount();
  }
  // Shown: under what is on (its warning, for Pass everything), and what "before the turn ends" is; nothing under the rest.
  for (const [level, seen, unseen] of [['targeted', /The default at a table/, /You give up your responses/], ['casts', /You give up your responses/, /The default at a table/]] as const) {
    const at = table().act({ kind: 'pass_level', seat: 0, level });
    const v = render(<Bars g={at} c={controls(at)} />);
    fireEvent.press(screen.getByTestId('pass-setting'));
    expect(screen.getByText(seen)).toBeTruthy();
    for (const no of [unseen, /Stops at every priority/, /Stops at any priority/, /Stops only on your turn/, /Stops for you once/, /then it turns off/, /until you turn it off/, /that you hold nothing/]) expect(screen.queryByText(no)).toBeNull();
    for (const yes of [/whatever is picked below/, /nobody can tell what you hold/]) expect(screen.getByText(yes)).toBeTruthy();
    v.unmount();
  }
});

it('what is on is what it shows: the choice, a Hold next on top of it, and the end of the turn, each set and taken back by itself', () => {
  const g = table().act({ kind: 'pass_level', seat: 0, level: 'casts' });
  const act = jest.fn((a) => { g.act(a); return true; });
  const v = render(<Bars g={g} c={controls(g, act)} />);
  const again = () => v.rerender(<Bars g={g} c={controls(g, act)} />);
  const open = () => { if (!screen.queryByTestId('pass-pop')) fireEvent.press(screen.getByTestId('pass-setting')); };
  const tap = (l: string) => { open(); fireEvent.press(screen.getByLabelText(l)); again(); };
  const on = () => { open(); return screen.getAllByRole('button').filter((b) => b.props.accessibilityState?.selected).map((b) => b.props.accessibilityLabel).filter((l) => !/^When nothing in my hand fits/.test(l)); };
  const ALL = 'Pass everything, even aimed at me', NEXT = 'Hold next priority (once)', ONCE = 'Hold before the turn ends: once', ALWAYS = 'Hold before the turn ends: always';
  expect(on()).toEqual([ALL]);
  expect(screen.getByText(/You give up your responses/)).toBeTruthy();
  tap(NEXT);
  expect(screen.getByTestId('pass-setting-name').props.children).toBe('Hold 1');
  tap(ONCE);
  expect(screen.getByTestId('pass-pop')).toBeTruthy(); // stays open: the check is what it answers with
  expect(on()).toEqual([NEXT, ONCE, ALL]);
  for (const now of [/Stops for you once/, /then it turns off/]) expect(screen.getByText(now)).toBeTruthy();
  expect(screen.getByTestId('pass-setting').props.accessibilityLabel).toMatch(/Hold next priority.*Pass everything.*turn ends: once/);
  expect(screen.getByText(/Holding before the turn ends, once/)).toBeTruthy();
  tap(ALWAYS);
  expect(g.snap.holdEnd).toEqual({ 0: 'always' });
  // Another choice from the list: the Hold next and the end of the turn stay.
  tap('Hold every priority');
  expect(on()).toEqual([NEXT, ALWAYS, 'Hold every priority']);
  tap('Pass until something targets me');
  expect(on()).toEqual([NEXT, ALWAYS, 'Pass until something targets me']);
  tap(NEXT);
  tap(ALWAYS);
  expect(on()).toEqual(['Pass until something targets me']);
  expect([g.snap.holds, g.snap.holdEnd]).toEqual([undefined, undefined]);
});

it("another player's hold before the turn ends is a raised hand like any other", () => {
  const g = table().act({ kind: 'hold_end', seat: 1, when: 'always' });
  render(<Bars g={g} c={controls(g)} />);
  expect(screen.getByText(/Hand raised: /)).toBeTruthy();
  expect(screen.queryByText(/before each turn ends/)).toBeNull();
});

it('"When nothing in my hand fits": always ask is marked at first; the other choice is sent, and marked once it is on', () => {
  const g = table(), act = jest.fn();
  const v = render(<Bars g={g} c={controls(g, act)} />);
  fireEvent.press(screen.getByTestId('pass-setting'));
  const row = (name: string) => screen.getByLabelText(`When nothing in my hand fits: ${name}`);
  expect(row('Always ask me').props.accessibilityState?.selected).toBe(true);
  fireEvent.press(row('Always ask me'));
  expect(act).not.toHaveBeenCalled();
  fireEvent.press(row("Skip what I can't do"));
  expect(act).toHaveBeenCalledWith({ kind: 'ask_setting', seat: 0, skip: true });
  g.act({ kind: 'ask_setting', seat: 0, skip: true });
  v.rerender(<Bars g={g} c={controls(g, act)} />);
  expect(row("Skip what I can't do").props.accessibilityState?.selected).toBe(true);
});
