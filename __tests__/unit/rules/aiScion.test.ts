/**
 * The computer with Scion of the Ur-Dragon (Dragons deck, 2026-12-22): it keeps "search for a Dragon, become a copy
 * of it" for combat, uses it after blocks, and the search picks the card worth most for that hit: lethal first
 * (poison counted for infect), else the biggest hit, double strike and combat-damage triggers counted. Before, it
 * used the ability in its main phase and searched for the card with the highest mana value. Scion's council record
 * by name; the Dragons are made up.
 */
import { apply } from '@/game';
import { viewFor } from '@/game/view';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { AiPlayer, copiesFound } from '@/rules/ai/player';
import { LiveTable, type CardSpec } from './liveTable';

const RECORDS = require('@/rules/data/records.json') as Record<string, { name: string; faces: CardBehaviour['faces'] }>;
const SCION = 'Scion of the Ur-Dragon';
const record = Object.values(RECORDS).find((r) => r.name === SCION)!;

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  [SCION]: ['Legendary Creature — Dragon Avatar', 'Flying', ['4', '4'], 5, '{W}{U}{B}{R}{G}'],
  'Huge Wyrm': ['Creature — Dragon', 'Flying', ['7', '7'], 9, '{7}{R}{R}'],
  'Rot Wyrm': ['Creature — Dragon', 'Flying, infect', ['4', '4'], 5, '{3}{B}{B}'],
  'Old Wyrm': ['Creature — Dragon', 'Flying', ['5', '5'], 10, '{8}{R}{R}'],
  'Gray Ox': ['Creature — Ox', '', ['2', '4'], 3, '{2}{W}'],
};

function table(poison = 0) {
  const g = new LiveTable(CARDS, [[SCION, 'Huge Wyrm', 'Rot Wyrm', 'Old Wyrm', 'Forest', 'Forest'], ['Gray Ox']], { [SCION]: { name: SCION, faces: record.faces } as CardBehaviour });
  g.put(0, SCION, 'Forest', 'Forest');
  g.t = apply(g.t, { type: 'move', seat: 0, iids: [g.hand('Huge Wyrm'), g.hand('Rot Wyrm'), g.hand('Old Wyrm')], to: 'library', where: 'top' });
  if (poison) g.t = { ...g.t, players: g.t.players.map((p) => (p.seat === 1 ? { ...p, poison } : p)) };
  g.start = g.t;
  g.act({ kind: 'start', flow: 'auto' });
  return { g, scion: g.field(SCION)[0], p: new AiPlayer(0, g.behaviourOf) };
}
const decide = (g: LiveTable, p: AiPlayer) => p.decide(viewFor(g.t, 0));
const copied = (g: LiveTable, iid: string) => (g.t.cards[iid].copyOf ? g.t.defs[g.t.cards[iid].copyOf!].name : null);

/** The AI's own turn: attack with Scion, no blocks, to the declare blockers step with priority. */
function attack(g: LiveTable, scion: string) {
  g.act({ kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [{ iid: scion, defender: 1 }], blockers: [] });
  expect(g.t.step).toBe('declare_blockers');
  expect(g.snap.stack.priority).toBe(0);
}
/** Let the AI play until the stack is empty and nothing is asked of it. */
function run(g: LiveTable, p: AiPlayer) {
  for (let k = 0; k < 12 && (g.snap.stack.items.length || g.snap.pending); k++) {
    const a = g.snap.pending?.seat === 1 || (g.snap.stack.priority === 1 && !g.snap.pending) ? { kind: 'pass' as const, seat: 1 } : decide(g, p);
    g.act(a!);
  }
}

it('reads Scion as a "search, then become a copy of that card" ability', () => {
  const own = record.faces[0].abilities.find((a) => a.kind === 'activated') as { effects: unknown };
  expect(copiesFound(own.effects)).toBe(true);
  expect(copiesFound([{ kind: 'search_library', who: 'you', to: 'hand' }])).toBe(false);
});

it('keeps the ability for combat: nothing in its main phase but the attack', () => {
  const { g, p } = table();
  const a = decide(g, p);
  expect(a?.kind).not.toBe('activate');
});

it('unblocked after blocks: activates, and the search picks the biggest hit (not the highest mana value)', () => {
  const { g, scion, p } = table();
  attack(g, scion);
  const a = decide(g, p);
  expect(a).toMatchObject({ kind: 'activate', iid: scion });
  g.act(a!);
  run(g, p);
  expect(copied(g, scion)).toBe('Huge Wyrm');
});

it('with the opponent at 7 poison, the infect Dragon is lethal: that one', () => {
  const { g, scion, p } = table(7);
  attack(g, scion);
  g.act(decide(g, p)!);
  run(g, p);
  expect(copied(g, scion)).toBe('Rot Wyrm');
});

it('once a turn: after the copy it does not search again', () => {
  const { g, scion, p } = table();
  attack(g, scion);
  g.act(decide(g, p)!);
  run(g, p);
  if (g.snap.stack.priority === 0 && g.t.step === 'declare_blockers') expect(decide(g, p)?.kind).toBe('pass');
});
