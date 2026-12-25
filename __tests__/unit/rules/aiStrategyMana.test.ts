/** Strategy council: mana with a point of life in its cost is mana too (the expert's games: the computer never tapped such a land). */
import { viewFor } from '@/game/view';
import { aiStep } from '@/rules/ai/driver';
import { AiPlayer } from '@/rules/ai/player';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { rec, table, type CardSpec } from './liveZonesKit';

const life: Ability = { kind: 'activated', costs: [{ kind: 'tap' }, { kind: 'pay_life', amount: 1 }], effects: [{ kind: 'add_mana', produces: [], amount: 1, choice: 'any_color' }], isManaAbility: true } as Ability;
const CARDS: Record<string, CardSpec> = { 'Sore Spring': ['Land', '', undefined, 0], Cub: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'], Pup: ['Creature — Dog', '', ['2', '2'], 1, '{G}'] };
const RECS: Record<string, CardBehaviour> = { 'Sore Spring': rec('Sore Spring', [life]) };

function game(hand: string[], field: string[], mine = 40) {
  const g = table(CARDS, [[...hand, ...field], []], RECS, false);
  g.put(0, ...field);
  g.act({ kind: 'start', flow: 'auto' });
  g.act({ kind: 'pass_level', seat: 0, level: 'computer' }); // (the driver's own first step)
  g.t = { ...g.t, players: g.t.players.map((p) => (p.seat === 0 ? { ...p, life: mine } : p)) };
  return g;
}

describe('a land that asks a point of life for its mana', () => {
  it('casts with it, and the engine takes the life', () => {
    const g = game(['Cub'], ['Forest', 'Sore Spring']);
    const p = new AiPlayer(0, g.behaviourOf);
    const step = aiStep(g.t, 0, p, g.behaviourOf)!;
    expect(step.action).toMatchObject({ kind: 'cast', iid: g.hand('Cub') });
    g.act(step.action!);
    expect(g.t.players[0].life).toBe(39);
    expect(g.t.cards[g.field('Sore Spring')[0]].tapped).toBe(true);
  });
  it('is tapped last, and not at all at 5 life', () => {
    const g = game(['Pup'], ['Sore Spring', 'Forest']);
    g.act(new AiPlayer(0, g.behaviourOf).decide(viewFor(g.t, 0))!);
    expect(g.t.players[0].life).toBe(40);
    const low = game(['Cub'], ['Forest', 'Sore Spring'], 5);
    expect(new AiPlayer(0, low.behaviourOf).decide(viewFor(low.t, 0))).toMatchObject({ kind: 'pass' });
  });
});
