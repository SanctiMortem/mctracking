/**
 * The engine never freezes the table: a step that loops too long (here a spell that repeats a
 * billion times) stops with "The rules engine got stuck on …: continue by hand". Nothing of the
 * step happens, the engine proposes nothing until "Try again" (resume), and moves by hand still go.
 */
import { behaviourFor } from '@/rules/engine/catalog';
import { BUDGET, EngineStuck, tick, withBudget } from '@/rules/engine/budget';
import type { CardBehaviour, Effect } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Loop: ['Sorcery', 'You gain 1 life.', undefined, 0, '{0}'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Loot: ['Sorcery', 'Draw two cards, then discard a card.', undefined, 0, '{0}'],
  Healer: ['Creature — Cleric', 'Whenever another creature you control enters, you gain 1 life.', ['1', '1'], 1, '{W}'],
  Smasher: ['Creature — Giant', 'At the beginning of combat on your turn, destroy target artifact.', ['3', '3'], 3, '{2}{R}'],
  Crusher: ['Creature — Giant', 'At the beginning of combat on your turn, destroy target enchantment.', ['3', '3'], 3, '{2}{R}'],
};

function forever(): CardBehaviour {
  const def = { id: 'Loop', name: 'Loop', typeLine: 'Sorcery', oracleText: 'You gain 1 life.', imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null };
  const b = behaviourFor(def, {})!;
  const spell = b.faces[0].abilities.find((a) => a.kind === 'spell') as Extract<CardBehaviour['faces'][number]['abilities'][number], { kind: 'spell' }>;
  const effects: Effect[] = [{ kind: 'repeat', times: 1_000_000_000, effects: spell.effects }];
  return { ...b, faces: [{ ...b.faces[0], abilities: [{ ...spell, effects }] }] };
}

describe('the engine never locks up the table', () => {
  it('a budget stops a loop that goes round too often', () => {
    expect(() => withBudget(() => { for (;;) tick('a test loop'); })).toThrow(EngineStuck);
    expect(() => withBudget(() => { for (;;) tick('a test loop'); })).toThrow('The rules engine got stuck on a test loop');
    // Outside a step nothing is counted.
    for (let k = 0; k < BUDGET.rounds + 10; k++) tick('drawing the board');
  });

  it('a spell that repeats a billion times: stuck, nothing happens, by hand still works, Try again resumes', () => {
    const g = new LiveTable(CARDS, [['Loop', 'Bear']], { Loop: forever() }).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Loop') });
    const life = g.t.players[0].life;
    const t0 = Date.now();
    g.act({ kind: 'pass', seat: 0 });
    expect(Date.now() - t0).toBeLessThan(BUDGET.ms + 2000);
    expect(g.snap.stuck?.what).toMatch(/resolving/);
    expect(g.snap.recent).toEqual([expect.stringMatching(/^The rules engine got stuck on resolving .*: continue by hand$/)]);
    expect(g.t.players[0].life).toBe(life);
    expect(g.snap.pending).toBeUndefined();
    // The engine proposes nothing: its actions are refused with the same words.
    expect(g.refusal({ kind: 'pass', seat: 0 })).toMatch(/got stuck on .*: continue by hand/);
    // A move by hand happens as it is.
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Bear')], to: 'battlefield' }] });
    expect(g.field('Bear')).toHaveLength(1);
    // Try again: the engine runs from the table as it is now.
    g.act({ kind: 'resume', seat: 0 });
    expect(g.snap.stuck).toBeUndefined();
    expect(g.refusal({ kind: 'resume', seat: 0 })).toBe('The rules engine is running');
  });

  it('J-119: a pile of triggers that takes too long pauses between two of them, and the next pass goes on', () => {
    // How many are left on the stack after each step.
    const play = () => {
      const g = new LiveTable(CARDS, [['Healer', 'Bear'], ['Bear']]).put(0, 'Healer').act({ kind: 'start', flow: 'auto' });
      const life = g.t.players[0].life;
      const sizes: number[] = [];
      g.act({ kind: 'manual', seat: 0, events: [{ type: 'token_create', seat: 0, def: { ...g.t.defs.Bear, id: 'token:bear' }, count: 6 }] });
      sizes.push(g.snap.stack.items.length);
      for (let k = 0; k < 20 && g.snap.stack.items.length; k++) { g.act({ kind: 'pass', seat: g.snap.stack.priority! }); sizes.push(g.snap.stack.items.length); }
      expect(g.snap.stuck).toBeUndefined();
      expect(g.t.players[0].life).toBe(life + 6);
      return sizes;
    };
    expect(play()).toEqual([0]);
    const was = BUDGET.pause;
    BUDGET.pause = { active: 0, other: 0, answer: 0 };
    // (The pause holds for the whole step: one trigger for each pass.)
    try { expect(play()).toEqual([5, 4, 3, 2, 1, 0]); } finally { BUDGET.pause = was; }
  });

  it('a question asked while a spell resolves can be skipped: the engine pauses, the players carry on', () => {
    const g = new LiveTable(CARDS, [['Loot', 'Bear']]).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Loot') });
    for (let i = 0; i < 3 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: 0 });
    expect(g.snap.pending?.kind).not.toBe('replay');
    const text = g.snap.pending!.text;
    g.act({ kind: 'cancel', seat: 0 });
    expect(g.snap.stuck?.what).toBe(`the question "${text}"`);
    expect(g.snap.pending).toBeUndefined();
    g.act({ kind: 'resume', seat: 0 });
    expect(g.snap.stuck).toBeUndefined();
  });

  it('two triggers at once, neither with a legal target: both are removed and the game goes on (it used to crash on every answer)', () => {
    const g = new LiveTable(CARDS, [['Smasher', 'Crusher']]).put(0, 'Smasher', 'Crusher').act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' });
    // Gabo orders the two triggers; then each needs a target and has none.
    const q = g.question as { kind: string; items: { id: string }[] };
    expect(q.kind).toBe('order_items');
    g.act({ kind: 'answer', seat: 0, answer: q.items.map((i) => i.id) });
    expect(g.snap.stack.items).toHaveLength(0);
    expect(g.snap.notes.filter((n) => /no legal target, so the trigger is removed/.test(n))).toHaveLength(2);
    expect(g.snap.stuck).toBeUndefined();
  });

  it('solo: Resolve all clears a pile of triggers in one step, stopping at nothing to ask; at a table it is refused', () => {
    const g = new LiveTable(CARDS, [['Healer', 'Bear']]).put(0, 'Healer').act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'token_create', seat: 0, def: { ...g.t.defs.Bear, id: 'token:bear' }, count: 6 }] });
    expect(g.snap.stack.items.length).toBe(6);
    const life = g.t.players[0].life;
    g.act({ kind: 'resolve_all', seat: 0 });
    expect(g.snap.stack.items).toHaveLength(0);
    expect(g.t.players[0].life).toBe(life + 6);
    const two = new LiveTable(CARDS, [['Healer'], ['Bear']]).act({ kind: 'start' });
    expect(two.refusal({ kind: 'resolve_all', seat: 0 })).toMatch(/solo table/);
  });
});
