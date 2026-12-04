/**
 * Commander damage on the table (903.10a, 704.6c): one counter per player per enemy commander,
 * entered by hand or dealt by the rules engine; 21 from one commander and that player loses; the
 * seat swap a phone does keeps the counters on the right commanders.
 */
import { apply, createTable, type CardDef, type TableState } from '@/game';
import { swapEventSeats, swapSeats } from '@/game/view';
import { describe as describeEvent } from '@/game/describe';

const def = (name: string, typeLine = 'Legendary Creature — Human'): CardDef => ({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [] });
function table(): TableState {
  const t = createTable([
    { name: 'Gabo', deck: { deckId: 'a', name: 'a', commanders: [def('Kaalia of the Vast')], library: [{ def: def('Forest', 'Basic Land — Forest'), quantity: 10 }] } },
    { name: 'Ana', deck: { deckId: 'b', name: 'b', commanders: [def('Ghalta')], library: [{ def: def('Forest', 'Basic Land — Forest'), quantity: 10 }] } },
  ]);
  return { ...t, phase: 'playing', turn: 1 };
}

describe('commander damage on the table', () => {
  it('adds up per commander; 21 makes the player lose; undoing (replaying without it) brings them back', () => {
    const t0 = table();
    const kaalia = '0:Kaalia of the Vast';
    let t = apply(t0, { type: 'commander_damage', seat: 0, to: 1, commander: kaalia, delta: 12 });
    expect(t.players[1].commanderDamage).toEqual({ [kaalia]: 12 });
    expect(t.players[1].lost).toBeUndefined();
    const before = t;
    t = apply(t, { type: 'commander_damage', seat: 0, to: 1, commander: kaalia, delta: 9 });
    expect(t.players[1].lost).toBe('commander_damage');
    expect(before.players[1].lost).toBeUndefined();
    t = apply(t0, { type: 'commander_damage', seat: 1, to: 1, commander: kaalia, delta: -3 });
    expect(t.players[1].commanderDamage ?? {}).toEqual({});
    expect(describeEvent(before, { type: 'commander_damage', seat: 0, to: 1, commander: kaalia, delta: 2 })).toMatch(/Ana: commander damage from Kaalia of the Vast \+2/);
  });

  it("a phone's seat swap renumbers the commanders' owners too", () => {
    let t = apply(table(), { type: 'commander_damage', seat: 0, to: 1, commander: '0:Kaalia of the Vast', delta: 5 });
    const ana = swapSeats(t, 1, 0); // Ana's phone shows her as seat 0
    expect(ana.players[0].name).toBe('Ana');
    expect(ana.players[0].commanderDamage).toEqual({ '1:Kaalia of the Vast': 5 });
    expect(swapEventSeats({ type: 'commander_damage', seat: 0, to: 1, commander: '0:Kaalia of the Vast', delta: 1 }, 1, 0))
      .toEqual({ type: 'commander_damage', seat: 1, to: 0, commander: '1:Kaalia of the Vast', delta: 1 });
    void t;
  });
});
