// @ts-nocheck
/** Audit round 9, chunk 5: transcripts of the described plays. `npx tsx <this file> R9-005 …` plays some, without ids all. */
import { Stage, play, STOCK, n, bf, perms, seenBy, topSeen, offered } from '../runnerKit';
import { STEPS } from '@/game/types';
import { altCosts } from '../../../engine/altCosts';
import { autoPayment } from '../../../engine/manaSources';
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

play({
  'R9-005'() {
    const s = new S('R9-005', [{ battlefield: ['Shark Typhoon', ...n(5, 'Island'), ...n(4, 'Swamp')], hand: [VI, AV], library: [...n(20, 'Island'), 'Sol Ring'] }, { battlefield: ['Mountain'], hand: [LB] }], T8);
    cut(s, 0, 21); const vi = inHand(s, VI), av = inHand(s, AV); cast(s, vi, 0, n(4, 'Island')); s.show('Vision cast'); stack_(s); res(s, 'Vision resolved'); boards(s); costs(s, av); cast(s, av, 0, ['Island', ...n(4, 'Swamp')], [U(s, 0, { m: [[0, 1]], t: ['p0'] })]); s.show('Avarice cast'); lands(s); stack_(s); topOf(s); res(s, "Shark Typhoon's trigger resolved"); boards(s); stack_(s); const sh = mineAll(s).find((i) => /Shark/.test(s.name(i)) && s.t.cards[i].isToken);
    cast(s, LB, 1, ['Mountain'], [U(s, undefined, { m: [[0]], t: [sh] })]); s.show('Bolt cast'); stack_(s); topOf(s); res(s, "Vision's trigger resolved"); ch(s, vi); res(s, 'Bolt resolved'); boards(s); stack_(s); res(s, 'Avarice resolved', [U(s, 0, { t: ['Sol Ring'] })]); lives(s); zone(s, 'hand'); zone(s, 'graveyard'); lib(s); cntHands(s);
  },
  'R9-010'() {
    const CI = "Chandra's Incinerator", s = new S('R9-010', [{ battlefield: ['Orcish Artillery', ...n(4, 'Mountain')], hand: [CI], library: n(6, 'Mountain') }, { battlefield: ['Lab Ox', 'Lab Bear'], library: n(6, 'Island') }], T8);
    const oa = bf(s, 'Orcish Artillery'), ci = inHand(s, CI), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1); costs(s, ci); sheet(s, ci); tryCast(s, 'Incinerator before any damage, the four Mountains tapped for it by hand whatever the pay sheet says', ci, 0, n(4, 'Mountain')); use(s, oa, other, 0, [], [U(s, 0, { t: ['p1'] })]); res(s, "Artillery's ability resolved"); lives(s); sheet(s, ci); costs(s, ci); cast(s, ci, 0, n(4, 'Mountain')); s.show('Incinerator cast'); lands(s); res(s, 'Incinerator resolved'); ch(s, ci); goto_(s, 9, 'main1'); goto_(s, 10, 'main1'); use(s, oa, other, 0, [], [U(s, 0, { t: ['p1'] })]); res(s, "Artillery's ability resolved", [U(s, 0, { t: [be] })]); lives(s); stack_(s); topOf(s); res(s, "Incinerator's trigger resolved"); look(s, ox, be); stack_(s); lives(s); zones(s, 'graveyard');
  },
  'R9-015'() {
    const s = new S('R9-015', [{ battlefield: [SH, OJ, ...n(2, 'Island')], hand: ['Mystic Remora', 'Brainstorm'], library: n(20, 'Island') }, { battlefield: ['Island'], hand: ['Sol Ring'] }, { battlefield: n(5, 'Island'), hand: ['Sol Ring'] }, {}], T8);
    const re = inHand(s, 'Mystic Remora'), br = inHand(s, 'Brainstorm'), incs = () => { const l = mineAll(s).filter((i) => /Incubator/.test(s.name(i))); s.note(`runner: Incubator tokens: ${l.length}`); look(s, ...l); }, two_ = { t: [['Island', 'Island']] }; cast(s, re, 0, ['Island']); s.show('Remora cast'); stack_(s); down1(s, 'stack item', [], incs); cast(s, br, 0, ['Island'], [U(s, 0, { order: [/Seedshark/, /Ojer/] })]); s.show('Brainstorm cast'); stack_(s); down1(s, 'stack item', [U(s, 0, two_)], () => { incs(); cntHands(s); }); zone(s, 'graveyard'); zone(s, 'exile');
    goto_(s, 9, 'main1'); cntHands(s); cast(s, 'Sol Ring', 1, ['Island']); s.show("Opp's Sol Ring cast"); stack_(s); down1(s, 'stack item', [U(s, undefined, {})], () => cntHands(s)); goto_(s, 10, 'main1'); cntHands(s); cast(s, 'Sol Ring', 2, ['Island']); stack_(s); down1(s, 'stack item', [U(s, undefined, { pay: n(4, 'Island') })], () => cntHands(s)); lands(s, 2); goto_(s, 11, 'main1');
    goto_(s, 12, 'upkeep', [U(s, 0, { order: [/Brainstorm|rebound/i, /Remora/] })]); stack_(s); lands(s); cntHands(s); res(s, 'cumulative upkeep resolved', [U(s, 0, { pay: ['Island'] })]); ch(s, re); lands(s); stack_(s); res(s, 'the rebound trigger resolved', [U(s, 0, {})]); stack_(s); topOf(s); lands(s); down1(s, 'stack item', [U(s, 0, two_)], () => { incs(); cntHands(s); }); zone(s, 'graveyard'); zone(s, 'exile'); zone(s, 'hand'); incs(); who(s);
  },
  'R9-020'() {
    const CI = "Chandra's Incinerator", s = new S('R9-020', [{ battlefield: ['Fireslinger', 'Batterskull', ...n(5, 'Mountain')], hand: [CI], library: n(6, 'Mountain') }, { battlefield: ['Lab Elf'] }, { battlefield: ['Lab Bear'] }], T8);
    const fs = bf(s, 'Fireslinger'), ci = inHand(s, CI), el = bf(s, 'Lab Elf', 1), be = bf(s, 'Lab Bear', 2); wear(s, bf(s, 'Batterskull'), fs); ch(s, fs); att(s, [fs], 1); ch(s, fs); blk(s); dmg(s); ch(s, fs); next(s, 'main2'); costs(s, ci); sheet(s, ci); tryCast(s, 'Incinerator after combat, the five Mountains tapped for it by hand whatever the pay sheet says', ci, 0, n(5, 'Mountain')); use(s, fs, other, 0, [], [U(s, 0, { t: ['p2'] })]); res(s, "Fireslinger's ability resolved"); lives(s); ch(s, fs); sheet(s, ci); costs(s, ci); cast(s, ci, 0, n(5, 'Mountain')); s.show('Incinerator cast'); lands(s); res(s, 'Incinerator resolved'); ch(s, ci);
    goto_(s, 9, 'main1'); goto_(s, 10, 'main1'); goto_(s, 11, 'main1'); ch(s, fs); use(s, fs, other, 0, [], [U(s, 0, { t: ['p1'] })]); res(s, "Fireslinger's ability resolved", [U(s, 0, { t: [el] })]); lives(s); stack_(s); topOf(s); res(s, "Incinerator's trigger resolved"); lives(s); look(s, el, be); stack_(s); zones(s, 'graveyard');
  },
  'R9-025'() {
    const MS = 'Metallurgic Summonings', s = new S('R9-025', [{ battlefield: [GT, OJ, ...n(6, 'Island')], hand: [MS, CD], library: n(12, 'Island') }, { battlefield: ['Lab Dragon'] }], T8);
    const ms = inHand(s, MS), cd = inHand(s, CD), dr = bf(s, 'Lab Dragon', 1); costs(s, ms); costs(s, cd); cast(s, ms, 0, n(4, 'Island')); s.show('Summonings cast'); lands(s); stack_(s); res(s, 'Summonings resolved'); boards(s); cast(s, cd, 0, n(2, 'Island'), [U(s, 0, { m: [[1]], t: [dr], order: [/Ojer/, /Summonings/] })]); s.show('Directive cast'); lands(s); stack_(s); down1(s, 'stack item', [], () => { boards(s); cntHands(s); }); zone(s, 'graveyard'); zone(s, 'exile'); goto_(s, 9, 'upkeep'); ch(s, dr); goto_(s, 9, 'main1');
    goto_(s, 10, 'upkeep'); stack_(s); topOf(s); lands(s); cntHands(s); res(s, 'the rebound trigger resolved', [U(s, 0, { m: [[1]], t: [dr] })]); lands(s); stack_(s); down1(s, 'stack item', [], () => { boards(s); cntHands(s); }); ch(s, dr); zone(s, 'graveyard'); zone(s, 'exile');
  },
  'R9-030'() {
    const s = new S('R9-030', [{ battlefield: [T45, ...n(5, 'Mountain')], command: [DD], hand: ['Acidic Soil'], library: n(6, 'Mountain') }, { battlefield: n(6, 'Island') }], T8);
    const dd = cmd(s); wear(s, bf(s, T45), dd); tapd(s, dd); for (const i of perms(s, 'Mountain')) tapd(s, i); energy(s, 2); s.note('runner: the Mountains are put tapped too, so that the untap step shows on them'); fromEnd(s, 8, 0, 'upkeep'); lands(s); ch(s, dd); people(s); stack_(s); res(s, "the Armor's trigger resolved", [U(s, 0, { opt: [/lifelink/i] })]); ch(s, dd); people(s); next(s, 'main1'); cast(s, 'Acidic Soil', 0, n(3, 'Mountain')); lands(s); lands(s, 1); res(s, 'Soil resolved', [U(s, 0, { t: ['p1'] })]); lives(s); stack_(s); topOf(s); res(s, "Daredevil's trigger resolved"); lives(s); stack_(s); people(s);
  },
  'R9-035'() {
    const ER = 'Elven Raft-Steerer', s = new S('R9-035', [{ battlefield: [ER, ...n(2, 'Island'), 'Swamp'], hand: [TP, 'Swamp'], library: n(6, 'Island') }, { battlefield: ['Lab Dragon', 'Lab Bear'] }], T8);
    const tp = inHand(s, TP), sw = inHand(s, 'Swamp'), dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 1); L(s, tp, [U(s, 0, { m: [[0]], t: [dr] })]); ch(s, tp); stack_(s); topOf(s); res(s, 'landfall resolved'); ch(s, dr); goto_(s, 9, 'upkeep'); ch(s, dr); goto_(s, 9, 'main1'); goto_(s, 10, 'main1'); use(s, tp, says(/"becomes"/), 0, [...n(2, 'Island'), bf(s, 'Swamp')]); lands(s); stack_(s); res(s, "Tar Pit's ability resolved"); ch(s, tp); stack_(s); att(s, [tp]); tryBlk(s, 'Lab Bear blocks Tar Pit', [[be, tp]]); blk(s); dmg(s); next(s, 'main2'); ch(s, tp);
    L(s, sw, [U(s, 0, { m: [[1]], t: [tp] })]); stack_(s); topOf(s); res(s, 'landfall resolved'); ch(s, tp); use(s, tp, mana, 0, [], [], { color: 'B' }); float(s); ch(s, tp);
  },
  'R9-040'() {
    const PH = 'Phenomenon Investigators', DL = 'Drown in the Loch', s = new S('R9-040', [{ battlefield: [...n(7, 'Island'), ...n(3, 'Swamp')], hand: [PH, GH], graveyard: [DL] }, { battlefield: n(2, 'Swamp'), hand: [IG], graveyard: n(2, 'Lab Relic') }, { battlefield: [GT, ...n(2, 'Swamp')], hand: [IG] }], T8);
    const ph = inHand(s, PH), gh = inHand(s, GH), dl = inz(s, DL, 'graveyard'), ge = bf(s, GT, 2); cast(s, ph, 0, [...n(3, 'Swamp'), 'Island']); lands(s); res(s, 'Investigators resolved', [U(s, 0, { opt: [/Believe/] })]); ch(s, ph); memo(s, ph); stack_(s); goto_(s, 9, 'main1'); lands(s); cast(s, inHand(s, IG, 1), 1, n(2, 'Swamp'), [U(s, 1, { t: [ph] })]); s.show('Grasp cast'); cast(s, gh, 0, n(6, 'Island')); s.show('Gearhulk cast'); lands(s); stack_(s); res(s, 'Gearhulk resolved', [U(s, 0, { t: [dl] })]); stack_(s); topOf(s);
    zones(s, 'graveyard'); res(s, "Gearhulk's trigger resolved", [U(s, 0, { m: [[0]], t: [IG] })]); stack_(s); topOf(s); lands(s); res(s, 'Drown resolved'); lives(s); zones(s, 'graveyard'); zones(s, 'exile'); look(s, ph, ge); stack_(s); who(s); const gc = inHand(s, IG, 2); costs(s, gc, 2); cast(s, gc, 2, undefined, [U(s, 2, { t: [gh] })]); s.show("Cara's Grasp cast"); res(s, "Cara's Grasp resolved"); lives(s); zone(s, 'graveyard'); stack_(s); res(s, "Investigators' trigger resolved"); boards(s); stack_(s);
  },
  'R9-045'() {
    const s = new S('R9-045', [{ battlefield: ['Midnight Clock', GR, ...n(2, 'Island')], hand: n(2, 'Island'), graveyard: n(3, 'Island'), library: n(20, 'Island') }, { battlefield: ['Lab Dragon'] }], T8);
    cut(s, 0, 20); const mc = bf(s, 'Midnight Clock'), dr = bf(s, 'Lab Dragon', 1); counters(s, mc, 'hour', 10); fromEnd(s, 9, 1, 'upkeep'); stack_(s); res(s, "the Clock's upkeep trigger resolved"); ch(s, mc); use(s, mc, other, 0, ['Island', 'Island', 'Midnight Clock']); s.show('the Clock activated'); lands(s); ch(s, mc); res(s, "the Clock's ability resolved"); ch(s, mc); stack_(s); topOf(s); cntHands(s); res(s, "the Clock's last ability resolved", [U(s, 0, { m: [[1]], t: [dr] })]); s.note(`runner: the Clock is in ${s.zoneOf(mc)}`); cntHands(s); zone(s, 'graveyard'); stack_(s); topOf(s); who(s);
    res(s, "Graviton's trigger resolved"); ch(s, dr); stack_(s); who(s); next(s, 'beginning_of_combat'); ch(s, dr); tryAtt(s, 'Lab Dragon attacks You', [[dr, 0]]);
  },
  'R9-050'() {
    const UX = 'The Unicomplex', s = new S('R9-050', [{ battlefield: [JI, 'Lab Bear', ...n(2, 'Swamp')], hand: [UX], library: n(6, 'Swamp') }, { battlefield: ['Lab Ox'] }], T8);
    const ji = bf(s, JI), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox', 1), ux = inHand(s, UX); equip(s, ji, 0, n(2, 'Swamp'), be); res(s, 'equip resolved'); ch(s, ji); att(s, [be]); blk(s, [[ox, be]]); dmg(s); look(s, ji, ox, be); stack_(s); res(s, "Jitte's trigger resolved"); ch(s, ji); use(s, ji, says(/"remove_counters"/), 0, [], [U(s, 0, { m: [[1]], t: [ox] })]); s.show('Jitte activated'); topOf(s); res(s, "Jitte's ability resolved"); zones(s, 'graveyard'); ch(s, ji); next(s, 'main2');
    L(s, ux, [U(s, 0, { m: [[0]], t: [be] })]); ch(s, ux); lands(s); stack_(s); topOf(s); res(s, "the Unicomplex's trigger resolved"); lib(s, 0, 3); zone(s, 'hand'); zone(s, 'graveyard'); use(s, ji, says(/"remove_counters"/), 0, [], [U(s, 0, { m: [[2]] })]); res(s, "Jitte's ability resolved"); lives(s); ch(s, ji);
  },
  'R9-055'() {
    const DT = 'Dissection Tools', s = new S('R9-055', [{ battlefield: [EI, ...n(6, 'Mountain')], hand: [DT, LB], library: ['Fireslinger', 'Batterskull', ...n(6, 'Mountain')] }, { battlefield: ['Island'], hand: ['Sol Ring'] }, {}], T8);
    const ei = bf(s, EI), dt = inHand(s, DT), fs = libTop(s); cast(s, dt, 0, n(5, 'Mountain')); s.show('Tools cast'); stack_(s); res(s, 'Tools resolved'); stack_(s); res(s, "Tools' trigger resolved", [U(s, 0, { t: [fs] })]); downs(s); ch(s, dt); zone(s, 'graveyard'); stack_(s); lives(s); seenBy(s, fs, 0); seenBy(s, fs, 1); equip(s, dt, 0, [], ei, [fs]); s.show('equip activated'); zone(s, 'graveyard'); stack_(s); lands(s); res(s, 'equip resolved'); look(s, ei, dt); zone(s, 'graveyard'); cast(s, LB, 0, ['Mountain'], [U(s, 0, { t: ['p2'] })]); s.show('Bolt cast'); down1(s, 'stack item', [], () => lives(s));
    goto_(s, 9, 'main1'); cast(s, 'Sol Ring', 1, ['Island']); stack_(s); down1(s, 'stack item', [], () => lives(s)); boards(s);
  },
  'R9-060'() {
    const DS = 'Deflecting Swat', s = new S('R9-060', [{ battlefield: [T45], command: [DD], hand: [DS] }, { battlefield: ['Lab Dragon', ...n(2, 'Swamp')], hand: [IG] }], T8);
    const dd = cmd(s), ds = inHand(s, DS), dr = bf(s, 'Lab Dragon', 1); wear(s, bf(s, T45), dd); tapd(s, dd); energy(s, 1); fromEnd(s, 8, 0, 'upkeep'); ch(s, dd); people(s); stack_(s); topOf(s); cast(s, IG, 1, n(2, 'Swamp'), [U(s, 1, { t: [dd] })]); s.show('Grasp cast'); costs(s, ds); cast(s, ds, 0, [], [U(s, 0, { t: [IG] })], otherWay(s, ds)); s.show('Swat cast'); stack_(s); topOf(s); res(s, 'Swat resolved', [U(s, 0, { t: [dr] })]); stack_(s); topOf(s); res(s, 'Grasp resolved'); lives(s); zones(s, 'graveyard'); stack_(s); ch(s, dd); res(s, "the Armor's trigger resolved", [U(s, 0, { opt: [/trample/i] })]); ch(s, dd); people(s); lives(s);
  },
  'R9-065'() {
    const SE = 'Sublime Epiphany', OS = 'Ominous Seas', s = new S('R9-065', [{ battlefield: [OS, 'Lab Bear', ...n(6, 'Island')], hand: [SE, 'Mystic Sanctuary'], library: n(8, 'Island') }, { battlefield: ['Lab Dragon', ...n(2, 'Swamp')], hand: [IG] }], T8);
    const os = bf(s, OS), be = bf(s, 'Lab Bear'), se = inHand(s, SE), ms = inHand(s, 'Mystic Sanctuary'), dr = bf(s, 'Lab Dragon', 1); counters(s, os, 'foreshadow', 7); their(s, 9, 1); cast(s, IG, 1, n(2, 'Swamp'), [U(s, 1, { t: [be] })]); s.show('Grasp cast'); cast(s, se, 0, n(6, 'Island'), [U(s, 0, { m: [[0, 2, 3, 4]], t: [IG, dr, be, 'p0'] })]); s.show('Epiphany cast'); lands(s); topOf(s); res(s, 'Epiphany resolved'); lives(s); boards(s); zones(s, 'hand'); zones(s, 'graveyard'); ch(s, os); stack_(s); res(s, "Seas' trigger resolved"); ch(s, os); who(s);
    use(s, os, says(/"remove_counters"/), 0, []); ch(s, os); stack_(s); res(s, "Seas' ability resolved"); boards(s); goto_(s, 10, 'upkeep'); goto_(s, 10, 'draw'); stack_(s); ch(s, os); goto_(s, 10, 'main1'); ch(s, os); zone(s, 'hand'); L(s, ms, [U(s, 0, { t: [se] })]); ch(s, ms); stack_(s); res(s, "Sanctuary's trigger resolved", [U(s, 0, {})]); lib(s, 0, 3); zone(s, 'graveyard'); ch(s, os); stack_(s);
  },
  'R9-070'() {
    const HP = 'Hell to Pay', s = new S('R9-070', [{ battlefield: n(5, 'Island'), hand: [UH, 'Counterspell'], library: n(6, 'Island') }, { battlefield: n(3, 'Swamp'), hand: ['Exsanguinate'] }, { battlefield: n(2, 'Mountain'), hand: [HP] }], T8);
    const uh = inHand(s, UH), ex = inHand(s, 'Exsanguinate', 1), hp = inHand(s, HP, 2); cast(s, uh, 0, n(3, 'Island')); s.show('Uhura cast'); res(s, 'Uhura resolved', [[/number/i, tryNumber(s, 11, 2), 0]]); memo(s, uh); stack_(s); goto_(s, 9, 'main1'); cntHands(s); cast(s, ex, 1, n(3, 'Swamp'), [U(s, 1, { num: [1] })], { x: 1 }); s.show('Exsanguinate cast'); lands(s, 1); stack_(s); topOf(s); res(s, 'Exsanguinate resolved'); lives(s); cntHands(s); goto_(s, 10, 'main1'); cast(s, hp, 2, n(2, 'Mountain'), [U(s, 2, { num: [1], t: [uh] })], { x: 1 }); s.show('Hell to Pay cast'); lands(s, 2); stack_(s);
    cast(s, 'Counterspell', 0, n(2, 'Island'), [U(s, 0, { t: [HP] })]); s.show('Counterspell cast'); stack_(s); down1(s, 'stack item', [], () => cntHands(s)); boards(s); zones(s, 'graveyard'); zone(s, 'hand'); lives(s);
  },
  'R9-075'() {
    const ER = 'Elven Raft-Steerer', s = new S('R9-075', [{ battlefield: n(2, 'Island'), hand: [PI, 'Waterfront District'] }, { battlefield: [ER], hand: ['Island'] }], T8);
    const pi = inHand(s, PI), wd = inHand(s, 'Waterfront District'), er = bf(s, ER, 1), is = inHand(s, 'Island', 1); cast(s, pi, 0, n(2, 'Island')); res(s, 'Image resolved', [U(s, 0, { t: [er] })]); ch(s, pi); stack_(s); L(s, wd, [U(s, 0, { m: [[0]], t: [er] })]); ch(s, wd); stack_(s); topOf(s); res(s, 'landfall resolved'); ch(s, er); tryUse(s, 'tap Waterfront District for mana this turn', wd, mana, 0, [], [], { color: 'U' }); goto_(s, 9, 'main1'); ch(s, er); L(s, is, [U(s, undefined, { m: [[0]], t: [pi] })]); stack_(s); res(s, 'top of the stack resolved'); zone(s, 'graveyard'); seenBy(s, pi, 0); stack_(s); res(s, "Opp's landfall done"); boards(s); zones(s, 'graveyard');
  },
  'R9-080'() {
    const s = new S('R9-080', [{ battlefield: ['Lab Bear', 'Ankh of Mishra', ...n(5, 'Mountain')], command: [DD], hand: [MJ, 'Mountain'] }, { battlefield: ['Lab Ox'], hand: ['Island'] }, {}, {}], T8);
    const dd = cmd(s), be = bf(s, 'Lab Bear'), mj = inHand(s, MJ), mo = inHand(s, 'Mountain'), ox = bf(s, 'Lab Ox', 1), is = inHand(s, 'Island', 1); cast(s, mj, 0, n(4, 'Mountain')); lands(s); res(s, 'Mjölnir resolved', [U(s, 0, { t: [ox] })]); stack_(s); topOf(s); res(s, "Mjölnir's trigger resolved"); zone(s, 'graveyard', 1); tryUse(s, 'equip Mjölnir to Lab Bear', mj, kw('equip'), 0, ['Mountain'], [U(s, 0, { t: [be] })]); equip(s, mj, 0, ['Mountain'], dd); res(s, 'equip resolved'); look(s, mj, dd); lands(s);
    L(s, mo); stack_(s); res(s, "Ankh's trigger resolved", [U(s, 0, { t: ['p2'] })]); lives(s); stack_(s); topOf(s); res(s, "Daredevil's trigger resolved"); lives(s); goto_(s, 9, 'main1'); L(s, is); stack_(s); res(s, "Ankh's trigger resolved"); lives(s); stack_(s);
  },
  'R9-085'() {
    const s = new S('R9-085', [{ battlefield: [...n(3, 'Island'), ...n(2, 'Swamp')], hand: [UH, IG], library: n(8, 'Island') }, { battlefield: [OJ, 'Island'], hand: ['Brainstorm'], library: n(12, 'Island') }], T8);
    const uh = inHand(s, UH), oj = bf(s, OJ, 1), br = inHand(s, 'Brainstorm', 1), back = { t: [['Island', 'Island']] }; cast(s, uh, 0, n(3, 'Island')); res(s, 'Uhura resolved', [U(s, 0, { num: [1] })]); memo(s, uh); goto_(s, 9, 'main1'); cntHands(s); cast(s, br, 1, ['Island']); s.show('Brainstorm cast'); stack_(s); down1(s, 'stack item', [U(s, 1, back)], () => cntHands(s)); zones(s, 'exile'); zones(s, 'graveyard'); cast(s, IG, 0, n(2, 'Swamp'), [U(s, 0, { t: [oj] })]); res(s, 'Grasp resolved'); lives(s); stack_(s); res(s, "Ojer's trigger resolved"); ch(s, oj); memo(s, oj); lands(s, 1);
    goto_(s, 10, 'main1'); cntHands(s); ch(s, oj); goto_(s, 11, 'upkeep'); ch(s, oj); stack_(s); topOf(s); res(s, 'the rebound trigger resolved', [U(s, 1, {})]); s.show('Brainstorm cast from exile'); lands(s, 1); stack_(s); down1(s, 'stack item', [U(s, 1, back)], () => cntHands(s)); zones(s, 'graveyard'); zones(s, 'exile'); lives(s);
  },
  'R9-090'() {
    const s = new S('R9-090', [{ battlefield: n(3, 'Island'), hand: [PI, 'Brainstorm'], library: n(12, 'Island') }, { battlefield: [OJ] }, { battlefield: ['Mountain'], hand: [LB] }], T8);
    const pi = inHand(s, PI), br = inHand(s, 'Brainstorm'), oj = bf(s, OJ, 1), back = { t: [['Island', 'Island']] }; cast(s, pi, 0, n(2, 'Island')); res(s, 'Image resolved', [U(s, 0, { t: [oj] })]); look(s, pi, oj); stack_(s); cast(s, br, 0, ['Island']); s.show('Brainstorm cast'); stack_(s); down1(s, 'stack item', [U(s, 0, back)], () => cntHands(s)); zone(s, 'exile'); zone(s, 'graveyard'); cast(s, LB, 2, ['Mountain'], [U(s, 2, { t: [pi] })]); s.show('Bolt cast'); stack_(s); down1(s, 'stack item', [], () => { zone(s, 'graveyard'); boards(s); lives(s); }); seenBy(s, pi, 0);
    goto_(s, 9, 'main1'); goto_(s, 10, 'main1'); goto_(s, 11, 'upkeep'); stack_(s); res(s, 'the rebound trigger resolved', [U(s, 0, {})]); stack_(s); lands(s); down1(s, 'stack item', [U(s, 0, back)], () => cntHands(s)); zone(s, 'graveyard'); zone(s, 'exile');
  },
  'R9-095'() {
    const s = new S('R9-095', [{ battlefield: ['Lab Ox', JI, 'Lab Bear', ...n(6, 'Swamp')], hand: [RD, SG] }, { battlefield: ['Lab Dragon'] }], T8);
    const ox = bf(s, 'Lab Ox'), ji = bf(s, JI), be = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1), sg = inHand(s, SG); wear(s, ji, ox); att(s, [ox]); blk(s); dmg(s); stack_(s); res(s, "Jitte's trigger resolved"); ch(s, ji); next(s, 'main2'); cast(s, RD, 0, n(5, 'Swamp'), [U(s, 0, { m: [[1]] })]); s.show('Rise cast'); use(s, ji, says(/"remove_counters"/), 0, [], [U(s, 0, { m: [[0]] })]); use(s, ji, says(/"remove_counters"/), 0, [], [U(s, 0, { m: [[1]], t: [dr] })]); s.show('both Jitte abilities activated'); ch(s, ji); stack_(s); down1(s, 'stack item', [], () => { look(s, ox, be, dr, ji); }); zones(s, 'graveyard'); cast(s, sg, 0, ['Swamp']); res(s, 'Ghast resolved'); ch(s, sg); goto_(s, 8, 'end'); look(s, ox, dr, sg); goto_(s, 9, 'upkeep'); look(s, ox, dr, sg, ji);
  },
  'R9-100'() {
    const s = new S('R9-100', [{ battlefield: [GR, JI, 'Island'], hand: ['Careful Study'], library: n(10, 'Island') }, { battlefield: ['Lab Dragon', 'Lab Ox'] }], T8);
    const gr = bf(s, GR), ji = bf(s, JI), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); wear(s, ji, gr); counters(s, ji, 'charge', 2); fromEnd(s, 8, 0, 'main1'); cntHands(s); cast(s, 'Careful Study', 0, ['Island']); res(s, 'Study resolved', [U(s, 0, { m: [[0]], t: [['Island', 'Island'], gr] })]); zone(s, 'graveyard'); zone(s, 'hand'); stack_(s); topOf(s); res(s, "Graviton's trigger resolved"); ch(s, gr); att(s, [gr]); tryBlk(s, 'Lab Ox blocks Graviton', [[ox, gr]]); blk(s, [[dr, gr]]); use(s, ji, says(/"remove_counters"/), 0, [], [U(s, 0, { m: [[0]] })]); use(s, ji, says(/"remove_counters"/), 0, [], [U(s, 0, { m: [[1]], t: [dr] })]); ch(s, ji); stack_(s);
    down1(s, 'stack item', [], () => look(s, gr, dr)); who(s); dmg(s); look(s, gr, dr); stack_(s); res(s, "Jitte's trigger resolved"); ch(s, ji); lives(s); goto_(s, 8, 'end'); ch(s, gr); goto_(s, 9, 'upkeep'); ch(s, gr); zones(s, 'graveyard');
  },
  'R9-105'() {
    const ZZ = 'Zo-Zu the Punisher', s = new S('R9-105', [{ battlefield: [ZZ, ...n(7, 'Mountain')], hand: ['Batterskull', 'Mountain'] }, { hand: ['Island'] }], T8);
    const [bs, ge] = germ(s, 'Batterskull'), zz = bf(s, ZZ), mo = inHand(s, 'Mountain'), is = inHand(s, 'Island', 1); look(s, bs, ge, zz); equip(s, bs, 0, n(5, 'Mountain'), zz); lands(s); res(s, 'equip resolved'); boards(s); zone(s, 'graveyard'); s.note(`runner: the Germ is in ${s.t.cards[ge] ? s.zoneOf(ge) : 'no zone (gone from the table)'}`); L(s, mo); stack_(s); res(s, "Zo-Zu's trigger resolved"); lives(s); goto_(s, 9, 'main1'); lands(s); L(s, is); stack_(s); use(s, bs, says(/"bounce"/), 0, n(3, 'Mountain')); s.show('Batterskull activated'); lands(s); stack_(s); res(s, "Batterskull's ability resolved"); zone(s, 'hand'); ch(s, zz); stack_(s); res(s, "Zo-Zu's trigger resolved"); lives(s);
  },
  'R9-110'() {
    const SC = 'Scotty, Miracle Worker', GM = 'Glasspool Mimic', s = new S('R9-110', [{ battlefield: [SC, 'Lab Ox', ...n(4, 'Island')], hand: [GM], graveyard: ['Careful Study', SG], library: n(8, 'Island') }, {}, {}], T8);
    const sc = bf(s, SC), ox = bf(s, 'Lab Ox'), gm = s.t.players[0].zones.hand[0], cs = inz(s, 'Careful Study', 'graveyard'), sg = inz(s, SG, 'graveyard'); costs(s, gm); cast(s, gm, 0, n(3, 'Island')); res(s, 'Mimic resolved', [U(s, 0, { t: [ox] })]); ch(s, gm); stack_(s); costs(s, cs); offered(s, cs); tryCast(s, 'Careful Study from the graveyard, returning Scotty', cs, 0, ['Island'], [U(s, 0, { t: [sc] })], otherWay(s, cs), 'graveyard'); cast(s, cs, 0, ['Island'], [U(s, 0, { t: [gm] })], otherWay(s, cs), 'graveyard'); s.show('Study cast'); lands(s); zone(s, 'hand'); stack_(s); topOf(s);
    res(s, 'Study resolved', [U(s, 0, { t: [['Island', 'Island']] })]); zone(s, 'hand'); zone(s, 'exile'); zone(s, 'graveyard'); costs(s, sg); offered(s, sg); tryCast(s, 'Shambling Ghast from the graveyard', sg, 0, 'self', [], {}, 'graveyard'); drops(s); L(s, gm, [], 1); ch(s, gm); drops(s); stack_(s); boards(s);
  },
  'R9-115'() {
    const RF = 'Return the Favor', s = new S('R9-115', [{ battlefield: [DD, ...n(4, 'Mountain')], hand: [RF] }, { battlefield: ['Lab Dragon', 'Lab Bear', 'Island', 'Swamp'], hand: [TC] }], T8);
    const dd = bf(s, DD), rf = inHand(s, RF), dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 1); their(s, 9, 1); cast(s, TC, 1, ['Island', 'Swamp'], [U(s, 1, { m: [[1]], t: [dd] })]); s.show('Charm cast'); costs(s, rf); cast(s, rf, 0, n(4, 'Mountain'), [U(s, 0, { m: [[0, 1]], t: [TC, TC] })]); s.show('Return the Favor cast'); lands(s); topOf(s); res(s, 'Return the Favor resolved', [U(s, 0, { t: [be, dr] })]); stack_(s); topOf(s); res(s, 'the copy resolved'); boards(s); zones(s, 'graveyard'); stack_(s); res(s, 'the original resolved'); look(s, dd, dr); zones(s, 'graveyard'); goto_(s, 9, 'end'); ch(s, dr); goto_(s, 10, 'upkeep'); look(s, dd, dr); zones(s, 'graveyard'); zones(s, 'exile');
  },
  'R9-120'() {
    const s = new S('R9-120', [{ battlefield: [STK, "Witch's Clinic", ...n(2, 'Mountain')], command: [DD], library: ['Batterskull', 'Fireslinger', ...n(6, 'Mountain')] }, {}], T8);
    const dd = cmd(s), st = bf(s, STK), wc = bf(s, "Witch's Clinic"), [ba, fs] = s.t.players[0].zones.library; next(s, 'beginning_of_combat'); tryUse(s, "Witch's Clinic on Stick", wc, other, 0, n(2, 'Mountain'), [U(s, 0, { t: [st] })]); use(s, wc, other, 0, n(2, 'Mountain'), [U(s, 0, { t: [dd] })]); res(s, "the Clinic's ability resolved"); look(s, dd, st); lands(s); att(s, [dd, st]); stack_(s); res(s, "Daredevil's attack trigger resolved", [U(s, 0, { t: ['p1'], order: [/Stick/, /Daredevil/] })]); lives(s); zone(s, 'exile'); stack_(s); topOf(s); res(s, "Daredevil's damage trigger resolved"); lives(s); res(s, "Stick's trigger resolved"); zone(s, 'exile'); stack_(s); blk(s); dmg(s); dmg(s); people(s);
    goto_(s, 9, 'main1'); goto_(s, 10, 'main1'); offered(s, ba); offered(s, fs); tryCast(s, 'Batterskull from exile (paid by hand, so that only the permission counts)', ba, 0, 'self', [], {}, 'exile'); costs(s, fs); cast(s, fs, 0, n(2, 'Mountain'), [], {}, 'exile'); s.show('Fireslinger cast'); lands(s); res(s, 'Fireslinger resolved'); boards(s); zone(s, 'exile');
  },
  'R9-125'() {
    const s = new S('R9-125', [{ battlefield: ['Repercussion', 'Spear Spewer', 'Lab Ox'] }, { battlefield: ['Lab Ox', 'Lab Bear'] }], T8);
    const sp = bf(s, 'Spear Spewer'), ox = bf(s, 'Lab Ox'), oo = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1); their(s, 9, 1); att(s, [oo, be], 0); blk(s, [[sp, oo], [ox, be]]); use(s, sp, other, 0, []); ch(s, sp); res(s, "Spewer's ability resolved"); lives(s); stack_(s); combat(s); who(s); dmg(s, [U(s, undefined, {})]); boards(s); zones(s, 'graveyard'); down1(s, 'stack item', [], () => lives(s)); boards(s); lives(s);
  },
  'R9-130'() {
    const s = new S('R9-130', [{ battlefield: ['Dreamshackle Geist'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Dragon', 'Island'] }, {}], T8);
    const ge = bf(s, 'Dreamshackle Geist'), od = bf(s, 'Lab Dragon', 1), cd = bf(s, 'Lab Dragon', 2), ci = bf(s, 'Island', 2); tapd(s, cd); tapd(s, ci); next(s, 'beginning_of_combat', [U(s, 0, { m: [[1]], t: [cd] })]); stack_(s); topOf(s); res(s, "Geist's trigger resolved"); att(s, [ge], 3); blk(s); dmg(s); goto_(s, 9, 'main1'); goto_(s, 10, 'upkeep'); look(s, cd, ci); goto_(s, 11, 'main1'); goto_(s, 12, 'beginning_of_combat', [U(s, 0, { m: [[0]], t: [od] })]); stack_(s); topOf(s); res(s, "Geist's trigger resolved"); ch(s, od); att(s, [ge], 1); tryBlk(s, "Opp's Lab Dragon blocks Geist", [[od, ge]]); blk(s); dmg(s);
    goto_(s, 13, 'upkeep'); look(s, od, cd); goto_(s, 14, 'upkeep'); look(s, od, cd, ci);
  },
  'R9-135'() {
    const s = new S('R9-135', [{ battlefield: [GT, TP, ...n(3, 'Island'), ...n(2, 'Swamp')], hand: [CD] }, { battlefield: ['Lab Ox', 'Lab Bear', ...n(3, 'Mountain')], hand: [LB] }], T8);
    const ge = bf(s, GT), tp = bf(s, TP), cd = inHand(s, CD), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1); use(s, tp, says(/"becomes"/), 0, ['Island', ...n(2, 'Swamp')]); lands(s); res(s, "Tar Pit's ability resolved"); ch(s, tp); att(s, [ge, tp]); tryBlk(s, 'Lab Ox blocks Geist', [[ox, ge]]); tryBlk(s, 'Lab Bear blocks Tar Pit', [[be, tp]]); blk(s); cast(s, LB, 1, ['Mountain'], [U(s, 1, { t: [tp] })]); s.show('Bolt cast'); costs(s, cd); sheet(s, cd); cast(s, cd, 0, n(2, 'Island'), [U(s, 0, { m: [[0]], t: [LB] })]); s.show('Directive cast'); lands(s); lands(s, 1); stack_(s); res(s, 'Directive resolved', [U(s, undefined, {})]); zones(s, 'graveyard'); stack_(s); if (s.snap?.stack.items.length) resAll(s, 'the rest resolved'); ch(s, tp); who(s); dmg(s);
  },
  'R9-140'() {
    const CI = "Chandra's Incinerator", HH = 'Heartless Hidetsugu', s = new S('R9-140', [{ battlefield: [CI, HH] }, { battlefield: ['Lab Dragon'] }], T8);
    const ci = bf(s, CI), hh = bf(s, HH), dr = bf(s, 'Lab Dragon', 1); life(s, 1, 33); att(s, [ci]); blk(s, [[dr, ci]]); use(s, hh, other, 0, []); res(s, "Hidetsugu's ability resolved", [U(s, 0, { t: [dr] })]); lives(s); stack_(s); topOf(s); res(s, "Incinerator's trigger resolved"); zone(s, 'graveyard', 1); stack_(s); combat(s); dmg(s, [U(s, 0, { div: (l) => (/^Opp/.test(l) ? 6 : 0) })]); stack_(s); lives(s);
  },
  'R9-145'() {
    const CI = "Chandra's Incinerator", s = new S('R9-145', [{ battlefield: ['Darksteel Angel', CI, 'Resurrection Orb'] }, { battlefield: ['Lab Dragon', 'Lab Ox', 'Mountain'], hand: [LB] }], T8);
    const ci = bf(s, CI), orb = bf(s, 'Resurrection Orb'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); life(s, 0, 2); wear(s, orb, ci); ch(s, ci); att(s, [ci]); blk(s, [[dr, ci], [ox, ci]]); cast(s, LB, 1, ['Mountain'], [U(s, 1, { t: ['p0'] })]); res(s, 'Bolt resolved'); lives(s); lost(s); who(s); dmg(s, [U(s, 0, { div: (l) => (/Dragon/.test(l) ? 5 : /Ox/.test(l) ? 1 : 0) })]); lost(s); look(s, ox, orb); zones(s, 'graveyard'); stack_(s); res(s, "the Orb's trigger resolved"); next(s, 'main2'); zone(s, 'graveyard'); next(s, 'end'); stack_(s); zone(s, 'graveyard'); res(s, 'the delayed trigger resolved'); look(s, ci, orb); lives(s);
  },
  'R9-150'() {
    const s = new S('R9-150', [{ battlefield: ['Lab Dragon', 'Lab Bear', ...n(5, 'Swamp')], hand: [RD], library: n(8, 'Island') }, { battlefield: ['Lab Ox', ...n(2, 'Swamp')], hand: [IG] }], T8);
    const dr = bf(s, 'Lab Dragon'); cast(s, RD, 0, n(5, 'Swamp'), [U(s, 0, { m: [[0]] })]); s.show('Rise cast'); topOf(s); cast(s, IG, 1, n(2, 'Swamp'), [U(s, 1, { t: [dr] })]); s.show('Grasp cast'); res(s, 'Grasp resolved'); lives(s); zones(s, 'graveyard'); res(s, 'Rise resolved'); lives(s); cntHands(s); zone(s, 'hand'); boards(s);
  },
  'R9-155'() {
    const s = new S('R9-155', [{ battlefield: ['Lab Bear', 'Island', 'Swamp'], hand: [AC, TC] }, { battlefield: n(2, 'Mountain'), hand: [LB] }, { battlefield: ['Lab Ox'] }], T8);
    const be = bf(s, 'Lab Bear'), ac = inHand(s, AC), ox = bf(s, 'Lab Ox', 2); L(s, ac, [U(s, 0, { m: [[0]], t: [be] })]); ch(s, ac); stack_(s); topOf(s); cast(s, LB, 1, ['Mountain'], [U(s, 1, { t: [be] })]); s.show('Bolt cast'); stack_(s); cast(s, TC, 0, [`${ac}:U`, 'Swamp'], [U(s, 0, { m: [[0]], t: [LB] })]); s.show('Charm cast'); lands(s); lands(s, 1); stack_(s); down1(s, 'stack item', [U(s, undefined, {})], () => { ch(s, be); zones(s, 'graveyard'); }); ch(s, be); att(s, [be], 2); tryBlk(s, 'Lab Ox blocks Lab Bear', [[ox, be]]); blk(s); dmg(s); goto_(s, 9, 'upkeep'); ch(s, be);
  },
  'R9-160'() {
    const s = new S('R9-160', [{ battlefield: [GR, ...n(3, 'Island')], hand: [CD], library: n(8, 'Island') }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Ox', 'Mountain'], hand: [LB] }], T8);
    const gr = bf(s, GR), be = bf(s, 'Lab Bear', 1), ox = bf(s, 'Lab Ox', 2); fromEnd(s, 8, 0, 'main1'); cntHands(s); cast(s, CD, 0, n(3, 'Island'), [U(s, 0, { m: [[1]], t: [be] })]); s.show('Directive cast'); stack_(s); res(s, 'Directive resolved', [U(s, 0, { m: [[1]], t: [ox] })]); ch(s, be); cntHands(s); stack_(s); topOf(s); cast(s, LB, 2, ['Mountain'], [U(s, 2, { t: [gr] })]); s.show('Bolt cast'); res(s, 'Bolt resolved'); zone(s, 'graveyard'); stack_(s); res(s, "Graviton's trigger resolved"); ch(s, ox); goto_(s, 9, 'upkeep'); look(s, be, ox); goto_(s, 9, 'main1'); goto_(s, 10, 'upkeep'); look(s, be, ox); goto_(s, 11, 'main1'); goto_(s, 12, 'upkeep'); look(s, be, ox);
  },
  'R9-165'() {
    const s = new S('R9-165', [{ battlefield: ['Lab Ox', 'Island'], hand: [GA] }, { battlefield: [...n(2, 'Swamp'), 'Mountain'], hand: [IG, LB] }], T8);
    const ox = bf(s, 'Lab Ox'), bo = inHand(s, LB, 1); their(s, 9, 1); cast(s, IG, 1, n(2, 'Swamp'), [U(s, 1, { t: [ox] })]); s.show('Grasp cast'); cast(s, GA, 0, ['Island'], [U(s, 0, { m: [[1]], t: [ox] })]); s.show('Guard Approach cast'); stack_(s); res(s, 'Guard Approach resolved'); ch(s, ox); res(s, 'Grasp done'); lives(s); zones(s, 'graveyard'); ch(s, ox); tryCast(s, 'Lightning Bolt on Lab Ox', bo, 1, ['Mountain'], [U(s, 1, { t: [ox] })]); cast(s, bo, 1, ['Mountain'], [U(s, 1, { t: ['p0'] })]); res(s, 'Bolt resolved'); lives(s); goto_(s, 9, 'end'); ch(s, ox); goto_(s, 10, 'upkeep'); ch(s, ox);
  },
  'R9-170'() {
    const ZZ = 'Zo-Zu the Punisher', DS = 'Deflecting Swat', s = new S('R9-170', [{ battlefield: [ZZ, ...n(3, 'Mountain')], hand: [DS], command: [DD] }, { battlefield: ['Mountain'], hand: ['Mountain', LB] }], T8);
    const zz = bf(s, ZZ), ds = inHand(s, DS), mo = inHand(s, 'Mountain', 1); their(s, 9, 1); L(s, mo); stack_(s); topOf(s); cast(s, LB, 1, ['Mountain'], [U(s, 1, { t: [zz] })]); s.show('Bolt cast'); stack_(s); costs(s, ds); tryCast(s, 'Deflecting Swat without paying its mana cost', ds, 0, [], [U(s, 0, { t: [LB] })], { alt: 'other', altCost: '{0}' }); cast(s, ds, 0, n(3, 'Mountain'), [U(s, 0, { t: [LB] })]); s.show('Swat cast'); lands(s); stack_(s); res(s, 'Swat resolved', [U(s, 0, { t: ['p1'] })]); stack_(s); topOf(s); res(s, 'Bolt resolved'); lives(s); ch(s, zz); stack_(s); res(s, "Zo-Zu's trigger resolved"); lives(s); ch(s, zz);
  },
  'R9-175'() {
    const RF = 'Resistance Is Futile', SE = 'Sublime Epiphany', s = new S('R9-175', [{ battlefield: [...n(7, 'Island'), 'Swamp'], hand: [RF, SE], graveyard: ['Baleful Strix', VI], library: n(8, 'Island') }, { battlefield: n(2, 'Swamp'), hand: [IG] }], T8);
    const bs = inz(s, 'Baleful Strix', 'graveyard'), vi = inz(s, VI, 'graveyard'), rf = inHand(s, RF), se = inHand(s, SE); tryCast(s, 'Resistance Is Futile on Vision', rf, 0, ['Swamp', 'Island'], [U(s, 0, { m: [[1]], t: [vi] })]); cast(s, rf, 0, ['Swamp', 'Island'], [U(s, 0, { m: [[1]], t: [bs] })]); lands(s); res(s, 'Resistance resolved'); ch(s, bs); stack_(s); res(s, "Strix's trigger resolved"); cntHands(s); goto_(s, 9, 'main1'); lands(s); cast(s, IG, 1, n(2, 'Swamp'), [U(s, 1, { t: [bs] })]); s.show('Grasp cast'); cast(s, se, 0, n(6, 'Island'), [U(s, 0, { m: [[2, 3, 4]], t: [bs, bs, 'p0'] })]); s.show('Epiphany cast'); topOf(s); stack_(s); down1(s, 'stack item', [], () => { boards(s); cntHands(s); lives(s); }); zone(s, 'hand'); zones(s, 'graveyard'); lives(s);
  },
  'R9-180'() {
    const s = new S('R9-180', [{ battlefield: ['Lab Bear', ...n(5, 'Mountain')], hand: ['Batterskull'], library: n(20, 'Mountain') }, { battlefield: n(3, 'Mountain'), hand: ['Chaos Warp'] }], T8);
    cut(s, 0, 20); const [bs, ge] = germ(s, 'Batterskull'), be = bf(s, 'Lab Bear'); for (const i of perms(s, 'Mountain')) tapd(s, i); their(s, 9, 1); lands(s); look(s, bs, ge); cntHands(s); cast(s, 'Chaos Warp', 1, n(3, 'Mountain'), [U(s, 1, { t: [ge] })]); s.show('Warp cast'); res(s, 'Warp resolved'); boards(s); lands(s); cntHands(s); stack_(s); drops(s); s.note(`runner: the Germ is in ${s.t.cards[ge] ? s.zoneOf(ge) : 'no zone (gone from the table)'}`); goto_(s, 10, 'main1'); cntHands(s); equip(s, bs, 0, n(5, 'Mountain'), be); lands(s); res(s, 'equip resolved'); ch(s, be); att(s, [be]); ch(s, be); blk(s); dmg(s); boards(s);
  },
  'R9-185'() {
    const AS = 'Aetherspouts', s = new S('R9-185', [{ battlefield: ['Lab Dragon', 'Lab Ox', 'Lab Bear', 'Island'], hand: [SSD], library: n(8, 'Island') }, { battlefield: n(5, 'Island'), hand: [AS] }], T8);
    cut(s, 0, 8); const dr = bf(s, 'Lab Dragon'), ox = bf(s, 'Lab Ox'), be = bf(s, 'Lab Bear'); att(s, [dr, ox, be]); cast(s, AS, 1, n(5, 'Island')); s.show('Aetherspouts cast'); cast(s, SSD, 0, ['Island'], [U(s, 0, { t: [dr] })]); s.show('Slip cast'); stack_(s); res(s, 'Slip resolved'); phased(s); combat(s); res(s, 'Aetherspouts resolved', [[/[\s\S]/, topOrBottom(s, /Lab Bear/), 0, true]]); lib(s); boards(s); phased(s); stack_(s); lives(s); goto_(s, 9, 'main1'); lives(s); goto_(s, 10, 'upkeep'); phased(s); ch(s, dr); stack_(s); goto_(s, 10, 'main1'); zone(s, 'hand'); att(s, [dr]); blk(s); dmg(s);
  },
  'R9-190'() {
    const CR = 'Cursed Recording', CG = 'Cemetery Gatekeeper', s = new S('R9-190', [{ battlefield: [DD, CR, ...n(3, 'Mountain')], hand: [CG, LB] }, { graveyard: ['Counterspell'] }, {}], T8);
    const cr = bf(s, CR), cs = inz(s, 'Counterspell', 'graveyard', 1); counters(s, cr, 'time', 6); ch(s, cr); cast(s, CG, 0, n(2, 'Mountain')); stack_(s); ch(s, cr); res(s, 'Gatekeeper resolved'); stack_(s); topOf(s); res(s, "Gatekeeper's enter trigger resolved", [U(s, 0, { t: [cs] })]); zone(s, 'exile', 1); lives(s); ch(s, cr); cast(s, LB, 0, ['Mountain'], [U(s, 0, { t: ['p2'], order: [/Recording/, /Gatekeeper/] })]); s.show('Bolt cast'); stack_(s); res(s, "Gatekeeper's trigger resolved", [U(s, 0, { t: ['p2'] })]); lives(s); stack_(s); res(s, "Daredevil's trigger resolved"); lives(s); res(s, "Recording's trigger resolved", [U(s, 0, { t: ['p1'] })]); lives(s); ch(s, cr); stack_(s); topOf(s); res(s, "Daredevil's second trigger resolved"); lives(s); res(s, 'Bolt resolved'); lives(s); stack_(s); lost(s);
  },
  'R9-195'() {
    const CT = 'Consuming Tide', s = new S('R9-195', [{ battlefield: [UH, 'Lab Relic', ...n(7, 'Island')], hand: [CT, 'Island'], library: n(10, 'Island') }, { battlefield: ['Lab Dragon', 'Lab Bear', ...n(3, 'Swamp')], hand: [IG] }, { battlefield: ['Lab Ox'], hand: n(5, 'Island') }, { battlefield: n(3, 'Forest'), hand: n(3, 'Island') }], T8);
    const uh = bf(s, UH), re = bf(s, 'Lab Relic'), dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 1), ox = bf(s, 'Lab Ox', 2); chosen(s, uh, 'number', 1); memo(s, uh); cast(s, CT, 0, n(4, 'Island')); s.show('Tide cast'); cntHands(s); res(s, 'Tide resolved', [U(s, 0, { t: [re] }), U(s, 1, { t: [dr] }), U(s, 2, { t: [ox] }), U(s, 3, {})]); cntHands(s); boards(s); lands(s, 3); cast(s, uh, 0, n(3, 'Island')); res(s, 'Uhura resolved', [U(s, 0, { num: [2] })]); memo(s, uh); cntHands(s); goto_(s, 9, 'main1'); cntHands(s); cast(s, IG, 1, n(2, 'Swamp'), [U(s, 1, { t: [uh] })]); s.show('Grasp cast'); stack_(s); down1(s, 'stack item', [], () => { cntHands(s); lives(s); }); zone(s, 'graveyard');
  },
  'R9-200'() {
    const s = new S('R9-200', [{ battlefield: ['Lab Bear', ...n(5, 'Mountain')], command: [DD], hand: ['Mana Geyser', MJ], library: n(8, 'Mountain') }, { battlefield: [...n(3, 'Island'), 'Lab Ox'] }, { battlefield: n(4, 'Swamp') }, { battlefield: n(4, 'Forest') }], T8);
    const dd = cmd(s), mj = inHand(s, MJ), ox = bf(s, 'Lab Ox', 1), top = libTop(s); for (const i of [...perms(s, 'Island', 1), ...perms(s, 'Swamp', 2).slice(0, 2), ...perms(s, 'Forest', 3)]) tapd(s, i); cast(s, 'Mana Geyser', 0, n(5, 'Mountain')); s.show('Geyser cast'); lands(s); res(s, 'Geyser resolved'); float(s); cast(s, mj, 0, undefined); s.show('Mjölnir cast'); float(s); res(s, 'Mjölnir resolved', [U(s, 0, { t: [ox] })]); topOf(s); res(s, "Mjölnir's trigger resolved"); zone(s, 'graveyard', 1); float(s); equip(s, mj, 0, undefined, dd); float(s); res(s, 'equip resolved'); look(s, mj, dd); float(s);
    next(s, 'beginning_of_combat'); float(s); att(s, [dd], 3); float(s); stack_(s); res(s, "Daredevil's attack trigger resolved"); lives(s); zone(s, 'exile'); stack_(s); blk(s); dmg(s); people(s); next(s, 'main2'); drops(s); offered(s, top); L(s, top); lands(s); zone(s, 'exile'); drops(s); stack_(s);
  },
  'R9-205'() {
    const OS = 'Ominous Seas', s = new S('R9-205', [{ battlefield: ['Shark Typhoon', ...n(4, 'Island')], hand: [OS, AC], library: ['Sky Diamond', ...n(6, 'Island')] }, { battlefield: n(2, 'Island'), hand: ['Counterspell'] }, {}, {}], T8);
    const os = inHand(s, OS), ac = inHand(s, AC), sd = libTop(s); L(s, ac, [U(s, 0, { m: [[1]] })]); ch(s, ac); stack_(s); res(s, "the Academy's trigger resolved", [U(s, 0, { t: [sd] })]); lib(s, 0, 3); zone(s, 'graveyard'); abs(s, os); use(s, os, kw('cycling'), 0, n(2, 'Island')); s.show('Seas cycled'); lands(s); zone(s, 'graveyard'); stack_(s); tryCast(s, 'Counterspell on the cycling ability', 'Counterspell', 1, n(2, 'Island'), [U(s, 1, { t: [OS] })]); stack_(s); res(s, 'cycling resolved'); zone(s, 'hand'); boards(s); cast(s, sd, 0, n(2, 'Island')); s.show('Diamond cast'); lands(s); stack_(s); topOf(s); res(s, "Shark Typhoon's trigger resolved"); boards(s); res(s, 'Diamond resolved'); ch(s, sd); lands(s);
  },
  'R9-210'() {
    const VV = 'Voltaic Visionary', s = new S('R9-210', [{ battlefield: [VV, ...n(6, 'Mountain')], command: [DD], library: [LB] }, {}], T8);
    const vv = bf(s, VV), dd = s.t.players[0].zones.command[0], lb = libTop(s); s.setup({ type: 'commander_casts', seat: 0, defId: s.t.cards[dd].defId, delta: 1 }); s.note(`runner: casts from the command zone on record: ${JSON.stringify(s.t.players[0].commanderCasts)}`); ch(s, vv); costs(s, dd); sheet(s, dd); cast(s, dd, 0, n(5, 'Mountain'), [], {}, 'command'); s.show('Daredevil cast'); lands(s); res(s, 'Daredevil resolved'); use(s, vv, other, 0, []); res(s, "Visionary's ability resolved", [U(s, 0, { t: ['p1'] })]); lives(s); zone(s, 'exile'); offered(s, lb); costs(s, lb); stack_(s); res(s, "Daredevil's trigger resolved"); lives(s);
    cast(s, lb, 0, ['Mountain'], [U(s, 0, { t: ['p1'] })], {}, 'exile'); s.show('Bolt cast'); lands(s); stack_(s); down1(s, 'stack item', [], () => { ch(s, vv); memo(s, vv); lives(s); }); stack_(s);
  },
  'R9-215'() {
    const RF = 'Return the Favor', SB = 'Scavenged Brawler', s = new S('R9-215', [{ battlefield: ['Lab Bear', 'Lab Elf', ...n(8, 'Mountain')], graveyard: [SB], hand: [RF] }, { battlefield: n(2, 'Swamp'), hand: [IG] }], T8);
    const be = bf(s, 'Lab Bear'), el = bf(s, 'Lab Elf'), sb = inz(s, SB, 'graveyard'), rf = inHand(s, RF); use(s, sb, other, 0, n(5, 'Mountain'), [U(s, 0, { t: [be] })]); s.show('Brawler activated'); zone(s, 'exile'); lands(s); stack_(s); topOf(s); costs(s, rf); cast(s, rf, 0, n(3, 'Mountain'), [U(s, 0, { m: [[0]], t: [SB] })]); s.show('Return the Favor cast'); lands(s); res(s, 'Return the Favor resolved', [U(s, 0, { t: [el] })]); stack_(s); topOf(s); res(s, 'the copy resolved'); look(s, el, be); stack_(s); cast(s, IG, 1, n(2, 'Swamp'), [U(s, 1, { t: [be] })]); s.show('Grasp cast'); down1(s, 'stack item', [], () => { lives(s); boards(s); }); zones(s, 'graveyard'); zones(s, 'exile'); att(s, [el]); ch(s, el); blk(s); dmg(s);
  },
  'R9-220'() {
    const s = new S('R9-220', [{ battlefield: [VI, SG, ...n(2, 'Island')], hand: ['Sky Diamond', 'Brainstorm'], library: n(8, 'Island') }, { battlefield: ['Mountain', ...n(2, 'Swamp')], hand: [LB, IG] }], T8);
    const vi = bf(s, VI), sg = bf(s, SG), sd = inHand(s, 'Sky Diamond'), br = inHand(s, 'Brainstorm'); cast(s, sd, 0, n(2, 'Island')); res(s, 'Diamond resolved'); ch(s, sd); stack_(s); tryUse(s, 'tap Sky Diamond for mana this turn', sd, mana, 0, []); goto_(s, 9, 'main1'); ch(s, sd); lands(s); tryUse(s, "tap Sky Diamond for mana on Opp's turn", sd, mana, 0, []); cast(s, LB, 1, ['Mountain'], [U(s, 1, { t: [sg] })]); stack_(s); res(s, 'Bolt resolved', [U(s, 0, { m: [[1]] })]); zone(s, 'graveyard'); stack_(s); topOf(s); res(s, "Ghast's trigger resolved"); boards(s); cast(s, IG, 1, n(2, 'Swamp'), [U(s, 1, { t: [vi] })]); s.show('Grasp cast'); stack_(s);
    prio(s, 0); use(s, treas(s)[0], mana, 0, [], [U(s, 0, { opt: [/U|blue/i] })], { color: 'U' }); float(s); cast(s, br, 0, [], [U(s, 0, { m: [[1]] })]); s.show('Brainstorm cast'); float(s); stack_(s); topOf(s); down1(s, 'stack item', [U(s, 0, { t: [['Island', 'Island']] })], () => { phased(s); cntHands(s); lives(s); }); zones(s, 'graveyard'); goto_(s, 10, 'upkeep'); phased(s); look(s, vi, sd); stack_(s); lands(s); use(s, sd, mana, 0, []); float(s); ch(s, sd);
  },
});
