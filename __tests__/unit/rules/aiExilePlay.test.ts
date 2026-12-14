/**
 * The computer and "exile the top card of that player's library; you may cast it this turn" (the Ragavan class):
 * it casts the card it was allowed while the permission lasts, and a card the human took from its library
 * (cast from its exile, owned by it, controlled by the human) breaks nothing in its turn. Made-up cards.
 */
import { viewFor } from '@/game/view';
import { AiPlayer } from '@/rules/ai/player';
import type { CardBehaviour } from '@/rules/behaviour/types';
import type { RulesAction } from '@/rules/engine/live';
import { BASE, LiveTable, names, rec, setup, settle, until, THIS, type CardSpec } from './newDecksHelpers';

const CARDS: Record<string, CardSpec> = {
  ...BASE,
  Pilferer: ['Legendary Creature — Monkey Pirate', '', ['2', '1'], 1, '{R}'],
  Brute: ['Creature — Ogre', '', ['3', '3'], 2, '{1}{R}'],
};
const RECORDS: Record<string, CardBehaviour> = {
  Pilferer: rec('Pilferer', [{ kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what: THIS }, effects: [{ kind: 'impulse', who: 'you', from: 'that_player', amount: 1, mode: 'cast', until: 'end_of_turn' } as never] }]),
};
const answer = (q: { kind: string }) => (q.kind === 'choose_option' ? 0 : []);
function hitToMain2(g: LiveTable, attacker: string, defender: number) {
  g.act({ kind: 'start' });
  g.act({ kind: 'advance', seat: g.t.activeSeat, until: 'declare_attackers', attackers: [{ iid: attacker, defender }] });
  until(g, (x) => x.t.step === 'main2', answer);
}

describe('the computer with a Pilferer', () => {
  it('casts the card it exiled from the human\'s library before the permission ends', () => {
    const g = new LiveTable(CARDS, [['Pilferer', 'Mountain', 'Mountain'], ['Brute']], RECORDS).put(0, 'Pilferer', 'Mountain', 'Mountain');
    setup(g, { type: 'move', seat: 1, iids: [g.hand('Brute', 1)], to: 'library', where: 'top' });
    hitToMain2(g, g.field('Pilferer')[0], 1);
    const brute = g.t.players[1].zones.exile[0];
    expect(names(g, 'exile', 1)).toEqual(['Brute']);
    expect(g.snap.stack.priority).toBe(0);
    const ai = new AiPlayer(0, g.behaviourOf);
    const a = ai.decide(viewFor(g.t, 0)) as Extract<RulesAction, { kind: 'cast' }>;
    expect(a).toMatchObject({ kind: 'cast', seat: 0, iid: brute });
    expect(ai.why).toMatch(/before the permission ends/);
    g.act(a);
    settle(g, () => []);
    expect(g.t.cards[brute]).toMatchObject({ controller: 0, owner: 1 });
  });
});

describe('the human takes a card from the computer\'s library', () => {
  it('the computer plays its next turn as usual: the stolen card is the human\'s to use, its own zones still add up', () => {
    const g = new LiveTable(CARDS, [['Pilferer'], ['Brute', 'Mountain', 'Mountain']], RECORDS).put(0, 'Pilferer').put(1, 'Mountain', 'Mountain');
    setup(g, { type: 'move', seat: 1, iids: [g.hand('Brute', 1)], to: 'library', where: 'top' });
    hitToMain2(g, g.field('Pilferer')[0], 1);
    const brute = g.t.players[1].zones.exile[0];
    g.act({ kind: 'cast', seat: 0, iid: brute, pay: { self: true } });
    settle(g, () => []);
    expect(g.field('Brute', 0)).toEqual([brute]);
    const count = (t: LiveTable['t'], seat: number) => Object.values(t.players[seat].zones).reduce((n, z) => n + z.length, 0);
    const before = count(g.t, 1);
    // The computer's turn: it decides every time it has priority or is asked, until the human's next turn.
    const ai = new AiPlayer(1, g.behaviourOf);
    const human = (q: { kind: string }) => answer(q);
    for (let i = 0; i < 300 && !(g.t.turn === 3); i++) {
      const s = g.snap;
      if (s.pending) {
        if (s.pending.seat === 1) { const a = ai.decide(viewFor(g.t, 1)); g.act(a as RulesAction); }
        else g.act({ kind: 'answer', seat: s.pending.seat, answer: human(g.question!) as never });
        continue;
      }
      const p = s.stack.priority;
      if (p === null || p === undefined) break;
      if (p === 1) {
        const a = ai.decide(viewFor(g.t, 1)) as RulesAction | null;
        // It never tries to use the card the human controls.
        expect(JSON.stringify(a ?? {})).not.toContain(`"${brute}"`);
        g.act(a ?? { kind: 'pass', seat: 1 });
      } else g.act({ kind: 'pass', seat: p });
    }
    expect(g.t.turn).toBe(3);
    // Its own cards: the one it drew plus the ones it had, nothing lost or doubled; the Brute is still the human's, owned by the computer.
    expect(count(g.t, 1)).toBe(before);
    expect(g.t.cards[brute]).toMatchObject({ controller: 0, owner: 1 });
  });
});
