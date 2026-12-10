/**
 * Night 2 (the twelve new decks), at the live table. Made-up cards only: read by the reader, or given
 * as records in the vocabulary of rules/behaviour/types.ts.
 *
 *  - 111.10h/u/v/w/x: the predefined Powerstone, Lander, Mutagen, Vibranium and Heartwood tokens;
 *    mana that "can't be spent to cast a nonartifact spell" pays for anything else (106.6).
 *  - 702.189: firebending N adds N {R} as the creature attacks; the mana stays until end of combat.
 */
import type { CardDef } from '@/game';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { behaviourFor } from '@/rules/engine/catalog';
import { tokenBehaviour, predefinedTokenDef } from '@/rules/engine/tokens';
import { LiveTable, type CardSpec } from './liveTable';

const pool = (g: LiveTable, seat = 0) => g.snap.pool?.[String(seat)] ?? {};
const tied = (g: LiveTable, seat = 0) => g.snap.tied?.[String(seat)] ?? [];
const notes = (g: LiveTable) => (g.snap.recent ?? []).join('\n');

const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
};

describe('mana that can\'t be spent on something (106.6, 111.10h)', () => {
  const CARDS = {
    ...BASE,
    Stone: ['Artifact', "{T}: Add {C}. This mana can't be spent to cast a nonartifact spell."] as CardSpec,
    Cog: ['Artifact', '', undefined, 1, '{1}'] as CardSpec,
    Cub: ['Creature — Bear', '', ['1', '1'], 1, '{1}'] as CardSpec,
    Pump: ['Creature — Bear', '{1}: This creature gets +1/+1 until end of turn.', ['1', '1'], 1, '{G}'] as CardSpec,
  };
  const setup = () => new LiveTable(CARDS, [['Stone', 'Cog', 'Cub', 'Pump'], ['Bear']]).put(0, 'Stone', 'Pump').act({ kind: 'start' });

  it('the reader keeps it as a filter of what it may not pay for', () => {
    const a = setup().behaviourOf('Stone')!.faces[0].abilities[0];
    expect(a.kind === 'activated' && a.effects).toEqual([{ kind: 'add_mana', produces: ['{C}'], notSpendOn: [{ quantifier: 'a', noun: 'spell', notTypes: ['artifact'] }] }]);
  });

  it("it doesn't pay for a creature spell: the mana stays and the cost is left", () => {
    const g = setup();
    g.act({ kind: 'activate', seat: 0, iid: g.field('Stone')[0], index: 0 });
    expect(pool(g)).toEqual({});
    expect(tied(g)).toHaveLength(1);
    expect(notes(g)).toMatch(/anything but nonartifact spells/);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Cub') });
    expect(tied(g)[0].mana).toEqual({ C: 1 });
    expect(notes(g)).toMatch(/doesn't cover/);
  });

  it('it pays for an artifact spell', () => {
    const g = setup();
    g.act({ kind: 'activate', seat: 0, iid: g.field('Stone')[0], index: 0 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Cog') });
    expect(tied(g)).toHaveLength(0);
    expect(g.stackNames()).toEqual(['Cog']);
  });

  it('it pays for an activated ability, whatever the permanent is', () => {
    const g = setup();
    g.act({ kind: 'activate', seat: 0, iid: g.field('Stone')[0], index: 0 });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Pump')[0], index: 0 });
    expect(tied(g)).toHaveLength(0);
    expect(g.stackNames()).toEqual(['Pump']);
  });
});

describe('predefined tokens (111.10)', () => {
  const abilities = (n: string) => tokenBehaviour(`token:${n.toLowerCase()}`)!.faces[0].abilities;
  it('a Lander finds a basic land, tapped (111.10u)', () => {
    expect(abilities('Lander')[0]).toMatchObject({ kind: 'activated', costs: [{ kind: 'mana', mana: '{2}' }, { kind: 'tap' }, { kind: 'sacrifice' }], effects: [{ kind: 'search_library', to: 'battlefield', tapped: true, shuffle: true, what: { supertypes: ['basic'], types: ['land'] } }] });
  });
  it('a Mutagen puts a +1/+1 counter on target creature, as a sorcery (111.10v)', () => {
    expect(abilities('Mutagen')[0]).toMatchObject({ kind: 'activated', timing: 'sorcery', effects: [{ kind: 'add_counters', counter: '+1/+1', amount: 1, what: { quantifier: 'target', types: ['creature'] } }] });
  });
  it('a Vibranium is indestructible and taps for restricted {C} (111.10w)', () => {
    expect(abilities('Vibranium')).toMatchObject([{ kind: 'keyword', name: 'indestructible' }, { kind: 'activated', isManaAbility: true, effects: [{ kind: 'add_mana', produces: ['{C}'], notSpendOn: [{ notTypes: ['artifact'] }] }] }]);
  });
  it('a Heartwood is red and green and taps for {R} or {G} (111.10x)', () => {
    expect(predefinedTokenDef('Heartwood')!.colors).toEqual(['R', 'G']);
    expect(abilities('Heartwood')[0]).toMatchObject({ kind: 'activated', isManaAbility: true, effects: [{ kind: 'add_mana', produces: ['{R}', '{G}'], choice: 'one_of' }] });
  });
});

/** A made-up card's council record, as the table's catalog builds it (keywords expanded into their abilities). */
const rec = (name: string, typeLine: string, abilities: Ability[], pt?: [string, string]): CardBehaviour =>
  behaviourFor({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null } as CardDef, { [name]: { name, faces: [{ name, abilities }] } })!;
/** Pass priority round the table until the stack is empty (answers nothing). */
const settle = (g: LiveTable) => { for (let i = 0; i < 20 && g.snap.stack.items.length && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); };

describe('firebending (702.189)', () => {
  const CARDS = {
    ...BASE,
    Bender: ['Creature — Human Soldier', 'Firebending 2', ['2', '2'], 2, '{1}{R}'] as CardSpec,
    Student: ['Creature — Human Monk', 'Firebending X, where X is this creature\'s power.', ['3', '3'], 2, '{1}{R}'] as CardSpec,
    Spark: ['Instant', 'Draw a card.', undefined, 2, '{R}{R}'] as CardSpec,
    Watcher: ['Enchantment', 'Whenever you firebend, you gain 1 life.'] as CardSpec,
  };
  const records = {
    Student: rec('Student', 'Creature — Human Monk', [{ kind: 'keyword', name: 'firebending', param: 'X', amount: { stat: 'power', of: { quantifier: 'this' } } }]),
    Watcher: rec('Watcher', 'Enchantment', [{ kind: 'triggered', event: { on: 'keyword_action', name: 'firebend', who: 'you' }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]),
  };
  const toAttack = (g: LiveTable, names: string[]) => {
    for (let i = 0; i < 8 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    g.act({ kind: 'answer', seat: 0, answer: names.map((n) => g.field(n)[0]) });
  };

  it('attacking adds N {R}, which stays through the combat steps and is gone after combat', () => {
    const g = new LiveTable(CARDS, [['Bender', 'Spark'], ['Bear']], records).put(0, 'Bender').act({ kind: 'start' });
    toAttack(g, ['Bender']);
    expect(g.stackNames()).toEqual(['Bender']);
    settle(g);
    expect(tied(g).map((t) => [t.mana, t.persists])).toEqual([[{ R: 2 }, 'this_combat']]);
    expect(notes(g)).toMatch(/until end of combat/);
    // On to the declare blockers step: an ordinary pool would have emptied (106.4).
    g.act({ kind: 'advance', seat: 0, until: 'declare_blockers' });
    for (let i = 0; i < 4 && g.snap.pending; i++) g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: [] });
    expect(tied(g).map((t) => t.mana)).toEqual([{ R: 2 }]);
    // It pays for an instant during combat.
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Spark') });
    expect(g.stackNames()).toEqual(['Spark']);
    expect(tied(g)).toHaveLength(0);
  });

  it('unspent, it is lost when the combat phase ends', () => {
    const g = new LiveTable(CARDS, [['Bender', 'Spark'], ['Bear']], records).put(0, 'Bender').act({ kind: 'start' });
    toAttack(g, ['Bender']);
    settle(g);
    expect(tied(g)).toHaveLength(1);
    for (let i = 0; i < 30 && g.t.step !== 'main2' && g.t.turn === 1; i++) {
      if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] });
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    expect(g.t.step).toBe('main2');
    expect(tied(g)).toHaveLength(0);
  });

  it('with nothing to spend it on, combat runs on by itself and the mana is gone', () => {
    const g = new LiveTable(CARDS, [['Bender'], ['Bear']], records).put(0, 'Bender').act({ kind: 'start' });
    toAttack(g, ['Bender']);
    settle(g);
    expect(notes(g)).toMatch(/adds R2 .*until end of combat/);
    expect(tied(g)).toHaveLength(0);
  });

  it('"firebending X, where X is its power" counts the power as it resolves; "whenever you firebend" triggers', () => {
    const g = new LiveTable(CARDS, [['Student', 'Watcher', 'Spark'], ['Bear']], records).put(0, 'Student', 'Watcher').act({ kind: 'start' });
    const life = g.t.players[0].life;
    toAttack(g, ['Student']);
    settle(g);
    expect(tied(g).map((t) => t.mana)).toEqual([{ R: 3 }]);
    expect(g.t.players[0].life).toBe(life + 1);
  });
});
