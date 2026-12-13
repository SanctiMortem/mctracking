/**
 * Labs "Gold shine", the halo on gold highlights (components/ui/GoldFinish useGoldHalo): only in Feathered,
 * softer than the buttons' glow, coloured by the theme, and one style object per theme (lists pay nothing).
 */
const ctx = { theme: null as unknown, goldShine: 'off' as string };
jest.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ctx }));
jest.mock('@/components/ui/ShineSweep', () => ({ ShineSweep: () => null }));

import { renderHook } from '@testing-library/react-native';
import { useGoldGlow, useGoldHalo } from '@/components/ui/GoldFinish';
import { dragonfireHoard, justiceOfTheLight } from '@/styles/themes';

describe.each([['Justice of the Light', justiceOfTheLight], ['Dragonfire Hoard', dragonfireHoard]])('%s', (_name, theme) => {
  beforeEach(() => { ctx.theme = theme; });

  it('Off and Moving band: nothing, exactly as before', () => {
    for (const mode of ['off', 'band']) {
      ctx.goldShine = mode;
      expect(renderHook(() => useGoldHalo('soft')).result.current).toEqual({});
    }
  });

  it('Feathered: a static glow in the theme\'s gold, softer than the buttons\' glow', () => {
    ctx.goldShine = 'feathered';
    const soft = renderHook(() => useGoldHalo('soft')).result.current;
    const faint = renderHook(() => useGoldHalo('faint')).result.current;
    const button = renderHook(() => useGoldGlow()).result.current;
    expect(soft.shadowColor).toBe(theme.colors.accent.primary);
    expect(Number(soft.shadowOpacity)).toBeLessThan(Number(button.shadowOpacity) * 0.7);
    expect(soft.shadowRadius!).toBeLessThan(button.shadowRadius!);
    expect(Number(faint.shadowOpacity)).toBeLessThan(Number(soft.shadowOpacity));
  });

  it('the same object for every row (no new style per render)', () => {
    ctx.goldShine = 'feathered';
    const a = renderHook(() => useGoldHalo('faint')).result.current;
    const b = renderHook(() => useGoldHalo('faint')).result.current;
    expect(a).toBe(b);
  });
});

it('a theme without shine: nothing', () => {
  ctx.goldShine = 'feathered';
  ctx.theme = { ...justiceOfTheLight, effects: {} };
  expect(renderHook(() => useGoldHalo('soft')).result.current).toEqual({});
});
