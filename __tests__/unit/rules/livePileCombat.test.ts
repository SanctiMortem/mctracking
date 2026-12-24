/**
 * A pile of identical tokens in combat (Gabo, 2026-12-12: five identical tokens shown as one pile; picking
 * attackers only took one). The engine still declares each token (508.1a); a pile is split in one question:
 * how many attack each player or planeswalker, how many block each attacker.
 */
import { snapshotOf } from '@/rules/engine/live';
import { defaultAnswer } from '@/rules/engine/sandbox';
import type { CardDef } from '@/game';
import { LiveTable, setup, type CardSpec } from './newDecksHelpers';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Ogre: ['Creature — Ogre', '', ['4', '4'], 4, '{3}{R}'],
  Brute: ['Creature — Ogre', '', ['3', '3'], 3, '{2}{R}'],
};
const soldier: CardDef = { id: 'token:soldier', name: 'Soldier', typeLine: 'Token Creature — Soldier', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: ['white'], power: '1', toughness: '1' };

function pass(g: LiveTable, until: (g: LiveTable) => boolean) {
  for (let i = 0; i < 40 && !until(g); i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
}
/** This combat, or the one just over (nobody could block: damage is dealt at once). */
const combat = (g: LiveTable) => (snapshotOf(g.t)!.overlay.combat ?? snapshotOf(g.t)!.overlay.lastCombat)!;
const asked = (g: LiveTable) => g.question as { kind: string; text: string; total?: number; parts?: { id: string; label: string }[]; options?: string[] };

it('five identical tokens attack two players: one "how many at each?" question, and each token is declared', () => {
  const g = new LiveTable(CARDS, [[], [], []]);
  setup(g, { type: 'token_create', seat: 0, def: soldier, count: 5 });
  g.act({ kind: 'start' });
  pass(g, (x) => !!x.snap.pending);
  const tokens = g.t.players[0].zones.battlefield;
  expect(asked(g)).toMatchObject({ kind: 'choose_objects' });
  g.act({ kind: 'answer', seat: 0, answer: tokens });
  // All at one player, or split them up.
  expect(asked(g).options).toEqual(['All attack Ana', 'All attack Cara', 'Split them up']);
  g.act({ kind: 'answer', seat: 0, answer: 2 });
  // One question for the pile, not five.
  expect(asked(g)).toMatchObject({ kind: 'divide', total: 5, split: true });
  expect(asked(g).parts!.map((p) => p.label)).toEqual(['Ana', 'Cara']);
  g.act({ kind: 'answer', seat: 0, answer: [2, 3] });
  const at = combat(g).attackers;
  expect(at).toHaveLength(5);
  expect(at.filter((a) => a.defender === 1)).toHaveLength(2);
  expect(at.filter((a) => a.defender === 2)).toHaveLength(3);
  expect(g.t.players.map((p) => p.life)).toEqual([40, 38, 37]);
});

it('a split that does not add up is refused and stays open; the plain answer sends all at the first player (never stuck)', () => {
  const g = new LiveTable(CARDS, [[], [], []]);
  setup(g, { type: 'token_create', seat: 0, def: soldier, count: 3 });
  g.act({ kind: 'start' });
  pass(g, (x) => !!x.snap.pending);
  g.act({ kind: 'answer', seat: 0, answer: g.t.players[0].zones.battlefield });
  g.act({ kind: 'answer', seat: 0, answer: 2 });
  expect(g.refusal({ kind: 'answer', seat: 0, answer: [1, 1] })).toMatch(/exactly 3/);
  g.act({ kind: 'answer', seat: 0, answer: defaultAnswer(g.question!) });
  expect(combat(g).attackers.map((a) => a.defender)).toEqual([1, 1, 1]);
});

it('four identical tokens block two attackers: one "how many block each attacker?" question', () => {
  const g = new LiveTable(CARDS, [['Ogre', 'Brute'], []]).put(0, 'Ogre', 'Brute');
  setup(g, { type: 'token_create', seat: 1, def: soldier, count: 4 });
  g.act({ kind: 'start' });
  pass(g, (x) => !!x.snap.pending);
  g.act({ kind: 'answer', seat: 0, answer: [...g.field('Ogre'), ...g.field('Brute')] });
  expect(asked(g)).toMatchObject({ kind: 'choose_objects', seat: 1 });
  g.act({ kind: 'answer', seat: 1, answer: g.t.players[1].zones.battlefield });
  expect(asked(g)).toMatchObject({ kind: 'divide', total: 4, split: true });
  expect(asked(g).parts!.map((p) => p.label)).toEqual(['Ogre 4/4', 'Brute 3/3']);
  g.act({ kind: 'answer', seat: 1, answer: [3, 1] });
  const at = combat(g).attackers;
  expect(at.find((a) => a.iid === g.field('Ogre')[0])!.blockedBy).toHaveLength(3);
  expect(at.find((a) => a.iid === g.field('Brute')[0])!.blockedBy).toHaveLength(1);
});
