/**
 * Combat damage at a table, shown then dealt (510): after blocks the attacking player is asked how
 * to divide damage when the rules leave a choice (510.1c: any division among two or more blockers,
 * no assignment order; 702.19b: a trampler lethal to each blocker first), else shown the plan and
 * deals it. What was dealt stays readable by every phone until the turn's cleanup.
 */
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Maw: ['Creature — Dinosaur', 'Trample', ['6', '6']],
  Wurm: ['Creature — Wurm', '', ['6', '4']],
  Kaalia: ['Creature — Human', '', ['2', '2']],
  Bear: ['Creature — Bear', '', ['2', '2']],
};

function attackAndBlock(attackers: string[], blocks: number) {
  const g = new LiveTable(CARDS, [attackers, ['Bear', 'Bear']]).put(0, ...attackers).put(1, 'Bear', 'Bear').act({ kind: 'start' });
  for (let i = 0; i < 6 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  g.act({ kind: 'answer', seat: 0, answer: attackers.flatMap((n) => g.field(n)) });
  const bears = g.field('Bear', 1).slice(0, blocks);
  g.act({ kind: 'answer', seat: 1, answer: bears });
  // Each Bear blocks the first attacker (asked only when there's a choice of attacker).
  while (g.question?.kind === 'choose_option' && g.question.seat === 1) g.act({ kind: 'answer', seat: 1, answer: 0 });
  return { g, bears };
}

describe('combat damage, shown then dealt', () => {
  it('a trampler blocked by two: the attacker divides; lethal to each Bear first; an illegal division is asked again', () => {
    const { g, bears } = attackAndBlock(['Maw', 'Kaalia'], 2);
    const q = g.question!;
    expect(q).toMatchObject({ kind: 'divide', seat: 0, total: 6, preset: [2, 2, 2] });
    if (q.kind !== 'divide') throw new Error();
    expect(q.parts).toEqual([
      { id: bears[0], label: 'Bear (2/2)', need: 2 },
      { id: bears[1], label: 'Bear (2/2)', need: 2 },
      { id: 'p1', label: 'Ana', past: true },
    ]);
    expect(q.text).toMatch(/Gabo: divide Maw's 6 damage — trample: lethal to each blocker first/);
    // The rest of combat, shown beside it.
    expect(q.plan).toEqual(['Unblocked: Kaalia deals 2 to Ana', 'Bear deals 2 to Maw', 'Bear deals 2 to Maw']);
    // Everyone sees what's being decided.
    expect(g.snap.pending?.text).toMatch(/divide Maw's 6 damage/);
    g.act({ kind: 'answer', seat: 0, answer: [1, 1, 4] });
    expect(g.question?.text).toMatch(/^Not allowed: Maw: trample needs lethal damage on each blocker before any goes past them \(702\.19b\)/);
    g.act({ kind: 'answer', seat: 0, answer: [2, 2, 2] });
    expect(g.t.players[1].life).toBe(36);
    expect(g.field('Bear', 1)).toHaveLength(0);
    expect(g.t.step).toBe('main2');
    // What was dealt, readable on every phone until cleanup.
    expect(g.snap.overlay.lastCombat?.dealt?.map((d) => [d.sourceName, d.kind, d.amount, d.toName ?? `seat ${'seat' in d.to ? d.to.seat : ''}`])).toEqual([
      ['Maw', 'blocked', 2, 'Bear'], ['Maw', 'blocked', 2, 'Bear'], ['Maw', 'trample', 2, 'seat 1'], ['Kaalia', 'unblocked', 2, 'seat 1'], ['Bear', 'blocker', 2, 'Maw'], ['Bear', 'blocker', 2, 'Maw'],
    ]);
  });

  it('no trample, two blockers: all 6 on one Bear is allowed (no damage assignment order since 2024)', () => {
    const { g, bears } = attackAndBlock(['Wurm'], 2);
    expect(g.question).toMatchObject({ kind: 'divide', total: 6, preset: [2, 4] });
    expect(g.question?.text).toMatch(/in any amounts you like \(510\.1c\)/);
    g.act({ kind: 'answer', seat: 0, answer: [0, 6] });
    expect(g.field('Bear', 1)).toEqual([bears[0]]);
    expect(g.field('Wurm')).toHaveLength(0); // 4 damage from the two Bears
  });

  it('one blocker, no choice: the attacker is shown the plan and deals it', () => {
    const { g } = attackAndBlock(['Kaalia'], 1);
    expect(g.question).toMatchObject({ kind: 'choose_option', seat: 0, options: ['Deal combat damage'], text: 'Combat damage: Kaalia deals 2 to Bear · Bear deals 2 to Kaalia' });
    g.act({ kind: 'answer', seat: 0, answer: 0 });
    expect(g.field('Kaalia')).toHaveLength(0);
    expect(g.replayed()).toEqual(g.t);
  });
});

describe('what was dealt, when the attacker dies', () => {
  it('is still there after combat', () => {
    const { g } = attackAndBlock(['Kaalia'], 1);
    g.act({ kind: 'answer', seat: 0, answer: 0 });
    expect(g.field('Kaalia')).toHaveLength(0);
    expect(g.snap.overlay.lastCombat?.dealt?.map((d) => d.sourceName)).toEqual(['Kaalia', 'Bear']);
  });
});
