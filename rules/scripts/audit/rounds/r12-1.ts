// @ts-nocheck
/** Audit round 12, chunk 1: transcripts of the described plays. `npx tsx <this file> R12-001 …` plays some, without ids all. */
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
    return [...mine.map((x) => { const [iid, color, at] = x.split(':'); if (at) return { iid, index: Number(at), color }; const made = list(this, iid).flatMap((a, i) => (a.kind === 'activated' && a.isManaAbility ? [{ i, text: JSON.stringify(a) }] : [])); return { iid, index: (color ? made.find((m) => m.text.includes(`{${color}}`) || m.text.includes(`"${color}"`)) ?? made.find((m) => /any/.test(m.text)) : undefined)?.i ?? made[0]?.i ?? 0, ...(color ? { color } : {}) }; }), ...super.sources(names.filter((x) => !mine.includes(x)), seat)];
  }
  reply(say) {
    const p = this.snap?.pending, q = this.question;
    if (q?.kind === 'roll' && this.die && say === undefined) return super.reply({ raw: this.die });
    // No card on this table lets it be played from there: the honest answer to the engine's own question.
    if (p && q && say === undefined && q.kind === 'may' && /Does a card or effect let you/i.test(q.text)) return super.reply(false);
    const has = p && q && this.rules.some((r) => (r.always || !r.used) && (r.seat === undefined || r.seat === p.seat) && (typeof r.when === 'string' ? q.text.includes(r.when) : r.when.test(q.text)));
    // An answer that names cards is ready and the engine first asks whether to do it at all: yes (the names wait for the next question).
    const first = p && q && say === undefined && this.rules.find((r) => (r.always || !r.used) && (r.seat === undefined || r.seat === p.seat) && (typeof r.when === 'string' ? q.text.includes(r.when) : r.when.test(q.text)));
    if (first && q.kind === 'may' && typeof first.say !== 'boolean' && (typeof first.say !== 'function' || first.say(q, this) === true)) { first.yes = true; return super.reply(true); }
    if (p && q && say === undefined && !has && q.kind === 'choose_objects' && /(attack .*|block )with which creatures/i.test(q.text)) return super.reply({ raw: [] });
    return super.reply(say);
  }
}
const nm = (s, seat) => s.t.players[seat]?.name ?? '-';
const lives = (s) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}`).join(', ')}`);
const who = (s) => s.note(`turn ${s.t.turn} ${s.t.step}, active ${nm(s, s.t.activeSeat)}, priority ${s.snap?.stack.priority == null ? '-' : nm(s, s.snap.stack.priority)}`);
const inz = (s, name, z, seat = 0) => s.t.players[seat].zones[z].find((i) => s.name(i) === name || s.name(i).split(' // ').includes(name));
/** A spell on the stack lies in the zone it was cast from until it leaves the stack: not counted there. */
const notCast = (s, l) => l.filter((i) => !s.snap?.stack.items.some((x) => x.kind === 'spell' && x.source.iid === i));
const zone = (s, z, seat = 0) => s.note(`${nm(s, seat)} ${z}: ${notCast(s, s.t.players[seat].zones[z]).map((i) => `${s.name(i)}${s.t.cards[i].faceDown ? ' (face down)' : ''}${Object.entries(s.t.cards[i].counters).filter(([, v]) => v).map(([k, v]) => ` ${k}×${v}`).join('')}`).join(', ') || 'empty'}`);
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
const lands = (s, seat = 0) => { s.note(`${nm(s, seat)} lands: ${mineAll(s, seat).filter((i) => /Land/.test(s.t.defs[s.t.cards[i].defId].typeLine) || /Land/i.test(JSON.stringify(s.chars(i)?.types ?? ''))).map((i) => `${s.name(i)}${s.t.cards[i].tapped ? ' (tapped)' : ''}`).join(', ')}`); if (Object.values(s.snap?.pool?.[String(seat)] ?? {}).some(Boolean)) float(s); };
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
  for (const r of mine) if (!r.used && !r.yes && String(r.when) !== '/[\\s\\S]/') s.note(`runner: an answer was ready for a question like ${r.when}, but no such question came up here`);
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
const each = (s, title, asks = [], see = () => {}) => W(s, asks, () => { for (let k = 0; k < 14 && s.snap?.stack.items.length && !s.crashed && !s.snap?.stuck; k++) { res(s, `${title} (${k + 1})`); see(); } });
const pairs = (d) => ({ divide: d });
/** The active player declares no attackers; what is said or asked then is printed, and the table is put back. */
const tryNone = (s) => { s.note(`runner: a try: ${nm(s, s.t.activeSeat)} attacks with nothing`); const was = s.t; down(s); up(s, [s.t.activeSeat]); s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'declare_attackers', attackers: [] }, 'declares no attackers'); s.note(`runner: after that the step is ${s.t.step}, ${s.snap?.pending ? 'and the question above is open' : 'nothing is asked'}`); if (s.snap?.pending) { s.reply({ raw: [] }); s.note(`runner: after answering "none" the step is ${s.t.step}, ${s.snap?.pending ? 'the question is still open' : 'nothing is asked'}`); } s.t = was; s.lastStack = ''; s.note('runner: the table is put back as it was before this try, and the play goes on from there'); };
/** A card of the hand, foretold on an earlier turn. */
const foretold = (s, name, seat = 0, turn = 6) => { const iid = inz(s, name, 'hand', seat); s.setup({ type: 'move', seat, iids: [iid], to: 'exile', faceDown: true }); s.setup({ type: 'choose', seat, iid, key: 'foretoldTurn', value: String(turn) }); return iid; };
/** The turn before is put at its end, so this turn begins on the engine itself. */
const begin = (s, turn, step, asks = []) => { const k = s.t.players.length; startAt(s, turn - 1, (s.t.activeSeat + k - 1) % k, 'end'); goto_(s, turn, step, asks); };
const cntHands = (s) => s.note(`cards in hand: ${s.t.players.map((p) => `${p.name} ${notCast(s, p.zones.hand).length}`).join(', ')}; in library: ${s.t.players.map((p) => `${p.name} ${p.zones.library.length}`).join(', ')}`);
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
const see = (s, answer) => (q) => { s.note(`runner: offered: ${(q.among ?? []).map((i) => s.label(i)).join(', ') || (q.options ?? []).join(' | ')}`); return q.kind === 'may' ? true : Array.isArray(answer) ? answer : [answer]; };
const treas = (s, seat = 0) => mineAll(s, seat).filter((i) => s.name(i) === 'Treasure');
/** A plain creature token that the engine's list of known tokens doesn't have, by hand before the play. */
const plainToken = (s, name, colors, power, toughness, seat = 0) => { s.act({ kind: 'manual', seat, events: [{ type: 'token_create', seat, def: lab(name, `Creature Token — ${name}`, '', 0, colors, { power: String(power), toughness: String(toughness) }), count: 1 }] }, `by hand, before the play: a ${power}/${toughness} ${name} token`); s.replies(); return mineAll(s, seat).filter((i) => s.name(i) === name).at(-1); };
/** These objects by id, saying what was offered. */
const these = (s, ...ids) => (q) => { if (q.kind === 'may' || q.kind === 'pay') return true; const among = q.among ?? q.cards ?? []; s.note(`runner: offered: ${among.map((i) => s.label(i)).join(', ')} (${q.min ?? ''}-${q.max ?? ''})`); const got = ids.filter((i) => among.includes(i)); for (const i of ids) if (!got.includes(i)) s.note(`runner: ${s.label(i)} is not among what is offered`); return q.kind === 'dig' ? { top: got, away: among.filter((i) => !got.includes(i)) } : got; };
/** On this seat's battlefield, whoever owns it. */
const on = (s, name, seat = 0) => mineAll(s, seat).find((i) => s.name(i) === name || s.name(i).split(' // ').includes(name));
const ons = (s, name, seat = 0) => mineAll(s, seat).filter((i) => s.name(i) === name);
/** Keeps the triggers of one moment in this order of resolution: the first named here resolves first. */
const firstUp = (s, ...res_) => s.will(/order your/i, (q) => { const rank = (l) => { const k = res_.findIndex((r) => r.test(l)); return k < 0 ? res_.length : k; }; return [...q.items].sort((a, b) => rank(b.label) - rank(a.label)).map((i) => i.id); }, undefined, true);
/** The mana sources of a list on this seat's side, untapped. */
const src = (s, name, seat = 0) => mineAll(s, seat).filter((i) => s.name(i) === name && !s.t.cards[i].tapped);
/** Mana a source could make for a cost line, or a mode of a list by its words. */
const mode = (re) => (q) => { if (q.kind === 'may') return true; const k = (q.options ?? []).findIndex((o) => re.test(o)); return q.kind === 'choose_modes' ? [String(Math.max(0, k))] : Math.max(0, k); };
const divideBy = (s, f) => (q) => (q.kind === 'divide' ? q.parts.map((p, i) => f(p.label, i)) : q.kind === 'may' ? true : 0);
/** 40 life each. */
const T8 = { turn: 8 };
/** Yes, in whatever way it is asked (a plain yes, or the first card offered). */
const yes = (q) => (q.kind === 'may' ? true : q.among ? q.among.slice(0, 1) : 0);
/** Every face-down permanent of this seat. */
const downs = (s, seat = 0) => { const l = mineAll(s, seat).filter((i) => s.t.cards[i].faceDown); s.note(`${nm(s, seat)} has ${l.length} face-down permanent(s)`); for (const i of l) ch(s, i); };
/** These modes, by number; a yes when asked first. */
const md = (s, ...k) => (q) => { if (q.kind === 'may') return true; if (q.options) s.note(`runner: offered: ${q.options.map((o, i) => `${o}${q.unavailable?.[i] ? ` (off: ${q.unavailable[i]})` : ''}`).join(' | ')} (${q.min ?? ''}-${q.max ?? ''})`); return q.kind === 'choose_modes' ? k.map(String) : k[0]; };
/** What the top of the stack is, as the table holds it. */
const topOf = (s) => { const i = s.snap?.stack.items.at(-1); s.note(`top of the stack: ${JSON.stringify(i, (k, v) => (['oracleText', 'imageNormal', 'imageSmall', 'ability', 'effect', 'effects'].includes(k) ? undefined : v))?.slice(0, 700)}`); };
/** The look of the table for whoever judges: every permanent that isn't a basic land, on both sides. */
const boards = (s) => s.t.players.forEach((p) => others(s, p.seat));
/** Scry or the like: these stay on top in this order, the rest goes down. */
const keep = (s, ...names) => (q) => { if (q.kind === 'may') return true; const ids = q.cards ?? q.among ?? []; const top = names.map((x) => ids.find((i) => i === x || s.name(i) === x)).filter(Boolean); return { top, away: ids.filter((i) => !top.includes(i)) }; };
/** The stack, bottom first. */
const stack_ = (s) => s.note(`stack (bottom first): ${s.snap?.stack.items.map((i) => `${i.source.name} [${nm(s, i.controller)}]${i.kind === 'spell' ? '' : `: ${i.text}`}`).join(' || ') || 'empty'}`);
/** Whichever of these is offered, one at a time. */
const oneOf = (s, ...ids) => (q) => { if (q.kind === 'may' || q.kind === 'pay') return true; const among = q.among ?? q.cards ?? []; s.note(`runner: offered: ${among.map((i) => s.label(i)).join(', ')} (${q.min ?? ''}-${q.max ?? ''})`); return ids.filter((i) => among.includes(i)).slice(0, 1); };
/** The defending player `seat` blocks with nothing, and says so again when asked; then the table is put back. */
const tryNoBlock = (s, seat) => { s.note(`runner: a try: ${nm(s, seat)} declares no blocks`); const was = s.t; down(s); up(s, [s.t.activeSeat]); s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'declare_blockers', blockers: [] }, 'no blocks'); s.note(`runner: after that the step is ${s.t.step}, ${s.snap?.pending ? 'and the question above is open' : 'nothing is asked'}`); if (s.snap?.pending) { s.reply({ raw: [] }); s.note(`runner: after answering "none" the step is ${s.t.step}, ${s.snap?.pending ? 'the question is still open' : 'nothing is asked'}`); } s.t = was; s.lastStack = ''; s.note('runner: the table is put back as it was before this try, and the play goes on from there'); };
const tk = (s, name, seat = 0) => mineAll(s, seat).filter((i) => s.name(i) === name && s.t.cards[i].isToken);
/** A Class put at this level by set-up. */
const setLevel = (s, iid, level) => { s.setup({ type: 'choose', seat: s.t.cards[iid].controller, iid, key: 'level', value: String(level) }); };
/** Whatever was drawn in the last draw step goes back on top of the library (the described hand and library stay as they are). */
const undraw = (s, was, seat = 0) => { const nw = s.t.players[seat].zones.hand.filter((i) => !was.includes(i)); if (nw.length) s.setup({ type: 'move', seat, iids: nw, to: 'library', where: 'top' }); s.note(`runner: set-up: the card ${nm(s, seat)} drew in that draw step (${nw.map((i) => s.name(i)).join(', ') || 'none'}) is put back on top of the library`); };
/** The dice show this number from here on (the engine rolls them itself, or asks). */
const dice = (s, k) => { s.die = k; s.rng = () => (k - 0.5) / 20; s.note(`runner: a d20 shows ${k} from here on`); };
/** First gives this answer (to see whether the engine takes it), then, on the same question, the right one. */
const firstTry = (s, words, bad, good) => (q) => { if (q.kind === 'may') return true; const seat = s.snap.pending.seat, was = s.t; s.note(`runner: a try: ${words}`); const ok = s.act({ kind: 'answer', seat, answer: bad }, `answers: ${bad.map((i) => s.label(i)).join(', ')}`); s.note(`runner: the engine ${ok && !/^Not allowed/.test(s.question?.text ?? '') ? 'took it' : 'did not take it'}`); s.t = was; s.lastStack = ''; if (ok) s.note('runner: the table is put back as it was before this try, and the play goes on from there'); return typeof good === 'function' ? good(q) : good; };
/** These lands or creatures tapped for mana, one after the other. */
const tapFor = (s, ids, seat = 0, color) => { for (const i of ids) use(s, i, mana, seat, [], color ? [[/which mana|colou?r/i, pick(s, new RegExp(color)), seat]] : [], color && !/Basic/.test(s.t.defs[s.t.cards[i].defId].typeLine) ? { color } : {}); float(s); };
const libTop = (s, seat = 0) => s.t.players[seat].zones.library[0];

/** How many lands this seat may still play this turn, as the engine counts it. */
const drops = (s, seat = 0) => s.note(`land plays left for ${nm(s, seat)} this turn, as the engine counts them: ${landsLeft(view(s), s.behaviourOf, seat)}`);
/** Who has the city's blessing, as the engine keeps it. */
const bless = (s) => s.note(`the city's blessing on record: ${JSON.stringify(Object.fromEntries(Object.entries(s.snap?.overlay ?? {}).filter(([k]) => /bless|ascend/i.test(k))))}; permanents of You: ${mineAll(s).length}`);
/** Resolves the whole stack one item at a time, looking after each. */
const down1 = (s, title, asks = [], see_ = () => {}) => W(s, asks, () => { for (let k = 1; k < 16 && s.snap?.stack.items.length && !s.crashed && !s.snap?.stuck; k++) { stack_(s); res(s, `${title} ${k}`); see_(); } });
const lost = (s) => s.note(`lost the game: ${s.t.players.map((p) => `${p.name} ${!!p.lost}`).join(', ')}`);
/** The spell of this name on the stack, as a target (the one lowest on the stack unless `last`). */
const spell = (s, name, last = false) => (q) => { if (q.kind === 'may') return true; const l = (q.among ?? []).filter((i) => s.label(i) === name); s.note(`runner: offered: ${(q.among ?? []).map((i) => s.label(i)).join(', ')} (${q.min ?? ''}-${q.max ?? ''})`); if (!l.length) s.note(`runner: ${name} is not among what is offered`); return l.length ? [last ? l.at(-1) : l[0]] : []; };
/** The first other way to cast this card that the engine lists, for `how`. */
const otherWay = (s, iid, seat = 0) => { const a = altCosts(view(s), s.behaviourOf, seat, iid)[0]; if (!a) s.note(`runner: the engine lists no other way to cast ${s.name(iid)}`); return a ? { alt: a.alt, ...(a.mana ? { altCost: a.mana } : {}) } : {}; };
/** A word chosen (a creature type, a name), however it is asked. */
const word = (s, w) => (q) => { const k = (q.options ?? []).findIndex((o) => o === w); s.note(`runner: asked (${q.kind}) for a word; ${q.options ? `${q.options.length} choices, ${w} ${k < 0 ? 'is not' : 'is'} among them` : 'any'}`); return q.options ? Math.max(0, k) : w; };
/** The mana ability of this source that makes two mana of one colour, as a payment (`id:R:index`). */
const two = (s, iid, color) => { const k = list(s, iid).findIndex((a) => a.kind === 'activated' && a.isManaAbility && /two mana|"amount":2|"count":2|\{C\}\{C\}/i.test(JSON.stringify(a))); if (k < 0) { s.note(`runner: ${s.name(iid)} has no ability for two mana in the engine's list now`); abs(s, iid); } return `${iid}:${color}:${k}`; };
/** A 1/1 black Faerie Rogue token with flying, by hand before the play. */
const faerie = (s, seat = 0) => { s.setup({ type: 'token_create', seat, def: lab('Faerie Rogue', 'Token Creature — Faerie Rogue', '', 0, ['B'], { id: 'token:custom:Faerie Rogue:B:1/1:kw=flying', manaCost: null, oracleText: 'Flying', power: '1', toughness: '1' }), count: 1 }); return mineAll(s, seat).filter((i) => s.name(i) === 'Faerie Rogue').at(-1); };
/** A plain creature token of an earlier turn, by set-up (the engine doesn't see it enter). */
const oldToken = (s, name, colors, power, toughness, seat = 0) => { s.setup({ type: 'token_create', seat, def: lab(name, `Token Creature — ${name}`, '', 0, colors, { id: `token:old:${name}`, manaCost: null, power: String(power), toughness: String(toughness) }), count: 1 }); return mineAll(s, seat).filter((i) => s.name(i) === name).at(-1); };
/** A token copy of this card, by set-up. */
const tokenCopy = (s, iid, seat = 0) => { s.setup({ type: 'token_create', seat, def: s.t.defs[s.t.cards[iid].defId], count: 1 }); return tk(s, s.name(iid), seat).at(-1); };
/** Cards of these names, taken in this order (the order can matter: the first one found goes to the battlefield). */
const grabIn = (s, ...names) => (q) => { if (q.kind === 'may') return true; const ids = q.among ?? q.cards ?? [], got = []; s.note(`runner: offered: ${ids.map((i) => s.name(i)).join(', ')}`); for (const x of names) { const i = ids.find((k) => s.name(k) === x && !got.includes(k)); if (i) got.push(i); else s.note(`runner: ${x} is not among what is offered`); } return got; };

const shuffleTo = (s, ok, f) => { const was = s.t, wasL = s.lastStack, seq = (seed) => { let a = seed; return () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; }; }, log = console.log; for (let k = 1; k < 400; k++) { s.rng = seq(k * 7919); console.log = () => {}; let good = false; try { f(); good = ok(); } finally { console.log = log; } s.t = was; s.lastStack = wasL; if (good) { s.note(`runner: the dice are set so that the shuffle comes out in the order the play names`); s.rng = seq(k * 7919); f(); s.rng = undefined; return; } } s.rng = undefined; s.note('runner: no dice found for that shuffle'); f(); };
/** Answers to the target questions (or the like) of one spell or ability, one after the other, saying what was offered each time. */
const seq = (s, ...answers) => { let k = 0; return (q) => { if (q.kind === 'may') return true; const a = answers[Math.min(k++, answers.length - 1)]; if (typeof a === 'function') return a(q); s.note(`runner: offered: ${(q.among ?? []).map((i) => s.label(i)).join(', ') || (q.options ?? []).join(' | ')} (${q.min ?? ''}-${q.max ?? ''})`); return Array.isArray(a) ? a : [a]; }; };
const tg = (s, seat, ...ids) => [/target/i, see(s, ids), seat];
/** The same, for every question with these words. */
const seqAll = (s, seat, ...answers) => [/target|which (player|opponent)/i, seq(s, ...answers), seat, true];
/** The attack at this moment and who is tapped, for the judge. */
const look = (s, ...ids) => { for (const i of ids) ch(s, i); };
/** A number for whatever is asked (X, a count). */
const num = (k) => (q) => (q.kind === 'number' ? k : q.kind === 'may' ? true : q.options ? Math.max(0, q.options.findIndex((o) => o === String(k))) : k);
/** What the engine holds about a card's own memory (exiled cards, level, chosen things). */
const memo = (s, iid) => s.note(`on record for ${s.name(iid)}: chosen ${JSON.stringify(s.t.cards[iid].chosen ?? {})}, face ${s.t.cards[iid].faceIndex ?? 0}`);
/** The targets of a spell or ability, whatever order they are asked in: from each question the ones of this list that are offered and not used yet. */
const aim = (s, seat, ...ids) => { const left = [...ids]; return [/target|which (player|opponent)/i, (q) => { if (q.kind === 'may') return true; const among = q.among ?? []; s.note(`runner: offered: ${among.map((i) => s.label(i)).join(', ') || (q.options ?? []).join(' | ')} (${q.min ?? ''}-${q.max ?? ''})`); const got = []; for (const i of [...left]) if (got.length < (q.max ?? 1) && among.includes(i) && !got.includes(i)) { got.push(i); left.splice(left.indexOf(i), 1); } if (!got.length) s.note('runner: none of the described targets is offered here'); return got; }, seat, true]; };
/** The targets by the words of what they are asked for: [[words, target], …]. */
const aimBy = (s, seat, list_) => [/target|which (player|opponent)/i, (q) => { if (q.kind === 'may') return true; s.note(`runner: offered: ${(q.among ?? []).map((i) => s.label(i)).join(', ')} (${q.min ?? ''}-${q.max ?? ''})`); const f = list_.find(([re]) => re.test(q.text)); if (!f) s.note('runner: no target was described for this question'); return f ? [f[1]].flat() : []; }, seat, true];
/** From every question with these words: the ones of this list that are offered and not used yet, as many as may be taken; however it is asked. */
const consume = (s, re, seat, ...ids) => { const left = [...ids]; return [re, (q) => { if (q.kind === 'may' || q.kind === 'pay') return true; const among = q.among ?? q.cards ?? []; if (q.options) { s.note(`runner: offered: ${q.options.join(' | ')}`); const k = q.options.findIndex((o) => left.some((i) => o.includes(s.label(i)))); return Math.max(0, k); } s.note(`runner: offered: ${among.map((i) => s.label(i)).join(', ')} (${q.min ?? ''}-${q.max ?? ''})`); const got = left.filter((i) => among.includes(i)).slice(0, q.max ?? 1); for (const i of got) left.splice(left.indexOf(i), 1); return q.kind === 'dig' ? { top: got, away: among.filter((i) => !got.includes(i)) } : got; }, seat, true]; };
/** Yes to casting this card for nothing, however it is asked. */
const castIt = (s, iid) => (q) => (q.kind === 'may' || q.kind === 'pay' ? true : q.options ? pick(s, /cast/i)(q) : these(s, iid)(q));
/** An Aura that enchants a player, on that player by set-up. */
const curse = (s, iid, seat) => s.setup({ type: 'choose', seat: s.t.cards[iid].controller, iid, key: 'player', value: String(seat) });
/**
 * Every question of one step for one seat, by its kind: `modes` and `opts` (words or numbers) one entry per question, `t` the objects or
 * players chosen (from each question the ones offered and not used yet), `may`, `pay` (false, true, or names of sources), `num`, `div`
 * (a function of the part's words), `order` (words, the first named goes on the stack first), `keep` (a copy keeps its target), `top` (cards kept on top, in order).
 */
const Q = (s, o = {}, seat = 0) => {
  const left = [...(o.t ?? [])], modes = [...(o.modes ?? [])], opts = [...(o.opts ?? [])], mays = [...[o.may ?? true].flat()];
  const at = (l, w) => (typeof w === 'number' ? w : l.findIndex((x) => w.test(x)));
  const fn = (q) => {
    if (q.kind === 'may') return mays[0];
    if (q.kind === 'pay') return Array.isArray(o.pay) ? { sources: s.sources(o.pay, q.seat ?? seat) } : o.pay === false ? false : q.mana ? s.payFor(q) : true;
    if (q.kind === 'number') { if (o.num === undefined) s.note('runner: the play names no number for this question'); return o.num ?? 0; }
    if (q.kind === 'divide') return o.div ? q.parts.map((p, i) => o.div(p.label, i)) : q.preset;
    if (q.kind === 'order_items') { const l = o.order ?? []; const rank = (x) => { const k = l.findIndex((r) => r.test(x)); return k < 0 ? l.length : k; }; return [...q.items].sort((a, b) => rank(a.label) - rank(b.label)).map((i) => i.id); }
    if (q.kind === 'choose_modes') { const fit = modes.findIndex((m) => [m].flat().every((x) => at(q.options, x) >= 0)); const w = [modes.splice(Math.max(0, fit), 1)[0]].flat().filter((x) => x !== undefined); if (!w.length) s.note('runner: the play names no mode for this question'); return w.map((x) => at(q.options, x)).filter((k) => { if (k < 0) s.note('runner: that mode is not offered'); return k >= 0; }).map(String); }
    if (q.options?.[0] === 'Deal combat damage') return 0;
    if (q.options) { let k = -1; const i = opts.findIndex((w) => at(q.options, w) >= 0); if (i >= 0) k = at(q.options, opts.splice(i, 1)[0]); else if (modes.length) k = at(q.options, [modes.shift()].flat()[0]); if (k < 0) k = q.options.findIndex((x) => left.some((y) => x === s.label(y))); if (k < 0) s.note('runner: the play names none of these options; the first is taken'); return Math.max(0, k); }
    if (q.kind === 'order_library') { const top = (o.top ?? []).filter((i) => q.cards.includes(i)); return { top, away: q.cards.filter((i) => !top.includes(i)) }; }
    const among = q.among ?? q.cards ?? [], got = left.filter((i) => among.includes(i)).slice(0, q.max ?? 1);
    for (const g of got) left.splice(left.indexOf(g), 1);
    if (!got.length && o.keep) return [];
    if (!got.length) s.note(`runner: nothing the play names is offered for this question (${among.map((i) => s.label(i)).join(', ') || 'nothing offered'})`);
    return q.kind === 'dig' ? { top: got, away: among.filter((i) => !got.includes(i)) } : got;
  };
  return [/[\s\S]/, fn, seat, true];
};
const eq = kw('equip');
/** An Equipment on its Germ of an earlier turn, by set-up. */
const germ = (s, name, seat = 0) => { const g = oldToken(s, 'Phyrexian Germ', ['B'], 0, 0, seat), e = bf(s, name, seat); wear(s, e, g, seat); return [e, g]; };
/** The whole stack, one item at a time, with these answers. */
const every = (s, title, ...asks) => { for (let k = 1; k < 16 && s.snap?.stack.items.length && !s.crashed && !s.snap?.stuck; k++) { res(s, `${title} (${k})`, asks); lives(s); } };
/** A turn on the engine itself, from its untap step to this step. */
const turnOf = (s, seat, step, asks = [], turn = seat === 0 ? 8 : 8 + seat) => fromEnd(s, turn, seat, step, asks);
const energy = (s, k, seat = 0) => { s.setup({ type: 'player_counter', seat, kind: 'energy', delta: k }); people(s); };
const life = (s, seat, to) => { s.setup({ type: 'life', seat, delta: to - s.t.players[seat].life }); lives(s); };
/** The id of a spell or ability on the stack, as a target: the topmost with this source name. */
const onSt = (s, name) => { const i = s.snap?.stack.items.filter((x) => x.source.name === name || x.source.name.split(' // ').includes(name)).at(-1); if (!i) s.note(`runner: ${name} is not on the stack`); return i?.id; };
/** Combat damage dealt out as `bad` first (to see whether it is taken), then as `good`: functions of the part's words. */
const div2 = (s, words, bad, good) => (q) => { if (q.kind !== 'divide') return q.kind === 'may' ? true : 0; const seat = s.snap.pending.seat, was = s.t; s.note(`runner: a try: ${words}`); const ok = s.act({ kind: 'answer', seat, answer: q.parts.map((p, i) => bad(p.label, i)) }, `answers: ${q.parts.map((p, i) => `${p.label} ${bad(p.label, i)}`).join(', ')}`); s.note(`runner: the engine ${ok && !/^Not allowed/.test(s.question?.text ?? '') ? 'took it' : 'did not take it'}`); s.t = was; s.lastStack = ''; return q.parts.map((p, i) => good(p.label, i)); };
const loyal = (s, iid, k) => { counters(s, iid, 'loyalty', k - (s.t.cards[iid].counters.loyalty ?? 0), s.t.cards[iid].controller); ch(s, iid); };
/** The commander was cast from the command zone this many times before. */
const casts = (s, k, seat = 0) => { const iid = s.t.players[seat].zones.command[0]; s.setup({ type: 'commander_casts', seat, defId: s.t.cards[iid].defId, delta: k - (Object.values(s.t.players[seat].commanderCasts ?? {})[0] ?? 0) }); s.note(`runner: casts from the command zone on record: ${JSON.stringify(s.t.players[seat].commanderCasts)}`); return iid; };
/** The same block with the blocker untapped by set-up for this try only. */
const tryBlk2 = (s, b, a) => { const was = s.t; tapd(s, b, false); tryBlk(s, `the same with ${s.name(b)} untapped by set-up`, [[b, a]]); s.t = was; s.note('runner: that set-up is taken back'); };

/** On to the main phase (or this step) of another player's turn, that turn begun on the engine; what was drawn goes back on the library unless `back` is off. */
const their = (s, seat = 1, step = 'main1', asks = [], back = true) => { const was = [...s.t.players[seat].zones.hand]; turnOf(s, seat, step, asks); if (back) undraw(s, was, seat); };
/** An activated ability that is neither a mana ability nor equip. */
const own = (a) => other(a) && !eq(a);
/** Plays this land with answers for what it asks. */
const landQ = (s, iid, asks = []) => W(s, asks, () => play_(s, iid, `plays ${s.name(iid)}`));
/** Face down on the battlefield as manifested on an earlier turn, with the engine's own record of how it came to be face down. */
const manifested = (s, name, seat = 0, how = 'manifest') => { const iid = inz(s, name, 'hand', seat); s.setup({ type: 'move', seat, iids: [iid], to: 'battlefield', faceDown: true }); s.t = { ...s.t, rules: { ...s.t.rules, overlay: applyOverlay(s.snap.overlay, { type: 'cast_info', iid, info: { faceDown: how } }) } }; s.note(`runner: set-up: ${name} lies face down, on record as ${how}ed on an earlier turn`); return iid; };
/** The coins of one player, one flip after the other: H or T. */
const coins = (s, seat, flips) => { let k = 0; return [/flip a coin/i, (q) => { const f = flips[k++]; if (!f) s.note('runner: no more flips were described, heads'); s.note(`runner: ${nm(s, seat)}'s coin is set to ${f === 'T' ? 'tails' : 'heads'}`); return f === 'T' ? 2 : 1; }, seat, true]; };
/** A number secretly or openly chosen, by seat. */
const numOf = (s, seat, k) => [/number/i, num(k), seat, true];
/** Life, graveyards and exile at once. */
const say2 = (s) => { lives(s); zones(s, 'graveyard'); zones(s, 'exile'); };
/** A Nyota Uhura of an earlier turn with this number chosen: put in by hand, so that the engine itself asks for the number. */
const UHURA = 'Nyota Uhura, Communications';
const uhura = (s, seat, k) => { const iid = byHand(s, UHURA, seat, [Q(s, { num: k, opts: [new RegExp(`^${k}$`)] }, seat)]); memo(s, iid); return iid; };
/** Ponder: the order stays, no shuffle. */
const ponder = [/[\s\S]/, (q) => (q.kind === 'order_items' ? q.items.map((i) => i.id) : q.kind === 'dig' ? { top: [], away: q.among ?? q.cards } : q.kind === 'order_library' ? { top: q.cards, away: [] } : q.kind === 'may' ? !/shuffle/i.test(q.text) : q.options ? Math.max(0, q.options.findIndex((o) => /^(no|don)/i.test(o))) : (q.among ?? q.cards ?? [])), 0, true];

play({
  'R12-001'() {
    const s = new S('R12-001', [{ battlefield: n(6, 'Island'), hand: ['Torrential Gearhulk'], graveyard: ['Drown in the Loch', "Night's Whisper"] }, { battlefield: n(6, 'Swamp'), hand: ['Wurmcoil Engine'], graveyard: n(6, 'Lab Rite') }, { battlefield: n(2, 'Island'), hand: ['Counterspell'] }], T8);
    their(s); const g = inz(s, 'Torrential Gearhulk', 'hand'), dr = inz(s, 'Drown in the Loch', 'graveyard'); cast(s, 'Wurmcoil Engine', 1, n(6, 'Swamp')); const w = onSt(s, 'Wurmcoil Engine'); prio(s, 0); costs(s, g); cast(s, g, 0, n(6, 'Island')); lands(s); stack_(s); res(s, 'Gearhulk resolved', [Q(s, { t: [dr] })]); stack_(s);
    res(s, "Gearhulk's trigger resolved", [Q(s, { modes: [/counter/i], t: [dr, w] })]); stack_(s); lands(s); cast(s, 'Counterspell', 2, n(2, 'Island'), [Q(s, { t: [onSt(s, 'Drown in the Loch')] }, 2)]); res(s, 'Counterspell resolved'); zones(s, 'exile'); zones(s, 'graveyard'); stack_(s); every(s, 'next'); ch(s, w); boards(s); say2(s);
  },
  'R12-006'() {
    const s = new S('R12-006', [{ battlefield: ['The Caretaker', ...n(5, 'Swamp'), ...n(3, 'Island')], hand: ['Professor Onyx', "Tyrant's Scorn"] }, { battlefield: ['Elvish Mystic'], library: ['Mountain', 'Mountain', 'Flame Rift'] }], T8);
    const on_ = inz(s, 'Professor Onyx', 'hand'), my = bf(s, 'Elvish Mystic', 1); costs(s, on_); cast(s, on_, 0, [...n(4, 'Swamp'), ...n(2, 'Island')]); stack_(s); res(s, 'Onyx resolved'); ch(s, on_); lives(s); cast(s, "Tyrant's Scorn", 0, ['Swamp', 'Island'], [Q(s, { modes: [/destroy/i], t: [my] })]); stack_(s); res(s, 'top resolved'); lives(s); res(s, 'next resolved'); zones(s, 'graveyard'); lands(s);
    next(s, 'end', [Q(s, { t: ['p1'] })]); stack_(s); res(s, "Caretaker's trigger resolved", [Q(s, {})]); zones(s, 'exile'); stack_(s); lives(s); who(s); res(s, 'top resolved'); lives(s); stack_(s); res(s, 'next resolved'); say2(s);
  },
  'R12-011'() {
    const MJ = 'Mjölnir, Hammer of Thor', s = new S('R12-011', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['Repercussion', ...n(5, 'Mountain')], hand: [MJ], library: ['Char'] }, { battlefield: ['Lab Ox', 'Lab Dragon'] }], T8);
    const dd = cmd(s), mj = inz(s, MJ, 'hand'), ox = bf(s, 'Lab Ox', 1), dr = bf(s, 'Lab Dragon', 1); costs(s, mj); cast(s, mj, 0, n(4, 'Mountain')); res(s, 'Mjölnir resolved', [Q(s, { t: [ox] })]); every(s, 'resolved'); abs(s, mj); use(s, mj, eq, 0, ['Mountain'], [Q(s, { t: [dd] })]); lands(s); res(s, 'equip resolved'); ch(s, dd);
    att(s, [dd]); stack_(s); res(s, 'attack trigger resolved', [Q(s, { t: ['p1'] })]); lives(s); zone(s, 'exile'); stack_(s); every(s, 'next'); blk(s, [[dr, dd]]); dmg(s, [Q(s, {})]); stack_(s); every(s, 'trigger resolved', Q(s, { t: ['p1'] })); ch(s, dd); ch(s, dr); lives(s); stack_(s);
  },
  'R12-016'() {
    const s = new S('R12-016', [{ command: ['Daredevil, Fearless Fighter'], battlefield: n(8, 'Mountain'), hand: ['Basilisk Collar'], library: ['Batterskull'] }, {}, {}], T8);
    const dd = cmd(s), co = inz(s, 'Basilisk Collar', 'hand'), bs = libTop(s); cast(s, co, 0, ['Mountain']); res(s, 'Collar resolved'); use(s, co, eq, 0, n(2, 'Mountain'), [Q(s, { t: [dd] })]); res(s, 'equip resolved'); ch(s, dd); att(s, [dd]); stack_(s); res(s, 'attack trigger resolved', [Q(s, { t: ['p2'] })]); lives(s); stack_(s); res(s, 'damage trigger resolved'); lives(s); stack_(s);
    attempt(s, 'casting Batterskull from exile in the declare attackers step', () => cast(s, bs, 0, n(5, 'Mountain'), [], {}, 'exile')); blk(s); dmg(s); stack_(s); next(s, 'main2'); offered(s, bs); costs(s, bs); cast(s, bs, 0, n(5, 'Mountain'), [], {}, 'exile'); lands(s); res(s, 'Batterskull resolved'); stack_(s); res(s, 'living weapon resolved'); others(s); lives(s);
  },
  'R12-021'() {
    const s = new S('R12-021', [{ battlefield: ['Professor Onyx', ...n(5, 'Swamp')], hand: ['Insatiable Avarice'], library: ['Sol Ring', ...n(7, 'Swamp')] }, {}], T8);
    trimLib(s, 0, 8); const o = bf(s, 'Professor Onyx'), sr = libTop(s), av = inz(s, 'Insatiable Avarice', 'hand'); loyal(s, o, 5); costs(s, av); cast(s, av, 0, n(5, 'Swamp'), [Q(s, { modes: [[0, 1]], t: ['p0'] })]); lands(s); stack_(s); res(s, 'magecraft resolved'); lives(s); stack_(s); res(s, 'Avarice resolved', [Q(s, { t: [sr] })]); lives(s); zone(s, 'hand'); cntHands(s); stack_(s);
    use(s, o, loy(1), 0, []); stack_(s); ch(s, o); res(s, 'Onyx +1 resolved', [[/[\s\S]/, (q) => { const c = (q.among ?? q.cards ?? []).slice(0, 1); return q.kind === 'dig' ? { top: c, away: q.cards.slice(1) } : q.kind === 'may' ? true : c; }, 0, true]]); ch(s, o); lives(s); zone(s, 'hand'); zone(s, 'graveyard'); cntHands(s);
  },
  'R12-026'() {
    const s = new S('R12-026', [{ battlefield: ['Ojer Pakpatiq, Deepest Epoch', 'Metallurgic Summonings', ...n(4, 'Swamp'), 'Island'], hand: ['Insatiable Avarice', "Tyrant's Scorn"], library: n(8, 'Swamp') }, { battlefield: ['Elvish Mystic', 'Lab Dragon'] }], T8);
    const av = inz(s, 'Insatiable Avarice', 'hand'), ts = inz(s, "Tyrant's Scorn", 'hand'), my = bf(s, 'Elvish Mystic', 1), dr = bf(s, 'Lab Dragon', 1); cast(s, av, 0, n(3, 'Swamp'), [Q(s, { modes: [[/draw/i]], t: ['p0'] })]); lands(s); stack_(s); every(s, 'resolved'); others(s); zone(s, 'graveyard');
    cast(s, ts, 0, ['Island', 'Swamp'], [Q(s, { modes: [/destroy/i], t: [my] })]); stack_(s); every(s, 'resolved'); others(s); zones(s, 'graveyard'); zone(s, 'exile'); goto_(s, 9, 'main1'); goto_(s, 10, 'upkeep'); stack_(s); res(s, 'rebound trigger resolved', [Q(s, { modes: [/return/i], t: [dr] })]); stack_(s); lands(s); every(s, 'resolved'); others(s); zones(s, 'graveyard'); zones(s, 'exile'); zone(s, 'hand', 1);
  },
  'R12-031'() {
    const s = new S('R12-031', [{ battlefield: ['Hullbreaker Horror', ...n(3, 'Island')], hand: ["Subcommander T'Pol"] }, { battlefield: ['Lab Dragon', ...n(6, 'Swamp')], hand: ['Wurmcoil Engine'] }], T8);
    their(s); const tp = inz(s, "Subcommander T'Pol", 'hand'), dr = bf(s, 'Lab Dragon', 1); cast(s, 'Wurmcoil Engine', 1, n(6, 'Swamp')); const w = onSt(s, 'Wurmcoil Engine'); cast(s, tp, 0, n(3, 'Island'), [Q(s, { modes: [/spell/i], t: [w] })]); stack_(s); res(s, "Horror's trigger resolved"); zone(s, 'hand', 1); zone(s, 'graveyard', 1); lands(s, 1); stack_(s);
    res(s, "T'Pol resolved", [Q(s, { modes: [/tap/i], t: [dr] })]); stack_(s); res(s, "T'Pol's trigger resolved"); ch(s, dr); goto_(s, 10, 'main1'); goto_(s, 11, 'upkeep'); ch(s, dr); goto_(s, 13, 'upkeep'); ch(s, dr);
  },
  'R12-036'() {
    const s = new S('R12-036', [{ battlefield: ["Umezawa's Jitte", 'Lab Bear', ...n(2, 'Swamp')] }, { battlefield: ['Lab Ox'] }], T8);
    const j = bf(s, "Umezawa's Jitte"), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox', 1); use(s, j, eq, 0, n(2, 'Swamp'), [Q(s, { t: [be] })]); res(s, 'equip resolved'); att(s, [be]); blk(s, [[ox, be]]); attempt(s, "Jitte's ability before damage", () => use(s, j, own, 0, [], [Q(s, { modes: [/\+2\/\+2/] })])); dmg(s); ch(s, j); stack_(s); res(s, "Jitte's trigger resolved"); ch(s, j);
    use(s, j, own, 0, [], [Q(s, { modes: [/-1\/-1/], t: [ox] })]); ch(s, j); stack_(s); res(s, 'resolved'); ch(s, ox); zones(s, 'graveyard'); use(s, j, own, 0, [], [Q(s, { modes: [/life/i] })]); ch(s, j); res(s, 'resolved'); lives(s); attempt(s, 'a third activation', () => use(s, j, own, 0, [], [Q(s, { modes: [/life/i] })]));
  },
  'R12-041'() {
    const s = new S('R12-041', [{ battlefield: ['Descent into Avernus', ...n(3, 'Mountain')], hand: ['Batterskull', 'Mountain'] }, { hand: ['Terminate'] }], T8);
    const bs = inz(s, 'Batterskull', 'hand'), mt = inz(s, 'Mountain', 'hand'), de = bf(s, 'Descent into Avernus'); turnOf(s, 0, 'upkeep'); stack_(s); res(s, 'Descent resolved'); ch(s, de); lives(s); boards(s); goto_(s, 8, 'main1'); costs(s, bs); cast(s, bs, 0, [...n(3, 'Mountain'), ...treas(s).slice(0, 2).map((i) => `${i}:R`)]); res(s, 'Batterskull resolved'); stack_(s); res(s, 'living weapon resolved'); others(s); const g = tk(s, 'Phyrexian Germ')[0];
    goto_(s, 9, 'main1'); const tr = treas(s, 1); cast(s, 'Terminate', 1, [`${tr[0]}:B`, `${tr[1]}:R`], [Q(s, { t: [g] }, 1)]); res(s, 'Terminate resolved'); boards(s); zones(s, 'graveyard'); goto_(s, 10, 'upkeep'); stack_(s); res(s, 'Descent resolved'); ch(s, de); lives(s); s.note(`Treasures: You ${treas(s).length}, Opp ${treas(s, 1).length}`);
    goto_(s, 10, 'main1'); landQ(s, mt); const t4 = treas(s); use(s, bs, says(/hand/i), 0, ['Mountain', 'Mountain', 'Mountain']); lands(s); res(s, 'return ability resolved'); zone(s, 'hand'); cast(s, bs, 0, ['Mountain', ...t4.map((i) => `${i}:R`)]); res(s, 'Batterskull resolved'); stack_(s); res(s, 'living weapon resolved'); lands(s); boards(s); lives(s);
  },
  'R12-046'() {
    const s = new S('R12-046', [{ battlefield: ['Ominous Seas', ...n(3, 'Swamp')], hand: ['Insatiable Avarice'], library: n(10, 'Swamp') }, {}], T8);
    const os = bf(s, 'Ominous Seas'), av = inz(s, 'Insatiable Avarice', 'hand'); counters(s, os, 'foreshadow', 4); turnOf(s, 0, 'draw'); stack_(s); res(s, 'trigger resolved'); ch(s, os); goto_(s, 8, 'main1'); cast(s, av, 0, n(3, 'Swamp'), [Q(s, { modes: [[/draw/i]], t: ['p0'] })]); lands(s); res(s, 'Avarice resolved'); lives(s); zone(s, 'graveyard'); ch(s, os); stack_(s); abs(s, os);
    res(s, 'first trigger resolved'); ch(s, os); res(s, 'second trigger resolved'); ch(s, os); stack_(s); attempt(s, 'removing eight counters with seven there', () => use(s, os, says(/foreshadow/), 0, [])); res(s, 'third trigger resolved'); ch(s, os); use(s, os, says(/foreshadow/), 0, []); ch(s, os); stack_(s); res(s, 'ability resolved'); others(s);
  },
  'R12-051'() {
    const s = new S('R12-051', [{ battlefield: ['Shambling Ghast', 'Waterfront District', 'Island', ...n(2, 'Swamp')] }, { battlefield: ['Elvish Mystic'] }, { battlefield: ['Lab Ox'] }], T8);
    their(s, 2); const gh = bf(s, 'Shambling Ghast'), wd = bf(s, 'Waterfront District'), ox = bf(s, 'Lab Ox', 2), my = bf(s, 'Elvish Mystic', 1); att(s, [ox], 0); blk(s, [[gh, ox]]); const was = s.t; s.note('runner: a look first at whom the other mode may target; the table is put back after it'); dmg(s, [Q(s, { modes: [/-1\/-1/], t: [my] })]); stack_(s); s.t = was; s.lastStack = ''; s.note('runner: put back');
    dmg(s, [Q(s, { modes: [/Treasure/i] })]); ch(s, ox); stack_(s); res(s, "Ghast's trigger resolved"); others(s); cntHands(s); const tr = treas(s)[0]; attempt(s, "the District's draw ability with the District itself as one of its mana sources and no Treasure", () => use(s, wd, other, 0, ['Island', 'Swamp:B', 'Swamp', wd]));
    use(s, wd, other, 0, ['Island', 'Swamp:B', 'Swamp', `${tr}:B`]); s.show('activated'); stack_(s); res(s, 'draw ability resolved'); cntHands(s); ch(s, ox); lives(s);
  },
  'R12-056'() {
    const RE = "U.S.S. Reliant, From Hell's Heart", s = new S('R12-056', [{ battlefield: n(4, 'Swamp'), hand: [RE], graveyard: ['Dreamshackle Geist', 'Hullbreaker Horror'] }, { battlefield: ['Lab Dragon', 'Swamp', 'Mountain'], hand: ['Terminate'] }], T8);
    const re = inz(s, RE, 'hand'), ge = inz(s, 'Dreamshackle Geist', 'graveyard'), dr = bf(s, 'Lab Dragon', 1); cast(s, re, 0, n(4, 'Swamp')); res(s, 'Reliant resolved', [Q(s, { t: [ge] })]); stack_(s); res(s, "Reliant's trigger resolved"); ch(s, ge); abs(s, re); use(s, re, other, 0, [], [Q(s, { t: [ge] })]); ch(s, ge); res(s, 'station resolved'); ch(s, re);
    next(s, 'beginning_of_combat', [Q(s, { modes: [/^Tap/i], t: [dr] })]); stack_(s); res(s, "Geist's trigger resolved"); ch(s, dr); goto_(s, 9, 'main1'); ch(s, dr); cast(s, 'Terminate', 1, ['Swamp', 'Mountain'], [Q(s, { t: [ge] }, 1)]); res(s, 'Terminate resolved'); zones(s, 'graveyard'); zones(s, 'exile');
  },
  'R12-061'() {
    const s = new S('R12-061', [{ battlefield: n(8, 'Mountain'), hand: ['Batterskull'] }, { battlefield: n(2, 'Mountain'), hand: ['Abrade'] }], T8);
    const bs = inz(s, 'Batterskull', 'hand'); cast(s, bs, 0, n(5, 'Mountain')); res(s, 'Batterskull resolved'); stack_(s); cast(s, 'Abrade', 1, n(2, 'Mountain'), [Q(s, { modes: [/artifact/i], t: [bs] }, 1)]); stack_(s); use(s, bs, says(/hand/i), 0, n(3, 'Mountain')); stack_(s); lands(s); res(s, 'return ability resolved'); zone(s, 'hand'); stack_(s); res(s, 'Abrade gone'); zones(s, 'graveyard'); stack_(s); res(s, 'living weapon resolved'); boards(s); zone(s, 'hand'); lands(s); zones(s, 'graveyard');
  },
  'R12-066'() {
    const s = new S('R12-066', [{ battlefield: ['The Vision', 'Island', ...n(2, 'Swamp')], hand: ['The Unicomplex', "Tyrant's Scorn", 'Sol Ring'], graveyard: ['Shambling Ghast'] }, { battlefield: ['Elvish Mystic'] }], T8);
    const v = bf(s, 'The Vision'), un = inz(s, 'The Unicomplex', 'hand'), gh = inz(s, 'Shambling Ghast', 'graveyard'), my = bf(s, 'Elvish Mystic', 1); landQ(s, un, [Q(s, { modes: [/graveyard/i], t: [gh] })]); ch(s, un); stack_(s); res(s, "Unicomplex's trigger resolved"); lib(s, 0, 2);
    cast(s, "Tyrant's Scorn", 0, ['Island', 'Swamp'], [Q(s, { modes: [/destroy/i, /Technopathy|draw/i], t: [my] })]); stack_(s); res(s, "Vision's trigger resolved"); zone(s, 'hand'); res(s, 'Scorn resolved'); zones(s, 'graveyard'); cast(s, gh, 0, ['The Unicomplex']); stack_(s); res(s, 'Ghast resolved'); cast(s, 'Sol Ring', 0, ['Swamp'], [Q(s, { modes: [/Solar|double/i] })]); stack_(s); res(s, "Vision's trigger resolved"); ch(s, v); res(s, 'Sol Ring resolved');
    att(s, [v]); blk(s); dmg(s); dmg(s); ch(s, v); lives(s);
  },
  'R12-071'() {
    const s = new S('R12-071', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['Furnace of Rath', ...n(5, 'Mountain')], hand: ['Blasphemous Act'] }, { battlefield: ['Worldspine Wurm', 'Lab Bear', 'Elvish Mystic'] }], T8);
    const dd = cmd(s), ba = inz(s, 'Blasphemous Act', 'hand'), wo = bf(s, 'Worldspine Wurm', 1); costs(s, ba); cast(s, ba, 0, n(5, 'Mountain')); lands(s); topOf(s); res(s, 'Act resolved', [Q(s, {}), Q(s, { order: [/shuffle/i, /create/i] }, 1)]); stack_(s); ch(s, dd); zones(s, 'graveyard'); every(s, 'next'); boards(s); ch(s, wo); zones(s, 'graveyard'); zone(s, 'command'); lives(s);
  },
  'R12-076'() {
    const s = new S('R12-076', [{ command: ['Seven of Nine'], battlefield: [...n(3, 'Island'), 'Arcane Signet'], hand: ['Mystic Sanctuary', 'Phantasmal Image'], graveyard: ['Counterspell'] }, { battlefield: ['Wall of Omens', 'Mountain'], hand: ['Lightning Bolt'] }], T8);
    const ms = inz(s, 'Mystic Sanctuary', 'hand'), im = inz(s, 'Phantasmal Image', 'hand'), cs = inz(s, 'Counterspell', 'graveyard'), wa = bf(s, 'Wall of Omens', 1), si = bf(s, 'Arcane Signet'); landQ(s, ms, [Q(s, { t: [cs] })]); ch(s, ms); stack_(s); res(s, "Sanctuary's trigger resolved", [Q(s, { t: [cs] })]); lib(s, 0, 2); attempt(s, 'the Signet for {R}', () => use(s, si, mana, 0, [], [], { color: 'R' })); attempt(s, 'the Signet with no colour said', () => use(s, si, mana, 0, []));
    cast(s, im, 0, ['Arcane Signet:U', 'Mystic Sanctuary']); lands(s); res(s, 'Image resolved', [Q(s, { t: [wa] })]); ch(s, im); stack_(s); res(s, 'copied trigger resolved'); cntHands(s); zone(s, 'hand'); goto_(s, 9, 'main1'); cast(s, 'Lightning Bolt', 1, ['Mountain'], [Q(s, { t: [im] }, 1)]); stack_(s); res(s, 'top resolved'); zones(s, 'graveyard'); res(s, 'next'); zones(s, 'graveyard'); ch(s, wa); zone(s, 'hand');
  },
  'R12-081'() {
    const s = new S('R12-081', [{ battlefield: n(2, 'Island'), hand: ['Phantasmal Image'] }, { battlefield: ['Wurmcoil Engine', 'Mountain'], hand: ['Lightning Bolt'] }], T8);
    const im = inz(s, 'Phantasmal Image', 'hand'), w = bf(s, 'Wurmcoil Engine', 1); counters(s, w, '+1/+1', 2, 1); ch(s, w); costs(s, im); cast(s, im, 0, n(2, 'Island')); lands(s); res(s, 'Image resolved', [Q(s, { t: [w] })]); ch(s, im); stack_(s); cast(s, 'Lightning Bolt', 1, ['Mountain'], [Q(s, { t: [im] }, 1)]); stack_(s); every(s, 'resolved'); boards(s); zones(s, 'graveyard');
  },
  'R12-086'() {
    const s = new S('R12-086', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['Furnace of Rath', 'Mountain'], hand: ['Mana Clash'] }, {}], T8);
    cmd(s); cast(s, 'Mana Clash', 0, ['Mountain'], [Q(s, { t: ['p1'] })]); res(s, 'Mana Clash resolved', [coins(s, 0, 'THH'), coins(s, 1, 'TTH'), Q(s, { t: ['p1'] }), Q(s, {}, 1)]); lives(s); stack_(s); every(s, "Daredevil's trigger resolved", Q(s, { t: ['p1'] })); lives(s);
  },
  'R12-091'() {
    const s = new S('R12-091', [{ battlefield: ["Subcommander T'Pol", ...n(2, 'Island')], hand: ['Phantasmal Image'] }, { battlefield: ['Lab Dragon'] }], T8);
    const tp = bf(s, "Subcommander T'Pol"), im = inz(s, 'Phantasmal Image', 'hand'), dr = bf(s, 'Lab Dragon', 1); cast(s, im, 0, n(2, 'Island')); res(s, 'Image resolved', [Q(s, { t: [tp, tp, dr], modes: [/tap/i] })]); ch(s, im); ch(s, tp); zones(s, 'graveyard'); stack_(s); res(s, 'enters trigger resolved'); ch(s, dr); goto_(s, 9, 'upkeep'); ch(s, dr);
  },
  'R12-096'() {
    const s = new S('R12-096', [{ command: ['Daredevil, Fearless Fighter'], battlefield: [...n(7, 'Mountain'), "Witch's Clinic"], hand: ['Dissection Tools'], library: ['Flame Rift', 'Solemn Simulacrum', 'Mizzium Mortars'] }, {}, {}], T8);
    const dd = cmd(s), dt = inz(s, 'Dissection Tools', 'hand'), fr = libTop(s), wc = bf(s, "Witch's Clinic"); cast(s, dt, 0, n(5, 'Mountain')); res(s, 'Tools resolved'); stack_(s); res(s, 'manifest dread resolved', [Q(s, { t: [fr] })]); ch(s, fr); ch(s, dt); zone(s, 'graveyard'); use(s, dt, eq, 0, [], [Q(s, { t: [dd, fr] })]); zone(s, 'graveyard'); ch(s, dt); stack_(s);
    res(s, 'equip resolved'); ch(s, dt); ch(s, dd); use(s, wc, own, 0, n(2, 'Mountain'), [Q(s, { t: [dd] })]); lands(s); res(s, 'Clinic resolved'); ch(s, dd); att(s, [dd], 2); stack_(s); res(s, 'attack trigger resolved', [Q(s, { t: ['p1'] })]); lives(s); zone(s, 'exile'); stack_(s); res(s, 'damage trigger resolved'); lives(s); blk(s); dmg(s); people(s); stack_(s);
  },
  'R12-101'() {
    const s = new S('R12-101', [{ battlefield: [...n(2, 'Island'), ...n(3, 'Swamp')], hand: ['Phantasmal Image', 'Sol Ring', 'Sign in Blood'] }, { battlefield: ['The Vision', 'Mountain'], hand: ['Lightning Bolt'] }], T8);
    const im = inz(s, 'Phantasmal Image', 'hand'), v = bf(s, 'The Vision', 1); counters(s, v, '+1/+1', 1, 1); cast(s, im, 0, n(2, 'Island')); res(s, 'Image resolved', [Q(s, { t: [v] })]); ch(s, im); ch(s, v); cast(s, 'Sol Ring', 0, ['Swamp'], [Q(s, { modes: [/Density|indestruct/i] })]); stack_(s); every(s, 'resolved'); ch(s, im); ch(s, v); cntHands(s);
    cast(s, 'Sign in Blood', 0, n(2, 'Swamp'), [Q(s, { modes: [/Technopathy|draw/i], t: ['p0'] })]); stack_(s); res(s, 'trigger resolved'); cntHands(s); res(s, 'Sign in Blood resolved'); cntHands(s); lives(s); s.note("runner: Opp's own The Vision triggers for Opp's Lightning Bolt too; the play names no mode for that, so the first is taken"); cast(s, 'Lightning Bolt', 1, ['Mountain'], [Q(s, { t: [im], modes: [/Solar|double/i] }, 1)]); stack_(s); every(s, 'resolved'); zones(s, 'graveyard'); ch(s, v);
  },
  'R12-106'() {
    const s = new S('R12-106', [{ battlefield: ['Lab Bear', 'Resurrection Orb', 'Basilisk Collar', 'Lab Ox', 'Dissection Tools', ...n(6, 'Mountain')] }, { battlefield: ['Titanoth Rex'] }], T8);
    const be = bf(s, 'Lab Bear'), or = bf(s, 'Resurrection Orb'), co = bf(s, 'Basilisk Collar'), ox = bf(s, 'Lab Ox'), dt = bf(s, 'Dissection Tools'), rex = bf(s, 'Titanoth Rex', 1); wear(s, or, be); wear(s, co, be); ch(s, be); use(s, dt, eq, 0, [], [Q(s, { t: [ox, be] })]); stack_(s); look(s, or, co, dt); zone(s, 'graveyard'); res(s, "Orb's trigger resolved"); stack_(s); res(s, 'equip resolved'); ch(s, ox);
    use(s, co, eq, 0, n(2, 'Mountain'), [Q(s, { t: [ox] })]); res(s, 'Collar on'); use(s, or, eq, 0, n(4, 'Mountain'), [Q(s, { t: [ox] })]); res(s, 'Orb on'); ch(s, ox); lands(s); att(s, [ox]); blk(s, [[rex, ox]]); dmg(s); zones(s, 'graveyard'); stack_(s); every(s, 'resolved'); next(s, 'end'); stack_(s); every(s, 'resolved'); others(s); zones(s, 'graveyard');
  },
  'R12-111'() {
    const s = new S('R12-111', [{ battlefield: ['Batterbone', ...n(8, 'Mountain')], hand: ['Dissection Tools', 'Return the Favor'], library: ['Solemn Simulacrum', 'Mountain', 'Char', 'Flame Rift'] }, {}], T8);
    const [bb, g] = germ(s, 'Batterbone'), dt = inz(s, 'Dissection Tools', 'hand'), rf = inz(s, 'Return the Favor', 'hand'), [so, , cr] = s.t.players[0].zones.library; ch(s, g); cast(s, dt, 0, n(5, 'Mountain')); res(s, 'Tools resolved'); stack_(s); costs(s, rf); cast(s, rf, 0, n(3, 'Mountain'), [Q(s, { modes: [[/copy/i]], t: [onSt(s, 'Dissection Tools')] })]); lands(s); res(s, 'Return the Favor resolved'); stack_(s);
    res(s, 'the copy resolved', [Q(s, { t: [so] })]); ch(s, so); ch(s, dt); zone(s, 'graveyard'); stack_(s); res(s, 'the original resolved', [Q(s, { t: [cr] })]); look(s, so, cr, dt); zone(s, 'graveyard'); cntHands(s); use(s, dt, eq, 0, [], [Q(s, { t: [g, so] })]); stack_(s); zone(s, 'graveyard'); res(s, 'equip resolved'); look(s, g, cr, dt, bb); cntHands(s); zone(s, 'graveyard'); attempt(s, 'turning Char face up', () => faceUp(s, cr, 0, []));
  },
  'R12-116'() {
    const s = new S('R12-116', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ["Butcher's Cleaver", 'Dissection Tools', 'Lab Elf', ...n(7, 'Mountain'), "Witch's Clinic"], hand: ['Stick, Fearless Mentor'], library: ['Mountain'] }, {}], T8);
    const dd = cmd(s), st = manifested(s, 'Stick, Fearless Mentor'), cl = bf(s, "Butcher's Cleaver"), dt = bf(s, 'Dissection Tools'), el = bf(s, 'Lab Elf'), wc = bf(s, "Witch's Clinic"); wear(s, cl, dd); wear(s, dt, st); look(s, dd, st); use(s, cl, eq, 0, n(3, 'Mountain'), [Q(s, { t: [st] })]); res(s, 'Cleaver moved'); look(s, dd, st);
    use(s, dt, eq, 0, [], [Q(s, { t: [dd, el] })]); res(s, 'Tools moved'); look(s, dd, st); use(s, wc, own, 0, n(2, 'Mountain'), [Q(s, { t: [dd] })]); res(s, 'Clinic resolved'); faceUp(s, st, 0, n(2, 'Mountain')); stack_(s); look(s, st, dd); lands(s); att(s, [dd, st]); stack_(s); every(s, 'attack trigger resolved', Q(s, { t: ['p1'] })); zone(s, 'exile'); lives(s); blk(s); dmg(s); dmg(s); look(s, dd, st);
  },
  'R12-121'() {
    const UH = 'Nyota Uhura, Communications', VI = 'Vision, Synthezoid Avenger', s = new S('R12-121', [{ battlefield: ['The Caretaker', VI, ...n(3, 'Island')], hand: [UH], library: n(8, 'Island') }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'], library: ['Forest', 'Island', "Night's Whisper"] }], T8);
    const uh = byHand(s, UH, 0, [[/number/i, num(1), 0], Q(s, { num: 1, opts: [/^1$/] })]); memo(s, uh); their(s, 1, 'beginning_of_combat'); const ca = bf(s, 'The Caretaker'), vi = bf(s, VI), dr = bf(s, 'Lab Dragon', 1); for (const i of [ca, uh, ...perms(s, 'Island')]) tapd(s, i); att(s, [dr], 0); blk(s, [[vi, dr]]); cntHands(s);
    cast(s, 'Lightning Bolt', 2, ['Mountain'], [Q(s, { t: [vi] }, 2), Q(s, { modes: [/phase/i], order: [/draw/i] })]); stack_(s); every(s, 'resolved'); phased(s); cntHands(s); zones(s, 'graveyard'); combat(s); dmg(s); lives(s); goto_(s, 9, 'end', [Q(s, { t: ['p2'] })]); stack_(s); res(s, "Caretaker's trigger resolved", [Q(s, {})]); zones(s, 'exile'); stack_(s); every(s, 'resolved'); cntHands(s); say2(s);
    goto_(s, 10, 'main1'); phased(s); goto_(s, 11, 'upkeep'); phased(s); ch(s, vi); stack_(s);
  },
  'R12-126'() {
    const s = new S('R12-126', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['Stick, Fearless Mentor', ...n(5, 'Mountain')], graveyard: ['Scavenged Brawler'], library: ['Pyrohemia', 'Lightning Bolt'] }, { battlefield: ['Lab Dragon'] }, {}], T8);
    const dd = cmd(s), st = bf(s, 'Stick, Fearless Mentor'), br = inz(s, 'Scavenged Brawler', 'graveyard'), dr = bf(s, 'Lab Dragon', 1), [py, lb] = s.t.players[0].zones.library; use(s, br, own, 0, n(5, 'Mountain'), [Q(s, { t: [dd] })]); zone(s, 'exile'); zone(s, 'graveyard'); res(s, 'Brawler resolved'); ch(s, dd); att(s, [[dd, 1], [st, 2]]); look(s, dd, st); stack_(s);
    res(s, 'attack trigger resolved', [Q(s, { t: ['p2'], order: [/damage/i] })]); lives(s); stack_(s); every(s, 'resolved', Q(s, { t: ['p2'] })); zone(s, 'exile'); offered(s, py); offered(s, lb); blk(s, [[dr, dd]]); const D = Q(s, { div: (l) => (/Dragon/.test(l) ? 5 : 2) }); dmg(s, [D]); dmg(s, [D]); ch(s, dd); people(s); zones(s, 'graveyard'); goto_(s, 9, 'upkeep'); offered(s, py); offered(s, lb);
  },
  'R12-131'() {
    const s = new S('R12-131', [{ battlefield: ['Ojer Pakpatiq, Deepest Epoch', 'Shambling Ghast'] }, { battlefield: ['Wurmcoil Engine'] }], T8);
    their(s); const oj = bf(s, 'Ojer Pakpatiq, Deepest Epoch'), gh = bf(s, 'Shambling Ghast'), w = bf(s, 'Wurmcoil Engine', 1); att(s, [w], 0); blk(s, [[oj, w], [gh, w]]); dmg(s, [Q(s, { div: (l) => (/Ojer/.test(l) ? 4 : 2) }, 1), Q(s, { modes: [/-1\/-1/], t: [w], order: [/Ojer/] })]); ch(s, w); stack_(s); res(s, 'top resolved', [Q(s, {}, 1)]); ch(s, w); stack_(s); lives(s); every(s, 'next resolved'); look(s, oj); boards(s); zones(s, 'graveyard');
    goto_(s, 10, 'main1'); ch(s, oj); use(s, oj, mana, 0, []); float(s); stack_(s); ch(s, oj); abs(s, oj); s.note('runner: untapped by set-up for the next try only'); const was = s.t; tapd(s, oj, false); attempt(s, "the Temple's transform ability (its mana paid by hand)", () => s.use(oj, list(s, oj).findIndex(own), 0, { pay: 'self' })); s.t = was;
  },
  'R12-136'() {
    const s = new S('R12-136', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['Platinum Angel', ...n(3, 'Mountain')], hand: ['Lab Rite'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Dragon'] }, {}], T8);
    life(s, 0, 4); const pa = bf(s, 'Platinum Angel'), d1 = bf(s, 'Lab Dragon', 1), d2 = bf(s, 'Lab Dragon', 2); their(s); att(s, [d1], 0); blk(s); dmg(s); lost(s); who(s); goto_(s, 10, 'main1'); lives(s); att(s, [d2], 0); blk(s, [[pa, d2]]); dmg(s); lost(s); s.note(`cards of You left on the table: ${Object.entries(s.t.players[0].zones).map(([z, l]) => `${z} ${l.length}`).join(', ')}`); ch(s, d2); who(s); next(s, 'main2'); who(s); lost(s); goto_(s, 11, 'main1');
  },
  'R12-141'() {
    const s = new S('R12-141', [{ battlefield: ['Silent Hallcreeper', 'Lab Dragon', 'Island', 'Swamp'], hand: ['Theorix Charm'] }, { battlefield: n(2, 'Mountain'), hand: ['Lightning Bolt'] }], T8);
    const sh = bf(s, 'Silent Hallcreeper'), dr = bf(s, 'Lab Dragon'); att(s, [sh]); blk(s); dmg(s, [Q(s, { modes: [/counters/i] })]); stack_(s); cast(s, 'Lightning Bolt', 1, ['Mountain'], [Q(s, { t: [sh] }, 1)]); cast(s, 'Theorix Charm', 0, ['Island', 'Swamp'], [Q(s, { modes: [/counter/i], t: [onSt(s, 'Lightning Bolt')] })]); stack_(s); lands(s, 1); res(s, 'Charm resolved', [Q(s, {}, 1)]); zones(s, 'graveyard'); stack_(s); every(s, 'resolved'); ch(s, sh);
    goto_(s, 9, 'main1'); goto_(s, 10, 'main1'); att(s, [sh]); blk(s); dmg(s, [Q(s, { modes: [/copy/i], t: [dr] })]); stack_(s); every(s, 'resolved'); ch(s, sh); abs(s, sh); goto_(s, 11, 'upkeep'); ch(s, sh);
  },
  'R12-146'() {
    const GR = 'Graviton, Fundamental Force', EG = 'Elim Garak, Simple Tailor', s = new S('R12-146', [{ battlefield: ['Geist of Saint Thalia', GR, EG, 'Swamp'], hand: ["Night's Whisper"], library: n(6, 'Island') }, { battlefield: ['Lab Ox'] }], T8);
    turnOf(s, 0, 'main1'); const ge = bf(s, 'Geist of Saint Thalia'), gr = bf(s, GR), eg = bf(s, EG), ox = bf(s, 'Lab Ox', 1), nw = inz(s, "Night's Whisper", 'hand'); costs(s, nw); cast(s, nw, 0, ['Swamp']); lands(s); stack_(s); res(s, "Night's Whisper resolved", [Q(s, { modes: [/flying/i], t: [gr] })]); lives(s); cntHands(s); stack_(s); every(s, 'resolved'); look(s, gr, eg, ge);
    att(s, [gr, eg, ge]); stack_(s); for (const x of [gr, eg, ge]) tryBlk(s, `Lab Ox blocks ${s.name(x)}`, [[ox, x]]); blk(s); dmg(s);
  },
  'R12-151'() {
    const s = new S('R12-151', [{ battlefield: ['Wurmcoil Engine', 'Lab Ox', "Sorrow's Path", 'Mountain'], hand: ['Red Elemental Blast'] }, { battlefield: ['Torrential Gearhulk', 'Lab Bear', 'Island'], hand: ['Slip Out the Back'] }], T8);
    const w = bf(s, 'Wurmcoil Engine'), ox = bf(s, 'Lab Ox'), sp = bf(s, "Sorrow's Path"), g = bf(s, 'Torrential Gearhulk', 1), be = bf(s, 'Lab Bear', 1); att(s, [w, ox]); blk(s, [[g, ox], [be, w]]); use(s, sp, other, 0, [], [Q(s, { t: [g, be] })]); stack_(s); res(s, "the land's trigger resolved"); lives(s); look(s, w, ox); stack_(s);
    cast(s, 'Slip Out the Back', 1, ['Island'], [Q(s, { t: [g] }, 1)]); cast(s, 'Red Elemental Blast', 0, ['Mountain'], [Q(s, { modes: [/counter/i], t: [onSt(s, 'Slip Out the Back')] })]); stack_(s); res(s, 'Blast resolved'); ch(s, g); stack_(s); res(s, "the land's ability resolved"); combat(s); dmg(s, [Q(s, {}, 0)]); stack_(s); every(s, 'resolved'); boards(s); lives(s); zones(s, 'graveyard');
  },
  'R12-156'() {
    const s = new S('R12-156', [{ battlefield: ['Lab Ox', 'Swamp'], hand: ['Romulus', "Professor's Warning"] }, { battlefield: ['Swamp', 'Mountain'], hand: ['Terminate'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }, {}], T8);
    const ro = inz(s, 'Romulus', 'hand'), ox = bf(s, 'Lab Ox'), pw = inz(s, "Professor's Warning", 'hand'); landQ(s, ro); ch(s, ro); stack_(s); cast(s, 'Terminate', 1, ['Swamp', 'Mountain'], [Q(s, { t: [ox] }, 1)]); cast(s, 'Lightning Bolt', 2, ['Mountain'], [Q(s, { t: [ox] }, 2)]); prio(s, 0); attempt(s, "Professor's Warning paid with Romulus", () => cast(s, pw, 0, [`${ro}:B`], [Q(s, { modes: [/indestruct/i], t: [ox] })]));
    cast(s, pw, 0, ['Swamp'], [Q(s, { modes: [/indestruct/i], t: [ox] })]); stack_(s); res(s, 'Warning resolved'); ch(s, ox); res(s, 'Bolt resolved'); ch(s, ox); res(s, 'Terminate resolved'); ch(s, ox); zones(s, 'graveyard'); stack_(s); res(s, "Romulus's trigger resolved"); lives(s); goto_(s, 9, 'upkeep'); ch(s, ox);
  },
  'R12-161'() {
    const s = new S('R12-161', [{ battlefield: n(8, 'Island'), hand: ["Subcommander T'Pol", 'Aetherspouts'] }, { battlefield: ['Etali, Primal Storm', 'Lab Dragon', 'Lab Ox'] }, {}, {}], T8);
    their(s, 1, 'main1'); const et = bf(s, 'Etali, Primal Storm', 1), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1), tp = inz(s, "Subcommander T'Pol", 'hand'); att(s, [[et, 0], [dr, 0], [ox, 2]]); stack_(s); const tr = onSt(s, 'Etali, Primal Storm'); cast(s, tp, 0, n(3, 'Island')); res(s, "T'Pol resolved", [Q(s, { modes: [/counter/i], t: [tr] })]); stack_(s); res(s, "T'Pol's trigger resolved"); stack_(s); zones(s, 'exile'); cntHands(s); combat(s);
    cast(s, 'Aetherspouts', 0, n(5, 'Island')); lands(s); const top = [et, ox], ask1 = [/[\s\S]/, (q) => { if (q.kind === 'order_library') return { top: top.filter((i) => q.cards.includes(i)), away: q.cards.filter((i) => !top.includes(i)) }; if (q.kind === 'order_items') { s.note(`runner: an order is asked: ${q.items.map((i) => i.label).join(' | ')}`); return [...q.items].sort((a, b) => (/Etali/.test(b.label) ? 1 : 0) - (/Etali/.test(a.label) ? 1 : 0)).map((i) => i.id); } if (q.options) { const dragon = /Lab Dragon/.test(q.text); return Math.max(0, q.options.findIndex((o) => (dragon ? /bottom/i : /top/i).test(o))); } if (q.kind === 'may') return !/Lab Dragon/.test(q.text); const l = q.among ?? []; return /bottom/i.test(q.text) && !/top/i.test(q.text) ? l.filter((i) => i === dr) : top.filter((i) => l.includes(i)); }, 1, true];
    res(s, 'Aetherspouts resolved', [ask1]); lib(s, 1, 3); zones(s, 'graveyard'); ch(s, tp); lands(s); combat(s); next(s, 'main2'); lives(s);
  },
  'R12-166'() {
    const VI = 'Vision, Synthezoid Avenger', s = new S('R12-166', [{ battlefield: [VI, ...n(4, 'Island'), 'Swamp'], hand: ["Subcommander T'Pol", 'Drown in the Loch'] }, { battlefield: n(8, 'Swamp'), hand: ['Solemn Simulacrum', 'Damnation'], graveyard: n(4, 'Lab Rite') }], T8);
    their(s); const vi = bf(s, VI), P = Q(s, { modes: [/counter on/i] }); cast(s, 'Solemn Simulacrum', 1, n(4, 'Swamp')); stack_(s); res(s, 'Solemn resolved'); stack_(s); const tr = onSt(s, 'Solemn Simulacrum'); cast(s, "Subcommander T'Pol", 0, n(3, 'Island'), [P]); stack_(s); res(s, "Vision's trigger resolved"); ch(s, vi); res(s, "T'Pol resolved", [Q(s, { modes: [/counter target/i], t: [tr] })]); stack_(s); res(s, "T'Pol's trigger resolved"); lands(s, 1); stack_(s);
    cast(s, 'Damnation', 1, n(4, 'Swamp')); stack_(s); cast(s, 'Drown in the Loch', 0, ['Island', 'Swamp'], [Q(s, { modes: [/Counter target spell/i, /counter on/i], t: [onSt(s, 'Damnation')] })]); stack_(s); every(s, 'resolved'); ch(s, vi); boards(s); zones(s, 'graveyard');
  },
  'R12-171'() {
    const s = new S('R12-171', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['Lab Ox', 'Combustible Gearhulk', "Sorrow's Path"], hand: ['Deflecting Swat'] }, { battlefield: ['Lab Dragon', 'Lab Bear', 'Soul Conduit', ...n(6, 'Island')] }, {}, {}], T8);
    const dd = cmd(s); life(s, 0, 36); life(s, 1, 10); life(s, 3, 25); const ox = bf(s, 'Lab Ox'), cg = bf(s, 'Combustible Gearhulk'), sp = bf(s, "Sorrow's Path"), sw = inz(s, 'Deflecting Swat', 'hand'), dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 1), so = bf(s, 'Soul Conduit', 1); att(s, [ox, cg]); blk(s, [[dr, ox], [be, cg]]); use(s, sp, other, 0, [], [Q(s, { t: [dr, be] })]); stack_(s);
    use(s, so, other, 1, n(6, 'Island'), [Q(s, { t: ['p0', 'p1'] }, 1)]); stack_(s); prio(s, 0); costs(s, sw); cast(s, sw, 0, [], [Q(s, { t: [onSt(s, 'Soul Conduit')] })], otherWay(s, sw)); stack_(s); res(s, 'Swat resolved', [Q(s, { t: ['p0', 'p2'] })]); stack_(s); topOf(s); res(s, 'Soul Conduit resolved'); lives(s); stack_(s); res(s, "the land's trigger resolved", [Q(s, { t: ['p1'] })]); lives(s); look(s, ox, cg, dd); stack_(s);
    res(s, "Daredevil's trigger resolved", [Q(s, { t: ['p1'] })]); lives(s); stack_(s); res(s, "the land's ability resolved"); combat(s); dmg(s); look(s, cg, dr); dmg(s); look(s, ox, be, dd); lives(s); zones(s, 'graveyard'); stack_(s);
  },
  'R12-176'() {
    const s = new S('R12-176', [{ battlefield: ['Heartless Hidetsugu'], library: n(6, 'Mountain') }, { battlefield: n(3, 'Mountain'), hand: ['Chaos Warp'] }], T8);
    trimLib(s, 0, 6); life(s, 1, 31); const hh = bf(s, 'Heartless Hidetsugu'); use(s, hh, other, 0, []); ch(s, hh); cast(s, 'Chaos Warp', 1, n(3, 'Mountain'), [Q(s, { t: [hh] }, 1)]); stack_(s); shuffleTo(s, () => s.t.players[0].zones.battlefield.some((i) => s.name(i) === 'Mountain'), () => res(s, 'Chaos Warp resolved')); lands(s); drops(s); lib(s); ch(s, hh); stack_(s); lives(s); res(s, "Hidetsugu's ability resolved"); lives(s);
  },
  'R12-181'() {
    const s = new S('R12-181', [{ battlefield: ['Elim Garak, Simple Tailor', ...n(3, 'Island'), ...n(3, 'Swamp')], hand: ['Phenomenon Investigators', "Tyrant's Scorn"] }, { battlefield: ['Elvish Mystic', ...n(4, 'Swamp')], hand: ['Damnation'] }], T8);
    const ph = inz(s, 'Phenomenon Investigators', 'hand'), my = bf(s, 'Elvish Mystic', 1); cast(s, ph, 0, [...n(2, 'Island'), ...n(2, 'Swamp')]); res(s, 'Investigators resolved', [Q(s, { modes: [/Believe/i], opts: [/Believe/i] })]); ch(s, ph); lives(s); stack_(s); cast(s, "Tyrant's Scorn", 0, ['Island', 'Swamp'], [Q(s, { modes: [/destroy/i], t: [my] })]); stack_(s); every(s, 'resolved');
    next(s, 'end'); stack_(s); goto_(s, 9, 'main1'); cast(s, 'Damnation', 1, n(4, 'Swamp')); res(s, 'Damnation resolved', [Q(s, {})]); stack_(s); every(s, 'resolved'); boards(s); zones(s, 'graveyard'); lives(s);
  },
  'R12-186'() {
    const s = new S('R12-186', [{ battlefield: ['Chrome Host Seedshark', ...n(8, 'Island')], hand: ['Sublime Epiphany', 'Sol Ring'] }, { battlefield: n(6, 'Swamp'), hand: ['Wurmcoil Engine'] }], T8);
    their(s); const kr = oldToken(s, 'Kraken', ['U'], 8, 8, 1), sh = bf(s, 'Chrome Host Seedshark'); cast(s, 'Wurmcoil Engine', 1, n(6, 'Swamp')); const w = onSt(s, 'Wurmcoil Engine'); cntHands(s); cast(s, 'Sublime Epiphany', 0, n(6, 'Island'), [Q(s, { modes: [[/Counter target spell/i, /Return target/i, /copy of target/i, /draws a card/i]], t: [w, kr, sh, 'p0'] })]); lands(s); stack_(s);
    res(s, "Seedshark's trigger resolved"); others(s); stack_(s); res(s, 'Epiphany resolved'); boards(s); zones(s, 'graveyard'); zone(s, 'hand', 1); cntHands(s); stack_(s); const inc = tk(s, 'Incubator')[0] ?? mineAll(s).find((i) => /Incubator/.test(s.name(i))); abs(s, inc); use(s, inc, other, 0, n(2, 'Island')); res(s, 'transformed'); ch(s, inc); goto_(s, 10, 'main1'); cast(s, 'Sol Ring', 0, ['Island']); stack_(s); every(s, 'resolved'); others(s);
  },
  'R12-191'() {
    const s = new S('R12-191', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['Stick, Fearless Mentor', 'Descent into Avernus'], library: ['Flame Rift'] }, {}, {}], T8);
    cmd(s); const de = bf(s, 'Descent into Avernus'), fr = libTop(s); turnOf(s, 0, 'upkeep'); stack_(s); res(s, 'Descent resolved', [Q(s, { t: ['p2'], order: [/exile the top/i] })]); ch(s, de); lives(s); boards(s); stack_(s); every(s, 'resolved', Q(s, { t: ['p2'] })); zone(s, 'exile'); offered(s, fr); const tr = treas(s); attempt(s, 'Flame Rift in the upkeep', () => cast(s, fr, 0, tr.map((i) => `${i}:R`), [], {}, 'exile')); goto_(s, 8, 'main1'); costs(s, fr);
    cast(s, fr, 0, treas(s).map((i) => `${i}:R`), [], {}, 'exile'); stack_(s); res(s, 'Flame Rift resolved', [Q(s, { t: ['p1'] })]); lives(s); stack_(s); every(s, 'resolved', Q(s, { t: ['p1'] })); lives(s); s.note(`Treasures: ${[0, 1, 2].map((k) => `${nm(s, k)} ${treas(s, k).length}`).join(', ')}`); zones(s, 'graveyard');
  },
  'R12-196'() {
    const s = new S('R12-196', [{ command: ['Daredevil, Fearless Fighter'], battlefield: [...n(6, 'Mountain'), 'Lab Dragon', 'Lab Bear'], hand: ['Wheel of Misfortune', ...n(2, 'Mountain')], library: ['Acidic Soil', "Chandra's Ignition", ...n(8, 'Mountain')] }, { battlefield: [...n(4, 'Swamp'), 'Lab Ox'], hand: n(3, 'Lab Relic') }, { battlefield: [...n(7, 'Forest'), 'Lab Dragon'], hand: n(4, 'Lab Relic') }], T8);
    const dr = bf(s, 'Lab Dragon'), d2 = bf(s, 'Lab Dragon', 2); cast(s, 'Wheel of Misfortune', 0, n(3, 'Mountain')); res(s, 'Wheel resolved', [Q(s, { num: 5 }), Q(s, { num: 3 }, 1), Q(s, { num: 0 }, 2)]); lives(s); cntHands(s); zones(s, 'hand'); zones(s, 'graveyard'); cast(s, 'Acidic Soil', 0, n(3, 'Mountain')); res(s, 'Soil resolved'); lives(s);
    goto_(s, 9, 'main1'); goto_(s, 10, 'main1'); goto_(s, 11, 'main1'); cntHands(s); cast(s, "Chandra's Ignition", 0, n(5, 'Mountain'), [Q(s, { t: [dr] })]); res(s, 'Ignition resolved'); lives(s); look(s, dr, d2); boards(s); zones(s, 'graveyard');
  },
  'R12-201'() {
    const s = new S('R12-201', [{ battlefield: ['Professor Onyx', "Bender's Waterskin"], hand: ['Shambling Ghast', "Professor's Warning"] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }, { battlefield: ['Lab Ox', 'Lab Ox', 'Elvish Mystic'] }, {}], T8);
    const o = bf(s, 'Professor Onyx'), wk = bf(s, "Bender's Waterskin"), gh = inz(s, 'Shambling Ghast', 'hand'), be = bf(s, 'Lab Bear', 1), [o1] = perms(s, 'Lab Ox', 2), my = bf(s, 'Elvish Mystic', 2), dr = bf(s, 'Lab Dragon', 1); loyal(s, o, 5); cast(s, gh, 0, [`${wk}:B`]); stack_(s); ch(s, wk); res(s, 'Ghast resolved'); use(s, o, loy(-3), 0, []); ch(s, o); res(s, 'Onyx -3 resolved', [Q(s, { t: [dr] }, 1), Q(s, { t: [o1] }, 2), Q(s, {}, 3)]); boards(s); zones(s, 'graveyard'); lives(s);
    goto_(s, 9, 'upkeep'); ch(s, wk); goto_(s, 9, 'main1'); next(s, 'beginning_of_combat'); down(s); up(s, [1]); s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [{ iid: be, defender: 0, planeswalker: o }] }, 'attacks Professor Onyx with Lab Bear'); s.replies(); up(s); combat(s); blk(s, [[gh, be]]); cast(s, "Professor's Warning", 0, [`${wk}:B`], [Q(s, { modes: [/counter/i], t: [gh] })]); stack_(s); every(s, 'resolved'); ch(s, gh); ch(s, wk);
    dmg(s, [Q(s, { modes: [/-1\/-1/], t: [my] })]); ch(s, o); stack_(s); every(s, 'resolved'); zones(s, 'graveyard'); goto_(s, 10, 'upkeep'); ch(s, wk); lives(s);
  },
  'R12-206'() {
    const s = new S('R12-206', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['Pyrohemia', ...n(5, 'Mountain')], hand: ['Untimely Malfunction'] }, {}, { battlefield: ['Wurmcoil Engine'] }, { battlefield: ['Lab Bear'] }], T8);
    const py = bf(s, 'Pyrohemia'), w = bf(s, 'Wurmcoil Engine', 2); cast(s, 'Untimely Malfunction', 0, n(2, 'Mountain'), [Q(s, { modes: [/artifact/i], t: [w] })]); every(s, 'resolved'); boards(s); for (let k = 1; k <= 3; k++) { use(s, py, own, 0, ['Mountain']); res(s, `Pyrohemia ${k} resolved`); lives(s); boards(s); } lands(s); next(s, 'end'); stack_(s); res(s, 'end step trigger resolved'); zone(s, 'graveyard'); boards(s); lives(s);
  },
  'R12-211'() {
    const s = new S('R12-211', [{ battlefield: ['Hullbreaker Horror', ...n(4, 'Island')], hand: ['Mystic Sanctuary', 'Frantic Search', 'Swamp'], graveyard: ['Counterspell'], library: ['Swamp', ...n(4, 'Lab Relic')] }, { battlefield: ['Lab Dragon', 'Lab Relic', ...n(6, 'Swamp')], hand: ['Wurmcoil Engine'] }], T8);
    const ms = inz(s, 'Mystic Sanctuary', 'hand'), cs = inz(s, 'Counterspell', 'graveyard'), sw1 = inz(s, 'Swamp', 'hand'), sw2 = libTop(s), dr = bf(s, 'Lab Dragon', 1), lr = bf(s, 'Lab Relic', 1); landQ(s, ms, [Q(s, { t: [cs] })]); ch(s, ms); stack_(s); res(s, "Sanctuary's trigger resolved", [Q(s, { t: [cs] })]); lib(s, 0, 3); const is = perms(s, 'Island').slice(0, 3);
    cast(s, 'Frantic Search', 0, is, [Q(s, { modes: [/permanent/i], t: [dr] })]); lands(s); stack_(s); res(s, "Horror's trigger resolved"); zone(s, 'hand', 1); res(s, 'Search resolved', [Q(s, { t: [sw1, sw2, ...is] })]); lands(s); zone(s, 'hand'); zone(s, 'graveyard'); goto_(s, 9, 'main1'); cast(s, 'Wurmcoil Engine', 1, n(6, 'Swamp')); cast(s, cs, 0, n(2, 'Island'), [Q(s, { modes: [/permanent/i], t: [onSt(s, 'Wurmcoil Engine'), lr] })]); stack_(s); every(s, 'resolved'); zones(s, 'graveyard'); zone(s, 'hand', 1); lands(s);
  },
  'R12-216'() {
    const s = new S('R12-216', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['Batterbone', "Butcher's Cleaver", ...n(7, 'Mountain')], hand: ['Return the Favor'] }, { battlefield: ['Lab Ox', 'Mountain'], hand: ['Lightning Bolt'] }], T8);
    const dd = cmd(s), [bb, g] = germ(s, 'Batterbone'), cl = bf(s, "Butcher's Cleaver"), ox = bf(s, 'Lab Ox', 1), rf = inz(s, 'Return the Favor', 'hand'); wear(s, cl, dd); look(s, dd, g); use(s, cl, eq, 0, n(3, 'Mountain'), [Q(s, { t: [g] })]); res(s, 'Cleaver moved'); look(s, dd, g, cl); cast(s, 'Lightning Bolt', 1, ['Mountain'], [Q(s, { t: [g] }, 1)]); const lb = onSt(s, 'Lightning Bolt');
    cast(s, rf, 0, n(4, 'Mountain'), [Q(s, { modes: [[0, 1]], t: [lb, lb] })]); lands(s); stack_(s); res(s, 'Return the Favor resolved', [Q(s, { t: [ox, 'p1'] })]); stack_(s); topOf(s); res(s, 'the copy resolved'); ch(s, ox); lives(s); res(s, 'the original resolved'); lives(s); ch(s, g); zones(s, 'graveyard'); att(s, [g]); blk(s); dmg(s); ch(s, g);
  },
});
