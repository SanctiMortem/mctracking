/**
 * Does a table survive the server restarting? (Durable Object storage.)
 *
 *   ../node_modules/.bin/tsx scripts/restart-check.cts start  → sets a table up, plays, saves what seat 0 saw
 *   (restart `wrangler dev`)
 *   ../node_modules/.bin/tsx scripts/restart-check.cts resume → reconnects seat 0 and compares
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.TABLE_URL ?? 'http://127.0.0.1:8787';
const FILE = join(__dirname, '..', 'scratch', 'restart-check.json');
const def = (id: string) => ({ id, name: id, typeLine: 'Creature', oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: [] });
const deck = (s: number) => ({ deckId: `d${s}`, name: `D${s}`, commanders: [def(`s${s}-cmd`)], library: Array.from({ length: 40 }, (_, i) => ({ def: def(`s${s}-c${i}`), quantity: 1 })) });

function open(matchId: string, user: string): Promise<{ ws: WebSocket; next: () => Promise<any> }> {
  const ws = new WebSocket(`${BASE.replace(/^http/, 'ws')}/t/${matchId}`);
  const inbox: any[] = [];
  const waiting: ((m: any) => void)[] = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    if (m.t === 'presence') return;
    const w = waiting.shift();
    w ? w(m) : inbox.push(m);
  };
  const next = () => new Promise<any>((r) => (inbox.length ? r(inbox.shift()) : waiting.push(r)));
  return new Promise((resolve) => {
    ws.onopen = () => {
      ws.send(JSON.stringify({ t: 'hello', token: `dev:${user}` }));
      resolve({ ws, next });
    };
  });
}

const canonical = (x: any): string =>
  Array.isArray(x) ? `[${x.map(canonical).join(',')}]` : x && typeof x === 'object'
    ? `{${Object.keys(x).sort().map((k) => `${JSON.stringify(k)}:${canonical(x[k])}`).join(',')}}` : JSON.stringify(x);

async function main() {
  if (process.argv[2] === 'start') {
    const matchId = crypto.randomUUID();
    const res = await fetch(`${BASE}/t/${matchId}/setup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-table-secret': 'local-setup-secret' },
      body: JSON.stringify({ seats: [0, 1].map((s) => ({ name: `P${s}`, userId: `u${s}`, participationId: `p${s}`, playerId: `pl${s}`, deck: deck(s) })) }),
    });
    if (!res.ok) throw new Error(`setup ${res.status}`);
    const a = await open(matchId, 'u0');
    await a.next(); // welcome
    for (const [i, action] of [
      { kind: 'events', events: [{ type: 'keep', seat: 0 }] },
      { kind: 'events', events: [{ type: 'draw', seat: 0, count: 3 }] },
      { kind: 'peek', what: { top: 2 } },
      { kind: 'events', events: [{ type: 'life', seat: 1, delta: -7 }] },
    ].entries()) {
      a.ws.send(JSON.stringify({ t: 'act', id: `r${i}`, action }));
      await a.next();
    }
    a.ws.close();
    const b = await open(matchId, 'u0');
    const w = await b.next();
    b.ws.close();
    mkdirSync(join(__dirname, '..', 'scratch'), { recursive: true });
    writeFileSync(FILE, JSON.stringify({ matchId, view: w.view, logSeq: w.logSeq }));
    console.log(`table ${matchId}: logSeq ${w.logSeq}, seat 0 hand ${w.view.players[0].zones.hand.length}, peeking ${w.view.players[0].zones.library.filter((id: string) => !id.startsWith('?')).length}. Now restart wrangler dev and run "resume".`);
  } else {
    const saved = JSON.parse(readFileSync(FILE, 'utf8'));
    const a = await open(saved.matchId, 'u0');
    const w = await a.next();
    const same = canonical({ ...w.view, defs: {} }) === canonical({ ...saved.view, defs: {} }) && w.logSeq === saved.logSeq;
    console.log(same ? `✓ after the restart seat 0 sees exactly the same table (logSeq ${w.logSeq})` : '✗ the table changed across the restart');
    // And it still plays: the request ids from before are remembered (done once).
    a.ws.send(JSON.stringify({ t: 'act', id: 'r1', action: { kind: 'events', events: [{ type: 'draw', seat: 0, count: 3 }] } }));
    const dup = await a.next();
    console.log(dup.t === 'dup' ? '✓ a request resent after the restart is not done twice' : `✗ resent request: ${dup.t}`);
    a.ws.send(JSON.stringify({ t: 'act', id: 'r9', action: { kind: 'events', events: [{ type: 'draw', seat: 0, count: 1 }] } }));
    const u = await a.next();
    console.log(u.t === 'update' ? '✓ and the table still plays' : `✗ ${JSON.stringify(u)}`);
    a.ws.close();
    process.exit(same && dup.t === 'dup' && u.t === 'update' ? 0 : 1);
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
