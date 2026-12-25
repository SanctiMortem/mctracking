/** The question's sheet writes the engine's data in the player's language: its title and its answers (RulesPanel.tsx, askData.ts). */
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));

import { act, render, renderHook, screen } from '@testing-library/react-native';
import i18n from 'i18next';

import { QuestionPrompt } from '@/components/table/RulesPanel';
import type { CardDef, TableDeck } from '@/game';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import { buildCatalog } from '@/rules/engine/catalog';
import type { Question } from '@/rules/stack/resolve';

const FOREST: CardDef = { id: 'Forest', name: 'Forest', typeLine: 'Basic Land — Forest', oracleText: '({T}: Add {G}.)', imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null, manaCost: '', manaValue: 0 };

beforeAll(async () => { await i18n.init({ lng: 'en', resources: { en: { translation: en }, es: { translation: es } }, interpolation: { escapeValue: false } }); });

function show(question: Question) {
  const deck: TableDeck = { deckId: 'd', name: 'X', commanders: [], library: [{ def: FOREST, quantity: 40 }] };
  const h = renderHook(() => useRulesEngine(useGoldfish(deck, 'Ana'), buildCatalog([{ seat: 0, defs: [FOREST] }], {})));
  act(() => { h.result.current.game.dispatch({ type: 'keep', seat: 0 }); });
  const rules = h.result.current.rules!;
  const snap = { ...rules.snap, pending: { kind: 'resolve', seat: 0, text: question.text, ask: question.ask } as never, private: { '0': { question } } };
  render(<QuestionPrompt state={h.result.current.game.state} rules={{ ...rules, snap }} />);
}
const RIOT: Question = {
  kind: 'choose_option', seat: 0, text: 'Ana: riot (1 of 2) — Domri enters with a +1/+1 counter or with haste? (702.136a)', options: ['A +1/+1 counter', 'Haste'],
  ask: { key: 'riotOf', p: { k: 1, of: 2, card: 'Domri' } }, optionAsks: [{ key: 'opt.plusCounter' }, { key: 'opt.haste' }],
};

it('in Spanish: the title and each answer come from the data; in English they are the engine\'s own', async () => {
  await i18n.changeLanguage('es');
  try {
    show(RIOT);
    expect(screen.getByText('Riot (1 de 2): ¿Domri entra con un contador +1/+1 o con prisa?')).toBeTruthy();
    expect(screen.getByText('Un contador +1/+1')).toBeTruthy();
    expect(screen.getByText('Prisa (haste)')).toBeTruthy();
  } finally { await i18n.changeLanguage('en'); }
  show(RIOT);
  expect(screen.getByText('Riot (1 of 2) — Domri enters with a +1/+1 counter or with haste?')).toBeTruthy();
  expect(screen.getByText('Haste')).toBeTruthy();
});

it('a question with a key this phone does not know, or with none, is shown in English, never empty', async () => {
  await i18n.changeLanguage('es');
  try {
    show({ ...RIOT, text: 'Ana: something of tomorrow', ask: { key: 'tomorrow' }, optionAsks: [null, { key: 'opt.tomorrow' }], options: ['This', 'That'] });
    expect(screen.getByText('Something of tomorrow')).toBeTruthy();
    expect(screen.getByText('That')).toBeTruthy();
  } finally { await i18n.changeLanguage('en'); }
});
