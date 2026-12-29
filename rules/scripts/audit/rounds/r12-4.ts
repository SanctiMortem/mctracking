// @ts-nocheck
/** Audit round 12, chunk 4: transcripts of the described plays. `npx tsx <this file> R12-004 …` plays some, without ids all. */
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
  'R12-004'() {
    const s = new S('R12-004', [{ battlefield: [VV, ...n(3, 'Mountain')], hand: [RF], library: ['Mountain', 'Spear Spewer', ...n(10, 'Island')] }, {}], T8);
    const vv = bf(s, VV), [mo, sp] = s.t.players[0].zones.library, rf = inHand(s, RF); use(s, vv, other, 0, []); s.show('Visionary activated'); costs(s, rf); tryCast(s, 'Return the Favor with the change-a-target mode alone', rf, 0, n(3, 'Mountain'), [U(s, 0, { m: [[1]], t: [vv] })]); cast(s, rf, 0, n(3, 'Mountain'), [U(s, 0, { m: [[0]], t: [VV] })]); s.show('Favor cast'); lands(s); stack_(s); topOf(s); res(s, 'Favor resolved'); stack_(s); ch(s, vv); res(s, 'the copy resolved'); lives(s); zone(s, 'exile'); stack_(s); ch(s, vv);
    attempt(s, 'the exiled Mountain is played with the original ability on the stack', () => play_(s, mo, 'plays the exiled Mountain')); res(s, 'the original ability resolved'); lives(s); zone(s, 'exile'); stack_(s); drops(s); offered(s, sp); play_(s, mo, 'plays the exiled Mountain'); s.show('Mountain played'); drops(s); stack_(s); res(s, "Visionary's trigger resolved"); ch(s, vv); costs(s, sp); cast(s, sp, 0, [mo]); s.show('Spewer cast'); lands(s); stack_(s); resAll(s, 'Spewer resolved'); ch(s, sp); ch(s, vv); lives(s); zone(s, 'exile'); zone(s, 'graveyard');
  },
  'R12-009'() {
    const s = new S('R12-009', [{ battlefield: [...n(6, 'Swamp'), ...n(6, 'Island')], hand: ['Professor Onyx', TC], library: n(12, 'Swamp') }, { battlefield: ['Mystic Remora', ...n(2, 'Island')], hand: n(3, 'Island') }], T8);
    const on_ = inHand(s, 'Professor Onyx'), re = bf(s, 'Mystic Remora', 1), tc = inHand(s, TC); counters(s, re, 'age', 1, 1); costs(s, on_); cast(s, on_, 0, [...n(3, 'Island'), ...n(3, 'Swamp')]); s.show('Onyx cast'); lands(s); stack_(s); res(s, "Remora's trigger resolved", [U(s, undefined, { pay: [...n(2, 'Island'), ...n(2, 'Swamp')] })]); lands(s); cntHands(s); stack_(s); res(s, 'Onyx resolved'); ch(s, on_); lives(s); stack_(s);
    cast(s, tc, 0, ['Island', 'Swamp'], [U(s, 0, { m: [[2]] })]); s.show('Charm cast'); lands(s); stack_(s); res(s, "Remora's trigger resolved", [U(s, undefined, {})]); cntHands(s); stack_(s); lives(s); res(s, 'magecraft resolved'); lives(s); stack_(s); res(s, 'Charm resolved'); cntHands(s); zone(s, 'graveyard'); use(s, on_, loy(1), 0, [], []); ch(s, on_); res(s, 'the +1 resolved', [U(s, 0, { t: ['Swamp'] })]); lives(s); ch(s, on_); zone(s, 'graveyard'); zone(s, 'hand');
    goto_(s, 9, 'upkeep'); ch(s, re); stack_(s); lands(s, 1); res(s, 'cumulative upkeep resolved', [U(s, 1, { pay: n(2, 'Island') })]); ch(s, re); lands(s, 1); stack_(s); zones(s, 'graveyard');
  },
  'R12-014'() {
    const s = new S('R12-014', [{ battlefield: n(7, 'Mountain'), command: [DD], hand: [DT], library: ['Fortune Thief', 'Mountain', SI, ...n(8, 'Mountain')] }, {}], T8);
    const dd = cmd(s), ft = libTop(s); life(s, 0, 3); cast(s, DT, 0, n(5, 'Mountain')); lands(s); res(s, 'Tools resolved'); res(s, "Tools' trigger resolved", [U(s, 0, { t: [ft] })]); downs(s); zone(s, 'graveyard'); stack_(s); W(s, [U(s, 0, { opt: [/morph/i] })], () => faceUp(s, ft, 0, n(2, 'Mountain'))); s.show('turned up'); stack_(s); who(s); ch(s, ft); lands(s); lives(s);
    att(s, [dd]); stack_(s); topOf(s); res(s, 'the attack trigger resolved', [U(s, 0, { t: ['p1'] })]); lives(s); zone(s, 'exile'); lost(s); stack_(s); topOf(s); res(s, "Daredevil's damage trigger resolved"); lives(s); people(s); blk(s); dmg(s); people(s); lost(s);
  },
  'R12-019'() {
    const s = new S('R12-019', [{ battlefield: ['Fireslinger', ...n(5, 'Mountain')], hand: ['Acidic Soil', OC] }, { battlefield: [...n(4, 'Island'), 'Lab Elf'] }], T8);
    const fs = bf(s, 'Fireslinger'), ci = inHand(s, OC), el = bf(s, 'Lab Elf', 1); costs(s, ci); cast(s, 'Acidic Soil', 0, n(3, 'Mountain')); lands(s); res(s, 'Soil resolved'); lives(s); costs(s, ci); sheet(s, ci); cast(s, ci, 0, n(2, 'Mountain')); s.show('Incinerator cast'); lands(s); stack_(s); res(s, 'Incinerator resolved'); ch(s, ci); stack_(s); who(s);
    use(s, fs, other, 0, [], [U(s, 0, { t: ['p1'] })]); s.show('Fireslinger activated'); res(s, "Fireslinger's ability resolved", [U(s, 0, { t: [el] })]); lives(s); stack_(s); topOf(s); res(s, "Incinerator's trigger resolved"); lives(s); ch(s, el); zones(s, 'graveyard'); stack_(s);
  },
  'R12-024'() {
    const s = new S('R12-024', [{ battlefield: ['The Vision', ...n(2, 'Island')], command: [SV], hand: ['Deadly Rollick', 'Sky Diamond'], library: n(10, 'Island') }, { battlefield: B10, hand: ['Lab Exile'] }, { battlefield: ['Lab Dragon'] }], T8);
    const sv = cmd(s), tv = bf(s, 'The Vision'), ro = inHand(s, 'Deadly Rollick'), dr = bf(s, 'Lab Dragon', 2); costs(s, ro); cast(s, ro, 0, [], [U(s, 0, { m: [[0]], t: [dr] })], otherWay(s, ro)); s.show('Rollick cast'); lands(s); stack_(s); topOf(s); cntHands(s); res(s, 'top of the stack resolved'); cntHands(s); stack_(s); res(s, "The Vision's trigger resolved"); ch(s, tv); stack_(s);
    cast(s, 'Lab Exile', 1, ['Plains', 'Plains'], [U(s, 1, { t: [sv] })]); s.show('Exile cast'); res(s, 'Exile resolved', [U(s, 0, {})]); ch(s, sv); zone(s, 'command'); zone(s, 'exile'); stack_(s); res(s, 'Rollick resolved'); zones(s, 'exile'); zones(s, 'graveyard'); ch(s, dr);
    cast(s, 'Sky Diamond', 0, n(2, 'Island'), [tryMode(s, 'Solar Beam a second time this turn', [0], U(s, 0, { m: [[2]] }))]); s.show('Diamond cast'); lands(s); stack_(s); down1(s, 'stack item', [], () => cntHands(s)); ch(s, bf(s, 'Sky Diamond')); ch(s, tv); att(s, [tv], 2); ch(s, tv); blk(s); dmg(s); dmg(s); ch(s, tv);
  },
  'R12-029'() {
    const s = new S('R12-029', [{ battlefield: ['Pyrohemia', ...n(6, 'Mountain')], hand: [MJ] }, { battlefield: ['Lab Dragon'] }], T8);
    const py = bf(s, 'Pyrohemia'), mj = inHand(s, MJ), dr = bf(s, 'Lab Dragon', 1); cast(s, mj, 0, n(4, 'Mountain')); res(s, 'Mjölnir resolved', [U(s, 0, { t: [dr] })]); stack_(s); res(s, "Mjölnir's trigger resolved"); ch(s, dr); use(s, py, other, 0, ['Mountain']); res(s, "Pyrohemia's ability resolved"); lives(s); ch(s, dr); zones(s, 'graveyard'); next(s, 'end'); s.show('end step'); stack_(s); who(s); use(s, py, other, 0, ['Mountain']); s.show('Pyrohemia activated'); lands(s); res(s, "Pyrohemia's ability resolved"); lives(s); stack_(s); res(s, "Pyrohemia's trigger resolved"); lives(s); boards(s); zone(s, 'graveyard');
  },
  'R12-034'() {
    const s = new S('R12-034', [{ battlefield: [IA, BC] }, { battlefield: [SI] }, {}], T8);
    const ia = bf(s, IA), bc = bf(s, BC), si = bf(s, SI, 1); wear(s, bc, ia); next(s, 'beginning_of_combat'); ch(s, ia); ch(s, si); att(s, [ia], 2, [U(s, 0, { t: [si] })]); stack_(s); topOf(s); res(s, "the Sire's ward resolved", [U(s, 0, {})]); lives(s); stack_(s); res(s, "Ian's trigger resolved", [U(s, 0, {})]); lives(s); ch(s, si); ch(s, ia); zones(s, 'graveyard'); stack_(s); blk(s); dmg(s); ch(s, ia);
  },
  'R12-039'() {
    const s = new S('R12-039', [{ battlefield: [STK, CU, ...n(2, 'Mountain')], hand: ['Flame Rift'], library: n(8, 'Mountain') }, {}], T8);
    const cu = bf(s, CU), st = bf(s, STK); counters(s, cu, 'time', 6); use(s, cu, other, 0, []); res(s, "the Recording's ability resolved"); ch(s, cu); cast(s, 'Flame Rift', 0, n(2, 'Mountain'), [U(s, 0, { order: [/copy/i, /time counter/i] })]); s.show('Rift cast'); lands(s); stack_(s); down1(s, 'stack item', [U(s, 0, {})], () => { lives(s); ch(s, cu); zone(s, 'exile'); }); zone(s, 'graveyard'); drops(s); const mo = s.t.players[0].zones.exile[0]; if (mo) play_(s, mo, 'plays the exiled Mountain'); lands(s); drops(s); zone(s, 'exile'); lives(s);
  },
  'R12-044'() {
    const s = new S('R12-044', [{ battlefield: [...n(3, 'Island'), ...n(2, 'Swamp'), 'Arcane Signet'], command: [SV], hand: [GH], graveyard: ["Archenemy's Charm"] }, { battlefield: ['Lab Dragon'] }], T8);
    const sg = bf(s, 'Arcane Signet'), gh = inHand(s, GH), ac = inz(s, "Archenemy's Charm", 'graveyard'), dr = bf(s, 'Lab Dragon', 1); their(s, 9, 1); att(s, [dr], 0); prio(s, 0); who(s); for (const c of ['R', 'W', 'G', 'U', 'B']) tryUse(s, `the Signet tapped for {${c}}`, sg, mana, 0, [], [], { color: c });
    costs(s, gh); cast(s, gh, 0, [...n(3, 'Island'), ...n(2, 'Swamp'), 'Arcane Signet:U']); s.show('Gearhulk cast'); lands(s); ch(s, sg); float(s); res(s, 'Gearhulk resolved', [U(s, 0, { t: [ac] })]); stack_(s); topOf(s); res(s, "Gearhulk's trigger resolved", [U(s, 0, { m: [[0]], t: [dr] })]); stack_(s); topOf(s); lands(s); who(s); zone(s, 'graveyard'); res(s, 'Charm resolved'); lives(s); zones(s, 'exile'); zones(s, 'graveyard'); ch(s, dr); combat(s); next(s, 'main2'); lives(s);
  },
  'R12-049'() {
    const s = new S('R12-049', [{ battlefield: [EI, ...n(6, 'Mountain')], hand: ['Repercussion', 'Rolling Earthquake'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }, {}], T8);
    cast(s, 'Repercussion', 0, n(3, 'Mountain')); stack_(s); down1(s, 'stack item', [], () => lives(s)); const re = inHand(s, 'Rolling Earthquake'); costs(s, re, 0, { x: 2 }); cast(s, re, 0, n(3, 'Mountain'), [U(s, 0, { num: [2] })], { x: 2 }); s.show('Earthquake cast'); lands(s); stack_(s); topOf(s); res(s, "the Eidolon's trigger resolved"); lives(s); res(s, 'Earthquake resolved', [U(s, 0, {})]); lives(s); boards(s); zones(s, 'graveyard'); stack_(s); down1(s, 'Repercussion trigger', [], () => lives(s)); boards(s);
  },
  'R12-054'() {
    const s = new S('R12-054', [{ battlefield: [PB, 'Batterskull'], command: [DD], hand: n(2, 'Mountain'), library: [...n(3, 'Mountain'), SI, ...n(8, 'Mountain')] }, { hand: n(2, 'Island'), library: n(10, 'Island') }], T8);
    const dd = cmd(s), pb = bf(s, PB); wear(s, bf(s, 'Batterskull'), dd); ch(s, dd); use(s, pb, other, 0, [], [U(s, 0, { t: ['p1', 'Mountain', 'Mountain'] })]); s.show('Bombs activated'); zone(s, 'graveyard'); res(s, "the Bombs' ability resolved"); lives(s); cntHands(s); ch(s, pb); att(s, [dd]); ch(s, dd); stack_(s); res(s, 'the attack trigger resolved', [U(s, 0, { t: ['p1'] })]); lives(s); zone(s, 'exile'); stack_(s); topOf(s); res(s, "Daredevil's damage trigger resolved"); lives(s); blk(s); dmg(s); people(s); ch(s, dd);
    goto_(s, 9, 'main1', [U(s, 0, {})]); cntHands(s); ch(s, pb); zone(s, 'hand', 1); use(s, pb, other, 1, [], [U(s, 1, { t: ['p0', 'Island', 'Island'] })]); s.show('Bombs activated by Opp'); stack_(s); res(s, "the Bombs' ability resolved", [U(s, 0, { t: ['p1'] })]); lives(s); ch(s, pb); stack_(s); cntHands(s); people(s);
  },
  'R12-059'() {
    const s = new S('R12-059', [{ battlefield: [SV, OJ, ...n(2, 'Island')], hand: [RI], library: n(12, 'Island') }, { battlefield: ['Lab Dragon', 'Lab Ox'] }], T8);
    const ri = inHand(s, RI), oj = bf(s, OJ), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); cast(s, ri, 0, n(2, 'Island'), [U(s, 0, { m: [[0]], t: [dr] })]); s.show('River cast'); lands(s); stack_(s); down1(s, 'stack item', [], () => cntHands(s)); zones(s, 'exile'); zones(s, 'graveyard'); zone(s, 'hand', 1); goto_(s, 9, 'main1'); goto_(s, 10, 'upkeep'); stack_(s); topOf(s); lands(s); cntHands(s); res(s, 'the rebound trigger resolved', [U(s, 0, { m: [[1]], t: [oj] })]); s.show('River cast from exile'); lands(s); stack_(s); down1(s, 'stack item', [], () => cntHands(s)); zones(s, 'exile'); zones(s, 'graveyard'); ch(s, oj);
    att(s, [oj]); tryBlk(s, 'Lab Ox blocks Ojer', [[ox, oj]]); blk(s); dmg(s);
  },
  'R12-064'() {
    const s = new S('R12-064', [{ battlefield: n(7, 'Mountain'), hand: ['Batterbone', DT], library: ['Batterskull', 'Lab Dragon', ...n(8, 'Mountain')] }, {}], T8);
    const bs = libTop(s), bb = inHand(s, 'Batterbone'), dt = inHand(s, DT); cast(s, bb, 0, n(2, 'Mountain')); res(s, 'Batterbone resolved'); stack_(s); res(s, 'living weapon resolved'); boards(s); cast(s, dt, 0, n(5, 'Mountain')); res(s, 'Tools resolved'); res(s, "Tools' trigger resolved", [U(s, 0, { t: [bs] })]); boards(s); downs(s); zone(s, 'graveyard'); stack_(s); lands(s); attempt(s, 'the face-down Batterskull is turned face up', () => faceUp(s, bs, 0, []));
    const ge = mineAll(s).find((i) => /Germ/.test(s.name(i))); equip(s, dt, 0, [], ge, [bs]); s.show('equip activated'); zone(s, 'graveyard'); stack_(s); lands(s); res(s, 'equip resolved'); boards(s); goto_(s, 9, 'main1'); goto_(s, 10, 'main1'); att(s, [ge]); ch(s, ge); blk(s); dmg(s); ch(s, ge);
  },
  'R12-069'() {
    const s = new S('R12-069', [{ battlefield: [MJ, PB], command: [DD], hand: n(2, 'Mountain'), library: [...n(3, 'Mountain'), 'Flame Rift', ...n(8, 'Mountain')] }, {}], T8);
    const dd = cmd(s), pb = bf(s, PB); wear(s, bf(s, MJ), dd); counters(s, pb, 'fuse', 2); use(s, pb, other, 0, [], [U(s, 0, { t: ['p1', 'Mountain', 'Mountain'] })]); s.show('Bombs activated'); res(s, "the Bombs' ability resolved"); lives(s); cntHands(s); ch(s, pb); att(s, [dd]); res(s, 'the attack trigger resolved', [U(s, 0, { t: ['p1'] })]); lives(s); zone(s, 'exile'); stack_(s); topOf(s); res(s, "Daredevil's damage trigger resolved"); lives(s); people(s); blk(s); dmg(s); people(s); zone(s, 'exile');
  },
  'R12-074'() {
    const s = new S('R12-074', [{ battlefield: [KM, ...n(3, 'Island')], graveyard: [TA], library: ['Sky Diamond', UX, ...n(10, 'Island')] }, {}], T8);
    const km = bf(s, KM), ta = inz(s, TA, 'graveyard'); fromEnd(s, 8, 0, 'upkeep', [U(s, 0, { m: [[1]] })]); stack_(s); res(s, "the Scenario's trigger resolved"); zone(s, 'hand'); memo(s, km); next(s, 'draw'); zone(s, 'hand'); next(s, 'main1'); const ux = inHand(s, UX); L(s, ux, [U(s, 0, { m: [[0]], t: [ta] })]); ch(s, ux); stack_(s); topOf(s); res(s, "the Unicomplex's trigger resolved"); lib(s, 0, 3); zone(s, 'graveyard'); cast(s, 'Sky Diamond', 0, n(2, 'Island')); lands(s); res(s, 'Diamond resolved'); const sd = bf(s, 'Sky Diamond'); ch(s, sd); tryUse(s, 'Sky Diamond tapped for mana', sd, mana, 0, []);
    goto_(s, 9, 'main1'); goto_(s, 10, 'upkeep', [tryMode(s, 'Sensors a second time', [1], U(s, 0, { m: [[2]] }))]); stack_(s); topOf(s); res(s, "the Scenario's trigger resolved"); boards(s); memo(s, km); next(s, 'draw'); zone(s, 'hand'); next(s, 'main1'); lands(s); ch(s, sd); costs(s, ta); cast(s, ta, 0, [...n(2, 'Island'), 'Sky Diamond', UX]); s.show('Talrand cast'); lands(s); ch(s, sd); res(s, 'Talrand resolved'); ch(s, ta); lands(s);
  },
  'R12-079'() {
    const s = new S('R12-079', [{ battlefield: ['Furnace of Rath', ...n(3, 'Mountain')], hand: ['Wheel of Misfortune', 'Mountain', 'Mountain'], library: n(12, 'Mountain') }, { hand: n(4, 'Island'), library: n(12, 'Island') }], T8);
    cast(s, 'Wheel of Misfortune', 0, n(3, 'Mountain')); s.show('Wheel cast'); cntHands(s); res(s, 'Wheel resolved', [secret(s, 0, 5), secret(s, 1, 3)]); lives(s); cntHands(s); zones(s, 'graveyard'); zones(s, 'hand');
  },
  'R12-084'() {
    const s = new S('R12-084', [{ battlefield: n(2, 'Island'), hand: ['Undercity Sewers', PI], library: n(12, 'Island') }, { battlefield: [UH, ...n(3, 'Island')], hand: ['Arcane Signet', PT], library: n(12, 'Island') }], T8);
    const us = inHand(s, 'Undercity Sewers'), pi = inHand(s, PI), uh = bf(s, UH, 1); chosen(s, uh, 'number', 2); memo(s, uh); L(s, us); ch(s, us); stack_(s); res(s, 'surveil resolved', [U(s, 0, { t: ['Island'] })]); lib(s, 0, 2); zone(s, 'graveyard'); tryUse(s, 'the Sewers tapped for mana', us, mana, 0, [], [], { color: 'U' }); cntHands(s); cast(s, pi, 0, n(2, 'Island')); s.show('Image cast'); lands(s); stack_(s); res(s, "Uhura's trigger resolved"); cntHands(s); stack_(s); res(s, 'Image resolved', [U(s, 0, { t: [uh], num: [2] })]); ch(s, pi); memo(s, pi); boards(s); stack_(s);
    goto_(s, 9, 'main1'); cntHands(s); cast(s, 'Arcane Signet', 1, n(2, 'Island')); s.show('Signet cast'); stack_(s); down1(s, 'stack item', [], () => cntHands(s)); cast(s, PT, 1, ['Island'], [U(s, 1, { m: [[0]], t: [pi] })]); s.show('Theory cast'); stack_(s); topOf(s); down1(s, 'stack item', [], () => cntHands(s)); boards(s); zones(s, 'graveyard');
  },
  'R12-089'() {
    const WD = 'Waterfront District', s = new S('R12-089', [{ battlefield: [...n(2, 'Island'), 'Swamp'], hand: [WD, 'Sky Diamond'], library: n(12, 'Island') }, {}], T8);
    const wd = inHand(s, WD); L(s, wd); ch(s, wd); stack_(s); cast(s, 'Sky Diamond', 0, n(2, 'Island')); res(s, 'Diamond resolved'); const sd = bf(s, 'Sky Diamond'); ch(s, sd); lands(s); const draw = says(/"sacrifice|sacrifice/i); tryUse(s, "the District's draw ability in the turn it entered", wd, draw, 0, 'self'); tryUse(s, 'Sky Diamond tapped for mana', sd, mana, 0, []);
    goto_(s, 9, 'main1'); goto_(s, 10, 'main1'); ch(s, wd); ch(s, sd); lands(s); cntHands(s); tryUse(s, 'the District tapped for part of its own cost (Swamp, Island, Island, District)', wd, draw, 0, ['Swamp', ...n(2, 'Island'), WD]); use(s, wd, draw, 0, ['Swamp', 'Sky Diamond', ...n(2, 'Island')]); s.show('draw ability activated'); ch(s, wd); zone(s, 'graveyard'); lands(s); stack_(s); res(s, 'draw ability resolved'); cntHands(s); lands(s); ch(s, sd);
  },
  'R12-094'() {
    const s = new S('R12-094', [{ battlefield: ['Platinum Angel', RO, 'Shadowspear'] }, { battlefield: B10, hand: ['Lab Kill'] }], T8);
    const pa = bf(s, 'Platinum Angel'), ro = bf(s, RO), ss = bf(s, 'Shadowspear'); wear(s, ro, pa); wear(s, ss, pa); life(s, 0, -2); lives(s); lost(s); ch(s, pa); att(s, [pa]); lost(s); blk(s); dmg(s); lost(s); next(s, 'main2'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [U(s, 1, { t: [pa] })]); s.show('Kill cast'); res(s, 'Kill resolved'); lives(s); lost(s); look(s, pa, ro, ss); stack_(s); res(s, "the Orb's trigger resolved"); zone(s, 'graveyard'); lost(s); next(s, 'end'); stack_(s); zone(s, 'graveyard'); res(s, 'the delayed trigger resolved'); look(s, pa, ro, ss); lives(s); lost(s);
  },
  'R12-099'() {
    const s = new S('R12-099', [{ battlefield: [TA, ...n(3, 'Island')], hand: [RI, PT] }, { battlefield: ['Lab Ox'] }], T8);
    const ta = bf(s, TA), ox = bf(s, 'Lab Ox', 1); cast(s, RI, 0, n(2, 'Island'), [U(s, 0, { m: [[1]], t: [ta] })]); s.show('River cast'); stack_(s); down1(s, 'stack item', [], () => boards(s)); cast(s, PT, 0, ['Island'], [U(s, 0, { m: [[1]], t: [ta] })]); s.show('Theory cast'); stack_(s); down1(s, 'stack item', [], () => boards(s)); const dk = mineAll(s).find((i) => /Drake/.test(s.name(i))); next(s, 'beginning_of_combat'); tryAtt(s, 'Talrand and a Drake attack', [[ta, 1], [dk, 1]]); att(s, [ta]); tryBlk(s, 'Lab Ox blocks Talrand', [[ox, ta]]); blk(s); dmg(s); next(s, 'end'); ch(s, ta); goto_(s, 9, 'upkeep'); boards(s);
  },
  'R12-104'() {
    const s = new S('R12-104', [{ battlefield: ['Lab Ox', 'Shadowspear'] }, { battlefield: [RV, 'Mountain', 'Lab Bear'] }], T8);
    const ox = bf(s, 'Lab Ox'), rv = bf(s, RV, 1), be = bf(s, 'Lab Bear', 1); wear(s, bf(s, 'Shadowspear'), ox); fromEnd(s, 8, 0, 'upkeep'); stack_(s); topOf(s); res(s, "the Vortex's trigger resolved"); lives(s); ch(s, ox); att(s, [ox]); blk(s, [[be, ox]]); use(s, rv, other, 1, ['Mountain']); s.show('Vortex activated'); res(s, "the Vortex's ability resolved"); dmg(s, [U(s, 0, { div: () => 2 })]); boards(s); zones(s, 'graveyard'); goto_(s, 9, 'upkeep'); stack_(s); res(s, "the Vortex's trigger resolved"); lives(s); lands(s, 1); goto_(s, 9, 'main1'); goto_(s, 10, 'upkeep'); stack_(s); res(s, "the Vortex's trigger resolved"); lives(s); att(s, [ox]); blk(s); dmg(s);
  },
  'R12-109'() {
    const CH = "Archenemy's Charm", s = new S('R12-109', [{ battlefield: [OJ, TP, ...n(5, 'Swamp'), 'Island'], hand: [CH], library: n(12, 'Swamp') }, { battlefield: ['Lab Ox'] }], T8);
    const oj = bf(s, OJ), tp = bf(s, TP), ch_ = inHand(s, CH), ox = bf(s, 'Lab Ox', 1); animate(s, tp, ['Island', 'Swamp', 'Swamp']); cast(s, ch_, 0, n(3, 'Swamp'), [U(s, 0, { m: [[2]], t: [tp] })]); s.show('Charm cast'); lands(s); stack_(s); steps_(s); ch(s, tp); zones(s, 'exile'); zones(s, 'graveyard'); att(s, [tp]); tryBlk(s, 'Lab Ox blocks the Tar Pit', [[ox, tp]]); blk(s); dmg(s); goto_(s, 9, 'main1'); ch(s, tp);
    goto_(s, 10, 'upkeep'); ch(s, tp); stack_(s); res(s, 'the rebound trigger resolved', [tryTarget(s, 'the Tar Pit, now only a land, as the target', [tp], U(s, 0, { m: [[2]], t: [oj] }))]); stack_(s); topOf(s); lands(s); steps_(s); ch(s, oj); ch(s, tp); zones(s, 'exile'); zones(s, 'graveyard'); next(s, 'main1'); animate(s, tp, ['Island', 'Swamp', 'Swamp']); att(s, [tp, oj]); tryBlk(s, 'Lab Ox blocks the Tar Pit', [[ox, tp]]); tryBlk(s, 'Lab Ox blocks Ojer', [[ox, oj]]); blk(s); dmg(s); look(s, tp, oj);
  },
  'R12-114'() {
    const s = new S('R12-114', [{ battlefield: [VI, ...n(4, 'Swamp')], hand: [RE], graveyard: [OJ] }, { battlefield: B10, hand: ['Lab Kill'] }], T8);
    const vi = bf(s, VI), re = inHand(s, RE), oj = inz(s, OJ, 'graveyard'); counters(s, vi, '+1/+1', 3); ch(s, vi); cast(s, re, 0, n(4, 'Swamp')); s.show('Reliant cast'); stack_(s); res(s, 'Reliant resolved', [U(s, 0, { t: [oj] })]); stack_(s); topOf(s); res(s, "Reliant's trigger resolved"); ch(s, oj); ch(s, re); stack_(s); station(s, re, vi); s.show('station activated'); ch(s, vi); res(s, 'station resolved'); ch(s, re); station(s, re, oj); s.show('station activated'); ch(s, oj); res(s, 'station resolved'); ch(s, re);
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [U(s, 1, { t: [oj] }), U(s, 0, { m: [[0]] })]); s.show('Kill cast'); stack_(s); topOf(s); down1(s, 'stack item', [], () => { ch(s, vi); ch(s, oj); }); zones(s, 'exile'); zones(s, 'graveyard'); boards(s); next(s, 'beginning_of_combat'); tryAtt(s, 'the Reliant attacks Opp', [[re, 1]]);
  },
  'R12-119'() {
    const s = new S('R12-119', [{ battlefield: [RE, GT, ...n(4, 'Island')], hand: [SD], graveyard: [TA], library: n(12, 'Island') }, { battlefield: ['Lab Ox'] }], T8);
    const re = bf(s, RE), gt = bf(s, GT), sd = inHand(s, SD), ta = inz(s, TA, 'graveyard'), ox = bf(s, 'Lab Ox', 1); counters(s, re, 'charge', 9); ch(s, re); station(s, re, gt); s.show('station activated'); ch(s, gt); res(s, 'station resolved'); ch(s, re); att(s, [re]); ch(s, re); tryBlk(s, 'Lab Ox blocks the Reliant', [[ox, re]]); blk(s); dmg(s, [U(s, 0, { t: [ta] })]); stack_(s); topOf(s); res(s, "Reliant's trigger resolved"); ch(s, ta); next(s, 'main2'); costs(s, sd); cast(s, sd, 0, n(4, 'Island'), [U(s, 0, { m: [[0]] })]); s.show('Daze cast'); lands(s); stack_(s); steps_(s, [], () => boards(s)); zone(s, 'graveyard');
  },
  'R12-124'() {
    const s = new S('R12-124', [{ battlefield: [TP, VI, ...n(2, 'Island'), 'Swamp'] }, { battlefield: B10, hand: ['Lab Kill'] }, { battlefield: ['Lab Ox'] }], T8);
    const tp = bf(s, TP), vi = bf(s, VI), ox = bf(s, 'Lab Ox', 2); animate(s, tp, [...n(2, 'Island'), 'Swamp']); att(s, [[vi, 1], [tp, 2]]); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [U(s, 1, { t: [vi] }), U(s, 0, { m: [[1]] })]); s.show('Kill cast'); stack_(s); topOf(s); res(s, "Vision's trigger resolved"); phased(s); combat(s); stack_(s); res(s, 'Kill resolved'); zones(s, 'graveyard'); phased(s); who(s); tryBlk(s, 'Lab Ox blocks the Tar Pit', [[ox, tp]]); blk(s); dmg(s); goto_(s, 9, 'main1'); phased(s); goto_(s, 10, 'main1'); phased(s);
    goto_(s, 11, 'upkeep'); phased(s); ch(s, vi); ch(s, tp); goto_(s, 11, 'main1'); next(s, 'beginning_of_combat'); tryAtt(s, 'Vision attacks Opp in this turn', [[vi, 1]]);
  },
  'R12-129'() {
    const DG = 'Dreamshackle Geist', s = new S('R12-129', [{ battlefield: [DG, 'Lab Ox'] }, { battlefield: [VI, ...B10], hand: ['Lab Bolt'] }], T8);
    const dg = bf(s, DG), ox = bf(s, 'Lab Ox'), vi = bf(s, VI, 1); next(s, 'beginning_of_combat', [U(s, 0, { m: [[0]], t: [vi] })]); stack_(s); topOf(s); cast(s, 'Lab Bolt', 1, ['Mountain'], [U(s, 1, { m: [[0]], t: [dg] })]); s.show('Bolt cast'); stack_(s); down1(s, 'stack item', [], () => { ch(s, vi); ch(s, dg); }); zone(s, 'graveyard'); att(s, [ox]); tryBlk(s, 'Vision blocks Lab Ox', [[vi, ox]]); blk(s); dmg(s); goto_(s, 9, 'upkeep'); ch(s, vi);
  },
  'R12-134'() {
    const s = new S('R12-134', [{ battlefield: [DA, ...n(5, 'Mountain')], hand: [DT], library: ['Mountain', 'Lab Bear', ...n(8, 'Mountain')] }, { battlefield: [SI] }, {}, {}], T8);
    const da = bf(s, DA), dt = inHand(s, DT), mo = libTop(s), si = bf(s, SI, 1); life(s, 0, 0); lost(s); cast(s, dt, 0, n(5, 'Mountain')); lost(s); res(s, 'Tools resolved'); res(s, "Tools' trigger resolved", [U(s, 0, { t: [mo] })]); downs(s); zone(s, 'graveyard'); stack_(s); lands(s); equip(s, dt, 0, [], da, [mo]); s.show('equip activated'); zone(s, 'graveyard'); lands(s); res(s, 'equip resolved'); ch(s, da); att(s, [da]); blk(s, [[si, da]]); dmg(s); look(s, da, si); lost(s); dmg(s); look(s, da, si); zones(s, 'graveyard'); lost(s);
  },
  'R12-139'() {
    const s = new S('R12-139', [{ battlefield: ['The Vision', TP, ...n(3, 'Island'), ...n(2, 'Swamp')], hand: [TC] }, { battlefield: ['Lab Dragon', 'Lab Ox'] }], T8);
    const tv = bf(s, 'The Vision'), tp = bf(s, TP), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); animate(s, tp, [...n(2, 'Island'), 'Swamp']); att(s, [tv, tp]); look(s, tv, tp); tryBlk(s, 'Lab Ox blocks the Tar Pit', [[ox, tp]]); tryBlk(s, 'Lab Ox blocks The Vision', [[ox, tv]]); blk(s, [[dr, tv]]); cast(s, TC, 0, ['Island', 'Swamp'], [U(s, 0, { m: [[1], [0]], t: [dr] })]); s.show('Charm cast'); lands(s); stack_(s); down1(s, 'stack item', [], () => look(s, tv, dr)); who(s); dmg(s); look(s, tv, dr, tp); dmg(s); look(s, tv, dr, tp); zones(s, 'graveyard');
  },
  'R12-144'() {
    const s = new S('R12-144', [{ battlefield: [IA, ...n(2, 'Mountain')], hand: [CG] }, { battlefield: [SI, ...B10], hand: ['Lab Bear'], graveyard: ['Lab Dragon'] }], T8);
    const ia = bf(s, IA), cg = inHand(s, CG), si = bf(s, SI, 1), dr = inz(s, 'Lab Dragon', 'graveyard', 1); next(s, 'main2'); cast(s, cg, 0, n(2, 'Mountain')); s.show('Gatekeeper cast'); stack_(s); res(s, 'Gatekeeper resolved'); stack_(s); topOf(s); res(s, "the Gatekeeper's trigger resolved", [U(s, 0, { t: [dr] })]); lives(s); zones(s, 'exile'); goto_(s, 9, 'main1'); cast(s, 'Lab Bear', 1, n(2, 'Forest')); s.show('Bear cast'); stack_(s); steps_(s); boards(s); att(s, [si], 0); tryBlk(s, 'the Gatekeeper alone blocks the Sire', [[cg, si]]); blk(s, [[cg, si], [ia, si]]); stack_(s);
    dmg(s, [U(s, 1, { div: (l) => (/Ian|Gatekeeper/.test(l) ? 1 : 5) })]); look(s, si, ia, cg); zones(s, 'graveyard'); dmg(s); look(s, si); lives(s);
  },
  'R12-149'() {
    const DI = 'Descent into Avernus', s = new S('R12-149', [{ battlefield: [DI, 'Fireslinger'] }, {}], T8);
    const di = bf(s, DI), fs = bf(s, 'Fireslinger'); counters(s, di, 'descent', 2); life(s, 0, 7); life(s, 1, 5); fromEnd(s, 8, 0, 'upkeep'); ch(s, di); stack_(s); topOf(s); use(s, fs, other, 0, [], [U(s, 0, { t: ['p1'] })]); s.show('Fireslinger activated'); stack_(s); res(s, "Fireslinger's ability resolved"); lives(s); ch(s, di); stack_(s); res(s, "the Descent's trigger resolved"); lives(s); lost(s); ch(s, di); s.note(`runner: Treasures: ${s.t.players.map((p) => `${p.name} ${treas(s, p.seat).length}`).join(', ')}`); who(s); s.note(`runner: the table's phase is ${s.t.phase}; result on record: ${JSON.stringify(s.t.result ?? s.t.winner ?? s.snap?.over ?? null)}`);
  },
  'R12-154'() {
    const s = new S('R12-154', [{ battlefield: ['Midnight Clock', VI], hand: [SSD, 'Island', 'Island'], graveyard: n(3, 'Swamp'), library: n(30, 'Island') }, { battlefield: ['Lab Ox'] }], T8);
    cut(s, 0, 30); const mc = bf(s, 'Midnight Clock'), vi = bf(s, VI); counters(s, mc, 'hour', 11); fromEnd(s, 9, 1, 'upkeep'); stack_(s); ch(s, mc); res(s, "the Clock's hour trigger resolved"); ch(s, mc); stack_(s); topOf(s); cast(s, SSD, 0, ['Midnight Clock'], [U(s, 0, { m: [[0]], t: [vi] })]); s.show('Slip cast'); ch(s, mc); stack_(s); res(s, "Vision's trigger resolved"); ch(s, vi); stack_(s); res(s, 'Slip resolved'); phased(s); s.note(`runner: counters on Vision: ${JSON.stringify(s.t.cards[vi].counters)}`); zone(s, 'graveyard'); cntHands(s); stack_(s); res(s, "the Clock's last ability resolved"); cntHands(s); zone(s, 'graveyard'); zone(s, 'exile'); s.note(`runner: the Clock is in ${s.zoneOf(mc)}`);
    goto_(s, 9, 'main1'); goto_(s, 10, 'upkeep'); phased(s); ch(s, vi); stack_(s);
  },
  'R12-159'() {
    const s = new S('R12-159', [{ battlefield: ['Fireslinger', ...n(3, 'Mountain')], hand: [BC] }, { battlefield: [RV, 'Mountain', 'Lab Dragon'] }], T8);
    const fs = bf(s, 'Fireslinger'), bc = inHand(s, BC), rv = bf(s, RV, 1), dr = bf(s, 'Lab Dragon', 1); cast(s, bc, 0, ['Mountain']); s.show('Collar cast'); stack_(s); res(s, 'Collar resolved'); lives(s); stack_(s); equip(s, bc, 0, n(2, 'Mountain'), fs); res(s, 'equip resolved'); ch(s, fs); use(s, fs, other, 0, [], [U(s, 0, { t: [dr] })]); s.show('Fireslinger activated'); use(s, rv, other, 1, ['Mountain']); s.show('Vortex activated'); stack_(s); res(s, "the Vortex's ability resolved"); stack_(s); res(s, "Fireslinger's ability resolved"); lives(s); ch(s, dr); zones(s, 'graveyard'); goto_(s, 9, 'upkeep'); stack_(s); res(s, "the Vortex's trigger resolved"); lives(s);
  },
  'R12-164'() {
    const s = new S('R12-164', [{ battlefield: ['Lab Dragon', ...n(3, 'Island')], hand: [AA] }, { battlefield: ['Lab Dragon', 'Lab Bear', ...n(5, 'Swamp')], hand: [RD] }], T8);
    const my = bf(s, 'Lab Dragon'), dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 1); next(s, 'beginning_of_combat'); tryCast(s, 'Acrobatics with the counter mode alone', AA, 0, n(3, 'Island'), [U(s, 0, { m: [[0]] })]); cast(s, AA, 0, n(3, 'Island'), [U(s, 0, { m: [[1]], t: [[dr, be]] })]); s.show('Acrobatics cast'); lands(s); topOf(s); cast(s, RD, 1, n(5, 'Swamp'), [U(s, 1, { m: [[1]] })]); s.show('Rise cast'); stack_(s); res(s, 'Rise resolved'); boards(s); zones(s, 'graveyard'); stack_(s); res(s, 'Acrobatics resolved'); boards(s); att(s, [my]); tryBlk(s, "Opp's Lab Dragon, as it is, blocks", [[dr, my]]); blk(s); dmg(s); goto_(s, 9, 'upkeep'); boards(s);
  },
  'R12-169'() {
    const s = new S('R12-169', [{ battlefield: [TP, ...n(7, 'Island'), ...n(2, 'Swamp')], hand: [SSD, SD], library: n(12, 'Island') }, { battlefield: ['Lab Ox', ...B10], hand: ['Lab Kill', 'Lab No'] }], T8);
    const tp = bf(s, TP), ox = bf(s, 'Lab Ox', 1); animate(s, tp, [...n(2, 'Island'), 'Swamp']); att(s, [tp]); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [U(s, 1, { t: [tp] })]); s.show('Kill cast'); cast(s, SSD, 0, ['Island'], [U(s, 0, { t: [tp] })]); s.show('Slip cast'); cast(s, 'Lab No', 1, n(2, 'Island'), [U(s, 1, { t: [SSD] })]); s.show('No cast'); cast(s, SD, 0, [...n(4, 'Island'), 'Swamp'], [U(s, 0, { m: [[1]], t: ['Lab No'] })]); s.show('Daze cast'); lands(s); stack_(s); steps_(s, [], () => { phased(s); zones(s, 'graveyard'); }); s.note(`runner: counters on the Tar Pit: ${JSON.stringify(s.t.cards[tp].counters)}`); combat(s); next(s, 'main2'); lives(s); goto_(s, 9, 'main1'); phased(s);
    goto_(s, 10, 'upkeep'); phased(s); ch(s, tp); next(s, 'main1'); animate(s, tp, [...n(2, 'Island'), 'Swamp']); att(s, [tp]); tryBlk(s, 'Lab Ox blocks the Tar Pit', [[ox, tp]]); blk(s); dmg(s);
  },
  'R12-174'() {
    const SE = 'Sublime Epiphany', CT = 'Consuming Tide', s = new S('R12-174', [{ battlefield: ['Lab Ox', 'Lab Relic', ...n(4, 'Island')], hand: [CT, ...n(2, 'Island')], library: n(12, 'Island') }, { battlefield: ['Lab Dragon', ...n(6, 'Island')], hand: [SE, ...n(2, 'Island')], library: n(12, 'Island') }, { battlefield: ['Lab Bear', 'Lab Shrine'], hand: n(3, 'Forest') }, { battlefield: n(3, 'Forest'), hand: n(5, 'Forest') }], T8);
    const ox = bf(s, 'Lab Ox'), rl = bf(s, 'Lab Relic'), dr = bf(s, 'Lab Dragon', 1), sh = bf(s, 'Lab Shrine', 2); cast(s, CT, 0, n(4, 'Island')); s.show('Tide cast'); cast(s, SE, 1, n(6, 'Island'), [U(s, 1, { m: [[2, 3, 4]], t: [rl, dr, 'p1'] })]); s.show('Epiphany cast'); topOf(s); lands(s, 1); stack_(s); res(s, 'Epiphany resolved'); boards(s); cntHands(s); stack_(s); res(s, 'Tide resolved', [U(s, 0, { t: [ox] }), U(s, 1, { t: [dr] }), U(s, 2, { t: [sh] }), U(s, 3, {})]); boards(s); cntHands(s); zones(s, 'hand'); for (const p of s.t.players) lands(s, p.seat); zones(s, 'graveyard');
  },
  'R12-179'() {
    const s = new S('R12-179', [{ battlefield: ['Batterskull', ...n(11, 'Mountain')], hand: [MJ], graveyard: [SX] }, { battlefield: ['Lab Bear'] }], T8);
    const bs = bf(s, 'Batterskull'), sx = inz(s, SX, 'graveyard'), mj = inHand(s, MJ), ge = oldToken(s, 'Phyrexian Germ', ['B'], 0, 0); wear(s, bs, ge); ch(s, ge); use(s, sx, plain, 0, n(5, 'Mountain'), [U(s, 0, { t: [ge] })]); s.show('Brawler activated'); lands(s); zone(s, 'exile'); zone(s, 'graveyard'); stack_(s); res(s, "the Brawler's ability resolved"); ch(s, ge); use(s, mj, says(/discard/i), 0, n(3, 'Mountain')); s.show('Mjölnir activated'); zone(s, 'graveyard'); stack_(s); res(s, "Mjölnir's ability resolved"); boards(s); zones(s, 'graveyard'); att(s, [ge]); ch(s, ge); blk(s); dmg(s);
    next(s, 'main2'); use(s, bs, plain, 0, n(3, 'Mountain')); s.show('Batterskull activated'); lands(s); res(s, "Batterskull's ability resolved"); ch(s, ge); zone(s, 'hand'); zone(s, 'graveyard'); zone(s, 'exile');
  },
  'R12-184'() {
    const s = new S('R12-184', [{ battlefield: n(2, 'Mountain'), hand: [CG, 'Mountain'] }, { battlefield: n(10, 'Mountain'), hand: ['Batterskull'], graveyard: [SX] }, { battlefield: B10, hand: ['Lab Bear', 'Lab Rite'] }], T8);
    const cg = inHand(s, CG), mo = inHand(s, 'Mountain'), sx = inz(s, SX, 'graveyard', 1); cast(s, cg, 0, n(2, 'Mountain')); res(s, 'Gatekeeper resolved'); stack_(s); topOf(s); res(s, "the Gatekeeper's trigger resolved", [U(s, 0, { t: [sx] })]); zones(s, 'exile'); zones(s, 'graveyard'); L(s, mo); stack_(s); lives(s); goto_(s, 9, 'main1'); tryUse(s, "Opp uses the exiled Brawler's graveyard ability", sx, plain, 1, n(5, 'Mountain'), [U(s, 1, { t: [cg] })]); cast(s, 'Batterskull', 1, n(5, 'Mountain')); s.show('Batterskull cast'); stack_(s); steps_(s); boards(s);
    goto_(s, 10, 'main1'); cast(s, 'Lab Bear', 2, n(2, 'Forest')); s.show('Bear cast'); stack_(s); steps_(s); cast(s, 'Lab Rite', 2, n(2, 'Swamp')); s.show('Rite cast'); stack_(s); steps_(s); boards(s);
  },
  'R12-189'() {
    const s = new S('R12-189', [{ battlefield: n(5, 'Mountain'), hand: ['Spider-Punk', 'Chaos Warp'] }, { battlefield: [SX, ...B10], hand: ['Lab No'] }], T8);
    cut(s, 1, 0); const sp = inHand(s, 'Spider-Punk'), sx = bf(s, SX, 1); counters(s, sx, '+1/+1', 1, 1); tapd(s, sx); ch(s, sx); cast(s, sp, 0, n(2, 'Mountain')); res(s, 'Spider-Punk resolved', [U(s, 0, { opt: [/counter/i] })]); ch(s, sp); stack_(s); cast(s, 'Chaos Warp', 0, n(3, 'Mountain'), [U(s, 0, { t: [sx] })]); s.show('Warp cast'); cast(s, 'Lab No', 1, n(2, 'Island'), [U(s, 1, { t: ['Chaos Warp'] })]); s.show('No cast'); stack_(s); res(s, 'No resolved'); stack_(s); zones(s, 'graveyard'); res(s, 'Warp resolved', [U(s, undefined, {})]); boards(s); zones(s, 'graveyard'); lib(s, 1); cntHands(s); lost(s); stack_(s);
  },
  'R12-194'() {
    const EG = 'Elim Garak, Simple Tailor', s = new S('R12-194', [{ battlefield: [EG, 'Mystic Remora', ...n(3, 'Island')], hand: [AA], library: n(12, 'Island') }, { battlefield: ['Lab Ox', 'Island', 'Swamp'], hand: [TC], library: n(12, 'Island') }, {}, {}], T8);
    const re = bf(s, 'Mystic Remora'), ox = bf(s, 'Lab Ox', 1); counters(s, re, 'age', 1); their(s, 9, 1); cast(s, TC, 1, ['Island', 'Swamp'], [U(s, 1, { m: [[2]] })]); s.show('Charm cast'); stack_(s); res(s, "Remora's trigger resolved", [U(s, undefined, {})]); cntHands(s); lives(s); stack_(s); cast(s, AA, 0, n(3, 'Island'), [U(s, 0, { m: [[0, 1]], t: [[TC], [ox]] })]); s.show('Acrobatics cast'); lands(s); stack_(s); topOf(s); steps_(s); ch(s, ox); zones(s, 'graveyard'); ch(s, re);
    goto_(s, 10, 'main1'); ch(s, re); goto_(s, 11, 'main1'); ch(s, re); goto_(s, 12, 'upkeep'); stack_(s); res(s, 'cumulative upkeep resolved', [U(s, 0, { pay: n(2, 'Island') })]); ch(s, re); lands(s); lives(s);
  },
  'R12-199'() {
    const CT = 'Consuming Tide', s = new S('R12-199', [{ battlefield: [ER, 'Lab Relic', ...n(3, 'Island')], hand: ['Island', CT, 'Island'], library: n(12, 'Island') }, { battlefield: ['Lab Dragon', 'Lab Shrine'], hand: ['Forest'] }, { battlefield: ['Lab Ox', 'Lab Bear'], hand: n(2, 'Forest') }], T8);
    const er = bf(s, ER), is = inHand(s, 'Island'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 2); L(s, is, [U(s, 0, { m: [[0]], t: [dr] })]); stack_(s); topOf(s); res(s, 'landfall resolved'); ch(s, dr); cast(s, CT, 0, n(4, 'Island')); s.show('Tide cast'); lands(s); res(s, 'Tide resolved', [U(s, 0, { t: [er] }), U(s, 1, { t: [dr] }), U(s, 2, { t: [ox] })]); boards(s); cntHands(s); zones(s, 'hand'); att(s, [er]); tryBlk(s, 'the tapped Lab Dragon blocks the Raft-Steerer', [[dr, er]]); blk(s); dmg(s);
  },
  'R12-204'() {
    const HH = 'Hullbreaker Horror', AS = 'Arcane Signet', s = new S('R12-204', [{ battlefield: [HH, ...n(5, 'Island')], hand: [UH, RI], library: n(12, 'Island') }, { battlefield: ['Lab Relic'] }, { battlefield: n(4, 'Island'), hand: [AS] }], T8);
    const hh = bf(s, HH), uh = inHand(s, UH), rl = bf(s, 'Lab Relic', 1), as = inHand(s, AS, 2); cast(s, uh, 0, n(3, 'Island'), [tryMode(s, "the Horror's return-a-spell mode with only your own spell on the stack", [0], U(s, 0, { m: [[1]], t: [rl] }))]); s.show('Uhura cast'); stack_(s); topOf(s); res(s, "the Horror's trigger resolved"); zones(s, 'hand'); res(s, 'Uhura resolved', [U(s, 0, { num: [2] })]); ch(s, uh); memo(s, uh); goto_(s, 9, 'main1'); goto_(s, 10, 'main1'); cntHands(s); cast(s, as, 2, n(2, 'Island')); s.show('Signet cast'); stack_(s); res(s, "Uhura's trigger resolved"); cntHands(s); stack_(s);
    cast(s, RI, 0, n(2, 'Island'), [U(s, 0, { m: [[1], [0]], t: [hh, AS] })]); s.show('River cast'); lands(s); stack_(s); steps_(s, [], () => zone(s, 'hand', 2)); ch(s, hh); lands(s, 2); cast(s, as, 2, n(2, 'Island')); s.show('Signet cast again'); stack_(s); steps_(s); ch(s, as); boards(s);
  },
  'R12-209'() {
    const s = new S('R12-209', [{ battlefield: [DA, ...n(5, 'Mountain')], hand: [T45] }, { battlefield: ['Lab Dragon'] }], T8);
    const da = bf(s, DA), t45 = inHand(s, T45), dr = bf(s, 'Lab Dragon', 1); cast(s, t45, 0, n(2, 'Mountain')); res(s, 'Armor resolved'); stack_(s); res(s, "the Armor's enters trigger resolved"); people(s); equip(s, t45, 0, n(3, 'Mountain'), da); res(s, 'equip resolved'); ch(s, da); att(s, [da]); blk(s); dmg(s); ch(s, da); goto_(s, 9, 'main1'); goto_(s, 10, 'upkeep'); lands(s); ch(s, da); stack_(s); res(s, "the Armor's upkeep trigger resolved", [U(s, 0, { opt: [/lifelink/i] })]); ch(s, da); people(s); next(s, 'main1'); att(s, [da]); blk(s, [[dr, da]]); dmg(s); ch(s, da); zones(s, 'graveyard');
  },
  'R12-214'() {
    const s = new S('R12-214', [{ battlefield: ['Mountain'], hand: [RL] }, { battlefield: [TA, T45, 'Lab Ox', ...n(3, 'Island')] }, {}, {}], T8);
    const ta = bf(s, TA, 1), t45 = bf(s, T45, 1), ox = bf(s, 'Lab Ox', 1); wear(s, t45, ta, 1); tapd(s, ta); energy(s, 2, 1); ch(s, ta); fromEnd(s, 9, 1, 'upkeep'); ch(s, ta); people(s); stack_(s); topOf(s); tryCast(s, 'Red Elemental Blast in counter mode', RL, 0, ['Mountain'], [U(s, 0, { m: [[0]] })]); cast(s, RL, 0, ['Mountain'], [tryTarget(s, 'the Armor as the target', [t45], U(s, 0, { m: [[1]], t: [ta] }))]); s.show('Blast cast'); stack_(s); res(s, 'Blast resolved'); boards(s); zones(s, 'graveyard'); stack_(s); res(s, "the Armor's trigger resolved", [U(s, 1, { opt: [/lifelink/i] })]); people(s); boards(s);
    next(s, 'main1'); lands(s, 1); equip(s, t45, 1, n(3, 'Island'), ox); s.show('equip activated'); lands(s, 1); res(s, 'equip resolved'); ch(s, ox); people(s); stack_(s);
  },
  'R12-219'() {
    const AE = 'Aetherspouts', s = new S('R12-219', [{ battlefield: [OJ, ER, ...n(5, 'Island')], hand: [AE], library: n(12, 'Island') }, { battlefield: ['Lab Dragon', 'Lab Ox', 'Lab Bear', ...B10], hand: ['Lab Kill'] }], T8);
    const oj = bf(s, OJ), ae = inHand(s, AE), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1); their(s, 9, 1); att(s, [dr, ox], 0); cast(s, ae, 0, n(5, 'Island')); s.show('Aetherspouts cast'); lands(s); stack_(s); res(s, "Ojer's trigger resolved"); stack_(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [U(s, 1, { t: [oj] })]); s.show('Kill cast'); res(s, 'Kill resolved'); stack_(s); topOf(s); res(s, "Ojer's death trigger resolved", [U(s, 0, { m: [[0]], t: [be] })]); ch(s, oj); memo(s, oj); stack_(s); topOf(s); res(s, 'landfall resolved'); ch(s, be); stack_(s);
    res(s, 'Aetherspouts resolved', [[/[\s\S]/, topOrBottom(s, /Dragon/), 1, true]]); lib(s, 1); boards(s); zone(s, 'exile'); zone(s, 'graveyard'); combat(s); next(s, 'main2'); lives(s); goto_(s, 10, 'upkeep'); stack_(s); topOf(s); res(s, 'the rebound trigger resolved', [U(s, 0, { no: /cast/i })]); zone(s, 'exile'); zone(s, 'graveyard'); offered(s, ae); goto_(s, 11, 'main1'); goto_(s, 12, 'upkeep'); stack_(s); zone(s, 'exile');
  },
});
