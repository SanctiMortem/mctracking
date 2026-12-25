/**
 * Play council (2026-12-24): what the player SEES wrong in real-card scenes, one describe block per finding id.
 * Made-up cards with records written like the council's (no printed card text).
 */
import { faceDownLand, faceDownName } from '@/game/faceDown';
import { altCosts } from '@/rules/engine/altCosts';
import { computeChars } from '@/rules/engine/characteristics';
import { mayPlayWords } from '@/rules/engine/live';
import { liveStatics, staticStands } from '@/rules/engine/statics';
import type { RulesOverlay } from '@/rules/state/overlay';
import { printed, rec, setup, table, type CardSpec, type LiveTable } from './liveZonesKit';

const viewOf = (g: LiveTable, overlay: RulesOverlay = g.snap.overlay) => ({ table: g.t, overlay });
const kwOf = (g: LiveTable, iid: string) => computeChars(viewOf(g), g.behaviourOf).of(iid)?.keywords ?? [];

describe('PC-07: a face-down permanent returned as a Forest land (Yedora, Grave Gardener) is a land, not a 2/2', () => {
  const make = () => {
    const g = table({}, [['Bear', 'Ogre'], []], {}, false);
    g.put(0, 'Bear', 'Ogre');
    g.act({ kind: 'start' });
    const [bear] = g.field('Bear');
    const [ogre] = g.field('Ogre');
    setup(g, { type: 'flip', seat: 0, iid: bear, faceDown: true } as never, { type: 'flip', seat: 0, iid: ogre, faceDown: true } as never);
    // What the engine records when the card comes back "face down as a Forest land" (one 'becomes' effect).
    const overlay = { ...g.snap.overlay, effects: [...(g.snap.overlay.effects ?? []), { kind: 'becomes', iid: bear, until: 'permanent', by: 0, turn: 1, source: ogre, setTypes: ['land', 'Forest'], seq: 900 }] } as RulesOverlay;
    return { g, bear, ogre, overlay };
  };

  it('has no power or toughness (208.3) and is a Land — Forest; a plain face-down creature stays 2/2', () => {
    const { g, bear, ogre, overlay } = make();
    const c = computeChars(viewOf(g, overlay), g.behaviourOf);
    expect(c.of(bear)).toMatchObject({ typeLine: 'Land — Forest' });
    expect(c.of(bear)?.power).toBeUndefined();
    expect(c.of(bear)?.toughness).toBeUndefined();
    expect(c.ptSteps(bear)).toEqual([]);
    expect(c.of(ogre)).toMatchObject({ typeLine: 'Creature', power: 2, toughness: 2 });
  });

  it('survives being saved and sent as JSON: what was worked out about it is the same, and so are the statics that count', () => {
    const { g, bear, ogre, overlay } = make();
    const view = { table: { ...g.t, rules: { ...g.t.rules!, overlay } }, overlay };
    const was = computeChars(view, g.behaviourOf).of(bear)!;
    expect(was.noAbilities).toBe(true);
    expect(Number.isFinite(was.lostAbilitiesAt)).toBe(true); // (-Infinity would come back as null)
    expect(JSON.parse(JSON.stringify(was))).toEqual(was);
    const table2 = JSON.parse(JSON.stringify(view.table)) as typeof view.table;
    const again = { table: table2, overlay: table2.rules!.overlay };
    expect(computeChars(again, g.behaviourOf).of(bear)).toEqual(was);
    expect(liveStatics(again, g.behaviourOf)).toEqual(liveStatics(view, g.behaviourOf));
    // Whatever was given to it, however early, stays (305.7 takes its own abilities only).
    const early = { sourceIid: bear, grantedBy: { iid: ogre, at: -1 } } as never;
    expect(staticStands(early, (iid) => (iid === bear ? was.lostAbilitiesAt : undefined))).toBe(true);
  });

  it('is named "Face-down land N", never "Face-down creature"; the other keeps its creature name and number', () => {
    const { g, bear, ogre, overlay } = make();
    const state = { ...g.t, rules: { ...g.t.rules!, overlay } };
    expect(faceDownLand(state, bear)).toBe(true);
    expect(faceDownLand(state, ogre)).toBe(false);
    expect(faceDownName(state, bear)).toMatch(/^Face-down land \d$/);
    expect(faceDownName(state, ogre)).toMatch(/^Face-down creature \d$/);
    // Turned face up later: no longer a face-down land.
    const up = { ...state, cards: { ...state.cards, [bear]: { ...state.cards[bear], faceDown: false } } };
    expect(faceDownLand(up, bear)).toBe(false);
  });
});

describe('PC-08: "red creature and artifact cards in your hand have warp" (Tannuk) gives nothing on the battlefield', () => {
  const CARDS: Record<string, CardSpec> = {
    Captain: ['Legendary Creature — Kobold Warrior', '', ['3', '5'], 4, '{2}{R}{R}'],
    Drake: ['Creature — Drake', '', ['4', '4'], 5, '{3}{R}{R}'],
  };
  const RECORDS = {
    Captain: rec('Captain', [{ kind: 'static', effect: { kind: 'grant_all', layer: '6', keywords: [],
      what: { quantifier: 'each', noun: 'card', zone: 'hand', controller: 'you', anyOf: [{ quantifier: 'each', types: ['artifact'] }, { quantifier: 'each', types: ['creature'], colors: ['red'] }] },
      abilities: [{ kind: 'keyword', name: 'warp', param: '{2}{R}' }] } }] as never),
  };

  it('no warp on the red creatures, the artifact or the Treasure-like token on the battlefield; the red card in hand still has it', () => {
    const g = table(CARDS, [['Drake', 'Captain', 'Bear', 'Relic'], []], RECORDS, false);
    printed(g, 'Captain', { colors: ['R'] });
    printed(g, 'Drake', { colors: ['R'] });
    printed(g, 'Bear', { colors: ['R'] });
    g.put(0, 'Captain', 'Bear', 'Relic');
    g.act({ kind: 'start' });
    for (const n of ['Captain', 'Bear', 'Relic']) expect(kwOf(g, g.field(n)[0]).join()).not.toMatch(/warp/);
    expect(g.behaviourOf && altCosts(viewOf(g), g.behaviourOf, 0, g.hand('Drake')).map((a) => a.alt)).toContain('warp');
  });
});

describe('PC-09: "each nonland card in your graveyard has escape" (Underworld Breach) gives nothing on the battlefield', () => {
  const CARDS: Record<string, CardSpec> = { Breach: ['Enchantment', '', undefined, 2, '{1}{R}'] };
  const RECORDS = {
    Breach: rec('Breach', [{ kind: 'static', effect: { kind: 'grant_all', layer: '6', keywords: ['escape'], keywordCost: 'its_mana_cost',
      what: { quantifier: 'each', noun: 'card', notTypes: ['land'], zone: 'graveyard', controller: 'you' },
      keywordExtraCosts: [{ kind: 'exile', what: { quantifier: 'another', noun: 'card', zone: 'graveyard', controller: 'you', count: 3 } }] } }] as never),
  };

  it('the Breach and the creatures on the battlefield have no escape keyword', () => {
    const g = table(CARDS, [['Breach', 'Bear', 'Relic'], []], RECORDS, false);
    g.put(0, 'Breach', 'Bear', 'Relic');
    g.act({ kind: 'start' });
    for (const n of ['Breach', 'Bear', 'Relic']) expect(kwOf(g, g.field(n)[0])).not.toContain('escape');
  });
});

describe('PC-10: an exile permission "until your next end step" (Dragonhawk) says so in the note', () => {
  it('reads "until their next end step", not "for as long as it stays exiled"; one that never ends still says that', () => {
    const g = table({}, [['Bear'], []], {}, false);
    g.put(0, 'Bear');
    g.act({ kind: 'start' });
    const [bear] = g.field('Bear');
    const words = (until: string) => mayPlayWords(g.t, { tableEvents: [], overlayEvents: [{ type: 'may_play', grant: { iids: [bear], seat: 0, mode: 'cast', until, by: 0, turn: 1 } }] } as never, 'Hawk');
    expect(words('until_your_next_end_step').join()).toMatch(/may cast Bear until their next end step/);
    expect(words('until_your_next_end_step').join()).not.toMatch(/stays exiled/);
    expect(words('until_your_next_turn').join()).toMatch(/until their next turn/);
    expect(words('permanent').join()).toMatch(/for as long as it stays exiled/);
  });
});
