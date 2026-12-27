/** "This much mana": up to 4 of a symbol as icons, 5 or more as one icon and "×N"; the Mana sheet's rows draw it. */
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import type { FloatSource, RulesControls } from '@/hooks/useRulesEngine';
import type { TableState } from '@/game';
import { optionWords } from '@/components/table/askData';
import { groupSymbols, manaAmountText, manaAmountWords, manaRuns } from '@/components/table/manaAmount';
import { CostPips, PoolPips } from '@/components/table/ManaPips';
import { ManaSheet } from '@/components/table/RulesPanel';
import i18n from '@/constants/i18n';

jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));

beforeEach(async () => { await i18n.changeLanguage('en'); });

describe('grouping', () => {
  it.each([
    [0, ''], [1, '{G}'], [4, '{G}{G}{G}{G}'], [5, '{G}×5'], [12, '{G}×12'],
  ])('%i green', (n, text) => { expect(manaAmountText({ G: n })).toBe(text); });

  it('mixed: by symbol, WUBRG, then colourless, then any colour; each run on its own count', () => {
    expect(manaRuns({ any: 1, C: 5, G: 12, W: 2 })).toEqual([
      { k: 'W', n: 2, grouped: false }, { k: 'G', n: 12, grouped: true }, { k: 'C', n: 5, grouped: true }, { k: 'any', n: 1, grouped: false },
    ]);
    expect(manaAmountText({ any: 1, C: 5, G: 12, W: 2 })).toBe('{W}{W} {G}×12 {C}×5 ✶');
    expect(manaRuns(undefined)).toEqual([]);
  });

  it('symbols written out: long runs are counted, generic mana is a number already', () => {
    expect(groupSymbols('{G}{G}{G}{G}')).toBe('{G}{G}{G}{G}');
    expect(groupSymbols('{R}{R}{G}{G}{G}{G}{G}{C}')).toBe('{R}{R}{G}×5 {C}');
    expect(groupSymbols('{12}{G}')).toBe('{12}{G}');
    expect(optionWords('{G}{G}{G}{G}{G}{G}')).toBe('{G}×6');
  });

  it('is said naturally, in both languages', async () => {
    expect(manaAmountWords({ G: 12 })).toBe('12 green mana');
    expect(manaAmountWords({ W: 1, any: 5 })).toBe('1 white mana, 5 mana of any colour');
    await i18n.changeLanguage('es');
    expect(manaAmountWords({ W: 1, G: 12 })).toBe('1 maná blanco, 12 manás verdes');
  });
});

describe('drawn', () => {
  it('four are four icons, five are one and the count', () => {
    const ui = render(<PoolPips pool={{ G: 4 }} />);
    expect(screen.getAllByLabelText('green')).toHaveLength(4);
    ui.rerender(<PoolPips pool={{ G: 5 }} />);
    expect(screen.getAllByLabelText('green')).toHaveLength(1);
    expect(screen.getByText('×5')).toBeTruthy();
  });

  it('a printed cost stays as printed', () => {
    render(<CostPips cost="{2}{G}{G}{G}{G}{G}" />);
    expect(screen.getAllByLabelText('green')).toHaveLength(5);
    expect(screen.queryByText('×5')).toBeNull();
  });
});

describe('the Mana sheet', () => {
  const src = (name: string, makes: FloatSource['makes'], more: Partial<FloatSource> = {}): FloatSource =>
    ({ key: name, iids: [name], index: 0, face: 0, name, label: '{T}: Add mana.', makes, section: 'Creatures', ...more });
  const LONG = 'Asmoranomardicadaistinaculdacar, Keeper of a Long Name';
  const sick = `${LONG} has summoning sickness: it can't use {T} abilities yet (302.6)`;
  const floatMana = jest.fn();
  const sheet = (...rows: FloatSource[]) => {
    const state = { players: [{ seat: 0, name: 'You', zones: { battlefield: [] } }], cards: {}, defs: {} } as unknown as TableState;
    const rules = { manaSheet: true, openManaSheet: () => {}, floatSources: () => rows, floatMana, snap: { overlay: {}, stack: { items: [] } }, catalog: null } as unknown as RulesControls;
    render(<ManaSheet state={state} rules={rules} />);
  };

  it('twelve of a colour are one icon and the count; the tap floats that source', () => {
    const priest = src('Priest of Titania', { G: 12 });
    sheet(priest);
    const row = screen.getByLabelText('Priest of Titania · 12 green mana');
    expect(within(row).getAllByLabelText('green')).toHaveLength(1);
    expect(within(row).getByText('×12')).toBeTruthy();
    expect(within(row).getByText('Priest of Titania')).toBeTruthy();
    fireEvent.press(row);
    expect(floatMana).toHaveBeenCalledWith(priest, undefined);
  });

  it('one mana and "1 of one colour" stay as they were', () => {
    sheet(src('Fyndhorn Elves', { G: 1 }), src('Birds of Paradise', { any: 1 }, { options: ['W', 'U', 'B', 'R', 'G'] }));
    expect(screen.getByLabelText('Fyndhorn Elves · {G}')).toBeTruthy();
    const birds = screen.getByLabelText('Birds of Paradise · 1 of one colour');
    expect(within(birds).getAllByLabelText('any colour')).toHaveLength(1);
  });

  it('the row wraps before its words are squeezed', () => {
    sheet(src(LONG, { W: 4, U: 4, G: 12 }, { disabled: sick }));
    const row = screen.getByLabelText(new RegExp(`^${LONG} · 4 white mana, 4 blue mana, 12 green mana: `));
    expect(StyleSheet.flatten(row.props.style)).toMatchObject({ flexWrap: 'wrap' });
    let at: ReturnType<typeof screen.getByText> | null = within(row).getByText(LONG);
    while (at && StyleSheet.flatten(at.props.style)?.flexBasis === undefined) at = at.parent;
    const words = StyleSheet.flatten(at?.props.style);
    expect(words).toMatchObject({ flexGrow: 1, flexShrink: 1 });
    expect(words.flexBasis).toBeGreaterThanOrEqual(150);
    expect(StyleSheet.flatten(within(row).getByTestId('mana-amount').props.style)).toMatchObject({ flexWrap: 'wrap', flexShrink: 1 });
  });
});
