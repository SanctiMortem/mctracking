// @ts-nocheck
/** Audit round 8, chunk c4: transcripts of the described plays. `npx tsx <this file> R8c-00N …` plays some, without ids all. */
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
  'R8c-004'() {
    const s = new S('R8c-004', [{ command: ['Galadriel, Light of Valinor'], battlefield: ['Lab Bear', ...n(3, 'Plains'), 'Island'], hand: ["Galadriel's Dismissal", 'Fierce Guardianship'] }, { battlefield: ['Lab Ox', ...n(4, 'Swamp'), ...n(2, 'Island')], hand: ['Lab Wrath', 'Lab No'] }], { turn: 8 });
    const ga = cmd(s), be = bf(s, 'Lab Bear'), gd = inz(s, "Galadriel's Dismissal", 'hand'), fg = inz(s, 'Fierce Guardianship', 'hand'), ln = inz(s, 'Lab No', 'hand', 1), see = () => { phased(s); ch(s, ga); ch(s, be); }; fromEnd(s, 9, 1, 'main1'); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); costs(s, gd, 0, { kicked: 1 }); cast(s, gd, 0, [...n(3, 'Plains'), 'Island'], [[/target/i, these(s, 'p0'), 0]], { kicked: 1 }); s.show('Dismissal cast'); lands(s); cast(s, ln, 1, n(2, 'Island'), [[/target/i, these(s, gd), 1]]); costs(s, fg); cast(s, fg, 0, [], [[/target/i, these(s, ln), 0]], otherWay(s, fg)); s.show('Guardianship cast');
    res(s, 'Guardianship resolved'); zones(s, 'graveyard'); s.show('stack now'); res(s, 'Dismissal resolved'); see(); lands(s); s.show('stack now'); res(s, 'Wrath resolved'); zones(s, 'graveyard'); goto_(s, 10, 'upkeep'); s.show('your upkeep'); see(); lands(s);
  },
  'R8c-008'() {
    const s = new S('R8c-008', [{ battlefield: ["Innkeeper's Talent", 'Lab Bear', ...n(5, 'Forest')], hand: ['Inscription of Abundance'] }, {}, { battlefield: ['Lab Dragon', ...SWAMPS], hand: ['Lab Kill'] }], { turn: 9 });
    const it = bf(s, "Innkeeper's Talent"), be = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 2), ia = inz(s, 'Inscription of Abundance', 'hand'); setLevel(s, it, 3); ch(s, it); ch(s, be); costs(s, ia, 0, { kicked: 1 }); cast(s, ia, 0, n(5, 'Forest'), [[MODE, (q) => { if (q.kind === 'choose_modes') tryAns(s, 'the first mode twice', ['0', '0']); return md(s, 0, 1, 2)(q); }, 0], [/target/i, byWords(s, [/which player/i, ['p0']], [/fight/i, (() => { let k = 0; return (q) => these(s, k++ ? dr : be)(q); })()], [/counter/i, [be]]), 0, true]], { kicked: 1 }); s.show('Inscription cast'); lands(s); res(s, 'Inscription resolved'); ch(s, be); lives(s); zones(s, 'graveyard');
    cast(s, 'Lab Kill', 2, SWAMPS, [[/target/i, these(s, be), 2]]); s.show('ward trigger'); lands(s, 2); res(s, 'ward trigger resolved', [[/ward|pay/i, asked(s, false), 2]]); s.show('stack now'); each(s, 'resolved'); zones(s, 'graveyard'); ch(s, be);
  },
  'R8c-012'() {
    const s = new S('R8c-012', [{ battlefield: ['Lab Relic', ...n(2, 'Mountain'), 'Plains'], hand: ['Wear // Tear'] }, { command: ['Kaalia of the Vast'], battlefield: ['Lab Relic', 'Lab Shrine'], hand: ['Deflecting Swat'] }, { battlefield: ['Lab Shrine'] }], { turn: 9 });
    cmd(s, 1); const wt = s.t.players[0].zones.hand[0], mr = bf(s, 'Lab Relic'), or = bf(s, 'Lab Relic', 1), os = bf(s, 'Lab Shrine', 1), cs = bf(s, 'Lab Shrine', 2), ds = inz(s, 'Deflecting Swat', 'hand', 1); costs(s, wt, 0, { half: 'fuse' }); cast(s, wt, 0, [...n(2, 'Mountain'), 'Plains'], [[/target/i, byWords(s, [/artifact/i, [or]], [/enchantment/i, [os]]), 0, true]], { half: 'fuse' }); s.show('Wear // Tear cast'); lands(s); costs(s, ds, 1); cast(s, ds, 1, [], [[/target/i, these(s, wt), 1]], otherWay(s, ds, 1)); s.show('Swat cast');
    res(s, 'Swat resolved', [[/target/i, (q) => { if (q.kind === 'may') return asked(s, true)(q); s.note(`runner: asked: ${nm(s, s.snap.pending.seat)} (${q.kind}) ${q.text}`); const ench = /enchantment|Shrine/i.test(q.text); if (ench) tryAns(s, "a Lab Relic for Tear's target", [mr]); return these(s, ench ? cs : mr)(q); }, 1, true]]); s.show('stack now'); res(s, 'Wear // Tear resolved'); zones(s, 'graveyard'); boards(s);
  },
  'R8c-016'() {
    const s = new S('R8c-016', [{ battlefield: ['Marwyn, the Nurturer', ...n(2, 'Forest')], hand: ['The Great Henge', 'Elvish Warmaster', 'Elvish Mystic'], library: ['Lab Relic', 'Lab Rite'] }, {}, {}], { turn: 9 });
    const ma = bf(s, 'Marwyn, the Nurturer'), th = inz(s, 'The Great Henge', 'hand'), ew = inz(s, 'Elvish Warmaster', 'hand'), em = inz(s, 'Elvish Mystic', 'hand'), see = () => { for (const i of [ma, ew, em]) ch(s, i); cards(s); }; counters(s, ma, '+1/+1', 4); ch(s, ma); costs(s, th); use(s, ma, mana, 0, []); float(s); cast(s, th, 0, []); s.show('Henge cast'); float(s); lands(s); res(s, 'Henge resolved'); use(s, th, mana, 0, []); float(s); lives(s); cast(s, ew, 0, []); float(s); res(s, 'Warmaster resolved'); s.show('triggers'); each(s, 'resolved', [], see); zone(s, 'hand'); float(s); cast(s, em, 0, []); float(s); res(s, 'Mystic resolved'); s.show('triggers'); each(s, 'resolved', [], see); zone(s, 'hand'); all(s); many(s, 'Elf Warrior'); lands(s); lives(s);
  },
  'R8c-020'() {
    const s = new S('R8c-020', [{ battlefield: ['Lab Ox', 'Lab Bear', ...n(5, 'Mountain'), ...n(2, 'Swamp')], hand: ['Great Train Heist', 'Baleful Mastery'] }, { battlefield: ['Lab Dragon'] }], { turn: 8 });
    const ox = bf(s, 'Lab Ox'), be = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1), bm = inz(s, 'Baleful Mastery', 'hand'), gh = inz(s, 'Great Train Heist', 'hand'); att(s, [ox, be]); costs(s, bm); cast(s, bm, 0, SWAMPS, [[/target/i, these(s, dr), 0]], otherWay(s, bm)); s.show('Mastery cast'); lands(s); cards(s); res(s, 'Mastery resolved', [[/opponent/i, these(s, 'p1'), 0]]); cards(s); zones(s, 'exile'); blk(s); costs(s, gh);
    cast(s, gh, 0, n(5, 'Mountain'), [[MODE, md(s, 0, 2), 0], [/target/i, these(s, 'p1'), 0]]); s.show('Heist cast'); lands(s); res(s, 'Heist resolved'); ch(s, ox); ch(s, be); combat(s); dmg(s); s.show('triggers'); each(s, 'resolved'); many(s, 'Treasure'); around(s); who(s); around(s); who(s); s.show('after the first combat'); att(s, [ox, be]); blk(s); dmg(s); s.show('triggers'); each(s, 'resolved'); many(s, 'Treasure'); lives(s); next(s, 'main2');
  },
  'R8c-024'() {
    const s = new S('R8c-024', [{ battlefield: [...n(3, 'Forest'), 'Mountain', 'Swamp'], hand: ['Overlord of the Hauntwoods', 'Noxious Gearhulk'] }, { battlefield: ['Lab Dragon'] }], { turn: 8 });
    const oh = inz(s, 'Overlord of the Hauntwoods', 'hand'), ng = inz(s, 'Noxious Gearhulk', 'hand'), dr = bf(s, 'Lab Dragon', 1); costs(s, oh); cast(s, oh, 0, n(3, 'Forest'), [], otherWay(s, oh, 0, /impending/i)); s.show('Overlord cast'); lands(s); s.note(`on the stack: ${JSON.stringify(s.snap.stack.items.at(-1).source).slice(0, 400)}`); res(s, 'Overlord resolved'); ch(s, oh); s.show('Overlord trigger'); res(s, 'Overlord trigger resolved'); const ev = bf(s, 'Everywhere'); ch(s, ev); abs(s, ev); goto_(s, 8, 'end'); s.show('end step'); each(s, 'resolved'); ch(s, oh); goto_(s, 9, 'end'); each(s, 'resolved'); ch(s, oh);
    goto_(s, 10, 'main1'); ch(s, oh); ch(s, ev); lands(s); costs(s, ng); if (!cast(s, ng, 0, [...n(3, 'Forest'), 'Mountain', 'Swamp', `${ev}:B`]) && s.zoneOf(ng) === 'hand') { s.note('runner: the engine finds no mana ability on the land token; so that the play can go on, the same six lands are tapped by hand and the spell is cast with "paid by hand"'); for (const i of [...perms(s, 'Forest'), bf(s, 'Mountain'), bf(s, 'Swamp'), ev]) tapd(s, i, true); cast(s, ng, 0, 'self'); } lands(s); res(s, 'Gearhulk resolved', [[/target/i, firstTry(s, oh, dr), 0]]); s.show('Gearhulk trigger'); res(s, 'Gearhulk trigger resolved', [[/destroy/i, asked(s, true), 0]]); zones(s, 'graveyard'); lives(s); next(s, 'end'); s.show('end step'); each(s, 'resolved'); ch(s, oh);
  },
  'R8c-028'() {
    const s = new S('R8c-028', [{ battlefield: ['Lab Bear', 'Mountain', 'Forest', 'Island', 'Forest'], hand: ['Violent Outburst'], library: ['Forest', 'Cultivate', 'Up the Beanstalk', 'Mountain'] }, {}], { turn: 8 });
    const be = bf(s, 'Lab Bear'), ub = L(s, 3); att(s, [be]); blk(s); cast(s, 'Violent Outburst', 0, ['Mountain', 'Forest', 'Island']); s.show('Outburst cast'); lands(s); res(s, 'cascade resolved', [[/cast|without paying/i, asked(s, these(s, ub)), 0, true]]); s.show('stack now'); zones(s, 'exile'); lib(s); s.note(`library from the bottom: ${s.t.players[0].zones.library.slice(-3).map((i) => s.name(i)).join(', ')}`); res(s, 'Beanstalk resolved'); s.show('stack now'); res(s, 'Beanstalk trigger resolved'); zone(s, 'hand'); cards(s); res(s, 'Outburst resolved'); ch(s, be); dmg(s); cards(s);
  },
  'R8c-032'() {
    const s = new S('R8c-032', [{ command: ['Kitt Kanto, Mayhem Diva'], battlefield: ['Quest for Renewal', 'Idol of Oblivion', 'Lab Bear', 'Mountain', 'Forest', 'Plains', 'Forest'], hand: ['Commercial District'], library: ['Lab Relic', 'Lab Rite'] }, {}], { turn: 8 });
    const kk = s.t.players[0].zones.command[0], q_ = bf(s, 'Quest for Renewal'), io = bf(s, 'Idol of Oblivion'), be = bf(s, 'Lab Bear'), cd = inz(s, 'Commercial District', 'hand'), draws = (a) => a.kind === 'activated' && /"draw"/.test(JSON.stringify(a)), YES = [/quest counter/i, asked(s, true), 0, true]; counters(s, q_, 'quest', 1); attempt(s, "the Idol's draw ability", () => use(s, io, draws, 0, [])); landNow(s, cd); ch(s, cd); ch(s, q_); s.show('surveil trigger'); res(s, 'surveil resolved', [[/surveil|graveyard|library/i, sendDown, 0]]); zone(s, 'graveyard'); lib(s); costs(s, kk); cast(s, kk, 0, ['Mountain', 'Forest', 'Plains', 'Forest'], [], {}, 'command'); lands(s); res(s, 'Kitt resolved'); res(s, 'Kitt trigger resolved'); const ci = bf(s, 'Citizen'); ch(s, ci);
    use(s, io, draws, 0, []); res(s, 'Idol ability resolved'); zone(s, 'hand'); ch(s, q_); next(s, 'beginning_of_combat'); s.show('beginning of combat'); W(s, [YES, [/target/i, these(s, be), 0, true], [/tap/i, (q) => (q.kind === 'may' ? asked(s, true)(q) : these(s, kk, ci)(q)), 0, true]], () => each(s, 'resolved', [], () => { ch(s, q_); ch(s, kk); ch(s, ci); ch(s, be); })); fx(s); att(s, [be]); s.show('Quest trigger'); each(s, 'resolved', [YES]); ch(s, q_); ch(s, be); blk(s); dmg(s); goto_(s, 9, 'upkeep'); s.show("Opp's upkeep"); all(s); lands(s);
  },
  'R8c-036'() {
    const s = new S('R8c-036', [{ battlefield: ['Aura Shards', 'Beast Whisperer', ...n(6, 'Forest'), ...n(2, 'Plains')], hand: ['Realmwalker'], library: ['Forest', 'Elvish Mystic', 'Plains', 'Lab Bear'] }, { battlefield: ['Lab Relic', 'Lab Shrine'] }], { turn: 8 });
    const rw = inz(s, 'Realmwalker', 'hand'), em = L(s, 2), be = L(s, 4), re = bf(s, 'Lab Relic', 1), sh = bf(s, 'Lab Shrine', 1), D_ = [[/destroy/i, asked(s, true), 0]]; cast(s, rw, 0, n(3, 'Forest')); s.show('Realmwalker cast'); res(s, 'Whisperer trigger resolved'); zone(s, 'hand'); W(s, [[/type/i, word(s, 'Elf'), 0], [/target/i, these(s, re), 0]], () => res(s, 'Realmwalker resolved')); ch(s, rw); s.show('Shards trigger'); res(s, 'Shards trigger resolved', D_); zones(s, 'graveyard'); lib(s); topSeen(s); offered(s, em); costs(s, em); cast(s, em, 0, ['Forest'], [], {}, 'library'); s.show('Mystic cast'); lands(s); res(s, 'Whisperer trigger resolved'); zone(s, 'hand'); lib(s); W(s, [[/target/i, these(s, sh), 0]], () => res(s, 'Mystic resolved')); s.show('Shards trigger'); res(s, 'Shards trigger resolved', D_); zones(s, 'graveyard');
    lib(s); offered(s, be); attempt(s, 'Lab Bear from the top of the library', () => cast(s, be, 0, ['Forest', 'Forest'], [], {}, 'library'));
  },
  'R8c-040'() {
    const s = new S('R8c-040', [{ battlefield: ['Scythecat Cub', 'Restless Ridgeline', 'Sakura-Tribe Elder', ...n(2, 'Mountain'), ...n(2, 'Forest')], hand: ['Forest'], library: ['Forest'] }, {}, {}, {}], { turn: 9 });
    const cu = bf(s, 'Scythecat Cub'), rr = bf(s, 'Restless Ridgeline'), se = bf(s, 'Sakura-Tribe Elder'), old = [...perms(s, 'Mountain'), ...perms(s, 'Forest')], fo = inz(s, 'Forest', 'hand'), fl = L(s, 1), T = [[/target/i, these(s, cu), 0]]; counters(s, cu, '+1/+1', 2); ch(s, cu); W(s, T, () => landNow(s, fo)); s.show('Cub trigger'); res(s, 'Cub trigger resolved'); ch(s, cu); use(s, rr, says(/\{2\}\{R\}\{G\}/), 0, old); lands(s); res(s, 'Ridgeline animated'); ch(s, rr); att(s, [[cu, 1], [rr, 2]], 1, T); s.show('Ridgeline trigger'); res(s, 'Ridgeline trigger resolved'); ch(s, cu); combat(s); blk(s);
    W(s, [...T, [/search|basic|library/i, these(s, fl), 0]], () => { use(s, se, other, 0, []); s.show('Elder activated'); res(s, 'Elder ability resolved'); }); ch(s, fl); s.show('Cub trigger'); res(s, 'Cub trigger resolved'); ch(s, cu); dmg(s);
  },
  'R8c-044'() {
    const s = new S('R8c-044', [{ battlefield: ['Earthbending Student', 'Esper Sentinel', ...n(3, 'Forest'), ...n(2, 'Mountain')], hand: ['Toph, Greatest Earthbender'] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }, {}, {}], { turn: 9 });
    const [fa, fb, fc] = perms(s, 'Forest'), to = inz(s, 'Toph, Greatest Earthbender', 'hand'); cast(s, to, 0, [fb, fc, 'Mountain', 'Mountain']); lands(s); W(s, [[/target/i, these(s, fa), 0]], () => res(s, 'Toph resolved')); s.show('Toph trigger'); res(s, 'Toph trigger resolved'); ch(s, fa, 'Forest A'); att(s, [fa]); ch(s, fa, 'Forest A'); blk(s); dmg(s); cards(s); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, fa), 1]]); s.show('Sentinel trigger'); res(s, 'Sentinel trigger resolved', [[/pay/i, asked(s, false), 1]]); cards(s); res(s, 'Kill resolved'); s.show('return trigger'); res(s, 'return trigger resolved'); ch(s, fa, 'Forest A'); combat(s); next(s, 'main2'); lives(s);
  },
  'R8c-048'() {
    const s = new S('R8c-048', [{ battlefield: ['Havi, the All-Father', 'Ilharg, the Raze-Boar', ...n(2, 'Forest')], hand: ['Mogis, God of Slaughter'], graveyard: ['Ephara, God of the Polis'], library: ['Plains', 'Island', 'Lab Rite', 'Lab Relic', 'Lab Elf'] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }], { turn: 8 });
    const il = bf(s, 'Ilharg, the Raze-Boar'), mg = inz(s, 'Mogis, God of Slaughter', 'hand'), ep = inz(s, 'Ephara, God of the Polis', 'graveyard'); att(s, [il]); s.show('Ilharg trigger'); res(s, 'Ilharg trigger resolved', [[/hand|put|battlefield/i, these(s, mg), 0, true]]); ch(s, mg); combat(s); blk(s); order(s, /^Ilharg/i, /^Havi/i); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, il), 1]]); W(s, [[/target/i, firstTry(s, il, ep), 0]], () => res(s, 'Kill resolved')); s.show('two triggers'); res(s, 'Havi trigger resolved'); ch(s, ep); zone(s, 'graveyard'); res(s, 'Ilharg dies trigger resolved', [[/library/i, asked(s, true), 0]]); lib(s); zone(s, 'graveyard'); dmg(s);
    next(s, 'end'); s.show('end step'); each(s, 'resolved'); zone(s, 'hand'); goto_(s, 9, 'upkeep'); s.show("Opp's upkeep"); lives(s);
  },
  'R8c-052'() {
    const s = new S('R8c-052', [{ command: ['Yedora, Grave Gardener'], battlefield: ['Lotus Cobra', 'Dust Bowl', ...n(2, 'Forest')], hand: ['Yavimaya, Cradle of Growth'] }, { battlefield: ['Island', ...SWAMPS], hand: ['Lab Kill'] }], { turn: 8 });
    const lc = bf(s, 'Lotus Cobra'), db = bf(s, 'Dust Bowl'), F = perms(s, 'Forest'), yc = inz(s, 'Yavimaya, Cradle of Growth', 'hand'), ye = s.t.players[0].zones.command[0], is = bf(s, 'Island', 1); landNow(s, yc); s.show('Cobra trigger'); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, lc), 1]]); res(s, 'Kill resolved'); s.show('stack now'); res(s, 'Cobra trigger resolved', [[/colou?r|mana/i, (q) => { s.note(`runner: asked (${q.kind}): ${(q.options ?? []).join(' | ')}`); return Math.max(0, (q.options ?? []).findIndex((o) => /green|\{G\}/i.test(o))); }, 0]]); float(s); for (const i of [yc, db, is]) { ch(s, i); abs(s, i); }
    attempt(s, "Opp's Island for {G}", () => use(s, is, makes('G'), 1, [])); attempt(s, "Opp's Island for {U}", () => use(s, is, makes('U'), 1, [])); costs(s, ye); for (const i of [yc, db, ...F]) use(s, i, makes('G'), 0, []); float(s); lands(s); cast(s, ye, 0, [], [], {}, 'command'); s.show('Yedora cast'); float(s); res(s, 'Yedora resolved'); ch(s, ye);
  },
  'R8c-056'() {
    const s = new S('R8c-056', [{ battlefield: ['Atla Palani, Nest Tender', 'Pathbreaker Ibex', 'Lab Bear', 'Plains'], hand: ['Shields of Velis Vel'], library: ['Forest', 'Lab Ox'] }, { battlefield: ['Lab Dragon', ...SWAMPS], hand: ['Lab Kill'] }], { turn: 8 });
    const at = bf(s, 'Atla Palani, Nest Tender'), ib = bf(s, 'Pathbreaker Ibex'), be = bf(s, 'Lab Bear'), ox = L(s, 2), dr = bf(s, 'Lab Dragon', 1), see = () => { for (const i of [ib, be, at]) ch(s, i); }; att(s, [ib, be]); s.show('Ibex trigger'); res(s, 'Ibex trigger resolved'); see(); blk(s, [[dr, ib]]); cast(s, 'Shields of Velis Vel', 0, ['Plains'], [[/target/i, these(s, 'p0'), 0]]); res(s, 'Shields resolved'); see(); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, be), 1]]); res(s, 'Kill resolved'); s.show('Atla trigger'); res(s, 'Atla trigger resolved'); ch(s, ox); lib(s); combat(s); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Dragon': 5 }), 0]]); zones(s, 'graveyard'); see();
  },
  'R8c-060'() {
    const s = new S('R8c-060', [{ battlefield: ['Seven of Nine', 'Chrome Host Seedshark', ...n(4, 'Island'), 'Swamp'], hand: ['Amazing Acrobatics'] }, { battlefield: ['Lab Dragon', ...n(4, 'Swamp'), ...n(2, 'Island')], hand: ['Lab Wrath', 'Lab No'] }], { turn: 8 });
    const aa = inz(s, 'Amazing Acrobatics', 'hand'), dr = bf(s, 'Lab Dragon', 1), lw = inz(s, 'Lab Wrath', 'hand', 1); fromEnd(s, 9, 1, 'main1'); cards(s); cast(s, lw, 1, n(4, 'Swamp')); order(s, /^Chrome/i, /^Seven/i); cast(s, aa, 0, n(3, 'Island'), [[MODE, md(s, 0, 1), 0], [/target/i, byWords(s, [/counter/i, [lw]], [/tap/i, [dr]]), 0, true]]); s.show('Acrobatics cast'); res(s, 'Seven trigger resolved'); cards(s); s.show('stack now'); res(s, 'Seedshark trigger resolved'); const ic = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken); ch(s, ic); cast(s, 'Lab No', 1, n(2, 'Island'), [[/target/i, these(s, aa), 1]]); res(s, 'Lab No resolved'); ch(s, dr); s.show('stack now'); res(s, 'Wrath resolved'); zones(s, 'graveyard'); boards(s);
    use(s, ic, other, 0, ['Island', 'Swamp']); s.show('Incubator activated'); res(s, 'transformed'); ch(s, ic); cards(s);
  },
  'R8c-064'() {
    const s = new S('R8c-064', [{ battlefield: ['Restricted Office // Lecture Hall', 'Lab Ox', ...n(3, 'Forest'), ...n(4, 'Plains')], hand: ['Carven Caryatid'] }, { battlefield: ['Lab Dragon', 'Lab Bear', ...n(2, 'Island'), ...n(2, 'Island')], hand: ['Lab Bounce', 'Lab No'] }], { turn: 8 });
    const rm = s.t.players[0].zones.battlefield[0], cc = inz(s, 'Carven Caryatid', 'hand'), lb = inz(s, 'Lab Bounce', 'hand', 1); s.setup({ type: 'choose', seat: 0, iid: rm, key: 'door1', value: '1' }); ch(s, rm); cast(s, cc, 0, n(3, 'Forest')); res(s, 'Caryatid resolved'); res(s, 'Caryatid trigger resolved'); cards(s); if (s.act({ kind: 'unlock', seat: 0, iid: rm, door: 0, pay: { sources: s.sources(n(4, 'Plains'), 0) } }, 'unlocks Restricted Office (taps 4 Plains)')) s.replies(); s.show('after the unlock'); lands(s); s.note(`last spell or ability on the stack: ${s.snap?.stack.items.map((x) => `${x.source?.name} (${x.kind ?? ''})`).join(' | ') || 'nothing'}`);
    ch(s, rm); ch(s, cc); attempt(s, 'Lab Bounce on Carven Caryatid', () => cast(s, lb, 1, n(1, 'Island'), [[/target/i, these(s, cc), 1]])); res(s, 'unlock trigger resolved'); zones(s, 'graveyard'); boards(s); ch(s, rm); ch(s, cc);
  },
  'R8c-068'() {
    const s = new S('R8c-068', [{ battlefield: ['Tyvar the Bellicose', 'Haldir, Lórien Lieutenant', 'Dwynen, Gilt-Leaf Daen', 'Elvish Mystic', ...n(5, 'Forest')] }, { battlefield: ['Lab Dragon'] }], { turn: 8 });
    const ty = bf(s, 'Tyvar the Bellicose'), ha = bf(s, 'Haldir, Lórien Lieutenant'), dw = bf(s, 'Dwynen, Gilt-Leaf Daen'), em = bf(s, 'Elvish Mystic'), dr = bf(s, 'Lab Dragon', 1), see = () => { for (const i of [ty, ha, dw, em]) ch(s, i); }; counters(s, ha, '+1/+1', 2); see(); use(s, ha, other, 0, [...n(5, 'Forest'), 'Elvish Mystic']); s.show('Haldir activated'); lands(s); res(s, 'first of the stack resolved'); see(); s.show('stack now'); if (s.snap.stack.items.length) res(s, 'second of the stack resolved'); see(); att(s, [ty, ha, dw]); s.show('attack triggers'); each(s, 'resolved', [], see); lives(s); blk(s, [[dr, ha]]); dmg(s); see(); ch(s, dr); zones(s, 'graveyard');
  },
  'R8c-072'() {
    const s = new S('R8c-072', [{ battlefield: ['Ancient Greenwarden', ...n(3, 'Forest'), ...n(2, 'Plains')], hand: ['McCoy, Not a Bricklayer'], graveyard: ['Vulcan'] }, {}, {}, {}], { turn: 9 });
    const ag = bf(s, 'Ancient Greenwarden'), mc = inz(s, 'McCoy, Not a Bricklayer', 'hand'), vu = inz(s, 'Vulcan', 'graveyard'); cast(s, mc, 0, [...n(3, 'Forest'), ...n(2, 'Plains')]); lands(s); res(s, 'McCoy resolved'); s.show('McCoy triggers'); each(s, 'resolved', [], () => { ch(s, mc); ch(s, ag); }); landNow(s, vu, 0, 'graveyard'); ch(s, vu); s.show('Vulcan triggers'); each(s, 'resolved', [], () => lives(s)); lives(s); att(s, [ag]); blk(s); dmg(s);
  },
  'R8c-076'() {
    const s = new S('R8c-076', [{ battlefield: ['Vorinclex, Monstrous Raider', 'Lab Bear', ...n(10, 'Forest')], hand: ['Craterhoof Behemoth', 'Wrap in Vigor'] }, { battlefield: ['Lab Dragon'] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }], { turn: 9 });
    const vo = bf(s, 'Vorinclex, Monstrous Raider'), be = bf(s, 'Lab Bear'), cb = inz(s, 'Craterhoof Behemoth', 'hand'), dr = bf(s, 'Lab Dragon', 1), see = () => { for (const i of [cb, vo, be]) ch(s, i); combat(s); }; cast(s, cb, 0, n(8, 'Forest')); res(s, 'Craterhoof resolved'); res(s, 'Craterhoof trigger resolved'); see(); att(s, [vo, be, cb]); blk(s, [[dr, be]]); cast(s, 'Wrap in Vigor', 0, n(2, 'Forest')); res(s, 'Wrap resolved'); fx(s); cast(s, 'Lab Kill', 2, SWAMPS, [[/target/i, these(s, vo), 2]]); res(s, "Cara's Kill resolved"); see(); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Dragon': 5 }), 0]]); see(); ch(s, dr); zones(s, 'graveyard'); cast(s, 'Lab Kill', 3, SWAMPS, [[/target/i, these(s, vo), 3]]); res(s, "Dani's Kill resolved"); see(); zones(s, 'graveyard');
  },
  'R8c-s008'() {
    const s = new S('R8c-s008', [{ battlefield: ['Mechanized Warfare', 'Purphoros, God of the Forge', ...n(5, 'Mountain')], hand: ["Krenko's Command"] }, {}], { turn: 8 });
    const pu = bf(s, 'Purphoros, God of the Forge'); tokX(s, 'Goblin', 'Creature — Goblin', ['R'], 1, 1); const go = bf(s, 'Goblin'); ch(s, go); longThere(s, go); ch(s, pu); cast(s, "Krenko's Command", 0, n(2, 'Mountain')); res(s, 'Command resolved'); s.show('Purphoros triggers'); each(s, 'resolved', [], () => lives(s)); lives(s); att(s, [go]); blk(s); use(s, pu, other, 0, n(3, 'Mountain')); res(s, 'Purphoros ability resolved'); ch(s, go); dmg(s); lives(s);
  },
  'R8c-084'() {
    const s = new S('R8c-084', [{ battlefield: ['Lab Bear', ...n(3, 'Mountain'), ...n(2, 'Island')], hand: ['Cursed Mirror', "Sakashima's Student"] }, { battlefield: ['Lab Dragon'] }, {}], { turn: 9 });
    const be = bf(s, 'Lab Bear'), cm = inz(s, 'Cursed Mirror', 'hand'), ss = inz(s, "Sakashima's Student", 'hand'), dr = bf(s, 'Lab Dragon', 1); tapd(s, dr); cast(s, cm, 0, n(3, 'Mountain')); res(s, 'Mirror resolved', [[/copy/i, asked(s, these(s, dr)), 0, true]]); ch(s, cm); abs(s, cm); s.show('stack now'); att(s, [cm, be]); blk(s); prio(s, 0); use(s, ss, kw('ninjutsu'), 0, n(2, 'Island'), [[/unblocked|return/i, these(s, be), 0]], { zone: 'hand' }); s.show('ninjutsu activated'); zone(s, 'hand'); lands(s); res(s, 'ninjutsu resolved', [[/copy/i, asked(s, these(s, cm)), 0, true]]); ch(s, ss); combat(s); dmg(s); lives(s); next(s, 'end'); ch(s, cm); ch(s, ss); goto_(s, 10, 'upkeep'); ch(s, cm); abs(s, cm); ch(s, ss);
  },
  'R8c-088'() {
    const s = new S('R8c-088', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Winding Constrictor', "Innkeeper's Talent"] }, { battlefield: [...SWAMPS, 'Swamp'], hand: ['Lab Kill'] }, {}, {}], { turn: 9 });
    const sk = cmd(s), wc = bf(s, 'Winding Constrictor'), it = bf(s, "Innkeeper's Talent"), first = (re) => (q) => { s.note(`runner: asked: ${nm(s, s.snap.pending.seat)} (${q.kind}) ${q.text} {${(q.options ?? []).join(' | ')}}`); return q.options ? Math.max(0, q.options.findIndex((o) => re.test(o))) : 0; }; setLevel(s, it, 3); ch(s, sk); W(s, [[/target/i, these(s, sk), 0]], () => next(s, 'beginning_of_combat')); s.show('Talent trigger'); res(s, 'Talent trigger resolved', [[/first|replace|order|appl/i, first(/Constrictor/), 0]]); ch(s, sk); att(s, [sk]); blk(s); dmg(s); s.show('Skullbriar trigger'); for (const key of Object.keys(s.snap?.overlay.orderChoice ?? {})) s.act({ kind: 'by_hand', seat: 0, edit: { what: 'forget_order', key } }, `by hand: asks to be asked again about ${key}`); res(s, 'Skullbriar trigger resolved', [[/first|replace|order|appl/i, first(/Talent/), 0]]); ch(s, sk); ch(s, wc);
    cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, sk), 1]]); s.show('ward trigger'); res(s, 'ward trigger resolved', [[/ward|pay/i, payWith(s, 0, ['Swamp']), 1, true]]); lands(s, 1); s.show('stack now'); res(s, 'Kill resolved', [ZONE]); s.note(`Skullbriar is in ${s.zoneOf(sk)}; counters on record: ${JSON.stringify(s.t.cards[sk].counters)}`);
  },
  'R8c-092'() {
    const s = new S('R8c-092', [{ battlefield: ['Vorinclex, Monstrous Raider', 'Bow of Nylea', 'Lab Bear', ...n(8, 'Forest')], hand: ['Disciple of Freyalise // Garden of Freyalise'] }, { battlefield: n(2, 'Island'), hand: ['Lab Bounce'] }, {}, {}], { turn: 9 });
    const vo = bf(s, 'Vorinclex, Monstrous Raider'), bo = bf(s, 'Bow of Nylea'), be = bf(s, 'Lab Bear'), df = s.t.players[0].zones.hand[0]; use(s, bo, other, 0, n(2, 'Forest'), [[MODE, md(s, 0), 0], [/target/i, these(s, vo), 0]]); s.show('Bow activated'); res(s, 'Bow ability resolved'); ch(s, vo); cast(s, df, 0, n(6, 'Forest')); res(s, 'Disciple resolved'); s.show('Disciple trigger'); cast(s, 'Lab Bounce', 1, ['Island'], [[/target/i, these(s, be), 1]]); res(s, 'Bounce resolved'); zone(s, 'hand'); res(s, 'Disciple trigger resolved', [[/sacrifice/i, (q) => { s.note(`runner: asked (${q.kind}) ${q.text}`); return q.kind === 'may' ? true : firstTry(s, df, vo)(q); }, 0, true]]); zones(s, 'graveyard'); lives(s); cards(s); zone(s, 'hand');
  },
  'R8c-096'() {
    const s = new S('R8c-096', [{ battlefield: ['Donal, Herald of Wings', ...n(3, 'Island')], hand: ['Kitesail Larcenist'] }, { battlefield: ['Lab Dragon', 'Lab Ox', ...SWAMPS, 'Swamp'], hand: ['Lab Kill'] }], { turn: 8 });
    const kl = inz(s, 'Kitesail Larcenist', 'hand'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1), pickFor = (x) => (q) => { s.note(`runner: asked (${q.kind}) ${q.text}: ${(q.among ?? q.from ?? []).map((i) => nm(s, i) ?? s.name(i)).join(', ')}`); const ids = JSON.stringify(q); return ids.includes(`"${x}"`) ? [x] : []; }; cast(s, kl, 0, n(3, 'Island')); s.show('Donal trigger'); res(s, 'Donal trigger resolved', [[/copy/i, asked(s, true), 0]]); s.show('stack now'); W(s, [[/target|choose/i, pickFor(dr), 0, true]], () => res(s, 'the copy resolved')); const tk = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken); ch(s, tk); s.show("the token's trigger"); res(s, "the token's trigger resolved"); ch(s, dr); abs(s, dr); s.show('stack now'); W(s, [[/target|choose/i, pickFor(ox), 0, true]], () => res(s, 'the original resolved')); ch(s, kl); s.show("the original's trigger"); res(s, "the original's trigger resolved"); ch(s, ox); abs(s, ox); ch(s, dr);
    cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, tk), 1]]); s.show('ward trigger'); res(s, 'ward trigger resolved', [[/ward|pay/i, payWith(s, 0, ['Swamp']), 1, true]]); lands(s, 1); s.show('stack now'); res(s, 'Kill resolved'); ch(s, tk); ch(s, dr); ch(s, ox); abs(s, ox);
  },
  'R8c-100'() {
    const s = new S('R8c-100', [{ battlefield: ['Kolodin, Triumph Caster', 'Thunderhawk Gunship', ...n(5, 'Plains')], hand: ['Guardian Sunmare'], library: ['Plains', 'Reckoner Bankbuster'] }, { battlefield: ['Lab Ox'] }, {}], { turn: 9 });
    const ko = bf(s, 'Kolodin, Triumph Caster'), tg = bf(s, 'Thunderhawk Gunship'), gs = inz(s, 'Guardian Sunmare', 'hand'), rb = L(s, 2), ox = bf(s, 'Lab Ox', 1), see = () => { for (const i of [gs, tg, rb]) ch(s, i); }; cast(s, gs, 0, n(5, 'Plains')); res(s, 'Sunmare resolved'); s.show('Kolodin trigger'); res(s, 'Kolodin trigger resolved'); ch(s, gs); all(s); use(s, tg, kw('crew'), 0, [], [[/crew|tap/i, these(s, ko), 0]]); res(s, 'crew resolved'); ch(s, tg); ch(s, ko); order(s, /^Thunderhawk/i, /^Guardian/i); att(s, [gs, tg]); s.show('attack triggers'); res(s, 'Sunmare trigger resolved', [[/search|library/i, these(s, rb), 0]]); ch(s, rb); s.show('stack now'); res(s, 'Kolodin trigger resolved'); ch(s, rb); s.show('stack now'); res(s, 'Gunship trigger resolved'); see(); combat(s); tryBlk(s, 'Lab Ox blocks Guardian Sunmare', [[ox, gs]]); blk(s); dmg(s); lives(s); goto_(s, 10, 'upkeep'); see();
  },
  'R8c-104'() {
    const s = new S('R8c-104', [{ battlefield: ['Imoti, Celebrant of Bounty', 'Lab Bear', ...n(6, 'Forest')], hand: ['Ancient Greenwarden'], library: ['Island', 'Avenger of Zendikar', 'Violent Outburst', 'Forest', 'Cultivate', 'Up the Beanstalk', 'Mountain'] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }], { turn: 8 });
    const im = bf(s, 'Imoti, Celebrant of Bounty'), be = bf(s, 'Lab Bear'), ag = inz(s, 'Ancient Greenwarden', 'hand'), vo = L(s, 3), ub = L(s, 6), F = (x) => [[/cast|without paying/i, asked(s, these(s, x)), 0, true]]; cast(s, ag, 0, n(6, 'Forest')); s.show('Greenwarden cast'); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, im), 1]]); res(s, 'Kill resolved'); s.show('stack now'); res(s, 'first cascade resolved', F(vo)); s.show('stack now'); zones(s, 'exile'); res(s, 'second cascade resolved', F(ub)); s.show('stack now'); zones(s, 'exile'); each(s, 'resolved', [], () => { zone(s, 'hand'); ch(s, be); ch(s, ag); ch(s, ub); }); lib(s);
  },
  'R8c-108'() {
    const s = new S('R8c-108', [{ battlefield: ['Lab Bear', 'Kessig Wolf Run', ...n(3, 'Forest'), ...n(3, 'Mountain')], hand: ["Tamiyo's Safekeeping"] }, { battlefield: ['Lab Ox', ...SWAMPS], hand: ['Lab Kill'] }, {}, {}], { turn: 9 });
    const be = bf(s, 'Lab Bear'), wr = bf(s, 'Kessig Wolf Run'), ox = bf(s, 'Lab Ox', 1), lk = inz(s, 'Lab Kill', 'hand', 1); att(s, [be]); blk(s, [[ox, be]]); prio(s, 0); use(s, wr, other, 0, [...n(3, 'Mountain'), ...n(2, 'Forest')], [[/target/i, these(s, be), 0]], { x: 3 }); s.show('Wolf Run activated'); lands(s); cast(s, lk, 1, SWAMPS, [[/target/i, these(s, be), 1]]); cast(s, "Tamiyo's Safekeeping", 0, ['Forest'], [[/target/i, these(s, be), 0]]); s.show('three on the stack'); lands(s); res(s, 'Safekeeping resolved'); ch(s, be); lives(s); res(s, 'Kill resolved'); ch(s, be); zones(s, 'graveyard'); res(s, 'Wolf Run resolved'); ch(s, be); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Ox': 3 }), 0]]); ch(s, be); ch(s, ox); lives(s);
  },
  'R8c-112'() {
    const s = new S('R8c-112', [{ battlefield: ['Batterskull', 'Loxodon Warhammer', 'Lab Bear', ...n(8, 'Mountain')] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const bs = bf(s, 'Batterskull'), lw = bf(s, 'Loxodon Warhammer'), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox', 1); tokX(s, 'Germ', 'Creature — Phyrexian Germ', ['B'], 0, 0, [], 1, 0); const ge = bf(s, 'Germ'); if (ge) { wear(s, bs, ge); longThere(s, ge); } ch(s, ge); use(s, lw, kw('equip'), 0, n(3, 'Mountain'), [[/target|equip/i, these(s, ge), 0]]); res(s, 'equip resolved'); ch(s, ge); att(s, [ge]); ch(s, ge); blk(s, [[ox, ge]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Ox': 3 }), 0]]); ch(s, ge); ch(s, ox); lives(s); next(s, 'main2'); use(s, bs, kw('equip'), 0, n(5, 'Mountain'), [[/target|equip/i, these(s, be), 0]]); res(s, 'equip resolved'); ch(s, ge); ch(s, be); ch(s, bs); ch(s, lw); zones(s, 'graveyard'); all(s);
  },
  'R8c-116'() {
    const s = new S('R8c-116', [{ battlefield: ['Ezuri, Renegade Leader', 'Llanowar Elves', 'Lab Bear', ...n(7, 'Forest')], hand: ['Elvish Mystic'] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }, { battlefield: ['Lab Bear'] }, {}], { turn: 9 });
    const ez = bf(s, 'Ezuri, Renegade Leader'), le = bf(s, 'Llanowar Elves'), be = bf(s, 'Lab Bear'), em = inz(s, 'Elvish Mystic', 'hand'), cb = bf(s, 'Lab Bear', 2), see = () => { for (const i of [ez, le, be, em]) ch(s, i); }; use(s, ez, says(/\{2\}\{G\}\{G\}\{G\}/), 0, n(5, 'Forest')); res(s, 'pump resolved'); see(); cast(s, em, 0, ['Forest']); res(s, 'Mystic resolved'); see(); att(s, [[ez, 2], [le, 1]], 1); use(s, ez, (a) => a.kind === 'activated' && /regenerat/i.test(JSON.stringify(a)), 0, ['Forest'], [[/target/i, firstTry(s, ez, le), 0]]); s.show('regeneration activated'); res(s, 'regeneration resolved'); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, le), 1]]); res(s, 'Kill resolved'); ch(s, le); combat(s); blk(s, [[cb, ez]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Bear': 2 }), 0]]); see(); zones(s, 'graveyard');
  },
  'R8c-120'() {
    const s = new S('R8c-120', [{ battlefield: ['Ancient Greenwarden', ...n(6, 'Forest')], hand: ['Lumra, Bellow of the Woods'], graveyard: ['Dust Bowl'], library: ['Forest', 'Lab Bear', 'Commercial District', 'Lab Rite', 'Mountain', 'Lab Relic'] }, { battlefield: ['Lab Dragon'] }, {}, {}], { turn: 9 });
    const lu = inz(s, 'Lumra, Bellow of the Woods', 'hand'), mo = L(s, 5), dr = bf(s, 'Lab Dragon', 1); cast(s, lu, 0, n(6, 'Forest')); res(s, 'Lumra resolved'); s.show('Lumra trigger'); ch(s, lu); res(s, 'Lumra trigger resolved'); zone(s, 'graveyard'); lands(s); ch(s, lu); s.show('surveil triggers'); res(s, 'first surveil resolved', [[/surveil|graveyard|library/i, sendDown, 0]]); zone(s, 'graveyard'); lib(s); s.show('stack now'); res(s, 'second surveil resolved', [[/surveil|graveyard|library/i, keepTop, 0]]); zone(s, 'graveyard'); lib(s); s.show('stack now'); offered(s, mo); landNow(s, mo); ch(s, mo); lands(s); ch(s, lu); zone(s, 'graveyard'); goto_(s, 10, 'main1'); att(s, [dr], 0); blk(s, [[lu, dr]]); dmg(s); ch(s, lu); ch(s, dr);
  },
  'R8c-124'() {
    const s = new S('R8c-124', [{ battlefield: ['Fynn, the Fangbearer', 'Gnarlwood Dryad', 'Bow of Nylea', 'Lab Bear', 'Lab Ox'], graveyard: ['Lab Bolt', 'Lab Rite', 'Forest'] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }, {}, {}], { turn: 9 });
    const gd = bf(s, 'Gnarlwood Dryad'), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox'); ch(s, gd); ch(s, ox); att(s, [[gd, 1], [be, 1], [ox, 2]]); ch(s, gd); ch(s, ox); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, be), 1]]); res(s, 'Kill resolved'); zone(s, 'graveyard'); ch(s, gd); blk(s); dmg(s); s.show('Fynn triggers'); people(s); each(s, 'resolved', [], () => people(s)); people(s);
  },
  'R8c-128'() {
    const s = new S('R8c-128', [{ battlefield: ['Champion of Lambholt', 'Lab Bear', 'Lab Relic', ...n(2, 'Mountain'), ...n(3, 'Forest')], hand: ["Krenko's Command", 'Beast Within'] }, { battlefield: ['Lab Bear', 'Lab Ox'] }], { turn: 8 });
    const cl = bf(s, 'Champion of Lambholt'), be = bf(s, 'Lab Bear'), re = bf(s, 'Lab Relic'), ob = bf(s, 'Lab Bear', 1), ox = bf(s, 'Lab Ox', 1); ch(s, cl); cast(s, "Krenko's Command", 0, n(2, 'Mountain')); res(s, 'Command resolved'); s.show('Champion triggers'); each(s, 'resolved', [], () => ch(s, cl)); att(s, [cl, be]); tryBlk(s, "Opp's Lab Bear blocks your Lab Bear", [[ob, be]]); blk(s, [[ox, be]]); cast(s, 'Beast Within', 0, n(3, 'Forest'), [[/target/i, these(s, re), 0]]); res(s, 'Beast Within resolved'); s.show('Champion trigger'); res(s, 'Champion trigger resolved'); ch(s, bf(s, 'Beast')); ch(s, cl); combat(s); dmg(s); ch(s, be); ch(s, ox); zones(s, 'graveyard');
  },
  'R8c-132'() {
    const s = new S('R8c-132', [{ command: ['Toph, the First Metalbender'], battlefield: ['Earthbender Ascension', 'Survey Mechan', ...n(4, 'Forest'), ...n(3, 'Plains'), ...n(2, 'Mountain')], hand: ['Brightglass Gearhulk'], library: ['Plains', 'Esper Sentinel', 'Plains', 'Sol Ring'] }, {}], { turn: 8 });
    cmd(s); const ea = bf(s, 'Earthbender Ascension'), sm = bf(s, 'Survey Mechan'), bg = inz(s, 'Brightglass Gearhulk', 'hand'), es = L(s, 2), sr = L(s, 4); counters(s, ea, 'quest', 3); ch(s, sm); cast(s, bg, 0, ['Forest', 'Forest', 'Plains', 'Plains']); order(s, /^Brightglass/i, /^Earthbender/i); res(s, 'Gearhulk resolved'); ch(s, bg); s.show('two triggers'); W(s, [[/target/i, these(s, sm), 0]], () => res(s, 'Ascension trigger resolved')); ch(s, ea); s.show('stack now'); res(s, 'reflexive trigger resolved'); ch(s, sm); s.show('stack now'); res(s, 'Gearhulk trigger resolved', [[/search|library/i, (q) => (q.kind === 'may' ? true : these(s, es, sr)(q)), 0, true]]); zone(s, 'hand'); s.show('stack now');
    att(s, [sm]); blk(s); dmg(s); next(s, 'main2'); lands(s); use(s, sm, other, 0, ['Forest', 'Forest', 'Plains', 'Mountain', 'Mountain'], [[/target/i, byWords(s, [/any target|damage to/i, ['p1']], [/which player|player/i, ['p0']]), 0, true]]); s.show('Mechan activated'); lands(s); zone(s, 'graveyard'); res(s, 'Mechan ability resolved'); lives(s); cards(s); zone(s, 'hand');
  },
  'R8c-136'() {
    const s = new S('R8c-136', [{ battlefield: n(5, 'Forest'), hand: ['Concordant Crossroads', 'Elvish Mystic', 'Questing Beast'] }, { battlefield: ['Dack Fayden', 'Lab Bear', 'Lab Ox', 'Forest'], hand: ['Lab Elf'] }], { turn: 8 });
    const da = bf(s, 'Dack Fayden', 1), ob = bf(s, 'Lab Bear', 1), ox = bf(s, 'Lab Ox', 1), em = inz(s, 'Elvish Mystic', 'hand'), qb = inz(s, 'Questing Beast', 'hand'), le = inz(s, 'Lab Elf', 'hand', 1); counters(s, da, 'loyalty', 3 - (s.t.cards[da].counters.loyalty ?? 0)); tapd(s, ox); ch(s, da); cast(s, 'Concordant Crossroads', 0, ['Forest']); res(s, 'Crossroads resolved'); cast(s, em, 0, ['Forest']); res(s, 'Mystic resolved'); ch(s, em); cast(s, qb, 0, [...n(3, 'Forest'), 'Elvish Mystic']); ch(s, em); lands(s); res(s, 'Questing Beast resolved'); att(s, [qb]); ch(s, qb); tryBlk(s, 'Lab Bear blocks Questing Beast', [[ob, qb]]); blk(s); W(s, [[/target/i, these(s, da), 0]], () => dmg(s)); s.show('Beast trigger'); res(s, 'Beast trigger resolved'); ch(s, da); lives(s); zones(s, 'graveyard'); s.show('stack now');
    goto_(s, 9, 'main1'); cast(s, le, 1, ['Forest']); res(s, 'Elf resolved'); ch(s, le); att(s, [le], 0); blk(s); dmg(s);
  },
  'R8c-140'() {
    const s = new S('R8c-140', [{ command: ['Ozai, the Phoenix King'], battlefield: ['Roaming Throne', ...n(3, 'Mountain')], hand: ["Krenko's Command"] }, { battlefield: ['Lab Ox', ...SWAMPS], hand: ['Lab Kill'] }], { turn: 8 });
    const oz = cmd(s), rt = bf(s, 'Roaming Throne'), ox = bf(s, 'Lab Ox', 1), see = () => { float(s); ch(s, oz); }; s.setup({ type: 'choose', seat: 0, iid: rt, key: 'creature_type', value: 'Human' }); for (const i of perms(s, 'Mountain')) tapd(s, i); ch(s, rt); see(); att(s, [oz]); s.show('firebending triggers'); each(s, 'resolved', [], see); tryBlk(s, 'Lab Ox blocks Ozai', [[ox, oz]]); blk(s); dmg(s); see(); next(s, 'main2'); see(); cast(s, "Krenko's Command", 0, []); see(); res(s, 'Command resolved'); see(); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, oz), 1]]); res(s, 'Kill resolved'); see(); zones(s, 'graveyard'); next(s, 'end'); see(); goto_(s, 9, 'upkeep'); s.show("Opp's upkeep"); see();
  },
  'R8c-144'() {
    const s = new S('R8c-144', [{ battlefield: ['Planet Killer'] }, {}, {}, { battlefield: [...n(4, 'Forest'), ...n(3, 'Island')], hand: ['Lt. Arex, Ever-Adapting'], library: ['Plains', 'Forest', 'Command Tower'] }], { turn: 7 });
    const pk = bf(s, 'Planet Killer'), la = inz(s, 'Lt. Arex, Ever-Adapting', 'hand', 3), [a, b, c] = [1, 2, 3].map((k) => s.t.players[3].zones.library[k - 1]); s.note(`library of Dani from the top: ${[a, b, c].map((i) => s.name(i)).join(', ')}`); startAt(s, 7, 3, 'main1'); cast(s, la, 3, [...n(4, 'Forest'), ...n(3, 'Island')]); res(s, 'Arex resolved'); ch(s, la); s.show('Arex trigger'); res(s, 'Arex trigger resolved', [[/land|hand/i, (q) => (q.kind === 'may' ? true : q.among), 3, true]]); lands(s, 3); zone(s, 'hand', 3); cards(s); ch(s, la); goto_(s, 8, 'beginning_of_combat'); s.show('your beginning of combat'); tryNone(s); att(s, [pk], 3); tryBlk(s, 'Lt. Arex blocks Planet Killer', [[la, pk]]); blk(s); dmg(s); s.show('Planet Killer trigger'); each(s, 'resolved'); ch(s, pk); lands(s, 3);
  },
  'R8c-148'() {
    const s = new S('R8c-148', [{ battlefield: ['Gut, True Soul Zealot', 'Lab Bear', 'Lab Relic', ...n(3, 'Swamp'), ...n(4, 'Mountain')], hand: ['My Precious // Allure of Power'] }, { battlefield: ['Lab Bear', 'Lab Ox', ...SWAMPS], hand: ['Lab Kill'] }], { turn: 8 });
    const gu = bf(s, 'Gut, True Soul Zealot'), be = bf(s, 'Lab Bear'), re = bf(s, 'Lab Relic'), ob = bf(s, 'Lab Bear', 1), ox = bf(s, 'Lab Ox', 1), mp = s.t.players[0].zones.hand[0], lk = inz(s, 'Lab Kill', 'hand', 1); att(s, [be]); s.show('Gut trigger'); res(s, 'Gut trigger resolved', [[/sacrifice/i, (q) => (q.kind === 'may' ? true : these(s, re)(q)), 0, true]]); const sk = bf(s, 'Skeleton'); ch(s, sk); combat(s); tryBlk(s, 'Lab Ox alone blocks the Skeleton', [[ox, sk]]); blk(s, [[ox, sk], [ob, sk]]); costs(s, mp, 0, { half: 1 }); cast(s, mp, 0, SWAMPS, [[/sacrifice/i, these(s, sk), 0]], { half: 1 }); s.show('Allure cast'); all(s); res(s, 'Allure resolved'); zones(s, 'exile'); zones(s, 'graveyard'); cards(s); dmg(s); ch(s, ob); ch(s, ox);
    next(s, 'main2'); offered(s, mp); tryCast(s, 'Allure of Power again, from exile', mp, 0, null, ['Swamp', 'Mountain'], { half: 1 }, 'exile'); cast(s, mp, 0, ['Swamp', 'Mountain', 'Mountain'], [], {}, 'exile'); lands(s); res(s, 'My Precious resolved'); use(s, mp, kw('equip'), 0, n(2, 'Mountain'), [[/target|equip/i, these(s, gu), 0]]); lives(s); lands(s); res(s, 'equip resolved'); ch(s, gu); tryCast(s, 'Lab Kill on Gut', lk, 1, gu, SWAMPS);
  },
  'R8c-152'() {
    const s = new S('R8c-152', [{ battlefield: ['Brokers Ascendancy', 'Lab Ox', 'Lab Bear', 'Dack Fayden', 'Plains', 'Island'], hand: ["Dovin's Veto"] }, { battlefield: ['Plains', ...n(2, 'Island')], hand: ['Swords to Plowshares', 'Lab No'] }], { turn: 8 });
    const ox = bf(s, 'Lab Ox'), be = bf(s, 'Lab Bear'), da = bf(s, 'Dack Fayden'), dv_ = inz(s, "Dovin's Veto", 'hand'), sw = inz(s, 'Swords to Plowshares', 'hand', 1), see = () => { for (const i of [ox, be, da]) ch(s, i); }; counters(s, da, 'loyalty', 3 - (s.t.cards[da].counters.loyalty ?? 0)); see(); next(s, 'end'); s.show('Ascendancy trigger'); tryCast(s, "Dovin's Veto with only the Ascendancy trigger on the stack", dv_, 0, s.snap?.stack.items[0]?.id, ['Plains', 'Island']); cast(s, sw, 1, ['Plains'], [[/target/i, these(s, ox), 1]]); cast(s, dv_, 0, ['Plains', 'Island'], [[/target/i, these(s, sw), 0]]); cast(s, 'Lab No', 1, n(2, 'Island'), [[/target/i, these(s, dv_), 1]]); s.show('all on the stack'); res(s, 'Lab No resolved'); s.show('stack now'); res(s, 'Veto resolved'); s.show('stack now'); lives(s); ch(s, ox); res(s, 'Ascendancy trigger resolved'); see(); lives(s); zones(s, 'graveyard');
  },
  'R8c-156'() {
    const s = new S('R8c-156', [{ battlefield: ['Hearthhull, the Worldseed', 'Commercial District', ...n(2, 'Forest')], hand: ['Harrow'], library: ['Lab Rite', 'Mountain', 'Lab Relic', 'Swamp'] }, { battlefield: ['Dust Bowl', ...n(4, 'Swamp')] }, {}], { turn: 9 });
    const hh = bf(s, 'Hearthhull, the Worldseed'), cd = bf(s, 'Commercial District'), ha = inz(s, 'Harrow', 'hand'), mo = L(s, 2), sw = L(s, 4), db = bf(s, 'Dust Bowl', 1), os = perms(s, 'Swamp', 1)[3]; counters(s, hh, 'charge', 8); fromEnd(s, 10, 1, 'main1'); ch(s, hh); use(s, db, other, 1, perms(s, 'Swamp', 1).slice(0, 3), [[/sacrifice/i, these(s, os), 1], [/target/i, these(s, cd), 1]]); s.show('Dust Bowl activated'); lands(s, 1); cast(s, ha, 0, [`${cd}:R`, 'Forest', 'Forest'], [[/sacrifice/i, these(s, cd), 0]]); s.show('Harrow cast'); lands(s); zones(s, 'graveyard'); res(s, 'Hearthhull trigger resolved'); lives(s); res(s, 'Harrow resolved', [[/search|library/i, these(s, mo, sw), 0]]); lands(s); s.show('stack now');
    use(s, hh, says(/"draw"/), 0, [mo], [[/sacrifice/i, these(s, mo), 0]]); s.show('Hearthhull activated'); lands(s); res(s, 'Hearthhull trigger resolved'); lives(s); s.show('stack now'); res(s, 'Hearthhull ability resolved'); cards(s); s.show('stack now'); res(s, 'Dust Bowl ability resolved'); lands(s); lives(s); zones(s, 'graveyard');
  },
  'R8c-160'() {
    const s = new S('R8c-160', [{ battlefield: ['Greater Good', 'Lab Dragon', 'Lab Bear', ...n(5, 'Forest')], hand: ['Return of the Wildspeaker'], library: ['Lab Rite', 'Lab Relic', 'Lab Bolt', 'Lab Elf', 'Lab Ox', 'Forest', 'Mountain'] }, { battlefield: [...SWAMPS, 'Plains', 'Plains'], hand: ['Lab Exile'] }], { turn: 8 });
    const gg = bf(s, 'Greater Good'), dr = bf(s, 'Lab Dragon'), rw = inz(s, 'Return of the Wildspeaker', 'hand'), le = inz(s, 'Lab Exile', 'hand', 1); cast(s, rw, 0, n(5, 'Forest'), [[MODE, md(s, 0), 0]]); s.show('Return cast'); costs(s, le, 1); cast(s, le, 1, undefined, [[/target/i, these(s, dr), 1]]); s.show('Exile cast'); use(s, gg, other, 0, [], [[/sacrifice/i, these(s, dr), 0]]); s.show('Greater Good activated'); zone(s, 'graveyard'); res(s, 'Greater Good resolved', [[/discard/i, (q) => { zone(s, 'hand'); return q.among.filter((i) => i !== rw).slice(0, 3); }, 0]]); zone(s, 'hand'); zone(s, 'graveyard'); res(s, 'Exile resolved'); s.show('stack now'); zones(s, 'graveyard'); res(s, 'Return resolved'); zone(s, 'hand'); cards(s);
  },
  'R8c-164'() {
    const s = new S('R8c-164', [{ battlefield: ['Lab Bear', 'Forest'], hand: ['Wasteland Viper'] }, { battlefield: ['Lab Ox', ...n(2, 'Island')], hand: ['Lab No'] }, { battlefield: ['Lab Elf'] }], { turn: 9 });
    const be = bf(s, 'Lab Bear'), wv = inz(s, 'Wasteland Viper', 'hand'), ox = bf(s, 'Lab Ox', 1), le = bf(s, 'Lab Elf', 2), ln = inz(s, 'Lab No', 'hand', 1); att(s, [be]); blk(s, [[ox, be]]); prio(s, 0); use(s, wv, other, 0, ['Forest'], [[/target/i, firstTry(s, le, be), 0]], { zone: 'hand' }); s.show('bloodrush activated'); zone(s, 'graveyard'); tryCast(s, 'Lab No on the bloodrush ability', ln, 1, s.snap?.stack.items[0]?.id, n(2, 'Island')); res(s, 'bloodrush resolved'); ch(s, be); dmg(s); ch(s, be); ch(s, ox); next(s, 'end'); ch(s, be); goto_(s, 10, 'upkeep'); ch(s, be); zones(s, 'graveyard');
  },
  'R8c-168'() {
    const s = new S('R8c-168', [{ battlefield: ['Improvised Arsenal', 'Gilded Goose', 'Lab Bear', ...n(5, 'Mountain')] }, { battlefield: n(3, 'Forest'), hand: ['Beast Within'] }], { turn: 8 });
    const ia = bf(s, 'Improvised Arsenal'), go = bf(s, 'Gilded Goose'), be = bf(s, 'Lab Bear'); tokenSet(s, 'Food'); all(s); use(s, ia, says(/\{4\}\{R\}/), 0, [...n(4, 'Mountain'), `${go}:R`], [[/sacrifice|food/i, castIt, 0]]); s.show('Arsenal activated'); lands(s); all(s); cast(s, 'Beast Within', 1, n(3, 'Forest'), [[/target/i, these(s, ia), 1]]); res(s, 'Beast Within resolved'); boards(s); s.show('stack now'); res(s, 'copy ability resolved'); const tk = bf(s, 'Improvised Arsenal'); ch(s, tk); use(s, tk, kw('equip'), 0, ['Mountain'], [[/target|equip/i, these(s, be), 0]]); res(s, 'equip resolved'); all(s); att(s, [be]); blk(s); dmg(s);
  },
  'R8c-172'() {
    const s = new S('R8c-172', [{ battlefield: ['Evolutionary Leap', 'Tireless Tracker', 'Lair of the Hydra', ...n(5, 'Forest')], hand: ['Forest'], library: ['Forest', 'Lab Rite', 'Lab Ox', 'Plains'] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }], { turn: 8 });
    const el = bf(s, 'Evolutionary Leap'), tt = bf(s, 'Tireless Tracker'), lh = bf(s, 'Lair of the Hydra'); landNow(s, inz(s, 'Forest', 'hand')); s.show('Tracker trigger'); res(s, 'Tracker trigger resolved'); const cl = bf(s, 'Clue'); ch(s, cl); attempt(s, 'Lair of the Hydra with X = 0', () => use(s, lh, other, 0, ['Forest'], [], { x: 0 })); use(s, lh, other, 0, n(3, 'Forest'), [], { x: 2 }); lands(s); res(s, 'Lair animated'); ch(s, lh); att(s, [lh]); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, lh), 1]]); use(s, el, other, 0, ['Forest'], [[/sacrifice/i, these(s, lh), 0]]); s.show('Leap activated'); zone(s, 'graveyard'); res(s, 'Leap resolved'); zone(s, 'hand'); lib(s); s.show('stack now'); res(s, 'Kill resolved'); zones(s, 'graveyard'); combat(s); s.show('stack now'); ch(s, tt); next(s, 'main2'); lives(s);
    use(s, cl, other, 0, n(2, 'Forest')); s.show('Clue sacrificed'); lands(s); res(s, 'Tracker trigger resolved'); ch(s, tt); zone(s, 'hand'); res(s, 'Clue ability resolved'); zone(s, 'hand');
  },
  'R8c-176'() {
    const s = new S('R8c-176', [{ battlefield: ['Lab Bear', "Hall of Heliod's Generosity", ...n(2, 'Island'), 'Forest', ...n(2, 'Plains')], hand: ['Secret Invasion'], library: ['Lab Rite'] }, { battlefield: ['Lab Dragon', ...n(3, 'Forest')], hand: ['Beast Within'] }], { turn: 8 });
    const be = bf(s, 'Lab Bear'), hh = bf(s, "Hall of Heliod's Generosity"), si = inz(s, 'Secret Invasion', 'hand'), dr = bf(s, 'Lab Dragon', 1); cast(s, si, 0, [...n(2, 'Island'), 'Forest'], [[/target|enchant/i, these(s, be), 0]]); W(s, [[/target/i, these(s, dr), 0]], () => res(s, 'Invasion resolved')); s.show('Invasion trigger'); res(s, 'Invasion trigger resolved'); ch(s, be); ch(s, dr); ch(s, si); zones(s, 'exile'); cast(s, 'Beast Within', 1, n(3, 'Forest'), [[/target/i, these(s, si), 1]]); s.show('Beast Within cast'); res(s, 'Beast Within resolved'); s.show('stack now'); ch(s, be); ch(s, dr); ch(s, bf(s, 'Lab Dragon', 1)); zones(s, 'exile'); zones(s, 'graveyard'); boards(s);
    use(s, hh, other, 0, n(2, 'Plains'), [[/target/i, these(s, si), 0]]); s.show('Hall activated'); res(s, 'Hall resolved'); lib(s); zone(s, 'graveyard');
  },
  'R8c-180'() {
    const s = new S('R8c-180', [{ battlefield: ['Spectacular Spider-Man', 'Lab Bear', ...n(3, 'Plains'), ...n(3, 'Island')], hand: ["Aang's Iceberg", 'Brainstorm'], library: ['Plains', 'Island', 'Lab Rite', 'Lab Relic'] }, { battlefield: n(2, 'Plains'), hand: ['Lab Exile'] }], { turn: 8 });
    const sm = bf(s, 'Spectacular Spider-Man'), be = bf(s, 'Lab Bear'), ic = inz(s, "Aang's Iceberg", 'hand'), [pl, is] = [L(s, 1), L(s, 2)]; fromEnd(s, 9, 1, 'main1'); cast(s, 'Lab Exile', 1, n(2, 'Plains'), [[/target/i, these(s, sm), 1]]); cast(s, ic, 0, [...n(2, 'Plains'), 'Island']); W(s, [[/target/i, these(s, sm), 0]], () => res(s, 'Iceberg resolved')); s.show('Iceberg trigger'); res(s, 'Iceberg trigger resolved'); zones(s, 'exile'); s.show('stack now'); res(s, 'Exile resolved'); zones(s, 'exile'); zones(s, 'graveyard');
    cast(s, 'Brainstorm', 0, ['Island']); res(s, 'Brainstorm resolved', [[/library|put|top/i, (q) => { s.note(`runner: asked (${q.kind}) ${q.text}`); if (q.kind === 'order_library') return { top: [is, pl].filter((i) => q.cards.includes(i)), away: [] }; return q.max === 1 ? [q.among.includes(pl) ? pl : is] : [pl, is]; }, 0, true]]); zone(s, 'hand'); lib(s); use(s, ic, other, 0, ['Plains', 'Island'], [[/waterbend|tap which/i, (q) => { s.note(`runner: offered: ${(q.among ?? []).map((i) => s.label(i)).join(', ')}`); return these(s, be)(q); }, 0]]); s.show('Iceberg activated'); ch(s, ic); ch(s, be); lands(s); res(s, 'Iceberg ability resolved', [[/scry|library/i, (q) => { ch(s, sm); s.show('at the scry'); return sendDown(q); }, 0]]); ch(s, sm); ch(s, bf(s, 'Spectacular Spider-Man')); lib(s); zones(s, 'graveyard');
  },
  'R8c-184'() {
    const s = new S('R8c-184', [{ battlefield: ['Aura Shards', ...n(2, 'Forest'), 'Plains', ...n(2, 'Mountain')], hand: ['Cemetery Prowler', 'Pyreheart Wolf'] }, { battlefield: ['Lab Relic', 'Lab Relic', 'Lab Shrine', ...n(4, 'Swamp')], graveyard: ['Lab Ox'], hand: ['Lab Kill', 'Lab Kill'] }], { turn: 8 });
    const cp = inz(s, 'Cemetery Prowler', 'hand'), pw = inz(s, 'Pyreheart Wolf', 'hand'), [r1, r2] = perms(s, 'Lab Relic', 1), sh = bf(s, 'Lab Shrine', 1), ox = inz(s, 'Lab Ox', 'graveyard', 1), [k1, k2] = s.t.players[1].zones.hand, D_ = [[/destroy/i, asked(s, true), 0]]; order(s, /^Aura/i, /^Cemetery/i); costs(s, pw); cast(s, cp, 0, [...n(2, 'Forest'), 'Plains']); W(s, [[/target/i, these(s, r1), 0]], () => res(s, 'Prowler resolved')); s.show('two triggers'); res(s, 'Prowler trigger resolved', [[/exile|graveyard/i, these(s, ox), 0]]); zones(s, 'exile'); zones(s, 'graveyard'); res(s, 'Shards trigger resolved', D_); zones(s, 'graveyard'); costs(s, pw);
    cast(s, pw, 0, n(2, 'Mountain')); lands(s); W(s, [[/target/i, these(s, sh), 0]], () => res(s, 'Wolf resolved')); s.show('Shards trigger'); res(s, 'Shards trigger resolved', D_); zones(s, 'graveyard'); ch(s, pw); cast(s, k1, 1, SWAMPS, [[/target/i, these(s, pw), 1]]); res(s, 'first Kill resolved'); s.show('undying trigger'); W(s, [[/target/i, these(s, r2), 0]], () => res(s, 'undying resolved')); ch(s, pw); s.show('Shards trigger'); res(s, 'Shards trigger resolved', D_); zones(s, 'graveyard'); cast(s, k2, 1, SWAMPS, [[/target/i, these(s, pw), 1]]); res(s, 'second Kill resolved'); s.show('stack now'); zones(s, 'graveyard'); ch(s, pw);
  },
  'R8c-188'() {
    const s = new S('R8c-188', [{ battlefield: ['Marisi, Breaker of the Coil', "Tilonalli's Summoner", ...n(2, 'Mountain'), ...n(2, 'Forest'), 'Plains'], hand: ["Teferi's Protection"] }, { battlefield: ['Lab Ox', ...SWAMPS], hand: ['Lab Kill'] }], { turn: 8 });
    const ma = bf(s, 'Marisi, Breaker of the Coil'), ts = bf(s, "Tilonalli's Summoner"), ox = bf(s, 'Lab Ox', 1), lk = inz(s, 'Lab Kill', 'hand', 1); att(s, [ma, ts]); s.show('Summoner trigger'); res(s, 'Summoner trigger resolved', [[/\{X\}|pay|value of X|number|how m/i, payWith(s, 1, n(2, 'Mountain')), 0, true]]); lands(s); ch(s, bf(s, 'Elemental')); combat(s); s.note(`city's blessing on record: ${JSON.stringify(s.snap?.overlay.blessing ?? s.snap?.overlay.citysBlessing ?? null)}; permanents of You: ${mineAll(s).length}`); tryCast(s, 'Lab Kill on Marisi during combat', lk, 1, ma, SWAMPS); blk(s); dmg(s); s.show('Marisi triggers'); each(s, 'resolved', [], () => ch(s, ox)); fx(s); next(s, 'main2'); cast(s, "Teferi's Protection", 0, [...n(2, 'Forest'), 'Plains']); res(s, 'Protection resolved'); phased(s); zones(s, 'exile'); zones(s, 'graveyard'); fx(s);
    next(s, 'end'); s.show('your end step'); each(s, 'resolved'); phased(s); zones(s, 'exile'); goto_(s, 9, 'beginning_of_combat'); s.show("Opp's turn"); phased(s); ch(s, ox); tryNone(s); att(s, [ox], 0); blk(s); dmg(s); lives(s); goto_(s, 10, 'upkeep'); s.show('your next turn'); phased(s); all(s); lands(s); goto_(s, 10, 'end'); s.show('your next end step'); each(s, 'resolved'); all(s);
  },
  'R8c-192'() {
    const s = new S('R8c-192', [{ battlefield: ['Toph, Earthbending Master', 'Mountain', 'Forest', 'Plains', 'Forest'], hand: ['Annie Joins Up', 'Forest'] }, { battlefield: ['Lab Dragon'] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }], { turn: 9 });
    const to = bf(s, 'Toph, Earthbending Master'), fc = inz(s, 'Forest', 'hand'), an = inz(s, 'Annie Joins Up', 'hand'), dr = bf(s, 'Lab Dragon', 1); cast(s, an, 0, ['Mountain', 'Forest', 'Plains', 'Forest']); W(s, [[/target/i, these(s, dr), 0]], () => res(s, 'Annie resolved')); s.show('Annie trigger'); each(s, 'resolved'); ch(s, dr); landNow(s, fc); s.show('Toph triggers'); each(s, 'resolved', [], () => people(s)); att(s, [to], 1, [[/target/i, these(s, fc), 0, true]]); s.show('earthbend triggers'); each(s, 'resolved', [], () => ch(s, fc, 'Forest C')); cast(s, 'Lab Kill', 2, SWAMPS, [[/target/i, these(s, fc), 2]]); res(s, 'Kill resolved'); s.show('return triggers'); ch(s, fc, 'Forest C'); each(s, 'resolved', [], () => { ch(s, fc, 'Forest C'); people(s); }); lands(s); blk(s); dmg(s);
  },
  'R8c-196'() {
    const s = new S('R8c-196', [{ command: ['Captain Howler, Sea Scourge'], battlefield: ['Dack Fayden', 'Scrounging Skyray'], hand: ['Island'], library: ['Lab Rite', 'Lab Relic', 'Lab Bear'] }, {}, {}], { turn: 9 });
    cmd(s); const da = bf(s, 'Dack Fayden'), sr = bf(s, 'Scrounging Skyray'); counters(s, da, 'loyalty', 3 - (s.t.cards[da].counters.loyalty ?? 0)); ch(s, da); use(s, da, loy(1), 0, [], [[/target|which player/i, these(s, 'p0'), 0]]); s.show('Dack +1 activated'); ch(s, da); order(s, /^Scrounging/i, /^Captain/i); W(s, [[/target/i, these(s, sr), 0], [/discard/i, (q) => { s.note(`runner: offered: ${(q.among ?? []).map((i) => s.name(i)).join(', ')}`); return q.among.slice(0, 2); }, 0]], () => res(s, 'Dack ability resolved')); zone(s, 'graveyard'); zone(s, 'hand'); s.show('two triggers'); each(s, 'resolved', [], () => ch(s, sr)); fx(s); attempt(s, "Dack's −2 in the same turn", () => use(s, da, loy(-2), 0, [])); ch(s, da);
    att(s, [sr], 2); blk(s); dmg(s); s.show('Howler delayed trigger'); each(s, 'resolved'); zone(s, 'hand'); cards(s); lives(s);
  },
  'R8c-200'() {
    const s = new S('R8c-200', [{ command: ['Yedora, Grave Gardener'], battlefield: ['Altar of Dementia', 'Lab Dragon'] }, { library: n(10, 'Island') }, { library: n(10, 'Island') }], { turn: 9 });
    const ye = cmd(s), al = bf(s, 'Altar of Dementia'), dr = bf(s, 'Lab Dragon'); cards(s); use(s, al, other, 0, [], [[/sacrifice/i, these(s, dr), 0], [/target|which player/i, these(s, 'p1'), 0]]); s.show('Altar activated'); res(s, 'Yedora trigger resolved', [[/return|battlefield/i, asked(s, true), 0]]); ch(s, dr); abs(s, dr); s.note(`called ${s.label(dr)}; face down: ${s.t.cards[dr].faceDown}`); s.show('stack now'); cards(s); res(s, 'Altar ability resolved'); cards(s); zones(s, 'graveyard'); use(s, dr, makes('G'), 0, []); float(s); ch(s, dr); attempt(s, 'the face-down Forest sacrificed to the Altar', () => use(s, al, other, 0, [], [[/sacrifice/i, these(s, dr), 0], [/target|which player/i, these(s, 'p1'), 0]])); s.note('runner: in that try the engine did not ask what to sacrifice: the line "was sacrificed" above says what it took; the face-down Forest was not offered');
    use(s, al, other, 0, [], [[/sacrifice/i, these(s, ye), 0], [/target|which player/i, these(s, 'p2'), 0], ZONE]); s.show('Altar activated with Yedora'); zone(s, 'command'); each(s, 'resolved', [ZONE]); zone(s, 'command'); cards(s); ch(s, dr); abs(s, dr);
  },
  'R8c-204'() {
    const s = new S('R8c-204', [{ command: ['Atla Palani, Nest Tender'], battlefield: ['Terror of the Peaks', 'Mountain', 'Forest', 'Plains', 'Forest', 'Mountain', 'Mountain'], hand: ['Annie Joins Up', 'Lab Bolt'], library: ['Forest', 'Lab Ox', 'Lab Relic', 'Lab Bear'] }, { battlefield: ['Lab Dragon'] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }], { turn: 9 });
    const at = cmd(s), tp = bf(s, 'Terror of the Peaks'), dr = bf(s, 'Lab Dragon', 1), an = inz(s, 'Annie Joins Up', 'hand'), lb = inz(s, 'Lab Bolt', 'hand'), lk = inz(s, 'Lab Kill', 'hand', 2), T = [[/target/i, these(s, 'p1'), 0, true]]; tokX(s, 'Egg', 'Creature — Egg', ['G'], 0, 1, ['defender']); const eg = bf(s, 'Egg'); ch(s, eg); cast(s, an, 0, ['Mountain', 'Forest', 'Plains', 'Forest']); W(s, [[/target/i, these(s, dr), 0]], () => res(s, 'Annie resolved')); s.show('Annie trigger'); each(s, 'resolved'); ch(s, dr); costs(s, lb); cast(s, lb, 0, undefined, [[/target/i, these(s, eg), 0]]); res(s, 'Bolt resolved'); s.show('Atla triggers'); W(s, T, () => res(s, 'first Atla trigger resolved')); boards(s); lib(s); s.show('stack now');
    costs(s, lk, 2); cast(s, lk, 2, SWAMPS, [[/target/i, these(s, tp), 2], [/life/i, asked(s, true), 2]]); s.show('Kill cast'); lives(s); res(s, 'Kill resolved'); s.show('stack now'); res(s, 'Terror trigger resolved'); lives(s); W(s, T, () => res(s, 'second Atla trigger resolved')); boards(s); lib(s); s.show('stack now'); lives(s); zones(s, 'graveyard');
  },
  'R8c-208'() {
    const s = new S('R8c-208', [{ battlefield: [...n(6, 'Forest'), 'Dust Bowl', 'Omashu City'], hand: ['Baloth Prime'] }, { battlefield: ['Command Tower'] }], { turn: 8 });
    const bp = inz(s, 'Baloth Prime', 'hand'), db = bf(s, 'Dust Bowl'), oc = bf(s, 'Omashu City'), ct = bf(s, 'Command Tower', 1); cast(s, bp, 0, n(4, 'Forest')); res(s, 'Baloth Prime resolved'); ch(s, bp); s.show('stack now'); use(s, db, other, 0, ['Forest', 'Forest', oc], [[/sacrifice/i, these(s, oc), 0], [/target/i, these(s, ct), 0]]); s.show('Dust Bowl activated'); lands(s); zone(s, 'graveyard'); res(s, 'Baloth Prime trigger resolved'); ch(s, bp); ch(s, bf(s, 'Beast')); s.show('stack now'); res(s, 'Dust Bowl ability resolved'); zones(s, 'graveyard'); goto_(s, 10, 'upkeep'); s.show('your next upkeep'); ch(s, bp); ch(s, bf(s, 'Beast'));
  },
  'R8c-212'() {
    const s = new S('R8c-212', [{ battlefield: ['Ephara, God of the Polis', ...n(2, 'Forest')], hand: ['Lab Bear'] }, { battlefield: ['Plains', ...n(2, 'Swamp')], hand: ['Anguished Unmaking'] }], { turn: 8 });
    const ep = bf(s, 'Ephara, God of the Polis'); ch(s, ep); cast(s, 'Lab Bear', 0, n(2, 'Forest')); res(s, 'Bear resolved'); goto_(s, 9, 'upkeep'); s.show("Opp's upkeep"); ch(s, ep); cards(s); cast(s, 'Anguished Unmaking', 1, ['Plains', ...n(2, 'Swamp')], [[/target/i, these(s, ep), 1]]); res(s, 'Unmaking resolved'); zones(s, 'exile'); lives(s); s.show('stack now'); res(s, 'Ephara trigger resolved'); cards(s); goto_(s, 10, 'upkeep'); s.show('your next upkeep'); cards(s);
  },
  'R8c-216'() {
    const s = new S('R8c-216', [{ battlefield: ['Reckoner Bankbuster', 'Parhelion II', 'Lab Elf', ...n(2, 'Plains')], hand: ['Elegant Parlor'], library: ['Lab Rite', 'Mountain'] }, {}], { turn: 8 });
    const rb = bf(s, 'Reckoner Bankbuster'), ph = bf(s, 'Parhelion II'), le = bf(s, 'Lab Elf'), ep = inz(s, 'Elegant Parlor', 'hand'); counters(s, rb, 'charge', 1 - (s.t.cards[rb].counters.charge ?? 0)); ch(s, rb); landNow(s, ep); ch(s, ep); s.show('surveil trigger'); res(s, 'surveil resolved', [[/surveil|graveyard|library/i, sendDown, 0]]); zone(s, 'graveyard'); lib(s); use(s, rb, says(/"draw"/), 0, n(2, 'Plains')); s.show('Bankbuster activated'); ch(s, rb); res(s, 'Bankbuster ability resolved'); zone(s, 'hand'); all(s); const pi = bf(s, 'Pilot'); ch(s, pi); abs(s, pi);
    use(s, ph, kw('crew'), 0, [], [[/crew|tap/i, these(s, pi, le), 0]]); s.show('crew activated'); ch(s, pi); ch(s, le); res(s, 'crew resolved'); ch(s, ph); att(s, [ph]); s.show('Parhelion trigger'); res(s, 'Parhelion trigger resolved', [[/attack|which player/i, (q) => { s.note(`runner: asked (${q.kind}) ${q.text}`); return q.options ? 0 : these(s, 'p1')(q); }, 0, true]]); combat(s); many(s, 'Angel'); ch(s, ph); blk(s); dmg(s); dmg(s); lives(s);
  },
  'R8c-220'() {
    const s = new S('R8c-220', [{ command: ['Toph, the First Metalbender'], battlefield: ['Mountain', 'Forest', 'Plains', 'Forest'], hand: ['Annie Joins Up'] }, { battlefield: ['Lab Dragon', 'Plains'], hand: ['Swords to Plowshares'] }], { turn: 8 });
    const to = cmd(s), [fa, fb] = perms(s, 'Forest'), an = inz(s, 'Annie Joins Up', 'hand'), dr = bf(s, 'Lab Dragon', 1); cast(s, an, 0, ['Mountain', 'Forest', 'Plains', 'Forest']); W(s, [[/target/i, these(s, dr), 0]], () => res(s, 'Annie resolved')); s.show('Annie trigger'); each(s, 'resolved'); ch(s, dr); let k = 0; W(s, [[/target/i, (q) => these(s, k++ ? fb : fa)(q), 0, true]], () => next(s, 'end')); s.show('Toph triggers'); cast(s, 'Swords to Plowshares', 1, ['Plains'], [[/target/i, these(s, to), 1]]); res(s, 'Swords resolved', [ZONE]); lives(s); zone(s, 'command'); s.show('stack now'); each(s, 'resolved', [], () => { ch(s, fa, 'Forest A'); ch(s, fb, 'Forest B'); });
  },
});
