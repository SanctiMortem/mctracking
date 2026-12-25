/**
 * The computer at instant speed (rules/ai/respond.ts) and the engine's stops for it (pass level 'computer'):
 * made-up cards with their records given directly, run through the real engine. The computer is seat 1, on the
 * other player's turn, unless a test says otherwise.
 */
import { viewFor } from '@/game/view';
import { aiStep } from '@/rules/ai/driver';
import { AiPlayer } from '@/rules/ai/player';
import { instantAnswers } from '@/rules/ai/respond';
import type { Ability, CardBehaviour, Cost, Effect, ObjectSpec } from '@/rules/behaviour/types';
import { passLevelOf, type RulesAction } from '@/rules/engine/live';
import { kw, printed, rec, spell, table, type CardSpec } from './liveZonesKit';
import type { LiveTable } from './liveTable';

const act = (costs: Cost[], effects: Effect[], isManaAbility = false): Ability => ({ kind: 'activated', costs, effects, isManaAbility });
const target = (more: Partial<ObjectSpec> = {}): ObjectSpec => ({ quantifier: 'target', types: ['creature'], ...more });
const sacCreature: Cost = { kind: 'sacrifice', what: { quantifier: 'a', types: ['creature'] } };

const CARDS: Record<string, CardSpec> = {
  Titan: ['Creature — Giant', '', ['6', '6'], 6],
  Cub: ['Creature — Bear', '', ['2', '2'], 2],
  Runt: ['Creature — Goblin', '', ['1', '1'], 1],
  'Stone Hide': ['Creature — Bear', '', ['3', '3'], 3],
  Raider: ['Creature — Ogre', '', ['5', '5'], 5],
  Slay: ['Instant', '', undefined, 1],
  Banish: ['Instant', '', undefined, 1],
  Ruin: ['Sorcery', '', undefined, 4],
  Seedling: ['Sorcery', '', undefined, 2],
  Denial: ['Instant', '', undefined, 2, '{1}{G}'],
  'Free Denial': ['Instant', '', undefined, 3, '{2}{G}'],
  Shelter: ['Instant', '', undefined, 2, '{1}{G}'],
  Detour: ['Instant', '', undefined, 2, '{1}{G}'],
  Smite: ['Instant', '', undefined, 1, '{G}'],
  Surge: ['Instant', '', undefined, 1, '{G}'],
  Mist: ['Instant', '', undefined, 1, '{G}'],
  Grinder: ['Artifact', '', undefined, 2],
  'Mana Grinder': ['Artifact', '', undefined, 2],
  Lurker: ['Creature — Bear', '', ['4', '4'], 3, '{1}{G}'],
  Workshop: ['Artifact', '', undefined, 2],
  Phoenix: ['Creature — Bird', '', ['2', '2'], 2],
  Mourner: ['Creature — Cleric', '', ['2', '2'], 2],
  Medic: ['Creature — Cleric', '', ['1', '1'], 1],
  Dodger: ['Creature — Rogue', '', ['1', '1'], 1],
  'Big Aura': ['Enchantment — Aura', '', undefined, 2],
};
const RECS: Record<string, CardBehaviour> = {
  Slay: spell('Slay', [{ kind: 'destroy', what: target() }]),
  Banish: spell('Banish', [{ kind: 'exile', what: target() }]),
  Ruin: spell('Ruin', [{ kind: 'destroy', what: { quantifier: 'each', types: ['creature'] } }]),
  Seedling: spell('Seedling', [{ kind: 'search_library', who: 'you', what: { quantifier: 'a', types: ['land'], supertypes: ['basic'], noun: 'card' }, to: 'battlefield', tapped: true, shuffle: true }]),
  Denial: spell('Denial', [{ kind: 'counter_spell', what: { quantifier: 'target', noun: 'spell' } }]),
  // Free while its caster has a creature.
  'Free Denial': rec('Free Denial', [{ kind: 'static', zone: 'stack', effect: { kind: 'alt_cost', costs: 'free', condition: { kind: 'controls', who: 'you', what: { quantifier: 'a', types: ['creature'] }, atLeast: 1 } } } as never, { kind: 'spell', effects: [{ kind: 'counter_spell', what: { quantifier: 'target', noun: 'spell' } }] }]),
  Shelter: spell('Shelter', [{ kind: 'grant', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, keywords: ['hexproof', 'indestructible'], duration: 'end_of_turn' }]),
  Detour: spell('Detour', [{ kind: 'change_targets', what: { quantifier: 'target', noun: 'spell', singleTarget: true } } as never]),
  Smite: spell('Smite', [{ kind: 'destroy', what: target() }]),
  Surge: spell('Surge', [{ kind: 'pump', what: target(), power: 3, toughness: 3, duration: 'end_of_turn' }]),
  Mist: spell('Mist', [{ kind: 'prevent_damage', amount: 'all', combatOnly: true, duration: 'end_of_turn' } as never]),
  Grinder: rec('Grinder', [act([sacCreature], [{ kind: 'gain_life', who: 'you', amount: 1 }])]),
  'Mana Grinder': rec('Mana Grinder', [act([sacCreature], [{ kind: 'add_mana', produces: ['{C}'] } as Effect], true)]),
  Lurker: rec('Lurker', [kw('flash')]),
  Workshop: rec('Workshop', [act([{ kind: 'mana', mana: '{2}' }, { kind: 'tap' }], [{ kind: 'draw', who: 'you', amount: 1 }])]),
  // Whenever another creature you control dies, draw a card.
  Mourner: rec('Mourner', [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'another', types: ['creature'], controller: 'you' } }, effects: [{ kind: 'draw', who: 'you', amount: 1 }] } as never]),
  // When it dies, it returns to the battlefield.
  Phoenix: rec('Phoenix', [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'this' } }, effects: [{ kind: 'return_from_graveyard', what: { quantifier: 'this' }, to: 'battlefield' }] } as never]),
  // {T}: target creature gets +9/+9 until end of turn.
  Medic: rec('Medic', [act([{ kind: 'tap' }], [{ kind: 'pump', what: target(), power: 9, toughness: 9, duration: 'end_of_turn' }])]),
  Dodger: rec('Dodger', [act([{ kind: 'mana', mana: '{1}' }], [{ kind: 'grant', what: { quantifier: 'this' }, keywords: ['trample'], duration: 'end_of_turn' }])]),
  'Big Aura': rec('Big Aura', [kw('enchant', 'creature'), { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'enchanted' }, power: 3, toughness: 3 } } as never]),
};
const F = (n: number) => Array.from({ length: n }, () => 'Forest');

/** Seat 0 is the human (active, main 1); seat 1 the computer, its pass level set. Lists: hand and field of each. */
function game(human: { hand?: string[]; field?: string[] }, computer: { hand?: string[]; field?: string[] }, level: 'computer' | 'targeted' = 'computer') {
  const seats = [human, computer].map((x) => [...(x.hand ?? []), ...(x.field ?? [])]);
  const g = table(CARDS, seats, RECS, false);
  for (const n of ['Smite', 'Denial', 'Shelter', 'Detour', 'Surge', 'Mist', 'Lurker']) printed(g, n, { colors: ['G'] });
  [human, computer].forEach((x, seat) => { if (x.field?.length) g.put(seat, ...x.field); });
  g.act({ kind: 'start', flow: 'auto' });
  if (level === 'computer') g.act({ kind: 'pass_level', seat: 1, level });
  return g;
}
const ai = (g: LiveTable, seat = 1) => new AiPlayer(seat, g.behaviourOf);
const decide = (g: LiveTable, p: AiPlayer) => p.decide(viewFor(g.t, p.seat));
const cast = (g: LiveTable, name: string, targets?: Record<string, { iid: string }[]>) => g.act({ kind: 'cast', seat: 0, iid: g.hand(name, 0), ...(targets ? { targets } : {}) } as RulesAction);
/** Let the computer play until it passes (or the other seat has the move); what it did. */
function letIt(g: LiveTable, p = ai(g), max = 12) {
  const did: string[] = [];
  for (let i = 0; i < max && (g.snap.pending?.seat ?? g.snap.stack.priority) === p.seat; i++) {
    const st = aiStep(g.t, p.seat, p, g.behaviourOf)!;
    const a = st.action!;
    if (a.kind !== 'answer') did.push(`${a.kind}${'iid' in a ? ` ${g.t.defs[g.t.cards[a.iid as string].defId].name}` : ''}`);
    g.act(a);
    if (a.kind === 'pass') break;
  }
  return did;
}
/** On to a step of this turn (or until somebody other than seat 0 is asked). */
function goTo(g: LiveTable, attack: string[] = []) {
  for (let i = 0; i < 12 && !(g.snap.stack.priority === 1 || g.snap.pending?.seat === 1); i++) {
    const q = g.snap.pending ? g.question! : null;
    if (q) g.act({ kind: 'answer', seat: 0, answer: q.kind === 'choose_objects' ? q.among.filter((x) => attack.some((n) => g.field(n, 0).includes(x))) : 0 } as RulesAction);
    else g.act({ kind: 'pass', seat: 0 });
    if (g.t.turn > 1) break;
  }
  return g;
}

describe('the computer\'s own stops (pass level "computer")', () => {
  it('a spell that targets nothing of its: it gets priority with an answer it can pay for', () => {
    const g = cast(game({ hand: ['Ruin'] }, { hand: ['Denial'], field: [...F(2), 'Titan'] }), 'Ruin');
    g.act({ kind: 'pass', seat: 0 });
    expect(g.snap.stack.priority).toBe(1);
  });
  it('without the mana for it, no stop: the spell resolves', () => {
    const g = cast(game({ hand: ['Ruin'] }, { hand: ['Denial'], field: [...F(1), 'Titan'] }), 'Ruin');
    g.act({ kind: 'pass', seat: 0 });
    expect(g.snap.stack.items).toHaveLength(0);
  });
  it('an outlet that makes mana counts while there is a creature to feed it', () => {
    const withOne = cast(game({ hand: ['Ruin'] }, { field: ['Mana Grinder', 'Cub'] }), 'Ruin').act({ kind: 'pass', seat: 0 });
    expect(withOne.snap.stack.priority).toBe(1);
    const without = cast(game({ hand: ['Ruin'] }, { field: ['Mana Grinder'] }), 'Ruin').act({ kind: 'pass', seat: 0 });
    expect(without.snap.stack.items).toHaveLength(0);
  });
  it('the human\'s end step: a stop with something to do, none without', () => {
    const g = goTo(game({ field: [] }, { hand: ['Smite'], field: F(1) }));
    expect([g.t.turn, g.t.step, g.snap.stack.priority]).toEqual([1, 'end', 1]);
    expect(goTo(game({ field: [] }, { hand: ['Cub'], field: F(1) })).t.turn).toBe(2);
  });
  it('a person\'s level is as it was: no stop at the end step', () => {
    expect(goTo(game({ field: [] }, { hand: ['Smite'], field: F(1) }, 'targeted')).t.turn).toBe(2);
  });
  it('the driver sets it by itself, once', () => {
    const g = game({}, {}, 'targeted');
    const p = ai(g, 0);
    const first = aiStep(g.t, 0, p, g.behaviourOf)!;
    expect(first.action).toEqual({ kind: 'pass_level', seat: 0, level: 'computer' });
    expect([first.shown, first.text]).toEqual([false, null]);
    g.act(first.action!);
    expect(passLevelOf(g.snap, 0)).toBe('computer');
    expect(aiStep(g.t, 0, p, g.behaviourOf)!.action!.kind).not.toBe('pass_level');
  });
});

describe('counterspells', () => {
  const threat = (hand: string[], field: string[], theirs: string) => { const g = cast(game({ hand: [theirs] }, { hand, field }), theirs); g.act({ kind: 'pass', seat: 0 }); return g; };
  it('a sweeper that takes its board is countered', () => {
    const g = threat(['Denial'], [...F(2), 'Titan', 'Raider'], 'Ruin');
    expect(letIt(g)[0]).toBe('cast Denial');
  });
  it('a ramp spell and a small creature are not', () => {
    expect(letIt(threat(['Denial'], F(2), 'Seedling'))).toEqual(['pass']);
    expect(letIt(threat(['Denial'], F(2), 'Runt'))).toEqual(['pass']);
  });
  it('the free cost is used when it has it, with no lands', () => {
    const g = threat(['Free Denial'], ['Titan', 'Raider'], 'Ruin');
    expect(letIt(g)[0]).toBe('cast Free Denial');
  });
  it('one answer to one spell: never a second counterspell on top of its own', () => {
    const g = threat(['Denial', 'Denial'], [...F(4), 'Titan', 'Raider'], 'Ruin');
    const p = ai(g);
    g.act(decide(g, p)!);
    for (let i = 0; i < 4 && g.snap.stack.items.length > 1; i++) { if (g.snap.stack.priority === 1) expect(decide(g, p)!.kind).toBe('pass'); g.act({ kind: 'pass', seat: g.snap.stack.priority! }); }
    expect(g.t.players[1].zones.hand).toHaveLength(1);
  });
});

describe('protecting, turning away, using what is lost', () => {
  const at = (theirs: string, on: string, hand: string[], field: string[], mine: string[] = []) => { const g = game({ hand: [theirs], field: mine }, { hand, field }); cast(g, theirs, { t0: [{ iid: g.field(on, 1)[0] }] }); g.act({ kind: 'pass', seat: 0 }); return g; };
  it('removal on its best creature is answered with the shield; on a small one it is not', () => {
    expect(letIt(at('Slay', 'Titan', ['Shelter'], [...F(2), 'Titan']))[0]).toBe('cast Shelter');
    expect(letIt(at('Slay', 'Runt', ['Shelter'], [...F(2), 'Runt']))).toEqual(['pass']);
  });
  it('removal is turned to the best creature of the one who cast it', () => {
    const g = at('Slay', 'Titan', ['Detour'], [...F(2), 'Titan'], ['Cub', 'Raider']);
    const p = ai(g);
    expect(letIt(g, p)[0]).toBe('cast Detour');
    for (let i = 0; i < 8 && (g.snap.stack.items.length || g.snap.pending); i++) { if ((g.snap.pending?.seat ?? g.snap.stack.priority) === 1) letIt(g, p, 1); else g.act({ kind: 'pass', seat: 0 }); }
    expect([g.field('Titan', 1).length, g.field('Raider', 0).length, g.field('Cub', 0).length]).toEqual([1, 0, 1]);
  });
  it('a creature about to be exiled goes to the outlet first; a healthy one never does', () => {
    const g = at('Banish', 'Titan', [], ['Grinder', 'Titan', 'Runt']);
    expect(letIt(g)[0]).toBe('activate Grinder');
    expect([g.field('Titan', 1).length, g.field('Runt', 1).length]).toEqual([0, 1]);
  });
  it('in a sweep, the one that makes deaths pay is not used up before the others die', () => {
    const g = cast(game({ hand: ['Ruin'] }, { field: ['Grinder', 'Mourner', 'Runt', 'Runt'] }), 'Ruin');
    g.act({ kind: 'pass', seat: 0 });
    // (All are lost: each is fed for the life, the one that draws for the others last.)
    const p = ai(g), left: number[][] = [];
    for (let i = 0; i < 12 && (g.snap.pending?.seat ?? g.snap.stack.priority) === 1 && g.field('Runt', 1).length; i++) {
      g.act(aiStep(g.t, 1, p, g.behaviourOf)!.action!);
      left.push([g.field('Mourner', 1).length, g.field('Runt', 1).length]);
    }
    expect(left[left.length - 1]).toEqual([1, 0]);
  });
  it('one that comes back each time it dies is fed once, not for ever', () => {
    const g = cast(game({ hand: ['Ruin'] }, { field: ['Grinder', 'Phoenix'] }), 'Ruin');
    g.act({ kind: 'pass', seat: 0 });
    const p = ai(g);
    let fed = 0;
    for (let i = 0; i < 30 && g.snap.stack.items.length; i++) {
      const who = g.snap.pending?.seat ?? g.snap.stack.priority;
      if (who !== 1) { g.act({ kind: 'pass', seat: 0 }); continue; }
      const a = aiStep(g.t, 1, p, g.behaviourOf)!.action!;
      if (a.kind === 'activate') fed++;
      g.act(a);
    }
    expect([fed, g.snap.stack.items.length]).toEqual([1, 0]);
  });
  it('their Aura on a creature of theirs: the creature is killed in response', () => {
    const g = game({ hand: ['Big Aura'], field: ['Stone Hide'] }, { hand: ['Smite'], field: F(1) });
    cast(g, 'Big Aura', { t0: [{ iid: g.field('Stone Hide', 0)[0] }] });
    g.act({ kind: 'pass', seat: 0 });
    expect(letIt(g)[0]).toBe('cast Smite');
  });
});

describe('their combat and their end step', () => {
  it('a lethal attack: the fog is cast, and kept against a small one', () => {
    const g = game({ field: ['Raider'] }, { hand: ['Mist'], field: F(1) });
    g.t = { ...g.t, players: g.t.players.map((p, i) => (i ? { ...p, life: 5 } : p)) };
    // (Its first stop is before blocks, where a fog is too early.)
    const both = (x: LiveTable, who: string) => { const p = ai(x); return [...letIt(goTo(x, [who]), p), ...letIt(goTo(x), p)]; };
    expect(both(g, 'Raider').slice(0, 2)).toEqual(['pass', 'cast Mist']);
    expect(both(game({ field: ['Runt'] }, { hand: ['Mist'], field: F(1) }), 'Runt')).not.toContain('cast Mist');
  });
  it('a creature with flash comes in to block and win the fight', () => {
    const g = goTo(game({ field: ['Stone Hide'] }, { hand: ['Lurker'], field: F(2) }), ['Stone Hide']);
    expect(g.t.step).toBe('declare_attackers');
    expect(letIt(g)[0]).toBe('cast Lurker');
  });
  it('removal still in hand is used at their end step on something worth it, once', () => {
    const g = goTo(game({ field: ['Titan'] }, { hand: ['Smite', 'Smite'], field: F(2) }));
    expect(g.t.step).toBe('end');
    const p = ai(g);
    expect(letIt(g, p, 1)).toEqual(['cast Smite']);
    expect(decide(g, p)!.kind).toBe('pass'); // the second one stays: the first is on its way
  });
  it('mana left over goes to its abilities at their end step', () => {
    const g = goTo(game({}, { field: [...F(2), 'Workshop'] }));
    expect(letIt(g)[0]).toBe('activate Workshop');
    // (Not to one whose effect ends with the turn.)
    expect(letIt(goTo(game({}, { field: [...F(1), 'Dodger'] })))).toEqual(['pass']);
  });
});

describe('on its own turn', () => {
  it('a creature with flash and nothing else to cast waits for the opponent\'s turn; so does an ability, while it holds an answer', () => {
    const g = game({ hand: ['Lurker'], field: F(2) }, {});
    expect(decide(g, ai(g, 0))!.kind).toBe('pass');
    const h = game({ hand: ['Denial'], field: [...F(2), 'Workshop'] }, {});
    for (let i = 0; i < 4 && h.t.step !== 'main2'; i++) h.act({ kind: 'pass', seat: 0 });
    expect(h.t.step).toBe('main2');
    expect(decide(h, ai(h, 0))!.kind).toBe('pass');
  });
  it('a pump after blocks when it wins the fight, not when nothing blocks for little', () => {
    const run = (blocker: string[]) => {
      const g = game({ hand: ['Surge'], field: [...F(1), 'Stone Hide'] }, { field: blocker }, 'targeted');
      g.act({ kind: 'pass_level', seat: 0, level: 'computer' });
      const p = ai(g, 0);
      const did: string[] = [];
      for (let i = 0; i < 20 && g.t.step !== 'main2' && g.t.turn === 1; i++) {
        const who = g.snap.pending?.seat ?? g.snap.stack.priority;
        if (who === 1) { const q = g.snap.pending && g.question; g.act(q ? { kind: 'answer', seat: 1, answer: q.kind === 'choose_objects' ? q.among.slice(0, 1) : 0 } as RulesAction : { kind: 'pass', seat: 1 }); continue; }
        // (The attack is given: this is about what comes after it.)
        if (g.snap.pending && /attack .*with which/i.test(g.question!.text)) { g.act({ kind: 'answer', seat: 0, answer: g.field('Stone Hide', 0) } as RulesAction); continue; }
        const a = aiStep(g.t, 0, p, g.behaviourOf)!.action!;
        if (a.kind === 'cast') did.push('cast');
        g.act(a);
      }
      return did;
    };
    expect(run(['Raider'])).toEqual(['cast']);
    expect(run([])).toEqual([]);
  });
  it('a pump from a creature that came this turn is not even tried (302.6)', () => {
    const run = (fresh: boolean) => {
      const g = game({ hand: fresh ? ['Surge', 'Medic'] : ['Surge'], field: [...F(1), 'Stone Hide', ...(fresh ? [] : ['Medic'])] }, { field: ['Raider'] }, 'targeted');
      if (fresh) g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Medic', 0)], to: 'battlefield' }] });
      g.act({ kind: 'pass_level', seat: 0, level: 'computer' });
      const tried: string[] = [];
      for (let i = 0; i < 20 && g.t.step !== 'main2' && g.t.turn === 1; i++) {
        const q = g.snap.pending && g.question;
        const who = g.snap.pending?.seat ?? g.snap.stack.priority ?? 0;
        if (q) { g.act({ kind: 'answer', seat: who, answer: q.kind === 'choose_objects' ? (who ? q.among.slice(0, 1) : g.field('Stone Hide', 0)) : 0 } as RulesAction); continue; }
        // (Surge in hand: it gets the priority there either way.)
        if (who === 0 && g.t.step === 'declare_blockers') { const a = decide(g, ai(g, 0)); if (a) tried.push(a.kind); }
        g.act({ kind: 'pass', seat: who });
      }
      return tried;
    };
    expect(run(false)).toContain('activate');
    expect(run(true)).toEqual(['cast']);
  });
  it('instantAnswers lists what its instants are good for and cost', () => {
    const g = game({ hand: ['Denial', 'Shelter', 'Smite', 'Surge', 'Ruin', 'Mist'], field: F(2) }, {});
    expect(instantAnswers(viewFor(g.t, 0), 0, g.behaviourOf).map((x) => [g.t.defs[g.t.cards[x.iid].defId].name, x.cost, x.good])).toEqual([
      ['Denial', 2, ['counter']], ['Shelter', 2, ['protect', 'trick']], ['Smite', 1, ['remove']], ['Surge', 1, ['trick']], ['Mist', 1, ['fog']],
    ]);
  });
});
