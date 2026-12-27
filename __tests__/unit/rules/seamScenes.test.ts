/**
 * Every seam scene (docs/ENGINE_SEAMS.md, rules/scripts/seams/): what the rules say comes out, comes out. One test a file of scenes.
 * A scene alone: npx tsx rules/scripts/seams/suite.ts --show S-CZ-04
 */
import fs from 'node:fs';
import path from 'node:path';
import { UNCOVERED } from '../../../rules/scripts/seams/uncovered';
import { load, playScene } from '../../../rules/scripts/seams/suite';

jest.setTimeout(170000);
const files = fs.readdirSync(path.join(__dirname, '../../../rules/scripts/seams/scenes')).filter((f) => f.endsWith('.ts')).map((f) => f.replace('.ts', ''));
it.each(files)('%s', (f) => {
  const off = load([f]).map(playScene).flatMap((r): object[] => {
    const bad = r.bad.length > 0 || r.trouble.length > 0;
    return bad === r.id in UNCOVERED ? [] : bad ? [{ id: r.id, bad: r.bad, trouble: r.trouble }] : [{ id: r.id, now: 'comes out as expected: take it off uncovered.ts' }];
  });
  expect(off).toEqual([]);
});
