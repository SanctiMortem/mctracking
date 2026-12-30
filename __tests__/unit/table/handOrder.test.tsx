/**
 * Your hand is shown by mana value (Gabo, 2026-12-26): lands first, then lowest first, ties by name; or, when the player
 * says so (2026-12-29), as the cards came in, the newest on the right. Only how it is drawn.
 */
const mockKept = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItem: (k: string) => mockKept.get(k) ?? null, getItemAsync: async (k: string) => mockKept.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => { mockKept.set(k, v); }, deleteItemAsync: async (k: string) => { mockKept.delete(k); },
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/HandTrack', () => ({
  useHandScroll: () => ({ scroll: {}, scrollTo: () => {} }),
  HandTrack: ({ children }: { children: unknown }) => children,
}));
jest.mock('@/components/table/DragLayer', () => {
  const { Pressable } = require('react-native');
  return {
    DragProvider: ({ children }: { children: unknown }) => children,
    DraggableCard: ({ children, iid, onTap }: { children: unknown; iid: string; onTap: (i: string) => void }) =>
      require('react').createElement(Pressable, { testID: `card-${iid}`, onPress: () => onTap(iid) }, children),
    useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
  };
});
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 } }),
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, null, children, overlay),
}));

import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { DraggedCard } from '@/components/table/dragged';
import { TableBoard } from '@/components/table/GoldfishTable';
import { HandFan } from '@/components/table/HandFan';
import { likeHand, nextShown, orderHand } from '@/components/table/handOrder';
import { handOrderNow, setHandOrder } from '@/components/table/handOrderChoice';
import { FocusPanel } from '@/components/table/FocusPanel';
import { QuestionBody } from '@/components/table/RulesPanel';
import { apply, createTable, type CardDef, type CardFace, type TableState } from '@/game';
import { viewFor } from '@/game/view';

const def = (name: string, typeLine: string, manaCost: string | null, manaValue?: number | null, more: Partial<CardDef> = {}): CardDef =>
  ({ id: name, name, typeLine, manaCost, ...(manaValue === undefined ? {} : { manaValue }), oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], ...more });
const face = (name: string, typeLine: string, manaCost: string | null): CardFace => ({ name, typeLine, manaCost, oracleText: '', imageNormal: null, imageSmall: null });

/** A table whose seat 0 holds these cards, drawn in this order (seat 1 holds the first two of them too). */
function table(defs: CardDef[]): TableState {
  const deck = { deckId: 'd', name: 'd', commanders: [], library: defs.map((d) => ({ def: d, quantity: 1 })) };
  let t = createTable([{ name: 'You', deck }, { name: 'Ana', deck }]);
  for (const [seat, n] of [[0, defs.length], [1, 2]]) t = apply(t, { type: 'move', seat, iids: t.players[seat].zones.library.slice(0, n), to: 'hand' });
  return t;
}
const names = (t: TableState, ids: string[]) => ids.map((i) => t.cards[i].defId);
const sorted = (...defs: CardDef[]) => { const t = table(defs); return names(t, orderHand(t, t.players[0].zones.hand)); };

const FOREST = def('Forest', 'Basic Land — Forest', '', 0), CAVE = def('Cave', 'Land', null, 0);
const ONE = def('One', 'Creature — Elf', '{G}', 1), TWO = def('Two', 'Instant', '{1}{G}', 2), FIVE = def('Five', 'Sorcery', '{4}{G}', 5);

describe('the order', () => {
  it('lands first by name, then by mana value, ties by name', () => {
    expect(sorted(FIVE, FOREST, TWO, def('Also Two', 'Artifact', '{2}', 2), CAVE, ONE)).toEqual(['Cave', 'Forest', 'One', 'Also Two', 'Two', 'Five']);
  });
  it('X is 0, a cost of nothing is 0; the cost is counted when the value is missing', () => {
    expect(sorted(TWO, def('X Spell', 'Sorcery', '{X}{X}{R}'), def('Free', 'Artifact', '{0}'), def('Hybrid', 'Creature', '{2/W}{W/U}{U}'), def('No Cost', 'Sorcery', '', 0))).toEqual(['Free', 'No Cost', 'X Spell', 'Two', 'Hybrid']);
  });
  it('a split card counts both halves; an adventurer card only its permanent', () => {
    const split = (mv?: number) => def('Left // Right', 'Instant // Sorcery', '{1}{R} // {1}{U}', mv);
    const adventure = (mv?: number) => def('Giant // Stomp', 'Creature — Giant // Instant — Adventure', '{2}{R} // {5}{R}', mv);
    for (const k of [true, false]) expect(sorted(split(k ? 4 : undefined), FIVE, adventure(k ? 3 : undefined), TWO)).toEqual(['Two', 'Giant // Stomp', 'Left // Right', 'Five']);
    expect(sorted(ONE, def('Town // Trip', 'Land — Town // Sorcery — Adventure', '{3}{G}', 0))).toEqual(['Town // Trip', 'One']);
  });
  it('a double-faced card counts its front: a spell with a land behind it is a spell, a land in front is a land', () => {
    const spellLand = def('Bolt // Peak', 'Instant // Land', '{2}{R}', 3, { faces: [face('Bolt', 'Instant', '{2}{R}'), face('Peak', 'Land', '')] });
    const landLand = def('River // Bank', 'Land // Land', '', 0, { faces: [face('River', 'Land', ''), face('Bank', 'Land', '')] });
    const wolf = def('Man // Wolf', 'Creature // Creature', null, undefined, { faces: [face('Man', 'Creature — Human', '{1}{G}'), face('Wolf', 'Creature — Wolf', '')] });
    expect(sorted(FIVE, spellLand, wolf, landLand, ONE)).toEqual(['River // Bank', 'One', 'Man // Wolf', 'Bolt // Peak', 'Five']);
  });
  it('a card of unknown cost after the others; face-down and unknown cards last; the list given is not changed', () => {
    const t = table([def('Mystery', 'Creature', null), ONE, FIVE, FOREST]);
    const [mystery, one, five, forest] = t.players[0].zones.hand;
    const s = { ...t, cards: { ...t.cards, [one]: { ...t.cards[one], faceDown: true } } };
    const given = Object.freeze(['?0h9', mystery, one, five, forest]) as string[];
    expect(orderHand(s, given)).toEqual([forest, five, mystery, '?0h9', one]);
  });
  it('a question about the hand follows it; one with cards from elsewhere keeps its own order', () => {
    const t = table([FIVE, ONE, FOREST]);
    const [five, one, forest] = t.players[0].zones.hand;
    expect(likeHand(t, 0, [five, one], 'cost')).toEqual([one, five]);
    const theirs = t.players[1].zones.hand[0];
    expect(likeHand(t, 0, [five, theirs, forest], 'cost')).toEqual([five, theirs, forest]);
  });
});

describe('while the player is acting', () => {
  it('the cards keep their places under a drag or a lifted card; new ones wait at the end, then take their place', () => {
    const start = nextShown(null, ['b', 'd'], null, false);
    expect(start.ids).toEqual(['b', 'd']);
    const drag = nextShown(start, ['a', 'b', 'd'], null, true);
    expect(drag.ids).toEqual(['b', 'd', 'a']);
    expect(nextShown(drag, ['a', 'b', 'd'], null, false).ids).toEqual(['a', 'b', 'd']);
    const lift = nextShown(start, ['b', 'd'], 'd', false);
    const drew = nextShown(lift, ['c', 'd'], 'd', false);
    expect(drew.ids).toEqual(['d', 'c']);
    expect(nextShown(drew, ['c', 'd'], 'c', false).ids).toEqual(['c', 'd']);
  });
});

describe('on the phone', () => {
  const shown = () => screen.getAllByTestId(/^card-c/).map((n) => n.props.testID.slice(5));
  const nop = () => {};

  it('the open hand and the opening hand are in order; taps and picks name the card itself; the game and the other seats see no change', () => {
    const t = table([FIVE, FOREST, TWO, ONE]);
    const before = [...t.players[0].zones.hand];
    const [five, forest, two, one] = before;
    const onSelect = jest.fn(), onPick = jest.fn();
    const fan = (picks: string[] | null) => <HandFan state={t} seat={0} selected={null} picks={picks} locked={!!picks} onSelect={onSelect} onPick={onPick} onMore={nop} />;
    const { rerender } = render(fan(null));
    expect(shown()).toEqual([forest, one, two, five]);
    fireEvent.press(screen.getAllByTestId(/^card-c/)[1]);
    expect(onSelect).toHaveBeenCalledWith(one);
    rerender(fan([two]));
    expect(shown()).toEqual([forest, one, two, five]);
    fireEvent.press(screen.getAllByTestId(/^card-c/)[3]);
    expect(onPick).toHaveBeenCalledWith(five);
    expect(t.players[0].zones.hand).toEqual(before);
    expect(viewFor(t, 1).players[0].zones.hand).toEqual(['?0h0', '?0h1', '?0h2', '?0h3']);
  });

  it('a card drawn during a drag waits at the end until the drop', () => {
    const t = table([FIVE, TWO, ONE]);
    const [five, two, one] = t.players[0].zones.hand;
    const without = apply(t, { type: 'move', seat: 0, iids: [one], to: 'library' });
    const fan = (s: TableState, dragged: string | null) => <DraggedCard.Provider value={dragged}><HandFan state={s} seat={0} selected={null} picks={null} locked={false} onSelect={nop} onPick={nop} onMore={nop} /></DraggedCard.Provider>;
    const { rerender } = render(fan(without, null));
    rerender(fan(without, five));
    rerender(fan(t, five));
    expect(shown()).toEqual([two, five, one]);
    rerender(fan(t, null));
    expect(shown()).toEqual([one, two, five]);
  });

  it('the closed hand on the board is in order too', () => {
    const t = { ...table([FIVE, FOREST, ONE]), phase: 'playing' as const };
    const [five, forest, one] = t.players[0].zones.hand;
    const game = { state: t, dispatch: jest.fn(() => true), undo: nop, canUndo: false, log: [], reset: nop } as never;
    render(<TableBoard game={game} deck={{ name: 'd', commanders: [] }} onExit={nop} searchTokens={async () => []} />);
    expect(shown()).toEqual([forest, one, five]);
    expect((game as { dispatch: jest.Mock }).dispatch).not.toHaveBeenCalled();
  });

  it('"choose a card from your hand" shows them in order and answers with the card tapped', () => {
    const t = table([FIVE, FOREST, ONE]);
    const [five, forest, one] = t.players[0].zones.hand;
    const answer = jest.fn();
    render(<QuestionBody q={{ kind: 'choose_objects', seat: 0, text: 'Discard a card', among: [five, forest, one], min: 1, max: 1 } as never} state={t} answer={answer} />);
    const labels = screen.getAllByRole('button').map((b) => String(b.props.accessibilityLabel ?? '')).filter((l) => /Forest|One|Five/.test(l));
    expect(labels.map((l) => /Forest|One|Five/.exec(l)![0])).toEqual(['Forest', 'One', 'Five']);
    fireEvent.press(screen.getByLabelText(new RegExp('One')));
    const confirm = screen.getAllByRole('button').at(-1)!;
    fireEvent.press(confirm);
    expect(answer).toHaveBeenCalledWith([one]);
  });
});

describe('as drawn', () => {
  const shown = () => screen.getAllByTestId(/^card-c/).map((n) => n.props.testID.slice(5));
  const nop = () => {};
  const fan = (s: TableState, selected: string | null = null) => <HandFan state={s} seat={0} selected={selected} picks={null} locked={false} onSelect={nop} onPick={nop} onMore={nop} />;
  afterEach(() => act(() => setHandOrder('cost')));

  it('drawn, returned and drawn again: always on the right; one gone from the middle moves nobody', () => {
    act(() => setHandOrder('drawn'));
    let t = table([FIVE, FOREST, TWO, ONE, CAVE]);
    const [five, forest, two, one, cave] = t.players[0].zones.hand;
    const step = (e: object) => { t = apply(t, e as never); };
    step({ type: 'move', seat: 0, iids: [one, cave], to: 'library', where: 'top' });
    const { rerender } = render(fan(t));
    expect(shown()).toEqual([five, forest, two]);
    step({ type: 'draw', seat: 0, count: 1 });
    rerender(fan(t));
    expect(shown()).toEqual([five, forest, two, one]);
    step({ type: 'move', seat: 0, iids: [forest], to: 'graveyard' });
    rerender(fan(t));
    expect(shown()).toEqual([five, two, one]);
    step({ type: 'draw', seat: 0, count: 1 });
    step({ type: 'move', seat: 0, iids: [forest], to: 'hand' });
    // (With a card lifted too: the new ones still come in at the right.)
    rerender(fan(t, two));
    expect(names(t, shown())).toEqual(['Five', 'Two', 'One', 'Cave', 'Forest']);
    // The very list of the game: nothing worked out, nothing new for the cards to compare.
    expect(likeHand(t, 0, [one, five], 'drawn')).toEqual([five, one]);
  });

  it('the row in the table\'s menu changes it for the closed hand at once, says which it is, and is remembered; nothing is sent', async () => {
    const t = { ...table([FIVE, FOREST, ONE]), phase: 'playing' as const };
    const [five, forest, one] = t.players[0].zones.hand;
    const game = { state: t, dispatch: jest.fn(() => true), undo: nop, canUndo: false, log: [], reset: nop } as never;
    render(<TableBoard game={game} deck={{ name: 'd', commanders: [] }} onExit={nop} searchTokens={async () => []} />);
    expect(shown()).toEqual([forest, one, five]);
    fireEvent.press(screen.getByLabelText(/^More: |^More$|^Game menu/));
    fireEvent.press(screen.getByText('Hand order: by mana cost'));
    expect(shown()).toEqual([five, forest, one]);
    await act(async () => {});
    expect(mockKept.get('table_hand_order')).toBe('drawn');
    fireEvent.press(screen.getByText('Hand order: as drawn'));
    expect(shown()).toEqual([forest, one, five]);
    await act(async () => {});
    expect(mockKept.has('table_hand_order')).toBe(false);
    expect((game as { dispatch: jest.Mock }).dispatch).not.toHaveBeenCalled();
  });

  it('a question about the hand and the big card follow it too', () => {
    act(() => setHandOrder('drawn'));
    const t = table([FIVE, FOREST, ONE]);
    const [five, forest, one] = t.players[0].zones.hand;
    const q = render(<QuestionBody q={{ kind: 'choose_objects', seat: 0, text: 'Discard a card', among: [one, forest, five], min: 1, max: 1 } as never} state={t} answer={nop} />);
    const labels = screen.getAllByRole('button').map((b) => String(b.props.accessibilityLabel ?? '')).filter((l) => /Forest|One|Five/.test(l));
    expect(labels.map((l) => /Forest|One|Five/.exec(l)![0])).toEqual(['Five', 'Forest', 'One']);
    q.unmount();
    const card = () => <FocusPanel state={t} iid={one} mySeat={0} locked={false} maxHeight={400} dispatch={() => true} onFocus={nop} onMore={nop} onCounters={nop} />;
    render(card());
    expect(screen.getByText(/3 of 3/)).toBeTruthy();
    act(() => setHandOrder('cost'));
    expect(screen.getByText(/2 of 3/)).toBeTruthy();
  });

  it('kept for the next time the app opens, read before the first hand is drawn', () => {
    mockKept.set('table_hand_order', 'drawn');
    jest.isolateModules(() => { expect((require('@/components/table/handOrderChoice') as { handOrderNow: typeof handOrderNow }).handOrderNow()).toBe('drawn'); });
    mockKept.clear();
    jest.isolateModules(() => { expect((require('@/components/table/handOrderChoice') as { handOrderNow: typeof handOrderNow }).handOrderNow()).toBe('cost'); });
  });
});
