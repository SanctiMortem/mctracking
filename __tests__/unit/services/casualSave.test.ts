import { clearCasual, loadCasual, saveCasual, setCasualStore } from '@/services/casualSave';

const files = new Map<string, string>();
const folder = {
  read: async (k: string) => files.get(k) ?? null,
  write: (k: string, text: string) => { files.set(k, text); },
  remove: (k: string) => { files.delete(k); },
};
const game = {
  setup: { names: ['Ana', 'Leo'], startingLife: 40, layoutVariant: 'default', slotRotations: [180, 0], tracksTurns: true },
  participations: [{ id: 'p1' }, { id: 'p2' }],
  events: [],
  table: { deadIds: ['p2'], cameBackIds: [], elapsed: { p1: 12 }, turnCounts: { p1: 3 }, turnId: 'p1' },
} as unknown as Parameters<typeof saveCasual>[0];

beforeEach(() => { files.clear(); setCasualStore(folder); });
afterAll(() => setCasualStore(undefined));

test('a game comes back as it was, and is gone once cleared', async () => {
  expect(await loadCasual()).toBeNull();
  expect(saveCasual(game)).toBe(true);
  expect(await loadCasual()).toMatchObject(game);
  clearCasual();
  expect(await loadCasual()).toBeNull();
});

test('a damaged or empty file offers nothing', async () => {
  files.set('current', '{"v":1');
  expect(await loadCasual()).toBeNull();
  files.set('current', '{"v":1,"participations":[]}');
  expect(await loadCasual()).toBeNull();
});

test('with no place to keep it, or a full phone, saving says so', () => {
  setCasualStore(null);
  expect(saveCasual(game)).toBe(false);
  setCasualStore({ ...folder, write: () => { throw new Error('full'); } });
  expect(saveCasual(game)).toBe(false);
});
