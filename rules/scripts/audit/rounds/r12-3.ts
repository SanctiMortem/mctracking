// @ts-nocheck
/** Audit round 12, chunk 3: transcripts of the described plays. `npx tsx <this file> R12-003 …` plays some, without ids all. */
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
  'R12-003'() {
    const s = new S('R12-003', [{ battlefield: ['Chrome Host Seedshark', ...n(11, 'Island')], hand: ['Shark Typhoon', 'Ponder'], library: n(6, 'Island') }, { battlefield: ['Mystic Remora'] }], T8);
    const st = inz(s, 'Shark Typhoon', 'hand'), O = [/Seedshark/i]; costs(s, st); cast(s, st, 0, n(6, 'Island'), [Q(s, { order: O })]); lands(s); stack_(s); res(s, "Remora's trigger resolved", [Q(s, { pay: n(4, 'Island') })]); lands(s); cntHands(s); stack_(s); res(s, "Seedshark's trigger resolved"); others(s); res(s, 'Typhoon resolved'); others(s);
    cast(s, 'Ponder', 0, ['Island'], [Q(s, { order: O })]); stack_(s); res(s, "Remora's trigger resolved", [Q(s, { pay: false }), Q(s, {}, 1)]); cntHands(s); stack_(s); res(s, "Typhoon's trigger resolved"); others(s); res(s, "Seedshark's trigger resolved"); others(s); res(s, 'Ponder resolved', [ponder]); cntHands(s); others(s);
  },
  'R12-008'() {
    const s = new S('R12-008', [{ battlefield: ['Roiling Vortex', 'Lab Bear', ...n(4, 'Mountain')], hand: ['Return the Favor'] }, { command: ['Seven of Nine'], hand: ['Deadly Rollick'] }], T8);
    their(s); life(s, 1, 40); const sn = cmd(s, 1), be = bf(s, 'Lab Bear'), ro = inz(s, 'Deadly Rollick', 'hand', 1), rf = inz(s, 'Return the Favor', 'hand'); costs(s, ro, 1); cast(s, ro, 1, [], [Q(s, { t: [be] }, 1)], otherWay(s, ro, 1)); stack_(s); prio(s, 0); costs(s, rf); cast(s, rf, 0, n(4, 'Mountain'), [Q(s, { modes: [[0, 1]], t: [onSt(s, 'Roiling Vortex'), onSt(s, 'Deadly Rollick')] })]); lands(s); stack_(s);
    res(s, 'Return the Favor resolved', [Q(s, { t: [sn] })]); stack_(s); topOf(s); every(s, 'resolved', Q(s, {}, 1)); ch(s, be); ch(s, sn); zone(s, 'command', 1); zones(s, 'exile'); zones(s, 'graveyard'); lives(s);
  },
  'R12-013'() {
    const s = new S('R12-013', [{ battlefield: ['The Caretaker', ...n(10, 'Island')], hand: ['Torrential Gearhulk'], graveyard: ["Tyrant's Scorn"] }, { battlefield: ['Mystic Remora'] }, { battlefield: ['Chasm Skulker'] }, { library: ['Island', 'Sol Ring'] }], T8);
    const tg_ = inz(s, 'Torrential Gearhulk', 'hand'), ts = inz(s, "Tyrant's Scorn", 'graveyard'), sk = bf(s, 'Chasm Skulker', 2), sr = inz(s, 'Sol Ring', 'library', 3); costs(s, tg_); cast(s, tg_, 0, n(6, 'Island')); stack_(s); res(s, 'Gearhulk resolved', [Q(s, { t: [ts] })]); stack_(s); res(s, "Gearhulk's trigger resolved", [Q(s, { modes: [/destroy/i], t: [ts, sk] })]); stack_(s); lands(s);
    res(s, "Remora's trigger resolved", [Q(s, { pay: n(4, 'Island') })]); lands(s); cntHands(s); stack_(s); res(s, 'Scorn resolved'); zones(s, 'graveyard'); zones(s, 'exile'); boards(s); next(s, 'end', [Q(s, { t: ['p3'] })]); stack_(s); res(s, "Caretaker's trigger resolved", [Q(s, { t: [sr] })]); zones(s, 'exile'); stack_(s); lands(s); res(s, "Remora's trigger resolved", [Q(s, { pay: false }), Q(s, {}, 1)]); cntHands(s); stack_(s); res(s, 'Sol Ring resolved'); ch(s, sr); zones(s, 'exile'); cntHands(s);
  },
  'R12-018'() {
    const s = new S('R12-018', [{ battlefield: ['The Caretaker', ...n(7, 'Swamp')], hand: ['Insatiable Avarice'], library: [...n(5, 'Island'), 'Counterspell', ...n(5, 'Island')] }, { library: ['Swamp', 'Insatiable Avarice'] }, {}, {}], T8);
    trimLib(s, 0, 11); const av = inz(s, 'Insatiable Avarice', 'hand'), a2 = inz(s, 'Insatiable Avarice', 'library', 1), cs = inz(s, 'Counterspell', 'library'); costs(s, av); cast(s, av, 0, n(5, 'Swamp'), [Q(s, { modes: [[0, 1]], t: ['p0'] })]); lands(s); stack_(s); res(s, 'Avarice resolved', [Q(s, { t: [cs] })]); zone(s, 'hand'); lives(s); cntHands(s); next(s, 'end', [Q(s, { t: ['p1'] })]); stack_(s);
    attempt(s, 'both modes with two Swamps left', () => { res(s, "Caretaker's trigger resolved", [Q(s, { modes: [[0, 1]], t: [a2, 'p0', cs], pay: n(2, 'Swamp') })]); lands(s); stack_(s); return true; }); res(s, "Caretaker's trigger resolved", [Q(s, { modes: [[1]], t: [a2, 'p0'], pay: n(2, 'Swamp') })]); lands(s); zones(s, 'exile'); stack_(s); res(s, "Opp's Avarice resolved"); lives(s); cntHands(s); zone(s, 'hand'); zones(s, 'graveyard'); zones(s, 'exile'); stack_(s); goto_(s, 9, 'upkeep'); cntHands(s); lives(s);
  },
  'R12-023'() {
    const s = new S('R12-023', [{ battlefield: ['Lab Ox', ...n(8, 'Mountain')], hand: ['Blasphemous Act', 'Return the Favor'] }, { battlefield: ['Darksteel Angel', 'Lab Bear', 'Lab Dragon'] }], T8);
    const ba = inz(s, 'Blasphemous Act', 'hand'), rf = inz(s, 'Return the Favor', 'hand'), an = bf(s, 'Darksteel Angel', 1); costs(s, ba); cast(s, ba, 0, n(5, 'Mountain')); lands(s); stack_(s); costs(s, rf); const act = onSt(s, 'Blasphemous Act'); attempt(s, 'Return the Favor, only the change-target mode, for Blasphemous Act', () => cast(s, rf, 0, n(3, 'Mountain'), [Q(s, { modes: [[1]], t: [act] })]));
    cast(s, rf, 0, n(3, 'Mountain'), [Q(s, { modes: [[0]], t: [act] })]); lands(s); stack_(s); res(s, 'Return the Favor resolved'); stack_(s); topOf(s); res(s, 'the copy resolved'); boards(s); zones(s, 'graveyard'); stack_(s); res(s, 'Blasphemous Act resolved'); ch(s, an); boards(s); zones(s, 'graveyard');
  },
  'R12-028'() {
    const s = new S('R12-028', [{ battlefield: ['Mystic Remora', 'Torrential Gearhulk', 'Arcane Signet', ...n(10, 'Island')], hand: ['Consuming Tide', 'Negate'], graveyard: ['Brainstorm'], library: n(6, 'Island') }, { battlefield: ['Mystic Remora', 'Lab Dragon', 'Lab Relic'], hand: n(2, 'Lab Rite') }], T8);
    const mr = bf(s, 'Mystic Remora'), g = bf(s, 'Torrential Gearhulk'), ct = inz(s, 'Consuming Tide', 'hand'), br = inz(s, 'Brainstorm', 'graveyard'), dr = bf(s, 'Lab Dragon', 1), l = s.t.players[0].zones.library.slice(0, 4); costs(s, ct); cast(s, ct, 0, n(4, 'Island')); stack_(s); res(s, "Remora's trigger resolved", [Q(s, { pay: false }), Q(s, {}, 1)]); cntHands(s); stack_(s);
    res(s, 'Consuming Tide resolved', [Q(s, { t: [mr] }), Q(s, { t: [dr] }, 1)]); cntHands(s); zones(s, 'hand'); boards(s); lands(s); costs(s, g); cast(s, g, 0, n(6, 'Island')); stack_(s); res(s, 'Gearhulk resolved', [Q(s, { t: [br] })]); stack_(s); res(s, "Gearhulk's trigger resolved", [Q(s, { t: [br] })]); stack_(s); res(s, 'Brainstorm resolved', [Q(s, { t: [l[2], l[3]], top: [l[2], l[3]] })]); cntHands(s); zones(s, 'exile'); zones(s, 'graveyard'); others(s); zone(s, 'hand');
  },
  'R12-033'() {
    const s = new S('R12-033', [{ battlefield: ['Kobayashi Maru Scenario', 'Island'], hand: ["Tyrant's Scorn"], library: ['Romulus', ...n(3, 'Island')] }, {}, { battlefield: ['Chasm Skulker'] }, { battlefield: ['Lab Dragon'] }], T8);
    const ro = libTop(s), km = bf(s, 'Kobayashi Maru Scenario'), ts = inz(s, "Tyrant's Scorn", 'hand'), sk = bf(s, 'Chasm Skulker', 2), dr = bf(s, 'Lab Dragon', 3); turnOf(s, 0, 'upkeep', [Q(s, { modes: [/draw two/i] })]); stack_(s); res(s, "Scenario's trigger resolved"); zone(s, 'hand'); memo(s, km); goto_(s, 8, 'main1'); zone(s, 'hand'); landQ(s, ro); ch(s, ro); stack_(s); res(s, "Romulus's trigger resolved"); lives(s);
    attempt(s, "Tyrant's Scorn on this turn", () => cast(s, ts, 0, ['Island', `${ro}:B`], [Q(s, { modes: [/return/i], t: [dr] })])); goto_(s, 12, 'upkeep', [Q(s, { modes: [/^(Hail|Return)/i], t: [sk] })]); stack_(s); res(s, "Scenario's trigger resolved"); ch(s, sk); zone(s, 'hand', 2); boards(s); goto_(s, 12, 'main1'); ch(s, ro); lives(s); cast(s, ts, 0, ['Island', `${ro}:B`], [Q(s, { modes: [/return/i], t: [dr] })]); lands(s); lives(s); stack_(s); res(s, 'Scorn resolved'); ch(s, dr); zone(s, 'hand', 3); lives(s); lost(s);
  },
  'R12-038'() {
    const s = new S('R12-038', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['Ankh of Mishra'], hand: ['Mountain'] }, { hand: ['Bloodstained Mire'], library: ['Island', 'Island', 'Island', 'Mountain'] }, {}, {}], T8);
    cmd(s); const mt = inz(s, 'Mountain', 'hand'), bm = inz(s, 'Bloodstained Mire', 'hand', 1), m1 = inz(s, 'Mountain', 'library', 1); landQ(s, mt); stack_(s); res(s, "Ankh's trigger resolved", [Q(s, { t: ['p2'] })]); lives(s); stack_(s); res(s, "Daredevil's trigger resolved"); lives(s); goto_(s, 9, 'main1'); s.act({ kind: 'play_land', seat: 1, iid: bm }, 'plays Bloodstained Mire'); s.replies(); stack_(s);
    use(s, bm, own, 1, []); lives(s); stack_(s); zone(s, 'graveyard', 1); res(s, "Mire's ability resolved", [Q(s, { t: [m1] }, 1)]); ch(s, m1); stack_(s); res(s, 'top Ankh trigger resolved'); lives(s); stack_(s); res(s, 'last Ankh trigger resolved'); lives(s); stack_(s);
  },
  'R12-043'() {
    const s = new S('R12-043', [{ battlefield: ["Sorrow's Path", 'Pumpkin Bombs', 'Daredevil, Fearless Fighter', 'Lab Dragon', 'Lab Ox'], hand: n(2, 'Mountain') }, { battlefield: ['Lab Dragon', 'Lab Ox'] }], T8);
    const sp = bf(s, "Sorrow's Path"), pb = bf(s, 'Pumpkin Bombs'), dd = bf(s, 'Daredevil, Fearless Fighter'), dr = bf(s, 'Lab Dragon'), ox = bf(s, 'Lab Ox'), d2 = bf(s, 'Lab Dragon', 1), o2 = bf(s, 'Lab Ox', 1), m = [...s.t.players[0].zones.hand]; att(s, [dr, ox]); blk(s, [[d2, dr], [o2, ox]]); use(s, sp, other, 0, [], [Q(s, { t: [d2, o2] })]); stack_(s); use(s, pb, other, 0, [], [Q(s, { t: ['p1', ...m] })]); stack_(s); zone(s, 'graveyard');
    res(s, "Bombs' ability resolved", [Q(s, { t: ['p1'] })]); cntHands(s); lives(s); ch(s, pb); stack_(s); res(s, "the land's trigger resolved", [Q(s, { t: ['p1'] })]); lives(s); look(s, dd, dr, ox, d2, o2); stack_(s); res(s, "Daredevil's trigger resolved"); lives(s); stack_(s); res(s, "the land's ability resolved"); combat(s); dmg(s); ch(s, dd); boards(s); zones(s, 'graveyard'); cntHands(s); ch(s, pb);
  },
  'R12-048'() {
    const MJ = 'Mjölnir, Hammer of Thor', s = new S('R12-048', [{ battlefield: ['Descent into Avernus', 'Daredevil, Fearless Fighter', MJ] }, {}], T8);
    const de = bf(s, 'Descent into Avernus'), dd = bf(s, 'Daredevil, Fearless Fighter'), mj = bf(s, MJ); wear(s, mj, dd); ch(s, dd); turnOf(s, 0, 'upkeep'); stack_(s); res(s, "Descent's trigger resolved", [Q(s, { t: ['p1'] })]); ch(s, de); lives(s); boards(s); stack_(s); every(s, 'resolved', Q(s, { t: ['p1'] })); lives(s); people(s); stack_(s);
  },
  'R12-053'() {
    const s = new S('R12-053', [{ battlefield: ["Sorrow's Path", 'Lab Ox', 'Lab Bear'] }, { battlefield: ['Lab Dragon', 'Spear Spewer'] }], T8);
    const sp = bf(s, "Sorrow's Path"), ox = bf(s, 'Lab Ox'), be = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1), ss = bf(s, 'Spear Spewer', 1); att(s, [ox, be]); blk(s, [[dr, ox], [ss, be]]); use(s, sp, other, 0, [], [Q(s, { t: [dr, ss] })]); stack_(s); res(s, "the land's trigger resolved"); lives(s); look(s, ox, be, dr, ss); combat(s); stack_(s); res(s, "the land's ability resolved"); combat(s); look(s, ox, dr, ss); dmg(s); look(s, ox, dr, ss); lives(s); zones(s, 'graveyard');
  },
  'R12-058'() {
    const s = new S('R12-058', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['Batterbone', ...n(10, 'Mountain')], hand: ['Dissection Tools'], library: ['Stick, Fearless Mentor', 'Mountain', 'Blasphemous Act', ...n(4, 'Mountain')] }, {}], T8);
    const dd = cmd(s), [bb, g] = germ(s, 'Batterbone'), dt = inz(s, 'Dissection Tools', 'hand'), st = libTop(s); ch(s, g); cast(s, dt, 0, n(5, 'Mountain')); res(s, 'Tools resolved'); stack_(s); res(s, 'manifest dread resolved', [Q(s, { t: [st] })]); ch(s, st); ch(s, dt); zone(s, 'graveyard'); use(s, dt, eq, 0, [], [Q(s, { t: [dd, g] })]); ch(s, bb); others(s); stack_(s); res(s, "Tools' equip resolved"); look(s, dd, st, bb, dt);
    use(s, bb, eq, 0, n(5, 'Mountain'), [Q(s, { t: [dd] })]); res(s, "Batterbone's equip resolved"); look(s, dd, bb); att(s, [dd]); ch(s, dd); stack_(s); res(s, 'attack trigger resolved', [Q(s, { t: ['p1'] })]); lives(s); zone(s, 'exile'); stack_(s); res(s, 'damage trigger resolved'); lives(s); blk(s); dmg(s); people(s);
  },
  'R12-063'() {
    const s = new S('R12-063', [{ battlefield: ['The Vision', 'Chasm Skulker', ...n(5, 'Island')], hand: [UHURA, 'Brainstorm', 'Sol Ring'], library: ['Island', 'Negate', 'Island', 'Counterspell', ...n(4, 'Island')] }, {}, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }, {}], T8);
    const sk = bf(s, 'Chasm Skulker'), uh = inz(s, UHURA, 'hand'), l = s.t.players[0].zones.library.slice(0, 4); cast(s, uh, 0, n(3, 'Island')); stack_(s); res(s, 'Uhura resolved', [Q(s, { num: 1, opts: [/^1$/] })]); memo(s, uh); stack_(s); cast(s, 'Brainstorm', 0, ['Island'], [Q(s, { modes: [/draw/i] })]); stack_(s); res(s, "Vision's trigger resolved"); cntHands(s); stack_(s); res(s, "Skulker's trigger resolved"); ch(s, sk); stack_(s);
    res(s, 'Brainstorm resolved', [Q(s, { t: [l[0], l[2]], top: [l[0], l[2]] })]); lib(s, 0, 3); zone(s, 'hand'); stack_(s); cast(s, 'Lightning Bolt', 2, ['Mountain'], [Q(s, { t: [sk] }, 2)]); stack_(s); res(s, "Uhura's trigger resolved"); cntHands(s); stack_(s); res(s, "Skulker's new trigger resolved"); ch(s, sk); stack_(s); res(s, 'Bolt resolved'); ch(s, sk); others(s); stack_(s); every(s, 'resolved'); others(s);
    cast(s, 'Sol Ring', 0, ['Island'], [Q(s, { modes: [/indestruct/i] })]); stack_(s); every(s, 'resolved'); boards(s); zone(s, 'hand');
  },
  'R12-068'() {
    const MJ = 'Mjölnir, Hammer of Thor', s = new S('R12-068', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['Eidolon of the Great Revel', ...n(6, 'Mountain')], hand: [MJ, 'Lightning Bolt'] }, { battlefield: ['Lab Ox'] }, {}], T8);
    const dd = cmd(s), ei = bf(s, 'Eidolon of the Great Revel'), mj = inz(s, MJ, 'hand'), ox = bf(s, 'Lab Ox', 1); cast(s, mj, 0, n(4, 'Mountain')); stack_(s); res(s, 'Mjölnir resolved', [Q(s, { t: [ox] })]); stack_(s); res(s, "Mjölnir's trigger resolved"); ch(s, ox); use(s, mj, eq, 0, ['Mountain'], [[/target/i, firstTry(s, 'Eidolon as the creature to equip', [ei], [dd]), 0], Q(s, { t: [dd] })]); stack_(s); res(s, 'equip resolved'); look(s, mj, dd);
    cast(s, 'Lightning Bolt', 0, ['Mountain'], [Q(s, { t: ['p2'] })]); stack_(s); res(s, "Eidolon's trigger resolved", [Q(s, { t: ['p1'] })]); lives(s); stack_(s); res(s, "Daredevil's trigger resolved"); lives(s); stack_(s); res(s, 'Bolt resolved'); lives(s); stack_(s);
  },
  'R12-073'() {
    const s = new S('R12-073', [{ battlefield: ['Furnace of Rath', 'Repercussion', ...n(5, 'Mountain')], hand: ['Shatterskull Smashing'] }, { battlefield: ['Lab Ox', 'Lab Bear'] }], T8);
    const sm = inz(s, 'Shatterskull Smashing', 'hand'), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1); costs(s, sm, 0, { x: 3 }); cast(s, sm, 0, n(5, 'Mountain'), [Q(s, { num: 3, t: [ox, be], div: (l) => (/Ox/.test(l) ? 2 : 1) })], { x: 3 }); lands(s); stack_(s); topOf(s); res(s, 'Smashing resolved', [Q(s, { order: [/Bear/i] })]); zones(s, 'graveyard'); lives(s); stack_(s); topOf(s); every(s, 'resolved'); lives(s); stack_(s);
  },
  'R12-078'() {
    const RE = "U.S.S. Reliant, From Hell's Heart", s = new S('R12-078', [{ battlefield: [...n(3, 'Island'), ...n(2, 'Swamp')], hand: ['Mystic Sanctuary', RE], graveyard: [UHURA, 'Counterspell'] }, { battlefield: ['Island', 'Swamp'], hand: ["Tyrant's Scorn"] }], T8);
    const ms = inz(s, 'Mystic Sanctuary', 'hand'), re = inz(s, RE, 'hand'), uh = inz(s, UHURA, 'graveyard'), cs = inz(s, 'Counterspell', 'graveyard'); landQ(s, ms, [Q(s, { t: [cs] })]); ch(s, ms); stack_(s); res(s, "Sanctuary's trigger resolved", [Q(s, { t: [cs] })]); lib(s, 0, 3); cast(s, re, 0, [...n(2, 'Swamp'), 'Island', `${ms}:U`]); lands(s); res(s, 'Reliant resolved', [Q(s, { t: [uh] })]); ch(s, re); stack_(s); res(s, "Reliant's trigger resolved", [Q(s, { num: 2, opts: [/^2$/] })]); ch(s, uh); memo(s, uh);
    cast(s, "Tyrant's Scorn", 1, ['Island', 'Swamp'], [Q(s, { modes: [/destroy/i], t: [uh] }, 1)]); stack_(s); res(s, "Uhura's trigger resolved"); zone(s, 'hand'); stack_(s); res(s, 'Scorn resolved'); ch(s, uh); zones(s, 'exile'); zones(s, 'graveyard');
  },
  'R12-083'() {
    const MJ = 'Mjölnir, Hammer of Thor', s = new S('R12-083', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ["Fogwell's Gym", ...n(4, 'Mountain')], hand: [MJ], library: ['Mountain'] }, { battlefield: ['Lab Ox'] }], T8);
    const dd = cmd(s), gy = bf(s, "Fogwell's Gym"), mj = inz(s, MJ, 'hand'), ox = bf(s, 'Lab Ox', 1), mt = libTop(s); cast(s, mj, 0, n(4, 'Mountain')); res(s, 'Mjölnir resolved', [Q(s, { t: [ox] })]); res(s, "Mjölnir's trigger resolved"); ch(s, ox); use(s, mj, eq, 0, [`${gy}:R`], [Q(s, { t: [dd, 'p1'] })]); lives(s); stack_(s); res(s, 'top resolved'); lives(s); stack_(s); res(s, 'equip resolved'); look(s, mj, dd);
    att(s, [dd]); stack_(s); res(s, 'attack trigger resolved'); zone(s, 'exile'); lives(s); stack_(s); blk(s); dmg(s); people(s); next(s, 'main2'); drops(s); landQ(s, mt); ch(s, mt); drops(s);
  },
  'R12-088'() {
    const MJ = 'Mjölnir, Hammer of Thor', VA = 'Valakut, the Molten Pinnacle', s = new S('R12-088', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['Repercussion', 'Lab Dragon', VA, ...n(5, 'Mountain')], hand: [MJ, 'Mountain'] }, {}, { battlefield: ['Lab Ox'] }, {}], T8);
    const dd = cmd(s), dr = bf(s, 'Lab Dragon'), mj = inz(s, MJ, 'hand'), mt = inz(s, 'Mountain', 'hand'), ox = bf(s, 'Lab Ox', 2); cast(s, mj, 0, n(4, 'Mountain')); res(s, 'Mjölnir resolved', [Q(s, { t: [ox] })]); res(s, "Mjölnir's trigger resolved"); ch(s, ox); stack_(s); res(s, "Repercussion's trigger resolved"); lives(s); use(s, mj, eq, 0, ['Mountain'], [Q(s, { t: [dd] })]); res(s, 'equip resolved'); look(s, mj, dd); lands(s);
    landQ(s, mt, [Q(s, { t: [dr] })]); stack_(s); topOf(s); res(s, "Valakut's trigger resolved", [Q(s, {})]); ch(s, dr); stack_(s); res(s, "Repercussion's trigger resolved", [Q(s, { t: ['p3'] })]); lives(s); stack_(s); res(s, "Daredevil's trigger resolved"); lives(s); stack_(s);
  },
  'R12-093'() {
    const s = new S('R12-093', [{ battlefield: ['Ojer Pakpatiq, Deepest Epoch', 'Island'], hand: ['Perfected Theory'] }, { battlefield: ['Lab Dragon', 'Batterbone'] }], T8);
    const oj = bf(s, 'Ojer Pakpatiq, Deepest Epoch'), pt = inz(s, 'Perfected Theory', 'hand'), dr = bf(s, 'Lab Dragon', 1); wear(s, bf(s, 'Batterbone', 1), dr, 1); their(s, 1, 'beginning_of_combat'); look(s, oj, dr); att(s, [dr], 0); blk(s, [[oj, dr]]); cast(s, pt, 0, ['Island'], [Q(s, { modes: [/1\/1/], t: [dr] })]); stack_(s); res(s, "Ojer's trigger resolved"); stack_(s); res(s, 'Perfected Theory resolved'); ch(s, dr); zones(s, 'exile'); zone(s, 'graveyard'); dmg(s); look(s, oj, dr);
    goto_(s, 10, 'upkeep'); stack_(s); lives(s); res(s, 'rebound trigger resolved', [Q(s, { modes: [/4\/5/], t: [oj] })]); stack_(s); lands(s); every(s, 'resolved'); ch(s, oj); zone(s, 'graveyard'); zone(s, 'exile');
  },
  'R12-098'() {
    const s = new S('R12-098', [{ battlefield: ['Scotty, Miracle Worker', 'Lab Bear', ...n(2, 'Island')], hand: ['You See a Guard Approach'] }, { battlefield: ['Lab Dragon', 'Island', 'Swamp'], hand: ["Tyrant's Scorn"] }], T8);
    const sc = bf(s, 'Scotty, Miracle Worker'), be = bf(s, 'Lab Bear'), gu = inz(s, 'You See a Guard Approach', 'hand'), dr = bf(s, 'Lab Dragon', 1); cast(s, gu, 0, ['Island'], [Q(s, { modes: [/tap/i], t: [dr] })]); res(s, 'Guard Approach resolved'); ch(s, dr); ch(s, gu); cast(s, "Tyrant's Scorn", 1, ['Island', 'Swamp'], [Q(s, { modes: [/destroy/i], t: [sc] }, 1)]); stack_(s); prio(s, 0); costs(s, gu); attempt(s, 'the same casting with Scotty as the only creature (Lab Bear put into the hand by set-up for this try)', () => { s.setup({ type: 'move', seat: 0, iids: [be], to: 'hand' }); return cast(s, gu, 0, ['Island'], [Q(s, { modes: [/hexproof/i], t: [sc] })], { alt: 'beam me up', altCost: '{U}' }, 'graveyard'); });
    cast(s, gu, 0, ['Island'], [Q(s, { modes: [/hexproof/i], t: [sc, be] })], otherWay(s, gu), 'graveyard'); ch(s, be); stack_(s); every(s, 'resolved'); ch(s, sc); zones(s, 'graveyard'); zones(s, 'exile'); zone(s, 'hand'); costs(s, gu);
  },
  'R12-103'() {
    const RE = "U.S.S. Reliant, From Hell's Heart", GR = 'Graviton, Fundamental Force', s = new S('R12-103', [{ battlefield: [RE, 'Lab Ox', ...n(3, 'Swamp'), 'Island'], hand: ["Archenemy's Charm", 'You See a Guard Approach'], graveyard: [GR] }, { battlefield: ['Lab Bear', 'Plains'], hand: ['Swords to Plowshares'] }], T8);
    const re = bf(s, RE), ox = bf(s, 'Lab Ox'), ac = inz(s, "Archenemy's Charm", 'hand'), gr = inz(s, GR, 'graveyard'), be = bf(s, 'Lab Bear', 1); counters(s, re, 'charge', 8); ch(s, re); attempt(s, "Archenemy's Charm, counter mode, on Reliant before the station ability", () => cast(s, ac, 0, n(3, 'Swamp'), [Q(s, { modes: [/counter/i], t: [re] })])); use(s, re, other, 0, [], [Q(s, { t: [ox] })]); stack_(s); res(s, 'station resolved'); ch(s, re);
    cast(s, ac, 0, n(3, 'Swamp'), [Q(s, { modes: [/counter/i], t: [re] })]); res(s, 'Charm resolved'); ch(s, re); att(s, [re]); cast(s, 'Swords to Plowshares', 1, ['Plains'], [Q(s, { t: [re] }, 1)]); cast(s, 'You See a Guard Approach', 0, ['Island'], [Q(s, { modes: [/hexproof/i], t: [re] })]); stack_(s); every(s, 'resolved'); ch(s, re); zones(s, 'graveyard'); tryBlk(s, 'Lab Bear blocks Reliant', [[be, re]]); blk(s); dmg(s, [Q(s, { t: [gr] })]); stack_(s); res(s, "Reliant's trigger resolved"); ch(s, gr); lives(s);
  },
  'R12-108'() {
    const s = new S('R12-108', [{ battlefield: ['Eidolon of the Great Revel', ...n(7, 'Mountain')], hand: ['Batterbone'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }, { battlefield: n(2, 'Mountain'), hand: ['Abrade'] }, {}], T8);
    const ei = bf(s, 'Eidolon of the Great Revel'), bb = inz(s, 'Batterbone', 'hand'); cast(s, bb, 0, n(2, 'Mountain')); stack_(s); res(s, "Eidolon's trigger resolved"); lives(s); res(s, 'Batterbone resolved'); stack_(s); res(s, 'living weapon resolved'); others(s); use(s, bb, eq, 0, n(5, 'Mountain'), [Q(s, { t: [ei] })]); res(s, 'equip resolved'); others(s); zones(s, 'graveyard'); goto_(s, 9, 'main1'); lives(s); cast(s, 'Lightning Bolt', 1, ['Mountain'], [Q(s, { t: [ei] }, 1)]); stack_(s);
    cast(s, 'Abrade', 2, n(2, 'Mountain'), [Q(s, { modes: [/artifact/i], t: [bb] }, 2)]); stack_(s); down1(s, 'resolved', [], () => { lives(s); ch(s, ei); }); zones(s, 'graveyard'); lives(s);
  },
  'R12-113'() {
    const s = new S('R12-113', [{ battlefield: ["Umezawa's Jitte", 'Lab Bear', 'Lab Ox', 'Talisman of Dominance', 'Island'] }, { battlefield: ['Lab Ox'] }], T8);
    const ji = bf(s, "Umezawa's Jitte"), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox'), ta = bf(s, 'Talisman of Dominance'), o2 = bf(s, 'Lab Ox', 1); counters(s, ji, 'charge', 2); wear(s, ji, be); abs(s, ji); const P = Q(s, { modes: [/\+2\/\+2/, /\+2\/\+2/] }); use(s, ji, eq, 0, ['Island', `${ta}:B`], [Q(s, { t: [ox] })]); lives(s); stack_(s); use(s, ji, own, 0, [], [P]); ch(s, ji); stack_(s); res(s, 'pump resolved', [P]); look(s, be, ox); stack_(s); res(s, 'equip resolved'); look(s, ji, be, ox);
    att(s, [be, ox]); blk(s, [[o2, ox]]); const P2 = Q(s, { modes: [/\+2\/\+2/, /\+2\/\+2/] }); use(s, ji, own, 0, [], [P2]); stack_(s); res(s, 'pump resolved', [P2]); look(s, ji, be, ox); dmg(s); stack_(s); every(s, 'resolved'); look(s, ji, be, ox, o2); lives(s); goto_(s, 9, 'upkeep'); look(s, ji, be, ox);
  },
  'R12-118'() {
    const s = new S('R12-118', [{ battlefield: ['Creeping Tar Pit', ...n(2, 'Island'), ...n(4, 'Swamp')] }, { battlefield: ['Lab Ox', 'Island'], hand: ['Perfected Theory'] }], T8);
    const tp = bf(s, 'Creeping Tar Pit'), ox = bf(s, 'Lab Ox', 1); next(s, 'beginning_of_combat'); use(s, tp, own, 0, ['Island', ...n(2, 'Swamp')]); stack_(s); res(s, 'Tar Pit animated'); ch(s, tp); att(s, [tp]); tryBlk(s, 'Lab Ox blocks the Tar Pit', [[ox, tp]]); blk(s); cast(s, 'Perfected Theory', 1, ['Island'], [Q(s, { modes: [/1\/1/], t: [tp] }, 1)]); stack_(s); res(s, 'Perfected Theory resolved'); ch(s, tp);
    use(s, tp, own, 0, ['Island', ...n(2, 'Swamp')]); lands(s); stack_(s); res(s, 'Tar Pit animated again'); ch(s, tp); combat(s); dmg(s); goto_(s, 9, 'upkeep'); ch(s, tp); lives(s);
  },
  'R12-123'() {
    const s = new S('R12-123', [{ battlefield: ['The Caretaker', 'The Vision', 'Creeping Tar Pit', ...n(2, 'Island'), ...n(2, 'Swamp')], hand: ['Brainstorm'], library: n(8, 'Island') }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Ox'], library: ['Swamp', 'Sol Ring'] }], T8);
    const ca = bf(s, 'The Caretaker'), v = bf(s, 'The Vision'), tp = bf(s, 'Creeping Tar Pit'), o1 = bf(s, 'Lab Ox', 1), o2 = bf(s, 'Lab Ox', 2), sr = inz(s, 'Sol Ring', 'library', 2), l = s.t.players[0].zones.library.slice(0, 3); next(s, 'beginning_of_combat'); use(s, tp, own, 0, ['Island', ...n(2, 'Swamp')]); stack_(s); res(s, 'Tar Pit animated'); ch(s, tp); att(s, [[v, 1], [tp, 1], [ca, 2]]); look(s, v, tp, ca);
    cast(s, 'Brainstorm', 0, ['Island'], [Q(s, { modes: [/double/i] })]); stack_(s); res(s, "Vision's trigger resolved"); ch(s, v); res(s, 'Brainstorm resolved', [Q(s, { t: [l[1], l[2]], top: [l[1], l[2]] })]); cntHands(s); tryBlk(s, "Opp's Lab Ox blocks The Vision", [[o1, v]]); tryBlk(s, "Opp's Lab Ox blocks the Tar Pit", [[o1, tp]]); blk(s, [[o2, ca]]); dmg(s); dmg(s); look(s, ca, v, tp, o2);
    next(s, 'end', [Q(s, { t: ['p2'] })]); stack_(s); cntHands(s); res(s, "Caretaker's trigger resolved", [Q(s, { t: [sr], modes: [/draw/i] })]); zones(s, 'exile'); stack_(s); res(s, "Vision's trigger resolved"); cntHands(s); stack_(s); res(s, 'Sol Ring resolved'); ch(s, sr); zones(s, 'exile');
  },
  'R12-128'() {
    const s = new S('R12-128', [{ battlefield: ['Hullbreaker Horror', 'Chrome Host Seedshark', "Umezawa's Jitte", ...n(3, 'Island')], hand: ['Brainstorm'], library: n(5, 'Island') }, { battlefield: ['Lab Dragon'] }], T8);
    const sh = bf(s, 'Chrome Host Seedshark'), ji = bf(s, "Umezawa's Jitte"), dr = bf(s, 'Lab Dragon', 1), l = s.t.players[0].zones.library.slice(0, 3); wear(s, ji, sh); att(s, [sh]); blk(s, [[dr, sh]]); cast(s, 'Brainstorm', 0, ['Island'], [Q(s, { order: [/Seedshark/i], modes: [/nonland permanent/i], t: [dr] })]); stack_(s); res(s, "Horror's trigger resolved"); ch(s, dr); combat(s); stack_(s); res(s, "Seedshark's trigger resolved"); others(s); stack_(s); res(s, 'Brainstorm resolved', [Q(s, { t: [l[1], l[2]], top: [l[1], l[2]] })]);
    combat(s); dmg(s); stack_(s); ch(s, ji); ch(s, sh); next(s, 'main2'); const inc = tk(s, 'Incubator')[0]; ch(s, inc); abs(s, inc); use(s, inc, other, 0, n(2, 'Island')); stack_(s); res(s, 'transformed'); ch(s, inc);
  },
  'R12-133'() {
    const s = new S('R12-133', [{ battlefield: ['Lab Dragon', 'Shadowspear', 'Lab Ox'] }, { battlefield: ['Platinum Angel'] }], T8);
    life(s, 1, 3); const dr = bf(s, 'Lab Dragon'), ox = bf(s, 'Lab Ox'), sh = bf(s, 'Shadowspear'), an = bf(s, 'Platinum Angel', 1); wear(s, sh, dr); ch(s, dr); att(s, [dr, ox]); blk(s, [[an, dr]]); dmg(s, [Q(s, {}), [/divide/i, div2(s, 'only 3 to Platinum Angel and 3 to Opp', (l) => 3, (l) => (/Angel/.test(l) ? 4 : 2)), 0]].reverse()); ch(s, dr); ch(s, an); lives(s); lost(s); who(s); s.note(`the game as the table holds it: ${JSON.stringify({ over: s.t.over ?? null, winner: s.t.winner ?? null, status: s.t.status ?? null })}`);
  },
  'R12-138'() {
    const s = new S('R12-138', [{ battlefield: ['Stick, Fearless Mentor', ...n(4, 'Mountain')], hand: ['Orcish Cannonade'], library: ['Mountain', 'Lightning Bolt', ...n(4, 'Mountain')] }, { battlefield: ['Lab Ox'] }], T8);
    const st = bf(s, 'Stick, Fearless Mentor'), ox = bf(s, 'Lab Ox', 1), lb = inz(s, 'Lightning Bolt', 'library'); att(s, [st]); blk(s, [[ox, st]]); dmg(s); look(s, st, ox); stack_(s); cast(s, 'Orcish Cannonade', 0, n(3, 'Mountain'), [Q(s, { t: [ox] })]); stack_(s); res(s, 'top resolved', [Q(s, {})]); lives(s); ch(s, ox); zone(s, 'hand'); stack_(s); res(s, 'next resolved', [Q(s, {})]); zone(s, 'hand'); zone(s, 'exile'); lives(s); ch(s, ox); stack_(s); combat(s); dmg(s); ch(s, st);
    next(s, 'main2'); offered(s, lb); costs(s, lb); cast(s, lb, 0, ['Mountain'], [Q(s, { t: ['p1'] })], {}, 'exile'); stack_(s); every(s, 'resolved'); ch(s, lb); zones(s, 'graveyard');
  },
  'R12-143'() {
    const EG = 'Elim Garak, Simple Tailor', GR = 'Graviton, Fundamental Force', s = new S('R12-143', [{ battlefield: [EG, GR, 'Island'], hand: ['Brainstorm'], library: n(8, 'Island') }, { battlefield: ['Lab Dragon', 'Lab Ox'] }], T8);
    const eg = bf(s, EG), l = s.t.players[0].zones.library.slice(0, 4), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); turnOf(s, 0, 'draw'); cntHands(s); stack_(s); goto_(s, 8, 'main1'); next(s, 'beginning_of_combat'); cast(s, 'Brainstorm', 0, ['Island']); stack_(s); res(s, 'Brainstorm resolved', [Q(s, { t: [l[2], l[3], eg], top: [l[2], l[3]], modes: [/flying/i] })]); cntHands(s); stack_(s); topOf(s); res(s, 'top resolved'); lives(s); stack_(s); res(s, 'next resolved'); ch(s, eg); stack_(s);
    att(s, [eg]); tryBlk(s, 'Lab Dragon alone blocks', [[dr, eg]]); tryBlk(s, 'Lab Ox alone blocks', [[ox, eg]]); tryBlk(s, 'both block', [[dr, eg], [ox, eg]]); blk(s); dmg(s); lives(s);
  },
  'R12-148'() {
    const EG = 'Elim Garak, Simple Tailor', GR = 'Graviton, Fundamental Force', s = new S('R12-148', [{ battlefield: [EG, GR, ...n(3, 'Island'), 'Swamp'], hand: ['Mystic Sanctuary', 'Brainstorm'], graveyard: ["Tyrant's Scorn"], library: n(8, 'Island') }, { battlefield: ['Lab Dragon', 'Lab Ox', 'Lab Bear'] }], T8);
    const eg = bf(s, EG), ms = inz(s, 'Mystic Sanctuary', 'hand'), ts = inz(s, "Tyrant's Scorn", 'graveyard'), l = s.t.players[0].zones.library.slice(0, 4), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1); turnOf(s, 0, 'draw'); cntHands(s); stack_(s); goto_(s, 8, 'main1'); landQ(s, ms, [Q(s, { t: [ts] })]); ch(s, ms); stack_(s); res(s, "Sanctuary's trigger resolved", [Q(s, { t: [ts] })]); lib(s, 0, 3); stack_(s);
    cast(s, 'Brainstorm', 0, ['Island']); res(s, 'Brainstorm resolved', [Q(s, { t: [l[1], l[2], dr], top: [l[1], l[2]], modes: [/^Tap|tap target/i] })]); zone(s, 'hand'); stack_(s); res(s, 'top resolved'); lives(s); stack_(s); res(s, 'next resolved'); ch(s, dr); att(s, [eg]); cast(s, ts, 0, ['Island', 'Swamp'], [Q(s, { modes: [/return/i], t: [ox] })]); stack_(s); res(s, 'top resolved'); lives(s); stack_(s); res(s, 'next resolved'); zone(s, 'hand', 1);
    tryBlk(s, 'Lab Bear alone blocks', [[be, eg]]); blk(s); dmg(s); lives(s);
  },
  'R12-153'() {
    const s = new S('R12-153', [{ battlefield: ['Zo-Zu the Punisher', 'Mountain'], hand: ['Red Elemental Blast'] }, { battlefield: [...n(2, 'Island'), 'Swamp'], hand: ['Island', "Tyrant's Scorn", 'Negate'] }], T8);
    their(s); const zz = bf(s, 'Zo-Zu the Punisher'), is = inz(s, 'Island', 'hand', 1), rb = inz(s, 'Red Elemental Blast', 'hand'); s.act({ kind: 'play_land', seat: 1, iid: is }, 'plays Island'); s.replies(); stack_(s); cast(s, "Tyrant's Scorn", 1, ['Island', 'Swamp'], [Q(s, { modes: [/destroy/i], t: [zz] }, 1)]); stack_(s); const ts = onSt(s, "Tyrant's Scorn"); attempt(s, 'Red Elemental Blast, destroy mode, for Zo-Zu', () => cast(s, rb, 0, ['Mountain'], [Q(s, { modes: [/destroy/i], t: [zz] })]));
    cast(s, rb, 0, ['Mountain'], [Q(s, { modes: [/counter/i], t: [ts] })]); stack_(s); cast(s, 'Negate', 1, n(2, 'Island'), [Q(s, { t: [onSt(s, 'Red Elemental Blast')] }, 1)]); lands(s, 1); stack_(s); every(s, 'resolved'); zones(s, 'graveyard'); lives(s);
  },
  'R12-158'() {
    const s = new S('R12-158', [{ battlefield: n(5, 'Mountain'), hand: ['Spicy Oatmeal Pizza'] }, { battlefield: n(3, 'Mountain'), hand: ['Redirect Lightning'] }], T8);
    const pz = inz(s, 'Spicy Oatmeal Pizza', 'hand'), rl = inz(s, 'Redirect Lightning', 'hand', 1); cast(s, pz, 0, n(3, 'Mountain')); res(s, 'Pizza resolved', [Q(s, { t: ['p1'] })]); stack_(s); const tr = onSt(s, 'Spicy Oatmeal Pizza'); use(s, pz, own, 0, n(2, 'Mountain')); stack_(s); ch(s, pz); res(s, "the Pizza's own ability resolved"); lives(s); stack_(s); prio(s, 1); costs(s, rl, 1); cast(s, rl, 1, n(3, 'Mountain'), [Q(s, { t: [tr], opts: [/\{2\}/], pay: true }, 1)]); lands(s, 1); lives(s); stack_(s);
    res(s, 'Redirect Lightning resolved', [Q(s, { t: ['p0'] }, 1)]); topOf(s); res(s, 'enters trigger resolved'); lives(s); zones(s, 'graveyard');
  },
  'R12-163'() {
    const s = new S('R12-163', [{ battlefield: ['Archmage Emeritus', ...n(3, 'Island'), 'Swamp'], hand: ['Mystic Sanctuary', 'Ponder'], graveyard: ['Drown in the Loch'], library: n(8, 'Island') }, { battlefield: ['The Vision'] }, { battlefield: n(2, 'Island'), hand: ['Counterspell'], graveyard: ['Island', 'Swamp'] }], T8);
    const ms = inz(s, 'Mystic Sanctuary', 'hand'), dl = inz(s, 'Drown in the Loch', 'graveyard'), v = bf(s, 'The Vision', 1); landQ(s, ms, [Q(s, { t: [dl] })]); ch(s, ms); stack_(s); res(s, "Sanctuary's trigger resolved", [Q(s, { t: [dl] })]); lib(s, 0, 3); cast(s, 'Ponder', 0, ['Island']); stack_(s); res(s, "Emeritus's trigger resolved"); zone(s, 'hand'); stack_(s); cast(s, 'Counterspell', 2, n(2, 'Island'), [Q(s, { t: [onSt(s, 'Ponder')] }, 2)]); stack_(s); const cs = onSt(s, 'Counterspell');
    attempt(s, 'Drown in the Loch, destroy mode, for The Vision', () => cast(s, dl, 0, [`${ms}:U`, 'Swamp'], [Q(s, { modes: [/destroy/i], t: [v] })])); cast(s, dl, 0, [`${ms}:U`, 'Swamp'], [Q(s, { modes: [/counter/i], t: [cs] })]); stack_(s); lands(s); res(s, "Emeritus's trigger resolved"); cntHands(s); stack_(s); res(s, 'Drown resolved'); zones(s, 'graveyard'); stack_(s); res(s, 'Ponder resolved', [ponder]); zone(s, 'hand'); cntHands(s); zones(s, 'graveyard');
  },
  'R12-168'() {
    const TA = 'T-45 Power Armor', s = new S('R12-168', [{ battlefield: ['Lab Ox', 'Mountain'], hand: ['Redirect Lightning'] }, {}, { battlefield: ['Lab Dragon', 'Lab Elf', ...n(5, 'Mountain')], hand: [TA] }], T8);
    their(s, 2); const ox = bf(s, 'Lab Ox'), dr = bf(s, 'Lab Dragon', 2), el = bf(s, 'Lab Elf', 2), ta = inz(s, TA, 'hand', 2), rl = inz(s, 'Redirect Lightning', 'hand'); tapd(s, el); cast(s, ta, 2, n(2, 'Mountain')); res(s, 'Power Armor resolved'); stack_(s); res(s, 'enters trigger resolved'); people(s); use(s, ta, eq, 2, n(3, 'Mountain'), [Q(s, { t: [dr] }, 2)]); stack_(s); topOf(s); const eqp = onSt(s, TA); prio(s, 0); costs(s, rl);
    cast(s, rl, 0, ['Mountain'], [Q(s, { t: [eqp], opts: [/5 life/i] })]); lives(s); lands(s); stack_(s); res(s, 'Redirect Lightning resolved', [Q(s, { t: [el] })]); topOf(s); res(s, 'equip resolved'); look(s, ta, el, dr); goto_(s, 11, 'main1'); goto_(s, 12, 'main1'); goto_(s, 13, 'upkeep'); look(s, el, dr); lands(s, 2); people(s); stack_(s); res(s, 'upkeep trigger resolved', [Q(s, { t: [el], modes: [/menace/i], opts: [/menace/i] }, 2)]); ch(s, el); people(s); stack_(s);
  },
  'R12-173'() {
    const s = new S('R12-173', [{ battlefield: ['Heartless Hidetsugu', 'Batterskull', ...n(8, 'Mountain')] }, { battlefield: n(2, 'Swamp'), hand: ['Infernal Grasp'] }], T8);
    life(s, 1, 39); const hh = bf(s, 'Heartless Hidetsugu'), [bs] = germ(s, 'Batterskull'); others(s); use(s, bs, eq, 0, n(5, 'Mountain'), [Q(s, { t: [hh] })]); res(s, 'equip resolved'); others(s); use(s, hh, own, 0, []); stack_(s); cast(s, 'Infernal Grasp', 1, n(2, 'Swamp'), [Q(s, { t: [hh] }, 1)]); stack_(s); res(s, 'Grasp resolved'); lives(s); ch(s, bs); ch(s, hh); stack_(s); res(s, "Hidetsugu's ability resolved"); lives(s);
    abs(s, bs); use(s, bs, own, 0, n(3, 'Mountain')); stack_(s); res(s, 'return ability resolved'); zone(s, 'hand'); zones(s, 'graveyard'); lives(s);
  },
  'R12-178'() {
    const s = new S('R12-178', [{ command: ['Seven of Nine'], battlefield: ['Metallurgic Summonings', 'Sol Ring', 'Arcane Signet', 'Talisman of Dominance', 'Lab Relic', ...n(5, 'Island')], hand: ['Deadly Rollick'], graveyard: ['Ponder'] }, { battlefield: ['Lab Dragon', ...n(2, 'Mountain')], hand: ['Abrade'] }], T8);
    cmd(s); const me = bf(s, 'Metallurgic Summonings'), lr = bf(s, 'Lab Relic'), ro = inz(s, 'Deadly Rollick', 'hand'), dr = bf(s, 'Lab Dragon', 1); attempt(s, "Summonings' last ability with five artifacts", () => use(s, me, own, 0, n(5, 'Island'))); costs(s, ro); cast(s, ro, 0, [], [Q(s, { t: [dr] })], otherWay(s, ro)); stack_(s); res(s, "Summonings' trigger resolved"); others(s); stack_(s); res(s, 'Rollick resolved'); ch(s, dr); zones(s, 'graveyard');
    use(s, me, own, 0, n(5, 'Island')); ch(s, me); lands(s); stack_(s); cast(s, 'Abrade', 1, n(2, 'Mountain'), [Q(s, { modes: [/artifact/i], t: [lr] }, 1)]); stack_(s); res(s, 'Abrade resolved'); ch(s, lr); stack_(s); res(s, "Summonings' ability resolved"); zones(s, 'hand'); zones(s, 'graveyard'); zones(s, 'exile'); others(s);
  },
  'R12-183'() {
    const s = new S('R12-183', [{ battlefield: ['Black Market Connections', ...n(6, 'Island')], hand: ['Sublime Epiphany', 'Chasm Skulker'], library: n(6, 'Island') }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], T8);
    const was = [...s.t.players[0].zones.hand], sk = inz(s, 'Chasm Skulker', 'hand'), se = inz(s, 'Sublime Epiphany', 'hand'); turnOf(s, 0, 'draw'); undraw(s, was); toBf(s, sk); s.note('runner: Chasm Skulker is put onto the battlefield by set-up only now, so that the draw of the turn gives it no counter'); ch(s, sk); cntHands(s); goto_(s, 8, 'main1', [Q(s, { modes: [[/Treasure/i, /Draw a card/i]] })]); stack_(s); topOf(s); res(s, "Connections' trigger resolved"); lives(s); cntHands(s); others(s); stack_(s); res(s, "Skulker's trigger resolved"); ch(s, sk);
    cast(s, 'Swords to Plowshares', 1, ['Plains'], [Q(s, { t: [sk] }, 1)]); cast(s, se, 0, n(6, 'Island'), [Q(s, { modes: [[2, 3, 4]], t: [sk, sk, 'p0'] })]); lands(s); stack_(s); topOf(s); res(s, 'Epiphany resolved'); ch(s, sk); others(s); cntHands(s); stack_(s); res(s, "the token's trigger resolved"); others(s); stack_(s); res(s, 'Swords'); lives(s); others(s); zone(s, 'hand'); cntHands(s); zones(s, 'graveyard'); zones(s, 'exile');
  },
  'R12-188'() {
    const s = new S('R12-188', [{ battlefield: ['Resurrection Orb', ...n(6, 'Mountain')], hand: ['Cemetery Gatekeeper', 'Mountain', 'Lightning Bolt'] }, { battlefield: n(2, 'Mountain'), hand: ['Abrade'], graveyard: ['Mountain', 'Lightning Bolt'] }], T8);
    const ro = bf(s, 'Resurrection Orb'), cg = inz(s, 'Cemetery Gatekeeper', 'hand'), mt = inz(s, 'Mountain', 'hand'), lb = inz(s, 'Lightning Bolt', 'hand'), gm = inz(s, 'Mountain', 'graveyard', 1), gb = inz(s, 'Lightning Bolt', 'graveyard', 1); cast(s, cg, 0, n(2, 'Mountain')); res(s, 'Gatekeeper resolved', [Q(s, { t: [gb] })]); topOf(s); res(s, 'enters trigger resolved', [Q(s, { t: [gb] })]); zones(s, 'exile'); use(s, ro, eq, 0, n(4, 'Mountain'), [Q(s, { t: [cg] })]); res(s, 'equip resolved'); look(s, cg, ro);
    goto_(s, 9, 'main1'); cast(s, 'Abrade', 1, n(2, 'Mountain'), [Q(s, { modes: [/damage/i], t: [cg] }, 1)]); stack_(s); res(s, "Gatekeeper's trigger resolved"); lives(s); res(s, 'Abrade resolved'); ch(s, cg); ch(s, ro); stack_(s); next(s, 'end'); stack_(s); res(s, "the Orb's trigger resolved", [Q(s, { t: [gm] })]); ch(s, cg); ch(s, ro); stack_(s); res(s, 'enters trigger resolved', [Q(s, { t: [gm] })]); zones(s, 'exile'); zones(s, 'graveyard');
    goto_(s, 10, 'main1'); lives(s); landQ(s, mt); stack_(s); res(s, "Gatekeeper's trigger resolved"); lives(s); cast(s, lb, 0, ['Mountain'], [Q(s, { t: ['p1'] })]); stack_(s); every(s, 'resolved'); lives(s);
  },
  'R12-193'() {
    const MJ = 'Mjölnir, Hammer of Thor', s = new S('R12-193', [{ battlefield: ['Darksteel Angel', 'Heartless Hidetsugu', MJ, 'Mountain'] }, {}, {}, {}], T8);
    life(s, 1, 37); life(s, 3, 22); const hh = bf(s, 'Heartless Hidetsugu'), mj = bf(s, MJ); use(s, mj, eq, 0, ['Mountain'], [Q(s, { t: [hh] })]); res(s, 'equip resolved'); look(s, hh, mj); use(s, hh, own, 0, []); stack_(s); res(s, "Hidetsugu's ability resolved"); lives(s); lost(s); who(s); boards(s); goto_(s, 9, 'main1'); lives(s); lost(s); who(s);
  },
  'R12-198'() {
    const VI = 'Vision, Synthezoid Avenger', s = new S('R12-198', [{ command: ['Seven of Nine'], battlefield: [VI, 'Arcane Signet', 'Island'], hand: ['Counterspell'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }, { battlefield: ['Island'], hand: ['Ponder'] }], T8);
    their(s, 2); const vi = bf(s, VI), sg = bf(s, 'Arcane Signet'); abs(s, sg); attempt(s, 'red mana from Arcane Signet', () => { prio(s, 0); const ok = use(s, sg, mana, 0, [], [], { color: 'R' }); float(s); return ok; }); cast(s, 'Ponder', 2, ['Island']); stack_(s); cast(s, 'Counterspell', 0, ['Island', `${sg}:U`], [Q(s, { t: [onSt(s, 'Ponder')], modes: [/counter/i] })]); stack_(s); res(s, "Vision's trigger resolved"); ch(s, vi); res(s, 'Counterspell resolved'); zones(s, 'graveyard'); stack_(s);
    cast(s, 'Swords to Plowshares', 1, ['Plains'], [Q(s, { t: [vi] }, 1), Q(s, { modes: [/phase/i] })]); stack_(s); res(s, "Vision's trigger resolved"); phased(s); others(s); stack_(s); res(s, 'Swords'); lives(s); zones(s, 'exile'); zones(s, 'graveyard'); phased(s); goto_(s, 11, 'upkeep'); phased(s); ch(s, vi); lives(s);
  },
  'R12-203'() {
    const s = new S('R12-203', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['Spear Spewer', ...n(5, 'Mountain')], hand: ['Mana Geyser'] }, { battlefield: n(5, 'Forest') }, { battlefield: n(4, 'Forest') }, { battlefield: n(3, 'Forest') }], T8);
    const dd = casts(s, 1), sp = bf(s, 'Spear Spewer'); [[1, 3], [2, 4], [3, 2]].forEach(([k, c]) => { perms(s, 'Forest', k).slice(0, c).forEach((i) => tapd(s, i)); lands(s, k); }); cast(s, 'Mana Geyser', 0, n(5, 'Mountain')); lands(s); res(s, 'Geyser resolved'); float(s); costs(s, dd); cast(s, dd, 0, [], [], {}, 'command'); float(s); stack_(s); res(s, 'Daredevil resolved'); ch(s, dd); use(s, sp, other, 0, []); stack_(s);
    res(s, "Spewer's ability resolved", [Q(s, { t: ['p2'] })]); lives(s); stack_(s); res(s, "Daredevil's trigger resolved"); lives(s); stack_(s); float(s); next(s, 'beginning_of_combat'); float(s); lives(s);
  },
  'R12-208'() {
    const NV = "Ni'Var Science Academy", s = new S('R12-208', [{ battlefield: ['Silent Hallcreeper', 'Lab Ox', ...n(3, 'Swamp')], hand: [NV, "Archenemy's Charm"] }, { battlefield: ['Lab Bear'] }], T8);
    const sh = bf(s, 'Silent Hallcreeper'), ox = bf(s, 'Lab Ox'), nv = inz(s, NV, 'hand'), be = bf(s, 'Lab Bear', 1); landQ(s, nv, [Q(s, { modes: [/flying/i], t: [sh] })]); ch(s, nv); stack_(s); res(s, "Ni'Var's trigger resolved"); ch(s, sh); cast(s, "Archenemy's Charm", 0, n(3, 'Swamp'), [Q(s, { modes: [/counter/i], t: [sh] })]); res(s, 'Charm resolved'); ch(s, sh); att(s, [sh]); tryBlk(s, 'Lab Bear blocks the Hallcreeper', [[be, sh]]); blk(s); dmg(s, [Q(s, { modes: [/copy/i], t: [ox] })]); stack_(s);
    res(s, "Hallcreeper's trigger resolved", [Q(s, { modes: [/copy/i], t: [ox] })]); ch(s, sh); abs(s, sh); lives(s); goto_(s, 9, 'upkeep'); ch(s, sh); abs(s, sh);
  },
  'R12-213'() {
    const s = new S('R12-213', [{ command: ['Seven of Nine'], battlefield: ['The Vision', ...n(6, 'Island')], hand: ['Torrential Gearhulk'], graveyard: ['Deadly Rollick'], library: n(8, 'Island') }, { battlefield: ['Lab Dragon', 'Lab Ox'] }, {}, {}], T8);
    their(s, 1, 'beginning_of_combat'); const g = inz(s, 'Torrential Gearhulk', 'hand'), ro = inz(s, 'Deadly Rollick', 'graveyard'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); att(s, [dr, ox], 0); costs(s, g); cast(s, g, 0, n(6, 'Island')); lands(s); stack_(s); res(s, 'Gearhulk resolved', [Q(s, { t: [ro] })]); stack_(s); res(s, "Gearhulk's trigger resolved", [Q(s, { t: [ro, dr], modes: [/draw/i] })]); stack_(s); cntHands(s); res(s, "Vision's trigger resolved"); cntHands(s); stack_(s);
    res(s, 'Rollick resolved'); ch(s, dr); zones(s, 'exile'); zones(s, 'graveyard'); combat(s); blk(s, [[g, ox]]); dmg(s); ch(s, g); ch(s, ox); lives(s);
  },
  'R12-218'() {
    const RE = "U.S.S. Reliant, From Hell's Heart", GR = 'Graviton, Fundamental Force', s = new S('R12-218', [{ battlefield: [...n(4, 'Swamp'), ...n(5, 'Island')], hand: [RE, "Tyrant's Scorn"], graveyard: [GR] }, { battlefield: ['Island', 'Swamp'], hand: ["Tyrant's Scorn"] }], T8);
    const re = inz(s, RE, 'hand'), gr = inz(s, GR, 'graveyard'), ts = inz(s, "Tyrant's Scorn", 'hand'); cast(s, re, 0, [...n(2, 'Swamp'), ...n(2, 'Island')]); res(s, 'Reliant resolved', [Q(s, { t: [gr] })]); ch(s, re); stack_(s); res(s, "Reliant's trigger resolved"); ch(s, gr); cast(s, "Tyrant's Scorn", 1, ['Island', 'Swamp'], [Q(s, { modes: [/destroy/i], t: [gr] }, 1)]); cast(s, ts, 0, ['Swamp', 'Island'], [Q(s, { modes: [/return/i], t: [gr] })]); stack_(s); res(s, 'Your Scorn resolved'); ch(s, gr); stack_(s); res(s, "Opp's Scorn"); zones(s, 'graveyard'); zones(s, 'exile');
    costs(s, gr); cast(s, gr, 0, ['Swamp', ...n(2, 'Island')]); lands(s); res(s, 'Graviton resolved'); ch(s, gr); others(s);
  },
});
