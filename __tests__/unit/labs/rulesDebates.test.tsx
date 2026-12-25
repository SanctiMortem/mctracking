/** Rules debates on the match screen: verdict and rule number at a glance, the explanation on tap. */
jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(async () => null), setItemAsync: jest.fn(), deleteItemAsync: jest.fn() }));
jest.mock('@clerk/clerk-expo', () => ({ useAuth: () => ({ getToken: jest.fn() }) }));

jest.mock('react-i18next', () => {
  const en = require('@/locales/en.json');
  const t = (k: string, o: Record<string, unknown> = {}) => {
    const at = (key: string) => key.split('.').reduce<any>((v, p) => v?.[p], en);
    const s = at(k) ?? at(`${k}_${o.count === 1 ? 'one' : 'other'}`);
    return typeof s === 'string' ? s.replace(/\{\{(\w+)\}\}/g, (_m, n) => String(o[n])) : k;
  };
  return { useTranslation: () => ({ t, i18n: { language: 'en' } }) };
});

import { fireEvent, render, screen } from '@testing-library/react-native';

import { RulesDebates } from '@/components/labs/RulesDebates';
import en from '@/locales/en.json';
import es from '@/locales/es.json';

const ruling = { verdict: 'table_wrong', should: 'Prossh stays.', explanation: 'Hexproof made it illegal.', rules: ['608.2b', '702.11b'], cards: ['Path to Exile'], confidence: 0.9, edition: '2026-11-06' };
const show = (r: unknown, canReview = true) => {
  const review = { busy: false, checkRules: jest.fn() };
  const narration: any = { can_review: canReview, debates: [{ id: '0', question: 'Is Prossh safe?', argued: 'Gabo: yes', outcome: 'Prossh is exiled', ruling: r }] };
  render(<RulesDebates narration={narration} review={review} />);
  return review;
};

it('collapsed: what the table agreed, the verdict and one rule; expanded: the rest', () => {
  show(ruling);
  expect(screen.getByText(/Prossh is exiled/)).toBeTruthy();
  expect(screen.getByText(/The table was wrong.*608\.2b/)).toBeTruthy();
  expect(screen.queryByText(/Hexproof made it illegal/)).toBeNull();
  expect(screen.queryByText('Check with the rules')).toBeNull();
  fireEvent.press(screen.getByText('Is Prossh safe?'));
  for (const t of [/Gabo: yes/, /Prossh stays/, /Hexproof made it illegal/, /608\.2b, 702\.11b.*Path to Exile.*2026-11-06/]) expect(screen.getByText(t)).toBeTruthy();
});

it('unconfirmed says so without a rule, and a player can check again; a viewer cannot', () => {
  const review = show({ ...ruling, verdict: 'unconfirmed', rules: [] });
  expect(screen.getByText(/Could not confirm with the rules/)).toBeTruthy();
  fireEvent.press(screen.getByText('Check with the rules'));
  expect(review.checkRules).toHaveBeenCalled();
  screen.unmount();
  show(undefined, false);
  expect(screen.queryByText('Check with the rules')).toBeNull();
});

it('both languages have every string', () => {
  const keys = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? keys(v).map((x) => `${k}.${x}`) : [k]));
  expect(keys(es.rulesCheck)).toEqual(keys(en.rulesCheck));
});
