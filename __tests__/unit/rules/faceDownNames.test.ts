/** A text names a card through `called` or `publicName` (708.2, 708.5): `objInfo(…).name` has nothing for a face-down one, and "it" or "a card" came out instead. */
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

it('no text of the engine takes a name from objInfo with a word to fall back on', () => {
  const root = join(__dirname, '../../../rules'), off: string[] = [];
  for (const dir of ['stack', 'engine']) for (const file of readdirSync(join(root, dir))) {
    if (!/\.ts$/.test(file)) continue;
    readFileSync(join(root, dir, file), 'utf8').split('\n').forEach((l, k) => { if (/objInfo\([^()]*(?:\([^()]*\))?[^()]*\)\??\.name\s*(?:\|\||\?\?)/.test(l) && !/^\s*(?:\*|\/\/)/.test(l)) off.push(`${dir}/${file}:${k + 1} ${l.trim().slice(0, 160)}`); });
  }
  expect(off).toEqual([]);
});
