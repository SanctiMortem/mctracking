/**
 * What triggers while a spell is being cast waits until nobody has a choice of the cast left to make, and none of it
 * is lost meanwhile (601.2, 603.3, 603.3b, 704.3): the target is ASKED for after the costs are paid here, never sent
 * with the cast.
 */
import type { CardDef } from '@/game';
import { viewFor } from '@/game/view';
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { behaviourFor } from '@/rules/engine/catalog';
import { LiveTable, type CardSpec } from './liveTable';

const rec = (name: string, typeLine: string, abilities: Ability[], pt?: [string, string]): CardBehaviour =>
  behaviourFor({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null } as CardDef, { [name]: { name, faces: [{ name, abilities }] } })!;
type Q = { kind: string; text: string; among?: string[]; items?: { id: string; label: string }[] };
const q = (g: LiveTable) => g.question as unknown as Q | undefined;
const answer = (g: LiveTable, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a } as never);
const texts = (g: LiveTable) => g.snap.stack.items.map((i) => i.text);
const counters = (g: LiveTable, name: string, seat = 0) => g.field(name, seat).map((x) => g.t.cards[x].counters['+1/+1'] ?? 0);

const grow: Effect = { kind: 'add_counters', what: { quantifier: 'target', types: ['creature'] }, counter: '+1/+1', amount: 1 } as Effect;
const key = (name: string, param?: string) => ({ kind: 'keyword', name, ...(param ? { param } : {}) }) as Ability;
const BEAR: CardSpec = ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'];
const GROW = 'Put a +1/+1 counter on target creature.';
const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  'Starfield Vocalist': BEAR, 'Coiling Oracle': BEAR, Bear: BEAR, Cub: BEAR, Pup: BEAR,
  'Rally the Galadhrim': ['Sorcery', 'Conspire', undefined, 1, '{G}'],
  Freebie: ['Sorcery', 'You gain 1 life.', undefined, 0, '{0}'],
  Tempest: ['Sorcery', `Convoke
${GROW}
Storm`, undefined, 1, '{G}'],
  Echo: ['Sorcery', `Convoke
${GROW}
Replicate {G}`, undefined, 1, '{G}'],
  Offer: ['Sorcery', `Convoke
${GROW}`, undefined, 2, '{G}{G}'],
  Pair: ['Sorcery', `Convoke
${GROW}
Tap target land.`, undefined, 1, '{G}'],
  Blood: ['Sorcery', `As an additional cost to cast this spell, sacrifice a creature.
${GROW}
Storm`, undefined, 1, '{G}'],
  Spring: ['Land', ''],
  Guard: ['Creature — Bear', 'Ward {2}', ['2', '2'], 2, '{1}{G}'],
  Lord: ['Creature — Spirit', '', ['1', '1'], 1, '{G}'],
  Wisp: ['Creature — Spirit', 'When Wisp dies, you gain 1 life.', ['1', '0'], 1, '{G}'],
  Leech: ['Creature — Horror', 'Whenever Leech becomes tapped, you gain 3 life.', ['1', '5'], 2, '{1}{G}'],
};
const records = {
  'Rally the Galadhrim': rec('Rally the Galadhrim', 'Sorcery', [key('conspire'), { kind: 'spell', effects: [grow] }]),
  // "{T}: Add {G}. When that mana is spent to cast a spell, you gain 2 life."
  Spring: rec('Spring', 'Land', [{ kind: 'activated', costs: [{ kind: 'tap' }], isManaAbility: true, effects: [
    { kind: 'add_mana', who: 'you', produces: ['{G}'] },
    { kind: 'delayed', event: { on: 'mana_spent', what: { quantifier: 'a', noun: 'spell' } }, effects: [{ kind: 'gain_life', who: 'you', amount: 2 }] },
  ] } as unknown as Ability]),
  // "As long as this is untapped, other creatures you control get +0/+1."
  Lord: rec('Lord', 'Creature — Spirit', [{ kind: 'static', condition: { kind: 'this_is', is: ['untapped'] }, effect: { kind: 'pump_all', what: { quantifier: 'another', types: ['creature'], controller: 'you' }, power: 0, toughness: 1, layer: '7c' } } as unknown as Ability], ['1', '1']),
};
/** Every card green (conspire looks for a shared colour). */
const table = (mine: string[], theirs: string[] = ['Cub']) => {
  const g = new LiveTable(CARDS, [mine, theirs], records);
  g.t = { ...g.t, defs: Object.fromEntries(Object.entries(g.t.defs).map(([k, d]) => [k, { ...d, colors: /Land/.test(d.typeLine ?? '') ? [] : ['G'] }])) };
  return g;
};
const cast = (g: LiveTable, name: string, pay: object = {}) => g.act({ kind: 'cast', seat: 0, iid: g.hand(name), pay } as never);
/** Pass until the stack is empty, answering each question with `pick`. */
const drive = (g: LiveTable, pick: (x: Q) => unknown = () => { throw new Error(`asked: ${q(g)?.text}`); }) => {
  for (let i = 0; i < 60 && (g.snap.pending || g.snap.stack.items.length); i++) {
    if (g.snap.pending) answer(g, pick(q(g)!)); else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  }
  return g;
};
/** The questions of a cast up to the one about its target (left open). */
const upToTarget = (g: LiveTable, pick: (x: Q) => unknown) => {
  for (let i = 0; i < 10 && g.snap.pending && g.snap.pending.kind !== 'targets'; i++) answer(g, pick(q(g)!));
  expect(g.snap.pending?.kind).toBe('targets');
  return g;
};
/** Convoke with these; replicate that many times. */
const tapping = (g: LiveTable, names: string[], times = 0) => (x: Q) => (x.kind === 'number' ? times : names.flatMap((n) => g.field(n)));

describe('the target is asked for after a cost was paid: what triggered as the spell was cast is all there', () => {
  it('conspire: the copy is made (702.78a)', () => {
    const g = table(['Rally the Galadhrim', 'Starfield Vocalist', 'Coiling Oracle', 'Bear', 'Pup']).put(0, 'Starfield Vocalist', 'Coiling Oracle', 'Bear', 'Pup').act({ kind: 'start' });
    const two = [g.field('Starfield Vocalist')[0], g.field('Coiling Oracle')[0]];
    cast(g, 'Rally the Galadhrim');
    upToTarget(g, () => two);
    expect(two.every((x) => g.t.cards[x].tapped)).toBe(true);
    answer(g, g.field('Bear'));
    expect(texts(g)).toEqual([expect.stringMatching(/Rally the Galadhrim/), 'Rally the Galadhrim — conspire']);
    drive(g, () => g.field('Pup'));
    expect([...counters(g, 'Bear'), ...counters(g, 'Pup')]).toEqual([1, 1]);
  });

  it('storm, with a creature tapped to convoke it (702.40a)', () => {
    const g = table(['Freebie', 'Tempest', 'Bear', 'Cub', 'Pup']).put(0, 'Bear', 'Cub', 'Pup').act({ kind: 'start' });
    cast(g, 'Freebie'); drive(g);
    cast(g, 'Tempest');
    upToTarget(g, tapping(g, ['Bear']));
    answer(g, g.field('Cub'));
    expect(texts(g)[1]).toBe('Tempest — storm ×1');
    drive(g, () => g.field('Pup'));
    expect([...counters(g, 'Cub'), ...counters(g, 'Pup')]).toEqual([1, 1]);
  });

  it('replicate, with creatures tapped to convoke it (702.56a)', () => {
    const g = table(['Echo', 'Bear', 'Cub', 'Pup']).put(0, 'Bear', 'Cub', 'Pup').act({ kind: 'start' });
    cast(g, 'Echo');
    upToTarget(g, tapping(g, ['Bear', 'Cub', 'Pup'], 2));
    answer(g, g.field('Cub'));
    expect(texts(g)[1]).toBe('Echo — replicate ×2');
    drive(g, () => g.field('Pup'));
    expect([...counters(g, 'Cub'), ...counters(g, 'Pup')]).toEqual([1, 2]);
  });

  it('"when that mana is spent", with a creature tapped to convoke the spell (106.6)', () => {
    const g = table(['Offer', 'Spring', 'Bear', 'Cub']).put(0, 'Spring', 'Bear', 'Cub').act({ kind: 'start' });
    cast(g, 'Offer', { sources: [{ iid: g.field('Spring')[0], index: 0 }] });
    upToTarget(g, tapping(g, ['Bear']));
    answer(g, g.field('Cub'));
    expect(g.stackNames()).toEqual(['Offer', 'Spring (mana spent)']);
    drive(g);
    expect(g.t.players[0].life).toBe(42);
  });

  it('ward, when the spell still has another target to choose (702.21a, 601.2c)', () => {
    const g = table(['Pair', 'Bear', 'Forest'], ['Guard']).put(0, 'Bear', 'Forest').put(1, 'Guard').act({ kind: 'start' });
    cast(g, 'Pair');
    upToTarget(g, tapping(g, ['Bear']));
    answer(g, g.field('Guard', 1));
    expect(g.snap.pending?.kind).toBe('targets');
    answer(g, g.field('Forest'));
    expect(texts(g).filter((x) => /ward/.test(x))).toHaveLength(1);
  });

  it('a cost that takes something off the battlefield asks for the target before it: storm is there too', () => {
    const g = table(['Freebie', 'Blood', 'Bear', 'Cub']).put(0, 'Bear', 'Cub').act({ kind: 'start' });
    cast(g, 'Freebie'); drive(g);
    cast(g, 'Blood', { self: true });
    for (let i = 0; i < 5 && g.snap.pending; i++) answer(g, /target/.test(q(g)!.text) ? g.field('Cub') : g.field('Bear'));
    expect(texts(g)[1]).toBe('Blood — storm ×1');
  });
});

describe('what waits goes on the stack together once the spell has its targets', () => {
  const scene = () => {
    const g = table(['Offer', 'Lord', 'Wisp', 'Leech', 'Cub']).put(0, 'Lord', 'Wisp', 'Leech', 'Cub').act({ kind: 'start' });
    cast(g, 'Offer');
    return upToTarget(g, tapping(g, ['Lord', 'Leech']));
  };
  it('a trigger of the cost and one of the state-based actions after it are ordered by their controller (603.3b, 704.3)', () => {
    const g = scene();
    // Nothing is above a spell still being cast, and the Wisp (toughness 0 now) is still there: nobody has priority yet.
    expect(g.stackNames()).toEqual(['Offer']);
    expect(g.field('Wisp')).toHaveLength(1);
    answer(g, g.field('Cub'));
    expect(q(g)?.kind).toBe('order_items');
    const id = (n: string) => q(g)!.items!.find((x) => x.label.startsWith(n))!.id;
    answer(g, [id('Wisp'), id('Leech')]);
    expect(g.stackNames()).toEqual(['Offer', 'Wisp', 'Leech']);
    drive(g);
    expect(g.t.players[0].life).toBe(44);
  });

  it('what waits is the engine\'s own: no seat\'s view carries it, and the game replayed from its log is the same', () => {
    const g = scene();
    expect((g.snap as { waiting?: { triggered: unknown[] } }).waiting?.triggered).toHaveLength(1);
    for (const seat of [0, 1, null]) expect(viewFor(g.t, seat).rules).not.toHaveProperty('waiting');
    answer(g, g.field('Cub'));
    answer(g, q(g)!.items!.map((x) => x.id));
    expect(g.snap).not.toHaveProperty('waiting');
    expect(JSON.stringify(g.replayed().rules)).toBe(JSON.stringify(g.t.rules));
  });

  it('the spell taken back while its target is asked: nothing it set off stays behind (601.2, 734.1)', () => {
    const g = table(['Rally the Galadhrim', 'Bear', 'Pup']).put(0, 'Bear', 'Pup').act({ kind: 'start' });
    cast(g, 'Rally the Galadhrim');
    upToTarget(g, () => [...g.field('Bear'), ...g.field('Pup')]);
    g.act({ kind: 'cancel', seat: 0 } as never);
    expect(g.snap.stack.items).toHaveLength(0);
    expect(g.snap).not.toHaveProperty('waiting');
    expect(g.t.cards[g.field('Bear')[0]].tapped).toBeFalsy();
    cast(g, 'Rally the Galadhrim');
    upToTarget(g, () => []);
    answer(g, g.field('Bear'));
    expect(texts(g)).toHaveLength(1);
  });
});
