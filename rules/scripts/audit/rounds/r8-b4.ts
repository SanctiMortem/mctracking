// @ts-nocheck
/** Audit round 8, chunk b4: transcripts of the described plays. `npx tsx <this file> R8b-004 …` plays some, without ids all. */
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

play({
  'R8b-004'() {
    const s = new S('R8b-004', [{ battlefield: ['Ancient Greenwarden', 'Tatyova, Benthic Druid', 'Lab Ox', ...n(4, 'Forest')], hand: ['Starfleet Communicator'], graveyard: ['Forest'], library: ['Lab Rite', 'Lab Elf', 'Plains', 'Lab Relic', 'Lab Shrine', 'Island', 'Lab Bear', 'Lab Dragon'] }, {}], T8);
    const gw = bf(s, 'Ancient Greenwarden'), ox = bf(s, 'Lab Ox'), gf = inz(s, 'Forest', 'graveyard'), sc = inz(s, 'Starfleet Communicator', 'hand'), [, , pl, , , is] = s.t.players[0].zones.library; landNow(s, gf, 'plays Forest from the graveyard'); stack_(s); drops(s); each(s, 'Tatyova trigger resolved', [], () => { lives(s); cntHands(s); });
    cast(s, sc, 0, n(3, 'Forest')); s.show('Communicator cast'); lands(s); stack_(s); down1(s, 'Communicator stack item'); many(s, 'Starfleet Communicator'); zone(s, 'graveyard'); const [c1, c2] = ons(s, 'Starfleet Communicator');
    use(s, c1, kw('equip'), 0, ['Forest'], [[/target/i, these(s, gw), 0]]); res(s, 'equip resolved'); use(s, c2, kw('equip'), 0, ['Forest'], [[/target/i, these(s, ox), 0]]); res(s, 'equip resolved'); ch(s, c1); ch(s, c2); abs(s, gw); abs(s, ox); lands(s);
    s.will(/order your/i, (q) => { s.note(`runner: the triggers to order: ${q.items.map((i) => i.label).join(' | ')}`); return [...q.items].sort((a, b) => (/Ox/.test(b.label) ? 1 : 0) - (/Ox/.test(a.label) ? 1 : 0)).map((i) => i.id); }, 0, true); att(s, [gw, ox]); stack_(s); s.rules = [];
    res(s, "Greenwarden's trigger resolved", [[/battlefield|land/i, these(s, pl), 0]]); ch(s, pl); stack_(s); while (s.snap?.stack.items.length > 1 && !s.crashed) { res(s, 'Tatyova trigger resolved'); lives(s); cntHands(s); } res(s, "Ox's trigger resolved", [[/battlefield|land/i, these(s, is), 0]]); ch(s, is); stack_(s); each(s, 'Tatyova trigger resolved', [], () => { lives(s); cntHands(s); });
    zone(s, 'hand'); blk(s); dmg(s); lib(s, 0, 3);
  },
  'R8b-008'() {
    const s = new S('R8b-008', [{ battlefield: ['The Caretaker', ...n(8, 'Island')], hand: ['Metallurgic Summonings', 'Consider the Prime Directive'], library: ['Lab Rite'] }, { battlefield: ['Lab Ox'], library: ['Forest', 'Swamp', 'Abrade', 'Lab Bear', 'Lab Elf'] }], T8);
    const ox = bf(s, 'Lab Ox', 1), cd = inz(s, 'Consider the Prime Directive', 'hand'), ab = s.t.players[1].zones.library[2]; cast(s, 'Metallurgic Summonings', 0, n(5, 'Island')); res(s, 'Summonings resolved'); costs(s, cd); cast(s, cd, 0, n(3, 'Island'), [[/choose \d|mode/i, md(s, 1), 0], [/target/i, these(s, ox), 0]]); s.show('Consider cast'); lands(s); stack_(s); topOf(s);
    down1(s, 'stack item', [], () => { ch(s, ox); cntHands(s); }); all(s); next(s, 'end', [[/target/i, see(s, 'p1'), 0]]); stack_(s); topOf(s); res(s, 'Caretaker trigger resolved', [[/choose \d|mode/i, md(s, 0), 0], [/target .*(creature|Abrade)|Abrade.*target/i, these(s, ox), 0], [/cast/i, these(s, ab), 0]]); zones(s, 'exile'); stack_(s); costs(s, ab); lands(s); down1(s, 'stack item', [], () => all(s)); ch(s, ox); zones(s, 'graveyard'); zones(s, 'exile'); all(s);
    who(s); goto_(s, 9, 'end'); stack_(s); s.note('runner: Opp\'s end step, nothing done'); zones(s, 'exile');
  },
  'R8b-012'() {
    const P = 'Pharika, God of Affliction', s = new S('R8b-012', [{ battlefield: [...n(4, 'Mountain'), 'Plains', 'Swamp', 'Forest'], hand: ['Djeru and Hazoret', 'Lab Bear'], library: [P, 'Forest', 'Lab Rite', 'Aurelia, the Warleader', 'Lab Elf', 'Lab Relic', 'Lab Shrine'] }, { graveyard: ['Lab Dragon'] }], T8);
    const dh = inz(s, 'Djeru and Hazoret', 'hand'), ph = libTop(s), dr = inz(s, 'Lab Dragon', 'graveyard', 1); cast(s, dh, 0, [...n(4, 'Mountain'), 'Plains']); res(s, 'Djeru and Hazoret resolved'); ch(s, dh); att(s, [dh]); ch(s, dh); stack_(s); res(s, 'attack trigger resolved', [[/exile|legendary/i, these(s, ph), 0]]); zone(s, 'exile'); lib(s, 0, 4); offered(s, ph); costs(s, ph);
    attempt(s, 'Pharika during combat', () => cast(s, ph, 0, [], [], { free: true }, 'exile')); blk(s); dmg(s); ch(s, dh); next(s, 'main2'); offered(s, ph); costs(s, ph); cast(s, ph, 0, [], [], { free: true }, 'exile'); s.show('Pharika cast'); topOf(s); lands(s); res(s, 'Pharika resolved'); ch(s, ph);
    use(s, ph, other, 0, ['Swamp', 'Forest'], [[/target/i, see(s, dr), 0]]); s.show('ability activated'); lands(s); res(s, 'ability resolved'); zones(s, 'exile'); zones(s, 'graveyard'); boards(s);
  },
  'R8b-016'() {
    const s = new S('R8b-016', [{ battlefield: ['Black Widow, Super Spy', 'Tomik, Izzet Sparkmage', ...n(2, 'Swamp')] }, { battlefield: ['Lab Bear'], library: ['Forest', 'Boros Charm', 'Lab Rite'] }, {}, {}], T8);
    const bw = bf(s, 'Black Widow, Super Spy'), to = bf(s, 'Tomik, Izzet Sparkmage'), be = bf(s, 'Lab Bear', 1), bc = s.t.players[1].zones.library[1]; ch(s, bw); att(s, [bw]); tryBlk(s, 'Lab Bear alone blocks Black Widow', [[be, bw]]); blk(s); dmg(s); stack_(s); res(s, 'Black Widow trigger resolved', [[/counter/i, false, 0]]); ch(s, bw); zones(s, 'exile'); next(s, 'main2'); offered(s, bc); costs(s, bc);
    cast(s, bc, 0, n(2, 'Swamp'), [[/choose \d|mode/i, md(s, 0), 0], [/target/i, see(s, 'p2'), 0]], {}, 'exile'); s.show('Charm cast'); lands(s); stack_(s); res(s, 'prowess resolved'); ch(s, to); res(s, 'Charm resolved'); lives(s); zones(s, 'graveyard'); ch(s, bw); ch(s, to);
  },
  'R8b-020'() {
    const s = new S('R8b-020', [{ battlefield: ['Lab Relic', ...n(7, 'Mountain')], hand: ['The Balrog of Moria', 'Vandalblast'], library: ['Lab Rite'] }, { battlefield: ['Sol Ring', 'Lightning Greaves', 'Lab Ox', 'The One Ring'] }], T8);
    const ba = inz(s, 'The Balrog of Moria', 'hand'), va = inz(s, 'Vandalblast', 'hand'); wear(s, bf(s, 'Lightning Greaves', 1), bf(s, 'Lab Ox', 1), 1); boards(s); use(s, ba, kw('cycling'), 0, n(4, 'Mountain')); s.show('Balrog cycled'); lands(s); stack_(s); zone(s, 'graveyard'); down1(s, 'stack item', [], () => { cntHands(s); s.note(`runner: ${treas(s).length} Treasures`); }); zone(s, 'hand'); zone(s, 'graveyard'); zone(s, 'exile');
    const tr = treas(s); costs(s, va); costs(s, va, 0, { alt: 'overload' }); cast(s, va, 0, [...n(3, 'Mountain'), ...tr.map((i) => `${i}:R`)], [], { alt: 'overload' }); s.show('Vandalblast cast'); topOf(s); lands(s); all(s); float(s); res(s, 'Vandalblast resolved'); boards(s); zones(s, 'graveyard');
  },
  'R8b-024'() {
    const E = 'Etali, Primal Conqueror', s = new S('R8b-024', [{ battlefield: [...n(4, 'Forest'), ...n(3, 'Mountain')], hand: ["Smuggler's Surprise", E], library: ['Mountain', 'Cultivate', 'Lab Rite', 'Forest', 'Mountain'] }, { library: ['Lab Kill'] }, { battlefield: ['Lab Dragon', ...n(2, 'Swamp')], hand: ['Lab Kill'], library: ['Island', 'Llanowar Elves'] }], T8);
    const et = inz(s, E, 'hand'), sm = inz(s, "Smuggler's Surprise", 'hand'), dr = bf(s, 'Lab Dragon', 2), cu = s.t.players[0].zones.library[1], k1 = libTop(s, 1), le = s.t.players[2].zones.library[1], k2 = inz(s, 'Lab Kill', 'hand', 2), was = [...s.t.players[2].zones.hand]; fromEnd(s, 10, 2, 'main1'); undraw(s, was, 2); goto_(s, 10, 'end'); lib(s, 2, 3); lib(s, 0, 5);
    cast(s, sm, 0, [...n(4, 'Forest'), ...n(3, 'Mountain')], [[/choose|mode|spree/i, md(s, 1, 2), 0]]); s.show('Surprise cast'); topOf(s); lands(s); float(s); res(s, 'Surprise resolved', [[/battlefield|creature card/i, these(s, et), 0]]); ch(s, et); stack_(s); attempt(s, 'Cara casts Lab Kill on Etali', () => cast(s, k2, 2, n(2, 'Swamp'), [[/target/i, see(s, et), 2]]));
    res(s, 'Etali trigger resolved', [[/cast/i, these(s, cu, le, k1), 0], [/target/i, these(s, dr), 0]]); stack_(s); zones(s, 'exile'); lands(s); lands(s, 2); zones(s, 'library'); down1(s, 'stack item', [[/search/i, grab(s, 'Forest', 'Mountain'), 0]]); boards(s); lands(s); zone(s, 'hand'); zones(s, 'graveyard'); zones(s, 'exile'); who(s);
  },
  'R8b-028'() {
    const s = new S('R8b-028', [{ battlefield: ['Radagast of Rhosgobel', 'Forest', 'Plains', ...n(5, 'Island')], hand: ['Reclamation Sage', 'Momentary Blink', 'Lab Bear'] }, { battlefield: ['Lab Relic', 'Lab Shrine', 'Sol Ring'] }], T8);
    const sa = inz(s, 'Reclamation Sage', 'hand'), mb = inz(s, 'Momentary Blink', 'hand'), be = inz(s, 'Lab Bear', 'hand'), [re, sh, so] = ['Lab Relic', 'Lab Shrine', 'Sol Ring'].map((x) => bf(s, x, 1)), asks = (t) => [[/target/i, see(s, t), 0]], ya = [[/destroy|may/i, true, 0]]; fromEnd(s, 9, 1, 'end'); costs(s, sa); costs(s, be); cast(s, sa, 0, ['Forest']); s.show('Sage cast'); lands(s); res(s, 'Sage resolved', asks(re)); stack_(s); topOf(s);
    costs(s, be); attempt(s, 'Lab Bear', () => cast(s, be, 0, n(2, 'Island'))); cast(s, mb, 0, ['Plains', 'Island'], [[/target/i, these(s, sa), 0]]); res(s, 'Blink resolved', asks(sh)); stack_(s); ch(s, sa); res(s, 'trigger resolved', ya); res(s, 'trigger resolved', ya); all(s, 1); zones(s, 'graveyard');
    costs(s, mb, 0, { alt: 'flashback' }); cast(s, mb, 0, n(4, 'Island'), [[/target/i, these(s, sa), 0]], { alt: 'flashback' }, 'graveyard'); s.show('Blink cast from the graveyard'); lands(s); res(s, 'Blink resolved', asks(so)); zone(s, 'graveyard'); zone(s, 'exile'); res(s, 'trigger resolved', ya); boards(s); zones(s, 'graveyard'); ch(s, sa);
  },
  'R8b-032'() {
    const s = new S('R8b-032', [{ battlefield: ['Aesi, Tyrant of Gyre Strait', ...n(3, 'Forest')], hand: ['Mossborn Hydra', 'Forest', 'Evolving Wilds', 'Island'], library: ['Lab Rite', 'Lab Elf', 'Lab Relic', 'Plains', 'Swamp'] }, {}, { battlefield: ['Lab Bear'] }, {}], T8);
    const my = enter(s, 'Mossborn Hydra', 0), fo = inz(s, 'Forest', 'hand'), ew = inz(s, 'Evolving Wilds', 'hand'), is = inz(s, 'Island', 'hand'), be = bf(s, 'Lab Bear', 2), k = 1 - (s.t.cards[my].counters['+1/+1'] ?? 0); if (k) counters(s, my, '+1/+1', k); ch(s, my); firstUp(s, /^Aesi/, /^Mossborn/); const look = () => { ch(s, my); cntHands(s); }, dr = [[/draw/i, true, 0]];
    drops(s); landNow(s, fo); stack_(s); down1(s, 'landfall trigger', dr, look); landNow(s, ew); stack_(s); down1(s, 'landfall trigger', dr, look); use(s, ew, other, 0, [], [[/search/i, grab(s, 'Forest'), 0]]); s.show('Evolving Wilds activated'); res(s, 'Evolving Wilds resolved', [[/search/i, grab(s, 'Forest'), 0]]); lands(s); stack_(s); down1(s, 'landfall trigger', dr, look); drops(s); attempt(s, 'a third land, the Island', () => landNow(s, is));
    att(s, [my], 2); blk(s, [[be, my]]); dmg(s, [[/assign|damage|divide|trample/i, divideBy(s, (l) => (/Bear/.test(l) ? 2 : 6)), 0]]); zones(s, 'graveyard'); ch(s, my);
  },
  'R8b-036'() {
    const O = 'Sandstone Oracle', s = new S('R8b-036', [{ battlefield: ['Tannuk, Steadfast Second', ...n(7, 'Mountain')], hand: ['The One Ring', O, 'Lab Ox'] }, { battlefield: ['Lab Bear'], hand: ['Lab Rite', 'Lab Rite', 'Lab Relic', 'Lab Relic', 'Lab Shrine', 'Lab Dragon'] }], T8);
    const tr = inz(s, 'The One Ring', 'hand'), so = inz(s, O, 'hand'), be = bf(s, 'Lab Bear', 1); cast(s, tr, 0, n(4, 'Mountain')); res(s, 'The One Ring resolved'); stack_(s); res(s, 'Ring trigger resolved'); people(s); costs(s, so); cast(s, so, 0, n(3, 'Mountain'), [], { alt: 'warp' }); s.show('Oracle cast'); lands(s); res(s, 'Oracle resolved', [[/opponent/i, 'p1', 0]]); ch(s, so); stack_(s);
    use(s, tr, (a) => a.kind === 'activated', 0, []); res(s, 'Ring ability resolved'); ch(s, tr); cntHands(s); res(s, 'Oracle trigger resolved', [[/opponent/i, 'p1', 0]]); cntHands(s); zone(s, 'hand'); next(s, 'end'); stack_(s); res(s, 'delayed trigger resolved'); zone(s, 'exile'); offered(s, so); costs(s, so); goto_(s, 9, 'main1'); att(s, [be], 0); blk(s); dmg(s);
    goto_(s, 10, 'upkeep'); stack_(s); res(s, 'Ring upkeep trigger resolved'); lives(s); next(s, 'main1'); offered(s, so); costs(s, so); say(s, 'a look only: the play ends in the upkeep');
  },
  'R8b-040'() {
    const s = new S('R8b-040', [{ battlefield: ['Champion of Lambholt', 'Lab Ox', 'Forest'], hand: ['Birds of Paradise'] }, { battlefield: ['Lab Bear', 'Lab Elf'] }], T8);
    const cl = bf(s, 'Champion of Lambholt'), ox = bf(s, 'Lab Ox'), bp = inz(s, 'Birds of Paradise', 'hand'), be = bf(s, 'Lab Bear', 1), el = bf(s, 'Lab Elf', 1); cast(s, bp, 0, ['Forest']); res(s, 'Birds resolved'); stack_(s); res(s, 'Champion trigger resolved'); ch(s, cl); attempt(s, 'the Birds for mana', () => use(s, bp, mana, 0, [], [], { color: 'G' })); att(s, [cl, ox]); ch(s, el); ch(s, be); tryBlk(s, 'Lab Elf blocks Lab Ox', [[el, ox]]); blk(s, [[be, ox]]); dmg(s); boards(s); zones(s, 'graveyard');
  },
  'R8b-044'() {
    const five = ['Goldspan Dragon', 'Twinflame Tyrant', 'Ureni of the Unwritten', 'Ancient Copper Dragon', 'Mirror Entity'], s = new S('R8b-044', [{ battlefield: ['Plains', 'Island', ...n(2, 'Swamp'), ...n(2, 'Mountain'), 'Forest'], hand: ['Tiamat'], library: [...five, 'Dragonlord Dromoka', 'Dragon Tempest', 'Plains', 'Island'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const ti = inz(s, 'Tiamat', 'hand'); costs(s, ti); cast(s, ti, 0, ['Plains', 'Island', ...n(2, 'Swamp'), ...n(2, 'Mountain'), 'Forest']); s.show('Tiamat cast'); lands(s); res(s, 'Tiamat resolved'); ch(s, ti); stack_(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, ti, 1]]); res(s, 'Kill resolved'); zone(s, 'graveyard'); stack_(s); res(s, 'Tiamat trigger resolved', [[/search/i, grab(s, ...five), 0]]); zone(s, 'hand'); s.note(`runner: the library of You: ${s.t.players[0].zones.library.map((i) => s.name(i)).join(', ')}`);
  },
  'R8b-048'() {
    const s = new S('R8b-048', [{ battlefield: ['Ragavan, Nimble Pilferer', 'Goldspan Dragon', 'Shadow the Hedgehog'] }, { battlefield: ['Lab Ox', ...n(2, 'Island')], hand: ['Counterspell'], library: ['Abrade', 'Lab Rite'] }, {}, {}], T8);
    const ra = bf(s, 'Ragavan, Nimble Pilferer'), go = bf(s, 'Goldspan Dragon'), ox = bf(s, 'Lab Ox', 1), ab = libTop(s, 1); tapd(s, ox); att(s, [[ra, 1], [go, 2]]); stack_(s); res(s, 'Goldspan trigger resolved'); s.note(`runner: ${treas(s).length} Treasures`); blk(s); dmg(s); stack_(s); res(s, 'Ragavan trigger resolved'); s.note(`runner: ${treas(s).length} Treasures`); zones(s, 'exile'); who(s); offered(s, ab); costs(s, ab); const t = treas(s)[0]; abs(s, t);
    cast(s, ab, 0, [two(s, t, 'R')], [[/choose \d|mode/i, md(s, 0), 0], [/target/i, these(s, ox), 0]], {}, 'exile'); s.show('Abrade cast'); topOf(s); float(s); all(s); attempt(s, 'Counterspell on Abrade', () => cast(s, 'Counterspell', 1, n(2, 'Island'), [[/target/i, spell(s, 'Abrade'), 1]])); attempt(s, 'an Island of Opp for mana', () => use(s, src(s, 'Island', 1)[0], mana, 1, [])); res(s, 'Abrade resolved'); zones(s, 'graveyard'); ch(s, ox); all(s); lives(s);
  },
  'R8b-052'() {
    const C = 'Wingmantle Chaplain', s = new S('R8b-052', [{ battlefield: [C, ...n(4, 'Island'), ...n(3, 'Plains')], hand: ['Mnemonic Wall'], graveyard: ['Momentary Blink', 'Lab Rite'] }, {}], T8);
    const ca = bf(s, C), mb = inz(s, 'Momentary Blink', 'graveyard'), mw = inz(s, 'Mnemonic Wall', 'hand'); firstUp(s, /^Wingmantle/); cast(s, mw, 0, [...n(4, 'Island'), 'Plains']); res(s, 'Wall resolved', [[/target/i, see(s, mb), 0]]); stack_(s); res(s, 'Chaplain trigger resolved'); many(s, 'Bird'); res(s, 'Wall trigger resolved', [[/return|may/i, true, 0]]); zone(s, 'hand');
    costs(s, mb); cast(s, mb, 0, n(2, 'Plains'), [[/target/i, these(s, ca), 0]]); lands(s); res(s, 'Blink resolved'); stack_(s); topOf(s); each(s, 'trigger resolved'); all(s); s.note(`runner: ${ons(s, 'Bird').length} Birds`); zone(s, 'graveyard'); costs(s, mb);
  },
  'R8b-056'() {
    const M = 'Mjölnir, Hammer of Thor', s = new S('R8b-056', [{ battlefield: ['Weftstalker Ardent', 'Captain Lannery Storm', ...n(5, 'Mountain')], hand: [M] }, { battlefield: ['Lab Ox'] }], T8);
    const wa = bf(s, 'Weftstalker Ardent'), cl = bf(s, 'Captain Lannery Storm'), mj = inz(s, M, 'hand'), ox = bf(s, 'Lab Ox', 1); cast(s, mj, 0, n(4, 'Mountain')); res(s, 'Mjölnir resolved', [[/target/i, see(s, ox), 0]]); stack_(s); down1(s, 'trigger', [], () => { lives(s); ch(s, ox); }); zones(s, 'graveyard'); abs(s, mj);
    const eq = (a) => a.kind === 'activated' && /equip|worthy/i.test(JSON.stringify(a)) && !/discard/i.test(JSON.stringify(a.costs ?? [])); attempt(s, 'equip worthy on the Ardent', () => use(s, mj, eq, 0, ['Mountain'], [[/target/i, see(s, wa), 0]])); use(s, mj, eq, 0, ['Mountain'], [[/target/i, see(s, cl), 0]]); lands(s); res(s, 'equip resolved'); ch(s, mj); ch(s, cl); att(s, [cl]); stack_(s); down1(s, 'item', [], () => lives(s)); blk(s); dmg(s); all(s);
  },
  'R8b-060'() {
    const N = 'Nyota Uhura, Communications', s = new S('R8b-060', [{ battlefield: ['Archmage Emeritus', ...n(5, 'Island')], hand: [N, 'Counterspell'], library: ['Lab Rite', 'Lab Relic', 'Lab Elf'] }, { battlefield: n(7, 'Island'), hand: ['Cyclonic Rift'] }], T8);
    const nu = inz(s, N, 'hand'), cr = inz(s, 'Cyclonic Rift', 'hand', 1); cast(s, nu, 0, n(3, 'Island')); stack_(s); res(s, 'Uhura resolved', [[/number|choose/i, 2, 0]]); ch(s, nu); stack_(s); goto_(s, 9, 'main1'); cntHands(s); costs(s, cr, 1); cast(s, cr, 1, n(7, 'Island'), [], { alt: 'overload' }); s.show('Rift cast'); lands(s, 1); stack_(s); topOf(s);
    cast(s, 'Counterspell', 0, n(2, 'Island'), [[/target/i, spell(s, 'Cyclonic Rift'), 0]]); s.show('Counterspell cast'); lands(s); down1(s, 'stack item', [], () => cntHands(s)); zones(s, 'graveyard'); boards(s); zone(s, 'hand');
  },
  'R8b-064'() {
    const M = 'Maelstrom Colossus', s = new S('R8b-064', [{ command: ['Averna, the Chaos Bloom'], battlefield: ['Amulet of Vigor', ...n(4, 'Forest'), ...n(4, 'Mountain')], hand: [M], library: ['Island', 'Craterhoof Behemoth', 'Cultivate', 'Lab Rite', 'Forest', 'Lab Elf'] }, {}, {}, {}], T8);
    const mc = inz(s, M, 'hand'), [is, , cu] = s.t.players[0].zones.library; cast(s, mc, 0, [...n(4, 'Forest'), ...n(4, 'Mountain')]); s.show('Colossus cast'); lands(s); stack_(s); res(s, 'cascade resolved', [[/cascade|cast/i, these(s, cu), 0]]); stack_(s); topOf(s); zone(s, 'exile'); lib(s, 0, 5); res(s, 'Cultivate resolved', [[/search/i, grabIn(s, 'Island', 'Forest'), 0]]); ch(s, is); lands(s); zone(s, 'hand'); stack_(s); res(s, 'Amulet trigger resolved'); lands(s);
    res(s, 'Colossus resolved'); ch(s, mc); stack_(s);
  },
  'R8b-068'() {
    const s = new S('R8b-068', [{ battlefield: ['Dragon Tempest', 'Lab Dragon', ...n(5, 'Mountain')], hand: ['Twinflame Tyrant'] }, {}, {}], T8);
    const tt = inz(s, 'Twinflame Tyrant', 'hand'), dr = bf(s, 'Lab Dragon'); cast(s, tt, 0, n(5, 'Mountain')); res(s, 'Tyrant resolved', [[/target/i, see(s, 'p2'), 0]]); stack_(s); topOf(s); down1(s, 'Tempest trigger', [], () => { ch(s, tt); lives(s); }); att(s, [tt, dr]); blk(s); dmg(s);
  },
  'R8b-072'() {
    const s = new S('R8b-072', [{ battlefield: ['Tomik, Izzet Sparkmage', 'Legion Warboss', ...n(4, 'Mountain')], hand: ['Agate Instigator'] }, {}], T8);
    const ag = inz(s, 'Agate Instigator', 'hand'), wb = bf(s, 'Legion Warboss'), to = bf(s, 'Tomik, Izzet Sparkmage'); costs(s, ag); cast(s, ag, 0, n(4, 'Mountain'), [[/offspring/i, true, 0]]); s.show('Instigator cast'); topOf(s); lands(s); stack_(s); down1(s, 'item', [], () => lives(s)); many(s, 'Agate Instigator'); next(s, 'beginning_of_combat'); stack_(s); down1(s, 'item', [], () => lives(s)); const go = ons(s, 'Goblin')[0]; ch(s, go);
    att(s, [wb, go], 1, [[/target/i, these(s, go), 0]]); stack_(s); res(s, 'mentor resolved', [[/target/i, these(s, go), 0]]); ch(s, go); blk(s); dmg(s); ch(s, to);
  },
  'R8b-076'() {
    const E = "Estrid's Invocation", V = 'Enduring Vitality', s = new S('R8b-076', [{ battlefield: [V, 'Lab Shrine', 'Island', ...n(9, 'Plains')], hand: [E, "Emeria's Call"], library: ['Lab Rite'] }, { battlefield: n(4, 'Swamp'), hand: ['Lab Wrath'] }, {}, {}], T8);
    const ei = inz(s, E, 'hand'), ec = inz(s, "Emeria's Call", 'hand'), ev = bf(s, V), sh = bf(s, 'Lab Shrine'); cast(s, ei, 0, ['Island', ...n(2, 'Plains')]); res(s, 'Invocation resolved', [[/copy/i, these(s, ev), 0]]); ch(s, ei); abs(s, ei); cast(s, ec, 0, n(7, 'Plains')); s.show("Emeria's Call cast"); lands(s); res(s, "Emeria's Call resolved"); all(s);
    goto_(s, 9, 'main1'); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); res(s, 'Wrath resolved'); stack_(s); all(s); zones(s, 'graveyard'); goto_(s, 12, 'upkeep'); stack_(s); all(s); res(s, 'Invocation trigger resolved', [[/exile/i, true, 0], [/copy/i, these(s, sh), 0]]); stack_(s); all(s); ch(s, ei); abs(s, ei); zone(s, 'exile');
  },
  'R8b-080'() {
    const s = new S('R8b-080', [{ battlefield: ['Teysa Karlov', 'Blood Artist', 'Bitterblossom'] }, {}, {}, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const a = faerie(s); fromEnd(s, 8, 0, 'upkeep'); stack_(s); res(s, 'Bitterblossom trigger resolved'); lives(s); const b = ons(s, 'Faerie Rogue').find((i) => i !== a); stack_(s); ch(s, a, 'token A'); ch(s, b, 'token B'); att(s, [a]); ch(s, a, 'token A'); blk(s); dmg(s); next(s, 'main2');
    let k = 0; const tg = [[/target/i, (q) => { k++; return see(s, k === 1 ? 'p1' : 'p2')(q); }, 0, true]]; cast(s, 'Lab Kill', 3, n(2, 'Swamp'), [[/target/i, a, 3]]); res(s, 'Kill resolved', tg); stack_(s); down1(s, 'trigger', [], () => lives(s)); s.note(`runner: Faerie Rogues on the battlefield: ${ons(s, 'Faerie Rogue').length}`); ch(s, a, 'token A'); ch(s, b, 'token B'); abs(s, b); zone(s, 'graveyard');
  },
  'R8b-084'() {
    const M = 'Malcolm, Alluring Scoundrel', s = new S('R8b-084', [{ battlefield: [M], hand: ['Aven Mindcensor'], library: ['Island', 'Lab Rite'] }, { battlefield: n(3, 'Forest'), hand: ['Cultivate'], library: ['Lab Elf', 'Forest', 'Lab Ox', 'Lab Bear', 'Lab Relic', 'Plains', 'Island', 'Swamp'] }], T8);
    const ma = bf(s, M), am = inz(s, 'Aven Mindcensor', 'hand'); counters(s, ma, 'chorus', 3); ch(s, ma); att(s, [ma]); blk(s); dmg(s); stack_(s); res(s, 'Malcolm trigger resolved', [[/discard/i, these(s, am), 0], [/cast/i, true, 0]]); ch(s, ma); zone(s, 'hand'); zone(s, 'graveyard'); stack_(s); topOf(s); who(s); lands(s); res(s, 'Mindcensor resolved'); ch(s, am); who(s);
    goto_(s, 9, 'main1'); lib(s, 1, 7); cast(s, 'Cultivate', 1, n(3, 'Forest')); res(s, 'Cultivate resolved', [[/search|look/i, grab(s, 'Forest', 'Plains'), 1]]); lands(s, 1); zone(s, 'hand', 1); s.note(`runner: the library of Opp now: ${s.t.players[1].zones.library.map((i) => s.name(i)).join(', ')}`);
  },
  'R8b-088'() {
    const T = 'Threefold Thunderhulk', s = new S('R8b-088', [{ battlefield: ['Tannuk, Steadfast Second', ...n(5, 'Mountain')], hand: ['Heraldic Banner', T] }, {}], T8);
    const ta = bf(s, 'Tannuk, Steadfast Second'), hb = inz(s, 'Heraldic Banner', 'hand'), th = inz(s, T, 'hand'); cast(s, hb, 0, n(3, 'Mountain')); res(s, 'Banner resolved', [[/colou?r/i, pick(s, /red|^R$/i), 0]]); ch(s, hb); ch(s, ta); costs(s, th); cast(s, th, 0, [hb, ...n(2, 'Mountain')], [], { alt: 'warp' }); s.show('Thunderhulk cast'); topOf(s); lands(s); ch(s, hb); res(s, 'Thunderhulk resolved'); ch(s, th); stack_(s); res(s, 'enters trigger resolved'); s.note(`runner: ${ons(s, 'Gnome').length} Gnomes`);
    att(s, [th]); stack_(s); res(s, 'attack trigger resolved'); s.note(`runner: ${ons(s, 'Gnome').length} Gnomes`); blk(s); dmg(s); next(s, 'end'); stack_(s); resAll(s, 'delayed trigger resolved'); zone(s, 'exile'); offered(s, th); all(s);
  },
  'R8b-092'() {
    const E = 'Silverback Elder', s = new S('R8b-092', [{ command: ['Beorn the Fierce'], battlefield: ['Vorinclex, Monstrous Raider', 'Dancing from Dark to Dawn', E, ...n(3, 'Forest')], hand: ['Wood Elves'], library: ['Forest', 'Lab Ox', 'Lab Relic', 'Lab Elf', 'Lab Rite', 'Island', 'Forest'] }, {}, {}], T8);
    const el = bf(s, E), we = inz(s, 'Wood Elves', 'hand'), f1 = libTop(s); firstUp(s, /^Silverback/); cast(s, we, 0, n(3, 'Forest'), [[/choose \d|mode/i, md(s, 1), 0], [/target/i, see(s, el), 0]]); s.show('Wood Elves cast'); lands(s); stack_(s); topOf(s); res(s, 'Elder trigger resolved', [[/look|land|battlefield/i, these(s, f1), 0]]); ch(s, f1); lib(s, 0, 4); stack_(s); res(s, 'landfall resolved'); all(s); res(s, 'Dancing trigger resolved'); ch(s, el); res(s, 'Wood Elves resolved'); stack_(s);
    res(s, 'Wood Elves trigger resolved', [[/search/i, grab(s, 'Forest'), 0]]); lands(s); stack_(s); each(s, 'resolved'); many(s, 'Bear'); all(s); lands(s);
  },
  'R8b-096'() {
    const L = 'Captain Lannery Storm', s = new S('R8b-096', [{ battlefield: [L, 'Goldspan Dragon', 'Mountain'], hand: ['Abrade', 'Lightning Bolt'] }, { battlefield: ['Lab Ox', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const cl = bf(s, L), go = bf(s, 'Goldspan Dragon'), ox = bf(s, 'Lab Ox', 1), ab = inz(s, 'Abrade', 'hand'); tapd(s, bf(s, 'Mountain')); att(s, [cl, go]); stack_(s); each(s, 'attack trigger resolved'); s.note(`runner: ${treas(s).length} Treasures`); cast(s, ab, 0, [two(s, treas(s)[0], 'R')], [[/choose \d|mode/i, md(s, 0), 0], [/target/i, these(s, ox), 0]]); s.show('Abrade cast'); float(s); stack_(s); down1(s, 'item', [], () => { ch(s, cl); ch(s, ox); }); blk(s); dmg(s);
    next(s, 'main2'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, go, 1]]); stack_(s); down1(s, 'item', [], () => s.note(`runner: ${treas(s).length} Treasures`)); zone(s, 'graveyard'); const t = treas(s)[0]; abs(s, t); cast(s, 'Lightning Bolt', 0, [`${t}:R`], [[/target/i, 'p1', 0]]); s.show('Bolt cast'); float(s); stack_(s); down1(s, 'item', [], () => { ch(s, cl); lives(s); }); s.note(`runner: ${treas(s).length} Treasures`); all(s);
  },
  'R8b-100'() {
    const K = 'Captain Kirk, Boldly Going', C = 'Starfleet Communicator', s = new S('R8b-100', [{ battlefield: [K, 'Lab Bear', C, 'Plains', 'Forest'], hand: ['Merciful Mandate'], graveyard: ['Plains'], library: ['Lab Rite', 'Island', 'Lab Elf'] }, { battlefield: ['Lab Ox', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const ki = bf(s, K), be = bf(s, 'Lab Bear'), c1 = bf(s, C), c2 = tokenCopy(s, c1), ox = bf(s, 'Lab Ox', 1), gp = inz(s, 'Plains', 'graveyard'), [, is] = s.t.players[0].zones.library, k2 = inz(s, 'Lab Kill', 'hand', 1), mm = inz(s, 'Merciful Mandate', 'hand'); wear(s, c1, ki); wear(s, c2, be); ch(s, c1); ch(s, c2);
    s.will(/order your/i, (q) => { s.note(`runner: the triggers to order: ${q.items.map((i) => i.label).join(' | ')}`); const rank = (l) => (/^Lab Bear/.test(l) ? 0 : /draw/i.test(l) ? 1 : 2); return [...q.items].sort((a, b) => rank(a.label) - rank(b.label)).map((i) => i.id); }, 0, true); att(s, [ki, be]); stack_(s); topOf(s);
    res(s, 'search trigger resolved', [[/where|which zone|graveyard only|library and\/or|search (your|which)/i, (q) => { if (q.options) { s.note(`runner: offered: ${q.options.join(' | ')}`); const k = q.options.findIndex((o) => /graveyard/i.test(o) && !/library/i.test(o)); return Math.max(0, k); } return these(s, gp)(q); }, 0, true]]); zone(s, 'hand'); zone(s, 'graveyard'); lib(s, 0, 4);
    res(s, "Kirk's draw trigger resolved", [[/battlefield|land/i, these(s, gp), 0]]); ch(s, gp); zone(s, 'hand'); res(s, "the Bear's draw trigger resolved", [[/battlefield|land/i, these(s, is), 0]]); ch(s, is); zone(s, 'hand'); blk(s, [[ox, be]]); cast(s, k2, 1, n(2, 'Swamp'), [[/target/i, ki, 1]]); cast(s, mm, 0, ['Plains', 'Forest']); s.show('Mandate cast'); stack_(s); res(s, 'Mandate resolved', [[/end/i, true, 0]]); stack_(s); combat(s); who(s); lives(s); boards(s); lands(s); zones(s, 'exile'); zones(s, 'graveyard');
    if (s.t.step !== 'main2') next(s, 'main2'); lives(s);
  },
  'R8b-104'() {
    const s = new S('R8b-104', [{ battlefield: ["Mirari's Wake", 'Restless Prairie', 'Forest', 'Plains', 'Lab Bear'] }, { battlefield: ['Lab Ox'] }, {}], T8);
    const rp = bf(s, 'Restless Prairie'), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox', 1); use(s, rp, other, 0, ['Forest', 'Plains']); s.show('Prairie activated'); lands(s); float(s); stack_(s); if (s.snap?.stack.items.length) res(s, 'animation resolved'); ch(s, rp); ch(s, be); att(s, [rp, be]); stack_(s); res(s, 'attack trigger resolved'); ch(s, rp); ch(s, be); blk(s, [[ox, rp]]); dmg(s); ch(s, rp); ch(s, be); zones(s, 'graveyard'); goto_(s, 9, 'upkeep'); ch(s, rp); ch(s, be);
  },
  'R8b-108'() {
    const D = 'Daredevil, Fearless Fighter', s = new S('R8b-108', [{ command: [D], battlefield: ['Cursed Recording', ...n(6, 'Mountain')], hand: ['Batterbone', 'Lightning Bolt'] }, {}], T8);
    const dd = cmd(s), cr = bf(s, 'Cursed Recording'), bb = byHand(s, 'Batterbone'); resAll(s, 'before the play: living weapon resolved'); counters(s, cr, 'time', 6); all(s); lives(s); use(s, bb, kw('equip'), 0, n(5, 'Mountain'), [[/target/i, see(s, dd), 0]]); res(s, 'equip resolved'); ch(s, dd); ch(s, bb); s.note(`runner: Germs: ${mineAll(s).filter((i) => /Germ/.test(s.name(i))).length}`);
    use(s, cr, other, 0, []); res(s, 'Recording ability resolved'); ch(s, cr); s.will(/order your/i, (q) => { s.note(`runner: the triggers to order: ${q.items.map((i) => i.label).join(' | ')}`); const rank = (l) => (/copy/i.test(l) ? 1 : 0); return [...q.items].sort((a, b) => rank(a.label) - rank(b.label)).map((i) => i.id); }, 0, true); cast(s, 'Lightning Bolt', 0, ['Mountain'], [[/target/i, 'p1', 0]]); s.show('Bolt cast'); stack_(s);
    down1(s, 'item', [[/new target/i, no, 0], [/target/i, see(s, 'p1'), 0, true]], () => { lives(s); ch(s, cr); ch(s, dd); }); zone(s, 'graveyard');
  },
  'R8b-112'() {
    const T = 'Throes of Chaos', s = new S('R8b-112', [{ battlefield: ['Tatyova, Benthic Druid', 'Lab Dragon', ...n(7, 'Mountain')], hand: [T, 'Mountain', 'Island'], library: ['Lab Rite', 'Forest', "Garruk's Uprising", 'Lab Elf', 'Etali, Primal Conqueror', 'Cultivate', 'Lab Relic', 'Forest', 'Island'] }, { battlefield: ['Lab Bear'] }, {}], T8);
    const ty = bf(s, 'Tatyova, Benthic Druid'), th = inz(s, T, 'hand'), mo = inz(s, 'Mountain', 'hand'), is = inz(s, 'Island', 'hand'), be = bf(s, 'Lab Bear', 1), L = s.t.players[0].zones.library, gu = L[2], cu = L[5]; trimLib(s, 0, 9); landNow(s, mo); res(s, 'Tatyova trigger resolved'); lives(s); zone(s, 'hand'); cast(s, th, 0, n(4, 'Mountain')); stack_(s); res(s, 'cascade resolved', [[/cascade|cast/i, these(s, gu), 0]]); stack_(s); lib(s, 0, 8); down1(s, 'item', [], () => zone(s, 'hand')); zone(s, 'graveyard'); all(s);
    costs(s, th, 0, { alt: 'retrace' }); cast(s, th, 0, n(4, 'Mountain'), [[/discard/i, these(s, is), 0]], { alt: 'retrace' }, 'graveyard'); s.show('Throes cast from the graveyard'); lands(s); zone(s, 'graveyard'); stack_(s); res(s, 'cascade resolved', [[/cascade|cast/i, these(s, cu), 0]]); stack_(s); lib(s, 0, 8); down1(s, 'item', [[/search/i, grab(s, 'Forest', 'Island'), 0]], () => lives(s)); zone(s, 'hand'); cntHands(s); zone(s, 'graveyard');
    att(s, [ty]); blk(s, [[be, ty]]); dmg(s, [[/assign|damage|divide|trample/i, divideBy(s, (l) => (/Bear/.test(l) ? 2 : 1)), 0]]); zones(s, 'graveyard'); ch(s, ty);
  },
  'R8b-116'() {
    const K = 'Kogla and Yidaro', s = new S('R8b-116', [{ battlefield: ['Raphael, the Nightwatcher', 'Strionic Resonator', ...n(4, 'Mountain'), ...n(4, 'Forest')], hand: [K] }, { battlefield: ['Lab Ox', 'Lab Bear'] }], T8);
    const ra = bf(s, 'Raphael, the Nightwatcher'), sr = bf(s, 'Strionic Resonator'), ky = inz(s, K, 'hand'), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1); cast(s, ky, 0, [...n(3, 'Mountain'), ...n(3, 'Forest')]); res(s, 'Kogla resolved', [[/choose \d|mode/i, md(s, 1), 0], [/target/i, see(s, ox), 0]]); stack_(s); topOf(s);
    use(s, sr, other, 0, ['Mountain', 'Forest'], [[/target/i, (q) => see(s, (q.among ?? [])[0])(q), 0]]); s.show('Resonator activated'); lands(s); res(s, 'Resonator resolved', [[/new target|target/i, these(s, be), 0]]); stack_(s); topOf(s); down1(s, 'item', [], () => { ch(s, ky); ch(s, be); ch(s, ox); }); zones(s, 'graveyard'); tryAtt(s, 'Kogla attacks as well', [[ra, 1], [ky, 1]]); att(s, [ra]); ch(s, ra); blk(s); dmg(s); dmg(s);
  },
  'R8b-120'() {
    const C = 'Copperhorn Scout', L = 'Llanowar Elves', s = new S('R8b-120', [{ battlefield: ['Tyvar Kell', C, L, 'Lab Elf'], hand: ['Cut Down', 'Infernal Grasp'] }, { battlefield: ['Lab Bear', 'Lab Dragon', 'Lab Ox'] }], T8);
    const ty = bf(s, 'Tyvar Kell'), sc = bf(s, C), le = bf(s, L), el = bf(s, 'Lab Elf'), [be, dr, ox] = ['Lab Bear', 'Lab Dragon', 'Lab Ox'].map((x) => bf(s, x, 1)), k = 3 - (s.t.cards[ty].counters.loyalty ?? 0); if (k) counters(s, ty, 'loyalty', k); use(s, ty, loy(1), 0, [], [[/target/i, see(s, sc), 0]]); res(s, 'Tyvar ability resolved'); ch(s, ty); ch(s, sc); abs(s, el);
    cast(s, 'Cut Down', 0, [`${el}:B`], [[/target/i, see(s, be), 0]]); s.show('Cut Down cast'); ch(s, el); res(s, 'Cut Down resolved'); zones(s, 'graveyard'); att(s, [sc, le]); stack_(s); res(s, 'Scout trigger resolved'); [sc, le, el].forEach((i) => ch(s, i)); combat(s); cast(s, 'Infernal Grasp', 0, [`${el}:B`, `${le}:G`], [[/target/i, these(s, dr), 0]]); s.show('Grasp cast'); [le, el].forEach((i) => ch(s, i)); res(s, 'Grasp resolved'); lives(s); combat(s); blk(s, [[ox, sc]]); dmg(s); boards(s); zones(s, 'graveyard');
  },
  'R8b-124'() {
    const V = 'Vorinclex, Voice of Hunger', U = 'Urabrask the Hidden', s = new S('R8b-124', [{ battlefield: [V, ...n(3, 'Mountain')], hand: [U] }, { battlefield: n(3, 'Forest'), hand: ['Elvish Mystic'] }, {}], T8);
    const vo = bf(s, V), ur = inz(s, U, 'hand'), em = inz(s, 'Elvish Mystic', 'hand', 1), f1 = src(s, 'Forest', 1)[0]; cast(s, ur, 0, n(3, 'Mountain')); s.show('Urabrask cast'); lands(s); float(s); stack_(s); res(s, 'Urabrask resolved'); ch(s, ur); float(s); att(s, [vo, ur]); float(s); blk(s); dmg(s);
    goto_(s, 9, 'main1'); cast(s, em, 1, [f1]); s.show('Mystic cast'); stack_(s); topOf(s); down1(s, 'item'); ch(s, em); lands(s, 1); goto_(s, 11, 'main1'); att(s, [vo, ur]); tryBlk(s, 'Elvish Mystic blocks Urabrask', [[em, ur]]); blk(s); dmg(s); goto_(s, 12, 'upkeep'); lands(s, 1); ch(s, f1, 'the Forest tapped for the Mystic'); ch(s, em);
  },
  'R8b-128'() {
    const W_ = 'Legion Warboss', s = new S('R8b-128', [{ battlefield: ['Goblin Assault', 'Impact Tremors'] }, { battlefield: [W_] }], T8);
    const g1 = oldToken(s, 'Goblin', ['R'], 1, 1), wb = bf(s, W_, 1); fromEnd(s, 8, 0, 'upkeep'); lives(s); stack_(s); down1(s, 'item', [], () => lives(s)); const g2 = ons(s, 'Goblin').find((i) => i !== g1); ch(s, g2); next(s, 'beginning_of_combat'); tryNone(s); ch(s, g1); att(s, [g1, g2]); blk(s); dmg(s);
    goto_(s, 9, 'beginning_of_combat'); stack_(s); res(s, 'Warboss trigger resolved'); stack_(s); lives(s); const ot = ons(s, 'Goblin', 1)[0]; ch(s, ot); tryAtt(s, 'Opp attacks with the token only', [[ot, 0]]); att(s, [wb, ot], 0, [[/target/i, these(s, ot), 1]]); stack_(s); res(s, 'mentor resolved', [[/target/i, these(s, ot), 1]]); ch(s, ot); blk(s); dmg(s);
  },
  'R8b-132'() {
    const G = 'Glen Elendra Guardian', N = 'Elesh Norn, Mother of Machines', s = new S('R8b-132', [{ battlefield: ['Danny Pink', N, 'Forest', ...n(4, 'Island')], hand: [G, 'Reclamation Sage'], library: ['Lab Rite', 'Lab Elf'] }, { battlefield: ['Lab Relic', 'Lab Shrine', ...n(2, 'Swamp')], hand: ['Lab Kill'] }, {}], T8);
    const dp = bf(s, 'Danny Pink'), en = bf(s, N), ge = enter(s, G), sa = inz(s, 'Reclamation Sage', 'hand'), re = bf(s, 'Lab Relic', 1), sh = bf(s, 'Lab Shrine', 1), d = 1 - (s.t.cards[ge].counters['-1/-1'] ?? 0); if (d) counters(s, ge, '-1/-1', d); ch(s, ge); let k = 0; cast(s, sa, 0, ['Forest', ...n(2, 'Island')]); res(s, 'Sage resolved', [[/target/i, (q) => { k++; return see(s, k === 1 ? re : sh)(q); }, 0, true]]); stack_(s); down1(s, 'Sage trigger', [[/destroy|may/i, true, 0, true]]); zones(s, 'graveyard');
    att(s, [dp, ge], 1, [[/target/i, see(s, ge), 0]]); stack_(s); down1(s, 'item', [[/target/i, see(s, ge), 0]], () => { ch(s, ge); cntHands(s); }); zone(s, 'hand'); blk(s); dmg(s); next(s, 'main2'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, en, 1]]); stack_(s); ch(s, ge); attempt(s, "the Guardian's ability on Lab Kill", () => use(s, ge, other, 0, n(2, 'Island'), [[/target/i, spell(s, 'Lab Kill'), 0]])); res(s, 'Kill resolved'); ch(s, en); zones(s, 'graveyard');
  },
  'R8b-136'() {
    const M = 'Master of Cruelties', R = 'Razaketh, the Foulblooded', s = new S('R8b-136', [{ battlefield: ['Kaalia of the Vast', 'Ancient Copper Dragon', R], hand: [M], library: ['Lab Rite', 'Lab Relic'] }, {}, {}], T8);
    const ka = bf(s, 'Kaalia of the Vast'), cd = bf(s, 'Ancient Copper Dragon'), rz = bf(s, R), mc = inz(s, M, 'hand'); dice(s, 11); att(s, [ka, cd]); stack_(s); res(s, 'Kaalia trigger resolved', [[/battlefield|Angel|put/i, these(s, mc), 0]]); ch(s, mc); combat(s); blk(s); stack_(s); if (s.snap?.stack.items.length) res(s, 'Master trigger resolved'); lives(s); dmg(s); say(s, 'that was the first-strike damage step'); dmg(s); lost(s); stack_(s); resAll(s, 'Copper Dragon trigger resolved'); s.note(`runner: ${treas(s).length} Treasures`); lives(s); lost(s); who(s);
    next(s, 'main2'); use(s, rz, other, 0, [], [[/sacrifice/i, these(s, mc), 0]]); s.show('Razaketh activated'); lives(s); zone(s, 'graveyard'); res(s, 'Razaketh ability resolved', [[/search/i, grab(s, 'Lab Relic'), 0]]); lives(s); zone(s, 'hand'); lost(s);
  },
  'R8b-140'() {
    const B = 'Binding the Old Gods', s = new S('R8b-140', [{ battlefield: [B, 'Birds of Paradise', 'Lab Elf', 'Forest'], hand: ['Llanowar Elves'] }, { battlefield: ['Lab Dragon', 'Lab Ox'] }], T8);
    const bo = bf(s, B), bp = bf(s, 'Birds of Paradise'), el = bf(s, 'Lab Elf'), le = inz(s, 'Llanowar Elves', 'hand'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); resAll(s, 'before the play'); counters(s, bo, 'lore', 2 - (s.t.cards[bo].counters.lore ?? 0)); ch(s, bo); const was = [...s.t.players[0].zones.hand]; fromEnd(s, 8, 0, 'draw'); undraw(s, was); ch(s, bo); next(s, 'main1'); s.show('main phase begins'); ch(s, bo); stack_(s); topOf(s); res(s, 'chapter resolved'); ch(s, bo); boards(s); cast(s, le, 0, ['Forest']); res(s, 'Llanowar Elves resolved'); all(s);
    att(s, [bp, el]); blk(s, [[dr, bp], [ox, el]]); dmg(s); boards(s); zones(s, 'graveyard');
  },
  'R8b-144'() {
    const K = 'Skullbriar, the Walking Grave', s = new S('R8b-144', [{ command: [K], battlefield: [...n(3, 'Swamp'), ...n(5, 'Forest')], hand: ['Rancor'] }, { battlefield: ['Birds of Paradise', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const sk = inz(s, K, 'command'), rn = inz(s, 'Rancor', 'hand'), bp = bf(s, 'Birds of Paradise', 1); costs(s, sk); cast(s, sk, 0, ['Swamp', 'Forest'], [], {}, 'command'); res(s, 'Skullbriar resolved'); cast(s, rn, 0, ['Forest'], [[/target/i, these(s, sk), 0]]); res(s, 'Rancor resolved'); ch(s, sk); att(s, [sk]); blk(s, [[bp, sk]]); dmg(s, [[/assign|damage|divide|trample/i, divideBy(s, (l) => (/Birds/.test(l) ? 1 : 2)), 0]]); people(s); stack_(s); res(s, 'Skullbriar trigger resolved'); ch(s, sk); zones(s, 'graveyard');
    next(s, 'main2'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, sk, 1]]); res(s, 'Kill resolved', [[/command/i, true, 0]]); zones(s, 'graveyard'); zone(s, 'command'); stack_(s); res(s, 'Rancor trigger resolved'); zone(s, 'hand'); costs(s, sk); cast(s, sk, 0, [...n(2, 'Swamp'), ...n(2, 'Forest')], [], {}, 'command'); s.show('Skullbriar cast again'); topOf(s); res(s, 'Skullbriar resolved'); ch(s, sk); cast(s, rn, 0, ['Forest'], [[/target/i, these(s, sk), 0]]); res(s, 'Rancor resolved'); ch(s, sk); lands(s); people(s);
  },
  'R8b-148'() {
    const V = 'Enduring Vitality', s = new S('R8b-148', [{ battlefield: [V, 'Lab Ox', 'Lab Elf'], hand: ['Swords to Plowshares'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }], T8);
    const ev = bf(s, V), ox = bf(s, 'Lab Ox'), el = bf(s, 'Lab Elf'), dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 1); att(s, [ev, ox]); ch(s, ev); blk(s, [[dr, ev], [be, ox]]); cast(s, 'Swords to Plowshares', 0, [`${ev}:W`], [[/target/i, see(s, be), 0]]); s.show('Swords cast'); ch(s, ev); res(s, 'Swords resolved'); lives(s); zones(s, 'exile'); combat(s); dmg(s); boards(s); stack_(s); res(s, 'dies trigger resolved'); ch(s, ev); abs(s, ev); zones(s, 'graveyard');
    next(s, 'main2'); tapFor(s, [el], 0, 'U'); ch(s, el); attempt(s, 'Enduring Vitality itself for mana', () => use(s, ev, mana, 0, [], [], { color: 'G' })); boards(s);
  },
  'R8b-152'() {
    const B = 'Baloth Prime', s = new S('R8b-152', [{ battlefield: [B, 'High Market', ...n(4, 'Forest')] }, { battlefield: n(2, 'Plains'), hand: ['Lab Exile'] }, {}], T8);
    const bp = bf(s, B), hm = bf(s, 'High Market'), f1 = src(s, 'Forest')[0]; counters(s, bp, 'stun', 6 - (s.t.cards[bp].counters.stun ?? 0)); tapd(s, bp); ch(s, bp); use(s, bp, says(/sacrifice/i), 0, n(4, 'Forest'), [[/sacrifice/i, these(s, f1), 0]]); s.show('Baloth ability activated'); lands(s); stack_(s); down1(s, 'item', [], () => { ch(s, bp); lives(s); }); all(s);
    cast(s, 'Lab Exile', 1, n(2, 'Plains'), [[/target/i, bp, 1]]); use(s, hm, says(/sacrifice/i), 0, [], [[/sacrifice/i, these(s, bp), 0]]); s.show('High Market activated'); stack_(s); down1(s, 'item', [], () => lives(s)); zones(s, 'graveyard'); zones(s, 'exile'); all(s);
  },
  'R8b-156'() {
    const G = 'Graviton, Fundamental Force', C = 'Consider the Prime Directive', s = new S('R8b-156', [{ battlefield: [G, 'The Vision', ...n(3, 'Island')], hand: [C], library: ['Lab Rite', 'Lab Relic', 'Lab Elf'] }, { battlefield: ['Lab Ox', 'Lab Bear'] }], T8);
    const gr = bf(s, G), vi = bf(s, 'The Vision'), cd = inz(s, C, 'hand'), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1), was = [...s.t.players[0].zones.hand]; fromEnd(s, 8, 0, 'main1'); undraw(s, was); cast(s, cd, 0, n(3, 'Island'), [[/for The Vision/i, md(s, 2), 0], [/choose \d.*for Consider/i, md(s, 1), 0], [/target/i, these(s, ox), 0]]); s.show('Consider cast'); stack_(s); topOf(s); const g = [[/choose \d.*for Graviton/i, md(s, 1), 0], [/target/i, these(s, be), 0]];
    res(s, 'Vision trigger resolved', g); cntHands(s); stack_(s); down1(s, 'item', [], () => { ch(s, be); ch(s, ox); cntHands(s); }); att(s, [gr, vi]); blk(s); dmg(s); ch(s, gr); ch(s, vi); goto_(s, 9, 'upkeep'); ch(s, be); ch(s, ox);
  },
  'R8b-160'() {
    const Q = 'Quirion Ranger', s = new S('R8b-160', [{ battlefield: [...n(2, 'Forest'), 'Llanowar Elves', Q], hand: ['Elvish Mystic', 'Worldly Tutor'], library: ['Lab Rite', 'Wood Elves', 'Lab Relic'] }, {}], T8);
    const [f1, f2] = src(s, 'Forest'), le = bf(s, 'Llanowar Elves'), qr = bf(s, Q), em = inz(s, 'Elvish Mystic', 'hand'); cast(s, em, 0, [`${le}:G`]); res(s, 'Mystic resolved'); cast(s, 'Worldly Tutor', 0, [f1]); use(s, qr, other, 0, [], [[/return|which forest/i, these(s, f1), 0], [/choose a target/i, these(s, le), 0]]); s.show('Ranger activated'); zone(s, 'hand'); lands(s); stack_(s); attempt(s, 'the Ranger again, returning F2', () => use(s, qr, other, 0, [], [[/return|which forest/i, these(s, f2), 0], [/choose a target/i, these(s, le), 0]]));
    res(s, 'Ranger ability resolved'); ch(s, le); stack_(s); res(s, 'Tutor resolved', [[/search/i, grab(s, 'Wood Elves'), 0]]); lib(s, 0, 3); seenBy(s, libTop(s), 0); seenBy(s, libTop(s), 1); zone(s, 'hand'); landNow(s, f1); ch(s, f1); lands(s); all(s);
  },
  'R8b-164'() {
    const A = 'Aurelia, the Warleader', s = new S('R8b-164', [{ battlefield: ['Mirror Entity', A, ...n(8, 'Plains')] }, {}], T8);
    const me = bf(s, 'Mirror Entity'), au = bf(s, A); att(s, [me, au]); stack_(s); use(s, me, other, 0, n(3, 'Plains'), [], { x: 3 }); lands(s); stack_(s); res(s, 'Entity ability resolved'); ch(s, me); ch(s, au); res(s, 'Aurelia trigger resolved'); ch(s, me); ch(s, au); blk(s); dmg(s); s.note('runner: on, one step at a time, to the next combat'); for (let i = 0; i < 5 && s.t.turn === 8 && s.t.step !== 'beginning_of_combat' && s.t.step !== 'main2'; i++) { around(s); who(s); } lands(s);
    att(s, [me, au]); stack_(s); use(s, me, other, 0, n(5, 'Plains'), [], { x: 5 }); res(s, 'Entity ability resolved'); ch(s, me); ch(s, au); blk(s); dmg(s); for (let i = 0; i < 3 && s.t.turn === 8 && s.t.step !== 'main2'; i++) { around(s); who(s); }
  },
  'R8b-168'() {
    const B = 'Bristly Bill, Spine Sower', L = 'Lair of the Hydra', s = new S('R8b-168', [{ battlefield: [B, L, ...n(7, 'Forest')], hand: ['Forest'] }, {}], T8);
    const bb = bf(s, B), lh = bf(s, L), fo = inz(s, 'Forest', 'hand'); attempt(s, 'the Lair with X = 0', () => use(s, lh, other, 0, ['Forest'], [], { x: 0 })); use(s, lh, other, 0, n(3, 'Forest'), [], { x: 2 }); lands(s); res(s, 'Lair ability resolved'); ch(s, lh); W(s, [[/target/i, see(s, lh), 0]], () => landNow(s, fo)); stack_(s);
    res(s, 'landfall resolved'); ch(s, lh); use(s, bb, other, 0, n(5, 'Forest')); lands(s); res(s, 'Bill ability resolved'); ch(s, lh); ch(s, bb); att(s, [lh]); blk(s); dmg(s); goto_(s, 9, 'upkeep'); ch(s, lh); goto_(s, 10, 'main1'); use(s, lh, other, 0, n(2, 'Forest'), [], { x: 1 }); res(s, 'Lair ability resolved'); ch(s, lh);
  },
  'R8b-172'() {
    const P = 'Pyrotechnic Performer', s = new S('R8b-172', [{ command: ['Yarus, Roar of the Old Gods'], battlefield: ['Mountain', ...n(3, 'Plains')], hand: [P, 'Deflecting Swat'], library: ['Lab Rite'] }, { battlefield: ['Lab Ox', ...n(4, 'Swamp')], hand: ['Lab Kill'] }], T8);
    cmd(s); const pp = inz(s, P, 'hand'), sw = inz(s, 'Deflecting Swat', 'hand'), ox = bf(s, 'Lab Ox', 1); say(s, 'three Plains are added so that the disguise creature is really cast; they stay tapped afterwards'); cast(s, pp, 0, n(3, 'Plains'), [], { faceDown: 'disguise' }); res(s, 'the face-down creature resolved'); goto_(s, 9, 'main1'); lands(s); ch(s, pp); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, see(s, pp), 1]]); stack_(s); topOf(s); res(s, 'ward resolved', [[/ward|pay/i, payWith(s, 0, n(2, 'Swamp')), 1]]); lands(s, 1); stack_(s);
    prio(s, 0); faceUp(s, pp, 0, ['Mountain']); s.show('turned face up'); ch(s, pp); stack_(s); res(s, 'Performer trigger resolved'); lives(s); lands(s); stack_(s); costs(s, sw); cast(s, sw, 0, [], [[/target/i, spell(s, 'Lab Kill'), 0]], { alt: 'other' }); s.show('Swat cast'); stack_(s); lands(s); res(s, 'Swat resolved', [[/new target|target/i, these(s, ox), 0]]); topOf(s); res(s, 'Kill resolved'); zones(s, 'graveyard'); ch(s, pp); ch(s, ox); lives(s);
  },
  'R8b-176'() {
    const I = 'Ilharg, the Raze-Boar', D = 'Dragon Mage', s = new S('R8b-176', [{ battlefield: ['Tannuk, Steadfast Second', ...n(3, 'Mountain')], hand: [I, D, 'Lab Rite'] }, { hand: ['Lab Relic', 'Lab Bear', 'Lab Elf'] }], T8);
    const il = inz(s, I, 'hand'), dm = inz(s, D, 'hand'); costs(s, il); cast(s, il, 0, n(3, 'Mountain'), [], { alt: 'warp' }); s.show('Ilharg cast'); lands(s); res(s, 'Ilharg resolved'); ch(s, il); att(s, [il]); stack_(s); res(s, 'Ilharg trigger resolved', [[/battlefield|creature card|put/i, these(s, dm), 0]]); ch(s, dm); combat(s); blk(s); dmg(s); stack_(s); res(s, 'Dragon Mage trigger resolved'); cntHands(s); zones(s, 'graveyard');
    next(s, 'end'); stack_(s); down1(s, 'item', [[/library|third/i, false, 0]], () => { cntHands(s); zone(s, 'exile'); }); ch(s, il); ch(s, dm); offered(s, il); costs(s, il); zone(s, 'hand'); goto_(s, 8, 'cleanup'); cntHands(s); goto_(s, 9, 'upkeep'); cntHands(s); zone(s, 'graveyard'); zone(s, 'exile'); offered(s, il);
  },
  'R8b-180'() {
    const s = new S('R8b-180', [{ battlefield: ["Morcant's Loyalist", 'Elvish Archdruid', 'Elvish Mystic'] }, { battlefield: n(4, 'Swamp'), hand: ['Lab Wrath'], graveyard: ['Llanowar Elves'] }], T8);
    const ar = bf(s, 'Elvish Archdruid'); goto_(s, 9, 'main1'); all(s); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); res(s, 'Wrath resolved', [[/target/i, these(s, ar), 0]]); zones(s, 'graveyard'); stack_(s); res(s, 'Loyalist trigger resolved', [[/target/i, these(s, ar), 0]]); stack_(s); zone(s, 'hand'); zones(s, 'graveyard');
  },
  'R8b-184'() {
    const P = 'Restless Prairie', s = new S('R8b-184', [{ battlefield: ['Yavimaya, Cradle of Growth', 'Island', ...n(5, 'Plains'), 'Lab Bear'], hand: ['Cyclonic Rift'] }, { battlefield: ['Sol Ring', 'Lab Ox', 'Swiftfoot Boots', 'Plains'], hand: ['Worldly Tutor'], library: ['Lab Rite', 'Lab Elf', 'Lab Relic'] }, { battlefield: ['Bitterblossom', ...n(2, 'Swamp')] }, { battlefield: [P, ...n(2, 'Forest'), ...n(2, 'Plains')] }], T8);
    const yv = bf(s, 'Yavimaya, Cradle of Growth'), rp = bf(s, P, 3), cr = inz(s, 'Cyclonic Rift', 'hand'), op = bf(s, 'Plains', 1); wear(s, bf(s, 'Swiftfoot Boots', 1), bf(s, 'Lab Ox', 1), 1); faerie(s, 2); fromEnd(s, 11, 3, 'main1'); use(s, rp, other, 3, [...n(2, 'Forest'), ...n(2, 'Plains')]); res(s, 'before the play: the Prairie is animated'); goto_(s, 11, 'end'); boards(s); lands(s, 3); abs(s, yv); costs(s, cr);
    cast(s, cr, 0, [`${yv}:G`, 'Island', ...n(5, 'Plains')], [], { alt: 'overload' }); s.show('Rift cast'); lands(s); topOf(s); abs(s, op); cast(s, 'Worldly Tutor', 1, [`${op}:G`]); lands(s, 1); stack_(s); res(s, 'Tutor resolved', [[/search/i, grab(s, 'Lab Elf'), 1]]); lib(s, 1, 3); res(s, 'Rift resolved'); boards(s); hands(s); for (const p of [0, 1, 2, 3]) lands(s, p); zones(s, 'graveyard'); zones(s, 'exile');
  },
  'R8b-188'() {
    const D = 'Den Protector', s = new S('R8b-188', [{ command: ['Yedora, Grave Gardener'], battlefield: ['Lab Bear', "Ashnod's Altar", 'Forest'], hand: [D, 'Arid Archway'], library: ['Lab Rite'] }, { battlefield: ['Lab Bear', 'Lab Elf'] }, {}], T8);
    const dp = downBf(s, D), fo = bf(s, 'Forest'), aa = inz(s, 'Arid Archway', 'hand'), my = bf(s, 'Lab Bear'), al = bf(s, "Ashnod's Altar"), ob = bf(s, 'Lab Bear', 1), oe = bf(s, 'Lab Elf', 1); ch(s, dp); tapFor(s, [fo]); landNow(s, aa); ch(s, aa); stack_(s); topOf(s); res(s, 'Archway trigger resolved', [[/return|land/i, these(s, fo), 0]]); zone(s, 'hand'); zone(s, 'graveyard'); lib(s, 0, 2); float(s);
    use(s, al, mana, 0, [], [[/sacrifice/i, these(s, my), 0]]); float(s); zone(s, 'graveyard'); W(s, [[/target/i, see(s, my), 0]], () => faceUp(s, dp)); s.show('turned face up'); float(s); ch(s, dp); stack_(s); res(s, 'Den Protector trigger resolved', [[/target/i, see(s, my), 0]]); zone(s, 'hand'); att(s, [dp]); tryBlk(s, 'Lab Bear blocks Den Protector', [[ob, dp]]); tryBlk(s, 'Lab Elf blocks Den Protector', [[oe, dp]]); blk(s); dmg(s);
  },
  'R8b-192'() {
    const M = 'Mondrak, Glory Dominus', O = 'Ojer Taq, Deepest Foundation', s = new S('R8b-192', [{ battlefield: [M, O, 'Blood Artist', 'Bitterblossom', ...n(2, 'Plains')] }, {}, {}, {}], T8);
    const mo = bf(s, M), ot = bf(s, O); fromEnd(s, 8, 0, 'upkeep'); stack_(s); res(s, 'Bitterblossom trigger resolved'); lives(s); s.note(`runner: ${ons(s, 'Faerie Rogue').length} Faerie Rogues`); next(s, 'main1'); const f1 = ons(s, 'Faerie Rogue')[0]; let k = 0;
    use(s, mo, other, 0, n(2, 'Plains'), [[/sacrifice/i, these(s, ot, f1), 0], [/target|which player/i, (q) => { k++; return see(s, k === 1 ? 'p1' : 'p2')(q); }, 0, true], [/life|phyrexian/i, (q) => (q.options ? (s.note(`runner: offered: ${q.options.join(' | ')}`), Math.max(0, q.options.findIndex((o) => /2 life/i.test(o)))) : q.kind === 'number' ? 1 : true), 0]]); s.show('Mondrak activated'); lands(s); lives(s); stack_(s);
    down1(s, 'item', [], () => lives(s)); ch(s, mo); ch(s, ot); all(s); goto_(s, 12, 'upkeep'); stack_(s); res(s, 'Bitterblossom trigger resolved'); s.note(`runner: ${ons(s, 'Faerie Rogue').length} Faerie Rogues`); lives(s);
  },
  'R8b-196'() {
    const B = 'Bringer of the Last Gift', T = 'Inferno Titan', s = new S('R8b-196', [{ battlefield: ['Llanowar Elves', ...n(5, 'Swamp'), ...n(2, 'Mountain')], hand: [B], graveyard: [T] }, { battlefield: ['Lab Ox'], graveyard: ['Lab Bear'] }, { battlefield: ['Lab Elf'], graveyard: ['Lab Dragon'] }], T8);
    const br = inz(s, B, 'hand'), le = bf(s, 'Llanowar Elves'), be = inz(s, 'Lab Bear', 'graveyard', 1); cast(s, br, 0, [...n(5, 'Swamp'), ...n(2, 'Mountain'), `${le}:G`]); s.show('Bringer cast'); lands(s); res(s, 'Bringer resolved'); stack_(s); const a = [[/choose .*target/i, see(s, [be, 'p2']), 0], [/divide/i, divideBy(s, (l) => (/Bear/.test(l) ? 2 : 1)), 0]]; res(s, 'Bringer trigger resolved', a); boards(s); zones(s, 'graveyard'); stack_(s); topOf(s);
    res(s, 'Titan trigger resolved'); lives(s); boards(s); zones(s, 'graveyard');
  },
  'R8b-200'() {
    const K = "Kroxa, Titan of Death's Hunger", s = new S('R8b-200', [{ battlefield: [...n(3, 'Swamp'), ...n(3, 'Mountain')], hand: [K], graveyard: ['Lab Bolt', 'Lab Rite', 'Lab Bear', 'Lab Elf', 'Lab Relic'] }, { hand: ['Forest', 'Lab Bear'] }, { hand: ['Lab Kill', 'Island'] }, {}], T8);
    const kr = inz(s, K, 'hand'), five = [...s.t.players[0].zones.graveyard]; order(s, /discard/i, /sacrifice/i); cast(s, kr, 0, ['Swamp', 'Mountain']); res(s, 'Kroxa resolved'); stack_(s); topOf(s); res(s, 'top trigger resolved'); zone(s, 'graveyard'); stack_(s); res(s, 'discard trigger resolved', [[/discard/i, 'Forest', 1], [/discard/i, 'Lab Kill', 2]]); lives(s); hands(s); zones(s, 'graveyard');
    costs(s, kr, 0, { alt: 'escape' }); cast(s, kr, 0, [...n(2, 'Swamp'), ...n(2, 'Mountain')], [[/exile/i, these(s, ...five), 0]], { alt: 'escape' }, 'graveyard'); s.show('Kroxa cast from the graveyard'); lands(s); zone(s, 'exile'); zone(s, 'graveyard'); res(s, 'Kroxa resolved'); stack_(s); down1(s, 'trigger', [[/discard/i, 'Lab Bear', 1], [/discard/i, 'Island', 2]], () => { ch(s, kr); lives(s); }); hands(s); zones(s, 'graveyard'); next(s, 'beginning_of_combat'); tryAtt(s, 'Kroxa attacks Opp', [[kr, 1]]); ch(s, kr); lives(s);
  },
  'R8b-204'() {
    const s = new S('R8b-204', [{ battlefield: ['Kolodin, Triumph Caster', ...n(5, 'Mountain'), ...n(4, 'Plains')], hand: ['Magmatic Galleon', 'Knight Paladin'] }, { battlefield: ['Lab Bear'] }, {}], T8);
    const mg = inz(s, 'Magmatic Galleon', 'hand'), kp = inz(s, 'Knight Paladin', 'hand'), be = bf(s, 'Lab Bear', 1); cast(s, mg, 0, n(5, 'Mountain')); res(s, 'Galleon resolved', [[/target/i, see(s, be), 0]]); stack_(s); down1(s, 'item', [], () => ch(s, mg)); zones(s, 'graveyard'); s.note(`runner: ${treas(s).length} Treasures`); cast(s, kp, 0, [...n(4, 'Plains'), `${treas(s)[0]}:R`]); res(s, 'Paladin resolved'); stack_(s); down1(s, 'item', [], () => lives(s)); all(s);
    att(s, [[mg, 1], [kp, 2]]); blk(s); dmg(s); goto_(s, 9, 'upkeep'); ch(s, mg); ch(s, kp); lives(s);
  },
  'R8b-208'() {
    const F = 'Fierce Guardianship', s = new S('R8b-208', [{ battlefield: ['Roiling Vortex', ...n(3, 'Mountain')], hand: ['T-45 Power Armor', 'Red Elemental Blast'] }, { command: ['Malcolm, Alluring Scoundrel'], hand: [F] }], T8);
    const ma = cmd(s, 1), ta = inz(s, 'T-45 Power Armor', 'hand'), fg = inz(s, F, 'hand', 1); cast(s, ta, 0, n(2, 'Mountain')); costs(s, fg, 1); cast(s, fg, 1, [], [[/target/i, spell(s, 'T-45 Power Armor'), 1]], { alt: 'other' }); s.show('Guardianship cast'); stack_(s); topOf(s); res(s, 'Vortex trigger resolved'); lives(s); stack_(s); cast(s, 'Red Elemental Blast', 0, ['Mountain'], [[/choose \d|mode/i, md(s, 0), 0], [/target/i, spell(s, F), 0]]); s.show('Blast cast'); stack_(s); lands(s);
    down1(s, 'item', [], () => lives(s)); zones(s, 'graveyard'); ch(s, ma); ch(s, ta); people(s);
  },
  'R8b-212'() {
    const G = 'Greater Gargadon', s = new S('R8b-212', [{ battlefield: ['Lab Relic', 'Mountain'], exile: [G] }, { battlefield: ['Lurking Predators'], library: ['Lab Bear', 'Lab Rite'] }], T8);
    const gg = inz(s, G, 'exile'), re = bf(s, 'Lab Relic'); counters(s, gg, 'time', 2); say(s, 'the Gargadon lies in exile with two time counters by set-up; it was not suspended by the engine'); fromEnd(s, 8, 0, 'upkeep'); tapd(s, bf(s, 'Mountain')); lands(s); stack_(s); res(s, 'suspend trigger resolved'); zone(s, 'exile'); stack_(s); use(s, gg, (a) => other(a) && a.keyword !== 'suspend' && /sacrifice/.test(JSON.stringify(a.costs)), 0, [], [[/sacrifice/i, these(s, re), 0]]); s.show('Gargadon ability activated'); stack_(s); res(s, 'ability resolved'); zone(s, 'exile'); stack_(s); lib(s, 1, 2);
    res(s, 'last-counter trigger resolved', [[/cast/i, true, 0]]); stack_(s); topOf(s); who(s); down1(s, 'item', [], () => boards(s)); ch(s, gg); att(s, [gg]); blk(s); dmg(s);
  },
  'R8b-216'() {
    const U = 'Ureni of the Unwritten', G = 'Goldspan Dragon', s = new S('R8b-216', [{ battlefield: [U], hand: ['Counterspell'], library: ['Forest', G, 'Island', 'Mountain', 'Tiamat', 'Plains', 'Swamp', 'Forest', 'Lab Rite'] }, {}, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const un = bf(s, U), go = inz(s, G, 'library'); att(s, [un]); stack_(s); res(s, 'Ureni trigger resolved', [[/look|Dragon/i, these(s, go), 0]]); ch(s, go); combat(s); stack_(s); lib(s, 0, 4); cast(s, 'Lab Kill', 2, n(2, 'Swamp'), [[/target/i, go, 2]]); stack_(s); res(s, 'Goldspan trigger resolved'); const t = treas(s)[0]; stack_(s); cast(s, 'Counterspell', 0, [two(s, t, 'U')], [[/target/i, spell(s, 'Lab Kill'), 0]]); s.show('Counterspell cast'); float(s); all(s); down1(s, 'item'); zones(s, 'graveyard'); all(s); blk(s); dmg(s);
  },
  'R8b-220'() {
    const J = "Serpent's Soul-Jar", L = "Morcant's Loyalist", A = 'Elvish Archdruid', s = new S('R8b-220', [{ battlefield: [J, 'Elven Chorus', A, 'Elvish Mystic', 'Lab Bear', 'Lab Ox', ...n(3, 'Forest'), 'Swamp'], library: ['Lab Rite', L, 'Lab Relic'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const jr = bf(s, J), ar = bf(s, A), em = bf(s, 'Elvish Mystic'), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox'), ml = s.t.players[0].zones.library[1]; s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [em], to: 'graveyard' }] }, 'by hand, before the play: Elvish Mystic dies'); s.replies(); resAll(s, 'before the play: the Mystic is exiled'); zone(s, 'exile'); goto_(s, 9, 'main1');
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, ar, 1]]); res(s, 'Kill resolved'); zone(s, 'graveyard'); stack_(s); res(s, 'Soul-Jar trigger resolved'); zone(s, 'graveyard'); zone(s, 'exile'); goto_(s, 10, 'main1'); lib(s, 0, 3); seenBy(s, ml, 0); abs(s, jr); use(s, jr, other, 0, []); lives(s); res(s, 'Soul-Jar ability resolved'); offered(s, ar); offered(s, em); costs(s, ar); cast(s, ar, 0, [`${be}:G`, `${ox}:G`, 'Forest'], [], {}, 'exile'); s.show('Archdruid cast'); lands(s); all(s); res(s, 'Archdruid resolved');
    attempt(s, 'Elvish Mystic from exile', () => cast(s, em, 0, ['Forest'], [], {}, 'exile')); costs(s, ml); const nx = s.t.players[0].zones.library[1]; seenBy(s, nx, 0); cast(s, ml, 0, ['Swamp', ...n(2, 'Forest')], [], {}, 'library'); s.show('Loyalist cast'); lands(s); seenBy(s, nx, 0); res(s, 'Loyalist resolved'); ch(s, ar); ch(s, ml); attempt(s, 'the Archdruid for mana', () => use(s, ar, mana, 0, [], [], { color: 'G' })); all(s);
  },
});
