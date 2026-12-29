/**
 * No question can be left that nobody can answer (28 December 2026: blocks were being asked, a creature was sacrificed by hand, what that
 * triggered went on the stack under the question, and every answer and every pass was refused). One of each kind of question, with a card
 * moved by hand that sets something off while it is open: there is a way on at every moment after, what was set off happens once, and
 * a question about a step, or about something only being resolved, is asked again from the table as it then is (117.5, 603.3).
 */
import type { TableState } from '@/game/types';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { snapshotOf, type RulesAction } from '@/rules/engine/live';
import { wayOnFrom } from '../../../rules/scripts/invariants/wayOn';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'], Bear: ['Creature — Bear', '', ['2', '2'], 2, '{0}'], Ox: ['Creature — Ox', '', ['2', '4'], 2, '{0}'], Elk: ['Creature — Elk', '', ['3', '3'], 2, '{0}'],
  Wurm: ['Creature — Wurm', '', ['6', '6'], 2, '{0}'],
  Mourner: ['Creature — Cleric', 'Whenever another creature dies, you gain 1 life.', ['1', '1'], 1, '{0}'],
  Keener: ['Creature — Cleric', 'Whenever another creature dies, draw a card.', ['1', '1'], 1, '{0}'],
  Edict: ['Sorcery', 'Each player sacrifices a creature.', undefined, 0, '{0}'], Study: ['Sorcery', 'Draw two cards, then discard a card.', undefined, 0, '{0}'],
  Zap: ['Instant', 'Zap deals 3 damage to any target.', undefined, 0, '{0}'], Split: ['Sorcery', 'Split deals 4 damage divided as you choose among one, two, or three targets.', undefined, 0, '{0}'],
  Bolster: ['Sorcery', 'Destroy target creature. You may draw a card.', undefined, 0, '{0}'],
};
const BEHAVIOURS = { Split: { name: 'Split', faces: [{ name: 'Split', abilities: [{ kind: 'spell', effects: [{ kind: 'damage', to: { quantifier: 'any_number_target', types: ['creature'] }, amount: 4, divided: true }] }] }] } } as unknown as Record<string, CardBehaviour>;
const pass = (g: LiveTable) => g.act({ kind: 'pass', seat: g.snap.stack.priority! });
const cast = (name: string) => (g: LiveTable) => {
  g.act({ kind: 'cast', seat: 0, iid: g.hand(name), pay: { self: true } } as RulesAction);
  for (let k = 0; k < 6 && !g.snap.pending && g.snap.stack.items.length; k++) pass(g);
};
const attack = (g: LiveTable) => { for (let k = 0; k < 6 && !g.snap.pending; k++) pass(g); };
const fight = (g: LiveTable) => {
  attack(g); g.act({ kind: 'answer', seat: 0, answer: [g.field('Wurm')[0]] });
  for (let k = 0; k < 6 && !g.snap.pending; k++) pass(g);
};
/** Seat 1's permanents: LiveTable's `field` is seat 0's. */
const theirs = (g: LiveTable, name: string) => g.t.players[1].zones.battlefield.find((x) => g.t.defs[g.t.cards[x].defId].name === name)!;

const MINE = ['Mourner', 'Bear', 'Ox'];
/** [the question, who is asked, my field and hand, how it is reached, what it reads, whether the card moved is one it offers] */
const KINDS: [string, 0 | 1, string[], string[], (g: LiveTable) => void, RegExp, boolean][] = [
  ['a sacrifice', 0, MINE, ['Edict'], cast('Edict'), /sacrifice/i, false],
  ['a discard', 0, MINE, ['Study', 'Forest'], cast('Study'), /discard/i, false],
  ['a target', 0, MINE, ['Zap'], cast('Zap'), /target/i, true],
  ['dividing damage among targets', 0, MINE, ['Split'], (g) => { cast('Split')(g); if (/target/.test(g.question?.text ?? '')) g.act({ kind: 'answer', seat: 0, answer: [g.field('Bear')[0], g.field('Ox')[0]] }); }, /divide|damage/i, true],
  ['the order of triggers as something resolves', 0, [...MINE, 'Keener'], ['Bolster'], (g) => { cast('Bolster')(g); if (/target/.test(g.question!.text)) g.act({ kind: 'answer', seat: 0, answer: [g.field('Ox')[0]] }); for (let k = 0; k < 6 && !/order/.test(g.question?.text ?? ''); k++) { if (g.snap.pending) g.act({ kind: 'answer', seat: 0, answer: false }); else pass(g); } }, /order/, false],
  ['attackers', 0, MINE, [], attack, / attack /, true],
  ['blocks', 1, ['Wurm'], [], fight, /block with/, true],
  ['the discard of the cleanup step', 0, MINE, Array(9).fill('Forest'), (g) => { for (let k = 0; k < 14 && !/discard/i.test(g.question?.text ?? ''); k++) { if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] }); else pass(g); } }, /discard/i, false],
];

it.each(KINDS)('%s is being asked, and a creature is put into the graveyard by hand', (_name, seat, mine, hand, reach, words, offers) => {
  const g = new LiveTable(CARDS, [[...mine, ...hand, 'Elk', 'Elk'], ['Mourner', 'Bear', 'Ox', 'Elk', 'Elk', 'Elk']], BEHAVIOURS).put(0, ...mine).put(1, 'Mourner', 'Bear', 'Ox').act({ kind: 'start' });
  reach(g);
  expect(g.question?.text).toMatch(words);
  expect(g.snap.pending!.seat).toBe(seat);
  const bear = seat ? theirs(g, 'Bear') : g.field('Bear')[0], life = g.t.players[seat].life, was = g.snap.pending!.kind, turn = g.t.turn;
  if (offers) expect(JSON.stringify(g.question)).toContain(bear);
  // (Exiled by hand it would set nothing off. Sacrificed by hand it is the answer to "sacrifice a creature": put into the graveyard, it isn't.)
  g.act({ kind: 'manual', seat, events: [{ type: 'move', seat, iids: [bear], to: 'graveyard' }] });
  const now = g.snap;
  // A step's own question gives way to what was set off.
  if (was === 'combat' || was === 'step') { expect(now.pending).toBeUndefined(); expect(now.stack.items.map((x) => x.source.name)).toContain('Mourner'); }
  let t: TableState = g.t, again = false;
  for (let i = 0; i < 40 && t.turn === turn; i++) {
    const q = snapshotOf(t)?.pending, asked = q && snapshotOf(t)!.private[String(q.seat)]?.question;
    // (Targets already chosen keep their share of what is divided, one that left too: nothing is dealt to it, 601.2d, 608.2b.)
    if (asked && words.test(asked.text)) { again = true; if (asked.kind !== 'divide') expect(JSON.stringify(asked)).not.toContain(`"${bear}"`); }
    const on = wayOnFrom(t, g.behaviourOf);
    expect(on && 'why' in on ? on.why : 'a way on').toBe('a way on');
    if (!on || 'why' in on) break;
    t = on.next;
  }
  expect(t.turn).toBeGreaterThan(turn);
  if (was === 'combat' || was === 'step') expect(again).toBe(true);
  expect(t.players[seat].life).toBeGreaterThan(life - 7);
  expect(t.players[seat].zones.graveyard).toContain(bear);
});

it('the check itself sees a dead end', () => {
  const g = new LiveTable(CARDS, [['Bear'], ['Bear']]).put(0, 'Bear').act({ kind: 'start' });
  expect(wayOnFrom(g.t, g.behaviourOf)).toHaveProperty('next');
  // A question about a pass its player can't make.
  const rules = g.snap, forged = { ...g.t, rules: { ...rules, pending: { kind: 'replay', seat: 1, text: 'a test?', action: { kind: 'pass', seat: 1 }, answers: [] }, private: { '1': { question: { kind: 'may', seat: 1, text: 'a test?' } } } } as never };
  expect(wayOnFrom(forged, g.behaviourOf)).toEqual({ why: expect.stringMatching(/"a test\?": every answer is refused/) });
});
