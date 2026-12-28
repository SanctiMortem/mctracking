// @ts-nocheck
/** Audit round 7, chunk c3: transcripts of the described plays. `npx tsx <this file> R7c-004 …` plays some, without ids all. */
import { Stage, play, STOCK, n, bf, perms, seenBy, topSeen, offered } from '../runnerKit';
import { STEPS } from '@/game/types';
import { altCosts } from '../../../engine/altCosts';
import { withGrantedAbilities } from '../../../engine/statics';
import { predefinedTokenDef } from '../../../engine/tokens';
import { applyOverlay } from '../../../state/overlay';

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
const downBf = (s, name, seat = 0, how) => { const iid = inz(s, name, 'hand', seat); s.setup({ type: 'move', seat, iids: [iid], to: 'battlefield', faceDown: true }); if (how) { const r = s.t.rules, o = r.overlay; s.t = { ...s.t, rules: { ...r, overlay: { ...o, castOf: { ...o.castOf, [iid]: { from: 'hand', faceDown: how, manaSpent: 3 } } } } }; } return iid; };
const onTop = (s, iid, title = 'resolved') => res(s, title);
const say = (s, l) => s.note(`runner: ${l}`);
/** The same with these sources, by name. */
const payWith = (s, x, names) => (q) => (q.kind === 'number' ? x : q.kind === 'pay' ? { sources: s.sources(names, q.seat) } : q.kind === 'may' ? true : 0);
const phased = (s) => s.note(`phased out: ${s.t.players.map((p) => `${p.name}: ${(p.zones.phased ?? []).map((i) => s.name(i)).join(', ') || 'nothing'}`).join('; ')}`);
/** The one of these words, whatever way it is offered (a list of cards, options, or a yes first). */
const pick = (s, re) => (q) => { if (q.kind === 'may') return true; const ids = q.among ?? q.cards ?? [], l = q.options ?? ids.map((i) => s.label(i)); s.note(`runner: offered: ${l.join(' | ')}`); const k = l.findIndex((x) => re.test(x)); if (k < 0) s.note(`runner: nothing offered fits ${re}`); return q.options ? Math.max(0, k) : k < 0 ? [] : [ids[k]]; };

/** A division by names: what each one named gets; the rest goes to the first part not named. */
const dv = (s, want) => (q) => { if (!q.parts) return q.kind === 'may' ? true : 0; let left = q.total; const out = q.parts.map((p) => { const k = Object.keys(want).find((w) => p.label.startsWith(w)); const v = k ? want[k] : null; if (v != null) left -= v; return v; }); const at = out.findIndex((x) => x === null); return out.map((x, i) => (x !== null ? x : i === at ? left : 0)); };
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
/** Objects by id (a spell on the stack also by its card), in the form the question wants, a yes to whatever is asked first; what is offered is printed. */
const these = (s, ...ids) => (q) => {
  if (q.kind === 'may' || q.kind === 'pay') return q.kind === 'pay' ? s.payFor(q) : true;
  if (q.kind === 'number') return ids.length;
  const l = q.among ?? q.cards ?? q.options ?? [];
  s.note(`runner: offered: ${l.map((i) => s.label(i)).join(', ') || 'nothing'}`);
  if (q.options) return Math.max(0, q.options.findIndex((o) => ids.some((i) => s.t.cards[i] && o.includes(s.name(i).split(' // ')[0]))));
  const got = ids.map((i) => (l.includes(i) ? i : s.t.cards[i] ? l.find((x) => !s.t.cards[x] && !/^p\d$/.test(x) && s.label(x) === s.name(i)) : undefined));
  ids.forEach((i, k) => { if (!got[k]) s.note(`runner: ${s.t.cards[i] ? s.name(i) : s.label(i)} is not among what is offered`); });
  const top = got.filter(Boolean);
  return q.kind === 'dig' || q.kind === 'order_library' ? { top, away: l.filter((i) => !top.includes(i)) } : top;
};
/** One answer after the other for questions of the same words. */
const seq = (...says) => { let k = 0; return (q) => says[Math.min(k++, says.length - 1)](q); };
/** Something beside the table, set up by hand (a permission a card gave on an earlier turn). */
const ov = (s, e, words) => { s.t = { ...s.t, rules: { ...s.t.rules, overlay: applyOverlay(s.t.rules.overlay, e) } }; s.note(`setup beside the table: ${words}`); };
/** Creature tokens with words of their own, there since earlier turns (set-up only: nothing triggers). */
const tokX = (s, name, typeLine, colors, power, toughness, keywords = [], count = 1, seat = 0) => { const had = new Set(perms(s, name, seat)); s.setup({ type: 'token_create', seat, def: { ...lab(name, `Token ${typeLine}`, '', 0, colors, { power: String(power), toughness: String(toughness), oracleText: keywords.join(', ') }), id: `token:custom:${name}${keywords.length ? `:kw=${keywords.join('|')}` : ''}` }, count }); return perms(s, name, seat).filter((i) => !had.has(i)); };
const life = (s, seat, to) => s.setup({ type: 'life', seat, delta: to - s.t.players[seat].life });
/** The effects that last beside the cards, as the engine keeps them. */
const fx = (s) => s.note(`lasting effects on record: ${JSON.stringify({ effects: s.snap?.overlay.effects, players: s.snap?.overlay.playerEffects }, (_, v) => (typeof v === 'string' && s.t.cards[v] ? s.name(v) : v))?.slice(0, 900)}`);
/** The option of these words; what is offered is printed. */
const say1 = (s, re) => (q) => { if (!q.options) return q.kind === 'may' ? true : 0; s.note(`runner: offered: ${q.options.join(' | ')}`); const k = q.options.findIndex((o) => re.test(o)); if (k < 0) s.note(`runner: no option fits ${re}`); return q.kind === 'choose_modes' ? [String(Math.max(0, k))] : Math.max(0, k); };
/** A spell that may be refused, with this target. */
const tryCast = (s, words, card, seat, target, pay, how = {}, from) => attempt(s, words, () => cast(s, card, seat, pay, [[/target/i, these(s, target), seat]], how, from));
const tryLand = (s, iid) => attempt(s, `playing ${s.name(iid)} from the ${s.zoneOf(iid)}`, () => landNow(s, iid));
/** Of what is asked: these to the first question, nothing to the second. */
const nothing = (q) => (q.kind === 'may' ? false : q.kind === 'dig' || q.kind === 'order_library' ? { top: [], away: q.cards } : q.options ? Math.max(0, q.options.findIndex((o) => /don't|not|no\b|none|nothing|decline/i.test(o))) : []);
const SWAMPS = n(2, 'Swamp');
const ALL = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'];
const cards = (s) => cntHands(s);
play({
  'R7c-003'() {
    const s = new S('R7c-003', [{ battlefield: ['Venat, Heart of Hydaelyn', ...n(3, 'Swamp'), ...n(3, 'Plains')], hand: ['Valki, God of Lies'], library: ['Plains'] }, { battlefield: ALL, hand: ['Elvish Warmaster', 'Sanguine Bond', 'Lab Bounce'] }], { turn: 8 });
    const va = inz(s, 'Valki, God of Lies', 'hand'), ew = inz(s, 'Elvish Warmaster', 'hand', 1), pay = ['Swamp', 'Plains'], ex = [[/exile|creature card|reveal/i, these(s, ew), 0, true]]; costs(s, va); cast(s, va, 0, pay); s.show('Valki cast'); lands(s); res(s, 'Venat trigger resolved'); cards(s); res(s, 'Valki resolved'); s.show('Valki trigger'); res(s, 'Valki trigger resolved', ex); zones(s, 'exile'); zone(s, 'hand', 1);
    abs(s, va); use(s, va, says(/\{X\}/), 0, pay, [], { x: 2 }); lands(s); res(s, 'X ability resolved', [[/choose|copy|exiled/i, these(s, ew), 0]]); ch(s, va); abs(s, va); cast(s, 'Lab Bounce', 1, ['Island', 'Plains'], [[/target/i, these(s, va), 1]]); res(s, 'Bounce resolved'); s.show('after the Bounce'); zones(s, 'hand'); zones(s, 'exile');
    costs(s, va); cast(s, va, 0, pay); s.show('Valki cast again'); lands(s); cards(s); res(s, 'Valki resolved'); res(s, 'Valki trigger resolved', ex); zones(s, 'exile'); zones(s, 'hand'); ch(s, va); cards(s);
  },
  'R7c-007'() {
    const s = new S('R7c-007', [{ battlefield: n(4, 'Plains'), hand: ["Galadriel's Dismissal"] }, { battlefield: ['Lathril, Blade of the Elves', 'Invisible Stalker', 'Skullclamp'] }], { turn: 8 });
    const la = bf(s, 'Lathril, Blade of the Elves', 1), is = bf(s, 'Invisible Stalker', 1), sc = bf(s, 'Skullclamp', 1), [tk] = plainTok(s, 'Elf Warrior', ['G'], 1, 1, 1, 'Creature', 1), gd = inz(s, "Galadriel's Dismissal", 'hand'), see = () => { for (const i of [la, is, tk, sc]) ch(s, i); phased(s); }; wear(s, sc, la, 1); fromEnd(s, 9, 1, 'main1'); see(); att(s, [la, is], 0); costs(s, gd); costs(s, gd, 0, { kicked: 1 });
    cast(s, gd, 0, n(4, 'Plains'), [[/target/i, these(s, 'p1'), 0]], { kicked: 1 }); s.show('Dismissal cast'); lands(s); res(s, 'Dismissal resolved'); see(); combat(s); goto_(s, 9, 'main2'); lives(s); see(); goto_(s, 10, 'main1'); see(); goto_(s, 11, 'upkeep'); s.show("Opp's upkeep"); see(); zones(s, 'graveyard'); goto_(s, 11, 'main1'); att(s, [la, is], 0); blk(s); dmg(s); see();
  },
  'R7c-011'() {
    const s = new S('R7c-011', [{ battlefield: ["Sunbird's Invocation", ...n(5, 'Mountain')], hand: ['Karlach, Fury of Avernus'], library: ['Maelstrom Wanderer', 'Cyclonic Rift', 'Forest', 'Grim Hireling', 'Sanguine Bond', 'Lab Bear', 'Lab Elf', 'Swamp', 'Swamp', 'Swamp'] }, { battlefield: ['The One Ring'] }, { battlefield: ['Lab Relic'] }], { turn: 9 });
    const cr = s.t.players[0].zones.library[1], mw = s.t.players[0].zones.library[0], ring = bf(s, 'The One Ring', 1); cast(s, 'Karlach, Fury of Avernus', 0, n(5, 'Mountain')); s.show('Karlach cast'); lands(s); lib(s);
    res(s, 'Invocation trigger resolved', [[/target/i, these(s, ring), 0], [/overload/i, (q) => { s.note(`runner: overload is asked about (${q.kind}): the try is yes`); return q.kind === 'may' ? true : 0; }, 0], [/cast|without paying/i, (q) => { const l = q.among ?? q.cards; if (l) tryAns(s, 'Maelstrom Wanderer instead', q.kind === 'dig' ? { top: [mw], away: l.filter((i) => i !== mw) } : [mw]); return these(s, cr)(q); }, 0, true]]);
    s.note('runner: the free cast happens inside the resolution of the trigger; every question about it is above, and any way to choose overload would be among them'); s.show('after the trigger'); lib(s); costs(s, cr, 0, {}); attempt(s, 'Cyclonic Rift with overload, from where it is now', () => cast(s, cr, 0, [], [], { alt: 'overload' })); zone(s, 'exile'); res(s, 'Rift resolved'); zones(s, 'hand'); zones(s, 'graveyard'); all(s, 2); res(s, 'Karlach resolved'); ch(s, inz(s, 'Karlach, Fury of Avernus', 'battlefield')); lib(s);
  },
  'R7c-015'() {
    const s = new S('R7c-015', [{ command: ['Voja, Jaws of the Conclave'], battlefield: ['Necklace of Girion', ...n(2, 'Mountain')], hand: ['Deflecting Swat'] }, { battlefield: ['Aura Shards', ...n(2, 'Forest')], hand: ['Elvish Warmaster'] }, { battlefield: ['Lab Relic'] }], { turn: 9 });
    const vo = cmd(s), nc = bf(s, 'Necklace of Girion'), re = bf(s, 'Lab Relic', 2), as_ = bf(s, 'Aura Shards', 1), ew = inz(s, 'Elvish Warmaster', 'hand', 1), ds = inz(s, 'Deflecting Swat', 'hand'); for (const i of [nc, ...perms(s, 'Mountain')]) tapd(s, i); fromEnd(s, 10, 1, 'main1'); cast(s, ew, 1, n(2, 'Forest')); res(s, 'Warmaster resolved', [[/target/i, these(s, nc), 1]]); s.show('Shards trigger'); lands(s); costs(s, ds);
    cast(s, ds, 0, [], [[/target/i, (q) => { s.note(`runner: offered: ${(q.among ?? []).map((i) => s.label(i)).join(', ')}`); return (q.among ?? []).slice(0, 1); }, 0]], { alt: 'other' }); s.show('Swat cast'); lands(s);
    res(s, 'Swat resolved', [[/target/i, (q) => { if (q.among) { tryAns(s, 'Voja as the new target', [vo]); tryAns(s, 'Elvish Warmaster as the new target', [ew]); } return these(s, re)(q); }, 0, true]]); res(s, 'Shards trigger resolved', [[/destroy/i, (q) => { s.note(`runner: the question goes to ${nm(s, s.snap.pending.seat)}`); return true; }, undefined]]); zones(s, 'graveyard'); ch(s, nc); ch(s, as_); all(s, 2);
  },
  'R7c-019'() {
    const s = new S('R7c-019', [{ battlefield: ['Professional Face-Breaker', 'Dauthi Voidwalker', ...n(2, 'Mountain')], hand: ['Ragavan, Nimble Pilferer'], library: ['Mountain'] }, { battlefield: ['Mountain'], hand: ['Lab Bolt'], library: ['Boros Charm'] }, {}, {}], { turn: 9 });
    const pf = bf(s, 'Professional Face-Breaker'), dv_ = bf(s, 'Dauthi Voidwalker'), ra = inz(s, 'Ragavan, Nimble Pilferer', 'hand'), bo = inz(s, 'Lab Bolt', 'hand', 1), bc = s.t.players[1].zones.library[0], mt = s.t.players[0].zones.library[0]; costs(s, ra); cast(s, ra, 0, n(2, 'Mountain'), [], { alt: 'dash' }); lands(s); res(s, 'Ragavan resolved'); ch(s, ra); att(s, [ra, pf]); cast(s, bo, 1, ['Mountain'], [[/target/i, these(s, 'p0'), 1]]); res(s, 'Bolt resolved'); lives(s); zones(s, 'exile'); zones(s, 'graveyard');
    blk(s); dmg(s); s.show('triggers'); each(s, 'resolved'); many(s, 'Treasure'); zones(s, 'exile'); next(s, 'main2'); use(s, pf, other, 0, [], [[/sacrifice/i, these(s, bf(s, 'Treasure')), 0]]); res(s, 'Face-Breaker ability resolved'); zone(s, 'exile'); offered(s, mt); landNow(s, mt); s.show('Mountain played'); lands(s); use(s, dv_, other, 0, []); s.show('Voidwalker activated'); res(s, 'Voidwalker ability resolved', [[/choose|exiled|void/i, these(s, bo), 0]]); costs(s, bo); offered(s, bo);
    cast(s, bo, 0, [], [[/target/i, these(s, 'p2'), 0]], {}, 'exile'); res(s, 'Bolt resolved'); lives(s); zones(s, 'graveyard'); zones(s, 'exile'); costs(s, bc); offered(s, bc); next(s, 'end'); s.show('end step'); each(s, 'end step trigger resolved'); zone(s, 'hand'); goto_(s, 10, 'upkeep'); offered(s, bc); zones(s, 'exile');
  },
  'R7c-023'() {
    const s = new S('R7c-023', [{ battlefield: ['Aerial Extortionist', 'Plains', ...n(2, 'Island')], hand: ['Spell Queller'] }, { battlefield: n(3, 'Swamp'), hand: ['Vito, Thorn of the Dusk Rose'] }, { battlefield: ALL, hand: ['Lab Kill'] }, {}], { turn: 8 });
    const sq = inz(s, 'Spell Queller', 'hand'), vi = inz(s, 'Vito, Thorn of the Dusk Rose', 'hand', 1); fromEnd(s, 9, 1, 'main1'); cards(s); cast(s, vi, 1, n(3, 'Swamp')); lands(s, 1); costs(s, sq); cast(s, sq, 0, ['Plains', ...n(2, 'Island')]); s.show('Queller cast'); res(s, 'Queller resolved', [[/target/i, these(s, vi), 0]]); s.show('enter trigger'); res(s, 'enter trigger resolved'); zones(s, 'exile'); zones(s, 'graveyard');
    cast(s, 'Lab Kill', 2, SWAMPS.slice(1).concat('Mountain'), [[/target/i, these(s, sq), 2]]); cards(s); res(s, 'Kill resolved'); s.show('leave trigger'); res(s, 'leave trigger resolved', [[/cast|without paying/i, (q) => { s.note(`runner: the question goes to ${nm(s, s.snap.pending.seat)}`); return these(s, vi)(q); }, undefined]]); s.show('Vito cast'); each(s, 'resolved', [], () => cards(s)); ch(s, vi); zones(s, 'graveyard'); lands(s, 1);
  },
  'R7c-027'() {
    const s = new S('R7c-027', [{ battlefield: ['Tannuk, Memorial Ensign', ...n(2, 'Forest'), 'Mountain'], hand: ['Icetill Explorer', 'Forest', 'Mountain'], graveyard: ['Forest'], library: ['Lab Rite', 'Swamp', 'Lab Bear'] }, {}], { turn: 8 });
    const ie = inz(s, 'Icetill Explorer', 'hand'), fh = inz(s, 'Forest', 'hand'), mh = inz(s, 'Mountain', 'hand'), fg = inz(s, 'Forest', 'graveyard'); landNow(s, fh); res(s, 'Tannuk trigger resolved'); lives(s); cards(s); costs(s, ie); cast(s, ie, 0, [...n(3, 'Forest'), 'Mountain']); lands(s); res(s, 'Explorer resolved'); order(s, /Icetill/, /Tannuk/); landNow(s, fg, 'plays the Forest from the graveyard'); s.show('two triggers');
    each(s, 'resolved', [], () => { lives(s); cards(s); zone(s, 'hand'); zone(s, 'graveyard'); }); tryLand(s, mh); const sw = inz(s, 'Swamp', 'graveyard'); if (sw) tryLand(s, sw);
  },
  'R7c-031'() {
    const s = new S('R7c-031', [{ battlefield: ['Toski, Bearer of Secrets', 'Necklace of Girion', 'Asceticism', 'Lab Ox', ...n(3, 'Forest')], hand: ['Elvish Warmaster', 'Forest'] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }, { battlefield: ['Lab Dragon'] }, {}], { turn: 9 });
    const to = bf(s, 'Toski, Bearer of Secrets'), ox = bf(s, 'Lab Ox'), ac = bf(s, 'Asceticism'), dr = bf(s, 'Lab Dragon', 2), T = [[/target/i, these(s, to), 0]]; cast(s, 'Elvish Warmaster', 0, n(2, 'Forest'), T); s.show('Warmaster cast'); res(s, 'Necklace trigger resolved'); ch(s, to); res(s, 'Warmaster resolved'); W(s, T, () => landNow(s, inz(s, 'Forest', 'hand'))); res(s, 'Necklace trigger resolved'); ch(s, to);
    tryCast(s, 'Lab Kill on Toski', 'Lab Kill', 1, to, SWAMPS); tryCast(s, 'Lab Kill on Lab Ox', 'Lab Kill', 1, ox, SWAMPS); zone(s, 'hand', 1); next(s, 'beginning_of_combat'); tryAtt(s, 'Lab Ox alone attacks Cara, without Toski', [[ox, 2]]); tryNone(s); att(s, [[to, 1], [ox, 2]]); blk(s, [[dr, ox]]); use(s, ac, says(/\{1\}\{G\}/), 0, n(2, 'Forest'), [[/target/i, these(s, ox), 0]]); lands(s); res(s, 'regeneration resolved'); ch(s, ox); cards(s);
    dmg(s); ch(s, ox); ch(s, dr); combat(s); s.show('triggers'); each(s, 'resolved'); cards(s); zones(s, 'graveyard');
  },
  'R7c-035'() {
    const s = new S('R7c-035', [{ battlefield: ['Mirri, Weatherlight Duelist', 'Lightning, Army of One', 'Odric, Master Tactician', 'Lab Ox'] }, { battlefield: ['Lab Elf', 'Lab Bear'] }, {}, {}], { turn: 9 });
    const mi = bf(s, 'Mirri, Weatherlight Duelist'), li = bf(s, 'Lightning, Army of One'), od = bf(s, 'Odric, Master Tactician'), ox = bf(s, 'Lab Ox'), el = bf(s, 'Lab Elf', 1), be = bf(s, 'Lab Bear', 1); att(s, [mi, li, od, ox]); s.show('attack triggers'); each(s, 'resolved'); fx(s);
    s.note(`runner: the blocks are handed in with the step; a question about them goes to the player named in it`); tryBlk(s, 'Lab Elf blocks Lightning and Lab Bear blocks Lab Ox', [[el, li], [be, ox]]); W(s, [[/block/i, (q) => { s.note(`runner: asked: ${nm(s, s.snap.pending.seat)} (${q.kind}) ${q.text}`); return q.kind === 'may' ? true : (q.among ?? []).includes(el) && !/Mirri|Odric|Ox/.test(q.text.replace(/Odric, Master Tactician:?|Odric:/, '')) ? [el] : []; }, 0, true]], () => blk(s, [[el, li]]));
    dmg(s, [[/divide|assign/i, dv(s, { 'Lab Elf': 1 }), 0]]); s.show('first-strike damage dealt'); zones(s, 'graveyard'); res(s, 'stagger trigger resolved'); fx(s); dmg(s); s.show('regular damage dealt'); people(s); fx(s);
  },
  'R7c-039'() {
    const s = new S('R7c-039', [{ battlefield: ['The Endstone', ...n(5, 'Mountain'), 'Valakut, the Molten Pinnacle'], hand: ['The One Ring', 'Mountain'] }, { battlefield: ['Mountain'], hand: ['Lab Bolt'] }], { turn: 8 });
    life(s, 0, 13); const or = inz(s, 'The One Ring', 'hand'); cast(s, or, 0, n(4, 'Mountain')); res(s, 'Endstone trigger resolved'); cards(s); res(s, 'The One Ring resolved'); res(s, 'Ring enter trigger resolved'); fx(s); W(s, [[/target/i, these(s, 'p1'), 0]], () => landNow(s, inz(s, 'Mountain', 'hand'))); s.show('Mountain played'); each(s, 'resolved', [[/target/i, these(s, 'p1'), 0], [/damage|Valakut/i, true, 0]], () => { lives(s); cards(s); });
    use(s, or, other, 0, []); res(s, 'Ring ability resolved'); ch(s, or); cards(s); tryCast(s, 'Lab Bolt at You', 'Lab Bolt', 1, 'p0', ['Mountain']); next(s, 'end'); s.show('end step'); res(s, 'Endstone trigger resolved'); lives(s); goto_(s, 9, 'end'); lives(s); fx(s); goto_(s, 10, 'upkeep'); s.show('your upkeep'); fx(s); res(s, 'Ring upkeep trigger resolved'); lives(s); ch(s, or);
  },
  'R7c-043'() {
    const s = new S('R7c-043', [{ battlefield: ['Guardian Project', 'Necklace of Girion', 'Lab Ox', ...n(4, 'Forest')], hand: ['Elvish Warmaster', 'Horizon Explorer', 'Forest'] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }, {}], { turn: 9 });
    const ox = bf(s, 'Lab Ox'), ew = inz(s, 'Elvish Warmaster', 'hand'), T = [[/target/i, these(s, ox), 0]]; tapd(s, bf(s, 'Necklace of Girion')); cast(s, ew, 0, n(2, 'Forest'), T); s.show('Warmaster cast'); res(s, 'Necklace trigger resolved'); ch(s, ox); res(s, 'Warmaster resolved'); s.show('Guardian Project trigger'); cards(s); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, ew), 1]]); res(s, 'Kill resolved'); zone(s, 'graveyard'); res(s, 'Guardian Project trigger resolved'); cards(s);
    W(s, T, () => landNow(s, inz(s, 'Forest', 'hand'))); res(s, 'Necklace trigger resolved'); cast(s, 'Horizon Explorer', 0, n(3, 'Forest'), T); s.show('Explorer cast'); lands(s); res(s, 'Necklace trigger resolved'); res(s, 'Explorer resolved'); s.show('Guardian Project trigger'); each(s, 'resolved'); cards(s); ch(s, ox);
  },
  'R7c-047'() {
    const s = new S('R7c-047', [{ command: ['Kaalia of the Vast'], battlefield: ['Aurelia, the Law Above'], hand: ['Master of Cruelties'] }, {}, {}], { turn: 9 });
    const ka = cmd(s), au = bf(s, 'Aurelia, the Law Above'), mc = inz(s, 'Master of Cruelties', 'hand'); att(s, [[ka, 1], [au, 2]]); s.show('attack trigger'); cards(s); res(s, 'Kaalia trigger resolved', [[/hand|put|battlefield/i, these(s, mc), 0, true]]); ch(s, mc); combat(s); s.show('stack now'); cards(s); blk(s); s.show('declare blockers'); res(s, 'Master trigger resolved'); lives(s); dmg(s); dmg(s); people(s); s.note(`players out of the game: ${s.t.players.filter((p) => p.lost).map((p) => `${p.name} (${JSON.stringify(p.lost)})`).join(', ') || 'none'}`); ch(s, au); ch(s, ka); ch(s, mc); cards(s);
  },
  'R7c-051'() {
    const s = new S('R7c-051', [{ battlefield: ['Ilharg, the Raze-Boar', 'Forest', 'Plains'], hand: ['It That Betrays', 'Sundering Growth'] }, { battlefield: ["Ashnod's Altar", 'Lab Bear', 'Lab Ox', ...n(3, 'Mountain')] }], { turn: 8 });
    const il = bf(s, 'Ilharg, the Raze-Boar'), itb = inz(s, 'It That Betrays', 'hand'), al = bf(s, "Ashnod's Altar", 1), be = bf(s, 'Lab Bear', 1), [egg] = tokX(s, 'Egg', 'Creature — Egg', ['G'], 0, 1, ['defender']); ch(s, egg); att(s, [il]); res(s, 'Ilharg trigger resolved', [[/hand|put|battlefield/i, these(s, itb), 0, true]]); ch(s, itb); combat(s); s.show('stack now');
    costs(s, inz(s, 'Sundering Growth', 'hand')); cast(s, 'Sundering Growth', 0, ['Forest', 'Plains'], [[/target/i, these(s, al), 0]]); lands(s); use(s, al, mana, 1, [], [[/sacrifice/i, these(s, be), 1]]); float(s); s.show('Bear sacrificed'); res(s, 'Betrays trigger resolved'); ch(s, be); res(s, 'Growth resolved', [[/populate|copy|token/i, these(s, egg), 0]]); zones(s, 'graveyard'); all(s); all(s, 1); blk(s); dmg(s); next(s, 'end'); s.show('end step'); each(s, 'end step trigger resolved'); zone(s, 'hand'); all(s);
  },
  'R7c-055'() {
    const s = new S('R7c-055', [{ battlefield: ['Kolodin, Triumph Caster', ...n(4, 'Plains'), ...n(4, 'Mountain')], hand: ['Parhelion II', 'Full Throttle'] }, {}], { turn: 8 });
    const pa = inz(s, 'Parhelion II', 'hand'); tokenSet(s, 'Treasure', 6); cast(s, pa, 0, [...n(4, 'Plains'), ...n(4, 'Mountain')]); lands(s); res(s, 'Parhelion resolved'); res(s, 'Kolodin trigger resolved'); ch(s, pa); cast(s, 'Full Throttle', 0, n(6, 'Treasure:R')); s.show('Throttle cast'); res(s, 'Throttle resolved');
    for (const k of [1, 2, 3]) { next(s, 'beginning_of_combat'); s.show(`combat ${k}: beginning of combat`); who(s); each(s, 'resolved'); if (k > 1) tryAtt(s, 'an Angel of an earlier combat attacks too', [[pa, 1], [bf(s, 'Angel'), 1]]); att(s, [pa]); each(s, 'attack trigger resolved'); combat(s); s.note(`Angels: ${perms(s, 'Angel').length}`); blk(s); dmg(s); dmg(s); ch(s, pa); }
    many(s, 'Angel'); around(s); who(s); around(s); who(s);
  },
  'R7c-059'() {
    const s = new S('R7c-059', [{ command: ['Ingris Stingerquill'], battlefield: ['Bitterblossom', 'Ojer Axonil, Deepest Might'] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }], { turn: 8 });
    cmd(s); const ax = bf(s, 'Ojer Axonil, Deepest Might'), [fr] = tokX(s, 'Faerie Rogue', 'Creature — Faerie Rogue', ['B'], 1, 1, ['flying']); fromEnd(s, 8, 0, 'upkeep'); s.show('upkeep'); res(s, 'Bitterblossom trigger resolved'); lives(s); many(s, 'Faerie Rogue'); goto_(s, 8, 'main1'); next(s, 'beginning_of_combat'); const nw = perms(s, 'Faerie Rogue').find((i) => i !== fr); tryAtt(s, 'the new Faerie Rogue attacks', [[nw, 1]]); att(s, [ax, fr]); s.show('Ingris triggers'); each(s, 'resolved', [], () => lives(s)); blk(s); dmg(s);
    next(s, 'main2'); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, ax), 1]]); res(s, 'Kill resolved'); s.show('dies trigger'); res(s, 'dies trigger resolved'); ch(s, ax); s.note(`the face up: ${s.t.cards[ax].faceIndex ?? 0}`); lives(s);
  },
  'R7c-063'() {
    const s = new S('R7c-063', [{ battlefield: ['Brokers Ascendancy', 'Ojer Axonil, Deepest Might', 'Pharika, God of Affliction', 'Swamp', 'Forest', 'Mountain', 'Plains'], hand: ['Boros Charm'], graveyard: ['Lab Bear'] }, {}], { turn: 8 });
    const ph = bf(s, 'Pharika, God of Affliction'), ax = bf(s, 'Ojer Axonil, Deepest Might'), be = inz(s, 'Lab Bear', 'graveyard'); ch(s, ph); next(s, 'end'); s.show('end step'); use(s, ph, other, 0, ['Swamp', 'Forest'], [[/target/i, these(s, be), 0]]); s.show('Pharika activated'); lands(s); res(s, 'Pharika ability resolved'); zones(s, 'exile'); const sn = bf(s, 'Snake'); ch(s, sn); res(s, 'Ascendancy trigger resolved'); for (const i of [sn, ax, ph]) ch(s, i);
    cast(s, 'Boros Charm', 0, ['Mountain', 'Plains'], [[/choose 1 for|mode/i, { modes: [0] }, 0], [/target/i, these(s, 'p1'), 0]]); s.show('Charm cast'); res(s, 'Charm resolved'); lives(s); zone(s, 'graveyard');
  },
  'R7c-067'() {
    const s = new S('R7c-067', [{ battlefield: ["Urabrask's Forge", 'Dauthi Voidwalker', 'Island', 'Swamp'], hand: ['Satoru, the Infiltrator'] }, { exile: ['Elvish Warmaster'] }, {}], { turn: 9 });
    const uf = bf(s, "Urabrask's Forge"), vw = bf(s, 'Dauthi Voidwalker'), ew = inz(s, 'Elvish Warmaster', 'exile', 1); counters(s, uf, 'oil', 1); counters(s, ew, 'void', 1, 1); zones(s, 'exile'); cast(s, 'Satoru, the Infiltrator', 0, ['Island', 'Swamp']); res(s, 'Satoru resolved'); s.show('stack now'); cards(s); use(s, vw, other, 0, []); res(s, 'Voidwalker ability resolved', [[/choose|exiled|void/i, these(s, ew), 0]]); costs(s, ew); cast(s, ew, 0, [], [], {}, 'exile'); res(s, 'Warmaster resolved'); s.show('stack now'); each(s, 'Satoru trigger resolved'); cards(s); ch(s, ew);
    next(s, 'beginning_of_combat'); s.show('beginning of combat'); res(s, 'Forge trigger resolved'); ch(s, uf); all(s); cards(s); const ho = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken); att(s, [ho]); blk(s); dmg(s); next(s, 'end'); s.show('end step'); each(s, 'end step trigger resolved'); ch(s, uf); all(s); cards(s);
  },
  'R7c-071'() {
    const s = new S('R7c-071', [{ battlefield: ['Traveling Chocobo', 'Tannuk, Memorial Ensign', 'Forest', 'Mountain'], hand: ['Emergent Sequence'], library: ['Forest', 'Lab Rite', 'Island', 'Swamp', 'Lab Bear', 'Plains'] }, {}, {}, {}], { turn: 9 });
    const top = s.t.players[0].zones.library[0], old = bf(s, 'Forest'), is = s.t.players[0].zones.library[2]; topSeen(s, 0); offered(s, top); landNow(s, top, 'plays the Forest from the top of the library'); s.show('Forest played'); each(s, 'resolved', [], () => { lives(s); cards(s); }); cast(s, 'Emergent Sequence', 0, [top, old]); lands(s); res(s, 'Sequence resolved', [[/search|basic|library/i, these(s, is), 0]]); ch(s, is); s.show('triggers'); each(s, 'resolved', [], () => { lives(s); cards(s); }); ch(s, is); zone(s, 'hand'); s.note(`land plays this turn: ${s.t.players[0].landsPlayedThisTurn ?? 'not on the player'}`);
  },
  'R7c-075'() {
    const s = new S('R7c-075', [{ battlefield: n(7, 'Forest'), hand: ['Solid Ground', 'Khalni Ambush // Khalni Territory'] }, { battlefield: ['Lab Dragon'] }], { turn: 8 });
    const F = perms(s, 'Forest'), dr = bf(s, 'Lab Dragon', 1), ka = s.t.players[0].zones.hand[1]; cast(s, 'Solid Ground', 0, F.slice(0, 4)); res(s, 'Solid Ground resolved', [[/target/i, these(s, F[0]), 0]]); res(s, 'earthbend resolved'); ch(s, F[0]); costs(s, ka); cast(s, ka, 0, F.slice(4), [[/target/i, seq(these(s, F[0]), these(s, dr)), 0, true]]); s.show('Ambush cast'); lands(s); res(s, 'Ambush resolved'); ch(s, dr); zone(s, 'graveyard'); s.show('return trigger'); res(s, 'return trigger resolved'); ch(s, F[0]); lands(s); zone(s, 'graveyard');
  },
  'R7c-079'() {
    const s = new S('R7c-079', [{ command: ['Captain Howler, Sea Scourge'], battlefield: ['Magmakin Artillerist', ...n(3, 'Island'), ...n(3, 'Mountain')], hand: ['Variable Chaser', 'Lab Rite', 'Lab Kill', 'Swamp'], library: n(8, 'Lab Elf') }, { hand: ['Lab Bear', 'Lab Rite'], library: n(8, 'Lab Elf') }], { turn: 8 });
    const ho = cmd(s), vc = inz(s, 'Variable Chaser', 'hand'); cast(s, vc, 0, ['Island', ...n(2, 'Mountain')]); res(s, 'Chaser resolved'); ch(s, vc); zone(s, 'exile'); s.note('runner: the prepared copy is cast through the permanent, so the "casts" line and its cost words name the Chaser'); cast(s, vc, 0, [...n(2, 'Island'), 'Mountain']); s.show('Arc cast'); lands(s); ch(s, vc); zone(s, 'exile'); res(s, 'prowess resolved'); ch(s, vc);
    res(s, 'Arc resolved', [[/target/i, these(s, ho), 0, true], [/discard/i, (q) => { s.note(`runner: asked: ${nm(s, s.snap.pending.seat)}`); return q.kind === 'may' ? true : 0; }, 0], [/discard/i, (q) => { s.note(`runner: asked: ${nm(s, s.snap.pending.seat)}`); return q.kind === 'may' ? false : no(q); }, 1]]); s.show('triggers'); cards(s); each(s, 'resolved', [[/target/i, these(s, ho), 0, true]], () => { lives(s); ch(s, ho); }); zones(s, 'graveyard'); zones(s, 'exile'); att(s, [ho]); blk(s); dmg(s); each(s, 'draw trigger resolved'); cards(s); people(s);
  },
  'R7c-083'() {
    const s = new S('R7c-083', [{ battlefield: ['Torbran, Thane of Red Fell', 'Mechanized Warfare', 'Vampiric Rites', 'Mountain', ...n(2, 'Swamp')], hand: ['Chain Lightning'] }, { battlefield: [...n(3, 'Swamp'), 'Island'], hand: ['Lab Kill'] }], { turn: 8 });
    const to = bf(s, 'Torbran, Thane of Red Fell'), vr = bf(s, 'Vampiric Rites'); att(s, [to]); blk(s); dmg(s, [[/order|first|replace|apply/i, 0, undefined, false]]); next(s, 'main2'); cast(s, 'Chain Lightning', 0, ['Mountain'], [[/target/i, these(s, 'p1'), 0]]); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, to), 1]]); use(s, vr, other, 0, n(2, 'Swamp'), [[/sacrifice/i, these(s, to), 0]]); s.show('Rites activated'); lands(s); res(s, 'Rites resolved'); lives(s); cards(s); res(s, 'Kill resolved'); zones(s, 'graveyard');
    res(s, 'Chain Lightning resolved', [[/pay/i, (q) => { s.note(`runner: asked: ${nm(s, s.snap.pending.seat)}`); return q.options ? no(q) : false; }, 1]]); lives(s); s.show('after it'); zones(s, 'graveyard');
  },
  'R7c-087'() {
    const s = new S('R7c-087', [{ battlefield: ['Twinflame Tyrant', 'Balefire Dragon'] }, { battlefield: ['Kozilek, Butcher of Truth', 'Toski, Bearer of Secrets'], graveyard: ['Lab Rite'] }, { battlefield: ['Lab Ox'] }], { turn: 9 });
    const tt = bf(s, 'Twinflame Tyrant'), bd = bf(s, 'Balefire Dragon'), ko = bf(s, 'Kozilek, Butcher of Truth', 1), to = bf(s, 'Toski, Bearer of Secrets', 1), ox = bf(s, 'Lab Ox', 2); counters(s, ko, '+1/+1', 3, 1); ch(s, ko); att(s, [[bd, 1], [tt, 2]]); blk(s); dmg(s); s.show('triggers'); cards(s); res(s, 'Balefire trigger resolved'); ch(s, ko); ch(s, to); s.show('stack now'); zones(s, 'graveyard'); each(s, 'resolved'); zones(s, 'graveyard'); cards(s); ch(s, ox); all(s); lives(s);
  },
  'R7c-091'() {
    const s = new S('R7c-091', [{ battlefield: ['Lab Dragon', "Ashnod's Altar", ...n(6, 'Forest')], hand: ['Hooded Hydra', 'Mosswort Bridge'], library: ['Planet Killer', 'Lab Elf', 'Lab Elf', 'Lab Elf'] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }], { turn: 8 });
    const pk = s.t.players[0].zones.library[0], al = bf(s, "Ashnod's Altar"), mb = bridge(s, 'Planet Killer'), hy = downBf(s, 'Hooded Hydra'); longThere(s, hy); s.note('runner: Hooded Hydra is put face down by set-up, not cast that way'); zone(s, 'exile'); ch(s, hy, 'face down'); faceUp(s, hy, 0, n(5, 'Forest')); s.show('turned up'); ch(s, hy); abs(s, mb); use(s, mb, other, 0, ['Forest']); s.show('Bridge activated'); lands(s); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, hy), 1]]); use(s, al, mana, 0, [], [[/sacrifice/i, these(s, hy), 0]]); float(s); s.show('Hydra sacrificed');
    res(s, 'dies trigger resolved'); many(s, 'Snake'); res(s, 'Kill resolved'); zones(s, 'graveyard'); res(s, 'Bridge ability resolved', [[/play|cast|without paying/i, these(s, pk), 0]]); s.show('after the Bridge'); if (s.snap?.stack.items.length) res(s, 'Planet Killer resolved'); ch(s, pk); next(s, 'beginning_of_combat'); tryAtt(s, 'Planet Killer attacks', [[pk, 1]]);
  },
  'R7c-095'() {
    const s = new S('R7c-095', [{ battlefield: ["Garruk's Uprising", 'Lab Ox', ...n(3, 'Mountain'), ...n(3, 'Forest')], hand: ['Terminal Velocity', 'Balefire Dragon'] }, { battlefield: ['Lab Dragon', 'Kozilek, Butcher of Truth'] }], { turn: 8 });
    const bd = inz(s, 'Balefire Dragon', 'hand'), dr = bf(s, 'Lab Dragon', 1), ko = bf(s, 'Kozilek, Butcher of Truth', 1), ox = bf(s, 'Lab Ox'); cast(s, 'Terminal Velocity', 0, [...n(3, 'Mountain'), ...n(3, 'Forest')]); lands(s); res(s, 'Velocity resolved', [[/hand|put|battlefield/i, these(s, bd), 0, true]]); ch(s, bd); s.show('Uprising trigger'); res(s, 'Uprising trigger resolved'); cards(s); att(s, [bd]); blk(s, [[dr, bd]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Dragon': 5 }), 0]]); zones(s, 'graveyard'); res(s, 'Balefire trigger resolved'); ch(s, ko); next(s, 'end'); s.show('end step'); res(s, 'sacrifice trigger resolved'); s.show('leave trigger'); res(s, 'leave trigger resolved'); zones(s, 'graveyard'); ch(s, ko); ch(s, ox); lives(s);
  },
  'R7c-099'() {
    const s = new S('R7c-099', [{ battlefield: ['Lab Dragon', 'Twinflame Tyrant', 'Aurelia, the Law Above', 'Scrounging Skyray', 'Lab Ox', ...n(2, 'Plains'), 'Mountain'], hand: ["Sephara, Sky's Blade", 'Boros Charm'] }, { battlefield: ['Lab Bear', ...n(4, 'Swamp'), ...n(2, 'Plains')], hand: ['Lab Wrath', 'Lab Exile'] }], { turn: 8 });
    const four = ['Lab Dragon', 'Twinflame Tyrant', 'Aurelia, the Law Above', 'Scrounging Skyray'].map((x) => bf(s, x)), ox = bf(s, 'Lab Ox'), se = inz(s, "Sephara, Sky's Blade", 'hand'); sick(s, four[3]); costs(s, se); attempt(s, 'the same with the Skyray tapped beforehand, so that only three untapped flyers and Lab Ox are there', () => { tapd(s, four[3]); return cast(s, se, 0, ['Plains'], [], { alt: 'other' }); }); cast(s, se, 0, ['Plains'], [], { alt: 'other' }); s.show('Sephara cast'); lands(s); s.note(`mana value of the card: ${s.t.defs[s.t.cards[se].defId].manaValue}`); res(s, 'Sephara resolved'); all(s);
    goto_(s, 9, 'main1'); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); cast(s, 'Boros Charm', 0, ['Plains', 'Mountain'], [[/choose 1 for|mode/i, { modes: [1] }, 0]]); s.show('Charm cast'); res(s, 'Charm resolved'); all(s); fx(s); cast(s, 'Lab Exile', 1, n(2, 'Plains'), [[/target/i, these(s, se), 1]]); res(s, 'Exile resolved'); all(s); res(s, 'Wrath resolved'); zones(s, 'graveyard'); zones(s, 'exile'); all(s); all(s, 1);
  },
  'R7c-103'() {
    const s = new S('R7c-103', [{ battlefield: ['Nalfeshnee', 'Tannuk, Memorial Ensign', 'Wild-Magic Sorcerer', ...n(3, 'Mountain')], exile: ['Weftstalker Ardent'], library: ['Forest', 'Mountain', 'Emergent Sequence', 'Island', 'Lab Rite', 'Island', 'Forest', 'Lab Rite'] }, {}], { turn: 8 });
    const wa = inz(s, 'Weftstalker Ardent', 'exile'), es = s.t.players[0].zones.library[2]; ov(s, { type: 'may_play', grant: { iids: [wa], seat: 0, mode: 'cast', until: 'permanent', by: 0, turn: 6, warped: true, zone: 'exile' } }, 'Weftstalker Ardent was exiled by its warp on turn 6'); costs(s, wa); offered(s, wa); order(s, /cascade/i, /Nalfeshnee/i);
    const land = (name) => (q) => { const l = q.among ?? q.cards ?? []; s.note(`runner: offered: ${l.map((i) => s.name(i)).join(', ')}`); const g = l.find((i) => s.name(i) === name); return q.kind === 'may' ? true : g ? [g] : []; }; cast(s, wa, 0, n(3, 'Mountain'), [], {}, 'exile'); s.show('Ardent cast'); lands(s); lib(s); W(s, [[/search|basic/i, seq(land('Island'), land('Forest')), 0, true], [/cast|without paying/i, these(s, es), 0, true]], () => { for (let k = 0; k < 14 && s.snap?.stack.items.length && !s.crashed && !s.snap?.stuck; k++) { res(s, `resolved (${k + 1})`); lives(s); cards(s); all(s); } });
    lib(s); next(s, 'end'); s.show('end step'); each(s, 'end step trigger resolved'); all(s); zones(s, 'graveyard'); lives(s);
  },
  'R7c-107'() {
    const s = new S('R7c-107', [{ battlefield: ['Ghostly Pilferer', ...n(2, 'Island')], hand: ['Lab Rite', 'Lab Bear'], library: n(8, 'Lab Elf') }, { battlefield: n(6, 'Island'), hand: ['Variable Chaser', 'Lab Relic'], library: ['Lab Bolt', ...n(7, 'Lab Elf')] }], { turn: 8 });
    const gp = bf(s, 'Ghostly Pilferer'), vc = inz(s, 'Variable Chaser', 'hand', 1), yes = [[/discard|draw/i, (q) => { s.note(`runner: asked: ${nm(s, s.snap.pending.seat)}`); return q.kind === 'may' ? true : 0; }, undefined, true]]; tapd(s, gp); s.note("runner: Lab Bolt is on top of Opp's library, so that Opp's draw for the turn makes the hand of the text"); fromEnd(s, 9, 1, 'main1'); zones(s, 'hand'); ch(s, gp); cast(s, vc, 1, n(3, 'Island')); s.show('Chaser cast'); cards(s); res(s, 'Chaser resolved'); ch(s, vc); s.note('runner: the prepared copy is cast through the permanent, so the "casts" line and its cost words name the Chaser');
    cast(s, vc, 1, n(3, 'Island')); s.show('Arc cast'); lands(s, 1); ch(s, vc); res(s, 'first trigger resolved'); res(s, 'second trigger resolved'); cards(s); ch(s, vc); res(s, 'Arc resolved', yes); cards(s); zones(s, 'graveyard'); goto_(s, 10, 'upkeep'); s.show('your upkeep'); ch(s, gp); ch(s, vc); res(s, 'untap trigger resolved', [[/pay|\{2\}/i, true, 0]]); lands(s); cards(s); goto_(s, 10, 'draw'); cards(s); zone(s, 'hand');
  },
  'R7c-111'() {
    const s = new S('R7c-111', [{ battlefield: ['Toph, Hardheaded Teacher', 'Skullclamp', 'Lab Bear', 'Lab Elf', ...n(3, 'Forest')], hand: ['Origin of Metalbending'] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }], { turn: 8 });
    const F = perms(s, 'Forest'), be = bf(s, 'Lab Bear'), el = bf(s, 'Lab Elf'), sc = bf(s, 'Skullclamp'); wear(s, sc, be); ch(s, be); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, be), 1]]); cast(s, 'Origin of Metalbending', 0, F.slice(0, 2), [[/choose 1 for|mode/i, { modes: [1] }, 0], [/target land|earthbend/i, these(s, F[0]), 0], [/target/i, these(s, be), 0]]); s.show('Origin cast'); lands(s); res(s, 'Toph trigger resolved'); ch(s, F[0]); res(s, 'Origin resolved'); ch(s, be); res(s, 'Kill resolved'); ch(s, be); zones(s, 'graveyard'); cards(s);
    use(s, sc, kw('equip'), 0, [F[2]], [[/target/i, these(s, el), 0]]); s.show('equip activated'); res(s, 'equip resolved'); ch(s, be); ch(s, el); s.show('trigger'); each(s, 'resolved'); cards(s); ch(s, sc); zone(s, 'graveyard');
  },
  'R7c-115'() {
    const s = new S('R7c-115', [{ battlefield: ['Sword of Hearth and Home', 'Lab Ox', 'Thranduil, Sindarin Liege', ...n(2, 'Forest')], library: ['Lab Rite', 'Island'] }, { battlefield: ['Elvish Warmaster'] }], { turn: 8 });
    const sw = bf(s, 'Sword of Hearth and Home'), ox = bf(s, 'Lab Ox'), th = bf(s, 'Thranduil, Sindarin Liege'), ew = bf(s, 'Elvish Warmaster', 1), is = s.t.players[0].zones.library[1]; use(s, sw, kw('equip'), 0, n(2, 'Forest'), [[/target/i, these(s, ox), 0]]); res(s, 'equip resolved'); ch(s, ox); att(s, [ox, th]); tryBlk(s, 'Elvish Warmaster blocks Lab Ox', [[ew, ox]]); blk(s); dmg(s, [[/target/i, these(s, th), 0]]); s.show('Sword trigger');
    res(s, 'Sword trigger resolved', [[/target/i, these(s, th), 0], [/search|basic/i, these(s, is), 0]]); ch(s, th); ch(s, is); combat(s); s.show('landfall trigger'); each(s, 'resolved'); all(s); lands(s); zones(s, 'exile');
  },
  'R7c-119'() {
    const s = new S('R7c-119', [{ battlefield: ['Karlach, Fury of Avernus', ...n(4, 'Swamp'), ...n(3, 'Mountain')], hand: ['The Balrog of Moria'] }, { battlefield: ['Lab Dragon', 'Lab Ox', ...SWAMPS], hand: ['Lab Kill'] }], { turn: 8 });
    const ka = bf(s, 'Karlach, Fury of Avernus'), ba = inz(s, 'The Balrog of Moria', 'hand'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); costs(s, ba); cast(s, ba, 0, [...n(4, 'Swamp'), ...n(3, 'Mountain')]); lands(s); res(s, 'Balrog resolved'); ch(s, ba); att(s, [ka, ba]); s.show('attack trigger'); res(s, 'Karlach trigger resolved'); ch(s, ka); ch(s, ba); blk(s, [[dr, ba]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Dragon': 5 }), 0]]); zones(s, 'graveyard'); ch(s, ba);
    goto_(s, 8, 'end_of_combat'); next(s, 'beginning_of_combat'); att(s, [ka, ba]); s.show('second attack'); ch(s, ka); ch(s, ba); each(s, 'resolved'); blk(s); dmg(s); next(s, 'main2'); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, ba), 1]]); res(s, 'Kill resolved'); s.show('dies trigger'); res(s, 'dies trigger resolved', [[/exile it|may exile|exile The Balrog/i, true, 0], [/target/i, these(s, ox), 0]]); zones(s, 'exile'); s.show('the new trigger'); each(s, 'resolved', [[/target/i, these(s, ox), 0]]); zones(s, 'exile'); zones(s, 'graveyard');
  },
  'R7c-123'() {
    const s = new S('R7c-123', [{ battlefield: ['Grim Hireling', 'Shadow the Hedgehog', ...n(2, 'Swamp')], hand: ['Dauthi Voidwalker'] }, { battlefield: n(2, 'Island'), hand: ['Lab No'] }, {}, { battlefield: ['Lab Bear'] }], { turn: 9 });
    const gh = bf(s, 'Grim Hireling'), sh = bf(s, 'Shadow the Hedgehog'), be = bf(s, 'Lab Bear', 3), dv_ = inz(s, 'Dauthi Voidwalker', 'hand'); att(s, [[gh, 1], [sh, 2]]); blk(s); dmg(s); s.show('triggers'); each(s, 'resolved'); many(s, 'Treasure'); next(s, 'main2'); const T = perms(s, 'Treasure'); use(s, gh, other, 0, ['Swamp'], [[/sacrifice/i, these(s, T[0], T[1]), 0], [/target/i, these(s, be), 0]], { x: 2 }); s.show('Hireling activated'); lands(s); float(s); res(s, 'Hireling ability resolved'); zones(s, 'graveyard');
    costs(s, dv_); const t3 = bf(s, 'Treasure'); cast(s, dv_, 0, ['Swamp', `${t3}:B`]); s.show('Voidwalker cast'); lands(s); tryCast(s, 'Lab No on Dauthi Voidwalker', 'Lab No', 1, dv_, n(2, 'Island')); zone(s, 'hand', 1); res(s, 'Voidwalker resolved'); ch(s, dv_); s.note(`Treasures: ${perms(s, 'Treasure').length}`);
  },
  'R7c-127'() {
    const s = new S('R7c-127', [{ battlefield: ['Myrel, Shield of Argive', 'Vito, Thorn of the Dusk Rose', ...n(5, 'Swamp')] }, { battlefield: ['Lab Ox', ...SWAMPS], hand: ['Lab Kill'] }], { turn: 8 });
    const my = bf(s, 'Myrel, Shield of Argive'), vi = bf(s, 'Vito, Thorn of the Dusk Rose'), ox = bf(s, 'Lab Ox', 1), so = plainTok(s, 'Soldier', [], 1, 1, 3, 'Artifact Creature'); att(s, [my, ...so]); res(s, 'Myrel trigger resolved'); many(s, 'Soldier'); use(s, vi, other, 0, n(5, 'Swamp')); lands(s); tryCast(s, 'Lab Kill on Vito', 'Lab Kill', 1, vi, SWAMPS); res(s, 'Vito ability resolved'); ch(s, my); blk(s, [[ox, my]]);
    dmg(s, [[/target/i, these(s, 'p1'), 0, true]]); s.show('Vito triggers'); each(s, 'resolved', [[/target/i, these(s, 'p1'), 0, true]], () => lives(s)); zones(s, 'graveyard'); ch(s, my);
  },
  'R7c-131'() {
    const s = new S('R7c-131', [{ battlefield: ['The Warring Triad', 'Iroas, God of Victory', 'Dryad of the Ilysian Grove', ...n(5, 'Forest')], hand: ['Boros Charm'], graveyard: n(7, 'Lab Rite') }, { battlefield: ['Lab Dragon', 'Scrounging Skyray'] }, { battlefield: ['Lab Ox'] }, {}], { turn: 9 });
    const tr = bf(s, 'The Warring Triad'), ir = bf(s, 'Iroas, God of Victory'), dy = bf(s, 'Dryad of the Ilysian Grove'), F = perms(s, 'Forest'), dr = bf(s, 'Lab Dragon', 1), sk = bf(s, 'Scrounging Skyray', 1), ox = bf(s, 'Lab Ox', 2); sick(s, tr); ch(s, tr); ch(s, ir); ch(s, F[0]); cast(s, 'Boros Charm', 0, [`${F[0]}:R`, `${F[1]}:W`], [[/choose 1 for|mode/i, { modes: [0] }, 0], [/target/i, these(s, 'p3'), 0]]); s.show('Charm cast'); lands(s); res(s, 'Charm resolved'); lives(s); s.note(`cards in your graveyard: ${s.t.players[0].zones.graveyard.length}`); ch(s, tr);
    att(s, [[tr, 1], [dy, 2]]); ch(s, dy); tryBlk(s, 'Lab Ox alone blocks the Dryad', [[ox, dy]]); tryBlk(s, 'Lab Dragon alone blocks the Triad', [[dr, tr]]); blk(s, [[dr, tr], [sk, tr]]); dmg(s, [[/divide|assign/i, dv(s, { 'Scrounging Skyray': 2, 'Lab Dragon': 3 }), 0]]); zones(s, 'graveyard'); ch(s, dr); ch(s, tr); ch(s, dy);
  },
  'R7c-135'() {
    const s = new S('R7c-135', [{ battlefield: ['Sephiroth, Fabled SOLDIER', 'Sanguine Bond', 'Lab Elf', 'Lab Ox'] }, { battlefield: ['Lab Bear', 'Lab Ox'] }], { turn: 8 });
    const se = bf(s, 'Sephiroth, Fabled SOLDIER'), el = bf(s, 'Lab Elf'), ox = bf(s, 'Lab Ox'), be = bf(s, 'Lab Bear', 1), oo = bf(s, 'Lab Ox', 1), T = [/target/i, these(s, 'p1'), 0, true]; att(s, [se, ox]); res(s, 'attack trigger resolved', [[/sacrifice/i, these(s, el), 0, true], T]); cards(s); each(s, 'resolved', [T], () => lives(s)); blk(s, [[be, se], [oo, ox]]); dmg(s, [T]); s.show('triggers'); zones(s, 'graveyard'); each(s, 'resolved', [T], () => { lives(s); ch(s, se); }); emblems(s); s.note(`the face up: ${s.t.cards[se].faceIndex ?? 0}`); lives(s);
  },
  'R7c-139'() {
    const s = new S('R7c-139', [{ battlefield: ['Grim Hireling', 'Lab Elf', ...n(8, 'Swamp')], hand: ['My Precious'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Bear'] }], { turn: 9 });
    const gh = bf(s, 'Grim Hireling'), el = bf(s, 'Lab Elf'), mp = inz(s, 'My Precious', 'hand'), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 2); costs(s, mp, 0, { half: 1 }); cast(s, mp, 0, n(2, 'Swamp'), [[/sacrifice/i, these(s, el), 0]], { half: 1 }); s.show('Allure cast'); lands(s); zone(s, 'graveyard'); res(s, 'Allure resolved'); cards(s); zone(s, 'exile'); offered(s, mp); costs(s, mp); attempt(s, 'Allure of Power again, from exile', () => cast(s, mp, 0, n(2, 'Swamp'), [[/sacrifice/i, these(s, gh), 0]], { half: 1 }, 'exile'));
    cast(s, mp, 0, n(3, 'Swamp'), [], {}, 'exile'); s.show('My Precious cast'); res(s, 'My Precious resolved'); use(s, mp, kw('equip'), 0, n(2, 'Swamp'), [[/target/i, these(s, gh), 0]]); lives(s); lands(s); res(s, 'equip resolved'); ch(s, gh); att(s, [gh]); tryBlk(s, 'Lab Ox blocks Grim Hireling', [[ox, gh]]); blk(s); dmg(s); each(s, 'resolved'); many(s, 'Treasure'); next(s, 'main2'); use(s, gh, other, 0, ['Swamp'], [[/sacrifice/i, these(s, ...perms(s, 'Treasure')), 0], [/target/i, these(s, be), 0]], { x: 2 }); lands(s); res(s, 'Hireling ability resolved'); zones(s, 'graveyard'); lives(s);
  },
  'R7c-143'() {
    const s = new S('R7c-143', [{ battlefield: ['Horizon Explorer', 'Rain of Riches', "Garruk's Uprising", ...n(2, 'Forest'), ...n(2, 'Mountain')], hand: ['Wild-Magic Sorcerer'], library: ['Mountain', 'Island', 'Maelstrom Wanderer', 'Plains', 'Elvish Warmaster', 'Swamp'] }, { battlefield: ['Lab Elf'] }], { turn: 8 });
    const he = bf(s, 'Horizon Explorer'), el = bf(s, 'Lab Elf', 1), ws = inz(s, 'Wild-Magic Sorcerer', 'hand'), ew = s.t.players[0].zones.library[4]; tokenSet(s, 'Treasure', 2); att(s, [he]); res(s, 'attack trigger resolved'); all(s); ch(s, he); blk(s, [[el, he]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Elf': 1 }), 0]]); zones(s, 'graveyard'); next(s, 'main2'); const la = bf(s, 'Lander'); abs(s, la); use(s, la, other, 0, n(2, 'Forest')); lands(s); const mt = s.t.players[0].zones.library.find((i) => s.name(i) === 'Mountain');
    res(s, 'Lander ability resolved', [[/search|basic/i, these(s, mt), 0]]); lands(s); lib(s); costs(s, ws); cast(s, ws, 0, [...n(3, 'Mountain'), 'Treasure:R']); s.show('Sorcerer cast'); lands(s); cards(s); res(s, 'cascade resolved', [[/cast|without paying/i, these(s, ew), 0, true]]); s.show('after cascade'); lib(s); each(s, 'resolved', [], () => cards(s)); all(s); s.note(`Treasures: ${perms(s, 'Treasure').length}`); lib(s);
  },
  'R7c-147'() {
    const s = new S('R7c-147', [{ battlefield: ['Captain Howler, Sea Scourge', 'Invisible Stalker', ...n(2, 'Mountain')], hand: ['Magmakin Artillerist'] }, { battlefield: ['Lab Ox', 'Lab Ox', ...SWAMPS], hand: ['Lab Kill'] }], { turn: 8 });
    const is = bf(s, 'Invisible Stalker'), ma = inz(s, 'Magmakin Artillerist', 'hand'), [o1, o2] = perms(s, 'Lab Ox', 1); att(s, [is]); use(s, ma, kw('cycling'), 0, n(2, 'Mountain'), [[/target/i, these(s, is), 0]], { zone: 'hand' }); s.show('cycled'); lands(s); zone(s, 'graveyard'); each(s, 'resolved', [[/target/i, these(s, is), 0]], () => { lives(s); cards(s); }); ch(s, is); tryCast(s, 'Lab Kill on Invisible Stalker', 'Lab Kill', 1, is, SWAMPS); tryBlk(s, 'a Lab Ox blocks Invisible Stalker', [[o1, is]]); tryBlk(s, 'both Lab Oxen block Invisible Stalker', [[o1, is], [o2, is]]); blk(s); dmg(s); each(s, 'resolved'); cards(s); lives(s);
  },
  'R7c-151'() {
    const s = new S('R7c-151', [{ battlefield: ['Improvised Arsenal', 'Lab Ox', 'Lab Relic', ...n(5, 'Mountain'), ...n(4, 'Forest')], hand: ["Tyvar's Stand"] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }], { turn: 8 });
    const ia = bf(s, 'Improvised Arsenal'), ox = bf(s, 'Lab Ox'), ts = inz(s, "Tyvar's Stand", 'hand'); wear(s, ia, ox); ch(s, ox); use(s, ia, says(/\{4\}\{R\}/), 0, [...n(4, 'Mountain'), 'Forest']); lands(s); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, ox), 1]]); costs(s, ts, 0, { x: 2 }); cast(s, ts, 0, n(3, 'Forest'), [[/target/i, these(s, ox), 0]], { x: 2 }); s.show('Stand cast'); lands(s); res(s, 'Stand resolved'); ch(s, ox); res(s, 'Kill resolved'); zones(s, 'graveyard'); res(s, 'copy ability resolved'); ch(s, ox);
    const tk = perms(s, 'Improvised Arsenal').find((i) => i !== ia) ?? s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken); ch(s, tk); use(s, tk, kw('equip'), 0, ['Mountain'], [[/target/i, these(s, ox), 0]]); lands(s); res(s, 'equip resolved'); ch(s, tk); ch(s, ia); ch(s, ox); att(s, [ox]); blk(s); dmg(s);
  },
  'R7c-155'() {
    const s = new S('R7c-155', [{ battlefield: ['U.S.S. Farragut, Bold Explorer', 'Forest', 'Island', 'Plains'], hand: ['Forest', 'Lt. Arex, Ever-Adapting', 'Planet Killer'], library: ['Mountain', 'Swamp', 'Lab Rite', ...n(8, 'Lab Elf')] }, { battlefield: [...ALL, 'Forest'] }], { turn: 8 });
    const fa = bf(s, 'U.S.S. Farragut, Bold Explorer'), ar = inz(s, 'Lt. Arex, Ever-Adapting', 'hand'), pk = inz(s, 'Planet Killer', 'hand'), [mt, sw] = s.t.players[0].zones.library; ch(s, fa); landNow(s, inz(s, 'Forest', 'hand')); res(s, 'Farragut trigger resolved', [[/hand|put|creature card/i, these(s, ar), 0, true]]); ch(s, ar); res(s, 'Arex trigger resolved', [[/hand|put|land card/i, these(s, mt, sw), 0, true]]); cards(s); lands(s); ch(s, ar); s.show('two Farragut triggers'); res(s, 'first Farragut trigger resolved', [[/hand|put|creature card/i, these(s, pk), 0, true]]); ch(s, pk);
    res(s, 'second Farragut trigger resolved', [[/hand|put|creature card/i, nothing, 0, true]]); all(s); zone(s, 'hand'); next(s, 'beginning_of_combat'); tryAtt(s, 'Lt. Arex alone attacks', [[ar, 1]]); att(s, [ar, pk]); blk(s); dmg(s); res(s, 'Planet Killer trigger resolved'); ch(s, pk); next(s, 'end'); s.show('end step'); cards(s); each(s, 'resolved', [], () => { cards(s); lib(s); }); all(s); lib(s);
  },
  'R7c-159'() {
    const s = new S('R7c-159', [{ battlefield: ['Kozilek, Butcher of Truth', 'Lab Bear'], exile: ['Greater Gargadon'], graveyard: ['Lab Rite', 'Lab Bolt'] }, { battlefield: ['Lab Relic', 'Lab Ox', ...n(2, 'Plains'), ...n(2, 'Mountain')], hand: ['Lab Exile'] }], { turn: 8 });
    const ko = bf(s, 'Kozilek, Butcher of Truth'), be = bf(s, 'Lab Bear'), gg = inz(s, 'Greater Gargadon', 'exile'), L = [...perms(s, 'Plains', 1), ...perms(s, 'Mountain', 1)]; counters(s, gg, 'time', 2); s.note('runner: Greater Gargadon lies in exile with two time counters by set-up; it was not suspended by the engine'); zone(s, 'exile'); att(s, [ko]); s.show('annihilator trigger'); cast(s, 'Lab Exile', 1, n(2, 'Plains'), [[/target/i, these(s, ko), 1]]); use(s, gg, other, 0, [], [[/sacrifice/i, these(s, ko), 0]], { zone: 'exile' }); s.show('Kozilek sacrificed');
    W(s, [[/sacrifice/i, these(s, ...L), 1, true]], () => each(s, 'resolved', [], () => { zone(s, 'exile'); zones(s, 'graveyard'); })); cards(s); zones(s, 'graveyard'); lib(s); all(s, 1); lands(s, 1); who(s); use(s, gg, other, 0, [], [[/sacrifice/i, these(s, be), 0]], { zone: 'exile' }); s.show('Bear sacrificed'); res(s, 'Gargadon ability resolved'); zone(s, 'exile'); s.show('last counter trigger'); res(s, 'last counter trigger resolved', [[/cast|without paying/i, these(s, gg), 0]]); s.show('Gargadon cast'); each(s, 'resolved'); ch(s, gg); combat(s); next(s, 'end_of_combat'); lives(s); zones(s, 'graveyard'); zone(s, 'exile');
  },
  'R7c-163'() {
    const s = new S('R7c-163', [{ battlefield: ['Forest', 'Plains', 'Island'], hand: ['Cosmic Rebirth'], graveyard: ['Wall of Frost'] }, { battlefield: ['Lab Ox', 'Lab Bear', ...SWAMPS], hand: ['Lab Kill'] }], { turn: 8 });
    const wf = inz(s, 'Wall of Frost', 'graveyard'), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1), see = () => { ch(s, ox); ch(s, be); }; fromEnd(s, 9, 1, 'main1'); att(s, [ox, be], 0); cast(s, 'Cosmic Rebirth', 0, ['Forest', 'Plains', 'Island'], [[/target/i, these(s, wf), 0]]); s.show('Rebirth cast'); lands(s); res(s, 'Rebirth resolved', [[/battlefield/i, true, 0]]); lives(s); ch(s, wf); blk(s, [[wf, ox]]); s.show('block trigger'); res(s, 'block trigger resolved'); fx(s); dmg(s); ch(s, wf); see(); next(s, 'main2');
    cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, wf), 1]]); res(s, 'Kill resolved'); zones(s, 'graveyard'); goto_(s, 10, 'main1'); see(); goto_(s, 11, 'upkeep'); s.show("Opp's next upkeep"); see(); goto_(s, 12, 'main1'); goto_(s, 13, 'upkeep'); s.show("Opp's upkeep after that"); see();
  },
  'R7c-167'() {
    const s = new S('R7c-167', [{ battlefield: [...n(3, 'Forest'), ...n(3, 'Island'), ...n(2, 'Mountain')], hand: ['Maelstrom Wanderer'], library: ['Mountain', 'Entish Restoration', 'Island', 'Plains', 'Tannuk, Memorial Ensign', 'Swamp'] }, {}], { turn: 8 });
    const mw = inz(s, 'Maelstrom Wanderer', 'hand'), l0 = s.t.players[0].zones.library, er = l0[1], ta = l0[4], mt = bf(s, 'Mountain'); cast(s, mw, 0, [...n(3, 'Forest'), ...n(3, 'Island'), ...n(2, 'Mountain')]); s.show('Wanderer cast'); lands(s); lib(s); res(s, 'first cascade resolved', [[/cast|without paying/i, these(s, er), 0, true]]); s.show('Restoration cast'); lib(s); const two = (q) => { const l = q.among ?? []; return q.kind === 'may' ? true : [l.find((i) => s.name(i) === 'Swamp'), l.find((i) => s.name(i) === 'Plains')].filter(Boolean); };
    res(s, 'Restoration resolved', [[/sacrifice/i, these(s, mt), 0], [/search|basic/i, two, 0]]); lands(s); zones(s, 'graveyard'); lives(s); res(s, 'second cascade resolved', [[/cast|without paying/i, these(s, ta), 0, true]]); s.show('Tannuk cast'); res(s, 'Tannuk resolved'); lives(s); res(s, 'Wanderer resolved'); lib(s); all(s); att(s, [mw, ta]); blk(s); dmg(s);
  },
  'R7c-171'() {
    const s = new S('R7c-171', [{ battlefield: ['Lathril, Blade of the Elves', 'Elvish Warmaster', ...n(7, 'Forest')] }, { battlefield: ['Lab Ox', ...SWAMPS], hand: ['Lab Kill'] }], { turn: 8 });
    const la = bf(s, 'Lathril, Blade of the Elves'), ew = bf(s, 'Elvish Warmaster'), ox = bf(s, 'Lab Ox', 1); att(s, [la]); tryBlk(s, 'Lab Ox alone blocks Lathril', [[ox, la]]); blk(s); use(s, ew, other, 0, n(7, 'Forest')); lands(s); res(s, 'Warmaster ability resolved'); ch(s, la); ch(s, ew); dmg(s); s.show('Lathril trigger'); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, la), 1]]); res(s, 'Kill resolved'); zones(s, 'graveyard'); res(s, 'Lathril trigger resolved'); many(s, 'Elf Warrior'); s.show('Warmaster trigger'); each(s, 'resolved'); many(s, 'Elf Warrior'); ch(s, ew); lives(s);
  },
  'R7c-175'() {
    const s = new S('R7c-175', [{ battlefield: ['Oswald Fiddlebender', 'Lab Relic', 'Improvised Arsenal', ...n(5, 'Plains')], hand: ['Unidentified Hovership', 'Dispatch'], library: ['Lab Rite', 'The One Ring'] }, { battlefield: ['Lab Ox'], library: ['Lab Bear', 'Forest'] }, { battlefield: ['Lab Dragon'] }, {}], { turn: 9 });
    const os = bf(s, 'Oswald Fiddlebender'), uh = inz(s, 'Unidentified Hovership', 'hand'), ox = bf(s, 'Lab Ox', 1), dr = bf(s, 'Lab Dragon', 2), ring = s.t.players[0].zones.library[1], fo = s.t.players[1].zones.library[1]; cast(s, uh, 0, n(3, 'Plains')); res(s, 'Hovership resolved', [[/target/i, these(s, ox), 0]]); res(s, 'enter trigger resolved'); zones(s, 'exile'); use(s, os, other, 0, ['Plains'], [[/sacrifice/i, these(s, uh), 0]]); s.show('Oswald activated'); lands(s);
    res(s, 'leave trigger resolved', [[/manifest|dread|battlefield|graveyard|choose/i, (q) => { s.note(`runner: the question goes to ${nm(s, s.snap.pending.seat)} (${q.kind})`); return these(s, fo)(q); }, undefined]]); zones(s, 'exile'); zones(s, 'graveyard'); ch(s, fo, 'the manifested card'); seenBy(s, fo, 0); res(s, 'Oswald ability resolved', [[/search|artifact/i, these(s, ring), 0]]); ch(s, ring); s.show('stack now'); fx(s); cast(s, 'Dispatch', 0, ['Plains'], [[/target/i, these(s, dr), 0]]); res(s, 'Dispatch resolved'); ch(s, dr); zones(s, 'exile');
  },
  'R7c-179'() {
    const s = new S('R7c-179', [{ battlefield: ['Wolverine Riders', ...n(7, 'Island')], hand: ['Thranduil, Sindarin Liege'], library: ['Forest', 'Lab Rite', 'Island', 'Lab Bear', ...n(4, 'Lab Elf')] }, {}, {}, {}], { turn: 9 });
    const th = inz(s, 'Thranduil, Sindarin Liege', 'hand'), wr = bf(s, 'Wolverine Riders'), [fo, , is] = s.t.players[0].zones.library; costs(s, th, 0, { half: 1 }); cast(s, th, 0, n(3, 'Island'), [], { half: 1 }); s.show('Rally cast'); lands(s); res(s, 'Rally resolved', [[/land|hand/i, these(s, fo, is), 0]]); zone(s, 'hand'); zone(s, 'graveyard'); zone(s, 'exile'); offered(s, th); costs(s, th); attempt(s, 'Silvan Rally again, from exile', () => cast(s, th, 0, n(3, 'Island'), [], { half: 1 }, 'exile')); cast(s, th, 0, n(4, 'Island'), [], {}, 'exile'); s.show('Thranduil cast'); lands(s); res(s, 'Thranduil resolved'); each(s, 'resolved', [], () => lives(s)); ch(s, th); ch(s, wr);
    landNow(s, fo); s.show('Forest played'); each(s, 'resolved', [], () => lives(s)); many(s, 'Elf'); goto_(s, 10, 'upkeep'); s.show("Opp's upkeep"); each(s, 'resolved', [], () => lives(s)); all(s);
  },
  'R7c-183'() {
    const s = new S('R7c-183', [{ battlefield: ['Enduring Courage', ...n(6, 'Swamp')], hand: ['The Rise of Sozin'] }, { battlefield: ['Elvish Warmaster', 'Vito, Thorn of the Dusk Rose'] }, { battlefield: ['Lab Dragon'] }, {}], { turn: 9 });
    const ec = bf(s, 'Enduring Courage'), rs = inz(s, 'The Rise of Sozin', 'hand'), ew = bf(s, 'Elvish Warmaster', 1), vi = bf(s, 'Vito, Thorn of the Dusk Rose', 1), name = (q) => { s.note(`runner: ${q.kind}${q.options ? `, ${q.options.length} names offered` : ''}`); if (q.options) { const k = q.options.findIndex((o) => /^Vito, Thorn/.test(o)); s.note(`runner: "Vito, Thorn of the Dusk Rose" is ${k < 0 ? 'not ' : ''}among them`); return Math.max(0, k); } return these(s, vi)(q); };
    cast(s, rs, 0, n(6, 'Swamp')); lands(s); res(s, 'Saga resolved'); ch(s, rs); s.show('chapter I'); each(s, 'resolved', [], () => zones(s, 'graveyard')); ch(s, ec); W(s, [[/target|which opponent/i, these(s, 'p1'), 0, true]], () => goto_(s, 13, 'main1')); ch(s, rs); s.show('chapter II'); each(s, 'resolved', [[/name/i, name, 0], [/target/i, these(s, 'p1'), 0], [/exile|search|up to/i, these(s, vi), 0, true]]); zones(s, 'exile'); zones(s, 'graveyard'); goto_(s, 17, 'main1'); s.show('chapter III'); each(s, 'resolved'); ch(s, rs); ch(s, ec);
    att(s, [rs]); each(s, 'attack trigger resolved'); float(s); blk(s); float(s); dmg(s); s.show('damage trigger'); each(s, 'resolved', [[/choose a target/i, these(s, ew), 0, true], [/X|pay|\{R\}/, (q) => { s.note(`runner: ${q.kind}: ${q.text}`); return payX(s, 2)(q); }, 0, true]], () => float(s)); ch(s, ew); all(s); combat(s); zones(s, 'graveyard'); next(s, 'main2'); float(s);
  },
  'R7c-187'() {
    const s = new S('R7c-187', [{ battlefield: ['Teysa Karlov', 'Sephiroth, Fabled SOLDIER', ...n(2, 'Plains'), ...ALL, ...SWAMPS], hand: ['Soul Partition', 'Lab Kill'] }, { battlefield: ['Vito, Thorn of the Dusk Rose', 'Lab Bear', ...n(5, 'Swamp')] }], { turn: 8 });
    const vi = bf(s, 'Vito, Thorn of the Dusk Rose', 1), be = bf(s, 'Lab Bear', 1), se = bf(s, 'Sephiroth, Fabled SOLDIER'), T = [/target/i, these(s, 'p1'), 0, true]; cast(s, 'Soul Partition', 0, n(2, 'Plains'), [[/target/i, these(s, vi), 0]]); res(s, 'Partition resolved'); s.show('stack now'); zones(s, 'exile'); cast(s, 'Lab Kill', 0, SWAMPS, [[/target/i, these(s, be), 0]]); res(s, 'Kill resolved', [T]); s.show('triggers'); each(s, 'resolved', [T], () => lives(s)); ch(s, se); goto_(s, 9, 'main1'); costs(s, vi, 1); offered(s, vi, 1); s.note(`mana value of the card: ${s.t.defs[s.t.cards[vi].defId].manaValue}`);
    attempt(s, 'Vito with only four Swamps', () => cast(s, vi, 1, n(4, 'Swamp'), [], {}, 'exile')); short(s); cast(s, vi, 1, n(5, 'Swamp'), [], {}, 'exile'); s.show('Vito cast'); lands(s, 1); res(s, 'Vito resolved'); ch(s, vi);
  },
  'R7c-191'() {
    const s = new S('R7c-191', [{ battlefield: ["Kroxa, Titan of Death's Hunger", ...n(2, 'Swamp'), ...n(4, 'Mountain')], hand: ["Sheoldred's Edict", 'Seize the Day'] }, { battlefield: ['Lab Ox', 'Lab Bear'], hand: ['Forest'] }, {}, { battlefield: ['Lab Elf'], hand: ['Lab Rite'] }], { turn: 9 });
    say(s, 'Kroxa is put there by set-up; that it escaped on an earlier turn is not on record'); const kr = bf(s, "Kroxa, Titan of Death's Hunger"), be = bf(s, 'Lab Bear', 1), el = bf(s, 'Lab Elf', 3); plainTok(s, 'Citizen', ['G', 'W'], 1, 1, 1, 'Creature', 2); cast(s, "Sheoldred's Edict", 0, n(2, 'Swamp'), [[/choose 1 for|mode/i, { modes: [0] }, 0]]); res(s, 'Edict resolved', [[/sacrifice/i, these(s, be), 1], [/sacrifice/i, these(s, el), 3]]); zones(s, 'graveyard'); all(s, 2); att(s, [[kr, 1]]); res(s, 'Kroxa trigger resolved'); lives(s); zones(s, 'graveyard'); zones(s, 'hand'); blk(s); dmg(s);
    next(s, 'main2'); cast(s, 'Seize the Day', 0, n(4, 'Mountain'), [[/target/i, these(s, kr), 0]]); res(s, 'Seize resolved'); ch(s, kr); att(s, [[kr, 2]]); res(s, 'Kroxa trigger resolved'); lives(s); blk(s); dmg(s); people(s); next(s, 'main2'); who(s); ch(s, kr);
  },
  'R7c-195'() {
    const s = new S('R7c-195', [{ battlefield: ['Master of Ceremonies', 'Growing Rites of Itlimoc', 'Lab Bear', 'Lab Elf'] }, {}, {}], { turn: 9 });
    const gr = bf(s, 'Growing Rites of Itlimoc'), pick1 = (re) => (q) => { s.note(`runner: asked: ${nm(s, s.snap.pending.seat)}`); return say1(s, re)(q); }; fromEnd(s, 9, 0, 'upkeep'); s.show('upkeep'); res(s, 'Ceremonies trigger resolved', [[/./, pick1(/Citizen/), 1, true], [/./, pick1(/Treasure/), 2, true]]); all(s); all(s, 1); all(s, 2); cards(s); goto_(s, 9, 'end'); s.show('end step'); ch(s, gr); res(s, 'Rites trigger resolved'); ch(s, gr); s.note(`the face up: ${s.t.cards[gr].faceIndex ?? 0}`); s.note(`abilities of the back: ${s.behaviourOf(s.t.cards[gr].defId).faces[1].abilities.map((a, i) => `#${i} ${JSON.stringify(a).slice(0, 200)}`).join(' | ')}`);
    use(s, gr, 1, 0, [], [], { face: 1, color: 'G' }); float(s); ch(s, gr); goto_(s, 10, 'upkeep'); s.show("Opp's upkeep");
  },
  'R7c-199'() {
    const s = new S('R7c-199', [{ battlefield: n(3, 'Swamp'), hand: ['Iridescent Vinelasher', 'Forest'] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }, {}], { turn: 9 });
    const iv = inz(s, 'Iridescent Vinelasher', 'hand'); costs(s, iv); costs(s, iv, 0, { offspring: true }); cast(s, iv, 0, n(3, 'Swamp'), [], { offspring: true }); s.show('Vinelasher cast'); lands(s); res(s, 'Vinelasher resolved'); ch(s, iv); s.show('offspring trigger'); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, iv), 1]]); res(s, 'Kill resolved'); zones(s, 'graveyard'); res(s, 'offspring trigger resolved'); many(s, 'Iridescent Vinelasher'); s.show('stack now'); W(s, [[/target|which opponent/i, these(s, 'p2'), 0]], () => landNow(s, inz(s, 'Forest', 'hand'))); s.show('landfall trigger'); each(s, 'resolved'); lives(s);
  },
  'R7c-203'() {
    const s = new S('R7c-203', [{ battlefield: ['Athreos, God of Passage', 'Ojer Axonil, Deepest Might'] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }, {}, {}], { turn: 9 });
    const at = bf(s, 'Athreos, God of Passage'), ax = bf(s, 'Ojer Axonil, Deepest Might'); fromEnd(s, 10, 1, 'main1'); ch(s, at); order(s, /^Ojer/i, /^Athreos/i); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, ax), 1]]); res(s, 'Kill resolved', [[/target|which opponent/i, these(s, 'p2'), 0]]); s.show('two triggers'); zone(s, 'graveyard'); res(s, 'Athreos trigger resolved', [[/pay|life/i, (q) => { s.note(`runner: asked: ${nm(s, s.snap.pending.seat)} (${q.kind})`); return q.options ? Math.max(0, q.options.findIndex((o) => /pay/i.test(o) && !/don't|not/i.test(o))) : true; }, undefined]]); lives(s); zone(s, 'graveyard'); zone(s, 'hand'); res(s, 'Axonil trigger resolved'); ch(s, ax); s.note(`the face up: ${s.t.cards[ax].faceIndex ?? 0}`); lives(s);
  },
  'R7c-207'() {
    const s = new S('R7c-207', [{ battlefield: ['Living Laser', 'Scrounging Skyray', ...n(3, 'Island')], hand: ['Seasoned Cryomancer'], library: ['Lab Rite', 'Forest', ...n(4, 'Lab Elf')] }, { battlefield: ['Lab Dragon'] }], { turn: 8 });
    const ll = bf(s, 'Living Laser'), sk = bf(s, 'Scrounging Skyray'), dr = bf(s, 'Lab Dragon', 1), [ri, fo] = s.t.players[0].zones.library, T = [/target/i, these(s, dr), 0]; cast(s, 'Seasoned Cryomancer', 0, n(3, 'Island')); res(s, 'Cryomancer resolved'); res(s, 'enter trigger resolved', [[/discard/i, these(s, ri, fo), 0], T]); zone(s, 'graveyard'); s.show('triggers'); each(s, 'resolved', [T]); ch(s, dr); ch(s, sk); att(s, [ll, sk]); res(s, 'Laser trigger resolved'); many(s, 'Living Laser'); s.show('stack now'); combat(s); blk(s); dmg(s);
    next(s, 'end'); s.show('end step'); each(s, 'resolved'); many(s, 'Living Laser'); zones(s, 'exile'); goto_(s, 9, 'upkeep'); s.show("Opp's upkeep"); ch(s, dr);
  },
  'R7c-211'() {
    const s = new S('R7c-211', [{ battlefield: ['Magmakin Artillerist', 'Ghostly Pilferer', ...n(3, 'Island')], hand: ["You Find the Villains' Lair", 'Swamp'] }, { battlefield: ['Lab Ox', ...n(3, 'Mountain')], graveyard: ['Seize the Day'] }, {}], { turn: 9 });
    const gp = bf(s, 'Ghostly Pilferer'), ox = bf(s, 'Lab Ox', 1), sd = inz(s, 'Seize the Day', 'graveyard', 1), sw = inz(s, 'Swamp', 'hand'); fromEnd(s, 10, 1, 'main2'); tapd(s, ox); life(s, 2, 37); s.note("runner: Lab Ox's attack on Cara is set up (tapped, Cara at 37), not played"); costs(s, sd, 1); cast(s, sd, 1, n(3, 'Mountain'), [[/target/i, these(s, ox), 1]], { alt: 'flashback' }, 'graveyard'); s.show('Seize cast'); lands(s, 1); res(s, 'Pilferer trigger resolved'); cards(s);
    cast(s, "You Find the Villains' Lair", 0, n(3, 'Island'), [[/choose 1 for|mode/i, { modes: [0] }, 0], [/target/i, these(s, sd), 0]]); s.show('Lair cast'); res(s, 'Lair resolved'); zones(s, 'exile'); zones(s, 'graveyard'); ch(s, ox); cards(s); use(s, gp, other, 0, [], [[/discard/i, these(s, sw), 0]]); s.show('Swamp discarded'); each(s, 'resolved', [], () => lives(s)); cards(s); next(s, 'end'); s.show('end step');
  },
  'R7c-215'() {
    const s = new S('R7c-215', [{ battlefield: ['Belladonna Took', 'Plains', ...n(4, 'Forest')], hand: ["Avacyn's Pilgrim", 'March of the Multitudes'] }, {}, {}], { turn: 9 });
    const bt = bf(s, 'Belladonna Took'), ap = inz(s, "Avacyn's Pilgrim", 'hand'), mm = inz(s, 'March of the Multitudes', 'hand'); cast(s, ap, 0, ['Forest']); res(s, 'Pilgrim resolved'); s.show('stack now'); attempt(s, "the Pilgrim's own mana ability", () => use(s, ap, mana, 0, [])); costs(s, mm, 0, { x: 3 }); cast(s, mm, 0, ['Plains', ...n(3, 'Forest')], [[/convoke/i, these(s, bt, ap), 0]], { x: 3 }); s.show('March cast'); lands(s); ch(s, bt); ch(s, ap); float(s); res(s, 'March resolved'); s.show('triggers'); each(s, 'resolved', [], () => { lives(s); cards(s); ch(s, bt); }); all(s);
  },
  'R7c-219'() {
    const s = new S('R7c-219', [{ battlefield: n(3, 'Mountain'), hand: ['Chain Lightning'] }, { battlefield: ['Lab Ox', ...n(2, 'Mountain')] }], { turn: 8 });
    const ox = bf(s, 'Lab Ox', 1), yes = (q) => { s.note(`runner: asked: ${nm(s, s.snap.pending.seat)} (${q.kind}); Lab Ox is in ${s.zoneOf(ox)}`); return q.kind === 'pay' ? s.payFor(q) : q.options ? 0 : true; }, A = [[/target/i, these(s, 'p0'), 1, true], [/target/i, these(s, 'p1'), 0, true], [/pay|cop/i, yes, undefined, true]], see = () => { lives(s); lands(s); lands(s, 1); zones(s, 'graveyard'); }; cast(s, 'Chain Lightning', 0, ['Mountain'], [[/target/i, these(s, ox), 0]]);
    res(s, 'Chain Lightning resolved', A); s.show('the copy'); see(); res(s, 'first copy resolved', A); s.show('the second copy'); see(); res(s, 'second copy resolved', A); see(); s.show('at the end');
  },
});
