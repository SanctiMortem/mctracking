/**
 * All Will Be One and counters, the phone's path (records by name, useGoldfish + useRulesEngine):
 *  - "Whenever you put one or more counters on a permanent or player": it never triggered (its record
 *    says "a permanent or player"; the matcher couldn't read the "or player" part and gave up);
 *  - one trigger per permanent per event, "that much" = how many it got: Voja putting 4 on each of 11
 *    creatures is 11 triggers of 4 damage, resolved with "All";
 *  - poison counters on a player count; a pump ("+3/+3 until end of turn") isn't a counter.
 */
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

import { act } from '@testing-library/react-native';

import { BUDGET, clockCuts, workDone } from '@/rules/engine/budget';
import { snapshotOf } from '@/rules/engine/live';
import { paces } from '../../helpers/pace';
import { def, game } from './countedManaTable';

const AWBO = def('All Will Be One', 'Enchantment', 'Whenever you put one or more counters on a permanent or player, All Will Be One deals that much damage to target opponent, creature an opponent controls, or planeswalker an opponent controls.', null, '{3}{R}{R}');
const VOJA = def('Voja, Jaws of the Conclave', 'Legendary Creature — Elf Wolf', 'Vigilance, trample, ward {3}\nWhenever Voja, Jaws of the Conclave attacks, put X +1/+1 counters on each creature you control, where X is the number of Elves you control. Draw a card for each Wolf you control.', ['5', '5'], '{2}{G}{G}{W}');
const GROWTH = def('Giant Growth', 'Instant', 'Target creature gets +3/+3 until end of turn.', null, '{G}');

type T = Awaited<ReturnType<typeof game>>;
const fish = (t: T) => t.r().snap.overlay.goldfish!;
const triggers = (t: T) => t.r().snap.stack.items.filter((i) => i.source.name === 'All Will Be One');

// Speed is judged by the work done and by processor time against a fixed piece of work (helpers/pace.ts), never by the
// clock: on a busy computer the clock failed these tests, and cut the engine's own steps short (BUDGET.ms).
const wasMs = BUDGET.ms;
beforeAll(() => { BUDGET.ms = 600_000; });
afterAll(() => { BUDGET.ms = wasMs; });

describe('All Will Be One (counters were put)', () => {
  it('a +1/+1 counter put on a creature by hand: one trigger, 2 damage to the goldfish for two counters', async () => {
    const t = await game([AWBO]);
    const [, bear] = t.onto('All Will Be One', 'Grizzly Bears');
    t.nextTurn();
    const life = fish(t).life;
    act(() => { t.g().dispatch({ type: 'counter', seat: 0, iid: bear, kind: '+1/+1', delta: 2 }); });
    expect(triggers(t)).toHaveLength(1);
    act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
    expect(fish(t).life).toBe(life - 2);
  });

  it("Voja attacks with 5 Elves among 11 creatures: 11 triggers, 5 damage each (55), resolved with 'All'", async () => {
    const t = await game([AWBO, VOJA]);
    t.onto('All Will Be One', 'Elvish Mystic', 'Elvish Mystic', 'Elvish Mystic', 'Elvish Archdruid', 'Grizzly Bears', 'Grizzly Bears', 'Grizzly Bears', 'Grizzly Bears', 'Grizzly Bears', 'Grizzly Bears');
    const voja = t.take('Voja, Jaws of the Conclave');
    act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [voja], to: 'battlefield' }); });
    t.nextTurn();
    const life = fish(t).life;
    // To combat: attack with Voja alone.
    for (let i = 0; i < 8 && !t.r().snap.pending; i++) act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
    act(() => { t.r().act({ kind: 'answer', seat: 0, answer: [voja] }); });
    // Voja's trigger resolves: 5 counters (Voja, 3 Mystics, the Archdruid) on each of the 11 creatures.
    for (let i = 0; i < 4 && t.r().snap.stack.items.some((x) => x.source.name.startsWith('Voja')); i++) act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
    expect(t.g().state.cards[voja].counters['+1/+1']).toBe(5);
    expect(triggers(t)).toHaveLength(11);
    const took = paces(() => { act(() => { t.r().act({ kind: 'resolve_all', seat: 0 }); }); });
    expect(took).toBeLessThan(6);
    expect(triggers(t)).toHaveLength(0);
    // 55 from the triggers, then combat damage carries on: Voja 5/5 + 5 counters + the Archdruid's +1/+1 = 11.
    expect(fish(t).life).toBe(life - 55 - 11);
  });

  it('poison counters on the goldfish trigger it too; a Giant Growth pump does not', async () => {
    const t = await game([AWBO, GROWTH]);
    const [, bear] = t.onto('All Will Be One', 'Grizzly Bears');
    t.nextTurn();
    act(() => { t.g().dispatch({ type: 'poison', seat: -1, delta: 3 }); });
    expect(triggers(t)).toHaveLength(1);
    act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
    const growth = t.take('Giant Growth');
    act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [growth], to: 'hand' }); });
    act(() => { t.r().act({ kind: 'cast', seat: 0, iid: growth, targets: { t0: [{ iid: bear }] }, pay: { self: true } }); });
    act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
    expect(triggers(t)).toHaveLength(0);
  });

  it('a pile of 120 triggers (one counter on each of 120 tokens at once) stays fast and resolves with All', async () => {
    const t = await game([AWBO]);
    t.onto('All Will Be One');
    t.nextTurn();
    const bears = t.g().state.defs[t.g().state.cards[t.take('Grizzly Bears')].defId];
    act(() => { t.g().dispatch({ type: 'token_create', seat: 0, def: { ...bears, id: 'token:bear', name: 'Bear' }, count: 120 } as never); });
    const tokens = t.g().state.players[0].zones.battlefield.filter((i) => t.g().state.cards[i].isToken);
    expect(tokens).toHaveLength(120);
    const life = fish(t).life;
    const put = paces(() => { act(() => { t.g().dispatch(tokens.map((iid) => ({ type: 'counter' as const, seat: 0, iid, kind: '+1/+1', delta: 1 }))); }); });
    // (25 as this was written, 15 for resolving them.)
    expect(put).toBeLessThan(100);
    expect(triggers(t)).toHaveLength(120);
    const all = paces(() => { act(() => { t.r().act({ kind: 'resolve_all', seat: 0 }); }); });
    expect(all).toBeLessThan(60);
    // In one go: under the work at which a step pauses, and the clock had no part in it.
    expect(workDone()).toBeLessThan(BUDGET.work * BUDGET.pause.active);
    expect(clockCuts()).toBe(0);
    expect(snapshotOf(t.g().state)?.stuck).toBeUndefined();
    expect(triggers(t)).toHaveLength(0);
    expect(fish(t).life).toBe(life - 120);
  });
});
