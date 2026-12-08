/**
 * Round 3, cards M–Z: what the card lab still left "by hand" for the pod's decks, now through the
 * engine at the live table. Made-up cards; records are given directly where the reader can't word it.
 */
import { apply } from '@/game';
import { charsFor } from '@/rules/engine/characteristics';
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

const rec = (name: string, abilities: Ability[], more: { name: string; abilities: Ability[] }[] = []): CardBehaviour =>
  ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }, ...more] }) as unknown as CardBehaviour;
const spell = (name: string, effects: Effect[]) => rec(name, [{ kind: 'spell', effects }]);

const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2],
  Ogre: ['Creature — Ogre', '', ['4', '4'], 4],
  Elf: ['Creature — Elf Druid', '', ['1', '1'], 1],
  Giant: ['Creature — Giant', '', ['6', '6'], 6],
  Shock: ['Instant', 'Shock deals 2 damage to any target.'],
  Murder: ['Instant', 'Destroy target creature.'],
};

/** Answer the question being asked, or pass priority, until the stack is empty and nothing is asked. */
function settle(g: LiveTable, answer: (q: NonNullable<LiveTable['question']>) => unknown = () => true) {
  for (let i = 0; i < 60; i++) {
    const s = g.snap;
    if (s.pending) { g.act({ kind: 'answer', seat: s.pending.seat, answer: answer(g.question!) as never }); continue; }
    if (!s.stack.items.length) return g;
    g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
  }
  throw new Error('did not settle');
}
const cast = (g: LiveTable, name: string, seat = 0, more: Record<string, unknown> = {}) => g.act({ kind: 'cast', seat, iid: g.hand(name, seat), pay: { self: true }, ...more } as never);
const names = (g: LiveTable, zone: 'battlefield' | 'graveyard' | 'hand' | 'exile' | 'command', seat = 0) => g.t.players[seat].zones[zone].map((i) => g.t.defs[g.t.cards[i].defId].name);
const notes = (g: LiveTable) => g.snap.notes.join('\n');
const setup = (g: LiveTable, ...events: Parameters<typeof apply>[1][]) => { for (const e of events) { g.t = apply(g.t, e); g.log.push(e); } };
void charsFor; void setup; void notes;

describe('a number compared with the target\'s own (Mandate-style wipes)', () => {
  const CARDS = { ...BASE, Edict: ['Sorcery', ''] as CardSpec };
  const records = { Edict: spell('Edict', [{ kind: 'destroy', what: { quantifier: 'each', types: ['creature'], stat: { stat: 'power', op: '<', value: { stat: 'power', of: { quantifier: 'target', types: ['creature'], controller: 'you' } } } } }]) };

  it('targets a creature you control and destroys every creature with less power than it', () => {
    const g = new LiveTable(CARDS, [['Edict', 'Ogre', 'Bear'], ['Giant', 'Elf', 'Ogre']], records);
    g.put(0, 'Ogre', 'Bear').put(1, 'Giant', 'Elf', 'Ogre');
    g.act({ kind: 'start' });
    cast(g, 'Edict');
    // The one target is a creature you control (never an opponent's).
    expect([...(g.question as { among: string[] }).among].sort()).toEqual([...g.field('Ogre'), ...g.field('Bear')].sort());
    settle(g, (q) => (q.kind === 'choose_objects' ? [g.field('Ogre')[0]] : true));
    expect(names(g, 'battlefield').filter((n) => n !== 'Forest')).toEqual(['Ogre']);
    expect(names(g, 'battlefield', 1).sort()).toEqual(['Giant', 'Ogre']);
    expect(notes(g)).not.toMatch(/can't check/);
  });
});

describe('mana value of a card with no mana cost (202.3a)', () => {
  const CARDS = { ...BASE, Titan: ['Creature — Giant', 'When this creature enters, you may return target permanent card with mana value 3 or less from your graveyard to the battlefield.', ['6', '6'], 6] as CardSpec, Hut: ['Land', ''] as CardSpec };

  it('a land card in the graveyard has mana value 0 and is offered; a 4-drop is not', () => {
    const g = new LiveTable(CARDS, [['Titan', 'Hut', 'Ogre', 'Bear'], []]);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Hut'), g.hand('Ogre'), g.hand('Bear')], to: 'graveyard' });
    g.act({ kind: 'start' });
    cast(g, 'Titan');
    let offered: string[] = [];
    settle(g, (q) => { if (q.kind === 'choose_objects') { offered = q.among.map((i) => g.t.defs[g.t.cards[i].defId].name).sort(); return [q.among.find((i) => g.t.defs[g.t.cards[i].defId].name === 'Hut')!]; } return true; });
    expect(offered).toEqual(['Bear', 'Hut']);
    expect(names(g, 'battlefield')).toContain('Hut');
    expect(notes(g)).not.toMatch(/can't check/);
  });
});
