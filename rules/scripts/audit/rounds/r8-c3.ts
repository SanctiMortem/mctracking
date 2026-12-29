// @ts-nocheck
/** Audit round 8, chunk c3: transcripts of the described plays. `npx tsx <this file> R8c-00N …` plays some, without ids all. */
import { Stage, play, STOCK, n, bf, perms, seenBy, topSeen, offered } from '../runnerKit';
import { STEPS } from '@/game/types';
import { altCosts } from '../../../engine/altCosts';
import { withGrantedAbilities } from '../../../engine/statics';
import { predefinedTokenDef } from '../../../engine/tokens';
import { applyOverlay } from '../../../state/overlay';
import { landsLeft } from '../../../engine/timing';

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
    const has = p && q && this.rules.some((r) => (r.always || !r.used) && (r.seat === undefined || r.seat === p.seat) && (typeof r.when === 'string' ? q.text.includes(r.when) : r.when.test(q.text)));
    // An answer that names cards is ready and the engine first asks whether to do it at all: yes (the names wait for the next question).
    const first = p && q && say === undefined && this.rules.find((r) => (r.always || !r.used) && (r.seat === undefined || r.seat === p.seat) && (typeof r.when === 'string' ? q.text.includes(r.when) : r.when.test(q.text)));
    if (first && q.kind === 'may' && typeof first.say !== 'boolean' && typeof first.say !== 'function') { first.yes = true; return super.reply(true); }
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
  const mine = asks.map(([when, say, seat, always]) => ({ when: String(when) === '/target/i' ? /target|which (player|opponent)/i : when, say, seat, always }));
  s.rules.unshift(...mine);
  f();
  s.rules = s.rules.filter((r) => !mine.includes(r));
  for (const r of mine) if (!r.used && !r.yes) s.note(`runner: an answer was ready for a question like ${r.when}, but no such question came up here`);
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
const each = (s, title, asks = [], see = () => {}) => W(s, asks, () => { for (let k = 0; k < 14 && s.t.players.filter((p) => !p.lost).length > 1 && s.snap?.stack.items.length && !s.crashed && !s.snap?.stuck; k++) { res(s, `${title} (${k + 1})`); see(); } });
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
const downBf = (s, name, seat = 0, how) => { const iid = inz(s, name, 'hand', seat); s.setup({ type: 'move', seat, iids: [iid], to: 'battlefield', faceDown: true }); if (how) { const r = s.t.rules, o = r.overlay; s.t = { ...s.t, rules: { ...r, overlay: { ...o, castOf: { ...o.castOf, [iid]: { from: 'hand', faceDown: how, manaSpent: 3 } } } } }; } return iid; };
const onTop = (s, iid, title = 'resolved') => res(s, title);
const say = (s, l) => s.note(`runner: ${l}`);
/** The same with these sources, by name. */
const payWith = (s, x, names) => (q) => (q.kind === 'number' ? x : q.kind === 'pay' ? { sources: s.sources(names, q.seat) } : q.kind === 'may' ? true : 0);
const phased = (s) => s.note(`phased out: ${s.t.players.map((p) => `${p.name}: ${(p.zones.phased ?? []).map((i) => s.name(i)).join(', ') || 'nothing'}`).join('; ')}`);
/** The one of these words, whatever way it is offered (a list of cards, options, or a yes first). */
const pick = (s, re) => (q) => { if (q.kind === 'may') return true; const ids = q.among ?? q.cards ?? [], l = q.options ?? ids.map((i) => s.label(i)); s.note(`runner: offered: ${l.join(' | ')}`); const k = l.findIndex((x) => re.test(x)); if (k < 0) s.note(`runner: nothing offered fits ${re}`); return q.options ? Math.max(0, k) : k < 0 ? [] : [ids[k]]; };

/** A division by names: what each one named gets; the rest goes to the first part not named. */
const dv = (s, want) => (q) => { if (!q.parts) return q.kind === 'may' ? true : 0; let left = q.total; const out = q.parts.map((p) => { const k = Object.keys(want).find((w) => p.label.startsWith(w)); const v = k ? want[k] : null; if (v != null) left -= v; return v; }); const at = out.findIndex((x) => x === null); return out.map((x, i) => (x !== null ? x : i === at ? left : 0)); };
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
const opt = (s, re) => (q) => { if (!q.options) return q.kind === 'may' || q.kind === 'pay' ? true : 0; s.note(`runner: offered: ${q.options.join(' | ')}`); return Math.max(0, q.options.findIndex((o) => re.test(o))); };
const ZONE = [/command zone/i, true, undefined, true];
/** The card whose name begins so, wherever this seat has it (two-faced cards carry both names). */
const like = (s, name, z = 'battlefield', seat = 0) => s.t.players[seat].zones[z].find((i) => s.name(i).startsWith(name));
/** While a question is open: an answer that may be refused. If the engine takes it, the table is put back to the open question. */
const tryAns = (s, words, answer) => { const was = s.t, seat = s.snap.pending.seat; s.note(`runner: a try: ${words}`); const ok = s.act({ kind: 'answer', seat, answer }, `answers: ${words}`); s.note(`runner: the engine ${ok ? 'took it' : 'did not take it'}`); if (ok) { s.show('after the try'); s.t = was; s.lastStack = ''; s.note('runner: the table is put back to the question'); } };
/** Objects by id (a spell on the stack also by its card), in the form the question wants, a yes to whatever is asked first; what is offered is printed. */
const these = (s, ...ids) => (q) => {
  if (q.kind === 'may' || q.kind === 'pay') return q.kind === 'pay' ? s.payFor(q) : true;
  if (q.kind === 'number') return ids.length;
  const l = q.among ?? q.cards ?? q.options ?? [];
  s.note(`runner: offered: ${l.map((i) => s.label(i)).join(', ') || 'nothing'}`);
  if (q.options) return Math.max(0, q.options.findIndex((o) => ids.some((i) => s.t.cards[i] && o.includes(s.name(i).split(' // ')[0]))));
  const got = ids.map((i) => (l.includes(i) ? i : s.t.cards[i] ? l.find((x) => !s.t.cards[x] && !/^p\d$/.test(x) && s.label(x) === s.name(i)) : undefined));
  ids.forEach((i, k) => { if (!got[k]) s.note(`runner: ${s.t.cards[i] ? s.name(i) : s.label(i)} is not among what is offered`); });
  const top = got.filter(Boolean);
  return q.kind === 'dig' || q.kind === 'order_library' ? { top, away: l.filter((i) => !top.includes(i)) } : top;
};
/** One answer after the other for questions of the same words. */
const seq = (...says) => { let k = 0; return (q) => says[Math.min(k++, says.length - 1)](q); };
/** Something beside the table, set up by hand (a permission a card gave on an earlier turn). */
const ov = (s, e, words) => { s.t = { ...s.t, rules: { ...s.t.rules, overlay: applyOverlay(s.t.rules.overlay, e) } }; s.note(`setup beside the table: ${words}`); };
/** Creature tokens with words of their own, there since earlier turns (set-up only: nothing triggers). */
const tokX = (s, name, typeLine, colors, power, toughness, keywords = [], count = 1, seat = 0) => { const had = new Set(perms(s, name, seat)); s.setup({ type: 'token_create', seat, def: { ...lab(name, `Token ${typeLine}`, '', 0, colors, { power: String(power), toughness: String(toughness), oracleText: keywords.join(', ') }), id: `token:custom:${name}${keywords.length ? `:kw=${keywords.join('|')}` : ''}` }, count }); return perms(s, name, seat).filter((i) => !had.has(i)); };
const life = (s, seat, to) => s.setup({ type: 'life', seat, delta: to - s.t.players[seat].life });
/** The effects that last beside the cards, as the engine keeps them. */
const fx = (s) => s.note(`lasting effects on record: ${JSON.stringify({ effects: s.snap?.overlay.effects, players: s.snap?.overlay.playerEffects }, (_, v) => (typeof v === 'string' && s.t.cards[v] ? s.name(v) : v))?.slice(0, 900)}`);
/** The option of these words; what is offered is printed. */
const say1 = (s, re) => (q) => { if (!q.options) return q.kind === 'may' ? true : 0; s.note(`runner: offered: ${q.options.join(' | ')}`); const k = q.options.findIndex((o) => re.test(o)); if (k < 0) s.note(`runner: no option fits ${re}`); return q.kind === 'choose_modes' ? [String(Math.max(0, k))] : Math.max(0, k); };
/** A spell that may be refused, with this target. */
const tryCast = (s, words, card, seat, target, pay, how = {}, from) => attempt(s, words, () => cast(s, card, seat, pay, [[/target/i, these(s, target), seat]], how, from));
const tryLand = (s, iid) => attempt(s, `playing ${s.name(iid)} from the ${s.zoneOf(iid)}`, () => landNow(s, iid));
/** Of what is asked: these to the first question, nothing to the second. */
const nothing = (q) => (q.kind === 'may' ? false : q.kind === 'dig' || q.kind === 'order_library' ? { top: [], away: q.cards } : q.options ? Math.max(0, q.options.findIndex((o) => /don't|not|no\b|none|nothing|decline/i.test(o))) : []);
const SWAMPS = n(2, 'Swamp');
const ALL = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'];
const cards = (s) => cntHands(s);
const drops = (s, seat = 0) => s.note(`land plays left for ${nm(s, seat)} this turn, as the engine counts them: ${landsLeft(view(s), s.behaviourOf, seat)}`);
/** On the battlefield with its other face up, by set-up. */
const back = (s, name, seat = 0) => { const iid = bf(s, name, seat); s.setup({ type: 'transform', seat, iid, enters: true }); return iid; };
/** Who is asked, and the plain answer given to that. */
const asked = (s, f) => (q) => { s.note(`runner: the question goes to ${nm(s, s.snap.pending.seat)} (${q.kind})`); return typeof f === 'function' ? f(q) : f; };
const boards = (s) => s.t.players.forEach((p) => others(s, p.seat));
/** The cards of this seat's library in order, by place (1 = top). */
const L = (s, k, seat = 0) => s.t.players[seat].zones.library[k - 1];
/** The word asked for (a creature type, a colour), whatever the form of the question. */
const word = (s, w) => (q) => { const k = (q.options ?? []).findIndex((o) => o === w); s.note(`runner: ${nm(s, s.snap.pending.seat)} is asked (${q.kind}) for a word; ${q.options ? `${q.options.length} choices, ${w} ${k < 0 ? 'is not' : 'is'} among them` : 'any'}`); return q.kind === 'may' ? true : q.options ? Math.max(0, k) : w; };
/** First a target that may be refused, then the one of the play. */
const firstTry = (s, bad, good) => (q) => { if (q.kind === 'may') return true; tryAns(s, `${s.t.cards[bad] ? s.name(bad) : s.label(bad)} as the choice`, [bad]); return these(s, ...(Array.isArray(good) ? good : [good]))(q); };
/** The engine's own other way to cast this card now, for `how`. */
const otherWay = (s, iid, seat = 0, re = /./) => { const a = altCosts(view(s), s.behaviourOf, seat, iid).find((x) => re.test(`${x.alt} ${x.label}`)); if (!a) s.note(`runner: the engine lists no such other way to cast ${s.name(iid)}`); return a ? { alt: a.alt, ...(a.mana ? { altCost: a.mana } : {}) } : {}; };
/** Several targets of one spell, each asked for by itself: the first of these [words, ids] whose words fit the question. */
const byWords = (s, ...pairs_) => (q) => { if (q.kind === 'may') return true; const hit = pairs_.find(([re]) => re.test(q.text)); if (!hit) s.note(`runner: no answer fits "${q.text}"`); return typeof hit?.[1] === 'function' ? hit[1](q) : these(s, ...(hit?.[1] ?? []))(q); };
/** Modes by number, what is offered printed. */
const md = (s, ...k) => (q) => { if (q.kind === 'may') return true; if (q.options) s.note(`runner: offered: ${q.options.map((o, i) => `${o}${q.unavailable?.[i] ? ` (off: ${q.unavailable[i]})` : ''}`).join(' | ')} (${q.min ?? ''}-${q.max ?? ''})`); return q.kind === 'choose_modes' ? k.map(String) : k[0]; };
const MODE = /choose .*for|choose one|mode/i;
/** A mana ability that can make this colour. */
const makes = (c) => (a) => mana(a) && new RegExp(`\\{${c}\\}|any_color|any`).test(JSON.stringify(a.effects));
const setLevel = (s, iid, level) => s.setup({ type: 'choose', seat: s.t.cards[iid].controller, iid, key: 'level', value: String(level) });
play({
  'R8c-003'() {
    const s = new S('R8c-003', [{ battlefield: ['Professional Face-Breaker', 'Lab Bear', 'Forest', 'Plains', 'Mountain'], hand: ['Birds of Paradise'], library: ['Aura Shards'] }, { battlefield: ['Sol Ring', 'Lab Shrine'] }], { turn: 8 });
    const pf = bf(s, 'Professional Face-Breaker'), be = bf(s, 'Lab Bear'), as_ = L(s, 1), bi = inz(s, 'Birds of Paradise', 'hand'), sr = bf(s, 'Sol Ring', 1); tokenSet(s, 'Treasure'); att(s, [pf, be]); blk(s); dmg(s); s.show('triggers'); each(s, 'resolved'); many(s, 'Treasure'); next(s, 'main2'); use(s, pf, other, 0, [], [[/sacrifice/i, these(s, bf(s, 'Treasure')), 0]]); s.show('Face-Breaker activated'); float(s); res(s, 'Face-Breaker ability resolved'); zones(s, 'exile'); costs(s, as_); offered(s, as_);
    cast(s, as_, 0, ['Forest', 'Plains', 'Mountain'], [], {}, 'exile'); lands(s); res(s, 'Shards resolved'); s.show('stack now'); cast(s, bi, 0, ['Treasure:G']); s.show('Birds cast'); W(s, [[/target/i, these(s, sr), 0]], () => res(s, 'Birds resolved')); s.show('Shards trigger'); res(s, 'Shards trigger resolved', [[/destroy/i, asked(s, true), undefined]]); zones(s, 'graveyard'); all(s); all(s, 1); lands(s); lives(s);
  },
  'R8c-007'() {
    const s = new S('R8c-007', [{ battlefield: ['Aerid Konstrari', 'Lab Bear', ...n(5, 'Mountain'), ...n(2, 'Forest'), 'Plains'], hand: ['Annie Joins Up', 'Blasphemous Act'] }, { battlefield: ['Lab Dragon', 'Lab Ox'] }, { battlefield: ['Lab Bear', 'Lab Elf'] }], { turn: 9 });
    const an = inz(s, 'Annie Joins Up', 'hand'), ba = inz(s, 'Blasphemous Act', 'hand'), dr = bf(s, 'Lab Dragon', 1); costs(s, ba); costs(s, an); cast(s, an, 0, ['Mountain', 'Mountain', 'Forest', 'Plains']); lands(s); res(s, 'Annie resolved', [[/target/i, these(s, dr), 0, true]]); s.show('enters trigger'); each(s, 'resolved'); zones(s, 'graveyard'); costs(s, ba); cast(s, ba, 0, [...n(3, 'Mountain'), 'Forest']); s.show('Blasphemous Act cast'); lands(s); res(s, 'Blasphemous Act resolved'); s.show('triggers'); zones(s, 'graveyard'); lives(s); each(s, 'resolved'); boards(s); zones(s, 'graveyard');
  },
  'R8c-011'() {
    const s = new S('R8c-011', [{ battlefield: ['Variable Chaser', ...n(3, 'Island'), ...n(3, 'Mountain')], hand: ['Faithless Looting', 'Lab Elf'], library: n(8, 'Lab Relic') }, { hand: n(4, 'Lab Ox'), library: n(8, 'Lab Relic') }, { hand: n(2, 'Lab Ox'), library: n(8, 'Lab Relic') }], { turn: 9 });
    const vc = prep(s, 'Variable Chaser'), fl = inz(s, 'Faithless Looting', 'hand'); cards(s); s.note('runner: the prepared copy is cast through the permanent, so the "casts" line and its cost words name the Chaser'); cast(s, vc, 0, n(3, 'Island')); s.show('Arc cast'); lands(s); ch(s, vc); zone(s, 'exile'); res(s, 'prowess resolved'); ch(s, vc);
    res(s, 'Arc resolved', [[/discard|draw/i, asked(s, true), 0], [/discard|draw/i, asked(s, false), 1], [/discard|draw/i, asked(s, true), 2]]); cards(s); zones(s, 'graveyard'); zones(s, 'exile'); attempt(s, 'casting the Arc copy a second time, with the stack empty', () => cast(s, vc, 0, n(3, 'Mountain'))); costs(s, fl); cast(s, fl, 0, n(3, 'Mountain'), [], { alt: 'flashback' }, 'graveyard'); s.show('Looting cast'); lands(s); res(s, 'prowess resolved'); ch(s, vc); res(s, 'Looting resolved', [[/discard/i, (q) => (q.among ? q.among.slice(0, 2) : true), 0]]); cards(s); zones(s, 'graveyard'); zones(s, 'exile'); ch(s, vc);
  },
  'R8c-015'() {
    const s = new S('R8c-015', [{ battlefield: ['Yedora, Grave Gardener', "Ugin's Mastery", ...n(3, 'Mountain'), 'Forest'], hand: ['Nantuko Vigilante'], library: ['Reclamation Sage'] }, { battlefield: ['Sol Ring', ...SWAMPS], hand: ['Lab Kill'] }], { turn: 8 });
    const nv = inz(s, 'Nantuko Vigilante', 'hand'), rs = L(s, 1), fo = bf(s, 'Forest'), sr = bf(s, 'Sol Ring', 1); costs(s, nv, 0, { faceDown: 'morph' }); cast(s, nv, 0, n(3, 'Mountain'), [], { faceDown: 'morph' }); s.show('cast face down'); lands(s); res(s, 'Mastery trigger resolved'); ch(s, rs); s.show('stack now'); res(s, 'face-down spell resolved'); ch(s, nv); s.show('stack now'); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, nv), 1]]); res(s, 'Kill resolved'); zones(s, 'graveyard'); s.show('Yedora trigger'); res(s, 'Yedora trigger resolved', [[/return|Yedora|battlefield/i, asked(s, true), 0]]); ch(s, nv); abs(s, nv);
    prio(s, 0); W(s, [[/target/i, these(s, sr), 0]], () => faceUp(s, nv, 0, [fo, nv])); s.show('turned face up'); lands(s); ch(s, nv); res(s, 'face-up trigger resolved'); zones(s, 'graveyard'); ch(s, nv); ch(s, rs);
  },
  'R8c-019'() {
    const s = new S('R8c-019', [{ battlefield: ['Icetill Explorer', 'The Endstone', ...n(3, 'Mountain'), ...n(2, 'Forest')], hand: ['Escape to the Wilds', 'Forest'], library: ['Lab Relic', 'Forest', 'Mountain', 'Lab Bear', 'Lab Ox', 'Birds of Paradise', 'Forest', 'Lab Elf', 'Lab Shrine', 'Lab Dragon', 'Lab Bolt', 'Lab Kill', 'Lab Rite'] }, {}], { turn: 8 });
    trimLib(s, 0, 20); const ew = inz(s, 'Escape to the Wilds', 'hand'), fh = inz(s, 'Forest', 'hand'), [, fa, mb, be, ox, bi, fc] = s.t.players[0].zones.library, see = () => { zone(s, 'hand'); zone(s, 'graveyard'); zone(s, 'exile'); cards(s); drops(s); }; order(s, /Endstone/i, /Icetill/i); cast(s, ew, 0, [...n(3, 'Mountain'), ...n(2, 'Forest')]); s.show('Escape cast'); lands(s); res(s, 'Endstone trigger resolved'); see(); res(s, 'Escape resolved'); see();
    landNow(s, fa, 'plays Forest (A) from exile'); s.show('two triggers'); each(s, 'resolved', [], see); landNow(s, fc, 'plays Forest (C) from the graveyard'); s.show('two triggers'); each(s, 'resolved', [], see); landNow(s, mb, 'plays Mountain (B) from exile'); s.show('two triggers'); each(s, 'resolved', [], see); tryLand(s, fh); costs(s, bi); cast(s, bi, 0, [fa], [], {}, 'exile'); lands(s); each(s, 'resolved', [], see); for (const i of [be, ox]) offered(s, i); next(s, 'end'); s.show('end step'); each(s, 'resolved'); lives(s); zone(s, 'exile'); goto_(s, 9, 'main1'); goto_(s, 10, 'main1'); for (const i of [be, ox]) offered(s, i);
  },
  'R8c-023'() {
    const s = new S('R8c-023', [{ command: ['Galadriel, Light of Valinor'], battlefield: ['Displacer Kitten'], hand: ['Fierce Guardianship'] }, {}, {}, { battlefield: ['Lab Ox', ...n(4, 'Swamp')], hand: ['Lab Wrath'] }], { turn: 9, names: ['You', 'Cara', 'Dani', 'Opp'] });
    const ga = cmd(s, 0, { '+1/+1': 2 }), fg = inz(s, 'Fierce Guardianship', 'hand'), lw = inz(s, 'Lab Wrath', 'hand', 3); tapd(s, ga); fromEnd(s, 12, 3, 'main1'); ch(s, ga); cast(s, lw, 3, n(4, 'Swamp')); costs(s, fg); W(s, [[/target/i, (q) => (/Kitten|Displacer|nonland permanent|exile/i.test(q.text) ? these(s, ga)(q) : these(s, lw)(q)), 0, true], ZONE], () => { cast(s, fg, 0, [], [], { alt: 'other' }); s.show('Guardianship cast'); res(s, 'Kitten trigger resolved'); }); ch(s, ga); zones(s, 'exile'); zones(s, 'command'); s.show('stack now'); res(s, 'Guardianship resolved'); zones(s, 'graveyard'); s.show('stack now'); boards(s);
  },
  'R8c-027'() {
    const s = new S('R8c-027', [{ battlefield: ['Augur of Autumn', 'Lab Elf', 'Lab Ox', ...n(8, 'Forest')], hand: ['U.S.S. Defiant, Mirror Migrant'], library: ['Cold-Blooded Crew'] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }], { turn: 8 });
    const cb = L(s, 1), ud = inz(s, 'U.S.S. Defiant, Mirror Migrant', 'hand'), ox = bf(s, 'Lab Ox'), au = bf(s, 'Augur of Autumn'), see = () => { for (const i of [ox, ud, cb, au]) ch(s, i); phased(s); }; topSeen(s, 0); attempt(s, 'basic landcycling of the Crew from the library', () => use(s, cb, (a) => a.kind === 'activated' && /cycling/i.test(JSON.stringify(a)), 0, n(2, 'Forest'), [], { zone: 'library' })); offered(s, cb); costs(s, cb); cast(s, cb, 0, n(6, 'Forest'), [], {}, 'library'); s.show('Crew cast'); lands(s);
    cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, ox), 1]]); costs(s, ud); W(s, [[/target/i, these(s, ox), 0]], () => { cast(s, ud, 0, n(2, 'Forest')); lands(s); res(s, 'Defiant resolved'); }); s.show('Defiant trigger'); res(s, 'Defiant trigger resolved'); see(); res(s, 'Kill gone'); zones(s, 'graveyard'); W(s, [[/target/i, these(s, cb), 0]], () => res(s, 'Crew resolved')); s.show('Crew trigger'); each(s, 'resolved'); see(); goto_(s, 9, 'main1'); goto_(s, 10, 'upkeep'); s.show('your upkeep'); see(); goto_(s, 10, 'main1'); abs(s, ud);
    use(s, ud, kw('station'), 0, [], [[/station|tap/i, these(s, cb), 0]]); res(s, 'station resolved'); ch(s, ud); use(s, ud, kw('station'), 0, [], [[/station|tap/i, these(s, au), 0]]); res(s, 'station resolved'); ch(s, ud); att(s, [ud]); blk(s); dmg(s);
  },
  'R8c-031'() {
    const s = new S('R8c-031', [{ battlefield: ['Lab Bear', 'Dorothea, Vengeful Victim', ...n(3, 'Island')], hand: ['Misleading Signpost'] }, { battlefield: ['Lab Dragon'] }, {}, {}], { turn: 9 });
    const be = bf(s, 'Lab Bear'), dr = back(s, "Dorothea's Retribution"), ms = inz(s, 'Misleading Signpost', 'hand'), ld = bf(s, 'Lab Dragon', 1); wear(s, dr, be); ch(s, dr); ch(s, be); att(s, [be]); s.show('Retribution trigger'); res(s, 'Retribution trigger resolved', [[/attack/i, asked(s, these(s, 'p1')), 0]]); const sp = bf(s, 'Spirit'); ch(s, sp); combat(s);
    cast(s, ms, 0, n(3, 'Island')); lands(s); W(s, [[/target/i, these(s, sp), 0]], () => res(s, 'Signpost resolved')); s.show('Signpost trigger'); res(s, 'Signpost trigger resolved', [[/reselect|attack|which player/i, (q) => (q.kind === 'may' ? asked(s, true)(q) : asked(s, these(s, 'p2'))(q)), 0, true]]); combat(s); s.show('stack now'); many(s, 'Spirit'); tryBlk(s, 'Lab Dragon blocks the Spirit', [[ld, sp]]); blk(s, [[ld, be]]); dmg(s); zones(s, 'graveyard'); zones(s, 'exile'); next(s, 'end_of_combat'); s.show('end of combat'); each(s, 'resolved'); many(s, 'Spirit'); zones(s, 'exile'); lives(s);
  },
  'R8c-035'() {
    const s = new S('R8c-035', [{ battlefield: ['Lab Dragon', ...n(8, 'Mountain')], hand: ['Etali, Primal Conqueror'], library: ['Forest', 'Seize the Day'] }, { library: ['Island', 'Sol Ring'] }], { turn: 8 });
    const dr = bf(s, 'Lab Dragon'), et = inz(s, 'Etali, Primal Conqueror', 'hand'), sd = L(s, 2), sr = L(s, 2, 1); att(s, [dr]); blk(s); dmg(s); next(s, 'main2'); cast(s, et, 0, n(7, 'Mountain')); lands(s); res(s, 'Etali resolved'); s.show('Etali trigger'); res(s, 'Etali trigger resolved', [[/target/i, these(s, dr), 0, true], [/cast|without paying/i, these(s, sd, sr), 0, true]]); s.show('stack now'); zones(s, 'exile'); res(s, 'top of the stack resolved'); zones(s, 'graveyard'); res(s, 'next one resolved'); zones(s, 'graveyard'); ch(s, sr); ch(s, dr);
    next(s, 'beginning_of_combat'); tryAtt(s, 'Etali attacks too', [[dr, 1], [et, 1]]); att(s, [dr]); blk(s); dmg(s); next(s, 'main2'); s.show('additional main phase'); costs(s, sd); cast(s, sd, 0, [sr, 'Mountain'], [[/target/i, these(s, dr), 0]], { alt: 'flashback' }, 'graveyard'); lands(s); ch(s, sr); res(s, 'flashback Seize resolved'); zones(s, 'exile'); ch(s, dr); next(s, 'beginning_of_combat'); tryAtt(s, 'Etali attacks too', [[dr, 1], [et, 1]]); att(s, [dr]); blk(s); dmg(s); next(s, 'main2'); lives(s);
  },
  'R8c-039'() {
    const s = new S('R8c-039', [{ battlefield: ['The Walls of Ba Sing Se', 'Reflector Mage', ...n(3, 'Island'), 'Plains'], hand: ['Plagon, Lord of the Beach'] }, { battlefield: n(2, 'Island'), hand: ['Cyclonic Rift'] }], { turn: 8 });
    const wa = bf(s, 'The Walls of Ba Sing Se'), rm = bf(s, 'Reflector Mage'), pl = inz(s, 'Plagon, Lord of the Beach', 'hand'), cr = inz(s, 'Cyclonic Rift', 'hand', 1); ch(s, wa); cast(s, pl, 0, n(3, 'Island')); res(s, 'Plagon resolved'); s.show('Plagon trigger'); costs(s, cr, 1); cast(s, cr, 1, n(2, 'Island'), [[/target/i, these(s, wa), 1]]); lands(s, 1); res(s, 'Rift resolved'); zones(s, 'hand'); cards(s); all(s); res(s, 'Plagon trigger resolved'); cards(s); abs(s, pl); use(s, pl, other, 0, ['Plains'], [[/target/i, these(s, rm), 0]]); lands(s); res(s, 'Plagon ability resolved'); ch(s, rm); next(s, 'beginning_of_combat'); tryAtt(s, 'Plagon attacks', [[pl, 1]]); att(s, [rm]); blk(s); dmg(s); ch(s, rm);
  },
  'R8c-043'() {
    const s = new S('R8c-043', [{ battlefield: ['Welcoming Vampire', ...n(4, 'Plains'), ...n(4, 'Swamp')], hand: ['Hunted Bonebrute', 'Vito, Thorn of the Dusk Rose'] }, { battlefield: n(6, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const hb = inz(s, 'Hunted Bonebrute', 'hand'), vi = inz(s, 'Vito, Thorn of the Dusk Rose', 'hand'); costs(s, hb, 0, { faceDown: 'disguise' }); cast(s, hb, 0, n(3, 'Plains'), [], { faceDown: 'disguise' }); s.show('cast face down'); res(s, 'face-down spell resolved'); ch(s, hb); s.show('Vampire trigger'); res(s, 'Vampire trigger resolved'); cards(s); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, hb), 1]]); s.show('ward trigger'); prio(s, 0); faceUp(s, hb, 0, ['Plains', 'Swamp']); s.show('turned face up'); lands(s); ch(s, hb); many(s, 'Dog', 1); res(s, 'ward trigger resolved', [[/pay/i, asked(s, (q) => (q.kind === 'pay' ? s.payFor(q) : true)), 1]]); lands(s, 1); s.show('stack now');
    res(s, 'Kill resolved'); zones(s, 'graveyard'); s.show('dies trigger'); each(s, 'resolved'); lives(s); many(s, 'Dog', 1); cast(s, vi, 0, n(3, 'Swamp')); lands(s); res(s, 'Vito resolved'); s.show('stack now'); each(s, 'resolved'); cards(s); ch(s, vi);
  },
  'R8c-047'() {
    const s = new S('R8c-047', [{ command: ['Ingris Stingerquill'], battlefield: ['Purphoros, God of the Forge', ...n(2, 'Mountain')], hand: ['Loyal Apprentice'] }, {}], { turn: 8 });
    const ig = cmd(s), pu = bf(s, 'Purphoros, God of the Forge'), la = inz(s, 'Loyal Apprentice', 'hand'); cast(s, la, 0, n(2, 'Mountain')); res(s, 'Apprentice resolved'); s.show('Purphoros trigger'); res(s, 'Purphoros trigger resolved'); lives(s); ch(s, pu); next(s, 'beginning_of_combat'); s.show('beginning of combat'); res(s, 'Apprentice trigger resolved'); s.show('Purphoros trigger'); res(s, 'Purphoros trigger resolved'); lives(s); const th = bf(s, 'Thopter'); for (const i of [th, la, pu, ig]) ch(s, i); tryAtt(s, 'Purphoros attacks too', [[ig, 1], [pu, 1]]); att(s, [ig, la, th]); s.show('Ingris triggers'); each(s, 'resolved', [], () => lives(s)); blk(s); dmg(s); people(s);
  },
  'R8c-051'() {
    const s = new S('R8c-051', [{ battlefield: ['Seven of Nine', ...n(2, 'Swamp')], hand: ['Resistance Is Futile'] }, { battlefield: n(2, 'Island'), hand: ['Lab No'] }, { battlefield: ['Lab Ox', 'Island', 'Mountain'], hand: ['Izzet Charm'] }], { turn: 9 });
    const sn = bf(s, 'Seven of Nine'), rf = inz(s, 'Resistance Is Futile', 'hand'), ox = bf(s, 'Lab Ox', 2), ic = inz(s, 'Izzet Charm', 'hand', 2); ch(s, sn); cards(s); cast(s, rf, 0, SWAMPS, [[/choose 1 for|choose one|mode/i, say1(s, /destroy/i), 0], [/target/i, these(s, ox), 0]]); s.show('Resistance cast'); lands(s); cast(s, 'Lab No', 1, n(2, 'Island'), [[/target/i, these(s, rf), 1]]); s.show('Lab No cast'); res(s, 'Lab No resolved'); zones(s, 'graveyard'); cards(s); s.show('stack now'); res(s, 'Seven trigger resolved'); cards(s); all(s, 2);
    cast(s, ic, 2, ['Island', 'Mountain'], [[/choose 1 for|choose one|mode/i, say1(s, /2 damage/i), 2], [/target/i, these(s, sn), 2]]); s.show('Charm cast'); each(s, 'resolved', [], () => cards(s)); ch(s, sn); cards(s); zones(s, 'graveyard');
  },
  'R8c-055'() {
    const s = new S('R8c-055', [{ command: ['Daredevil, Fearless Fighter'], battlefield: n(2, 'Mountain'), hand: ['Sol Ring', 'Spicy Oatmeal Pizza'] }, {}, {}], { turn: 9 });
    cmd(s); const sr = inz(s, 'Sol Ring', 'hand'), pz = inz(s, 'Spicy Oatmeal Pizza', 'hand'); cast(s, sr, 0, ['Mountain']); res(s, 'Sol Ring resolved'); ch(s, sr); cast(s, pz, 0, ['Sol Ring', 'Mountain']); s.show('Pizza cast'); lands(s); ch(s, sr); W(s, [[/target/i, these(s, 'p1'), 0]], () => res(s, 'Pizza resolved')); s.show('Pizza trigger'); W(s, [[/target/i, these(s, 'p2'), 0]], () => res(s, 'Pizza trigger resolved')); lives(s); s.show('stack now'); res(s, 'Daredevil trigger resolved'); lives(s);
    goto_(s, 12, 'main1'); lives(s); use(s, pz, other, 0, ['Sol Ring']); s.show('Pizza ability activated'); ch(s, sr); zone(s, 'graveyard'); res(s, 'Pizza ability resolved'); lives(s);
  },
  'R8c-059'() {
    const s = new S('R8c-059', [{ battlefield: ['Rivaz of the Claw', ...n(5, 'Swamp')], graveyard: ['Skithiryx, the Blight Dragon', 'Stormscale Scion'] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }], { turn: 8 });
    const ri = bf(s, 'Rivaz of the Claw'), sk = inz(s, 'Skithiryx, the Blight Dragon', 'graveyard'), sc = inz(s, 'Stormscale Scion', 'graveyard'), sw = perms(s, 'Swamp'); tapd(s, sw[3]); tapd(s, sw[4]); lands(s); offered(s, sk); offered(s, sc); costs(s, sk); use(s, ri, mana, 0, [], [], { color: 'B' }); float(s); cast(s, sk, 0, sw.slice(0, 3), [], {}, 'graveyard'); s.show('Skithiryx cast'); float(s); lands(s); res(s, 'Rivaz trigger resolved'); s.show('stack now'); fx(s); res(s, 'Skithiryx resolved'); ch(s, sk); abs(s, sk);
    offered(s, sc); attempt(s, 'Stormscale Scion from the graveyard', () => cast(s, sc, 0, [], [], {}, 'graveyard')); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, sk), 1]]); res(s, 'Kill resolved'); zones(s, 'graveyard'); s.show('dies trigger'); res(s, 'dies trigger resolved'); zones(s, 'exile'); zones(s, 'graveyard');
  },
  'R8c-063'() {
    const s = new S('R8c-063', [{ command: ['Kolodin, Triumph Caster'], battlefield: [...n(6, 'Mountain'), ...n(5, 'Plains')], hand: ['Salvation Engine', 'Full Throttle'], graveyard: ['Parhelion II', 'Sol Ring', 'Lab Relic'] }, {}, {}], { turn: 9 });
    const ko = cmd(s), se = inz(s, 'Salvation Engine', 'hand'), [pa, sr, re] = ['Parhelion II', 'Sol Ring', 'Lab Relic'].map((x) => inz(s, x, 'graveyard')), angels = () => perms(s, 'Angel'), at = (p) => [[/angel|token|which player|attack/i, asked(s, these(s, p)), 0, true]]; cast(s, se, 0, n(5, 'Plains')); lands(s); res(s, 'Engine resolved'); s.show('Kolodin trigger'); res(s, 'Kolodin trigger resolved'); ch(s, se); cast(s, 'Full Throttle', 0, n(6, 'Mountain')); res(s, 'Throttle resolved');
    next(s, 'beginning_of_combat'); s.show('combat 1'); att(s, [se], 1, [[/target/i, these(s, pa), 0]]); s.show('Engine trigger'); res(s, 'Engine trigger resolved'); ch(s, pa); res(s, 'Kolodin trigger resolved'); ch(s, pa); combat(s); blk(s); dmg(s);
    next(s, 'beginning_of_combat'); s.show('combat 2'); who(s); each(s, 'beginning of combat trigger resolved'); all(s); order(s, /Parhelion/i, /Salvation/i); att(s, [se, pa], 1, [[/target/i, these(s, sr), 0]]); s.show('attack triggers'); each(s, 'resolved', at('p1')); combat(s); all(s); blk(s); dmg(s); dmg(s);
    next(s, 'beginning_of_combat'); s.show('combat 3'); who(s); each(s, 'beginning of combat trigger resolved'); all(s); tryAtt(s, 'the two Angels of the second combat attack too', [[se, 2], [pa, 2], ...angels().map((i) => [i, 2])]); att(s, [[se, 2], [pa, 2]], 2, [[/target/i, these(s, re), 0]]); s.show('attack triggers'); each(s, 'resolved', at('p2')); combat(s); blk(s); dmg(s); dmg(s); many(s, 'Angel'); ch(s, ko); zone(s, 'graveyard'); around(s); who(s); around(s); who(s); lives(s);
  },
  'R8c-067'() {
    const s = new S('R8c-067', [{ battlefield: ['Rampaging Baloths', 'Blasting Station', ...n(4, 'Forest')], hand: ['Earthbender Ascension', 'Forest'], library: ['Forest'] }, {}], { turn: 8 });
    const F = perms(s, 'Forest'), d = F[3], fe = L(s, 1), ff = inz(s, 'Forest', 'hand'), ea = inz(s, 'Earthbender Ascension', 'hand'), st = bf(s, 'Blasting Station'), see = () => { ch(s, ea); s.note(`Beasts: ${perms(s, 'Beast').length}`); ch(s, st); lives(s); }; cast(s, ea, 0, F.slice(0, 3)); res(s, 'Ascension resolved', [[/target/i, these(s, d), 0]]); s.show('enters trigger'); res(s, 'enters trigger resolved', [[/search|basic|library/i, these(s, fe), 0]]); ch(s, d, 'Forest D'); ch(s, fe, 'Forest E'); s.show('landfall triggers'); each(s, 'resolved', [], see);
    use(s, st, other, 0, [], [[/sacrifice/i, these(s, d), 0], [/target/i, these(s, 'p1'), 0]]); s.show('Station activated'); ch(s, st); s.note(`Forest D is in ${s.zoneOf(d)}`); each(s, 'resolved', [], see); ch(s, d, 'Forest D'); lands(s); landNow(s, ff, 'plays Forest F'); s.show('landfall triggers'); each(s, 'resolved', [], see); many(s, 'Beast'); lands(s);
  },
  'R8c-071'() {
    const s = new S('R8c-071', [{ command: ['Ingris Stingerquill'], battlefield: ['Loyal Apprentice', 'Mechanized Warfare', ...n(4, 'Mountain')] }, {}], { turn: 8 });
    const ig = cmd(s); use(s, ig, other, 0, n(4, 'Mountain')); lands(s); res(s, 'token ability resolved'); const ca = bf(s, 'Cadet'); ch(s, ca); next(s, 'beginning_of_combat'); s.show('beginning of combat'); each(s, 'resolved'); const th = bf(s, 'Thopter'); ch(s, th); order(s, /Ingris Stingerquill\)|damage to each opponent$/i); att(s, [ig, ca, th]); s.show('Ingris triggers'); each(s, 'resolved', [], () => lives(s)); blk(s); dmg(s); people(s);
  },
  'R8c-075'() {
    const s = new S('R8c-075', [{ battlefield: n(10, 'Forest'), hand: ['Mossborn Hydra', 'Avenger of Zendikar', 'Forest'], library: ['Forest'] }, {}, { battlefield: ['Swamp', 'Forest'], hand: ["Assassin's Trophy"] }, {}], { turn: 9 });
    const mh = inz(s, 'Mossborn Hydra', 'hand'), av = inz(s, 'Avenger of Zendikar', 'hand'), fo = inz(s, 'Forest', 'hand'), fl = L(s, 1), plants = () => { const p = perms(s, 'Plant'); s.note(`Plants: ${p.length}; ${p.map((i) => { const c = s.chars(i); return `${c.power}/${c.toughness}`; }).join(' ')}`); }; cast(s, mh, 0, n(3, 'Forest')); res(s, 'Hydra resolved'); ch(s, mh); cast(s, av, 0, n(7, 'Forest')); lands(s); res(s, 'Avenger resolved'); s.show('Avenger trigger'); res(s, 'Avenger trigger resolved'); plants(); landNow(s, fo); s.show('landfall triggers'); each(s, 'resolved', [], () => { ch(s, mh); plants(); });
    cast(s, "Assassin's Trophy", 2, ['Swamp', 'Forest'], [[/target/i, these(s, av), 2]]); lands(s, 2); res(s, 'Trophy resolved', [[/search|basic|library/i, (q) => (q.kind === 'may' ? asked(s, true)(q) : asked(s, these(s, fl))(q)), 0, true]]); zones(s, 'graveyard'); ch(s, fl); s.show('stack now'); each(s, 'resolved'); ch(s, mh); plants();
  },
  'R8c-079'() {
    const s = new S('R8c-079', [{ command: ['Voja, Jaws of the Conclave'], battlefield: ['Branching Evolution', ...n(5, 'Forest')], hand: ['Springleaf Parade'] }, {}, {}], { turn: 9 });
    const vo = cmd(s), sp = inz(s, 'Springleaf Parade', 'hand'); costs(s, sp, 0, { x: 3 }); cast(s, sp, 0, n(5, 'Forest'), [], { x: 3 }); s.show('Parade cast'); lands(s); res(s, 'Parade resolved'); s.show('Parade trigger'); res(s, 'Parade trigger resolved'); const sh = perms(s, 'Shapeshifter'); many(s, 'Shapeshifter'); abs(s, sh[0]); attempt(s, 'tapping a new token for mana', () => use(s, sh[0], mana, 0, [], [], { color: 'G' })); cards(s); att(s, [vo]); s.show('Voja trigger'); res(s, 'Voja trigger resolved'); all(s); cards(s); blk(s); dmg(s); people(s);
  },
  'R8c-083'() {
    const s = new S('R8c-083', [{ battlefield: ['Twinflame Tyrant', ...n(3, 'Mountain')], hand: ['Cursed Mirror'] }, {}], { turn: 8 });
    const tt = bf(s, 'Twinflame Tyrant'), cm = inz(s, 'Cursed Mirror', 'hand'); cast(s, cm, 0, n(3, 'Mountain')); res(s, 'Mirror resolved', [[/copy/i, these(s, tt), 0, true]]); ch(s, cm); ch(s, tt); abs(s, cm); attempt(s, 'tapping the copy for {R}', () => use(s, cm, mana, 0, [], [])); att(s, [tt, cm]); blk(s); dmg(s); next(s, 'end'); ch(s, cm); goto_(s, 9, 'upkeep'); ch(s, cm); abs(s, cm); lives(s);
  },
  'R8c-087'() {
    const s = new S('R8c-087', [{ command: ['Kaalia of the Vast'], battlefield: ['Vilis, Broker of Blood', 'Swamp'], hand: ['Sower of Discord'], library: n(38, 'Lab Rite') }, { battlefield: ['Lab Elf'] }], { turn: 8 });
    const ka = cmd(s), vi = bf(s, 'Vilis, Broker of Blood'), sd = inz(s, 'Sower of Discord', 'hand'), el = bf(s, 'Lab Elf', 1); cards(s); att(s, [ka, vi]); s.show('Kaalia trigger'); res(s, 'Kaalia trigger resolved', [[/two players|choose.*player/i, these(s, 'p0', 'p1'), 0], [/hand|put|battlefield/i, these(s, sd), 0, true]]); ch(s, sd); combat(s); blk(s); dmg(s); s.show('triggers'); cards(s); each(s, 'resolved', [], () => { lives(s); cards(s); }); next(s, 'main2'); s.note(`library: ${s.t.players[0].zones.library.length}`); use(s, vi, other, 0, ['Swamp'], [[/target/i, these(s, el), 0]]); s.show('Vilis activated'); lives(s); lands(s); each(s, 'resolved', [], () => { lives(s); cards(s); }); zones(s, 'graveyard'); lives(s); cards(s);
  },
  'R8c-091'() {
    const s = new S('R8c-091', [{ battlefield: ['Rashmi, Eternities Crafter', ...n(6, 'Island')], hand: ["Sakashima's Protege", 'Forest'], library: ['Etali, Primal Storm', 'Forest', 'Mossborn Hydra', 'Lab Rite'] }, {}], { turn: 8 });
    const sp = inz(s, "Sakashima's Protege", 'hand'), fh = inz(s, 'Forest', 'hand'), [et, fa, mh] = s.t.players[0].zones.library, see = () => { zone(s, 'hand'); zone(s, 'exile'); lib(s); }; fromEnd(s, 9, 1, 'end'); order(s, /Sakashima|cascade/i, /Rashmi/i); lib(s); cast(s, sp, 0, n(6, 'Island')); s.show('Protege cast'); lands(s); res(s, 'Rashmi trigger resolved', [[/cast|without paying/i, asked(s, these(s, et)), 0]]); see(); res(s, 'cascade resolved', [[/cast|without paying/i, asked(s, these(s, mh)), 0, true]]); s.show('stack now'); see(); s.note(`Forest (A) is in ${s.zoneOf(fa)}, place ${s.t.players[0].zones.library.indexOf(fa) + 1} of ${s.t.players[0].zones.library.length}`); res(s, 'Hydra resolved'); ch(s, mh); s.show('stack now');
    res(s, 'Protege resolved', [[/copy/i, these(s, mh), 0, true]]); ch(s, sp, 'the Protege'); ch(s, mh); goto_(s, 10, 'main1'); zone(s, 'hand'); landNow(s, fh); s.show('landfall triggers'); each(s, 'resolved'); ch(s, sp, 'the Protege'); ch(s, mh); att(s, [mh, sp]); blk(s); dmg(s);
  },
  'R8c-095'() {
    const s = new S('R8c-095', [{ command: ['Scion of the Ur-Dragon'], battlefield: n(6, 'Swamp'), library: ['Drakuseth, Maw of Flames', 'Skithiryx, the Blight Dragon'] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }], { turn: 8 });
    const sc = cmd(s), [dk, sk] = s.t.players[0].zones.library; use(s, sc, other, 0, n(2, 'Swamp')); use(s, sc, other, 0, n(2, 'Swamp')); s.show('two abilities'); lands(s); res(s, 'first ability resolved', [[/search|library|dragon/i, these(s, dk), 0]]); ch(s, sc); abs(s, sc); zone(s, 'graveyard'); res(s, 'second ability resolved', [[/search|library|dragon/i, these(s, sk), 0]]); ch(s, sc); abs(s, sc); zone(s, 'graveyard'); att(s, [sc]); s.show('stack now'); blk(s); dmg(s); people(s); next(s, 'main2'); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, sc), 1]]); use(s, sc, says(/regenerate/i), 0, n(2, 'Swamp')); s.show('regeneration activated'); lands(s); res(s, 'regeneration resolved'); res(s, 'Kill resolved'); ch(s, sc); zones(s, 'graveyard'); goto_(s, 9, 'upkeep'); ch(s, sc); zone(s, 'graveyard');
  },
  'R8c-099'() {
    const s = new S('R8c-099', [{ battlefield: ['Unctus, Grand Metatect', 'Variable Chaser', 'Lab Ox', 'Island'], hand: ['Wonder', 'Lab Relic'], library: ['Lab Rite', 'Lab Bear'] }, { battlefield: ['Lab Ox', 'Lab Bear'] }], { turn: 8 });
    const un = bf(s, 'Unctus, Grand Metatect'), vc = bf(s, 'Variable Chaser'), ox = bf(s, 'Lab Ox'), wo = inz(s, 'Wonder', 'hand'), re = inz(s, 'Lab Relic', 'hand'), oo = bf(s, 'Lab Ox', 1), ob = bf(s, 'Lab Bear', 1); use(s, un, other, 0, ['Island'], [[/2 life/i, (q) => (q.kind === 'pay' || q.kind === 'may' ? false : opt(s, /\{U\}/)(q)), 0], [/target/i, these(s, ox), 0]]); s.show('Unctus activated'); lives(s); lands(s); res(s, 'Unctus ability resolved'); ch(s, ox); abs(s, ox); ch(s, vc); att(s, [vc, ox]); s.show('tapped triggers'); res(s, 'first draw trigger resolved', [[/discard/i, these(s, wo), 0]]); zone(s, 'hand'); zone(s, 'graveyard'); res(s, 'second draw trigger resolved', [[/discard/i, these(s, re), 0]]); zone(s, 'hand'); zone(s, 'graveyard'); s.show('stack now'); ch(s, ox); ch(s, vc);
    tryBlk(s, 'Lab Ox blocks Lab Ox', [[oo, ox]]); tryBlk(s, 'Lab Bear blocks Lab Ox', [[ob, ox]]); blk(s); dmg(s);
  },
  'R8c-103'() {
    const s = new S('R8c-103', [{ battlefield: ['Lab Bear', ...n(7, 'Plains'), ...SWAMPS], hand: ['Elesh Norn, Grand Cenobite', 'Lab Kill'] }, { battlefield: ['Lab Bear', 'Lab Ox', 'Lab Dragon', ...n(2, 'Forest')], hand: ['Heroic Intervention'] }], { turn: 8 });
    const be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox', 1), dr = bf(s, 'Lab Dragon', 1); cast(s, 'Elesh Norn, Grand Cenobite', 0, n(7, 'Plains')); cast(s, 'Heroic Intervention', 1, n(2, 'Forest')); res(s, 'Intervention resolved'); all(s, 1); res(s, 'Elesh Norn resolved'); boards(s); zones(s, 'graveyard'); tryCast(s, 'Lab Kill on Lab Dragon', 'Lab Kill', 0, dr, SWAMPS); att(s, [be]); blk(s, [[ox, be]]); dmg(s); ch(s, ox); ch(s, be); zones(s, 'graveyard'); goto_(s, 9, 'upkeep'); boards(s); zones(s, 'graveyard');
  },
  'R8c-107'() {
    const s = new S('R8c-107', [{ command: ['Arcades, the Strategist'], battlefield: ['Primal Rage', 'Tree of Redemption', 'Wall of Runes'] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const ar = cmd(s), tr = bf(s, 'Tree of Redemption'), wr = bf(s, 'Wall of Runes'), ox = bf(s, 'Lab Ox', 1); for (const i of [ar, tr, wr]) ch(s, i); att(s, [ar, tr, wr]); each(s, 'resolved'); blk(s, [[ox, tr]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Ox': 3 }), 0]]); people(s); zones(s, 'graveyard'); for (const i of [ar, tr, wr]) ch(s, i);
  },
  'R8c-111'() {
    const s = new S('R8c-111', [{ battlefield: ['Vito, Thorn of the Dusk Rose', 'Exquisite Blood', ...n(5, 'Swamp')] }, {}], { turn: 8 });
    const vi = bf(s, 'Vito, Thorn of the Dusk Rose'); life(s, 1, 5); lives(s); use(s, vi, other, 0, n(5, 'Swamp')); lands(s); res(s, 'lifelink ability resolved'); ch(s, vi); order(s, /^Exquisite/i, /^Vito/i); att(s, [vi]); blk(s); dmg(s); s.show('two triggers'); each(s, 'resolved', [], () => { lives(s); s.note(`lost: ${s.t.players.map((p) => `${p.name} ${!!p.lost}`).join(', ')}; on the stack: ${s.snap?.stack.items.length ?? 0}`); }); lives(s); s.show('at the end');
  },
  'R8c-115'() {
    const s = new S('R8c-115', [{ command: ['Aerid Konstrari'], battlefield: ['Sol Ring', ...n(7, 'Mountain')], hand: ['Depthshaker Titan'] }, {}], { turn: 8 });
    const ak = cmd(s), [hw] = tokenSet(s, 'Heartwood'), sr = bf(s, 'Sol Ring'), dt = inz(s, 'Depthshaker Titan', 'hand'), see = () => { for (const i of [ak, dt, hw, sr]) ch(s, i); }; ch(s, hw); cast(s, dt, 0, n(7, 'Mountain')); lands(s); res(s, 'Titan resolved', [[/target/i, these(s, hw, sr), 0]]); s.show('Titan trigger'); res(s, 'Titan trigger resolved'); see(); abs(s, hw); att(s, [ak, dt, hw, sr]); s.show('melee triggers'); each(s, 'resolved'); see(); blk(s); dmg(s); people(s); next(s, 'end'); s.show('end step'); each(s, 'resolved'); all(s); zone(s, 'graveyard');
  },
  'R8c-119'() {
    const s = new S('R8c-119', [{ battlefield: ['Aurelia, the Law Above', 'Ohran Frostfang', 'Birds of Paradise', 'Lab Bear', 'Lab Ox'] }, {}, {}, { battlefield: ['Lab Dragon'] }], { turn: 9 });
    const au = bf(s, 'Aurelia, the Law Above'), of = bf(s, 'Ohran Frostfang'), bi = bf(s, 'Birds of Paradise'), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox'), dr = bf(s, 'Lab Dragon', 3); cards(s); att(s, [[au, 1], [of, 1], [bi, 2], [be, 2], [ox, 3]]); s.show('Aurelia triggers'); each(s, 'resolved', [], () => { lives(s); cards(s); }); ch(s, ox); blk(s, [[dr, ox]]); dmg(s); zones(s, 'graveyard'); s.show('triggers'); each(s, 'resolved', [], () => cards(s)); lives(s); cards(s);
  },
  'R8c-123'() {
    const s = new S('R8c-123', [{ battlefield: ['Hover Barrier', 'Tree of Redemption'] }, { battlefield: ['Lab Dragon', 'Lab Ox', 'Lab Bear'] }], { turn: 8 });
    life(s, 0, 4); const hb = bf(s, 'Hover Barrier'), tr = bf(s, 'Tree of Redemption'), [dr, ox, be] = ['Lab Dragon', 'Lab Ox', 'Lab Bear'].map((x) => bf(s, x, 1)); fromEnd(s, 9, 1, 'main1'); lives(s); att(s, [dr, ox, be], 0); tryBlk(s, 'Tree of Redemption blocks Lab Dragon', [[tr, dr]]); blk(s, [[hb, dr], [tr, ox]]); use(s, tr, other, 0, []); s.show('Tree activated'); res(s, 'exchange resolved'); lives(s); ch(s, tr); combat(s); dmg(s); for (const i of [tr, hb]) ch(s, i); zones(s, 'graveyard'); goto_(s, 10, 'upkeep'); ch(s, tr); lives(s);
  },
  'R8c-127'() {
    const s = new S('R8c-127', [{ battlefield: ['Cityscape Leveler', ...n(5, 'Mountain')], hand: ['Sol Ring', 'Stormscale Scion'] }, { battlefield: ['Lab Dragon', 'Lab Ox'] }], { turn: 8 });
    const cl = bf(s, 'Cityscape Leveler'), sc = inz(s, 'Stormscale Scion', 'hand'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); cast(s, 'Sol Ring', 0, ['Mountain']); res(s, 'Sol Ring resolved'); cast(s, sc, 0, ['Sol Ring', ...n(4, 'Mountain')]); s.show('Scion cast'); lands(s); res(s, 'storm trigger resolved'); s.show('stack now'); res(s, 'copy resolved'); all(s); s.show('stack now'); res(s, 'Scion resolved'); many(s, 'Stormscale Scion'); ch(s, cl); next(s, 'beginning_of_combat'); for (const i of perms(s, 'Stormscale Scion')) tryAtt(s, 'a Scion attacks', [[i, 1]]); att(s, [cl], 1, [[/target/i, these(s, dr), 0]]); s.show('attack trigger'); res(s, 'attack trigger resolved'); zones(s, 'graveyard'); all(s, 1);
    blk(s, [[ox, cl]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Ox': 3 }), 0]]); zones(s, 'graveyard');
  },
  'R8c-131'() {
    const s = new S('R8c-131', [{ battlefield: ['Noble Hierarch', 'Lab Elf', ...n(4, 'Forest'), ...n(3, 'Island')], hand: ['Thranduil, Sindarin Liege'], library: ['Forest', 'Lab Bear', 'Island', 'Lab Ox'] }, {}], { turn: 8 });
    const th = s.t.players[0].zones.hand[0], [fo, , is] = s.t.players[0].zones.library, nh = bf(s, 'Noble Hierarch'), el = bf(s, 'Lab Elf'); costs(s, th, 0, { half: 1 }); costs(s, th); cast(s, th, 0, ['Forest', 'Island', 'Island'], [], { half: 1 }); s.show('Rally cast'); lands(s); res(s, 'Rally resolved', [[/land|hand|put/i, these(s, fo, is), 0]]); zone(s, 'hand'); zone(s, 'graveyard'); zone(s, 'exile'); costs(s, th); offered(s, th); cast(s, th, 0, [...n(3, 'Forest'), 'Island'], [], {}, 'exile'); s.show('Thranduil cast'); lands(s); res(s, 'Thranduil resolved'); ch(s, th);
    landNow(s, fo); s.show('landfall trigger'); res(s, 'landfall trigger resolved'); const tk = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken); for (const i of [tk, nh, el]) ch(s, i); next(s, 'beginning_of_combat'); tryAtt(s, 'the new Elf token attacks', [[tk, 1]]); att(s, [el]); s.show('exalted trigger'); each(s, 'resolved'); ch(s, el); blk(s); dmg(s);
  },
  'R8c-135'() {
    const s = new S('R8c-135', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['Cursed Recording', 'Mountain'], hand: ['Lab Bear', 'Lab Ox'], library: ['Faithless Looting', 'Lab Elf', 'Lab Relic', 'Lab Shrine', 'Lab Dragon'] }, {}], { turn: 8 });
    const dd = cmd(s), cr = bf(s, 'Cursed Recording'), fl = L(s, 1), T = [[/target/i, these(s, 'p1'), 0, true]], disc = [[/discard/i, (q) => (q.among ? q.among.slice(0, 2) : true), 0]]; counters(s, cr, 'time', 6); att(s, [dd]); s.show('attack trigger'); W(s, T, () => { res(s, 'attack trigger resolved'); lives(s); zone(s, 'exile'); s.show('damage trigger'); res(s, 'damage trigger resolved'); }); lives(s); blk(s); dmg(s); next(s, 'main2'); use(s, cr, other, 0, []); res(s, 'copy ability resolved'); costs(s, fl); offered(s, fl); order(s, /time counter/i, /copy/i); cast(s, fl, 0, ['Mountain'], [], {}, 'exile'); s.show('Looting cast'); lands(s);
    res(s, 'copy trigger resolved'); s.show('stack now'); res(s, 'copy resolved', disc); zone(s, 'hand'); cards(s); ch(s, cr); s.show('stack now'); W(s, T, () => res(s, 'time counter trigger resolved')); lives(s); ch(s, cr); s.show('stack now'); res(s, 'Daredevil trigger resolved'); lives(s); res(s, 'Looting resolved', disc); zone(s, 'hand'); zone(s, 'graveyard'); zone(s, 'exile'); cards(s); lives(s);
  },
  'R8c-139'() {
    const s = new S('R8c-139', [{ command: ['Skullbriar, the Walking Grave'], battlefield: [...n(4, 'Swamp'), ...n(5, 'Forest')], graveyard: ['Scavenged Brawler'] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }], { turn: 8 });
    const sk = cmd(s), sb = inz(s, 'Scavenged Brawler', 'graveyard'); use(s, sb, other, 0, [...n(3, 'Swamp'), ...n(2, 'Forest')], [[/target|choose.*creature/i, these(s, sk), 0]], { zone: 'graveyard' }); s.show('Brawler ability activated'); lands(s); zone(s, 'exile'); res(s, 'Brawler ability resolved', [[/choose|creature/i, these(s, sk), 0]]); ch(s, sk); att(s, [sk]); blk(s); dmg(s); people(s); s.show('Skullbriar trigger'); res(s, 'Skullbriar trigger resolved'); ch(s, sk); next(s, 'main2'); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, sk), 1]]); res(s, 'Kill resolved', [ZONE]); zone(s, 'command'); zone(s, 'graveyard'); costs(s, sk); cast(s, sk, 0, ['Swamp', ...n(3, 'Forest')], [], {}, 'command'); s.show('Skullbriar cast'); lands(s); res(s, 'Skullbriar resolved'); ch(s, sk);
  },
  'R8c-143'() {
    const s = new S('R8c-143', [{ battlefield: ['Ilharg, the Raze-Boar', 'Cityscape Leveler'], hand: ['Overlord of the Boilerbilges'] }, {}, {}, { battlefield: ['Lab Dragon'] }], { turn: 9 });
    const il = bf(s, 'Ilharg, the Raze-Boar'), cl = bf(s, 'Cityscape Leveler'), ov_ = inz(s, 'Overlord of the Boilerbilges', 'hand'), dr = bf(s, 'Lab Dragon', 3); order(s, /^Ilharg/i, /^Cityscape/i); att(s, [[il, 1], [cl, 2]], 1, [[/target/i, these(s, dr), 0]]); s.show('attack triggers'); res(s, 'Leveler trigger resolved'); zones(s, 'graveyard'); all(s, 3); W(s, [[/which player or planeswalker|attacking:/i, asked(s, these(s, 'p3')), 0, true], [/target/i, these(s, 'p3'), 0], [/hand|put|battlefield/i, these(s, ov_), 0, true]], () => res(s, 'Ilharg trigger resolved')); ch(s, ov_); combat(s); s.show('Overlord trigger'); each(s, 'resolved'); lives(s); blk(s); dmg(s); next(s, 'end'); s.show('end step'); each(s, 'resolved'); zone(s, 'hand'); all(s); lives(s);
  },
  'R8c-147'() {
    const s = new S('R8c-147', [{ command: ['Voja, Jaws of the Conclave'], battlefield: ['Shalai and Hallar', 'Lab Elf'] }, {}], { turn: 8 });
    const vo = cmd(s), sh = bf(s, 'Shalai and Hallar'), el = bf(s, 'Lab Elf'), T = [[/target/i, these(s, 'p1'), 0, true]]; cards(s); att(s, [vo]); s.show('Voja trigger'); res(s, 'Voja trigger resolved', T); for (const i of [vo, sh, el]) ch(s, i); cards(s); s.show('Shalai and Hallar triggers'); each(s, 'resolved', [], () => lives(s)); blk(s); dmg(s); people(s); for (const i of [vo, sh, el]) ch(s, i);
  },
  'R8c-151'() {
    const s = new S('R8c-151', [{ battlefield: ['Mari, the Killing Quill', 'Professional Face-Breaker', ...n(2, 'Swamp')], hand: ['Deadly Dispute'] }, { battlefield: SWAMPS, hand: ['Lab Kill'], exile: ['Lab Bear'] }], { turn: 8 });
    const ma = bf(s, 'Mari, the Killing Quill'), pf = bf(s, 'Professional Face-Breaker'), dd = inz(s, 'Deadly Dispute', 'hand'), be = inz(s, 'Lab Bear', 'exile', 1), see = () => { cards(s); s.note(`Treasures: ${perms(s, 'Treasure').length}`); }; counters(s, be, 'hit', 1, 1); zones(s, 'exile'); abs(s, pf); order(s, /Mari|hit counter/i, /Face-Breaker/i); att(s, [ma, pf]); blk(s); dmg(s); s.show('triggers'); res(s, 'Face-Breaker trigger resolved'); see(); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, ma), 1]]); costs(s, dd); cast(s, dd, 0, n(2, 'Swamp'), [[/sacrifice/i, these(s, ma), 0]]); s.show('Dispute cast'); lands(s); zone(s, 'graveyard'); res(s, 'Dispute resolved'); see(); s.show('stack now'); res(s, 'Kill gone'); zones(s, 'graveyard');
    res(s, 'Mari trigger resolved', [[/hit counter|remove/i, (q) => (q.kind === 'may' ? asked(s, true)(q) : these(s, be)(q)), 0, true]]); see(); zones(s, 'exile');
  },
  'R8c-155'() {
    const s = new S('R8c-155', [{ battlefield: ['Emperor of Bones', ...n(5, 'Swamp'), ...n(5, 'Mountain')], hand: ['Electrodominance', 'The Rise of Sozin'] }, { battlefield: ['Lab Ox'], graveyard: ['Lab Dragon'] }], { turn: 8 });
    const em = bf(s, 'Emperor of Bones'), ed = inz(s, 'Electrodominance', 'hand'), ts = inz(s, 'The Rise of Sozin', 'hand'), dr = inz(s, 'Lab Dragon', 'graveyard', 1); next(s, 'beginning_of_combat', [[/target/i, these(s, dr), 0]]); s.show('Emperor trigger'); res(s, 'Emperor trigger resolved'); zones(s, 'exile'); use(s, em, other, 0, n(2, 'Swamp')); res(s, 'adapt resolved'); ch(s, em); s.show('counter trigger'); res(s, 'counter trigger resolved', [[/exiled|creature card|put/i, these(s, dr), 0]]); ch(s, dr); att(s, [dr]); blk(s); dmg(s); next(s, 'main2'); costs(s, ed, 0, { x: 6 });
    cast(s, ed, 0, [...n(3, 'Swamp'), ...n(5, 'Mountain')], [[/target/i, these(s, 'p1'), 0]], { x: 6 }); s.show('Electrodominance cast'); lands(s); res(s, 'Electrodominance resolved', [[/cast|without paying/i, asked(s, these(s, ts)), 0, true]]); lives(s); s.show('stack now'); zone(s, 'graveyard'); res(s, 'Sozin resolved'); ch(s, ts); s.show('chapter trigger'); res(s, 'chapter I resolved'); zones(s, 'graveyard'); zones(s, 'exile'); boards(s); next(s, 'end'); s.show('end step'); each(s, 'resolved'); zones(s, 'graveyard'); zones(s, 'exile'); lives(s);
  },
  'R8c-159'() {
    const s = new S('R8c-159', [{ battlefield: ['Swamp', 'Forest'], hand: ["Assassin's Trophy"] }, { battlefield: ['Rampaging Baloths', 'Blasting Station', ...n(3, 'Forest')] }, {}], { turn: 9 });
    const rb = bf(s, 'Rampaging Baloths', 1), bs = bf(s, 'Blasting Station', 1); cast(s, "Assassin's Trophy", 0, ['Swamp', 'Forest'], [[/target/i, these(s, rb), 0]]); lands(s); use(s, bs, other, 1, [], [[/sacrifice/i, these(s, rb), 1], [/target/i, these(s, 'p0'), 1]]); s.show('Station activated'); zones(s, 'graveyard'); res(s, 'Station ability resolved'); lives(s); s.show('stack now'); res(s, 'Trophy gone'); zones(s, 'graveyard'); lands(s, 1); cards(s); all(s, 1);
  },
  'R8c-163'() {
    const s = new S('R8c-163', [{ battlefield: ['Lab Ox', 'Island', ...n(3, 'Forest')], hand: ['Wall of Runes', 'Heroic Intervention', 'Birds of Paradise'], library: ['Lab Rite'] }, { battlefield: [...SWAMPS, 'Mountain'], hand: ['Lab Kill', 'Lab Bolt'] }, { battlefield: n(2, 'Island'), hand: ['Lab Bounce'] }], { turn: 9 });
    const wr = inz(s, 'Wall of Runes', 'hand'), ox = bf(s, 'Lab Ox'), bi = inz(s, 'Birds of Paradise', 'hand'); cast(s, wr, 0, ['Island']); res(s, 'Wall resolved'); s.show('scry trigger'); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, ox), 1]]); cast(s, 'Lab Bounce', 2, n(2, 'Island'), [[/target/i, these(s, wr), 2]]); cast(s, 'Heroic Intervention', 0, n(2, 'Forest')); s.show('Intervention cast'); res(s, 'Intervention resolved'); ch(s, ox); ch(s, wr); res(s, 'Bounce gone'); res(s, 'Kill gone'); zones(s, 'graveyard'); s.show('stack now'); res(s, 'scry resolved', [[/scry|bottom|top/i, sendDown, 0]]); lib(s); cast(s, bi, 0, ['Forest']); res(s, 'Birds resolved'); ch(s, bi);
    cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, these(s, bi), 1]]); res(s, 'Bolt resolved'); zones(s, 'graveyard'); all(s); lands(s);
  },
  'R8c-167'() {
    const s = new S('R8c-167', [{ battlefield: ['Plains', 'Island', 'Island'], hand: ['Reflector Mage'] }, { battlefield: ['Reclamation Sage', 'Plains'], hand: ["Galadriel's Dismissal"] }], { turn: 8 });
    const rs = bf(s, 'Reclamation Sage', 1), gd = inz(s, "Galadriel's Dismissal", 'hand', 1); cast(s, 'Reflector Mage', 0, ['Plains', 'Island', 'Island']); W(s, [[/target/i, these(s, rs), 0]], () => res(s, 'Mage resolved')); s.show('Mage trigger'); costs(s, gd, 1); cast(s, gd, 1, ['Plains'], [[/kick/i, false, 1], [/target/i, these(s, rs), 1]]); s.show('Dismissal cast'); lands(s, 1); res(s, 'Dismissal resolved'); phased(s); res(s, 'Mage trigger gone'); zones(s, 'hand'); fx(s); goto_(s, 9, 'upkeep'); s.show("Opp's upkeep"); phased(s); ch(s, rs); fx(s); goto_(s, 9, 'main1'); s.show("Opp's main phase"); att(s, [rs], 0); blk(s); dmg(s);
  },
  'R8c-171'() {
    const s = new S('R8c-171', [{ battlefield: ['Arbor Elf', 'Forest', 'Forest'], hand: ['Manglehorn'] }, { battlefield: ['Sol Ring', 'Island'], hand: ['Misleading Signpost'] }], { turn: 8 });
    const ae = bf(s, 'Arbor Elf'), [fa, fb] = perms(s, 'Forest'), mh = inz(s, 'Manglehorn', 'hand'), sr = bf(s, 'Sol Ring', 1), ms = inz(s, 'Misleading Signpost', 'hand', 1); use(s, fa, mana, 0, []); float(s); use(s, ae, (a) => a.kind === 'activated', 0, [], [[/target/i, these(s, fa), 0]]); s.show('Arbor Elf activated'); float(s); res(s, 'Arbor Elf ability resolved'); lands(s); float(s); use(s, fa, mana, 0, []); use(s, fb, mana, 0, []); float(s); costs(s, mh); cast(s, mh, 0, []); s.show('Manglehorn cast'); float(s); W(s, [[/target/i, these(s, sr), 0]], () => res(s, 'Manglehorn resolved')); s.show('Manglehorn trigger');
    cast(s, ms, 1, ['Sol Ring', 'Island']); s.show('Signpost cast'); ch(s, sr); lands(s, 1); res(s, 'Signpost resolved'); ch(s, ms); s.show('stack now'); res(s, 'Manglehorn trigger resolved', [[/destroy/i, asked(s, true), 0]]); zones(s, 'graveyard'); all(s, 1);
  },
  'R8c-175'() {
    const s = new S('R8c-175', [{ command: ['Kolodin, Triumph Caster'], battlefield: n(4, 'Plains'), hand: ['Tune Up'], graveyard: ['Parhelion II'] }, { battlefield: n(4, 'Swamp'), hand: ['Lab Wrath'] }], { turn: 8 });
    const ko = cmd(s), pa = inz(s, 'Parhelion II', 'graveyard'); cast(s, 'Tune Up', 0, n(4, 'Plains'), [[/target/i, these(s, pa), 0]]); lands(s); res(s, 'Tune Up resolved'); ch(s, pa); s.show('Kolodin trigger'); res(s, 'Kolodin trigger resolved'); ch(s, pa); att(s, [pa]); s.show('Parhelion trigger'); each(s, 'resolved'); combat(s); many(s, 'Angel'); blk(s); dmg(s); dmg(s); goto_(s, 9, 'main1'); s.show("Opp's main phase"); ch(s, pa); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); res(s, 'Wrath resolved', [ZONE]); zones(s, 'graveyard'); zone(s, 'command'); all(s); lives(s); ch(s, ko);
  },
  'R8c-179'() {
    const s = new S('R8c-179', [{ battlefield: ['Rashmi, Eternities Crafter', 'Etali, Primal Storm'], library: ['Mossborn Hydra', 'Cold-Blooded Crew'] }, { library: ['Cityscape Leveler'] }, { battlefield: ['Lab Dragon'], library: ['Forest'] }], { turn: 9 });
    const et = bf(s, 'Etali, Primal Storm'), mh = L(s, 1), cb = L(s, 2), cl = L(s, 1, 1), fo = L(s, 1, 2), dr = bf(s, 'Lab Dragon', 2); order(s, /^Cityscape/i, /^Rashmi/i); att(s, [et]); s.show('Etali trigger'); W(s, [[/target/i, these(s, dr), 0], [/cast|without paying/i, asked(s, these(s, cl, mh)), 0]], () => res(s, 'Etali trigger resolved')); s.show('stack now'); zones(s, 'exile'); res(s, 'Rashmi trigger resolved', [[/cast|without paying/i, asked(s, these(s, cb)), 0]]); s.show('stack now'); W(s, [[/target/i, these(s, et), 0]], () => res(s, 'Crew resolved')); res(s, 'Crew trigger resolved'); ch(s, et); s.show('stack now');
    res(s, 'Leveler trigger resolved'); zones(s, 'graveyard'); all(s, 2); s.show('stack now'); res(s, 'next one resolved'); res(s, 'last one resolved'); all(s); combat(s); s.note(`the Forest is in ${s.zoneOf(fo)}`); zones(s, 'exile'); blk(s); dmg(s);
  },
  'R8c-183'() {
    const s = new S('R8c-183', [{ battlefield: ['Tyvar, Jubilant Brawler', 'Lab Elf'], library: ['Eladamri, Lord of Leaves', 'Forest', 'Lab Ox'] }, {}, { battlefield: ['Forest', 'Lab Bear'] }, {}], { turn: 9 });
    const ty = bf(s, 'Tyvar, Jubilant Brawler'), el = bf(s, 'Lab Elf'), ea = L(s, 1), be = bf(s, 'Lab Bear', 2); ch(s, ty); if (!s.t.cards[ty].counters.loyalty) counters(s, ty, 'loyalty', 3); ch(s, ty); use(s, ty, loy(-2), 0, []); s.show('minus two activated'); res(s, 'minus two resolved', [[/return|battlefield|graveyard/i, asked(s, these(s, ea)), 0, true]]); ch(s, ty); zone(s, 'graveyard'); ch(s, ea); ch(s, el); attempt(s, "Tyvar's plus ability in the same turn", () => use(s, ty, loy(1), 0, [])); next(s, 'beginning_of_combat'); tryAtt(s, 'Eladamri attacks', [[ea, 2]]); att(s, [el], 2); tryBlk(s, 'Lab Bear blocks Lab Elf', [[be, el]]); blk(s); dmg(s);
    goto_(s, 13, 'main1'); use(s, ty, loy(1), 0, [], [[/target/i, firstTry(s, el, ea), 0]]); s.show('plus one activated'); ch(s, ty); res(s, 'plus one resolved'); ch(s, ea); ch(s, ty);
  },
  'R8c-187'() {
    const s = new S('R8c-187', [{ battlefield: ['Pavel Chekov, First Posting', ...n(4, 'Forest'), ...n(4, 'Island')], hand: ['Lab Rite'], library: ['Lab Bear', 'Sol Ring', 'Island', 'Reclamation Sage', 'Lab Elf'] }, { battlefield: ['Lab Relic', ...n(2, 'Island')], hand: ['Reality Shift'] }, {}, {}], { turn: 9 });
    const pc = bf(s, 'Pavel Chekov, First Posting'), rs = L(s, 4); fromEnd(s, 9, 0, 'draw', [[/would draw a card/i, say1(s, /until a land/i), 0]]); zone(s, 'hand'); lib(s); s.show('draw step'); cast(s, 'Reality Shift', 1, n(2, 'Island'), [[/target/i, these(s, pc), 1]]); res(s, 'Reality Shift resolved'); zones(s, 'exile'); ch(s, rs); lib(s); goto_(s, 9, 'main1'); faceUp(s, rs, 0, ['Forest', 'Island', 'Island']); s.show('turned face up'); lands(s); ch(s, rs); all(s, 1); cast(s, 'Lab Rite', 0, ['Forest', 'Forest']); s.note('runner: Lab Rite has {B} in its cost and the play gives only Forests and Islands; the engine lets the player go on and says so in a note'); res(s, 'Rite resolved'); zone(s, 'hand'); lib(s);
  },
  'R8c-191'() {
    const s = new S('R8c-191', [{ battlefield: ['The Meathook Massacre', "Neyali, Suns' Vanguard", 'Lab Bear', ...n(4, 'Mountain')], hand: ['Spiteful Banditry'], library: ['Sol Ring'] }, { battlefield: ['Lab Elf', 'Lab Bear'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Ox'] }], { turn: 9 });
    const ny = bf(s, "Neyali, Suns' Vanguard"), sb = inz(s, 'Spiteful Banditry', 'hand'), sr = L(s, 1), [an] = tokX(s, 'Angel', 'Creature — Angel', ['W'], 4, 4, ['flying', 'vigilance']); ch(s, an); ch(s, ny); costs(s, sb, 0, { x: 2 }); cast(s, sb, 0, n(4, 'Mountain'), [], { x: 2 }); lands(s); res(s, 'Banditry resolved'); s.show('enters trigger'); res(s, 'enters trigger resolved'); zones(s, 'graveyard'); s.show('the other triggers'); each(s, 'resolved', [], () => lives(s)); many(s, 'Treasure'); boards(s); att(s, [an], 3); s.show('Neyali trigger'); res(s, 'Neyali trigger resolved'); zone(s, 'exile'); ch(s, an); blk(s); dmg(s); dmg(s); next(s, 'main2'); lives(s); costs(s, sr); offered(s, sr); cast(s, sr, 0, ['Treasure'], [], {}, 'exile'); s.show('Sol Ring cast'); res(s, 'Sol Ring resolved'); ch(s, sr); many(s, 'Treasure');
  },
  'R8c-195'() {
    const s = new S('R8c-195', [{ battlefield: ['Lab Elf', ...n(12, 'Forest')], hand: ['Finale of Devastation'], graveyard: ['Manglehorn'] }, { battlefield: ['Sol Ring', ...n(3, 'Island')], hand: ['Patchwork Banner'] }, { battlefield: ['Lab Relic'] }], { turn: 9 });
    const el = bf(s, 'Lab Elf'), mh = inz(s, 'Manglehorn', 'graveyard'), sr = bf(s, 'Sol Ring', 1), re = bf(s, 'Lab Relic', 2), fd = inz(s, 'Finale of Devastation', 'hand'), pb = inz(s, 'Patchwork Banner', 'hand', 1); costs(s, fd, 0, { x: 10 }); cast(s, fd, 0, n(12, 'Forest'), [], { x: 10 }); s.show('Finale cast'); lands(s); W(s, [[/target/i, these(s, sr), 0], [/graveyard|search|creature card/i, (q) => { s.note(`runner: asked (${q.kind}): ${q.text}`); return q.options ? say1(s, /^(only )?(your |the )?graveyard( only)?/i)(q) : q.kind === 'may' ? true : these(s, mh)(q); }, 0, true]], () => res(s, 'Finale resolved')); ch(s, mh); ch(s, el); s.show('Manglehorn trigger'); res(s, 'Manglehorn trigger resolved', [[/destroy/i, asked(s, true), 0]]); zones(s, 'graveyard'); ch(s, re);
    att(s, [[mh, 1], [el, 2]]); blk(s); dmg(s); goto_(s, 10, 'main1'); cast(s, pb, 1, n(3, 'Island')); res(s, 'Banner resolved', [[/type/i, word(s, 'Elf'), 1]]); ch(s, pb);
  },
  'R8c-199'() {
    const s = new S('R8c-199', [{ battlefield: ['Lab Dragon', ...n(5, 'Swamp')], hand: ["Patriarch's Bidding"], graveyard: ['Skithiryx, the Blight Dragon', 'Lab Elf'], library: ['Swamp'] }, { battlefield: ['Swamp', 'Forest'], hand: ["Assassin's Trophy"], graveyard: ['Lab Elf', 'Lab Ox'] }, { graveyard: ['Lab Dragon', 'Lab Bear'] }], { turn: 9 });
    const dr = bf(s, 'Lab Dragon'), sw = L(s, 1); cast(s, "Patriarch's Bidding", 0, n(5, 'Swamp')); s.show('Bidding cast'); lands(s); cast(s, "Assassin's Trophy", 1, ['Swamp', 'Forest'], [[/target/i, these(s, dr), 1]]); res(s, 'Trophy resolved', [[/search|basic|library/i, (q) => (q.kind === 'may' ? asked(s, true)(q) : these(s, sw)(q)), 0, true]]); ch(s, sw); zones(s, 'graveyard'); res(s, 'Bidding resolved', [[/type/i, word(s, 'Dragon'), 0], [/type/i, word(s, 'Elf'), 1], [/type/i, word(s, 'Elf'), 2]]); boards(s); zones(s, 'graveyard');
  },
  'R8c-203'() {
    const s = new S('R8c-203', [{ command: ['Seven of Nine'], battlefield: ['Vision, Synthezoid Avenger', ...n(3, 'Island')], hand: ['Stock Up'], library: ['Sol Ring', 'Vampiric Tutor', 'Lab Relic', 'Island', 'Swamp', 'Lab Bear'] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }, {}, {}], { turn: 9 });
    cmd(s); const vi = bf(s, 'Vision, Synthezoid Avenger'), [, vt, re] = s.t.players[0].zones.library; cast(s, 'Stock Up', 0, n(3, 'Island')); s.show('Stock Up cast'); W(s, [[/choose 1 for|choose one|mode/i, say1(s, /phase/i), 0]], () => cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, vi), 1]])); s.show('triggers'); res(s, 'top of the stack resolved'); zone(s, 'hand'); res(s, 'next one resolved'); phased(s); res(s, 'next one resolved'); zones(s, 'graveyard'); s.show('stack now'); res(s, 'Stock Up resolved', [[/hand|put|look/i, these(s, vt, re), 0]]); zone(s, 'hand'); lib(s); phased(s); goto_(s, 13, 'upkeep'); ch(s, vi); phased(s); s.show('your upkeep');
  },
  'R8c-207'() {
    const s = new S('R8c-207', [{ battlefield: n(7, 'Plains'), hand: ['Skyclave Apparition', 'Wrath of God'] }, { battlefield: ['Displacer Kitten', 'Etali, Primal Storm'] }], { turn: 8 });
    const sa = inz(s, 'Skyclave Apparition', 'hand'), ki = bf(s, 'Displacer Kitten', 1), et = bf(s, 'Etali, Primal Storm', 1); cast(s, sa, 0, n(3, 'Plains')); W(s, [[/target/i, firstTry(s, et, ki), 0]], () => res(s, 'Apparition resolved')); s.show('enters trigger'); res(s, 'enters trigger resolved'); zones(s, 'exile'); cast(s, 'Wrath of God', 0, n(4, 'Plains')); lands(s); res(s, 'Wrath resolved'); zones(s, 'graveyard'); s.show('leaves trigger'); res(s, 'leaves trigger resolved'); boards(s); zones(s, 'exile'); zones(s, 'graveyard');
  },
  'R8c-211'() {
    const s = new S('R8c-211', [{ battlefield: ['Mondrak, Glory Dominus', 'Lab Bear', 'Lab Relic', ...n(2, 'Plains')] }, { battlefield: n(3, 'Plains'), hand: ['Stroke of Midnight'] }], { turn: 8 });
    const mo = bf(s, 'Mondrak, Glory Dominus'), be = bf(s, 'Lab Bear'), re = bf(s, 'Lab Relic'); cast(s, 'Stroke of Midnight', 1, n(3, 'Plains'), [[/target/i, these(s, mo), 1]]); s.show('Stroke cast'); let k = 0; use(s, mo, other, 0, n(2, 'Plains'), [[/2 life|\/P/i, (q) => { s.note(`runner: Phyrexian question ${++k} (${q.kind})`); return q.options ? opt(s, k > 1 ? /life/i : /\{W\}|mana/i)(q) : q.kind === 'number' ? 1 : k > 1; }, 0, true], [/sacrifice/i, these(s, be, re), 0]]); s.show('Mondrak ability activated'); lives(s); lands(s); zones(s, 'graveyard'); res(s, 'Mondrak ability resolved'); ch(s, mo); res(s, 'Stroke resolved'); ch(s, mo); many(s, 'Human'); many(s, 'Human', 1); lives(s);
  },
  'R8c-215'() {
    const s = new S('R8c-215', [{ command: ['Kaalia of the Vast'], hand: ['Angel of Despair'] }, { battlefield: ['Lab Dragon', ...SWAMPS], hand: ['Lab Kill'] }], { turn: 8 });
    const ka = cmd(s), ad = inz(s, 'Angel of Despair', 'hand'), dr = bf(s, 'Lab Dragon', 1); att(s, [ka]); s.show('Kaalia trigger'); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, ka), 1]]); res(s, 'Kill resolved', [ZONE]); zone(s, 'command'); zone(s, 'graveyard'); s.show('stack now'); W(s, [[/target/i, these(s, dr), 0], [/hand|put|battlefield/i, (q) => (q.kind === 'may' ? asked(s, true)(q) : these(s, ad)(q)), 0, true]], () => res(s, 'Kaalia trigger resolved')); ch(s, ad); combat(s); s.show('Angel trigger'); res(s, 'Angel trigger resolved'); zones(s, 'graveyard'); blk(s); dmg(s); people(s);
  },
  'R8c-219'() {
    const s = new S('R8c-219', [{ command: ['Ingris Stingerquill'], battlefield: ['Lavaclaw Reaches', 'Swamp', ...n(2, 'Mountain')] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }], { turn: 8 });
    const ig = cmd(s), lr = bf(s, 'Lavaclaw Reaches'); use(s, lr, other, 0, ['Swamp', ...n(2, 'Mountain')]); lands(s); res(s, 'animated'); ch(s, lr); att(s, [ig, lr]); s.show('Ingris triggers'); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, lr), 1]]); res(s, 'Kill resolved'); zones(s, 'graveyard'); s.show('stack now'); each(s, 'resolved', [], () => lives(s)); blk(s); dmg(s); people(s);
  },
});
