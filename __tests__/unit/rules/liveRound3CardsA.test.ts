/**
 * Round 3, cards A: the pod's deck cards the card lab still left "by hand", at the live table.
 * Made-up cards with the same wording or the same record shape (never a printed card's text).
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
  Relic: ['Artifact', '', undefined, 2],
  Shrine: ['Enchantment', '', undefined, 2],
};

/** Answer the question being asked, or pass priority, until the stack is empty and nothing is asked. */
function settle(g: LiveTable, answer: (q: NonNullable<LiveTable['question']>) => unknown = () => true) {
  for (let i = 0; i < 80; i++) {
    const s = g.snap;
    if (s.pending) { g.act({ kind: 'answer', seat: s.pending.seat, answer: answer(g.question!) as never }); continue; }
    if (!s.stack.items.length) return g;
    g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
  }
  throw new Error('did not settle');
}
const cast = (g: LiveTable, name: string, seat = 0, more: object = {}) => g.act({ kind: 'cast', seat, iid: g.hand(name, seat), pay: { self: true }, ...more });
const names = (g: LiveTable, zone: 'battlefield' | 'graveyard' | 'hand' | 'exile' | 'command' | 'library', seat = 0) => g.t.players[seat].zones[zone].map((i) => g.t.defs[g.t.cards[i].defId].name);
const notes = (g: LiveTable) => g.snap.notes.join('\n');
const chars = (g: LiveTable, iid: string) => charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(iid)!;
const setup = (g: LiveTable, ...events: Parameters<typeof apply>[1][]) => { for (const e of events) { g.t = apply(g.t, e); g.log.push(e); } return g; };
void spell; void names; void notes; void chars; void setup; void cast;

describe('waterbend (701.67)', () => {
  const CARDS = { ...BASE, Floe: ['Enchantment', ''] as CardSpec };
  const records = { Floe: rec('Floe', [{ kind: 'activated', costs: [{ kind: 'keyword', name: 'waterbend', param: '{3}' }], effects: [{ kind: 'draw', who: 'you', amount: 1 }], isManaAbility: false }]) };

  it('asks which artifacts and creatures to tap, each paying {1}; the rest is mana', () => {
    const g = new LiveTable(CARDS, [['Floe', 'Bear', 'Relic', 'Elf', 'Shrine'], []], records);
    g.put(0, 'Floe', 'Bear', 'Relic', 'Elf', 'Shrine');
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Floe')[0], index: 0 });
    const q = g.question!;
    expect(q.kind).toBe('choose_objects');
    if (q.kind !== 'choose_objects') return;
    // Only untapped artifacts and creatures can help (not the enchantments).
    expect(q.among.sort()).toEqual([g.field('Bear')[0], g.field('Relic')[0], g.field('Elf')[0]].sort());
    expect(q.max).toBe(3);
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Bear')[0], g.field('Relic')[0]] });
    expect(g.t.cards[g.field('Bear')[0]].tapped).toBe(true);
    expect(g.t.cards[g.field('Relic')[0]].tapped).toBe(true);
    expect(g.t.cards[g.field('Elf')[0]].tapped).toBe(false);
    expect(notes(g)).toMatch(/waterbend, 2 permanents tapped paid \{2\}/);
    expect(notes(g)).not.toMatch(/by hand \(waterbend/);
    const hand = g.t.players[0].zones.hand.length;
    settle(g);
    expect(g.t.players[0].zones.hand.length).toBe(hand + 1);
  });
});
