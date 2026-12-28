/** The table's words are looked up once, and never kept past a change of language (words.ts). */
import i18n from 'i18next';

import { tw, twHas } from '@/components/table/words';
import en from '@/locales/en.json';
import es from '@/locales/es.json';

it('says the same as i18next, asks it once, and follows the language', async () => {
  // Before the app's words are set up: the English ones.
  expect(tw('common.cancel')).toBe(en.table.common.cancel);
  await i18n.init({ lng: 'en', fallbackLng: 'en', resources: { en: { translation: en }, es: { translation: es } }, interpolation: { escapeValue: false } });
  const asked = jest.spyOn(i18n, 't');
  for (let k = 0; k < 3; k++) {
    expect(tw('common.cancel')).toBe(en.table.common.cancel);
    expect(tw('label.toAct', { name: 'Ana' })).toBe(en.table.label.toAct.replace('{{name}}', 'Ana'));
    expect(tw('label.toAct', { name: 'Beto' })).toContain('Beto');
  }
  expect(asked).toHaveBeenCalledTimes(3);
  // A key with no words is said as it is, and known not to have any.
  expect([tw('no.such'), twHas('no.such'), twHas('common.cancel')]).toEqual(['no.such', false, true]);
  await i18n.changeLanguage('es');
  expect(tw('common.cancel')).toBe(es.table.common.cancel);
  expect(tw('label.toAct', { name: 'Ana' })).toBe(es.table.label.toAct.replace('{{name}}', 'Ana'));
  await i18n.changeLanguage('en');
  expect(tw('common.cancel')).toBe(en.table.common.cancel);
});
