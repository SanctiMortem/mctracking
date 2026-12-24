/**
 * One Pass control at a table game (AUTO_PASS_DESIGN §9): the big button passes; the chevron segment
 * beside it shows the pass setting (Auto, Target, Hold 1, Hold all) and a tap pops the four settings
 * up above it, the current one marked, the way the zones button pops the piles.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
import { fireEvent, render, screen } from '@testing-library/react-native';

import { RulesBar, TurnButtons, passMode } from '@/components/table/RulesPanel';
import type { RulesControls } from '@/hooks/useRulesEngine';
import type { CardSpec } from '../rules/liveTable';
import { LiveTable } from '../rules/liveTable';

const CARDS: Record<string, CardSpec> = { Forest: ['Basic Land — Forest', ''], Heal: ['Instant', 'You gain 5 life.'] };
const controls = (g: LiveTable, act = jest.fn()) => ({ snap: g.snap, act, catalog: { behaviourOf: g.behaviourOf }, showPrompt: jest.fn() } as unknown as RulesControls);
const table = () => new LiveTable(CARDS, [['Heal'], []]).act({ kind: 'start', flow: 'auto' });
const Bars = ({ g, c }: { g: LiveTable; c: RulesControls }) => <><RulesBar state={g.t} rules={c} onStack={() => {}} /><TurnButtons state={g.t} rules={c} /></>;

it('the segment names the setting (Until targeted, the default); a tap pops the four settings with it marked; picking one sends it and closes', () => {
  const g = table();
  const act = jest.fn();
  render(<Bars g={g} c={controls(g, act)} />);
  expect(screen.getByText('Until targeted')).toBeTruthy();
  expect(screen.queryByTestId('pass-pop')).toBeNull();
  fireEvent.press(screen.getByTestId('pass-setting'));
  expect(screen.getByTestId('pass-pop')).toBeTruthy();
  const rows = ['Pass until something targets me (default)', 'Pass all casts and triggers, even aimed at me', 'Hold next priority (once, then back to your setting)', 'Hold every priority'];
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
  fireEvent.press(screen.getByLabelText('Pass all casts and triggers, even aimed at me'));
  expect(act.mock.calls).toEqual([[{ kind: 'hold', seat: 0, on: false }], [{ kind: 'pass_level', seat: 0, level: 'casts' }]]);
  v.unmount();
  const n = table().act({ kind: 'hold', seat: 0, mode: 'next' });
  const v2 = render(<Bars g={n} c={controls(n)} />);
  expect(screen.getByText('Hold 1')).toBeTruthy();
  v2.unmount();
  const t = table().act({ kind: 'pass_level', seat: 0, level: 'casts' });
  render(<Bars g={t} c={controls(t)} />);
  expect(screen.getByText('Pass all')).toBeTruthy();
});

it('the big button is the one tap: it passes with no flag, and the engine then ends Hold: All', () => {
  const g = table().act({ kind: 'hold', seat: 0, mode: 'all' });
  const act = jest.fn();
  render(<Bars g={g} c={controls(g, act)} />);
  fireEvent.press(screen.getByLabelText('Next step'));
  expect(act).toHaveBeenCalledWith({ kind: 'pass', seat: 0 });
  g.act({ kind: 'pass', seat: 0 });
  expect(g.snap.holdAll ?? []).not.toContain(0);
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
