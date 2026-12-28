/** A yes or no the fingers read on the UI thread. (Its own file: the tests that stand in for reanimated themselves get a plain object, jest.setup.js.) */
import { type SharedValue, useSharedValue } from 'react-native-reanimated';

export type FingerFlag = SharedValue<boolean>;
export const useFingerFlag = (on: boolean): FingerFlag => useSharedValue(on);
