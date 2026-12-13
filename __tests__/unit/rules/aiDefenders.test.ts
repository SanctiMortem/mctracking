/**
 * The computer and a defenders deck (Gabo, 2026-12-13: with Arcades out, his walls never attacked).
 * With a Strategist-like card out, creatures with defender may attack and deal combat damage equal
 * to their toughness. The engine got that right (legal attackers, damage by toughness); the computer
 * dropped every attacker with 0 power and did its sums with power. Now its candidates are the
 * engine's legal attackers and its sums use the engine's own damage amount (combatDamageOf).
 * Made-up cards; the Strategist's abilities are written as the council record has them.
 */
import { viewFor } from '@/game/view';
import { AiPlayer } from '@/rules/ai/player';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { combatDamageOf } from '@/rules/engine/combat';
import type { RulesAction } from '@/rules/engine/live';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  'Tall Wall': ['Creature — Wall', '', ['0', '6'], 2, '{1}{W}'],
  'Little Wall': ['Creature — Wall', '', ['0', '2'], 1, '{W}'],
  Planner: ['Legendary Creature — Elder Dragon', '', ['3', '5'], 5, '{1}{G}{W}{U}'],
  'Grizzly Bears': ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  'Big Wurm': ['Creature — Wurm', '', ['7', '7'], 7, '{6}{G}'],
};
const yourDefenders = { quantifier: 'each', types: ['creature'], controller: 'you', hasKeyword: 'defender' } as const;
const RECORDS: Record<string, CardBehaviour> = {
  'Tall Wall': { name: 'Tall Wall', faces: [{ name: 'Tall Wall', abilities: [{ kind: 'keyword', name: 'defender', rule: '702.3' }] }] } as CardBehaviour,
  'Little Wall': { name: 'Little Wall', faces: [{ name: 'Little Wall', abilities: [{ kind: 'keyword', name: 'defender', rule: '702.3' }] }] } as CardBehaviour,
  Planner: {
    name: 'Planner',
    faces: [{
      name: 'Planner',
      abilities: [
        { kind: 'keyword', name: 'vigilance', rule: '702.20' },
        { kind: 'static', effect: { kind: 'damage_by_toughness', what: yourDefenders } },
        { kind: 'static', effect: { kind: 'attack_despite_defender', what: yourDefenders } },
      ],
    }],
  } as CardBehaviour,
};

const start = (seats: string[][]) => new LiveTable(CARDS, seats, RECORDS).act({ kind: 'start', flow: 'auto' });
const toAttack = (g: LiveTable) => { g.act({ kind: 'pass', seat: 0 }); expect(g.question?.text).toMatch(/attack .*with which creatures/i); return g; };
const decide = (g: LiveTable) => new AiPlayer(0, g.behaviourOf).decide(viewFor(g.t, 0)) as Extract<RulesAction, { kind: 'answer' }>;
const among = (g: LiveTable) => (g.question as { among: string[] }).among;

describe('defenders under a Strategist', () => {
  it('without it, a wall is no legal attacker and the computer sends nothing', () => {
    const g = start([['Tall Wall'], []]).put(0, 'Tall Wall');
    g.act({ kind: 'pass', seat: 0 });
    // No legal attacker at all: the engine does not even ask.
    expect(g.question?.text ?? '').not.toMatch(/Tall Wall/);
  });

  it('with it, the engine offers the walls and counts their toughness as damage', () => {
    const g = toAttack(start([['Tall Wall', 'Planner'], []]).put(0, 'Tall Wall', 'Planner'));
    expect(among(g)).toEqual(expect.arrayContaining(g.field('Tall Wall')));
    const dmg = combatDamageOf({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf);
    expect(dmg(g.field('Tall Wall')[0])).toBe(6);
    expect(dmg(g.field('Planner')[0])).toBe(3); // no defender: its power
  });

  it('the computer attacks with its walls into an open board, and they hit for their toughness', () => {
    const g = toAttack(start([['Tall Wall', 'Little Wall', 'Planner'], []]).put(0, 'Tall Wall', 'Little Wall', 'Planner'));
    const a = decide(g);
    expect(a.answer).toEqual(expect.arrayContaining([...g.field('Tall Wall'), ...g.field('Little Wall')]));
    const life = g.t.players[1].life;
    g.act(a);
    // On through combat: nobody blocks.
    for (let i = 0; i < 12 && g.t.players[1].life === life; i++) {
      const p = g.snap.pending;
      if (p) {
        const q = g.question as { kind: string; among?: string[] } | undefined;
        g.act({ kind: 'answer', seat: p.seat, answer: q?.kind === 'choose_objects' ? [] : 0 } as RulesAction);
      } else if (g.snap.stack.priority !== null) g.act({ kind: 'pass', seat: g.snap.stack.priority });
      else break;
    }
    // 6 + 2 from the walls (toughness) + 3 from the Planner (power).
    expect(life - g.t.players[1].life).toBe(11);
  });

  it('attacks a wall past a small blocker that cannot kill it', () => {
    const g = toAttack(start([['Tall Wall', 'Planner'], ['Grizzly Bears']]).put(0, 'Tall Wall', 'Planner').put(1, 'Grizzly Bears'));
    expect(decide(g).answer).toEqual(expect.arrayContaining(g.field('Tall Wall')));
  });

  it('keeps a wall home when the only blocker kills it and survives', () => {
    const g = toAttack(start([['Tall Wall', 'Planner'], ['Big Wurm']]).put(0, 'Tall Wall', 'Planner').put(1, 'Big Wurm'));
    expect(decide(g).answer).not.toEqual(expect.arrayContaining(g.field('Tall Wall')));
  });
});
