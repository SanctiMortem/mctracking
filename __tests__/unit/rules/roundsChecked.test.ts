/**
 * The checks over the audit's rounds really play them (rules/scripts/invariants/rounds.ts). Until 28 December 2026 the scripts of rounds 7 to 9
 * read the checker's own words as item ids and played nothing, and it said "0 violations". So a leak is planted, and has to be found by way of a round's own script.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import type { TableState } from '../../../game/types';

let mockPlant: ((view: Record<string, unknown>, t: TableState, v: number | null) => void) | null = null;
jest.mock('../../../game/view', () => {
  const real = jest.requireActual('../../../game/view');
  return { ...real, viewFor: (t: TableState, v: number | null) => { const x = { ...real.viewFor(t, v) }; mockPlant?.(x, t, v); return x; } };
});
import { placeSecret } from '../../../rules/scripts/invariants/secret';
import { playRounds } from '../../../rules/scripts/invariants/rounds';
import { stageWatch } from '../../../rules/scripts/audit/stage';
import { Tally } from '../../../rules/scripts/invariants/tally';

jest.setTimeout(180000);
const argv = process.argv;
// (The very words that made the scripts play nothing.)
beforeEach(() => { process.argv = [argv[0], argv[1], 'stages', 'r7', '--only', 'what lies hidden', '--deep']; process.env.ONLY = 'stages,r7'; });
afterEach(() => { process.argv = argv; delete process.env.ONLY; mockPlant = null; });

// One script of every round that read the command line.
it.each(['R7a-206', 'R8a-220', 'R9-167', 'R12-039'])('%s is played, and what it leaks is found', (id) => {
  const played = () => { const tally = new Tally(), [r] = playRounds([id], [placeSecret], 1, tally); return { r, tally }; };
  const clean = played();
  expect(clean.r).toMatchObject({ scenes: 1, broken: [] });
  expect(clean.r.steps).toBeGreaterThan(5);
  expect(clean.tally.steps).toBe(clean.r.steps);
  expect(clean.tally.all).toEqual([]);
  // One hand card's name too much, for everybody else.
  mockPlant = (view, t, v) => { const card = t.players[0].zones.hand[0]; if (v !== 0 && card) view.leak = t.defs[t.cards[card].defId]?.name; };
  expect(played().tally.all.map((x) => x.check).join()).toMatch(/what lies hidden/);
});

it('a scene that makes no step, one whose script fails, and a name that is none are said', () => {
  // (A script is taken in once: this one's scenes are replaced as it hands them over.)
  const real = Object.getOwnPropertyDescriptor(stageWatch, 'collect');
  let take: ((s: Record<string, () => void>) => void) | undefined;
  Object.defineProperty(stageWatch, 'collect', { configurable: true, get: () => take && ((s: Record<string, () => void>) => { const [a, b] = Object.keys(s); take!({ [a]: () => {}, [b]: () => { throw new Error('gone wrong'); } }); }), set: (f) => { take = f; } });
  try {
    const [r] = playRounds(['r10-a'], [placeSecret], 1, new Tally());
    expect(r.steps).toBe(0);
    expect(r.broken).toHaveLength(3);
    expect(r.broken.join('\n')).toMatch(/no step was played[^]*gone wrong/);
  } finally { delete (stageWatch as { collect?: unknown }).collect; if (real) Object.defineProperty(stageWatch, 'collect', real); }
  expect(() => playRounds(['r99'], [placeSecret], 1, new Tally())).toThrow(/no such round/);
  expect(() => playRounds(['R7a-999'], [placeSecret], 1, new Tally())).toThrow(/no such item/);
});

it('the command itself ends with a failure when it checked nothing', () => {
  const root = path.join(__dirname, '../../..'), run = (...a: string[]) => spawnSync(path.join(root, 'node_modules/.bin/tsx'), ['rules/scripts/invariants/corpus.ts', ...a], { cwd: root, encoding: 'utf8' });
  expect(run('stages', 'R12-039', '--only', 'the order of a library', '--deep').status).toBe(0);
  expect(run('stages', 'R12-039', '--only', 'no such check').status).not.toBe(0);
  const none = run('games', '--two', '0', '--four', '0');
  expect(none.status).toBe(1);
  expect(none.stderr).toMatch(/nothing was checked/);
});
