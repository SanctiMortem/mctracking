/**
 * Push smoke test: two fake phones against `wrangler dev`, with a fake Expo push API on this machine.
 * Checks the Durable Object's part (src/push.ts is unit tested): a token kept per seat, nothing while
 * the phone is in the foreground, one notification after the delay once it is in the background,
 * Spanish when the phone says `es`, the table's collapse id, and DeviceNotRegistered forgetting the token.
 *
 *   npx wrangler dev --port 8792 --ip 127.0.0.1 --var PUSH_OFF:false --var PUSH_URL:http://127.0.0.1:8799/push
 *   ../node_modules/.bin/tsx scripts/push-smoke.cts          # SMOKE_PORT / FAKE_PUSH_PORT to change ports
 */
const http = require('node:http');

const BASE = `http://127.0.0.1:${process.env.SMOKE_PORT ?? 8792}`;
const FAKE_PORT = Number(process.env.FAKE_PUSH_PORT ?? 8799);
type Msg = { t: string; [k: string]: any };
const card = (name: string) => ({ id: name, name, typeLine: 'Instant', oracleText: 'Draw a card.', imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null });
const deck = (s: number) => ({ deckId: `d${s}`, name: `D${s}`, commanders: [], library: [{ def: card('Opt'), quantity: 40 }] });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// The fake Expo: records each message; answers DeviceNotRegistered when told to.
const received: any[] = [];
let answerGone = false;
const fake = http.createServer((req: any, res: any) => {
  let body = '';
  req.on('data', (c: string) => (body += c));
  req.on('end', () => {
    const msgs = JSON.parse(body);
    received.push(...msgs);
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ data: msgs.map(() => (answerGone ? { status: 'error', message: 'gone', details: { error: 'DeviceNotRegistered' } } : { status: 'ok', id: 'x' })) }));
  });
});

class Phone {
  ws!: WebSocket; seat = -1; n = 0; waiters: any[] = [];
  constructor(public user: string) {}
  connect(id: string) { return new Promise<Msg>((res) => { this.ws = new WebSocket(`${BASE.replace('http', 'ws')}/t/${id}`); this.ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); if (m.t === 'welcome') this.seat = m.seat; for (const w of [...this.waiters]) if (w.p(m)) { this.waiters.splice(this.waiters.indexOf(w), 1); w.r(m); } }; this.ws.onopen = () => { this.ws.send(JSON.stringify({ t: 'hello', token: `dev:${this.user}`, lastSeq: 0, device: this.user })); this.wait((m: Msg) => m.t === 'welcome').then(res); }; }); }
  wait(p: (m: Msg) => boolean) { return new Promise<Msg>((r, j) => { const t = setTimeout(() => j(new Error('timeout')), 5000); this.waiters.push({ p, r: (m: Msg) => { clearTimeout(t); r(m); } }); }); }
  act(action: unknown) { const id = `${this.user}-${++this.n}`; const w = this.wait((m) => (m.t === 'update' || m.t === 'reject') && m.ack === id); this.ws.send(JSON.stringify({ t: 'act', id, action })); return w; }
  say(m: Msg) { this.ws.send(JSON.stringify(m)); }
}
let fails = 0;
const check = (ok: unknown, what: string) => { console.log(`${ok ? '✓' : '✗'} ${what}`); if (!ok) fails++; };

(async () => {
  await new Promise<void>((r) => fake.listen(FAKE_PORT, '127.0.0.1', r));
  for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/health`); break; } catch { await sleep(500); } }
  const id = crypto.randomUUID();
  const s = await fetch(`${BASE}/t/${id}/setup`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-table-secret': 'local-setup-secret' }, body: JSON.stringify({ seats: [0, 1].map((i) => ({ name: i ? 'Ana' : 'Gabo', userId: `u${i}`, deck: deck(i) })) }) });
  check(s.ok, `setup ${s.status}`);
  const [a, b] = [new Phone('u0'), new Phone('u1')];
  await a.connect(id); await b.connect(id);
  b.say({ t: 'push', token: 'ExponentPushToken[pushsmoke0000001]', locale: 'es', enabled: true });
  for (const p of [a, b]) await p.act({ kind: 'events', events: [{ type: 'keep', seat: p.seat }] });

  // Gabo passes the turn while Ana's app is open: nothing.
  await a.act({ kind: 'events', events: [{ type: 'next_turn', seat: 0 }] });
  await sleep(9500);
  check(received.length === 0, `[foreground] Ana's app is open on her turn: no push (${received.length})`);

  // Ana goes to the background: one push after the delay, not before.
  b.say({ t: 'app', state: 'background' });
  await sleep(4000);
  check(received.length === 0, '[delay] nothing in the first seconds');
  await sleep(6500);
  check(received.length === 1, `[turn] one push once she was away for the delay (${received.length})`);
  const m = received[0] ?? {};
  check(m.body === 'Te toca' && m.title === 'Mesa de Gabo', `[words] Spanish, host's table (${m.title}: ${m.body})`);
  check(m.collapseId === `table-${id}` && m.tag === `table-${id}` && m.data?.url === `/table/live/${id}`, '[collapse] one id per table; data opens the table');
  check(m.to === 'ExponentPushToken[pushsmoke0000001]', '[token] sent to the token she registered');
  await sleep(3000);
  check(received.length === 1, '[once] no second push for the same wait');

  // Ana passes back; Gabo has no token: nothing. Gabo passes again: a new turn for Ana, but her token is dead.
  b.say({ t: 'app', state: 'active' });
  await b.act({ kind: 'events', events: [{ type: 'next_turn', seat: 1 }] });
  b.say({ t: 'app', state: 'background' });
  answerGone = true;
  await a.act({ kind: 'events', events: [{ type: 'next_turn', seat: 0 }] });
  await sleep(9500);
  check(received.length === 2, `[new turn] a new turn is sent even within 30 s (${received.length})`);
  answerGone = false;
  await b.act({ kind: 'events', events: [{ type: 'next_turn', seat: 1 }] });
  await a.act({ kind: 'events', events: [{ type: 'next_turn', seat: 0 }] });
  await sleep(9500);
  check(received.length === 2, `[DeviceNotRegistered] the dead token was forgotten: nothing more (${received.length})`);

  // Disconnected phone: a new token, then the socket closes — the push still comes.
  b.say({ t: 'push', token: 'ExponentPushToken[pushsmoke0000002]', locale: 'en', enabled: true });
  await b.act({ kind: 'events', events: [{ type: 'next_turn', seat: 1 }] });
  await a.act({ kind: 'events', events: [{ type: 'next_turn', seat: 0 }] });
  b.ws.close();
  await sleep(10_000);
  const last = received[received.length - 1] ?? {};
  check(received.length === 3 && last.body === 'Your turn' && last.title === "Gabo's table", `[closed] a phone that left gets its turn, in English (${received.length}: ${last.body})`);

  fake.close();
  a.ws.close();
  console.log(fails ? `${fails} FAILED` : 'ALL GOOD');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
