/**
 * Cards with more than one way to be cast, at the live table:
 *  - adventurer cards: cast as the Adventure (its own name, cost, type and timing), exiled as it
 *    resolves, then cast from exile as the permanent only; countered, it goes to the graveyard;
 *  - Rooms (709.5): cast either door, it enters with that door unlocked; the other is unlocked by
 *    paying its mana cost as a sorcery (a special action); a locked door's abilities don't work;
 *    "when you unlock this door" (709.5h);
 *  - split cards (709.3): each half has its own type on the stack and its own timing; fuse; aftermath;
 *  - modal double-faced cards (712): the back face as a land, or cast as the back face; a
 *    transforming card's back face can't be cast;
 *  - "when you cast this spell, copy it" on a permanent spell: the copy becomes a token (707.10f).
 *
 * Made-up cards, read by the reader (two halves are written "A // B" with "//" between their texts,
 * as the table's cards are) or given as records.
 */
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { charsFor } from '@/rules/engine/characteristics';
import { spellCost } from '@/rules/engine/costs';
import { objInfo } from '@/rules/engine/objects';
import { LiveTable, type CardSpec } from './liveTable';

const rec = (name: string, faces: { name: string; abilities: Ability[] }[]): CardBehaviour => ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces }) as unknown as CardBehaviour;

const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Island: ['Basic Land — Island', '({T}: Add {U}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Ogre: ['Creature — Ogre', '', ['4', '4'], 4, '{3}{R}'],
  Cancel: ['Instant', 'Counter target spell.', undefined, 3, '{1}{U}{U}'],
  Scholar: ['Creature — Wizard', 'Whenever you cast an instant or sorcery spell, you gain 1 life.', ['1', '1'], 1, '{U}'],
};
const names = (g: LiveTable, zone: 'battlefield' | 'graveyard' | 'hand' | 'exile', seat = 0) => g.t.players[seat].zones[zone].map((i) => g.t.defs[g.t.cards[i].defId].name);
const notes = (g: LiveTable) => g.snap.notes.join('\n');
const pool = (g: LiveTable, seat = 0) => g.snap.pool?.[String(seat)] ?? {};
function settle(g: LiveTable, answer: (q: NonNullable<LiveTable['question']>) => unknown = () => true) {
  for (let i = 0; i < 60; i++) {
    const s = g.snap;
    if (s.pending) { g.act({ kind: 'answer', seat: s.pending.seat, answer: answer(g.question!) as never }); continue; }
    if (!s.stack.items.length) return g;
    g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
  }
  throw new Error('did not settle');
}
const inZone = (g: LiveTable, name: string, zone: 'exile' | 'graveyard' | 'battlefield' | 'hand', seat = 0) => g.t.players[seat].zones[zone].find((i) => g.t.defs[g.t.cards[i].defId].name === name)!;

describe('adventurer cards', () => {
  const ROGUE = 'Sly Rogue // Quick Theft';
  const GIANT = 'Hill Giant // Rock Toss';
  const CARDS: Record<string, CardSpec> = {
    ...BASE,
    [ROGUE]: ['Creature — Faerie Rogue // Instant — Adventure', "Flash\nFlying\n//\nReturn target creature to its owner's hand.", ['3', '1'], 3, '{1}{U}{U} // {1}{U}'],
    [GIANT]: ['Creature — Giant // Sorcery — Adventure', 'Reach\n//\nYou gain 3 life.', ['3', '3'], 4, '{3}{G} // {G}'],
  };
  const setup = (opp: string[] = ['Bear']) => {
    const g = new LiveTable(CARDS, [[ROGUE, GIANT, 'Scholar'], opp]).put(0, 'Scholar');
    if (opp.includes('Bear')) g.put(1, 'Bear');
    return g.act({ kind: 'start' });
  };

  it('asks which part; the Adventure is an instant with its own name, cost and effect, then the card is exiled', () => {
    const g = setup();
    g.act({ kind: 'cast', seat: 0, iid: g.hand(ROGUE), pay: { self: true } });
    expect(g.question).toMatchObject({ kind: 'choose_option', options: ['Sly Rogue {1}{U}{U}', 'Quick Theft {1}{U} (adventure)'] });
    g.act({ kind: 'answer', seat: 0, answer: 1 });
    expect(g.stackNames()).toContain('Quick Theft');
    // "Whenever you cast an instant or sorcery spell": the Adventure is one.
    settle(g, (q) => (q.kind === 'choose_objects' ? [g.field('Bear', 1)[0]] : true));
    expect(g.t.players[0].life).toBe(41);
    expect(names(g, 'battlefield', 1)).not.toContain('Bear');
    expect(names(g, 'exile')).toEqual([ROGUE]);
    expect(names(g, 'graveyard')).toEqual([]);
    expect(g.snap.adventures).toEqual([inZone(g, ROGUE, 'exile')]);
    expect(notes(g)).toMatch(/exiled on an adventure/);
  });

  it('from exile it is cast as the permanent only, and enters as a creature that is not an instant', () => {
    const g = setup();
    g.act({ kind: 'cast', seat: 0, iid: g.hand(ROGUE), info: { half: 1 }, pay: { self: true } });
    settle(g, (q) => (q.kind === 'choose_objects' ? [g.field('Bear', 1)[0]] : true));
    const exiled = inZone(g, ROGUE, 'exile');
    expect(g.refusal({ kind: 'cast', seat: 0, iid: exiled, info: { half: 1 }, pay: { self: true } })).toMatch(/exiled on an adventure/);
    g.act({ kind: 'cast', seat: 0, iid: exiled, pay: { self: true } });
    expect(g.snap.pending).toBeUndefined();
    expect(g.stackNames()).toEqual(['Sly Rogue']);
    settle(g);
    // No second life: a creature spell isn't an instant or sorcery.
    expect(g.t.players[0].life).toBe(41);
    const rogue = g.field(ROGUE)[0];
    const c = charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(rogue)!;
    expect(c.typeLine).toBe('Creature — Faerie Rogue');
    expect(c.keywords).toContain('flying');
    expect(objInfo(g.t, rogue)).toMatchObject({ name: 'Sly Rogue', typeLine: 'Creature — Faerie Rogue' });
  });

  it("each part is paid its own cost: the permanent's first half, the Adventure's second", () => {
    const g = setup();
    const view = { table: g.t, overlay: g.snap.overlay };
    expect(spellCost(view, g.behaviourOf, 0, g.hand(ROGUE))!.total).toBe(3);
    const h = new LiveTable(CARDS, [[ROGUE, 'Island', 'Island'], ['Bear']]).put(0, 'Island', 'Island').put(1, 'Bear').act({ kind: 'start' });
    h.act({ kind: 'cast', seat: 0, iid: h.hand(ROGUE), info: { half: 1 }, pay: { sources: h.field('Island').map((iid) => ({ iid, index: 0 })) } });
    expect(notes(h)).not.toMatch(/doesn't cover/);
    expect(pool(h)).toEqual({});
  });

  it('a countered Adventure goes to the graveyard, not on an adventure', () => {
    const g = setup(['Bear', 'Cancel']);
    g.act({ kind: 'cast', seat: 0, iid: g.hand(ROGUE), info: { half: 1 }, pay: { self: true } });
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Bear', 1)[0]] });
    // The Scholar's trigger resolves first, then the opponent answers.
    const theft = g.snap.stack.items.find((i) => i.source.name === 'Quick Theft')!;
    g.act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Cancel', 1), targets: { t0: [{ stackId: theft.id }] }, pay: { self: true } });
    settle(g);
    expect(names(g, 'graveyard')).toEqual([ROGUE]);
    expect(names(g, 'exile')).toEqual([]);
    expect(g.snap.adventures ?? []).toEqual([]);
  });

  it('on the stack the Adventure is an instant spell, not a creature spell (for what can counter it)', () => {
    const CARDS2 = { ...CARDS, Scatter: ['Instant', 'Counter target creature spell.', undefined, 2, '{1}{U}'] as CardSpec, Negation: ['Instant', 'Counter target noncreature spell.', undefined, 2, '{1}{U}'] as CardSpec };
    const g = new LiveTable(CARDS2, [[ROGUE], ['Bear', 'Scatter', 'Negation']]).put(1, 'Bear').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand(ROGUE), info: { half: 1 }, pay: { self: true } });
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Bear', 1)[0]] });
    g.act({ kind: 'pass', seat: 0 });
    expect(g.refusal({ kind: 'cast', seat: 1, iid: g.hand('Scatter', 1), pay: { self: true } })).toMatch(/no legal target/);
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Negation', 1), pay: { self: true } });
    settle(g, (q) => (q.kind === 'choose_objects' ? q.among.slice(0, 1) : true));
    expect(names(g, 'graveyard')).toEqual([ROGUE]);
    expect(names(g, 'battlefield', 1)).toContain('Bear');
  });

  it('timing follows the part: a sorcery Adventure is refused on the stack of another spell; an instant one is not', () => {
    const g = setup();
    g.act({ kind: 'cast', seat: 0, iid: g.hand(ROGUE), info: { half: 0 }, pay: { self: true } });
    // With a spell on the stack: the Giant (no flash) and its sorcery Adventure can't be cast.
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand(GIANT), info: { half: 1 }, pay: { self: true } })).toMatch(/stack is empty/);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand(GIANT), pay: { self: true } })).toMatch(/stack is empty/);
    settle(g);
    // The stack is empty again: asked which part.
    g.act({ kind: 'cast', seat: 0, iid: g.hand(GIANT), pay: { self: true } });
    expect(g.question).toMatchObject({ options: ['Hill Giant {3}{G}', 'Rock Toss {G} (adventure)'] });
  });

  it('with only one part castable now, it is that part (an instant Adventure on a creature without flash)', () => {
    const CARDS2 = { ...CARDS, 'Slow Knight // Sudden Strike': ['Creature — Knight // Instant — Adventure', 'Vigilance\n//\nYou gain 2 life.', ['2', '2'], 2, '{1}{W} // {W}'] as CardSpec };
    const g = new LiveTable(CARDS2, [['Slow Knight // Sudden Strike', 'Bear'], []]).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bear'), pay: { self: true } });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Slow Knight // Sudden Strike'), pay: { self: true } });
    expect(g.snap.pending).toBeUndefined();
    expect(g.stackNames()).toEqual(['Bear', 'Sudden Strike']);
  });
});

describe('Rooms (709.5)', () => {
  const ROOM = 'Quiet Study // Grand Hall';
  const CARDS: Record<string, CardSpec> = {
    ...BASE,
    [ROOM]: ['Enchantment — Room // Enchantment — Room', 'When you unlock this door, you gain 3 life.\n//\nCreatures you control get +1/+1.', undefined, 6, '{1}{W} // {3}{W}'],
    Plains: ['Basic Land — Plains', '({T}: Add {W}.)'],
  };
  const power = (g: LiveTable, name: string) => charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(g.field(name)[0])!.power;
  const setup = () => new LiveTable(CARDS, [[ROOM, 'Bear', 'Bear', 'Plains', 'Plains', 'Plains', 'Plains'], ['Bear']]).put(0, 'Bear', 'Plains', 'Plains', 'Plains', 'Plains').act({ kind: 'start' });

  it('both doors sit on the one permanent, each ability marked with its door', () => {
    const b = setup().behaviourOf(ROOM)!;
    expect(b.faces).toHaveLength(1);
    expect(b.faces[0].abilities).toMatchObject([{ kind: 'triggered', door: 0, event: { on: 'unlocked', door: 0 } }, { kind: 'static', door: 1 }]);
  });

  it('cast as the right door: it costs that door, enters with it unlocked, and only its abilities work', () => {
    const g = setup();
    g.act({ kind: 'cast', seat: 0, iid: g.hand(ROOM), pay: { self: true } });
    expect(g.question).toMatchObject({ kind: 'choose_option', options: ['Quiet Study {1}{W}', 'Grand Hall {3}{W}'] });
    g.act({ kind: 'cancel', seat: 0 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand(ROOM), info: { half: 1 }, pay: { sources: g.field('Plains').map((iid) => ({ iid, index: 0 })) } });
    expect(pool(g)).toEqual({});
    expect(g.stackNames()).toEqual(['Grand Hall']);
    settle(g);
    const room = g.field(ROOM)[0];
    expect(g.t.cards[room].chosen).toEqual({ door1: '1' });
    expect(power(g, 'Bear')).toBe(3);
    // The left door is locked: its "when you unlock" didn't trigger.
    expect(g.t.players[0].life).toBe(40);
  });

  it('cast as the left door: "when you unlock this door" triggers as it enters (709.5h); the right door does nothing yet', () => {
    const g = setup();
    g.act({ kind: 'cast', seat: 0, iid: g.hand(ROOM), info: { half: 0 }, pay: { self: true } });
    settle(g);
    expect(g.t.cards[g.field(ROOM)[0]].chosen).toEqual({ door0: '1' });
    expect(g.t.players[0].life).toBe(43);
    expect(power(g, 'Bear')).toBe(2);
  });

  it('unlocking the other door: a special action for its mana cost, as a sorcery; then both work', () => {
    const g = setup();
    g.act({ kind: 'cast', seat: 0, iid: g.hand(ROOM), info: { half: 1 }, pay: { self: true } });
    const room = () => g.field(ROOM)[0];
    // Not while a spell is on the stack.
    settle(g);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bear'), pay: { self: true } });
    expect(g.refusal({ kind: 'unlock', seat: 0, iid: room(), door: 0 })).toMatch(/709\.5e/);
    settle(g);
    expect(g.refusal({ kind: 'unlock', seat: 0, iid: room(), door: 1 })).toMatch(/already unlocked/);
    expect(g.refusal({ kind: 'unlock', seat: 1, iid: room(), door: 0 })).toMatch(/controller/);
    g.act({ kind: 'unlock', seat: 0, iid: room(), pay: { sources: g.field('Plains').slice(0, 2).map((iid) => ({ iid, index: 0 })) } });
    expect(pool(g)).toEqual({});
    expect(g.t.cards[room()].chosen).toEqual({ door1: '1', door0: '1' });
    // No stack for the action itself; the trigger goes on the stack.
    expect(g.stackNames()).toEqual([ROOM]);
    settle(g);
    expect(g.t.players[0].life).toBe(43);
    expect(g.refusal({ kind: 'unlock', seat: 0, iid: room() })).toMatch(/both doors are unlocked/);
  });

  it("put onto the battlefield without being cast, both doors are locked: it has no abilities (709.5d)", () => {
    const g = new LiveTable(CARDS, [[ROOM, 'Bear'], []]).put(0, ROOM, 'Bear').act({ kind: 'start' });
    expect(g.t.cards[g.field(ROOM)[0]].chosen).toBeUndefined();
    expect(power(g, 'Bear')).toBe(2);
    // Both locked: asked which door.
    g.act({ kind: 'unlock', seat: 0, iid: g.field(ROOM)[0], pay: { self: true } });
    expect(g.question).toMatchObject({ options: ['Quiet Study {1}{W}', 'Grand Hall {3}{W}'] });
    g.act({ kind: 'answer', seat: 0, answer: 1 });
    expect(power(g, 'Bear')).toBe(3);
  });

  it('a Room is cast only at sorcery speed', () => {
    const g = setup();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bear'), pay: { self: true } });
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand(ROOM), info: { half: 0 }, pay: { self: true } })).toMatch(/stack is empty/);
  });
});

describe('split cards (709.3)', () => {
  const SPLIT = 'Singe // Soothe';
  const FUSED = 'Rise // Shine';
  const AFTER = 'Dusk Fall // Dawn Rise';
  const CARDS: Record<string, CardSpec> = {
    ...BASE,
    [SPLIT]: ['Instant // Sorcery', 'Singe deals 2 damage to any target.\n//\nYou gain 4 life.', undefined, 4, '{R} // {2}{W}'],
    [FUSED]: ['Instant // Instant', 'You gain 1 life.\n//\nYou gain 2 life.\nFuse', undefined, 3, '{W} // {1}{W}'],
    [AFTER]: ['Sorcery // Sorcery', 'You gain 2 life.\n//\nAftermath\nYou gain 5 life.', undefined, 5, '{1}{W} // {2}{W}'],
    Mountain: ['Basic Land — Mountain', '({T}: Add {R}.)'],
  };

  it('each half has its own timing: with a spell on the stack only the instant half is offered', () => {
    const g = new LiveTable(CARDS, [[SPLIT, 'Bear'], []]).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bear'), pay: { self: true } });
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand(SPLIT), info: { half: 1 }, pay: { self: true } })).toMatch(/stack is empty/);
    g.act({ kind: 'cast', seat: 0, iid: g.hand(SPLIT), pay: { self: true } });
    expect(g.stackNames()).toEqual(['Bear', 'Singe']);
  });

  it('the half cast is paid its own cost, is its own type on the stack, and the card goes to the graveyard', () => {
    const g = new LiveTable(CARDS, [[SPLIT, 'Scholar', 'Mountain'], []]).put(0, 'Scholar', 'Mountain').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand(SPLIT), info: { half: 0 }, targets: { t0: [{ seat: 1 }] }, pay: { sources: [{ iid: g.field('Mountain')[0], index: 0 }] } });
    expect(notes(g)).not.toMatch(/doesn't cover/);
    expect(g.snap.casts['0']).toEqual(['Instant']);
    settle(g);
    expect(g.t.players[1].life).toBe(38);
    expect(g.t.players[0].life).toBe(41);
    expect(names(g, 'graveyard')).toEqual([SPLIT]);
    // Off the stack it has both halves' names and types (709.4).
    expect(objInfo(g.t, inZone(g, SPLIT, 'graveyard'))).toMatchObject({ name: SPLIT, typeLine: 'Instant // Sorcery' });
  });

  it('fused from the hand: both halves happen, left first', () => {
    const g = new LiveTable(CARDS, [[FUSED], []]).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand(FUSED), pay: { self: true } });
    expect(g.question).toMatchObject({ options: ['Rise {W}', 'Shine {1}{W}', 'Both (fused) {W}{1}{W}'] });
    g.act({ kind: 'answer', seat: 0, answer: 2 });
    settle(g);
    expect(g.t.players[0].life).toBe(43);
    expect(names(g, 'graveyard')).toEqual([FUSED]);
  });

  it('aftermath: from the hand only the first half; from the graveyard the second, then exiled', () => {
    const g = new LiveTable(CARDS, [[AFTER], []]).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand(AFTER), pay: { self: true } });
    // No question: the aftermath half can't be cast from the hand.
    expect(g.stackNames()).toEqual(['Dusk Fall']);
    settle(g);
    expect(g.t.players[0].life).toBe(42);
    const inYard = inZone(g, AFTER, 'graveyard');
    g.act({ kind: 'cast', seat: 0, iid: inYard, info: { half: 1 }, pay: { self: true } });
    settle(g);
    expect(g.t.players[0].life).toBe(47);
    expect(names(g, 'exile')).toEqual([AFTER]);
  });
});

describe('double-faced cards (712)', () => {
  const MODAL = 'Grove Warden // Warden Shield';
  const PATH = 'Timber Path // Stone Path';
  const WOLF = 'Village Elder // Howling Alpha';
  const CARDS: Record<string, CardSpec> = {
    ...BASE,
    [MODAL]: ['Creature — Elf', '', ['2', '2'], 2, '{1}{G}'],
    [PATH]: ['Sorcery', '', undefined, 2, '{1}{G}'],
    [WOLF]: ['Creature — Human', '', ['1', '1'], 2, '{1}{G}'],
  };
  const face = (name: string, typeLine: string, oracleText = '') => ({ name, typeLine, oracleText, imageNormal: null, imageSmall: null });
  const FACES: Record<string, ReturnType<typeof face>[]> = {
    [MODAL]: [face('Grove Warden', 'Creature — Elf'), face('Warden Shield', 'Artifact', 'Creatures you control get +0/+1.')],
    [PATH]: [face('Timber Path', 'Sorcery', 'You gain 2 life.'), face('Stone Path', 'Land', '{T}: Add {G}.')],
    [WOLF]: [face('Village Elder', 'Creature — Human', '{3}: Transform this creature.'), face('Howling Alpha', 'Creature — Werewolf')],
  };
  const records = {
    [MODAL]: rec(MODAL, [{ name: 'Grove Warden', abilities: [] }, { name: 'Warden Shield', abilities: [{ kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, power: 0, toughness: 1, layer: '7c' } } as Ability] }]),
    [PATH]: rec(PATH, [{ name: 'Timber Path', abilities: [{ kind: 'spell', effects: [{ kind: 'gain_life', who: 'you', amount: 2 } as Effect] }] }, { name: 'Stone Path', abilities: [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{G}'] } as Effect], isManaAbility: true }] }]),
    [WOLF]: rec(WOLF, [{ name: 'Village Elder', abilities: [] }, { name: 'Howling Alpha', abilities: [] }]),
  };
  const setup = (hand: string[]) => {
    const g = new LiveTable(CARDS, [hand, []], records);
    g.t = { ...g.t, defs: Object.fromEntries(Object.entries(g.t.defs).map(([id, d]) => [id, FACES[d.name] ? { ...d, faces: FACES[d.name] } : d])) };
    g.start = g.t;
    return g.act({ kind: 'start' });
  };

  it('a modal card cast as its back face enters with that face up, and has that face\'s abilities', () => {
    const g = setup([MODAL, 'Bear']);
    g.put(0, 'Bear');
    g.act({ kind: 'cast', seat: 0, iid: g.hand(MODAL), info: { face: 1 } });
    expect(g.stackNames()).toEqual(['Warden Shield']);
    expect(notes(g)).toMatch(/pay it by hand/);
    settle(g);
    const iid = g.field(MODAL)[0];
    expect(g.t.cards[iid].faceIndex).toBe(1);
    const chars = charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf);
    expect(chars(iid)!.typeLine).toBe('Artifact');
    expect(chars(g.field('Bear')[0])!.toughness).toBe(3);
  });

  it('cast as its front face it enters front face up', () => {
    const g = setup([MODAL]);
    g.act({ kind: 'cast', seat: 0, iid: g.hand(MODAL), pay: { self: true } });
    expect(g.stackNames()).toEqual(['Grove Warden']);
    settle(g);
    expect(g.t.cards[g.field(MODAL)[0]].faceIndex).toBe(0);
  });

  it('a land back face is played as a land (its face up, a land drop), never cast', () => {
    const g = setup([PATH]);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand(PATH), info: { face: 1 } })).toMatch(/is a land/);
    g.act({ kind: 'play_land', seat: 0, iid: g.hand(PATH), face: 1 });
    const iid = g.field(PATH)[0];
    expect(g.t.cards[iid].faceIndex).toBe(1);
    expect(g.refusal({ kind: 'play_land', seat: 0, iid: g.hand('Forest') ?? 'x' })).toBeTruthy();
    g.act({ kind: 'activate', seat: 0, iid, index: 0 });
    expect(pool(g)).toEqual({ G: 1 });
  });

  it("a transforming card's back face can't be cast (712.8a)", () => {
    const g = setup([WOLF]);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand(WOLF), info: { face: 1 } })).toMatch(/only its front face/);
    g.act({ kind: 'cast', seat: 0, iid: g.hand(WOLF), pay: { self: true } });
    settle(g);
    expect(g.t.cards[g.field(WOLF)[0]].faceIndex).toBe(0);
  });
});

describe('"when you cast this spell, copy it" on a permanent spell (707.10f)', () => {
  const CARDS: Record<string, CardSpec> = {
    ...BASE,
    Communicator: ['Artifact', '', undefined, 3, '{3}'],
    Echo: ['Instant', '', undefined, 1, '{R}'],
    Watcher: ['Creature — Spirit', 'Whenever an artifact you control enters, you gain 1 life.', ['1', '1'], 1],
  };
  const records = {
    Communicator: rec('Communicator', [{ name: 'Communicator', abilities: [{ kind: 'triggered', event: { on: 'cast', what: { quantifier: 'this' }, who: 'you' }, zone: 'stack', effects: [{ kind: 'copy_spell', what: { quantifier: 'this' } } as Effect] } as Ability] }]),
    Echo: rec('Echo', [{ name: 'Echo', abilities: [
      { kind: 'spell', effects: [{ kind: 'gain_life', who: 'you', amount: 2 } as Effect] },
      { kind: 'triggered', event: { on: 'cast', what: { quantifier: 'this' }, who: 'you' }, zone: 'stack', effects: [{ kind: 'copy_spell', what: { quantifier: 'this' } } as Effect] } as Ability,
    ] }]),
  };

  it('settles: one copy, which becomes a token; the card itself enters too; the copy was not cast', () => {
    const g = new LiveTable(CARDS, [['Communicator', 'Watcher'], []], records).put(0, 'Watcher').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Communicator'), pay: { self: true } });
    expect(g.stackNames()).toEqual(['Communicator', 'Communicator']);
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 }); // the trigger resolves: a copy
    expect(g.snap.stack.items.map((i) => [i.kind, !!i.copy])).toEqual([['spell', false], ['spell', true]]);
    // The card is still in hand (on the stack), not moved by the copy.
    settle(g);
    const field = g.field('Communicator');
    expect(field).toHaveLength(2);
    expect(field.map((i) => g.t.cards[i].isToken).sort()).toEqual([false, true]);
    expect(names(g, 'graveyard')).toEqual([]);
    // Two artifacts entered: the token and the card.
    expect(g.t.players[0].life).toBe(42);
    expect(notes(g)).toMatch(/the copy becomes a token/);
  });

  it('a copy of an instant resolves and stops existing; the card goes to the graveyard once', () => {
    const g = new LiveTable(CARDS, [['Echo'], []], records).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Echo'), pay: { self: true } });
    settle(g);
    expect(g.t.players[0].life).toBe(44);
    expect(names(g, 'graveyard')).toEqual(['Echo']);
    expect(g.field('Echo')).toHaveLength(0);
  });

  it('a countered copy leaves the card where it is', () => {
    const g = new LiveTable(CARDS, [['Communicator'], ['Cancel']], records).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Communicator'), pay: { self: true } });
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    const copy = g.snap.stack.items.find((i) => i.copy)!;
    g.act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Cancel', 1), targets: { t0: [{ stackId: copy.id }] }, pay: { self: true } });
    g.act({ kind: 'pass', seat: 1 }).act({ kind: 'pass', seat: 0 }); // Cancel resolves
    expect(g.stackNames()).toEqual(['Communicator']);
    expect(names(g, 'graveyard')).toEqual([]);
    settle(g);
    expect(g.field('Communicator')).toHaveLength(1);
    expect(g.t.cards[g.field('Communicator')[0]].isToken).toBe(false);
  });
});
