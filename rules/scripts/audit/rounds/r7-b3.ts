// @ts-nocheck
/** Audit round 7, chunk b3: transcripts of the described plays. `npx tsx <this file> R7a-001 …` plays some, without ids all. */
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
const opt = (s, re) => (q) => { if (!q.options) return q.kind === 'may' || q.kind === 'pay' ? true : 0; s.note(`runner: offered: ${q.options.join(' | ')}`); return Math.max(0, q.options.findIndex((o) => re.test(o))); };
const ZONE = [/command zone/i, true, undefined, true];
/** The card whose name begins so, wherever this seat has it (two-faced cards carry both names). */
const like = (s, name, z = 'battlefield', seat = 0) => s.t.players[seat].zones[z].find((i) => s.name(i).startsWith(name));
/** While a question is open: an answer that may be refused. If the engine takes it, the table is put back to the open question. */
const tryAns = (s, words, answer) => { const was = s.t, seat = s.snap.pending.seat; s.note(`runner: a try: ${words}`); const ok = s.act({ kind: 'answer', seat, answer }, `answers: ${words}`); s.note(`runner: the engine ${ok ? 'took it' : 'did not take it'}`); if (ok) { s.show('after the try'); s.t = was; s.lastStack = ''; s.note('runner: the table is put back to the question'); } };
play({
  'R7b-003'() {
    const s = new S('R7b-003', [{ battlefield: ['Goreclaw, Terror of Qal Sisma', 'Lab Ox', 'Lab Elf', ...n(6, 'Forest')], hand: ['Craterhoof Behemoth'] }, { battlefield: ['Lab Bear'] }], { turn: 8 });
    const cr = inz(s, 'Craterhoof Behemoth', 'hand'), be = bf(s, 'Lab Bear', 1); costs(s, cr); cast(s, cr, 0, n(6, 'Forest')); lands(s); res(s, 'Craterhoof resolved'); res(s, 'its trigger resolved'); all(s);
    att(s, ['Goreclaw, Terror of Qal Sisma', 'Lab Ox', 'Lab Elf', cr]); res(s, 'Goreclaw trigger resolved'); all(s); blk(s, [[be, cr]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Bear': 2 }), 0]]); zones(s, 'graveyard');
  },
  'R7b-007'() {
    const s = new S('R7b-007', [{ battlefield: ['Icetill Explorer', ...n(5, 'Forest')], hand: ['Earthbender Ascension', 'Lightning Bolt', 'Forest'], graveyard: ['Plains', 'Mountain'], library: ['Lab Relic', 'Lab Rite', 'Lab Shrine', 'Lab Bear', 'Plains'] }, { battlefield: ['Esper Sentinel'] }, {}], { turn: 9 });
    const F = perms(s, 'Forest'), gp = inz(s, 'Plains', 'graveyard'), gm = inz(s, 'Mountain', 'graveyard'), hf = inz(s, 'Forest', 'hand'); costs(s, inz(s, 'Earthbender Ascension', 'hand')); cntHands(s);
    cast(s, 'Earthbender Ascension', 0, F.slice(0, 3)); s.show('Ascension cast'); res(s, 'Sentinel trigger resolved', [[/pay/i, payWith(s, 1, [F[3]]), 0]]); lands(s); cntHands(s); res(s, 'Ascension resolved', [[/target/i, F[4], 0]]); const as = bf(s, 'Earthbender Ascension');
    res(s, 'enters trigger resolved', [[/search/i, 'Plains', 0]]); ch(s, F[4]); lands(s); each(s, 'landfall resolved'); ch(s, as); zone(s, 'graveyard');
    play_(s, gp, 'plays the Plains from the graveyard'); s.show('triggers'); each(s, 'landfall resolved'); ch(s, as); zone(s, 'graveyard'); play_(s, gm, 'plays the Mountain from the graveyard'); s.show('triggers'); each(s, 'landfall resolved'); ch(s, as); zone(s, 'graveyard'); all(s);
    attempt(s, 'the Forest from the hand', () => play_(s, hf, 'plays the Forest from the hand')); cast(s, 'Lightning Bolt', 0, [gm], [[/target/i, 'p2', 0]]); s.show('Bolt cast'); res(s, 'top of the stack resolved'); if (s.snap.stack.items.length) resAll(s); lives(s); cntHands(s);
  },
  'R7b-011'() {
    const s = new S('R7b-011', [{ battlefield: n(4, 'Mountain'), hand: ['Overlord of the Boilerbilges'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const ov = inz(s, 'Overlord of the Boilerbilges', 'hand'); costs(s, ov); costs(s, ov, 0, { alt: 'impending' }); cast(s, ov, 0, n(4, 'Mountain'), [], { alt: 'impending' }); lands(s); s.show('Overlord cast'); res(s, 'Overlord resolved', [[/target/i, 'p1', 0]]); ch(s, ov); res(s, 'enters trigger resolved'); lives(s);
    attempt(s, 'Lab Kill on Overlord', () => cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, ov, 1]])); next(s, 'end'); s.show('end step, turn A'); res(s, 'its trigger resolved'); ch(s, ov);
    for (const [k, w] of [[10, 'B'], [12, 'C'], [14, 'D']]) { goto_(s, k - 1, 'end'); s.show(`Opp's end step before turn ${w}`); ch(s, ov); goto_(s, k, 'main1'); ch(s, ov); next(s, 'end'); s.show(`end step, turn ${w}`); res(s, 'trigger resolved'); ch(s, ov); }
    goto_(s, 16, 'main1'); att(s, [ov], 1, [[/target/i, 'p1', 0]]); res(s, 'attack trigger resolved'); lives(s); blk(s); dmg(s); ch(s, ov);
  },
  'R7b-015'() {
    const s = new S('R7b-015', [{ battlefield: ['Lab Dragon', 'Lab Ox', 'Lab Bear', 'Forest'], hand: ['Mosswort Bridge'], library: ["Lifestream's Blessing", 'Forest', 'Forest', 'Lab Elf'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}], { turn: 9 });
    const dr = bf(s, 'Lab Dragon'), br = bridge(s, "Lifestream's Blessing"); zone(s, 'exile'); cntHands(s); use(s, br, other, 0, ['Forest']); lands(s); s.show('Bridge activated'); res(s, 'Bridge ability resolved', [[/play|cast/i, true, 0, true]]); who(s); lands(s); zone(s, 'exile');
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, dr, 1]]); s.show('Kill cast'); res(s, 'Kill resolved'); zone(s, 'graveyard'); res(s, 'Blessing resolved'); lives(s); cntHands(s); zone(s, 'hand'); zone(s, 'graveyard'); zone(s, 'exile');
  },
  'R7b-019'() {
    const s = new S('R7b-019', [{ battlefield: [...n(5, 'Forest'), ...n(5, 'Island')], hand: ['Apex Devastator'], library: ['Forest', 'Throes of Chaos', 'Island', 'Shardless Agent', 'Lightning Bolt', 'Rashmi, Eternities Crafter', 'Tatyova, Benthic Druid', ...n(10, 'Mountain')] }, {}], { turn: 8 });
    trimLib(s, 0, 17); cast(s, 'Apex Devastator', 0, [...n(5, 'Forest'), ...n(5, 'Island')]); lands(s); s.show('Devastator cast'); const yes = [[/cast|cascade/i, castIt, 0, true]];
    res(s, 'first cascade resolved', yes); lib(s, 0, 20); res(s, "Throes's cascade resolved", yes); lib(s, 0, 20); res(s, "the Agent's cascade resolved", [[/target/i, 'p1', 0], ...yes]); lib(s, 0, 20); res(s, 'next resolved (Bolt)'); lives(s); res(s, 'next resolved (Agent)'); res(s, 'next resolved (Throes)');
    res(s, 'second cascade resolved', yes); s.show('stack'); res(s, 'Rashmi resolved'); res(s, 'third cascade resolved', yes); s.show('stack'); res(s, 'Tatyova resolved'); lib(s, 0, 20); res(s, 'fourth cascade resolved', []); lib(s, 0, 20); zone(s, 'exile'); res(s, 'Devastator resolved'); all(s); zone(s, 'graveyard'); lives(s); who(s);
  },
  'R7b-023'() {
    const s = new S('R7b-023', [{ battlefield: n(3, 'Plains'), hand: ['Call the Coppercoats'] }, { battlefield: ['Corpse Knight', 'Lab Ox', ...n(2, 'Swamp')], graveyard: ['Gravecrawler'], hand: ['Corrupted Conviction'] }], { turn: 8 });
    const gc = inz(s, 'Gravecrawler', 'graveyard', 1); fromEnd(s, 9, 1, 'main1'); offered(s, gc, 1); costs(s, gc, 1); cast(s, gc, 1, ['Swamp'], [], {}, 'graveyard'); res(s, 'Gravecrawler resolved'); res(s, 'Corpse Knight trigger resolved'); lives(s); next(s, 'end'); prio(s, 0); who(s);
    costs(s, inz(s, 'Call the Coppercoats', 'hand')); cast(s, 'Call the Coppercoats', 0, n(3, 'Plains'), [[/target/i, ['p1'], 0]]); lands(s); s.show('Coppercoats cast'); cntHands(s); cast(s, 'Corrupted Conviction', 1, ['Swamp'], [[/sacrifice/i, [gc], 1]]); s.show('Conviction cast'); zone(s, 'graveyard', 1); res(s, 'Conviction resolved'); cntHands(s);
    res(s, 'Coppercoats resolved'); many(s, 'Human Soldier'); who(s); offered(s, gc, 1); attempt(s, 'Gravecrawler again in the end step (its cost taken as paid by hand)', () => cast(s, gc, 1, 'self', [], {}, 'graveyard'));
  },
  'R7b-027'() {
    const s = new S('R7b-027', [{ battlefield: n(7, 'Mountain'), hand: ['Etali, Primal Conqueror'], library: ['Forest', 'Flare of Cultivation'] }, { command: ['Yarus, Roar of the Old Gods'], library: ['Mountain', 'Lightning Bolt'], hand: ['Deflecting Swat'] }], { turn: 8 });
    cmd(s, 1); const et = inz(s, 'Etali, Primal Conqueror', 'hand'), lb = s.t.players[1].zones.library[1], fl = s.t.players[0].zones.library[1], sw = inz(s, 'Deflecting Swat', 'hand', 1); costs(s, et); cast(s, et, 0, n(7, 'Mountain')); lands(s); res(s, 'Etali resolved');
    res(s, 'enters trigger resolved', [[/target/i, 'p1', 0], [/cast/i, (q) => { if (q.kind === 'may') return !/Flare/.test(q.text); const l = (q.among ?? q.options ?? []).map((i) => s.label(i)); s.note(`runner: offered: ${l.join(', ')}`); return q.among ? q.among.filter((i) => i === lb) : Math.max(0, l.findIndex((x) => /Bolt/.test(x))); }, 0, true]]); s.show('Bolt cast'); zones(s, 'exile');
    lands(s, 1); costs(s, sw, 1); cast(s, sw, 1, [], [[/target/i, 'Lightning Bolt', 1]], { alt: 'other' }); s.show('Swat cast'); res(s, 'Swat resolved', [[/new target|target/i, pick(s, /^You$/), 1, true]]); res(s, 'Bolt resolved'); lives(s); zones(s, 'graveyard'); zones(s, 'exile'); offered(s, fl); attempt(s, 'Flare of Cultivation from exile', () => cast(s, fl, 0, 'self', [], {}, 'exile'));
  },
  'R7b-031'() {
    const s = new S('R7b-031', [{ battlefield: ['Valakut Exploration', ...n(6, 'Mountain')], hand: ["Nahiri's Lithoforming", 'Mountain', 'Mountain'], library: ['Lab Bear', 'Mountain', 'Mountain', 'Lab Ox', 'Lightning Bolt'] }, {}], { turn: 8 });
    const M = perms(s, 'Mountain'), [, A, B] = s.t.players[0].zones.hand, [, C, D, ox, bo] = s.t.players[0].zones.library, nl = inz(s, "Nahiri's Lithoforming", 'hand'); s.note(`runner: Mountain A ${A}, B ${B}, C ${C}, D ${D}`);
    costs(s, nl, 0, { x: 2 }); cast(s, nl, 0, M.slice(0, 4), [], { x: 2 }); s.show('Lithoforming cast'); lands(s); res(s, 'Lithoforming resolved', [[/sacrifice/i, [M[0], M[1]], 0]]); lands(s); zone(s, 'hand'); zone(s, 'graveyard');
    for (const [l, w] of [[A, 'Mountain A'], [D, 'Mountain D from exile'], [B, 'Mountain B']]) { play_(s, l, `plays ${w}`); lands(s); res(s, `trigger after ${w} resolved`); zone(s, 'exile'); s.note(`runner: ${w} is in the ${s.zoneOf(l)}`); }
    attempt(s, 'Mountain C', () => play_(s, C, 'plays Mountain C')); offered(s, bo); offered(s, ox); cast(s, bo, 0, [M[4]], [[/target/i, 'p1', 0]], {}, 'exile'); res(s, 'Bolt resolved'); lives(s); next(s, 'end'); s.show('end step'); res(s, 'Valakut trigger resolved'); zone(s, 'exile'); zone(s, 'graveyard'); lives(s);
  },
  'R7b-035'() {
    const s = new S('R7b-035', [{ battlefield: ['Old Gnawbone', 'Lab Dragon', 'Lab Bear'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}], { turn: 9 });
    const og = bf(s, 'Old Gnawbone'); att(s, [[og, 1], ['Lab Dragon', 1], ['Lab Bear', 2]]); blk(s); dmg(s); s.show('triggers'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, og, 1]]); res(s, 'Kill resolved'); zone(s, 'graveyard'); each(s, 'trigger resolved', [], () => s.note(`Treasures: ${perms(s, 'Treasure').length}, tapped ${perms(s, 'Treasure').filter((i) => s.t.cards[i].tapped).length}`)); lives(s);
  },
  'R7b-039'() {
    const s = new S('R7b-039', [{ battlefield: ['Shark Typhoon', ...n(4, 'Forest'), 'Plains', 'Island'], hand: ["Mirari's Wake", "Nature's Lore"], library: ['Lab Relic', 'Lab Rite', 'Forest'] }, {}, {}], { turn: 9 });
    const F = perms(s, 'Forest'); costs(s, inz(s, "Mirari's Wake", 'hand')); cast(s, "Mirari's Wake", 0, [...F.slice(0, 3), bf(s, 'Plains'), bf(s, 'Island')]); lands(s); float(s); s.show('Wake cast'); res(s, 'Typhoon trigger resolved'); all(s); res(s, 'Wake resolved'); all(s);
    use(s, F[3], mana, 0, []); float(s); s.show('last Forest tapped for mana'); const nl = inz(s, "Nature's Lore", 'hand'); costs(s, nl); cast(s, nl, 0, []); float(s); s.show('Lore cast'); res(s, 'Typhoon trigger resolved'); all(s); res(s, 'Lore resolved', [[/search/i, 'Forest', 0]]); lands(s); all(s);
  },
  'R7b-043'() {
    const s = new S('R7b-043', [{ battlefield: ['Raph & Mikey, Troublemakers'], library: ['Forest', 'Lab Rite', 'Galactus, Devourer of Worlds'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }], { turn: 8 });
    const rm = bf(s, 'Raph & Mikey, Troublemakers'), dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 1), ga = s.t.players[0].zones.library[2]; att(s, [rm]); res(s, 'attack trigger resolved', [[/target/i, dr, 0]]); ch(s, ga); combat(s); lib(s, 0, 3); who(s);
    s.show('Galactus trigger'); res(s, 'Galactus trigger resolved'); zones(s, 'exile'); who(s); tryBlk(s, 'Lab Bear blocks Galactus', [[be, ga]]); blk(s, [[be, rm]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Bear': 2 }), 0]]); people(s); zones(s, 'graveyard');
  },
  'R7b-047'() {
    const s = new S('R7b-047', [{ battlefield: n(11, 'Mountain'), hand: ['Ulamog, the Infinite Gyre'] }, { battlefield: ['Galactus, Devourer of Worlds', ...n(3, 'Forest')] }], { turn: 8 });
    const ul = inz(s, 'Ulamog, the Infinite Gyre', 'hand'), ga = bf(s, 'Galactus, Devourer of Worlds', 1); costs(s, ul); cast(s, ul, 0, n(11, 'Mountain'), [[/target/i, ga, 0]]); s.show('Ulamog cast'); res(s, 'cast trigger resolved'); ch(s, ga); res(s, 'Ulamog resolved');
    goto_(s, 9, 'beginning_of_combat'); tryNone(s); att(s, [[ga, 0]]); tryBlk(s, 'Ulamog blocks Galactus', [[ul, ga]]); blk(s); dmg(s); goto_(s, 10, 'main1'); s.show('your turn 2'); att(s, [ul]); s.note(`Opp controls ${s.t.players[1].zones.battlefield.map((i) => s.name(i)).join(', ')}`);
    res(s, 'annihilator resolved', [[/sacrifice/i, (q) => (q.among ?? []).slice(0, q.max), 1]]); zones(s, 'graveyard'); s.show('after annihilator'); blk(s); dmg(s); zones(s, 'graveyard');
  },
  'R7b-051'() {
    const s = new S('R7b-051', [{ battlefield: ['Lab Bear', 'Lab Ox', ...n(2, 'Mountain'), ...n(2, 'Forest')], hand: ['Grand Warlord Radha', 'Rhythm of the Wild'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const ra = inz(s, 'Grand Warlord Radha', 'hand'), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox'), rh = inz(s, 'Rhythm of the Wild', 'hand'); cast(s, ra, 0, [...n(2, 'Mountain'), ...n(2, 'Forest')]); lands(s); res(s, 'Radha resolved'); att(s, [ra, be, ox]); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, be, 1]]); res(s, 'Kill resolved');
    res(s, 'Radha trigger resolved', [[/mana|combination|colou?r|\{R\}/i, (q) => { if (q.parts) return q.parts.map((p) => (/R/.test(p.label) || /red/i.test(p.label) ? 2 : /G/.test(p.label) || /green/i.test(p.label) ? 1 : 0)); if (q.options) { const k = q.options.findIndex((o) => /\{R\}\{R\}\{G\}/.test(o)); return Math.max(0, k); } return q.kind === 'number' ? 2 : true; }, 0, true]]); float(s);
    blk(s); dmg(s); float(s); next(s, 'main2'); float(s); lands(s); costs(s, rh); cast(s, rh, 0, []); float(s); res(s, 'Rhythm resolved'); float(s);
  },
  'R7b-055'() {
    const s = new S('R7b-055', [{ battlefield: n(6, 'Forest'), hand: ['Badgermole', 'Flare of Cultivation'], library: ['Lab Relic', 'Lab Rite', 'Forest', 'Mountain'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, { battlefield: ['Lab Elf'] }], { turn: 9 });
    const F = perms(s, 'Forest'), f6 = F[5], bm = inz(s, 'Badgermole', 'hand'), fl = inz(s, 'Flare of Cultivation', 'hand'), el = bf(s, 'Lab Elf', 2); cast(s, bm, 0, F.slice(0, 5)); res(s, 'Badgermole resolved', [[/target/i, f6, 0]]); res(s, 'earthbend resolved'); ch(s, f6); ch(s, bm); costs(s, fl);
    attempt(s, 'Flare, sacrificing F6', () => cast(s, fl, 0, [], [[/sacrifice/i, these(s, f6), 0, true]], { alt: 'other' })); cast(s, fl, 0, [], [[/sacrifice/i, these(s, bm), 0, true]], { alt: 'other' }); s.show('Flare cast'); s.note('runner: when nobody is asked which creature, what was sacrificed is in the log above'); lands(s); zone(s, 'graveyard'); ch(s, f6);
    res(s, 'Flare resolved', [[/search/i, (q) => { if (q.kind === 'may') return true; const ids = ['Mountain', 'Forest'].map((x) => q.among.find((i) => s.name(i) === x)).filter(Boolean); return ids.slice(0, q.max); }, 0, true]]); lands(s); zone(s, 'hand');
    att(s, [[f6, 2]]); ch(s, f6); blk(s, [[el, f6]]); dmg(s); zones(s, 'graveyard'); ch(s, f6); next(s, 'main2'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, f6, 1]]); res(s, 'Kill resolved'); s.show('return trigger'); res(s, 'return trigger resolved'); ch(s, f6); ch(s, bf(s, 'Forest')); lands(s);
  },
  'R7b-059'() {
    const s = new S('R7b-059', [{ command: ['Averna, the Chaos Bloom'], battlefield: [...n(3, 'Island'), ...n(3, 'Mountain')], hand: ['Etherium-Horn Sorcerer', 'Mountain'], library: ['Forest', 'Island', 'Tatyova, Benthic Druid', 'Lab Ox', 'Lab Relic', 'Lab Rite'] }, { battlefield: n(2, 'Island'), hand: ['Lab No'] }], { turn: 8 });
    cmd(s); const eh = inz(s, 'Etherium-Horn Sorcerer', 'hand'); cast(s, eh, 0, [...n(3, 'Island'), ...n(3, 'Mountain')]); s.show('Sorcerer cast'); cast(s, 'Lab No', 1, n(2, 'Island'), [[/target/i, 'Etherium-Horn Sorcerer', 1]]); res(s, 'Lab No resolved'); zones(s, 'graveyard'); s.show('stack');
    res(s, 'cascade resolved', [[/Averna/i, (q) => (q.kind === 'may' ? true : pick(s, /Island/)(q)), 0], [/cast /i, castIt, 0, true]]); lands(s); s.show('Tatyova cast'); lib(s, 0, 4); lives(s); res(s, 'Tatyova resolved'); lives(s); zone(s, 'hand'); s.land('Mountain'); s.show('Mountain played'); res(s, 'Tatyova trigger resolved'); lives(s); zone(s, 'hand'); lands(s); lib(s, 0, 3);
  },
  'R7b-063'() {
    const s = new S('R7b-063', [{ battlefield: n(4, 'Plains'), hand: ['Gather the Townsfolk', 'Bennie Bracks, Zoologist'] }, {}], { turn: 8 });
    const be = inz(s, 'Bennie Bracks, Zoologist', 'hand'); cast(s, 'Gather the Townsfolk', 0, n(2, 'Plains')); res(s, 'Gather resolved'); all(s); const hu = perms(s, 'Human'); costs(s, be); cntHands(s);
    cast(s, be, 0, n(2, 'Plains'), [[/convoke|tap/i, these(s, ...hu), 0, true]]); s.show('Bennie cast'); lands(s); float(s); all(s); res(s, 'Bennie resolved'); cntHands(s); next(s, 'end'); s.show('your end step'); each(s, 'end step trigger resolved'); cntHands(s); goto_(s, 9, 'end'); s.show("Opp's end step"); cntHands(s); who(s);
  },
  'R7b-067'() {
    const s = new S('R7b-067', [{ command: ['Henzie "Toolbox" Torre'], battlefield: ['Incinerator of the Guilty', ...n(4, 'Swamp')], hand: ['Will of the Abzan'], graveyard: ['Noxious Gearhulk'] }, { battlefield: ['Lab Dragon', 'Lab Ox', 'Lab Bear', 'Lab Elf'] }], { turn: 8 });
    cmd(s); const inc = bf(s, 'Incinerator of the Guilty'), ng = inz(s, 'Noxious Gearhulk', 'graveyard'), wa = inz(s, 'Will of the Abzan', 'hand'), ox = bf(s, 'Lab Ox', 1);
    cast(s, wa, 0, n(4, 'Swamp'), [[/choose (one|both|up|1|2|a mode)|mode/i, { modes: [0, 1] }, 0], [/target/i, (q) => { s.note(`runner: "${q.text}" offers ${(q.among ?? []).map((i) => s.label(i)).join(', ')}`); return q.among?.includes(ng) ? [ng] : ['p1']; }, 0, true]]); s.show('Will cast'); res(s, 'Will resolved', [[/sacrifice/i, (q) => (q.among ?? []).slice(0, 1), 1], [/target/i, ox, 0]]); lives(s); zones(s, 'graveyard');
    res(s, 'Gearhulk trigger resolved', [[/destroy/i, true, 0]]); lives(s); zones(s, 'graveyard'); att(s, [inc]); blk(s); dmg(s);
    const ev = (x) => [[/evidence|exile|X|collect/i, (q) => { if (q.kind === 'number') { s.note(`runner: X = ${x} is said`); return x; } if (q.among) { s.note(`runner: offered: ${q.among.map((i) => s.label(i)).join(', ')}`); return q.among.filter((i) => i === wa); } return q.kind === 'may' || q.kind === 'pay' ? true : 0; }, 0, true]];
    attempt(s, 'collect evidence with X = 5', () => { const k = s.errors.length; res(s, 'with X = 5', ev(5)); zone(s, 'graveyard'); zone(s, 'exile'); return s.errors.length === k; }); res(s, 'with X = 4', ev(4)); zone(s, 'graveyard'); zone(s, 'exile'); s.show('second trigger'); if (s.snap.stack.items.length) res(s, 'second trigger resolved'); lives(s); all(s); zones(s, 'graveyard');
  },
  'R7b-071'() {
    const s = new S('R7b-071', [{ battlefield: ['Elspeth, Storm Slayer', 'Lab Dragon', 'Lab Ox', ...n(5, 'Forest')], hand: ['Shamanic Revelation'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const el = bf(s, 'Elspeth, Storm Slayer'); if (!s.t.cards[el].counters.loyalty) counters(s, el, 'loyalty', 5); ch(s, el); use(s, el, loy(1), 0, []); res(s, '+1 resolved'); ch(s, el); many(s, 'Soldier'); const so = perms(s, 'Soldier'); attempt(s, "Elspeth's 0 ability", () => use(s, el, loy(0), 0, []));
    cast(s, 'Shamanic Revelation', 0, n(5, 'Forest')); cntHands(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, so[0], 1]]); res(s, 'Kill resolved'); res(s, 'Revelation resolved'); cntHands(s); lives(s);
  },
  'R7b-075'() {
    const s = new S('R7b-075', [{ battlefield: ['Displacer Kitten', 'Studious First-Year', ...n(4, 'Forest')], library: ['Lab Relic', 'Mountain', 'Swamp', 'Plains'] }, {}, {}, {}], { turn: 8 });
    const nm_ = 'Studious First-Year', fy = prep(s, nm_), look = (w) => { s.show(w); zone(s, 'exile'); ch(s, bf(s, nm_)); lands(s); zone(s, 'graveyard'); }; look('before the play'); s.note('runner: the prepared copy is cast through the permanent, so the "casts" line and its cost words name First-Year');
    cast(s, fy, 0, n(2, 'Forest'), [[/target/i, fy, 0]]); look('copy cast'); res(s, 'Kitten trigger resolved'); look('after the Kitten trigger'); res(s, 'first Rampant Growth resolved', [[/search/i, 'Mountain', 0]]); look('after the first Rampant Growth');
    const f2 = bf(s, nm_); cast(s, f2, 0, n(2, 'Forest'), [[/target/i, f2, 0]]); look('second copy cast'); res(s, 'Kitten trigger resolved'); look('after the Kitten trigger'); res(s, 'second Rampant Growth resolved', [[/search/i, 'Swamp', 0]]); look('after the second Rampant Growth');
    short(s); attempt(s, 'a third Rampant Growth, with nothing left to pay', () => cast(s, bf(s, nm_), 0, undefined, [[/target/i, bf(s, nm_), 0]]));
  },
  'R7b-079'() {
    const s = new S('R7b-079', [{ battlefield: ['Dauthi Voidwalker', ...n(3, 'Mountain')], hand: ['Cursed Mirror'] }, { battlefield: ['The Balrog of Moria', 'Lab Bear'] }], { turn: 8 });
    const cm = inz(s, 'Cursed Mirror', 'hand'), ob = bf(s, 'The Balrog of Moria', 1), be = bf(s, 'Lab Bear', 1), dv_ = bf(s, 'Dauthi Voidwalker'); cast(s, cm, 0, n(3, 'Mountain')); res(s, 'Mirror resolved', [[/copy/i, (q) => (q.kind === 'may' ? true : pick(s, /Balrog/)(q)), 0, true]]); ch(s, cm); ch(s, ob);
    att(s, [cm]); blk(s, [[ob, cm]]); dmg(s); zones(s, 'graveyard'); zones(s, 'exile'); s.show('triggers'); res(s, 'dies trigger resolved', [[/exile|target/i, these(s, be), 0, true]]); zones(s, 'exile'); if (s.snap.stack.items.length) res(s, 'follow-up trigger resolved'); zones(s, 'exile'); zones(s, 'graveyard');
    next(s, 'main2'); use(s, dv_, other, 0, []); s.show('Voidwalker activated'); zones(s, 'graveyard'); res(s, 'Voidwalker ability resolved', [[/choose|which|exile/i, these(s, ob), 0]]); costs(s, ob); offered(s, ob); cast(s, ob, 0, [], [], { free: true }, 'exile'); s.show('Balrog cast'); lands(s); res(s, 'Balrog resolved'); ch(s, ob);
  },
  'R7b-083'() {
    const s = new S('R7b-083', [{ battlefield: n(3, 'Mountain'), hand: ['Threefold Thunderhulk', 'Cursed Mirror'] }, {}], { turn: 8 });
    const th = enter(s, 'Threefold Thunderhulk', 0, { '+1/+1': 3 }), cm = inz(s, 'Cursed Mirror', 'hand'); sick(s, th); ch(s, th); cast(s, cm, 0, n(3, 'Mountain')); res(s, 'Mirror resolved', [[/copy/i, (q) => (q.kind === 'may' ? true : pick(s, /Thunderhulk/)(q)), 0, true]]); ch(s, cm); ch(s, th); res(s, 'enters trigger resolved'); many(s, 'Gnome');
    tryAtt(s, 'the original Thunderhulk attacks', [[th, 1]]); att(s, [cm]); res(s, 'attack trigger resolved'); s.note(`Gnomes: ${perms(s, 'Gnome').length}`); blk(s); dmg(s); next(s, 'end'); s.show('end step'); goto_(s, 9, 'upkeep'); s.show("Opp's upkeep"); ch(s, cm); abs(s, cm); ch(s, th); many(s, 'Gnome');
  },
  'R7b-087'() {
    const s = new S('R7b-087', [{ battlefield: ['Twinflame Tyrant', "Kroxa, Titan of Death's Hunger"] }, { battlefield: ['Lab Dragon'], hand: ['Forest'] }], { turn: 8 });
    say(s, 'Kroxa is put there by set-up; that it escaped last turn is not on record'); const tt = bf(s, 'Twinflame Tyrant'), kr = bf(s, "Kroxa, Titan of Death's Hunger"), dr = bf(s, 'Lab Dragon', 1); att(s, [kr, tt]); res(s, 'Kroxa trigger resolved'); lives(s); zones(s, 'graveyard'); cntHands(s); blk(s, [[dr, tt]]); dmg(s); zones(s, 'graveyard'); ch(s, kr); next(s, 'main2'); s.show('main 2');
  },
  'R7b-091'() {
    const s = new S('R7b-091', [{ battlefield: ['Dolmen Gate', 'Lab Ox', 'Plains', "Jetmir's Garden"], hand: ['Deflecting Palm'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }, {}], { turn: 9 });
    const ox = bf(s, 'Lab Ox'), dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 1); att(s, [[ox, 1]]); blk(s, [[dr, ox]]); dmg(s); ch(s, ox); ch(s, dr); zones(s, 'graveyard'); goto_(s, 10, 'main1'); ch(s, ox); lands(s); att(s, [[dr, 0], [be, 0]]); blk(s);
    prio(s, 0); cast(s, 'Deflecting Palm', 0, ["Jetmir's Garden:R", 'Plains']); lands(s); s.show('Palm cast'); res(s, 'Palm resolved', [[/source|choose/i, pick(s, /Lab Dragon/), 0]]); dmg(s); ch(s, dr); zones(s, 'graveyard');
  },
  'R7b-095'() {
    const s = new S('R7b-095', [{ battlefield: n(8, 'Forest'), hand: ['Avatar Kyoshi, Earthbender'] }, { battlefield: [...n(2, 'Swamp'), 'Plains'], hand: ['Lab Kill', 'Swords to Plowshares'] }], { turn: 8 });
    const ky = inz(s, 'Avatar Kyoshi, Earthbender', 'hand'), f1 = bf(s, 'Forest'); cast(s, ky, 0, n(8, 'Forest')); res(s, 'Kyoshi resolved'); ch(s, ky); next(s, 'beginning_of_combat', [[/target/i, f1, 0]]); s.show('beginning of combat'); res(s, 'Kyoshi trigger resolved'); ch(s, f1); lands(s);
    att(s, [f1]); blk(s); dmg(s); next(s, 'main2'); attempt(s, 'Lab Kill on Kyoshi', () => cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, ky, 1]])); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, f1, 1]]); res(s, 'Kill resolved'); s.show('return trigger'); res(s, 'return trigger resolved'); ch(s, f1); lands(s);
    goto_(s, 9, 'main1'); ch(s, ky); cast(s, 'Swords to Plowshares', 1, ['Plains'], [[/target/i, ky, 1]]); res(s, 'Swords resolved'); lives(s); zone(s, 'exile');
  },
  'R7b-099'() {
    const s = new S('R7b-099', [{ battlefield: ['Faeburrow Elder', 'Thranduil, Sindarin Liege', 'Sword of Hearth and Home', ...n(2, 'Forest')], library: ['Lab Relic', 'Lab Rite', 'Forest'] }, {}], { turn: 8 });
    const fe = bf(s, 'Faeburrow Elder'), th = bf(s, 'Thranduil, Sindarin Liege'), sw = bf(s, 'Sword of Hearth and Home'); all(s); use(s, sw, kw('equip'), 0, n(2, 'Forest'), [[/target|equip/i, fe, 0]]); res(s, 'equipped'); all(s); att(s, [fe]); blk(s); dmg(s, [[/target/i, th, 0]]);
    s.show('Sword trigger'); res(s, 'Sword trigger resolved', [[/search/i, 'Forest', 0]]); lands(s); s.show('landfall trigger'); all(s); each(s, 'landfall resolved'); all(s); next(s, 'main2'); use(s, fe, mana, 0, []); float(s); ch(s, fe); who(s);
  },
  'R7b-103'() {
    const s = new S('R7b-103', [{ battlefield: ['Asceticism', 'Questing Beast', 'Lab Bear', ...n(2, 'Forest')] }, { battlefield: ['Lab Ox', 'Lab Elf', ...n(6, 'Swamp')], hand: ['Lab Kill', 'Lab Wrath'] }], { turn: 8 });
    const qb = bf(s, 'Questing Beast'), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox', 1), el = bf(s, 'Lab Elf', 1), as = bf(s, 'Asceticism'); att(s, [qb]); ch(s, qb); attempt(s, 'Lab Kill on Questing Beast', () => cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, qb, 1]])); tryBlk(s, 'Lab Elf blocks Questing Beast', [[el, qb]]); blk(s, [[ox, qb]]); dmg(s); ch(s, qb); zones(s, 'graveyard');
    goto_(s, 9, 'main1'); ch(s, qb); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); use(s, as, other, 0, n(2, 'Forest'), [[/target/i, qb, 0]]); lands(s); res(s, 'Asceticism ability resolved'); res(s, 'Wrath resolved'); ch(s, qb); ch(s, be); zones(s, 'graveyard'); all(s);
  },
  'R7b-107'() {
    const s = new S('R7b-107', [{ battlefield: ['Lab Bear', 'Lab Elf', ...n(8, 'Forest')], hand: ['Craterhoof Behemoth'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, { battlefield: ['Lab Ox', ...n(2, 'Island')], hand: ['Lab Bounce'] }], { turn: 9 });
    const cr = inz(s, 'Craterhoof Behemoth', 'hand'), be = bf(s, 'Lab Bear'), el = bf(s, 'Lab Elf'), ox = bf(s, 'Lab Ox', 2); cast(s, cr, 0, n(8, 'Forest')); res(s, 'Craterhoof resolved'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, el, 1]]); res(s, 'Kill resolved'); res(s, 'Craterhoof trigger resolved'); ch(s, cr); ch(s, be);
    att(s, [[cr, 2], [be, 1]]); cast(s, 'Lab Bounce', 2, n(2, 'Island'), [[/target/i, be, 2]]); res(s, 'Bounce resolved'); ch(s, cr); ch(s, be); blk(s, [[ox, cr]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Ox': 3 }), 0]]); ch(s, cr); zones(s, 'graveyard'); zone(s, 'hand');
  },
  'R7b-111'() {
    const s = new S('R7b-111', [{ battlefield: ['Elesh Norn, Mother of Machines', 'Mnemonic Wall', 'Lab Bear', 'Sword of Hearth and Home'], graveyard: ['Counterspell', 'Growth Spiral'], library: ['Lab Relic', 'Lab Rite', 'Island'] }, { battlefield: ['Tatyova, Benthic Druid'], hand: ['Island'] }], { turn: 8 });
    const mw = bf(s, 'Mnemonic Wall'), be = bf(s, 'Lab Bear'), sw = bf(s, 'Sword of Hearth and Home'), cs = inz(s, 'Counterspell', 'graveyard'), gs = inz(s, 'Growth Spiral', 'graveyard'), oi = inz(s, 'Island', 'hand', 1); wear(s, sw, be); tapd(s, bf(s, 'Tatyova, Benthic Druid', 1)); ch(s, be);
    att(s, [be]); blk(s); dmg(s, [[/target/i, mw, 0]]); s.show('Sword trigger'); res(s, 'Sword trigger resolved', [[/search/i, 'Island', 0], [/target/i, cs, 0], [/target/i, gs, 0]]); s.show('Wall triggers'); ch(s, mw); lands(s); ch(s, be); each(s, 'Wall trigger resolved', [[/return|may/i, true, 0]], () => zone(s, 'hand')); zone(s, 'graveyard');
    goto_(s, 9, 'main1'); cntHands(s); play_(s, oi, 'plays the Island'); s.show('Opp played the Island'); lives(s); cntHands(s); lands(s, 1);
  },
  'R7b-115'() {
    const s = new S('R7b-115', [{ command: ['Arcades, the Strategist'], battlefield: ['Stalwart Shield-Bearers', 'Mnemonic Wall', 'Chromatic Lantern', ...n(3, 'Forest')], hand: ['Stoneskin'] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const ar = cmd(s), sb = bf(s, 'Stalwart Shield-Bearers'), mw = bf(s, 'Mnemonic Wall'), ox = bf(s, 'Lab Ox', 1); all(s); abs(s, bf(s, 'Forest')); ch(s, bf(s, 'Forest')); att(s, [sb, mw]); blk(s, [[ox, sb]]); cast(s, 'Stoneskin', 0, ['Forest:W', 'Forest', 'Forest'], [[/target|enchant/i, mw, 0]]); lands(s); res(s, 'Stoneskin resolved'); ch(s, mw); ch(s, sb);
    dmg(s); zones(s, 'graveyard'); ch(s, mw); ch(s, ar);
  },
  'R7b-119'() {
    const s = new S('R7b-119', [{ battlefield: ['Yarus, Roar of the Old Gods', 'Scroll of Fate', ...n(3, 'Forest')], hand: ['Birds of Paradise', 'Ainok Survivalist'], library: ['Lab Relic', 'Lab Rite'] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const bi = inz(s, 'Birds of Paradise', 'hand'), ai = inz(s, 'Ainok Survivalist', 'hand'), ox = bf(s, 'Lab Ox', 1); use(s, 'Scroll of Fate', other, 0, []); res(s, 'Scroll ability resolved', [[/manifest|which|choose/i, bi, 0]]); ch(s, bi); seenBy(s, bi, 1); costs(s, ai, 0, { faceDown: 'megamorph' }); cast(s, ai, 0, n(3, 'Forest'), [], { faceDown: 'megamorph' }); res(s, 'face-down spell resolved'); ch(s, ai);
    att(s, [bi, ai]); blk(s, [[ox, bi]]); order(s, /draw/i, /return/i); dmg(s); zone(s, 'graveyard'); seenBy(s, bi, 1); s.show('triggers'); each(s, 'Yarus trigger resolved', [], () => cntHands(s)); ch(s, bi); combat(s); seenBy(s, bi, 1); ch(s, ai); ch(s, ox); use(s, bi, mana, 0, [], [], { color: 'G' }); float(s); ch(s, bi);
  },
  'R7b-123'() {
    const s = new S('R7b-123', [{ battlefield: ['Sephiroth, Fabled SOLDIER', 'Elas il-Kor, Sadistic Pilgrim', 'Mondrak, Glory Dominus', ...n(2, 'Plains'), 'Swamp'], hand: ['Gather the Townsfolk'] }, { battlefield: ['Lab Bear'] }], { turn: 8 });
    const se = bf(s, 'Sephiroth, Fabled SOLDIER'), mo = bf(s, 'Mondrak, Glory Dominus'), be = bf(s, 'Lab Bear', 1), T1 = [[/target/i, 'p1', 0, true]]; cast(s, 'Gather the Townsfolk', 0, n(2, 'Plains')); res(s, 'Gather resolved'); s.note(`Humans: ${perms(s, 'Human').length}`); each(s, 'Elas trigger resolved'); lives(s); const hu = perms(s, 'Human');
    att(s, [se]); res(s, 'Sephiroth attack trigger resolved', [[/sacrifice/i, these(s, hu[0]), 0, true], ...T1]); cntHands(s); s.show('dies triggers'); each(s, 'dies trigger resolved'); lives(s);
    use(s, mo, other, 0, ['Swamp'], [[/life|phyrexian/i, (q) => { s.note(`runner: ${q.kind}`); return q.kind === 'number' ? 2 : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /life/i.test(o))) : true; }, 0, true], [/sacrifice/i, these(s, hu[1], hu[2]), 0, true], ...T1]); lives(s); lands(s); s.show('Mondrak activated'); each(s, 'resolved', [], () => { lives(s); ch(s, mo); }); ch(s, se);
    blk(s, [[be, se]]); dmg(s, T1); s.show('trigger'); each(s, 'resolved', [], () => lives(s)); ch(s, se); emblems(s); zones(s, 'graveyard');
  },
  'R7b-127'() {
    const s = new S('R7b-127', [{ command: ['Henzie "Toolbox" Torre'], battlefield: n(4, 'Swamp'), hand: ['Archpriest of Shadows'], graveyard: ['Lab Dragon'] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const he = cmd(s), ap = inz(s, 'Archpriest of Shadows', 'hand'), dr = inz(s, 'Lab Dragon', 'graveyard'), ox = bf(s, 'Lab Ox', 1); costs(s, ap); costs(s, ap, 0, { alt: 'blitz' }); cast(s, ap, 0, n(4, 'Swamp'), [], { alt: 'blitz' }); lands(s); res(s, 'Archpriest resolved', [[/target/i, he, 0]]); ch(s, ap); res(s, 'backup trigger resolved'); ch(s, he); abs(s, he); ch(s, ap);
    att(s, [ap, he]); blk(s, [[ox, ap]]); dmg(s, [[/target/i, dr, 0]]); people(s); zones(s, 'graveyard'); s.show('damage trigger'); each(s, 'damage trigger resolved'); ch(s, ap); ch(s, dr); next(s, 'end'); s.show('end step'); each(s, 'end step trigger resolved', [], () => cntHands(s)); zone(s, 'graveyard'); all(s);
  },
  'R7b-131'() {
    const s = new S('R7b-131', [{ command: ['Tannuk, Steadfast Second'], battlefield: n(3, 'Mountain'), hand: ['Cityscape Leveler'] }, { battlefield: ['Lab Ox', 'Lab Bear'] }], { turn: 8 });
    cmd(s); const cl = inz(s, 'Cityscape Leveler', 'hand'), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1); costs(s, cl); cast(s, cl, 0, n(3, 'Mountain'), [[/target/i, ox, 0]], { alt: 'warp' }); lands(s); s.show('Leveler cast'); res(s, 'cast trigger resolved'); zone(s, 'graveyard', 1); many(s, 'Powerstone', 1); res(s, 'Leveler resolved'); ch(s, cl);
    att(s, [cl], 1, [[/target/i, be, 0]]); res(s, 'attack trigger resolved'); many(s, 'Powerstone', 1); blk(s); dmg(s); next(s, 'end'); s.show('end step'); each(s, 'end step trigger resolved'); zone(s, 'exile'); goto_(s, 10, 'main1'); lands(s); costs(s, cl); offered(s, cl);
    short(s); attempt(s, 'Leveler from exile with 3 Mountains', () => cast(s, cl, 0, undefined, [[/target/i, [], 0]], {}, 'exile')); attempt(s, 'Leveler from exile for warp', () => cast(s, cl, 0, n(3, 'Mountain'), [[/target/i, [], 0]], { alt: 'warp' }, 'exile')); const un = list(s, cl).findIndex((a) => a.kind === 'activated' && /unearth/i.test(JSON.stringify(a))); if (un >= 0) attempt(s, 'its unearth ability from exile (cost taken as paid by hand)', () => s.use(cl, un, 0, { pay: 'self' }));
  },
  'R7b-135'() {
    const s = new S('R7b-135', [{ battlefield: ['Toph, Earthbending Master'], hand: ['Rustvale Bridge'] }, { battlefield: [...n(2, 'Swamp'), ...n(2, 'Plains')], hand: ['Lab Kill', 'Lab Exile'] }], { turn: 8 });
    const to = bf(s, 'Toph, Earthbending Master'), rb = inz(s, 'Rustvale Bridge', 'hand'); s.setup({ type: 'player_counter', seat: 0, kind: 'experience', delta: 1 }); people(s); s.land('Rustvale Bridge'); ch(s, rb); res(s, 'landfall resolved'); people(s); att(s, [to], 1, [[/target/i, rb, 0]]); res(s, 'attack trigger resolved'); ch(s, rb); combat(s); blk(s); dmg(s);
    next(s, 'main2'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, rb, 1]]); res(s, 'Kill resolved'); ch(s, rb); zones(s, 'graveyard'); cast(s, 'Lab Exile', 1, n(2, 'Plains'), [[/target/i, rb, 1]]); res(s, 'Exile resolved'); s.show('triggers'); each(s, 'trigger resolved', [], () => { ch(s, rb); people(s); });
  },
  'R7b-139'() {
    const s = new S('R7b-139', [{ battlefield: ['Variable Chaser', 'Blighted Agent', 'Inkmoth Nexus', ...n(4, 'Island')], hand: ['Island'] }, { hand: ['Lab Relic', 'Lab Rite', 'Lab Shrine'] }, { hand: ['Lab Relic', 'Lab Rite'], battlefield: ['Lab Dragon'] }], { turn: 9 });
    const vc = prep(s, 'Variable Chaser'), ba = bf(s, 'Blighted Agent'), ink = bf(s, 'Inkmoth Nexus'), dr = bf(s, 'Lab Dragon', 2); ch(s, vc); s.note('runner: the prepared copy is cast through the permanent, so the "casts" line and its cost words name the Chaser'); cast(s, vc, 0, n(3, 'Island')); s.show('Arc cast'); lands(s); ch(s, vc); zone(s, 'exile'); res(s, 'prowess resolved'); ch(s, vc);
    res(s, 'Arc resolved', [[/discard|draw/i, true, 0], [/discard|draw/i, false, 1], [/discard|draw/i, true, 2]]); cntHands(s); zones(s, 'graveyard'); use(s, ink, other, 0, [perms(s, 'Island').find((i) => !s.t.cards[i].tapped)]); res(s, 'Inkmoth ability resolved'); ch(s, ink);
    att(s, [[vc, 1], [ba, 1], [ink, 2]]); blk(s, [[dr, ink]]); dmg(s); people(s); ch(s, dr); zones(s, 'graveyard');
  },
  'R7b-143'() {
    const s = new S('R7b-143', [{ battlefield: ['Tireless Tracker', 'Swamp', 'Forest'], hand: ['Abrupt Decay'] }, { battlefield: ['Elas il-Kor, Sadistic Pilgrim', 'Goreclaw, Terror of Qal Sisma'] }, {}, { battlefield: n(2, 'Island'), hand: ['Lab No'] }], { turn: 8 });
    const tt = bf(s, 'Tireless Tracker'), el = bf(s, 'Elas il-Kor, Sadistic Pilgrim', 1), go = bf(s, 'Goreclaw, Terror of Qal Sisma', 1); att(s, [[tt, 1]]); blk(s, [[el, tt]]); attempt(s, 'Abrupt Decay on Goreclaw', () => cast(s, 'Abrupt Decay', 0, ['Swamp', 'Forest'], [[/target/i, these(s, go), 0]]));
    cast(s, 'Abrupt Decay', 0, ['Swamp', 'Forest'], [[/target/i, these(s, el), 0]]); cast(s, 'Lab No', 3, n(2, 'Island'), [[/target/i, 'Abrupt Decay', 3]]); res(s, 'Lab No resolved'); zones(s, 'graveyard'); res(s, 'Decay resolved'); zones(s, 'graveyard'); lives(s); dmg(s); ch(s, tt); lives(s);
  },
  'R7b-147'() {
    const s = new S('R7b-147', [{ battlefield: ['Heliod, Sun-Crowned', 'Mogis, God of Slaughter', 'Lab Ox', 'Plains', 'Mountain'] }, { battlefield: ['Lab Bear'] }], { turn: 8 });
    const he = bf(s, 'Heliod, Sun-Crowned'), mg = bf(s, 'Mogis, God of Slaughter'), ox = bf(s, 'Lab Ox'), be = bf(s, 'Lab Bear', 1); all(s); use(s, he, other, 0, ['Plains', 'Mountain'], [[/target/i, ox, 0]]); res(s, 'Heliod ability resolved'); ch(s, ox);
    next(s, 'beginning_of_combat'); tryAtt(s, 'Lab Ox, Mogis and Heliod attack', [[ox, 1], [mg, 1], [he, 1]]); att(s, [ox]); blk(s); dmg(s, [[/target/i, mg, 0]]); s.show('Heliod trigger'); res(s, 'Heliod trigger resolved'); ch(s, mg); goto_(s, 9, 'upkeep'); s.show("Opp's upkeep"); res(s, 'Mogis trigger resolved', [[/sacrifice/i, (q) => (q.among ? [] : q.options ? Math.max(0, q.options.findIndex((o) => !/sacrifice/i.test(o))) : false), 1]]); lives(s); s.show('after it'); ch(s, be);
  },
  'R7b-151'() {
    const s = new S('R7b-151', [{ battlefield: ['Parallel Lives', 'Lab Elf', 'Arbor Elf', 'Evolution Sage', ...n(4, 'Forest')], hand: ['Elven Ambush'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const el = bf(s, 'Lab Elf'); cast(s, 'Elven Ambush', 0, n(4, 'Forest')); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, el, 1]]); res(s, 'Kill resolved'); zone(s, 'graveyard'); res(s, 'Ambush resolved'); all(s); many(s, 'Elf Warrior');
  },
  'R7b-155'() {
    const s = new S('R7b-155', [{ battlefield: ['Arbor Elf', ...n(7, 'Forest')], hand: ['Ainok Survivalist', 'Badgermole'] }, { battlefield: ['Lab Relic', 'Lab Elf'] }, {}], { turn: 9 });
    const F = perms(s, 'Forest'), ai = downBf(s, 'Ainok Survivalist'), f1 = F[0], re = bf(s, 'Lab Relic', 1), el = bf(s, 'Lab Elf', 1); ch(s, ai); cast(s, 'Badgermole', 0, F.slice(0, 5)); res(s, 'Badgermole resolved', [[/target/i, f1, 0]]); res(s, 'earthbend resolved'); ch(s, f1); use(s, 'Arbor Elf', other, 0, [], [[/target/i, f1, 0]]); res(s, 'Arbor Elf ability resolved'); ch(s, f1);
    att(s, [f1, ai]); blk(s, [[el, ai]]); prio(s, 0); W(s, [[/target/i, re, 0]], () => faceUp(s, ai, 0, [F[5], F[6]])); s.show('turned face up'); ch(s, ai); who(s); res(s, 'its trigger resolved'); zones(s, 'graveyard'); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Elf': 1 }), 0]]); ch(s, ai); ch(s, f1); zones(s, 'graveyard');
  },
  'R7b-159'() {
    const s = new S('R7b-159', [{ battlefield: [...n(3, 'Lab Bear'), 'Plains'], hand: ['Windbrisk Heights'], library: ['The Lord of the Eagles', 'Lab Relic', 'Lab Rite', 'Forest'] }, { battlefield: n(3, 'Island'), hand: ["Tishana's Tidebinder"] }], { turn: 8 });
    const B = perms(s, 'Lab Bear'), wh = hideLand(s, 'Windbrisk Heights', 'The Lord of the Eagles'), td = inz(s, "Tishana's Tidebinder", 'hand', 1), yes = [[/play|cast/i, castIt, 0, true]]; zone(s, 'exile'); att(s, B); use(s, wh, other, 0, ['Plains']); s.show('Heights activated'); lands(s); cast(s, td, 1, n(3, 'Island')); res(s, 'Tidebinder resolved', [[/target/i, (q) => { s.note(`runner: offered: ${q.among.map((i) => s.label(i)).join(', ')}`); return q.among.filter((i) => s.label(i) === 'Windbrisk Heights').slice(0, 1); }, 1]]);
    res(s, 'Tidebinder trigger resolved'); s.show('stack'); zone(s, 'exile'); lands(s); abs(s, wh); blk(s); dmg(s); goto_(s, 10, 'main1'); lands(s); zone(s, 'exile'); att(s, B); use(s, wh, other, 0, ['Plains']); res(s, 'Heights ability resolved', yes); s.show('Lord cast'); lands(s); who(s); res(s, 'Lord resolved'); const lo = bf(s, 'The Lord of the Eagles'); ch(s, lo); combat(s); blk(s); dmg(s); all(s);
  },
  'R7b-163'() {
    const s = new S('R7b-163', [{ battlefield: ['Swamp'], hand: ['Firebender Ascension', 'Redirect Lightning', 'Corrupted Conviction'] }, { battlefield: ['Lab Ox', 'Mountain'], hand: ['Lightning Bolt'] }], { turn: 8 });
    const fa = byHand(s, 'Firebender Ascension'); resAll(s, 'before the play: the enters trigger made the token'); counters(s, fa, 'quest', 3); const so = bf(s, 'Soldier'); longThere(s, so); longThere(s, fa); ch(s, so); ch(s, fa); const ox = bf(s, 'Lab Ox', 1), rl = inz(s, 'Redirect Lightning', 'hand');
    order(s, /^Soldier|add/i, /quest/i); att(s, [so]); res(s, 'Ascension trigger resolved', [[/copy/i, true, 0, true]]); ch(s, fa); s.show('stack'); each(s, 'firebending resolved', [], () => float(s)); cast(s, 'Lightning Bolt', 1, ['Mountain'], [[/target/i, so, 1]]); costs(s, rl);
    cast(s, rl, 0, [], [[/pay which/i, (q) => { s.note(`runner: ${q.kind}`); return q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /life/i.test(o))) : true; }, 0], [/target/i, 'Lightning Bolt', 0]]); s.show('Redirect Lightning cast'); lives(s); float(s); lands(s); res(s, 'Redirect resolved', [[/target/i, pick(s, /^Opp$/), 0, true]]); res(s, 'Bolt resolved'); lives(s); ch(s, so); float(s);
    blk(s, [[ox, so]]); float(s); cast(s, 'Corrupted Conviction', 0, ['Swamp'], []); s.show('Conviction cast'); cntHands(s); res(s, 'Conviction resolved'); cntHands(s); float(s); dmg(s); ch(s, ox); lives(s);
  },
  'R7b-167'() {
    const s = new S('R7b-167', [{ battlefield: n(3, 'Mountain'), hand: ['Lightning Bolt', 'Abrade'] }, { battlefield: ['Forgotten Ancient'] }], { turn: 8 });
    const fa = bf(s, 'Forgotten Ancient', 1); cast(s, 'Lightning Bolt', 0, ['Mountain'], [[/target/i, fa, 0]]); s.show('Bolt cast'); cast(s, 'Abrade', 0, n(2, 'Mountain'), [[/choose (one|1)|mode/i, { modes: [0] }, 0], [/target/i, fa, 0]]); s.show('Abrade cast'); each(s, 'resolved', [], () => ch(s, fa)); zones(s, 'graveyard');
  },
  'R7b-171'() {
    const s = new S('R7b-171', [{ battlefield: ['Rashmi, Eternities Crafter', ...n(5, 'Island')], hand: ['Forceful Denial'], library: ['Violent Outburst', 'Forest', 'Lightning Bolt', 'Tatyova, Benthic Druid', 'Evolution Sage', 'Lab Relic', 'Lab Rite'] }, { battlefield: n(7, 'Forest'), hand: ['Old Gnawbone'] }], { turn: 8 });
    fromEnd(s, 9, 1, 'main1'); const yes = [[/target/i, 'p1', 0], [/cast/i, castIt, 0, true]]; cast(s, 'Old Gnawbone', 1, n(7, 'Forest')); order(s, /cascade/i, /Rashmi/); cast(s, 'Forceful Denial', 0, n(5, 'Island'), [[/target/i, 'Old Gnawbone', 0]]); s.show('Denial cast'); res(s, 'Rashmi trigger resolved', [[/cast/i, castIt, 0, true]]); s.show('Outburst cast'); lib(s, 0, 8);
    res(s, "Outburst's cascade resolved", yes); s.show('Bolt cast'); res(s, 'Bolt resolved'); lives(s); res(s, 'Outburst resolved'); all(s); res(s, "Denial's cascade resolved", [[/cast/i, castIt, 0, true]]); s.show('Sage cast'); lib(s, 0, 8); res(s, 'Sage resolved'); all(s); res(s, 'Denial resolved'); zones(s, 'graveyard'); lib(s, 0, 8); lives(s); who(s);
  },
  'R7b-175'() {
    const s = new S('R7b-175', [{ battlefield: ['Mindslaver', ...n(4, 'Mountain')] }, { battlefield: [...n(3, 'Forest'), 'Plains'], hand: ['Swords to Plowshares', 'Toph, the Blind Bandit'] }, {}], { turn: 9 });
    const ms = bf(s, 'Mindslaver'), pl = bf(s, 'Plains', 1), tp = inz(s, 'Toph, the Blind Bandit', 'hand', 1), sw = inz(s, 'Swords to Plowshares', 'hand', 1); use(s, ms, other, 0, n(4, 'Mountain'), [[/target/i, 'p1', 0]]); lands(s); zones(s, 'graveyard'); s.show('Mindslaver activated'); res(s, 'its ability resolved');
    goto_(s, 10, 'main1'); s.show("Opp's turn"); seenBy(s, sw, 0); seenBy(s, tp, 0); s.note("runner: Opp's decisions of this turn are given at Opp's seat by the script, in the sense of the play"); cast(s, tp, 1, n(3, 'Forest')); res(s, 'Toph resolved', [[/target/i, pl, undefined]]); res(s, 'earthbend resolved'); ch(s, pl); ch(s, tp);
    cast(s, sw, 1, [pl], [[/target/i, pl, undefined]]); s.show('Swords cast'); lands(s, 1); res(s, 'Swords resolved'); lives(s); zones(s, 'exile'); s.show('return trigger'); res(s, 'return trigger resolved'); ch(s, pl); ch(s, tp); goto_(s, 11, 'main1'); s.show("Cara's turn"); ch(s, pl); seenBy(s, s.t.players[1].zones.hand[0], 0);
  },
  'R7b-179'() {
    const s = new S('R7b-179', [{ command: ['Arcades, the Strategist'], battlefield: [...n(6, 'Forest'), 'Plains', 'Island'], hand: ['Mnemonic Wall'], graveyard: ['Cosmic Rebirth', 'Stalwart Shield-Bearers'] }, {}], { turn: 8 });
    cmd(s); const mw = inz(s, 'Mnemonic Wall', 'hand'), cr = inz(s, 'Cosmic Rebirth', 'graveyard'), sb = inz(s, 'Stalwart Shield-Bearers', 'graveyard'); cast(s, mw, 0, ['Island', ...n(4, 'Forest')]); order(s, /Arcades/, /Wall/); res(s, 'Wall resolved', [[/target/i, cr, 0]]); s.show('triggers'); each(s, 'trigger resolved', [[/return/i, true, 0]], () => zone(s, 'hand'));
    cast(s, cr, 0, [...n(2, 'Forest'), 'Plains'], [[/target/i, sb, 0]]); lands(s); res(s, 'Rebirth resolved', [[/battlefield/i, (q) => (q.kind === 'may' ? true : Math.max(0, q.options?.findIndex((o) => /battlefield/i.test(o)) ?? 0)), 0]]); lives(s); ch(s, sb); s.show('trigger'); each(s, 'Arcades trigger resolved', [], () => cntHands(s)); ch(s, mw); ch(s, sb); zone(s, 'graveyard');
  },
  'R7b-183'() {
    const s = new S('R7b-183', [{ battlefield: ['Lab Elf', ...n(7, 'Forest')], hand: ['Planewide Celebration'], graveyard: ['Pendelhaven'] }, {}, {}], { turn: 9 });
    s.setup({ type: 'poison', seat: 1, delta: 3 }); const el = bf(s, 'Lab Elf'), ph = inz(s, 'Pendelhaven', 'graveyard'); people(s); cast(s, 'Planewide Celebration', 0, n(7, 'Forest'), [[/target/i, these(s, ph), 0], [/choose|mode/i, { modes: [0, 1, 2, 2] }, 0]]); s.show('Celebration cast');
    res(s, 'Celebration resolved', [[/proliferate|counter/i, these(s, 'p1'), 0, true]]); people(s); zone(s, 'hand'); const ci = bf(s, 'Citizen'); ch(s, ci); s.land('Pendelhaven'); lands(s); att(s, [[el, 2]]); blk(s); const pump = (a) => a.kind === 'activated' && !a.isManaAbility;
    attempt(s, 'Pendelhaven on the Citizen', () => use(s, ph, pump, 0, [], [[/target/i, these(s, ci), 0]])); use(s, ph, pump, 0, [], [[/target/i, these(s, el), 0]]); res(s, 'Pendelhaven ability resolved'); ch(s, el); dmg(s);
  },
  'R7b-187'() {
    const s = new S('R7b-187', [{ battlefield: n(4, 'Forest'), graveyard: ['Fanatic of Rhonas', 'Lab Bear'], hand: ['Masked Vandal'] }, { battlefield: ['Lab Shrine'] }], { turn: 8 });
    const fr = inz(s, 'Fanatic of Rhonas', 'graveyard'), lb = inz(s, 'Lab Bear', 'graveyard'), sh = bf(s, 'Lab Shrine', 1), mv = inz(s, 'Masked Vandal', 'hand'); abs(s, fr); use(s, fr, kw('eternalize'), 0, n(4, 'Forest')); s.show('eternalize activated'); lands(s); zone(s, 'exile'); zone(s, 'graveyard'); res(s, 'eternalize resolved'); const tk = bf(s, 'Fanatic of Rhonas'); ch(s, tk); abs(s, tk);
    const four = 1; attempt(s, 'the token taps for {G}', () => use(s, tk, mana, 0, [])); attempt(s, 'the token taps for its second mana ability', () => use(s, tk, four, 0, [])); goto_(s, 10, 'main1'); use(s, tk, four, 0, []); s.show('token tapped'); float(s); who(s);
    cast(s, mv, 0, []); float(s); lands(s); res(s, 'Vandal resolved', [[/target/i, sh, 0]]); s.show('its trigger'); res(s, 'Vandal trigger resolved', [[/exile/i, these(s, lb), 0, true]]); zones(s, 'exile'); zones(s, 'graveyard'); float(s); next(s, 'beginning_of_combat'); float(s);
  },
  'R7b-191'() {
    const s = new S('R7b-191', [{ battlefield: n(5, 'Swamp'), hand: ['Valki, God of Lies'], graveyard: ['Lab Rite', 'Lab Relic'] }, { battlefield: ['Lab Ox', ...n(2, 'Mountain'), ...n(3, 'Plains'), ...n(2, 'Swamp')], hand: ['Ruinous Ultimatum'] }, { battlefield: ['Lab Relic', ...n(2, 'Forest')], hand: ['The Warring Triad', 'Forest'] }], { turn: 9, names: ['You', 'Cara', 'Opp'] }); s.note('runner: the seats are named You, Cara, Opp in turn order');
    const va = inz(s, 'Valki, God of Lies', 'hand'), wt = inz(s, 'The Warring Triad', 'hand', 2); cast(s, va, 0, n(2, 'Swamp')); res(s, 'Valki resolved'); res(s, 'Valki trigger resolved', [[/exile|creature|choose/i, these(s, wt), 0, true]]); zones(s, 'exile'); zones(s, 'hand'); abs(s, va); use(s, va, other, 0, n(3, 'Swamp'), [], { x: 3 }); lands(s); res(s, 'Valki ability resolved', [[/choose|which|copy/i, these(s, wt), 0, true]]); ch(s, va);
    goto_(s, 10, 'main1'); s.show("Cara's turn"); ch(s, va); cast(s, 'Ruinous Ultimatum', 1, [...n(2, 'Mountain'), ...n(3, 'Plains'), ...n(2, 'Swamp')]); lands(s, 1); res(s, 'Ultimatum resolved'); zones(s, 'graveyard'); zones(s, 'hand'); zones(s, 'exile'); s.show('after it');
  },
  'R7b-195'() {
    const s = new S('R7b-195', [{ command: ['Aerid Konstrari'], battlefield: ['Kediss, Emberclaw Familiar', 'Stridehangar Automaton', ...n(6, 'Forest')] }, {}, {}, {}], { turn: 8 });
    const ae = cmd(s); tokenSet(s, 'Heartwood'); all(s); use(s, ae, other, 0, n(6, 'Forest')); res(s, 'Aerid ability resolved'); all(s); att(s, [[ae, 1]]); blk(s); dmg(s); people(s); s.show('Kediss trigger'); res(s, 'Kediss trigger resolved'); lives(s); people(s); s.show('after it');
  },
  'R7b-199'() {
    const s = new S('R7b-199', [{ battlefield: ['Forgotten Ancient', ...n(4, 'Forest'), 'Swamp'], hand: ['Evolution Sage', 'Hive of the Eye Tyrant'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Rite'] }, { battlefield: ['Lab Ox'], graveyard: ['Lab Elf'] }], { turn: 9 });
    const fa = bf(s, 'Forgotten Ancient'), es = inz(s, 'Evolution Sage', 'hand'), hi = inz(s, 'Hive of the Eye Tyrant', 'hand'), ox = bf(s, 'Lab Ox', 2), el = inz(s, 'Lab Elf', 'graveyard', 2), yes = [[/counter/i, true, 0]]; counters(s, fa, '+1/+1', 1); ch(s, fa); cast(s, es, 0, n(3, 'Forest')); res(s, 'Ancient trigger resolved', yes); ch(s, fa); res(s, 'Sage resolved');
    s.land('Hive of the Eye Tyrant'); ch(s, hi); s.show('Hive played'); res(s, 'Sage trigger resolved', [[/proliferate|counter/i, these(s, fa), 0, true]]); ch(s, fa); goto_(s, 10, 'main1'); cast(s, 'Lab Rite', 1, n(2, 'Swamp')); res(s, 'Ancient trigger resolved', yes); ch(s, fa); res(s, 'Rite resolved'); goto_(s, 12, 'upkeep'); s.show('your upkeep');
    res(s, 'upkeep trigger resolved', [[/how many|number|move|counter/i, (q) => { s.note(`runner: ${q.kind}`); return q.kind === 'number' ? 3 : q.kind === 'may' ? true : /more counters/.test(q.text) ? [] : q.kind === 'divide' ? q.parts.map((p) => (p.label.startsWith('Evolution Sage') ? 3 : 0)) : [es]; }, 0, true]]); ch(s, fa); ch(s, es); goto_(s, 12, 'main1'); abs(s, hi);
    use(s, hi, other, 0, [...n(3, 'Forest'), 'Swamp']); lands(s); res(s, 'Hive ability resolved'); ch(s, hi); att(s, [[hi, 2]], 2, [[/target/i, these(s, el), 0]]); res(s, 'Hive trigger resolved'); zones(s, 'exile'); zones(s, 'graveyard'); tryBlk(s, 'Lab Ox alone blocks Hive', [[ox, hi]]); blk(s); dmg(s);
  },
  'R7b-203'() {
    const s = new S('R7b-203', [{ battlefield: ['Terror of the Peaks', ...n(5, 'Mountain')], hand: ['Twinflame Tyrant'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}, {}], { turn: 8 });
    const te = bf(s, 'Terror of the Peaks'), lk = inz(s, 'Lab Kill', 'hand', 1); cast(s, 'Twinflame Tyrant', 0, n(5, 'Mountain')); res(s, 'Tyrant resolved', [[/target/i, 'p2', 0]]); ch(s, bf(s, 'Twinflame Tyrant')); cast(s, lk, 1, n(2, 'Swamp'), [[/target/i, te, 1], [/life/i, true, 1]]); lives(s); s.show('Kill cast'); res(s, 'Kill resolved'); zone(s, 'graveyard'); res(s, 'Terror trigger resolved'); lives(s);
  },
  'R7b-207'() {
    const s = new S('R7b-207', [{ battlefield: ['U.S.S. Farragut, Bold Explorer'], hand: ['Island', 'Lab Dragon', 'Lab Bear', 'Forest'], library: ['Lab Rite', 'Lab Ox', ...n(10, 'Lab Relic')] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const fg = bf(s, 'U.S.S. Farragut, Bold Explorer'), dr = inz(s, 'Lab Dragon', 'hand'), be = inz(s, 'Lab Bear', 'hand'); ch(s, fg); s.land('Island'); res(s, 'landfall resolved', [[/creature|battlefield|hand/i, these(s, dr), 0, true]]); ch(s, dr); who(s); att(s, [dr]); blk(s); dmg(s); next(s, 'end'); s.show('end step'); res(s, 'delayed trigger resolved'); lib(s, 0, 4); zones(s, 'graveyard'); zones(s, 'exile'); s.show('stack'); cntHands(s); each(s, 'draw trigger resolved'); zone(s, 'hand');
    goto_(s, 10, 'main1'); zone(s, 'hand'); lib(s, 0, 4); s.land('Forest'); res(s, 'landfall resolved', [[/creature|battlefield|hand/i, these(s, be), 0, true]]); ch(s, be); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, be, 1]]); res(s, 'Kill resolved'); zone(s, 'graveyard'); next(s, 'end'); s.show('end step of turn 2'); cntHands(s); each(s, 'end step trigger resolved'); zone(s, 'graveyard'); lib(s, 0, 4); cntHands(s); ch(s, fg);
  },
  'R7b-211'() {
    const s = new S('R7b-211', [{ battlefield: n(2, 'Plains'), hand: ['Gather the Townsfolk'] }, { battlefield: ['Mountain'], hand: ['Lab Bolt'] }], { turn: 8 });
    s.setup({ type: 'life', seat: 0, delta: -34 }); lives(s); cast(s, 'Gather the Townsfolk', 0, n(2, 'Plains')); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, 'p0', 1]]); res(s, 'Bolt resolved'); lives(s); res(s, 'Gather resolved'); many(s, 'Human'); next(s, 'beginning_of_combat'); if (bf(s, 'Human')) tryAtt(s, 'a Human attacks', [[bf(s, 'Human'), 1]]);
  },
  'R7b-215'() {
    const s = new S('R7b-215', [{ battlefield: n(3, 'Mountain'), hand: ['Chandra, Acolyte of Flame'] }, {}, { battlefield: ['Lab Bear'] }], { turn: 9 });
    const ca = inz(s, 'Chandra, Acolyte of Flame', 'hand'), be = bf(s, 'Lab Bear', 2); cast(s, ca, 0, n(3, 'Mountain')); res(s, 'Chandra resolved'); ch(s, ca); abs(s, ca); use(s, ca, says(/Elemental/), 0, []); ch(s, ca); res(s, 'second ability resolved'); ch(s, ca); many(s, 'Elemental'); attempt(s, 'her first 0 ability', () => use(s, ca, loy(0), 0, [])); const [e1, e2] = perms(s, 'Elemental');
    att(s, [[e1, 1], [e2, 2]]); blk(s, [[be, e2]]); dmg(s); zones(s, 'graveyard'); ch(s, be); next(s, 'end'); s.show('end step'); each(s, 'delayed trigger resolved'); many(s, 'Elemental');
  },
  'R7b-219'() {
    const s = new S('R7b-219', [{ battlefield: ['Tireless Tracker', ...n(9, 'Mountain')], hand: ['Mountain', 'Depthshaker Titan', "Kazuul's Fury"] }, {}], { turn: 8 });
    const tt = bf(s, 'Tireless Tracker'); sick(s, tt); const [ca] = tokenSet(s, 'Clue'); ch(s, ca); const M = perms(s, 'Mountain'), hm = inz(s, 'Mountain', 'hand'), ti = inz(s, 'Depthshaker Titan', 'hand'), kf = inz(s, "Kazuul's Fury", 'hand'); landNow(s, hm); res(s, 'landfall resolved'); many(s, 'Clue'); const cb = perms(s, 'Clue').find((i) => i !== ca);
    cast(s, ti, 0, M.slice(0, 7)); res(s, 'Titan resolved', [[/target/i, these(s, ca, cb), 0]]); res(s, 'Titan trigger resolved'); all(s); att(s, [ti, ca, cb]); s.show('melee triggers'); each(s, 'melee resolved'); all(s); blk(s); dmg(s); next(s, 'main2'); costs(s, kf); cast(s, kf, 0, [M[7], M[8], hm], [[/choose a target/i, 'p1', 0], [/You: sacrifice/i, these(s, ca), 0]]); lands(s); s.show('Fury cast'); cntHands(s);
    res(s, 'Tracker trigger resolved'); ch(s, tt); res(s, 'Fury resolved'); lives(s); next(s, 'end'); s.show('end step'); each(s, 'end step resolved'); all(s); cntHands(s); zone(s, 'graveyard');
  },
});
