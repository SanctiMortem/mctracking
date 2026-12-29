/**
 * No question can be left that nobody can answer (28 December 2026: blocks were being asked, a creature was sacrificed by hand, what that
 * triggered went on the stack under the question, and every answer and every pass was refused). One of each kind of question, with a card
 * moved by hand that sets something off while it is open: there is a way on at every moment after, what was set off happens once, and
 * a question about a step, or about something only being resolved, is asked again from the table as it then is (117.5, 603.3).
 */
import type { TableState } from '@/game/types';
import { viewFor } from '@/game/view';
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
const MORE: Record<string, CardSpec> = { Rite: ['Sorcery', 'Sacrifice a creature. Scry 2. Draw a card, then discard a card.', undefined, 0, '{0}'], Rote: ['Sorcery', 'Sacrifice a creature. Draw a card, then discard a card. Scry 2.', undefined, 0, '{0}'] };
MORE.Offer = ['Sorcery', 'You may sacrifice a creature. You may draw a card. Scry 2.', undefined, 0, '{0}'];
const BEHAVIOURS = { Split: { name: 'Split', faces: [{ name: 'Split', abilities: [{ kind: 'spell', effects: [{ kind: 'damage', to: { quantifier: 'any_number_target', types: ['creature'] }, amount: 4, divided: true }] }] }] },
  Offer: { name: 'Offer', faces: [{ name: 'Offer', abilities: [{ kind: 'spell', effects: [{ kind: 'may', who: 'you', effects: [{ kind: 'sacrifice', who: 'you', what: { quantifier: 'a', types: ['creature'] } }] }, { kind: 'may', who: 'you', effects: [{ kind: 'draw', who: 'you', amount: 1 }] }, { kind: 'scry', who: 'you', amount: 2 }] }] }] } } as unknown as Record<string, CardBehaviour>;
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

it('a creature put onto the battlefield by hand makes an earlier choice a real one: it is asked, never given the answer to another question', () => {
  const g = new LiveTable({ ...CARDS, ...MORE }, [['Bear', 'Rite', ...Array(12).fill('Elk')], ['Bear']], BEHAVIOURS).put(0, 'Bear').act({ kind: 'start' });
  cast('Rite')(g);
  // (One creature to sacrifice: nothing to choose, 609.3. The first question is the scry.)
  expect(g.question?.text).toMatch(/scry|top/i);
  g.act({ kind: 'answer', seat: 0, answer: { top: [], away: (g.question as { cards: string[] }).cards } });
  expect(g.question?.text).toMatch(/discard/i);
  const elk = g.hand('Elk'), bear = g.field('Bear')[0];
  g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [elk], to: 'battlefield' }] });
  const seen: string[] = [];
  for (let i = 0; i < 8 && g.snap.pending; i++) {
    const q = g.question!;
    seen.push(q.text);
    g.act({ kind: 'answer', seat: 0, answer: q.kind === 'choose_objects' ? [q.among.includes(bear) ? bear : q.among[0]] : { top: [], away: (q as { cards: string[] }).cards } });
  }
  expect(seen.some((x) => /sacrifice/i.test(x))).toBe(true);
  expect(g.t.players[0].zones.graveyard).toContain(bear);
  expect(g.t.players[0].zones.battlefield).toContain(elk);
  expect(g.snap.stack.items).toHaveLength(0);
});

it('nor the answer to a question of the same shape: the card discarded is not the creature sacrificed', () => {
  const g = new LiveTable({ ...CARDS, ...MORE }, [['Bear', 'Rote', ...Array(12).fill('Elk')], ['Bear']], BEHAVIOURS).put(0, 'Bear').act({ kind: 'start' });
  cast('Rote')(g);
  expect(g.question?.text).toMatch(/discard/i);
  const [gone, elk] = (g.question as { among: string[] }).among, bear = g.field('Bear')[0];
  g.act({ kind: 'answer', seat: 0, answer: [gone] });
  expect(g.question?.text).toMatch(/scry|top/i);
  g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [elk], to: 'battlefield' }] });
  const seen: string[] = [];
  for (let i = 0; i < 8 && g.snap.pending; i++) {
    const q = g.question!;
    seen.push(q.text);
    g.act({ kind: 'answer', seat: 0, answer: q.kind === 'choose_objects' ? [q.among.includes(bear) ? bear : gone] : { top: [], away: (q as { cards: string[] }).cards } });
  }
  expect(seen.some((x) => /sacrifice/i.test(x))).toBe(true);
  expect(g.t.players[0].zones.graveyard).toEqual(expect.arrayContaining([bear, gone]));
  expect(g.t.players[0].zones.battlefield).toContain(elk);
});

it('nor a yes to a question that is answered yes or no too: "you may draw" is not "you may sacrifice"', () => {
  const g = new LiveTable({ ...CARDS, ...MORE }, [['Offer', ...Array(14).fill('Elk')], ['Bear']], BEHAVIOURS).act({ kind: 'start' });
  cast('Offer')(g);
  const seen: string[] = [];
  // (No creature: the first question, if it is asked at all, is no; the draw is yes.)
  for (let i = 0; i < 4 && g.snap.pending && !/scry/i.test(g.question!.text); i++) { seen.push(g.question!.text); g.act({ kind: 'answer', seat: 0, answer: /draw/i.test(g.question!.text) }); }
  expect(seen.map((x) => (/draw/i.test(x) ? 'draw' : 'sacrifice'))).toEqual(['draw']);
  expect(g.question?.text).toMatch(/scry/i);
  // What the engine keeps to tell them apart is sent to nobody, the asked player included.
  expect(g.snap.pending).toMatchObject({ id: expect.any(String), ids: [expect.any(String)] });
  for (const v of [0, 1, null] as const) expect(Object.entries((viewFor(g.t, v).rules as unknown as { pending: object }).pending).filter(([k, x]) => (k === 'id' || k === 'ids') && x !== undefined)).toEqual([]);
  const elk = g.hand('Elk');
  g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [elk], to: 'battlefield' }] });
  const again: string[] = [];
  for (let i = 0; i < 6 && g.snap.pending; i++) {
    const q = g.question!;
    again.push(q.text);
    g.act({ kind: 'answer', seat: 0, answer: q.kind === 'may' || q.kind === 'pay' ? /draw/i.test(q.text) : { top: [], away: (q as { cards: string[] }).cards } });
  }
  expect(again.filter((x) => /sacrifice/i.test(x))).toHaveLength(1);
  expect(again.filter((x) => /draw/i.test(x))).toHaveLength(1);
  expect(g.t.players[0].zones.battlefield).toContain(elk);
  expect(g.snap.stack.items).toHaveLength(0);
});

it('a table saved before the answers knew their questions goes on as it did', () => {
  const g = new LiveTable({ ...CARDS, ...MORE }, [['Bear', 'Rote', ...Array(12).fill('Elk')], ['Bear']], BEHAVIOURS).put(0, 'Bear').act({ kind: 'start' });
  cast('Rote')(g);
  g.act({ kind: 'answer', seat: 0, answer: [(g.question as { among: string[] }).among[0]] });
  const { id: _i, ids: _s, ...pending } = g.snap.pending as unknown as Record<string, unknown>;
  void _i; void _s;
  g.t = { ...g.t, rules: { ...g.snap, pending } as never };
  g.act({ kind: 'answer', seat: 0, answer: { top: [], away: (g.question as { cards: string[] }).cards } });
  expect(g.snap.pending).toBeUndefined();
  expect(g.snap.stack.items).toHaveLength(0);
});

it('moving on to the second main phase from the attack still asks the attacked player for their blocks', () => {
  const g = new LiveTable(CARDS, [['Wurm', 'Zap', 'Elk'], ['Bear', 'Elk', 'Elk']], BEHAVIOURS).put(0, 'Wurm').put(1, 'Bear').act({ kind: 'start' });
  attack(g); g.act({ kind: 'answer', seat: 0, answer: [g.field('Wurm')[0]] });
  // (With something to cast they are stopped here.)
  expect(g.t.step).toBe('declare_attackers');
  g.act({ kind: 'advance', seat: 0, until: 'main2' });
  expect(g.snap.pending?.seat).toBe(1);
  expect(g.question?.text).toMatch(/block with/);
  g.act({ kind: 'answer', seat: 1, answer: [] });
  // (They still have the instant: the next stop is theirs.)
  expect(g.t.step).toBe('declare_blockers');
  expect(g.snap.pending).toBeUndefined();
});

it('the check itself sees a dead end', () => {
  const g = new LiveTable(CARDS, [['Bear'], ['Bear']]).put(0, 'Bear').act({ kind: 'start' });
  expect(wayOnFrom(g.t, g.behaviourOf)).toHaveProperty('next');
  // A question about a pass its player can't make.
  const rules = g.snap, forged = { ...g.t, rules: { ...rules, pending: { kind: 'replay', seat: 1, text: 'a test?', action: { kind: 'pass', seat: 1 }, answers: [] }, private: { '1': { question: { kind: 'may', seat: 1, text: 'a test?' } } } } as never };
  expect(wayOnFrom(forged, g.behaviourOf)).toEqual({ why: expect.stringMatching(/"a test\?": every answer is refused/) });
});
