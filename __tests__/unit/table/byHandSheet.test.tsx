/**
 * The "By hand" sheets on the phone (components/table/ByHandSheet.tsx), against the computer: Gabo destroys,
 * taps and steals the computer's creature, puts time counters on his suspended card in exile, marks a card
 * (a chosen colour, goaded), changes the computer's life, makes it the monarch, gives it an extra turn, ends a
 * wrong effect, corrects his commander tax and puts a card-less item on the stack. Each press is one engine
 * step (`by_hand`), logged with a line when it touches the computer's things. Made-up cards.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});

import { fireEvent, render, screen } from '@testing-library/react-native';

import { CardByHandSheet, PlayerByHandSheet, StackByHandSheet } from '@/components/table/ByHandSheet';
import type { TableEvent } from '@/game';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { BASE, LiveTable } from '../rules/newDecksHelpers';

function game() {
  const g = new LiveTable({ ...BASE }, [['Bear', 'Wolf'], ['Ogre', 'Elf']]).put(1, 'Ogre');
  g.act({ kind: 'start' });
  return g;
}
/** The controls the sheets use, over the live table: each act is an engine step on it. */
function controls(g: LiveTable, picked: string[] = []): RulesControls {
  return {
    get snap() { return g.snap; },
    act: (a: Parameters<RulesControls['act']>[0]) => { g.act(a); return true; },
    pickAbility: (iid: string | null) => { if (iid) picked.push(iid); },
  } as unknown as RulesControls;
}
const notes = (g: LiveTable) => g.log.flatMap((e) => (e.type === 'hand_note' ? [e.text] : []));

describe("a card's By hand sheet", () => {
  it("the computer's creature: destroy it (log names whose it was)", () => {
    const g = game();
    const ogre = g.field('Ogre', 1)[0];
    const onClose = jest.fn();
    render(<CardByHandSheet state={g.t} rules={controls(g)} iid={ogre} onClose={onClose} />);
    expect(screen.getByText('Fix: Ogre')).toBeTruthy();
    fireEvent.press(screen.getByTestId('hand-destroy'));
    expect(g.t.players[1].zones.graveyard).toContain(ogre);
    expect(notes(g)).toEqual(["By hand: Ana's Ogre → graveyard"]);
    expect(onClose).toHaveBeenCalled();
  });

  it('tap it, put a -1/-1 counter on it, and take it until end of turn', () => {
    const g = game();
    const ogre = g.field('Ogre', 1)[0];
    const r = controls(g);
    const { rerender } = render(<CardByHandSheet state={g.t} rules={r} iid={ogre} onClose={() => {}} />);
    fireEvent.press(screen.getByTestId('hand-tap'));
    rerender(<CardByHandSheet state={g.t} rules={r} iid={ogre} onClose={() => {}} />);
    fireEvent.press(screen.getByLabelText('-1/-1 +1'));
    rerender(<CardByHandSheet state={g.t} rules={r} iid={ogre} onClose={() => {}} />);
    expect(g.t.cards[ogre]).toMatchObject({ tapped: true, counters: { '-1/-1': 1 } });
    fireEvent.press(screen.getByTestId('hand-steal'));
    expect(g.t.cards[ogre].controller).toBe(0);
    // The control effect can be ended from the same sheet (now Gabo's): control goes back.
    rerender(<CardByHandSheet state={g.t} rules={r} iid={ogre} onClose={() => {}} />);
    fireEvent.press(screen.getByLabelText('End: a change of control · until end of turn'));
    expect(g.t.cards[ogre].controller).toBe(1);
  });

  it('a card of yours that the computer controls: tapped, phased out and moved from the sheet, each line says whose it is now', () => {
    const g = new LiveTable({ ...BASE }, [['Bear'], ['Ogre']]).put(0, 'Bear');
    g.act({ kind: 'start' });
    const bear = g.field('Bear')[0], r = controls(g);
    g.act({ kind: 'by_hand', seat: 0, edit: { what: 'control', iid: bear, to: 1, until: 'permanent' } });
    g.log = [];
    // (As the table does it: the sheet hands the moves of a card of yours to the table's own `dispatch`, a plain move by hand.)
    const dispatch = (e: TableEvent | TableEvent[] | null) => { if (e) g.act({ kind: 'manual', seat: 0, events: Array.isArray(e) ? e : [e] }); return true; };
    const sheet = () => <CardByHandSheet state={g.t} rules={r} iid={bear} onClose={() => {}} dispatch={dispatch} />;
    const { rerender } = render(sheet());
    for (const press of ['Tap', 'Phase out', 'Phase in', 'Graveyard']) { fireEvent.press(screen.getByText(press)); rerender(sheet()); }
    expect(g.t.players[0].zones.graveyard).toContain(bear);
    expect(notes(g)).toEqual(["By hand: tapped Ana's Bear", "By hand: Ana's Bear phased out", "By hand: Ana's Bear phased in", "By hand: Ana's Bear → graveyard"]);
  });

  it('suspend by hand: time counters on a card in exile, removable one at a time', () => {
    const g = game();
    const wolf = g.hand('Wolf');
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [wolf], to: 'exile' }] });
    const r = controls(g);
    const { rerender } = render(<CardByHandSheet state={g.t} rules={r} iid={wolf} onClose={() => {}} />);
    expect(screen.getByText(/Suspend: time counters here/)).toBeTruthy();
    fireEvent.press(screen.getByLabelText('time +1'));
    fireEvent.press(screen.getByLabelText('time +1'));
    rerender(<CardByHandSheet state={g.t} rules={r} iid={wolf} onClose={() => {}} />);
    fireEvent.press(screen.getByLabelText('time −1'));
    expect(g.t.cards[wolf].counters.time).toBe(1);
  });

  it('monstrous: set by hand, and taken off again (701.37b; a mark set by mistake)', () => {
    const g = game();
    const ogre = g.field('Ogre', 1)[0];
    const r = controls(g);
    const { rerender } = render(<CardByHandSheet state={g.t} rules={r} iid={ogre} onClose={() => {}} />);
    fireEvent.press(screen.getByTestId('hand-monstrous'));
    expect(g.t.cards[ogre].monstrous).toBe(true);
    rerender(<CardByHandSheet state={g.t} rules={r} iid={ogre} onClose={() => {}} />);
    expect(screen.getByTestId('hand-monstrous').props.accessibilityState).toMatchObject({ selected: true });
    fireEvent.press(screen.getByTestId('hand-monstrous'));
    expect(g.t.cards[ogre].monstrous).toBeUndefined();
    expect(notes(g).join(' | ')).toMatch(/no longer monstrous/);
  });

  it('marks: a chosen colour with the pips, goaded by me; a trigger from the graveyard', () => {
    const g = game();
    const ogre = g.field('Ogre', 1)[0];
    const picked: string[] = [];
    const r = controls(g, picked);
    const { rerender } = render(<CardByHandSheet state={g.t} rules={r} iid={ogre} onClose={() => {}} />);
    fireEvent.press(screen.getByText('Colour'));
    fireEvent.press(screen.getByLabelText('Choose green'));
    expect(g.t.cards[ogre].chosen?.color).toBe('green');
    rerender(<CardByHandSheet state={g.t} rules={r} iid={ogre} onClose={() => {}} />);
    fireEvent.press(screen.getByTestId('hand-goad'));
    expect(g.t.cards[ogre].goadedBy).toEqual([0]);
    rerender(<CardByHandSheet state={g.t} rules={r} iid={ogre} onClose={() => {}} />);
    fireEvent.press(screen.getByLabelText('End: Colour: green'));
    expect(g.t.cards[ogre].chosen?.color).toBeUndefined();
    g.act({ kind: 'by_hand', seat: 0, events: [{ type: 'move', seat: 0, iids: [ogre], to: 'graveyard' }] });
    rerender(<CardByHandSheet state={g.t} rules={r} iid={ogre} onClose={() => {}} />);
    fireEvent.press(screen.getByText('Add a missed trigger or ability…'));
    expect(picked).toEqual([ogre]);
  });

  it("another player's card in their hand stays hidden: no tools", () => {
    const g = game();
    render(<CardByHandSheet state={g.t} rules={controls(g)} iid={g.hand('Elf', 1)} onClose={() => {}} />);
    expect(screen.getByText(/This card is hidden from you/)).toBeTruthy();
    expect(screen.queryByTestId('hand-destroy')).toBeNull();
    expect(screen.queryByText('Add a missed trigger or ability…')).toBeNull();
  });
});

describe("a player's By hand sheet", () => {
  it("the computer's life, the monarch and an extra turn; each logged", () => {
    const g = game();
    const r = controls(g);
    const { rerender } = render(<PlayerByHandSheet state={g.t} rules={r} seat={1} onClose={() => {}} />);
    fireEvent.press(screen.getByLabelText('Life −5'));
    fireEvent.press(screen.getByTestId('hand-monarch'));
    fireEvent.press(screen.getByTestId('hand-extra-turn'));
    expect(g.t.players[1].life).toBe(35);
    expect(g.t.monarch).toBe(1);
    expect(g.snap.overlay.extraTurns).toEqual([1]);
    expect(notes(g)).toEqual(["By hand: Ana's life −5", 'By hand: Ana becomes the monarch', 'By hand: Ana takes an extra turn after this one']);
    rerender(<PlayerByHandSheet state={g.t} rules={r} seat={1} onClose={() => {}} />);
    fireEvent.press(screen.getByLabelText('End: Ana: an extra turn to come'));
    expect(g.snap.overlay.extraTurns).toEqual([]);
  });

  it('a ticket counter from zero, a custom kind, and a skip', () => {
    const g = game();
    const r = controls(g);
    render(<PlayerByHandSheet state={g.t} rules={r} seat={0} onClose={() => {}} />);
    fireEvent.press(screen.getByLabelText('ticket +1'));
    fireEvent.changeText(screen.getByTestId('hand-pc-custom'), 'Oil');
    fireEvent.press(screen.getAllByText('Add')[0]);
    fireEvent.press(screen.getByText('Draw step'));
    expect(g.t.players[0].counters).toEqual({ ticket: 1, oil: 1 });
    expect(g.snap.overlay.skips).toEqual([{ seat: 0, what: 'draw' }]);
  });

  it("Ana's hand is never offered; Gabo's own is revealed from his life sheet (menus.test.tsx), and shown to one player from here", () => {
    const g = game();
    const r = controls(g);
    const { unmount } = render(<PlayerByHandSheet state={g.t} rules={r} seat={1} onClose={() => {}} />);
    expect(screen.getByText(/Ana's hand stays hidden/)).toBeTruthy();
    unmount();
    render(<PlayerByHandSheet state={g.t} rules={r} seat={0} onClose={() => {}} />);
    expect(screen.queryByText('Reveal my hand')).toBeNull();
    fireEvent.press(screen.getByText('Ana'));
    expect(g.t.players[0].handShownTo).toEqual([1]);
  });
});

describe('the stack by hand', () => {
  it('an item with no card, then new targets and a new controller for it', () => {
    const g = game();
    const r = controls(g);
    const { rerender } = render(<StackByHandSheet state={g.t} rules={r} id="new" onClose={() => {}} />);
    fireEvent.changeText(screen.getByTestId('hand-new-item'), 'Ogre deals 2 damage to any target');
    fireEvent.press(screen.getByText('Put it on the stack'));
    const it = g.snap.stack.items[0];
    expect(it).toMatchObject({ text: 'Ogre deals 2 damage to any target', controller: 0 });
    rerender(<StackByHandSheet state={g.t} rules={r} id={it.id} onClose={() => {}} />);
    fireEvent.press(screen.getByText('Ana'));
    fireEvent.press(screen.getByText('Change the targets'));
    expect(Object.values(g.snap.stack.items[0].targets).flat()).toEqual([{ seat: 1 }]);
    rerender(<StackByHandSheet state={g.t} rules={r} id={it.id} onClose={() => {}} />);
    fireEvent.press(screen.getByText('To Ana'));
    expect(g.snap.stack.items[0].controller).toBe(1);
  });
});
