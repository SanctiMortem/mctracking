jest.mock('@/components/stats/HighlightMedallion', () => ({ HighlightMedallion: () => null }));
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => true }));

/**
 * The Stats page as a leaderboard (components/stats/LeaderboardParts.tsx, didYouKnow.ts): the podium puts the best
 * first and in the middle; a row is its own bar; the facts are worked out from what the page already has, and none is
 * said without its numbers; no colour identity is drawn.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { factsOf, listFacts } from '@/components/stats/didYouKnow';
import { BoldTiles, ChaseRow, FactCard, FactStrip, Headline, LensSwitch, Medallions, Podium, RaceChart, VsExpectedChart } from '@/components/stats/LeaderboardParts';
import en from '@/locales/en.json';
import es from '@/locales/es.json';

const t = (key: string, o: Record<string, unknown> = {}) => `${key}${Object.keys(o).length ? ` ${JSON.stringify(o)}` : ''}`;
const deck = (id: string, m: number, w: number, streak = 0) => ({ deck: { id, name: `Deck ${id}` }, commanders: [{ id: `c${id}`, name: `Cmd ${id}`, artCrop: null }], total_matches: m, wins: w, win_rate_pct: m ? Math.round((w / m) * 100) : null, current_streak: streak }) as never;
const DECKS = [deck('a', 12, 6, 3), deck('b', 10, 4), deck('c', 14, 5), deck('d', 4, 0), deck('e', 2, 1)];
const V2 = { total_matches: 30, decks: { min_matches: 5, ranked: [], unranked: [] }, commanders: { min_matches: 5, ranked: [], unranked: [] }, players: { min_matches: 3, unranked: [], ranked: [
  { id: 'p1', name: 'Marisol', matches: 21, wins: 9, losses: 11, draws: 1, win_pct: 43, wins_vs_expected: 3.6, rank: 1 },
  { id: 'p2', name: 'Bruno', matches: 9, wins: 1, losses: 8, draws: 0, win_pct: 11, wins_vs_expected: -1.4, rank: 2 },
] } } as never;

describe('did you know', () => {
  it('works facts out of the lists the page already has', () => {
    const facts = listFacts(DECKS, [], { player_rankings: [{ player: { id: 'p1', name: 'Marisol' }, total_matches: 21, wins: 9, win_rate_pct: 43, rank: 1 }] } as never, V2, t);
    const by = Object.fromEntries(facts.map((f) => [f.key, f]));
    expect(by['best-deck']).toMatchObject({ value: '50%', name: 'Deck a', tone: 'gold' });
    expect(by['deck-streak']).toMatchObject({ value: '3', name: 'Deck a', tone: 'good' });
    expect(by['most-played-deck']).toMatchObject({ value: '14', name: 'Deck c' });
    expect(by['winless-deck']).toMatchObject({ value: '0–4', name: 'Deck d', tone: 'bad' });
    expect(by['deck-count']).toMatchObject({ value: '5' });
    expect(by['over-expected']).toMatchObject({ value: '+3.6', name: 'Marisol', tone: 'good' });
    expect(by['under-expected']).toMatchObject({ value: '−1.4', name: 'Bruno', tone: 'bad' });
    expect(by['most-wins']).toMatchObject({ value: '9', name: 'Marisol' });
    // No commander has enough matches: nothing is said about commanders.
    expect(by['best-commander']).toBeUndefined();
  });
  it('says nothing it has no numbers for', () => {
    expect(listFacts([], [], null, null, t)).toEqual([]);
    expect(factsOf(null, [deck('x', 1, 0)], [], null, null, t)).toEqual([]);
  });
  it('has its words in both languages', () => {
    const keys = (o: object, p = ''): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? keys(v as object, `${p}${k}.`) : [`${p}${k}`]));
    expect(keys(es.stats.dyk).sort()).toEqual(keys(en.stats.dyk).sort());
    expect(keys(es.stats.board).sort()).toEqual(keys(en.stats.board).sort());
  });
});

describe('the parts', () => {
  it('the podium: best in the middle with the crown, each one opens its page', () => {
    const onPress = jest.fn();
    render(<Podium onPress={onPress} entries={[{ id: 'a', name: 'Dragons', sub: 'Atarka', pct: 50, record: '6 of 12 won' }, { id: 'b', name: 'Queen', pct: 40, record: '4 of 10 won' }, { id: 'c', name: 'Storm', pct: 36.4, record: '4 of 11 won' }]} />);
    expect(screen.getByText('50%')).toBeTruthy();
    expect(screen.getByText('36%')).toBeTruthy();
    expect(screen.getByText('6 of 12 won')).toBeTruthy();
    fireEvent.press(screen.getByTestId('podium-1'));
    expect(onPress).toHaveBeenCalledWith('a');
    fireEvent.press(screen.getByTestId('podium-3'));
    expect(onPress).toHaveBeenLastCalledWith('c');
  });
  it('a podium with fewer than three stands as it is', () => {
    render(<Podium entries={[{ id: 'a', name: 'Only one', pct: null, record: '0 of 1 won' }]} />);
    expect(screen.getByText('—')).toBeTruthy();
    expect(screen.queryByTestId('podium-2')).toBeNull();
  });
  it('rows, facts, charts and tiles draw what they are given', () => {
    const go = jest.fn(), lens = jest.fn();
    render(<>
      <Headline items={[{ value: '34', label: 'matches' }, { value: '61 h 20 m', label: 'played' }]} />
      <LensSwitch value="decks" onChange={lens} options={[{ key: 'decks', label: 'Decks' }, { key: 'players', label: 'Players' }]} />
      <ChaseRow rank={4} name="Slow Burn" sub="Balefire Dragon" pct={33} record="3 of 9 won" onPress={go} />
      <FactCard label="Did you know" fact={{ key: 'f', value: '31', name: 'Iker', text: 'dealt it in one hit.', tone: 'plain' }} />
      <FactStrip facts={[{ key: 'g', value: '0–4', name: 'Mono-Red', text: 'is still looking for its first win.', tone: 'bad' }]} />
      <RaceChart title="The race" note="win rate" rows={[{ key: 'a', label: 'Dragons', pct: 50 }, { key: 'b', label: 'Queen', pct: 40 }]} />
      <VsExpectedChart title="Wins vs expected" note="green: more" rows={[{ key: 'p1', name: 'Marisol', n: 3.6 }, { key: 'p2', name: 'Bruno', n: -1.4 }]} />
      <Medallions players={[{ id: 'p1', name: 'Marisol', pct: 43, rank: 1 }]} />
      <BoldTiles tiles={[{ key: 'leaderboards', gold: true, title: 'Leaderboards', sub: '17 boards', onPress: go }]} />
    </>);
    fireEvent.press(screen.getByTestId('lens-players'));
    expect(lens).toHaveBeenCalledWith('players');
    fireEvent.press(screen.getByTestId('chase-row'));
    fireEvent.press(screen.getByTestId('tile-leaderboards'));
    expect(go).toHaveBeenCalledTimes(2);
    expect(screen.getByText('+3.6')).toBeTruthy();
    expect(screen.getByText('−1.4')).toBeTruthy();
    expect(screen.getByText('0–4')).toBeTruthy();
    expect(screen.getByText('61 h 20 m')).toBeTruthy();
  });
  it('one bar is no race, one player no chart', () => {
    render(<><RaceChart title="r" note="" rows={[{ key: 'a', label: 'A', pct: 50 }]} /><VsExpectedChart title="v" note="" rows={[]} /></>);
    expect(screen.queryByTestId('race-chart')).toBeNull();
    expect(screen.queryByTestId('vs-chart')).toBeNull();
  });
});
