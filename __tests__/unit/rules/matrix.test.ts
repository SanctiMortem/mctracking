/**
 * The matrix (docs/ENGINE_SEAMS.md): every kind of effect, trigger, static and replacement of the record schema, on objects in each
 * state. A cell of KNOWN is a fault still open, with its reason; it fails here as soon as it passes, so the list stays honest.
 */
import fs from 'node:fs';
import path from 'node:path';
import { allCells } from '../../../rules/scripts/matrix/cells';
import { OBJECT_ROWS, PLAYER_ROWS } from '../../../rules/scripts/matrix/effects';
import { DEEDS, EFFECTS_NOT_HERE, SPELL_DEEDS, YARD_DEEDS } from '../../../rules/scripts/matrix/whole';
import { NOT_HERE, SOURCE_ROWS } from '../../../rules/scripts/matrix/sources';

jest.setTimeout(240000);
beforeAll(() => { jest.spyOn(console, 'log').mockImplementation(() => {}); });
afterAll(() => { jest.restoreAllMocks(); });

const KNOWN: Record<string, string> = {};
const cells = allCells(), groups = [...new Set(cells.map((c) => `${c.group}/${c.row}`))], N = 12;
describe.each(Array.from({ length: N }, (_, i) => i))('part %i', (k) => {
  it('every cell comes out as the rules say', () => {
    const mine = new Set(groups.filter((_, i) => i % N === k)), off: string[] = [];
    for (const c of cells) if (mine.has(`${c.group}/${c.row}`)) {
      const got = c.play(), bad = !got.na && got.off.length > 0;
      if (bad !== c.id in KNOWN) off.push(bad ? `${c.id}: ${got.off.join('; ')}` : `${c.id} passes now: take it off the list`);
    }
    expect(off).toEqual([]);
  });
});

const types = fs.readFileSync(path.join(__dirname, '../../../rules/behaviour/types.ts'), 'utf8');
const between = (a: string, b: string) => { const i = types.indexOf(a); return types.slice(i, types.indexOf(b, i + a.length)); };
/** The words after `key:` at the head of each variant of a union. */
const heads = (text: string, key: string) => [...new Set(text.split(/\n  \| /).slice(1).flatMap((v) => [...(v.match(new RegExp(`${key}:\\s*((?:\\|?\\s*'[a-z_]+'\\s*)+)`))?.[1] ?? '').matchAll(/'([a-z_]+)'/g)].map((m) => m[1])))];
it('every kind of effect in the schema has a row, or a reason not to', () => {
  const here = new Set([...OBJECT_ROWS, ...PLAYER_ROWS, ...DEEDS, ...SPELL_DEEDS, ...YARD_DEEDS].map((r) => r.kind)), kinds = heads(between('export type Effect =', '/** Game events a triggered'), 'kind');
  expect(kinds.length).toBeGreaterThan(80);
  expect(kinds.filter((k) => !here.has(k) && !EFFECTS_NOT_HERE[k])).toEqual([]);
});
it.each([['trigger', 'export type TriggerEvent', 'on'], ['static', 'export type StaticEffect', 'kind'], ['replacement', 'export type ReplacementEffect', 'kind']])('every %s of the schema has a row, or a reason not to', (group, from, key) => {
  const here = new Set(SOURCE_ROWS.filter((r) => r.group === group).map((r) => r.kind)), kinds = heads(between(from, '\nexport '), key);
  expect(kinds.length).toBeGreaterThan(8);
  expect(kinds.filter((k) => !here.has(k) && !NOT_HERE[`${group}/${k}`])).toEqual([]);
});
