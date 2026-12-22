/**
 * Engine notes kept on a card (`CardInstance.chosen`) leaked as nonsense chips (audit H-09): "1 · chosen
 * bestowed", "4 · chosen foretoldTurn", "· chose 4" in the card menu's title. Every key the engine writes now
 * has words or is kept off the card; this test reads the engine's source for every `choose` key it writes
 * and fails on one the table doesn't know.
 */
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

import { apply, createTable, type CardDef, type TableEvent, type TableState } from '@/game';
import { chosenKeyShown, chosenSubtitle, permanentStatus } from '@/components/table/playerStatus';

const ROOT = join(__dirname, '../../..');
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === 'scripts' || f === 'data' ? [] : files(p);
    return /\.tsx?$/.test(f) ? [p] : [];
  });
}

it('every chosen key the engine writes is mapped to words (or kept off the card)', () => {
  const keys = new Set<string>();
  for (const f of [...files(join(ROOT, 'rules')), ...files(join(ROOT, 'game'))]) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/type: 'choose',[^}]*?key: '([A-Za-z_]+)'/g)) keys.add(m[1]);
    for (const m of src.matchAll(/type: 'choose',[^}]*?key: `([a-z]+)\$\{/g)) keys.add(`${m[1]}0`);
  }
  // Keys built with a function (power-up, exhaust) and the "as it enters, choose …" kinds.
  for (const k of ['powerup:0:1', 'exhaust:0:2', 'color', 'creature_type', 'card_type', 'name', 'basic_land_type', 'number', 'option', 'player', 'opponent', 'players']) keys.add(k);
  expect(keys.size).toBeGreaterThan(15);
  expect([...keys].filter((k) => !chosenKeyShown(k))).toEqual([]);
});

const d = (name: string): CardDef => ({ id: name, name, typeLine: 'Creature — Spirit', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [] });

function withNotes(chosen: Record<string, string>): { s: TableState; iid: string } {
  let s = createTable([{ name: 'Gabo', deck: { deckId: 'a', name: 'a', commanders: [], library: [{ def: d('Wisp'), quantity: 2 }] } }, { name: 'Ana', deck: { deckId: 'b', name: 'b', commanders: [], library: [{ def: d('Wisp'), quantity: 2 }] } }]);
  s = { ...s, turn: 6 };
  const iid = s.players[0].zones.library[0];
  s = apply(s, { type: 'move', seat: 0, iids: [iid], to: 'battlefield' });
  for (const [key, value] of Object.entries(chosen)) s = apply(s, { type: 'choose', seat: 0, iid, key, value } as TableEvent);
  return { s, iid };
}

it('bestowed, foretold, cast by, prepared, exhaust: in words, never "chosen <key>"', () => {
  const { s, iid } = withNotes({ bestowed: '1', foretoldTurn: '4', castBy: '1', prepared: '1', 'exhaust:0:2': '1', exertedBy: '0', 'powerup:0:1': '1' });
  const chips = permanentStatus(s, iid, 0);
  const text = JSON.stringify(chips);
  expect(text).not.toMatch(/chosen (bestowed|foretoldTurn|castBy|prepared|exertedBy|exhaust|powerup)/);
  expect(chips.map((c) => c.name)).toEqual(expect.arrayContaining(['Bestowed', 'Foretold on turn 4', 'Cast by Ana', 'Prepared', 'Exhaust ability used', 'Power-up used']));
  expect(chips.find((c) => c.name === 'Foretold on turn 4')?.source).toBe('may be cast for its foretell cost');
  // The card menu's title: no " · chose 4" or " · chose 1".
  expect(chosenSubtitle(s, s.cards[iid])).toBe(' · bestowed · prepared');
});

it('real choices still read as before', () => {
  const { s, iid } = withNotes({ creature_type: 'Elf', player: '1', level: '2' });
  expect(permanentStatus(s, iid, 0).map((c) => `${c.name} · ${c.source}`)).toEqual(expect.arrayContaining(['Elf · chosen type', 'Ana · chosen player', 'Level 2 · its Class level']));
  expect(chosenSubtitle(s, s.cards[iid])).toBe(' · chose Elf · chose Ana · level 2');
});
