/**
 * Gabo's iPad, 2026-12-12. An untap instant gave Selvala "whenever this creature becomes tapped, it deals damage
 * equal to its power to up to one target creature"; tapping her for mana again set it off, and its target
 * question never appeared ("Answer" opened nothing; it showed after a resume). The council records by name,
 * under made-up card names: the mana ability stays off the stack, the trigger asks for its target, the sheet
 * says what is asking, it waits for other sheets to close, and a sheet that never appears gives a plain list.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

import { act, fireEvent, render, screen, within } from '@testing-library/react-native';

import { pickOnTable, PROMPT_SHOW_MS, QuestionPrompt, tableChoices } from '@/components/table/RulesPanel';
import { contextLine, promptContext } from '@/components/table/promptContext';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { loadCouncilFiles, type CouncilRecord } from '@/rules/behaviour/store';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const record = (name: string, as: string) => {
  const r = loadCouncilFiles().flatMap((f) => Object.values(f.records)).find((x) => x.name === name) as CouncilRecord;
  return { ...r, name: as, faces: r.faces.map((f) => ({ ...f, name: as })) } as unknown as CardBehaviour;
};
const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Matron: ['Legendary Creature — Elf Scout', '', ['2', '3'], 3, '{1}{G}{G}'],
  Reflex: ['Instant', '', undefined, 1, '{G}'],
  Bear: ['Creature — Bear', '', ['2', '2']],
};

function tapUntapTap() {
  const g = new LiveTable(CARDS, [['Matron', 'Reflex', 'Forest', 'Forest'], ['Bear']], {
    Matron: record('Selvala, Heart of the Wilds', 'Matron'),
    Reflex: record("Legolas's Quick Reflexes", 'Reflex'),
  }).put(0, 'Matron', 'Forest', 'Forest').put(1, 'Bear').act({ kind: 'start' });
  const m = g.field('Matron')[0];
  g.act({ kind: 'activate', seat: 0, iid: g.field('Forest')[0], index: 0 });
  // Her mana ability (605): no stack, no priority; X = the greatest power among her controller's creatures.
  g.act({ kind: 'activate', seat: 0, iid: m, index: 1 }).act({ kind: 'answer', seat: 0, answer: [0, 0, 0, 0, 2] }); // (how much of each colour, 106.1b)
  expect(g.snap.stack.items).toHaveLength(0);
  expect(g.snap.pool?.['0']).toEqual({ G: 2 });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Reflex'), targets: { t0: [{ iid: m }] } });
  for (let i = 0; i < 4 && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  expect(g.t.cards[m].tapped).toBe(false);
  // The second time, after the untap: the mana comes at once; the granted trigger goes on the stack and asks.
  g.act({ kind: 'activate', seat: 0, iid: m, index: 1 }).act({ kind: 'answer', seat: 0, answer: [0, 0, 0, 0, 2] }); // (how much of each colour, 106.1b)
  return { g, m };
}

it('the second tap for mana: mana at once, the granted trigger asks for its up-to-one target, and works', () => {
  const { g } = tapUntapTap();
  expect(g.snap.pool?.['0']).toEqual({ G: 2 }); // 1 left + 2 new − the {G} of her cost
  expect(g.snap.pending?.kind).toBe('targets');
  expect(g.question).toMatchObject({ kind: 'choose_objects', min: 0, max: 1 });
  g.act({ kind: 'answer', seat: 0, answer: [g.field('Bear', 1)[0]] });
  for (let i = 0; i < 4 && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  expect(g.field('Bear', 1)).toHaveLength(0);
});

it('the question says what is asking: the trigger, its source, the card that granted it, what it does', () => {
  const { g } = tapUntapTap();
  const c = promptContext(g.t, g.snap)!;
  expect(c).toMatchObject({ kind: 'Triggered ability', source: 'Matron', controller: 'you', grantedBy: 'Reflex' });
  expect(contextLine(c)).toMatch(/^Triggered ability of Matron \(yours\), given by Reflex: .*damage/);
});

const controls = (g: LiveTable, over: Partial<RulesControls> = {}) => ({
  snap: g.snap, act: jest.fn(), catalog: { behaviourOf: g.behaviourOf }, showPrompt: jest.fn(), showPeek: jest.fn(), reopenPrompt: jest.fn(),
  promptHidden: false, promptBlocked: false, promptNonce: 0, peek: null, abilitiesOf: () => [], ...over,
} as unknown as RulesControls);

it('while another sheet is open (or just closed) the question waits; the source line opens the card', () => {
  const { g, m } = tapUntapTap();
  const blocked = render(<QuestionPrompt state={g.t} rules={controls(g, { promptBlocked: true })} />);
  expect(screen.queryByTestId('prompt-context')).toBeNull();
  blocked.unmount();
  const c = controls(g);
  render(<QuestionPrompt state={g.t} rules={c} />);
  fireEvent.press(screen.getByTestId('prompt-context'));
  expect(c.showPeek).toHaveBeenCalledWith(expect.objectContaining({ iid: m }));
});

it('thinking it over never changes the question: no plain list however long the sheet is up (Gabo, the Kogla shift)', () => {
  jest.useFakeTimers();
  const { g } = tapUntapTap();
  render(<QuestionPrompt state={g.t} rules={controls(g)} />);
  act(() => { jest.advanceTimersByTime(60_000); });
  expect(screen.queryByTestId('plain-answers')).toBeNull();
  expect(screen.getByTestId('prompt-context')).toBeTruthy();
  jest.useRealTimers();
});

it('Answer pressed twice while the sheet should be up (so it is not on screen): the answers as a centred list, targets as cards', () => {
  jest.useFakeTimers();
  const { g } = tapUntapTap();
  const c = controls(g);
  const v = render(<QuestionPrompt state={g.t} rules={c} />);
  act(() => { jest.advanceTimersByTime(PROMPT_SHOW_MS + 10); });
  // First press: the sheet is mounted anew (that alone fixes a dropped Modal).
  v.rerender(<QuestionPrompt state={g.t} rules={{ ...c, promptNonce: 1 }} />);
  expect(screen.queryByTestId('plain-answers')).toBeNull();
  act(() => { jest.advanceTimersByTime(PROMPT_SHOW_MS + 10); });
  // Still pressing: it isn't there. The list.
  v.rerender(<QuestionPrompt state={g.t} rules={{ ...c, promptNonce: 2 }} />);
  expect(screen.getByTestId('plain-answers')).toBeTruthy();
  const bear = g.field('Bear', 1)[0];
  expect(screen.getByText('Creature — Bear · 2/2')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('See Bear'));
  expect(c.showPeek).toHaveBeenCalledWith({ iid: bear });
  fireEvent.press(screen.getByTestId(`plain-card-${bear}`));
  expect(c.act).toHaveBeenCalledWith({ kind: 'answer', seat: 0, answer: [bear] });
  for (const l of ['None', 'Choose for me', "You may choose none. It can't be taken back."]) expect(screen.getByText(l)).toBeTruthy();
  expect(screen.queryByText("Pause the rules, I'll do it by hand")).toBeNull(); // a trigger's target can't be cancelled (603.3d)
  jest.useRealTimers();
});

it('Answer after closing the sheet (✕) just brings it back: never the list', () => {
  jest.useFakeTimers();
  const { g } = tapUntapTap();
  const c = controls(g, { promptHidden: true });
  const v = render(<QuestionPrompt state={g.t} rules={c} />);
  act(() => { jest.advanceTimersByTime(5000); });
  v.rerender(<QuestionPrompt state={g.t} rules={{ ...c, promptHidden: false, promptNonce: 1 }} />);
  v.rerender(<QuestionPrompt state={g.t} rules={{ ...c, promptHidden: false, promptNonce: 2 }} />);
  expect(screen.queryByTestId('plain-answers')).toBeNull();
  jest.useRealTimers();
});

it('the question can be set aside to look at the table and comes back as it was; its targets are ringed there and a tap on one picks it (Gabo: "I want to see the cards")', () => {
  const { g } = tapUntapTap();
  const bear = g.field('Bear', 1)[0];
  const c = controls(g);
  const onTable = jest.fn();
  const v = render(<QuestionPrompt state={g.t} rules={c} onTable={onTable} />);
  // Each choice lies under whose battlefield it is on.
  expect(within(screen.getByTestId('choice-group-battlefield-1')).getByText(/^Ana's battlefield · \d/)).toBeTruthy();
  expect(within(screen.getByTestId('choice-group-battlefield-1')).getAllByLabelText(/^Bear/).length).toBeGreaterThan(0);
  // Set aside (not cancelled): the bar's Answer brings it back.
  fireEvent.press(screen.getByTestId('prompt-minimise'));
  expect(c.showPrompt).toHaveBeenCalledWith(false);
  expect(c.act).not.toHaveBeenCalled();
  // Show them on the table: framed there.
  fireEvent.press(screen.getByText('Show them on the table'));
  expect(onTable).toHaveBeenCalledWith(expect.arrayContaining([bear]));
  // Ringed on the table, and a tap there picks it…
  expect(tableChoices(g.snap)?.has(bear)).toBe(true);
  expect(pickOnTable(g.snap, bear)).toBe(true);
  expect(pickOnTable(g.snap, 'not-a-choice')).toBe(false);
  // …and the question, brought back (mounted anew), has it picked, ready to confirm.
  v.rerender(<QuestionPrompt state={g.t} rules={{ ...c, promptNonce: 1 }} onTable={onTable} />);
  fireEvent.press(screen.getByText('Confirm (1)'));
  expect(c.act).toHaveBeenCalledWith({ kind: 'answer', seat: 0, answer: [bear] });
});
