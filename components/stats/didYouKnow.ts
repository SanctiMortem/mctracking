/**
 * "Did you know": the short facts of the Stats page (the owner's pick of 2026-12-27: the podium, with the old carousel's
 * highlights as facts between the sections, "and not only those 14.. find more").
 *
 * Every fact is worked out from what the page already loads (pod highlights, the global stats, the v2 rankings): no
 * request is made for them. A fact is a big value and one sentence; a fact whose numbers are not there is left out.
 */
import type { GlobalStats, PodHighlights, TopCommander, TopDeck } from '@/services/stats';
import type { RankingsV2 } from '@/services/stats2/contract';

import { highlightsOf } from './PodHighlightsCarousel';

export interface Fact {
  key: string;
  /** The number, big. */
  value: string;
  /** One sentence; `name` (a player, a deck, a commander) is set apart in it. */
  text: string;
  name?: string;
  /** What it is about, for its colour. */
  tone: 'gold' | 'good' | 'bad' | 'plain';
}

type T = (key: string, opts?: Record<string, unknown>) => string;
const pct = (n: number | null | undefined) => (typeof n === 'number' ? Math.round(n) : null);
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(Math.round(n * 10) / 10)}`;

/** Facts from the decks, commanders and players lists (`decks`/`commanders`: every one the page has, not just the top five). */
export function listFacts(decks: TopDeck[], commanders: TopCommander[], global: GlobalStats | null | undefined, v2: RankingsV2 | null | undefined, t: T): Fact[] {
  const out: Fact[] = [];
  const minDeck = v2?.decks.min_matches ?? 5;
  const ranked = decks.filter((d) => d.total_matches >= minDeck && typeof d.win_rate_pct === 'number');

  const best = [...ranked].sort((a, b) => (b.win_rate_pct ?? 0) - (a.win_rate_pct ?? 0) || b.total_matches - a.total_matches)[0];
  if (best) out.push({ key: 'best-deck', value: `${pct(best.win_rate_pct)}%`, name: best.deck.name, text: t('stats.dyk.bestDeck', { wins: best.wins, matches: best.total_matches }), tone: 'gold' });

  const hot = [...decks].sort((a, b) => b.current_streak - a.current_streak)[0];
  if (hot && hot.current_streak >= 2) out.push({ key: 'deck-streak', value: `${hot.current_streak}`, name: hot.deck.name, text: t('stats.dyk.deckStreak', { count: hot.current_streak }), tone: 'good' });

  const busiest = [...decks].sort((a, b) => b.total_matches - a.total_matches)[0];
  if (busiest && busiest.total_matches >= 3 && busiest.deck.id !== best?.deck.id) out.push({ key: 'most-played-deck', value: `${busiest.total_matches}`, name: busiest.deck.name, text: t('stats.dyk.mostPlayedDeck'), tone: 'plain' });

  const winless = [...decks].filter((d) => d.wins === 0 && d.total_matches >= 3).sort((a, b) => b.total_matches - a.total_matches)[0];
  if (winless) out.push({ key: 'winless-deck', value: `0–${winless.total_matches}`, name: winless.deck.name, text: t('stats.dyk.winlessDeck'), tone: 'bad' });

  if (ranked.length >= 2) {
    const [a, b] = [...ranked].sort((x, y) => (y.win_rate_pct ?? 0) - (x.win_rate_pct ?? 0));
    const gap = Math.round((a.win_rate_pct ?? 0) - (b.win_rate_pct ?? 0));
    if (gap >= 0 && gap <= 5) out.push({ key: 'tight-race', value: `${gap}`, text: t('stats.dyk.tightRace', { a: a.deck.name, b: b.deck.name, count: gap }), tone: 'gold' });
  }

  if (decks.length >= 4) out.push({ key: 'deck-count', value: `${decks.length}`, text: t('stats.dyk.deckCount', { ranked: ranked.length, min: minDeck }), tone: 'plain' });

  const minCmd = v2?.commanders.min_matches ?? 5;
  const cmd = commanders.filter((c) => c.total_matches >= minCmd && typeof c.win_rate_pct === 'number').sort((a, b) => (b.win_rate_pct ?? 0) - (a.win_rate_pct ?? 0))[0];
  if (cmd) out.push({ key: 'best-commander', value: `${pct(cmd.win_rate_pct)}%`, name: cmd.commander.name, text: t('stats.dyk.bestCommander', { matches: cmd.total_matches }), tone: 'gold' });
  const loved = [...commanders].sort((a, b) => b.total_matches - a.total_matches)[0];
  if (loved && loved.total_matches >= 3 && loved.commander.id !== cmd?.commander.id) out.push({ key: 'most-played-commander', value: `${loved.total_matches}`, name: loved.commander.name, text: t('stats.dyk.mostPlayedCommander'), tone: 'plain' });

  const players = v2?.players.ranked ?? [];
  const over = [...players].filter((p) => typeof p.wins_vs_expected === 'number').sort((a, b) => (b.wins_vs_expected ?? 0) - (a.wins_vs_expected ?? 0));
  if (over[0] && (over[0].wins_vs_expected ?? 0) >= 0.5) out.push({ key: 'over-expected', value: signed(over[0].wins_vs_expected!), name: over[0].name, text: t('stats.dyk.overExpected'), tone: 'good' });
  const under = over[over.length - 1];
  if (under && under !== over[0] && (under.wins_vs_expected ?? 0) <= -0.5) out.push({ key: 'under-expected', value: signed(under.wins_vs_expected!), name: under.name, text: t('stats.dyk.underExpected'), tone: 'bad' });

  const winner = [...(global?.player_rankings ?? [])].sort((a, b) => b.wins - a.wins)[0];
  if (winner && winner.wins >= 2) out.push({ key: 'most-wins', value: `${winner.wins}`, name: winner.player.name, text: t('stats.dyk.mostWins', { matches: winner.total_matches }), tone: 'gold' });

  return out;
}

/** All the facts, the old highlights and the new ones, mixed so the page never shows two of a kind in a row. */
export function factsOf(highlights: PodHighlights | null | undefined, decks: TopDeck[], commanders: TopCommander[], global: GlobalStats | null | undefined, v2: RankingsV2 | null | undefined, t: T): Fact[] {
  const old: Fact[] = highlightsOf(highlights, t).map((h) => ({
    key: h.key,
    value: h.valueUnit ? `${h.value} ${h.valueUnit.toLowerCase()}` : h.value,
    name: h.secondaryName,
    text: [h.title, h.secondaryRest].filter(Boolean).join(' · '),
    tone: 'plain' as const,
  }));
  const fresh = listFacts(decks, commanders, global, v2, t);
  const out: Fact[] = [];
  for (let i = 0; i < Math.max(old.length, fresh.length); i++) { if (fresh[i]) out.push(fresh[i]); if (old[i]) out.push(old[i]); }
  return out;
}
