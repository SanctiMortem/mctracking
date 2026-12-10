/**
 * Rules council, block B04 (CR 400-408 zones, 500-514 turn structure outside combat, 703, 725): each
 * finding the review agreed with, pinned on the phone path with made-up cards.
 */
import { apply } from '@/game';
import { describe as describeEvent } from '@/game/describe';
import { viewFor } from '@/game/view';
import { cast, chars, type CardSpec, life, names, rec, spell, notes, picking, settle, setup, table, toStep, type LiveTable, type Q } from './liveZonesKit';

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

describe('B04: "you may cast that card. If you don\'t, …" (608.2d)', () => {
  // (Spark: exile the top card of your library; you may cast it; if you don't, 2 damage to each opponent.)
  const spark = spell('Spark', [{ kind: 'impulse', who: 'you', from: 'you', amount: 1, mode: 'cast', until: 'resolution' }, { kind: 'if', condition: { kind: 'did_not' }, then: [{ kind: 'damage', to: 'each_opponent', amount: 2 }] }] as never);
  const go = (castIt: boolean) => {
    const g = table({ Spark: ['Sorcery', '', undefined, 0], Imp: ['Creature — Imp', '', ['1', '1'], 0] }, [['Spark', 'Imp'], []], { Spark: spark });
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Imp')], to: 'library', where: 'top' });
    g.act({ kind: 'start' });
    cast(g, 'Spark');
    settle(g, (q) => (q.kind === 'choose_objects' ? (castIt ? q.among.slice(0, 1) : []) : true));
    return g;
  };
  it('B04-11: not cast: the damage is dealt, with no by-hand note', () => {
    const g = go(false);
    expect(g.t.players[1].life).toBe(38);
    expect(names(g, 'exile')).toEqual(['Imp']);
    expect(notes(g)).not.toMatch(/by hand/);
  });
  it('B04-11: cast: no damage and no note', () => {
    const g = go(true);
    expect(g.t.players[1].life).toBe(40);
    expect(names(g, 'battlefield')).toEqual(['Imp']);
    expect(notes(g)).not.toMatch(/by hand/);
  });
});

describe('B04: "end the turn" (725.1)', () => {
  const STOP: Record<string, CardSpec> = {
    Hourglass: ['Artifact', '{0}: End the turn.'],
    Chime: ['Artifact', 'At the beginning of your end step, you gain 5 life.'],
    Zap: ['Instant', 'Zap deals 2 damage to any target.', undefined, 0],
  };
  it('B04-09: the stack is exiled, the end step is skipped (nothing triggers there), and the next turn begins after cleanup', () => {
    const g = table(STOP, [['Hourglass', 'Chime', 'Zap'], []]);
    g.put(0, 'Hourglass', 'Chime');
    g.act({ kind: 'start' });
    cast(g, 'Zap', 0, [{ seat: 1 }]);
    g.act({ kind: 'activate', seat: 0, iid: g.field('Hourglass')[0], index: 0, pay: { self: true } } as never);
    expect(g.stackNames().length).toBe(2);
    for (let i = 0; i < 6 && g.t.turn === 1; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(notes(g)).not.toMatch(/by hand/);
    expect(g.t.turn).toBe(2);
    expect(g.t.activeSeat).toBe(1);
    expect(g.snap.stack.items).toEqual([]);
    expect(names(g, 'exile')).toEqual(['Zap']);
    expect(life(g)).toEqual([40, 40]);
    expect(g.snap.overlay.turnEnded).toBeUndefined();
  });

  it('B04-09: during combat the attackers leave combat and no damage is dealt', () => {
    const g = table(STOP, [['Hourglass', 'Bear'], []]);
    g.put(0, 'Hourglass', 'Bear');
    g.act({ kind: 'start' });
    const bear = g.field('Bear')[0];
    g.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' } as never);
    g.act({ kind: 'hold', seat: 0, on: true } as never);
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: bear, defender: 1 }] } as never);
    expect(g.t.step).toBe('declare_attackers');
    g.act({ kind: 'activate', seat: 0, iid: g.field('Hourglass')[0], index: 0, pay: { self: true } } as never);
    for (let i = 0; i < 6 && g.t.turn === 1; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.t.turn).toBe(2);
    expect(g.snap.overlay.combat ?? null).toBeNull();
    expect(life(g)).toEqual([40, 40]);
  });
});

describe('B04: smaller findings', () => {
  it('B04-10: "play with the top card of your library revealed" (401.5): every seat sees it while the permanent is there, and no longer once it is gone', () => {
    const g = table({ Seer: ['Creature — Elf', 'Play with the top card of your library revealed.', ['1', '1'], 0], Dragon: ['Creature — Dragon', '', ['4', '4'], 4] }, [['Seer', 'Dragon', 'Murder'], []]);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Dragon')], to: 'library', where: 'top' });
    g.act({ kind: 'start' });
    const top = (viewer: number) => { const v = viewFor(g.t, viewer); const c = v.cards[v.players[0].zones.library[0]]; return c ? v.defs[c.defId]?.name : null; };
    expect(top(1)).toBeNull();
    cast(g, 'Seer');
    settle(g);
    expect(notes(g)).not.toMatch(/by hand/);
    expect(g.t.players[0].topRevealed).toBe(true);
    expect([top(0), top(1)]).toEqual(['Dragon', 'Dragon']);
    expect(g.t.players[1].topRevealed).toBe(false);
    cast(g, 'Murder');
    settle(g, picking(g, 'Seer'));
    expect(names(g, 'graveyard')).toContain('Seer');
    expect(g.t.players[0].topRevealed).toBe(false);
    expect(top(1)).toBeNull();
  });

  it('B04-10: a top card turned face up by hand stays that way', () => {
    const g = table({}, [['Bear'], []]);
    g.act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'top_revealed', seat: 0, on: true }] });
    g.act({ kind: 'pass', seat: 0 });
    expect(g.t.players[0].topRevealed).toBe(true);
  });

  it('B04-12: an instant card can\'t be put onto the battlefield by an effect: it stays where it is, and the table is told (400.4a)', () => {
    // (Dredge-up: put target card from your graveyard onto the battlefield.)
    const up = spell('Dredgeup', [{ kind: 'return_from_graveyard', what: { quantifier: 'target', noun: 'card', zone: 'graveyard', controller: 'you' }, to: 'battlefield' } as never]);
    const g = table({ Dredgeup: ['Sorcery', '', undefined, 0] }, [['Dredgeup', 'Shock'], []], { Dredgeup: up });
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Shock')], to: 'graveyard' });
    g.act({ kind: 'start' });
    cast(g, 'Dredgeup');
    settle(g, picking(g, 'Shock'));
    expect(names(g, 'battlefield')).toEqual([]);
    expect(names(g, 'graveyard')).toContain('Shock');
    expect(notes(g)).toMatch(/Shock is an instant card: it can't be put onto the battlefield and stays where it is \(400\.4a\)$/m);
  });

  it('B04-13: a permanent with phasing phases out in its controller\'s untap step and back in at their next one (502.1)', () => {
    const g = table({ Ghost: ['Creature — Spirit', 'Phasing', ['2', '2'], 0] }, [['Ghost'], []]);
    g.put(0, 'Ghost');
    g.act({ kind: 'start' });
    turns(g, 2);
    expect(names(g, 'battlefield')).toEqual(['Ghost']); // not in the other player's untap step
    turns(g, 2);
    expect(g.t.activeSeat).toBe(0);
    expect(names(g, 'phased')).toEqual(['Ghost']);
    expect(notes(g)).toMatch(/Ghost: phased out \(phasing, 502\.1\)/);
    turns(g, 3);
    expect(g.t.activeSeat).toBe(0);
    expect(names(g, 'battlefield')).toEqual(['Ghost']);
    expect(names(g, 'phased')).toEqual([]);
  });

  it('B04-14: a daybound card is said to need day and night kept by hand (502.2)', () => {
    const g = table({ Wolf: ['Creature — Wolf', 'Daybound', ['2', '2'], 0] }, [['Wolf'], []]);
    g.act({ kind: 'start' });
    cast(g, 'Wolf');
    settle(g);
    expect(notes(g)).toMatch(/Wolf: the engine doesn't track day and night/);
  });

  it('B04-15: several cards put back on top of the library: the question says how the order is chosen (401.4)', () => {
    const storm = spell('Storm', [{ kind: 'draw', who: 'you', amount: 3 }, { kind: 'move', what: { quantifier: 'chosen', count: 2, noun: 'card', zone: 'hand', controller: 'you' }, from: 'hand', to: 'library_top' }] as never);
    const g = table({ Storm: ['Instant', '', undefined, 0] }, [['Storm', 'Bear', 'Elf'], []], { Storm: storm });
    g.act({ kind: 'start' });
    cast(g, 'Storm');
    for (let i = 0; i < 6 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.snap.pending?.text).toMatch(/put back on top of the library \(the last one you pick ends on top\): 2 cards/);
    g.act({ kind: 'answer', seat: 0, answer: [g.hand('Bear'), g.hand('Elf')] as never });
    expect(names(g, 'library').slice(0, 2)).toEqual(['Elf', 'Bear']);
  });

  it('B04-16: an ability to be used only on your own turn is refused in words (602.5b)', () => {
    // ({0}: you gain 1 life. Activate only during your turn.)
    const glass = rec('Hourglass', [{ kind: 'activated', costs: [{ kind: 'mana', mana: '{0}' }], isManaAbility: false, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }], restriction: { kind: 'turn', whose: 'your' } } as never]);
    const g = table({ Hourglass: ['Artifact', ''] }, [[], ['Hourglass']], { Hourglass: glass });
    g.put(1, 'Hourglass');
    g.act({ kind: 'start' });
    g.act({ kind: 'hold', seat: 1, on: true } as never);
    g.act({ kind: 'pass', seat: 0 });
    expect(g.snap.stack.priority).toBe(1);
    expect(g.refusal({ kind: 'activate', seat: 1, iid: g.field('Hourglass', 1)[0], index: 0, pay: { self: true } } as never)).toMatch(/activate only if it's your turn \(602\.5b\)/);
  });

  it('505.6b: "each player may play an additional land" counts for every player, not only its controller', () => {
    const grove = rec('Grove', [{ kind: 'static', effect: { kind: 'extra_land', who: 'each_player', amount: 1 } } as never]);
    const g = table({ Grove: ['Enchantment', ''] }, [['Grove'], ['Forest', 'Forest', 'Forest']], { Grove: grove });
    g.put(0, 'Grove');
    g.act({ kind: 'start' });
    turns(g, 2);
    const lands = () => g.t.players[1].zones.hand.filter((i) => g.t.defs[g.t.cards[i].defId].name === 'Forest');
    g.act({ kind: 'play_land', seat: 1, iid: lands()[0] } as never);
    g.act({ kind: 'play_land', seat: 1, iid: lands()[0] } as never);
    expect(g.refusal({ kind: 'play_land', seat: 1, iid: lands()[0] } as never)).toMatch(/305\.2/);
    expect(names(g, 'battlefield', 1)).toEqual(['Forest', 'Forest']);
  });
});

void names; void notes;
