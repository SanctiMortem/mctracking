/**
 * Fake seats against a local table server (`pnpm dev` in table-server/).
 *
 *   ../node_modules/.bin/tsx scripts/fake-seats.cts [--url http://localhost:8787] [--seats 2] [--steps 300]
 *
 * Sets a table up the way Vercel would, connects one WebSocket per seat with
 * `dev:<user>` tokens, then checks the Phase 2 "done when" list:
 *   1. draw, shuffle, look at top N and search work;
 *   2. a seat that disconnects and comes back gets the right state;
 *   3. a second connection takes a seat over (the first hears "replaced");
 *   4. random play leaves every phone's view equal to a fresh one (no drift);
 *   5. the recorded traffic never holds another seat's hidden cards.
 * Every frame each seat receives is written to scratch/traffic-seat<N>.jsonl.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { CardDef, TableDeck, TableEvent, TableState, ZoneId } from '../../game/types';
import { applyPatch, isPlaceholder, type ViewPatch } from '../../game/view';

const args = new Map<string, string>();
for (let i = 2; i < process.argv.length; i += 2) args.set(process.argv[i].replace(/^--/, ''), process.argv[i + 1]);
const BASE = args.get('url') ?? 'http://localhost:8787';
const SEATS = Number(args.get('seats') ?? 2);
const STEPS = Number(args.get('steps') ?? 300);
const SECRET = process.env.TABLE_SETUP_SECRET ?? 'local-setup-secret';
const OUT = join(__dirname, '..', 'scratch');

// ─── tiny assert / log ─────────────────────────────────────────────────────────

let failures = 0;
function check(ok: unknown, what: string) {
  if (ok) console.log(`  ✓ ${what}`);
  else {
    failures++;
    console.log(`  ✗ ${what}`);
  }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ─── decks: every card distinct, so a def id names one physical card ──────────

function def(id: string, typeLine: string): CardDef {
  return { id, name: `Card ${id}`, typeLine, oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: [] };
}
function deck(seat: number): TableDeck {
  const L = String.fromCharCode(65 + seat);
  return {
    deckId: `deck-${L}`,
    name: `Deck ${L}`,
    commanders: [def(`${L}-commander`, 'Legendary Creature — Sliver')],
    library: Array.from({ length: 60 }, (_, i) => ({ def: def(`${L}-card-${i}`, i % 3 ? 'Creature — Bear' : 'Basic Land — Forest'), quantity: 1 })),
  };
}

// ─── a fake phone ──────────────────────────────────────────────────────────────

type Msg = { t: string; [k: string]: unknown };

class Phone {
  ws!: WebSocket;
  view: TableState | null = null;
  seat = -1;
  logSeq = 0;
  closedWith: number | null = null;
  inbox: Msg[] = [];
  private waiters: { pred: (m: Msg) => boolean; resolve: (m: Msg) => void }[] = [];
  private n = 0;
  frames: string[];

  constructor(public user: string, public label: string, frames: string[]) {
    this.frames = frames;
  }

  connect(matchId: string): Promise<Msg> {
    this.closedWith = null;
    this.ws = new WebSocket(`${BASE.replace(/^http/, 'ws')}/t/${matchId}`);
    this.ws.onmessage = (ev) => {
      const raw = String(ev.data);
      this.frames.push(raw);
      const m = JSON.parse(raw) as Msg;
      this.receive(m);
    };
    this.ws.onclose = (ev) => {
      this.closedWith = ev.code;
    };
    return new Promise((resolve, reject) => {
      this.ws.onopen = () => {
        this.ws.send(JSON.stringify({ t: 'hello', token: `dev:${this.user}`, lastSeq: this.logSeq, device: this.label }));
        this.wait((m) => m.t === 'welcome' || m.t === 'error').then(resolve, reject);
      };
      this.ws.onerror = () => reject(new Error(`${this.label}: socket error`));
    });
  }

  private receive(m: Msg) {
    if (m.t === 'welcome') {
      this.view = m.view as TableState;
      this.seat = m.seat as number;
      this.logSeq = m.logSeq as number;
    } else if (m.t === 'update' && this.view) {
      this.view = applyPatch(this.view, m.patch as ViewPatch);
      this.logSeq = m.logSeq as number;
    }
    this.inbox.push(m);
    for (const w of [...this.waiters]) {
      if (w.pred(m)) {
        this.waiters.splice(this.waiters.indexOf(w), 1);
        w.resolve(m);
      }
    }
  }

  wait(pred: (m: Msg) => boolean, ms = 5000): Promise<Msg> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${this.label}: timed out waiting`)), ms);
      this.waiters.push({ pred, resolve: (m) => (clearTimeout(timer), resolve(m)) });
    });
  }

  /** Send a request and wait for its ack (or rejection). */
  async act(action: unknown): Promise<Msg> {
    const id = `${this.label}-${++this.n}`;
    const reply = this.wait((m) => (m.t === 'update' || m.t === 'reject' || m.t === 'dup') && m.ack === id);
    this.ws.send(JSON.stringify({ t: 'act', id, action }));
    return reply;
  }
  events(...events: TableEvent[]) {
    return this.act({ kind: 'events', events });
  }
  me() {
    return this.view!.players[this.seat];
  }
  close() {
    this.ws.close(1000);
  }
}

// ─── visibility bookkeeping for the leak check ────────────────────────────────

/** Defs each seat has seen in a public zone at some point (public = anyone may know them). */
const everPublic = { defs: new Set<string>() };
/** Defs each seat has held hidden (hand, or its own library while peeking), and every name it was ever given for a card: no other seat may read one. */
const everHidden: { names: Set<string>; defs: Set<string> }[] = [];

function recordVisibility(p: Phone) {
  const v = p.view!;
  for (const pl of v.players) {
    for (const z of ['battlefield', 'graveyard', 'exile', 'command'] as ZoneId[]) {
      for (const iid of pl.zones[z]) {
        const c = v.cards[iid];
        if (!c) continue;
        if (!c.faceDown && c.defId !== 'hidden') everPublic.defs.add(c.defId);
      }
    }
    if (pl.topRevealed && pl.zones.library[0] && !isPlaceholder(pl.zones.library[0])) {
      everPublic.defs.add(v.cards[pl.zones.library[0]]?.defId);
    }
  }
  const mine = everHidden[p.seat];
  for (const iid of Object.keys(v.cards)) mine.names.add(iid);
  for (const z of ['hand', 'library'] as ZoneId[]) {
    for (const iid of v.players[p.seat].zones[z]) {
      if (isPlaceholder(iid)) continue;
      if (v.cards[iid]) mine.defs.add(v.cards[iid].defId);
    }
  }
  // Face-down cards I own: hidden from the others.
  for (const pl of v.players) {
    for (const iid of [...pl.zones.battlefield, ...pl.zones.exile]) {
      const c = v.cards[iid];
      if (c?.faceDown && c.owner === p.seat && c.defId !== 'hidden') mine.defs.add(c.defId);
    }
  }
}

// ─── random play ───────────────────────────────────────────────────────────────

function randomAction(p: Phone): unknown {
  const v = p.view!;
  const me = v.players[p.seat];
  const pick = <T,>(l: T[]) => l[Math.floor(Math.random() * l.length)];
  const seat = p.seat;
  if (v.phase === 'mulligan' && !me.kept) return { kind: 'events', events: [{ type: Math.random() < 0.3 ? 'mulligan' : 'keep', seat, order: [] }] };
  if (v.phase === 'mulligan' && me.toBottom > 0) {
    return { kind: 'events', events: [{ type: 'move', seat, iids: me.zones.hand.slice(0, me.toBottom), to: 'library', where: 'bottom' }] };
  }
  const r = Math.random();
  if (r < 0.1) return { kind: 'events', events: [{ type: 'draw', seat, count: 1 }] };
  if (r < 0.16) return { kind: 'events', events: [{ type: 'shuffle', seat, order: [] }] };
  if (r < 0.22) return { kind: 'peek', what: { top: 1 + Math.floor(Math.random() * 4) } };
  if (r < 0.25) return { kind: 'peek', what: 'all' };
  if (r < 0.28) return { kind: 'peek', what: null };
  if (r < 0.31) return { kind: 'undo' };
  if (r < 0.34) return { kind: 'events', events: [{ type: 'next_turn', seat }] };
  if (r < 0.37) return { kind: 'events', events: [{ type: 'top_revealed', seat, on: !me.topRevealed }] };
  if (r < 0.40) return { kind: 'events', events: [{ type: 'life', seat: Math.floor(Math.random() * v.players.length), delta: -1 }] };
  const field = me.zones.battlefield;
  if (r < 0.48 && field.length) {
    const iid = pick(field);
    return { kind: 'events', events: [{ type: 'flip', seat, iid, faceDown: !v.cards[iid].faceDown }] };
  }
  const visibleLibrary = me.zones.library.filter((id) => !isPlaceholder(id));
  const mine = [...me.zones.hand, ...field, ...me.zones.graveyard, ...me.zones.exile, ...me.zones.command, ...visibleLibrary];
  if (!mine.length) return { kind: 'events', events: [{ type: 'draw', seat, count: 1 }] };
  const iid = pick(mine);
  const to = pick(['hand', 'battlefield', 'graveyard', 'exile', 'library'] as ZoneId[]);
  const events: TableEvent[] = [{ type: 'move', seat, iids: [iid], to, where: Math.random() < 0.5 ? 'top' : 'bottom' }];
  if (to === 'battlefield' && Math.random() < 0.3) events.push({ type: 'flip', seat, iid, faceDown: true });
  return { kind: 'events', events };
}

/** Order-independent JSON (a patched object and a fresh one list keys differently). */
function canonical(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(canonical).join(',')}]`;
  if (x && typeof x === 'object') {
    return `{${Object.keys(x).sort().map((k) => `${JSON.stringify(k)}:${canonical((x as Record<string, unknown>)[k])}`).join(',')}}`;
  }
  return JSON.stringify(x);
}
const strip = (v: TableState) => canonical({ ...v, defs: {} });

// ─── run ───────────────────────────────────────────────────────────────────────

async function main() {
  mkdirSync(OUT, { recursive: true });
  const matchId = crypto.randomUUID();
  const users = Array.from({ length: SEATS }, (_, i) => `user_fake_${i}`);
  const frames: string[][] = users.map(() => []);
  for (let i = 0; i < SEATS; i++) everHidden.push({ names: new Set(), defs: new Set() });

  console.log(`Table ${matchId} on ${BASE}, ${SEATS} seats`);
  const setup = await fetch(`${BASE}/t/${matchId}/setup`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-table-secret': SECRET },
    body: JSON.stringify({
      seats: users.map((u, i) => ({ name: `Seat ${i}`, userId: u, participationId: `part-${i}`, playerId: `player-${i}`, deck: deck(i) })),
    }),
  });
  check(setup.ok, `setup → ${setup.status}`);
  const wrongSecret = await fetch(`${BASE}/t/${matchId}/setup`, { method: 'POST', headers: { 'x-table-secret': 'nope' }, body: '{}' });
  check(wrongSecret.status === 403, 'setup with a wrong secret is refused');

  const phones = users.map((u, i) => new Phone(u, `seat${i}`, frames[i]));
  for (const p of phones) await p.connect(matchId);
  check(phones.every((p, i) => p.seat === i), 'each user lands on its own seat');
  check(phones.every((p) => p.me().zones.hand.length === 7 && p.me().zones.hand.every((id) => !isPlaceholder(id))), 'everyone sees their own 7');
  check(phones.every((p) => p.view!.players.every((pl, s) => s === p.seat || pl.zones.hand.every(isPlaceholder))), 'nobody sees another hand');

  const stranger = new Phone('user_not_seated', 'stranger', []);
  const refused = await stranger.connect(matchId).catch((e) => ({ t: 'error', message: String(e) }));
  check(refused.t === 'error', 'a user without a seat is refused');

  const [A, B] = phones;
  console.log('\n1. Draw, shuffle, look at top N, search');
  for (const p of phones) await p.events({ type: 'keep', seat: p.seat });
  await sleep(100);
  check(A.view!.phase === 'playing', 'everyone kept: turn 1');
  let r = await A.events({ type: 'draw', seat: A.seat, count: 1 });
  await sleep(50);
  check(r.t === 'update' && A.me().zones.hand.length === 8, 'A draws: A sees 8 real cards');
  check(B.view!.players[A.seat].zones.hand.length === 8 && B.view!.players[A.seat].zones.hand.every(isPlaceholder), 'B sees A at 8 cards, none named');
  r = await A.events({ type: 'shuffle', seat: A.seat, order: [] });
  check(r.t === 'update', 'A shuffles (server-side)');
  r = await A.act({ kind: 'peek', what: { top: 3 } });
  const top3 = A.me().zones.library.slice(0, 3);
  check(top3.every((id) => !isPlaceholder(id) && A.view!.cards[id]), 'A looks at the top 3 and sees them');
  check(B.view!.players[A.seat].zones.library.every(isPlaceholder), 'B does not');
  r = await A.events({ type: 'move', seat: A.seat, iids: [top3[0]], to: 'library', where: 'bottom' });
  check(A.me().zones.library.at(-1) === top3[0], 'A puts one on the bottom');
  await A.act({ kind: 'peek', what: null });
  check(A.me().zones.library.every(isPlaceholder), 'done looking: A’s library is hidden again');
  await A.act({ kind: 'peek', what: 'all' });
  const lib = A.me().zones.library;
  check(lib.every((id) => !isPlaceholder(id)), `A searches: sees all ${lib.length} library cards`);
  const tutor = lib[Math.floor(lib.length / 2)];
  await A.events({ type: 'move', seat: A.seat, iids: [tutor], to: 'hand' });
  check(A.me().zones.hand.includes(tutor), 'A tutors a card to hand');
  await A.events({ type: 'shuffle', seat: A.seat, order: [] });
  check(A.me().zones.library.every(isPlaceholder), 'shuffle ends the search');
  const played = A.me().zones.hand[0];
  await A.events({ type: 'move', seat: A.seat, iids: [played], to: 'battlefield' });
  await sleep(50);
  // Each seat has names of its own for the cards (docs/ENGINE_CARD_NAMES.md); every card here is a different one, so what it is finds it again.
  const fieldOf = (p: Phone) => p.view!.players[A.seat].zones.battlefield.map((iid) => p.view!.cards[iid]?.defId);
  check(fieldOf(B).includes(A.view!.cards[played].defId) && !B.view!.cards[played], 'B sees the card A played, under a name of its own');
  for (const p of phones) recordVisibility(p);

  console.log('\n2. Disconnect and reconnect');
  const bHandBefore = JSON.stringify(B.me().zones.hand);
  B.close();
  await sleep(100);
  await A.events({ type: 'draw', seat: A.seat, count: 2 });
  await A.events({ type: 'life', seat: B.seat, delta: -5 });
  await A.events({ type: 'move', seat: A.seat, iids: [A.me().zones.hand[0]], to: 'battlefield' });
  await B.connect(matchId);
  await sleep(50);
  check(B.view!.players[B.seat].life === 35, 'B comes back to 35 life (changed while away)');
  check(JSON.stringify(B.me().zones.hand) === bHandBefore, 'B’s hand is unchanged');
  check(fieldOf(B).length === 2 && JSON.stringify(fieldOf(B)) === JSON.stringify(fieldOf(A)), 'B sees A’s battlefield as it is now');
  check(B.view!.players[A.seat].zones.hand.length === A.me().zones.hand.length, 'B sees A’s hand size');

  console.log('\n3. Seat takeover');
  const A2 = new Phone(A.user, 'seat0-tablet', frames[0]);
  await sleep(100);
  const aDrift = strip(A.view!);
  await A2.connect(matchId);
  await sleep(100);
  check(A.inbox.some((m) => m.t === 'replaced') && A.closedWith === 4001, 'the first device hears "replaced" and is closed (4001)');
  check(strip(A2.view!) === aDrift, 'the new device starts exactly where the old one was');
  r = await A2.events({ type: 'draw', seat: A2.seat, count: 1 });
  check(r.t === 'update', 'the new device plays the seat');
  phones[0] = A2;

  console.log(`\n4. ${STEPS} random actions, then compare every phone with a fresh view`);
  let rejects = 0;
  for (let i = 0; i < STEPS; i++) {
    const p = phones[Math.floor(Math.random() * phones.length)];
    const res = await p.act(randomAction(p));
    if (res.t === 'reject') rejects++;
    await sleep(2);
    for (const q of phones) recordVisibility(q);
  }
  await sleep(200);
  console.log(`  (${rejects} requests refused as impossible, which is fine)`);
  for (const p of phones) {
    const patched = strip(p.view!);
    const fresh = new Phone(p.user, `${p.label}-check`, frames[p.seat]);
    await fresh.connect(matchId);
    check(strip(fresh.view!) === patched, `${p.label}: view built from updates = fresh view (no drift)`);
    phones[p.seat] = fresh;
  }

  console.log('\n5. Recorded traffic holds no other seat’s hidden cards');
  for (let s = 0; s < SEATS; s++) {
    const traffic = frames[s].join('\n');
    writeFileSync(join(OUT, `traffic-seat${s}.jsonl`), frames[s].join('\n') + '\n');
    let leaks = 0;
    for (let o = 0; o < SEATS; o++) {
      if (o === s) continue;
      for (const d of everHidden[o].defs) {
        if (!everPublic.defs.has(d) && traffic.includes(`"${d}"`)) {
          leaks++;
          console.log(`    seat ${s} received ${d}, which seat ${o} only ever held hidden`);
        }
      }
      for (const iid of everHidden[o].names) {
        if (traffic.includes(`"${iid}"`)) {
          leaks++;
          console.log(`    seat ${s} received ${iid}, which is seat ${o}'s name for a card`);
        }
      }
    }
    const kb = Math.round(traffic.length / 1024);
    check(leaks === 0, `seat ${s}: ${frames[s].length} frames (${kb} KB), ${leaks} leaks — checked against ${[...everHidden].reduce((n, h, o) => (o === s ? n : n + h.defs.size), 0)} hidden cards`);
  }
  // Also: no shuffle order ever reaches a phone.
  const orders = frames.flat().filter((f) => /"order":\["/.test(f)).length;
  check(orders === 0, 'no shuffle or mulligan order in any frame');

  for (const p of phones) p.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
