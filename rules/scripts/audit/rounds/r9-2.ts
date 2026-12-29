// @ts-nocheck
/** Audit round 9, chunk 2: transcripts of the described plays. `npx tsx <this file> R9-002 …` plays some, without ids all. */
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
  'R9-002'() {
    const s = new S('R9-002', [{ battlefield: n(10, 'Mountain'), hand: ['Fortune Thief', 'Blasphemous Act'] }, { battlefield: ['Lab Bear', 'Mountain'], hand: ['Lightning Bolt'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Dragon'] }], T8);
    const ft = inz(s, 'Fortune Thief', 'hand'), ba = inz(s, 'Blasphemous Act', 'hand'); life(s, 0, 1); costs(s, ft, 0, { faceDown: 'morph' }); cast(s, ft, 0, n(3, 'Mountain'), [], { faceDown: 'morph' }); lands(s); res(s, 'Thief resolved'); ch(s, ft); costs(s, ba); cast(s, ba, 0); s.show('Act cast'); lands(s); cast(s, 'Lightning Bolt', 1, ['Mountain'], [Q(s, { t: ['p0'] }, 1)]); prio(s, 0); who(s); stack_(s);
    faceUp(s, ft, 0, n(2, 'Mountain')); s.show('turned face up'); stack_(s); ch(s, ft); lands(s); who(s); res(s, 'Bolt resolved'); lives(s); lost(s); stack_(s); res(s, 'Act resolved'); lives(s); zones(s, 'graveyard'); boards(s); lost(s);
  },
  'R9-007'() {
    const s = new S('R9-007', [{ battlefield: n(10, 'Mountain'), hand: ['Batterskull', 'Fortune Thief'] }, { battlefield: ['Lab Dragon'] }], T8);
    const bs = inz(s, 'Batterskull', 'hand'), ft = inz(s, 'Fortune Thief', 'hand'), dr = bf(s, 'Lab Dragon', 1); life(s, 0, 3); cast(s, bs, 0, n(5, 'Mountain')); res(s, 'Batterskull resolved'); stack_(s); res(s, 'living weapon resolved'); others(s); cast(s, ft, 0, n(3, 'Mountain'), [], { faceDown: 'morph' }); res(s, 'Thief resolved'); ch(s, ft); next(s, 'end'); lands(s); others(s);
    goto_(s, 9, 'main1'); att(s, [dr], 0); blk(s); prio(s, 0); faceUp(s, ft, 0, n(2, 'Mountain')); s.show('turned face up'); ch(s, ft); dmg(s); lost(s); goto_(s, 10, 'main1'); use(s, bs, eq, 0, n(5, 'Mountain'), [Q(s, { t: [ft] })]); res(s, 'equip resolved'); others(s); zones(s, 'graveyard'); ch(s, dr); att(s, [ft]); blk(s); dmg(s); ch(s, ft);
  },
  'R9-012'() {
    const s = new S('R9-012', [{ battlefield: [...n(5, 'Mountain'), "Fogwell's Gym"], hand: ['Stick, Fearless Mentor', 'Char'], library: ['Lightning Bolt', 'Mountain'] }, {}], T8);
    const st = inz(s, 'Stick, Fearless Mentor', 'hand'), lb = libTop(s); costs(s, st); cast(s, st, 0, n(2, 'Mountain')); res(s, 'Stick resolved'); cast(s, 'Char', 0, n(3, 'Mountain'), [Q(s, { t: ['p1'] })]); res(s, 'Char resolved'); lives(s); stack_(s); res(s, "Stick's trigger resolved"); zone(s, 'exile'); offered(s, lb); costs(s, lb); attempt(s, 'the Bolt from exile for nothing', () => cast(s, lb, 0, [], [Q(s, { t: ['p1'] })], {}, 'exile'));
    cast(s, lb, 0, ["Fogwell's Gym"], [Q(s, { t: ['p1'] })], {}, 'exile'); lives(s); stack_(s); lib(s); every(s, 'resolved'); lives(s); zones(s, 'graveyard'); zones(s, 'exile'); lib(s); stack_(s);
  },
  'R9-017'() {
    const MJ = 'Mjölnir, Hammer of Thor', s = new S('R9-017', [{ battlefield: n(10, 'Mountain'), hand: ['Cemetery Gatekeeper', MJ, "Chandra's Incinerator"] }, { battlefield: ['Lab Ox', 'Mountain'], hand: ['Lightning Bolt'], graveyard: ['Abrade'] }], T8);
    const cg = inz(s, 'Cemetery Gatekeeper', 'hand'), ci = inz(s, "Chandra's Incinerator", 'hand'), ab_ = inz(s, 'Abrade', 'graveyard', 1), ox = bf(s, 'Lab Ox', 1); cast(s, cg, 0, n(2, 'Mountain')); res(s, 'Gatekeeper resolved'); stack_(s); res(s, 'its trigger resolved', [Q(s, { t: [ab_] })]); zones(s, 'exile'); cast(s, MJ, 0, n(4, 'Mountain')); stack_(s); lives(s); res(s, 'Mjölnir resolved', [Q(s, { t: [ox] })]); stack_(s); lives(s);
    cast(s, 'Lightning Bolt', 1, ['Mountain'], [Q(s, { t: [cg] }, 1)]); every(s, 'resolved'); zones(s, 'graveyard'); costs(s, ci); cast(s, ci, 0, n(4, 'Mountain')); s.show('Incinerator cast'); lands(s); stack_(s); res(s, 'Incinerator resolved'); ch(s, ci); stack_(s); lives(s);
  },
  'R9-022'() {
    const s = new S('R9-022', [{ battlefield: ['Roiling Vortex', ...n(5, 'Mountain')], hand: ['Fortune Thief', 'Zuran Orb'] }, {}], T8);
    const ft = inz(s, 'Fortune Thief', 'hand'), zo = inz(s, 'Zuran Orb', 'hand'); life(s, 0, 4); cast(s, ft, 0, n(3, 'Mountain'), [], { faceDown: 'morph' }); stack_(s); res(s, 'Thief resolved'); ch(s, ft); cast(s, zo, 0, []); stack_(s); faceUp(s, ft, 0, n(2, 'Mountain')); s.show('turned face up'); stack_(s); ch(s, ft); res(s, "Vortex's trigger resolved"); lives(s); lost(s); stack_(s); res(s, 'Orb resolved'); ch(s, zo); const mo = bf(s, 'Mountain');
    use(s, zo, other, 0, [], [Q(s, { t: [mo] })]); stack_(s); res(s, 'ability resolved'); lives(s); lands(s); zone(s, 'graveyard');
  },
  'R9-027'() {
    const NA = "Ni'Var Science Academy", s = new S('R9-027', [{ battlefield: ['Lab Ox', ...n(2, 'Island')], hand: ['Geist of Saint Thalia', NA, 'Ominous Seas'] }, { battlefield: ['Lab Bear'] }], T8);
    const ge = inz(s, 'Geist of Saint Thalia', 'hand'), na = inz(s, NA, 'hand'), os = inz(s, 'Ominous Seas', 'hand'), ox = bf(s, 'Lab Ox'), be = bf(s, 'Lab Bear', 1); costs(s, ge); cast(s, ge, 0, n(2, 'Island')); res(s, 'Geist resolved'); W(s, [Q(s, { modes: [/flying/i], t: [ox] })], () => landNow(s, na)); s.show('Academy played'); ch(s, na); stack_(s); res(s, 'its trigger resolved', [Q(s, { modes: [/flying/i], t: [ox] })]); ch(s, ox);
    costs(s, os); cast(s, os, 0, [`${na}:U`]); lands(s); res(s, 'Seas resolved'); ch(s, os); att(s, [ox]); tryBlk(s, 'Lab Bear blocks Lab Ox', [[be, ox]]); blk(s); dmg(s);
  },
  'R9-032'() {
    const s = new S('R9-032', [{ battlefield: ['Graviton, Fundamental Force', 'Seven of Nine', 'Black Market Connections'], library: n(40, 'Lab Relic') }, { battlefield: ['Lab Ox'] }], T8);
    trimLib(s, 0, 40); const ox = bf(s, 'Lab Ox', 1), A = () => [Q(s, { modes: [[/Contraband/i, /Information/i], /tap/i], t: [ox] })], look_ = () => { cntHands(s); lives(s); stack_(s); }; turnOf(s, 0, 'main1', A()); look_(); for (let k = 1; k < 9 && s.snap.stack.items.length; k++) { res(s, `resolved (${k})`, [Q(s, { modes: [/^tap|tap target/i], t: [ox] })]); look_(); ch(s, ox); } others(s);
  },
  'R9-037'() {
    const s = new S('R9-037', [{ battlefield: ['Graviton, Fundamental Force', 'Ominous Seas', ...n(3, 'Island'), ...n(2, 'Swamp')], hand: ['Rise of the Deathbringer'] }, {}, { battlefield: ['Lab Dragon'] }, {}], T8);
    const os = bf(s, 'Ominous Seas'), dr = bf(s, 'Lab Dragon', 2), A = () => Q(s, { modes: [/^tap|tap target/i], t: [dr], order: [/foreshadow/i] }); counters(s, os, 'foreshadow', 5); turnOf(s, 2, 'beginning_of_combat'); cast(s, 'Rise of the Deathbringer', 0, [...n(3, 'Island'), ...n(2, 'Swamp')], [Q(s, { modes: [/draw/i] })]); stack_(s); res(s, 'Rise resolved', [A()]); lives(s); cntHands(s); stack_(s); every(s, 'resolved', A()); ch(s, os); ch(s, dr); stack_(s);
    who(s); use(s, os, other, 0, []); ch(s, os); stack_(s); res(s, 'ability resolved'); others(s); tryAtt(s, 'Lab Dragon attacks', [[dr, 0]]); goto_(s, 10, 'declare_attackers'); combat(s);
  },
  'R9-042'() {
    const s = new S('R9-042', [{ battlefield: n(5, 'Mountain'), hand: ['Mana Geyser', 'Dissection Tools'], library: ['Spear Spewer', 'Mana Clash'] }, { battlefield: n(5, 'Forest') }, { battlefield: n(4, 'Forest') }, { battlefield: n(3, 'Forest') }], T8);
    [[1, 3], [2, 2], [3, 1]].forEach(([k, c]) => { perms(s, 'Forest', k).slice(0, c).forEach((i) => tapd(s, i)); lands(s, k); }); const ss = libTop(s), dt = inz(s, 'Dissection Tools', 'hand'); cast(s, 'Mana Geyser', 0, n(5, 'Mountain')); lands(s); res(s, 'Geyser resolved'); float(s); costs(s, dt); cast(s, dt, 0, []); float(s); res(s, 'Tools resolved'); stack_(s); res(s, 'manifest dread resolved', [Q(s, { t: [ss] })]); others(s); zones(s, 'graveyard'); float(s); who(s); [0, 1, 2, 3].forEach((k) => seenBy(s, ss, k));
    faceUp(s, ss, 0, []); s.show('turned face up'); float(s); stack_(s); ch(s, ss); ch(s, dt); attempt(s, "Spear Spewer's ability this turn", () => use(s, ss, other, 0, []));
  },
  'R9-047'() {
    const s = new S('R9-047', [{ battlefield: ['Eidolon of the Great Revel', "Chandra's Incinerator", 'Mountain'], hand: ['Lightning Bolt'] }, { battlefield: ['Lab Ox', 'Lab Bear', 'Mountain'], hand: ['Lightning Bolt'] }], T8);
    turnOf(s, 1, 'main1'); const ei = bf(s, 'Eidolon of the Great Revel'), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1); cast(s, 'Lightning Bolt', 1, ['Mountain'], [Q(s, { t: [ei] }, 1)]); stack_(s); cast(s, 'Lightning Bolt', 0, ['Mountain'], [Q(s, { t: [ox] })]); stack_(s); for (let k = 1; k < 9 && s.snap.stack.items.length; k++) { res(s, `resolved (${k})`, [Q(s, { t: [be] })]); lives(s); stack_(s); zones(s, 'graveyard'); } boards(s);
  },
  'R9-052'() {
    const s = new S('R9-052', [{ battlefield: ['Voltaic Visionary', ...n(3, 'Mountain')], library: ['Descent into Avernus'] }, {}, {}], T8);
    const vv = bf(s, 'Voltaic Visionary'), da = libTop(s); use(s, vv, other, 0, []); res(s, "Visionary's ability resolved"); lives(s); zone(s, 'exile'); costs(s, da); cast(s, da, 0, n(3, 'Mountain'), [], {}, 'exile'); lands(s); stack_(s); res(s, 'transform trigger resolved'); ch(s, vv); stack_(s); res(s, 'Descent resolved'); ch(s, da); goto_(s, 9, 'upkeep'); stack_(s); ch(s, da); goto_(s, 10, 'upkeep'); stack_(s); ch(s, da); goto_(s, 11, 'upkeep'); stack_(s); lives(s); res(s, "Descent's trigger resolved"); ch(s, da); lives(s); [0, 1, 2].forEach((k) => s.note(`runner: ${nm(s, k)} controls ${treas(s, k).length} Treasures`));
  },
  'R9-057'() {
    const s = new S('R9-057', [{ battlefield: ['Vision, Synthezoid Avenger', ...n(2, 'Island'), 'Swamp'], hand: ['Nyota Uhura, Communications', 'The Unicomplex'], graveyard: ['The Caretaker'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }, {}], T8);
    const vi = bf(s, 'Vision, Synthezoid Avenger'), nu = inz(s, 'Nyota Uhura, Communications', 'hand'), un = inz(s, 'The Unicomplex', 'hand'), ct = inz(s, 'The Caretaker', 'graveyard'); cast(s, nu, 0, [...n(2, 'Island'), 'Swamp']); stack_(s); res(s, 'Uhura resolved', [Q(s, { num: 1, opts: [/^1$/] })]); stack_(s); ch(s, nu); W(s, [Q(s, { modes: [/graveyard/i], t: [ct] })], () => landNow(s, un)); s.show('Unicomplex played'); ch(s, un); stack_(s); res(s, 'its trigger resolved', [Q(s, { t: [ct] })]); lib(s);
    cast(s, 'Lightning Bolt', 1, ['Mountain'], [Q(s, { t: [vi] }, 1), Q(s, { modes: [/\+1\/\+1/], order: [/Nyota/i, /Vision/i] })]); stack_(s); res(s, 'first resolved'); ch(s, vi); stack_(s); res(s, 'second resolved'); zone(s, 'hand'); stack_(s); res(s, 'Bolt resolved'); ch(s, vi); lives(s);
  },
  'R9-062'() {
    const s = new S('R9-062', [{ battlefield: ['Voltaic Visionary', ...n(6, 'Mountain')], hand: ['Lightning Bolt', 'Flame Rift'], library: ["Chandra's Incinerator"] }, { battlefield: ['Lab Ox'] }], T8);
    const vv = bf(s, 'Voltaic Visionary'), ci = libTop(s), ox = bf(s, 'Lab Ox', 1); cast(s, 'Lightning Bolt', 0, ['Mountain'], [Q(s, { t: ['p1'] })]); res(s, 'Bolt resolved'); lives(s); use(s, vv, other, 0, []); res(s, "Visionary's ability resolved"); lives(s); costs(s, ci); cast(s, ci, 0, n(3, 'Mountain'), [], {}, 'exile'); lands(s); stack_(s); res(s, 'transform trigger resolved'); ch(s, vv); stack_(s); res(s, 'Incinerator resolved'); stack_(s); ch(s, ci);
    cast(s, 'Flame Rift', 0, n(2, 'Mountain')); res(s, 'Flame Rift resolved', [Q(s, { t: [ox] })]); lives(s); stack_(s); every(s, 'resolved', Q(s, { t: [ox] })); zones(s, 'graveyard'); lives(s);
  },
  'R9-067'() {
    const s = new S('R9-067', [{ battlefield: ['Elim Garak, Simple Tailor', 'Archmage Emeritus', ...n(5, 'Swamp')], hand: ['Insatiable Avarice'], library: [...n(20, 'Swamp'), 'Damnation', ...n(19, 'Swamp')] }, {}, {}, {}], T8);
    trimLib(s, 0, 40); const da = s.t.players[0].zones.library[20], ia = inz(s, 'Insatiable Avarice', 'hand'); costs(s, ia); cast(s, ia, 0, n(5, 'Swamp'), [Q(s, { modes: [[0, 1]], t: ['p0'], order: [/Elim/i, /Archmage/i] })]); lands(s); topOf(s); stack_(s); res(s, 'first resolved'); cntHands(s); lives(s); stack_(s); res(s, 'second resolved'); cntHands(s); lives(s); stack_(s); res(s, 'Avarice resolved', [Q(s, { t: [da] })]); cntHands(s); lives(s); zone(s, 'hand'); lib(s); stack_(s);
  },
  'R9-072'() {
    const s = new S('R9-072', [{ battlefield: ['Furnace of Rath', "Sorrow's Path", 'Volcano Hellion', 'Lab Ox'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }], T8);
    const sp = bf(s, "Sorrow's Path"), vh = bf(s, 'Volcano Hellion'), ox = bf(s, 'Lab Ox'), dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 1); att(s, [vh, ox]); blk(s, [[dr, vh], [be, ox]]); use(s, sp, other, 0, [], [Q(s, { t: [dr, be] })]); stack_(s); res(s, 'top resolved'); lives(s); ch(s, vh); ch(s, ox); combat(s); stack_(s); res(s, "the Path's ability resolved"); combat(s); dmg(s); ch(s, vh); ch(s, dr); zones(s, 'graveyard');
  },
  'R9-077'() {
    const s = new S('R9-077', [{ battlefield: ['Furnace of Rath', ...n(5, 'Mountain')], hand: ['Acidic Soil'] }, { battlefield: ['Zuran Orb', ...n(8, 'Forest')] }], T8);
    const zo = bf(s, 'Zuran Orb', 1), fs = perms(s, 'Forest', 1); cast(s, 'Acidic Soil', 0, n(3, 'Mountain')); for (const k of [0, 1, 2]) { use(s, zo, other, 1, [], [Q(s, { t: [fs[k]] }, 1)]); res(s, "Orb's ability resolved"); lives(s); } lands(s, 1); lands(s); stack_(s); res(s, 'Soil resolved'); lives(s); stack_(s);
  },
  'R9-082'() {
    const s = new S('R9-082', [{ battlefield: ['Metallurgic Summonings', ...n(7, 'Island')], hand: ['School Daze', 'Phantasmal Image'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }], T8);
    const pi = inz(s, 'Phantasmal Image', 'hand'); cast(s, 'School Daze', 0, n(5, 'Island'), [Q(s, { modes: [/draw/i] })]); stack_(s); res(s, 'first resolved'); const co = mineAll(s).find((i) => s.t.cards[i].isToken); ch(s, co); cntHands(s); stack_(s); res(s, 'School Daze resolved'); cntHands(s); cast(s, pi, 0, n(2, 'Island')); stack_(s); res(s, 'Image resolved', [Q(s, { t: [co] })]); ch(s, pi); abs(s, pi);
    cast(s, 'Lightning Bolt', 1, ['Mountain'], [Q(s, { t: [pi] }, 1)]); stack_(s); res(s, 'first resolved'); zones(s, 'graveyard'); stack_(s); res(s, 'Bolt gone'); others(s); zones(s, 'graveyard');
  },
  'R9-087'() {
    const MJ = 'Mjölnir, Hammer of Thor', s = new S('R9-087', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['Lab Ox', MJ, ...n(6, 'Mountain')], hand: ["Chandra's Ignition"], library: ['Char'] }, { battlefield: ['Lab Dragon'] }], T8);
    const dd = cmd(s), mj = bf(s, MJ), P = () => Q(s, { t: ['p1'] }); use(s, mj, eq, 0, ['Mountain'], [Q(s, { t: [dd] })]); res(s, 'equip resolved'); ch(s, dd); cast(s, "Chandra's Ignition", 0, n(5, 'Mountain'), [Q(s, { t: [dd] })]); res(s, 'Ignition resolved', [P()]); lives(s); zones(s, 'graveyard'); ch(s, dd); stack_(s); att(s, [dd]); stack_(s); res(s, 'attack trigger resolved', [P()]); lives(s); zone(s, 'exile'); stack_(s); res(s, 'damage trigger resolved', [P()]); lives(s); blk(s); dmg(s); people(s);
  },
  'R9-092'() {
    const s = new S('R9-092', [{ battlefield: ['Furnace of Rath', ...n(3, 'Mountain'), "Fogwell's Gym"], hand: ['Volcano Hellion'] }, { battlefield: ['Lab Dragon'] }], T8);
    const vh = inz(s, 'Volcano Hellion', 'hand'), dr = bf(s, 'Lab Dragon', 1); cast(s, vh, 0, [...n(3, 'Mountain'), "Fogwell's Gym"]); lives(s); stack_(s); res(s, 'Hellion resolved', [Q(s, { t: [dr] })]); stack_(s); res(s, 'its trigger resolved', [Q(s, { num: 3, opts: [/^3$/] })]); lives(s); zones(s, 'graveyard'); ch(s, vh); goto_(s, 10, 'upkeep'); stack_(s); lives(s); res(s, 'echo resolved', [Q(s, { pay: false, may: false })]); ch(s, vh); zones(s, 'graveyard'); lives(s);
  },
  'R9-097'() {
    const s = new S('R9-097', [{ battlefield: ['Voltaic Visionary', ...n(3, 'Mountain')], hand: ['Return the Favor'], library: ['Lightning Bolt', 'Mountain'] }, {}, { battlefield: ['Eidolon of the Great Revel'] }], T8);
    const vv = bf(s, 'Voltaic Visionary'), [lb, mo] = s.t.players[0].zones.library, ei = bf(s, 'Eidolon of the Great Revel', 2), rf = inz(s, 'Return the Favor', 'hand'); use(s, vv, other, 0, []); const a = onSt(s, 'Voltaic Visionary'); cast(s, rf, 0, n(3, 'Mountain'), [Q(s, { modes: [[0]], t: [a] })]); lands(s); stack_(s); res(s, 'first resolved'); lives(s); stack_(s); res(s, 'Return the Favor resolved'); stack_(s); res(s, 'the copy resolved'); lives(s); zone(s, 'exile'); stack_(s); res(s, 'the original resolved'); lives(s); zone(s, 'exile'); offered(s, lb); offered(s, mo);
    landNow(s, mo); s.show('Mountain played'); stack_(s); res(s, 'transform trigger resolved'); ch(s, vv); drops(s); cast(s, lb, 0, [mo], [Q(s, { t: [ei] })], {}, 'exile'); stack_(s); every(s, 'resolved'); ch(s, vv); zones(s, 'graveyard'); lives(s);
  },
  'R9-102'() {
    const RE = "U.S.S. Reliant, From Hell's Heart", s = new S('R9-102', [{ battlefield: ['Lab Dragon', 'Lab Ox', ...n(4, 'Swamp')], hand: [RE], graveyard: ['Elim Garak, Simple Tailor', 'Graviton, Fundamental Force'] }, {}, {}, { battlefield: ['Island'], hand: ['Perfected Theory'] }], T8);
    const re = inz(s, RE, 'hand'), eg = inz(s, 'Elim Garak, Simple Tailor', 'graveyard'), gr = inz(s, 'Graviton, Fundamental Force', 'graveyard'), dr = bf(s, 'Lab Dragon'), ox = bf(s, 'Lab Ox'); cast(s, re, 0, n(4, 'Swamp')); res(s, 'Reliant resolved', [Q(s, { t: [eg] })]); stack_(s); res(s, 'its trigger resolved'); ch(s, eg);
    for (const c of [dr, eg, ox]) { use(s, re, kw('station'), 0, [], [Q(s, { t: [c] })]); res(s, `station with ${s.name(c)} resolved`); ch(s, re); } next(s, 'beginning_of_combat'); tryAtt(s, 'Reliant attacks this turn', [[re, 1]]); goto_(s, 12, 'main1'); ch(s, re); att(s, [re]); cast(s, 'Perfected Theory', 3, ['Island'], [Q(s, { modes: [/1\/1/], t: [re] }, 3)]); res(s, 'Theory resolved'); ch(s, re); blk(s); dmg(s, [Q(s, { t: [gr] })]); stack_(s); res(s, "Reliant's trigger resolved", [Q(s, { t: [gr] })]); ch(s, gr); lives(s);
  },
  'R9-107'() {
    const s = new S('R9-107', [{ battlefield: ['Stick, Fearless Mentor', 'Shadowspear', "Butcher's Cleaver", ...n(6, 'Mountain')] }, { battlefield: ['Darksteel Angel'] }, {}], T8);
    const st = bf(s, 'Stick, Fearless Mentor'), sh = bf(s, 'Shadowspear'), bc = bf(s, "Butcher's Cleaver"), an = bf(s, 'Darksteel Angel', 1); use(s, sh, eq, 0, n(2, 'Mountain'), [Q(s, { t: [st] })]); res(s, 'Shadowspear attached'); use(s, bc, eq, 0, n(3, 'Mountain'), [Q(s, { t: [st] })]); res(s, 'Cleaver attached'); ch(s, st); att(s, [st]); blk(s, [[an, st]]); use(s, sh, other, 0, ['Mountain']); stack_(s); res(s, "Shadowspear's ability resolved"); ch(s, an);
    dmg(s, [Q(s, { div: (l) => (/Angel/.test(l) ? 4 : 2) })]); zones(s, 'graveyard'); ch(s, st); goto_(s, 8, 'main2'); lives(s); ch(s, st);
  },
  'R9-112'() {
    const NA = "Ni'Var Science Academy", s = new S('R9-112', [{ battlefield: ['Graviton, Fundamental Force', 'Lab Ox', ...n(2, 'Island')], hand: [NA] }, { battlefield: n(3, 'Island'), hand: ['Phantasmal Image', 'Brainstorm'], library: ['Lab Relic', 'Lab Bear', 'Lab Elf', 'Lab Dragon'] }], T8);
    const gr = bf(s, 'Graviton, Fundamental Force'), ox = bf(s, 'Lab Ox'), pi = inz(s, 'Phantasmal Image', 'hand', 1), na = inz(s, NA, 'hand'), l = s.t.players[1].zones.library.slice(0, 4); turnOf(s, 1, 'main1'); zone(s, 'hand', 1); cast(s, pi, 1, n(2, 'Island')); res(s, 'Image resolved', [Q(s, { t: [gr] }, 1)]); ch(s, pi); ch(s, gr);
    cast(s, 'Brainstorm', 1, ['Island']); res(s, 'Brainstorm resolved', [Q(s, { t: [l[2], l[3], ox], modes: [/^tap|tap target/i] }, 1)]); stack_(s); cntHands(s); lib(s, 1); every(s, 'resolved', Q(s, { modes: [/^tap|tap target/i], t: [ox] }, 1)); ch(s, ox); goto_(s, 10, 'main1'); cntHands(s);
    W(s, [Q(s, { modes: [/flying/i], t: [pi] })], () => landNow(s, na)); s.show('Academy played'); ch(s, na); stack_(s); res(s, 'first resolved'); zones(s, 'graveyard'); stack_(s); res(s, 'second resolved'); ch(s, gr); boards(s); stack_(s);
  },
  'R9-117'() {
    const s = new S('R9-117', [{ battlefield: ['Batterbone', 'Lab Dragon', 'Lab Bear', ...n(5, 'Mountain')] }, { battlefield: ['Lab Ox', ...n(3, 'Mountain')], hand: ['Return the Favor'] }], T8);
    const [bb, g] = germ(s, 'Batterbone'), dr = bf(s, 'Lab Dragon'), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox', 1), rf = inz(s, 'Return the Favor', 'hand', 1); tapd(s, ox); ch(s, g); use(s, bb, eq, 0, n(5, 'Mountain'), [Q(s, { t: [dr] })]); topOf(s); cast(s, rf, 1, n(3, 'Mountain'), [Q(s, { modes: [[1]], t: [onSt(s, 'Batterbone')] }, 1)]); lands(s, 1); stack_(s);
    res(s, 'Return the Favor resolved', [Q(s, { t: [be] }, 1)]); topOf(s); res(s, 'equip resolved'); others(s); att(s, [dr, be]); ch(s, dr); ch(s, be); blk(s); dmg(s);
  },
  'R9-122'() {
    const RE = "U.S.S. Reliant, From Hell's Heart", s = new S('R9-122', [{ battlefield: ['The Vision', 'Geist of Saint Thalia', ...n(2, 'Swamp'), ...n(2, 'Island')], hand: [RE, 'Brainstorm'], graveyard: ['Elven Raft-Steerer'] }, { battlefield: ['Lab Dragon'] }], T8);
    const vi = bf(s, 'The Vision'), ge = bf(s, 'Geist of Saint Thalia'), dr = bf(s, 'Lab Dragon', 1), re = inz(s, RE, 'hand'), er = inz(s, 'Elven Raft-Steerer', 'graveyard'), br = inz(s, 'Brainstorm', 'hand'), l = s.t.players[0].zones.library.slice(0, 3), A = () => Q(s, { t: [er] }); costs(s, re); cast(s, re, 0, [...n(2, 'Swamp'), 'Island'], [Q(s, { modes: [/double strike/i] })]); lands(s); stack_(s); res(s, 'first resolved', [A()]); ch(s, vi); stack_(s); res(s, 'second resolved', [A()]); ch(s, re); stack_(s); every(s, 'resolved', A()); ch(s, er);
    att(s, [vi, ge]); ch(s, vi); blk(s, [[dr, vi]]); costs(s, br); cast(s, br, 0, ['Island'], [Q(s, { modes: [/indestructible/i] })]); stack_(s); every(s, 'resolved', Q(s, { t: [l[1], l[2]] })); ch(s, vi); dmg(s); ch(s, dr); ch(s, vi); dmg(s); ch(s, dr); ch(s, vi); ch(s, ge); goto_(s, 8, 'main2'); use(s, re, kw('station'), 0, [], [Q(s, { t: [vi] })]); res(s, 'station resolved'); ch(s, vi); ch(s, re);
  },
  'R9-127'() {
    const s = new S('R9-127', [{ battlefield: ['Elim Garak, Simple Tailor', 'Ojer Pakpatiq, Deepest Epoch', ...n(6, 'Island')], hand: ['Torrential Gearhulk'], graveyard: ["Tyrant's Scorn"] }, { battlefield: ['Lab Dragon', 'Lab Ox'] }], T8);
    turnOf(s, 1, 'main1'); const tg_ = inz(s, 'Torrential Gearhulk', 'hand'), ts = inz(s, "Tyrant's Scorn", 'graveyard'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); att(s, [dr, ox], 0); cast(s, tg_, 0, n(6, 'Island')); stack_(s); res(s, 'Gearhulk resolved', [Q(s, { t: [ts] })]); stack_(s); lands(s); res(s, "Gearhulk's trigger resolved", [Q(s, { modes: [/return/i], t: [dr] })]); stack_(s); lands(s); every(s, 'resolved'); combat(s); zone(s, 'hand', 1); zones(s, 'exile'); zones(s, 'graveyard');
    blk(s, [[tg_, ox]]); dmg(s); ch(s, tg_); ch(s, ox); goto_(s, 10, 'upkeep'); stack_(s); zones(s, 'exile'); lives(s);
  },
  'R9-132'() {
    const s = new S('R9-132', [{ battlefield: ['Geist of Saint Thalia', 'Graviton, Fundamental Force', ...n(2, 'Island')], hand: ['Frantic Search', 'Island'], library: ['Island', 'Lab Relic', 'Lab Blade'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Bear'] }, {}], T8);
    const ge = bf(s, 'Geist of Saint Thalia'), gr = bf(s, 'Graviton, Fundamental Force'), fs = inz(s, 'Frantic Search', 'hand'), hi = [inz(s, 'Island', 'hand'), libTop(s)], bi = perms(s, 'Island'), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 2); turnOf(s, 0, 'beginning_of_combat'); zone(s, 'hand'); stack_(s); costs(s, fs); cast(s, fs, 0, n(2, 'Island')); lands(s); res(s, 'Frantic Search resolved', [Q(s, { t: [...hi, ...bi, gr], modes: [/flying/i] })]); lands(s); zone(s, 'hand'); zone(s, 'graveyard'); stack_(s); res(s, "Graviton's trigger resolved", [Q(s, { modes: [/flying/i], t: [gr] })]); ch(s, gr); stack_(s);
    att(s, [[gr, 1], [ge, 2]]); tryBlk(s, 'Lab Ox blocks Graviton', [[ox, gr]]); tryBlk(s, 'Lab Bear blocks Geist', [[be, ge]]); blk(s); dmg(s);
  },
  'R9-137'() {
    const s = new S('R9-137', [{ battlefield: ['Dreamshackle Geist', 'Silent Hallcreeper', 'Geist of Saint Thalia', 'Island'], hand: ['Ominous Seas'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Ox'] }], T8);
    const dg = bf(s, 'Dreamshackle Geist'), sh = bf(s, 'Silent Hallcreeper'), ge = bf(s, 'Geist of Saint Thalia'), os = inz(s, 'Ominous Seas', 'hand'), dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 2); ch(s, sh); next(s, 'beginning_of_combat', [Q(s, { modes: [/^tap|tap target/i], t: [dr] })]); stack_(s); res(s, "Dreamshackle Geist's trigger resolved", [Q(s, { modes: [/^tap|tap target/i], t: [dr] })]); ch(s, dr); att(s, [[dg, 1], [sh, 2], [ge, 3]]); tryBlk(s, 'Lab Dragon blocks Dreamshackle Geist', [[dr, dg]]); blk(s); const A = () => Q(s, { modes: [/copy/i], t: [dg] }); dmg(s, [A()]); stack_(s); res(s, "Hallcreeper's trigger resolved", [A()]); ch(s, sh); stack_(s);
    goto_(s, 8, 'main2'); costs(s, os); cast(s, os, 0, ['Island']); res(s, 'Seas resolved'); goto_(s, 12, 'main1'); ch(s, sh); const B = Q(s, { modes: [/^tap|tap target/i, /^tap|tap target/i], t: [dr, be] }); next(s, 'beginning_of_combat', [B]); stack_(s); every(s, 'resolved', B); ch(s, dr); ch(s, be);
  },
  'R9-142'() {
    const s = new S('R9-142', [{ battlefield: ['The Vision', 'Graviton, Fundamental Force', ...n(2, 'Island')], hand: ['Perfected Theory', 'Mystic Remora'] }, { battlefield: ['Lab Ox', 'Lab Bear'] }], T8);
    const vi = bf(s, 'The Vision'), gr = bf(s, 'Graviton, Fundamental Force'), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1), A = () => Q(s, { modes: [/flying/i], t: [gr] }); turnOf(s, 0, 'beginning_of_combat'); cntHands(s); cast(s, 'Perfected Theory', 0, ['Island'], [Q(s, { modes: [/4\/5/, /draw/i], t: [vi] })]); stack_(s); res(s, "the Vision's trigger resolved", [A()]); cntHands(s); stack_(s); res(s, "Graviton's trigger resolved", [A()]); ch(s, gr); ch(s, vi); stack_(s); every(s, 'resolved'); ch(s, vi);
    att(s, [vi, gr]); tryBlk(s, 'Lab Ox blocks The Vision', [[ox, vi]]); tryBlk(s, 'Lab Bear blocks Graviton', [[be, gr]]); blk(s); dmg(s); ch(s, vi); goto_(s, 8, 'main2'); cast(s, 'Mystic Remora', 0, ['Island'], [Q(s, { modes: [/indestructible/i] })]); stack_(s); res(s, 'first resolved'); ch(s, vi); res(s, 'Remora resolved'); others(s);
  },
  'R9-147'() {
    const s = new S('R9-147', [{ battlefield: n(5, 'Mountain'), hand: ['Cemetery Gatekeeper'], graveyard: ['Scavenged Brawler'] }, { battlefield: ['Lab Dragon', 'Mountain'], hand: ['Lightning Bolt'], graveyard: ['Abrade'] }, {}], T8);
    const sb = inz(s, 'Scavenged Brawler', 'graveyard'), ab_ = inz(s, 'Abrade', 'graveyard', 1), dr = bf(s, 'Lab Dragon', 1), A = () => Q(s, { t: [ab_] }), cg = byHand(s, 'Cemetery Gatekeeper', 0, [A()]); resAll(s, "before the play: the Gatekeeper's trigger resolved", [A()]); zones(s, 'exile'); goto_(s, 11, 'main1'); lives(s); ch(s, cg);
    use(s, sb, other, 0, n(5, 'Mountain'), [Q(s, { t: [cg] })], { zone: 'graveyard' }); zones(s, 'exile'); zones(s, 'graveyard'); stack_(s); res(s, "the Brawler's ability resolved"); ch(s, cg); att(s, [cg]); blk(s, [[dr, cg]]); cast(s, 'Lightning Bolt', 1, ['Mountain'], [Q(s, { t: [cg] }, 1)]); stack_(s); every(s, 'resolved'); ch(s, cg);
    dmg(s, [Q(s, { div: (l) => (/Dragon/.test(l) ? 5 : 1) })]); ch(s, dr); ch(s, cg); goto_(s, 11, 'main2'); lives(s); ch(s, cg);
  },
  'R9-152'() {
    const s = new S('R9-152', [{ battlefield: ['Voltaic Visionary', 'Mountain'], library: ['Redirect Lightning'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }], T8);
    const vv = bf(s, 'Voltaic Visionary'), rl = libTop(s); use(s, vv, other, 0, []); res(s, "Visionary's ability resolved"); lives(s); zone(s, 'exile'); cast(s, 'Lightning Bolt', 1, ['Mountain'], [Q(s, { t: [vv] }, 1)]); who(s); costs(s, rl); offered(s, rl); cast(s, rl, 0, ['Mountain'], [Q(s, { opts: [/5 life/i], modes: [/5 life/i], t: [onSt(s, 'Lightning Bolt')] })], {}, 'exile'); lives(s); lands(s); stack_(s); res(s, 'first resolved'); ch(s, vv); stack_(s); res(s, 'Redirect Lightning resolved', [Q(s, { t: ['p1'] })]); topOf(s); res(s, 'Bolt resolved'); lives(s); ch(s, vv); zones(s, 'graveyard'); zone(s, 'exile');
  },
  'R9-157'() {
    const s = new S('R9-157', [{ battlefield: n(8, 'Mountain'), hand: ['Dissection Tools', 'Return the Favor'], library: ['Fireslinger', 'Mountain', 'Goblin Artillery', 'Lightning Bolt'] }, {}, {}], T8);
    const [fi, , ga] = s.t.players[0].zones.library, dt = inz(s, 'Dissection Tools', 'hand'); cast(s, dt, 0, n(5, 'Mountain')); res(s, 'Tools resolved'); stack_(s); cast(s, 'Return the Favor', 0, n(3, 'Mountain'), [Q(s, { modes: [[0]], t: [onSt(s, 'Dissection Tools')] })]); lands(s); res(s, 'Return the Favor resolved'); stack_(s); topOf(s); res(s, 'the copy resolved', [Q(s, { t: [fi] })]); others(s); zone(s, 'graveyard'); stack_(s); res(s, 'the original resolved', [Q(s, { t: [ga] })]); others(s); zone(s, 'graveyard'); [0, 1, 2].forEach((k) => [fi, ga].forEach((i) => seenBy(s, i, k)));
  },
  'R9-162'() {
    const s = new S('R9-162', [{ battlefield: ['Midnight Clock', 'Lab Bear', ...n(2, 'Island')], hand: ['Slip Out the Back', 'Counterspell', 'Island'], graveyard: ['Lab Relic', 'Lab Blade', 'Lab Elf'], library: n(50, 'Lab Ox') }, {}], T8);
    trimLib(s, 0, 50); const mc = bf(s, 'Midnight Clock'), be = bf(s, 'Lab Bear'); counters(s, mc, 'hour', 11); perms(s, 'Island').forEach((i) => tapd(s, i)); turnOf(s, 1, 'upkeep'); lands(s); stack_(s); ch(s, mc); res(s, 'upkeep trigger resolved'); ch(s, mc); stack_(s); cast(s, 'Slip Out the Back', 0, [`${mc}:U`], [Q(s, { t: [be] })]); ch(s, mc); stack_(s); res(s, 'Slip resolved'); phased(s); zone(s, 'graveyard'); cntHands(s); stack_(s); res(s, "the Clock's last ability resolved"); cntHands(s); zone(s, 'graveyard'); zone(s, 'exile'); ch(s, mc); phased(s); goto_(s, 9, 'end'); phased(s); goto_(s, 10, 'upkeep'); phased(s); ch(s, be); lib(s, 0, 3);
  },
  'R9-167'() {
    const s = new S('R9-167', [{ battlefield: n(5, 'Island'), hand: ['Aetherspouts'] }, { command: ['Stick, Fearless Mentor'], battlefield: ['Lab Dragon', 'Lab Ox', 'Lab Bear', 'Lab Elf'] }], T8);
    const st = cmd(s, 1), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1); turnOf(s, 1, 'main1'); att(s, [dr, ox, be, st], 0); cast(s, 'Aetherspouts', 0, n(5, 'Island')); topOf(s); res(s, 'Aetherspouts resolved', [Q(s, { t: [ox, dr, st], top: [ox, dr, st], opts: [/top/i, /top/i, /bottom/i, /top/i, /command/i] }, 1)]); lib(s, 1); [0, 1].forEach((k) => [ox, dr].forEach((i) => seenBy(s, i, k))); zone(s, 'command', 1); others(s, 1); zones(s, 'graveyard'); combat(s); if (s.t.step !== 'main2') goto_(s, 9, 'main2'); lives(s); goto_(s, 11, 'main1'); zone(s, 'hand', 1); lib(s, 1, 3);
  },
  'R9-172'() {
    const s = new S('R9-172', [{ battlefield: ['The Vision', 'Lab Bear', 'Island', 'Swamp'], hand: ['Theorix Charm'] }, { battlefield: ['Lab Ox'] }, { battlefield: n(6, 'Swamp'), hand: ['Damnation'] }, { battlefield: ['Lab Dragon'] }], T8);
    const vi = bf(s, 'The Vision'); turnOf(s, 2, 'main1'); cast(s, 'Damnation', 2, n(4, 'Swamp')); cast(s, 'Theorix Charm', 0, ['Island', 'Swamp'], [Q(s, { modes: [/counter target/i, /indestructible/i], t: [onSt(s, 'Damnation')] })]); stack_(s); res(s, "the Vision's trigger resolved"); ch(s, vi); stack_(s); res(s, 'Charm resolved', [Q(s, { pay: n(2, 'Swamp') }, 2)]); lands(s, 2); stack_(s); res(s, 'Damnation resolved'); boards(s); zones(s, 'graveyard'); lives(s);
  },
  'R9-177'() {
    const s = new S('R9-177', [{ command: ['Daredevil, Fearless Fighter'], battlefield: n(6, 'Mountain'), graveyard: ['Scavenged Brawler'], library: ['Lightning Bolt'] }, {}], T8);
    const dd = cmd(s), sb = inz(s, 'Scavenged Brawler', 'graveyard'), lb = libTop(s), P = () => Q(s, { t: ['p1'] }); use(s, sb, other, 0, n(5, 'Mountain'), [Q(s, { t: [dd] })], { zone: 'graveyard' }); zone(s, 'exile'); zone(s, 'graveyard'); res(s, "the Brawler's ability resolved"); ch(s, dd); att(s, [dd]); stack_(s); res(s, 'attack trigger resolved', [P()]); lives(s); zone(s, 'exile'); stack_(s); res(s, 'the other trigger resolved', [P()]); lives(s); costs(s, lb); cast(s, lb, 0, ['Mountain'], [P()], {}, 'exile'); res(s, 'Bolt resolved'); lives(s); blk(s); dmg(s); ch(s, dd); people(s);
  },
  'R9-182'() {
    const s = new S('R9-182', [{ battlefield: ['Batterskull', 'Spear Spewer', ...n(8, 'Mountain')] }, { battlefield: n(2, 'Mountain'), hand: ['Abrade'] }, {}], T8);
    const [bs, g] = germ(s, 'Batterskull'), ss = bf(s, 'Spear Spewer'); ch(s, g); use(s, bs, eq, 0, n(5, 'Mountain'), [Q(s, { t: [ss] })]); res(s, 'equip resolved'); others(s); zone(s, 'graveyard'); use(s, ss, other, 0, []); res(s, "Spewer's ability resolved"); lives(s); ch(s, ss); cast(s, 'Abrade', 1, n(2, 'Mountain'), [Q(s, { modes: [/artifact/i], t: [bs] }, 1)]); use(s, bs, 3, 0, n(3, 'Mountain')); lands(s); stack_(s); res(s, "Batterskull's ability resolved"); zone(s, 'hand'); ch(s, ss); res(s, 'Abrade gone'); zones(s, 'graveyard'); zone(s, 'hand'); others(s);
    goto_(s, 11, 'main1'); cast(s, bs, 0, n(5, 'Mountain')); res(s, 'Batterskull resolved'); stack_(s); res(s, 'living weapon resolved'); others(s); lives(s);
  },
  'R9-187'() {
    const s = new S('R9-187', [{ command: ['Daredevil, Fearless Fighter'], battlefield: n(6, 'Mountain'), hand: ['Cemetery Gatekeeper', 'Rolling Earthquake'] }, { graveyard: ['Flame Rift'] }], T8);
    const dd = cmd(s), cg = inz(s, 'Cemetery Gatekeeper', 'hand'), fr = inz(s, 'Flame Rift', 'graveyard', 1), re = inz(s, 'Rolling Earthquake', 'hand'), P = () => Q(s, { t: ['p1'], opts: [/command/i] }); cast(s, cg, 0, n(2, 'Mountain')); res(s, 'Gatekeeper resolved'); stack_(s); res(s, 'its trigger resolved', [Q(s, { t: [fr] })]); zones(s, 'exile'); cast(s, re, 0, n(4, 'Mountain'), [P()], { x: 3 }); lands(s); stack_(s); res(s, "the Gatekeeper's trigger resolved", [P()]); lives(s); stack_(s); res(s, "Daredevil's trigger resolved", [P()]); lives(s); stack_(s);
    res(s, 'Earthquake resolved', [P()]); lives(s); zones(s, 'graveyard'); zone(s, 'command'); stack_(s); ch(s, dd); res(s, "Daredevil's trigger resolved", [P()]); lives(s); zone(s, 'command'); stack_(s);
  },
  'R9-192'() {
    const s = new S('R9-192', [{ battlefield: ['Pumpkin Bombs', ...n(5, 'Mountain')], hand: ['Mana Geyser', 'Mountain', 'Lightning Bolt'], library: ['Platinum Angel', 'Char', 'Mountain'] }, { battlefield: n(5, 'Forest'), hand: ['Lab Relic', 'Lab Elf'] }, { battlefield: n(4, 'Forest') }], T8);
    perms(s, 'Forest', 1).slice(0, 4).forEach((i) => tapd(s, i)); perms(s, 'Forest', 2).slice(0, 3).forEach((i) => tapd(s, i)); lands(s, 1); lands(s, 2); const pb = bf(s, 'Pumpkin Bombs'), pa = libTop(s), mo = inz(s, 'Mountain', 'hand'), lb = inz(s, 'Lightning Bolt', 'hand'), d = [inz(s, 'Lab Relic', 'hand', 1), inz(s, 'Lab Elf', 'hand', 1)]; use(s, pb, 0, 0, [], [Q(s, { t: ['p1', mo, lb] })]); zone(s, 'graveyard'); ch(s, pb); stack_(s); res(s, "the Bombs' ability resolved"); zone(s, 'hand'); lives(s); ch(s, pb);
    cast(s, 'Mana Geyser', 0, n(5, 'Mountain')); res(s, 'Geyser resolved'); float(s); costs(s, pa); cast(s, pa, 0, []); float(s); res(s, 'Angel resolved'); ch(s, pa); goto_(s, 9, 'main1'); ch(s, pb); use(s, pb, 0, 1, [], [Q(s, { t: ['p2', ...d] }, 1)]); zone(s, 'graveyard', 1); res(s, "the Bombs' ability resolved"); ch(s, pb); lives(s); cntHands(s);
  },
  'R9-197'() {
    const s = new S('R9-197', [{ battlefield: ['Lab Bear', ...n(10, 'Mountain')], hand: ['Mana Geyser', 'Darksteel Angel', "Chandra's Ignition"] }, { battlefield: ['Lab Elf', ...n(5, 'Forest')] }, { battlefield: ['Lab Ox', 'Lab Dragon', ...n(5, 'Forest')] }], T8);
    life(s, 1, 4); perms(s, 'Forest', 1).forEach((i) => tapd(s, i)); perms(s, 'Forest', 2).slice(0, 4).forEach((i) => tapd(s, i)); lands(s, 1); lands(s, 2); const da = inz(s, 'Darksteel Angel', 'hand'), dr = bf(s, 'Lab Dragon', 2); cast(s, 'Mana Geyser', 0, n(5, 'Mountain')); res(s, 'Geyser resolved'); float(s); costs(s, da); cast(s, da, 0, []); float(s); res(s, 'Angel resolved'); ch(s, da); cast(s, "Chandra's Ignition", 0, n(5, 'Mountain'), [Q(s, { t: [da] })]); res(s, 'Ignition resolved'); lives(s); lost(s); ch(s, da); ch(s, dr); boards(s); zones(s, 'graveyard'); zones(s, 'battlefield'); zone(s, 'library', 1); who(s);
  },
  'R9-202'() {
    const MJ = 'Mjölnir, Hammer of Thor', s = new S('R9-202', [{ command: ['Daredevil, Fearless Fighter'], battlefield: n(7, 'Mountain'), hand: [MJ], library: ['Stick, Fearless Mentor'] }, { battlefield: ['Lab Dragon'] }, {}], T8);
    const dd = cmd(s), mj = inz(s, MJ, 'hand'), dr = bf(s, 'Lab Dragon', 1), st = libTop(s), P = () => Q(s, { t: ['p1'] }); cast(s, mj, 0, n(4, 'Mountain')); res(s, 'Mjölnir resolved', [Q(s, { t: [dr] })]); res(s, 'its trigger resolved', [Q(s, { t: [dr] })]); ch(s, dr); use(s, mj, eq, 0, ['Mountain'], [Q(s, { t: [dd] })]); res(s, 'equip resolved'); ch(s, dd); att(s, [dd], 2); stack_(s); res(s, 'attack trigger resolved', [P()]); lives(s); zone(s, 'exile'); stack_(s); res(s, 'the other trigger resolved', [P()]); lives(s); blk(s); dmg(s); people(s); goto_(s, 8, 'main2'); costs(s, st); cast(s, st, 0, n(2, 'Mountain'), [], {}, 'exile'); res(s, 'Stick resolved'); ch(s, st); lands(s);
  },
  'R9-207'() {
    const s = new S('R9-207', [{ battlefield: ['Ian the Reckless', 'Shadowspear', ...n(3, 'Mountain')] }, { battlefield: ['Invisible Stalker'] }], T8);
    const ia = bf(s, 'Ian the Reckless'), sh = bf(s, 'Shadowspear'), is = bf(s, 'Invisible Stalker', 1); tapd(s, is); ch(s, is); use(s, sh, eq, 0, n(2, 'Mountain'), [Q(s, { t: [ia] })]); res(s, 'equip resolved'); ch(s, ia); attempt(s, "the attack without Shadowspear's other ability, to see what Ian's trigger may target", () => { att(s, [ia], 1, [Q(s, { t: [is] })]); return true; }); use(s, sh, other, 0, ['Mountain']); res(s, "Shadowspear's ability resolved"); ch(s, is);
    att(s, [ia], 1, [Q(s, { t: [is] })]); stack_(s); res(s, "Ian's trigger resolved", [Q(s, { may: true, t: [is] })]); lives(s); zones(s, 'graveyard'); ch(s, ia); blk(s); dmg(s);
  },
  'R9-212'() {
    const NA = "Ni'Var Science Academy", s = new S('R9-212', [{ battlefield: ['Ojer Pakpatiq, Deepest Epoch', 'Island', 'Sky Diamond'], hand: ['Phantasmal Image', NA] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }], T8);
    const op = bf(s, 'Ojer Pakpatiq, Deepest Epoch'), pi = inz(s, 'Phantasmal Image', 'hand'), na = inz(s, NA, 'hand'); cast(s, pi, 0, ['Island', 'Sky Diamond']); res(s, 'Image resolved', [Q(s, { t: [op, pi] })]); ch(s, pi); ch(s, op); stack_(s); zones(s, 'graveyard'); res(s, "the original's trigger resolved"); ch(s, op); lands(s); const top = libTop(s); W(s, [Q(s, { modes: [/surveil/i] })], () => landNow(s, na)); s.show('Academy played'); ch(s, na); stack_(s); res(s, 'surveil resolved', [Q(s, { top: [top], t: [top] })]); lib(s, 0, 2); zone(s, 'graveyard');
    cast(s, 'Lightning Bolt', 1, ['Mountain'], [Q(s, { t: [pi] }, 1)]); stack_(s); for (let k = 1; k < 7 && s.snap.stack.items.length; k++) { res(s, `resolved (${k})`); zones(s, 'graveyard'); stack_(s); } others(s); lives(s);
  },
  'R9-217'() {
    const s = new S('R9-217', [{ battlefield: ['The Caretaker', ...n(6, 'Island')], hand: ['Sublime Epiphany'] }, { battlefield: n(4, 'Swamp'), hand: ['Damnation'] }, { battlefield: ['Lab Dragon'], library: ['Mountain', 'Mountain', 'Char'] }], T8);
    const dr = bf(s, 'Lab Dragon', 2); turnOf(s, 1, 'main1'); cast(s, 'Damnation', 1, n(4, 'Swamp')); cast(s, 'Sublime Epiphany', 0, n(6, 'Island'), [Q(s, { modes: [[/counter target spell/i, /return target nonland/i, /draw/i]], t: [onSt(s, 'Damnation'), dr, 'p0'] })]); topOf(s); stack_(s); res(s, 'Epiphany resolved'); stack_(s); zones(s, 'graveyard'); zones(s, 'hand'); cntHands(s); others(s);
    const A = () => Q(s, { t: ['p2', 'p2'] }); goto_(s, 9, 'end', [A()]); stack_(s); res(s, "the Caretaker's trigger resolved", [A()]); zones(s, 'exile'); stack_(s); topOf(s); res(s, 'Char resolved', [A()]); lives(s); zones(s, 'graveyard'); zones(s, 'exile'); goto_(s, 10, 'end'); stack_(s);
  },
});
