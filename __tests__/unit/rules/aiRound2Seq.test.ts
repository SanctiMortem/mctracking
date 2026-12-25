/**
 * The order of a turn (rules/ai/turn.ts, player.ts `choose`, `payKeeping`, `afterAttack`, `overloadNow`): what is paid
 * with what so that the next spell still fits, mana that counts creatures tapped last, sweepers before creatures, the
 * attack first when it pays for something better. Made-up cards.
 */
import { viewFor } from '@/game/view';
import { waitingOn } from '@/rules/ai/driver';
import { AiPlayer } from '@/rules/ai/player';
import { turnPlans, type Play } from '@/rules/ai/turn';
import type { CardBehaviour } from '@/rules/behaviour/types';
import type { RulesAction } from '@/rules/engine/live';
import { rec, table, type CardSpec } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Plains: ['Basic Land — Plains', '({T}: Add {W}.)'],
  Herald: ['Creature — Centaur', '', ['2', '2'], 2, '{1}{G}'],
  Shrine: ['Enchantment', '', undefined, 3, '{2}{G}'],
  Counter: ['Creature — Elf Druid', '', ['1', '1'], 2, '{1}{G}'],
  Sprig: ['Creature — Elf', '', ['1', '1'], 1, '{G}'],
  Chief: ['Creature — Elf', '', ['2', '2'], 3, '{1}{G}{G}'],
  Ruin: ['Sorcery', '', undefined, 2, '{1}{G}'],
  Giant: ['Creature — Giant', '', ['6', '6'], 6, '{5}{G}'],
  Thief: ['Creature — Rogue', '', ['2', '2'], 2, '{1}{G}'],
  Rock: ['Artifact', '', undefined, 2, '{2}'],
  Lord: ['Creature — Giant', '', ['8', '8'], 4, '{3}{G}'],
  Ward: ['Instant', '', undefined, 1, '{G}'],
  Pup: ['Creature — Bear', '', ['1', '1'], 1, '{G}'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
};
const me = 'you' as const;
const RECS: Record<string, CardBehaviour> = {
  Herald: rec('Herald', [{ kind: 'static', effect: { kind: 'cost_change', what: { quantifier: 'each', noun: 'spell', types: ['enchantment'] }, delta: '-{1}', who: me } }] as never),
  Counter: rec('Counter', [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{G}'], amount: { countOf: { quantifier: 'each', subtypes: ['Elf'], controller: 'any', zone: 'battlefield' } } }], isManaAbility: true }] as never),
  Ruin: rec('Ruin', [{ kind: 'spell', effects: [{ kind: 'destroy', what: { quantifier: 'target', types: ['creature'] } }] }, { kind: 'keyword', name: 'overload', param: '{3}{G}', rule: '702.96' }] as never),
  Thief: rec('Thief', [{ kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what: { quantifier: 'this' } }, effects: [{ kind: 'create_token', who: me, amount: 1, token: { name: 'Treasure', types: ['artifact', 'Treasure'] } }] }] as never),
  Rock: rec('Rock', [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{C}'] }], isManaAbility: true }] as never),
  Ward: rec('Ward', [{ kind: 'spell', effects: [{ kind: 'grant', what: { quantifier: 'target', types: ['creature'], controller: me }, keywords: ['hexproof'], duration: 'end_of_turn' }] }] as never),
};
const many = (n: string, k: number) => Array<string>(k).fill(n);

/** Seat 0's main phase 1: the spells it casts before it passes, in order, with how. */
function casts(hand: string[], field: string[], theirs: string[], theirHand: string[] = []) {
  const g = table(CARDS, [[...field, ...hand], [...theirs, ...theirHand]], RECS, false);
  g.put(0, ...field); if (theirs.length) g.put(1, ...theirs);
  g.act({ kind: 'start', flow: 'auto' });
  const p = new AiPlayer(0, g.behaviourOf);
  const out: string[] = [];
  for (let k = 0; k < 60 && g.t.step === 'main1'; k++) {
    const seat = waitingOn(g.t);
    if (seat === null) break;
    if (seat === 1) { g.act({ kind: 'pass', seat }); continue; }
    const a = p.decide(viewFor(g.t, 0)) as RulesAction | null;
    if (!a || (a.kind === 'pass' && !g.snap.stack.items.length)) break;
    if (a.kind === 'cast') out.push(`${g.t.defs[g.t.cards[a.iid].defId].name}${(a.info as { alt?: string } | undefined)?.alt ? '+' : ''}`);
    g.act(a);
  }
  return out;
}

describe('the order of a turn', () => {
  test('the first spell leaves the colour the next one needs, its saving counted', () => {
    expect(casts(['Shrine', 'Herald'], ['Forest', 'Forest', 'Plains', 'Plains'], [])).toEqual(['Herald', 'Shrine']);
  });
  test('what makes mana for each Elf is tapped after the Elves are there', () => {
    expect(casts(['Chief', 'Sprig', 'Sprig'], ['Forest', 'Forest', 'Counter'], [])).toEqual(['Sprig', 'Sprig', 'Chief']);
  });
  test('overload when the whole board is worth it, and before a creature of its own', () => {
    expect(casts(['Bear', 'Ruin'], many('Forest', 6), ['Giant', 'Giant', 'Giant'])).toEqual(['Ruin+', 'Bear']);
    expect(casts(['Ruin'], many('Forest', 6), ['Giant'])).toEqual(['Ruin']);
  });
  test('the attack first when its Treasure pays for something better; not when it is blocked', () => {
    expect(casts(['Rock', 'Lord'], [...many('Forest', 3), 'Thief'], [])).toEqual([]);
    expect(casts(['Rock', 'Lord'], [...many('Forest', 3), 'Thief'], ['Giant'])).toEqual(['Rock']);
  });
  test('the last mana is kept for the spell that shields a big creature, not spent on a small one', () => {
    expect(casts(['Pup', 'Ward'], ['Forest', 'Giant', 'Lord'], many('Forest', 4), ['Giant', 'Giant'])).toEqual([]);
    expect(casts(['Pup', 'Ward'], ['Forest', 'Bear'], many('Forest', 4), ['Giant', 'Giant'])).toEqual(['Pup']);
  });
});

describe('the plan of a turn', () => {
  const play = (id: string, cost: number, worth: number, more: Partial<Play> = {}): Play => ({ id, cost, worth, spell: true, ...more });
  const top = (plays: Play[], mana: number, land: { mana: number; enter?: number } | null = null) => turnPlans({ plays, mana, next: mana + 1, land })[0].order;
  test('a fetch land is two lands entering', () => {
    const cobra = play('cobra', 2, 3, { creature: true, feeds: { on: 'land', worth: 0, mana: 1 } }), four = play('four', 4, 8, { short: true });
    expect(top([four, cobra], 3, { mana: 1, enter: 2 })).toEqual(['cobra', 'land', 'four']);
    expect(top([four, cobra], 3, { mana: 1 })).not.toContain('cobra');
  });
  test('the one that draws for creatures before the creatures that make mana, when both fit', () => {
    const elf = (id: string) => play(id, 1, 1.5, { creature: true, mana: 1 });
    expect(top([elf('a'), elf('b'), play('drawer', 4, 6, { creature: true, feeds: { on: 'creature', worth: 3, mana: 0 } })], 6)[0]).toBe('drawer');
  });
  test('a sweeper after the rock that pays for it and before any creature', () => {
    expect(top([play('body', 3, 9, { creature: true }), play('sweep', 4, 8, { clears: true }), play('rock', 2, 3, { mana: 2 })], 7)).toEqual(['rock', 'sweep', 'body']);
  });
});
