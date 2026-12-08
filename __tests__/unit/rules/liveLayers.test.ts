/**
 * Layers at the live table (613): within a layer effects apply in timestamp order whether they come
 * from a static ability or from a resolved spell (613.7); a permanent that loses all abilities stops
 * its own anthem (613.1f, 613.8) but keeps what it did in earlier layers (613.6) and the rules a
 * spell put on it; a control-changing Aura (layer 2); base power/toughness set, then counters and
 * pumps on top (7b, 7c); "can't have flying".
 *
 * Made-up cards; records are given directly (the vocabulary of rules/behaviour/types.ts).
 */
import { apply } from '@/game';
import type { TableEvent } from '@/game';
import type { Ability, CardBehaviour, Effect, ObjectSpec, StaticEffect } from '@/rules/behaviour/types';
import { charsFor } from '@/rules/engine/characteristics';
import { LiveTable, type CardSpec } from './liveTable';

const rec = (name: string, abilities: Ability[]): CardBehaviour =>
  ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as unknown as CardBehaviour;
const spell = (name: string, effects: Effect[]) => rec(name, [{ kind: 'spell', effects }]);
const stat = (effect: StaticEffect): Ability => ({ kind: 'static', effect });
const aura = (name: string, ...abilities: Ability[]) => rec(name, [{ kind: 'keyword', name: 'enchant', param: 'creature' } as Ability, ...abilities]);
const target: ObjectSpec = { quantifier: 'target', types: ['creature'] };

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2],
  Ogre: ['Creature — Ogre', '', ['4', '4'], 4],
  Hawk: ['Creature — Bird', 'Flying', ['1', '1'], 1],
  Murder: ['Instant', 'Destroy target creature.'],
  Growth: ['Instant', 'Target creature gets +3/+3 until end of turn.'],
  // "Enchanted creature has base power and toughness 1/1."
  Shrink: ['Enchantment — Aura', 'Enchant creature'],
  // "Target creature has base power and toughness 5/5 until end of turn."
  Enlarge: ['Instant', ''],
  // "Target creature gains flying until end of turn."
  Wings: ['Instant', ''],
  // "Creatures lose flying."
  Gravity: ['Enchantment', ''],
  // "Other Bears you control get +1/+1."
  'Bear Lord': ['Creature — Bear', '', ['2', '2'], 3],
  // "Target creature loses all abilities until end of turn."
  Hollow: ['Instant', ''],
  // "Target creature can't block this turn."
  Daze: ['Instant', ''],
  // "Nontoken creatures you control are Forest lands in addition to their other types."
  Soul: ['Creature — Elemental', '', ['3', '3'], 5],
  // "You control enchanted creature."
  Leash: ['Enchantment — Aura', 'Enchant creature'],
  // "Gain control of target creature until end of turn."
  Threat: ['Sorcery', ''],
  // "Creatures your opponents control can't have or gain flying."
  Net: ['Enchantment', ''],
};
const RECORDS = {
  Shrink: aura('Shrink', stat({ kind: 'set_pt', what: { quantifier: 'enchanted', types: ['creature'] }, power: 1, toughness: 1, layer: '7b' })),
  Enlarge: spell('Enlarge', [{ kind: 'becomes', what: target, power: 5, toughness: 5, duration: 'end_of_turn' } as Effect]),
  Wings: spell('Wings', [{ kind: 'grant', what: target, keywords: ['flying'], duration: 'end_of_turn' } as Effect]),
  Gravity: rec('Gravity', [stat({ kind: 'grant_all', what: { quantifier: 'each', types: ['creature'] }, keywords: [], remove: ['flying'], layer: '6' })]),
  'Bear Lord': rec('Bear Lord', [stat({ kind: 'pump_all', what: { quantifier: 'another_each', controller: 'you', subtypes: ['Bear'] }, power: 1, toughness: 1, layer: '7c' })]),
  Hollow: spell('Hollow', [{ kind: 'becomes', what: target, loseAbilities: true, duration: 'end_of_turn' } as Effect]),
  Daze: spell('Daze', [{ kind: 'rule', rule: { kind: 'cant', what: target, action: 'block' }, duration: 'end_of_turn' } as Effect]),
  Soul: rec('Soul', [stat({ kind: 'add_types', what: { quantifier: 'each', controller: 'you', types: ['creature'], is: ['nontoken'] }, types: ['land'], subtypes: ['Forest'], layer: '4' })]),
  Leash: aura('Leash', stat({ kind: 'control', what: { quantifier: 'enchanted', types: ['creature'] }, who: 'you', layer: '2' })),
  Threat: spell('Threat', [{ kind: 'gain_control', what: target, duration: 'end_of_turn' } as Effect]),
  Net: rec('Net', [stat({ kind: 'cant', what: { quantifier: 'each', types: ['creature'], controller: 'opponent' }, action: 'have_keyword', detail: 'flying' })]),
};

/** Answer with `pick` when asked for objects, yes otherwise; pass priority until the stack is empty. */
function settle(g: LiveTable, pick?: string) {
  for (let i = 0; i < 60; i++) {
    const s = g.snap;
    if (s.pending) { const q = g.question!; g.act({ kind: 'answer', seat: s.pending.seat, answer: (q.kind === 'choose_objects' ? [pick && q.among.includes(pick) ? pick : q.among[0]] : true) as never }); continue; }
    if (!s.stack.items.length) return g;
    g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
  }
  throw new Error('did not settle');
}
/** Cast `name` (at `on`, when it targets) and resolve it. */
const play = (g: LiveTable, name: string, on?: string, seat = 0) => { g.act({ kind: 'cast', seat, iid: g.hand(name, seat), pay: { self: true } }); return settle(g, on); };
const chars = (g: LiveTable, iid: string) => charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(iid)!;
const pt = (g: LiveTable, iid: string) => `${chars(g, iid).power}/${chars(g, iid).toughness}`;
const by = (g: LiveTable, ...events: TableEvent[]) => { for (const e of events) { g.t = apply(g.t, e); g.log.push(e); } return g; };
const table = (hand: string[], opp: string[] = []) => new LiveTable(CARDS, opp.length ? [hand, opp] : [hand], RECORDS);

describe('timestamp order inside a layer (613.7)', () => {
  it('7b: an Aura sets 1/1, then a spell sets 5/5: the spell is newer and wins', () => {
    const g = table(['Ogre', 'Shrink', 'Enlarge']);
    g.put(0, 'Ogre').act({ kind: 'start' });
    const ogre = g.field('Ogre')[0];
    play(g, 'Shrink', ogre);
    expect(pt(g, ogre)).toBe('1/1');
    play(g, 'Enlarge', ogre);
    expect(pt(g, ogre)).toBe('5/5');
  });

  it('7b: the spell sets 5/5, then the Aura arrives: the Aura is newer and wins', () => {
    const g = table(['Ogre', 'Shrink', 'Enlarge']);
    g.put(0, 'Ogre').act({ kind: 'start' });
    const ogre = g.field('Ogre')[0];
    play(g, 'Enlarge', ogre);
    expect(pt(g, ogre)).toBe('5/5');
    play(g, 'Shrink', ogre);
    expect(pt(g, ogre)).toBe('1/1');
  });

  it('6: flying gained until end of turn, then "creatures lose flying" arrives: no flying; the other way round it flies', () => {
    const g = table(['Bear', 'Wings', 'Gravity']);
    g.put(0, 'Bear').act({ kind: 'start' });
    const bear = g.field('Bear')[0];
    play(g, 'Wings', bear);
    expect(chars(g, bear).keywords).toContain('flying');
    play(g, 'Gravity');
    expect(chars(g, bear).keywords).not.toContain('flying');

    const h = table(['Bear', 'Wings', 'Gravity', 'Hawk']);
    h.put(0, 'Bear', 'Hawk').act({ kind: 'start' });
    play(h, 'Gravity');
    expect(chars(h, h.field('Hawk')[0]).keywords).not.toContain('flying');
    play(h, 'Wings', h.field('Bear')[0]);
    expect(chars(h, h.field('Bear')[0]).keywords).toContain('flying');
  });

  it('2: control from an Aura, then a newer "gain control until end of turn": the newer one wins, and the Aura again after the turn', () => {
    const g = table(['Threat', 'Bear'], ['Leash', 'Forest']);
    g.put(0, 'Bear').act({ kind: 'start' });
    const bear = g.field('Bear')[0];
    // Ana's turn: she enchants the Bear.
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    for (let i = 0; i < 10 && (g.t.activeSeat !== 1 || g.t.step !== 'main1'); i++) g.act(g.snap.pending ? { kind: 'answer', seat: g.snap.pending.seat, answer: [] as never } : { kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    play(g, 'Leash', bear, 1);
    expect(chars(g, bear).controller).toBe(1);
    expect(g.t.cards[bear].controller).toBe(1);
    // Gabo's turn: his spell is newer than the Aura.
    g.act({ kind: 'advance', seat: 1, until: 'next_turn' });
    for (let i = 0; i < 10 && (g.t.activeSeat !== 0 || g.t.step !== 'main1'); i++) g.act(g.snap.pending ? { kind: 'answer', seat: g.snap.pending.seat, answer: [] as never } : { kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    play(g, 'Threat', bear);
    expect(g.t.cards[bear].controller).toBe(0);
    // His turn ends: the Aura's effect is the only one left.
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    for (let i = 0; i < 10 && (g.t.activeSeat !== 1 || g.t.step !== 'main1'); i++) g.act(g.snap.pending ? { kind: 'answer', seat: g.snap.pending.seat, answer: [] as never } : { kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.t.cards[bear].controller).toBe(1);
  });
});

describe('losing all abilities (613.1f, 613.6, 613.8)', () => {
  it('stops the anthem that comes from the affected permanent, whatever the timestamps', () => {
    const g = table(['Bear Lord', 'Bear', 'Hollow']);
    g.put(0, 'Bear Lord', 'Bear').act({ kind: 'start' });
    const bear = g.field('Bear')[0];
    expect(pt(g, bear)).toBe('3/3');
    play(g, 'Hollow', g.field('Bear Lord')[0]);
    expect(pt(g, bear)).toBe('2/2');
    expect(chars(g, g.field('Bear Lord')[0]).noAbilities).toBe(true);
  });

  it('keeps a rule a spell put on the permanent ("can\'t block this turn"): it isn\'t one of its abilities', () => {
    const g = table(['Bear', 'Daze', 'Hollow'], ['Ogre']);
    g.put(0, 'Bear').put(1, 'Ogre').act({ kind: 'start' });
    const ogre = g.field('Ogre', 1)[0];
    play(g, 'Daze', ogre);
    play(g, 'Hollow', ogre);
    // Gabo attacks; Ana's Ogre can't block.
    for (let i = 0; i < 6 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Bear')[0]] });
    for (let i = 0; i < 10 && g.t.step !== 'main2'; i++) {
      // If blocking were possible the engine would ask Ana; it must not.
      if (g.snap.pending) { expect(g.question?.text).not.toMatch(/block/i); g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] as never }); } else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    expect(g.t.players[1].life).toBe(38);
  });

  it('what it did in an earlier layer stays: its type-changing effect (layer 4) goes on after it loses its abilities in layer 6', () => {
    const g = table(['Soul', 'Bear', 'Hollow']);
    g.put(0, 'Soul', 'Bear').act({ kind: 'start' });
    const [soul, bear] = [g.field('Soul')[0], g.field('Bear')[0]];
    expect(chars(g, bear).typeLine).toMatch(/Land Creature — Bear Forest/);
    play(g, 'Hollow', soul);
    expect(chars(g, soul).noAbilities).toBe(true);
    expect(chars(g, bear).typeLine).toMatch(/Land Creature — Bear Forest/);
    expect(chars(g, soul).typeLine).toMatch(/Land Creature — Elemental Forest/);
  });
});

describe('control, base power/toughness and what goes on top', () => {
  it('"you control enchanted creature": the creature changes sides, and goes back when the Aura leaves', () => {
    const g = table(['Leash'], ['Ogre']);
    g.put(1, 'Ogre').act({ kind: 'start' });
    const ogre = g.field('Ogre', 1)[0];
    play(g, 'Leash', ogre);
    expect(g.t.cards[ogre].controller).toBe(0);
    expect(chars(g, ogre).controller).toBe(0);
    // The Aura goes away (moved by hand): the Ogre is its owner's again.
    const leash = g.t.players[0].zones.battlefield.find((i) => g.t.defs[g.t.cards[i].defId].name === 'Leash')!;
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [leash], to: 'graveyard' }] });
    expect(g.t.cards[ogre].controller).toBe(1);
  });

  it('base power/toughness set to 1/1 (7b), then +1/+1 counters and a pump on top (7c)', () => {
    const g = table(['Ogre', 'Shrink', 'Growth']);
    g.put(0, 'Ogre').act({ kind: 'start' });
    const ogre = g.field('Ogre')[0];
    by(g, { type: 'counter', seat: 0, iid: ogre, kind: '+1/+1', delta: 2 });
    play(g, 'Shrink', ogre);
    expect(pt(g, ogre)).toBe('3/3');
    play(g, 'Growth', ogre);
    expect(pt(g, ogre)).toBe('6/6');
  });

  it('"creatures your opponents control can\'t have or gain flying": printed or gained, it isn\'t there', () => {
    const g = table(['Net', 'Hawk'], ['Hawk', 'Bear', 'Wings']);
    g.put(0, 'Net', 'Hawk').put(1, 'Hawk', 'Bear').act({ kind: 'start' });
    expect(chars(g, g.field('Hawk')[0]).keywords).toContain('flying');
    expect(chars(g, g.field('Hawk', 1)[0]).keywords).not.toContain('flying');
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    for (let i = 0; i < 10 && (g.t.activeSeat !== 1 || g.t.step !== 'main1'); i++) g.act(g.snap.pending ? { kind: 'answer', seat: g.snap.pending.seat, answer: [] as never } : { kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    play(g, 'Wings', g.field('Bear', 1)[0], 1);
    expect(chars(g, g.field('Bear', 1)[0]).keywords).not.toContain('flying');
  });
});
