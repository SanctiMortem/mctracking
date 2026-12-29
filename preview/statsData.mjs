/** PREVIEW ONLY. A made-up pod for the Stats page: the one of the design board (docs/design/stats-metal/board.html), so the two can be laid side by side. */
import fs from 'node:fs';
const cards = JSON.parse(fs.readFileSync('preview/cards.json', 'utf8'));
// (Pictures are stand-ins: cards the preview already has, not these commanders' own.)
const ART = ['Colossal Dreadmaw', 'Hill Giant', 'Goblin', 'Lightning Bolt', 'Boggart Brute', 'Vampire Nighthawk', 'Craw Wurm', 'Centaur Courser'].map((n) => cards[n].small.replace('/small/', '/art_crop/'));
const DECKS = [['Dragons of Tarkir', 'Atarka, World Render', 12, 6, 3], ['Queen of Embers', 'Lathliss, Dragon Queen', 10, 4, 0], ['Treasure Storm', 'Goldspan Dragon', 11, 4, 1], ['Slow Burn', 'Balefire Dragon', 9, 3, 0], ['Party Tricks', 'Celebrant', 6, 2, 0], ['Night Shift', 'Shinobi', 7, 2, 0], ['The Hoard', 'Hoarding Dragon', 8, 2, 0], ['Satyr Rush', 'Fanatic of Xenagos', 5, 1, 0], ['Elves at Dawn', 'Ezuri, Renegade Leader', 6, 1, 0], ['Mono-Red Again', 'Krenko, Mob Boss', 3, 0, 0], ...Array.from({ length: 27 }, (_, i) => [`Deck ${i + 11}`, `Commander ${i + 11}`, 1 + (i % 2), i % 3 ? 0 : 1, 0])];
const PLAYERS = [['Marisol', 21, 9, 3.6], ['Iker', 18, 7, 2.4], ['Dani', 23, 7, 1.1], ['Renata', 17, 5, 0.4], ['Tomás', 19, 5, 0.1], ['Octavio', 16, 4, -0.1], ['Lucía', 16, 3, -1.2], ['Bruno', 18, 2, -1.4], ['Paula', 2, 0, -0.5]];
const pct = (w, m) => Math.round((w / m) * 1000) / 10;
const player = (n) => ({ id: `p${PLAYERS.findIndex((p) => p[0] === n)}`, name: n });
const commander = (i) => ({ id: `c${i}`, name: DECKS[i][1], artCrop: i < 10 ? ART[i % 8] : null });
const deckRows = DECKS.map(([name, , m, w, s], i) => ({ deck: { id: `d${i}`, name }, commanders: [commander(i)], total_matches: m, wins: w, win_rate_pct: pct(w, m), current_streak: s }));
const cmdRows = DECKS.map(([, , m, w], i) => ({ commander: commander(i), total_matches: m, wins: w, win_rate_pct: pct(w, m) }));
const list = (rows, min) => { const e = rows.map(([id, name, m, w, x]) => ({ id, name, matches: m, wins: w, losses: m - w, draws: 0, win_pct: pct(w, m), wins_vs_expected: x, rank: null })), by = (a, b) => b.win_pct - a.win_pct; return { min_matches: min, ranked: e.filter((r) => r.matches >= min).sort(by).map((r, i) => ({ ...r, rank: i + 1 })), unranked: e.filter((r) => r.matches < min) }; };
const FULL = {
  total_matches: 34, total_players: 9, most_active_player: { player: player('Dani'), value: 23 }, top_winner: { player: player('Marisol'), value: 43, wins: 9, total: 21 }, total_play_time_seconds: 220800,
  most_infect_wins: { player: player('Lucía'), wins: 2 }, most_combo_wins: { player: player('Dani'), wins: 5 }, biggest_hit: { damage: 31, dealer_player: player('Iker'), dealer_deck: null, dealer_commander: { id: 'c1', name: 'Lathliss, Dragon Queen' }, receiver_player: player('Bruno') },
  highest_total_healed: { player: player('Renata'), value: 148, healed: 148 }, total_life_lost_pod: 512, largest_life_swing_in_turn: { player: player('Marisol'), swing: -44, turn: 9 }, longest_match_seconds: 11520, avg_violent_turn: 5.4, avg_turn_time_seconds: 168, current_loss_streak: { player: player('Bruno'), streak: 6 },
};
const ONE = { ...Object.fromEntries(Object.keys(FULL).map((k) => [k, typeof FULL[k] === 'number' ? 0 : null])), total_matches: 34, total_players: 9 };
/** What each address answers. kind: full | none (no pod highlights at all) | one (the games have a single fact). */
export function answers(kind) {
  const rankings = [...PLAYERS].sort((a, b) => pct(b[2], b[1]) - pct(a[2], a[1])).map(([n, m, w], i) => ({ player: player(n), total_matches: m, wins: w, win_rate_pct: pct(w, m), rank: i + 1 }));
  const mine = { total_matches: 34, total_players: 9, player_rankings: rankings, top_player_deck: null, top_player_decks: [['Marisol', 0], ['Iker', 1], ['Renata', 2]].map(([n, i]) => ({ playerId: player(n).id, deck: deckRows[i].deck, commanders: deckRows[i].commanders, total_matches: DECKS[i][2] })) };
  return {
    '/api/stats/global': { ...mine, top_decks: deckRows.slice(0, 5), top_commanders: cmdRows.slice(0, 5) },
    '/api/stats/global?limit=all': { ...mine, top_decks: deckRows, top_commanders: cmdRows },
    '/api/stats/pod-highlights': kind === 'full' ? FULL : kind === 'one' ? ONE : null,
    '/api/stats/v2/rankings': { total_matches: 34, players: list(PLAYERS.map(([n, m, w, x]) => [player(n).id, n, m, w, x]), 3), decks: list(DECKS.map(([n, , m, w], i) => [`d${i}`, n, m, w, 0]), 5), commanders: list(DECKS.map(([, c, m, w], i) => [`c${i}`, c, m, w, 0]), 5) },
    '/api/groups': [{ group: { id: 'g1', name: 'Friday Dragons' }, role: 'owner' }, { group: { id: 'g2', name: 'Work pod' }, role: 'member' }],
  };
}
