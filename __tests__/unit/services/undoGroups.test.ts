/**
 * Unit tests — services/undoGroups.ts
 *
 * The pure rules behind the tracker's Undo: canonical ordering, one flush =
 * one group, and which group one press of a match-wide Undo reverts.
 */
import {
  compareEventOrder,
  counterDeltas,
  flushChanges,
  groupOf,
  isUuid,
  latestUndoableGroup,
  mergeEvents,
  newGroupId,
  newestGroupFromDescRows,
  pickUndoTarget,
  revertCounters,
  shiftCounters,
  sortEvents,
  type OrderedEvent,
} from '@/services/undoGroups';

const ANA = 'p-ana';
const BEN = 'p-ben';
const CMD_X = 'c-x';
const CMD_Y = 'c-y';

let n = 0;
function ev(partial: Partial<OrderedEvent> & { at: number }): OrderedEvent {
  const { at, ...rest } = partial;
  n += 1;
  return {
    id: rest.id ?? `e${String(n).padStart(3, '0')}`,
    participationId: ANA,
    eventType: 'life_change',
    delta: -1,
    commanderIdSource: null,
    isUndone: false,
    debounceGroupId: null,
    createdAt: new Date(Date.UTC(2026, 11, 2, 20, 0, 0) + at).toISOString(),
    ...rest,
  };
}

beforeEach(() => {
  n = 0;
});

describe('ordering', () => {
  it('orders by created_at, then by id when created_at ties', () => {
    const a = ev({ id: 'b', at: 0 });
    const b = ev({ id: 'a', at: 0 });
    const c = ev({ id: 'z', at: -5 });
    expect(sortEvents([a, b, c]).map((e) => e.id)).toEqual(['z', 'a', 'b']);
    expect(compareEventOrder(a, a)).toBe(0);
  });

  it('accepts Date and ISO string created_at interchangeably', () => {
    const asString = ev({ id: 'x', at: 10 });
    const asDate = { ...ev({ id: 'y', at: 5 }), createdAt: new Date(Date.UTC(2026, 11, 2, 20, 0, 0) + 5) };
    expect(sortEvents([asString, asDate]).map((e) => e.id)).toEqual(['y', 'x']);
  });

  it('merge keeps canonical order whatever order responses arrive in', () => {
    // Flush A was tapped first but its response came back last (retry).
    const loaded = [ev({ id: 'h1', at: 0 }), ev({ id: 'h2', at: 100 })];
    const flushB = [ev({ id: 'b1', at: 300 })];
    const flushA = [ev({ id: 'a1', at: 200 })];
    let log = mergeEvents(loaded, flushB);
    log = mergeEvents(log, flushA);
    expect(log.map((e) => e.id)).toEqual(['h1', 'h2', 'a1', 'b1']);
  });

  it('a resumed log and a live log end up identical', () => {
    const all = [ev({ at: 0 }), ev({ at: 0 }), ev({ at: 50 }), ev({ at: 20 })];
    const resumed = sortEvents([...all].reverse());
    let live: OrderedEvent[] = [];
    for (const e of [all[3], all[1], all[2], all[0]]) live = mergeEvents(live, [e]);
    expect(live.map((e) => e.id)).toEqual(resumed.map((e) => e.id));
  });

  it('merge replaces by id and never resurrects an event known to be undone', () => {
    const e = ev({ id: 'e', at: 0, isUndone: true });
    const merged = mergeEvents([e], [{ ...e, isUndone: false, delta: -3 }]);
    expect(merged).toHaveLength(1);
    expect(merged[0].isUndone).toBe(true);
    expect(merged[0].delta).toBe(-3);
  });

  it('merge with nothing incoming returns the same array', () => {
    const log = [ev({ at: 0 })];
    expect(mergeEvents(log, [])).toBe(log);
  });
});

describe('groups', () => {
  it('a null group is a group of one', () => {
    const a = ev({ at: 0 });
    const b = ev({ at: 0 });
    expect(groupOf([a, b], b)).toEqual([b]);
  });

  it('collects every non-undone member of the anchor group', () => {
    const g1 = ev({ at: 0, debounceGroupId: 'g' });
    const g2 = ev({ at: 0, eventType: 'poison_change', debounceGroupId: 'g' });
    const g3 = ev({ at: 0, eventType: 'commander_damage', debounceGroupId: 'g', isUndone: true });
    const other = ev({ at: 0, debounceGroupId: 'h' });
    expect(groupOf([g1, g2, g3, other], g2).map((e) => e.id)).toEqual([g1.id, g2.id]);
  });

  it('latestUndoableGroup returns the newest whole flush', () => {
    const old = ev({ at: 0 });
    const life = ev({ at: 100, debounceGroupId: 'g' });
    const poison = ev({ at: 100, eventType: 'poison_change', delta: 1, debounceGroupId: 'g' });
    const cmd = ev({ at: 100, eventType: 'commander_damage', delta: 3, commanderIdSource: CMD_X, debounceGroupId: 'g' });
    const group = latestUndoableGroup([cmd, old, poison, life]);
    expect(group.map((e) => e.id).sort()).toEqual([life.id, poison.id, cmd.id].sort());
  });

  it('latestUndoableGroup skips undone and excluded events', () => {
    const a = ev({ at: 0 });
    const b = ev({ at: 10 });
    const c = ev({ at: 20, isUndone: true });
    expect(latestUndoableGroup([a, b, c])).toEqual([b]);
    expect(latestUndoableGroup([a, b, c], new Set([b.id]))).toEqual([a]);
    expect(latestUndoableGroup([c])).toEqual([]);
  });

  it('server side: newest group from rows ordered created_at desc, id desc', () => {
    const g1 = ev({ id: 'g-2', at: 100, debounceGroupId: 'g' });
    const g2 = ev({ id: 'g-1', at: 100, debounceGroupId: 'g' });
    const older = ev({ id: 'x', at: 50, debounceGroupId: 'h' });
    expect(newestGroupFromDescRows([g1, g2, older]).map((e) => e.id)).toEqual(['g-1', 'g-2']);
    expect(newestGroupFromDescRows([older])).toEqual([older]);
    expect(newestGroupFromDescRows([])).toEqual([]);
  });
});

describe('pickUndoTarget — one press of a match-wide Undo', () => {
  it('nothing to undo', () => {
    expect(pickUndoTarget([], null)).toBeNull();
    expect(pickUndoTarget([ev({ at: 0, isUndone: true })], [])).toBeNull();
  });

  it('local only (no snapshot yet, or an older server)', () => {
    const a = ev({ at: 0 });
    expect(pickUndoTarget([a], undefined)).toEqual({ events: [a], source: 'local' });
  });

  it('another phone acted after us: undo THEIR action', () => {
    const mine = ev({ at: 0, participationId: ANA });
    const theirs = ev({ at: 500, participationId: BEN, debounceGroupId: 'g' });
    const theirs2 = ev({ at: 500, participationId: BEN, eventType: 'poison_change', debounceGroupId: 'g' });
    const target = pickUndoTarget([mine], [theirs, theirs2]);
    expect(target?.source).toBe('remote');
    expect(target?.events.map((e) => e.id).sort()).toEqual([theirs.id, theirs2.id].sort());
  });

  it('we acted after the snapshot: undo OUR action', () => {
    const theirs = ev({ at: 0, participationId: BEN });
    const mine = ev({ at: 500 });
    expect(pickUndoTarget([mine], [theirs])).toEqual({ events: [mine], source: 'local' });
  });

  it('the snapshot names our own newest group: use the local copy', () => {
    const mine = ev({ at: 500, debounceGroupId: 'g' });
    const mine2 = ev({ at: 500, eventType: 'poison_change', debounceGroupId: 'g' });
    const target = pickUndoTarget([mine, mine2], [mine]);
    expect(target?.source).toBe('local');
    expect(target?.events).toHaveLength(2);
  });

  it('a stale snapshot naming something we already undid is ignored', () => {
    const older = ev({ at: 0 });
    const undoneHere = ev({ at: 500, isUndone: true });
    const known = new Set([undoneHere.id]);
    expect(pickUndoTarget([older, undoneHere], [{ ...undoneHere, isUndone: false }], known)).toEqual({
      events: [older],
      source: 'local',
    });
    // Nothing left locally and the snapshot only names what we undid.
    expect(pickUndoTarget([undoneHere], [{ ...undoneHere, isUndone: false }], known)).toBeNull();
  });

  it('a remote-only target when the local log is empty', () => {
    const theirs = ev({ at: 0, participationId: BEN });
    expect(pickUndoTarget([], [theirs])).toEqual({ events: [theirs], source: 'remote' });
  });

  it('same created_at: the id breaks the tie the same way on every phone', () => {
    const mine = ev({ id: 'aaa', at: 100 });
    const theirs = ev({ id: 'bbb', at: 100, participationId: BEN });
    expect(pickUndoTarget([mine], [theirs])?.source).toBe('remote');
    expect(pickUndoTarget([theirs], [mine])?.source).toBe('local');
  });

  it('repeated presses walk back one flush at a time', () => {
    const log = [
      ev({ at: 0, debounceGroupId: 'g1' }),
      ev({ at: 0, eventType: 'poison_change', delta: 1, debounceGroupId: 'g1' }),
      ev({ at: 100, participationId: BEN }),
      ev({ at: 200, debounceGroupId: 'g3' }),
      ev({ at: 200, eventType: 'commander_damage', delta: 2, commanderIdSource: CMD_X, debounceGroupId: 'g3' }),
    ];
    const known = new Set<string>();
    const presses: number[] = [];
    for (;;) {
      const t = pickUndoTarget(log, null, known);
      if (!t) break;
      presses.push(t.events.length);
      t.events.forEach((e) => known.add(e.id));
    }
    expect(presses).toEqual([2, 1, 2]);
  });
});

describe('flushChanges — one debounce flush', () => {
  it('life, poison, then commander damage by source id; zeros dropped', () => {
    const cmd = new Map([
      [CMD_Y, 2],
      [CMD_X, 3],
      ['c-zero', 0],
    ]);
    expect(flushChanges({ life: -4, poison: 0, cmdDamage: cmd })).toEqual([
      { eventType: 'life_change', delta: -4 },
      { eventType: 'commander_damage', delta: 3, commanderIdSource: CMD_X },
      { eventType: 'commander_damage', delta: 2, commanderIdSource: CMD_Y },
    ]);
  });

  it('accepts a plain record and returns nothing for an empty flush', () => {
    expect(flushChanges({ life: 0, poison: 0, cmdDamage: {} })).toEqual([]);
    expect(flushChanges({ life: 0, poison: 2, cmdDamage: { [CMD_X]: 1 } })).toEqual([
      { eventType: 'poison_change', delta: 2 },
      { eventType: 'commander_damage', delta: 1, commanderIdSource: CMD_X },
    ]);
  });
});

describe('group ids', () => {
  it('newGroupId makes valid, distinct v4 UUIDs', () => {
    const ids = new Set(Array.from({ length: 200 }, () => newGroupId()));
    expect(ids.size).toBe(200);
    for (const id of ids) {
      expect(isUuid(id)).toBe(true);
      expect(id[14]).toBe('4');
      expect('89ab').toContain(id[19]);
    }
  });

  it('is deterministic for a fixed random source', () => {
    expect(newGroupId(() => 0)).toBe('00000000-0000-4000-8000-000000000000');
    expect(isUuid(newGroupId(() => 0.999))).toBe(true);
  });

  it('isUuid rejects non-UUIDs', () => {
    expect(isUuid('nope')).toBe(false);
    expect(isUuid(42)).toBe(false);
    expect(isUuid(undefined)).toBe(false);
  });
});

describe('counter arithmetic', () => {
  const group = [
    ev({ at: 0, delta: -4, debounceGroupId: 'g' }),
    ev({ at: 0, eventType: 'poison_change', delta: 2, debounceGroupId: 'g' }),
    ev({ at: 0, eventType: 'commander_damage', delta: 3, commanderIdSource: CMD_X, debounceGroupId: 'g' }),
    ev({ at: 0, eventType: 'player_died', delta: 0, participationId: BEN }),
  ];

  it('counterDeltas sums a group per participation; commander damage also costs life', () => {
    const d = counterDeltas(group);
    expect(d.get(ANA)).toEqual({ life: -7, poison: 2, commanderDamage: { [CMD_X]: 3 } });
    expect(d.has(BEN)).toBe(false);
  });

  it('revertCounters takes a whole flush back out in one step', () => {
    const after = { id: ANA, lifeTotal: 33, poisonCounters: 2, commanderDamage: { [CMD_X]: 3, [CMD_Y]: 1 } };
    expect(revertCounters(after, group)).toEqual({
      id: ANA,
      lifeTotal: 40,
      poisonCounters: 0,
      commanderDamage: { [CMD_X]: 0, [CMD_Y]: 1 },
    });
  });

  it('shift +1 puts back exactly what a revert took out', () => {
    const before = { id: ANA, lifeTotal: 33, poisonCounters: 2, commanderDamage: { [CMD_X]: 3 } };
    expect(shiftCounters(revertCounters(before, group), group, 1)).toEqual(before);
  });

  it('leaves other participations and marker-only groups untouched (same object)', () => {
    const ben = { id: BEN, lifeTotal: 40, poisonCounters: 0, commanderDamage: {} };
    expect(revertCounters(ben, group)).toBe(ben);
  });

  it('floors poison and commander damage at zero', () => {
    const p = { id: ANA, lifeTotal: 40, poisonCounters: 0, commanderDamage: {} };
    const r = revertCounters(p, group);
    expect(r.poisonCounters).toBe(0);
    expect(r.commanderDamage[CMD_X]).toBe(0);
  });
});
