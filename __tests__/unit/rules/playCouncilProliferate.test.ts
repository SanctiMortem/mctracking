/** PC-63: the proliferate question is words for a player: no seat ids ("players are p0, p1"). */
import fs from 'node:fs';
import path from 'node:path';

it('PC-63: no question of the keyword actions names players by seat id', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../../rules/engine/keywordActions.ts'), 'utf8');
  const asked = src.split('\n').filter((l) => /h\.ask\(/.test(l) && /text:/.test(l));
  expect(asked.length).toBeGreaterThan(3);
  for (const l of asked) expect(l).not.toMatch(/\bp0\b|\bp1\b/);
});
