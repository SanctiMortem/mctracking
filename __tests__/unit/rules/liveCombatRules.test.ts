/**
 * Attack restrictions and costs (508.1) and combat damage (510, 702) at the table: attacking alone,
 * a cost to attack a player, planeswalkers, splitting attackers; first and double strike, trample
 * over blockers and planeswalkers, deathtouch, lifelink, damage by toughness, "as though it weren't
 * blocked", creatures that left combat, commander damage.
 */
import { apply } from '@/game';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Ogre: ['Creature — Ogre', '', ['3', '3']],
  Wolf: ['Creature — Wolf', '', ['2', '2']],
  Squire: ['Creature — Human', '', ['1', '1']],
  Page: ['Creature — Human', '', ['1', '1']],
  Hermit: ['Creature — Human', '', ['4', '4']],
  Pack: ['Creature — Wolf', '', ['3', '3']],
  Tollgate: ['Enchantment', ''],
  Sentry: ['Creature — Soldier', 'Vigilance', ['2', '2']],
  Charger: ['Creature — Horse', 'Haste', ['2', '2'], 1, '{G}'],
  Walker: ['Legendary Planeswalker — Test', ''],
  Duelist: ['Creature — Human', 'First strike', ['2', '2']],
  Fencer: ['Creature — Human', 'Double strike', ['2', '2']],
  Wurm: ['Creature — Wurm', 'Trample', ['6', '6']],
  Viper: ['Creature — Snake', 'Deathtouch, trample', ['4', '4']],
  Healer: ['Creature — Cleric', 'Lifelink', ['3', '3']],
  Turtle: ['Creature — Turtle', '', ['1', '5']],
  Tunneler: ['Creature — Mole', '', ['4', '4']],
  Chief: ['Legendary Creature — Orc', '', ['5', '5']],
  Bear: ['Creature — Bear', '', ['2', '2']],
};
const record = (name: string, abilities: unknown[]) => ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as unknown as CardBehaviour;
const stat = (effect: unknown) => ({ kind: 'static', effect });
const THIS = { quantifier: 'this' };
const RECORDS: Record<string, CardBehaviour> = {
  /** "can only attack alone". */
  Hermit: record('Hermit', [stat({ kind: 'cant', what: THIS, action: 'attack', detail: 'unless_alone' })]),
  /** "can't attack alone". */
  Pack: record('Pack', [stat({ kind: 'cant', what: THIS, action: 'attack', detail: 'alone' })]),
  /** "Creatures can't attack you unless their controller pays {2} for each creature attacking you." */
  Tollgate: record('Tollgate', [stat({ kind: 'cant', what: { quantifier: 'each', types: ['creature'] }, action: 'attack_you', unless: { who: 'its_controller', costs: [{ kind: 'mana', mana: '{2}' }] } })]),
  /** "assigns combat damage equal to its toughness rather than its power". */
  Turtle: record('Turtle', [stat({ kind: 'damage_by_toughness', what: THIS })]),
  /** "You may have it assign its combat damage as though it weren't blocked." */
  Tunneler: record('Tunneler', [stat({ kind: 'assign_as_unblocked', what: THIS })]),
};
function table(...seats: string[][]) {
  const g = new LiveTable(CARDS, seats, RECORDS);
  seats.forEach((names, seat) => g.put(seat, ...names));
  return g;
}
/** Pass until something is asked. */
function toQuestion(g: LiveTable) {
  for (let i = 0; i < 30 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
}
const answer = (g: LiveTable, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a } as never);
/** Answer everything by default until main 2 (damage dealt). */
function finish(g: LiveTable) {
  for (let i = 0; i < 30 && g.t.step !== 'main2'; i++) {
    const q = g.question;
    if (q) answer(g, q.kind === 'choose_objects' ? [] : q.kind === 'divide' ? q.preset : q.kind === 'pay' ? true : 0);
    else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  }
}
const life = (g: LiveTable, seat: number) => g.t.players[seat].life;

describe('attack restrictions (508.1c)', () => {
  it('"can only attack alone": with another attacker it is asked again; alone it attacks', () => {
    const g = table(['Hermit', 'Wolf'], []).act({ kind: 'start' });
    toQuestion(g);
    answer(g, [...g.field('Hermit'), ...g.field('Wolf')]);
    expect(g.question!.text).toMatch(/Not allowed: Hermit can only attack alone/);
    answer(g, g.field('Hermit'));
    finish(g);
    expect(life(g, 1)).toBe(36);
  });

  it('"can\'t attack alone": alone it is asked again; three times and it stays home, the game goes on', () => {
    const g = table(['Pack', 'Wolf'], []).act({ kind: 'start' });
    toQuestion(g);
    answer(g, g.field('Pack'));
    expect(g.question!.text).toMatch(/Not allowed: Pack can't attack alone/);
    answer(g, g.field('Pack'));
    answer(g, g.field('Pack'));
    finish(g);
    expect(life(g, 1)).toBe(40);
    expect(g.t.cards[g.field('Pack')[0]].tapped).toBe(false);
    // With the Wolf beside it, it attacks.
    const h = table(['Pack', 'Wolf'], []).act({ kind: 'start' });
    toQuestion(h);
    answer(h, [...h.field('Pack'), ...h.field('Wolf')]);
    finish(h);
    expect(life(h, 1)).toBe(35);
  });

  it('vigilance doesn\'t tap; a tapped creature isn\'t offered; a creature that came this turn isn\'t, unless it has haste', () => {
    const g = new LiveTable(CARDS, [['Sentry', 'Ogre', 'Charger', 'Bear', 'Forest'], []], RECORDS).put(0, 'Sentry', 'Ogre', 'Forest');
    g.t = apply(g.t, { type: 'tap', seat: 0, iids: g.field('Ogre'), tapped: true });
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Charger'), pay: { sources: [{ iid: g.field('Forest')[0], index: 0 }] } });
    toQuestion(g);
    while (g.t.step !== 'beginning_of_combat') { if (g.snap.pending) answer(g, []); else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); }
    toQuestion(g);
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0 });
    expect([...(g.question as { among: string[] }).among].sort()).toEqual([...g.field('Sentry'), ...g.field('Charger')].sort());
    answer(g, [...g.field('Sentry'), ...g.field('Charger')]);
    finish(g);
    expect(g.t.cards[g.field('Sentry')[0]].tapped).toBe(false);
    expect(g.t.cards[g.field('Charger')[0]].tapped).toBe(true);
    expect(life(g, 1)).toBe(36);
  });
});

describe('a cost to attack (508.1h)', () => {
  it('the attacking player is asked per attacker; paying lets it attack, not paying keeps it home', () => {
    const g = table(['Ogre', 'Wolf'], ['Tollgate']).act({ kind: 'start' });
    toQuestion(g);
    answer(g, [...g.field('Ogre'), ...g.field('Wolf')]);
    expect(g.question).toMatchObject({ kind: 'pay', seat: 0, costs: '{2}' });
    expect(g.question!.text).toMatch(/pay \{2\} for Ogre to attack Ana\? \(Tollgate/);
    answer(g, true);
    expect(g.question).toMatchObject({ kind: 'pay', seat: 0 });
    expect(g.question!.text).toMatch(/for Wolf to attack Ana/);
    answer(g, false);
    finish(g);
    // Only the Ogre attacked; the Wolf stayed untapped.
    expect(life(g, 1)).toBe(37);
    expect(g.t.cards[g.field('Wolf')[0]].tapped).toBe(false);
    expect(g.snap.notes.join(' | ')).toMatch(/Wolf doesn't attack: the cost wasn't paid/);
  });

  it('with three players only the attackers aimed at the taxing player are charged', () => {
    const g = table(['Ogre', 'Wolf'], ['Tollgate'], []).act({ kind: 'start' });
    toQuestion(g);
    answer(g, [...g.field('Ogre'), ...g.field('Wolf')]);
    answer(g, 2); // split them up
    answer(g, 0); // Ogre → Ana
    answer(g, 1); // Wolf → Cara
    expect(g.question).toMatchObject({ kind: 'pay', seat: 0 });
    expect(g.question!.text).toMatch(/for Ogre to attack Ana/);
    answer(g, true);
    finish(g);
    expect(life(g, 1)).toBe(37);
    expect(life(g, 2)).toBe(38);
  });
});

describe('whom to attack (508.1b)', () => {
  it('a planeswalker can be attacked: the damage comes off its loyalty, not its controller\'s life', () => {
    const g = table(['Ogre', 'Wolf'], ['Walker']);
    g.t = apply(g.t, { type: 'counter', seat: 1, iid: g.field('Walker', 1)[0], kind: 'loyalty', delta: 5 });
    g.act({ kind: 'start' });
    toQuestion(g);
    answer(g, [...g.field('Ogre'), ...g.field('Wolf')]);
    expect(g.question).toMatchObject({ kind: 'choose_option', options: ['All attack Ana', 'Split them up'] });
    answer(g, 1);
    expect(g.question).toMatchObject({ kind: 'choose_option', options: ['Ana', "Walker (Ana's planeswalker)"] });
    answer(g, 1); // Ogre → the planeswalker
    answer(g, 0); // Wolf → Ana
    finish(g);
    expect(g.t.cards[g.field('Walker', 1)[0]].counters.loyalty).toBe(2);
    expect(life(g, 1)).toBe(38);
  });

  it('attackers split between two opponents in one declaration', () => {
    const g = table(['Ogre', 'Wolf'], [], []).act({ kind: 'start' });
    toQuestion(g);
    answer(g, [...g.field('Ogre'), ...g.field('Wolf')]);
    answer(g, 2);
    answer(g, 1); // Ogre → Cara
    answer(g, 0); // Wolf → Ana
    finish(g);
    expect(life(g, 1)).toBe(38);
    expect(life(g, 2)).toBe(37);
  });
});

/** Gabo attacks with `attackers`; Ana blocks: [blocker, attacker] names, in order. */
function fight(g: LiveTable, attackers: string[], blocks: [string, string][], /** Gabo holds his priority once the blocks are made. */ hold = false) {
  toQuestion(g);
  answer(g, attackers.flatMap((n) => g.field(n)));
  if (hold) g.act({ kind: 'hold', seat: 0, on: true });
  if (!blocks.length) { if (g.question?.seat === 1) answer(g, []); return; }
  answer(g, blocks.map(([b]) => g.field(b, 1)[0]));
  for (const [, a] of blocks) {
    const q = g.question;
    if (q?.kind === 'choose_option' && q.seat === 1 && /blocks which attacker/.test(q.text)) answer(g, q.options.findIndex((o) => o.startsWith(a)));
  }
}

describe('combat damage (510)', () => {
  it('first strike (702.7b): it kills the blocker before the blocker deals its damage', () => {
    const g = table(['Duelist'], ['Wolf']).act({ kind: 'start' });
    fight(g, ['Duelist'], [['Wolf', 'Duelist']]);
    finish(g);
    expect(g.field('Wolf', 1)).toHaveLength(0);
    expect(g.field('Duelist')).toHaveLength(1);
  });

  it('double strike (702.4b): unblocked it deals its damage in both steps; the others once, in the second', () => {
    const g = table(['Fencer', 'Ogre', 'Wolf', 'Squire'], []).act({ kind: 'start' });
    fight(g, ['Fencer', 'Ogre', 'Wolf', 'Squire'], []);
    finish(g);
    expect(life(g, 1)).toBe(40 - 2 - 2 - 3 - 2 - 1);
    const dealt = g.snap.overlay.lastCombat?.dealt ?? [];
    expect(dealt.filter((d) => d.firstStrike).map((d) => d.sourceName)).toEqual(['Fencer']);
    expect(dealt.filter((d) => !d.firstStrike).map((d) => d.sourceName).sort()).toEqual(['Fencer', 'Ogre', 'Squire', 'Wolf']);
  });

  it('trample over two blockers (702.19b): lethal to each first; a division that skips one is asked again', () => {
    const g = table(['Wurm'], ['Squire', 'Wolf']).act({ kind: 'start' });
    fight(g, ['Wurm'], [['Squire', 'Wurm'], ['Wolf', 'Wurm']]);
    expect(g.question).toMatchObject({ kind: 'divide', seat: 0, total: 6, preset: [1, 2, 3] });
    answer(g, [0, 2, 4]);
    expect(g.question).toMatchObject({ kind: 'divide' });
    expect(g.question!.text).toMatch(/Not allowed: .*trample needs lethal damage on each blocker/);
    answer(g, [1, 2, 3]);
    finish(g);
    expect(life(g, 1)).toBe(37);
    expect(g.field('Squire', 1)).toHaveLength(0);
    expect(g.field('Wolf', 1)).toHaveLength(0);
  });

  it('deathtouch with trample (702.2c, 702.19b): one damage is lethal, the rest goes through', () => {
    const g = table(['Viper'], ['Ogre']).act({ kind: 'start' });
    fight(g, ['Viper'], [['Ogre', 'Viper']]);
    expect(g.question).toMatchObject({ kind: 'divide', total: 4, preset: [1, 3] });
    answer(g, [1, 3]);
    finish(g);
    expect(life(g, 1)).toBe(37);
    expect(g.field('Ogre', 1)).toHaveLength(0);
  });

  it('trample over a planeswalker\'s blocker (702.19c): the excess goes to the planeswalker it attacks', () => {
    const g = table(['Wurm'], ['Walker', 'Wolf']);
    g.t = apply(g.t, { type: 'counter', seat: 1, iid: g.field('Walker', 1)[0], kind: 'loyalty', delta: 6 });
    g.act({ kind: 'start' });
    toQuestion(g);
    answer(g, g.field('Wurm'));
    answer(g, 1); // the planeswalker
    answer(g, g.field('Wolf', 1));
    expect(g.question).toMatchObject({ kind: 'divide', total: 6, preset: [2, 4] });
    answer(g, [2, 4]);
    finish(g);
    expect(g.t.cards[g.field('Walker', 1)[0]].counters.loyalty).toBe(2);
    expect(life(g, 1)).toBe(40);
  });

  it('a planeswalker that left before damage: the creature attacking it deals no damage to its controller (506.4c)', () => {
    const g = table(['Ogre'], ['Walker', 'Wolf']);
    const walker = g.field('Walker', 1)[0];
    g.t = apply(g.t, { type: 'counter', seat: 1, iid: walker, kind: 'loyalty', delta: 6 });
    g.act({ kind: 'start' });
    toQuestion(g);
    answer(g, g.field('Ogre'));
    answer(g, 1);
    // Ana is asked for blocks: before answering, her planeswalker leaves.
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [walker], to: 'graveyard' }] });
    if (g.question?.kind === 'choose_objects') answer(g, []);
    finish(g);
    expect(life(g, 1)).toBe(40);
  });

  it('lifelink (702.15b): its controller gains as much as it deals', () => {
    const g = table(['Healer'], []).act({ kind: 'start' });
    fight(g, ['Healer'], []);
    finish(g);
    expect(life(g, 1)).toBe(37);
    expect(life(g, 0)).toBe(43);
  });

  it('"assigns combat damage equal to its toughness": a 1/5 deals 5', () => {
    const g = table(['Turtle'], []).act({ kind: 'start' });
    fight(g, ['Turtle'], []);
    finish(g);
    expect(life(g, 1)).toBe(35);
  });

  it('"as though it weren\'t blocked": its controller may send all of it to the player, or keep it on the blocker', () => {
    const g = table(['Tunneler'], ['Wolf']).act({ kind: 'start' });
    fight(g, ['Tunneler'], [['Wolf', 'Tunneler']]);
    expect(g.question).toMatchObject({ kind: 'divide', seat: 0, total: 4, preset: [0, 4] });
    answer(g, [0, 4]);
    finish(g);
    expect(life(g, 1)).toBe(36);
    expect(g.field('Wolf', 1)).toHaveLength(1);
    const h = table(['Tunneler'], ['Wolf']).act({ kind: 'start' });
    fight(h, ['Tunneler'], [['Wolf', 'Tunneler']]);
    answer(h, [4, 0]);
    finish(h);
    expect(life(h, 1)).toBe(40);
    expect(h.field('Wolf', 1)).toHaveLength(0);
  });

  it('a blocked attacker whose blocker left deals no damage (510.1c); a trampler deals all of it to the player (702.19e)', () => {
    const g = table(['Ogre', 'Wurm'], ['Squire', 'Page']).act({ kind: 'start' });
    fight(g, ['Ogre', 'Wurm'], [['Squire', 'Ogre'], ['Page', 'Wurm']]);
    // The damage is about to be dealt: both blockers leave first.
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [...g.field('Squire', 1), ...g.field('Page', 1)], to: 'graveyard' }] });
    finish(g);
    expect(life(g, 1)).toBe(34);
    expect(g.snap.overlay.damage[g.field('Ogre')[0]] ?? 0).toBe(0);
  });

  it('an attacker removed from combat deals and receives no damage (506.4)', () => {
    const g = table(['Ogre', 'Wolf'], ['Squire']).act({ kind: 'start' });
    fight(g, ['Ogre', 'Wolf'], [['Squire', 'Ogre']], true);
    expect(g.t.step).toBe('declare_blockers');
    const ogre = g.field('Ogre')[0];
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [ogre], to: 'hand' }] });
    finish(g);
    expect(life(g, 1)).toBe(38);
    expect(g.field('Squire', 1)).toHaveLength(1);
    expect(g.snap.overlay.damage[g.field('Squire', 1)[0]] ?? 0).toBe(0);
  });

  it('"you can\'t lose the game" (104.3): 21 commander damage doesn\'t eliminate that player until the rule is gone', () => {
    const g = new LiveTable({ ...CARDS, Guardian: ['Creature — Angel', '', ['0', '9']] }, [['Chief'], ['Guardian']], { ...RECORDS, Guardian: record('Guardian', [{ kind: 'static', effect: { kind: 'cant', who: 'you', action: 'lose' } }]) });
    g.put(0, 'Chief').put(1, 'Guardian');
    const chief = g.field('Chief')[0];
    g.t = { ...g.t, cards: { ...g.t.cards, [chief]: { ...g.t.cards[chief], commander: true } } };
    g.act({ kind: 'start' });
    fight(g, ['Chief'], []);
    finish(g);
    for (let turn = 0; turn < 5 && Math.max(0, ...Object.values(g.t.players[1].commanderDamage ?? {})) < 21; turn++) {
      g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
      for (let i = 0; i < 40 && g.t.activeSeat !== 1; i++) { if (g.question) answer(g, g.question.kind === 'choose_objects' ? [] : 0); else break; }
      g.act({ kind: 'advance', seat: 1, until: 'next_turn' });
      for (let i = 0; i < 40 && g.t.activeSeat !== 0; i++) { if (g.question) answer(g, g.question.kind === 'choose_objects' ? [] : 0); else break; }
      fight(g, ['Chief'], []);
      finish(g);
    }
    expect(Math.max(...Object.values(g.t.players[1].commanderDamage ?? {}))).toBeGreaterThanOrEqual(21);
    expect(g.t.players[1].lost).toBeFalsy();
  });

  it('commander damage (903.10a): tracked for a commander, face down too; not for another creature', () => {
    const g = table(['Chief', 'Bear'], []);
    const chief = g.field('Chief')[0];
    g.t = { ...g.t, cards: { ...g.t.cards, [chief]: { ...g.t.cards[chief], commander: true } } };
    g.act({ kind: 'start' });
    fight(g, ['Chief', 'Bear'], []);
    finish(g);
    expect(life(g, 1)).toBe(33);
    expect(Object.values(g.t.players[1].commanderDamage ?? {})).toEqual([5]);
    // Face down (a 2/2 with no name) it is still the commander: 2 more.
    const h = table(['Chief'], []);
    const c = h.field('Chief')[0];
    h.t = { ...h.t, cards: { ...h.t.cards, [c]: { ...h.t.cards[c], commander: true, faceDown: true } } };
    h.act({ kind: 'start' });
    toQuestion(h);
    answer(h, [c]);
    finish(h);
    expect(life(h, 1)).toBe(38);
    expect(Object.values(h.t.players[1].commanderDamage ?? {})).toEqual([2]);
  });
});

describe('a change made by hand while combat is being asked', () => {
  it('solo: a counter put by hand while "attack with which creatures?" is up keeps the question; all four attackers then deal their damage', () => {
    const g = new LiveTable(CARDS, [['Ogre', 'Wolf', 'Squire', 'Page']], RECORDS).put(0, 'Ogre', 'Wolf', 'Squire', 'Page').act({ kind: 'start' });
    toQuestion(g);
    const all = [...g.field('Ogre'), ...g.field('Wolf'), ...g.field('Squire'), ...g.field('Page')];
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0 });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid: g.field('Wolf')[0], kind: '+1/+1', delta: 2 }] });
    // The question is still on the phone (it used to vanish while the engine kept waiting for it).
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0 });
    expect([...(g.question as { among: string[] }).among].sort()).toEqual([...all].sort());
    answer(g, all);
    finish(g);
    expect(g.snap.overlay.goldfish?.life).toBe(40 - 3 - 4 - 1 - 1);
    expect((g.snap.overlay.lastCombat?.dealt ?? []).map((d) => d.sourceName).sort()).toEqual(['Ogre', 'Page', 'Squire', 'Wolf']);
  });

  it('a blocker moved away by hand while blocks are asked is no longer offered', () => {
    const g = table(['Ogre'], ['Squire', 'Page']).act({ kind: 'start' });
    toQuestion(g);
    answer(g, g.field('Ogre'));
    expect((g.question as { among: string[] }).among).toHaveLength(2);
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: g.field('Page', 1), to: 'graveyard' }] });
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 1, among: g.field('Squire', 1) });
  });
});
