/**
 * Every gesture callback of the app runs on the UI thread. The build makes them do so only in one chain from Gesture.X();
 * in two statements they run in JS, where a phone ignores `fail` and `end` and nothing says so (the board's lock,
 * 2026-12-28). The files are built as the app's are, and no callback may be left a plain function.
 */
import { readdirSync, readFileSync } from 'fs';
import { dirname, join } from 'path';

const root = join(__dirname, '../../..');
const near = (id: string, from = root) => require.resolve(id, { paths: [from] });
const babel = require(near('@babel/core', dirname(near('babel-preset-expo', dirname(near('expo/package.json'))))));
const files = (dir: string): string[] => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));
const using = ['components', 'app', 'hooks'].flatMap(files).filter((f) => /\bGesture\.[A-Z]/.test(readFileSync(join(root, f), 'utf8')));

it('found them', () => { expect(using).toContain('components/table/DragLayer.tsx'); });
it.each(using)('%s', (f) => {
  const out: string = babel.transformFileSync(join(root, f), { cwd: root, caller: { name: 'metro', platform: 'ios', bundler: 'metro', engine: 'hermes' } }).code;
  expect(out.match(/\.on(TouchesDown|TouchesMove|TouchesUp|TouchesCancelled|Begin|Start|Update|End|Finalize)\(\s*(\(|\w+\s*=>)[^\n]*/g) ?? []).toEqual([]);
});
