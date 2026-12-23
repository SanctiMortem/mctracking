/**
 * The computer and the casting costs added on 2026-12-22 (made-up cards): it casts a jump-start card from its
 * graveyard and answers the discard; it leaves a card plotted this turn alone and casts it free on a later turn;
 * an emerge cast with nothing chosen gets the default answer. It is never left waiting.
 */
import { viewFor } from '@/game/view';
import { AiPlayer } from '@/rules/ai/player';
import { defaultAnswer } from '@/rules/engine/sandbox';
import { behaviourFor } from '@/rules/engine/catalog';
import type { CardDef } from '@/game';
import type { CardBehaviour } from '@/rules/behaviour/types';
import type { RulesAction } from '@/rules/engine/live';
import { BASE, LiveTable, rec, setup, settle, type CardSpec } from './newDecksHelpers';

const CARDS: Record<string, CardSpec> = {
  ...BASE,
  Jumper: ['Sorcery', '', undefined, 2, '{1}{R}'],
  Plotter: ['Creature — Beast', '', ['5', '5'], 6, '{5}{R}'],
  Emerger: ['Creature — Eldrazi', '', ['6', '6'], 7, '{6}{R}'],
};
const RECORDS: Record<string, CardBehaviour> = {
  Jumper: rec('Jumper', [{ kind: 'keyword', name: 'jump-start' }, { kind: 'spell', effects: [{ kind: 'lose_life', who: 'each_opponent', amount: 3 }] }]),
  // (Expanded as the table's catalog does: the plot keyword becomes its hand action.)
  Plotter: behaviourFor({ id: 'Plotter', name: 'Plotter', typeLine: 'Creature — Beast', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: '5', toughness: '5' } as CardDef, { Plotter: { name: 'Plotter', faces: [{ name: 'Plotter', abilities: [{ kind: 'keyword', name: 'plot', param: '{1}{R}' }] }] } } as never)!,
  Emerger: rec('Emerger', [{ kind: 'keyword', name: 'emerge', param: '{4}{R}' }]),
};

it('casts a jump-start card from its graveyard and answers the discard; the card is exiled', () => {
  const g = new LiveTable(CARDS, [['Jumper', 'Bear', 'Mountain', 'Mountain'], ['Bear']], RECORDS).put(0, 'Mountain', 'Mountain');
  setup(g, { type: 'move', seat: 0, iids: [g.hand('Jumper')], to: 'graveyard' });
  g.act({ kind: 'start' });
  const jumper = g.t.players[0].zones.graveyard[0];
  const ai = new AiPlayer(0, g.behaviourOf);
  const a = ai.decide(viewFor(g.t, 0)) as Extract<RulesAction, { kind: 'cast' }>;
  expect(a).toMatchObject({ kind: 'cast', iid: jumper, info: { alt: 'jump-start' } });
  g.act(a);
  for (let i = 0; i < 10 && g.snap.pending; i++) g.act(ai.decide(viewFor(g.t, 0)) as RulesAction);
  settle(g, () => []);
  expect(g.t.players[1].life).toBe(37);
  expect(g.t.players[0].zones.exile).toContain(jumper);
  expect(g.t.players[0].zones.hand).toHaveLength(0);
});

it('leaves a card plotted this turn alone, and casts it free on its next turn', () => {
  const g = new LiveTable(CARDS, [['Plotter', 'Mountain', 'Mountain'], ['Bear']], RECORDS).put(0, 'Mountain', 'Mountain');
  g.act({ kind: 'start' });
  const plotter = g.hand('Plotter');
  const index = g.behaviourOf('Plotter')!.faces[0].abilities.findIndex((x) => x.kind === 'activated');
  g.act({ kind: 'activate', seat: 0, iid: plotter, index, pay: { self: true } });
  expect(g.t.players[0].zones.exile).toContain(plotter);
  const ai = new AiPlayer(0, g.behaviourOf);
  const now = ai.decide(viewFor(g.t, 0)) as RulesAction | null;
  expect(JSON.stringify(now ?? {})).not.toContain(`"${plotter}"`);
  // Its next turn.
  for (let i = 0; i < 60 && !(g.t.turn >= 3 && g.t.activeSeat === 0 && g.t.step === 'main1' && !g.snap.stack.items.length && !g.snap.pending); i++) {
    if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] as never });
    else if (g.snap.stack.items.length) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    else g.act({ kind: 'advance', seat: g.t.activeSeat } as never);
  }
  // (It may play its land first.)
  const next = new AiPlayer(0, g.behaviourOf);
  let later = next.decide(viewFor(g.t, 0)) as Extract<RulesAction, { kind: 'cast' }>;
  for (let i = 0; i < 4 && later && later.kind !== 'cast'; i++) { g.act(later); later = next.decide(viewFor(g.t, 0)) as Extract<RulesAction, { kind: 'cast' }>; }
  expect(later).toMatchObject({ kind: 'cast', iid: plotter });
  expect(later.pay).toBeUndefined();
  g.act(later);
  settle(g, () => []);
  expect(g.field('Plotter')).toEqual([plotter]);
});

it('an emerge cast with nothing chosen: the question has a default answer, and it is accepted', () => {
  const g = new LiveTable(CARDS, [['Emerger', 'Ogre'], ['Bear']], RECORDS).put(0, 'Ogre');
  g.act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Emerger'), info: { alt: 'emerge' }, pay: { self: true } });
  const q = g.snap.private['0']?.question;
  expect(q?.kind).toBe('choose_objects');
  g.act({ kind: 'answer', seat: 0, answer: defaultAnswer(q as never) as never });
  settle(g, () => []);
  expect(g.field('Emerger')).toHaveLength(1);
  expect(g.field('Ogre')).toHaveLength(0);
});
