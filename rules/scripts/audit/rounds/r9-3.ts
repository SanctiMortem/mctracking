// @ts-nocheck
/** Audit round 9, chunk 3: transcripts of the described plays. `npx tsx <this file> R9-003 …` plays some, without ids all. */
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
  'R9-003'() {
    const s = new S('R9-003', [{ command: ['Daredevil, Fearless Fighter'], battlefield: n(12, 'Mountain'), hand: ['Fortune Thief'], library: ['Platinum Angel'] }, {}], T8);
    const dd = cmd(s), ft = inz(s, 'Fortune Thief', 'hand'), pa = libTop(s), P = () => Q(s, { t: ['p1'] }); life(s, 0, 5); costs(s, ft, 0, { faceDown: 'morph' }); cast(s, ft, 0, n(3, 'Mountain'), [], { faceDown: 'morph' }); topOf(s); res(s, 'Thief resolved'); ch(s, ft); att(s, [dd]); stack_(s); faceUp(s, ft, 0, n(2, 'Mountain')); s.show('turned face up'); stack_(s); ch(s, ft); res(s, 'attack trigger resolved', [P()]); lives(s); lost(s); zone(s, 'exile'); stack_(s); res(s, 'damage trigger resolved', [P()]); lives(s); blk(s); dmg(s);
    goto_(s, 8, 'main2'); costs(s, pa); cast(s, pa, 0, n(7, 'Mountain'), [], {}, 'exile'); res(s, 'Angel resolved'); ch(s, pa); lands(s); lives(s);
  },
  'R9-008'() {
    const s = new S('R9-008', [{ battlefield: ['Geist of Saint Thalia', ...n(7, 'Island')], hand: ['Shark Typhoon', 'Midnight Clock'] }, {}], T8);
    const st = inz(s, 'Shark Typhoon', 'hand'), mc = inz(s, 'Midnight Clock', 'hand'); costs(s, st); cast(s, st, 0, n(5, 'Island')); stack_(s); lands(s); res(s, 'Typhoon resolved'); stack_(s); others(s); costs(s, mc); cast(s, mc, 0, n(2, 'Island')); lands(s); stack_(s); res(s, "the Typhoon's trigger resolved"); others(s); stack_(s); res(s, 'Clock resolved'); ch(s, mc); others(s);
  },
  'R9-013'() {
    const s = new S('R9-013', [{ battlefield: n(5, 'Mountain'), hand: ['Fortune Thief'] }, { battlefield: n(6, 'Mountain'), hand: ['Char', 'Orcish Cannonade'] }], T8);
    const ft = inz(s, 'Fortune Thief', 'hand'); life(s, 0, 3); costs(s, ft, 0, { faceDown: 'morph' }); cast(s, ft, 0, n(3, 'Mountain'), [], { faceDown: 'morph' }); res(s, 'Thief resolved'); ch(s, ft); next(s, 'beginning_of_combat'); cast(s, 'Char', 1, n(3, 'Mountain'), [Q(s, { t: ['p0'] }, 1)]); prio(s, 0); faceUp(s, ft, 0, n(2, 'Mountain')); s.show('turned face up'); stack_(s); who(s); ch(s, ft); res(s, 'Char resolved'); lives(s); lost(s); cntHands(s); cast(s, 'Orcish Cannonade', 1, n(3, 'Mountain'), [Q(s, { t: ['p0'] }, 1)]); res(s, 'Cannonade resolved'); lives(s); lost(s); cntHands(s); stack_(s);
  },
  'R9-018'() {
    const s = new S('R9-018', [{ command: ['Seven of Nine'], battlefield: n(5, 'Swamp'), hand: ['Deadly Rollick', 'Shambling Ghast'] }, { battlefield: ['Mystic Remora', 'Lab Dragon', 'Island'] }], T8);
    cmd(s); const ro = inz(s, 'Deadly Rollick', 'hand'), dr = bf(s, 'Lab Dragon', 1), mr = bf(s, 'Mystic Remora', 1); costs(s, ro); cast(s, ro, 0, [], [Q(s, { t: [dr] })], otherWay(s, ro)); lands(s); stack_(s); cntHands(s); res(s, "the Remora's trigger resolved", [Q(s, { pay: n(4, 'Swamp') })]); lands(s); cntHands(s); stack_(s); res(s, 'Rollick resolved'); zones(s, 'exile'); cast(s, 'Shambling Ghast', 0, ['Swamp']); stack_(s); res(s, 'Ghast resolved'); others(s); goto_(s, 9, 'upkeep'); stack_(s); ch(s, mr); res(s, 'cumulative upkeep resolved', [Q(s, { pay: ['Island'] }, 1)]); ch(s, mr); lands(s, 1);
  },
  'R9-023'() {
    const s = new S('R9-023', [{ command: ['Seven of Nine'], battlefield: n(6, 'Swamp'), hand: ['Professor Onyx', 'Deadly Rollick'] }, { battlefield: ['Lab Dragon', 'Lab Ox', 'Lab Bear', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const so = cmd(s), po = inz(s, 'Professor Onyx', 'hand'), ro = inz(s, 'Deadly Rollick', 'hand'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); cast(s, po, 0, n(6, 'Swamp')); res(s, 'Onyx resolved'); ch(s, po); costs(s, ro); cast(s, ro, 0, [], [Q(s, { t: [dr] })], otherWay(s, ro)); lands(s); stack_(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [Q(s, { t: [so] }, 1)]); stack_(s); res(s, 'Kill resolved', [Q(s, { opts: [/command/i] })]); zone(s, 'command'); zone(s, 'graveyard'); stack_(s); res(s, "Onyx's trigger resolved"); lives(s); stack_(s); res(s, 'Rollick resolved'); zones(s, 'exile');
    use(s, po, loy(-3), 0, [], [Q(s, { t: ['p1'] })]); ch(s, po); res(s, 'the −3 resolved', [Q(s, { t: ['p1'] }), Q(s, { t: [ox] }, 1)]); boards(s); zones(s, 'graveyard'); lives(s);
  },
  'R9-028'() {
    const s = new S('R9-028', [{ battlefield: ['Voltaic Visionary', ...n(5, 'Mountain')], library: ['Fortune Thief'] }, { battlefield: ['Lab Dragon'] }, {}, {}], T8);
    const vv = bf(s, 'Voltaic Visionary'), ft = libTop(s), dr = bf(s, 'Lab Dragon', 1); life(s, 0, 4); use(s, vv, other, 0, []); res(s, "Visionary's ability resolved"); lives(s); zone(s, 'exile'); offered(s, ft); costs(s, ft, 0, { faceDown: 'morph' }); cast(s, ft, 0, n(3, 'Mountain'), [], { faceDown: 'morph' }, 'exile'); topOf(s); stack_(s); res(s, 'transform trigger resolved'); ch(s, vv); stack_(s); res(s, 'Thief resolved'); ch(s, ft); goto_(s, 9, 'main1'); att(s, [dr], 0); tryBlk(s, 'the Berserker blocks Lab Dragon', [[vv, dr]]); ch(s, vv); tryBlk2(s, vv, dr); tryBlk(s, 'the face-down creature blocks Lab Dragon', [[ft, dr]]); blk(s); prio(s, 0); faceUp(s, ft, 0, n(2, 'Mountain')); s.show('turned face up'); ch(s, ft); dmg(s); lost(s);
  },
  'R9-033'() {
    const s = new S('R9-033', [{ battlefield: ['Troop of Ponies', 'Resurrection Orb', ...n(2, 'Mountain')], library: n(6, 'Mountain') }, { battlefield: n(2, 'Mountain'), hand: ['Untimely Malfunction'] }], T8);
    const tp = bf(s, 'Troop of Ponies'), ro = bf(s, 'Resurrection Orb'), [m1, m2] = s.t.players[0].zones.library; wear(s, ro, tp); ch(s, tp); use(s, tp, 0, 0, n(2, 'Mountain')); stack_(s); lands(s); zone(s, 'graveyard'); cast(s, 'Untimely Malfunction', 1, n(2, 'Mountain'), [Q(s, { modes: [/destroy target artifact/i], t: [ro] }, 1)]); res(s, 'Malfunction resolved'); zones(s, 'graveyard'); stack_(s); res(s, "the Orb's trigger resolved"); stack_(s); zone(s, 'graveyard'); res(s, "the Ponies' ability resolved", [Q(s, { t: [m1, m2, m1, m2] })]); lands(s); zone(s, 'hand'); zone(s, 'graveyard'); lib(s);
    goto_(s, 8, 'end'); stack_(s); zone(s, 'graveyard'); res(s, "the Orb's delayed return resolved"); ch(s, tp); zone(s, 'graveyard'); attempt(s, "the Ponies' ability this turn, with the lands untapped by set-up for this try only", () => { mineAll(s).filter((i) => s.name(i) === 'Mountain').forEach((i) => tapd(s, i, false)); return use(s, tp, 0, 0, n(2, 'Mountain')); });
  },
  'R9-038'() {
    const s = new S('R9-038', [{ battlefield: ['Ojer Pakpatiq, Deepest Epoch', 'Midnight Clock', 'Mystic Remora', ...n(5, 'Island')], hand: ['Consider the Prime Directive', ...n(2, 'Island')], library: n(20, 'Island') }, { battlefield: ['Lab Ox'] }], T8);
    trimLib(s, 0, 20); const mc = bf(s, 'Midnight Clock'), mr = bf(s, 'Mystic Remora'), cp = inz(s, 'Consider the Prime Directive', 'hand'), ox = bf(s, 'Lab Ox', 1); turnOf(s, 1, 'main1'); counters(s, mc, 'hour', 11 - (s.t.cards[mc].counters.hour ?? 0)); counters(s, mr, 'age', 1); ch(s, mc); ch(s, mr); cntHands(s); cast(s, cp, 0, n(3, 'Island'), [Q(s, { modes: [[1]], t: [ox] })]); stack_(s); res(s, "Ojer's trigger resolved"); stack_(s); res(s, 'Directive resolved', [Q(s, { t: [ox] })]); cntHands(s); ch(s, ox); zone(s, 'exile'); ch(s, ox);
    goto_(s, 10, 'upkeep', [Q(s, { order: [/Remora/i, /Clock/i, /Consider|rebound/i] })]); lands(s); stack_(s); ch(s, mc); res(s, 'the rebound trigger resolved', [Q(s, { modes: [[1]], t: [ox] })]); stack_(s); lands(s); res(s, 'Directive resolved', [Q(s, { t: [ox] })]); cntHands(s); ch(s, ox); zone(s, 'graveyard'); zone(s, 'exile'); stack_(s); res(s, "the Clock's counter trigger resolved"); ch(s, mc); stack_(s); res(s, 'the twelfth-counter trigger resolved'); cntHands(s); zone(s, 'graveyard'); zone(s, 'exile'); ch(s, mc); stack_(s); res(s, "the Remora's cumulative upkeep resolved", [Q(s, { pay: n(2, 'Island') })]); ch(s, mr); lands(s); cntHands(s);
  },
  'R9-043'() {
    const s = new S('R9-043', [{ command: ['Seven of Nine'], battlefield: ['Chrome Host Seedshark', ...n(7, 'Island'), 'Swamp'], hand: ['Ember Island Production', 'Perfected Theory'], library: n(20, 'Island') }, {}, {}, {}], T8);
    trimLib(s, 0, 20); const so = cmd(s), look_ = () => { cntHands(s); stack_(s); others(s); }; cast(s, 'Ember Island Production', 0, [...n(4, 'Island'), 'Swamp'], [Q(s, { modes: [[0]], t: [so], order: [/Seven/i, /Seedshark/i] })]); stack_(s); lands(s); res(s, 'first resolved'); look_(); res(s, 'second resolved'); look_(); res(s, 'Production resolved'); look_();
    const inc = mineAll(s).find((i) => s.t.cards[i].isToken && /Incubator/.test(s.name(i))); use(s, inc, other, 0, n(2, 'Island')); res(s, 'Incubator transformed'); ch(s, inc); cast(s, 'Perfected Theory', 0, ['Island'], [Q(s, { modes: [[1]], t: [inc] })]); for (let k = 1; k < 8 && s.snap.stack.items.length; k++) { stack_(s); res(s, `resolved (${k})`); cntHands(s); } look_();
  },
  'R9-048'() {
    const s = new S('R9-048', [{ battlefield: ["Chandra's Incinerator", 'Ankh of Mishra'], hand: ['Mountain'] }, { battlefield: ['Lab Ox', 'Troop of Ponies', 'Mountain'], hand: ['Mountain'], library: n(6, 'Mountain') }], T8);
    const ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Troop of Ponies', 1), hm = inz(s, 'Mountain', 'hand', 1), my = inz(s, 'Mountain', 'hand'), A = () => Q(s, { t: [ox] }); turnOf(s, 1, 'main1'); const [m1, m2] = s.t.players[1].zones.library; W(s, [A()], () => { s.act({ kind: 'play_land', seat: 1, iid: hm }, 'plays Mountain'); s.replies(); }); stack_(s); res(s, "the Ankh's trigger resolved", [A()]); lives(s); stack_(s); res(s, "the Incinerator's trigger resolved", [A()]); ch(s, ox); stack_(s);
    use(s, be, 0, 1, n(2, 'Mountain')); stack_(s); res(s, "the Ponies' ability resolved", [Q(s, { t: [m1, m2, m1, m2] }, 1)]); lands(s, 1); zone(s, 'hand', 1); stack_(s); res(s, "the Ankh's trigger resolved", [A()]); lives(s); stack_(s); res(s, "the Incinerator's trigger resolved", [A()]); ch(s, ox); zones(s, 'graveyard'); goto_(s, 10, 'main1'); landNow(s, my); stack_(s); res(s, "the Ankh's trigger resolved"); lives(s); stack_(s);
  },
  'R9-053'() {
    const s = new S('R9-053', [{ battlefield: ['Repercussion', 'Lab Ox', ...n(2, 'Mountain')], hand: ['Cemetery Gatekeeper'] }, { battlefield: ['Sire of Seven Deaths', 'Mountain'], hand: ['Mountain', 'Spear Spewer'] }, { graveyard: ['Lab Bear'] }, {}], T8);
    const cg = inz(s, 'Cemetery Gatekeeper', 'hand'), ox = bf(s, 'Lab Ox'), si = bf(s, 'Sire of Seven Deaths', 1), be = inz(s, 'Lab Bear', 'graveyard', 2), hm = inz(s, 'Mountain', 'hand', 1); cast(s, cg, 0, n(2, 'Mountain')); res(s, 'Gatekeeper resolved'); res(s, 'its trigger resolved', [Q(s, { t: [be] })]); zones(s, 'exile'); goto_(s, 9, 'main1'); s.act({ kind: 'play_land', seat: 1, iid: hm }, 'plays Mountain'); s.replies(); stack_(s); lives(s); cast(s, 'Spear Spewer', 1, ['Mountain']); stack_(s); res(s, 'first resolved'); lives(s); every(s, 'resolved');
    att(s, [si], 0); ch(s, si); tryBlk(s, 'Lab Ox alone blocks Sire', [[ox, si]]); blk(s, [[cg, si], [ox, si]]); dmg(s, [Q(s, { div: (l) => (/Gatekeeper/.test(l) ? 1 : 3) }, 1), Q(s, {})]); zones(s, 'graveyard'); stack_(s); every(s, 'resolved'); lives(s); ch(s, si); zones(s, 'graveyard');
  },
  'R9-058'() {
    const s = new S('R9-058', [{ battlefield: ['Metallurgic Summonings', 'Talrand, Sky Summoner', 'Archmage Emeritus', ...n(5, 'Lab Relic'), ...n(8, 'Island')], hand: ['Consider the Prime Directive'], library: n(20, 'Island') }, { battlefield: ['Lab Ox', ...n(2, 'Island')], hand: ['Lab No'] }], T8);
    trimLib(s, 0, 20); const ms = bf(s, 'Metallurgic Summonings'), ox = bf(s, 'Lab Ox', 1), cp = inz(s, 'Consider the Prime Directive', 'hand'); attempt(s, 'the second ability of Metallurgic Summonings', () => use(s, ms, 1, 0, n(5, 'Island'))); cast(s, cp, 0, n(3, 'Island'), [Q(s, { modes: [[1]], t: [ox] })]); stack_(s); cast(s, 'Lab No', 1, n(2, 'Island'), [Q(s, { t: [onSt(s, 'Consider the Prime Directive')] }, 1)]); res(s, 'Lab No resolved'); zones(s, 'graveyard'); stack_(s); every(s, 'resolved'); cntHands(s); mineAll(s).filter((i) => s.t.cards[i].isToken).forEach((i) => ch(s, i)); ch(s, ox);
    use(s, ms, 1, 0, n(5, 'Island')); zone(s, 'exile'); lands(s); res(s, 'the second ability resolved'); zone(s, 'hand'); zone(s, 'graveyard'); zone(s, 'exile'); cntHands(s);
  },
  'R9-063'() {
    const s = new S('R9-063', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['Descent into Avernus', 'Zo-Zu the Punisher'], library: ['Lab Bear', 'Mountain'] }, { hand: ['Mountain'] }], T8);
    const dd = cmd(s), da = bf(s, 'Descent into Avernus'), mo = s.t.players[0].zones.library[1], hm = inz(s, 'Mountain', 'hand', 1), P = () => Q(s, { t: ['p1'] }), tr = () => [0, 1].forEach((k) => s.note(`runner: ${nm(s, k)} controls ${treas(s, k).length} Treasures`)); turnOf(s, 0, 'upkeep'); stack_(s); res(s, "Descent's trigger resolved", [P()]); ch(s, da); tr(); lives(s); stack_(s); res(s, "Daredevil's trigger resolved", [P()]); lives(s); goto_(s, 8, 'main1'); zone(s, 'hand'); att(s, [dd], 1, [P()]); stack_(s); res(s, 'attack trigger resolved', [P()]); lives(s); zone(s, 'exile'); stack_(s); blk(s); dmg(s);
    goto_(s, 8, 'main2'); offered(s, mo); W(s, [P()], () => landNow(s, mo)); s.show('Mountain played'); lands(s); drops(s); stack_(s); res(s, "Zo-Zu's trigger resolved", [P()]); lives(s); stack_(s); res(s, "Daredevil's trigger resolved", [P()]); lives(s); goto_(s, 9, 'main1'); ch(s, da); lives(s); W(s, [P()], () => { s.act({ kind: 'play_land', seat: 1, iid: hm }, 'plays Mountain'); s.replies(); }); stack_(s); res(s, "Zo-Zu's trigger resolved", [P()]); lives(s); stack_(s);
  },
  'R9-068'() {
    const s = new S('R9-068', [{ battlefield: ['Manabarbs', ...n(4, 'Mountain')], hand: ['Furnace of Rath'] }, { battlefield: ['Mind Stone', ...n(2, 'Mountain')], hand: ['Orcish Cannonade'] }], T8);
    cast(s, 'Furnace of Rath', 0, n(4, 'Mountain')); stack_(s); lives(s); every(s, 'resolved'); others(s); goto_(s, 9, 'main1'); cntHands(s); cast(s, 'Orcish Cannonade', 1, ['Mountain', 'Mountain', 'Mind Stone'], [Q(s, { t: ['p0'] }, 1)]); stack_(s); lands(s, 1); every(s, 'resolved'); cntHands(s); lives(s);
  },
  'R9-073'() {
    const s = new S('R9-073', [{ battlefield: n(3, 'Island'), hand: ['Nyota Uhura, Communications'] }, { battlefield: n(3, 'Island'), hand: ['Consider the Prime Directive'] }, { battlefield: n(2, 'Island'), hand: ['Mind Stone'] }, { battlefield: n(3, 'Island'), hand: ['Midnight Clock'] }], T8);
    const nu = inz(s, 'Nyota Uhura, Communications', 'hand'); cast(s, nu, 0, n(3, 'Island')); stack_(s); res(s, 'Uhura resolved', [Q(s, { num: 3, opts: [/^3$/] })]); ch(s, nu); memo(s, nu); stack_(s); cast(s, 'Consider the Prime Directive', 1, n(3, 'Island'), [Q(s, { modes: [[1]], t: [nu] }, 1)]); stack_(s); cntHands(s); res(s, 'first resolved'); cntHands(s); stack_(s); res(s, 'second resolved', [Q(s, { t: [nu] }, 1)]); cntHands(s); ch(s, nu); goto_(s, 10, 'main1'); cntHands(s); cast(s, 'Mind Stone', 2, n(2, 'Island')); stack_(s); res(s, 'Mind Stone resolved'); cntHands(s); goto_(s, 11, 'main1'); cntHands(s); cast(s, 'Midnight Clock', 3, n(3, 'Island')); stack_(s); res(s, 'first resolved'); cntHands(s); res(s, 'second resolved'); cntHands(s); ch(s, nu); goto_(s, 12, 'upkeep'); ch(s, nu); lands(s);
  },
  'R9-078'() {
    const s = new S('R9-078', [{ battlefield: ['Mind Stone', ...n(2, 'Island'), ...n(2, 'Swamp')], hand: ['Phenomenon Investigators'] }, { battlefield: n(2, 'Mountain'), hand: ['Untimely Malfunction'] }], T8);
    const pi = inz(s, 'Phenomenon Investigators', 'hand'), ms = bf(s, 'Mind Stone'); cast(s, pi, 0, ['Mind Stone', 'Island', 'Swamp', 'Swamp']); res(s, 'Investigators resolved', [Q(s, { modes: [/doubt/i], opts: [/doubt/i] })]); ch(s, pi); memo(s, pi); stack_(s); goto_(s, 8, 'end'); stack_(s); topOf(s); cast(s, 'Untimely Malfunction', 1, n(2, 'Mountain'), [Q(s, { modes: [/destroy target artifact/i], t: [ms] }, 1)]); res(s, 'Malfunction resolved'); zones(s, 'graveyard'); stack_(s); cntHands(s); res(s, 'the Doubt trigger resolved', [Q(s, { t: [pi] })]); zone(s, 'hand'); cntHands(s); lands(s);
    goto_(s, 10, 'main1'); cast(s, pi, 0, [...n(2, 'Island'), ...n(2, 'Swamp')]); res(s, 'Investigators resolved', [Q(s, { modes: [/believe/i], opts: [/believe/i] })]); ch(s, pi); memo(s, pi); goto_(s, 10, 'end'); stack_(s); others(s);
  },
  'R9-083'() {
    const MJ = 'Mjölnir, Hammer of Thor', s = new S('R9-083', [{ command: ['Daredevil, Fearless Fighter'], battlefield: [MJ, ...n(6, 'Mountain')], library: ['T-45 Power Armor'] }, {}], T8);
    const dd = cmd(s), mj = bf(s, MJ), ta = libTop(s), P = () => Q(s, { t: ['p1'] }); use(s, mj, eq, 0, ['Mountain'], [Q(s, { t: [dd] })]); res(s, 'equip resolved'); ch(s, dd); att(s, [dd]); stack_(s); res(s, 'attack trigger resolved', [P()]); lives(s); zone(s, 'exile'); stack_(s); res(s, 'damage trigger resolved', [P()]); lives(s); blk(s); dmg(s); people(s); goto_(s, 8, 'main2'); costs(s, ta); cast(s, ta, 0, n(2, 'Mountain'), [], {}, 'exile'); res(s, 'Armor resolved'); people(s); stack_(s); every(s, 'resolved'); people(s); use(s, ta, eq, 0, n(3, 'Mountain'), [Q(s, { t: [dd] })]); res(s, 'equip resolved'); ch(s, dd); people(s);
    goto_(s, 10, 'upkeep'); ch(s, dd); stack_(s); res(s, "the Armor's trigger resolved", [Q(s, { modes: [/trample/i], opts: [/trample/i] })]); ch(s, dd); people(s);
  },
  'R9-088'() {
    const s = new S('R9-088', [{ battlefield: [...n(3, 'Island'), 'Swamp'], hand: ['Mystic Sanctuary', 'Phenomenon Investigators'], graveyard: ['Deadly Rollick'], library: n(20, 'Island') }, {}], T8);
    trimLib(s, 0, 20); const my = inz(s, 'Mystic Sanctuary', 'hand'), ro = inz(s, 'Deadly Rollick', 'graveyard'), pi = inz(s, 'Phenomenon Investigators', 'hand'); W(s, [Q(s, { t: [ro] })], () => landNow(s, my)); s.show('Sanctuary played'); ch(s, my); stack_(s); res(s, 'its trigger resolved', [Q(s, { t: [ro] })]); lib(s); zone(s, 'graveyard'); cast(s, pi, 0, [...n(3, 'Island'), 'Swamp']); res(s, 'Investigators resolved', [Q(s, { modes: [/doubt/i], opts: [/doubt/i] })]); ch(s, pi); memo(s, pi); goto_(s, 8, 'end'); stack_(s); res(s, 'the Doubt trigger resolved', [Q(s, { t: [pi] })]); zone(s, 'hand'); cntHands(s); lib(s);
  },
  'R9-093'() {
    const s = new S('R9-093', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ["Butcher's Cleaver", 'Lab Ox', "Witch's Clinic", ...n(2, 'Mountain')], library: ['T-45 Power Armor'] }, { battlefield: n(2, 'Mountain'), hand: ['Untimely Malfunction'] }], T8);
    const dd = cmd(s), bc = bf(s, "Butcher's Cleaver"), wc = bf(s, "Witch's Clinic"), P = () => Q(s, { t: ['p1'] }); wear(s, bc, dd); ch(s, dd); att(s, [dd]); stack_(s); res(s, 'attack trigger resolved', [P()]); lives(s); zone(s, 'exile'); stack_(s); res(s, 'damage trigger resolved', [P()]); lives(s); blk(s); cast(s, 'Untimely Malfunction', 1, n(2, 'Mountain'), [Q(s, { modes: [/destroy target artifact/i], t: [bc] }, 1)]); use(s, wc, 1, 0, n(2, 'Mountain'), [Q(s, { t: [dd] })]); stack_(s); lands(s); res(s, "the Clinic's ability resolved"); ch(s, dd); res(s, 'Malfunction resolved'); ch(s, dd); zones(s, 'graveyard'); dmg(s); ch(s, dd);
  },
  'R9-098'() {
    const RE = "U.S.S. Reliant, From Hell's Heart", s = new S('R9-098', [{ battlefield: [...n(4, 'Swamp'), 'Island'], hand: [RE, 'Perfected Theory'], graveyard: ['Silent Hallcreeper'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const re = inz(s, RE, 'hand'), sh = inz(s, 'Silent Hallcreeper', 'graveyard'); cast(s, re, 0, n(4, 'Swamp')); res(s, 'Reliant resolved', [Q(s, { t: [sh] })]); ch(s, re); stack_(s); res(s, 'its trigger resolved', [Q(s, { t: [sh] })]); ch(s, sh); cast(s, 'Perfected Theory', 0, ['Island'], [Q(s, { modes: [[1]], t: [sh] })]); res(s, 'Theory resolved'); ch(s, sh); use(s, re, kw('station'), 0, [], [Q(s, { t: [sh] })]); stack_(s); ch(s, sh); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [Q(s, { t: [sh] }, 1)]); res(s, 'Kill resolved'); ch(s, sh); zone(s, 'exile'); zone(s, 'graveyard'); stack_(s); res(s, 'station resolved'); ch(s, re);
  },
  'R9-103'() {
    const s = new S('R9-103', [{ battlefield: ['Lab Ox', ...n(9, 'Swamp')], hand: ["Archenemy's Charm", 'Rise of the Deathbringer', 'Shambling Ghast'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Bear', 'Lab Elf'] }], T8);
    const ox = bf(s, 'Lab Ox'), dr = bf(s, 'Lab Dragon', 1), sg = inz(s, 'Shambling Ghast', 'hand'); cast(s, "Archenemy's Charm", 0, n(3, 'Swamp'), [Q(s, { modes: [[2]], t: [ox] })]); res(s, 'Charm resolved'); ch(s, ox); cntHands(s); cast(s, 'Rise of the Deathbringer', 0, n(5, 'Swamp'), [Q(s, { modes: [[1]] })]); topOf(s); res(s, 'Rise resolved'); boards(s); zones(s, 'graveyard'); lives(s); cntHands(s); cast(s, sg, 0, ['Swamp']); res(s, 'Ghast resolved'); ch(s, sg); att(s, [ox], 2); blk(s); dmg(s); goto_(s, 9, 'upkeep'); ch(s, ox); ch(s, dr); lives(s);
  },
  'R9-108'() {
    const s = new S('R9-108', [{ battlefield: ['Silent Hallcreeper', 'Lab Dragon'] }, {}, {}, { battlefield: ['Lab Dragon'] }], T8);
    const sh = bf(s, 'Silent Hallcreeper'), ld = bf(s, 'Lab Dragon'), dd = bf(s, 'Lab Dragon', 3), A = () => Q(s, { modes: [[0]] }), B = () => Q(s, { modes: [/copy/i], t: [ld] }); att(s, [sh], 1); blk(s); dmg(s, [A()]); res(s, 'its trigger resolved', [A()]); ch(s, sh); goto_(s, 12, 'main1'); att(s, [sh], 2); blk(s); dmg(s, [B()]); stack_(s); res(s, 'its trigger resolved', [B()]); ch(s, sh); abs(s, sh); ch(s, ld);
    goto_(s, 16, 'main1'); att(s, [sh], 3); blk(s, [[dd, sh]]); dmg(s); ch(s, sh); ch(s, dd); stack_(s); zones(s, 'graveyard');
  },
  'R9-113'() {
    const s = new S('R9-113', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ["Witch's Clinic", ...n(4, 'Mountain')], hand: ['Spider-Punk'], library: ['Mountain'] }, { battlefield: n(3, 'Island'), hand: ["Subcommander T'Pol"] }], T8);
    const dd = cmd(s), wc = bf(s, "Witch's Clinic"), sp = inz(s, 'Spider-Punk', 'hand'); cast(s, sp, 0, n(2, 'Mountain')); res(s, 'Spider-Punk resolved', [Q(s, { modes: [/haste/i], opts: [/haste/i] })]); ch(s, sp); stack_(s); att(s, [dd, sp]); stack_(s); res(s, 'attack trigger resolved', [Q(s, { t: ['p1'] })]); zone(s, 'exile'); lives(s); stack_(s); blk(s); use(s, wc, 1, 0, n(2, 'Mountain'), [Q(s, { t: [dd] })]); const a = onSt(s, "Witch's Clinic"), T = () => Q(s, { modes: [[0]], t: [a] }, 1); cast(s, "Subcommander T'Pol", 1, n(3, 'Island')); stack_(s); res(s, "T'Pol resolved", [T()]); stack_(s); res(s, 'its trigger resolved', [T()]); stack_(s); res(s, "the Clinic's ability resolved"); ch(s, dd); stack_(s); dmg(s);
  },
  'R9-118'() {
    const s = new S('R9-118', [{ battlefield: ['Silent Hallcreeper', 'Lab Dragon', ...n(3, 'Island')], hand: ['Glasspool Mimic'] }, {}, {}, {}], T8);
    const sh = bf(s, 'Silent Hallcreeper'), ld = bf(s, 'Lab Dragon'), gm = inz(s, 'Glasspool Mimic', 'hand'), A = () => Q(s, { modes: [[0]] }); att(s, [sh], 1); blk(s); dmg(s, [A()]); res(s, 'its trigger resolved', [A()]); ch(s, sh); goto_(s, 8, 'main2'); cast(s, gm, 0, n(3, 'Island')); res(s, 'Mimic resolved', [Q(s, { t: [sh] })]); ch(s, gm); ch(s, sh); goto_(s, 12, 'main1'); att(s, [sh, gm], 1); blk(s); cntHands(s);
    const pickMode = (q) => { if (q.kind === 'choose_modes') { s.note(`runner: offered: ${q.options.map((o, i) => `${o}${q.unavailable?.[i] ? ` (off: ${q.unavailable[i]})` : ''}`).join(' | ')}`); return /Mimic/.test(q.text) || !q.unavailable?.[0] ? ['2'] : ['1']; } return Q(s, { t: [ld, ld], order: [/Hallcreeper/i, /Mimic/i] })[1](q); }, B = [/[\s\S]/, pickMode, 0, true]; dmg(s, [B]); stack_(s); for (let k = 1; k < 5 && s.snap.stack.items.length; k++) { res(s, `resolved (${k})`, [B]); cntHands(s); stack_(s); } ch(s, sh); ch(s, gm);
  },
  'R9-123'() {
    const s = new S('R9-123', [{ battlefield: ["Chandra's Incinerator", ...n(3, 'Mountain')], hand: ['Orcish Cannonade'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Bear'] }], T8);
    const ci = bf(s, "Chandra's Incinerator"), ox = bf(s, 'Lab Ox', 1), A = () => Q(s, { t: [ox] }); att(s, [ci], 1); blk(s, [[ox, ci]]); cntHands(s); cast(s, 'Orcish Cannonade', 0, n(3, 'Mountain'), [Q(s, { t: ['p1'] })]); res(s, 'Cannonade resolved', [A()]); lives(s); cntHands(s); stack_(s); res(s, "the Incinerator's trigger resolved", [A()]); ch(s, ox); stack_(s); dmg(s, [Q(s, { div: (l) => (/Ox/.test(l) ? 1 : 5) })]); stack_(s); zones(s, 'graveyard'); ch(s, ci);
  },
  'R9-128'() {
    const s = new S('R9-128', [{ battlefield: ["Chandra's Incinerator", 'Repercussion'] }, { battlefield: ['Lab Dragon', 'Lab Ox'] }], T8);
    const ci = bf(s, "Chandra's Incinerator"), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1), A = () => Q(s, { t: [ox] }); att(s, [ci], 1); blk(s, [[dr, ci]]); dmg(s, [Q(s, { div: (l) => (/Dragon/.test(l) ? 5 : 1), order: [/Dragon/, /Incinerator/], t: [ox] })]); ch(s, ci); zones(s, 'graveyard'); for (let k = 1; k < 10 && s.snap.stack.items.length; k++) { stack_(s); res(s, `resolved (${k})`, [A()]); lives(s); } stack_(s); zones(s, 'graveyard'); ch(s, ci);
  },
  'R9-133'() {
    const s = new S('R9-133', [{ battlefield: ['Dreamshackle Geist', 'Shambling Ghast', 'Ojer Pakpatiq, Deepest Epoch'] }, { battlefield: ['Lab Dragon', 'Lab Bear', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const dg = bf(s, 'Dreamshackle Geist'), sg = bf(s, 'Shambling Ghast'), op = bf(s, 'Ojer Pakpatiq, Deepest Epoch'), dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 1), A = () => Q(s, { modes: [[0]], t: [dr] }), B = () => Q(s, { modes: [[0]], t: [be] }); next(s, 'beginning_of_combat', [A()]); stack_(s); res(s, "the Geist's trigger resolved", [A()]); ch(s, dr); att(s, [dg, sg, op], 1); tryBlk(s, 'Lab Dragon blocks Dreamshackle Geist', [[dr, dg]]); blk(s, [[be, sg]]); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [Q(s, { t: [op] }, 1)]); res(s, 'Kill resolved'); stack_(s); zone(s, 'graveyard'); res(s, "Ojer's trigger resolved"); ch(s, op); combat(s);
    dmg(s, [B()]); stack_(s); zones(s, 'graveyard'); ch(s, be); res(s, "the Ghast's trigger resolved", [B()]); ch(s, be); zones(s, 'graveyard'); goto_(s, 10, 'main1'); ch(s, op); abs(s, op); use(s, op, mana, 0, []); float(s); ch(s, op); stack_(s);
  },
  'R9-138'() {
    const s = new S('R9-138', [{ battlefield: ["Sorrow's Path", 'Lab Ox', 'Lab Ox'] }, { battlefield: ['Sire of Seven Deaths', 'Spear Spewer'] }], T8);
    const sp = bf(s, "Sorrow's Path"), [a, b] = perms(s, 'Lab Ox'), si = bf(s, 'Sire of Seven Deaths', 1), ss = bf(s, 'Spear Spewer', 1), both = () => { ch(s, a, 'A'); ch(s, b, 'B'); ch(s, si); ch(s, ss); }; att(s, [a, b], 1); blk(s, [[si, a], [ss, b]]); s.note(`runner: A is ${a}, B is ${b}`); use(s, sp, other, 0, [], [Q(s, { t: [si, ss] })]); stack_(s); topOf(s); res(s, 'first resolved', [Q(s, { may: true, pay: true })]); lives(s); stack_(s); res(s, 'second resolved'); lives(s); both(); combat(s); stack_(s); res(s, "the Path's ability resolved"); combat(s); stack_(s); dmg(s); both(); dmg(s); both(); zones(s, 'graveyard');
  },
  'R9-143'() {
    const s = new S('R9-143', [{ battlefield: ['Darksteel Angel', 'Basilisk Collar', ...n(2, 'Mountain')] }, { battlefield: ['Lab Dragon', 'Lab Ox', 'Lab Ox', ...n(2, 'Plains')], hand: ['Lab Exile'] }, {}], T8);
    const da = bf(s, 'Darksteel Angel'), bc = bf(s, 'Basilisk Collar'), dr = bf(s, 'Lab Dragon', 1), [o1, o2] = perms(s, 'Lab Ox', 1); life(s, 0, 1); use(s, bc, eq, 0, n(2, 'Mountain'), [Q(s, { t: [da] })]); res(s, 'equip resolved'); ch(s, da); goto_(s, 9, 'main1'); att(s, [dr, o1, o2], 0); blk(s, [[da, dr]]); dmg(s); lost(s); zones(s, 'graveyard'); ch(s, da); goto_(s, 9, 'main2'); lives(s); lost(s); cast(s, 'Lab Exile', 1, n(2, 'Plains'), [Q(s, { t: [da] }, 1)]); lost(s); res(s, 'Exile resolved'); lives(s); lost(s); zones(s, 'battlefield'); zones(s, 'exile'); who(s); next(s, 'end'); goto_(s, 10, 'upkeep');
  },
  'R9-148'() {
    const s = new S('R9-148', [{ battlefield: ['Ian the Reckless', ...n(5, 'Mountain')], hand: ['Dissection Tools'], library: ['Mountain', 'Lab Bear'] }, { battlefield: ['Lab Dragon'] }], T8);
    const ia = bf(s, 'Ian the Reckless'), dt = inz(s, 'Dissection Tools', 'hand'), [mo] = s.t.players[0].zones.library, dr = bf(s, 'Lab Dragon', 1); cast(s, dt, 0, n(5, 'Mountain')); res(s, 'Tools resolved'); stack_(s); res(s, 'its trigger resolved', [Q(s, { t: [mo] })]); others(s); zone(s, 'graveyard'); const sac = (q) => (/sacrifice/i.test(q.text) && !/target/i.test(q.text) ? [mo] : Q(s, { t: [ia] })[1](q)); use(s, dt, eq, 0, [], [[/[\s\S]/, sac, 0, true]]); zone(s, 'graveyard'); seenBy(s, mo, 1); stack_(s); res(s, 'equip resolved'); ch(s, ia); ch(s, dt);
    att(s, [ia], 1, [Q(s, { t: [dr] })]); stack_(s); res(s, "Ian's trigger resolved", [Q(s, { may: true, t: [dr] })]); lives(s); zones(s, 'graveyard'); blk(s); dmg(s); ch(s, ia);
  },
  'R9-153'() {
    const s = new S('R9-153', [{ battlefield: ['Stick, Fearless Mentor', ...n(6, 'Mountain')], hand: ['Char'], library: ['Chaos Warp'] }, { battlefield: ['Lab Dragon'], library: n(12, 'Lab Ox') }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}], T8);
    trimLib(s, 1, 12); const st = bf(s, 'Stick, Fearless Mentor'), cw = libTop(s), dr = bf(s, 'Lab Dragon', 1); cast(s, 'Char', 0, n(3, 'Mountain'), [Q(s, { t: ['p1'] })]); res(s, 'Char resolved'); lives(s); stack_(s); cast(s, 'Lab Kill', 2, n(2, 'Swamp'), [Q(s, { t: [st] }, 2)]); res(s, 'Kill resolved'); zone(s, 'graveyard'); stack_(s); res(s, "Stick's trigger resolved"); zone(s, 'exile'); offered(s, cw); costs(s, cw); cast(s, cw, 0, n(3, 'Mountain'), [Q(s, { t: [dr] })], {}, 'exile'); lands(s); const go = () => res(s, 'Warp resolved'); shuffleTo(s, () => !!on(s, 'Lab Ox', 1) && !on(s, 'Lab Dragon', 1), go); others(s, 1); lib(s, 1, 20); cntHands(s); zones(s, 'graveyard'); zones(s, 'exile');
  },
  'R9-158'() {
    const s = new S('R9-158', [{ battlefield: ['The Vision', ...n(3, 'Island')], hand: ['Midnight Clock', 'You See a Guard Approach'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const vi = bf(s, 'The Vision'), mc = inz(s, 'Midnight Clock', 'hand'); cast(s, mc, 0, n(3, 'Island'), [Q(s, { modes: [/Technopathy|draw/i] })]); stack_(s); cntHands(s); res(s, "the Vision's trigger resolved"); cntHands(s); stack_(s); res(s, 'Clock resolved'); ch(s, mc); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [Q(s, { t: [vi] }, 1)]); cast(s, 'You See a Guard Approach', 0, [`${mc}:U`], [Q(s, { modes: [/Hide/i, /Solar Beam|double strike/i], t: [vi] })]); ch(s, mc); stack_(s); res(s, 'first resolved'); ch(s, vi); res(s, 'second resolved'); ch(s, vi); res(s, 'third resolved'); zones(s, 'graveyard'); ch(s, vi); att(s, [vi], 1); blk(s); dmg(s); dmg(s); ch(s, vi);
  },
  'R9-163'() {
    const s = new S('R9-163', [{ battlefield: ['Goblin Artillery', "Chandra's Incinerator", ...n(4, 'Mountain')], hand: ['Rolling Earthquake'] }, { battlefield: ['Lab Dragon', 'The Vision'] }], T8);
    const ga = bf(s, 'Goblin Artillery'), ci = bf(s, "Chandra's Incinerator"), dr = bf(s, 'Lab Dragon', 1), vi = bf(s, 'The Vision', 1), A = (x) => Q(s, { t: [x] }); cast(s, 'Rolling Earthquake', 0, n(4, 'Mountain'), [], { x: 3 }); lands(s); use(s, ga, 0, 0, [], [A('p1')]); stack_(s); res(s, "the Artillery's ability resolved", [A(dr)]); lives(s); stack_(s); res(s, "the Incinerator's trigger resolved", [A(dr)]); ch(s, dr); stack_(s); res(s, 'Earthquake resolved', [A(vi)]); lives(s); zones(s, 'graveyard'); ch(s, ci); ch(s, vi); stack_(s); res(s, "the Incinerator's new trigger resolved", [A(vi)]); zones(s, 'graveyard'); ch(s, vi); lives(s); stack_(s);
  },
  'R9-168'() {
    const s = new S('R9-168', [{ battlefield: ['Manabarbs', "Chandra's Incinerator", ...n(2, 'Mountain')], hand: ['Untimely Malfunction'] }, { battlefield: ['Lab Ox', 'Lab Dragon', ...n(3, 'Mountain')], hand: ['Char'] }, {}, {}], T8);
    turnOf(s, 1, 'main1'); const ci = bf(s, "Chandra's Incinerator"), ox = bf(s, 'Lab Ox', 1), dr = bf(s, 'Lab Dragon', 1); cast(s, 'Char', 1, n(3, 'Mountain'), [Q(s, { t: [ci] }, 1)]); for (let k = 1; k < 10 && s.snap.stack.items.length > 1; k++) { stack_(s); res(s, `resolved (${k})`, [Q(s, { t: [ox] })]); lives(s); ch(s, ox); } stack_(s); cast(s, 'Untimely Malfunction', 0, n(2, 'Mountain'), [Q(s, { modes: [[1]], t: [onSt(s, 'Char')] })]); stack_(s); for (const k of [1, 2]) { res(s, `Manabarbs' trigger resolved (${k})`); lives(s); stack_(s); } res(s, 'Malfunction resolved', [Q(s, { t: ['p1'] })]); topOf(s); res(s, 'Char resolved'); lives(s); stack_(s); ch(s, ci); ch(s, dr);
  },
  'R9-173'() {
    const s = new S('R9-173', [{ battlefield: n(2, 'Mountain'), hand: ['Cemetery Gatekeeper'] }, { battlefield: ['Batterskull', ...n(8, 'Mountain')] }, { graveyard: ['Lab Relic', 'Lab Bear'] }, { battlefield: n(4, 'Island'), hand: ['The Vision'] }], T8);
    const [bs, g] = germ(s, 'Batterskull', 1), lr = inz(s, 'Lab Relic', 'graveyard', 2), tv = inz(s, 'The Vision', 'hand', 3), cg = inz(s, 'Cemetery Gatekeeper', 'hand'); ch(s, g); cast(s, cg, 0, n(2, 'Mountain')); res(s, 'Gatekeeper resolved'); topOf(s); res(s, 'its trigger resolved', [Q(s, { t: [lr] })]); zones(s, 'exile'); goto_(s, 9, 'main1'); use(s, bs, 3, 1, n(3, 'Mountain')); stack_(s); lives(s); res(s, "Batterskull's ability resolved"); zone(s, 'hand', 1); others(s, 1); zones(s, 'graveyard'); cast(s, bs, 1, n(5, 'Mountain')); stack_(s); res(s, 'first resolved'); lives(s); stack_(s); every(s, 'resolved'); others(s, 1);
    goto_(s, 11, 'main1'); cast(s, tv, 3, n(4, 'Island')); stack_(s); res(s, 'first resolved'); lives(s); every(s, 'resolved'); others(s, 3); lives(s);
  },
  'R9-178'() {
    const s = new S('R9-178', [{ battlefield: ["Subcommander T'Pol", ...n(6, 'Island')], hand: ['Sublime Epiphany'], library: n(20, 'Island') }, { battlefield: ['Lab Dragon', 'Lab Relic', ...n(5, 'Island')], hand: ['Perplexing Test'] }], T8);
    trimLib(s, 0, 20); turnOf(s, 1, 'main1'); const tp = bf(s, "Subcommander T'Pol"), re = bf(s, 'Lab Relic', 1), dr = bf(s, 'Lab Dragon', 1), A = () => Q(s, { modes: [[1]], t: [re] }); cast(s, 'Perplexing Test', 1, n(5, 'Island'), [Q(s, { modes: [[1]] }, 1)]); cast(s, 'Sublime Epiphany', 0, n(6, 'Island'), [Q(s, { modes: [[2, 3, 4]], t: [tp, tp, 'p0'] })]); topOf(s); stack_(s); res(s, 'Epiphany resolved', [A()]); zone(s, 'hand'); others(s); stack_(s); res(s, "the token's trigger resolved", [A()]); ch(s, re); stack_(s); res(s, 'Test resolved'); boards(s); zones(s, 'hand'); cntHands(s); ch(s, dr);
  },
  'R9-183'() {
    const s = new S('R9-183', [{ command: ['Seven of Nine'], battlefield: n(2, 'Swamp'), hand: ['Resistance Is Futile'], graveyard: ['Baleful Strix', 'Midnight Clock', 'The Vision'], library: n(20, 'Island') }, { battlefield: ['The Vision'] }, { graveyard: ['Gingerbrute'] }, {}], T8);
    trimLib(s, 0, 20); cmd(s); const vi = bf(s, 'The Vision', 1), bs = inz(s, 'Baleful Strix', 'graveyard'), rf = inz(s, 'Resistance Is Futile', 'hand'); attempt(s, "the first mode on Opp's The Vision", () => cast(s, rf, 0, n(2, 'Swamp'), [Q(s, { modes: [[0]], t: [vi] })])); cast(s, rf, 0, n(2, 'Swamp'), [Q(s, { modes: [[1]], t: [bs] })]); stack_(s); cntHands(s); res(s, "Seven of Nine's trigger resolved"); cntHands(s); stack_(s); res(s, 'Futile resolved'); ch(s, bs); stack_(s); res(s, "Baleful Strix's trigger resolved"); cntHands(s); zone(s, 'hand'); zone(s, 'graveyard'); others(s);
  },
  'R9-188'() {
    const s = new S('R9-188', [{ battlefield: ['Zo-Zu the Punisher', ...n(3, 'Mountain')], hand: ['Chaos Warp'] }, {}, { battlefield: ['Lab Ox'], library: n(12, 'Mountain') }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    trimLib(s, 2, 12); const zz = bf(s, 'Zo-Zu the Punisher'), ox = bf(s, 'Lab Ox', 2); cast(s, 'Chaos Warp', 0, n(3, 'Mountain'), [Q(s, { t: [ox] })]); const go = () => res(s, 'Warp resolved'); shuffleTo(s, () => !!on(s, 'Mountain', 2) && !on(s, 'Lab Ox', 2), go); lands(s, 2); lib(s, 2, 20); stack_(s); lives(s); cast(s, 'Lab Kill', 3, n(2, 'Swamp'), [Q(s, { t: [zz] }, 3)]); res(s, 'Kill resolved'); zones(s, 'graveyard'); stack_(s); res(s, "Zo-Zu's trigger resolved"); lives(s); zones(s, 'graveyard');
  },
  'R9-193'() {
    const s = new S('R9-193', [{ battlefield: ['Elim Garak, Simple Tailor', 'Hullbreaker Horror', ...n(2, 'Swamp')], hand: ['Mind Stone'] }, { battlefield: ['Mystic Remora'] }, {}], T8);
    const mr = bf(s, 'Mystic Remora', 1); cast(s, 'Mind Stone', 0, n(2, 'Swamp'), [Q(s, { modes: [[1]], t: [mr], pay: false, may: false })]); stack_(s); cntHands(s); res(s, 'first resolved'); lives(s); stack_(s); res(s, 'second resolved', [Q(s, { pay: false, may: false }), Q(s, { may: true }, 1)]); cntHands(s); stack_(s); res(s, 'third resolved'); zone(s, 'hand', 1); others(s, 1); stack_(s); res(s, 'Mind Stone resolved'); others(s); lives(s);
  },
  'R9-198'() {
    const s = new S('R9-198', [{ battlefield: ['Hullbreaker Horror', 'The Caretaker', ...n(2, 'Island')], hand: ['Mind Stone'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Ox'], library: ['Mountain', 'Mountain', 'Talrand, Sky Summoner'] }], T8);
    const dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 2), A = () => Q(s, { modes: [[1]], t: [dr] }), B = () => Q(s, { modes: [[1]], t: ['p2', ox] }); cast(s, 'Mind Stone', 0, n(2, 'Island'), [A()]); stack_(s); res(s, "Hullbreaker Horror's trigger resolved", [A()]); zones(s, 'hand'); stack_(s); res(s, 'Mind Stone resolved'); goto_(s, 8, 'end', [B()]); stack_(s); res(s, "the Caretaker's trigger resolved", [B()]); zones(s, 'exile'); stack_(s); res(s, "Hullbreaker Horror's trigger resolved", [B()]); zone(s, 'hand', 2); stack_(s); res(s, 'Talrand resolved'); others(s); zones(s, 'exile'); goto_(s, 9, 'end'); stack_(s);
  },
  'R9-203'() {
    const s = new S('R9-203', [{ battlefield: ['Descent into Avernus', ...n(3, 'Mountain')], hand: ['Acidic Soil'] }, { battlefield: n(5, 'Forest') }, { battlefield: n(2, 'Forest') }], T8);
    const da = bf(s, 'Descent into Avernus'), tr = () => [0, 1, 2].forEach((k) => s.note(`runner: ${nm(s, k)} controls ${treas(s, k).length} Treasures`)); counters(s, da, 'descent', 2); life(s, 2, 6); turnOf(s, 0, 'upkeep'); stack_(s); res(s, "Descent's trigger resolved"); ch(s, da); tr(); lives(s); goto_(s, 8, 'main1'); cntHands(s); cast(s, 'Acidic Soil', 0, treas(s).slice(0, 3).map((i) => `${i}:R`)); lands(s); tr(); float(s); res(s, 'Soil resolved'); lives(s); lost(s); zones(s, 'battlefield'); who(s);
  },
  'R9-208'() {
    const s = new S('R9-208', [{ battlefield: [...n(5, 'Swamp'), ...n(4, 'Island')], hand: ['Insatiable Avarice'], library: [...n(8, 'Island'), 'Shark Typhoon', ...n(11, 'Island')] }, {}], T8);
    trimLib(s, 0, 20); const st = s.t.players[0].zones.library[8], ia = inz(s, 'Insatiable Avarice', 'hand'); costs(s, ia); cast(s, ia, 0, n(5, 'Swamp'), [Q(s, { modes: [[0, 1]], t: ['p0'] })]); lands(s); res(s, 'Avarice resolved', [Q(s, { t: [st] })]); zone(s, 'hand'); lives(s); cntHands(s); use(s, st, kw('cycling'), 0, n(4, 'Island'), [], { x: 2 }); lands(s); zone(s, 'graveyard'); stack_(s); res(s, 'first resolved'); others(s); cntHands(s); stack_(s); res(s, 'second resolved'); cntHands(s); zone(s, 'hand'); others(s); lives(s);
  },
  'R9-213'() {
    const s = new S('R9-213', [{ battlefield: ['Lab Bear', ...n(3, 'Swamp'), ...n(2, 'Island')], hand: ["Archenemy's Charm", 'You Come to a River'] }, { battlefield: ['Lab Dragon', 'Island'], hand: ['Perfected Theory'] }], T8);
    const be = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1); cast(s, "Archenemy's Charm", 0, n(3, 'Swamp'), [Q(s, { modes: [[2]], t: [be] })]); res(s, 'Charm resolved'); ch(s, be); cast(s, 'You Come to a River', 0, n(2, 'Island'), [Q(s, { modes: [[1]], t: [be] })]); res(s, 'River resolved'); ch(s, be); att(s, [be], 1); tryBlk(s, 'Lab Dragon blocks Lab Bear', [[dr, be]]); blk(s); cast(s, 'Perfected Theory', 1, ['Island'], [Q(s, { modes: [[0]], t: [be] }, 1)]); res(s, 'Theory resolved'); ch(s, be); dmg(s); goto_(s, 9, 'upkeep'); ch(s, be);
  },
  'R9-218'() {
    const s = new S('R9-218', [{ command: ['Seven of Nine'], battlefield: ['Professor Onyx', ...n(6, 'Island')], hand: ['Torrential Gearhulk'], graveyard: ['Deadly Rollick'] }, { battlefield: ['Lab Dragon'] }, {}, {}], T8);
    const po = bf(s, 'Professor Onyx'), th = inz(s, 'Torrential Gearhulk', 'hand'), ro = inz(s, 'Deadly Rollick', 'graveyard'), dr = bf(s, 'Lab Dragon', 1); loyal(s, po, 5); turnOf(s, 1, 'main1'); att(s, [dr], 0); costs(s, th); cast(s, th, 0, n(6, 'Island')); lands(s); stack_(s); res(s, 'Gearhulk resolved', [Q(s, { t: [ro] })]); stack_(s); res(s, "Gearhulk's trigger resolved", [Q(s, { t: [dr] })]); stack_(s); lands(s); res(s, 'first resolved'); lives(s); stack_(s); res(s, 'Rollick resolved'); zones(s, 'exile'); zones(s, 'graveyard'); combat(s); goto_(s, 9, 'end'); lives(s);
  },
});
