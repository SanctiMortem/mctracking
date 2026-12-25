/** @jest-environment node */
jest.mock('@/services/auth', () => ({ getAuth: jest.fn(async () => ({ userId: mockUser })) }));
jest.mock('@/services/db', () => ({ db: {} }));
jest.mock('@/services/matches', () => ({ isPlayerInActiveMatch: jest.fn() }));
jest.mock('@/services/players', () => ({
  getAccountPlayer: jest.fn(),
  getOrCreateAccountPlayer: jest.fn(),
  getPlayerById: jest.fn(async () => null),
}));
let mockUser: string | null = 'host';

import { POST as claim } from '@/app/api/players/claim+api';
import { POST as claimCode } from '@/app/api/players/[id]/claim-code+api';
import { getPlayerById } from '@/services/players';

const env = process.env as Record<string, string | undefined>;
const saved = env.SEAT_CLAIMS;
const post = (path: string, body: object) =>
  new Request(`https://x.test/api/players/${path}`, { method: 'POST', body: JSON.stringify(body) });
const askCode = () => claimCode(post('3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e/claim-code', {}));
const preview = () => claim(post('claim', { code: 'x' }));
const take = () => claim(post('claim', { code: 'x', confirm: true }));

beforeEach(() => {
  mockUser = 'host';
  delete env.SEAT_CLAIMS;
  jest.clearAllMocks();
});
afterAll(() => {
  if (saved === undefined) delete env.SEAT_CLAIMS;
  else env.SEAT_CLAIMS = saved;
});

test.each([undefined, '', 'off', 'true', '1', 'ON'])('SEAT_CLAIMS=%s: every request is refused, and nothing is read', async (value) => {
  if (value !== undefined) env.SEAT_CLAIMS = value;
  for (const ask of [askCode, preview, take]) {
    const res = await ask();
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe('UNAVAILABLE');
  }
  expect(getPlayerById).not.toHaveBeenCalled();
});

test('SEAT_CLAIMS=on: the routes answer', async () => {
  env.SEAT_CLAIMS = 'on';
  expect((await askCode()).status).toBe(404);
  expect((await (await preview()).json()).error).toBe('CLAIM_INVALID');
  expect((await (await take()).json()).error).toBe('CLAIM_INVALID');
});

test('signed out is still refused first', async () => {
  env.SEAT_CLAIMS = 'on';
  mockUser = null;
  expect((await askCode()).status).toBe(401);
  expect((await take()).status).toBe(401);
});
