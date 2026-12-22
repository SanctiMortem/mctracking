/**
 * Findings from the Henzie and Atla Palani playtests (2026-12-22), at the live table with made-up cards:
 *
 *  - PH-01 one "target opponent" referred to by several parts is one target (115.1, 601.2c).
 */
import type { CardDef } from '@/game';
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { behaviourFor } from '@/rules/engine/catalog';
import { targetSlots } from '@/rules/stack/resolve';
import { LiveTable, type CardSpec } from './liveTable';

const rec = (name: string, typeLine: string, abilities: Ability[], pt?: [string, string]): CardBehaviour =>
  behaviourFor({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null } as CardDef, { [name]: { name, faces: [{ name, abilities }] } })!;
const spell = (name: string, typeLine: string, effects: Effect[]) => rec(name, typeLine, [{ kind: 'spell', effects }]);
const settle = (g: LiveTable) => { for (let i = 0; i < 40 && g.snap.stack.items.length && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); };
const answer = (g: LiveTable, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a } as never);
const name = (g: LiveTable, iid: string) => g.t.defs[g.t.cards[iid].defId].name;
const names = (g: LiveTable, seat: number, zone: 'hand' | 'battlefield' | 'graveyard' | 'library' | 'exile') => g.t.players[seat].zones[zone].map((x) => name(g, x));
const notes = (g: LiveTable) => (g.snap.recent ?? []).join('\n');

const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Cub: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Elf: ['Creature — Elf', '', ['1', '1'], 1, '{G}'],
  Giant: ['Creature — Giant', '', ['4', '4'], 4, '{3}{G}'],
};

describe('PH-01: one target opponent for every part that names it', () => {
  // "Target opponent sacrifices a creature, discards a card, and loses 3 life."
  const WOE = spell('Woe', 'Sorcery', [
    { kind: 'sacrifice', who: 'target_opponent', what: { quantifier: 'a', types: ['creature'] } },
    { kind: 'discard', who: 'target_opponent', amount: 1 },
    { kind: 'lose_life', who: 'target_opponent', amount: 3 },
  ]);
  const CARDS: Record<string, CardSpec> = { ...BASE, Woe: ['Sorcery', '', undefined, 3, '{2}{B}'] };

  it('has one player slot, and the three parts all reach the player chosen', () => {
    expect(targetSlots(WOE.faces[0].abilities[0].kind === 'spell' ? WOE.faces[0].abilities[0].effects : []).map((s) => s.slot)).toEqual(['p0']);
    const g = new LiveTable(CARDS, [['Woe'], ['Bear', 'Elf'], ['Cub', 'Giant'], ['Elf']], { Woe: WOE }).put(1, 'Bear').put(2, 'Cub').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Woe'), targets: { p0: [{ seat: 2 }] }, pay: { self: true } });
    settle(g);
    for (let i = 0; i < 5 && g.snap.pending; i++) { const q = g.question as { among: string[] }; answer(g, q.among.slice(0, 1)); settle(g); }
    expect(names(g, 2, 'battlefield')).not.toContain('Cub');
    expect(names(g, 2, 'graveyard')).toEqual(expect.arrayContaining(['Cub', 'Giant']));
    expect(g.t.players[2].life).toBe(37);
    // Nobody else was touched.
    expect(names(g, 1, 'battlefield')).toContain('Bear');
    expect(names(g, 1, 'hand')).toHaveLength(1);
    expect(g.t.players[1].life).toBe(40);
    expect(g.t.players[3].life).toBe(40);
  });

  it('a trigger asks "which opponent?" once', () => {
    const ARCH = rec('Warden', 'Creature — Archon', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: WOE.faces[0].abilities[0].kind === 'spell' ? WOE.faces[0].abilities[0].effects : [] }], ['6', '6']);
    const g = new LiveTable({ ...CARDS, Warden: ['Creature — Archon', '', ['6', '6'], 8, '{6}{B}{B}'] }, [['Warden'], ['Bear', 'Elf'], ['Cub', 'Giant'], ['Elf']], { Warden: ARCH }).put(1, 'Bear').put(2, 'Cub').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Warden'), pay: { self: true } });
    settle(g);
    const asked: string[] = [];
    for (let i = 0; i < 8 && g.snap.pending; i++) {
      const q = g.question as { text: string; among: string[] };
      asked.push(q.text);
      answer(g, /which opponent/.test(q.text) ? ['p1'] : q.among.slice(0, 1));
      settle(g);
    }
    expect(asked.filter((x) => /which opponent/.test(x))).toHaveLength(1);
    expect(g.t.players[1].life).toBe(37);
    expect(names(g, 1, 'battlefield')).not.toContain('Bear');
    expect(names(g, 1, 'graveyard')).toContain('Elf');
    expect(g.t.players[2].life).toBe(40);
  });
});
