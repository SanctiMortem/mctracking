/**
 * Keyword actions (701) end to end in the sandbox: the reader turns the card text into
 * records, the engine resolves them and asks the player for their choices.
 */
import type { CardDef } from '@/game/types';
import { readCard } from '@/rules/behaviour/read';
import { Sandbox, defaultAnswer } from '@/rules/engine/sandbox';
import { keywordMatcher } from '@/rules/oracle/analyze';
import type { Question } from '@/rules/stack/resolve';

const ctx = { keywords: keywordMatcher(['Flying', 'Trample']) };
type Spec = [type: string, text: string, pt?: [string, string]];

function card(name: string, [type, text, pt]: Spec) {
  const def: CardDef = { id: name, name, typeLine: type, oracleText: text, imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null };
  return { def, behaviour: readCard({ oracle_id: name, name, oracle_text: text, type_line: type }, ctx) };
}

function table(mine: Record<string, Spec>, theirs: Record<string, Spec> = { Bear: ['Creature — Bear', '', ['2', '2']] }) {
  const s = new Sandbox([
    { name: 'Gabo', cards: Object.entries(mine).map(([n, x]) => card(n, x)) },
    { name: 'Ana', cards: Object.entries(theirs).map(([n, x]) => card(n, x)) },
  ]);
  s.table = { ...s.table, step: 'main1' };
  return s;
}
const onField = (s: Sandbox, seat: number, name: string) => s.table.players[seat].zones.battlefield.filter((i) => s.table.defs[s.table.cards[i].defId].name === name);
const counters = (s: Sandbox, iid: string) => s.table.cards[iid].counters['+1/+1'] ?? 0;

describe('predefined tokens and investigate', () => {
  it('investigate makes a Clue whose ability draws; Treasure is a real Treasure', () => {
    const s = table({ Study: ['Sorcery', 'Investigate twice.'], Loot: ['Sorcery', 'Create a Treasure token.'], Forest: ['Basic Land — Forest', ''] });
    s.cast(0, 'Study'); s.run();
    const clues = onField(s, 0, 'Clue');
    expect(clues).toHaveLength(2);
    expect(s.table.defs[s.table.cards[clues[0]].defId].typeLine).toBe('Token Artifact — Clue');
    const hand = s.table.players[0].zones.hand.length;
    s.activate(0, 'Clue'); s.run();
    expect(s.table.players[0].zones.hand.length).toBe(hand + 1);
    expect(onField(s, 0, 'Clue')).toHaveLength(1);
    s.cast(0, 'Loot'); s.run();
    expect(s.table.cards[onField(s, 0, 'Treasure')[0]].defId).toBe('token:treasure');
    expect(s.manual).toEqual([]);
  });

  it('"whenever you investigate / proliferate" triggers', () => {
    const s = table({ Watcher: ['Enchantment', 'Whenever you investigate, you gain 1 life.'], Study: ['Sorcery', 'Investigate twice.'] });
    s.put(0, 'Watcher');
    s.cast(0, 'Study'); s.run();
    expect(s.life()[0]).toBe(42);
  });
});

describe('proliferate (701.34)', () => {
  it('the player picks permanents and players with counters; each kind gets one more', () => {
    const s = table({ Spread: ['Sorcery', 'Proliferate.'], Ox: ['Creature — Ox', '', ['1', '1']] });
    s.put(0, 'Ox'); s.put(1, 'Bear');
    const [ox] = onField(s, 0, 'Ox'); const [bear] = onField(s, 1, 'Bear');
    s.act([{ type: 'counter', seat: 0, iid: ox, kind: '+1/+1', delta: 1 }, { type: 'counter', seat: 0, iid: ox, kind: 'shield', delta: 1 },
      { type: 'counter', seat: 1, iid: bear, kind: '+1/+1', delta: 1 }, { type: 'poison', seat: 1, delta: 2 }]);
    let asked: Question | undefined;
    s.answer = (q) => { asked = q; return q.kind === 'choose_objects' ? [ox, 'p1'] : defaultAnswer(q); };
    s.cast(0, 'Spread'); s.run();
    expect(asked).toMatchObject({ kind: 'choose_objects', min: 0, among: [ox, bear, 'p1'] });
    expect(s.table.cards[ox].counters).toEqual({ '+1/+1': 2, shield: 2 });
    expect(counters(s, bear)).toBe(1);
    expect(s.table.players[1].poison).toBe(3);
  });
});

describe('populate, adapt, monstrosity, amass', () => {
  it('populate copies a creature token you control; nothing when there is none', () => {
    const s = table({ Call: ['Sorcery', 'Create a 2/2 green Wolf creature token.'], Grow: ['Sorcery', 'Populate.'], Grow2: ['Sorcery', 'Populate.'] });
    s.cast(0, 'Grow'); s.run();
    expect(s.tokens(0)).toBe(0);
    s.cast(0, 'Call'); s.run();
    s.cast(0, 'Grow2'); s.run();
    expect(onField(s, 0, 'Wolf')).toHaveLength(2);
  });

  it('adapt only without +1/+1 counters; monstrosity once', () => {
    const s = table({ Mutant: ['Creature — Mutant', '{1}: Adapt 2.', ['1', '1']], Hydra: ['Creature — Hydra', '{2}: Monstrosity 3.', ['2', '2']] });
    s.put(0, 'Mutant', 'Hydra');
    const [m] = onField(s, 0, 'Mutant'); const [h] = onField(s, 0, 'Hydra');
    s.activate(0, 'Mutant'); s.run(); s.activate(0, 'Mutant'); s.run();
    expect(counters(s, m)).toBe(2);
    s.activate(0, 'Hydra'); s.run(); s.activate(0, 'Hydra'); s.run();
    expect(counters(s, h)).toBe(3);
    expect(s.table.cards[h].monstrous).toBe(true);
  });

  it('amass creates a 0/0 Army that survives with its counters, then grows the same Army', () => {
    const s = table({ Raise: ['Sorcery', 'Amass Zombies 2.'], Raise2: ['Sorcery', 'Amass Orcs 1.'] });
    s.cast(0, 'Raise'); s.run();
    const [army] = onField(s, 0, 'Zombie Army');
    expect(army).toBeDefined();
    expect(counters(s, army)).toBe(2);
    s.cast(0, 'Raise2'); s.run();
    expect(onField(s, 0, 'Zombie Army')).toEqual([army]);
    expect(counters(s, army)).toBe(3);
    expect((s.overlay.effects ?? []).some((e) => e.kind === 'becomes' && e.iid === army && e.addSubtypes?.includes('Orc'))).toBe(true);
  });
});

describe('connive (701.50) and explore (701.44)', () => {
  it('connive: draw, discard what the player picks, a counter per nonland card discarded', () => {
    const s = table({ Rogue: ['Creature — Rogue', 'When this creature enters, it connives.', ['1', '1']], Shock: ['Instant', 'Shock deals 2 damage to any target.'], Forest: ['Basic Land — Forest', ''] });
    const shock = s.find(0, 'Shock');
    s.answer = (q) => (q.kind === 'choose_objects' ? [shock] : defaultAnswer(q));
    s.cast(0, 'Rogue'); s.run();
    const [r] = onField(s, 0, 'Rogue');
    expect(counters(s, r)).toBe(1);
    expect(s.table.players[0].zones.graveyard).toContain(shock);
  });

  it('explore: a land goes to hand; otherwise a counter, and the player may bin the card', () => {
    const s = table({ Scout: ['Creature — Merfolk Scout', 'When this creature enters, it explores.', ['1', '1']], Forest: ['Basic Land — Forest', ''], Ox: ['Creature — Ox', '', ['1', '1']] });
    // Library order: Scout, Forest, Ox. The Scout is cast from the top; Forest is next.
    s.cast(0, 'Scout'); s.run();
    const [sc] = onField(s, 0, 'Scout');
    expect(s.table.players[0].zones.hand.map((i) => s.table.defs[s.table.cards[i].defId].name)).toContain('Forest');
    expect(counters(s, sc)).toBe(0);
    s.answer = (q) => (q.kind === 'may' ? true : defaultAnswer(q));
    s.act([{ type: 'move', seat: 0, iids: [sc], to: 'hand' }]);
    s.castCard(0, sc); s.run();
    expect(counters(s, onField(s, 0, 'Scout')[0])).toBe(1);
    expect(s.table.players[0].zones.graveyard.map((i) => s.table.defs[s.table.cards[i].defId].name)).toContain('Ox');
  });
});

describe('fight (701.14) and goad (701.15)', () => {
  it('each deals damage equal to its power to the other', () => {
    const s = table({ Brawl: ['Sorcery', "Target creature you control fights target creature you don't control."], Ox: ['Creature — Ox', '', ['3', '3']] });
    s.put(0, 'Ox'); s.put(1, 'Bear');
    const [ox] = onField(s, 0, 'Ox'); const [bear] = onField(s, 1, 'Bear');
    s.cast(0, 'Brawl', { t0: [{ iid: ox }], u0: [{ iid: bear }] }); s.run();
    expect(onField(s, 1, 'Bear')).toEqual([]);
    expect(s.overlay.damage[ox]).toBe(2);
  });

  it('goad marks the creature until the goader\'s next turn', () => {
    const s = table({ Taunt: ['Sorcery', 'Goad target creature.'] });
    s.put(1, 'Bear');
    const [bear] = onField(s, 1, 'Bear');
    s.cast(0, 'Taunt', { t0: [{ iid: bear }] }); s.run();
    expect(s.table.cards[bear].goadedBy).toEqual([0]);
    s.goTo('upkeep', 2);
    expect(s.table.cards[bear].goadedBy).toEqual([0]);
    // Ana's turn: the goaded Bear must attack (and Gabo is the only player it can attack).
    s.plan.attackers = [{ iid: bear, defender: 0 }];
    s.goTo('upkeep', 3);
    expect(s.life()[0]).toBe(38);
    expect(s.table.cards[bear].goadedBy).toBeUndefined();
  });
});

describe('goad in combat (701.15b)', () => {
  it('a goaded creature must attack if able, and not its goader while another player is open', () => {
    const { declareAttackers } = require('@/rules/engine/combat') as typeof import('@/rules/engine/combat');
    const s = new Sandbox([
      { name: 'Gabo', cards: [card('Ox', ['Creature — Ox', '', ['3', '3']])] },
      { name: 'Ana', cards: [card('Taunt', ['Sorcery', 'Goad target creature.'])] },
      { name: 'Leo', cards: [] },
    ]);
    s.table = { ...s.table, step: 'main1', turn: 2 };
    s.put(0, 'Ox');
    const [ox] = onField(s, 0, 'Ox');
    s.act([{ type: 'goad', seat: 1, iids: [ox] }]);
    const problems = (decl: { iid: string; defender: number }[]) => declareAttackers(s.view, s.behaviourOf, decl).problems;
    expect(problems([])).toEqual([expect.stringMatching(/must attack if able/)]);
    expect(problems([{ iid: ox, defender: 1 }])).toEqual([expect.stringMatching(/other than Ana/)]);
    expect(problems([{ iid: ox, defender: 2 }])).toEqual([]);
    // Goaded by everyone else: attacking any of them is fine.
    s.act([{ type: 'goad', seat: 2, iids: [ox] }]);
    expect(problems([{ iid: ox, defender: 1 }])).toEqual([]);
    // Tapped: not able, so no requirement.
    s.act([{ type: 'tap', seat: 0, iids: [ox], tapped: true }]);
    expect(problems([])).toEqual([]);
  });
});

describe('the monarch (724) and the initiative (725)', () => {
  it('the monarch draws at their end step; combat damage takes it', () => {
    const s = table({ Crown: ['Sorcery', 'You become the monarch.'] }, { Bear: ['Creature — Bear', '', ['2', '2']], Forest: ['Basic Land — Forest', ''], Island: ['Basic Land — Island', ''] });
    s.put(1, 'Bear');
    s.cast(0, 'Crown'); s.run();
    expect(s.table.monarch).toBe(0);
    const hand = s.table.players[0].zones.hand.length;
    s.goTo('end', 1);
    s.run();
    expect(s.table.players[0].zones.hand.length).toBe(hand + 1);
    // Ana's turn: the Bear hits Gabo and Ana becomes the monarch.
    s.goTo('upkeep', 2);
    s.plan.attackers = [{ iid: onField(s, 1, 'Bear')[0], defender: 0 }];
    s.goTo('end', 2);
    expect(s.table.monarch).toBe(1);
    expect(s.triggerLog).toContain('The Monarch@1');
  });

  it('taking the initiative ventures into Undercity; again at upkeep', () => {
    const s = table({ Init: ['Sorcery', 'You take the initiative.'], Forest: ['Basic Land — Forest', ''] });
    s.cast(0, 'Init'); s.run();
    expect(s.table.initiative).toBe(0);
    expect(s.table.players[0].dungeon).toEqual({ name: 'Undercity', room: 'Secret Entrance' });
    // Secret Entrance found the Forest.
    expect(s.table.players[0].zones.hand.map((i) => s.table.defs[s.table.cards[i].defId].name)).toContain('Forest');
    s.goTo('upkeep', 3);
    s.run();
    expect(s.table.players[0].dungeon).toEqual({ name: 'Undercity', room: 'Forge' });
  });

  it('a monarch who loses hands it to the active player (724.4)', () => {
    const s = new Sandbox([{ name: 'Gabo', cards: [] }, { name: 'Ana', cards: [] }, { name: 'Leo', cards: [] }]);
    s.table = { ...s.table, step: 'main1' };
    s.act([{ type: 'designation', seat: 1, which: 'monarch' }]);
    s.act([{ type: 'life', seat: 1, delta: -40 }]);
    expect(s.table.players[1].lost).toBe('life');
    expect(s.table.monarch).toBe(0);
  });
});

describe('venture (701.49)', () => {
  it('enters the chosen dungeon, follows the chosen path, completes it after the last room', () => {
    const s = table({ Delve: ['Sorcery', 'Venture into the dungeon.'], Delve2: ['Sorcery', 'Venture into the dungeon.'], Delve3: ['Sorcery', 'Venture into the dungeon.'], Delve4: ['Sorcery', 'Venture into the dungeon.'] });
    s.answer = (q) => (q.kind === 'choose_option' ? (q.options.includes('Tomb of Annihilation') ? q.options.indexOf('Lost Mine of Phandelver') : q.options.indexOf('Mine Tunnels') >= 0 ? q.options.indexOf('Mine Tunnels') : 0) : defaultAnswer(q));
    s.cast(0, 'Delve'); s.run();
    expect(s.table.players[0].dungeon).toEqual({ name: 'Lost Mine of Phandelver', room: 'Cave Entrance' });
    s.cast(0, 'Delve2'); s.run();
    expect(s.table.players[0].dungeon?.room).toBe('Mine Tunnels');
    expect(onField(s, 0, 'Treasure')).toHaveLength(1);
    s.cast(0, 'Delve3'); s.run(); // Dark Pool (first way on)
    expect(s.table.players[0].dungeon?.room).toBe('Dark Pool');
    s.cast(0, 'Delve4'); s.run(); // Temple of Dumathoin: draw, then the dungeon is done
    expect(s.table.players[0].dungeon).toBeUndefined();
    expect(s.table.players[0].dungeonsDone).toEqual(['Lost Mine of Phandelver']);
  });
});

describe('manifest (701.40) and manifest dread (701.62)', () => {
  it('the top card enters face down as a 2/2; dread bins the other', () => {
    // Library: Mask, Ox, Dread, Forest, Island (a cast card goes to the bottom).
    const s = table({ Mask: ['Sorcery', 'Manifest the top card of your library.'], Ox: ['Creature — Ox', '', ['5', '5']], Dread: ['Sorcery', 'Manifest dread.'], Forest: ['Basic Land — Forest', ''], Island: ['Basic Land — Island', ''] });
    s.cast(0, 'Mask'); s.run();
    const down = s.table.players[0].zones.battlefield.filter((i) => s.table.cards[i].faceDown);
    expect(down).toHaveLength(1);
    expect(s.table.defs[s.table.cards[down[0]].defId].name).toBe('Ox');
    s.cast(0, 'Dread'); s.run();
    expect(s.table.players[0].zones.battlefield.filter((i) => s.table.cards[i].faceDown)).toHaveLength(2);
    // Dread looked at Forest and Island, manifested the Forest (the default pick), binned the Island.
    expect(s.table.players[0].zones.graveyard.map((i) => s.table.defs[s.table.cards[i].defId].name)).toContain('Island');
  });
});
