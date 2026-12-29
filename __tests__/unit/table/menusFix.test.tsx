/**
 * "Fix this card…" is the one place to repair a permanent (the menus contract, step 9), and the map of the menus: every
 * control of the stock list, walked to on the phone, with its taps before and now (no repair more than one further).
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null, Ionicons: () => null }));
jest.mock('@/components/table/DragLayer', () => ({
  DragProvider: ({ children }: { children: unknown }) => children,
  DraggableCard: ({ children, iid, onTap }: { children: unknown; iid: string; onTap: (iid: string) => void }) => require('react').createElement(require('react-native').Pressable, { testID: `card-${iid}`, onPress: () => onTap(iid) }, children),
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
}));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('react-native-gesture-handler', () => {
  const chain = (): unknown => new Proxy({}, { get: () => () => chain() });
  return { Gesture: { Pan: () => chain() }, GestureDetector: ({ children }: { children: unknown }) => children };
});
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => require('react').useMemo(() => ({ scale: { value: 1 }, tx: { value: 0 }, ty: { value: 0 }, fit: () => {}, keepAbove: () => {}, look: () => {} }), []),
  TableViewport: ({ children }: { children: unknown }) => require('react').createElement(require('react-native').View, null, children),
}));
jest.mock('@/components/table/HandFan', () => ({
  HandFan: ({ state, seat, onSelect }: { state: { players: { zones: { hand: string[] } }[] }; seat: number; onSelect: (iid: string) => void }) => {
    const { Pressable, View } = require('react-native');
    const React = require('react');
    return React.createElement(View, { testID: 'hand-fan' }, state.players[seat].zones.hand.map((iid) => React.createElement(Pressable, { key: iid, testID: `fan-${iid}`, onPress: () => onSelect(iid) })));
  },
  LIFT_SCALE: 1, fanCardWidth: () => 100, liftScale: () => 1,
}));
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react-native';

import { CardMenu } from '@/components/table/TableSheets';
import type { CardDef, TableEvent } from '@/game';
import type { RulesAction } from '@/rules/engine/live';
import { menuPhone, sheetRows } from '../../helpers/menuPhone';
import { JudgeTable, type Spec } from '../rules/judgeSimTable';

jest.setTimeout(180_000);
const CARDS: Record<string, Spec> = {
  'Quiet Bear': ['Creature — Bear', '{1}{G}', ['2', '2'], ''],
  'Two Sides': ['Creature — Wolf', '{1}{G}', ['3', '3'], ''],
  'Old Robe': ['Enchantment — Aura', '{G}', null, 'Enchant creature\nEnchanted creature gets +1/+1.'],
  'Plain Sword': ['Artifact — Equipment', '{1}', null, 'Equipped creature gets +1/+1.\nEquip {1}'],
  'Busy Forge': ['Artifact', '{2}', null, '{1}: You gain 1 life.\n{2}: You gain 2 life.\n{3}: You gain 3 life.\n{4}: You gain 4 life.\n{5}: You gain 5 life.'],
  'Small Study': ['Sorcery', '{G}', null, 'Scry 2.'],
  Ogre: ['Creature — Ogre', '{3}{G}', ['5', '4'], ''],
};
const TOKEN = { id: 'token:Imp', name: 'Imp', typeLine: 'Token Creature — Imp', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: ['R'], power: '1', toughness: '1', manaCost: null } as unknown as CardDef;
const press = (x: string | RegExp) => fireEvent.press(screen.queryAllByText(x)[0] ?? screen.getAllByLabelText(x)[0]);
const close = () => fireEvent.press(screen.getAllByLabelText('Close')[0]);

async function start(engine = true) {
  const t = new JudgeTable(CARDS, [
    { battlefield: ['Forest', 'Quiet Bear', 'Two Sides', 'Old Robe', 'Plain Sword', 'Busy Forge'], hand: ['Quiet Bear', 'Small Study'], graveyard: ['Quiet Bear'] },
    { battlefield: ['Ogre'], hand: ['Forest'] }, { battlefield: ['Forest'], hand: ['Forest'] },
  ] as never);
  const two = Object.values(t.t.defs).find((d) => d.name === 'Two Sides')!;
  (two as { faces: unknown }).faces = ['Two Sides', 'Other Side'].map((name) => ({ name, typeLine: 'Creature — Wolf', oracleText: '', imageNormal: null, imageSmall: null, power: '3', toughness: '3' }));
  t.manual(0, [{ type: 'counter', seat: 0, iid: t.field(0, 'Quiet Bear'), kind: '+1/+1', delta: 2 }, { type: 'attach', seat: 0, iid: t.field(0, 'Old Robe'), to: t.field(0, 'Quiet Bear') }, { type: 'token_create', seat: 0, def: TOKEN, count: 3 }] as TableEvent[]);
  const p = menuPhone(t, { engine, game: { rulesHost: true }, board: { onEnd: () => {}, visit: { id: 'm', here: true } as never } });
  await p.settle();
  const at = (name: string, seat = 0) => t.field(seat, name);
  const imp = t.t.players[0].zones.battlefield.find((x) => t.t.cards[x].isToken)!;
  /** The buttons of the panel open on a card. */
  const panel = (iid: string) => {
    if (engine) fireEvent.press(screen.getByTestId(`card-${iid}`)); else fireEvent(screen.getByTestId(`card-${iid}`), 'press');
    return within(screen.getByTestId('focus-actions')).getAllByRole('button').map((b) => String(b.props.accessibilityLabel ?? within(b).queryAllByText(/./).map((x) => x.props.children).join('')));
  };
  const fix = (iid: string) => { if (!screen.queryByTestId('focus-actions')) panel(iid); fireEvent.press(screen.getByTestId('focus-by-hand')); };
  return { ...p, at, imp, panel, fix, card: (iid: string) => p.state().cards[iid], last: () => p.events[p.events.length - 1] };
}
afterEach(cleanup);

describe("a permanent's panel and menu, engine on", () => {
  test('nothing in its menu: no More; Tap, Counters, Fix this card…', async () => {
    const p = await start();
    expect(p.panel(p.at('Quiet Bear'))).toEqual(['Tap', 'Counters', 'Fix this card…']);
  });
  test("another player's: Fix this card… only", async () => {
    const p = await start();
    expect(p.panel(p.at('Ogre', 1))).toEqual(['Fix this card…']);
  });
  test('more abilities than the panel has buttons for: More, with every one of them and no repair', async () => {
    const p = await start();
    expect(p.panel(p.at('Busy Forge'))).toContain('More');
    press('More');
    const rows = sheetRows();
    expect(rows.filter((r) => /gain \d life/.test(r) || r === 'Activate')).toHaveLength(5);
    expect(rows.filter((r) => /trigger|Tap|Counters|face down|copy|Phase|Attach|Fix|Hand|Exile/.test(r))).toEqual([]);
  });
  test("a pile of tokens: More has the pile's own rows and its picture, and no repair", async () => {
    const p = await start();
    expect(p.panel(p.imp)).toEqual(expect.arrayContaining(['Tap', 'Counters', 'More', 'Fix this card…']));
    press('More');
    expect(sheetRows()).toEqual([expect.stringMatching(/^Tap all/), 'Sacrifice some…']);
  });
});

describe('Fix this card…', () => {
  test('yours: the groups in order; a state change does what its menu row did and the sheet stays; a move closes it', async () => {
    const p = await start(), bear = p.at('Quiet Bear');
    p.fix(bear);
    const rows = sheetRows();
    expect(rows.filter((r) => r.startsWith('#'))).toEqual(['# Move to', '# Its state', '# Counters', '# Whose it is', '# What it is']);
    expect(rows.slice(0, 11)).toEqual(['# Move to', 'Hand', 'Graveyard', 'Exile', 'Library top', 'Library bottom', '# Its state', 'Tap', 'Turn face down', 'Phase out', 'Attach to a card…']);
    expect(rows[rows.indexOf('# What it is') + 1]).toBe('Create a token copy');
    expect(rows[rows.length - 1]).toBe('Add a missed trigger or ability…');
    const steps: [string, TableEvent][] = [
      ['Tap', { type: 'tap', seat: 0, iids: [bear], tapped: true }],
      ['Turn face down', { type: 'flip', seat: 0, iid: bear, faceDown: true }],
      ['Turn face up without paying', { type: 'flip', seat: 0, iid: bear, faceDown: false }],
      ['Phase out', { type: 'phase', seat: 0, iids: [bear], out: true }],
      ['Phase in', { type: 'phase', seat: 0, iids: [bear], out: false }],
    ];
    for (const [label, event] of steps) {
      press(label);
      expect([label, p.last()]).toEqual([label, event]);
      expect(sheetRows()[0]).toBe('# Move to');
    }
    press('Graveyard');
    expect(p.last()).toEqual({ type: 'move', seat: 0, iids: [bear], to: 'graveyard', where: undefined });
    expect(p.state().players[0].zones.graveyard).toContain(bear);
    expect(sheetRows()).toEqual([]);
  });
  test('transform, unattach, a token copy, attach: the same events as before', async () => {
    const p = await start(), wolf = p.at('Two Sides'), sword = p.at('Plain Sword'), bear = p.at('Quiet Bear');
    p.fix(wolf);
    press('Transform');
    expect(p.last()).toEqual({ type: 'transform', seat: 0, iid: wolf });
    press('Create a token copy');
    expect(p.last()).toEqual({ type: 'copy', seat: 0, iid: wolf });
    close();
    p.panel(sword); p.fix(sword);
    press('Attach to a card…');
    expect(sheetRows()).toEqual([]);
    fireEvent.press(screen.getByTestId(`card-${bear}`));
    expect(p.card(sword).attachedTo).toBe(bear);
    p.panel(sword); p.fix(sword);
    press('Unattach');
    expect(p.last()).toEqual({ type: 'attach', seat: 0, iid: sword, to: null });
  });
  test("another player's: their Move list and what may be done to it; taken for good, it stays open and still moves and taps", async () => {
    const p = await start(), ogre = p.at('Ogre', 1);
    p.fix(ogre);
    expect(sheetRows().slice(0, 11)).toEqual(['# Move to', 'Destroy', 'Graveyard', 'Exile', "Owner's hand", 'Library top', 'Library bottom', '# Its state', 'Tap', 'Phase out', '# Counters']);
    press('Mine for good');
    expect(p.card(ogre).controller).toBe(0);
    expect(sheetRows().slice(0, 9)).toEqual(['# Move to', 'Destroy', 'Graveyard', 'Exile', "Owner's hand", 'Library top', 'Library bottom', '# Its state', 'Tap']);
    press('Tap');
    expect(p.card(ogre).tapped).toBe(true);
    fireEvent.press(screen.getByTestId('hand-exile'));
    expect(p.state().players[1].zones.exile).toContain(ogre);
    expect(sheetRows()).toEqual([]);
  });
  test("their face-down card: nothing that would show it (no face up, copy or control)", async () => {
    const p = await start(), ogre = p.at('Ogre', 1);
    p.hear(1, { kind: 'manual', seat: 1, events: [{ type: 'flip', seat: 1, iid: ogre, faceDown: true }] } as RulesAction);
    p.fix(ogre);
    const rows = sheetRows();
    for (const no of ['Turn face up without paying', 'Create a token copy', 'Mine for good', 'Turn this into a copy of…']) expect(rows).not.toContain(no);
    expect(rows).toEqual(expect.arrayContaining(['Destroy', 'Tap']));
    expect(screen.queryByText(/Ogre/)).toBeNull();
  });
});

test('engine off: a permanent\'s menu is what it was, every row', async () => {
  const p = await start(false), state = p.state(), nop = () => {};
  p.unmount();
  await act(async () => {});
  render(<CardMenu state={state} iid={p.at('Two Sides')} commanderDefIds={new Set()} dispatch={() => true} onClose={nop} onCounters={nop} onAttachPick={nop} />);
  expect(sheetRows()).toEqual(['Tap', 'Counters', 'Turn face down', 'Transform', 'Create a token copy', 'Attach to a card…', '# Move to', 'Hand', 'Graveyard', 'Exile', 'Library top', 'Library bottom']);
});

/** Where a control was and is: its taps from the idle table then (the stock list of 28 December), and the way to it now. */
type Way = { path: (p: Awaited<ReturnType<typeof start>>) => (() => void)[]; has: [control: string | RegExp, before: number][] };
const bearPanel = (p: Awaited<ReturnType<typeof start>>) => () => { p.panel(p.at('Quiet Bear')); };
const fixIt = () => fireEvent.press(screen.getByTestId('focus-by-hand'));
const menu = () => press(/^More: |^More$|^Game menu/);
const zones = () => fireEvent.press(screen.getByTestId('zones-button'));
const ana = () => fireEvent.press(screen.getByLabelText(/^Ana, 40 life/));
const library = () => press(/^Library, \d+ cards/);
const REPAIRS: Record<string, Way> = {
  'fix a permanent of yours': { path: (p) => [bearPanel(p), fixIt], has: [['Hand', 3], ['Graveyard', 3], ['Exile', 3], ['Library top', 3], ['Library bottom', 3], ['Tap', 2], ['Turn face down', 3], ['Phase out', 3], ['Attach to a card…', 3], ['+1/+1 +1', 3], ['stun +1', 3], ['To Ana', 3], ['Create a token copy', 3], ['Colour', 3], ['Card name', 3], ['Goaded by me', 3], ['Monstrous', 3], ['Turn this into a copy of…', 3], ['Add a missed trigger or ability…', 3]] },
  'fix a two-faced one': { path: (p) => [() => { p.panel(p.at('Two Sides')); }, fixIt], has: [['Transform', 3]] },
  'fix one that is attached': { path: (p) => [() => { p.panel(p.at('Old Robe')); }, fixIt], has: [['Unattach', 3]] },
  "fix another player's": { path: (p) => [() => { p.panel(p.at('Ogre', 1)); }, fixIt], has: [['Destroy', 3], ["Owner's hand", 3], ['Tap', 3], ['Mine for good', 3], ['Mine until end of turn', 3]] },
  "the card's panel": { path: (p) => [bearPanel(p)], has: [['Tap', 2], ['Counters', 2], ['Fix this card…', 2]] },
  "a pile's menu": { path: (p) => [() => { p.panel(p.imp); }, () => press('More')], has: [[/^Tap all/, 3], ['Sacrifice some…', 3]] },
  'the library': { path: () => [zones, library], has: [['Draw 1', 3], ['Draw…', 3], ['Search', 3], ['Look at the top…', 3], ['Shuffle', 3], ['Mill…', 3], ['Exile the top card…', 3], ['Play with the top card revealed', 3]] },
  'the game menu': { path: () => [menu], has: [['Game log', 2], ['The stack', 2], ['Roll a die or flip a coin…', 2], [/^Show the board as a list/, 2], ['Report a rules mistake', 2], ['Concede…', 2], ['End the game…', 2], ['Leave the table', 2]] },
  'fix the game by hand': { path: () => [menu, () => press(/^Fix the game by hand/)], has: [['Create a token…', 2], ['Change many creatures at once…', 2], ['Untap all', 2], ['Discard at random', 2], ['Switch the rules engine off', 2]] },
  'animations and recap': { path: () => [menu, () => press('Animations and recap ›')], has: [[/^Board show: /, 2], [/^Recap when I come back: /, 2]] },
  'your own sheet': { path: () => [() => press(/^Life \d+/)], has: [['Counters and effects…', 2], ['Reveal my hand', 3], ['Fix this player…', 2]] },
  'fix yourself': { path: () => [() => press(/^Life \d+/), () => press('Fix this player…')], has: [['Make the monarch', 3], ['Extra turn after this one', 3], ['Ana', 3]] },
  'the counters sheet': { path: (p) => [bearPanel(p), () => press('Counters')], has: [['Add a +1/+1 counter', 3], ['Add a charge counter', 3]] },
  "another player's sheet": { path: () => [ana, ana], has: [['Fix this player…', 3], ["Exile the top card of Ana's library", 3]] },
  'fix another player': { path: () => [ana, ana, () => press('Fix this player…')], has: [['Make the monarch', 4], ['Extra turn after this one', 4]] },
  'the stack': { path: (p) => [() => p.hear(0, { kind: 'put_ability', seat: 0, text: 'a missed trigger' }), menu, () => press('The stack')], has: [['Remove', 4], ['Put something on the stack…', 4]] },
  'your graveyard': { path: () => [zones, () => press(/^Graveyard, \d+ card/), () => fireEvent.press(screen.getAllByLabelText(/Quiet Bear/).slice(-1)[0])], has: [['Read it', 4], ['Fix this card…', 4], ['Add a missed trigger or ability…', 4], ['Battlefield', 4], ['Library top', 4]] },
  'a hand card': { path: (p) => [() => press('Zoom into your hand'), () => fireEvent.press(screen.getByTestId(`fan-${p.t.hand(0, 'Quiet Bear')}`)), () => press('More for this card')], has: [['Discard', 3], [/^Put onto the battlefield/, 4], [/^Put face down/, 4], [/^Exile face down/, 4], ['Graveyard', 4], ['Fix this card…', 4]] },
};
describe('the map: every repair and tool, walked to', () => {
  for (const [where, way] of Object.entries(REPAIRS)) {
    test(where, async () => {
      const p = await start();
      const steps = way.path(p);
      steps.forEach((s) => s());
      for (const [control, before] of way.has) {
        const there = screen.queryAllByText(control).length + screen.queryAllByLabelText(control).length;
        expect([control, there > 0]).toEqual([control, true]);
        // Pressing it is one tap more; no repair further than one from where it was.
        expect([control, steps.length + 1 <= before + 1]).toEqual([control, true]);
      }
    });
  }
});
