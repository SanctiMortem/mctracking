/**
 * The stop right before damage that 48 judged scripts still lean on (rules/scripts/answer-key/damagePause.ts): the comparison of both
 * ways catches a fault planted in the way the games go, and nothing the phone or the table server loads can set that stop.
 */
import fs from 'node:fs';
import path from 'node:path';
import { beforeDamage } from '../../../rules/engine/live';
import * as combat from '../../../rules/engine/combat';
import { notTheSame } from '../../../rules/scripts/answer-key/bothWays';
import { playItem } from '../../../rules/scripts/answer-key/trace';

jest.setTimeout(120000);
/** The faults planted in the shipped way only: the engine deals damage otherwise wherever the stop is not set. */
let mockFault: ((r: combat.CombatResult) => combat.CombatResult) | null = null;
jest.mock('../../../rules/engine/combat', () => {
  const real = jest.requireActual('../../../rules/engine/combat');
  return { ...real, combatDamage: (...a: unknown[]) => { const r = real.combatDamage(...a), { beforeDamage: b } = jest.requireActual('../../../rules/engine/live'); return mockFault && !b.ask ? mockFault(r) : r; } };
});
afterEach(() => { mockFault = null; });

it.each(['R1-058', 'R1-120', 'R2-104', 'R7b-087'])('%s goes the same with and without the stop; one damage event dropped from the shipped way is caught', (id) => {
  const a = playItem(id, true);
  expect(notTheSame(a, playItem(id, false))).toEqual([]);
  let dropped = 0;
  mockFault = (r) => { const k = r.tableEvents.findIndex((e) => e.type === 'life' || (e.type as string) === 'damage'); if (k < 0) return r; dropped++; return { ...r, tableEvents: r.tableEvents.filter((_, n) => n !== k) }; };
  const wrong = notTheSame(a, playItem(id, false));
  expect(dropped).toBeGreaterThan(0);
  expect(wrong.join()).toMatch(/^(end|damage): /);
});

it('a moment of priority that is gone is caught', () => {
  const a = playItem('R1-120', true), b = playItem('R1-120', false);
  const at = b.steps.filter((s) => s.after.step === 'declare_blockers' || s.before.step === 'declare_blockers');
  expect(at.length).toBeGreaterThan(2);
  expect(notTheSame(a, { ...b, steps: b.steps.filter((s) => s !== at[1] && s !== at[0]) }).join()).toMatch(/priority: /);
});

it('no game can stop there: nothing outside the scripts sets it, and nothing a phone or the server loads comes from them', () => {
  const root = path.join(__dirname, '../../..'), files: string[] = [];
  const walk = (d: string) => { for (const f of fs.readdirSync(path.join(root, d), { withFileTypes: true })) { const p = `${d}/${f.name}`; if (f.isDirectory()) { if (f.name !== 'node_modules' && f.name !== '.wrangler' && p !== 'rules/scripts' && p !== 'rules/data') walk(p); } else if (/\.[cm]?tsx?$/.test(f.name)) files.push(p); } };
  for (const d of ['app', 'components', 'hooks', 'game', 'rules', 'services', 'table-server']) if (fs.existsSync(path.join(root, d))) walk(d);
  expect(files.length).toBeGreaterThan(200);
  const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
  expect(files.filter((f) => /beforeDamage/.test(read(f)))).toEqual(['rules/engine/live.ts']);
  // Read twice there, never written.
  expect(read('rules/engine/live.ts').match(/beforeDamage(\.ask)?\s*=[^=]/g)).toBeNull();
  const shipped = files.filter((f) => !f.startsWith('table-server/scripts/'));
  expect(shipped.filter((f) => /(from|import|require)\b[^\n]*['"][^'"\n]*(rules\/scripts|\/scripts\/|answer-key|damagePause)/.test(read(f)))).toEqual([]);
  expect(beforeDamage.ask).toBeUndefined();
});
