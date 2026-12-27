/**
 * Four fixes the scene scripts found, at the live table. Made-up cards only.
 *
 *  - 608.2c: a later instruction of a resolution sees the tokens an earlier one made: "+X/+0, where X is the
 *    number of artifacts you control" counts them (608.2h), "creatures you control gain haste" covers them
 *    (611.2c), and so do counters "on each", "becomes", a damage equal to a count and "if you control …".
 *  - 608.2h / 113.7a: "that creature deals damage" after the creature left the battlefield: dealt all the same,
 *    by the creature as it last existed (lifelink, deathtouch, its power).
 *  - 111.4 / 205.1: a token's type line: card types before the dash, subtypes after; its name is not a subtype.
 *  - 601.2 / 730.1: a spell abandoned while its target is being chosen is taken back (stack, mana, triggers).
 */
import type { CardDef } from '@/game';
import type { Ability, Amount, CardBehaviour, Effect, ObjectSpec } from '@/rules/behaviour/types';
import { behaviourFor } from '@/rules/engine/catalog';
import { charsFor } from '@/rules/engine/characteristics';
import { tokenTypeLine } from '@/rules/engine/tokens';
import { LiveTable, type CardSpec } from './liveTable';

const notes = (g: LiveTable) => (g.snap.recent ?? []).join('\n');
const rec = (name: string, typeLine: string, abilities: Ability[], pt?: [string, string]): CardBehaviour =>
  behaviourFor({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null } as CardDef, { [name]: { name, faces: [{ name, abilities }] } })!;
const settle = (g: LiveTable) => { for (let i = 0; i < 30 && g.snap.stack.items.length && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); };
const chars = (g: LiveTable, iid: string) => charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(iid)!;
const typeLine = (g: LiveTable, iid: string) => g.t.defs[g.t.cards[iid].defId].typeLine;
const life = (g: LiveTable) => g.t.players.map((p) => p.life);

const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Elf: ['Creature — Elf', '', ['1', '1'], 1, '{G}'],
  Cog: ['Artifact', '', undefined, 1, '{1}'],
};

const GIZMO = { name: 'Gizmo', types: ['artifact', 'Gizmo'] };
const RECRUIT = { name: 'Recruit', power: '2', toughness: '2', types: ['creature', 'Recruit'] };
const YOUR_ARTIFACTS: Amount = { countOf: { quantifier: 'each', types: ['artifact'], controller: 'you' } };
const YOUR_CREATURES: ObjectSpec = { quantifier: 'each', types: ['creature'], controller: 'you' };
const maker = (name: string, effects: Effect[]): CardBehaviour => rec(name, 'Creature — Sphinx', [{ kind: 'activated', costs: [], isManaAbility: false, effects }], ['5', '4']);

describe('a later instruction sees the tokens an earlier one made (608.2c)', () => {
  const CARDS: Record<string, CardSpec> = {
    ...BASE,
    Tinker: ['Creature — Sphinx', '', ['5', '4']], Drill: ['Creature — Sphinx', '', ['5', '4']], Blesser: ['Creature — Sphinx', '', ['5', '4']],
    Plater: ['Creature — Sphinx', '', ['5', '4']], Volley: ['Creature — Sphinx', '', ['5', '4']], Checker: ['Creature — Sphinx', '', ['5', '4']],
    Mixed: ['Creature — Sphinx', '', ['5', '4']],
  };
  const records = {
    Tinker: maker('Tinker', [
      { kind: 'create_token', who: 'you', amount: 1, token: GIZMO },
      { kind: 'pump', what: { quantifier: 'this' }, power: YOUR_ARTIFACTS, toughness: 0, duration: 'end_of_turn' },
    ]),
    Drill: maker('Drill', [
      { kind: 'create_token', who: 'you', amount: 1, token: RECRUIT },
      { kind: 'grant', what: YOUR_CREATURES, keywords: ['haste'], duration: 'end_of_turn' },
    ]),
    Blesser: maker('Blesser', [
      { kind: 'create_token', who: 'you', amount: 2, token: RECRUIT },
      { kind: 'add_counters', what: YOUR_CREATURES, counter: '+1/+1', amount: 1 },
    ]),
    Plater: maker('Plater', [
      { kind: 'create_token', who: 'you', amount: 1, token: RECRUIT },
      { kind: 'becomes', what: YOUR_CREATURES, addTypes: ['artifact'], duration: 'end_of_turn' },
    ]),
    Volley: maker('Volley', [
      { kind: 'create_token', who: 'you', amount: 1, token: RECRUIT },
      { kind: 'damage', to: 'each_opponent', amount: { countOf: YOUR_CREATURES } },
    ]),
    Checker: maker('Checker', [
      { kind: 'create_token', who: 'you', amount: 1, token: GIZMO },
      { kind: 'if', condition: { kind: 'controls', who: 'you', what: { quantifier: 'a', types: ['artifact'] }, atLeast: 2 }, then: [{ kind: 'gain_life', who: 'you', amount: 3 }] },
      { kind: 'if', condition: { kind: 'compare', left: YOUR_ARTIFACTS, op: '>=', right: 2 }, then: [{ kind: 'gain_life', who: 'you', amount: 4 }] },
    ]),
    // The artifact token is not a creature (no haste); the creature token is not an artifact (not counted).
    Mixed: maker('Mixed', [
      { kind: 'create_token', who: 'you', amount: 1, token: GIZMO },
      { kind: 'create_token', who: 'you', amount: 1, token: RECRUIT },
      { kind: 'grant', what: YOUR_CREATURES, keywords: ['haste'], duration: 'end_of_turn' },
      { kind: 'pump', what: { quantifier: 'this' }, power: YOUR_ARTIFACTS, toughness: 0, duration: 'end_of_turn' },
    ]),
  };
  const setup = (name: string, ...more: string[]) => new LiveTable(CARDS, [[name, ...more], ['Bear', 'Cog']], records).put(0, name, ...more).put(1, 'Bear', 'Cog').act({ kind: 'start' });
  const use = (g: LiveTable, name: string) => { g.act({ kind: 'activate', seat: 0, iid: g.field(name)[0], index: 0 }); settle(g); };

  it('"create a token, then this gets +X/+0, X the artifacts you control": the new token is counted', () => {
    const g = setup('Tinker');
    use(g, 'Tinker');
    expect(g.field('Gizmo')).toHaveLength(1);
    expect(chars(g, g.field('Tinker')[0]).power).toBe(6);
    // The number is locked in (608.2h); a second activation counts both tokens, on top of the first bonus.
    use(g, 'Tinker');
    expect(chars(g, g.field('Tinker')[0]).power).toBe(8);
  });

  it('with an artifact already there it is one more; an opponent\'s artifact is not counted', () => {
    const g = setup('Tinker', 'Cog');
    use(g, 'Tinker');
    expect(chars(g, g.field('Tinker')[0]).power).toBe(7);
  });

  it('"create a token, then creatures you control gain haste": the new token has haste, a later one does not (611.2c)', () => {
    const g = setup('Drill', 'Elf');
    use(g, 'Drill');
    const [first] = g.field('Recruit');
    expect(chars(g, first).keywords).toContain('haste');
    expect(chars(g, g.field('Elf')[0]).keywords).toContain('haste');
    expect(chars(g, g.field('Bear', 1)[0]).keywords ?? []).not.toContain('haste');
    expect(notes(g)).toMatch(/Recruit gains haste/);
    // It can attack the turn it was made.
    expect(g.refusal({ kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [{ iid: first, defender: 1 }] } as never)).toBeNull();
  });

  it('"create two tokens, then put a +1/+1 counter on each creature you control": both tokens get one', () => {
    const g = setup('Blesser');
    use(g, 'Blesser');
    expect(g.field('Recruit')).toHaveLength(2);
    for (const iid of [...g.field('Recruit'), ...g.field('Blesser')]) expect(g.t.cards[iid].counters['+1/+1']).toBe(1);
    expect(JSON.stringify(g.t)).toBe(JSON.stringify(g.replayed()));
  });

  it('"create a token, then creatures you control become artifacts": the token too', () => {
    const g = setup('Plater');
    use(g, 'Plater');
    expect(chars(g, g.field('Recruit')[0]).typeLine).toMatch(/Artifact/);
    expect(chars(g, g.field('Plater')[0]).typeLine).toMatch(/Artifact/);
  });

  it('"create a token, then deal damage equal to the number of creatures you control": the token is counted', () => {
    const g = setup('Volley');
    use(g, 'Volley');
    expect(life(g)).toEqual([40, 38]);
  });

  it('"create a token. If you control two or more artifacts, …": the token counts, as a set and as a number', () => {
    const g = setup('Checker', 'Cog');
    use(g, 'Checker');
    expect(life(g)[0]).toBe(47);
    const alone = setup('Checker');
    use(alone, 'Checker');
    expect(life(alone)[0]).toBe(40);
  });

  it('each token is judged as what it is: an artifact token gets no haste, a creature token is no artifact', () => {
    const g = setup('Mixed');
    use(g, 'Mixed');
    expect(chars(g, g.field('Recruit')[0]).keywords).toContain('haste');
    expect(chars(g, g.field('Gizmo')[0]).keywords ?? []).not.toContain('haste');
    expect(chars(g, g.field('Mixed')[0]).power).toBe(6);
  });
});

describe('"that creature deals damage" after it left the battlefield (608.2h)', () => {
  const CARDS: Record<string, CardSpec> = {
    ...BASE,
    Marshal: ['Creature — Sphinx', '', ['1', '4']],
    Mauler: ['Creature — Sphinx', '', ['1', '4']],
    Leech: ['Creature — Bat', 'Lifelink', ['3', '1'], 2, '{1}{G}'],
  };
  const records = {
    Marshal: rec('Marshal', 'Creature — Sphinx', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'a', types: ['creature'], controller: 'you' } }, effects: [{ kind: 'damage', to: 'each_opponent', amount: 1, source: { quantifier: 'that' } }] }], ['1', '4']),
    Mauler: rec('Mauler', 'Creature — Sphinx', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'a', types: ['creature'], controller: 'you' } }, effects: [{ kind: 'damage', to: 'each_opponent', amount: { stat: 'power', of: { quantifier: 'that' } }, source: { quantifier: 'that' } }] }], ['1', '4']),
  };
  const setup = (boss: string, attacker: string) => {
    const g = new LiveTable(CARDS, [[boss, attacker], ['Elf'], ['Elf']], records).put(0, boss, attacker).act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: g.field(attacker)[0], defender: 1 }] } as never);
    for (let i = 0; i < 6 && g.question; i++) {
      const q = g.question!;
      g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: q.kind === 'choose_objects' ? [g.field(attacker)[0]] : q.kind === 'choose_option' ? 0 : true });
    }
    expect(g.stackNames()).toEqual([boss]);
    return g;
  };
  const dies = (g: LiveTable, name: string) => g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.field(name)[0]], to: 'graveyard' }] });

  it('the attacker is gone when the trigger resolves: each opponent still takes 1', () => {
    const g = setup('Marshal', 'Bear');
    dies(g, 'Bear');
    expect(g.stackNames()).toEqual(['Marshal']);
    settle(g);
    expect(life(g)).toEqual([40, 39, 39]);
  });

  it('still on the battlefield: the same damage (nothing changed there)', () => {
    const g = setup('Marshal', 'Bear');
    settle(g);
    // (Then the unblocked 2/2 connects: 2 more to the player it attacked.)
    expect(life(g)).toEqual([40, 37, 39]);
  });

  it('its lifelink as it last existed: its controller gains the life', () => {
    const g = setup('Marshal', 'Leech');
    dies(g, 'Leech');
    settle(g);
    expect(life(g)).toEqual([42, 39, 39]);
  });

  it('"damage equal to its power": its power as it last existed', () => {
    const g = setup('Mauler', 'Leech');
    dies(g, 'Leech');
    settle(g);
    expect(life(g)).toEqual([46, 37, 37]);
  });
});

describe("a token's type line (111.4, 205.1)", () => {
  it('card types before the dash, subtypes after it; the name is not a subtype', () => {
    expect(tokenTypeLine({ name: 'Rookie', types: ['creature', 'Wizard', 'Soldier'] })).toBe('Token Creature — Wizard Soldier');
    expect(tokenTypeLine({ name: 'Elf Warrior', types: ['creature', 'Elf', 'Warrior'] })).toBe('Token Creature — Elf Warrior');
    expect(tokenTypeLine({ name: 'Gizmo', types: ['artifact', 'Gizmo'] })).toBe('Token Artifact — Gizmo');
    expect(tokenTypeLine({ name: 'Old Ring', types: ['snow', 'artifact'] })).toBe('Token Snow Artifact');
    expect(tokenTypeLine({ name: 'Big Fish', types: ['legendary', 'creature', 'Fish'] })).toBe('Token Legendary Creature — Fish');
    expect(tokenTypeLine({ name: 'Cart', types: ['artifact', 'vehicle'] })).toBe('Token Artifact — Vehicle');
    // A creature token whose record lists no subtype: its name is its creature types.
    expect(tokenTypeLine({ name: 'Soldier', types: ['creature'] })).toBe('Token Creature — Soldier');
  });

  const CARDS: Record<string, CardSpec> = {
    ...BASE,
    Academy: ['Creature — Sphinx', '', ['1', '4']],
    Sergeant: ['Creature — Human Soldier', 'Other Soldiers you control get +1/+1.', ['1', '1']],
    Archmage: ['Creature — Human Wizard', 'Other Wizards you control get +1/+1.', ['1', '1']],
    Dean: ['Creature — Human', 'Other Rookies you control get +1/+1.', ['1', '1']],
    Twin: ['Enchantment', ''],
  };
  const ROOKIE = { name: 'Rookie', power: '2', toughness: '2', colors: [], types: ['creature', 'Wizard', 'Soldier'] };
  const records = {
    Academy: maker('Academy', [{ kind: 'create_token', who: 'you', amount: 1, token: ROOKIE }]),
    // "If one or more tokens would be created under your control, those tokens plus a Rookie are created instead."
    Twin: rec('Twin', 'Enchantment', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'tokens', who: 'you', also: ROOKIE } } as Ability]),
  };

  it('a Wizard Soldier token with its own name is a Wizard and a Soldier, and nothing by its name', () => {
    const g = new LiveTable(CARDS, [['Academy', 'Sergeant', 'Archmage', 'Dean'], ['Bear']], records).put(0, 'Academy', 'Sergeant', 'Archmage', 'Dean').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Academy')[0], index: 0 });
    settle(g);
    const [token] = g.field('Rookie');
    expect(typeLine(g, token)).toBe('Token Creature — Wizard Soldier');
    expect(g.t.defs[g.t.cards[token].defId].name).toBe('Rookie');
    expect([chars(g, token).power, chars(g, token).toughness]).toEqual([4, 4]);
  });

  it('the additional token of a replacement effect has the same type line', () => {
    const g = new LiveTable(CARDS, [['Academy', 'Twin'], ['Bear']], records).put(0, 'Academy', 'Twin').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Academy')[0], index: 0 });
    settle(g);
    expect(g.field('Rookie')).toHaveLength(2);
    for (const token of g.field('Rookie')) expect(typeLine(g, token)).toBe('Token Creature — Wizard Soldier');
  });
});

describe('a cast abandoned while its target is chosen is taken back (601.2, 730.1)', () => {
  const CARDS: Record<string, CardSpec> = {
    ...BASE,
    Zap: ['Instant', 'Zap deals 2 damage to target creature.', undefined, 1, '{G}'],
    Watcher: ['Creature — Bird', 'Whenever you cast an instant spell, you gain 1 life.', ['1', '1'], 2, '{1}{G}'],
    Pinger: ['Creature — Wizard', '{T}: This creature deals 1 damage to target creature.', ['1', '1'], 2, '{1}{G}'],
    Altar: ['Artifact', 'Sacrifice a creature: Altar deals 1 damage to target creature.'],
  };
  const setup = () => new LiveTable(CARDS, [['Zap', 'Bear', 'Watcher', 'Pinger', 'Altar', 'Forest'], ['Bear']]).put(0, 'Bear', 'Watcher', 'Pinger', 'Altar', 'Forest').put(1, 'Bear').act({ kind: 'start' });
  const forest = (g: LiveTable) => g.field('Forest')[0];
  const zap = (g: LiveTable) => g.act({ kind: 'cast', seat: 0, iid: g.hand('Zap'), pay: { sources: [{ iid: forest(g), index: 0 }] } });

  it('cancel at "choose a target": off the stack, the land untapped, its cast trigger gone, the engine still running', () => {
    const g = setup();
    zap(g);
    expect(g.snap.pending?.kind).toBe('targets');
    // (Its cast trigger waits: the spell isn't cast until its target is chosen, 601.2i.)
    expect(g.stackNames()).toEqual(['Zap']);
    expect(g.snap.waiting?.triggered.map((t) => t.behaviour.name)).toEqual(['Watcher']);
    expect(g.t.cards[forest(g)].tapped).toBe(true);
    g.act({ kind: 'cancel', seat: 0 });
    expect(g.snap.waiting).toBeUndefined();
    expect(g.snap.stuck).toBeUndefined();
    expect(g.snap.pending).toBeUndefined();
    expect(g.stackNames()).toEqual([]);
    expect(g.t.cards[forest(g)].tapped).toBe(false);
    expect(g.hand('Zap')).toBeDefined();
    expect(notes(g)).toMatch(/taken back/);
    expect(JSON.stringify(g.t)).toBe(JSON.stringify(g.replayed()));
    // The game goes on: cast again, choose the target this time.
    zap(g);
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Bear', 1)[0]] });
    settle(g);
    expect(g.field('Bear', 1)).toHaveLength(0);
    expect(life(g)[0]).toBe(41);
  });

  it('once the target is chosen there is nothing to take back', () => {
    const g = setup();
    zap(g);
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Bear', 1)[0]] });
    expect(g.refusal({ kind: 'cancel', seat: 0 })).toMatch(/Nothing to cancel/);
    expect(g.stackNames()).toEqual(['Zap', 'Watcher']);
  });

  it('an ability whose cost was only to tap: taken back the same way (602.2b)', () => {
    const g = setup();
    const pinger = g.field('Pinger')[0];
    g.act({ kind: 'activate', seat: 0, iid: pinger, index: 0 });
    expect(g.snap.pending?.kind).toBe('targets');
    expect(g.t.cards[pinger].tapped).toBe(true);
    g.act({ kind: 'cancel', seat: 0 });
    expect(g.snap.stuck).toBeUndefined();
    expect(g.stackNames()).toEqual([]);
    expect(g.t.cards[pinger].tapped).toBe(false);
  });

  it('a sacrifice cost: the target is asked before the cost is paid (601.2c), so cancelling there loses nothing', () => {
    const g = setup();
    const bears = g.field('Bear').length;
    g.act({ kind: 'activate', seat: 0, iid: g.field('Altar')[0], index: 0 });
    expect(g.question?.text).toMatch(/choose a target/);
    g.act({ kind: 'cancel', seat: 0 });
    expect(g.snap.stuck).toBeUndefined();
    expect(g.stackNames()).toEqual([]);
    expect(g.field('Bear')).toHaveLength(bears);
  });
});
