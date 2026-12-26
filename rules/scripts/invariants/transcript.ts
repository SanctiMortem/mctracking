import fs from 'node:fs'; import path from 'node:path';
const ids = process.argv.slice(2); const print = console.log; const buf: string[] = [];
console.log = (...a: unknown[]) => { buf.push(a.join(' ')); };
void (async () => { const dir = path.join(process.cwd(), 'rules/scripts/audit/rounds');
for (const f of fs.readdirSync(dir)) if (ids.some((i) => fs.readFileSync(path.join(dir, f), 'utf8').includes(i))) await import(path.join(dir, f));
console.log = print; const all = buf.join('\n').split('\n=== '); for (const i of ids) print(all.filter((x) => x.startsWith(i)).map((x) => '=== ' + x).join('\n')); })();
