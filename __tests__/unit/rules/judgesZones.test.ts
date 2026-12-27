/**
 * Judges' council 2026-12-24, area "zones": new objects (400.7), control (613.1b), additional combats (500.8).
 * Names start with the finding's id.
 */
import { exiledWithGrant } from '@/rules/engine/restrictions';
import { advance as advanceTurn } from '@/rules/engine/turn';
import { turnLabelWords } from '@/components/table/TurnLabel';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { cast, chars, commander, etb, kw, picking, rec, settle, spell, table, toTurn, where, type CardSpec, type LiveTable, type Q } from './liveZonesKit';
import { orPlain } from './liveTable';

const FLICK = "Exile target creature you control, then return it to the battlefield under its owner's control.";
const CARDS: Record<string, CardSpec> = {
  Flick: ['Instant', FLICK, undefined, 1],
  StealE: ['Sorcery', 'Gain control of target enchantment.', undefined, 3],
  Leash: ['Enchantment — Aura', 'Enchant creature\nYou control enchanted creature.', undefined, 4],
  Altar: ['Artifact', 'Sacrifice a creature: You gain 1 life.', undefined, 3],
  Guard: ['Creature — Soldier', 'Vigilance', ['2', '2'], 2],
  Throttle: ['Sorcery', '', undefined, 2],
  Grower: ['Creature — Elf', 'When Grower enters, put a +1/+1 counter on Grower.', ['1', '1'], 2],
  Pumper: ['Creature — Elf', '{T}: Put a +1/+1 counter on Pumper.', ['1', '1'], 2],
  Pinger: ['Creature — Elf', '{T}: Pinger deals 1 damage to target creature.', ['1', '1'], 2],
  Jailer: ['Creature — Human', 'When Jailer enters, exile target creature an opponent controls until Jailer leaves the battlefield.', ['1', '1'], 2],
  Warden: ['Creature — Human', '', ['1', '1'], 3],
  Seer: ['Creature — Human', '', ['1', '1'], 2],
  Hydra: ['Creature — Hydra', '', ['1', '1'], 2],
  Mourner: ['Creature — Human', '', ['1', '1'], 2],
  Sorter: ['Creature — Human', '', ['1', '1'], 2],
  Keeper: ['Creature — Human', '', ['1', '1'], 2],
  Scout: ['Creature — Human', '', ['1', '1'], 2],
  Homer: ['Creature — Spirit', '', ['1', '1'], 2],
  Zap: ['Instant', 'Zap deals 1 damage to target creature.', undefined, 1],
};
const passOnce = (g: LiveTable) => g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
const hand = (g: LiveTable, seat = 0) => g.t.players[seat].zones.hand.length;
const plus = (g: LiveTable, name: string) => g.t.cards[where(g, name)!.iid].counters['+1/+1'] ?? 0;
/** Cast a creature and stop with its enters trigger on the stack (its target answered with `target`). */
function withTrigger(g: LiveTable, name: string, target?: string) {
  g.act({ kind: 'cast', seat: 0, iid: g.hand(name), pay: { self: true } });
  passOnce(g);
  for (let i = 0; i < 8 && (g.snap.pending || g.snap.stack.items.some((x) => x.kind === 'spell')); i++) {
    if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: (target ? [target] : true) as never });
    else passOnce(g);
  }
  expect(g.stackNames()).toEqual([name]);
  return where(g, name)!.iid;
}

describe('zones-01 (613.1b, 303.4e)', () => {
  it('zones-01: an Aura that gives control follows its own new controller at once', () => {
    const g = table(CARDS, [['Leash'], ['Ogre'], ['StealE', 'Altar']]);
    g.put(1, 'Ogre').put(2, 'Altar');
    g.act({ kind: 'start' });
    const ogre = g.field('Ogre', 1)[0];
    cast(g, 'Leash', 0, [ogre]); settle(g);
    expect(g.t.cards[ogre].controller).toBe(0);
    toTurn(g, 2);
    cast(g, 'StealE', 2, [g.field('Leash', 0)[0]]); settle(g);
    expect(g.t.cards[ogre].controller).toBe(2);
    // … and its new controller can use it right away.
    expect(g.refusal({ kind: 'activate', seat: 2, iid: where(g, 'Altar')!.iid, index: 0 } as never)).toBeNull();
    // It still goes home to its owner when the Aura does.
    g.act({ kind: 'manual', seat: 2, events: [{ type: 'move', seat: 2, iids: [where(g, 'Leash')!.iid], to: 'graveyard' }] });
    settle(g);
    expect(g.t.cards[ogre].controller).toBe(1);
  });
});

describe('zones-02 (500.8)', () => {
  const twoCombats = spell('Throttle', [{ kind: 'extra_combat' }, { kind: 'extra_combat' }]);
  const comboWithMain = spell('Throttle', [{ kind: 'extra_combat', thenMainPhase: true } as never]);
  /** Play seat 0's turn, casting Throttle in `when`, attacking seat 1 with the Guard (vigilance) whenever asked; the steps it went through. */
  function turn(record: CardBehaviour, when: 'main1' | 'main2', attacker = 'Guard') {
    const g = table(CARDS, [['Throttle', attacker], ['Elf'], ['Elf']], { Throttle: record });
    g.put(0, attacker);
    g.act({ kind: 'start' });
    const guard = g.field(attacker)[0];
    let done = false;
    let label = '';
    const steps: string[] = [];
    for (let i = 0; i < 300 && g.t.activeSeat === 0; i++) {
      const s = g.snap;
      if (steps[steps.length - 1] !== g.t.step) steps.push(String(g.t.step));
      if (g.t.step === when && !done && !s.stack.items.length && !s.pending) { done = true; g.act({ kind: 'cast', seat: 0, iid: g.hand('Throttle'), pay: { self: true } }); settle(g); label = turnLabelWords(g.t).step ?? ''; continue; }
      if (s.pending) {
        const q = g.question!;
        g.act({ kind: 'answer', seat: s.pending.seat, answer: orPlain(q, q.kind === 'choose_objects' ? (q.among.includes(guard) ? [guard] : q.among.includes('p1') ? ['p1'] : q.among.slice(0, q.min)) : q.kind !== 'may') as never });
        continue;
      }
      g.act({ kind: 'pass', seat: s.stack.priority ?? g.t.activeSeat });
    }
    expect(done).toBe(true);
    return { life: g.t.players[1].life, steps, label, mains: steps.filter((x) => x === 'main2').length, combats: steps.filter((x) => x === 'beginning_of_combat').length };
  }
  it('zones-02: two extra combats made in main 2 come right after it, then the end step (no main phase again)', () => {
    const r = turn(twoCombats, 'main2');
    expect(r.life).toBe(40 - 2 * 3);
    expect(r.mains).toBe(1);
    expect(r.label).toContain('combat'); // the phone says where Next step goes
  });
  it('zones-02: "at the beginning of each combat this turn, untap …" made in main 2 works in both (Full Throttle)', () => {
    const untaps = spell('Throttle', [{ kind: 'extra_combat' }, { kind: 'extra_combat' }, { kind: 'delayed', event: { on: 'step', step: 'combat', whose: 'each' }, repeatsUntil: 'end_of_turn', effects: [{ kind: 'untap', what: { quantifier: 'each', types: ['creature'], attackedThisTurn: true } }] } as never]);
    const r = turn(untaps, 'main2', 'Bear');
    expect(r.life).toBe(40 - 2 * 3);
    expect(r.mains).toBe(1);
  });
  it('zones-02: made in main 1, still three combats and one second main phase', () => {
    const r = turn(twoCombats, 'main1');
    expect(r.life).toBe(40 - 2 * 3);
    expect(r.mains).toBe(1);
  });
  it('zones-02: "followed by an additional main phase" in main 2 still brings its main phase', () => {
    const r = turn(comboWithMain, 'main2');
    expect(r.life).toBe(40 - 2 * 2);
    expect(r.mains).toBe(2);
  });
  it('zones-02: a player told to skip their next combat phase skips one of the two', () => {
    const g = table(CARDS, [['Bear'], ['Elf']]);
    g.act({ kind: 'start' });
    const at = (extraCombats: number) => advanceTurn({ ...g.t, step: 'main2' }, [], false, {
      view: { table: { ...g.t, step: 'main2' }, overlay: { ...g.snap.overlay, extraCombats, skips: [{ seat: 0, what: 'combat' }] } }, behaviourOf: g.behaviourOf,
    });
    expect(at(1).step).toBe('end');
    expect(at(2).step).toBe('beginning_of_combat');
    expect(at(2).overlayEvents.filter((e) => e.type === 'extra_combat')).toHaveLength(2);
  });
});

describe('zones-03 (400.7, 113.7a, 610.3b): the source of an ability on the stack came back as a new object', () => {
  it('zones-03: an enters trigger puts nothing on the returned creature; only its own trigger does', () => {
    const g = table(CARDS, [['Grower', 'Flick'], ['Bear']]);
    g.act({ kind: 'start' });
    const it = withTrigger(g, 'Grower');
    cast(g, 'Flick', 0, [it]); settle(g);
    expect(plus(g, 'Grower')).toBe(1);
  });
  it('zones-03: an activated ability does nothing to the returned creature', () => {
    const g = table(CARDS, [['Pumper', 'Flick'], ['Bear']]);
    g.put(0, 'Pumper');
    g.act({ kind: 'start' });
    const p = g.field('Pumper')[0];
    g.act({ kind: 'activate', seat: 0, iid: p, index: 0 } as never);
    cast(g, 'Flick', 0, [p]); settle(g);
    expect(plus(g, 'Pumper')).toBe(0);
  });
  it('zones-03: "exile until this leaves" exiles nothing once its source left, even if it is back', () => {
    const g = table(CARDS, [['Jailer', 'Flick'], ['Ogre', 'Bear']]);
    g.put(1, 'Ogre', 'Bear');
    g.act({ kind: 'start' });
    const jailer = withTrigger(g, 'Jailer', g.field('Ogre', 1)[0]);
    cast(g, 'Flick', 0, [jailer]);
    settle(g, picking(g, 'Bear'));
    expect(where(g, 'Ogre')!.zone).toBe('battlefield');
    expect(where(g, 'Bear')!.zone).toBe('exile');
    // … and what the new Jailer holds still comes back when it leaves (610.3).
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [where(g, 'Jailer')!.iid], to: 'graveyard' }] });
    settle(g);
    expect(where(g, 'Bear')!.zone).toBe('battlefield');
  });
  it('zones-03: "this deals damage" is still done by the source that left (113.7a)', () => {
    const g = table(CARDS, [['Pinger', 'Flick'], ['Elf']]);
    g.put(0, 'Pinger').put(1, 'Elf');
    g.act({ kind: 'start' });
    const p = g.field('Pinger')[0];
    g.act({ kind: 'activate', seat: 0, iid: p, index: 0 } as never);
    if (g.snap.pending) g.act({ kind: 'answer', seat: 0, answer: [g.field('Elf', 1)[0]] as never });
    cast(g, 'Flick', 0, [p]); settle(g);
    expect(where(g, 'Elf')!.zone).toBe('graveyard');
  });
  it('zones-03: phased out and back it is the same object: its ability still finds it, and it still holds its card (702.26d)', () => {
    const g = table(CARDS, [['Pumper', 'Jailer'], ['Ogre']]);
    g.put(0, 'Pumper').put(1, 'Ogre');
    g.act({ kind: 'start' });
    cast(g, 'Jailer'); settle(g, picking(g, 'Ogre'));
    const [p, jailer] = [g.field('Pumper')[0], g.field('Jailer')[0]];
    g.act({ kind: 'activate', seat: 0, iid: p, index: 0 } as never);
    for (const out of [true, false]) g.act({ kind: 'manual', seat: 0, events: [{ type: 'phase', seat: 0, iids: [p, jailer], out }] });
    settle(g);
    expect(plus(g, 'Pumper')).toBe(1);
    expect(where(g, 'Ogre')!.zone).toBe('exile');
  });
  it('zones-03: a "when this dies, return it to hand" trigger does not take the permanent undying brought back', () => {
    const homer = rec('Homer', [kw('undying'), { kind: 'triggered', event: { on: 'dies', what: { quantifier: 'this' } }, effects: [{ kind: 'bounce', what: { quantifier: 'this' }, to: 'hand' }] } as Ability]);
    const g = table(CARDS, [['Homer', 'Zap'], ['Bear']], { Homer: homer });
    g.put(0, 'Homer');
    g.act({ kind: 'start' });
    cast(g, 'Zap', 0, [g.field('Homer')[0]]);
    // Undying resolves first: it goes on the stack last.
    settle(g, (q: Q) => (q.kind === 'order_items' ? [...q.items].sort((a, b) => Number(/undying/i.test(a.label)) - Number(/undying/i.test(b.label))).map((i) => i.id) : true));
    expect(where(g, 'Homer')!.zone).toBe('battlefield');
    expect(plus(g, 'Homer')).toBe(1);
  });
});

describe('zones-04 (611.2b, 400.7): "for as long as" ends when its source leaves, even if it comes straight back', () => {
  const WARDEN = rec('Warden', [etb([{ kind: 'gain_control', what: { quantifier: 'target', types: ['creature'] }, duration: 'while_you_control_source' }])]);
  const start = () => {
    const g = table(CARDS, [['Warden', 'Flick'], ['Ogre', 'Bear'], ['Elf']], { Warden: WARDEN });
    g.put(1, 'Ogre', 'Bear');
    g.act({ kind: 'start' });
    return { g, ogre: g.field('Ogre', 1)[0], bear: g.field('Bear', 1)[0] };
  };
  it('zones-04: control for as long as you control this', () => {
    const { g, ogre, bear } = start();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Warden'), pay: { self: true } });
    settle(g, picking(g, 'Ogre'));
    expect(g.t.cards[ogre].controller).toBe(0);
    cast(g, 'Flick', 0, [g.field('Warden')[0]]);
    settle(g, picking(g, 'Bear'));
    expect([g.t.cards[ogre].controller, g.t.cards[bear].controller]).toEqual([1, 0]);
    // It holds while that Warden stays.
    toTurn(g, 1);
    expect([g.t.cards[ogre].controller, g.t.cards[bear].controller]).toEqual([1, 0]);
  });
  it('zones-04: flickered in response, the old trigger gives control of nothing', () => {
    const { g, ogre, bear } = start();
    const w = withTrigger(g, 'Warden', ogre);
    cast(g, 'Flick', 0, [w]);
    settle(g, picking(g, 'Bear'));
    expect([g.t.cards[ogre].controller, g.t.cards[bear].controller]).toEqual([1, 0]);
  });
  it('zones-04: a permission "for as long as you control this" ends too', () => {
    const scout = rec('Scout', [etb([{ kind: 'impulse', who: 'you', from: 'you', amount: 1, until: 'while_you_control_source', mode: 'play' }])]);
    const g = table(CARDS, [['Scout', 'Flick'], ['Elf']], { Scout: scout });
    g.act({ kind: 'start' });
    cast(g, 'Scout'); settle(g);
    const first = g.snap.overlay.mayPlay?.flatMap((m) => m.iids) ?? [];
    expect(first).toHaveLength(1);
    cast(g, 'Flick', 0, [g.field('Scout')[0]]); settle(g);
    const now = g.snap.overlay.mayPlay?.flatMap((m) => m.iids) ?? [];
    expect(now).toHaveLength(1);
    expect(now).not.toEqual(first);
  });
});

describe('zones-05 (400.7d): a flickered permanent was not cast', () => {
  const SEER = rec('Seer', [etb([{ kind: 'draw', who: 'you', amount: 1 }], { condition: { kind: 'was_cast' } })]);
  it('zones-05: "if you cast it" is false for the returned one', () => {
    const g = table(CARDS, [['Seer', 'Flick'], ['Bear']], { Seer: SEER });
    g.act({ kind: 'start' });
    cast(g, 'Seer'); settle(g);
    const h = hand(g);
    cast(g, 'Flick', 0, [g.field('Seer')[0]]); settle(g);
    expect(hand(g)).toBe(h - 1);
  });
  it('zones-05: the trigger of the one that was cast still draws when it is flickered in response (603.4, 608.2h)', () => {
    const g = table(CARDS, [['Seer', 'Flick'], ['Bear']], { Seer: SEER });
    g.act({ kind: 'start' });
    const it = withTrigger(g, 'Seer');
    const h = hand(g);
    cast(g, 'Flick', 0, [it]); settle(g);
    expect(hand(g)).toBe(h - 1 + 1);
  });
  it('zones-05: X of the cast one stays with its own trigger; the returned one has X = 0 (107.3m)', () => {
    const g = table(CARDS, [['Hydra', 'Flick'], ['Bear']], { Hydra: rec('Hydra', [etb([{ kind: 'gain_life', who: 'you', amount: 'X' }])]) });
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Hydra'), pay: { self: true }, info: { x: 3 } } as never);
    passOnce(g); passOnce(g);
    const it = where(g, 'Hydra')!.iid;
    cast(g, 'Flick', 0, [it]); settle(g);
    expect(g.t.players[0].life).toBe(43);
  });
});

describe('zones-06 (400.7): once-a-turn triggers of a new object', () => {
  const dies = (more: object) => rec('Mourner', [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'another', types: ['creature'] } }, effects: [{ kind: 'draw', who: 'you', amount: 1 }], ...more } as never]);
  // ("For the first time each turn" is about the event: one that already happened this turn, before this was there, was the first; Rielle's ruling, 2020-04-17.)
  it.each([['only once each turn', { oncePerTurn: true }, 2], ['for the first time each turn', { firstTimeEachTurn: true }, 1]])('zones-06: "%s" after a flicker', (_n, more, drawn) => {
    const g = table(CARDS, [['Mourner', 'Flick', 'Zap', 'Zap', 'Zap'], ['Elf', 'Elf', 'Elf']], { Mourner: dies(more) });
    g.put(0, 'Mourner').put(1, 'Elf', 'Elf', 'Elf');
    g.act({ kind: 'start' });
    const [e1, e2, e3] = g.field('Elf', 1);
    const h0 = hand(g);
    cast(g, 'Zap', 0, [e1]); settle(g);
    cast(g, 'Flick', 0, [g.field('Mourner')[0]]); settle(g);
    cast(g, 'Zap', 0, [e2]); settle(g);
    expect(hand(g)).toBe(h0 - 3 + drawn);
    cast(g, 'Zap', 0, [e3]); settle(g); // the new one has now triggered this turn, or missed the first time
    expect(hand(g)).toBe(h0 - 4 + drawn);
  });
  it('zones-06: one that already triggered and dies together with another creature does not trigger again (603.10a)', () => {
    const g = table(CARDS, [['Mourner', 'Zap', 'Wrath'], ['Elf', 'Ogre']], { Mourner: dies({ oncePerTurn: true }) });
    g.act({ kind: 'start' });
    cast(g, 'Mourner'); settle(g);
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [g.hand('Elf', 1), g.hand('Ogre', 1)], to: 'battlefield' }] }); settle(g);
    const h = hand(g);
    cast(g, 'Zap', 0, [g.field('Elf', 1)[0]]); settle(g);
    cast(g, 'Wrath'); settle(g);
    expect(hand(g)).toBe(h - 2 + 1);
  });
  it('zones-06: "do this only once each turn" is the limit of that object\'s ability: the one that came back has its own (400.7, ruling D-12)', () => {
    const may = rec('Sorter', [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'another', types: ['creature'] } }, effects: [{ kind: 'may', who: 'you', effects: [{ kind: 'draw', who: 'you', amount: 1 }], oncePerTurn: true }] } as never]);
    const g = table(CARDS, [['Sorter', 'Flick', 'Zap', 'Zap', 'Zap'], ['Elf', 'Elf', 'Elf']], { Sorter: may });
    g.put(0, 'Sorter').put(1, 'Elf', 'Elf', 'Elf');
    g.act({ kind: 'start' });
    const [e1, e2, e3] = g.field('Elf', 1);
    const h0 = hand(g);
    cast(g, 'Zap', 0, [e1]); settle(g);
    expect(hand(g)).toBe(h0 - 1 + 1);
    cast(g, 'Flick', 0, [g.field('Sorter')[0]]); settle(g);
    cast(g, 'Zap', 0, [e2]); settle(g);
    expect(hand(g)).toBe(h0 - 3 + 2);
    cast(g, 'Zap', 0, [e3]); settle(g); // … and only once
    expect(hand(g)).toBe(h0 - 4 + 2);
  });
});

describe('zones-08 (607.2a, 400.7): "exiled with this" is about the object that exiled it', () => {
  const PLAY: Ability = { kind: 'static', effect: { kind: 'play_from', who: 'you', what: { quantifier: 'a', noun: 'card', exiledWith: 'this' }, zone: 'exile', mode: 'cast' } } as never;
  const KEEPER = rec('Keeper', [etb([{ kind: 'exile', what: { quantifier: 'target', noun: 'card', zone: 'graveyard' } }], { optional: true }), PLAY]);
  const canCast = (g: LiveTable, iid: string) => exiledWithGrant({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, 0, iid) !== null;
  it('zones-08: a flickered permanent no longer lets you cast what its old self exiled; one that stayed does', () => {
    const g = table(CARDS, [['Keeper', 'Flick', 'Bear'], ['Elf']], { Keeper: KEEPER });
    g.act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Bear')], to: 'graveyard' }] }); settle(g);
    cast(g, 'Keeper'); settle(g, picking(g, 'Bear'));
    const bear = where(g, 'Bear')!;
    expect(bear.zone).toBe('exile');
    expect(g.t.cards[bear.iid].chosen?.exiledWith).toBe(g.field('Keeper')[0]);
    expect(canCast(g, bear.iid)).toBe(true);
    cast(g, 'Flick', 0, [g.field('Keeper')[0]]); settle(g);
    expect(where(g, 'Bear')!.zone).toBe('exile');
    expect(g.t.cards[bear.iid].chosen?.exiledWith).toBeUndefined();
    expect(canCast(g, bear.iid)).toBe(false);
  });
});

it('zones: a flickered commander keeps its tax and the commander damage it dealt (903.8, 903.10a)', () => {
  const g = table(CARDS, [['Ogre', 'Flick'], ['Elf']]);
  const c = commander(g, 'Ogre');
  g.act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 0, iid: c, pay: { self: true } }); settle(g);
  g.act({ kind: 'manual', seat: 0, events: [{ type: 'commander_damage', seat: 0, to: 1, commander: c, delta: 4 } as never] });
  const before = JSON.stringify([g.t.cards[c].commander, g.t.players[0].commanderCasts, g.t.players[1].commanderDamage]);
  cast(g, 'Flick', 0, [g.field('Ogre')[0]]); settle(g);
  expect(g.field('Ogre')).toEqual([c]);
  expect(JSON.stringify([g.t.cards[c].commander, g.t.players[0].commanderCasts, g.t.players[1].commanderDamage])).toBe(before);
  expect(chars(g, c)?.power).toBe(4);
});
