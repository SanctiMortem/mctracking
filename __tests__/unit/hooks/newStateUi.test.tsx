jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/components/table/DragLayer', () => {
  const { Pressable } = require('react-native');
  return {
    DragProvider: ({ children }: { children: unknown }) => children,
    DraggableCard: ({ children, iid, onTap }: { children: unknown; iid: string; onTap: (i: string) => void }) =>
      require('react').createElement(Pressable, { testID: `card-${iid}`, onPress: () => onTap(iid) }, children),
    useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
  };
});
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 } }),
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, null, children, overlay),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

/**
 * What the engine gained and the phone must show (the phone's path: useGoldfish + useRulesEngine +
 * the board): phased-out permanents faded where they were, the choices a permanent remembers as
 * chips, player counters / emblems / the monarch as badges (an emblem is never in the command
 * pile and can't be cast or moved), a 300-option "choose a creature type" question with a search
 * box and your deck's types first, a look-only question, and the same badges for another seat.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { TableBoard } from '@/components/table/GoldfishTable';
import { OpponentStrip } from '@/components/table/OpponentStrip';
import { permanentStatus, playerBadges } from '@/components/table/playerStatus';
import { orderedOptions, QuestionBody } from '@/components/table/RulesPanel';
import type { CardDef, TableState } from '@/game';
import { swapSeats } from '@/game/view';
import { snapshotOf, swapSnapshotSeats } from '@/rules/engine/live';
import type { RulesOverlay } from '@/rules/state/overlay';
import { JudgeTable } from '../rules/judgeSimTable';
import { def, game } from './countedManaTable';

const AURA = def('Elder Cloak', 'Enchantment — Aura', 'Enchant creature', null, '{G}');
const emblem: CardDef = { id: 'token:Sage emblem', name: 'Sage emblem', typeLine: 'Emblem', oracleText: 'Creatures you control get +1/+1.', imageNormal: null, imageSmall: null, faces: null, colors: [] };
type T = Awaited<ReturnType<typeof game>>;
const board = (t: T) => render(<TableBoard game={t.g()} deck={t.deck} onExit={() => {}} searchTokens={async () => []} rules={t.r()} />);
const manual = (t: T, ...events: Parameters<ReturnType<T['g']>['dispatch']>[0][]) => act(() => { t.g().dispatch(events.flat() as never); });

it('a phased-out creature and its Aura stay on the board, faded, and phase back in from the card menu', async () => {
  const t = await game([AURA]);
  const [bear] = t.onto('Grizzly Bears');
  const [cloak] = t.onto('Elder Cloak');
  // The Aura was put onto the battlefield: the engine asks what it's attached to (303.4f).
  act(() => { t.r().act({ kind: 'answer', seat: 0, answer: [bear] }); });
  expect(t.g().state.cards[cloak].attachedTo).toBe(bear);
  manual(t, { type: 'phase', seat: 0, iids: [bear], out: true });
  expect(t.g().state.players[0].zones.phased).toEqual(expect.arrayContaining([bear, cloak]));
  expect(t.r().error).toBeNull();
  const v = board(t);
  expect(screen.getByLabelText('Phased out')).toBeTruthy();
  expect(screen.getByTestId(`card-${bear}`)).toBeTruthy();
  expect(screen.getByTestId(`card-${cloak}`)).toBeTruthy(); // its Aura is still drawn under it
  // The menu offers nothing from the engine for it (it doesn't exist for now); "Phase in" brings it back.
  expect(t.r().cardActions(bear).map((a) => a.label)).toEqual([]);
  expect(permanentStatus(t.g().state, bear).map((s) => s.name)).toContain('Phased out');
  v.unmount();
  manual(t, { type: 'phase', seat: 0, iids: [bear], out: false });
  expect(t.g().state.players[0].zones.battlefield).toEqual(expect.arrayContaining([bear, cloak]));
  expect(t.g().state.cards[cloak].attachedTo).toBe(bear);
  board(t);
  expect(screen.queryByLabelText('Phased out')).toBeNull();
});

it('player counters, the monarch and an emblem show as badges; the emblem is not a commander and has no actions', async () => {
  const t = await game();
  manual(t, { type: 'player_counter', seat: 0, kind: 'energy', delta: 3 }, { type: 'designation', seat: 0, which: 'monarch' }, { type: 'token_create', seat: 0, def: emblem, count: 1, emblem: true });
  const s = t.g().state;
  const em = s.players[0].zones.command.find((i) => s.defs[s.cards[i].defId].typeLine === 'Emblem')!;
  expect(playerBadges(s, 0).map((b) => b.chip)).toEqual(['⚡ 3', '👑', '✦']);
  // Never castable, never movable: no engine actions.
  expect(t.r().cardActions(em)).toEqual([]);
  board(t);
  const bar = screen.getByTestId('badges-0');
  expect(bar.props.accessibilityLabel).toMatch(/3 energy counters/);
  expect(bar.props.accessibilityLabel).toMatch(/The monarch/);
  expect(bar.props.accessibilityLabel).toMatch(/Sage emblem: Creatures you control get \+1\/\+1\./);
  // The command pile holds commanders only: the emblem isn't a card in it.
  expect(screen.queryByTestId(`card-${em}`)).toBeNull();
  // The badges open the words, with − / + for your own counters.
  fireEvent.press(bar);
  fireEvent.press(screen.getByLabelText('energy plus 1'));
  expect(t.g().state.players[0].counters).toEqual({ energy: 4 });
  fireEvent.press(screen.getByLabelText('energy minus 1'));
  fireEvent.press(screen.getByLabelText('energy minus 1'));
  expect(t.g().state.players[0].counters).toEqual({ energy: 2 });
});

it('what a permanent remembers shows as chips on it: the chosen type, a Class level, goaded, a regeneration shield, a one-shot rule', async () => {
  const t = await game();
  const [bear] = t.onto('Grizzly Bears');
  manual(t, { type: 'choose', seat: 0, iid: bear, key: 'creature_type', value: 'Elf' }, { type: 'choose', seat: 0, iid: bear, key: 'level', value: '2' }, { type: 'goad', seat: 0, iids: [bear] });
  const names = permanentStatus(t.g().state, bear).map((x) => x.name);
  expect(names).toEqual(['Elf', 'Level 2', 'Goaded']);
  board(t);
  expect(screen.getByLabelText(/is also: .*Elf, Level 2, Goaded/)).toBeTruthy();
  // Effects the engine keeps beside the table: a regeneration shield and "can't block this turn".
  const withEffects: TableState = { ...t.g().state, rules: { ...(t.g().state.rules as object), overlay: { ...t.r().snap.overlay, effects: [
    { iid: bear, kind: 'regen', until: 'end_of_turn', seq: 1 },
    { iid: bear, kind: 'rule', rule: { kind: 'cant', what: { quantifier: 'this' }, action: 'block' }, until: 'end_of_turn', seq: 2 },
  ] } as unknown as RulesOverlay } as never };
  expect(permanentStatus(withEffects, bear).map((x) => [x.name, x.until])).toEqual(expect.arrayContaining([['Regenerates', 'until end of turn'], ["Can't block", 'until end of turn']]));
});

it('a player effect, a skipped step, the city’s blessing, extra turns and combats are badges with their words', async () => {
  const t = await game();
  const s: TableState = { ...t.g().state, rules: { ...(t.g().state.rules as object), overlay: { ...t.r().snap.overlay,
    playerEffects: [{ seat: 0, until: 'end_of_turn', seq: 3, source: 'Stoic Vow', rule: { kind: 'cant', who: 'you', action: 'life_change' } }],
    skips: [{ seat: 0, what: 'combat' }], cityBlessing: { 0: true }, extraTurns: [0], extraCombats: 1,
  } as unknown as RulesOverlay } as never };
  const lines = playerBadges(s, 0).map((b) => b.line);
  expect(lines).toEqual(expect.arrayContaining([
    "Life total can't change · from Stoic Vow · until end of turn",
    'Skips their next combat phase',
    "Has the city's blessing (ascend), for the rest of the game",
    '1 extra turn to come (500.7)',
    '1 more combat phase this turn (500.8)',
  ]));
});

it('"choose a creature type": 300 options get a search box, your deck’s types first, and the answer is the option’s own index', async () => {
  const t = await game();
  const options = ['Advisor', 'Bear', 'Cat', 'Druid', 'Elf', 'Elk', 'Goblin', ...Array.from({ length: 290 }, (_, i) => `Type${i}`), 'Zombie'];
  // Not searched: the types on your own cards (Elf, Druid, Bear from the deck) come first.
  expect(orderedOptions(options, t.g().state, '').slice(0, 3).map((o) => o.option)).toEqual(['Bear', 'Druid', 'Elf']);
  const answer = jest.fn();
  render(<QuestionBody q={{ kind: 'choose_option', seat: 0, options, text: 'Choose a creature type' }} state={t.g().state} answer={answer} />);
  expect(screen.getAllByText('in your deck')).toHaveLength(3);
  expect(screen.queryByText('Zombie')).toBeNull(); // far down the list: not drawn until searched
  fireEvent.changeText(screen.getByTestId('option-search'), 'zom');
  fireEvent.press(screen.getByText('Zombie'));
  expect(answer).toHaveBeenCalledWith(options.indexOf('Zombie'));
  fireEvent.changeText(screen.getByTestId('option-search'), 'el');
  // "Elf" (yours) before "Elk".
  const shown = orderedOptions(options, t.g().state, 'el').map((o) => o.option);
  expect(shown.slice(0, 2)).toEqual(['Elf', 'Elk']);
  // A short list stays plain: no search box.
  screen.unmount();
  render(<QuestionBody q={{ kind: 'choose_option', seat: 0, options: ['White', 'Blue'], text: 'Choose a colour' }} state={t.g().state} answer={answer} />);
  expect(screen.queryByTestId('option-search')).toBeNull();
  fireEvent.press(screen.getByText('Blue'));
  expect(answer).toHaveBeenLastCalledWith(1);
});

it('a look-only question (a hand, a top card) lists the cards and has one way out: Done', async () => {
  const t = await game();
  const cards = t.g().state.players[0].zones.hand.slice(0, 2);
  const answer = jest.fn();
  render(<QuestionBody q={{ kind: 'dig', seat: 0, cards, fit: [], min: 0, max: 0, to: 'none', rest: 'stay', reveal: false, text: "Look at Ana's hand" }} state={t.g().state} answer={answer} />);
  expect(screen.getByText('Only you see these. Nothing moves.')).toBeTruthy();
  fireEvent.press(screen.getByText('Done'));
  expect(answer).toHaveBeenCalledWith({ top: [], away: cards });
});

it('another seat sees it too: phased count, counters, monarch and the emblem on the opponent strip, and the chosen type on the card', () => {
  const g = new JudgeTable({ Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''] }, [{ battlefield: ['Bear', 'Bear'] }, {}]);
  const [a, b] = g.find(0, 'Bear');
  g.manual(0, [
    { type: 'phase', seat: 0, iids: [a], out: true }, { type: 'choose', seat: 0, iid: b, key: 'creature_type', value: 'Elf' },
    { type: 'player_counter', seat: 0, kind: 'experience', delta: 2 }, { type: 'designation', seat: 0, which: 'monarch' },
    { type: 'token_create', seat: 0, def: emblem, count: 1, emblem: true },
  ]);
  // Ana's phone: her seat is 0 on her board, Gabo is seat 1.
  const raw = g.view(1);
  const view = { ...swapSeats(raw, 1, 0), rules: swapSnapshotSeats(snapshotOf(raw)!, 1, 0) as unknown as TableState['rules'] };
  expect(permanentStatus(view, b).map((x) => x.name)).toEqual(['Elf']);
  expect(permanentStatus(view, a).map((x) => x.name)).toEqual(['Phased out']);
  render(<OpponentStrip state={view} mySeat={1} connected={[0, 1]} />);
  expect(screen.getByText('phased')).toBeTruthy();
  const badges = screen.getByTestId('badges-1');
  expect(badges.props.accessibilityLabel).toMatch(/2 experience counters; The monarch.*; Sage emblem/);
  fireEvent.press(badges);
  expect(screen.getByText('2 experience counters')).toBeTruthy();
  expect(screen.queryByLabelText('experience plus 1')).toBeNull(); // someone else's counters: read only
});

it('a hundred tokens phased out together are one faded card with a count, not a hundred', async () => {
  const t = await game();
  const elf: CardDef = { id: 'token:Elf', name: 'Elf', typeLine: 'Token Creature — Elf', oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: ['G'], power: '1', toughness: '1' };
  manual(t, { type: 'token_create', seat: 0, def: elf, count: 50 }, { type: 'token_create', seat: 0, def: elf, count: 50 });
  const tokens = t.g().state.players[0].zones.battlefield.filter((i) => t.g().state.cards[i].isToken);
  expect(tokens).toHaveLength(100);
  manual(t, { type: 'phase', seat: 0, iids: tokens, out: true });
  expect(t.g().state.players[0].zones.phased).toHaveLength(100);
  board(t);
  expect(screen.getAllByLabelText('Phased out')).toHaveLength(1);
  expect(screen.getByLabelText('100 of them')).toBeTruthy();
});
