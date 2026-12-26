/**
 * The audit of the coverage batch (gate 1): thirteen faults an independent reader found in battles, the Ring and the
 * attack rules, each with the scene that showed it. Council records by card name, or made-up cards.
 */
import { Scene, eagerAnswer } from '../../../rules/scripts/judge-sim/scene';
import { attackChoices } from '../../../rules/engine/combat';
import { attackedSeat, withBattleRules } from '../../../rules/engine/battles';
import { snapshotOf, swapSnapshotSeats } from '../../../rules/engine/live';
import { bearerOf } from '../../../rules/engine/ring';
import { AiPlayer } from '../../../rules/ai/player';
import * as driver from '../../../rules/ai/driver';
import { apply } from '../../../game/core';
import { swapSeats, viewFor } from '../../../game/view';
import type { CardDef } from '../../../game/types';
import type { CardBehaviour } from '../../../rules/behaviour/types';
import type { Answer, Question } from '../../../rules/stack/resolve';

jest.setTimeout(120000);

const made = (name: string, typeLine: string, more: Record<string, unknown> = {}) =>
  ({ id: name, name, typeLine, oracleText: '', manaCost: '{1}', manaValue: 1, colors: [], imageNormal: null, imageSmall: null, faces: null, ...more }) as unknown as CardDef;
const rec = (name: string, abilities: unknown[], back: unknown[] = [], front = {}) => ({ oracleId: `x-${name}`, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities, ...front }, ...back] }) as unknown as CardBehaviour;
const spell = (name: string, ...effects: unknown[]) => rec(name, [{ kind: 'spell', effects }]);
const RING = { kind: 'keyword_action', name: 'the ring tempts you', who: 'you', rule: '701.54' };
const LIB = ['Island', 'Island', 'Island', 'Island', 'Island', 'Island'];
const SIEGE = 'Invasion of Gobakhan // Lightshield Array';
const RELIC_SIEGE = made('Lab Siege // Lab Siege Back', 'Battle — Siege // Sorcery', { faces: [{ name: 'Lab Siege', typeLine: 'Battle — Siege', oracleText: '', manaCost: '{1}' }, { name: 'Lab Siege Back', typeLine: 'Sorcery', oracleText: '', manaCost: '' }], layout: 'transform' });
const extra = [
  made('Lab Blink', 'Instant'), made('Lab Steal', 'Instant'), made('Lab Tempt', 'Sorcery'), made('Lab Raise', 'Sorcery'), made('Lab Pair', 'Sorcery'), RELIC_SIEGE,
  made('Lab Battalion', 'Creature — Soldier', { power: '2', toughness: '2' }), made('Lab Raider', 'Creature — Goblin', { power: '2', toughness: '2' }),
];
const behaviours: Record<string, CardBehaviour> = {
  'Lab Blink': spell('Lab Blink', { kind: 'exile', what: { quantifier: 'target', noun: 'permanent' } }, { kind: 'move', what: { quantifier: 'that' }, from: 'exile', to: 'battlefield', underControlOf: 'its_owner' }),
  'Lab Steal': spell('Lab Steal', { kind: 'gain_control', what: { quantifier: 'target', noun: 'permanent' }, duration: 'permanent' }),
  'Lab Tempt': spell('Lab Tempt', { kind: 'create_token', who: 'you', amount: 1, token: { name: 'Goblin', power: '1', toughness: '1', colors: ['red'], types: ['creature', 'Goblin'] } }, RING),
  'Lab Raise': spell('Lab Raise', { kind: 'return_from_graveyard', what: { quantifier: 'target', noun: 'card', types: ['creature'], zone: 'graveyard', controller: 'you' }, to: 'battlefield' }, RING),
  'Lab Pair': spell('Lab Pair', { kind: 'must_attack_each_other', who: 'target_player', count: 2, duration: 'until_your_next_turn' }),
  'Lab Battalion': rec('Lab Battalion', [{ kind: 'triggered', event: { on: 'attack_declared', who: 'you', min: 2, withThis: true }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]),
  [RELIC_SIEGE.name]: withBattleRules(rec('Lab Siege', [], [{ name: 'Lab Siege Back', abilities: [{ kind: 'spell', effects: [{ kind: 'destroy', what: { quantifier: 'target', types: ['artifact'] } }] }] }], { defense: 2 }), RELIC_SIEGE),
};
type Seat = ConstructorParameters<typeof Scene>[0][number];
const scene = (seats: Seat[]) => { const s = new Scene(seats.map((x) => ({ library: LIB, ...x })), { extra, behaviours } as never); s.start(); return s; };
const player = (seat: number, log?: string[]) => (q: Question): Answer => { log?.push(q.text); return q.kind === 'choose_objects' && q.among.includes(`p${seat}`) ? [`p${seat}`] : eagerAnswer(q); };
const siege = (protector: number, seats: Seat[]) => {
  const s = scene(seats.map((x, i) => (i ? x : { ...x, hand: [SIEGE, ...(x.hand ?? [])] })));
  s.cast(SIEGE, 0);
  s.drain('cast', player(protector));
  return { s, iid: s.t.players[0].zones.battlefield.find((x) => /Gobakhan/.test(s.t.defs[s.t.cards[x].defId].name))! };
};
/** One priority at a time until the step, answering as told. */
const run = (s: Scene, stop: () => boolean, answer: (q: Question) => Answer = eagerAnswer) => {
  for (let i = 0; i < 200 && !stop(); i++) {
    const p = s.snap!.pending;
    if (p) { if (!s.act({ kind: 'answer', seat: p.seat, answer: answer(s.question!) } as never)) return; continue; }
    const at = s.snap!.stack.priority;
    if (at === null || at === undefined || !s.act({ kind: 'pass', seat: at })) return;
  }
};
const quiet = (s: Scene) => !s.snap!.pending && !s.snap!.stack.items.length;
const attack = (s: Scene, name: string, defender: number, planeswalker?: string) => s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'declare_attackers', attackers: [{ iid: s.find(name, s.t.activeSeat), defender, ...(planeswalker ? { planeswalker } : {}) }] } as never);
/** The table as the phone of `me` has it: its own seat is 0. */
const phone = (s: Scene, me: number) => { const v = swapSeats(viewFor(s.t, me) as never, me, 0); return { ...v, rules: swapSnapshotSeats(snapshotOf(v as never)!, me, 0) } as unknown as typeof s.t; };

describe('battles', () => {
  it('1: every phone names the same protector, and offers the Siege to its controller', () => {
    const { s, iid } = siege(2, [{ battlefield: ['Lab Dragon'] }, {}, {}]);
    for (const me of [0, 1, 2]) { const v = phone(s, me); expect(v.players[attackedSeat(v, iid)!].name).toBe(s.t.players[2].name); }
    // The one who controls it as a guest: seat 1 takes it over.
    const b = siege(2, [{}, { battlefield: ['Lab Dragon'] }, {}]);
    b.s.act({ kind: 'manual', seat: 1, events: [{ type: 'control', seat: 1, iid: b.iid, controller: 1 }] } as never);
    const v = phone(b.s, 1);
    const options = attackChoices({ table: { ...v, activeSeat: 0 }, overlay: { ...snapshotOf(v)!.overlay, combat: null } }, b.s.behaviourOf).flatMap((c) => c.options);
    expect(options.some((o) => o.planeswalker === b.iid)).toBe(true);
  });
  for (const [name, by] of [['Lab Steal', 1], ['Lab Blink', 0]] as const) it(`4-5: ${name} takes the attacked Siege out of combat: it takes no damage (506.4)`, () => {
    const hands: string[][] = [[], []];
    hands[by].push(name);
    const { s, iid } = siege(1, [{ battlefield: ['Lab Dragon', 'Mountain'], hand: hands[0] }, { hand: hands[1], battlefield: ['Mountain'] }, {}]);
    attack(s, 'Lab Dragon', 1, iid);
    const answer = (q: Question): Answer => (q.kind === 'choose_objects' && q.among.includes(iid) ? [iid] : q.kind === 'may' ? false : player(by === 1 ? 2 : 1)(q));
    run(s, () => quiet(s) && s.snap!.stack.priority === by, answer);
    expect(s.cast(name, by)).toBe(true);
    run(s, () => s.t.step === 'main2', answer);
    expect(s.errors).toEqual([]);
    expect(s.t.cards[iid].counters.defense).toBe(3);
    expect(s.zoneOf(iid)).toBe('battlefield');
    expect(s.t.cards[iid].chosen?.protector).toBe(by === 1 ? '2' : '1');
    expect(s.t.players.map((p) => p.life)).toEqual([40, 40, 40]);
  });
  it('6: a copy of a Siege enters with its defense counters and a protector its controller chooses (310.4b, 310.12a)', () => {
    const { s, iid } = siege(1, [{ hand: ["Sakashima's Protege"] }, {}, {}]);
    const me = s.find("Sakashima's Protege", 0);
    s.cast("Sakashima's Protege", 0);
    s.drain('copy', (q) => (q.kind === 'choose_objects' && q.among.includes(iid) ? [iid] : player(2)(q)));
    expect(s.t.cards[me].counters.defense).toBe(3);
    expect(s.t.cards[me].chosen?.protector).toBe('2');
  });
  it('6: one with no defense counters at all goes to the graveyard (704.5v)', () => {
    const { s, iid } = siege(1, [{}, {}, {}]);
    s.act({ kind: 'manual', seat: 0, events: [{ type: 'become_copy', seat: 0, iid: s.t.players[0].zones.battlefield.find((x) => x !== iid) ?? iid, of: null }] } as never);
    const bear = siege(1, [{ battlefield: ['Lab Bear'] }, {}, {}]);
    const b = bear.s.find('Lab Bear', 0);
    bear.s.act({ kind: 'manual', seat: 0, events: [{ type: 'become_copy', seat: 0, iid: b, of: bear.s.t.cards[bear.iid].defId, face: 0 }] } as never);
    bear.s.drain('copy', player(1));
    expect(bear.s.zoneOf(b)).toBe('graveyard');
  });
  it('7: a defeated Siege whose other side has no legal target stays in exile; the question names that side (601.2c)', () => {
    const go = (battlefield: string[]) => {
      const s = scene([{ hand: [RELIC_SIEGE.name], battlefield }, {}, {}]);
      s.cast(RELIC_SIEGE.name, 0);
      s.drain('cast', player(1));
      const iid = s.t.players[0].zones.battlefield.find((x) => s.t.cards[x].defId === RELIC_SIEGE.id)!;
      s.act({ kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid, kind: 'defense', delta: -2 }] } as never);
      const asked: Question[] = [];
      s.drain('defeated', (q) => { asked.push(q); return eagerAnswer(q); });
      return { s, iid, asked };
    };
    const none = go([]);
    expect(none.s.zoneOf(none.iid)).toBe('exile');
    const cast = none.asked.find((q) => q.casts)!;
    expect(cast.text).toMatch(/cast Lab Siege Back/);
    expect(cast.noCast?.[none.iid]).toMatch(/no legal target/);
    const some = go(['Lab Relic']);
    expect(some.s.zoneOf(some.iid)).toBe('graveyard');
    expect(some.s.t.players[0].zones.graveyard.map((i) => some.s.name(i))).toContain('Lab Relic');
  });
  it('9: attacking a Siege is not attacking a planeswalker', () => {
    const { s, iid } = siege(1, [{ battlefield: ['Gahiji, Honored One', 'Lab Bear'] }, {}, {}]);
    attack(s, 'Lab Bear', 1, iid);
    run(s, () => quiet(s));
    expect(s.chars(s.find('Lab Bear', 0))?.power).toBe(2);
  });
  it('10: when the protector leaves the game its controller chooses the next; cleared by hand, it is asked again (704.5x)', () => {
    const { s, iid } = siege(1, [{}, {}, {}, {}]);
    s.act({ kind: 'manual', seat: 1, events: [{ type: 'life', seat: 1, delta: -40 }] } as never);
    const asked: string[] = [];
    s.drain('lost', player(3, asked));
    expect(asked.filter((t) => /has no protector/.test(t))).toHaveLength(1);
    expect(s.t.cards[iid].chosen?.protector).toBe('3');
    s.act({ kind: 'manual', seat: 0, events: [{ type: 'choose', seat: 0, iid, key: 'protector', value: null }] } as never);
    s.drain('again', player(2));
    expect(s.t.cards[iid].chosen?.protector).toBe('2');
    expect(s.errors).toEqual([]);
  });
  it('13: the computer sends enough at its own Siege to defeat it, and the rest at the player', () => {
    const { s } = siege(1, [{ battlefield: ['Lab Dragon', 'Lab Dragon', 'Lab Dragon'] }, {}, {}]);
    const ai = new AiPlayer(0, s.behaviourOf, { rng: { next: () => 0.5 } as never });
    const turn = s.t.turn;
    let sent: (string | undefined)[] = [];
    for (let i = 0; i < 40 && s.t.turn === turn && s.t.step !== 'main2'; i++) {
      const w = driver.waitingOn(s.t);
      if (w === null || w === undefined) break;
      if (w !== 0) { s.act({ kind: 'pass', seat: w }); continue; }
      for (const e of driver.aiStep(s.t, 0, ai, s.behaviourOf)!.events) s.t = apply(s.t, e);
      sent = s.snap!.overlay.combat?.attackers.map((a) => a.planeswalker) ?? sent;
    }
    expect(sent.filter(Boolean)).toHaveLength(1);
    expect(sent).toHaveLength(3);
  });
});

describe('the Ring, attack rules and amounts', () => {
  it('8: a creature the same spell just made, or returned, can be the Ring-bearer (701.54a, 608.2c)', () => {
    const a = scene([{ hand: ['Lab Tempt'] }, {}]);
    a.cast('Lab Tempt'); a.drain();
    expect(a.name(bearerOf(a.t, 0)!)).toBe('Goblin');
    const b = scene([{ hand: ['Lab Raise'], graveyard: ['Lab Raider'], battlefield: ['Lab Bear'] }, {}]);
    const raider = b.find('Lab Raider', 0);
    let among: string[] = [];
    b.cast('Lab Raise');
    b.drain('raise', (q) => { if (q.kind === 'choose_objects' && /Ring-bearer/.test(q.text)) { among = q.among; return [raider]; } return eagerAnswer(q); });
    expect(among).toHaveLength(2);
    expect(bearerOf(b.t, 0)).toBe(raider);
    expect([...a.errors, ...b.errors]).toEqual([]);
  });
  it('2: "must attack the other player" names that player on every phone', () => {
    const s = scene([{ hand: ['Lab Pair'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Elf'] }, {}]);
    s.cast('Lab Pair');
    const asked: Question[] = [];
    s.drain('pair', (q) => { asked.push(q); return q.kind === 'choose_objects' && q.among.includes('p1') ? ['p1', 'p2'] : eagerAnswer(q); });
    // 12: exactly two, and the question says so.
    expect(asked[0].text).toMatch(/\(exactly 2\)/);
    for (const me of [0, 1, 2, 3]) {
      const v = phone(s, me);
      const said = snapshotOf(v)!.overlay.playerEffects!.map((e) => [v.players[e.seat].name, v.players[(e.rule as unknown as { whom: { seat: number } }).whom.seat].name]).sort();
      expect(said).toEqual([[s.t.players[1].name, s.t.players[2].name], [s.t.players[2].name, s.t.players[1].name]].sort());
    }
  });
  it('3: life lost this turn by an opponent who has left the game still counts', () => {
    const s = scene([{ battlefield: ['Neheb, the Eternal'] }, {}, {}]);
    s.act({ kind: 'manual', seat: 1, events: [{ type: 'life', seat: 1, delta: -40 }] } as never);
    s.act({ kind: 'manual', seat: 2, events: [{ type: 'life', seat: 2, delta: -4 }] } as never);
    run(s, () => s.t.step === 'main2' && quiet(s), (q) => (q.kind === 'choose_objects' && q.min === 0 ? [] : eagerAnswer(q)));
    expect(s.snap!.pool?.['0']?.R).toBe(44);
  });
  it('11: "whenever this and another attack" is an ability of that creature its attacking set off (603.2)', () => {
    const s = scene([{ battlefield: ['Firebender Ascension', 'Lab Battalion', 'Lab Bear'] }, {}]);
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: ['Lab Battalion', 'Lab Bear'].map((n) => ({ iid: s.find(n, 0), defender: 1 })) } as never);
    run(s, () => quiet(s));
    expect(s.t.cards[s.find('Firebender Ascension', 0)].counters.quest).toBe(1);
  });
});
