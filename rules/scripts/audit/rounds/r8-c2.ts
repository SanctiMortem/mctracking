// @ts-nocheck
/** Audit round 8, chunk c2: transcripts of the described plays. `npx tsx <this file> R8c-002 …` plays some, without ids all. */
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
  'R8c-002'() {
    const SO = 'Sokenzan, Crucible of Defiance', s = new S('R8c-002', [{ battlefield: ['Stick, Fearless Mentor', 'Elegant Parlor', SO, 'Mountain'], hand: ['Price of Progress'], library: ['Lightning Bolt', ...n(4, 'Mountain')] }, { battlefield: ['Blood Crypt', 'Bayou', 'Badlands', ...n(2, 'Forest')] }], T8);
    const pp = inz(s, 'Price of Progress', 'hand'), lb = libTop(s); costs(s, pp); cast(s, pp, 0, [`${bf(s, 'Elegant Parlor')}:R`, bf(s, SO)]); s.show('Price cast'); lands(s); res(s, 'Price of Progress resolved'); lives(s); zone(s, 'graveyard'); stack_(s); res(s, "Stick's trigger resolved"); zone(s, 'exile'); offered(s, lb); goto_(s, 10, 'main1'); zone(s, 'hand'); zone(s, 'exile'); offered(s, lb); costs(s, lb);
    cast(s, lb, 0, [bf(s, 'Mountain')], [tg(s, 0, 'p1')], {}, 'exile'); s.show('Bolt cast'); lands(s); res(s, 'Bolt resolved'); lives(s); stack_(s); zone(s, 'graveyard');
  },
  'R8c-006'() {
    const s = new S('R8c-006', [{ battlefield: ['Herald of the Pantheon', 'Plains', ...n(4, 'Forest')], graveyard: ["Sythis, Harvest's Hand", 'Lab Shrine', 'Lab Relic'], hand: ["Innkeeper's Talent"], library: ['Redress Fate', 'Forest'] }, {}], T8);
    const rf = libTop(s), it = inz(s, "Innkeeper's Talent", 'hand'); fromEnd(s, 8, 0, 'draw', [[/miracle|reveal/i, these(s, rf), 0]]); zone(s, 'hand'); stack_(s); costs(s, rf); res(s, 'miracle trigger resolved', [[/miracle|cast/i, payWith(s, 0, ['Plains', ...n(3, 'Forest')]), 0, true]]); stack_(s); topOf(s); lands(s); who(s); lives(s); res(s, 'Redress Fate resolved'); all(s); zone(s, 'graveyard'); lives(s); cntHands(s); stack_(s); next(s, 'main1');
    costs(s, it); cast(s, it, 0, ['Forest']); lands(s); stack_(s); down1(s, 'stack item', [], () => { lives(s); cntHands(s); }); all(s); zone(s, 'hand');
  },
  'R8c-010'() {
    const s = new S('R8c-010', [{ battlefield: ['Icetill Explorer', "Sazh's Chocobo", ...n(3, 'Forest')], hand: ['Forest', 'Oracle of Mul Daya'], library: ['Swamp', 'Mountain', 'Lab Bear', 'Lab Ox', 'Mountain'] }, {}], T8);
    const ch_ = bf(s, "Sazh's Chocobo"), fo = inz(s, 'Forest', 'hand'), om = inz(s, 'Oracle of Mul Daya', 'hand'), [sw, ma, , , mb] = s.t.players[0].zones.library, look_ = () => { ch(s, ch_); zone(s, 'graveyard'); drops(s); }; drops(s); landNow(s, fo); stack_(s); down1(s, 'landfall trigger', [], look_); costs(s, om); cast(s, om, 0, n(4, 'Forest')); lands(s); res(s, 'Oracle resolved'); topSeen(s); drops(s);
    landNow(s, ma, 'plays Mountain A from the library'); stack_(s); down1(s, 'landfall trigger', [], look_); topSeen(s); landNow(s, sw, 'plays Swamp from the graveyard'); stack_(s); down1(s, 'landfall trigger', [], look_); topSeen(s); attempt(s, 'Mountain B from the library, a fourth land', () => landNow(s, mb, 'plays Mountain B from the library')); ch(s, ch_); zone(s, 'graveyard'); lands(s); topSeen(s);
  },
  'R8c-014'() {
    const s = new S('R8c-014', [{ battlefield: ['Ignoble Hierarch', ...n(6, 'Forest'), 'Mountain'], hand: ['Dracogenesis', 'Morophon, the Boundless'] }, {}], T8);
    const ih = bf(s, 'Ignoble Hierarch'), dg = inz(s, 'Dracogenesis', 'hand'), mo = inz(s, 'Morophon, the Boundless', 'hand'); costs(s, dg); cast(s, dg, 0, [...n(6, 'Forest'), 'Mountain', `${ih}:R`]); s.show('Dracogenesis cast'); lands(s); ch(s, ih); float(s); res(s, 'Dracogenesis resolved'); costs(s, mo); offered(s, mo); costs(s, mo, 0, { free: true }); cast(s, mo, 0, [], [], { free: true }); s.show('Morophon cast'); topOf(s); res(s, 'Morophon resolved', [[/creature type|type/i, word(s, 'Goblin'), 0]]); look(s, mo, ih);
    goto_(s, 10, 'main1'); att(s, [mo]); stack_(s); res(s, 'exalted resolved'); ch(s, mo); blk(s); dmg(s);
  },
  'R8c-018'() {
    const Y = 'Skysovereign, Consul Flagship', s = new S('R8c-018', [{ battlefield: ['Cid, Freeflier Pilot', ...n(2, 'Plains'), ...n(2, 'Mountain')], hand: [Y], command: ['Kolodin, Triumph Caster'] }, { battlefield: ['Lab Ox', 'Lab Bear'] }], T8);
    cmd(s); const sy = inz(s, Y, 'hand'), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1); costs(s, sy); order(s, /^Kolodin/, /^Skysovereign/); cast(s, sy, 0, [...n(2, 'Plains'), ...n(2, 'Mountain')]); lands(s); res(s, 'Skysovereign resolved', [tg(s, 0, ox)]); stack_(s); topOf(s); down1(s, 'trigger', [], () => { ch(s, sy); zone(s, 'graveyard', 1); }); W(s, [tg(s, 0, be)], () => att(s, [sy])); stack_(s); topOf(s); res(s, 'attack trigger resolved'); zone(s, 'graveyard', 1); ch(s, sy); blk(s); dmg(s); goto_(s, 9, 'upkeep'); ch(s, sy);
  },
  'R8c-022'() {
    const s = new S('R8c-022', [{ battlefield: ["Hazoret's Monument", 'Cool but Rude', 'Lab Bear', 'Lab Ox', ...n(4, 'Mountain')], hand: ['Reckless Fireweaver', 'Fast Forward', 'Island', 'Lab Bolt'], library: ['Lab Rite', 'Mountain', ...n(4, 'Island')] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Dragon'] }], T8);
    const cr = bf(s, 'Cool but Rude'), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox'), rf = inz(s, 'Reckless Fireweaver', 'hand'), ff = inz(s, 'Fast Forward', 'hand'), is = inz(s, 'Island', 'hand'), bo = inz(s, 'Lab Bolt', 'hand'), oo = bf(s, 'Lab Ox', 1); setLevel(s, cr, 2); tapd(s, bf(s, 'Lab Bear', 2)); tapd(s, bf(s, 'Lab Dragon', 3)); costs(s, rf); cast(s, rf, 0, ['Mountain']); lands(s); stack_(s);
    down1(s, 'stack item', [[/discard/i, these(s, is), 0, true], [/draw/i, true, 0]], () => { lives(s); cntHands(s); }); att(s, [[be, 1], [ox, 2]]); stack_(s); down1(s, 'combat trigger', [[/discard/i, these(s, bo), 0, true], [/draw/i, true, 0]], () => { lives(s); cntHands(s); }); blk(s); dmg(s); next(s, 'main2'); costs(s, ff); cast(s, ff, 0, n(3, 'Mountain')); lands(s); stack_(s); res(s, 'Fast Forward resolved'); boards(s);
    goto_(s, 9, 'beginning_of_combat'); tryAtt(s, "Opp's Lab Ox attacks You", [[oo, 0]]); tryNone(s); att(s, [[oo, 2]]);
  },
  'R8c-026'() {
    const s = new S('R8c-026', [{ battlefield: ['Obscuring Aether', 'Lab Dragon', 'Lab Ox', ...n(3, 'Forest')], hand: ['Mosswort Bridge'], library: ['Blasphemous Act', ...n(3, 'Lab Relic')] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Ox'] }], T8);
    const ba = libTop(s), b = bridge(s, ba), oa = bf(s, 'Obscuring Aether'); abs(s, oa); use(s, oa, other, 0, n(2, 'Forest')); res(s, 'Aether ability resolved'); ch(s, oa); lands(s); use(s, b, other, 0, ['Forest']); s.show('Bridge activated'); lands(s); res(s, 'Bridge ability resolved', [[/play|cast/i, true, 0]]); stack_(s); topOf(s); lands(s); res(s, 'Blasphemous Act resolved'); boards(s); zones(s, 'graveyard'); zones(s, 'exile');
  },
  'R8c-030'() {
    const s = new S('R8c-030', [{ battlefield: ['Reckless Fireweaver', ...n(2, 'Mountain'), ...n(2, 'Forest')], hand: ['Biotech Specialist'], library: ['Mountain', 'Lab Rite', 'Forest', 'Mountain', 'Lab Rite', 'Mountain'] }, { battlefield: n(4, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const bs = inz(s, 'Biotech Specialist', 'hand'), fo = s.t.players[0].zones.library[2]; trimLib(s, 0, 6); cast(s, bs, 0, ['Mountain', 'Forest']); res(s, 'Specialist resolved'); stack_(s); lives(s); res(s, "Specialist's trigger resolved"); stack_(s); res(s, "Fireweaver's trigger resolved"); lives(s); const la = on(s, 'Lander'); ch(s, la); abs(s, la); use(s, la, other, 0, ['Mountain', 'Forest'], [tg(s, 0, 'p1')]); s.show('Lander activated'); lands(s); stack_(s); topOf(s);
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, bs)]); res(s, 'Kill resolved'); stack_(s); zones(s, 'graveyard'); res(s, "Specialist's trigger resolved"); lives(s); res(s, 'Lander ability resolved', [[/search/i, these(s, fo), 0]]); ch(s, fo); lands(s); drops(s); all(s);
  },
  'R8c-034'() {
    const O = 'Ojer Kaslem, Deepest Growth // Temple of Cultivation', s = new S('R8c-034', [{ battlefield: [O, ...n(3, 'Forest')], library: ['Lab Ox', 'Forest', 'Lab Bear', 'Forest', 'Lab Bolt', 'Lab Rite', ...n(4, 'Mountain')] }, { battlefield: n(5, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const ok = mineAll(s)[0], [ox, fo] = s.t.players[0].zones.library; ch(s, ok); att(s, [ok]); blk(s); dmg(s); stack_(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, ok)]); res(s, 'Kill resolved'); stack_(s); res(s, 'dies trigger resolved'); ch(s, ok); memo(s, ok); stack_(s); res(s, 'damage trigger resolved', [consume(s, /creature|land|battlefield/i, 0, ox, fo)]); look(s, ox, fo, ok); lib(s, 0, 5); drops(s); lands(s);
  },
  'R8c-038'() {
    const SO = 'Sokenzan, Crucible of Defiance', s = new S('R8c-038', [{ battlefield: ['Elturel Survivors', 'Curse of Opulence', ...n(2, 'Mountain')], hand: [SO], command: ['Goro-Goro and Satoru'] }, { battlefield: [...n(5, 'Mountain'), 'Lab Ox'] }], T8);
    cmd(s); const es = bf(s, 'Elturel Survivors'), cu = bf(s, 'Curse of Opulence'), so = inz(s, SO, 'hand'), ox = bf(s, 'Lab Ox', 1); curse(s, cu, 1); for (const i of perms(s, 'Mountain', 1).slice(0, 2)) tapd(s, i); ch(s, cu); att(s, [es]); ch(s, es); stack_(s); down1(s, 'attack trigger', [], () => { s.note(`runner: Gold: You ${ons(s, 'Gold').length}, Opp ${ons(s, 'Gold', 1).length}`); all(s); }); const g = on(s, 'Gold'); abs(s, so);
    use(s, so, other, 0, [...n(2, 'Mountain'), `${g}:R`]); s.show('Sokenzan channelled'); lands(s); all(s); float(s); stack_(s); res(s, 'channel resolved'); all(s); combat(s); blk(s, [[ox, es]]); dmg(s, [[/assign|damage|divide|trample/i, divideBy(s, (l) => (/Ox/.test(l) ? 3 : 2)), 0]]); ch(s, es); zones(s, 'graveyard');
  },
  'R8c-042'() {
    const s = new S('R8c-042', [{ battlefield: ['Lab Bear', 'Lab Ox', 'Lab Relic', 'Lab Shrine', ...n(5, 'Plains')], hand: ['Cataclysmic Gearhulk'] }, { battlefield: ['Lab Dragon', 'Lab Bear', 'Lab Relic', 'Lab Shrine', 'Bow of Nylea', ...n(3, 'Forest')] }], T8);
    const cg = inz(s, 'Cataclysmic Gearhulk', 'hand'), b = (x, k) => bf(s, x, k); cast(s, cg, 0, n(5, 'Plains')); lands(s); res(s, 'Gearhulk resolved'); stack_(s); res(s, 'trigger resolved', [consume(s, /./, 0, b('Lab Relic', 0), cg, b('Lab Shrine', 0)), consume(s, /./, 1, b('Bow of Nylea', 1), b('Lab Dragon', 1), b('Lab Shrine', 1))]); boards(s); zones(s, 'graveyard'); lands(s); lands(s, 1);
  },
  'R8c-046'() {
    const s = new S('R8c-046', [{ battlefield: ['Lab Ox', ...n(5, 'Forest')], hand: ['Blooming Stinger', 'Glistening Sphere'], command: ['Fynn, the Fangbearer'] }, {}, {}], T8);
    cmd(s); const ox = bf(s, 'Lab Ox'), bs = inz(s, 'Blooming Stinger', 'hand'), gs = inz(s, 'Glistening Sphere', 'hand'); cast(s, bs, 0, n(2, 'Forest')); res(s, 'Stinger resolved', [tg(s, 0, ox)]); stack_(s); topOf(s); res(s, 'Stinger trigger resolved'); ch(s, ox); att(s, [ox]); blk(s); dmg(s); stack_(s); res(s, "Fynn's trigger resolved"); people(s); next(s, 'main2'); cast(s, gs, 0, n(3, 'Forest')); lands(s); res(s, 'Sphere resolved'); ch(s, gs); attempt(s, 'Glistening Sphere for mana this turn', () => use(s, gs, mana, 0, [], [], { color: 'G' })); stack_(s);
    res(s, 'proliferate resolved', [[/proliferate|which/i, these(s, 'p1'), 0]]); people(s); goto_(s, 11, 'main1'); ch(s, gs); ch(s, ox); abs(s, gs); const ks = list(s, gs).map((a, i) => (a.isManaAbility ? i : -1)).filter((i) => i >= 0); use(s, gs, ks.at(-1), 0, [], [[/colou?r|mana/i, pick(s, /green|\{G\}|^G$/i), 0]], { color: 'G' }); float(s); ch(s, gs);
  },
  'R8c-050'() {
    const s = new S('R8c-050', [{ battlefield: n(6, 'Mountain'), hand: ['Trumpeting Carnosaur'], library: ['Mountain', 'Etali, Primal Storm', 'Lightning Greaves', ...n(4, 'Mountain')] }, { battlefield: ['Lab Bear', ...n(4, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const tc = inz(s, 'Trumpeting Carnosaur', 'hand'), lg = s.t.players[0].zones.library[2], be = bf(s, 'Lab Bear', 1); cast(s, tc, 0, n(6, 'Mountain')); res(s, 'Carnosaur resolved'); stack_(s); res(s, 'discover resolved', [[/discover|cast|hand/i, castIt(s, lg), 0, true]]); stack_(s); topOf(s); lib(s, 0, 3); zone(s, 'exile'); zone(s, 'hand'); res(s, 'Greaves resolved'); use(s, lg, kw('equip'), 0, [], [tg(s, 0, tc)]); s.show('equip activated'); stack_(s); res(s, 'equip resolved'); ch(s, tc);
    attempt(s, 'Lab Kill on Trumpeting Carnosaur', () => cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, tc)])); att(s, [tc]); blk(s, [[be, tc]]); dmg(s, [[/assign|damage|divide|trample/i, divideBy(s, (l) => (/Bear/.test(l) ? 2 : 5)), 0]]); zones(s, 'graveyard');
  },
  'R8c-054'() {
    const s = new S('R8c-054', [{ battlefield: ['Lab Bear', 'Lab Elf', 'Bow of Nylea', ...n(2, 'Forest')], command: ['Fynn, the Fangbearer'] }, { battlefield: ['Lab Ox'] }], T8);
    const fy = cmd(s), be = bf(s, 'Lab Bear'), el = bf(s, 'Lab Elf'), bn = bf(s, 'Bow of Nylea'), ox = bf(s, 'Lab Ox', 1); att(s, [fy, be, el]); look(s, fy, be, el); blk(s, [[ox, el]]); abs(s, bn); use(s, bn, other, 0, n(2, 'Forest'), [tg(s, 0, be), [/choose \d|mode/i, mode(/\+1\/\+1 counter/i), 0]].reverse()); s.show('Bow activated'); topOf(s); res(s, 'Bow ability resolved'); look(s, bn, be, fy, el); dmg(s); stack_(s); zones(s, 'graveyard'); down1(s, "Fynn's trigger", [], () => people(s)); people(s);
  },
  'R8c-058'() {
    const s = new S('R8c-058', [{ battlefield: ['Lab Ox', ...n(5, 'Forest')], hand: ['Benevolent Hydra', 'Thickest in the Thicket'] }, { battlefield: ['Lab Dragon'] }], T8);
    const hy = enter(s, 'Benevolent Hydra', 0, { '+1/+1': 2 }), ox = bf(s, 'Lab Ox'), tt = inz(s, 'Thickest in the Thicket', 'hand'); ch(s, hy); cast(s, tt, 0, n(5, 'Forest')); lands(s); res(s, 'Thicket resolved', [tg(s, 0, ox)]); stack_(s); topOf(s); abs(s, hy); use(s, hy, other, 0, [], [tg(s, 0, ox)]); s.show('Hydra activated'); stack_(s); ch(s, hy); res(s, 'Hydra ability resolved'); look(s, ox, hy); res(s, 'Thicket trigger resolved'); ch(s, ox); cntHands(s); next(s, 'end'); stack_(s); res(s, 'end step trigger resolved'); cntHands(s);
  },
  'R8c-062'() {
    const s = new S('R8c-062', [{ battlefield: ['Etali, Primal Storm', ...n(6, 'Mountain')], library: ['Evercoat Ursine', 'Lab Rite', 'Forest', 'Swamp', 'Lab Dragon', 'Mountain', 'Forest', 'Mountain'] }, { library: ['Mind Stone', ...n(4, 'Island')] }], T8);
    const et = bf(s, 'Etali, Primal Storm'), [eu, ri, , , dr] = s.t.players[0].zones.library, ms = libTop(s, 1); att(s, [et]); stack_(s); res(s, "Etali's trigger resolved", [consume(s, /cast/i, 0, ms, eu)]); stack_(s); topOf(s); zones(s, 'exile'); lands(s); res(s, 'top of the stack resolved'); stack_(s); ch(s, eu); const hd = [consume(s, /hideaway/i, 0, ri, dr)]; W(s, hd, () => { res(s, 'first hideaway resolved'); zone(s, 'exile'); lib(s, 0, 5); res(s, 'second hideaway resolved'); zone(s, 'exile'); lib(s, 0, 5); });
    memo(s, eu); stack_(s); if (s.snap?.stack.items.length) res(s, 'Mind Stone resolved'); ch(s, ms); blk(s); dmg(s); goto_(s, 10, 'main1'); att(s, [eu]); blk(s); dmg(s); stack_(s); res(s, "Ursine's trigger resolved", [[/play|cast|which/i, castIt(s, dr), 0, true]]); stack_(s); topOf(s); who(s); lands(s); zone(s, 'exile'); if (s.snap?.stack.items.length) res(s, 'Lab Dragon resolved'); ch(s, dr); zone(s, 'exile');
  },
  'R8c-066'() {
    const s = new S('R8c-066', [{ battlefield: ["Neyali, Suns' Vanguard", ...n(3, 'Mountain'), ...n(2, 'Swamp')], hand: ['Smaug, Wicked Worm'], library: ['Swamp', 'Reckless Fireweaver', 'Lab Bear', ...n(4, 'Mountain')] }, { battlefield: ['Lab Relic', 'Mind Stone'] }], T8);
    const sp = oldToken(s, 'Spirit', [], 1, 1), sm = inz(s, 'Smaug, Wicked Worm', 'hand'), rf = s.t.players[0].zones.library[1]; ch(s, sp); cast(s, sm, 0, [...n(3, 'Mountain'), ...n(2, 'Swamp')]); lands(s); stack_(s); res(s, 'Smaug resolved'); stack_(s); res(s, "Smaug's trigger resolved"); many(s, 'Treasure'); cntHands(s); goto_(s, 10, 'main1'); zone(s, 'hand'); many(s, 'Treasure'); att(s, [sp]); ch(s, sp); stack_(s); down1(s, 'attack trigger'); zone(s, 'exile'); offered(s, rf); blk(s); dmg(s); if (s.t.step === 'combat_damage' && s.t.players[1].life > 38) dmg(s); lives(s);
    next(s, 'main2'); offered(s, rf); costs(s, rf); cast(s, rf, 0, treas(s).slice(0, 2).map((t) => `${t}:R`), [], {}, 'exile'); s.show('Fireweaver cast'); float(s); stack_(s); down1(s, 'stack item', [], () => { cntHands(s); lives(s); }); zone(s, 'hand'); all(s);
  },
  'R8c-070'() {
    const O = 'Ojer Kaslem, Deepest Growth // Temple of Cultivation', s = new S('R8c-070', [{ battlefield: ['Absorbing Man and Titania', O, ...n(2, 'Mountain'), 'Forest'], hand: ["Kazuul's Fury // Kazuul's Cliffs"], library: ['Lab Dragon', 'Forest', ...n(10, 'Lab Rite'), ...n(4, 'Mountain')] }, {}], T8);
    const ok = bf(s, O), kf = s.t.players[0].zones.hand[0], [dr, fo] = s.t.players[0].zones.library, f1 = bf(s, 'Forest'); att(s, [ok]); blk(s); dmg(s); stack_(s); res(s, 'damage trigger resolved', [consume(s, /creature|land|battlefield/i, 0, dr, fo)]); look(s, dr, fo); cntHands(s); next(s, 'main2'); costs(s, kf); cast(s, kf, 0, [...n(2, 'Mountain'), f1], [tg(s, 0, 'p1'), [/sacrifice/i, these(s, ok), 0]]); s.show("Kazuul's Fury cast"); lands(s); stack_(s); topOf(s); res(s, 'dies trigger resolved'); ch(s, ok); res(s, "Kazuul's Fury resolved"); lives(s); zone(s, 'graveyard');
  },
  'R8c-074'() {
    const I = "Innkeeper's Talent", K = 'Skullbriar, the Walking Grave', s = new S('R8c-074', [{ battlefield: [I, ...n(4, 'Swamp')], hand: ["Astarion's Thirst"], command: [K] }, {}, { battlefield: ['Lab Dragon'] }, { battlefield: n(4, 'Island'), hand: ['Lab Bounce'] }], T8);
    const sk = cmd(s), it = bf(s, I), dr = bf(s, 'Lab Dragon', 2); setLevel(s, it, 3); ch(s, sk); cast(s, "Astarion's Thirst", 0, n(4, 'Swamp'), [tg(s, 0, dr)]); topOf(s); lands(s); res(s, 'Thirst resolved', [[/commander|which/i, these(s, sk), 0]]); ch(s, sk); zones(s, 'exile'); W(s, [tg(s, 0, sk)], () => next(s, 'beginning_of_combat')); stack_(s); res(s, 'Talent trigger resolved', [tg(s, 0, sk)]); ch(s, sk);
    cast(s, 'Lab Bounce', 3, n(2, 'Island'), [tg(s, 3, sk)]); stack_(s); res(s, 'ward resolved', [[/pay|ward/i, false, 3]]); zones(s, 'graveyard'); stack_(s); lands(s, 3); att(s, [sk]); blk(s); dmg(s); people(s); lost(s); stack_(s); res(s, "Skullbriar's trigger resolved"); ch(s, sk);
  },
  'R8c-078'() {
    const s = new S('R8c-078', [{ battlefield: ['Exalted Sunborn', 'Generous Plunderer'] }, { battlefield: ['Lab Relic'] }], T8);
    const xs = bf(s, 'Exalted Sunborn'), gp = bf(s, 'Generous Plunderer'); fromEnd(s, 8, 0, 'upkeep'); stack_(s); res(s, "Plunderer's trigger resolved", [tg(s, 0, 'p1'), [/create|treasure/i, true, 0]].reverse()); stack_(s); topOf(s); many(s, 'Treasure'); res(s, 'follow-up trigger resolved', [tg(s, 0, 'p1')]); many(s, 'Treasure'); many(s, 'Treasure', 1); stack_(s); att(s, [gp, xs]); stack_(s); res(s, "Plunderer's attack trigger resolved"); lives(s); blk(s); dmg(s);
  },
  'R8c-082'() {
    const s = new S('R8c-082', [{ battlefield: ['Lab Bear', ...n(4, 'Swamp'), ...n(4, 'Island')], hand: ['Phenomenon Investigators', 'Damnation'] }, { battlefield: ['Lab Dragon'] }], T8);
    oldToken(s, 'Spirit', [], 1, 1); const pi = inz(s, 'Phenomenon Investigators', 'hand'); cast(s, pi, 0, [...n(3, 'Island'), 'Swamp']); lands(s); res(s, 'Investigators resolved', [[/enters|choose one/i, pick(s, /believe/i), 0]]); ch(s, pi); stack_(s); cast(s, 'Damnation', 0, ['Island', ...n(3, 'Swamp')]); lands(s); res(s, 'Damnation resolved'); zones(s, 'graveyard'); stack_(s); down1(s, 'trigger'); boards(s);
  },
  'R8c-086'() {
    const s = new S('R8c-086', [{ battlefield: ['The Earth Crystal', ...n(2, 'Forest')], hand: ['Mossborn Hydra', 'Forest'] }, { battlefield: ['Haywire Mite', 'Forest'] }], T8);
    const ec = bf(s, 'The Earth Crystal'), mh = inz(s, 'Mossborn Hydra', 'hand'), fo = inz(s, 'Forest', 'hand'), hm = bf(s, 'Haywire Mite', 1); costs(s, mh); cast(s, mh, 0, n(2, 'Forest')); lands(s); res(s, 'Hydra resolved'); ch(s, mh); landNow(s, fo); stack_(s); use(s, hm, other, 1, ['Forest'], [tg(s, 1, ec)]); s.show('Mite activated'); stack_(s); res(s, "Mite's dies trigger resolved"); lives(s); res(s, "Mite's ability resolved"); zones(s, 'exile'); stack_(s); res(s, 'landfall trigger resolved'); ch(s, mh);
  },
  'R8c-090'() {
    const M = 'Mjölnir, Hammer of Thor', s = new S('R8c-090', [{ battlefield: ['Stridehangar Automaton', 'Academy Manufactor', 'Ragavan, Nimble Pilferer', ...n(5, 'Mountain')], hand: [M] }, { battlefield: ['Lab Ox'], library: ['Forest'] }], T8);
    const sa = bf(s, 'Stridehangar Automaton'), ra = bf(s, 'Ragavan, Nimble Pilferer'), mj = inz(s, M, 'hand'), ox = bf(s, 'Lab Ox', 1), fo = libTop(s, 1); cast(s, mj, 0, n(4, 'Mountain')); res(s, 'Mjölnir resolved', [tg(s, 0, ox)]); stack_(s); topOf(s); res(s, 'enters trigger resolved'); zones(s, 'graveyard'); abs(s, mj); attempt(s, 'equip Stridehangar Automaton', () => use(s, mj, kw('equip'), 0, ['Mountain'], [tg(s, 0, sa)])); use(s, mj, kw('equip'), 0, ['Mountain'], [tg(s, 0, ra)]); lands(s); res(s, 'equip resolved'); look(s, mj, ra);
    att(s, [ra]); blk(s); dmg(s); stack_(s); res(s, "Ragavan's trigger resolved", [[/first|appl|order/i, pick(s, /Automaton/), 0]]); all(s); zones(s, 'exile'); offered(s, fo); next(s, 'main2'); drops(s); attempt(s, "Opp's exiled Forest as a land", () => landNow(s, fo)); lives(s);
  },
  'R8c-094'() {
    const s = new S('R8c-094', [{ battlefield: ['Trail of Mystery', ...n(3, 'Mountain')], hand: ['Thelonite Hermit'], command: ['Yarus, Roar of the Old Gods'], library: ['Forest', 'Mountain', 'Lab Rite', 'Lab Rite', 'Mountain'] }, { battlefield: ['Lab Ox'] }], T8);
    cmd(s); const th = inz(s, 'Thelonite Hermit', 'hand'), ox = bf(s, 'Lab Ox', 1); costs(s, th, 0, { faceDown: 'morph' }); cast(s, th, 0, n(3, 'Mountain'), [], { faceDown: 'morph' }); s.show('Hermit cast face down'); lands(s); topOf(s); res(s, 'Hermit resolved'); ch(s, th); stack_(s); res(s, "Trail's trigger resolved", [[/search/i, grab(s, 'Forest'), 0]]); zone(s, 'hand'); att(s, [th]); stack_(s); blk(s, [[ox, th]]); dmg(s); zone(s, 'graveyard'); stack_(s); res(s, "Yarus's trigger resolved"); ch(s, th); stack_(s);
    down1(s, 'trigger', [[/search/i, grab(s, 'Mountain'), 0, true]], () => ch(s, th)); all(s); zone(s, 'hand'); lives(s); cntHands(s);
  },
  'R8c-098'() {
    const s = new S('R8c-098', [{ battlefield: ['Allosaurus Shepherd', 'Lab Elf', 'Elven Chorus', ...n(5, 'Forest')], command: ['Tyvar the Bellicose'], library: ['Arbor Elf'] }, {}], T8);
    const ty = cmd(s), as = bf(s, 'Allosaurus Shepherd'), el = bf(s, 'Lab Elf'), ae = libTop(s); abs(s, as); abs(s, el); use(s, as, (a) => other(a), 0, [...perms(s, 'Forest'), `${el}:G`]); s.show('Shepherd activated'); lands(s); float(s); stack_(s); res(s, "Lab Elf's counter trigger resolved"); ch(s, el); res(s, "Shepherd's ability resolved"); look(s, ty, as, el); topSeen(s); offered(s, ae); costs(s, ae); cast(s, ae, 0, [`${as}:G`], [], {}, 'library'); s.show('Arbor Elf cast'); stack_(s); topSeen(s); res(s, "Shepherd's counter trigger resolved"); ch(s, as); res(s, 'Arbor Elf resolved'); stack_(s); look(s, ty, as, el, ae); float(s);
  },
  'R8c-102'() {
    const s = new S('R8c-102', [{ battlefield: ['Rhythm of the Wild', 'Swiftfoot Boots', ...n(5, 'Forest'), ...n(4, 'Mountain')], hand: ['Thelonite Hermit'] }, { battlefield: [...n(4, 'Island'), ...n(4, 'Swamp')], hand: ['Lab No', 'Lab Kill'] }], T8);
    const th = inz(s, 'Thelonite Hermit', 'hand'), sb = bf(s, 'Swiftfoot Boots'); cast(s, th, 0, n(3, 'Mountain'), [], { faceDown: 'morph' }); lands(s); stack_(s); cast(s, 'Lab No', 1, n(2, 'Island'), [[/target/i, (q) => { if (q.kind === 'may') return true; s.note(`runner: offered: ${(q.among ?? []).map((i) => s.label(i)).join(', ')}`); return q.among.slice(0, 1); }, 1]]); stack_(s); res(s, 'Lab No resolved'); zones(s, 'graveyard'); stack_(s); res(s, 'the face-down spell resolved', [[/riot|counter|haste/i, pick(s, /counter/i), 0]]); ch(s, th);
    use(s, sb, kw('equip'), 0, ['Mountain'], [tg(s, 0, th)]); res(s, 'equip resolved'); ch(s, th); attempt(s, 'Lab Kill on the face-down creature', () => cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, th)])); att(s, [th]); blk(s); dmg(s); next(s, 'main2'); prio(s, 0); faceUp(s, th, 0, n(5, 'Forest')); s.show('Hermit turned up'); lands(s); stack_(s); look(s, th, sb); res(s, "Hermit's trigger resolved"); many(s, 'Saproling'); ch(s, th);
  },
  'R8c-106'() {
    const s = new S('R8c-106', [{ battlefield: ['Yedora, Grave Gardener', 'Skittering Precursor', 'Evolutionary Leap', 'Forest'], library: ['Mountain', 'Lab Rite', 'Lab Bear', 'Lab Ox'] }, {}], T8);
    const sp = bf(s, 'Skittering Precursor'), el = bf(s, 'Evolutionary Leap'); use(s, el, other, 0, ['Forest'], [[/sacrifice/i, these(s, sp), 0]]); s.show('Leap activated'); lands(s); stack_(s); W(s, [[/face down|return/i, true, 0]], () => { res(s, 'top trigger resolved'); stack_(s); res(s, 'next trigger resolved'); }); ch(s, sp); all(s); abs(s, sp); stack_(s); res(s, 'Leap ability resolved'); zone(s, 'hand'); lib(s, 0, 3); const tok = mineAll(s).find((i) => s.t.cards[i].isToken); ch(s, tok);
    use(s, el, other, 0, [`${sp}:G`], [[/sacrifice/i, these(s, tok), 0]]); s.show('Leap activated again'); lands(s); ch(s, sp); stack_(s); down1(s, 'stack item'); zone(s, 'hand'); lib(s, 0, 3); zone(s, 'graveyard'); all(s); if (s.zoneOf(sp) === 'battlefield') ch(s, sp);
  },
  'R8c-110'() {
    const s = new S('R8c-110', [{ battlefield: ["Saryth, the Viper's Fang", 'Contaminant Grafter', 'Lab Bear', 'Forest'] }, { battlefield: ['Lab Ox', ...n(8, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const sa = bf(s, "Saryth, the Viper's Fang"), cg = bf(s, 'Contaminant Grafter'), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox', 1), lk = inz(s, 'Lab Kill', 'hand', 1); next(s, 'beginning_of_combat'); look(s, cg, be, sa); attempt(s, 'Lab Kill on the untapped Contaminant Grafter', () => cast(s, lk, 1, n(2, 'Swamp'), [tg(s, 1, cg)])); att(s, [cg, be]); look(s, cg, be); cast(s, lk, 1, n(2, 'Swamp'), [tg(s, 1, cg)]); s.show('Lab Kill cast'); abs(s, sa);
    use(s, sa, other, 0, ['Forest'], [tg(s, 0, cg)]); s.show('Saryth activated'); stack_(s); res(s, "Saryth's ability resolved"); look(s, cg, sa); combat(s); res(s, 'Lab Kill dealt with'); zones(s, 'graveyard'); blk(s, [[ox, cg]]); dmg(s, [[/assign|damage|divide|trample/i, divideBy(s, (l) => (/Ox/.test(l) ? 3 : 2)), 0]]); people(s); zones(s, 'graveyard'); stack_(s); res(s, "Grafter's trigger resolved", [[/proliferate|which/i, these(s, 'p1'), 0]]); people(s); stack_(s);
  },
  'R8c-114'() {
    const s = new S('R8c-114', [{ battlefield: ['Jetmir, Nexus of Revels', ...n(8, 'Lab Bear')] }, { battlefield: ['Stick, Fearless Mentor'] }], T8);
    const je = bf(s, 'Jetmir, Nexus of Revels'), be = perms(s, 'Lab Bear')[0], st = bf(s, 'Stick, Fearless Mentor', 1); look(s, je, be); att(s, [je, be]); look(s, je, be); blk(s, [[st, be]]); dmg(s, [[/assign|damage|divide|trample/i, divideBy(s, (l) => (/Stick/.test(l) ? 1 : 4)), 0]]); zones(s, 'graveyard'); all(s); combat(s); if (s.t.step === 'combat_damage' || /damage/.test(s.t.step)) dmg(s); lives(s); all(s);
  },
  'R8c-118'() {
    const s = new S('R8c-118', [{ battlefield: n(3, 'Mountain'), hand: ['Cursed Mirror'], command: ['Goro-Goro and Satoru'] }, { battlefield: ['Lab Dragon'] }], T8);
    const gg = cmd(s), dr = bf(s, 'Lab Dragon', 1), cm = inz(s, 'Cursed Mirror', 'hand'); tapd(s, dr); cast(s, cm, 0, n(3, 'Mountain')); lands(s); res(s, 'Mirror resolved', [[/copy/i, these(s, dr), 0]]); ch(s, cm); abs(s, cm); stack_(s); s.note('runner: a try: the Mirror tapped for {R}'); use(s, cm, mana, 0, []); float(s); att(s, [cm, gg]); blk(s); dmg(s); stack_(s); down1(s, 'trigger'); all(s); goto_(s, 9, 'upkeep'); all(s); abs(s, cm);
  },
  'R8c-122'() {
    const M = "Multani, Yavimaya's Avatar", s = new S('R8c-122', [{ battlefield: [M, ...n(6, 'Forest')], graveyard: n(2, 'Forest') }, { battlefield: ['Lab Dragon', ...n(5, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const mu = bf(s, M), dr = bf(s, 'Lab Dragon', 1), [f1, f2] = perms(s, 'Forest'); ch(s, mu); att(s, [mu]); blk(s, [[dr, mu]]); dmg(s, [[/assign|damage|divide|trample/i, divideBy(s, (l) => (/Dragon/.test(l) ? 5 : 3)), 0]]); ch(s, mu); s.note(`runner: damage marked on Multani: ${JSON.stringify(s.snap?.overlay.damage?.[mu] ?? 0)}`); zones(s, 'graveyard'); next(s, 'main2'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, mu)]); res(s, 'Kill resolved'); zone(s, 'graveyard'); offered(s, mu); abs(s, mu);
    use(s, mu, other, 0, [f1, f2], [[/return|land/i, these(s, f1, f2), 0]]); s.show('Multani activated'); stack_(s); lands(s); zone(s, 'hand'); res(s, "Multani's ability resolved"); zone(s, 'hand'); zone(s, 'graveyard'); lands(s);
  },
  'R8c-126'() {
    const K = 'Kozilek, Butcher of Truth', s = new S('R8c-126', [{ battlefield: ['Dragonlord Dromoka', K], graveyard: ['Lab Rite', 'Lab Bolt'], library: n(10, 'Forest') }, { battlefield: [...n(5, 'Swamp'), 'Lab Ox', 'Lab Bear', 'Lab Relic'], hand: ['Lab Kill'] }], T8);
    trimLib(s, 0, 10); const dd = bf(s, 'Dragonlord Dromoka'), ko = bf(s, K), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1), re = bf(s, 'Lab Relic', 1), [w1, w2] = perms(s, 'Swamp', 1), lk = inz(s, 'Lab Kill', 'hand', 1); att(s, [dd, ko]); stack_(s); attempt(s, 'Lab Kill on Kozilek during this turn', () => cast(s, lk, 1, n(2, 'Swamp'), [tg(s, 1, ko)])); res(s, 'annihilator resolved', [consume(s, /sacrifice/i, 1, be, re, w1, w2)]); zone(s, 'graveyard', 1); lands(s, 1); blk(s, [[ox, ko]]); dmg(s); zone(s, 'graveyard', 1);
    goto_(s, 9, 'main1'); cast(s, lk, 1, n(2, 'Swamp'), [tg(s, 1, ko)]); res(s, 'Kill resolved'); zone(s, 'graveyard'); stack_(s); cntHands(s); res(s, "Kozilek's trigger resolved"); zone(s, 'graveyard'); cntHands(s); s.note(`runner: the library of You holds: ${s.t.players[0].zones.library.map((i) => s.name(i)).sort().join(', ')}`);
  },
  'R8c-130'() {
    const W_ = 'Wan Shi Tong, Librarian', s = new S('R8c-130', [{ battlefield: ['Kang the Conqueror', ...n(8, 'Island')], hand: [W_], library: n(14, 'Island') }, { battlefield: ['Lab Dragon'] }], T8);
    trimLib(s, 0, 14); const ka = bf(s, 'Kang the Conqueror'), dr = bf(s, 'Lab Dragon', 1), ws = inz(s, W_, 'hand'); tapd(s, dr); abs(s, ka); use(s, ka, other, 0, n(8, 'Island')); s.show('power-up activated'); lands(s); stack_(s); res(s, 'power-up resolved'); ch(s, ka); att(s, [ka]); blk(s); dmg(s); goto_(s, 9, 'main1'); lands(s); cntHands(s); attempt(s, 'power-up again', () => use(s, ka, other, 0, n(8, 'Island')));
    costs(s, ws, 0, { x: 5 }); cast(s, ws, 0, n(7, 'Island'), [[/value of X|choose X|X\b/i, num(5), 0]], { x: 5 }); lands(s); stack_(s); topOf(s); res(s, 'Wan Shi Tong resolved'); ch(s, ws); stack_(s); cntHands(s); res(s, "Wan Shi Tong's trigger resolved"); ch(s, ws); cntHands(s); att(s, [ka]); blk(s); dmg(s); goto_(s, 10, 'main1'); ch(s, dr); att(s, [dr], 0); blk(s, [[ws, dr]]); dmg(s); ch(s, ws); s.note(`runner: damage marked on Wan Shi Tong: ${JSON.stringify(s.snap?.overlay.damage?.[ws] ?? 0)}`); zones(s, 'graveyard');
  },
  'R8c-134'() {
    const G = 'Groundchuck & Dirtbag', M = 'Michelangelo, Improviser', s = new S('R8c-134', [{ battlefield: [G, 'Lab Bear', ...n(2, 'Forest')], hand: [M, 'Forest'] }, { battlefield: ['Lab Dragon'] }, {}], T8);
    const gd = bf(s, G), be = bf(s, 'Lab Bear'), mi = inz(s, M, 'hand'), fo = inz(s, 'Forest', 'hand'), dr = bf(s, 'Lab Dragon', 1); att(s, [[gd, 1], [be, 2]]); blk(s, [[dr, gd]]); costs(s, mi); drops(s); cast(s, mi, 0, n(2, 'Forest'), [[/return|unblocked/i, these(s, be), 0]], { alt: 'sneak' }); s.show('Michelangelo cast'); lands(s); float(s); stack_(s); zone(s, 'hand'); res(s, 'Michelangelo resolved'); ch(s, mi); combat(s);
    dmg(s, [[/assign|damage|divide|trample/i, divideBy(s, (l) => (/Dragon/.test(l) ? 5 : 3)), 0]]); ch(s, gd); zones(s, 'graveyard'); stack_(s); res(s, "Michelangelo's trigger resolved", [consume(s, /./, 0, be, fo)]); look(s, be, fo); combat(s); drops(s); zone(s, 'hand');
  },
  'R8c-138'() {
    const O = 'Ozai, the Phoenix King', E = 'Etali, Primal Storm', s = new S('R8c-138', [{ battlefield: ['Firebending Student', 'Mountain'], hand: ['Lightning Bolt', E], command: [O] }, { battlefield: ['Lab Ox'] }], T8);
    const oz = cmd(s), fs = bf(s, 'Firebending Student'), et = inz(s, E, 'hand'), ox = bf(s, 'Lab Ox', 1); att(s, [oz, fs]); stack_(s); cast(s, 'Lightning Bolt', 0, ['Mountain'], [tg(s, 0, 'p1')]); s.show('Bolt cast'); stack_(s); res(s, 'prowess resolved'); ch(s, fs); res(s, 'Bolt resolved'); lives(s); res(s, 'first firebending resolved'); float(s); res(s, 'second firebending resolved'); float(s); look(s, oz, fs); tryBlk(s, 'Lab Ox blocks Ozai', [[ox, oz]]); blk(s); float(s); dmg(s); float(s); next(s, 'main2'); float(s); ch(s, oz);
    costs(s, et); cast(s, et, 0, []); s.show('Etali cast'); float(s); ch(s, oz); topOf(s); res(s, 'Etali resolved'); all(s);
  },
  'R8c-142'() {
    const s = new S('R8c-142', [{ battlefield: ['Tributary Instructor', 'Lab Bear', 'Evolutionary Leap', 'Forest'], library: ['Lab Rite', 'Forest', 'Lab Ox', ...n(4, 'Forest')] }, { battlefield: ['Lab Dragon'] }], T8);
    const ti = bf(s, 'Tributary Instructor'), be = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1); W(s, [tg(s, 0, be)], () => att(s, [ti, be])); stack_(s); topOf(s); res(s, 'mentor resolved'); ch(s, be); blk(s, [[dr, be]]); use(s, bf(s, 'Evolutionary Leap'), other, 0, ['Forest'], [[/sacrifice/i, these(s, be), 0]]); s.show('Leap activated'); down1(s, 'stack item', [], () => { zone(s, 'hand'); lib(s, 0, 3); }); dmg(s); ch(s, dr); s.note(`runner: damage marked on Lab Dragon: ${JSON.stringify(s.snap?.overlay.damage?.[dr] ?? 0)}`);
  },
  'R8c-146'() {
    const s = new S('R8c-146', [{ battlefield: ['Sphere Grid', ...n(3, 'Forest')], hand: ['Bumi, Unleashed'] }, { battlefield: ['Lab Bear'] }], { turn: 6 });
    s.note('runner: Bumi enters by hand two turns earlier, so that the engine itself animates the Forest'); const [fa, f2, f3] = perms(s, 'Forest'), be = bf(s, 'Lab Bear', 1), bu = byHand(s, 'Bumi, Unleashed', 0, [tg(s, 0, fa)]); resAll(s, 'before the play: earthbend resolved', [tg(s, 0, fa)]); ch(s, fa); goto_(s, 8, 'main1'); tapd(s, f2); tapd(s, f3); look(s, bu, fa); att(s, [bu, fa]); blk(s); dmg(s); stack_(s); down1(s, 'trigger', [], () => { look(s, bu, fa); lands(s); });
    goto_(s, 8, 'beginning_of_combat'); lands(s); tryAtt(s, 'Bumi attacks in the second combat', [[bu, 1]]); att(s, [fa]); blk(s, [[be, fa]]); dmg(s, [[/assign|damage|divide|trample/i, divideBy(s, (l) => (/Bear/.test(l) ? 2 : 3)), 0]]); stack_(s); down1(s, 'trigger'); ch(s, fa); zones(s, 'graveyard');
  },
  'R8c-150'() {
    const K = 'Skullbriar, the Walking Grave', s = new S('R8c-150', [{ battlefield: [...n(2, 'Swamp'), ...n(2, 'Forest')], hand: ['Fully Grown'], command: [K] }, { battlefield: ['Lab Bear', ...n(5, 'Swamp')], hand: ['Lab Kill', 'Bojuka Bog'] }], T8);
    const sk = cmd(s, 0, { '+1/+1': 2 }), be = bf(s, 'Lab Bear', 1), bb = inz(s, 'Bojuka Bog', 'hand', 1); ch(s, sk); cast(s, 'Fully Grown', 0, [...n(2, 'Swamp'), 'Forest'], [tg(s, 0, sk)]); res(s, 'Fully Grown resolved'); ch(s, sk); att(s, [sk]); blk(s, [[be, sk]]); dmg(s, [[/assign|damage|divide|trample/i, divideBy(s, (l) => (/Bear/.test(l) ? 2 : 4)), 0]]); stack_(s); down1(s, "Skullbriar's trigger", [], () => ch(s, sk)); next(s, 'main2'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, sk)]); res(s, 'Kill resolved', [[/command zone/i, false, 0]]); zone(s, 'graveyard'); s.note(`runner: counters on Skullbriar: ${JSON.stringify(s.t.cards[sk].counters)}`);
    goto_(s, 9, 'main1', [[/command zone/i, false, 0]].slice(1)); zone(s, 'graveyard'); W(s, [tg(s, 1, 'p0')], () => play_(s, bb, 'plays Bojuka Bog')); s.show('Bog played'); lands(s, 1); stack_(s); res(s, "Bog's trigger resolved", [[/command zone/i, true, 0]]); zones(s, 'graveyard'); zone(s, 'exile'); zone(s, 'command'); s.note(`runner: counters on Skullbriar: ${JSON.stringify(s.t.cards[sk].counters)}`); goto_(s, 10, 'main1'); costs(s, sk); cast(s, sk, 0, [...n(2, 'Swamp'), ...n(2, 'Forest')], [], {}, 'command'); s.show('Skullbriar cast'); lands(s); res(s, 'Skullbriar resolved'); ch(s, sk); zone(s, 'exile');
  },
  'R8c-154'() {
    const s = new S('R8c-154', [{ battlefield: [...n(4, 'Forest'), 'Swamp', 'Mountain'], hand: ['Scapeshift'], library: ['Lab Rite', 'Lab Bear', 'Forest', 'Swamp', 'Mountain', 'Forest', 'Lab Ox', 'Lab Ox'], command: ['Hearthhull, the Worldseed'] }, {}], T8);
    trimLib(s, 0, 8); const hh = cmd(s, 0, { charge: 8 }), [f1, f2, f3, f4] = perms(s, 'Forest'), sw = bf(s, 'Swamp'); ch(s, hh); abs(s, hh); cast(s, 'Scapeshift', 0, [f1, f2, f3, f4]); s.show('Scapeshift cast'); lands(s); stack_(s); use(s, hh, (a) => other(a) && a.keyword !== 'station' && /sacrifice/.test(JSON.stringify(a.costs)), 0, [sw], [[/sacrifice/i, these(s, f1), 0]]); s.show('Hearthhull activated'); lands(s); stack_(s); res(s, 'sacrifice trigger resolved'); lives(s); cntHands(s); res(s, 'Hearthhull ability resolved'); lives(s); zone(s, 'hand'); drops(s); stack_(s);
    res(s, 'Scapeshift resolved', [[/sacrifice/i, these(s, f2, f3, f4, sw), 0], [/search|library/i, grab(s, 'Forest', 'Swamp', 'Mountain', 'Forest'), 0]]); lands(s); lives(s); stack_(s); down1(s, 'sacrifice trigger', [], () => lives(s)); lands(s); drops(s); zone(s, 'graveyard');
  },
  'R8c-158'() {
    const s = new S('R8c-158', [{ battlefield: ['Lab Ox', ...n(3, 'Island')], hand: ['Amazing Acrobatics'] }, { battlefield: ['Lab Dragon', 'Lab Bear', ...n(3, 'Swamp'), ...n(4, 'Island')], hand: ['Lab Kill', 'Lab Bounce'] }], T8);
    const ox = bf(s, 'Lab Ox'), aa = inz(s, 'Amazing Acrobatics', 'hand'), dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 1); fromEnd(s, 9, 1, 'main1'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, ox)]); stack_(s); let k = 0; cast(s, aa, 0, n(3, 'Island'), [[/choose .*(one|1|2|both)|mode/i, md(s, 0, 1), 0], [/target/i, (q) => (q.kind === 'may' ? true : (q.among ?? []).includes(dr) ? these(s, dr, be)(q) : spell(s, 'Lab Kill')(q)), 0, true]]); s.show('Acrobatics cast'); lands(s); topOf(s);
    cast(s, 'Lab Bounce', 1, n(2, 'Island'), [tg(s, 1, be)]); res(s, 'Bounce resolved'); zones(s, 'hand'); stack_(s); res(s, 'Acrobatics resolved'); boards(s); stack_(s); zones(s, 'graveyard'); if (s.snap?.stack.items.length) res(s, 'next resolved'); next(s, 'beginning_of_combat'); tryAtt(s, 'Lab Dragon attacks You', [[dr, 0]]); zones(s, 'graveyard'); zones(s, 'hand');
  },
  'R8c-162'() {
    const s = new S('R8c-162', [{ battlefield: ['Janice Rand, Essential Aide', 'Fleet Captain Christopher Pike', 'Island'], library: ['Lab Rite', 'Lab Bear', 'Forest', ...n(10, 'Plains')], command: ['Captain Kirk, Boldly Going'] }, {}], T8);
    trimLib(s, 0, 13); const ki = cmd(s), ja = bf(s, 'Janice Rand, Essential Aide'), pi = bf(s, 'Fleet Captain Christopher Pike'); order(s, /^Captain Kirk/, /^Janice/); att(s, [ki, ja]); look(s, ki, ja); stack_(s); abs(s, pi); const yesK = list(s, pi).findIndex((a) => other(a) && /untap/i.test(JSON.stringify(a).replace(/"cost.*?\]/, ''))); use(s, pi, yesK < 0 ? other : yesK, 0, ['Island'], [[/choose|mode|yes/i, pick(s, /yes|untap/i), 0], [/target/i, these(s, ja, ki), 0, true]].reverse()); s.show('Pike activated'); topOf(s); stack_(s); res(s, "Pike's ability resolved"); look(s, ki, ja, pi); combat(s); zone(s, 'hand'); lands(s); lib(s, 0, 3);
    res(s, "Janice's trigger resolved"); look(s, ki, ja); lands(s); lib(s, 0, 4); res(s, "Kirk's trigger resolved", [[/search where/i, pick(s, /only the library/i), 0], [/search your/i, grab(s, 'Plains'), 0]]); zone(s, 'hand'); lands(s); lib(s, 0, 4); stack_(s); blk(s); dmg(s); look(s, ki);
  },
  'R8c-166'() {
    const s = new S('R8c-166', [{ battlefield: ['Hellkite Tyrant', 'Lab Relic'] }, { battlefield: ['Lab Ox', 'Lightning Greaves', 'Mind Stone', 'Island'], library: ['Lab Rite', 'Forest'] }], T8);
    const ht = bf(s, 'Hellkite Tyrant'), ox = bf(s, 'Lab Ox', 1), lg = bf(s, 'Lightning Greaves', 1), ms = bf(s, 'Mind Stone', 1); wear(s, lg, ox, 1); look(s, ox, lg); att(s, [ht]); blk(s); dmg(s); stack_(s); topOf(s); use(s, ms, other, 1, ['Island']); s.show('Mind Stone activated'); stack_(s); res(s, 'Mind Stone ability resolved'); zone(s, 'hand', 1); zones(s, 'graveyard'); res(s, "Tyrant's trigger resolved"); all(s); all(s, 1); look(s, ox, lg); next(s, 'main2');
    attempt(s, 'Opp activates equip of Lightning Greaves', () => use(s, lg, kw('equip'), 1, [], [tg(s, 1, ox)])); use(s, lg, kw('equip'), 0, [], [tg(s, 0, ht)]); s.show('equip activated'); stack_(s); res(s, 'equip resolved'); look(s, lg, ht, ox);
  },
  'R8c-170'() {
    const s = new S('R8c-170', [{ battlefield: ['Bristly Bill, Spine Sower', 'Lab Ox'], hand: ['Bojuka Bog'], graveyard: ['Lab Bolt'] }, { graveyard: ['Lab Rite'] }, { graveyard: ['Lab Bear'], battlefield: n(5, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const bi = bf(s, 'Bristly Bill, Spine Sower'), ox = bf(s, 'Lab Ox'), bb = inz(s, 'Bojuka Bog', 'hand'); order(s, /^Bojuka/, /^Bristly/); W(s, [aim(s, 0, 'p2', ox)], () => landNow(s, bb)); s.show('Bog played'); lands(s); stack_(s); cast(s, 'Lab Kill', 2, n(2, 'Swamp'), [tg(s, 2, bi)]); res(s, 'Kill resolved'); zones(s, 'graveyard'); stack_(s); res(s, 'landfall trigger resolved'); ch(s, ox); res(s, "Bog's trigger resolved"); zones(s, 'graveyard'); zones(s, 'exile');
  },
  'R8c-174'() {
    const Y = 'Skysovereign, Consul Flagship', s = new S('R8c-174', [{ battlefield: ['Oswald Fiddlebender', Y, 'Plains'], library: ['Plains', 'Cybership', 'Plains', 'Consulate Dreadnought', ...n(10, 'Plains')], command: ['Kolodin, Triumph Caster'] }, { library: ['Lab Ox', 'Forest', ...n(4, 'Forest')] }], T8);
    trimLib(s, 0, 14); cmd(s); const os = bf(s, 'Oswald Fiddlebender'), sy = bf(s, Y), [ox, fo] = s.t.players[1].zones.library, cy = inz(s, 'Cybership', 'library'), cd = inz(s, 'Consulate Dreadnought', 'library'); abs(s, os); use(s, os, other, 0, ['Plains'], [[/sacrifice/i, these(s, sy), 0]]); s.show('Oswald activated'); stack_(s); shuffleTo(s, () => s.name(libTop(s)) === 'Plains', () => res(s, "Oswald's ability resolved", [[/search/i, grab(s, 'Cybership'), 0]])); stack_(s); res(s, "Kolodin's trigger resolved"); ch(s, cy);
    att(s, [cy]); blk(s); dmg(s); stack_(s); res(s, "Cybership's trigger resolved"); downs(s); look(s, ox, fo); for (const i of [ox, fo]) s.note(`runner: ${i}: owner ${nm(s, s.t.cards[i].owner)}, controller ${nm(s, s.t.cards[i].controller)}, tapped ${!!s.t.cards[i].tapped}`); for (const i of [ox, fo]) { seenBy(s, i, 0); seenBy(s, i, 1); } goto_(s, 10, 'main1'); downs(s); use(s, os, other, 0, ['Plains'], [[/sacrifice/i, these(s, fo), 0]]); s.show('Oswald activated again'); zones(s, 'graveyard'); stack_(s); res(s, "Oswald's ability resolved", [[/search/i, grab(s, 'Consulate Dreadnought'), 0]]); stack_(s); if (s.snap?.stack.items.length) res(s, "Kolodin's trigger resolved"); ch(s, cd); zones(s, 'graveyard');
  },
  'R8c-178'() {
    const s = new S('R8c-178', [{ battlefield: ['Lab Ox', 'Resurrection Orb'], library: n(10, 'Mountain') }, { battlefield: [...n(5, 'Swamp'), ...n(3, 'Mountain')], hand: ['Lab Kill', 'Chaos Warp'] }], T8);
    trimLib(s, 0, 10); const ox = bf(s, 'Lab Ox'), ro = bf(s, 'Resurrection Orb'); wear(s, ro, ox); ch(s, ox); att(s, [ox]); blk(s); dmg(s); next(s, 'main2'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, ox)]); res(s, 'Kill resolved'); zone(s, 'graveyard'); stack_(s); res(s, "Orb's trigger resolved"); zone(s, 'graveyard'); all(s); cast(s, 'Chaos Warp', 1, n(3, 'Mountain'), [tg(s, 1, ro)]); shuffleTo(s, () => !!bf(s, 'Mountain'), () => res(s, 'Chaos Warp resolved')); s.note(`runner: the Orb is in ${s.zoneOf(ro)}`); lands(s); drops(s); cntHands(s);
    next(s, 'end'); stack_(s); res(s, 'delayed trigger resolved'); ch(s, ox); s.note(`runner: the Orb is in ${s.zoneOf(ro)}`); zone(s, 'graveyard');
  },
  'R8c-182'() {
    const E = 'Etali, Primal Conqueror // Etali, Primal Sickness', s = new S('R8c-182', [{ battlefield: n(7, 'Mountain'), hand: [E], library: ['Forest', 'Lab Bear', ...n(4, 'Forest')] }, { battlefield: [...n(3, 'Plains'), ...n(2, 'Mountain')], hand: ['Lab Bolt', "Bilbo's Gambit"], library: ['Lab Rite', 'Forest'] }, { library: ['Mountain', 'Lab Dragon', ...n(4, 'Mountain')] }], T8);
    const et = s.t.players[0].zones.hand[0], lb = inz(s, 'Lab Bolt', 'hand', 1), bg = inz(s, "Bilbo's Gambit", 'hand', 1); cast(s, et, 0, n(7, 'Mountain')); res(s, 'Etali resolved'); stack_(s); cast(s, lb, 1, ['Mountain'], [tg(s, 1, 'p0')]); costs(s, bg, 1); cast(s, bg, 1, n(2, 'Plains'), [[/gift|promise/i, (q) => (q.kind === 'may' ? true : q.options ? pick(s, /Cara/)(q) : these(s, 'p2')(q)), 1, true], [/target/i, spell(s, 'Lab Bolt'), 1]]); s.show('Gambit cast'); lands(s, 1); topOf(s); stack_(s); res(s, 'Gambit resolved'); many(s, 'Treasure', 2); zone(s, 'hand', 1); lives(s); stack_(s);
    s.note('runner: the play names no answer to a question about casting them; all three are named if it is asked'); res(s, "Etali's trigger resolved", [consume(s, /cast/i, 0, s.t.players[0].zones.library[1], s.t.players[1].zones.library[0], s.t.players[2].zones.library[1])]); zones(s, 'exile'); stack_(s); for (const p of s.t.players) for (const i of p.zones.exile) offered(s, i); attempt(s, 'Opp casts Lab Bolt again', () => cast(s, lb, 1, ['Mountain'], [tg(s, 1, 'p0')])); all(s); lives(s);
  },
  'R8c-186'() {
    const D = 'Everything Comes to Dust', s = new S('R8c-186', [{ battlefield: ['Lab Bear', 'Lab Elf', 'Lab Ox', ...n(8, 'Plains')], hand: [D], library: n(10, 'Plains') }, { battlefield: ['Lab Bear', 'Plains'], hand: ['Path to Exile'] }, { battlefield: ['Lab Dragon', 'Lab Relic'] }, { battlefield: ['Lab Elf', 'Lab Shrine'] }], T8);
    trimLib(s, 0, 10); const be = bf(s, 'Lab Bear'), el = bf(s, 'Lab Elf'), ed = inz(s, D, 'hand'); costs(s, ed); cast(s, ed, 0, n(8, 'Plains'), [[/convoke/i, these(s, be, el), 0]]); s.show('Dust cast'); lands(s); look(s, be, el); float(s); topOf(s); cast(s, 'Path to Exile', 1, ['Plains'], [tg(s, 1, be)]); res(s, 'Path resolved', [[/search/i, grab(s, 'Plains'), 0, true]]); zone(s, 'exile'); lands(s); stack_(s); res(s, 'Dust resolved'); boards(s); zones(s, 'exile'); zones(s, 'graveyard');
  },
  'R8c-190'() {
    const W_ = 'Wan Shi Tong, Librarian', s = new S('R8c-190', [{ battlefield: n(3, 'Plains'), hand: ['Aven Interrupter'] }, { battlefield: n(5, 'Island'), hand: [W_], library: n(12, 'Island') }], T8);
    trimLib(s, 1, 12); const ws = inz(s, W_, 'hand', 1), ai = inz(s, 'Aven Interrupter', 'hand'); fromEnd(s, 9, 1, 'main1'); costs(s, ws, 1, { x: 3 }); cast(s, ws, 1, n(5, 'Island'), [], { x: 3 }); s.show('Wan Shi Tong cast'); lands(s, 1); cast(s, ai, 0, n(3, 'Plains')); W(s, [[/target/i, spell(s, W_), 0]], () => res(s, 'Interrupter resolved')); stack_(s); res(s, "Interrupter's trigger resolved"); stack_(s); zone(s, 'exile', 1); memo(s, ws); cntHands(s); offered(s, ws, 1);
    attempt(s, 'Wan Shi Tong from exile this same turn', () => cast(s, ws, 1, [], [], { alt: 'plotted' }, 'exile')); costs(s, ws, 1); goto_(s, 11, 'upkeep'); offered(s, ws, 1); attempt(s, 'Wan Shi Tong from exile in the upkeep', () => cast(s, ws, 1, n(2, 'Island'), [], { ...otherWay(s, ws, 1) }, 'exile')); goto_(s, 11, 'main1'); offered(s, ws, 1); costs(s, ws, 1); cntHands(s); cast(s, ws, 1, n(2, 'Island'), [], { ...otherWay(s, ws, 1) }, 'exile'); s.show('Wan Shi Tong cast from exile'); lands(s, 1); topOf(s); res(s, 'Wan Shi Tong resolved'); ch(s, ws); stack_(s); if (s.snap?.stack.items.length) res(s, 'its trigger resolved'); ch(s, ws); cntHands(s);
  },
  'R8c-194'() {
    const B = 'S.S. Botany Bay', s = new S('R8c-194', [{ battlefield: [B, 'Lab Ox'], graveyard: ['Lab Dragon', 'Lab Rite'] }, { graveyard: ['Lab Bear', 'Lab Rite'] }, {}], T8);
    const bb = mineAll(s)[0], ox = bf(s, 'Lab Ox'), dr = inz(s, 'Lab Dragon', 'graveyard'), be = inz(s, 'Lab Bear', 'graveyard', 1); counters(s, bb, 'charge', 5); ch(s, bb); abs(s, bb); use(s, bb, kw('station'), 0, [], [[/station|tap/i, these(s, ox), 0]]); s.show('station activated'); look(s, ox, bb); res(s, 'station resolved'); ch(s, bb); use(s, bb, (a) => other(a) && a.keyword !== 'station' && !/"station"/.test(JSON.stringify(a.costs)), 0, []); s.show('Botany Bay activated'); ch(s, bb); stack_(s);
    res(s, 'Botany Bay ability resolved', [[/exile/i, (q) => (q.kind === 'may' ? true : these(s, be)(q)), 1, true], [/exile/i, (q) => (q.kind === 'may' ? true : these(s, dr)(q)), 0, true]]); zones(s, 'exile'); zones(s, 'graveyard'); goto_(s, 11, 'main1'); ch(s, bb); att(s, [bb]); blk(s); dmg(s); stack_(s); res(s, "Botany Bay's trigger resolved"); look(s, dr, bb); zones(s, 'exile');
  },
  'R8c-198'() {
    const s = new S('R8c-198', [{ battlefield: ['Blood Artist', 'Anointed Procession', ...n(6, 'Plains'), ...n(2, 'Swamp')], hand: ['Raise the Alarm', 'Lab Wrath'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Bear'] }, {}], T8);
    cast(s, 'Raise the Alarm', 0, n(2, 'Plains')); res(s, 'Alarm resolved'); many(s, 'Soldier'); cast(s, 'Lab Wrath', 0, [...n(2, 'Plains'), ...n(2, 'Swamp')]); lands(s); W(s, [seqAll(s, 0, 'p1', 'p1', 'p1', 'p2', 'p2', 'p3', 'p3')], () => res(s, 'Wrath resolved')); s.note(`runner: ${s.snap?.stack.items.length} triggers on the stack`); s.snap?.stack.items.forEach((i) => s.note(`runner: ${i.source.name}: targets ${JSON.stringify(i.targets)}`)); zones(s, 'graveyard'); down1(s, 'trigger', [], () => lives(s)); boards(s);
  },
  'R8c-202'() {
    const H = 'Blast-Furnace Hellkite', s = new S('R8c-202', [{ hand: [H], command: ['Kaalia of the Vast'] }, {}, { battlefield: ['Lab Ox'] }], T8);
    const ka = cmd(s), bh = inz(s, H, 'hand'), ox = bf(s, 'Lab Ox', 2); att(s, [ka]); stack_(s); res(s, "Kaalia's trigger resolved", [[/battlefield|hand/i, these(s, bh), 0]]); look(s, ka, bh, ox); combat(s); blk(s); dmg(s); dmg(s); people(s); goto_(s, 10, 'main1'); att(s, [ox], 1); ch(s, ox); blk(s); dmg(s); dmg(s); people(s);
  },
  'R8c-206'() {
    const C = 'Champions of the Perfect', H = 'The Great Henge', s = new S('R8c-206', [{ battlefield: n(7, 'Forest'), hand: [C, 'Lab Elf', H, 'Arbor Elf'], library: ['Lab Rite', 'Lab Bear', ...n(4, 'Forest')] }, {}], T8);
    const cp = inz(s, C, 'hand'), el = inz(s, 'Lab Elf', 'hand'), gh = inz(s, H, 'hand'), ae = inz(s, 'Arbor Elf', 'hand'); costs(s, cp); costs(s, gh); cast(s, cp, 0, n(4, 'Forest'), [[/behold|reveal|exile|Elf/i, these(s, el), 0]]); s.show('Champions cast'); stack_(s); zone(s, 'exile'); zone(s, 'hand'); res(s, 'Champions resolved'); ch(s, cp); memo(s, cp); costs(s, gh); cast(s, gh, 0, n(3, 'Forest')); s.show('Henge cast'); lands(s); stack_(s); res(s, 'Henge resolved'); abs(s, gh); use(s, gh, mana, 0, []); float(s); lives(s);
    cast(s, ae, 0, []); s.show('Arbor Elf cast'); float(s); stack_(s); res(s, "Champions's trigger resolved"); zone(s, 'hand'); res(s, 'Arbor Elf resolved'); ch(s, ae); stack_(s); res(s, "Henge's trigger resolved"); zone(s, 'hand'); ch(s, ae); zone(s, 'exile'); float(s); lives(s);
  },
  'R8c-210'() {
    const H = 'Haldir, Lórien Lieutenant', s = new S('R8c-210', [{ battlefield: ['Allosaurus Shepherd', 'Lab Elf', ...n(12, 'Forest')], hand: [H] }, { battlefield: ['Lab Dragon'] }], T8);
    const ha = enter(s, H, 0, { '+1/+1': 3 }), as = bf(s, 'Allosaurus Shepherd'), el = bf(s, 'Lab Elf'), dr = bf(s, 'Lab Dragon', 1); look(s, ha, as, el); abs(s, ha); use(s, ha, other, 0, n(6, 'Forest')); lands(s); res(s, "Haldir's ability resolved"); look(s, ha, as, el); use(s, as, other, 0, n(6, 'Forest')); lands(s); res(s, "Shepherd's ability resolved"); look(s, ha, as, el); att(s, [ha, as, el]); look(s, ha, as, el); blk(s, [[dr, ha]]); dmg(s); ch(s, ha); s.note(`runner: damage marked on Haldir: ${JSON.stringify(s.snap?.overlay.damage?.[ha] ?? 0)}`); zones(s, 'graveyard');
  },
  'R8c-214'() {
    const E = 'Etali, Primal Conqueror // Etali, Primal Sickness', D = "Dragonhawk, Fate's Tempest", s = new S('R8c-214', [{ battlefield: [E, ...n(5, 'Mountain')], hand: [D], library: ['Not of This World', 'Fast Forward', ...n(6, 'Mountain')] }, { battlefield: n(5, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const et = mineAll(s)[0], dh = inz(s, D, 'hand'), [nw, ff] = s.t.players[0].zones.library; ch(s, et); cast(s, dh, 0, n(5, 'Mountain')); res(s, 'Dragonhawk resolved'); stack_(s); res(s, "Dragonhawk's trigger resolved"); zone(s, 'exile'); offered(s, nw); offered(s, ff); attempt(s, 'Lab Kill on Dragonhawk, to see what Not of This World would cost then', () => { const ok = cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, dh)]); prio(s, 0); costs(s, nw); return ok; });
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, et)]); s.show('Lab Kill cast'); prio(s, 0); costs(s, nw); offered(s, nw); cast(s, nw, 0, [], [[/target/i, spell(s, 'Lab Kill'), 0]], {}, 'exile'); s.show('Not of This World cast'); topOf(s); stack_(s); res(s, 'Not of This World resolved'); zones(s, 'graveyard'); zones(s, 'exile'); stack_(s); all(s); next(s, 'end'); stack_(s); down1(s, 'end step trigger'); lives(s); zone(s, 'exile');
  },
  'R8c-218'() {
    const s = new S('R8c-218', [{ battlefield: ['Soul of Windgrace', 'Birds of Paradise', ...n(2, 'Forest')], hand: ['Mountain'] }, { graveyard: ['Bayou'] }, { battlefield: ['Lab Dragon'] }, {}], T8);
    const so = bf(s, 'Soul of Windgrace'), bi = bf(s, 'Birds of Paradise'), mo = inz(s, 'Mountain', 'hand'), ba = inz(s, 'Bayou', 'graveyard', 1), dr = bf(s, 'Lab Dragon', 2); drops(s); att(s, [so], 2); stack_(s); topOf(s); res(s, "Soul's trigger resolved", [[/land|graveyard/i, these(s, ba), 0]]); ch(s, ba); s.note(`runner: Bayou: owner ${nm(s, s.t.cards[ba].owner)}, controller ${nm(s, s.t.cards[ba].controller)}`); drops(s); lands(s); blk(s, [[dr, so]]); abs(s, so); use(s, so, says(/indestructible/i), 0, [`${bi}:B`, ...n(2, 'Forest')], [[/discard/i, these(s, mo), 0]]); s.show("Soul's ability activated"); lands(s); ch(s, bi); zone(s, 'graveyard'); stack_(s); res(s, "Soul's ability resolved"); ch(s, so); combat(s);
    dmg(s); ch(s, so); s.note(`runner: damage marked on Soul: ${JSON.stringify(s.snap?.overlay.damage?.[so] ?? 0)}`); zones(s, 'graveyard');
  },
});
