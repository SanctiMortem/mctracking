/**
 * The phone's screen, really this big: React Native's own useWindowDimensions hears of it, as when a tablet is turned.
 * (A mocked useWindowDimensions calls no hooks. Given back while a table is still drawn, that table's next drawing calls
 * two more than its last: "a change in the order of Hooks", which the app cannot do.)
 */
import { act } from '@testing-library/react-native';
import { Dimensions } from 'react-native';

const FIRST = { window: Dimensions.get('window'), screen: Dimensions.get('screen') };
export function screenSize(width: number, height: number) {
  const d = { width, height, scale: 2, fontScale: 1 };
  act(() => { Dimensions.set({ window: d, screen: d }); });
}
/** For afterEach. */
export const firstSize = () => act(() => { Dimensions.set(FIRST); });
