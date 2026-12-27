/**
 * Games played through the table server's gate (game/alias.ts), by computers that know nothing but what a phone is sent: they
 * read the messages, decide on that, and answer in the names they were given. The tables, the engine and the gate are the server's.
 *
 *   npx tsx rules/scripts/phones.ts [--two 20] [--four 10] [--seed 7001] [--turns 14] [--shard 0/1]
 *
 * It fails when a phone's action names a card the gate doesn't know (one that can't be tapped), when an id of the table's own is
 * in anything sent, when a table put together from patches isn't the one a phone that connects now would get, when a name
 * changes for no reason, and when a card a seat lost sight of comes back under the name it had.
 */
import { AliasedTable, mapIds } from '@/game/alias';
import { TableEngine, type ClientAction, type ServerMessage } from '@/game/engine';
import { apply } from '@/game/core';
import type { SeatId, TableState } from '@/game/types';
import { applyPatch, viewFor } from '@/game/view';
import { aiToMove, waitingOn } from '@/rules/ai/driver';
import { mulliganStep } from '@/rules/ai/mulligan';
import { AiPlayer } from '@/rules/ai/player';
import { rngOf } from '@/rules/ai/types';
import { defaultAnswer } from '@/rules/engine/sandbox';
import RECORDS from '../data/records.json';
import { buildCatalog, type CouncilRecords } from '../engine/catalog';
import { snapshotOf, type RulesAction } from '../engine/live';
import { rulesPlug } from '../engine/server';
import { appDecks, tableDeckOf } from './judge-sim/decks';
import { theGames } from './stability/games';

const args = process.argv.slice(2);
const opt = (k: string, d: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const [shard, of] = opt('shard', '0/1').split('/').map(Number), TURNS = Number(opt('turns', '14'));
const listed = appDecks();
const problems = new Map<string, { n: number; first: string }>();
const said = (kind: string, what: string) => { const p = problems.get(kind) ?? { n: 0, first: what }; p.n++; problems.set(kind, p); };
const total = { games: 0, sent: 0, messages: 0, refused: 0, cameBack: 0, faceDown: 0 };

const PRINTED = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;
/** Any id in `x` that isn't a name the gate gave: whatever stands around it. */
const OWN = /(?<![A-Za-z0-9])c(?!9900\d)\d{1,7}(?!\d)/;
function own(x: unknown, path = ''): string | null {
  // (A printed card's own number, from another service.)
  if (typeof x === 'string') return OWN.test(x.replace(PRINTED, '')) ? `${path}: ${x.slice(0, 120)}` : null;
  if (!x || typeof x !== 'object') return null;
  for (const [k, v] of Object.entries(x)) {
    if (['defs', 'def', 'oracleText', 'imageNormal', 'imageSmall'].includes(k)) continue;
    if (OWN.test(k.replace(PRINTED, ''))) return `${path}: key ${k}`;
    const r = own(v, Array.isArray(x) ? `${path}[]` : `${path}.${k}`);
    if (r) return r;
  }
  return null;
}
/** The same thing whatever order its keys are in. */
const flat = (x: unknown): string => JSON.stringify(x, (_k, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([, y]) => y !== undefined).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
const placeOf = (t: TableState, iid: string) => { for (const p of t.players) for (const [z, l] of Object.entries(p.zones)) if ((l as string[]).includes(iid)) return `${z}${t.cards[iid].faceDown ? ' down' : ''}`; return ''; };

theGames(listed.length, Number(opt('two', '20')), Number(opt('four', '10')), Number(opt('seed', '7001'))).filter((_, i) => i % of === shard).forEach((g) => {
  const decks = g.decks.map((i) => tableDeckOf(listed[i]).deck), rng = rngOf(g.seed), key = `${g.seats}-${g.seed}`;
  const catalog = buildCatalog(decks.map((d, seat) => ({ seat, defs: [...d.commanders, ...d.library.map((l) => l.def)] })), RECORDS as unknown as CouncilRecords);
  const engine = TableEngine.create(decks.map((deck, i) => ({ name: `Seat ${'ABCD'[i]}`, deck })), rng, rulesPlug(catalog, rng));
  engine.start(new Date(0));
  let gate = new AliasedTable(engine, rngOf(g.seed + 1));
  const views = decks.map((_, s) => (gate.welcome(s) as Extract<ServerMessage, { t: 'welcome' }>).view);
  const players = decks.map((_, i) => new AiPlayer(i, catalog.behaviourOf, { rng: rngOf(g.seed * 31 + i) }));
  let n = 0;
  const at = () => `${key} step ${n}, turn ${engine.state.turn} ${engine.state.step ?? engine.state.phase}`;
  /** Names this seat's cards had when it last lost sight of them, and the table that was. */
  const gone = decks.map(() => new Map<string, string>());
  const send = (seat: SeatId, action: ClientAction): string | null => {
    const before = engine.state, peeked = engine.peeksData, had = JSON.parse(JSON.stringify(gate.book)) as AliasedTable['book'];
    const mine = new Set(Object.values(had[String(seat)]).map((x) => x.name));
    mapIds(action, (a) => { if (!mine.has(a)) said('a name nobody was given', `${at()}: ${a} in ${JSON.stringify(action).slice(0, 300)}`); return a; });
    total.sent++;
    const { messages, entries } = gate.handle(seat, action, String(n));
    for (const [v, m] of messages) {
      total.messages++;
      const bad = own({ ...m, lines: undefined });
      if (bad) said("the table's own id", `${at()}, to ${v}: ${bad}`);
    }
    const m = messages.get(seat)!;
    if (m.t === 'reject') { total.refused++; return m.reason; }
    n++;
    const tables = [before, ...entries.map(((t) => (e: (typeof entries)[number]) => (t = apply(t, e.event)))(before))] as TableState[];
    for (const v of views.keys()) {
      const u = messages.get(v);
      if (u?.t === 'update') views[v] = applyPatch(views[v], JSON.parse(JSON.stringify(u.patch)));
      if (n % 7 === 0) {
        const w = (new AliasedTable(engine, rng, JSON.parse(JSON.stringify(gate.book))).welcome(v) as Extract<ServerMessage, { t: 'welcome' }>).view;
        const { defs: _a, ...x } = views[v], { defs: _b, ...y } = JSON.parse(JSON.stringify(w)) as TableState;
        if (flat(x) !== flat(y)) { const k = (Object.keys(y) as (keyof typeof y)[]).filter((f) => flat(x[f]) !== flat(y[f])); said('patches and the whole table differ', `${at()}, seat ${v}: ${k.join(', ')}`); }
      }
      const was = had[String(v)], now = gate.book[String(v)];
      let sees: TableState[] | null = null;
      for (const iid of Object.keys(now)) {
        const c = engine.state.cards[iid];
        if (c?.faceDown && views[v].cards[now[iid].name]?.defId !== c.defId) total.faceDown++;
        const old = gone[v].get(iid);
        if (!was[iid]) { if (old) { total.cameBack++; if (old === now[iid].name) said('came back under its old name', `${at()}, seat ${v}: ${iid}`); } continue; }
        const moved = placeOf(before, iid) !== placeOf(engine.state, iid);
        const same = was[iid].name === now[iid].name;
        if (!moved) { if (!same) said('a new name for a card that stayed', `${at()}, seat ${v}: ${iid}`); continue; }
        sees ??= tables.map((t) => viewFor(t, v));
        const unseen = tables.some((t, k) => k > 0 && t.cards[iid] && !sees![k].cards[iid]);
        if (!unseen && !same) said('a new name for a card that was followed', `${at()}, seat ${v}: ${iid} ${placeOf(before, iid)} → ${placeOf(engine.state, iid)}`);
        if (unseen && same && tables.some((t, k) => k > 0 && t.cards[iid] && !sees![k].cards[iid] && !peeked[v]?.includes(iid))) said('kept its name through a hidden place', `${at()}, seat ${v}: ${iid} ${tables.map((t) => placeOf(t, iid)).join(' → ')}`);
      }
      for (const iid of Object.keys(was)) if (!now[iid]) gone[v].set(iid, was[iid].name);
    }
    // Now and then the server restarts: the table and its names come back from storage.
    if (n % 40 === 0) gate = new AliasedTable(engine, rng, JSON.parse(JSON.stringify(gate.book)));
    return null;
  };
  for (; n < 4000 && engine.state.turn <= TURNS && engine.state.players.filter((p) => !p.lost).length > 1;) {
    const t = engine.state;
    if (t.phase === 'playing' && !t.rules) { const why = send(0, { kind: 'rules', action: { kind: 'start', flow: 'auto' } }); if (why) { said('no start', `${at()}: ${why}`); break; } continue; }
    const seat = waitingOn(t);
    if (seat === null || snapshotOf(t)?.stuck) { said('stopped', `${at()}`); break; }
    const view = views[seat], s = snapshotOf(view);
    if (!aiToMove(view, seat)) { said('the phone does not know it is its move', `${at()}, seat ${seat}`); break; }
    if (t.phase === 'mulligan') {
      const m = mulliganStep(view, seat, rng, (players[seat] as unknown as { plan?: never }).plan, catalog.behaviourOf);
      const why = m ? send(seat, { kind: 'events', events: m.events }) : 'nothing to do';
      if (why) { said('mulligan', `${at()}: ${why}`); break; }
      continue;
    }
    const q = s?.pending?.seat === seat ? s.private[String(seat)]?.question : undefined;
    const tries: RulesAction[] = [];
    if (!s?.pending && s?.stack.priority === null) tries.push({ kind: 'advance', seat, until: 'next_turn' });
    else { const d = players[seat].decide(view); if (d) tries.push(d); }
    tries.push(...(q ? [{ kind: 'answer', seat, answer: defaultAnswer(q, rng) }, { kind: 'cancel', seat }] : [{ kind: 'pass', seat }, { kind: 'cancel', seat }, { kind: 'advance', seat, until: 'next_turn' }]) as RulesAction[]);
    const whys: string[] = [];
    if (!tries.some((a) => { const why = send(seat, { kind: 'rules', action: a }); if (why) { whys.push(`${a.kind}: ${why}`); if (a === tries[0]) players[seat].noteRefusal(JSON.stringify(a), t.turn); } return !why; })) { said('no move taken', `${at()}, seat ${seat}: ${whys.join('; ')}`); break; }
    if (whys.length) said('refused (the engine)', `${at()}, seat ${seat}: ${whys[0]} ${JSON.stringify(tries[0]).slice(0, 200)}`);
  }
  total.games++;
  console.log(`${key}: turn ${engine.state.turn}, ${n} steps`);
});
console.log(JSON.stringify(total));
for (const [k, p] of problems) console.log(`${k}: ${p.n}, first: ${p.first}`);
const failed = [...problems.keys()].some((k) => k !== 'refused (the engine)');
console.log(failed ? 'FAILED' : 'PASSED');
process.exit(failed ? 1 : 0);
