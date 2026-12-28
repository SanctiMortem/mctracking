/** Runs one of these scripts as one bundled file: React as shipped, stand-ins (standIns.tsx) for the native modules. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** `measure` runs inside the bundle; run from outside, the script bundles itself first. `--jitless` goes to node. */
export function runBundled(file: string, measure: () => unknown): void {
  if (process.env.BUNDLED) { void measure(); return; }
  const args = process.argv.slice(2);
  const out = path.join(os.tmpdir(), `${path.basename(file).split('.')[0]}-${process.pid}.cjs`);
  const standIn = path.join(__dirname, 'standIns.tsx');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { build } = require('esbuild') as typeof import('esbuild');
  void build({
    entryPoints: [file], outfile: out, bundle: true, platform: 'node', format: 'cjs', target: 'node20', logLevel: 'error', jsx: 'automatic', alias: { '@': path.join(__dirname, '..', '..') },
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
