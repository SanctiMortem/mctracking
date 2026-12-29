// @ts-nocheck
/** Audit round 7, chunk b1: transcripts of the described plays. `npx tsx <this file> R7b-001 …` plays some, without ids all. */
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
  'R7b-001'() {
    const s = new S('R7b-001', [{ command: ['Arcades, the Strategist'], battlefield: [...n(2, 'Plains'), ...n(3, 'Island'), ...n(3, 'Forest')], hand: ['Assemble the Players', 'Fierce Guardianship'], library: ['Wall of Tears', 'Lab Ox', 'Wall of Junk'] }, { battlefield: n(2, 'Island'), hand: ['Lab No'] }], { turn: 8 });
    cmd(s); cast(s, 'Assemble the Players', 0, n(2, 'Plains')); cast(s, 'Lab No', 1, n(2, 'Island'), [[/target/i, 'Assemble the Players', 1]]);
    prio(s, 0); const fg = inz(s, 'Fierce Guardianship', 'hand'); costs(s, fg); cast(s, fg, 0, [], [[/target/i, 'Lab No', 0]], { alt: 'other' }); lands(s); res(s, 'Guardianship resolved'); zones(s, 'graveyard'); resAll(s); zones(s, 'graveyard');
    const wt = s.t.players[0].zones.library[0]; topSeen(s); offered(s, wt); costs(s, wt); cast(s, wt, 0, n(2, 'Island'), [], {}, 'library'); lands(s); res(s, 'Wall of Tears resolved'); res(s, 'Arcades trigger resolved'); zone(s, 'hand'); lib(s, 0, 3); topSeen(s);
    const wj = s.t.players[0].zones.library[0]; offered(s, wj); costs(s, wj); attempt(s, 'Wall of Junk from the top of the library', () => cast(s, wj, 0, ['Island', 'Forest'], [], {}, 'library')); lands(s);
  },
  'R7b-005'() {
    const s = new S('R7b-005', [{ battlefield: ['Inti, Seneschal of the Sun', ...n(3, 'Island'), ...n(4, 'Mountain')], hand: ['Dack Fayden'], library: ['Lab Ox', 'Lab Dragon', 'Matzalantli, the Great Door', 'Lab Bear', 'Lab Bolt', ...n(3, 'Island')] }, {}], { turn: 8 });
    cast(s, 'Dack Fayden', 0, [...n(2, 'Island'), 'Mountain']); res(s, 'Dack resolved'); const da = bf(s, 'Dack Fayden'); ch(s, da); use(s, da, loy(1), 0, [], [[/target/i, 'p0', 0]]); ch(s, da); res(s, '+1 resolved', [[/discard/i, ['Lab Ox', 'Lab Dragon'], 0]]); zone(s, 'hand'); zone(s, 'graveyard');
    s.show('how often Inti triggered'); res(s, 'Inti trigger resolved'); zone(s, 'exile'); lib(s, 0, 3); const mz = inz(s, 'Matzalantli', 'exile') ?? inz(s, 'Matzalantli, the Great Door', 'exile'); costs(s, mz); offered(s, mz);
    attempt(s, 'Matzalantli for nothing', () => cast(s, mz, 0, [], [], {}, 'exile')); cast(s, mz, 0, ['Island', ...n(2, 'Mountain')], [], {}, 'exile'); lands(s); res(s, 'Matzalantli resolved');
    use(s, mz, other, 0, []); res(s, 'its ability resolved', [[/discard/i, 'Lab Bear', 0]]); zone(s, 'graveyard'); res(s, 'Inti trigger resolved'); zone(s, 'exile'); const bo = inz(s, 'Lab Bolt', 'exile'); offered(s, bo); lands(s);
    next(s, 'end'); offered(s, bo); goto_(s, 9, 'upkeep'); prio(s, 0); offered(s, bo); attempt(s, "Lab Bolt from exile in Opp's upkeep", () => cast(s, bo, 0, ['Mountain'], [[/target/i, 'p1', 0]], {}, 'exile')); zone(s, 'exile');
  },
  'R7b-009'() {
    const s = new S('R7b-009', [{ battlefield: ['Augur of Autumn', 'Lab Ox', ...n(3, 'Forest'), ...n(3, 'Plains')], hand: ['Lab Elf'], library: ['Esper Sentinel', 'Forest', 'Lab Dragon', ...n(5, 'Plains')] }, { battlefield: [...n(4, 'Forest'), ...n(2, 'Plains')], hand: ['Lab Bear', 'Lab Relic', 'Lab Shrine'] }, { battlefield: n(2, 'Mountain'), hand: ['Lab Bolt'] }], { turn: 8 });
    const es = s.t.players[0].zones.library[0], fo = s.t.players[0].zones.library[1]; offered(s, es); attempt(s, 'Esper Sentinel from the top of the library', () => cast(s, es, 0, ['Plains'], [], {}, 'library'));
    cast(s, 'Lab Elf', 0, ['Forest']); res(s, 'Elf resolved'); offered(s, es); costs(s, es); cast(s, es, 0, ['Plains'], [], {}, 'library'); res(s, 'Sentinel resolved'); ch(s, es); lands(s);
    play_(s, fo, 'plays the Forest from the top of the library'); lands(s); lib(s, 0, 3); topSeen(s); say(s, 'another land from the top would be needed to see the land play used; the hand is empty'); zone(s, 'hand');
    goto_(s, 9, 'main1'); cast(s, 'Lab Bear', 1, n(2, 'Forest')); s.show('Bear cast'); res(s, 'Bear resolved'); cast(s, 'Lab Relic', 1, n(2, 'Forest')); s.show('Relic cast'); res(s, 'Sentinel trigger resolved', [[/pay/i, false, 1]]); zone(s, 'hand'); res(s, 'Relic resolved');
    cast(s, 'Lab Shrine', 1, n(2, 'Plains')); s.show('Shrine cast'); cast(s, 'Lab Bolt', 2, ['Mountain'], [[/target/i, es, 2]]); s.show('Bolt cast'); res(s, 'Sentinel trigger resolved', [[/pay/i, payX(s, 1), 2]]); lands(s, 2); zone(s, 'hand'); res(s, 'Bolt resolved'); zone(s, 'graveyard'); res(s, 'Shrine resolved');
  },
  'R7b-013'() {
    const s = new S('R7b-013', [{ command: ['Henzie "Toolbox" Torre'], battlefield: [...n(7, 'Forest'), 'Swamp', 'Mountain'], hand: ['Outcaster Trailblazer', 'Evercoat Ursine', 'Primeval Herald'], library: ['Lab Dragon', 'Swamp', 'Swamp', 'Lab Ox', 'Mountain', 'Mountain', ...n(8, 'Forest')] }, {}], { turn: 8 });
    cmd(s); const ot = inz(s, 'Outcaster Trailblazer', 'hand'), eu = inz(s, 'Evercoat Ursine', 'hand'), ph = inz(s, 'Primeval Herald', 'hand'); [ot, eu, ph].forEach((i) => costs(s, i));
    cast(s, ot, 0, n(3, 'Forest')); res(s, 'Trailblazer resolved'); res(s, 'its trigger resolved', [[/colou?r|mana/i, /green|\{G\}/i, 0]]); float(s); costs(s, eu, 0, { alt: 'blitz' }); cast(s, eu, 0, n(3, 'Forest'), [], { alt: 'blitz' }); float(s); lands(s);
    order(s, /Trailblazer/, /Ursine/); res(s, 'Ursine resolved'); ch(s, eu); res(s, 'first hideaway resolved', [[/hideaway|exile/i, 'Lab Dragon', 0]]); zone(s, 'exile'); lib(s, 0, 4); res(s, 'second hideaway resolved', [[/hideaway|exile/i, 'Lab Ox', 0]]); zone(s, 'exile'); lib(s, 0, 4); res(s, 'Trailblazer trigger resolved'); cntHands(s);
    costs(s, ph, 0, { alt: 'blitz' }); cast(s, ph, 0, ['Forest', 'Swamp', 'Mountain'], [], { alt: 'blitz' }); lands(s); res(s, 'Herald resolved'); s.show('triggers'); res(s, 'Herald trigger resolved', [[/search/i, 'Forest', 0, true]]); lands(s); cntHands(s);
    att(s, [eu, ph]); res(s, 'attack trigger resolved', [[/search/i, 'Forest', 0, true]]); lands(s); blk(s); dmg(s); const dr = inz(s, 'Lab Dragon', 'exile'); res(s, 'Ursine trigger resolved', [[/play|cast|which/i, (q) => (q.kind === 'may' ? true : q.among?.includes(dr) ? [dr] : q.options ? Math.max(0, q.options.findIndex((o) => /Dragon/.test(o))) : 0), 0, true]]); zone(s, 'exile'); lands(s); res(s, 'Dragon resolved'); s.show('triggers'); if (s.snap.stack.items.length) res(s, 'Trailblazer trigger resolved'); cntHands(s);
    next(s, 'end'); s.show('end step'); each(s, 'end step trigger'); cntHands(s); zone(s, 'graveyard'); zone(s, 'exile'); all(s); lands(s);
  },
  'R7b-017'() {
    const s = new S('R7b-017', [{ command: ['Voja, Jaws of the Conclave'], battlefield: [...n(6, 'Forest'), 'Mountain', 'Plains'], hand: ['Champions of the Perfect', 'Lab Elf', 'Deflecting Swat', 'Lab Bear'] }, { battlefield: [...n(2, 'Island'), ...n(2, 'Plains')], hand: ['Lab No', 'Lab Exile'] }], { turn: 8 });
    cmd(s); const cp = inz(s, 'Champions of the Perfect', 'hand'), sw = inz(s, 'Deflecting Swat', 'hand'); costs(s, cp); cast(s, cp, 0, n(4, 'Forest'), [[/behold|elf|exile/i, 'Lab Elf', 0, true]]); s.show('Champions cast'); zone(s, 'exile'); cntHands(s);
    cast(s, 'Lab No', 1, n(2, 'Island'), [[/target/i, 'Champions of the Perfect', 1]]); prio(s, 0); costs(s, sw); cast(s, sw, 0, [], [[/target/i, 'Lab No', 0]], { alt: 'other' }); lands(s); res(s, 'Swat resolved', [[/new target|target/i, (q) => { if (q.kind === 'may') return true; s.note(`runner: offered: ${(q.among ?? q.options ?? []).map((i) => s.label(i)).join(', ')}`); if (q.options) return Math.max(0, q.options.findIndex((o) => /Swat/.test(o))); return q.among.filter((i) => s.label(i) === 'Deflecting Swat').slice(0, 1); }, 0, true]]);
    zones(s, 'graveyard'); res(s, 'Lab No resolved'); zones(s, 'graveyard'); res(s, 'Champions resolved'); ch(s, cp); cntHands(s); cast(s, 'Lab Bear', 0, n(2, 'Forest')); s.show('Bear cast'); res(s, 'draw trigger resolved'); cntHands(s); res(s, 'Bear resolved');
    cast(s, 'Lab Exile', 1, n(2, 'Plains'), [[/target/i, cp, 1]]); res(s, 'Exile resolved'); s.show('trigger'); res(s, 'leaves trigger resolved'); zones(s, 'exile'); zone(s, 'hand');
  },
  'R7b-021'() {
    const s = new S('R7b-021', [{ command: ['Kolodin, Triumph Caster'], battlefield: ['Cid, Freeflier Pilot', 'Depala, Pilot Exemplar', ...n(5, 'Plains'), ...n(5, 'Mountain')], hand: ['Skysovereign, Consul Flagship'], library: ['Knight Paladin', 'Mountain', 'Lab Bear', ...n(3, 'Plains')] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const sk = inz(s, 'Skysovereign, Consul Flagship', 'hand'), de = bf(s, 'Depala, Pilot Exemplar'), ci = bf(s, 'Cid, Freeflier Pilot'); costs(s, sk); cast(s, sk, 0, n(4, 'Mountain')); lands(s); res(s, 'Skysovereign resolved', [[/target/i, 'Lab Ox', 0]]); res(s, 'its trigger resolved'); zones(s, 'graveyard');
    use(s, sk, kw('crew'), 0, [], [[/crew|tap/i, [de], 0]]); s.show('crewed: the stack'); ch(s, sk); res(s, 'Depala trigger resolved', [[/pay|how much|X/, payWith(s, 2, n(2, 'Plains')), 0, true]]); lands(s); zone(s, 'hand'); lib(s); ch(s, sk); res(s, 'crew resolved'); ch(s, sk);
    const kp = inz(s, 'Knight Paladin', 'hand'); if (kp) { costs(s, kp); cast(s, kp, 0, s.t.players[0].zones.battlefield.filter((i) => /^(Plains|Mountain)$/.test(s.name(i)) && !s.t.cards[i].tapped).slice(0, 4)); lands(s); res(s, 'Paladin resolved'); res(s, 'its trigger resolved'); lives(s); use(s, kp, kw('crew'), 0, [], [[/crew|tap/i, [ci], 0]]); res(s, 'crew resolved'); ch(s, kp); } ch(s, sk); ch(s, de); ch(s, ci);
  },
  'R7b-025'() {
    const s = new S('R7b-025', [{ command: ['Vihaan, Goldwaker'], battlefield: ['Locke, Treasure Hunter', 'Mondrak, Glory Dominus', 'Mountain', 'Plains'], library: ['Blasphemous Act'] }, { battlefield: ['Lab Ox', 'Lab Bear', 'Lab Dragon'], library: ['Forest'] }], { turn: 8 });
    const lo = bf(s, 'Locke, Treasure Hunter'); att(s, [lo]); res(s, 'Mug resolved'); zones(s, 'graveyard'); many(s, 'Treasure'); const ba = inz(s, 'Blasphemous Act', 'graveyard'); costs(s, ba); offered(s, ba);
    attempt(s, 'Blasphemous Act in the declare attackers step', () => cast(s, ba, 0, ['Mountain', 'Plains', 'Treasure', 'Treasure'], [], {}, 'graveyard')); tryBlk(s, 'Lab Ox blocks Locke', [[bf(s, 'Lab Ox', 1), lo]]); blk(s); dmg(s); next(s, 'main2'); costs(s, ba); lands(s);
    cast(s, ba, 0, ['Mountain', 'Plains', 'Treasure:R', 'Treasure:R'], [], {}, 'graveyard'); lands(s); many(s, 'Treasure'); float(s); res(s, 'Act resolved'); zones(s, 'graveyard'); zones(s, 'exile');
  },
  'R7b-029'() {
    const s = new S('R7b-029', [{ command: ['Captain Kirk, Boldly Going'], battlefield: ['Giant Space Amoeba'], graveyard: ['Starship Enterprise'] }, { battlefield: ['Lab Dragon', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], { turn: 8 });
    const ki = cmd(s), am = bf(s, 'Giant Space Amoeba'), dr = bf(s, 'Lab Dragon', 1); order(s, /Kirk/, /Amoeba/); att(s, [ki, am], 1, [[/target/i, dr, 0]]); ch(s, ki); ch(s, am); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, am, 1]]); res(s, 'Kill resolved'); zone(s, 'graveyard');
    res(s, 'Amoeba trigger resolved'); ch(s, dr); all(s); s.show('what is on the stack'); lib(s, 0, 4); res(s, 'Kirk trigger resolved', [[/search|which|where|graveyard|library/i, (q) => { if (q.options) { s.note('runner: chooses the graveyard only'); return Math.max(0, q.options.findIndex((o) => /graveyard/i.test(o) && !/library/i.test(o))); } if (q.among) { s.note(`runner: offered: ${q.among.map((i) => `${s.name(i)} (${s.zoneOf(i)})`).join(', ')}`); return q.among.filter((i) => s.name(i) === 'Starship Enterprise').slice(0, 1); } return true; }, 0, true]]); zone(s, 'hand'); zone(s, 'graveyard'); lib(s, 0, 4);
    blk(s, [[dr, ki]]); dmg(s); ch(s, dr); ch(s, ki);
  },
  'R7b-033'() {
    const s = new S('R7b-033', [{ command: ['Errant and Giada'], battlefield: ['Elspeth, Storm Slayer', ...n(3, 'Island')], library: ['Misleading Signpost', 'Lab Rite'] }, { battlefield: ['Lab Dragon', 'Lab Ox'] }], { turn: 8 });
    cmd(s); const el = bf(s, 'Elspeth, Storm Slayer'); ch(s, el); if (!s.t.cards[el].counters.loyalty) counters(s, el, 'loyalty', 5); ch(s, el); fromEnd(s, 9, 1, 'main1'); const dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1);
    att(s, [[dr, 'Elspeth, Storm Slayer'], [ox, 0]]); prio(s, 0); const ms = s.t.players[0].zones.library[0]; topSeen(s); offered(s, ms); costs(s, ms); cast(s, ms, 0, n(3, 'Island'), [], {}, 'library'); lands(s); res(s, 'Signpost resolved', [[/target/i, dr, 0]]); s.show('its trigger'); lib(s, 0, 3);
    res(s, 'Signpost trigger resolved', [[/attack|reselect|which/i, (q) => { if (q.kind === 'may') return true; const l = (q.options ?? q.among).map((i) => s.label(i)); s.note(`runner: offered: ${l.join(', ')}`); const k = l.findIndex((x) => /^You\b/.test(x)); return q.options ? Math.max(0, k) : [q.among[Math.max(0, k)]]; }, 0, true]]); combat(s); ch(s, dr); s.show('stack'); blk(s); dmg(s); ch(s, el);
  },
  'R7b-037'() {
    const s = new S('R7b-037', [{ command: ['Galadriel, Light of Valinor'], battlefield: ['Wolverine Riders', ...n(2, 'Forest'), ...n(2, 'Island')], hand: ['Pond Prophet', "Man-o'-War"], library: ['Mountain', 'Swamp', 'Plains', 'Lab Relic', 'Lab Shrine'] }, { battlefield: ['Lab Ox'] }, {}, {}], { turn: 8 });
    const ga = cmd(s), wr = bf(s, 'Wolverine Riders'), pp = inz(s, 'Pond Prophet', 'hand'), mw = inz(s, "Man-o'-War", 'hand'); s.note('runner: the top of your library is Mountain, Swamp, Plains, Lab Relic, Lab Shrine, so that the draws can be told apart'); fromEnd(s, 8, 0, 'upkeep');
    order(s, /Riders/, /Galadriel/); s.show('upkeep'); res(s, 'Riders upkeep trigger resolved', [[/choose/i, /counter/i, 0]]); s.show('two triggers'); res(s, 'top trigger resolved', [[/choose/i, /counter/i, 0]]); all(s); res(s, 'next trigger resolved'); lives(s); goto_(s, 8, 'main1'); zone(s, 'hand');
    order(s, /Prophet/, /Galadriel/); cast(s, pp, 0, n(2, 'Forest')); res(s, 'Prophet resolved', [[/choose/i, /mana|\{G\}|add/i, 0]]); s.show('triggers'); res(s, 'top trigger resolved', [[/choose/i, /mana|\{G\}|add/i, 0]]); float(s); res(s, 'next trigger resolved'); zone(s, 'hand');
    s.rules.unshift({ when: /order your/i, say: (q) => [...q.items].sort((a, b) => Number(/Galadriel/.test(a.label)) - Number(/Galadriel/.test(b.label))).map((i) => i.id), always: true });
    cast(s, mw, 0, ['Island'], [[/target/i, pp, 0]]); float(s); lands(s); res(s, 'Man-o\'-War resolved', [[/choose/i, /scry/i, 0], [/target/i, pp, 0]]); s.show('triggers'); res(s, 'Galadriel trigger resolved', [[/choose/i, /scry/i, 0], [/scry/i, keepTop, 0]]); zone(s, 'hand'); res(s, "Man-o'-War trigger resolved"); zone(s, 'hand');
    cast(s, pp, 0, ['Island']); float(s); lands(s); res(s, 'Prophet resolved again'); s.show('triggers'); if (s.snap.stack.items.length) each(s, 'trigger resolved'); zone(s, 'hand'); lives(s); cntHands(s); all(s);
    goto_(s, 9, 'upkeep'); s.show("Opp's upkeep"); s.rules = s.rules.filter((r) => !/order/.test(String(r.when))); order(s, /Riders/, /Galadriel/); res(s, 'Riders upkeep trigger resolved', [[/choose/i, /counter/i, 0]]); res(s, 'top trigger resolved', [[/choose/i, /counter/i, 0]]); all(s); res(s, 'next trigger resolved'); lives(s);
  },
  'R7b-041'() {
    const s = new S('R7b-041', [{ command: ['Scion of the Ur-Dragon'], battlefield: ['Dragon Tempest', ...n(2, 'Swamp')], hand: ['Stitch Together'], graveyard: ['Old Gnawbone', ...n(6, 'Swamp')] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const sc = cmd(s), og = inz(s, 'Old Gnawbone', 'graveyard'); cast(s, 'Stitch Together', 0, n(2, 'Swamp'), [[/target/i, og, 0]]); order(s, /haste/i, /damage/i); res(s, 'Stitch resolved', [[/target/i, 'p1', 0]]); zone(s, 'graveyard'); zone(s, 'hand'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, sc, 1]]);
    res(s, 'Kill resolved', [[/command zone/i, true, 0]]); zone(s, 'command'); res(s, 'top trigger resolved'); lives(s); many(s, 'Treasure'); res(s, 'next trigger resolved'); ch(s, og); att(s, [og]); blk(s); dmg(s); res(s, 'Gnawbone trigger resolved'); many(s, 'Treasure'); lives(s);
  },
  'R7b-045'() {
    const s = new S('R7b-045', [{ command: ['Yedora, Grave Gardener'], battlefield: n(6, 'Forest'), hand: ['Flourishing Bloom-Kin', 'Bumi, Eclectic Earthbender'] }, {}, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const F = perms(s, 'Forest'), f6 = F[5], bk = downBf(s, 'Flourishing Bloom-Kin'), bu = inz(s, 'Bumi, Eclectic Earthbender', 'hand'); ch(s, bk); cast(s, bu, 0, F.slice(0, 5)); res(s, 'Bumi resolved', [[/target/i, f6, 0]]); res(s, 'earthbend resolved'); ch(s, f6); abs(s, f6);
    goto_(s, 11, 'main1'); zone(s, 'hand'); faceUp(s, bk, 0, F.slice(0, 5)); s.show('turned face up'); res(s, 'its trigger resolved', [[/search|battlefield|hand|Forest/i, (q) => { if (q.kind === 'may') return true; if (q.options) return 0; if (q.kind === 'search' || q.kind === 'choose_objects') return q.among.slice(0, q.max); return 0; }, 0, true]]); lands(s); zone(s, 'hand'); ch(s, bk); s.land('Forest'); lands(s); ch(s, bk);
    att(s, [[bu, 1], [bk, 1], [f6, 2]]); res(s, 'Bumi trigger resolved'); [f6, bu, bk].forEach((i) => ch(s, i)); cast(s, 'Lab Kill', 2, n(2, 'Swamp'), [[/target/i, f6, 2]]); res(s, 'Kill resolved'); s.show('return trigger'); res(s, 'return trigger resolved'); ch(s, f6); combat(s); lands(s); ch(s, bk); blk(s); dmg(s);
  },
  'R7b-049'() {
    const s = new S('R7b-049', [{ command: ['Beorn the Fierce'], battlefield: ['Kodama of the West Tree', 'Forest'], hand: ["Tamiyo's Safekeeping"] }, { battlefield: ['Lab Ox', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], { turn: 8 });
    cmd(s); const ko = bf(s, 'Kodama of the West Tree'), ox = bf(s, 'Lab Ox', 1); next(s, 'beginning_of_combat', [[/target/i, ko, 0]]); s.show('beginning of combat'); res(s, 'Beorn trigger resolved'); ch(s, ko); cntHands(s); att(s, [ko]); blk(s, [[ox, ko]]);
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, ko, 1]]); cast(s, "Tamiyo's Safekeeping", 0, ['Forest'], [[/target/i, ko, 0]]); res(s, 'Safekeeping resolved'); lives(s); ch(s, ko); res(s, 'Kill resolved'); ch(s, ko); zones(s, 'graveyard'); dmg(s, [[/divide|assign/i, { divide: [3, 2] }, 0]]); zones(s, 'graveyard'); s.show('Kodama trigger'); res(s, 'Kodama trigger resolved', [[/search|Forest/i, 'Forest', 0, true]]); lands(s);
  },
  'R7b-053'() {
    const s = new S('R7b-053', [{ command: ['Captain Kirk, Boldly Going'], battlefield: [...n(4, 'Forest'), ...n(2, 'Island')], hand: ['Harmonize', 'U.S.S. Defiant, Mirror Migrant'] }, { battlefield: n(6, 'Swamp'), hand: ['Lab Kill', 'Lab Wrath'] }], { turn: 8 });
    const ki = cmd(s), de = inz(s, 'U.S.S. Defiant, Mirror Migrant', 'hand'); cast(s, 'Harmonize', 0, n(4, 'Forest')); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, ki, 1]]); cast(s, de, 0, n(2, 'Island')); res(s, 'Defiant resolved', [[/target/i, ki, 0]]); s.show('its trigger'); res(s, 'Defiant trigger resolved'); phased(s); zone(s, 'command');
    res(s, 'Kill resolved'); zones(s, 'graveyard'); cntHands(s); res(s, 'Harmonize resolved'); cntHands(s); goto_(s, 9, 'main1'); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); res(s, 'Wrath resolved'); phased(s); zones(s, 'graveyard');
    goto_(s, 10, 'upkeep'); s.show('your upkeep'); goto_(s, 10, 'main1'); ch(s, ki); ch(s, de); s.show('main phase'); use(s, de, kw('station'), 0, [], [[/station|tap|creature/i, [ki], 0]]); res(s, 'station resolved'); ch(s, de); ch(s, ki);
  },
  'R7b-057'() {
    const s = new S('R7b-057', [{ command: ['Fynn, the Fangbearer'], battlefield: ['Venerated Rotpriest', 'Mirkwood Spider', ...n(2, 'Forest')], hand: ['Heroic Intervention'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const fy = cmd(s), vr = bf(s, 'Venerated Rotpriest'), sp = bf(s, 'Mirkwood Spider'); att(s, [fy, vr, sp]); s.show('attack triggers'); res(s, 'Spider trigger resolved'); ch(s, fy); people(s); s.show('is anything on the stack?');
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, sp, 1]]); s.show('Kill cast'); res(s, 'Rotpriest trigger resolved', [[/target/i, 'p1', 0]]); people(s); cast(s, 'Heroic Intervention', 0, n(2, 'Forest')); s.show('Intervention cast'); res(s, 'Intervention resolved'); [fy, vr, sp].forEach((i) => ch(s, i)); res(s, 'Kill resolved'); all(s); zones(s, 'graveyard');
    blk(s); dmg(s); people(s); s.show('triggers'); each(s, 'trigger resolved', [], () => people(s)); people(s);
  },
  'R7b-061'() {
    const s = new S('R7b-061', [{ command: ['Ingris Stingerquill'], battlefield: ['Lab Ox', 'D-7 Battle Cruiser'], hand: ['Firebender Ascension'] }, {}, {}, {}], { turn: 4 });
    cmd(s); const fa = byHand(s, 'Firebender Ascension'); resAll(s, 'before the play: the Ascension made its token on an earlier turn'); counters(s, fa, 'quest', 3 - (s.t.cards[fa].counters.quest ?? 0)); fromEnd(s, 8, 0, 'main1'); const so = s.t.players[0].zones.battlefield.find((i) => /Soldier/.test(s.name(i))), ox = bf(s, 'Lab Ox'), d7 = bf(s, 'D-7 Battle Cruiser'); all(s);
    use(s, d7, kw('station'), 0, [], [[/station|tap/i, [ox], 0]]); res(s, 'station resolved'); ch(s, d7); next(s, 'beginning_of_combat'); s.show('beginning of combat'); res(s, 'D-7 trigger resolved'); const kl = s.t.players[0].zones.battlefield.find((i) => /Klingon/.test(s.name(i))); ch(s, kl);
    att(s, [[so, 1], [kl, 2]]); s.show('triggers'); s.note(`stack, bottom first: ${s.snap.stack.items.map((i) => `${i.source.name}: ${i.text}`).join(' || ')}`); each(s, 'trigger resolved', [], () => { float(s); lives(s); ch(s, fa); }); 
    blk(s); dmg(s); float(s); next(s, 'main2'); float(s); next(s, 'end'); s.show('end step'); res(s, 'end step trigger resolved'); all(s); lives(s);
  },
  'R7b-065'() {
    const s = new S('R7b-065', [{ command: ['Captain Howler, Sea Scourge'], battlefield: ['Lab Bear', ...n(3, 'Island')], hand: ["Agna Qel'a", 'Lab Rite'], library: ['Mountain', 'Lab Ox'] }, { battlefield: n(4, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const ho = cmd(s), be = bf(s, 'Lab Bear'), aq = inz(s, "Agna Qel'a", 'hand'); play_(s, aq, "plays Agna Qel'a"); ch(s, aq); att(s, [ho, be]); use(s, aq, says(/"draw/), 0, n(3, 'Island')); lands(s); res(s, "Agna Qel'a ability resolved", [[/discard/i, 'Lab Rite', 0], [/target/i, be, 0]]); zone(s, 'hand'); zone(s, 'graveyard'); s.show('Howler trigger: is ward asked?');
    res(s, 'Howler trigger resolved', [[/target/i, be, 0]]); ch(s, be); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, ho, 1]]); s.show('Kill cast'); res(s, 'ward trigger resolved', [[/ward|pay/i, payX(s, 2), 1, true]]); lives(s); lands(s, 1); res(s, 'Kill resolved', [[/command zone/i, true, 0]]); zone(s, 'command'); ch(s, be);
    blk(s); dmg(s); s.show('trigger'); res(s, 'delayed trigger resolved'); zone(s, 'hand'); lives(s);
  },
  'R7b-069'() {
    const s = new S('R7b-069', [{ command: ['Fynn, the Fangbearer'], battlefield: ["Innkeeper's Talent", 'Bow of Nylea', 'Lab Bear', ...n(6, 'Forest')] }, { battlefield: ['Lab Dragon', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], { turn: 8 });
    const it = bf(s, "Innkeeper's Talent"), be = bf(s, 'Lab Bear'), bow = bf(s, 'Bow of Nylea'), dr = bf(s, 'Lab Dragon', 1); s.setup({ type: 'choose', seat: 0, iid: it, key: 'level', value: '2' }); abs(s, it); use(s, it, says(/\{3\}\{G\}/), 0, n(4, 'Forest')); s.show('level 3 activated'); res(s, 'level 3 resolved'); ch(s, it);
    next(s, 'beginning_of_combat', [[/target/i, be, 0]]); s.show('beginning of combat'); res(s, 'Talent trigger resolved', [[/target/i, be, 0]]); ch(s, be); att(s, [be]); blk(s, [[dr, be]]); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, be, 1]]); s.show('Kill cast'); res(s, 'ward trigger resolved', [[/ward|pay/i, payX(s, 1), 1, true]]); zones(s, 'graveyard');
    use(s, bow, says(/choose_modes|modes/), 0, n(2, 'Forest'), [[/choose/i, /\+1\/\+1 counter/, 0], [/target/i, be, 0]]); s.show('Bow activated'); res(s, 'Bow ability resolved', [[/choose/i, /\+1\/\+1 counter/, 0], [/target/i, be, 0]]); ch(s, be); ch(s, dr); dmg(s); ch(s, be); zones(s, 'graveyard');
  },
  'R7b-073'() {
    const s = new S('R7b-073', [{ command: ['Kitt Kanto, Mayhem Diva'], battlefield: ['Elspeth, Storm Slayer', ...n(2, 'Plains')], hand: ['Ajani, Nacatl Pariah'] }, {}, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}], { turn: 8 });
    cmd(s); const el = bf(s, 'Elspeth, Storm Slayer'), aj = inz(s, 'Ajani, Nacatl Pariah', 'hand'); counters(s, el, 'loyalty', 5 - (s.t.cards[el].counters.loyalty ?? 0)); cast(s, aj, 0, n(2, 'Plains')); res(s, 'Ajani resolved'); res(s, 'his trigger resolved'); all(s);
    use(s, el, loy(1), 0, []); res(s, '+1 resolved'); ch(s, el); all(s); const cat = s.t.players[0].zones.battlefield.find((i) => /Cat Warrior/.test(s.name(i))); cast(s, 'Lab Kill', 2, n(2, 'Swamp'), [[/target/i, cat, 2]]); res(s, 'Kill resolved'); s.show('Ajani trigger'); res(s, 'Ajani trigger resolved', [[/exile|return/i, true, 0]]); ch(s, aj); abs(s, aj);
    use(s, aj, loy(0), 0, []); res(s, '0 ability resolved', [[/target/i, 'p1', 0, true]]); all(s); s.show('second part'); each(s, 'trigger resolved', [[/target/i, 'p1', 0]]); lives(s); all(s);
  },
  'R7b-077'() {
    const s = new S('R7b-077', [{ command: ['Scion of the Ur-Dragon'], battlefield: ['The World Tree', ...n(10, 'Forest')], hand: ["Jetmir's Garden", 'Old Gnawbone'], library: ['Forest', 'Morophon, the Boundless'] }, {}], { turn: 8 });
    const sc = cmd(s), wt = bf(s, 'The World Tree'), F = perms(s, 'Forest'), og = inz(s, 'Old Gnawbone', 'hand'), mo = s.t.players[0].zones.library[1]; play_(s, inz(s, "Jetmir's Garden", 'hand'), "plays Jetmir's Garden"); lands(s); abs(s, F[0]);
    use(s, wt, says(/God/), 0, ['W', 'W', 'U', 'U', 'B', 'B', 'R', 'R', 'G', 'G'].map((c, i) => `${F[i]}:${c}`)); s.show('World Tree activated'); lands(s); zone(s, 'graveyard'); res(s, 'search resolved', [[/search/i, [mo], 0, true], [/type/i, /^Dragon$/, 0]]); zone(s, 'battlefield'); ch(s, sc); ch(s, mo); abs(s, F[0]); costs(s, og);
    goto_(s, 10, 'main1'); costs(s, og); cast(s, og, 0, F.slice(0, 6)); lands(s); res(s, 'Gnawbone resolved'); ch(s, og); ch(s, sc); ch(s, mo);
  },
  'R7b-081'() {
    const s = new S('R7b-081', [{ command: ['Yarus, Roar of the Old Gods'], battlefield: ['Panoptic Projektor', "Ugin's Mastery", ...n(3, 'Forest'), ...n(2, 'Mountain')], hand: ['Pyrotechnic Performer'], library: ['Primeval Herald'] }, {}], { turn: 8 });
    const pp = inz(s, 'Pyrotechnic Performer', 'hand'), ph = s.t.players[0].zones.library[0]; costs(s, pp, 0, { faceDown: 'disguise' }); use(s, 'Panoptic Projektor', other, 0, []); res(s, 'Projektor ability resolved'); costs(s, pp, 0, { faceDown: 'disguise' }); cast(s, pp, 0, [], [], { faceDown: 'disguise' }); s.show('cast face down'); lands(s); seenBy(s, pp, 1);
    res(s, 'Mastery trigger resolved'); ch(s, ph); seenBy(s, ph, 0); seenBy(s, ph, 1); res(s, 'face-down spell resolved'); ch(s, pp); faceUp(s, pp, 0, ['Mountain']); s.show('Performer turned up'); each(s, 'trigger resolved', [], () => lives(s)); ch(s, pp);
    faceUp(s, ph, 0, [...n(3, 'Forest'), 'Mountain']); s.show('Herald turned up'); lands(s); each(s, 'trigger resolved', [], () => lives(s)); ch(s, ph); lands(s); lib(s, 0, 3);
  },
  'R7b-085'() {
    const s = new S('R7b-085', [{ command: ['Yedora, Grave Gardener'], battlefield: n(10, 'Forest'), hand: ['Solid Ground', 'Ulvenwald Hydra'], library: ['Forest', 'Lair of the Hydra'] }, { battlefield: n(2, 'Plains'), hand: ['Lab Exile'] }], { turn: 8 });
    const F = perms(s, 'Forest'), f10 = F[9], uh = inz(s, 'Ulvenwald Hydra', 'hand'); cast(s, 'Solid Ground', 0, F.slice(0, 4)); res(s, 'Solid Ground resolved', [[/target/i, f10, 0]]); res(s, 'earthbend resolved'); ch(s, f10); costs(s, uh); cast(s, uh, 0, F.slice(4, 10)); lands(s); res(s, 'Hydra resolved'); ch(s, uh);
    res(s, 'Hydra trigger resolved', [[/search/i, 'Lair of the Hydra', 0, true]]); ch(s, uh); lands(s); cast(s, 'Lab Exile', 1, n(2, 'Plains'), [[/target/i, f10, 1]]); res(s, 'Exile resolved'); zone(s, 'exile'); ch(s, uh); s.show('return trigger waits'); res(s, 'return trigger resolved'); ch(s, f10); ch(s, uh); lands(s);
  },
  'R7b-089'() {
    const s = new S('R7b-089', [{ command: ['Tuvasa the Sunlit'], battlefield: ['Spelunking', ...n(2, 'Island')], hand: ["Estrid's Invocation", 'Temple of Mystery', 'Island'], library: ['Forest', 'Lab Ox', ...n(4, 'Island')] }, {}, {}, {}], { turn: 8 });
    s.note('runner: the third Island is played from the hand first, so that the land play of this turn is used'); s.land('Island'); lands(s); const ei = inz(s, "Estrid's Invocation", 'hand'), te = inz(s, 'Temple of Mystery', 'hand'); attempt(s, 'Temple of Mystery as a second land play', () => landNow(s, te));
    cast(s, ei, 0, n(3, 'Island')); res(s, 'Invocation resolved', [[/copy/i, 'Spelunking', 0, true]]); ch(s, ei); abs(s, ei); res(s, 'its enters trigger resolved', [[/replace|order|first|apply/i, (q) => { const l = q.options ?? q.items?.map((i) => i.label) ?? []; s.note(`runner: choices: ${l.join(' | ')}`); if (q.items) return [...q.items].sort((a, b) => Number(/untapped/.test(a.label)) - Number(/untapped/.test(b.label))).map((i) => i.id); const last = /last/.test(q.text); const k = l.findIndex((x) => (last ? /untapped/.test(x) : /tapped/.test(x) && !/untapped/.test(x))); return Math.max(0, k); }, 0, true], [/land|battlefield/i, (q) => (q.kind === 'may' ? true : q.among ? q.among.filter((i) => i === te) : 0), 0, true]]);
    zone(s, 'hand'); ch(s, te); s.show('Temple trigger'); res(s, 'Temple trigger resolved', [[/scry/i, sendDown, 0]]); lib(s); lives(s); abs(s, te); use(s, te, says(/\{U\}/), 0, undefined, [[/colou?r|which/i, /blue|\{U\}/i, 0]], { color: 'U' }); float(s); ch(s, te);
    goto_(s, 12, 'upkeep'); s.show('your upkeep'); each(s, 'upkeep trigger resolved', [[/exile/i, false, 0, true]]); ch(s, ei); all(s);
  },
  'R7b-093'() {
    const s = new S('R7b-093', [{ command: ['Captain Kirk, Boldly Going'], battlefield: [...n(5, 'Island'), 'Forest'], hand: ['Colossal Clone Master'], library: ['Mountain', 'Plains', 'Swamp'] }, {}], { turn: 8 });
    const ki = cmd(s), cm = inz(s, 'Colossal Clone Master', 'hand'); cast(s, cm, 0, [...n(5, 'Island'), 'Forest']); res(s, 'Clone Master resolved', [[/copy/i, ki, 0, true]]); ch(s, cm); ch(s, ki); zones(s, 'graveyard'); lib(s, 0, 4); res(s, 'its trigger resolved', [[/where/i, /Only the library/, 0], [/search/i, 'Plains', 0]]); zone(s, 'hand'); lib(s, 0, 4);
    s.land('Plains'); ch(s, cm); goto_(s, 10, 'main1'); att(s, [ki, cm]); ch(s, ki); ch(s, cm); s.show('attack triggers'); W(s, [[/search your library/i, 'Forest', 0, true]], () => each(s, 'trigger resolved', [], () => zone(s, 'hand'))); blk(s); dmg(s); people(s);
  },
  'R7b-097'() {
    const s = new S('R7b-097', [{ command: ['Hearthhull, the Worldseed'], battlefield: ['Summon: Titan', 'Soul of Windgrace', ...n(5, 'Forest')] }, { battlefield: ['Lab Ox'], graveyard: ['Mountain'] }], { turn: 7 });
    const ti = bf(s, 'Summon: Titan'), so = bf(s, 'Soul of Windgrace'), ox = bf(s, 'Lab Ox', 1); counters(s, ti, 'lore', 2 - (s.t.cards[ti].counters.lore ?? 0)); fromEnd(s, 8, 0, 'main1', [[/target/i, (q) => { s.note(`runner: offered as targets: ${q.among.map((i) => s.name(i)).join(', ')}`); return [so]; }, 0]]); ch(s, ti); s.show('main phase'); res(s, 'chapter resolved', [[/target/i, so, 0]]); ch(s, so); zone(s, 'graveyard'); ch(s, ti); who(s);
    att(s, [so]); s.show('attack trigger'); res(s, 'Soul trigger resolved', [[/land|graveyard|battlefield/i, pick(s, /^Mountain$/), 0, true]]); lands(s); zones(s, 'graveyard'); ch(s, so); blk(s, [[ox, so]]); dmg(s, [[/divide|assign/i, { divide: [3, 7] }, 0]]); ch(s, so); zones(s, 'graveyard');
  },
  'R7b-101'() {
    const s = new S('R7b-101', [{ command: ['Toph, Hardheaded Teacher'], battlefield: n(7, 'Mountain'), hand: ['Skullclamp', "Nahiri's Lithoforming", 'Mountain'], library: ['Forest', 'Mountain', 'Forest', 'Lab Bear', ...n(4, 'Mountain')] }, {}], { turn: 8 });
    cmd(s); const [a, m1, m2, m3, m4, m5, m6] = perms(s, 'Mountain'), sk = inz(s, 'Skullclamp', 'hand'), nl = inz(s, "Nahiri's Lithoforming", 'hand'), own = inz(s, 'Mountain', 'hand'); const drawn = s.t.players[0].zones.library.slice(0, 3); cast(s, sk, 0, [m1], [[/target/i, a, 0]]); s.show('Skullclamp cast'); res(s, 'Toph trigger resolved', [[/target/i, a, 0]]); ch(s, a); res(s, 'Skullclamp resolved');
    use(s, sk, kw('equip'), 0, [m2], [[/target|equip/i, a, 0]]); res(s, 'equip resolved'); zone(s, 'graveyard'); s.show('triggers'); each(s, 'trigger resolved'); zone(s, 'hand'); ch(s, a); ch(s, sk); costs(s, nl, 0, { x: 2 });
    cast(s, nl, 0, [m3, m4, m5, m6], [[/target/i, m6, 0]], { x: 2 }); lands(s); s.show('Lithoforming cast'); res(s, 'Toph trigger resolved', [[/target/i, m6, 0]]); ch(s, m6); res(s, 'Lithoforming resolved', [[/sacrifice/i, [a, m6], 0]]); zone(s, 'graveyard'); zone(s, 'hand'); s.show('triggers'); if (s.snap.stack.items.length) each(s, 'trigger resolved'); lands(s); zone(s, 'graveyard'); zone(s, 'hand');
    for (const l of drawn) { play_(s, l, `plays ${s.name(l)}`); ch(s, l); } attempt(s, 'the Mountain that was in the hand from the start, as a fourth land', () => landNow(s, own)); lands(s); s.note(`lands you control: ${s.t.players[0].zones.battlefield.filter((i) => /Land/.test(s.chars(i).typeLine)).length}; A is in the ${s.zoneOf(a)}, M6 in the ${s.zoneOf(m6)}`);
  },
  'R7b-105'() {
    const s = new S('R7b-105', [{ command: ['Skullbriar, the Walking Grave'], battlefield: [...n(3, 'Swamp'), ...n(3, 'Forest')], hand: ['Well Rested'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const sk = cmd(s), wr = inz(s, 'Well Rested', 'hand'); cast(s, wr, 0, n(2, 'Forest'), [[/target/i, sk, 0]]); res(s, 'Well Rested resolved'); ch(s, wr); att(s, [sk]); blk(s); dmg(s); res(s, 'Skullbriar trigger resolved'); ch(s, sk); goto_(s, 10, 'upkeep'); s.show('your upkeep'); cntHands(s); res(s, 'Well Rested trigger resolved'); ch(s, sk); lives(s); cntHands(s);
    goto_(s, 10, 'main1'); cntHands(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, sk, 1]]); res(s, 'Kill resolved', [[/command zone/i, (q) => { s.note(`runner: when asked, Skullbriar is in the ${s.zoneOf(sk)} with counters ${JSON.stringify(s.t.cards[sk].counters)}`); return true; }, 0]]); zone(s, 'command'); zone(s, 'graveyard');
    costs(s, sk); cast(s, sk, 0, [...n(2, 'Swamp'), ...n(2, 'Forest')], [], {}, 'command'); lands(s); res(s, 'Skullbriar resolved'); ch(s, sk); att(s, [sk]); blk(s); dmg(s); res(s, 'Skullbriar trigger resolved'); people(s);
  },
  'R7b-109'() {
    const s = new S('R7b-109', [{ command: ['Henzie "Toolbox" Torre'], battlefield: n(6, 'Swamp'), hand: ['Archon of Cruelty'] }, { battlefield: ['Lab Ox', 'Lab Bear'], hand: ['Lab Rite', 'Lab Relic'] }], { turn: 8 });
    const he = cmd(s), ac = inz(s, 'Archon of Cruelty', 'hand'); s.setup({ type: 'commander_casts', seat: 0, defId: s.t.cards[he].defId, delta: 1 }); s.note(`runner: casts from the command zone on record: ${JSON.stringify(s.t.players[0].commanderCasts)}`); costs(s, ac, 0, { alt: 'blitz' }); cast(s, ac, 0, n(6, 'Swamp'), [], { alt: 'blitz' }); lands(s); res(s, 'Archon resolved', [[/target/i, 'p1', 0]]); ch(s, ac); cntHands(s);
    res(s, 'enters trigger resolved', [[/target/i, 'p1', 0], [/sacrifice/i, 'Lab Bear', 1], [/discard/i, 'Lab Relic', 1]]); lives(s); cntHands(s); zones(s, 'graveyard'); att(s, [ac]); s.show('attack trigger'); res(s, 'attack trigger resolved', [[/target/i, 'p1', 0], [/sacrifice/i, 'Lab Ox', 1], [/discard/i, 'Lab Rite', 1]]); lives(s); cntHands(s); zones(s, 'graveyard'); blk(s); dmg(s); next(s, 'end'); s.show('end step'); each(s, 'trigger resolved'); cntHands(s); lives(s); zone(s, 'graveyard');
  },
  'R7b-113'() {
    const s = new S('R7b-113', [{ command: ['Yedora, Grave Gardener'], battlefield: n(5, 'Forest'), hand: ['Life and Limb', 'Jungle Basin'], library: ['Lab Relic'] }, { battlefield: ['Mountain'], hand: ['Lab Bolt'], library: ['Lab Shrine'] }], { turn: 8 });
    cmd(s); const F = perms(s, 'Forest'), [f1, , , , f5] = F, jb = inz(s, 'Jungle Basin', 'hand'); cast(s, 'Life and Limb', 0, F.slice(0, 4)); res(s, 'Life and Limb resolved'); ch(s, f1); ch(s, f5);
    play_(s, jb, 'plays Jungle Basin'); ch(s, jb); res(s, 'Basin trigger resolved', [[/return|Forest|hand|sacrifice/i, (q) => { if (q.among) s.note(`runner: offered: ${q.among.map((i) => `${s.name(i)}${i === f5 ? ' (F5)' : ''}`).join(', ')}`); return q.kind === 'may' || q.kind === 'pay' ? true : q.among ? [f5] : 0; }, 0, true]]); lands(s); zone(s, 'hand');
    goto_(s, 9, 'main1'); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, f1, 1]]); res(s, 'Bolt resolved'); s.show('Yedora trigger'); zone(s, 'graveyard'); res(s, 'Yedora trigger resolved', [[/return/i, true, 0]]); ch(s, f1); seenBy(s, f1, 1);
    goto_(s, 10, 'main1'); ch(s, f1); abs(s, f1); use(s, f1, mana, 0, []); float(s); ch(s, f1); play_(s, f5, 'plays F5'); ch(s, f5); attempt(s, 'F5 is tapped for mana', () => { const ok = use(s, f5, mana, 0, []); float(s); return ok; }); use(s, jb, mana, 0, []); float(s); lands(s);
  },
  'R7b-117'() {
    const s = new S('R7b-117', [{ command: ['Ingris Stingerquill'], battlefield: ['Tomik, Izzet Sparkmage', 'Incinerator of the Guilty', ...n(5, 'Mountain')], hand: ['Burn Down the House'] }, { battlefield: ['Etali, Primal Storm'] }, { battlefield: ['Elspeth, Storm Slayer'] }, { battlefield: ['Lab Dragon'] }], { turn: 8 });
    const el = bf(s, 'Elspeth, Storm Slayer', 2), to = bf(s, 'Tomik, Izzet Sparkmage'), ig = bf(s, 'Incinerator of the Guilty'); counters(s, el, 'loyalty', 6 - (s.t.cards[el].counters.loyalty ?? 0), 2); ch(s, el); cast(s, 'Burn Down the House', 0, n(5, 'Mountain'), [[/choose/i, /5 damage/, 0]]); s.show('Burn Down the House cast'); res(s, 'prowess resolved'); ch(s, to);
    res(s, 'Burn Down the House resolved'); zones(s, 'graveyard'); ch(s, ig); ch(s, el); lives(s);
  },
  'R7b-121'() {
    const s = new S('R7b-121', [{ command: ['Henzie "Toolbox" Torre'], battlefield: ['Incinerator of the Guilty'], hand: ['Evercoat Ursine'], graveyard: ['Outcaster Trailblazer'], library: ['Harmonize', 'Forest', 'Forest', 'Primeval Herald', 'Forest', 'Forest'] }, { battlefield: ['Lab Ox', 'Lab Dragon'] }], { turn: 6 });
    const eu = byHand(s, 'Evercoat Ursine'); res(s, 'before the play: first hideaway', [[/hideaway/i, 'Harmonize', 0]]); res(s, 'before the play: second hideaway', [[/hideaway/i, 'Primeval Herald', 0]]); zone(s, 'exile'); fromEnd(s, 8, 0, 'main1'); say(s, 'the card in hand is the draw of this turn'); zone(s, 'hand'); const ig = bf(s, 'Incinerator of the Guilty'), ha = inz(s, 'Harmonize', 'exile');
    att(s, [ig, eu]); order(s, /Incinerator/, /Ursine/); blk(s); dmg(s); s.show('two triggers'); res(s, 'Ursine trigger resolved', [[/play|cast|which|hid/i, (q) => (q.among ? [ha] : q.kind === 'may' ? true : 0), 0, true]]); zone(s, 'exile'); who(s); res(s, 'Harmonize resolved'); cntHands(s); zone(s, 'graveyard');
    const ot = inz(s, 'Outcaster Trailblazer', 'graveyard'); const ev = (x) => [[/evidence|exile|X|collect/i, (q) => { if (q.kind === 'may') return true; if (q.kind === 'number') return x; if (q.kind === 'pay') return true; if (q.among) return [ot, ha]; return 0; }, 0, true]];
    attempt(s, 'evidence with X = 8', () => { const k = s.errors.length; res(s, 'after X = 8', ev(8)); return s.errors.length === k; }); res(s, 'Incinerator trigger resolved', ev(7)); zone(s, 'exile'); zone(s, 'graveyard'); s.show('second trigger'); prio(s, 1); who(s); res(s, 'damage trigger resolved'); zones(s, 'graveyard'); ch(s, ig); ch(s, eu); lives(s);
  },
  'R7b-125'() {
    const s = new S('R7b-125', [{ command: ['Tuvasa the Sunlit'], battlefield: ['Summon: Bahamut', 'Enduring Vitality', 'Lab Bear'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Ox'] }, {}], { turn: 7 });
    const ba = bf(s, 'Summon: Bahamut'), ev = bf(s, 'Enduring Vitality'), be = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 2); counters(s, ba, 'lore', 1 - (s.t.cards[ba].counters.lore ?? 0)); fromEnd(s, 8, 0, 'main1', [[/target/i, dr, 0]]); ch(s, ba); s.show('main phase'); res(s, 'chapter resolved', [[/target/i, dr, 0]]); ch(s, ba); zones(s, 'graveyard');
    att(s, [[ba, 1], [ev, 2]]); ch(s, ba); ch(s, ev); blk(s, [[ox, ev]]); dmg(s); zones(s, 'graveyard'); s.show('Vitality trigger'); res(s, 'Vitality trigger resolved'); ch(s, ev); combat(s); next(s, 'main2'); abs(s, be); use(s, be, mana, 0, [], [[/colou?r/i, /green/i, 0]], { color: 'G' }); float(s); ch(s, be); abs(s, ev);
    attempt(s, 'Enduring Vitality is tapped for mana', () => use(s, ev, mana, 0, [], [[/colou?r/i, /green/i, 0]], { color: 'G' })); ch(s, ev); ch(s, ba);
  },
  'R7b-129'() {
    const s = new S('R7b-129', [{ command: ['Skullbriar, the Walking Grave'], battlefield: [...n(3, 'Forest'), ...n(2, 'Swamp')], hand: ['Snakeskin Veil'] }, { battlefield: [...n(2, 'Swamp'), ...n(2, 'Island')], hand: ['Lab Kill', 'Lab Bounce'] }], { turn: 8 });
    const sk = cmd(s); att(s, [sk]); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, sk, 1]]); cast(s, 'Snakeskin Veil', 0, ['Forest'], [[/target/i, sk, 0]]); res(s, 'Veil resolved'); ch(s, sk); res(s, 'Kill resolved'); zones(s, 'graveyard'); ch(s, sk); blk(s); dmg(s); res(s, 'Skullbriar trigger resolved'); ch(s, sk);
    goto_(s, 9, 'main1'); ch(s, sk); cast(s, 'Lab Bounce', 1, n(2, 'Island'), [[/target/i, sk, 1]]); res(s, 'Bounce resolved', [[/command zone/i, (q) => { s.note(`runner: when asked, Skullbriar is in the ${s.zoneOf(sk)}`); return true; }, 0]]); zone(s, 'hand'); zone(s, 'command');
    goto_(s, 10, 'main1'); costs(s, sk); cast(s, sk, 0, [...n(2, 'Forest'), ...n(2, 'Swamp')], [], {}, 'command'); lands(s); res(s, 'Skullbriar resolved'); ch(s, sk); att(s, [sk]); blk(s); dmg(s); res(s, 'Skullbriar trigger resolved'); ch(s, sk); people(s);
  },
  'R7b-133'() {
    const s = new S('R7b-133', [{ command: ['Averna, the Chaos Bloom'], battlefield: ['Etali, Primal Storm', 'Imoti, Celebrant of Bounty', ...n(5, 'Forest'), ...n(3, 'Island')], library: ['Ulvenwald Hydra', 'Island', 'Drakuseth, Maw of Flames', 'Pond Prophet'] }, { library: ['Lab Relic'] }, { library: ['Harmonize'] }, { library: ['Forest'] }], { turn: 8 });
    for (const i of [...perms(s, 'Forest'), ...perms(s, 'Island')]) tapd(s, i); lands(s); const et = bf(s, 'Etali, Primal Storm'), uh = s.t.players[0].zones.library[0], ha = s.t.players[2].zones.library[0]; att(s, [et]); s.show('attack trigger'); let k = 0;
    res(s, 'Etali trigger resolved', [[/cast|which|order|exile/i, (q) => { if (q.among || q.cards) { const l = q.among ?? q.cards; s.note(`runner: offered: ${l.map((i) => s.label(i)).join(', ')}`); if (q.max > 1) return [ha, uh].filter((i) => l.includes(i)); const w = [ha, uh].find((i) => l.includes(i)); return w ? [w] : []; } if (q.kind === 'may') { const w = /Relic/.test(q.text) ? false : true; return w; } if (q.items) { const f = (i) => (/Harmonize/.test(i.label) ? 0 : 1); return [...q.items].sort((a, b) => f(a) - f(b)).map((i) => i.id); } if (q.options) return pick(s, k++ === 0 ? /Harmonize/ : /Hydra/)(q); return 0; }, 0, true]]);
    zones(s, 'exile'); lands(s); s.note(`stack, bottom first: ${s.snap.stack.items.map((i) => `${i.source.name}: ${i.text}`).join(' || ')}`); lib(s, 0, 4); res(s, 'cascade resolved', [[/cast|cascade/i, pick(s, /Pond Prophet/), 0, true]]); zones(s, 'exile'); lib(s, 0, 4); const c0 = () => cntHands(s); c0(); res(s, 'Prophet resolved'); res(s, 'Prophet trigger resolved'); c0(); res(s, 'Hydra resolved'); ch(s, uh); res(s, 'Hydra trigger resolved', [[/search/i, 'Forest', 0, true]]); ch(s, uh); c0(); res(s, 'Harmonize resolved'); c0(); zones(s, 'graveyard'); zones(s, 'exile'); blk(s); dmg(s); ch(s, uh); lands(s);
  },
  'R7b-137'() {
    const s = new S('R7b-137', [{ command: ['Kolodin, Triumph Caster'], battlefield: ['Lab Ox', 'Lab Elf', 'Salvation Engine'], graveyard: ['Skysovereign, Consul Flagship'] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const ko = cmd(s), ox = bf(s, 'Lab Ox'), elf = bf(s, 'Lab Elf'), se = bf(s, 'Salvation Engine'), sk = inz(s, 'Skysovereign, Consul Flagship', 'graveyard'), oo = bf(s, 'Lab Ox', 1); use(s, se, kw('crew'), 0, [], [[/crew|tap/i, [ko, ox, elf], 0]]); res(s, 'crew resolved'); ch(s, se);
    att(s, [se], 1, [[/target/i, sk, 0]]); s.show('attack trigger'); order(s, /^Skysovereign/, /^Kolodin/); res(s, 'Engine trigger resolved', [[/target/i, oo, 0]]); s.show('triggers'); ch(s, sk); res(s, 'top trigger resolved', [[/target/i, oo, 0]]); ch(s, sk); if (s.snap.stack.items.length) res(s, 'next trigger resolved', [[/target/i, oo, 0]]); zones(s, 'graveyard'); ch(s, sk); ch(s, se); combat(s);
    blk(s); dmg(s); goto_(s, 9, 'upkeep'); ch(s, sk); ch(s, se);
  },
  'R7b-141'() {
    const s = new S('R7b-141', [{ command: ['Errant and Giada'], battlefield: ['Vulture, Feathered Fiend', ...n(5, 'Plains')], hand: ['Starfield Shepherd'], library: ['Forest', 'Esper Sentinel'] }, {}, {}], { turn: 8 });
    const eg = cmd(s), vu = bf(s, 'Vulture, Feathered Fiend'), sh = inz(s, 'Starfield Shepherd', 'hand'); costs(s, sh); costs(s, sh, 0, { alt: 'warp' }); cast(s, sh, 0, n(5, 'Plains')); lands(s); res(s, 'Shepherd resolved'); res(s, 'its trigger resolved', [[/search/i, 'Esper Sentinel', 0, true]]); zone(s, 'hand'); next(s, 'end'); s.show('end step'); ch(s, sh);
    goto_(s, 11, 'main1'); ch(s, sh); cntHands(s); att(s, [[vu, 1], [eg, 1], [sh, 2]]); blk(s); dmg(s); s.show('triggers'); each(s, 'trigger resolved'); cntHands(s); [vu, eg, sh].forEach((i) => ch(s, i)); lives(s);
  },
  'R7b-145'() {
    const s = new S('R7b-145', [{ command: ['Hearthhull, the Worldseed'], battlefield: ['The Gitrog Monster', 'Six', ...n(2, 'Swamp'), 'Mountain', ...n(3, 'Forest')], library: ['Lab Ox', 'Lab Bear', 'Forest', 'Mountain', 'Soul of Windgrace', 'Lab Dragon', 'Lab Relic', ...n(5, 'Swamp')] }, {}], { turn: 7 });
    fromEnd(s, 8, 0, 'upkeep'); s.show('upkeep'); res(s, 'Gitrog upkeep trigger resolved', [[/sacrifice/i, (q) => (q.kind === 'may' || q.kind === 'pay' ? true : q.among ? [q.among.find((i) => s.name(i) === 'Swamp')] : 0), 0, true]]); zone(s, 'graveyard'); res(s, 'draw trigger resolved'); zone(s, 'hand'); goto_(s, 8, 'main1'); zone(s, 'hand');
    const six = bf(s, 'Six'); att(s, [six]); res(s, 'Six trigger resolved', [[/land|hand|mill/i, (q) => (q.kind === 'may' ? true : q.kind === 'dig' ? { top: q.fit.filter((i) => s.name(i) === 'Forest').slice(0, 1), away: q.cards } : q.among ? [q.among.find((i) => s.name(i) === 'Forest')] : pick(s, /Forest/)(q)), 0, true]]); zone(s, 'hand'); zone(s, 'graveyard'); s.show('Gitrog trigger'); res(s, 'Gitrog trigger resolved'); zone(s, 'hand'); s.show('more?'); blk(s); dmg(s); next(s, 'main2');
    const so = inz(s, 'Soul of Windgrace', 'graveyard'); costs(s, so); costs(s, so, 0, { alt: 'retrace' }); cast(s, so, 0, ['Swamp', 'Mountain', ...n(2, 'Forest')], [[/discard|retrace/i, 'Forest', 0, true]], { alt: 'retrace' }, 'graveyard'); s.show('Soul cast'); lands(s); zone(s, 'graveyard'); res(s, 'Gitrog trigger resolved'); zone(s, 'hand'); res(s, 'Soul resolved');
    res(s, 'Soul trigger resolved', [[/land|graveyard|battlefield/i, pick(s, /^Mountain$/), 0, true]]); lands(s); zone(s, 'hand'); zone(s, 'graveyard'); s.show('stack empty?'); cntHands(s);
  },
  'R7b-149'() {
    const s = new S('R7b-149', [{ command: ['Tannuk, Steadfast Second'], battlefield: n(3, 'Mountain'), hand: ['Etali, Primal Storm'], library: ['The One Ring', ...n(4, 'Mountain')] }, { battlefield: ['Lab Dragon', 'Mountain'], hand: ['Lab Bolt'], library: ['Forest'] }], { turn: 8 });
    cmd(s); const et = inz(s, 'Etali, Primal Storm', 'hand'), dr = bf(s, 'Lab Dragon', 1), ri = s.t.players[0].zones.library[0]; tapd(s, dr); costs(s, et); cast(s, et, 0, n(3, 'Mountain'), [], { alt: 'warp' }); lands(s); res(s, 'Etali resolved'); ch(s, et); att(s, [et]);
    res(s, 'Etali trigger resolved', [[/cast|which/i, (q) => (q.kind === 'may' ? true : q.among ? q.among.filter((i) => i === ri) : pick(s, /Ring/)(q)), 0, true]]); zones(s, 'exile'); res(s, 'The One Ring resolved'); s.show('its trigger'); res(s, 'Ring trigger resolved'); blk(s); dmg(s); next(s, 'main2'); use(s, ri, other, 0, []); res(s, 'Ring ability resolved'); ch(s, ri); zone(s, 'hand');
    next(s, 'end'); s.show('end step'); res(s, 'warp trigger resolved'); zone(s, 'exile'); costs(s, et); goto_(s, 9, 'main1'); attempt(s, 'Lab Bolt on You', () => cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, 'p0', 1]])); att(s, [dr], 0); blk(s); dmg(s); goto_(s, 10, 'upkeep'); s.show('your upkeep'); res(s, 'Ring trigger resolved'); lives(s); costs(s, et); offered(s, et);
  },
  'R7b-153'() {
    const s = new S('R7b-153', [{ command: ['Vihaan, Goldwaker'], battlefield: ['Mondrak, Glory Dominus', ...n(2, 'Lab Relic'), 'Savai Triome', 'Swamp'] }, { battlefield: ['Lab Ox', ...n(4, 'Swamp')], hand: ['Lab Wrath'] }], { turn: 8 });
    const mo = bf(s, 'Mondrak, Glory Dominus'), rel = perms(s, 'Lab Relic'); fromEnd(s, 9, 1, 'main1'); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); prio(s, 0); abs(s, mo); abs(s, bf(s, 'Savai Triome'));
    use(s, mo, other, 0, ['Savai Triome:W', 'Swamp:B'], [[/sacrifice/i, (q) => { if (!q.among) return q.kind === 'may' ? true : 0; s.note(`runner: offered: ${q.among.map((i) => s.name(i)).join(', ')}`); return rel; }, 0, true], [/phyrexian|life|\{W\/P\}|pay/i, (q) => { s.note(`runner: one symbol is to be paid with {W}, the other with 2 life; asked: ${JSON.stringify(q.options ?? q.kind)}`); if (q.kind === 'pay' || q.kind === 'may') return !/2 of 2/.test(q.text); return q.options ? Math.max(0, q.options.findIndex((o) => /2 life/.test(o))) : 1; }, 0, true]]);
    s.show('Mondrak activated'); lives(s); lands(s); zones(s, 'graveyard'); float(s); res(s, 'Mondrak ability resolved'); ch(s, mo); res(s, 'Wrath resolved'); zones(s, 'graveyard'); ch(s, mo);
  },
  'R7b-157'() {
    const s = new S('R7b-157', [{ command: ['Scion of the Ur-Dragon'], battlefield: ['Plains', 'Swamp'], hand: ['Indatha Triome', "Jetmir's Garden"], library: ['Lab Ox', 'Lab Bear'] }, { battlefield: n(2, 'Island'), hand: ['Lab No'] }, {}, {}], { turn: 8 });
    const jg = inz(s, "Jetmir's Garden", 'hand'), it = inz(s, 'Indatha Triome', 'hand'); play_(s, it, 'plays Indatha Triome'); ch(s, it); lands(s); attempt(s, "Jetmir's Garden as a second land", () => landNow(s, jg)); attempt(s, "cycling Jetmir's Garden with the 2 lands", () => use(s, jg, kw('cycling'), 0, ['Plains', 'Swamp'], [], { zone: 'hand' })); lands(s); zone(s, 'hand');
    goto_(s, 12, 'main1'); zone(s, 'hand'); use(s, jg, kw('cycling'), 0, ['Plains', 'Swamp', 'Indatha Triome'], [], { zone: 'hand' }); s.show('cycling on the stack'); lands(s); zone(s, 'graveyard'); prio(s, 1); attempt(s, 'Lab No on the cycling ability', () => cast(s, 'Lab No', 1, n(2, 'Island'), [[/target/i, pick(s, /Garden/), 1]])); res(s, 'cycling resolved'); zone(s, 'hand');
  },
  'R7b-161'() {
    const s = new S('R7b-161', [{ command: ['Aerid Konstrari'], battlefield: ['Lab Bear', ...n(7, 'Forest')], hand: ["Lifestream's Blessing"] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}, {}], { turn: 8 });
    const ae = cmd(s), F = perms(s, 'Forest'), lb = inz(s, "Lifestream's Blessing", 'hand'); costs(s, lb); use(s, lb, kw('foretell'), 0, F.slice(0, 2), [], { zone: 'hand' }); s.show('foretold: is anything on the stack?'); lands(s); zone(s, 'exile'); seenBy(s, lb, 1); costs(s, lb); attempt(s, 'the Blessing from exile in the same turn', () => cast(s, lb, 0, F.slice(2, 7), [], { alt: 'foretell' }, 'exile'));
    goto_(s, 9, 'main1'); lands(s); prio(s, 0); costs(s, lb); cast(s, lb, 0, F.slice(2, 7), [], { alt: 'foretell' }, 'exile'); lands(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, ae, 1]]); res(s, 'Kill resolved', [[/command zone/i, true, 0]]); zone(s, 'command'); s.show('Aerid trigger'); res(s, 'Aerid trigger resolved'); all(s); cntHands(s); res(s, 'Blessing resolved'); cntHands(s); lives(s); zones(s, 'graveyard'); zones(s, 'exile');
  },
  'R7b-165'() {
    const s = new S('R7b-165', [{ command: ['Yedora, Grave Gardener'], battlefield: ['Arbor Elf', 'Lair of the Hydra', ...n(4, 'Forest')] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    cmd(s); const ae = bf(s, 'Arbor Elf'), la = bf(s, 'Lair of the Hydra'), F = perms(s, 'Forest'), untap = says(/"untap"/); abs(s, ae); const lairX = (a) => a.kind === 'activated' && !a.isManaAbility; attempt(s, 'Arbor Elf targets Lair of the Hydra', () => use(s, ae, untap, 0, [], [[/target/i, pick(s, /^Lair of the Hydra$/), 0]]));
    use(s, F[0], mana, 0, []); float(s); use(s, ae, untap, 0, [], [[/target/i, F[0], 0]]); s.show('Arbor Elf activated'); res(s, 'Arbor Elf ability resolved'); lands(s); float(s); for (const f of F) use(s, f, mana, 0, []); float(s); lands(s);
    attempt(s, 'Lair with X = 0', () => use(s, la, lairX, 0, [], [], { x: 0 })); use(s, la, lairX, 0, [], [], { x: 4 }); s.show('Lair activated'); float(s); prio(s, 1); attempt(s, 'Lab Kill on Lair of the Hydra in response', () => cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, la, 1]])); res(s, 'Lair ability resolved'); ch(s, la);
    att(s, [la]); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, la, 1]]); res(s, 'Kill resolved'); s.show('Yedora trigger'); res(s, 'Yedora trigger resolved', [[/return/i, true, 0]]); ch(s, la); abs(s, la); combat(s); blk(s); dmg(s); attempt(s, 'Lair, now face down, taps for mana', () => { const ok = use(s, la, mana, 0, []); float(s); return ok; });
    s.note('runner: Arbor Elf is untapped by hand for this try only'); attempt(s, 'Arbor Elf targets the returned land', () => { tapd(s, ae, false); return use(s, ae, untap, 0, [], [[/target/i, (q) => { s.note(`runner: the returned land is ${q.among?.includes(la) ? '' : 'not '}among what is offered`); return [la]; }, 0]]); });
  },
  'R7b-169'() {
    const s = new S('R7b-169', [{ command: ['Kitt Kanto, Mayhem Diva'], battlefield: [...n(4, 'Plains'), 'Forest', 'Mountain'], hand: ['Ajani, Nacatl Pariah', 'Grand Crescendo', 'Artifact Mutation'] }, { battlefield: ['Matzalantli, the Great Door', 'Lab Ox', ...n(4, 'Swamp')], hand: ['Lab Wrath'] }], { turn: 8 });
    const aj = byHand(s, 'Ajani, Nacatl Pariah'); resAll(s, 'before the play: Ajani made his Cat'); fromEnd(s, 9, 1, 'main1'); all(s); const mz = bf(s, 'Matzalantli, the Great Door', 1); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); cast(s, 'Artifact Mutation', 0, ['Forest', 'Mountain'], [[/target/i, mz, 0]]); who(s);
    const gc = inz(s, 'Grand Crescendo', 'hand'); costs(s, gc, 0, { x: 2 }); cast(s, gc, 0, n(4, 'Plains'), [], { x: 2 }); lands(s); s.show('three spells'); res(s, 'Crescendo resolved'); all(s); res(s, 'Mutation resolved'); all(s); zones(s, 'graveyard'); res(s, 'Wrath resolved'); all(s); zones(s, 'graveyard'); s.show('any trigger?'); ch(s, aj);
  },
  'R7b-173'() {
    const s = new S('R7b-173', [{ command: ['Toph, Greatest Earthbender'], battlefield: ['Toph, Earthbending Master', ...n(3, 'Forest')], hand: ['Spelunking', 'Mountain'], library: ['Forest', 'Lab Relic'] }, {}, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const to = bf(s, 'Toph, Earthbending Master'), f4 = s.t.players[0].zones.library[0]; people(s); cast(s, 'Spelunking', 0, n(3, 'Forest')); res(s, 'Spelunking resolved'); res(s, 'its trigger resolved', [[/land|battlefield/i, (q) => (q.kind === 'may' ? true : q.among ? [f4] : 0), 0, true]]); ch(s, f4); lives(s); res(s, 'landfall resolved'); people(s); s.land('Mountain'); lands(s); res(s, 'landfall resolved'); people(s);
    att(s, [to], 1, [[/target/i, f4, 0]]); s.show('attack trigger'); res(s, 'attack trigger resolved', [[/target/i, f4, 0]]); ch(s, f4); cast(s, 'Lab Kill', 2, n(2, 'Swamp'), [[/target/i, f4, 2]]); res(s, 'Kill resolved'); zone(s, 'graveyard'); res(s, 'return trigger resolved', [[/last|apply/i, /untapped/, 0]]); ch(s, f4); s.show('landfall'); res(s, 'landfall resolved'); people(s); blk(s); dmg(s); people(s);
  },
  'R7b-177'() {
    const s = new S('R7b-177', [{ command: ['Tyvar, the Pummeler'], battlefield: ['Eladamri, Lord of Leaves', ...n(2, 'Lab Elf'), ...n(7, 'Forest')], hand: ['Crown of Skemfar'], graveyard: ['Lab Rite'] }, { battlefield: n(2, 'Swamp'), hand: ['Bojuka Bog', 'Lab Kill'] }, { graveyard: ['Lab Bear'] }], { turn: 8 });
    const el = bf(s, 'Eladamri, Lord of Leaves'), [e1, e2] = perms(s, 'Lab Elf'), cr = inz(s, 'Crown of Skemfar', 'hand'), bog = inz(s, 'Bojuka Bog', 'hand', 1); ch(s, e1); attempt(s, 'Crown of Skemfar on a Lab Elf', () => cast(s, cr, 0, n(4, 'Forest'), [[/target/i, e1, 0]])); cast(s, cr, 0, n(4, 'Forest'), [[/target/i, el, 0]]); res(s, 'Crown resolved'); ch(s, el);
    goto_(s, 9, 'main1'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, el, 1]]); res(s, 'Kill resolved'); zone(s, 'graveyard'); ch(s, e1); ch(s, e2); W(s, [[/target|which player/i, 'p0', 1]], () => play_(s, bog, 'plays Bojuka Bog')); ch(s, bog); s.show('Bog trigger'); use(s, cr, says(/graveyard|hand/), 0, n(3, 'Forest'), [], { zone: 'graveyard' }); s.show('Crown ability activated'); lands(s);
    res(s, 'Crown ability resolved'); zone(s, 'hand'); res(s, 'Bog trigger resolved'); zones(s, 'graveyard'); zones(s, 'exile'); zone(s, 'hand');
  },
  'R7b-181'() {
    const s = new S('R7b-181', [{ command: ['Arcades, the Strategist'], battlefield: ['Wall of Junk', 'Lab Relic', ...n(3, 'Forest')] }, { battlefield: ['Lab Ox', 'Lab Shrine', ...n(7, 'Island')], hand: ['Cyclonic Rift'] }], { turn: 8 });
    const ar = cmd(s), wj = bf(s, 'Wall of Junk'), ox = bf(s, 'Lab Ox', 1), cr = inz(s, 'Cyclonic Rift', 'hand', 1); fromEnd(s, 9, 1, 'main1'); att(s, [ox], 0); blk(s, [[wj, ox]]); costs(s, cr, 1, { alt: 'overload' }); cast(s, cr, 1, n(7, 'Island'), [], { alt: 'overload' }); s.show('Rift cast'); lands(s, 1);
    res(s, 'Rift resolved', [[/command zone/i, true, 0]]); zone(s, 'hand'); zone(s, 'command'); dmg(s); ch(s, ox); next(s, 'end_of_combat'); s.show('end of combat'); if (s.snap.stack.items.length) each(s, 'trigger resolved'); zone(s, 'hand');
    goto_(s, 10, 'main1'); cntHands(s); costs(s, wj); cast(s, wj, 0, n(2, 'Forest')); lands(s); res(s, 'Wall of Junk resolved'); s.show('any trigger?'); cntHands(s); ch(s, ar);
  },
  'R7b-185'() {
    const s = new S('R7b-185', [{ command: ['Kaalia of the Vast'], battlefield: ['Neriv, Heart of the Storm', 'Plains'], hand: ['Swords to Plowshares', 'Drakuseth, Maw of Flames'] }, { battlefield: ['Lab Dragon'] }], { turn: 8 });
    const ka = cmd(s), ne = bf(s, 'Neriv, Heart of the Storm'), dk = inz(s, 'Drakuseth, Maw of Flames', 'hand'); cast(s, 'Swords to Plowshares', 0, ['Plains'], [[/target/i, 'Lab Dragon', 0]]); res(s, 'Swords resolved'); zones(s, 'exile'); lives(s); att(s, [ka, ne]); s.show('attack trigger'); res(s, 'Kaalia trigger resolved', [[/put|battlefield|hand/i, pick(s, /Drakuseth/), 0, true]]); ch(s, dk); combat(s); s.show('any trigger of Drakuseth?');
    if (s.snap.stack.items.length) each(s, 'trigger resolved'); blk(s); dmg(s); people(s);
  },
  'R7b-189'() {
    const s = new S('R7b-189', [{ command: ['Arcades, the Strategist'], battlefield: ['Wall of Tears', ...n(5, 'Forest'), ...n(4, 'Island')], hand: ['Growth Spiral', 'Last March of the Ents'], library: ['Forest', 'Wall of Junk', 'Lab Bear', 'Lab Elf', 'Lab Rite', ...n(4, 'Island')] }, { battlefield: ['Lab Ox', ...n(2, 'Island')], hand: ['Lab No'] }], { turn: 8 });
    const wt = bf(s, 'Wall of Tears'), ox = bf(s, 'Lab Ox', 1), lm = inz(s, 'Last March of the Ents', 'hand'), fo = s.t.players[0].zones.library[0]; cast(s, 'Growth Spiral', 0, ['Forest', 'Island']); res(s, 'Spiral resolved', [[/land|battlefield/i, (q) => (q.kind === 'may' ? true : q.among ? [fo] : 0), 0, true]]); ch(s, fo); lands(s); costs(s, lm);
    cast(s, lm, 0, [...n(5, 'Forest'), ...n(3, 'Island')]); lands(s); cast(s, 'Lab No', 1, n(2, 'Island'), [[/target/i, 'Last March of the Ents', 1]]); res(s, 'Lab No resolved'); zones(s, 'graveyard'); res(s, 'Last March resolved', [[/creature|battlefield|hand/i, (q) => { if (q.kind === 'may') return true; const l = q.among ?? []; s.note(`runner: offered: ${l.map((i) => s.name(i)).join(', ')}, ${q.min}-${q.max}`); return l.filter((i) => /^(Wall of Junk|Lab Bear|Lab Elf)$/.test(s.name(i))); }, 0, true]]); zone(s, 'hand'); all(s);
    goto_(s, 9, 'main1'); att(s, [ox], 0); blk(s, [[wt, ox]]); dmg(s); ch(s, wt); next(s, 'end_of_combat'); s.show('end of combat'); if (s.snap.stack.items.length) each(s, 'trigger resolved'); zone(s, 'hand', 1); lives(s);
  },
  'R7b-193'() {
    const s = new S('R7b-193', [{ command: ['Tyvar, the Pummeler'], battlefield: ['High Perfect Morcant', 'Lab Elf', ...n(4, 'Forest')], hand: ['Champions of the Perfect', 'Lab Elf'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Bear', 'Lab Relic'] }], { turn: 8 });
    const mo = bf(s, 'High Perfect Morcant'), e1 = bf(s, 'Lab Elf'), e2 = inz(s, 'Lab Elf', 'hand'), cp = inz(s, 'Champions of the Perfect', 'hand'), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 2); cast(s, cp, 0, n(4, 'Forest'), [[/behold|elf|exile/i, (q) => { s.note(`runner: offered: ${(q.among ?? []).map((i) => `${s.name(i)} (${s.zoneOf(i)})`).join(', ')}`); return q.kind === 'may' ? true : [e2]; }, 0, true]]); zone(s, 'exile'); zone(s, 'hand');
    res(s, 'Champions resolved'); s.show('Morcant trigger'); res(s, 'Morcant trigger resolved', [[/counter|blight/i, ox, 1], [/counter|blight/i, be, 2]]); ch(s, ox); ch(s, be); all(s); abs(s, mo); use(s, mo, other, 0, [], [[/tap/i, [mo, e1, cp], 0]]); s.show('Morcant ability activated'); [mo, e1, cp].forEach((i) => ch(s, i)); res(s, 'Morcant ability resolved', [[/proliferate|counter|another/i, [ox, be], 0]]); ch(s, ox); ch(s, be); zones(s, 'graveyard');
  },
  'R7b-197'() {
    const s = new S('R7b-197', [{ command: ['Marisi, Breaker of the Coil'], battlefield: ['Gahiji, Honored One'] }, { battlefield: ['Lab Ox', 'Lab Bear'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const ma = cmd(s), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1); tapd(s, ox); tapd(s, be); att(s, [ma]); s.show('attack trigger'); res(s, 'Gahiji trigger resolved'); ch(s, ma); blk(s); dmg(s); people(s); s.show('Marisi trigger'); res(s, 'Marisi trigger resolved'); ch(s, ox); ch(s, be);
    goto_(s, 9, 'beginning_of_combat'); ch(s, ox); tryNone(s); tryAtt(s, 'Opp attacks You with both', [[ox, 0], [be, 0]]); tryAtt(s, 'Opp attacks You with the Ox, Cara with the Bear', [[ox, 0], [be, 2]]); tryAtt(s, 'Opp attacks Cara with the Ox only', [[ox, 2]]); att(s, [[ox, 2], [be, 2]]); s.show('Gahiji triggers'); each(s, 'Gahiji trigger resolved'); ch(s, ox); ch(s, be);
    prio(s, 2); attempt(s, 'Lab Kill by Cara in the declare attackers step', () => cast(s, 'Lab Kill', 2, n(2, 'Swamp'), [[/target/i, ox, 2]])); blk(s); dmg(s); people(s);
  },
  'R7b-201'() {
    const s = new S('R7b-201', [{ command: ['Kaalia of the Vast'], battlefield: ['Bloodletter of Aclazotz', 'Lab Bear', 'Skysovereign, Consul Flagship', ...n(4, 'Mountain')], hand: ['Blast-Furnace Hellkite'] }, {}, {}], { turn: 8 });
    const bl = bf(s, 'Bloodletter of Aclazotz'), be = bf(s, 'Lab Bear'), sk = bf(s, 'Skysovereign, Consul Flagship'), bh = inz(s, 'Blast-Furnace Hellkite', 'hand'); att(s, [[bl, 1], [be, 2]]); costs(s, bh); cast(s, bh, 0, n(4, 'Mountain'), [[/offering|sacrifice/i, (q) => { s.note(`runner: offered: ${(q.among ?? []).map((i) => s.name(i)).join(', ')}`); return q.among ? [sk] : true; }, 0, true]]); s.show('Hellkite cast'); lands(s); zone(s, 'graveyard');
    res(s, 'Hellkite resolved'); ch(s, bh); ch(s, bl); ch(s, be); blk(s); dmg(s); dmg(s); people(s);
  },
  'R7b-205'() {
    const s = new S('R7b-205', [{ command: ['Yarus, Roar of the Old Gods'], battlefield: ["Ugin's Mastery", ...n(2, 'Forest')], hand: ['Wall of Junk'], library: ['Primeval Herald'] }, {}], { turn: 8 });
    const ya = cmd(s), ph = s.t.players[0].zones.library[0]; cast(s, 'Wall of Junk', 0, n(2, 'Forest')); s.show('Wall cast'); res(s, 'Mastery trigger resolved'); ch(s, ph); res(s, 'Wall of Junk resolved'); att(s, [ya, ph]); s.show('attack trigger'); lands(s); res(s, 'Mastery attack trigger resolved', [[/face|turn/i, pick(s, /./), 0, true]]); ch(s, ph); combat(s); s.show('any trigger of the Herald?'); if (s.snap.stack.items.length) each(s, 'trigger resolved');
    blk(s); dmg(s); s.show('any trigger of Yarus?'); lands(s); cntHands(s);
  },
  'R7b-209'() {
    const s = new S('R7b-209', [{ command: ['Tuvasa the Sunlit'], battlefield: ['Elspeth Conquers Death', 'Plains', ...n(6, 'Forest')], hand: ['Journey to Nowhere'], graveyard: ['Destiny Spinner'] }, { battlefield: ['Lab Ox', ...n(2, 'Island')], hand: ['Lab No'] }, {}, {}], { turn: 7 });
    const ec = bf(s, 'Elspeth Conquers Death'), ds = inz(s, 'Destiny Spinner', 'graveyard'), F = perms(s, 'Forest'), ox = bf(s, 'Lab Ox', 1); counters(s, ec, 'lore', 2 - (s.t.cards[ec].counters.lore ?? 0)); fromEnd(s, 8, 0, 'main1', [[/target/i, ds, 0]]); ch(s, ec); s.show('chapter trigger'); res(s, 'chapter resolved', [[/target/i, ds, 0], [/counter/i, /\+1\/\+1/, 0]]); ch(s, ds); ch(s, ec);
    cast(s, 'Journey to Nowhere', 0, ['Plains', F[0]]); cast(s, 'Lab No', 1, n(2, 'Island'), [[/target/i, 'Journey to Nowhere', 1]]); res(s, 'Lab No resolved'); zones(s, 'graveyard'); res(s, 'Journey resolved', [[/target/i, ox, 0]]); res(s, 'Journey trigger resolved', [[/target/i, ox, 0]]); zones(s, 'exile');
    use(s, ds, other, 0, F.slice(1, 5), [[/target/i, F[5], 0]]); s.show('Spinner activated'); res(s, 'Spinner ability resolved'); ch(s, F[5]); att(s, [F[5]]); blk(s); dmg(s);
  },
  'R7b-213'() {
    const s = new S('R7b-213', [{ command: ['Captain Howler, Sea Scourge'], battlefield: ["Brass's Tunnel-Grinder", ...n(4, 'Mountain')], hand: ['Snort', 'Lab Ox', 'Mountain'], library: ['Inti, Seneschal of the Sun', 'Island', 'Island', 'Mountain', 'Lab Bear', 'Mountain', 'Island', 'Etali, Primal Storm', 'Wall of Junk', ...n(4, 'Island')] }, { hand: ['Lab Rite', 'Lab Relic', 'Lab Shrine'] }], { turn: 8 });
    const tg = bf(s, "Brass's Tunnel-Grinder"); counters(s, tg, 'bore', 2); cast(s, 'Snort', 0, n(4, 'Mountain')); res(s, 'Snort resolved', [[/discard/i, true, 0], [/discard/i, true, 1]]); hands(s); lives(s); zones(s, 'graveyard'); next(s, 'end'); s.show('end step'); res(s, 'Tunnel-Grinder trigger resolved'); ch(s, tg); abs(s, tg);
    goto_(s, 10, 'main1'); zone(s, 'hand'); lib(s, 0, 5); const it = inz(s, 'Inti, Seneschal of the Sun', 'hand'); cast(s, it, 0, [tg, perms(s, 'Mountain')[0]]); s.show('Inti cast'); lands(s); res(s, 'Tecutlan trigger resolved', [[/discover|cast|hand/i, (q) => { if (q.options) return pick(s, /cast/i)(q); if (q.among) return q.among.filter((i) => s.name(i) === 'Wall of Junk'); return true; }, 0, true]]); s.show('discovered'); lib(s, 0, 9); zone(s, 'exile'); lands(s); res(s, 'Wall of Junk resolved'); s.show('any trigger?'); res(s, 'Inti resolved'); zone(s, 'hand');
  },
  'R7b-217'() {
    const s = new S('R7b-217', [{ command: ['Esika, God of the Tree'], battlefield: ['Ultima, Origin of Oblivion', 'Djeru and Hazoret', 'Mountain'], hand: ['Wall of Junk'], library: ['Mogis, God of Slaughter', 'Lab Ox', 'Lab Bear', 'Lab Rite', 'Forest', 'Island'] }, { battlefield: ['Lab Elf'] }], { turn: 8 });
    const ul = bf(s, 'Ultima, Origin of Oblivion'), dh = bf(s, 'Djeru and Hazoret'), mt = bf(s, 'Mountain'), mg = s.t.players[0].zones.library[0], wj = inz(s, 'Wall of Junk', 'hand'); att(s, [ul, dh], 1, [[/target/i, mt, 0]]); ch(s, ul); ch(s, dh); order(s, /^Djeru/, /^Ultima/); s.show('attack triggers'); each(s, 'trigger resolved', [[/target/i, mt, 0]], () => { ch(s, mt); zone(s, 'exile'); });
    s.note(`Mogis is in the ${s.zoneOf(mg)}`); abs(s, mt); if (s.zoneOf(mg) === 'exile') { offered(s, mg); costs(s, mg); attempt(s, 'Mogis during combat', () => cast(s, mg, 0, [], [], {}, 'exile')); } blk(s); dmg(s); next(s, 'main2'); use(s, mt, mana, 0, []); float(s); costs(s, wj); cast(s, wj, 0, []); float(s); res(s, 'Wall of Junk resolved'); offered(s, mg); costs(s, mg); cast(s, mg, 0, [], [], {}, 'exile'); res(s, 'Mogis resolved'); ch(s, mg); lib(s, 0, 4);
    goto_(s, 9, 'upkeep'); s.show("Opp's upkeep"); res(s, 'Mogis trigger resolved', [[/sacrifice/i, (q) => (q.among ? [] : false), 1, true]]); lives(s); zones(s, 'graveyard');
  },
});
