/** What the phone shows of the Ring, Cases and harness (701.54, 702.169, 701.64): the chips and the words behind them. */
import i18n from 'i18next';

import { permanentStatus, playerBadges } from '@/components/table/playerStatus';
import { table, type CardSpec } from '../rules/liveZonesKit';
import en from '../../../locales/en.json';
import es from '../../../locales/es.json';

beforeAll(async () => { await i18n.init({ lng: 'en', resources: { en: { translation: en }, es: { translation: es } }, interpolation: { escapeValue: false } }); });

it('the Ring: how many times, who bears it and what it does by now, for every seat; the bearer says so', async () => {
  const CARDS: Record<string, CardSpec> = { Raider: ['Creature — Goblin', '', ['2', '2'], 2] };
  const g = table(CARDS, [['Raider'], []], {});
  g.put(0, 'Raider');
  g.act({ kind: 'start' });
  const iid = g.field('Raider')[0];
  g.act({ kind: 'manual', seat: 0, events: [{ type: 'choose', seat: 0, iid, key: 'ringBearer', value: 'yes' }] });
  const state = { ...g.t, rules: { ...g.snap, overlay: { ...g.snap.overlay, ringTempted: { '0': 2 } } } } as typeof g.t;
  const badge = playerBadges(state, 0).find((b) => b.key === 'ring')!;
  expect(badge.chip).toBe('💍 2');
  expect(badge.line).toBe("The Ring has tempted them 2 times · Ring-bearer: Raider · legendary, and creatures with more power can't block it · when it attacks: draw, then discard");
  expect(playerBadges(state, 1).find((b) => b.key === 'ring')).toBeUndefined();
  expect(JSON.stringify(permanentStatus(state, iid))).toContain('Ring-bearer');
  await i18n.changeLanguage('es');
  expect(playerBadges(state, 0).find((b) => b.key === 'ring')!.line).toMatch(/^El Anillo le ha tentado 2 veces · Portador: Raider/);
  await i18n.changeLanguage('en');
});

it('a solved Case and a harnessed permanent say so', () => {
  const g = table({ File: ['Enchantment — Case', '', undefined, 2] } as Record<string, CardSpec>, [['File'], []], {});
  g.put(0, 'File');
  g.act({ kind: 'start' });
  const iid = g.field('File')[0];
  for (const key of ['solved', 'harnessed']) g.act({ kind: 'manual', seat: 0, events: [{ type: 'choose', seat: 0, iid, key, value: '1' }] });
  expect(JSON.stringify(permanentStatus(g.t, iid))).toMatch(/Solved.*Harnessed/);
});
