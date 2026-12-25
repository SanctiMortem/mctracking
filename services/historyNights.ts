/** The history list: loaded matches as nights, and nights as rows for a FlatList. Pure functions. */
import type { MatchSummary } from '@/services/matches';
import { type NightScoreRow, groupIntoNights, nightScore } from '@/services/playNight';

export type HistoryNight = {
  key: string;
  groupId: string | null;
  startedAt: string;
  matches: MatchSummary[];
  /** 'all' = every game of the night is here; 'more' = older pages may hold more; 'some' = a filter left games out. */
  counted: 'all' | 'more' | 'some';
  /** Who won how many, only for whole nights of two games or more. */
  score: NightScoreRow[];
  /** A finished match to open the Night Card with; null when every game was abandoned. */
  openWith: string | null;
};

export type HistoryRow =
  | { kind: 'night'; key: string; night: HistoryNight }
  | { kind: 'games'; key: string; games: { summary: MatchSummary; number: number | null }[] };

export function historyNights(
  matches: readonly MatchSummary[],
  { hasMore, partial }: { hasMore: boolean; partial: boolean },
): HistoryNight[] {
  const nights = groupIntoNights(
    matches.map((summary) => ({
      id: summary.match.id,
      groupId: summary.match.groupId,
      createdAt: summary.match.createdAt,
      endedAt: summary.match.endedAt,
      summary,
    })),
  );
  return nights.map((night, i) => {
    const played = night.matches.map((m) => m.summary);
    // The oldest night on screen can go on in the next page.
    const counted = partial ? 'some' : hasMore && i === nights.length - 1 ? 'more' : 'all';
    return {
      key: night.key,
      groupId: night.groupId,
      startedAt: night.startedAt,
      matches: played,
      counted,
      score: counted === 'all' && played.length > 1 ? nightScore(played).filter((s) => s.wins > 0) : [],
      openWith: played.find((m) => m.match.status === 'completed')?.match.id ?? null,
    };
  });
}

export function historyRows(nights: readonly HistoryNight[], columns: number): HistoryRow[] {
  return nights.flatMap((night): HistoryRow[] => {
    const total = night.matches.length;
    const numbered = night.counted === 'all' && total > 1;
    const games = night.matches.map((summary, i) => ({ summary, number: numbered ? total - i : null }));
    const rows: HistoryRow[] = [{ kind: 'night', key: `night:${night.key}`, night }];
    for (let i = 0; i < games.length; i += columns) {
      rows.push({ kind: 'games', key: games[i].summary.match.id, games: games.slice(i, i + columns) });
    }
    return rows;
  });
}
