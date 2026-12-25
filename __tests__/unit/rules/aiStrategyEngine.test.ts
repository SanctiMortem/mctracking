/**
 * The computer's engines on its own turn (rules/ai/engines.ts, workshop.ts, tricks.ts): sacrifices, loops, Equipment,
 * boosts, faces, lands, copies, sneak. Made-up cards with their records given directly, played through the real engine.
 */
import { apply } from '@/game/core';
import { viewFor } from '@/game/view';
import { aiStep, waitingOn } from '@/rules/ai/driver';
import { progress, Rounds, type EngineCx } from '@/rules/ai/engines';
import { AiPlayer } from '@/rules/ai/player';
import type { Ability, CardBehaviour, Cost, Effect, ObjectSpec } from '@/rules/behaviour/types';
import type { RulesAction } from '@/rules/engine/live';
import { kw, rec, table, type CardSpec } from './liveZonesKit';
import type { LiveTable } from './liveTable';

const act = (costs: Cost[], effects: Effect[], more: Partial<Extract<Ability, { kind: 'activated' }>> = {}): Ability => ({ kind: 'activated', costs, effects, isManaAbility: false, ...more });
const on = (event: unknown, effects: unknown[]): Ability => ({ kind: 'triggered', event, effects } as Ability);
const stat = (effect: unknown): Ability => ({ kind: 'static', effect } as Ability);
const target = (more: Partial<ObjectSpec> = {}): ObjectSpec => ({ quantifier: 'target', types: ['creature'], ...more });
const TAP: Cost = { kind: 'tap' }, SAC: Cost = { kind: 'sacrifice', what: { quantifier: 'a', types: ['creature'] } }, SELF: Cost = { kind: 'sacrifice', what: { quantifier: 'this' } };
const pay = (mana: string): Cost => ({ kind: 'mana', mana });
const draw = (amount: number): Effect => ({ kind: 'draw', who: 'you', amount });
const drain = (amount: number) => ({ kind: 'lose_life', who: 'each_opponent', amount }) as Effect;
const EQUIPPED = { quantifier: 'equipped', types: ['creature'] };
const equip = (mana: string) => act([pay(mana)], [{ kind: 'attach', what: { quantifier: 'this' }, to: target({ controller: 'you' }) }], { timing: 'sorcery', keyword: 'equip' });
const token = (name: string, p: string, t: string, more: object = {}) => ({ kind: 'create_token', who: 'you', amount: 1, token: { name, power: p, toughness: t, types: ['creature', name], ...more } }) as Effect;

const CARDS: Record<string, CardSpec> = {
  Blank: ['Sorcery', '', undefined, 9, '{8}{G}'],
  Mouse: ['Creature — Mouse', '', ['1', '1'], 1, '{G}'], Brute: ['Creature — Ogre', '', ['4', '4'], 4, '{3}{G}'], Colossus: ['Creature — Giant', '', ['7', '7'], 7, '{6}{G}'],
  Hawk: ['Creature — Bird', 'Flying', ['2', '2'], 2, '{1}{G}'],
  Pyre: ['Artifact', '', undefined, 1, '{1}'], Hatcher: ['Creature — Lizard', '', ['3', '3'], 3, '{2}{G}'], Mourner: ['Enchantment', '', undefined, 2, '{1}{G}'],
  Phoenix: ['Creature — Phoenix', '', ['1', '1'], 1, '{G}'], Again: ['Enchantment', '', undefined, 3, '{2}{G}'],
  Clamp: ['Artifact — Equipment', '', undefined, 1, '{1}'], Boots: ['Artifact — Equipment', '', undefined, 2, '{2}'],
  Vault: ['Artifact', '', undefined, 2, '{2}'], Quarry: ['Land', '', undefined, 0], Metro: ['Land', '', undefined, 0], Field: ['Land', '', undefined, 0],
  Firecat: ['Creature — Cat', '', ['2', '2'], 2, '{1}{G}'], Mirrorer: ['Creature — Shaman', '', ['2', '2'], 3, '{2}{G}'], Raider: ['Creature — Dragon', 'Flying', ['4', '4'], 4, '{3}{G}'],
  Lurker: ['Creature — Beast', '', ['6', '6'], 6, '{4}{G}{G}'], Twig: ['Creature — Beast', '', ['1', '1'], 1, '{G}'],
  Weaver: ['Creature — Elf', '', ['1', '1'], 1, '{G}'], Slipper: ['Creature — Ninja Turtle', '', ['5', '5'], 6, '{5}{G}'], Oven: ['Artifact', '', undefined, 1, '{1}'],
};
const RECS: Record<string, CardBehaviour> = {
  // Sacrifice a creature: each opponent loses 1 life.
  Pyre: rec('Pyre', [act([SAC], [drain(1)])]),
  // {1}, {T}: create a 0/1 Pod with defender. Whenever a Pod of yours dies, draw two cards.
  Hatcher: rec('Hatcher', [act([pay('{1}'), TAP], [token('Pod', '0', '1', { keywords: ['defender'] })]), on({ on: 'dies', what: { quantifier: 'a', subtypes: ['Pod'], controller: 'you' } }, [draw(2)])]),
  // Whenever a Phoenix of yours dies, return it to the battlefield.
  Again: rec('Again', [on({ on: 'dies', what: { quantifier: 'a', subtypes: ['Phoenix'], controller: 'you' } }, [{ kind: 'return_from_graveyard', what: { quantifier: 'that' }, to: 'battlefield' }])]),
  Clamp: rec('Clamp', [stat({ kind: 'pump_all', what: EQUIPPED, power: 1, toughness: -1, layer: '7c' }), on({ on: 'dies', what: EQUIPPED }, [draw(2)]), equip('{1}')]),
  Boots: rec('Boots', [stat({ kind: 'grant_all', what: EQUIPPED, keywords: ['haste', 'shroud'], layer: '6' }), equip('{0}')]),
  // Sacrifice a creature: add {C}{C}.
  Vault: rec('Vault', [{ ...act([SAC], [{ kind: 'add_mana', produces: ['{C}', '{C}'] }]), isManaAbility: true } as Ability]),
  // {T}: add {C}. {T}, sacrifice this: destroy target land.
  Quarry: rec('Quarry', [{ ...act([TAP], [{ kind: 'add_mana', produces: ['{C}'] }]), isManaAbility: true } as Ability, act([TAP, SELF], [{ kind: 'destroy', what: { quantifier: 'target', types: ['land'] } }])]),
  // {T}: add {G}{G}{G}.
  Metro: rec('Metro', [{ ...act([TAP], [{ kind: 'add_mana', produces: ['{G}', '{G}', '{G}'] }]), isManaAbility: true } as Ability]),
  Field: rec('Field', [{ ...act([TAP], [{ kind: 'add_mana', produces: ['{G}'] }]), isManaAbility: true } as Ability]),
  // {G}: this gets +1/+0 until end of turn.
  Firecat: rec('Firecat', [act([pay('{G}')], [{ kind: 'pump', what: { quantifier: 'this' }, power: 1, toughness: 0, duration: 'end_of_turn' } as Effect])]),
  // {T}: create a token copy of target creature you control, with haste; sacrifice it at the next end step.
  Mirrorer: rec('Mirrorer', [act([TAP], [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'copy', types: [], copyOf: target({ quantifier: 'another_target' as never, controller: 'you' }), exceptions: { keywords: ['haste'] } } }, { kind: 'delayed', event: { on: 'step', step: 'end', whose: 'next' }, effects: [{ kind: 'sacrifice', who: 'you', what: { quantifier: 'that' } }] }] as Effect[])]),
  Lurker: rec('Lurker', [kw('morph', '{2}{G}')]), Twig: rec('Twig', [kw('morph', '{2}{G}')]),
  // {T}: untap target land.
  Weaver: rec('Weaver', [act([TAP], [{ kind: 'untap', what: { quantifier: 'target', types: ['land'] } }])]),
  Slipper: rec('Slipper', [kw('sneak', '{1}{G}')]),
  // {T}: create a Food or a Treasure.
  Oven: rec('Oven', [act([TAP], [{ kind: 'choose_one', who: 'you', options: ['Food', 'Treasure'].map((n) => [{ kind: 'create_token', who: 'you', amount: 1, token: { name: n, types: ['artifact', n] } }]) }] as Effect[])]),
};

const scene = (hand: string[], field: string[], theirs: string[] = []) => {
  const deck = Array<string>(20).fill('Blank');
  const g = table({ ...CARDS }, [[...hand, ...field, ...deck], [...theirs, ...deck]], RECS, false);
  // (A library to draw from.)
  for (const seat of [0, 1]) g.t = apply(g.t, { type: 'move', seat, iids: g.t.players[seat].zones.hand.filter((i) => g.t.cards[i].defId === 'Blank'), to: 'library' });
  if (field.length) g.put(0, ...field);
  if (theirs.length) g.put(1, ...theirs);
  g.act({ kind: 'start', flow: 'auto' });
  return g;
};
const ai = (g: LiveTable) => new AiPlayer(0, g.behaviourOf);
const decide = (g: LiveTable, p = ai(g)) => p.decide(viewFor(g.t, 0));
const life = (g: LiveTable, seat: number, n: number) => { g.t = { ...g.t, players: g.t.players.map((x) => (x.seat === seat ? { ...x, life: n } : x)) }; return g; };

/** The computer plays seat 0 until `stop` (or the end of its turn); the other seat passes and doesn't block. What it did, in order. */
function play(g: LiveTable, stop: (g: LiveTable) => boolean = () => false, most = 400) {
  const did: RulesAction[] = [];
  const p = ai(g), turn = g.t.turn;
  for (let i = 0; i < most && g.t.turn === turn && !stop(g); i++) {
    const seat = waitingOn(g.t);
    if (seat === 0) {
      const st = aiStep(g.t, 0, p, g.behaviourOf);
      if (!st) break;
      if (st.action) did.push(st.action);
      for (const e of st.events) g.t = apply(g.t, e);
    } else g.act(g.snap.pending ? { kind: 'answer', seat: 1, answer: [] } : { kind: 'pass', seat: 1 });
    if (g.t.players.some((x) => x.lost)) break;
  }
  return did;
}
const used = (did: RulesAction[], g: LiveTable, iid: string) => did.filter((a) => a.kind === 'activate' && a.iid === iid).length;

describe('what a death brings', () => {
  it('makes the token its triggers reward and gives it up, before a creature worth more is touched', () => {
    const g = scene([], ['Forest', 'Forest', 'Hatcher', 'Pyre', 'Brute'], ['Colossus']);
    const hand = g.t.players[0].zones.hand.length;
    const did = play(g);
    expect(used(did, g, g.field('Hatcher')[0])).toBe(1);
    expect(g.t.players[0].zones.hand.length).toBe(hand + 2);
    expect(g.field('Brute')).toHaveLength(1);
  });
  it('a creature is not given up for one life', () => {
    const g = scene([], ['Forest', 'Pyre', 'Brute'], ['Colossus']);
    expect(decide(g)).toMatchObject({ kind: 'pass' });
  });
  it('a creature that dies in its fight anyway is given up after the blocks', () => {
    const g = scene([], ['Pyre', 'Brute'], ['Colossus']);
    for (let i = 0; i < 40 && !(g.t.step === 'declare_blockers' && g.snap.stack.priority === 0 && !g.snap.pending); i++) {
      const q = g.question as { text?: string; among?: string[] } | null;
      g.act(g.snap.pending ? { kind: 'answer', seat: g.snap.pending.seat, answer: /with which creatures/.test(q?.text ?? '') ? [q!.among![0]] : true } : { kind: 'pass', seat: g.snap.stack.priority! });
    }
    expect(g.t.step).toBe('declare_blockers');
    expect(decide(g)).toMatchObject({ kind: 'activate', iid: g.field('Pyre')[0] });
  });
  it('mana from a creature given up, when it casts something worth more', () => {
    const g = scene(['Colossus'], ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Vault', 'Mouse']);
    expect(decide(g)).toMatchObject({ kind: 'activate', iid: g.field('Vault')[0] });
    const g2 = scene([], ['Forest', 'Vault', 'Mouse']);
    play(g2);
    expect(g2.field('Mouse')).toHaveLength(1);
  });
});

describe('loops', () => {
  it('goes round while each round brings something, until the opponent is dead', () => {
    const g = life(scene([], ['Pyre', 'Phoenix', 'Again'], ['Colossus']), 1, 30);
    const did = play(g, () => false, 900);
    expect(used(did, g, g.field('Pyre')[0])).toBe(30);
    expect(g.t.players[1].lost || g.t.players[1].life <= 0).toBeTruthy();
  });
  it('a round that leaves everything as it was is not repeated', () => {
    const r = new Rounds();
    r.used('a', [1, 2]);
    expect(r.may('a', [1, 2])).toBe(false);
    expect(r.may('a', [1, 1])).toBe(false);
    expect(r.may('a', [2, 1])).toBe(true);
    r.used('a', [2, 1]);
    // Better than last time in one thing, but the table was like this before: round and round.
    expect(r.may('a', [1, 2])).toBe(false);
  });
  it('with a table full of permanents it stops growing the board, but still finishes the opponent', () => {
    const many = (pyre: boolean) => scene([], ['Forest', 'Hatcher', ...(pyre ? ['Pyre', 'Phoenix', 'Again'] : []), ...Array<string>(62).fill('Mouse')], ['Colossus']);
    expect(decide(scene([], ['Forest', 'Hatcher', 'Pyre'], ['Colossus']))).toMatchObject({ kind: 'activate' });
    const full = many(true), did = decide(life(full, 1, 3000)) as { iid?: string };
    expect(did.iid).toBe(full.field('Pyre')[0]);
    expect(decide(life(many(false), 1, 3000))?.kind).toBe('pass');
  });
  it('… nor plays a land that would make dozens more', () => {
    const at = (n: number) => {
      const g = table({ ...CARDS, Swarm: ['Creature — Insect', '', ['1', '1'], 3, '{2}{G}'] }, [[...Array<string>(n).fill('Swarm'), 'Forest'], []], { ...RECS, Swarm: rec('Swarm', [{ kind: 'triggered', event: { on: 'landfall', who: 'you' }, effects: [token('Bug', '1', '1')] } as never]) });
      g.put(0, ...Array<string>(n).fill('Swarm'));
      g.act({ kind: 'start', flow: 'auto' });
      return decide(g)?.kind;
    };
    expect([at(6), at(23), at(61)]).toEqual(['play_land', 'pass', 'pass']);
  });
  it('life beyond what matters is no progress', () => {
    const g = scene([], ['Forest']);
    const cx = (n: number) => ({ view: life(g, 0, n).t, seat: 0, mine: [], mana: 0 }) as unknown as EngineCx;
    expect(progress(cx(200))).toEqual(progress(cx(500)));
  });
});

describe('Equipment', () => {
  it('the one that draws cards when its wearer dies goes on the 1/1, with what is left again', () => {
    const g = scene([], ['Forest', 'Forest', 'Clamp', 'Mouse', 'Brute'], ['Colossus']);
    const hand = g.t.players[0].zones.hand.length;
    play(g, (x) => x.t.step !== 'main1');
    expect(g.t.players[0].zones.hand.length).toBe(hand + 2);
    expect(g.field('Mouse')).toHaveLength(0);
  });
  it('haste goes to the creature that could not attack', () => {
    const g = scene([], ['Forest', 'Boots', 'Mouse', 'Brute']);
    const brute = g.field('Brute')[0];
    // (Brute came this turn.)
    g.snap.overlay.controlSince = { ...g.snap.overlay.controlSince, [brute]: g.t.turn };
    play(g, (x) => x.t.step !== 'main1');
    expect(g.t.cards[g.field('Boots')[0]].attachedTo).toBe(brute);
  });
});

describe('boosts for the turn', () => {
  it('nothing in the main phase; after no block, as often as it takes when that kills', () => {
    const g = life(scene([], ['Forest', 'Forest', 'Forest', 'Firecat']), 1, 5);
    expect(decide(g)).toMatchObject({ kind: 'pass' });
    const did = play(g);
    expect(used(did, g, g.field('Firecat')[0])).toBe(3);
    expect(g.t.players[1].lost || g.t.players[1].life <= 0).toBeTruthy();
  });
});

describe('faces up', () => {
  const down = (name: string) => {
    const g = scene([], ['Forest', 'Forest', 'Forest', name]);
    const iid = g.field(name)[0];
    g.t = apply(g.t, { type: 'flip', seat: 0, iid, faceDown: true });
    return { g, iid };
  };
  it('turned up when what is under it is worth its cost, and not for a 1/1', () => {
    const a = down('Lurker'), b = down('Twig');
    expect(decide(a.g)).toMatchObject({ kind: 'turn_face_up', iid: a.iid });
    expect(decide(b.g)).toMatchObject({ kind: 'pass' });
  });
});

describe('lands', () => {
  it('a land that destroys one is kept from a basic and used on one that makes three mana', () => {
    const mine = ['Quarry', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest'];
    const g = scene([], mine, ['Field', 'Metro']);
    const did = play(g);
    expect(used(did, g, did.flatMap((a) => (a.kind === 'activate' ? [a.iid] : []))[0])).toBe(1);
    expect(g.field('Metro', 1)).toHaveLength(0);
    const g2 = scene([], mine, ['Field']);
    play(g2);
    expect(g2.field('Quarry')).toHaveLength(1);
  });
  it('a creature that untaps a land is mana for a spell it could not cast', () => {
    const g = scene(['Hawk'], ['Forest', 'Weaver']);
    const did = play(g);
    expect(did.some((a) => a.kind === 'cast' && a.iid.length > 0)).toBe(true);
    expect(g.field('Hawk')).toHaveLength(1);
  });
});

describe('copies and swaps', () => {
  it('copies the best attacker before combat, with haste', () => {
    const g = scene([], ['Mirrorer', 'Raider', 'Mouse']);
    const a = decide(g);
    expect(a).toMatchObject({ kind: 'activate', iid: g.field('Mirrorer')[0] });
    play(g);
    expect(g.t.players[1].life).toBeLessThanOrEqual(40 - 8);
  });
  it('sneaks a bigger creature in for an attacker nobody blocked', () => {
    const g = scene(['Slipper'], ['Forest', 'Forest', 'Mouse']);
    const did = play(g);
    expect(did.some((a) => a.kind === 'cast' && (a.info as { alt?: string } | undefined)?.alt === 'sneak')).toBe(true);
    expect(g.field('Slipper')).toHaveLength(1);
  });
  it('a Treasure rather than a Food', () => {
    const g = scene([], ['Oven']);
    play(g);
    expect(g.field('Treasure')).toHaveLength(1);
  });
});
