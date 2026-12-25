/**
 * Judges' council, area `pay`: costs paid while a spell or ability resolves (118.3, 118.12, 608.2d, 608.2g).
 * Real cards by name (their council records) and made-up ones; each test starts with the finding it closes.
 */
import { AiPlayer } from '../../../rules/ai/player';
import type { CardDef } from '../../../game/types';
import type { CardBehaviour } from '../../../rules/behaviour/types';
import { viewFor } from '../../../game/view';
import { Scene, eagerAnswer, type Placement } from '../../../rules/scripts/judge-sim/scene';
import type { Answer, Question } from '../../../rules/stack/resolve';

jest.setTimeout(120000);

/** Basic lands that tap for mana (the Scene's stock lands have no mana ability). */
const LANDS: CardDef[] = [['Forest', 'G'], ['Island', 'U'], ['Swamp', 'B'], ['Mountain', 'R'], ['Plains', 'W']].map(([n, c]) => ({ id: n, name: n, typeLine: `Basic Land — ${n}`, oracleText: `({T}: Add {${c}}.)`, imageNormal: null, imageSmall: null, faces: null, colors: [] } as CardDef));
const made = (name: string, typeLine: string, oracleText: string, extra: Partial<CardDef> = {}): CardDef => ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], manaCost: '{0}', manaValue: 0, ...extra });
type Ans = (q: Question) => Answer | undefined;
const answerOf = (q: Question, ans?: Ans): Answer => ans?.(q) ?? (q.kind === 'may' || q.kind === 'pay' ? true : eagerAnswer(q));

function step(s: Scene, ans: Ans | undefined, log: string[]) {
  const p = s.snap!;
  if (p.pending) {
    const q = s.question;
    if (q) log.push(`[${q.seat}] ${q.text}`);
    if (!s.act({ kind: 'answer', seat: p.pending.seat, answer: q ? answerOf(q, ans) : true } as never)) throw new Error(s.errors[s.errors.length - 1] ?? s.crashed);
  } else s.act({ kind: 'pass', seat: p.stack.priority ?? s.t.activeSeat } as never);
}
/** A table on turn 3, seat 0's first main phase. */
function scene(seats: Placement[], extra: CardDef[] = [], ans?: Ans, log: string[] = [], behaviours: Record<string, CardBehaviour> = {}) {
  const s = new Scene(seats, { extra: [...LANDS, ...extra], turn: 3, behaviours });
  s.start();
  for (let i = 0; i < 40 && s.t.step !== 'main1'; i++) step(s, ans, log);
  return s;
}
/** Answer (default: yes / the engine pays) and pass until the stack is empty; every question asked is logged. */
function drain(s: Scene, ans?: Ans, log: string[] = []) {
  for (let i = 0; i < 80 && (s.snap!.pending || s.snap!.stack.items.length); i++) step(s, ans, log);
  return log;
}
/** Pass until something is asked. */
const untilAsked = (s: Scene) => { for (let i = 0; i < 12 && !s.snap!.pending; i++) s.act({ kind: 'pass', seat: s.snap!.stack.priority! } as never); return s.question; };
function toTurn(s: Scene, turn: number, ans?: Ans, log: string[] = []) {
  for (let i = 0; i < 300 && !(s.t.turn === turn && s.t.step === 'main1' && !s.snap!.pending && !s.snap!.stack.items.length); i++) step(s, ans, log);
  return log;
}
const pick = (iid: string): Ans => (q) => (q.kind === 'choose_objects' && q.among.includes(iid) ? [iid] : undefined);
const tapped = (s: Scene, iid: string) => !!s.t.cards[iid].tapped;
const handSize = (s: Scene, seat = 0) => s.t.players[seat].zones.hand.length;
const poolOf = (s: Scene, seat = 0) => (s.snap?.pool?.[String(seat)] ?? {}) as Record<string, number>;
const treasures = (s: Scene, seat = 0) => s.t.players[seat].zones.battlefield.filter((x) => /Treasure/.test(s.name(x))).length;
const notes = (s: Scene) => [...s.notes, ...(s.snap?.notes ?? [])].join('\n');
/** A made-up enchantment: "whenever you cast a creature spell, …", as a council record would write it. */
const onCreature = (name: string, effects: unknown[]) => ({ def: made(name, 'Enchantment', ''), behaviour: { [name]: { name, faces: [{ name, abilities: [{ kind: 'triggered', event: { on: 'cast', who: 'you', what: { quantifier: 'a', noun: 'spell', types: ['creature'] } }, effects }] }] } as unknown as CardBehaviour } });
const lib = Array(8).fill('Island');
const answer = (s: Scene, a: Answer, seat = 0) => s.act({ kind: 'answer', seat, answer: a } as never);
const errorOf = (s: Scene) => s.errors[s.errors.length - 1] ?? '';

const GIFT = made('Lab Gift', 'Instant', 'Target player draws a card.');
const toOpp: Ans = (q) => (q.kind === 'choose_objects' && q.among.includes('p1') ? ['p1'] : undefined);
const visionary = (bf: string[], more: Partial<Placement> = {}, extra: CardDef[] = []) =>
  scene([{ hand: ['Lab Elf'], battlefield: ['Leaf-Crowned Visionary', ...bf], library: lib, ...more }, { library: lib }], extra);

describe('pay-01: "you may pay. If you do" (Leaf-Crowned Visionary)', () => {
  it('pay-01: the question names the cost and what it buys; the land is tapped, the card drawn, and everyone is told', () => {
    const s = visionary(['Forest']);
    s.cast('Lab Elf');
    const q = untilAsked(s)!;
    expect(q).toMatchObject({ kind: 'pay', seat: 0, costs: '{G}', mana: { cost: '{G}' }, buys: { pay: true, say: { do: 'draw', n: 1 } } });
    expect(q.text).toMatch(/Leaf-Crowned Visionary — pay \{G\} to draw a card\?$/);
    const forest = s.find('Forest', 0, 'battlefield');
    expect(answer(s, { sources: [{ iid: forest, index: 0 }] })).toBe(true);
    drain(s);
    expect([handSize(s), tapped(s, forest), poolOf(s).G ?? 0]).toEqual([1, true, 0]);
    expect(notes(s)).toMatch(/paid \{G\} for Leaf-Crowned Visionary/);
  });
  it('pay-01: a plain yes (an older app) makes the engine pay', () => {
    const s = visionary(['Forest']);
    s.cast('Lab Elf');
    drain(s);
    expect([handSize(s), tapped(s, s.find('Forest', 0, 'battlefield'))]).toEqual([1, true]);
  });
  it('pay-01: declined: nothing drawn, nothing tapped', () => {
    const s = visionary(['Forest']);
    s.cast('Lab Elf');
    drain(s, (q) => (q.kind === 'pay' ? false : undefined));
    expect([handSize(s), tapped(s, s.find('Forest', 0, 'battlefield'))]).toEqual([0, false]);
  });
  it.each([[[]], [['Island']]])('pay-01: with no way to make {G} (%j) it is not asked, and the note reads as for a no', (bf) => {
    const s = visionary(bf as string[]);
    s.cast('Lab Elf');
    expect(drain(s).filter((l) => /Visionary/.test(l))).toEqual([]);
    expect(handSize(s)).toBe(0);
    const said = (x: Scene) => notes(x).split('\n').filter((l) => /didn't pay/.test(l))[0];
    const no = visionary(['Forest']);
    no.cast('Lab Elf');
    drain(no, (q) => (q.kind === 'pay' ? false : undefined));
    expect(said(s)).toMatch(/didn't pay \{G\} for Leaf-Crowned Visionary/);
    expect(said(s)).toBe(said(no));
  });
  it('pay-01: floating mana is spent first', () => {
    const s = visionary(['Forest', 'Forest']);
    const [a, b] = s.all('Forest');
    s.act({ kind: 'activate', seat: 0, iid: a, index: 0 } as never);
    s.cast('Lab Elf');
    drain(s);
    expect([handSize(s), poolOf(s).G ?? 0, tapped(s, b)]).toEqual([1, 0, false]);
  });
  it('pay-01: the wrong sources pay nothing at all and the question stays (118.3)', () => {
    const s = visionary(['Forest', 'Island']);
    s.cast('Lab Elf');
    untilAsked(s);
    const island = s.find('Island', 0, 'battlefield');
    expect(answer(s, { sources: [{ iid: island, index: 0 }] })).toBe(false);
    expect(errorOf(s)).toMatch(/doesn't pay \{G\}/);
    expect(answer(s, { sources: [] })).toBe(false);
    expect([tapped(s, island), s.question?.kind]).toEqual([false, 'pay']);
    expect(poolOf(s).U ?? 0).toBe(0);
  });
  it('pay-01: "I paid another way" takes no mana and tells everyone', () => {
    const s = visionary(['Forest']);
    s.cast('Lab Elf');
    untilAsked(s);
    expect(answer(s, { self: true })).toBe(true);
    drain(s);
    expect([handSize(s), tapped(s, s.find('Forest', 0, 'battlefield'))]).toEqual([1, false]);
    expect(notes(s)).toMatch(/says they paid \{G\} themselves for Leaf-Crowned Visionary; the engine took no mana/);
  });
  it('pay-01: another player\'s land, or another player answering, is refused', () => {
    const s = scene([{ hand: ['Lab Elf'], battlefield: ['Leaf-Crowned Visionary', 'Forest'], library: lib }, { battlefield: ['Forest'], library: lib }]);
    s.cast('Lab Elf');
    untilAsked(s);
    expect(answer(s, { sources: [{ iid: s.find('Forest', 1, 'battlefield'), index: 0 }] })).toBe(false);
    expect(answer(s, { sources: [{ iid: s.find('Forest', 0, 'battlefield'), index: 0 }] }, 1)).toBe(false);
    // A phone can't send the engine's own record of a payment.
    expect(answer(s, { paid: true } as never)).toBe(false);
    expect(s.question?.kind).toBe('pay');
  });
  it('pay-01: a source the engine can\'t count for sure (it pays 1 life) is not "can\'t pay": still asked, and the mana can be made first', () => {
    const s = visionary(['Mana Confluence']);
    s.cast('Lab Elf');
    expect(untilAsked(s)?.kind).toBe('pay');
    expect(answer(s, true)).toBe(false); // the engine doesn't choose to pay life
    expect(s.act({ kind: 'activate', seat: 0, iid: s.find('Mana Confluence'), index: 0, color: 'G' } as never)).toBe(true);
    expect(answer(s, { sources: [] })).toBe(true);
    drain(s);
    expect([handSize(s), s.t.players[0].life]).toEqual([1, 39]);
  });
  it('pay-01: a card that makes mana from the hand: asked, and nothing public says so', () => {
    const SPIRIT = made('Lab Hand Spirit', 'Creature — Elf Spirit', 'Exile this card from your hand: Add {G}.', { power: '2', toughness: '2', manaCost: '{2}{G}', manaValue: 3 });
    const s = visionary([], { hand: ['Lab Elf', 'Lab Hand Spirit'] }, [SPIRIT]);
    s.cast('Lab Elf');
    expect(untilAsked(s)?.kind).toBe('pay');
    expect(JSON.stringify(s.snap!.pending)).not.toMatch(/unsure|cover|Hand Spirit/);
    const theirs = viewFor(s.t, 1);
    expect(JSON.stringify(theirs.rules)).not.toMatch(/unsure|Hand Spirit/);
    drain(s, (q) => (q.kind === 'pay' ? false : undefined));
    expect(notes(s)).toMatch(/didn't pay \{G\} for Leaf-Crowned Visionary/);
  });
  it('pay-01-b: Hellkite Charger with no mana attacks once; with seven lands it pays once and attacks twice', () => {
    const run = (bf: string[]) => {
      const s = scene([{ battlefield: ['Hellkite Charger', ...bf], library: lib }, { library: lib }]);
      const h = s.find('Hellkite Charger', 0, 'battlefield');
      let asked = 0;
      const ans: Ans = (q) => (q.kind === 'may' || q.kind === 'pay' ? ++asked <= 3 : q.kind === 'choose_objects' ? (q.among.includes(h) ? [h] : []) : undefined);
      for (let i = 0; i < 90 && s.t.turn === 3 && s.t.step !== 'end'; i++) { if (s.snap!.pending || s.snap!.stack.items.length) drain(s, ans); else s.act({ kind: 'pass', seat: s.snap!.stack.priority ?? 0 } as never); }
      return { asked, life: s.t.players[1].life, tapped: s.all('Mountain').filter((x) => tapped(s, x)).length };
    };
    expect(run([])).toEqual({ asked: 0, life: 35, tapped: 0 });
    expect(run(Array(7).fill('Mountain'))).toEqual({ asked: 1, life: 30, tapped: 7 });
  });
});

describe('pay-02: "unless that player pays" asked of another player', () => {
  const tithe = (lands: string[], extra: CardDef[] = [], card = 'Smothering Tithe') => {
    const s = scene([{ battlefield: [card], hand: ['Lab Gift'], library: lib }, { battlefield: lands, library: lib }], [GIFT, ...extra]);
    s.cast('Lab Gift');
    return s;
  };
  it('pay-02: Smothering Tithe: no mana, not asked, the Treasure is made', () => {
    const s = tithe([]);
    expect(drain(s, toOpp).filter((l) => /Smothering Tithe/.test(l))).toEqual([]);
    expect(treasures(s)).toBe(1);
    expect(notes(s)).toMatch(/didn't pay \{2\} for Smothering Tithe/);
  });
  it('pay-02: the payer is asked on their own seat, their lands are tapped, no Treasure', () => {
    const s = tithe(['Island', 'Island']);
    const log = drain(s, toOpp);
    expect(log.filter((l) => /^\[1\].*Smothering Tithe — pay \{2\}\? If not: .*Treasure/.test(l))).toHaveLength(1);
    expect(treasures(s)).toBe(0);
    expect(s.all('Island', 1).every((x) => tapped(s, x))).toBe(true);
  });
  it('pay-02: declined, the Treasure is made and nothing is tapped', () => {
    const s = tithe(['Island', 'Island']);
    drain(s, (q) => toOpp(q) ?? (q.kind === 'pay' ? false : undefined));
    expect(treasures(s)).toBe(1);
    expect(s.all('Island', 1).some((x) => tapped(s, x))).toBe(false);
  });
  // A made-up study and remora (the cards they stand for have no council record).
  const STUDY = made('Lab Study', 'Enchantment', 'Whenever an opponent casts a spell, you may draw a card unless that player pays {1}.');
  const REMORA = made('Lab Remora', 'Enchantment', 'Whenever an opponent casts a noncreature spell, you may draw a card unless that player pays {4}.');
  it.each([['Lab Study', 1], ['Lab Remora', 4]] as const)('pay-02: %s: the caster pays {%i} or its owner may draw', (card, n) => {
    for (const lands of [0, n]) for (const pays of [true, false]) {
      const s = scene([{ hand: ['Lab Rite'], battlefield: Array(lands).fill('Island'), library: lib }, { battlefield: [card], library: lib }], [STUDY, REMORA]);
      s.cast('Lab Rite');
      const log = drain(s, (q) => (q.kind === 'pay' ? pays : undefined));
      const paid = lands > 0 && pays;
      expect(log.filter((l) => l.startsWith('[0]') && l.includes(card))).toHaveLength(lands ? 1 : 0);
      expect(handSize(s, 1)).toBe(paid ? 0 : 1);
      expect(s.all('Island').filter((x) => tapped(s, x))).toHaveLength(paid ? n : 0);
    }
  });
  it('pay-02: Esper Sentinel asks for {X}, its power', () => {
    for (const lands of [[], ['Island']]) {
      const s = scene([{ hand: ['Lab Rite'], battlefield: lands, library: lib }, { battlefield: ['Esper Sentinel'], library: lib }]);
      s.cast('Lab Rite');
      const log = drain(s);
      expect(log.filter((l) => /Esper Sentinel — pay \{1\}/.test(l))).toHaveLength(lands.length);
      expect(handSize(s, 1)).toBe(lands.length ? 0 : 1);
    }
  });
});

describe('pay-03 (open-03): ward and "counter it unless its controller pays"', () => {
  const bolt = (bf: string[], warded: string, a?: Ans) => {
    const s = scene([{ hand: ['Lab Bolt'], battlefield: bf, library: lib }, { battlefield: [warded], library: lib }]);
    const t = s.find(warded, 1, 'battlefield');
    s.cast('Lab Bolt');
    const log = drain(s, (q) => a?.(q) ?? pick(t)(q));
    return { s, log, damage: s.snap!.overlay.damage[t] ?? 0 };
  };
  it.each(['Guardian Sunmare', 'Miirym, Sentinel Wyrm'])('pay-03: ward {2} (%s): countered without the mana, or when declined; with it the lands are tapped', (w) => {
    const none = bolt([], w);
    expect(none.damage).toBe(0);
    expect(none.log.filter((l) => /countered/.test(l))).toEqual([]);
    const no = bolt(['Mountain', 'Mountain'], w, (q) => (q.kind === 'pay' ? false : undefined));
    expect(no.damage).toBe(0);
    const yes = bolt(['Mountain', 'Mountain'], w);
    expect(yes.log.find((l) => /countered/.test(l))).toMatch(/pay \{2\}, or Lab Bolt is countered$/);
    expect(yes.damage).toBeGreaterThan(0);
    expect(yes.s.all('Mountain').every((x) => tapped(yes.s, x))).toBe(true);
  });
  it('pay-03: Izzet Charm: a caster with no lands is countered', () => {
    const s = scene([{ hand: ['Lab Rite'], library: lib }, { hand: ['Izzet Charm'], battlefield: ['Island', 'Mountain'], library: lib }]);
    s.cast('Lab Rite');
    s.act({ kind: 'pass', seat: 0 } as never);
    s.act({ kind: 'cast', seat: 1, iid: s.find('Izzet Charm', 1, 'hand'), pay: { self: true }, modes: [0] } as never);
    drain(s);
    expect(handSize(s)).toBe(0);
  });
  const bolted = (s: Scene, t: string, seat: number) => {
    for (let i = 0; i < 6 && s.snap!.stack.priority !== seat; i++) s.act({ kind: 'pass', seat: s.snap!.stack.priority! } as never);
    expect(s.cast('Lab Bolt', seat)).toBe(true);
    drain(s, pick(t));
    return s.snap!.overlay.damage[t] ?? 0;
  };
  it('pay-03-b: a face-down disguise creature, ward given by another permanent, ward on its controller\'s turn', () => {
    const s = scene([{ hand: ['Nervous Gardener'], library: lib }, { hand: ['Lab Bolt'], library: lib }]);
    const g = s.find('Nervous Gardener', 0, 'hand');
    s.act({ kind: 'cast', seat: 0, iid: g, pay: { self: true }, info: { faceDown: 'disguise' } } as never);
    drain(s);
    expect(s.t.cards[g].faceDown).toBe(true);
    expect(bolted(s, g, 1)).toBe(0);
    const f = scene([{ hand: ['Lab Bolt'], library: lib }, { battlefield: ['Flowering of the White Tree', 'Gix, Yawgmoth Praetor'], library: lib }]);
    expect(bolted(f, f.find('Gix, Yawgmoth Praetor', 1), 0)).toBe(0);
    const y = scene([{ battlefield: ['Yuna, Hope of Spira'], library: lib }, { hand: ['Lab Bolt'], library: lib }]);
    expect(bolted(y, y.find('Yuna, Hope of Spira', 0), 1)).toBe(0);
  });
});

describe('pay-04: Chain Lightning', () => {
  const chain = (mine: string[], theirs: string[]) => {
    const s = scene([{ hand: ['Chain Lightning'], battlefield: mine, library: lib }, { battlefield: theirs, library: lib }]);
    s.cast('Chain Lightning');
    const log = drain(s, (q) => (q.kind === 'choose_objects' ? [q.seat === 0 && q.among.includes('p1') ? 'p1' : q.among.includes('p0') ? 'p0' : q.among[0]] : undefined));
    return { life: s.t.players.map((p) => p.life), pays: log.filter((l) => /pay \{R\}\{R\}/.test(l)).length };
  };
  it('pay-04: nobody has {R}{R}: no copy is offered', () => expect(chain([], [])).toEqual({ life: [40, 37], pays: 0 }));
  it('pay-04: the copies end when the mana does', () => {
    const r = chain([], ['Mountain', 'Mountain']);
    expect(r.pays).toBe(1);
    expect(r.life[0] + r.life[1]).toBe(74);
  });
});

describe('pay-05, pay-06: costs that are not mana are taken whole or not offered', () => {
  it('pay-05: ward "sacrifice three" with one permanent: not offered, countered, nothing sacrificed', () => {
    const s = scene([{ hand: ['Lab Bolt'], battlefield: ['Lab Relic'], library: lib }, { battlefield: ['Valgavoth, Terror Eater'], library: lib }]);
    const v = s.find('Valgavoth, Terror Eater', 1, 'battlefield');
    s.cast('Lab Bolt');
    expect(drain(s, pick(v)).filter((l) => /sacrifice/.test(l))).toEqual([]);
    expect(s.zoneOf(s.find('Lab Relic', 0))).toBe('battlefield');
    expect(s.snap!.overlay.damage[v] ?? 0).toBe(0);
  });
  it('pay-06: Torment of Hailfire: one of the two is really taken; with neither, 3 life is lost unasked', () => {
    const s = scene([{ hand: ['Torment of Hailfire'], library: lib }, { battlefield: ['Lab Bear'], hand: ['Island'], library: lib }]);
    s.cast('Torment of Hailfire', 0, { info: { x: 1 } } as never);
    drain(s);
    const paid = Number(s.zoneOf(s.find('Lab Bear', 1)) !== 'battlefield') + Number(handSize(s, 1) === 0);
    expect([paid, s.t.players[1].life]).toEqual([1, 40]);
    const n = scene([{ hand: ['Torment of Hailfire'], library: lib }, { library: lib }]);
    n.cast('Torment of Hailfire', 0, { info: { x: 1 } } as never);
    expect(drain(n).filter((l) => l.startsWith('[1]'))).toEqual([]);
    expect(n.t.players[1].life).toBe(37);
  });
  it('pay-06: Jungle Basin returns an untapped Forest, or is sacrificed without one', () => {
    for (const land of ['Forest', 'Island']) {
      const s = scene([{ hand: ['Jungle Basin'], battlefield: [land], library: lib }, { library: lib }]);
      s.act({ kind: 'play_land', seat: 0, iid: s.find('Jungle Basin', 0, 'hand') } as never);
      const log = drain(s);
      expect(log.filter((l) => /Jungle Basin/.test(l))).toHaveLength(land === 'Forest' ? 1 : 0);
      expect(s.zoneOf(s.find('Jungle Basin', 0))).toBe(land === 'Forest' ? 'battlefield' : 'graveyard');
      if (land === 'Forest') expect(s.zoneOf(s.find('Forest', 0))).toBe('hand');
    }
  });
  it('pay-06: a cost of mana and life is all or nothing', () => {
    const pact = onCreature('Lab Pact', [{ kind: 'may', who: 'you', effects: [{ kind: 'pay', who: 'you', costs: [{ kind: 'mana', mana: '{1}' }, { kind: 'pay_life', amount: 2 }] }], ifDo: [{ kind: 'draw', who: 'you', amount: 1 }] }]);
    const run = (life: number, lands: string[]) => {
      const s = scene([{ hand: ['Lab Elf'], battlefield: ['Lab Pact', ...lands], library: lib }, { library: lib }], [pact.def], undefined, [], pact.behaviour);
      s.setup({ type: 'life', seat: 0, delta: life - 40 });
      s.cast('Lab Elf');
      const asked = drain(s).filter((l) => /Lab Pact/.test(l)).length;
      return [asked, handSize(s), s.t.players[0].life, s.all('Island').filter((x) => tapped(s, x)).length];
    };
    expect(run(40, ['Island'])).toEqual([1, 1, 38, 1]);
    expect(run(1, ['Island'])).toEqual([0, 0, 1, 0]);
    expect(run(40, [])).toEqual([0, 0, 40, 0]);
  });
});

describe('pay-07: cumulative upkeep with mana', () => {
  it('pay-07: Tombstone Stairwell without the mana is sacrificed unasked; with it, the Swamps are tapped', () => {
    const s = scene([{ battlefield: ['Tombstone Stairwell'], library: lib }, { library: lib }]);
    expect(toTurn(s, 5).filter((l) => /cumulative upkeep/.test(l))).toEqual([]);
    expect(s.zoneOf(s.find('Tombstone Stairwell', 0))).toBe('graveyard');
    const p = scene([{ battlefield: ['Tombstone Stairwell', 'Swamp', 'Swamp'], library: lib }, { library: lib }]);
    toTurn(p, 5);
    expect(p.zoneOf(p.find('Tombstone Stairwell', 0))).toBe('battlefield');
    expect(p.all('Swamp').every((x) => tapped(p, x))).toBe(true);
  });
});

describe('pay-08, pay-X01, pay-X02: mana made while the question is open', () => {
  it('pay-08: the question is still there after a land is tapped for it, and the floating mana pays', () => {
    const s = visionary(['Forest']);
    s.cast('Lab Elf');
    untilAsked(s);
    expect(s.act({ kind: 'activate', seat: 0, iid: s.find('Forest', 0, 'battlefield'), index: 0 } as never)).toBe(true);
    expect([s.snap!.pending?.kind, s.question?.kind, poolOf(s).G]).toEqual(['resolve', 'pay', 1]);
    answer(s, { sources: [] });
    drain(s);
    expect([handSize(s), poolOf(s).G ?? 0]).toEqual([1, 0]);
  });
  const TROVE = made('Lab Trove', 'Artifact', '{T}, Sacrifice this artifact: Add {G}.');
  const IMP = made('Lab Imp', 'Creature — Devil', 'Whenever you sacrifice a permanent, each opponent loses 1 life.', { power: '1', toughness: '1' });
  it('pay-X01: a trigger set off by making the mana waits for the resolution to finish (603.3)', () => {
    const s = visionary(['Lab Trove', 'Lab Imp'], {}, [TROVE, IMP]);
    s.cast('Lab Elf');
    untilAsked(s);
    expect(s.act({ kind: 'activate', seat: 0, iid: s.find('Lab Trove'), index: 0 } as never)).toBe(true);
    expect(s.snap!.stack.items.map((i) => i.source.name)).toEqual(['Lab Elf', 'Leaf-Crowned Visionary']);
    const lib0 = s.t.players[0].zones.library.length;
    answer(s, true);
    expect(s.t.players[0].zones.library.length).toBe(lib0 - 1);
    expect(s.snap!.stack.items.map((i) => i.source.name)).toEqual(['Lab Elf', 'Lab Imp']);
    expect(drain(s).filter((l) => /Visionary/.test(l))).toEqual([]);
    expect(s.t.players[1].life).toBe(39);
  });
  it('pay-X01-b: Mirkwood Bats waits for the Visionary when a Treasure token makes the mana', () => {
    const MINT = made('Lab Mint', 'Sorcery', 'Create a Treasure token.');
    const s = visionary(['Mirkwood Bats'], { hand: ['Lab Mint', 'Lab Elf'] }, [MINT]);
    s.cast('Lab Mint');
    drain(s);
    expect(s.t.players[1].life).toBe(39);
    const treasure = s.t.players[0].zones.battlefield.find((x) => s.t.cards[x].isToken)!;
    s.cast('Lab Elf');
    untilAsked(s);
    const hand = handSize(s);
    expect(s.act({ kind: 'activate', seat: 0, iid: treasure, index: 0, color: 'G' } as never)).toBe(true);
    expect(answer(s, true)).toBe(true);
    expect([handSize(s), s.t.players[1].life]).toEqual([hand + 1, 39]);
    expect(s.snap!.stack.items.map((i) => i.source.name)).toEqual(['Lab Elf', 'Mirkwood Bats']);
  });
  it('pay-X01: the same when the sheet itself sacrifices the source', () => {
    const s = visionary(['Lab Trove', 'Lab Imp'], {}, [TROVE, IMP]);
    s.cast('Lab Elf');
    untilAsked(s);
    expect(answer(s, { sources: [{ iid: s.find('Lab Trove'), index: 0 }] })).toBe(true);
    expect(s.snap!.stack.items.map((i) => i.source.name)).toEqual(['Lab Elf', 'Lab Imp']);
    drain(s);
    expect([handSize(s), s.t.players[1].life]).toEqual([1, 39]);
  });
  it('pay-X02: 0 life in the middle of a resolution: the player loses only once it has finished (704.4)', () => {
    const s = visionary(['Mana Confluence']);
    s.setup({ type: 'life', seat: 0, delta: -39 });
    s.cast('Lab Elf');
    untilAsked(s);
    s.act({ kind: 'activate', seat: 0, iid: s.find('Mana Confluence'), index: 0, color: 'G' } as never);
    expect([s.t.players[0].life, !!s.t.players[0].lost, s.question?.kind]).toEqual([0, false, 'pay']);
    const lib0 = s.t.players[0].zones.library.length;
    answer(s, { sources: [] });
    expect(s.t.players[0].zones.library.length).toBe(lib0 - 1);
    expect(s.t.players[0].lost).toBeTruthy();
  });
  it('pay-08: a land tapped by hand (B06-14) while another kind of question is open: it stays, and is answered as before', () => {
    const s = scene([{ hand: ['Thirst for Meaning', 'Lab Shrine', 'Island'], battlefield: ['Forest'], library: lib }, { battlefield: ['Island'], library: lib }]);
    s.cast('Thirst for Meaning');
    const q = untilAsked(s)!;
    expect(s.snap!.pending?.kind).toBe('resolve');
    // Its own player's land, then another player's: the asked player still sees the same question.
    expect(s.act({ kind: 'activate', seat: 0, iid: s.find('Forest', 0, 'battlefield'), index: 0 } as never)).toBe(true);
    expect(s.act({ kind: 'activate', seat: 1, iid: s.find('Island', 1, 'battlefield'), index: 0 } as never)).toBe(true);
    expect([s.question, poolOf(s).G, poolOf(s, 1).U]).toEqual([q, 1, 1]);
    expect(answer(s, true)).toBe(true);
    drain(s);
    expect(s.zoneOf(s.find('Lab Shrine'))).toBe('graveyard');
    expect(s.errors).toEqual([]);
  });
});

describe('pay-11: {X}, and a resolution that asks twice', () => {
const forge = onCreature('Lab Forge', [{ kind: 'may', who: 'you', effects: [{ kind: 'pay', who: 'you', costs: [{ kind: 'mana', mana: '{X}' }] }], ifDo: [{ kind: 'gain_life', who: 'you', amount: 'X' }] }]);
  it('pay-11: X is chosen with the payment and used by the effect; too much is refused', () => {
    const s = scene([{ hand: ['Lab Elf'], battlefield: ['Lab Forge', 'Island', 'Island', 'Island'], library: lib }, { library: lib }], [forge.def], undefined, [], forge.behaviour);
    s.cast('Lab Elf');
    expect(untilAsked(s)).toMatchObject({ kind: 'pay', mana: { cost: '{X}' } });
    const src = s.all('Island').map((iid) => ({ iid, index: 0 }));
    expect(answer(s, { sources: src, x: 4 })).toBe(false);
    expect(answer(s, { sources: src.slice(0, 2), x: 2 })).toBe(true);
    drain(s);
    expect([s.t.players[0].life, s.all('Island').filter((x) => tapped(s, x)).length]).toEqual([42, 2]);
  });
  it('pay-11: two payments in one resolution are each charged once', () => {
    const toll = onCreature('Lab Toll', [{ kind: 'unless_pays', who: 'each_opponent', costs: [{ kind: 'mana', mana: '{1}' }], effects: [{ kind: 'lose_life', who: 'that_player', amount: 1 }] }]);
    const s = new Scene([{ hand: ['Lab Elf'], battlefield: ['Lab Toll'], library: lib }, { battlefield: ['Island', 'Island'], library: lib }, { battlefield: ['Swamp', 'Swamp'], library: lib }, { library: lib }], { extra: [...LANDS, toll.def], turn: 1, behaviours: toll.behaviour });
    s.start();
    for (let i = 0; i < 40 && s.t.step !== 'main1'; i++) step(s, undefined, []);
    s.cast('Lab Elf');
    const log = drain(s);
    expect(log.filter((l) => /Lab Toll/.test(l)).map((l) => l.slice(0, 3))).toEqual(['[1]', '[2]']);
    expect(s.t.players.map((p) => p.life)).toEqual([40, 40, 40, 39]);
    expect([s.all('Island', 1), s.all('Swamp', 2)].map((x) => x.filter((y) => tapped(s, y)).length)).toEqual([1, 1]);
  });
});

describe('pay-10: the words of the question', () => {
  it('pay-10: the cost is said in words, not by its kind', () => {
    const basin = scene([{ hand: ['Jungle Basin'], battlefield: ['Forest'], library: lib }, { library: lib }]);
    basin.act({ kind: 'play_land', seat: 0, iid: basin.find('Jungle Basin', 0, 'hand') } as never);
    expect(untilAsked(basin)?.text).toMatch(/Jungle Basin — return an untapped Forest to .*hand\? If not: /i);
    // Buying nothing, but losing something without it: the question says what.
    const debt = onCreature('Lab Debt', [{ kind: 'may', who: 'you', effects: [{ kind: 'pay', who: 'you', costs: [{ kind: 'mana', mana: '{1}' }] }], ifNot: [{ kind: 'lose_game', who: 'you' }] }]);
    const d = scene([{ hand: ['Lab Elf'], battlefield: ['Lab Debt', 'Island'], library: lib }, { library: lib }], [debt.def], undefined, [], debt.behaviour);
    d.cast('Lab Elf');
    expect(untilAsked(d)).toMatchObject({ text: 'You: Lab Debt — pay {1}? If not: you lose the game', buys: { pay: false } });
    const thirst = scene([{ hand: ['Thirst for Meaning', 'Lab Shrine', 'Island'], library: lib }, { library: lib }]);
    thirst.cast('Thirst for Meaning');
    expect(untilAsked(thirst)?.text).toMatch(/Thirst for Meaning — discard an enchantment card\? If not: /);
  });
});

describe('pay-09: the computer', () => {
  const drainAi = (s: Scene, ai: AiPlayer, other: Ans = () => undefined) => {
    for (let i = 0; i < 60; i++) {
      const p = s.snap!;
      if (p.pending) { if (p.pending.seat === ai.seat) { if (!s.act(ai.decide(viewFor(s.t, ai.seat)) as never)) throw new Error(errorOf(s)); } else answer(s, other(s.question!) ?? eagerAnswer(s.question!), p.pending.seat); continue; }
      if (!p.stack.items.length) return;
      s.act({ kind: 'pass', seat: p.stack.priority! } as never);
    }
  };
  it('pay-09: with no mana it draws nothing; with a Forest it taps it and draws', () => {
    for (const bf of [[], ['Forest']]) {
      const s = visionary(bf);
      s.cast('Lab Elf');
      drainAi(s, new AiPlayer(0, s.behaviourOf));
      expect(handSize(s)).toBe(bf.length);
      if (bf.length) expect(tapped(s, s.find('Forest', 0, 'battlefield'))).toBe(true);
    }
  });
  it('pay-09: pays Smothering Tithe with two Islands, not with one', () => {
    for (const n of [1, 2]) {
      const s = scene([{ battlefield: ['Smothering Tithe'], hand: ['Lab Gift'], library: lib }, { battlefield: Array(n).fill('Island'), library: lib }], [GIFT]);
      s.cast('Lab Gift');
      drainAi(s, new AiPlayer(1, s.behaviourOf), toOpp);
      expect(treasures(s)).toBe(n === 2 ? 0 : 1);
      expect(s.all('Island', 1).filter((x) => tapped(s, x))).toHaveLength(n === 2 ? 2 : 0);
    }
  });
});

describe('sims-02: "you may tap two untapped creatures"', () => {
  it('sims-02: Kitt Kanto with one other creature can\'t (608.2d), with two it taps both', () => {
    for (const others of [0, 1]) {
      const s = scene([{ battlefield: ['Kitt Kanto, Mayhem Diva', ...Array(others).fill('Lab Bear')], library: lib }, { battlefield: ['Lab Relic'], library: lib }]);
      const log: string[] = [];
      for (let i = 0; i < 40 && s.t.step !== 'declare_attackers' && s.t.turn === 3; i++) step(s, (q) => (q.kind === 'choose_objects' && /attack/.test(q.text) ? [] : undefined), log);
      expect(log.filter((l) => /Kitt Kanto/.test(l) && /tap (two|2)/.test(l))).toHaveLength(others);
      const down = ['Kitt Kanto, Mayhem Diva', 'Lab Bear'].flatMap((n) => s.all(n)).filter((x) => tapped(s, x));
      expect(down).toHaveLength(others ? 2 : 0);
    }
  });
});

describe('open-09: "you may cast that card" as something resolves is paid for (608.2g, 601.2h)', () => {
  const BOLT = made('Lab Zap', 'Instant', 'Lab Zap deals 1 damage to any target.', { manaCost: '{R}', manaValue: 1 });
  const BLAZE = made('Lab Blaze', 'Sorcery', 'Lab Blaze deals X damage to any target.', { manaCost: '{X}{R}', manaValue: 1 });
  const loyal = (s: Scene, name: string) => { const iid = s.find(name, 0, 'battlefield'); s.act({ kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid, kind: 'loyalty', delta: 4 }] } as never); return iid; };
  const torch = (lands: number, top = 'Lab Zap') => {
    const s = scene([{ battlefield: ['Chandra, Torch of Defiance', ...Array(lands).fill('Mountain')], library: [top, ...lib] }, { library: lib }], [BOLT, BLAZE]);
    s.act({ kind: 'activate', seat: 0, iid: loyal(s, 'Chandra, Torch of Defiance'), index: 0 } as never);
    return s;
  };
  const life = (s: Scene) => s.t.players[1].life;
  const takes: Ans = (q) => (q.kind === 'choose_objects' ? [q.among.includes('p1') ? 'p1' : q.among[0]] : undefined);
  const upTapped = (s: Scene) => s.all('Mountain').filter((x) => tapped(s, x)).length;
  it('open-09: Torch of Defiance: the sheet asks for {R}; paid, the land is tapped and the spell cast, no 2 damage', () => {
    const s = torch(2);
    let asked: Question | undefined;
    drain(s, (q) => { if (q.kind === 'pay') asked = q; return takes(q); });
    expect(asked).toMatchObject({ costs: '{R}', mana: { cost: '{R}', spell: true }, buys: { say: { do: 'cast', name: 'Lab Zap' } } });
    expect([life(s), upTapped(s)]).toEqual([39, 1]);
    expect(notes(s)).not.toMatch(/pay it by hand/);
  });
  it('open-09: Torch of Defiance: declined, or with no mana (not asked): not cast, 2 damage', () => {
    for (const lands of [1, 0]) {
      const s = torch(lands);
      const log = drain(s, (q) => (q.kind === 'pay' ? false : takes(q)));
      expect([life(s), upTapped(s)]).toEqual([38, 0]);
      expect(log.filter((l) => /paying its costs/.test(l))).toHaveLength(lands);
      expect(notes(s)).toMatch(/didn't cast Lab Zap/);
      expect(s.t.players[0].zones.exile.map((x) => s.name(x))).toEqual(['Lab Zap']);
    }
  });
  it('open-09: sources that don\'t cover it are refused and nothing is taken; the question stays', () => {
    const s = torch(1);
    for (let i = 0; i < 12 && s.question?.kind !== 'pay'; i++) step(s, takes, []);
    expect(answer(s, { sources: [] })).toBe(false);
    expect(errorOf(s)).toMatch(/doesn't cover/);
    expect(s.question).toMatchObject({ kind: 'pay' });
    drain(s, takes);
    expect([life(s), upTapped(s)]).toEqual([39, 1]);
  });
  it('open-09: {X} is chosen on the sheet and paid', () => {
    const s = torch(4, 'Lab Blaze');
    drain(s, (q) => (q.kind === 'pay' ? { sources: s.all('Mountain').slice(0, 3).map((iid) => ({ iid, index: 0 })), x: 2 } : takes(q)));
    expect([life(s), upTapped(s)]).toEqual([38, 3]);
  });
  it('open-09: mana made while it asks pays for it', () => {
    const s = torch(1);
    for (let i = 0; i < 12 && s.question?.kind !== 'pay'; i++) step(s, takes, []);
    s.act({ kind: 'activate', seat: 0, iid: s.find('Mountain', 0, 'battlefield'), index: 0 } as never);
    expect(s.question).toMatchObject({ kind: 'pay' });
    answer(s, { sources: [] });
    drain(s, takes);
    expect([life(s), poolOf(s).R ?? 0]).toEqual([39, 0]);
  });
  it('open-09: the computer taps its land to cast it, or doesn\'t cast it', () => {
    for (const lands of [1, 0]) {
      const s = torch(lands);
      const ai = new AiPlayer(0, s.behaviourOf);
      for (let i = 0; i < 60 && (s.snap!.pending || s.snap!.stack.items.length); i++) {
        const p = s.snap!;
        if (p.pending && s.question?.kind !== 'choose_objects') { if (!s.act(ai.decide(viewFor(s.t, 0)) as never)) throw new Error(errorOf(s)); } else step(s, takes, []);
      }
      expect([life(s), upTapped(s)]).toEqual(lands ? [39, 1] : [38, 0]);
    }
  });
});

describe('keywords-05: a payment answer is checked against its question', () => {
  it('pay-08: malformed answers and a made-up "paid" fact are refused; the question stays, nothing is taken', () => {
    const s = visionary(['Forest']);
    s.cast('Lab Elf');
    untilAsked(s);
    const before = handSize(s);
    for (const bad of [{ paid: true }, { self: 'yes' }, { sources: 'all' }, { sources: [null] }, { x: -1 }, { x: 1.5 }, 1, ['Forest'], { top: [], away: [] }]) {
      expect(answer(s, bad as never)).toBe(false);
      expect(s.question).toMatchObject({ kind: 'pay' });
    }
    expect([handSize(s), tapped(s, s.find('Forest', 0, 'battlefield'))]).toEqual([before, false]);
    drain(s);
    expect([handSize(s), tapped(s, s.find('Forest', 0, 'battlefield'))]).toEqual([1, true]);
  });
  it('pay-02: "I paid another way" only where mana is asked for', () => {
    const s = scene([{ hand: ['Lab Elf'], battlefield: ['Lab Toll'], library: lib }, { library: lib }], [onCreature('Lab Toll', []).def], undefined, [], onCreature('Lab Toll', [{ kind: 'may', who: 'you', effects: [{ kind: 'pay', who: 'you', costs: [{ kind: 'pay_life', amount: 2 }] }], ifDo: [{ kind: 'draw', who: 'you', amount: 1 }] }]).behaviour as never);
    s.cast('Lab Elf');
    expect(untilAsked(s)).toMatchObject({ kind: 'pay' });
    expect(answer(s, { self: true })).toBe(false);
    drain(s);
    expect([handSize(s), s.t.players[0].life]).toEqual([1, 38]);
  });
});
