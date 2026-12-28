/**
 * What one event costs a phone at a busy table, in milliseconds of processor time: React as shipped (production), the
 * real table components, plain stand-ins for the native parts (standIns.tsx).
 *
 *   npx tsx scripts/perf/table-bench.tsx                 # 3 and 4 players, every event
 *   npx tsx scripts/perf/table-bench.tsx --jitless       # as an interpreter: nearer to the phone's Hermes
 *   npx tsx scripts/perf/table-bench.tsx --profile tap   # the functions the time goes to
 *
 * This is not a phone. Compare two versions of the code on the same computer, one right after the other.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import inspector from 'node:inspector';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (k: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
const root = path.join(__dirname, '..', '..');

async function measure(): Promise<void> {
  const { createElement } = await import('react');
  // @ts-expect-error (no types installed for it)
  const { create } = await import('react-test-renderer');
  const { busySeat } = await import('../../__tests__/helpers/busySeat');
  const { busyTable, permanents } = await import('../../__tests__/helpers/busyTable');
  const { pressables } = await import('./standIns');
  // (The words as the app looks them up: constants/i18n.ts.)
  const { default: i18n } = await import('i18next');
  const en = (await import('../../locales/en.json')).default;
  await i18n.init({ resources: { en: { translation: en } }, lng: 'en', fallbackLng: 'en', interpolation: { escapeValue: false } });
  const ask = i18n.t.bind(i18n);
  let words = 0;
  (i18n as { t: unknown }).t = (...a: Parameters<typeof ask>) => { words++; return ask(...a); };
  const session = new inspector.Session();
  session.connect();
  const post = (m: string, a?: object) => new Promise<never>((ok, no) => session.post(m, a, (e, r) => (e ? no(e) : ok(r as never))));
  const idle = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
  const cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };

  for (const players of [3, 4]) {
    const t = busyTable(players);
    const seat = busySeat(t);
    let n = 0;
    const a = cpu();
    const r = create(createElement(seat.Phone, { at: n }));
    await idle();
    const first = cpu() - a;
    const wrap = r.root.findAll((x: Node) => x.props.testID === 'table-wrap')[0];
    wrap.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 640 } } });
    await idle();
    const again = () => r.update(createElement(seat.Phone, { at: ++n }));
    console.log(`\n${players} players, ${permanents(t)} permanents: first draw ${first.toFixed(0)} ms`);
    const it = (k: string) => t.field(0, k);
    const heard = (action: never) => { const line = seat.message(0, action); return () => { seat.hear(line); again(); }; };
    const manual = (e: object) => heard({ kind: 'manual', seat: 0, events: [e] } as never);
    const events: Record<string, (k: number) => () => void> = {
      tap: (k) => manual({ type: 'tap', seat: 0, iids: [it('Tall Ogre')], tapped: k % 2 === 0 }),
      life: (k) => manual({ type: 'life', seat: 0, delta: k % 2 ? 1 : -1 }),
      counter: () => manual({ type: 'counter', seat: 0, iid: it('Tall Ogre'), kind: '+1/+1', delta: 1 }),
      // (Through the screen reader's action: the finger's gestures are stand-ins here.)
      read: (k) => { const c = r.root.findAll((x: Node) => x.type === 'View' && !!x.props.onAccessibilityAction)[k % 2]; return () => c.props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } }); },
      'menu open, closed': (k) => () => { if (k % 2) r.root.findAll((x: Node) => x.type === 'Modal')[0]?.props.onRequestClose?.(); else pressables.get('More')?.(); },
      'same table again': () => again,
    };
    for (const [name, make] of Object.entries(events)) {
      if (opt('profile') && opt('profile') !== name) continue;
      const each: number[] = [];
      let said = 0;
      const profs: inspector.Profiler.Profile[] = [];
      for (let k = 0; k < 40; k++) {
        const go = make(k);
        // (The first ones warm the machine up.)
        if (opt('profile') && k >= 20) { await post('Profiler.enable'); await post('Profiler.setSamplingInterval', { interval: 100 }); await post('Profiler.start'); }
        const c = cpu(), w = words;
        go();
        await idle();
        if (k >= 20) each.push(cpu() - c);
        said = words - w;
        if (opt('profile') && k >= 20) profs.push(((await post('Profiler.stop')) as { profile: inspector.Profiler.Profile }).profile);
      }
      each.sort((x, y) => x - y);
      console.log(`  ${name.padEnd(18)} ${each[10].toFixed(1)} ms (least ${each[0].toFixed(1)}), ${said} words looked up`);
      if (profs.length) report(profs);
    }
    r.unmount();
    if (opt('profile')) break;
  }
  process.exit(0);
}

type Node = { type: unknown; props: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Where the time went: each function with what it called, then alone. */
function report(profs: inspector.Profiler.Profile[]) {
  const incl = new Map<string, number>(), self = new Map<string, number>();
  for (const pr of profs) {
    const by = new Map(pr.nodes.map((x) => [x.id, x])), parent = new Map<number, number>();
    for (const x of pr.nodes) for (const c of x.children ?? []) parent.set(c, x.id);
    pr.samples!.forEach((id, i) => {
      const d = Math.max(0, pr.timeDeltas![i]) / 1000 / profs.length;
      const seen = new Set<string>();
      for (let at: number | undefined = id; at !== undefined; at = parent.get(at)) {
        const f = by.get(at)!.callFrame, key = `${f.functionName || '(anonymous)'}:${f.lineNumber + 1}`;
        if (at === id) self.set(key, (self.get(key) ?? 0) + d);
        if (!seen.has(key)) { seen.add(key); incl.set(key, (incl.get(key) ?? 0) + d); }
      }
    });
  }
  const top = (m: Map<string, number>, k: number) => [...m].sort((a, b) => b[1] - a[1]).slice(0, k).map(([x, v]) => `    ${v.toFixed(2).padStart(6)}  ${x}`).join('\n');
  console.log(`   with what they call:\n${top(incl, 70)}\n   alone:\n${top(self, 25)}`);
}

if (process.env.BUNDLED) void measure();
else {
  const out = path.join(os.tmpdir(), `table-bench-${process.pid}.cjs`);
  const standIn = path.join(__dirname, 'standIns.tsx');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { build } = require('esbuild') as typeof import('esbuild');
  void build({
    entryPoints: [__filename], outfile: out, bundle: true, platform: 'node', format: 'cjs', target: 'node20', logLevel: 'error', jsx: 'automatic', alias: { '@': root },
    define: { 'process.env.BUNDLED': '"1"', 'process.env.NODE_ENV': '"production"', __DEV__: 'false' }, external: ['esbuild'], keepNames: false,
    plugins: [{ name: 'stand-ins', setup(b) {
      const NATIVE = /^(react-native|react-native-(reanimated|gesture-handler|safe-area-context|svg)|@expo\/vector-icons|expo-[a-z-]+|@clerk\/clerk-expo)$/;
      b.onResolve({ filter: NATIVE }, (a) => ({ path: a.path, namespace: 'stand-in' }));
      // (A default import is the animated or svg namespace.)
      b.onLoad({ filter: /.*/, namespace: 'stand-in' }, (a) => ({ resolveDir: __dirname, loader: 'js', contents: `export * from ${JSON.stringify(standIn)}; import * as All from ${JSON.stringify(standIn)}; export default ${a.path === 'react-native-svg' ? 'All.Svg' : a.path === 'react-native-reanimated' ? 'All.Animated' : '{}'};` }));
    } }],
  }).then(() => {
    const node = [...(args.includes('--jitless') ? ['--jitless'] : []), out, ...args.filter((x) => x !== '--jitless')];
    spawn(process.execPath, node, { stdio: 'inherit', env: { ...process.env, NODE_ENV: 'production' } }).on('exit', (c) => { if (!args.includes('--keep')) fs.rmSync(out, { force: true }); else console.log(out); process.exit(c ?? 1); });
  });
}
