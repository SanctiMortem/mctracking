/**
 * See-and-use council: why a button is grey, or why the engine refused, in the player's language, with the card
 * named. The sentences are taken from the engine's own source, so a reworded one that loses its translation fails here.
 */
import { readFileSync } from 'fs';
import { join } from 'path';

import i18n from '@/constants/i18n';
import { actionWords, hintWords } from '@/components/table/actionWords';

afterEach(async () => { await i18n.changeLanguage('en'); });

const SAID: [string, string, string][] = [
  ['Old Temple: activate only once each turn (602.5b)', 'Old Temple: activate only once each turn', 'Old Temple: solo se activa una vez cada turno'],
  ['Room: Two: it is already tapped', 'Room: Two: it is already tapped', 'Room: Two: ya está girada'],
  ["Elf: Elf has summoning sickness, so it can't use {T} abilities yet (302.6)", "Elf: it came in this turn: it can't use {T} abilities yet", 'Elf: acaba de llegar: todavía no puede usar habilidades de {T}'],
  ['Wagon: those creatures have total power 2, crew needs 3 (702.122a)', 'Wagon: those creatures have total power 2, crew needs 3', 'Wagon: esas criaturas suman fuerza 2; crew necesita 3'],
  ['Ajani has already used a loyalty ability this turn (606.3)', 'Ajani has already used a loyalty ability this turn', 'Ajani ya usó una habilidad de lealtad este turno'],
  ['Wisp: nothing has 2 charge counters to remove', 'Wisp: nothing has 2 charge counters to remove', 'Wisp: nada tiene 2 contadores charge que quitar'],
  ['from your graveyard (Crucible)', 'from your graveyard (Crucible)', 'desde tu cementerio (Crucible)'],
];

it.each(SAID)('%s', async (engine, en, es) => {
  expect(hintWords(engine)).toBe(en);
  await i18n.changeLanguage('es');
  expect(hintWords(engine)).toBe(es);
});

it('an unknown sentence stays as the engine wrote it, without its rule number', async () => {
  await i18n.changeLanguage('es');
  expect(hintWords('Wisp: something nobody translated (100.1a)')).toBe('Wisp: something nobody translated');
  expect(actionWords('Add a missed trigger or ability…')).toBe('Añadir un disparo o habilidad que faltó…');
  expect(actionWords('Tap all 4')).toBe('Girar las 4');
});

it("every plain 'why not now' of the engine's timing check has words in Spanish", async () => {
  await i18n.changeLanguage('es');
  const src = readFileSync(join(__dirname, '../../../rules/engine/timing.ts'), 'utf8');
  const plain = [...src.matchAll(/(?:return|[?:]) '([A-Z][^'\n]{8,})'(?=;|\n| :)/g)].map((m) => m[1]);
  expect(plain.length).toBeGreaterThan(7);
  expect(plain.filter((s) => hintWords(s) === s.replace(/\s*\(\d{3}[^)]*\)/g, ''))).toEqual([]);
});
