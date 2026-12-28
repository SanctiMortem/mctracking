// @ts-nocheck
/** Audit round 8, chunk c1: transcripts of the described plays. `npx tsx <this file> R8c-001 …` plays some, without ids all. */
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
const firstTry = (s, words, bad, good) => (q) => { if (q.kind === 'may') return true; const seat = s.snap.pending.seat, was = s.t; s.note(`runner: a try: ${words}`); const ok = s.act({ kind: 'answer', seat, answer: bad }, `answers: ${bad.map((i) => s.label(i)).join(', ')}`); s.note(`runner: the engine ${ok ? 'took it' : 'did not take it'}`); s.t = was; s.lastStack = ''; if (ok) s.note('runner: the table is put back as it was before this try, and the play goes on from there'); return typeof good === 'function' ? good(q) : good; };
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

play({
  'R8c-001'() {
    const C = "Caretaker's Talent", s = new S('R8c-001', [{ battlefield: ['Locke, Treasure Hunter', ...n(2, 'Plains'), 'Mountain', 'Swamp'], library: [C, 'Lab Ox', 'Lab Bear'] }, { library: ['Forest'] }, { library: ['Lab Bolt'] }], T8);
    const lo = bf(s, 'Locke, Treasure Hunter'), ct = libTop(s), bo = libTop(s, 2); att(s, [lo]); stack_(s); res(s, 'attack trigger resolved'); zones(s, 'graveyard'); boards(s); s.note(`runner: ${treas(s).length} Treasures`); offered(s, ct); attempt(s, "Caretaker's Talent during combat", () => cast(s, ct, 0, ['Plains', 'Mountain', 'Swamp'], [], {}, 'graveyard')); blk(s); dmg(s);
    next(s, 'main2'); offered(s, ct); costs(s, ct); cast(s, ct, 0, ['Plains', 'Mountain', 'Swamp'], [], {}, 'graveyard'); s.show('Talent cast'); topOf(s); lands(s); res(s, 'Talent resolved'); stack_(s); ch(s, ct); const tr = treas(s)[0]; offered(s, bo); costs(s, bo); if (tr) attempt(s, "Lab Bolt from Cara's graveyard", () => cast(s, bo, 0, [`${tr}:R`], [tg(s, 0, 'p1')], {}, 'graveyard'));
    abs(s, ct); use(s, ct, says(/"mana":"\{W\}"/), 0, ['Plains']); s.show('level 2 activated'); lands(s); res(s, 'level 2 resolved', [tg(s, 0, tr)]); ch(s, ct); stack_(s); topOf(s); down1(s, 'trigger', [], () => { cntHands(s); s.note(`runner: ${treas(s).length} Treasures`); }); zone(s, 'hand'); all(s); lives(s);
  },
  'R8c-005'() {
    const s = new S('R8c-005', [{ battlefield: [...n(5, 'Plains'), ...n(4, 'Island')], command: ['Errant and Giada'], library: ['Dream Trawler', 'Dour Port-Mage', 'Lab Rite', 'Lab Ox'] }, { battlefield: n(5, 'Swamp'), hand: ['Lab Kill'] }, {}, {}], T8);
    cmd(s); const [dt, pm] = s.t.players[0].zones.library; topSeen(s); offered(s, dt); costs(s, dt); cast(s, dt, 0, [...n(3, 'Plains'), ...n(3, 'Island')], [], {}, 'library'); s.show('Trawler cast'); topOf(s); lands(s); res(s, 'Trawler resolved'); ch(s, dt); offered(s, pm); costs(s, pm); attempt(s, 'Dour Port-Mage from the library', () => cast(s, pm, 0, ['Plains', 'Island'], [], {}, 'library'));
    goto_(s, 12, 'draw'); zone(s, 'hand'); goto_(s, 12, 'main1'); zone(s, 'hand'); ch(s, dt); att(s, [dt]); stack_(s); ch(s, dt); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, dt)]); stack_(s); abs(s, dt); use(s, dt, other, 0, [], [[/discard/i, these(s, pm), 0]]); s.show('Trawler ability activated'); stack_(s); res(s, 'ability resolved'); ch(s, dt); res(s, 'Kill dealt with'); zones(s, 'graveyard'); stack_(s); res(s, 'attack trigger resolved'); zone(s, 'hand'); ch(s, dt); blk(s); dmg(s);
  },
  'R8c-009'() {
    const D = 'Disciple of Freyalise // Garden of Freyalise', s = new S('R8c-009', [{ battlefield: ['Valakut Exploration', 'Lab Ox', ...n(4, 'Forest'), 'Mountain'], hand: ['Forest'], library: [D, 'Lab Rite', 'Lab Bear', 'Lab Elf', 'Lab Relic'] }, {}], T8);
    const dc = libTop(s), ox = bf(s, 'Lab Ox'); landNow(s, inz(s, 'Forest', 'hand')); stack_(s); res(s, 'landfall trigger resolved'); zone(s, 'exile'); offered(s, dc); costs(s, dc); drops(s); attempt(s, 'the card from exile as the land Garden of Freyalise', () => s.act({ kind: 'play_land', seat: 0, iid: dc, face: 1 }, 'plays Garden of Freyalise from exile'));
    cast(s, dc, 0, [...n(5, 'Forest'), 'Mountain'], [], {}, 'exile'); s.show('Disciple cast'); topOf(s); lands(s); res(s, 'Disciple resolved'); ch(s, dc); stack_(s); res(s, 'enters trigger resolved', [[/sacrifice/i, these(s, ox), 0]]); lives(s); zone(s, 'hand'); zone(s, 'graveyard'); next(s, 'end'); s.show('end step'); stack_(s); goto_(s, 9, 'upkeep'); lives(s); zones(s, 'exile'); zone(s, 'graveyard'); all(s);
  },
  'R8c-013'() {
    const s = new S('R8c-013', [{ battlefield: ['Augur of Autumn', 'Silverback Elder', 'Lab Elf', ...n(6, 'Forest')], library: ['Pathbreaker Ibex', 'Lab Relic', 'Forest', 'Lab Rite', 'Lab Shrine', 'Lab Bear', 'Forest', 'Lab Ox'] }, { battlefield: n(5, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const [ib, , f1, , , , f2] = s.t.players[0].zones.library, el = bf(s, 'Lab Elf'); topSeen(s); offered(s, ib); costs(s, ib); cast(s, ib, 0, n(6, 'Forest'), [[/choose \d|mode/i, md(s, 1), 0]], {}, 'library'); s.show('Ibex cast'); lands(s); stack_(s); topOf(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, el)]); res(s, 'Kill resolved'); stack_(s); zone(s, 'graveyard');
    res(s, 'Elder trigger resolved', [[/land|battlefield/i, these(s, f1), 0]]); ch(s, f1); lands(s); lib(s, 0, 4); drops(s); res(s, 'Ibex resolved'); ch(s, ib); topSeen(s); offered(s, f2); landNow(s, f2, 'plays Forest from the library'); s.show('Forest played'); ch(s, f2); lands(s); drops(s);
  },
  'R8c-017'() {
    const s = new S('R8c-017', [{ battlefield: ['Emerald Medallion', ...n(4, 'Forest')], hand: ['Lotus Field'], command: ['Yedora, Grave Gardener'] }, {}], T8);
    const lf = inz(s, 'Lotus Field', 'hand'), ye = s.t.players[0].zones.command[0], [a, b, c, d] = perms(s, 'Forest'); landNow(s, lf); s.show('Lotus Field played'); ch(s, lf); stack_(s); attempt(s, 'Lotus Field for mana', () => use(s, lf, mana, 0, [])); tapFor(s, [a, b]); res(s, 'enters trigger resolved', [[/sacrifice/i, these(s, a, b), 0]]); zone(s, 'graveyard'); float(s); who(s); tapFor(s, [c, d]); costs(s, ye); cast(s, ye, 0, [], [], {}, 'command'); s.show('Yedora cast'); topOf(s); float(s); res(s, 'Yedora resolved'); boards(s); lands(s); float(s);
  },
  'R8c-021'() {
    const s = new S('R8c-021', [{ battlefield: n(5, 'Swamp'), hand: ['Insatiable Avarice'], command: ['Seven of Nine'], library: ['Lab Rite', 'Lab Ox', 'Lab Bear', 'Lab Elf', 'Deadly Rollick'] }, { battlefield: ['Lab Dragon', ...n(5, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const sn = cmd(s), ia = inz(s, 'Insatiable Avarice', 'hand'), dr = bf(s, 'Lab Dragon', 1), ro = s.t.players[0].zones.library[4]; costs(s, ia); cast(s, ia, 0, n(5, 'Swamp'), [[/choose|mode|spree/i, md(s, 0, 1), 0], tg(s, 0, 'p0')]); s.show('Avarice cast'); topOf(s); lands(s); float(s); stack_(s); res(s, "Seven of Nine's trigger resolved"); zone(s, 'hand'); stack_(s); res(s, 'Avarice resolved', [[/search/i, these(s, ro), 0]]); zone(s, 'hand'); lives(s); lib(s, 0, 4);
    costs(s, ro); const w = otherWay(s, ro); cast(s, ro, 0, [], [tg(s, 0, dr)], w); s.show('Rollick cast'); lands(s); stack_(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, sn)]); res(s, 'Kill resolved', [[/command/i, true, 0]]); zones(s, 'command'); zone(s, 'graveyard'); stack_(s); res(s, 'Rollick resolved'); zones(s, 'exile'); zones(s, 'graveyard'); boards(s); lives(s);
  },
  'R8c-025'() {
    const s = new S('R8c-025', [{ battlefield: ['Corpsejack Menace', ...n(9, 'Forest')], hand: ['Benevolent Hydra', 'Inscription of Abundance'] }, { battlefield: ['Lab Dragon'] }], T8);
    const cm = bf(s, 'Corpsejack Menace'), hy = inz(s, 'Benevolent Hydra', 'hand'), io = inz(s, 'Inscription of Abundance', 'hand'), dr = bf(s, 'Lab Dragon', 1); costs(s, hy, 0, { x: 2 }); cast(s, hy, 0, n(4, 'Forest'), [], { x: 2 }); s.show('Hydra cast'); lands(s); res(s, 'Hydra resolved'); ch(s, hy); costs(s, io); costs(s, io, 0, { kicked: 1 });
    cast(s, io, 0, n(5, 'Forest'), [[/choose|mode/i, md(s, 0, 1, 2), 0], aim(s, 0, cm, 'p0', cm, dr)], { kicked: 1 }); s.show('Inscription cast'); topOf(s); lands(s); stack_(s); res(s, 'Inscription resolved', [[/first|order|appl/i, pick(s, /Hydra/), 0, true]]); ch(s, cm); ch(s, hy); ch(s, dr); lives(s); zones(s, 'graveyard');
  },
  'R8c-029'() {
    const s = new S('R8c-029', [{ battlefield: ['Connecting the Dots', ...n(6, 'Mountain')], hand: ['Lab Rite'], command: ['Ingris Stingerquill'], library: ['Lab Ox', 'Lab Bear', 'Lab Elf'] }, {}, {}, {}], T8);
    const ig = cmd(s), cd = bf(s, 'Connecting the Dots'), [ox, be] = s.t.players[0].zones.library; abs(s, ig); use(s, ig, says(/\{4\}/), 0, n(4, 'Mountain')); s.show('Ingris activated'); res(s, 'ability resolved'); const ca = mineAll(s).find((i) => s.t.cards[i].isToken); ch(s, ca); lands(s); att(s, [ig, ...(ca ? [ca] : [])]); stack_(s); down1(s, 'attack trigger', [], () => { lives(s); people(s); }); zone(s, 'exile');
    for (const i of [ox, be]) for (const k of [0, 1]) seenBy(s, i, k); blk(s); dmg(s); people(s); next(s, 'main2'); abs(s, cd); use(s, cd, other, 0, n(2, 'Mountain')); s.show('Connecting the Dots activated'); zone(s, 'hand'); zone(s, 'graveyard'); res(s, 'ability resolved'); zone(s, 'hand'); zone(s, 'graveyard'); zone(s, 'exile');
  },
  'R8c-033'() {
    const s = new S('R8c-033', [{ battlefield: ['Lab Bear', 'Lab Ox', 'Lab Elf', ...n(2, 'Mountain'), 'Island', 'Swamp'], hand: ['Ingenious Infiltrator'], graveyard: ['Phoenix Chick'], library: ['Lab Rite'] }, { battlefield: ['Lab Ox'] }], T8);
    const [be, ox, el] = ['Lab Bear', 'Lab Ox', 'Lab Elf'].map((x) => bf(s, x)), pc = inz(s, 'Phoenix Chick', 'graveyard'), ii = inz(s, 'Ingenious Infiltrator', 'hand'), o2 = bf(s, 'Lab Ox', 1); att(s, [be, ox, el]); stack_(s); res(s, 'Chick trigger resolved', [[/pay|\{R\}/i, true, 0]]); ch(s, pc); lands(s); combat(s); stack_(s); blk(s, [[o2, be]]); prio(s, 0);
    use(s, ii, kw('ninjutsu'), 0, ['Island', 'Swamp'], [[/unblocked|return/i, these(s, pc), 0]]); s.show('ninjutsu activated'); lands(s); zone(s, 'hand'); stack_(s); res(s, 'ninjutsu resolved'); ch(s, ii); combat(s); dmg(s); stack_(s); resAll(s, 'damage triggers resolved'); zone(s, 'hand'); zones(s, 'graveyard'); boards(s); lives(s);
  },
  'R8c-037'() {
    const s = new S('R8c-037', [{ battlefield: ['Desert Were-Worm', 'Avatar Roku, Firebender', ...n(5, 'Mountain')], hand: ['Skitterbeam Battalion'] }, {}], T8);
    const wo = bf(s, 'Desert Were-Worm'), rk = bf(s, 'Avatar Roku, Firebender'), sb = inz(s, 'Skitterbeam Battalion', 'hand'); costs(s, sb); const w = otherWay(s, sb); costs(s, sb, 0, w); cast(s, sb, 0, n(5, 'Mountain'), [], w); s.show('Battalion cast'); topOf(s); lands(s); res(s, 'Battalion resolved'); ch(s, sb); stack_(s); resAll(s, 'enters trigger resolved'); many(s, 'Skitterbeam Battalion'); abs(s, rk);
    att(s, [wo, ...ons(s, 'Skitterbeam Battalion')]); stack_(s); down1(s, 'attack trigger', [], () => { float(s); all(s); }); combat(s); for (let k = 0; k < 2; k++) { use(s, rk, other, 0, [], [tg(s, 0, wo)]); float(s); res(s, 'Roku ability resolved'); } ch(s, wo); blk(s); dmg(s); float(s); stack_(s);
    next(s, 'beginning_of_combat'); att(s, [wo]); stack_(s); down1(s, 'attack trigger', [], () => { float(s); ch(s, wo); }); all(s); blk(s); float(s); dmg(s); float(s); around(s); who(s); next(s, 'main2'); float(s); lives(s);
  },
  'R8c-041'() {
    const s = new S('R8c-041', [{ battlefield: ['Ignoble Hierarch', 'Incinerator of the Guilty'], graveyard: ['Junji, the Midnight Sky', 'Daemogoth Woe-Eater'] }, { battlefield: ['Lab Ox', 'Lab Dragon'] }, { battlefield: ['Lab Bear'] }, {}], T8);
    const ig = bf(s, 'Incinerator of the Guilty'), ju = inz(s, 'Junji, the Midnight Sky', 'graveyard'); for (const x of ['Lab Ox', 'Lab Dragon']) tapd(s, bf(s, x, 1)); att(s, [ig]); stack_(s); res(s, 'exalted resolved'); ch(s, ig); blk(s); dmg(s); stack_(s); res(s, 'first trigger resolved', [[/evidence|collect|exile|how much|\bX\b/i, (q) => (q.kind === 'number' ? 4 : q.kind === 'may' ? true : q.options ? num(4)(q) : these(s, ju)(q)), 0, true]]);
    zone(s, 'graveyard'); zone(s, 'exile'); stack_(s); topOf(s); boards(s); who(s); res(s, 'second trigger resolved'); boards(s); zones(s, 'graveyard'); lives(s);
  },
  'R8c-045'() {
    const s = new S('R8c-045', [{ battlefield: [...n(6, 'Forest'), ...n(5, 'Mountain')], hand: ['Kozilek, the Broken Reality', 'Lotus Cobra', 'Lab Bolt'], library: ['Lab Ox', 'Lab Bear', 'Lab Elf', 'Lab Rite'] }, { hand: ['Lab Kill'] }, { hand: ['Lab Bear', 'Lab Ox'] }], T8);
    const ko = inz(s, 'Kozilek, the Broken Reality', 'hand'), lc = inz(s, 'Lotus Cobra', 'hand'), bo = inz(s, 'Lab Bolt', 'hand'), lk = inz(s, 'Lab Kill', 'hand', 1); costs(s, ko); cast(s, ko, 0, [...n(5, 'Mountain'), ...n(4, 'Forest')], [tg(s, 0, 'p0', 'p1')]); s.show('Kozilek cast'); lands(s); stack_(s); topOf(s); res(s, 'cast trigger resolved', [[/manifest/i, oneOf(s, lc, bo), 0, true], [/manifest/i, oneOf(s, lk), 1, true]]);
    zones(s, 'hand'); stack_(s); downs(s); downs(s, 1); res(s, 'Kozilek resolved'); ch(s, ko); downs(s); downs(s, 1); prio(s, 0); attempt(s, 'the manifested Lab Bolt is turned face up', () => faceUp(s, bo, 0, ['Forest'])); faceUp(s, lc, 0, n(2, 'Forest')); s.show('Cobra turned up'); ch(s, lc); lands(s); stack_(s); who(s);
  },
  'R8c-049'() {
    const s = new S('R8c-049', [{ battlefield: ['Welcoming Vampire', ...n(7, 'Swamp')], hand: ['Ayara, First of Locthwain', 'Mirkwood Bats'], library: ['Lab Ox', 'Lab Bear'] }, {}, {}, {}], T8);
    const ay = inz(s, 'Ayara, First of Locthwain', 'hand'), mb = inz(s, 'Mirkwood Bats', 'hand'); cast(s, ay, 0, n(3, 'Swamp')); lands(s); res(s, 'Ayara resolved'); stack_(s); down1(s, 'trigger', [], () => { lives(s); cntHands(s); }); cast(s, mb, 0, n(4, 'Swamp')); lands(s); res(s, 'Bats resolved'); stack_(s); down1(s, 'trigger', [], () => { lives(s); cntHands(s); }); zone(s, 'hand'); lives(s); ch(s, ay); abs(s, ay); attempt(s, "Ayara's tap ability, sacrificing Mirkwood Bats", () => use(s, ay, other, 0, [], [[/sacrifice/i, these(s, mb), 0]]));
  },
  'R8c-053'() {
    const s = new S('R8c-053', [{ battlefield: ['The Gitrog Monster', 'Lotus Cobra', ...n(5, 'Forest')], hand: ['Commercial District', 'Forest', 'Swamp'], library: ['Lab Rite', 'Lab Ox', 'Mountain', 'Lab Bear', 'Lab Elf'] }, {}], T8);
    const gm = bf(s, 'The Gitrog Monster'), cd = inz(s, 'Commercial District', 'hand'), fo = inz(s, 'Forest', 'hand'), sw = inz(s, 'Swamp', 'hand'), mt = s.t.players[0].zones.library[2], f0 = perms(s, 'Forest')[0]; fromEnd(s, 8, 0, 'upkeep'); stack_(s); res(s, 'upkeep trigger resolved', [[/sacrifice/i, these(s, f0), 0, true]]); ch(s, gm); stack_(s); res(s, 'draw trigger resolved'); zone(s, 'hand'); next(s, 'main1'); zone(s, 'hand'); lands(s); drops(s);
    firstUp(s, /^Lotus Cobra/); const g = [[/mana|colou?r/i, pick(s, /G|green/i), 0]]; landNow(s, cd); ch(s, cd); stack_(s); res(s, 'Cobra trigger resolved', g); float(s); res(s, 'surveil resolved', [[/surveil|graveyard|top/i, (q) => (q.kind === 'may' ? true : q.options ? Math.max(0, q.options.findIndex((o) => /graveyard/i.test(o))) : { top: [], away: q.cards ?? q.among }), 0]]); zone(s, 'graveyard'); stack_(s); res(s, 'Gitrog trigger resolved'); zone(s, 'hand'); drops(s); landNow(s, fo); stack_(s); res(s, 'Cobra trigger resolved', g); float(s); drops(s); attempt(s, 'Swamp as a third land', () => landNow(s, sw)); zone(s, 'hand');
  },
  'R8c-057'() {
    const s = new S('R8c-057', [{ battlefield: ['Dour Port-Mage', 'Lab Bear', ...n(8, 'Island')], hand: ['Moonsnare Specialist', 'Perplexing Test'], library: ['Lab Rite', 'Lab Elf'] }, { battlefield: ['Lab Dragon', 'Lab Ox'] }], T8);
    const be = bf(s, 'Lab Bear'), ms = inz(s, 'Moonsnare Specialist', 'hand'), pt = inz(s, 'Perplexing Test', 'hand'), dr = bf(s, 'Lab Dragon', 1); for (const i of [dr, bf(s, 'Lab Ox', 1)]) tapd(s, i); att(s, [be]); blk(s); abs(s, ms); use(s, ms, kw('ninjutsu'), 0, n(3, 'Island'), [[/unblocked|return/i, these(s, be), 0]]); s.show('ninjutsu activated'); lands(s); stack_(s); zone(s, 'hand');
    res(s, 'top of the stack resolved'); cntHands(s); zone(s, 'hand'); stack_(s); res(s, 'next resolved', [tg(s, 0, dr)]); ch(s, ms); combat(s); stack_(s); topOf(s); res(s, 'enters trigger resolved', [[/return/i, true, 0]]); zones(s, 'hand'); dmg(s); next(s, 'main2'); costs(s, pt); cast(s, pt, 0, n(5, 'Island'), [[/choose \d|mode/i, mode(/nontoken/i), 0]]); s.show('Perplexing Test cast'); topOf(s); lands(s); res(s, 'Perplexing Test resolved'); zones(s, 'hand'); stack_(s); down1(s, 'trigger', [], () => cntHands(s)); zones(s, 'hand'); boards(s); lives(s);
  },
  'R8c-061'() {
    const s = new S('R8c-061', [{ battlefield: ['Growing Rites of Itlimoc // Itlimoc, Cradle of the Sun', 'Scute Swarm', 'Lab Elf', 'Lab Bear', ...n(5, 'Forest')], hand: n(2, 'Forest') }, {}], T8);
    const gr = bf(s, 'Growing Rites of Itlimoc'), [f1, f2] = s.t.players[0].zones.hand; landNow(s, f1); stack_(s); down1(s, 'landfall trigger'); all(s); goto_(s, 8, 'end'); stack_(s); res(s, 'Growing Rites trigger resolved'); ch(s, gr); stack_(s); all(s); goto_(s, 10, 'main1'); landNow(s, f2); stack_(s); down1(s, 'landfall trigger'); all(s); s.note(`runner: ${ons(s, 'Scute Swarm').length} Scute Swarms, ${mineAll(s).filter((i) => s.chars(i).power !== undefined).length} creatures`);
    abs(s, gr); const ks = list(s, gr).map((a, i) => (a.isManaAbility ? i : -1)).filter((i) => i >= 0); use(s, gr, ks.at(-1), 0, []); s.show('Itlimoc tapped'); float(s); stack_(s); ch(s, gr);
  },
  'R8c-065'() {
    const s = new S('R8c-065', [{ battlefield: ['Gahiji, Honored One', 'Soltari Foot Soldier', 'Skyhunter Skirmisher'] }, { battlefield: ['Lab Ox', 'Lab Dragon'] }, { battlefield: ['Lab Bear'] }], T8);
    const fs = bf(s, 'Soltari Foot Soldier'), sk = bf(s, 'Skyhunter Skirmisher'), ox = bf(s, 'Lab Ox', 1), dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 2); att(s, [[fs, 1], [sk, 2]]); stack_(s); down1(s, 'Gahiji trigger', [], () => { ch(s, fs); ch(s, sk); }); tryBlk(s, 'Lab Dragon blocks the Foot Soldier', [[dr, fs]]); tryBlk(s, 'Lab Bear blocks the Skirmisher', [[be, sk]]); blk(s); dmg(s); dmg(s); lives(s);
    goto_(s, 9, 'main1'); att(s, [[ox, 2], [dr, 0]]); stack_(s); down1(s, 'Gahiji trigger', [], () => { ch(s, ox); ch(s, dr); }); ch(s, ox); ch(s, dr); blk(s); dmg(s);
  },
  'R8c-069'() {
    const s = new S('R8c-069', [{ battlefield: ['Academy Manufactor', "Collector's Vault", ...n(11, 'Forest')], hand: ['Threefold Thunderhulk', 'Lab Rite'], library: ['Lab Bear'] }, {}], T8);
    const th = inz(s, 'Threefold Thunderhulk', 'hand'), cv = bf(s, "Collector's Vault"), ri = inz(s, 'Lab Rite', 'hand'); cast(s, th, 0, n(7, 'Forest')); lands(s); res(s, 'Thunderhulk resolved'); ch(s, th); stack_(s); abs(s, cv); use(s, cv, other, 0, n(2, 'Forest')); s.show('Vault activated'); stack_(s); res(s, 'Vault ability resolved', [[/discard/i, these(s, ri), 0]]); all(s); zone(s, 'hand'); zone(s, 'graveyard'); stack_(s);
    const cl = ons(s, 'Clue')[0]; abs(s, th); use(s, th, other, 0, n(2, 'Forest'), [[/sacrifice/i, these(s, cl), 0]]); s.show('Thunderhulk ability activated'); lands(s); stack_(s); res(s, 'Thunderhulk ability resolved'); ch(s, th); res(s, 'enters trigger resolved'); all(s); s.note(`runner: ${ons(s, 'Gnome').length} Gnomes`);
  },
  'R8c-073'() {
    const s = new S('R8c-073', [{ battlefield: ['Bloodletter of Aclazotz', ...n(6, 'Mountain'), ...n(2, 'Swamp')], hand: ['Shatterskull Smashing // Shatterskull, the Hammer Pass'] }, { battlefield: ['Incinerator of the Guilty', 'Hellkite Tyrant'] }], T8);
    const bl = bf(s, 'Bloodletter of Aclazotz'), sh = s.t.players[0].zones.hand[0], ig = bf(s, 'Incinerator of the Guilty', 1), ht = bf(s, 'Hellkite Tyrant', 1); costs(s, sh, 0, { x: 6 }); cast(s, sh, 0, [...n(6, 'Mountain'), ...n(2, 'Swamp')], [tg(s, 0, ig, ht), [/divide|split/i, divideBy(s, () => 6), 0]], { x: 6 }); s.show('Smashing cast'); topOf(s); lands(s); res(s, 'Smashing resolved', [[/divide|split|damage/i, divideBy(s, () => 6), 0]]); zones(s, 'graveyard'); lives(s); boards(s); att(s, [bl]); blk(s); dmg(s);
  },
  'R8c-077'() {
    const E = 'Esika, God of the Tree // The Prismatic Bridge', s = new S('R8c-077', [{ battlefield: ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'], hand: ['Timeless Lotus', "Xander's Lounge"], command: [E] }, {}, {}, {}], T8);
    const tl = inz(s, 'Timeless Lotus', 'hand'), xl = inz(s, "Xander's Lounge", 'hand'), es = s.t.players[0].zones.command[0]; landNow(s, xl); ch(s, xl); cast(s, tl, 0, ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest']); lands(s); res(s, 'Lotus resolved'); ch(s, tl); attempt(s, 'Timeless Lotus for mana', () => use(s, tl, mana, 0, [])); attempt(s, "Xander's Lounge for mana", () => use(s, xl, mana, 0, []));
    goto_(s, 12, 'main1'); ch(s, tl); ch(s, xl); use(s, tl, mana, 0, []); float(s); costs(s, es, 0, { face: 1 }); cast(s, es, 0, [], [], { face: 1 }, 'command'); s.show('Bridge cast'); topOf(s); float(s); lands(s); res(s, 'Bridge resolved'); ch(s, es); stack_(s); lands(s); next(s, 'end'); stack_(s); all(s); say(s, 'a look only: the play ends in the main phase');
  },
  'R8c-081'() {
    const s = new S('R8c-081', [{ battlefield: ['Ozolith, the Shattered Spire', 'Danny Pink', 'Lab Dragon', 'Island', 'Forest'], library: ['Lab Rite', 'Lab Ox'] }, {}, {}, {}], T8);
    const oz = bf(s, 'Ozolith, the Shattered Spire'), dp = bf(s, 'Danny Pink'), dr = bf(s, 'Lab Dragon'); ch(s, dp); abs(s, oz); use(s, oz, (a) => other(a) && a.keyword !== 'cycling', 0, ['Island', 'Forest'], [tg(s, 0, dp)]); s.show('Ozolith activated'); lands(s); res(s, 'Ozolith ability resolved'); ch(s, dp); stack_(s); down1(s, 'trigger', [], () => cntHands(s)); zone(s, 'hand');
    W(s, [tg(s, 0, dr)], () => att(s, [dp, dr])); stack_(s); topOf(s); res(s, 'mentor resolved', [tg(s, 0, dr)]); ch(s, dr); stack_(s); down1(s, 'trigger', [], () => cntHands(s)); zone(s, 'hand'); blk(s); dmg(s);
  },
  'R8c-085'() {
    const V = 'Valki, God of Lies // Tibalt, Cosmic Impostor', s = new S('R8c-085', [{ battlefield: ['The World Tree', ...n(10, 'Forest')], hand: ["Raffine's Tower"], library: ['Lab Rite', 'Lab Bear', V, 'Lab Elf'] }, { battlefield: n(5, 'Swamp'), hand: ['Lab Dragon', 'Lab Ox', 'Lab Kill'] }], T8);
    const wt = bf(s, 'The World Tree'), rt = inz(s, "Raffine's Tower", 'hand'), va = s.t.players[0].zones.library[2], dr = inz(s, 'Lab Dragon', 'hand', 1), fs = perms(s, 'Forest'); landNow(s, rt); ch(s, rt); abs(s, wt); abs(s, fs[0]); attempt(s, "Raffine's Tower for mana", () => use(s, rt, mana, 0, []));
    const k = list(s, wt).findIndex((a) => other(a)); prio(s, 0); let ok; ok = s.use(wt, k, 0, { pay: fs.map((f, i) => `${f}:${'WWUUBBRRGG'[i]}`) }); s.note(`runner: the activation ${ok ? 'was taken' : 'was refused'}`); s.show('World Tree activated'); lands(s); float(s); stack_(s); res(s, 'World Tree ability resolved', [[/search/i, grab(s, V), 0]]); ch(s, va); stack_(s); res(s, "Valki's trigger resolved", [[/exile|creature card/i, these(s, dr), 0]]); zones(s, 'exile'); zone(s, 'hand', 1); abs(s, fs[0]);
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, va)]); res(s, 'Kill resolved'); stack_(s); zones(s, 'hand'); zones(s, 'exile'); zones(s, 'graveyard'); lands(s);
  },
  'R8c-089'() {
    const s = new S('R8c-089', [{ battlefield: ['Branching Evolution', 'Ouroboroid', 'Lab Bear'] }, { battlefield: n(5, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const ou = bf(s, 'Ouroboroid'), be = bf(s, 'Lab Bear'); next(s, 'beginning_of_combat'); stack_(s); res(s, 'Ouroboroid trigger resolved'); ch(s, ou); ch(s, be); att(s, [be]); blk(s); dmg(s); goto_(s, 10, 'beginning_of_combat'); stack_(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, ou)]); res(s, 'Kill resolved'); zones(s, 'graveyard'); stack_(s); res(s, 'Ouroboroid trigger resolved'); ch(s, be); att(s, [be]); blk(s); dmg(s);
  },
  'R8c-093'() {
    const s = new S('R8c-093', [{ battlefield: ['Hellkite Tyrant', 'Plains', 'Mountain', 'Swamp'], hand: ['Swords to Plowshares'] }, { battlefield: ['Lab Dragon', 'Swiftfoot Boots', 'Lab Relic'] }, { battlefield: ['Lab Relic'] }, {}], T8);
    const ht = bf(s, 'Hellkite Tyrant'), sw = inz(s, 'Swords to Plowshares', 'hand'), dr = bf(s, 'Lab Dragon', 1), sb = bf(s, 'Swiftfoot Boots', 1), r1 = bf(s, 'Lab Relic', 1), r2 = bf(s, 'Lab Relic', 2); wear(s, sb, dr, 1); tapd(s, dr); att(s, [ht]); blk(s); dmg(s); stack_(s); res(s, 'Tyrant trigger resolved'); look(s, sb, r1, r2, dr, ht); next(s, 'main2');
    attempt(s, 'Swords to Plowshares on Lab Dragon', () => cast(s, sw, 0, ['Plains'], [tg(s, 0, dr)])); use(s, sb, kw('equip'), 0, ['Mountain'], [[/target|equip/i, see(s, ht), 0]]); s.show('equip activated'); lands(s); res(s, 'equip resolved'); look(s, sb, dr, ht); cast(s, sw, 0, ['Plains'], [tg(s, 0, dr)]); s.show('Swords cast'); res(s, 'Swords resolved'); zones(s, 'exile'); lives(s);
  },
  'R8c-097'() {
    const s = new S('R8c-097', [{ battlefield: ['Goreclaw, Terror of Qal Sisma', 'Rhythm of the Wild', ...n(6, 'Forest')], hand: ['Kodama of the West Tree', 'Silverback Elder'] }, {}, { battlefield: n(5, 'Island'), hand: ['Lab No'] }], T8);
    const go = bf(s, 'Goreclaw, Terror of Qal Sisma'), ko = inz(s, 'Kodama of the West Tree', 'hand'), se = inz(s, 'Silverback Elder', 'hand'); costs(s, ko); costs(s, se); cast(s, ko, 0, n(3, 'Forest')); lands(s); cast(s, 'Lab No', 2, n(2, 'Island'), [[/target/i, spell(s, 'Kodama of the West Tree'), 2]]); stack_(s); res(s, 'Lab No resolved'); stack_(s); zones(s, 'graveyard'); res(s, 'Kodama resolved', [[/riot|counter|haste/i, pick(s, /counter/i), 0]]); ch(s, ko);
    costs(s, se); cast(s, se, 0, n(3, 'Forest')); lands(s); stack_(s); res(s, 'Elder resolved', [[/riot|counter|haste/i, pick(s, /haste/i), 0]]); ch(s, se); att(s, [go, se]); stack_(s); down1(s, 'attack trigger'); look(s, go, se, ko); blk(s); dmg(s);
  },
  'R8c-101'() {
    const I = "Innkeeper's Talent", s = new S('R8c-101', [{ battlefield: [I, 'Lab Bear', ...n(6, 'Forest')], hand: ['Duskshell Crawler', 'Slippery Bogbonder'] }, { battlefield: ['Lab Elf', ...n(6, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const it = bf(s, I), be = bf(s, 'Lab Bear'), dc = inz(s, 'Duskshell Crawler', 'hand'), sb = inz(s, 'Slippery Bogbonder', 'hand'), el = bf(s, 'Lab Elf', 1); setLevel(s, it, 3); abs(s, it); cast(s, dc, 0, n(2, 'Forest')); res(s, 'Crawler resolved', [tg(s, 0, be)]); stack_(s); res(s, 'Crawler trigger resolved', [tg(s, 0, be)]); look(s, be, dc); W(s, [tg(s, 0, dc)], () => next(s, 'beginning_of_combat')); stack_(s); res(s, 'Talent trigger resolved', [tg(s, 0, dc)]); look(s, be, dc);
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, be)]); stack_(s); res(s, 'ward resolved', [[/pay|ward/i, true, 1]]); lands(s, 1); stack_(s); costs(s, sb); cast(s, sb, 0, n(4, 'Forest')); s.show('Bogbonder cast'); stack_(s); res(s, 'Bogbonder resolved', [tg(s, 0, be)]); stack_(s); topOf(s);
    res(s, 'Bogbonder trigger resolved', [tg(s, 0, be), [/move|counter|how many|from/i, (q) => { if (q.kind === 'may') return true; if (q.kind === 'number') return q.max ?? 2; if (q.kind === 'divide') return q.parts.map((p) => (/Crawler/.test(p.label) ? 2 : 0)); return these(s, dc)(q); }, 0, true]]); look(s, be, dc); stack_(s); res(s, 'Kill dealt with'); zones(s, 'graveyard'); ch(s, be); att(s, [be]); blk(s, [[el, be]]); dmg(s, [[/assign|damage|divide|trample/i, divideBy(s, (l) => (/Elf/.test(l) ? 1 : 7)), 0]]); ch(s, be);
  },
  'R8c-105'() {
    const s = new S('R8c-105', [{ battlefield: ['Hallowed Haunting', ...n(5, 'Lab Shrine'), 'Satyr Enchanter', ...n(4, 'Forest')], hand: ['Hardened Scales', 'Branching Evolution'] }, { battlefield: ['Lab Ox'] }], T8);
    const sa = bf(s, 'Satyr Enchanter'), hs = inz(s, 'Hardened Scales', 'hand'), ev = inz(s, 'Branching Evolution', 'hand'), ox = bf(s, 'Lab Ox', 1), now = () => { cntHands(s); ch(s, sa); many(s, 'Spirit Cleric'); }; cast(s, hs, 0, ['Forest']); stack_(s); down1(s, 'stack item', [], now); cast(s, ev, 0, n(3, 'Forest')); stack_(s); down1(s, 'stack item', [], now); all(s); att(s, [sa]); ch(s, sa); tryBlk(s, 'Lab Ox blocks Satyr Enchanter', [[ox, sa]]); blk(s); dmg(s);
  },
  'R8c-109'() {
    const s = new S('R8c-109', [{ battlefield: ['Lab Elf', ...n(12, 'Forest')], hand: ["Wren's Run Packmaster", 'Heroic Intervention'] }, { battlefield: ['Lab Dragon', ...n(10, 'Swamp')], hand: ['Lab Wrath', 'Lab Ox'] }], T8);
    const el = bf(s, 'Lab Elf'), pm = inz(s, "Wren's Run Packmaster", 'hand'), wo = (a) => other(a) && /\{2\}\{G\}/.test(JSON.stringify(a.costs)); costs(s, pm); cast(s, pm, 0, n(4, 'Forest')); lands(s); res(s, 'Packmaster resolved'); stack_(s); res(s, 'champion trigger resolved', [[/champion|exile|Elf/i, these(s, el), 0, true]]); zone(s, 'exile'); ch(s, pm); abs(s, pm); use(s, pm, wo, 0, n(3, 'Forest')); res(s, 'Wolf A made'); const a = ons(s, 'Wolf')[0]; ch(s, a, 'Wolf A');
    goto_(s, 9, 'main1'); lands(s); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); cast(s, 'Heroic Intervention', 0, n(2, 'Forest')); stack_(s); res(s, 'Heroic Intervention resolved'); all(s); use(s, pm, wo, 0, n(3, 'Forest')); stack_(s); res(s, 'Wolf B made'); const b = ons(s, 'Wolf').find((i) => i !== a); ch(s, a, 'Wolf A'); ch(s, b, 'Wolf B'); res(s, 'Lab Wrath resolved'); boards(s); zones(s, 'graveyard'); zones(s, 'exile'); ch(s, b, 'Wolf B');
    say(s, 'the play gives no way to make {W}: this Lab Ox is paid by hand'); cast(s, 'Lab Ox', 1, 'self'); res(s, 'Lab Ox resolved'); goto_(s, 10, 'main1'); ch(s, a, 'Wolf A'); att(s, [a]); blk(s, [[bf(s, 'Lab Ox', 1), a]]); dmg(s); zones(s, 'graveyard'); boards(s);
  },
  'R8c-113'() {
    const s = new S('R8c-113', [{ battlefield: [...n(3, 'Island'), 'Forest', 'Plains', 'Mutavault'], hand: ['Colossal Clone Master', 'Planet Killer'] }, { battlefield: n(5, 'Swamp'), hand: ['Lab Kill'], library: n(3, 'Lab Rite') }], T8);
    const pk = byHand(s, 'Planet Killer'), cc = inz(s, 'Colossal Clone Master', 'hand'), mu = bf(s, 'Mutavault'); if (s.snap?.stack.items.length) resAll(s, 'before the play'); ch(s, pk); costs(s, cc); cast(s, cc, 0, [...n(3, 'Island'), 'Forest', 'Plains', 'Mutavault']); lands(s); res(s, 'Clone Master resolved', [[/copy/i, these(s, pk), 0, true]]); ch(s, cc, 'the clone'); goto_(s, 10, 'main1'); lands(s); ch(s, cc, 'the clone'); abs(s, mu);
    use(s, mu, other, 0, ['Island']); res(s, 'Mutavault animated'); look(s, mu, cc); next(s, 'beginning_of_combat'); tryNone(s); tryAtt(s, 'Mutavault attacks alone, the two Planet Killers stay home', [[mu, 1]]); tryAtt(s, 'one Planet Killer and Mutavault attack, the other stays home', [[pk, 1], [mu, 1]]); att(s, [pk, cc, mu]); look(s, pk, cc, mu); blk(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, mu)]); res(s, 'Kill resolved'); ch(s, cc, 'the clone'); dmg(s); stack_(s); down1(s, 'trigger'); look(s, pk, cc); lives(s); lands(s, 1);
  },
  'R8c-117'() {
    const s = new S('R8c-117', [{ battlefield: ['Lab Dragon', ...n(3, 'Mountain'), ...n(2, 'Swamp')], hand: ['Fire Nation Palace', 'Toxic Deluge', 'Abrade'] }, { battlefield: ['Hellkite Tyrant', 'Lab Bear'] }], T8);
    const dr = bf(s, 'Lab Dragon'), fp = inz(s, 'Fire Nation Palace', 'hand'), td = inz(s, 'Toxic Deluge', 'hand'), ht = bf(s, 'Hellkite Tyrant', 1); landNow(s, fp); ch(s, fp); abs(s, fp); use(s, fp, other, 0, n(2, 'Mountain'), [tg(s, 0, dr)]); s.show('Palace activated'); lands(s); res(s, 'Palace ability resolved'); ch(s, dr); costs(s, td); cast(s, td, 0, ['Mountain', ...n(2, 'Swamp')], [[/\bX\b|life|how much/i, num(3), 0]], { x: 3 }); s.show('Deluge cast'); lives(s); lands(s); res(s, 'Deluge resolved', [[/\bX\b|life|how much/i, num(3), 0]]); lives(s); boards(s); zones(s, 'graveyard');
    att(s, [dr]); stack_(s); res(s, 'firebending resolved'); float(s); cast(s, 'Abrade', 0, [], [[/choose \d|mode/i, mode(/3 damage/i), 0], tg(s, 0, ht)]); s.show('Abrade cast'); float(s); res(s, 'Abrade resolved'); zones(s, 'graveyard'); float(s); blk(s); float(s); dmg(s); float(s); next(s, 'main2'); float(s);
  },
  'R8c-121'() {
    const s = new S('R8c-121', [{ battlefield: ['Kodama of the West Tree', 'Scute Swarm', 'Treetop Village', ...n(4, 'Forest')], library: ['Lab Rite', 'Forest', 'Lab Elf'] }, { battlefield: ['Lab Bear'] }], T8);
    const sc = bf(s, 'Scute Swarm'), tv = bf(s, 'Treetop Village'), be = bf(s, 'Lab Bear', 1); counters(s, tv, '+1/+1', 1); use(s, tv, other, 0, n(2, 'Forest')); res(s, 'Village animated'); ch(s, tv); att(s, [tv, sc]); blk(s, [[be, tv]]); dmg(s, [[/assign|damage|divide|trample/i, divideBy(s, () => 2), 0]]); stack_(s); topOf(s); zones(s, 'graveyard'); res(s, 'Kodama trigger resolved', [[/search/i, grab(s, 'Forest'), 0]]); stack_(s); lands(s); drops(s); down1(s, 'trigger'); all(s);
  },
  'R8c-125'() {
    const s = new S('R8c-125', [{ battlefield: ['Captain Lannery Storm', 'Ragavan, Nimble Pilferer', 'Ancient Copper Dragon'] }, { library: ['Dour Port-Mage'] }, {}], T8);
    const la = bf(s, 'Captain Lannery Storm'), ra = bf(s, 'Ragavan, Nimble Pilferer'), cd = bf(s, 'Ancient Copper Dragon'), pm = libTop(s, 1); att(s, [[la, 1], [ra, 1], [cd, 2]]); stack_(s); res(s, 'Lannery trigger resolved'); s.note(`runner: ${treas(s).length} Treasures`); const t0 = treas(s)[0]; use(s, t0, mana, 0, [], [[/colou?r|mana/i, pick(s, /red|\{?R\}?$/i), 0]], { color: 'R' }); float(s); stack_(s); res(s, "Lannery's other trigger resolved"); ch(s, la); blk(s); dice(s, 7); dmg(s); stack_(s); down1(s, 'damage trigger', [], () => { s.note(`runner: ${treas(s).length} Treasures`); }); zones(s, 'exile');
    next(s, 'main2'); offered(s, pm); costs(s, pm); const [a, b] = treas(s); cast(s, pm, 0, [`${a}:U`, `${b}:U`], [], {}, 'exile'); s.show('Port-Mage cast'); stack_(s); down1(s, 'stack item', [], () => ch(s, la)); ch(s, pm); ch(s, la); s.note(`runner: ${treas(s).length} Treasures`); float(s);
  },
  'R8c-129'() {
    const s = new S('R8c-129', [{ battlefield: ['Mirkwood Bats', ...n(2, 'Swamp')], hand: ['Hunted Horror'] }, {}, {}], T8);
    const mb = bf(s, 'Mirkwood Bats'), hh = inz(s, 'Hunted Horror', 'hand'); cast(s, hh, 0, n(2, 'Swamp')); lands(s); res(s, 'Horror resolved', [tg(s, 0, 'p1')]); stack_(s); res(s, 'Horror trigger resolved', [tg(s, 0, 'p1')]); stack_(s); all(s, 1); lives(s); goto_(s, 11, 'main1'); lives(s); att(s, [hh, mb]); const ce = mineAll(s, 1).find((i) => s.t.cards[i].isToken); blk(s, [[ce, hh]]); dmg(s, [[/assign|damage|divide|trample/i, divideBy(s, (l) => (/Centaur/.test(l) ? 3 : 4)), 0]]); boards(s); zones(s, 'graveyard'); lives(s);
  },
  'R8c-133'() {
    const s = new S('R8c-133', [{ battlefield: ['Blighted Agent', ...n(3, 'Mountain')], hand: ['Sokenzan, Crucible of Defiance'], command: ['Captain Howler, Sea Scourge'], library: ['Lab Rite'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Ox'] }], T8);
    const ho = cmd(s), ba = bf(s, 'Blighted Agent'), so = inz(s, 'Sokenzan, Crucible of Defiance', 'hand'); abs(s, so); drops(s); use(s, so, other, 0, n(3, 'Mountain'), [tg(s, 0, ba)]); s.show('Sokenzan channelled'); lands(s); zone(s, 'graveyard'); stack_(s); drops(s); res(s, 'top resolved', [tg(s, 0, ba)]); ch(s, ba); stack_(s); res(s, 'next resolved'); const sp = mineAll(s).filter((i) => s.t.cards[i].isToken); sp.forEach((i) => ch(s, i));
    att(s, [[ba, 1], ...sp.map((i) => [i, 2])]); tryBlk(s, "Opp's Lab Ox blocks Blighted Agent", [[bf(s, 'Lab Ox', 1), ba]]); blk(s); dmg(s); people(s); stack_(s); down1(s, 'damage trigger', [], () => cntHands(s)); zone(s, 'hand'); people(s);
  },
  'R8c-137'() {
    const s = new S('R8c-137', [{ battlefield: ['Lita, Mechanical Engineer', 'Midnight Crusader Shuttle', 'Lab Bear', ...n(3, 'Mountain'), ...n(2, 'Plains')], hand: ['Magmatic Galleon'] }, { battlefield: ['Lab Ox', 'Lab Dragon', 'Lab Elf'] }], T8);
    const li = bf(s, 'Lita, Mechanical Engineer'), sh = bf(s, 'Midnight Crusader Shuttle'), be = bf(s, 'Lab Bear'), mg = inz(s, 'Magmatic Galleon', 'hand'), ox = bf(s, 'Lab Ox', 1), dr = bf(s, 'Lab Dragon', 1); cast(s, mg, 0, [...n(3, 'Mountain'), ...n(2, 'Plains')]); lands(s); res(s, 'Galleon resolved', [tg(s, 0, ox)]); stack_(s); res(s, 'enters trigger resolved'); zones(s, 'graveyard'); stack_(s); res(s, 'next trigger resolved'); s.note(`runner: ${treas(s).length} Treasures`);
    use(s, sh, kw('crew'), 0, [], [[/crew|tap/i, these(s, be), 0]]); res(s, 'crew resolved'); look(s, sh, be); att(s, [sh]); stack_(s); topOf(s); res(s, 'attack trigger resolved', [[/villainous|choose|control|sacrific/i, pick(s, /gain|control/i), 1], [/control|which|creature/i, these(s, dr), 0]]); ch(s, dr); combat(s); boards(s); blk(s); dmg(s); next(s, 'end'); stack_(s); res(s, "Lita's trigger resolved"); look(s, sh, be, li, mg); goto_(s, 9, 'upkeep'); look(s, dr, sh); boards(s);
  },
  'R8c-141'() {
    const s = new S('R8c-141', [{ battlefield: ['Emmara, Soul of the Accord', 'Forest'], hand: ['Birds of Paradise'], command: ['Kitt Kanto, Mayhem Diva'] }, { battlefield: ['Lab Ox'] }], T8);
    const kk = cmd(s), em = bf(s, 'Emmara, Soul of the Accord'), bp = inz(s, 'Birds of Paradise', 'hand'), ox = bf(s, 'Lab Ox', 1); ch(s, kk); cast(s, bp, 0, ['Forest']); res(s, 'Birds resolved'); next(s, 'beginning_of_combat'); stack_(s); res(s, "Kitt Kanto's trigger resolved", [[/^(?!.*target).*tap/i, these(s, em, bp), 0, true], tg(s, 0, kk)]); look(s, em, bp); stack_(s); topOf(s); down1(s, 'trigger', [tg(s, 0, kk)]); all(s); tryNone(s);
    att(s, [kk]); ch(s, kk); blk(s, [[ox, kk]]); dmg(s, [[/assign|damage|divide|trample/i, divideBy(s, (l) => (/Ox/.test(l) ? 3 : 2)), 0]]); people(s); look(s, kk); zones(s, 'graveyard');
  },
  'R8c-145'() {
    const s = new S('R8c-145', [{ battlefield: ['Darksteel Angel', 'Lab Relic'] }, { battlefield: ['Hellkite Tyrant'] }, { battlefield: ['Lab Bear'] }], T8);
    s.setup({ type: 'life', seat: 0, delta: -35 }); const da = bf(s, 'Darksteel Angel'), re = bf(s, 'Lab Relic'), ht = bf(s, 'Hellkite Tyrant', 1); fromEnd(s, 9, 1, 'main1'); tapd(s, da); lives(s); att(s, [ht], 0); blk(s); dmg(s); lost(s); stack_(s); look(s, da, re); res(s, 'Tyrant trigger resolved'); lost(s); lives(s); look(s, da, re, ht); boards(s); zones(s, 'graveyard'); who(s); goto_(s, 10, 'main1'); lost(s); lives(s); say(s, 'a look only: the play ends in the combat of Opp');
  },
  'R8c-149'() {
    const s = new S('R8c-149', [{ battlefield: ['Hardened Scales', 'Lab Bear', ...n(3, 'Forest')], hand: ['Invigorating Surge'] }, { battlefield: n(2, 'Mountain'), hand: ['Abrade'] }], T8);
    const be = bf(s, 'Lab Bear'); cast(s, 'Abrade', 1, n(2, 'Mountain'), [[/choose \d|mode/i, mode(/3 damage/i), 1], tg(s, 1, be)]); stack_(s); cast(s, 'Invigorating Surge', 0, n(3, 'Forest'), [tg(s, 0, be)]); lands(s); stack_(s); res(s, 'Surge resolved'); ch(s, be); stack_(s); res(s, 'Abrade resolved'); ch(s, be); zones(s, 'graveyard');
  },
  'R8c-153'() {
    const s = new S('R8c-153', [{ battlefield: ['Dragon Tempest', 'Temur Ascendancy', ...n(5, 'Mountain'), ...n(3, 'Forest')], hand: ['Hellkite Tyrant', 'Heroic Intervention'], command: ['Scion of the Ur-Dragon'], library: ['Lab Rite'] }, { battlefield: n(5, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const sc = cmd(s), ht = inz(s, 'Hellkite Tyrant', 'hand'); order(s, /^Temur/, /damage/i, /haste/i); cast(s, ht, 0, [...n(5, 'Mountain'), 'Forest']); lands(s); res(s, 'Tyrant resolved', [tg(s, 0, 'p1')]); stack_(s); topOf(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, ht)]); cast(s, 'Heroic Intervention', 0, n(2, 'Forest')); stack_(s); res(s, 'Heroic Intervention resolved'); res(s, 'Kill dealt with'); zones(s, 'graveyard');
    down1(s, 'trigger', [[/draw/i, true, 0]], () => { lives(s); ch(s, ht); cntHands(s); }); zone(s, 'hand'); att(s, [ht, sc]); blk(s); dmg(s); people(s);
  },
  'R8c-157'() {
    const T = 'Threefold Thunderhulk', s = new S('R8c-157', [{ battlefield: n(2, 'Mountain'), hand: ['Abrade'] }, { battlefield: ['Lab Relic', ...n(2, 'Forest')], hand: [T] }], T8);
    const th = enter(s, T, 1), k = 3 - (s.t.cards[th].counters['+1/+1'] ?? 0); if (k) counters(s, th, '+1/+1', k, 1); fromEnd(s, 9, 1, 'main1'); ch(s, th); stack_(s); att(s, [th], 0); stack_(s); cast(s, 'Abrade', 0, n(2, 'Mountain'), [[/choose \d|mode/i, mode(/artifact/i), 0], tg(s, 0, th)]); topOf(s); abs(s, th); use(s, th, other, 1, n(2, 'Forest'), [[/sacrifice/i, these(s, bf(s, 'Lab Relic', 1)), 1]]); s.show('Thunderhulk ability activated'); stack_(s); res(s, 'Thunderhulk ability resolved'); ch(s, th); res(s, 'Abrade resolved'); zones(s, 'graveyard'); stack_(s);
    res(s, 'attack trigger resolved'); all(s, 1); s.note(`runner: ${ons(s, 'Gnome', 1).length} Gnomes`); combat(s); blk(s); if (s.t.step === 'declare_blockers') dmg(s); lives(s);
  },
  'R8c-161'() {
    const s = new S('R8c-161', [{ battlefield: ['Liquimetal Coating', ...n(2, 'Mountain')], hand: ['Abrade'] }, { battlefield: ['Lab Dragon', ...n(2, 'Mountain')], hand: ['Abrade'] }, {}, {}], T8);
    const lc = bf(s, 'Liquimetal Coating'), ab = inz(s, 'Abrade', 'hand'), dr = bf(s, 'Lab Dragon', 1), art = (k) => [/choose \d|mode/i, mode(/artifact/i), k]; attempt(s, 'Abrade, destroy target artifact, on Lab Dragon', () => cast(s, ab, 0, n(2, 'Mountain'), [art(0), tg(s, 0, dr)])); use(s, lc, other, 0, [], [tg(s, 0, dr)]); s.show('Coating activated'); res(s, 'Coating ability resolved'); ch(s, dr);
    cast(s, ab, 0, n(2, 'Mountain'), [art(0), tg(s, 0, dr)]); stack_(s); cast(s, 'Abrade', 1, n(2, 'Mountain'), [art(1), tg(s, 1, lc)]); stack_(s); res(s, "Opp's Abrade resolved"); ch(s, dr); zones(s, 'graveyard'); res(s, "You's Abrade resolved"); zones(s, 'graveyard'); boards(s);
  },
  'R8c-165'() {
    const s = new S('R8c-165', [{ battlefield: ['Baleful Strix', ...n(2, 'Island'), 'Swamp'], hand: ['Moon-Circuit Hacker'], library: ['Lab Rite', 'Lab Ox', 'Lab Bear', 'Lab Elf', 'Lab Relic'] }, { battlefield: n(5, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const bs = bf(s, 'Baleful Strix'), mh = inz(s, 'Moon-Circuit Hacker', 'hand'), ri = libTop(s); att(s, [bs]); blk(s); abs(s, mh); use(s, mh, kw('ninjutsu'), 0, ['Island'], [[/unblocked|return/i, these(s, bs), 0]]); s.show('ninjutsu activated'); lands(s); zone(s, 'hand'); stack_(s); attempt(s, 'Lab Kill on Baleful Strix', () => cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, bs)])); res(s, 'ninjutsu resolved'); ch(s, mh); combat(s); dmg(s); stack_(s); res(s, 'Hacker trigger resolved', [[/draw/i, true, 0]]); cntHands(s); zone(s, 'hand'); zone(s, 'graveyard');
    next(s, 'main2'); cast(s, bs, 0, ['Island', 'Swamp']); lands(s); res(s, 'Strix resolved'); stack_(s); res(s, 'Strix trigger resolved'); zone(s, 'hand'); ch(s, bs); goto_(s, 10, 'main1'); zone(s, 'hand'); att(s, [mh, bs]); blk(s); dmg(s); stack_(s); res(s, 'Hacker trigger resolved', [[/discard/i, these(s, ri), 0, true], [/draw/i, true, 0]]); zone(s, 'hand'); zone(s, 'graveyard'); lives(s);
  },
  'R8c-169'() {
    const s = new S('R8c-169', [{ battlefield: ['Goreclaw, Terror of Qal Sisma', 'Lab Bear', 'Setessan Champion', ...n(5, 'Forest')], hand: ['Return of the Wildspeaker'] }, { battlefield: ['Lab Elf'] }, {}], T8);
    const go = bf(s, 'Goreclaw, Terror of Qal Sisma'), be = bf(s, 'Lab Bear'), se = bf(s, 'Setessan Champion'), rw = inz(s, 'Return of the Wildspeaker', 'hand'), el = bf(s, 'Lab Elf', 1); look(s, go, be, se); att(s, [go, be]); stack_(s); costs(s, rw); cast(s, rw, 0, n(5, 'Forest'), [[/choose \d|mode/i, mode(/\+3\/\+3/), 0]]); lands(s); stack_(s); res(s, 'Wildspeaker resolved'); look(s, go, be, se); res(s, 'Goreclaw trigger resolved'); look(s, go, be, se); blk(s, [[el, be]]); dmg(s, [[/assign|damage|divide|trample/i, divideBy(s, (l) => (/Elf/.test(l) ? 1 : 5)), 0]]); zones(s, 'graveyard');
  },
  'R8c-173'() {
    const H = 'Etherium-Horn Sorcerer', s = new S('R8c-173', [{ battlefield: [...n(2, 'Lab Dragon'), 'Forest'], hand: ['Mosswort Bridge', 'Gruul Turf'], library: [H, ...n(3, 'Lab Relic'), 'Forest', 'Temur Ascendancy', 'Lab Bear', 'Lab Ox'] }, {}], T8);
    const eh = libTop(s), ta = s.t.players[0].zones.library[5], b = bridge(s, eh), gt = inz(s, 'Gruul Turf', 'hand'); say(s, 'the Bridge was put there by hand, not by a land play'); zone(s, 'exile'); lib(s, 0, 5); drops(s); abs(s, b); use(s, b, other, 0, ['Forest']); s.show('Bridge activated'); lands(s); stack_(s); res(s, 'Bridge ability resolved', [[/play|cast/i, true, 0]]); stack_(s); topOf(s); res(s, 'cascade resolved', [[/cast/i, these(s, ta), 0]]); stack_(s); zone(s, 'exile'); lib(s, 0, 4);
    res(s, 'Temur Ascendancy resolved'); all(s); res(s, 'Sorcerer resolved'); ch(s, eh); stack_(s); cntHands(s); landNow(s, gt); ch(s, gt); stack_(s); res(s, 'Turf trigger resolved', [[/return/i, these(s, b), 0]]); zone(s, 'hand'); lands(s); memo(s, b);
  },
  'R8c-177'() {
    const H = 'Heliod, the Radiant Dawn // Heliod, the Warped Eclipse', s = new S('R8c-177', [{ battlefield: [...n(4, 'Plains'), ...n(3, 'Island')], hand: [H], command: ['Tuvasa the Sunlit'], graveyard: ['Secret Invasion'], library: ['Lab Rite'] }, { battlefield: ['Lab Dragon', 'Forest'], hand: ["Nature's Claim"] }], T8);
    const tu = cmd(s), he = inz(s, H, 'hand'), si = inz(s, 'Secret Invasion', 'graveyard'), dr = bf(s, 'Lab Dragon', 1); ch(s, tu); cast(s, he, 0, n(4, 'Plains')); lands(s); stack_(s); res(s, "Tuvasa's trigger resolved"); cntHands(s); zone(s, 'hand'); res(s, 'Heliod resolved', [tg(s, 0, si)]); stack_(s); res(s, "Heliod's trigger resolved", [tg(s, 0, si)]); zone(s, 'hand'); ch(s, tu);
    cast(s, si, 0, n(3, 'Island'), [tg(s, 0, tu)]); lands(s); stack_(s); res(s, 'Secret Invasion resolved', [tg(s, 0, dr)]); stack_(s); topOf(s); res(s, 'Aura trigger resolved', [tg(s, 0, dr)]); look(s, tu, si); abs(s, tu); zones(s, 'exile'); cntHands(s); att(s, [tu]); blk(s); dmg(s); people(s); next(s, 'main2'); cast(s, "Nature's Claim", 1, ['Forest'], [tg(s, 1, si)]); stack_(s); res(s, "Nature's Claim resolved"); lives(s); look(s, tu, dr); zones(s, 'graveyard'); zones(s, 'exile'); stack_(s);
  },
  'R8c-181'() {
    const s = new S('R8c-181', [{ battlefield: ['Setessan Champion', 'Plains', ...n(4, 'Forest')], hand: ['Buried in the Garden', 'Assemble the Players'], library: ['Lab Rite', 'Lab Ox'] }, { battlefield: ['Lab Dragon', 'Forest'], hand: ["Nature's Claim"] }, {}], T8);
    const sc = bf(s, 'Setessan Champion'), bg = inz(s, 'Buried in the Garden', 'hand'), ap = inz(s, 'Assemble the Players', 'hand'), [f1, f2, f3, f4] = perms(s, 'Forest'), dr = bf(s, 'Lab Dragon', 1); cast(s, bg, 0, ['Plains', f1, f2, f3], [tg(s, 0, f4)]); lands(s); res(s, 'Buried in the Garden resolved', [tg(s, 0, dr)]); stack_(s); down1(s, 'trigger', [tg(s, 0, dr)], () => { ch(s, sc); cntHands(s); }); zones(s, 'exile');
    abs(s, f4); use(s, f4, mana, 0, [], [[/colou?r|mana/i, pick(s, /white|\{?W\}?$/i), 0]]); s.show('the enchanted Forest tapped'); float(s); stack_(s); cast(s, ap, 0, []); float(s); res(s, 'Assemble the Players resolved'); stack_(s); down1(s, 'trigger', [], () => { ch(s, sc); cntHands(s); }); zone(s, 'hand'); cast(s, "Nature's Claim", 1, ['Forest'], [tg(s, 1, bg)]); res(s, "Nature's Claim resolved"); stack_(s); zones(s, 'exile'); zones(s, 'graveyard'); lives(s); ch(s, dr);
  },
  'R8c-185'() {
    const D = 'Disciple of Freyalise // Garden of Freyalise', s = new S('R8c-185', [{ battlefield: [...n(5, 'Forest'), 'Mountain'], hand: [D], command: ['Toph, Hardheaded Teacher'], graveyard: ['Reap', 'Lab Ox'] }, { battlefield: ['Ayara, First of Locthwain', 'Mirkwood Bats'] }], T8);
    const to = s.t.players[0].zones.command[0], dc = inz(s, D, 'hand'), re = inz(s, 'Reap', 'graveyard'), ox = inz(s, 'Lab Ox', 'graveyard'), fo = perms(s, 'Forest')[0], ay = bf(s, 'Ayara, First of Locthwain', 1), mb = bf(s, 'Mirkwood Bats', 1); costs(s, to); cast(s, to, 0, ['Mountain', ...n(3, 'Forest')], [], {}, 'command'); s.show('Toph cast'); lands(s); stack_(s); res(s, 'Toph resolved', [tg(s, 0, re)]); stack_(s); res(s, "Toph's enters trigger resolved", [[/discard/i, these(s, dc), 0, true], tg(s, 0, re)]); zone(s, 'hand'); zone(s, 'graveyard');
    cast(s, re, 0, n(2, 'Forest'), [aim(s, 0, 'p1', dc, ox, fo)]); s.show('Reap cast'); lands(s); stack_(s); topOf(s); use(s, ay, other, 1, [], [[/sacrifice/i, these(s, mb), 1]]); s.show('Ayara activated'); stack_(s); res(s, 'Ayara ability resolved'); boards(s); res(s, "Toph's trigger resolved"); ch(s, fo); stack_(s); res(s, 'Reap resolved'); zone(s, 'hand'); zones(s, 'graveyard'); ch(s, fo); lives(s);
  },
  'R8c-189'() {
    const s = new S('R8c-189', [{ battlefield: ['The Soul Stone', 'Lab Bear', ...n(4, 'Swamp'), ...n(3, 'Mountain')], command: ['Ingris Stingerquill'], graveyard: ['Hawkeye, Young Avenger'] }, {}], T8);
    const ig = cmd(s), ss = bf(s, 'The Soul Stone'), be = bf(s, 'Lab Bear'), hk = inz(s, 'Hawkeye, Young Avenger', 'graveyard'); abs(s, ss); use(s, ss, says(/\{6\}\{B\}/), 0, [...n(4, 'Swamp'), ...n(3, 'Mountain')], [[/exile/i, these(s, be), 0]]); s.show('Soul Stone activated'); lands(s); zone(s, 'exile'); zone(s, 'graveyard'); res(s, 'ability resolved'); ch(s, ss); memo(s, ss); W(s, [tg(s, 0, hk)], () => goto_(s, 10, 'upkeep')); ch(s, ss); stack_(s); topOf(s); res(s, 'Soul Stone trigger resolved', [tg(s, 0, hk)]); zone(s, 'graveyard'); all(s);
    att(s, [ig]); stack_(s); res(s, "Ingris' trigger resolved"); lives(s); blk(s); dmg(s); people(s);
  },
  'R8c-193'() {
    const s = new S('R8c-193', [{ battlefield: [...n(3, 'Mountain'), ...n(2, 'Plains')], hand: ['Taunt from the Rampart'], command: ['Marisi, Breaker of the Coil'] }, { battlefield: ['Lab Bear', ...n(5, 'Mountain'), ...n(5, 'Forest')], hand: ['Lab Ox', 'Lab Bolt'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Ox'] }], T8);
    const ma = cmd(s), be = bf(s, 'Lab Bear', 1), ox = inz(s, 'Lab Ox', 'hand', 1), bo = inz(s, 'Lab Bolt', 'hand', 1), co = bf(s, 'Lab Ox', 2), dox = bf(s, 'Lab Ox', 3); cast(s, 'Taunt from the Rampart', 0, [...n(3, 'Mountain'), ...n(2, 'Plains')]); lands(s); res(s, 'Taunt resolved'); boards(s); att(s, [ma], 3); tryBlk(s, "Dani's Lab Ox blocks Marisi", [[dox, ma]]); blk(s); dmg(s); people(s); stack_(s); down1(s, "Marisi's trigger"); boards(s);
    goto_(s, 9, 'main1'); say(s, 'the play gives no way to make {W}: this Lab Ox is paid by hand'); cast(s, ox, 1, 'self'); res(s, 'Lab Ox resolved'); look(s, be, ox); next(s, 'beginning_of_combat'); tryNone(s); tryAtt(s, 'Lab Bear attacks You', [[be, 0]]); att(s, [[be, 2]]); attempt(s, 'Lab Bolt in the declare attackers step', () => cast(s, bo, 1, ['Mountain'], [tg(s, 1, 'p2')])); tryBlk(s, "Cara's Lab Ox blocks Lab Bear", [[co, be]]); blk(s); dmg(s);
  },
  'R8c-197'() {
    const W_ = 'Daemogoth Woe-Eater', J = 'Junji, the Midnight Sky', s = new S('R8c-197', [{ battlefield: [W_, J], library: ['Lab Rite', 'Lab Relic', 'Lab Shrine'] }, { battlefield: n(5, 'Swamp'), hand: ['Lab Kill', 'Lab Ox', 'Lab Bear'] }, { hand: ['Lab Elf', 'Lab Relic'] }], T8);
    const we = bf(s, W_), ju = bf(s, J), be = inz(s, 'Lab Bear', 'hand', 1), el = inz(s, 'Lab Elf', 'hand', 2); fromEnd(s, 8, 0, 'upkeep'); stack_(s); res(s, 'upkeep trigger resolved', [[/sacrifice/i, these(s, we), 0]]); zone(s, 'graveyard'); stack_(s); res(s, "Woe-Eater's second trigger resolved", [[/discard/i, these(s, be), 1], [/discard/i, these(s, el), 2]]); zones(s, 'graveyard'); zones(s, 'hand'); lives(s); next(s, 'main1'); zone(s, 'hand');
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, ju)]); res(s, 'Kill resolved', [[/choose \d|mode/i, md(s, 1), 0], tg(s, 0, we)]); zones(s, 'graveyard'); stack_(s); topOf(s); res(s, "Junji's trigger resolved"); all(s); lives(s); zones(s, 'graveyard'); zones(s, 'exile'); stack_(s); next(s, 'end'); lives(s);
  },
  'R8c-201'() {
    const s = new S('R8c-201', [{ battlefield: ['Valgavoth, Terror Eater', ...n(2, 'Mountain')], hand: ['Abrade'] }, { battlefield: ['Mirkwood Bats'] }, { battlefield: n(5, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const mb = bf(s, 'Mirkwood Bats', 1), lk = inz(s, 'Lab Kill', 'hand', 2); cast(s, 'Abrade', 0, n(2, 'Mountain'), [[/choose \d|mode/i, mode(/3 damage/i), 0], tg(s, 0, mb)]); lands(s); res(s, 'Abrade resolved'); zones(s, 'exile'); zones(s, 'graveyard'); offered(s, mb); costs(s, mb); const w = otherWay(s, mb); costs(s, mb, 0, w); cast(s, mb, 0, [], [], w, 'exile'); s.show('Bats cast'); lives(s); topOf(s); res(s, 'Bats resolved'); ch(s, mb);
    cast(s, lk, 2, n(2, 'Swamp'), [tg(s, 2, mb)]); res(s, 'Kill resolved'); zones(s, 'graveyard'); zones(s, 'exile'); offered(s, lk); costs(s, lk); stack_(s); lives(s);
  },
  'R8c-205'() {
    const s = new S('R8c-205', [{ battlefield: ['Cursed Recording', 'Troop of Ponies', ...n(3, 'Mountain')], command: ['Daredevil, Fearless Fighter'], library: ['Mountain', 'Mountain', 'Abrade'] }, { battlefield: ['Lab Ox', 'Lab Bear'] }], T8);
    const dd = cmd(s), cr = bf(s, 'Cursed Recording'), tp = bf(s, 'Troop of Ponies'), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1), [m1, m2, ab] = s.t.players[0].zones.library; trimLib(s, 0, 3); tapd(s, ox); tapd(s, be); abs(s, cr); use(s, cr, other, 0, []); res(s, 'Recording ability resolved'); ch(s, cr); abs(s, tp); use(s, tp, other, 0, n(2, 'Mountain'), [[/search/i, these(s, m1, m2), 0]]); lands(s); res(s, 'Ponies ability resolved', [[/search|Mountain|battlefield|hand/i, (q) => (q.kind === 'search' && q.max > 1 ? these(s, m1, m2)(q) : oneOf(s, m1, m2)(q)), 0, true]]);
    zone(s, 'hand'); lands(s); drops(s); landNow(s, inz(s, 'Mountain', 'hand') ?? m2); lands(s); zone(s, 'library'); all(s); att(s, [dd]); stack_(s); res(s, 'attack trigger resolved', [tg(s, 0, 'p1')]); zone(s, 'exile'); lives(s); stack_(s); down1(s, 'damage trigger', [tg(s, 0, 'p1')], () => lives(s)); offered(s, ab); costs(s, ab); lands(s); order(s, /time counter/i, /copy/i);
    cast(s, ab, 0, n(2, 'Mountain'), [[/choose \d|mode/i, mode(/3 damage/i), 0], tg(s, 0, ox)], {}, 'exile'); stack_(s); down1(s, 'stack item', [[/new target|target/i, (q) => (q.kind === 'may' ? true : q.options ? pick(s, /yes|new|change/i)(q) : these(s, be)(q)), 0, true]], () => { ch(s, cr); zones(s, 'graveyard'); }); ch(s, cr); blk(s); dmg(s);
  },
  'R8c-209'() {
    const s = new S('R8c-209', [{ battlefield: ['Mirror Entity', 'Lab Bear', ...n(3, 'Plains')], command: ['Atla Palani, Nest Tender'], library: ['Lab Rite', 'Lab Elf', 'Forest', 'Lab Ox', 'Lab Relic', 'Lab Shrine'] }, { battlefield: n(5, 'Swamp'), hand: ['Lab Kill'] }, { battlefield: n(5, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const at = cmd(s), me = bf(s, 'Mirror Entity'), be = bf(s, 'Lab Bear'), [, el, , ox] = s.t.players[0].zones.library; counters(s, be, '+1/+1', 1); abs(s, me); use(s, me, other, 0, n(3, 'Plains'), [[/\bX\b/, num(3), 0]], { x: 3 }); lands(s); res(s, 'Mirror Entity ability resolved'); look(s, at, me, be); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, be)]); res(s, 'Kill resolved'); stack_(s); res(s, "Atla's trigger resolved"); ch(s, el); lib(s, 0, 4); zones(s, 'graveyard');
    cast(s, 'Lab Kill', 2, n(2, 'Swamp'), [tg(s, 2, at)]); res(s, 'Kill resolved', [[/command/i, true, 0]]); zones(s, 'command'); stack_(s); res(s, "Atla's trigger resolved"); look(s, ox, el, me); lib(s, 0, 4); zones(s, 'graveyard'); zones(s, 'exile');
  },
  'R8c-213'() {
    const V = 'Variable Chaser // Arc of Fortune', s = new S('R8c-213', [{ battlefield: ['Rielle, the Everwise', ...n(7, 'Island'), ...n(2, 'Mountain')], hand: [V, 'Prismari Command', 'Lab Ox', 'Island'], library: ['Lab Rite', 'Mountain', 'Lab Bear', 'Lab Elf', ...n(8, 'Lab Dragon')] }, { hand: n(2, 'Lab Relic') }, { hand: n(5, 'Lab Shrine') }], T8);
    const ri = bf(s, 'Rielle, the Everwise'), vc = inz(s, V, 'hand'), pc = inz(s, 'Prismari Command', 'hand'), is = inz(s, 'Island', 'hand'), rt = libTop(s); costs(s, vc); cast(s, vc, 0, n(3, 'Island')); lands(s); res(s, 'Chaser resolved'); ch(s, vc); memo(s, vc); zone(s, 'exile'); cast(s, pc, 0, ['Mountain', ...n(2, 'Island')], [[/choose \d|mode/i, md(s, 0, 1), 0], aimBy(s, 0, [[/deal/i, 'p2'], [/draws?/i, 'p0']])]); lands(s); stack_(s); topOf(s); res(s, 'prowess resolved'); ch(s, vc);
    res(s, 'Command resolved', [[/discard/i, these(s, rt, is), 0]]); lives(s); zone(s, 'hand'); zone(s, 'graveyard'); stack_(s); res(s, "Rielle's trigger resolved"); zone(s, 'hand'); look(s, ri, vc); lands(s); costs(s, vc); s.note('runner: the copy of the prepare spell is cast through the prepared creature'); cast(s, vc, 0, ['Mountain', ...n(2, 'Island')]); s.show('Arc of Fortune cast'); lands(s); stack_(s); topOf(s); ch(s, vc); memo(s, vc); res(s, 'prowess resolved'); ch(s, vc);
    cntHands(s); res(s, 'Arc of Fortune resolved', [[/discard|draw/i, yes, 0], [/discard|draw/i, yes, 1], [/discard|draw/i, no, 2]]); cntHands(s); zones(s, 'hand'); zones(s, 'graveyard'); zone(s, 'exile'); stack_(s); look(s, ri, vc);
  },
  'R8c-217'() {
    const s = new S('R8c-217', [{ battlefield: ['Ohran Frostfang', 'Lab Ox', ...n(6, 'Forest')], hand: ['Triumph of the Hordes', 'Heroic Intervention'], library: ['Lab Rite', 'Lab Elf'] }, { battlefield: ['Lab Dragon', ...n(5, 'Swamp')], hand: ['Lab Kill'] }, {}, {}], T8);
    const of = bf(s, 'Ohran Frostfang'), ox = bf(s, 'Lab Ox'), dr = bf(s, 'Lab Dragon', 1); cast(s, 'Triumph of the Hordes', 0, n(4, 'Forest')); lands(s); res(s, 'Triumph resolved'); look(s, of, ox); att(s, [of, ox]); look(s, of, ox); blk(s, [[dr, ox]]); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, ox)]); cast(s, 'Heroic Intervention', 0, n(2, 'Forest')); stack_(s); res(s, 'Heroic Intervention resolved'); res(s, 'Kill dealt with'); zones(s, 'graveyard'); ch(s, ox);
    dmg(s, [[/assign|damage|divide|trample/i, divideBy(s, (l) => (/Dragon/.test(l) ? 1 : 3)), 0]]); people(s); look(s, ox, dr, of); zones(s, 'graveyard'); stack_(s); down1(s, 'trigger', [], () => cntHands(s)); zone(s, 'hand');
  },
});
