/**
 * The judged plays that once read the "Deal combat damage" button read the damage as it was dealt (`damage:` in the transcript,
 * rules/scripts/audit/stage.ts): a fault planted in what the engine deals fails their checks. And nothing a phone or the table
 * server loads comes from the scripts.
 */
import fs from 'node:fs';
import path from 'node:path';
import * as combat from '../../../rules/engine/combat';
import { fails } from '../../../rules/scripts/answer-key/checks';
import { readKey, rounds } from '../../../rules/scripts/answer-key/key';
import { playItem } from '../../../rules/scripts/answer-key/trace';

jest.setTimeout(120000);
/** The fault: every source deals one more combat damage than it should, on the table and in the record alike. */
let mockFault = false;
jest.mock('../../../rules/engine/combat', () => {
  const real = jest.requireActual('../../../rules/engine/combat');
  return {
    ...real,
    combatDamage: (...a: unknown[]) => {
      const r = real.combatDamage(...a) as combat.CombatResult;
      if (!mockFault) return r;
      const more = (d: { amount: number }) => ({ ...d, amount: d.amount + 1 });
      return {
        ...r,
        tableEvents: r.tableEvents.map((e) => (e.type === 'life' && e.delta < 0 ? { ...e, delta: e.delta - 1 } : e)),
        overlayEvents: r.overlayEvents.map((e) => (e.type === 'combat' && e.combat?.dealt ? { ...e, combat: { ...e.combat, dealt: e.combat.dealt.map(more) } } : e)),
      };
    },
  };
});
afterEach(() => { mockFault = false; });

const reread = rounds().flatMap((r) => readKey(r)).map((i) => ({ id: i.id, facts: i.facts.filter((f) => f.reread) })).filter((i) => i.facts.length);

it('the facts that read otherwise now say why', () => {
  expect(reread.length).toBeGreaterThan(30);
  for (const i of reread) for (const f of i.facts) expect(f.reread).toMatch(/button, which the game no longer has/);
});

it.each(['R1-058', 'R1-116', 'R3-141', 'R4-115'])('%s holds, and does not when one more is dealt than there should be', (id) => {
  const facts = reread.find((i) => i.id === id)!.facts, wrong = () => { const t = playItem(id); return facts.flatMap((f) => f.checks!.map((c) => fails(t, c))).filter(Boolean); };
  expect(wrong()).toEqual([]);
  mockFault = true;
  expect(wrong().length).toBeGreaterThan(0);
});

it('nothing a phone or the table server loads comes from the scripts', () => {
  const root = path.join(__dirname, '../../..'), files: string[] = [];
  const walk = (d: string) => { for (const f of fs.readdirSync(path.join(root, d), { withFileTypes: true })) { const p = `${d}/${f.name}`; if (f.isDirectory()) { if (f.name !== 'node_modules' && f.name !== '.wrangler' && p !== 'rules/scripts') walk(p); } else if (/\.tsx?$/.test(f.name)) files.push(p); } };
  for (const d of ['app', 'components', 'hooks', 'game', 'rules', 'services', 'table-server']) if (fs.existsSync(path.join(root, d))) walk(d);
  const shipped = files.filter((f) => !f.startsWith('table-server/scripts/'));
  expect(shipped.length).toBeGreaterThan(200);
  expect(shipped.filter((f) => /(from|import|require)\b[^\n]*['"][^'"\n]*(rules\/scripts|\/scripts\/|answer-key)/.test(fs.readFileSync(path.join(root, f), 'utf8')))).toEqual([]);
});
