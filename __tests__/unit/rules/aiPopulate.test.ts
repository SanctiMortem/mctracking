/**
 * The computer and populate (701.36), played through the phone's driver (rules/ai/driver.ts aiStep). Its own triggers
 * at the beginning of combat are ordered by it (603.3b): with the populate on top of the one that makes the token,
 * there was nothing to copy yet and nothing happened. Records are those of Loyal Apprentice and Determined Iteration.
 */
import { apply } from '@/game/core';
import { aiStep, aiToMove } from '@/rules/ai/driver';
import { AiPlayer } from '@/rules/ai/player';
import { changedWords } from '@/components/table/refusalWords';
import { plainWords } from '@/components/table/askWords';
import { BASE, LiveTable, rec, setup, type CardSpec } from './newDecksHelpers';
import { customTokenDef } from '@/game/actions';

const CARDS: Record<string, CardSpec> = { ...BASE, Maker: ['Enchantment', '', undefined, 3], Copier: ['Enchantment', '', undefined, 2], Banner: ['Enchantment', '', undefined, 2] };
const atCombat = { on: 'step', step: 'combat', whose: 'your' };
const RECORDS = {
  Maker: rec('Maker', [{ kind: 'triggered', event: atCombat, effects: [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Thopter', power: '1', toughness: '1', types: ['artifact', 'creature', 'Thopter'], keywords: ['flying'] } }] }] as never),
  Copier: rec('Copier', [{ kind: 'triggered', event: atCombat, effects: [{ kind: 'keyword_action', name: 'populate', who: 'you', rule: '701.36' }, { kind: 'grant', what: { quantifier: 'that' }, keywords: ['haste'], duration: 'permanent' }, { kind: 'delayed', event: { on: 'step', step: 'end', whose: 'next' }, effects: [{ kind: 'sacrifice', who: 'you', what: { quantifier: 'that' } }] }] }] as never),
  Banner: rec('Banner', [{ kind: 'triggered', event: atCombat, effects: [{ kind: 'add_counters', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, counter: '+1/+1', amount: 1 }] }] as never),
};
const token = (name: string, p: string) => customTokenDef({ name, power: p, toughness: p, colors: ['R'], typeLine: `Token Creature — ${name}`, keywords: [] });

/** The computer's own turn, move by move as on the phone, until it has declared its attack. */
function combat(field: string[], tokens: [string, string][] = []) {
  const g = new LiveTable(CARDS, [[...field], ['Bear']], RECORDS).put(0, ...field);
  for (const [name, p] of tokens) setup(g, { type: 'token_create', seat: 0, def: token(name, p), count: 1 });
  g.act({ kind: 'start' });
  const ais = [0, 1].map((s) => new AiPlayer(s, g.behaviourOf));
  const notes: string[] = [];
  for (let i = 0; i < 60 && g.t.turn === 1 && !['declare_attackers', 'declare_blockers', 'combat_damage', 'main2', 'end'].includes(g.t.step ?? ''); i++) {
    const seat = [0, 1].find((s) => aiToMove(g.t, s));
    if (seat === undefined) break;
    g.t = aiStep(g.t, seat, ais[seat], g.behaviourOf)!.events.reduce(apply, g.t);
    notes.push(...g.snap.notes.filter((n) => !notes.includes(n)));
  }
  const mine = g.t.players[0].zones.battlefield.filter((i) => g.t.cards[i].isToken);
  return { names: mine.map((i) => g.t.defs[g.t.cards[i].defId].name).sort(), counters: mine.map((i) => g.t.cards[i].counters['+1/+1'] ?? 0), notes };
}

it.each([[['Maker', 'Copier']], [['Copier', 'Maker']]])('%s, whichever came first: the token is made, then copied', (field) => {
  expect(combat(field).names).toEqual(['Thopter', 'Thopter']);
});

it.each([[['Maker', 'Banner', 'Copier']], [['Copier', 'Maker', 'Banner']]])('%s: made, copied, then both get the counter', (field) => {
  expect(combat(field)).toMatchObject({ names: ['Thopter', 'Thopter'], counters: [1, 1] });
});

it('with one token out it copies that one; with several it picks the best', () => {
  expect(combat(['Copier'], [['Goblin', '1']]).names).toEqual(['Goblin', 'Goblin']);
  expect(combat(['Copier'], [['Goblin', '1'], ['Dragon', '5']]).names).toEqual(['Dragon', 'Dragon', 'Goblin']);
});

it('with no creature token nothing is made, and the players are told why', () => {
  const r = combat(['Copier']);
  expect(r.names).toEqual([]);
  const said = r.notes.map((n) => changedWords(plainWords(n))).filter(Boolean);
  expect(said).toEqual([expect.stringMatching(/^Copier: .+ has no creature token to copy, so populate does nothing$/)]);
});
