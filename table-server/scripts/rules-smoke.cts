/**
 * Rules engine smoke test: two fake phones play a rules-engine game against `wrangler dev`
 * (port 8788, .dev.vars from .dev.vars.example). Host-only start, a cast seen by both, priority
 * round the table, a scry question shown to the asked seat only; combat with and without blocks,
 * a block declared by the defender and seen by the attacker before damage, commander damage.
 *
 *   npx wrangler dev --port 8788 --ip 127.0.0.1      # in one terminal
 *   ../node_modules/.bin/tsx scripts/rules-smoke.cts # in another (SMOKE_PORT=8789 for another port)
 */
// The port wrangler dev listens on: 8788 unless SMOKE_PORT says otherwise (several checkouts testing at once).
const BASE = `http://127.0.0.1:${process.env.SMOKE_PORT ?? 8788}`;
type Msg = { t: string; [k: string]: any };
const card = (name: string, typeLine: string, oracleText: string, pt?: [string, string]) => ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null });
const CARDS = [card('Opt', 'Instant', 'Scry 1.\nDraw a card.'), card('Shock', 'Instant', 'Shock deals 2 damage to any target.')];
const deck = (s: number) => ({ deckId: `d${s}`, name: `D${s}`, commanders: [], library: CARDS.map((def) => ({ def, quantity: 20 })) });
const { applyPatch } = require('../../game/view');
class Phone {
  ws!: WebSocket; view: any = null; seat = -1; n = 0; table = ''; waiters: any[] = []; lines: string[] = [];
  constructor(public user: string) {}
  connect(id: string) { this.table = id; return new Promise<Msg>((res) => { this.ws = new WebSocket(`${BASE.replace('http', 'ws')}/t/${id}`); this.ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); if (m.t === 'welcome') { this.view = m.view; this.seat = m.seat; } if (m.t === 'update' && this.view) this.view = applyPatch(this.view, m.patch); if (m.t === 'update') this.lines.push(...(m.lines ?? []).map((l: any) => l.text)); for (const w of [...this.waiters]) if (w.p(m)) { this.waiters.splice(this.waiters.indexOf(w), 1); w.r(m); } }; this.ws.onopen = () => { this.ws.send(JSON.stringify({ t: 'hello', token: `dev:${this.user}`, lastSeq: 0, device: this.user })); this.wait((m: Msg) => m.t === 'welcome').then(res); }; }); }
  wait(p: (m: Msg) => boolean) { return new Promise<Msg>((r, j) => { const t = setTimeout(() => j(new Error('timeout')), 5000); this.waiters.push({ p, r: (m: Msg) => { clearTimeout(t); r(m); } }); }); }
  act(action: unknown) { const id = `${this.user}-${++this.n}`; const w = this.wait((m) => (m.t === 'update' || m.t === 'reject') && m.ack === id); this.ws.send(JSON.stringify({ t: 'act', id, action })); return w; }
}
let fails = 0;
/** How many checks a whole run makes. Another number fails the run: a check that was passed over reads like one that found nothing. Change it with the checks. */
const EXPECTED = 143;
let checks = 0;
const check = (ok: unknown, what: string) => { checks++; console.log(`${ok ? '✓' : '✗'} ${what}`); if (!ok) fails++; };
/** The same checks at each of several tables, as many as chance asks for: each counts once, for all of them together. */
function overTables() {
  const all = new Map<string, { ok: boolean; what: string; n: number }>();
  return {
    check: (name: string, ok: unknown, what: string) => { const was = all.get(name); all.set(name, { ok: (was?.ok ?? true) && !!ok, what: was && !was.ok ? was.what : what, n: (was?.n ?? 0) + 1 }); },
    say: () => { for (const { ok, what, n } of all.values()) check(ok, `${what} (at ${n} ${n === 1 ? 'table' : 'tables'})`); },
  };
}
const setupTable = (tid: string, decks: any[], user: string) => fetch(`${BASE}/t/${tid}/setup`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-table-secret': 'local-setup-secret' }, body: JSON.stringify({ seats: decks.map((d, i) => ({ name: `P${i}`, userId: `${user}${i}`, deck: d })) }) });
/**
 * A card as one phone knows it. Every seat has names of its own for the cards (docs/ENGINE_CARD_NAMES.md), so a name read on one
 * phone finds nothing on another: look it up there by what that phone can see: whose zone it lies in, which zone, and what it is called.
 * Undefined unless exactly one fits (`name` null: a card that phone can't read).
 */
function on(p: Phone, seat: number, zone: string, name: string | null): string | undefined {
  const fits = (p.view.players[seat].zones[zone] ?? []).filter((i: string) => { const c = p.view.cards[i]; return c && (name === null ? c.defId === 'hidden' : p.view.defs[c.defId]?.name === name); });
  return fits.length === 1 ? fits[0] : undefined;
}
/** The roll for who goes first (103.1), as every phone at the table got it. */
function checkRoll(phones: Phone[], label: string, over?: ReturnType<typeof overTables>) {
  let k = 0;
  const check1 = (ok: unknown, what: string) => (over ? over.check(`roll ${k++}`, ok, what) : check(ok, what));
  const roll = phones[0].view.rules?.firstRoll;
  const first: [number, number][] = roll?.rounds?.[0] ?? [];
  const last: [number, number][] = roll?.rounds?.[roll.rounds.length - 1] ?? [];
  const top = Math.max(...last.map(([, r]) => r));
  check1(roll && first.length === phones.length && first.every(([, r]) => r >= 1 && r <= 20), `${label}every seat rolled a d20 (${JSON.stringify(roll?.rounds)})`);
  check1(roll && last.filter(([, r]) => r === top).length === 1 && last.find(([, r]) => r === top)![0] === roll.seat, `${label}the highest roll won, ties rolled again (seat ${roll?.seat})`);
  check1(phones.every((p) => p.view.activeSeat === roll?.seat && p.view.turn === 1 && p.view.step === 'main1' && p.view.rules?.firstRoll?.seat === roll?.seat), `${label}every phone has the winner in the first main phase of turn 1`);
  check1(phones.every((p) => p.lines.some((l) => new RegExp(`^P${roll?.seat} goes first\\. Rolls: `).test(l))), `${label}every phone reads who goes first in the log ("${phones[0].lines.find((l) => /goes first/.test(l))}")`);
  // 103.8a: two players, the starting player skips the first draw; 103.8c: more players, nobody does.
  const hands = phones.map((p) => p.view.players[p.seat].zones.hand.length);
  check1(hands.every((h, seat) => h === (phones.length > 2 && seat === roll?.seat ? 8 : 7)), `${label}turn 1 draw: hands ${hands.join('/')} (${phones.length > 2 ? 'the starting player drew, 103.8c' : 'two players: no first draw, 103.8a'})`);
}
/**
 * A two-seat table with the engine on and seat 0 on the play: the roll for who goes first is random,
 * so a table where seat 1 won it is left and another is set up (the scenarios below are written for seat 0).
 */
async function seated(decks: any[], user: string): Promise<[Phone, Phone]> {
  for (let tries = 0; tries < 40; tries++) {
    const tid = crypto.randomUUID();
    await setupTable(tid, decks, user);
    const [g, n] = [new Phone(`${user}0`), new Phone(`${user}1`)];
    await g.connect(tid); await n.connect(tid);
    for (const p of [g, n]) await p.act({ kind: 'events', events: [{ type: 'keep', seat: p.seat }] });
    await g.act({ kind: 'rules', action: { kind: 'start' } });
    await new Promise((r) => setTimeout(r, 100));
    if (g.view.activeSeat === 0) return [g, n];
    g.ws.close(); n.ws.close();
  }
  throw new Error('seat 0 never won the roll');
}
(async () => {
  for (let i = 0; i < 60; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  // ── Who goes first (103.1): the host starts the engine, every seat rolls, both phones read the result ──
  let a!: Phone, b!: Phone;
  const rolls = overTables();
  for (let tries = 0; tries < 40; tries++) {
    const id = crypto.randomUUID();
    const s = await setupTable(id, [deck(0), deck(1)], 'u');
    if (!tries) check(s.ok, `setup ${s.status}`);
    [a, b] = [new Phone('u0'), new Phone('u1')];
    await a.connect(id); await b.connect(id);
    // Push (build 1.1.0): a phone registers a token and says it went to the background; the table carries on.
    b.ws.send(JSON.stringify({ t: 'push', token: 'ExponentPushToken[smoketest00000000]', locale: 'es', enabled: true }));
    b.ws.send(JSON.stringify({ t: 'app', state: 'background' }));
    b.ws.send(JSON.stringify({ t: 'push', token: 'not a token' }));
    for (const p of [a, b]) await p.act({ kind: 'events', events: [{ type: 'keep', seat: p.seat }] });
    if (!tries) check(b.ws.readyState === 1, '[push] a token, the background and a bad token: the seat stays connected and acts');
    const r0 = await b.act({ kind: 'rules', action: { kind: 'start' } });
    if (!tries) check(r0.t === 'reject', `seat 1 can't start the engine (${r0.reason})`);
    const r1 = await a.act({ kind: 'rules', action: { kind: 'start' } });
    if (!tries) check(r1.t === 'update' && a.view.rules, 'host starts the engine; snapshot arrives');
    await new Promise((r) => setTimeout(r, 200));
    checkRoll([a, b], `[roll, table ${tries + 1}] `, rolls);
    const fake = await b.act({ kind: 'events', events: [{ type: 'starting_player', seat: 1, rounds: [] }] });
    rolls.check('fake', fake.t === 'reject', `[roll, table ${tries + 1}] a phone can't send its own roll (${fake.reason})`);
    // The rest of this scenario is written for seat 0 on the play: when seat 1 won the roll, another table.
    if (a.view.activeSeat === 0) break;
    a.ws.close(); b.ws.close();
  }
  rolls.say();
  // Four seats: a roll each (a tie for the highest rolls again), and the starting player draws on turn 1 (103.8c).
  {
    const tid = crypto.randomUUID();
    await setupTable(tid, [0, 1, 2, 3].map(deck), 'f');
    const phones = [0, 1, 2, 3].map((i) => new Phone(`f${i}`));
    for (const p of phones) await p.connect(tid);
    for (const p of phones) await p.act({ kind: 'events', events: [{ type: 'keep', seat: p.seat }] });
    await phones[0].act({ kind: 'rules', action: { kind: 'start' } });
    await new Promise((r) => setTimeout(r, 300));
    checkRoll(phones, '[roll, four seats] ');
    for (const p of phones) p.ws.close();
  }
  const shock = a.view.players[a.seat].zones.hand.find((i: string) => a.view.defs[a.view.cards[i]?.defId]?.name === 'Shock');
  await a.act({ kind: 'rules', action: { kind: 'cast', seat: 0, iid: shock, targets: { t0: [{ seat: 1 }] } } });
  await new Promise((r) => setTimeout(r, 200));
  check(b.view.rules?.stack?.items?.[0]?.source?.name === 'Shock', "the other phone sees Shock on the stack");
  await a.act({ kind: 'rules', action: { kind: 'pass', seat: 0 } });
  await b.act({ kind: 'rules', action: { kind: 'pass', seat: 1 } });
  await new Promise((r) => setTimeout(r, 200));
  check(a.view.players[1].life === 38 && b.view.players[1].life === 38, `Shock resolved on both phones (life ${b.view.players[1].life})`);
  const opt = b.view.players[b.seat].zones.hand.find((i: string) => b.view.defs[b.view.cards[i]?.defId]?.name === 'Opt');
  const show = (m: Msg) => console.log('   ', m.t, m.reason ?? '', JSON.stringify({ pri: b.view.rules?.stack?.priority, items: b.view.rules?.stack?.items?.map((i: any) => i.source.name), pending: b.view.rules?.pending }));
  // Ana raises a hand (no stop in Gabo's main phase otherwise), then Gabo passes: priority to Ana.
  check((await b.act({ kind: 'rules', action: { kind: 'hold', seat: 1 } })).t !== 'reject', '[hold] Ana raises a hand for her next priority');
  show(await a.act({ kind: 'rules', action: { kind: 'pass', seat: 0 } })); // priority to Ana
  show(await b.act({ kind: 'rules', action: { kind: 'cast', seat: 1, iid: opt } }));
  for (let k = 0; k < 3 && !b.view.rules?.pending; k++) {
    const who = b.view.rules?.stack?.priority;
    if (who === null || who === undefined) break;
    show(await (who === 0 ? a : b).act({ kind: 'rules', action: { kind: 'pass', seat: who } }));
  }
  await new Promise((r) => setTimeout(r, 200));
  const q = b.view.rules?.private?.['1']?.question;
  check(q?.kind === 'order_library' && b.view.cards[q.cards[0]], `Ana is asked to scry and sees the card (${q?.kind})`);
  check(!a.view.rules?.private?.['1'] && !(q && a.view.cards[q.cards[0]]) && !JSON.stringify(a.view.rules).includes('order_library'), "Gabo's phone gets neither the question nor the card");
  await b.act({ kind: 'rules', action: { kind: 'answer', seat: 1, answer: { top: q.cards, away: [] } } });
  await new Promise((r) => setTimeout(r, 200));
  check(!b.view.rules?.pending, 'answered; nothing pending');
  a.ws.close(); b.ws.close();

  // ── Combat at the table: Cobra attacks Ana (no blocker possible, then a blocker who says "No blocks") ──
  const COBRA = card('Cobra', 'Creature — Snake', 'Haste\nWhenever this creature deals combat damage to a player, you gain 1 life.', ['2', '2']);
  const SQUIRE = card('Squire', 'Creature — Human', '', ['1', '1']);
  for (const withBlocker of [false, true]) {
    const decks = [{ deckId: 'c0', name: 'C0', commanders: [], library: [{ def: COBRA, quantity: 40 }] }, { deckId: 'c1', name: 'C1', commanders: [], library: [{ def: withBlocker ? SQUIRE : CARDS[0], quantity: 40 }] }];
    const [g, n] = await seated(decks, 'c');
    const label = withBlocker ? '[blocker] ' : '[no blocker] ';
    const cobra = g.view.players[0].zones.hand[0];
    await g.act({ kind: 'rules', action: { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [cobra], to: 'battlefield' }] } });
    if (withBlocker) {
      const sq = n.view.players[1].zones.hand[0];
      await n.act({ kind: 'rules', action: { kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [sq], to: 'battlefield' }] } });
    }
    // Main 1 and beginning of combat: each phone passes; then Gabo is asked who attacks.
    for (let k = 0; k < 6 && !g.view.rules?.pending; k++) {
      const who = g.view.rules?.stack?.priority;
      await (who === 0 ? g : n).act({ kind: 'rules', action: { kind: 'pass', seat: who } });
    }
    const q0 = g.view.rules?.private?.['0']?.question;
    check(q0?.kind === 'choose_objects' && q0.among.includes(cobra), `${label}Gabo is asked who attacks`);
    await g.act({ kind: 'rules', action: { kind: 'answer', seat: 0, answer: [cobra] } });
    await new Promise((r) => setTimeout(r, 200));
    if (withBlocker) {
      const q1 = n.view.rules?.private?.['1']?.question;
      check(q1?.kind === 'choose_objects' && q1.none === 'No blocks', `${label}Ana is asked to block ("No blocks")`);
      await n.act({ kind: 'rules', action: { kind: 'answer', seat: 1, answer: [] } });
      await new Promise((r) => setTimeout(r, 200));
    } else check(!g.view.rules?.pending, `${label}nobody is asked to block`);
    // 508.2 / 509.2: whoever could respond (Ana holds an instant) gets priority after attackers and after blocks: pass it.
    for (let k = 0; k < 6 && (g.view.step === 'declare_attackers' || g.view.step === 'declare_blockers'); k++) {
      const who = g.view.rules?.stack?.priority;
      if (who === null || who === undefined || g.view.rules?.pending) {
        const q = n.view.rules?.private?.['1']?.question;
        if (q?.kind === 'choose_objects') { await n.act({ kind: 'rules', action: { kind: 'answer', seat: 1, answer: [] } }); await new Promise((r) => setTimeout(r, 100)); continue; }
        break;
      }
      await (who === 0 ? g : n).act({ kind: 'rules', action: { kind: 'pass', seat: who } });
      await new Promise((r) => setTimeout(r, 100));
    }
    check(g.view.step === 'combat_damage' && n.view.step === 'combat_damage', `${label}on to combat damage (${g.view.step} / ${n.view.step})`);
    check(g.view.players[1].life === 38 && n.view.players[1].life === 38, `${label}Ana took 2 on both phones (${g.view.players[1].life} / ${n.view.players[1].life})`);
    check(n.view.rules?.stack?.items?.[0]?.source?.name === 'Cobra', `${label}Cobra's damage trigger is on the stack on both phones`);
    for (let k = 0; k < 4 && g.view.step !== 'main2'; k++) {
      const who = g.view.rules?.stack?.priority;
      if (who === null || who === undefined) break;
      await (who === 0 ? g : n).act({ kind: 'rules', action: { kind: 'pass', seat: who } });
      await new Promise((r) => setTimeout(r, 100));
    }
    check(g.view.players[0].life === 41 && n.view.players[0].life === 41, `${label}the trigger resolved: Gabo 41 on both phones`);
    check(g.view.step === 'main2' && n.view.step === 'main2', `${label}combat finished by itself: main 2 (${g.view.step})`);
    g.ws.close(); n.ws.close();
  }
  // ── A block declared by the defender, seen by the attacker before damage (2/2 Cobra vs a 3/3 Wall) ──
  {
    const COBRA = card('Cobra', 'Creature — Snake', 'Haste', ['2', '2']);
    const WALL = card('Wall', 'Creature — Wall', '', ['3', '3']);
    const decks = [{ deckId: 'b0', name: 'B0', commanders: [], library: [{ def: COBRA, quantity: 40 }] }, { deckId: 'b1', name: 'B1', commanders: [], library: [{ def: WALL, quantity: 40 }] }];
    const [g, n] = await seated(decks, 'b');
    const cobra = g.view.players[0].zones.hand[0];
    await g.act({ kind: 'rules', action: { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [cobra], to: 'battlefield' }] } });
    const wall = n.view.players[1].zones.hand[0];
    await n.act({ kind: 'rules', action: { kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [wall], to: 'battlefield' }] } });
    for (let k = 0; k < 6 && !g.view.rules?.pending; k++) {
      const who = g.view.rules?.stack?.priority;
      await (who === 0 ? g : n).act({ kind: 'rules', action: { kind: 'pass', seat: who } });
    }
    await g.act({ kind: 'rules', action: { kind: 'answer', seat: 0, answer: [cobra] } });
    await new Promise((r) => setTimeout(r, 200));
    const cobraN = on(n, 0, 'battlefield', 'Cobra'), wallG = on(g, 1, 'battlefield', 'Wall');
    check(cobraN && cobraN !== cobra && wallG && wallG !== wall, '[names] each phone has its own name for the Cobra and the Wall');
    check(cobraN && n.view.rules?.overlay?.combat?.attackers?.[0]?.iid === cobraN, '[block] Ana\'s phone sees Cobra attacking before she blocks');
    // (Gabo holds his next priority: the block is on the table before damage.)
    await g.act({ kind: 'rules', action: { kind: 'hold', seat: 0 } });
    await n.act({ kind: 'rules', action: { kind: 'answer', seat: 1, answer: [wall] } });
    await new Promise((r) => setTimeout(r, 200));
    const seen = g.view.rules?.overlay?.combat;
    check(wallG && seen?.attackers?.[0]?.blockedBy?.[0] === wallG && seen?.blockers?.[wallG]?.[0] === cobra, '[block] Gabo\'s phone sees the Wall blocking Cobra');
    check(g.view.step === 'declare_blockers' && !g.view.rules?.pending && (g.view.players[1].life === 20 || g.view.players[1].life === 40), `[block] no damage yet, and nothing to confirm (${g.view.step}, ${g.view.rules?.pending?.text ?? 'no question'})`);
    for (let k = 0; k < 4 && g.view.step === 'declare_blockers'; k++) { const who = g.view.rules.stack.priority; await (who === 0 ? g : n).act({ kind: 'rules', action: { kind: 'pass', seat: who } }); await new Promise((r) => setTimeout(r, 100)); }
    check(!g.view.rules?.pending && !n.view.rules?.pending, '[block] with nothing to divide nobody is asked anything');
    await new Promise((r) => setTimeout(r, 200));
    check(on(g, 0, 'graveyard', 'Cobra') === cobra && on(n, 0, 'graveyard', 'Cobra') === cobraN && on(n, 1, 'battlefield', 'Wall') === wall && on(g, 1, 'battlefield', 'Wall') === wallG, '[block] damage dealt: Cobra died, the Wall lives, on both phones, each under the name it had there');
    const dealt = n.view.rules?.overlay?.lastCombat?.dealt ?? n.view.rules?.overlay?.combat?.dealt;
    check(dealt?.length === 2 && dealt[0].sourceName === 'Cobra' && dealt[1].sourceName === 'Wall', `[block] what was dealt is on Ana's phone (${dealt?.map((d: any) => `${d.sourceName} ${d.amount}`).join(', ')})`);
    g.ws.close(); n.ws.close();
  }
  // ── Two attackers, each blocked by two: one question for all of their damage (rules/engine/live.ts askDamage) ──
  {
    const WURM = card('Wurm', 'Creature — Wurm', 'Haste', ['5', '9']), WALL = card('Wall', 'Creature — Wall', '', ['0', '3']);
    const decks = [{ deckId: 'v0', name: 'V0', commanders: [], library: [{ def: WURM, quantity: 40 }] }, { deckId: 'v1', name: 'V1', commanders: [], library: [{ def: WALL, quantity: 40 }] }];
    const [g, n] = await seated(decks, 'v');
    const wurms = g.view.players[0].zones.hand.slice(0, 2), walls = n.view.players[1].zones.hand.slice(0, 4), life = g.view.players[1].life;
    await g.act({ kind: 'rules', action: { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: wurms, to: 'battlefield' }] } });
    await n.act({ kind: 'rules', action: { kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: walls, to: 'battlefield' }] } });
    for (let k = 0; k < 6 && !g.view.rules?.pending; k++) { const who = g.view.rules?.stack?.priority; await (who === 0 ? g : n).act({ kind: 'rules', action: { kind: 'pass', seat: who } }); }
    await g.act({ kind: 'rules', action: { kind: 'answer', seat: 0, answer: wurms } }); await new Promise((r) => setTimeout(r, 200));
    await n.act({ kind: 'rules', action: { kind: 'answer', seat: 1, answer: walls } }); await new Promise((r) => setTimeout(r, 200));
    for (let k = 0; k < 6 && n.view.rules?.pending?.seat === 1; k++) { await n.act({ kind: 'rules', action: { kind: 'answer', seat: 1, answer: k < 2 ? 0 : 1 } }); await new Promise((r) => setTimeout(r, 100)); }
    const qa = () => g.view.rules?.private?.['0']?.question;
    check(qa()?.kind === 'divide' && qa().all?.length === 2 && qa().all.every((x: any) => wurms.includes(x.iid) && x.parts.length === 2 && x.parts.every((p: any) => g.view.players[1].zones.battlefield.includes(p.id))), `[divide] Gabo is asked once for both Wurms, with the names his phone has for the cards (${qa()?.all?.length ?? qa()?.kind})`);
    check(!n.view.rules?.private?.['0'] && n.view.rules?.pending?.seat === 0, "[divide] Ana's phone sees that he is asked, not his question");
    const bad = await g.act({ kind: 'rules', action: { kind: 'answer', seat: 0, answer: [[3, 2], [1, 1]] } });
    check(bad.t === 'reject' && /Wurm: divide exactly 5/.test(bad.reason), `[divide] a row that doesn't add up is refused (${bad.reason})`);
    await g.act({ kind: 'rules', action: { kind: 'answer', seat: 0, answer: [[3, 2], [2, 3]] } }); await new Promise((r) => setTimeout(r, 200));
    check(!g.view.rules?.pending && g.view.players[1].zones.graveyard.length === 2 && n.view.players[1].zones.graveyard.length === 2 && g.view.players[1].life === life, `[divide] one answer deals it all: a Wall of each Wurm's died on both phones (${n.view.players[1].zones.graveyard.length})`);
    g.ws.close(); n.ws.close();
  }

  // ── Tonight's table events by hand: phase out / in, a remembered choice, player counters, an emblem ──
  {
    const BEAR = card('Bear', 'Creature — Bear', '', ['2', '2']);
    const decks = [0, 1].map((i) => ({ deckId: `p${i}`, name: `P${i}`, commanders: [], library: [{ def: BEAR, quantity: 40 }] }));
    const [g, n] = await seated(decks, 'p');
    const bear = g.view.players[0].zones.hand[0];
    const manual = (p: Phone, events: unknown[]) => p.act({ kind: 'rules', action: { kind: 'manual', seat: p.seat, events } });
    await manual(g, [{ type: 'move', seat: 0, iids: [bear], to: 'battlefield' }]);
    await new Promise((r) => setTimeout(r, 200));
    const bearN = on(n, 0, 'battlefield', 'Bear')!;
    const out = await manual(g, [{ type: 'phase', seat: 0, iids: [bear], out: true }]);
    await new Promise((r) => setTimeout(r, 200));
    check(out.t === 'update' && bearN && n.view.players[0].zones.phased?.includes(bearN) && !n.view.players[0].zones.battlefield.includes(bearN), `[phase] the Bear phased out on the other phone (${out.reason ?? 'ok'})`);
    const theirs = await manual(n, [{ type: 'phase', seat: 1, iids: [bearN], out: false }]);
    check(theirs.t === 'reject', `[phase] Ana can't phase Gabo's Bear back in (${theirs.reason})`);
    const back = await manual(g, [{ type: 'phase', seat: 0, iids: [bear], out: false }]);
    await new Promise((r) => setTimeout(r, 200));
    check(back.t === 'update' && n.view.players[0].zones.battlefield.includes(bearN) && !(n.view.players[0].zones.phased ?? []).length, '[phase] and back in, on both phones');
    const ch = await manual(g, [{ type: 'choose', seat: 0, iid: bear, key: 'creature_type', value: 'Elf' }]);
    await new Promise((r) => setTimeout(r, 200));
    check(ch.t === 'update' && n.view.cards[bearN]?.chosen?.creature_type === 'Elf', `[choose] the chosen type shows on the other phone (${n.view.cards[bearN]?.chosen?.creature_type})`);
    const pc = await manual(g, [{ type: 'player_counter', seat: 0, kind: 'energy', delta: 2 }]);
    await new Promise((r) => setTimeout(r, 200));
    check(pc.t === 'update' && n.view.players[0].counters?.energy === 2, `[player counters] 2 energy on the other phone (${n.view.players[0].counters?.energy})`);
    const emblem = { id: 'token:Emblem — Test', name: 'Emblem — Test', typeLine: 'Emblem', oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: [] };
    const em = await manual(g, [{ type: 'token_create', seat: 0, def: emblem, count: 1, emblem: true }]);
    await new Promise((r) => setTimeout(r, 200));
    check(em.t === 'update' && n.view.players[0].zones.command.some((i: string) => n.view.defs[n.view.cards[i]?.defId]?.typeLine === 'Emblem'), '[emblem] the emblem is in the command zone on the other phone');
    // A token's picture (token_art): sent as a plain event, like the phone does after looking it up.
    const soldier = { id: 'token:custom:soldier:1/1:W', name: 'Soldier', typeLine: 'Token Creature — Soldier', oracleText: null, imageNormal: null, imageSmall: null, faces: null, power: '1', toughness: '1', colors: ['W'], madeBy: 'Test' };
    await manual(g, [{ type: 'token_create', seat: 0, def: soldier, count: 2 }]);
    const pic = 'https://cards.scryfall.io/normal/front/0/0/smoke.jpg';
    const ana = await n.act({ kind: 'events', events: [{ type: 'token_art', seat: 1, defId: soldier.id, imageNormal: pic, imageSmall: pic }] });
    check(ana.t === 'reject', `[token art] Ana can't change the picture of Gabo's tokens (${ana.reason})`);
    const art = await g.act({ kind: 'events', events: [{ type: 'token_art', seat: 0, defId: soldier.id, imageNormal: pic, imageSmall: pic }] });
    await new Promise((r) => setTimeout(r, 200));
    check(art.t === 'update' && n.view.defs[soldier.id]?.imageNormal === pic && g.view.defs[soldier.id]?.imageNormal === pic, `[token art] the Soldier tokens show their picture on both phones (${art.reason ?? 'ok'})`);
    const dz = await manual(g, [{ type: 'move', seat: 0, iids: [bear], to: 'graveyard', destroy: true }]);
    await new Promise((r) => setTimeout(r, 200));
    check(dz.t === 'update' && n.view.players[0].zones.graveyard.includes(bearN), '[destroy] a move marked destroy reaches the graveyard on the other phone');
    // By hand on another player's things (rules action by_hand, game/validate.ts validateByHand): allowed, logged with who did it; never a hidden card.
    const byHand = (p: Phone, events: unknown[], edit?: unknown) => p.act({ kind: 'rules', action: { kind: 'by_hand', seat: p.seat, events, ...(edit ? { edit } : {}) } });
    const bear2 = g.view.players[0].zones.hand[0];
    await manual(g, [{ type: 'move', seat: 0, iids: [bear2], to: 'battlefield' }]);
    await new Promise((r) => setTimeout(r, 200));
    const bear2N = on(n, 0, 'battlefield', 'Bear')!;
    const foreign = await byHand(n, [{ type: 'tap', seat: 1, iids: [bear2], tapped: true }]);
    check(foreign.t === 'reject' && !g.view.cards[bear2]?.tapped, `[names] Gabo's name for his Bear is no card on Ana's phone (${foreign.reason})`);
    const tapIt = await byHand(n, [{ type: 'tap', seat: 1, iids: [bear2N], tapped: true }, { type: 'counter', seat: 1, iid: bear2N, kind: '-1/-1', delta: 1 }]);
    await new Promise((r) => setTimeout(r, 200));
    check(tapIt.t === 'update' && g.view.cards[bear2]?.tapped && g.view.cards[bear2]?.counters?.['-1/-1'] === 1, `[by hand] Ana taps Gabo's Bear and puts a -1/-1 counter on it (${tapIt.reason ?? 'ok'})`);
    check(g.lines.some((l) => /^By hand: tapped P0's Bear/.test(l)), `[by hand] Gabo's log says Ana did it ("${g.lines.find((l) => /By hand/.test(l))}")`);
    const held = g.view.players[0].zones.hand.length;
    for (const [what, iid] of [['by what her phone shows there', n.view.players[0].zones.hand[0]], ["by Gabo's own name for it", g.view.players[0].zones.hand[0]]]) {
      const hidden = await byHand(n, [{ type: 'move', seat: 1, iids: [iid], to: 'graveyard' }]);
      check(iid && hidden.t === 'reject' && g.view.players[0].zones.hand.length === held, `[by hand] Ana can't touch a card in Gabo's hand, ${what} (${hidden.reason})`);
    }
    const steal = await byHand(n, [], { what: 'control', iid: bear2N, to: 1, until: 'end_of_turn' });
    await new Promise((r) => setTimeout(r, 200));
    check(steal.t === 'update' && g.view.cards[bear2]?.controller === 1, `[by hand] Ana gains control of the Bear until end of turn (${steal.reason ?? 'ok'})`);
    const life = await byHand(n, [{ type: 'life', seat: 0, delta: -2 }, { type: 'designation', seat: 0, which: 'monarch' }]);
    await new Promise((r) => setTimeout(r, 200));
    check(life.t === 'update' && g.view.monarch === 0, `[by hand] Ana makes Gabo the monarch and takes 2 life (${life.reason ?? 'ok'})`);
    const exiled = g.view.players[0].zones.hand[0];
    await manual(g, [{ type: 'move', seat: 0, iids: [exiled], to: 'exile' }]);
    await new Promise((r) => setTimeout(r, 200));
    const time = await manual(g, [{ type: 'counter', seat: 0, iid: g.view.players[0].zones.exile[0], kind: 'time', delta: 3 }]);
    await new Promise((r) => setTimeout(r, 200));
    check(time.t === 'update' && n.view.cards[n.view.players[0].zones.exile[0]]?.counters?.time === 3, `[suspend] Gabo puts 3 time counters on his card in exile (${time.reason ?? 'ok'})`);
    g.ws.close(); n.ws.close();
  }
  // ── Auto-pass, waiting info and commander damage: creature decks, no instants anywhere ──
  {
    const CMD = card('Cobra Commander', 'Legendary Creature — Snake', 'Haste', ['3', '3']);
    const BEAR = card('Bear', 'Creature — Bear', '', ['2', '2']);
    const decks = [
      { deckId: 'k0', name: 'K0', commanders: [CMD], library: [{ def: BEAR, quantity: 40 }] },
      { deckId: 'k1', name: 'K1', commanders: [], library: [{ def: BEAR, quantity: 40 }] },
    ];
    const [g, n] = await seated(decks, 'k');
    const cmd = g.view.players[0].zones.command[0];
    await g.act({ kind: 'rules', action: { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [cmd], to: 'battlefield' }] } });
    // One tap in main 1: Ana can't act (passed for her), nobody can act at the beginning of combat → "who attacks?".
    await g.act({ kind: 'rules', action: { kind: 'pass', seat: 0 } });
    await new Promise((r) => setTimeout(r, 200));
    const q = g.view.rules?.private?.['0']?.question;
    check(q?.kind === 'choose_objects' && q.among.includes(cmd), '[auto-pass] one tap in main 1 reaches "who attacks?" (Ana passed for)');
    check(n.view.rules?.pending?.seat === 0, "[waiting] Ana's phone knows the table waits for Gabo's answer");
    await g.act({ kind: 'rules', action: { kind: 'answer', seat: 0, answer: [cmd] } });
    await new Promise((r) => setTimeout(r, 200));
    // Ana's untapped Bear could block: she's asked; "No blocks" → damage, then combat runs on to main 2.
    if (n.view.rules?.pending?.seat === 1) await n.act({ kind: 'rules', action: { kind: 'answer', seat: 1, answer: [] } });
    await new Promise((r) => setTimeout(r, 200));
    const key = `0:${g.view.cards[cmd].defId}`;
    check(g.view.players[1].commanderDamage?.[key] === 3 && n.view.players[1].commanderDamage?.[key] === 3, `[commander damage] 3 from the commander on both phones (${n.view.players[1].commanderDamage?.[key]})`);
    check(g.view.step === 'main2' && n.view.step === 'main2', `[auto-pass] combat ran on to main 2 by itself (${g.view.step})`);
    // Not Ana's turn: the server refuses her moving the turn on, by the engine and by hand.
    // A raised hand: Ana can raise only her own; Gabo's phone sees it.
    const h0 = await n.act({ kind: 'rules', action: { kind: 'hold', seat: 0 } });
    check(h0.t === 'reject', `[hold] Ana can't raise Gabo's hand (${h0.reason})`);
    await n.act({ kind: 'rules', action: { kind: 'hold', seat: 1 } });
    await new Promise((r) => setTimeout(r, 200));
    check(JSON.stringify(g.view.rules?.holds) === '[1]', `[hold] Gabo's phone sees Ana's raised hand (${JSON.stringify(g.view.rules?.holds)})`);
    await n.act({ kind: 'rules', action: { kind: 'hold', seat: 1, on: false } });
    await new Promise((r) => setTimeout(r, 200));
    const r1 = await n.act({ kind: 'rules', action: { kind: 'advance', seat: 1, until: 'next_turn' } });
    check(r1.t === 'reject' && /active player/.test(r1.reason ?? ''), `[turn] Ana can't end Gabo's turn through the engine (${r1.reason})`);
    const r2 = await n.act({ kind: 'events', events: [{ type: 'next_turn', seat: 1 }] });
    check(r2.t === 'reject' && /active player/.test(r2.reason ?? ''), `[turn] nor by hand (${r2.reason})`);
    // By hand: Ana adds 18 more from Gabo's commander → 21 → she loses (704.6c), on both phones.
    await n.act({ kind: 'events', events: [{ type: 'commander_damage', seat: 1, to: 1, commander: key, delta: 18 }] });
    await new Promise((r) => setTimeout(r, 200));
    check(g.view.players[1].lost === 'commander_damage' && n.view.players[1].lost === 'commander_damage', `[commander damage] 21 by hand: Ana lost on both phones (${g.view.players[1].lost})`);
    g.ws.close(); n.ws.close();
  }
  // ── Third pass: mana kept apart, a Room's doors, an adventure, a face-down creature, seat checks ──
  {
    const cost = (c: ReturnType<typeof card>, manaCost: string, manaValue: number) => ({ ...c, manaCost, manaValue });
    const HEIRLOOM = cost(card('Heirloom', 'Artifact', '{T}: Add {G}. Spend this mana only to cast creature spells.'), '{1}', 1);
    const BEAR = cost(card('Bear', 'Creature — Bear', '', ['2', '2']), '{G}', 1);
    const ROOM = cost(card('Quiet Study // Grand Hall', 'Enchantment — Room // Enchantment — Room', 'When you unlock this door, you gain 3 life.\n//\nCreatures you control get +1/+1.'), '{1}{G} // {2}{G}', 5);
    const ROGUE = cost(card('Sly Rogue // Quick Theft', 'Creature — Faerie Rogue // Sorcery — Adventure', 'Flying\n//\nYou gain 3 life.', ['3', '1']), '{1}{G}{G} // {G}', 3);
    const SLIVER = cost(card('Qwov Sliver', 'Creature — Sliver', 'Morph {2}', ['3', '3']), '{3}{G}', 4);
    const mine = [HEIRLOOM, BEAR, ROOM, ROGUE, SLIVER];
    const decks = [
      { deckId: 'r0', name: 'R0', commanders: [], library: mine.map((def) => ({ def, quantity: 8 })) },
      { deckId: 'r1', name: 'R1', commanders: [], library: [{ def: BEAR, quantity: 40 }] },
    ];
    const [g, n] = await seated(decks, 'r');
    const rules = (p: Phone, action: unknown) => p.act({ kind: 'rules', action });
    const tick = () => new Promise((r) => setTimeout(r, 200));
    const inHand = (name: string) => g.view.players[0].zones.hand.find((i: string) => g.view.defs[g.view.cards[i]?.defId]?.name === name);
    // Draw by hand until one of each is in hand (the opening seven is random).
    for (let k = 0; k < 30 && !mine.every((c) => inHand(c.name)); k++) await rules(g, { kind: 'manual', seat: 0, events: [{ type: 'draw', seat: 0, count: 1 }] });
    check(mine.every((c) => inHand(c.name)), '[pass 3] one of each card in hand');
    const drain = async () => {
      for (let k = 0; k < 8 && g.view.rules?.stack?.items?.length && !g.view.rules?.pending; k++) {
        const who = g.view.rules?.stack?.priority;
        if (who === null || who === undefined) break;
        await rules(who === 0 ? g : n, { kind: 'pass', seat: who });
        await tick();
      }
    };
    // Mana kept apart from the pool (106.6): public, with its strings, on both phones; a creature spell spends it.
    const heirloom = inHand('Heirloom');
    await rules(g, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [heirloom], to: 'battlefield' }] });
    const tap = await rules(g, { kind: 'activate', seat: 0, iid: heirloom, index: 0 });
    await tick();
    const tied = n.view.rules?.tied?.['0']?.[0];
    check(tap.t === 'update' && tied?.mana?.G === 1 && tied?.only === 'creature spells' && !n.view.rules?.pool?.['0']?.G, `[tied mana] the other phone sees {G} kept apart, only for ${tied?.only} (${tap.reason ?? 'ok'})`);
    const bear = inHand('Bear');
    const c1 = await rules(g, { kind: 'cast', seat: 0, iid: bear });
    await tick();
    check(c1.t === 'update' && !(n.view.rules?.tied?.['0'] ?? []).length && n.view.rules?.stack?.items?.[0]?.source?.name === 'Bear', `[tied mana] it paid for the Bear: gone on both phones, the Bear is on the stack (${c1.reason ?? 'ok'})`);
    await drain();
    const bearN = on(n, 0, 'battlefield', 'Bear');
    check(bearN && on(g, 0, 'battlefield', 'Bear') === bear, '[tied mana] the Bear resolved on the other phone');
    // Seat checks for the newer actions: Ana can't modify, turn face up or unlock in Gabo's name.
    const m1 = await rules(n, { kind: 'modify', seat: 0, iids: [bearN], power: 5, toughness: 5, until: 'permanent' });
    const m2 = await rules(n, { kind: 'turn_face_up', seat: 0, iid: bearN });
    const m3 = await rules(n, { kind: 'unlock', seat: 0, iid: bearN, door: 0 });
    check([m1, m2, m3].every((m) => m.t === 'reject' && /not your seat/.test(m.reason ?? '')), `[seats] modify / turn face up / unlock for another seat are refused (${m1.reason})`);
    // A Room: one door cast, the other unlocked later (709.5e); both phones know which doors are open.
    const room = inHand('Quiet Study // Grand Hall');
    const c2 = await rules(g, { kind: 'cast', seat: 0, iid: room, info: { half: 0 }, pay: { self: true } });
    await tick();
    check(c2.t === 'update' && n.view.rules?.stack?.items?.[0]?.source?.name === 'Quiet Study', `[room] the door cast is named on the other phone's stack (${c2.reason ?? n.view.rules?.stack?.items?.[0]?.source?.name})`);
    await drain(); await drain();
    const roomN = on(n, 0, 'battlefield', 'Quiet Study // Grand Hall')!;
    check(n.view.cards[roomN]?.chosen?.door0 === '1' && !n.view.cards[roomN]?.chosen?.door1, '[room] it entered with that door unlocked and the other locked, on the other phone');
    const un = await rules(g, { kind: 'unlock', seat: 0, iid: room, door: 1, pay: { self: true } });
    await tick();
    check(un.t === 'update' && n.view.cards[roomN]?.chosen?.door1 === '1', `[room] the second door unlocked from the phone (${un.reason ?? 'ok'})`);
    await drain(); await drain();
    // An adventure: the card waits in exile, listed for both phones.
    const rogue = inHand('Sly Rogue // Quick Theft');
    const c3 = await rules(g, { kind: 'cast', seat: 0, iid: rogue, info: { half: 1 }, pay: { self: true } });
    await tick();
    await drain();
    const rogueN = on(n, 0, 'exile', 'Sly Rogue // Quick Theft');
    check(c3.t === 'update' && rogueN && n.view.rules?.adventures?.includes(rogueN) && g.view.rules?.adventures?.includes(rogue), `[adventure] exiled on an adventure, on the other phone (${c3.reason ?? 'ok'})`);
    // A creature cast face down: the other phone never learns what it is until it is turned face up.
    const sliver = inHand('Qwov Sliver');
    const c4 = await rules(g, { kind: 'cast', seat: 0, iid: sliver, info: { faceDown: 'morph' }, pay: { self: true } });
    await tick();
    await drain();
    const sliverN = on(n, 0, 'battlefield', null)!;
    const theirs = JSON.stringify([n.view.cards[sliverN], n.view.rules]);
    check(c4.t === 'update' && n.view.cards[sliverN]?.defId === 'hidden' && !n.view.cards[sliver] && !theirs.includes('Qwov'), `[face down] a nameless 2/2 on the other phone (${c4.reason ?? n.view.cards[sliverN]?.defId})`);
    check(g.view.defs[g.view.cards[sliver]?.defId]?.name === 'Qwov Sliver', '[face down] its controller still reads it');
    const up = await rules(g, { kind: 'turn_face_up', seat: 0, iid: sliver, pay: { self: true } });
    await tick();
    check(up.t === 'update' && n.view.defs[n.view.cards[sliverN]?.defId]?.name === 'Qwov Sliver', `[face down] turned face up: now the other phone reads it (${up.reason ?? 'ok'})`);
    g.ws.close(); n.ws.close();
  }
  // ── The table's auto-pass (flow): Ana is passed for on Gabo's Shock; with Hold: All she gets the stop, seen by both ──
  {
    // The roll for who goes first is random (103.1) and the checks are written for Gabo (seat 0) on the
    // play: with the auto-pass on, Ana on the play keeps priority in her own main phase, so Gabo could not
    // cast. A table where Ana won the roll is left and another is set up, as `seated` does.
    let g!: Phone, n!: Phone;
    for (let tries = 0; tries < 40; tries++) {
      const tid = crypto.randomUUID();
      await fetch(`${BASE}/t/${tid}/setup`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-table-secret': 'local-setup-secret' }, body: JSON.stringify({ seats: [0, 1].map((i) => ({ name: `P${i}`, userId: `f${i}`, deck: { deckId: `f${i}`, name: `F${i}`, commanders: [], library: [{ def: CARDS[1], quantity: 40 }] } })) }) });
      [g, n] = [new Phone('f0'), new Phone('f1')];
      await g.connect(tid); await n.connect(tid);
      for (const p of [g, n]) await p.act({ kind: 'events', events: [{ type: 'keep', seat: p.seat }] });
      await g.act({ kind: 'rules', action: { kind: 'start', flow: 'auto' } });
      await new Promise((r) => setTimeout(r, 200));
      if (g.view.activeSeat === 0) break;
      g.ws.close(); n.ws.close();
    }
    check(g.view.activeSeat === 0, '[flow] a table with Gabo on the play');
    check(n.view.rules?.flow === 'auto', '[flow] the table started with auto-pass, on both phones');
    const shocks = () => g.view.players[0].zones.hand.filter((i: string) => g.view.defs[g.view.cards[i]?.defId]?.name === 'Shock');
    const shock = async () => {
      const r = await g.act({ kind: 'rules', action: { kind: 'cast', seat: 0, iid: shocks()[0], pay: { self: true } } });
      await new Promise((res) => setTimeout(res, 150));
      if (g.view.rules?.pending) await g.act({ kind: 'rules', action: { kind: 'answer', seat: 0, answer: ['p1'] } });
      await g.act({ kind: 'rules', action: { kind: 'pass', seat: 0 } });
      await new Promise((res) => setTimeout(res, 200));
      return r;
    };
    if (shocks().length < 2) check(false, '[flow] Gabo has two Shocks in hand');
    else {
      await shock();
      // Targeted by default: a spell aimed at Ana stops her even on auto-pass (2026-12 "stop when something targets you").
      check(n.view.rules?.stack?.priority === 1 && n.view.rules?.stack?.items?.length === 1, '[flow] a Shock aimed at Ana stops her (targeted)');
      await n.act({ kind: 'rules', action: { kind: 'pass', seat: 1 } });
      await new Promise((r) => setTimeout(r, 200));
      check(!n.view.rules?.stack?.items?.length && n.view.players[1].life === 38, `[flow] her Pass resolved Shock (${n.view.players[1].life})`);
      await n.act({ kind: 'rules', action: { kind: 'hold', seat: 1, mode: 'all' } });
      await new Promise((r) => setTimeout(r, 150));
      check(JSON.stringify(g.view.rules?.holdAll) === '[1]', "[flow] Ana's Hold: All is public on Gabo's phone");
      await shock();
      check(n.view.rules?.stack?.priority === 1 && n.view.rules?.stack?.items?.length === 1, '[flow] with Hold: All Ana gets the stop');
      await n.act({ kind: 'rules', action: { kind: 'pass', seat: 1 } });
      await new Promise((r) => setTimeout(r, 200));
      check(n.view.players[1].life === 36 && JSON.stringify(g.view.rules?.holdAll) === '[1]', '[flow] her Pass resolved it, and Hold: All is still on');
      await n.act({ kind: 'rules', action: { kind: 'hold', seat: 1, mode: 'could' } });
      await new Promise((r) => setTimeout(r, 150));
      check(JSON.stringify(g.view.rules?.holdCould) === '[1]' && !g.view.rules?.holdAll, '[flow] Hold when I could answer takes its place');
      await n.act({ kind: 'rules', action: { kind: 'hold_end', seat: 1, when: 'always' } });
      await new Promise((r) => setTimeout(r, 150));
      check(JSON.stringify([g.view.rules?.holdEnd, n.view.rules?.holdEnd, g.view.rules?.holdCould]) === '[{"1":"always"},{"1":"always"},[1]]', `[flow] Hold before the turn ends goes on top of it (${JSON.stringify([g.view.rules?.holdEnd, n.view.rules?.holdEnd])})`);
    }
    g.ws.close(); n.ws.close();
  }

  // ── A question nothing in the hand can answer (rules/engine/asks.ts): asked all the same, unless its player chose to skip ──
  {
    const grove = card('Hidden Grove', 'Land', 'As this land enters, you may reveal a Forest card from your hand. If you don\'t, this land enters tapped.\n{T}: Add {G}.');
    const decks = [{ deckId: 'q0', name: 'Q0', commanders: [], library: [{ def: grove, quantity: 40 }] }, deck(1)];
    const [g, n] = await seated(decks, 'q');
    const tick = () => new Promise((r) => setTimeout(r, 200));
    const play = () => g.act({ kind: 'rules', action: { kind: 'play_land', seat: 0, iid: g.view.players[0].zones.hand[0] } });
    await play(); await tick();
    const q = g.view.rules?.private?.['0']?.question;
    check(q?.kind === 'choose_objects' && q.among.length === 0 && q.min === 0, `[nothing fits] Gabo is asked with nothing to show ("${q?.text}")`);
    check(n.view.rules?.pending?.seat === 0 && !n.view.rules?.private?.['0'], "[nothing fits] Ana's phone only knows that he is asked");
    const during = await g.act({ kind: 'rules', action: { kind: 'ask_setting', seat: 0, skip: true } });
    check(during.t === 'update' && g.view.rules?.pending?.seat === 0, `[nothing fits] he may choose "Skip" meanwhile: this question stays (${during.reason ?? 'ok'})`);
    await g.act({ kind: 'rules', action: { kind: 'answer', seat: 0, answer: [] } }); await tick();
    const first = on(n, 0, 'battlefield', 'Hidden Grove');
    check(!g.view.rules?.pending && first && n.view.cards[first].tapped, '[nothing fits] nothing shown: the land entered tapped, on both phones');
    check(JSON.stringify(g.view.rules?.skipAsks) === '[0]', `[nothing fits] and the setting counts from here (${JSON.stringify(g.view.rules?.skipAsks)})`);
    const forged = await n.act({ kind: 'rules', action: { kind: 'ask_setting', seat: 0, skip: false } });
    check(forged.t === 'reject', `[nothing fits] Ana can't change it for him (${forged.reason})`);
    await g.act({ kind: 'rules', action: { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.view.players[0].zones.battlefield[0]], to: 'graveyard' }] } });
    const again = new Phone(g.user); await again.connect(g.table);
    check(JSON.stringify(again.view.rules?.skipAsks) === '[0]', '[nothing fits] the table keeps it: a new connection reads the same');
    again.ws.close(); n.ws.close();
  }

  // ── A move by hand while a question is open (rules/engine/handAnswer.ts): it is the answer, or refused ──
  {
    const pay = card('Bargain Rite', 'Sorcery', 'Discard two cards, then draw a card.');
    const [g, n] = await seated([{ deckId: 'h0', name: 'H0', commanders: [], library: [{ def: pay, quantity: 40 }] }, deck(1)], 'h');
    const hand = () => g.view.players[0].zones.hand as string[];
    const drag = (iids: string[], to: string) => g.act({ kind: 'rules', action: { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids, to }] } });
    await g.act({ kind: 'rules', action: { kind: 'cast', seat: 0, iid: hand()[0], pay: { self: true } } });
    for (let k = 0; k < 6 && !g.view.rules?.pending && g.view.rules?.stack?.items?.length; k++) { const who = g.view.rules.stack.priority; await (who === 0 ? g : n).act({ kind: 'rules', action: { kind: 'pass', seat: who } }); await new Promise((r) => setTimeout(r, 100)); }
    const q = () => g.view.rules?.private?.['0']?.question;
    check(q()?.kind === 'choose_objects' && q().min === 2 && q().among.length === 6, `[by hand, asked] Gabo is asked to discard two ("${q()?.text}")`);
    // (From what is offered: the spell itself is still among the hand's cards while it resolves.)
    const held = hand().length, one = await drag([q().among[0]], 'graveyard');
    check(one.t === 'reject' && /asked to discard 2, not 1/.test(one.reason) && hand().length === held, `[by hand, asked] one dragged to the graveyard is refused (${one.reason ?? 'taken'})`);
    const gone = q().among[0];
    await drag([gone], 'exile'); await new Promise((r) => setTimeout(r, 100));
    check(q()?.among.length === 5 && !q().among.includes(gone), `[by hand, asked] one put into exile is offered no longer (${q()?.among.length} left)`);
    const two = await drag(q().among.slice(0, 2), 'graveyard'); await new Promise((r) => setTimeout(r, 200));
    check(two.t === 'update' && !g.view.rules?.pending && hand().length === 4 && n.view.players[0].zones.hand.length === 4 && n.view.players[0].zones.graveyard.length === 3, `[by hand, asked] two dragged there are the answer: nothing more is asked, one drawn (${two.reason ?? 'ok'}, hand ${hand().length})`);
    g.ws.close(); n.ws.close();
  }

  // ── Away (A-11): Ana's phone closes while the table waits on her; after the wait the host, only the host, passes for her ──
  {
    const [g, n] = await seated([deck(0), deck(1)], 'w');
    const sh = g.view.players[0].zones.hand.find((i: string) => g.view.defs[g.view.cards[i]?.defId]?.name === 'Shock');
    await g.act({ kind: 'rules', action: { kind: 'cast', seat: 0, iid: sh, targets: { t0: [{ seat: 1 }] }, pay: { self: true } } });
    await g.act({ kind: 'rules', action: { kind: 'pass', seat: 0 } });
    await new Promise((r) => setTimeout(r, 150));
    check(n.view.rules?.stack?.priority === 1, '[away] the table waits on Ana (her priority, Shock on the stack)');
    const own = await n.act({ kind: 'rules', action: { kind: 'act_for', seat: 1, for: 0 } });
    check(own.t === 'reject', `[away] Ana's phone can't act for the host (${own.reason})`);
    const here = await g.act({ kind: 'rules', action: { kind: 'act_for', seat: 0, for: 1 } });
    check(here.t === 'reject' && /at the table/.test(here.reason), `[away] nobody acts for Ana while she is here (${here.reason})`);
    await n.act({ kind: 'rules', action: { kind: 'hold', seat: 1, mode: 'all' } });
    const seen = g.wait((m) => m.t === 'presence' && Array.isArray(m.away) && m.away.includes(1));
    n.ws.close();
    check(!!(await seen.catch(() => null)), "[away] the host's phone hears that Ana is away");
    let r = await g.act({ kind: 'rules', action: { kind: 'act_for', seat: 0, for: 1 } });
    const wait = r.t === 'reject' ? Number(/wait (\d+) s/.exec(r.reason)?.[1] ?? 0) : 0;
    check(r.t === 'update' || wait > 0, `[away] too soon is refused with the time left (${r.reason ?? 'no wait set'})`);
    if (r.t === 'reject' && wait > 0 && wait <= 65) {
      await new Promise((res) => setTimeout(res, wait * 1000 + 300));
      r = await g.act({ kind: 'rules', action: { kind: 'act_for', seat: 0, for: 1 } });
    }
    await new Promise((res) => setTimeout(res, 150));
    check(r.t === 'update' && g.view.players[1].life === 38, `[away] the host passed for Ana: Shock resolved (${g.view.players[1].life})`);
    check((g.view.rules?.notes ?? []).some((x: string) => /passed priority for P1, who is away/.test(x)), '[away] the notes say who passed for whom');
    // Her hold is hers for the whole game (2026-12-26): set aside while she is away, hers again when she sits down.
    check(JSON.stringify(g.view.rules?.holdAll) === '[1]' && g.view.rules?.awayPass?.['1'] !== undefined, `[away] the host's pass left Ana's Hold: All (${JSON.stringify([g.view.rules?.holdAll, g.view.rules?.awayPass])})`);
    const back = new Phone(n.user);
    await back.connect(g.table);
    check(JSON.stringify(back.view.rules?.holdAll) === '[1]', "[away] back at the table, her phone shows Hold: All");
    await g.act({ kind: 'rules', action: { kind: 'pass', seat: 0 } });
    await new Promise((res) => setTimeout(res, 150));
    check(back.view.rules?.stack?.priority === 1 && !back.view.rules?.awayPass, `[away] and the next priority stops for her (${JSON.stringify([back.view.step, back.view.rules?.stack?.priority, back.view.rules?.awayPass])})`);
    back.ws.close();
    g.ws.close();
  }

  // ── Hidden and linked cards (2026-12-22): "look at the top card of your library any time", a top card revealed ──
  {
    const seer = card('Root Seer', 'Creature — Elf Druid', 'You may look at the top card of your library any time.\nYou may play lands from the top of your library.');
    const glade = card('Mossy Glade', 'Land', '{T}: Add {G}.');
    const stone = card('Grey Stone', 'Artifact', '');
    const mine = { deckId: 'lt0', name: 'LT0', commanders: [], library: [{ def: seer, quantity: 2 }, { def: glade, quantity: 2 }, { def: stone, quantity: 30 }] };
    const [g, n] = await seated([mine, deck(1)], 'lt');
    const named = (name: string) => [...g.view.players[0].zones.hand, ...g.view.players[0].zones.battlefield].find((i: string) => g.view.defs[g.view.cards[i]?.defId]?.name === name);
    const topOn = (p: Phone) => { const iid = p.view.players[0].zones.library[0]; return p.view.cards[iid] ? p.view.defs[p.view.cards[iid].defId]?.name : null; };
    check(topOn(g) === null, '[look top] without the permanent, Gabo\'s top card is hidden from him');
    let s1 = named('Root Seer');
    // Root Seer onto the battlefield by hand (from the hand, or found in the library by a search peek).
    if (!s1) { await g.act({ kind: 'peek', what: 'all' }); s1 = g.view.players[0].zones.library.find((i: string) => g.view.defs[g.view.cards[i]?.defId]?.name === 'Root Seer'); }
    const put = await g.act({ kind: 'rules', action: { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [s1], to: 'battlefield' }] } });
    await g.act({ kind: 'peek', what: null });
    await new Promise((r) => setTimeout(r, 150));
    check(put.t === 'update' && JSON.stringify(g.view.rules?.lookTop) === '[0]', `[look top] Root Seer out: the engine lets Gabo look (${put.reason ?? JSON.stringify(g.view.rules?.lookTop)})`);
    const first = topOn(g);
    check(!!first && topOn(n) === null, `[look top] Gabo's phone gets his top card (${first}), Ana's does not`);
    await g.act({ kind: 'rules', action: { kind: 'manual', seat: 0, events: [{ type: 'draw', seat: 0, count: 1 }] } });
    await new Promise((r) => setTimeout(r, 150));
    check(!!topOn(g) && topOn(n) === null && !g.view.cards[g.view.players[0].zones.library[1]], `[look top] after a draw: the new top only (${topOn(g)})`);
    await g.act({ kind: 'rules', action: { kind: 'manual', seat: 0, events: [{ type: 'top_revealed', seat: 0, on: true }] } });
    await new Promise((r) => setTimeout(r, 150));
    check(!!topOn(n) && topOn(n) === topOn(g), `[top revealed] Ana's phone gets Gabo's revealed top card (${topOn(n)})`);
    g.ws.close(); n.ws.close();
  }

  // ── A permanent another player takes until end of turn (2026-12-29): on the taker's battlefield on both phones, home as the turn ends ──
  {
    const beast = { deckId: 'tk1', name: 'TK1', commanders: [], library: [{ def: card('Tall Beast', 'Creature — Beast', '', ['5', '5']), quantity: 40 }] };
    const [g, n] = await seated([{ deckId: 'tk0', name: 'TK0', commanders: [], library: [{ def: card('Borrowed Beast', 'Sorcery', 'Gain control of target creature until end of turn.'), quantity: 40 }] }, beast], 'tk');
    const put = n.view.players[1].zones.hand[0];
    await n.act({ kind: 'rules', action: { kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [put], to: 'battlefield' }, { type: 'flip', seat: 1, iid: put, faceDown: true }] } });
    await new Promise((r) => setTimeout(r, 150));
    const lies = (p: Phone) => [0, 1].map((seat) => p.view.players[seat].zones.battlefield.length).join();
    const reads = (p: Phone, seat: number) => { const c = p.view.cards[p.view.players[seat].zones.battlefield[0]]; return c && p.view.defs[c.defId]?.name; };
    check(lies(g) === '0,1' && lies(n) === '0,1' && reads(g, 1) !== 'Tall Beast' && reads(n, 1) === 'Tall Beast', `[taken] Ana's face-down creature lies on her side on both phones, and only she reads it (${reads(g, 1)}, ${reads(n, 1)})`);
    const took = await g.act({ kind: 'rules', action: { kind: 'cast', seat: 0, iid: g.view.players[0].zones.hand[0], targets: { t0: [{ iid: g.view.players[1].zones.battlefield[0] }] }, pay: { self: true } } });
    for (let i = 0; i < 6 && lies(g) === '0,1'; i++) {
      const q = g.view.rules?.pending;
      const seat = q ? q.seat : g.view.rules?.stack?.priority;
      if (seat !== 0 && seat !== 1) break;
      await (seat === 0 ? g : n).act({ kind: 'rules', action: q ? { kind: 'answer', seat, answer: [g.view.players[1].zones.battlefield[0]] } : { kind: 'pass', seat } });
      await new Promise((r) => setTimeout(r, 60));
    }
    await new Promise((r) => setTimeout(r, 100));
    check(took.t === 'update' && lies(g) === '1,0' && lies(n) === '1,0', `[taken] Gabo takes it: on his side on both phones (${took.reason ?? `${lies(g)} ${lies(n)}`})`);
    check(reads(g, 0) === 'Tall Beast' && reads(n, 0) !== 'Tall Beast', `[taken] and now only he reads it (${reads(g, 0)}, ${reads(n, 0)})`);
    for (let i = 0; i < 30 && g.view.activeSeat === 0; i++) {
      const q = g.view.rules?.pending ?? n.view.rules?.pending, seat = q ? q.seat : g.view.rules?.stack?.priority;
      if (seat !== 0 && seat !== 1) break;
      await (seat === 0 ? g : n).act({ kind: 'rules', action: q ? { kind: 'answer', seat, answer: [] } : { kind: 'pass', seat } });
      await new Promise((r) => setTimeout(r, 60));
    }
    check(g.view.activeSeat === 1 && lies(g) === '0,1' && lies(n) === '0,1' && reads(g, 1) !== 'Tall Beast' && reads(n, 1) === 'Tall Beast', `[taken] the turn ends: back on her side, and only she reads it (${lies(g)} ${lies(n)}, ${reads(g, 1)}, ${reads(n, 1)})`);
    g.ws.close(); n.ws.close();
  }

  // ── Looking at another player's hand (A-17): by hand ("Show my hand to Gabo"), and a lasting effect; Cara sees nothing ──
  {
    const win = card('Mind Window', 'Enchantment', 'Your opponents play with their hands revealed.');
    const spy = card('Quiet Spy', 'Artifact', "You may look at each opponent's hand any time.");
    const mine = { deckId: 'hs0', name: 'HS0', commanders: [], library: [{ def: win, quantity: 20 }, { def: spy, quantity: 20 }] };
    const tid = crypto.randomUUID();
    await setupTable(tid, [mine, deck(1), deck(2)], 'hs');
    const [g, n, c] = [new Phone('hs0'), new Phone('hs1'), new Phone('hs2')];
    for (const p of [g, n, c]) await p.connect(tid);
    for (const p of [g, n, c]) await p.act({ kind: 'events', events: [{ type: 'keep', seat: p.seat }] });
    await g.act({ kind: 'rules', action: { kind: 'start' } });
    await new Promise((r) => setTimeout(r, 200));
    const shown = (p: Phone, seat: number) => p.view.players[seat].zones.hand.filter((i: string) => !i.startsWith('?') && p.view.cards[i]).length;
    const anaHand = () => n.view.players[1].zones.hand.length;
    check(shown(g, 1) === 0 && shown(c, 1) === 0, "[hand] Ana's hand starts hidden from Gabo and Cara");
    const forged = await g.act({ kind: 'rules', action: { kind: 'by_hand', seat: 0, events: [{ type: 'hand_shown', seat: 1, to: [0] }] } });
    check(forged.t === 'reject', `[hand] Gabo can't show Ana's hand to himself (${forged.reason})`);
    const plain = await g.act({ kind: 'events', events: [{ type: 'hand_shown', seat: 1, to: [0] }] });
    check(plain.t === 'reject', `[hand] nor as a plain table event (${plain.reason})`);
    const sh = await n.act({ kind: 'rules', action: { kind: 'by_hand', seat: 1, events: [{ type: 'hand_shown', seat: 1, to: [0] }] } });
    await new Promise((r) => setTimeout(r, 200));
    check(sh.t === 'update' && shown(g, 1) === anaHand() && anaHand() > 0, `[hand] Ana shows her hand to Gabo: his phone gets all ${anaHand()} cards (${shown(g, 1)})`);
    check(shown(c, 1) === 0, "[hand] Cara's phone gets none of Ana's cards");
    check(g.lines.concat(c.lines).some((l) => /Shows their hand to P0/.test(l)), '[hand] the log says Ana shows her hand to Gabo');
    await n.act({ kind: 'rules', action: { kind: 'by_hand', seat: 1, events: [{ type: 'hand_shown', seat: 1, to: [] }] } });
    await new Promise((r) => setTimeout(r, 200));
    check(shown(g, 1) === 0, '[hand] Ana stops: Gabo has placeholders again');
    // A lasting effect: Gabo's Quiet Spy (look at each opponent's hand any time): Gabo only.
    const findMine = (name: string) => g.view.players[0].zones.hand.find((i: string) => g.view.defs[g.view.cards[i]?.defId]?.name === name);
    const sp = findMine('Quiet Spy');
    if (sp) {
      await g.act({ kind: 'rules', action: { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [sp], to: 'battlefield' }] } });
      await new Promise((r) => setTimeout(r, 200));
      check(shown(g, 1) === anaHand() && shown(g, 2) > 0, `[hand] Quiet Spy out: Gabo looks at Ana's and Cara's hands (${shown(g, 1)}, ${shown(g, 2)})`);
      check(shown(c, 1) === 0 && shown(n, 2) === 0, "[hand] Quiet Spy: Cara doesn't see Ana's, Ana doesn't see Cara's");
      await g.act({ kind: 'rules', action: { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [sp], to: 'graveyard' }] } });
      await new Promise((r) => setTimeout(r, 200));
      check(shown(g, 1) === 0, '[hand] Quiet Spy gone: hidden again');
    } else check(false, '[hand] no Quiet Spy in the opening hand');
    // "Your opponents play with their hands revealed": every player sees Ana's and Cara's, nobody sees Gabo's.
    const w = findMine('Mind Window');
    if (w) {
      await g.act({ kind: 'rules', action: { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [w], to: 'battlefield' }] } });
      await new Promise((r) => setTimeout(r, 200));
      check(shown(g, 1) === anaHand() && shown(c, 1) === anaHand() && shown(n, 2) > 0, `[hand] Mind Window: Ana's hand is revealed to Gabo and Cara, Cara's to Ana (${shown(c, 1)}, ${shown(n, 2)})`);
      check(shown(n, 0) === 0 && shown(c, 0) === 0, "[hand] Mind Window: Gabo's own hand stays hidden");
    } else check(false, '[hand] no Mind Window in the opening hand');
    for (const p of [g, n, c]) p.ws.close();
  }

  // ── Presence per connection and the away clock (review 2026-12-22): the server stamps, the phones display ──
  {
    const tid = crypto.randomUUID();
    await setupTable(tid, [deck(0), deck(1)], 'pc');
    const [g, n] = [new Phone('pc0'), new Phone('pc1')];
    await g.connect(tid); await n.connect(tid);
    const awayOf = (m: Msg) => Array.isArray(m.away) && m.away.includes(1);
    let seen = g.wait((m) => m.t === 'presence' && awayOf(m));
    const before = Date.now();
    n.ws.send(JSON.stringify({ t: 'app', state: 'background' }));
    let pm = await seen.catch(() => null);
    check(!!pm, "[presence] Ana's only phone goes to the background: she is away");
    const st = pm?.awaySince?.['1'];
    check(typeof st === 'number' && typeof pm?.now === 'number' && st <= pm.now && Math.abs(st - before) < 60_000, `[away clock] the server stamped when she left, on its clock (since ${st}, now ${pm?.now})`);
    check(typeof pm?.waitMs === 'number' && pm.waitMs > 0, `[away clock] the server says its wait (${pm?.waitMs} ms)`);
    // A second phone signs in on Ana's seat (the newest wins, the old one is told it was replaced): she is here again.
    const n2 = new Phone('pc1');
    seen = g.wait((m) => m.t === 'presence' && !awayOf(m) && m.connected.includes(1));
    const replaced = n.wait((m) => m.t === 'replaced');
    await n2.connect(tid);
    check(!!(await replaced.catch(() => null)), '[presence] the older phone hears it was replaced');
    check(!!(await seen.catch(() => null)), '[presence] her new phone in the foreground: not away');
    // The old phone's socket closing changes nothing: her new phone is still here.
    await new Promise((r) => setTimeout(r, 300));
    const late = g.wait((m) => m.t === 'presence');
    try { n.ws.close(); } catch { /* already closed by the server */ }
    const lm = await late.catch(() => null);
    check(!lm || !awayOf(lm), '[presence] the replaced phone closing does not mark her away');
    // The new phone goes to the background: away again, stamped anew; back: here.
    seen = g.wait((m) => m.t === 'presence' && awayOf(m));
    n2.ws.send(JSON.stringify({ t: 'app', state: 'background' }));
    pm = await seen.catch(() => null);
    check(!!pm && typeof pm.awaySince?.['1'] === 'number', '[presence] her only phone in the background: away, with a stamp');
    seen = g.wait((m) => m.t === 'presence' && !awayOf(m));
    n2.ws.send(JSON.stringify({ t: 'app', state: 'active' }));
    check(!!(await seen.catch(() => null)), '[presence] back in the foreground: not away');
    g.ws.close(); n2.ws.close();
  }
  const short = checks !== EXPECTED;
  console.log(`${checks} checks made, ${EXPECTED} expected`);
  console.log(fails ? `${fails} FAILED` : short ? 'FAILED: not the checks that were expected (EXPECTED in this script)' : 'ALL GOOD');
  process.exit(fails || short ? 1 : 0);
})();
