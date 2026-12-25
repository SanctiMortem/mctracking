/**
 * What the computer answers, with what, and when (rules/ai/respond.ts, `boardWorth` in threats.ts, `prey` and
 * `removalWaits` in player.ts): made-up cards run through the real engine. Seat 0 is the human, seat 1 the computer.
 */
import { viewFor } from '@/game/view';
import { aiStep } from '@/rules/ai/driver';
import { AiPlayer } from '@/rules/ai/player';
import type { Ability, CardBehaviour, Cost, Effect, ObjectSpec } from '@/rules/behaviour/types';
import type { RulesAction } from '@/rules/engine/live';
import { kw, printed, rec, spell, table, type CardSpec } from './liveZonesKit';
import type { LiveTable } from './liveTable';

const act = (costs: Cost[], effects: Effect[], isManaAbility = false): Ability => ({ kind: 'activated', costs, effects, isManaAbility });
const enters = (effects: Effect[]): Ability => ({ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects } as never);
const target = (more: Partial<ObjectSpec> = {}): ObjectSpec => ({ quantifier: 'target', types: ['creature'], ...more });
const mana = (m: string): Cost => ({ kind: 'mana', mana: m });

const CARDS: Record<string, CardSpec> = {
  Titan: ['Creature — Giant', '', ['6', '6'], 6],
  Ogre: ['Creature — Ogre', '', ['5', '5'], 5],
  Runt: ['Creature — Goblin', '', ['1', '1'], 1],
  Goblin: ['Creature — Goblin', '', ['1', '1'], 1],
  Captain: ['Creature — Goblin', '', ['2', '2'], 3],
  Wall: ['Creature — Wall', '', ['0', '3'], 4],
  Source: ['Creature — Druid', '', ['1', '1'], 2],
  Prism: ['Artifact', '', undefined, 3],
  Statue: ['Artifact', '', undefined, 5],
  Stopper: ['Creature — Wizard', '', ['2', '2'], 3, '{2}{G}'],
  Swapper: ['Creature — Drake', '', ['3', '2'], 2, '{1}{G}'],
  Slay: ['Instant', '', undefined, 1, '{G}'],
  Smash: ['Instant', '', undefined, 1, '{G}'],
};
const RECS: Record<string, CardBehaviour> = {
  Slay: spell('Slay', [{ kind: 'destroy', what: target() }]),
  Smash: spell('Smash', [{ kind: 'destroy', what: { quantifier: 'target', types: ['artifact'] } }]),
  // {3}: Goblins you control get +3/+0 until end of turn.
  Captain: rec('Captain', [act([mana('{3}')], [{ kind: 'pump', what: { quantifier: 'each', types: ['creature'], subtypes: ['Goblin'], controller: 'you' }, power: 3, toughness: 0, duration: 'end_of_turn' }])]),
  // Creatures without flying can't attack.
  Wall: rec('Wall', [{ kind: 'static', effect: { kind: 'cant', what: { quantifier: 'each', types: ['creature'], lacksKeyword: 'flying' }, action: 'attack' } } as never]),
  Source: rec('Source', [act([{ kind: 'tap' }], [{ kind: 'add_mana', produces: ['{G}', '{G}', '{G}', '{G}', '{G}'] } as Effect], true)]),
  // {1}: untap this. {3}, {T}: untap target creature.
  Prism: rec('Prism', [act([mana('{1}')], [{ kind: 'untap', what: { quantifier: 'this' } }]), act([mana('{3}'), { kind: 'tap' }], [{ kind: 'untap', what: target() }])]),
  Stopper: rec('Stopper', [kw('flash'), enters([{ kind: 'counter_spell', what: { quantifier: 'target', noun: 'spell' } }])]),
  Swapper: rec('Swapper', [enters([{ kind: 'exchange_control', a: { quantifier: 'this' }, b: target({ controller: 'opponent' }) }])]),
};
const F = (n: number) => Array.from({ length: n }, () => 'Forest');

function game(human: { hand?: string[]; field?: string[] }, computer: { hand?: string[]; field?: string[] }, turnOf = 0) {
  const g = table(CARDS, [human, computer].map((x) => [...(x.hand ?? []), ...(x.field ?? [])]), RECS, false);
  for (const n of ['Slay', 'Smash', 'Stopper', 'Swapper']) printed(g, n, { colors: ['G'] });
  [human, computer].forEach((x, seat) => { if (x.field?.length) g.put(seat, ...x.field); });
  if (turnOf) g.t = { ...g.t, activeSeat: turnOf };
  g.act({ kind: 'start', flow: 'auto' });
  g.act({ kind: 'pass_level', seat: 1, level: 'computer' });
  return g;
}
const ai = (g: LiveTable) => new AiPlayer(1, g.behaviourOf);
const name = (g: LiveTable, i: string) => g.t.defs[g.t.cards[i].defId].name;
/** The computer plays until it passes or somebody else has the move. */
function letIt(g: LiveTable, p = ai(g)) {
  const did: string[] = [];
  for (let i = 0; i < 12 && (g.snap.pending?.seat ?? g.snap.stack.priority) === 1; i++) {
    const a = aiStep(g.t, 1, p, g.behaviourOf)!.action!;
    if (a.kind !== 'answer') did.push(`${a.kind}${'iid' in a ? ` ${name(g, a.iid as string)}` : ''}`);
    else if (Array.isArray(a.answer)) did.push(`→ ${a.answer.map((x) => (g.t.cards[x as string] ? name(g, x as string) : g.snap.stack.items.find((y) => y.id === x)?.source.name ?? x)).join()}`);
    g.act(a);
    if (a.kind === 'pass') break;
  }
  return did;
}
const cast = (g: LiveTable, n: string) => {
  g.act({ kind: 'cast', seat: 0, iid: g.hand(n, 0) } as RulesAction);
  if (g.snap.stack.priority === 0) g.act({ kind: 'pass', seat: 0 });
};
/** What it is worth to the computer to be rid of these. */
const prey = (g: LiveTable, ...names: string[]) => {
  const p = ai(g) as unknown as { prey(v: unknown, c: unknown, i: string): number; charsOf(v: unknown): unknown };
  const v = viewFor(g.t, 1);
  return names.map((n) => p.prey(v, p.charsOf(v), g.field(n, 0)[0]));
};

describe('a creature with flash that counters as it enters', () => {
  it('is cast in answer to a spell that matters, and its trigger takes that spell', () => {
    const g = game({ hand: ['Titan'] }, { hand: ['Stopper'], field: F(3) });
    cast(g, 'Titan');
    const p = ai(g);
    expect(letIt(g, p)[0]).toBe('cast Stopper');
    for (let i = 0; i < 10 && g.field('Titan', 0).length + g.t.players[0].zones.graveyard.length === 0; i++) {
      if ((g.snap.pending?.seat ?? g.snap.stack.priority) === 1) letIt(g, p); else g.act({ kind: 'pass', seat: 0 });
    }
    expect(g.t.players[0].zones.graveyard.map((i) => name(g, i))).toEqual(['Titan']);
    expect(g.field('Stopper', 1)).toHaveLength(1);
  });
  it('lets a small spell resolve', () => {
    const g = game({ hand: ['Runt'] }, { hand: ['Stopper'], field: F(3) });
    cast(g, 'Runt');
    expect(letIt(g)).not.toContain('cast Stopper');
  });
});

describe('what is worth removing', () => {
  it('the lock that keeps its attackers at home, before a bigger body', () => {
    const [wall, ogre] = prey(game({ field: ['Wall', 'Ogre'] }, { field: ['Titan', 'Titan'] }), 'Wall', 'Ogre');
    expect(wall).toBeGreaterThan(ogre);
    // (With nothing of its own held back, the body.)
    const [w, o] = prey(game({ field: ['Wall', 'Ogre'] }, {}), 'Wall', 'Ogre');
    expect(o).toBeGreaterThan(w);
  });
  it('a boost for a whole team counts by the team and the mana behind it', () => {
    const alone = prey(game({ field: ['Captain', ...F(6)] }, {}), 'Captain')[0];
    const team = prey(game({ field: ['Captain', 'Runt', 'Runt', 'Goblin', 'Goblin', ...F(6)] }, {}), 'Captain')[0];
    const poor = prey(game({ field: ['Captain', 'Runt', 'Runt', 'Goblin', 'Goblin'] }, {}), 'Captain')[0];
    expect(team).toBeGreaterThan(alone + 4);
    expect(poor).toBeLessThan(team - 4);
  });
  it('an untapper beside a creature that makes more mana than it costs', () => {
    const [loop, statue] = prey(game({ field: ['Prism', 'Statue', 'Source'] }, {}), 'Prism', 'Statue');
    expect(loop).toBeGreaterThan(statue + 10);
    const [idle, big] = prey(game({ field: ['Prism', 'Statue'] }, {}), 'Prism', 'Statue');
    expect(idle).toBeLessThan(big);
  });
});

describe('when', () => {
  it('an instant for a plain body waits for their turn while nothing is gained now', () => {
    expect(letIt(game({ field: ['Titan'] }, { hand: ['Slay'], field: F(3) }, 1))).not.toContain('cast Slay');
  });
  it('it goes now at the lock that stops its attack', () => {
    expect(letIt(game({ field: ['Wall'] }, { hand: ['Slay'], field: ['Titan', 'Titan', ...F(3)] }, 1)).slice(0, 2)).toContain('cast Slay');
  });
  it('an exchange is kept while they have nothing better than what it gives them', () => {
    expect(letIt(game({ field: ['Runt'] }, { hand: ['Swapper'], field: F(2) }, 1))).not.toContain('cast Swapper');
    expect(letIt(game({ field: ['Titan'] }, { hand: ['Swapper'], field: F(2) }, 1))).toContain('cast Swapper');
  });
});
