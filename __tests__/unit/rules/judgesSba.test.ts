/**
 * Judges' council 2026-12-24, area sba: state-based actions (704) and combat damage (510). Made-up cards only.
 *
 *  - sba-01 · 702.15b / 120.3f / 701.14: lifelink damage dealt through another player's spell (a fight) gains
 *    life for the creature's controller, not for the spell's.
 *  - sba-02 · 702.19b with 702.2c: a trampler's "lethal" to a blocker counts damage already marked and what every
 *    other attacker assigns in the same step (whatever the order they were declared in); any nonzero deathtouch
 *    damage is lethal, from whichever source; what the phone's divide sheet shows as "needs" is that number.
 *  - sba-03 · 602.2b → 601.2c before 601.2h, 704.3 / 117.5: a loyalty ability's target is chosen before the
 *    loyalty is removed, so no state-based action runs in between (re-opens B06-04 for costs that end in one).
 */
import { commanderKey } from '@/rules/sba/commander';
import type { Effect } from '@/rules/behaviour/types';
import { type CardSpec, type LiveTable, type Q, cast, commander, deploy, life, nameOf, names, offered, printed, rec, settle, setup, spell, table, toTurn } from './liveZonesKit';

type Answer = (q: Q, g: LiveTable) => unknown;
function run(g: LiveTable, answer: Answer, stop: (g: LiveTable) => boolean, asked: string[] = []) {
  for (let i = 0; i < 80; i++) {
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
/** Attack with these, block with those; `divide` answers damage divisions. */
const fight = (attackers: string[], blockers: string[] = [], divide?: (q: Extract<Q, { kind: 'divide' }>, g: LiveTable) => number[], blocksWhich?: (q: Q, g: LiveTable) => string[]): Answer => (q, g) => {
  if (/attack.* with which/.test(q.text)) return named(g, q, ...attackers);
  if (q.kind === 'choose_option' && /attacks? whom/.test(q.text)) return 0;
  if (/block with which/.test(q.text)) return named(g, q, ...blockers);
  if (q.kind === 'choose_objects' && /blocks which attacker/.test(q.text)) return blocksWhich ? blocksWhich(q, g) : q.among;
  if (q.kind === 'divide' && divide) return divide(q, g);
  return undefined;
};
/** Cast an instant from hand aimed at the named permanent (or a player 'p1'), and let it resolve. */
function fire(g: LiveTable, seat: number, name: string, target: string) {
  for (let k = 0; k < 4 && g.snap.stack.priority !== seat; k++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  g.act({ kind: 'cast', seat, iid: g.hand(name, seat), pay: { self: true } });
  for (let i = 0; i < 12 && (g.snap.pending ? !/block with|attack|Combat damage|divide/.test(g.snap.pending.text) : g.snap.stack.items.length > 0); i++) {
    const s = g.snap;
    if (s.pending) g.act({ kind: 'answer', seat: s.pending.seat, answer: (g.question!.kind === 'choose_objects' ? g.question!.among.filter((x) => nameOf(g, x) === target || x === target).slice(0, 1) : true) as never });
    else g.act({ kind: 'pass', seat: s.stack.priority! });
  }
  return g;
}

const CARDS00: Record<string, CardSpec> = {
  Leech: ['Creature — Leech', 'Lifelink', ['3', '3']],
  Knight: ['Creature — Knight', 'First strike', ['2', '2']],
  Lancer: ['Creature — Soldier', 'Double strike\nTrample', ['3', '3']],
  Titan: ['Legendary Creature — Giant', '', ['4', '4']],
  Blight: ['Legendary Creature — Horror', 'Infect', ['4', '4']],
  Growth: ['Instant', 'Target creature gets +3/+3 until end of turn.'],
};

describe('sba-00: conforming (the first judge\'s record of what was run)', () => {
  it('sba-00 510.2 / 120.3f: lifelink gain and combat damage are simultaneous: at 2 life, unblocked Bear deals 2 while the blocking Leech gains 3 → 3, alive', () => {
    const g = table(CARDS00, [['Ogre', 'Bear'], ['Leech']]);
    g.put(0, 'Ogre', 'Bear'); g.put(1, 'Leech');
    g.act({ kind: 'start' });
    setup(g, { type: 'life', seat: 1, delta: -38 });
    run(g, fight(['Ogre', 'Bear'], ['Leech']), at('main2'));
    expect(life(g)[1]).toBe(3);
    expect(g.t.players[1].lost).toBeFalsy();
  });

  it('sba-00 702.7b: a first striker kills its blocker before it deals damage', () => {
    const g = table(CARDS00, [['Knight'], ['Bear']]);
    g.put(0, 'Knight'); g.put(1, 'Bear');
    g.act({ kind: 'start' });
    run(g, fight(['Knight'], ['Bear']), at('main2'));
    expect(names(g, 'battlefield', 0)).toContain('Knight');
    expect(names(g, 'graveyard', 1)).toContain('Bear');
  });

  it('sba-00 702.4 + 702.19: double strike trample over a 1/1: 2 then 3 to the player', () => {
    const g = table(CARDS00, [['Lancer'], ['Elf']]);
    g.put(0, 'Lancer'); g.put(1, 'Elf');
    g.act({ kind: 'start' });
    run(g, fight(['Lancer'], ['Elf']), at('main2'));
    expect(life(g)[1]).toBe(35);
  });

  it('sba-00 704.6c / 903.10a: 17 + 4 from the same commander loses', () => {
    const g = table(CARDS00, [['Titan'], ['Bear']]);
    const t = commander(g, 'Titan', 0); deploy(g, t);
    g.act({ kind: 'start' });
    setup(g, { type: 'commander_damage', seat: 0, to: 1, commander: commanderKey(0, 'Titan'), delta: 17 });
    run(g, fight(['Titan']), (x) => !!x.t.players[1].lost || at('main2')(x));
    expect(g.t.players[1].lost).toBeTruthy();
  });

  it('sba-00 903.10a: infect commander: its combat damage counts as commander damage (and gives poison)', () => {
    const g = table(CARDS00, [['Blight'], ['Bear']]);
    const b = commander(g, 'Blight', 0); deploy(g, b);
    g.act({ kind: 'start' });
    run(g, fight(['Blight']), at('main2'));
    expect(g.t.players[1].poison).toBe(4);
    expect(g.t.players[1].commanderDamage?.[commanderKey(0, 'Blight')]).toBe(4);
    expect(life(g)[1]).toBe(40);
  });

  it('sba-00 514.2: damage wears off together with "until end of turn": a pumped Bear with 4 damage survives cleanup', () => {
    const g = table(CARDS00, [['Bear', 'Growth', 'Shock'], []], {}, true);
    g.put(0, 'Bear');
    g.act({ kind: 'start' });
    const bear = g.field('Bear')[0];
    fire(g, 0, 'Growth', bear);
    fire(g, 0, 'Shock', bear);
    expect(g.snap.overlay.damage[bear]).toBe(2);
    toTurn(g, 1);
    expect(names(g, 'battlefield', 0)).toContain('Bear');
  });

  it('sba-00 704.5b: the next player draws from an empty library in their draw step and loses', () => {
    const g = table(CARDS00, [['Bear'], ['Elf']]);
    g.act({ kind: 'start' });
    setup(g, { type: 'move', seat: 1, iids: [...g.t.players[1].zones.library], to: 'exile' });
    for (let i = 0; i < 40 && !g.t.players[1].lost; i++) {
      const s = g.snap;
      if (s.pending) { g.act({ kind: 'answer', seat: s.pending.seat, answer: (g.question!.kind === 'choose_objects' ? g.question!.among.slice(0, g.question!.min) : g.question!.kind === 'may' ? false : 0) as never }); continue; }
      if (s.stack.items.length) { g.act({ kind: 'pass', seat: s.stack.priority ?? 0 }); continue; }
      g.act({ kind: 'advance', seat: g.t.activeSeat, until: 'next_turn' });
    }
    expect(g.t.players[1].lost).toBe('empty_library');
  });

  it('sba-00 701.19 / 704.5f: a regeneration shield does not save a creature at toughness 0, but does save one with lethal damage', () => {
    const C: Record<string, CardSpec> = { ...CARDS00, Troll: ['Creature — Troll', '{G}: Regenerate Troll.', ['2', '2']], Wither: ['Instant', 'Target creature gets -2/-2 until end of turn.'] };
    const g = table(C, [['Troll', 'Forest', 'Forest', 'Shock', 'Wither'], []]);
    g.put(0, 'Troll', 'Forest', 'Forest');
    g.act({ kind: 'start' });
    const troll = g.field('Troll')[0];
    const shield = () => { g.act({ kind: 'activate', seat: 0, iid: troll, index: g.behaviours.Troll!.faces[0].abilities.findIndex((a) => a.kind === 'activated'), pay: { self: true } }); for (let i = 0; i < 6 && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); };
    shield();
    fire(g, 0, 'Shock', troll);
    expect(names(g, 'battlefield')).toContain('Troll');
    shield();
    fire(g, 0, 'Wither', troll);
    expect(names(g, 'graveyard')).toContain('Troll');
  });
});

const CARDS02: Record<string, CardSpec> = {
  Brute: ['Creature — Beast', 'Trample\nDeathtouch', ['3', '3']],
  Wall: ['Creature — Wall', 'Indestructible', ['0', '2']],
  Hulk: ['Creature — Giant', '', ['0', '5']],
  Asp: ['Creature — Snake', 'Deathtouch', ['1', '1']],
  Rhino: ['Creature — Rhino', 'Trample', ['4', '4']],
};
// "This creature can block an additional creature each combat" (as councilB05's Giant).
const RECORDS = { Hulk: rec('Hulk', [{ kind: 'static', effect: { kind: 'extra_block', what: { quantifier: 'this' }, amount: 1 } } as never]) };

describe('sba-02: lethal damage for trample counts marked damage, the other attackers and any deathtouch (702.19b, 702.2c)', () => {
  it('sba-02 (1) a blocker that already has lethal damage marked needs no more: all 3 may trample over', () => {
    const g = table(CARDS02, [['Shock', 'Brute', 'Forest'], ['Wall']]);
    g.put(0, 'Brute', 'Forest'); g.put(1, 'Wall');
    g.act({ kind: 'start' });
    fire(g, 0, 'Shock', 'Wall');
    expect(g.snap.overlay.damage[g.field('Wall', 1)[0]]).toBe(2);
    const asked: string[] = [];
    run(g, fight(['Brute'], ['Wall'], (q) => q.parts.map((p) => (p.id.startsWith('p') ? 3 : 0))), at('main2'), asked);
    expect(asked.join('\n')).not.toMatch(/Not allowed/);
    expect(life(g)[1]).toBe(37);
  });

  it('sba-02 (2) 2 non-deathtouch damage from another attacker is not lethal to a 0/5: the deathtouch trampler must still put 1 on it', () => {
    const g = table(CARDS02, [['Bear', 'Brute'], ['Hulk']], RECORDS);
    g.put(0, 'Bear', 'Brute'); g.put(1, 'Hulk');
    g.act({ kind: 'start' });
    const asked: string[] = [];
    // Bear is declared first, so its 2 is counted before the Brute's division.
    run(g, fight(['Bear', 'Brute'], ['Hulk'], (q) => q.parts.map((p) => (p.id.startsWith('p') ? 3 : 0))), at('main2'), asked);
    // Assigning 0 to the Hulk and 3 past it must be refused (the Hulk has 2 of 5 assigned, no deathtouch damage).
    expect(asked.join('\n')).toMatch(/Not allowed/);
    expect(life(g)[1]).toBe(38);
  });

  it('sba-02 (3) 1 deathtouch damage assigned by another attacker is lethal to the 0/5: a plain trampler may put all 4 past it', () => {
    const g = table(CARDS02, [['Asp', 'Rhino'], ['Hulk']], RECORDS);
    g.put(0, 'Asp', 'Rhino'); g.put(1, 'Hulk');
    g.act({ kind: 'start' });
    const asked: string[] = [];
    run(g, fight(['Asp', 'Rhino'], ['Hulk'], (q) => q.parts.map((p) => (p.id.startsWith('p') ? 4 : 0))), at('main2'), asked);
    expect(asked.join('\n')).not.toMatch(/Not allowed/);
    expect(life(g)[1]).toBe(36);
  });
});

describe('sba-02-b (second judge): the refused division is asked again, and the order of the attackers does not matter', () => {
  it('sba-02-b (2) 0 on the 0/5 is refused; 1 on it and 2 past it is kept', () => {
    const g = table(CARDS02, [['Bear', 'Brute'], ['Hulk']], RECORDS);
    g.put(0, 'Bear', 'Brute'); g.put(1, 'Hulk');
    g.act({ kind: 'start' });
    const asked: string[] = [];
    let tries = 0;
    run(g, fight(['Bear', 'Brute'], ['Hulk'], (q) => { tries++; return q.parts.map((p) => (p.id.startsWith('p') ? (tries === 1 ? 3 : 2) : tries === 1 ? 0 : 1)); }), at('main2'), asked);
    expect(asked.join('\n')).toMatch(/Not allowed/);
    expect(life(g)[1]).toBe(38);
  });

  it('sba-02-b (3) plain trampler declared before the deathtouch 1/1: all 4 may still go past the 0/5', () => {
    const g = table(CARDS02, [['Rhino', 'Asp'], ['Hulk']], RECORDS);
    g.put(0, 'Rhino', 'Asp'); g.put(1, 'Hulk');
    g.act({ kind: 'start' });
    const asked: string[] = [];
    run(g, fight(['Rhino', 'Asp'], ['Hulk'], (q) => q.parts.map((p) => (p.id.startsWith('p') ? 4 : 0))), at('main2'), asked);
    expect(asked.join('\n')).toMatch(/divide Rhino/);
    expect(life(g)[1]).toBe(36);
  });
});

describe('sba-02: the phone\'s divide sheet shows the right "needs"', () => {
  const needs = (seats: string[][], attackers: string[], who: string) => {
    const g = table(CARDS02, seats, RECORDS);
    g.put(0, ...seats[0]); g.put(1, ...seats[1]);
    g.act({ kind: 'start' });
    const seen: (number | undefined)[] = [];
    run(g, fight(attackers, ['Hulk'], (q) => { if (q.text.includes(`divide ${who}`)) seen.push(...q.parts.filter((p) => !p.id.startsWith('p')).map((p) => (p as { need?: number }).need)); return q.preset; }), at('main2'));
    return seen;
  };
  it('sba-02 deathtouch trampler after 2 plain damage on the 0/5: needs 1', () => expect(needs([['Bear', 'Brute'], ['Hulk']], ['Bear', 'Brute'], 'Brute')).toEqual([1]));
  it('sba-02 plain trampler with a deathtouch 1/1 on the same 0/5, either order: needs 0', () => {
    expect(needs([['Asp', 'Rhino'], ['Hulk']], ['Asp', 'Rhino'], 'Rhino')).toEqual([0]);
    expect(needs([['Rhino', 'Asp'], ['Hulk']], ['Rhino', 'Asp'], 'Rhino')).toEqual([0]);
  });
});

// sba-01
const CARDS01: Record<string, CardSpec> = {
  Leech: ['Creature — Leech', 'Lifelink', ['3', '3']],
  Duel: ['Instant', ''],
};
// "Target creature you control fights target creature an opponent controls."
const RECORDS01 = { Duel: spell('Duel', [{ kind: 'fight', a: { quantifier: 'target', types: ['creature'], controller: 'you' }, b: { quantifier: 'target', types: ['creature'], controller: 'opponent' } } as Effect]) };

describe('sba-01: lifelink in a fight gains for the creature\'s controller (702.15b, 120.3f)', () => {
  it('sba-01 an opponent\'s lifelinker fought by your spell: the opponent gains, you do not', () => {
    const g = table(CARDS01, [['Duel', 'Bear'], ['Leech']], RECORDS01);
    g.put(0, 'Bear'); g.put(1, 'Leech');
    g.act({ kind: 'start' });
    cast(g, 'Duel', 0, [g.field('Bear')[0], g.field('Leech', 1)[0]]);
    settle(g);
    expect(names(g, 'graveyard', 0)).toContain('Bear');
    expect(life(g)).toEqual([40, 43]);
  });

  it('sba-01 your own lifelinker in the fight: you gain, as before', () => {
    const g = table(CARDS01, [['Duel', 'Leech'], ['Bear']], RECORDS01);
    g.put(0, 'Leech'); g.put(1, 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Duel', 0, [g.field('Leech')[0], g.field('Bear', 1)[0]]);
    settle(g);
    expect(life(g)).toEqual([43, 40]);
  });
});

// sba-03
const CARDS03: Record<string, CardSpec> = { Sage: ['Legendary Planeswalker — Sage', '', undefined, 4] };
// "−3: Return target permanent card from your graveyard to your hand."
const RECORDS03 = { Sage: rec('Sage', [{ kind: 'activated', costs: [{ kind: 'loyalty', amount: -3 }], isManaAbility: false, timing: 'sorcery', effects: [
  { kind: 'return_from_graveyard', what: { quantifier: 'target', zone: 'graveyard', controller: 'you', noun: 'card', notTypes: ['instant', 'sorcery'] }, to: 'hand' } as Effect,
] }]) };

describe('sba-03: targets before costs, no state-based actions while activating (602.2b, 601.2c, 704.3)', () => {
  it('sba-03 a planeswalker whose minus takes it to 0 is not in the graveyard when its target is chosen: it is not offered, the other card returns', () => {
    const g = table(CARDS03, [['Sage', 'Relic']], RECORDS03);
    printed(g, 'Sage', { loyalty: '3' });
    g.put(0, 'Sage', 'Relic');
    const sage = g.field('Sage')[0], relic = g.field('Relic')[0];
    setup(g, { type: 'move', seat: 0, iids: [relic], to: 'graveyard' }, { type: 'counter', seat: 0, iid: sage, kind: 'loyalty', delta: 3 });
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: sage, index: 0 });
    expect(g.question?.kind).toBe('choose_objects');
    expect(offered(g).map((i) => nameOf(g, i))).toEqual(['Relic']);
    expect(names(g, 'battlefield')).toContain('Sage');
    g.act({ kind: 'answer', seat: 0, answer: [offered(g)[0]] as never });
    settle(g);
    expect(names(g, 'hand')).toEqual(['Relic']);
    expect(names(g, 'graveyard')).toEqual(['Sage']);
  });
});

// open-13 (B02b-12), the same root as sba-03: a cost paid mid-cast must not run state-based actions.
describe('open-13: 2 life for a Phyrexian symbol at exactly 2 life (119.4, 704.3)', () => {
  it('open-13 the payment is offered and the cast goes through; the player loses only once it is cast (704.5a)', () => {
    const g = table({ Probe: ['Creature — Horror', '', ['1', '1'], 2, '{1}{U/P}'] }, [['Probe', 'Forest'], []]);
    g.put(0, 'Forest').act({ kind: 'start' });
    setup(g, { type: 'life', seat: 0, delta: -38 });
    expect(g.t.players[0].life).toBe(2);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Probe'), pay: { sources: [{ iid: g.field('Forest')[0], index: 0 }] } });
    expect(g.question).toMatchObject({ kind: 'pay' });
    expect(g.refusal({ kind: 'answer', seat: 0, answer: true })).toBeNull();
    g.act({ kind: 'answer', seat: 0, answer: true });
    expect(g.t.players[0].life).toBe(0);
    expect(g.t.players[0].lost).toBeTruthy();
  });
});

describe('sba-03 / open-13: state-based actions wait for the targets too', () => {
  it('open-13 a targeted Phyrexian spell at 2 life, four seats: the target is chosen first, then the player loses', () => {
    const g = table({ Dart: ['Instant', 'Dart deals 2 damage to any target.', undefined, 2, '{1}{R/P}'] }, [['Dart', 'Forest'], ['Bear'], [], []]);
    g.put(0, 'Forest').put(1, 'Bear').act({ kind: 'start' });
    setup(g, { type: 'life', seat: 0, delta: -38 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Dart'), pay: { sources: [{ iid: g.field('Forest')[0], index: 0 }] } });
    g.act({ kind: 'answer', seat: 0, answer: true });
    expect(g.t.players[0].life).toBe(0);
    expect(g.t.players[0].lost).toBeFalsy();
    expect(offered(g)).toContain(g.field('Bear', 1)[0]);
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Bear', 1)[0]] as never });
    expect(g.t.players[0].lost).toBeTruthy();
    expect(g.snap.pending).toBeFalsy();
    expect(g.snap.stack.items).toHaveLength(0);
    expect(g.snap.sbaHeld).toBeUndefined();
  });

  it('sba-03 a cost that can not be paid is refused before a target is asked; a card discarded to pay is no target', () => {
    const dig = { kind: 'return_from_graveyard', what: { quantifier: 'target', zone: 'graveyard', controller: 'you', noun: 'card' }, to: 'hand' } as Effect;
    const g = table({ Crypt: ['Artifact', ''] }, [['Crypt', 'Relic', 'Bear'], []], { Crypt: rec('Crypt', [{ kind: 'activated', costs: [{ kind: 'discard', amount: 1 }], isManaAbility: false, effects: [dig] }]) });
    g.put(0, 'Crypt');
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Relic')], to: 'graveyard' });
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Crypt')[0], index: 0 });
    expect(offered(g).map((i) => nameOf(g, i))).toEqual(['Relic']);
    g.act({ kind: 'answer', seat: 0, answer: [offered(g)[0]] as never });
    settle(g);
    expect(names(g, 'hand')).toEqual(['Relic']);
    expect(names(g, 'graveyard')).toEqual(['Bear']);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Relic')], to: 'graveyard' });
    expect(g.refusal({ kind: 'activate', seat: 0, iid: g.field('Crypt')[0], index: 0 })).toMatch(/not enough cards to discard/);
  });
});
