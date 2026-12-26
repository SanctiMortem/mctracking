/**
 * Runs a script of this folder from one plain JavaScript file (esbuild): it starts at once, and it is measured without
 * what tsx adds to every inner function to keep its name (about a fifth of the time of a step).
 */
import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import path from 'node:path';

const root = path.join(__dirname, '..', '..', '..');

export function bundle(entry: string, outfile: string): void {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { buildSync } = require('esbuild') as typeof import('esbuild');
  buildSync({ entryPoints: [entry], outfile, bundle: true, platform: 'node', format: 'cjs', target: 'node20', packages: 'external', external: ['esbuild'], alias: { '@': root }, logLevel: 'error', define: { 'process.env.BUNDLED': '"1"' }, sourcemap: 'inline', sourcesContent: false });
}

export const bundledEnv = (): NodeJS.ProcessEnv => ({ RULES_GENERATED: path.join(root, 'rules/data/generated'), NODE_PATH: path.join(root, 'node_modules'), ...process.env });

export function runBundled(file: string, args: string[], nodeArgs: string[], opts: Omit<SpawnOptions, 'env'> & { env?: Record<string, string> }): ChildProcess {
  return spawn(process.execPath, [...nodeArgs, file, ...args], { ...opts, env: { ...bundledEnv(), ...opts.env } });
}
