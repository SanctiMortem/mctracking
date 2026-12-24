/**
 * Play council (2026-12-24): what the player SEES wrong in real-card scenes, one describe block per finding id.
 * Made-up cards with records written like the council's (no printed card text).
 */
import { faceDownLand, faceDownName } from '@/game/faceDown';
import { computeChars } from '@/rules/engine/characteristics';
import type { RulesOverlay } from '@/rules/state/overlay';
import { setup, table, type CardSpec, type LiveTable } from './liveZonesKit';

const viewOf = (g: LiveTable, overlay: RulesOverlay = g.snap.overlay) => ({ table: g.t, overlay });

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
