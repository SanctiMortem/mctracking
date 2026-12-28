/**
 * Which components React drew in each commit, by name, with nothing mocked for it: React reports every commit to the
 * developer tools' hook, and a component that ran is marked on its fiber. Import this file BEFORE anything that loads a
 * renderer (@testing-library/react-native).
 */
interface Fiber { tag: number; flags: number; type: unknown; elementType: unknown; child: Fiber | null; sibling: Fiber | null; alternate: Fiber | null }

const counts = new Map<string, number>();
let commits = 0;

const nameOf = (type: unknown): string => {
  if (typeof type === 'function') return (type as { displayName?: string }).displayName ?? type.name;
  if (type && typeof type === 'object') {
    const t = type as { displayName?: string; type?: unknown; render?: unknown };
    return t.displayName ?? nameOf(t.type ?? t.render);
  }
  return '';
};
/** Function, class, forwardRef, memo and simple memo components. */
const COMPONENT = new Set([0, 1, 11, 14, 15]);
const PERFORMED_WORK = 1;

function walk(first: Fiber | null) {
  for (let f = first; f; f = f.sibling) {
    const before = f.alternate;
    if (COMPONENT.has(f.tag) && (f.flags & PERFORMED_WORK)) {
      const n = nameOf(f.type) || nameOf(f.elementType) || '?';
      counts.set(n, (counts.get(n) ?? 0) + 1);
    }
    // (The same children as before: nothing under it was looked at.)
    if (!before || before.child !== f.child) walk(f.child);
  }
}

(globalThis as Record<string, unknown>).__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
  renderers: new Map(), supportsFiber: true, inject: () => 1, checkDCE() {}, onScheduleFiberRoot() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {},
  onCommitFiberRoot(_id: number, root: { current: Fiber }) { commits++; if (!root.current.alternate || root.current.alternate.child !== root.current.child) walk(root.current.child); },
};

export interface Drawn { commits: number; total: number; by: Record<string, number>; of: (name: string) => number }

/** What was drawn while `fn` ran. */
export function drawn(fn: () => void): Drawn {
  counts.clear();
  commits = 0;
  fn();
  return seen();
}
/** What was drawn since the last `drawn` began. */
export function seen(): Drawn {
  const by = Object.fromEntries([...counts].sort((a, b) => b[1] - a[1]));
  return { commits, total: [...counts.values()].reduce((a, b) => a + b, 0), by, of: (name) => by[name] ?? 0 };
}
