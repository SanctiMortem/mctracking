/**
 * Blocking restrictions and requirements, against CR 509 and 702: who may block what (evasion
 * keywords, landwalk, "can't be blocked except by", "can't block"), rules about the whole
 * declaration (menace, "more than one", extra blocks, "can't block alone") and requirements
 * ("must be blocked if able", "all creatures able to block it do so"). A declaration that breaks
 * one is asked again with the reason, and set by the engine after three tries.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Squire: ['Creature — Human', '', ['1', '1'], 1, '{W}'],
  Page: ['Creature — Human', '', ['1', '1'], 1, '{W}'],
  Brute: ['Creature — Ogre', '', ['4', '4'], 3, '{2}{R}'],
  Rat: ['Creature — Rat', '', ['1', '1'], 1, '{B}'],
  Golem: ['Artifact Creature — Golem', '', ['2', '2'], 2, '{2}'],
  Bird: ['Creature — Bird', 'Flying', ['2', '2'], 2, '{1}{U}'],
  Spider: ['Creature — Spider', 'Reach', ['1', '4'], 2, '{1}{G}'],
  Shade: ['Creature — Shade', 'Shadow', ['2', '2'], 2, '{1}{B}'],
  Phantom: ['Creature — Spirit', 'Shadow', ['1', '1'], 1, '{U}'],
  Ghoul: ['Creature — Zombie', 'Fear', ['2', '2'], 2, '{1}{B}'],
  Bully: ['Creature — Orc', 'Intimidate', ['2', '2'], 2, '{1}{R}'],
  Sneak: ['Creature — Rogue', 'Skulk', ['2', '2'], 2, '{1}{U}'],
  Rider: ['Creature — Soldier', 'Horsemanship', ['2', '2'], 2, '{1}{W}'],
  Lancer: ['Creature — Soldier', 'Horsemanship', ['1', '1'], 1, '{W}'],
  Dryad: ['Creature — Dryad', 'Forestwalk', ['2', '2'], 2, '{1}{G}'],
  Wall: ['Creature — Wall', 'Defender', ['0', '4'], 1, '{W}'],
  Coward: ['Creature — Human', "This creature can't block.", ['2', '2'], 1, '{R}'],
  Glider: ['Creature — Drake', '', ['2', '2'], 2, '{1}{U}'],
  Eel: ['Creature — Fish', '', ['3', '3'], 2, '{1}{U}'],
  Lure: ['Creature — Beast', '', ['2', '2'], 2, '{1}{G}'],
  Siren: ['Creature — Siren', '', ['2', '2'], 2, '{1}{G}'],
  Hydra: ['Creature — Hydra', '', ['1', '6'], 3, '{2}{G}'],
  Legion: ['Creature — Soldier', '', ['1', '7'], 3, '{2}{W}'],
  Timid: ['Creature — Kobold', '', ['1', '1'], 1, '{R}'],
  Thug: ['Creature — Ogre', 'Menace', ['3', '3'], 3, '{2}{R}'],
  Runner: ['Creature — Goblin', '', ['2', '2'], 1, '{R}'],
  Climber: ['Creature — Wall', 'Defender', ['3', '3'], 2, '{1}{G}'],
};
const record = (name: string, abilities: unknown[]) => ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as unknown as CardBehaviour;
const stat = (effect: unknown) => ({ kind: 'static', effect });
const THIS = { quantifier: 'this' };
const RECORDS: Record<string, CardBehaviour> = {
  /** "can't be blocked except by creatures with flying". */
  Glider: record('Glider', [stat({ kind: 'cant', what: THIS, action: 'be_blocked', by: { quantifier: 'each', types: ['creature'], lacksKeyword: 'flying' } })]),
  /** "can't be blocked by more than one creature". */
  Eel: record('Eel', [stat({ kind: 'cant', what: THIS, action: 'be_blocked', detail: 'more_than_one' })]),
  /** "must be blocked if able". */
  Lure: record('Lure', [stat({ kind: 'must', what: THIS, action: 'be_blocked' })]),
  /** "All creatures able to block this creature do so." */
  Siren: record('Siren', [stat({ kind: 'must', what: THIS, action: 'be_blocked', all: true })]),
  /** "can block an additional creature each combat". */
  Hydra: record('Hydra', [stat({ kind: 'extra_block', what: THIS, amount: 1 })]),
  /** "can block any number of creatures". */
  Legion: record('Legion', [stat({ kind: 'extra_block', what: THIS, amount: 'any' })]),
  /** "can't block alone". */
  Timid: record('Timid', [stat({ kind: 'cant', what: THIS, action: 'block', detail: 'alone' })]),
  /** "can attack as though it didn't have defender". */
  Climber: record('Climber', [{ kind: 'keyword', name: 'defender', rule: '702.3' }, stat({ kind: 'attack_despite_defender', what: THIS })]),
};

/** A two-player table: Gabo's creatures attack, Ana's may block. Colours come from the mana cost (202.2). */
function table(mine: string[], theirs: string[]) {
  const g = new LiveTable(CARDS, [mine, theirs], RECORDS);
  for (const [name, spec] of Object.entries(CARDS)) if (g.t.defs[name]) g.t.defs[name].colors = [...new Set([...(spec[4] ?? '').matchAll(/[WUBRG]/g)].map((m) => m[0]))];
  return g.put(0, ...mine).put(1, ...theirs).act({ kind: 'start' });
}
const names = (g: LiveTable, iids: string[]) => iids.map((i) => g.t.defs[g.t.cards[i].defId].name).sort();
/** Gabo attacks with these; returns the names Ana is offered as blockers (none: she isn't asked). */
function offered(g: LiveTable, ...attackers: string[]): string[] {
  for (let i = 0; i < 8 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  g.act({ kind: 'answer', seat: 0, answer: attackers.flatMap((n) => g.field(n)) });
  const q = g.question;
  return q && q.seat === 1 && q.kind === 'choose_objects' ? names(g, q.among) : [];
}
/** Answer everything by default until main 2 (damage dealt). */
function finish(g: LiveTable) {
  for (let i = 0; i < 30 && g.t.step !== 'main2'; i++) {
    const q = g.question;
    if (q) g.act({ kind: 'answer', seat: q.seat, answer: q.kind === 'choose_objects' ? [] : q.kind === 'divide' ? q.preset : 0 } as never);
    else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  }
}

describe('who may block what (509.1b, 702)', () => {
  it('flying (702.9b): flyers and reach creatures may block it, the others may not', () => {
    expect(offered(table(['Bird'], ['Squire', 'Spider', 'Bird']), 'Bird')).toEqual(['Bird', 'Spider']);
  });
  it('shadow (702.28b): only shadow blocks shadow, and a shadow creature can\'t block one without', () => {
    expect(offered(table(['Shade'], ['Squire', 'Phantom']), 'Shade')).toEqual(['Phantom']);
    expect(offered(table(['Brute'], ['Squire', 'Phantom']), 'Brute')).toEqual(['Squire']);
  });
  it('fear (702.36b): only artifact and black creatures may block it', () => {
    expect(offered(table(['Ghoul'], ['Squire', 'Rat', 'Golem']), 'Ghoul')).toEqual(['Golem', 'Rat']);
  });
  it('intimidate (702.13b): only artifact creatures and creatures that share a colour with it', () => {
    expect(offered(table(['Bully'], ['Squire', 'Brute', 'Golem']), 'Bully')).toEqual(['Brute', 'Golem']);
  });
  it('skulk (702.118b): creatures with greater power can\'t block it', () => {
    expect(offered(table(['Sneak'], ['Squire', 'Brute', 'Golem']), 'Sneak')).toEqual(['Golem', 'Squire']);
  });
  it('horsemanship (702.31b): only creatures with horsemanship may block it', () => {
    expect(offered(table(['Rider'], ['Squire', 'Lancer', 'Bird']), 'Rider')).toEqual(['Lancer']);
  });
  it('landwalk (702.14c): can\'t be blocked while the defending player controls a land of that type', () => {
    expect(offered(table(['Dryad'], ['Squire']), 'Dryad')).toEqual(['Squire']);
    const g = table(['Dryad'], ['Squire', 'Forest']);
    expect(offered(g, 'Dryad')).toEqual([]);
    finish(g);
    expect(g.t.players[1].life).toBe(38);
  });
  it('"can\'t be blocked except by creatures with flying": only flyers are offered', () => {
    expect(offered(table(['Glider'], ['Squire', 'Spider', 'Bird']), 'Glider')).toEqual(['Bird']);
  });
  it('"can\'t block": never offered; a defender may block', () => {
    expect(offered(table(['Brute'], ['Coward', 'Wall']), 'Brute')).toEqual(['Wall']);
  });
  it('defender (702.3b) can\'t attack; "as though it didn\'t have defender" can', () => {
    const g = table(['Wall', 'Climber'], ['Squire']);
    for (let i = 0; i < 8 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0, among: g.field('Climber') });
  });
});

describe('rules about the whole block (509.1b)', () => {
  it('"can\'t be blocked by more than one creature": two blockers are asked again with the reason, one is fine', () => {
    const g = table(['Eel'], ['Squire', 'Page']);
    expect(offered(g, 'Eel')).toEqual(['Page', 'Squire']);
    g.act({ kind: 'answer', seat: 1, answer: [...g.field('Squire', 1), ...g.field('Page', 1)] });
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 1 });
    expect(g.question!.text).toMatch(/Not allowed: Eel can't be blocked by more than one creature/);
    g.act({ kind: 'answer', seat: 1, answer: g.field('Squire', 1) });
    finish(g);
    expect(g.t.players[1].life).toBe(40);
    expect(g.field('Squire', 1)).toHaveLength(0);
    expect(g.field('Page', 1)).toHaveLength(1);
  });

  it('menace three times wrong: the block is dropped, the attacker is unblocked, nothing is stuck', () => {
    const g = table(['Thug'], ['Squire', 'Page']);
    offered(g, 'Thug');
    for (let i = 0; i < 3; i++) g.act({ kind: 'answer', seat: 1, answer: g.field('Squire', 1) });
    finish(g);
    expect(g.t.players[1].life).toBe(37);
    expect(g.field('Squire', 1)).toHaveLength(1);
  });

  it('"can block an additional creature": one creature blocks two attackers; a third is refused', () => {
    const g = table(['Runner', 'Squire', 'Page'], ['Hydra']);
    offered(g, 'Runner', 'Squire', 'Page');
    g.act({ kind: 'answer', seat: 1, answer: g.field('Hydra', 1) });
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 1, min: 1, max: 2 });
    expect(g.question!.text).toMatch(/up to 2/);
    g.act({ kind: 'answer', seat: 1, answer: [...g.field('Runner'), ...g.field('Squire')] });
    finish(g);
    // Only the Page got through.
    expect(g.t.players[1].life).toBe(39);
  });

  it('"can block any number of creatures": it blocks all three', () => {
    const g = table(['Runner', 'Squire', 'Page'], ['Legion']);
    offered(g, 'Runner', 'Squire', 'Page');
    g.act({ kind: 'answer', seat: 1, answer: g.field('Legion', 1) });
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 1, max: 3 });
    g.act({ kind: 'answer', seat: 1, answer: [...g.field('Runner'), ...g.field('Squire'), ...g.field('Page')] });
    finish(g);
    expect(g.t.players[1].life).toBe(40);
  });

  it('"can\'t block alone": alone it is asked again; with another blocker it blocks', () => {
    const g = table(['Brute'], ['Timid', 'Squire']);
    offered(g, 'Brute');
    g.act({ kind: 'answer', seat: 1, answer: g.field('Timid', 1) });
    expect(g.question!.text).toMatch(/Not allowed: Timid can't block alone/);
    g.act({ kind: 'answer', seat: 1, answer: [...g.field('Timid', 1), ...g.field('Squire', 1)] });
    expect(g.question?.text ?? '').not.toMatch(/Not allowed/);
    finish(g);
    expect(g.t.players[1].life).toBe(40);
  });
});

describe('blocking requirements (509.1c)', () => {
  it('"must be blocked if able": no blocks is asked again with the reason; one blocker is enough', () => {
    const g = table(['Lure'], ['Squire', 'Page']);
    offered(g, 'Lure');
    g.act({ kind: 'answer', seat: 1, answer: [] });
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 1 });
    expect(g.question!.text).toMatch(/Not allowed: Lure must be blocked if able/);
    g.act({ kind: 'answer', seat: 1, answer: g.field('Page', 1) });
    finish(g);
    expect(g.t.players[1].life).toBe(40);
    expect(g.field('Page', 1)).toHaveLength(0);
    expect(g.field('Squire', 1)).toHaveLength(1);
  });

  it('"must be blocked if able", three times no: the engine sets a block and combat goes on', () => {
    const g = table(['Lure'], ['Squire']);
    offered(g, 'Lure');
    for (let i = 0; i < 3; i++) g.act({ kind: 'answer', seat: 1, answer: [] });
    finish(g);
    expect(g.t.players[1].life).toBe(40);
    expect(g.field('Squire', 1)).toHaveLength(0);
    expect(g.snap.notes.join(' | ')).toMatch(/the blocks were set the way the rules require/);
    expect(g.snap.notes.join(' | ')).toMatch(/Changed by the engine: Squire blocks Lure/);
  });

  it('a requirement never beats a restriction: nobody able to block it means no blocks are fine', () => {
    const g = table(['Lure'], ['Coward']);
    expect(offered(g, 'Lure')).toEqual([]);
    finish(g);
    expect(g.t.players[1].life).toBe(38);
  });

  it('"all creatures able to block it do so": one of two is asked again; a creature that can\'t block is left out', () => {
    const g = table(['Siren', 'Brute'], ['Squire', 'Page', 'Coward']);
    expect(offered(g, 'Siren', 'Brute')).toEqual(['Page', 'Squire']);
    g.act({ kind: 'answer', seat: 1, answer: g.field('Squire', 1) });
    g.act({ kind: 'answer', seat: 1, answer: 0 }); // blocks the Siren
    expect(g.question!.text).toMatch(/Not allowed: Page must block Siren if able/);
    // Blocking the Brute instead of the Siren doesn't obey it either.
    g.act({ kind: 'answer', seat: 1, answer: [...g.field('Squire', 1), ...g.field('Page', 1)] });
    g.act({ kind: 'answer', seat: 1, answer: 0 });
    g.act({ kind: 'answer', seat: 1, answer: 1 });
    expect(g.question!.text).toMatch(/Not allowed: Page must block Siren if able/);
    g.act({ kind: 'answer', seat: 1, answer: [...g.field('Squire', 1), ...g.field('Page', 1)] });
    g.act({ kind: 'answer', seat: 1, answer: 0 });
    g.act({ kind: 'answer', seat: 1, answer: 0 });
    finish(g);
    // The Brute was unblocked: 4 to Ana.
    expect(g.t.players[1].life).toBe(36);
  });

  it('walking the turn on past combat never skips a required block: the defender is asked instead of an error', () => {
    const g = table(['Lure'], ['Squire']);
    const action = { kind: 'advance' as const, seat: 0, until: 'main2' as const, attackers: [{ iid: g.field('Lure')[0], defender: 1 }] };
    expect(g.refusal(action)).toBeNull();
    g.act(action);
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 1, among: g.field('Squire', 1) });
  });
});
