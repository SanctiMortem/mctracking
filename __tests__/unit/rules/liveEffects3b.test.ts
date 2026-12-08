/**
 * New effects at the live table (pass 2): "choose target opponent" with nothing done yet, turning a
 * permanent face down (708.2a), exchanging a life total with a toughness and control of two
 * permanents (701.12), ending the combat phase, reselecting what an attacker attacks, "if it would
 * die this turn, exile it instead" (614.6), tokens and cards that enter with counters, countering an
 * ability and stripping its source's abilities.
 *
 * Made-up cards; records are given directly.
 */
import { apply } from '@/game';
import { charsFor } from '@/rules/engine/characteristics';
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

const rec = (name: string, abilities: Ability[]): CardBehaviour =>
  ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as unknown as CardBehaviour;
const spell = (name: string, effects: Effect[]) => rec(name, [{ kind: 'spell', effects }]);
const etb = (effects: Effect[], more: Partial<Extract<Ability, { kind: 'triggered' }>> = {}): Ability => ({ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects, ...more });

const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2],
  Ogre: ['Creature — Ogre', '', ['4', '4'], 4],
  Elf: ['Creature — Elf Druid', '', ['1', '1'], 1],
};

function settle(g: LiveTable, answer: (q: NonNullable<LiveTable['question']>) => unknown = () => true) {
  for (let i = 0; i < 80; i++) {
    const s = g.snap;
    if (s.pending) { g.act({ kind: 'answer', seat: s.pending.seat, answer: answer(g.question!) as never }); continue; }
    if (!s.stack.items.length) return g;
    g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
  }
  throw new Error('did not settle');
}
const cast = (g: LiveTable, name: string, seat = 0) => g.act({ kind: 'cast', seat, iid: g.hand(name, seat), pay: { self: true } });
const names = (g: LiveTable, zone: 'battlefield' | 'graveyard' | 'hand' | 'exile' | 'library', seat = 0) => g.t.players[seat].zones[zone].map((i) => g.t.defs[g.t.cards[i].defId].name);
const notes = (g: LiveTable) => g.snap.notes.join('\n');
const chars = (g: LiveTable) => charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf);
const setup = (g: LiveTable, ...events: Parameters<typeof apply>[1][]) => { for (const e of events) { g.t = apply(g.t, e); g.log.push(e); } };
function passUntil(g: LiveTable, step: string) {
  for (let i = 0; i < 40 && g.t.step !== step && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
}

describe('small new effects', () => {
  it('"choose target opponent. That player loses 3 life": the target is "that player" for what follows', () => {
    const CARDS = { ...BASE, Mark: ['Sorcery', ''] as CardSpec };
    const g = new LiveTable(CARDS, [['Mark'], [], []], { Mark: spell('Mark', [{ kind: 'target', who: 'target_opponent' }, { kind: 'lose_life', who: 'that_player', amount: 3 }]) });
    g.act({ kind: 'start' });
    cast(g, 'Mark');
    expect(g.question).toMatchObject({ kind: 'choose_objects', among: ['p1', 'p2'] });
    g.act({ kind: 'answer', seat: 0, answer: ['p2'] });
    settle(g);
    expect(g.t.players.map((p) => p.life)).toEqual([40, 40, 37]);
  });

  it('"turn this face down": a 2/2 creature with no name, types or abilities; counters stay', () => {
    const CARDS = { ...BASE, Aether: ['Enchantment', ''] as CardSpec };
    const g = new LiveTable(CARDS, [['Aether']], { Aether: rec('Aether', [
      { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, power: 1, toughness: 1, layer: '7c' } },
      { kind: 'activated', costs: [{ kind: 'mana', mana: '{1}{G}' }], isManaAbility: false, effects: [{ kind: 'turn_face_down', what: { quantifier: 'this' } }] },
    ]) });
    g.put(0, 'Aether').act({ kind: 'start' });
    const it = g.field('Aether')[0];
    g.act({ kind: 'activate', seat: 0, iid: it, index: 1, pay: { self: true } });
    settle(g);
    expect(g.t.cards[it].faceDown).toBe(true);
    // Its own anthem is gone with its abilities: a plain 2/2 creature.
    expect(chars(g)(it)).toMatchObject({ typeLine: 'Creature', power: 2, toughness: 2 });
    expect(g.refusal({ kind: 'activate', seat: 0, iid: it, index: 1, pay: { self: true } })).toMatch(/face-down/);
  });

  it('"exchange your life total with this creature\'s toughness" (701.12): both ways, and back', () => {
    const CARDS = { ...BASE, Tree: ['Creature — Plant', 'Defender', ['0', '13']] as CardSpec };
    const g = new LiveTable(CARDS, [['Tree']], { Tree: rec('Tree', [{ kind: 'keyword', name: 'defender' }, { kind: 'activated', costs: [], isManaAbility: false, effects: [{ kind: 'exchange_life', who: 'you', with: { quantifier: 'this' } }] }]) });
    g.put(0, 'Tree').act({ kind: 'start' });
    const tree = g.field('Tree')[0];
    g.act({ kind: 'activate', seat: 0, iid: tree, index: 1, pay: { self: true } });
    settle(g);
    expect(g.t.players[0].life).toBe(13);
    expect(chars(g)(tree)?.toughness).toBe(40);
    // A +1/+1 counter applies after the toughness was set (613.4c).
    setup(g, { type: 'counter', seat: 0, iid: tree, kind: '+1/+1', delta: 1 });
    expect(chars(g)(tree)?.toughness).toBe(41);
    g.act({ kind: 'activate', seat: 0, iid: tree, index: 1, pay: { self: true } });
    settle(g);
    expect(g.t.players[0].life).toBe(41);
    expect(chars(g)(tree)?.toughness).toBe(14); // 13 again, plus the counter
  });

  it('"exchange life totals with target opponent"', () => {
    const CARDS = { ...BASE, Swap: ['Sorcery', ''] as CardSpec };
    const g = new LiveTable(CARDS, [['Swap'], []], { Swap: spell('Swap', [{ kind: 'exchange_life', who: 'you', with: 'target_opponent' }]) });
    setup(g, { type: 'life', seat: 0, delta: -30 });
    g.act({ kind: 'start' });
    cast(g, 'Swap');
    settle(g);
    expect(g.t.players.map((p) => p.life)).toEqual([40, 10]);
  });

  it('"exchange control of this and target creature an opponent controls. If you do, …": both or neither (701.12b)', () => {
    const CARDS = { ...BASE, Drake: ['Creature — Drake', 'Flying', ['3', '2']] as CardSpec };
    const drake = rec('Drake', [{ kind: 'keyword', name: 'flying' }, etb([
      { kind: 'exchange_control', a: { quantifier: 'this' }, b: { quantifier: 'target', types: ['creature'], controller: 'opponent' } },
      { kind: 'if', condition: { kind: 'did' }, then: [{ kind: 'gain_life', who: 'you', amount: 4 }] },
    ])]);
    const g = new LiveTable(CARDS, [['Drake'], ['Ogre']], { Drake: drake });
    g.put(1, 'Ogre').act({ kind: 'start' });
    const ogre = g.field('Ogre', 1)[0];
    cast(g, 'Drake');
    settle(g, (q) => (q.kind === 'choose_objects' ? [ogre] : true));
    expect(g.t.cards[ogre].controller).toBe(0);
    expect(g.t.cards[g.field('Drake')[0] ?? g.field('Drake', 1)[0]].controller).toBe(1);
    expect(g.t.players[0].life).toBe(44);
  });

  it('exchange control with nothing to exchange with does nothing, and "if you do" is false', () => {
    const CARDS = { ...BASE, Drake: ['Creature — Drake', 'Flying', ['3', '2']] as CardSpec, Kill: ['Instant', 'Destroy target creature.'] as CardSpec };
    const drake = rec('Drake', [etb([
      { kind: 'exchange_control', a: { quantifier: 'this' }, b: { quantifier: 'target', types: ['creature'], controller: 'opponent' } },
      { kind: 'if', condition: { kind: 'did' }, then: [{ kind: 'gain_life', who: 'you', amount: 4 }] },
    ])]);
    const g = new LiveTable(CARDS, [['Drake'], ['Ogre', 'Kill']], { Drake: drake });
    g.put(1, 'Ogre').act({ kind: 'start' });
    const ogre = g.field('Ogre', 1)[0];
    cast(g, 'Drake');
    // The Drake resolves; its trigger targets the Ogre; in response Ana kills the Drake.
    for (let i = 0; i < 6 && !g.snap.pending && !g.field('Drake').length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    if (g.snap.pending) g.act({ kind: 'answer', seat: 0, answer: [ogre] });
    const drakeIid = g.field('Drake')[0];
    expect(g.stackNames()).toEqual(['Drake']);
    if (g.snap.stack.priority === 0) g.act({ kind: 'pass', seat: 0 });
    cast(g, 'Kill', 1);
    settle(g, (q) => (q.kind === 'choose_objects' ? [drakeIid] : true));
    expect(names(g, 'graveyard', 0)).toEqual(['Drake']);
    expect(g.t.cards[ogre].controller).toBe(1);
    expect(g.t.players[0].life).toBe(40);
  });

  it('"if a permanent dealt damage this way would die this turn, exile it instead" (614.6)', () => {
    const CARDS = { ...BASE, Hazard: ['Instant', ''] as CardSpec, Kill: ['Instant', 'Destroy target creature.'] as CardSpec };
    const g = new LiveTable(CARDS, [['Hazard', 'Kill'], ['Elf', 'Ogre']], { Hazard: spell('Hazard', [{ kind: 'damage', to: 'any_target', amount: 1, exileIfWouldDie: true }]) });
    g.put(1, 'Elf', 'Ogre').act({ kind: 'start' });
    const [elf, ogre] = [g.field('Elf', 1)[0], g.field('Ogre', 1)[0]];
    cast(g, 'Hazard');
    settle(g, (q) => (q.kind === 'choose_objects' ? [elf] : true));
    expect(names(g, 'exile', 1)).toEqual(['Elf']);
    expect(names(g, 'graveyard', 1)).toEqual([]);
    void ogre;
  });

  it('a token created "with X +1/+1 counters on it", and a card put onto the battlefield with two kinds of counters', () => {
    const CARDS = { ...BASE, Lifter: ['Sorcery', ''] as CardSpec, Scotty: ['Sorcery', ''] as CardSpec, Ship: ['Artifact Creature — Spacecraft', '', ['1', '1']] as CardSpec };
    const g = new LiveTable(CARDS, [['Lifter', 'Scotty', 'Bear', 'Elf', 'Ship']], {
      Lifter: spell('Lifter', [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Ooze', power: '0', toughness: '0', colors: ['green'], types: ['creature', 'Ooze'], keywords: ['trample'], counters: [{ counter: '+1/+1', amount: { countOf: { quantifier: 'each', types: ['creature'], controller: 'you' } } }] } }]),
      Scotty: spell('Scotty', [{ kind: 'move', what: { quantifier: 'a', noun: 'card', anyTypes: ['creature'], zone: 'hand', controller: 'you' }, from: 'hand', to: 'battlefield', withCounters: [
        { counter: '+1/+1', amount: 2, if: { quantifier: 'a', types: ['creature'] } }, { counter: 'charge', amount: 2, if: { quantifier: 'a', subtypes: ['Spacecraft'] } }, { counter: 'stun', amount: 1, if: { quantifier: 'a', types: ['land'] } },
      ] }]),
    });
    g.put(0, 'Bear', 'Elf').act({ kind: 'start' });
    cast(g, 'Lifter');
    settle(g);
    const ooze = g.field('Ooze')[0];
    expect(g.t.cards[ooze].counters['+1/+1']).toBe(2);
    expect(chars(g)(ooze)).toMatchObject({ power: 2, toughness: 2 });
    cast(g, 'Scotty');
    settle(g, (q) => (q.kind === 'choose_objects' ? [g.hand('Ship')] : true));
    const ship = g.field('Ship')[0];
    expect(g.t.cards[ship].counters).toMatchObject({ '+1/+1': 2, charge: 2 });
    expect(g.t.cards[ship].counters.stun).toBeUndefined();
  });

  it('"counter target activated or triggered ability; that permanent loses all abilities for as long as this stays"', () => {
    const CARDS = { ...BASE, Binder: ['Creature — Merfolk Wizard', 'Flash', ['3', '2']] as CardSpec, Pinger: ['Creature — Human Wizard', '', ['1', '1']] as CardSpec, Kill: ['Instant', 'Destroy target creature.'] as CardSpec };
    const records = {
      Binder: rec('Binder', [{ kind: 'keyword', name: 'flash' }, etb([
        { kind: 'counter_spell', what: { quantifier: 'up_to_target', noun: 'ability' } },
        { kind: 'becomes', what: { quantifier: 'source_of_that', anyTypes: ['artifact', 'creature', 'planeswalker'] }, loseAbilities: true, duration: 'while_source_on_battlefield' },
      ])]),
      Pinger: rec('Pinger', [{ kind: 'activated', costs: [{ kind: 'tap' }], isManaAbility: false, effects: [{ kind: 'lose_life', who: 'each_opponent', amount: 1 }] }]),
    };
    const g = new LiveTable(CARDS, [['Pinger', 'Kill'], ['Binder']], records);
    g.put(0, 'Pinger').act({ kind: 'start' });
    const pinger = g.field('Pinger')[0];
    g.act({ kind: 'activate', seat: 0, iid: pinger, index: 0, pay: { self: true } });
    const ability = g.snap.stack.items[0].id;
    g.act({ kind: 'pass', seat: 0 });
    cast(g, 'Binder', 1);
    settle(g, (q) => (q.kind === 'choose_objects' ? [ability] : true));
    // The ability was countered: nobody lost life. The Pinger has no abilities while the Binder stays.
    expect(g.t.players[1].life).toBe(40);
    expect(chars(g)(pinger)?.noAbilities).toBe(true);
    setup(g, { type: 'tap', seat: 0, iids: [pinger], tapped: false });
    expect(g.refusal({ kind: 'activate', seat: 0, iid: pinger, index: 0, pay: { self: true } })).toMatch(/no such ability/);
    // The Binder leaves: the Pinger has its ability back.
    cast(g, 'Kill');
    settle(g, (q) => (q.kind === 'choose_objects' ? [g.field('Binder', 1)[0]] : true));
    expect(chars(g)(pinger)?.noAbilities).toBeUndefined();
    expect(g.refusal({ kind: 'activate', seat: 0, iid: pinger, index: 0, pay: { self: true } })).toBeNull();
    expect(notes(g)).not.toMatch(/by hand/);
  });
});

describe('combat: ending it, redirecting an attacker, no combat damage', () => {
  it('"end the combat phase": attackers and blockers leave combat, the stack is exiled, no damage is dealt', () => {
    const CARDS = { ...BASE, Mandate: ['Instant', ''] as CardSpec, Shock: ['Instant', 'Shock deals 2 damage to any target.'] as CardSpec };
    const g = new LiveTable(CARDS, [['Bear', 'Ogre', 'Shock'], ['Mandate']], { Mandate: spell('Mandate', [{ kind: 'end_combat' }]) });
    g.put(0, 'Bear', 'Ogre').act({ kind: 'start' });
    const [bear, ogre] = [g.field('Bear')[0], g.field('Ogre')[0]];
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: bear, defender: 1 }, { iid: ogre, defender: 1 }] });
    // Gabo fires a Shock at Ana; in response she ends the combat phase.
    cast(g, 'Shock');
    if (g.snap.pending) g.act({ kind: 'answer', seat: 0, answer: ['p1'] });
    g.act({ kind: 'pass', seat: 0 });
    cast(g, 'Mandate', 1);
    settle(g, (q) => (q.kind === 'choose_objects' ? [] : true));
    passUntil(g, 'main2');
    expect(g.t.step).toBe('main2');
    expect(g.t.players[1].life).toBe(40);
    expect(g.snap.overlay.combat ?? null).toBeNull();
    // Both spells were exiled (the Shock from the stack, the Mandate as it resolved).
    expect(names(g, 'exile', 0)).toEqual(['Shock']);
    expect(names(g, 'exile', 1)).toEqual(['Mandate']);
    expect(g.snap.stack.items).toHaveLength(0);
  });

  it('"you may reselect which player target attacking creature is attacking": it hits the new player', () => {
    const CARDS = { ...BASE, Signpost: ['Artifact', 'Flash'] as CardSpec };
    const g = new LiveTable(CARDS, [['Ogre'], ['Signpost'], []], { Signpost: rec('Signpost', [{ kind: 'keyword', name: 'flash' }, etb([{ kind: 'reselect_attack_target', what: { quantifier: 'target', types: ['creature'], is: ['attacking'] }, optional: true }])]) });
    g.put(0, 'Ogre').act({ kind: 'start' });
    const ogre = g.field('Ogre')[0];
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: ogre, defender: 1 }] });
    if (g.snap.stack.priority === 0) g.act({ kind: 'pass', seat: 0 });
    cast(g, 'Signpost', 1);
    let offered: string[] = [];
    settle(g, (q) => {
      if (q.kind === 'choose_objects' && /now attacks/.test(q.text)) { offered = q.among; return ['p2']; }
      return q.kind === 'choose_objects' ? [ogre] : true;
    });
    // It can't be pointed at its own controller; Ana herself was where it was already going.
    expect(offered).toEqual(['p2']);
    passUntil(g, 'main2');
    expect(g.t.players.map((p) => p.life)).toEqual([40, 40, 36]);
  });

  it('"this creature assigns no combat damage this combat"', () => {
    const CARDS = { ...BASE, Master: ['Creature — Demon', '', ['1', '4']] as CardSpec };
    const g = new LiveTable(CARDS, [['Master', 'Bear'], []], { Master: rec('Master', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'this' } }, effects: [
      { kind: 'set_life', who: 'defending_player', amount: 1 },
      { kind: 'rule', rule: { kind: 'cant', what: { quantifier: 'this' }, action: 'assign_combat_damage' }, duration: 'this_combat' },
    ] }]) });
    g.put(0, 'Master', 'Bear').act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: g.field('Master')[0], defender: 1 }] });
    settle(g, (q) => (q.kind === 'choose_objects' ? [] : true));
    passUntil(g, 'main2');
    // Life became 1 and the 1 combat damage wasn't dealt.
    expect(g.t.players[1].life).toBe(1);
    expect(g.t.players[1].lost).toBeFalsy();
  });
});
