/**
 * "Hold next / every priority" belongs to the seat for the whole game (Gabo, 2026-12-26: he chose to hold, went to
 * another table, came back and the game passed for him). While he was away the host passed in his name, and the
 * engine took that for his own tap on Pass, which ends the hold. Through the real TableEngine with the rules plug
 * as the Durable Object runs it. Made-up card.
 */
import { fixedRolls } from '@/game/actions';
import type { CardDef, TableDeck } from '@/game';
import { TableEngine, type ServerMessage } from '@/game/engine';
import { ACT_FOR_WAIT_MS } from '@/rules/engine/actFor';
import { buildCatalog } from '@/rules/engine/catalog';
import { snapshotOf, swapSnapshotSeats, type RulesAction } from '@/rules/engine/live';
import { defaultAnswer } from '@/rules/engine/sandbox';
import { rulesPlug } from '@/rules/engine/server';

const GAIN: CardDef = { id: 'Gain', name: 'Gain', typeLine: 'Instant', oracleText: 'You gain 5 life.', imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null };
const AIM: CardDef = { ...GAIN, id: 'Aim', name: 'Aim', oracleText: 'Aim deals 1 damage to any target.' };
const deck = (seat: number): TableDeck => ({ deckId: `d${seat}`, name: `D${seat}`, commanders: [], library: [{ def: GAIN, quantity: 30 }, { def: AIM, quantity: 30 }] });

/** Seat 0 hosts and plays; seat 1 is the player who holds and leaves. */
function table() {
  let s = 3;
  const rng = () => (s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
  const clock = { now: 1_000_000 };
  const away: Record<number, number> = {};
  const plug = rulesPlug(buildCatalog([0, 1].map((seat) => ({ seat, defs: [GAIN, AIM] })), {}), fixedRolls(20, 1), { awaySince: (seat) => away[seat], now: () => clock.now });
  let e = TableEngine.create([0, 1].map((i) => ({ name: ['Ana', 'Gabo'][i], deck: deck(i) })), rng, plug);
  e.start(new Date(0));
  for (const seat of [0, 1]) e.handle(seat, { kind: 'events', events: [{ type: 'keep', seat }] });
  const act = (seat: number, action: RulesAction) => {
    const m = e.handle(seat, { kind: 'rules', action }).messages.get(seat) as ServerMessage;
    if (m.t === 'reject') throw new Error(m.reason);
  };
  act(0, { kind: 'start', flow: 'auto' });
  const card = (name: string) => e.state.players[0].zones.hand.find((i) => e.state.cards[i].defId === name)!;
  return {
    act, away,
    get engine() { return e; },
    get snap() { return snapshotOf(e.state)!; },
    /** What seat 1's phone is sent when it sits down again, in its own numbering. */
    phone: () => { const w = e.welcome(1); return swapSnapshotSeats(snapshotOf((w as Extract<ServerMessage, { t: 'welcome' }>).view)!, 1, 0); },
    /** Ana casts something that doesn't touch Gabo and passes: only a hold stops the game for him. */
    cast: () => { while (!card('Gain')) act(0, { kind: 'manual', seat: 0, events: [{ type: 'draw', seat: 0, count: 1 }] }); act(0, { kind: 'cast', seat: 0, iid: card('Gain'), pay: { self: true } }); act(0, { kind: 'pass', seat: 0 }); },
    leave: () => { clock.now += 5; away[1] = clock.now; clock.now += ACT_FOR_WAIT_MS + 1; },
    back: () => { clock.now += 1000; delete away[1]; },
    passFor: () => act(0, { kind: 'act_for', seat: 0, for: 1 }),
    /** The Durable Object slept and woke: everything from storage. */
    restart: () => { e = new TableEngine(JSON.parse(JSON.stringify(e.data)), rng, plug); },
    waitsOnGabo: () => snapshotOf(e.state)!.stack.priority === 1 && snapshotOf(e.state)!.stack.items.length === 1,
  };
}

describe('the hold choice survives leaving the table', () => {
  it('leaving and coming back with nothing done meanwhile: still there, also after the server slept', () => {
    const t = table();
    t.act(1, { kind: 'hold', seat: 1, mode: 'all' });
    t.leave(); t.restart(); t.back();
    expect(t.phone().holdAll).toEqual([0]);
    t.cast();
    expect(t.waitsOnGabo()).toBe(true);
  });

  it('away, the table still waits for him; once the host passes for him the game goes on without his stops, and back he holds again at once', () => {
    const t = table();
    t.act(1, { kind: 'hold', seat: 1, mode: 'all' });
    t.leave();
    t.cast();
    expect(t.waitsOnGabo()).toBe(true); // nothing goes past him by itself
    t.passFor();
    expect(t.engine.state.players[0].life).toBe(45);
    expect(t.snap.holdAll).toEqual([1]);
    expect(t.snap.notes.join('\n')).toMatch(/Ana \(host\) passed priority for Gabo, who is away: their hold is kept/);
    // The host doesn't have to pass for him at every priority of the game.
    t.cast();
    expect(t.engine.state.players[0].life).toBe(50);
    t.restart();
    t.back();
    expect(t.phone().holdAll).toEqual([0]);
    expect(t.phone().holds).toBeUndefined();
    t.cast();
    expect(t.waitsOnGabo()).toBe(true);
    // Away a second time: the host's pass was for the first absence only.
    t.act(1, { kind: 'pass', seat: 1, keep: true });
    t.leave();
    t.cast();
    expect(t.waitsOnGabo()).toBe(true);
  });

  it('Hold when I could answer: kept, stopping nobody while he is away once the host passed, and again when he is back', () => {
    const t = table(); // his hand is all instants that cost nothing
    t.act(1, { kind: 'hold', seat: 1, mode: 'could' });
    t.leave(); t.cast();
    expect(t.waitsOnGabo()).toBe(true);
    t.passFor();
    expect(t.snap.notes.join('\n')).toMatch(/their hold is kept/);
    t.cast();
    expect(t.engine.state.players[0].life).toBe(50);
    t.restart(); t.back();
    expect(t.phone().holdCould).toEqual([0]);
    t.cast();
    expect(t.waitsOnGabo()).toBe(true);
    t.act(1, { kind: 'pass', seat: 1 });
    expect(t.snap.holdCould).toEqual([1]);
  });

  it('what is aimed at him still stops the table while he is away, hold or not', () => {
    const t = table();
    t.act(1, { kind: 'hold', seat: 1, mode: 'all' });
    t.leave(); t.cast(); t.passFor();
    const aim = t.engine.state.players[0].zones.hand.find((i) => t.engine.state.cards[i].defId === 'Aim')!;
    t.act(0, { kind: 'cast', seat: 0, iid: aim, targets: { t0: [{ seat: 1 }] }, pay: { self: true } });
    t.act(0, { kind: 'pass', seat: 0 });
    expect(t.waitsOnGabo()).toBe(true);
  });

  it('Hold next: a stop he never saw, passed by the host, is not the one he asked for', () => {
    const t = table();
    t.act(1, { kind: 'hold', seat: 1, mode: 'next' });
    t.leave();
    t.cast();
    expect(t.waitsOnGabo()).toBe(true);
    t.passFor();
    t.cast(); // goes by
    expect(t.engine.state.players[0].life).toBe(50);
    t.back();
    expect(t.phone().holds).toEqual([0]);
    t.cast();
    expect(t.waitsOnGabo()).toBe(true);
    // This one he saw: used up as before.
    t.act(1, { kind: 'pass', seat: 1 });
    expect(t.snap.holds).toBeUndefined();
    t.cast();
    expect(t.waitsOnGabo()).toBe(false);
  });

  it('Hold next that he used before leaving does not come back', () => {
    const t = table();
    t.act(1, { kind: 'hold', seat: 1, mode: 'next' });
    t.cast();
    t.act(1, { kind: 'pass_level', seat: 1, level: 'targeted' }); // at his stop he picks another setting
    t.leave();
    t.passFor();
    expect(t.snap.holds).toBeUndefined();
  });

  it('his own Pass, also after coming back, passes that one priority: Hold every priority stays', () => {
    const t = table();
    t.act(1, { kind: 'hold', seat: 1, mode: 'all' });
    t.cast();
    t.act(1, { kind: 'pass', seat: 1 });
    expect(t.engine.state.players[0].life).toBe(45);
    t.leave(); t.cast(); t.passFor(); t.back();
    for (let i = 0; i < 2; i++) {
      t.cast();
      expect(t.waitsOnGabo()).toBe(true);
      t.act(1, { kind: 'pass', seat: 1 });
    }
    expect(t.snap.holdAll).toEqual([1]);
    expect(t.snap.holds).toBeUndefined();
  });

  it('chosen while another player is choosing a target: their taking the spell back does not lower his hand', () => {
    const t = table();
    const aim = t.engine.state.players[0].zones.hand.find((i) => t.engine.state.cards[i].defId === 'Aim')!;
    t.act(0, { kind: 'cast', seat: 0, iid: aim, pay: { self: true } });
    expect(t.snap.pending?.kind).toBe('targets');
    t.act(1, { kind: 'hold', seat: 1, mode: 'all' });
    t.act(1, { kind: 'pass_level', seat: 1, level: 'casts' });
    t.act(0, { kind: 'cancel', seat: 0 });
    expect(t.snap.stack.items).toHaveLength(0);
    expect(t.snap.holdAll).toEqual([1]);
    expect(t.snap.passLevel).toEqual({ '1': 'casts' });
  });

  /** One plain move by whoever the table waits for: the plain answer (a discard to hand size), or a pass. */
  const goOn = (t: ReturnType<typeof table>) => {
    const seat = t.snap.pending?.seat ?? t.snap.stack.priority!;
    t.act(seat, t.snap.pending ? { kind: 'answer', seat, answer: defaultAnswer(t.snap.private[String(seat)].question!) } : { kind: 'pass', seat });
  };
  /** Everybody passes on until Gabo has priority in an end step (or `max` turns went by). */
  const toEnd = (t: ReturnType<typeof table>, max = 1) => {
    const until = t.engine.state.turn + max;
    const st = () => t.engine.state;
    for (let i = 0; i < 60 && st().turn < until; i++) {
      if (st().step === 'end' && !t.snap.pending && t.snap.stack.priority === 1) return true;
      goOn(t);
    }
    return false;
  };

  it('Hold before the turn ends, once: a stop he never saw, passed by the host, is given back; nobody waits for it while he is away', () => {
    const t = table();
    t.act(1, { kind: 'hold_end', seat: 1, when: 'once' });
    t.leave(); t.restart();
    expect(toEnd(t)).toBe(true); // the table still waits for him there
    t.passFor();
    expect(t.engine.state.turn).toBe(2);
    expect(t.snap.holdEnd).toEqual({ '1': 'once' });
    expect(t.snap.notes.join('\n')).toMatch(/their hold is kept/);
    t.restart(); t.back();
    expect(t.phone().holdEnd).toEqual({ '0': 'once' });
    // Back, it stops him at the next end step, and is used up with it.
    expect(toEnd(t)).toBe(true);
    t.act(1, { kind: 'pass', seat: 1 });
    if (t.snap.pending) goOn(t); // (the cleanup's discard is asked before the step moves on)
    expect(t.snap.holdEnd).toBeUndefined();
    expect(t.snap.endStop).toBeUndefined();
  });

  it('…always: kept through his absence, his own passes and a spell taken back', () => {
    const t = table();
    t.act(1, { kind: 'hold_end', seat: 1, when: 'always' });
    t.leave(); toEnd(t); t.passFor(); t.back();
    expect(toEnd(t)).toBe(true);
    t.act(1, { kind: 'pass', seat: 1 });
    expect(t.snap.holdEnd).toEqual({ '1': 'always' });
    while (!t.engine.state.players[0].zones.hand.some((i) => t.engine.state.cards[i].defId === 'Aim') || t.engine.state.activeSeat !== 0 || t.engine.state.step !== 'main1') {
      if (t.engine.state.activeSeat === 0 && t.engine.state.step === 'main1') t.act(0, { kind: 'manual', seat: 0, events: [{ type: 'draw', seat: 0, count: 1 }] });
      else goOn(t);
    }
    const aim = t.engine.state.players[0].zones.hand.find((i) => t.engine.state.cards[i].defId === 'Aim')!;
    t.act(0, { kind: 'cast', seat: 0, iid: aim, pay: { self: true } });
    t.act(1, { kind: 'hold_end', seat: 1, when: 'once' });
    t.act(0, { kind: 'cancel', seat: 0 });
    expect(t.snap.holdEnd).toEqual({ '1': 'once' });
  });

  it("an app from before the end-of-turn hold: its plain Pass, its setting and its lowering the hand leave it alone; another seat can't set it", () => {
    const t = table();
    t.act(1, { kind: 'hold_end', seat: 1, when: 'always' });
    t.act(1, { kind: 'hold', seat: 1, mode: 'all' });
    t.cast();
    t.act(1, { kind: 'pass', seat: 1 });
    expect([t.snap.holdAll, t.snap.holdEnd]).toEqual([[1], { '1': 'always' }]);
    t.act(1, { kind: 'hold', seat: 1, on: false }); // no mode: everything it knows of
    t.act(1, { kind: 'pass_level', seat: 1, level: 'targeted' });
    expect([t.snap.holdAll, t.snap.holdEnd]).toEqual([undefined, { '1': 'always' }]);
    expect(() => t.act(0, { kind: 'hold_end', seat: 1, when: 'off' })).toThrow(/not your seat/);
  });
});
