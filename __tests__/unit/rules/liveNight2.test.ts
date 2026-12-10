/**
 * Night 2 (the twelve new decks), at the live table. Made-up cards only: read by the reader, or given
 * as records in the vocabulary of rules/behaviour/types.ts.
 *
 *  - 111.10h/u/v/w/x: the predefined Powerstone, Lander, Mutagen, Vibranium and Heartwood tokens;
 *    mana that "can't be spent to cast a nonartifact spell" pays for anything else (106.6).
 */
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
