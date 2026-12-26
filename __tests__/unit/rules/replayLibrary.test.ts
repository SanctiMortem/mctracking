/**
 * The replay library: recorded games and scenes play again, step by step, to the identical table. Here every scene and
 * every third game, to keep the suite quick; all of them with `REPLAY=all` or `npx tsx rules/scripts/replay-library.ts`
 * (a minute), which is what to run after an engine change. When one parts
 * from its record, the message says where. Is the engine wrong? Fix it. Was a rule fixed? Then
 * `npx tsx rules/scripts/replay-library.ts accept "the rule and why"` writes it again and shows what changed
 * (docs/ENGINE_STABILITY.md).
 */
import fs from 'node:fs';
import path from 'node:path';

import { behaviourOfGame, files, LIBRARY, logOf, readCards, readFile, type Game } from '@/rules/scripts/replay/library';
import { unhurried } from '@/rules/scripts/replay/record';
import { replayLog } from '@/rules/scripts/solo-log/replay';

const cards = readCards();
const play = (g: Game) => unhurried(() => replayLog(logOf(g, cards), behaviourOfGame(g, cards))).differences;
const parts = (g: Game) => play(g).slice(0, 3).map((d) => `${g.head.name} (${g.head.about}), turn ${d.turn}, ${d.step}, line ${d.at + 2}: ${d.what}`);

const games = files().filter((f) => !f.startsWith('scenes'));
const some = process.env.REPLAY === 'all' ? games : games.filter((_, i) => i % 3 === 0);

describe('the replay library', () => {
  test.each(['scenes.jsonl.gz', ...some])('%s', (file) => {
    const all = readFile(file);
    expect(all.length).toBeGreaterThan(0);
    expect(all.flatMap(parts)).toEqual([]);
  });

  test('it holds whole games with two and with four seats, and scenes', () => {
    const kinds = new Set(files().map((f) => f.split(/[-.]/)[0]));
    expect([...kinds].sort()).toEqual(['four', 'scenes', 'two']);
  });

  test('a game that goes another way is noticed', () => {
    const [g] = readFile(files().find((f) => f.startsWith('two-'))!);
    // One pass is left out, half way.
    const from = Math.floor(g.entries.length / 2);
    const at = g.entries.findIndex((e, i) => i >= from && e.k === 'do' && (e.a as { kind: string }).kind === 'pass');
    expect(at).toBeGreaterThan(0);
    expect(play({ ...g, entries: g.entries.filter((_, i) => i !== at) }).length).toBeGreaterThan(0);
  });

  test('it stays small, and keeps no printed card text', () => {
    expect(files().concat('cards.json.gz').reduce((n, f) => n + fs.statSync(path.join(LIBRARY, f)).size, 0)).toBeLessThan(4_000_000);
    const long = Object.values(cards).filter((c) => [c.def.oracleText, ...(c.def.faces ?? []).map((f) => f.oracleText)].some((t) => (t ?? '').split(/\s+/).length > 40));
    expect(long.map((c) => c.def.name)).toEqual([]);
  });
});
