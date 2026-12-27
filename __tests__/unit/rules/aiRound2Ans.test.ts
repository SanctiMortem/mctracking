/**
 * Removal and sweepers, second round (docs/STRATEGY_COUNCIL.md): a blocker removed when that makes the attack lethal, an
 * "if" about its own board read before the spell is cast, one creature left to a single answer, creatures tapped for an
 * effect, life paid for a sweeper. Made-up boards; Dispatch and Kitt Kanto with the council's records.
 */
import { apply } from '@/game/core';
import { aiStep } from '@/rules/ai/driver';
import { AiPlayer } from '@/rules/ai/player';
import type { CardBehaviour } from '@/rules/behaviour/types';
import RECORDS from '@/rules/data/records.json';
import { kw, rec, table, type CardSpec } from './liveZonesKit';
import type { LiveTable } from './liveTable';

const record = (name: string) => Object.values(RECORDS as unknown as Record<string, CardBehaviour>).find((r) => r.name === name)!;
const KITT = 'Kitt Kanto, Mayhem Diva';
const CARDS: Record<string, CardSpec> = {
  Bolt: ['Sorcery', '', undefined, 2, '{1}{G}'],
  Wipe: ['Sorcery', '', undefined, 4, '{3}{G}'],
  Deluge: ['Sorcery', '', undefined, 3, '{2}{G}'],
  Dispatch: ['Instant', '', undefined, 1, '{G}'],
  Snatcher: ['Creature — Wizard', '', ['1', '1'], 3, '{2}{G}'],
  Relic: ['Artifact', '', undefined, 2, '{2}'],
  [KITT]: ['Legendary Creature — Cat Bard Druid', '', ['3', '3'], 4, '{3}{G}'],
  Hawk: ['Creature — Bird', '', ['4', '4'], 4, '{3}{G}'],
  Kite: ['Creature — Spirit', '', ['3', '5'], 5, '{4}{G}'],
  Slug: ['Creature — Beast', '', ['7', '7'], 7, '{6}{G}'],
  Champion: ['Creature — Knight', '', ['6', '6'], 6, '{5}{G}'],
  Sprout: ['Creature — Saproling', '', ['1', '1'], 1, '{G}'],
  Scout: ['Creature — Human Scout', '', ['3', '2'], 3, '{2}{G}'],
};
const destroy = (quantifier: string) => ({ kind: 'destroy', what: { quantifier, types: ['creature'] } });
const RECS: Record<string, CardBehaviour> = {
  Dispatch: record('Dispatch'), [KITT]: record(KITT),
  Bolt: rec('Bolt', [{ kind: 'spell', effects: [destroy('target')] } as never]),
  Wipe: rec('Wipe', [{ kind: 'spell', effects: [destroy('each')] } as never]),
  Deluge: rec('Deluge', record('Toxic Deluge').faces[0].abilities as never),
  Snatcher: rec('Snatcher', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [{ kind: 'bounce', what: { quantifier: 'target', types: ['creature'], controller: 'opponent' } }] } as never]),
  Hawk: rec('Hawk', [kw('flying')]),
  Kite: rec('Kite', [kw('flying')]),
};
const many = (n: string, k: number) => Array<string>(k).fill(n);

/** Seat 0's turn played out against an opponent who only passes: what it cast, and with which creatures it attacked. */
function turn(hand: string[], field: string[], theirs: string[], life: [number, number] = [40, 40]) {
  const g: LiveTable = table(CARDS, [[...field, ...hand], theirs], RECS, false);
  g.put(0, ...field); g.put(1, ...theirs);
  g.act({ kind: 'start', flow: 'auto' });
  g.t = { ...g.t, players: g.t.players.map((p, i) => ({ ...p, life: life[i] })) };
  const p = new AiPlayer(0, g.behaviourOf, {});
  const cast: string[] = [], at = g.t.turn;
  let attackers: string[] = [], tapped: string[] = [];
  const name = (i: string) => g.t.defs[g.t.cards[i]?.defId]?.name ?? i;
  for (let i = 0; i < 80 && g.t.turn === at && !g.t.players[1].lost && !/main2|end/.test(g.t.step ?? ''); i++) {
    const seat = g.snap.pending?.seat ?? g.snap.stack.priority ?? 0;
    if (seat !== 0) { if (g.snap.pending) g.act({ kind: 'answer', seat, answer: [] } as never); else g.act({ kind: 'pass', seat }); continue; }
    const q = g.question?.text ?? '';
    const st = aiStep(g.t, 0, p, g.behaviourOf)!;
    if (st.action?.kind === 'cast') cast.push(name(st.action.iid));
    if (st.action?.kind === 'answer' && /untapped creatures( you control)?(\.|$)/.test(q)) tapped = (st.action.answer as string[]).map(name);
    if (st.action?.kind === 'answer' && /attack .*with which creatures/i.test(q)) attackers = (st.action.answer as string[]).map(name);
    g.t = st.events.reduce(apply, g.t);
  }
  return { g, cast, attackers, tapped, there: (n: string, seat = 1) => g.t.players[seat].zones.battlefield.some((i) => name(i) === n) };
}

describe('answers: which, when and on what', () => {
  it('takes the one blocker of a lethal attack, not the biggest creature', () => {
    const r = turn(['Bolt'], [...many('Forest', 2), 'Hawk'], ['Kite', 'Slug'], [40, 4]);
    expect(r.there('Kite')).toBe(false);
    expect(r.attackers).toEqual(['Hawk']);
  });
  it('the same with a creature that returns it as it enters', () => {
    const r = turn(['Snatcher'], [...many('Forest', 3), 'Hawk'], ['Kite', 'Slug'], [40, 4]);
    expect(r.there('Kite')).toBe(false);
    expect(r.attackers).toEqual(['Hawk']);
  });
  it('a removal spell whose "if" about its own board is false is kept, and cast once it holds', () => {
    expect(turn(['Dispatch'], ['Forest', 'Relic', 'Champion'], ['Slug']).cast).toEqual([]);
    expect(turn(['Dispatch'], ['Forest', 'Relic', 'Relic', 'Relic', 'Champion'], ['Slug']).there('Slug')).toBe(false);
  });
  it('one creature is left to the single answer, several to the sweeper', () => {
    const one = turn(['Wipe', 'Bolt'], many('Forest', 4), ['Slug']);
    expect(one.cast).toEqual(['Bolt']);
    expect(turn(['Wipe', 'Bolt'], many('Forest', 4), ['Slug', 'Champion', 'Kite']).cast).toEqual(['Wipe']);
  });
  it('pays life it is about to lose anyway for a sweeper', () => {
    const r = turn(['Deluge'], many('Forest', 3), many('Scout', 3), [5, 40]);
    expect(r.cast).toEqual(['Deluge']);
    expect(r.g.t.players[0].life).toBe(3);
    expect(r.there('Scout')).toBe(false);
  });
  it('taps the creatures that do least when an effect asks for two untapped ones', () => {
    const r = turn([], [KITT, 'Champion', 'Sprout', 'Sprout'], ['Relic']);
    expect(r.tapped).toEqual(['Sprout', 'Sprout']);
    expect(r.attackers).toContain('Champion');
  });
});
