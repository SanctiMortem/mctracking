// @ts-nocheck
/** Audit round 9, chunk 1: transcripts of the described plays. `npx tsx <this file> R9-001 …` plays some, without ids all. */
import { Stage, play, STOCK, n, bf, perms, seenBy, topSeen, offered } from '../runnerKit';
import { STEPS } from '@/game/types';
import { altCosts } from '../../../engine/altCosts';
import { withGrantedAbilities } from '../../../engine/statics';
import { predefinedTokenDef } from '../../../engine/tokens';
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

play({
  'R9-001'() {
    const s = new S('R9-001', [{ battlefield: n(6, 'Island'), hand: ['Geist of Saint Thalia', 'Midnight Clock', 'Counterspell'] }, { battlefield: n(2, 'Mountain'), hand: ['Mind Stone'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }, {}], T8);
    const ge = inz(s, 'Geist of Saint Thalia', 'hand'), mc = inz(s, 'Midnight Clock', 'hand'), cs = inz(s, 'Counterspell', 'hand'), ms = inz(s, 'Mind Stone', 'hand', 1); costs(s, ge); cast(s, ge, 0, n(2, 'Island')); lands(s); res(s, 'Geist resolved'); ch(s, ge); costs(s, mc); cast(s, mc, 0, n(2, 'Island')); lands(s); res(s, 'Clock resolved'); ch(s, mc); costs(s, cs);
    cast(s, 'Lightning Bolt', 2, ['Mountain'], [Q(s, { t: [ge] }, 2)]); cast(s, cs, 0, n(2, 'Island'), [Q(s, { t: [onSt(s, 'Lightning Bolt')] })]); s.show('Counterspell cast'); lands(s); res(s, 'Counterspell resolved'); zones(s, 'graveyard'); ch(s, ge); stack_(s);
    goto_(s, 9, 'upkeep'); stack_(s); res(s, 'upkeep trigger resolved'); ch(s, mc); goto_(s, 9, 'main1'); costs(s, ms, 1); cast(s, ms, 1, n(2, 'Mountain')); lands(s, 1); res(s, 'Mind Stone resolved'); ch(s, ms); ch(s, mc);
  },
  'R9-006'() {
    const MJ = 'Mjölnir, Hammer of Thor', s = new S('R9-006', [{ battlefield: ['Stick, Fearless Mentor', ...n(5, 'Mountain'), 'Barbarian Ring'], hand: [MJ], library: ['Lightning Bolt'] }, { battlefield: ['Lab Ox'] }], T8);
    const st = bf(s, 'Stick, Fearless Mentor'), mj = inz(s, MJ, 'hand'), lb = libTop(s), ox = bf(s, 'Lab Ox', 1); costs(s, mj); cast(s, mj, 0, [...n(3, 'Mountain'), 'Barbarian Ring:R']); s.show('Mjölnir cast'); lives(s); lands(s); stack_(s); res(s, "Stick's trigger resolved"); zone(s, 'exile'); offered(s, lb); stack_(s); res(s, 'Mjölnir resolved', [Q(s, { t: [ox] })]); stack_(s); res(s, "Mjölnir's trigger resolved"); zones(s, 'graveyard');
    abs(s, mj); use(s, mj, eq, 0, ['Mountain'], [Q(s, { t: [st] })]); lands(s); res(s, 'equip resolved'); ch(s, st); ch(s, mj); costs(s, lb); cast(s, lb, 0, ['Mountain'], [Q(s, { t: ['p1'] })], {}, 'exile'); lands(s); res(s, 'Bolt resolved'); lives(s); zones(s, 'graveyard'); att(s, [st]); blk(s); dmg(s); people(s);
  },
  'R9-011'() {
    const s = new S('R9-011', [{ battlefield: ['Island'], hand: ['Mystic Remora'], library: n(6, 'Lab Relic') }, { battlefield: n(7, 'Mountain'), hand: ['Spear Spewer', 'Mind Stone', 'Lightning Bolt'] }], T8);
    const mr = inz(s, 'Mystic Remora', 'hand'); costs(s, mr); cast(s, mr, 0, ['Island']); lands(s); res(s, 'Remora resolved'); goto_(s, 9, 'main1'); cast(s, 'Spear Spewer', 1, ['Mountain']); s.show('Spear Spewer cast'); res(s, 'Spear Spewer resolved'); stack_(s); cntHands(s);
    cast(s, 'Mind Stone', 1, n(2, 'Mountain')); stack_(s); res(s, "Remora's trigger resolved", [Q(s, { pay: false, may: false }, 1), Q(s, { may: true }, 0)]); cntHands(s); stack_(s); res(s, 'Mind Stone resolved'); cast(s, 'Lightning Bolt', 1, ['Mountain'], [Q(s, { t: ['p0'] }, 1)]); stack_(s); lands(s, 1); res(s, "Remora's trigger resolved", [Q(s, { pay: [...n(3, 'Mountain'), 'Mind Stone'] }, 1), Q(s, {}, 0)]); lands(s, 1); cntHands(s); res(s, 'Bolt resolved'); lives(s);
    goto_(s, 10, 'upkeep'); stack_(s); ch(s, mr); lands(s); res(s, 'cumulative upkeep resolved', [Q(s, { pay: ['Island'] })]); ch(s, mr); lands(s); goto_(s, 12, 'upkeep'); stack_(s); ch(s, mr); lands(s); res(s, 'second cumulative upkeep resolved', [Q(s, { pay: ['Island'] })]); ch(s, mr); lands(s); zone(s, 'graveyard');
  },
  'R9-016'() {
    const s = new S('R9-016', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['Spear Spewer', ...n(8, 'Mountain')], hand: ['Char'] }, {}], T8);
    const dd = casts(s, 1), sp = bf(s, 'Spear Spewer'); costs(s, dd); cast(s, dd, 0, n(5, 'Mountain'), [], {}, 'command'); lands(s); res(s, 'Daredevil resolved'); ch(s, dd); cast(s, 'Char', 0, n(3, 'Mountain'), [Q(s, { t: ['p1'] })]); lands(s); who(s); use(s, sp, other, 0, []); stack_(s);
    res(s, 'Spear Spewer resolved', [Q(s, { t: ['p1'] })]); lives(s); stack_(s); res(s, "Daredevil's trigger resolved"); lives(s); stack_(s); res(s, 'Char resolved', [Q(s, { t: ['p1'] })]); lives(s); stack_(s); res(s, "Daredevil's second trigger resolved"); people(s); stack_(s);
  },
  'R9-021'() {
    const s = new S('R9-021', [{ battlefield: ['Geist of Saint Thalia', ...n(7, 'Island')], hand: ['Torrential Gearhulk', 'Negate'], graveyard: ['Amazing Acrobatics'] }, { battlefield: ['Lab Ox', ...n(8, 'Mountain')], hand: ['Soul Conduit', 'Mind Stone'] }], T8);
    turnOf(s, 1, 'main1'); const tg_ = inz(s, 'Torrential Gearhulk', 'hand'), ng = inz(s, 'Negate', 'hand'), aa = inz(s, 'Amazing Acrobatics', 'graveyard'), ox = bf(s, 'Lab Ox', 1); cast(s, 'Soul Conduit', 1, n(6, 'Mountain')); const sc = onSt(s, 'Soul Conduit'); prio(s, 0); costs(s, tg_); cast(s, tg_, 0, n(6, 'Island')); lands(s); res(s, 'Gearhulk resolved', [Q(s, { t: [aa] })]); stack_(s);
    res(s, "Gearhulk's trigger resolved", [Q(s, { modes: [[/counter/i, /tap/i]], t: [sc, ox] })]); stack_(s); lands(s); res(s, 'Acrobatics resolved'); ch(s, ox); zones(s, 'graveyard'); zones(s, 'exile'); stack_(s); cast(s, 'Mind Stone', 1, n(2, 'Mountain')); prio(s, 0); costs(s, ng); cast(s, ng, 0, ['Island'], [Q(s, { t: [onSt(s, 'Mind Stone')] })]); lands(s); res(s, 'Negate resolved'); zones(s, 'graveyard'); stack_(s);
  },
  'R9-026'() {
    const s = new S('R9-026', [{ battlefield: ['Daredevil, Fearless Fighter', ...n(6, 'Mountain')], hand: ['Cemetery Gatekeeper', 'Return the Favor'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'], graveyard: ['Lightning Bolt'] }], T8);
    const dd = bf(s, 'Daredevil, Fearless Fighter'), cg = inz(s, 'Cemetery Gatekeeper', 'hand'), rf = inz(s, 'Return the Favor', 'hand'), gb = inz(s, 'Lightning Bolt', 'graveyard', 1); cast(s, cg, 0, n(2, 'Mountain')); res(s, 'Gatekeeper resolved', [Q(s, { t: [gb] })]); res(s, 'its trigger resolved', [Q(s, { t: [gb] })]); zones(s, 'exile'); zones(s, 'graveyard');
    cast(s, 'Lightning Bolt', 1, ['Mountain'], [Q(s, { t: [dd] }, 1)]); const lb = onSt(s, 'Lightning Bolt'); stack_(s); res(s, "Gatekeeper's trigger resolved"); lives(s); prio(s, 0); costs(s, rf); cast(s, rf, 0, n(4, 'Mountain'), [Q(s, { modes: [[0, 1]], t: [lb, lb] })]); lands(s); stack_(s); res(s, "Gatekeeper's trigger resolved", [Q(s, { t: ['p1'] })]); lives(s); stack_(s); res(s, "Daredevil's trigger resolved"); lives(s); stack_(s);
    res(s, 'Return the Favor resolved', [Q(s, { t: ['p1', 'p1'] })]); stack_(s); lives(s); every(s, 'resolved', Q(s, { t: ['p1', 'p1'] })); ch(s, dd); lives(s);
  },
  'R9-031'() {
    const s = new S('R9-031', [{ battlefield: ['Eidolon of the Great Revel', ...n(4, 'Mountain')], hand: ['Furnace of Rath'] }, { battlefield: n(2, 'Mountain'), hand: n(2, 'Lightning Bolt') }], T8);
    const ei = bf(s, 'Eidolon of the Great Revel'); cast(s, 'Furnace of Rath', 0, n(4, 'Mountain')); stack_(s); res(s, 'Furnace resolved'); lives(s); const [b1, b2] = s.t.players[1].zones.hand; cast(s, b1, 1, ['Mountain'], [Q(s, { t: [ei] }, 1)]); stack_(s); cast(s, b2, 1, ['Mountain'], [Q(s, { t: [ei] }, 1)]); stack_(s);
    res(s, 'top resolved'); lives(s); res(s, 'next resolved'); ch(s, ei); stack_(s); res(s, 'next resolved'); lives(s); stack_(s); res(s, 'last resolved'); lives(s); zones(s, 'graveyard');
  },
  'R9-036'() {
    const s = new S('R9-036', [{ battlefield: n(9, 'Mountain'), hand: ['Batterbone', 'Dissection Tools'], library: ['Cemetery Gatekeeper', 'Mountain'] }, { battlefield: n(2, 'Mountain'), hand: ['Untimely Malfunction'], graveyard: ['Lightning Bolt'] }], T8);
    const bb = inz(s, 'Batterbone', 'hand'), dt = inz(s, 'Dissection Tools', 'hand'), cg = libTop(s); cast(s, bb, 0, n(2, 'Mountain')); res(s, 'Batterbone resolved'); stack_(s); res(s, 'living weapon resolved'); others(s); cast(s, dt, 0, n(5, 'Mountain')); res(s, 'Tools resolved'); stack_(s);
    cast(s, 'Untimely Malfunction', 1, n(2, 'Mountain'), [Q(s, { modes: [0], t: [dt] }, 1)]); res(s, 'Malfunction resolved'); zones(s, 'graveyard'); stack_(s); res(s, 'manifest dread resolved', [Q(s, { t: [cg] })]); others(s); zones(s, 'graveyard'); seenBy(s, cg, 0); seenBy(s, cg, 1); faceUp(s, cg, 0, n(2, 'Mountain')); s.show('turned face up'); stack_(s); ch(s, cg); lands(s); zones(s, 'graveyard'); zones(s, 'exile');
  },
  'R9-041'() {
    const s = new S('R9-041', [{ battlefield: ['Elektra, Femme Fatale', 'Resurrection Orb', ...n(3, 'Mountain')], hand: ['Spicy Oatmeal Pizza'] }, { battlefield: ['Lab Ox'] }], T8);
    const el = bf(s, 'Elektra, Femme Fatale'), or = bf(s, 'Resurrection Orb'), ox = bf(s, 'Lab Ox', 1); wear(s, or, el); ch(s, el); cast(s, 'Spicy Oatmeal Pizza', 0, n(3, 'Mountain')); res(s, 'Pizza resolved', [Q(s, { t: [el] })]); stack_(s); res(s, "Pizza's trigger resolved"); lives(s); zones(s, 'graveyard'); stack_(s); ch(s, or); res(s, "Orb's trigger resolved"); ch(s, el);
    next(s, 'end'); s.show('end step'); stack_(s); ch(s, el); res(s, 'delayed trigger resolved'); ch(s, el); ch(s, or); stack_(s); res(s, "Elektra's trigger resolved", [Q(s, { may: true, t: [ox] })]); lives(s); stack_(s); res(s, 'following trigger resolved'); lives(s); zones(s, 'graveyard');
  },
  'R9-046'() {
    const s = new S('R9-046', [{ battlefield: ['Elven Raft-Steerer', 'Ojer Pakpatiq, Deepest Epoch', ...n(3, 'Island')] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, { battlefield: ['Lab Dragon'] }], T8);
    turnOf(s, 1, 'main1'); const oj = bf(s, 'Ojer Pakpatiq, Deepest Epoch'), dr = bf(s, 'Lab Dragon', 2); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [Q(s, { t: [oj] }, 1)]); res(s, 'Kill resolved'); stack_(s); zones(s, 'graveyard'); res(s, "Ojer's trigger resolved", [Q(s, { modes: [/tap/i], t: [dr] })]); ch(s, oj); stack_(s); res(s, "Raft-Steerer's trigger resolved"); ch(s, dr);
    goto_(s, 11, 'main1'); ch(s, oj); abs(s, oj); lands(s); use(s, oj, mana, 0, []); float(s); ch(s, oj); s.setup({ type: 'tap', seat: 0, iids: [oj], tapped: false }); s.note('runner: untapped by set-up for the next try only'); attempt(s, "the Temple's transform ability", () => use(s, oj, other, 0, n(3, 'Island')));
  },
  'R9-051'() {
    const s = new S('R9-051', [{ battlefield: ['Shambling Ghast', ...n(2, 'Island')], hand: ['Phantasmal Image'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }, { battlefield: ['Lab Elf'] }], T8);
    const gh = bf(s, 'Shambling Ghast'), pi = inz(s, 'Phantasmal Image', 'hand'), elf = bf(s, 'Lab Elf', 2); cast(s, pi, 0, n(2, 'Island')); res(s, 'Image resolved', [Q(s, { t: [gh] })]); ch(s, pi); abs(s, pi); cast(s, 'Lightning Bolt', 1, ['Mountain'], [Q(s, { t: [pi] }, 1)]); stack_(s); res(s, 'sacrifice trigger resolved', [Q(s, { modes: [0], t: [elf] })]); stack_(s); zones(s, 'graveyard');
    res(s, 'dies trigger resolved'); zones(s, 'graveyard'); stack_(s); res(s, 'Bolt gone'); lives(s); ch(s, gh); zones(s, 'graveyard');
  },
  'R9-056'() {
    const s = new S('R9-056', [{ battlefield: ['Cursed Recording', ...n(5, 'Mountain')], hand: ['Elektra, Femme Fatale', 'Lightning Bolt'] }, { battlefield: ['Lab Dragon'] }, {}], T8);
    const cr = bf(s, 'Cursed Recording'), el = inz(s, 'Elektra, Femme Fatale', 'hand'), dr = bf(s, 'Lab Dragon', 1); counters(s, cr, 'time', 6); use(s, cr, other, 0, []); res(s, 'Recording resolved'); cast(s, el, 0, n(4, 'Mountain')); stack_(s); res(s, 'Elektra resolved'); ch(s, cr); stack_(s); res(s, "Elektra's trigger resolved", [Q(s, { may: true, t: [dr] })]); lives(s); stack_(s); res(s, 'following trigger resolved'); ch(s, dr);
    cast(s, 'Lightning Bolt', 0, ['Mountain'], [Q(s, { t: [dr], order: [/copy/i, /counter/i] })]); stack_(s); res(s, 'time counter trigger resolved'); ch(s, cr); lives(s); stack_(s); res(s, 'next resolved', [Q(s, { t: ['p2'] })]); ch(s, cr); lives(s); stack_(s); res(s, 'next resolved', [Q(s, { t: ['p2'] })]); lives(s); stack_(s); ch(s, dr); if (s.snap.stack.items.length) every(s, 'resolved'); ch(s, dr); ch(s, cr); lives(s); zones(s, 'graveyard');
  },
  'R9-061'() {
    const s = new S('R9-061', [{ battlefield: ['Midnight Clock', ...n(5, 'Island')], hand: ['Lab Relic', 'Lab Shrine'], graveyard: ['Lab Bear', 'Lab Ox', 'Lab Elf'], library: n(50, 'Island') }, {}], T8);
    trimLib(s, 0, 50); cntHands(s); const mc = bf(s, 'Midnight Clock'); counters(s, mc, 'hour', 10); ch(s, mc); use(s, mc, other, 0, ['Midnight Clock', ...n(2, 'Island')]); lands(s); stack_(s); res(s, 'ability resolved'); ch(s, mc); stack_(s); goto_(s, 9, 'upkeep'); cntHands(s); stack_(s); use(s, mc, other, 0, n(3, 'Island')); lands(s); stack_(s);
    res(s, 'ability resolved'); ch(s, mc); stack_(s); res(s, 'next resolved'); ch(s, mc); cntHands(s); zones(s, 'graveyard'); zones(s, 'exile'); stack_(s); if (s.snap.stack.items.length) every(s, 'resolved'); cntHands(s); zones(s, 'exile'); stack_(s);
  },
  'R9-066'() {
    const s = new S('R9-066', [{ battlefield: ['Voltaic Visionary', 'Batterbone', ...n(5, 'Mountain')], library: ["Chandra's Ignition"] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Dragon'] }], T8);
    const vv = bf(s, 'Voltaic Visionary'), bb = bf(s, 'Batterbone'), ci = libTop(s); wear(s, bb, vv); ch(s, vv); use(s, vv, other, 0, []); res(s, "Visionary's ability resolved"); lives(s); zone(s, 'exile'); offered(s, ci); cast(s, ci, 0, n(5, 'Mountain'), [Q(s, { t: [vv] })], {}, 'exile'); stack_(s); res(s, 'transform trigger resolved'); ch(s, vv); stack_(s); res(s, 'Ignition resolved'); lives(s); ch(s, vv); zones(s, 'graveyard');
  },
  'R9-071'() {
    const s = new S('R9-071', [{ battlefield: n(3, 'Island'), hand: ["Subcommander T'Pol"] }, { battlefield: n(2, 'Island'), hand: ['Sky Diamond'] }], T8);
    turnOf(s, 1, 'main1'); const tp = inz(s, "Subcommander T'Pol", 'hand'), sd = inz(s, 'Sky Diamond', 'hand', 1); cast(s, sd, 1, n(2, 'Island')); res(s, 'Diamond resolved'); ch(s, sd); attempt(s, 'Opp taps Sky Diamond for mana now', () => use(s, sd, mana, 1, [])); cast(s, tp, 0, n(3, 'Island')); res(s, "T'Pol resolved", [Q(s, { modes: [1], t: [sd] })]); stack_(s); res(s, 'its trigger resolved', [Q(s, { modes: [1], t: [sd] })]); ch(s, sd);
    goto_(s, 10, 'main1'); ch(s, sd); goto_(s, 11, 'upkeep'); ch(s, sd); lands(s, 1); goto_(s, 12, 'main1'); ch(s, sd); goto_(s, 13, 'upkeep'); ch(s, sd); lands(s, 1);
  },
  'R9-076'() {
    const MJ = 'Mjölnir, Hammer of Thor', s = new S('R9-076', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['Furnace of Rath', 'Eidolon of the Great Revel', ...n(6, 'Mountain')], hand: [MJ, 'Lightning Bolt'] }, { battlefield: ['Lab Dragon'] }, {}, {}], T8);
    const dd = cmd(s), mj = inz(s, MJ, 'hand'), dr = bf(s, 'Lab Dragon', 1); cast(s, mj, 0, n(4, 'Mountain')); stack_(s); res(s, 'Mjölnir resolved', [Q(s, { t: [dr] })]); stack_(s); res(s, 'its trigger resolved'); zones(s, 'graveyard'); lives(s); use(s, mj, eq, 0, ['Mountain'], [Q(s, { t: [dd] })]); res(s, 'equip resolved'); ch(s, dd);
    cast(s, 'Lightning Bolt', 0, ['Mountain'], [Q(s, { t: ['p2'] })]); stack_(s); res(s, "Eidolon's trigger resolved", [Q(s, { t: ['p3'] })]); lives(s); stack_(s); res(s, "Daredevil's trigger resolved", [Q(s, { t: ['p3'] })]); lives(s); stack_(s); res(s, 'Bolt resolved'); lives(s); people(s); stack_(s);
  },
  'R9-081'() {
    const s = new S('R9-081', [{ battlefield: ['Sire of Seven Deaths', ...n(7, 'Mountain')], hand: ['Furnace of Rath', 'Char'] }, { battlefield: n(2, 'Lab Ox') }, {}, {}], T8);
    const si = bf(s, 'Sire of Seven Deaths'), [o1, o2] = perms(s, 'Lab Ox', 1); ch(s, si); cast(s, 'Furnace of Rath', 0, n(4, 'Mountain')); res(s, 'Furnace resolved'); cast(s, 'Char', 0, n(3, 'Mountain'), [Q(s, { t: ['p2'] })]); res(s, 'Char resolved'); lives(s); att(s, [si]); blk(s, [[o1, si], [o2, si]]);
    dmg(s, [[/[\s\S]/, div2(s, 'assign 2 to each Lab Ox and 3 to Opp', (l) => (/Ox/.test(l) ? 2 : 3), (l) => (/Ox/.test(l) ? 3 : 1)), 0]]); zones(s, 'graveyard'); ch(s, si); goto_(s, 8, 'main2'); lives(s); ch(s, si);
  },
  'R9-086'() {
    const MJ = 'Mjölnir, Hammer of Thor', s = new S('R9-086', [{ battlefield: ['Voltaic Visionary', 'Elektra, Femme Fatale', ...n(4, 'Mountain')], hand: [MJ], library: ['Shatterskull Smashing'] }, { battlefield: ['Lab Ox'] }], T8);
    const vv = bf(s, 'Voltaic Visionary'), el = bf(s, 'Elektra, Femme Fatale'), mj = inz(s, MJ, 'hand'), sh = libTop(s), ox = bf(s, 'Lab Ox', 1); use(s, vv, other, 0, []); res(s, "Visionary's ability resolved"); lives(s); zone(s, 'exile'); offered(s, sh); W(s, [Q(s, { may: true, pay: true, opts: [/pay|yes/i] })], () => { if (s.act({ kind: 'play_land', seat: 0, iid: sh, face: 1 }, 'plays Shatterskull, the Hammer Pass from exile')) s.replies(); }); s.show('land played'); lives(s); ch(s, sh); drops(s); stack_(s); res(s, 'transform trigger resolved'); ch(s, vv);
    cast(s, mj, 0, [...n(3, 'Mountain'), `${sh}:R`]); lands(s); res(s, 'Mjölnir resolved', [Q(s, { t: [ox] })]); stack_(s); res(s, 'its trigger resolved'); zones(s, 'graveyard'); use(s, mj, eq, 0, ['Mountain'], [Q(s, { t: [el] })]); res(s, 'equip resolved'); ch(s, el); att(s, [el]); blk(s); dmg(s);
  },
  'R9-091'() {
    const MJ = 'Mjölnir, Hammer of Thor', s = new S('R9-091', [{ battlefield: ['Elektra, Femme Fatale', MJ, 'T-45 Power Armor', 'Mountain'] }, { battlefield: ['Lab Ox'] }], T8);
    const el = bf(s, 'Elektra, Femme Fatale'), ox = bf(s, 'Lab Ox', 1), mo = bf(s, 'Mountain'); wear(s, bf(s, MJ), el); wear(s, bf(s, 'T-45 Power Armor'), el); tapd(s, el); tapd(s, mo); s.note('runner: a tapped Mountain is there too, to see the untap step'); energy(s, 2); turnOf(s, 0, 'upkeep'); ch(s, el); lands(s); stack_(s); res(s, "T-45's trigger resolved", [Q(s, { may: true, pay: true, opts: [/trample/i], modes: [/trample/i] })]); ch(s, el); people(s);
    att(s, [el]); blk(s, [[ox, el]]); dmg(s, [Q(s, { div: (l) => 3 })]); zones(s, 'graveyard'); ch(s, el); people(s);
  },
  'R9-096'() {
    const s = new S('R9-096', [{ battlefield: ['Batterbone', 'Lab Bear', ...n(5, 'Mountain')] }, { battlefield: n(5, 'Mountain'), hand: ['Orcish Cannonade', 'Untimely Malfunction'] }], T8);
    const [bb, ge] = germ(s, 'Batterbone'), be = bf(s, 'Lab Bear'); ch(s, ge); use(s, bb, eq, 0, n(5, 'Mountain'), [Q(s, { t: [be] })]); lands(s); res(s, 'equip resolved'); others(s); zones(s, 'graveyard'); cntHands(s); cast(s, 'Orcish Cannonade', 1, n(3, 'Mountain'), [Q(s, { t: [be] }, 1)]); res(s, 'Cannonade resolved'); ch(s, be); lives(s); cntHands(s);
    cast(s, 'Untimely Malfunction', 1, n(2, 'Mountain'), [Q(s, { modes: [0], t: [bb] }, 1)]); res(s, 'Malfunction resolved'); others(s); zones(s, 'graveyard'); lives(s);
  },
  'R9-101'() {
    const s = new S('R9-101', [{ battlefield: ['Voltaic Visionary', 'Basilisk Collar', 'Cursed Recording', ...n(3, 'Mountain')], library: ['Lightning Bolt'] }, { battlefield: ['Lab Ox'] }], T8);
    const vv = bf(s, 'Voltaic Visionary'), bc = bf(s, 'Basilisk Collar'), cr = bf(s, 'Cursed Recording'), lb = libTop(s), ox = bf(s, 'Lab Ox', 1); use(s, bc, eq, 0, n(2, 'Mountain'), [Q(s, { t: [vv] })]); res(s, 'equip resolved'); ch(s, vv); use(s, vv, other, 0, []); res(s, "Visionary's ability resolved"); lives(s); zone(s, 'exile'); use(s, cr, other, 0, []); res(s, "Recording's ability resolved");
    cast(s, lb, 0, ['Mountain'], [Q(s, { t: ['p1'], order: [/copy/i, /time counter/i, /transform/i] })], {}, 'exile'); stack_(s); res(s, 'first trigger resolved'); ch(s, vv); stack_(s); res(s, 'second trigger resolved'); ch(s, cr); stack_(s); res(s, 'third trigger resolved', [Q(s, { t: [ox] })]); stack_(s); res(s, 'the copy resolved'); zones(s, 'graveyard'); lives(s); res(s, 'the original resolved'); lives(s); ch(s, cr); zones(s, 'graveyard'); ch(s, vv);
  },
  'R9-106'() {
    const s = new S('R9-106', [{ battlefield: ['Silent Hallcreeper', 'Shambling Ghast'] }, { battlefield: ['Lab Ox', 'Mountain'], hand: ['Lightning Bolt'] }], T8);
    const sh = bf(s, 'Silent Hallcreeper'), gh = bf(s, 'Shambling Ghast'), ox = bf(s, 'Lab Ox', 1); att(s, [sh]); tryBlk(s, 'Lab Ox blocks the Hallcreeper', [[ox, sh]]); blk(s); dmg(s, [Q(s, { modes: [/\+1\/\+1/] })]); stack_(s); res(s, 'its trigger resolved', [Q(s, { modes: [/\+1\/\+1/] })]); ch(s, sh);
    goto_(s, 10, 'main1'); att(s, [sh]); tryBlk(s, 'Lab Ox blocks the Hallcreeper', [[ox, sh]]); blk(s); dmg(s, [Q(s, { modes: [/copy/i], t: [gh] })]); stack_(s); res(s, 'its trigger resolved', [Q(s, { modes: [/copy/i], t: [gh] })]); ch(s, sh); abs(s, sh); goto_(s, 11, 'main1'); ch(s, sh);
    cast(s, 'Lightning Bolt', 1, ['Mountain'], [Q(s, { t: [sh] }, 1)]); res(s, 'Bolt resolved', [Q(s, { modes: [/Treasure/i] })]); stack_(s); zones(s, 'graveyard'); res(s, 'dies trigger resolved', [Q(s, { modes: [/Treasure/i] })]); others(s); zones(s, 'graveyard'); lives(s);
  },
  'R9-111'() {
    const s = new S('R9-111', [{ battlefield: ['Lab Ox', 'Batterskull', 'Resurrection Orb', 'Cursed Recording', 'Mountain'], hand: ['Lightning Bolt'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const ox = bf(s, 'Lab Ox'), bs = bf(s, 'Batterskull'), or = bf(s, 'Resurrection Orb'), cr = bf(s, 'Cursed Recording'); wear(s, bs, ox); wear(s, or, ox); counters(s, cr, 'time', 6); life(s, 0, 14); ch(s, ox); att(s, [ox]); ch(s, ox); blk(s); dmg(s); next(s, 'main2'); use(s, cr, other, 0, []); res(s, "Recording's ability resolved");
    cast(s, 'Lightning Bolt', 0, ['Mountain'], [Q(s, { t: ['p1'], order: [/copy/i, /time counter/i] })]); stack_(s); res(s, 'time counter trigger resolved'); lives(s); ch(s, cr); res(s, 'copy trigger resolved', [Q(s, { keep: true })]); stack_(s); res(s, 'the copy resolved'); lives(s); res(s, 'the original resolved'); lives(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [Q(s, { t: [ox] }, 1)]); res(s, 'Kill resolved'); others(s); stack_(s); res(s, "Orb's trigger resolved"); next(s, 'end'); stack_(s); res(s, 'delayed trigger resolved'); others(s); lives(s);
  },
  'R9-116'() {
    const s = new S('R9-116', [{ battlefield: ['Silent Hallcreeper', ...n(3, 'Island')], hand: ['Nyota Uhura, Communications'] }, { battlefield: ['Mountain'], hand: ['Claws of Gix', 'Lightning Bolt'] }], T8);
    const sh = bf(s, 'Silent Hallcreeper'), nu = inz(s, 'Nyota Uhura, Communications', 'hand'); cast(s, nu, 0, n(3, 'Island')); res(s, 'Uhura resolved', [Q(s, { num: 1, opts: [/^1$/] })]); ch(s, nu); stack_(s); att(s, [sh]); blk(s); dmg(s, [Q(s, { modes: [/copy/i], t: [nu] })]); stack_(s); res(s, 'its trigger resolved', [Q(s, { t: [sh] })]); ch(s, sh); ch(s, nu); zones(s, 'graveyard'); stack_(s); memo(s, sh);
    goto_(s, 9, 'main1'); cntHands(s); cast(s, 'Claws of Gix', 1, []); stack_(s); res(s, 'top resolved'); cntHands(s); if (s.snap.stack.items.length) every(s, 'resolved'); cast(s, 'Lightning Bolt', 1, ['Mountain'], [Q(s, { t: ['p0'] }, 1)]); stack_(s); every(s, 'resolved'); cntHands(s); lives(s);
  },
  'R9-121'() {
    const s = new S('R9-121', [{ battlefield: ['Voltaic Visionary', ...n(7, 'Mountain')], library: ['Sire of Seven Deaths'] }, { battlefield: ['Lab Dragon', 'Lab Bear', ...n(2, 'Swamp')], hand: ['Lab Kill'] }, {}], T8);
    const vv = bf(s, 'Voltaic Visionary'), si = libTop(s), dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 1); use(s, vv, other, 0, []); res(s, "Visionary's ability resolved"); lives(s); cast(s, si, 0, n(7, 'Mountain'), [], {}, 'exile'); stack_(s); lands(s); res(s, 'transform trigger resolved'); ch(s, vv); stack_(s); res(s, 'Sire resolved'); ch(s, si);
    goto_(s, 9, 'main1'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [Q(s, { t: [si] }, 1)]); stack_(s); res(s, 'ward resolved', [Q(s, { pay: false, may: false }, 1)]); lives(s); zones(s, 'graveyard'); stack_(s); if (s.snap.stack.items.length) every(s, 'resolved'); ch(s, si); att(s, [dr], 0); tryBlk(s, 'the Berserker blocks the Dragon', [[vv, dr]]); tryBlk2(s, vv, dr); blk(s, [[si, dr]]); dmg(s); zones(s, 'graveyard'); ch(s, si); goto_(s, 9, 'main2'); lives(s); ch(s, si);
    goto_(s, 11, 'main1'); att(s, [[si, 1], [vv, 2]]); tryBlk(s, 'Lab Bear alone blocks Sire', [[be, si]]); blk(s); dmg(s); goto_(s, 11, 'main2'); lives(s); ch(s, si); ch(s, vv);
  },
  'R9-126'() {
    const s = new S('R9-126', [{ battlefield: ['Roiling Vortex', 'Lab Ox', 'Mountain'] }, { battlefield: ['Lab Bear', 'Basilisk Collar'], hand: ['Claws of Gix'] }], T8);
    const rv = bf(s, 'Roiling Vortex'), ox = bf(s, 'Lab Ox'), be = bf(s, 'Lab Bear', 1); wear(s, bf(s, 'Basilisk Collar', 1), be, 1); turnOf(s, 1, 'upkeep'); stack_(s); res(s, 'upkeep trigger resolved'); lives(s); att(s, [be], 0); blk(s, [[ox, be]]); use(s, rv, other, 0, ['Mountain']); stack_(s); res(s, "Vortex's ability resolved"); dmg(s); zones(s, 'graveyard');
    next(s, 'main2'); const cg = inz(s, 'Claws of Gix', 'hand', 1); costs(s, cg, 1); cast(s, cg, 1, []); stack_(s); res(s, "Vortex's trigger resolved"); lives(s); stack_(s); res(s, 'Claws resolved'); ch(s, cg); lives(s);
  },
  'R9-131'() {
    const s = new S('R9-131', [{ battlefield: ['Chrome Host Seedshark', ...n(3, 'Island')], hand: ['Mind Stone', "Ni'Var Science Academy"] }, { battlefield: ['Lab Ox'] }, {}], T8);
    const cs = bf(s, 'Chrome Host Seedshark'), na = inz(s, "Ni'Var Science Academy", 'hand'), ox = bf(s, 'Lab Ox', 1); cast(s, 'Mind Stone', 0, n(2, 'Island')); stack_(s); res(s, "Seedshark's trigger resolved"); others(s); stack_(s); res(s, 'Mind Stone resolved'); goto_(s, 11, 'main1'); const inc = mineAll(s).find((i) => s.t.cards[i].isToken); abs(s, inc); use(s, inc, other, 0, n(2, 'Island')); stack_(s); res(s, 'transform resolved'); ch(s, inc);
    W(s, [Q(s, { modes: [/flying/i], t: [inc] })], () => landNow(s, na)); s.show('Academy played'); ch(s, na); stack_(s); res(s, "Academy's trigger resolved", [Q(s, { modes: [/flying/i], t: [inc] })]); ch(s, inc); att(s, [[inc, 1], [cs, 2]]); tryBlk(s, 'Lab Ox blocks the token', [[ox, inc]]); blk(s); dmg(s);
  },
  'R9-136'() {
    const s = new S('R9-136', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['Platinum Angel', 'Descent into Avernus'], library: ['Mountain', 'Char'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const dd = cmd(s), pa = bf(s, 'Platinum Angel'), da = bf(s, 'Descent into Avernus'), cr = s.t.players[0].zones.library[1]; life(s, 0, 2); turnOf(s, 0, 'upkeep'); stack_(s); res(s, "Descent's trigger resolved", [Q(s, { t: ['p1'] })]); ch(s, da); lives(s); lost(s); s.note(`runner: Treasures: You ${treas(s).length}, Opp ${treas(s, 1).length}`); stack_(s); res(s, "Daredevil's trigger resolved", [Q(s, { t: ['p1'] })]); lives(s);
    att(s, [dd], 1); stack_(s); res(s, 'attack trigger resolved', [Q(s, { t: ['p1'] })]); lives(s); zone(s, 'exile'); offered(s, cr); stack_(s); res(s, "Daredevil's damage trigger resolved", [Q(s, { t: ['p1'] })]); lives(s); blk(s); dmg(s); people(s); lost(s); next(s, 'main2'); offered(s, cr); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [Q(s, { t: [pa] }, 1)]); res(s, 'Kill resolved'); lost(s); people(s); s.note(`phase of the table: ${s.t.phase}`);
  },
  'R9-141'() {
    const s = new S('R9-141', [{ battlefield: ['Darksteel Angel', 'Batterbone', ...n(5, 'Mountain')] }, { battlefield: ['Lab Dragon', ...n(4, 'Swamp')], hand: ['Lab Wrath'] }], T8);
    const an = bf(s, 'Darksteel Angel'), [bb, ge] = germ(s, 'Batterbone'), dr = bf(s, 'Lab Dragon', 1); life(s, 0, 3); turnOf(s, 1, 'main1'); ch(s, ge); att(s, [dr], 0); blk(s); dmg(s); lost(s); goto_(s, 10, 'main1'); use(s, bb, eq, 0, n(5, 'Mountain'), [Q(s, { t: [an] })]); res(s, 'equip resolved'); others(s); zones(s, 'graveyard');
    att(s, [an]); ch(s, dr); blk(s); dmg(s); ch(s, an); goto_(s, 11, 'main1'); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); res(s, 'Wrath resolved'); others(s); zones(s, 'graveyard'); lives(s); lost(s);
  },
  'R9-146'() {
    const s = new S('R9-146', [{ battlefield: ['Vision, Synthezoid Avenger', 'The Vision', ...n(2, 'Island')], hand: ['Negate'] }, { battlefield: ['Lab Dragon', 'Mountain'], hand: ['Lab Bolt'] }], T8);
    turnOf(s, 1, 'main1'); const va = bf(s, 'Vision, Synthezoid Avenger'), tv = bf(s, 'The Vision'), dr = bf(s, 'Lab Dragon', 1); others(s); att(s, [dr], 0); blk(s, [[va, dr], [tv, dr]]); cast(s, 'Lab Bolt', 1, ['Mountain'], [Q(s, { t: [va] }, 1)]); stack_(s); cast(s, 'Negate', 0, n(2, 'Island'), [Q(s, { t: [onSt(s, 'Lab Bolt')], modes: [/\+1\/\+1/, /double strike/i] })]); stack_(s);
    const asks = [Q(s, { modes: [/\+1\/\+1/, /double strike/i] })]; res(s, 'first trigger resolved', asks); ch(s, va); ch(s, tv); res(s, 'second trigger resolved', asks); ch(s, va); ch(s, tv); stack_(s); res(s, 'Negate resolved'); zones(s, 'graveyard'); dmg(s, [Q(s, { div: (l) => (/The Vision/.test(l) ? 5 : 0) }, 1)]); ch(s, dr); dmg(s, [Q(s, { div: (l) => (/The Vision/.test(l) ? 5 : 0) }, 1)]); others(s); zones(s, 'graveyard');
  },
  'R9-151'() {
    const s = new S('R9-151', [{ battlefield: ['Graviton, Fundamental Force', ...n(4, 'Island')], hand: ['Brainstorm', 'Amazing Acrobatics'], library: ['Lab Relic', 'Lab Shrine', 'Lab Elf'] }, { battlefield: ['Lab Ox', 'Lab Bear', 'Lab Dragon', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const gr = bf(s, 'Graviton, Fundamental Force'), [l1, l2] = s.t.players[0].zones.library, [ox, be, dr] = ['Lab Ox', 'Lab Bear', 'Lab Dragon'].map((x) => bf(s, x, 1)); turnOf(s, 1, 'beginning_of_combat'); cast(s, 'Brainstorm', 0, ['Island']); res(s, 'Brainstorm resolved', [Q(s, { t: [l1, l2, dr], top: [l1, l2], modes: [/^tap|tap target/i] }), ]); if (s.snap?.pending) W(s, [Q(s, { modes: [/tap/i], t: [dr] })], () => s.replies()); stack_(s); cntHands(s); lib(s);
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [Q(s, { t: [gr] }, 1)]); cast(s, 'Amazing Acrobatics', 0, n(3, 'Island'), [Q(s, { modes: [[/counter/i, /tap/i]], t: [onSt(s, 'Lab Kill'), ox, be] })]); stack_(s); res(s, 'Acrobatics resolved'); zones(s, 'graveyard'); others(s, 1); stack_(s); res(s, 'next resolved'); others(s, 1); ch(s, gr); stack_(s); zone(s, 'hand');
    tryAtt(s, 'Lab Dragon attacks', [[dr, 0]]); goto_(s, 9, 'declare_attackers'); combat(s); lives(s);
  },
  'R9-156'() {
    const s = new S('R9-156', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['Repercussion'], hand: ['Deflecting Swat'] }, { battlefield: ['Lab Dragon', ...n(3, 'Mountain')], hand: ['Char'] }], T8);
    const dd = cmd(s), ds = inz(s, 'Deflecting Swat', 'hand'), dr = bf(s, 'Lab Dragon', 1); turnOf(s, 1, 'main1'); cast(s, 'Char', 1, n(3, 'Mountain'), [Q(s, { t: [dd] }, 1)]); prio(s, 0); costs(s, ds); cast(s, ds, 0, [], [Q(s, { t: [onSt(s, 'Char')] })], otherWay(s, ds)); stack_(s); res(s, 'Swat resolved', [Q(s, { t: [dr] })]); stack_(s); res(s, 'Char resolved'); ch(s, dr); lives(s); stack_(s); res(s, "Repercussion's trigger resolved"); lives(s); ch(s, dd); stack_(s);
  },
  'R9-161'() {
    const s = new S('R9-161', [{ battlefield: n(7, 'Mountain'), hand: ['Char', 'Red Elemental Blast', 'Return the Favor'] }, { battlefield: n(4, 'Island'), hand: n(2, 'Counterspell') }], T8);
    const [c1, c2] = s.t.players[1].zones.hand; cast(s, 'Char', 0, n(3, 'Mountain'), [Q(s, { t: ['p1'] })]); cast(s, c1, 1, n(2, 'Island'), [Q(s, { t: [onSt(s, 'Char')] }, 1)]); const k1 = onSt(s, 'Counterspell'); cast(s, 'Red Elemental Blast', 0, ['Mountain'], [Q(s, { modes: [0], t: [k1] })]); const rb = onSt(s, 'Red Elemental Blast'); cast(s, c2, 1, n(2, 'Island'), [Q(s, { t: [rb] }, 1)]); const k2 = onSt(s, 'Counterspell'); stack_(s);
    cast(s, 'Return the Favor', 0, n(3, 'Mountain'), [Q(s, { modes: [[0]], t: [rb] })]); lands(s); stack_(s); res(s, 'Return the Favor resolved', [Q(s, { t: [k2] })]); stack_(s); res(s, 'the copy resolved'); zones(s, 'graveyard'); stack_(s); every(s, 'resolved'); zones(s, 'graveyard'); lives(s);
  },
  'R9-166'() {
    const s = new S('R9-166', [{ battlefield: ['Stick, Fearless Mentor', 'Ankh of Mishra', ...n(2, 'Mountain')], hand: ['Great Furnace'], library: ['Price of Progress'] }, { battlefield: ['Arid Mesa', 'Ancient Tomb', 'Command Tower'], library: ['Lab Relic', 'Mountain'] }], T8);
    const gf = inz(s, 'Great Furnace', 'hand'), pp = libTop(s), am = bf(s, 'Arid Mesa', 1), mo = s.t.players[1].zones.library[1]; landNow(s, gf); stack_(s); res(s, "Ankh's trigger resolved"); lives(s); stack_(s); res(s, "Stick's trigger resolved"); zone(s, 'exile'); offered(s, pp); costs(s, pp); cast(s, pp, 0, n(2, 'Mountain'), [], {}, 'exile'); lands(s);
    use(s, am, other, 1, []); lives(s); stack_(s); res(s, 'Arid Mesa resolved', [Q(s, { t: [mo] }, 1)]); lands(s, 1); stack_(s); res(s, "Ankh's trigger resolved"); lives(s); stack_(s); res(s, 'Price resolved'); lives(s); stack_(s); zones(s, 'graveyard'); zone(s, 'exile');
  },
  'R9-171'() {
    const s = new S('R9-171', [{ battlefield: [...n(4, 'Island'), 'Swamp'], hand: ["Subcommander T'Pol", 'Drown in the Loch'] }, { battlefield: n(6, 'Mountain'), hand: ['Mind Stone', 'Orcish Artillery'], graveyard: ['Lab Relic', 'Lab Shrine'] }], T8);
    turnOf(s, 1, 'main1'); const ms = inz(s, 'Mind Stone', 'hand', 1), dl = inz(s, 'Drown in the Loch', 'hand'); cast(s, ms, 1, n(2, 'Mountain')); res(s, 'Mind Stone resolved'); cntHands(s); use(s, ms, other, 1, ['Mountain']); stack_(s); const ab_ = onSt(s, 'Mind Stone'); cast(s, "Subcommander T'Pol", 0, n(3, 'Island')); res(s, "T'Pol resolved", [Q(s, { modes: [0], t: [ab_] })]); stack_(s); res(s, 'its trigger resolved', [Q(s, { modes: [0], t: [ab_] })]); stack_(s); cntHands(s); zones(s, 'graveyard');
    if (s.snap.stack.items.length) every(s, 'resolved'); cast(s, 'Orcish Artillery', 1, n(3, 'Mountain')); cast(s, dl, 0, ['Island', 'Swamp'], [Q(s, { modes: [0], t: [onSt(s, 'Orcish Artillery')] })]); lands(s); res(s, 'Drown resolved'); zones(s, 'graveyard'); stack_(s); cntHands(s);
  },
  'R9-176'() {
    const s = new S('R9-176', [{ battlefield: ['Ankh of Mishra', 'Batterskull', ...n(3, 'Mountain')], hand: ['Mountain'] }, { battlefield: n(2, 'Mountain'), hand: ['Untimely Malfunction', 'Mountain'] }, {}], T8);
    const [bs, ge] = germ(s, 'Batterskull'), mo = inz(s, 'Mountain', 'hand'), om = inz(s, 'Mountain', 'hand', 1); ch(s, ge); landNow(s, mo); stack_(s); res(s, "Ankh's trigger resolved"); lives(s); att(s, [ge]); blk(s); dmg(s); ch(s, ge); next(s, 'main2'); cast(s, 'Untimely Malfunction', 1, n(2, 'Mountain'), [Q(s, { modes: [0], t: [bs] }, 1)]); use(s, bs, other, 0, n(3, 'Mountain')); stack_(s); res(s, "Batterskull's ability resolved"); zones(s, 'hand'); others(s); zones(s, 'graveyard'); stack_(s); res(s, 'Malfunction gone'); others(s); zones(s, 'graveyard');
    goto_(s, 9, 'main1'); play_(s, om, 'plays Mountain'); stack_(s); res(s, "Ankh's trigger resolved"); lives(s);
  },
  'R9-181'() {
    const s = new S('R9-181', [{ command: ['Seven of Nine'], battlefield: [...n(6, 'Island'), 'Swamp'], hand: ["Tyrant's Scorn", 'Perplexing Test'] }, { battlefield: ['Shambling Ghast'] }, { battlefield: ['Batterskull', 'Lab Ox'] }], T8);
    cmd(s); const gh = bf(s, 'Shambling Ghast', 1); germ(s, 'Batterskull', 2); others(s, 2); cast(s, "Tyrant's Scorn", 0, ['Island', 'Swamp'], [Q(s, { modes: [/destroy/i], t: [gh] })]); stack_(s); cntHands(s); res(s, "Seven's trigger resolved"); cntHands(s); stack_(s); res(s, 'Scorn resolved', [Q(s, { modes: [/Treasure/i] }, 1)]); stack_(s); res(s, 'dies trigger resolved', [Q(s, { modes: [/Treasure/i] }, 1)]); others(s, 1); zones(s, 'graveyard');
    cast(s, 'Perplexing Test', 0, n(5, 'Island'), [Q(s, { modes: [/creature tokens/i] })]); stack_(s); res(s, "Seven's trigger resolved"); cntHands(s); res(s, 'Test resolved'); boards(s); cntHands(s); zones(s, 'hand'); stack_(s);
  },
  'R9-186'() {
    const s = new S('R9-186', [{ battlefield: n(6, 'Island'), hand: ['Sublime Epiphany', 'Mystic Sanctuary'] }, { battlefield: ['Lab Ox', ...n(2, 'Mountain')], hand: ['Mind Stone'] }], T8);
    turnOf(s, 1, 'main1'); const ep = inz(s, 'Sublime Epiphany', 'hand'), sa = inz(s, 'Mystic Sanctuary', 'hand'), ox = bf(s, 'Lab Ox', 1); cast(s, 'Mind Stone', 1, n(2, 'Mountain')); cast(s, ep, 0, n(6, 'Island'), [Q(s, { modes: [[/counter target spell/i, /return target/i, /draws? a card/i]], t: [onSt(s, 'Mind Stone'), ox, 'p0'] })]); lands(s); stack_(s); cntHands(s); res(s, 'Epiphany resolved'); zones(s, 'hand'); zones(s, 'graveyard'); stack_(s);
    goto_(s, 10, 'main1'); zone(s, 'hand'); W(s, [Q(s, { t: [ep] })], () => landNow(s, sa)); s.show('Sanctuary played'); ch(s, sa); stack_(s); res(s, 'its trigger resolved', [Q(s, { t: [ep], may: true })]); lib(s); zone(s, 'graveyard'); goto_(s, 12, 'upkeep'); zone(s, 'hand'); lib(s); goto_(s, 12, 'draw'); zone(s, 'hand'); lib(s);
  },
  'R9-191'() {
    const s = new S('R9-191', [{ battlefield: ['Platinum Angel', ...n(3, 'Mountain')], hand: ['Wheel of Misfortune', 'Lab Relic', 'Lab Shrine'] }, { hand: ['Lab Relic', 'Lab Bear', 'Lab Ox'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill', 'Lab Relic', 'Lab Shrine'] }], T8);
    const pa = bf(s, 'Platinum Angel'); life(s, 0, 10); cast(s, 'Wheel of Misfortune', 0, n(3, 'Mountain')); res(s, 'Wheel resolved', [Q(s, { num: 100 }), Q(s, { num: 5 }, 1), Q(s, { num: 0 }, 2)]); lives(s); lost(s); cntHands(s); zones(s, 'hand'); zones(s, 'graveyard'); stack_(s); cast(s, 'Lab Kill', 2, n(2, 'Swamp'), [Q(s, { t: [pa] }, 2)]); res(s, 'Kill resolved'); lost(s); lives(s); zones(s, 'battlefield'); zones(s, 'hand'); zones(s, 'graveyard'); who(s); s.note(`phase of the table: ${s.t.phase}`);
  },
  'R9-196'() {
    const s = new S('R9-196', [{ battlefield: ['Stick, Fearless Mentor', 'Pumpkin Bombs', 'Soul Conduit', 'Ancient Tomb', ...n(4, 'Mountain')], hand: ['Lab Relic', 'Lab Shrine'], library: ['Lab Bear', 'Lab Ox', 'Lab Elf', 'Mountain'] }, { hand: ['Lab Relic', 'Lab Shrine'] }, {}, {}], T8);
    const pb = bf(s, 'Pumpkin Bombs'), so = bf(s, 'Soul Conduit'), hs = [...s.t.players[0].zones.hand], oh = [...s.t.players[1].zones.hand], mo = s.t.players[0].zones.library[3]; life(s, 0, 15); use(s, pb, other, 0, [], [Q(s, { t: [...hs, 'p1'] })]); zone(s, 'graveyard'); stack_(s); res(s, 'Bombs resolved'); lives(s); zone(s, 'hand'); ch(s, pb); stack_(s);
    use(s, so, other, 0, ['Ancient Tomb', ...n(4, 'Mountain')], [Q(s, { t: ['p0', 'p2'] })]); lands(s); lives(s); stack_(s); res(s, "Stick's trigger resolved"); zone(s, 'exile'); offered(s, mo); stack_(s); res(s, "Conduit's ability resolved"); lives(s); stack_(s); landNow(s, mo); s.show('Mountain played'); goto_(s, 9, 'main1'); ch(s, pb); cntHands(s);
    use(s, pb, other, 1, [], [Q(s, { t: [...oh, 'p0'] }, 1)]); stack_(s); res(s, 'Bombs resolved'); lives(s); ch(s, pb); cntHands(s); stack_(s);
  },
  'R9-201'() {
    const s = new S('R9-201', [{ command: ['Seven of Nine'], battlefield: ['Mind Stone', 'Midnight Clock', ...n(4, 'Island')], hand: ['Consuming Tide', 'Lab Rite'] }, { battlefield: ['Lab Ox', 'Lab Relic', 'Lab Shrine', ...n(3, 'Mountain')], hand: ['Lab Rite'] }, { battlefield: ['Lab Dragon', ...n(2, 'Mountain')], hand: ['Lab Rite', 'Lab Relic', 'Lab Shrine'] }], T8);
    cmd(s); const mc = bf(s, 'Midnight Clock'), ox = bf(s, 'Lab Ox', 1), dr = bf(s, 'Lab Dragon', 2); cast(s, 'Consuming Tide', 0, n(4, 'Island')); cntHands(s); res(s, 'Tide resolved', [Q(s, { t: [mc], may: true }), Q(s, { t: [ox] }, 1), Q(s, { t: [dr] }, 2)]); boards(s); zones(s, 'hand'); zones(s, 'command'); zones(s, 'graveyard'); cntHands(s); lands(s, 1); lands(s, 2);
  },
  'R9-206'() {
    const s = new S('R9-206', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['City of Brass', 'Mountain', 'Arcane Signet'], hand: ['Orcish Artillery'] }, {}], T8);
    const si = bf(s, 'Arcane Signet'), oa = inz(s, 'Orcish Artillery', 'hand'); abs(s, si); attempt(s, 'Arcane Signet for blue mana', () => { const ok = use(s, si, mana, 0, [], [], { color: 'U' }); float(s); return ok; }); costs(s, oa); cast(s, oa, 0, ['Mountain', 'City of Brass:R', 'Arcane Signet:R']); lands(s); lives(s); stack_(s); res(s, "City of Brass's trigger resolved"); lives(s); stack_(s); res(s, 'Artillery resolved'); ch(s, oa); attempt(s, 'Orcish Artillery this turn', () => use(s, oa, other, 0, [], [Q(s, { t: ['p1'] })]));
    goto_(s, 10, 'main1'); lives(s); ch(s, bf(s, 'City of Brass')); use(s, oa, other, 0, [], [Q(s, { t: ['p1'] })]); res(s, 'ability resolved'); lives(s);
  },
  'R9-211'() {
    const s = new S('R9-211', [{ battlefield: ['Daredevil, Fearless Fighter', 'Orcish Artillery', 'City of Brass'], hand: ['Lightning Bolt'] }, {}, { battlefield: ['Lab Bear', ...n(2, 'Island')], hand: ['Lab Bounce'] }, {}], T8);
    const oa = bf(s, 'Orcish Artillery'), be = bf(s, 'Lab Bear', 2); cast(s, 'Lightning Bolt', 0, ['City of Brass:R'], [Q(s, { t: ['p3'] })]); lives(s); stack_(s); res(s, "City of Brass's trigger resolved", [Q(s, { t: ['p1'] })]); lives(s); stack_(s); res(s, "Daredevil's trigger resolved", [Q(s, { t: ['p1'] })]); lives(s); stack_(s); use(s, oa, other, 0, [], [Q(s, { t: [be] })]); cast(s, 'Lab Bounce', 2, n(2, 'Island'), [Q(s, { t: [be] }, 2)]); stack_(s); res(s, 'Bounce resolved'); zones(s, 'hand');
    res(s, 'next resolved', [Q(s, { t: ['p1'] })]); lives(s); stack_(s); if (s.snap.stack.items.length) every(s, 'resolved', Q(s, { t: ['p1'] })); lives(s); ch(s, oa);
  },
  'R9-216'() {
    const s = new S('R9-216', [{ command: ['Seven of Nine'], battlefield: ['Ojer Pakpatiq, Deepest Epoch', 'The Vision'], hand: ['Deadly Rollick'] }, { battlefield: ['Lab Dragon', 'Lab Ox'] }], T8);
    cmd(s); const ro = inz(s, 'Deadly Rollick', 'hand'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1), look_ = () => { cntHands(s); stack_(s); }; costs(s, ro); cast(s, ro, 0, [], [Q(s, { t: [dr], modes: [/draw/i] })], otherWay(s, ro)); look_(); for (let k = 1; k < 9 && s.snap.stack.items.length; k++) { res(s, `resolved (${k})`, [Q(s, { modes: [/draw/i] })]); look_(); } zones(s, 'exile'); zones(s, 'graveyard');
    goto_(s, 10, 'upkeep'); look_(); for (let k = 1; k < 9 && s.snap.stack.items.length; k++) { res(s, `resolved (${k})`, [Q(s, { may: true, t: [ox], modes: [/draw/i] })]); look_(); } zones(s, 'exile'); zones(s, 'graveyard'); who(s);
  },
});
