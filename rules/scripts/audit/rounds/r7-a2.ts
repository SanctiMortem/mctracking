// @ts-nocheck
/** Audit round 7, chunk a2: transcripts of the described plays. `npx tsx <this file> R7a-001 …` plays some, without ids all. */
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
    return [...mine.map((x) => { const [iid, color] = x.split(':'); const made = list(this, iid).flatMap((a, i) => (a.kind === 'activated' && a.isManaAbility ? [{ i, text: JSON.stringify(a) }] : [])); return { iid, index: (color ? made.find((m) => m.text.includes(`{${color}}`) || m.text.includes(`"${color}"`)) : undefined)?.i ?? made[0]?.i ?? 0, ...(color ? { color } : {}) }; }), ...super.sources(names.filter((x) => !mine.includes(x)), seat)];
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
const others = (s, seat = 0) => { for (const i of s.t.players[seat].zones.battlefield) if (!/^(Mountain|Forest|Plains|Island|Swamp)$/.test(s.name(i))) ch(s, i); };
const lands = (s, seat = 0) => s.note(`${nm(s, seat)} lands: ${s.t.players[seat].zones.battlefield.filter((i) => /Land/.test(s.t.defs[s.t.cards[i].defId].typeLine) || /Land/i.test(JSON.stringify(s.chars(i)?.types ?? ''))).map((i) => `${s.name(i)}${s.t.cards[i].tapped ? ' (tapped)' : ''}`).join(', ')}`);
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
play({
  'R7a-002'() {
    const s = new S('R7a-002', [{ battlefield: [...n(6, 'Mountain'), 'Lab Dragon'], hand: ['Chandra, Torch of Defiance', 'Zookeeper Mechan'], library: ['The Last Agni Kai'] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const c = inz(s, 'Chandra, Torch of Defiance', 'hand'), ak = s.t.players[0].zones.library[0], dr = bf(s, 'Lab Dragon'), ox = bf(s, 'Lab Ox', 1); cast(s, c, 0, n(4, 'Mountain')); res(s, 'Chandra resolved'); ch(s, c);
    use(s, c, 0, 0, []); s.show('+1 activated'); ch(s, c); res(s, '+1 resolved', [[/you control/i, dr, 0], [/opponent controls/i, ox, 0], [/cast one of them/i, ak, 0], [/paying its costs/i, true, 0]]); lands(s); who(s); lives(s); zones(s, 'exile'); s.show('Agni Kai on the stack');
    res(s, 'Agni Kai resolved'); ch(s, ox); ch(s, dr); float(s); zones(s, 'graveyard'); zones(s, 'exile'); lives(s); ch(s, c); next(s, 'main2'); float(s); lands(s); cast(s, 'Zookeeper Mechan', 0, []); s.show('Mechan cast'); float(s); res(s, 'Mechan resolved'); float(s); lands(s);
  },
  'R7a-006'() {
    const s = new S('R7a-006', [{ battlefield: [...n(4, 'Forest'), 'Mountain', 'Secret Tunnel'], hand: ['Minsc & Boo, Timeless Heroes', 'Sowing Mycospawn'], library: ['Lab Relic', 'Forest'] }, { battlefield: ['Plains', 'Island'] }], { turn: 8 });
    const mb = byHand(s, 'Minsc & Boo, Timeless Heroes'); resAll(s, 'before the play: Boo made', [[/Boo/, true, 0]]); ch(s, mb); const boo = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken); ch(s, boo);
    const my = inz(s, 'Sowing Mycospawn', 'hand'); costs(s, my, 0, { kicked: 1 }); order(s, /exile target/i, /search/i); cast(s, my, 0, [...n(4, 'Forest'), 'Mountain', 'Secret Tunnel'], [[/target/i, bf(s, 'Plains', 1), 0]], { kicked: 1 }); lands(s); s.show('both triggers');
    res(s, 'search resolved', [[/search|land/i, 'Forest', 0]]); lands(s); res(s, 'exile resolved'); zones(s, 'exile'); s.show('Mycospawn still on the stack'); res(s, 'Mycospawn resolved'); ch(s, my);
    use(s, mb, loy(-2), 0, []); s.show('-2 activated'); ch(s, mb); res(s, '-2 resolved', [[/sacrifice/i, my, 0], [/target/i, 'Opp', 0]]); zone(s, 'graveyard'); cntHands(s); res(s, 'follow-up resolved'); lives(s); cntHands(s); ch(s, mb); ch(s, boo);
  },
  'R7a-010'() {
    const s = new S('R7a-010', [{ battlefield: ['Valgavoth, Terror Eater', 'Lightning Greaves', ...n(7, 'Mountain')], hand: ['Blast-Furnace Hellkite'] }, { battlefield: ['Savage Ventmaw'] }, {}], { turn: 9 });
    const va = bf(s, 'Valgavoth, Terror Eater'), gr = bf(s, 'Lightning Greaves'), ve = bf(s, 'Savage Ventmaw', 1), hk = inz(s, 'Blast-Furnace Hellkite', 'hand'); att(s, [va]); blk(s, [[ve, va]]); costs(s, hk);
    cast(s, hk, 0, n(7, 'Mountain'), [[/offering|sacrifice/i, gr, 0]]); s.show('Hellkite cast'); lands(s); zones(s, 'graveyard'); zones(s, 'exile'); res(s, 'Hellkite resolved'); ch(s, va); ch(s, hk);
    dmg(s); zones(s, 'exile'); zones(s, 'graveyard'); dmg(s); next(s, 'main2'); lives(s); costs(s, ve); offered(s, ve); cast(s, ve, 0, []); s.show('Ventmaw cast'); lives(s); lands(s); res(s, 'Ventmaw resolved'); ch(s, ve); lives(s);
  },
  'R7a-014'() {
    const s = new S('R7a-014', [{ battlefield: ['Inti, Seneschal of the Sun', "Hazoret's Monument", 'Island', 'Mountain'], hand: ['Rielle, the Everwise', 'Untimely Malfunction', "Sozin's Comet"], library: ['Mountain', 'Island', 'Lab Ox'] }, {}], { turn: 8 });
    const it = bf(s, 'Inti, Seneschal of the Sun'), ri = inz(s, 'Rielle, the Everwise', 'hand'), isl = s.t.players[0].zones.library[1]; cntHands(s); costs(s, ri); cast(s, ri, 0, ['Island', 'Mountain']); lands(s); s.show('Rielle cast');
    res(s, 'Monument trigger resolved', [[/discard/i, 'Untimely Malfunction', 0]]); zone(s, 'hand'); res(s, "Inti's discard trigger resolved"); zone(s, 'exile'); s.show('Rielle still on the stack'); res(s, 'Rielle resolved'); ch(s, ri);
    att(s, [it]); res(s, 'attack trigger resolved', [[/discard/i, "Sozin's Comet", 0], [/target/i, it, 0]]); s.show('triggers now'); each(s, 'trigger resolved'); zone(s, 'exile'); zone(s, 'hand'); zone(s, 'graveyard'); cntHands(s); ch(s, ri); ch(s, it); blk(s); dmg(s);
    next(s, 'main2'); landNow(s, isl, 'plays the exiled Island'); lands(s); attempt(s, 'the Mountain from hand as well', () => landNow(s, inz(s, 'Mountain', 'hand')));
  },
  'R7a-018'() {
    const s = new S('R7a-018', [{ battlefield: [...n(3, 'Mountain'), 'Avatar Roku, Firebender', 'Lab Ox'], hand: ["Sozin's Comet"] }, {}], { turn: 8 });
    const co = inz(s, "Sozin's Comet", 'hand'), ro = bf(s, 'Avatar Roku, Firebender'), ox = bf(s, 'Lab Ox'); use(s, co, kw('foretell'), 0, n(2, 'Mountain'), [], { zone: 'hand' }); s.show('foretold'); lands(s); zone(s, 'exile'); seenBy(s, co, 0); seenBy(s, co, 1); who(s);
    attempt(s, 'the Comet for its foretell cost on turn A (its cost taken as paid by hand)', () => cast(s, co, 0, 'self', [], { alt: 'foretell' }, 'exile')); goto_(s, 10, 'main1'); costs(s, co); costs(s, co, 0, { alt: 'foretell' });
    cast(s, co, 0, n(3, 'Mountain'), [], { alt: 'foretell' }, 'exile'); lands(s); res(s, 'Comet resolved'); ch(s, ro); ch(s, ox); att(s, [ro, ox]); each(s, 'attack trigger resolved', [], () => float(s)); blk(s); float(s);
    for (let k = 1; k <= 5; k++) { use(s, ro, other, 0, [], [[/target/i, ro, 0]]); res(s, `activation ${k} resolved`); float(s); } ch(s, ro); lands(s); dmg(s); next(s, 'end_of_combat'); float(s); next(s, 'main2'); float(s);
  },
  'R7a-022'() {
    const s = new S('R7a-022', [{ battlefield: ["Dragonhawk, Fate's Tempest", 'Lab Dragon', ...n(9, 'Mountain')], library: ['Portal to Phyrexia', 'Zookeeper Mechan'] }, { battlefield: ['Lab Elf', 'Lab Bear', 'Lab Ox', 'Lab Dragon'] }], { turn: 8 });
    const [po, me] = s.t.players[0].zones.library, ox = bf(s, 'Lab Ox', 1); att(s, ["Dragonhawk, Fate's Tempest"]); res(s, 'attack trigger resolved'); zone(s, 'exile'); lib(s); blk(s); dmg(s); next(s, 'main2'); costs(s, po); costs(s, me);
    cast(s, po, 0, n(9, 'Mountain')); lands(s); res(s, 'Portal resolved'); s.show('Portal trigger'); res(s, 'Portal trigger resolved', [[/sacrifice/i, [bf(s, 'Lab Elf', 1), bf(s, 'Lab Bear', 1), ox], 1]]); zone(s, 'graveyard', 1); all(s, 1);
    next(s, 'end'); s.show('end step'); offered(s, me); zone(s, 'exile'); res(s, 'delayed trigger resolved'); lives(s); offered(s, me); attempt(s, 'Mechan in the end step (its timing is refused too)', () => cast(s, me, 0, 'self')); zone(s, 'exile');
    goto_(s, 10, 'upkeep', [[/target/i, ox, 0]]); s.show('your upkeep'); res(s, 'Portal upkeep trigger resolved'); ch(s, ox); zone(s, 'exile'); attempt(s, 'Mechan on the next turn', () => { goto_(s, 10, 'main1'); offered(s, me); return cast(s, me, 0, 'self', [[/nothing the engine sees/i, false, 0]]); });
  },
  'R7a-026'() {
    const s = new S('R7a-026', [{ battlefield: ['Marwyn, the Nurturer', ...n(4, 'Swamp')], hand: ['Haunting Voyage'], graveyard: ['Lab Elf', 'Wood Elves', 'Evolution Sage', 'Eternal Witness'], library: ['Lab Relic', 'Forest'] }, {}], { turn: 8 });
    const ma = bf(s, 'Marwyn, the Nurturer'), hv = foretold(s, 'Haunting Voyage'), we = inz(s, 'Wood Elves', 'graveyard'); counters(s, ma, '+1/+1', 2); ch(s, ma); costs(s, hv, 0, { alt: 'foretell' }); use(s, ma, mana, 0, []); float(s);
    cast(s, hv, 0, n(4, 'Swamp'), [], { alt: 'foretell' }, 'exile'); s.show('Voyage cast'); lands(s); float(s); order(s, /^Marwyn/, /^Wood Elves/); res(s, 'Voyage resolved', [[/type/i, 'Elf', 0]]); zone(s, 'graveyard');
    res(s, 'Wood Elves trigger resolved', [[/search|Forest/i, 'Forest', 0]]); lands(s); s.show('landfall'); res(s, 'Sage trigger resolved', [[/proliferate/i, ma, 0]]); ch(s, ma); each(s, 'next resolved', [], () => ch(s, ma)); all(s); zone(s, 'graveyard');
  },
  'R7a-030'() {
    const s = new S('R7a-030', [{ battlefield: ['Conduit of Worlds', ...n(3, 'Forest')], hand: ['Secret Tunnel', 'Wood Elves'], graveyard: ['Spelunking', 'Jungle Hollow'], library: ['Forest'] }, {}], { turn: 8 });
    const sp = inz(s, 'Spelunking', 'graveyard'), jh = inz(s, 'Jungle Hollow', 'graveyard'), st = inz(s, 'Secret Tunnel', 'hand'), we = inz(s, 'Wood Elves', 'hand'); use(s, bf(s, 'Conduit of Worlds'), other, 0, [], [[/target/i, sp, 0]]); s.show('Conduit activated');
    res(s, 'Conduit resolved', [[/cast/i, true, 0]]); lands(s); s.show('Spelunking cast'); res(s, 'Spelunking resolved'); res(s, 'Spelunking trigger resolved', [[/land/i, st, 0]]); ch(s, st); zone(s, 'hand'); lives(s);
    W(s, [[/untapped|tapped|order|appl/i, (q) => { s.note(`runner: ${q.kind}: ${q.text} ${JSON.stringify(q.options ?? q.items ?? '')}`); return q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /Hollow/.test(o))) : q.items ? q.items.map((i) => i.id) : true; }, 0]], () => landNow(s, jh, 'plays Jungle Hollow from the graveyard')); ch(s, jh); s.show('Hollow played'); res(s, 'Hollow trigger resolved'); lives(s); lands(s);
    offered(s, we); attempt(s, 'Wood Elves (cost taken as paid by hand)', () => cast(s, we, 0, 'self')); attempt(s, 'a second land, the Forest from hand', () => landNow(s, inz(s, 'Forest', 'hand')));
  },
  'R7a-034'() {
    const s = new S('R7a-034', [{ battlefield: ['Gala Greeters', 'Plains', 'Island', ...n(3, 'Forest')], hand: ['Reflector Mage', 'Sakura-Tribe Elder'] }, { battlefield: ['Eternal Witness', 'Lab Ox', ...n(5, 'Forest')], library: ['Lab Bear'] }], { turn: 8 });
    const gg = bf(s, 'Gala Greeters'), ew = bf(s, 'Eternal Witness', 1); cast(s, 'Reflector Mage', 0, ['Plains', 'Island', 'Forest']); res(s, 'Mage resolved', [[/target/i, ew, 0], [/choose/i, /Treasure/i, 0]]); s.show('two triggers'); each(s, 'trigger resolved'); many(s, 'Treasure'); zone(s, 'hand', 1);
    attempt(s, 'the tapped Treasure for mana', () => use(s, perms(s, 'Treasure')[0], mana, 0, [])); cast(s, 'Sakura-Tribe Elder', 0, n(2, 'Forest')); res(s, 'Elder resolved', [[/choose/i, /counter/i, 0]]); s.show('trigger'); res(s, 'Greeters trigger resolved'); ch(s, gg); lives(s);
    goto_(s, 9, 'main1'); s.note('runner: a Lab Bear is on top of the library of Opp, so there is another spell to try'); attempt(s, 'Opp casts Eternal Witness', () => cast(s, ew, 1, n(3, 'Forest'))); attempt(s, 'Opp casts Lab Bear', () => cast(s, 'Lab Bear', 1, n(2, 'Forest')));
    goto_(s, 11, 'main1'); cast(s, ew, 1, n(3, 'Forest')); s.show('Witness cast'); res(s, 'Witness resolved'); ch(s, ew);
  },
  'R7a-038'() {
    const s = new S('R7a-038', [{ battlefield: ['Elspeth Conquers Death', ...n(3, 'Island')], hand: ['Fear of Impostors'] }, { battlefield: ['Lab Ox', ...n(5, 'Swamp')], hand: ['Toxic Deluge'], library: ['Lab Relic', 'Lab Dragon', 'Swamp'] }], { turn: 8 });
    const el = bf(s, 'Elspeth Conquers Death'), fe = inz(s, 'Fear of Impostors', 'hand'), ox = bf(s, 'Lab Ox', 1), td = inz(s, 'Toxic Deluge', 'hand', 1), ld = s.t.players[1].zones.library[1]; if (!s.t.cards[el].counters.lore) counters(s, el, 'lore', 1);
    begin(s, 8, 'main1'); ch(s, el); s.show('chapter II'); res(s, 'chapter II resolved'); goto_(s, 9, 'main1'); costs(s, td, 1, { x: 3 }); cast(s, td, 1, n(5, 'Swamp'), [], { x: 3 }); s.show('Deluge cast'); lands(s, 1); lives(s);
    cast(s, fe, 0, n(3, 'Island')); res(s, 'Fear resolved', [[/target/i, td, 0]]); s.show('Fear trigger'); res(s, 'Fear trigger resolved', [[/manifest|dread|face down|battlefield/i, ld, 1]]); zones(s, 'graveyard'); ch(s, ld); seenBy(s, ld, 0); seenBy(s, ld, 1); ch(s, ox); ch(s, fe); lives(s); lib(s, 1, 2);
    att(s, [ox], 0); blk(s, [[fe, ox]]); dmg(s); zones(s, 'graveyard'); goto_(s, 10, 'main1', [[/target/i, fe, 0]]); s.show('chapter III'); ch(s, el); res(s, 'chapter III resolved', [[/counter/i, /\+1\/\+1/, 0]]); ch(s, fe); s.show('is anything on the stack?'); if (s.snap.stack.items.length) resAll(s); ch(s, el); zones(s, 'graveyard'); all(s, 1);
  },
  'R7a-042'() {
    const s = new S('R7a-042', [{ battlefield: ['Eternal Witness', ...n(2, 'Forest')], hand: ['Ainok Survivalist'], graveyard: ['Sakura-Tribe Elder'] }, { hand: ['Grasp of Fate'] }], { turn: 8 });
    const ew = bf(s, 'Eternal Witness'), as = inz(s, 'Ainok Survivalist', 'hand'), el = inz(s, 'Sakura-Tribe Elder', 'graveyard'); const gf = byHand(s, 'Grasp of Fate', 1, [[/target/i, ew, 1]]); resAll(s, 'before the play: Grasp has exiled the Witness'); zones(s, 'exile');
    s.note('runner: before the play, on your turn: Ainok Survivalist is cast face down, its {3} taken as paid by hand'); cast(s, as, 0, 'self', [], { faceDown: 'megamorph' }); res(s, 'face-down creature resolved'); ch(s, as); goto_(s, 9, 'end'); s.show("Opp's end step"); prio(s, 0);
    W(s, [[/target/i, gf, 0]], () => faceUp(s, as, 0, n(2, 'Forest'))); s.show('turned up'); lands(s); ch(s, as); res(s, 'Ainok trigger resolved', [[/target/i, el, 0]]); zones(s, 'graveyard'); zones(s, 'exile'); ch(s, ew); s.show('Witness trigger'); res(s, 'Witness trigger resolved', [[/return|graveyard/i, true, 0]]); zone(s, 'hand');
    goto_(s, 10, 'main1'); att(s, [ew, as]); blk(s); dmg(s);
  },
  'R7a-046'() {
    const s = new S('R7a-046', [{ command: ['Kitt Kanto, Mayhem Diva'], battlefield: ['Mountain', 'Forest', ...n(5, 'Plains')], hand: ['Staff of the Storyteller'] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const st = inz(s, 'Staff of the Storyteller', 'hand'), ki = s.t.players[0].zones.command[0], ox = bf(s, 'Lab Ox', 1); cast(s, st, 0, n(2, 'Plains')); res(s, 'Staff resolved'); res(s, 'Staff enter trigger resolved'); res(s, 'counter trigger resolved'); ch(s, st);
    cast(s, ki, 0, ['Mountain', 'Forest', ...n(2, 'Plains')]); res(s, 'Kitt resolved'); res(s, 'Kitt trigger resolved'); res(s, 'Staff trigger resolved'); ch(s, st); lands(s); next(s, 'beginning_of_combat'); s.show('beginning of combat'); res(s, 'Kitt combat trigger resolved', [[/tap/i, false, 0]]);
    goto_(s, 9, 'beginning_of_combat'); s.show("Opp's beginning of combat"); const [sp, ci] = s.t.players[0].zones.battlefield.filter((i) => s.t.cards[i].isToken); res(s, 'Kitt combat trigger resolved', [[/target/i, ox, 0], [/tap/i, [sp, ci], 0]]); s.show('follow-up'); res(s, 'follow-up resolved'); ch(s, ox); ch(s, sp); ch(s, ci);
    tryNone(s); att(s, [ox], 0); blk(s, [[ki, ox]]); dmg(s, [[/assign|damage/i, { divide: [3, 2] }, 1], [/command/i, true, 0]]); zone(s, 'command'); ch(s, ox); people(s); next(s, 'end'); use(s, st, other, 0, ['Plains']); s.show('Staff activated'); ch(s, st); res(s, 'Staff ability resolved'); zone(s, 'hand'); goto_(s, 10, 'upkeep'); ch(s, ox);
  },
  'R7a-050'() {
    const s = new S('R7a-050', [{ battlefield: ['The Restoration of Eiganjo // Architect of Restoration', 'Plains', ...n(2, 'Island')], hand: ['Journey to Nowhere', 'Secret Invasion'] }, { battlefield: ['Lab Dragon', 'Lab Ox', ...n(5, 'Island')], hand: ['Lab Bounce'] }], { turn: 8 });
    const re = bf(s, 'The Restoration of Eiganjo') ?? bf(s, 'Architect of Restoration'), jo = inz(s, 'Journey to Nowhere', 'hand'), si = inz(s, 'Secret Invasion', 'hand'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); if (!s.t.cards[re].counters.lore) counters(s, re, 'lore', 1);
    begin(s, 8, 'main1'); ch(s, re); s.show('chapter II'); res(s, 'chapter II resolved', [[/discard/i, jo, 0], [/target/i, jo, 0]]); s.show('follow-up'); res(s, 'follow-up resolved', [[/target/i, dr, 0]]); ch(s, jo); res(s, 'Journey trigger resolved'); zones(s, 'exile');
    goto_(s, 10, 'main1'); ch(s, re); res(s, 'chapter III resolved'); ch(s, re); zone(s, 'exile'); cast(s, si, 0, ['Plains', ...n(2, 'Island')], [[/enchant|target/i, re, 0]]); res(s, 'Secret Invasion resolved', [[/target/i, ox, 0]]); res(s, 'its trigger resolved'); ch(s, re); ch(s, si); zones(s, 'exile'); abs(s, re);
    cast(s, 'Lab Bounce', 1, n(2, 'Island'), [[/target/i, re, 1]]); s.show('Bounce cast'); res(s, 'ward resolved', [[/ward|pay/i, true, 1]]); lands(s, 1); res(s, 'Bounce resolved'); zone(s, 'hand'); zones(s, 'graveyard'); ch(s, ox); ch(s, dr); zones(s, 'exile'); all(s, 1); all(s);
  },
  'R7a-054'() {
    const s = new S('R7a-054', [{ battlefield: ['Evolution Sage', 'Lab Elf', 'Lab Bear', ...n(4, 'Forest')], hand: ['Minsc & Boo, Timeless Heroes', 'Secret Tunnel'] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const mb = enter(s, 'Minsc & Boo, Timeless Heroes', 0, { loyalty: 3 }), sa = bf(s, 'Evolution Sage'), el = bf(s, 'Lab Elf'), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox', 1), st = inz(s, 'Secret Tunnel', 'hand'); counters(s, sa, '+1/+1', 1); counters(s, ox, '+1/+1', 1, 1); if (s.t.cards[mb].counters.loyalty !== 3) counters(s, mb, 'loyalty', 3 - (s.t.cards[mb].counters.loyalty ?? 0)); ch(s, mb); ch(s, sa); ch(s, ox);
    landNow(s, st); res(s, 'landfall resolved', [[/proliferate/i, [sa, mb], 0]]); ch(s, sa); ch(s, mb); ch(s, ox); attempt(s, 'Tunnel with Evolution Sage and Lab Bear', () => use(s, st, other, 0, n(4, 'Forest'), [[/target/i, (q) => [sa, be], 0]]));
    use(s, st, other, 0, n(4, 'Forest'), [[/target/i, [sa, el], 0]]); s.show('Tunnel activated'); lands(s); res(s, 'Tunnel resolved'); att(s, [sa, el]); tryBlk(s, 'Lab Ox blocks the Sage', [[ox, sa]]); tryBlk(s, 'Lab Ox blocks Lab Elf', [[ox, el]]); blk(s); dmg(s);
  },
  'R7a-058'() {
    const s = new S('R7a-058', [{ battlefield: ['Skittering Precursor', ...n(5, 'Mountain')], hand: ["Nahiri's Lithoforming", ...n(2, 'Mountain')], library: ['Mountain', 'Mountain', "Cultivator's Caravan"] }, {}], { turn: 8 });
    const nl = inz(s, "Nahiri's Lithoforming", 'hand'), m = perms(s, 'Mountain'); costs(s, nl, 0, { x: 3 }); cast(s, nl, 0, m, [], { x: 3 }); lands(s); res(s, 'Lithoforming resolved', [[/sacrifice/i, m.slice(0, 3), 0]]); zone(s, 'hand'); s.show('triggers'); each(s, 'trigger resolved'); many(s, 'Eldrazi Spawn');
    for (let k = 1; k <= 4; k++) landNow(s, inz(s, 'Mountain', 'hand'), `plays land ${k}`); lands(s); attempt(s, 'a fifth land (put into the hand by hand for the try)', () => { const f = inz(s, 'Forest', 'library'); s.setup({ type: 'move', seat: 0, iids: [f], to: 'hand' }); return landNow(s, f); });
    cast(s, "Cultivator's Caravan", 0, n(3, 'Eldrazi Spawn')); s.show('Caravan cast'); many(s, 'Eldrazi Spawn'); float(s); res(s, 'Caravan resolved'); lands(s);
  },
  'R7a-062'() {
    const s = new S('R7a-062', [{ battlefield: ['Faldorn, Dread Wolf Herald', ...n(3, 'Forest'), ...n(2, 'Mountain')], hand: ['Aurora Phoenix'], library: ['Bloodbraid Elf', 'Mountain', 'Sakura-Tribe Elder', 'Lab Ox'] }, {}, {}, {}], { turn: 8 });
    const [bb, , el] = s.t.players[0].zones.library, ph = inz(s, 'Aurora Phoenix', 'hand'); use(s, bf(s, 'Faldorn, Dread Wolf Herald'), other, 0, ['Forest'], [[/discard/i, ph, 0]]); s.show('Faldorn activated'); zone(s, 'graveyard'); res(s, 'Faldorn ability resolved'); zone(s, 'exile'); costs(s, bb);
    order(s, /Phoenix/, /^Faldorn/, /^Bloodbraid/); cast(s, bb, 0, [...n(2, 'Forest'), ...n(2, 'Mountain')]); lands(s); s.show('three triggers'); res(s, 'cascade resolved', [[/Sakura|cascade|cast/i, (q) => (q.among?.includes(el) ? [el] : true), 0, true]]); lib(s); zone(s, 'exile'); s.show('after cascade'); each(s, 'next resolved'); many(s, 'Wolf'); zone(s, 'hand'); zone(s, 'graveyard'); all(s);
    tryAtt(s, 'a Wolf attacks', [[perms(s, 'Wolf')[0], 1]]); att(s, [bb]); blk(s); dmg(s);
  },
  'R7a-066'() {
    const s = new S('R7a-066', [{ battlefield: ['Kolodin, Triumph Caster', "Smuggler's Copter", 'Swiftfoot Boots', ...n(4, 'Mountain'), ...n(4, 'Plains')], hand: ['Surgehacker Mech', 'Reckless Crew'] }, { battlefield: ['Lab Ox', 'Lab Bear'] }, {}, {}], { turn: 8 });
    const me = inz(s, 'Surgehacker Mech', 'hand'), bo = bf(s, 'Swiftfoot Boots'), co = bf(s, "Smuggler's Copter"), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1); cast(s, me, 0, n(4, 'Plains')); res(s, 'Mech resolved', [[/target/i, ox, 0]]); s.show('two triggers'); each(s, 'trigger resolved'); zone(s, 'graveyard', 1); ch(s, me);
    let k = 0; cast(s, 'Reckless Crew', 0, n(4, 'Mountain')); res(s, 'Crew resolved', [[/attach|Equipment/i, (q) => { k++; s.note(`runner: attach question ${k} (${q.kind})`); if (q.kind === 'may') return k === 1; if (q.kind === 'choose_option') return 0; return bo && q.among?.includes(bo) && s.t.cards[bo].attachedTo === undefined && k <= 2 ? [bo] : []; }, 0, true]]); many(s, 'Dwarf Berserker'); all(s); ch(s, bo);
    const dw = s.t.cards[bo].attachedTo ?? s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken), od = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken && i !== dw); s.note(`runner: the Boots are on ${dw ? s.name(dw) : 'nothing'}`);
    next(s, 'beginning_of_combat'); tryAtt(s, 'another Dwarf attacks', [[od, 1]]); tryAtt(s, 'the Copter, not crewed, attacks', [[co, 1]]); att(s, [[me, 1], [dw, 2]]); tryBlk(s, 'Lab Bear alone blocks the Mech', [[be, me]]); blk(s); dmg(s);
  },
  'R7a-070'() {
    const s = new S('R7a-070', [{ battlefield: ['Utvara Hellkite', 'Old Gnawbone', ...n(7, 'Mountain')], hand: ['Morophon, the Boundless', 'Scourge of Valkas'] }, {}], { turn: 8 });
    const mo = inz(s, 'Morophon, the Boundless', 'hand'), sc = inz(s, 'Scourge of Valkas', 'hand'), uh = bf(s, 'Utvara Hellkite'), og = bf(s, 'Old Gnawbone'); cast(s, mo, 0, n(7, 'Mountain')); res(s, 'Morophon resolved', [[/type/i, 'Dragon', 0]]); [mo, uh, og].forEach((i) => ch(s, i));
    att(s, [uh, og]); each(s, 'attack trigger resolved'); all(s); combat(s); blk(s); dmg(s); each(s, 'damage trigger resolved'); s.note(`Treasures: ${perms(s, 'Treasure').length}`); next(s, 'main2'); costs(s, sc); cast(s, sc, 0, n(4, 'Treasure:R')); s.show('Scourge cast'); float(s); res(s, 'Scourge resolved', [[/target/i, 'Opp', 0]]); res(s, 'Scourge trigger resolved'); lives(s); s.note(`Treasures: ${perms(s, 'Treasure').length}`);
  },
  'R7a-074'() {
    const s = new S('R7a-074', [{ battlefield: ['Peregrin Took', ...n(2, 'Forest'), ...n(2, 'Mountain')], hand: ['Biotech Specialist'], library: ['Lab Relic', 'Forest'] }, {}], { turn: 8 });
    s.setup({ type: 'token_create', seat: 0, def: predefinedTokenDef('Food'), count: 2 }); const pt = bf(s, 'Peregrin Took'); s.show('start'); cast(s, 'Biotech Specialist', 0, ['Mountain', 'Forest']); res(s, 'Specialist resolved'); res(s, 'Lander trigger resolved'); many(s, 'Food'); many(s, 'Lander');
    use(s, pt, other, 0, [], [[/sacrifice/i, perms(s, 'Food'), 0], [/target/i, 'Opp', 0, true]]); s.show('Took activated'); each(s, 'next resolved', [], () => { lives(s); cntHands(s); }); const ld = perms(s, 'Lander')[0]; use(s, ld, other, 0, ['Forest', 'Mountain'], [[/target/i, 'Opp', 0]]); s.show('Lander activated');
    res(s, 'top resolved'); lives(s); res(s, 'next resolved', [[/search/i, 'Forest', 0]]); lands(s); many(s, 'Food'); lives(s); all(s);
  },
  'R7a-078'() {
    const s = new S('R7a-078', [{ battlefield: ['Lab Dragon', ...n(3, 'Swamp'), ...n(2, 'Mountain')], hand: ['Cavern of Souls', 'Bloodletter of Aclazotz', 'Lab Bolt'] }, { battlefield: n(2, 'Island'), hand: ['Lab No'] }], { turn: 8 });
    const cs = inz(s, 'Cavern of Souls', 'hand'), bl = inz(s, 'Bloodletter of Aclazotz', 'hand'); W(s, [[/type/i, 'Demon', 0]], () => landNow(s, cs)); ch(s, cs); cast(s, bl, 0, [...n(3, 'Swamp'), 'Cavern of Souls:B']); s.show('Bloodletter cast'); lands(s); cast(s, 'Lab No', 1, n(2, 'Island'), [[/target/i, 'Bloodletter of Aclazotz', 1]]); s.show('Lab No cast'); res(s, 'Lab No resolved'); zone(s, 'graveyard', 1); res(s, 'Bloodletter resolved'); ch(s, bl);
    att(s, ['Lab Dragon']); blk(s); dmg(s); goto_(s, 9, 'upkeep'); cast(s, 'Lab Bolt', 0, ['Mountain'], [[/target/i, 'Opp', 0]]); res(s, 'Bolt resolved'); lives(s);
  },
  'R7a-082'() {
    const s = new S('R7a-082', [{ battlefield: ['Wall of Frost', 'Lab Bear', ...n(6, 'Forest')], hand: ['Towering Titan'] }, { battlefield: ['Lab Ox', 'Lab Bear'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Dragon'] }], { turn: 8 });
    const wa = bf(s, 'Wall of Frost'), ti = inz(s, 'Towering Titan', 'hand'), ox = bf(s, 'Lab Ox', 1), ob = bf(s, 'Lab Bear', 1); cast(s, ti, 0, n(6, 'Forest')); res(s, 'Titan resolved'); ch(s, ti); goto_(s, 9, 'main1'); att(s, [ox], 0); blk(s, [[wa, ox]]); res(s, 'Wall trigger resolved'); dmg(s); ch(s, wa); ch(s, ox);
    goto_(s, 12, 'main1'); ch(s, ox); att(s, [ti]); blk(s, [[ob, ti]]); use(s, ti, other, 0, [], [[/sacrifice/i, wa, 0]]); s.show('Titan ability activated'); res(s, 'Titan ability resolved'); ch(s, ti); ch(s, bf(s, 'Lab Dragon', 2)); ch(s, bf(s, 'Lab Dragon', 3)); dmg(s, [[/divide|assign/i, { divide: [2, 7] }, 0]]); ch(s, ti);
    s.note('runner: a Forest of Opp is put on the battlefield tapped, as another permanent to see untap'); const rl = inz(s, 'Forest', 'library', 1); s.setup({ type: 'move', seat: 1, iids: [rl], to: 'battlefield' }); tapd(s, rl); goto_(s, 13, 'upkeep'); ch(s, ox); ch(s, rl); ch(s, ti); ch(s, bf(s, 'Lab Dragon', 2));
  },
  'R7a-086'() {
    const s = new S('R7a-086', [{ battlefield: ['Winding Constrictor', ...n(4, 'Forest')], hand: ['Jungle Hollow', 'Benevolent Hydra'] }, {}], { turn: 8 });
    const wc = bf(s, 'Winding Constrictor'), hy = inz(s, 'Benevolent Hydra', 'hand'), jh = inz(s, 'Jungle Hollow', 'hand'); landNow(s, jh); ch(s, jh); res(s, 'Hollow trigger resolved'); lives(s); costs(s, hy, 0, { x: 3 }); costs(s, hy, 0, { x: 2 }); lands(s); attempt(s, 'the tapped Hollow for the fifth mana', () => use(s, jh, mana, 0, []));
    cast(s, hy, 0, n(4, 'Forest'), [], { x: 2 }); res(s, 'Hydra resolved'); ch(s, hy); attempt(s, "Hydra's tap ability this turn", () => use(s, hy, other, 0, [], [[/target/i, wc, 0]])); goto_(s, 10, 'main1'); use(s, hy, other, 0, [], [[/target/i, wc, 0]]); s.show('Hydra ability activated'); ch(s, hy);
    res(s, 'Hydra ability resolved'); ch(s, hy); ch(s, wc); att(s, [wc]); blk(s); dmg(s);
  },
  'R7a-090'() {
    const s = new S('R7a-090', [{ battlefield: ['Absorbing Man and Titania', 'Lab Ox', ...n(4, 'Mountain')], hand: ['Blasphemous Act'] }, { battlefield: ['Lab Dragon'], hand: ['Towering Titan'] }, { battlefield: ['Lab Bear'] }], { turn: 9 });
    const ti = enter(s, 'Towering Titan', 1, { '+1/+1': 14 }), am = bf(s, 'Absorbing Man and Titania'), ba = inz(s, 'Blasphemous Act', 'hand'); ch(s, ti); att(s, [am], 2); blk(s); dmg(s); next(s, 'main2'); costs(s, ba); cast(s, ba, 0, n(4, 'Mountain')); lands(s); res(s, 'Act resolved'); ch(s, ti); zones(s, 'graveyard'); for (const k of [0, 1, 2]) all(s, k); lives(s);
  },
  'R7a-094'() {
    const s = new S('R7a-094', [{ battlefield: ['Yuna, Hope of Spira', 'Lair of the Hydra', 'Restless Vinestalk', ...n(5, 'Forest'), 'Island', 'Plains'] }, { battlefield: ['Lab Bear'] }], { turn: 8 });
    const yu = bf(s, 'Yuna, Hope of Spira'), la = bf(s, 'Lair of the Hydra'), rv = bf(s, 'Restless Vinestalk'), be = bf(s, 'Lab Bear', 1); use(s, rv, other, 0, [...n(3, 'Forest'), 'Island', 'Plains']); res(s, 'Vinestalk animated'); ch(s, rv); use(s, la, other, 0, n(2, 'Forest'), [], { x: 1 }); res(s, 'Lair animated'); ch(s, la); lands(s);
    att(s, [yu, rv, la], 1, [[/target/i, la, 0]]); ch(s, la); res(s, 'Vinestalk trigger resolved'); [yu, rv, la].forEach((i) => ch(s, i)); blk(s, [[be, yu]]); dmg(s, [[/divide|assign/i, { divide: [2, 1] }, 0]]); next(s, 'end'); goto_(s, 9, 'upkeep'); ch(s, la); ch(s, rv); lives(s);
  },
  'R7a-098'() {
    const s = new S('R7a-098', [{ battlefield: ['Gravecrawler', 'Warren Soultrader', ...n(4, 'Swamp')], hand: ['Toxic Deluge'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Ox'] }], { turn: 9 });
    const gc = bf(s, 'Gravecrawler'), ws = bf(s, 'Warren Soultrader'); cast(s, 'Toxic Deluge', 0, n(3, 'Swamp'), [], { x: 2 }); s.show('Deluge cast'); lives(s); res(s, 'Deluge resolved'); zones(s, 'graveyard'); ch(s, ws); ch(s, bf(s, 'Lab Ox', 2)); costs(s, gc); offered(s, gc); cast(s, gc, 0, ['Swamp'], [], {}, 'graveyard'); res(s, 'Gravecrawler resolved'); ch(s, gc);
    use(s, ws, other, 0, [], [[/sacrifice/i, gc, 0]]); s.show('Soultrader activated'); lives(s); res(s, 'Soultrader ability resolved'); many(s, 'Treasure'); cast(s, gc, 0, ['Treasure:B'], [], {}, 'graveyard'); res(s, 'Gravecrawler resolved again'); ch(s, gc); lives(s); lands(s); many(s, 'Treasure'); goto_(s, 10, 'upkeep'); ch(s, ws);
  },
  'R7a-102'() {
    const s = new S('R7a-102', [{ command: ['Goro-Goro and Satoru'], battlefield: [...n(2, 'Mountain'), ...n(2, 'Island'), ...n(2, 'Swamp')], hand: ['Loyal Apprentice', 'Ingenious Infiltrator'] }, {}], { turn: 8 });
    cmd(s); const la = inz(s, 'Loyal Apprentice', 'hand'), inf = inz(s, 'Ingenious Infiltrator', 'hand'); cast(s, la, 0, n(2, 'Mountain')); res(s, 'Apprentice resolved'); next(s, 'beginning_of_combat'); s.show('beginning of combat'); res(s, 'lieutenant trigger resolved'); const th = perms(s, 'Thopter')[0]; ch(s, th); att(s, [la, th]); blk(s);
    use(s, inf, kw('ninjutsu'), 0, ['Island', 'Swamp'], [[/unblocked|return/i, la, 0]], { zone: 'hand' }); s.show('ninjutsu activated'); zone(s, 'hand'); res(s, 'ninjutsu resolved'); ch(s, inf); combat(s); cntHands(s); dmg(s); each(s, 'trigger resolved', [], () => cntHands(s)); all(s);
  },
  'R7a-106'() {
    const s = new S('R7a-106', [{ battlefield: ['Scourge of Valkas', 'Dragonlord Dromoka', 'Call the Spirit Dragons', ...n(5, 'Mountain'), ...n(2, 'Forest')], hand: ['Savage Ventmaw'] }, { battlefield: ['Lab Ox', ...n(4, 'Swamp')], hand: ['Lab Wrath'] }], { turn: 8 });
    const sc = bf(s, 'Scourge of Valkas'), dd = bf(s, 'Dragonlord Dromoka'), ve = inz(s, 'Savage Ventmaw', 'hand'); begin(s, 8, 'upkeep'); s.show('your upkeep'); res(s, 'upkeep trigger resolved', [[/Dragon/i, (q) => (q.among ? [q.among[0]] : q.kind === 'may' ? true : 0), 0, true]]); ch(s, dd); ch(s, sc); next(s, 'main1');
    cast(s, ve, 0, [...n(4, 'Mountain'), ...n(2, 'Forest')]); res(s, 'Ventmaw resolved', [[/target/i, 'Opp', 0]]); res(s, 'Scourge trigger resolved'); lives(s); use(s, sc, other, 0, ['Mountain']); res(s, 'pump resolved'); ch(s, sc); att(s, [sc, dd]); blk(s); dmg(s);
    goto_(s, 9, 'main1'); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); [sc, dd, ve].forEach((i) => ch(s, i)); res(s, 'Wrath resolved'); all(s); all(s, 1); zones(s, 'graveyard');
  },
  'R7a-110'() {
    const s = new S('R7a-110', [{ battlefield: ['Lab Ox', ...n(3, 'Island'), ...n(3, 'Plains')], hand: ['Kitesail Larcenist', 'Guardian of Faith'] }, { battlefield: ['Lab Dragon', ...n(4, 'Swamp')], hand: ['Lab Wrath'] }], { turn: 8 });
    const la = inz(s, 'Kitesail Larcenist', 'hand'), ox = bf(s, 'Lab Ox'), ld = bf(s, 'Lab Dragon', 1); cast(s, la, 0, n(3, 'Island')); res(s, 'Larcenist resolved', [[/Larcenist/, (q) => (q.among?.includes(ld) ? [ld] : q.kind === 'may' ? false : []), 0, true]]); res(s, 'Larcenist trigger resolved', [[/Larcenist/, (q) => (q.among?.includes(ld) ? [ld] : q.kind === 'may' ? false : []), 0, true]]); ch(s, ld); abs(s, ld);
    goto_(s, 9, 'main1'); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); cast(s, 'Guardian of Faith', 0, n(3, 'Plains')); res(s, 'Guardian resolved', [[/target/i, [la, ox], 0]]); res(s, 'Guardian trigger resolved'); s.note(`Larcenist is in ${s.zoneOf(la)}, Lab Ox in ${s.zoneOf(ox)}`); ch(s, ld); res(s, 'Wrath resolved'); zones(s, 'graveyard');
    goto_(s, 10, 'upkeep'); s.show('your upkeep'); ch(s, la); ch(s, ox); next(s, 'beginning_of_combat'); att(s, [la, ox]);
  },
  'R7a-114'() {
    const s = new S('R7a-114', [{ battlefield: ['Sneak Attack', 'Lab Ox', ...n(2, 'Mountain'), ...n(4, 'Forest')], hand: ['Klothys, God of Destiny', 'Return of the Wildspeaker'] }, { graveyard: ['Lab Bear'] }, {}], { turn: 9 });
    const kl = inz(s, 'Klothys, God of Destiny', 'hand'), be = inz(s, 'Lab Bear', 'graveyard', 1); begin(s, 9, 'upkeep'); use(s, bf(s, 'Sneak Attack'), other, 0, ['Mountain']); res(s, 'Sneak Attack resolved', [[/battlefield|hand/i, kl, 0]]); ch(s, kl); goto_(s, 9, 'main1', [[/target/i, be, 0]]); s.show('first main phase'); res(s, 'Klothys trigger resolved', [[/target/i, be, 0]]); zones(s, 'exile'); lives(s);
    cntHands(s); cast(s, 'Return of the Wildspeaker', 0, ['Mountain', ...n(4, 'Forest')], [[/choose/i, /draw/i, 0]]); s.show('Wildspeaker cast'); lands(s); res(s, 'Wildspeaker resolved'); cntHands(s); next(s, 'end'); s.show('end step'); res(s, 'delayed trigger resolved'); zone(s, 'graveyard'); ch(s, kl);
  },
  'R7a-118'() {
    const s = new S('R7a-118', [{ battlefield: ['Toph, the First Metalbender', 'Liquimetal Torque', 'Lab Ox', ...n(3, 'Forest')], hand: ['Earthbender Ascension'], library: ['Lab Relic', 'Forest'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const lt = bf(s, 'Liquimetal Torque'), ox = bf(s, 'Lab Ox'), ea = inz(s, 'Earthbender Ascension', 'hand'), to = bf(s, 'Toph, the First Metalbender'); ch(s, lt); use(s, lt, other, 0, [], [[/target/i, ox, 0]]); res(s, 'Torque ability resolved'); ch(s, ox); s.show('is anything on the stack?');
    cast(s, ea, 0, n(3, 'Forest')); attempt(s, 'the earthbend trigger with Toph as its target', () => { res(s, 'Ascension resolving', [[/target/i, (q) => { s.note(`runner: Toph is ${q.among?.includes(to) ? '' : 'not '}among what is offered`); return [to]; }, 0]]); return true; });
    res(s, 'Ascension resolved', [[/target/i, lt, 0]]); s.show('Ascension trigger'); res(s, 'Ascension trigger resolved', [[/search/i, 'Forest', 0]]); ch(s, lt); lands(s); ch(s, ea); each(s, 'landfall resolved'); ch(s, ea);
    next(s, 'end', [[/target/i, lt, 0]]); s.show('end step'); res(s, 'Toph trigger resolved', [[/target/i, lt, 0]]); ch(s, lt); goto_(s, 9, 'main1'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, lt, 1]]); res(s, 'Kill resolved'); s.show('return triggers'); each(s, 'next resolved', [], () => { ch(s, lt); ch(s, ea); });
  },
  'R7a-122'() {
    const s = new S('R7a-122', [{ command: ['Voja, Jaws of the Conclave'], battlefield: ['Parallel Lives', "Mirari's Wake", 'Lab Elf', 'Wood Elves', ...n(2, 'Forest')], hand: ['Elvish Promenade'] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const vo = cmd(s), ox = bf(s, 'Lab Ox', 1), f = perms(s, 'Forest'); ch(s, vo); for (const i of f) { use(s, i, mana, 0, []); s.show('Forest tapped'); float(s); } cast(s, 'Elvish Promenade', 0, []); float(s); res(s, 'Promenade resolved'); many(s, 'Elf Warrior');
    cntHands(s); att(s, [vo]); each(s, 'attack trigger resolved'); all(s); cntHands(s); blk(s, [[ox, vo]]); dmg(s, [[/divide|assign/i, { divide: [3, 9] }, 0]]); people(s); ch(s, vo);
  },
  'R7a-126'() {
    const s = new S('R7a-126', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ["Garruk's Uprising", ...n(2, 'Swamp'), ...n(2, 'Forest')] }, { battlefield: ['Lab Bear', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], { turn: 8 });
    const sk = cmd(s, 0, { '+1/+1': 3 }), be = bf(s, 'Lab Bear', 1); ch(s, sk); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, sk, 1]]); res(s, 'Kill resolved', [[/command/i, true, 0]]); zone(s, 'command'); zone(s, 'graveyard'); costs(s, sk); cast(s, sk, 0, [...n(2, 'Swamp'), ...n(2, 'Forest')]); lands(s); res(s, 'Skullbriar resolved'); ch(s, sk);
    cntHands(s); res(s, 'Uprising trigger resolved'); cntHands(s); att(s, [sk]); blk(s, [[be, sk]]); dmg(s, [[/divide|assign/i, { divide: [2, 2] }, 0]]); people(s); res(s, 'Skullbriar trigger resolved'); ch(s, sk); zone(s, 'graveyard', 1);
  },
  'R7a-130'() {
    const s = new S('R7a-130', [{ command: ['Vihaan, Goldwaker'], battlefield: n(4, 'Plains'), hand: ['Exalted Sunborn', 'Staff of the Storyteller', 'Plains'] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const es = inz(s, 'Exalted Sunborn', 'hand'), st = inz(s, 'Staff of the Storyteller', 'hand'), ox = bf(s, 'Lab Ox', 1); costs(s, es, 0, { alt: 'warp' }); cast(s, es, 0, n(2, 'Plains'), [], { alt: 'warp' }); res(s, 'Sunborn resolved'); ch(s, es); cast(s, st, 0, n(2, 'Plains')); lands(s); res(s, 'Staff resolved'); each(s, 'trigger resolved'); many(s, 'Spirit'); ch(s, st);
    next(s, 'beginning_of_combat'); tryAtt(s, 'Sunborn attacks on turn A', [[es, 1]]); next(s, 'end'); s.show('end step'); res(s, 'warp trigger resolved'); zone(s, 'exile'); many(s, 'Spirit'); offered(s, es); attempt(s, 'Sunborn from exile the same turn (its timing is refused too)', () => cast(s, es, 0, 'self', [], {}, 'exile'));
    goto_(s, 10, 'main1'); landNow(s, inz(s, 'Plains', 'hand')); costs(s, es); attempt(s, 'Sunborn from exile for its warp cost', () => cast(s, es, 0, n(2, 'Plains'), [], { alt: 'warp' }, 'exile')); cast(s, es, 0, n(5, 'Plains'), [], {}, 'exile'); lands(s); res(s, 'Sunborn resolved'); const sp = perms(s, 'Spirit'); att(s, sp); tryBlk(s, 'Lab Ox blocks a Spirit', [[ox, sp[0]]]); blk(s); dmg(s);
    next(s, 'end'); s.show('end step of turn B'); goto_(s, 11, 'main1'); ch(s, es); att(s, [ox], 0); blk(s, [[es, ox]]); dmg(s); ch(s, es); zone(s, 'graveyard', 1);
  },
  'R7a-134'() {
    const s = new S('R7a-134', [{ battlefield: ['Rampaging Baloths', 'Embodiment of Insight', ...n(4, 'Forest')], hand: ['Earthbender Ascension', 'Forest'], library: ['Lab Relic', 'Forest'] }, {}], { turn: 8 });
    const [A, ...r] = perms(s, 'Forest'), C = inz(s, 'Forest', 'hand'), ea = inz(s, 'Earthbender Ascension', 'hand'), emb = (t) => [/Embodiment/, (q) => (q.kind === 'may' ? true : q.among?.includes(t) ? [t] : 0), 0, true]; cast(s, ea, 0, r); lands(s); res(s, 'Ascension resolved', [[/target/i, A, 0]]);
    W(s, [emb(A)], () => { res(s, 'Ascension trigger resolved', [[/search/i, 'Forest', 0]]); ch(s, A); lands(s); s.show('landfall triggers'); each(s, 'landfall resolved'); }); ch(s, A); ch(s, ea); many(s, 'Beast');
    W(s, [emb(C)], () => { landNow(s, C, 'plays Forest C'); s.show('landfall triggers'); each(s, 'landfall resolved'); }); ch(s, C); ch(s, ea); many(s, 'Beast'); att(s, [A, C]); ch(s, A); ch(s, C); blk(s); dmg(s); goto_(s, 9, 'upkeep'); ch(s, A); ch(s, C);
  },
  'R7a-138'() {
    const s = new S('R7a-138', [{ battlefield: ['Soltari Foot Soldier', 'Aurelia, the Law Above', 'Lab Ox', 'Lab Bear', 'Lab Elf'] }, { battlefield: ['Lab Dragon'] }, {}, {}], { turn: 8 });
    const [sf, au, ox, be, el] = ['Soltari Foot Soldier', 'Aurelia, the Law Above', 'Lab Ox', 'Lab Bear', 'Lab Elf'].map((x) => bf(s, x)); cntHands(s); att(s, [[sf, 1], [au, 2], [ox, 3], [be, 3], [el, 3]]); each(s, 'attack trigger resolved'); cntHands(s); lives(s); tryBlk(s, 'Lab Dragon blocks the Foot Soldier', [[bf(s, 'Lab Dragon', 1), sf]]); blk(s); dmg(s); all(s);
  },
  'R7a-142'() {
    const s = new S('R7a-142', [{ command: ['Kolodin, Triumph Caster'], battlefield: ['Salvation Engine', ...n(4, 'Mountain')], hand: ['Thunderhawk Gunship', 'Start Your Engines'], graveyard: ["Smuggler's Copter"] }, { battlefield: ['Lab Ox'] }], { turn: 6 });
    const tg = byHand(s, 'Thunderhawk Gunship'); resAll(s, 'before the play, on your turn before: the Gunship and its two tokens'); goto_(s, 8, 'main1'); s.note('runner: here the described position begins (one more card was drawn)'); const se = bf(s, 'Salvation Engine'), co = inz(s, "Smuggler's Copter", 'graveyard'), tk = s.t.players[0].zones.battlefield.filter((i) => s.t.cards[i].isToken);
    cast(s, 'Start Your Engines', 0, n(4, 'Mountain')); res(s, 'Start Your Engines resolved'); all(s); att(s, [tg, se, ...tk], 1, [[/target/i, co, 0]]); s.show('attack triggers'); each(s, 'attack trigger resolved'); all(s); tryBlk(s, 'Lab Ox blocks a token', [[bf(s, 'Lab Ox', 1), tk[0]]]); blk(s); dmg(s); all(s);
  },
  'R7a-146'() {
    const s = new S('R7a-146', [{ command: ['Captain Kirk, Boldly Going'], battlefield: ['Janice Rand, Essential Aide', 'Starship Enterprise'], library: ['Lab Bear', 'Island', 'Lab Relic', 'Forest'] }, {}, {}, {}], { turn: 8 });
    const ki = cmd(s), en = bf(s, 'Starship Enterprise'); counters(s, en, 'charge', 12); ch(s, en); ch(s, ki); order(s, /^Captain Kirk/, /^Janice/); att(s, [ki]); res(s, "Janice's trigger resolved"); ch(s, ki); lands(s); lib(s); s.show('stack now'); res(s, "Enterprise's trigger resolved"); ch(s, en); combat(s);
    res(s, "Kirk's trigger resolved", [[/search|Forest|land/i, 'Forest', 0]]); zone(s, 'hand'); lands(s); lib(s); blk(s); dmg(s); people(s); ch(s, ki); next(s, 'main2'); landNow(s, inz(s, 'Forest', 'hand')); s.show('Forest played'); each(s, "Enterprise's trigger resolved"); ch(s, en);
  },
  'R7a-150'() {
    const s = new S('R7a-150', [{ command: ['Kaalia of the Vast'], battlefield: ['Lightning Greaves', 'Mountain', 'Plains', ...n(2, 'Swamp')], hand: ['Blast-Furnace Hellkite'] }, { battlefield: ['Mountain', ...n(2, 'Swamp')], hand: ['Lab Bolt', 'Lab Kill'] }], { turn: 8 });
    const ka = s.t.players[0].zones.command[0], gr = bf(s, 'Lightning Greaves'), hk = inz(s, 'Blast-Furnace Hellkite', 'hand'); cast(s, ka, 0, ['Mountain', 'Plains', ...n(2, 'Swamp')]); res(s, 'Kaalia resolved'); use(s, gr, kw('equip'), 0, [], [[/target|equip/i, ka, 0]]); s.show('equip activated'); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, ka, 1]]); res(s, 'Bolt resolved'); ch(s, ka); res(s, 'equip resolved'); ch(s, ka);
    attempt(s, 'Opp casts Lab Kill on Kaalia', () => cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, (q) => [ka], 1]])); attempt(s, 'a second equip on Kaalia', () => use(s, gr, kw('equip'), 0, [], [[/target|equip/i, (q) => [ka], 0]])); att(s, [ka]); res(s, 'Kaalia trigger resolved', [[/put|hand|battlefield/i, hk, 0]]); ch(s, hk); ch(s, ka); combat(s); blk(s); dmg(s); dmg(s); people(s);
  },
  'R7a-154'() {
    const s = new S('R7a-154', [{ battlefield: ['Beledros Witherbloom', 'Savage Ventmaw', ...n(3, 'Mountain'), ...n(3, 'Forest'), 'Plains', 'Swamp'], hand: ['Utvara Hellkite', 'Dragonlord Dromoka'] }, {}], { turn: 8 });
    const bw = bf(s, 'Beledros Witherbloom'), ve = bf(s, 'Savage Ventmaw'), uh = inz(s, 'Utvara Hellkite', 'hand'), dd = inz(s, 'Dragonlord Dromoka', 'hand'); begin(s, 8, 'upkeep'); res(s, "Beledros's trigger resolved"); many(s, 'Pest'); next(s, 'main1'); cast(s, uh, 0, [...n(3, 'Mountain'), ...n(3, 'Forest'), 'Plains', 'Swamp']); lands(s); res(s, 'Utvara resolved');
    use(s, bw, other, 0, []); s.show('10 life paid'); lives(s); lands(s); res(s, "Beledros's ability resolved"); lands(s); att(s, [ve]); each(s, 'attack trigger resolved', [], () => float(s)); many(s, 'Dragon'); blk(s); dmg(s); next(s, 'main2'); float(s); costs(s, dd); cast(s, dd, 0, ['Plains']); s.show('Dromoka cast'); float(s); lands(s); res(s, 'Dromoka resolved');
    attempt(s, "Beledros's ability a second time", () => use(s, bw, other, 0, [])); goto_(s, 9, 'upkeep'); s.show("Opp's upkeep"); res(s, "Beledros's trigger resolved"); many(s, 'Pest'); lives(s);
  },
  'R7a-158'() {
    const s = new S('R7a-158', [{ battlefield: n(11, 'Forest'), hand: ['Famished Worldsire', 'Entish Restoration'], library: [...n(5, 'Forest'), ...n(7, 'Lab Bear')] }, {}], { turn: 8 });
    trimLib(s, 0, 12); const f = perms(s, 'Forest'), fw = inz(s, 'Famished Worldsire', 'hand'); lib(s, 0, 12); cast(s, fw, 0, f.slice(0, 8)); s.show('Worldsire cast'); res(s, 'Worldsire resolved', [[/devour|sacrifice/i, f.slice(0, 3), 0]]); ch(s, fw); lands(s); s.show('enter trigger');
    cast(s, 'Entish Restoration', 0, f.slice(8)); lands(s); res(s, 'Entish resolved', [[/sacrifice/i, f[3], 0], [/search/i, n(3, 'Forest'), 0]]); lands(s); s.note(`library: ${s.t.players[0].zones.library.length} cards`);
    res(s, "Worldsire's trigger resolved", [[/Worldsire/, (q) => { const got = (q.among ?? q.cards ?? []).filter((i) => s.name(i) === 'Forest'); s.note(`runner: every land seen is chosen (${q.kind}, ${got.length})`); return q.kind === 'dig' ? { top: got, away: q.cards.filter((i) => !got.includes(i)) } : got; }, 0]]); lands(s); s.note(`Forests: ${perms(s, 'Forest').length}`); lib(s, 0, 12);
  },
  'R7a-162'() {
    const s = new S('R7a-162', [{ battlefield: ['Neheb, the Eternal', 'Lab Dragon', 'Zookeeper Mechan', ...n(8, 'Mountain')], hand: ['Lab Bolt', 'Loyal Apprentice'] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const ne = bf(s, 'Neheb, the Eternal'), ld = bf(s, 'Lab Dragon'), zm = bf(s, 'Zookeeper Mechan'), ox = bf(s, 'Lab Ox', 1); use(s, zm, other, 0, n(7, 'Mountain'), [[/target/i, ne, 0]]); res(s, 'Mechan ability resolved'); ch(s, ne); lands(s); att(s, [ne, ld]); blk(s, [[ox, ne]]); res(s, 'afflict resolved'); lives(s);
    attempt(s, "Mechan's ability in combat (cost taken as paid by hand)", () => use(s, zm, other, 0, 'self', [[/target/i, ne, 0]])); dmg(s); next(s, 'main2'); s.show('postcombat main'); cast(s, 'Lab Bolt', 0, ['Mountain'], [[/target/i, 'Opp', 0]]); s.show('Bolt in response'); res(s, 'Bolt resolved'); lives(s); res(s, "Neheb's trigger resolved"); float(s);
    use(s, zm, other, 0, [], [[/target/i, ne, 0]]); float(s); res(s, 'Mechan ability resolved'); ch(s, ne); cast(s, 'Loyal Apprentice', 0, []); float(s); res(s, 'Apprentice resolved'); lands(s); all(s);
  },
  'R7a-166'() {
    const s = new S('R7a-166', [{ battlefield: ["Saryth, the Viper's Fang", 'Toski, Bearer of Secrets', 'Sakura-Tribe Elder', 'Forest'], library: ['Lab Relic', 'Forest'] }, { battlefield: ['Lab Ox', ...n(2, 'Plains')], hand: ['Lab Exile'] }], { turn: 8 });
    const sa = bf(s, "Saryth, the Viper's Fang"), to = bf(s, 'Toski, Bearer of Secrets'), el = bf(s, 'Sakura-Tribe Elder'), ox = bf(s, 'Lab Ox', 1); ch(s, el); attempt(s, 'Lab Exile on the Elder in the main phase', () => cast(s, 'Lab Exile', 1, n(2, 'Plains'), [[/target/i, (q) => [el], 1]])); next(s, 'beginning_of_combat'); tryAtt(s, 'the Elder attacks, Toski stays home', [[el, 1]]);
    att(s, [to, el]); ch(s, to); ch(s, el); blk(s, [[ox, to]]); cast(s, 'Lab Exile', 1, n(2, 'Plains'), [[/target/i, el, 1]]); s.show('Exile cast'); use(s, sa, other, 0, ['Forest'], [[/target/i, el, 0]]); res(s, "Saryth's ability resolved"); ch(s, el); res(s, 'Exile resolved'); ch(s, el); zone(s, 'graveyard', 1); combat(s);
    cntHands(s); dmg(s); ch(s, to); ch(s, ox); each(s, 'trigger resolved'); cntHands(s); next(s, 'main2'); use(s, el, other, 0, []); res(s, "Elder's ability resolved", [[/search/i, 'Forest', 0]]); lands(s);
  },
  'R7a-170'() {
    const s = new S('R7a-170', [{ command: ['Vihaan, Goldwaker'], battlefield: ['Pitiless Plunderer', 'Lab Elf', 'Mountain'], hand: ['Untimely Malfunction'] }, { battlefield: ['Lab Ox', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], { turn: 8 });
    const pl = bf(s, 'Pitiless Plunderer'), el = bf(s, 'Lab Elf'), ox = bf(s, 'Lab Ox', 1); att(s, [el]); blk(s, [[ox, el]]); dmg(s); res(s, 'Plunderer trigger resolved'); many(s, 'Treasure'); next(s, 'main2'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, pl, 1]]);
    cast(s, 'Untimely Malfunction', 0, ['Mountain', 'Treasure:R'], [[/choose (one|1)/i, /change the target/i, 0], [/target/i, 'Lab Kill', 0]]); s.show('Malfunction cast'); many(s, 'Treasure'); res(s, 'Malfunction resolved', [[/target|change/i, ox, 0]]); s.show('Lab Kill now'); res(s, 'Kill resolved'); ch(s, ox); ch(s, pl); zones(s, 'graveyard'); s.show('is anything on the stack?'); many(s, 'Treasure');
  },
  'R7a-174'() {
    const s = new S('R7a-174', [{ battlefield: ['Displacer Kitten', 'Reflector Mage', 'Lab Elf', ...n(4, 'Island')], hand: ['Wave Goodbye'] }, { battlefield: ['Lab Ox', 'Lab Dragon', 'Lab Bear', ...n(3, 'Plains'), ...n(2, 'Forest')] }], { turn: 8 });
    const rm = bf(s, 'Reflector Mage'), el = bf(s, 'Lab Elf'), ox = bf(s, 'Lab Ox', 1), ld = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 1); counters(s, el, '+1/+1', 1); counters(s, ox, '+1/+1', 1, 1); counters(s, ld, '+1/+1', 1, 1); cast(s, 'Wave Goodbye', 0, n(4, 'Island'), [[/target/i, rm, 0]]); s.show('Kitten trigger');
    res(s, 'Kitten trigger resolved', [[/target/i, ox, 0]]); ch(s, rm); s.show('Mage trigger'); res(s, 'Mage trigger resolved'); zone(s, 'hand', 1); s.show('Wave Goodbye still on the stack'); res(s, 'Wave Goodbye resolved'); zones(s, 'hand'); all(s); all(s, 1); goto_(s, 9, 'main1'); attempt(s, 'Opp casts Lab Ox', () => cast(s, ox, 1, n(3, 'Plains'))); cast(s, be, 1, n(2, 'Forest')); res(s, 'Bear resolved'); ch(s, be);
  },
  'R7a-178'() {
    const s = new S('R7a-178', [{ battlefield: [...n(2, 'Forest'), ...n(3, 'Plains')], hand: ['Buried in the Garden', 'Journey to Nowhere'] }, { battlefield: ['Lab Ox', 'Lab Dragon', ...n(2, 'Forest')], hand: ['Ainok Survivalist'] }], { turn: 7 });
    const [f1, f2] = perms(s, 'Forest'), ox = bf(s, 'Lab Ox', 1), ld = bf(s, 'Lab Dragon', 1), as = inz(s, 'Ainok Survivalist', 'hand', 1), jo = inz(s, 'Journey to Nowhere', 'hand'), bg = inz(s, 'Buried in the Garden', 'hand'); startAt(s, 7, 1, 'main1'); s.note('runner: before the play, on the turn of Opp: Ainok Survivalist is cast face down, its {3} taken as paid by hand'); cast(s, as, 1, 'self', [], { faceDown: 'megamorph' }); res(s, 'face-down creature resolved');
    goto_(s, 8, 'main1'); s.note('runner: here the described position begins (one more card was drawn)'); cast(s, bg, 0, [f1, ...n(3, 'Plains')], [[/enchant|target/i, f2, 0]]); res(s, 'Garden resolved', [[/target/i, ox, 0]]); res(s, 'Garden trigger resolved'); zones(s, 'exile'); ch(s, bg);
    use(s, f2, mana, 0, [], [[/colou?r|mana/i, (q) => { s.note(`runner: the additional mana is white (asked: ${q.kind} ${JSON.stringify(q.options ?? q.parts ?? '')})`); return q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /W|white/.test(o))) : q.kind === 'divide' ? { divide: q.parts.map((p) => (/W/.test(JSON.stringify(p)) ? q.total : 0)) } : 0; }, 0, true]]); float(s); lands(s);
    cast(s, jo, 0, []); float(s); res(s, 'Journey resolved', [[/target/i, ld, 0]]); s.show('Journey trigger'); prio(s, 1); W(s, [[/target/i, jo, 1]], () => faceUp(s, as, 1, n(2, 'Forest'))); ch(s, as); s.show('Ainok trigger'); res(s, 'Ainok trigger resolved'); zone(s, 'graveyard'); s.show('leave trigger'); res(s, 'next resolved'); ch(s, ld); res(s, 'next resolved'); ch(s, ld); zones(s, 'exile'); all(s); all(s, 1);
  },
  'R7a-182'() {
    const s = new S('R7a-182', [{ command: ['Tannuk, Steadfast Second'], battlefield: ['Passionate Archaeologist', ...n(5, 'Mountain')], hand: ['Ilharg, the Raze-Boar', 'Lab Dragon'] }, {}], { turn: 8 });
    const ta = cmd(s), il = inz(s, 'Ilharg, the Raze-Boar', 'hand'), ld = inz(s, 'Lab Dragon', 'hand'); ch(s, ta); costs(s, il); costs(s, il, 0, { alt: 'warp' }); cast(s, il, 0, n(3, 'Mountain'), [], { alt: 'warp' }); s.show('Ilharg cast'); lands(s); res(s, 'Ilharg resolved'); ch(s, il); att(s, [il]); res(s, 'attack trigger resolved', [[/put|hand|battlefield/i, ld, 0]]); ch(s, ld); combat(s); blk(s); dmg(s);
    s.will(/third from the top/i, false, 0, true); next(s, 'end'); s.show('end step'); res(s, 'first delayed trigger resolved'); zone(s, 'hand'); zone(s, 'exile'); each(s, 'next resolved'); zone(s, 'hand'); zone(s, 'exile'); attempt(s, 'Ilharg from exile the same turn (its timing is refused too)', () => cast(s, il, 0, 'self', [], {}, 'exile')); offered(s, il);
    goto_(s, 10, 'main1'); costs(s, il); lands(s); cast(s, il, 0, n(5, 'Mountain'), [[/target/i, 'Opp', 0]], {}, 'exile'); s.show('Ilharg cast from exile'); lands(s); res(s, 'top resolved'); lives(s); s.show('Ilharg still on the stack?'); res(s, 'Ilharg resolved'); ch(s, il);
  },
  'R7a-186'() {
    const s = new S('R7a-186', [{ command: ['Yarus, Roar of the Old Gods'], battlefield: ['Yedora, Grave Gardener', ...n(6, 'Mountain')], hand: ['Akroma, Angel of Fury'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'], library: ['Lab Exile'] }, {}, {}], { turn: 8 });
    const ak = inz(s, 'Akroma, Angel of Fury', 'hand'); s.note('runner: before the play, on your turn: Akroma is cast face down, its {3} taken as paid by hand'); cast(s, ak, 0, 'self', [], { faceDown: 'morph' }); res(s, 'face-down creature resolved'); goto_(s, 9, 'main1'); ch(s, ak); seenBy(s, ak, 1);
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, ak, 1]]); res(s, 'Kill resolved'); zone(s, 'graveyard'); seenBy(s, ak, 1); s.show('Yedora trigger'); res(s, 'Yedora trigger resolved', [[/return|battlefield/i, true, 0]]); ch(s, ak); abs(s, ak); seenBy(s, ak, 0); seenBy(s, ak, 1); lands(s);
    attempt(s, 'the face-down Forest for mana', () => { const ok = use(s, ak, mana, 0, []); float(s); return ok; }); s.note('runner: a Lab Exile was on top of the library of Opp, for the try'); attempt(s, 'Opp casts Lab Exile on the face-down Forest (cost taken as paid by hand)', () => cast(s, 'Lab Exile', 1, 'self', [[/target/i, (q) => [ak], 1]]));
    goto_(s, 12, 'main1'); prio(s, 0); faceUp(s, ak, 0, n(6, 'Mountain')); s.show('turned up'); lands(s); ch(s, ak); who(s); att(s, [ak], 2); blk(s); dmg(s);
  },
  'R7a-190'() {
    const s = new S('R7a-190', [{ battlefield: ['Bristly Bill, Spine Sower', ...n(11, 'Forest')], hand: ['Lumra, Bellow of the Woods'], graveyard: ['Forest', 'Jungle Hollow'], library: ['Forest', 'Lab Bear', 'Secret Tunnel', 'Lab Ox'] }, {}], { turn: 8 });
    const bi = bf(s, 'Bristly Bill, Spine Sower'), lu = inz(s, 'Lumra, Bellow of the Woods', 'hand'); let k = 0; cast(s, lu, 0, n(6, 'Forest')); res(s, 'Lumra resolved'); ch(s, lu);
    W(s, [[/Bristly Bill/, () => { k++; return [k <= 3 ? lu : bi]; }, 0, true]], () => { res(s, "Lumra's trigger resolved"); zone(s, 'graveyard'); lands(s); ch(s, lu); s.show('triggers'); each(s, 'trigger resolved'); }); ch(s, lu); ch(s, bi); lives(s);
    use(s, bi, other, 0, n(5, 'Forest')); res(s, "Bill's ability resolved"); ch(s, lu); ch(s, bi); lives(s); attempt(s, 'a land from hand (put there by hand for the try)', () => { const f = s.t.players[0].zones.library.find((i) => s.name(i) === 'Forest'); s.setup({ type: 'move', seat: 0, iids: [f], to: 'hand' }); return landNow(s, f); });
  },
  'R7a-194'() {
    const s = new S('R7a-194', [{ battlefield: ['Lab Dragon', ...n(5, 'Swamp')], hand: ['Living Death'], graveyard: ['Dragonlord Dromoka', 'Scourge of Valkas'] }, { battlefield: ['Lab Ox'], graveyard: ['Wood Elves'], library: ['Lab Relic', 'Forest'] }, { battlefield: ['Lab Bear', 'Island', 'Mountain'], hand: ['Lab Bolt'], graveyard: ['Siren Stormtamer'] }], { turn: 9 });
    const st = inz(s, 'Siren Stormtamer', 'graveyard', 2); let k = 0; cast(s, 'Living Death', 0, n(5, 'Swamp')); res(s, 'Living Death resolved', [[/Scourge/, () => { k++; return s.t.players[k === 1 ? 1 : 2].name && [k === 1 ? 'p1' : 'p2']; }, 0, true]]); zones(s, 'graveyard'); zones(s, 'exile'); s.show('triggers'); for (const i of [0, 1, 2]) all(s, i);
    res(s, 'Wood Elves trigger resolved', [[/search|Forest/i, 'Forest', 1]]); lands(s, 1); s.note(`stack, bottom first: ${s.snap.stack.items.map((i) => `${i.source.name} ${JSON.stringify(i.targets ?? '')}`).join(' || ')}`); attempt(s, 'Cara casts Lab Bolt at You', () => cast(s, 'Lab Bolt', 2, ['Mountain'], [[/target/i, 'You', 2]]));
    use(s, st, other, 2, ['Island'], [[/target/i, (q) => { const top = s.snap.stack.items.at(-1)?.id; s.note(`runner: offered ${JSON.stringify(q.among)}; the top trigger is ${top}`); return [q.among.find((i) => i.includes(top)) ?? top]; }, 2]]); s.show('Stormtamer activated'); each(s, 'next resolved', [], () => lives(s));
  },
  'R7a-198'() {
    const s = new S('R7a-198', [{ command: ['Goro-Goro and Satoru'], battlefield: ['Siren Stormtamer', ...n(4, 'Swamp'), ...n(2, 'Island')], hand: ["Nashi, Moon Sage's Scion"], library: ['Lab Bear'] }, { library: ['Lab Dragon'] }, { library: ['Eternal Witness'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'], library: ['Forest'] }], { turn: 8 });
    const st = bf(s, 'Siren Stormtamer'), na = inz(s, "Nashi, Moon Sage's Scion", 'hand'), ew = s.t.players[2].zones.library[0], fo = s.t.players[3].zones.library[0]; att(s, [st]); blk(s); use(s, na, kw('ninjutsu'), 0, n(4, 'Swamp'), [[/unblocked|return/i, st, 0]], { zone: 'hand' }); res(s, 'ninjutsu resolved'); ch(s, na); combat(s); dmg(s); res(s, "Nashi's trigger resolved"); zones(s, 'exile');
    next(s, 'main2'); cast(s, st, 0, ['Island']); res(s, 'Stormtamer resolved'); cast(s, 'Lab Kill', 3, n(2, 'Swamp'), [[/target/i, na, 3]]); use(s, st, other, 0, ['Island'], [[/target/i, 'Lab Kill', 0]]); s.show('Stormtamer activated'); res(s, 'Stormtamer ability resolved'); if (s.snap.stack.items.length) resAll(s); ch(s, na); zones(s, 'graveyard');
    costs(s, ew); offered(s, ew); cast(s, ew, 0, []); s.show('Witness cast'); lives(s); res(s, 'Witness resolved', [[/target/i, st, 0]]); ch(s, ew); res(s, 'Witness trigger resolved', [[/return|graveyard/i, true, 0]]); zone(s, 'hand'); attempt(s, "Dani's Forest from exile", () => landNow(s, fo)); zones(s, 'exile');
  },
  'R7a-202'() {
    const s = new S('R7a-202', [{ battlefield: ['Mechanized Warfare', 'Bitterbloom Bearer', ...n(4, 'Mountain'), ...n(4, 'Swamp')], hand: ['Spiked Corridor'] }, { battlefield: ['Lab Ox'] }, {}, {}], { turn: 8 });
    const bb = bf(s, 'Bitterbloom Bearer'), rm = inz(s, 'Spiked Corridor', 'hand'), ox = bf(s, 'Lab Ox', 1); begin(s, 8, 'upkeep'); s.show('your upkeep'); res(s, 'Bearer trigger resolved'); lives(s); many(s, 'Faerie'); all(s); next(s, 'main1'); costs(s, rm, 0, { half: 0 }); cast(s, rm, 0, [...n(2, 'Mountain'), ...n(2, 'Swamp')], [], { half: 0 }); s.show('Corridor cast'); lands(s); res(s, 'Corridor resolved'); ch(s, rm); each(s, 'trigger resolved'); many(s, 'Devil');
    prio(s, 0); if (s.act({ kind: 'unlock', seat: 0, iid: rm, door: 1, pay: { sources: s.sources([...n(2, 'Mountain'), ...n(2, 'Swamp')], 0) } }, 'unlocks Torture Pit (taps the other four lands)')) s.replies(); s.show('Torture Pit unlocked'); who(s); lands(s); ch(s, rm);
    att(s, [bb]); blk(s); dmg(s); goto_(s, 9, 'main1'); const dv = perms(s, 'Devil')[0]; att(s, [ox], 0); blk(s, [[dv, ox]]); dmg(s, [[/target/i, 'Opp', 0]]); ch(s, ox); res(s, "Devil's trigger resolved"); lives(s); many(s, 'Devil');
  },
  'R7a-206'() {
    const s = new S('R7a-206', [{ battlefield: ['Lab Bear', ...n(2, 'Plains')], hand: ['Merciful Mandate'] }, { battlefield: ['Lab Ox', 'Lab Dragon', 'Mountain', 'Forest'], hand: ['Lab Bolt'], library: ['Lab Elf'] }], { turn: 8 });
    const be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox', 1), ld = bf(s, 'Lab Dragon', 1); goto_(s, 9, 'main1'); tapd(s, be); ch(s, be); att(s, [ox, ld], 0); tryBlk(s, 'the tapped Lab Bear blocks Lab Ox', [[be, ox]]); blk(s); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, 'You', 1]]); s.show('Bolt cast'); cast(s, 'Merciful Mandate', 0, n(2, 'Plains'));
    res(s, 'Mandate resolved', [[/combat/i, true, 0]]); who(s); combat(s); ch(s, be); zones(s, 'exile'); zones(s, 'graveyard'); lives(s); ch(s, ox); ch(s, ld); s.show('after Mandate'); if (s.t.step !== 'main2') next(s, 'main2'); s.note('runner: a Lab Elf was on top of the library of Opp (and a Forest is there for it), for the try'); attempt(s, 'Opp casts Lab Elf in that main phase', () => cast(s, 'Lab Elf', 1, ['Forest'])); lives(s);
  },
  'R7a-210'() {
    const s = new S('R7a-210', [{ battlefield: ['Vorinclex, Voice of Hunger', ...n(4, 'Mountain')], hand: ['Etali, Primal Conqueror'], graveyard: ['Lab Rite'], library: ['Mountain', 'Lab Elf'] }, { battlefield: n(3, 'Forest'), hand: ['Sakura-Tribe Elder'], library: ['Lab Ox'] }, { library: ['Eternal Witness'] }, { library: ['Forest', 'Lab Dragon'] }], { turn: 8 });
    const et = inz(s, 'Etali, Primal Conqueror', 'hand'), ox = s.t.players[1].zones.library[0], ew = s.t.players[2].zones.library[0], lr = inz(s, 'Lab Rite', 'graveyard'), [fa, fb, fc] = perms(s, 'Forest', 1); for (const i of perms(s, 'Mountain')) { use(s, i, mana, 0, []); float(s); } costs(s, et); cast(s, et, 0, []); s.show('Etali cast'); float(s); res(s, 'Etali resolved');
    const done = []; res(s, "Etali's trigger resolved", [[/Etali|cast/i, (q) => { s.note(`runner: asked ${q.kind}, at most ${q.max ?? '-'}`); if (q.kind === 'may') return true; const w = [ox, ew].filter((i) => q.among?.includes(i) && !done.includes(i)).slice(0, q.max ?? 1); done.push(...w); return w; }, 0, true]]); zones(s, 'exile'); s.show('spells on the stack'); res(s, 'top resolved', [[/target/i, lr, 0]]); each(s, 'next resolved', [[/return|graveyard/i, true, 0]]); ch(s, ox); ch(s, ew); zone(s, 'hand'); float(s);
    next(s, 'end'); float(s); goto_(s, 9, 'main1'); attempt(s, 'the two Forests tapped for mana first, then the Elder cast with it', () => { for (const i of [fa, fb]) use(s, i, mana, 1, []); s.show('two Forests tapped'); float(s); lands(s, 1); return cast(s, 'Sakura-Tribe Elder', 1, []); }); s.note('runner: now the two Forests are tapped as the cost of the Elder is paid'); cast(s, 'Sakura-Tribe Elder', 1, [fa, fb]); s.show('Elder cast'); float(s); lands(s, 1); resAll(s, 'Elder resolved'); goto_(s, 13, 'upkeep'); lands(s, 1); for (const i of [fa, fb, fc]) ch(s, i); ch(s, bf(s, 'Sakura-Tribe Elder', 1));
  },
  'R7a-214'() {
    const s = new S('R7a-214', [{ battlefield: ['Wood Elves', 'Lab Ox', 'Lab Bear', ...n(4, 'Plains')], hand: ["Semester's End"], library: ['Lab Relic', 'Forest'] }, { battlefield: ['Lab Dragon', ...n(4, 'Swamp')], hand: ['Lab Wrath'] }, {}], { turn: 9 });
    const we = bf(s, 'Wood Elves'), ox = bf(s, 'Lab Ox'); counters(s, ox, '+1/+1', 2); ch(s, ox); goto_(s, 10, 'main1'); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); cast(s, "Semester's End", 0, n(4, 'Plains'), [[/target/i, [we, ox], 0]]); res(s, "Semester's End resolved"); zone(s, 'exile'); res(s, 'Wrath resolved'); zones(s, 'graveyard'); next(s, 'end'); s.show("Opp's end step");
    res(s, 'delayed trigger resolved'); ch(s, we); ch(s, ox); s.show('Wood Elves trigger'); res(s, 'Wood Elves trigger resolved', [[/search/i, 'Forest', 0]]); lands(s); who(s); zone(s, 'exile');
  },
  'R7a-218'() {
    const s = new S('R7a-218', [{ battlefield: [...n(2, 'Forest'), ...n(3, 'Plains')], hand: ['Temple of Enlightenment', 'Rite of Harmony', 'Grasp of Fate'], library: ['Lab Ox', 'Forest'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Relic'] }, { battlefield: ['Lab Shrine', 'Lab Bear'] }], { turn: 8 });
    const te = inz(s, 'Temple of Enlightenment', 'hand'), ld = bf(s, 'Lab Dragon', 1), re = bf(s, 'Lab Relic', 2), sh = bf(s, 'Lab Shrine', 3), be = bf(s, 'Lab Bear', 3), top = s.t.players[0].zones.library[0]; landNow(s, te); ch(s, te); res(s, 'scry resolved', [[/scry|top|bottom/i, () => ({ top: [], away: [top] }), 0]]); lib(s); cntHands(s); cast(s, 'Rite of Harmony', 0, ['Forest', 'Plains']); res(s, 'Rite resolved'); cntHands(s); lands(s);
    cast(s, 'Grasp of Fate', 0, [...n(2, 'Plains'), 'Forest']); order(s, /^Grasp/, /Rite/); attempt(s, 'Grasp with Lab Shrine and Lab Bear together', () => { res(s, 'Grasp resolving', [[/target/i, () => [ld, re, sh, be], 0]]); return true; }); res(s, 'Grasp resolved', [[/target/i, [ld, re, sh], 0]]); s.show('two triggers'); res(s, 'top trigger resolved'); cntHands(s); zone(s, 'hand'); res(s, 'next trigger resolved'); cntHands(s); zones(s, 'exile'); s.show('is anything on the stack?');
  },
});
