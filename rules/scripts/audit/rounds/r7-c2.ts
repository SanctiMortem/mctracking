// @ts-nocheck
/** Audit round 7, chunk c2: transcripts of the described plays. `npx tsx <this file> R7c-001 …` plays some, without ids all. */
import { Stage, play, STOCK, n, bf, perms, seenBy, topSeen, offered } from '../runnerKit';
import { STEPS } from '@/game/types';
import { altCosts } from '../../../engine/altCosts';
import { withGrantedAbilities } from '../../../engine/statics';
import { predefinedTokenDef } from '../../../engine/tokens';

if (process.argv.length > 2) process.env.ONLY = process.argv.slice(2).join(',');
/** The plain cards of the brief that the kit doesn't have. */
const lab = (name, typeLine, manaCost, manaValue, colors, more = {}) => ({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, manaCost, manaValue, colors, ...more });
const LAB = [
  lab('Lab Ox', 'Creature — Ox', '{2}{G}', 3, ['G'], { power: '3', toughness: '3' }),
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
    return [...mine.map((x) => { const [iid, color] = x.split(':'); const made = list(this, iid).flatMap((a, i) => (a.kind === 'activated' && a.isManaAbility ? [{ i, text: JSON.stringify(a) }] : [])); return { iid, index: (color ? made.find((m) => m.text.includes(`{${color}}`) || m.text.includes(`"${color}"`)) ?? made.find((m) => /any/.test(m.text)) : undefined)?.i ?? made[0]?.i ?? 0, ...(color ? { color } : {}) }; }), ...super.sources(names.filter((x) => !mine.includes(x)), seat)];
  }
  reply(say) {
    const p = this.snap?.pending, q = this.question;
    // The engine sees nothing that allows a cast and asks the player whether something does: in a try the honest answer is no.
    if (q && say === undefined && this.trying && /Does a card or effect let you\?/.test(q.text)) { this.note('runner: nothing on this table allows it, so the answer is no'); return super.reply(false); }
    if (q?.kind === 'roll' && this.die) return super.reply({ raw: this.die });
    const has = p && q && this.rules.some((r) => (r.always || !r.used) && (r.seat === undefined || r.seat === p.seat) && (typeof r.when === 'string' ? q.text.includes(r.when) : r.when.test(q.text)));
    // An answer that names cards is ready and the engine first asks whether to do it at all: yes (the names wait for the next question).
    const first = p && q && say === undefined && this.rules.find((r) => (r.always || !r.used) && (r.seat === undefined || r.seat === p.seat) && (typeof r.when === 'string' ? q.text.includes(r.when) : r.when.test(q.text)));
    if (first && q.kind === 'may' && typeof first.say !== 'boolean' && typeof first.say !== 'function') return super.reply(true);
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
  const mine = asks.map(([when, say, seat, always]) => ({ when, say, seat, always }));
  s.rules.unshift(...mine);
  f();
  s.rules = s.rules.filter((r) => !mine.includes(r));
  for (const r of mine) if (!r.used) s.note(`runner: an answer was ready for a question like ${r.when}, but no such question came up here`);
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
  s.note(`runner: a try: ${words}`); const was = s.t; s.taken = false; s.trying = true;
  let ok = f(); drop(s); s.trying = false; ok = !!ok && !s.taken;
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
const each = (s, title, asks = [], see = () => {}) => { for (let k = 0; k < 12 && s.snap?.stack.items.length && !s.crashed && !s.snap?.stuck; k++) { res(s, `${title} (${k + 1})`, k ? [] : asks); see(); } };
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
const downBf = (s, name, seat = 0) => { const iid = inz(s, name, 'hand', seat); s.setup({ type: 'move', seat, iids: [iid], to: 'battlefield', faceDown: true }); return iid; };
const onTop = (s, iid, title = 'resolved') => res(s, title);
const say = (s, l) => s.note(`runner: ${l}`);
/** The same with these sources, by name. */
const payWith = (s, x, names) => (q) => (q.kind === 'number' ? x : q.kind === 'pay' ? { sources: s.sources(names, q.seat) } : q.kind === 'may' ? true : 0);
const phased = (s) => s.note(`phased out: ${s.t.players.map((p) => `${p.name}: ${(p.zones.phased ?? []).map((i) => s.name(i)).join(', ') || 'nothing'}`).join('; ')}`);
/** The one of these words, whatever way it is offered (a list of cards, options, or a yes first). */
const pick = (s, re) => (q) => { if (q.kind === 'may') return true; const ids = q.among ?? q.cards ?? [], l = q.options ?? ids.map((i) => s.label(i)); s.note(`runner: offered: ${l.join(' | ')}`); const k = l.findIndex((x) => re.test(x)); if (k < 0) s.note(`runner: nothing offered fits ${re}`); return q.options ? Math.max(0, k) : k < 0 ? [] : [ids[k]]; };

/** A division by names: what each one named gets; the rest goes to the first part not named. */
const dv = (s, want) => (q) => { if (!q.parts) return q.kind === 'may' ? true : 0; let left = q.total; const out = q.parts.map((p) => { const k = Object.keys(want).find((w) => p.label.startsWith(w)); const v = k ? want[k] : null; if (v != null) left -= v; return v; }); const at = out.findIndex((x) => x === null); return out.map((x, i) => (x !== null ? x : i === at ? left : 0)); };
/** Objects by id, whatever is asked first with a yes; what is offered is printed. */
const these = (s, ...ids) => (q) => { if (q.kind === 'may') return true; if (q.kind === 'number') return ids.length; const l = q.among ?? q.cards ?? q.options ?? []; s.note(`runner: offered: ${l.map((i) => s.label(i)).join(', ')}`); const got = ids.filter((i) => l.includes(i)); for (const i of ids) if (!got.includes(i)) s.note(`runner: ${s.t.cards[i] ? s.name(i) : i} is not among what is offered`); return q.options ? 0 : got; };
/** This permanent is prepared by set-up (its copy lies in exile). */
const prep = (s, name, seat = 0) => { const iid = bf(s, name, seat); s.setup({ type: 'choose', seat, iid, key: 'prepared', value: '1' }); zone(s, 'exile', seat); return iid; };
/** Yes to casting what is offered, whatever the form of the question. */
const castIt = (q) => (q.among ? q.among.slice(0, 1) : q.options ? 0 : true);
/** Came under its controller's control this turn (set-up only: nothing triggers), or: has been there since earlier turns. */
const sick = (s, iid) => { const o = s.t.rules.overlay; s.t = { ...s.t, rules: { ...s.t.rules, overlay: { ...o, controlSince: { ...(o.controlSince ?? {}), [iid]: s.t.turn } } } }; s.note(`setup: ${s.name(iid)} came this turn (summoning sick)`); };
const longThere = (s, iid) => { const o = s.t.rules.overlay, out = (r) => Object.fromEntries(Object.entries(r ?? {}).filter(([k]) => k !== iid)); s.t = { ...s.t, rules: { ...s.t.rules, overlay: { ...o, controlSince: out(o.controlSince), entered: out(o.entered) } } }; s.note(`setup: ${s.name(iid)} counts as there since an earlier turn`); };
/** The same for a token of these words, put there by set-up, without any trigger. */
const tokenSet = (s, name, count = 1, seat = 0) => { const had = new Set(perms(s, name, seat)); s.setup({ type: 'token_create', seat, def: predefinedTokenDef(name), count }); return perms(s, name, seat).filter((i) => !had.has(i)); };
/** A hideaway land that hid this card on an earlier turn: it enters by hand, hideaway resolves, and it is untapped again. */
const hideLand = (s, name, hidden) => { const b = byHand(s, name); resAll(s, 'before the play: hideaway resolved', [[/hideaway/i, hidden, 0]]); s.setup({ type: 'tap', seat: 0, iids: [b], tapped: false }); s.note(`runner: ${name} is put untapped; it stands for one of an earlier turn`); return b; };
const short = (s) => s.note('runner: the engine lets a player go on without enough mana and says so in a note; what the casts line taps is all there is');
/** Plain creature tokens of these words, there since earlier turns (set-up only: nothing triggers). */
const plainTok = (s, name, colors, power, toughness, count = 1, type = 'Creature', seat = 0) => { const had = new Set(perms(s, name, seat)); s.setup({ type: 'token_create', seat, def: lab(name, `Token ${type} — ${name}`, '', 0, colors, { power: String(power), toughness: String(toughness) }), count }); return perms(s, name, seat).filter((i) => !had.has(i)); };
/** The first of these that is offered; what is offered is printed. */
const firstOf = (s, ...ids) => (q) => { if (q.kind === 'may') return true; const l = q.among ?? q.cards ?? []; s.note(`runner: offered: ${l.map((i) => s.label(i)).join(', ') || 'nothing'}`); for (const i of ids) { if (l.includes(i)) return [i]; s.note(`runner: ${s.name(i)} is not among what is offered`); } return []; };
/** No to every "may", nothing to every choice of cards, the option that says no. */
const no = (q) => (q.kind === 'may' ? false : q.options ? Math.max(0, q.options.findIndex((o) => /don't|not|no\b|decline/i.test(o))) : []);
/** The Phyrexian or other option of these words. */
const opt = (s, re) => (q) => { if (!q.options) return q.kind === 'may' ? true : 0; s.note(`runner: offered: ${q.options.join(' | ')}`); return Math.max(0, q.options.findIndex((o) => re.test(o))); };
const ZONE = [/command zone/i, true, undefined, true];
/** The dice show this number from here on (the engine rolls them itself, or asks). */
const die = (s, v, sides = 20) => { s.die = v; s.rng = () => (v - 0.5) / sides; s.note(`runner: dice show ${v} from here on`); };
/** Answers each question of what targets, one after the other, by id. */
const tgts = (s, ...ids) => { let k = 0; return (q) => { if (q.kind === 'may') return true; const l = q.among ?? []; s.note(`runner: offered: ${l.map((i) => s.label(i)).join(', ')}`); const w = ids[Math.min(k++, ids.length - 1)], ws = Array.isArray(w) ? w : [w]; for (const i of ws) if (!l.includes(i)) s.note(`runner: ${s.label(i)} is not among what is offered`); return ws.filter((i) => l.includes(i)); }; };
/** Orders of triggers by a function, first on the stack first. */
const yes = (re, seat = 0) => [re, true, seat, true];
/** The mode of these words, for a question about modes. */
const md = (s, re) => (q) => { const o = q.options ?? []; s.note(`runner: ${q.kind}, offered: ${o.join(' | ')}`); const k = Math.max(0, o.findIndex((x) => re.test(x))); return q.kind === 'choose_modes' ? [String(k)] : k; };
/** The commander put onto the battlefield by hand from the command zone, so that the engine sees it enter. */
const byHandCmd = (s, seat = 0) => { const iid = s.t.players[seat].zones.command[0]; s.act({ kind: 'manual', seat, events: [{ type: 'move', seat, iids: [iid], to: 'battlefield' }] }, `by hand, before the play: ${s.name(iid)} enters`); s.replies(); return iid; };
play({
  'R7c-002'() {
    const s = new S('R7c-002', [{ battlefield: ['Conduit of Worlds', ...n(6, 'Forest')], graveyard: ['Rampaging Baloths', 'Mountain', 'Forest'], hand: ['Lab Bolt', 'Lightning Bolt'] }, {}, {}], { turn: 9 });
    const cw = bf(s, 'Conduit of Worlds'), rb = inz(s, 'Rampaging Baloths', 'graveyard'), gm = inz(s, 'Mountain', 'graveyard'), gf = inz(s, 'Forest', 'graveyard'), lb = inz(s, 'Lightning Bolt', 'hand'); use(s, cw, other, 0, [], [[/target/i, these(s, rb), 0]]); s.show('Conduit activated'); res(s, 'Conduit ability resolved', [[/pay/i, payWith(s, 0, n(6, 'Forest')), 0], [/cast/i, castIt, 0]]); lands(s); float(s); s.show('Baloths cast'); who(s); if (s.snap.stack.items.length) res(s, 'Baloths resolved'); ch(s, rb);
    play_(s, gm, 'plays the Mountain from the graveyard'); s.show('landfall'); res(s, 'Baloths trigger resolved'); all(s); attempt(s, 'the Forest from the graveyard', () => play_(s, gf, 'plays the Forest from the graveyard')); costs(s, lb); attempt(s, 'Lightning Bolt with the Mountain', () => cast(s, lb, 0, ['Mountain'], [[/target/i, 'p1', 0]])); next(s, 'end'); goto_(s, 10, 'upkeep'); lands(s); cast(s, lb, 0, ['Mountain'], [[/target/i, 'p1', 0]]); res(s, 'Bolt resolved'); lives(s);
  },
  'R7c-006'() {
    const s = new S('R7c-006', [{ battlefield: n(4, 'Mountain'), hand: ['Omarthis, Ghostfire Initiate'], exile: ['Greater Gargadon'], library: ['Forest', 'Lightning Bolt', 'Lab Relic', 'Lab Rite'] }, {}], { turn: 8 });
    const gg = inz(s, 'Greater Gargadon', 'exile'), om = inz(s, 'Omarthis, Ghostfire Initiate', 'hand'), [m1, m2] = s.t.players[0].zones.library; counters(s, gg, 'time', 3); zone(s, 'exile'); costs(s, om, 0, { x: 2 }); cast(s, om, 0, n(4, 'Mountain'), [], { x: 2 }); lands(s); res(s, 'Omarthis resolved'); ch(s, om); abs(s, gg);
    const G = (i, t) => { use(s, gg, says(/sacrifice/i), 0, [], [[/sacrifice/i, these(s, i), 0]], { zone: 'exile' }); s.show(`Gargadon ability, sacrificing ${t}`); zone(s, 'graveyard'); }; G(om, 'Omarthis'); each(s, 'resolved', [], () => zone(s, 'exile')); ch(s, m1); ch(s, m2); seenBy(s, m1, 1); G(m1, 'the first manifested card'); res(s, 'resolved'); zone(s, 'exile'); G(m2, 'the second manifested card'); res(s, 'ability resolved'); zone(s, 'exile'); s.show('last counter');
    if (s.snap.stack.items.length) res(s, 'last-counter trigger resolved', [[/cast|play/i, castIt, 0, true]]); s.show('Gargadon cast'); if (s.snap.stack.items.length) res(s, 'Gargadon resolved'); ch(s, gg); zone(s, 'exile'); attempt(s, 'the sacrifice ability again', () => use(s, gg, says(/sacrifice/i), 0, [], [[/sacrifice/i, ['Mountain'], 0]])); att(s, [gg]); blk(s); dmg(s);
  },
  'R7c-010'() {
    const s = new S('R7c-010', [{ command: ['Henzie "Toolbox" Torre'], battlefield: [...n(4, 'Forest'), ...n(4, 'Swamp')], hand: ['Evercoat Ursine', 'Archpriest of Shadows'], graveyard: ['Lab Ox', 'Lab Bear'], library: ['Elvish Archdruid', 'Forest', 'Forest', 'Cultivate', 'Swamp', 'Swamp', ...n(10, 'Mountain')] }, {}], { turn: 8 });
    cmd(s); trimLib(s, 0, 16); const eu = inz(s, 'Evercoat Ursine', 'hand'), ap = inz(s, 'Archpriest of Shadows', 'hand'), ox = inz(s, 'Lab Ox', 'graveyard'), be = inz(s, 'Lab Bear', 'graveyard'), [ea, , , cu] = s.t.players[0].zones.library; costs(s, eu, 0, { alt: 'blitz' }); costs(s, ap, 0, { alt: 'blitz' }); cast(s, eu, 0, n(4, 'Forest'), [], { alt: 'blitz' }); res(s, 'Ursine resolved'); s.show('triggers');
    res(s, 'first hideaway resolved', [[/hideaway/i, these(s, ea), 0]]); zone(s, 'exile'); if (s.snap.stack.items.length) res(s, 'second hideaway resolved', [[/hideaway/i, these(s, cu), 0]]); zone(s, 'exile'); lib(s, 0, 3); cast(s, ap, 0, n(4, 'Swamp'), [], { alt: 'blitz' }); lands(s); res(s, 'Archpriest resolved', [[/target/i, these(s, eu), 0]]); s.show('backup trigger'); res(s, 'backup resolved'); ch(s, eu); ch(s, ap); att(s, [eu, ap]); blk(s);
    let t = 0; dmg(s, [[/target/i, (q) => { s.note(`runner: ${q.text}`); return these(s, /Evercoat/.test(q.text) ? ox : /Archpriest/.test(q.text) ? be : t++ ? be : ox)(q); }, 0, true]]); s.show('triggers'); zone(s, 'exile'); for (let k = 0; k < 6 && s.snap.stack.items.length; k++) { res(s, `resolved (${k + 1})`, [[/play|cast/i, (q) => { s.note(`runner: ${q.kind}`); return q.kind === 'may' ? true : these(s, ea)(q); }, 0, true]]); zone(s, 'graveyard'); who(s); } all(s); zone(s, 'exile'); cntHands(s); next(s, 'end'); s.show('end step'); each(s, 'resolved', [], () => cntHands(s)); all(s); zone(s, 'graveyard'); zone(s, 'exile');
  },
  'R7c-014'() {
    const s = new S('R7c-014', [{ command: ['Arcades, the Strategist'], battlefield: ['Wall of Omens', ...n(2, 'Forest'), ...n(2, 'Plains'), ...n(2, 'Island')], hand: ['Flawless Maneuver'] }, { battlefield: ['Lab Ox', ...n(4, 'Swamp'), ...n(2, 'Plains')], hand: ['Lab Wrath', 'Lab Exile'] }], { turn: 8 });
    const ar = cmd(s), fm = inz(s, 'Flawless Maneuver', 'hand'), wo = bf(s, 'Wall of Omens'); fromEnd(s, 9, 1, 'main1'); for (const i of mineAll(s)) if (/^(Forest|Plains|Island)$/.test(s.name(i))) tapd(s, i); lands(s); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); s.show('Wrath cast'); prio(s, 0); costs(s, fm); cast(s, fm, 0, [], [], { alt: 'other' }); s.show('Maneuver cast'); lands(s);
    cast(s, 'Lab Exile', 1, n(2, 'Plains'), [[/target/i, these(s, ar), 1]]); res(s, 'Exile resolved', [ZONE]); zone(s, 'command'); zone(s, 'exile'); res(s, 'Maneuver resolved'); ch(s, wo); res(s, 'Wrath resolved'); zones(s, 'graveyard'); ch(s, wo); goto_(s, 10, 'main1'); costs(s, ar); cast(s, ar, 0, [...n(2, 'Forest'), ...n(2, 'Plains'), ...n(2, 'Island')], [], {}, 'command'); s.show('Arcades cast'); lands(s); res(s, 'Arcades resolved'); ch(s, ar);
  },
  'R7c-018'() {
    const s = new S('R7c-018', [{ battlefield: ['The Ozolith', 'Lazotep Quarry', 'Mountain', ...n(4, 'Forest')], hand: ['Toph, Greatest Earthbender', 'Sowing Mycospawn'], library: ['Lab Relic', 'Mountain'] }, { battlefield: n(2, 'Island'), hand: ['Lab No'] }], { turn: 6 });
    const F = perms(s, 'Forest'), A = F[0], sm = inz(s, 'Sowing Mycospawn', 'hand'), oz = bf(s, 'The Ozolith'), lm = inz(s, 'Mountain', 'library'); say(s, 'the earlier turn is Your turn 6: Forest A gets its four counters by set-up, then Toph enters by hand and earthbends it (X is 0, no mana was spent on her)'); counters(s, A, '+1/+1', 4); const to = byHand(s, 'Toph, Greatest Earthbender', 0, [[/target/i, these(s, A), 0]]); resAll(s, 'before the play: earthbend resolved'); ch(s, A);
    goto_(s, 8, 'main1'); s.show('the position'); ch(s, A); ch(s, oz); costs(s, sm); costs(s, sm, 0, { kicked: 1 }); order(s, /exile/i, /search/i); cast(s, sm, 0, [`${bf(s, 'Lazotep Quarry')}:C`, 'Mountain', ...F], [[/target/i, these(s, A), 0]], { kicked: 1 }); lands(s); s.show('Mycospawn cast'); cast(s, 'Lab No', 1, n(2, 'Island'), [[/target/i, 'Sowing Mycospawn', 1]]); res(s, 'Lab No resolved'); zone(s, 'graveyard');
    res(s, 'top trigger resolved', [[/search/i, these(s, lm), 0]]); lands(s); res(s, 'exile trigger resolved'); zone(s, 'exile'); s.show('triggers of Forest A leaving'); each(s, 'resolved', [], () => { ch(s, A); ch(s, oz); }); next(s, 'beginning_of_combat', [[/target/i, these(s, to), 0]]); s.show('Ozolith trigger'); res(s, 'Ozolith trigger resolved', [[/move/i, true, 0]]); ch(s, to); ch(s, oz); att(s, [to]); blk(s); dmg(s);
  },
  'R7c-022'() {
    const s = new S('R7c-022', [{ command: ['Ozai, the Phoenix King'], battlefield: ['Firebending Student', ...n(4, 'Swamp'), ...n(4, 'Mountain')], hand: ['Lightning Greaves', 'Generous Plunderer'] }, {}, { battlefield: ['Lab Ox', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], { turn: 9 });
    const oz = s.t.players[0].zones.command[0], fs = bf(s, 'Firebending Student'), lg = inz(s, 'Lightning Greaves', 'hand'), gp = inz(s, 'Generous Plunderer', 'hand'), ox = bf(s, 'Lab Ox', 2); costs(s, oz); cast(s, oz, 0, [...n(4, 'Swamp'), ...n(2, 'Mountain')], [], {}, 'command'); s.show('Ozai cast'); res(s, 'Ozai resolved'); ch(s, fs); cast(s, lg, 0, n(2, 'Mountain')); s.show('Greaves cast'); each(s, 'resolved', [], () => ch(s, fs)); lands(s);
    abs(s, lg); use(s, lg, kw('equip'), 0, [], [[/target/i, these(s, oz), 0]]); res(s, 'equip resolved'); ch(s, oz); att(s, [[oz, 2], [fs, 1]]); s.show('triggers'); each(s, 'firebending resolved', [], () => float(s)); ch(s, oz); ch(s, fs); attempt(s, 'Cara casts Lab Kill on Ozai', () => cast(s, 'Lab Kill', 2, n(2, 'Swamp'), [[/target/i, these(s, oz), 2]])); tryBlk(s, 'Lab Ox blocks Ozai', [[ox, oz]]); blk(s); float(s); dmg(s); float(s);
    next(s, 'main2'); float(s); ch(s, oz); cast(s, gp, 0, []); s.show('Plunderer cast'); float(s); ch(s, oz); res(s, 'Plunderer resolved'); float(s); next(s, 'end'); float(s); ch(s, oz); next(s, 'cleanup'); float(s);
  },
  'R7c-026'() {
    const s = new S('R7c-026', [{ battlefield: ['Fynn, the Fangbearer', ...n(2, 'Forest')], hand: ['Force of Vigor', 'Surrak and Goreclaw'] }, { battlefield: ['Lab Relic', 'Lab Shrine', 'Forest'], hand: ["Tamiyo's Safekeeping"] }], { turn: 8 });
    const fv = inz(s, 'Force of Vigor', 'hand'), sg = inz(s, 'Surrak and Goreclaw', 'hand'), lr = bf(s, 'Lab Relic', 1), ls = bf(s, 'Lab Shrine', 1), Q = [[/target/i, these(s, lr, ls), 0, true], [/exile/i, these(s, sg), 0]]; costs(s, fv); attempt(s, 'Force of Vigor for the free cost in Your own turn', () => cast(s, fv, 0, [], Q, { alt: 'other' })); attempt(s, 'Force of Vigor for its mana cost with the two Forests', () => cast(s, fv, 0, n(2, 'Forest'), Q)); short(s); lands(s); zone(s, 'hand');
    goto_(s, 9, 'main1'); prio(s, 0); costs(s, fv); cast(s, fv, 0, [], Q, { alt: 'other' }); s.show('Force cast'); s.note(`its mana value: ${s.t.defs[s.t.cards[fv].defId].manaValue}`); lands(s); zone(s, 'exile'); zone(s, 'graveyard'); cast(s, "Tamiyo's Safekeeping", 1, ['Forest'], [[/target/i, these(s, lr), 1]]); res(s, 'Safekeeping resolved'); ch(s, lr); lives(s); res(s, 'Force resolved'); ch(s, lr); zones(s, 'graveyard'); lives(s);
  },
  'R7c-030'() {
    const s = new S('R7c-030', [{ battlefield: ['Lieutenant Hikaru Sulu', 'Fleet Captain Christopher Pike', 'Lab Bear', 'Jefferies Tube', ...n(2, 'Forest'), ...n(2, 'Island')], library: ['Lab Relic', 'Forest'] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const su = bf(s, 'Lieutenant Hikaru Sulu'), pk = bf(s, 'Fleet Captain Christopher Pike'), be = bf(s, 'Lab Bear'), jt = bf(s, 'Jefferies Tube'), ox = bf(s, 'Lab Ox', 1); abs(s, jt); use(s, jt, says(/\{3\}/), 0, [...n(2, 'Forest'), 'Island'], [[/target/i, these(s, su), 0]]); s.show('Tube activated'); lands(s); res(s, 'Tube ability resolved'); att(s, [su, be]); s.show('trigger'); res(s, 'Sulu trigger resolved', [[/graveyard|top/i, (q) => { s.note(`runner: ${q.kind}: ${q.text}`); if (q.kind === 'may') return /graveyard/i.test(q.text) && !/keep|leave|back on top/i.test(q.text); if (q.options) return Math.max(0, q.options.findIndex((o) => /graveyard/i.test(o))); return sendDown(q); }, 0]]); ch(s, su); zone(s, 'graveyard'); lib(s, 0, 2);
    abs(s, pk); use(s, pk, says(/"untap/i), 0, ['Island'], [[/target/i, these(s, su, be), 0]]); s.show('Pike activated'); lands(s); ch(s, pk); res(s, 'Pike ability resolved'); ch(s, su); ch(s, be); combat(s); tryBlk(s, 'Lab Ox blocks Sulu', [[ox, su]]); blk(s, [[ox, be]]); dmg(s); ch(s, su); ch(s, ox); zones(s, 'graveyard');
  },
  'R7c-034'() {
    const s = new S('R7c-034', [{ battlefield: ['Vihaan, Goldwaker', 'Lab Bear', ...n(6, 'Swamp')], hand: ['The Meathook Massacre', 'Deadly Dispute'] }, { battlefield: ['Lab Bear', 'Lab Elf', 'Lab Ox'] }], { turn: 8 });
    const mm = inz(s, 'The Meathook Massacre', 'hand'), be = bf(s, 'Lab Bear'), vi = bf(s, 'Vihaan, Goldwaker'), ox = bf(s, 'Lab Ox', 1); costs(s, mm, 0, { x: 2 }); cast(s, mm, 0, n(4, 'Swamp'), [], { x: 2 }); lands(s); res(s, 'Massacre resolved'); s.show('enters trigger'); cast(s, 'Deadly Dispute', 0, n(2, 'Swamp'), [[/sacrifice/i, these(s, be), 0]]); s.show('Dispute cast'); lands(s); each(s, 'resolved', [], () => { lives(s); cntHands(s); s.note(`Treasures: ${perms(s, 'Treasure').length}`); zones(s, 'graveyard'); }); ch(s, vi); ch(s, ox);
  },
  'R7c-038'() {
    const s = new S('R7c-038', [{ battlefield: ['Kambal, Profiteering Mayor', 'Exquisite Blood', ...n(3, 'Swamp')], hand: ['Hunted Bonebrute'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}, {}], { turn: 9 });
    const hb = inz(s, 'Hunted Bonebrute', 'hand'); cast(s, hb, 0, n(3, 'Swamp')); res(s, 'Bonebrute resolved', [[/which opponent|target/i, ['p1'], 0]]); s.show('trigger'); each(s, 'resolved', [], () => { lives(s); for (const k of [0, 1]) { const d = perms(s, 'Dog', k); s.note(`${nm(s, k)} has ${d.length} Dogs, ${d.filter((i) => s.t.cards[i].tapped).length} tapped`); } }); many(s, 'Dog', 1); many(s, 'Dog');
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, hb), 1]]); res(s, 'Kill resolved'); s.show('trigger'); each(s, 'resolved', [], () => lives(s));
  },
  'R7c-042'() {
    const s = new S('R7c-042', [{ battlefield: ['Generous Plunderer', 'Emperor of Bones', 'Aggravated Assault', ...n(4, 'Swamp'), ...n(3, 'Mountain')] }, { battlefield: ['Lab Relic'] }, { graveyard: ['Lab Dragon', 'Lab Ox'] }, {}], { turn: 9 });
    const gp = bf(s, 'Generous Plunderer'), eb = bf(s, 'Emperor of Bones'), aa = bf(s, 'Aggravated Assault'), dr = inz(s, 'Lab Dragon', 'graveyard', 2), ox = inz(s, 'Lab Ox', 'graveyard', 2), M = [[/divide|assign/i, true, 0]]; fromEnd(s, 9, 0, 'upkeep'); s.show('Your upkeep'); res(s, 'Plunderer trigger resolved', [[/which opponent|target/i, ['p1'], 0], [/treasure/i, true, 0]]); s.show('follow-up trigger'); if (s.snap.stack.items.length) res(s, 'follow-up trigger resolved', []); many(s, 'Treasure'); many(s, 'Treasure', 1);
    next(s, 'beginning_of_combat', [[/target/i, these(s, dr), 0]]); s.show('Emperor trigger'); res(s, 'Emperor trigger resolved'); zones(s, 'exile'); abs(s, eb); use(s, eb, says(/701|adapt/i), 0, n(2, 'Swamp')); s.show('adapt activated'); res(s, 'adapt resolved'); ch(s, eb); s.show('counters trigger'); res(s, 'counters trigger resolved'); ch(s, dr); att(s, [[gp, 1], [dr, 2], [eb, 3]]); s.show('triggers'); each(s, 'resolved', [], () => lives(s)); blk(s); dmg(s);
    next(s, 'main2'); lands(s); use(s, aa, other, 0, [...n(3, 'Mountain'), ...n(2, 'Swamp')]); lands(s); res(s, 'Assault resolved'); all(s); goto_(s, 9, 'beginning_of_combat', [[/target/i, these(s, ox), 0]]); s.show('Emperor trigger'); if (s.snap.stack.items.length) res(s, 'Emperor trigger resolved'); zones(s, 'exile'); s.show('stack now'); att(s, [[gp, 1], [dr, 2], [eb, 3]]); s.show('triggers'); each(s, 'resolved', [], () => lives(s)); blk(s); dmg(s); next(s, 'main2'); next(s, 'end'); s.show('end step'); each(s, 'resolved'); zones(s, 'exile'); zones(s, 'graveyard'); all(s);
  },
  'R7c-046'() {
    const s = new S('R7c-046', [{ battlefield: ['Astonishing Spider-Man', 'Scrounging Skyray', 'Island'], hand: ['Lonely Sandbar', 'Mountain', 'Lightning Bolt'], library: ['Sol Ring', ...n(4, 'Island'), 'Lab Relic', 'Lab Rite'] }, {}, {}], { turn: 9 });
    const sp = bf(s, 'Astonishing Spider-Man'), sk = bf(s, 'Scrounging Skyray'), sb = inz(s, 'Lonely Sandbar', 'hand'); use(s, sb, kw('cycling'), 0, ['Island'], [], { zone: 'hand' }); s.show('cycled'); lands(s); zone(s, 'graveyard'); res(s, 'top of the stack resolved'); ch(s, sk); zone(s, 'hand'); res(s, 'next resolved'); zone(s, 'hand'); att(s, [[sp, 1], [sk, 2]]); s.show('trigger'); res(s, 'Spider-Man trigger resolved', [[/discard/i, true, 0]]); zone(s, 'hand'); zone(s, 'graveyard'); s.show('trigger'); each(s, 'resolved', [], () => ch(s, sk)); blk(s); dmg(s); zone(s, 'hand');
  },
  'R7c-050'() {
    const s = new S('R7c-050', [{ battlefield: ['Elspeth Conquers Death', 'Spirited Companion', ...n(3, 'Plains')] }, { battlefield: ['Lab Ox', ...n(2, 'Plains')], hand: ['Swords to Plowshares'] }], { turn: 8 });
    const ec = bf(s, 'Elspeth Conquers Death'), sc = bf(s, 'Spirited Companion'), ox = bf(s, 'Lab Ox', 1), sw = inz(s, 'Swords to Plowshares', 'hand', 1); if (!s.t.cards[ec].counters.lore) counters(s, ec, 'lore', 1); fromEnd(s, 8, 0, 'draw'); ch(s, ec); next(s, 'main1'); ch(s, ec); s.show('chapter II'); res(s, 'chapter II resolved'); costs(s, sw, 1); attempt(s, 'Swords on the Companion with two Plains', () => cast(s, sw, 1, n(2, 'Plains'), [[/target/i, these(s, sc), 1]])); short(s);
    goto_(s, 9, 'main1'); costs(s, sw, 1); att(s, [ox], 0); blk(s, [[sc, ox]]); dmg(s); zone(s, 'graveyard'); goto_(s, 10, 'draw'); ch(s, ec); next(s, 'main1', [[/target/i, these(s, sc), 0]]); ch(s, ec); s.show('chapter III'); cntHands(s); res(s, 'chapter III resolved', [[/counter/i, opt(s, /\+1\/\+1/), 0]]); ch(s, sc); ch(s, ec); zone(s, 'graveyard'); s.show('Companion trigger'); costs(s, sw, 1); cast(s, sw, 1, ['Plains'], [[/target/i, these(s, sc), 1]]); s.show('Swords cast'); lands(s, 1); each(s, 'resolved', [], () => { lives(s); cntHands(s); }); zone(s, 'exile');
  },
  'R7c-054'() {
    const s = new S('R7c-054', [{ battlefield: ['Adeline, Resplendent Cathar', 'Field of the Dead', 'Forest', 'Plains', 'Mountain', 'Temple Garden', 'Command Tower'], hand: ['Evolving Wilds'], library: ['Lab Relic', 'Plains'] }, {}], { turn: 8 });
    const ad = bf(s, 'Adeline, Resplendent Cathar'), ew = inz(s, 'Evolving Wilds', 'hand'); ch(s, ad); landNow(s, ew); s.show('Wilds played'); res(s, 'Field trigger resolved'); all(s); use(s, ew, other, 0, []); s.show('Wilds sacrificed'); res(s, 'Wilds ability resolved', [[/search/i, 'Plains', 0]]); lands(s); s.show('after the fetch'); s.note(`Zombies: ${perms(s, 'Zombie').length}`); if (s.snap.stack.items.length) resAll(s); ch(s, ad); tryAtt(s, 'the Zombie attacks', [[bf(s, 'Zombie'), 1]]); att(s, [ad]); s.show('trigger'); each(s, 'resolved'); all(s); combat(s); blk(s); ch(s, ad); dmg(s); ch(s, ad); all(s);
  },
  'R7c-058'() {
    const s = new S('R7c-058', [{ battlefield: ['Tyvar the Bellicose', 'Rhys the Exiled', 'Llanowar Elves', 'Branching Evolution', 'Swamp'], hand: ['Gift of the Viper'] }, { battlefield: ['Lab Dragon'] }], { turn: 8 });
    const rh = bf(s, 'Rhys the Exiled'), le = bf(s, 'Llanowar Elves'), dr = bf(s, 'Lab Dragon', 1); cast(s, 'Gift of the Viper', 0, ['Llanowar Elves'], [[/target/i, these(s, rh), 0]]); s.show('Gift cast'); res(s, 'top of the stack resolved'); ch(s, le); res(s, 'next resolved'); ch(s, rh); att(s, [rh]); s.show('triggers'); each(s, 'resolved', [], () => lives(s)); ch(s, rh); blk(s, [[dr, rh]]); use(s, rh, other, 0, ['Swamp'], [[/sacrifice/i, these(s, le), 0]]); s.show('Rhys ability activated'); lands(s); res(s, 'regeneration resolved'); ch(s, rh); dmg(s); ch(s, rh); combat(s); zones(s, 'graveyard');
  },
  'R7c-062'() {
    const s = new S('R7c-062', [{ battlefield: ['Wood Elves', 'Lab Bear', ...n(3, 'Plains')], hand: ['Eerie Interlude'], library: ['Lab Relic', 'Temple Garden', 'Forest'] }, { battlefield: n(4, 'Swamp'), hand: ['Lab Wrath'] }, { battlefield: ['Lab Ox'] }, {}], { turn: 9 });
    const we = bf(s, 'Wood Elves'), be = bf(s, 'Lab Bear'), tg = inz(s, 'Temple Garden', 'library'), [bt] = plainTok(s, 'Beast', ['G'], 3, 3, 1, 'Creature'); fromEnd(s, 10, 1, 'main1'); all(s); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); s.show('Wrath cast'); cast(s, 'Eerie Interlude', 0, n(3, 'Plains'), [[/target/i, these(s, we, be, bt), 0]]); s.show('Interlude cast'); res(s, 'Interlude resolved'); zone(s, 'exile'); all(s); res(s, 'Wrath resolved'); zones(s, 'graveyard'); next(s, 'end'); s.show('end step'); if (s.snap.stack.items.length) res(s, 'return trigger resolved'); all(s); zone(s, 'exile'); s.show('stack now');
    if (s.snap.stack.items.length) res(s, 'Wood Elves trigger resolved', [[/search/i, these(s, tg), 0], [/2 life|pay/i, true, 0]]); lands(s); lives(s); all(s);
  },
  'R7c-066'() {
    const s = new S('R7c-066', [{ battlefield: ['Mirri, Weatherlight Duelist', 'Mask of Memory', 'Vengeful Ancestor'], library: ['Lab Relic', 'Lab Rite', 'Lab Shrine'] }, { battlefield: ['Lab Ox', 'Lab Bear'] }], { turn: 8 });
    const mi = bf(s, 'Mirri, Weatherlight Duelist'), va = bf(s, 'Vengeful Ancestor'), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1), rl = inz(s, 'Lab Relic', 'library'); wear(s, bf(s, 'Mask of Memory'), mi); order(s, /goad/i, /block/i); att(s, [mi, va], 1, [[/target/i, these(s, ox), 0]]); s.show('triggers'); each(s, 'resolved', [], () => ch(s, ox)); tryBlk(s, 'both block Mirri', [[ox, mi], [be, mi]]); blk(s);
    dmg(s); s.show('Mask trigger'); lives(s); res(s, 'Mask trigger resolved', [[/draw/i, true, 0], [/discard \d|choose.*discard|discard a card/i, these(s, rl), 0]]); zone(s, 'hand'); zone(s, 'graveyard'); dmg(s); goto_(s, 9, 'main1'); ch(s, mi); ch(s, ox); next(s, 'beginning_of_combat'); tryAtt(s, 'Lab Ox and Lab Bear attack You', [[ox, 0], [be, 0]]); tryNone(s); att(s, [ox], 0); s.show('trigger'); each(s, 'resolved', [], () => lives(s)); blk(s); dmg(s);
  },
  'R7c-070'() {
    const s = new S('R7c-070', [{ battlefield: ['Yarus, Roar of the Old Gods', 'Panoptic Projektor'], hand: ['Temur Charger', 'Rampaging Baloths'] }, { battlefield: ['Lab Bear', 'Lab Elf'] }, {}], { turn: 9 });
    const ya = bf(s, 'Yarus, Roar of the Old Gods'), pp = bf(s, 'Panoptic Projektor'), tc = inz(s, 'Temur Charger', 'hand'), rb = inz(s, 'Rampaging Baloths', 'hand'), be = bf(s, 'Lab Bear', 1), el = bf(s, 'Lab Elf', 1); costs(s, tc, 0, { faceDown: 'morph' }); use(s, pp, other, 0, []); if (s.snap.stack.items.length) res(s, 'Projektor ability resolved'); costs(s, tc, 0, { faceDown: 'morph' }); cast(s, tc, 0, [], [], { faceDown: 'morph' }); s.show('Charger cast face down'); res(s, 'Charger resolved'); ch(s, tc); seenBy(s, tc, 1);
    att(s, [ya, tc]); blk(s, [[be, ya], [el, tc]]); W(s, [[/target/i, tgts(s, ya, tc), 0, true], [/reveal/i, these(s, rb), 0]], () => faceUp(s, tc)); s.show('turned up'); ch(s, tc); combat(s); zone(s, 'hand'); each(s, 'resolved', [], () => { ch(s, ya); ch(s, tc); }); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Bear': 2, 'Lab Elf': 1 }), 0, true]]); s.show('stack'); zones(s, 'graveyard'); all(s); cntHands(s);
  },
  'R7c-074'() {
    const s = new S('R7c-074', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Lab Bear', "Innkeeper's Talent", ...n(11, 'Forest')], hand: ["Rishkar's Expertise", 'Vraska Joins Up'], library: n(15, 'Swamp') }, { battlefield: ['Lab Dragon'] }], { turn: 8 });
    const it = bf(s, "Innkeeper's Talent"), F = perms(s, 'Forest').slice(6), be = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1), vj = inz(s, 'Vraska Joins Up', 'hand'), lv = (k) => list(s, it).map((a, i) => [a, i]).filter(([a]) => other(a))[k]?.[1] ?? 0; abs(s, it); say(s, 'the Talent is raised to level 3 with five extra Forests before the play; then they leave the table'); use(s, it, lv(0), 0, [F[0]]); res(s, 'level 2'); use(s, it, lv(1), 0, F.slice(1)); res(s, 'level 3'); s.setup({ type: 'move', seat: 0, iids: F, to: 'exile' });
    const sk = cmd(s, 0, { '+1/+1': 2 }); say(s, 'Skullbriar is Your commander here, since the play speaks of commander damage'); ch(s, sk); lands(s); cast(s, "Rishkar's Expertise", 0, n(6, 'Forest')); lands(s); res(s, 'Expertise resolved', [[/cast/i, these(s, vj), 0, true]]); s.show('Vraska cast'); cntHands(s); zone(s, 'hand'); res(s, 'Vraska resolved'); s.show('Vraska trigger'); res(s, 'Vraska trigger resolved'); ch(s, sk); ch(s, be); next(s, 'beginning_of_combat', [[/target/i, these(s, sk), 0]]); s.show('Talent trigger'); res(s, 'Talent trigger resolved'); ch(s, sk);
    att(s, [sk, be]); blk(s, [[dr, be]]); dmg(s); s.show('triggers'); people(s); zones(s, 'graveyard'); each(s, 'resolved', [], () => { ch(s, sk); cntHands(s); });
  },
  'R7c-078'() {
    const s = new S('R7c-078', [{ battlefield: n(10, 'Mountain'), hand: ['Heraldic Banner', 'Myojin of Roaring Blades'] }, { battlefield: ['Lab Dragon', 'Lab Ox', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], { turn: 8 });
    const hb = inz(s, 'Heraldic Banner', 'hand'), mj = inz(s, 'Myojin of Roaring Blades', 'hand'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); cast(s, hb, 0, n(3, 'Mountain')); res(s, 'Banner resolved', [[/colou?r/i, pick(s, /red|^R$|\{R\}/i), 0]]); ch(s, hb); s.show('stack'); cast(s, mj, 0, [...n(7, 'Mountain'), hb]); lands(s); ch(s, hb); res(s, 'Myojin resolved'); ch(s, mj); abs(s, mj); use(s, mj, other, 0, [], [[/target/i, these(s, 'p1', dr, ox), 0]]); s.show('Myojin ability activated'); ch(s, mj);
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, mj), 1]]); res(s, 'Kill resolved'); zone(s, 'graveyard'); res(s, 'Myojin ability resolved'); lives(s); zones(s, 'graveyard');
  },
  'R7c-082'() {
    const s = new S('R7c-082', [{ battlefield: ['Rampaging Baloths', ...n(5, 'Forest')], hand: ['Solid Ground', 'Forest'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const F = perms(s, 'Forest'), A = F[4], rb = bf(s, 'Rampaging Baloths'), hf = inz(s, 'Forest', 'hand'); cast(s, 'Solid Ground', 0, F.slice(0, 4)); res(s, 'Solid Ground resolved', [[/target/i, these(s, A), 0]]); s.show('trigger'); res(s, 'trigger resolved'); ch(s, A); att(s, [A, rb]); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, A), 1]]); s.show('Kill cast'); res(s, 'Kill resolved'); zone(s, 'graveyard'); s.show('triggers'); each(s, 'resolved', [], () => ch(s, A)); combat(s); all(s); blk(s); dmg(s); next(s, 'main2'); landNow(s, hf); s.show('Forest played'); res(s, 'Baloths trigger resolved'); all(s); lands(s);
  },
  'R7c-086'() {
    const s = new S('R7c-086', [{ battlefield: ['Reckoner Bankbuster', 'Cybership', 'Lab Elf', ...n(2, 'Forest')] }, { library: ['Reckoner Bankbuster', 'Lab Dragon', 'Lab Relic'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}], { turn: 9 });
    const rb = bf(s, 'Reckoner Bankbuster'), cs = bf(s, 'Cybership'), el = bf(s, 'Lab Elf'), [ob, od] = s.t.players[1].zones.library; counters(s, rb, 'charge', 1 - (s.t.cards[rb].counters.charge ?? 0)); ch(s, rb); abs(s, rb); use(s, rb, says(/draw/i), 0, n(2, 'Forest')); s.show('Bankbuster activated'); ch(s, rb); lands(s); res(s, 'Bankbuster ability resolved'); cntHands(s); many(s, 'Treasure'); many(s, 'Pilot'); const pi = bf(s, 'Pilot');
    use(s, cs, kw('crew'), 0, [], [[/crew|tap/i, these(s, pi, el), 0]]); ch(s, pi); ch(s, el); res(s, 'crew resolved'); ch(s, cs); att(s, [cs]); blk(s); dmg(s); s.show('trigger'); res(s, 'Cybership trigger resolved'); for (const i of [ob, od]) { ch(s, i); seenBy(s, i, 0); seenBy(s, i, 1); seenBy(s, i, 2); } lib(s, 1, 2); next(s, 'main2'); attempt(s, "crewing Opp's face-down Bankbuster", () => use(s, ob, kw('crew'), 0, [], [[/crew|tap/i, these(s, od), 0]]));
    cast(s, 'Lab Kill', 2, n(2, 'Swamp'), [[/target/i, these(s, od), 2]]); res(s, 'Kill resolved'); zones(s, 'graveyard'); seenBy(s, od, 2);
  },
  'R7c-090'() {
    const s = new S('R7c-090', [{ battlefield: ['Toph, the First Metalbender', 'Hardened Scales', 'Zuran Orb', 'Forest'] }, {}], { turn: 8 });
    const zo = bf(s, 'Zuran Orb'), fo = bf(s, 'Forest'), Z = (i, t) => { use(s, bf(s, 'Zuran Orb'), other, 0, [], [[/sacrifice/i, these(s, i), 0]]); s.show(`Orb activated, sacrificing ${t}`); lives(s); zone(s, 'graveyard'); each(s, 'resolved', [], () => { lives(s); ch(s, zo); }); }; ch(s, zo); next(s, 'end', [[/target/i, these(s, zo), 0]]); s.show('end step trigger'); res(s, 'Toph trigger resolved'); ch(s, zo); Z(zo, 'itself'); zone(s, 'graveyard'); Z(fo, 'the Forest'); Z(bf(s, 'Zuran Orb'), 'itself again'); zone(s, 'graveyard'); all(s);
  },
  'R7c-094'() {
    const s = new S('R7c-094', [{ battlefield: ['Kolodin, Triumph Caster', 'Salvation Engine', 'Knight Paladin', 'Lab Elf', ...n(6, 'Plains')], hand: ['Thunderhawk Gunship'], graveyard: ['Reckoner Bankbuster'] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const ko = bf(s, 'Kolodin, Triumph Caster'), se = bf(s, 'Salvation Engine'), kp = bf(s, 'Knight Paladin'), el = bf(s, 'Lab Elf'), tg = inz(s, 'Thunderhawk Gunship', 'hand'), rb = inz(s, 'Reckoner Bankbuster', 'graveyard'), ox = bf(s, 'Lab Ox', 1); cast(s, tg, 0, n(6, 'Plains')); res(s, 'Gunship resolved'); s.show('triggers'); each(s, 'resolved', [], () => ch(s, tg)); all(s); const W2 = mineAll(s).filter((i) => s.t.cards[i].isToken || /Astartes|Warrior/.test(s.name(i)));
    use(s, se, kw('crew'), 0, [], [[/crew|tap/i, these(s, ...W2, ko), 0]]); res(s, 'Engine crewed'); ch(s, se); use(s, kp, kw('crew'), 0, [], [[/crew|tap/i, these(s, el), 0]]); res(s, 'Paladin crewed'); ch(s, kp); att(s, [se, tg, kp], 1, [[/target/i, these(s, rb), 0]]); s.show('triggers'); each(s, 'resolved', [], () => ch(s, rb)); all(s); combat(s); tryBlk(s, 'Lab Ox blocks Knight Paladin', [[ox, kp]]); blk(s); dmg(s);
  },
  'R7c-098'() {
    const s = new S('R7c-098', [{ battlefield: ['Yedora, Grave Gardener', 'Ulvenwald Hydra', 'Temur Charger', ...n(6, 'Forest')], hand: ['Rampaging Baloths'] }, { battlefield: ['Lab Ox', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], { turn: 8 });
    const uh = bf(s, 'Ulvenwald Hydra'), tc = bf(s, 'Temur Charger'), rb = inz(s, 'Rampaging Baloths', 'hand'), ox = bf(s, 'Lab Ox', 1); ch(s, uh); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, tc), 1]]); res(s, 'Kill resolved'); zone(s, 'graveyard'); s.show('Yedora trigger'); res(s, 'Yedora trigger resolved', [[/return|put/i, true, 0]]); ch(s, tc); abs(s, tc); lands(s); ch(s, uh); attempt(s, 'only to see: the face-down Charger tapped for mana', () => { const ok = use(s, tc, mana, 0, []); float(s); return ok; }); att(s, [uh]); blk(s, [[ox, uh]]); ch(s, uh);
    W(s, [[/target/i, these(s, uh), 0], [/reveal/i, these(s, rb), 0]], () => faceUp(s, tc)); s.show('turned up'); ch(s, tc); ch(s, uh); zone(s, 'hand'); if (s.snap.stack.items.length) res(s, 'Charger trigger resolved'); s.show('stack'); ch(s, uh); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Ox': 3 }), 0]]); ch(s, uh); zones(s, 'graveyard');
  },
  'R7c-102'() {
    const s = new S('R7c-102', [{ battlefield: ['Felidar Retreat', ...n(8, 'Forest')], hand: ['Evolving Wilds', 'Craterhoof Behemoth'], library: ['Lab Relic', 'Plains'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const [c1, c2] = plainTok(s, 'Cat Beast', ['W'], 2, 2, 2, 'Creature'), ew = inz(s, 'Evolving Wilds', 'hand'), cb = inz(s, 'Craterhoof Behemoth', 'hand'); W(s, [[/choose/i, md(s, /counter/i), 0]], () => landNow(s, ew)); s.show('Wilds played'); res(s, 'Retreat trigger resolved'); ch(s, c1); ch(s, c2); cast(s, cb, 0, n(8, 'Forest')); res(s, 'Behemoth resolved'); s.show('Behemoth trigger'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, c1), 1]]); res(s, 'Kill resolved'); res(s, 'Behemoth trigger resolved'); ch(s, c2); ch(s, cb);
    att(s, [c2, cb]); blk(s); ch(s, c2); ch(s, cb); dmg(s); next(s, 'main2'); use(s, ew, other, 0, []); res(s, 'Wilds resolved', [[/search/i, 'Plains', 0], [/choose (?!.*search)/i, md(s, /cat/i), 0]]); s.show('Retreat trigger'); lands(s); res(s, 'Retreat trigger resolved'); all(s);
  },
  'R7c-106'() {
    const s = new S('R7c-106', [{ battlefield: ['Portal to Phyrexia', 'Terra Eternal', ...n(2, 'Forest')], graveyard: ['Earthbending Student'] }, {}, { battlefield: ['Lab Ox', ...n(4, 'Swamp')], hand: ['Lab Wrath'] }], { turn: 9 });
    const es = inz(s, 'Earthbending Student', 'graveyard'), A = perms(s, 'Forest')[0]; fromEnd(s, 9, 0, 'upkeep', [[/target/i, these(s, es), 0]]); s.show('Portal trigger'); res(s, 'Portal trigger resolved', [[/target/i, these(s, A), 0]]); ch(s, es); s.show('Student trigger'); res(s, 'Student trigger resolved'); ch(s, A); abs(s, A); att(s, [A]); lands(s); ch(s, A); blk(s); dmg(s); goto_(s, 11, 'main1'); cast(s, 'Lab Wrath', 2, n(4, 'Swamp')); res(s, 'Wrath resolved'); zones(s, 'graveyard'); ch(s, A);
    goto_(s, 12, 'upkeep', [[/target/i, these(s, es), 0]]); s.show('Portal trigger'); res(s, 'Portal trigger resolved', [[/target/i, these(s, A), 0]]); res(s, 'Student trigger resolved'); ch(s, es); ch(s, A);
  },
  'R7c-110'() {
    const s = new S('R7c-110', [{ battlefield: ['Ohran Frostfang', 'Lab Bear', ...n(3, 'Mountain')], hand: ['Shiny Impetus'] }, {}, { battlefield: ['Lab Dragon'] }, {}], { turn: 9 });
    const of = bf(s, 'Ohran Frostfang'), be = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 2); cast(s, 'Shiny Impetus', 0, n(3, 'Mountain'), [[/target|enchant/i, these(s, be), 0]]); res(s, 'Impetus resolved'); ch(s, be); ch(s, bf(s, 'Shiny Impetus')); next(s, 'beginning_of_combat'); tryAtt(s, 'Frostfang alone attacks', [[of, 1]]); att(s, [[of, 1], [be, 2]]); s.show('trigger'); res(s, 'Impetus trigger resolved'); many(s, 'Treasure'); ch(s, be); blk(s, [[dr, be]]); cntHands(s); dmg(s); s.show('triggers'); zones(s, 'graveyard'); each(s, 'resolved', [], () => cntHands(s));
  },
  'R7c-114'() {
    const s = new S('R7c-114', [{ battlefield: ['Faeburrow Elder', 'Noble Hierarch', 'Sword of Hearth and Home', ...n(2, 'Plains')], library: ['Lab Relic', 'Forest'] }, { battlefield: ['Wall of Omens', 'Lab Ox'] }], { turn: 8 });
    const fe = bf(s, 'Faeburrow Elder'), sw = bf(s, 'Sword of Hearth and Home'), wo = bf(s, 'Wall of Omens', 1); tapd(s, bf(s, 'Lab Ox', 1)); ch(s, fe); use(s, sw, kw('equip'), 0, n(2, 'Plains'), [[/target/i, these(s, fe), 0]]); lands(s); res(s, 'equip resolved'); ch(s, fe); att(s, [fe]); s.show('trigger'); res(s, 'exalted resolved'); ch(s, fe); tryBlk(s, 'Wall of Omens blocks the Elder', [[wo, fe]]); blk(s); dmg(s, [[/target/i, these(s, fe), 0]]); ch(s, fe); s.show('Sword trigger');
    res(s, 'Sword trigger resolved', [[/search/i, 'Forest', 0]]); ch(s, fe); lands(s); combat(s); ch(s, sw); all(s);
  },
  'R7c-118'() {
    const s = new S('R7c-118', [{ command: ['Ingris Stingerquill'], battlefield: ['Lab Elf', ...n(4, 'Swamp'), ...n(3, 'Mountain')], hand: ['My Precious // Allure of Power'] }, { battlefield: ['Lab Dragon', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], { turn: 8 });
    const ig = cmd(s), mp = inz(s, 'My Precious', 'hand'), el = bf(s, 'Lab Elf'), dr = bf(s, 'Lab Dragon', 1); say(s, 'Ingris is Your commander here, since the play speaks of commander damage'); costs(s, mp, 0, { half: 1 }); cast(s, mp, 0, n(2, 'Swamp'), [[/sacrifice/i, these(s, el), 0]], { half: 1 }); s.show('Allure cast'); lands(s); res(s, 'Allure resolved'); cntHands(s); zone(s, 'exile'); zone(s, 'graveyard');
    attempt(s, 'Allure of Power again, from exile', () => cast(s, mp, 0, n(2, 'Swamp'), [[/sacrifice/i, these(s, ig), 0]], { half: 1 }, 'exile')); costs(s, mp); cast(s, mp, 0, ['Swamp', 'Swamp', 'Mountain'], [], {}, 'exile'); s.show('My Precious cast'); res(s, 'My Precious resolved'); ch(s, mp); abs(s, mp); use(s, mp, kw('equip'), 0, n(2, 'Mountain'), [[/target/i, these(s, ig), 0], [/2 life|pay/i, true, 0]]); lives(s); lands(s); res(s, 'equip resolved'); ch(s, ig);
    attempt(s, 'Lab Kill on Ingris', () => cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, ig), 1]])); att(s, [ig]); s.show('trigger'); res(s, 'Ingris trigger resolved'); lives(s); tryBlk(s, 'Lab Dragon blocks Ingris', [[dr, ig]]); blk(s); dmg(s); people(s);
  },
  'R7c-122'() {
    const s = new S('R7c-122', [{ battlefield: ['Professional Face-Breaker', ...n(2, 'Mountain')], hand: ['Ragavan, Nimble Pilferer'], library: ['Mountain', 'Lab Relic'] }, { library: ['Sol Ring', 'Lab Rite'] }], { turn: 8 });
    const pf = bf(s, 'Professional Face-Breaker'), rg = inz(s, 'Ragavan, Nimble Pilferer', 'hand'), sr = s.t.players[1].zones.library[0], tm = s.t.players[0].zones.library[0]; costs(s, rg, 0, { alt: 'dash' }); cast(s, rg, 0, n(2, 'Mountain'), [], { alt: 'dash' }); lands(s); res(s, 'Ragavan resolved'); ch(s, rg); att(s, [rg, pf]); blk(s); dmg(s); s.show('triggers'); each(s, 'resolved', [], () => { many(s, 'Treasure'); zone(s, 'exile', 1); }); next(s, 'main2'); costs(s, sr);
    const [t1, t2] = perms(s, 'Treasure'); cast(s, sr, 0, [`${t1}:R`], [], {}, 'exile'); s.show('Sol Ring cast'); many(s, 'Treasure'); res(s, 'Sol Ring resolved'); ch(s, sr); use(s, pf, says(/sacrifice/i), 0, [], [[/sacrifice/i, these(s, t2), 0]]); s.show('Face-Breaker ability activated'); float(s); res(s, 'ability resolved'); zone(s, 'exile'); play_(s, tm, 'plays the exiled Mountain'); lands(s); next(s, 'end'); s.show('end step'); if (s.snap.stack.items.length) res(s, 'dash trigger resolved'); zone(s, 'hand'); all(s);
  },
  'R7c-126'() {
    const s = new S('R7c-126', [{ command: ['Scion of the Ur-Dragon'], battlefield: n(2, 'Forest'), library: ['Lab Relic', 'Atarka, World Render'] }, { battlefield: ['Lab Dragon'] }], { turn: 8 });
    const sc = cmd(s), aw = inz(s, 'Atarka, World Render', 'library'), dr = bf(s, 'Lab Dragon', 1); next(s, 'beginning_of_combat'); use(s, sc, other, 0, n(2, 'Forest')); s.show('Scion activated'); res(s, 'Scion ability resolved', [[/search/i, these(s, aw), 0]]); zone(s, 'graveyard'); ch(s, sc); abs(s, sc); att(s, [sc]); s.show('trigger'); res(s, 'trigger resolved'); ch(s, sc); blk(s, [[dr, sc]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Dragon': 5 }), 0]]); zones(s, 'graveyard'); ch(s, sc); people(s); dmg(s); people(s); ch(s, sc); next(s, 'end'); ch(s, sc); goto_(s, 9, 'upkeep'); ch(s, sc); abs(s, sc);
  },
  'R7c-130'() {
    const s = new S('R7c-130', [{ battlefield: ['Tyvar the Bellicose', 'Elvish Archdruid', 'Lab Elf', 'Lab Bear'], hand: ['Elvish Warmaster'] }, { battlefield: ['Lab Dragon', 'Lab Ox'] }], { turn: 8 });
    const ty = bf(s, 'Tyvar the Bellicose'), ea = bf(s, 'Elvish Archdruid'), el = bf(s, 'Lab Elf'), be = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1), ew = inz(s, 'Elvish Warmaster', 'hand'); att(s, [ty, el, be]); s.show('trigger'); res(s, 'Tyvar trigger resolved'); s.show('stack'); all(s); blk(s, [[dr, el], [ox, be]]); dmg(s); zones(s, 'graveyard'); ch(s, ox); next(s, 'main2'); all(s); cast(s, ew, 0, ['Elvish Archdruid']); s.show('Warmaster cast'); float(s); ch(s, ea); each(s, 'resolved', [], () => ch(s, ea)); all(s);
  },
  'R7c-134'() {
    const s = new S('R7c-134', [{ battlefield: ['Ancient Brass Dragon'], graveyard: ['Master of Cruelties', 'Rampaging Baloths'] }, { battlefield: ['Lab Ox'], graveyard: ['Elvish Archdruid'] }], { turn: 8 });
    const ab = bf(s, 'Ancient Brass Dragon'), mc = inz(s, 'Master of Cruelties', 'graveyard'), rb = inz(s, 'Rampaging Baloths', 'graveyard'), ea = inz(s, 'Elvish Archdruid', 'graveyard', 1); die(s, 9); att(s, [ab]); blk(s); dmg(s); s.show('roll trigger'); attempt(s, 'the follow-up trigger with Master of Cruelties and Rampaging Baloths as targets', () => { res(s, 'roll trigger resolved', [[/target/i, these(s, mc, rb), 0]]); return true; }); res(s, 'roll trigger resolved', [[/target/i, these(s, mc, ea), 0]]); s.show('follow-up trigger'); zones(s, 'graveyard'); if (s.snap.stack.items.length) res(s, 'follow-up trigger resolved'); all(s); zones(s, 'graveyard');
    goto_(s, 10, 'beginning_of_combat'); tryAtt(s, 'Master of Cruelties and Ancient Brass Dragon attack', [[mc, 1], [ab, 1]]); att(s, [mc]); blk(s); s.show('trigger'); res(s, 'Master trigger resolved'); lives(s); dmg(s); people(s);
  },
  'R7c-138'() {
    const s = new S('R7c-138', [{ battlefield: ['Goreclaw, Terror of Qal Sisma', 'Raphael, Tag Team Tough', ...n(9, 'Forest')], hand: ['Worldspine Wurm'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const gc = bf(s, 'Goreclaw, Terror of Qal Sisma'), ra = bf(s, 'Raphael, Tag Team Tough'), ww = inz(s, 'Worldspine Wurm', 'hand'); costs(s, ww); cast(s, ww, 0, n(9, 'Forest')); lands(s); res(s, 'Wurm resolved'); att(s, [gc, ra]); s.show('trigger'); res(s, 'Goreclaw trigger resolved'); all(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, ww), 1]]); res(s, 'Kill resolved'); zone(s, 'graveyard'); s.show('triggers'); cntHands(s); each(s, 'resolved', [], () => { zone(s, 'graveyard'); cntHands(s); }); all(s);
    blk(s); dmg(s); s.show('Raphael trigger'); res(s, 'Raphael trigger resolved'); all(s); next(s, 'beginning_of_combat'); tryAtt(s, 'a Wurm token attacks', [[mineAll(s).find((i) => s.t.cards[i].isToken), 1]]); att(s, [gc, ra]); s.show('trigger'); res(s, 'Goreclaw trigger resolved'); all(s); blk(s); dmg(s); s.show('stack'); next(s, 'main2');
  },
  'R7c-142'() {
    const s = new S('R7c-142', [{ command: ['Aerid Konstrari'], battlefield: ['Arcane Signet', ...n(6, 'Forest')] }, { battlefield: ['Lab Dragon'] }, {}], { turn: 9 });
    const dr = bf(s, 'Lab Dragon', 1), ak = byHandCmd(s); resAll(s, 'before the play: the enters trigger makes the first Heartwood'); longThere(s, ak); for (const i of mineAll(s)) if (s.t.cards[i].isToken) longThere(s, i); all(s); att(s, [ak]); blk(s, [[dr, ak]]); use(s, ak, other, 0, n(6, 'Forest')); lands(s); res(s, 'Aerid ability resolved'); all(s); dmg(s, [ZONE]); zones(s, 'graveyard'); zone(s, 'command'); s.show('trigger'); if (s.snap.stack.items.length) res(s, 'death trigger resolved', [ZONE]); zone(s, 'command'); all(s);
  },
  'R7c-146'() {
    const s = new S('R7c-146', [{ battlefield: ['Pathbreaker Ibex', 'Lab Dragon', 'Forest'], hand: ["Legolas's Quick Reflexes"] }, { battlefield: ['Rampaging Baloths', ...n(2, 'Swamp'), 'Mountain'], hand: ['Lab Bolt', 'Lab Kill'] }], { turn: 8 });
    const ib = bf(s, 'Pathbreaker Ibex'), ld = bf(s, 'Lab Dragon'), rb = bf(s, 'Rampaging Baloths', 1); next(s, 'beginning_of_combat'); cast(s, "Legolas's Quick Reflexes", 0, ['Forest'], [[/target/i, these(s, ib), 0]]); s.show('Reflexes cast'); attempt(s, 'Lab Bolt in response', () => cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, these(s, ib), 1]])); res(s, 'Reflexes resolved'); ch(s, ib); order(s, /damage/i, /trample/i); att(s, [ib, ld], 1, [[/target/i, these(s, rb), 0]]); s.show('triggers');
    attempt(s, 'Lab Kill on Ibex', () => cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, ib), 1]])); res(s, 'top trigger resolved'); ch(s, ib); ch(s, ld); res(s, 'next trigger resolved'); zones(s, 'graveyard'); ch(s, rb); blk(s); dmg(s);
  },
  'R7c-150'() {
    const s = new S('R7c-150', [{ battlefield: ['Scourge of Valkas', ...n(3, 'Mountain'), ...n(2, 'Forest'), ...n(2, 'Island')], hand: ['Thrakkus the Butcher', 'Counterspell'] }, { battlefield: [...n(2, 'Island'), ...n(2, 'Swamp')], hand: ['Counterspell', 'Lab Kill'] }], { turn: 8 });
    const sv = bf(s, 'Scourge of Valkas'), tb = inz(s, 'Thrakkus the Butcher', 'hand'), mine = inz(s, 'Counterspell', 'hand'), his = inz(s, 'Counterspell', 'hand', 1); cast(s, tb, 0, [...n(3, 'Mountain'), ...n(2, 'Forest')]); s.show('Thrakkus cast'); cast(s, his, 1, n(2, 'Island'), [[/target/i, 'Thrakkus the Butcher', 1]]); s.show("Opp's Counterspell"); cast(s, mine, 0, n(2, 'Island'), [[/target/i, pick(s, /Counterspell/), 0]]); s.show('Your Counterspell'); res(s, 'Your Counterspell resolved'); zones(s, 'graveyard'); s.show('stack'); res(s, 'Thrakkus resolved', [[/target/i, ['p1'], 0]]); s.show('Scourge trigger');
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, sv), 1]]); res(s, 'Kill resolved'); zones(s, 'graveyard'); res(s, 'Scourge trigger resolved'); lives(s); next(s, 'beginning_of_combat'); tryAtt(s, 'Thrakkus attacks', [[tb, 1]]);
  },
  'R7c-154'() {
    const s = new S('R7c-154', [{ battlefield: ['Lab Bear', ...n(4, 'Plains')], hand: ['Reidane, God of the Worthy // Valkmira, Protector\'s Shield'] }, { battlefield: ['Mountain', 'Island', 'Plains'], hand: ['Lightning Bolt', 'Path to Exile'] }], { turn: 8 });
    const rv = s.t.players[0].zones.hand[0], be = bf(s, 'Lab Bear'), pe = inz(s, 'Path to Exile', 'hand', 1), lb = inz(s, 'Lightning Bolt', 'hand', 1); costs(s, rv); costs(s, rv, 0, { face: 1 }); cast(s, rv, 0, n(4, 'Plains'), [], { face: 1 }); lands(s); res(s, 'Valkmira resolved'); ch(s, rv); goto_(s, 9, 'main1'); costs(s, lb, 1); cast(s, lb, 1, ['Mountain'], [[/target/i, ['p0'], 1]]); s.show('Bolt cast'); res(s, 'Valkmira trigger resolved', [[/pay/i, payWith(s, 0, ['Island']), 1]]); lands(s, 1); if (s.snap.stack.items.length) res(s, 'Bolt resolved'); lives(s);
    cast(s, pe, 1, ['Plains'], [[/target/i, these(s, be), 1]]); s.show('Path cast'); lands(s, 1); res(s, 'Valkmira trigger resolved', [[/pay/i, false, 1]]); s.show('stack'); if (s.snap.stack.items.length) res(s, 'Path resolved', []); ch(s, be); zones(s, 'graveyard'); lands(s);
  },
  'R7c-158'() {
    const s = new S('R7c-158', [{ battlefield: ['Rampaging Baloths', 'Lab Ox', ...n(6, 'Forest')], hand: ['Return of the Wildspeaker', "Tamiyo's Safekeeping"] }, { battlefield: n(3, 'Forest'), hand: ['Beast Within'] }], { turn: 8 });
    const rb = bf(s, 'Rampaging Baloths'), rw = inz(s, 'Return of the Wildspeaker', 'hand'); cast(s, rw, 0, n(5, 'Forest'), [[/choose/i, md(s, /draw/i), 0]]); s.show('Wildspeaker cast'); cast(s, 'Beast Within', 1, n(3, 'Forest'), [[/target/i, these(s, rb), 1]]); s.show('Beast Within cast'); cast(s, "Tamiyo's Safekeeping", 0, ['Forest'], [[/target/i, these(s, rb), 0]]); s.show('Safekeeping cast'); each(s, 'resolved', [], () => { lives(s); ch(s, rb); cntHands(s); zones(s, 'graveyard'); }); s.note(`Beast tokens: Opp ${perms(s, 'Beast', 1).length}, You ${perms(s, 'Beast').length}`); goto_(s, 9, 'upkeep'); ch(s, rb);
  },
  'R7c-162'() {
    const s = new S('R7c-162', [{ battlefield: ['Toph, the First Metalbender', 'Black Panther, Wakandan King', 'Liquimetal Torque', ...n(2, 'Forest'), 'Plains', 'Mountain'], hand: ['Llanowar Elves'] }, { battlefield: n(2, 'Island'), hand: ['Lab Bounce'] }], { turn: 8 });
    const bp = bf(s, 'Black Panther, Wakandan King'), lt = bf(s, 'Liquimetal Torque'), le = inz(s, 'Llanowar Elves', 'hand'); abs(s, lt); use(s, lt, other, 0, [], [[/target/i, these(s, bp), 0]]); res(s, 'Torque ability resolved'); ch(s, bp); cast(s, le, 0, ['Forest']); res(s, 'Elves resolved', [[/target/i, these(s, bp), 0]]); s.show('Black Panther trigger'); res(s, 'Black Panther trigger resolved'); ch(s, bp); use(s, bp, other, 0, ['Forest', 'Plains', 'Mountain'], [[/target/i, tgts(s, bp, le), 0, true]]); s.show('Mine Vibranium activated'); lands(s);
    cast(s, 'Lab Bounce', 1, n(2, 'Island'), [[/target/i, these(s, le), 1]]); res(s, 'Bounce resolved'); zone(s, 'hand'); res(s, 'Mine Vibranium resolved', [[/is it true/i, (q) => { s.note('runner: the engine asks the player whether something was moved; answered No, since no counter has been moved at the table'); return false; }, 0]]); ch(s, bp); lives(s); cntHands(s);
  },
  'R7c-166'() {
    const s = new S('R7c-166', [{ battlefield: ['Fynn, the Fangbearer', "Innkeeper's Talent", ...n(7, 'Forest')], hand: ['Biosynthic Burst'] }, { battlefield: ['Mountain', 'Plains'], hand: ['Lightning Bolt', 'Path to Exile'] }], { turn: 8 });
    const it = bf(s, "Innkeeper's Talent"), fy = bf(s, 'Fynn, the Fangbearer'), F = perms(s, 'Forest').slice(2), lv = (k) => list(s, it).map((a, i) => [a, i]).filter(([a]) => other(a))[k]?.[1] ?? 0; say(s, 'the Talent is raised to level 3 on Your turn before with five extra Forests; then they leave the table'); use(s, it, lv(0), 0, [F[0]]); res(s, 'level 2'); use(s, it, lv(1), 0, F.slice(1)); res(s, 'level 3'); s.setup({ type: 'move', seat: 0, iids: F, to: 'exile' }); fromEnd(s, 9, 1, 'main1'); tapd(s, fy); ch(s, fy); lands(s);
    cast(s, 'Lightning Bolt', 1, ['Mountain'], [[/target/i, these(s, fy), 1]]); s.show('Bolt cast'); cast(s, 'Biosynthic Burst', 0, n(2, 'Forest'), [[/target/i, these(s, fy), 0]]); s.show('Burst cast'); res(s, 'Burst resolved'); ch(s, fy); res(s, 'Bolt resolved'); ch(s, fy); cast(s, 'Path to Exile', 1, ['Plains'], [[/target/i, these(s, fy), 1]]); s.show('Path cast'); res(s, 'ward trigger resolved', [[/pay/i, false, 1]]); s.show('stack'); if (s.snap.stack.items.length) res(s, 'Path resolved'); ch(s, fy); zones(s, 'graveyard'); lands(s);
  },
  'R7c-170'() {
    const s = new S('R7c-170', [{ command: ['Skullbriar, the Walking Grave'], battlefield: [...n(3, 'Forest'), ...n(2, 'Swamp')], hand: ['Gift of the Viper'] }, { command: ['Kaalia of the Vast'], battlefield: ['Lab Ox'], hand: ['Deadly Rollick'] }], { turn: 8 });
    const sk = cmd(s), ox = bf(s, 'Lab Ox', 1), dr = inz(s, 'Deadly Rollick', 'hand', 1), ctr = () => s.note(`counters on ${s.name(sk)} (in ${s.zoneOf(sk)}): ${JSON.stringify(s.t.cards[sk].counters)}`); cmd(s, 1); att(s, [sk]); blk(s, [[ox, sk]]); cast(s, 'Gift of the Viper', 0, ['Forest'], [[/target/i, these(s, sk), 0]]); res(s, 'Gift resolved'); ch(s, sk); combat(s); prio(s, 1); costs(s, dr, 1); cast(s, dr, 1, [], [[/target/i, these(s, sk), 1]], { alt: 'other' }); s.show('Rollick cast'); res(s, 'Rollick resolved', [ZONE]); zone(s, 'exile'); zone(s, 'command'); ctr();
    dmg(s); ch(s, ox); next(s, 'main2'); ctr(); costs(s, sk); cast(s, sk, 0, [...n(2, 'Forest'), ...n(2, 'Swamp')], [], {}, 'command'); lands(s); res(s, 'Skullbriar resolved'); ch(s, sk);
  },
  'R7c-174'() {
    const s = new S('R7c-174', [{ battlefield: ['The Ozolith', 'Lab Ox', 'Lab Bear', ...n(2, 'Swamp')], graveyard: ['Daring Fiendbonder'] }, { battlefield: ['Lab Dragon', ...n(3, 'Forest'), ...n(2, 'Plains')], hand: ['Lab Exile', 'Beast Within'] }], { turn: 8 });
    const oz = bf(s, 'The Ozolith'), ox = bf(s, 'Lab Ox'), be = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1), fb = inz(s, 'Daring Fiendbonder', 'graveyard'); abs(s, fb); use(s, fb, other, 0, n(2, 'Swamp'), [[/target/i, these(s, ox), 0]], { zone: 'graveyard' }); s.show('Fiendbonder activated'); zone(s, 'exile'); zone(s, 'graveyard'); res(s, 'Fiendbonder ability resolved'); ch(s, ox); cast(s, 'Lab Exile', 1, n(2, 'Plains'), [[/target/i, these(s, ox), 1]]); res(s, 'Exile resolved'); zone(s, 'exile'); s.show('Ozolith trigger'); res(s, 'Ozolith trigger resolved'); ch(s, oz);
    cast(s, 'Beast Within', 1, n(3, 'Forest'), [[/target/i, these(s, oz), 1]]); res(s, 'Beast Within resolved'); ch(s, oz); many(s, 'Beast'); next(s, 'beginning_of_combat', [[/target/i, these(s, be), 0]]); s.show('Ozolith combat trigger'); res(s, 'Ozolith trigger resolved', [[/move/i, true, 0]]); ch(s, be); ch(s, oz); att(s, [be]); blk(s, [[dr, be]]); dmg(s); ch(s, be); ch(s, dr);
  },
  'R7c-178'() {
    const s = new S('R7c-178', [{ battlefield: ['Depthshaker Titan', 'Sol Ring', ...n(3, 'Forest')], hand: ['Dr. Leonard "Bones" McCoy', 'Regrowth'] }, { battlefield: n(4, 'Swamp'), hand: ['Lab Wrath'] }], { turn: 8 });
    const dt = bf(s, 'Depthshaker Titan'), sr = bf(s, 'Sol Ring'), mc = inz(s, 'Dr. Leonard "Bones" McCoy', 'hand'); fromEnd(s, 9, 1, 'main1'); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); s.show('Wrath cast'); cast(s, mc, 0, n(3, 'Forest')); s.show('McCoy cast'); res(s, 'McCoy resolved', [[/target/i, these(s, dt), 0], [/choose/i, md(s, /dies/i), 0]]); s.show('McCoy trigger'); res(s, 'McCoy trigger resolved'); res(s, 'Wrath resolved'); zone(s, 'graveyard'); s.show('stack'); next(s, 'end'); s.show('end step');
    res(s, 'delayed trigger resolved', [[/target/i, these(s, sr), 0]]); ch(s, dt); s.show('Titan trigger'); res(s, 'Titan trigger resolved'); ch(s, sr); ch(s, dt); goto_(s, 10, 'main1'); ch(s, sr); lands(s); cast(s, 'Regrowth', 0, n(2, 'Forest'), [[/target/i, these(s, mc), 0]]); res(s, 'Regrowth resolved'); zone(s, 'hand'); att(s, [dt, sr]); s.show('triggers'); each(s, 'resolved', [], () => { ch(s, dt); ch(s, sr); }); blk(s); dmg(s); next(s, 'end'); s.show('end step'); each(s, 'resolved'); all(s); zone(s, 'graveyard');
  },
  'R7c-182'() {
    const s = new S('R7c-182', [{ command: ['Captain Kirk, Boldly Going'], battlefield: ['Chief Montgomery Scott', 'Lab Ox', 'Forest', 'Island', 'Plains', 'Command Tower', 'Temple Garden', 'Hallowed Fountain'], hand: ['S.S. Botany Bay'], graveyard: ['Rampaging Baloths'] }, { graveyard: ['Lab Bear', 'Forest'] }], { turn: 8 });
    const sc = bf(s, 'Chief Montgomery Scott'), ox = bf(s, 'Lab Ox'), bb = inz(s, 'S.S. Botany Bay', 'hand'), rb = inz(s, 'Rampaging Baloths', 'graveyard'), lb = inz(s, 'Lab Bear', 'graveyard', 1); use(s, sc, other, 0, ['Forest', 'Island', 'Plains', 'Command Tower', 'Temple Garden', 'Hallowed Fountain']); lands(s); res(s, 'Scott ability resolved', [[/put|battlefield|hand/i, these(s, bb), 0, true]]); ch(s, bb); abs(s, bb); use(s, bb, says(/exile/i), 0, []); s.show('Botany Bay tapped'); res(s, 'exile ability resolved', [[/exile/i, these(s, lb), 1], [/exile/i, these(s, rb), 0, true]]); zones(s, 'exile'); zones(s, 'graveyard');
    use(s, bb, kw('station'), 0, [], [[/station|tap/i, these(s, ox), 0]]); s.show('station'); ch(s, ox); res(s, 'station resolved'); ch(s, bb); goto_(s, 10, 'beginning_of_combat'); ch(s, bb); att(s, [bb]); blk(s); dmg(s); s.show('trigger'); res(s, 'Botany Bay trigger resolved'); all(s); zones(s, 'exile');
  },
  'R7c-186'() {
    const s = new S('R7c-186', [{ battlefield: ['Toph, Hardheaded Teacher', 'Akki Ember-Keeper', 'Lazotep Quarry', ...n(5, 'Forest'), ...n(2, 'Mountain')], hand: ['Rampant Growth'], graveyard: ['Wood Elves'] }, {}], { turn: 8 });
    const lq = bf(s, 'Lazotep Quarry'), we = inz(s, 'Wood Elves', 'graveyard'); cast(s, 'Rampant Growth', 0, ['Forest', 'Mountain'], [[/target/i, these(s, lq), 0]]); s.show('Growth cast'); res(s, 'Toph trigger resolved'); ch(s, lq); res(s, 'Growth resolved', [[/search/i, 'Forest', 0]]); lands(s); abs(s, lq); use(s, lq, says(/Desert/), 0, [...n(4, 'Forest'), 'Mountain'], [[/target/i, these(s, we), 0], [/sacrifice/i, these(s, lq), 0], [/X/, (q) => (q.kind === 'number' ? 3 : 0), 0]], { x: 3 }); s.show('Quarry activated'); lands(s); zone(s, 'graveyard');
    for (let k = 0; k < 6 && s.snap.stack.items.length > 1; k++) { res(s, 'top trigger resolved'); ch(s, lq); } many(s, 'Spirit'); ch(s, lq); res(s, 'Quarry ability resolved'); zone(s, 'exile'); all(s); many(s, 'Wood Elves'); s.show("the token's trigger"); res(s, "the token's trigger resolved", [[/search/i, 'Forest', 0]]); lands(s);
  },
  'R7c-190'() {
    const s = new S('R7c-190', [{ battlefield: ['The Soul Stone', 'Chandra, Acolyte of Flame', ...n(7, 'Swamp')], graveyard: ['Purphoros, God of the Forge'] }, {}], { turn: 8 });
    const ss = bf(s, 'The Soul Stone'), ca = bf(s, 'Chandra, Acolyte of Flame'), pu = inz(s, 'Purphoros, God of the Forge', 'graveyard'); counters(s, ca, 'loyalty', 4 - (s.t.cards[ca].counters.loyalty ?? 0)); ch(s, ca); abs(s, ca); use(s, ca, says(/create_token|Elemental/), 0, []); res(s, 'Chandra ability resolved'); many(s, 'Elemental'); const [e1] = perms(s, 'Elemental'); abs(s, ss); use(s, ss, other, 0, n(7, 'Swamp'), [[/exile/i, these(s, e1), 0]]); s.show('harness activated'); many(s, 'Elemental'); res(s, 'harness resolved'); ch(s, ss); next(s, 'end'); s.show('end step'); each(s, 'resolved'); many(s, 'Elemental'); ch(s, ca);
    goto_(s, 10, 'upkeep', [[/target/i, these(s, pu), 0]]); s.show('Soul Stone trigger'); if (s.snap.stack.items.length) res(s, 'Soul Stone trigger resolved'); ch(s, pu); ch(s, ss); next(s, 'main1'); use(s, ca, says(/create_token|Elemental/), 0, []); res(s, 'Chandra ability resolved'); s.show('Purphoros triggers'); each(s, 'resolved', [], () => lives(s)); ch(s, ca); ch(s, pu);
  },
  'R7c-194'() {
    const s = new S('R7c-194', [{ command: ['Kaalia of the Vast'], hand: ['Rune-Scarred Demon'], library: ['Lab Relic', 'Lab Wrath'] }, { battlefield: ['Lab Ox'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 9 });
    const ka = cmd(s), rd = inz(s, 'Rune-Scarred Demon', 'hand'), lw = inz(s, 'Lab Wrath', 'library'), ox = bf(s, 'Lab Ox', 1); att(s, [[ka, 1]]); s.show('trigger'); cast(s, 'Lab Kill', 2, n(2, 'Swamp'), [[/target/i, these(s, ka), 2]]); res(s, 'Kill resolved', [ZONE]); zone(s, 'command'); s.show('stack'); res(s, 'Kaalia trigger resolved', [[/put|hand/i, these(s, rd), 0, true]]); ch(s, rd); combat(s); s.show('Demon trigger'); res(s, 'Demon trigger resolved', [[/search/i, these(s, lw), 0]]); zone(s, 'hand'); seenBy(s, lw, 1); tryBlk(s, 'Lab Ox blocks the Demon', [[ox, rd]]); blk(s); dmg(s); people(s);
  },
  'R7c-198'() {
    const s = new S('R7c-198', [{ battlefield: ['Etali, Primal Storm', 'Scourge of the Throne'], library: ['Overlord of the Boilerbilges', 'Mountain'] }, { library: ['Lightning Greaves', 'Island'] }, { library: ['Island', 'Forest'] }], { turn: 9 });
    s.setup({ type: 'life', seat: 2, delta: 38 - s.t.players[2].life }); lives(s); const et = bf(s, 'Etali, Primal Storm'), st = bf(s, 'Scourge of the Throne'), ov = s.t.players[0].zones.library[0], lg = s.t.players[1].zones.library[0], C = [[/target/i, ['p1'], 0, true], [/cast/i, (q) => { s.note(`runner: ${q.kind}: ${q.text}`); return these(s, ...[ov, lg].filter((i) => s.zoneOf(i) === 'exile' || (q.among ?? []).includes(i)))(q); }, 0, true]];
    order(s, /exile/i, /counter/i, /untap/i); att(s, [[st, 1], [et, 2]]); s.show('triggers'); res(s, 'untap trigger resolved'); ch(s, st); ch(s, et); res(s, 'dethrone resolved'); ch(s, st); res(s, 'Etali trigger resolved', C); zones(s, 'exile'); s.show('spells cast'); for (let k = 0; k < 8 && s.snap.stack.items.length; k++) { res(s, `resolved (${k + 1})`, C.slice(0, 1)); lives(s); } all(s); blk(s); dmg(s); next(s, 'beginning_of_combat'); ch(s, et); ch(s, st);
    tryAtt(s, 'Overlord attacks too', [[et, 1], [st, 1], [ov, 1]]); att(s, [et, st]); s.show('triggers'); each(s, 'resolved', [[/cast/i, (q) => { s.note(`runner: ${q.kind}: ${q.text}`); return q.kind === 'may' ? false : []; }, 0, true]], () => { ch(s, et); ch(s, st); }); zones(s, 'exile'); blk(s); dmg(s); s.show('stack'); next(s, 'main2');
  },
  'R7c-202'() {
    const s = new S('R7c-202', [{ command: ['Fynn, the Fangbearer'], battlefield: ['Toski, Bearer of Secrets', ...n(4, 'Forest')], hand: ["Hunter's Talent"] }, { battlefield: ['Lab Elf'] }, { battlefield: ['Lab Ox'] }], { turn: 9 });
    const fy = cmd(s), to = bf(s, 'Toski, Bearer of Secrets'), ht = inz(s, "Hunter's Talent", 'hand'), el = bf(s, 'Lab Elf', 1), ox = bf(s, 'Lab Ox', 2); cast(s, ht, 0, n(2, 'Forest')); res(s, 'Talent resolved', [[/target/i, tgts(s, to, el), 0, true]]); s.show('Talent trigger'); res(s, 'Talent trigger resolved'); zones(s, 'graveyard'); cntHands(s); s.show('stack'); use(s, ht, other, 0, n(2, 'Forest')); lands(s); res(s, 'level 2'); ch(s, ht); next(s, 'beginning_of_combat'); tryAtt(s, 'Fynn attacks alone', [[fy, 2]]);
    att(s, [[to, 1], [fy, 2]], 1, [[/target/i, these(s, fy), 0]]); s.show('trigger'); res(s, 'Talent trigger resolved'); ch(s, fy); blk(s, [[ox, fy]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Ox': 1 }), 0], ZONE]); s.show('triggers'); each(s, 'resolved', [ZONE], () => { cntHands(s); people(s); }); zones(s, 'graveyard'); zone(s, 'command');
  },
  'R7c-206'() {
    const s = new S('R7c-206', [{ battlefield: ['Island', ...n(2, 'Swamp')], hand: ['Satoru, the Infiltrator', 'Reanimate', 'Omarthis, Ghostfire Initiate'] }, { graveyard: ['Elvish Mystic'] }], { turn: 8 });
    const sa = inz(s, 'Satoru, the Infiltrator', 'hand'), om = inz(s, 'Omarthis, Ghostfire Initiate', 'hand'), em = inz(s, 'Elvish Mystic', 'graveyard', 1); cast(s, sa, 0, ['Island', 'Swamp']); res(s, 'Satoru resolved'); s.show('stack'); cntHands(s); cast(s, 'Reanimate', 0, ['Swamp'], [[/target/i, these(s, em), 0]]); res(s, 'Reanimate resolved'); ch(s, em); lives(s); s.show('trigger'); each(s, 'resolved', [], () => cntHands(s)); costs(s, om, 0, { x: 0 }); cast(s, om, 0, [], [], { x: 0 }); s.show('Omarthis cast'); res(s, 'Omarthis resolved'); s.show('triggers'); zone(s, 'graveyard'); W(s, [[/is it true/i, (q) => { s.note('runner: the engine asks the player whether no mana was spent on it; answered Yes, since X is 0 and nothing was tapped'); return true; }, 0]], () => each(s, 'resolved', [], () => cntHands(s))); all(s);
  },
  'R7c-210'() {
    const s = new S('R7c-210', [{ battlefield: ['Vega, the Watcher', 'Lab Bear', 'Lab Bear', 'Plains'], hand: ['Windbrisk Heights'], library: ['Sol Ring', 'Lab Rite', 'Plains', 'Plains', 'Island', 'Lab Relic'] }, {}, {}, { battlefield: ['Lab Ox'] }], { turn: 9 });
    const ve = bf(s, 'Vega, the Watcher'), [b1, b2] = perms(s, 'Lab Bear'), wh = inz(s, 'Windbrisk Heights', 'hand'), sr = s.t.players[0].zones.library[0], ox = bf(s, 'Lab Ox', 3); landNow(s, wh); ch(s, wh); s.show('hideaway'); res(s, 'hideaway resolved', [[/hideaway/i, these(s, sr), 0]]); zone(s, 'exile'); lib(s); goto_(s, 13, 'main1'); zone(s, 'hand'); att(s, [[ve, 1], [b1, 2], [b2, 3]]); blk(s, [[ox, b2]]); dmg(s); zones(s, 'graveyard'); next(s, 'main2'); use(s, wh, other, 0, ['Plains']); s.show('Heights activated'); lands(s);
    res(s, 'Heights ability resolved', [[/play|cast/i, these(s, sr), 0, true]]); s.show('Sol Ring cast'); cntHands(s); each(s, 'resolved', [], () => { zone(s, 'hand'); ch(s, sr); }); use(s, sr, mana, 0, []); float(s);
  },
  'R7c-214'() {
    const s = new S('R7c-214', [{ battlefield: ['Nylea, Keen-Eyed', 'Sisay, Weatherlight Captain', ...n(6, 'Forest'), ...n(3, 'Mountain')], library: ['Sol Ring', 'Anzrag, the Quake-Mole', 'Forest'] }, {}], { turn: 8 });
    const ny = bf(s, 'Nylea, Keen-Eyed'), si = bf(s, 'Sisay, Weatherlight Captain'), aq = inz(s, 'Anzrag, the Quake-Mole', 'library'), P = [...n(2, 'Forest'), 'Mountain'], N = (t) => { use(s, ny, other, 0, P); res(s, t, [[/graveyard|top/i, (q) => { s.note(`runner: ${q.kind}: ${q.text}`); if (q.kind === 'may') return !/keep|leave|back on top/i.test(q.text); if (q.options) return Math.max(0, q.options.findIndex((o) => /graveyard/i.test(o))); return sendDown(q); }, 0]]); zone(s, 'graveyard'); zone(s, 'hand'); lib(s, 0, 3); }; ch(s, ny); ch(s, si); N('first activation resolved'); N('second activation resolved');
    costs(s, aq); cast(s, aq, 0, P); lands(s); ch(s, si); res(s, 'Anzrag resolved'); ch(s, aq); ch(s, si); ch(s, ny);
  },
  'R7c-218'() {
    const s = new S('R7c-218', [{ battlefield: ['Eirdu, Carrier of Dawn', 'Anzrag, the Quake-Mole', 'Oketra the True', 'Lab Bear', 'Swamp'] }, { battlefield: ['Lab Dragon', 'Lab Ox'] }, {}, {}], { turn: 9 });
    const ei = bf(s, 'Eirdu, Carrier of Dawn'), aq = bf(s, 'Anzrag, the Quake-Mole'), ok = bf(s, 'Oketra the True'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); fromEnd(s, 9, 0, 'main1'); s.show('Eirdu trigger'); res(s, 'Eirdu trigger resolved', [[/pay/i, payWith(s, 0, ['Swamp']), 0]]); lands(s); ch(s, ei); att(s, [aq]); blk(s, [[dr, aq], [ox, aq]]); s.show('trigger'); res(s, 'Anzrag trigger resolved'); all(s); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Dragon': 5, 'Lab Ox': 3 }), 0]]); zones(s, 'graveyard'); s.show('persist trigger'); res(s, 'persist trigger resolved'); ch(s, aq);
    next(s, 'beginning_of_combat'); tryAtt(s, 'Anzrag attacks', [[aq, 1]]); att(s, [[ei, 1], [ok, 2]]); blk(s); dmg(s); dmg(s); s.show('stack'); all(s);
  },
});
