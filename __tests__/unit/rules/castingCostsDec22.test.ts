/**
 * Casting and costs left by hand after the 2026-12-22 audit (A-12, A-03), at the live table with made-up cards:
 *  - emerge (702.119): the creature to sacrifice is chosen with the cost, its mana value comes off (generic only);
 *  - jump-start (702.133): cast from the graveyard by discarding a card, exiled as it leaves the stack;
 *  - plot (702.170): a special action from the hand at sorcery speed; cast free from exile on a later turn;
 *  - entwine (702.42): all modes for its additional cost.
 */
import type { CardDef } from '@/game';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { behaviourFor } from '@/rules/engine/catalog';
import { altCosts } from '@/rules/engine/altCosts';
import { spellCost } from '@/rules/engine/costs';
import { idleKeywords } from '@/rules/engine/unknown';
import { LiveTable, type CardSpec } from './liveTable';

const rec = (name: string, typeLine: string, abilities: Ability[], pt?: [string, string]): CardBehaviour =>
  behaviourFor({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null } as CardDef, { [name]: { name, faces: [{ name, abilities }] } })!;
const settle = (g: LiveTable) => { for (let i = 0; i < 40 && g.snap.stack.items.length && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); };
const answer = (g: LiveTable, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a } as never);
const notes = (g: LiveTable) => (g.snap.recent ?? []).join('\n');
const view = (g: LiveTable) => ({ table: g.t, overlay: g.snap.overlay });

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Giant: ['Creature — Giant', '', ['4', '4'], 4, '{3}{G}'],
  Rock: ['Artifact', '', undefined, 1, '{1}'],
  Emerger: ['Creature — Eldrazi', '', ['6', '6'], 7, '{5}{G}{G}'],
  Jumper: ['Instant', '', undefined, 2, '{1}{G}'],
  Plotter: ['Creature — Beast', '', ['3', '3'], 4, '{3}{G}'],
  Twin: ['Sorcery', '', undefined, 1, '{G}'],
};
// Emerge {3}{G} (made-up).
const EMERGER = rec('Emerger', 'Creature — Eldrazi', [{ kind: 'keyword', name: 'emerge', param: '{3}{G}' }], ['6', '6']);
// Jump-start; each opponent loses 2 life (made-up).
const JUMPER = rec('Jumper', 'Instant', [{ kind: 'keyword', name: 'jump-start' }, { kind: 'spell', effects: [{ kind: 'lose_life', who: 'each_opponent', amount: 2 }] }]);
// Plot {1}{G} (made-up).
const PLOTTER = rec('Plotter', 'Creature — Beast', [{ kind: 'keyword', name: 'plot', param: '{1}{G}' }], ['3', '3']);
// Choose one — you gain 1 life; or you gain 2 life. Entwine {2} (made-up).
const TWIN = rec('Twin', 'Sorcery', [
  { kind: 'keyword', name: 'entwine', param: '{2}' },
  { kind: 'spell', effects: [{ kind: 'choose_modes', min: 1, max: 1, modes: [[{ kind: 'gain_life', who: 'you', amount: 1 }], [{ kind: 'gain_life', who: 'you', amount: 2 }]] }] },
]);
const OVERRIDES = { Emerger: EMERGER, Jumper: JUMPER, Plotter: PLOTTER, Twin: TWIN };

describe('emerge (702.119)', () => {
  const table = (field: string[]) => new LiveTable(CARDS, [['Emerger', 'Giant', 'Bear', 'Rock', 'Forest', 'Forest'], ['Bear']], OVERRIDES).put(0, ...field).act({ kind: 'start' });

  it('is offered from the hand while you control a creature, and its total is the cost minus the creature\'s mana value (generic only)', () => {
    const g = table(['Giant', 'Bear']);
    const alt = altCosts(view(g), g.behaviourOf, 0, g.hand('Emerger')).find((a) => a.alt === 'emerge')!;
    expect(alt.label).toBe('Emerge {3}{G} (sacrifice a creature: its mana value comes off)');
    const giant = g.field('Giant')[0];
    const bear = g.field('Bear')[0];
    // 702.119a: {3}{G} minus 4 is {G} (generic mana only); minus 2 is {1}{G}.
    expect(spellCost(view(g), g.behaviourOf, 0, g.hand('Emerger'), 0, alt, [{ mana: '{4}', label: 'emerge: Giant', reduce: true }])!.total).toBe(1);
    expect(spellCost(view(g), g.behaviourOf, 0, g.hand('Emerger'), 0, alt, [{ mana: '{2}', label: 'emerge: Bear', reduce: true }])!.total).toBe(2);
    void giant; void bear;
  });

  it('not offered with no creature; a cast that claims it is refused with why', () => {
    const g = table(['Rock']);
    expect(altCosts(view(g), g.behaviourOf, 0, g.hand('Emerger')).some((a) => a.alt === 'emerge')).toBe(false);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Emerger'), info: { alt: 'emerge' }, pay: { self: true } })).toMatch(/emerge needs a creature of yours to sacrifice/);
  });

  it('the creature chosen on the sheet is sacrificed as the cost is paid; two Forests pay the reduced total', () => {
    const g = table(['Giant', 'Bear', 'Forest', 'Forest']);
    const giant = g.field('Giant')[0];
    const forests = g.field('Forest');
    const iid = g.hand('Emerger');
    g.act({ kind: 'cast', seat: 0, iid, info: { alt: 'emerge', emergeWith: giant }, pay: { sources: [{ iid: forests[0], index: 0 }] } });
    expect(g.snap.pending).toBeFalsy();
    expect(g.t.players[0].zones.graveyard).toContain(giant);
    expect(g.field('Bear')).toHaveLength(1);
    expect(g.t.cards[forests[0]].tapped).toBe(true);
    expect(g.t.cards[forests[1]].tapped).toBeFalsy();
    expect(notes(g)).not.toMatch(/doesn't cover|by hand/);
    settle(g);
    expect(g.field('Emerger')).toHaveLength(1);
  });

  it('with nothing chosen on the sheet, the engine asks which creature (the computer and a by-hand cast)', () => {
    const g = table(['Giant', 'Bear']);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Emerger'), info: { alt: 'emerge' }, pay: { self: true } });
    const q = g.question as { kind: string; among: string[]; text: string };
    expect(q.kind).toBe('choose_objects');
    expect(q.text).toMatch(/emerge Emerger — sacrifice which creature\? Its mana value comes off the cost/);
    expect(q.among).toEqual(expect.arrayContaining([g.field('Giant')[0], g.field('Bear')[0]]));
    const bear = g.field('Bear')[0];
    answer(g, [bear]);
    expect(g.t.players[0].zones.graveyard).toContain(bear);
    expect(g.snap.stack.items.find((i) => i.kind === 'spell')?.cast).toMatchObject({ alt: 'emerge', emergeWith: bear });
  });

  it('no longer said to be left by hand', () => {
    expect(idleKeywords(EMERGER)).toEqual([]);
    expect(idleKeywords(JUMPER)).toEqual([]);
    expect(idleKeywords(TWIN)).toEqual([]);
  });
});

describe('jump-start (702.133)', () => {
  const table = () => {
    const g = new LiveTable(CARDS, [['Jumper', 'Bear', 'Rock'], ['Bear']], OVERRIDES);
    const { apply } = require('@/game') as typeof import('@/game');
    g.t = apply(g.t, { type: 'move', seat: 0, iids: [g.hand('Jumper')], to: 'graveyard' });
    g.start = g.t;
    return g.act({ kind: 'start' });
  };

  it('cast from the graveyard for its mana cost and a discard; exiled as it resolves', () => {
    const g = table();
    const iid = g.t.players[0].zones.graveyard[0];
    const alt = altCosts(view(g), g.behaviourOf, 0, iid).find((a) => a.alt === 'jump-start')!;
    expect(alt).toMatchObject({ label: 'Jump-start (discard a card)', mana: '{1}{G}' });
    g.act({ kind: 'cast', seat: 0, iid, info: { alt: 'jump-start' }, pay: { self: true } });
    const q = g.question as { kind: string; among: string[] };
    expect(q.kind).toBe('choose_objects');
    const rock = g.hand('Rock');
    answer(g, [rock]);
    expect(g.t.players[0].zones.graveyard).toContain(rock);
    settle(g);
    expect(g.t.players[1].life).toBe(38);
    expect(g.t.players[0].zones.exile).toContain(iid);
    expect(g.t.players[0].zones.graveyard).not.toContain(iid);
  });

  it('only from the graveyard', () => {
    const g = new LiveTable(CARDS, [['Jumper', 'Bear'], ['Bear']], OVERRIDES).act({ kind: 'start' });
    expect(altCosts(view(g), g.behaviourOf, 0, g.hand('Jumper')).some((a) => a.alt === 'jump-start')).toBe(false);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Jumper'), info: { alt: 'jump-start' }, pay: { self: true } })).toMatch(/jump-start works only from your graveyard/);
  });
});

describe('plot (702.170)', () => {
  const plotIndex = (g: LiveTable) => g.behaviourOf('Plotter')!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && (a as { keyword?: string }).keyword === 'plot');
  const toMyNextMain = (g: LiveTable) => {
    const t = g.t.turn;
    for (let i = 0; i < 40 && !(g.t.turn >= t + 2 && g.t.activeSeat === 0 && g.t.step === 'main1' && !g.snap.pending && !g.snap.stack.items.length); i++) {
      if (g.snap.pending) answer(g, []);
      else if (g.snap.stack.items.length) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
      else g.act({ kind: 'advance', seat: g.t.activeSeat } as never);
    }
  };

  it('a special action at sorcery speed: pay {1}{G}, exiled face up, plotted; cast free only on a later turn, in your main phase', () => {
    const g = new LiveTable(CARDS, [['Plotter', 'Forest', 'Forest'], ['Bear']], OVERRIDES).put(0, 'Forest', 'Forest').act({ kind: 'start' });
    const iid = g.hand('Plotter');
    const forests = g.field('Forest');
    const index = plotIndex(g);
    expect(index).toBeGreaterThanOrEqual(0);
    g.act({ kind: 'activate', seat: 0, iid, index, pay: { sources: forests.map((x) => ({ iid: x, index: 0 })) } });
    expect(g.snap.stack.items).toHaveLength(0);
    expect(g.t.players[0].zones.exile).toContain(iid);
    expect(g.t.cards[iid].faceDown).toBeFalsy();
    expect(forests.every((x) => g.t.cards[x].tapped)).toBe(true);
    expect(g.snap.overlay.mayPlay).toEqual([expect.objectContaining({ iids: [iid], seat: 0, plotted: true, free: true, turn: g.t.turn, zone: 'exile' })]);
    expect(notes(g)).toMatch(/plotted Plotter/);
    // 702.170d: not this turn.
    expect(g.refusal({ kind: 'cast', seat: 0, iid })).toMatch(/plotted card is cast in your own main phase with an empty stack, on a later turn/);
    toMyNextMain(g);
    const before = g.t.players[0].zones.battlefield.filter((x) => !g.t.cards[x].tapped).length;
    g.act({ kind: 'cast', seat: 0, iid });
    settle(g);
    expect(g.field('Plotter')).toHaveLength(1);
    // Free: nothing tapped for it.
    expect(g.t.players[0].zones.battlefield.filter((x) => !g.t.cards[x].tapped).length).toBe(before + 1);
    expect(g.snap.overlay.mayPlay ?? []).toEqual([]);
  });

  it('not outside your main phase, nor with something on the stack', () => {
    const g = new LiveTable(CARDS, [['Plotter', 'Bear'], ['Bear']], OVERRIDES).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bear'), pay: { self: true } });
    expect(g.refusal({ kind: 'activate', seat: 0, iid: g.hand('Plotter'), index: plotIndex(g), pay: { self: true } })).toBeTruthy();
  });
});

describe('entwine (702.42)', () => {
  const table = () => new LiveTable(CARDS, [['Twin', 'Forest', 'Forest', 'Forest'], ['Bear']], OVERRIDES).put(0, 'Forest', 'Forest', 'Forest').act({ kind: 'start' });

  it('the mode question allows all of them, with entwine', () => {
    const g = table();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Twin'), pay: { self: true } });
    const q = g.question as { kind: string; max: number; text: string };
    expect(q).toMatchObject({ kind: 'choose_modes', max: 2 });
    expect(q.text).toMatch(/or all 2 with entwine/);
    answer(g, ['0', '1']);
    settle(g);
    expect(g.t.players[0].life).toBe(43);
  });

  it('all modes sent with the cast add the entwine cost to the total: three Forests pay {2}{G}', () => {
    const g = table();
    const forests = g.field('Forest');
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Twin'), modes: [0, 1], pay: { sources: forests.map((x) => ({ iid: x, index: 0 })) } });
    expect(g.snap.stack.items.find((i) => i.kind === 'spell')?.cast?.manaSpent).toBe(3);
    expect(notes(g)).not.toMatch(/doesn't cover/);
    settle(g);
    expect(g.t.players[0].life).toBe(43);
  });

  it('one mode costs only {G}', () => {
    const g = table();
    const forests = g.field('Forest');
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Twin'), modes: [1], pay: { sources: [{ iid: forests[0], index: 0 }] } });
    expect(g.snap.stack.items.find((i) => i.kind === 'spell')?.cast?.manaSpent).toBe(1);
    settle(g);
    expect(g.t.players[0].life).toBe(42);
  });
});
