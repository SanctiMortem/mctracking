/**
 * The card menu and the pay sheet for cards with more than one way to be cast (the phone's path,
 * solo through the hooks; made-up cards):
 *  - an adventurer card offers "Cast" and "Cast <Adventure>", each with its own cost on the sheet;
 *    once exiled on an adventure it offers only "Cast";
 *  - a Room offers each door; on the battlefield "Unlock <door> · cost" pays that door's cost;
 *  - sources whose mana may only be spent on something else aren't offered for a cost (106.6);
 *  - a source of "three mana of any one color" offers its colours on the sheets.
 */
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

import { act } from '@testing-library/react-native';

import { def, FOREST, game } from './countedManaTable';

const ROGUE = def('Sly Rogue // Quick Theft', 'Creature — Faerie Rogue // Sorcery — Adventure', 'Flying\n//\nYou gain 3 life.', ['3', '1'], '{1}{G}{G} // {G}');
const ROOM = def('Quiet Study // Grand Hall', 'Enchantment — Room // Enchantment — Room', 'When you unlock this door, you gain 3 life.\n//\nCreatures you control get +1/+1.', null, '{1}{G} // {2}{G}');
const HEIRLOOM = def('Heirloom', 'Artifact', '{T}: Add {G}. Spend this mana only to cast creature spells.', null, '{1}');
const MEADOW = def('Lotus Meadow', 'Land', '{T}: Add three mana of any one color.', null, '');
const RITE = def('Green Rite', 'Sorcery', 'You gain 1 life.', null, '{G}');

type T = Awaited<ReturnType<typeof game>>;
const labels = (t: T, iid: string) => t.r().cardActions(iid).map((a) => a.label);
const toHand = (t: T, name: string) => { const iid = t.take(name); act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [iid], to: 'hand' }); }); return iid; };
const life = (t: T) => t.g().state.players[0].life;

describe('adventurer cards on the phone', () => {
  it('offers both parts with their own costs; the Adventure exiles the card, which then offers only "Cast"', async () => {
    const t = await game([ROGUE]);
    const [f1] = t.onto('Forest', 'Forest', 'Forest');
    t.nextTurn();
    const rogue = toHand(t, ROGUE.name);
    expect(labels(t, rogue)).toEqual(expect.arrayContaining(['Cast', 'Cast Quick Theft']));
    const theft = t.r().cardActions(rogue).find((a) => a.label === 'Cast Quick Theft')!;
    expect(theft.hint).toMatch(/Adventure \{G\}/);
    act(() => theft.onPress());
    // The sheet asks for the Adventure's cost, not the creature's (nor both).
    expect(t.r().payAsk).toMatchObject({ kind: 'cast', half: 1, total: 1 });
    act(() => t.r().pay(t.r().payAsk!, { sources: [f1] }));
    expect(t.r().snap.stack.items.map((i) => i.source.name)).toEqual(['Quick Theft']);
    act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
    expect(life(t)).toBe(43);
    expect(t.g().state.players[0].zones.exile).toContain(rogue);
    expect(labels(t, rogue).filter((l) => l.startsWith('Cast'))).toEqual(['Cast']);
    act(() => t.r().cardActions(rogue).find((a) => a.label === 'Cast')!.onPress());
    expect(t.r().payAsk).toMatchObject({ kind: 'cast', half: 0, total: 3 });
  });
});

describe('Rooms on the phone', () => {
  it('each door is offered; the other is unlocked from the menu for its own cost', async () => {
    const t = await game([ROOM]);
    const forests = t.onto('Forest', 'Forest', 'Forest', 'Forest', 'Forest');
    t.nextTurn();
    const room = toHand(t, ROOM.name);
    expect(labels(t, room)).toEqual(expect.arrayContaining(['Cast Quiet Study', 'Cast Grand Hall']));
    act(() => t.r().cardActions(room).find((a) => a.label === 'Cast Grand Hall')!.onPress());
    expect(t.r().payAsk).toMatchObject({ kind: 'cast', half: 1, total: 3 });
    act(() => t.r().pay(t.r().payAsk!, { sources: forests.slice(0, 3) }));
    act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
    expect(t.g().state.cards[room].chosen).toEqual({ door1: '1' });
    // On the battlefield: only the locked door is offered.
    expect(labels(t, room).filter((l) => l.startsWith('Unlock'))).toEqual(['Unlock Quiet Study · {1}{G}']);
    act(() => t.r().cardActions(room).find((a) => a.label.startsWith('Unlock'))!.onPress());
    expect(t.r().payAsk).toMatchObject({ kind: 'unlock', door: 0, total: 2 });
    act(() => t.r().pay(t.r().payAsk!, { sources: forests.slice(3, 5) }));
    expect(t.g().state.cards[room].chosen).toEqual({ door1: '1', door0: '1' });
    expect(t.pool()).toEqual({});
    act(() => { t.r().act({ kind: 'pass', seat: 0 }); });
    expect(life(t)).toBe(43);
    expect(labels(t, room).filter((l) => l.startsWith('Unlock'))).toEqual([]);
  });
});

describe('the pay sheet and mana with strings attached', () => {
  it("a source that pays only for creature spells isn't offered for a sorcery, and is for a creature", async () => {
    const t = await game([HEIRLOOM, RITE]);
    const [heirloom, forest] = t.onto('Heirloom', 'Forest');
    t.nextTurn();
    const rite = toHand(t, 'Green Rite');
    act(() => t.r().castOrActivate({ kind: 'cast', iid: rite }));
    // (The Forest is the only payment: cast with it at once, no sheet.)
    expect(t.r().payAsk).toBeNull();
    expect([t.g().state.cards[forest].tapped, t.g().state.cards[heirloom].tapped]).toEqual([true, false]);
    act(() => t.g().undo());
    const bear = toHand(t, 'Grizzly Bears');
    act(() => t.r().castOrActivate({ kind: 'cast', iid: bear }));
    expect(t.r().snap.stack.items.map((i) => i.source.name)).toEqual(['Grizzly Bears']);
    expect([t.g().state.cards[forest].tapped, t.g().state.cards[heirloom].tapped]).toEqual([true, true]);
  });

  it('floating mana tied to creature spells pays first: the sheet shows what is left, or there is no sheet', async () => {
    const t = await game([HEIRLOOM]);
    const [heirloom, forest] = t.onto('Heirloom', 'Forest');
    t.nextTurn();
    act(() => { t.r().act({ kind: 'activate', seat: 0, iid: heirloom, index: 0 }); });
    expect(t.pool()).toEqual({});
    expect(t.r().snap.tied?.['0']).toHaveLength(1);
    const bear = toHand(t, 'Grizzly Bears');
    act(() => t.r().castOrActivate({ kind: 'cast', iid: bear }));
    // {1}{G}: the tied {G} pays the green; one generic is left for the sheet.
    expect(t.r().payAsk).toMatchObject({ total: 1 });
    expect(t.r().payAsk!.lines.join(' ')).toMatch(/− 1 \(G from Heirloom\)/);
    act(() => t.r().pay(t.r().payAsk!, { sources: [forest] }));
    expect(t.r().snap.stack.items.map((i) => i.source.name)).toEqual(['Grizzly Bears']);
    expect(t.r().snap.tied?.['0'] ?? []).toHaveLength(0);
    expect(t.pool()).toEqual({});
    expect(t.r().snap.notes.join(' ')).not.toMatch(/doesn't cover/);
  });

  it('"three mana of any one color": the sheets offer the five colours, and the colour picked is all three', async () => {
    const t = await game([MEADOW]);
    const [meadow] = t.onto('Lotus Meadow');
    t.nextTurn();
    const row = t.r().floatSources().find((s) => s.name === 'Lotus Meadow')!;
    expect(row.options).toEqual(['W', 'U', 'B', 'R', 'G']);
    act(() => { t.r().floatMana(row, 'B'); });
    expect(t.pool()).toEqual({ B: 3 });
    expect(t.g().state.cards[meadow].tapped).toBe(true);
  });
});
void FOREST;
