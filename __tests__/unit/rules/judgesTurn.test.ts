/**
 * Judges' council 2026-12-24, area "turn" (turn structure and priority): regression tests for the confirmed
 * findings (the judges' proofs, kept). Made-up cards only.
 */
import { apply } from '@/game';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';
import { cast, names, rec, settle, table, toStep, toTurn } from './liveZonesKit';

const record = (name: string, abilities: unknown[]): CardBehaviour =>
  ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities: abilities as Ability[] }] }) as unknown as CardBehaviour;

describe('turn-01 / turn-05: a special action is an action (116.3, 117.4)', () => {
  const CARDS: Record<string, CardSpec> = {
    Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
    Scout: ['Creature — Elf', '', ['1', '1'], 2, '{1}{G}'],
    Zap: ['Instant', 'Zap deals 3 damage to any target.'],
  };
  const RECORDS = { Scout: record('Scout', [{ kind: 'keyword', name: 'megamorph', param: '{G}', rule: '702.37' }]) };
  function game(flow?: 'auto') {
    const g = new LiveTable(CARDS, [['Zap'], ['Scout']], RECORDS);
    g.put(1, 'Scout');
    const scout = g.field('Scout', 1)[0];
    g.t = apply(g.t, { type: 'flip', seat: 1, iid: scout, faceDown: true });
    g.act({ kind: 'start', ...(flow ? { flow } : {}) });
    return { g, scout };
  }

  for (const flow of [undefined, 'auto'] as const) {
    it(`turn-01 (${flow ?? 'no auto-pass'}): after seat 1 turns a creature face up and passes, seat 0 gets priority again in the same step`, () => {
      const { g, scout } = game(flow);
      expect([g.t.activeSeat, g.t.step, g.snap.stack.priority]).toEqual([0, 'main1', 0]);
      // (seat 1 has no automatic stop in seat 0's main phase: it raises a hand to get the priority it is owed)
      g.act({ kind: 'hold', seat: 1, on: true });
      g.act({ kind: 'pass', seat: 0 });
      expect(g.snap.stack.priority).toBe(1);
      g.act({ kind: 'turn_face_up', seat: 1, iid: scout, pay: { self: true } });
      expect(g.t.cards[scout].faceDown).toBe(false);
      // 116.3: seat 1 receives priority after its special action, also with the table's auto-pass.
      expect(g.snap.stack.priority).toBe(1);
      g.act({ kind: 'pass', seat: 1 });
      // 117.4: seat 0's pass came before seat 1's action: the step goes on, seat 0 has priority.
      expect([g.t.turn, g.t.step, g.snap.stack.priority]).toEqual([1, 'main1', 0]);
    });
  }

  it('turn-05: seat 1 (hand raised) turns a face-down creature face up while Zap is on the stack: it still has priority, Zap is still on the stack', () => {
    const { g, scout } = game('auto');
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Zap'), targets: { t0: [{ seat: 0 }] }, pay: { self: true } });
    if (g.snap.pending) g.act({ kind: 'answer', seat: 0, answer: ['p0'] as never });
    g.act({ kind: 'hold', seat: 1, on: true });
    g.act({ kind: 'pass', seat: 0 });
    expect(g.snap.stack.priority).toBe(1); // the raised hand: seat 1's stop
    g.act({ kind: 'turn_face_up', seat: 1, iid: scout, pay: { self: true } });
    expect(g.t.cards[scout].faceDown).toBe(false);
    // 116.3: seat 1 receives priority after its special action.
    expect(g.snap.stack.items.map((i) => i.source.name)).toEqual(['Zap']);
    expect(g.snap.stack.priority).toBe(1);
  });
});

describe('turn-02: a static skip covers every player it names (614.10)', () => {
  const stasis = (who: 'each_player' | 'each_opponent', step: 'untap' | 'draw') => rec('Stasis', [{ kind: 'static', effect: { kind: 'skip', who, step } } as never]);

  describe('turn-02: a skip that covers other players', () => {
    it('(control) the same record does skip its controller\'s own untap step', () => {
      const g = table({ Stasis: ['Enchantment', ''] }, [['Stasis', 'Bear'], []], { Stasis: stasis('each_player', 'untap') });
      g.put(0, 'Stasis', 'Bear');
      const bear = g.field('Bear', 0)[0];
      g.t = apply(g.t, { type: 'tap', seat: 0, iids: [bear], tapped: true } as never);
      g.act({ kind: 'start' });
      toTurn(g, 1); toTurn(g, 0);
      expect(g.t.cards[bear].tapped).toBe(true);
    });

    it('"Players skip their untap steps", controlled by seat 0: seat 1\'s untap step is skipped too', () => {
      const g = table({ Stasis: ['Enchantment', ''] }, [['Stasis'], ['Bear']], { Stasis: stasis('each_player', 'untap') });
      g.put(0, 'Stasis');
      g.put(1, 'Bear');
      const bear = g.field('Bear', 1)[0];
      g.t = apply(g.t, { type: 'tap', seat: 1, iids: [bear], tapped: true } as never);
      g.act({ kind: 'start' });
      toTurn(g, 1);
      expect(g.t.activeSeat).toBe(1);
      expect(g.t.cards[bear].tapped).toBe(true);
    });

    it('"Each opponent skips their draw step", controlled by seat 0: seat 1 draws nothing in its draw step', () => {
      const g = table({ Stasis: ['Enchantment', ''] }, [['Stasis'], []], { Stasis: stasis('each_opponent', 'draw') });
      g.put(0, 'Stasis');
      g.act({ kind: 'start' });
      const before = g.t.players[1].zones.hand.length;
      toTurn(g, 1);
      expect(g.t.players[1].zones.hand.length).toBe(before);
    });
  });
});

describe('turn-03: a skipped untap step does not happen, so nothing phases (614.10, 502.1)', () => {
  describe('turn-03: phasing in a skipped untap step', () => {
    it('seat 0 skips its untap steps: its phasing creature does not phase out', () => {
      const g = table({ Ghost: ['Creature — Spirit', 'Phasing', ['2', '2'], 0], Lock: ['Enchantment', ''] }, [['Ghost', 'Lock'], []],
        { Lock: rec('Lock', [{ kind: 'static', effect: { kind: 'skip', who: 'you', step: 'untap' } } as never]) });
      g.put(0, 'Ghost', 'Lock');
      g.act({ kind: 'start' });
      toTurn(g, 1);
      toTurn(g, 0);
      expect(g.t.activeSeat).toBe(0);
      expect(names(g, 'phased')).toEqual([]);
      expect(names(g, 'battlefield').sort()).toEqual(['Ghost', 'Lock']);
    });
  });
});

describe("turn-04: beginning of combat's floating mana does not pay an attack cost (106.4, 500.4, 508.1g-h)", () => {
  const CARDS: Record<string, CardSpec> = {
    Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
    Tollgate: ['Enchantment', ''],
    Bear: ['Creature — Bear', '', ['2', '2']],
  };
  const record = (name: string, abilities: unknown[]) => ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as unknown as CardBehaviour;
  const RECORDS = {
    Tollgate: record('Tollgate', [{ kind: 'static', effect: { kind: 'cant', what: { quantifier: 'each', types: ['creature'] }, action: 'attack_you', unless: { who: 'its_controller', costs: [{ kind: 'mana', mana: '{2}' }] } } }]),
  };

  function run(float: boolean) {
    const g = new LiveTable(CARDS, [['Bear', 'Forest', 'Forest'], ['Tollgate']], RECORDS);
    g.put(0, 'Bear', 'Forest', 'Forest');
    g.put(1, 'Tollgate');
    g.act({ kind: 'start' });
    g.act({ kind: 'hold', seat: 0, on: true, mode: 'all' });
    for (let i = 0; i < 10 && g.t.step !== 'beginning_of_combat'; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    if (float) for (const f of g.field('Forest', 0)) g.act({ kind: 'activate', seat: 0, iid: f, index: 0 });
    g.act({ kind: 'pass', seat: 0, keep: true });
    for (let i = 0; i < 10 && g.snap.pending?.seat !== 0; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0, keep: true });
    g.act({ kind: 'answer', seat: 0, answer: g.field('Bear', 0) as never });
    g.act({ kind: 'answer', seat: 0, answer: true as never });
    return g;
  }
  it('turn-04 (control): with nothing floating the tax is said to be paid by hand', () => {
    expect(run(false).snap.notes.join('\n')).toMatch(/pay \{2\} by hand/);
  });

  it('turn-04: {G}{G} floated in beginning of combat does not pay a {2} attack tax in the declare attackers step', () => {
    const g = new LiveTable(CARDS, [['Bear', 'Forest', 'Forest'], ['Tollgate']], RECORDS);
    g.put(0, 'Bear', 'Forest', 'Forest');
    g.put(1, 'Tollgate');
    g.act({ kind: 'start' });
    g.act({ kind: 'hold', seat: 0, on: true, mode: 'all' });
    for (let i = 0; i < 10 && g.t.step !== 'beginning_of_combat'; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.t.step).toBe('beginning_of_combat');
    for (const f of g.field('Forest', 0)) g.act({ kind: 'activate', seat: 0, iid: f, index: 0 });
    expect(g.snap.pool?.['0']).toEqual({ G: 2 });
    g.act({ kind: 'pass', seat: 0, keep: true });
    for (let i = 0; i < 10 && g.snap.pending?.seat !== 0; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0, keep: true });
    // which creatures attack
    g.act({ kind: 'answer', seat: 0, answer: g.field('Bear', 0) as never });
    const q = g.question;
    g.act({ kind: 'answer', seat: 0, answer: true as never });
    // The {G}{G} was lost as beginning of combat ended: the tax had to be paid with new mana (or by hand), never from it.
    expect(g.snap.notes.join('\n')).toMatch(/pay \{2\} by hand|doesn't cover|no mana was paid/);
  });
});

describe('turn-06: the active player chooses the targets of simultaneous triggers first (603.3b, 603.3d)', () => {
  const C = {
    Gremlin: ['Enchantment', 'At the beginning of each upkeep, Gremlin deals 1 damage to target creature.'] as [string, string],
  };

  it('turn-06: both players\' upkeep triggers with a creature target: the active player is asked for targets first', () => {
    const g = table(C, [['Gremlin', 'Ogre'], ['Gremlin', 'Ogre']]);
    g.put(0, 'Gremlin', 'Ogre'); g.put(1, 'Gremlin', 'Ogre');
    g.act({ kind: 'start' });
    const asked: number[] = [];
    // To seat 1's upkeep (seat 1 is active).
    for (let i = 0; i < 60 && asked.length < 2; i++) {
      const s = g.snap;
      if (s.pending) {
        const q = g.question!;
        if (q.kind === 'choose_objects' && g.t.step === 'upkeep') asked.push(s.pending.seat);
        g.act({ kind: 'answer', seat: s.pending.seat, answer: (q.kind === 'choose_objects' ? q.among.slice(0, Math.max(1, q.min)) : true) as never });
        continue;
      }
      if (s.stack.items.length) { g.act({ kind: 'pass', seat: s.stack.priority! }); continue; }
      g.act({ kind: 'advance', seat: g.t.activeSeat, until: 'next_turn' });
    }
    expect(g.t.activeSeat).toBe(1);
    expect(g.snap.stack.items.map((i) => i.controller)).toEqual([1, 0]);
    expect(asked).toEqual([1, 0]);
  });

  it('turn-06: "target player" upkeep triggers of both players: the active player chooses first', () => {
    const P = { Hex: ['Enchantment', 'At the beginning of each upkeep, target player loses 1 life.'] as [string, string] };
    const g = table(P, [['Hex'], ['Hex']]);
    g.put(0, 'Hex'); g.put(1, 'Hex');
    g.act({ kind: 'start' });
    const asked: number[] = [];
    for (let i = 0; i < 60 && !(g.t.activeSeat === 1 && g.t.step === 'upkeep' && g.snap.stack.items.length === 2); i++) {
      const s = g.snap;
      if (s.pending) {
        const q = g.question!;
        // (Asked while "End turn" is replayed: the board shown is still turn 1's, the triggers are seat 1's upkeep's.)
        if (q.kind === 'choose_objects' && g.t.turn === 1) asked.push(s.pending.seat);
        g.act({ kind: 'answer', seat: s.pending.seat, answer: (q.kind === 'choose_objects' ? q.among.slice(0, Math.max(1, q.min)) : true) as never });
        continue;
      }
      if (s.stack.items.length) { g.act({ kind: 'pass', seat: s.stack.priority! }); continue; }
      g.act({ kind: 'advance', seat: g.t.activeSeat, until: 'next_turn' });
    }
    expect(g.snap.stack.items.map((i) => i.controller)).toEqual([1, 0]);
    expect(asked).toEqual([1, 0]);
  });
});

describe('turn-07: untap-step triggers go on the stack at the next priority when the upkeep is skipped (503.1a, 117.5)', () => {
  function game(lock: boolean) {
    const g = table({ Lock: ['Enchantment', ''], Spring: ['Artifact', ''] }, [['Lock', 'Spring'], []], {
      Lock: rec('Lock', [{ kind: 'static', effect: { kind: 'skip', who: 'you', step: 'upkeep' } } as never]),
      Spring: rec('Spring', [{ kind: 'triggered', event: { on: 'untaps', what: { quantifier: 'this' } }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] } as never]),
    });
    g.put(0, ...(lock ? ['Lock', 'Spring'] : ['Spring']));
    const spring = g.field('Spring', 0)[0];
    g.t = apply(g.t, { type: 'tap', seat: 0, iids: [spring], tapped: true } as never);
    g.act({ kind: 'start' });
    const life = g.t.players[0].life;
    toTurn(g, 1); toTurn(g, 0); settle(g);
    return { g, life };
  }
  it('turn-07 (control): without the skip it resolves in the upkeep', () => {
    const { g, life } = game(false);
    expect(g.t.players[0].life).toBe(life + 1);
  });

  it('turn-07: "whenever this untaps, gain 1 life" with the upkeep skipped: it triggers in the untap step and resolves before main 1', () => {
    const g = table({ Lock: ['Enchantment', ''], Spring: ['Artifact', ''] }, [['Lock', 'Spring'], []], {
      Lock: rec('Lock', [{ kind: 'static', effect: { kind: 'skip', who: 'you', step: 'upkeep' } } as never]),
      Spring: rec('Spring', [{ kind: 'triggered', event: { on: 'untaps', what: { quantifier: 'this' } }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] } as never]),
    });
    g.put(0, 'Lock', 'Spring');
    const spring = g.field('Spring', 0)[0];
    g.t = apply(g.t, { type: 'tap', seat: 0, iids: [spring], tapped: true } as never);
    g.act({ kind: 'start' });
    const life = g.t.players[0].life;
    toTurn(g, 1);
    toTurn(g, 0);
    settle(g);
    expect(g.t.cards[spring].tapped).toBe(false);
    expect(g.snap.held ?? []).toEqual([]);
    expect(g.t.players[0].life).toBe(life + 1);
  });
});

describe('turn-08: another player acting shortens End turn (733.2b-c, 117.3b)', () => {
  const C = {
    Zap: ['Instant', 'Zap deals 3 damage to any target.'] as [string, string],
    Ping: ['Instant', 'Ping deals 1 damage to any target.'] as [string, string],
  };

  for (const flow of [undefined, 'auto'] as const) {
    it(`turn-08 (${flow ?? 'no auto-pass'}): after seat 1 casts a spell during seat 0's "End turn", seat 0 gets priority again once it resolves`, () => {
      const g = table(C, [['Ping'], ['Zap']]);
      g.act({ kind: 'start', ...(flow ? { flow } : {}) });
      g.act({ kind: 'hold', seat: 1, on: true }); // seat 1 wants to act in seat 0's turn
      g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
      expect(g.t.activeSeat).toBe(0);
      expect(g.snap.stack.priority).toBe(1);
      const step = g.t.step;
      cast(g, 'Zap', 1, [{ seat: 1 }]); // aimed at seat 1 itself: nothing targets seat 0
      g.act({ kind: 'pass', seat: 1 });
      if (g.snap.stack.items.length && g.snap.stack.priority === 0) g.act({ kind: 'pass', seat: 0 });
      // 117.3b: Zap resolved; seat 0 (who holds an instant) has priority in the same step.
      expect(g.snap.stack.items.length).toBe(0);
      expect([g.t.activeSeat, g.t.step, g.snap.stack.priority]).toEqual([0, step, 0]);
    });
  }
});

describe('turn-00: conforming checks (judge 1)', () => {
  const CARDS = {
    Watcher: ['Enchantment', 'At the beginning of each upkeep, you gain 1 life.'] as [string, string],
    Growth: ['Instant', 'Target creature gets +3/+3 until end of turn.'] as [string, string],
    Zap: ['Instant', 'Zap deals 3 damage to any target.'] as [string, string],
    Ping: ['Instant', 'Ping deals 1 damage to any target.'] as [string, string],
    Blink: ['Instant', "Exile target creature. Return it to the battlefield under its owner's control at the beginning of the next end step."] as [string, string, undefined, number],
    Sifter: ['Enchantment', 'Whenever you discard a card, you gain 1 life.'] as [string, string],
  };

  const stackSeats = (g: LiveTable) => g.snap.stack.items.map((i) => i.controller);

  describe('turn: conforming', () => {
    it('101.4 / 603.3b: four upkeep triggers of four players, seat 1 active: APNAP, last non-active on top', () => {
      const g = table(CARDS, [['Watcher'], ['Watcher'], ['Watcher'], ['Watcher']]);
      for (const s of [0, 1, 2, 3]) g.put(s, 'Watcher');
      g.act({ kind: 'start' });
      // to seat 1's upkeep
      for (let i = 0; i < 60 && !(g.t.activeSeat === 1 && g.snap.stack.items.length); i++) {
        if (g.snap.stack.items.length) { g.act({ kind: 'pass', seat: g.snap.stack.priority! }); continue; }
        g.act({ kind: 'advance', seat: g.t.activeSeat, until: 'next_turn' });
      }
      expect(g.t.step).toBe('upkeep');
      expect(stackSeats(g)).toEqual([1, 2, 3, 0]);
      expect(g.snap.stack.priority).toBe(1);
    });

    it('117.3c / 117.3b / 117.4: caster keeps priority; after a resolution the active player gets it; passes must be in succession', () => {
      const g = table(CARDS, [['Zap'], ['Zap']]);
      g.act({ kind: 'start' });
      cast(g, 'Zap', 0, [{ seat: 1 }]);
      expect(g.snap.stack.priority).toBe(0); // 117.3c
      g.act({ kind: 'pass', seat: 0 });
      expect(g.snap.stack.priority).toBe(1);
      cast(g, 'Zap', 1, [{ seat: 0 }]);
      expect(g.snap.stack.priority).toBe(1); // 117.3c
      g.act({ kind: 'pass', seat: 1 });
      expect(g.snap.stack.items.length).toBe(2); // seat 0 had passed before seat 1 acted: not in succession
      g.act({ kind: 'pass', seat: 0 });
      expect(g.snap.stack.items.length).toBe(1);
      expect(g.snap.stack.priority).toBe(0); // 117.3b: active player after resolution
      g.act({ kind: 'pass', seat: 0 });
      expect(g.snap.stack.items.length).toBe(1);
      expect(g.snap.stack.priority).toBe(1);
    });

    it('106.4 / 500.4: mana floating in the first main phase is gone in beginning of combat', () => {
      const g = table(CARDS, [['Forest'], []]);
      g.put(0, 'Forest');
      g.act({ kind: 'start' });
      g.act({ kind: 'activate', seat: 0, iid: g.field('Forest')[0], index: 0 });
      expect(g.snap.pool?.['0']).toEqual({ G: 1 });
      toStep(g, 'beginning_of_combat');
      expect(Object.values(g.snap.pool?.['0'] ?? {}).reduce((a, b) => a + (b ?? 0), 0)).toBe(0);
    });

    it('514.2: damage wears off and "until end of turn" ends at once: a pumped creature with damage survives cleanup', () => {
      const g = table(CARDS, [['Bear', 'Growth', 'Zap'], []]);
      g.put(0, 'Bear');
      g.act({ kind: 'start' });
      const bear = g.field('Bear')[0];
      cast(g, 'Growth', 0, [bear]); settle(g);
      cast(g, 'Zap', 0, [bear]); settle(g);
      expect(g.t.players[0].zones.battlefield).toContain(bear);
      toTurn(g, 1);
      expect(g.t.players[0].zones.battlefield).toContain(bear);
      expect(g.snap.overlay.damage[bear] ?? 0).toBe(0);
    });

    it('514.1 / 514.3a: discard triggers in cleanup give priority; damage dealt then wears off in the second cleanup', () => {
      const hand = ['Sifter', 'Ping', 'Ogre', 'Bear', 'Elf', 'Relic', 'Murder', 'Wrath', 'Shock', 'Growth'];
      const g = table(CARDS, [hand, []]);
      g.put(0, 'Sifter', 'Ogre');
      g.act({ kind: 'start' });
      const ogre = g.field('Ogre')[0];
      const life0 = g.t.players[0].life;
      // hand: 8 cards (Ping, Bear, Elf, Relic, Murder, Wrath, Shock, Growth)
      toStep(g, 'end');
      g.act({ kind: 'pass', seat: 0 }); // step by step (not "End turn")
      // the discard question
      expect(g.snap.pending?.kind).toBe('step');
      const ping = g.hand('Ping');
      const other = g.t.players[0].zones.hand.find((x) => x !== ping)!;
      g.act({ kind: 'answer', seat: 0, answer: [other] as never });
      // the discard trigger is on the stack, in the cleanup step, the active player has priority
      expect(g.t.step).toBe('cleanup');
      expect(g.snap.stack.items.map((i) => i.source.name)).toEqual(['Sifter']);
      settle(g);
      expect(g.t.players[0].life).toBe(life0 + 1);
      expect(g.t.step).toBe('cleanup');
      expect(g.snap.stack.priority).toBe(0);
      cast(g, 'Ping', 0, [ogre]); settle(g);
      expect(g.snap.overlay.damage[ogre]).toBe(1);
      g.act({ kind: 'pass', seat: 0 });
      for (let i = 0; i < 5 && g.t.activeSeat === 0; i++) if (g.snap.stack.priority !== null) g.act({ kind: 'pass', seat: g.snap.stack.priority });
      expect(g.t.activeSeat).toBe(1);
      expect(g.snap.overlay.damage[ogre] ?? 0).toBe(0);
    });

    it('513.2: a "next end step" delayed trigger made during the end step waits for the next turn\'s end step', () => {
      const g = table(CARDS, [['Bear', 'Blink'], []]);
      g.put(0, 'Bear');
      g.act({ kind: 'start' });
      const bear = g.field('Bear')[0];
      toStep(g, 'end');
      cast(g, 'Blink', 0, [bear]); settle(g);
      expect(g.field('Bear').length).toBe(0);
      // (nobody could act: the turn went on to seat 1's turn by itself)
      expect([g.t.turn, g.t.activeSeat]).toEqual([2, 1]);
      expect(g.field('Bear').length).toBe(0);
      toStep(g, 'end');
      settle(g);
      expect(g.field('Bear').length).toBe(1);
    });
  });
});

describe('turn-00b: conforming checks (judge 1)', () => {
  const C = {
    Threaten: ['Sorcery', 'Gain control of target creature until end of turn. Untap that creature. It gains haste until end of turn.'] as [string, string],
    Daunt: ['Instant', "Target creature can't block this turn."] as [string, string],
    Watcher: ['Enchantment', 'At the beginning of each upkeep, you gain 1 life.'] as [string, string],
    Twice: ['Enchantment', 'At the beginning of each upkeep, you lose 1 life.'] as [string, string],
  };

  describe('turn: more probes', () => {
    it('514.2: "gain control until end of turn" ends in the cleanup step', () => {
      const g = table(C, [['Threaten'], ['Ogre']]);
      g.put(1, 'Ogre');
      g.act({ kind: 'start' });
      const ogre = g.field('Ogre', 1)[0];
      cast(g, 'Threaten', 0, [ogre]); settle(g);
      expect(g.t.cards[ogre].controller).toBe(0);
      toStep(g, 'end');
      expect(g.t.cards[ogre].controller).toBe(0);
      toTurn(g, 1);
      expect(g.t.cards[ogre].controller).toBe(1);
    });

    it('514.2: "can\'t block this turn" is over next turn', () => {
      const g = table(C, [['Daunt', 'Bear'], ['Ogre']]);
      g.put(1, 'Ogre');
      g.act({ kind: 'start' });
      const ogre = g.field('Ogre', 1)[0];
      cast(g, 'Daunt', 0, [ogre]); settle(g);
      const json = () => JSON.stringify(g.snap.overlay.effects ?? []);
      expect(json()).toContain(ogre);
      toTurn(g, 1);
      expect(json()).not.toContain(ogre);
    });

    it('603.3b: two players with two triggers each: the active player orders first, theirs go on the stack first', () => {
      const g = table(C, [['Watcher', 'Twice'], ['Watcher', 'Twice'], []]);
      g.put(0, 'Watcher', 'Twice'); g.put(1, 'Watcher', 'Twice');
      g.act({ kind: 'start' });
      const asked: number[] = [];
      for (let i = 0; i < 60 && !(g.t.activeSeat === 1 && g.t.step === 'upkeep' && g.snap.stack.items.length); i++) {
        if (g.snap.pending) { asked.push(g.snap.pending.seat); const q = g.question!; g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: (q.kind === 'order_items' ? q.items.map((x) => x.id) : q.kind === 'choose_objects' ? q.among.slice(0, q.min) : true) as never }); continue; }
        if (g.snap.stack.items.length) { g.act({ kind: 'pass', seat: g.snap.stack.priority! }); continue; }
        g.act({ kind: 'advance', seat: g.t.activeSeat, until: 'next_turn' });
      }
      expect(g.snap.stack.items.map((i) => i.controller)).toEqual([1, 1, 2 /* none */, 0, 0].filter((x) => x !== 2));
    });
  });
});

describe('turn-00c: conforming checks (judge 1)', () => {
  const CARDS: Record<string, CardSpec> = {
    Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
    Knight: ['Creature — Knight', 'First strike', ['2', '2']],
    Duelist: ['Creature — Human', 'Double strike', ['3', '3']],
    Bear: ['Creature — Bear', '', ['2', '2']],
    Quick: ['Instant', 'Target creature gains first strike until end of turn.'],
  };

  it('510.4: a creature given first strike after the first-strike damage step still deals its damage in the regular step; double strike deals twice', () => {
    const g = new LiveTable(CARDS, [['Knight', 'Duelist', 'Bear', 'Quick'], []]);
    g.put(0, 'Knight', 'Duelist', 'Bear');
    g.act({ kind: 'start' });
    g.act({ kind: 'hold', seat: 0, on: true, mode: 'all' });
    const steps: string[] = [];
    let cast = false;
    for (let i = 0; i < 60 && g.t.step !== 'main2'; i++) {
      const q = g.question;
      if (g.snap.pending) { g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: (q?.kind === 'choose_objects' ? (q.text.includes('attack') ? q.among : q.among.slice(0, q.min)) : q?.kind === 'divide' ? q.preset : 0) as never }); continue; }
      steps.push(`${g.t.step}:${g.t.players[1].life}`);
      if (!cast && g.t.step === 'combat_damage' && g.t.players[1].life < 40 && g.snap.stack.priority === 0) {
        cast = true;
        g.act({ kind: 'cast', seat: 0, iid: g.hand('Quick'), targets: { t0: [{ iid: g.field('Bear')[0] }] }, pay: { self: true } });
        if (g.snap.pending) g.act({ kind: 'answer', seat: 0, answer: [g.field('Bear')[0]] as never });
        continue;
      }
      g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0, keep: true });
    }
    expect(cast).toBe(true);
    expect(g.t.players[1].life).toBe(40 - 2 - 3 - 3 - 2);
  });
});
