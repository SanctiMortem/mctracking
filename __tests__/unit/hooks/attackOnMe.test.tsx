/** UX-03: an attack on you is said in words in the bar, not only "Your priority". */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
import { attackOnMe } from '@/components/table/attackOnMe';
import { LiveTable } from '../rules/liveTable';

const CARDS = { Forest: ['Basic Land — Forest', ''] as [string, string] };

function attacked(step: string, defender = 0) {
  const g = new LiveTable(CARDS, [[], []]).act({ kind: 'start' });
  const ids = g.t.players[1].zones.library.slice(0, 5);
  const combat = { attackingSeat: 1, attackers: ids.map((iid) => ({ iid, defender, blockedBy: [], blocked: false })), blockers: {} };
  const rules = { ...(g.t.rules as object), overlay: { ...(g.t.rules as unknown as { overlay: object }).overlay, combat } };
  return { ...g.t, step, rules } as unknown as typeof g.t;
}

it('names the attackers, up to three, and how many more', () => {
  const words = attackOnMe(attacked('declare_attackers'));
  expect(words?.title).toBe('Ana attacks you');
  expect(words?.detail).toBe('Forest, Forest, Forest and 2 more · 0 damage');
});

it('says nothing when somebody else is attacked, or once the damage is dealt', () => {
  expect(attackOnMe(attacked('declare_attackers', 1))).toBeNull();
  expect(attackOnMe(attacked('main2'))).toBeNull();
});
