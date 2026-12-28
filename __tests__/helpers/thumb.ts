/**
 * A thumb on a phone: the gestures the app declares, driven as a phone's recognizers drive them. A model, not the phone:
 * distances, the hold's time, who waits for whom, who may run together; and the rule a browser doesn't have, that `fail`
 * and `end` are heard only from callbacks that run on the UI thread (every callback of the gesture made a worklet).
 */
import { act } from '@testing-library/react-native';

type Fn = (e?: unknown, m?: unknown) => void;
interface G { kind: string; on: Record<string, Fn>; set: Record<string, unknown>; blocks: unknown[]; beside: unknown[]; after: G[]; self: unknown; state: 'off' | 'possible' | 'active' | 'done'; from: { x: number; y: number } }
export const gestures: G[] = [];
export const forget = () => { gestures.length = 0; };

export function gestureMock() {
  const make = (kind: string) => {
    const h: G = { kind, on: {}, set: {}, blocks: [], beside: [], after: [], self: null, state: 'off', from: { x: 0, y: 0 } };
    gestures.push(h);
    const g: unknown = new Proxy({}, { get: (_t, k: string) => (...a: unknown[]) => {
      if (k === 'blocksExternalGesture') h.blocks.push(...a);
      else if (k === 'simultaneousWithExternalGesture') h.beside.push(...a);
      else if (typeof a[0] === 'function') h.on[k] = a[0] as Fn;
      else h.set[k] = a[0];
      return g;
    } });
    h.self = g;
    return g;
  };
  const of = (g: unknown) => gestures.find((h) => h.self === g);
  return {
    Gesture: { Pan: () => make('Pan'), Tap: () => make('Tap'), Pinch: () => make('Pinch'), LongPress: () => make('LongPress'), Race: () => ({}),
      Simultaneous: (...a: unknown[]) => { for (const g of a) of(g)?.beside.push(...a.filter((x) => x !== g)); return {}; },
      Exclusive: (...a: unknown[]) => { a.slice(1).forEach((g, i) => of(g)?.after.push(...a.slice(0, i + 1).map(of).filter((h): h is G => !!h))); return {}; } },
    GestureDetector: ({ children }: { children: unknown }) => children,
  };
}
/** Shared values are plain objects here; a timing is there at once. */
export function reanimatedMock() {
  const { View } = require('react-native'), { useRef } = require('react');
  return { __esModule: true, default: { View }, runOnJS: (f: unknown) => f, cancelAnimation: () => {}, withDecay: () => 0, withTiming: (v: unknown) => v, Easing: { bezier: () => null },
    useAnimatedStyle: (f: () => unknown) => f(), useAnimatedReaction: () => {}, useSharedValue: (v: unknown) => useRef({ value: v }).current };
}

export const onUiThread = (h: G) => Object.values(h.on).every((f) => '__workletHash' in f);

export interface Step { /** Milliseconds since the last step. */ ms: number; x: number; y: number }
/** One finger down at the first step, through the others, and up at the last. `among`: the gestures under it, the card's first. */
export function thumb(among: G[], [first, ...rest]: Step[], during?: () => void) {
  const hs = among.filter((h) => h.set.enabled !== false);
  const event = (x: number, y: number, h?: G) => ({ numberOfTouches: 1, allTouches: [{ absoluteX: x, absoluteY: y }], changedTouches: [], absoluteX: x, absoluteY: y, x, y, translationX: h ? x - h.from.x : 0, translationY: h ? y - h.from.y : 0, velocityX: 0, velocityY: 0 });
  let at = first, held = 0;
  const stop = (h: G) => { const was = h.state; if (was === 'done') return; h.state = 'done'; if (was === 'active') h.on.onEnd?.(event(at.x, at.y, h), false); h.on.onFinalize?.(event(at.x, at.y, h), false); };
  const finish = (h: G) => { h.state = 'done'; h.on.onEnd?.(event(at.x, at.y, h), true); h.on.onFinalize?.(event(at.x, at.y, h), true); };
  const finger = (h: G) => ({ fail: () => { if (onUiThread(h)) stop(h); }, end: () => { if (onUiThread(h)) finish(h); } });
  const beside = (a: G, b: G) => a.beside.includes(b.self) || b.beside.includes(a.self);
  const start = (h: G): boolean => {
    if (hs.some((o) => o.state === 'active' && o !== h && !beside(o, h))) { stop(h); return false; }
    if (hs.some((o) => o.state === 'possible' && o !== h && (o.blocks.includes(h.self) || h.after.includes(o)))) return false;
    h.state = 'active'; h.from = { ...at };
    for (const o of hs) if (o !== h && o.state === 'possible' && !beside(o, h)) stop(o);
    h.on.onStart?.(event(at.x, at.y, h));
    return true;
  };
  const far = () => Math.hypot(at.x - first.x, at.y - first.y);
  const wants = (h: G) => h.state === 'possible' && ((h.kind === 'Pan' && far() >= Number(h.set.minDistance ?? 10)) || (h.kind === 'LongPress' && held >= Number(h.set.minDuration ?? 500)));
  const settle = () => {
    for (const h of hs) {
      if ((h.kind === 'Tap' && (far() > Number(h.set.maxDistance ?? Infinity) || held > Number(h.set.maxDuration ?? 500))) || (h.kind === 'LongPress' && far() > 10)) stop(h);
    }
    for (let i = 0; i < hs.length; i++) for (const h of hs) if (wants(h)) start(h);
  };
  for (const h of hs) { h.state = 'possible'; h.on.onBegin?.(event(at.x, at.y)); h.on.onTouchesDown?.(event(at.x, at.y), finger(h)); }
  for (const s of rest) act(() => {
    // The time passes with the finger where it was, then it moves.
    held += s.ms; jest.advanceTimersByTime(s.ms); settle();
    at = s;
    for (const h of hs) if (h.state === 'possible' || h.state === 'active') h.on.onTouchesMove?.(event(at.x, at.y), finger(h));
    settle();
    for (const h of hs) if (h.state === 'active') h.on.onUpdate?.(event(at.x, at.y, h));
  });
  during?.();
  // Up: what only a move or more time could have started is over; then the tap's turn.
  for (const h of hs) if (h.state === 'active') finish(h);
  for (const h of hs) if (h.state === 'possible' && h.kind !== 'Tap') stop(h);
  for (const h of hs) if (h.kind === 'Tap' && h.state === 'possible' && !h.set.numberOfTaps && start(h)) finish(h);
  for (const h of hs) if (h.state !== 'done') stop(h);
}
