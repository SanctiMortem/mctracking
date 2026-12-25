/** Bot council: endless mana and what it is for, abilities that win or do nothing, a boost used twice, what a tutor finds, and what order that asks for. */
import { apply } from '@/game/core';
import { viewFor } from '@/game/view';
import { aiStep, waitingOn } from '@/rules/ai/driver';
import { AiPlayer } from '@/rules/ai/player';
import type { Ability, CardBehaviour, Cost, Effect, ObjectSpec } from '@/rules/behaviour/types';
import type { RulesAction } from '@/rules/engine/live';
import { etb, rec, spell, table, type CardSpec } from './liveZonesKit';
import type { LiveTable } from './liveTable';

const TAP: Cost = { kind: 'tap' };
const pay = (mana: string): Cost => ({ kind: 'mana', mana });
const act = (costs: Cost[], effects: unknown[], isManaAbility = false): Ability => ({ kind: 'activated', costs, effects, isManaAbility } as Ability);
const on = (event: unknown, effects: unknown[]): Ability => ({ kind: 'triggered', event, effects } as Ability);
const ELVES = { quantifier: 'each', controller: 'you', subtypes: ['Elf'] };
const EQUIP = (mana: string): Ability => ({ ...act([pay(mana)], [{ kind: 'attach', what: { quantifier: 'this' }, to: target({ controller: 'you' }) }]), timing: 'sorcery', keyword: 'equip' } as Ability);
const count = (what: object) => ({ countOf: what });
const draw = (amount: number) => ({ kind: 'draw', who: 'you', amount });
const boost = (what: object, power: unknown) => ({ kind: 'pump', what, power, toughness: power, duration: 'end_of_turn' });
const target = (more: Partial<ObjectSpec> = {}) => ({ quantifier: 'target', types: ['creature'], ...more });
const find = (to: string) => ({ kind: 'search_library', who: 'you', what: { quantifier: 'a', count: 1, noun: 'card', zone: 'library', controller: 'you', types: ['creature'] }, to, shuffle: true });

const CARDS: Record<string, CardSpec> = {
  Blank: ['Sorcery', '', undefined, 9, '{8}{G}'],
  Sprout: ['Creature — Elf', '', ['1', '1'], 1, '{G}'], Seedling: ['Creature — Elf', '', ['1', '1'], 1, '{G}'], Brute: ['Creature — Ogre', '', ['4', '4'], 4, '{3}{G}'], Colossus: ['Creature — Giant', '', ['7', '7'], 7, '{6}{G}'],
  Grove: ['Creature — Elf', '', ['1', '1'], 3, '{2}{G}'], Rod: ['Artifact', '', undefined, 3, '{3}'], Horn: ['Artifact', '', undefined, 3, '{3}'], Tome: ['Artifact', '', undefined, 3, '{3}'],
  Elder: ['Creature — Elf', '', ['2', '2'], 3, '{2}{G}'], Mender: ['Creature — Elf', '', ['2', '2'], 3, '{2}{G}'], Drummer: ['Creature — Elf', '', ['1', '1'], 3, '{2}{G}'], Waker: ['Artifact', '', undefined, 1, '{1}'],
  Seeker: ['Creature — Elf', '', ['2', '2'], 2, '{1}{G}'], Muster: ['Sorcery', '', undefined, 3, '{2}{G}'], Call: ['Instant', '', undefined, 1, '{G}'], Plea: ['Sorcery', '', undefined, 1, '{G}'], Watcher: ['Creature — Elf', '', ['2', '3'], 4, '{3}{G}'],
  Wolf: ['Creature — Wolf', '', ['3', '3'], 3, '{2}{G}'], Badge: ['Artifact — Equipment', '', undefined, 3, '{3}'], Press: ['Artifact', '', undefined, 3, '{3}'], Blade: ['Artifact — Equipment', '', undefined, 2, '{2}'],
  Echoer: ['Creature — Shaman', '', ['2', '2'], 3, '{2}{G}'], Rouse: ['Instant', '', undefined, 1, '{G}'], Relic: ['Artifact', '', undefined, 1, '{1}'],
  Stampede: ['Creature — Beast', '', ['5', '5'], 5, '{4}{G}'], Toll: ['Creature — Ogre', '', ['4', '4'], 5, '{4}{G}'],
};
const RECS: Record<string, CardBehaviour> = {
  // {T}: add {G} for each Elf you control.
  Grove: rec('Grove', [act([TAP], [{ kind: 'add_mana', produces: ['{G}'], amount: count(ELVES) }], true)]),
  // {1}: untap this. {3}, {T}: untap target creature.
  Rod: rec('Rod', [act([pay('{1}')], [{ kind: 'untap', what: { quantifier: 'this' } }]), act([pay('{3}'), TAP], [{ kind: 'untap', what: target() }])]),
  // {4}{G}: Elves you control get +3/+3 until end of turn.
  Horn: rec('Horn', [act([pay('{4}{G}')], [boost({ ...ELVES, types: ['creature'] }, 3)])]),
  // {5}: draw a card.
  Tome: rec('Tome', [act([pay('{5}')], [draw(1)])]),
  // {T}, tap three untapped Elves you control: each opponent loses 5 life.
  Elder: rec('Elder', [act([TAP, { kind: 'tap_other', what: { quantifier: 'a', count: 3, subtypes: ['Elf'], controller: 'you', is: ['untapped'] } } as unknown as Cost], [{ kind: 'lose_life', who: 'each_opponent', amount: 5 }])]),
  // {G}: regenerate another target Elf.
  Mender: rec('Mender', [act([pay('{G}')], [{ kind: 'regenerate', what: { quantifier: 'another_target', subtypes: ['Elf'] } }])]),
  // {T}: target creature gets +4/+4 until end of turn.
  Drummer: rec('Drummer', [act([TAP], [boost(target(), 4)])]),
  // {G}, {T}: untap target Elf.
  Waker: rec('Waker', [act([pay('{G}'), TAP], [{ kind: 'untap', what: { quantifier: 'target', subtypes: ['Elf'] } }])]),
  // {G}, {T}, discard a creature card: search for a creature card.
  Seeker: rec('Seeker', [act([pay('{G}'), TAP, { kind: 'discard', amount: 1, what: { quantifier: 'a', types: ['creature'], noun: 'card' } } as Cost], [find('hand')])]),
  // A 1/1 Elf for each Elf you control.
  Muster: spell('Muster', [{ kind: 'create_token', who: 'you', amount: count(ELVES), token: { name: 'Elf', power: '1', toughness: '1', types: ['creature', 'Elf'] } } as Effect]),
  Plea: spell('Plea', [find('hand') as Effect]),
  Call: spell('Call', [find('library_top') as Effect]),
  // Whenever you cast a creature spell, draw a card.
  Watcher: rec('Watcher', [on({ on: 'cast', who: 'you', what: { quantifier: 'a', types: ['creature'] } }, [draw(1)])]),
  // The equipped creature: "whenever this attacks, draw a card for each other creature you control with a Badge attached". Equip {1}.
  Badge: rec('Badge', [{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'equipped', types: ['creature'] }, keywords: [], layer: '6', abilities: [on({ on: 'attacks', what: { quantifier: 'this' } }, [{ kind: 'draw', who: 'you', amount: count({ quantifier: 'each', types: ['creature'], controller: 'you', notThis: true, attachedWith: { quantifier: 'a', subtypes: ['Equipment'] } }) }])] } } as unknown as Ability, EQUIP('{1}')]),
  // Equipped creature gets +3/+3. Equip {1}.
  Blade: rec('Blade', [{ kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'equipped', types: ['creature'] }, power: 3, toughness: 3, layer: '7c' } } as unknown as Ability, EQUIP('{1}')]),
  // {2}: create a token copy of target Equipment you control.
  Press: rec('Press', [act([pay('{2}')], [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'copy', types: [], copyOf: { quantifier: 'target', subtypes: ['Equipment'], controller: 'you' } } }])]),
  // {T}, sacrifice an artifact: a token copy of another target creature you control, with haste, sacrificed at the end of the turn.
  Echoer: rec('Echoer', [act([TAP, { kind: 'sacrifice', what: { quantifier: 'a', types: ['artifact'] } } as Cost], [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'copy', types: [], copyOf: { quantifier: 'another_target', types: ['creature'], controller: 'you' } } }, { kind: 'grant', what: { quantifier: 'that' }, keywords: ['haste'], duration: 'permanent' }, { kind: 'delayed', event: { on: 'step', step: 'end', whose: 'next' }, effects: [{ kind: 'sacrifice', who: 'you', what: { quantifier: 'that' } }] }])]),
  // Untap all creatures you control.
  Rouse: spell('Rouse', [{ kind: 'untap', what: { quantifier: 'each', types: ['creature'], controller: 'you' } } as Effect]),
  // When it enters, creatures you control get +X/+X until end of turn, X the creatures you control.
  Stampede: rec('Stampede', [etb([boost({ quantifier: 'each', controller: 'you', types: ['creature'] }, count({ quantifier: 'each', controller: 'you', types: ['creature'] })) as Effect])]),
  // At the beginning of each upkeep, that player sacrifices a creature that isn't an Ogre.
  Toll: rec('Toll', [on({ on: 'step', step: 'upkeep', whose: 'each' }, [{ kind: 'sacrifice', who: 'that_player', what: { quantifier: 'a', types: ['creature'], notSubtypes: ['Ogre'] } }])]),
};
const F = (n: number) => Array<string>(n).fill('Forest');

const scene = (hand: string[], field: string[], theirs: string[] = [], life = 40, library: string[] = []) => {
  const deck = [...library, ...Array<string>(20).fill('Blank')];
  const g = table({ ...CARDS }, [[...hand, ...field, ...deck], [...theirs, ...Array<string>(20).fill('Blank')]], RECS, false);
  for (const seat of [0, 1]) g.t = apply(g.t, { type: 'move', seat, iids: g.t.players[seat].zones.hand.filter((i) => ['Blank', ...(seat ? [] : library)].includes(g.t.cards[i].defId)), to: 'library' });
  g.put(0, ...field);
  if (theirs.length) g.put(1, ...theirs);
  g.act({ kind: 'start', flow: 'auto' });
  g.t = { ...g.t, players: g.t.players.map((x) => (x.seat === 1 ? { ...x, life } : x)) };
  return g;
};
/** The computer plays seat 0 to the end of its turn; the other seat passes and doesn't block. What it did, in order. */
function play(g: LiveTable, most = 400) {
  const did: RulesAction[] = [], p = new AiPlayer(0, g.behaviourOf), turn = g.t.turn;
  let i = 0;
  for (; i < most && g.t.turn === turn && !g.t.players.some((x) => x.lost); i++) {
    if (waitingOn(g.t) === 0) {
      const st = aiStep(g.t, 0, p, g.behaviourOf);
      if (!st) break;
      if (st.action) did.push(st.action);
      for (const e of st.events) g.t = apply(g.t, e);
    } else g.act(g.snap.pending ? { kind: 'answer', seat: 1, answer: [] } : { kind: 'pass', seat: 1 });
  }
  expect(i).toBeLessThan(most);
  return did;
}
const used = (did: RulesAction[], iid: string) => did.filter((a) => a.kind === 'activate' && a.iid === iid).length;
const casts = (did: RulesAction[], g: LiveTable) => did.flatMap((a) => (a.kind === 'cast' ? [g.t.cards[a.iid].defId] : []));

describe('endless mana', () => {
  const LOOP = ['Grove', 'Rod', 'Sprout', 'Sprout', 'Sprout', 'Sprout', 'Sprout'];
  it('is made for the boost that kills, then it attacks', () => {
    const g = scene([], [...F(3), ...LOOP, 'Horn'], ['Colossus']);
    const did = play(g);
    expect(used(did, g.field('Horn')[0])).toBeGreaterThan(1);
    expect(g.t.players[1].life).toBeLessThanOrEqual(0);
  });
  it('draws with it, and stops', () => {
    const g = scene([], [...F(3), ...LOOP, 'Tome'], ['Colossus']);
    const before = g.t.players[0].zones.hand.length;
    const did = play(g);
    // (A loop that only draws stays short: the others at the table watch every round.)
    expect(did.filter((x) => x.kind === 'activate').length).toBeLessThanOrEqual(100);
    expect(g.t.players[0].zones.hand.length).toBeGreaterThan(before + 2);
    expect(g.t.players[0].lost).toBeFalsy();
  });
  it('is not started with no use for it', () => {
    const g = scene([], [...F(3), ...LOOP], ['Colossus']);
    expect(used(play(g), g.field('Rod')[0])).toBeLessThan(2);
  });
  it('a tutor finds the piece that is missing', () => {
    const g = scene(['Plea'], [...F(4), 'Rod', 'Sprout', 'Sprout', 'Sprout', 'Sprout', 'Sprout', 'Horn'], ['Colossus'], 40, ['Colossus', 'Grove', 'Brute']);
    expect(casts(play(g), g)).toEqual(['Plea', 'Grove']);
  });
});

describe('abilities', () => {
  it('taps its Elves for their last life', () => {
    const g = scene([], [...F(1), 'Elder', 'Sprout', 'Sprout', 'Sprout'], ['Colossus', 'Colossus'], 5);
    expect(used(play(g), g.field('Elder')[0])).toBe(1);
    expect(g.t.players[1].life).toBe(0);
  });
  it('regenerates nothing while nothing threatens it', () => {
    const g = scene([], [...F(4), 'Mender', 'Sprout'], ['Colossus']);
    expect(used(play(g), g.field('Mender')[0])).toBe(0);
  });
  it('uses a boost again once untapped, when that kills', () => {
    const g = scene([], [...F(2), 'Drummer', 'Waker', 'Brute'], [], 12);
    const did = play(g);
    expect(used(did, g.field('Drummer')[0])).toBe(2);
    expect(g.t.players[1].life).toBeLessThanOrEqual(0);
  });
  it('trades a small creature in hand for the best one in the library', () => {
    const g = scene(['Sprout', 'Brute'], [...F(5), 'Seeker'], ['Colossus'], 40, ['Stampede']);
    expect(used(play(g), g.field('Seeker')[0])).toBe(1);
    expect(g.t.players[0].zones.graveyard.map((i) => g.t.cards[i].defId)).toEqual(['Sprout']);
  });
});

describe('what a card is waiting for', () => {
  it('cheap Elves before the spell that counts them', () => {
    const g = scene(['Muster', 'Sprout', 'Seedling'], [...F(5), 'Sprout'], ['Colossus']);
    expect(casts(play(g), g).at(-1)).toBe('Muster');
  });
  it('the card on top before the creature that draws it', () => {
    const g = scene(['Call', 'Sprout'], [...F(2), 'Watcher'], ['Colossus'], 40, ['Brute']);
    expect(casts(play(g), g)).toEqual(['Call', 'Sprout']);
  });
  it('a creature made for one big attack: kept with one attacker, cast when it kills', () => {
    const alone = scene(['Stampede', 'Brute'], [...F(5), 'Sprout'], ['Colossus']);
    expect(casts(play(alone), alone)).toEqual(['Brute']);
    const many = scene(['Stampede', 'Brute'], [...F(5), 'Sprout', 'Sprout', 'Sprout', 'Sprout', 'Sprout'], [], 30);
    expect(casts(play(many), many)[0]).toBe('Stampede');
    expect(many.t.players[1].life).toBeLessThanOrEqual(0);
  });
  it('"that player sacrifices": wanted against one big creature, not when only its own would go', () => {
    const big = scene(['Toll', 'Watcher'], F(5), ['Colossus']);
    expect(casts(play(big), big)).toEqual(['Toll']);
    const none = scene(['Toll', 'Watcher'], [...F(5), 'Brute', 'Drummer']);
    expect(casts(play(none), none)).toEqual(['Watcher']);
  });
});

describe('mana and cards not thrown away', () => {
  it('untaps a mana maker for a spell only when that then pays for it', () => {
    // Three lands: {G} and the Waker for one {G} back buys nothing.
    const g = scene(['Watcher'], [...F(3), 'Waker', 'Grove'], ['Colossus']);
    g.t = apply(g.t, { type: 'tap', seat: 0, iids: g.field('Grove'), tapped: true });
    expect(new AiPlayer(0, g.behaviourOf).decide(viewFor(g.t, 0))).not.toMatchObject({ kind: 'activate' });
    // With three Elves it does.
    const g2 = scene(['Watcher'], [...F(3), 'Waker', 'Grove', 'Elder', 'Mender'], ['Colossus']);
    g2.t = apply(g2.t, { type: 'tap', seat: 0, iids: g2.field('Grove'), tapped: true });
    const did2 = play(g2);
    expect(used(did2, g2.field('Waker')[0])).toBe(1);
    expect(casts(did2, g2)).toEqual(['Watcher']);
  });
  it('Equipment that counts the others who wear one: nothing alone, one each when there are two', () => {
    const one = scene([], [...F(3), 'Badge', 'Wolf', 'Brute']);
    expect(used(play(one), one.field('Badge')[0])).toBe(0);
    const two = scene([], [...F(3), 'Badge', 'Badge', 'Wolf', 'Brute']);
    play(two);
    const on2 = two.field('Badge').map((i) => two.t.cards[i].attachedTo);
    expect(new Set(on2).size).toBe(2);
  });
  it('no Equipment moved with the mana of a spell when nobody attacks', () => {
    const g = scene(['Brute'], [...F(4), 'Blade', 'Sprout'], ['Colossus', 'Colossus']);
    expect(casts(play(g), g)).toEqual(['Brute']);
  });
  it('no copy of Equipment with nobody to wear it', () => {
    const g = scene(['Wolf'], [...F(4), 'Press', 'Blade']);
    const did = play(g);
    expect(casts(did, g)).toEqual(['Wolf']);
    expect(used(did, g.field('Press')[0])).toBe(0);
  });
  it('a copy that goes at the end of the turn is made to attack, not after', () => {
    const g = scene([], [...F(1), 'Echoer', 'Colossus', 'Relic']);
    const p = new AiPlayer(0, g.behaviourOf);
    expect(p.decide(viewFor(g.t, 0))).toMatchObject({ kind: 'activate', iid: g.field('Echoer')[0] });
    const late = scene([], [...F(1), 'Echoer', 'Colossus', 'Relic']);
    for (let i = 0; i < 60 && late.t.step !== 'main2'; i++) late.act(late.snap.pending ? { kind: 'answer', seat: late.snap.pending.seat, answer: [] } : { kind: 'pass', seat: late.snap.stack.priority! });
    expect(late.t.step).toBe('main2');
    expect(new AiPlayer(0, late.behaviourOf).decide(viewFor(late.t, 0))).not.toMatchObject({ kind: 'activate' });
  });
  it('in their end step: no regeneration, no untapping what untaps anyway', () => {
    const g = scene(['Rouse'], [...F(4), 'Mender', 'Brute'], ['Colossus']);
    g.t = { ...g.t, activeSeat: 1, step: 'end' };
    expect(g.snap.stack.priority).toBe(0);
    g.t = apply(g.t, { type: 'tap', seat: 0, iids: g.field('Brute'), tapped: true });
    expect(new AiPlayer(0, g.behaviourOf).decide(viewFor(g.t, 0))).toMatchObject({ kind: 'pass' });
  });
});
