/** The gate script (rules/scripts/gates.sh) fails when a gate looked at nothing: a test run that matches no test is no pass. */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

jest.setTimeout(120000);
const root = path.join(__dirname, '../../..'), out = fs.mkdtempSync(path.join(os.tmpdir(), 'gates-'));
afterAll(() => fs.rmSync(out, { recursive: true, force: true }));
const run = (gates: string[], env: Record<string, string>) => spawnSync('bash', ['rules/scripts/gates.sh', out, ...gates], { cwd: root, encoding: 'utf8', env: { ...process.env, ...env } });

it('a run of no tests fails, and so does a gate there is none of', () => {
  const none = run(['jest'], { JEST: 'no/such/test', JEST_ARGS: '--passWithNoTests' });
  expect(none.stdout).toMatch(/GATE jest: FAILED, it looked at 0/);
  expect(none.status).toBe(1);
  expect(run(['jset'], {}).status).toBe(1);
});
it('a run of some says how many', () => {
  const some = run(['jest'], { JEST: 'unit/rules/noteEnds' });
  expect(some.stdout).toMatch(/GATE jest: ok, \d+ tests passed/);
  expect(some.status).toBe(0);
});
