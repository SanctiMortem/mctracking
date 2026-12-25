/**
 * The Night Card's facts and words. Pure: the screen, the shared picture and
 * the shared text all print what `nightWords` returns, so they cannot differ.
 */
import type { Match, MatchEvent } from '@/db/index';
import { effectiveDurationSeconds } from '@/services/matchDuration';
import type { ParticipationDetail } from '@/services/matches';
import {
  type BiggestHit,
  type NightScoreRow,
  biggestHit,
  nightScore,
  nightWinner,
  tableTime,
} from '@/services/playNight';

export type NightGame = Match & {
  participations: ParticipationDetail[];
  /** null when they could not be loaded. */
  events: MatchEvent[] | null;
};

export type NightFacts = {
  podName: string | null;
  startedAt: string;
  score: NightScoreRow[];
  winner: NightScoreRow | null;
  games: number;
  /** null when a game's events are missing: a sum without its real end could be hours off. */
  seconds: number | null;
  hit: BiggestHit | null;
  artCrop: string | null;
};

/** `games`: the finished games of one night, newest first. */
export function nightFacts(games: readonly NightGame[], startedAt: string, podName: string | null): NightFacts {
  const score = nightScore(games);
  const winner = nightWinner(score);
  const complete = games.every((g) => g.events !== null);

  let seconds = 0;
  for (const g of games) {
    let last: Date | null = null;
    for (const e of g.events ?? []) {
      const at = new Date(e.createdAt);
      if (!e.isUndone && (!last || at > last)) last = at;
    }
    seconds += effectiveDurationSeconds(g.createdAt, g.endedAt, last) ?? 0;
  }

  // The night's winner with the deck they last won with; on a tie, whoever won last.
  const star = games
    .flatMap((g) => g.participations)
    .find((p) => p.result === 'win' && (!winner || p.playerId === winner.playerId));

  return {
    podName,
    startedAt,
    score,
    winner,
    games: games.length,
    seconds: complete ? seconds : null,
    hit: complete ? biggestHit(games.map((g) => ({ participations: g.participations, events: g.events ?? [] }))) : null,
    artCrop: star?.commander.artCrop ?? star?.commander2?.artCrop ?? null,
  };
}

export type NightWords = {
  /** "Thursday Night · 24 Dec" */
  where: string;
  title: string;
  rows: { name: string; wins: number }[];
  stats: { value: string; label: string }[];
  /** The whole card as a message. */
  text: string;
};

type Translate = (key: string, values?: Record<string, string | number>) => string;

export function nightWords(facts: NightFacts, t: Translate, language: string): NightWords {
  const date = new Date(facts.startedAt).toLocaleDateString(language, { day: 'numeric', month: 'short' });
  const where = [facts.podName, date].filter(Boolean).join(' · ');
  const title = facts.winner
    ? t('night.titleWinner', { name: facts.winner.name })
    : facts.score.some((r) => r.wins > 0)
      ? t('night.titleTie')
      : t('night.titleDraws');

  const stats = [{ value: String(facts.games), label: t(facts.games === 1 ? 'night.game' : 'night.games') }];
  if (facts.seconds !== null) stats.push({ value: tableTime(facts.seconds), label: t('night.atTable') });
  if (facts.hit) {
    const { amount, source, target } = facts.hit;
    stats.push({
      value: String(amount),
      label: source ? t('night.hitFrom', { source, target }) : t('night.hitOn', { target }),
    });
  }

  const rows = facts.score.map(({ name, wins }) => ({ name, wins }));
  const text = [
    title,
    where,
    '',
    ...rows.map((r) => `${r.name}: ${t(r.wins === 1 ? 'night.win' : 'night.wins', { n: r.wins })}`),
    '',
    ...stats.map((s) => `${s.value} ${s.label}`),
  ].join('\n');

  return { where, title, rows, stats, text };
}
