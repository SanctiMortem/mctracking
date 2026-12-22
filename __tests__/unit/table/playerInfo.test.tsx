/**
 * Player-level information (council audit S-10, S-13, S-14, S-15): an opponent's chip carries their badges
 * (crown first, "+N"); player effects say what they do instead of "An effect"; the "This turn" row counts
 * spells, life, deaths, lands left and the hand size; all from the engine's real state after real casts.
 * Made-up cards.
 */
import { render, screen } from '@testing-library/react-native';

import type { TableState } from '@/game';
import { PlayerTurnRow, turnItems } from '@/components/table/PlayerTurnRow';
import { chipBadges, effectWords, landsFor, thisTurn } from '@/components/table/playerInfo';
import { playerBadges } from '@/components/table/playerStatus';
import type { RulesOverlay } from '@/rules/state/overlay';
import { LiveTable } from '../rules/liveTable';

const CARDS = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Mountain: ['Basic Land — Mountain', '({T}: Add {R}.)'],
  Zap: ['Instant', 'Zap deals 1 damage to any target.', undefined, 1, '{R}'],
  Tower: ['Artifact', 'You have no maximum hand size.', undefined, 1, '{1}'],
} as const;

function table() {
  const g = new LiveTable(CARDS as never, [['Zap', 'Mountain', 'Tower'], []]);
  g.act({ kind: 'start' });
  g.act({ kind: 'play_land', seat: 0, iid: g.hand('Mountain') });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Zap'), targets: { t0: [{ seat: 1 }] }, pay: { self: true } } as never);
  g.act({ kind: 'pass', seat: 0 });
  g.act({ kind: 'pass', seat: 1 });
  return g;
}
const withOverlay = (t: TableState, patch: Partial<RulesOverlay>): TableState => {
  const r = t.rules as unknown as { overlay: RulesOverlay };
  return { ...t, rules: { ...r, overlay: { ...r.overlay, ...patch } } } as TableState;
};

it("this turn: the spell cast, Ana's life lost, the land played (none left), from the engine's turn memory", () => {
  const g = table();
  expect(g.t.players[1].life).toBe(39);
  expect(thisTurn(g.t, 0)).toMatchObject({ spells: 1, spellsAll: 1, lost: 0 });
  expect(thisTurn(g.t, 1)).toMatchObject({ spells: 0, spellsAll: 1, lost: 1 });
  expect(landsFor(g.t, g.behaviourOf, 0)).toMatchObject({ left: 0, total: 1, maxHand: 7 });
  render(<PlayerTurnRow state={g.t} seat={0} behaviourOf={g.behaviourOf} />);
  expect(screen.getByTestId('this-turn-spells').props.accessibilityLabel).toBe('1 spells cast this turn (1 at the table)');
  expect(screen.getByTestId('this-turn-lands').props.accessibilityLabel).toBe('0 of 1 lands left to play this turn');
  expect(screen.queryByTestId('this-turn-hand')).toBeNull();
  expect(turnItems(g.t, 1, g.behaviourOf).find((i) => i.key === 'lost')?.text).toBe('−1');
});

it('the maximum hand size shows when a card changes it', () => {
  const g = new LiveTable(CARDS as never, [['Tower'], []]);
  g.act({ kind: 'start' });
  g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Tower')], to: 'battlefield' }] });
  expect(landsFor(g.t, g.behaviourOf, 0)?.maxHand).toBeNull();
  expect(turnItems(g.t, 0, g.behaviourOf).find((i) => i.key === 'hand')?.words).toMatch(/^No maximum hand size · Tower/);
});

it('player effects in words (S-13): next spell keywords, double damage, entering tapped, a cost change', () => {
  const g = table();
  const base = { seat: 1, until: 'end_of_turn' as const, seq: 90, source: 'Somebody' };
  const t = withOverlay(g.t, {
    playerEffects: [
      { ...base, seq: 91, nextSpell: ['cascade'] },
      { ...base, seq: 92, damageFactor: 2 },
      { ...base, seq: 93, entersTapped: { quantifier: 'all', types: ['Land'] } as never },
      { ...base, seq: 94, rule: { kind: 'cost_change', what: { quantifier: 'a', types: ['Creature'] }, delta: '-{1}' } as never, next: true },
    ],
  });
  const lines = playerBadges(t, 1).map((b) => b.line);
  expect(lines.some((l) => l.includes('An effect'))).toBe(false);
  expect(lines[0]).toMatch(/^The next spell they cast this turn has cascade · from Somebody/);
  expect(lines[1]).toMatch(/^Damage dealt to them is doubled/);
  expect(lines[2]).toMatch(/enter tapped/);
  expect(lines[3]).toMatch(/costs \{1\} less/);
  expect(effectWords({ ...base })).toBeNull();
});

it("an opponent's chip shows the crown first, at most three badges, and +N", () => {
  const g = table();
  const t = { ...withOverlay(g.t, { playerEffects: [{ seat: 1, until: 'end_of_turn', seq: 95, damageFactor: 2 }] }), monarch: 1 } as TableState;
  const players = t.players.map((p) => (p.seat === 1 ? { ...p, counters: { energy: 2, rad: 1 } } : p));
  const all = playerBadges({ ...t, players }, 1);
  const { shown, more } = chipBadges(all);
  expect(shown[0].key).toBe('monarch');
  expect(shown).toHaveLength(3);
  expect(more).toBe(1);
});
