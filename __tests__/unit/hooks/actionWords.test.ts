/** UX council 2026-12-24: action labels are ids; only what is drawn changes with the language. */
import i18n from 'i18next';

import en from '@/locales/en.json';
import es from '@/locales/es.json';
import { actionWords, hintWords } from '@/components/table/actionWords';
import { buttonLabel, mainEngineAction } from '@/components/table/focusActions';
import { badgeScale } from '@/components/table/badgeScale';

const row = (label: string, disabled?: string) => ({ label, disabled, onPress: () => {} });

afterAll(() => i18n.changeLanguage('en'));

it('in Spanish a two-sided land keeps its Play button (UX-12), in Spanish words', async () => {
  await i18n.init({ lng: 'es', fallbackLng: 'en', resources: { en: { translation: en }, es: { translation: es } } });
  const main = mainEngineAction([row('Play as land: Brightclimb Pathway'), row('Play as land: Grimclimb Pathway')]);
  expect(main?.label).toBe('Play as land: Brightclimb Pathway');
  expect(buttonLabel(main!)).toBe('Jugar como tierra: Brightclimb Pathway');
  expect(actionWords('Cast')).toBe('Lanzar');
  expect(actionWords('Cast · Dash {1}{R}')).toBe('Lanzar · Dash {1}{R}');
  expect(actionWords('Cast Turntimber Symbiosis')).toBe('Lanzar Turntimber Symbiosis');
  expect(hintWords('Only in a main phase (307.1)')).toBe('Solo en una fase principal');
  await i18n.changeLanguage('en');
});

it('a reason keeps its words and loses its rule number; words it does not know stay', () => {
  expect(hintWords('Squee has split second: no spells or abilities until it resolves (702.61a)')).toBe('Squee has split second: no spells or abilities until it resolves');
  expect(actionWords('Something new')).toBe('Something new');
});

it('badges grow in steps as the table is zoomed out', () => {
  expect([1.2, 0.85, 0.7, 0.4, 0].map(badgeScale)).toEqual([1, 1, 1.5, 2, 1]);
});
