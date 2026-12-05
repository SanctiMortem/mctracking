/**
 * Card menus with the rules engine on: for a spell, Cast is the main button and "Play" (onto the
 * battlefield by hand) sits in More; for a land, Play land is the main button and "Put onto
 * battlefield (ignore rules)" is in More. With the engine off, nothing changes.
 */
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-gesture-handler', () => {
  const { ScrollView } = require('react-native');
  return { ScrollView };
});
jest.mock('@/components/table/DragLayer', () => {
  const { Pressable } = require('react-native');
  return {
    DraggableCard: ({ children, iid, onTap }: { children: unknown; iid: string; onTap: (i: string) => void }) =>
      require('react').createElement(Pressable, { testID: `card-${iid}`, onPress: () => onTap(iid) }, children),
    useDrag: () => ({ registerZone: () => {}, measureZone: () => {} }),
  };
});

import { fireEvent, render, screen } from '@testing-library/react-native';

import { HandFan } from '@/components/table/HandFan';
import { CardMenu } from '@/components/table/TableSheets';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
};
const g = new LiveTable(CARDS, [['Bear', 'Forest'], []]);
const bear = g.hand('Bear');
const forest = g.hand('Forest');
const engine = (iid: string) => [iid === forest ? { label: 'Play land', hint: 'your land for the turn', onPress: jest.fn() } : { label: 'Cast', hint: 'onto the stack', onPress: jest.fn() }];
const fan = (sel: string, engineMain?: (iid: string) => { label: string; onPress: () => void } | null) => render(
  <HandFan state={g.t} seat={0} selected={sel} picks={null} locked={false} onSelect={() => {}} onPick={() => {}} onPlay={jest.fn()} engineMain={engineMain} onDiscard={() => {}} onMore={() => {}} onClose={() => {}} />,
);
const menu = (iid: string, withEngine: boolean) => render(
  <CardMenu state={g.t} iid={iid} commanderDefIds={new Set()} dispatch={() => true} onClose={() => {}} onCounters={() => {}} onAttachPick={() => {}} engineActions={withEngine ? engine : undefined} />,
);
const labels = () => screen.getAllByRole('button').map((b) => {
  const texts: string[] = [];
  const walk = (n: unknown) => { if (typeof n === 'string') texts.push(n); else if (n && typeof n === 'object' && 'children' in (n as object)) ((n as { children: unknown[] }).children ?? []).forEach(walk); };
  walk(b);
  return texts.join(' ');
}).filter((x) => x !== '✕');

describe('hand fan', () => {
  it('engine on: Cast is the main button for a spell, no Play', () => {
    const cast = jest.fn();
    fan(bear, () => ({ label: 'Cast', onPress: cast }));
    expect(screen.queryByText('Play')).toBeNull();
    fireEvent.press(screen.getByText('Cast'));
    expect(cast).toHaveBeenCalled();
  });
  it('engine on: Play land for a land', () => {
    fan(forest, () => ({ label: 'Play land', onPress: jest.fn() }));
    expect(screen.getByText('Play land')).toBeTruthy();
    expect(screen.queryByText('Play')).toBeNull();
  });
  it('engine off: Play as before', () => {
    fan(bear);
    expect(screen.getByText('Play')).toBeTruthy();
  });
});

describe('More (the card menu)', () => {
  it('a spell: Cast first; Play (by hand, not cast) further down', () => {
    menu(bear, true);
    const l = labels();
    const cast = l.findIndex((x) => x.startsWith('Cast'));
    const play = l.findIndex((x) => x.startsWith('Play onto the battlefield by hand'));
    expect(cast).toBeGreaterThanOrEqual(0);
    expect(play).toBeGreaterThan(cast);
  });
  it('a land: Play land first; Put onto battlefield (ignore rules) further down', () => {
    menu(forest, true);
    const l = labels();
    const land = l.findIndex((x) => x.startsWith('Play land'));
    const hand = l.findIndex((x) => x.startsWith('Put onto battlefield (ignore rules)'));
    expect(land).toBe(0);
    expect(hand).toBeGreaterThan(land);
  });
  it('engine off: Play is the main action as before', () => {
    menu(bear, false);
    expect(labels()[0]).toMatch(/^Play/);
  });
});
