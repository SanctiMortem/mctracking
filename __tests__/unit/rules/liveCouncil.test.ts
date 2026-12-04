/**
 * Bench scenarios from the council's timing pass over the cards in app decks (2026-12-04):
 * each one failed before its fix. Cards the reader can't read use council-style records.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { apply } from '@/game';
import { LiveTable, type CardSpec } from './liveTable';

const rec = (name: string, abilities: unknown[]) => ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as unknown as CardBehaviour;
const gain = (n: number) => [{ kind: 'gain_life', who: 'you', amount: n }];

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  'Cast Watcher': ['Creature — Elf', 'Whenever you cast a creature spell, you gain 1 life.', ['1', '1']],
  'Grizzly Bears': ['Creature — Bear', '', ['2', '2']],
  'Discard Watcher': ['Creature — Spirit', '', ['1', '1']],
  Heal: ['Instant', 'You gain 5 life.'],
  'Untap Watcher': ['Creature — Spirit', '', ['1', '1']],
  Clamp: ['Artifact — Equipment', 'Whenever equipped creature dies, draw two cards.\nEquip {1}'],
  Murder: ['Instant', 'Destroy target creature.'],
  'Sac Lover': ['Creature — Devil', 'Whenever you sacrifice a permanent, you gain 2 life.\nSacrifice this creature: You gain 1 life.', ['1', '1']],
  'Zero Striker': ['Creature — Soldier', 'First strike', ['0', '1']],
  'Noncombat Watcher': ['Creature — Wizard', '', ['1', '1']],
  'Raid Captain': ['Creature — Pirate', '', ['1', '1']],
};
const OVERRIDES = {
  'Discard Watcher': rec('Discard Watcher', [{ kind: 'triggered', event: { on: 'discards', who: 'any' }, effects: gain(3) }]),
  'Untap Watcher': rec('Untap Watcher', [{ kind: 'triggered', event: { on: 'untaps', what: { quantifier: 'this' } }, effects: gain(1) }]),
  'Noncombat Watcher': rec('Noncombat Watcher', [{ kind: 'triggered', event: { on: 'deals_damage', what: { quantifier: 'a', controller: 'you' }, to: 'opponent', combat: false }, effects: gain(1) }]),
  'Raid Captain': rec('Raid Captain', [{ kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what: { quantifier: 'one_or_more', types: ['creature'], controller: 'you' } }, effects: gain(1) }]),
};
const table = (seats: string[][]) => new LiveTable(CARDS, seats, OVERRIDES);
function passUntil(g: LiveTable, step: string) {
  for (let i = 0; i < 40 && g.t.step !== step; i++) {
    if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] });
    else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  }
}

describe('council timing findings', () => {
  it('"whenever you cast" triggers once, not again when the spell resolves (601.2i)', () => {
    const g = table([['Cast Watcher', 'Grizzly Bears']]).put(0, 'Cast Watcher').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Grizzly Bears') });
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 0 });
    expect(g.field('Grizzly Bears')).toHaveLength(1);
    expect(g.snap.stack.items).toHaveLength(0);
    expect(g.t.players[0].life).toBe(41);
  });

  it('an instant that resolves is not a discard (701.9a, 608.2n)', () => {
    const g = table([['Discard Watcher', 'Heal']]).put(0, 'Discard Watcher').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Heal') }).act({ kind: 'pass', seat: 0 });
    expect(g.snap.stack.items).toHaveLength(0);
    expect(g.t.players[0].life).toBe(45);
  });

  it('the untap step untaps: "whenever ~ becomes untapped" triggers, held to upkeep (502.3, 503.1a)', () => {
    const g = table([['Untap Watcher']]).put(0, 'Untap Watcher');
    g.t = apply(g.t, { type: 'tap', seat: 0, iids: [g.field('Untap Watcher')[0]], tapped: true });
    g.start = g.t; g.log = [];
    g.act({ kind: 'start' }).act({ kind: 'advance', seat: 0, until: 'next_turn' });
    expect(g.t.step).toBe('upkeep');
    expect(g.stackNames()).toEqual(['Untap Watcher']);
  });

  it('"whenever equipped creature dies" only for the creature it is attached to', () => {
    const g = table([['Clamp', 'Grizzly Bears', 'Cast Watcher', 'Murder']]).put(0, 'Clamp', 'Grizzly Bears', 'Cast Watcher');
    g.t = apply(g.t, { type: 'attach', seat: 0, iid: g.field('Clamp')[0], to: g.field('Grizzly Bears')[0] });
    g.start = g.t; g.log = [];
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Murder'), targets: { t0: [{ iid: g.field('Cast Watcher')[0] }] } }).act({ kind: 'pass', seat: 0 });
    expect(g.snap.stack.items).toHaveLength(0);
  });

  it('a creature sacrificing itself sees its own sacrifice (603.10a)', () => {
    const g = table([['Sac Lover']]).put(0, 'Sac Lover').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Sac Lover')[0], index: 1 });
    expect(g.stackNames().sort()).toEqual(['Sac Lover', 'Sac Lover']);
  });

  it('a 0-power first striker: the regular damage step still happens (510.4)', () => {
    const g = table([['Zero Striker', 'Grizzly Bears']]).put(0, 'Zero Striker', 'Grizzly Bears').act({ kind: 'start' });
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Zero Striker')[0], g.field('Grizzly Bears')[0]] });
    passUntil(g, 'main2');
    expect(g.snap.overlay.goldfish?.life).toBe(38);
  });

  it('"noncombat damage" triggers ignore combat damage', () => {
    const g = table([['Noncombat Watcher', 'Grizzly Bears']]).put(0, 'Noncombat Watcher', 'Grizzly Bears').act({ kind: 'start' });
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Grizzly Bears')[0]] });
    passUntil(g, 'main2');
    expect(g.snap.overlay.goldfish?.life).toBe(38);
    expect(g.t.players[0].life).toBe(40);
  });

  it('"one or more creatures deal combat damage to a player": once per player hit (603.2c)', () => {
    const g = table([['Raid Captain', 'Grizzly Bears'], [], []]).put(0, 'Raid Captain', 'Grizzly Bears').act({ kind: 'start' });
    const [cap, bears] = [g.field('Raid Captain')[0], g.field('Grizzly Bears')[0]];
    g.act({ kind: 'advance', seat: 0, until: 'combat_damage', attackers: [{ iid: cap, defender: 1 }, { iid: bears, defender: 2 }], blockers: [] });
    expect(g.t.step).toBe('combat_damage');
    expect(g.stackNames()).toEqual(['Raid Captain', 'Raid Captain']);
  });
});
