/**
 * Where the "Did you know" facts sit on the Stats page (the owner's pick of 2026-12-29, "the facts #1 look good"): each
 * group under what it talks about, one card across the page: deck facts under the podium, player facts between the players
 * and their graph, facts about the games before the last tiles. Not one card and a row of leftovers, as it was.
 */
import type { ReactNode } from 'react';

jest.mock('@/components/stats/HighlightMedallion', () => ({ HighlightMedallion: () => null }));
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
jest.mock('@/hooks/useStatsHighlights', () => {
  const data = { total_matches: 34, total_players: 6, total_play_time_seconds: 220800, total_life_lost_pod: 512, longest_match_seconds: 11520, most_active_player: { player: { id: 'p2', name: 'Player 2' }, value: 23 } };
  return { useStatsHighlights: () => ({ data }) };
});
jest.mock('@/hooks/useStatsV2', () => {
  const ranked = Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, name: `Player ${i}`, matches: 20, wins: 9 - i, win_pct: 45 - i, wins_vs_expected: 2 - i, rank: i + 1 }));
  const v2 = { decks: { min_matches: 5, ranked: [], unranked: [] }, commanders: { min_matches: 5, ranked: [], unranked: [] }, players: { min_matches: 3, ranked, unranked: [] } };
  return { fullGlobalStatsPath: () => '', useNewStatsEnabled: () => true, useRankingsV2: () => ({ data: v2 }), useStatsV2: () => ({ data: null }) };
});

import { fireEvent, render, screen } from '@testing-library/react-native';

import StatsScreen from '@/app/(tabs)/stats';

interface Node { props?: { testID?: string }; children?: (Node | string)[] | null }
/** Every testID on the page, top to bottom. */
function order(): string[] {
  const out: string[] = [];
  const walk = (n: Node | string | null) => { if (!n || typeof n === 'string') return; if (n.props?.testID) out.push(n.props.testID); (n.children ?? []).forEach(walk); };
  const tree = screen.toJSON() as Node | Node[] | null;
  (Array.isArray(tree) ? tree : [tree]).forEach(walk);
  return out;
}
const PLACES = ['stats-podium', 'fact-pager-decks', 'chase-row', 'race-chart', 'player-medallions', 'fact-pager-players', 'vs-chart', 'fact-pager-games', 'tile-leaderboards'];
const placed = () => { const all = order(); return PLACES.map((id) => all.indexOf(id)); };

test('each group of facts sits under what it talks about', () => {
  render(<StatsScreen />);
  const at = placed();
  expect(at.every((i) => i >= 0)).toBe(true);
  expect(at).toEqual([...at].sort((a, b) => a - b));
  // The old row of leftovers is gone, and no fact stands anywhere else.
  expect(screen.queryByTestId('fact-strip')).toBeNull();
  expect(order().filter((id) => /^fact-pager-(decks|players|games)$/.test(id))).toEqual(['fact-pager-decks', 'fact-pager-players', 'fact-pager-games']);
});

test('a group shows one fact and counts the others; the facts in it are about that thing', () => {
  render(<StatsScreen />);
  // Decks: the best deck leads (mock words: the key and its numbers).
  expect(screen.getByTestId('fact-pager-decks-count').props.children).toMatch(/^1 \/ \d+$/);
  const cards = screen.getAllByTestId('fact-card').map((c) => c.props.accessibilityLabel as string);
  expect(cards).toHaveLength(3);
  expect(cards[0]).toContain('stats.dyk.bestDeck');
  expect(cards[1]).toMatch(/stats\.dyk\.(overExpected|mostWins|mostActive)/);
  expect(cards[2]).toMatch(/stats\.dyk\.(totalMatches|playTime|totalLifeLost|longestMatch)/);
});

test('with the players in the list above, their facts still sit by their graph', () => {
  render(<StatsScreen />);
  fireEvent.press(screen.getByTestId('lens-players'));
  const all = order();
  expect(all.indexOf('player-medallions')).toBe(-1); // the podium is the players now
  const at = ['stats-podium', 'fact-pager-decks', 'race-chart', 'fact-pager-players', 'vs-chart', 'fact-pager-games', 'tile-leaderboards'].map((id) => all.indexOf(id));
  expect(at.every((i) => i >= 0)).toBe(true);
  expect(at).toEqual([...at].sort((a, b) => a - b));
});
