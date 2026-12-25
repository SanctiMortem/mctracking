/** The finish sheet: the last player standing is chosen, the reason is optional, a saved result can be edited. */
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

import { CloseMatchSheet } from '@/components/match/CloseMatchSheet';
import { useCloseMatch } from '@/hooks/useCloseMatch';
import i18n from '@/services/i18n';

jest.mock('@/contexts/ThemeContext', () => {
  const { justiceOfTheLight } = jest.requireActual('@/styles/themes');
  return { useTheme: () => ({ theme: justiceOfTheLight, goldShine: 'off' }) };
});
const mockFetch = jest.fn();
jest.mock('@/components/ui/ShineSweep', () => ({ ShineSweep: () => null }));
jest.mock('@/services/api', () => ({ apiFetch: (...a: unknown[]) => mockFetch(...a) }));
const mockDrained = jest.fn(() => Promise.resolve(true));
jest.mock('@/services/matchOutbox', () => ({ outboxFor: () => ({ drained: mockDrained }) }));
// A new getToken every render, as Clerk's is.
jest.mock('@clerk/clerk-expo', () => ({ useAuth: () => ({ getToken: () => Promise.resolve('tok') }) }));
jest.mock('@/services/recording/pipeline', () => ({ deleteLocalForMatch: jest.fn(() => Promise.resolve()) }));
jest.mock('@/services/recording/recorder', () => ({ endRecordingForMatch: jest.fn(() => Promise.resolve()) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

const part = (id: string, name: string) => ({ id, player: { id, name }, deck: { id, name: `${name} deck` } });
const died = (participationId: string) => ({ participationId, eventType: 'player_died', isUndone: false, createdAt: new Date().toISOString() });

function serve(over: Record<string, unknown> = {}) {
  mockFetch.mockImplementation((_path: string, method: string) =>
    Promise.resolve(method === 'GET'
      ? { data: {
          match: { id: 'm', createdAt: new Date(Date.now() - 71 * 60_000).toISOString(), endedAt: null },
          participations: [part('a', 'Ana'), part('d', 'Diego'), part('m', 'Marco')],
          result: null,
          events: [died('d'), died('m')],
          ...over,
        } }
      : { success: true }));
}

function Harness({ edit = false }: { edit?: boolean }) {
  const c = useCloseMatch('m');
  return (
    <CloseMatchSheet
      {...c}
      loading={c.loadingMatch}
      onRetry={c.reload}
      onModeChange={c.setMode}
      onSelectWinner={c.setSelectedWinnerId}
      onSelectWinCondition={c.setSelectedWinCondition}
      onConfirm={edit ? c.submitEdit : c.submit}
      onCancel={() => {}}
      hideAbandon={edit}
    />
  );
}
const show = (edit = false) => render(<Harness edit={edit} />);
const sent = () => mockFetch.mock.calls.filter((c) => c[1] === 'PATCH').map((c) => c[2]);

beforeEach(async () => {
  mockFetch.mockReset();
  mockDrained.mockReset().mockResolvedValue(true);
  await i18n.changeLanguage('en');
});

it('chooses the last player standing and saves "other" when no reason is given', async () => {
  serve();
  const ui = show();
  expect(await ui.findByText('Ana won?')).toBeTruthy();
  expect(ui.getByText('Last one standing after 1 h 11')).toBeTruthy();
  await act(async () => { fireEvent.press(ui.getByLabelText('Save: Ana won')); });
  expect(sent()).toEqual([{ action: 'win', winner_participation_id: 'a', win_condition: 'other' }]);
  expect(mockFetch.mock.calls.filter((c) => c[1] === 'GET')).toHaveLength(1);
});

it('chooses nobody while two are alive', async () => {
  serve({ events: [died('d')] });
  const ui = show();
  expect(await ui.findByText('Who won?')).toBeTruthy();
  fireEvent.press(ui.getByLabelText('Save'));
  expect(sent()).toEqual([]);
  fireEvent.press(ui.getByLabelText('Marco, Marco deck'));
  fireEvent.press(ui.getByLabelText('Combo'));
  await act(async () => { fireEvent.press(ui.getByLabelText('Save: Marco won')); });
  expect(sent()).toEqual([{ action: 'win', winner_participation_id: 'm', win_condition: 'combo' }]);
});

it('asks before not saving, and Back keeps the winner', async () => {
  serve();
  const ui = show();
  await ui.findByText('Ana won?');
  fireEvent.press(ui.getByLabelText("Don't save this game"));
  expect(ui.getByText("Don't save this game?")).toBeTruthy();
  expect(sent()).toEqual([]);
  fireEvent.press(ui.getByLabelText('Back'));
  expect(ui.getByText('Ana won?')).toBeTruthy();
  fireEvent.press(ui.getByLabelText("Don't save this game"));
  await act(async () => { fireEvent.press(ui.getByLabelText("Don't save this game")); });
  expect(sent()).toEqual([{ action: 'abandon' }]);
});

it('starts an edit from the saved result', async () => {
  serve({ result: { isDraw: false, winnerParticipationId: 'd', winCondition: 'concede' } });
  const ui = show(true);
  expect(await ui.findByText('Diego won?')).toBeTruthy();
  expect(ui.queryByLabelText("Don't save this game")).toBeNull();
  await act(async () => { fireEvent.press(ui.getByLabelText('Save: Diego won')); });
  expect(sent()).toEqual([{ action: 'update_result', winner_participation_id: 'd', win_condition: 'concede' }]);
});

it('offers to try again when the players cannot be loaded', async () => {
  mockFetch.mockRejectedValueOnce(new Error('offline'));
  const ui = show();
  await waitFor(() => expect(ui.getByLabelText('Retry')).toBeTruthy());
  serve();
  fireEvent.press(ui.getByLabelText('Retry'));
  expect(await ui.findByText('Ana won?')).toBeTruthy();
});

it.each([['Save: Ana won', null], ["Don't save this game", "Don't save this game"]])('does not close while changes are unsent (%s)', async (button, first) => {
  serve();
  const ui = show();
  await ui.findByText('Ana won?');
  if (first) fireEvent.press(ui.getByLabelText(first));
  mockDrained.mockResolvedValue(false);
  await act(async () => { fireEvent.press(ui.getByLabelText(button)); });
  expect(ui.getByText('Some changes are not saved yet. Try again when there is signal.')).toBeTruthy();
  expect(sent()).toEqual([]);
});
