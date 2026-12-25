/** Bot council: its own turn as a whole. Creatures gone at end of turn, lines that win now, X paid in life, mass reanimation, cheaper costs, the card on top. */
import { viewFor } from '@/game/view';
import { AiPlayer } from '@/rules/ai/player';
import { burnOut, divided, type Burn } from '@/rules/ai/turn';
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import type { RulesAction } from '@/rules/engine/live';
import { etb, kw, nameOf, rec, setup, spell, table, type CardSpec } from './liveZonesKit';
import { orPlain, type LiveTable } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Giant: ['Creature — Giant', '', ['7', '7'], 7, '{6}{G}'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Bird: ['Creature — Bird', 'Flying', ['2', '2'], 2, '{1}{G}'],
  'Parting Gift': ['Creature — Golem', '', ['2', '1'], 4, '{4}'],
  'Big Body': ['Creature — Ogre', '', ['6', '6'], 6, '{5}{G}'],
  'Life Doom': ['Sorcery', '', undefined, 1, '{G}'],
  'Grave Tide': ['Sorcery', '', undefined, 5, '{4}{G}'],
  'Ember Titan': ['Creature — Giant', '', ['6', '6'], 6, '{5}{G}'],
  'Sky Lord': ['Creature — Angel', 'Flying', ['7', '7'], 7, '{6}{G}'],
};
const dies = (effects: Effect[]): Ability => ({ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'this' } }, effects }) as Ability;
const draw = (amount: number): Effect => ({ kind: 'draw', who: 'you', amount }) as Effect;
const RECS: Record<string, CardBehaviour> = {
  Bird: rec('Bird', [kw('flying')]),
  // When it enters or dies, draw. Blitz for its mana cost.
  'Parting Gift': rec('Parting Gift', [etb([draw(1)]), dies([draw(1)]), kw('blitz', '{4}')]),
  'Big Body': rec('Big Body', [kw('blitz', '{5}{G}')]),
  // Pay X life; all creatures get -X/-X until end of turn.
  'Life Doom': rec('Life Doom', [{ kind: 'spell', additionalCosts: [{ kind: 'pay_life', amount: 'X' }], effects: [{ kind: 'pump', what: { quantifier: 'each', types: ['creature'] }, power: { multiply: 'X', by: -1 }, toughness: { multiply: 'X', by: -1 }, duration: 'end_of_turn' }] } as unknown as Ability]),
  // Return each creature card from every graveyard to the battlefield.
  'Grave Tide': spell('Grave Tide', [{ kind: 'return_from_graveyard', what: { quantifier: 'each', types: ['creature'], zone: 'graveyard' }, to: 'battlefield' } as Effect]),
  // When it enters, 3 damage divided among up to three targets.
  'Ember Titan': rec('Ember Titan', [etb([{ kind: 'damage', to: 'any_target', amount: 3, divided: true, targets: 3 } as unknown as Effect])]),
  // {G} and tap two untapped creatures you control with flying, rather than its mana cost.
  'Sky Lord': rec('Sky Lord', [kw('flying'), { kind: 'static', zone: 'stack', effect: { kind: 'alt_cost', costs: [{ kind: 'mana', mana: '{G}' }, { kind: 'tap_other', what: { quantifier: 'a', count: 2, types: ['creature'], hasKeyword: 'flying', controller: 'you', is: ['untapped'] } }] } } as unknown as Ability]),
};
const F = (n: number) => Array<string>(n).fill('Forest');
function game(hand: string[], field: string[], theirs: string[] = [], life: [number, number] = [40, 40]): LiveTable {
  const g = table(CARDS, [[...field, ...hand], theirs], RECS);
  if (field.length) g.put(0, ...field);
  if (theirs.length) g.put(1, ...theirs);
  g.act({ kind: 'start', flow: 'auto' });
  g.t = { ...g.t, players: g.t.players.map((p, i) => ({ ...p, life: life[i] })) };
  return g;
}
const decide = (g: LiveTable) => new AiPlayer(0, g.behaviourOf).decide(viewFor(g.t, 0)) as RulesAction & { iid?: string; info?: { x?: number; alt?: string } };
/** Plays on by itself until `done` or the end of its turn; every reason it gave. */
function run(g: LiveTable, done: () => boolean = () => false): string[] {
  const me = new AiPlayer(0, g.behaviourOf), said: string[] = [];
  for (let i = 0; i < 60 && !done() && g.t.activeSeat === 0; i++) {
    const seat = g.snap.pending?.seat ?? g.snap.stack.priority ?? 0;
    if (seat !== 0) { g.act(g.snap.pending ? { kind: 'answer', seat, answer: orPlain(g.question!, []) } : { kind: 'pass', seat }); continue; }
    const a = me.decide(viewFor(g.t, 0));
    if (!a) break;
    said.push(me.why);
    g.act(a as RulesAction);
  }
  return said;
}
const inYard = (g: LiveTable, seat: number, ...names: string[]) => { for (const n of names) setup(g, { type: 'move', seat, iids: [g.hand(n, seat)], to: 'graveyard' }); return g; };

describe('turn.ts: damage without combat', () => {
  const b = (id: string, cost: number, own: number, more: Partial<Burn> = {}): Burn => ({ id, way: null, cost, own, creature: false, power: 0, ...more });
  const kills = (cards: Burn[], mana: number, life: number) => burnOut(cards, mana, life, () => true)?.map((x) => x.id) ?? null;
  it('the fewest cards that finish them, what makes the others hurt first', () => {
    expect(kills([b('bolt', 1, 3), b('big bolt', 3, 5)], 4, 5)).toEqual(['big bolt']);
    expect(kills([b('beast', 3, 0, { creature: true, power: 5 }), b('watcher', 4, 0, { each: { power: 1, flat: 0 } })], 7, 5)).toEqual(['watcher', 'beast']);
    expect(kills([b('bolt', 1, 3), b('big bolt', 3, 5)], 3, 8)).toBeNull();
  });
  it('divided damage goes where it kills', () => {
    expect(divided(3, 3, [{ id: 'elf', need: 1, worth: 2 }, { id: 'bear', need: 2, worth: 4 }, { id: 'giant', need: 7, worth: 20 }])).toEqual({ ids: expect.arrayContaining(['elf', 'bear']), left: 0 });
    expect(divided(3, 3, [{ id: 'giant', need: 7, worth: 20 }])).toEqual({ ids: [], left: 3 });
  });
});

describe('its own turn', () => {
  it('blitzes a small creature whose death draws a card, and keeps a big body', () => {
    expect(decide(game(['Parting Gift'], F(4)))).toMatchObject({ kind: 'cast', info: { alt: 'blitz' } });
    const big = decide(game(['Big Body'], F(6)));
    expect(big.kind).toBe('cast');
    expect(big.info?.alt).toBeUndefined();
  });
  it('attacks with what is sacrificed at the end of the turn anyway, into a bigger blocker', () => {
    expect(run(game(['Parting Gift'], F(4), ['Giant'])).join('; ')).toMatch(/attack with Parting Gift/);
  });
  it('pays as much life for X as the sweep needs, and none for nothing', () => {
    expect(decide(game(['Life Doom'], F(1), ['Bear', 'Bear', 'Bear']))).toMatchObject({ kind: 'cast', info: { x: 2 } });
    expect(decide(game(['Life Doom'], F(1), []))).not.toMatchObject({ kind: 'cast' });
  });
  it('brings every graveyard back only when its own is the better one', () => {
    const scene = (mine: string[], theirs: string[]) => {
      const g = table(CARDS, [[...F(5), 'Grave Tide', 'Bear', ...mine], theirs], RECS);
      g.put(0, ...F(5));
      inYard(g, 0, ...mine); inYard(g, 1, ...theirs);
      g.act({ kind: 'start', flow: 'auto' });
      const a = decide(g);
      return a.iid ? nameOf(g, a.iid) : a.kind;
    };
    expect(scene(['Giant', 'Giant'], ['Bear'])).toBe('Grave Tide');
    expect(scene(['Bear'], ['Giant', 'Giant'])).toBe('Bear');
  });
  it('taps small flyers for a big one it could not pay for', () => {
    expect(decide(game(['Sky Lord'], [...F(1), 'Bird', 'Bird']))).toMatchObject({ kind: 'cast', info: { alt: 'other' } });
  });
  it('sends all of a divided damage at a player who dies to it', () => {
    const g = game(['Ember Titan'], F(6), ['Bear', 'Bird'], [40, 3]);
    expect(run(g, () => !!g.t.players[1].lost).join('; ')).toMatch(/what follows finishes them/);
    expect(g.t.players[1].lost).toBeTruthy();
  });
});
