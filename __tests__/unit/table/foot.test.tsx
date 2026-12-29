/** The line over the table's foot (foot.tsx, the real one): it slides in from under the edge, except where the combat lane's words stood until then. */
jest.mock('react-native-reanimated', () => require('../../helpers/thumb').reanimatedMock());
import { renderHook } from '@testing-library/react-native';

const { useSlide } = jest.requireActual<typeof import('@/components/table/foot')>('@/components/table/foot');
const from = (up: boolean, there?: boolean) => (renderHook(() => useSlide(up, 50, there)).result.current as unknown as { transform: { translateY: number }[] }).transform[0].translateY;

it('comes up from under the edge; in the place of other words it is there from its first drawing', () => {
  expect(from(true)).toBe(50);
  expect(from(true, true)).toBe(0);
  // Nothing to say yet: it is not there, whatever stood before.
  expect(from(false, true)).toBe(50);
});
