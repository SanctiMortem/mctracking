/** The log lines of a step of many events are made from views reused from one event to the next: the same words as made one by one. */
import { apply, createTable, type CardDef, type TableEvent, type TableState } from '@/game';
import { TableEngine } from '@/game/engine';
import { logTextFor } from '@/game/logText';
import * as view from '@/game/view';

const def = (name: string): CardDef => ({ id: name, name, typeLine: 'Creature — Bear', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: '2', toughness: '2', manaCost: '{1}{G}', manaValue: 2 });
const seat = (n: string) => ({ name: n, deck: { deckId: n, name: n, commanders: [def(`${n} Leader`)], library: Array.from({ length: 30 }, (_, i) => ({ def: def(`${n} Bear ${i}`), quantity: 1 })) } });

function table(): { state: TableState; events: TableEvent[] } {
  let state = createTable([seat('Ann'), seat('Bob')]);
  for (const s of [0, 1]) state = apply(state, { type: 'draw', seat: s, count: 7 });
  for (const s of [0, 1]) state = apply(state, { type: 'keep', seat: s });
  const events: TableEvent[] = [];
  for (const s of [0, 1]) {
    const [a, b, c] = state.players[s].zones.hand;
    events.push({ type: 'move', seat: s, iids: [a], to: 'battlefield' }, { type: 'reveal', seat: s, iids: [b] } as TableEvent, { type: 'draw', seat: s, count: 1 },
      { type: 'move', seat: s, iids: [c], to: 'graveyard' }, { type: 'move', seat: s, iids: [a], to: 'hand' }, { type: 'draw', seat: s, count: 1 });
  }
  return { state, events };
}

it('solo: each line is the one written with nothing kept', () => {
  const { state, events } = table();
  let s = state;
  for (const e of events) {
    const next = apply(s, e);
    const kept = logTextFor(s, next, e, 0);
    logTextFor(state, state, events[0], 1); // another table and viewer in between: nothing kept fits
    expect(kept).toBe(logTextFor(s, next, e, 0));
    logTextFor(s, next, e, 0);
    s = next;
  }
});

it('server: one step of many events reads as the same events sent one by one, and makes about one view per event and viewer', () => {
  const { state, events } = table();
  const make = () => new TableEngine({ initial: state, log: [], seats: state.players.map((p) => ({ seat: p.seat, name: p.name })) } as never, () => 0.5) as unknown as { commit: (...a: unknown[]) => { entries: { text: Record<string, string> }[] } };
  const one = make();
  const single = events.map((e) => one.commit(0, [e], new Date(0), undefined, { trusted: true }).entries[0].text);
  const spy = jest.spyOn(view, 'viewFor');
  const all = make().commit(0, events, new Date(0), undefined, { trusted: true }).entries.map((e) => e.text);
  expect(all).toEqual(single);
  // 3 viewers: one view before the first event, one after each, and the two of the message sent.
  expect(spy.mock.calls.length).toBeGreaterThan(0);
  expect(spy.mock.calls.length).toBeLessThanOrEqual(3 * (events.length + 1 + 2));
  expect(all[0].spectator).toContain('Ann Bear');
  expect(all[2].spectator).not.toContain('Bear');
  spy.mockRestore();
});
