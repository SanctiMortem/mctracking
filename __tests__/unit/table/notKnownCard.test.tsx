/**
 * A card the rules engine can't run (all of) says so on its details, on the panel and in the full menu; never for a face
 * the player may not see. And the engine's "no counters are put" notes are in the app's language.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));
jest.mock('react-native-gesture-handler', () => {
  const chain = (): unknown => new Proxy({}, { get: () => () => chain() });
  return { Gesture: { Pan: () => chain() }, GestureDetector: ({ children }: { children: unknown }) => children };
});

import { render, screen } from '@testing-library/react-native';

import { apply } from '@/game';
import { changedWords, whyWords } from '@/components/table/refusalWords';
import { FocusPanel } from '@/components/table/FocusPanel';
import { CardMenu } from '@/components/table/TableSheets';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import { unknownNoteAt } from '@/rules/engine/unknown';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2],
  Riddle: ['Creature — Sphinx', 'Creatures you control juggle at dawn.', ['1', '1'], 2],
};
const game = () => new LiveTable(CARDS, [['Riddle', 'Bear'], ['Riddle']]).put(0, 'Riddle', 'Bear').put(1, 'Riddle').act({ kind: 'start' });
const panel = (g: LiveTable, iid: string) => render(<FocusPanel state={g.t} iid={iid} mySeat={0} locked={false} maxHeight={600} dispatch={() => true} onFocus={() => {}} onMore={() => {}} onCounters={() => {}} notKnown={(x) => !!unknownNoteAt(g.t, x, g.behaviourOf)} />);

it('the panel marks it, yours or another player\'s, and marks no card the engine knows', () => {
  const g = game();
  for (const seat of [0, 1]) { const r = panel(g, g.field('Riddle', seat)[0]); expect(screen.getByText(en.table.card.notKnown)).toBeTruthy(); r.unmount(); }
  panel(g, g.field('Bear')[0]);
  expect(screen.queryByTestId('card-not-known')).toBeNull();
});

it('a face-down one is not marked', () => {
  const g = game();
  const theirs = g.field('Riddle', 1)[0];
  g.t = apply(g.t, { type: 'flip', seat: 1, iid: theirs, faceDown: true });
  panel(g, theirs);
  expect(screen.queryByTestId('card-not-known')).toBeNull();
  // Not even when the caller says so: the panel doesn't know that card.
  render(<FocusPanel state={g.t} iid={theirs} mySeat={0} locked={false} maxHeight={600} dispatch={() => true} onFocus={() => {}} onMore={() => {}} onCounters={() => {}} notKnown={() => true} />);
  expect(screen.queryByTestId('card-not-known')).toBeNull();
});

it('the full menu marks it too', () => {
  const g = game();
  render(<CardMenu state={g.t} iid={g.field('Riddle')[0]} commanderDefIds={new Set()} dispatch={() => true} onClose={() => {}} onCounters={() => {}} onAttachPick={() => {}} notKnown={(x) => !!unknownNoteAt(g.t, x, g.behaviourOf)} />);
  expect(screen.getByText(en.table.card.notKnown)).toBeTruthy();
});

it('the notes about counters that are not put are the app\'s own words', () => {
  expect(changedWords("Bear, Ogre can't have +1/+1 counters put on them (Solemnity)")).toBe('No +1/+1 counters can be put on Bear, Ogre (Solemnity)');
  expect(changedWords("Ana can't get poison counters (Solemnity)")).toBe("Ana can't get poison counters (Solemnity)");
  expect(changedWords("Bear can't have +1/+1 counters put on it (Solemnity): none are moved, they stay on Ogre")).toMatch(/none are moved, they stay on Ogre$/);
  expect(whyWords("Tome: Tome can't have page counters put on it")).toBe("Tome: Tome can't have page counters put on it");
  for (const k of ['countersNotPut', 'countersNotMoved', 'countersNotGot'] as const) expect(es.table.sp[k]).not.toBe(en.table.sp[k]);
  expect(es.table.card.notKnown).not.toBe(en.table.card.notKnown);
});
