/**
 * Plain stand-ins for the native modules under the table, for the stopwatch (table-bench.tsx): they draw host elements
 * and hold shared values, nothing else. What React Native itself does per view is therefore not in the numbers.
 */
import { createElement, Fragment, type ReactNode, useRef } from 'react';

type P = Record<string, unknown> & { children?: ReactNode };
const host = (name: string) => function Host({ children, ...p }: P) { return createElement(name, p, children); };
const pass = ({ children }: P) => createElement(Fragment, null, children);
const nothing = () => {};

export const View = host('View'), Text = host('Text'), ScrollView = host('ScrollView'), Image = Object.assign(host('Image'), { prefetch: async () => true, getSizeWithHeaders: async () => ({}) });
export const TextInput = host('TextInput'), Switch = host('Switch'), ActivityIndicator = host('ActivityIndicator'), KeyboardAvoidingView = host('KeyboardAvoidingView');
export const FlatList = ({ data, renderItem, keyExtractor }: { data?: unknown[]; renderItem: (x: { item: unknown; index: number }) => ReactNode; keyExtractor?: (x: unknown, i: number) => string }) => createElement(View, null, (data ?? []).slice(0, 10).map((item, index) => createElement(Fragment, { key: keyExtractor?.(item, index) ?? index }, renderItem({ item, index }))));
export const Modal = ({ visible = true, children, ...p }: P & { visible?: boolean }) => (visible ? createElement('Modal', p, children) : null);
/** (By testID, so that the bench can press them.) */
export const pressables = new Map<string, () => void>();
export function Pressable({ children, style, onPress, testID, accessibilityLabel, ...p }: P & { style?: unknown; onPress?: () => void; testID?: string; accessibilityLabel?: string }) {
  for (const k of [testID, accessibilityLabel]) if (k && onPress) pressables.set(k, onPress);
  return createElement('Pressable', { ...p, testID, accessibilityLabel, onPress, style: typeof style === 'function' ? (style as (s: object) => unknown)({ pressed: false }) : style }, typeof children === 'function' ? (children as (s: object) => ReactNode)({ pressed: false }) : children);
}
export const StyleSheet = { create: <T,>(s: T) => s, flatten: (s: unknown): object => (Array.isArray(s) ? Object.assign({}, ...s.map((x) => StyleSheet.flatten(x))) : (s as object) || {}), hairlineWidth: 0.5, absoluteFill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }, absoluteFillObject: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } };
export const Platform = { OS: 'ios', select: (o: Record<string, unknown>) => o.ios ?? o.default };
export const useWindowDimensions = () => ({ width: 390, height: 844, scale: 3, fontScale: 1 });
export const PixelRatio = { get: () => 3, getFontScale: () => 1, roundToNearestPixel: (n: number) => Math.round(n * 3) / 3 };
export const Dimensions = { get: useWindowDimensions, addEventListener: () => ({ remove: nothing }) };
export const AppState = { currentState: 'active', addEventListener: () => ({ remove: nothing }) };
export const AccessibilityInfo = { isScreenReaderEnabled: async () => false, isReduceMotionEnabled: async () => false, addEventListener: () => ({ remove: nothing }), announceForAccessibility: nothing };
export const Share = { share: async () => ({}) }, Vibration = { vibrate: nothing }, Alert = { alert: nothing }, Linking = { openURL: async () => {} }, Keyboard = { dismiss: nothing, addListener: () => ({ remove: nothing }) }, UIManager = {}, LayoutAnimation = { configureNext: nothing, Presets: {} };
class Value { value: number; constructor(v: number) { this.value = v; } setValue(v: number) { this.value = v; } stopAnimation() {} interpolate() { return 0; } addListener() { return ''; } removeListener() {} }
const run = { start: (f?: (r: object) => void) => { void f; }, stop: nothing, reset: nothing };
const easing = new Proxy({}, { get: () => () => (x: number) => x });
export const Easing = easing;
export const ReduceMotion = { System: 'system', Always: 'always', Never: 'never' } as const;
export const Animated = { Value, View, Text, Image, timing: () => run, spring: () => run, sequence: () => run, parallel: () => run, delay: () => run, loop: () => run, multiply: () => 0, add: () => 0, createAnimatedComponent: (c: unknown) => c };

// react-native-reanimated
export const useSharedValue = (v: unknown) => useRef({ value: v }).current;
export const useDerivedValue = (f: () => unknown) => ({ value: f() });
export const useAnimatedStyle = (f: () => object) => f(), useAnimatedProps = useAnimatedStyle, useAnimatedReaction = nothing, useReducedMotion = () => false;
export const withTiming = (v: unknown) => v, withDecay = () => 0, withSpring = withTiming, withDelay = (_: number, v: unknown) => v, withSequence = withTiming, withRepeat = withTiming, cancelAnimation = nothing;
export const runOnJS = (f: unknown) => f, runOnUI = runOnJS, interpolate = () => 0, Extrapolation = {}, measure = () => null, useAnimatedRef = () => useRef(null);
// react-native-gesture-handler
export const Gesture = new Proxy({}, { get: () => () => { const g: object = new Proxy({}, { get: () => () => g }); return g; } });
export const GestureDetector = pass, GestureHandlerRootView = View;
// safe area, icons, svg
export const useSafeAreaInsets = () => ({ top: 47, bottom: 34, left: 0, right: 0 }), SafeAreaView = View, SafeAreaProvider = pass;
export const Feather = Object.assign(host('Icon'), { glyphMap: {} }), Ionicons = Feather, MaterialCommunityIcons = Feather;
export const Svg = host('Svg'), Defs = pass, G = host('G'), Path = host('Path'), Circle = host('Circle'), Rect = host('Rect'), Line = host('Line'), Stop = host('Stop'), LinearGradient = host('LinearGradient'), RadialGradient = host('RadialGradient');
// storage, sign-in
export const getItemAsync = async () => null, setItemAsync = async () => {}, deleteItemAsync = async () => {};
export const useAuth = () => ({ getToken: async () => null, isSignedIn: true, isLoaded: true });
// expo-router
export const router = { push: nothing, replace: nothing }, useRouter = () => router;
