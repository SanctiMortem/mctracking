/**
 * Commanders changing zones at a table of four (903.9): the owner — and only the owner — is asked,
 * once per event, whether it goes to the command zone: after it reaches a graveyard or exile
 * (903.9a, a state-based action) or instead of going to a hand or library (903.9b, a replacement).
 * Commander tax counts every cast from the command zone, a countered one included (903.8), and
 * no cast from anywhere else.
 *
 * Made-up cards; records given directly.
 */
import { commanderTax } from '@/game/core';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { board, cast, commander, deploy, type CardSpec, expectReplays, life, rec, settle, spell, table, toTurn, where, type Q } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Captain: ['Legendary Creature — Human', '', ['3', '3'], 3, '{2}{W}'],
  Pit: ['Instant', ''],
  Unsummon: ['Instant', ''],
  Tuck: ['Instant', ''],
  Warp: ['Instant', ''],
  Cancel: ['Instant', ''],
  Steal: ['Sorcery', ''],
  Artist: ['Creature — Vampire', '', ['0', '1'], 2],
};
const records: Record<string, CardBehaviour> = {
  Pit: spell('Pit', [{ kind: 'exile', what: { quantifier: 'target', types: ['creature'] } }]),
  Unsummon: spell('Unsummon', [{ kind: 'bounce', what: { quantifier: 'target', types: ['creature'] }, to: 'hand' }]),
  Tuck: spell('Tuck', [{ kind: 'bounce', what: { quantifier: 'target', types: ['creature'] }, to: 'library_bottom' }]),
  Warp: spell('Warp', [{ kind: 'shuffle', who: 'owner_of_target', what: { quantifier: 'target', noun: 'permanent' } }]),
  Cancel: spell('Cancel', [{ kind: 'counter_spell', what: { quantifier: 'target', noun: 'spell' } }]),
  Steal: spell('Steal', [{ kind: 'gain_control', what: { quantifier: 'target', types: ['creature'] }, duration: 'permanent' }]),
  Artist: rec('Artist', [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'this_or_another', types: ['creature'] } }, effects: [{ kind: 'lose_life', who: 'each_opponent', amount: 1 }] }]),
};

/** A four-seat table: seat 2 owns the commander (on the battlefield); seat 0 holds the spells. */
function four(hand: string[]) {
  const g = table(CARDS, [hand, [], ['Captain'], []], records);
  const cap = commander(g, 'Captain', 2);
  deploy(g, cap).act({ kind: 'start' });
  return { g, cap };
}
/** Settle, recording who was asked what; answers `yes` to the command-zone question. */
function asking(g: ReturnType<typeof table>, yes: boolean) {
  const asked: string[] = [];
  settle(g, (q: Q) => { if (q.kind === 'may') { asked.push(`${q.seat}:${q.text}`); return yes; } return q.kind === 'choose_objects' ? q.among.slice(0, q.min) : true; });
  return asked;
}

describe('the commander\'s zone choice is asked of its owner, once (903.9)', () => {
  for (const [how, zone, rule] of [['Murder', 'graveyard', '903.9a'], ['Pit', 'exile', '903.9a'], ['Unsummon', 'hand', '903.9b'], ['Tuck', 'library', '903.9b'], ['Warp', 'library', '903.9b']] as const) {
    it(`${how}: sent to the ${zone}, its owner (seat 2) is asked once (${rule}); yes → command zone, no → it stays`, () => {
      for (const yes of [true, false]) {
        const { g, cap } = four([how]);
        cast(g, how, 0, [cap]);
        const asked = asking(g, yes);
        expect(asked.length).toBe(1);
        expect(asked[0]).toMatch(/^2:.*command zone/);
        expect(asked[0]).toContain(rule);
        expect(where(g, 'Captain')).toMatchObject({ seat: 2, zone: yes ? 'command' : zone });
        // Nobody is asked again as the game goes on.
        const later: string[] = [];
        toTurn(g, 1, (q) => { if (q.kind === 'may') later.push(q.text); return q.kind === 'choose_objects' ? [] : false; });
        expect(later).toEqual([]);
        expectReplays(g);
      }
    });
  }

  it('a stolen commander that dies: still its OWNER who is asked, and it goes to the owner\'s command zone', () => {
    const { g, cap } = four(['Steal', 'Murder', 'Artist']);
    g.put(0, 'Artist');
    cast(g, 'Steal', 0, [cap]); settle(g);
    expect(board(g)[0].battlefield).toEqual(['Artist 0/1', 'Captain 3/3 owner:2']);
    cast(g, 'Murder', 0, [cap]);
    const asked = asking(g, true);
    expect(asked.length).toBe(1);
    expect(asked[0]).toMatch(/^2:/);
    expect(where(g, 'Captain')).toMatchObject({ seat: 2, zone: 'command' });
    // It did die (it reached the graveyard first): the Artist triggered.
    expect(life(g)).toEqual([40, 39, 39, 39]);
    expectReplays(g);
  });
});

describe('commander tax (903.8)', () => {
  it('each cast from the command zone costs {2} more than the last, a countered cast included; a cast from the hand adds nothing', () => {
    const g = table(CARDS, [['Captain', 'Unsummon'], ['Cancel']], records);
    const cap = commander(g, 'Captain');
    g.act({ kind: 'start' });
    const tax = () => commanderTax(g.t, 0, g.t.cards[where(g, 'Captain')!.iid].defId);
    expect(tax()).toBe(0);
    // First cast from the command zone: countered. It still counts.
    g.act({ kind: 'cast', seat: 0, iid: cap, pay: { self: true } });
    expect(g.snap.stack.items[0].cast?.commanderTax ?? 0).toBe(0);
    g.act({ kind: 'pass', seat: 0 });
    cast(g, 'Cancel', 1, [g.snap.stack.items[0].id]);
    settle(g, (q) => (q.kind === 'may' ? true : true));
    expect(where(g, 'Captain')).toMatchObject({ zone: 'command' });
    expect(tax()).toBe(2);
    // Second cast: {2} more; it resolves.
    g.act({ kind: 'cast', seat: 0, iid: where(g, 'Captain')!.iid, pay: { self: true } });
    expect(g.snap.stack.items[0].cast?.commanderTax).toBe(2);
    settle(g);
    expect(board(g)[0].battlefield).toEqual(['Captain 3/3']);
    expect(tax()).toBe(4);
    // Returned to hand (the owner keeps it there) and cast from the hand: no tax, and the count doesn't move.
    cast(g, 'Unsummon', 0, [where(g, 'Captain')!.iid]); settle(g, (q) => (q.kind === 'may' ? false : true));
    expect(where(g, 'Captain')).toMatchObject({ zone: 'hand' });
    g.act({ kind: 'cast', seat: 0, iid: where(g, 'Captain')!.iid, pay: { self: true } });
    expect(g.snap.stack.items[0].cast?.commanderTax ?? 0).toBe(0);
    settle(g);
    expect(tax()).toBe(4);
    expectReplays(g);
  });
});
