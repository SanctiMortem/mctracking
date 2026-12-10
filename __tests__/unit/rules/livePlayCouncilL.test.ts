/**
 * Play council (docs/PLAY_COUNCIL.md), game 1017: a spell has the keyword abilities printed on the card being
 * cast, so "creature spells with flying you cast cost {1} less" and "you may cast spells with flash or flying
 * from the top of your library" see them.
 * Made-up cards; records are given directly.
 */
import { apply } from '@/game';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { spellCost } from '@/rules/engine/costs';
import { playFrom } from '@/rules/engine/restrictions';
import { kw, notes, rec, table, type CardSpec, type LiveTable } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Island: ['Basic Land — Island', '({T}: Add {U}.)', undefined, 0],
  Warden: ['Creature — Bird Wizard', '', ['2', '2'], 3, '{2}{U}'],
  Gull: ['Creature — Bird', '', ['2', '1'], 3, '{2}{U}'],
  Crab: ['Creature — Crab', '', ['1', '3'], 3, '{2}{U}'],
  Kite: ['Artifact', '', undefined, 3, '{3}'],
  Pilot: ['Creature — Human Pilot', '', ['2', '2'], 2, '{1}{U}'],
  Sprite: ['Creature — Faerie', '', ['1', '1'], 2, '{1}{U}'],
};
const RECORDS: Record<string, CardBehaviour> = {
  // "Flying. Creature spells with flying you cast cost {1} less to cast."
  Warden: rec('Warden', [kw('flying'), { kind: 'static', effect: { kind: 'cost_change', what: { quantifier: 'each', noun: 'spell', types: ['creature'], hasKeyword: 'flying' }, delta: '-{1}', who: 'you' } } as never]),
  Gull: rec('Gull', [kw('flying')]),
  Crab: rec('Crab', []),
  // An artifact with flying: not a creature spell.
  Kite: rec('Kite', [kw('flying')]),
  // "You may cast spells with flash or flying from the top of your library."
  Pilot: rec('Pilot', [{ kind: 'static', effect: { kind: 'play_from', who: 'you', what: { quantifier: 'a', noun: 'spell', hasKeywordAny: ['flash', 'flying'] }, zone: 'library_top', mode: 'cast' } } as never]),
  Sprite: rec('Sprite', [kw('flash')]),
};
const view = (g: LiveTable) => ({ table: g.t, overlay: g.snap.overlay });
const islands = (g: LiveTable, n: number) => g.field('Island').slice(0, n).map((iid) => ({ iid, index: 0 }));

describe('PC-82: "creature spells with flying you cast cost {1} less": a spell has the keywords printed on the card being cast (601.2f, 113.6)', () => {
  const start = () => {
    const g = table(CARDS, [['Warden', 'Island', 'Island', 'Island', 'Gull', 'Crab', 'Kite'], ['Gull']], RECORDS);
    g.put(0, 'Warden'); g.put(0, 'Island', 'Island', 'Island');
    g.act({ kind: 'start' });
    return g;
  };

  it('a creature spell with flying is charged {1}{U} for its {2}{U}: two lands pay it, and the price says why', () => {
    const g = start();
    const cost = spellCost(view(g), g.behaviourOf, 0, g.hand('Gull'))!;
    expect(cost.total).toBe(2);
    expect(cost.lines).toEqual(['{2}{U}', '− 1 (Warden)', '= 2']);
    expect(cost.unsure).toBeUndefined();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Gull'), pay: { sources: islands(g, 2) } });
    expect(g.stackNames()).toEqual(['Gull']);
    expect(g.snap.pool?.['0'] ?? {}).toEqual({});
    expect(notes(g)).not.toMatch(/by hand/);
    expect(g.field('Island').map((i) => !!g.t.cards[i].tapped)).toEqual([true, true, false]);
  });

  it('a creature spell without flying costs its full {2}{U}: two lands do not cover it', () => {
    const g = start();
    expect(spellCost(view(g), g.behaviourOf, 0, g.hand('Crab'))).toMatchObject({ total: 3, lines: ['{2}{U}'] });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Crab'), pay: { sources: islands(g, 2) } });
    expect(notes(g)).toMatch(/Crab: the floating mana .* doesn't cover/);
  });

  it('a noncreature spell with flying costs full', () => {
    const g = start();
    expect(spellCost(view(g), g.behaviourOf, 0, g.hand('Kite'))).toMatchObject({ total: 3, lines: ['{3}'] });
  });

  it("an opponent's creature spell with flying costs full", () => {
    const g = start();
    expect(spellCost(view(g), g.behaviourOf, 1, g.hand('Gull', 1))).toMatchObject({ total: 3, lines: ['{2}{U}'] });
  });

  it('a card the engine has no record of: the change is not dropped silently, a by-hand note says it may apply', () => {
    const g = start();
    g.behaviours.Gull = null;
    const cost = spellCost(view(g), g.behaviourOf, 0, g.hand('Gull'))!;
    expect(cost.total).toBe(3);
    expect(cost.unsure?.join('\n')).toMatch(/Warden: the engine can't tell whether Gull is a spell it makes cost \{1\} less — if it is, pay \{1\} less by hand/);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Gull'), pay: { sources: islands(g, 3) } });
    expect(notes(g)).toMatch(/pay \{1\} less by hand/);
  });
});

describe('PC-82: "you may cast spells with flash or flying from the top of your library" reads the top card\'s printed keywords (601.3, 113.6)', () => {
  const withTop = (name: string) => {
    const g = table(CARDS, [['Pilot', 'Island', 'Island', 'Island', name]], RECORDS);
    g.put(0, 'Pilot'); g.put(0, 'Island', 'Island', 'Island');
    g.t = apply(g.t, { type: 'move', seat: 0, iids: [g.hand(name)], to: 'library', where: 'top' });
    g.start = g.t;
    g.act({ kind: 'start' });
    return { g, top: g.t.players[0].zones.library[0] };
  };

  it.each(['Gull', 'Sprite'])('%s on top: the cast is offered, and it is cast from there', (name) => {
    const { g, top } = withTop(name);
    expect(playFrom(view(g), g.behaviourOf, 0, top, 'cast')).toMatchObject({ source: 'Pilot', zone: 'library' });
    g.act({ kind: 'cast', seat: 0, iid: top, pay: { self: true } });
    expect(g.stackNames()).toEqual([name]);
  });

  it('a card with neither on top: not offered', () => {
    const { g, top } = withTop('Crab');
    expect(playFrom(view(g), g.behaviourOf, 0, top, 'cast')).toBeNull();
  });

  it('a card with neither on top, cast anyway: the table is told the engine sees nothing that allows it', () => {
    const { g, top } = withTop('Crab');
    g.act({ kind: 'cast', seat: 0, iid: top, pay: { self: true } });
    expect(g.snap.notes.join('\n')).toMatch(/the engine doesn't see what allows it/);
  });

  it('a card with flying on top, cast: no such note', () => {
    const { g, top } = withTop('Gull');
    g.act({ kind: 'cast', seat: 0, iid: top, pay: { self: true } });
    expect(g.snap.notes.join('\n')).not.toMatch(/the engine doesn't see what allows it/);
  });
});
