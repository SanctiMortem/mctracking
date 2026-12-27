/**
 * The table's auto-pass (flow) on the table server, through a real TableEngine with the rules plug
 * (what the Durable Object wraps), for both outcomes of the roll for who goes first (103.1). The
 * table smoke script's [flow] checks once failed when Ana won the roll: with the auto-pass on, the
 * player on the play keeps priority in their own main phase (AUTO_PASS_DESIGN §9), so Gabo could not
 * cast. That is the rule working; the script now plays from a table with Gabo on the play.
 */
import { fixedRolls } from '@/game/actions';
import type { CardDef, TableDeck } from '@/game';
import { TableEngine, type ServerMessage } from '@/game/engine';
import { buildCatalog } from '@/rules/engine/catalog';
import { snapshotOf, type RulesAction } from '@/rules/engine/live';
import { rulesPlug } from '@/rules/engine/server';

function seeded(seed = 3) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    return s / 2 ** 31;
  };
}
const card = (name: string, typeLine: string, oracleText: string): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null });
// A made-up burn spell: no lands in the deck, paid by hand (`pay: { self: true }`) as the smoke does.
const ZAP = card('Zap Bolt', 'Instant', 'Zap Bolt deals 2 damage to any target.');
const deck = (seat: number): TableDeck => ({ deckId: `d${seat}`, name: `D${seat}`, commanders: [], library: [{ def: ZAP, quantity: 40 }] });

/** A two-seat table started with the auto-pass; `rolls` decides who goes first (20 beats 1). */
function table(rolls: number[]) {
  const catalog = buildCatalog([{ seat: 0, defs: [ZAP] }, { seat: 1, defs: [ZAP] }], {});
  const e = TableEngine.create([{ name: 'Gabo', deck: deck(0) }, { name: 'Ana', deck: deck(1) }], seeded(), rulesPlug(catalog, fixedRolls(...rolls)));
  e.start(new Date(0));
  for (const seat of [0, 1]) e.handle(seat, { kind: 'events', events: [{ type: 'keep', seat }] });
  send(e, 0, { kind: 'start', flow: 'auto' });
  return e;
}
function send(e: TableEngine, seat: number, action: RulesAction) {
  const mine = e.handle(seat, { kind: 'rules', action }).messages.get(seat) as ServerMessage;
  return mine;
}
function act(e: TableEngine, seat: number, action: RulesAction) {
  const mine = send(e, seat, action);
  if (mine.t === 'reject') throw new Error(mine.reason);
}
const rules = (e: TableEngine) => snapshotOf(e.state)!;
const zap = (e: TableEngine, seat = 0) => e.state.players[seat].zones.hand.find((i) => e.state.defs[e.state.cards[i].defId].name === 'Zap Bolt')!;
const castAtAna = (e: TableEngine) => {
  act(e, 0, { kind: 'cast', seat: 0, iid: zap(e), targets: { t0: [{ seat: 1 }] }, pay: { self: true } });
  act(e, 0, { kind: 'pass', seat: 0 }); // 117.3c: Gabo kept priority after casting; now he passes
};

describe('table auto-pass on the server', () => {
  it('Gabo on the play: Ana is passed for; Hold: All is public and stops her; her plain Pass resolves it and ends All', () => {
    const e = table([20, 1]);
    expect(e.state.activeSeat).toBe(0);
    expect(rules(e).flow).toBe('auto');
    // Since 2026-12-12 a spell aimed at you stops for you by default; Ana picked "pass all, even aimed at me".
    act(e, 1, { kind: 'pass_level', seat: 1, level: 'casts' });
    act(e, 0, { kind: 'cast', seat: 0, iid: zap(e), targets: { t0: [{ seat: 1 }] }, pay: { self: true } });
    const out = e.handle(0, { kind: 'rules', action: { kind: 'pass', seat: 0 } }).messages.get(1) as ServerMessage;
    expect(rules(e).stack.items).toHaveLength(0);
    expect(e.state.players[1].life).toBe(38);
    // Ana's phone got the update with no move of hers: the table passed for her and the spell resolved.
    expect(out.t).toBe('update');
    expect(rules(e).stack.priority).toBe(0);

    act(e, 1, { kind: 'hold', seat: 1, mode: 'all' });
    expect(rules(e).holdAll).toEqual([1]);
    castAtAna(e);
    expect(rules(e).stack.priority).toBe(1);
    expect(rules(e).stack.items).toHaveLength(1);
    act(e, 1, { kind: 'pass', seat: 1 });
    expect(e.state.players[1].life).toBe(36);
    expect(rules(e).holdAll).toEqual([1]); // her Pass was for that priority only
  });

  it('Ana on the play: she keeps priority in her own main phase, so Gabo cannot cast yet; once she moves on he is passed for', () => {
    const e = table([1, 20]);
    expect(e.state.activeSeat).toBe(1);
    expect(e.state.step).toBe('main1');
    expect(rules(e).stack.priority).toBe(1);
    const r = send(e, 0, { kind: 'cast', seat: 0, iid: zap(e), targets: { t0: [{ seat: 1 }] }, pay: { self: true } });
    expect(r.t).toBe('reject');
    expect(r.t === 'reject' && r.reason).toMatch(/priority/);
    // Ana casts at Gabo on her own turn and passes: Gabo (pass all, even aimed at him) is passed for, it resolves, and she has it back.
    act(e, 0, { kind: 'pass_level', seat: 0, level: 'casts' });
    act(e, 1, { kind: 'cast', seat: 1, iid: zap(e, 1), targets: { t0: [{ seat: 0 }] }, pay: { self: true } });
    act(e, 1, { kind: 'pass', seat: 1 });
    expect(e.state.players[0].life).toBe(38);
    expect(rules(e).stack.priority).toBe(1);
  });
});
