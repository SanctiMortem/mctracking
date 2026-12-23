/**
 * Combat requirements the player can SEE before answering (508.1d, 509.1c): creatures that must attack
 * (a Kardur-style one-shot rule, "attacks each combat if able", an Aura that goads) carry a chip on the
 * board and come pre-picked in the attack question with the reason; blockers a "all creatures able to
 * block it do so" binds come pre-picked in the block question, the attacker they must block is offered
 * first and says so, and "must be blocked if able" is said in the question. A declaration that breaks a
 * requirement is still refused with the reason. Made-up cards only.
 */
import { apply } from '@/game';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { combatDuties } from '@/rules/engine/combat';
import { defaultAnswer } from '@/rules/engine/sandbox';
import type { Question } from '@/rules/stack/resolve';
import { dutyChips } from '@/components/table/combatDuties';
import { LiveTable, type CardSpec } from './liveTable';

const THIS = { quantifier: 'this' } as const;
const record = (name: string, abilities: unknown[]) => ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as unknown as CardBehaviour;
const stat = (effect: unknown) => ({ kind: 'static', effect });
const view = (g: LiveTable) => ({ table: g.t, overlay: g.snap.overlay });
const engine = (g: LiveTable) => ({ overlay: g.snap.overlay, behaviourOf: g.behaviourOf });
const answer = (g: LiveTable, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a } as never);
const run = (g: LiveTable, done: () => boolean) => {
  for (let i = 0; i < 300 && !done(); i++) {
    const q = g.question;
    if (q) answer(g, q.kind === 'choose_objects' ? [] : q.kind === 'divide' ? q.preset : q.kind === 'may' ? false : 0);
    else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  }
};

describe('must attack: on the card and pre-picked in the attack question', () => {
  const CARDS: Record<string, CardSpec> = {
    Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
    Peak: ['Basic Land — Mountain', '({T}: Add {R}.)'],
    Warlord: ['Legendary Creature — Demon', '', ['4', '3'], 4, '{4}'],
    Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
    Cub: ['Creature — Bear', '', ['1', '1'], 1, '{G}'],
    Berserker: ['Creature — Human Berserker', '', ['3', '1'], 2, '{1}{R}'],
  };
  const RECORDS = {
    // "When this enters, until your next turn, creatures your opponents control attack each combat if able and attack a player other than you if able."
    Warlord: record('Warlord', [{ kind: 'triggered', event: { on: 'enters', what: THIS }, effects: [{ kind: 'rule', rule: { kind: 'must', what: { quantifier: 'each', types: ['creature'], controller: 'opponent' }, action: 'attack', whom: 'opponent' }, duration: 'until_your_next_turn' }] }] as Ability[]),
    // "This creature attacks each combat if able."
    Berserker: record('Berserker', [stat({ kind: 'must', what: THIS, action: 'attack' })]),
  };

  it('a one-shot "attack each combat if able" rule: a chip on each creature it binds, and the attack question picks them with why', () => {
    const g = new LiveTable(CARDS, [['Warlord', 'Peak', 'Peak', 'Peak', 'Peak'], ['Bear', 'Cub'], ['Bear']], RECORDS);
    g.put(0, 'Peak', 'Peak', 'Peak', 'Peak').put(1, 'Bear').put(2, 'Bear');
    g.act({ kind: 'start' });
    for (const iid of g.field('Peak')) g.act({ kind: 'activate', seat: 0, iid, index: 0 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Warlord') });
    run(g, () => !g.snap.stack.items.length && !g.snap.pending);
    const cub = g.hand('Cub', 1);
    const e = { type: 'move' as const, seat: 1, iids: [cub], to: 'battlefield' as const };
    g.t = apply(g.t, e); g.log.push(e);
    const bear = g.field('Bear', 1)[0];
    // The board: each bound creature says so, with the card behind it; Gabo's own Warlord is not bound.
    const duties = combatDuties(view(g), g.behaviourOf);
    expect(duties.get(bear)?.[0]).toMatchObject({ kind: 'attack', whom: 'opponent', controller: 0, source: 'Warlord' });
    expect(duties.get(cub)).toHaveLength(1);
    expect(duties.has(g.field('Warlord')[0])).toBe(false);
    expect(dutyChips(g.t, bear, engine(g), 1)).toEqual([{ name: 'Must attack an opponent of Gabo', source: 'because of Warlord' }]);
    expect(dutyChips(g.t, bear, engine(g), 0)[0].name).toBe('Must attack one of your opponents');
    // Ana's turn: the attack question has them picked already, each with the reason.
    run(g, () => g.t.turn === 2 && g.t.step === 'main1');
    for (let i = 0; i < 8 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 1 });
    const q = g.question as Extract<Question, { kind: 'choose_objects' }>;
    expect(q).toMatchObject({ kind: 'choose_objects', seat: 1 });
    expect([...(q.preset ?? [])].sort()).toEqual([bear, cub].sort());
    expect(q.forced?.[bear]).toMatch(/Bear must attack an opponent of Gabo if able \(Warlord\)/);
    // "Let the engine choose" (and the away seat's default) is the pre-picked set.
    expect([...(defaultAnswer(q) as string[])].sort()).toEqual([bear, cub].sort());
    // Staying home is still refused with the reason.
    answer(g, []);
    expect(g.question?.text).toMatch(/Not allowed: Bear attacks each combat if able \(Warlord\)/);
  });

  it('printed "attacks each combat if able": a "Must attack" chip on it, and only it is pre-picked', () => {
    const g = new LiveTable(CARDS, [['Berserker', 'Bear'], ['Cub']], RECORDS).put(0, 'Berserker', 'Bear').put(1, 'Cub').act({ kind: 'start' });
    const berserker = g.field('Berserker')[0];
    expect(dutyChips(g.t, berserker, engine(g), 0)).toEqual([{ name: 'Must attack', source: 'because of Berserker' }]);
    expect(dutyChips(g.t, g.field('Bear')[0], engine(g), 0)).toEqual([]);
    for (let i = 0; i < 8 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    const q = g.question as Extract<Question, { kind: 'choose_objects' }>;
    expect(q.preset).toEqual([berserker]);
    expect(Object.keys(q.forced ?? {})).toEqual([berserker]);
    expect(q.text).toMatch(/Berserker attacks each combat if able/);
  });

  it('nothing binds anyone: no marks, no pre-picks (the usual case)', () => {
    const g = new LiveTable(CARDS, [['Bear'], ['Cub']], RECORDS).put(0, 'Bear').put(1, 'Cub').act({ kind: 'start' });
    expect(combatDuties(view(g), g.behaviourOf).size).toBe(0);
    for (let i = 0; i < 8 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    const q = g.question as Extract<Question, { kind: 'choose_objects' }>;
    expect(q.preset).toBeUndefined();
    expect(q.forced).toBeUndefined();
  });
});

describe('must block: pre-marked in the block question', () => {
  const CARDS: Record<string, CardSpec> = {
    Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
    Squire: ['Creature — Human', '', ['1', '1'], 1, '{W}'],
    Page: ['Creature — Human', '', ['1', '1'], 1, '{W}'],
    Brute: ['Creature — Ogre', '', ['4', '4'], 3, '{2}{R}'],
    Lure: ['Creature — Beast', '', ['2', '2'], 2, '{1}{G}'],
    Siren: ['Creature — Siren', '', ['2', '2'], 2, '{1}{G}'],
    Sentry: ['Creature — Soldier', '', ['1', '3'], 2, '{1}{W}'],
  };
  const RECORDS = {
    Lure: record('Lure', [stat({ kind: 'must', what: THIS, action: 'be_blocked' })]),
    Siren: record('Siren', [stat({ kind: 'must', what: THIS, action: 'be_blocked', all: true })]),
    // "This creature blocks each combat if able."
    Sentry: record('Sentry', [stat({ kind: 'must', what: THIS, action: 'block' })]),
  };
  const table = (mine: string[], theirs: string[]) => new LiveTable(CARDS, [mine, theirs], RECORDS).put(0, ...mine).put(1, ...theirs).act({ kind: 'start' });
  const attackWith = (g: LiveTable, ...names: string[]) => {
    for (let i = 0; i < 8 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    answer(g, names.flatMap((n) => g.field(n)));
    return g.question as Extract<Question, { kind: 'choose_objects' }>;
  };

  it('"all creatures able to block it do so": the able blockers are picked with why; the chip is on the attacker', () => {
    const g = table(['Brute', 'Siren'], ['Squire', 'Page']);
    expect(dutyChips(g.t, g.field('Siren')[0], engine(g), 1)).toEqual([{ name: 'All able must block it', source: 'because of Siren' }]);
    const q = attackWith(g, 'Brute', 'Siren');
    expect(q).toMatchObject({ kind: 'choose_objects', seat: 1 });
    const [squire, page] = [g.field('Squire', 1)[0], g.field('Page', 1)[0]];
    expect([...(q.preset ?? [])].sort()).toEqual([squire, page].sort());
    expect(q.forced?.[squire]).toMatch(/Squire must block Siren if able/);
    expect(q.text).toMatch(/Squire must block Siren if able/);
    // Each one is then asked whom it blocks: the Siren first, marked.
    answer(g, [squire, page]);
    const which = g.question as Extract<Question, { kind: 'choose_option' }>;
    expect(which.kind).toBe('choose_option');
    expect(which.options[0]).toMatch(/^Siren .*\(must block it\)/);
    expect(which.options[1]).not.toMatch(/must block it/);
  });

  it('"must be blocked if able": said in the question (one blocker is enough, so none is pre-picked); none is refused', () => {
    const g = table(['Lure'], ['Squire', 'Page']);
    const q = attackWith(g, 'Lure');
    expect(q.text).toMatch(/Lure must be blocked if able/);
    expect(q.preset).toBeUndefined();
    answer(g, []);
    expect(g.question?.text).toMatch(/Not allowed: Lure must be blocked if able/);
  });

  it('"blocks each combat if able": that blocker is pre-picked and has a chip; leaving it out is refused', () => {
    const g = table(['Brute'], ['Sentry', 'Squire']);
    const sentry = g.field('Sentry', 1)[0];
    expect(dutyChips(g.t, sentry, engine(g), 1)).toEqual([{ name: 'Must block', source: 'because of Sentry' }]);
    const q = attackWith(g, 'Brute');
    expect(q.preset).toEqual([sentry]);
    expect(q.forced?.[sentry]).toMatch(/Sentry blocks each combat if able/);
    answer(g, g.field('Squire', 1));
    expect(g.question?.text).toMatch(/Not allowed: Sentry blocks each combat if able/);
  });
});
