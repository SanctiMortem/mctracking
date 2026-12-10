/**
 * Rules council, block B04 (CR 400-408 zones, 500-514 turn structure outside combat, 703, 725): each
 * finding the review agreed with, pinned on the phone path with made-up cards.
 */
import { apply } from '@/game';
import { describe as describeEvent } from '@/game/describe';
import { viewFor } from '@/game/view';
import { cast, chars, type CardSpec, names, rec, spell, notes, picking, settle, setup, table, toStep, type LiveTable, type Q } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Warp: ['Instant', 'Target player takes an extra turn after this one.', undefined, 0],
};

const quiet = (g: LiveTable) => (q: Q): unknown => (q.kind === 'may' ? false : q.kind === 'choose_objects' ? q.among.slice(0, q.min) : picking(g)(q));
/** The seats of the next `n` turns, the current one first: every player passes, nobody attacks. */
function turns(g: LiveTable, n: number, answer: (q: Q) => unknown = quiet(g)): number[] {
  const out = [g.t.activeSeat];
  let last = g.t.turn;
  for (let i = 0; i < 400 && out.length < n; i++) {
    const s = g.snap;
    if (g.t.turn !== last) { last = g.t.turn; out.push(g.t.activeSeat); continue; }
    if (s.pending) { g.act({ kind: 'answer', seat: s.pending.seat, answer: answer(g.question!) as never }); continue; }
    if (s.stack.items.length || (s.stack.priority ?? g.t.activeSeat) !== g.t.activeSeat) { g.act({ kind: 'pass', seat: s.stack.priority ?? 0 }); continue; }
    g.act({ kind: 'advance', seat: g.t.activeSeat, until: 'next_turn' });
  }
  return out;
}
const four = (hand: string[]) => table(CARDS, [hand, hand, hand, hand]);

describe('B04: extra turns (500.7)', () => {
  it('B04-01: after an extra turn given to another player, the order carries on after the player whose turn it was', () => {
    const g = four(['Warp']);
    g.act({ kind: 'start' });
    cast(g, 'Warp', 0, [{ seat: 2 }]);
    settle(g);
    expect(turns(g, 6)).toEqual([0, 2, 1, 2, 3, 0]);
    expect(g.snap.overlay.orderFrom).toBeUndefined();
  });

  it('B04-01: an extra turn made on another player\'s turn does not give that player a second turn', () => {
    const g = four(['Warp']);
    g.act({ kind: 'start' });
    expect(turns(g, 2)).toEqual([0, 1]);
    g.act({ kind: 'hold', seat: 0, on: true } as never);
    for (let i = 0; i < 30 && !(g.snap.stack.priority === 0 && g.t.activeSeat === 1); i++) {
      const s = g.snap;
      if (s.pending) g.act({ kind: 'answer', seat: s.pending.seat, answer: quiet(g)(g.question!) as never });
      else g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
    }
    expect(g.t.activeSeat).toBe(1);
    cast(g, 'Warp', 0, [{ seat: 0 }]);
    settle(g);
    expect(turns(g, 4)).toEqual([1, 0, 2, 3]);
  });

  it('B04-01: two extra turns: the newest first, then the other, then the normal order', () => {
    const g = four(['Warp']);
    g.act({ kind: 'start' });
    cast(g, 'Warp', 0, [{ seat: 0 }]);
    g.act({ kind: 'pass', seat: 0 });
    cast(g, 'Warp', 1, [{ seat: 1 }]);
    settle(g);
    expect(g.snap.overlay.extraTurns).toEqual([0, 1]);
    expect(turns(g, 6)).toEqual([0, 0, 1, 1, 2, 3]);
  });

  it('B04-02: the extra turn of a player who left is dropped; the other extra turn is taken once', () => {
    const g = four(['Warp', 'Warp']);
    g.act({ kind: 'start' });
    cast(g, 'Warp', 0, [{ seat: 0 }]);
    settle(g);
    cast(g, 'Warp', 0, [{ seat: 1 }]);
    settle(g);
    expect(g.snap.overlay.extraTurns).toEqual([1, 0]);
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'player_lost', seat: 1, reason: 'conceded' }] });
    expect(turns(g, 5)).toEqual([0, 0, 2, 3, 0]);
    expect(g.snap.overlay.extraTurns ?? []).toEqual([]);
  });
});

describe('B04: what an effect gave a permanent spell stays on the permanent (400.7a)', () => {
  const FORGE: Record<string, CardSpec> = {
    Forge: ['Land', ''],
    Runner: ['Creature — Goblin', '', ['2', '2'], 2, '{R}{R}'],
  };
  it('B04-03: haste given to a creature spell by the mana spent on it: the creature can attack this turn, and only this turn', () => {
    // (A record, as the council writes one: the land's mana carries "when that mana is spent on a creature spell, it gains haste until end of turn".)
    const forge = rec('Forge', [{ kind: 'activated', costs: [{ kind: 'tap' }], isManaAbility: true, effects: [
      { kind: 'add_mana', produces: ['{R}', '{R}'] },
      { kind: 'delayed', event: { on: 'mana_spent', what: { quantifier: 'a', noun: 'spell', types: ['creature'] } }, effects: [{ kind: 'grant', what: { quantifier: 'that' }, keywords: ['haste'], duration: 'end_of_turn' }], repeatsUntil: 'end_of_turn' },
    ] } as never]);
    const g = table(FORGE, [['Forge', 'Runner'], []], { Forge: forge });
    g.put(0, 'Forge');
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Forge')[0], index: 0 } as never);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Runner'), pay: {} } as never);
    settle(g);
    const runner = g.field('Runner')[0];
    expect(runner).toBeDefined();
    expect(chars(g, runner)?.keywords).toContain('haste');
    expect(g.refusal({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: runner, defender: 1 }] } as never)).toBeNull();
    // Until end of turn: gone on the next turn.
    turns(g, 2);
    expect(chars(g, runner)?.keywords ?? []).not.toContain('haste');
  });
});

describe('B04: "your second main phase" (505.1b)', () => {
  const MAINS: Record<string, CardSpec> = {
    Bell: ['Artifact', 'At the beginning of your second main phase, you gain 1 life.'],
    Drum: ['Artifact', 'At the beginning of your postcombat main phase, you gain 10 life.'],
    Rally: ['Sorcery', '', undefined, 0],
  };
  it('B04-04: a main phase added after an extra combat is a postcombat main phase, but not the second one', () => {
    // (After this main phase, an additional combat phase followed by an additional main phase.)
    const g = table(MAINS, [['Bell', 'Drum', 'Rally'], []], { Rally: spell('Rally', [{ kind: 'extra_combat', thenMainPhase: true } as never]) });
    g.put(0, 'Bell', 'Drum');
    g.act({ kind: 'start' });
    const before = g.t.players[0].life;
    cast(g, 'Rally');
    settle(g);
    toStep(g, 'end');
    // The second main phase: both; the third: only the "postcombat" one.
    expect(g.t.players[0].life - before).toBe(21);
    expect(g.snap.overlay.mainPhases).toBe(2);
    turns(g, 2);
    expect(g.snap.overlay.mainPhases ?? 0).toBe(0);
  });
});

describe('B04: the end of combat step (511.3, 500.5a)', () => {
  const FIGHT: Record<string, CardSpec> = {
    Scout: ['Enchantment', ''],
    Cheer: ['Instant', '', undefined, 0],
  };
  it('B04-05: during the end of combat step the attacker is still attacking; it leaves combat, and "until end of combat" ends, as the step ends', () => {
    // (Scout: {0}: remove target attacking creature you control from combat and untap it.)
    const mine = { quantifier: 'target', types: ['creature'], is: ['attacking'], controller: 'you' };
    const scout = rec('Scout', [{ kind: 'activated', costs: [{ kind: 'mana', mana: '{0}' }], isManaAbility: false, effects: [{ kind: 'remove_from_combat', what: mine }, { kind: 'untap', what: { quantifier: 'that' } }] } as never]);
    // (Cheer: target creature gets +2/+2 until end of combat.)
    const g = table(FIGHT, [['Scout', 'Bear', 'Cheer'], []], { Scout: scout, Cheer: spell('Cheer', [{ kind: 'pump', what: { quantifier: 'target', types: ['creature'] }, power: 2, toughness: 2, duration: 'this_combat' } as never]) });
    g.put(0, 'Scout', 'Bear');
    g.act({ kind: 'start' });
    const bear = g.field('Bear')[0];
    g.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' } as never);
    g.act({ kind: 'hold', seat: 0, on: true } as never);
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: bear, defender: 1 }] } as never);
    cast(g, 'Cheer');
    settle(g, picking(g, bear));
    expect(chars(g, bear)?.power).toBe(4);
    for (let i = 0; i < 20 && g.t.step !== 'end_of_combat'; i++) {
      const s = g.snap;
      if (s.pending) { g.act({ kind: 'answer', seat: s.pending.seat, answer: (/block/i.test(s.pending.text) ? [] : quiet(g)(g.question!)) as never }); continue; }
      g.act({ kind: 'hold', seat: 0, on: true } as never);
      g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
    }
    expect(g.t.step).toBe('end_of_combat');
    expect(g.t.players[1].life).toBe(36);
    // Still an attacking creature, still 4/4.
    expect(g.snap.overlay.combat?.attackers.map((a) => a.iid)).toEqual([bear]);
    expect(chars(g, bear)?.power).toBe(4);
    expect(g.t.cards[bear].tapped).toBe(true);
    g.act({ kind: 'activate', seat: 0, iid: g.field('Scout')[0], index: 0, pay: { self: true } } as never);
    settle(g, picking(g, bear));
    expect(g.t.cards[bear].tapped).toBe(false);
    toStep(g, 'main2');
    expect(g.snap.overlay.combat ?? null).toBeNull();
    expect(chars(g, bear)?.power).toBe(2);
  });
});

describe('B04: the cleanup discard (514.1)', () => {
  it('B04-07: an answer with fewer cards than needed, a card twice, or a card not in the hand is refused; the question stays', () => {
    const g = table({}, [Array(9).fill('Relic'), ['Relic']]);
    g.act({ kind: 'start' });
    for (let i = 0; i < 40 && !(g.snap.pending && /discard/i.test(g.snap.pending.text)); i++) {
      const s = g.snap;
      if (s.pending) { g.act({ kind: 'answer', seat: s.pending.seat, answer: [] as never }); continue; }
      if (s.stack.items.length || (s.stack.priority ?? 0) !== 0) { g.act({ kind: 'pass', seat: s.stack.priority ?? 0 }); continue; }
      g.act({ kind: 'advance', seat: 0, until: 'cleanup' } as never);
    }
    const q = g.question!;
    expect(q.kind === 'choose_objects' && [q.min, q.max]).toEqual([2, 2]);
    const among = q.kind === 'choose_objects' ? q.among : [];
    const other = g.t.players[1].zones.hand[0];
    expect(g.refusal({ kind: 'answer', seat: 0, answer: [] as never })).toMatch(/514\.1/);
    expect(g.refusal({ kind: 'answer', seat: 0, answer: among.slice(0, 1) as never })).toMatch(/Discard 2 cards/);
    expect(g.refusal({ kind: 'answer', seat: 0, answer: [among[0], among[0]] as never })).toMatch(/514\.1/);
    expect(g.refusal({ kind: 'answer', seat: 0, answer: [among[0], other] as never })).toMatch(/514\.1/);
    expect(g.refusal({ kind: 'answer', seat: 0, answer: among.slice(0, 3) as never })).toMatch(/514\.1/);
    expect(g.snap.pending?.text).toMatch(/discard 2/i);
    g.act({ kind: 'answer', seat: 0, answer: among.slice(0, 2) as never });
    expect(g.t.players[0].zones.hand.length).toBe(7);
    expect(names(g, 'graveyard')).toEqual(['Relic', 'Relic']);
  });
});

describe('B04: a card exiled face down that nobody may look at (406.3)', () => {
  it('B04-06: it is hidden from its owner too, nothing is asked or said that names it, and it is seen again once it leaves exile', () => {
    // (Stash: {0}: exile the top card of your library face down.)
    const stash = rec('Stash', [{ kind: 'activated', costs: [{ kind: 'mana', mana: '{0}' }], isManaAbility: false, effects: [{ kind: 'exile', what: { quantifier: 'a', noun: 'card', zone: 'library', controller: 'you', position: 'top' }, faceDown: true }] } as never]);
    const g = table({ Stash: ['Enchantment', ''], Dragon: ['Creature — Dragon', '', ['4', '4'], 4] }, [['Stash', 'Dragon'], []], { Stash: stash });
    g.put(0, 'Stash');
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Dragon')], to: 'library', where: 'top' });
    g.act({ kind: 'start' });
    const before = g.log.length;
    g.act({ kind: 'activate', seat: 0, iid: g.field('Stash')[0], index: 0, pay: { self: true } } as never);
    for (let i = 0; i < 10 && g.snap.stack.items.length; i++) {
      expect(g.snap.pending).toBeFalsy();
      g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    const iid = g.t.players[0].zones.exile[0];
    expect(g.t.cards[iid]).toMatchObject({ faceDown: true, unseen: true });
    for (const seat of [0, 1]) {
      const v = viewFor(g.t, seat);
      expect(v.defs[v.cards[iid].defId].name).not.toBe('Dragon');
      expect(JSON.stringify(v.defs)).not.toMatch(/Dragon/);
    }
    expect(notes(g)).not.toMatch(/Dragon/);
    let t = g.start;
    const lines: string[] = [];
    g.log.forEach((e, i) => { if (i >= before) lines.push(describeEvent(t, e)); t = apply(t, e); });
    expect(lines.join('\n')).not.toMatch(/Dragon/);
    setup(g, { type: 'move', seat: 0, iids: [iid], to: 'hand' });
    expect(names(g, 'hand')).toContain('Dragon');
    expect(Object.values(g.t.cards).some((c) => c.unseen)).toBe(false);
  });

  it('B04-06: a card its owner put into exile face down by hand stays visible to them', () => {
    const g = table({}, [['Bear'], []]);
    g.act({ kind: 'start' });
    const iid = g.hand('Bear');
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [iid], to: 'exile', faceDown: true }] });
    const mine = g.t.players[0].zones.exile[0];
    expect(viewFor(g.t, 0).defs[viewFor(g.t, 0).cards[mine].defId].name).toBe('Bear');
    expect(viewFor(g.t, 1).defs[viewFor(g.t, 1).cards[mine].defId].name).not.toBe('Bear');
  });
});

void names; void notes;
