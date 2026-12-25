/**
 * A button that can't work is off with its reason (See-and-use council, A2): the ability's costs and the spell's or
 * ability's targets are looked at before the pay sheet. Never stricter than the engine: whatever is off, it refuses.
 * Made-up cards.
 */
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

import { act } from '@testing-library/react-native';
import i18n from 'i18next';

import { hintWords } from '@/components/table/actionWords';
import { rowWords } from '@/components/table/focusActions';
import { apply } from '@/game';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import { cantDo } from '@/rules/engine/live';
import { LiveTable, type CardSpec } from '../rules/liveTable';
import { BEAR, def, game } from './countedManaTable';

beforeAll(async () => { await i18n.init({ lng: 'en', resources: { en: { translation: en }, es: { translation: es } }, interpolation: { escapeValue: false } }); });
afterEach(async () => { await i18n.changeLanguage('en'); });

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2']],
  Rod: ['Artifact', '{T}: Draw a card.'],
  Pyre: ['Enchantment', 'Sacrifice an artifact: You gain 1 life.'],
  Altar: ['Enchantment', 'Sacrifice a creature: You gain 1 life.'],
  Tome: ['Enchantment', 'Discard a card: You gain 1 life.'],
  Vault: ['Enchantment', 'Pay 50 life: Draw a card.'],
  Sage: ['Legendary Planeswalker — Sage', '+1: You gain 1 life.\n−3: Draw a card.'],
  Dart: ['Enchantment', '{0}: Destroy target planeswalker an opponent controls.'],
  Sling: ['Enchantment', '{0}: Sling deals 1 damage to target creature.'],
  Shatter: ['Instant', 'Destroy target artifact.', undefined, 1, '{G}'],
  Snipe: ['Instant', 'Destroy target planeswalker.', undefined, 1, '{G}'],
  Pair: ['Instant', 'Destroy two target artifacts.', undefined, 1, '{G}'],
  Maybe: ['Instant', 'Destroy up to one target planeswalker an opponent controls.', undefined, 1, '{G}'],
};

function scene() {
  const names = Object.keys(CARDS);
  const g = new LiveTable(CARDS, [[...names], ['Bear']]).put(0, 'Bear', 'Rod', 'Pyre', 'Altar', 'Tome', 'Vault', 'Sage', 'Dart', 'Sling').put(1, 'Bear');
  g.t = apply(g.t, { type: 'counter', seat: 0, iid: g.field('Sage')[0], kind: 'loyalty', delta: 2 });
  g.act({ kind: 'start' });
  return g;
}

it('off exactly where the engine would refuse, with what is missing', () => {
  const g = scene();
  g.t = apply(g.t, { type: 'tap', seat: 0, iids: [g.field('Rod')[0]], tapped: true } as never);
  const off: Record<string, string | null> = {};
  for (const iid of g.t.players[0].zones.battlefield) {
    const name = g.t.defs[g.t.cards[iid].defId].name;
    g.behaviourOf(g.t.cards[iid].defId)?.faces[0].abilities.forEach((a, index) => {
      if (a.kind !== 'activated') return;
      const why = off[`${name} ${index}`] = cantDo(g.t, g.behaviourOf, 0, iid, { kind: 'activate', index });
      const no = g.refusal({ kind: 'activate', seat: 0, iid, index, pay: { self: true } });
      if (why) expect([name, !!no]).toEqual([name, true]);
    });
  }
  for (const iid of g.t.players[0].zones.hand) {
    const name = g.t.defs[g.t.cards[iid].defId].name;
    if (!['Shatter', 'Snipe', 'Pair', 'Maybe'].includes(name)) continue;
    const why = off[name] = cantDo(g.t, g.behaviourOf, 0, iid, { kind: 'cast' });
    if (why) expect([name, !!g.refusal({ kind: 'cast', seat: 0, iid, pay: { self: true } })]).toEqual([name, true]);
  }
  expect(Object.entries(off).filter(([, why]) => why).map(([k]) => k).sort()).toEqual(['Dart 0', 'Pair', 'Rod 0', 'Sage 1', 'Vault 0'].sort());
  expect(off['Rod 0']).toMatch(/already tapped/);
  expect(off['Sage 1']).toMatch(/loyalty/);
  expect(off.Pair).toMatch(/needs 2 legal targets and there is only 1/);
});

it('with the artifact gone, what needs one is off too', () => {
  const g = scene();
  g.t = apply(g.t, { type: 'move', seat: 0, iids: g.field('Rod'), to: 'exile' });
  expect(cantDo(g.t, g.behaviourOf, 0, g.field('Pyre')[0], { kind: 'activate', index: 0 })).toMatch(/nothing to sacrifice/);
  expect(cantDo(g.t, g.behaviourOf, 0, g.hand('Shatter'), { kind: 'cast' })).toMatch(/no legal target/);
  expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Shatter'), pay: { self: true } })).toBeTruthy();
});

it("on the phone: the card's buttons say it, in English and Spanish, and a pile's Activate ×N too", async () => {
  const PEEKER = def('Peeker', 'Creature — Elf', '{T}: Draw a card.', ['1', '1'], '{G}');
  const SHATTER = def('Shatter', 'Instant', 'Destroy target artifact.', null, '{G}');
  const t = await game([PEEKER, SHATTER]);
  const [peeker] = t.onto('Peeker', BEAR.name);
  const shatter = t.take('Shatter');
  act(() => { t.g().dispatch({ type: 'move', seat: 0, iids: [shatter], to: 'hand' }); });
  const off = (iid: string, label: RegExp) => t.r().cardActions(iid).find((a) => label.test(a.label))!.disabled;
  expect(off(peeker, /^Activate|Draw/)).toMatch(/summoning sickness/);
  expect(hintWords(off(shatter, /^Cast$/))).toBe('no legal target');
  await i18n.changeLanguage('es');
  expect(hintWords(off(shatter, /^Cast$/))).toBe('no hay ningún objetivo legal');
  // A pile of identical tokens that came in this turn: none of them can.
  const token = { ...PEEKER, isToken: true };
  act(() => { t.g().dispatch({ type: 'token_create', seat: 0, def: token, count: 3 }); });
  // Greyed, it keeps its name, with the reason under it.
  const row = t.r().cardActions(peeker).find((a) => a.label === 'Activate')!;
  expect(rowWords(row)).toEqual({ label: expect.stringMatching(/Draw a card/), hint: expect.stringMatching(/acaba de llegar/) });
  const s = t.g().state;
  const pile = s.players[0].zones.battlefield.find((i) => s.cards[i].isToken)!;
  expect(off(pile, /^Activate ×N$/)).toMatch(/summoning sickness/);
  t.nextTurn();
  act(() => { const q = t.r().snap.private['0']?.question as { among: string[]; min: number } | undefined; if (q) t.r().act({ kind: 'answer', seat: 0, answer: q.among.slice(0, q.min) }); });
  expect(off(peeker, /^Activate|Draw/)).toBeUndefined();
  expect(off(pile, /^Activate ×N$/)).toBeUndefined();
});
