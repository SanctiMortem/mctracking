/**
 * Solo combat (the goldfish): every unblocked attacker deals its combat damage. Gabo attacked with
 * two 6/6s and two 7/7s and only one dealt damage. The phone's path (useGoldfish + useRulesEngine).
 */
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

import { act } from '@testing-library/react-native';

import { combatPanelLines } from '@/components/table/CombatPanel';
import { def, game } from './countedManaTable';

const SIX = def('Six Drake', 'Creature — Drake', '', ['6', '6'], '{4}{G}{G}');
const SEVEN = def('Seven Wurm', 'Creature — Wurm', 'Trample', ['7', '7'], '{5}{G}{G}');

it('two 6/6s and two 7/7s attack the goldfish: 26 damage, every one of them', async () => {
  const t = await game([SIX, SEVEN]);
  const attackers = t.onto('Six Drake', 'Six Drake', 'Seven Wurm', 'Seven Wurm');
  t.nextTurn();
  const life = t.r().snap.overlay.goldfish!.life;
  for (let i = 0; i < 8 && !t.r().snap.pending; i++) act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
  const q = t.r().snap.private['0']?.question as { text: string };
  expect(q.text).toMatch(/attack/i);
  act(() => { t.r().act({ kind: 'answer', seat: 0, answer: attackers }); });
  for (let i = 0; i < 8 && t.g().state.step !== 'main2'; i++) {
    const p = t.r().snap.pending;
    if (p) {
      const pq = t.r().snap.private['0']?.question as { kind: string; options?: string[] };
      act(() => { t.r().act({ kind: 'answer', seat: 0, answer: pq.kind === 'choose_option' ? 0 : true } as never); });
    } else act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
  }
  expect(t.g().state.step).toBe('main2');
  expect(t.r().snap.overlay.goldfish!.life).toBe(life - 26);
  // The combat display says all four dealt damage.
  const lines = combatPanelLines(t.g().state, t.catalog.behaviourOf);
  expect(lines?.dealt).toHaveLength(4);
});

async function attackAll(t: Awaited<ReturnType<typeof game>>, attackers: string[]) {
  for (let i = 0; i < 8 && !t.r().snap.pending; i++) act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
  act(() => { t.r().act({ kind: 'answer', seat: 0, answer: attackers }); });
  for (let i = 0; i < 12 && t.g().state.step !== 'main2'; i++) {
    if (t.r().snap.pending) {
      const pq = t.r().snap.private['0']?.question as { kind: string };
      act(() => { t.r().act({ kind: 'answer', seat: 0, answer: pq.kind === 'choose_option' ? 0 : pq.kind === 'choose_objects' ? [] : true } as never); });
    } else act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
  }
}

it('identical 6/6 tokens and 2/2s grown to 7/7 by counters: every one deals damage (26)', async () => {
  const t = await game([SIX]);
  const drake = t.g().state.defs[t.g().state.cards[t.take('Six Drake')].defId];
  act(() => { t.g().dispatch({ type: 'token_create', seat: 0, def: { ...drake, id: 'token:drake', name: 'Drake' }, count: 2 } as never); });
  const [b1, b2] = t.onto('Grizzly Bears', 'Grizzly Bears');
  act(() => { t.g().dispatch([{ type: 'counter', seat: 0, iid: b1, kind: '+1/+1', delta: 5 }, { type: 'counter', seat: 0, iid: b2, kind: '+1/+1', delta: 5 }]); });
  t.nextTurn();
  const tokens = t.g().state.players[0].zones.battlefield.filter((i) => t.g().state.cards[i].isToken);
  const life = t.r().snap.overlay.goldfish!.life;
  await attackAll(t, [...tokens, b1, b2]);
  expect(t.g().state.step).toBe('main2');
  expect(t.r().snap.overlay.goldfish!.life).toBe(life - 26);
});

it('with a first-striker among them: the first-strike step, then the regular one: every attacker deals damage', async () => {
  const STRIKER = def('Striker', 'Creature — Knight', 'First strike', ['6', '6'], '{4}{W}{W}');
  const DOUBLE = def('Doubler', 'Creature — Knight', 'Double strike', ['7', '7'], '{5}{W}{W}');
  const t = await game([SIX, SEVEN, STRIKER, DOUBLE]);
  const attackers = t.onto('Striker', 'Six Drake', 'Seven Wurm', 'Doubler');
  t.nextTurn();
  const life = t.r().snap.overlay.goldfish!.life;
  await attackAll(t, attackers);
  expect(t.g().state.step).toBe('main2');
  // 6 + 6 + 7 + 7×2 = 33.
  expect(t.r().snap.overlay.goldfish!.life).toBe(life - 33);
});

it("Gabo's board: Voja and three others attack, Voja's counters, a pile of All Will Be One triggers resolved with All: every attacker deals damage", async () => {
  const AWBO = def('All Will Be One', 'Enchantment', 'Whenever you put one or more counters on a permanent or player, All Will Be One deals that much damage to target opponent, creature an opponent controls, or planeswalker an opponent controls.', null, '{3}{R}{R}');
  const VOJA = def('Voja, Jaws of the Conclave', 'Legendary Creature — Elf Wolf', 'Vigilance, trample, ward {3}\nWhenever Voja, Jaws of the Conclave attacks, put X +1/+1 counters on each creature you control, where X is the number of Elves you control. Draw a card for each Wolf you control.', ['5', '5'], '{2}{G}{G}{W}');
  const t = await game([AWBO, VOJA, SIX]);
  const [, d1, d2, m1] = t.onto('All Will Be One', 'Six Drake', 'Six Drake', 'Elvish Mystic');
  const voja = t.take('Voja, Jaws of the Conclave');
  act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [voja], to: 'battlefield' }); });
  t.nextTurn();
  const life = t.r().snap.overlay.goldfish!.life;
  for (let i = 0; i < 8 && !t.r().snap.pending; i++) act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
  act(() => { t.r().act({ kind: 'answer', seat: 0, answer: [voja, d1, d2, m1] }); });
  // Voja's trigger, then the pile of All Will Be One triggers (one per creature), all with "All".
  for (let i = 0; i < 6 && t.g().state.step !== 'main2'; i++) {
    if (t.r().snap.pending) act(() => { t.r().act({ kind: 'answer', seat: 0, answer: 0 } as never); });
    else if (t.r().snap.stack.items.length > 1) act(() => { t.r().act({ kind: 'resolve_all', seat: 0 }); });
    else act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
  }
  expect(t.g().state.step).toBe('main2');
  // X = 2 Elves (Voja, Mystic): +2 on each of the 4 creatures (All Will Be One: 4 × 2 = 8); then combat:
  // Voja 7, the Drakes 8 and 8, the Mystic 3.
  expect(life - t.r().snap.overlay.goldfish!.life).toBe(8 + 7 + 8 + 8 + 3);
});
