// @ts-nocheck
/** Audit round 7, chunk b2: transcripts of the described plays. `npx tsx <this file> R7b-001 …` plays some, without ids all. */
import { Stage, play, STOCK, n, bf, perms, seenBy, topSeen, offered } from '../runnerKit';
import { STEPS } from '@/game/types';
import { altCosts } from '../../../engine/altCosts';
import { withGrantedAbilities } from '../../../engine/statics';
import { predefinedTokenDef } from '../../../engine/tokens';

if (process.argv.length > 2) process.env.ONLY = process.argv.slice(2).join(',');
/** The plain cards of the brief that the kit doesn't have. */
const lab = (name, typeLine, manaCost, manaValue, colors, more = {}) => ({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, manaCost, manaValue, colors, ...more });
const LAB = [
  lab('Lab Ox', 'Creature — Ox', '{2}{W}', 3, ['W'], { power: '3', toughness: '3' }),
  lab('Lab Kill', 'Instant', '{1}{B}', 2, ['B'], { oracleText: 'Destroy target creature.' }),
  lab('Lab Exile', 'Instant', '{1}{W}', 2, ['W'], { oracleText: 'Exile target creature.' }),
  lab('Lab Bounce', 'Instant', '{1}{U}', 2, ['U'], { oracleText: "Return target creature to its owner's hand." }),
  lab('Lab No', 'Instant', '{1}{U}', 2, ['U'], { oracleText: 'Counter target spell.' }),
  lab('Lab Wrath', 'Sorcery', '{2}{B}{B}', 4, ['B'], { oracleText: 'Destroy all creatures.' }),
];

/** The stage, with the lines about raising hands left out, passes in a row put on one line, and nobody attacking or blocking unless told. */
class S extends Stage {
  constructor(id, seats, opts = {}) { super(id, seats, { ...opts, extra: LAB }); this.note(`runner: turn ${this.t.turn}, ${this.t.players[this.t.activeSeat].name}'s ${this.t.step}`); }
  say_(l) {
    const no = l.match(/^# SCRIPT: "(.*)" is not offered$/); if (no) l = `# runner: ${this.t.cards[no[1]] ? this.name(no[1]) : no[1]} is not among what is offered`;
    if (/^> .*: (raises a hand|lowers the hand)$/.test(l) || /^  note: .*(holds? every priority|lowers? (?:their|your) hand|asks? to hold (?:their|your) next priority)$/.test(l)) return;
    const p = l.match(/^> (.*): pass$/);
    if (p) { (this.passes ??= []).push(p[1]); return; }
    if (/^> .*: (attacks with|blocks:)/.test(l)) l = l.replace(/→(\d)\b/g, (_, k) => `→${this.t.players[Number(k)]?.name}`).replace(/\bc\d+\b/g, (i) => (this.t.cards[i] ? this.name(i) : i));
    const st = l.match(/^  stack \(top last\): (.*); priority/);
    if (st) { if (st[1] === this.lastStack) return; this.lastStack = st[1]; }
    if (this.passes?.length) { const w = this.passes; this.passes = []; this.lines.push(''); console.log(`> pass: ${w.join(', ')}`); }
    this.lines.push(l); console.log(l);
  }
  act(a, label) { if (a.kind === 'cancel') this.taken = true; const r = super.act(a, label); if (!this.snap?.stack.items.length) this.lastStack = ''; return r; }
  /** By name as the stage does, and by id ('c12', 'c12:B') for one certain land. */
  sources(names, seat) {
    const mine = names.filter((x) => this.t.cards[x.split(':')[0]]);
    return [...mine.map((x) => { const [iid, color] = x.split(':'); const made = list(this, iid).flatMap((a, i) => (a.kind === 'activated' && a.isManaAbility ? [{ i, text: JSON.stringify(a) }] : [])); return { iid, index: (color ? made.find((m) => m.text.includes(`{${color}}`) || m.text.includes(`"${color}"`)) ?? made.find((m) => /any/.test(m.text)) : undefined)?.i ?? made[0]?.i ?? 0, ...(color ? { color } : {}) }; }), ...super.sources(names.filter((x) => !mine.includes(x)), seat)];
  }
  reply(say) {
    const p = this.snap?.pending, q = this.question;
    const has = p && q && this.rules.some((r) => (r.always || !r.used) && (r.seat === undefined || r.seat === p.seat) && (typeof r.when === 'string' ? q.text.includes(r.when) : r.when.test(q.text)));
    // An answer that names cards is ready and the engine first asks whether to do it at all: yes (the names wait for the next question).
    const first = p && q && say === undefined && this.rules.find((r) => (r.always || !r.used) && (r.seat === undefined || r.seat === p.seat) && (typeof r.when === 'string' ? q.text.includes(r.when) : r.when.test(q.text)));
    if (first && q.kind === 'may' && typeof first.say !== 'boolean' && typeof first.say !== 'function') return super.reply(true);
    if (p && q && say === undefined && !has && q.kind === 'choose_objects' && /(attack .*|block )with which creatures/i.test(q.text)) return super.reply({ raw: [] });
    return super.reply(say);
  }
}
const nm = (s, seat) => s.t.players[seat]?.name ?? '-';
const lives = (s) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}`).join(', ')}`);
const who = (s) => s.note(`turn ${s.t.turn} ${s.t.step}, active ${nm(s, s.t.activeSeat)}, priority ${s.snap?.stack.priority == null ? '-' : nm(s, s.snap.stack.priority)}`);
const inz = (s, name, z, seat = 0) => s.t.players[seat].zones[z].find((i) => s.name(i) === name || s.name(i).split(' // ').includes(name));
const zone = (s, z, seat = 0) => s.note(`${nm(s, seat)} ${z}: ${s.t.players[seat].zones[z].map((i) => `${s.name(i)}${s.t.cards[i].faceDown ? ' (face down)' : ''}${Object.entries(s.t.cards[i].counters).filter(([, v]) => v).map(([k, v]) => ` ${k}×${v}`).join('')}`).join(', ') || 'empty'}`);
const zones = (s, z) => { for (const p of s.t.players) zone(s, z, p.seat); };
const lib = (s, seat = 0, k = 8) => s.note(`${nm(s, seat)} library (${s.t.players[seat].zones.library.length} cards), top first: ${s.t.players[seat].zones.library.slice(0, k).map((i) => s.name(i)).join(', ')}; the last ones: ${s.t.players[seat].zones.library.slice(-7).map((i) => s.name(i)).join(', ')}`);
const float = (s) => s.note(`floating mana: ${JSON.stringify(s.snap?.pool ?? {})}${s.snap?.tied && Object.values(s.snap.tied).some((x) => x.length) ? ` tied ${JSON.stringify(s.snap.tied)}` : ''}`);
const view = (s) => ({ table: s.t, overlay: s.snap!.overlay });
const list = (s, iid) => { const c = s.t.cards[iid], b = s.behaviourOf(c.copyOf ?? c.defId); return withGrantedAbilities(view(s), s.behaviourOf, iid, b)?.faces[c.faceIndex ?? 0]?.abilities ?? b?.faces[0]?.abilities ?? []; };
const abs = (s, iid) => { s.note(`abilities of ${s.name(iid)}: ${list(s, iid).map((a, i) => `#${i} ${JSON.stringify(a).slice(0, 170)}`).join('\n#     ') || 'none'}`); };
/** Everything the engine says about a card now. */
const ch = (s, iid, title = '') => {
  if (!iid || !s.t.cards[iid]) { s.note(`${title} (not there)`); return; }
  const c = s.t.cards[iid], z = s.zoneOf(iid);
  if (z !== 'battlefield') { s.note(`${title ? `${title}: ` : ''}${s.name(iid)} is in ${z ?? 'no zone'}`); return; }
  s.note(`${title ? `${title}: ` : ''}${s.name(iid)}${c.copyOf ? ` (copy of ${s.t.defs[c.copyOf]?.name ?? c.copyOf})` : ''}: ${JSON.stringify(s.chars(iid), (k, v) => (['iid', 'tapped', 'faceDown', 'counters', 'commander', 'isToken', 'controller', 'owner'].includes(k) || v === false || (Array.isArray(v) && !v.length) ? undefined : v))}; counters ${JSON.stringify(c.counters)}; ${c.tapped ? 'tapped' : 'untapped'}; damage ${s.snap?.overlay.damage?.[iid] ?? 0}; controller ${nm(s, c.controller)}, owner ${nm(s, c.owner)}${c.isToken ? '; token' : ''}${c.faceDown ? '; face down' : ''}${c.attachedTo ? `; on ${s.name(c.attachedTo)}` : ''}${c.chosen ? `; chosen ${JSON.stringify(c.chosen)}` : ''}`);
};
/** Every permanent this seat controls, in whoever's part of the table it lies. */
const mineAll = (s, seat = 0) => s.t.players.flatMap((p) => p.zones.battlefield).filter((i) => s.t.cards[i].controller === seat);
const others = (s, seat = 0) => { for (const i of mineAll(s, seat)) if (!/^(Mountain|Forest|Plains|Island|Swamp)$/.test(s.name(i))) ch(s, i); };
const lands = (s, seat = 0) => s.note(`${nm(s, seat)} lands: ${mineAll(s, seat).filter((i) => /Land/.test(s.t.defs[s.t.cards[i].defId].typeLine) || /Land/i.test(JSON.stringify(s.chars(i)?.types ?? ''))).map((i) => `${s.name(i)}${s.t.cards[i].tapped ? ' (tapped)' : ''}`).join(', ')}`);
const combat = (s) => s.note(`combat now: ${JSON.stringify(s.snap?.overlay.combat ?? null, (_, v) => (typeof v === 'string' && s.t.cards[v] ? `${s.name(v)}<${v}>` : v))}`);
const costs = (s, iid, seat = 0, how = {}) => { let l; try { l = s.cost(iid, seat, how)?.lines.join(' '); } catch (e) { l = `(${e.message})`; } let a = ''; try { a = altCosts(view(s), s.behaviourOf, seat, iid).map((x) => `${x.alt}: ${x.label}${x.mana ? ` ${x.mana}` : ''}`).join(' | '); } catch { /* none */ } s.note(`cost of ${s.name(iid)} (in ${s.zoneOf(iid)}) for ${nm(s, seat)}${Object.keys(how).length ? ` ${JSON.stringify(how)}` : ''}: ${l}; other ways to cast it: ${a || 'none'}`); };

const up = (s, seats) => { for (const p of s.t.players) if (!p.lost && (!seats || seats.includes(p.seat))) s.act({ kind: 'hold', seat: p.seat, mode: 'all' }, 'raises a hand'); };
const down = (s) => { for (const p of s.t.players) if (!p.lost) s.act({ kind: 'hold', seat: p.seat, on: false }, 'lowers the hand'); };
/** Everybody passes once, hands raised, so exactly one thing happens: the top of the stack resolves, or the step ends. */
const around = (s) => {
  if (s.crashed || s.snap?.stuck) return;
  const sig = () => `${s.t.turn} ${s.t.step} ${(s.snap?.stack.items ?? []).map((i) => i.id).join()}`;
  const was = sig();
  if (s.snap?.pending) { s.replies(); if (sig() !== was) return; }
  const alive = s.t.players.filter((p) => !p.lost).length;
  for (let k = 0; k < alive && !s.crashed && !s.snap?.stuck; k++) {
    up(s);
    const pr = s.snap?.stack.priority;
    if (pr == null) { const next = STEPS[(STEPS.indexOf(s.t.step) + 1) % STEPS.length]; s.act({ kind: 'advance', seat: s.t.activeSeat, until: next }, `goes on to ${next}`); s.replies(); return; }
    s.act({ kind: 'pass', seat: pr }, 'pass'); s.replies();
    if (sig() !== was) return;
  }
};
/** Answers for the questions of what `f` does, by their words; taken away again when `f` is over. */
const W = (s, asks, f) => {
  const mine = asks.map(([when, say, seat, always]) => ({ when, say, seat, always }));
  s.rules.unshift(...mine);
  f();
  s.rules = s.rules.filter((r) => !mine.includes(r));
  for (const r of mine) if (!r.used) s.note(`runner: an answer was ready for a question like ${r.when}, but no such question came up here`);
};
/** Resolve the top of the stack. */
const res = (s, title = 'resolved', asks = []) => { if (!s.snap?.stack.items.length && !s.snap?.pending) { s.note(`runner: nothing is on the stack (${title})`); return; } const t = s.snap.stack.items.at(-1); s.note(`resolving: ${t?.source.name}${t?.kind === 'spell' ? '' : ' (ability)'}`); W(s, asks, () => around(s)); s.show(title); };
const resAll = (s, title = 'stack empty', asks = []) => { W(s, asks, () => { for (let k = 0; k < 40 && (s.snap?.stack.items.length || s.snap?.pending) && !s.crashed && !s.snap?.stuck; k++) { const t = s.snap.stack.items.at(-1); s.note(`resolving: ${t?.source.name}${t?.kind === 'spell' ? '' : ' (ability)'}`); around(s); } }); s.show(title); };
/** On to this step of this turn, resolving and passing whatever comes between. */
const goto_ = (s, turn, step, asks = []) => {
  W(s, asks, () => {
    if (s.t.turn === turn && s.t.step === step) return;
    for (let i = 0; i < 400 && !s.crashed && !s.snap?.stuck; i++) { around(s); if (s.t.turn === turn && s.t.step === step) break; if (s.t.turn > turn) { s.note(`runner: ${step} of turn ${turn} went by`); break; } }
  });
  who(s);
};
const next = (s, step, asks = []) => goto_(s, s.t.turn, step, asks);
/** Passing until this seat has priority. */
const prio = (s, seat) => { for (let k = 0; k < 6 && s.snap?.stack.priority !== seat && !s.crashed; k++) { if (s.snap?.pending) { s.replies(); continue; } up(s); const pr = s.snap?.stack.priority; if (pr == null || pr === seat) break; s.act({ kind: 'pass', seat: pr }, 'pass'); } if (s.snap?.stack.priority !== seat) s.note(`runner: ${nm(s, seat)} did not get priority`); };
const drop = (s) => { if (s.snap?.pending) s.act({ kind: 'cancel', seat: s.snap.pending.seat }, 'takes it back'); };
/** Cast (name or id) at this seat's priority. */
const cast = (s, card, seat, pay, asks = [], how = {}, from) => { prio(s, seat); let ok; W(s, asks, () => { ok = s.put(card, seat, how, { ...(pay === undefined ? {} : { pay }), ...(from ? { from } : {}) }); }); return ok; };
/** Activate the ability this predicate finds (with those other cards give it). */
const use = (s, card, f, seat, pay, asks = [], more = {}) => { prio(s, seat); const iid = s.t.cards[card] ? card : s.findAny(card, seat); const k = typeof f === 'number' ? f : list(s, iid).findIndex(f); if (k < 0) { s.note(`runner: ${s.name(iid)} has no such ability in the engine's list now`); abs(s, iid); return false; } let ok; W(s, asks, () => { ok = s.use(iid, k, seat, { ...(pay === undefined ? {} : { pay }), ...more }); }); return ok; };
const mana = (a) => a.kind === 'activated' && a.isManaAbility;
const other = (a) => a.kind === 'activated' && !a.isManaAbility;
const kw = (w) => (a) => a.kind === 'activated' && (a.keyword === w || new RegExp(`"${w}"`, 'i').test(JSON.stringify(a.costs)));
const says = (re) => (a) => a.kind === 'activated' && re.test(JSON.stringify(a));
/** Something that may be refused: said first; taken back when a question stays open. If the engine takes it, the table is put back as it was before the try (unless `keep`). */
const attempt = (s, words, f, keep = false) => {
  s.note(`runner: a try: ${words}`); const was = s.t; s.taken = false;
  let ok = f(); drop(s); ok = !!ok && !s.taken;
  s.note(`runner: the engine ${ok ? 'took it' : 'did not take it'}`);
  if (ok && !keep) s.show('after the try');
  if (!keep) { s.t = was; s.lastStack = ''; if (ok) s.note('runner: the table is put back as it was before this try, and the play goes on from there'); }
  return ok;
};
const order = (s, ...res_) => s.will(/order your/i, (q) => { const rank = (l) => { const k = res_.findIndex((r) => r.test(l)); return k < 0 ? res_.length : k; }; return [...q.items].sort((a, b) => rank(a.label) - rank(b.label)).map((i) => i.id); }, undefined, true);
/** The attack, declared at the end of the beginning of combat; the engine stays in declare attackers. */
const att = (s, list_, def = 1, asks = []) => { if (s.t.step !== 'beginning_of_combat') next(s, 'beginning_of_combat'); if (s.snap?.stack.items.length) resAll(s, 'beginning of combat resolved'); down(s); up(s, [s.t.activeSeat]); W(s, asks, () => s.attack(list_, def)); up(s); s.show('attack'); combat(s); who(s); };
const blk = (s, pairs = []) => { down(s); up(s, [s.t.activeSeat]); s.block(pairs); up(s); s.show('blocks'); combat(s); who(s); };
/** From declare blockers on: the (next) combat damage. */
const dmg = (s, asks = []) => { W(s, asks, () => around(s)); s.show('after that damage step'); lives(s); who(s); };
const startAt = (s, turn, activeSeat, step) => { s.t = { ...s.t, turn, activeSeat, step }; s.note(`runner: setup: the table is put at turn ${turn}, ${nm(s, activeSeat)}'s ${step}; the engine itself goes on into the next turn from there`); };
const trimLib = (s, seat, k) => { const p = s.t.players[seat]; s.t = { ...s.t, players: s.t.players.map((x) => (x.seat === seat ? { ...x, zones: { ...x.zones, library: p.zones.library.slice(0, k) } } : x)) }; s.note(`runner: setup: the library of ${nm(s, seat)} is cut to ${k} cards (the stage adds Forests to every library)`); };
const counters = (s, iid, kind, delta, seat = 0) => s.setup({ type: 'counter', seat, iid, kind, delta });
const toBf = (s, iid, seat = 0) => s.setup({ type: 'move', seat, iids: [iid], to: 'battlefield' });
/** Declarations that may be refused (each is taken back). */
const tryAtt = (s, words, decls) => attempt(s, words, () => { down(s); up(s, [s.t.activeSeat]); const ok = s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'declare_attackers', attackers: decls.map(([iid, defender]) => ({ iid, defender })) }, `attacks with ${decls.map(([i, d]) => `${s.name(i)}→${nm(s, d)}`).join(', ') || 'nobody'}`); if (ok) combat(s); return ok; });
const tryBlk = (s, words, pairs) => attempt(s, words, () => { down(s); up(s, [s.t.activeSeat]); const ok = s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'declare_blockers', blockers: pairs.map(([blocker, attacker]) => ({ blocker, attacker })) }, `blocks: ${pairs.map(([b, a]) => `${s.name(b)} blocks ${s.name(a)}`).join(', ')}`); if (ok) combat(s); return ok; });
const token = (s, name, count, seat = 0) => { s.act({ kind: 'manual', seat, events: [{ type: 'token_create', seat, def: predefinedTokenDef(name), count }] }, `by hand, before the play: ${count} ${name} token(s)`); s.replies(); };
const emblems = (s) => { s.note(`emblems: ${JSON.stringify(s.snap?.overlay.emblems ?? null).slice(0, 700)}`); zone(s, 'command'); };
const play_ = (s, iid, words) => { const ok = s.act({ kind: 'play_land', seat: s.t.cards[iid].controller, iid }, words); if (ok) s.replies(); return ok; };

/** Set up from the hand, with counters, without anything triggering (a 0/0 that lives by its counters). */
const enter = (s, name, seat = 0, counters_ = {}) => { const iid = inz(s, name, 'hand', seat); toBf(s, iid, seat); for (const [k, v] of Object.entries(counters_)) counters(s, iid, k, v, seat); return iid; };
/** Put onto the battlefield by hand, so that the engine sees it enter this turn. */
const byHand = (s, name, seat = 0, asks = []) => { const iid = inz(s, name, 'hand', seat); W(s, asks, () => { s.act({ kind: 'manual', seat, events: [{ type: 'move', seat, iids: [iid], to: 'battlefield' }] }, `by hand, before the play: ${name} enters`); s.replies(); }); return iid; };
/** A Mosswort Bridge that hid this card: it enters by hand, hideaway resolves, and it is untapped again. */
const bridge = (s, hidden) => { const b = byHand(s, 'Mosswort Bridge'); resAll(s, 'before the play: hideaway resolved', [[/hideaway/i, hidden, 0]]); s.setup({ type: 'tap', seat: 0, iids: [b], tapped: false }); s.note('runner: the Bridge is put untapped; it stands for one of an earlier turn'); return b; };
const faceUp = (s, iid, seat = 0, pay = []) => { const ok = s.act({ kind: 'turn_face_up', seat, iid, pay: { sources: s.sources(pay, seat) } }, `turns ${s.name(iid)} face up (taps ${pay.join(', ') || 'nothing'})`); if (ok) s.replies(); return ok; };
const wear = (s, eq, on, seat = 0) => s.setup({ type: 'attach', seat, iid: eq, to: on });
const tapd = (s, iid, tapped = true) => s.setup({ type: 'tap', seat: s.t.cards[iid].controller, iids: [iid], tapped });
const hands = (s) => zones(s, 'hand');
/** The commander of this seat on the battlefield; the table counts that as its one cast from the command zone. */
const cmd = (s, seat = 0, ctrs = {}) => { const iid = s.t.players[seat].zones.command[0]; toBf(s, iid, seat); for (const [k, v] of Object.entries(ctrs)) counters(s, iid, k, v, seat); s.note(`runner: casts from the command zone on record: ${JSON.stringify(s.t.players[seat].commanderCasts)}`); return iid; };
const people = (s) => s.note(`players: ${s.t.players.map((p) => `${p.name} life ${p.life} poison ${p.poison ?? 0} counters ${JSON.stringify(p.counters ?? {})} commander damage ${JSON.stringify(p.commanderDamage ?? {})}`).join('; ')}`);
const all = (s, seat = 0) => others(s, seat);
const many = (s, name, seat = 0) => { s.note(`${nm(s, seat)} has ${perms(s, name, seat).length} × ${name}`); for (const i of perms(s, name, seat)) ch(s, i); };
const landNow = (s, iid, words = `plays ${s.name(iid)}`) => s.act({ kind: 'play_land', seat: 0, iid }, words) && (s.replies(), true);
const each = (s, title, asks = [], see = () => {}) => { for (let k = 0; k < 12 && s.snap?.stack.items.length && !s.crashed && !s.snap?.stuck; k++) { res(s, `${title} (${k + 1})`, k ? [] : asks); see(); } };
const pairs = (d) => ({ divide: d });
/** The active player declares no attackers; what is said or asked then is printed, and the table is put back. */
const tryNone = (s) => { s.note(`runner: a try: ${nm(s, s.t.activeSeat)} attacks with nothing`); const was = s.t; down(s); up(s, [s.t.activeSeat]); s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'declare_attackers', attackers: [] }, 'declares no attackers'); s.note(`runner: after that the step is ${s.t.step}, ${s.snap?.pending ? 'and the question above is open' : 'nothing is asked'}`); if (s.snap?.pending) { s.reply({ raw: [] }); s.note(`runner: after answering "none" the step is ${s.t.step}, ${s.snap?.pending ? 'the question is still open' : 'nothing is asked'}`); } s.t = was; s.lastStack = ''; s.note('runner: the table is put back as it was before this try, and the play goes on from there'); };
/** A card of the hand, foretold on an earlier turn. */
const foretold = (s, name, seat = 0, turn = 6) => { const iid = inz(s, name, 'hand', seat); s.setup({ type: 'move', seat, iids: [iid], to: 'exile', faceDown: true }); s.setup({ type: 'choose', seat, iid, key: 'foretoldTurn', value: String(turn) }); return iid; };
/** The turn before is put at its end, so this turn begins on the engine itself. */
const begin = (s, turn, step, asks = []) => { const k = s.t.players.length; startAt(s, turn - 1, (s.t.activeSeat + k - 1) % k, 'end'); goto_(s, turn, step, asks); };
const cntHands = (s) => s.note(`cards in hand: ${s.t.players.map((p) => `${p.name} ${p.zones.hand.length}`).join(', ')}; in library: ${s.t.players.map((p) => `${p.name} ${p.zones.library.length}`).join(', ')}`);
const loy = (k) => (a) => a.kind === 'activated' && new RegExp(`"loyalty","amount":${k}[,}]`).test(JSON.stringify(a));

/** Every number asked for is `x`, every payment is made with sources that are there, every "may" is a yes. */
const payX = (s, x) => (q) => (q.kind === 'number' ? x : q.kind === 'pay' ? s.payFor(q) : q.kind === 'may' ? true : 0);
/** Keep every card looked at on top, in this order. */
const keepTop = (q) => ({ top: q.cards, away: [] });
const sendDown = (q) => ({ top: [], away: q.cards });
/** The next turn begins on the engine itself: the table is put in the end step of the turn before. */
const fromEnd = (s, turn, active, step, asks = []) => { const k = s.t.players.length; startAt(s, turn - 1, (active + k - 1) % k, 'end'); goto_(s, turn, step, asks); };
const flow = (s, ...res_) => order(s, ...res_);
/** A card put face down on the battlefield by set-up, as one cast for morph or disguise on an earlier turn. */
const downBf = (s, name, seat = 0) => { const iid = inz(s, name, 'hand', seat); s.setup({ type: 'move', seat, iids: [iid], to: 'battlefield', faceDown: true }); s.note(`runner: ${name} is put face down by set-up, not cast that way: the engine has no record of how it came to be face down`); return iid; };
const onTop = (s, iid, title = 'resolved') => res(s, title);
const say = (s, l) => s.note(`runner: ${l}`);
/** The same with these sources, by name. */
const payWith = (s, x, names) => (q) => (q.kind === 'number' ? x : q.kind === 'pay' ? { sources: s.sources(names, q.seat) } : q.kind === 'may' ? true : 0);
const phased = (s) => s.note(`phased out: ${s.t.players.map((p) => `${p.name}: ${(p.zones.phased ?? []).map((i) => s.name(i)).join(', ') || 'nothing'}`).join('; ')}`);
/** The one of these words, whatever way it is offered (a list of cards, options, or a yes first). */
const pick = (s, re) => (q) => { if (q.kind === 'may') return true; const ids = q.among ?? q.cards ?? [], l = q.options ?? ids.map((i) => s.label(i)); s.note(`runner: offered: ${l.join(' | ')}`); const k = l.findIndex((x) => re.test(x)); if (k < 0) s.note(`runner: nothing offered fits ${re}`); return q.options ? Math.max(0, k) : k < 0 ? [] : [ids[k]]; };

/** Take exactly the cards of these names from what is offered, however it is asked; the rest goes away. */
const grab = (s, ...names) => (q) => { const ids = q.among ?? q.cards ?? [], fit = q.kind === 'dig' && Array.isArray(q.fit) ? q.fit : ids; if (q.kind === 'may' || q.kind === 'pay') return true; s.note(`runner: offered: ${ids.map((i) => s.name(i)).join(', ')}${q.options ? q.options.join(' | ') : ''} (${q.min ?? ''}-${q.max ?? ''})`); if (q.options) return Math.max(0, q.options.findIndex((o) => names.some((x) => o.includes(x)))); const left = [...names], got = []; for (const i of ids) { const k = left.findIndex((x) => s.name(i).split(' // ').includes(x) || s.name(i) === x); if (k >= 0 && fit.includes(i)) { left.splice(k, 1); got.push(i); } } return q.kind === 'dig' ? { top: got, away: ids.filter((i) => !got.includes(i)) } : got; };
/** No to whatever this is. */
const no = (q) => (q.kind === 'may' || q.kind === 'pay' ? false : q.options ? Math.max(0, q.options.findIndex((o) => /^(no|don't|nothing|none)/i.test(o))) : q.kind === 'number' ? 0 : []);
/** Who is offered as a target or player. */
const see = (s, answer) => (q) => { s.note(`runner: offered: ${(q.among ?? []).map((i) => s.label(i)).join(', ') || (q.options ?? []).join(' | ')}`); return Array.isArray(answer) ? answer : [answer]; };
const treas = (s, seat = 0) => mineAll(s, seat).filter((i) => s.name(i) === 'Treasure');
/** A plain creature token that the engine's list of known tokens doesn't have, by hand before the play. */
const plainToken = (s, name, colors, power, toughness, seat = 0) => { s.act({ kind: 'manual', seat, events: [{ type: 'token_create', seat, def: lab(name, `Creature Token — ${name}`, '', 0, colors, { power: String(power), toughness: String(toughness) }), count: 1 }] }, `by hand, before the play: a ${power}/${toughness} ${name} token`); s.replies(); return mineAll(s, seat).filter((i) => s.name(i) === name).at(-1); };
play({
  'R7b-002'() {
    const s = new S('R7b-002', [{ battlefield: n(7, 'Mountain'), hand: ['Etali, Primal Conqueror'], library: ['Forest', 'It That Betrays', ...n(8, 'Mountain')] }, { battlefield: ['Island', 'Lab Bear'], library: ['Lab Shrine', ...n(8, 'Island')] }, { library: ['Mountain', 'Lab Kill', ...n(8, 'Mountain')] }], { turn: 8 });
    const it = s.t.players[0].zones.library[1], sh = s.t.players[1].zones.library[0], is = bf(s, 'Island', 1), be = bf(s, 'Lab Bear', 1); cast(s, 'Etali, Primal Conqueror', 0, n(7, 'Mountain')); lands(s); res(s, 'Etali resolved'); s.show('Etali trigger'); res(s, 'Etali trigger resolved', [[/cast/i, (q) => { s.note(`runner: offered: ${(q.among ?? []).map((i) => s.name(i)).join(', ')} (${q.min}-${q.max})`); return q.kind === 'may' ? true : [it, sh]; }, 0, true]]);
    zones(s, 'exile'); lands(s); s.note(`stack, bottom first: ${s.snap.stack.items.map((i) => i.source.name).join(', ')}`); each(s, 'spell resolved', [], () => zones(s, 'exile')); ch(s, sh); ch(s, it); goto_(s, 11, 'main1'); all(s); att(s, [it]); s.show('annihilator'); res(s, 'annihilator resolved'); zones(s, 'graveyard'); s.note(`stack, bottom first: ${s.snap.stack.items.map((i) => `${i.source.name}: ${i.text}`).join(' || ')}`);
    each(s, 'return trigger resolved'); ch(s, is); ch(s, be); combat(s); lands(s); lands(s, 1); all(s, 1); blk(s); dmg(s);
  },
  'R7b-006'() {
    const s = new S('R7b-006', [{ battlefield: ['Ragavan, Nimble Pilferer', ...n(5, 'Mountain')], hand: ['Goldspan Dragon', 'Bloodsoaked Insight'] }, { library: ['Birds of Paradise', 'Island', 'Esper Sentinel', 'Lab Relic', ...n(8, 'Island')] }], { turn: 8 });
    const ra = bf(s, 'Ragavan, Nimble Pilferer'), bi = inz(s, 'Bloodsoaked Insight', 'hand'), [bp, is, es] = s.t.players[1].zones.library; cast(s, 'Goldspan Dragon', 0, n(5, 'Mountain')); res(s, 'Dragon resolved'); const gd = bf(s, 'Goldspan Dragon'); att(s, [gd, ra]); res(s, 'Dragon trigger resolved'); s.note(`Treasures: ${treas(s).length}`); blk(s); dmg(s); res(s, 'Ragavan trigger resolved'); s.note(`Treasures: ${treas(s).length}`); zones(s, 'exile'); next(s, 'main2');
    const [t1, t2] = treas(s); abs(s, t1); costs(s, bi); const two = says(/"amount":2|\{R\}\{R\}|two/); use(s, t1, two, 0, [], [[/colou?r|mana/i, /R|red/i, 0]], { color: 'R' }); float(s); cast(s, bi, 0, [], [[/target|which player/i, 'p1', 0]]); float(s); res(s, 'Insight resolved', [[/target|which player/i, 'p1', 0]]); zones(s, 'exile'); offered(s, is); landNow(s, is, 'plays the exiled Island'); ch(s, is); lands(s);
    use(s, t2, two, 0, [], [[/colou?r|mana/i, /R|red/i, 0]], { color: 'R' }); float(s); offered(s, es); costs(s, es); cast(s, es, 0, [], [], {}, 'exile'); float(s); res(s, 'Sentinel resolved'); ch(s, es); offered(s, bp); costs(s, bp); attempt(s, 'Birds of Paradise with the red mana', () => cast(s, bp, 0, [], [], {}, 'exile')); float(s); attempt(s, 'the same, with the payment left to the engine', () => cast(s, bp, 0, undefined, [], {}, 'exile')); float(s);
  },
  'R7b-010'() {
    const s = new S('R7b-010', [{ battlefield: n(3, 'Island'), hand: ['Overlord of the Floodpits', 'Lab Ox'], library: ['Lab Relic', 'Lab Shrine', ...n(14, 'Island')] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'], library: n(10, 'Swamp') }], { turn: 8 });
    const ov = inz(s, 'Overlord of the Floodpits', 'hand'); costs(s, ov); cast(s, ov, 0, n(3, 'Island'), [], { alt: 'impending' }); lands(s); res(s, 'Overlord resolved'); ch(s, ov); s.show('enters trigger'); res(s, 'trigger resolved', [[/discard/i, 'Lab Ox', 0]]); zone(s, 'hand'); zone(s, 'graveyard'); attempt(s, 'Lab Kill on the Overlord', () => cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, ov, 1]]));
    for (const t of [8, 10, 12, 14]) { goto_(s, t, 'end'); s.show(`end step of turn ${t}`); if (s.snap.stack.items.length) res(s, 'end step trigger resolved'); ch(s, ov); cntHands(s); if (t < 14) { goto_(s, t + 1, 'end'); s.show("Opp's end step"); ch(s, ov); } } s.show('is anything on the stack?');
    goto_(s, 16, 'main1'); cntHands(s); att(s, [ov]); s.show('attack trigger'); res(s, 'attack trigger resolved', [[/discard/i, 'Island', 0]]); cntHands(s); blk(s); dmg(s);
  },
  'R7b-014'() {
    const s = new S('R7b-014', [{ battlefield: n(5, 'Mountain'), hand: ['Ragavan, Nimble Pilferer', 'The Legend of Roku'], library: ['Mountain', 'Captain Lannery Storm', 'Abrade', ...n(6, 'Swamp')] }, { library: ['Lab Relic', ...n(6, 'Island')] }, {}, {}], { turn: 8 });
    const ra = inz(s, 'Ragavan, Nimble Pilferer', 'hand'), [mt, la, ab] = s.t.players[0].zones.library; costs(s, ra); cast(s, ra, 0, n(2, 'Mountain'), [], { alt: 'dash' }); lands(s); res(s, 'Ragavan resolved'); ch(s, ra); att(s, [ra]); blk(s); dmg(s); res(s, 'Ragavan trigger resolved'); all(s); zones(s, 'exile'); next(s, 'main2'); costs(s, inz(s, 'The Legend of Roku', 'hand')); cast(s, 'The Legend of Roku', 0, [...n(3, 'Mountain'), `${treas(s)[0]}:R`]); lands(s); s.note(`Treasures: ${treas(s).length}`);
    res(s, 'Roku resolved'); const ro = bf(s, 'The Legend of Roku'); ch(s, ro); res(s, 'chapter I resolved'); zone(s, 'exile'); offered(s, mt); landNow(s, mt, 'plays the exiled Mountain'); lands(s); next(s, 'end'); s.show('end step'); res(s, 'dash trigger resolved'); zone(s, 'hand');
    goto_(s, 12, 'main1'); s.show('main phase'); ch(s, ro); res(s, 'chapter II resolved', [[/colou?r|mana/i, /R|red/i, 0]]); float(s); zone(s, 'hand'); cast(s, ra, 0, ['Mountain'], [], { alt: 'dash' }); float(s); lands(s); res(s, 'Ragavan resolved'); offered(s, la); costs(s, la); cast(s, la, 0, n(3, 'Mountain'), [], {}, 'exile'); lands(s); res(s, 'Lannery resolved'); ch(s, la); next(s, 'end'); s.show('end step'); res(s, 'dash trigger resolved'); zone(s, 'hand');
    goto_(s, 16, 'main1'); if (s.snap.stack.items.length) res(s, 'chapter III resolved'); offered(s, ab); attempt(s, 'Abrade from exile', () => cast(s, ab, 0, n(2, 'Mountain'), [[/nothing the engine sees/i, false, 0], [/choose/i, /creature/, 0], [/target/i, la, 0]], {}, 'exile')); zone(s, 'exile');
  },
  'R7b-018'() {
    const s = new S('R7b-018', [{ command: ['Marisi, Breaker of the Coil'], battlefield: ['Lab Bear', 'Plains'], hand: ['Flawless Maneuver'] }, { battlefield: ['Esper Sentinel', ...n(4, 'Swamp')], hand: ['Lab Wrath'] }], { turn: 8 });
    const ma = cmd(s), es = bf(s, 'Esper Sentinel', 1), fm = inz(s, 'Flawless Maneuver', 'hand'); counters(s, es, '+1/+1', 1, 1); fromEnd(s, 9, 1, 'main1'); ch(s, es); cntHands(s); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); costs(s, fm); cast(s, fm, 0, [], [], { alt: 'other' }); lands(s); s.show('Sentinel trigger');
    res(s, 'Sentinel trigger resolved', [[/pay/i, (q) => { s.note(`runner: asked: "${q.text}"`); return no(q); }, 0]]); cntHands(s); lands(s); res(s, 'Maneuver resolved'); ch(s, ma); ch(s, bf(s, 'Lab Bear')); res(s, 'Wrath resolved'); all(s); all(s, 1); zones(s, 'graveyard');
  },
  'R7b-022'() {
    const s = new S('R7b-022', [{ battlefield: ['Lab Bear', 'Lab Ox', ...n(5, 'Forest'), ...n(4, 'Mountain')], hand: ['Greenbelt Radical', 'Blasphemous Act'] }, { battlefield: n(5, 'Lab Elf') }], { turn: 6 });
    const gr = inz(s, 'Greenbelt Radical', 'hand'), ba = inz(s, 'Blasphemous Act', 'hand'), E = perms(s, 'Lab Elf', 1); cast(s, gr, 0, n(3, 'Forest'), [], { faceDown: 'disguise' }); resAll(s, 'before the play: the Radical was cast face down on the turn before'); fromEnd(s, 8, 0, 'beginning_of_combat'); ch(s, gr); lands(s); att(s, [gr, 'Lab Bear', 'Lab Ox']); blk(s, [[E[0], gr]]); faceUp(s, gr, 0, [...n(5, 'Forest'), ...n(2, 'Mountain')]); s.show('turned up'); ch(s, gr); lands(s); res(s, 'trigger resolved'); all(s);
    combat(s); dmg(s, [[/divide|assign/i, { divide: [1, 4] }, 0]]); ch(s, E[0]); next(s, 'main2'); costs(s, ba); cast(s, ba, 0, n(2, 'Mountain')); lands(s); res(s, 'Act resolved'); all(s); all(s, 1); zones(s, 'graveyard');
  },
  'R7b-026'() {
    const s = new S('R7b-026', [{ battlefield: [...n(2, 'Mountain'), ...n(2, 'Forest'), 'Plains'], hand: ['Djeru and Hazoret', 'Lab Rite'], graveyard: ['Zacama, Primal Calamity', 'The Ur-Dragon', 'Etali, Primal Conqueror', 'Smaug, Wicked Worm', 'Lab Bear'], library: ['Lab Relic', 'The Capitoline Triad', 'Island', 'Island', 'Lab Ox', 'Lab Shrine', ...n(6, 'Island')] }, {}], { turn: 8 });
    const dh = inz(s, 'Djeru and Hazoret', 'hand'), ct = s.t.players[0].zones.library[1], G = s.t.players[0].zones.graveyard.slice(0, 4), lb = inz(s, 'Lab Bear', 'graveyard'); cast(s, dh, 0, ['Mountain', 'Mountain', 'Plains', 'Forest', 'Forest']); res(s, 'Djeru and Hazoret resolved'); ch(s, dh); att(s, [dh]); ch(s, dh); res(s, 'attack trigger resolved', [[/look at|exile|top/i, grab(s, 'The Capitoline Triad'), 0, true]]); zone(s, 'exile'); lib(s); offered(s, ct); costs(s, ct);
    attempt(s, 'the Triad during combat', () => cast(s, ct, 0, [], [], {}, 'exile')); blk(s); dmg(s); next(s, 'main2'); lands(s); costs(s, ct); cast(s, ct, 0, [], [], {}, 'exile'); lands(s); res(s, 'Triad resolved'); ch(s, ct); abs(s, ct);
    use(s, ct, other, 0, [], [[/exile/i, (q) => { s.note(`runner: offered: ${(q.among ?? []).map((i) => s.name(i)).join(', ')} (${q.min}-${q.max})`); return G; }, 0]]); zone(s, 'exile'); zone(s, 'graveyard'); res(s, 'ability resolved'); emblems(s); ch(s, dh); ch(s, ct); s.note('runner: not in the text: Lab Bear is moved from the graveyard to the battlefield by set-up, to see a creature that comes later'); toBf(s, lb); ch(s, lb);
  },
  'R7b-030'() {
    const s = new S('R7b-030', [{ command: ['Kaalia of the Vast'], battlefield: ['Twinflame Tyrant'], hand: ['Smaug, Wicked Worm'] }, { battlefield: ['Lab Relic'] }, { battlefield: n(2, 'Lab Relic') }, {}], { turn: 8 });
    const ka = cmd(s), tt = bf(s, 'Twinflame Tyrant'), sm = inz(s, 'Smaug, Wicked Worm', 'hand'); att(s, [[ka, 1], [tt, 2]]); res(s, 'Kaalia trigger resolved', [[/put|battlefield|hand|which/i, pick(s, /Smaug/), 0, true]]); ch(s, sm); combat(s); s.show('Smaug trigger'); res(s, 'Smaug trigger resolved'); many(s, 'Treasure'); blk(s); dmg(s); people(s); next(s, 'main2'); const t = treas(s)[0]; if (t) attempt(s, 'a Treasure for mana', () => use(s, t, mana, 0, [], [[/colou?r/i, /R/, 0]], { color: 'R' })); float(s);
  },
  'R7b-034'() {
    const s = new S('R7b-034', [{ battlefield: ['The Ur-Dragon', 'Hellkite Charger', ...n(7, 'Mountain')], hand: ['Ureni of the Unwritten'], library: ['Lab Elf', 'Lab Ox', 'Smaug, Wicked Worm', ...n(7, 'Island'), 'Lab Rite', 'Lab Relic', ...n(8, 'Island')] }, {}], { turn: 8 });
    const ur = bf(s, 'The Ur-Dragon'), hc = bf(s, 'Hellkite Charger'), un = inz(s, 'Ureni of the Unwritten', 'hand'); order(s, /^Hellkite/, /^The Ur-Dragon/); att(s, [ur, hc]); s.show('attack triggers'); res(s, 'Ur-Dragon trigger resolved', [[/put|battlefield|permanent/i, pick(s, /Ureni/), 0, true]]); zone(s, 'hand'); ch(s, un); s.show('Ureni trigger'); res(s, 'Ureni trigger resolved', [[/look at|top|put/i, grab(s, 'Smaug, Wicked Worm'), 0, true]]); lib(s, 0, 4); s.show('Smaug trigger'); res(s, 'Smaug trigger resolved'); all(s);
    res(s, 'Charger trigger resolved', [[/pay/i, payWith(s, 0, n(7, 'Mountain')), 0]]); lands(s); ch(s, ur); ch(s, hc); s.note(`extra phases noted: ${JSON.stringify(s.snap?.overlay.extraPhases ?? s.snap?.overlay.extraCombats ?? null)}`); blk(s); dmg(s); next(s, 'end_of_combat'); W(s, [], () => around(s)); who(s); if (s.t.step !== 'beginning_of_combat') next(s, 'beginning_of_combat');
    tryAtt(s, 'Ureni and Smaug attack too', [[ur, 1], [hc, 1], [un, 1], [bf(s, 'Smaug, Wicked Worm'), 1]]); att(s, [ur, hc]); s.show('attack triggers'); res(s, 'Ur-Dragon trigger resolved', [[/put|battlefield|permanent/i, no, 0]]); zone(s, 'hand'); res(s, 'Charger trigger resolved', [[/pay/i, no, 0]]); blk(s); dmg(s); next(s, 'main2'); lives(s);
  },
  'R7b-038'() {
    const s = new S('R7b-038', [{ battlefield: ['Thassa, God of the Sea', 'Ojer Kaslem, Deepest Growth', 'Overlord of the Floodpits', 'Island', 'Forest'], library: ['Lab Rite', 'Swamp', 'Dream Trawler', 'Forest', 'Lab Bear', 'Lab Relic', 'Lab Shrine', 'Lab Elf', ...n(6, 'Island')] }, { battlefield: n(2, 'Lab Ox') }], { turn: 7 });
    const th = bf(s, 'Thassa, God of the Sea'), ok = bf(s, 'Ojer Kaslem, Deepest Growth'), ov = bf(s, 'Overlord of the Floodpits'), [o1] = perms(s, 'Lab Ox', 1); counters(s, ov, 'time', 3 - (s.t.cards[ov].counters.time ?? 0)); fromEnd(s, 8, 0, 'upkeep'); ch(s, ov); ch(s, th); s.show('upkeep trigger'); res(s, 'scry resolved', [[/scry|top/i, sendDown, 0]]); next(s, 'main1'); zone(s, 'hand'); lib(s, 0, 3); next(s, 'beginning_of_combat');
    use(s, th, other, 0, ['Island', 'Forest'], [[/target/i, ok, 0]]); res(s, 'Thassa ability resolved'); ch(s, ok); att(s, [ok]); tryBlk(s, 'a Lab Ox blocks Ojer Kaslem', [[o1, ok]]); blk(s); dmg(s); s.show('Kaslem trigger'); res(s, 'Kaslem trigger resolved', [[/put|creature|land|reveal/i, grab(s, 'Dream Trawler', 'Forest'), 0, true]]); all(s); lands(s); lib(s, 0, 4); ch(s, th); combat(s); next(s, 'main2'); s.note('runner: not in the plays: the land drop is tried afterwards'); attempt(s, 'the Swamp as the land of the turn', () => landNow(s, inz(s, 'Swamp', 'hand')));
  },
  'R7b-042'() {
    const s = new S('R7b-042', [{ battlefield: ['Nissa, Resurgent Animist', ...n(3, 'Mountain')], hand: ['Commercial District', 'Solemn Simulacrum'], library: ['Lab Relic', 'Forest', 'Lab Bear', 'Lab Ox', 'Lab Elf', 'Mountain'] }, {}], { turn: 8 });
    trimLib(s, 0, 6); const cd = inz(s, 'Commercial District', 'hand'); order(s, /^Nissa/, /^Commercial/); const G = [[/colou?r|mana/i, /G|green/i, 0]]; play_(s, cd, 'plays Commercial District'); s.replies(); ch(s, cd); s.show('landfall and surveil'); res(s, 'surveil resolved', [[/surveil|graveyard|top/i, sendDown, 0]]); zone(s, 'graveyard'); res(s, 'Nissa trigger resolved', G); float(s); lib(s, 0, 6);
    cast(s, 'Solemn Simulacrum', 0, n(3, 'Mountain')); float(s); lands(s); res(s, 'Solemn resolved'); res(s, 'Solemn trigger resolved', [[/search/i, 'Forest', 0, true]]); lands(s); s.show('Nissa trigger again'); res(s, 'Nissa trigger resolved', G); float(s); zone(s, 'hand'); lib(s, 0, 6); zone(s, 'graveyard'); next(s, 'beginning_of_combat'); float(s);
  },
  'R7b-046'() {
    const s = new S('R7b-046', [{ battlefield: ['Keeper of Fables', 'Lab Bear', 'Lab Ox', ...n(3, 'Mountain')], hand: ['Shiny Impetus'] }, {}, {}, {}], { turn: 8 });
    const kf = bf(s, 'Keeper of Fables'), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox'); cast(s, 'Shiny Impetus', 0, n(3, 'Mountain'), [[/target/i, kf, 0]]); res(s, 'Impetus resolved'); ch(s, kf); next(s, 'beginning_of_combat'); tryAtt(s, 'Lab Bear and Lab Ox attack Opp, the Keeper stays home', [[be, 1], [ox, 1]]); att(s, [[kf, 1], [be, 1], [ox, 2]]); s.show('attack trigger'); res(s, 'Impetus trigger resolved'); s.note(`Treasures: ${s.t.players.map((p) => `${p.name} ${treas(s, p.seat).length}`).join(', ')}`);
    blk(s); cntHands(s); dmg(s); s.show('Keeper triggers'); each(s, 'Keeper trigger resolved', [], () => cntHands(s));
  },
  'R7b-050'() {
    const s = new S('R7b-050', [{ battlefield: ['Giver of Runes', ...n(7, 'Swamp')], hand: ['Rune-Scarred Demon'], library: ['Island', 'Lab Ox', 'Bojuka Bog', 'Island'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'], graveyard: ['Lab Bear', 'Lab Rite'] }], { turn: 8 });
    const rd = inz(s, 'Rune-Scarred Demon', 'hand'); cast(s, rd, 0, n(7, 'Swamp')); res(s, 'Demon resolved'); s.show('Demon trigger'); cast(s, 'Swords to Plowshares', 1, ['Plains'], [[/target/i, rd, 1]]); use(s, 'Giver of Runes', other, 0, [], [[/target/i, rd, 0]]); s.show('Giver activated'); res(s, 'Giver ability resolved', [[/choose one/i, /choose a colou?r/i, 0], [/colou?r/i, /white|\{W\}/i, 0]]); ch(s, rd); res(s, 'Swords is next'); ch(s, rd); lives(s); zones(s, 'graveyard');
    res(s, 'Demon trigger resolved', [[/search/i, 'Bojuka Bog', 0, true]]); zone(s, 'hand'); const bog = inz(s, 'Bojuka Bog', 'hand'); seenBy(s, bog, 0); seenBy(s, bog, 1); W(s, [[/target|which player/i, 'p1', 0]], () => play_(s, bog, 'plays Bojuka Bog')); ch(s, bog); res(s, 'Bog trigger resolved', [[/target|which player/i, 'p1', 0]]); zones(s, 'graveyard'); zones(s, 'exile');
  },
  'R7b-054'() {
    const s = new S('R7b-054', [{ battlefield: ['Dour Port-Mage', 'Captain Lannery Storm', 'Professional Face-Breaker', ...n(2, 'Island')] }, { battlefield: ['Swamp'], hand: ['Vendetta'] }, { battlefield: ['Swamp'], hand: ['Vendetta'] }], { turn: 8 });
    const cl = bf(s, 'Captain Lannery Storm'), fb = bf(s, 'Professional Face-Breaker'); fromEnd(s, 9, 1, 'main1'); cast(s, 'Vendetta', 1, ['Swamp'], [[/target/i, cl, 1]]); use(s, 'Dour Port-Mage', other, 0, n(2, 'Island'), [[/target/i, cl, 0]]); s.show('Port-Mage activated'); res(s, 'Port-Mage ability resolved'); zone(s, 'hand'); s.show('Port-Mage trigger'); res(s, 'Port-Mage trigger resolved'); cntHands(s); res(s, "Opp's Vendetta is next"); lives(s); zones(s, 'graveyard');
    cast(s, 'Vendetta', 2, ['Swamp'], [[/target/i, fb, 2]]); res(s, "Cara's Vendetta resolved"); lives(s); zones(s, 'graveyard'); s.show('any trigger?'); cntHands(s);
  },
  'R7b-058'() {
    const s = new S('R7b-058', [{ command: ['Kolodin, Triumph Caster'], battlefield: ['Magda, Brazen Outlaw', "Smuggler's Copter", 'Shadowspear', ...n(2, 'Mountain'), ...n(2, 'Plains')], hand: ['Reckoner Bankbuster', 'Armed and Armored'] }, {}], { turn: 8 });
    cmd(s); const ma = bf(s, 'Magda, Brazen Outlaw'), sc = bf(s, "Smuggler's Copter"), sp = bf(s, 'Shadowspear'), rb = inz(s, 'Reckoner Bankbuster', 'hand'); cast(s, rb, 0, n(2, 'Mountain')); res(s, 'Bankbuster resolved'); ch(s, rb); s.show('Kolodin trigger'); res(s, 'Kolodin trigger resolved'); ch(s, rb);
    cast(s, 'Armed and Armored', 0, n(2, 'Plains'), [[/choose|dwarf/i, see(s, ma), 0]]); s.show('Armed and Armored cast'); res(s, 'Armed and Armored resolved', [[/dwarf/i, see(s, ma), 0], [/attach|equipment/i, see(s, sp), 0]]); all(s); order(s, /^Smuggler/, /^Magda/); att(s, [rb, sc, ma]); s.show('attack triggers'); s.will(/draw 1 card/i, false, 0, true); each(s, 'trigger resolved', [], () => s.note(`Treasures: ${treas(s).length}`)); all(s); blk(s); dmg(s); goto_(s, 9, 'upkeep'); all(s);
  },
  'R7b-062'() {
    const s = new S('R7b-062', [{ command: ['Toph, the First Metalbender'], battlefield: [...n(4, 'Forest'), ...n(4, 'Mountain')], hand: ['Ichor Wellspring', 'The Legend of Kyoshi'], library: n(12, 'Island') }, { battlefield: ['Esper Sentinel', ...n(2, 'Swamp')], hand: ['Lab Kill'], library: n(6, 'Swamp') }], { turn: 8 });
    const to = cmd(s), iw = inz(s, 'Ichor Wellspring', 'hand'); cast(s, iw, 0, n(2, 'Mountain')); s.show('Sentinel trigger'); res(s, 'Sentinel trigger resolved', [[/pay/i, no, 0]]); cntHands(s); res(s, 'Wellspring resolved'); res(s, 'its trigger resolved'); cntHands(s); cast(s, 'The Legend of Kyoshi', 0, [...n(4, 'Forest'), ...n(2, 'Mountain')]); s.show('Kyoshi cast: any trigger?'); res(s, 'Kyoshi resolved'); ch(s, to); res(s, 'chapter I resolved'); cntHands(s); ch(s, iw);
    next(s, 'end', [[/target/i, see(s, iw), 0]]); s.show('end step'); res(s, 'Toph trigger resolved', [[/target/i, see(s, iw), 0]]); ch(s, iw); goto_(s, 9, 'main1'); cntHands(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, iw, 1]]); res(s, 'Kill resolved'); s.show('triggers'); each(s, 'trigger resolved', [], () => { cntHands(s); ch(s, iw); }); ch(s, iw);
  },
  'R7b-066'() {
    const s = new S('R7b-066', [{ battlefield: n(2, 'Swamp'), hand: ['Bojuka Bog', 'Lab Kill'] }, { battlefield: ['Lab Ox', 'Rancor'], graveyard: ['Lab Bear', 'Lab Rite'] }, { graveyard: ['Lab Elf'] }], { turn: 8 });
    const ox = bf(s, 'Lab Ox', 1), ra = bf(s, 'Rancor', 1), bog = inz(s, 'Bojuka Bog', 'hand'); wear(s, ra, ox, 1); ch(s, ox); W(s, [[/target|which player/i, 'p1', 0]], () => play_(s, bog, 'plays Bojuka Bog')); ch(s, bog); s.show('Bog trigger'); attempt(s, 'Lab Kill paid with the Bog and a Swamp', () => cast(s, 'Lab Kill', 0, ['Swamp', bog], [[/target/i, ox, 0]])); cast(s, 'Lab Kill', 0, n(2, 'Swamp'), [[/target/i, ox, 0]]); res(s, 'Kill resolved'); zones(s, 'graveyard'); s.show('Rancor trigger');
    res(s, 'Rancor trigger resolved'); zone(s, 'hand', 1); zones(s, 'graveyard'); res(s, 'Bog trigger resolved'); zones(s, 'graveyard'); zones(s, 'exile'); zone(s, 'hand', 1);
  },
  'R7b-070'() {
    const s = new S('R7b-070', [{ battlefield: ['Crystal Barricade', 'Lab Ox', ...n(6, 'Forest')], hand: ['Towering Titan'], graveyard: ['Lab Rite'] }, { battlefield: ['Lab Bear', ...n(3, 'Mountain')], hand: ['Blasphemous Act', 'Bojuka Bog'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Bear'] }], { turn: 8 });
    const tt = inz(s, 'Towering Titan', 'hand'), ba = inz(s, 'Blasphemous Act', 'hand', 1), bog = inz(s, 'Bojuka Bog', 'hand', 1); cast(s, tt, 0, n(6, 'Forest')); res(s, 'Titan resolved'); ch(s, tt); goto_(s, 9, 'main1'); attempt(s, "the Bog's trigger targets You", () => { let ok; W(s, [[/target|which player/i, see(s, 'p0'), 1]], () => { ok = play_(s, bog, 'plays Bojuka Bog'); }); return ok; });
    W(s, [[/target|which player/i, see(s, 'p2'), 1]], () => play_(s, bog, 'plays Bojuka Bog')); res(s, 'Bog trigger resolved'); zones(s, 'graveyard'); costs(s, ba, 1); cast(s, ba, 1, n(3, 'Mountain')); lands(s, 1); res(s, 'Act resolved'); all(s); zones(s, 'graveyard'); ch(s, tt);
  },
  'R7b-074'() {
    const s = new S('R7b-074', [{ battlefield: [...n(2, 'Swamp'), ...n(3, 'Forest')], hand: ['Benevolent Hydra', 'Hive of the Eye Tyrant'], library: n(6, 'Forest') }, { battlefield: ['Lab Bear'], graveyard: ['Lab Ox', 'Lab Rite'] }], { turn: 8 });
    const hy = inz(s, 'Benevolent Hydra', 'hand'), hi = inz(s, 'Hive of the Eye Tyrant', 'hand'), be = bf(s, 'Lab Bear', 1), ox = inz(s, 'Lab Ox', 'graveyard', 1), anim = says(/\{3\}\{B\}/); play_(s, hi, 'plays Hive of the Eye Tyrant'); ch(s, hi); cast(s, hy, 0, [...n(3, 'Forest'), ...n(2, 'Swamp')], [], { x: 3 }); lands(s); res(s, 'Hydra resolved'); ch(s, hy); goto_(s, 10, 'main1'); ch(s, hi);
    use(s, hi, anim, 0, [...n(3, 'Forest'), 'Swamp']); lands(s); res(s, 'Hive animated'); ch(s, hi); use(s, hy, other, 0, [], [[/target/i, hi, 0]]); ch(s, hy); res(s, 'Hydra ability resolved'); ch(s, hi); ch(s, hy); att(s, [hi], 1, [[/target/i, ox, 0]]); s.show('Hive trigger'); res(s, 'Hive trigger resolved', [[/target/i, ox, 0]]); zones(s, 'exile'); zones(s, 'graveyard'); tryBlk(s, 'one Lab Bear blocks the Hive', [[be, hi]]); blk(s); dmg(s);
    goto_(s, 11, 'upkeep'); ch(s, hi); s.note('runner: not in the plays: the Hive is animated once more on the next turn, as the last point speaks of it'); goto_(s, 12, 'main1'); use(s, hi, anim, 0, [...n(3, 'Forest'), 'Swamp']); res(s, 'Hive animated again'); ch(s, hi);
  },
  'R7b-078'() {
    const s = new S('R7b-078', [{ battlefield: ['Arwen, Weaver of Hope', ...n(10, 'Forest')], hand: ['Realmwalker'], library: ["Wren's Run Packmaster", 'Lab Relic', ...n(6, 'Forest')] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}], { turn: 8 });
    const rw = inz(s, 'Realmwalker', 'hand'), wp = s.t.players[0].zones.library[0]; offered(s, wp); cast(s, rw, 0, n(3, 'Forest')); res(s, 'Realmwalker resolved', [[/type/i, /^Elf$/, 0]]); ch(s, rw); topSeen(s, 0); topSeen(s, 1); costs(s, wp); cast(s, wp, 0, n(4, 'Forest'), [], {}, 'library'); lands(s); res(s, 'Packmaster resolved'); ch(s, wp); s.show('champion trigger'); res(s, 'champion trigger resolved', [[/champion|exile|sacrifice/i, (q) => (q.kind === 'pay' ? true : pick(s, /Realmwalker/)(q)), 0, true]]); zone(s, 'exile'); ch(s, wp);
    use(s, wp, says(/\{2\}\{G\}/), 0, n(3, 'Forest')); res(s, 'token ability resolved'); const wo = mineAll(s).find((i) => s.name(i) === 'Wolf'); ch(s, wo); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, wp, 1]]); res(s, 'Kill resolved'); ch(s, wo); s.show('second champion trigger'); res(s, 'second champion trigger resolved', [[/type/i, /^Wolf$/, 0]]); ch(s, rw); ch(s, wo); zones(s, 'graveyard');
  },
  'R7b-082'() {
    const s = new S('R7b-082', [{ command: ['Fynn, the Fangbearer'], battlefield: ['Vorinclex, Monstrous Raider', ...n(4, 'Forest')], hand: ["Hunter's Talent"] }, { battlefield: ['Lab Dragon', 'Lab Ox'] }, {}], { turn: 8 });
    const fy = cmd(s), ht = inz(s, "Hunter's Talent", 'hand'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); s.will(/command zone/i, true, 0, true); cast(s, ht, 0, n(2, 'Forest')); res(s, 'Talent resolved', [[/target/i, fy, 0], [/target/i, dr, 0]]); s.show('its trigger'); res(s, 'its trigger resolved', [[/target/i, fy, 0], [/target/i, dr, 0]]); zones(s, 'graveyard'); ch(s, ht); use(s, ht, says(/\{1\}\{G\}/), 0, n(2, 'Forest')); res(s, 'level 2 resolved'); ch(s, ht); s.note(`level on record: ${JSON.stringify(s.t.cards[ht].choices ?? s.t.cards[ht].chosen ?? null)}`); abs(s, ht);
    att(s, [fy], 1, [[/target/i, fy, 0]]); s.show('Talent trigger'); res(s, 'Talent trigger resolved', [[/target/i, fy, 0]]); ch(s, fy); blk(s, [[ox, fy]]); dmg(s, [[/divide|assign/i, { divide: [1, 1] }, 0]]); zones(s, 'graveyard'); zone(s, 'command'); s.show('Fynn trigger'); res(s, 'Fynn trigger resolved'); people(s); zone(s, 'command');
  },
  'R7b-086'() {
    const s = new S('R7b-086', [{ battlefield: ['Interface Ace', ...n(4, 'Plains')], hand: ['Reckoner Bankbuster'], library: n(6, 'Forest') }, { battlefield: ['Lab Bear'] }], { turn: 8 });
    const ia = bf(s, 'Interface Ace'), be = bf(s, 'Lab Bear', 1), rb = inz(s, 'Reckoner Bankbuster', 'hand'), crew = () => use(s, rb, kw('crew'), 0, [], [[/crew|tap/i, see(s, ia), 0]]); cast(s, rb, 0, n(2, 'Plains')); res(s, 'Bankbuster resolved'); ch(s, rb); crew(); s.show('crewed'); ch(s, ia); each(s, 'resolved', [], () => { ch(s, ia); ch(s, rb); }); attempt(s, "Bankbuster's draw ability", () => use(s, rb, says(/"draw"/), 0, n(2, 'Plains'))); ch(s, rb); lands(s);
    goto_(s, 10, 'beginning_of_combat'); crew(); ch(s, ia); each(s, 'resolved', [], () => { ch(s, ia); ch(s, rb); }); att(s, [rb]); blk(s); dmg(s); goto_(s, 11, 'beginning_of_combat'); att(s, [be], 0); ch(s, rb); prio(s, 0); crew(); s.show('crewed: any trigger of Ace?'); each(s, 'resolved', [], () => { ch(s, ia); ch(s, rb); }); tryBlk(s, 'the tapped Bankbuster blocks Lab Bear', [[rb, be]]); blk(s); dmg(s);
  },
  'R7b-090'() {
    const s = new S('R7b-090', [{ battlefield: ['Warstorm Surge', 'Lab Bear', 'Lab Ox', ...n(5, 'Forest')], hand: ['Horizon Explorer', 'Temple of Mystery'], library: ['Lab Shrine', 'Island', 'Lab Rite'] }, {}, {}, {}], { turn: 8 });
    const be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox'), te = inz(s, 'Temple of Mystery', 'hand'); cast(s, 'Horizon Explorer', 0, n(3, 'Forest')); res(s, 'Explorer resolved', [[/target/i, 'p3', 0]]); s.show('Surge trigger'); res(s, 'Surge trigger resolved', [[/target/i, 'p3', 0]]); lives(s); att(s, [[be, 1], [ox, 2]]); s.show('Explorer triggers'); s.note(`stack, bottom first: ${s.snap.stack.items.map((i) => `${i.source.name}: ${i.text}`).join(' || ')}`); each(s, 'Explorer trigger resolved', [], () => many(s, 'Lander')); s.show('any trigger of the Surge?'); blk(s); dmg(s); next(s, 'main2');
    const la = perms(s, 'Lander')[0]; use(s, la, other, 0, n(2, 'Forest')); s.show('Lander activated'); res(s, 'Lander ability resolved', [[/search/i, 'Island', 0, true]]); lands(s); W(s, [[/last|apply/i, pick(s, /untapped/), 0]], () => play_(s, te, 'plays Temple of Mystery')); ch(s, te); res(s, 'scry resolved', [[/scry|top/i, keepTop, 0]]); lib(s, 0, 3); lives(s);
  },
  'R7b-094'() {
    const s = new S('R7b-094', [{ command: ['Raph & Mikey, Troublemakers'], battlefield: ['Raphael, the Nightwatcher'], library: ['Lab Relic', 'Evercoat Ursine', 'Lab Rite', 'Forest', 'Mountain', 'Lab Dragon', 'Forest', 'Mountain', 'Lab Shrine', ...n(6, 'Forest')] }, {}], { turn: 8 });
    const rm = cmd(s), L = s.t.players[0].zones.library, eu = L[1], lr = L[2], ld = L[5], sh = L[8]; att(s, [rm]); s.show('attack trigger'); res(s, 'attack trigger resolved'); ch(s, eu); lib(s); combat(s); s.show('hideaway triggers'); res(s, 'first hideaway resolved', [[/hideaway|look|exile/i, 'Lab Rite', 0]]); zone(s, 'exile'); seenBy(s, lr, 0); seenBy(s, lr, 1); res(s, 'second hideaway resolved', [[/hideaway|look|exile/i, 'Lab Dragon', 0]]); zone(s, 'exile'); lib(s); ch(s, rm); ch(s, eu);
    blk(s); dmg(s); people(s); res(s, 'Ursine trigger resolved', [[/play|cast/i, pick(s, /Lab Rite/), 0, true]]); if (s.snap.stack.items.length) res(s, 'Lab Rite resolved'); zone(s, 'hand'); zone(s, 'exile'); dmg(s); people(s); res(s, 'Ursine trigger resolved', [[/play|cast/i, pick(s, /Lab Dragon/), 0, true]]); if (s.snap.stack.items.length) res(s, 'Lab Dragon resolved'); ch(s, ld); combat(s); people(s);
  },
  'R7b-098'() {
    const s = new S('R7b-098', [{ battlefield: ['Overlord of the Boilerbilges', 'Lab Ox', ...n(7, 'Mountain')], hand: ['Terror of Mount Velus'], library: n(6, 'Forest') }, {}], { turn: 8 });
    const ov = bf(s, 'Overlord of the Boilerbilges'), ox = bf(s, 'Lab Ox'), te = inz(s, 'Terror of Mount Velus', 'hand'); counters(s, ov, 'time', 1 - (s.t.cards[ov].counters.time ?? 0)); ch(s, ov); cast(s, te, 0, n(7, 'Mountain')); res(s, 'Terror resolved'); res(s, 'its trigger resolved'); all(s); next(s, 'beginning_of_combat'); tryAtt(s, 'the Overlord attacks', [[ov, 1], [ox, 1]]); att(s, [ox]); blk(s); dmg(s); dmg(s); next(s, 'end'); s.show('end step'); res(s, 'Overlord trigger resolved'); all(s);
    goto_(s, 10, 'main1'); all(s); att(s, [ov, te, ox], 1, [[/target/i, 'p1', 0]]); s.show('attack trigger'); res(s, 'attack trigger resolved', [[/target/i, 'p1', 0]]); lives(s); blk(s); dmg(s); dmg(s);
  },
  'R7b-102'() {
    const s = new S('R7b-102', [{ battlefield: ['Lab Ox', 'Well Rested', ...n(4, 'Forest')], hand: ["Garruk's Uprising", 'Snakeskin Veil'], library: n(8, 'Forest') }, { battlefield: n(2, 'Island'), hand: ['Lab Bounce'] }, { battlefield: ['Lab Bear'] }], { turn: 7 });
    const ox = bf(s, 'Lab Ox'), be = bf(s, 'Lab Bear', 2); wear(s, bf(s, 'Well Rested'), ox); tapd(s, ox); fromEnd(s, 8, 0, 'upkeep'); ch(s, ox); s.show('upkeep'); res(s, 'Well Rested trigger resolved'); ch(s, ox); lives(s); cntHands(s); next(s, 'main1'); cntHands(s); cast(s, "Garruk's Uprising", 0, n(3, 'Forest')); res(s, 'Uprising resolved'); s.show('its trigger');
    cast(s, 'Lab Bounce', 1, n(2, 'Island'), [[/target/i, ox, 1]]); cast(s, 'Snakeskin Veil', 0, ['Forest'], [[/target/i, ox, 0]]); s.show('all cast'); each(s, 'resolved', [], () => { ch(s, ox); cntHands(s); }); att(s, [[ox, 2]]); blk(s, [[be, ox]]); dmg(s, [[/divide|assign/i, { divide: [2, 4] }, 0]]); zones(s, 'graveyard');
  },
  'R7b-106'() {
    const s = new S('R7b-106', [{ battlefield: [...n(3, 'Lab Dragon'), ...n(2, 'Plains'), 'Island'], hand: ['Dorothea, Vengeful Victim', "Sephara, Sky's Blade"], library: n(6, 'Forest') }, { battlefield: ['Lab Dragon', ...n(4, 'Swamp')], hand: ['Lab Wrath'], library: n(6, 'Swamp') }], { turn: 8 });
    const D = perms(s, 'Lab Dragon'), od = bf(s, 'Lab Dragon', 1), dv = inz(s, 'Dorothea, Vengeful Victim', 'hand'), se = inz(s, "Sephara, Sky's Blade", 'hand'); cast(s, dv, 0, ['Island', 'Plains']); res(s, 'Dorothea resolved'); costs(s, se); cast(s, se, 0, ['Plains'], [[/tap/i, see(s, [dv, ...D]), 0]], { alt: 'other' }); s.show('Sephara cast'); lands(s); ch(s, dv); res(s, 'Sephara resolved'); ch(s, se); ch(s, dv); goto_(s, 10, 'main1');
    att(s, [dv]); blk(s, [[od, dv]]); s.show('any trigger?'); dmg(s); ch(s, dv); ch(s, od); next(s, 'end_of_combat'); s.show('end of combat'); if (s.snap.stack.items.length) each(s, 'trigger resolved'); zone(s, 'graveyard'); next(s, 'main2'); costs(s, dv); cast(s, dv, 0, [...n(2, 'Plains'), 'Island'], [[/target/i, se, 0]], { alt: 'disturb' }, 'graveyard'); lands(s); res(s, 'Dorothea resolved', [[/target/i, se, 0]]); ch(s, dv); ch(s, se);
    goto_(s, 11, 'main1'); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); res(s, 'Wrath resolved'); all(s); all(s, 1); zones(s, 'graveyard'); zones(s, 'exile');
  },
  'R7b-110'() {
    const s = new S('R7b-110', [{ battlefield: ['Venat, Heart of Hydaelyn', 'Rhonas the Indomitable', ...n(7, 'Plains')], library: n(6, 'Forest') }, { battlefield: ['Lab Dragon', 'Lab Ox', ...n(2, 'Plains')], hand: ['Lab Exile'] }], { turn: 8 });
    const ve = bf(s, 'Venat, Heart of Hydaelyn'), rh = bf(s, 'Rhonas the Indomitable'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); tryAtt(s, 'Rhonas attacks before anything else is done', [[rh, 1]]); use(s, ve, says(/\{7\}/), 0, n(7, 'Plains'), [[/target/i, dr, 0]]); s.show('activated'); lands(s); res(s, 'ability resolved'); zones(s, 'exile'); ch(s, ve); cntHands(s);
    next(s, 'beginning_of_combat', [[/target/i, see(s, rh), 0]]); s.show('beginning of combat'); res(s, 'Hydaelyn trigger resolved', [[/target/i, see(s, rh), 0]]); ch(s, rh); cntHands(s); att(s, [rh]); cast(s, 'Lab Exile', 1, n(2, 'Plains'), [[/target/i, ve, 1]]); res(s, 'Exile resolved'); zones(s, 'exile'); combat(s); blk(s, [[ox, rh]]); dmg(s); zones(s, 'graveyard'); ch(s, rh);
  },
  'R7b-114'() {
    const s = new S('R7b-114', [{ command: ['Goro-Goro and Satoru'], battlefield: ["Saheeli, the Sun's Brilliance", 'Lab Dragon', 'Island', 'Mountain'] }, {}], { turn: 8 });
    cmd(s); const dr = bf(s, 'Lab Dragon'); use(s, "Saheeli, the Sun's Brilliance", other, 0, ['Island', 'Mountain'], [[/target/i, dr, 0]]); res(s, 'Saheeli ability resolved'); const tk = perms(s, 'Lab Dragon').find((i) => i !== dr); ch(s, tk); att(s, [tk, dr]); blk(s); dmg(s); s.show('Goro-Goro trigger'); each(s, 'trigger resolved'); all(s); combat(s); next(s, 'end'); s.show('end step'); res(s, 'delayed trigger resolved'); all(s);
  },
  'R7b-118'() {
    const s = new S('R7b-118', [{ battlefield: ['The Irencrag', ...n(5, 'Mountain')], hand: ['Solemn Simulacrum', 'Captain Lannery Storm'], library: ['Lab Rite', 'Mountain', 'Lab Shrine'] }, { battlefield: ['Lab Dragon'] }, {}, {}], { turn: 8 });
    const ir = bf(s, 'The Irencrag'), so = inz(s, 'Solemn Simulacrum', 'hand'), cl = inz(s, 'Captain Lannery Storm', 'hand'), dr = bf(s, 'Lab Dragon', 1); cast(s, so, 0, ['The Irencrag', ...n(3, 'Mountain')]); lands(s); res(s, 'Solemn resolved'); s.show('triggers'); s.note(`stack, bottom first: ${s.snap.stack.items.map((i) => `${i.source.name}: ${i.text}`).join(' || ')}`); res(s, 'Solemn trigger resolved', [[/search/i, 'Mountain', 0, true]]); lands(s);
    goto_(s, 12, 'main1'); cast(s, cl, 0, n(3, 'Mountain')); res(s, 'Lannery resolved'); s.show('Irencrag trigger'); res(s, 'Irencrag trigger resolved', [[/become|irencrag/i, true, 0]]); ch(s, ir); abs(s, ir); use(s, ir, kw('equip'), 0, n(3, 'Mountain'), [[/target/i, so, 0]]); res(s, 'equip resolved'); ch(s, so); ch(s, ir); lands(s); attempt(s, 'the former Irencrag taps for mana', () => { const ok = use(s, ir, mana, 0, []); float(s); return ok; });
    attempt(s, 'the same by the place of the printed ability', () => { const ok = use(s, ir, 0, 0, []); float(s); return ok; }); att(s, [so]); blk(s, [[dr, so]]); dmg(s); zones(s, 'graveyard'); cntHands(s); res(s, 'Solemn trigger resolved', [[/draw/i, true, 0]]); cntHands(s); ch(s, ir); goto_(s, 13, 'upkeep'); ch(s, ir);
  },
  'R7b-122'() {
    const s = new S('R7b-122', [{ battlefield: ['Questing Beast', 'Tyvar, the Pummeler', ...n(5, 'Forest')] }, { battlefield: ['Lab Bear', 'The Wandering Emperor', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], { turn: 8 });
    const qb = bf(s, 'Questing Beast'), ty = bf(s, 'Tyvar, the Pummeler'), be = bf(s, 'Lab Bear', 1), we = bf(s, 'The Wandering Emperor', 1); counters(s, we, 'loyalty', 3 - (s.t.cards[we].counters.loyalty ?? 0), 1); ch(s, we); att(s, [qb, ty]); ch(s, qb); tryBlk(s, 'Lab Bear blocks Questing Beast', [[be, qb]]); blk(s, [[be, ty]]); use(s, ty, says(/\{3\}\{G\}\{G\}/), 0, n(5, 'Forest')); s.show('pump activated'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, ty, 1]]);
    use(s, ty, (a) => other(a) && !/\{3\}\{G\}\{G\}/.test(JSON.stringify(a)), 0, [], [[/tap/i, see(s, qb), 0]]); s.show('all on the stack'); ch(s, qb); each(s, 'resolved', [], () => { ch(s, ty); ch(s, qb); }); combat(s); dmg(s); ch(s, be); s.show('Beast trigger'); res(s, 'Beast trigger resolved', [[/target/i, we, 0]]); ch(s, we); zones(s, 'graveyard'); lives(s);
  },
  'R7b-126'() {
    const s = new S('R7b-126', [{ command: ['Aerid Konstrari'], battlefield: ['Professional Face-Breaker', 'Captain Lannery Storm', ...n(3, 'Mountain'), ...n(3, 'Forest')], library: ['Mountain'] }, {}, {}, {}], { turn: 8 });
    const ae = cmd(s), fb = bf(s, 'Professional Face-Breaker'), cl = bf(s, 'Captain Lannery Storm'), mt = s.t.players[0].zones.library[0]; ch(s, ae); abs(s, ae); att(s, [[ae, 2], [fb, 1], [cl, 1]]); s.show('attack triggers'); each(s, 'attack trigger resolved'); all(s); use(s, ae, says(/\{6\}/), 0, [...n(3, 'Mountain'), ...n(3, 'Forest')]); s.show('Aerid ability activated'); res(s, 'Aerid ability resolved'); all(s);
    use(s, fb, says(/Treasure/), 0, [], [[/sacrifice/i, see(s, treas(s)[0]), 0]]); s.show('Face-Breaker activated'); each(s, 'resolved', [], () => { ch(s, cl); zone(s, 'exile'); }); ch(s, ae); blk(s); dmg(s); people(s); s.show('Face-Breaker triggers'); each(s, 'trigger resolved'); s.note(`Treasures: ${treas(s).length}`); next(s, 'main2'); offered(s, mt); landNow(s, mt, 'plays the exiled Mountain'); lands(s);
  },
  'R7b-130'() {
    const s = new S('R7b-130', [{ battlefield: [...n(3, 'Forest'), ...n(3, 'Island'), 'Dreamroot Cascade'], hand: ['Lt. Arex, Ever-Adapting', "T'Pring, Never Parted"], library: ['Hinterland Harbor', 'Access Tunnel', 'Lab Relic', ...n(6, 'Forest')] }, { battlefield: ['Lab Bear', 'Lab Ox'] }], { turn: 8 });
    const ar = inz(s, 'Lt. Arex, Ever-Adapting', 'hand'), tp = inz(s, "T'Pring, Never Parted", 'hand'), be = bf(s, 'Lab Bear', 1), ox = bf(s, 'Lab Ox', 1); cast(s, ar, 0, [...n(3, 'Forest'), ...n(3, 'Island'), 'Dreamroot Cascade']); res(s, 'Arex resolved'); ch(s, ar); res(s, 'Arex trigger resolved', [[/land|battlefield/i, grab(s, 'Hinterland Harbor', 'Access Tunnel'), 0, true]]); ch(s, ar); lands(s); zone(s, 'hand');
    goto_(s, 10, 'main1'); zone(s, 'hand'); att(s, [ar]); blk(s, [[be, ar]]); dmg(s, [[/divide|assign/i, { divide: [2, 3] }, 0]]); ch(s, ar); zones(s, 'graveyard'); next(s, 'main2'); cast(s, tp, 0, ['Forest', 'Forest', 'Forest', 'Island', 'Island']); res(s, "T'Pring resolved", [[/target/i, see(s, ar), 0], [/target/i, see(s, ox), 0]]); s.show('fight trigger'); cntHands(s); res(s, 'fight trigger resolved', [[/fight/i, true, 0, true]]); zones(s, 'graveyard'); s.show('draw triggers'); each(s, 'draw trigger resolved', [], () => cntHands(s)); cntHands(s);
  },
  'R7b-134'() {
    const s = new S('R7b-134', [{ battlefield: ['Lab Dragon', 'Lab Ox', 'Mountain'], hand: ['Renegade Tactics'], library: ['Bristling Backwoods'] }, { life: 6, battlefield: ['Lab Dragon'] }], { turn: 8 });
    if (s.t.players[1].life !== 6) s.setup({ type: 'life', seat: 1, delta: 6 - s.t.players[1].life }); lives(s); const od = bf(s, 'Lab Dragon', 1), md = bf(s, 'Lab Dragon'); cast(s, 'Renegade Tactics', 0, ['Mountain'], [[/target/i, od, 0]]); res(s, 'Tactics resolved'); zone(s, 'hand'); const bb = inz(s, 'Bristling Backwoods', 'hand'); W(s, [[/target|which player/i, see(s, 'p1'), 0]], () => play_(s, bb, 'plays Bristling Backwoods')); ch(s, bb); res(s, 'Backwoods trigger resolved', [[/target|which player/i, see(s, 'p1'), 0]]); lives(s);
    att(s, [md]); tryBlk(s, "Opp's Lab Dragon blocks", [[od, md]]); blk(s); dmg(s); s.note(`lost: ${s.t.players.map((p) => `${p.name} ${!!p.lost}`).join(', ')}`);
  },
  'R7b-138'() {
    const s = new S('R7b-138', [{ battlefield: ['Lathril, Blade of the Elves', 'Timberwatch Elf', 'Lab Elf'] }, { battlefield: ['Lab Bear', ...n(2, 'Swamp')], hand: ['Lab Kill'] }, { battlefield: ['Lab Elf'] }], { turn: 8 });
    const la = bf(s, 'Lathril, Blade of the Elves'), be = bf(s, 'Lab Bear', 1), le = bf(s, 'Lab Elf'); att(s, [la]); tryBlk(s, 'Lab Bear blocks Lathril', [[be, la]]); blk(s); use(s, 'Timberwatch Elf', other, 0, [], [[/target/i, la, 0]]); s.show('Timberwatch activated'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, le, 1]]); res(s, 'Kill resolved'); res(s, 'Timberwatch ability resolved'); ch(s, la); dmg(s); s.show('Lathril trigger'); res(s, 'Lathril trigger resolved'); all(s); ch(s, la);
  },
  'R7b-142'() {
    const s = new S('R7b-142', [{ battlefield: ['Birds of Paradise', 'Lab Bear', ...n(2, 'Forest')], hand: ['Sphere Grid', 'Snakeskin Veil'] }, { battlefield: ['Lab Elf'] }], { turn: 8 });
    const bp = bf(s, 'Birds of Paradise'), be = bf(s, 'Lab Bear'), el = bf(s, 'Lab Elf', 1); cast(s, 'Sphere Grid', 0, n(2, 'Forest')); res(s, 'Sphere Grid resolved'); att(s, [bp, be]); blk(s); dmg(s); s.show('triggers'); each(s, 'trigger resolved'); ch(s, bp); ch(s, be); goto_(s, 10, 'main1'); ch(s, bp); ch(s, be); cast(s, 'Snakeskin Veil', 0, ['Forest'], [[/target/i, bp, 0]]); res(s, 'Veil resolved'); ch(s, bp);
    att(s, [bp, be]); blk(s, [[el, be]]); dmg(s, [[/divide|assign/i, { divide: [1, 2] }, 0]]); s.show('triggers'); each(s, 'trigger resolved'); ch(s, bp); ch(s, be); zones(s, 'graveyard');
  },
  'R7b-146'() {
    const s = new S('R7b-146', [{ command: ['Ozai, the Phoenix King'], battlefield: ['Unstoppable Slasher', ...n(2, 'Swamp')] }, { battlefield: ['Lab Ox', ...n(2, 'Swamp')], hand: ['Lab Kill'] }, {}, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const oz = cmd(s), us = bf(s, 'Unstoppable Slasher'), ox = bf(s, 'Lab Ox', 1), [w1, w2] = perms(s, 'Swamp'); ch(s, oz); att(s, [[oz, 1], [us, 2]]); res(s, 'firebending resolved'); float(s); use(s, w1, mana, 0, []); use(s, w2, mana, 0, []); float(s); ch(s, oz); tryBlk(s, 'Lab Ox blocks Ozai', [[ox, oz]]); blk(s); float(s); dmg(s); float(s); s.show('Slasher trigger'); res(s, 'Slasher trigger resolved'); lives(s); people(s);
    next(s, 'main2'); float(s); ch(s, oz); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, oz, 1]]); res(s, "Opp's Kill resolved"); ch(s, oz); cast(s, 'Lab Kill', 3, n(2, 'Swamp'), [[/target/i, us, 3]]); res(s, "Dani's Kill resolved"); s.show('Slasher trigger'); res(s, 'Slasher trigger resolved'); ch(s, us); float(s); goto_(s, 9, 'upkeep'); float(s); goto_(s, 12, 'upkeep'); ch(s, us); ch(s, oz);
  },
  'R7b-150'() {
    const s = new S('R7b-150', [{ battlefield: [...n(2, 'Island'), 'Forest'], hand: ['Mana Drain', 'Coiling Oracle', 'Ichor Wellspring'], library: ['Lab Relic', 'Island', ...n(6, 'Forest')] }, { battlefield: ['Forest', 'Island'], hand: ['Coiling Oracle'] }, {}], { turn: 8 });
    const oo = inz(s, 'Coiling Oracle', 'hand', 1), mo = inz(s, 'Coiling Oracle', 'hand'); fromEnd(s, 9, 1, 'main1'); cast(s, oo, 1, ['Forest', 'Island']); cast(s, 'Mana Drain', 0, n(2, 'Island'), [[/target/i, 'Coiling Oracle', 0]]); res(s, 'Drain resolved'); zones(s, 'graveyard'); lib(s, 1, 2); s.show('any trigger of the Oracle?'); goto_(s, 9, 'main2'); float(s); s.show("Opp's second main phase"); goto_(s, 10, 'main1'); float(s); s.show("Cara's main phase");
    goto_(s, 11, 'draw'); goto_(s, 11, 'main1'); s.show('your main phase'); zone(s, 'hand'); res(s, 'Drain trigger resolved'); float(s); attempt(s, 'Coiling Oracle with only the mana of Mana Drain', () => cast(s, mo, 0, [])); float(s); cast(s, mo, 0, ['Forest', 'Island']); float(s); lands(s); res(s, 'Oracle resolved'); res(s, 'Oracle trigger resolved'); lands(s); zone(s, 'hand'); s.note('runner: not in the plays: a land drop is tried after the Island came'); attempt(s, 'a land drop this turn after that', () => { const f = inz(s, 'Forest', 'library'); s.setup({ type: 'move', seat: 0, iids: [f], to: 'hand' }); return landNow(s, f); });
    cast(s, 'Ichor Wellspring', 0, []); float(s); lands(s); res(s, 'Wellspring resolved'); res(s, 'its trigger resolved'); cntHands(s);
  },
  'R7b-154'() {
    const s = new S('R7b-154', [{ battlefield: [...n(3, 'Forest'), ...n(2, 'Island')], hand: ['Shardless Agent', 'Double Major'], library: ['Island', 'Horizon Explorer', 'Abrade', ...n(6, 'Forest')] }, { battlefield: ['Lab Ox', 'Lab Bear'] }], { turn: 8 });
    const sa = inz(s, 'Shardless Agent', 'hand'), ox = bf(s, 'Lab Ox', 1), stack = () => s.note(`stack, bottom first: ${s.snap.stack.items.map((i) => `${i.source.name}${i.copy || i.isCopy ? ' (copy)' : ''}: ${i.text}`).join(' || ')}`); cast(s, sa, 0, ['Forest', 'Forest', 'Island']); stack(); cast(s, 'Double Major', 0, ['Forest', 'Island'], [[/target/i, 'Shardless Agent', 0]]); stack(); res(s, 'Double Major resolved'); stack(); res(s, 'the copy resolved'); many(s, 'Shardless Agent'); stack();
    res(s, 'cascade resolved', [[/mode|choose 1|choose one/i, /creature/, 0], [/target/i, ox, 0], [/cascade/i, pick(s, /Abrade/), 0, true]]); stack(); lib(s); res(s, 'Abrade resolved', [[/target/i, ox, 0]]); zones(s, 'graveyard'); res(s, 'the original resolved'); s.show('any trigger?'); many(s, 'Shardless Agent'); lib(s);
  },
  'R7b-158'() {
    const s = new S('R7b-158', [{ battlefield: ['Evolutionary Leap', 'Scroll of Fate', 'Lab Bear', ...n(5, 'Forest')], hand: ['Greenbelt Radical'], library: ['Lab Relic', 'Forest', 'Lab Ox', ...n(6, 'Forest')] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const gr = inz(s, 'Greenbelt Radical', 'hand'), be = bf(s, 'Lab Bear'); use(s, 'Scroll of Fate', other, 0, []); res(s, 'Scroll ability resolved', [[/manifest|hand/i, see(s, gr), 0]]); ch(s, gr); seenBy(s, gr, 0); seenBy(s, gr, 1); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, gr, 1]]); s.show('Kill cast'); prio(s, 0); W(s, [[/cost|way|disguise/i, pick(s, /\{3\}\{G\}|mana cost/i), 0]], () => faceUp(s, gr, 0, n(4, 'Forest'))); s.show('turned up'); ch(s, gr); lands(s);
    use(s, 'Evolutionary Leap', other, 0, ['Forest'], [[/sacrifice/i, see(s, gr), 0]]); s.show('Leap activated'); lands(s); each(s, 'resolved', [], () => { zone(s, 'hand'); ch(s, be); }); lib(s); zones(s, 'graveyard'); goto_(s, 9, 'upkeep'); ch(s, be);
  },
  'R7b-162'() {
    const s = new S('R7b-162', [{ battlefield: ['Bristly Bill, Spine Sower', 'Ozolith, the Shattered Spire', 'Lab Bear', 'Lab Ox', ...n(4, 'Forest')], hand: ['Forest'] }, { battlefield: n(2, 'Mountain'), hand: ['Abrade'] }], { turn: 8 });
    const bb = bf(s, 'Bristly Bill, Spine Sower'), oz = bf(s, 'Ozolith, the Shattered Spire'), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox'); counters(s, ox, '+1/+1', 1); W(s, [[/target/i, see(s, bb), 0]], () => s.land('Forest')); s.show('landfall'); res(s, 'landfall resolved', [[/target/i, see(s, bb), 0]]); ch(s, bb); use(s, bb, other, 0, n(5, 'Forest')); s.show('Bill ability activated'); lands(s); cast(s, 'Abrade', 1, n(2, 'Mountain'), [[/choose 1|choose one|mode/i, /artifact/, 1], [/target/i, oz, 1]]); res(s, 'Abrade resolved'); zones(s, 'graveyard'); res(s, 'doubling resolved'); [bb, ox, be].forEach((i) => ch(s, i));
  },
  'R7b-166'() {
    const s = new S('R7b-166', [{ battlefield: [...n(3, 'Island'), ...n(3, 'Plains')], hand: ['Thirst for Meaning'], library: ['Banishing Light', 'Lab Shrine', 'Lab Relic', ...n(6, 'Island')] }, { battlefield: ['Zacama, Primal Calamity', ...n(3, 'Forest')] }, {}, {}], { turn: 8 });
    const za = bf(s, 'Zacama, Primal Calamity', 1); cast(s, 'Thirst for Meaning', 0, n(3, 'Island')); res(s, 'Thirst resolved', [[/discard/i, grab(s, 'Lab Shrine'), 0, true]]); zone(s, 'hand'); zone(s, 'graveyard'); const bl = inz(s, 'Banishing Light', 'hand'); cast(s, bl, 0, n(3, 'Plains')); res(s, 'Light resolved', [[/target/i, see(s, za), 0]]); s.show('Light trigger'); use(s, za, says(/\{2\}\{G\}/), 1, n(3, 'Forest'), [[/target/i, see(s, bl), 1]]); s.show('Zacama ability'); res(s, 'Zacama ability resolved'); ch(s, bl); s.show('the trigger is still there'); res(s, 'Light trigger resolved'); ch(s, za); zones(s, 'exile'); zones(s, 'graveyard');
  },
  'R7b-170'() {
    const s = new S('R7b-170', [{ battlefield: ['Lab Bear', ...n(2, 'Swamp'), ...n(2, 'Mountain')], hand: ["Sheoldred's Edict", 'Abrade'] }, { battlefield: ['Lab Dragon', 'Lab Elf'] }, { battlefield: ['Lab Ox', 'Lab Relic'] }], { turn: 8 });
    plainToken(s, 'Elf Warrior', ['G'], 1, 1, 1); const el = bf(s, 'Lab Elf', 1); all(s, 1); cast(s, "Sheoldred's Edict", 0, n(2, 'Swamp'), [[/choose|mode/i, /nontoken creature/i, 0]]); s.show('Edict cast'); cast(s, 'Abrade', 0, n(2, 'Mountain'), [[/choose|mode/i, /creature/, 0], [/target/i, see(s, el), 0]]); s.show('Abrade cast'); res(s, 'Abrade resolved'); zones(s, 'graveyard'); res(s, 'Edict resolved'); zones(s, 'graveyard'); all(s); all(s, 1); all(s, 2);
  },
  'R7b-174'() {
    const s = new S('R7b-174', [{ command: ['Yedora, Grave Gardener'], battlefield: ['Lab Dragon', 'Lab Bear'] }, { battlefield: ['Lab Ox', ...n(4, 'Swamp')], hand: ['Lab Wrath'] }], { turn: 8 });
    const ye = cmd(s), dr = bf(s, 'Lab Dragon'), be = bf(s, 'Lab Bear'); plainToken(s, 'Elf Warrior', ['G'], 1, 1); s.will(/command zone/i, true, 0, true); fromEnd(s, 9, 1, 'main1'); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); res(s, 'Wrath resolved'); zones(s, 'graveyard'); zone(s, 'command'); s.show('Yedora triggers'); s.note(`stack, bottom first: ${s.snap.stack.items.map((i) => `${i.source.name}: ${i.text}`).join(' || ')}`); each(s, 'Yedora trigger resolved', [[/return/i, true, 0, true]]); ch(s, dr); ch(s, be); zones(s, 'graveyard');
    goto_(s, 10, 'main1'); ch(s, dr); ch(s, be); for (const i of [dr, be]) { use(s, i, mana, 0, []); float(s); } costs(s, ye); attempt(s, 'the returned Lab Dragon is turned face up', () => faceUp(s, dr, 0, [])); goto_(s, 10, 'beginning_of_combat'); s.note('runner: both are untapped by hand for the next try only'); tapd(s, dr, false); tapd(s, be, false); tryAtt(s, 'the two returned cards attack', [[dr, 1], [be, 1]]); tapd(s, dr); tapd(s, be);
  },
  'R7b-178'() {
    const s = new S('R7b-178', [{ battlefield: n(3, 'Plains'), hand: ['Unidentified Hovership'] }, { battlefield: ['Lab Dragon', 'Lab Ox', ...n(2, 'Mountain'), ...n(2, 'Swamp')], hand: ['Abrade', 'Lab Kill'], library: ['Lab Bear', 'Island', ...n(5, 'Island')] }], { turn: 8 });
    const uh = inz(s, 'Unidentified Hovership', 'hand'), dr = bf(s, 'Lab Dragon', 1), lb = s.t.players[1].zones.library[0]; cast(s, uh, 0, n(3, 'Plains')); res(s, 'Hovership resolved', [[/target/i, see(s, dr), 0]]); ch(s, uh); res(s, 'its trigger resolved', [[/target/i, see(s, dr), 0]]); zones(s, 'exile'); attempt(s, 'Lab Kill on the Hovership', () => cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, see(s, uh), 1]])); cast(s, 'Abrade', 1, n(2, 'Mountain'), [[/choose|mode/i, /artifact/, 1], [/target/i, see(s, uh), 1]]); res(s, 'Abrade resolved'); zones(s, 'graveyard'); s.show('second trigger');
    res(s, 'second trigger resolved', [[/manifest|face down|top/i, grab(s, 'Lab Bear'), 1, true]]); ch(s, lb); seenBy(s, lb, 0); seenBy(s, lb, 1); zones(s, 'graveyard'); zones(s, 'exile'); lib(s, 1, 3);
  },
  'R7b-182'() {
    const s = new S('R7b-182', [{ battlefield: n(2, 'Plains'), hand: ['Soul Partition'] }, { battlefield: ['Mondrak, Glory Dominus', ...n(5, 'Plains')], hand: ['Resolute Reinforcements'], library: ['Lab Relic', 'Plains', ...n(5, 'Plains')] }], { turn: 8 });
    const mo = bf(s, 'Mondrak, Glory Dominus', 1); counters(s, mo, 'indestructible', 1, 1); ch(s, mo); cast(s, 'Soul Partition', 0, n(2, 'Plains'), [[/target/i, see(s, mo), 0]]); res(s, 'Partition resolved'); zones(s, 'exile'); offered(s, mo, 1); goto_(s, 9, 'main1'); zone(s, 'hand', 1); offered(s, mo, 1); costs(s, mo, 1); attempt(s, 'Mondrak from exile with five Plains', () => cast(s, mo, 1, n(5, 'Plains'), [], {}, 'exile')); cast(s, 'Resolute Reinforcements', 1, n(2, 'Plains')); res(s, 'Reinforcements resolved'); res(s, 'its trigger resolved'); all(s, 1);
    goto_(s, 11, 'main1'); play_(s, inz(s, 'Plains', 'hand', 1), 'plays Plains'); offered(s, mo, 1); costs(s, mo, 1); cast(s, mo, 1, n(6, 'Plains'), [], {}, 'exile'); lands(s, 1); res(s, 'Mondrak resolved'); ch(s, mo); zones(s, 'exile');
  },
  'R7b-186'() {
    const s = new S('R7b-186', [{ battlefield: ['Lab Ox', 'Lab Elf', ...n(4, 'Swamp'), 'Plains'], hand: ['The Meathook Massacre', 'Swords to Plowshares'] }, { battlefield: ['Mondrak, Glory Dominus', ...n(2, 'Lab Bear')] }], { turn: 8 });
    const mm = inz(s, 'The Meathook Massacre', 'hand'), mo = bf(s, 'Mondrak, Glory Dominus', 1); costs(s, mm, 0, { x: 2 }); cast(s, mm, 0, n(4, 'Swamp'), [], { x: 2 }); lands(s); res(s, 'Massacre resolved'); s.show('enters trigger'); res(s, 'enters trigger resolved'); all(s); all(s, 1); zones(s, 'graveyard'); s.note(`stack, bottom first: ${s.snap.stack.items.map((i) => `${i.source.name}: ${i.text}`).join(' || ')}`); each(s, 'dies trigger resolved', [], () => lives(s));
    cast(s, 'Swords to Plowshares', 0, ['Plains'], [[/target/i, see(s, mo), 0]]); res(s, 'Swords resolved'); zones(s, 'exile'); lives(s); s.show('any trigger?');
  },
  'R7b-190'() {
    const s = new S('R7b-190', [{ battlefield: ['Mirri, Weatherlight Duelist', 'Lab Bear', 'Lab Ox'], library: ['Lab Rite', 'Forest'] }, { battlefield: ['Lab Dragon', 'Lab Ox', 'Lab Elf', 'Plains'], hand: ['Path to Exile'] }], { turn: 8 });
    const mi = bf(s, 'Mirri, Weatherlight Duelist'), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox'), od = bf(s, 'Lab Dragon', 1), oo = bf(s, 'Lab Ox', 1), oe = bf(s, 'Lab Elf', 1); att(s, [mi, be, ox]); s.show('Mirri trigger'); cast(s, 'Path to Exile', 1, ['Plains'], [[/target/i, see(s, mi), 1]]); res(s, 'Path resolved', [[/search/i, 'Forest', 0, true]]); lands(s); zones(s, 'exile'); res(s, 'Mirri trigger resolved');
    tryBlk(s, 'Lab Dragon blocks Lab Bear, Lab Ox blocks Lab Ox', [[od, be], [oo, ox]]); blk(s, [[od, ox]]); dmg(s); zones(s, 'graveyard'); ch(s, od); goto_(s, 9, 'beginning_of_combat'); att(s, [od, oo, oe], 0); blk(s); dmg(s);
  },
  'R7b-194'() {
    const s = new S('R7b-194', [{ command: ['Atla Palani, Nest Tender'], battlefield: ['Lab Bear', 'Ravenous Amulet', 'Plains', 'Forest', ...n(2, 'Mountain')], hand: ['Shields of Velis Vel'], library: ['Lab Relic', 'Lab Dragon', 'Island', ...n(6, 'Island')] }, {}, {}, {}], { turn: 8 });
    const at = cmd(s), be = bf(s, 'Lab Bear'), am = bf(s, 'Ravenous Amulet'), dr = s.t.players[0].zones.library[1]; counters(s, am, 'soul', 2); for (const m of perms(s, 'Mountain')) tapd(s, m); lands(s); cast(s, 'Shields of Velis Vel', 0, ['Plains'], [[/target/i, 'p0', 0]]); res(s, 'Shields resolved'); ch(s, be); ch(s, at); abs(s, am); use(s, am, says(/"draw"/), 0, ['Forest'], [[/sacrifice/i, see(s, be), 0]]); s.show('Amulet activated, Atla triggers');
    res(s, 'Atla trigger resolved'); ch(s, dr); lib(s); cntHands(s); res(s, 'Amulet ability resolved'); zone(s, 'hand'); ch(s, am); goto_(s, 12, 'main1'); lands(s); use(s, am, says(/\{4\}/), 0, ['Plains', 'Forest', 'Mountain', 'Mountain']); s.show('Amulet activated'); zone(s, 'graveyard'); res(s, 'Amulet ability resolved'); lives(s);
  },
  'R7b-198'() {
    const s = new S('R7b-198', [{ battlefield: ['The Queen of Dale'], hand: ['Ajani, Nacatl Pariah', 'Lab Relic'], library: ['Forest', 'Plains', ...n(5, 'Plains')] }, { battlefield: ['Lab Ox'] }, { battlefield: n(4, 'Mountain'), hand: ['Disrupt Decorum'] }], { turn: 8 });
    s.t = { ...s.t, players: s.t.players.map((p) => (p.seat === 1 ? { ...p, name: 'Cara' } : p.seat === 2 ? { ...p, name: 'Opp' } : p)) }; s.note('runner: Cara sits second and Opp third, as the turn order of this scene says');
    const qu = bf(s, 'The Queen of Dale'), aj = byHand(s, 'Ajani, Nacatl Pariah'), ox = bf(s, 'Lab Ox', 1); resAll(s, 'before the play: Ajani made his Cat'); const cat = mineAll(s).find((i) => s.name(i) === 'Cat Warrior'); fromEnd(s, 10, 2, 'main1'); all(s); cast(s, 'Disrupt Decorum', 2, n(4, 'Mountain')); s.show('Queen trigger'); res(s, 'Queen trigger resolved', [[/discard/i, 'Lab Relic', 0]]); zone(s, 'hand'); zone(s, 'graveyard'); res(s, 'Decorum resolved'); all(s); const so = mineAll(s).find((i) => /Soldier/.test(s.name(i)));
    goto_(s, 11, 'beginning_of_combat'); all(s); const rest = [aj, cat, qu, so]; tryAtt(s, 'the Cat Warrior attacks Opp, the others Cara', rest.map((i) => [i, i === cat ? 2 : 1])); tryAtt(s, 'the Cat Warrior stays home', rest.filter((i) => i !== cat).map((i) => [i, 1])); att(s, rest.map((i) => [i, 1])); blk(s, [[ox, cat]]); dmg(s); s.show('Ajani trigger'); res(s, 'Ajani trigger resolved', [[/exile|return/i, true, 0]]); ch(s, aj); combat(s); all(s); next(s, 'main2'); use(s, aj, loy(0), 0, []); each(s, '0 ability resolved'); all(s); lives(s);
  },
  'R7b-202'() {
    const s = new S('R7b-202', [{ battlefield: ['Quest for Renewal', 'Lab Bear', 'Lab Ox', ...n(4, 'Mountain')], hand: ['Disrupt Decorum'] }, { battlefield: ['Lab Ox', ...n(2, 'Plains')], hand: ['Resolute Reinforcements'] }, {}, {}], { turn: 8 });
    const qr = bf(s, 'Quest for Renewal'), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox'), oo = bf(s, 'Lab Ox', 1); counters(s, qr, 'quest', 2); att(s, [be, ox]); s.show('Quest triggers'); each(s, 'Quest trigger resolved', [[/counter/i, true, 0, true]]); if (s.t.cards[qr].counters.quest < 4) s.note('runner: see the answers above'); ch(s, qr); blk(s); dmg(s); next(s, 'main2'); cast(s, 'Disrupt Decorum', 0, n(4, 'Mountain')); res(s, 'Decorum resolved'); ch(s, oo); next(s, 'end');
    cast(s, 'Resolute Reinforcements', 1, n(2, 'Plains')); res(s, 'Reinforcements resolved'); res(s, 'its trigger resolved'); all(s, 1); ch(s, be); ch(s, ox); goto_(s, 9, 'upkeep'); ch(s, be); ch(s, ox); lands(s); goto_(s, 9, 'beginning_of_combat'); const rr = bf(s, 'Resolute Reinforcements', 1); tryNone(s); tryAtt(s, "Opp's Lab Ox attacks You", [[oo, 0]]); tryAtt(s, 'only Lab Ox attacks, and Cara', [[oo, 2]]); att(s, [[oo, 2], [rr, 0]]); blk(s, [[be, rr]]); dmg(s); zones(s, 'graveyard');
  },
  'R7b-206'() {
    const s = new S('R7b-206', [{ battlefield: ['Wolf-Skull Shaman'], library: ['Lab Elf', 'Lab Bear', ...n(6, 'Forest')] }, {}], { turn: 7 });
    const [le, lb] = s.t.players[0].zones.library, asks = [[/reveal|look/i, (q) => { s.note(`runner: asked: "${q.text}"${q.options ? ` ${q.options.join(' | ')}` : ''}`); return q.kind === 'may' ? true : q.kind === 'dig' || q.kind === 'order_library' ? { top: [], away: q.cards } : q.options ? 0 : q.among ?? true; }, 0, true]]; fromEnd(s, 8, 0, 'upkeep'); s.show('upkeep'); res(s, 'Shaman trigger resolved', asks); seenBy(s, le, 0); seenBy(s, le, 1); lib(s, 0, 3); all(s); next(s, 'main1'); zone(s, 'hand'); goto_(s, 10, 'upkeep'); s.show('next upkeep'); res(s, 'Shaman trigger resolved', asks); seenBy(s, lb, 0); seenBy(s, lb, 1); lib(s, 0, 3); all(s);
  },
  'R7b-210'() {
    const s = new S('R7b-210', [{ command: ['Atla Palani, Nest Tender'], battlefield: n(3, 'Mountain'), hand: ['Greater Gargadon'], library: ['Lab Relic', 'Zacama, Primal Calamity', ...n(6, 'Forest')] }, {}, {}, {}], { turn: 8 });
    const at = cmd(s), gg = inz(s, 'Greater Gargadon', 'hand'), za = s.t.players[0].zones.library[1], sac = (a) => other(a) && a.keyword !== 'suspend' && /sacrifice/.test(JSON.stringify(a.costs)); attempt(s, "Gargadon's sacrifice ability while it is in the hand", () => use(s, gg, sac, 0, [], [[/sacrifice/i, see(s, at), 0]], { zone: 'hand' })); use(s, gg, kw('suspend'), 0, ['Mountain'], [], { zone: 'hand' }); s.show('suspended: is anything on the stack?'); zone(s, 'exile'); lands(s);
    use(s, at, other, 0, n(2, 'Mountain')); res(s, 'Egg made'); all(s); const egg = mineAll(s).find((i) => s.name(i) === 'Egg'); use(s, gg, sac, 0, [], [[/sacrifice/i, see(s, egg), 0]], { zone: 'exile' }); s.show('Gargadon ability activated'); zone(s, 'exile'); res(s, 'Atla trigger resolved'); ch(s, za); lib(s); lands(s); res(s, 'Gargadon ability resolved'); zone(s, 'exile'); s.show('any trigger of Zacama?'); goto_(s, 12, 'upkeep'); s.show('upkeep'); res(s, 'suspend trigger resolved'); zone(s, 'exile');
  },
  'R7b-214'() {
    const s = new S('R7b-214', [{ command: ['Ingris Stingerquill'], battlefield: ['Black Widow, Super Spy', 'Hawkeye, Young Avenger', 'Swamp'] }, { library: ['Island', 'Esper Sentinel', 'Lab Relic', ...n(5, 'Island')] }], { turn: 8 });
    const ig = cmd(s), bw = bf(s, 'Black Widow, Super Spy'), [is, es] = s.t.players[1].zones.library; att(s, [ig, bw], 1, [[/target/i, 'p1', 0, true]]); s.show('Ingris triggers'); s.note(`stack, bottom first: ${s.snap.stack.items.map((i) => `${i.source.name}: ${i.text}`).join(' || ')}`); each(s, 'Ingris trigger resolved', [], () => lives(s)); blk(s); dmg(s); s.show('Widow trigger'); res(s, 'Widow trigger resolved', [[/counter|cast/i, (q) => { s.note(`runner: asked: "${q.text}" ${(q.options ?? []).join(' | ')}`); return q.options ? Math.max(0, q.options.findIndex((o) => !/put a \+1/i.test(o))) : /counter/i.test(q.text) ? false : true; }, 0, true]]); ch(s, bw); zones(s, 'exile'); lib(s, 1, 2);
    next(s, 'main2'); offered(s, is); attempt(s, 'the exiled Island as a land drop', () => landNow(s, is)); offered(s, es); costs(s, es); cast(s, es, 0, ['Swamp'], [], {}, 'exile'); lands(s); res(s, 'Sentinel resolved'); ch(s, es); zones(s, 'exile');
  },
  'R7b-218'() {
    const s = new S('R7b-218', [{ battlefield: ['Lab Ox', 'Lab Bear', 'Lab Elf', ...n(6, 'Mountain')], hand: ['Full Throttle'] }, {}], { turn: 8 });
    const ox = bf(s, 'Lab Ox'), be = bf(s, 'Lab Bear'), el = bf(s, 'Lab Elf'), three = () => [ox, be, el].forEach((i) => ch(s, i)), again = () => { next(s, 'end_of_combat'); three(); around(s); who(s); if (s.t.step !== 'beginning_of_combat') next(s, 'beginning_of_combat'); s.show('beginning of combat'); three(); res(s, 'trigger at the beginning of combat resolved'); three(); }; tapd(s, el); cast(s, 'Full Throttle', 0, n(6, 'Mountain')); res(s, 'Throttle resolved'); s.note(`extra phases noted: ${JSON.stringify(s.snap?.overlay.extraPhases ?? null)}`);
    next(s, 'beginning_of_combat'); s.show('beginning of combat'); if (s.snap.stack.items.length) res(s, 'trigger at the beginning of combat resolved'); three(); att(s, [ox, be]); blk(s); dmg(s); again(); att(s, [ox]); blk(s); dmg(s); again(); att(s, [ox, be]); blk(s); dmg(s); three(); next(s, 'main2'); three(); goto_(s, 8, 'end'); three(); lives(s); goto_(s, 9, 'upkeep'); s.show('after the turn');
  },
});
