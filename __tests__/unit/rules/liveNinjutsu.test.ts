/**
 * Ninjutsu (702.49) through the live engine: an activated ability that uses the stack. Its costs (the mana, revealing
 * the card, returning an unblocked attacker) are paid as it is activated; as it resolves the card, if it is still in
 * the hand, enters tapped and attacking what the returned creature attacked. Goro-Goro playtest, 2026-12-22.
 * Made-up cards.
 */
import { LiveTable, type CardSpec } from './liveTable';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { timingProblem } from '@/rules/engine/timing';
import { withKeywordAbilities } from '@/rules/engine/catalog';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Lancer: ['Creature — Human Knight', 'First strike', ['1', '1'], 1, '{G}'],
  Shade: ['Creature — Human Ninja', 'Ninjutsu {G}', ['3', '1'], 3, '{2}{G}'],
  Shadow: ['Creature — Human Ninja', 'Ninjutsu {1}', ['4', '4'], 4, '{3}{G}'],
  Walker: ['Legendary Planeswalker — Test', '', undefined, 3, '{3}'],
  Pebble: ['Instant', 'Draw a card.', undefined, 1, '{G}'],
};

const rec = (name: string, abilities: CardBehaviour['faces'][0]['abilities']): CardBehaviour => withKeywordAbilities({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] } as CardBehaviour);
const NINJUTSU = (cost: string) => ({ kind: 'keyword' as const, name: 'ninjutsu', param: cost, rule: '702.49' });
/** "Whenever this attacks, you gain 3 life" and "whenever this deals combat damage to a player, draw a card", with ninjutsu {G}. */
const RECORDS: Record<string, CardBehaviour> = {
  Shade: rec('Shade', [
    NINJUTSU('{G}'),
    { kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'this' } }, effects: [{ kind: 'gain_life', who: 'you', amount: 3 }] },
    { kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what: { quantifier: 'this' } }, effects: [{ kind: 'draw', who: 'you', amount: 1 }] },
  ]),
  // Goro-Goro-like: whenever one or more creatures you control that entered this turn deal combat damage to a player, create a 5/5 flier.
  Watcher: rec('Watcher', [{ kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what: { quantifier: 'one_or_more', types: ['creature'], controller: 'you', enteredThisTurn: true } }, effects: [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Spirit', power: '5', toughness: '5', colors: ['red'], types: ['creature', 'Spirit'], keywords: ['flying'] } }] }]),
};
const ALL: Record<string, CardSpec> = { ...CARDS, Watcher: ['Legendary Creature — Test', '', ['3', '4'], 4, '{2}{U}{R}'] };

const table = (seats: string[][]) => new LiveTable(ALL, seats, RECORDS);
const idxOf = (g: LiveTable, name: string, zone: 'hand' | 'command' = 'hand') => g.behaviourOf(name)!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && a.keyword === 'ninjutsu' && (a.zone ?? 'hand') === zone);
const ninjutsu = (g: LiveTable, name: string, seat = 0) => g.act({ kind: 'activate', seat, iid: g.hand(name, seat), index: idxOf(g, name), pay: { self: true } });
const names = (g: LiveTable, seat: number, zone: 'hand' | 'battlefield' | 'graveyard') => g.t.players[seat].zones[zone].map((i) => g.t.defs[g.t.cards[i].defId].name).sort();

/** Attack with `who` (by name) against seat 1, no blocks, and stop with priority in the declare blockers step. */
function toBlockers(g: LiveTable, attackers: { name: string; defender?: number; planeswalker?: string; nth?: number }[], blocks: (q: { kind: string }) => unknown = () => []) {
  g.act({ kind: 'start' });
  g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: attackers.map((a) => ({ iid: g.field(a.name)[a.nth ?? 0], defender: a.defender ?? 1, ...(a.planeswalker ? { planeswalker: a.planeswalker } : {}) })) });
  for (let i = 0; i < 20 && !(g.t.step === 'declare_blockers' && g.snap.stack.priority === 0 && !g.snap.pending); i++) {
    if (g.snap.pending) { g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: blocks(g.question!) as never }); continue; }
    g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  }
  expect(g.t.step).toBe('declare_blockers');
  return g;
}
/** Everyone passes (combat damage confirmed) until main 2. */
function toMain2(g: LiveTable) {
  for (let i = 0; i < 40 && g.t.step !== 'main2'; i++) {
    if (g.snap.pending) { const q = g.question!; g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: (q.kind === 'choose_option' ? 0 : q.kind === 'may' ? true : q.kind === 'order_items' ? q.items.map((x) => x.id) : []) as never }); continue; }
    g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  }
  return g;
}

describe('ninjutsu uses the stack (702.49a)', () => {
  it('the attacker goes back as a cost; the Ninja waits in the hand, revealed, until the ability resolves; then it enters tapped and attacking', () => {
    const g = table([['Bear', 'Shade'], ['Pebble']]).put(0, 'Bear');
    toBlockers(g, [{ name: 'Bear' }]);
    ninjutsu(g, 'Shade');
    // Cost paid at once: the Bear is in hand; the Shade still in hand, the ability on the stack.
    expect(names(g, 0, 'hand')).toEqual(['Bear', 'Shade']);
    expect(g.snap.stack.items).toHaveLength(1);
    const item = g.snap.stack.items[0];
    expect(item).toMatchObject({ kind: 'activated', source: { name: 'Shade' }, ninjutsu: { from: 'hand', defender: 1, returned: 'Bear' } });
    expect(item.text).toMatch(/enters tapped and attacking Ana/);
    // 117.3c: Gabo keeps priority; when he passes, Ana may respond.
    expect(g.snap.stack.priority).toBe(0);
    g.act({ kind: 'pass', seat: 0 });
    expect(g.snap.stack.priority).toBe(1);
    g.act({ kind: 'pass', seat: 1 });
    const shade = g.field('Shade')[0];
    expect(shade).toBeDefined();
    expect(g.t.cards[shade].tapped).toBe(true);
    expect(g.snap.overlay.combat?.attackers).toEqual([expect.objectContaining({ iid: shade, defender: 1, blocked: false })]);
    toMain2(g);
    // 508.3a: put onto the battlefield attacking, it never "attacked": no life from its attack trigger. Its combat damage trigger works.
    expect(g.t.players[0].life).toBe(40);
    expect(g.t.players[1].life).toBe(37);
    expect(g.t.players[0].zones.hand.length).toBe(2); // Bear + the card drawn
  });

  it('every phone sees the revealed Ninja while its ability is on the stack (702.49b), and no longer after', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { viewFor } = require('@/game/view') as typeof import('@/game/view');
    const g = table([['Bear', 'Shade', 'Pebble'], []]).put(0, 'Bear');
    toBlockers(g, [{ name: 'Bear' }]);
    const shade = g.hand('Shade');
    const pebble = g.hand('Pebble');
    expect(viewFor(g.t, 1).cards[shade]).toBeUndefined();
    ninjutsu(g, 'Shade');
    expect(viewFor(g.t, 1).cards[shade]?.defId).toBe('Shade');
    expect(viewFor(g.t, 1).cards[pebble]).toBeUndefined();
  });

  it('the Ninja left the hand before the ability resolved: nothing enters, and the returned creature stays in the hand', () => {
    const g = table([['Bear', 'Shade'], []]).put(0, 'Bear');
    toBlockers(g, [{ name: 'Bear' }]);
    ninjutsu(g, 'Shade');
    // Something makes Gabo discard it in response (done here as a table event).
    g.t = { ...g.t };
    const shade = g.hand('Shade');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { apply } = require('@/game/core') as typeof import('@/game/core');
    g.t = apply(g.t, { type: 'move', seat: 0, iids: [shade], to: 'graveyard' });
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    expect(g.field('Shade')).toHaveLength(0);
    expect(names(g, 0, 'hand')).toEqual(['Bear']);
    expect(g.snap.overlay.combat?.attackers ?? []).toHaveLength(0);
    expect((g.snap.recent ?? []).join(' ')).toMatch(/no longer in the hand/);
  });

  it('refused before blockers are declared, and with only blocked attackers', () => {
    const g = table([['Bear', 'Shade'], ['Bear']]).put(0, 'Bear').put(1, 'Bear');
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: g.field('Bear')[0], defender: 1 }] });
    if (g.t.step === 'declare_attackers' && g.snap.stack.priority === 0) expect(g.refusal({ kind: 'activate', seat: 0, iid: g.hand('Shade'), index: idxOf(g, 'Shade'), pay: { self: true } })).toMatch(/after blockers/);
    for (let i = 0; i < 20 && !(g.t.step === 'declare_blockers' && g.snap.stack.priority === 0 && !g.snap.pending); i++) {
      if (g.snap.pending) { g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: g.question!.kind === 'choose_objects' ? [g.field('Bear', 1)[0]] : 0 } as never); continue; }
      g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    }
    if (g.t.step === 'declare_blockers') expect(g.refusal({ kind: 'activate', seat: 0, iid: g.hand('Shade'), index: idxOf(g, 'Shade'), pay: { self: true } })).toMatch(/unblocked attacker/);
  });

  it('several unblocked attackers: the player is asked which one to return; the Ninja attacks what that one attacked (a planeswalker)', () => {
    const g = table([['Bear', 'Bear', 'Shade'], ['Walker']]).put(0, 'Bear', 'Bear').put(1, 'Walker');
    const walker = g.field('Walker', 1)[0];
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    g.t = (require('@/game/core') as typeof import('@/game/core')).apply(g.t, { type: 'counter', seat: 1, iid: walker, kind: 'loyalty', delta: 5 });
    toBlockers(g, [{ name: 'Bear', nth: 0 }, { name: 'Bear', nth: 1, planeswalker: walker }]);
    const second = g.field('Bear')[1];
    g.act({ kind: 'activate', seat: 0, iid: g.hand('Shade'), index: idxOf(g, 'Shade'), pay: { self: true } });
    expect(g.question).toMatchObject({ kind: 'choose_objects', min: 1, max: 1 });
    expect(g.question!.text).toMatch(/return which unblocked attacker/);
    g.act({ kind: 'answer', seat: 0, answer: [second] });
    expect(g.snap.stack.items[0].text).toMatch(/attacking Walker/);
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    expect((g.snap.recent ?? []).join(' ')).toMatch(/Shade: ninjutsu — it enters tapped and attacking Walker/);
    toMain2(g);
    // The first Bear hit Ana for 2; the Shade hit the Walker for 3.
    expect(g.t.players[1].life).toBe(38);
    expect(g.t.cards[walker].counters.loyalty).toBe(2);
  });

  it('a token returned to the hand ceases to exist (704.5d); the Ninja still attacks', () => {
    const g = table([['Shade'], []]);
    g.act({ kind: 'start' });
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { apply } = require('@/game/core') as typeof import('@/game/core');
    g.t = apply(g.t, { type: 'token_create', seat: 0, def: { id: 'Goblin', name: 'Goblin', typeLine: 'Token Creature — Goblin', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: ['R'], power: '1', toughness: '1' }, count: 1 } as never);
    const tok = g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].isToken)!;
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: tok, defender: 1 }] });
    for (let i = 0; i < 20 && !(g.t.step === 'declare_blockers' && g.snap.stack.priority === 0 && !g.snap.pending); i++) {
      if (g.snap.pending) { g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] }); continue; }
      g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    }
    ninjutsu(g, 'Shade');
    expect(g.t.cards[tok]).toBeUndefined();
    expect(g.t.players[0].zones.hand).toHaveLength(1); // only the Shade
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    toMain2(g);
    expect(g.t.players[1].life).toBe(37);
  });

  it('two ninjutsu in one combat: the first Ninja is returned to swap in the second', () => {
    const g = table([['Bear', 'Shade', 'Shadow'], []]).put(0, 'Bear');
    toBlockers(g, [{ name: 'Bear' }]);
    ninjutsu(g, 'Shade');
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    expect(g.field('Shade')).toHaveLength(1);
    expect(g.t.step).toBe('declare_blockers');
    expect(g.snap.stack.priority).toBe(0);
    ninjutsu(g, 'Shadow');
    expect(names(g, 0, 'hand')).toEqual(['Bear', 'Shade', 'Shadow']);
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    toMain2(g);
    expect(g.t.players[1].life).toBe(36);
  });

  it('after first-strike damage: a Ninja swapped in for the first striker deals regular combat damage (510.4)', () => {
    const g = table([['Lancer', 'Shadow'], []]).put(0, 'Lancer');
    toBlockers(g, [{ name: 'Lancer' }]);
    expect(timingProblem({ table: g.t, overlay: g.snap.overlay }, { stack: g.snap.stack, pending: g.snap.pending }, g.behaviourOf, 0, g.hand('Shadow'), { kind: 'activate', index: idxOf(g, 'Shadow') })).toBeNull();
    // Pass through the first-strike damage, then swap between the two damage steps.
    for (let i = 0; i < 12 && !(g.t.step === 'combat_damage' && g.snap.stack.priority === 0 && !g.snap.pending && g.t.players[1].life === 39); i++) {
      if (g.snap.pending) { g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: 0 } as never); continue; }
      g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    }
    expect([g.t.step, g.t.players[1].life]).toEqual(['combat_damage', 39]);
    ninjutsu(g, 'Shadow');
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    toMain2(g);
    expect(g.t.players[1].life).toBe(35);
  });

  it('a Ninja swapped in "entered this turn": a Goro-Goro-like trigger sees it deal combat damage', () => {
    const g = table([['Bear', 'Shade', 'Watcher'], []]).put(0, 'Bear', 'Watcher');
    toBlockers(g, [{ name: 'Bear' }]);
    ninjutsu(g, 'Shade');
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    toMain2(g);
    const spirit = g.t.players[0].zones.battlefield.find((i) => g.t.defs[g.t.cards[i].defId]?.name === 'Spirit');
    expect(spirit).toBeDefined();
  });
});

describe('the attacking player gets priority after blocks when a Ninja could swap in', () => {
  it('table auto-pass on, no blocks declared: the attacker with a ninjutsu deck, an unblocked attacker and a card in hand stops (509.2)', () => {
    const g = table([['Bear', 'Shade'], []]).put(0, 'Bear');
    g.act({ kind: 'start', flow: 'auto' });
    g.act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'answer', seat: 0, answer: g.field('Bear') });
    for (let i = 0; i < 10 && g.t.step === 'declare_attackers'; i++) {
      if (g.snap.pending) { g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] }); continue; }
      g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    }
    expect(g.t.step).toBe('declare_blockers');
    expect(g.snap.stack.priority).toBe(0);
    expect(g.snap.pending).toBeUndefined();
  });

  // (By default any card in hand stops the attacker after blocks, afterBlocksStops.test.ts; "pass all" leaves only the Ninja's stop.)
  it('table auto-pass on "pass all", a deck with no ninjutsu card: no stop after blocks (combat damage goes on)', () => {
    const g = table([['Bear', 'Pebble'], []]).put(0, 'Bear');
    g.act({ kind: 'start', flow: 'auto' });
    g.act({ kind: 'pass_level', seat: 0, level: 'casts' });
    g.act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'answer', seat: 0, answer: g.field('Bear') });
    for (let i = 0; i < 10 && g.t.step === 'declare_attackers'; i++) {
      if (g.snap.pending) { g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] }); continue; }
      g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    }
    expect(g.t.step).not.toBe('declare_blockers');
  });
});

describe('the computer uses ninjutsu', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { AiPlayer } = require('@/rules/ai/player') as typeof import('@/rules/ai/player');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { viewFor } = require('@/game/view') as typeof import('@/game/view');

  it('after no blocks it swaps its smaller unblocked attacker for a Ninja it can pay for, and the Ninja connects', () => {
    const g = table([['Bear', 'Forest', 'Shade'], []]).put(0, 'Bear', 'Forest');
    toBlockers(g, [{ name: 'Bear' }]);
    const a = new AiPlayer(0, g.behaviourOf).decide(viewFor(g.t, 0));
    expect(a).toMatchObject({ kind: 'activate', iid: g.hand('Shade') });
    g.act(a!);
    expect(names(g, 0, 'hand')).toEqual(['Bear', 'Shade']);
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    toMain2(g);
    expect(g.t.players[1].life).toBe(37);
  });

  it('it keeps the attacker when it cannot pay, or when the Ninja is no better', () => {
    const big: Record<string, CardSpec> = { ...ALL, Ogre: ['Creature — Ogre', '', ['5', '5'], 5, '{4}{G}'] };
    const poor = new LiveTable(big, [['Bear', 'Shadow'], []], RECORDS).put(0, 'Bear');
    toBlockers(poor, [{ name: 'Bear' }]);
    expect(new AiPlayer(0, poor.behaviourOf).decide(viewFor(poor.t, 0))).toMatchObject({ kind: 'pass' });
    const rich = new LiveTable(big, [['Ogre', 'Forest', 'Shadow'], []], RECORDS).put(0, 'Ogre', 'Forest');
    toBlockers(rich, [{ name: 'Ogre' }]);
    expect(new AiPlayer(0, rich.behaviourOf).decide(viewFor(rich.t, 0))).toMatchObject({ kind: 'pass' });
  });
});
