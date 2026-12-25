/**
 * A pod's table games (Labs "Virtual table"): the pod screen section and GET /api/tables?group_id.
 */
jest.mock('@/services/auth', () => ({ getAuth: jest.fn(async () => ({ userId: 'u1' })) }));
jest.mock('@/services/groups', () => ({ getMembership: jest.fn() }));
jest.mock('@/services/tables', () => ({ createTableGame: jest.fn(), listOpenTables: jest.fn(async () => []), listPodTables: jest.fn(async () => []) }));
jest.mock('@/services/api', () => ({ apiFetch: jest.fn() }));
jest.mock('@/services/labs/aiKeys', () => ({ isVirtualTableEnabled: jest.fn() }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { language: 'en' } }) }));
jest.mock('@clerk/clerk-expo', () => ({ useAuth: () => ({ getToken: jest.fn(async () => 'tok') }) }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));

import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { GET } from '@/app/api/tables+api';
import { PodTableGames } from '@/components/groups/PodTableGames';
import { apiFetch } from '@/services/api';
import { getMembership } from '@/services/groups';
import { isVirtualTableEnabled } from '@/services/labs/aiKeys';
import { listOpenTables, listPodTables } from '@/services/tables';

const POD = '3825a377-c05c-45a2-afff-2a4bd1eccc11';
const get = (q = '') => GET(new Request(`http://x/api/tables${q}`));

beforeEach(() => jest.clearAllMocks());

describe('GET /api/tables?group_id', () => {
  it('refuses a non-member (403) and lists nothing', async () => {
    (getMembership as jest.Mock).mockResolvedValue(null);
    const res = await get(`?group_id=${POD}`);
    expect(res.status).toBe(403);
    expect(listPodTables).not.toHaveBeenCalled();
  });

  it('a member gets that pod’s table games', async () => {
    (getMembership as jest.Mock).mockResolvedValue({ role: 'member' });
    (listPodTables as jest.Mock).mockResolvedValue([{ matchId: 'm1' }]);
    const res = await get(`?group_id=${POD}`);
    expect(res.status).toBe(200);
    expect(getMembership).toHaveBeenCalledWith(POD, 'u1');
    expect(listPodTables).toHaveBeenCalledWith(POD, 'u1');
    expect((await res.json()).data).toEqual([{ matchId: 'm1' }]);
  });

  it('a malformed pod id is a bad request', async () => {
    expect((await get('?group_id=nope')).status).toBe(400);
  });

  it('without group_id: your open tables, as before', async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(listOpenTables).toHaveBeenCalledWith('u1');
    expect(getMembership).not.toHaveBeenCalled();
  });
});

describe('pod screen section', () => {
  it('Labs "Virtual table" off: nothing shown, nothing asked of the server', async () => {
    (isVirtualTableEnabled as jest.Mock).mockResolvedValue(false);
    render(<PodTableGames groupId={POD} />);
    await act(async () => {});
    expect(screen.queryByTestId('pod-table-games')).toBeNull();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('on: the pod’s games; resume your own, view finished ones, start a new one for this pod', async () => {
    (isVirtualTableEnabled as jest.Mock).mockResolvedValue(true);
    const seat = (name: string, isMe: boolean) => ({ seat: 0, name, deckName: `${name} deck`, isMe });
    (apiFetch as jest.Mock).mockResolvedValue({
      data: [
        { matchId: 'live-mine', status: 'in_progress', url: 'wss://t/live-mine', createdAt: '2026-12-10T00:00:00Z', endedAt: null, mine: true, seats: [seat('Gabo', true), seat('Ana', false)] },
        { matchId: 'live-other', status: 'in_progress', url: 'wss://t/live-other', createdAt: '2026-12-10T00:00:00Z', endedAt: null, mine: false, seats: [seat('Leo', false), seat('Ana', false)] },
        { matchId: 'done', status: 'completed', url: null, createdAt: '2026-12-01T00:00:00Z', endedAt: '2026-12-01T02:00:00Z', mine: false, seats: [seat('Leo', false), seat('Mia', false)] },
      ],
    });
    render(<PodTableGames groupId={POD} />);
    await act(async () => {});
    expect((apiFetch as jest.Mock).mock.calls[0][0]).toBe(`/api/tables?group_id=${POD}`);
    expect(screen.getByText('groups.tableGamesInProgress')).toBeTruthy();
    expect(screen.getByText('groups.tableGamesFinished')).toBeTruthy();
    // Only your own in-progress table has Resume; a table you are not seated at doesn't open.
    expect(screen.getAllByText('groups.tableGamesResume')).toHaveLength(1);
    fireEvent.press(screen.getByText('groups.tableGamesResume'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/table/live/[matchId]', params: { matchId: 'live-mine', url: 'wss://t/live-mine' } });
    fireEvent.press(screen.getByText('groups.tableGamesView'));
    expect(mockPush).toHaveBeenLastCalledWith('/match/done');
    fireEvent.press(screen.getByText('groups.tableGamesStart'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/table/games', params: { group_id: POD } });
  });
});
