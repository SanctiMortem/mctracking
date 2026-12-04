/**
 * Blocks at a table (509): the defender picks blockers, then which attacker each blocks; legality
 * comes from E4 (flying/reach, menace needs two). Menace is checked on the whole declaration, so
 * two blockers can block it and one alone is asked again.
 */
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Brute: ['Creature — Ogre', 'Menace', ['3', '3']],
  Bird: ['Creature — Bird', 'Flying', ['2', '2']],
  Spider: ['Creature — Spider', 'Reach', ['1', '4']],
  Squire: ['Creature — Human', '', ['1', '1']],
  Page: ['Creature — Human', '', ['1', '1']],
};

function toAttack(g: LiveTable) {
  for (let i = 0; i < 6 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0 });
}

describe('blocks', () => {
  it('menace: two blockers block it (each was offered, the pair is legal)', () => {
    const g = new LiveTable(CARDS, [['Brute'], ['Squire', 'Page']]).put(0, 'Brute').put(1, 'Squire', 'Page').act({ kind: 'start' });
    toAttack(g);
    g.act({ kind: 'answer', seat: 0, answer: g.field('Brute') });
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 1 });
    g.act({ kind: 'answer', seat: 1, answer: [...g.field('Squire', 1), ...g.field('Page', 1)] });
    const combat = g.snap.overlay.combat ?? null;
    // Either still in combat (damage to divide) or done: the Brute was blocked, Ana took nothing.
    if (combat) expect(combat.attackers[0].blockedBy).toHaveLength(2);
    expect(g.t.players[1].life).toBe(40);
  });

  it('menace: one blocker alone is asked again, saying why', () => {
    const g = new LiveTable(CARDS, [['Brute'], ['Squire', 'Page']]).put(0, 'Brute').put(1, 'Squire', 'Page').act({ kind: 'start' });
    toAttack(g);
    g.act({ kind: 'answer', seat: 0, answer: g.field('Brute') });
    g.act({ kind: 'answer', seat: 1, answer: g.field('Squire', 1) });
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 1 });
    expect(g.question!.text).toMatch(/Not allowed: Brute has menace/);
    g.act({ kind: 'answer', seat: 1, answer: [] });
    expect(g.t.players[1].life).toBe(37);
  });

  it('flying: only the reach creature is offered as a blocker', () => {
    const g = new LiveTable(CARDS, [['Bird'], ['Squire', 'Spider']]).put(0, 'Bird').put(1, 'Squire', 'Spider').act({ kind: 'start' });
    toAttack(g);
    g.act({ kind: 'answer', seat: 0, answer: g.field('Bird') });
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 1, among: g.field('Spider', 1) });
  });
});
