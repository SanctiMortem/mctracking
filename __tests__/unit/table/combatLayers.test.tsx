/**
 * Gabo, 2026-12-12: the combat notice covered a card's details (its close button). The table's layers in
 * one order (layers.ts), card details on top; the calm and classic combat looks (Labs); damage floats.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

import { render, screen } from '@testing-library/react-native';

import en from '@/locales/en.json';
import es from '@/locales/es.json';
import { BoardCard } from '@/components/table/BoardCard';
import { CombatLook, hitsOf } from '@/components/table/combatLook';
import { Z } from '@/components/table/layers';
import type { CardDef, CardInstance } from '@/game';

it('card details are the top layer on the table; the combat notice sits above the hand and under the details', () => {
  const { details, ghost, ...rest } = Z;
  for (const [k, z] of Object.entries(rest)) expect([k, z < details]).toEqual([k, true]);
  expect(Z.combat).toBeGreaterThan(Z.handFan);
  expect(Z.combat).toBeGreaterThan(Z.stackTop);
  expect(ghost).toBeGreaterThan(details);
});

it('every table overlay takes its z-order from layers.ts (no stray numbers)', () => {
  const fs = require('fs');
  const path = require('path');
  const dir = path.join(__dirname, '../../../components/table');
  for (const f of fs.readdirSync(dir).filter((n: string) => n.endsWith('.tsx'))) {
    const src: string = fs.readFileSync(path.join(dir, f), 'utf8');
    const stray = src.match(/zIndex: \d{2,}/g) ?? [];
    expect([f, stray]).toEqual([f, []]);
  }
});

it('the combat words exist in English and Spanish', () => {
  const keys = (o: object) => Object.keys(o).sort();
  expect(keys((es as any).table.combat)).toEqual(keys((en as any).table.combat));
});

const def = { id: 'd', name: 'Maw', typeLine: 'Creature — Dinosaur', manaCost: '', oracleText: '', imageSmall: null, imageNormal: null } as unknown as CardDef;
const card = { iid: 'c1', defId: 'd', owner: 0, controller: 0, tapped: false, faceDown: false, faceIndex: 0, counters: {} } as unknown as CardInstance;

it('calm (the default) frames an attacker in the theme gold; classic keeps the red frame', () => {
  const combat = { role: 'attacker' as const, label: '→ Ana' };
  const a = render(<BoardCard def={def} card={card} width={80} combat={combat} />);
  expect(screen.getByTestId('attack-frame-calm')).toBeTruthy();
  a.unmount();
  render(<CombatLook.Provider value="classic"><BoardCard def={def} card={card} width={80} combat={combat} /></CombatLook.Provider>);
  expect(screen.getByTestId('attack-frame')).toBeTruthy();
});

it('hits: each new dealt line floats once, summed per card or player', () => {
  const state = {
    turn: 4,
    rules: { overlay: { lastCombat: { attackingSeat: 0, attackers: [], blockers: {}, struckFirst: [], damageSteps: 1, dealt: [
      { source: 'a', to: { seat: 1 }, amount: 3, kind: 'unblocked', step: 1, firstStrike: false, sourceName: 'A' },
      { source: 'b', to: { seat: 1 }, amount: 2, kind: 'unblocked', step: 1, firstStrike: false, sourceName: 'B' },
      { source: 'c', to: { iid: 'x' }, amount: 4, kind: 'blocked', step: 1, firstStrike: false, sourceName: 'C' },
    ] } } },
  } as any;
  jest.spyOn(require('@/rules/engine/live'), 'snapshotOf').mockImplementation((s: any) => s.rules);
  const all = hitsOf(state, 0);
  expect(all.count).toBe(3);
  expect(all.hits.get('seat:1')?.n).toBe(5);
  expect(all.hits.get('x')?.n).toBe(4);
  expect(hitsOf(state, 3).hits.size).toBe(0);
});
