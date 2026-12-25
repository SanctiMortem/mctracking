/** The chart, the history card and its edge line, rendered in both themes. */
const ctx = { theme: null as unknown, goldShine: 'off' as string };
jest.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ctx }));
jest.mock('@/components/ui/ShineSweep', () => ({ ShineSweep: () => null }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('@clerk/clerk-expo', () => ({ useAuth: () => ({ getToken: jest.fn() }) }));
jest.mock('@/contexts/AccountPlayerContext', () => ({ useAccountPlayer: () => ({ accountPlayer: { id: 'me' } }) }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
const mockPush = jest.fn();

import { act, fireEvent, render } from '@testing-library/react-native';

import { MatchCard } from '@/components/match/MatchCard';
import { ParticipantResultRow } from '@/components/match/ParticipantResultRow';
import { LifeChart } from '@/components/match/story/LifeChart';
import { ResultEdge } from '@/components/ui/ResultEdge';
import i18n from '@/services/i18n';
import { buildStory } from '@/services/matchStory';
import { dragonfireHoard, justiceOfTheLight } from '@/styles/themes';

const seat = (id: string, name: string, lifeTotal: number, result = 'lose') => ({
  id, matchId: 'm', playerId: id, deckId: `d-${id}`, result, lifeTotal, poisonCounters: 3, commanderDamage: {}, createdAt: new Date(),
  player: { id, name }, deck: { id: `d-${id}`, name: `Deck ${name}` },
  commander: { id: `c-${id}`, name: `Cmd ${name}`, colorIdentity: ['W'], artCrop: null, isPartner: false }, commander2: null,
}) as never;

beforeAll(() => i18n.changeLanguage('en'));
beforeEach(() => { ctx.theme = justiceOfTheLight; ctx.goldShine = 'off'; mockPush.mockClear(); });

describe.each([['Justice', justiceOfTheLight], ['Dragonfire', dragonfireHoard]])('%s', (_n, theme) => {
  it('ResultEdge glows for a win and a loss whatever gold look is chosen, and never for a match that is not yours', () => {
    ctx.theme = theme;
    const drawn = (tone: 'won' | 'lost' | 'none', shine: string) => {
      ctx.goldShine = shine;
      return JSON.stringify(render(<ResultEdge tone={tone} />).toJSON()).includes('RNSVG');
    };
    expect([drawn('won', 'feathered'), drawn('lost', 'feathered'), drawn('none', 'feathered')]).toEqual([true, true, false]);
    expect([drawn('won', 'off'), drawn('lost', 'band')]).toEqual([true, true]);
  });
});

it('the chart reads out a moment, and the arrows move through them', () => {
  const t0 = new Date('2026-12-24T20:00:00Z');
  const e = (id: string, min: number, participationId: string, eventType: string, delta: number) =>
    ({ id, participationId, eventType, delta, commanderIdSource: null, isUndone: false, createdAt: new Date(t0.getTime() + min * 60_000) });
  const story = buildStory({
    createdAt: t0, seconds: 1800, winnerId: 'me', seats: [seat('me', 'Marco', 35), seat('ana', 'Ana', 0)],
    events: [e('1', 5, 'me', 'life_change', -5), e('2', 9, 'ana', 'life_change', -40), e('3', 9, 'ana', 'player_died', 0)],
  });
  if (story.status !== 'ok') throw new Error();
  const ui = render(<LifeChart story={story} winnerId="me" />);
  expect(ui.getByText(/Ana is out/)).toBeTruthy();
  fireEvent.press(ui.getByLabelText('Previous moment'));
  expect(ui.getByText(/Ana −40 \(40 → 0\)/)).toBeTruthy();
  fireEvent.press(ui.getByLabelText('Previous moment'));
  expect(ui.getByText(/Marco −5 \(40 → 35\)/)).toBeTruthy();
});

it('the chart draws once it knows its width, and a touch picks the closest moment', () => {
  const t0 = new Date('2026-12-24T20:00:00Z');
  const events = [[5, -5], [25, -20]].map(([min, delta], i) => ({
    id: `${i}`, participationId: 'me', eventType: 'life_change', delta, commanderIdSource: null, isUndone: false, createdAt: new Date(t0.getTime() + min * 60_000),
  }));
  const story = buildStory({ createdAt: t0, seconds: 1800, seats: [seat('me', 'Marco', 15), seat('ana', 'Ana', 40)], events });
  if (story.status !== 'ok') throw new Error();
  const ui = render(<LifeChart story={story} winnerId={null} />);
  const plot = ui.UNSAFE_getAllByProps({}).find((n) => n.props.onLayout)!;
  fireEvent(plot, 'layout', { nativeEvent: { layout: { width: 260, height: 246 } } });
  expect(ui.getByText('Marco')).toBeTruthy();
  const touch = ui.getByLabelText('How the game went');
  fireEvent(touch, 'responderRelease', { nativeEvent: { locationX: 40, locationY: 40 } });
  expect(ui.getByText(/Marco −5/)).toBeTruthy();
});

it('the card says whose win it was, in the app\'s language', async () => {
  const summary = (winner: string) => ({
    match: { id: 'm', status: 'completed', groupId: null, createdBy: 'u', createdAt: new Date(2026, 0, 2, 20), endedAt: new Date(2026, 0, 2, 21) },
    participations: [seat('me', 'Marco', 0), seat('ana', 'Ana', 9), seat('sofia', 'Sofía', 0)],
    result: { isDraw: false, winnerParticipationId: winner, winCondition: 'combat_damage' },
  }) as never;
  const lost = render(<MatchCard summary={summary('ana')} onPress={jest.fn()} />);
  expect(lost.getByText('Ana won')).toBeTruthy();
  expect(lost.getByText(/combat · with Sofía/)).toBeTruthy();
  expect(render(<MatchCard summary={summary('me')} onPress={jest.fn()} gameNumber={2} showDate={false} />).getByText('You won')).toBeTruthy();
  await act(async () => void (await i18n.changeLanguage('es')));
  expect(render(<MatchCard summary={summary('ana')} onPress={jest.fn()} />).getByText('Ganó Ana')).toBeTruthy();
  await act(async () => void (await i18n.changeLanguage('en')));
});

it('the player row: player and deck are separate targets; the results screen keeps its old words', () => {
  const p = seat('ana', 'Ana', -4);
  const row = render(
    <ParticipantResultRow participation={p} isWinner={false} final={{ result: 'Lost', life: '−4', poison: 3, commanderDamage: [{ name: 'Krenko', amount: 12 }] }} />,
  );
  expect(row.getByText('♥ −4')).toBeTruthy();
  expect(row.getByText('3 poison')).toBeTruthy();
  expect(row.getByText('⚔ 12 Krenko')).toBeTruthy();
  fireEvent.press(row.getByLabelText(/^Ana, Lost/));
  fireEvent.press(row.getByLabelText('Cmd Ana, Deck Ana'));
  expect(mockPush.mock.calls).toEqual([['/players/ana'], ['/decks/d-ana']]);
  const results = render(<ParticipantResultRow participation={p} isWinner={false} />);
  expect(results.getByText('LOSS')).toBeTruthy();
  expect(results.queryByText(/♥|poison/)).toBeNull();
});
