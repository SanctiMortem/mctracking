/**
 * Power/toughness as one total with a breakdown (layers 7a-7c), and Skullbriar: its combat damage
 * trigger adds +1/+1 counters, which stay when it moves to any zone but a hand or library.
 */
import { ptOf } from '@/components/table/pt';
import { LiveTable, type CardSpec } from './liveTable';

const SKULL = 'Skullbriar, the Walking Grave';
const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  [SKULL]: ['Legendary Creature — Zombie Elemental', "Haste\nWhenever Skullbriar deals combat damage to a player, put a +1/+1 counter on it.\nCounters remain on Skullbriar as it moves to any zone other than a player's hand or library.", ['1', '1']],
  'Glorious Anthem': ['Enchantment', 'Creatures you control get +1/+1.'],
  'Murder Lite': ['Instant', 'Destroy target creature.'],
};
const pt = (g: LiveTable, iid: string) => ptOf(g.t, iid, { overlay: g.snap.overlay, behaviourOf: g.behaviourOf });

describe('power / toughness and Skullbriar', () => {
  it('Skullbriar hits the goldfish twice: two +1/+1 counters, shown as 3/3 with its breakdown', () => {
    const g = new LiveTable(CARDS, [[SKULL]]).put(0, SKULL).act({ kind: 'start' });
    const sk = g.field(SKULL)[0];
    for (let turn = 0; turn < 2; turn++) {
      g.act({ kind: 'pass', seat: 0 }); // → who attacks?
      g.act({ kind: 'answer', seat: 0, answer: [sk] });
      expect(g.stackNames()).toEqual([SKULL]); // its combat damage trigger
      g.act({ kind: 'pass', seat: 0 });
      if (turn === 0) g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    }
    expect(g.t.cards[sk].counters['+1/+1']).toBe(2);
    const v = pt(g, sk)!;
    expect([v.power, v.toughness, v.tone]).toEqual([3, 3, 'up']);
    expect(v.lines).toEqual(['printed 1/1', '+2/+2 from 2 +1/+1 counters', '= 3/3']);
    expect(g.snap.overlay.goldfish?.life).toBe(40 - 1 - 2);
  });

  it('an anthem shows as its own line, named', () => {
    const g = new LiveTable(CARDS, [[SKULL, 'Glorious Anthem']]).put(0, SKULL, 'Glorious Anthem').act({ kind: 'start' });
    const sk = g.field(SKULL)[0];
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid: sk, kind: '+1/+1', delta: 2 }] });
    expect(pt(g, sk)!.lines).toEqual(['printed 1/1', '+1/+1 from Glorious Anthem', '+2/+2 from 2 +1/+1 counters', '= 4/4']);
  });

  it("its counters stay when it dies (its own static), but not when it goes to a hand", () => {
    const g = new LiveTable(CARDS, [[SKULL, 'Murder Lite']]).put(0, SKULL).act({ kind: 'start' });
    const sk = g.field(SKULL)[0];
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid: sk, kind: '+1/+1', delta: 3 }] });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Murder Lite'), targets: { t0: [{ iid: sk }] } }).act({ kind: 'pass', seat: 0 });
    expect(g.find(0, SKULL, 'graveyard')).toBe(sk);
    expect(g.t.cards[sk].counters['+1/+1']).toBe(3);
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [sk], to: 'battlefield' }] });
    expect(g.t.cards[sk].counters['+1/+1']).toBe(3);
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [sk], to: 'hand' }] });
    expect(g.t.cards[sk].counters['+1/+1'] ?? 0).toBe(0);
  });

  it('engine off: printed plus counters', () => {
    const g = new LiveTable(CARDS, [[SKULL]]).put(0, SKULL);
    const sk = g.field(SKULL)[0];
    g.t = { ...g.t, cards: { ...g.t.cards, [sk]: { ...g.t.cards[sk], counters: { '+1/+1': 2, charge: 1 } } } };
    const v = ptOf(g.t, sk)!;
    expect([v.power, v.toughness]).toEqual([3, 3]);
  });
});
