// @ts-nocheck
/** Audit round 7, chunk c1: transcripts of the described plays. `npx tsx <this file> R7c-001 …` plays some, without ids all. */
import { Stage, play, STOCK, n, bf, perms, seenBy, topSeen, offered } from '../runnerKit';
import { STEPS } from '@/game/types';
import { altCosts } from '../../../engine/altCosts';
import { withGrantedAbilities } from '../../../engine/statics';
import { predefinedTokenDef } from '../../../engine/tokens';

if (process.argv.length > 2) process.env.ONLY = process.argv.slice(2).join(',');
/** The plain cards of the brief that the kit doesn't have. */
const lab = (name, typeLine, manaCost, manaValue, colors, more = {}) => ({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, manaCost, manaValue, colors, ...more });
const LAB = [
  lab('Lab Ox', 'Creature — Ox', '{2}{G}', 3, ['G'], { power: '3', toughness: '3' }),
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
    // The engine sees nothing that allows a cast and asks the player whether something does: in a try the honest answer is no.
    if (q && say === undefined && this.trying && /Does a card or effect let you\?/.test(q.text)) { this.note('runner: nothing on this table allows it, so the answer is no'); return super.reply(false); }
    if (q?.kind === 'roll' && this.die) return super.reply({ raw: this.die });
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
  s.note(`runner: a try: ${words}`); const was = s.t; s.taken = false; s.trying = true;
  let ok = f(); drop(s); s.trying = false; ok = !!ok && !s.taken;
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
const downBf = (s, name, seat = 0) => { const iid = inz(s, name, 'hand', seat); s.setup({ type: 'move', seat, iids: [iid], to: 'battlefield', faceDown: true }); return iid; };
const onTop = (s, iid, title = 'resolved') => res(s, title);
const say = (s, l) => s.note(`runner: ${l}`);
/** The same with these sources, by name. */
const payWith = (s, x, names) => (q) => (q.kind === 'number' ? x : q.kind === 'pay' ? { sources: s.sources(names, q.seat) } : q.kind === 'may' ? true : 0);
const phased = (s) => s.note(`phased out: ${s.t.players.map((p) => `${p.name}: ${(p.zones.phased ?? []).map((i) => s.name(i)).join(', ') || 'nothing'}`).join('; ')}`);
/** The one of these words, whatever way it is offered (a list of cards, options, or a yes first). */
const pick = (s, re) => (q) => { if (q.kind === 'may') return true; const ids = q.among ?? q.cards ?? [], l = q.options ?? ids.map((i) => s.label(i)); s.note(`runner: offered: ${l.join(' | ')}`); const k = l.findIndex((x) => re.test(x)); if (k < 0) s.note(`runner: nothing offered fits ${re}`); return q.options ? Math.max(0, k) : k < 0 ? [] : [ids[k]]; };

/** A division by names: what each one named gets; the rest goes to the first part not named. */
const dv = (s, want) => (q) => { if (!q.parts) return q.kind === 'may' ? true : 0; let left = q.total; const out = q.parts.map((p) => { const k = Object.keys(want).find((w) => p.label.startsWith(w)); const v = k ? want[k] : null; if (v != null) left -= v; return v; }); const at = out.findIndex((x) => x === null); return out.map((x, i) => (x !== null ? x : i === at ? left : 0)); };
/** Objects by id, whatever is asked first with a yes; what is offered is printed. */
const these = (s, ...ids) => (q) => { if (q.kind === 'may') return true; if (q.kind === 'number') return ids.length; const l = q.among ?? q.cards ?? q.options ?? []; s.note(`runner: offered: ${l.map((i) => s.label(i)).join(', ')}`); const got = ids.filter((i) => l.includes(i)); for (const i of ids) if (!got.includes(i)) s.note(`runner: ${s.t.cards[i] ? s.name(i) : i} is not among what is offered`); return q.options ? 0 : got; };
/** This permanent is prepared by set-up (its copy lies in exile). */
const prep = (s, name, seat = 0) => { const iid = bf(s, name, seat); s.setup({ type: 'choose', seat, iid, key: 'prepared', value: '1' }); zone(s, 'exile', seat); return iid; };
/** Yes to casting what is offered, whatever the form of the question. */
const castIt = (q) => (q.among ? q.among.slice(0, 1) : q.options ? 0 : true);
/** Came under its controller's control this turn (set-up only: nothing triggers), or: has been there since earlier turns. */
const sick = (s, iid) => { const o = s.t.rules.overlay; s.t = { ...s.t, rules: { ...s.t.rules, overlay: { ...o, controlSince: { ...(o.controlSince ?? {}), [iid]: s.t.turn } } } }; s.note(`setup: ${s.name(iid)} came this turn (summoning sick)`); };
const longThere = (s, iid) => { const o = s.t.rules.overlay, out = (r) => Object.fromEntries(Object.entries(r ?? {}).filter(([k]) => k !== iid)); s.t = { ...s.t, rules: { ...s.t.rules, overlay: { ...o, controlSince: out(o.controlSince), entered: out(o.entered) } } }; s.note(`setup: ${s.name(iid)} counts as there since an earlier turn`); };
/** The same for a token of these words, put there by set-up, without any trigger. */
const tokenSet = (s, name, count = 1, seat = 0) => { const had = new Set(perms(s, name, seat)); s.setup({ type: 'token_create', seat, def: predefinedTokenDef(name), count }); return perms(s, name, seat).filter((i) => !had.has(i)); };
/** A hideaway land that hid this card on an earlier turn: it enters by hand, hideaway resolves, and it is untapped again. */
const hideLand = (s, name, hidden) => { const b = byHand(s, name); resAll(s, 'before the play: hideaway resolved', [[/hideaway/i, hidden, 0]]); s.setup({ type: 'tap', seat: 0, iids: [b], tapped: false }); s.note(`runner: ${name} is put untapped; it stands for one of an earlier turn`); return b; };
const short = (s) => s.note('runner: the engine lets a player go on without enough mana and says so in a note; what the casts line taps is all there is');
/** Plain creature tokens of these words, there since earlier turns (set-up only: nothing triggers). */
const plainTok = (s, name, colors, power, toughness, count = 1, type = 'Creature', seat = 0) => { const had = new Set(perms(s, name, seat)); s.setup({ type: 'token_create', seat, def: lab(name, `Token ${type} — ${name}`, '', 0, colors, { power: String(power), toughness: String(toughness) }), count }); return perms(s, name, seat).filter((i) => !had.has(i)); };
/** The first of these that is offered; what is offered is printed. */
const firstOf = (s, ...ids) => (q) => { if (q.kind === 'may') return true; const l = q.among ?? q.cards ?? []; s.note(`runner: offered: ${l.map((i) => s.label(i)).join(', ') || 'nothing'}`); for (const i of ids) { if (l.includes(i)) return [i]; s.note(`runner: ${s.name(i)} is not among what is offered`); } return []; };
/** No to every "may", nothing to every choice of cards, the option that says no. */
const no = (q) => (q.kind === 'may' ? false : q.options ? Math.max(0, q.options.findIndex((o) => /don't|not|no\b|decline/i.test(o))) : []);
/** The Phyrexian or other option of these words. */
const opt = (s, re) => (q) => { if (!q.options) return q.kind === 'may' ? true : 0; s.note(`runner: offered: ${q.options.join(' | ')}`); return Math.max(0, q.options.findIndex((o) => re.test(o))); };
const ZONE = [/command zone/i, true, undefined, true];
/** The dice show this number from here on (the engine rolls them itself, or asks). */
const die = (s, v, sides = 20) => { s.die = v; s.rng = () => (v - 0.5) / sides; s.note(`runner: dice show ${v} from here on`); };
/** Answers each question of what targets, one after the other, by id. */
const tgts = (s, ...ids) => { let k = 0; return (q) => { if (q.kind === 'may') return true; const l = q.among ?? []; s.note(`runner: offered: ${l.map((i) => s.label(i)).join(', ')}`); const w = ids[Math.min(k++, ids.length - 1)], ws = Array.isArray(w) ? w : [w]; for (const i of ws) if (!l.includes(i)) s.note(`runner: ${s.label(i)} is not among what is offered`); return ws.filter((i) => l.includes(i)); }; };
/** Orders of triggers by a function, first on the stack first. */
const yes = (re, seat = 0) => [re, true, seat, true];
/** The mode of these words, for a question about modes. */
const md = (s, re) => (q) => { const o = q.options ?? []; s.note(`runner: ${q.kind}, offered: ${o.join(' | ')}`); const k = Math.max(0, o.findIndex((x) => re.test(x))); return q.kind === 'choose_modes' ? [String(k)] : k; };
/** The commander put onto the battlefield by hand from the command zone, so that the engine sees it enter. */
const byHandCmd = (s, seat = 0) => { const iid = s.t.players[seat].zones.command[0]; s.act({ kind: 'manual', seat, events: [{ type: 'move', seat, iids: [iid], to: 'battlefield' }] }, `by hand, before the play: ${s.name(iid)} enters`); s.replies(); return iid; };
play({
  'R7c-001'() {
    const s = new S('R7c-001', [{ battlefield: ['Vorinclex, Monstrous Raider', 'Lab Bear', 'Lab Elf', 'Lab Ox', ...n(6, 'Forest')], hand: ['Solidarity of Heroes'] }, {}], { turn: 8 });
    const [vo, be, el, ox] = ['Vorinclex, Monstrous Raider', 'Lab Bear', 'Lab Elf', 'Lab Ox'].map((x) => bf(s, x)), so = inz(s, 'Solidarity of Heroes', 'hand'); counters(s, be, '+1/+1', 3); counters(s, el, '+1/+1', 1); for (const i of [be, el, ox]) ch(s, i); costs(s, so);
    attempt(s, 'four targets with the six Forests', () => cast(s, so, 0, n(6, 'Forest'), [[/target/i, these(s, be, el, ox, vo), 0]])); short(s); lands(s); zone(s, 'hand');
    cast(s, so, 0, n(6, 'Forest'), [[/target/i, these(s, be, el, ox), 0]]); s.show('Solidarity cast'); lands(s); s.note(`its mana value: ${s.t.defs[s.t.cards[so].defId].manaValue}`); res(s, 'Solidarity resolved'); for (const i of [be, el, ox, vo]) ch(s, i); zone(s, 'graveyard');
  },
  'R7c-005'() {
    const s = new S('R7c-005', [{ battlefield: ['Aerid Konstrari', 'Lab Dragon', ...n(2, 'Forest')], hand: ['Mosswort Bridge'], library: ['Professional Face-Breaker', 'Lab Relic', 'Forest', 'Swamp', 'Forest', 'Mountain'] }, {}], { turn: 8 });
    const [ak, dr] = ['Aerid Konstrari', 'Lab Dragon'].map((x) => bf(s, x)), mb = inz(s, 'Mosswort Bridge', 'hand'), [fb, , , , hf, mt] = s.t.players[0].zones.library; landNow(s, mb); ch(s, mb); res(s, 'hideaway resolved', [[/hideaway/i, 'Professional Face-Breaker', 0]]); zone(s, 'exile'); seenBy(s, fb, 0); seenBy(s, fb, 1); lib(s, 0, 4);
    goto_(s, 10, 'main1'); zone(s, 'hand'); att(s, [ak, dr]); blk(s); abs(s, mb); use(s, mb, other, 0, ['Forest']); s.show('Bridge activated'); lands(s); res(s, 'Bridge ability resolved', [[/play|cast/i, true, 0, true]]); s.show('Face-Breaker cast'); lands(s); who(s); res(s, 'Face-Breaker resolved'); ch(s, fb); who(s);
    dmg(s); each(s, 'trigger resolved'); many(s, 'Treasure'); next(s, 'main2'); lib(s, 0, 3); abs(s, fb); use(s, fb, other, 0, [], [[/sacrifice/i, ['Treasure'], 0]]); float(s); s.show('ability activated'); res(s, 'ability resolved'); zone(s, 'exile'); play_(s, mt, 'plays the exiled Mountain'); lands(s); attempt(s, 'the Forest from the hand', () => play_(s, hf, 'plays the Forest from the hand'));
  },
  'R7c-009'() {
    const s = new S('R7c-009', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Lab Bear', ...n(6, 'Forest'), ...n(2, 'Swamp')], hand: ['Inscription of Abundance', "Garruk's Uprising", 'Deadly Rollick'], library: ['Swamp'] }, { battlefield: ['Lab Ox', 'Lab Dragon'] }], { turn: 8 });
    cmd(s); const be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox', 1), dr = bf(s, 'Lab Dragon', 1), ia = inz(s, 'Inscription of Abundance', 'hand'), ro = inz(s, 'Deadly Rollick', 'hand'); costs(s, ia, 0, { kicked: 1 }); let t = 0;
    cast(s, ia, 0, n(5, 'Forest'), [[/choose \d to \d for Inscription|mode/i, { modes: [0, 1, 2] }, 0], [/target/i, (q) => { const l = q.among ?? []; s.note(`runner: target question ${++t}, offered: ${l.map((i) => s.label(i)).join(', ')}`); return l.includes('p0') ? ['p0'] : l.includes(be) ? [be] : [ox]; }, 0, true]], { kicked: 1 }); s.show('Inscription cast'); lands(s);
    res(s, 'Inscription resolved'); lives(s); ch(s, be); ch(s, ox); zones(s, 'graveyard'); cast(s, "Garruk's Uprising", 0, ['Forest', ...n(2, 'Swamp')]); lands(s); res(s, 'Uprising resolved'); cntHands(s); res(s, 'its enters trigger resolved'); cntHands(s); zone(s, 'hand');
    costs(s, ro); cast(s, ro, 0, [], [[/target/i, these(s, dr), 0]], { alt: 'other' }); s.show('Rollick cast'); lands(s); res(s, 'Rollick resolved'); zones(s, 'exile'); zones(s, 'graveyard');
  },
  'R7c-013'() {
    const s = new S('R7c-013', [{ battlefield: [...n(3, 'Forest'), ...n(2, 'Mountain')], hand: ['Nantuko Vigilante', 'Skirk Alarmist'] }, { battlefield: ['Sol Ring', 'Lab Shrine'] }], { turn: 8 });
    const nv = inz(s, 'Nantuko Vigilante', 'hand'), sa = inz(s, 'Skirk Alarmist', 'hand'), sr = bf(s, 'Sol Ring', 1); cast(s, sa, 0, n(2, 'Mountain')); res(s, 'Alarmist resolved'); costs(s, nv); costs(s, nv, 0, { faceDown: 'morph' }); cast(s, nv, 0, n(3, 'Forest'), [], { faceDown: 'morph' }); s.show('face-down spell cast'); seenBy(s, nv, 1); lands(s); res(s, 'face-down spell resolved'); ch(s, nv);
    use(s, sa, other, 0, [], [[/target/i, these(s, nv), 0]]); ch(s, sa); res(s, 'Alarmist ability resolved', [[/target/i, these(s, sr), 0]]); ch(s, nv); lands(s); if (s.snap.stack.items.length) res(s, 'Vigilante trigger resolved', [[/target/i, these(s, sr), 0]]); zones(s, 'graveyard'); ch(s, nv); next(s, 'end'); s.show('end step'); res(s, 'delayed trigger resolved'); zones(s, 'graveyard');
  },
  'R7c-017'() {
    const s = new S('R7c-017', [{ battlefield: ['Terror of the Peaks', ...n(6, 'Mountain')], hand: ['Scourge of the Throne'] }, { battlefield: n(6, 'Swamp'), hand: n(2, 'Lab Kill') }], { turn: 8 });
    const tp = bf(s, 'Terror of the Peaks'), st = inz(s, 'Scourge of the Throne', 'hand'), [k1, k2] = s.t.players[1].zones.hand; costs(s, st); cast(s, st, 0, n(6, 'Mountain')); lands(s); res(s, 'Scourge resolved', [[/target/i, 'p1', 0]]); s.show('trigger');
    costs(s, k1, 1); cast(s, k1, 1, n(2, 'Swamp'), [[/target/i, these(s, tp), 1], [/life/i, true, 1]]); lives(s); res(s, 'first Kill resolved'); zones(s, 'graveyard'); res(s, 'Terror trigger resolved'); lives(s); cast(s, k2, 1, n(2, 'Swamp'), [[/target/i, these(s, st), 1]]); lives(s); res(s, 'second Kill resolved'); lives(s); zones(s, 'graveyard'); lands(s, 1);
  },
  'R7c-021'() {
    const s = new S('R7c-021', [{ command: ['Captain Howler, Sea Scourge'], battlefield: ['Connecting the Dots', ...n(3, 'Mountain')], graveyard: ["Detective's Phoenix", 'Ancient Copper Dragon'], hand: ['Mountain', 'Island'], library: ['Lightning Bolt', 'Sol Ring'] }, {}, {}], { turn: 9 });
    const ho = cmd(s), dp = inz(s, "Detective's Phoenix", 'graveyard'), ac = inz(s, 'Ancient Copper Dragon', 'graveyard'), cd = bf(s, 'Connecting the Dots'), lb = s.t.players[0].zones.library[0]; offered(s, dp); costs(s, dp); costs(s, dp, 0, { alt: 'bestow' });
    cast(s, dp, 0, ['Mountain'], [[/evidence|exile/i, these(s, ac), 0], [/target|enchant/i, these(s, ho), 0]], { alt: 'bestow' }, 'graveyard'); s.show('Phoenix cast'); lands(s); zone(s, 'exile'); zone(s, 'graveyard'); res(s, 'Phoenix resolved'); ch(s, ho); ch(s, dp); tryAtt(s, 'the Phoenix attacks', [[dp, 1]]);
    att(s, [ho]); s.show('Dots trigger'); res(s, 'Dots trigger resolved'); zone(s, 'exile'); for (const k of [0, 1, 2]) seenBy(s, lb, k); abs(s, cd); use(s, cd, other, 0, n(2, 'Mountain'), [[/target/i, these(s, ho), 0]]); s.show('Dots activated'); lands(s); zone(s, 'hand'); zone(s, 'graveyard'); if (s.snap.stack.items.length > 1) res(s, 'top of the stack resolved', []); ch(s, ho); res(s, 'next resolved'); zone(s, 'hand'); zone(s, 'exile');
    blk(s); dmg(s); s.show('draw trigger'); resAll(s); zone(s, 'hand'); zone(s, 'graveyard'); lives(s);
  },
  'R7c-025'() {
    const s = new S('R7c-025', [{ battlefield: [...n(5, 'Forest'), ...n(2, 'Mountain')], hand: ['Etali, Primal Conqueror'], library: ['Forest', 'Ulamog, the Infinite Gyre'] }, { battlefield: ['Sol Ring'], library: ['Island', 'Lightning Bolt'] }], { turn: 8 });
    const et = inz(s, 'Etali, Primal Conqueror', 'hand'), ul = s.t.players[0].zones.library[1], lb = s.t.players[1].zones.library[1], sr = bf(s, 'Sol Ring', 1); costs(s, et); cast(s, et, 0, [...n(5, 'Forest'), ...n(2, 'Mountain')]); lands(s); res(s, 'Etali resolved');
    res(s, 'Etali trigger resolved', [[/target.*Ulamog|Ulamog.*target/i, these(s, sr), 0], [/target/i, (q) => { const l = q.among ?? []; s.note(`runner: offered as targets: ${l.map((i) => s.label(i)).join(', ')}`); return l.includes('p1') ? ['p1'] : [sr]; }, 0, true], [/cast/i, these(s, ul, lb), 0, true]]); s.show('spells cast'); zones(s, 'exile'); who(s);
    each(s, 'resolved', [], () => { lives(s); zones(s, 'graveyard'); }); zones(s, 'exile'); ch(s, ul); lands(s);
  },
  'R7c-029'() {
    const s = new S('R7c-029', [{ battlefield: [...n(4, 'Plains'), 'Tendershoot Dryad', 'Elspeth, Storm Slayer', 'Adeline, Resplendent Cathar'] }, {}], { turn: 8 });
    const td = bf(s, 'Tendershoot Dryad'), es = bf(s, 'Elspeth, Storm Slayer'), ad = bf(s, 'Adeline, Resplendent Cathar'), P = () => { s.note(`permanents You control: ${mineAll(s).length}`); people(s); s.note(`blessing on record: ${JSON.stringify(s.snap?.overlay.cityBlessing ?? s.snap?.overlay.blessing ?? s.t.players[0].blessing ?? null)}`); }; if (!s.t.cards[es].counters.loyalty) counters(s, es, 'loyalty', 5); ch(s, es); say(s, 'the step before Your upkeep has no actions; the play begins in the end step of the turn before, so untap comes by itself');
    fromEnd(s, 8, 0, 'upkeep'); s.show('upkeep'); P(); res(s, 'Dryad trigger resolved'); many(s, 'Saproling'); P(); next(s, 'main1'); use(s, es, loy(0), 0, []); res(s, 'Elspeth 0 resolved'); all(s); att(s, [ad]); s.show('attack trigger'); res(s, 'Adeline trigger resolved'); all(s); combat(s); P(); blk(s); dmg(s); all(s); goto_(s, 9, 'upkeep'); s.show("Opp's upkeep"); res(s, 'Dryad trigger resolved'); all(s); P();
  },
  'R7c-033'() {
    const s = new S('R7c-033', [{ battlefield: ['Dwynen, Gilt-Leaf Daen', 'Allosaurus Shepherd', 'Rhys the Exiled', ...n(6, 'Forest'), 'Swamp'] }, { battlefield: ['Lab Dragon', 'Lab Ox'] }], { turn: 8 });
    const dw = bf(s, 'Dwynen, Gilt-Leaf Daen'), sh = bf(s, 'Allosaurus Shepherd'), rh = bf(s, 'Rhys the Exiled'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); order(s, /Rhys/, /Dwynen/); att(s, [dw, rh]); s.show('triggers');
    use(s, sh, other, 0, n(6, 'Forest')); lands(s); res(s, 'Shepherd ability resolved'); all(s); use(s, rh, other, 0, ['Swamp'], [[/sacrifice/i, these(s, sh), 0]]); s.show('Rhys activated'); lands(s); zone(s, 'graveyard'); res(s, 'regeneration resolved'); all(s); res(s, 'top trigger resolved'); lives(s); res(s, 'next trigger resolved'); lives(s);
    blk(s, [[dr, rh], [ox, rh]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Dragon': 5, 'Lab Ox': 1 }), 0]]); all(s); ch(s, ox); ch(s, dr); combat(s); zones(s, 'graveyard');
  },
  'R7c-037'() {
    const s = new S('R7c-037', [{ battlefield: ['Scute Swarm', ...n(5, 'Forest')], hand: ['Slagwoods Bridge', 'Forest'] }, { battlefield: ['Forest'], hand: ["Nature's Claim"] }], { turn: 8 });
    const sb = inz(s, 'Slagwoods Bridge', 'hand'), hf = inz(s, 'Forest', 'hand'); landNow(s, sb); ch(s, sb); s.show('Bridge played'); cast(s, "Nature's Claim", 1, ['Forest'], [[/target/i, these(s, sb), 1]]); s.show('Claim cast'); res(s, 'Claim resolved'); lives(s); ch(s, sb); res(s, 'landfall resolved'); many(s, 'Scute Swarm'); many(s, 'Insect');
    goto_(s, 10, 'main1'); play_(s, hf, 'plays the Forest'); s.show('triggers'); each(s, 'landfall resolved', [], () => s.note(`Scute Swarms: ${perms(s, 'Scute Swarm').length}, Insects: ${perms(s, 'Insect').length}`)); many(s, 'Scute Swarm'); many(s, 'Insect'); lands(s);
  },
  'R7c-041'() {
    const s = new S('R7c-041', [{ command: ['Ingris Stingerquill'], battlefield: ['Searslicer Goblin', 'Hawkeye, Young Avenger'] }, { battlefield: n(2, 'Island'), hand: ['Lab Bounce'] }], { turn: 8 });
    cmd(s); const go = bf(s, 'Searslicer Goblin'), hk = bf(s, 'Hawkeye, Young Avenger'); order(s, /Searslicer|Goblin/, /Hawkeye/); att(s, [go, hk]); s.show('triggers'); const top = s.snap.stack.items.at(-1); s.note(`top trigger on record: ${JSON.stringify(top?.event ?? top?.about ?? top?.text ?? null, (_, v) => (typeof v === 'string' && s.t.cards[v] ? s.name(v) : v))?.slice(0, 300)}`);
    res(s, 'top trigger resolved'); lives(s); cast(s, 'Lab Bounce', 1, n(2, 'Island'), [[/target/i, these(s, hk), 1]]); res(s, 'Bounce resolved'); zone(s, 'hand'); res(s, 'other trigger resolved'); lives(s); blk(s); dmg(s); next(s, 'end'); s.show('end step'); res(s, 'raid trigger resolved'); all(s); lives(s);
  },
  'R7c-045'() {
    const s = new S('R7c-045', [{ battlefield: ['Averna, the Chaos Bloom', ...n(3, 'Forest'), ...n(6, 'Island')], hand: ['Spelunking', "Sakashima's Protege", 'Mountain'], library: ['Island', 'Forest', 'Mountain', 'Sol Ring', 'Lightning Bolt'] }, {}], { turn: 8 });
    const hm = inz(s, 'Mountain', 'hand'), sp = inz(s, 'Spelunking', 'hand'), pr = inz(s, "Sakashima's Protege", 'hand'), [li, lf, lm, sr, lb] = s.t.players[0].zones.library; cast(s, sp, 0, n(3, 'Forest')); res(s, 'Spelunking resolved'); res(s, 'its trigger resolved', [[/land/i, these(s, hm), 0, true]]); ch(s, hm); lives(s); zone(s, 'hand'); attempt(s, 'the Island from the hand as the land for the turn', () => play_(s, li, 'plays the Island'));
    costs(s, pr); cast(s, pr, 0, n(6, 'Island')); s.show('Protege cast'); res(s, 'cascade resolved', [[/sol ring/i, castIt, 0], [/land/i, these(s, lf), 0], [/cast/i, castIt, 0, true]]); ch(s, lf); ch(s, lm); lib(s, 0, 3); s.show('Sol Ring cast'); res(s, 'Sol Ring resolved'); res(s, 'Protege resolved', [[/copy/i, these(s, sp), 0, true]]); ch(s, pr); s.show('trigger'); res(s, 'its trigger resolved', [[/land/i, these(s, li), 0, true]]); ch(s, li); zone(s, 'hand'); lands(s); lives(s);
  },
  'R7c-049'() {
    const s = new S('R7c-049', [{ command: ['Skullbriar, the Walking Grave'], battlefield: [...n(3, 'Forest'), ...n(5, 'Swamp')], hand: ["Hydra's Growth"] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}, {}], { turn: 9 });
    const sk = cmd(s, 0, { '+1/+1': 2 }), sw = perms(s, 'Swamp'); for (const i of sw.slice(1)) tapd(s, i); ch(s, sk); lands(s); const hg = inz(s, "Hydra's Growth", 'hand'); cast(s, hg, 0, n(3, 'Forest'), [[/target|enchant/i, these(s, sk), 0]]); res(s, 'Growth resolved'); res(s, 'enters trigger resolved'); ch(s, sk);
    for (const k of [10, 11, 12]) { goto_(s, k, 'upkeep'); s.show(`upkeep of turn ${k}`); ch(s, sk); } goto_(s, 13, 'upkeep'); s.show('Your upkeep'); res(s, 'Growth trigger resolved'); ch(s, sk); att(s, [[sk, 2]]); blk(s); dmg(s); res(s, 'Skullbriar trigger resolved'); ch(s, sk); lives(s);
    goto_(s, 17, 'upkeep'); s.show('Your upkeep'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, sk), 1]]); res(s, 'Kill resolved', [ZONE]); zone(s, 'command'); zone(s, 'graveyard'); res(s, 'Growth trigger resolved'); all(s); zone(s, 'command'); next(s, 'main1'); costs(s, sk); cast(s, sk, 0, [...n(3, 'Forest'), 'Swamp']); s.show('Skullbriar cast'); lands(s); res(s, 'Skullbriar resolved'); ch(s, sk); zone(s, 'command');
  },
  'R7c-053'() {
    const s = new S('R7c-053', [{ command: ['Errant and Giada'], battlefield: ['Lab Dragon', 'Lab Bear', ...n(4, 'Island'), ...n(3, 'Plains')], hand: ['Reconnaissance Mission'], library: ['Island', 'Aang, Swift Savior', 'Plains'] }, { battlefield: ['Lab Ox', ...n(2, 'Forest')] }], { turn: 8 });
    const eg = cmd(s), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear'), aa = s.t.players[0].zones.library[1], Y = [[/draw/i, true, 0]]; cast(s, 'Reconnaissance Mission', 0, [...n(2, 'Island'), ...n(2, 'Plains')]); res(s, 'Mission resolved'); att(s, [eg, 'Lab Dragon', be]); blk(s, [[ox, be]]); dmg(s); s.show('triggers'); zones(s, 'graveyard'); res(s, 'first Mission trigger resolved', Y); zone(s, 'hand'); who(s); topSeen(s, 0); seenBy(s, aa, 0); seenBy(s, aa, 1);
    costs(s, aa); offered(s, aa); cast(s, aa, 0, [...n(2, 'Island'), 'Plains'], [], {}, 'library'); s.show('Aang cast'); lands(s); res(s, 'Aang resolved', [[/target/i, these(s, ox), 0]]); res(s, 'Aang trigger resolved', [[/target/i, these(s, ox), 0]]); zones(s, 'exile'); offered(s, ox, 1); costs(s, ox, 1); res(s, 'second Mission trigger resolved', Y); zone(s, 'hand'); lib(s, 0, 2);
    goto_(s, 9, 'main1'); costs(s, ox, 1); cast(s, ox, 1, n(2, 'Forest'), [], {}, 'exile'); say(s, 'a check beyond the play: Opp casts the Ox from exile in the next turn'); say(s, 'the printed cost in the casts line is what the stage reads; two Forests were tapped and nothing more'); res(s, 'Ox resolved');
  },
  'R7c-057'() {
    const s = new S('R7c-057', [{ battlefield: ['Fynn, the Fangbearer', 'Key to the City', ...n(2, 'Forest')], hand: ['Forest', 'Swamp'], library: ['Lab Relic', 'Forest'] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const fy = bf(s, 'Fynn, the Fangbearer'), key = bf(s, 'Key to the City'), ox = bf(s, 'Lab Ox', 1), sw = inz(s, 'Swamp', 'hand'); abs(s, key); use(s, key, other, 0, [], [[/discard/i, these(s, sw), 0], [/target/i, these(s, fy), 0]]); s.show('Key activated'); zone(s, 'graveyard'); res(s, 'Key ability resolved');
    att(s, [fy]); tryBlk(s, 'Lab Ox blocks Fynn', [[ox, fy]]); blk(s); dmg(s); s.show('trigger'); res(s, 'Fynn trigger resolved'); people(s); goto_(s, 9, 'upkeep'); ch(s, key); s.show("Opp's upkeep"); goto_(s, 10, 'upkeep'); ch(s, key); lands(s); s.show('Your upkeep'); res(s, 'Key trigger resolved', [[/pay/i, payWith(s, 2, n(2, 'Forest')), 0]]); lands(s); zone(s, 'hand'); next(s, 'draw'); zone(s, 'hand');
  },
  'R7c-061'() {
    const s = new S('R7c-061', [{ command: ['Kaalia of the Vast'], battlefield: ['Hellkite Tyrant', 'Balefire Dragon'], hand: ['Ancient Copper Dragon'] }, { battlefield: ['Sol Ring', 'Lab Relic', 'Rune-Sealed Wall', 'Lab Ox'] }, {}, {}], { turn: 9 });
    const ka = cmd(s), ht = bf(s, 'Hellkite Tyrant'), bd = bf(s, 'Balefire Dragon'), ac = inz(s, 'Ancient Copper Dragon', 'hand'); die(s, 17); att(s, [ka, ht, bd]); s.show('triggers'); res(s, 'Kaalia trigger resolved', [[/put|onto/i, these(s, ac), 0, true]]); ch(s, ac); combat(s); blk(s);
    order(s, /Ancient Copper/, /Balefire/, /Hellkite/); dmg(s); s.show('triggers'); each(s, 'resolved', [], () => { zones(s, 'graveyard'); s.note(`artifacts You control: ${mineAll(s).filter((i) => /Artifact/.test(s.chars(i).typeLine)).length}, Treasures ${perms(s, 'Treasure').length}`); }); all(s); all(s, 1); goto_(s, 13, 'upkeep'); s.show('Your upkeep'); res(s, 'Tyrant trigger resolved'); s.note(`out of the game: ${s.t.players.filter((p) => p.lost).map((p) => p.name).join(', ') || 'nobody'}; winner on record: ${JSON.stringify(s.t.winner ?? s.snap?.winner ?? s.t.phase)}`); people(s);
  },
  'R7c-065'() {
    const s = new S('R7c-065', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Lab Bear', ...n(5, 'Forest'), 'Swamp'], hand: ['Duskshell Crawler', 'Slippery Bogbonder'] }, { battlefield: ['Lab Ox', ...n(6, 'Swamp')], hand: ['Lab Kill', 'Lab Wrath'] }], { turn: 8 });
    const sk = cmd(s, 0, { '+1/+1': 1 }), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox', 1); counters(s, be, '+1/+1', 2); cast(s, 'Duskshell Crawler', 0, ['Forest', 'Swamp']); res(s, 'Crawler resolved', [[/target/i, these(s, sk), 0]]); res(s, 'Crawler trigger resolved'); ch(s, sk); att(s, [sk]); blk(s, [[ox, sk]]);
    cast(s, 'Slippery Bogbonder', 0, n(4, 'Forest')); lands(s); res(s, 'Bogbonder resolved', [[/target/i, these(s, sk), 0]]); res(s, 'Bogbonder trigger resolved', [[/./, (q) => { s.note(`runner: ${q.kind}: ${q.text}`); if (q.kind === 'may') return true; if (q.kind === 'number') return 2; if (q.parts) return q.parts.map((p) => (/Lab Bear/.test(p.label) ? 2 : 0)); if (q.options) return Math.max(0, q.options.findIndex((o) => /Lab Bear|2|all/i.test(o))); const l = q.among ?? []; const g = l.filter((i) => i === be || s.label(i) === 'Lab Bear'); return g.slice(0, q.max); }, 0, true]]); ch(s, sk); ch(s, be);
    attempt(s, 'Lab Kill on Skullbriar', () => cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, sk), 1]])); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Ox': 3 }), 0]]); res(s, 'Skullbriar trigger resolved'); ch(s, sk); zones(s, 'graveyard'); goto_(s, 9, 'main1'); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); res(s, 'Wrath resolved', [ZONE]); zone(s, 'command'); zones(s, 'graveyard');
  },
  'R7c-069'() {
    const s = new S('R7c-069', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Hardened Scales', ...n(2, 'Forest')], hand: ['Titanoth Rex'] }, { battlefield: ['Lab Elf'] }], { turn: 8 });
    const sk = cmd(s, 0, { '+1/+1': 2 }), tr = inz(s, 'Titanoth Rex', 'hand'), el = bf(s, 'Lab Elf', 1); abs(s, tr); use(s, tr, kw('cycling'), 0, n(2, 'Forest'), [[/target/i, these(s, sk), 0]], { zone: 'hand' }); s.show('cycled'); lands(s); zone(s, 'graveyard'); res(s, 'top of the stack resolved', []); ch(s, sk); cntHands(s); res(s, 'next resolved'); ch(s, sk); cntHands(s);
    att(s, [sk]); blk(s, [[el, sk]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Elf': 1 }), 0]]); zones(s, 'graveyard'); res(s, 'Skullbriar trigger resolved'); ch(s, sk);
  },
  'R7c-073'() {
    const s = new S('R7c-073', [{ battlefield: [...n(4, 'Swamp'), ...n(3, 'Mountain'), ...n(2, 'Forest')], hand: ['Valki, God of Lies'], library: ['Forest'] }, { battlefield: ['Kodama of the West Tree'], library: ['Lightning Bolt'] }], { turn: 8 });
    const ti = inz(s, 'Valki, God of Lies', 'hand'), ko = bf(s, 'Kodama of the West Tree', 1), fo = s.t.players[0].zones.library[0], lb = s.t.players[1].zones.library[0]; costs(s, ti); costs(s, ti, 0, { face: 1 }); cast(s, ti, 0, [...n(4, 'Swamp'), ...n(3, 'Mountain')], [], { face: 1 }); s.show('Tibalt cast'); lands(s); res(s, 'Tibalt resolved'); ch(s, ti); emblems(s); s.show('nothing or something on the stack'); abs(s, ti);
    use(s, ti, loy(2), 0, []); ch(s, ti); res(s, '+2 resolved'); zones(s, 'exile'); for (const [i, w] of [[lb, 0], [lb, 1]]) seenBy(s, i, w); play_(s, fo, 'plays the exiled Forest'); offered(s, lb); costs(s, lb); cast(s, lb, 0, ['Forest'], [[/target/i, 'p1', 0]], {}, 'exile'); s.show('Bolt cast'); lands(s); res(s, 'Bolt resolved'); lives(s); zones(s, 'graveyard');
    goto_(s, 10, 'main1'); use(s, ti, loy(-3), 0, [], [[/target/i, these(s, ko), 0]]); ch(s, ti); res(s, '-3 resolved'); zones(s, 'exile'); offered(s, ko); costs(s, ko); cast(s, ko, 0, n(3, 'Swamp'), [], {}, 'exile'); s.show('Kodama cast'); lands(s); res(s, 'Kodama resolved'); ch(s, ko);
  },
  'R7c-077'() {
    const s = new S('R7c-077', [{ battlefield: ['Enduring Courage', ...n(6, 'Mountain')], hand: ['Roaming Throne', 'Sunset Strikemaster'] }, { battlefield: n(4, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const ec = bf(s, 'Enduring Courage'), rt = inz(s, 'Roaming Throne', 'hand'), ss = inz(s, 'Sunset Strikemaster', 'hand'); cast(s, rt, 0, n(4, 'Mountain')); res(s, 'Throne resolved', [[/type/i, (q) => { s.note(`runner: ${q.kind}: ${q.text}; Throne is in the ${s.zoneOf(rt)} while this is asked`); return q.options ? Math.max(0, q.options.findIndex((o) => /^Dog\b/.test(o))) : 'Dog'; }, 0]]); ch(s, rt); s.show('triggers'); each(s, 'Courage trigger resolved', [], () => ch(s, rt));
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, ec), 1]]); res(s, 'Kill resolved'); s.show('triggers'); zone(s, 'graveyard'); each(s, 'dies trigger resolved'); many(s, 'Enduring Courage'); cast(s, ss, 0, n(2, 'Mountain')); res(s, 'Strikemaster resolved'); s.show('triggers'); each(s, 'resolved'); ch(s, ss); abs(s, ss); use(s, ss, mana, 0, []); float(s); ch(s, ss);
  },
  'R7c-081'() {
    const s = new S('R7c-081', [{ battlefield: ['Mari, the Killing Quill', 'Elspeth, Storm Slayer'], library: ['Swamp'] }, { battlefield: ['Kodama of the West Tree'] }], { turn: 8 });
    const ma = bf(s, 'Mari, the Killing Quill'), es = bf(s, 'Elspeth, Storm Slayer'), ko = bf(s, 'Kodama of the West Tree', 1); if (!s.t.cards[es].counters.loyalty) counters(s, es, 'loyalty', 5); use(s, es, loy(-3), 0, [], [[/target/i, these(s, ko), 0]]); ch(s, es); res(s, '-3 resolved'); zones(s, 'graveyard'); s.show('trigger'); res(s, 'Mari trigger resolved'); zones(s, 'graveyard'); zones(s, 'exile'); seenBy(s, ko, 0);
    att(s, [ma]); ch(s, ma); blk(s); dmg(s); s.show('trigger'); cntHands(s); res(s, 'Mari damage trigger resolved', [[/hit|remove/i, (q) => { s.note(`runner: ${q.kind}: ${q.text}`); return q.among ? [ko] : q.options ? 0 : true; }, 0, true]]); zones(s, 'exile'); cntHands(s); zone(s, 'hand'); many(s, 'Treasure');
  },
  'R7c-085'() {
    const s = new S('R7c-085', [{ battlefield: ['Panoptic Projektor', 'High Market', ...n(2, 'Forest')], hand: ['Nantuko Vigilante'] }, { battlefield: ['Sol Ring'] }, { battlefield: ['Lab Relic'] }], { turn: 9 });
    const pp = bf(s, 'Panoptic Projektor'), hm = bf(s, 'High Market'), nv = inz(s, 'Nantuko Vigilante', 'hand'), sr = bf(s, 'Sol Ring', 1), lr = bf(s, 'Lab Relic', 2); use(s, pp, other, 0, []); res(s, 'Projektor ability resolved'); costs(s, nv, 0, { faceDown: 'morph' }); cast(s, nv, 0, [], [], { faceDown: 'morph' }); s.show('face-down spell cast'); lands(s); ch(s, pp); res(s, 'face-down spell resolved'); ch(s, nv);
    W(s, [[/target/i, tgts(s, sr, lr), 0, true]], () => { faceUp(s, nv, 0, n(2, 'Forest')); }); s.show('turned face up'); ch(s, nv); lands(s); abs(s, hm); use(s, hm, other, 0, [], [[/sacrifice/i, these(s, nv), 0]]); s.show('High Market activated'); zone(s, 'graveyard'); each(s, 'resolved', [], () => { lives(s); zones(s, 'graveyard'); });
  },
  'R7c-089'() {
    const s = new S('R7c-089', [{ command: ['Marisi, Breaker of the Coil'], battlefield: ['Dolmen Gate', 'Lab Bear', 'Lab Ox', 'Lab Elf'] }, { battlefield: ['Lab Dragon', 'Lab Bear', 'Lab Elf', 'Mountain'], hand: ['Lab Bolt'] }], { turn: 8 });
    const ma = cmd(s), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox'), el = bf(s, 'Lab Elf'), dr = bf(s, 'Lab Dragon', 1), ob = bf(s, 'Lab Bear', 1), oe = bf(s, 'Lab Elf', 1); att(s, [ma, be, ox]); blk(s, [[dr, ma], [ob, be]]); attempt(s, 'Opp casts Lab Bolt on Your Lab Bear', () => cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, these(s, be), 1]]));
    dmg(s); all(s); zones(s, 'graveyard'); s.show('trigger'); res(s, 'Marisi trigger resolved'); ch(s, oe); goto_(s, 9, 'beginning_of_combat'); tryNone(s); att(s, [[oe, 0]]); blk(s, [[el, oe]]); dmg(s); zones(s, 'graveyard');
  },
  'R7c-093'() {
    const s = new S('R7c-093', [{ command: ['Hearthhull, the Worldseed'], battlefield: ['Tireless Tracker', 'Sylvan Safekeeper', ...n(4, 'Forest')], hand: n(2, 'Mountain'), library: ['Lab Relic', 'Lab Rite'] }, { battlefield: n(2, 'Plains'), hand: ['Lab Exile'] }], { turn: 8 });
    const hh = cmd(s, 0, { charge: 5 }), tt = bf(s, 'Tireless Tracker'), sf = bf(s, 'Sylvan Safekeeper'), F = perms(s, 'Forest'), [m1, m2] = s.t.players[0].zones.hand; sick(s, hh); ch(s, hh); abs(s, sf); attempt(s, 'Safekeeper with target Hearthhull', () => use(s, sf, other, 0, [], [[/target/i, these(s, hh), 0], [/sacrifice/i, [F[0]], 0]])); s.note(`Forests on the battlefield: ${perms(s, 'Forest').length}`);
    abs(s, hh); use(s, hh, kw('station'), 0, [], [[/station|tap/i, [tt], 0]]); res(s, 'station resolved'); ch(s, hh); ch(s, tt); att(s, [hh]); cast(s, 'Lab Exile', 1, n(2, 'Plains'), [[/target/i, these(s, hh), 1]]); use(s, sf, other, 0, [], [[/target/i, these(s, hh), 0], [/sacrifice/i, [F[0]], 0]]); s.show('Safekeeper activated'); each(s, 'resolved', [], () => { lives(s); ch(s, hh); }); zones(s, 'graveyard'); blk(s); dmg(s); next(s, 'main2'); ch(s, hh);
    use(s, hh, says(/"land"/i), 0, [F[1]], [[/sacrifice/i, [F[2]], 0]]); s.show('Hearthhull ability activated'); lands(s); each(s, 'resolved', [], () => { lives(s); cntHands(s); }); for (const [m, w] of [[m1, 'first'], [m2, 'second']]) { play_(s, m, `plays the ${w} Mountain`); each(s, 'Tracker trigger resolved'); many(s, 'Clue'); }
    const third = s.t.players[0].zones.library.find((i) => s.name(i) === 'Forest'); s.setup({ type: 'move', seat: 0, iids: [third], to: 'hand' }); say(s, 'a third land is put into the hand only for the next try'); attempt(s, 'a third land', () => play_(s, third, 'plays a Forest'));
  },
  'R7c-097'() {
    const s = new S('R7c-097', [{ command: ['Atla Palani, Nest Tender'], battlefield: ['Urabrask the Hidden', 'It That Betrays', 'Plains'], hand: ['Shields of Velis Vel'], library: ['Forest', 'Lab Dragon'] }, { battlefield: ['Lab Ox', 'Forest', ...n(4, 'Swamp')], hand: ['Lab Kill'] }], { turn: 8 });
    const at = cmd(s), ur = bf(s, 'Urabrask the Hidden'), it = bf(s, 'It That Betrays'), ox = bf(s, 'Lab Ox', 1), of = bf(s, 'Forest', 1); sick(s, it); tapd(s, ox); tapd(s, of); say(s, "Opp's Forest is put tapped by set-up"); att(s, [it]); s.show('annihilator trigger'); cast(s, 'Shields of Velis Vel', 0, ['Plains'], [[/target/i, 'p0', 0]]); res(s, 'Shields resolved'); all(s);
    res(s, 'annihilator resolved', [[/sacrifice/i, these(s, ox, of), 1]]); s.show('triggers'); zones(s, 'graveyard'); each(s, 'Betrays trigger resolved'); ch(s, ox); ch(s, of); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, ur), 1]]); res(s, 'Kill resolved'); s.show('trigger'); zones(s, 'graveyard'); res(s, 'Atla trigger resolved'); lib(s, 0, 3); all(s); combat(s); blk(s); dmg(s);
  },
  'R7c-101'() {
    const s = new S('R7c-101', [{ battlefield: ['Leaf-Crowned Visionary', 'Timberwatch Elf', 'Swamp', ...n(3, 'Forest')], graveyard: ['Dwynen, Gilt-Leaf Daen'], hand: ['Abomination of Llanowar'], library: ['Forest'] }, { battlefield: ['Lab Elf', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], { turn: 8 });
    const lv = bf(s, 'Leaf-Crowned Visionary'), te = bf(s, 'Timberwatch Elf'), al = inz(s, 'Abomination of Llanowar', 'hand'); all(s); cast(s, al, 0, ['Swamp', ...n(2, 'Forest')]); s.show('Abomination cast'); res(s, 'Visionary trigger resolved', [[/pay/i, payWith(s, 1, ['Forest']), 0]]); lands(s); cntHands(s); res(s, 'Abomination resolved'); ch(s, al); ch(s, te);
    use(s, te, other, 0, [], [[/target/i, these(s, al), 0]]); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, lv), 1]]); res(s, 'Kill resolved'); ch(s, al); ch(s, te); res(s, 'Timberwatch ability resolved'); ch(s, al); say(s, 'beyond the play, for the last fact: Timberwatch Elf is put into exile by hand (one Elf fewer), then the table is put back'); const was = s.t; s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [te], to: 'exile' }] }, 'by hand: Timberwatch Elf goes to exile'); ch(s, al); s.t = was;
  },
  'R7c-105'() {
    const s = new S('R7c-105', [{ battlefield: [...n(7, 'Swamp'), 'Lab Bear', 'Lab Ox'], hand: ['The Meathook Massacre', 'Midgar, City of Mako'], library: ['Lab Relic', 'Lab Rite'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Ox'] }], { turn: 9 });
    const mm = inz(s, 'The Meathook Massacre', 'hand'), mi = inz(s, 'Midgar, City of Mako', 'hand'), ox = bf(s, 'Lab Ox'), oo = bf(s, 'Lab Ox', 2); costs(s, mm, 0, { x: 2 }); cast(s, mm, 0, n(4, 'Swamp'), [], { x: 2 }); lands(s); res(s, 'Massacre resolved'); res(s, 'enters trigger resolved'); ch(s, ox); ch(s, oo); zones(s, 'graveyard'); s.show('triggers'); each(s, 'dies trigger resolved', [], () => lives(s));
    costs(s, mi, 0, { half: 1 }); cast(s, mi, 0, n(3, 'Swamp'), [], { half: 1 }); s.show('Reactor Raid cast'); lands(s); cntHands(s); res(s, 'Reactor Raid resolved', [[/sacrifice/i, these(s, ox), 0, true]]); cntHands(s); s.show('trigger'); lives(s); zone(s, 'exile'); zone(s, 'graveyard'); res(s, 'dies trigger resolved'); lives(s); play_(s, mi, 'plays Midgar from exile'); ch(s, mi); s.show('Midgar played'); zone(s, 'exile');
  },
  'R7c-109'() {
    const s = new S('R7c-109', [{ command: ['Beorn the Fierce'], battlefield: ['Kodama of the West Tree', 'Lab Bear'], hand: ['Roaming Throne'], library: ['Lab Relic', 'Lab Rite'] }, {}, {}], { turn: 9 });
    const bo = cmd(s), ko = bf(s, 'Kodama of the West Tree'), rt = byHand(s, 'Roaming Throne', 0, [[/type/i, (q) => (q.options ? Math.max(0, q.options.findIndex((o) => /^Spirit\b/.test(o))) : 'Spirit'), 0]]); longThere(s, rt); all(s); next(s, 'beginning_of_combat', [[/target/i, these(s, rt), 0]]); s.show('Beorn trigger'); cntHands(s); res(s, 'Beorn trigger resolved'); all(s); cntHands(s); if (s.snap.stack.items.length) resAll(s);
    att(s, [[rt, 1], [ko, 2]]); blk(s); dmg(s); s.show('triggers'); each(s, 'Kodama trigger resolved', [[/search/i, 'Forest', 0, true]]); lands(s); lives(s);
  },
  'R7c-113'() {
    const s = new S('R7c-113', [{ command: ['Yedora, Grave Gardener'], battlefield: ['Tireless Tracker', 'Lab Ox', 'Forest'], hand: ['Yavimaya, Cradle of Growth'] }, { battlefield: ['Island', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], { turn: 8 });
    cmd(s); const ya = inz(s, 'Yavimaya, Cradle of Growth', 'hand'), fo = bf(s, 'Forest'), ox = bf(s, 'Lab Ox'), oi = bf(s, 'Island', 1), tt = bf(s, 'Tireless Tracker'); landNow(s, ya); ch(s, ya); ch(s, oi); abs(s, oi); s.show('Yavimaya played'); res(s, 'Tracker trigger resolved'); many(s, 'Clue'); const cl = bf(s, 'Clue');
    use(s, cl, other, 0, [fo, `${ya}:G`]); s.show('Clue sacrificed'); lands(s); cntHands(s); each(s, 'resolved', [], () => { ch(s, tt); cntHands(s); }); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, ox), 1]]); res(s, 'Kill resolved'); s.show('Yedora trigger'); res(s, 'Yedora trigger resolved', [[/return|face down/i, true, 0]]); ch(s, ox); seenBy(s, ox, 1); s.show('trigger'); res(s, 'Tracker trigger resolved'); many(s, 'Clue');
    abs(s, ox); use(s, ox, mana, 0, []); float(s); ch(s, ox); say(s, "beyond the play: Opp's Island is tapped for green"); const g = list(s, oi).findIndex((a) => mana(a) && /G/.test(JSON.stringify(a.effects))); if (g >= 0) use(s, oi, g, 1, []); float(s);
  },
  'R7c-117'() {
    const s = new S('R7c-117', [{ command: ['Captain Kirk, Boldly Going'], battlefield: ['U.S.S. Farragut, Bold Explorer', 'S.S. Botany Bay', ...n(2, 'Forest'), ...n(2, 'Island'), ...n(2, 'Plains')], graveyard: ['Lab Dragon'], hand: ['Colossal Clone Master'] }, {}], { turn: 6 });
    const ki = cmd(s), fa = bf(s, 'U.S.S. Farragut, Bold Explorer'), bb = bf(s, 'S.S. Botany Bay'), dr = inz(s, 'Lab Dragon', 'graveyard'), cm = inz(s, 'Colossal Clone Master', 'hand'); counters(s, fa, 'charge', 7); counters(s, bb, 'charge', 2); say(s, 'Your previous turn is turn 6: there Botany Bay exiles the Dragon on the engine itself'); abs(s, bb);
    use(s, bb, says(/graveyard/i), 0, []); res(s, 'Botany Bay ability resolved', [[/exile/i, these(s, dr), 0, true]]); zone(s, 'exile'); goto_(s, 8, 'main1'); ch(s, fa); ch(s, bb); cast(s, cm, 0, [...n(2, 'Forest'), ...n(2, 'Island'), ...n(2, 'Plains')]); res(s, 'Clone Master resolved', [[/copy/i, these(s, fa), 0, true]]); ch(s, cm); ch(s, fa); many(s, 'U.S.S. Farragut, Bold Explorer'); abs(s, cm);
    use(s, cm, kw('station'), 0, [], [[/station|tap/i, these(s, fa), 0]]); res(s, 'station of the copy resolved'); ch(s, cm); ch(s, fa); use(s, bb, kw('station'), 0, [], [[/station|tap/i, these(s, cm), 0]]); res(s, 'station of Botany Bay resolved'); ch(s, bb); ch(s, cm); att(s, [bb]); blk(s); dmg(s); res(s, 'Botany Bay trigger resolved'); zone(s, 'exile'); ch(s, dr); lives(s);
  },
  'R7c-121'() {
    const s = new S('R7c-121', [{ battlefield: ['Restless Vinestalk', 'Enduring Vitality', 'Lab Elf', ...n(3, 'Forest'), 'Island'] }, { battlefield: ['Lab Dragon', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], { turn: 8 });
    const rv = bf(s, 'Restless Vinestalk'), ev = bf(s, 'Enduring Vitality'), el = bf(s, 'Lab Elf'), dr = bf(s, 'Lab Dragon', 1); ch(s, rv); use(s, rv, other, 0, [...n(3, 'Forest'), 'Island', `${ev}:G`]); lands(s); ch(s, ev); res(s, 'Vinestalk ability resolved'); ch(s, rv); att(s, [rv], 1, [[/target/i, these(s, dr), 0]]); s.show('attack trigger'); res(s, 'attack trigger resolved', []); ch(s, dr);
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, ev), 1]]); res(s, 'Kill resolved'); zone(s, 'graveyard'); res(s, 'Vitality trigger resolved'); ch(s, ev); blk(s, [[dr, rv]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Dragon': 3 }), 0]]); ch(s, rv); zones(s, 'graveyard'); next(s, 'main2'); abs(s, el); abs(s, ev);
    prio(s, 0); const k = list(s, el).findIndex(mana); if (k >= 0) { s.use(el, k, 0, { pay: [], color: 'U' }); } else say(s, 'Lab Elf has no mana ability on the engine\'s list'); float(s); ch(s, el);
  },
  'R7c-125'() {
    const s = new S('R7c-125', [{ command: ['Arcades, the Strategist'], battlefield: ['Rune-Sealed Wall', ...n(2, 'Plains')], hand: ['Wall of Glare'] }, { battlefield: ['Lab Ox', 'Lab Elf'] }], { turn: 8 });
    cmd(s); const rw = bf(s, 'Rune-Sealed Wall'), wg = inz(s, 'Wall of Glare', 'hand'), ox = bf(s, 'Lab Ox', 1), el = bf(s, 'Lab Elf', 1); cast(s, wg, 0, n(2, 'Plains')); res(s, 'Wall of Glare resolved'); s.show('trigger'); cntHands(s); res(s, 'Arcades trigger resolved'); cntHands(s); ch(s, wg); att(s, [rw]); ch(s, rw); blk(s); dmg(s); attempt(s, 'surveil with the tapped Wall', () => use(s, rw, other, 0, []));
    goto_(s, 9, 'main1'); att(s, [ox, el], 0); blk(s, [[wg, ox], [wg, el]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Ox': 3, 'Lab Elf': 2 }), 0]]); zones(s, 'graveyard'); ch(s, wg);
  },
  'R7c-129'() {
    const s = new S('R7c-129', [{ command: ['Beorn the Fierce'], battlefield: ['Lab Bear', 'Lab Ox'] }, { battlefield: ['Lab Elf', ...n(2, 'Swamp')], hand: ['Lab Kill'] }, {}], { turn: 9 });
    const bo = cmd(s), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox'), el = bf(s, 'Lab Elf', 1); next(s, 'beginning_of_combat', [[/target/i, these(s, ox), 0]]); s.show('Beorn trigger'); cntHands(s); res(s, 'Beorn trigger resolved'); all(s); cntHands(s); att(s, [[ox, 1], [bo, 2], [be, 2]]); blk(s, [[el, ox]]); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, bo), 1]]); res(s, 'Kill resolved', [ZONE]); zone(s, 'command'); all(s);
    dmg(s, [[/divide|assign/i, dv(s, { 'Lab Elf': 1 }), 0]]); zones(s, 'graveyard'); goto_(s, 10, 'main1'); s.show('the next turn'); ch(s, ox); ch(s, be);
  },
  'R7c-133'() {
    const s = new S('R7c-133', [{ command: ['Ozai, the Phoenix King'], battlefield: ['The Soul Stone', 'Lab Elf', ...n(4, 'Swamp')], graveyard: ['Lab Dragon'] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const oz = cmd(s), st = bf(s, 'The Soul Stone'), el = bf(s, 'Lab Elf'), ox = bf(s, 'Lab Ox', 1), dr = inz(s, 'Lab Dragon', 'graveyard'), sw = perms(s, 'Swamp'), Z = () => { float(s); ch(s, oz); }; abs(s, st); att(s, [oz]); s.show('trigger'); res(s, 'firebending resolved'); Z(); prio(s, 0); for (const i of sw.slice(0, 3)) use(s, i, mana, 0, []); Z(); tryBlk(s, 'Lab Ox blocks Ozai', [[ox, oz]]); blk(s); Z(); dmg(s); Z();
    prio(s, 0); const stone = () => use(s, st, says(/harness|exile/i), 0, [], [[/exile/i, these(s, el), 0], [/pay|mana/i, true, 0]]); attempt(s, 'The Soul Stone with only the mana in the pool', stone); short(s); float(s); ch(s, st); ch(s, el); use(s, sw[3], mana, 0, []); float(s); stone(); s.show('Soul Stone activated'); Z(); ch(s, st); res(s, 'Soul Stone ability resolved'); ch(s, st); zone(s, 'exile'); zone(s, 'graveyard');
    goto_(s, 10, 'upkeep', [[/target/i, these(s, dr), 0]]); s.show('Your upkeep'); ch(s, st); res(s, 'Soul Stone trigger resolved'); ch(s, dr); zone(s, 'exile'); zone(s, 'graveyard');
  },
  'R7c-137'() {
    const s = new S('R7c-137', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Hardened Scales', 'Crawling Barrens', ...n(4, 'Swamp'), ...n(4, 'Forest')] }, {}], { turn: 8 });
    const sk = cmd(s), cb = bf(s, 'Crawling Barrens'), Y = [[/become/i, true, 0]]; use(s, cb, other, 0, n(4, 'Swamp')); res(s, 'first activation resolved', Y); ch(s, cb); use(s, cb, other, 0, n(4, 'Forest')); res(s, 'second activation resolved', Y); ch(s, cb); lands(s); att(s, [cb, sk]); blk(s); dmg(s); res(s, 'Skullbriar trigger resolved'); ch(s, sk); goto_(s, 9, 'upkeep'); ch(s, cb);
  },
  'R7c-141'() {
    const s = new S('R7c-141', [{ command: ['Voja, Jaws of the Conclave'], battlefield: ['Cemetery Prowler', ...n(2, 'Lab Elf'), ...n(2, 'Forest')], hand: ['Tireless Tracker', 'Sol Ring'], library: ['Lab Relic', 'Lab Rite'] }, { battlefield: ['Lab Ox'], graveyard: ['Rune-Sealed Wall', 'Forest'] }], { turn: 8 });
    const vo = cmd(s), cp = bf(s, 'Cemetery Prowler'), ox = bf(s, 'Lab Ox', 1), rw = inz(s, 'Rune-Sealed Wall', 'graveyard', 1), tt = inz(s, 'Tireless Tracker', 'hand'), sr = inz(s, 'Sol Ring', 'hand'); costs(s, tt); costs(s, sr); order(s, /Voja/, /Prowler/); att(s, [vo, cp]); s.show('triggers'); res(s, 'top trigger resolved', [[/exile/i, these(s, rw), 0]]); zones(s, 'exile'); cntHands(s); res(s, 'next trigger resolved'); all(s); cntHands(s);
    blk(s, [[ox, cp]]); dmg(s); ch(s, vo); ch(s, cp); zones(s, 'graveyard'); next(s, 'main2'); costs(s, sr); costs(s, tt); cast(s, sr, 0, []); s.show('Sol Ring cast'); lands(s); res(s, 'Sol Ring resolved'); cast(s, tt, 0, n(2, 'Forest')); lands(s); res(s, 'Tracker resolved'); ch(s, tt); ch(s, sr);
  },
  'R7c-145'() {
    const s = new S('R7c-145', [{ battlefield: ['Scythecat Cub', ...n(2, 'Swamp'), ...n(2, 'Forest')], hand: ['Binding the Old Gods', 'Swamp', 'Mountain'], library: ['Lab Relic', 'Lab Rite', 'Forest'] }, { battlefield: ['Lab Dragon', 'Lab Ox', 'Lab Elf'] }], { turn: 8 });
    const sc = bf(s, 'Scythecat Cub'), bi = inz(s, 'Binding the Old Gods', 'hand'), hs = inz(s, 'Swamp', 'hand'), hm = inz(s, 'Mountain', 'hand'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1), el = bf(s, 'Lab Elf', 1), C = [/target/i, these(s, sc), 0]; cast(s, bi, 0, [...n(2, 'Swamp'), ...n(2, 'Forest')]); res(s, 'Binding resolved', [[/target/i, these(s, dr), 0]]); ch(s, bi); res(s, 'chapter I resolved'); zones(s, 'graveyard');
    goto_(s, 10, 'main1', [C]); if (!s.snap.stack.items.length) s.show('main phase'); ch(s, bi); if (s.snap.stack.items.length) { s.show('chapter II'); res(s, 'chapter II resolved', [[/search/i, 'Forest', 0], C]); lands(s); each(s, 'Cub trigger resolved', [], () => ch(s, sc)); } W(s, [C], () => play_(s, hs, 'plays the Swamp')); s.show('landfall'); each(s, 'Cub trigger resolved', [], () => ch(s, sc));
    goto_(s, 12, 'main1'); ch(s, bi); if (s.snap.stack.items.length) { s.show('chapter III'); res(s, 'chapter III resolved'); } ch(s, bi); zone(s, 'graveyard'); W(s, [C], () => play_(s, hm, 'plays the Mountain')); s.show('landfall'); each(s, 'Cub trigger resolved', [], () => ch(s, sc)); att(s, [sc]); blk(s, [[ox, sc], [el, sc]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Ox': 1, 'Lab Elf': 1 }), 0]]); ch(s, sc); zones(s, 'graveyard');
  },
  'R7c-149'() {
    const s = new S('R7c-149', [{ battlefield: ['Forest'], hand: ["Nature's Claim"] }, {}, { battlefield: ['Sol Ring'] }, { battlefield: ['Forest'], hand: ["Nature's Claim"] }], { turn: 9 });
    const sr = bf(s, 'Sol Ring', 2), nc = inz(s, "Nature's Claim", 'hand'), nd = inz(s, "Nature's Claim", 'hand', 3); cast(s, nc, 0, ['Forest'], [[/target/i, these(s, sr), 0]]); who(s); up(s); s.act({ kind: 'pass', seat: 0 }, 'pass'); who(s); s.act({ kind: 'pass', seat: 1 }, 'pass'); who(s); use(s, sr, mana, 2, []); float(s); ch(s, sr); who(s); s.act({ kind: 'pass', seat: 2 }, 'pass'); who(s);
    cast(s, nd, 3, ['Forest'], [[/target/i, these(s, sr), 3]]); s.show("Dani's Claim cast"); who(s); for (let k = 0; k < 4; k++) { const pr = s.snap.stack.priority; s.note(`passes now: ${nm(s, pr)}; items on the stack: ${s.snap.stack.items.length}`); s.act({ kind: 'pass', seat: pr }, 'pass'); } s.show("after those passes"); s.note(`items on the stack: ${s.snap.stack.items.length}`); lives(s); zones(s, 'graveyard'); if (s.snap.stack.items.length > 1) res(s, "Dani's Claim resolved"); res(s, 'Your Claim is next'); lives(s); zones(s, 'graveyard');
  },
  'R7c-153'() {
    const s = new S('R7c-153', [{ battlefield: ['Shadow the Hedgehog', ...n(4, 'Mountain')], hand: ['Big Score', 'Lightning Bolt', 'Swamp'], library: ['Forest', 'Lab Relic', 'Lab Shrine'] }, { battlefield: [...n(2, 'Island'), ...n(2, 'Swamp')], hand: ['Lab No', 'Lab Kill'] }, {}, {}], { turn: 9 });
    const sh = bf(s, 'Shadow the Hedgehog'), bs = inz(s, 'Big Score', 'hand'), sw = inz(s, 'Swamp', 'hand'), [tr] = tokenSet(s, 'Treasure'); cast(s, bs, 0, [...n(3, 'Mountain'), `${tr}:R`], [[/discard/i, these(s, sw), 0]]); s.show('Big Score cast'); zone(s, 'graveyard'); lands(s); many(s, 'Treasure');
    attempt(s, 'Opp casts Lab No on Big Score', () => cast(s, 'Lab No', 1, n(2, 'Island'), [[/target/i, 'Big Score', 1]])); attempt(s, 'Opp casts Lab Kill on Shadow', () => cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, sh), 1]])); res(s, 'Big Score resolved'); zone(s, 'hand'); many(s, 'Treasure');
    cast(s, 'Lightning Bolt', 0, ['Mountain'], [[/target/i, 'p2', 0]]); s.show('Bolt cast'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, sh), 1]]); s.show('Kill cast'); res(s, 'Kill resolved'); s.show('trigger'); each(s, 'resolved', [], () => { zone(s, 'hand'); lives(s); }); zones(s, 'graveyard');
  },
  'R7c-157'() {
    const s = new S('R7c-157', [{ command: ['Arcades, the Strategist'], battlefield: ['Wall of Frost', 'Forest', ...n(5, 'Plains'), ...n(2, 'Island')], hand: ['The Pride of Hull Clade', 'Restricted Office'] }, { battlefield: ['Lab Dragon', 'Lab Ox', 'Lab Bear', ...n(2, 'Swamp'), ...n(2, 'Island')], hand: ['Lab Kill', 'Lab Bounce'] }], { turn: 8 });
    const pr = inz(s, 'The Pride of Hull Clade', 'hand'), ro = inz(s, 'Restricted Office', 'hand'), wf = bf(s, 'Wall of Frost'); costs(s, pr); cast(s, pr, 0, ['Forest', ...n(2, 'Island'), 'Plains']); s.show('Pride cast'); lands(s); s.note(`its mana value: ${s.t.defs[s.t.cards[pr].defId].manaValue}`); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, wf), 1]]); res(s, 'Kill resolved'); res(s, 'Pride resolved'); ch(s, pr);
    costs(s, ro, 0, { half: 0 }); cast(s, ro, 0, n(4, 'Plains'), [], { half: 0 }); s.show('Restricted Office cast'); lands(s); res(s, 'Office resolved'); ch(s, ro); s.show('trigger'); res(s, 'Office trigger resolved'); zones(s, 'graveyard'); ch(s, pr); cast(s, 'Lab Bounce', 1, n(2, 'Island'), [[/target/i, these(s, pr), 1]]); res(s, 'Bounce resolved'); zone(s, 'hand'); costs(s, pr);
  },
  'R7c-161'() {
    const s = new S('R7c-161', [{ battlefield: ['Drakuseth, Maw of Flames', 'Ancient Copper Dragon', ...n(2, 'Mountain')], hand: ['Abrade'] }, { battlefield: ['Lab Dragon', 'Lab Ox', 'Sol Ring', ...n(2, 'Island')], hand: ['Lab Bounce'] }], { turn: 8 });
    const dk = bf(s, 'Drakuseth, Maw of Flames'), ac = bf(s, 'Ancient Copper Dragon'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); die(s, 8); att(s, [dk, ac], 1, [[/target/i, tgts(s, dr, [ox, 'p1']), 0, true]]); s.show('trigger'); cast(s, 'Abrade', 0, n(2, 'Mountain'), [[/target/i, these(s, dr), 0], [/choose/i, { modes: [0] }, 0]]); s.show('Abrade cast'); res(s, 'Abrade resolved'); ch(s, dr);
    cast(s, 'Lab Bounce', 1, n(2, 'Island'), [[/target/i, these(s, ox), 1]]); res(s, 'Bounce resolved'); zone(s, 'hand', 1); res(s, 'Drakuseth trigger resolved'); lives(s); ch(s, dr); zones(s, 'graveyard'); blk(s); dmg(s); res(s, 'Copper Dragon trigger resolved'); s.note(`Treasures: ${perms(s, 'Treasure').length}`); all(s, 1);
  },
  'R7c-165'() {
    const s = new S('R7c-165', [{ command: ['Marisi, Breaker of the Coil'], battlefield: ['Lab Bear', ...n(4, 'Plains')], hand: ["Akroma's Will"] }, { battlefield: ['Lab Ox', 'Lab Elf', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], { turn: 8 });
    const ma = cmd(s), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox', 1), el = bf(s, 'Lab Elf', 1); att(s, [ma, be]); cast(s, "Akroma's Will", 0, n(4, 'Plains'), [[/choose/i, { modes: [0, 1] }, 0]]); s.show('Will cast'); lands(s); attempt(s, 'Opp casts Lab Kill on Marisi', () => cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, ma), 1]])); res(s, 'Will resolved'); ch(s, ma); ch(s, be);
    tryBlk(s, 'Lab Ox blocks Lab Bear', [[ox, be]]); blk(s); dmg(s); s.show('triggers'); each(s, 'resolved', [], () => { ch(s, ox); ch(s, el); }); dmg(s); s.show('triggers'); each(s, 'resolved', [], () => { ch(s, ox); ch(s, el); }); lives(s); goto_(s, 9, 'beginning_of_combat'); tryNone(s); tryAtt(s, 'only Lab Ox attacks', [[ox, 0]]); att(s, [[ox, 0], [el, 0]]);
  },
  'R7c-169'() {
    const s = new S('R7c-169', [{ command: ['Tannuk, Steadfast Second'], battlefield: n(5, 'Mountain'), hand: ['Skitterbeam Battalion'] }, { battlefield: n(2, 'Mountain'), hand: ['Spikefield Hazard', 'Lab Bolt'] }], { turn: 8 });
    const sb = inz(s, 'Skitterbeam Battalion', 'hand'); costs(s, sb); costs(s, sb, 0, { alt: 'prototype' }); cast(s, sb, 0, n(5, 'Mountain'), [], { alt: 'prototype' }); s.show('Battalion cast'); lands(s); res(s, 'Battalion resolved'); ch(s, sb); s.show('trigger'); cast(s, 'Spikefield Hazard', 1, ['Mountain'], [[/target/i, these(s, sb), 1]]); res(s, 'Hazard resolved'); ch(s, sb);
    cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, these(s, sb), 1]]); res(s, 'Bolt resolved'); zones(s, 'exile'); zones(s, 'graveyard'); res(s, 'Battalion trigger resolved'); all(s); const T = mineAll(s).filter((i) => s.t.cards[i].isToken); s.note(`tokens: ${T.length}; on the stack: ${s.snap.stack.items.length}`); if (T.length) { att(s, T); blk(s); dmg(s); }
  },
  'R7c-173'() {
    const s = new S('R7c-173', [{ command: ['Goro-Goro and Satoru'], battlefield: ['Lab Bear', 'Lab Elf', 'Island', ...n(4, 'Swamp')], graveyard: ['Nether Traitor'], hand: ['Otawara, Soaring City'] }, { battlefield: n(4, 'Swamp'), hand: ['Lab Wrath'] }, { battlefield: ['Kodama of the West Tree'] }, { battlefield: ['Lab Ox'] }], { turn: 9 });
    const gg = cmd(s), ot = inz(s, 'Otawara, Soaring City', 'hand'), nt = inz(s, 'Nether Traitor', 'graveyard'); fromEnd(s, 10, 1, 'main1'); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); abs(s, ot); use(s, ot, other, 0, ['Island', ...n(2, 'Swamp')], [[/target/i, these(s, gg), 0]], { zone: 'hand' }); s.show('channel activated'); lands(s); zone(s, 'graveyard');
    res(s, 'channel resolved', [[/command zone/i, false, 0]]); zone(s, 'hand'); zone(s, 'command'); s.show('stack now'); res(s, 'Wrath resolved'); s.show('triggers'); zones(s, 'graveyard'); res(s, 'first Traitor trigger resolved', [[/pay/i, payWith(s, 1, ['Swamp']), 0]]); lands(s); ch(s, nt); res(s, 'second Traitor trigger resolved', [[/pay/i, false, 0]]); ch(s, nt); lands(s); all(s);
  },
  'R7c-177'() {
    const s = new S('R7c-177', [{ battlefield: n(2, 'Swamp'), hand: ['Overlord of the Balemurk'], library: ['Avatar Roku, Firebender', 'Sunset Strikemaster', 'Mountain', 'Swamp'] }, { battlefield: ['Lab Ox', ...n(4, 'Swamp')], hand: ['Lab Wrath'] }], { turn: 8 });
    const ob = inz(s, 'Overlord of the Balemurk', 'hand'), ss = s.t.players[0].zones.library[1]; costs(s, ob); cast(s, ob, 0, n(2, 'Swamp'), [], { alt: 'impending' }); lands(s); s.show('Overlord cast'); res(s, 'Overlord resolved'); ch(s, ob); res(s, 'enters trigger resolved', [[/return/i, these(s, ss), 0, true]]); zone(s, 'graveyard'); zone(s, 'hand');
    next(s, 'beginning_of_combat'); tryAtt(s, 'Overlord attacks', [[ob, 1]]); next(s, 'end'); s.show('end step'); res(s, 'end step trigger resolved'); ch(s, ob); goto_(s, 9, 'main1'); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); res(s, 'Wrath resolved'); ch(s, ob); zones(s, 'graveyard');
  },
  'R7c-181'() {
    const s = new S('R7c-181', [{ command: ['Arcades, the Strategist'], battlefield: ['Forest', 'Plains', 'Island'], graveyard: ['Wall of Frost', 'Lab Relic'], hand: ['Cosmic Rebirth'], library: ['Swamp'] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    cmd(s); const wf = inz(s, 'Wall of Frost', 'graveyard'), ox = bf(s, 'Lab Ox', 1); fromEnd(s, 9, 1, 'main1'); att(s, [ox], 0); cast(s, 'Cosmic Rebirth', 0, ['Forest', 'Plains', 'Island'], [[/target/i, these(s, wf), 0]]); s.show('Rebirth cast'); res(s, 'Rebirth resolved', [[/battlefield/i, (q) => { s.note(`runner: ${q.kind}: ${q.text}`); return q.options ? Math.max(0, q.options.findIndex((o) => /battlefield/i.test(o))) : q.among ? [wf] : true; }, 0]]); lives(s); ch(s, wf); s.show('trigger'); cntHands(s);
    res(s, 'Arcades trigger resolved'); zone(s, 'hand'); blk(s, [[wf, ox]]); s.show('trigger'); res(s, 'Frost trigger resolved'); dmg(s); ch(s, wf); zones(s, 'graveyard');
  },
  'R7c-185'() {
    const s = new S('R7c-185', [{ command: ['Toph, the First Metalbender'], battlefield: ['Haywire Mite', ...n(2, 'Forest'), ...n(2, 'Mountain'), 'Plains'], hand: ['Annie Joins Up'] }, { battlefield: ['Lab Dragon', 'Sol Ring'] }], { turn: 8 });
    const tm = cmd(s), hm = bf(s, 'Haywire Mite'), dr = bf(s, 'Lab Dragon', 1), sr = bf(s, 'Sol Ring', 1); ch(s, hm); ch(s, sr); cast(s, 'Annie Joins Up', 0, ['Forest', ...n(2, 'Mountain'), 'Plains']); res(s, 'Annie resolved', [[/target/i, these(s, dr), 0, true]]); s.show('trigger'); each(s, 'resolved'); zones(s, 'graveyard');
    next(s, 'end', [[/target/i, these(s, hm), 0, true]]); s.show('end step'); each(s, 'earthbend resolved', [], () => ch(s, hm)); goto_(s, 9, 'main1'); ch(s, hm); use(s, hm, other, 0, ['Forest'], [[/target/i, these(s, sr), 0]]); s.show('Mite activated'); zone(s, 'graveyard'); each(s, 'resolved', [], () => { lives(s); zones(s, 'exile'); zone(s, 'graveyard'); }); ch(s, hm); lands(s);
  },
  'R7c-s025'() {
    const s = new S('R7c-s025', [{ command: ['Arcades, the Strategist'], battlefield: ['Wall of Frost', 'Rune-Sealed Wall', ...n(5, 'Plains'), ...n(2, 'Island'), ...n(2, 'Forest')], graveyard: ['Wall of Glare', 'Lab Elf', 'Lab Dragon', 'Lab Relic'], hand: ['Dusk'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Bear'] }], { turn: 9 });
    cmd(s); const dd = inz(s, 'Dusk', 'hand'); costs(s, dd, 0, { half: 0 }); costs(s, dd, 0, { half: 1 }); attempt(s, 'Dawn from the hand', () => cast(s, dd, 0, [...n(3, 'Plains'), ...n(2, 'Forest')], [], { half: 1 })); cast(s, dd, 0, [...n(2, 'Plains'), ...n(2, 'Island')], [], { half: 0 }); s.show('Dusk cast'); lands(s); res(s, 'Dusk resolved', [ZONE]); zone(s, 'command'); zones(s, 'graveyard');
    costs(s, dd); costs(s, dd, 0, { alt: 'aftermath' }); offered(s, dd); cast(s, dd, 0, [...n(3, 'Plains'), ...n(2, 'Forest')], [], { alt: 'aftermath', half: 1 }, 'graveyard'); s.show('Dawn cast'); lands(s); res(s, 'Dawn resolved'); zone(s, 'hand'); zone(s, 'graveyard'); zone(s, 'exile');
  },
  'R7c-193'() {
    const s = new S('R7c-193', [{ command: ['Kolodin, Triumph Caster'], battlefield: ['Thunderhawk Gunship', ...n(5, 'Plains'), ...n(4, 'Mountain')], hand: ['Knight Paladin', 'Surgehacker Mech'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Ox'] }, {}], { turn: 9 });
    const ko = cmd(s), tg = bf(s, 'Thunderhawk Gunship'), kp = inz(s, 'Knight Paladin', 'hand'), sm = inz(s, 'Surgehacker Mech', 'hand'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 2); cast(s, kp, 0, n(5, 'Plains')); res(s, 'Knight resolved'); s.show('triggers'); each(s, 'resolved', [], () => lives(s)); ch(s, kp); cast(s, sm, 0, n(4, 'Mountain')); res(s, 'Mech resolved', [[/target/i, these(s, dr), 0]]); s.show('triggers'); each(s, 'resolved', [[/target/i, these(s, dr), 0]]); zones(s, 'graveyard'); ch(s, sm); ch(s, tg);
    use(s, tg, kw('crew'), 0, [], [[/crew|tap/i, these(s, ko), 0]]); ch(s, ko); res(s, 'crew resolved'); ch(s, tg); att(s, [[sm, 1], [kp, 2], [tg, 3]]); s.show('trigger'); res(s, 'Gunship trigger resolved'); all(s); tryBlk(s, 'Lab Ox blocks Knight Paladin', [[ox, kp]]); blk(s); dmg(s);
  },
  'R7c-197'() {
    const s = new S('R7c-197', [{ command: ['Henzie "Toolbox" Torre'], battlefield: ['Vaultborn Tyrant', ...n(7, 'Swamp')], hand: ['Archon of Cruelty'] }, { battlefield: ['Lab Ox'], hand: ['Forest'] }, { battlefield: ['Lab Bear'], hand: ['Mountain'] }], { turn: 9 });
    cmd(s); const ac = inz(s, 'Archon of Cruelty', 'hand'), L = () => { lives(s); cntHands(s); }; costs(s, ac); costs(s, ac, 0, { alt: 'blitz' }); cast(s, ac, 0, n(7, 'Swamp'), [], { alt: 'blitz' }); s.show('Archon cast'); lands(s); res(s, 'Archon resolved', [[/which opponent|target/i, ['p1'], 0]]); ch(s, ac); s.show('triggers'); each(s, 'resolved', [], L); zones(s, 'graveyard');
    att(s, [[ac, 2]], 2, [[/which opponent|target/i, ['p2'], 0]]); s.show('trigger'); each(s, 'resolved', [], L); blk(s); dmg(s); next(s, 'end'); s.show('end step'); each(s, 'resolved', [], L); zones(s, 'graveyard'); all(s);
  },
  'R7c-201'() {
    const s = new S('R7c-201', [{ battlefield: ["Dragonhawk, Fate's Tempest", 'Old Gnawbone', 'Lab Bear'], hand: ['Forest'], library: ['Lightning Bolt', 'Mountain', 'Forest'] }, {}, {}], { turn: 9 });
    const dh = bf(s, "Dragonhawk, Fate's Tempest"), og = bf(s, 'Old Gnawbone'), hf = inz(s, 'Forest', 'hand'), [lb, mt] = s.t.players[0].zones.library; play_(s, hf, 'before the play: plays a Forest, the land for the turn'); tapd(s, hf); say(s, 'that Forest is put tapped, so that all lands are tapped'); att(s, [[dh, 1], [og, 2]]); s.show('trigger'); res(s, 'Dragonhawk trigger resolved'); zone(s, 'exile'); blk(s); dmg(s); s.show('triggers'); each(s, 'Gnawbone trigger resolved', [], () => s.note(`Treasures: ${perms(s, 'Treasure').length}`));
    next(s, 'main2'); offered(s, mt); attempt(s, 'the exiled Mountain', () => play_(s, mt, 'plays the exiled Mountain')); costs(s, lb); cast(s, lb, 0, [`${bf(s, 'Treasure')}:R`], [[/target/i, 'p1', 0]], {}, 'exile'); s.note(`Treasures: ${perms(s, 'Treasure').length}`); res(s, 'Bolt resolved'); lives(s); next(s, 'end'); s.show('end step'); res(s, 'end step trigger resolved'); lives(s); zone(s, 'exile'); offered(s, mt); attempt(s, 'the exiled Mountain in the end step', () => play_(s, mt, 'plays the exiled Mountain'));
    goto_(s, 12, 'main1'); say(s, 'beyond the play: Your next turn, with no land played yet'); attempt(s, 'the exiled Mountain in Your next turn', () => play_(s, mt, 'plays the exiled Mountain')); zone(s, 'exile');
  },
  'R7c-205'() {
    const s = new S('R7c-205', [{ command: ['Tyvar the Bellicose'], battlefield: ['Leyline of Abundance', 'Llanowar Elves', 'Elvish Mystic', ...n(6, 'Forest')], hand: ['Leaf-Crowned Visionary'] }, {}], { turn: 8 });
    const tv = cmd(s), le = bf(s, 'Llanowar Elves'), em = bf(s, 'Elvish Mystic'), ly = bf(s, 'Leyline of Abundance'), lv = inz(s, 'Leaf-Crowned Visionary', 'hand'), F = perms(s, 'Forest'); cast(s, lv, 0, [le]); float(s); s.show('Visionary cast'); lands(s); for (let k = 0; k < 3 && s.snap.stack.items.length; k++) { res(s, `resolved (${k + 1})`); ch(s, le); } ch(s, lv);
    if (s.zoneOf(lv) !== 'battlefield') say(s, 'Visionary is not on the battlefield'); prio(s, 0); attempt(s, 'only to see what they make: the Mystic and the six Forests tapped by hand', () => { use(s, em, mana, 0, []); float(s); for (const f of F) use(s, f, mana, 0, []); float(s); return true; }); abs(s, ly); say(s, 'the Mystic and the six Forests are tapped as the ability is paid for'); use(s, ly, other, 0, [em, ...F]); float(s); lands(s); s.show('Leyline activated'); each(s, 'resolved', [], () => { ch(s, em); }); all(s);
  },
  'R7c-209'() {
    const s = new S('R7c-209', [{ battlefield: ['Monument to Endurance', 'Connecting the Dots', ...n(6, 'Mountain')], hand: ['Big Score', 'Island'], library: ['Lab Relic', 'Lab Shrine', 'Forest'] }, {}, {}, {}], { turn: 9 });
    const cd = bf(s, 'Connecting the Dots'), il = inz(s, 'Island', 'hand'), M = (re) => (q) => { s.note(`runner: ${q.kind}, offered: ${(q.options ?? []).map((o, i) => `${o}${q.unavailable?.[i] ? ` (off: ${q.unavailable[i]})` : ''}`).join(' | ')}`); const k = Math.max(0, (q.options ?? []).findIndex((o) => re.test(o))); return q.kind === 'choose_modes' ? [String(k)] : k; }; const L = () => { lives(s); cntHands(s); s.note(`Treasures: ${perms(s, 'Treasure').length}`); };
    cast(s, 'Big Score', 0, n(4, 'Mountain'), [[/discard \d/i, these(s, il), 0], [/choose/i, M(/loses 3/), 0]]); s.show('Big Score cast'); res(s, 'Monument trigger resolved', []); L(); res(s, 'Big Score resolved'); L(); zone(s, 'hand');
    let t = 0; use(s, cd, other, 0, n(2, 'Mountain'), [[/choose/i, (q) => { t++; const re = t === 1 ? /draw a card/i : /treasure/i; return M(re)(q); }, 0, true]]); s.show('Dots activated'); lands(s); zone(s, 'hand'); each(s, 'resolved', [], L); zone(s, 'hand'); many(s, 'Treasure'); zone(s, 'graveyard');
  },
  'R7c-213'() {
    const s = new S('R7c-213', [{ battlefield: ['Dorothea, Vengeful Victim', 'Windreader Sphinx', 'Aang, Swift Savior', ...n(2, 'Island'), 'Plains'] }, {}], { turn: 8 });
    const dv_ = bf(s, 'Dorothea, Vengeful Victim'), ws = bf(s, 'Windreader Sphinx'), aa = bf(s, 'Aang, Swift Savior'), Y = [[/draw/i, true, 0, true]]; att(s, [dv_, ws, aa]); s.show('triggers'); for (let k = 0; k < 6 && s.snap.stack.items.length; k++) { res(s, `attack trigger resolved (${k + 1})`, Y); cntHands(s); } blk(s); dmg(s); ch(s, dv_); next(s, 'end_of_combat'); s.show('end of combat'); if (s.snap.stack.items.length) res(s, 'delayed trigger resolved'); zone(s, 'graveyard'); ch(s, dv_);
    next(s, 'main2'); costs(s, dv_); offered(s, dv_); cast(s, dv_, 0, [...n(2, 'Island'), 'Plains'], [[/target|enchant/i, these(s, aa), 0]], { alt: 'disturb' }, 'graveyard'); s.show('Retribution cast'); lands(s); res(s, 'Retribution resolved'); ch(s, dv_); ch(s, aa); goto_(s, 10, 'main1'); att(s, [aa]); s.show('triggers'); for (let k = 0; k < 6 && s.snap.stack.items.length; k++) { res(s, `attack trigger resolved (${k + 1})`, Y); cntHands(s); } all(s); combat(s); blk(s); dmg(s); next(s, 'end_of_combat'); s.show('end of combat'); if (s.snap.stack.items.length) res(s, 'delayed trigger resolved'); all(s); zone(s, 'graveyard');
  },
  'R7c-217'() {
    const s = new S('R7c-217', [{ battlefield: ['Ugin, the Ineffable', 'Oswald Fiddlebender', ...n(4, 'Plains')], hand: ['Unidentified Hovership'], library: ['Lightning Bolt', 'Lab Relic', 'Surgehacker Mech'] }, { battlefield: ['Lab Bear', ...n(2, 'Swamp')], hand: ['Lab Kill'] }, { battlefield: ['Lab Ox'], library: ['Forest', 'Lab Elf'] }], { turn: 9 });
    const ug = bf(s, 'Ugin, the Ineffable'), of = bf(s, 'Oswald Fiddlebender'), uh = inz(s, 'Unidentified Hovership', 'hand'), ox = bf(s, 'Lab Ox', 2), be = bf(s, 'Lab Bear', 1), lb = s.t.players[0].zones.library[0], sm = s.t.players[0].zones.library[2], el = s.t.players[2].zones.library[1]; if (!s.t.cards[ug].counters.loyalty) counters(s, ug, 'loyalty', 4); costs(s, uh); cast(s, uh, 0, n(3, 'Plains')); lands(s); res(s, 'Hovership resolved', [[/target/i, these(s, ox), 0]]); res(s, 'its trigger resolved', []); zones(s, 'exile');
    use(s, ug, loy(1), 0, []); ch(s, ug); res(s, '+1 resolved'); all(s); zone(s, 'exile'); for (const k of [0, 1, 2]) seenBy(s, lb, k); const sp = mineAll(s).find((i) => s.t.cards[i].isToken); use(s, of, other, 0, ['Plains'], [[/sacrifice/i, these(s, uh), 0]]); s.show('Oswald activated'); zone(s, 'graveyard'); res(s, 'Hovership leaves trigger resolved', [[/manifest|dread|face down/i, these(s, el), 2, true]]); zones(s, 'exile'); zone(s, 'graveyard', 2); all(s, 2); seenBy(s, el, 0); seenBy(s, el, 2);
    res(s, "Oswald's ability resolved", [[/search/i, these(s, sm), 0], [/target/i, these(s, be), 0]]); ch(s, sm); s.show('trigger'); res(s, 'Mech trigger resolved', []); zones(s, 'graveyard'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, sp), 1]]); res(s, 'Kill resolved'); s.show('trigger'); res(s, 'token trigger resolved'); zone(s, 'hand'); zone(s, 'exile');
  },
});
