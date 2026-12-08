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

describe('each opponent keeps one permanent of each type and sacrifices the rest', () => {
  const CARDS = { ...BASE, Purge: ['Sorcery', ''] as CardSpec, Golem: ['Artifact Creature — Golem', '', ['3', '3']] as CardSpec };
  const records = { Purge: spell('Purge', [{ kind: 'sacrifice_rest', who: 'each_opponent', among: { quantifier: 'each', noun: 'permanent', notTypes: ['land'] },
    keep: [{ quantifier: 'a', types: ['artifact'] }, { quantifier: 'a', types: ['creature'] }, { quantifier: 'a', types: ['enchantment'] }, { quantifier: 'a', types: ['planeswalker'] }] }]) };

  it('asks only where there is a choice; one of each kind must be kept; lands are untouched', () => {
    const g = new LiveTable(CARDS, [['Purge', 'Bear'], ['Golem', 'Relic', 'Bear', 'Ogre', 'Shrine', 'Forest']], records);
    g.put(0, 'Bear').put(1, 'Golem', 'Relic', 'Bear', 'Ogre', 'Shrine', 'Forest');
    g.act({ kind: 'start' });
    cast(g, 'Purge');
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    // The opponent picks the artifact first: the Golem (an artifact creature) or the Relic.
    let q = g.question!;
    expect(q).toMatchObject({ kind: 'choose_objects', seat: 1, min: 1, max: 1 });
    expect(q.text).toMatch(/keep an artifact; the rest are sacrificed/);
    g.act({ kind: 'answer', seat: 1, answer: [g.field('Golem', 1)[0]] });
    // Then a creature, among the ones not kept yet.
    q = g.question!;
    expect(q.kind === 'choose_objects' && q.among.sort()).toEqual([g.field('Bear', 1)[0], g.field('Ogre', 1)[0]].sort());
    g.act({ kind: 'answer', seat: 1, answer: [g.field('Ogre', 1)[0]] });
    // One enchantment: nothing to choose. No planeswalker: nothing kept for it.
    expect(g.snap.pending).toBeFalsy();
    expect(names(g, 'battlefield', 1).sort()).toEqual(['Forest', 'Golem', 'Ogre', 'Shrine']);
    expect(names(g, 'graveyard', 1).sort()).toEqual(['Bear', 'Relic']);
    // The caster's own permanents stay.
    expect(names(g, 'battlefield', 0)).toEqual(['Bear']);
  });
});

describe('a spree spell: an extra combat only in your combat phase, and a Treasure for each hit on the chosen opponent', () => {
  const CARDS = { ...BASE, Heist: ['Instant', ''] as CardSpec };
  const records = { Heist: spell('Heist', [{ kind: 'choose_modes', min: 1, max: 2, modeCosts: ['{2}{R}', '{R}'], modes: [
    [{ kind: 'untap', what: { quantifier: 'each', controller: 'you', types: ['creature'] } }, { kind: 'if', condition: { kind: 'your_combat' }, then: [{ kind: 'extra_combat' }] }],
    [{ kind: 'target', who: 'target_opponent' }, { kind: 'delayed', event: { on: 'deals_combat_damage_to_player', what: { quantifier: 'a', types: ['creature'], controller: 'you' }, player: 'target_player' }, effects: [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Treasure', types: ['artifact', 'Treasure'], tapped: true } }], repeatsUntil: 'end_of_turn' }],
  ] }]) };
  const start = (hand: string[]) => {
    const g = new LiveTable(CARDS, [[...hand, 'Bear', 'Ogre'], []], records);
    g.put(0, 'Bear', 'Ogre');
    g.act({ kind: 'start' });
    return g;
  };

  it('cast in a main phase: the creatures untap and there is no extra combat', () => {
    const g = start(['Heist']);
    cast(g, 'Heist', 0, { modes: [0] });
    settle(g);
    expect(g.snap.overlay.extraCombats ?? 0).toBe(0);
  });

  it('cast during your combat: another combat phase follows, and each creature that connects makes a tapped Treasure', () => {
    const g = start(['Heist']);
    const bear = g.field('Bear')[0], ogre = g.field('Ogre')[0];
    g.act({ kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [{ iid: bear, defender: 1 }, { iid: ogre, defender: 1 }] });
    settle(g, (q) => (q.kind === 'choose_objects' ? [] : true));
    expect(g.t.step).toBe('declare_blockers');
    cast(g, 'Heist', 0, { modes: [0, 1] });
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    expect(g.t.cards[bear].tapped).toBe(false);
    expect(g.snap.overlay.extraCombats).toBe(1);
    // Combat damage: two creatures hit the chosen opponent, two Treasures (tapped).
    for (let i = 0; i < 12 && g.t.step !== 'beginning_of_combat'; i++) {
      if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] as never });
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    expect(g.t.players[1].life).toBe(34);
    const treasures = g.field('Treasure');
    expect(treasures).toHaveLength(2);
    expect(treasures.every((x) => g.t.cards[x].tapped)).toBe(true);
    // The additional combat phase: attackers are asked again this turn.
    expect(g.t.step).toBe('beginning_of_combat');
    expect(g.t.turn).toBe(1);
  });
});
