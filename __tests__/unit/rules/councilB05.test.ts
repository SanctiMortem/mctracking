/**
 * Rules council, block B05 (combat, 506-510, and attacking several players, 802): what the
 * author's scenes got wrong, each pinned here on the phone path with made-up cards.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { type CardSpec, type LiveTable, type Q, kw, life, nameOf, rec, setup, spell, table } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Drake: ['Creature — Drake', '', ['5', '5'], 6],
  Walker: ['Legendary Planeswalker — Test', ''],
  Seize: ['Instant', 'Gain control of target creature until end of turn.'],
  Usurp: ['Instant', 'Gain control of target planeswalker.'],
  Petrify: ['Instant', ''],
  Recall: ['Instant', ''],
  Scout: ['Creature — Scout', '', ['1', '1']],
  Sentry: ['Creature — Wall', '', ['0', '3']],
  Toll: ['Enchantment', "Creatures can't attack you unless their controller pays {2} for each creature they control that's attacking you."],
  'Wide Toll': ['Enchantment', "Creatures can't attack you or planeswalkers you control unless their controller pays {2} for each of those creatures."],
  Rampart: ['Creature — Wall', '', ['0', '9']],
  Thorns: ['Creature — Wall', 'Whenever this creature blocks a creature, you gain 1 life.', ['0', '9']],
  Banner: ['Enchantment', ''],
  Ambush: ['Instant', ''],
  Herald: ['Creature — Knight', '', ['3', '3']],
  Boar: ['Creature — Boar', '', ['3', '3']],
  Cap: ['Enchantment', ''],
  Berserk: ['Creature — Berserker', '', ['3', '3']],
  'Bait A': ['Creature — Boar', '', ['2', '2']],
  'Bait B': ['Creature — Boar', '', ['2', '2']],
  Giant: ['Creature — Giant', '', ['1', '7']],
  Fencer: ['Creature — Knight', '', ['2', '2']],
  Growth: ['Instant', 'Target creature gets +3/+3 until end of turn.'],
  Arbiter: ['Artifact Creature — Sphinx', 'No more than one creature can attack each combat.\nNo more than one creature can block each combat.', ['1', '5']],
  Canopy: ['Enchantment', "Creatures with flying can't attack you or planeswalkers you control."],
  Hawk: ['Creature — Bird', 'Flying', ['1', '1']],
  Zealot: ['Creature — Berserker', 'Zealot attacks each combat if able.', ['3', '3']],
  Lure: ['Creature — Beast', 'Lure must be blocked if able.', ['1', '1']],
  Veteran: ['Creature — Soldier', '', ['2', '2']],
  Tithe: ['Enchantment', ''],
};
const RECORDS: Record<string, CardBehaviour> = {
  Petrify: spell('Petrify', [{ kind: 'becomes', what: { quantifier: 'target', types: ['creature'] }, setTypes: ['artifact'], duration: 'end_of_turn' }]),
  Recall: spell('Recall', [{ kind: 'remove_from_combat', what: { quantifier: 'target', types: ['creature'] } }]),
  // "Whenever you attack a player, you gain 1 life" (once for each player attacked).
  Scout: rec('Scout', [{ kind: 'triggered', event: { on: 'attack_declared', who: 'you', perPlayerAttacked: true }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]),
  // "Whenever a creature attacks you, you gain 1 life."
  Sentry: rec('Sentry', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'a', types: ['creature'], attackingWhom: 'you' } as never }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]),
  // "Whenever this creature blocks, you gain 1 life."
  Rampart: rec('Rampart', [{ kind: 'triggered', event: { on: 'blocks', what: { quantifier: 'this' } }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]),
  // "Creatures you control can block any number of creatures."
  Banner: rec('Banner', [{ kind: 'static', effect: { kind: 'extra_block', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, amount: 'any' } }]),
  Ambush: spell('Ambush', [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Wolf', power: '2', toughness: '2', types: ['creature', 'Wolf'], tapped: true, attacking: true, attackTarget: 'chosen' } }]),
  // "Whenever this attacks, create two 1/1 Soldier tokens that are tapped and attacking."
  Herald: rec('Herald', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'this' } }, effects: [{ kind: 'create_token', who: 'you', amount: 2, token: { name: 'Soldier', power: '1', toughness: '1', types: ['creature', 'Soldier'], tapped: true, attacking: true, attackTarget: 'chosen' } }] }]),
  // "Whenever this attacks, you may put a creature card from your hand onto the battlefield tapped and attacking."
  Boar: rec('Boar', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'this' } }, effects: [{ kind: 'move', what: { quantifier: 'a', noun: 'card', types: ['creature'], zone: 'hand', controller: 'you' }, from: 'hand', to: 'battlefield', tapped: true, attacking: 'chosen', optional: true }] }]),
  // "No more than one creature can attack you each combat."
  Cap: rec('Cap', [{ kind: 'static', effect: { kind: 'cant', action: 'attack_you', limit: 1 } }]),
  Berserk: rec('Berserk', [{ kind: 'static', effect: { kind: 'must', what: { quantifier: 'this' }, action: 'attack' } }]),
  'Bait A': rec('Bait A', [{ kind: 'static', effect: { kind: 'must', what: { quantifier: 'this' }, action: 'be_blocked' } }]),
  'Bait B': rec('Bait B', [{ kind: 'static', effect: { kind: 'must', what: { quantifier: 'this' }, action: 'be_blocked' } }]),
  // "This creature can block an additional creature each combat."
  Giant: rec('Giant', [{ kind: 'static', effect: { kind: 'extra_block', what: { quantifier: 'this' }, amount: 1 } }]),
  Fencer: rec('Fencer', [kw('first strike')]),
  Veteran: rec('Veteran', [kw('banding')]),
  // "Creatures can't block unless their controller pays {1} for each."
  Tithe: rec('Tithe', [{ kind: 'static', effect: { kind: 'cant', what: { quantifier: 'each', types: ['creature'] }, action: 'block', unless: { who: 'its_controller', costs: [{ kind: 'mana', mana: '{1}' }] } } }]),
};

type Answer = (q: Q, g: LiveTable) => unknown;
/** Answer questions with `answer` (undefined: nobody / the first option) and pass priority, until `stop`. */
function run(g: LiveTable, answer: Answer, stop: (g: LiveTable) => boolean, asked: string[] = []) {
  for (let i = 0; i < 60; i++) {
    if (stop(g)) return g;
    const s = g.snap;
    if (s.pending) {
      const q = g.question!;
      asked.push(`${s.pending.seat}: ${q.text}`);
      let a = answer(q, g);
      if (a === undefined) a = q.kind === 'choose_objects' ? [] : q.kind === 'choose_option' ? 0 : q.kind === 'divide' ? q.preset : true;
      g.act({ kind: 'answer', seat: s.pending.seat, answer: a as never });
      continue;
    }
    if (s.stack.priority === null) throw new Error(`nobody has priority in ${g.t.step}`);
    g.act({ kind: 'pass', seat: s.stack.priority });
  }
  throw new Error(`did not get there: ${g.t.step} ${g.snap.pending?.text ?? ''}`);
}
const at = (step: string) => (g: LiveTable) => g.t.step === step && !g.snap.pending;
const named = (g: LiveTable, q: Q, ...names: string[]) => (q.kind === 'choose_objects' ? q.among.filter((i) => names.includes(nameOf(g, i))) : []);
/** Attack with these creatures (each at the option matching `whom`, when asked), block with those. */
const fight = (attackers: string[], blockers: string[] = [], whom: RegExp = /./): Answer => (q, g) => {
  if (/attack.* with which/.test(q.text)) return named(g, q, ...attackers);
  if (q.kind === 'choose_option' && /attacks? whom/.test(q.text)) return Math.max(0, q.options.findIndex((o) => whom.test(o)));
  if (/block with which/.test(q.text)) return named(g, q, ...blockers);
  if (q.kind === 'choose_objects' && /blocks which attackers/.test(q.text)) return q.among;
  return undefined;
};
/** Cast an instant from hand ("I paid myself"), aimed at the named permanent, and let it resolve. */
function fire(g: LiveTable, seat: number, name: string, target: string) {
  for (let k = 0; k < 4 && g.snap.stack.priority !== seat; k++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  g.act({ kind: 'cast', seat, iid: g.hand(name, seat), pay: { self: true } });
  // (Once it has resolved the step may carry on by itself: a combat question is left for the test.)
  for (let i = 0; i < 12 && (g.snap.pending ? !/block with|attack|Combat damage|divide/.test(g.snap.pending.text) : g.snap.stack.items.length > 0); i++) {
    const s = g.snap;
    if (s.pending) g.act({ kind: 'answer', seat: s.pending.seat, answer: (g.question!.kind === 'choose_objects' ? g.question!.among.filter((x) => nameOf(g, x) === target).slice(0, 1) : true) as never });
    else g.act({ kind: 'pass', seat: s.stack.priority! });
  }
  return g;
}
const combat = (g: LiveTable) => g.snap.overlay.combat;
const loyalty = (g: LiveTable, seat = 1) => g.t.cards[g.t.players.flatMap((p) => p.zones.battlefield).find((i) => nameOf(g, i) === 'Walker')!]?.counters.loyalty ?? seat * 0;

describe('506.4: removed from combat', () => {
  const start = (hands: string[][], fields: string[][]) => {
    const g = table(CARDS, hands.map((h, i) => [...h, ...fields[i]]), RECORDS);
    fields.forEach((f, seat) => g.put(seat, ...f));
    g.act({ kind: 'start' });
    const w = g.field('Walker', 1)[0];
    if (w) setup(g, { type: 'counter', seat: 1, iid: w, kind: 'loyalty', delta: 4 });
    return g;
  };

  it('an attacker whose controller changes stops attacking and deals no damage', () => {
    const g = start([[], ['Seize']], [['Bear'], ['Forest']]);
    run(g, fight(['Bear']), at('declare_attackers'));
    expect(combat(g)?.attackers.map((a) => nameOf(g, a.iid))).toEqual(['Bear']);
    fire(g, 1, 'Seize', 'Bear');
    expect(combat(g)?.attackers ?? []).toEqual([]);
    run(g, fight([]), at('main2'));
    expect(life(g)).toEqual([40, 40]);
  });

  it('a blocker whose controller changes stops blocking: the attacker stays blocked, and neither is dealt damage', () => {
    const g = start([['Seize'], []], [['Bear', 'Forest'], ['Drake']]);
    run(g, fight(['Bear'], ['Drake']), at('declare_blockers'));
    fire(g, 0, 'Seize', 'Drake');
    // Nobody deals combat damage: no "Combat damage: none" question (playtest dec22).
    expect(g.question?.text ?? '').not.toMatch(/^Combat damage/);
    run(g, fight([]), at('main2'));
    expect(g.field('Bear').length).toBe(1);
    expect(life(g)).toEqual([40, 40]);
  });

  it('506.4c: a planeswalker that changes controller stops being attacked; its old controller may still block, and unblocked it is dealt nothing', () => {
    const asked: string[] = [];
    const g = start([['Usurp'], []], [['Bear', 'Forest'], ['Walker', 'Ogre']]);
    run(g, fight(['Bear'], [], /Walker/), at('declare_attackers'));
    expect(combat(g)?.attackers[0].planeswalker).toBe(g.field('Walker', 1)[0]);
    fire(g, 0, 'Usurp', 'Walker');
    run(g, fight([]), at('main2'), asked);
    expect(asked.some((t) => /^1: Ana: block with which/.test(t))).toBe(true);
    expect(loyalty(g)).toBe(4);
    expect(life(g)).toEqual([40, 40]);
  });

  it('506.4c: the creature that attacked that planeswalker can still be blocked and fought', () => {
    const g = start([['Usurp'], []], [['Bear', 'Forest'], ['Walker', 'Ogre']]);
    run(g, fight(['Bear'], [], /Walker/), at('declare_attackers'));
    fire(g, 0, 'Usurp', 'Walker');
    run(g, fight([], ['Ogre']), at('main2'));
    expect(g.field('Bear')).toEqual([]);
    expect(loyalty(g)).toBe(4);
  });

  it('an attacker that stops being a creature is removed from combat', () => {
    const g = start([[], ['Petrify']], [['Bear'], ['Forest', 'Ogre']]);
    run(g, fight(['Bear'], ['Ogre']), at('declare_blockers'));
    fire(g, 1, 'Petrify', 'Bear');
    expect(combat(g)?.attackers ?? []).toEqual([]);
    run(g, fight([]), at('main2'));
    expect(g.field('Bear').length).toBe(1);
    expect(life(g)).toEqual([40, 40]);
  });

  it('510.1d: an attacker removed from combat by an effect is not dealt damage by the creature that was blocking it', () => {
    const g = start([['Recall'], []], [['Bear', 'Forest'], ['Ogre']]);
    run(g, fight(['Bear'], ['Ogre']), at('declare_blockers'));
    fire(g, 0, 'Recall', 'Bear');
    expect(combat(g)?.attackers ?? []).toEqual([]);
    run(g, fight([]), at('main2'));
    expect(g.field('Bear').length).toBe(1);
    expect(g.field('Ogre', 1).length).toBe(1);
  });
});

describe('802.4: defending players declare blockers in turn order', () => {
  it('the next player in turn order is asked first, whatever the order the attackers were declared in', () => {
    const asked: string[] = [];
    const g = table(CARDS, [['Bear', 'Ogre'], ['Elf'], ['Elf']], RECORDS);
    g.put(0, 'Bear', 'Ogre').put(1, 'Elf').put(2, 'Elf');
    g.act({ kind: 'start' });
    // The Bear, declared first, attacks Cara (seat 2); the Ogre attacks Ana (seat 1).
    run(g, (q, t) => {
      if (/attack.* with which/.test(q.text)) return named(t, q, 'Bear', 'Ogre');
      if (q.kind === 'choose_option' && /attack whom/.test(q.text)) return q.options.indexOf('Split them up');
      if (q.kind === 'choose_option' && /attacks whom/.test(q.text)) return q.options.findIndex((o) => (/Bear attacks/.test(q.text) ? /^Cara/ : /^Ana/).test(o));
      return undefined;
    }, at('main2'), asked);
    expect(g.snap.overlay.lastCombat?.attackers.map((a) => a.defender)).toEqual([2, 1]);
    expect(asked.filter((t) => /block with which/.test(t)).map((t) => t[0])).toEqual(['1', '2']);
    expect(life(g)).toEqual([40, 36, 38]);
  });
});

/** A table with these hands and battlefields, started, the Walker (if any) at loyalty 4. */
function begin(hands: string[][], fields: string[][]) {
  const g = table(CARDS, hands.map((h, i) => [...h, ...fields[i]]), RECORDS);
  fields.forEach((f, seat) => g.put(seat, ...f));
  g.act({ kind: 'start' });
  for (const p of g.t.players) for (const w of g.field('Walker', p.seat)) setup(g, { type: 'counter', seat: p.seat, iid: w, kind: 'loyalty', delta: 4 });
  return g;
}

describe('508.3: attacking a player is not attacking that player\'s planeswalker', () => {
  it('"whenever you attack a player" and "whenever a creature attacks you" stay silent when only the planeswalker is attacked', () => {
    const g = begin([[], []], [['Scout', 'Bear'], ['Walker', 'Sentry']]);
    run(g, fight(['Bear'], [], /Walker/), at('main2'));
    expect(life(g)).toEqual([40, 40]);
    expect(loyalty(g)).toBe(2);
  });

  it('they trigger when the player is attacked', () => {
    const g = begin([[], []], [['Scout', 'Bear'], ['Walker', 'Sentry']]);
    run(g, fight(['Bear'], [], /^Ana/), at('main2'));
    expect(life(g)).toEqual([41, 39]);
  });

  it('"creatures can\'t attack you unless …" charges nothing for an attack on the planeswalker (506.2)', () => {
    const asked: string[] = [];
    const g = begin([[], []], [['Bear'], ['Walker', 'Toll']]);
    run(g, fight(['Bear'], [], /Walker/), at('main2'), asked);
    expect(asked.filter((t) => /pay/i.test(t))).toEqual([]);
    expect(loyalty(g)).toBe(2);
  });

  it('… and still charges for an attack on the player', () => {
    const asked: string[] = [];
    const g = begin([[], []], [['Bear'], ['Walker', 'Toll']]);
    run(g, fight(['Bear'], [], /^Ana/), at('main2'), asked);
    expect(asked.filter((t) => /pay \{2\} for Bear to attack Ana/.test(t)).length).toBe(1);
  });

  it('"… you or planeswalkers you control unless …" charges for the planeswalker too', () => {
    const asked: string[] = [];
    const g = begin([[], []], [['Bear'], ['Walker', 'Wide Toll']]);
    run(g, fight(['Bear'], [], /Walker/), at('main2'), asked);
    expect(asked.filter((t) => /pay \{2\} for Bear to attack Walker/.test(t)).length).toBe(1);
  });
});

describe('509.3a-b: "blocks" once for the creature, "blocks a creature" once for each attacker', () => {
  it('a creature blocking three attackers triggers "whenever this blocks" once', () => {
    const g = begin([[], []], [['Bear', 'Elf', 'Ogre'], ['Rampart', 'Banner']]);
    run(g, fight(['Bear', 'Elf', 'Ogre'], ['Rampart']), at('main2'));
    expect(g.snap.overlay.lastCombat?.attackers.every((a) => a.blocked)).toBe(true);
    expect(life(g)).toEqual([40, 41]);
  });

  it('"whenever this blocks a creature" (read from its text) triggers for each of the three', () => {
    const g = begin([[], []], [['Bear', 'Elf', 'Ogre'], ['Thorns', 'Banner']]);
    run(g, fight(['Bear', 'Elf', 'Ogre'], ['Thorns']), at('main2'));
    expect(life(g)).toEqual([40, 43]);
  });
});

describe('506.3b, 508.4: put onto the battlefield attacking', () => {
  it('506.3b: a token made "attacking" by a player who is not the attacking player just enters: it attacks nobody', () => {
    const asked: string[] = [];
    const g = begin([[], ['Ambush'], []], [['Bear'], ['Forest'], []]);
    run(g, fight(['Bear'], [], /^Ana/), at('declare_attackers'));
    fire(g, 1, 'Ambush', '');
    run(g, fight([]), at('main2'), asked);
    expect(g.field('Wolf', 1).length).toBe(1);
    expect(asked.filter((t) => /enters attacking/.test(t))).toEqual([]);
    expect(life(g)).toEqual([40, 38, 40]);
  });

  it('508.4: each token is sent where its controller chooses, a planeswalker included', () => {
    const asked: string[] = [];
    const g = begin([[], [], []], [['Herald'], ['Walker'], []]);
    run(g, (q, t) => {
      if (/attack.* with which/.test(q.text)) return named(t, q, 'Herald');
      if (q.kind === 'choose_option' && /attacks whom/.test(q.text)) return q.options.findIndex((o) => /^Ana/.test(o));
      // The first token at the planeswalker, then "choose for each", the second at Cara.
      if (q.kind === 'choose_objects' && /tokens? enters? attacking/.test(q.text)) return /token 2 of 2/.test(q.text) ? ['p2'] : t.field('Walker', 1);
      if (q.kind === 'choose_option' && /all attack the same/.test(q.text)) return 1;
      return undefined;
    }, at('main2'), asked);
    expect(asked.filter((x) => /enters? attacking/.test(x)).length).toBe(2);
    expect(life(g)).toEqual([40, 37, 39]);
    expect(loyalty(g)).toBe(3);
  });

  it('508.4: one answer still sends all the tokens the same way', () => {
    const g = begin([[], [], []], [['Herald'], ['Walker'], []]);
    run(g, (q, t) => {
      if (/attack.* with which/.test(q.text)) return named(t, q, 'Herald');
      if (q.kind === 'choose_option' && /attacks whom/.test(q.text)) return q.options.findIndex((o) => /^Ana/.test(o));
      if (q.kind === 'choose_objects' && /tokens? enters? attacking/.test(q.text)) return ['p2'];
      return undefined;
    }, at('main2'));
    expect(life(g)).toEqual([40, 37, 38]);
  });

  it('508.4: a creature card put onto the battlefield attacking may be sent at a planeswalker', () => {
    const g = begin([['Bear'], [], []], [['Boar'], ['Walker'], []]);
    run(g, (q, t) => {
      if (/attack.* with which/.test(q.text)) return named(t, q, 'Boar');
      if (q.kind === 'choose_option' && /attacks whom/.test(q.text)) return q.options.findIndex((o) => /^Cara/.test(o));
      if (q.kind === 'choose_objects' && /it enters attacking/.test(q.text)) { expect(q.among).toContain(t.field('Walker', 1)[0]); return t.field('Walker', 1); }
      if (q.kind === 'choose_objects') return q.among.slice(0, 1);
      return undefined;
    }, at('main2'));
    expect(life(g)).toEqual([40, 40, 37]);
    expect(loyalty(g)).toBe(2);
  });
});

describe('508.1d, 509.1c: as many requirements as the restrictions allow', () => {
  it('508.1d: under "no more than one creature can attack you", the creature that must attack is the one that attacks', () => {
    const asked: string[] = [];
    const g = begin([[], []], [['Berserk', 'Bear'], ['Cap']]);
    let tries = 0;
    run(g, (q, t) => {
      // The Bear alone first (not allowed: the Berserk could attack in its place), then the Berserk alone.
      if (/attack.* with which/.test(q.text)) return named(t, q, tries++ ? 'Berserk' : 'Bear');
      return undefined;
    }, at('main2'), asked);
    expect(asked.filter((x) => /attack.* with which/.test(x)).length).toBe(2);
    expect(asked[1]).toMatch(/Not allowed: Berserk attacks each combat if able/);
    expect(g.snap.overlay.lastCombat?.attackers.map((a) => nameOf(g, a.iid))).toEqual(['Berserk']);
    expect(life(g)).toEqual([40, 37]);
  });

  it('508.1d: insisting on the other creature three times, the engine sets the attack right: the one that must attack', () => {
    const g = begin([[], []], [['Bear', 'Berserk'], ['Cap']]);
    run(g, (q, t) => (/attack.* with which/.test(q.text) ? named(t, q, 'Bear') : undefined), at('main2'));
    expect(g.snap.overlay.lastCombat?.attackers.map((a) => nameOf(g, a.iid))).toEqual(['Berserk']);
    expect(life(g)).toEqual([40, 37]);
  });

  it('508.1d: without the cap both may attack, and with no requirement the cap alone decides', () => {
    const g = begin([[], []], [['Bear', 'Ogre'], ['Cap']]);
    run(g, (q, t) => (/attack.* with which/.test(q.text) ? named(t, q, 'Ogre') : undefined), at('main2'));
    expect(life(g)).toEqual([40, 36]);
  });

  it('509.1c: a creature that can block two attackers that must each be blocked has to block both', () => {
    const asked: string[] = [];
    const g = begin([[], []], [['Bait A', 'Bait B'], ['Giant']]);
    let tries = 0;
    run(g, (q, t) => {
      if (/attack.* with which/.test(q.text)) return named(t, q, 'Bait A', 'Bait B');
      if (/block with which/.test(q.text)) return named(t, q, 'Giant');
      // One of the two first (not allowed), then both.
      if (q.kind === 'choose_objects' && /blocks which attackers/.test(q.text)) return tries++ ? q.among : q.among.slice(0, 1);
      return undefined;
    }, at('main2'), asked);
    expect(asked.filter((x) => /Not allowed: Bait [AB] must be blocked if able/.test(x)).length).toBe(1);
    expect(g.snap.overlay.lastCombat?.attackers.map((a) => a.blocked)).toEqual([true, true]);
    expect(life(g)).toEqual([40, 40]);
  });
});

describe('510.3, 510.4, 511.1: priority after combat damage and at end of combat', () => {
  /** Answer the combat questions only; stop at the first priority somebody really holds. */
  const toStop = (g: LiveTable, answer: Answer) => { for (let i = 0; i < 20 && g.snap.pending; i++) { const q = g.question!; let a = answer(q, g); if (a === undefined) a = q.kind === 'choose_objects' ? [] : 0; g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a as never }); } return g; };

  it('510.4: between first-strike and regular damage the attacking player, holding a trick, gets priority and can use it', () => {
    const g = begin([['Growth'], []], [['Fencer', 'Forest'], ['Ogre']]);
    run(g, fight(['Fencer'], ['Ogre']), (t) => t.t.step === 'combat_damage' && !t.snap.pending);
    expect(g.snap.overlay.combat?.damageSteps).toBe(1);
    expect(g.snap.stack.priority).toBe(0);
    fire(g, 0, 'Growth', 'Fencer');
    run(g, fight([]), at('main2'));
    // The Fencer, 5/5 by then, survives the Ogre's 4.
    expect(g.field('Fencer').length).toBe(1);
  });

  it('with nothing anybody could do, combat still runs from blocks to the second main phase without a stop', () => {
    const g = begin([[], []], [['Fencer'], ['Ogre']]);
    run(g, fight(['Fencer']), (t) => !!t.snap.pending && /block with which/.test(t.snap.pending.text));
    toStop(g, fight([], ['Ogre']));
    expect(g.t.step).toBe('main2');
    expect(g.field('Fencer')).toEqual([]);
  });

  it('510.3: a raised hand gets its priority in the combat damage step, after the damage', () => {
    const g = begin([[], []], [['Bear'], ['Ogre']]);
    run(g, fight(['Bear']), (t) => !!t.snap.pending && /block with which/.test(t.snap.pending.text));
    // Raised while the blocks are being asked: her next priority is after blocks (509.2); raised again there, after damage.
    g.act({ kind: 'hold', seat: 1, on: true });
    toStop(g, fight([]));
    expect(g.t.step).toBe('declare_blockers');
    expect(g.snap.stack.priority).toBe(1);
    g.act({ kind: 'hold', seat: 1, on: true });
    g.act({ kind: 'pass', seat: 1 });
    expect(g.t.step).toBe('combat_damage');
    expect(g.snap.stack.priority).toBe(1);
    expect(life(g)).toEqual([40, 38]);
    // 511.1: raised again, it stops at end of combat too; then the turn goes on.
    g.act({ kind: 'hold', seat: 1, on: true });
    g.act({ kind: 'pass', seat: 1 });
    expect(g.t.step).toBe('end_of_combat');
    expect(g.snap.stack.priority).toBe(1);
    g.act({ kind: 'pass', seat: 1 });
    expect(g.t.step).toBe('main2');
    expect(g.snap.holds ?? []).toEqual([]);
  });
});

describe('508.1c-d, 509.1b-c: restrictions and requirements read from a card\'s text', () => {
  it('"no more than one creature can attack each combat": two attackers are refused, one is fine', () => {
    const asked: string[] = [];
    const g = begin([[], []], [['Bear', 'Ogre'], ['Arbiter']]);
    let tries = 0;
    run(g, (q, t) => (/attack.* with which/.test(q.text) ? (tries++ ? named(t, q, 'Ogre') : named(t, q, 'Bear', 'Ogre')) : undefined), at('main2'), asked);
    expect(asked[1]).toMatch(/Not allowed: No more than 1 creature can attack this combat \(Arbiter\)/);
    expect(life(g)).toEqual([40, 36]);
  });

  it('"no more than one creature can block each combat": a second blocker is refused', () => {
    const asked: string[] = [];
    const g = begin([[], []], [['Ogre', 'Arbiter'], ['Bear', 'Elf']]);
    let tries = 0;
    run(g, (q, t) => {
      if (/attack.* with which/.test(q.text)) return named(t, q, 'Ogre');
      if (/block with which/.test(q.text)) return tries++ ? named(t, q, 'Elf') : named(t, q, 'Bear', 'Elf');
      return undefined;
    }, at('main2'), asked);
    expect(asked.some((x) => /Not allowed: Ana can't block with more than 1 creature this combat \(Arbiter\)/.test(x))).toBe(true);
    expect(g.field('Bear', 1).length).toBe(1);
    expect(g.field('Elf', 1)).toEqual([]);
  });

  it('"creatures with flying can\'t attack you or planeswalkers you control": the flier is offered neither, the others both', () => {
    const asked: string[] = [];
    const g = begin([[], []], [['Hawk', 'Bear'], ['Canopy', 'Walker']]);
    run(g, (q, t) => {
      if (/attack.* with which/.test(q.text)) { expect(q.kind === 'choose_objects' && q.among.map((i) => nameOf(t, i))).toEqual(['Bear']); return named(t, q, 'Bear'); }
      if (q.kind === 'choose_option' && /attacks whom/.test(q.text)) { expect(q.options.length).toBe(2); return 1; }
      return undefined;
    }, at('main2'), asked);
    expect(loyalty(g)).toBe(2);
  });

  it('"attacks each combat if able": declaring nobody is refused', () => {
    const asked: string[] = [];
    const g = begin([[], []], [['Zealot'], []]);
    let tries = 0;
    run(g, (q, t) => (/attack.* with which/.test(q.text) ? (tries++ ? named(t, q, 'Zealot') : []) : undefined), at('main2'), asked);
    expect(asked[1]).toMatch(/Not allowed: Zealot attacks each combat if able/);
    expect(life(g)).toEqual([40, 37]);
  });

  it('"must be blocked if able": declaring no blocks is refused', () => {
    const asked: string[] = [];
    const g = begin([[], []], [['Lure'], ['Ogre']]);
    let tries = 0;
    run(g, (q, t) => {
      if (/attack.* with which/.test(q.text)) return named(t, q, 'Lure');
      if (/block with which/.test(q.text)) return tries++ ? named(t, q, 'Ogre') : [];
      return undefined;
    }, at('main2'), asked);
    expect(asked.some((x) => /Not allowed: Lure must be blocked if able/.test(x))).toBe(true);
    expect(g.field('Lure')).toEqual([]);
  });
});

describe('what the engine leaves to the players in combat, said in words', () => {
  it('702.22: a creature with banding attacks like any other, with a note that the band is handled by hand', () => {
    const g = begin([[], []], [['Veteran'], []]);
    run(g, fight(['Veteran']), at('main2'));
    expect(g.snap.notes.join('\n')).toMatch(/Veteran has banding, which the engine doesn't run \(702\.22\) — handle the band by hand/);
    expect(life(g)).toEqual([40, 38]);
  });

  it('509.1d: a cost to block is not asked: the note names the cost and says to pay it by hand', () => {
    const g = begin([[], []], [['Bear'], ['Elf', 'Tithe']]);
    run(g, fight(['Bear'], ['Elf']), at('main2'));
    expect(g.snap.notes.join('\n')).toMatch(/Tithe: Elf can't block unless \{1\} is paid — the engine doesn't ask for it \(509\.1d\): pay it by hand as it blocks, or don't block/);
  });
});
