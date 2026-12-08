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

describe('pieces the deck records lean on', () => {
  it('"put a +1/+1 counter on enchanted creature" from an Aura\'s own trigger; "X counters, X being that creature\'s power"', () => {
    const CARDS = { ...BASE, Growth: ['Enchantment — Aura', 'Enchant creature'] as CardSpec, Thicket: ['Enchantment', ''] as CardSpec };
    const g = new LiveTable(CARDS, [['Growth', 'Thicket', 'Ogre']], {
      Growth: rec('Growth', [{ kind: 'keyword', name: 'enchant', param: 'creature' }, etb([{ kind: 'add_counters', what: { quantifier: 'enchanted' }, counter: '+1/+1', amount: 1 }])]),
      Thicket: rec('Thicket', [etb([{ kind: 'add_counters', what: { quantifier: 'target', types: ['creature'] }, counter: '+1/+1', amount: { stat: 'power', of: { quantifier: 'that' } } }])]),
    });
    g.put(0, 'Ogre').act({ kind: 'start' });
    const ogre = g.field('Ogre')[0];
    cast(g, 'Growth');
    settle(g, (q) => (q.kind === 'choose_objects' ? [ogre] : true));
    expect(g.t.cards[ogre].counters['+1/+1']).toBe(1);
    cast(g, 'Thicket');
    settle(g, (q) => (q.kind === 'choose_objects' ? [ogre] : true));
    // It was 5/5: five more.
    expect(g.t.cards[ogre].counters['+1/+1']).toBe(6);
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('"create a token. It gains lifelink and haste until end of turn": the token just made', () => {
    const CARDS = { ...BASE, Rally: ['Sorcery', ''] as CardSpec };
    const g = new LiveTable(CARDS, [['Rally']], { Rally: spell('Rally', [
      { kind: 'create_token', who: 'you', amount: 1, token: { name: 'Goblin', power: '1', toughness: '1', colors: ['red'], types: ['creature', 'Goblin'] } },
      { kind: 'grant', what: { quantifier: 'that' }, keywords: ['lifelink', 'haste'], duration: 'end_of_turn' },
    ]) });
    g.act({ kind: 'start' });
    cast(g, 'Rally');
    settle(g);
    expect(chars(g)(g.field('Goblin')[0])?.keywords.sort()).toEqual(['haste', 'lifelink']);
  });

  it('"sacrifice that creature unless you pay {E} equal to its mana value": paid from your energy, or not payable', () => {
    for (const energy of [4, 1]) {
      const CARDS = { ...BASE, Deal: ['Sorcery', ''] as CardSpec };
      const g = new LiveTable(CARDS, [['Deal', 'Ogre']], { Deal: spell('Deal', [
        { kind: 'tap', what: { quantifier: 'target', types: ['creature'], controller: 'you' } },
        { kind: 'add_counters', what: 'you', counter: 'energy', amount: energy },
        { kind: 'unless_pays', who: 'you', costs: [{ kind: 'keyword', name: 'energy', amount: { stat: 'mana_value', of: { quantifier: 'that' } } }], effects: [{ kind: 'sacrifice', who: 'you', what: { quantifier: 'that' } }] },
      ]) });
      g.put(0, 'Ogre').act({ kind: 'start' });
      const ogre = g.field('Ogre')[0];
      cast(g, 'Deal');
      const asked: string[] = [];
      settle(g, (q) => { if (q.kind === 'pay') { asked.push(q.costs); return true; } return q.kind === 'choose_objects' ? [ogre] : true; });
      if (energy === 4) {
        expect(asked).toEqual(['4 {E}']);
        expect(g.t.players[0].counters?.energy ?? 0).toBe(0);
        expect(names(g, 'battlefield')).toEqual(['Ogre']);
      } else {
        expect(asked).toEqual([]); // one {E} can't pay four: nothing to ask
        expect(names(g, 'graveyard')).toContain('Ogre');
      }
    }
  });

  it('"exile the top card of each player\'s library; you may play one of them, paying life equal to its mana value"', () => {
    const CARDS = { ...BASE, Nezumi: ['Sorcery', ''] as CardSpec };
    const g = new LiveTable(CARDS, [['Nezumi'], ['Ogre'], ['Bear']], { Nezumi: spell('Nezumi', [{ kind: 'impulse', who: 'you', from: 'each_player', amount: 1, mode: 'play', until: 'end_of_turn', limit: 1, altCosts: [{ kind: 'pay_life', amount: { stat: 'mana_value', of: { quantifier: 'that' } } }] }]) });
    setup(g, { type: 'move', seat: 1, iids: [g.hand('Ogre', 1)], to: 'library', where: 'top' }, { type: 'move', seat: 2, iids: [g.hand('Bear', 2)], to: 'library', where: 'top' });
    g.act({ kind: 'start' });
    cast(g, 'Nezumi');
    settle(g);
    const [mine, ogre, bear] = [g.t.players[0].zones.exile[0], g.t.players[1].zones.exile[0], g.t.players[2].zones.exile[0]];
    expect(g.snap.overlay.mayPlay).toMatchObject([{ iids: [mine, ogre, bear], limit: 1, lifeForCost: true }]);
    // Ana's Ogre, for 4 life and no mana.
    g.act({ kind: 'cast', seat: 0, iid: ogre });
    settle(g);
    expect(g.t.players[0].life).toBe(36);
    expect(g.t.cards[ogre].controller).toBe(0);
    // One of them only: the others stay exiled, with no permission left.
    expect(g.snap.overlay.mayPlay ?? []).toEqual([]);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: bear, pay: { self: true } })).not.toBeNull();
  });

  it('"if it\'s a combat phase, you may end the combat phase": not asked in a main phase', () => {
    const CARDS = { ...BASE, Mandate: ['Instant', ''] as CardSpec };
    const g = new LiveTable(CARDS, [['Mandate', 'Bear']], { Mandate: spell('Mandate', [{ kind: 'untap', what: { quantifier: 'each', types: ['creature'], controller: 'you' } }, { kind: 'if', condition: { kind: 'any_combat' }, then: [{ kind: 'may', who: 'you', effects: [{ kind: 'end_combat' }] }] }]) });
    g.put(0, 'Bear');
    setup(g, { type: 'tap', seat: 0, iids: [g.field('Bear')[0]], tapped: true });
    g.act({ kind: 'start' });
    cast(g, 'Mandate');
    settle(g, (q) => { throw new Error(`asked ${q.kind}`); });
    expect(g.t.cards[g.field('Bear')[0]].tapped).toBe(false);
    expect(names(g, 'graveyard')).toEqual(['Mandate']);
  });

  it('"for each player, up to one other target artifact or creature that player controls": at most one per player', () => {
    const CARDS = { ...BASE, Pirate: ['Creature — Human Pirate', '', ['2', '3']] as CardSpec };
    const g = new LiveTable(CARDS, [['Pirate', 'Elf'], ['Bear', 'Ogre']], { Pirate: rec('Pirate', [etb([{ kind: 'tap', what: { quantifier: 'any_number_target', anyTypes: ['artifact', 'creature'], notThis: true, differentControllers: true } }])]) });
    g.put(0, 'Elf').put(1, 'Bear', 'Ogre').act({ kind: 'start' });
    const [elf, bear, ogre] = [g.field('Elf')[0], g.field('Bear', 1)[0], g.field('Ogre', 1)[0]];
    cast(g, 'Pirate');
    for (let i = 0; i < 6 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.question?.text).toMatch(/at most one for each player/);
    expect(g.refusal({ kind: 'answer', seat: 0, answer: [bear, ogre] })).toMatch(/at most one for each player/);
    g.act({ kind: 'answer', seat: 0, answer: [elf, ogre] });
    settle(g);
    expect([elf, bear, ogre].map((x) => g.t.cards[x].tapped)).toEqual([true, false, true]);
  });

  it('"it\'s no longer suspected": menace and "can\'t block" go with the designation', () => {
    const CARDS = { ...BASE, Goat: ['Creature — Goat', '', ['1', '1']] as CardSpec };
    const g = new LiveTable(CARDS, [['Goat', 'Bear']], { Goat: rec('Goat', [
      etb([{ kind: 'keyword_action', name: 'suspect', what: { quantifier: 'this' } }]),
      { kind: 'triggered', event: { on: 'enters', what: { quantifier: 'one_or_more', types: ['creature'], controller: 'you', notThis: true } }, effects: [
        { kind: 'may', who: 'you', effects: [{ kind: 'keyword_action', name: 'suspect', what: { quantifier: 'one_of_those', notThis: true } }], ifDo: [{ kind: 'keyword_action', name: 'unsuspect', what: { quantifier: 'this' } }] },
      ] },
    ]) });
    g.act({ kind: 'start' });
    cast(g, 'Goat');
    settle(g);
    const goat = g.field('Goat')[0];
    expect(chars(g)(goat)?.keywords).toContain('menace');
    cast(g, 'Bear');
    settle(g);
    const bear = g.field('Bear')[0];
    expect(g.t.cards[goat].chosen?.suspected).toBeUndefined();
    expect(chars(g)(goat)?.keywords).not.toContain('menace');
    expect(g.t.cards[bear].chosen?.suspected).toBe('yes');
  });

  it('"for each opponent, exile up to one target nonland permanent that player controls until this leaves": chosen on the stack, one each', () => {
    const CARDS = { ...BASE, Grasp: ['Enchantment', ''] as CardSpec, Kill: ['Instant', 'Destroy target permanent.'] as CardSpec };
    const g = new LiveTable(CARDS, [['Grasp', 'Kill'], ['Bear', 'Ogre'], ['Elf']], { Grasp: rec('Grasp', [etb([{ kind: 'for_each', of: 'each_opponent', effects: [
      { kind: 'exile', what: { quantifier: 'up_to_target', count: 1, noun: 'permanent', notTypes: ['land'], controller: 'that_player' }, until: 'source_leaves' },
    ] }])]) });
    g.put(1, 'Bear', 'Ogre').put(2, 'Elf').act({ kind: 'start' });
    const [bear, ogre, elf] = [g.field('Bear', 1)[0], g.field('Ogre', 1)[0], g.field('Elf', 2)[0]];
    cast(g, 'Grasp');
    for (let i = 0; i < 6 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.question).toMatchObject({ kind: 'choose_objects', min: 0 });
    expect(g.question?.kind === 'choose_objects' ? [...g.question.among].sort() : []).toEqual([bear, ogre, elf].sort());
    expect(g.refusal({ kind: 'answer', seat: 0, answer: [bear, ogre] })).toMatch(/at most one for each player/);
    g.act({ kind: 'answer', seat: 0, answer: [ogre, elf] });
    settle(g);
    expect(names(g, 'exile', 1)).toEqual(['Ogre']);
    expect(names(g, 'exile', 2)).toEqual(['Elf']);
    expect(names(g, 'battlefield', 1)).toEqual(['Bear']);
    // The enchantment leaves: both come back.
    cast(g, 'Kill');
    settle(g, (q) => (q.kind === 'choose_objects' ? [g.field('Grasp')[0]] : true));
    expect(names(g, 'battlefield', 1).sort()).toEqual(['Bear', 'Ogre']);
    expect(names(g, 'battlefield', 2)).toEqual(['Elf']);
    expect(notes(g)).not.toMatch(/by hand/);
  });
});
