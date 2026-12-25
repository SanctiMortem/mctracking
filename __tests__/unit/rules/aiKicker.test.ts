/**
 * Casts the computer must not try, since the engine takes them back (made-up cards): a kicker it hasn't the mana for
 * (601.2h: the whole cast goes back, so without it instead), retrace with no land card to discard (702.81a), and a
 * card of its own that is already a spell on the stack.
 */
import { viewFor } from '@/game/view';
import { AiPlayer } from '@/rules/ai/player';
import type { RulesAction } from '@/rules/engine/live';
import { BASE, LiveTable, rec, setup, type CardSpec } from './newDecksHelpers';

const CARDS: Record<string, CardSpec> = { ...BASE, Lesson: ['Sorcery', '', undefined, 2, '{1}{R}'], Bolt: ['Sorcery', '', undefined, 2, '{1}{R}'], Again: ['Sorcery', '', undefined, 2, '{1}{R}'], Zap: ['Instant', '', undefined, 1, '{R}'], Shell: ['Instant', '', undefined, 1, '{R}'], Hulk: ['Creature — Giant', '', ['6', '6'], 6, '{5}{R}'] };
const lose = (amount: number) => ({ kind: 'lose_life' as const, who: 'each_opponent' as const, amount });
const RECORDS = {
  // The kicker is asked before the modes ("if this spell was kicked, choose any number instead").
  Lesson: rec('Lesson', [
    { kind: 'keyword', name: 'kicker', param: '{3}' },
    { kind: 'spell', effects: [{ kind: 'choose_modes', min: 1, max: 1, allIf: { kind: 'kicked' }, modes: [[lose(3)], [lose(3)]] }] },
  ] as never),
  // The kicker is asked on its own.
  Bolt: rec('Bolt', [
    { kind: 'keyword', name: 'kicker', param: '{3}' },
    { kind: 'spell', effects: [{ kind: 'if', condition: { kind: 'kicked' }, then: [lose(6)], else: [lose(3)] }] },
  ] as never),
  Again: rec('Again', [{ kind: 'keyword', name: 'retrace' }, { kind: 'spell', effects: [lose(3)] }] as never),
  Zap: rec('Zap', [{ kind: 'spell', effects: [{ kind: 'exile', what: { quantifier: 'target', noun: 'creature' } }] }] as never),
  Shell: rec('Shell', [{ kind: 'spell', effects: [{ kind: 'grant', what: { quantifier: 'target', noun: 'creature' }, keywords: ['hexproof'], duration: 'end_of_turn' }] }] as never),
};

/** It casts the card and answers its questions until the spell has resolved; no answer may be refused. */
function life(card: string, lands: number): number {
  const g = new LiveTable(CARDS, [[card, ...Array(lands).fill('Mountain')], ['Bear']], RECORDS).put(0, ...Array(lands).fill('Mountain'));
  g.act({ kind: 'start' });
  const ai = new AiPlayer(0, g.behaviourOf);
  let cast = false;
  for (let i = 0; i < 20 && !(cast && !g.snap.pending && !g.snap.stack.items.length); i++) {
    const pending = g.snap.pending, priority = g.snap.stack.priority;
    if (!pending && g.snap.stack.items.length && priority !== 0) { g.act({ kind: 'pass', seat: priority ?? 1 }); continue; }
    const a = ai.decide(viewFor(g.t, 0)) as RulesAction;
    if (a.kind === 'cast') cast = true;
    g.act(a);
  }
  expect(cast).toBe(true);
  expect(g.t.players[0].zones.graveyard).toHaveLength(1);
  return g.t.players[1].life;
}

it.each([['Lesson', 2, 37], ['Lesson', 4, 37], ['Lesson', 5, 34], ['Bolt', 2, 37], ['Bolt', 4, 37], ['Bolt', 5, 34]])('%s with %i lands in play leaves the opponent at %i life', (card, lands, left) => {
  expect(life(card, lands)).toBe(left);
});

it.each([['Mountain', true], ['Bear', false]])('retrace with a %s in hand once its land is played: tried is %s', (held, tried) => {
  const g = new LiveTable(CARDS, [['Again', held, 'Mountain', 'Mountain', 'Mountain'], ['Bear']], RECORDS).put(0, 'Mountain', 'Mountain');
  setup(g, { type: 'move', seat: 0, iids: [g.hand('Again')], to: 'graveyard' });
  g.act({ kind: 'start' });
  const again = g.t.players[0].zones.graveyard[0];
  const ai = new AiPlayer(0, g.behaviourOf);
  const land = ai.decide(viewFor(g.t, 0)) as RulesAction;
  expect(land.kind).toBe('play_land');
  g.act(land);
  const a = ai.decide(viewFor(g.t, 0)) as RulesAction;
  expect(a.kind === 'cast' && a.iid === again).toBe(tried);
});

it("does not cast again a spell of its own that is on the stack, when the opponent answers it", () => {
  const g = new LiveTable(CARDS, [['Zap', 'Mountain', 'Mountain', 'Mountain'], ['Hulk', 'Shell']], RECORDS).put(0, 'Mountain', 'Mountain', 'Mountain').put(1, 'Hulk');
  g.act({ kind: 'start' });
  const ai = new AiPlayer(0, g.behaviourOf);
  const zap = g.hand('Zap'), hulk = g.t.players[1].zones.battlefield[0];
  // (Cast for it: left to itself it keeps an instant that removes something for the opponent's turn.)
  g.act({ kind: 'cast', seat: 0, iid: zap, targets: { t0: [{ iid: hulk }] }, pay: { self: true } } as RulesAction);
  if (g.snap.stack.priority === 0) g.act({ kind: 'pass', seat: 0 });
  expect(g.snap.stack.items.map((x) => x.source.iid)).toEqual([zap]);
  g.act({ kind: 'cast', seat: 1, iid: g.hand('Shell', 1), targets: { t0: [{ iid: hulk }] }, pay: { self: true } } as RulesAction);
  g.act({ kind: 'pass', seat: 1 });
  expect(g.snap.stack.items).toHaveLength(2);
  expect(g.snap.stack.priority).toBe(0);
  expect(ai.decide(viewFor(g.t, 0))).toMatchObject({ kind: 'pass' });
});
