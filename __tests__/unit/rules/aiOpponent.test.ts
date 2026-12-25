/**
 * The computer opponent (rules/ai/): each decision on its own, through the real engine, with
 * made-up cards. The opponent decides on its seat's view; every action it picks must go through
 * the engine without a refusal.
 */
import { apply } from '@/game';
import type { TableState } from '@/game/types';
import { viewFor } from '@/game/view';
import { aiStep, aiToMove } from '@/rules/ai/driver';
import { bottomPicks, keepable, mulliganStep } from '@/rules/ai/mulligan';
import { AiPlayer, snapOf } from '@/rules/ai/player';
import type { Opponent } from '@/rules/ai/types';
import { NORMAL } from '@/rules/ai/weights';
import type { RulesAction } from '@/rules/engine/live';
import type { Question } from '@/rules/stack/resolve';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Mountain: ['Basic Land — Mountain', '({T}: Add {R}.)'],
  'Grizzly Bears': ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  'Hill Brute': ['Creature — Giant', '', ['4', '4'], 4, '{3}{G}'],
  'Big Wurm': ['Creature — Wurm', '', ['6', '6'], 6, '{5}{G}'],
  'Field Mouse': ['Creature — Mouse', '', ['1', '1'], 1, '{G}'],
  'Sky Kite': ['Creature — Bird', 'Flying', ['2', '2'], 2, '{1}{G}'],
  Zap: ['Instant', 'Zap deals 3 damage to any target.', undefined, 1, '{R}'],
  'Cut Down': ['Sorcery', 'Destroy target creature.', undefined, 2, '{1}{G}'],
  'Odd Ritual': ['Sorcery', 'Rearrange the moons of a distant plane in a way nobody can read.', undefined, 1, '{G}'],
  'Odd Totem': ['Creature — Spirit', '{T}: Whisper to the moons in a way nobody can read.', ['1', '3'], 2, '{1}{G}'],
};

const start = (seats: string[][]) => new LiveTable(CARDS, seats).act({ kind: 'start', flow: 'auto' });
const ai = (g: LiveTable, seat = 0) => new AiPlayer(seat, g.behaviourOf);
const decide = (g: LiveTable, p: AiPlayer) => p.decide(viewFor(g.t, p.seat));
const withLife = (g: LiveTable, seat: number, life: number) => { g.t = { ...g.t, players: g.t.players.map((p) => (p.seat === seat ? { ...p, life } : p)) }; return g; };
const nameOf = (g: LiveTable, iid: string) => g.t.defs[g.t.cards[iid].defId].name;
/** Pass in main 1 until the attack question comes (the engine asks the active player). */
const toAttack = (g: LiveTable) => { g.act({ kind: 'pass', seat: 0 }); expect(g.question?.text).toMatch(/attack .*with which creatures/i); return g; };

describe('land drop', () => {
  it('plays a land from hand in its main phase, and the engine takes it', () => {
    const g = start([['Forest', 'Grizzly Bears'], []]);
    const a = decide(g, ai(g));
    expect(a).toMatchObject({ kind: 'play_land', iid: g.hand('Forest') });
    g.act(a!);
    expect(g.field('Forest')).toHaveLength(1);
  });

  it('a land that adds a colour it lacks first', () => {
    const g = start([['Forest', 'Forest', 'Mountain'], []]).put(0, 'Forest');
    expect(decide(g, ai(g))).toMatchObject({ kind: 'play_land', iid: g.hand('Mountain') });
  });

  it('no second land the same turn: it moves on to casting or passing', () => {
    const g = start([['Forest', 'Forest'], []]);
    const p = ai(g);
    g.act(decide(g, p)!);
    expect(decide(g, p)).toMatchObject({ kind: 'pass' });
  });
});

describe('casting', () => {
  it('casts what it can pay for, tapping its own lands', () => {
    const g = start([['Forest', 'Forest', 'Grizzly Bears', 'Hill Brute'], []]).put(0, 'Forest', 'Forest');
    const a = decide(g, ai(g));
    expect(a).toMatchObject({ kind: 'cast', iid: g.hand('Grizzly Bears') });
    g.act(a!);
    expect(g.stackNames()).toEqual(['Grizzly Bears']);
  });

  it('the highest-impact card it can afford', () => {
    const g = start([['Forest', 'Forest', 'Forest', 'Forest', 'Grizzly Bears', 'Hill Brute', 'Field Mouse'], []]).put(0, 'Forest', 'Forest', 'Forest', 'Forest');
    const a = decide(g, ai(g));
    expect(a).toMatchObject({ kind: 'cast', iid: g.hand('Hill Brute') });
    g.act(a!);
  });

  it('removal at the opponent\'s biggest creature', () => {
    const g = start([['Forest', 'Forest', 'Cut Down'], ['Grizzly Bears', 'Big Wurm']]).put(0, 'Forest', 'Forest').put(1, 'Grizzly Bears', 'Big Wurm');
    const p = ai(g);
    const a = decide(g, p);
    expect(a).toMatchObject({ kind: 'cast', iid: g.hand('Cut Down') });
    g.act(a!);
    // Asked for the target: the biggest threat.
    expect(g.snap.pending?.seat).toBe(0);
    const t = decide(g, p);
    expect(t).toMatchObject({ kind: 'answer' });
    expect(((t as Extract<RulesAction, { kind: 'answer' }>).answer as string[]).map((i) => nameOf(g, i))).toEqual(['Big Wurm']);
    g.act(t!);
  });

  it('burn is kept for creatures: not thrown at a player\'s face', () => {
    const g = start([['Mountain', 'Zap'], []]).put(0, 'Mountain');
    expect(decide(g, ai(g))).toMatchObject({ kind: 'pass' });
    const g2 = start([['Mountain', 'Zap'], ['Grizzly Bears']]).put(0, 'Mountain').put(1, 'Grizzly Bears');
    const p = ai(g2);
    g2.act(decide(g2, p)!);
    const t = decide(g2, p) as Extract<RulesAction, { kind: 'answer' }>;
    expect(t.answer).toEqual(g2.field('Grizzly Bears', 1));
  });

  it('no removal when the opponent has nothing to aim at', () => {
    const g = start([['Forest', 'Forest', 'Cut Down'], []]).put(0, 'Forest', 'Forest');
    expect(decide(g, ai(g))).toMatchObject({ kind: 'pass' });
  });
});

describe('cards the engine cannot read', () => {
  it('a spell whose effect the engine can\'t read is never cast', () => {
    const g = start([['Forest', 'Odd Ritual'], []]).put(0, 'Forest');
    expect(decide(g, ai(g))).toMatchObject({ kind: 'pass' });
  });

  it('an ability left by hand is never activated (the creature itself is still cast)', () => {
    const g = start([['Forest', 'Forest', 'Odd Totem'], []]).put(0, 'Forest', 'Forest');
    const p = ai(g);
    expect(decide(g, p)).toMatchObject({ kind: 'cast', iid: g.hand('Odd Totem') });
    const g2 = start([['Odd Totem'], []]).put(0, 'Odd Totem');
    g2.act({ kind: 'pass', seat: 0 }); // to combat; nothing attacks (a 1/3 utility creature), on to main 2
    const p2 = ai(g2);
    for (let i = 0; i < 5 && g2.t.step !== 'main2'; i++) { const a = decide(g2, p2); if (!a) break; g2.act(a); }
    expect(g2.t.step).toBe('main2');
    expect(decide(g2, p2)).toMatchObject({ kind: 'pass' });
  });
});

describe('attacks', () => {
  it('attacks an open board', () => {
    const g = toAttack(start([['Hill Brute'], []]).put(0, 'Hill Brute'));
    const a = decide(g, ai(g)) as Extract<RulesAction, { kind: 'answer' }>;
    expect(a.answer).toEqual(g.field('Hill Brute'));
    g.act(a);
  });

  it('does not attack into a blocker that kills it for nothing', () => {
    const g = toAttack(start([['Grizzly Bears'], ['Big Wurm']]).put(0, 'Grizzly Bears').put(1, 'Big Wurm'));
    expect((decide(g, ai(g)) as Extract<RulesAction, { kind: 'answer' }>).answer).toEqual([]);
  });

  it('a flyer attacks past ground blockers', () => {
    const g = toAttack(start([['Sky Kite'], ['Big Wurm']]).put(0, 'Sky Kite').put(1, 'Big Wurm'));
    expect((decide(g, ai(g)) as Extract<RulesAction, { kind: 'answer' }>).answer).toEqual(g.field('Sky Kite'));
  });

  it('all in when it is lethal through the best blocks, even if one attacker dies', () => {
    const g = start([['Grizzly Bears', 'Hill Brute'], ['Big Wurm']]).put(0, 'Grizzly Bears', 'Hill Brute').put(1, 'Big Wurm');
    withLife(g, 1, 2);
    toAttack(g);
    const a = decide(g, ai(g)) as Extract<RulesAction, { kind: 'answer' }>;
    expect([...(a.answer as string[])].sort()).toEqual([...g.field('Grizzly Bears'), ...g.field('Hill Brute')].sort());
  });

  it('keeps its blocker home when the swing back would kill it', () => {
    const g = start([['Sky Kite'], ['Big Wurm']]).put(0, 'Sky Kite').put(1, 'Big Wurm');
    withLife(g, 0, 6);
    toAttack(g);
    const p = ai(g);
    expect((decide(g, p) as Extract<RulesAction, { kind: 'answer' }>).answer).toEqual([]);
    expect(p.why).toMatch(/swing back/);
  });
});

describe('blocks', () => {
  /** Seat 0 attacks with `attackers`; the computer is seat 1, asked to block. */
  const attacked = (mine: string[], theirs: string[], life = 40) => {
    const g = start([theirs, mine]).put(0, ...theirs).put(1, ...mine);
    withLife(g, 1, life);
    toAttack(g);
    g.act({ kind: 'answer', seat: 0, answer: theirs.flatMap((n) => g.field(n, 0)) });
    // The defender with cards in hand gets a stop before blocks (it has none here): straight to the question.
    for (let i = 0; i < 3 && !(g.snap.pending?.seat === 1); i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 1 });
    expect(g.question?.text).toMatch(/block with which creatures/i);
    return g;
  };

  it('blocks with a creature that survives', () => {
    const g = attacked(['Field Mouse', 'Big Wurm'], ['Hill Brute']);
    const a = decide(g, ai(g, 1)) as Extract<RulesAction, { kind: 'answer' }>;
    expect(a.answer).toEqual(g.field('Big Wurm', 1));
    g.act(a);
  });

  it('no chump block while life is high', () => {
    const g = attacked(['Field Mouse'], ['Hill Brute']);
    expect((decide(g, ai(g, 1)) as Extract<RulesAction, { kind: 'answer' }>).answer).toEqual([]);
  });

  it('chump-blocks to prevent lethal', () => {
    const g = attacked(['Field Mouse'], ['Hill Brute'], 4);
    const a = decide(g, ai(g, 1)) as Extract<RulesAction, { kind: 'answer' }>;
    expect(a.answer).toEqual(g.field('Field Mouse', 1));
    g.act(a);
    expect(g.t.players[1].lost).toBeFalsy();
  });

  it('trades with an attacker worth as much', () => {
    const g = attacked(['Grizzly Bears'], ['Grizzly Bears']);
    expect((decide(g, ai(g, 1)) as Extract<RulesAction, { kind: 'answer' }>).answer).toEqual(g.field('Grizzly Bears', 1));
  });
});

describe('every question gets a legal answer', () => {
  const g = start([['Forest'], []]);
  const s = snapOf(viewFor(g.t, 0))!;
  const p = ai(g);
  const view = viewFor(g.t, 0);
  const objs = g.t.players[0].zones.library.slice(0, 4);
  const qs: Question[] = [
    { kind: 'may', seat: 0, text: 'You may draw a card.' },
    { kind: 'pay', seat: 0, costs: '{2}', text: 'Pay {2}?' },
    { kind: 'choose_objects', seat: 0, among: objs, min: 1, max: 2, text: 'Choose up to two' },
    { kind: 'choose_objects', seat: 0, among: objs, min: 2, max: 2, text: 'Sacrifice two' },
    { kind: 'choose_objects', seat: 0, among: ['p0', 'p1'], min: 1, max: 1, text: 'Target player' },
    { kind: 'order_library', seat: 0, cards: objs, away: 'bottom', text: 'Scry 4' },
    { kind: 'choose_option', seat: 0, options: ['a', 'b', 'c'], text: 'Choose one' },
    { kind: 'search', seat: 0, among: objs, unsure: [], max: 1, to: 'hand', text: 'Search' },
    { kind: 'number', seat: 0, text: 'Choose X' },
    { kind: 'dig', seat: 0, cards: objs, fit: objs.slice(0, 2), min: 0, max: 1, to: 'hand', rest: 'bottom', reveal: false, text: 'Look at the top four' },
    { kind: 'roll', seat: 0, sides: 6, text: 'Roll a d6' },
    { kind: 'choose_modes', seat: 0, options: ['x', 'y', 'z'], min: 1, max: 2, text: 'Choose one or two', unavailable: { 0: 'no target' } },
    { kind: 'order_items', seat: 0, items: [{ id: 'i1', label: 'A' }, { id: 'i2', label: 'B' }], text: 'Order' },
    { kind: 'divide', seat: 0, total: 3, parts: [{ id: 'p1', label: 'Ana' }], preset: [3], text: 'Divide' },
  ];
  it.each(qs.map((q) => [q.kind + ': ' + q.text, q] as const))('%s', (_n, q) => {
    const a = p.answer(view, q, s);
    switch (q.kind) {
      case 'may': case 'pay': expect(typeof a).toBe('boolean'); break;
      case 'choose_objects': expect(Array.isArray(a)).toBe(true); expect((a as string[]).length).toBeGreaterThanOrEqual(q.min); expect((a as string[]).length).toBeLessThanOrEqual(q.max); for (const x of a as string[]) expect(q.among).toContain(x); break;
      case 'order_library': { const o = a as { top: string[]; away: string[] }; expect([...o.top, ...o.away].sort()).toEqual([...q.cards].sort()); break; }
      case 'choose_option': expect(a).toBeGreaterThanOrEqual(0); expect(a).toBeLessThan(q.options.length); break;
      case 'search': expect((a as string[]).length).toBeLessThanOrEqual(q.max); break;
      case 'number': expect(Number.isInteger(a)).toBe(true); break;
      case 'dig': { const o = a as { top: string[]; away: string[] }; expect(o.top.length).toBeLessThanOrEqual(q.max); for (const x of o.top) expect(q.fit).toContain(x); expect([...o.top, ...o.away].sort()).toEqual([...q.cards].sort()); break; }
      case 'roll': expect(a).toBeGreaterThanOrEqual(1); expect(a).toBeLessThanOrEqual(6); break;
      case 'choose_modes': { const m = a as string[]; expect(m.length).toBeGreaterThanOrEqual(q.min); expect(m.length).toBeLessThanOrEqual(q.max); expect(m).not.toContain('0'); break; }
      case 'order_items': expect(a).toEqual(['i1', 'i2']); break;
      case 'divide': expect(a).toEqual([3]); break;
    }
  });
});

describe('the driver never lets the computer stall', () => {
  const opp = (decideFn: () => RulesAction | null): Opponent & { refused: string[] } => {
    const refused: string[] = [];
    return { seat: 0, decide: decideFn, noteRefusal: (k) => { refused.push(k); }, why: 'test', refused };
  };

  it('an action the engine refuses: noted, and it passes instead', () => {
    const g = start([['Forest'], ['Big Wurm']]);
    g.act({ kind: 'pass_level', seat: 0, level: 'computer' }); // (its first step sets this: not what is tested)
    const theirs = g.hand('Big Wurm', 1);
    const o = opp(() => ({ kind: 'cast', seat: 0, iid: theirs })); // not its card
    const step = aiStep(g.t, 0, o, g.behaviourOf)!;
    expect(step.action).toMatchObject({ kind: 'pass' });
    expect(step.refused).toBe(1);
    expect(o.refused).toEqual([`cast:${theirs}`]);
  });

  it('an opponent that throws: the plain choice', () => {
    const g = start([['Forest'], []]);
    g.act({ kind: 'pass_level', seat: 0, level: 'computer' }); // (its first step sets this: not what is tested)
    const o = opp(() => { throw new Error('bug'); });
    expect(aiStep(g.t, 0, o, g.behaviourOf)!.action).toMatchObject({ kind: 'pass' });
  });

  it('a question answered wrong: the engine\'s plain answer instead', () => {
    const g = start([['Forest', 'Forest', 'Cut Down'], ['Big Wurm']]).put(0, 'Forest', 'Forest').put(1, 'Big Wurm');
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Cut Down'), pay: { self: true } });
    expect(g.snap.pending?.seat).toBe(0);
    const o = opp(() => ({ kind: 'answer', seat: 0, answer: ['no-such-card'] }));
    const step = aiStep(g.t, 0, o, g.behaviourOf)!;
    expect(step.refused).toBe(1);
    expect(step.action?.kind === 'answer' || step.action?.kind === 'cancel').toBe(true);
  });

  it('the action cap: after so many actions in one window it passes', () => {
    const g = start([['Forest', 'Forest', 'Grizzly Bears'], []]).put(0, 'Forest', 'Forest');
    const p = new AiPlayer(0, g.behaviourOf, { weights: { ...NORMAL, maxActionsPerWindow: 0 } });
    expect(decide(g, p)).toMatchObject({ kind: 'pass' });
  });

  it('not its move: nothing', () => {
    const g = start([['Forest'], ['Forest']]);
    expect(aiToMove(g.t, 1)).toBe(false);
    expect(aiStep(g.t, 1, ai(g, 1), g.behaviourOf)).toBeNull();
  });

  it('never sees the other hand: it decides on its own view', () => {
    const g = start([['Forest'], ['Big Wurm', 'Cut Down']]);
    g.act({ kind: 'pass_level', seat: 0, level: 'computer' }); // (its first step sets this: not what is tested)
    let seen: TableState | null = null;
    const o = opp(() => null);
    o.decide = (v: TableState) => { seen = v; return null; };
    aiStep(g.t, 0, o, g.behaviourOf);
    const other = seen!.players[1].zones.hand;
    expect(other.every((i) => !seen!.cards[i])).toBe(true);
  });
});

describe('mulligans', () => {
  const table = (hand: string[]) => {
    const g = new LiveTable(CARDS, [hand, []]);
    g.t = { ...g.t, phase: 'mulligan', turn: 0 };
    return g;
  };

  it('keeps 2 to 5 lands', () => {
    const g = table(['Forest', 'Forest', 'Mountain', 'Grizzly Bears', 'Hill Brute', 'Field Mouse', 'Big Wurm']);
    expect(keepable(g.t, 0)).toBe(true);
    expect(mulliganStep(g.t, 0)?.events).toEqual([{ type: 'keep', seat: 0 }]);
  });

  it('mulligans a hand with no land, at most twice', () => {
    const g = table(['Grizzly Bears', 'Hill Brute', 'Field Mouse', 'Big Wurm', 'Sky Kite', 'Cut Down', 'Odd Totem']);
    expect(mulliganStep(g.t, 0)?.events[0]).toMatchObject({ type: 'mulligan', seat: 0 });
    g.t = { ...g.t, players: g.t.players.map((p) => (p.seat === 0 ? { ...p, mulligans: 2 } : p)) };
    expect(keepable(g.t, 0)).toBe(true);
  });

  it('puts the right number on the bottom: the most expensive spells', () => {
    const g = table(['Forest', 'Forest', 'Grizzly Bears', 'Hill Brute', 'Big Wurm', 'Field Mouse', 'Sky Kite']);
    g.t = { ...g.t, players: g.t.players.map((p) => (p.seat === 0 ? { ...p, kept: true, mulligans: 2, toBottom: 1 } : p)) };
    expect(bottomPicks(g.t, 0).map((i) => nameOf(g, i))).toEqual(['Big Wurm']);
    const step = mulliganStep(g.t, 0)!;
    const after = step.events.reduce(apply, g.t);
    expect(after.players[0].toBottom).toBe(0);
  });
});
