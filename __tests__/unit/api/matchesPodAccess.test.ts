/**
 * GET /api/matches: a pod's games are only for its members. The route's membership check is
 * real here (services/groups); only the database, sign-in and the match list are mocked.
 */
jest.mock('@/services/db', () => ({ db: { select: jest.fn() } }));
jest.mock('@/services/auth', () => ({ getAuth: jest.fn() }));
jest.mock('@/services/matches', () => ({ listMatches: jest.fn(), createMatch: jest.fn() }));

import { and, eq } from 'drizzle-orm';

import { GET } from '@/app/api/matches+api';
import { groupMembers } from '@/db/schema';
import { getAuth } from '@/services/auth';
import { db } from '@/services/db';
import { listMatches } from '@/services/matches';

const mockGetAuth = getAuth as jest.Mock;
const mockListMatches = listMatches as jest.Mock;
const mockSelect = db.select as jest.Mock;
const mockLimit = jest.fn();
const mockWhere = jest.fn((_condition: unknown) => ({ limit: mockLimit }));

const POD = '11111111-1111-4111-8111-111111111111';
const LIST = { matches: [{ id: 'm1' }], total: 1, limit: 20, offset: 0, has_more: false };

const get = (query = '') => GET(new Request(`https://example.test/api/matches${query}`));

beforeEach(() => {
  jest.clearAllMocks();
  mockGetAuth.mockResolvedValue({ userId: 'u1' });
  mockListMatches.mockResolvedValue({ data: LIST });
  mockLimit.mockResolvedValue([]);
  mockSelect.mockReturnValue({ from: () => ({ where: mockWhere }) });
});

describe('GET /api/matches pod access', () => {
  it('gives a pod member the pod games, with the other filters kept', async () => {
    mockLimit.mockResolvedValue([{ id: 'gm1', groupId: POD, userId: 'u1', role: 'member' }]);

    const res = await get(`?group_id=${POD}&limit=3&deck_id=d1`);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, data: LIST });
    expect(mockListMatches).toHaveBeenCalledWith('u1', { limit: 3, offset: 0, groupId: POD, deckId: 'd1' });
    // Asked about this pod and this user, not just any membership row.
    expect(mockWhere).toHaveBeenCalledWith(and(eq(groupMembers.groupId, POD), eq(groupMembers.userId, 'u1')));
  });

  it('refuses someone outside the pod without reading its games', async () => {
    const res = await get(`?group_id=${POD}`);

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'FORBIDDEN', message: 'Not a member of this group' });
    expect(mockListMatches).not.toHaveBeenCalled();
  });

  it.each(['', '?group_id='])('lists your own games with no membership check when no pod is given (%p)', async (query) => {
    const res = await get(query);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, data: LIST });
    expect(mockSelect).not.toHaveBeenCalled();
    expect(mockListMatches).toHaveBeenCalledWith('u1', { limit: 20, offset: 0 });
  });

  it('refuses a signed-out caller before checking anything', async () => {
    mockGetAuth.mockResolvedValue({ userId: null });

    const res = await get(`?group_id=${POD}`);

    expect(res.status).toBe(401);
    expect(mockSelect).not.toHaveBeenCalled();
    expect(mockListMatches).not.toHaveBeenCalled();
  });
});
