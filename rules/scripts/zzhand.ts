// Every line of the answer key's transcripts, one file: `<item> <line>`.
import fs from 'fs';
import { playItem } from './answer-key/trace';
import { readKey, rounds } from './answer-key/key';
const say = process.stdout.write.bind(process.stdout); console.log = () => {};
const out = fs.openSync(process.argv[2], 'w'); let n = 0, k = 0;
for (const r of rounds()) for (const i of readKey(r)) { const t = playItem(i.id); n++; const l = t.lines.map((x) => `${i.id} ${x.text}`); k += l.length; fs.writeSync(out, l.join('\n') + '\n'); }
say(`${n} items, ${k} lines\n`);
