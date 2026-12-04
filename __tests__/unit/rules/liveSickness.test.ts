/**
 * Per-permanent turn facts (rules/state/overlay.ts turnMeta): "entered this turn" and summoning
 * sickness (302.6) at a live table, and the reader's "that entered this turn" wordings.
 */
import { readCard, readObject } from '@/rules/behaviour/read';
import { keywordMatcher } from '@/rules/oracle/analyze';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Elves: ['Creature — Elf Druid', '{T}: Add {G}.', ['1', '1'], 1, '{G}'],
  Pinger: ['Creature — Human Wizard', '{T}: This creature deals 1 damage to any target.', ['1', '1'], 1, '{G}'],
  Rusher: ['Creature — Goblin', 'Haste\n{T}: This creature deals 1 damage to any target.', ['1', '1'], 1, '{G}'],
};

describe('summoning sickness at a live table (302.6)', () => {
  it("a creature cast this turn can't use its {T} ability; one with haste can", () => {
    const g = new LiveTable(CARDS, [['Forest', 'Forest', 'Pinger', 'Rusher'], []]).put(0, 'Forest', 'Forest').act({ kind: 'start' });
    for (const n of ['Pinger', 'Rusher']) {
      g.act({ kind: 'cast', seat: 0, iid: g.hand(n), pay: { sources: [{ iid: g.field('Forest').find((f) => !g.t.cards[f].tapped)!, index: 0 }] } });
      while (g.snap.stack.items.length) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    }
    const pinger = g.field('Pinger')[0];
    expect(g.refusal({ kind: 'activate', seat: 0, iid: pinger, index: 0, targets: { t0: [{ seat: 1 }] } })).toMatch(/Pinger has summoning sickness, so it can't use \{T\} abilities yet \(302\.6\)/);
    expect(g.refusal({ kind: 'activate', seat: 0, iid: g.field('Rusher')[0], index: 1, targets: { t0: [{ seat: 1 }] } })).toBeNull();
  });
});

describe('the reader: "that entered this turn"', () => {
  const ctx = { keywords: keywordMatcher(['Flying']) };
  it('reads the trailing clause instead of dropping it', () => {
    expect(readObject('each green creature that entered this turn')).toEqual({ quantifier: 'each', types: ['creature'], colors: ['green'], enteredThisTurn: true });
    expect(readObject('each creature you control that entered the battlefield this turn')).toMatchObject({ quantifier: 'each', types: ['creature'], controller: 'you', enteredThisTurn: true });
    expect(readObject('target creature that came under your control this turn')).toMatchObject({ quantifier: 'target', types: ['creature'], controller: 'you', controlledThisTurn: true });
  });
  it("Oran-Rief's text reads as the council record has it", () => {
    const b = readCard({ oracle_id: 'o', name: 'Oran-Rief, the Vastwood', oracle_text: '{T}: Put a +1/+1 counter on each green creature that entered this turn.', type_line: 'Land' }, ctx);
    expect(b.faces[0].abilities[0]).toMatchObject({ kind: 'activated', effects: [{ kind: 'add_counters', what: { quantifier: 'each', types: ['creature'], colors: ['green'], enteredThisTurn: true }, counter: '+1/+1' }] });
  });
});
