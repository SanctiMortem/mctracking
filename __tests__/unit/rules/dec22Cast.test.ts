/**
 * Dec 22 decks (Henzie, Galadriel, Atla Palani): casting, costs, combat and statics the council's checkers
 * found the engine missing. Made-up cards only, given as records in the vocabulary of rules/behaviour/types.ts.
 *
 *  - 702.152a blitz: printed, and given to creature spells by a permanent ("the blitz cost is its mana cost");
 *    601.2f a cost change that applies only to blitz costs, counted per commander cast (`onlyAlt`).
 */
import { apply, type CardDef } from '@/game';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { altCosts } from '@/rules/engine/altCosts';
import { behaviourFor } from '@/rules/engine/catalog';
import { charsFor } from '@/rules/engine/characteristics';
import { spellCost } from '@/rules/engine/costs';
import { LiveTable, type CardSpec } from './liveTable';

const notes = (g: LiveTable) => [...(g.snap.notes ?? []), ...(g.snap.recent ?? [])].join('\n');
const rec = (name: string, typeLine: string, abilities: Ability[], pt?: [string, string]): CardBehaviour =>
  behaviourFor({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null } as CardDef, { [name]: { name, faces: [{ name, abilities }] } })!;
const answer = (g: LiveTable, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a } as never);
/** Pass, answering every question the plain way (nothing chosen, "no"), until `done`. */
const run = (g: LiveTable, done: () => boolean) => {
  for (let i = 0; i < 300 && !done(); i++) {
    const q = g.question;
    if (q) answer(g, q.kind === 'choose_objects' ? [] : q.kind === 'divide' ? q.preset : q.kind === 'may' ? false : 0);
    else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  }
};
const settle = (g: LiveTable) => run(g, () => !g.snap.stack.items.length && !g.snap.pending);
const zoneOf = (g: LiveTable, iid: string) => { for (const p of g.t.players) for (const [z, ids] of Object.entries(p.zones)) if ((ids as string[]).includes(iid)) return z; return null; };
const view = (g: LiveTable) => ({ table: g.t, overlay: g.snap.overlay });
const alts = (g: LiveTable, iid: string, seat = 0) => altCosts(view(g), g.behaviourOf, seat, iid);
const floating = (g: LiveTable, seat = 0) => Object.values(g.snap.pool?.[String(seat)] ?? {}).reduce((a: number, b) => a + (b as number), 0);
/** Tap `n` untapped Peaks for mana. */
const tap = (g: LiveTable, n: number, seat = 0) => { for (const iid of g.field('Peak', seat).filter((i) => !g.t.cards[i].tapped).slice(0, n)) g.act({ kind: 'activate', seat, iid, index: 0 }); };
const asCommander = (g: LiveTable, seat: number, name: string, casts: number) => {
  const iid = g.find(seat, name, 'battlefield') ?? g.hand(name, seat);
  g.t = { ...g.t, cards: { ...g.t.cards, [iid]: { ...g.t.cards[iid], commander: true } }, players: g.t.players.map((p) => (p.seat === seat ? { ...p, commanderCasts: { [g.t.cards[iid].defId]: casts } } : p)) };
  return iid;
};

describe('blitz (702.152a) and Henzie-style "blitz costs you pay cost {1} less per commander cast"', () => {
  const CARDS: Record<string, CardSpec> = {
    Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
    Peak: ['Basic Land — Mountain', '({T}: Add {R}.)'],
    Boss: ['Legendary Creature — Devil Rogue', '', ['2', '3'], 3, '{B}{R}{G}'],
    Brute: ['Creature — Ogre', '', ['5', '5'], 5, '{4}{R}'],
    Pup: ['Creature — Dog', '', ['3', '3'], 3, '{2}{R}'],
    Racer: ['Creature — Goblin', '', ['3', '1'], 3, '{2}{R}'],
  };
  const records = {
    // "Each creature spell you cast with mana value 4 or greater has blitz; its blitz cost is its mana cost."
    // "Blitz costs you pay cost {1} less for each time you've cast your commander from the command zone this game."
    Boss: rec('Boss', 'Legendary Creature — Devil Rogue', [
      { kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', noun: 'spell', types: ['creature'], controller: 'you', stat: { stat: 'mana_value', op: '>=', value: 4 } }, keywords: ['blitz'], keywordCost: 'its_mana_cost', layer: '6' } },
      { kind: 'static', effect: { kind: 'cost_change', what: { quantifier: 'each', noun: 'spell', controller: 'you' }, delta: '-{1}', per: { ref: 'commander_casts' }, who: 'you', onlyAlt: 'blitz' } },
    ], ['2', '3']),
    // Printed blitz {R}.
    Racer: rec('Racer', 'Creature — Goblin', [{ kind: 'keyword', name: 'blitz', param: '{R}' }], ['3', '1']),
  };
  const PEAKS = ['Peak', 'Peak', 'Peak', 'Peak', 'Peak', 'Peak'];
  const table = (mine: string[], casts = 0) => {
    const g = new LiveTable(CARDS, [['Boss', ...PEAKS, ...mine], ['Pup']], records);
    g.put(0, 'Boss', ...PEAKS);
    asCommander(g, 0, 'Boss', casts);
    return g.act({ kind: 'start' });
  };

  it('a creature spell of mana value 4+ has blitz for its mana cost; a smaller one does not', () => {
    const g = table(['Brute', 'Pup']);
    expect(alts(g, g.hand('Brute')).map((a) => a.label)).toEqual(['Blitz {4}{R} (Boss)']);
    expect(alts(g, g.hand('Pup'))).toEqual([]);
    // The opponent's creature spells don't.
    expect(alts(g, g.hand('Pup', 1), 1)).toEqual([]);
  });

  it('the blitz cost is {1} less per commander cast; the plain cast is not reduced', () => {
    for (const [casts, total] of [[0, 5], [1, 4], [2, 3]] as const) {
      const g = table(['Brute'], casts);
      const brute = g.hand('Brute');
      const blitz = alts(g, brute)[0];
      const c = spellCost(view(g), g.behaviourOf, 0, brute, 0, blitz)!;
      expect(c.total).toBe(total);
      if (casts) expect(c.lines).toContain(`− ${casts} (Boss)`);
      expect(spellCost(view(g), g.behaviourOf, 0, brute)!.total).toBe(5);
    }
  });

  it('cast with blitz after two commander casts: charged {2}{R}, haste, sacrificed at the end step, and its owner draws', () => {
    const g = table(['Brute'], 2);
    const brute = g.hand('Brute');
    tap(g, 3);
    g.act({ kind: 'cast', seat: 0, iid: brute, info: { alt: 'blitz' } });
    expect(floating(g)).toBe(0);
    expect(notes(g)).not.toMatch(/doesn't cover/);
    settle(g);
    expect(zoneOf(g, brute)).toBe('battlefield');
    expect(notes(g)).toMatch(/Brute was blitzed/);
    expect(charsFor(view(g), g.behaviourOf)(brute)?.keywords).toContain('haste');
    const hand = g.t.players[0].zones.hand.length;
    // It can attack the turn it came (haste): the engine asks for attackers.
    run(g, () => zoneOf(g, brute) !== 'battlefield' || g.t.turn > 1);
    expect(zoneOf(g, brute)).toBe('graveyard');
    expect(g.t.turn).toBe(1);
    settle(g);
    expect(g.t.players[0].zones.hand.length).toBe(hand + 1);
  });

  it('printed blitz is offered from the hand and works the same way', () => {
    const g = table(['Racer']);
    const racer = g.hand('Racer');
    expect(alts(g, racer).map((a) => a.label)).toEqual(['Blitz {R}']);
    tap(g, 1);
    g.act({ kind: 'cast', seat: 0, iid: racer, info: { alt: 'blitz' } });
    expect(floating(g)).toBe(0);
    settle(g);
    expect(charsFor(view(g), g.behaviourOf)(racer)?.keywords).toContain('haste');
    run(g, () => zoneOf(g, racer) !== 'battlefield' || g.t.turn > 1);
    expect(zoneOf(g, racer)).toBe('graveyard');
  });

  it('cast normally, nothing of blitz happens', () => {
    const g = table(['Racer']);
    const racer = g.hand('Racer');
    tap(g, 3);
    g.act({ kind: 'cast', seat: 0, iid: racer });
    settle(g);
    expect(charsFor(view(g), g.behaviourOf)(racer)?.keywords ?? []).not.toContain('haste');
    run(g, () => g.t.turn > 1);
    expect(zoneOf(g, racer)).toBe('battlefield');
  });
});

void apply;
