/** Faults in the questions of the two decks added on 26 December 2026, found by staging their combinations (rules/scripts/audit/rounds/r10-b.ts). */
import i18n from 'i18next';

import { effectsEs } from '@/components/table/askSpanish';
import { askWords } from '@/components/table/askWords';
import type { Effect } from '@/rules/behaviour/types';
import { Stage } from '@/rules/scripts/audit/stage';
import en from '../../../locales/en.json';
import es from '../../../locales/es.json';

beforeAll(async () => { await i18n.init({ lng: 'en', resources: { en: { translation: en }, es: { translation: es } }, interpolation: { escapeValue: false } }); });
const spanish = async (f: () => void) => { await i18n.changeLanguage('es'); try { f(); } finally { await i18n.changeLanguage('en'); } };

it('a coin flip is asked in words, with nothing left to fill in', async () => {
  const ask = { key: 'flipCoin' as const, src: 'Mana Clash' };
  expect(askWords('You: Mana Clash — flip a coin', 'You', ask)).toBe('Mana Clash — flip a coin');
  await spanish(() => expect(askWords('You: Mana Clash — flip a coin', 'You', ask)).toBe('Mana Clash: lanza una moneda'));
});

it('no question carries its card twice: the card\'s name is put in front, never inside', () => {
  for (const l of [en, es]) expect(JSON.stringify(l.table.askq)).not.toContain('{{src}}');
});

it('whoever has to pay reads who may draw otherwise', () => {
  const quiet = jest.spyOn(console, 'log').mockImplementation(() => {});
  try {
    const s = new Stage('tax', [{ battlefield: ['Mystic Remora'], library: Array(9).fill('Forest') }, { battlefield: Array(8).fill('Swamp'), hand: ['Lab Rite'], library: Array(9).fill('Forest') }], { turn: 8 });
    s.to('next_turn'); s.to('main1');
    const asked: string[] = [];
    s.will(/pay/i, (q) => { asked.push(q.text); return false; }, 1);
    s.put('Lab Rite', 1); s.settle();
    expect(asked).toEqual(['Opp: Mystic Remora — pay {4}? If not: You may draw a card']);
  } finally { quiet.mockRestore(); }
});

it('damage that can\'t be prevented and a spell exiled afterwards are said in Spanish', async () => {
  const damage: Effect = { kind: 'damage', to: { quantifier: 'target', types: ['creature'] }, amount: 3, unpreventable: true };
  const cast: Effect = { kind: 'cast_free', who: 'you', optional: true, mode: 'cast', what: { quantifier: 'target', noun: 'card', types: ['instant'], zone: 'graveyard', controller: 'you' }, exileAfter: true };
  await spanish(() => {
    expect(effectsEs({ effects: [damage] })).toBe('hacer 3 de daño a la criatura objetivo (no se puede prevenir)');
    expect(effectsEs({ effects: [cast] })).toBe('puedes lanzar la carta de instantáneo objetivo de tu cementerio sin pagar su coste de maná (se exilia en vez de ir a un cementerio)');
  });
});
