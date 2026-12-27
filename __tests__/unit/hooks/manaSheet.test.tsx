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
 * The Mana sheet on the board (the phone's path: useGoldfish + useRulesEngine, records by name, the
 * real TableBoard): "Mana" on the rules bar or the floating pool opens it; it lists every mana source
 * you control with what it makes now ("Elvish Archdruid · {G}×5"); tapping a row floats the mana
 * (no stack); a Treasure asks the colour, then to confirm the sacrifice; then a spell is cast from
 * the pool without a pay sheet.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { TableBoard } from '@/components/table/GoldfishTable';
import { predefinedTokenDef } from '@/rules/engine/tokens';
import { def, game } from './countedManaTable';

async function board(extra: Parameters<typeof game>[0] = []) {
  const t = await game(extra);
  const ui = render(<TableBoard game={t.g()} deck={t.deck} onExit={() => {}} searchTokens={async () => []} rules={t.r()} />);
  const redraw = () => ui.rerender(<TableBoard game={t.g()} deck={t.deck} onExit={() => {}} searchTokens={async () => []} rules={t.r()} />);
  return { ...t, redraw };
}

it('floats {G}×5 from Elvish Archdruid on the Mana sheet, then casts a spell from the floating pool', async () => {
  const t = await board();
  const [druid] = t.onto('Elvish Archdruid', 'Elvish Mystic', 'Elvish Mystic', 'Elvish Mystic', 'Elvish Mystic', 'Forest');
  t.nextTurn();
  t.redraw();
  fireEvent.press(screen.getByLabelText('Mana'));
  t.redraw();
  // Sections like the pay sheet; the counted amount on the row; the Forest is there too.
  expect(screen.getByText('Lands')).toBeTruthy();
  expect(screen.getByText('Creatures')).toBeTruthy();
  expect(screen.getByLabelText('Forest · {G}')).toBeTruthy();
  expect(screen.getByLabelText('Elvish Mystic ×4 · {G}')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Elvish Archdruid · 5 green mana'));
  t.redraw();
  expect(t.pool()).toEqual({ G: 5 });
  expect(t.g().state.cards[druid].tapped).toBe(true);
  expect(t.r().snap.stack.items).toHaveLength(0);
  // The Archdruid is tapped now: it's off the sheet; the pool shows on the sheet and the bar.
  expect(screen.queryByLabelText(/Elvish Archdruid · /)).toBeNull();
  expect(screen.getAllByLabelText('Floating mana: 5 green mana').length).toBeGreaterThan(0);
  fireEvent.press(screen.getByText('Done'));
  t.redraw();
  expect(t.r().manaSheet).toBeNull();
  // Cast another Archdruid ({1}{G}{G}) from the pool: no pay sheet, {G}{G} left floating.
  const next = t.take('Elvish Archdruid');
  act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [next], to: 'hand' }); });
  act(() => { t.r().castOrActivate({ kind: 'cast', iid: next }); });
  expect(t.r().payAsk).toBeNull();
  expect(t.r().snap.stack.items.map((i) => i.source.name)).toEqual(['Elvish Archdruid']);
  expect(t.pool()).toEqual({ G: 2 });
  // The floating pool on the bar opens the sheet too.
  t.redraw();
  fireEvent.press(screen.getByLabelText('Floating mana: 2 green mana'));
  expect(t.r().manaSheet).toBe(true);
});

it('a Treasure on the sheet asks the colour, then to confirm the sacrifice; a summoning-sick dork is greyed with why', async () => {
  const t = await board();
  act(() => { t.g().dispatch({ type: 'token_create', seat: 0, def: predefinedTokenDef('Treasure')!, count: 1 }); });
  const [mystic] = t.onto('Elvish Mystic');
  act(() => { t.r().openManaSheet(true); });
  t.redraw();
  expect(screen.getByLabelText(/^Elvish Mystic has summoning sickness: it can't use \{T\} abilities yet \(302\.6\)/)).toBeTruthy();
  fireEvent.press(screen.getByLabelText(/^Elvish Mystic · \{G\}: Elvish Mystic has summoning sickness/));
  expect(t.g().state.cards[mystic].tapped).toBe(false);
  fireEvent.press(screen.getByLabelText('Treasure · 1 of one colour'));
  t.redraw();
  fireEvent.press(screen.getByLabelText('Make red'));
  t.redraw();
  expect(t.pool()).toEqual({});
  fireEvent.press(screen.getByText('Sacrifice Treasure for mana'));
  t.redraw();
  expect(t.pool()).toEqual({ R: 1 });
  expect(t.g().state.players[0].zones.battlefield.some((i) => t.g().state.cards[i].isToken)).toBe(false);
});

it("the card's own menu: 'Mana' opens the sheet on that card, same behaviour; greyed with why while it's summoning sick", async () => {
  const t = await board();
  const [druid] = t.onto('Elvish Archdruid', 'Elvish Mystic', 'Elvish Mystic');
  const sick = t.r().cardActions(druid).find((a) => a.label === 'Mana')!;
  expect(sick.disabled).toMatch(/summoning sickness.*302\.6/);
  t.nextTurn();
  const actions = t.r().cardActions(druid);
  expect(actions.filter((a) => a.label === 'Mana')).toHaveLength(1);
  const mana = actions.find((a) => a.label === 'Mana')!;
  expect(mana.disabled).toBeUndefined();
  expect(mana.hint).toBe('into your floating mana · {G}{G}{G}');
  act(() => mana.onPress());
  expect(t.r().manaSheet).toBe(druid);
  t.redraw();
  expect(screen.getByText('Mana · Elvish Archdruid')).toBeTruthy();
  expect(screen.queryByLabelText(/^Elvish Mystic ·/)).toBeNull();
  fireEvent.press(screen.getByLabelText('Elvish Archdruid · 3 green mana'));
  expect(t.pool()).toEqual({ G: 3 });
  // Tapped now: no Mana row in its menu.
  expect(t.r().cardActions(druid).some((a) => a.label === 'Mana')).toBe(false);
});

const MARWYN = def('Marwyn, the Nurturer', 'Legendary Creature — Elf Druid', "Whenever another Elf you control enters, put a +1/+1 counter on Marwyn.\n{T}: Add an amount of {G} equal to Marwyn's power.", ['1', '1'], '{2}{G}');
const SELVALA = def('Selvala, Heart of the Wilds', 'Legendary Creature — Elf Scout', "Whenever another creature enters, its controller may draw a card if its power is greater than each other creature's power.\n{G}, {T}: Add X mana in any combination of colors, where X is the greatest power among creatures you control.", ['2', '3'], '{1}{G}{G}');
const RANCHER = def('Bighorner Rancher', 'Creature — Human Ranger', 'Vigilance\n{T}: Add an amount of {G} equal to the greatest power among creatures you control.\nSacrifice Bighorner Rancher: You gain life equal to the greatest toughness among other creatures you control.', ['2', '4'], '{4}{G}');

describe("'equal to its power' mana: the power now (counters, anthems: what the board shows)", () => {
  it("Marwyn at 15 (1/1 + 13 counters + Archdruid's +1/+1) adds {G}×15, on the Mana sheet and from its card menu", async () => {
    const t = await board([MARWYN]);
    // The Archdruid first, so Marwyn's own "another Elf enters" doesn't trigger (the counters are set by hand).
    t.onto('Elvish Archdruid');
    const [marwyn] = t.onto('Marwyn, the Nurturer');
    act(() => { t.g().dispatch({ type: 'counter', seat: 0, iid: marwyn, kind: '+1/+1', delta: 13 }); });
    t.nextTurn();
    t.redraw();
    expect(screen.getByLabelText('15/15')).toBeTruthy();
    // The Mana sheet.
    fireEvent.press(screen.getByLabelText('Mana'));
    t.redraw();
    expect(screen.getByLabelText('Marwyn, the Nurturer · 15 green mana')).toBeTruthy();
    fireEvent.press(screen.getByText('Done'));
    // Its card menu: the hint says 15; the sheet on Marwyn alone; tap it.
    const mana = t.r().cardActions(marwyn).find((a) => a.label === 'Mana')!;
    expect(mana.hint).toBe('into your floating mana · {G}×15');
    act(() => mana.onPress());
    t.redraw();
    expect(screen.getByText('Mana · Marwyn, the Nurturer')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Marwyn, the Nurturer · 15 green mana'));
    expect(t.pool()).toEqual({ G: 15 });
    expect(t.r().snap.stack.items).toHaveLength(0);
  });

  it("Bighorner Rancher (read from its text) adds the greatest power among your creatures; Selvala's X in any combination is X, not 5X", async () => {
    const t = await board([RANCHER, SELVALA]);
    const [rancher, bears] = t.onto('Bighorner Rancher', 'Grizzly Bears', 'Forest');
    const [selvala] = t.onto('Selvala, Heart of the Wilds'); // last, so its "another creature enters" doesn't trigger
    act(() => { t.g().dispatch({ type: 'counter', seat: 0, iid: bears, kind: '+1/+1', delta: 4 }); }); // Bears 6/6
    t.nextTurn();
    expect(t.catalog.behaviourOf(RANCHER.id)?.source).toBe('reader');
    t.tapFor(rancher);
    expect(t.pool()).toEqual({ G: 6 });
    // Selvala: {G} paid from the pool, X = 6 in any combination: one question says how much of each, an even split to begin with (106.1b).
    const row = t.r().floatSources(selvala)[0];
    expect(row.makes).toEqual({ any: 6 });
    expect(row.options).toBeUndefined();
    act(() => { t.r().floatMana(row); });
    expect(t.r().snap.private['0']?.question).toMatchObject({ kind: 'divide', total: 6, preset: [2, 1, 1, 1, 1] });
    act(() => { t.r().act({ kind: 'answer', seat: 0, answer: [0, 0, 2, 0, 4] }); });
    expect(t.pool()).toEqual({ B: 2, G: 9 });
  });
});
