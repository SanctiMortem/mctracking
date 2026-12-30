/**
 * Gabo's report of 2026-12-29: "I cast Baleful Strix, and it's supposed to draw me a card when it enters, but I didn't get" one.
 * He did: against the computer one tap on Resolve puts the creature on the table and resolves its trigger too, and the hand holds
 * as many cards as before. The line above the buttons says it now, and the log names the card. The real board, hook and computer.
 */
jest.mock('react-native/Libraries/Modal/Modal', () => require('./iosModal'));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: { children: unknown }) => children }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@/components/table/DragLayer', () => ({
  DragProvider: ({ children }: { children: unknown }) => children, DraggableCard: ({ children }: { children: unknown }) => children,
  useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
}));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('@/components/table/TableCamera', () => ({
  useCamera: () => ({ scale: { value: 1 }, x: { value: 0 }, y: { value: 0 }, fit: () => {} }),
  TableViewport: ({ children, overlay }: { children: unknown; overlay: unknown }) => require('react').createElement(require('react-native').View, null, children, overlay),
}));
jest.mock('@/components/table/FocusPanel', () => ({ FocusPanel: () => null }));
jest.mock('@/components/table/HandFan', () => ({ HandFan: () => null }));

import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { TableBoard, type BoardGame } from '@/components/table/GoldfishTable';
import type { CardDef, TableDeck } from '@/game';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine, type RulesControls } from '@/hooks/useRulesEngine';
import { useAiOpponent } from '@/hooks/useAiOpponent';
import { buildCatalog } from '@/rules/engine/catalog';

import { dropped, freshScreen } from './iosModal';

const card = (name: string, typeLine: string, oracleText: string, manaCost = '', manaValue = 0, pt?: [string, string]): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, manaCost, manaValue });
const ALL = [
  card('Island', 'Basic Land — Island', '({T}: Add {U}.)'),
  card('Lab Owl', 'Artifact Creature — Bird', 'Flying, deathtouch\nWhen Lab Owl enters, draw a card.', '{U}{U}', 2, ['1', '1']),
  card('Lab Doubler', 'Artifact', 'If an artifact or creature entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.', '{4}', 4),
  card('Lab Monk', 'Creature — Monk', 'When Lab Monk enters, you gain 2 life.', '{U}{U}', 2, ['1', '1']),
];
const DECK: TableDeck = { deckId: 'd', name: 'D', commanders: [], library: ALL.map((def) => ({ def, quantity: 12 })) };
const OPP: TableDeck = { deckId: 'o', name: 'O', commanders: [], library: [{ def: ALL[0], quantity: 40 }] };
const catalog = buildCatalog([{ seat: 0, defs: ALL }, { seat: 1, defs: ALL }], {});
const none = async () => [], exit = () => {};

function phone(computer: boolean, field: string[], hand: string) {
  let game!: BoardGame, rules!: RulesControls;
  function Phone() {
    const solo = useGoldfish(DECK, 'You', undefined, computer ? { deck: OPP, name: 'Computer' } : undefined);
    useAiOpponent(solo, catalog, 1);
    const e = useRulesEngine(solo, catalog);
    game = e.game; rules = e.rules!;
    return <TableBoard game={e.game} deck={DECK} onExit={exit} searchTokens={none} rules={e.rules} />;
  }
  render(<Phone />);
  const wait = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
  act(() => { game.dispatch({ type: 'keep', seat: 0 }); });
  for (let i = 0; i < 40 && !(game.state.activeSeat === 0 && game.state.step === 'main1' && !rules.snap.pending); i++) {
    act(() => { if (rules?.snap.pending?.seat === 0) rules.act({ kind: 'answer', seat: 0, answer: [] } as never); else if (rules?.snap.stack.priority === 0) rules.act({ kind: 'pass', seat: 0 }); });
    wait(2500);
  }
  const taken = new Set<string>();
  const put = (names: string[], to: 'battlefield' | 'hand') => {
    const iids = names.map((n) => { const i = game.state.players[0].zones.library.find((x) => game.state.cards[x].defId === n && !taken.has(x))!; taken.add(i); return i; });
    act(() => { game.dispatch({ type: 'move', seat: 0, iids, to }); });
    return iids;
  };
  put(['Island', 'Island', ...field], 'battlefield');
  const [spell] = put([hand], 'hand');
  wait(6000);
  const inHand = () => game.state.players[0].zones.hand.length, before = inHand();
  act(() => { rules.cardActions(spell).find((a) => /^Cast/.test(a.label))!.onPress(); });
  if (rules.payAsk) { wait(1000); fireEvent.press(screen.getByText('Tap 2 and cast')); }
  wait(1000);
  return { wait, before, inHand, resolve: () => { fireEvent.press(screen.getByText('Resolve')); wait(100); }, log: () => (game as unknown as { log: { text: string }[] }).log.map((l) => l.text), stack: () => rules.snap.stack.items.length };
}
beforeEach(() => { jest.useFakeTimers(); freshScreen(); jest.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { expect(dropped.n).toBe(0); jest.useRealTimers(); jest.restoreAllMocks(); });

it('against the computer: one tap resolves the creature and its trigger; the line says a card was drawn, the log by which card', () => {
  const p = phone(true, [], 'Lab Owl');
  p.resolve();
  // The spell left, a card came: the same number in the hand as before.
  expect([p.stack(), p.inHand()]).toEqual([0, p.before]);
  expect(screen.getByLabelText(/^Lab Owl\. You drew a card/)).toBeTruthy();
  expect(p.log().at(-1)).toBe('Drew a card with Lab Owl (You)');
});

it('triggering twice: both cards, on one line', () => {
  const p = phone(true, ['Lab Doubler'], 'Lab Owl');
  p.resolve();
  expect(p.inHand()).toBe(p.before + 1);
  expect(screen.getByLabelText(/^Lab Owl ×2\. You drew 2 cards/)).toBeTruthy();
});

it('alone at the table the trigger waits on the line with its words: seen there, it is not said again', () => {
  const p = phone(false, [], 'Lab Owl');
  p.resolve();
  p.wait(1000);
  expect(p.stack()).toBe(1);
  expect(screen.getByText('Draw a card.')).toBeTruthy();
  p.resolve();
  expect(p.inHand()).toBe(p.before);
  expect(screen.queryByText('You drew a card')).toBeNull();
});

it('a trigger that draws nothing brings no line: the table shows what it did', () => {
  const p = phone(true, [], 'Lab Monk');
  p.resolve();
  expect(p.stack()).toBe(0);
  expect(screen.queryByText(/You drew/)).toBeNull();
});
