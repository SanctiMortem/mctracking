/**
 * The computer finishing the game with what it has, and paying so that what it finds can be cast (rules/ai/player.ts
 * `finishNow`, `stops`; engines.ts `deathsThatKill`, `recast`; pay.ts `spread`). Made-up cards.
 */
import { viewFor } from '@/game/view';
import { choosePayment } from '@/rules/ai/pay';
import { AiPlayer } from '@/rules/ai/player';
import type { CardBehaviour } from '@/rules/behaviour/types';
import type { RulesAction } from '@/rules/engine/live';
import { parseCost, type ManaSource } from '@/rules/engine/mana';
import { rec, table, type CardSpec } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Altar: ['Artifact', '', undefined, 1, '{1}'],
  Mourner: ['Creature — Human', '', ['1', '1'], 2, '{1}{G}'],
  Sprout: ['Creature — Saproling', '', ['1', '1'], 1, '{G}'],
  Bear: ['Creature — Bear', '', ['3', '3'], 3, '{2}{G}'],
  Giant: ['Creature — Giant', '', ['8', '8'], 7, '{6}{G}'],
  Passage: ['Artifact', '', undefined, 3, '{3}'],
  Axe: ['Artifact — Equipment', '', undefined, 3, '{3}'],
  Forge: ['Enchantment', '', undefined, 3, '{2}{G}'],
  Scrap: ['Artifact', '', undefined, 1, '{1}'],
  Toll: ['Enchantment', '', undefined, 3, '{2}{G}'],
  Ghoul: ['Creature — Zombie', '', ['2', '1'], 1, '{G}'],
  Lurker: ['Creature — Zombie', '', ['2', '2'], 2, '{1}{G}'],
  Clamp: ['Artifact — Equipment', '', undefined, 1, '{1}'],
};
const me = 'you' as const;
const RECS: Record<string, CardBehaviour> = {
  Altar: rec('Altar', [{ kind: 'activated', costs: [{ kind: 'sacrifice', what: { quantifier: 'a', types: ['creature'] } }], effects: [{ kind: 'scry', who: me, amount: 1 }], isManaAbility: false }] as never),
  Mourner: rec('Mourner', [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'this_or_another', controller: me, types: ['creature'] } }, effects: [{ kind: 'lose_life', who: 'each_opponent', amount: 1 }] }] as never),
  Passage: rec('Passage', [{ kind: 'activated', costs: [{ kind: 'mana', mana: '{2}' }, { kind: 'tap' }], effects: [{ kind: 'rule', rule: { kind: 'cant', what: { quantifier: 'target', types: ['creature'] }, action: 'be_blocked' }, duration: 'end_of_turn' }], isManaAbility: false }] as never),
  Axe: rec('Axe', [
    { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'equipped', types: ['creature'] }, power: 4, toughness: 0, layer: '7c' } },
    { kind: 'activated', costs: [{ kind: 'mana', mana: '{2}' }], effects: [{ kind: 'attach', what: { quantifier: 'this' }, to: { quantifier: 'target', types: ['creature'], controller: me } }], isManaAbility: false, timing: 'sorcery', keyword: 'equip' }] as never),
  Forge: rec('Forge', [{ kind: 'triggered', event: { on: 'step', step: 'combat', whose: 'your' }, optional: true, effects: [{ kind: 'becomes', what: { quantifier: 'each', types: ['artifact'], controller: me }, power: 3, toughness: 3, addTypes: ['artifact', 'creature'], duration: 'end_of_turn' }] }] as never),
  Toll: rec('Toll', [{ kind: 'static', effect: { kind: 'cant', what: { quantifier: 'each', types: ['creature'] }, action: 'attack_you', unless: { who: 'its_controller', costs: [{ kind: 'mana', mana: '{3}' }] } } }] as never),
  Ghoul: rec('Ghoul', [{ kind: 'static', effect: { kind: 'play_from', who: me, what: { quantifier: 'this' }, zone: 'graveyard', mode: 'cast' }, condition: { kind: 'controls', who: me, what: { quantifier: 'a', subtypes: ['Zombie'] } }, zone: 'graveyard' }] as never),
  Clamp: rec('Clamp', [
    { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'equipped', types: ['creature'] }, power: 1, toughness: -1, layer: '7c' } },
    { kind: 'triggered', event: { on: 'dies', what: { quantifier: 'equipped', types: ['creature'] } }, effects: [{ kind: 'draw', who: me, amount: 2 }] },
    { kind: 'activated', costs: [{ kind: 'mana', mana: '{1}' }], effects: [{ kind: 'attach', what: { quantifier: 'this' }, to: { quantifier: 'target', types: ['creature'], controller: me } }], isManaAbility: false, timing: 'sorcery', keyword: 'equip' }] as never),
};
const many = (n: string, k: number) => Array<string>(k).fill(n);

/** Seat 0's main phase 1; the computer's first action there, by the card it is with, and the question that follows answered. */
function first(hand: string[], field: string[], theirs: string[], life: [number, number]) {
  const g = table(CARDS, [[...field, ...hand], theirs], RECS, false);
  g.put(0, ...field); if (theirs.length) g.put(1, ...theirs);
  g.act({ kind: 'start', flow: 'auto' });
  g.t = { ...g.t, players: g.t.players.map((p, i) => ({ ...p, life: life[i] })) };
  const p = new AiPlayer(0, g.behaviourOf);
  const name = (i: string) => g.t.defs[g.t.cards[i].defId].name;
  const a = p.decide(viewFor(g.t, 0)) as RulesAction;
  let on: string | null = null;
  if (a.kind === 'activate') { g.act(a); const q = p.decide(viewFor(g.t, 0)); if (q?.kind === 'answer' && Array.isArray(q.answer)) on = name(String(q.answer[0])); }
  return { kind: a.kind, card: 'iid' in a ? name(a.iid as string) : null, on };
}

describe('the game won with what is there comes before any spell', () => {
  test('its creatures given up one by one when the deaths are enough, the one that counts them last', () => {
    expect(first(['Bear'], [...many('Forest', 3), 'Altar', 'Mourner', 'Sprout', 'Sprout'], ['Giant', 'Giant'], [20, 3])).toEqual({ kind: 'activate', card: 'Altar', on: 'Sprout' });
  });
  test('not when they fall one short', () => {
    expect(first(['Bear'], [...many('Forest', 3), 'Altar', 'Mourner', 'Sprout', 'Sprout'], ['Giant', 'Giant'], [20, 4])).toMatchObject({ kind: 'cast', card: 'Bear' });
  });
  test('the ability that lets the attack through keeps its mana', () => {
    expect(first(['Bear'], [...many('Forest', 3), 'Passage', 'Giant'], ['Giant', 'Giant'], [20, 8])).toEqual({ kind: 'activate', card: 'Passage', on: 'Giant' });
  });
  test('so does the Equipment that makes it kill', () => {
    expect(first(['Bear'], [...many('Forest', 3), 'Axe', 'Bear'], [], [20, 7])).toEqual({ kind: 'activate', card: 'Axe', on: 'Bear' });
  });
  test('a free Equipment is not carried from one creature to the next when the attack kills one of several opponents', () => {
    const free = { ...RECS, Axe: rec('Axe', [RECS.Axe.faces[0].abilities[0], { ...(RECS.Axe.faces[0].abilities[1] as object), costs: [{ kind: 'mana', mana: '{0}' }] }] as never) };
    const g = table(CARDS, [['Bear', 'Bear', 'Bear', 'Axe'], ['Giant'], ['Giant']], free, false);
    g.put(0, 'Bear', 'Bear', 'Bear', 'Axe');
    g.act({ kind: 'start', flow: 'auto' });
    g.t = { ...g.t, players: g.t.players.map((p, i) => ({ ...p, life: [20, 6, 40][i] })) };
    const p = new AiPlayer(0, g.behaviourOf);
    let moved = 0;
    for (let i = 0; i < 40 && g.t.step === 'main1'; i++) {
      if (g.question && g.question.seat !== 0) break;
      const a = !g.question && (g.snap.stack.priority ?? 0) !== 0 ? ({ kind: 'pass', seat: g.snap.stack.priority } as RulesAction) : (p.decide(viewFor(g.t, 0)) as RulesAction);
      if (!a) break;
      if (a.kind === 'activate') moved++;
      g.act(a);
    }
    expect(g.t.step).not.toBe('main1');
    expect(moved).toBeLessThanOrEqual(1);
  });
  test('an Equipment that is a creature now goes on nobody (301.5c)', () => {
    const cards: Record<string, CardSpec> = { ...CARDS, Axe: ['Artifact Creature — Equipment', '', ['1', '1'], 3, '{3}'] };
    const g = table(cards, [['Forest', 'Forest', 'Forest', 'Axe', 'Bear'], ['Giant']], RECS, false);
    g.put(0, 'Forest', 'Forest', 'Forest', 'Axe', 'Bear');
    g.act({ kind: 'start', flow: 'auto' });
    expect(new AiPlayer(0, g.behaviourOf).decide(viewFor(g.t, 0))?.kind).not.toBe('activate');
  });
  test('what becomes creatures at combat counts: with a kill there, nothing is cast first', () => {
    expect(first(['Bear'], [...many('Forest', 3), 'Forge', 'Scrap', 'Scrap'], [], [20, 6]).kind).toBe('pass');
    expect(first(['Bear'], [...many('Forest', 3), 'Forge', 'Scrap', 'Scrap'], [], [20, 9])).toMatchObject({ kind: 'cast', card: 'Bear' });
  });
});

test('facing a lethal attack, a tax on attacking they cannot pay for all of it comes before a body', () => {
  const them = [...many('Forest', 3), 'Giant', 'Giant', 'Giant'];
  expect(first(['Lurker', 'Toll'], many('Forest', 3), them, [12, 40])).toMatchObject({ kind: 'cast', card: 'Toll' });
});

test('the Equipment that kills its wearer goes on the creature that can be cast again from the graveyard', () => {
  expect(first([], ['Forest', 'Clamp', 'Lurker', 'Ghoul', 'Sprout'], ['Giant'], [20, 40])).toEqual({ kind: 'activate', card: 'Clamp', on: 'Ghoul' });
});

test('a generic cost leaves every colour it can untapped', () => {
  const land = (iid: string, k: 'B' | 'G'): ManaSource => ({ iid, index: 0, makes: { [k]: 1 }, rank: 0 });
  const got = choosePayment(undefined, parseCost('{1}{B}'), [land('b1', 'B'), land('b2', 'B'), land('g1', 'G'), land('g2', 'G')])!;
  expect(got.map((s) => s.iid[0]).sort()).toEqual(['b', 'g']);
});
