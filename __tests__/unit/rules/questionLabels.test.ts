/**
 * Two labels the audit named as untested (commit 527ce80):
 *  - Phyrexian mana (107.4f): with two or more Phyrexian symbols each "pay 2 life" question says which one
 *    it is ("(1 of 2)", "(2 of 2)"); with one there is no count.
 *  - Trigger order (603.3b): triggers with the same name are told apart by what they do, and each one names
 *    what set it off when that isn't its own source.
 * Made-up cards only.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

const record = (name: string, abilities: unknown[]) => ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as unknown as CardBehaviour;
const ANOTHER_ENTERS = { on: 'enters', what: { quantifier: 'another', types: ['creature'], controller: 'you' } };

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Mutant: ['Creature — Phyrexian Beast', '', ['3', '3'], 2, '{G/P}{G/P}'],
  Sprout: ['Creature — Phyrexian Plant', '', ['1', '1'], 2, '{1}{G/P}'],
  Healer: ['Creature — Human Cleric', '', ['1', '1'], 1, '{W}'],
  Bard: ['Creature — Human Bard', '', ['1', '1'], 1, '{U}'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
};
const RECORDS = {
  // "Whenever another creature you control enters, you gain 1 life."
  Healer: record('Healer', [{ kind: 'triggered', event: ANOTHER_ENTERS, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]),
  // "Whenever another creature you control enters, draw a card."
  Bard: record('Bard', [{ kind: 'triggered', event: ANOTHER_ENTERS, effects: [{ kind: 'draw', who: 'you', amount: 1 }] }]),
};

describe('Phyrexian mana: which symbol each question is about (107.4f)', () => {
  it('two symbols: "(1 of 2)" then "(2 of 2)"; 2 life each', () => {
    const g = new LiveTable(CARDS, [['Mutant']], RECORDS).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Mutant') });
    expect(g.question).toMatchObject({ kind: 'pay', costs: '2 life' });
    expect(g.question!.text).toMatch(/pay 2 life for \{G\/P\} \(1 of 2\) instead of \{G\}\?/);
    g.act({ kind: 'answer', seat: 0, answer: true });
    expect(g.question!.text).toMatch(/pay 2 life for \{G\/P\} \(2 of 2\) instead of \{G\}\?/);
    g.act({ kind: 'answer', seat: 0, answer: true });
    expect(g.t.players[0].life).toBe(36);
    expect(g.stackNames()).toEqual(['Mutant']);
  });

  it('one symbol: no count', () => {
    const g = new LiveTable(CARDS, [['Sprout', 'Forest']], RECORDS).put(0, 'Forest').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Forest')[0], index: 0 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Sprout') });
    expect(g.question).toMatchObject({ kind: 'pay' });
    expect(g.question!.text).toMatch(/pay 2 life for \{G\/P\} instead of \{G\}\?/);
    expect(g.question!.text).not.toMatch(/of 1\)/);
  });
});

describe('trigger order labels (603.3b)', () => {
  it('twins say what they do; each names the creature that set it off', () => {
    const g = new LiveTable(CARDS, [['Healer', 'Healer', 'Bard', 'Bear']], RECORDS).put(0, 'Healer', 'Healer', 'Bard').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bear'), pay: { self: true } });
    for (let i = 0; i < 10 && g.question?.kind !== 'order_items' && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    const q = g.question;
    expect(q?.kind).toBe('order_items');
    if (q?.kind !== 'order_items') return;
    const labels = q.items.map((x) => x.label);
    expect(labels).toHaveLength(3);
    const healers = labels.filter((l) => l.startsWith('Healer'));
    expect(healers).toHaveLength(2);
    // The twins: what they do, then what set them off.
    for (const l of healers) expect(l).toMatch(/^Healer \(trigger\) — .*gain 1 life.* \(Bear\)$/);
    // The one of its kind: no "does" part, but what set it off.
    const bard = labels.find((l) => l.startsWith('Bard'))!;
    expect(bard).toMatch(/^Bard \(trigger\) \(Bear\)$/);
  });
});
