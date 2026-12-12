/**
 * G15 smoke test: an ended table's Durable Object storage is deleted, and only a tombstone stays.
 * Against `wrangler dev` (no DATABASE_URL, so the Neon copy counts as done):
 *
 *   npx wrangler dev --port 8793 --ip 127.0.0.1
 *   ../node_modules/.bin/tsx scripts/retention-smoke.cts          # SMOKE_PORT to change the port
 *
 * Checks: a live table is kept while played; /end sends phones home; afterwards a reconnecting
 * phone is told "ended" (not 404) and gets no table back; a second /setup is refused (409); and a
 * seat cannot say hello any more (nothing left to load).
 */
const BASE = `http://127.0.0.1:${process.env.SMOKE_PORT ?? 8793}`;
const SECRET = process.env.TABLE_SETUP_SECRET ?? 'local-setup-secret';
type Msg = { t: string; [k: string]: any };
const card = (name: string) => ({ id: name, name, typeLine: 'Instant', oracleText: 'Draw a card.', imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null });
const deck = (s: number) => ({ deckId: `d${s}`, name: `D${s}`, commanders: [], library: [{ def: card('Opt'), quantity: 40 }] });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function open(id: string, user: string): Promise<{ first: Msg; closed: Promise<number> }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${BASE.replace('http', 'ws')}/t/${id}`);
    let closeCode: (n: number) => void;
    const closed = new Promise<number>((r) => (closeCode = r));
    const t = setTimeout(() => reject(new Error('timeout')), 5000);
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data));
      if (m.t === 'presence') return;
      clearTimeout(t);
      resolve({ first: m, closed });
    };
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', token: `dev:${user}`, lastSeq: 0, device: user }));
    ws.onclose = (e) => closeCode(e.code);
    ws.onerror = () => undefined;
  });
}

let fails = 0;
const check = (ok: unknown, what: string) => { console.log(`${ok ? '✓' : '✗'} ${what}`); if (!ok) fails++; };
const setup = (id: string) =>
  fetch(`${BASE}/t/${id}/setup`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-table-secret': SECRET }, body: JSON.stringify({ seats: [0, 1].map((i) => ({ name: i ? 'Ana' : 'Gabo', userId: `u${i}`, deck: deck(i) })) }) });

(async () => {
  for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/health`); break; } catch { await sleep(500); } }
  const id = crypto.randomUUID();
  check((await setup(id)).ok, 'setup');
  const live = await open(id, 'u0');
  check(live.first.t === 'welcome', `[live] a seat gets the table (${live.first.t})`);

  const end = await fetch(`${BASE}/t/${id}/end`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-table-secret': SECRET }, body: JSON.stringify({ reason: 'completed' }) });
  check(end.ok, `end ${end.status}`);
  check((await live.closed) === 4410, '[end] the connected phone is sent home (4410)');

  const again = await open(id, 'u0');
  check(again.first.t === 'ended', `[tombstone] a reconnecting phone hears "ended" (${again.first.t}/${again.first.reason})`);
  check((await again.closed) === 4410, '[tombstone] and the socket closes with 4410');
  const re = await setup(id);
  check(re.status === 409, `[tombstone] a late /setup cannot bring the table back (${re.status})`);

  // A table that was never ended keeps working.
  const other = crypto.randomUUID();
  await setup(other);
  const keep = await open(other, 'u1');
  check(keep.first.t === 'welcome', '[keep] another live table is untouched');

  console.log(fails ? `\n${fails} failed` : '\nall passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
