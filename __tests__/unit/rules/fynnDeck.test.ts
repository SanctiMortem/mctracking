/**
 * Fynn, the Fangbearer's deck ("Infect it", 2026-12-15): its mechanics through the phone path, with the
 * deck's own council records (by name from rules/data/records.json; only type line and P/T here, no card
 * text). Made-up cards stand in only for the plain opponents and for keyword-only creatures.
 *
 * Fynn: whenever a creature you control with deathtouch deals combat damage to a player, that player gets two
 * poison counters. Covered: deathtouch printed, from a counter, an Aura, an Equipment and a static (checked at
 * damage time); two triggers from double strike; trample over a blocker with deathtouch (1 is lethal); first
 * strike with deathtouch; poison from toxic and infect; proliferate; ten poison loses (704.5c); non-combat
 * deathtouch damage (a pinger, a bite) kills but never triggers Fynn.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { table, type CardSpec } from './liveZonesKit';
import type { LiveTable } from './liveTable';
import { ability, pt } from './keywordHelpers';

const RECORDS = require('@/rules/data/records.json') as Record<string, { name: string; faces: CardBehaviour['faces'] }>;
const real = (...names: string[]): Record<string, CardBehaviour> => Object.fromEntries(names.map((n) => {
  const r = Object.values(RECORDS).find((x) => x.name === n);
  if (!r) throw new Error(`no record for ${n}`);
  return [n, { name: n, faces: r.faces } as unknown as CardBehaviour];
}));

const CARDS: Record<string, CardSpec> = {
  'Fynn, the Fangbearer': ['Legendary Creature — Human Warrior', '', ['1', '3'], 2, '{1}{G}'],
  'Ohran Frostfang': ['Snow Creature — Snake', '', ['2', '6'], 5, '{3}{G}{G}'],
  'Gift of the Viper': ['Instant', '', undefined, 1, '{G}'],
  Shadowspear: ['Legendary Artifact — Equipment', '', undefined, 1, '{1}'],
  Rancor: ['Enchantment — Aura', '', undefined, 1, '{G}'],
  Cankerbloom: ['Creature — Phyrexian Fungus', '', ['3', '2'], 2, '{1}{G}'],
  'Inkmoth Nexus': ['Land', ''],
  // Keyword-only stand-ins (the deck's Snakes and Scorpions are just "Deathtouch" bodies).
  Viper: ['Creature — Snake', 'Deathtouch', ['1', '1'], 1, '{G}'],
  Fencer: ['Creature — Human', 'Double strike', ['1', '1'], 2, '{1}{G}'],
  Striker: ['Creature — Snake', 'First strike, deathtouch', ['1', '1'], 2, '{1}{G}'],
  Pinger: ['Creature — Archer', 'Deathtouch\n{T}: This creature deals 1 damage to any target.', ['1', '1'], 2, '{1}{G}'],
  Rot: ['Creature — Phyrexian', 'Toxic 1', ['1', '1'], 1, '{G}'],
  Wall: ['Creature — Wall', '', ['0', '8'], 2],
  Hulk: ['Creature — Giant', '', ['6', '6'], 6],
  "Hunter's Talent": ['Enchantment — Class', '', undefined, 2, '{1}{G}'],
  'Venerated Rotpriest': ['Creature — Phyrexian Druid', '', ['1', '2'], 1, '{G}'],
  // Toxic's number is read from the printed keyword line, as on a real card.
  'Bloated Contaminator': ['Creature — Phyrexian Beast', 'Trample\nToxic 1', ['4', '4'], 3, '{2}{G}'],
  'Blooming Stinger': ['Creature — Plant Scorpion', '', ['2', '2'], 2, '{1}{G}'],
  Pendelhaven: ['Legendary Land', ''],
  Dryad: ['Creature — Dryad', 'Deathtouch', ['1', '2'], 2, '{1}{G}'],
};
const RECS = real('Fynn, the Fangbearer', 'Ohran Frostfang', 'Gift of the Viper', 'Shadowspear', 'Rancor', 'Cankerbloom', 'Inkmoth Nexus', "Hunter's Talent", 'Venerated Rotpriest', 'Bloated Contaminator', 'Blooming Stinger', 'Pendelhaven');

const q = (g: LiveTable) => g.question;
const answer = (g: LiveTable, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a } as never);
function toQuestion(g: LiveTable) { for (let i = 0; i < 30 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); }
/** Gabo attacks with these; Ana blocks [blocker, attacker] pairs. */
function fight(g: LiveTable, attackers: string[], blocks: [string, string][] = []) {
  toQuestion(g);
  answer(g, attackers);
  if (!blocks.length) { if (q(g)?.seat === 1 && q(g)?.kind === 'choose_objects') answer(g, []); return; }
  toQuestion(g);
  answer(g, blocks.map(([b]) => b));
  for (const [, a] of blocks) {
    const x = q(g);
    if (x?.kind === 'choose_option' && x.seat === 1 && /blocks which attacker/.test(x.text)) answer(g, x.options.findIndex((o) => o.startsWith(g.t.defs[g.t.cards[a].defId].name)));
  }
}
function finish(g: LiveTable) {
  for (let i = 0; i < 40 && g.t.step !== 'main2' && !g.t.players.some((p) => p.lost); i++) {
    const x = q(g);
    // Proliferate: every player and permanent offered (all of them are the opponent's poison here).
    if (x) answer(g, x.kind === 'choose_objects' ? (/proliferate/.test(x.text) ? x.among : x.among.slice(0, x.min)) : x.kind === 'divide' ? x.preset : x.kind === 'order_items' ? x.items.map((i) => i.id) : x.kind === 'may' || x.kind === 'pay' ? true : 0);
    else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  }
}
const poison = (g: LiveTable, seat = 1) => g.t.players[seat].poison ?? 0;
const one = (g: LiveTable, name: string, seat = 0) => g.field(name, seat)[0];

describe("Fynn's trigger", () => {
  it('a deathtouch creature hits a player: two poison; Fynn hits too: two more; a creature without deathtouch: none', () => {
    const g = table(CARDS, [['Fynn, the Fangbearer', 'Viper', 'Hulk'], []], RECS);
    g.put(0, 'Fynn, the Fangbearer', 'Viper', 'Hulk').act({ kind: 'start' });
    fight(g, [one(g, 'Fynn, the Fangbearer'), one(g, 'Viper'), one(g, 'Hulk')]);
    finish(g);
    expect(poison(g)).toBe(4);
    expect(g.t.players[1].life).toBe(40 - 1 - 1 - 6);
  });

  it('deathtouch from a counter (Gift of the Viper) counts at damage time', () => {
    const g = table(CARDS, [['Gift of the Viper', 'Fynn, the Fangbearer', 'Hulk'], []], RECS);
    g.put(0, 'Fynn, the Fangbearer', 'Hulk').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Gift of the Viper'), pay: { self: true } });
    if (q(g)?.kind === 'choose_objects') answer(g, [one(g, 'Hulk')]);
    toQuestion(g);
    expect(g.t.cards[one(g, 'Hulk')].counters.deathtouch).toBe(1);
    answer(g, [one(g, 'Hulk')]);
    if (q(g)?.seat === 1) answer(g, []);
    finish(g);
    expect(poison(g)).toBe(2);
  });

  it('deathtouch from a static on attackers (Ohran Frostfang): the Wall-blocked one kills, the unblocked one poisons', () => {
    const g = table(CARDS, [['Fynn, the Fangbearer', 'Ohran Frostfang', 'Hulk', 'Fencer'], ['Wall']], RECS);
    g.put(0, 'Fynn, the Fangbearer', 'Ohran Frostfang', 'Hulk', 'Fencer').put(1, 'Wall').act({ kind: 'start' });
    fight(g, [one(g, 'Hulk'), one(g, 'Fencer')], [[one(g, 'Wall', 1), one(g, 'Hulk')]]);
    finish(g);
    expect(g.field('Wall', 1)).toHaveLength(0);
    // The Fencer has double strike and (attacking) deathtouch: two combat damage events, two triggers.
    expect(poison(g)).toBe(4);
  });

  it('trample + deathtouch from an Aura (Rancor): 1 to the blocker is lethal, the rest tramples over and triggers', () => {
    const g = table(CARDS, [['Rancor', 'Fynn, the Fangbearer', 'Viper'], ['Hulk']], RECS);
    g.put(0, 'Fynn, the Fangbearer', 'Viper').put(1, 'Hulk').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Rancor'), pay: { self: true } });
    if (q(g)?.kind === 'choose_objects') answer(g, [one(g, 'Viper')]);
    toQuestion(g);
    // Viper is 3/1 with trample (Rancor) and deathtouch; blocked by the 6/6.
    const viper = one(g, 'Viper');
    answer(g, [viper]);
    toQuestion(g);
    answer(g, [one(g, 'Hulk', 1)]);
    finish(g);
    expect(g.field('Hulk', 1)).toHaveLength(0);
    expect(g.t.players[1].life).toBe(40 - 2);
    expect(poison(g)).toBe(2);
  });

  it('first strike + deathtouch blocked: the blocker dies first, no player was hit, no poison', () => {
    const g = table(CARDS, [['Fynn, the Fangbearer', 'Striker'], ['Hulk']], RECS);
    g.put(0, 'Fynn, the Fangbearer', 'Striker').put(1, 'Hulk').act({ kind: 'start' });
    fight(g, [one(g, 'Striker')], [[one(g, 'Hulk', 1), one(g, 'Striker')]]);
    finish(g);
    expect(g.field('Hulk', 1)).toHaveLength(0);
    expect(g.field('Striker')).toHaveLength(1);
    expect(poison(g)).toBe(0);
  });

  it('trample + lifelink + deathtouch from an Equipment (Shadowspear on a Viper): blocked by a 6/6, 1 kills it, 1 goes through and triggers', () => {
    const g = table(CARDS, [['Fynn, the Fangbearer', 'Viper', 'Shadowspear', 'Forest', 'Forest'], ['Hulk']], RECS);
    g.put(0, 'Fynn, the Fangbearer', 'Viper', 'Shadowspear', 'Forest', 'Forest').put(1, 'Hulk').act({ kind: 'start' });
    const viper = one(g, 'Viper');
    g.act({ kind: 'activate', seat: 0, iid: one(g, 'Shadowspear'), index: ability(g, 'Shadowspear', 'equip'), targets: { t0: [{ iid: viper }] }, pay: { self: true } } as never);
    for (let i = 0; i < 6 && (g.snap.stack.items.length || g.snap.pending); i++) {
      if (q(g)) answer(g, q(g)!.kind === 'choose_objects' ? [viper] : true); else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    expect(g.t.cards[one(g, 'Shadowspear')].attachedTo).toBe(viper);
    fight(g, [viper], [[one(g, 'Hulk', 1), viper]]);
    finish(g);
    expect(g.field('Hulk', 1)).toHaveLength(0);
    expect(g.t.players[1].life).toBe(39);
    expect(g.t.players[0].life).toBe(42);
    expect(poison(g)).toBe(2);
  });

  it('a creature given deathtouch by an enters trigger (Blooming Stinger) triggers Fynn the same turn', () => {
    const g = table(CARDS, [['Blooming Stinger', 'Fynn, the Fangbearer', 'Hulk'], []], RECS);
    g.put(0, 'Fynn, the Fangbearer', 'Hulk').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Blooming Stinger'), pay: { self: true } });
    for (let i = 0; i < 10 && (g.snap.pending || g.snap.stack.items.length); i++) {
      const x = q(g);
      if (x?.kind === 'choose_objects') answer(g, [one(g, 'Hulk')]); else if (x) answer(g, true); else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    fight(g, [one(g, 'Hulk')]);
    finish(g);
    expect(poison(g)).toBe(2);
  });

  it('a bite with deathtouch (Hunter\'s Talent with a Viper): the creature dies, nobody gets poison (not combat damage)', () => {
    const g = table(CARDS, [["Hunter's Talent", 'Fynn, the Fangbearer', 'Viper'], ['Hulk']], RECS);
    g.put(0, 'Fynn, the Fangbearer', 'Viper').put(1, 'Hulk').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand("Hunter's Talent"), pay: { self: true } });
    for (let i = 0; i < 12 && (g.snap.pending || g.snap.stack.items.length); i++) {
      const x = q(g);
      if (x?.kind === 'choose_objects') answer(g, x.among.includes(one(g, 'Viper')) ? [one(g, 'Viper')] : [one(g, 'Hulk', 1)]);
      else if (x) answer(g, x.kind === 'order_items' ? x.items.map((it) => it.id) : true);
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    expect(g.field('Hulk', 1)).toHaveLength(0);
    expect(poison(g)).toBe(0);
  });

  it('a deathtouch pinger: its damage kills a creature, and to a player it is not combat damage (no poison)', () => {
    const g = table(CARDS, [['Fynn, the Fangbearer', 'Pinger', 'Pinger'], ['Hulk']], RECS);
    g.put(0, 'Fynn, the Fangbearer', 'Pinger', 'Pinger').put(1, 'Hulk').act({ kind: 'start' });
    const [a, b] = g.field('Pinger');
    g.act({ kind: 'activate', seat: 0, iid: a, index: 1, targets: { t0: [{ iid: one(g, 'Hulk', 1) }] } });
    for (let i = 0; i < 6 && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.field('Hulk', 1)).toHaveLength(0);
    g.act({ kind: 'activate', seat: 0, iid: b, index: 1, targets: { t0: [{ seat: 1 }] } });
    for (let i = 0; i < 6 && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.t.players[1].life).toBe(39);
    expect(poison(g)).toBe(0);
  });
});

describe('poison', () => {
  it('toxic gives poison besides the damage; Bloated Contaminator (toxic 1, trample) then proliferates it', () => {
    const g = table(CARDS, [['Bloated Contaminator'], []], RECS);
    g.put(0, 'Bloated Contaminator').act({ kind: 'start' });
    fight(g, [one(g, 'Bloated Contaminator')]);
    finish(g);
    expect(g.t.players[1].life).toBe(36);
    expect(poison(g)).toBe(2);
  });

  it('infect: Inkmoth Nexus animated, attacking with Ohran Frostfang out: 1 poison from infect, 2 from Fynn, no life lost', () => {
    const g = table(CARDS, [['Fynn, the Fangbearer', 'Ohran Frostfang', 'Inkmoth Nexus', 'Forest'], []], RECS);
    g.put(0, 'Fynn, the Fangbearer', 'Ohran Frostfang', 'Inkmoth Nexus', 'Forest').act({ kind: 'start' });
    const nexus = one(g, 'Inkmoth Nexus');
    g.act({ kind: 'activate', seat: 0, iid: nexus, index: 1, pay: { self: true } } as never);
    for (let i = 0; i < 6 && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    fight(g, [nexus]);
    finish(g);
    expect(g.t.players[1].life).toBe(40);
    expect(poison(g)).toBe(3);
  });

  it('Venerated Rotpriest: a spell targeting your creature gives an opponent a poison counter', () => {
    const g = table(CARDS, [['Gift of the Viper', 'Venerated Rotpriest'], []], RECS);
    g.put(0, 'Venerated Rotpriest').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Gift of the Viper'), pay: { self: true } });
    for (let i = 0; i < 12 && (g.snap.pending || g.snap.stack.items.length); i++) {
      const x = q(g);
      if (x?.kind === 'choose_objects') answer(g, x.among.includes(one(g, 'Venerated Rotpriest')) ? [one(g, 'Venerated Rotpriest')] : x.among.slice(0, Math.max(1, x.min)));
      else if (x) answer(g, x.kind === 'choose_option' ? 0 : true);
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    expect(poison(g)).toBe(1);
  });

  it('proliferate (Cankerbloom) adds a poison counter to a poisoned opponent', () => {
    const g = table(CARDS, [['Cankerbloom', 'Forest'], []], RECS);
    g.put(0, 'Cankerbloom', 'Forest').act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'poison', seat: 1, delta: 3 }] });
    const c = one(g, 'Cankerbloom');
    g.act({ kind: 'activate', seat: 0, iid: c, index: 0, pay: { self: true } } as never);
    for (let i = 0; i < 10 && (g.snap.pending || g.snap.stack.items.length); i++) {
      const x = q(g);
      if (x?.kind === 'choose_modes') answer(g, ['2']);
      else if (x?.kind === 'choose_objects') answer(g, x.among.filter((id) => id === 'p1' || id.includes('1')).slice(0, x.max));
      else if (x) answer(g, x.kind === 'may' ? true : 0);
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    expect(poison(g)).toBe(4);
  });

  it('ten poison: that player loses (704.5c)', () => {
    const g = table(CARDS, [['Fynn, the Fangbearer', 'Viper'], []], RECS);
    g.put(0, 'Fynn, the Fangbearer', 'Viper').act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'poison', seat: 1, delta: 8 }] });
    fight(g, [one(g, 'Viper')]);
    finish(g);
    expect(poison(g)).toBe(10);
    expect(g.t.players[1].lost).toBeTruthy();
  });
});

describe('Pendelhaven (stats: power 1 and toughness 1)', () => {
  it('a 1/1 can be its target; a 1/2 cannot; the 1/1 gets +1/+2', () => {
    const g = table(CARDS, [['Pendelhaven', 'Viper', 'Dryad'], []], RECS);
    g.put(0, 'Pendelhaven', 'Viper', 'Dryad').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: one(g, 'Pendelhaven'), index: 1 });
    expect(q(g)).toMatchObject({ kind: 'choose_objects', among: [one(g, 'Viper')] });
    g.act({ kind: 'cancel', seat: 0 } as never);
    g.act({ kind: 'activate', seat: 0, iid: one(g, 'Pendelhaven'), index: 1, targets: { t0: [{ iid: one(g, 'Viper') }] } });
    for (let i = 0; i < 6 && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(pt(g, one(g, 'Viper'))).toBe('2/3');
  });
});
