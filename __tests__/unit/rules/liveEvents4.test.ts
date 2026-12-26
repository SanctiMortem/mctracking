/**
 * Council records of night-003 at the live table, by name (the records are the committed ones; the
 * cards around them are made up and carry no printed text): the first Treasure-paid spell each turn
 * has cascade, the first spell cast from exile, a dethrone-style extra combat, tokens created with
 * a permanent destroyed when it leaves, a Saga's last chapter searching by printed mana cost, an
 * unblocked attacker setting a life total, investigating once per opponent who lost life, and
 * earthbending by experience counters.
 */
import { apply } from '@/game';
import RECORDS from '@/rules/data/records.json';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { isComplete } from '@/rules/behaviour/types';
import { validateFaces } from '@/rules/behaviour/validate';
import { withKeywordAbilities } from '@/rules/engine/catalog';
import { LiveTable, type CardSpec } from './liveTable';

const council = (name: string): CardBehaviour => {
  const hit = Object.entries(RECORDS as unknown as Record<string, { name: string; faces: CardBehaviour['faces'] }>).find(([, r]) => r.name === name);
  if (!hit) throw new Error(`no council record for ${name}`);
  return withKeywordAbilities({ oracleId: hit[0], name, faces: hit[1].faces, source: 'council', version: 1, schema: 2 } as CardBehaviour);
};
const NIGHT_003 = ['Myth Unbound', 'Reyhan, Last of the Abzan', 'Smaug the Impenetrable', 'Tyvar the Bellicose', 'Wargling', 'Toph, Earthbending Master', 'Scourge of the Throne', 'Rain of Riches',
  'Wild-Magic Sorcerer', 'Windfall', 'Snort', 'Teysa, Opulent Oligarch', 'Guardian Project', 'Tiamat', "Urza's Saga", 'Slaughter the Strong', 'Tombstone Stairwell', 'Cemetery Prowler'];

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Wall: ['Creature — Wall', 'Defender', ['0', '4']],
  Trinket: ['Artifact — Treasure', '{T}, Sacrifice this artifact: Add one mana of any color.'],
  Zap: ['Instant', 'You gain 1 life.', undefined, 1, '{G}'],
  Relic: ['Artifact', '', undefined, 1, '{1}'],
  Tome: ['Artifact', '', undefined, 3, '{3}'],
  'Rain of Riches': ['Enchantment', ''],
  'Wild-Magic Sorcerer': ['Creature — Orc Shaman', '', ['4', '3']],
  'Scourge of the Throne': ['Creature — Dragon', '', ['5', '5']],
  'Tombstone Stairwell': ['World Enchantment', ''],
  "Urza's Saga": ['Enchantment Land — Saga', ''],
  'Cruel Master': ['Creature — Demon', '', ['1', '4']],
  'Teysa, Opulent Oligarch': ['Legendary Creature — Human Advisor', '', ['2', '3']],
  'Toph, Earthbending Master': ['Legendary Creature — Human Warrior Ally', '', ['2', '4']],
};
const records = (...names: string[]) => Object.fromEntries(names.map((n) => [n, council(n)]));
function settle(g: LiveTable, answer: (q: NonNullable<LiveTable['question']>) => unknown = () => true) {
  for (let i = 0; i < 80; i++) {
    const s = g.snap;
    if (s.pending) { g.act({ kind: 'answer', seat: s.pending.seat, answer: answer(g.question!) as never }); continue; }
    if (!s.stack.items.length) return g;
    g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
  }
  throw new Error('did not settle');
}
const byHand = (g: LiveTable, ...events: Parameters<typeof apply>[1][]) => g.act({ kind: 'manual', seat: 0, events });
const life = (g: LiveTable, seat = 0) => g.t.players[seat].life;
const tokens = (g: LiveTable, seat = 0) => g.t.players[seat].zones.battlefield.filter((i) => g.t.cards[i].isToken);
const allOf = (g: LiveTable, name: string, zone: 'hand' | 'battlefield' = 'hand') => g.t.players[0].zones[zone].filter((i) => g.t.defs[g.t.cards[i].defId].name === name);

describe('the night-003 records', () => {
  it('are valid vocabulary with nothing left in words', () => {
    for (const name of NIGHT_003) {
      const b = council(name);
      expect([name, validateFaces(b.faces)]).toEqual([name, []]);
      expect([name, isComplete(b)]).toEqual([name, true]);
    }
  });
});

describe('the first such spell each turn has cascade', () => {
  it('Rain of Riches: the first spell Treasure mana paid for cascades; a Forest-paid one and the second Treasure-paid one don\'t', () => {
    const g = new LiveTable(CARDS, [['Rain of Riches', 'Trinket', 'Trinket', 'Forest', 'Zap', 'Zap', 'Zap']], records('Rain of Riches')).put(0, 'Rain of Riches', 'Trinket', 'Trinket', 'Forest').act({ kind: 'start' });
    const zaps = allOf(g, 'Zap');
    const [t1, t2] = g.field('Trinket');
    g.act({ kind: 'cast', seat: 0, iid: zaps[0], pay: { sources: [{ iid: g.field('Forest')[0], index: 0 }] } });
    expect(g.snap.stack.items).toHaveLength(1);
    settle(g);
    g.act({ kind: 'cast', seat: 0, iid: zaps[1], pay: { sources: [{ iid: t1, index: 0, color: 'G' }] } });
    // The spell and its cascade trigger (702.85a).
    expect(g.snap.stack.items).toHaveLength(2);
    expect(g.snap.stack.items[1].kind).toBe('triggered');
    settle(g, (q) => (q.kind === 'may' ? false : true));
    g.act({ kind: 'cast', seat: 0, iid: zaps[2], pay: { sources: [{ iid: t2, index: 0, color: 'G' }] } });
    expect(g.snap.stack.items).toHaveLength(1);
  });

  it('Wild-Magic Sorcerer: only the first spell cast from exile', () => {
    const g = new LiveTable(CARDS, [['Wild-Magic Sorcerer', 'Zap', 'Zap', 'Zap']], records('Wild-Magic Sorcerer')).put(0, 'Wild-Magic Sorcerer').act({ kind: 'start' });
    const zaps = allOf(g, 'Zap');
    g.act({ kind: 'cast', seat: 0, iid: zaps[0], pay: { self: true } });
    expect(g.snap.stack.items).toHaveLength(1); // from the hand
    settle(g);
    byHand(g, { type: 'move', seat: 0, iids: [zaps[1], zaps[2]], to: 'exile' });
    g.act({ kind: 'cast', seat: 0, iid: zaps[1], pay: { self: true } });
    // (601.3: moved to exile by hand, nothing the engine sees lets it be cast from there: asked, and the player says a card does.)
    g.act({ kind: 'answer', seat: 0, answer: true });
    expect(g.snap.stack.items).toHaveLength(2);
    settle(g, (q) => (q.kind === 'may' ? false : true));
    g.act({ kind: 'cast', seat: 0, iid: zaps[2], pay: { self: true } });
    g.act({ kind: 'answer', seat: 0, answer: true });
    expect(g.snap.stack.items).toHaveLength(1);
  });
});

describe('attack triggers', () => {
  it('Scourge of the Throne: attacking the player with the most life, the first time each turn: attackers untap and another combat follows', () => {
    const g = new LiveTable(CARDS, [['Scourge of the Throne'], [], []], records('Scourge of the Throne')).put(0, 'Scourge of the Throne').act({ kind: 'start' });
    const [scourge] = g.field('Scourge of the Throne');
    byHand(g, { type: 'life', seat: 2, delta: -5 });
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: scourge, defender: 1 }] });
    // Dethrone and its own trigger (seat 1 is tied for the most life): two different abilities, ordered by their player (603.3b).
    expect(g.question?.kind).toBe('order_items');
    g.act({ kind: 'answer', seat: 0, answer: (g.question as { items: { id: string }[] }).items.map((x) => x.id) });
    expect(g.snap.stack.items).toHaveLength(2);
    settle(g, (q) => (q.kind === 'order_items' ? q.items.map((x) => x.id) : q.kind === 'choose_objects' ? [] : 0));
    expect(g.t.cards[scourge].counters['+1/+1']).toBe(1);
    expect(g.t.cards[scourge].tapped).toBe(false);
    // The additional combat phase came (and nobody attacked in it).
    for (let i = 0; i < 10 && g.t.step !== 'main2'; i++) { if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] }); else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); }
    expect((g.snap.overlay.memory?.events ?? []).filter((e) => e.kind === 'step' && e.step === 'beginning_of_combat')).toHaveLength(2);
    expect(g.snap.notes.join(' ')).not.toMatch(/by hand/);
  });

  it('Scourge attacking a player who doesn\'t have the most life: neither triggers', () => {
    const g = new LiveTable(CARDS, [['Scourge of the Throne'], [], []], records('Scourge of the Throne')).put(0, 'Scourge of the Throne').act({ kind: 'start' });
    byHand(g, { type: 'life', seat: 2, delta: -5 });
    const [scourge] = g.field('Scourge of the Throne');
    // (Nothing triggers, so combat runs through by itself.)
    g.act({ kind: 'advance', seat: 0, until: 'main2', attackers: [{ iid: scourge, defender: 2 }] });
    expect(g.t.step).toBe('main2');
    expect(g.t.cards[scourge].counters['+1/+1']).toBeUndefined();
    expect(g.t.cards[scourge].tapped).toBe(true);
    expect(life(g, 2)).toBe(30);
  });

  it('a creature that can only attack alone; unblocked, the player goes to 1 life and its own combat damage is prevented', () => {
    // (No committed record: "assigns no combat damage this combat" has no word yet; preventing its combat damage is the nearest.)
    const CRUEL = { oracleId: 'Cruel Master', name: 'Cruel Master', source: 'council', version: 1, schema: 1, faces: [{ name: 'Cruel Master', abilities: [
      { kind: 'static', effect: { kind: 'cant', what: { quantifier: 'this' }, action: 'attack', detail: 'unless_alone' } },
      { kind: 'triggered', event: { on: 'becomes_unblocked', what: { quantifier: 'this' }, attacking: 'player' },
        effects: [{ kind: 'set_life', who: 'that_player', amount: 1 }, { kind: 'prevent_damage', from: { quantifier: 'this' }, amount: 'all', combatOnly: true, duration: 'this_combat' }] },
    ] }] } as unknown as CardBehaviour;
    expect(validateFaces(CRUEL.faces)).toEqual([]);
    const g = new LiveTable(CARDS, [['Cruel Master', 'Bear'], ['Wall']], { 'Cruel Master': CRUEL }).put(0, 'Cruel Master', 'Bear').put(1, 'Wall').act({ kind: 'start' });
    const [master] = g.field('Cruel Master');
    // It can only attack alone.
    expect(g.refusal({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: master, defender: 1 }, { iid: g.field('Bear')[0], defender: 1 }] })).toMatch(/alone/);
    g.act({ kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [{ iid: master, defender: 1 }], blockers: [] });
    settle(g, (q) => (q.kind === 'choose_objects' ? [] : 0));
    for (let i = 0; i < 10 && g.t.step !== 'main2' && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(life(g, 1)).toBe(1);
    expect(g.t.players[1].lost).toBeUndefined();
  });
});

describe('tokens created with this', () => {
  it('Tombstone Stairwell: each player gets a Zombie per creature card in their graveyard at each upkeep; they are destroyed at the end step and when it leaves', () => {
    const g = new LiveTable(CARDS, [['Tombstone Stairwell', 'Bear', 'Bear'], ['Bear']], records('Tombstone Stairwell')).put(0, 'Tombstone Stairwell');
    for (const e of [{ type: 'move' as const, seat: 0, iids: allOf(g, 'Bear'), to: 'graveyard' as const }, { type: 'move' as const, seat: 1, iids: [g.hand('Bear', 1)], to: 'graveyard' as const }]) { g.t = apply(g.t, e); g.log.push(e); }
    g.act({ kind: 'start' });
    // Put the upkeep ability on the stack by hand (the table started in a main phase).
    const up = council('Tombstone Stairwell').faces[0].abilities.findIndex((a) => a.kind === 'triggered' && a.event.on === 'step' && a.event.whose === 'each');
    g.act({ kind: 'put_ability', seat: 0, iid: g.field('Tombstone Stairwell')[0], index: up });
    settle(g);
    expect(tokens(g, 0)).toHaveLength(2);
    expect(tokens(g, 1)).toHaveLength(1);
    expect(g.t.cards[tokens(g, 1)[0]].chosen?.createdWith).toBe(g.field('Tombstone Stairwell')[0]);
    // It leaves the battlefield: its trigger destroys every token created with it, whoever controls them.
    byHand(g, { type: 'move', seat: 0, iids: g.field('Tombstone Stairwell'), to: 'graveyard' });
    settle(g);
    expect(tokens(g, 0)).toHaveLength(0);
    expect(tokens(g, 1)).toHaveLength(0);
  });
});

describe('searching by printed mana cost; counting players', () => {
  it("Urza's Saga, chapter III: only artifact cards with mana cost {0} or {1} are offered", () => {
    const g = new LiveTable(CARDS, [["Urza's Saga", 'Relic', 'Tome']], records("Urza's Saga")).put(0, "Urza's Saga");
    for (const n of ['Relic', 'Tome']) { const e = { type: 'move' as const, seat: 0, iids: [g.hand(n)], to: 'library' as const }; g.t = apply(g.t, e); g.log.push(e); }
    g.act({ kind: 'start' });
    g.act({ kind: 'put_ability', seat: 0, iid: g.field("Urza's Saga")[0], index: 2 });
    g.act({ kind: 'pass', seat: 0 });
    expect(g.question).toMatchObject({ kind: 'search' });
    expect((g.question!.kind === 'search' ? g.question!.among : []).map((i) => g.t.defs[g.t.cards[i].defId].name)).toEqual(['Relic']);
  });

  it('Teysa, Opulent Oligarch: investigates once for each opponent who lost life this turn', () => {
    const g = new LiveTable(CARDS, [['Teysa, Opulent Oligarch'], [], [], []], records('Teysa, Opulent Oligarch')).put(0, 'Teysa, Opulent Oligarch').act({ kind: 'start' });
    byHand(g, { type: 'life', seat: 1, delta: -1 }, { type: 'life', seat: 3, delta: -2 });
    g.act({ kind: 'put_ability', seat: 0, iid: g.field('Teysa, Opulent Oligarch')[0], index: 1 });
    settle(g);
    expect(tokens(g).map((i) => g.t.defs[g.t.cards[i].defId].name)).toEqual(['Clue', 'Clue']);
  });

  it('Toph, Earthbending Master: a land entering gives an experience counter; attacking earthbends that many', () => {
    const g = new LiveTable(CARDS, [['Toph, Earthbending Master', 'Forest', 'Forest', 'Bear']], records('Toph, Earthbending Master')).put(0, 'Toph, Earthbending Master', 'Bear').act({ kind: 'start' });
    const lands = allOf(g, 'Forest');
    g.act({ kind: 'play_land', seat: 0, iid: lands[0] });
    settle(g);
    byHand(g, { type: 'move', seat: 0, iids: [lands[1]], to: 'battlefield' });
    settle(g);
    expect(g.t.players[0].counters?.experience).toBe(2);
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: g.field('Bear')[0], defender: -1 }] });
    settle(g, (q) => (q.kind === 'choose_objects' ? [q.among[0]] : 0));
    const earthbent = g.field('Forest').filter((i) => (g.t.cards[i].counters['+1/+1'] ?? 0) > 0);
    expect(earthbent).toHaveLength(1);
    expect(g.t.cards[earthbent[0]].counters['+1/+1']).toBe(2);
  });
});
