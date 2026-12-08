/**
 * Cascade (702.85), the phone's path (records by name, useGoldfish + useRulesEngine):
 *  - casting a spell with cascade puts one cascade trigger per instance on the stack above it (702.85c);
 *  - resolving: cards are exiled from the top until a nonland card with lower mana value; the player
 *    sees the list and may cast that card without paying its mana cost (it's cast: on the stack, its
 *    own cast triggers and ETBs happen normally);
 *  - every other exiled card (and the hit, when not cast) goes to the BOTTOM of the library in a random
 *    order, never the graveyard;
 *  - a cascaded spell with cascade cascades again.
 */
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

import { act } from '@testing-library/react-native';

import { def, game } from './countedManaTable';

const BLOODBRAID = def('Bloodbraid Elf', 'Creature — Elf Berserker', 'Cascade (When you cast this spell, exile cards from the top of your library until you exile a nonland card that costs less. You may cast it without paying its mana cost. Put the exiled cards on the bottom of your library in a random order.)\nHaste', ['3', '2'], '{2}{R}{G}');
const SHARDLESS = def('Shardless Agent', 'Artifact Creature — Human Rogue', 'Cascade (When you cast this spell, exile cards from the top of your library until you exile a nonland card that costs less. You may cast it without paying its mana cost. Put the exiled cards on the bottom of your library in a random order.)', ['2', '2'], '{1}{G}{U}');
const TEMPEST = def('Call Forth the Tempest', 'Sorcery', "Cascade, cascade (When you cast this spell, exile cards from the top of your library until you exile a nonland card that costs less. You may cast it without paying its mana cost. Put the exiled cards on the bottom of your library in a random order.)\nCall Forth the Tempest deals damage to each creature your opponents control equal to the total mana value of other spells you've cast this turn.", null, '{5}{R}{R}');
const DREADMAW = def('Colossal Dreadmaw', 'Creature — Dinosaur', 'Trample', ['6', '6'], '{4}{G}{G}');

type T = Awaited<ReturnType<typeof game>>;
const nameOf = (t: T, iid: string) => t.g().state.defs[t.g().state.cards[iid].defId].name;
const lib = (t: T) => t.g().state.players[0].zones.library;
/** Put these on top of the library, the first one on top. */
function stackLibrary(t: T, names: string[]) {
  const iids = names.map((n) => t.take(n));
  for (const iid of [...iids].reverse()) act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [iid], to: 'library', where: 'top' }); });
  expect(lib(t).slice(0, iids.length)).toEqual(iids);
  return iids;
}
function castFromHand(t: T, name: string) {
  const iid = t.take(name);
  act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [iid], to: 'hand' }); });
  act(() => { t.r().castOrActivate({ kind: 'cast', iid }); });
  if (t.r().payAsk) act(() => { t.r().pay(t.r().payAsk!, { self: true }); });
  return iid;
}
const question = (t: T) => t.r().snap.private['0']?.question as { kind: string; among: string[]; text: string };

describe('cascade (702.85)', () => {
  it('Bloodbraid Elf: exiles Forest, Dreadmaw, Forest, then Elvish Mystic; casts it free; the three go to the bottom, not the graveyard', async () => {
    const t = await game([BLOODBRAID, DREADMAW]);
    t.nextTurn();
    const [f1, maw, f2, mystic] = stackLibrary(t, ['Forest', 'Colossal Dreadmaw', 'Forest', 'Elvish Mystic']);
    const bbe = castFromHand(t, 'Bloodbraid Elf');
    // The trigger is above the spell.
    expect(t.r().snap.stack.items.map((i) => i.source.name)).toEqual(['Bloodbraid Elf', 'Bloodbraid Elf']);
    expect(t.r().snap.stack.items.map((i) => i.kind)).toEqual(['spell', 'triggered']);
    const grave = t.g().state.players[0].zones.graveyard.length;
    act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
    const q = question(t);
    expect(q.kind).toBe('choose_objects');
    expect(q.among).toEqual([mystic]);
    expect(q.text).toMatch(/cascade \(mana value less than 4\) exiled 4 cards \(Forest, Colossal Dreadmaw, Forest, then Elvish Mystic\)/);
    act(() => { t.r().act({ kind: 'answer', seat: 0, answer: [mystic] }); });
    // Mystic is cast (free) on top of Bloodbraid; the rest are on the bottom in some order.
    expect(t.r().snap.stack.items.map((i) => `${i.source.name}:${i.kind}`)).toEqual(['Bloodbraid Elf:spell', 'Elvish Mystic:spell']);
    expect(new Set(lib(t).slice(-3))).toEqual(new Set([f1, maw, f2]));
    expect(t.g().state.players[0].zones.graveyard.length).toBe(grave);
    // Nothing else stays in exile (the table keeps a spell cast from exile there while it's on the stack).
    expect(t.g().state.players[0].zones.exile.filter((x) => x !== mystic)).toEqual([]);
    act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
    act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
    expect(t.g().state.players[0].zones.battlefield).toEqual(expect.arrayContaining([mystic, bbe]));
  });

  it("declined: the hit goes to the bottom with the rest", async () => {
    const t = await game([BLOODBRAID, DREADMAW]);
    t.nextTurn();
    const [maw, mystic] = stackLibrary(t, ['Colossal Dreadmaw', 'Elvish Mystic']);
    castFromHand(t, 'Bloodbraid Elf');
    act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
    act(() => { t.r().act({ kind: 'answer', seat: 0, answer: [] }); });
    expect(new Set(lib(t).slice(-2))).toEqual(new Set([maw, mystic]));
    expect(t.r().snap.stack.items.map((i) => i.source.name)).toEqual(['Bloodbraid Elf']);
  });

  it('two instances (Call Forth the Tempest): two triggers, two cascades', async () => {
    const t = await game([TEMPEST]);
    t.nextTurn();
    const [mystic, bear] = stackLibrary(t, ['Elvish Mystic', 'Grizzly Bears']);
    castFromHand(t, 'Call Forth the Tempest');
    expect(t.r().snap.stack.items.map((i) => i.kind)).toEqual(['spell', 'triggered', 'triggered']);
    act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
    act(() => { t.r().act({ kind: 'answer', seat: 0, answer: [mystic] }); });
    // Mystic resolves first (it's on top), then the second cascade finds the Bears.
    act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
    act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
    expect(question(t).among).toEqual([bear]);
  });

  it('a cascaded spell with cascade cascades again (Bloodbraid → Shardless Agent → Elvish Mystic)', async () => {
    const t = await game([BLOODBRAID, SHARDLESS]);
    t.nextTurn();
    const [agent, mystic] = stackLibrary(t, ['Shardless Agent', 'Elvish Mystic']);
    castFromHand(t, 'Bloodbraid Elf');
    act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
    act(() => { t.r().act({ kind: 'answer', seat: 0, answer: [agent] }); });
    // Shardless Agent was cast: its own cascade trigger is on top.
    expect(t.r().snap.stack.items.map((i) => `${i.source.name}:${i.kind}`)).toEqual(['Bloodbraid Elf:spell', 'Shardless Agent:spell', 'Shardless Agent:triggered']);
    act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
    expect(question(t).among).toEqual([mystic]);
    expect(question(t).text).toMatch(/less than 3/);
  });
});
