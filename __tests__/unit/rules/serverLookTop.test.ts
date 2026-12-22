/**
 * "You may look at the top card of your library any time. You may play lands from the top of your library"
 * (Augur of Autumn class) at a table game: the server sends that player their own top card, and only them,
 * whatever the top is now (after a draw, a shuffle, a card put on top); the Play land action then works from
 * the phone's view. Gone when the permanent leaves. Also: a library played with its top card revealed shows
 * that card to every seat. A real TableEngine with the rules plug, as the Durable Object runs it. Made-up cards.
 */
import { fixedRolls } from '@/game/actions';
import type { CardDef, TableDeck } from '@/game';
import { TableEngine, type ServerMessage } from '@/game/engine';
import { isPlaceholder } from '@/game/view';
import { buildCatalog } from '@/rules/engine/catalog';
import { snapshotOf, type RulesAction } from '@/rules/engine/live';
import { rulesPlug } from '@/rules/engine/server';

function seeded(seed = 7) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    return s / 2 ** 31;
  };
}
const card = (name: string, typeLine: string, oracleText: string, manaCost = ''): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null, manaCost });
const SEER = card('Root Seer', 'Creature — Elf Druid', 'You may look at the top card of your library any time.\nYou may play lands from the top of your library.', '{1}{G}');
const GLADE = card('Mossy Glade', 'Land', '{T}: Add {G}.');
const STONE = card('Grey Stone', 'Artifact', '', '{3}');
const ZAP = card('Zap Bolt', 'Instant', 'Zap Bolt deals 2 damage to any target.', '{R}');

function table() {
  const mine: TableDeck = { deckId: 'd0', name: 'D0', commanders: [], library: [{ def: SEER, quantity: 2 }, { def: GLADE, quantity: 20 }, { def: STONE, quantity: 20 }] };
  const theirs: TableDeck = { deckId: 'd1', name: 'D1', commanders: [], library: [{ def: ZAP, quantity: 40 }] };
  const catalog = buildCatalog([{ seat: 0, defs: [SEER, GLADE, STONE] }, { seat: 1, defs: [ZAP] }], {});
  const e = TableEngine.create([{ name: 'Gabo', deck: mine }, { name: 'Ana', deck: theirs }], seeded(), rulesPlug(catalog, fixedRolls(20, 1)));
  e.start(new Date(0));
  for (const seat of [0, 1]) e.handle(seat, { kind: 'events', events: [{ type: 'keep', seat }] });
  act(e, 0, { kind: 'start', flow: 'auto' });
  return e;
}
function act(e: TableEngine, seat: number, action: RulesAction) {
  const mine = e.handle(seat, { kind: 'rules', action }).messages.get(seat) as ServerMessage;
  if (mine.t === 'reject') throw new Error(mine.reason);
  return mine;
}
const named = (e: TableEngine, name: string, zones: ('hand' | 'library' | 'battlefield')[] = ['hand', 'library']) =>
  zones.flatMap((z) => e.state.players[0].zones[z]).find((i) => e.state.defs[e.state.cards[i].defId].name === name)!;
const topName = (v: ReturnType<TableEngine['view']>, seat: number) => {
  const iid = v.players[seat].zones.library[0];
  return isPlaceholder(iid) || !v.cards[iid] ? null : v.defs[v.cards[iid].defId]?.name;
};
/** Put a card of mine on top of my library, by hand (as the phone does with the engine on). */
const onTop = (e: TableEngine, iid: string) => act(e, 0, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [iid], to: 'library', where: 'top' }] });

describe('look at the top card of your library any time (table game)', () => {
  it('only the seat with the permission gets its own top card, whatever the top is now', () => {
    const e = table();
    // Without the permanent: a placeholder for everyone.
    expect(topName(e.view(0), 0)).toBeNull();
    act(e, 0, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [named(e, 'Root Seer')], to: 'battlefield' }] });
    expect(snapshotOf(e.state)?.lookTop).toEqual([0]);
    const first = e.state.defs[e.state.cards[e.state.players[0].zones.library[0]].defId].name;
    expect(topName(e.view(0), 0)).toBe(first);
    // Never the other seat, nor a spectator, nor Ana's own top card for Gabo.
    expect(topName(e.view(1), 0)).toBeNull();
    expect(topName(e.view(null), 0)).toBeNull();
    expect(topName(e.view(0), 1)).toBeNull();
    // A draw: the new top is sent.
    act(e, 0, { kind: 'manual', seat: 0, events: [{ type: 'draw', seat: 0, count: 1 }] });
    const second = e.state.defs[e.state.cards[e.state.players[0].zones.library[0]].defId].name;
    expect(topName(e.view(0), 0)).toBe(second);
    expect(e.view(0).cards[e.state.players[0].zones.library[1]]).toBeUndefined();
    // A shuffle: the new top only.
    act(e, 0, { kind: 'manual', seat: 0, events: [{ type: 'shuffle', seat: 0, order: [] }] });
    const lib = e.state.players[0].zones.library;
    expect(topName(e.view(0), 0)).toBe(e.state.defs[e.state.cards[lib[0]].defId].name);
    expect(lib.slice(1).some((iid) => e.view(0).cards[iid])).toBe(false);
    expect(topName(e.view(1), 0)).toBeNull();
  });

  it('a land on top: Play land works from the phone view; the card goes onto the battlefield', () => {
    const e = table();
    act(e, 0, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [named(e, 'Root Seer')], to: 'battlefield' }] });
    const land = named(e, 'Mossy Glade', ['library']);
    onTop(e, land);
    expect(topName(e.view(0), 0)).toBe('Mossy Glade');
    act(e, 0, { kind: 'play_land', seat: 0, iid: land });
    expect(e.state.players[0].zones.battlefield).toContain(land);
    // The next top card is sent in its place.
    expect(topName(e.view(0), 0)).toBe(e.state.defs[e.state.cards[e.state.players[0].zones.library[0]].defId].name);
  });

  it('the permission ends when the permanent leaves: the top card is hidden again', () => {
    const e = table();
    const seer = named(e, 'Root Seer');
    act(e, 0, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [seer], to: 'battlefield' }] });
    expect(topName(e.view(0), 0)).not.toBeNull();
    act(e, 0, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [seer], to: 'graveyard' }] });
    expect(snapshotOf(e.state)?.lookTop).toBeUndefined();
    expect(topName(e.view(0), 0)).toBeNull();
  });

  it('a library played with the top card revealed shows that card to every seat', () => {
    const e = table();
    act(e, 0, { kind: 'manual', seat: 0, events: [{ type: 'top_revealed', seat: 0, on: true }] });
    const name = e.state.defs[e.state.cards[e.state.players[0].zones.library[0]].defId].name;
    for (const v of [0, 1, null] as const) expect(topName(e.view(v), 0)).toBe(name);
    expect(e.view(1).cards[e.state.players[0].zones.library[1]]).toBeUndefined();
  });
});
