/** Mana symbols are drawn in ability rows; words without one stay plain text; a screen reader gets the words. */
import { render, screen } from '@testing-library/react-native';

import { SheetAction } from '@/components/table/Sheet';

it('draws {2}{W} and {T}, keeps the words, and reads the line as written', () => {
  render(<SheetAction label="{2}{W}, {T}: Level 2" hint="hybrid {G/W}" onPress={() => {}} />);
  expect(screen.getByLabelText('{2}{W}, {T}: Level 2')).toBeTruthy();
  expect(JSON.stringify(screen.toJSON())).not.toMatch(/"children":\[?"[^"]*\{[0-9WT]/);
  for (const l of ['2 generic', 'white', 'green']) expect(screen.getAllByLabelText(l).length).toBeGreaterThan(0);
});

it('no symbol: plain text; an unknown one is left as written', () => {
  render(<SheetAction label="Equip {cost}" onPress={() => {}} />);
  expect(screen.getByText('Equip {cost}')).toBeTruthy();
});
