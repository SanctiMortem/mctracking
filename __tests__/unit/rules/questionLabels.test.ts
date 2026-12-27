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
  Imp: ['Creature — Imp', '', ['1', '1'], 1, '{R}'],
  Hound: ['Creature — Dog', '', ['1', '1'], 1, '{R}'],
  Seer: ['Creature — Human Ninja', '', ['1', '1'], 1, '{B}'],
};
const RECORDS = {
  // "Whenever a creature you control deals noncombat damage to an opponent, that player discards a card." / "When Hound enters, it deals 1 damage to each opponent."
  Imp: record('Imp', [{ kind: 'triggered', event: { on: 'deals_damage', what: { quantifier: 'a', types: ['creature'], controller: 'you' }, to: 'opponent', combat: false }, effects: [{ kind: 'discard', who: 'that_player', amount: 1 }] }]),
  Hound: record('Hound', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [{ kind: 'damage', to: 'each_opponent', amount: 1 }] }]),
  // "Whenever another creature you control enters, you gain 1 life."
  Healer: record('Healer', [{ kind: 'triggered', event: ANOTHER_ENTERS, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]),
  // "Whenever another creature you control enters, draw a card."
  Bard: record('Bard', [{ kind: 'triggered', event: ANOTHER_ENTERS, effects: [{ kind: 'draw', who: 'you', amount: 1 }] }]),
  // Yuriko-like: "Whenever another creature you control enters, reveal the top card of your library and put it into
  // your hand. Each opponent loses life equal to that card's mana value."
  Seer: record('Seer', [{ kind: 'triggered', event: ANOTHER_ENTERS, effects: [
    { kind: 'reveal', who: 'you', what: 'top_of_library' },
    { kind: 'move', what: { quantifier: 'that', noun: 'card' }, from: 'library', to: 'hand' },
    { kind: 'lose_life', who: 'each_opponent', amount: { stat: 'mana_value', of: { quantifier: 'that' } } },
  ] }]),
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
    // The one of its kind also says what it does, and what set it off.
    const bard = labels.find((l) => l.startsWith('Bard'))!;
    expect(bard).toMatch(/^Bard \(trigger\) — draw.* \(Bear\)$/);
    // The question says which end resolves first.
    expect(q.text).toMatch(/order your triggers/);
    expect(q.text).toMatch(/last one goes on top and resolves first/);
  });

  it('a reveal trigger never shows the triggering creature\'s mana value as the life lost (Yuriko)', () => {
    const g = new LiveTable(CARDS, [['Seer', 'Bard', 'Bear', 'Forest'], []], RECORDS).put(0, 'Seer', 'Bard').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bear'), pay: { self: true } });
    for (let i = 0; i < 10 && g.question?.kind !== 'order_items' && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    const q = g.question;
    expect(q?.kind).toBe('order_items');
    if (q?.kind !== 'order_items') return;
    const seer = q.items.map((x) => x.label).find((l) => l.startsWith('Seer'))!;
    expect(seer).toMatch(/^Seer \(trigger\) — reveal/);
    // Bear's mana value is 2: the life lost is the revealed card's, not a number known now.
    expect(seer).not.toMatch(/\b2 life/);
    expect(seer).toMatch(/\(Bear\)$/);
  });

  it('one creature that hits two players at once: each trigger says which player, and which creature', () => {
    const g = new LiveTable(CARDS, [['Imp', 'Hound'], ['Forest'], ['Forest']], RECORDS).put(0, 'Imp').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Hound'), pay: { self: true } });
    for (let i = 0; i < 10 && g.question?.kind !== 'order_items' && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    const q = g.question;
    const names = [1, 2].map((k) => g.t.players[k].name);
    expect(q?.kind === 'order_items' && q.items.map((x) => x.label.replace(/^.*\((.*)\)$/, '$1')).sort()).toEqual(names.map((n) => `Hound, ${n}`).sort());
  });
});
