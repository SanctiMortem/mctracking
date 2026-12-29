/**
 * Combat damage is dealt and the attackers are still attacking: the players of that combat have priority once more, in
 * the damage step and at end of combat (510.3, 511.1), and can use what works on attacking creatures only. The
 * auto-pass stops there for an ability on the table that needs this combat (rules/engine/needsCombat.ts) and could really
 * be used; for nothing else. Made-up cards.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import type { PassLevel } from '@/rules/engine/live';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Swell: ['Instant', 'Target creature gets +3/+3 until end of turn.', undefined, 1, '{G}'],
  Bear: ['Creature — Bear', '', ['2', '2']],
  Duelist: ['Creature — Human', 'Double strike', ['2', '2']],
  Retreat: ['Enchantment', '{0}: Remove target attacking creature you control from combat and untap it.'],
  Dear: ['Enchantment', '{5}: Tap target attacking creature.'],
  Net: ['Enchantment', '{0}: Tap target attacking creature.'],
  Costly: ['Enchantment', '{5}: Remove target attacking creature you control from combat and untap it.'],
  Library: ['Enchantment', '{0}: You gain 1 life.'],
  Charge: ['Enchantment', 'Discard a land card: Tap target attacking creature.'],
  // (No record, and words the reader leaves as they are.)
  Unread: ['Enchantment', '{0}: Remove target attacking creature you control from combat and untap it.'],
};
/** (The reader has no words for "from combat and untap it": what these two do is written out.) */
const pullBack = (mana: string) => ({ name: 'Retreat', faces: [{ name: 'Retreat', abilities: [{ kind: 'activated', costs: [{ kind: 'mana', mana }], isManaAbility: false,
  effects: [{ kind: 'remove_from_combat', what: { quantifier: 'target', types: ['creature'], is: ['attacking'], controller: 'you' } }, { kind: 'untap', what: { quantifier: 'that' } }] }] }] }) as unknown as CardBehaviour;
interface Fight { mine?: string[]; hers?: string[]; hand?: string[]; level?: PassLevel; flow?: boolean; hold?: 'could'; attacker?: string; seats?: number; block?: boolean; at?: (g: LiveTable, seat: number, step: string) => boolean }

/** Gabo attacks Ana; the stops with nothing on the stack from the first combat damage to the second main phase. */
function fight({ mine = [], hers = [], hand = [], level, flow = true, hold, attacker = 'Bear', seats = 2, block = false, at = () => false }: Fight) {
  const g = new LiveTable(CARDS, [[attacker, ...mine, ...hand], ['Bear', ...hers, ...hand], ['Net'], []].slice(0, seats), { Retreat: pullBack('{0}'), Costly: pullBack('{5}') });
  g.put(0, attacker).put(1, 'Bear');
  for (const n of mine) g.put(0, n);
  for (const n of hers) g.put(1, n);
  if (seats > 2) g.put(2, 'Net');
  g.act({ kind: 'start', ...(flow ? { flow: 'auto' as const } : {}) });
  if (level) for (const p of g.t.players) g.act({ kind: 'pass_level', seat: p.seat, level });
  if (hold) g.act({ kind: 'hold', seat: 0, on: true, mode: hold } as never);
  const seen: string[] = [], turn = g.t.turn;
  if (g.t.step === 'main1') g.act({ kind: 'pass', seat: 0 });
  for (let i = 0; i < 60 && g.t.step !== 'main2' && g.t.turn === turn; i++) {
    const q = g.question;
    if (q?.kind === 'choose_objects') g.act({ kind: 'answer', seat: q.seat, answer: /block/.test(q.text) ? (block ? g.field('Bear', 1) : []) : g.field(attacker) });
    else if (q) g.act({ kind: 'answer', seat: q.seat, answer: q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /Ana/.test(o))) : true } as never);
    else {
      const s = g.snap.stack.priority!, step = g.t.step!;
      if (!g.snap.stack.items.length && (step === 'combat_damage' || step === 'end_of_combat')) { seen.push(`${s}@${step}`); if (at(g, s, step)) continue; }
      g.act({ kind: 'pass', seat: s });
    }
  }
  return { g, seen };
}
const both = ['0@combat_damage', '0@end_of_combat'];
const retreat = (when: string) => (g: LiveTable, seat: number, step: string) => {
  if (seat !== 0 || step !== when || !g.t.cards[g.field('Bear')[0]].tapped) return false;
  g.act({ kind: 'activate', seat: 0, iid: g.field('Retreat')[0], index: 0 });
  if (g.question) g.act({ kind: 'answer', seat: 0, answer: g.field('Bear') });
  return true;
};

it.each<[string, Fight]>([['by default', {}], ['passing everything', { level: 'casts' }], ['when I could respond', { level: 'respond' }], ['holding when I could answer', { hold: 'could' }], ['a game without the auto-pass', { flow: false }]])(
  'the attacker with something to use on an attacking creature stops after combat damage and at end of combat: %s', (_n, o) => {
    expect(fight({ mine: ['Retreat'], ...o }).seen).toEqual(both);
  });

it.each(['combat_damage', 'end_of_combat'])('taken out of combat in %s: untapped, no longer attacking, the damage stays, and nothing more to stop for', (when) => {
  const { g, seen } = fight({ mine: ['Retreat'], at: retreat(when) });
  expect(g.t.players[1].life).toBe(38);
  expect(g.t.cards[g.field('Bear')[0]].tapped).toBe(false);
  expect(g.t.step).toBe('main2');
  expect(seen.at(-1)).toBe(`0@${when}`);
});

it('double strike: after the first damage, after the second and at end of combat', () => {
  expect(fight({ mine: ['Retreat'], attacker: 'Duelist' }).seen).toEqual(['0@combat_damage', ...both]);
});

it('the player attacked gets it too, after the attacker; the others at the table do not', () => {
  expect(fight({ hers: ['Net'] }).seen).toEqual(['1@combat_damage', '1@end_of_combat']);
  expect(fight({ mine: ['Retreat'], hers: ['Net'], seats: 3 }).seen).toEqual(['0@combat_damage', '1@combat_damage', '0@end_of_combat', '1@end_of_combat']);
  expect(fight({ hers: ['Net'], level: 'casts' }).seen).toEqual([]);
});

it('nobody without something to use there is stopped: nothing, cards in hand only, or too little mana', () => {
  expect(fight({}).seen).toEqual([]);
  expect(fight({ hand: ['Swell', 'Forest'] }).seen).toEqual([]);
  expect(fight({ mine: ['Costly'] }).seen).toEqual([]);
  expect(fight({ mine: ['Dear'] }).seen).toEqual([]);
});

it('something that works as well in the main phase is no reason to stop, and a card without a record is judged by its words', () => {
  expect(fight({ mine: ['Library'], hers: ['Library'] }).seen).toEqual([]);
  expect(fight({ mine: ['Unread'] }).seen).toEqual(both);
});

it('the computer is not stopped', () => {
  expect(fight({ mine: ['Retreat'], level: 'computer' }).seen).toEqual([]);
});

it('every attacker gone: there is no such moment left to stop for', () => {
  const { g, seen } = fight({ mine: ['Retreat'], block: true });
  expect(g.field('Bear')).toEqual([]);
  expect(seen).toEqual([]);
});

it("a cost that takes a kind of card from the hand: the stop doesn't say whether that card is there", () => {
  const stops = (hand: string[]) => fight({ mine: ['Charge'], hand }).seen.filter((x) => x.startsWith('0@'));
  expect(stops(['Swell'])).toEqual(both);
  expect(stops(['Forest'])).toEqual(both);
});

it('"End turn" goes past the attacker\'s own stops, never past those of the player attacked', () => {
  const g = new LiveTable(CARDS, [['Bear', 'Retreat'], ['Net']], { Retreat: pullBack('{0}') }).put(0, 'Bear').put(0, 'Retreat').put(1, 'Net');
  g.act({ kind: 'start', flow: 'auto' });
  for (let i = 0; i < 20 && g.t.step !== 'declare_blockers'; i++) {
    const q = g.question;
    if (q) g.act({ kind: 'answer', seat: q.seat, answer: q.kind === 'choose_objects' && q.seat === 0 ? g.field('Bear') : q.kind === 'choose_option' ? 0 : [] });
    else g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  }
  while (g.snap.stack.priority !== 0) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
  const seen: string[] = [];
  for (let i = 0; i < 10 && g.t.turn === 1 && !g.question; i++) { seen.push(`${g.snap.stack.priority}@${g.t.step}`); g.act({ kind: 'pass', seat: g.snap.stack.priority! }); }
  expect(seen.filter((x) => /combat/.test(x))).toEqual(['1@combat_damage', '1@end_of_combat']);
});
