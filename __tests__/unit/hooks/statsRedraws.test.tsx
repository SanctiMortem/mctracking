/**
 * What the Stats page draws again (docs/PERFORMANCE.md): switching between decks, players and commanders draws the
 * podium's words and pictures and the list under it, not its metal, the facts and the charts, which are the same in all three.
 */
import { drawn } from '../../helpers/renders';

import type { ReactNode } from 'react';

const mockFacts = jest.fn();
jest.mock('@/components/stats/didYouKnow', () => { const real = jest.requireActual('@/components/stats/didYouKnow'); return { ...real, factsOf: (...a: unknown[]) => { mockFacts(); return real.factsOf(...a); } }; });
jest.mock('@/components/stats/HighlightMedallion', () => ({ HighlightMedallion: () => null }));
jest.mock('@/components/stats/PodHighlightsCarousel', () => ({ highlightsOf: () => [] }));
jest.mock('@/components/ui/ShineSweep', () => ({ ShineSweep: () => null }));
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: ReactNode }) => children, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
const mockRouter = { push: jest.fn() };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
const mockT = (k: string, o?: Record<string, unknown>) => (o ? `${k} ${JSON.stringify(o)}` : k);
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockT }), initReactI18next: { type: '3rdParty', init: () => {} } }));
jest.mock('@/hooks/useGroups', () => { const groups: unknown[] = []; return { useGroups: () => ({ groups }) }; });
jest.mock('@/hooks/useResponsive', () => ({ useResponsive: () => ({ contentPadding: 16, contentMaxWidth: undefined }) }));
jest.mock('@/hooks/useGlobalStats', () => {
  const commander = (i: number) => ({ id: `c${i}`, name: `Commander ${i}`, artCrop: null });
  const data = {
    total_matches: 34, top_player_decks: [],
    top_decks: Array.from({ length: 10 }, (_, i) => ({ deck: { id: `d${i}`, name: `Deck ${i}` }, commanders: [commander(i)], total_matches: 12 - i, wins: 6, win_rate_pct: 60 - i, current_streak: i })),
    top_commanders: Array.from({ length: 10 }, (_, i) => ({ commander: commander(i), total_matches: 12 - i, wins: 6, win_rate_pct: 60 - i })),
    player_rankings: Array.from({ length: 6 }, (_, i) => ({ player: { id: `p${i}`, name: `Player ${i}` }, total_matches: 20, wins: 9 - i, win_rate_pct: 45 - i, rank: i + 1 })),
  };
  return { useGlobalStats: () => ({ data, loading: false, error: null, refresh: () => {} }) };
});
jest.mock('@/hooks/useStatsHighlights', () => ({ useStatsHighlights: () => ({ data: null }) }));
jest.mock('@/hooks/useStatsV2', () => {
  const ranked = Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, name: `Player ${i}`, matches: 20, wins: 9 - i, win_pct: 45 - i, wins_vs_expected: 2 - i, rank: i + 1 }));
  const v2 = { decks: { min_matches: 5, ranked: [], unranked: [] }, commanders: { min_matches: 5, ranked: [], unranked: [] }, players: { min_matches: 3, ranked, unranked: [] } };
  return { fullGlobalStatsPath: () => '', useNewStatsEnabled: () => true, useRankingsV2: () => ({ data: v2 }), useStatsV2: () => ({ data: null }) };
});

import { fireEvent, render, screen } from '@testing-library/react-native';

import StatsScreen from '@/app/(tabs)/stats';
import { Podium } from '@/components/stats/LeaderboardParts';

test('switching the list draws neither the facts, the charts nor the podium\'s metal again', () => {
  const open = drawn(() => { render(<StatsScreen />); });
  if (process.env.SHOW) process.stdout.write(`at open ${open.total} drawn: ${JSON.stringify(open.by)}\n`);
  expect(screen.getByTestId('fact-pager-decks')).toBeTruthy();
  expect(screen.getByTestId('race-chart')).toBeTruthy();
  expect(screen.getByTestId('vs-chart')).toBeTruthy();
  mockFacts.mockClear();
  const did = drawn(() => { fireEvent.press(screen.getByTestId('lens-players')); });
  expect(screen.getByTestId('podium-1').props.accessibilityLabel).toContain('Player 0');
  if (process.env.SHOW) process.stdout.write(`facts worked out ${mockFacts.mock.calls.length}, ${did.total} drawn: ${JSON.stringify(did.by)}\n`);
  if (process.env.SHOW) return;
  expect(mockFacts).not.toHaveBeenCalled();
  expect(did.total).toBeLessThanOrEqual(169);
  // (The podium's metal follows the place, not who stands there.)
  for (const part of ['Crown', 'FrameMetal', 'StepMetal', 'Svg', 'LinearGradient', 'FactCard', 'FactPager', 'RaceChart', 'RaceBar', 'VsExpectedChart', 'VsColumn']) expect([part, did.of(part)]).toEqual([part, 0]);
});

test('another three on the podium (another pod, another list): the names are drawn again, none of the metal', () => {
  const three = (who: string) => [1, 2, 3].map((i) => ({ id: `${who}${i}`, name: `${who} ${i}`, pct: 50 - i, record: '6 of 12 won' }));
  const h = render(<Podium entries={three('Deck')} />);
  const did = drawn(() => { h.rerender(<Podium entries={three('Player')} />); });
  expect(screen.getByText('Player 1')).toBeTruthy();
  for (const part of ['Crown', 'FrameMetal', 'StepMetal', 'Svg', 'LinearGradient']) expect([part, did.of(part)]).toEqual([part, 0]);
});
