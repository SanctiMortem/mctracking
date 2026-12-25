import en from '@/locales/en.json';
import es from '@/locales/es.json';
import { type NightGame, nightFacts, nightWords } from '@/services/nightCard';

const words = (dict: { night: Record<string, string> }) => (key: string, values: Record<string, string | number> = {}) =>
  dict.night[key.replace('night.', '')].replace(/{{(\w+)}}/g, (_, k) => String(values[k]));

const player = (id: string, name: string, result: string) => ({
  id: `${id}-part`,
  playerId: id,
  result,
  player: { id, name },
  commander: { id: `c-${id}`, name: `${name}'s Legend, the First`, artCrop: `art-${id}` },
  commander2: null,
});

const game = (id: string, start: string, end: string, winner: string | null, events: unknown[] | null = []) =>
  ({
    id,
    createdAt: `2026-12-24T${start}:00Z`,
    endedAt: `2026-12-24T${end}:00Z`,
    participations: [
      player('a', 'Ana', winner ? (winner === 'a' ? 'win' : 'lose') : 'draw'),
      player('d', 'Diego', winner ? (winner === 'd' ? 'win' : 'lose') : 'draw'),
    ],
    events,
  }) as unknown as NightGame;

const START = '2026-12-24T12:00:00.000Z';
const hit = { participationId: 'a-part', eventType: 'commander_damage', delta: 14, commanderIdSource: 'c-d', isUndone: false, createdAt: '2026-12-24T14:10:00Z' };

describe('the Night Card', () => {
  const games = [game('3', '15:00', '16:05', 'a'), game('2', '13:30', '14:30', 'd', [hit]), game('1', '12:00', '13:00', 'a')];

  it('has the winner, the numbers and the winner\'s art', () => {
    const facts = nightFacts(games, START, 'Thursday Night');
    expect(facts).toMatchObject({ games: 3, seconds: 185 * 60, artCrop: 'art-a', hit: { amount: 14, target: 'Ana' } });
    const w = nightWords(facts, words(en), 'en');
    expect(w.title).toBe("Ana's night");
    expect(w.where).toContain('Thursday Night · ');
    expect(w.stats.map((s) => s.value)).toEqual(['3', '3 h 05', '14']);
    // Everything on the card is in the message.
    for (const part of [w.title, w.where, ...w.rows.map((r) => r.name), ...w.stats.flatMap((s) => [s.value, s.label])]) {
      expect(w.text).toContain(part);
    }
    expect(nightWords(facts, words(es), 'es').title).toBe('La noche de Ana');
  });

  it('names nobody on a tie or when every game was a draw', () => {
    const title = (g: NightGame[]) => nightWords(nightFacts(g, START, null), words(en), 'en').title;
    expect(title(games.slice(0, 2))).toBe(en.night.titleTie);
    expect(title([game('1', '12:00', '13:00', null)])).toBe(en.night.titleDraws);
  });

  it('leaves out the time and the hit when a game\'s events are missing', () => {
    const facts = nightFacts([games[0], game('2', '13:30', '14:30', 'd', null)], START, null);
    expect(facts).toMatchObject({ seconds: null, hit: null });
    expect(nightWords(facts, words(en), 'en').stats).toEqual([{ value: '2', label: 'games' }]);
  });
});
