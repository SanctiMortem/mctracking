/**
 * Coverage, builder A: mechanics the deck cards needed (boast twice, attack caps, extra combat phases with a
 * restriction, Cases, harness, the Ring, face-down cards with set characteristics …), on the phone path.
 */
import type { CardBehaviour, CardBehaviour as CB } from '@/rules/behaviour/types';
import { behaviourFor } from '@/rules/engine/catalog';
import { looksAtTop } from '@/rules/engine/restrictions';
import RECORDS from '@/rules/data/records.json';
import { aiStep } from '@/rules/ai/driver';
import { AiPlayer } from '@/rules/ai/player';
import { canSee, viewFor } from '@/game/view';
import { type CardSpec, type LiveTable, type Q, chars, kw, life, nameOf, rec, settle, table } from './liveZonesKit';
import { orPlain } from './liveTable';

/** A council record by the card's name. */
const council = (name: string): CB => {
  const r = Object.values(RECORDS as unknown as Record<string, { name: string; faces: CB['faces'] }>).find((x) => x.name === name || x.name.startsWith(`${name} //`));
  if (!r) throw new Error(`no record for ${name}`);
  return rec(name, r.faces[0].abilities, r.faces.slice(1) as never);
};

type Answer = (q: Q, g: LiveTable) => unknown;
/** Answer questions with `answer` (undefined: nobody / the first option) and pass priority, until `stop`. */
function run(g: LiveTable, answer: Answer, stop: (g: LiveTable) => boolean, asked: string[] = []) {
  for (let i = 0; i < 160; i++) {
    if (stop(g)) return g;
    const s = g.snap;
    if (s.pending) {
      const q = g.question!;
      asked.push(`${s.pending.seat}: ${q.text}`);
      let a = answer(q, g);
      if (a === undefined) a = q.kind === 'choose_objects' ? q.among.slice(0, q.min) : q.kind === 'choose_option' ? 0 : q.kind === 'order_items' ? q.items.map((x) => x.id) : q.kind === 'divide' ? q.preset : true;
      g.act({ kind: 'answer', seat: s.pending.seat, answer: orPlain(q, a) });
      continue;
    }
    if (s.stack.priority === null) throw new Error(`nobody has priority in ${g.t.step}`);
    g.act({ kind: 'pass', seat: s.stack.priority });
  }
  throw new Error(`did not get there: ${g.t.step} ${g.snap.pending?.text ?? ''}`);
}
const at = (step: string, turn?: number) => (g: LiveTable) => g.t.step === step && !g.snap.pending && !g.snap.stack.items.length && (turn === undefined || g.t.turn === turn);
const named = (g: LiveTable, q: Q, ...list: string[]) => (q.kind === 'choose_objects' ? q.among.filter((i) => list.includes(nameOf(g, i))) : []);
/** Attack with these creatures (each at the option matching `whom`, when asked), block with those. */
const fight = (attackers: string[], blockers: string[] = [], whom: RegExp = /./): Answer => (q, g) => {
  if (/attack.* with which/.test(q.text)) return named(g, q, ...attackers);
  if (q.kind === 'choose_option' && /attacks? whom/.test(q.text)) return Math.max(0, q.options.findIndex((o) => whom.test(o)));
  if (/block with which/.test(q.text)) return named(g, q, ...blockers);
  if (q.kind === 'choose_objects' && /blocks which attackers/.test(q.text)) return q.among;
  return undefined;
};
/** A table with these hands and battlefields, started. */
function begin(cards: Record<string, CardSpec>, records: Record<string, CardBehaviour>, hands: string[][], fields: string[][]) {
  const g = table(cards, hands.map((h, i) => [...h, ...(fields[i] ?? [])]), records);
  fields.forEach((f, seat) => g.put(seat, ...f));
  g.act({ kind: 'start' });
  return g;
}
const abilityAt = (g: LiveTable, name: string, test: (a: CB['faces'][0]['abilities'][0]) => boolean) => g.behaviourOf(name)!.faces[0].abilities.findIndex(test);
void chars; void kw; void settle;

describe('boast twice each turn (702.142a)', () => {
  const CARDS: Record<string, CardSpec> = {
    Skald: ['Creature — Human', 'Boast — {1}: You gain 3 life.', ['2', '2'], 2],
    'Birgi, God of Storytelling': ['Legendary Creature — God', '', ['3', '3'], 3],
  };
  const RECS = { 'Birgi, God of Storytelling': council('Birgi, God of Storytelling') };
  const boast = (g: LiveTable, seat = 0) => ({ kind: 'activate' as const, seat, iid: g.field('Skald', seat)[0], index: abilityAt(g, 'Skald', (a) => a.kind === 'activated'), pay: { self: true } });

  it('with the static: twice, not three times, and only after attacking', () => {
    const g = begin(CARDS, RECS, [[], []], [['Skald', 'Birgi, God of Storytelling'], []]);
    expect(g.refusal(boast(g))).toMatch(/activate only if/);
    run(g, fight(['Skald']), at('main2'));
    for (let i = 0; i < 2; i++) { g.act(boast(g)); settle(g); }
    expect(life(g)[0]).toBe(46);
    expect(g.refusal(boast(g))).toMatch(/activate only 2 times each turn/);
  });

  it("an opponent's static changes nothing for you", () => {
    const g = begin(CARDS, RECS, [[], []], [['Skald'], ['Birgi, God of Storytelling']]);
    run(g, fight(['Skald']), at('main2'));
    g.act(boast(g)); settle(g);
    expect(g.refusal(boast(g))).toMatch(/activate only once each turn/);
  });
});

describe('no more than one creature can attack, or block, each combat (508.1c, 509.1b)', () => {
  const CARDS: Record<string, CardSpec> = { 'Silent Arbiter': ['Artifact Creature — Construct', '', ['1', '5'], 4], Wolf: ['Creature — Wolf', '', ['3', '3'], 3] };
  const RECS = { 'Silent Arbiter': council('Silent Arbiter') };

  it('two are refused with the reason, one attacks, whoever controls it', () => {
    const g = begin(CARDS, RECS, [[], [], []], [['Bear', 'Wolf'], ['Silent Arbiter'], []]);
    run(g, () => undefined, (x) => x.snap.pending?.kind === 'combat');
    g.act({ kind: 'answer', seat: 0, answer: named(g, g.question!, 'Bear', 'Wolf') });
    const asked: string[] = [];
    run(g, (q, t) => (/attack.* with which/.test(q.text) ? named(t, q, 'Bear', 'Wolf') : q.kind === 'choose_option' ? 0 : undefined), (x) => x.snap.pending?.text?.includes('Not allowed') === true, asked);
    expect(g.question!.text).toMatch(/No more than 1 creature can attack this combat \(Silent Arbiter\)/);
    run(g, fight(['Wolf'], [], /Ana/), at('main2'));
    expect(life(g)).toEqual([40, 37, 40]);
  });

  it('each defending player blocks with one at most (802.4b)', () => {
    const g = begin(CARDS, RECS, [[], []], [['Wolf', 'Silent Arbiter'], ['Bear', 'Ogre']]);
    run(g, fight(['Wolf']), (x) => x.t.step === 'declare_attackers' && x.snap.pending?.seat === 1);
    run(g, fight([], ['Bear', 'Ogre']), (x) => x.snap.pending?.text?.includes('Not allowed') === true);
    expect(g.question!.text).toMatch(/can't block with more than 1 creature this combat \(Silent Arbiter\)/);
    run(g, fight([], ['Ogre']), at('main2'));
    expect(life(g)).toEqual([40, 40]);
  });
});

describe('two chosen players whose creatures must attack each other (508.1d)', () => {
  const CARDS: Record<string, CardSpec> = { "The Brothers' War": ['Enchantment — Saga', '', undefined, 4], Wolf: ['Creature — Wolf', '', ['3', '3'], 3], Vow: ['Sorcery', '', undefined, 1] };
  const RECS = {
    // Chapter II alone, as a sorcery.
    Vow: rec('Vow', [{ kind: 'spell', effects: [{ kind: 'must_attack_each_other', who: 'target_player', count: 2, duration: 'until_your_next_turn' }] }]),
  };
  const cast = () => {
    const g = begin(CARDS, RECS, [['Vow'], [], []], [[], ['Bear'], ['Wolf']]);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Vow'), pay: { self: true } });
    run(g, (q) => (q.kind === 'choose_objects' && q.among.every((x) => /^p\d$/.test(x)) ? ['p1', 'p2'] : undefined), at('main1', 1));
    return g;
  };

  it('needs exactly two different players', () => {
    const g = begin(CARDS, RECS, [['Vow'], [], []], [[], [], []]);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Vow'), pay: { self: true } });
    const q = g.question as Extract<Q, { kind: 'choose_objects' }>;
    expect([q.min, q.max]).toEqual([2, 2]);
    expect(g.refusal({ kind: 'answer', seat: 0, answer: ['p1'] })).toBeTruthy();
  });

  it('each one is made to attack the other, until your next turn', () => {
    const g = cast();
    expect(g.snap.overlay.playerEffects?.map((e) => e.seat).sort()).toEqual([1, 2]);
    // Nobody wants to attack: the rule makes them (the engine sets a refused declaration right).
    run(g, fight([], [], /Cara/), at('main2', 2));
    expect(life(g)).toEqual([40, 40, 38]);
    run(g, fight([], [], /Ana/), at('main2', 3));
    expect(life(g)).toEqual([40, 37, 38]);
    run(g, () => undefined, at('main1', 4));
    expect(g.snap.overlay.playerEffects ?? []).toEqual([]);
  });

  it('a creature that arrives later is bound too (611.2c)', () => {
    const g = begin(CARDS, RECS, [['Vow'], ['Wolf'], []], [[], [], []]);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Vow'), pay: { self: true } });
    run(g, (q) => (q.kind === 'choose_objects' && q.among.every((x) => /^p\d$/.test(x)) ? ['p1', 'p2'] : undefined), at('main1', 1));
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [g.hand('Wolf', 1)], to: 'battlefield' }] });
    run(g, fight([], [], /Cara/), at('main2', 2));
    expect(life(g)).toEqual([40, 40, 37]);
  });
});

describe("a planeswalker that can't be attacked while attached (508.1c)", () => {
  const CARDS: Record<string, CardSpec> = { 'The Aetherspark': ['Legendary Artifact Planeswalker — Equipment', '', undefined, 4] };
  const RECS = { 'The Aetherspark': council('The Aetherspark') };
  const setUp = (attached: boolean) => {
    const g = begin(CARDS, RECS, [[], []], [['Bear'], ['The Aetherspark', 'Ogre']]);
    const spark = g.field('The Aetherspark', 1)[0];
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'counter', seat: 1, iid: spark, kind: 'loyalty', delta: 4 }, ...(attached ? [{ type: 'attach' as const, seat: 1, iid: spark, to: g.field('Ogre', 1)[0] }] : [])] });
    return g;
  };

  it('attached: only its controller is offered', () => {
    const g = setUp(true), asked: string[] = [];
    run(g, fight(['Bear']), at('main2'), asked);
    expect(asked.some((x) => /whom/.test(x))).toBe(false);
    expect(life(g)).toEqual([40, 38]);
  });

  it('not attached: it can be attacked', () => {
    const g = setUp(false);
    run(g, fight(['Bear'], [], /The Aetherspark/), at('main2'));
    expect(life(g)).toEqual([40, 40]);
    expect(g.t.cards[g.field('The Aetherspark', 1)[0]].counters.loyalty).toBe(2);
  });

  it('attached: combat damage by the equipped creature in your turn adds that many loyalty counters', () => {
    const g = begin(CARDS, RECS, [[], []], [['The Aetherspark', 'Bear'], []]);
    const spark = g.field('The Aetherspark')[0];
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid: spark, kind: 'loyalty', delta: 4 }, { type: 'attach', seat: 0, iid: spark, to: g.field('Bear')[0] }] });
    run(g, fight(['Bear']), at('main2'));
    expect(g.t.cards[spark].counters.loyalty).toBe(6);
    // Its −5, in the second main phase.
    const hand = g.t.players[0].zones.hand.length, index = abilityAt(g, 'The Aetherspark', (a) => a.kind === 'activated' && a.costs.some((c) => c.kind === 'loyalty' && c.amount === -5));
    g.act({ kind: 'activate', seat: 0, iid: spark, index });
    settle(g);
    expect(g.t.cards[spark].counters.loyalty).toBe(1);
    expect(g.t.players[0].zones.hand.length).toBe(hand + 2);
  });
});

describe('attacking with total power N or more, for the first time each turn (508.1, 508.3d)', () => {
  const CARDS: Record<string, CardSpec> = { 'Desert Were-Worm': ['Creature — Dragon Wurm', '', ['0', '5'], 6], Mountain: ['Basic Land — Mountain', '{T}: Add {R}.'], Giant: ['Creature — Giant', '', ['8', '8'], 6] };
  const RECS = { 'Desert Were-Worm': council('Desert Were-Worm') };
  const attacks = (field: string[], attackers: string[]) => {
    const g = begin(CARDS, RECS, [[], []], [field, []]);
    const asked: string[] = [];
    run(g, fight(attackers), at('main2'), asked);
    return { g, times: asked.filter((x) => /attack.* with which/.test(x)).length };
  };

  it('power 12 as declared: attackers untap and one more combat follows, not two', () => {
    const { g, times } = attacks(['Desert Were-Worm', 'Giant', 'Mountain', 'Mountain'], ['Desert Were-Worm', 'Giant']);
    expect(times).toBe(2);
    expect(life(g)[1]).toBe(40 - 24);
  });

  it('power 10: nothing', () => {
    const { g, times } = attacks(['Desert Were-Worm', 'Giant', 'Mountain'], ['Desert Were-Worm', 'Giant']);
    expect(times).toBe(1);
    expect(life(g)[1]).toBe(30);
  });
});

describe('an extra combat phase in which only some creatures can attack (500.8, 508.1c)', () => {
  const CARDS: Record<string, CardSpec> = { 'Bumi, Unleashed': ['Legendary Creature — Human Noble Ally', 'Trample', ['5', '4'], 5], Treefolk: ['Land Creature — Forest Dryad', '', ['1', '1']] };
  const RECS = { 'Bumi, Unleashed': council('Bumi, Unleashed') };

  it('only land creatures are offered in it, the others greyed with why; the next turn is free again', () => {
    const g = begin(CARDS, RECS, [[], []], [['Bumi, Unleashed', 'Treefolk', 'Bear'], []]);
    const offered: string[][] = [], left: string[] = [];
    run(g, (q, t) => {
      if (/attack.* with which/.test(q.text) && q.kind === 'choose_objects') { offered.push(q.among.map((i) => nameOf(t, i)).sort()); left.push(...Object.values(q.left ?? {})); return offered.length === 1 ? named(t, q, 'Bumi, Unleashed') : named(t, q, 'Treefolk'); }
      return undefined;
    }, at('main2'));
    expect(offered).toEqual([['Bear', 'Bumi, Unleashed', 'Treefolk'], ['Treefolk']]);
    expect(left.join()).toMatch(/Bear can't attack in this combat phase: only land creatures can \(Bumi, Unleashed\)/);
    expect(life(g)[1]).toBe(34);
    expect(g.snap.overlay.combatOnly).toBeUndefined();
    run(g, (q, t) => (/attack.* with which/.test(q.text) && q.kind === 'choose_objects' ? (offered.push(q.among.map((i) => nameOf(t, i)).sort()), []) : undefined), at('main2', 3));
    expect(offered[2]).toContain('Bear');
  });
});

describe("a face-down permanent that can't be turned face up (116.2b, 708)", () => {
  const CARDS: Record<string, CardSpec> = { Lurker: ['Creature — Beast', 'Morph {2}', ['4', '4'], 5], 'Unable to Scream': ['Enchantment — Aura', 'Enchant creature', undefined, 1], Reveal: ['Sorcery', '', undefined, 1] };
  const RECS = { 'Unable to Scream': council('Unable to Scream'), Reveal: rec('Reveal', [{ kind: 'spell', effects: [{ kind: 'turn_face_up', what: { quantifier: 'target', types: ['creature'], is: ['face_down'] } }] }]) };
  const setUp = (aura: boolean) => {
    const g = begin(CARDS, RECS, [['Reveal'], []], [['Lurker', 'Unable to Scream'], []]);
    const lurker = g.field('Lurker')[0], scream = g.field('Unable to Scream')[0];
    if (aura) g.act({ kind: 'manual', seat: 0, events: [{ type: 'attach', seat: 0, iid: scream, to: lurker }] });
    else g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [scream], to: 'exile' }] });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'flip', seat: 0, iid: lurker, faceDown: true }] });
    return { g, lurker };
  };

  it('neither its morph cost nor an effect turns it face up', () => {
    const { g, lurker } = setUp(true);
    expect(chars(g, lurker)).toMatchObject({ power: 0, toughness: 2 });
    expect(g.refusal({ kind: 'turn_face_up', seat: 0, iid: lurker, pay: { self: true } })).toMatch(/can't be turned face up \(Unable to Scream\)/);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Reveal'), pay: { self: true } });
    settle(g);
    run(g, () => undefined, at('main1'));
    expect(g.t.cards[lurker].faceDown).toBe(true);
  });

  it('without the Aura both work', () => {
    const { g, lurker } = setUp(false);
    g.act({ kind: 'turn_face_up', seat: 0, iid: lurker, pay: { self: true } });
    expect(g.t.cards[lurker].faceDown).toBeFalsy();
  });
});

describe('Cases: to solve, and what works only while solved (720.3, 702.169)', () => {
  const name = 'Case of the Locked Hothouse';
  const CARDS: Record<string, CardSpec> = { [name]: ['Enchantment — Case', '', undefined, 4], Forest: ['Basic Land — Forest', '{T}: Add {G}.'] };
  const RECS = { [name]: council(name) };
  const solved = (g: LiveTable, seat = 0) => g.t.cards[g.field(name, seat)[0]].chosen?.solved;
  const setUp = (lands: number) => begin(CARDS, RECS, [[], []], [[name, ...Array(lands).fill('Forest')], []]);

  it('six lands at the end step: not solved; seven: solved, and it stays so', () => {
    expect(solved(run(setUp(6), () => undefined, at('main1', 3)))).toBeUndefined();
    const g = run(setUp(7), () => undefined, (x) => x.t.turn === 2);
    expect(solved(g)).toBe('1');
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: g.field('Forest').slice(0, 5), to: 'graveyard' }] });
    run(g, () => undefined, at('main1', 3));
    expect(solved(g)).toBe('1');
  });

  it('checked again as it resolves (603.4): a land lost in answer stops it', () => {
    const g = run(setUp(7), () => undefined, (x) => x.t.step === 'end' && !!x.snap.stack.items.length);
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: g.field('Forest').slice(0, 1), to: 'graveyard' }] });
    run(g, () => undefined, (x) => x.t.turn === 2);
    expect(solved(g)).toBeUndefined();
  });

  it('only while solved the top card of the library can be seen and played', () => {
    const look = (done: boolean) => {
      const g = setUp(7);
      if (done) g.act({ kind: 'manual', seat: 0, events: [{ type: 'choose', seat: 0, iid: g.field(name)[0], key: 'solved', value: '1' }] });
      const forest = g.field('Forest')[0];
      g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [forest], to: 'library', position: 'top' } as never] });
      const top = g.t.players[0].zones.library[0];
      return { seen: looksAtTop({ table: g.t, overlay: g.snap.overlay }, (id) => (g.t.defs[id] ? g.behaviourOf(g.t.defs[id].name) : null), 0), refusal: g.refusal({ kind: 'play_land', seat: 0, iid: top }) };
    };
    expect(look(false)).toMatchObject({ seen: null, refusal: expect.any(String) });
    const yes = look(true);
    expect(yes.seen).toBe(name);
    expect(yes.refusal).toBeFalsy();
  });

  it('read from a card: "To solve —" and "Solved —" lines', () => {
    const b = behaviourFor({ id: 'case', name: 'Case of the Test', typeLine: 'Enchantment — Case', oracleText: 'To solve — You control three or more artifacts. (If unsolved, solve at the beginning of your end step.)\nSolved — Creatures you control get +1/+0.' } as never, {})!;
    expect(b.faces[0].abilities).toMatchObject([
      { kind: 'triggered', condition: { kind: 'and' }, effects: [{ kind: 'keyword_action', name: 'solve' }] },
      { kind: 'static', condition: { kind: 'solved' }, effect: { kind: 'pump_all' } },
    ]);
  });
});

describe('harness, and an ability there only while harnessed (701.64, 702.186)', () => {
  const name = 'The Soul Stone';
  const CARDS: Record<string, CardSpec> = { [name]: ['Legendary Artifact — Infinity Stone', 'Indestructible', undefined, 2] };
  const RECS = { [name]: council(name) };
  const dead = (g: LiveTable) => g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: g.field('Ogre'), to: 'graveyard' }] });

  it('exile a creature: harnessed, and each of your upkeeps returns one', () => {
    const g = begin(CARDS, RECS, [[], []], [[name, 'Bear', 'Ogre'], []]);
    dead(g);
    const stone = g.field(name)[0], index = abilityAt(g, name, (a) => a.kind === 'activated' && !a.isManaAbility);
    g.act({ kind: 'activate', seat: 0, iid: stone, index, pay: { self: true } });
    settle(g);
    run(g, () => undefined, at('main1', 1));
    expect(g.t.cards[stone].chosen?.harnessed).toBe('1');
    expect(g.field('Bear')).toHaveLength(0);
    run(g, () => undefined, at('main1', 2));
    expect(g.field('Ogre')).toHaveLength(0);
    run(g, () => undefined, at('main1', 3));
    expect(g.field('Ogre')).toHaveLength(1);
  });

  it('not harnessed: nothing triggers', () => {
    const g = begin(CARDS, RECS, [[], []], [[name, 'Ogre'], []]);
    dead(g);
    run(g, () => undefined, at('main1', 3));
    expect(g.field('Ogre')).toHaveLength(0);
  });
});

describe('the Ring tempts you (701.54)', () => {
  const RING = { kind: 'keyword_action', name: 'the ring tempts you', who: 'you', rule: '701.54' };
  const CARDS: Record<string, CardSpec> = {
    Lure: ['Sorcery', '', undefined, 1], Raider: ['Creature — Goblin', '', ['2', '2'], 2], Wall: ['Creature — Ogre', '', ['4', '4'], 4], Small: ['Creature — Cat', '', ['1', '5'], 1],
    Watcher: ['Creature — Halfling', '', ['0', '1'], 1], Thief: ['Sorcery', '', undefined, 1],
  };
  const spell = (...effects: unknown[]) => [{ kind: 'spell', effects }] as never;
  const RECS = {
    Lure: rec('Lure', spell(RING)),
    Watcher: rec('Watcher', [{ kind: 'triggered', event: { on: 'keyword_action', name: 'the ring tempts you', who: 'you' }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }] as never),
    Thief: rec('Thief', spell({ kind: 'gain_control', what: { quantifier: 'target', types: ['creature'] }, duration: 'end_of_turn' })),
  };
  const bearer = (g: LiveTable) => Object.values(g.t.cards).filter((c) => c.chosen?.ringBearer).map((c) => nameOf(g, c.iid));
  const count = (g: LiveTable, seat = 0) => g.snap.overlay.ringTempted?.[String(seat)] ?? 0;
  /** Cast one Lure and choose this creature. */
  const tempt = (g: LiveTable, who: string) => {
    g.act({ kind: 'cast', seat: 0, iid: g.t.players[0].zones.hand.find((i) => nameOf(g, i) === 'Lure')!, pay: { self: true } } as never);
    run(g, (q) => (/Ring-bearer/.test(q.text) ? named(g, q, who) : undefined), (x) => !x.snap.stack.items.length && !x.snap.pending);
  };
  const board = (mine: string[], theirs: string[], times: number, extra: string[][] = []) => {
    const g = begin(CARDS, RECS, [[...Array(4).fill('Lure'), 'Small'], ['Small', 'Small'], ...extra.map(() => [] as string[])], [mine, theirs, ...extra]);
    for (let i = 0; i < times; i++) tempt(g, 'Raider');
    return g;
  };

  it('one emblem, one bearer at a time, legendary; it triggers with no creature too (701.54a-d)', () => {
    const g = board(['Raider', 'Wall', 'Watcher'], [], 1);
    expect(bearer(g)).toEqual(['Raider']);
    expect(chars(g, g.field('Raider')[0])!.typeLine).toMatch(/^Legendary /);
    tempt(g, 'Wall');
    expect(bearer(g)).toEqual(['Wall']);
    expect(chars(g, g.field('Raider')[0])!.typeLine).not.toMatch(/Legendary/);
    expect(g.t.players[0].zones.command.filter((i) => nameOf(g, i) === 'The Ring')).toHaveLength(1);
    expect(count(g)).toBe(2);
    expect(count(g, 1)).toBe(0);
    expect(life(g)[0]).toBe(42);
    const none = board([], [], 1);
    expect([count(none), bearer(none)]).toEqual([1, []]);
  });

  it("creatures with greater power can't block it; an equal or smaller one can (701.54c)", () => {
    const g = board(['Raider'], ['Wall', 'Small'], 1);
    let blockers: string[] = [];
    run(g, (q, x) => { if (/block with which/.test(q.text) && q.kind === 'choose_objects') blockers = q.among.map((i) => nameOf(x, i)); return fight(['Raider'], ['Small'])(q, x); }, at('main2'));
    expect(blockers).toEqual(['Small']);
    expect(g.field('Small', 1)).toHaveLength(1); // only tempted once: nothing is sacrificed
  });

  it('tempted twice: attacking draws, then discards; three times: the blocker is sacrificed at end of combat', () => {
    const g = board(['Raider'], ['Small'], 3);
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: g.t.players[0].zones.hand.filter((i) => nameOf(g, i) === 'Small'), to: 'library', position: 'top' } as never] });
    const hand = g.t.players[0].zones.hand.length, yard = g.t.players[0].zones.graveyard.length;
    run(g, fight(['Raider'], ['Small']), (x) => x.t.step === 'end_of_combat' && !!x.snap.stack.items.length);
    expect([g.t.players[0].zones.hand.length, g.t.players[0].zones.graveyard.length]).toEqual([hand, yard + 1]);
    expect(g.field('Small', 1)).toHaveLength(1);
    run(g, () => undefined, at('main2'));
    expect(g.field('Small', 1)).toHaveLength(0);
    expect(g.field('Raider')).toHaveLength(1);
  });

  it('tempted four times, three players: combat damage makes each opponent lose 3 (701.54c)', () => {
    const g = board(['Raider'], [], 4, [[]]);
    run(g, fight(['Raider']), at('main2'));
    expect(life(g).slice(1).sort((a, b) => a - b)).toEqual([35, 37]);
  });

  it('another player gaining control ends it, for good (701.54a)', () => {
    const g = board(['Raider'], [], 1);
    const raider = g.field('Raider')[0];
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'control', seat: 1, iid: raider, controller: 1 }] });
    expect(bearer(g)).toEqual([]);
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'control', seat: 0, iid: raider, controller: 0 }] });
    expect(bearer(g)).toEqual([]);
  });

  it('the computer chooses its own bearer: one that can attack; a second one with its name is no trouble, only the bearer is legendary (701.54c, 704.5j)', () => {
    const g = begin(CARDS, { ...RECS, Lure: rec('Lure', spell({ ...RING, who: 'each_player' })) }, [['Lure'], []], [[], ['Raider', 'Raider', 'Wall']]);
    g.act({ kind: 'cast', seat: 0, iid: g.t.players[0].zones.hand[0], pay: { self: true } } as never);
    run(g, () => undefined, (x) => x.snap.pending?.seat === 1);
    const ai = new AiPlayer(1, g.behaviourOf);
    for (let i = 0; i < 4 && g.snap.pending?.seat === 1; i++) g.act(aiStep(g.t, 1, ai, g.behaviourOf)!.action!);
    expect(bearer(g)).toEqual(['Raider']);
    expect(g.field('Raider', 1)).toHaveLength(2);
  });

  it('the Saga: its first chapter tempts and stops a blocker while you control it', () => {
    const name = 'There and Back Again';
    const g = begin({ ...CARDS, [name]: ['Enchantment — Saga', '', undefined, 5] }, { ...RECS, [name]: council(name) }, [[name], []], [['Raider'], ['Small']]);
    g.act({ kind: 'cast', seat: 0, iid: g.t.players[0].zones.hand.find((i) => nameOf(g, i) === name)!, pay: { self: true } } as never);
    run(g, (q, x) => (q.kind === 'choose_objects' && /can't block/.test(q.text) ? named(x, q, 'Small') : undefined), (x) => count(x) === 1 && !x.snap.pending && !x.snap.stack.items.length);
    expect(bearer(g)).toEqual(['Raider']);
    run(g, fight(['Raider'], ['Small']), at('main2'));
    expect(life(g)[1]).toBe(38);
  });
});

describe("a creature's own attack triggers, heard and copied (603.2, 707.10)", () => {
  const name = 'Firebender Ascension';
  const CARDS: Record<string, CardSpec> = {
    [name]: ['Enchantment', '', undefined, 2], Archer: ['Creature — Elf', '', ['2', '2'], 2], Plain: ['Creature — Bear', '', ['2', '2'], 2], Drummer: ['Creature — Goblin', '', ['1', '1'], 2],
  };
  const RECS = {
    [name]: council(name),
    Archer: rec('Archer', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'this' } }, effects: [{ kind: 'damage', amount: 3, to: 'any_target' }] }] as never),
    // Hears every attack: only its own attack counts as "that creature attacking" causing it.
    Drummer: rec('Drummer', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'a', types: ['creature'], controller: 'you' } }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }] as never),
  };
  const quest = (g: LiveTable) => g.t.cards[g.field(name)[0]].counters.quest ?? 0;
  const with3 = (g: LiveTable) => g.act({ kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid: g.field(name)[0], kind: 'quest', delta: 3 }] });

  it('a quest counter for each such trigger, above it on the stack; none for a creature with no trigger', () => {
    const g = begin(CARDS, RECS, [[], []], [[name, 'Archer', 'Plain', 'Drummer'], []]);
    let stack: string[] = [];
    run(g, (q, x) => (/target/.test(q.text) && q.kind === 'choose_objects' ? ['p1'] : fight(['Archer', 'Plain'])(q, x)), (x) => { if (x.snap.stack.items.length > stack.length) stack = x.snap.stack.items.map((i) => i.source.name); return at('main2')(x); });
    expect(quest(g)).toBe(1); // the Archer's; the Drummer stayed home, so its triggers weren't its own attack
    expect(stack.at(-1)).toBe(name);
    expect(life(g)).toEqual([42, 33]);
    const h = begin(CARDS, RECS, [[], []], [[name, 'Plain', 'Drummer'], []]);
    run(h, fight(['Plain', 'Drummer']), at('main2'));
    expect(quest(h)).toBe(1); // two Drummer triggers, one of them for itself attacking
  });

  it('four counters: you may copy it, with a new target; "no" copies nothing (three players)', () => {
    for (const yes of [true, false]) {
      const g = begin(CARDS, RECS, [[], [], []], [[name, 'Archer'], [], []]);
      with3(g);
      let nth = 0;
      const asked: string[] = [];
      run(g, (q, x) => {
        if (q.kind === 'may') return yes;
        if (/target/i.test(q.text) && q.kind === 'choose_objects') return [nth++ ? 'p2' : 'p1'];
        return fight(['Archer'], [], /Ana/)(q, x);
      }, at('main2'), asked);
      expect(quest(g)).toBe(4);
      expect(asked.some((x) => /copy/i.test(x))).toBe(true);
      expect(life(g).reduce((a, b) => a + b, 0)).toBe(120 - 2 - 3 * (yes ? 2 : 1));
      if (yes) expect(life(g).slice(1).every((x) => x < 40)).toBe(true);
    }
  });

  it('the ability it copies is gone from the stack before then: it is copied as it last was there (608.2h, 707.10)', () => {
    const g = begin(CARDS, RECS, [[], []], [[name, 'Archer'], []]);
    with3(g);
    const answer: Parameters<typeof run>[1] = (q, x) => (q.kind === 'may' ? true : /new target/.test(q.text) ? [] : /target/i.test(q.text) && q.kind === 'choose_objects' ? ['p1'] : fight(['Archer'])(q, x));
    run(g, answer, (x) => !x.snap.pending && x.snap.stack.items.at(-1)?.source.name === name);
    const own = g.snap.stack.items.find((x) => x.source.name === 'Archer')!;
    g.act({ kind: 'fix', seat: 0, event: { type: 'fix_remove', seat: 0, id: own.id, reason: 'countered' } } as never);
    expect(g.snap.stack.items.some((x) => x.id === own.id)).toBe(false);
    run(g, answer, at('main2'));
    expect(life(g)[1]).toBe(40 - 2 - 3);
  });

  it("an opponent's attacking creature is not yours, and its own token firebends", () => {
    const g = begin(CARDS, RECS, [[name], []], [[], ['Archer']]);
    g.act({ kind: 'cast', seat: 0, iid: g.t.players[0].zones.hand[0], pay: { self: true } } as never);
    run(g, () => undefined, at('main1', 1));
    settle(g);
    expect(g.field('Soldier')).toHaveLength(1);
    run(g, (q, x) => (/target/i.test(q.text) && q.kind === 'choose_objects' ? ['p0'] : x.t.activeSeat === 1 ? fight(['Archer'])(q, x) : undefined), at('main1', 3));
    expect(life(g)[0]).toBe(35);
    expect(quest(g)).toBe(0);
    run(g, fight(['Soldier']), at('main2', 3));
    expect(quest(g)).toBe(1);
  });
});

describe('put onto the battlefield face down with set characteristics (708.2a, 708.5)', () => {
  const name = 'Cybership';
  const CARDS: Record<string, CardSpec> = {
    [name]: ['Artifact — Vehicle', 'Flying\nCrew 4', ['8', '8'], 6], Crew: ['Creature — Human', '', ['4', '4'], 4],
    Secret: ['Sorcery', '', undefined, 2], Morphling: ['Creature — Shapeshifter', 'Morph {1}', ['5', '5'], 5], Forge: ['Enchantment', '', undefined, 1], Mirror: ['Sorcery', '', undefined, 1],
  };
  const RECS = {
    [name]: council(name),
    Forge: rec('Forge', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'a', types: ['artifact'], subtypes: ['Cyberman'], controller: 'you' } }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }] as never),
    Mirror: rec('Mirror', [{ kind: 'spell', effects: [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'copy', types: [], copyOf: { quantifier: 'target', types: ['creature'], controller: 'you' } } }] }] as never),
  };
  /** Seat 1's top two cards are Secret and Morphling; seat 0's crewed Vehicle hits them. */
  const hit = () => {
    const g = begin(CARDS, RECS, [['Mirror'], ['Secret', 'Morphling'], []], [[name, 'Crew', 'Forge'], [], []]);
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: g.t.players[1].zones.hand, to: 'library', position: 'top' } as never] });
    const tops = g.t.players[1].zones.library.slice(0, 2);
    const index = g.behaviourOf(name)!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && a.keyword === 'crew');
    g.act({ kind: 'activate', seat: 0, iid: g.field(name)[0], index } as never);
    run(g, (q, x) => (/crew/i.test(q.text) && q.kind === 'choose_objects' ? named(x, q, 'Crew') : fight([name], [], /Ana/)(q, x)), at('main2'));
    return { g, tops };
  };

  it('both cards enter under your control as 2/2 Cyberman artifact creatures, whatever they are; they enter as that', () => {
    const { g, tops } = hit();
    expect(tops.map((i) => g.t.defs[g.t.cards[i].defId].name).sort()).toEqual(['Morphling', 'Secret']);
    for (const i of tops) {
      expect(g.t.cards[i]).toMatchObject({ faceDown: true, controller: 0, owner: 1 });
      expect(chars(g, i)).toMatchObject({ typeLine: 'Artifact Creature — Cyberman', power: 2, toughness: 2, name: '', colors: [] });
    }
    expect(life(g)[0]).toBe(42);
  });

  it('you may look at them; their owner and the third player may not (708.5)', () => {
    const { g, tops } = hit();
    for (const i of tops) expect([0, 1, 2].map((v) => canSee(g.t, i, v))).toEqual([true, false, false]);
    const shared = JSON.stringify([viewFor(g.t, 1), viewFor(g.t, 2)]);
    expect(shared).not.toMatch(/Secret|Morphling/);
  });

  it('one with morph turns face up for its morph cost and is only itself; a sorcery card stays down (708.8)', () => {
    const { g, tops } = hit();
    const [secret, morph] = ['Secret', 'Morphling'].map((n) => tops.find((i) => g.t.defs[g.t.cards[i].defId].name === n)!);
    expect(g.refusal({ kind: 'turn_face_up', seat: 0, iid: secret, pay: { self: true } } as never)).toBeTruthy();
    g.act({ kind: 'turn_face_up', seat: 0, iid: morph, pay: { self: true } } as never);
    settle(g);
    expect(chars(g, morph)).toMatchObject({ typeLine: 'Creature — Shapeshifter', power: 5, toughness: 5 });
  });

  it('a copy of one is a 2/2 Cyberman artifact creature too (707.2, 708.2)', () => {
    const { g, tops } = hit();
    g.act({ kind: 'cast', seat: 0, iid: g.t.players[0].zones.hand.find((i) => nameOf(g, i) === 'Mirror')!, pay: { self: true } } as never);
    run(g, (q) => (/target/i.test(q.text) && q.kind === 'choose_objects' ? [tops[0]] : undefined), (x) => !x.snap.stack.items.length && !x.snap.pending);
    const token = Object.values(g.t.cards).find((c) => c.isToken)!;
    expect(chars(g, token.iid)).toMatchObject({ typeLine: 'Artifact Creature Token — Cyberman', power: 2, toughness: 2 });
  });
});
