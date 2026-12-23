/**
 * Independent review of the 2026-12-22 batch (council/dec22b): interactions between the branches no single
 * author tested. Made-up cards.
 */
import { apply } from '@/game';
import { viewFor } from '@/game/view';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { withKeywordAbilities } from '@/rules/engine/catalog';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Lancer: ['Creature — Human Knight', 'First strike', ['1', '1'], 1, '{G}'],
  Shade: ['Creature — Human Ninja', 'Ninjutsu {G}', ['3', '1'], 3, '{2}{G}'],
  Pebble: ['Instant', 'Draw a card.', undefined, 1, '{G}'],
  Mend: ['Instant', 'You gain 3 life.', undefined, 1, '{G}'],
};
const rec = (name: string, abilities: CardBehaviour['faces'][0]['abilities']): CardBehaviour => withKeywordAbilities({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] } as CardBehaviour);
const RECORDS: Record<string, CardBehaviour> = {
  Shade: rec('Shade', [{ kind: 'keyword', name: 'ninjutsu', param: '{G}', rule: '702.49' }]),
};
const idxOf = (g: LiveTable, name: string) => g.behaviourOf(name)!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && a.keyword === 'ninjutsu');
const answerAll = (g: LiveTable, blocks: unknown = []) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: blocks as never });

/** Auto-pass table: attack with `names`, no blocks, until the attacker holds priority in declare blockers. */
function toBlockersAuto(g: LiveTable, names: string[]) {
  g.act({ kind: 'start', flow: 'auto' });
  g.act({ kind: 'pass', seat: 0 });
  g.act({ kind: 'answer', seat: 0, answer: names.flatMap((n) => g.field(n)) });
  for (let i = 0; i < 10 && g.t.step === 'declare_attackers'; i++) {
    if (g.snap.pending) { answerAll(g); continue; }
    g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  }
  return g;
}

describe('ninjutsu with another ability of yours on the stack, and Resolve one', () => {
  it('the ninjutsu ability goes on top of your own spell; Resolve one lets only it resolve, then you are stopped with your spell still there', () => {
    const g = new LiveTable(CARDS, [['Bear', 'Forest', 'Forest', 'Shade', 'Pebble'], []], RECORDS).put(0, 'Bear', 'Forest', 'Forest');
    toBlockersAuto(g, ['Bear']);
    expect([g.t.step, g.snap.stack.priority]).toEqual(['declare_blockers', 0]);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Pebble'), pay: { self: true } });
    g.act({ kind: 'activate', seat: 0, iid: g.hand('Shade'), index: idxOf(g, 'Shade'), pay: { self: true } });
    expect(g.stackNames()).toEqual(['Pebble', 'Shade']);
    // Opponents see the Ninja (702.49b) but not the rest of the hand.
    expect(viewFor(g.t, 1).cards[g.hand('Shade')]?.defId).toBe('Shade');
    g.act({ kind: 'pass', seat: 0, one: true });
    expect(g.field('Shade')).toHaveLength(1);
    expect(g.stackNames()).toEqual(['Pebble']);
    expect(g.snap.stack.priority).toBe(0);
    expect(g.snap.overlay.combat?.attackers.map((a) => a.iid)).toEqual(g.field('Shade'));
    g.act({ kind: 'pass', seat: 0 });
    expect(g.snap.stack.items).toHaveLength(0);
  });
});

describe('the ninjutsu stop is decided from the deck, never from the hand', () => {
  /** Same board; the Ninja either in hand or at the bottom of the library: the stop must be the same. */
  const stopsAfterBlocks = (ninjaInHand: boolean) => {
    const g = new LiveTable(CARDS, [['Bear', 'Shade', 'Pebble'], []], RECORDS).put(0, 'Bear');
    if (!ninjaInHand) {
      g.t = apply(g.t, { type: 'move', seat: 0, iids: [g.hand('Shade')], to: 'library', where: 'bottom' });
      g.start = g.t;
    }
    toBlockersAuto(g, ['Bear']);
    return g.t.step === 'declare_blockers' && g.snap.stack.priority === 0;
  };
  it('the same stop with the Ninja in the library as in the hand', () => {
    expect(stopsAfterBlocks(true)).toBe(true);
    expect(stopsAfterBlocks(false)).toBe(true);
  });
});

describe('the ninjutsu stop between first-strike and regular damage', () => {
  it('a first striker unblocked: the attacker of a ninjutsu deck is stopped after first-strike damage too', () => {
    const g = new LiveTable(CARDS, [['Lancer', 'Shade', 'Forest'], []], RECORDS).put(0, 'Lancer', 'Forest');
    toBlockersAuto(g, ['Lancer']);
    expect([g.t.step, g.snap.stack.priority]).toEqual(['declare_blockers', 0]);
    g.act({ kind: 'pass', seat: 0 });
    for (let i = 0; i < 6 && g.snap.pending; i++) answerAll(g, 0);
    expect(g.t.players[1].life).toBe(39);
    expect([g.t.step, g.snap.stack.priority]).toEqual(['combat_damage', 0]);
  });
});

describe('commander ninjutsu (702.49d): "put this card onto the battlefield" from wherever it is now', () => {
  const C: Record<string, CardSpec> = { ...CARDS, Lord: ['Legendary Creature — Human Ninja', 'Commander ninjutsu {G}', ['3', '3'], 3, '{2}{G}'] };
  const R = { Lord: rec('Lord', [{ kind: 'keyword', name: 'commander ninjutsu', param: '{G}', rule: '702.49d' }]) };
  it('activated from the hand, then put into the command zone in response: it still enters tapped and attacking', () => {
    const g = new LiveTable(C, [['Bear', 'Lord'], []], R).put(0, 'Bear');
    const lord = g.hand('Lord');
    g.t = { ...g.t, cards: { ...g.t.cards, [lord]: { ...g.t.cards[lord], commander: true } } };
    g.start = g.t;
    toBlockersAuto(g, ['Bear']);
    const index = g.behaviourOf('Lord')!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && a.keyword === 'ninjutsu' && (a.zone ?? 'hand') === 'hand');
    g.act({ kind: 'activate', seat: 0, iid: lord, index, pay: { self: true } });
    expect(g.snap.stack.items[0]?.ninjutsu?.from).toBe('hand');
    g.t = apply(g.t, { type: 'move', seat: 0, iids: [lord], to: 'command' });
    g.act({ kind: 'pass', seat: 0 });
    for (let i = 0; i < 4 && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.field('Lord')).toEqual([lord]);
    expect(g.snap.overlay.combat?.attackers.map((a) => a.iid)).toContain(lord);
  });
});

describe('"if a card would be put into an opponent\'s graveyard, exile it instead with a void counter" and tokens (108.2)', () => {
  // Found by ai-sim (Goad them vs Goro Goro, seed 206): Dauthi Voidwalker's replacement took a Treasure token, the
  // void counter then went on a token that had ceased to exist, the resolution threw and the game stalled.
  const C: Record<string, CardSpec> = {
    ...CARDS,
    Voidkeeper: ['Creature — Shade', '', ['3', '2'], 2, '{B}{B}'],
    Smash: ['Instant', 'Destroy target artifact.', undefined, 1, '{R}'],
    Relic: ['Artifact', '', undefined, 1, '{1}'],
  };
  const R = {
    Voidkeeper: rec('Voidkeeper', [{ kind: 'replacement', effect: { kind: 'instead', event: { on: 'put_into_graveyard', what: { quantifier: 'a', noun: 'card', owner: 'opponent' }, from: 'anywhere' }, effects: [{ kind: 'exile', what: { quantifier: 'that' } }, { kind: 'add_counters', what: { quantifier: 'that' }, counter: 'void', amount: 1 }] } } as never]),
    Smash: rec('Smash', [{ kind: 'spell', effects: [{ kind: 'destroy', what: { quantifier: 'target', types: ['artifact'] } }] }]),
  };
  const destroy = (g: LiveTable, target: string) => {
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Smash'), targets: { t0: [{ iid: target }] }, pay: { self: true } });
    for (let i = 0; i < 6 && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  };

  it('a token destroyed goes to the graveyard and ceases to exist: nothing is exiled, the spell resolves', () => {
    const g = new LiveTable(C, [['Smash'], ['Voidkeeper']], R).put(1, 'Voidkeeper');
    g.act({ kind: 'start' });
    g.t = apply(g.t, { type: 'token_create', seat: 0, def: { id: 'token:treasure', name: 'Treasure', typeLine: 'Token Artifact — Treasure', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [] }, count: 1 } as never);
    const tok = g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].isToken)!;
    destroy(g, tok);
    expect(g.t.cards[tok]).toBeUndefined();
    expect(g.snap.stack.items).toHaveLength(0);
    // Smash itself is a card going to its owner's graveyard: exiled with a void counter.
    const smash = g.t.players[0].zones.exile.find((i) => g.t.defs[g.t.cards[i].defId].name === 'Smash');
    expect(smash && g.t.cards[smash].counters.void).toBe(1);
  });

  it('a card destroyed is still exiled with a void counter', () => {
    const g = new LiveTable(C, [['Smash', 'Relic'], ['Voidkeeper']], R).put(0, 'Relic').put(1, 'Voidkeeper');
    g.act({ kind: 'start' });
    const relic = g.field('Relic')[0];
    destroy(g, relic);
    expect(g.t.players[0].zones.exile).toContain(relic);
    expect(g.t.cards[relic].counters.void).toBe(1);
  });
});

describe('the computer obeys the creatures the question picked already (508.1d, 509.1c)', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { AiPlayer } = require('@/rules/ai/player') as typeof import('@/rules/ai/player');
  const C: Record<string, CardSpec> = {
    ...CARDS,
    Berserker: ['Creature — Human Berserker', '', ['1', '1'], 1, '{R}'],
    Ogre: ['Creature — Ogre', '', ['5', '5'], 5, '{4}{G}'],
  };
  // "This creature attacks each combat if able."
  const R = { Berserker: rec('Berserker', [{ kind: 'static', effect: { kind: 'must', what: { quantifier: 'this' }, action: 'attack' } } as never]) };

  it('a 1/1 that must attack into a 5/5 is still in its attack (no "Changed by the engine" fix-up)', () => {
    const g = new LiveTable(C, [['Berserker'], ['Ogre']], R).put(0, 'Berserker').put(1, 'Ogre');
    g.act({ kind: 'start' });
    for (let i = 0; i < 8 && !g.question; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    const q = g.question as { kind: string; text: string; preset?: string[] };
    expect(q.text).toMatch(/attack .*with which creatures/);
    expect(q.preset).toEqual(g.field('Berserker'));
    const a = new AiPlayer(0, g.behaviourOf).decide(viewFor(g.t, 0));
    expect(a).toMatchObject({ kind: 'answer' });
    expect((a as { answer: string[] }).answer).toEqual(expect.arrayContaining(g.field('Berserker')));
  });
});
