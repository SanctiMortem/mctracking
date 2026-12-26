/**
 * Every seam scene (docs/ENGINE_SEAMS.md, rules/scripts/seams/): what the rules say comes out, comes out. One test a file of scenes.
 * A scene alone: npx tsx rules/scripts/seams/suite.ts --show S-CZ-04
 */
import fs from 'node:fs';
import path from 'node:path';
import { load, playScene } from '../../../rules/scripts/seams/suite';

jest.setTimeout(170000);
const files = fs.readdirSync(path.join(__dirname, '../../../rules/scripts/seams/scenes')).filter((f) => f.endsWith('.ts')).map((f) => f.replace('.ts', ''));
it.each(files)('%s', (f) => {
  const off = load([f]).map(playScene).filter((r) => r.bad.length || r.trouble.length).map((r) => ({ id: r.id, bad: r.bad, trouble: r.trouble }));
  expect(off).toEqual([]);
});
