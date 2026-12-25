/**
 * Words and rules of the match history: dates, who won, who may delete. Pure functions, shared by the
 * list, the match page and (the last day of the date filter) the server.
 */
import type { TFunction } from 'i18next';

import type { MatchSummary } from '@/services/matches';

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Upper bound of the date filter: a plain day counts to its last moment, a full time is used as it is. */
export function dateToBound(value: string): Date {
  return new Date(DAY.test(value) ? `${value}T23:59:59.999Z` : value);
}

/** The first or last moment of a typed day on this phone's clock; null while it is not a real date yet. */
export function localDayBound(value: string | undefined, edge: 'start' | 'end'): string | null {
  const m = DAY.exec(value?.trim() ?? '');
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  const date = edge === 'start' ? new Date(y, mo, d) : new Date(y, mo, d, 23, 59, 59, 999);
  return date.getMonth() === mo && date.getDate() === d ? date.toISOString() : null;
}

/** "2026-12-01": what the "This month" chip puts in the date filter. */
export function monthStart(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
}

/** "Today", "Yesterday", "Fri, Dec 18"; with the year when it is not this one. */
export function dayLabel(value: string | Date, t: TFunction, language: string, now: Date = new Date()): string {
  const date = new Date(value);
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(date)) / 86_400_000);
  if (days === 0) return t('nights.today');
  if (days === 1) return t('nights.yesterday');
  const label = date.toLocaleDateString(language, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' as const }),
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** The server's rule (services/matches canManageMatch): its creator, or a member of its pod. Not while it is open. */
export function mayDeleteMatch(
  match: { status: string; createdBy: string; groupId: string | null },
  userId: string | null | undefined,
  myGroupIds: readonly string[],
): boolean {
  if (match.status === 'in_progress') return false;
  return (!!userId && match.createdBy === userId) || (!!match.groupId && myGroupIds.includes(match.groupId));
}

type Played = Pick<MatchSummary, 'result' | 'participations'> & { match: { status: string } };

export type Headline = {
  kind: 'you' | 'other' | 'draw' | 'abandoned' | 'open';
  winner: MatchSummary['participations'][number] | null;
};

export function headlineOf({ match, result, participations }: Played, myPlayerId: string | null | undefined): Headline {
  if (match.status === 'abandoned') return { kind: 'abandoned', winner: null };
  if (result?.isDraw) return { kind: 'draw', winner: null };
  const winner = participations.find((p) => p.id === result?.winnerParticipationId) ?? null;
  if (!winner) return { kind: 'open', winner: null };
  return { kind: myPlayerId && winner.playerId === myPlayerId ? 'you' : 'other', winner };
}

/** "You won", "Ana won", "Draw", "Abandoned". */
export function headlineText(h: Headline, t: TFunction): string {
  return h.kind === 'other' ? t('nights.won', { name: h.winner!.player.name }) : t(`nights.headline.${h.kind}`);
}

/** The line at the card's edge: gold for my win, silver for my loss, dim when it is neither. */
export function edgeTone(h: Headline, participations: Played['participations'], myPlayerId: string | null | undefined): 'won' | 'lost' | 'none' {
  if (h.kind === 'you') return 'won';
  if (h.kind === 'other' && !!myPlayerId && participations.some((p) => p.playerId === myPlayerId)) return 'lost';
  return 'none';
}
