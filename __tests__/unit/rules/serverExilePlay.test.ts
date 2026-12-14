/**
 * Two phones at a table (a real TableEngine with the rules plug, as the Durable Object runs it): Gabo exiles the
 * top card of Ana's library by hand and casts it. Ana's phone sees her card in her exile, then on the stack as
 * Gabo's spell, then in her own graveyard; a card exiled face down is shown to Gabo only. Made-up cards.
 */
import { fixedRolls } from '@/game/actions';
import type { CardDef, TableDeck } from '@/game';
import { TableEngine, type ServerMessage } from '@/game/engine';
import { buildCatalog } from '@/rules/engine/catalog';
import { snapshotOf, type RulesAction } from '@/rules/engine/live';
import { rulesPlug } from '@/rules/engine/server';

function seeded(seed = 5) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    return s / 2 ** 31;
  };
}
const card = (name: string, typeLine: string, oracleText: string): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null });
const ZAP = card('Zap Bolt', 'Instant', 'Zap Bolt deals 2 damage to any target.');
const SPARK = card('Ana Spark', 'Instant', 'Ana Spark deals 1 damage to any target.');
const deck = (seat: number, def: CardDef): TableDeck => ({ deckId: `d${seat}`, name: `D${seat}`, commanders: [], library: [{ def, quantity: 40 }] });

function table() {
  const catalog = buildCatalog([{ seat: 0, defs: [ZAP] }, { seat: 1, defs: [SPARK] }], {});
  const e = TableEngine.create([{ name: 'Gabo', deck: deck(0, ZAP) }, { name: 'Ana', deck: deck(1, SPARK) }], seeded(), rulesPlug(catalog, fixedRolls(20, 1)));
  e.start(new Date(0));
  for (const seat of [0, 1]) e.handle(seat, { kind: 'events', events: [{ type: 'keep', seat }] });
  act(e, 0, { kind: 'start', flow: 'auto' });
  return e;
}
function act(e: TableEngine, seat: number, action: RulesAction) {
  const mine = e.handle(seat, { kind: 'rules', action }).messages.get(seat) as ServerMessage;
  if (mine.t === 'reject') throw new Error(mine.reason);
}
const nameIn = (v: ReturnType<TableEngine['view']>, iid: string) => v.cards[iid] ? v.defs[v.cards[iid].defId]?.name : undefined;

describe('two seats: casting another player\'s exiled card', () => {
  it('Gabo exiles the top of Ana\'s library by hand and casts it; Ana sees it in her exile, then in her graveyard', () => {
    const e = table();
    expect(e.state.activeSeat).toBe(0);
    act(e, 0, { kind: 'exile_top', seat: 0, from: 1, let: 'end_of_turn', mode: 'cast' });
    const iid = e.state.players[1].zones.exile[0];
    expect(nameIn(e.view(1), iid)).toBe('Ana Spark');
    expect(nameIn(e.view(0), iid)).toBe('Ana Spark');
    expect(snapshotOf(e.view(1))!.overlay.mayPlay).toEqual([expect.objectContaining({ iids: [iid], seat: 0 })]);
    // Ana can't cast it herself, nor give herself her own card while Gabo acts (a phone acts for its seat only).
    const ana = e.handle(1, { kind: 'rules', action: { kind: 'let_play', seat: 0, iid, mode: 'cast', until: 'end_of_turn' } }).messages.get(1) as ServerMessage;
    expect(ana.t).toBe('reject');
    act(e, 0, { kind: 'cast', seat: 0, iid, targets: { t0: [{ seat: 1 }] }, pay: { self: true } });
    expect(snapshotOf(e.view(1))!.stack.items[0]).toMatchObject({ controller: 0, source: { name: 'Ana Spark' } });
    act(e, 0, { kind: 'pass', seat: 0 });
    if (snapshotOf(e.state)!.stack.items.length) act(e, 1, { kind: 'pass', seat: 1 });
    expect(e.state.players[1].life).toBe(39);
    expect(e.view(1).players[1].zones.graveyard).toContain(iid);
    expect(e.state.players[0].zones.graveyard).toHaveLength(0);
  });

  it('face down: Gabo, who may play it, sees the card; Ana does not', () => {
    const e = table();
    act(e, 0, { kind: 'exile_top', seat: 0, from: 1, faceDown: true, let: 'permanent', mode: 'play' });
    const iid = e.state.players[1].zones.exile[0];
    expect(nameIn(e.view(0), iid)).toBe('Ana Spark');
    expect(nameIn(e.view(1), iid)).not.toBe('Ana Spark');
  });
});
