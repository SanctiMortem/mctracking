/** Comebacks in the story and the log, the joke lines, and the casual game kept on the phone. */
import { clearCasual, loadCasual, saveCasual, setCasualStore } from '@/services/casualSave';
import { cameBackIds } from '@/services/comeback';
import { seededLine } from '@/services/deathLines';
import { buildStory, logEntries, type StorySeat } from '@/services/matchStory';
import { undoLabel } from '@/services/undoLabel';
import en from '@/locales/en.json';
import es from '@/locales/es.json';

const at = (s: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, s));
const ev = (id: string, who: string, eventType: string, delta: number, s: number, isUndone = false) => ({
  id, participationId: who, eventType, delta, commanderIdSource: null, isUndone, createdAt: at(s), debounceGroupId: null,
});
const seat = (id: string, lifeTotal: number): StorySeat => ({
  id, lifeTotal, player: { name: id }, commander: { id: `c-${id}`, name: `C ${id}` }, commander2: null,
});
const events = [
  ev('1', 'ana', 'life_change', -10, 10),
  ev('2', 'ana', 'player_died', 0, 20, true),
  ev('3', 'ben', 'life_change', -4, 60),
  ev('4', 'ana', 'life_change', 0, 90),
];
const seats = [seat('ana', 30), seat('ben', 36)];

it('the log keeps the death that was come back from, then the comeback', () => {
  const log = logEntries(seats, events);
  expect(log.map((e) => [e.kind, e.isUndone])).toEqual([['life', false], ['died', false], ['life', false], ['back', false]]);
  // A plain mistake stays crossed out.
  expect(logEntries(seats, events.slice(0, 3))[1].isUndone).toBe(true);
});

it('the story tells the comeback and nobody is out', () => {
  const story = buildStory({ createdAt: at(0), seconds: 120, seats, events, winnerId: 'ben' });
  if (story.status !== 'ok') throw new Error('no story');
  expect(story.startLife).toBe(40);
  expect(story.moments.map((m) => m.kind)).toEqual(['life', 'life', 'back']);
  expect(story.series.every((s) => s.diedAt === null)).toBe(true);
});

it('knows who came back, and names it on the Undo button', () => {
  expect([...cameBackIds(events)]).toEqual(['ana']);
  const label = undoLabel([events[3]], { player: () => 'Ana', commander: () => undefined, t: (k) => k });
  expect(label).toBe('trackerPlus.undoComeback');
});

it('every joke line follows a name in both languages, and a seed keeps its line', () => {
  for (const l of [en, es]) {
    const t = (key: string) => (l.trackerPlus as Record<string, unknown>)[key.split('.')[1]];
    expect(seededLine(t, 'deathLines', 'x1')).toBe(seededLine(t, 'deathLines', 'x1'));
    expect(seededLine(t, 'comebackLines', 'x1').length).toBeGreaterThan(5);
  }
});

it('keeps one casual game on the phone, and says so when it cannot', async () => {
  const files = new Map<string, string>();
  setCasualStore({ read: async (k) => files.get(k) ?? null, write: (k, v) => void files.set(k, v), remove: (k) => void files.delete(k) });
  const game = {
    setup: { names: ['Ana', ''], startingLife: 20, layoutVariant: '2p-stack', slotRotations: [180, 0], tracksTurns: true },
    participations: [{ id: 'a', name: 'Ana', lifeTotal: 12, poisonCounters: 0, commanderDamage: {} }],
    events: [],
    table: { deadIds: [], cameBackIds: [], elapsed: {}, turnCounts: {}, turnId: 'a' },
  };
  expect(saveCasual(game)).toBe(true);
  expect(await loadCasual()).toMatchObject(game);
  clearCasual();
  expect(await loadCasual()).toBeNull();
  setCasualStore(null);
  expect(saveCasual(game)).toBe(false);
});
