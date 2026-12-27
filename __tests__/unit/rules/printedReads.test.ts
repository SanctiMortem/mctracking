/**
 * Guard: every place in the engine that reads the printed card stands in rules/scripts/invariants/printedReads.allow.json
 * with the reason why that is right. What an object is on the battlefield or the stack comes from the readers that know
 * its layers, copy, face and half.
 */
import * as fs from 'node:fs';
import { ALLOW_PATH, printedDiff, printedReads, type AllowFile } from '../../../rules/scripts/invariants/printedReads';

jest.setTimeout(60000);

describe('one source of characteristics', () => {
  const allow = JSON.parse(fs.readFileSync(ALLOW_PATH, 'utf8')) as AllowFile;
  const { fresh, stale } = printedDiff(printedReads(), allow);
  it('no new read of the printed card', () => {
    const lines = fresh.map((r) => `${r.file}:${r.line} in ${r.fn}: ${r.expr}`);
    expect(lines.length ? `These read the printed card, not what the object is now. On the battlefield use charsFor or publicName, for a spell castPart or spellAsCast, for a card's own part cardFront; for a permanent's abilities abilitiesNow or recordNow, for its statics liveStatics, for a spell's abilities spellAbilities. If the printed card is right there, add it to rules/scripts/invariants/printedReads.allow.json with the reason:\n${lines.join('\n')}` : '').toBe('');
  });
  it('no entry whose read is gone', () => {
    expect(stale.length ? `These entries of rules/scripts/invariants/printedReads.allow.json no longer match any read (moved to another function, changed or removed): delete or correct them:\n${stale.join('\n')}` : '').toBe('');
  });
  it('a card\'s printed mana value is read in one place: some card data lacks the number, and that place works it out from the cost', () => {
    const raw = printedReads().filter((r) => r.kind === 'field' && /\.manaValue$/.test(r.expr)).map((r) => `${r.file} ${r.fn}`);
    expect([...new Set(raw)]).toEqual(['rules/engine/halves.ts defManaValue']);
  });
  it('every entry says why', () => {
    expect(Object.values(allow).flat().filter((a) => !a.why.trim())).toEqual([]);
  });
  it('a read nobody gave a reason for, and one that is gone, are told', () => {
    const read = { file: 'a.ts', line: 1, fn: 'f', kind: 'def' as const, expr: 'defs[c.defId]' };
    expect(printedDiff([read, read], { 'a.ts': [{ fn: 'f', kind: 'def', expr: read.expr, why: 'x' }] }).fresh).toHaveLength(1);
    expect(printedDiff([], { 'a.ts': [{ fn: 'f', kind: 'def', expr: read.expr, why: 'x' }] }).stale).toHaveLength(1);
  });
});
