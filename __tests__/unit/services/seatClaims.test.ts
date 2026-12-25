/** @jest-environment node */
jest.mock('@/services/db', () => ({ db: {} }));
jest.mock('@/services/matches', () => ({ isPlayerInActiveMatch: jest.fn() }));
jest.mock('@/services/players', () => ({
  getAccountPlayer: jest.fn(),
  getOrCreateAccountPlayer: jest.fn(),
  getPlayerById: jest.fn(),
}));

import { getPlayerById } from '@/services/players';
import { giveSeat, makeClaimCode, previewSeat, readClaimCode, takeSeat } from '@/services/seatClaims';

const ID = '3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e';
const later = () => new Date(Date.now() + 60_000);
const guest = { id: ID, name: 'Ana', createdBy: 'host', accountUserId: null };
const secret = process.env.CLERK_SECRET_KEY;

beforeEach(() => {
  process.env.CLERK_SECRET_KEY = 'test';
  (getPlayerById as jest.Mock).mockResolvedValue(guest);
});
afterAll(() => {
  if (secret === undefined) delete (process.env as Record<string, string | undefined>).CLERK_SECRET_KEY;
  else process.env.CLERK_SECRET_KEY = secret;
});

test('a code names its guest and end date', () => {
  const code = makeClaimCode(ID, later())!;
  expect(code).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(readClaimCode(` ${code}\n`)?.playerId).toBe(ID);
});

test('no byte of a code can be changed', () => {
  const bytes = Buffer.from(makeClaimCode(ID, later())!, 'base64url');
  for (let i = 0; i < bytes.length; i++) {
    const other = Buffer.from(bytes);
    other[i] ^= 1;
    expect(readClaimCode(other.toString('base64url'))).toBeNull();
  }
});

test('a code signed with another secret is refused, and without a secret there are none', () => {
  const code = makeClaimCode(ID, later())!;
  process.env.CLERK_SECRET_KEY = 'other';
  expect(readClaimCode(code)).toBeNull();
  delete (process.env as Record<string, string | undefined>).CLERK_SECRET_KEY;
  expect(readClaimCode(code)).toBeNull();
  expect(makeClaimCode(ID, later())).toBeNull();
});

test('an expired code neither shows nor gives the seat', async () => {
  const code = makeClaimCode(ID, new Date(Date.now() - 2000))!;
  await expect(previewSeat('friend', code)).resolves.toEqual({ expired: true });
  await expect(takeSeat('friend', code)).resolves.toEqual({ expired: true });
});

test('only the person who added a guest can give the seat, and not take it', async () => {
  await expect(giveSeat('friend', ID)).resolves.toEqual({ forbidden: true });
  const given = await giveSeat('host', ID);
  if (!('data' in given)) throw new Error('no code');
  await expect(takeSeat('host', given.data.code)).resolves.toEqual({ ownGuest: true });
});

test('a seat that already has an account is gone', async () => {
  const code = makeClaimCode(ID, later())!;
  (getPlayerById as jest.Mock).mockResolvedValue({ ...guest, accountUserId: 'ana' });
  await expect(giveSeat('host', ID)).resolves.toEqual({ notGuest: true });
  await expect(takeSeat('friend', code)).resolves.toEqual({ gone: true });
});
