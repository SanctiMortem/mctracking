// @ts-nocheck
/** Audit round 7, chunk b4: transcripts of the described plays. `npx tsx <this file> R7a-001 …` plays some, without ids all. */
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
  'R7b-004'() {
    const s = new S('R7b-004', [{ command: ['Ingris Stingerquill'], battlefield: n(7, 'Mountain'), hand: ['Agate Instigator', 'Sokenzan, Crucible of Defiance'] }, {}], { turn: 8 });
    cmd(s); const ai = inz(s, 'Agate Instigator', 'hand'), so = inz(s, 'Sokenzan, Crucible of Defiance', 'hand'); costs(s, ai); costs(s, ai, 0, { offspring: true }); cast(s, ai, 0, n(4, 'Mountain'), [], { offspring: true }); lands(s); res(s, 'Instigator resolved'); res(s, 'offspring trigger resolved'); all(s); each(s, 'Instigator trigger resolved', [], () => lives(s));
    abs(s, so); use(s, so, other, 0, n(3, 'Mountain'), [], { zone: 'hand' }); s.show('channel activated'); lands(s); zone(s, 'graveyard'); res(s, 'channel resolved'); s.show('triggers'); each(s, 'Instigator trigger resolved', [], () => lives(s)); all(s); zone(s, 'graveyard'); s.note(`land plays this turn: ${s.t.players[0].landsPlayedThisTurn ?? s.t.landsPlayed ?? 'see the table'}`);
  },
  'R7b-008'() {
    const s = new S('R7b-008', [{ battlefield: ['Forgotten Ancient', ...n(7, 'Forest'), ...n(2, 'Swamp')], hand: ["Rishkar's Expertise", 'Void Beckoner', 'Llanowar Elves'], library: n(5, 'Forest') }, {}], { turn: 8 });
    const fa = bf(s, 'Forgotten Ancient'), vb = inz(s, 'Void Beckoner', 'hand'), le = inz(s, 'Llanowar Elves', 'hand'), yes = [[/counter/i, true, 0]]; counters(s, fa, '+1/+1', 3); ch(s, fa); cast(s, "Rishkar's Expertise", 0, n(6, 'Forest')); res(s, 'Ancient trigger resolved', yes); ch(s, fa);
    res(s, 'Expertise resolved', [[/cast|without paying/i, firstOf(s, vb, le), 0, true]]); cntHands(s); zone(s, 'hand'); lands(s); s.show('Elves cast'); res(s, 'Ancient trigger resolved', yes); ch(s, fa); res(s, 'Elves resolved'); cntHands(s);
    abs(s, vb); use(s, vb, kw('cycling'), 0, ['Forest', ...n(2, 'Swamp')], [[/target/i, these(s, fa), 0]], { zone: 'hand' }); s.show('cycled'); lands(s); each(s, 'resolved', [[/target/i, these(s, fa), 0]], () => { ch(s, fa); cntHands(s); }); zone(s, 'hand'); zone(s, 'graveyard');
  },
  'R7b-012'() {
    const s = new S('R7b-012', [{ battlefield: ['Lab Ox', ...n(6, 'Forest'), ...n(3, 'Mountain')], hand: ['Mutagen Man, Living Ooze', 'Seize the Day'] }, {}], { turn: 8 });
    const ox = bf(s, 'Lab Ox'), mm = inz(s, 'Mutagen Man, Living Ooze', 'hand'), T = [[/target/i, these(s, ox), 0]]; costs(s, mm, 0, { x: 3 }); cast(s, mm, 0, n(5, 'Forest'), [], { x: 3 }); lands(s); res(s, 'Mutagen Man resolved'); ch(s, mm); res(s, 'its trigger resolved'); many(s, 'Mutagen'); const [m1, m2, m3] = perms(s, 'Mutagen'); abs(s, m1);
    use(s, m1, other, 0, [], T); s.show('first Mutagen activated'); lands(s); res(s, 'first Mutagen resolved'); ch(s, ox); att(s, [ox]); blk(s); dmg(s); next(s, 'main2'); const sd = inz(s, 'Seize the Day', 'hand'); costs(s, sd); cast(s, sd, 0, ['Forest', ...n(3, 'Mountain')], T); lands(s); res(s, 'Seize the Day resolved'); ch(s, ox); zone(s, 'graveyard'); costs(s, sd); offered(s, sd);
    use(s, m2, other, 0, [], T); res(s, 'second Mutagen resolved'); ch(s, ox); att(s, [ox]); attempt(s, 'the third Mutagen token in the declare attackers step', () => use(s, m3, other, 0, [], T)); blk(s); dmg(s); next(s, 'main2'); use(s, m3, other, 0, [], T); res(s, 'third Mutagen resolved'); ch(s, ox); zone(s, 'graveyard'); who(s);
  },
  'R7b-016'() {
    const s = new S('R7b-016', [{ battlefield: ['Starfield Mystic', ...n(5, 'Plains'), 'Forest'], hand: ['Hallowed Haunting', "Sythis, Harvest's Hand", 'Spirited Companion'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const hh = inz(s, 'Hallowed Haunting', 'hand'), sy = inz(s, "Sythis, Harvest's Hand", 'hand'), sc = inz(s, 'Spirited Companion', 'hand'); for (const i of [hh, sy, sc]) costs(s, i); cast(s, hh, 0, n(3, 'Plains')); s.show('Haunting cast'); res(s, 'Haunting resolved'); many(s, 'Spirit Cleric'); cast(s, sy, 0, ['Forest', 'Plains']); s.show('Sythis cast'); each(s, 'resolved', [], () => { lives(s); cntHands(s); }); many(s, 'Spirit Cleric');
    order(s, /Haunting/, /Sythis/); cast(s, sc, 0, ['Plains']); s.show('Companion cast'); lands(s); each(s, 'resolved', [], () => { lives(s); cntHands(s); }); all(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, sy, 1]]); res(s, 'Kill resolved'); s.show('trigger'); each(s, 'resolved'); all(s); lives(s); cntHands(s);
  },
  'R7b-020'() {
    const s = new S('R7b-020', [{ battlefield: ['Lab Ox', ...n(6, 'Forest'), ...n(3, 'Swamp')], hand: ["Rishkar's Expertise", 'Inscription of Abundance'], library: n(3, 'Forest') }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const ox = bf(s, 'Lab Ox'), oo = bf(s, 'Lab Ox', 1), ia = inz(s, 'Inscription of Abundance', 'hand'); cast(s, "Rishkar's Expertise", 0, [...n(4, 'Forest'), ...n(2, 'Swamp')]); let t = 0;
    res(s, 'Expertise resolved', [[/kick/i, true, 0, true], [/choose 0 to 3 for/i, { modes: [0, 1, 2] }, 0, true], [/target/i, (q) => { const l = q.among ?? []; s.note(`runner: target question ${t + 1}, offered: ${l.map((i) => s.label(i)).join(', ')}`); t++; return l.includes('p0') ? ['p0'] : l.includes(ox) ? [ox] : [oo]; }, 0, true], [/without paying|cast/i, these(s, ia), 0, true]]);
    cntHands(s); lands(s); s.show('Inscription on the stack'); zone(s, 'graveyard'); ch(s, ox); res(s, 'Inscription resolved'); lives(s); ch(s, ox); ch(s, oo); zones(s, 'graveyard');
  },
  'R7b-024'() {
    const s = new S('R7b-024', [{ battlefield: ['Szarel, Genesis Shepherd', ...n(3, 'Forest')], hand: ['Traveling Chocobo'], graveyard: ['Maestros Theater'], library: ['Forest', 'Swamp'] }, {}], { turn: 8 });
    const sz = bf(s, 'Szarel, Genesis Shepherd'), tc = inz(s, 'Traveling Chocobo', 'hand'), mt = inz(s, 'Maestros Theater', 'graveyard'), top = s.t.players[0].zones.library[0]; costs(s, tc); cast(s, tc, 0, n(3, 'Forest')); res(s, 'Chocobo resolved'); offered(s, mt); topSeen(s, 0); landNow(s, mt); s.show('Theater played'); res(s, 'first enters trigger resolved', [[/target/i, these(s, tc), 0]]); s.show('after the sacrifice');
    each(s, 'resolved', [], () => { lives(s); ch(s, tc); }); lands(s); lib(s, 0, 4); zone(s, 'graveyard'); const t2 = s.t.players[0].zones.library.find((i) => s.name(i) === 'Forest'); s.note(`runner: the search shuffled the library; its top card is ${s.name(s.t.players[0].zones.library[0])}`); attempt(s, `playing the top card of the library (${s.name(s.t.players[0].zones.library[0])})`, () => landNow(s, s.name(s.t.players[0].zones.library[0]) === 'Forest' ? s.t.players[0].zones.library[0] : t2));
  },
  'R7b-028'() {
    const s = new S('R7b-028', [{ command: ['Ozai, the Phoenix King'], battlefield: ['Lab Dragon', ...n(2, 'Mountain')], hand: ['The Last Agni Kai', 'Ragavan, Nimble Pilferer'] }, { battlefield: ['Lab Ox'], library: ['Llanowar Elves'] }], { turn: 8 });
    const dr = bf(s, 'Lab Dragon'), ox = bf(s, 'Lab Ox', 1), ra = inz(s, 'Ragavan, Nimble Pilferer', 'hand'), le = s.t.players[1].zones.library[0]; cast(s, 'The Last Agni Kai', 0, n(2, 'Mountain'), [[/target.*you control|creature you control/i, these(s, dr), 0], [/target/i, these(s, ox), 0]]); res(s, 'Agni Kai resolved'); float(s); ch(s, dr); zones(s, 'graveyard'); costs(s, ra);
    cast(s, ra, 0, [], [], { alt: 'dash' }); float(s); lands(s); res(s, 'Ragavan resolved'); ch(s, ra); att(s, [ra]); blk(s); dmg(s); res(s, 'Ragavan trigger resolved'); many(s, 'Treasure'); zones(s, 'exile'); next(s, 'main2'); costs(s, le); offered(s, le); const tr = bf(s, 'Treasure'); cast(s, le, 0, [`${tr}:G`], [], {}, 'exile'); s.show('Elves cast'); res(s, 'Elves resolved'); ch(s, bf(s, 'Llanowar Elves'));
    next(s, 'end'); s.show('end step'); each(s, 'end step trigger resolved'); zone(s, 'hand'); all(s); goto_(s, 9, 'upkeep'); all(s);
  },
  'R7b-032'() {
    const s = new S('R7b-032', [{ battlefield: ['Elderfang Venom', ...n(3, 'Lab Elf')] }, { battlefield: ['Lab Ox', 'Lab Dragon', 'Lab Bear'] }], { turn: 8 });
    const [A, B, C] = perms(s, 'Lab Elf'), ox = bf(s, 'Lab Ox', 1), dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 1); att(s, [A, B]); ch(s, A); ch(s, C); blk(s, [[ox, A], [dr, B]]); dmg(s); s.show('triggers'); each(s, 'resolved', [], () => lives(s)); zones(s, 'graveyard'); goto_(s, 9, 'main1'); att(s, [be], 0); blk(s, [[C, be]]); ch(s, C); dmg(s); each(s, 'resolved', [], () => lives(s)); ch(s, be); zones(s, 'graveyard');
  },
  'R7b-036'() {
    const s = new S('R7b-036', [{ battlefield: ["Sazh's Chocobo"], hand: ['Commercial District'], library: ['Forest'] }, {}, { battlefield: ['Mountain'], hand: ['Lab Bolt'] }], { turn: 9 });
    const sc = bf(s, "Sazh's Chocobo"), cd = inz(s, 'Commercial District', 'hand'); order(s, /surveil/i, /Chocobo/); landNow(s, cd); ch(s, cd); s.show('District played'); res(s, 'Chocobo trigger resolved'); ch(s, sc); cast(s, 'Lab Bolt', 2, ['Mountain'], [[/target/i, sc, 2]]); res(s, 'Bolt resolved'); ch(s, sc); res(s, 'surveil trigger resolved', [[/surveil|graveyard/i, (q) => { s.note(`runner: the question goes to ${nm(s, s.snap.pending.seat)} (${q.kind})`); return sendDown(q); }, 0]]); zone(s, 'graveyard'); lib(s, 0, 2); ch(s, sc); s.show('after it');
  },
  'R7b-040'() {
    const s = new S('R7b-040', [{ command: ['Fynn, the Fangbearer'], battlefield: ['Lab Bear', ...n(4, 'Forest')], hand: ["Tyvar's Stand"] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}], { turn: 9 });
    const fy = cmd(s), be = bf(s, 'Lab Bear'); att(s, [[fy, 1], [be, 2]]); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, fy, 1]]); cast(s, "Tyvar's Stand", 0, n(4, 'Forest'), [[/target/i, fy, 0]], { x: 3 }); lands(s); res(s, 'Stand resolved'); ch(s, fy); res(s, 'Kill resolved'); zones(s, 'graveyard'); ch(s, fy); combat(s); blk(s); dmg(s); s.show('triggers'); each(s, 'resolved'); people(s);
  },
  'R7b-044'() {
    const s = new S('R7b-044', [{ command: ['Raph & Mikey, Troublemakers'], battlefield: [...n(4, 'Forest'), ...n(3, 'Mountain')], library: ['Forest', 'Sol Ring', 'Etali, Primal Storm', 'Mountain'] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const rm = s.t.players[0].zones.command[0], ox = bf(s, 'Lab Ox', 1); costs(s, rm); cast(s, rm, 0, [...n(4, 'Forest'), ...n(3, 'Mountain')], [], {}, 'command'); lands(s); res(s, 'Raph & Mikey resolved'); ch(s, rm); att(s, [rm]); res(s, 'attack trigger resolved'); s.show('stack'); zones(s, 'exile'); combat(s); all(s); lib(s, 0, 3); blk(s, [[ox, rm]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Ox': 3 }), 0]]); people(s); ch(s, rm); zones(s, 'graveyard');
  },
  'R7b-048'() {
    const s = new S('R7b-048', [{ battlefield: ['Zulaport Cutthroat', 'Lab Ox', ...n(4, 'Swamp'), ...n(3, 'Mountain')], hand: ['Blood Money'] }, { battlefield: ['Lab Bear', 'Lab Dragon'] }], { turn: 8 });
    plainTok(s, 'Spirit', [], 1, 1); all(s); cast(s, 'Blood Money', 0, [...n(4, 'Swamp'), ...n(3, 'Mountain')]); lands(s); res(s, 'Blood Money resolved'); s.show('triggers'); many(s, 'Treasure'); zones(s, 'graveyard'); each(s, 'Cutthroat trigger resolved', [], () => lives(s));
  },
  'R7b-052'() {
    const s = new S('R7b-052', [{ command: ['Toph, Hardheaded Teacher'], battlefield: ['Omashu City', ...n(5, 'Forest'), ...n(2, 'Mountain')], hand: ['Spinner of Souls'], library: ['Forest', 'Sol Ring', 'Eternal Witness', 'Mountain'] }, {}, {}], { turn: 9 });
    cmd(s); const oc = bf(s, 'Omashu City'); cast(s, 'Spinner of Souls', 0, n(3, 'Forest'), [[/target/i, these(s, oc), 0]]); s.show('Spinner cast'); res(s, 'Toph trigger resolved'); ch(s, oc); res(s, 'Spinner resolved'); order(s, /^Omashu/, /^Spinner/); use(s, oc, other, 0, [...n(2, 'Forest'), ...n(2, 'Mountain')]); s.show('draw ability activated'); lands(s); zone(s, 'graveyard');
    res(s, 'Spinner trigger resolved', [[/reveal/i, true, 0]]); zone(s, 'hand'); lib(s, 0, 3); res(s, 'return trigger resolved'); ch(s, oc); res(s, 'draw ability resolved'); zone(s, 'hand'); lib(s, 0, 3);
  },
  'R7b-056'() {
    const s = new S('R7b-056', [{ command: ['Vihaan, Goldwaker'], battlefield: ['Laughing Jasper Flint', 'Zulaport Cutthroat', 'Professional Face-Breaker', ...n(2, 'Swamp')], library: ['Lab Relic', 'Swamp'] }, { library: ['Llanowar Elves', 'Forest'] }], { turn: 8 });
    const lj = bf(s, 'Laughing Jasper Flint'), pf = bf(s, 'Professional Face-Breaker'), [le, fo] = s.t.players[1].zones.library; order(s); W(s, [[/target/i, 'p1', 0]], () => fromEnd(s, 8, 0, 'upkeep')); s.show('upkeep'); res(s, 'Jasper Flint trigger resolved'); zones(s, 'exile'); goto_(s, 8, 'main1'); costs(s, le); offered(s, fo); cast(s, le, 0, ['Swamp'], [], {}, 'exile'); lands(s); res(s, 'Elves resolved'); ch(s, bf(s, 'Llanowar Elves'));
    attempt(s, 'playing the exiled Forest', () => landNow(s, fo)); att(s, [lj, pf]); blk(s); dmg(s); s.show('triggers'); each(s, 'resolved'); many(s, 'Treasure'); next(s, 'main2'); float(s); use(s, pf, other, 0, [], [[/sacrifice/i, these(s, bf(s, 'Treasure')), 0]]); float(s); res(s, 'Face-Breaker ability resolved'); zone(s, 'exile'); const sw = inz(s, 'Swamp', 'exile'); landNow(s, sw); lands(s);
  },
  'R7b-060'() {
    const s = new S('R7b-060', [{ command: ['Skullbriar, the Walking Grave'], battlefield: [...n(4, 'Swamp'), ...n(3, 'Forest')], hand: ['Duskfang Mentor'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}], { turn: 9 });
    const sk = cmd(s), dm = inz(s, 'Duskfang Mentor', 'hand'); cast(s, dm, 0, n(3, 'Swamp')); res(s, 'Mentor resolved', [[/target/i, these(s, sk), 0]]); res(s, 'Mentor trigger resolved'); ch(s, sk); ch(s, dm); attempt(s, "the Mentor's tap ability", () => use(s, dm, other, 0, ['Swamp', 'Forest'])); att(s, [[sk, 2]]); blk(s); dmg(s); res(s, 'Skullbriar trigger resolved'); ch(s, sk); next(s, 'main2');
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, sk, 1]]); res(s, 'Kill resolved', [ZONE]); zone(s, 'graveyard'); zone(s, 'command'); costs(s, sk); cast(s, sk, 0, ['Swamp', ...n(3, 'Forest')], [], {}, 'command'); lands(s); res(s, 'Skullbriar resolved'); ch(s, sk); lives(s);
  },
  'R7b-064'() {
    const s = new S('R7b-064', [{ command: ['Atla Palani, Nest Tender'], battlefield: ['Aura Shards', ...n(5, 'Forest'), 'Plains'], hand: ['Llanowar Elves', 'Elvish Archdruid'] }, { battlefield: ['Lab Relic'] }, { battlefield: ['Lab Shrine'] }], { turn: 9 });
    const at = cmd(s), as_ = bf(s, 'Aura Shards'), re = bf(s, 'Lab Relic', 1), sh = bf(s, 'Lab Shrine', 2); cast(s, 'Llanowar Elves', 0, ['Forest']); res(s, 'Elves resolved', [[/target/i, these(s, re), 0]]); s.show('Shards trigger'); res(s, 'Shards trigger resolved', [[/destroy/i, true, 0]]); zones(s, 'graveyard'); use(s, at, other, 0, ['Plains', 'Forest']); res(s, 'Atla ability resolved', [[/target/i, these(s, sh), 0]]); res(s, 'Shards trigger resolved', [[/destroy/i, true, 0]]); zones(s, 'graveyard');
    cast(s, 'Elvish Archdruid', 0, n(3, 'Forest')); res(s, 'Archdruid resolved', [[/target/i, these(s, as_), 0]]); s.show('third Shards trigger'); res(s, 'third Shards trigger resolved', [[/destroy/i, false, 0]]); all(s); zones(s, 'graveyard');
  },
  'R7b-068'() {
    const s = new S('R7b-068', [{ command: ['Tyvar the Bellicose'], battlefield: ['Elvish Harbinger', 'Primal Rage'], hand: ['Llanowar Elves'] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const ty = cmd(s), eh = bf(s, 'Elvish Harbinger'), ox = bf(s, 'Lab Ox', 1); abs(s, eh); use(s, eh, mana, 0, [], [], { color: 'G' }); float(s); s.show('mana made'); res(s, 'counter trigger resolved'); ch(s, eh); float(s); cast(s, 'Llanowar Elves', 0, []); float(s); res(s, 'Elves resolved'); att(s, [ty]); res(s, 'Tyvar trigger resolved'); ch(s, ty); blk(s, [[ox, ty]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Ox': 1 }), 0]]); people(s); ch(s, ty); zones(s, 'graveyard');
  },
  'R7b-072'() {
    const s = new S('R7b-072', [{ command: ['Toph, Greatest Earthbender'], battlefield: ['Branching Evolution', 'Spelunking', 'Sphere Grid', ...n(3, 'Forest'), ...n(2, 'Mountain')] }, { battlefield: ['Lab Ox', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], { turn: 8 });
    const to = s.t.players[0].zones.command[0], F = perms(s, 'Forest'), ox = bf(s, 'Lab Ox', 1), f = F[2]; costs(s, to); cast(s, to, 0, [F[0], F[1], ...n(2, 'Mountain')], [], {}, 'command'); res(s, 'Toph resolved', [[/target/i, these(s, f), 0]]); res(s, 'earthbend resolved'); ch(s, f); att(s, [f]); blk(s, [[ox, f]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Ox': 3 }), 0]]); zones(s, 'graveyard'); res(s, 'Sphere Grid trigger resolved'); ch(s, f);
    dmg(s); res(s, 'Sphere Grid trigger resolved'); ch(s, f); next(s, 'main2'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, f, 1]]); res(s, 'Kill resolved'); s.show('return trigger'); zone(s, 'graveyard'); res(s, 'return trigger resolved'); ch(s, f); lands(s);
  },
  'R7b-076'() {
    const s = new S('R7b-076', [{ battlefield: ['Mondrak, Glory Dominus', 'Smothering Tithe', 'Plains'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const mo = bf(s, 'Mondrak, Glory Dominus'); fromEnd(s, 9, 1, 'draw'); s.show('draw step'); res(s, 'Tithe trigger resolved', [[/pay/i, false, 1]]); many(s, 'Treasure'); goto_(s, 9, 'main1'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, mo, 1]]); const T = perms(s, 'Treasure'); use(s, mo, other, 0, ['Plains'], [[/sacrifice/i, these(s, ...T), 0], [/life|pay which/i, opt(s, /life/i), 0, true]]); s.show('Mondrak activated'); lives(s); float(s); lands(s); many(s, 'Treasure');
    res(s, 'Mondrak ability resolved'); ch(s, mo); res(s, 'Kill resolved'); ch(s, mo); zones(s, 'graveyard'); goto_(s, 10, 'upkeep'); ch(s, mo);
  },
  'R7b-080'() {
    const s = new S('R7b-080', [{ command: ['Aerid Konstrari'], battlefield: ['Memnarch, the Warden', 'Mountain', ...n(4, 'Forest')], hand: ['Mjölnir, Hammer of Thor'] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const ae = cmd(s), me = bf(s, 'Memnarch, the Warden'), ox = bf(s, 'Lab Ox', 1), mj = inz(s, 'Mjölnir, Hammer of Thor', 'hand'); plainTok(s, 'Myr', [], 1, 1, 2, 'Artifact Creature'); all(s); cast(s, mj, 0, ['Mountain', ...n(3, 'Forest')]); res(s, 'Mjölnir resolved', [[/target/i, these(s, ox), 0]]); res(s, 'Mjölnir trigger resolved'); zones(s, 'graveyard'); abs(s, mj);
    attempt(s, 'equipping Memnarch', () => use(s, mj, kw('equip'), 0, ['Forest'], [[/target/i, these(s, me), 0]])); use(s, mj, kw('equip'), 0, ['Forest'], [[/target/i, these(s, ae), 0]]); lands(s); res(s, 'equip resolved'); ch(s, ae); ch(s, mj); att(s, [ae, me]); cntHands(s); res(s, 'Memnarch trigger resolved'); cntHands(s); blk(s); dmg(s); people(s); ch(s, ae);
  },
  'R7b-084'() {
    const s = new S('R7b-084', [{ battlefield: ['Mechanized Warfare', 'Agate Instigator', ...n(5, 'Mountain'), ...n(2, 'Swamp')], hand: ['Valakut Awakening // Valakut Stoneforge', 'Swamp', 'Swamp'], library: ['Lightning Axe', 'Captain Lannery Storm', 'Mountain'] }, { battlefield: ['Etali, Primal Storm'] }], { turn: 8 });
    const va = s.t.players[0].zones.hand[0], sw = s.t.players[0].zones.hand.slice(1), et = bf(s, 'Etali, Primal Storm', 1); cast(s, va, 0, ['Mountain', ...n(2, 'Swamp')]); res(s, 'Awakening resolved', [[/bottom/i, these(s, ...sw), 0]]); zone(s, 'hand'); lib(s, 0, 2); zone(s, 'graveyard'); offered(s, va); cast(s, 'Captain Lannery Storm', 0, n(3, 'Mountain')); res(s, 'Lannery Storm resolved'); res(s, 'Instigator trigger resolved'); lives(s);
    const ax = inz(s, 'Lightning Axe', 'hand'), mt = inz(s, 'Mountain', 'hand'); costs(s, ax); cast(s, ax, 0, ['Mountain'], [[/target/i, these(s, et), 0], [/pay which|additional|\{5\}/i, opt(s, /discard/i), 0], [/discard/i, these(s, mt), 0]]); s.show('Axe cast'); lands(s); zone(s, 'hand'); res(s, 'Axe resolved'); ch(s, et); zones(s, 'graveyard');
  },
  'R7b-088'() {
    const s = new S('R7b-088', [{ command: ['Yarus, Roar of the Old Gods'], battlefield: ['Skirk Alarmist', ...n(6, 'Forest')], hand: ['Temur War Shaman'], library: ['Hooded Hydra'] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const sa = bf(s, 'Skirk Alarmist'), hy = s.t.players[0].zones.library[0], ox = bf(s, 'Lab Ox', 1); cast(s, 'Temur War Shaman', 0, n(6, 'Forest')); res(s, 'War Shaman resolved'); res(s, 'manifest resolved'); ch(s, hy, 'the manifested card'); seenBy(s, hy, 1); use(s, sa, other, 0, [], [[/target/i, these(s, hy), 0]]); res(s, 'Alarmist ability resolved', [[/target/i, these(s, ox), 0]]); ch(s, hy); s.show('War Shaman trigger'); res(s, 'War Shaman trigger resolved', [[/fight/i, true, 0]]);
    ch(s, hy); zones(s, 'graveyard'); W(s, [], () => next(s, 'end')); s.show('end step'); each(s, 'resolved', [], () => zone(s, 'graveyard')); many(s, 'Snake');
  },
  'R7b-092'() {
    const s = new S('R7b-092', [{ command: ['Voja, Jaws of the Conclave'], battlefield: ['Shalai and Hallar', 'Branching Evolution'] }, {}], { turn: 8 });
    const vo = cmd(s), sh = bf(s, 'Shalai and Hallar'); att(s, [vo]); cntHands(s); W(s, [[/target/i, these(s, 'p1'), 0, true]], () => { res(s, 'Voja trigger resolved'); cntHands(s); ch(s, vo); ch(s, sh); s.show('triggers'); each(s, 'Shalai and Hallar trigger resolved', [], () => lives(s)); }); blk(s); dmg(s); people(s);
  },
  'R7b-096'() {
    const s = new S('R7b-096', [{ command: ['Tyvar the Bellicose'], battlefield: ['Dwynen, Gilt-Leaf Daen', 'Canopy Tactician', 'Lab Elf'] }, { battlefield: ['Lab Dragon'] }], { turn: 8 });
    const ty = cmd(s), dw = bf(s, 'Dwynen, Gilt-Leaf Daen'), ct = bf(s, 'Canopy Tactician'), el = bf(s, 'Lab Elf'), dr = bf(s, 'Lab Dragon', 1); all(s); use(s, ct, mana, 0, []); float(s); res(s, 'counter trigger resolved'); ch(s, ct); att(s, [ty, dw, el]); s.show('attack triggers'); each(s, 'resolved', [], () => lives(s)); all(s); blk(s, [[dr, dw]]); dmg(s); people(s); zones(s, 'graveyard'); all(s);
  },
  'R7b-100'() {
    const s = new S('R7b-100', [{ command: ['Beorn the Fierce'], battlefield: ['Lab Bear', 'Swiftfoot Boots', ...n(6, 'Forest')], hand: ['Ohran Frostfang'] }, { battlefield: ['Lab Ox', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], { turn: 8 });
    cmd(s); const of = inz(s, 'Ohran Frostfang', 'hand'), sb = bf(s, 'Swiftfoot Boots'), ox = bf(s, 'Lab Ox', 1); cast(s, of, 0, n(5, 'Forest')); res(s, 'Frostfang resolved'); use(s, sb, kw('equip'), 0, ['Forest'], [[/target/i, these(s, of), 0]]); res(s, 'equip resolved'); ch(s, of); next(s, 'beginning_of_combat', [[/target/i, these(s, of), 0]]); cntHands(s); res(s, 'Beorn trigger resolved'); cntHands(s); ch(s, of);
    att(s, [of]); ch(s, of); attempt(s, 'Lab Kill on Frostfang', () => cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, of), 1]])); blk(s, [[ox, of]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Ox': 1 }), 0]]); zones(s, 'graveyard'); res(s, 'draw trigger resolved'); cntHands(s); goto_(s, 9, 'upkeep'); ch(s, of);
  },
  'R7b-104'() {
    const s = new S('R7b-104', [{ command: ['Kaalia of the Vast'], battlefield: ['Lab Dragon', ...n(2, 'Mountain'), ...n(2, 'Plains')], hand: ['Flawless Maneuver', 'Boros Charm', 'Spirited Companion'] }, { battlefield: n(4, 'Swamp'), hand: n(2, 'Lab Kill') }], { turn: 8 });
    const ka = cmd(s), dr = bf(s, 'Lab Dragon'), fm = inz(s, 'Flawless Maneuver', 'hand'); att(s, [dr]); blk(s); cast(s, 'Boros Charm', 0, ['Mountain', 'Plains'], [[/choose 1 for|mode/i, { modes: [2] }, 0], [/target/i, these(s, dr), 0]]); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, dr, 1]]); costs(s, fm); cast(s, fm, 0, [], [], { free: true }); s.show('Maneuver cast'); lands(s); each(s, 'resolved', [], () => ch(s, dr)); dmg(s); dmg(s);
    next(s, 'main2'); cast(s, 'Spirited Companion', 0, ['Mountain', 'Plains']); res(s, 'Companion resolved'); res(s, 'Companion trigger resolved'); const sc = bf(s, 'Spirited Companion'); ch(s, sc); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, sc, 1]]); res(s, 'Kill resolved'); zones(s, 'graveyard'); ch(s, ka); ch(s, dr); goto_(s, 9, 'upkeep'); ch(s, ka);
  },
  'R7b-108'() {
    const s = new S('R7b-108', [{ command: ['Vihaan, Goldwaker'], battlefield: ["Caretaker's Talent", ...n(5, 'Mountain'), ...n(5, 'Plains')], hand: ['Rain of Riches'] }, {}], { turn: 8 });
    cmd(s); const ct = bf(s, "Caretaker's Talent"); abs(s, ct); const lv = (k) => list(s, ct).map((a, i) => [a, i]).filter(([a]) => other(a)).map(([, i]) => i)[k]; cast(s, 'Rain of Riches', 0, n(5, 'Mountain')); res(s, 'Rain resolved'); cntHands(s); res(s, 'Rain trigger resolved'); many(s, 'Treasure'); s.show('Talent trigger'); res(s, 'Talent trigger resolved'); cntHands(s);
    attempt(s, 'level 3 before level 2', () => use(s, ct, lv(1), 0, n(4, 'Plains'))); use(s, ct, lv(0), 0, ['Plains']); res(s, 'level 2 resolved', [[/target/i, these(s, bf(s, 'Treasure')), 0]]); res(s, 'its trigger resolved'); each(s, 'resolved'); many(s, 'Treasure'); cntHands(s); use(s, ct, lv(1), 0, n(4, 'Plains')); lands(s); res(s, 'level 3 resolved'); ch(s, ct); next(s, 'beginning_of_combat'); res(s, 'Vihaan trigger resolved', [[/Treasure/i, true, 0]]); many(s, 'Treasure');
    att(s, perms(s, 'Treasure')); many(s, 'Treasure'); blk(s); dmg(s); next(s, 'end'); many(s, 'Treasure'); goto_(s, 9, 'upkeep'); many(s, 'Treasure');
  },
  'R7b-112'() {
    const s = new S('R7b-112', [{ command: ['Captain Howler, Sea Scourge'], battlefield: ['Swiftfoot Boots', ...n(6, 'Island')], hand: ['Kiora, the Rising Tide', 'You Come to a River', 'Mountain'], graveyard: n(5, 'Lab Rite'), library: n(2, 'Mountain') }, { battlefield: ['Lab Ox', ...n(2, 'Island')], hand: ['Lab Bounce'] }], { turn: 8 });
    const ki = inz(s, 'Kiora, the Rising Tide', 'hand'), sb = bf(s, 'Swiftfoot Boots'), ox = bf(s, 'Lab Ox', 1); cast(s, ki, 0, n(3, 'Island')); res(s, 'Kiora resolved'); res(s, 'Kiora trigger resolved', [[/discard/i, (q) => (q.among ?? []).filter((i) => s.name(i) === 'Mountain').slice(0, 2), 0]]); zone(s, 'hand'); zone(s, 'graveyard'); use(s, sb, kw('equip'), 0, ['Island'], [[/target/i, these(s, ki), 0]]); res(s, 'equip resolved'); ch(s, ki);
    att(s, [ki]); s.show('attack trigger'); res(s, 'attack trigger resolved', [[/create|Scion/i, true, 0]]); ch(s, bf(s, 'Scion of the Deep')); cast(s, 'You Come to a River', 0, n(2, 'Island'), [[/choose 1 for|mode/i, { modes: [1] }, 0], [/target/i, these(s, ki), 0]]); s.show('River cast'); attempt(s, 'Lab Bounce on Kiora', () => cast(s, 'Lab Bounce', 1, n(2, 'Island'), [[/target/i, these(s, ki), 1]])); res(s, 'River resolved'); ch(s, ki); tryBlk(s, 'Lab Ox blocks Kiora', [[ox, ki]]); blk(s); dmg(s);
  },
  'R7b-116'() {
    const s = new S('R7b-116', [{ command: ['Esika, God of the Tree'], battlefield: ['Flowering of the White Tree', 'Lab Bear'] }, { battlefield: ['Lab Bear', 'Cankerbloom', ...n(2, 'Swamp'), 'Forest'], hand: ['Lab Kill'] }], { turn: 8 });
    const es = cmd(s), my = bf(s, 'Lab Bear'), ob = bf(s, 'Lab Bear', 1), cb = bf(s, 'Cankerbloom', 1), fw = bf(s, 'Flowering of the White Tree'); fromEnd(s, 9, 1, 'main1'); all(s); ch(s, ob); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, es, 1]]); s.show('ward trigger'); res(s, 'ward trigger resolved', [[/ward|pay/i, false, 1]]); zones(s, 'graveyard'); ch(s, es);
    att(s, [ob], 0); blk(s, [[my, ob]]); dmg(s); zones(s, 'graveyard'); ch(s, my); next(s, 'main2'); use(s, cb, other, 1, ['Forest'], [[/choose 1 for|mode/i, { modes: [1] }, 1], [/target/i, these(s, fw), 1]]); s.show('Cankerbloom activated'); res(s, 'Cankerbloom ability resolved'); all(s); zones(s, 'graveyard');
  },
  'R7b-120'() {
    const s = new S('R7b-120', [{ battlefield: ['Lab Bear', ...n(4, 'Mountain'), ...n(2, 'Forest')], hand: ['Terminal Velocity', 'Vaultborn Tyrant'] }, { battlefield: ['Lab Ox', 'Lab Dragon'] }], { turn: 8 });
    const vt = inz(s, 'Vaultborn Tyrant', 'hand'), ox = bf(s, 'Lab Ox', 1); cast(s, 'Terminal Velocity', 0, [...n(4, 'Mountain'), ...n(2, 'Forest')]); res(s, 'Terminal Velocity resolved', [[/battlefield|hand/i, these(s, vt), 0, true]]); ch(s, vt); abs(s, vt); res(s, 'Tyrant trigger resolved'); lives(s); cntHands(s); att(s, [vt]); blk(s, [[ox, vt]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Ox': 3 }), 0]]); order(s, /token/i, /damage/i); next(s, 'end'); s.show('end step');
    res(s, 'sacrifice trigger resolved'); s.show('its triggers'); each(s, 'resolved', [], () => { lives(s); cntHands(s); zones(s, 'graveyard'); }); const tk = bf(s, 'Vaultborn Tyrant'); ch(s, tk); if (tk) abs(s, tk); all(s);
  },
  'R7b-124'() {
    const s = new S('R7b-124', [{ battlefield: ['Cemetery Prowler', 'Forest'], hand: ['Ornithopter of Paradise', 'Llanowar Elves'] }, { battlefield: ['Lab Ox'], graveyard: ['Solemn Simulacrum', 'Lab Rite'] }], { turn: 8 });
    const cp = bf(s, 'Cemetery Prowler'), ss = inz(s, 'Solemn Simulacrum', 'graveyard', 1), ox = bf(s, 'Lab Ox', 1), oo = inz(s, 'Ornithopter of Paradise', 'hand'), le = inz(s, 'Llanowar Elves', 'hand'); costs(s, oo); att(s, [cp]); s.show('attack trigger'); res(s, 'attack trigger resolved', [[/exile|graveyard/i, these(s, ss), 0]]); zones(s, 'exile'); ch(s, cp); blk(s, [[ox, cp]]); dmg(s); ch(s, cp); zones(s, 'graveyard'); next(s, 'main2'); costs(s, oo); costs(s, le);
    cast(s, oo, 0, []); lands(s); res(s, 'Ornithopter resolved'); cast(s, le, 0, ['Forest']); lands(s); res(s, 'Elves resolved'); all(s);
  },
  'R7b-128'() {
    const s = new S('R7b-128', [{ command: ['Arcades, the Strategist'], battlefield: ['Chromatic Lantern', ...n(2, 'Forest')], hand: ['Wall of Tears'] }, { battlefield: ['Void Beckoner'] }], { turn: 8 });
    const [f1, f2] = perms(s, 'Forest'), wt = inz(s, 'Wall of Tears', 'hand'), vb = bf(s, 'Void Beckoner', 1); abs(s, f1); cast(s, wt, 0, [`${f1}:U`, f2]); lands(s); res(s, 'Wall resolved'); ch(s, wt); next(s, 'beginning_of_combat'); tryAtt(s, 'Wall of Tears attacks', [[wt, 1]]); goto_(s, 9, 'main1'); att(s, [vb], 0); blk(s, [[wt, vb]]); s.show('Wall trigger'); res(s, 'Wall trigger resolved'); ch(s, vb);
    dmg(s); zones(s, 'graveyard'); ch(s, vb); next(s, 'end_of_combat'); s.show('end of combat'); each(s, 'resolved'); ch(s, vb); zone(s, 'hand', 1);
  },
  'R7b-132'() {
    const s = new S('R7b-132', [{ command: ['Kaalia of the Vast'], battlefield: ['Valgavoth, Terror Eater', 'Avacyn, Angel of Hope'] }, { battlefield: ['Lab Ox', 'Lab Dragon', 'Plains'], hand: ['Swords to Plowshares'] }], { turn: 8 });
    const va = bf(s, 'Valgavoth, Terror Eater'), av = bf(s, 'Avacyn, Angel of Hope'), ox = bf(s, 'Lab Ox', 1), dr = bf(s, 'Lab Dragon', 1), sw = inz(s, 'Swords to Plowshares', 'hand', 1); att(s, [va, av]); cast(s, sw, 1, ['Plains'], [[/target/i, va, 1]]); s.show('ward trigger'); res(s, 'ward trigger resolved', [[/ward|sacrifice|pay/i, no, 1]]); s.show('after ward'); zones(s, 'graveyard'); zones(s, 'exile'); ch(s, va);
    blk(s, [[dr, va]]); dmg(s); zones(s, 'graveyard'); zones(s, 'exile'); next(s, 'main2'); costs(s, sw); offered(s, sw); cast(s, sw, 0, [], [[/target/i, ox, 0]], {}, 'exile'); s.show('Swords cast'); lives(s); res(s, 'Swords resolved'); lives(s); zones(s, 'graveyard'); zones(s, 'exile'); offered(s, sw);
  },
  'R7b-136'() {
    const s = new S('R7b-136', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Lab Ox', ...n(4, 'Forest'), ...n(3, 'Swamp')], hand: ['Titanoth Rex'], graveyard: ['Scavenged Brawler'] }, { battlefield: ['Lab Bear'] }], { turn: 8 });
    const sk = cmd(s), ox = bf(s, 'Lab Ox'), sb = inz(s, 'Scavenged Brawler', 'graveyard'), tr = inz(s, 'Titanoth Rex', 'hand'), be = bf(s, 'Lab Bear', 1); abs(s, sb); use(s, sb, other, 0, [...n(3, 'Swamp'), ...n(2, 'Forest')], [[/target|choose/i, these(s, sk), 0]], { zone: 'graveyard' }); s.show('Brawler activated'); zone(s, 'exile'); lands(s); res(s, 'Brawler ability resolved', [[/target|choose/i, these(s, sk), 0]]); ch(s, sk);
    att(s, [sk, ox]); tryBlk(s, 'Lab Bear blocks Skullbriar', [[be, sk]]); blk(s, [[be, ox]]); use(s, tr, kw('cycling'), 0, n(2, 'Forest'), [[/target/i, these(s, ox), 0]], { zone: 'hand' }); s.show('cycled'); each(s, 'resolved', [], () => { ch(s, ox); cntHands(s); }); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Bear': 2 }), 0]]); people(s); ch(s, sk); res(s, 'Skullbriar trigger resolved'); ch(s, sk); zones(s, 'graveyard');
  },
  'R7b-140'() {
    const s = new S('R7b-140', [{ command: ['Vihaan, Goldwaker'], battlefield: ['Ragavan, Nimble Pilferer', "Neyali, Suns' Vanguard"], library: ['Swamp'] }, { library: ['Llanowar Elves'] }], { turn: 8 });
    cmd(s); const ra = bf(s, 'Ragavan, Nimble Pilferer'), [tr] = tokenSet(s, 'Treasure'), le = s.t.players[1].zones.library[0]; next(s, 'beginning_of_combat'); res(s, 'Vihaan trigger resolved', [[/Treasure/i, true, 0]]); ch(s, tr); att(s, [ra, tr]); s.show('Neyali trigger'); res(s, 'Neyali trigger resolved'); zone(s, 'exile'); ch(s, tr); ch(s, ra); blk(s); dmg(s); s.show('after first damage'); dmg(s); each(s, 'resolved'); many(s, 'Treasure'); zones(s, 'exile'); lives(s); ch(s, ra); next(s, 'main2');
    const sw = inz(s, 'Swamp', 'exile'); offered(s, sw); landNow(s, sw); lands(s); costs(s, le); offered(s, le); const nt = perms(s, 'Treasure').find((i) => i !== tr); cast(s, le, 0, [`${nt}:G`], [], {}, 'exile'); s.show('Elves cast'); res(s, 'Elves resolved'); all(s);
  },
  'R7b-144'() {
    const s = new S('R7b-144', [{ battlefield: [...n(5, 'Mountain'), ...n(4, 'Forest')], hand: ['Etali, Primal Conqueror'], library: ['Forest', 'Blightsteel Colossus'] }, { battlefield: ['Lab Ox', 'Lab Dragon'], library: ['Llanowar Elves'] }], { turn: 8 });
    const et = inz(s, 'Etali, Primal Conqueror', 'hand'), bl = s.t.players[0].zones.library[1], ox = bf(s, 'Lab Ox', 1), dr = bf(s, 'Lab Dragon', 1); cast(s, et, 0, [...n(5, 'Mountain'), ...n(2, 'Forest')]); res(s, 'Etali resolved'); let c = 0; res(s, 'Etali trigger resolved', [[/cast/i, (q) => (c++ ? (q.kind === 'may' ? false : []) : these(s, bl)(q)), 0, true]]); zones(s, 'exile'); s.show('Blightsteel cast'); lands(s); res(s, 'Blightsteel resolved'); ch(s, bl); goto_(s, 10, 'main1'); lands(s); abs(s, et);
    use(s, et, other, 0, [...n(5, 'Mountain'), ...n(4, 'Forest')], [[/life|pay which/i, opt(s, /life/i), 0, true]]); lives(s); lands(s); res(s, 'transform resolved'); ch(s, et); att(s, [et, bl]); blk(s, [[ox, et], [dr, bl]]); dmg(s, [[/divide Etali/i, dv(s, { 'Lab Ox': 3 }), 0], [/divide Blightsteel/i, dv(s, { 'Lab Dragon': 5 }), 0]]); people(s); zones(s, 'graveyard'); ch(s, dr); s.show('Etali trigger'); res(s, 'Etali trigger resolved'); people(s); s.note(`lost: ${s.t.players.map((p) => `${p.name} ${!!p.lost}`).join(', ')}`);
  },
  'R7b-148'() {
    const s = new S('R7b-148', [{ command: ['Galadriel, Light of Valinor'], battlefield: ['Lab Ox', 'Noble Hierarch', ...n(3, 'Plains')], hand: ['Restoration Angel'] }, {}, {}, {}], { turn: 8 });
    const ox = bf(s, 'Lab Ox'), nh = bf(s, 'Noble Hierarch'); att(s, [[ox, 2]]); s.show('exalted trigger'); cast(s, 'Restoration Angel', 0, [`${nh}:W`, ...n(3, 'Plains')]); lands(s); ch(s, nh); res(s, 'Angel resolved', [[/target/i, these(s, nh), 0]]); s.show('Angel trigger'); res(s, 'Angel trigger resolved', [[/exile/i, true, 0]]); s.show('stack'); const h2 = bf(s, 'Noble Hierarch'); ch(s, h2); attempt(s, 'tapping the returned Hierarch for mana', () => use(s, h2, mana, 0, [], [], { color: 'G' }));
    res(s, 'exalted trigger resolved'); ch(s, ox); blk(s); dmg(s);
  },
  'R7b-152'() {
    const s = new S('R7b-152', [{ command: ['Kambal, Profiteering Mayor'], battlefield: ['Ayara, First of Locthwain', 'Zulaport Cutthroat', ...n(4, 'Swamp'), ...n(2, 'Plains')], hand: ['Soul Partition'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const ay = bf(s, 'Ayara, First of Locthwain'), zc = bf(s, 'Zulaport Cutthroat'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, ay, 1]]); use(s, ay, other, 0, [], [[/sacrifice/i, these(s, zc), 0]]); s.show('Ayara activated'); res(s, 'Cutthroat trigger resolved'); lives(s); res(s, 'Ayara ability resolved'); cntHands(s); cast(s, 'Soul Partition', 0, n(2, 'Plains'), [[/target/i, these(s, ay), 0]]); res(s, 'Partition resolved'); zone(s, 'exile'); s.show('stack'); res(s, 'Kill resolved'); zones(s, 'graveyard');
    costs(s, ay); offered(s, ay); cast(s, ay, 0, n(3, 'Swamp'), [], {}, 'exile'); lands(s); res(s, 'Ayara resolved'); res(s, 'Ayara trigger resolved'); lives(s); ch(s, ay); plainTok(s, 'Rat', ['B'], 1, 1); s.note('runner: a black 1/1 token is put there by set-up so that the next try has something to sacrifice'); attempt(s, "Ayara's tap ability", () => use(s, ay, other, 0, [], [[/sacrifice/i, these(s, bf(s, 'Rat')), 0]]));
  },
  'R7b-156'() {
    const s = new S('R7b-156', [{ command: ['Goro-Goro and Satoru'], battlefield: ['Lab Ox', 'Lab Bear', ...n(2, 'Mountain')], hand: ['Curse of Opulence', 'Final Fortune'] }, {}], { turn: 8 });
    const ox = bf(s, 'Lab Ox'), be = bf(s, 'Lab Bear'); cast(s, 'Curse of Opulence', 0, ['Mountain'], [[/enchant|target/i, 'p1', 0]]); res(s, 'Curse resolved', [[/enchant|target|attach/i, 'p1', 0]]); ch(s, bf(s, 'Curse of Opulence')); att(s, [ox, be]); s.show('Curse trigger'); each(s, 'Curse trigger resolved'); many(s, 'Gold'); many(s, 'Gold', 1); blk(s); dmg(s); next(s, 'main2'); const g = bf(s, 'Gold'); abs(s, g); cast(s, 'Final Fortune', 0, ['Mountain', `${g}:R`]); lands(s); res(s, 'Fortune resolved'); next(s, 'end'); s.show('end step of this turn');
    goto_(s, 9, 'main1'); cntHands(s); lands(s); att(s, [ox, be]); each(s, 'Curse trigger resolved'); many(s, 'Gold'); blk(s); dmg(s); next(s, 'end'); s.show('end step of the extra turn'); res(s, 'trigger resolved'); s.note(`lost: ${s.t.players.map((p) => `${p.name} ${!!p.lost}`).join(', ')}`); lives(s); who(s);
  },
  'R7b-160'() {
    const s = new S('R7b-160', [{ command: ['Captain Howler, Sea Scourge'], battlefield: n(5, 'Mountain'), hand: ['Underworld Breach', 'Thrill of Possibility', 'Lightning Axe'], graveyard: ['Island', 'Mountain'], library: ['Island', 'Mountain'] }, { battlefield: ['Lab Dragon'] }, {}], { turn: 9 });
    const ax = inz(s, 'Lightning Axe', 'hand'), th = inz(s, 'Thrill of Possibility', 'hand'), [gi, gm] = s.t.players[0].zones.graveyard, [li] = s.t.players[0].zones.library, dr = bf(s, 'Lab Dragon', 1); cast(s, 'Underworld Breach', 0, n(2, 'Mountain')); res(s, 'Breach resolved'); cast(s, th, 0, n(2, 'Mountain'), [[/discard/i, these(s, ax), 0]]); s.show('Thrill cast'); zone(s, 'graveyard'); res(s, 'Thrill resolved'); zone(s, 'hand'); zone(s, 'graveyard'); next(s, 'end'); s.show('end step'); costs(s, ax);
    cast(s, ax, 0, ['Mountain'], [[/pay which/i, opt(s, /discard/i), 0], [/target/i, these(s, dr), 0], [/exile/i, these(s, gi, gm, th), 0], [/discard/i, these(s, li), 0]], { alt: 'escape' }, 'graveyard'); s.show('Axe cast'); lands(s); zones(s, 'graveyard'); zone(s, 'exile'); zone(s, 'hand'); each(s, 'resolved'); zones(s, 'graveyard'); zone(s, 'exile'); zone(s, 'hand'); all(s);
  },
  'R7b-164'() {
    const s = new S('R7b-164', [{ battlefield: ['Lab Ox', 'Lab Dragon', 'Lab Relic', ...n(2, 'Forest')], hand: ['Heroic Intervention'] }, { battlefield: ['Lab Bear', ...n(4, 'Swamp'), ...n(2, 'Plains'), ...n(2, 'Island')], hand: ['Lab Wrath', 'Lab Exile', 'Lab Bounce'] }], { turn: 8 });
    const ox = bf(s, 'Lab Ox'), dr = bf(s, 'Lab Dragon'), re = bf(s, 'Lab Relic'), fo = bf(s, 'Forest'); fromEnd(s, 9, 1, 'main1'); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); cast(s, 'Heroic Intervention', 0, n(2, 'Forest')); cast(s, 'Lab Exile', 1, n(2, 'Plains'), [[/target/i, ox, 1]]); s.show('all cast'); res(s, 'Exile resolved'); zones(s, 'exile'); res(s, 'Intervention resolved'); for (const i of [dr, re, fo]) ch(s, i); res(s, 'Wrath resolved'); zones(s, 'graveyard'); all(s);
    attempt(s, 'Lab Bounce on Lab Dragon', () => cast(s, 'Lab Bounce', 1, n(2, 'Island'), [[/target/i, these(s, dr), 1]])); next(s, 'end'); ch(s, dr); goto_(s, 10, 'upkeep'); for (const i of [dr, re, fo]) ch(s, i);
  },
  'R7b-168'() {
    const s = new S('R7b-168', [{ command: ['Fynn, the Fangbearer'], battlefield: ['Lab Ox', 'Key to the City', "Rogue's Passage", ...n(6, 'Forest')], hand: ['Biosynthic Burst', 'Forest'] }, { battlefield: ['Lab Dragon', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], { turn: 8 });
    const fy = cmd(s), ox = bf(s, 'Lab Ox'), key = bf(s, 'Key to the City'), rp = bf(s, "Rogue's Passage"), fo = inz(s, 'Forest', 'hand'), dr = bf(s, 'Lab Dragon', 1); use(s, key, other, 0, [], [[/target/i, these(s, fy), 0], [/discard/i, these(s, fo), 0]]); res(s, 'Key ability resolved'); use(s, rp, other, 0, n(4, 'Forest'), [[/target/i, these(s, ox), 0]]); res(s, 'Passage ability resolved'); lands(s); att(s, [fy, ox]); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, fy, 1]]);
    cast(s, 'Biosynthic Burst', 0, n(2, 'Forest'), [[/target/i, these(s, fy), 0]]); res(s, 'Burst resolved'); ch(s, fy); ch(s, key); s.show('stack'); res(s, 'Kill resolved'); ch(s, fy); combat(s); tryBlk(s, 'Lab Dragon blocks Fynn', [[dr, fy]]); tryBlk(s, 'Lab Dragon blocks Lab Ox', [[dr, ox]]); blk(s); dmg(s); s.show('triggers'); each(s, 'resolved'); people(s);
    goto_(s, 10, 'upkeep'); ch(s, key); s.show('your upkeep'); cntHands(s); res(s, 'Key trigger resolved', [[/pay/i, true, 0]]); cntHands(s); lands(s);
  },
  'R7b-172'() {
    const s = new S('R7b-172', [{ command: ['Captain Kirk, Boldly Going'], battlefield: ["M'Ress, Crew Coordinator", 'Forest', 'Island'], hand: ['Plains', 'Growth Spiral'], library: ['Plains'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const mr = bf(s, "M'Ress, Crew Coordinator"), p1 = inz(s, 'Plains', 'hand'), p2 = s.t.players[0].zones.library[0]; landNow(s, p1); res(s, "M'Ress trigger resolved"); many(s, 'Officer'); cast(s, 'Growth Spiral', 0, ['Forest', 'Island']); res(s, 'Spiral resolved', [[/battlefield|land/i, these(s, p2), 0, true]]); lands(s); s.show("second M'Ress trigger"); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, mr, 1]]); res(s, 'Kill resolved'); zone(s, 'graveyard'); res(s, 'trigger resolved'); many(s, 'Officer');
  },
  'R7b-176'() {
    const s = new S('R7b-176', [{ command: ['Hearthhull, the Worldseed'], battlefield: ['Szarel, Genesis Shepherd', ...n(5, 'Swamp')], hand: ['Baleful Mastery', 'Takenuma, Abandoned Mire'], library: ['Eternal Witness', 'Forest', 'Swamp'] }, { battlefield: ['Lab Dragon'] }], { turn: 8 });
    const bm = inz(s, 'Baleful Mastery', 'hand'), ta = inz(s, 'Takenuma, Abandoned Mire', 'hand'), ew = s.t.players[0].zones.library[0], dr = bf(s, 'Lab Dragon', 1); costs(s, bm); const alt = altCosts(view(s), s.behaviourOf, 0, bm)[0]?.alt; cast(s, bm, 0, n(2, 'Swamp'), [[/target/i, these(s, dr), 0]], { alt }); lands(s); cntHands(s); res(s, 'Mastery resolved'); cntHands(s); zones(s, 'exile');
    abs(s, ta); use(s, ta, other, 0, n(3, 'Swamp'), [], { zone: 'hand' }); s.show('channel activated'); lands(s); zone(s, 'graveyard'); res(s, 'channel resolved', [[/return|choose|hand/i, these(s, ew), 0, true]]); zone(s, 'hand'); zone(s, 'graveyard'); landNow(s, ta); lands(s); zone(s, 'hand'); zone(s, 'graveyard');
  },
  'R7b-180'() {
    const s = new S('R7b-180', [{ command: ['Toph, the First Metalbender'], battlefield: ['Solemn Simulacrum', 'The Legend of Kyoshi', ...n(3, 'Plains')], hand: n(3, 'Lab Rite'), library: ['Lab Rite', 'Forest'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}], { turn: 9 });
    cmd(s); const ss = bf(s, 'Solemn Simulacrum'), lk = like(s, 'The Legend of Kyoshi'); counters(s, lk, 'lore', 1); s.note('runner: the hand has three cards by set-up; the draw of the turn makes it the four of the text'); W(s, [[/target/i, these(s, ss), 0]], () => fromEnd(s, 9, 0, 'main1')); cntHands(s); ch(s, lk); s.show('chapter II'); res(s, 'chapter II resolved', [[/target/i, these(s, ss), 0]]); ch(s, ss);
    order(s, /onto the battlefield/i, /draw/i); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, ss, 1]]); res(s, 'Kill resolved'); s.show('its triggers'); zone(s, 'graveyard'); res(s, 'draw trigger resolved', [[/draw/i, true, 0]]); cntHands(s); res(s, 'return trigger resolved'); ch(s, ss); res(s, 'Solemn enters trigger resolved', [[/search your library/i, (q) => { if (q.kind === 'may') return true; const l = q.among ?? q.cards ?? []; s.note(`runner: offered: ${l.map((i) => s.label(i)).join(', ')}`); return l.filter((i) => s.name(i) === 'Forest').slice(0, 1); }, 0, true]]); lands(s); ch(s, lk); who(s);
  },
  'R7b-184'() {
    const s = new S('R7b-184', [{ command: ['Toph, Hardheaded Teacher'], battlefield: ['Turntimber Sower', ...n(2, 'Forest'), 'Mountain'], hand: ['Skullclamp'] }, {}], { turn: 8 });
    cmd(s); const [fa, fb] = perms(s, 'Forest'), sc = inz(s, 'Skullclamp', 'hand'); cast(s, sc, 0, [fb], [[/target/i, these(s, fa), 0]]); s.show('Skullclamp cast'); res(s, 'Toph trigger resolved'); ch(s, fa); res(s, 'Skullclamp resolved'); order(s, /onto the battlefield/i, /Plant/i, /draw/i); use(s, sc, kw('equip'), 0, ['Mountain'], [[/target/i, these(s, fa), 0]]); res(s, 'equip resolved'); s.show('triggers'); zone(s, 'graveyard'); ch(s, sc); cntHands(s); each(s, 'resolved', [], () => { cntHands(s); many(s, 'Plant'); }); ch(s, fa); ch(s, sc); lands(s);
  },
  'R7b-188'() {
    const s = new S('R7b-188', [{ command: ['Toph, the First Metalbender'], battlefield: ['The Legend of Kyoshi', ...n(4, 'Forest'), ...n(2, 'Mountain')], hand: ['Bumi, Unleashed'] }, { battlefield: ['Lab Bear', ...n(3, 'Plains')], hand: ['Swords to Plowshares', 'Lab Exile'] }], { turn: 8 });
    const ak = like(s, 'The Legend of Kyoshi'); s.setup({ type: 'transform', seat: 0, iid: ak }); ch(s, ak, 'Avatar Kyoshi'); const F = perms(s, 'Forest'), f = F[3], be = bf(s, 'Lab Bear', 1), sw = inz(s, 'Swords to Plowshares', 'hand', 1); cast(s, 'Bumi, Unleashed', 0, [...F.slice(0, 3), ...n(2, 'Mountain')]); res(s, 'Bumi resolved', [[/target/i, these(s, f), 0]]); res(s, 'earthbend resolved'); ch(s, f); att(s, [f]);
    attempt(s, 'Swords on the Forest', () => cast(s, sw, 1, ['Plains'], [[/target/i, these(s, f), 1]])); blk(s, [[be, f]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Bear': 2 }), 0]]); zones(s, 'graveyard'); next(s, 'main2'); cast(s, sw, 1, ['Plains'], [[/target/i, these(s, ak), 1]]); res(s, 'Swords resolved'); lives(s); zones(s, 'exile'); s.note(`Kyoshi in exile: face ${s.t.cards[ak].faceIndex ?? 0}`); ch(s, f); cast(s, 'Lab Exile', 1, n(2, 'Plains'), [[/target/i, these(s, f), 1]]); res(s, 'Exile resolved'); s.show('return trigger'); zones(s, 'exile'); res(s, 'return trigger resolved'); ch(s, f);
  },
  'R7b-192'() {
    const s = new S('R7b-192', [{ command: ['Ozai, the Phoenix King'], battlefield: ['Generous Plunderer', 'Bloodletter of Aclazotz'] }, {}, { battlefield: ['Sol Ring'] }], { turn: 9 });
    const gp = bf(s, 'Generous Plunderer'), bl = bf(s, 'Bloodletter of Aclazotz'); fromEnd(s, 9, 0, 'upkeep'); s.show('upkeep trigger'); res(s, 'upkeep trigger resolved', [[/create a Treasure/i, true, 0], [/which opponent|target opponent\?/i, these(s, 'p2'), 0]]); s.show('follow-up trigger'); if (s.snap.stack.items.length) res(s, 'follow-up trigger resolved'); for (const k of [0, 1, 2]) many(s, 'Treasure', k); att(s, [[gp, 2], [bl, 1]]); res(s, 'Plunderer attack trigger resolved'); lives(s); blk(s); dmg(s);
  },
  'R7b-196'() {
    const s = new S('R7b-196', [{ command: ['Henzie "Toolbox" Torre'], battlefield: ['Terror of the Peaks', 'Vaultborn Tyrant', ...n(4, 'Swamp'), ...n(4, 'Mountain')], hand: ['Archon of Cruelty'] }, {}, { battlefield: ['Lab Bear', 'Lab Dragon'], hand: ['Lab Rite'] }], { turn: 9 });
    const be = bf(s, 'Lab Bear', 2); cast(s, 'Archon of Cruelty', 0, [...n(4, 'Swamp'), ...n(4, 'Mountain')]); cntHands(s); order(s, /^Terror/, /^Vaultborn/, /^Archon/); res(s, 'Archon resolved', [[/Archon of Cruelty: which opponent/i, these(s, 'p2'), 0], [/target for Terror/i, these(s, 'p1'), 0]]); s.show('three triggers'); each(s, 'resolved', [[/sacrifice/i, (q) => { s.note(`runner: ${nm(s, s.snap.pending.seat)} is asked`); return these(s, be)(q); }, undefined, true]], () => { lives(s); cntHands(s); }); zones(s, 'graveyard');
  },
  'R7b-200'() {
    const s = new S('R7b-200', [{ command: ['Toph, Hardheaded Teacher'], battlefield: ['Cankerbloom', ...n(10, 'Forest')], hand: ['Kozilek, the Broken Reality', 'Llanowar Elves', 'Forest', 'Mountain'] }, {}, { hand: ['Lab Rite'] }], { turn: 9 });
    cmd(s); const F = perms(s, 'Forest'), fa = F[0], cb = bf(s, 'Cankerbloom'), ko = inz(s, 'Kozilek, the Broken Reality', 'hand'), le = inz(s, 'Llanowar Elves', 'hand'), fo = inz(s, 'Forest', 'hand'), ri = s.t.players[2].zones.hand[0]; order(s, /^Kozilek/, /^Toph/); cast(s, ko, 0, F.slice(0, 9), [[/Kozilek.*which players/i, these(s, 'p0', 'p2'), 0], [/target.*Toph/i, these(s, fa), 0]]); s.show('Kozilek cast'); res(s, 'Toph trigger resolved'); ch(s, fa);
    cntHands(s); res(s, 'Kozilek trigger resolved', [[/manifest/i, (q) => { const l = q.among ?? []; s.note(`runner: offered: ${l.map((i) => s.label(i)).join(', ')}`); return [le, fo].filter((i) => l.includes(i)).slice(0, q.max ?? 1); }, 0, true], [/manifest/i, these(s, ri), 2, true]]); cntHands(s); for (const i of [le, fo, ri]) ch(s, i); res(s, 'Kozilek resolved'); for (const i of [le, fo, ri, fa, cb, ko]) ch(s, i); use(s, cb, other, 0, [F[9]], [[/choose 1 for|mode/i, { modes: [2] }, 0]]); s.show('Cankerbloom activated'); res(s, 'proliferate resolved', [[/proliferate/i, these(s, fa), 0]]); ch(s, fa);
  },
  'R7b-204'() {
    const s = new S('R7b-204', [{ command: ['Goro-Goro and Satoru'], battlefield: ['Gix, Yawgmoth Praetor', 'Lab Ox', 'Arcane Signet', ...n(5, 'Mountain')], hand: ['Vandalblast'] }, { battlefield: ['Wall of Junk', 'Lab Bear'] }, { battlefield: ['Lab Relic'] }, { battlefield: ['Sol Ring'] }], { turn: 8 });
    const gx = bf(s, 'Gix, Yawgmoth Praetor'), ox = bf(s, 'Lab Ox'), be = bf(s, 'Lab Bear', 1), vb = inz(s, 'Vandalblast', 'hand'), P = [[/pay/i, true, undefined, true]]; tapd(s, be); costs(s, vb); cast(s, vb, 0, n(5, 'Mountain'), [], { alt: 'overload' }); s.show('Vandalblast cast'); lands(s); res(s, 'Vandalblast resolved'); zones(s, 'graveyard'); all(s); att(s, [[gx, 1], [ox, 2]]); blk(s); dmg(s); s.show('Gix triggers'); res(s, 'first Gix trigger resolved', P); lives(s); cntHands(s); res(s, 'second Gix trigger resolved', P); lives(s); cntHands(s);
    goto_(s, 9, 'main1'); ch(s, be); cntHands(s); att(s, [[be, 2]], 2); blk(s); dmg(s); s.show('Gix trigger'); res(s, 'Gix trigger resolved', P); lives(s); cntHands(s);
  },
  'R7b-208'() {
    const s = new S('R7b-208', [{ command: ['Errant and Giada'], battlefield: ['Plains', 'Island'], hand: ['Air Nomad Legacy', 'Maestros Theater'], library: ['Lab Rite', 'Island'] }, { battlefield: n(5, 'Island'), hand: ['Wan Shi Tong, Librarian'] }], { turn: 8 });
    const eg = cmd(s), ws = inz(s, 'Wan Shi Tong, Librarian', 'hand', 1); cast(s, 'Air Nomad Legacy', 0, ['Plains', 'Island']); res(s, 'Legacy resolved'); res(s, 'Legacy trigger resolved'); many(s, 'Clue'); ch(s, eg); landNow(s, inz(s, 'Maestros Theater', 'hand')); res(s, 'Theater enters trigger resolved'); s.show('search trigger'); zone(s, 'graveyard'); cast(s, ws, 1, n(5, 'Island'), [], { x: 3 }); lands(s, 1); res(s, 'Wan Shi Tong resolved'); res(s, 'its enters trigger resolved'); ch(s, ws); cntHands(s);
    res(s, 'search trigger resolved', [[/search your library/i, (q) => { if (q.kind === 'may') return true; const l = q.among ?? q.cards ?? []; s.note(`runner: offered: ${l.map((i) => s.label(i)).join(', ')}`); return l.filter((i) => s.name(i) === 'Island').slice(0, 1); }, 0, true]]); lands(s); lives(s); cntHands(s); s.show('what triggers'); each(s, 'resolved', [], () => cntHands(s)); ch(s, ws); ch(s, eg);
  },
  'R7b-212'() {
    const s = new S('R7b-212', [{ command: ['Ozai, the Phoenix King'], battlefield: ['The Rise of Sozin', ...n(4, 'Swamp')] }, { battlefield: ['Lab Ox'], graveyard: ['Elvish Archdruid', 'Llanowar Elves', 'Vaultborn Tyrant', 'Sol Ring'] }], { turn: 8 });
    const so = like(s, 'The Rise of Sozin'), ox = bf(s, 'Lab Ox', 1), G = (x) => inz(s, x, 'graveyard', 1), ea = G('Elvish Archdruid'), le = G('Llanowar Elves'), vt = G('Vaultborn Tyrant'), sr = G('Sol Ring'); counters(s, so, 'lore', 2); fromEnd(s, 8, 0, 'main1'); ch(s, so); s.show('chapter III'); res(s, 'chapter III resolved'); ch(s, so); next(s, 'beginning_of_combat'); tryAtt(s, 'Fire Lord Sozin attacks', [[so, 1]]); goto_(s, 10, 'main1'); att(s, [so]); res(s, 'firebending resolved'); float(s);
    tryBlk(s, 'Lab Ox alone blocks Sozin', [[ox, so]]); blk(s); dmg(s); float(s); s.show('damage trigger'); const see = (q) => { const l = q.among ?? []; s.note(`runner: offered: ${l.map((i) => s.label(i)).join(', ')}`); for (const i of [vt, sr]) s.note(`runner: ${s.name(i)} is ${l.includes(i) ? '' : 'not '}among what is offered`); tryAns(s, 'Vaultborn Tyrant as the target', [vt]); return [ea, le].filter((i) => l.includes(i)); };
    res(s, 'damage trigger resolved', [[/pay \{X\}/i, (q) => { s.note(`runner: ${q.kind} ${q.max ?? ''}`); return q.kind === 'number' ? 4 : q.kind === 'pay' ? { x: 4, sources: s.sources(['Swamp'], 0) } : true; }, 0, true], [/choose .*target/i, see, 0]]); float(s); lands(s); s.show('follow-up trigger'); if (s.snap.stack.items.length) res(s, 'follow-up trigger resolved', [[/target/i, see, 0]]); for (const i of [ea, le]) ch(s, i); zone(s, 'graveyard', 1);
  },
  'R7b-216'() {
    const s = new S('R7b-216', [{ command: ['Marisi, Breaker of the Coil'], battlefield: ['Lab Ox', 'Lab Bear', ...n(3, 'Plains')], hand: ['Restoration Magic'] }, { battlefield: n(6, 'Swamp'), hand: ['Lab Kill', 'Lab Wrath'] }], { turn: 8 });
    const ox = bf(s, 'Lab Ox'), rm = inz(s, 'Restoration Magic', 'hand'); fromEnd(s, 9, 1, 'main1'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, ox, 1]]); costs(s, rm); const M = (k) => [[/choose 1 for|mode/i, { modes: [k] }, 0], [/target/i, these(s, ox), 0]]; short(s); attempt(s, 'Restoration Magic as Curaga with the 3 Plains', () => cast(s, rm, 0, n(3, 'Plains'), M(2))); cast(s, rm, 0, n(2, 'Plains'), M(1)); s.show('Cura cast'); lands(s); res(s, 'Cura resolved'); ch(s, ox); lives(s); res(s, 'Kill resolved'); zones(s, 'graveyard');
    cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); res(s, 'Wrath resolved'); zones(s, 'graveyard'); ch(s, ox); lands(s);
  },
  'R7b-220'() {
    const s = new S('R7b-220', [{ command: ['Henzie "Toolbox" Torre'], battlefield: ['Birthing Ritual', 'Llanowar Elves'], library: ['Forest', 'Eternal Witness', 'Zulaport Cutthroat', 'Vaultborn Tyrant', 'Swamp', 'Sol Ring', 'Mountain', 'Swamp'] }, {}], { turn: 8 });
    const el = bf(s, 'Llanowar Elves'), L = s.t.players[0].zones.library, ew = L[1], zc = L[2]; next(s, 'main2'); next(s, 'end'); s.show('end step');
    res(s, 'Ritual resolved', [[/sacrifice/i, these(s, el), 0, true], [/take up to/i, (q) => { const c = q.cards ?? []; const w = (x) => ({ top: [x], away: c.filter((i) => i !== x) }); s.note(`runner: shown: ${c.map((i) => s.label(i)).join(', ')}`); tryAns(s, 'Eternal Witness', w(ew)); return w(zc); }, 0, true]]); ch(s, zc); zone(s, 'graveyard'); lib(s, 0, 3); lives(s); s.show('after it'); goto_(s, 9, 'end'); s.show("Opp's end step"); who(s);
  },
});
