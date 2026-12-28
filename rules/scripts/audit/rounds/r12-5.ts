// @ts-nocheck
/** Audit round 12, chunk 5: transcripts of the described plays. `npx tsx <this file> R12-005 …` plays some, without ids all. */
import { Stage, play, STOCK, n, bf, perms, seenBy, topSeen, offered } from '../runnerKit';
import { STEPS } from '@/game/types';
import { altCosts } from '../../../engine/altCosts';
import { autoPayment } from '../../../engine/manaSources';
import { withGrantedAbilities } from '../../../engine/statics';
import { predefinedTokenDef } from '../../../engine/tokens';
import { landsLeft } from '../../../engine/timing';
import { snapshotOf } from '../../../engine/live';
import { viewFor } from '@/game/view';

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
  for (const r of mine) if (!r.used && !r.yes) s.note(String(r.when) === '/[\\s\\S]/' ? 'runner: nothing was asked here' : `runner: an answer was ready for a question like ${r.when}, but no such question came up here`);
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


/** One answer for every question of what is going on, by the kind of the question: modes (a list per time asked), targets and cards by id or name in the order they are wanted (a list in the list: all of them for one question), a number, options by words, payments. */
const U = (s, seat, o = {}) => {
  const ms = [...(o.m ?? [])], ts = [...(o.t ?? [])], ns = [...(o.num ?? [])], ops = [...(o.opt ?? [])];
  const find = (ids, x, got) => ids.find((i) => !got.includes(i) && (i === x || s.label(i) === x || s.label(i).split(' // ').includes(x)));
  const take = (q, ids, max) => {
    if (Array.isArray(ts[0])) { const g = ts.shift(), got = []; for (const x of g) { const i = find(ids, x, got); if (i) got.push(i); else s.note(`runner: ${s.label(x)} is not among what is offered`); } return got; }
    const got = [];
    for (let k = 0; k < ts.length && got.length < max;) { const i = Array.isArray(ts[k]) ? null : find(ids, ts[k], got); if (i) { got.push(i); ts.splice(k, 1); } else k++; }
    if (!got.length) { s.note(`runner: none of the described cards or targets is offered here${ts.length ? ` (still waiting: ${ts.flat().map((x) => s.label(x)).join(', ')})` : ''}`); if (q.min > 0 && !s.trying) return ids.slice(0, q.min); }
    return got;
  };
  return [/[\s\S]/, (q) => {
    if (/(attack .*|block )with which creatures/i.test(q.text)) return [];
    switch (q.kind) {
      case 'may': return o.no ? !o.no.test(q.text) : true;
      case 'choose_modes': { const m = ms.shift(); if (!m) s.note('runner: no mode was described for this question'); return (m ?? [0]).map(String); }
      case 'choose_option': { if (q.options.length === 1) return 0; if (ops.length) { const k = q.options.findIndex((x) => ops[0].test(x)); if (k >= 0) { ops.shift(); return k; } s.note(`runner: no option fits ${ops[0]}`); } const m = ms.shift(); if (!m) s.note('runner: no option was described for this question, the first is taken'); return m?.[0] ?? 0; }
      case 'number': { const k = ns.shift(); if (k === undefined) s.note('runner: no number was described for this question'); return k ?? 0; }
      case 'pay': return o.pay === false ? false : Array.isArray(o.pay) ? { sources: s.sources(o.pay, q.seat ?? s.snap.pending.seat) } : q.mana ? payOrNot(s, q) : true;
      case 'order_items': { if (!o.order) { s.note('runner: no order was described here, as offered'); return q.items.map((i) => i.id); } const rank = (l) => { const k = o.order.findIndex((r) => r.test(l)); return k < 0 ? o.order.length : k; }; return [...q.items].sort((a, b) => rank(a.label) - rank(b.label)).map((i) => i.id); }
      case 'order_library': { if (o.down) return { top: [], away: q.cards }; const top = take(q, q.cards, 99); return { top, away: q.cards.filter((i) => !top.includes(i)) }; }
      case 'dig': { const top = take(q, q.cards, q.max ?? 1); return { top, away: q.cards.filter((i) => !top.includes(i)) }; }
      case 'divide': return o.div ? q.parts.map((p, i) => o.div(p.label, i)) : q.preset;
      case 'roll': return s.die ?? 1;
      default: return take(q, q.among ?? q.cards ?? [], q.max ?? 1);
    }
  }, seat, true];
};
/** Pays with sources that are there, or says no when there are none. */
const payOrNot = (s, q) => { const a = s.payFor(q); if (a === true) { s.note('runner: no sources on that side pay this, so the answer is no'); return false; } return a; };
const life = (s, seat, to) => s.setup({ type: 'life', seat, delta: to - s.t.players[seat].life });
/** On to the main phase (or this step) of another player's turn, that turn begun on the engine; what was drawn goes back when a library was described. */
const their = (s, turn, seat, step = 'main1', back = true, asks = []) => { const was = [...s.t.players[seat].zones.hand]; fromEnd(s, turn, seat, step, asks); if (back) undraw(s, was, seat); };
const energy = (s, k, seat = 0) => s.setup({ type: 'player_counter', seat, kind: 'energy', delta: k });
/** Only from a described library: the Forests the stage adds are cut off. */
const cut = (s, seat, k) => trimLib(s, seat, k);
const oneCard = (s, seat = 0) => zone(s, 'hand', seat);
/** Every line a judge needs of the whole table at once. */
const tab = (s) => { lives(s); boards(s); for (const p of s.t.players) lands(s, p.seat); zones(s, 'hand'); zones(s, 'graveyard'); zones(s, 'exile'); };
const chosen = (s, iid, key, value) => s.setup({ type: 'choose', seat: s.t.cards[iid].controller, iid, key, value: String(value) });
/** The hand a spell or ability is taken from, and the attempt at it with these targets: taken back when refused. */
const tryCast = (s, words, card, seat, pay, asks = [], how = {}, from) => { s.trying = true; const ok = attempt(s, words, () => cast(s, card, seat, pay, asks, how, from)); s.trying = false; return ok; };
const tryUse = (s, words, card, f, seat, pay, asks = [], more = {}) => { s.trying = true; const ok = attempt(s, words, () => use(s, card, f, seat, pay, asks, more)); s.trying = false; return ok; };
/** An ability by the words of its costs or effects that isn't a mana ability. */
const equip = (s, eq, seat, pay, target, more = []) => use(s, eq, kw('equip'), seat, pay, [U(s, seat, { t: [target, ...more] })]);
/** Answers first with this (to see whether the engine takes it), then, on the same question, with the right one. */
const tryNumber = (s, bad, good) => (q) => { if (q.kind === 'may') return true; const seat = s.snap.pending.seat, was = s.t; s.note(`runner: a try: the number ${bad}`); const ok = s.act({ kind: 'answer', seat, answer: bad }, `answers: ${bad}`); s.note(`runner: the engine ${ok ? 'took it' : 'did not take it'}`); s.t = was; s.lastStack = ''; return good; };
/** An Equipment with living weapon and its token, both on the battlefield before the play. */
const germ = (s, name) => { const iid = byHand(s, name); resAll(s, 'before the play: living weapon resolved'); return [iid, mineAll(s).find((i) => /Germ/.test(s.name(i)))]; };
/** Which payment the pay sheet proposes for this card with what is there now. */
const sheet = (s, iid, seat = 0, how = {}) => { const c = s.cost(iid, seat, how); const got = c ? autoPayment(view(s), s.behaviourOf, seat, c.parts, { pool: s.snap?.pool?.[String(seat)], tied: s.snap?.tied?.[String(seat)] }, { payFor: { kind: 'spell', iid } }) : null; s.note(`the pay sheet for ${s.name(iid)}: cost ${c?.lines.join(' ') ?? '?'}; ${got ? `it can be paid with ${got.map((g) => s.name(g.iid)).join(', ') || 'nothing more'}` : 'NO payment is found with what is there'}`); };
/** Top of the library for the card whose name this is, the bottom for any other, however it is asked. */
const topOrBottom = (s, re) => (q) => { if (q.kind === 'choose_option') { const up_ = re.test(q.text); return Math.max(0, q.options.findIndex((o) => (up_ ? /top/i : /bottom/i).test(o))); } if (q.kind === 'may') return re.test(q.text); const ids = q.cards ?? q.among ?? []; s.note(`runner: asked (${q.kind}) about ${ids.map((i) => s.label(i)).join(', ')}`); const top = ids.filter((i) => re.test(s.label(i))); return q.kind === 'order_library' ? { top, away: ids.filter((i) => !top.includes(i)) } : q.options ? 0 : top; };
const inHand = (s, name, seat = 0) => inz(s, name, 'hand', seat);
const L = (s, iid, asks = [], face) => { let ok; W(s, asks, () => { ok = s.act({ kind: 'play_land', seat: s.t.cards[iid].owner, iid, ...(face ? { face } : {}) }, `plays ${s.name(iid)}${face ? ', its other face' : ''}`); s.replies(); }); s.show('land played'); return ok; };
const AV = 'Insatiable Avarice', GH = 'Torrential Gearhulk', RD = 'Rise of the Deathbringer', DD = 'Daredevil, Fearless Fighter', MJ = 'Mjölnir, Hammer of Thor', GR = 'Graviton, Fundamental Force', VI = 'Vision, Synthezoid Avenger', EI = 'Eidolon of the Great Revel', OJ = 'Ojer Pakpatiq, Deepest Epoch', UH = 'Nyota Uhura, Communications', GA = 'You See a Guard Approach', RI = 'You Come to a River', IG = 'Infernal Grasp', LB = 'Lightning Bolt', T45 = 'T-45 Power Armor', CD = 'Consider the Prime Directive', TC = 'Theorix Charm', SSD = 'Slip Out the Back', AC = "Ni'Var Science Academy", STK = 'Stick, Fearless Mentor', JI = "Umezawa's Jitte", SH = 'Chrome Host Seedshark', GT = 'Geist of Saint Thalia', RE = "U.S.S. Reliant, From Hell's Heart", SG = 'Shambling Ghast', CK = 'The Caretaker', SV = 'Seven of Nine', PI = 'Phantasmal Image', TP = 'Creeping Tar Pit';
/** Two basic lands of each of the five types. */
const B10 = ['Plains', 'Plains', 'Island', 'Island', 'Swamp', 'Swamp', 'Mountain', 'Mountain', 'Forest', 'Forest'];
/** On the first question of these kinds first this answer (to see whether the engine takes it), then what the rule after it says. */
const tryAns = (s, words, kinds, bad, rule) => { let done = false; return [rule[0], (q) => {
  if (!done && kinds.includes(q.kind)) { done = true; const seat = s.snap.pending.seat, was = s.t; s.note(`runner: a try: ${words}`); const ok = s.act({ kind: 'answer', seat, answer: q.kind === 'choose_option' ? Number(bad[0]) : bad.map(String) }, `answers: ${bad.map((i) => (q.options ? q.options[Number(i)] : s.label(String(i)))).join(', ')}`); s.note(`runner: the engine ${ok ? 'took it' : 'did not take it'}`); s.t = was; s.lastStack = ''; if (ok) s.note('runner: the table is put back as it was before this try, and the play goes on from there'); }
  return rule[1](q); }, rule[2], rule[3]]; };
const tryMode = (s, words, bad, rule) => tryAns(s, words, ['choose_modes', 'choose_option'], bad, rule);
const tryTarget = (s, words, bad, rule) => tryAns(s, words, ['choose_objects'], bad, rule);
const station = (s, ship, by) => use(s, ship, kw('station'), 0, [], [U(s, 0, { t: [by] })]);
/** An activated ability that is no keyword and no mana ability. */
const plain = (a) => a.kind === 'activated' && !a.isManaAbility && !a.keyword;
const animate = (s, tp, pay) => { use(s, tp, says(/"becomes"/), 0, pay); s.show('land animated'); lands(s); stack_(s); res(s, "the land's ability resolved"); ch(s, tp); };
/** A number chosen in secret; first what the other phones hold about the answers so far. */
const secret = (s, seat, k) => [/number/i, (q) => { for (const p of s.t.players) if (p.seat !== seat) { const v = snapshotOf(viewFor(s.t, p.seat)); s.note(`what ${p.name}'s phone holds while ${nm(s, seat)} is asked: answers so far ${JSON.stringify(v?.pending?.answers ?? null)}; a question of their own: ${v?.private?.[String(p.seat)]?.question ? 'yes' : 'no'}; the numbers chosen, in any part of it: ${JSON.stringify(v ?? {}).match(/"(chose|secretNumbers|highest|lowest)":[^,}]*/g)?.join(' ') ?? 'none'}`); } return q.kind === 'may' ? true : k; }, seat, true];
/** The mode of the trigger of this permanent, whichever trigger is asked for first. */
const modeOf = (re, k, seat = 0) => [new RegExp(`for .*${re.source}.* trigger`), (q) => (q.kind === 'choose_modes' ? [String(k)] : k), seat];
/** Everything about permanents and hands after each item of the stack, one at a time. */
const steps_ = (s, asks = [], more = () => {}) => down1(s, 'stack item', asks, () => { lives(s); cntHands(s); more(); });
const OC = "Chandra's Incinerator", DT = 'Dissection Tools', IA = 'Ian the Reckless', SI = 'Sire of Seven Deaths', TA = 'Talrand, Sky Summoner', CU = 'Cursed Recording', PB = 'Pumpkin Bombs', RV = 'Roiling Vortex', AA = 'Amazing Acrobatics', ER = 'Elven Raft-Steerer', PT = 'Perfected Theory', KM = 'Kobayashi Maru Scenario', PH = 'Phenomenon Investigators', SX = 'Scavenged Brawler', CG = 'Cemetery Gatekeeper', BC = 'Basilisk Collar', DA = 'Darksteel Angel', VV = 'Voltaic Visionary', RF = 'Return the Favor', DS = 'Deflecting Swat', RO = 'Resurrection Orb', UX = 'The Unicomplex', RL = 'Red Elemental Blast', VH = 'Volcano Hellion', SD = 'School Daze', NW = "Night's Whisper";

play({
  'R12-005'() {
    const BA = 'Blasphemous Act', s = new S('R12-005', [{ battlefield: [VV, 'Lab Ox', ...n(5, 'Mountain')], library: [BA, ...n(8, 'Mountain')] }, { battlefield: ['Lab Bear', 'Lab Dragon'] }], T8);
    const vv = bf(s, VV), ba = libTop(s); use(s, vv, other, 0, []); s.show('Visionary activated'); res(s, "Visionary's ability resolved"); lives(s); zone(s, 'exile'); offered(s, ba); costs(s, ba); sheet(s, ba); cast(s, ba, 0, n(5, 'Mountain')); s.show('Act cast'); lands(s); stack_(s); topOf(s); res(s, "Visionary's trigger resolved"); ch(s, vv); stack_(s); res(s, 'Act resolved'); lives(s); boards(s); zones(s, 'graveyard'); zones(s, 'exile'); s.note(`runner: the Visionary card in the graveyard shows its face number ${s.t.cards[vv].faceIndex ?? 0}`);
  },
  'R12-010'() {
    const s = new S('R12-010', [{ battlefield: ['Ruby Medallion', ...n(7, 'Mountain')], hand: [EI, 'Char', CU] }, {}], T8);
    const ei = inHand(s, EI), ca = inHand(s, 'Char'), cu = inHand(s, CU); for (const i of [ei, ca, cu]) { costs(s, i); sheet(s, i); } cast(s, ei, 0, n(2, 'Mountain')); s.show('Eidolon cast'); lands(s); stack_(s); res(s, 'Eidolon resolved'); lives(s); cast(s, ca, 0, n(2, 'Mountain'), [U(s, 0, { t: ['p1'] })]); s.show('Char cast'); lands(s); stack_(s); steps_(s); costs(s, cu); cast(s, cu, 0, n(3, 'Mountain')); s.show('Recording cast'); lands(s); stack_(s); res(s, 'top of the stack resolved'); ch(s, cu); lives(s); stack_(s);
  },
  'R12-015'() {
    const s = new S('R12-015', [{ battlefield: [...n(3, 'Swamp'), ...n(7, 'Island')], hand: [AV, 'Brainstorm'], library: [...n(8, 'Island'), OJ, ...n(11, 'Island')] }, {}], T8);
    cut(s, 0, 20); const av = inHand(s, AV), br = inHand(s, 'Brainstorm'), oj = inz(s, OJ, 'library'), back = [U(s, 0, { t: [['Island', 'Island']] })]; costs(s, av); cast(s, av, 0, [...n(3, 'Swamp'), ...n(2, 'Island')], [U(s, 0, { m: [[0, 1]], t: ['p0'] })]); s.show('Avarice cast'); lands(s); topOf(s); res(s, 'Avarice resolved', [U(s, 0, { t: [oj] })]); lives(s); zone(s, 'hand'); zone(s, 'graveyard'); lib(s); cast(s, oj, 0, n(4, 'Island')); res(s, 'Ojer resolved'); ch(s, oj); cast(s, br, 0, ['Island']); s.show('Brainstorm cast'); lands(s); stack_(s); down1(s, 'stack item', back, () => cntHands(s)); zone(s, 'hand'); zone(s, 'graveyard'); zone(s, 'exile');
    goto_(s, 9, 'main1'); goto_(s, 10, 'upkeep'); stack_(s); topOf(s); cntHands(s); res(s, 'the rebound trigger resolved', [U(s, 0, {})]); s.show('Brainstorm cast from exile'); lands(s); stack_(s); down1(s, 'stack item', [U(s, 0, { t: [['Island', 'Island']] })], () => cntHands(s)); zone(s, 'graveyard'); zone(s, 'exile'); who(s);
  },
  'R12-020'() {
    const s = new S('R12-020', [{ battlefield: n(4, 'Mountain'), hand: [RF] }, { battlefield: ['Mountain'], command: [DD], hand: [LB, DS] }, { battlefield: n(2, 'Mountain'), command: [IA], hand: [DS] }], T8);
    cmd(s, 1); const rf = inHand(s, RF), ds = inHand(s, DS, 1), dc = inHand(s, DS, 2); their(s, 9, 1); cast(s, LB, 1, ['Mountain'], [U(s, 1, { t: ['p0'] })]); s.show('Bolt cast'); cast(s, rf, 0, n(4, 'Mountain'), [U(s, 0, { m: [[0, 1]], t: [[LB], [LB]] })]); s.show('Favor cast'); lands(s); stack_(s); topOf(s); costs(s, ds, 1); cast(s, ds, 1, [], [U(s, 1, { t: [RF] })], otherWay(s, ds, 1)); s.show("Opp's Swat cast"); stack_(s); topOf(s);
    prio(s, 2); costs(s, dc, 2); sheet(s, dc, 2); tryCast(s, "Cara's Swat without paying its mana cost", dc, 2, [], [U(s, 2, { t: [RF] })], { alt: 'other', altCost: '{0}' }); tryCast(s, "Cara's Swat for its mana cost with the two Mountains", dc, 2, n(2, 'Mountain'), [U(s, 2, { t: [RF] })]); res(s, "Opp's Swat resolved", [U(s, 1, { t: [[DS], [DS]] })]); stack_(s); topOf(s); zones(s, 'graveyard'); res(s, 'Favor resolved', [U(s, undefined, {})]); stack_(s); topOf(s); zones(s, 'graveyard'); resAll(s, 'the rest resolved'); lives(s); zones(s, 'graveyard');
  },
  'R12-025'() {
    const s = new S('R12-025', [{ battlefield: n(2, 'Mountain'), command: [DD], hand: [CG, DS], graveyard: [LB] }, { battlefield: ['Mountain'], hand: [LB] }], T8);
    cmd(s); const cg = inHand(s, CG), ds = inHand(s, DS), old = inz(s, LB, 'graveyard'); cast(s, cg, 0, n(2, 'Mountain')); stack_(s); res(s, 'Gatekeeper resolved'); stack_(s); topOf(s); lives(s); res(s, "the Gatekeeper's trigger resolved", [U(s, 0, { t: [old] })]); zone(s, 'exile'); cast(s, LB, 1, ['Mountain'], [U(s, 1, { t: ['p0'] })]); s.show('Bolt cast'); stack_(s); res(s, "the Gatekeeper's trigger resolved"); lives(s); stack_(s); costs(s, ds); cast(s, ds, 0, [], [U(s, 0, { t: [LB] })], otherWay(s, ds)); s.show('Swat cast'); lands(s); stack_(s);
    res(s, "the Gatekeeper's trigger resolved", [U(s, 0, { t: ['p1'] })]); lives(s); stack_(s); topOf(s); res(s, "Daredevil's trigger resolved"); lives(s); stack_(s); res(s, 'Swat resolved', [U(s, 0, { t: ['p1'] })]); stack_(s); topOf(s); res(s, 'Bolt resolved'); lives(s); stack_(s); zones(s, 'graveyard');
  },
  'R12-030'() {
    const s = new S('R12-030', [{ battlefield: [GR, 'Lab Ox', ...n(2, 'Island'), 'Swamp'], hand: [NW, 'Brainstorm'], library: n(12, 'Island') }, { battlefield: ['Lab Bear'] }], T8);
    const ox = bf(s, 'Lab Ox'), be = bf(s, 'Lab Bear', 1), br = inHand(s, 'Brainstorm'); fromEnd(s, 8, 0, 'draw'); cntHands(s); stack_(s); next(s, 'main1'); cast(s, NW, 0, ['Swamp', 'Island']); s.show('Whisper cast'); stack_(s); res(s, 'Whisper resolved', [U(s, 0, { m: [[0]], t: [ox] })]); lives(s); cntHands(s); stack_(s); topOf(s); res(s, "Graviton's trigger resolved"); ch(s, ox); stack_(s); att(s, [ox]); tryBlk(s, 'Lab Bear blocks Lab Ox', [[be, ox]]); blk(s); dmg(s);
    goto_(s, 9, 'upkeep'); lands(s, 1); ch(s, be); lands(s); cast(s, br, 0, ['Island']); s.show('Brainstorm cast'); res(s, 'Brainstorm resolved', [U(s, 0, { m: [[1]], t: [['Island', 'Island'], be] })]); cntHands(s); stack_(s); topOf(s); res(s, "Graviton's trigger resolved"); ch(s, be); stack_(s); goto_(s, 9, 'main1'); next(s, 'beginning_of_combat'); tryAtt(s, 'Lab Bear attacks You', [[be, 0]]);
  },
  'R12-035'() {
    const s = new S('R12-035', [{ battlefield: n(5, 'Mountain'), hand: [VH], library: n(12, 'Mountain') }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Mountain'], hand: [LB] }], T8);
    const vh = inHand(s, VH), dr = bf(s, 'Lab Dragon', 1); life(s, 0, 9); cast(s, vh, 0, n(4, 'Mountain')); s.show('Hellion cast'); res(s, 'Hellion resolved', [U(s, 0, { t: [dr] })]); stack_(s); topOf(s); lives(s); res(s, "the Hellion's trigger resolved", [U(s, 0, { num: [5] })]); lives(s); ch(s, dr); zones(s, 'graveyard'); goto_(s, 9, 'main1'); goto_(s, 10, 'main1'); goto_(s, 11, 'upkeep'); stack_(s); topOf(s); lives(s); lands(s); cast(s, LB, 2, ['Mountain'], [U(s, 2, { t: ['p0'] })]); s.show('Bolt cast'); res(s, 'Bolt resolved'); lives(s); stack_(s); res(s, 'the echo trigger resolved', [U(s, 0, { pay: ['Mountain'] })]); ch(s, vh); lands(s); lives(s);
    goto_(s, 12, 'main1'); goto_(s, 13, 'main1'); goto_(s, 14, 'upkeep'); stack_(s); ch(s, vh); lives(s); who(s);
  },
  'R12-040'() {
    const s = new S('R12-040', [{ battlefield: [GR, ...n(6, 'Island')], hand: [KM, UH], library: n(20, 'Island') }, { battlefield: ['Lab Ox', 'Mountain'], hand: [LB] }], T8);
    const km = inHand(s, KM), uh = inHand(s, UH), ox = bf(s, 'Lab Ox', 1); cast(s, km, 0, n(3, 'Island')); res(s, 'Scenario resolved'); cast(s, uh, 0, n(3, 'Island')); res(s, 'Uhura resolved', [U(s, 0, { num: [1] })]); memo(s, uh); stack_(s); goto_(s, 9, 'main1'); goto_(s, 10, 'upkeep', [U(s, 0, { m: [[1]] })]); stack_(s); topOf(s); cntHands(s); cast(s, LB, 1, ['Mountain'], [U(s, 1, { t: [uh] })]); s.show('Bolt cast'); stack_(s); res(s, "Uhura's trigger resolved", [U(s, 0, { m: [[1]], t: [ox] })]); cntHands(s); stack_(s); res(s, 'Bolt resolved'); ch(s, uh); stack_(s); res(s, "the Scenario's trigger resolved", [U(s, 0, { m: [[1]], t: [ox] })]); cntHands(s); stack_(s); topOf(s); ch(s, ox); res(s, "Graviton's trigger resolved"); ch(s, ox); stack_(s);
    next(s, 'draw'); cntHands(s); stack_(s); next(s, 'main1'); goto_(s, 11, 'main1'); ch(s, ox); goto_(s, 12, 'upkeep', [tryMode(s, 'Sensors a second time', [1], U(s, 0, { m: [[2]] }))]); stack_(s); topOf(s); res(s, "the Scenario's trigger resolved"); boards(s);
  },
  'R12-045'() {
    const SP = "Sorrow's Path", s = new S('R12-045', [{ battlefield: ['Lab Ox', SP, 'Mountain', CU], command: [DD], hand: [LB], library: n(8, 'Mountain') }, { battlefield: ['Lab Dragon', 'Lab Elf'] }], T8);
    const dd = cmd(s), ox = bf(s, 'Lab Ox'), sp = bf(s, SP), cu = bf(s, CU), dr = bf(s, 'Lab Dragon', 1), el = bf(s, 'Lab Elf', 1), mo = libTop(s); counters(s, cu, 'time', 6); next(s, 'beginning_of_combat'); att(s, [dd, ox]); stack_(s); res(s, "Daredevil's attack trigger resolved"); lives(s); zone(s, 'exile'); stack_(s); blk(s, [[dr, dd], [el, ox]]); use(s, sp, other, 0, [], [U(s, 0, { t: [[dr, el], 'p1'] })]); s.show('Path activated'); ch(s, sp); stack_(s); down1(s, 'stack item', [U(s, 0, { t: ['p1'] })], () => { lives(s); look(s, dd, ox, dr, el); combat(s); });
    who(s); cast(s, LB, 0, ['Mountain'], [U(s, 0, { t: ['p1'] })]); s.show('Bolt cast'); stack_(s); down1(s, 'stack item', [U(s, 0, { t: ['p1'] })], () => { lives(s); ch(s, cu); }); who(s); dmg(s, [U(s, undefined, {})]); look(s, dd, ox, dr, el); zones(s, 'graveyard'); zone(s, 'command'); next(s, 'main2'); drops(s); play_(s, mo, 'plays the exiled Mountain'); lands(s); drops(s); lives(s); people(s);
  },
  'R12-050'() {
    const s = new S('R12-050', [{ battlefield: [CU, ...n(7, 'Mountain')], command: [DD], hand: [MJ, 'Rolling Earthquake'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Elf'] }], T8);
    const dd = cmd(s), cu = bf(s, CU), mj = inHand(s, MJ), re = inHand(s, 'Rolling Earthquake'), dr = bf(s, 'Lab Dragon', 1), el = bf(s, 'Lab Elf', 2); cast(s, mj, 0, n(4, 'Mountain')); res(s, 'Mjölnir resolved', [U(s, 0, { t: [dr] })]); res(s, "Mjölnir's trigger resolved"); ch(s, dr); equip(s, mj, 0, ['Mountain'], dd); res(s, 'equip resolved'); look(s, mj, dd); use(s, cu, other, 0, []); res(s, "the Recording's ability resolved"); ch(s, cu); cast(s, re, 0, n(2, 'Mountain'), [U(s, 0, { num: [1], order: [/copy/i, /time counter/i] })], { x: 1 }); s.show('Earthquake cast'); lands(s); stack_(s);
    const daredevil = [U(s, 0, { t: ['p1', 'p2'] })]; down1(s, 'stack item', daredevil, () => { lives(s); look(s, cu, dd, dr, el); topOf(s); }); boards(s); zones(s, 'graveyard'); lives(s);
  },
  'R12-055'() {
    const GM = 'Glasspool Mimic', RC = 'Retreat to Coralhelm', s = new S('R12-055', [{ battlefield: [RC, ER, ...n(3, 'Island')], hand: [GM + ' // Glasspool Shore', 'Island'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Dragon'] }], T8);
    const er = bf(s, ER), gm = inHand(s, GM), is = inHand(s, 'Island'), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 2), dr = bf(s, 'Lab Dragon', 3); cast(s, gm, 0, n(3, 'Island')); s.show('Mimic cast'); lands(s); res(s, 'Mimic resolved', [tryTarget(s, "Dani's Lab Dragon as what to copy", [dr], U(s, 0, { t: [er] }))]); ch(s, gm); ch(s, er); stack_(s);
    const aim = (re, id) => [re, these(s, id), 0, true];
    L(s, is, [aim(/target for Retreat to Coralhelm/, dr), aim(/target for Glasspool Mimic/, be), aim(/target for Elven Raft-Steerer/, ox), U(s, 0, { m: [[0], [0], [0]] })]); stack_(s); s.note(`runner: the triggers aim at: ${s.snap.stack.items.map((i) => `${i.source.iid === gm ? 'Mimic' : i.source.iid === er ? 'original Raft-Steerer' : i.source.name} → ${Object.values(i.targets ?? {}).flat().map((x) => s.label(x.iid)).join(', ')}`).join('; ')}`); down1(s, 'stack item', [U(s, 0, { no: /— untap/ })], () => look(s, ox, be, dr)); next(s, 'beginning_of_combat'); tryAtt(s, 'the Mimic attacks too', [[er, 3], [gm, 3]]); att(s, [er], 3); tryBlk(s, 'the tapped Lab Dragon blocks', [[dr, er]]); blk(s); dmg(s);
  },
  'R12-060'() {
    const TE = 'Terminate', UM = 'Untimely Malfunction', s = new S('R12-060', [{ battlefield: ['Lab Dragon', RO] }, { battlefield: [RV, 'Mountain'] }, { battlefield: ['Swamp', 'Mountain'], hand: [TE] }, { battlefield: n(2, 'Mountain'), hand: [UM] }], T8);
    const dr = bf(s, 'Lab Dragon'), ro = bf(s, RO), rv = bf(s, RV, 1); wear(s, ro, dr); fromEnd(s, 8, 0, 'upkeep'); stack_(s); res(s, "the Vortex's trigger resolved"); lives(s); ch(s, dr); att(s, [dr]); blk(s); use(s, rv, other, 1, ['Mountain']); s.show('Vortex activated'); res(s, "the Vortex's ability resolved"); dmg(s); next(s, 'main2'); cast(s, TE, 2, ['Swamp', 'Mountain'], [U(s, 2, { t: [dr] })]); s.show('Terminate cast'); stack_(s); res(s, 'Terminate resolved'); zone(s, 'graveyard'); stack_(s); lives(s); cast(s, UM, 3, n(2, 'Mountain'), [U(s, 3, { m: [[0]], t: [ro] })]); s.show('Malfunction cast'); stack_(s); res(s, 'Malfunction resolved'); zone(s, 'graveyard'); lives(s); res(s, "the Orb's trigger resolved"); zone(s, 'graveyard'); stack_(s);
    next(s, 'end'); stack_(s); zone(s, 'graveyard'); res(s, 'the delayed trigger resolved'); look(s, dr, ro); zone(s, 'graveyard'); lives(s); goto_(s, 9, 'upkeep'); stack_(s); res(s, "the Vortex's trigger resolved"); lives(s);
  },
  'R12-065'() {
    const s = new S('R12-065', [{ battlefield: [PB, 'Lab Ox', ...n(5, 'Mountain')], hand: n(2, 'Mountain'), library: [T45, ...n(12, 'Mountain')] }, { hand: n(4, 'Island'), library: n(12, 'Island') }], T8);
    const pb = bf(s, PB), ox = bf(s, 'Lab Ox'), t45 = libTop(s); use(s, pb, other, 0, [], [U(s, 0, { t: ['p1', 'Mountain', 'Mountain'] })]); s.show('Bombs activated'); zone(s, 'graveyard'); res(s, "the Bombs' ability resolved"); lives(s); zone(s, 'hand'); ch(s, pb); cast(s, t45, 0, n(2, 'Mountain')); res(s, 'Armor resolved'); stack_(s); res(s, "the Armor's enters trigger resolved"); people(s); equip(s, t45, 0, n(3, 'Mountain'), ox); res(s, 'equip resolved'); ch(s, ox); att(s, [ox]); blk(s); dmg(s);
    goto_(s, 9, 'main1'); ch(s, pb); zone(s, 'hand', 1); use(s, pb, other, 1, [], [U(s, 1, { t: ['p0', 'Island', 'Island'] })]); s.show('Bombs activated by Opp'); res(s, "the Bombs' ability resolved"); lives(s); ch(s, pb); cntHands(s); goto_(s, 10, 'upkeep'); ch(s, pb); ch(s, ox); lands(s); stack_(s); res(s, "the Armor's upkeep trigger resolved", [U(s, 0, { opt: [/trample/i] })]); ch(s, ox); people(s);
  },
  'R12-070'() {
    const s = new S('R12-070', [{ battlefield: n(3, 'Island'), hand: [UH], library: n(12, 'Island') }, { battlefield: [...n(2, 'Island'), ...n(2, 'Swamp')], hand: [PH], library: n(12, 'Island') }], T8);
    const uh = inHand(s, UH), ph = inHand(s, PH, 1), pay = [...n(2, 'Island'), ...n(2, 'Swamp')]; cast(s, uh, 0, n(3, 'Island')); res(s, 'Uhura resolved', [U(s, 0, { num: [4] })]); memo(s, uh); stack_(s); goto_(s, 9, 'main1'); cntHands(s); cast(s, ph, 1, pay); s.show('Investigators cast'); stack_(s); res(s, "Uhura's trigger resolved"); cntHands(s); stack_(s); res(s, 'Investigators resolved', [U(s, 1, { opt: [/Doubt/] })]); ch(s, ph); stack_(s); goto_(s, 9, 'end'); stack_(s); cntHands(s); res(s, 'the Doubt trigger resolved', [U(s, 1, { t: [ph] })]); boards(s); zone(s, 'hand', 1); cntHands(s);
    goto_(s, 10, 'main1'); goto_(s, 11, 'main1'); cntHands(s); cast(s, ph, 1, pay); s.show('Investigators cast again'); stack_(s); res(s, "Uhura's trigger resolved"); cntHands(s); res(s, 'Investigators resolved', [U(s, 1, { opt: [/Believe/] })]); ch(s, ph); goto_(s, 11, 'end'); stack_(s); who(s); goto_(s, 12, 'upkeep'); boards(s); cntHands(s);
  },
  'R12-075'() {
    const DL = 'Drown in the Loch', s = new S('R12-075', [{ battlefield: [...n(3, 'Island'), ...n(3, 'Swamp')], hand: [PH, NW], graveyard: n(3, 'Swamp'), library: n(12, 'Island') }, { battlefield: ['Island', 'Swamp'], hand: [DL] }], T8);
    const ph = inHand(s, PH), aimAt = (m, id) => [/[\s\S]/, (q) => (q.kind === 'choose_modes' ? [String(m)] : q.kind === 'choose_objects' ? [id()] : q.kind === 'may'), 1, true], pay = ['Island', 'Swamp']; cast(s, ph, 0, [...n(3, 'Island'), 'Swamp']); s.show('Investigators cast'); tryCast(s, 'Drown in its first mode on the Investigators', DL, 1, pay, [aimAt(0, () => s.snap.stack.items.find((i) => i.source.name === PH)?.id)]); res(s, 'Investigators resolved', [U(s, 0, { opt: [/Believe/] })]); ch(s, ph); cast(s, NW, 0, n(2, 'Swamp')); s.show('Whisper cast'); zone(s, 'graveyard'); tryCast(s, 'Drown in its second mode on the Investigators with the Whisper on the stack', DL, 1, pay, [aimAt(1, () => ph)]);
    res(s, 'Whisper resolved'); lives(s); cntHands(s); zones(s, 'graveyard'); cast(s, DL, 1, pay, [U(s, 1, { m: [[1]], t: [ph] })]); s.show('Drown cast'); lands(s, 1); stack_(s); res(s, 'Drown resolved'); zones(s, 'graveyard'); stack_(s); topOf(s); res(s, 'the Believe trigger resolved'); boards(s); stack_(s);
  },
  'R12-080'() {
    const s = new S('R12-080', [{ battlefield: n(7, 'Mountain'), command: [DD], hand: ['Furnace of Rath', 'Char'] }, {}], T8);
    cmd(s); cast(s, 'Furnace of Rath', 0, n(4, 'Mountain')); res(s, 'Furnace resolved'); cast(s, 'Char', 0, n(3, 'Mountain'), [U(s, 0, { t: ['p1'] })]); s.show('Char cast'); lands(s); res(s, 'Char resolved', [U(s, 0, { t: ['p1'] })]); lives(s); stack_(s); topOf(s); res(s, "Daredevil's trigger resolved"); lives(s); stack_(s); people(s);
  },
  'R12-085'() {
    const TS = "Tyrant's Scorn", s = new S('R12-085', [{ battlefield: [...n(5, 'Island'), ...n(5, 'Swamp')], hand: [PH, GH], graveyard: [TS], library: n(12, 'Island') }, {}, { battlefield: [GR] }], T8);
    const ph = inHand(s, PH), gh = inHand(s, GH), ts = inz(s, TS, 'graveyard'), gr = bf(s, GR, 2); cast(s, ph, 0, ['Island', ...n(3, 'Swamp')]); res(s, 'Investigators resolved', [U(s, 0, { opt: [/Doubt/] })]); ch(s, ph); cast(s, gh, 0, [...n(4, 'Island'), ...n(2, 'Swamp')]); lands(s); res(s, 'Gearhulk resolved', [U(s, 0, { t: [ts] })]); stack_(s); topOf(s); res(s, "Gearhulk's trigger resolved", [U(s, 0, { m: [[0]], t: [gr] })]); s.show('Scorn cast'); stack_(s); topOf(s); lands(s); res(s, 'Scorn resolved'); zones(s, 'graveyard'); zones(s, 'exile'); boards(s); next(s, 'end'); stack_(s); cntHands(s); res(s, 'the Doubt trigger resolved', [U(s, 0, { t: [gh] })]); zone(s, 'hand'); cntHands(s); boards(s);
    goto_(s, 9, 'main1'); goto_(s, 10, 'main1'); goto_(s, 11, 'main1'); cast(s, gh, 0, [...n(5, 'Island'), 'Swamp']); s.show('Gearhulk cast again'); lands(s); res(s, 'Gearhulk resolved', [U(s, 0, {})]); stack_(s); ch(s, gh); zone(s, 'graveyard'); zone(s, 'exile'); who(s);
  },
  'R12-090'() {
    const s = new S('R12-090', [{ battlefield: [PH, ...n(2, 'Island')], hand: ['Undercity Sewers', PI], library: ['Counterspell', ...n(8, 'Island')] }, { battlefield: ['Mountain'], hand: [LB] }], T8);
    const ph = bf(s, PH), us = inHand(s, 'Undercity Sewers'), pi = inHand(s, PI), top = libTop(s); chosen(s, ph, 'option', 'Believe'); ch(s, ph); L(s, us); ch(s, us); stack_(s); res(s, 'surveil resolved', [[/surveil/i, (q) => { seenBy(s, top, 0); seenBy(s, top, 1); return { top: [top], away: [] }; }, 0]]); lib(s, 0, 2); cast(s, pi, 0, n(2, 'Island')); res(s, 'Image resolved', [U(s, 0, { t: [ph], opt: [/Doubt/] })]); ch(s, pi); ch(s, ph); stack_(s); next(s, 'end'); stack_(s); topOf(s); cast(s, LB, 1, ['Mountain'], [U(s, 1, { t: [pi] })]); s.show('Bolt cast'); stack_(s); res(s, "the Image's sacrifice trigger resolved"); zone(s, 'graveyard'); stack_(s); topOf(s); res(s, 'the Believe trigger resolved'); boards(s); stack_(s); res(s, 'Bolt resolved'); lives(s); zones(s, 'graveyard'); stack_(s); cntHands(s);
    res(s, 'the Doubt trigger resolved', [tryTarget(s, 'Undercity Sewers as the permanent returned', [us], U(s, 0, { t: [ph] }))]); boards(s); zone(s, 'hand'); stack_(s);
  },
  'R12-095'() {
    const SC = 'Scotty, Miracle Worker', s = new S('R12-095', [{ battlefield: [SC, 'Lab Bear', ...n(4, 'Island')], hand: [RI] }, { battlefield: ['Lab Ox'] }], T8);
    const sc = bf(s, SC), be = bf(s, 'Lab Bear'), ri = inHand(s, RI), ox = bf(s, 'Lab Ox', 1); cast(s, ri, 0, n(2, 'Island'), [U(s, 0, { m: [[1]], t: [sc] })]); res(s, 'River resolved'); ch(s, sc); zone(s, 'graveyard'); costs(s, ri); const how = otherWay(s, ri); costs(s, ri, 0, how); s.note('runner: the engine takes the only creature it finds for that cost without a question, so for the try with Scotty Lab Bear is away by set-up; it is put back with the table');
    s.trying = true; attempt(s, 'the River from the graveyard with Scotty as the creature returned', () => { s.setup({ type: 'move', seat: 0, iids: [be], to: 'exile' }); return cast(s, ri, 0, n(2, 'Island'), [U(s, 0, { m: [[1]], t: [sc, sc] })], how, 'graveyard'); }); s.trying = false; cntHands(s);
    cast(s, ri, 0, n(2, 'Island'), [U(s, 0, { m: [[1]], t: [sc] })], how, 'graveyard'); s.show('River cast from the graveyard'); lands(s); zone(s, 'hand'); zone(s, 'graveyard'); stack_(s); topOf(s); res(s, 'River resolved'); ch(s, sc); zone(s, 'exile'); zone(s, 'graveyard'); att(s, [sc]); tryBlk(s, 'Lab Ox blocks Scotty', [[ox, sc]]); blk(s); dmg(s); next(s, 'end'); ch(s, sc); goto_(s, 9, 'upkeep'); ch(s, sc);
  },
  'R12-100'() {
    const WE = 'Wurmcoil Engine', s = new S('R12-100', [{ battlefield: ['Lab Ox', 'Shadowspear', ...n(7, 'Mountain')], hand: [DT], library: [WE, ...n(8, 'Mountain')] }, { battlefield: ['Lab Dragon'] }], T8);
    const ox = bf(s, 'Lab Ox'), ss = bf(s, 'Shadowspear'), dt = inHand(s, DT), we = libTop(s), dr = bf(s, 'Lab Dragon', 1); cast(s, dt, 0, n(5, 'Mountain')); res(s, 'Tools resolved'); res(s, "Tools' trigger resolved", [U(s, 0, { t: [we] })]); downs(s); ch(s, dt); zone(s, 'graveyard'); stack_(s); equip(s, ss, 0, n(2, 'Mountain'), ox); res(s, "Shadowspear's equip resolved"); ch(s, ox); equip(s, dt, 0, [], ox, [we]); s.show("Tools' equip activated"); zone(s, 'graveyard'); stack_(s); lands(s); res(s, "Tools' equip resolved"); ch(s, ox); boards(s); att(s, [ox]); blk(s, [[dr, ox]]); dmg(s, [U(s, 0, { div: (l) => (/Dragon/.test(l) ? 1 : 5) })]); look(s, ox, dr); zones(s, 'graveyard');
  },
  'R12-105'() {
    const s = new S('R12-105', [{ battlefield: n(6, 'Island'), hand: [GH], graveyard: [PT] }, { battlefield: ['Lab Ox', 'Island'], hand: [PT] }], T8);
    const gh = inHand(s, GH), my = inz(s, PT, 'graveyard'), ox = bf(s, 'Lab Ox', 1), op = inHand(s, PT, 1); counters(s, ox, '+1/+1', 2, 1); their(s, 9, 1); ch(s, ox); att(s, [ox], 0); cast(s, gh, 0, n(6, 'Island')); s.show('Gearhulk cast'); lands(s); res(s, 'Gearhulk resolved', [U(s, 0, { t: [my] })]); stack_(s); topOf(s); res(s, "Gearhulk's trigger resolved", [U(s, 0, { m: [[0]], t: [ox] })]); s.show('your Theory cast'); lands(s); stack_(s); topOf(s); res(s, 'your Theory resolved'); ch(s, ox); zone(s, 'exile'); zone(s, 'graveyard'); blk(s, [[gh, ox]]); cast(s, op, 1, ['Island'], [U(s, 1, { m: [[1]], t: [ox] })]); s.show("Opp's Theory cast"); res(s, "Opp's Theory resolved"); ch(s, ox); ch(s, gh); dmg(s); look(s, ox, gh); zones(s, 'graveyard'); next(s, 'end'); ch(s, ox); goto_(s, 10, 'upkeep'); ch(s, ox);
  },
  'R12-110'() {
    const EF = 'Elektra, Femme Fatale', s = new S('R12-110', [{ battlefield: [BC, ...n(10, 'Mountain')], hand: [VH, EF], library: n(12, 'Mountain') }, { battlefield: ['Lab Ox', 'Lab Dragon'] }, { battlefield: ['Lab Ox'] }], T8);
    const bc = bf(s, BC), vh = inHand(s, VH), ef = inHand(s, EF), o1 = bf(s, 'Lab Ox', 1), o2 = bf(s, 'Lab Ox', 2), dr = bf(s, 'Lab Dragon', 1); life(s, 0, 8); cast(s, vh, 0, n(4, 'Mountain')); res(s, 'Hellion resolved', [U(s, 0, { t: [o1] })]); stack_(s); topOf(s); res(s, "the Hellion's trigger resolved", [U(s, 0, { num: [3] })]); lives(s); ch(s, o1); equip(s, bc, 0, n(2, 'Mountain'), vh); res(s, 'equip resolved'); ch(s, vh); cast(s, ef, 0, n(4, 'Mountain')); lands(s); res(s, 'Elektra resolved'); stack_(s); topOf(s); res(s, "Elektra's trigger resolved", [U(s, 0, { t: [o2] })]); lives(s); stack_(s); topOf(s); down1(s, 'stack item'); lives(s); zones(s, 'graveyard');
    goto_(s, 9, 'main1'); goto_(s, 10, 'main1'); goto_(s, 11, 'upkeep'); stack_(s); topOf(s); lives(s); res(s, 'the echo trigger resolved', [U(s, 0, { pay: n(3, 'Mountain') })]); ch(s, vh); lands(s); lives(s); next(s, 'main1'); att(s, [vh]); blk(s, [[dr, vh]]); dmg(s); look(s, vh, dr, bc); boards(s); zones(s, 'graveyard');
  },
  'R12-115'() {
    const HC = 'Silent Hallcreeper', s = new S('R12-115', [{ battlefield: [ER, HC, ...n(2, 'Island')], hand: [RI, 'Island'], library: n(12, 'Island') }, { battlefield: ['Lab Ox'] }], T8);
    const er = bf(s, ER), hc = bf(s, HC), is = inHand(s, 'Island'), ox = bf(s, 'Lab Ox', 1); cast(s, RI, 0, n(2, 'Island'), [U(s, 0, { m: [[1]], t: [hc] })]); res(s, 'River resolved'); ch(s, hc); att(s, [hc]); blk(s); dmg(s, [U(s, 0, { m: [[2]], t: [er] })]); stack_(s); topOf(s); res(s, "the Hallcreeper's trigger resolved", [U(s, 0, { t: [er] })]); ch(s, hc); next(s, 'main2');
    L(s, is, [[/target for/i, (q) => { const among = q.among ?? []; return these(s, among.includes(ox) ? ox : hc)(q); }, 0, true], U(s, 0, { m: [[0], [1]] })]); stack_(s); s.note(`runner: the triggers aim at: ${s.snap.stack.items.map((i) => `${i.source.iid === hc ? 'the former Hallcreeper' : 'the original Raft-Steerer'} → ${Object.values(i.targets ?? {}).flat().map((x) => s.label(x.iid)).join(', ')}`).join('; ')}`); down1(s, 'stack item', [], () => look(s, hc, er, ox)); goto_(s, 9, 'main1'); goto_(s, 10, 'main1'); look(s, hc, er, ox); att(s, [hc]); blk(s, [[ox, hc]]); dmg(s); look(s, hc, ox); stack_(s); zones(s, 'graveyard');
  },
  'R12-120'() {
    const s = new S('R12-120', [{ battlefield: [IA, ...n(8, 'Mountain')], hand: [MJ, 'Acidic Soil'] }, { battlefield: ['Lab Ox', ...n(5, 'Forest')] }], T8);
    const ia = bf(s, IA), mj = inHand(s, MJ), ox = bf(s, 'Lab Ox', 1); cast(s, mj, 0, n(4, 'Mountain')); res(s, 'Mjölnir resolved', [U(s, 0, { t: [ox] })]); res(s, "Mjölnir's trigger resolved"); ch(s, ox); equip(s, mj, 0, ['Mountain'], ia); res(s, 'equip resolved'); look(s, mj, ia); att(s, [ia], 1, [U(s, 0, { t: ['p1'] })]); stack_(s); topOf(s); res(s, "Ian's trigger resolved", [U(s, 0, { t: ['p1'] })]); lives(s); blk(s); dmg(s); next(s, 'main2'); lands(s); lands(s, 1); cast(s, 'Acidic Soil', 0, n(3, 'Mountain')); s.show('Soil cast'); lands(s); res(s, 'Soil resolved'); lives(s);
  },
  'R12-125'() {
    const s = new S('R12-125', [{ battlefield: [STK, ...n(8, 'Mountain')], hand: [T45, 'Char'], library: n(12, 'Mountain') }, { battlefield: ['Lab Ox', 'Lab Bear'] }], T8);
    const st = bf(s, STK), t45 = inHand(s, T45), mo = libTop(s), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1); cast(s, t45, 0, n(2, 'Mountain')); res(s, 'Armor resolved'); res(s, "the Armor's enters trigger resolved"); people(s); equip(s, t45, 0, n(3, 'Mountain'), st); res(s, 'equip resolved'); ch(s, st); att(s, [st]); blk(s, [[ox, st]]); dmg(s); look(s, st, ox); next(s, 'main2'); look(s, st, ox); cast(s, 'Char', 0, n(3, 'Mountain'), [U(s, 0, { t: ['p1'] })]); s.show('Char cast'); res(s, 'Char resolved'); lives(s); stack_(s); topOf(s); res(s, "Stick's trigger resolved"); zone(s, 'exile'); s.note(`runner: the exiled card is face ${s.t.cards[mo].faceDown ? 'down' : 'up'}`); offered(s, mo);
    goto_(s, 9, 'main1'); goto_(s, 10, 'upkeep'); ch(s, st); lands(s); stack_(s); res(s, "the Armor's upkeep trigger resolved", [U(s, 0, { opt: [/trample/i] })]); ch(s, st); people(s); next(s, 'main1'); offered(s, mo); drops(s); play_(s, mo, 'plays the exiled Mountain'); lands(s); drops(s); att(s, [st]); blk(s, [[be, st]]); dmg(s, [U(s, 0, { div: (l) => (/Bear/.test(l) ? 2 : 3) })]); look(s, st, be); zones(s, 'graveyard'); next(s, 'main2'); lives(s); ch(s, st);
  },
  'R12-130'() {
    const s = new S('R12-130', [{ battlefield: [RE, ...n(2, 'Island'), 'Swamp'], hand: [AC, ER], library: [GR, ...n(8, 'Island')] }, { battlefield: ['Lab Ox', 'Mountain'], hand: [LB] }], T8);
    const re = bf(s, RE), ac = inHand(s, AC), er = inHand(s, ER), gr = libTop(s), ox = bf(s, 'Lab Ox', 1); counters(s, re, 'charge', 7); ch(s, re); L(s, ac, [U(s, 0, { m: [[1]] })]); ch(s, ac); stack_(s); topOf(s); res(s, "the Academy's trigger resolved", [U(s, 0, { down: true })]); zone(s, 'graveyard'); cast(s, er, 0, [...n(2, 'Island'), 'Swamp']); lands(s); res(s, 'Raft-Steerer resolved'); ch(s, er); station(s, re, er); s.show('station activated'); ch(s, er); res(s, 'station resolved'); ch(s, re); att(s, [re]); tryBlk(s, 'Lab Ox blocks the Reliant', [[ox, re]]); blk(s); dmg(s, [U(s, 0, { t: [gr] })]); stack_(s); topOf(s); res(s, "Reliant's trigger resolved"); ch(s, gr); cast(s, LB, 1, ['Mountain'], [U(s, 1, { t: [gr] })]); s.show('Bolt cast'); res(s, 'Bolt resolved'); ch(s, gr); zones(s, 'graveyard'); zones(s, 'exile'); lives(s);
  },
  'R12-135'() {
    const HC = 'Silent Hallcreeper', s = new S('R12-135', [{ battlefield: [HC, 'Lab Ox', ...n(2, 'Island')], hand: [AC], library: n(12, 'Island') }, { battlefield: ['Lab Bear'] }], T8);
    const hc = bf(s, HC), ox = bf(s, 'Lab Ox'), ac = inHand(s, AC), be = bf(s, 'Lab Bear', 1); att(s, [hc]); blk(s); dmg(s, [U(s, 0, { m: [[0]] })]); stack_(s); res(s, "the Hallcreeper's trigger resolved"); ch(s, hc); goto_(s, 9, 'main1'); goto_(s, 10, 'main1'); L(s, ac, [U(s, 0, { m: [[0]], t: [hc] })]); ch(s, ac); stack_(s); topOf(s); res(s, "the Academy's trigger resolved"); ch(s, hc); att(s, [hc]); blk(s); dmg(s, [U(s, 0, { m: [[2]], t: [ox] })]); stack_(s); topOf(s); res(s, "the Hallcreeper's trigger resolved"); ch(s, hc);
    goto_(s, 11, 'upkeep'); ch(s, hc); goto_(s, 12, 'main1'); ch(s, hc); att(s, [hc]); blk(s, [[be, hc]]); dmg(s); stack_(s); look(s, hc, ox, be); zones(s, 'graveyard');
  },
  'R12-140'() {
    const BK = "Butcher's Cleaver", s = new S('R12-140', [{ battlefield: n(8, 'Mountain'), hand: ['Spider-Punk', BK] }, {}, { battlefield: n(2, 'Island'), hand: ['Counterspell'] }], T8);
    const sp = inHand(s, 'Spider-Punk'), bk = inHand(s, BK); cast(s, sp, 0, n(2, 'Mountain')); res(s, 'Spider-Punk resolved', [U(s, 0, { opt: [/haste/i] })]); ch(s, sp); stack_(s); cast(s, bk, 0, n(3, 'Mountain')); cast(s, 'Counterspell', 2, n(2, 'Island'), [U(s, 2, { t: [BK] })]); s.show('Counterspell cast'); stack_(s); res(s, 'Counterspell resolved'); stack_(s); zones(s, 'graveyard'); res(s, 'the Cleaver resolved'); look(s, bk); equip(s, bk, 0, n(3, 'Mountain'), sp); res(s, 'equip resolved'); look(s, bk, sp); att(s, [sp]); blk(s); dmg(s);
  },
  'R12-145'() {
    const PA = 'Platinum Angel', BK = "Butcher's Cleaver", s = new S('R12-145', [{ battlefield: [PA, BK, ...n(8, 'Mountain')], graveyard: [SX] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Mountain'], hand: [LB] }, {}], T8);
    const pa = bf(s, PA), bk = bf(s, BK), sx = inz(s, SX, 'graveyard'), dr = bf(s, 'Lab Dragon', 1); life(s, 0, 2); fromEnd(s, 8, 0, 'upkeep'); lives(s); cast(s, LB, 2, ['Mountain'], [U(s, 2, { t: ['p0'] })]); res(s, 'Bolt resolved'); lives(s); lost(s); next(s, 'main1'); use(s, sx, other, 0, n(5, 'Mountain'), [U(s, 0, { t: [pa] })]); s.show('Brawler activated'); lands(s); zone(s, 'graveyard'); zone(s, 'exile'); topOf(s); res(s, "the Brawler's ability resolved"); ch(s, pa); equip(s, bk, 0, n(3, 'Mountain'), pa); res(s, 'equip resolved'); ch(s, pa); att(s, [pa]); ch(s, pa); blk(s, [[dr, pa]]); dmg(s, [U(s, 0, { div: (l) => (/Dragon/.test(l) ? 5 : 6) })]); look(s, pa, dr); lost(s);
  },
  'R12-150'() {
    const s = new S('R12-150', [{ battlefield: [SH, ...n(3, 'Island')], hand: [AA], library: n(12, 'Island') }, { battlefield: ['Lab Ox', 'Lab Dragon', ...n(2, 'Swamp')], hand: [NW] }], T8);
    const ox = bf(s, 'Lab Ox', 1), dr = bf(s, 'Lab Dragon', 1); their(s, 9, 1); cntHands(s); cast(s, NW, 1, n(2, 'Swamp')); s.show('Whisper cast'); cast(s, AA, 0, n(3, 'Island'), [U(s, 0, { m: [[0, 1]], t: [NW, [ox, dr]] })]); s.show('Acrobatics cast'); lands(s); stack_(s); topOf(s); res(s, "Seedshark's trigger resolved"); const tok = mineAll(s).find((i) => s.t.cards[i].isToken); ch(s, tok); stack_(s); down1(s, 'stack item'); lives(s); cntHands(s); zones(s, 'graveyard'); look(s, ox, dr); next(s, 'beginning_of_combat'); tryAtt(s, 'Lab Dragon attacks You', [[dr, 0]]);
    goto_(s, 10, 'main1'); look(s, tok, ox, dr); use(s, tok, other, 0, n(2, 'Island')); s.show("the token's ability activated"); lands(s); res(s, "the token's ability resolved"); ch(s, tok); att(s, [tok]); blk(s); dmg(s);
  },
  'R12-155'() {
    const s = new S('R12-155', [{ battlefield: n(9, 'Mountain'), hand: [VH], graveyard: [SX] }, { battlefield: ['Swamp', 'Mountain'], hand: ['Terminate'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Dragon'] }], T8);
    const vh = inHand(s, VH), sx = inz(s, SX, 'graveyard'), dr = bf(s, 'Lab Dragon', 3); cast(s, vh, 0, n(4, 'Mountain')); res(s, 'Hellion resolved', [U(s, 0, { t: [dr] })]); stack_(s); tryUse(s, "the Brawler's ability with the trigger on the stack", sx, other, 0, n(5, 'Mountain'), [U(s, 0, { t: [vh] })]); stack_(s); res(s, "the Hellion's trigger resolved", [U(s, 0, { num: [5] })]); lives(s); ch(s, dr); use(s, sx, other, 0, n(5, 'Mountain'), [U(s, 0, { t: [vh] })]); s.show('Brawler activated'); lands(s); zones(s, 'exile'); zones(s, 'graveyard'); cast(s, 'Terminate', 1, ['Swamp', 'Mountain'], [U(s, 1, { t: [vh] })]); s.show('Terminate cast'); stack_(s); res(s, 'Terminate resolved'); ch(s, vh); stack_(s); res(s, "the Brawler's ability resolved"); boards(s); zones(s, 'exile'); zones(s, 'graveyard'); lands(s); stack_(s); for (const t of [9, 10, 11]) goto_(s, t, 'main1'); goto_(s, 12, 'upkeep'); stack_(s);
  },
  'R12-160'() {
    const GO = 'Goro-Goro and Satoru', TS = "Tyrant's Scorn", NB = 'Null Elemental Blast', SO = 'Spicy Oatmeal Pizza', RQ = 'Reliquary Tower', s = new S('R12-160', [{ battlefield: [...n(3, 'Mountain'), RQ], hand: [SO, NB] }, { battlefield: [GO, 'Island', 'Swamp', RQ], hand: [TS, NB] }], T8);
    const go = bf(s, GO, 1), so = inHand(s, SO), nb = inHand(s, NB), on_ = inHand(s, NB, 1), mo = bf(s, 'Mountain'); ch(s, go); cast(s, so, 0, n(3, 'Mountain')); res(s, 'Pizza resolved', [U(s, 0, { t: [go] })]); stack_(s); cast(s, TS, 1, ['Island', 'Swamp'], [U(s, 1, { m: [[1]], t: [go] })]); s.show('Scorn cast'); costs(s, nb); sheet(s, nb);
    s.trying = true; attempt(s, 'the Blast paid with a Mountain (one is untapped by set-up for this try only)', () => { tapd(s, mo, false); tapd(s, bf(s, RQ), true); sheet(s, nb); return cast(s, nb, 0, ['Mountain'], [U(s, 0, { m: [[0]], t: [TS] })]); }); s.trying = false;
    cast(s, nb, 0, [RQ], [U(s, 0, { m: [[0]], t: [TS] })]); s.show('Blast cast'); lands(s); stack_(s); res(s, 'Blast resolved'); stack_(s); zones(s, 'graveyard'); res(s, "the Pizza's trigger resolved"); lives(s); ch(s, go); zones(s, 'graveyard'); tryCast(s, "Opp's Blast in its second mode on the Pizza", on_, 1, [RQ], [U(s, 1, { m: [[1]], t: [so] })]); ch(s, so); zone(s, 'hand', 1); lives(s);
  },
  'R12-165'() {
    const DL = 'Drown in the Loch', s = new S('R12-165', [{ battlefield: n(5, 'Mountain'), hand: [CU, RL], graveyard: n(4, 'Mountain') }, { battlefield: [GR, 'Island', 'Swamp'], hand: [DL] }, { battlefield: ['Mountain'], hand: [RL] }], T8);
    const cu = inHand(s, CU), rl = inHand(s, RL), rc = inHand(s, RL, 2), gr = bf(s, GR, 1), isl = bf(s, 'Island', 1); cast(s, cu, 0, n(4, 'Mountain')); s.show('Recording cast'); cast(s, DL, 1, ['Island', 'Swamp'], [U(s, 1, { m: [[0]], t: [CU] })]); s.show('Drown cast'); stack_(s); cast(s, rl, 0, ['Mountain'], [U(s, 0, { m: [[0]], t: [DL] })]); s.show('your Blast cast'); stack_(s); const mine = s.snap?.stack.items.at(-1)?.id;
    tryCast(s, "Cara's Blast in its first mode on your Blast", rc, 2, ['Mountain'], [tryTarget(s, 'your Blast as the target', [mine], U(s, 2, { m: [[0]], t: [mine] }))]); stack_(s); res(s, 'your Blast resolved'); stack_(s); zones(s, 'graveyard'); res(s, 'the Recording resolved'); ch(s, cu); stack_(s); prio(s, 2); who(s); tryCast(s, "Cara's Blast in its second mode on Opp's Island", rc, 2, ['Mountain'], [tryTarget(s, "Opp's Island as the target", [isl], U(s, 2, { m: [[1]], t: [isl] }))]); cast(s, rc, 2, ['Mountain'], [U(s, 2, { m: [[1]], t: [gr] })]); s.show("Cara's Blast cast"); res(s, "Cara's Blast resolved"); ch(s, gr); ch(s, isl); ch(s, cu); zones(s, 'graveyard');
  },
  'R12-170'() {
    const AM = 'Ankh of Mishra', UM = 'Untimely Malfunction', s = new S('R12-170', [{ battlefield: n(2, 'Mountain'), hand: [UM, 'Mountain'] }, { battlefield: [AM], hand: ['Island'] }], T8);
    const mo = inHand(s, 'Mountain'), um = inHand(s, UM), am = bf(s, AM, 1), is = inHand(s, 'Island', 1); L(s, mo); stack_(s); topOf(s); const tr = s.snap?.stack.items.at(-1)?.id; tryCast(s, "Malfunction in its second mode on the Ankh's trigger", um, 0, n(2, 'Mountain'), [U(s, 0, { m: [[1]], t: [tr] })]); cast(s, um, 0, n(2, 'Mountain'), [U(s, 0, { m: [[0]], t: [am] })]); s.show('Malfunction cast'); lands(s); stack_(s); res(s, 'Malfunction resolved'); zones(s, 'graveyard'); lives(s); stack_(s); res(s, "the Ankh's trigger resolved"); lives(s); goto_(s, 9, 'main1'); L(s, is); stack_(s); lands(s, 1); lives(s);
  },
  'R12-175'() {
    const s = new S('R12-175', [{ battlefield: [...n(6, 'Island'), ...n(3, 'Swamp')], hand: [RE, RI], graveyard: [GR] }, { battlefield: n(2, 'Mountain'), hand: [LB, LB] }], T8);
    const re = inHand(s, RE), ri = inHand(s, RI), gr = inz(s, GR, 'graveyard'); cast(s, re, 0, [...n(3, 'Swamp'), 'Island']); lands(s); res(s, 'Reliant resolved', [U(s, 0, { t: [gr] })]); ch(s, re); stack_(s); topOf(s); res(s, "Reliant's trigger resolved"); ch(s, gr); cast(s, LB, 1, ['Mountain'], [U(s, 1, { t: [gr] })]); s.show('first Bolt cast'); cast(s, ri, 0, n(2, 'Island'), [U(s, 0, { m: [[0]], t: [gr] })]); s.show('River cast'); stack_(s); res(s, 'River resolved'); zone(s, 'hand'); zones(s, 'exile'); res(s, 'the first Bolt resolved'); zones(s, 'graveyard'); lives(s); cast(s, gr, 0, n(3, 'Island')); lands(s); res(s, 'Graviton resolved'); ch(s, gr); cast(s, LB, 1, ['Mountain'], [U(s, 1, { t: [gr] })]); s.show('second Bolt cast'); res(s, 'the second Bolt resolved'); ch(s, gr); zones(s, 'graveyard'); zones(s, 'exile');
  },
  'R12-180'() {
    const BS = 'Batterskull', SR = 'Sol Ring', s = new S('R12-180', [{ battlefield: n(4, 'Mountain'), hand: [SR, BS, MJ, 'Mountain'], library: n(12, 'Mountain') }, { battlefield: ['Lab Ox', 'Mountain'], hand: ['Vandalblast'] }], T8);
    const sr = inHand(s, SR), bs = inHand(s, BS), mj = inHand(s, MJ), mo = inHand(s, 'Mountain'), ox = bf(s, 'Lab Ox', 1); cast(s, sr, 0, ['Mountain']); res(s, 'Sol Ring resolved'); cast(s, bs, 0, [SR, ...n(3, 'Mountain')]); s.show('Batterskull cast'); lands(s); ch(s, sr); res(s, 'Batterskull resolved'); stack_(s); res(s, 'living weapon resolved'); const ge = mineAll(s).find((i) => /Germ/.test(s.name(i))); ch(s, ge); ch(s, bs); goto_(s, 9, 'main1'); goto_(s, 10, 'main1'); L(s, mo); cast(s, mj, 0, [SR, ...n(2, 'Mountain')]); s.show('Mjölnir cast'); lands(s); res(s, 'Mjölnir resolved', [U(s, 0, { t: [ox] })]); res(s, "Mjölnir's trigger resolved"); ch(s, ox);
    tryUse(s, 'equip worthy on the Germ', mj, kw('equip'), 0, ['Mountain'], [U(s, 0, { t: [ge] })]); att(s, [ge]); blk(s); dmg(s); ch(s, ge); next(s, 'main2'); lands(s); goto_(s, 11, 'main1'); lands(s); costs(s, inHand(s, 'Vandalblast', 1), 1); cast(s, 'Vandalblast', 1, ['Mountain'], [U(s, 1, { t: [bs] })]); s.show('Vandalblast cast'); use(s, bs, plain, 0, n(3, 'Mountain')); s.show('Batterskull activated'); lands(s); stack_(s); res(s, "Batterskull's ability resolved"); zone(s, 'hand'); ch(s, ge); stack_(s); res(s, 'Vandalblast resolved'); boards(s); zones(s, 'graveyard'); lives(s);
  },
  'R12-185'() {
    const BS = 'Batterskull', BA = 'Blasphemous Act', s = new S('R12-185', [{ battlefield: n(5, 'Mountain'), hand: [BS] }, { battlefield: ['Lab Bear', ...n(5, 'Mountain')], hand: [BA] }, { battlefield: ['Repercussion'] }, { battlefield: ['Lab Ox', 'Lab Dragon'] }], T8);
    const bs = inHand(s, BS), ba = inHand(s, BA, 1); cast(s, bs, 0, n(5, 'Mountain')); res(s, 'Batterskull resolved'); res(s, 'living weapon resolved'); boards(s); goto_(s, 9, 'main1'); costs(s, ba, 1); cast(s, ba, 1, n(5, 'Mountain')); s.show('Act cast'); lands(s, 1); res(s, 'Act resolved', [U(s, undefined, {})]); lives(s); boards(s); zones(s, 'graveyard'); stack_(s); topOf(s); down1(s, 'stack item', [], () => lives(s)); ch(s, bs); boards(s); lives(s);
  },
  'R12-190'() {
    const TP_ = "Subcommander T'Pol", WE = 'Wurmcoil Engine', s = new S('R12-190', [{ battlefield: n(3, 'Island'), hand: [TP_, UX], library: n(12, 'Island') }, { battlefield: n(2, 'Swamp'), hand: [UX], graveyard: [WE] }, { battlefield: ['Mountain'], hand: [LB] }, {}], T8);
    const tp = inHand(s, TP_), ux = inHand(s, UX), uo = inHand(s, UX, 1), we = inz(s, WE, 'graveyard', 1); their(s, 9, 1); L(s, uo, [U(s, 1, { m: [[0]], t: [we] })]); ch(s, uo); stack_(s); topOf(s); const tr = s.snap?.stack.items.at(-1)?.id; cast(s, tp, 0, n(3, 'Island')); s.show("T'Pol cast"); res(s, "T'Pol resolved", [U(s, 0, { m: [[0]], t: [tr] })]); stack_(s); topOf(s); res(s, "T'Pol's trigger resolved"); stack_(s); zones(s, 'graveyard'); ch(s, uo); lib(s, 1, 2);
    goto_(s, 10, 'main1'); cast(s, LB, 2, ['Mountain'], [U(s, 2, { t: [tp] })]); res(s, 'Bolt resolved'); zones(s, 'graveyard'); goto_(s, 11, 'main1'); goto_(s, 12, 'main1'); L(s, ux, [U(s, 0, { m: [[0]], t: [tp] })]); ch(s, ux); stack_(s); topOf(s); res(s, "the Unicomplex's trigger resolved"); lib(s, 0, 2); zone(s, 'graveyard'); zone(s, 'hand'); for (const t of [13, 14, 15]) goto_(s, t, 'main1'); goto_(s, 16, 'upkeep'); zone(s, 'hand'); next(s, 'draw'); zone(s, 'hand');
  },
  'R12-195'() {
    const HH = 'Hullbreaker Horror', MR = 'Mystic Remora', s = new S('R12-195', [{ battlefield: [MR, HH, VI, ...n(2, 'Island')], hand: ['Counterspell'], library: n(12, 'Island') }, { battlefield: n(2, 'Swamp'), hand: [NW] }, { battlefield: ['Mountain'], hand: [LB] }, { battlefield: ['Sol Ring'] }], T8);
    const vi = bf(s, VI), sr = bf(s, 'Sol Ring', 3); their(s, 9, 1); cntHands(s); cast(s, NW, 1, n(2, 'Swamp')); s.show('Whisper cast'); stack_(s); res(s, "Remora's trigger resolved", [U(s, undefined, {})]); cntHands(s); stack_(s); cast(s, 'Counterspell', 0, n(2, 'Island'), [modeOf(/Hullbreaker/, 1), modeOf(/Vision/, 0), U(s, 0, { t: [NW, sr] })]); s.show('Counterspell cast'); stack_(s); down1(s, 'stack item', [], () => { ch(s, vi); cntHands(s); }); zone(s, 'hand', 3); zones(s, 'graveyard'); lives(s);
    cast(s, LB, 2, ['Mountain'], [U(s, 2, { t: [vi] }), modeOf(/Vision/, 1), U(s, 0, { order: [/Remora/, /Vision/] })]); s.show('Bolt cast'); stack_(s); down1(s, 'stack item', [U(s, undefined, {})], () => { phased(s); cntHands(s); }); zones(s, 'graveyard'); lives(s); cntHands(s); goto_(s, 10, 'main1'); goto_(s, 11, 'main1'); goto_(s, 11, 'end'); phased(s); goto_(s, 12, 'upkeep'); phased(s); ch(s, vi); lives(s); cntHands(s);
  },
  'R12-200'() {
    const WM = 'Wheel of Misfortune', FL = 'Faithless Looting', s = new S('R12-200', [{ battlefield: n(5, 'Mountain'), hand: [CG, WM, 'Mountain'], library: n(12, 'Mountain') }, { hand: n(4, 'Island'), graveyard: [FL], library: n(12, 'Island') }, { hand: n(3, 'Swamp'), library: n(12, 'Swamp') }, { hand: n(5, 'Plains'), library: n(12, 'Plains') }], T8);
    const cg = inHand(s, CG), wm = inHand(s, WM), fl = inz(s, FL, 'graveyard', 1), was = [...s.t.players[3].zones.hand]; cast(s, cg, 0, n(2, 'Mountain')); res(s, 'Gatekeeper resolved'); res(s, "the Gatekeeper's trigger resolved", [U(s, 0, { t: [fl] })]); zones(s, 'exile'); zones(s, 'graveyard'); cast(s, wm, 0, n(3, 'Mountain')); s.show('Wheel cast'); stack_(s); topOf(s); res(s, "the Gatekeeper's trigger resolved"); lives(s); stack_(s); cntHands(s); res(s, 'Wheel resolved', [secret(s, 0, 5), secret(s, 1, 5), secret(s, 2, 3), secret(s, 3, 0)]); lives(s); cntHands(s); zones(s, 'graveyard'); s.note(`runner: Dani holds ${was.filter((i) => s.t.players[3].zones.hand.includes(i)).length} of the five cards from before`);
  },
  'R12-205'() {
    const s = new S('R12-205', [{ battlefield: [CK, OJ, 'Island'], hand: [GA], library: n(12, 'Island') }, { battlefield: ['Lab Ox'], library: ['Mountain', LB, 'Mountain', NW, ...n(12, 'Mountain')] }], T8);
    const ga = inHand(s, GA), ox = bf(s, 'Lab Ox', 1); lib(s, 1, 5); cast(s, ga, 0, ['Island'], [U(s, 0, { m: [[0]], t: [ox] })]); s.show('Guard cast'); stack_(s); down1(s, 'stack item', [], () => ch(s, ox)); zones(s, 'exile'); next(s, 'end', [U(s, 0, { t: ['p1'] })]); stack_(s); topOf(s); res(s, "The Caretaker's trigger resolved", [U(s, 0, { t: ['p1'] })]); s.show('after that trigger'); stack_(s); topOf(s); zones(s, 'exile'); down1(s, 'stack item'); lives(s); zones(s, 'graveyard'); zones(s, 'exile'); lib(s, 1, 4);
    goto_(s, 9, 'main1'); cntHands(s); goto_(s, 9, 'end'); stack_(s); goto_(s, 10, 'upkeep'); ch(s, ox); lands(s); stack_(s); res(s, 'the rebound trigger resolved', [U(s, 0, { m: [[0]], t: [ox] })]); s.show('Guard cast from exile'); lands(s); stack_(s); topOf(s); down1(s, 'stack item', [], () => ch(s, ox)); zones(s, 'graveyard'); zones(s, 'exile'); goto_(s, 10, 'main1'); goto_(s, 10, 'end', [U(s, 0, { t: ['p1'] })]); stack_(s); res(s, "The Caretaker's trigger resolved", [U(s, 0, { no: /cast/i })]); zones(s, 'exile'); zones(s, 'graveyard'); lib(s, 1, 2); stack_(s); lives(s);
  },
  'R12-210'() {
    const SW = 'Swords to Plowshares', s = new S('R12-210', [{ battlefield: ['Lab Dragon', 'Lab Ox', ...n(5, 'Swamp'), ...n(5, 'Island')], hand: [RD, SD], library: n(12, 'Island') }, { battlefield: n(5, 'Island'), hand: [SD] }, { battlefield: ['Plains'], hand: [SW] }, {}], T8);
    const dr = bf(s, 'Lab Dragon'); cntHands(s); cast(s, RD, 0, n(5, 'Swamp'), [U(s, 0, { m: [[0]] })]); s.show('Rise cast'); cast(s, SD, 1, n(5, 'Island'), [U(s, 1, { m: [[1]], t: [RD] })]); s.show("Opp's Daze cast"); cast(s, SD, 0, n(5, 'Island'), [U(s, 0, { m: [[1]], t: [SD] })]); s.show('your Daze cast'); lands(s); stack_(s); topOf(s); res(s, 'your Daze resolved'); stack_(s); cntHands(s); zones(s, 'graveyard'); who(s); cast(s, SW, 2, ['Plains'], [U(s, 2, { t: [dr] })]); s.show('Swords cast'); res(s, 'Swords resolved'); lives(s); zones(s, 'exile'); stack_(s); res(s, 'Rise resolved'); lives(s); cntHands(s); zones(s, 'graveyard');
  },
  'R12-215'() {
    const s = new S('R12-215', [{ battlefield: n(2, 'Island'), hand: [PI], library: n(12, 'Island') }, { battlefield: n(3, 'Island'), hand: [UH], library: n(12, 'Island') }, { battlefield: ['Mountain'], hand: [LB] }, {}], T8);
    const pi = inHand(s, PI), uh = inHand(s, UH, 1); their(s, 9, 1); cast(s, uh, 1, n(3, 'Island')); res(s, 'Uhura resolved', [U(s, 1, { num: [2] })]); memo(s, uh); for (const t of [10, 11, 12]) goto_(s, t, 'main1'); cntHands(s); cast(s, pi, 0, n(2, 'Island')); s.show('Image cast'); stack_(s); res(s, "Opp's Uhura's trigger resolved"); cntHands(s); stack_(s); res(s, 'Image resolved', [U(s, 0, { t: [uh], num: [1] })]); ch(s, pi); ch(s, uh); memo(s, pi); memo(s, uh); stack_(s); cast(s, LB, 2, ['Mountain'], [U(s, 2, { t: [pi] }), U(s, 0, { order: [/draw/i, /sacrifice/i] })]); s.show('Bolt cast'); stack_(s); down1(s, 'stack item', [], () => cntHands(s)); zones(s, 'graveyard'); boards(s); lives(s);
  },
  'R12-220'() {
    const PP = 'Price of Progress', s = new S('R12-220', [{ battlefield: [VV, ...n(2, 'Mountain'), 'Reliquary Tower'], library: [PP, ...n(8, 'Mountain')] }, { battlefield: ['Undercity Sewers', 'Command Tower', ...n(3, 'Island')] }, { battlefield: n(3, 'Swamp') }], T8);
    const vv = bf(s, VV), pp = libTop(s); use(s, vv, other, 0, []); res(s, "Visionary's ability resolved"); lives(s); zone(s, 'exile'); offered(s, pp); costs(s, pp); sheet(s, pp); cast(s, pp, 0, n(2, 'Mountain')); s.show('Price cast'); lands(s); stack_(s); res(s, "Visionary's trigger resolved"); ch(s, vv); stack_(s); for (const k of [0, 1, 2]) lands(s, k); res(s, 'Price resolved'); lives(s); zones(s, 'graveyard'); zones(s, 'exile');
  },
});
