/**
 * A player who is away no longer blocks the table (council audit 2026-12-22, A-11): after a wait, the host, and
 * only the host, passes priority or lets the engine answer for that seat, through the real TableEngine with the
 * rules plug as the Durable Object runs it. The host never sees the away seat's hidden cards; everyone reads
 * what happened in the notes. Made-up cards.
 */
import { fixedRolls } from '@/game/actions';
import type { CardDef, TableDeck } from '@/game';
import { TableEngine, type ServerMessage } from '@/game/engine';
import { ACT_FOR_WAIT_MS, actForWhat } from '@/rules/engine/actFor';
import { buildCatalog } from '@/rules/engine/catalog';
import { rulesStep, snapshotOf, swapActionSeats, type RulesAction } from '@/rules/engine/live';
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
const PEEK = card('Ana Peek', 'Instant', 'Scry 1.\nDraw a card.');
const deck = (seat: number, def: CardDef): TableDeck => ({ deckId: `d${seat}`, name: `D${seat}`, commanders: [], library: [{ def, quantity: 40 }] });

const NOW = 1_000_000;
function table(away: Record<number, number>) {
  const catalog = buildCatalog([{ seat: 0, defs: [ZAP] }, { seat: 1, defs: [PEEK] }], {});
  const e = TableEngine.create([{ name: 'Gabo', deck: deck(0, ZAP) }, { name: 'Ana', deck: deck(1, PEEK) }], seeded(), rulesPlug(catalog, fixedRolls(20, 1), { awaySince: (s) => away[s], now: () => NOW }));
  e.start(new Date(0));
  for (const seat of [0, 1]) e.handle(seat, { kind: 'events', events: [{ type: 'keep', seat }] });
  act(e, 0, { kind: 'start' });
  return e;
}
function send(e: TableEngine, seat: number, action: RulesAction) {
  return e.handle(seat, { kind: 'rules', action }).messages.get(seat) as ServerMessage;
}
function act(e: TableEngine, seat: number, action: RulesAction) {
  const mine = send(e, seat, action);
  if (mine.t === 'reject') throw new Error(mine.reason);
}
const reason = (m: ServerMessage) => (m.t === 'reject' ? m.reason : '');

describe('the host acts for a player who is away', () => {
  it('passes priority for Ana only once she has been away long enough, only from the host, and says so to everyone', () => {
    const away: Record<number, number> = {};
    const e = table(away);
    expect(e.state.activeSeat).toBe(0);
    const zap = e.state.players[0].zones.hand.find((i) => e.state.defs[e.state.cards[i].defId].name === 'Zap Bolt')!;
    act(e, 0, { kind: 'cast', seat: 0, iid: zap, targets: { t0: [{ seat: 1 }] }, pay: { self: true } });
    act(e, 0, { kind: 'pass', seat: 0 });
    expect(snapshotOf(e.state)!.stack.priority).toBe(1);
    expect(actForWhat(snapshotOf(e.view(0)), 1)).toBe('pass');
    // Ana is still here: nobody may pass for her.
    expect(reason(send(e, 0, { kind: 'act_for', seat: 0, for: 1 }))).toMatch(/Ana is at the table/);
    // Away for 10 s: not yet.
    away[1] = NOW - 10_000;
    expect(reason(send(e, 0, { kind: 'act_for', seat: 0, for: 1 }))).toMatch(/not been away long enough: wait 50 s/);
    away[1] = NOW - ACT_FOR_WAIT_MS - 1;
    // Only the host: Ana's own phone can't, nor a phone naming another seat as the actor.
    expect(reason(send(e, 1, { kind: 'act_for', seat: 1, for: 0 }))).toMatch(/That is not your seat|Only the table host/);
    expect(reason(send(e, 1, { kind: 'act_for', seat: 0, for: 1 }))).toMatch(/not your seat/);
    act(e, 0, { kind: 'act_for', seat: 0, for: 1 });
    expect(e.state.players[1].life).toBe(38);
    // Every phone reads it, Ana's too when she comes back.
    for (const seat of [0, 1]) expect(snapshotOf(e.view(seat))!.notes.join('\n')).toMatch(/Gabo \(host\) passed priority for Ana, who is away/);
    // Nothing waits on Ana now: a second press is refused.
    expect(reason(send(e, 0, { kind: 'act_for', seat: 0, for: 1 }))).toMatch(/Nothing is waiting on that player|at the table|not in the game/);
  });

  it("answers Ana's question with the engine's plain choice; the host never gets her card or her question", () => {
    const away: Record<number, number> = {};
    const e = table(away);
    act(e, 1, { kind: 'hold', seat: 1 }); // Ana raises a hand, then Gabo passes in his main phase: Ana has priority
    act(e, 0, { kind: 'pass', seat: 0 });
    const peek = e.state.players[1].zones.hand.find((i) => e.state.defs[e.state.cards[i].defId].name === 'Ana Peek')!;
    act(e, 1, { kind: 'cast', seat: 1, iid: peek, pay: { self: true } });
    act(e, 1, { kind: 'pass', seat: 1 });
    act(e, 0, { kind: 'pass', seat: 0 });
    const snap = snapshotOf(e.state)!;
    expect(snap.pending?.seat).toBe(1);
    const q = snap.private['1']?.question;
    expect(q?.kind).toBe('order_library');
    const top = q && q.kind === 'order_library' ? q.cards[0] : '';
    // Ana's phone closes.
    away[1] = NOW - ACT_FOR_WAIT_MS - 5;
    expect(actForWhat(snapshotOf(e.view(0)), 1)).toBe('answer');
    const msgs = e.handle(0, { kind: 'rules', action: { kind: 'act_for', seat: 0, for: 1 } }).messages;
    expect((msgs.get(0) as ServerMessage).t).not.toBe('reject');
    expect(snapshotOf(e.state)!.pending).toBeUndefined();
    // The plain choice for a scry puts the card on the bottom; Gabo's view never had it, nor the question.
    expect(e.state.players[1].zones.library[e.state.players[1].zones.library.length - 1]).toBe(top);
    expect(e.view(0).cards[top]).toBeUndefined();
    expect(JSON.stringify(msgs.get(0))).not.toContain(top);
    expect(snapshotOf(e.view(0))!.private['1']).toBeUndefined();
    expect(snapshotOf(e.view(0))!.notes.join('\n')).toMatch(/let the engine answer for Ana, who is away/);
  });

  it('is refused off a table, and the seats swap like any action', () => {
    const e = table({});
    expect(rulesStep(e.state, { kind: 'act_for', seat: 0, for: 1 }, () => null).error).toMatch(/at a table/);
    expect(swapActionSeats({ kind: 'act_for', seat: 0, for: 2 }, 0, 2)).toEqual({ kind: 'act_for', seat: 2, for: 0 });
  });
});
