/**
 * Counted mana abilities, the way the phone runs them (records by name from the real
 * /api/table/records handler, else the reader on the printed text; useGoldfish + useRulesEngine):
 *  - Elvish Archdruid "{T}: Add {G} for each Elf you control" counts every Elf, itself too, as it's
 *    activated; with Maskwood Nexus every creature is an Elf (non-Elf creatures count);
 *  - Elvish Mystic adds exactly one {G}; Gaea's Cradle counts creatures; Karametra's Acolyte counts
 *    devotion to green (700.5); Cabal Coffers pays {2} from the floating mana and counts Swamps;
 *    Nykthos asks the colour, then counts devotion to it;
 *  - mana abilities don't use the stack (605.3): straight into the floating pool, never "by hand";
 *  - a summoning-sick dork is refused with why (302.6); haste lifts it.
 */
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

import { act } from '@testing-library/react-native';

import { predefinedTokenDef } from '@/rules/engine/tokens';
import { ARCHDRUID, ACOLYTE, COFFERS, CRADLE, HASTE_ELF, NYKTHOS, SWAMP, game } from './countedManaTable';

const noByHand = (t: Awaited<ReturnType<typeof game>>) => expect(JSON.stringify(t.r().snap.notes ?? []) + JSON.stringify(t.r().recent)).not.toMatch(/by hand/);

describe('counted mana abilities (605: no stack, counted as activated)', () => {
  it('Elvish Archdruid with 5 Elves (itself and 4 Mystics) adds {G}×5 straight to the floating pool', async () => {
    const t = await game();
    expect(t.catalog.behaviourOf(ARCHDRUID.id)?.source).toBe('council');
    const [druid] = t.onto('Elvish Archdruid', 'Elvish Mystic', 'Elvish Mystic', 'Elvish Mystic', 'Elvish Mystic');
    t.nextTurn();
    expect(t.tapFor(druid)).toBe(true);
    expect(t.pool()).toEqual({ G: 5 });
    expect(t.r().snap.stack.items).toHaveLength(0);
    expect(t.g().state.cards[druid].tapped).toBe(true);
    noByHand(t);
  });

  it('under Maskwood Nexus the non-Elf creatures are Elves too: Archdruid + 2 Mystics + 2 Bears = {G}×5 (3 without it)', async () => {
    const t = await game();
    const [druid] = t.onto('Elvish Archdruid', 'Elvish Mystic', 'Elvish Mystic', 'Grizzly Bears', 'Grizzly Bears');
    t.nextTurn();
    expect(t.r().floatSources().find((s) => s.name === 'Elvish Archdruid')?.makes).toEqual({ G: 3 });
    t.onto('Maskwood Nexus');
    expect(t.r().floatSources().find((s) => s.name === 'Elvish Archdruid')?.makes).toEqual({ G: 5 });
    t.tapFor(druid);
    expect(t.pool()).toEqual({ G: 5 });
  });

  it('Elvish Mystic adds exactly one {G}', async () => {
    const t = await game();
    const [mystic] = t.onto('Elvish Mystic', 'Elvish Archdruid', 'Elvish Mystic');
    t.nextTurn();
    t.tapFor(mystic);
    expect(t.pool()).toEqual({ G: 1 });
  });

  it("a summoning-sick dork is refused, with why (302.6); one with haste isn't", async () => {
    const t = await game([HASTE_ELF]);
    const [mystic, hasty] = t.onto('Elvish Mystic', 'Hasty Elf');
    expect(t.tapFor(mystic)).toBe(false);
    expect(t.r().error).toMatch(/Elvish Mystic has summoning sickness, so it can't use \{T\} abilities yet \(302\.6\)/);
    expect(t.pool()).toEqual({});
    expect(t.g().state.cards[mystic].tapped).toBe(false);
    expect(t.r().floatSources().find((s) => s.name === 'Elvish Mystic')?.disabled).toMatch(/summoning sickness.*302\.6/);
    expect(t.tapFor(hasty)).toBe(true);
    expect(t.pool()).toEqual({ G: 1 });
  });

  it("Gaea's Cradle counts creatures; Karametra's Acolyte counts devotion to green", async () => {
    const t = await game([CRADLE, ACOLYTE]);
    const [cradle, acolyte] = t.onto("Gaea's Cradle", "Karametra's Acolyte", 'Elvish Archdruid', 'Grizzly Bears');
    t.nextTurn();
    t.tapFor(cradle);
    expect(t.pool()).toEqual({ G: 3 });
    // Devotion: Acolyte {3}{G} 1 + Archdruid {1}{G}{G} 2 + Bears {1}{G} 1 = 4.
    t.tapFor(acolyte);
    expect(t.pool()).toEqual({ G: 7 });
    noByHand(t);
  });

  it('Cabal Coffers pays {2} from the floating mana and adds {B} per Swamp; Nykthos asks the colour, then counts devotion', async () => {
    const t = await game([COFFERS, SWAMP, NYKTHOS]);
    const [coffers, s1, s2] = t.onto('Cabal Coffers', 'Swamp', 'Swamp', 'Swamp', 'Nykthos, Shrine to Nyx', 'Forest', 'Forest', 'Elvish Archdruid');
    t.nextTurn();
    t.tapFor(s1);
    t.tapFor(s2);
    expect(t.pool()).toEqual({ B: 2 });
    const coffersRow = t.r().floatSources().find((s) => s.name === 'Cabal Coffers')!;
    expect(coffersRow.makes).toEqual({ B: 3 });
    expect(coffersRow.cost).toBe('{2}');
    act(() => { t.r().floatMana(coffersRow); });
    expect(t.pool()).toEqual({ B: 3 });
    expect(t.g().state.cards[coffers].tapped).toBe(true);
    // Nykthos: two Forests float {G}{G} for its {2}; devotion to green is 2 (Archdruid).
    const forests = t.g().state.players[0].zones.battlefield.filter((i) => t.g().state.defs[t.g().state.cards[i].defId].name === 'Forest');
    forests.forEach((f) => t.tapFor(f));
    const nyk = t.r().floatSources().find((s) => s.name === 'Nykthos, Shrine to Nyx' && s.cost)!;
    expect(nyk.perColor).toMatchObject({ G: 2, B: 0 });
    act(() => { t.r().floatMana(nyk); });
    // {B}{B}{B} + {G}{G} floating and {2} to pay: which mana stays is asked first (601.2h), then the colour (none was given): Green.
    const asked = () => t.r().snap.private['0']?.question as { kind: string; options: string[] };
    const answer = (o: string) => { expect(asked().options).toContain(o); act(() => { t.r().act({ kind: 'answer', seat: 0, answer: asked().options.indexOf(o) }); }); };
    expect(t.r().snap.pending?.text).toMatch(/keep which mana floating/);
    answer('{B}{G}{G}');
    answer('Green');
    expect(t.pool()).toEqual({ B: 1, G: 4 });
    expect(t.r().snap.stack.items).toHaveLength(0);
  });

  it('Treasures (sacrifice: any colour) make the colour picked', async () => {
    const t = await game();
    act(() => { t.g().dispatch({ type: 'token_create', seat: 0, def: predefinedTokenDef('Treasure')!, count: 2 }); });
    const row = t.r().floatSources().find((s) => s.name === 'Treasure')!;
    expect(row.iids).toHaveLength(2);
    expect(row.sacrifice).toBe(true);
    expect(row.options).toEqual(['W', 'U', 'B', 'R', 'G']);
    act(() => { t.r().floatMana(row, 'R'); });
    expect(t.pool()).toEqual({ R: 1 });
    expect(t.g().state.players[0].zones.battlefield.filter((i) => t.g().state.cards[i].isToken)).toHaveLength(1);
  });
});

describe('the reader: "Add an amount of {G} equal to …" and "X mana … where X is"', () => {
  const { readCard } = jest.requireActual('@/rules/behaviour/read') as typeof import('@/rules/behaviour/read');
  const { keywordMatcher } = jest.requireActual('@/rules/oracle/analyze') as typeof import('@/rules/oracle/analyze');
  const ctx = { keywords: keywordMatcher(['Vigilance']) };
  const mana = (name: string, text: string) => readCard({ oracle_id: 'o', name, oracle_text: text, type_line: 'Creature — Elf Druid' }, ctx).faces[0].abilities.filter((a) => a.kind === 'activated');
  it("its power, the greatest power among your creatures, devotion, life gained this turn", () => {
    expect(mana('Viridian Joiner', "{T}: Add an amount of {G} equal to Viridian Joiner's power.")[0]).toMatchObject({ isManaAbility: true, effects: [{ kind: 'add_mana', produces: ['{G}'], amount: { stat: 'power', of: { quantifier: 'this' } } }] });
    expect(mana('Bighorner Rancher', 'Vigilance\n{T}: Add an amount of {G} equal to the greatest power among creatures you control.')[0]).toMatchObject({ isManaAbility: true, effects: [{ amount: { aggregate: 'greatest', stat: 'power', among: { controller: 'you', types: ['creature'] } } }] });
    expect(mana("Karametra's Acolyte", '{T}: Add an amount of {G} equal to your devotion to green.')[0]).toMatchObject({ effects: [{ amount: { devotion: ['green'] } }] });
    expect(mana('Accomplished Alchemist', '{T}: Add X mana of any one color, where X is the amount of life you gained this turn.')[0]).toMatchObject({ isManaAbility: true, effects: [{ choice: 'any_color', amount: { ref: 'life_gained_this_turn' } }] });
  });
});
