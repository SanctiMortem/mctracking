// @ts-nocheck
/** Audit round 7, chunk c4: transcripts of the described plays. `npx tsx <this file> R7c-004 …` plays some, without ids all. */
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
  'R7c-004'() {
    const s = new S('R7c-004', [{ battlefield: ['Hallowed Haunting', ...n(4, 'Forest'), ...n(4, 'Plains')], hand: ['Rite of Harmony', 'Journey to Nowhere'] }, { battlefield: ['Lab Bear'] }], { turn: 8 });
    const rh = inz(s, 'Rite of Harmony', 'hand'), jn = inz(s, 'Journey to Nowhere', 'hand'), be = bf(s, 'Lab Bear', 1), T = [/target/i, these(s, be), 0, true]; costs(s, rh); cast(s, rh, 0, ['Forest', 'Plains']); res(s, 'Rite resolved'); zone(s, 'graveyard'); lands(s); costs(s, rh); cast(s, rh, 0, ['Forest', 'Forest', 'Plains', 'Plains'], [], { alt: 'flashback' }, 'graveyard'); lands(s); res(s, 'flashback Rite resolved'); zones(s, 'exile'); all(s); cards(s);
    order(s, /^Journey/i); costs(s, jn); cast(s, jn, 0, ['Forest', 'Plains']); s.show('Journey cast'); lands(s); res(s, 'Haunting trigger resolved'); all(s); s.show('draw triggers'); res(s, 'draw trigger 1 resolved'); cards(s); res(s, 'draw trigger 2 resolved'); cards(s); res(s, 'Journey resolved', [T]); s.show('triggers of Journey entering'); W(s, [T], () => each(s, 'resolved', [], () => cards(s))); zones(s, 'exile'); zone(s, 'graveyard'); all(s);
  },
  'R7c-008'() {
    const s = new S('R7c-008', [{ battlefield: ['Lab Ox', 'Lab Bear', ...n(7, 'Mountain')], hand: ['Seize the Day'] }, {}, {}], { turn: 9 });
    const ox = bf(s, 'Lab Ox'), be = bf(s, 'Lab Bear'), sd = inz(s, 'Seize the Day', 'hand'), T = [[/target/i, these(s, ox), 0]]; costs(s, sd); cast(s, sd, 0, n(4, 'Mountain'), T); lands(s); res(s, 'Seize resolved'); fx(s); att(s, [[ox, 1]]); blk(s); dmg(s); next(s, 'main2'); s.show('the main phase after the first combat'); ch(s, ox); costs(s, sd); cast(s, sd, 0, n(3, 'Mountain'), T, { alt: 'flashback' }, 'graveyard'); lands(s); res(s, 'flashback Seize resolved'); zone(s, 'exile'); zone(s, 'graveyard'); ch(s, ox);
    att(s, [[ox, 2]]); blk(s); dmg(s); next(s, 'main2'); s.show('the main phase after the second combat'); next(s, 'beginning_of_combat'); s.show('the third combat phase'); ch(s, ox); tryAtt(s, 'Lab Ox attacks Opp', [[ox, 1]]); att(s, [[be, 1]]); blk(s); dmg(s); next(s, 'main2'); s.show('the main phase after the third combat'); next(s, 'end'); lives(s);
  },
  'R7c-012'() {
    const s = new S('R7c-012', [{ battlefield: ['Mondrak, Glory Dominus', 'Warren Soultrader', ...n(4, 'Swamp')], hand: ['Hunted Bonebrute'] }, {}, {}, {}], { turn: 9 });
    const mo = bf(s, 'Mondrak, Glory Dominus'), ws = bf(s, 'Warren Soultrader'), hb = inz(s, 'Hunted Bonebrute', 'hand'); costs(s, hb); W(s, [[/target|which opponent/i, these(s, 'p2'), 0]], () => { cast(s, hb, 0, n(3, 'Swamp')); lands(s); res(s, 'Bonebrute resolved'); }); s.show('enter trigger'); res(s, 'enter trigger resolved'); for (const k of [0, 1, 2, 3]) s.note(`${nm(s, k)}: ${perms(s, 'Dog', k).length} Dogs`); many(s, 'Dog', 2);
    use(s, ws, other, 0, [], [[/sacrifice/i, these(s, hb), 0]]); s.show('Soultrader activated'); lives(s); res(s, 'top of the stack resolved'); lives(s); res(s, 'next one resolved'); many(s, 'Treasure'); use(s, mo, other, 0, ['Swamp'], [[/sacrifice/i, these(s, ...perms(s, 'Treasure')), 0], [/\/P|phyrexian|life/i, opt(s, /life/i), 0, true]]); s.show('Mondrak activated'); lives(s); lands(s); float(s); res(s, 'Mondrak ability resolved'); ch(s, mo); many(s, 'Treasure'); lives(s);
  },
  'R7c-016'() {
    const s = new S('R7c-016', [{ battlefield: ['The Fire Crystal', ...n(9, 'Mountain')], hand: ['Charred Foyer // Warped Space'], library: ['Scourge of Valkas'] }, {}], { turn: 8 });
    const rm = inz(s, 'Charred Foyer', 'hand'), sv = s.t.players[0].zones.library[0], doors = () => s.note(`doors: ${JSON.stringify(s.t.cards[rm].chosen ?? {})}`); costs(s, rm, 0, { half: 0 }); cast(s, rm, 0, n(3, 'Mountain'), [], { half: 0 }); s.show('Foyer cast'); lands(s); res(s, 'Foyer resolved'); ch(s, rm); doors(); prio(s, 0); s.act({ kind: 'unlock', seat: 0, iid: rm, door: 1, pay: { sources: s.sources(n(6, 'Mountain'), 0) } }, 'unlocks Warped Space (taps 6 Mountains)'); s.replies(); s.show('Warped Space unlocked'); lands(s); ch(s, rm); doors();
    goto_(s, 9, 'upkeep'); s.show("Opp's upkeep"); goto_(s, 10, 'upkeep'); s.show('your upkeep'); res(s, 'Foyer trigger resolved'); zone(s, 'exile'); goto_(s, 10, 'main1'); lands(s); costs(s, sv); offered(s, sv); W(s, [[/target/i, these(s, 'p1'), 0]], () => { cast(s, sv, 0, [], [], { alt: 'other' }, 'exile'); s.show('Scourge cast'); lands(s); float(s); res(s, 'Scourge resolved'); }); s.show('Scourge trigger'); res(s, 'Scourge trigger resolved'); lives(s); ch(s, sv); att(s, [sv]); blk(s); dmg(s);
  },
  'R7c-020'() {
    const s = new S('R7c-020', [{ battlefield: ['Lab Ox', 'Lab Relic', ...n(9, 'Mountain')], hand: ['Vandalblast', 'Blasphemous Act'] }, { battlefield: ['Lab Bear', 'Ornithopter of Paradise'] }, { battlefield: ['Lab Dragon', 'Survey Mechan'] }, { battlefield: ['Lab Elf', 'Lab Ox', 'Lab Relic'] }], { turn: 9 });
    const vb = inz(s, 'Vandalblast', 'hand'), ba = inz(s, 'Blasphemous Act', 'hand'); costs(s, vb); costs(s, ba); cast(s, vb, 0, n(5, 'Mountain'), [], { alt: 'overload' }); s.show('Vandalblast cast'); lands(s); res(s, 'Vandalblast resolved'); zones(s, 'graveyard'); all(s); costs(s, ba); cast(s, ba, 0, n(4, 'Mountain')); s.show('Blasphemous Act cast'); lands(s); res(s, 'Blasphemous Act resolved'); zones(s, 'graveyard'); for (const k of [0, 1, 2, 3]) all(s, k); lives(s);
  },
  'R7c-024'() {
    const s = new S('R7c-024', [{ battlefield: n(8, 'Forest'), hand: ['Den Protector'], graveyard: ['Badgermole'] }, { battlefield: ['Lab Ox', 'Lab Bear', 'Lab Elf'] }], { turn: 8 });
    const F = perms(s, 'Forest'), dp = inz(s, 'Den Protector', 'hand'), bm = inz(s, 'Badgermole', 'graveyard'), [ox, be, el] = ['Lab Ox', 'Lab Bear', 'Lab Elf'].map((x) => bf(s, x, 1)); costs(s, dp, 0, { faceDown: 'megamorph' }); cast(s, dp, 0, F.slice(0, 3), [], { faceDown: 'megamorph' }); s.show('cast face down'); lands(s); res(s, 'face-down spell resolved'); ch(s, dp, 'face down'); goto_(s, 10, 'main1'); lands(s); W(s, [[/target/i, these(s, bm), 0]], () => faceUp(s, dp, 0, F.slice(0, 2))); s.show('turned face up'); lands(s); ch(s, dp); res(s, 'face-up trigger resolved'); zone(s, 'hand');
    costs(s, bm); cast(s, bm, 0, F.slice(2, 7)); lands(s); res(s, 'Badgermole resolved', [[/target/i, these(s, F[7]), 0]]); res(s, 'earthbend trigger resolved'); ch(s, F[7]); ch(s, dp); ch(s, bm); att(s, [dp, F[7]]); tryBlk(s, 'Lab Bear blocks Den Protector', [[be, dp]]); tryBlk(s, 'Lab Ox blocks Den Protector', [[ox, dp]]); blk(s, [[el, F[7]]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Elf': 1 }), 0]]); zones(s, 'graveyard'); ch(s, F[7]); ch(s, dp);
  },
  'R7c-028'() {
    const s = new S('R7c-028', [{ command: ['Kolodin, Triumph Caster'], battlefield: ['Sram, Senior Edificer', 'Cloudspire Coordinator', ...n(5, 'Plains'), ...n(4, 'Mountain')], hand: ["Smuggler's Copter"], graveyard: ['From Father to Son'], library: ['Lab Rite', 'Lab Bear', 'Reaver Titan', ...n(8, 'Lab Elf')] }, {}, {}, {}], { turn: 9 });
    const cc = bf(s, 'Cloudspire Coordinator'), ff = inz(s, 'From Father to Son', 'graveyard'), rt = s.t.players[0].zones.library[2]; cast(s, "Smuggler's Copter", 0, n(2, 'Mountain')); s.show('Copter cast'); res(s, 'Sram trigger resolved'); cards(s); s.show('Copter still on the stack'); res(s, 'Copter resolved'); costs(s, ff); cast(s, ff, 0, [...n(5, 'Plains'), ...n(2, 'Mountain')], [], { alt: 'flashback' }, 'graveyard'); s.show('Father to Son cast'); lands(s); res(s, 'Father to Son resolved', [[/search|vehicle/i, these(s, rt), 0]]); ch(s, rt); s.show('stack now'); cards(s); zone(s, 'exile'); zone(s, 'graveyard');
    use(s, cc, other, 0, []); res(s, 'Coordinator ability resolved'); many(s, 'Pilot'); ch(s, cc); cards(s);
  },
  'R7c-032'() {
    const s = new S('R7c-032', [{ battlefield: ['Voja, Jaws of the Conclave', 'Cemetery Prowler', 'Wargling', 'Lab Elf'] }, { battlefield: ['Lab Ox'], graveyard: ['Lab Bear'] }], { turn: 8 });
    const vo = bf(s, 'Voja, Jaws of the Conclave'), cp = bf(s, 'Cemetery Prowler'), wa = bf(s, 'Wargling'), ox = bf(s, 'Lab Ox', 1), be = inz(s, 'Lab Bear', 'graveyard', 1); order(s, /^Wargling/i, /^Cemetery/i, /^Voja/i); att(s, [vo, cp, wa]); s.show('three triggers'); res(s, 'Voja trigger resolved'); all(s); cards(s); res(s, 'Prowler trigger resolved', [[/exile|card/i, these(s, be), 0]]); zones(s, 'exile'); res(s, 'Wargling trigger resolved'); all(s); blk(s, [[ox, cp]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Ox': 3 }), 0]]); zones(s, 'graveyard'); all(s);
  },
  'R7c-036'() {
    const s = new S('R7c-036', [{ battlefield: ['Tributary Instructor', 'Lab Bear', 'Lab Bear'] }, { battlefield: ['Lab Dragon', 'Lab Ox'] }], { turn: 8 });
    const ti = bf(s, 'Tributary Instructor'), [ba, bb] = perms(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); att(s, [ti, ba, bb], 1, [[/target/i, these(s, ba), 0]]); s.show('mentor trigger'); res(s, 'mentor trigger resolved'); ch(s, ba, 'Bear A'); ch(s, bb, 'Bear B'); blk(s, [[dr, ba], [ox, bb]]); dmg(s); zones(s, 'graveyard'); s.show('triggers'); each(s, 'resolved', [], () => cards(s)); cards(s); ch(s, dr); ch(s, ox); lives(s);
  },
  'R7c-040'() {
    const s = new S('R7c-040', [{ command: ['Aerid Konstrari'], battlefield: ['Kediss, Emberclaw Familiar', 'Professional Face-Breaker'], hand: ['Forest'], library: ['Mountain'] }, {}], { turn: 8 });
    say(s, 'the Forest in hand is added for the try to play a second land'); const ak = cmd(s), pf = bf(s, 'Professional Face-Breaker'), mt = s.t.players[0].zones.library[0], fo = inz(s, 'Forest', 'hand'); att(s, [ak, pf]); blk(s); dmg(s); people(s); s.show('triggers'); each(s, 'resolved', [], () => lives(s)); many(s, 'Treasure'); next(s, 'main2'); use(s, pf, other, 0, [], [[/sacrifice/i, these(s, bf(s, 'Treasure')), 0]]); s.show('Face-Breaker activated'); float(s); res(s, 'Face-Breaker ability resolved'); zone(s, 'exile'); offered(s, mt); landNow(s, mt, 'plays the exiled Mountain'); lands(s); zone(s, 'exile'); tryLand(s, fo); all(s);
  },
  'R7c-044'() {
    const s = new S('R7c-044', [{ command: ['Henzie "Toolbox" Torre'], battlefield: ['Vaultborn Tyrant', ...n(6, 'Forest')], hand: ['Kogla, the Titan Ape'] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }, { battlefield: ['Lab Dragon'] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }], { turn: 9 });
    const vt = bf(s, 'Vaultborn Tyrant'), ko = inz(s, 'Kogla, the Titan Ape', 'hand'), dr = bf(s, 'Lab Dragon', 2); order(s, /^Vaultborn/i, /^Kogla/i); cast(s, ko, 0, n(6, 'Forest')); lands(s); res(s, 'Kogla resolved', [[/target/i, these(s, dr), 0]]); s.show('two triggers'); res(s, 'top trigger resolved'); ch(s, ko); zones(s, 'graveyard'); res(s, 'next trigger resolved'); lives(s); cards(s); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, vt), 1]]); res(s, 'Kill resolved'); s.show('dies trigger'); each(s, 'resolved', [], () => { lives(s); cards(s); });
    const tk = perms(s, 'Vaultborn Tyrant')[0]; ch(s, tk); cast(s, 'Lab Kill', 3, SWAMPS, [[/target/i, these(s, tk), 3]]); res(s, 'second Kill resolved'); s.show('after the second Kill'); each(s, 'resolved'); all(s); lives(s); cards(s); zones(s, 'graveyard');
  },
  'R7c-048'() {
    const s = new S('R7c-048', [{ battlefield: ['Guardian Project', ...n(4, 'Plains'), ...n(2, 'Forest')], hand: ['Sun Titan'], graveyard: ['Fanatic of Rhonas'] }, { battlefield: n(3, 'Forest'), hand: ['Beast Within'] }], { turn: 8 });
    const st = inz(s, 'Sun Titan', 'hand'), fr = inz(s, 'Fanatic of Rhonas', 'graveyard'); order(s, /^Guardian/i, /^Sun Titan/i); cast(s, st, 0, [...n(4, 'Plains'), ...n(2, 'Forest')]); lands(s); res(s, 'Titan resolved', [[/target/i, these(s, fr), 0]]); s.show('two triggers'); cast(s, 'Beast Within', 1, n(3, 'Forest'), [[/target/i, these(s, st), 1]]); res(s, 'Beast Within resolved'); zone(s, 'graveyard'); all(s); s.show('stack now'); res(s, 'Titan trigger resolved'); all(s); cards(s); s.show('stack now'); res(s, 'top trigger resolved'); cards(s); res(s, 'first Project trigger resolved'); cards(s); zone(s, 'graveyard');
  },
  'R7c-052'() {
    const s = new S('R7c-052', [{ battlefield: ['Goreclaw, Terror of Qal Sisma', 'Lab Bear', 'Mountain', 'Forest'], hand: ['Anzrag, the Quake-Mole'] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const gc = bf(s, 'Goreclaw, Terror of Qal Sisma'), az = inz(s, 'Anzrag, the Quake-Mole', 'hand'), ox = bf(s, 'Lab Ox', 1); costs(s, az); cast(s, az, 0, ['Mountain', 'Forest']); lands(s); res(s, 'Anzrag resolved'); goto_(s, 10, 'main1'); att(s, [gc, az]); res(s, 'Goreclaw trigger resolved'); all(s); blk(s, [[ox, az]]); s.show('blocked trigger'); res(s, 'Anzrag trigger resolved'); ch(s, gc); ch(s, az); combat(s); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Ox': 3 }), 0]]); zones(s, 'graveyard'); ch(s, az);
    next(s, 'beginning_of_combat'); s.show('second combat phase'); att(s, [gc, az]); res(s, 'Goreclaw trigger resolved'); all(s); blk(s); s.show('stack now'); dmg(s); next(s, 'main2'); who(s); lives(s);
  },
  'R7c-056'() {
    const s = new S('R7c-056', [{ battlefield: ['Toph, the First Metalbender', 'Terrasymbiosis', 'The One Ring', 'Portal to Phyrexia'] }, { graveyard: ['Mossborn Hydra'] }], { turn: 9 });
    const ring = bf(s, 'The One Ring'), mh = inz(s, 'Mossborn Hydra', 'graveyard', 1); counters(s, ring, 'burden', 2); order(s, /^Portal/i, /^The One Ring/i); fromEnd(s, 9, 0, 'upkeep', [[/target/i, these(s, mh), 0]]); s.show('two triggers'); res(s, 'Ring trigger resolved'); lives(s); res(s, 'Portal trigger resolved'); ch(s, mh); s.show('Terrasymbiosis trigger'); res(s, 'Terrasymbiosis trigger resolved', [[/draw/i, no, 0]]); cards(s); goto_(s, 9, 'main1'); cards(s); use(s, ring, other, 0, []); res(s, 'Ring ability resolved'); ch(s, ring); cards(s);
    next(s, 'end', [[/target/i, these(s, ring), 0]]); s.show('Toph trigger'); res(s, 'Toph trigger resolved'); ch(s, ring); s.show('Terrasymbiosis trigger'); res(s, 'Terrasymbiosis trigger resolved', [[/draw/i, true, 0]]); cards(s); lives(s);
  },
  'R7c-060'() {
    const s = new S('R7c-060', [{ battlefield: ['Mossborn Hydra', ...n(4, 'Forest'), ...n(2, 'Island')], hand: ['Risen Reef', 'Mossborn Hydra', 'Island'], library: ['Forest', 'Island', 'Lab Rite'] }, {}], { turn: 8 });
    const ha = bf(s, 'Mossborn Hydra'), hb = inz(s, 'Mossborn Hydra', 'hand'), ic = inz(s, 'Island', 'hand'), [fd, ie] = s.t.players[0].zones.library, see = () => { ch(s, ha, 'Hydra A'); ch(s, hb, 'Hydra B'); }; counters(s, ha, '+1/+1', 1); ch(s, ha, 'Hydra A'); cast(s, 'Risen Reef', 0, ['Forest', 'Forest', 'Island']); res(s, 'Reef resolved'); s.show('Reef trigger'); res(s, 'Reef trigger resolved', [[/battlefield|land/i, these(s, fd), 0]]); ch(s, fd); each(s, 'landfall resolved'); ch(s, ha, 'Hydra A');
    cast(s, hb, 0, ['Forest', 'Forest', 'Island']); res(s, 'Hydra B resolved'); see(); s.show('Reef trigger'); res(s, 'Reef trigger resolved', [[/battlefield|land/i, nothing, 0]]); zone(s, 'hand'); s.note(`Island E is in ${s.zoneOf(ie)}`); landNow(s, ic); s.show('landfall triggers'); each(s, 'resolved', [], see); see();
  },
  'R7c-064'() {
    const s = new S('R7c-064', [{ battlefield: ['Malcolm, Alluring Scoundrel', 'Falcon and Redwing'], hand: ['Ornithopter of Paradise'], library: ['Island'] }, {}], { turn: 8 });
    const ma = bf(s, 'Malcolm, Alluring Scoundrel'), fr = bf(s, 'Falcon and Redwing'), op = inz(s, 'Ornithopter of Paradise', 'hand'); counters(s, ma, 'chorus', 3); order(s, /^Malcolm/i, /^Falcon/i); att(s, [ma, fr]); blk(s); dmg(s); s.show('two triggers'); res(s, 'Falcon trigger resolved'); ch(s, fr); many(s, 'Bird'); res(s, 'Malcolm trigger resolved', [[/discard/i, these(s, op), 0], [/cast|without paying/i, these(s, op), 0, true]]); ch(s, ma); zone(s, 'hand'); zone(s, 'graveyard'); s.show('Ornithopter cast'); who(s); res(s, 'Ornithopter resolved'); ch(s, op); attempt(s, "the Ornithopter's mana ability", () => use(s, op, mana, 0, [], [], { color: 'U' })); zone(s, 'hand');
  },
  'R7c-068'() {
    const s = new S('R7c-068', [{ battlefield: ['Scourge of Valkas', ...n(5, 'Mountain')], hand: ['Goldspan Dragon', 'Raphael, the Nightwatcher'] }, { battlefield: [...SWAMPS, 'Mountain'], hand: ['Lab Kill', 'Lab Bolt'] }, {}], { turn: 9 });
    const sv = bf(s, 'Scourge of Valkas'), gd = inz(s, 'Goldspan Dragon', 'hand'), ra = inz(s, 'Raphael, the Nightwatcher', 'hand'); cast(s, gd, 0, n(5, 'Mountain')); res(s, 'Goldspan resolved', [[/target/i, these(s, 'p1'), 0]]); s.show('Scourge trigger'); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, sv), 1]]); res(s, 'Kill resolved'); s.show('stack now'); res(s, 'Scourge trigger resolved'); lives(s); many(s, 'Treasure'); att(s, [gd], 2); s.show('attack trigger'); res(s, 'attack trigger resolved'); many(s, 'Treasure'); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, these(s, gd), 1]]); s.show('Bolt cast'); res(s, 'top of the stack resolved'); many(s, 'Treasure'); s.show('stack now'); res(s, 'Bolt resolved'); ch(s, gd); blk(s); dmg(s);
    next(s, 'main2'); costs(s, ra); for (const t of perms(s, 'Treasure')) { abs(s, t); use(s, t, (a) => mana(a) && /"\{[A-Z]\}\{[A-Z]\}"|"(amount|count|times)":2|two/.test(JSON.stringify(a)), 0, [], [], { color: 'R' }); } float(s); cast(s, ra, 0, []); s.show('Raphael cast'); float(s); res(s, 'Raphael resolved'); ch(s, ra); many(s, 'Treasure');
  },
  'R7c-072'() {
    const s = new S('R7c-072', [{ battlefield: n(3, 'Forest'), hand: ['Mossborn Hydra', 'Raucous Theater', 'Forest'], library: ['Lab Bear'] }, { battlefield: ['Lab Ox', 'Mountain'], hand: ['Lab Bolt'] }], { turn: 8 });
    const mh = inz(s, 'Mossborn Hydra', 'hand'), rt = inz(s, 'Raucous Theater', 'hand'), fo = inz(s, 'Forest', 'hand'), ox = bf(s, 'Lab Ox', 1); cast(s, mh, 0, n(3, 'Forest')); res(s, 'Hydra resolved'); ch(s, mh); order(s, /^Raucous/i, /^Mossborn/i); landNow(s, rt); s.show('two triggers'); ch(s, rt); attempt(s, "the Theater's mana ability", () => use(s, rt, mana, 0, [], [], { color: 'R' })); res(s, 'landfall resolved'); ch(s, mh); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, these(s, mh), 1]]); res(s, 'Bolt resolved'); ch(s, mh); res(s, 'surveil resolved', [[/surveil|graveyard|library/i, (q) => (q.kind === 'dig' || q.kind === 'order_library' ? { top: [], away: q.cards } : q.kind === 'may' ? true : q.among ? q.among.slice(0, 1) : 0), 0]]); zone(s, 'graveyard');
    goto_(s, 10, 'main1'); landNow(s, fo); res(s, 'landfall resolved'); ch(s, mh); att(s, [mh]); blk(s, [[ox, mh]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Ox': 3 }), 0]]); zones(s, 'graveyard'); ch(s, mh);
  },
  'R7c-076'() {
    const s = new S('R7c-076', [{ command: ['Toph, Greatest Earthbender'], battlefield: ['Bristly Bill, Spine Sower', ...n(8, 'Forest')], hand: ['Solid Ground', 'Forest'] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }], { turn: 8 });
    const bb = bf(s, 'Bristly Bill, Spine Sower'), F = perms(s, 'Forest'), fi = inz(s, 'Forest', 'hand'), T = [[/target/i, these(s, bb), 0]]; cast(s, 'Solid Ground', 0, F.slice(0, 4)); res(s, 'Solid Ground resolved', [[/target/i, these(s, F[0]), 0]]); res(s, 'earthbend trigger resolved'); ch(s, F[0], 'Forest A'); W(s, T, () => landNow(s, fi)); s.show('landfall trigger'); res(s, 'landfall trigger resolved'); ch(s, bb); use(s, bb, other, 0, [...F.slice(4), fi]); lands(s); res(s, 'Bill ability resolved'); ch(s, F[0], 'Forest A'); ch(s, bb); att(s, [bb]); blk(s); dmg(s);
    next(s, 'main2'); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, F[0]), 1]]); W(s, T, () => { res(s, 'Kill resolved'); s.show('stack now'); each(s, 'resolved'); }); s.note(`Forest A is in ${s.zoneOf(F[0])}`); ch(s, F[0], 'Forest A'); ch(s, bb); lands(s);
  },
  'R7c-080'() {
    const s = new S('R7c-080', [{ command: ['Arcades, the Strategist'], battlefield: ['Crystal Barricade', 'Wall of Junk', 'Hover Barrier'] }, { battlefield: ['Lab Ox', ...n(7, 'Mountain')], hand: ['Lab Bolt', 'Blasphemous Act'] }], { turn: 8 });
    const cb = bf(s, 'Crystal Barricade'), wj = bf(s, 'Wall of Junk'), hb = bf(s, 'Hover Barrier'), ox = bf(s, 'Lab Ox', 1), ba = inz(s, 'Blasphemous Act', 'hand', 1); fromEnd(s, 9, 1, 'main1'); tryCast(s, 'Lab Bolt at You', 'Lab Bolt', 1, 'p0', ['Mountain']); zone(s, 'hand', 1); lands(s, 1); att(s, [ox], 0); blk(s, [[wj, ox]]); s.show('stack now'); each(s, 'resolved'); dmg(s); ch(s, wj); ch(s, ox); next(s, 'end_of_combat'); s.show('end of combat'); each(s, 'resolved'); zone(s, 'hand'); s.note(`Wall of Junk is in ${s.zoneOf(wj)}`); next(s, 'main2'); costs(s, ba, 1); cast(s, ba, 1, n(6, 'Mountain')); lands(s, 1); res(s, 'Blasphemous Act resolved'); zones(s, 'graveyard'); ch(s, hb); ch(s, cb); lives(s);
  },
  'R7c-084'() {
    const s = new S('R7c-084', [{ command: ['Henzie "Toolbox" Torre'], battlefield: [...n(6, 'Forest'), ...n(3, 'Swamp')], hand: ['Rampant Rejuvenator', 'Hivespine Wolverine'], library: ['Forest', 'Swamp', 'Mountain', ...n(7, 'Lab Elf')] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }], { turn: 8 });
    trimLib(s, 0, 10); const rr = inz(s, 'Rampant Rejuvenator', 'hand'), hw = inz(s, 'Hivespine Wolverine', 'hand'), three = s.t.players[0].zones.library.slice(0, 3); cast(s, rr, 0, ['Forest', ...n(3, 'Swamp')]); res(s, 'Rejuvenator resolved'); ch(s, rr); cast(s, hw, 0, n(5, 'Forest')); lands(s); W(s, [[/choose 1 for|choose one|mode/i, say1(s, /counter/i), 0], [/target/i, these(s, rr), 0]], () => res(s, 'Wolverine resolved')); s.show('Wolverine trigger'); res(s, 'Wolverine trigger resolved'); ch(s, rr); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, rr), 1]]); res(s, 'Kill resolved'); s.show('dies trigger');
    res(s, 'dies trigger resolved', [[/search|basic/i, these(s, ...three), 0]]); lands(s); cards(s); ch(s, hw); s.note(`lands: ${s.t.players[0].zones.battlefield.filter((i) => /Land/.test(s.t.defs[s.t.cards[i].defId].typeLine)).length}`); zone(s, 'graveyard');
  },
  'R7c-088'() {
    const s = new S('R7c-088', [{ battlefield: ['Lab Bear', 'Island', 'Island'], hand: ['Mirrormade', 'Skybridge Towers'] }, { battlefield: ['Lab Relic', 'Lab Dragon'], hand: ['Journey to Nowhere'] }], { turn: 8 });
    const be = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1), mm = inz(s, 'Mirrormade', 'hand'), sk = inz(s, 'Skybridge Towers', 'hand'), jo = byHand(s, 'Journey to Nowhere', 1, [[/target/i, these(s, be), 1]]); resAll(s, 'before the play: Journey exiled Lab Bear'); zones(s, 'exile'); landNow(s, sk); ch(s, sk); costs(s, mm); attempt(s, 'Mirrormade with the two Islands, Skybridge Towers being tapped', () => cast(s, mm, 0, ['Island', 'Island'])); short(s); goto_(s, 10, 'main1'); cast(s, mm, 0, ['Island', 'Island', 'Skybridge Towers:U']); lands(s);
    res(s, 'Mirrormade resolved', [[/copy|artifact or enchantment/i, these(s, jo), 0], [/target/i, these(s, dr), 0]]); ch(s, mm); s.show('Journey trigger'); res(s, 'Journey trigger resolved'); zones(s, 'exile'); ch(s, mm);
  },
  'R7c-092'() {
    const s = new S('R7c-092', [{ battlefield: ["Innkeeper's Talent", 'Bow of Nylea', 'Lab Bear', ...n(8, 'Forest')], hand: ["Hunter's Talent"] }, { battlefield: ['Lab Ox', 'Lab Dragon', ...SWAMPS], hand: ['Lab Kill'] }], { turn: 8 });
    const it = bf(s, "Innkeeper's Talent"), bo = bf(s, 'Bow of Nylea'), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox', 1), dr = bf(s, 'Lab Dragon', 1), ht = inz(s, "Hunter's Talent", 'hand'); s.setup({ type: 'choose', seat: 0, iid: it, key: 'level', value: '2' }); ch(s, it); use(s, it, says(/\{3\}\{G\}/), 0, n(4, 'Forest')); lands(s); res(s, 'level 3 resolved'); ch(s, it); use(s, bo, other, 0, n(2, 'Forest'), [[/choose 1 for|choose one|mode/i, say1(s, /\+1\/\+1/), 0], [/target/i, these(s, be), 0]]); res(s, 'Bow ability resolved'); ch(s, be);
    cast(s, ht, 0, n(2, 'Forest')); W(s, [[/target/i, these(s, ox), 0]], () => { res(s, "Hunter's Talent resolved"); s.show('its trigger'); res(s, 'its trigger resolved'); }); zones(s, 'graveyard'); ch(s, be); ch(s, ht); ch(s, it); next(s, 'beginning_of_combat', [[/target/i, these(s, be), 0]]); s.show('combat trigger'); res(s, 'combat trigger resolved'); ch(s, be); att(s, [be]); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, be), 1]]); s.show('Kill cast'); W(s, [[/ward|pay/i, (q) => { s.note(`runner: asked: ${nm(s, s.snap.pending.seat)} (${q.kind})`); return false; }, 1]], () => each(s, 'resolved')); zones(s, 'graveyard'); blk(s, [[dr, be]]); dmg(s); zones(s, 'graveyard'); ch(s, be);
  },
  'R7c-096'() {
    const s = new S('R7c-096', [{ command: ['Kambal, Profiteering Mayor'], battlefield: ['Lab Dragon', ...n(6, 'Swamp')], hand: ['Toxic Deluge', 'Hunted Bonebrute'] }, { battlefield: ['Mondrak, Glory Dominus', 'Lab Ox'] }], { turn: 8 });
    const dr = bf(s, 'Lab Dragon'), mo = bf(s, 'Mondrak, Glory Dominus', 1), hb = inz(s, 'Hunted Bonebrute', 'hand'); counters(s, mo, 'indestructible', 1, 1); ch(s, mo); cast(s, 'Toxic Deluge', 0, n(3, 'Swamp'), [[/life|X/, 4, 0, true]], { x: 4 }); s.show('Deluge cast'); lives(s); lands(s); res(s, 'Deluge resolved'); zones(s, 'graveyard'); ch(s, dr); cast(s, hb, 0, n(3, 'Swamp')); W(s, [[/target|which opponent/i, these(s, 'p1'), 0]], () => res(s, 'Bonebrute resolved')); ch(s, hb); res(s, 'Bonebrute trigger resolved'); many(s, 'Dog', 1); s.show('stack now'); att(s, [dr]); blk(s); dmg(s);
  },
  'R7c-100'() {
    const s = new S('R7c-100', [{ battlefield: ['Starship Enterprise', ...n(2, 'Forest'), ...n(2, 'Plains'), 'Island'], hand: ['Commander Spock'], library: ['Forest'] }, {}, {}], { turn: 9 });
    const se = bf(s, 'Starship Enterprise'), sp = inz(s, 'Commander Spock', 'hand'), fo = s.t.players[0].zones.library[0]; counters(s, se, 'charge', 9); ch(s, se); cast(s, sp, 0, [...n(2, 'Forest'), ...n(2, 'Plains'), 'Island']); lands(s); res(s, 'Spock resolved'); s.show('Spock trigger'); cards(s); res(s, 'Spock trigger resolved', [[/battlefield|land|put/i, true, 0]]); ch(s, fo); cards(s); each(s, 'landfall resolved'); ch(s, se); use(s, se, kw('station'), 0, [], [[/station|tap/i, these(s, sp), 0]]); s.show('station activated'); ch(s, sp); res(s, 'station resolved'); ch(s, se); att(s, [se], 2); blk(s); dmg(s); s.show('damage trigger'); each(s, 'resolved'); cards(s); s.note(`land plays: ${s.t.players[0].landsPlayed ?? 'not on the player'}`);
  },
  'R7c-104'() {
    const s = new S('R7c-104', [{ command: ['Henzie "Toolbox" Torre'], battlefield: ['Fanatic of Rhonas', ...n(4, 'Forest')], hand: ['Evercoat Ursine', 'Rampant Rejuvenator'], library: ['Lab Dragon', 'Forest', 'Forest', 'Lab Ox', 'Swamp', 'Swamp', ...n(10, 'Lab Elf')] }, {}], { turn: 8 });
    const he = cmd(s), fr = bf(s, 'Fanatic of Rhonas'), eu = inz(s, 'Evercoat Ursine', 'hand'), rr = inz(s, 'Rampant Rejuvenator', 'hand'), L = s.t.players[0].zones.library, dr = L[0], ox = L[3]; attempt(s, "Fanatic's ability for four mana", () => use(s, fr, 1, 0, [])); costs(s, eu); cast(s, eu, 0, n(4, 'Forest'), [], { alt: 'blitz' }); s.show('Ursine cast'); lands(s); res(s, 'Ursine resolved'); s.show('hideaway triggers'); W(s, [[/hideaway|exile/i, seq(these(s, dr), these(s, ox)), 0, true]], () => { res(s, 'first hideaway resolved'); res(s, 'second hideaway resolved'); }); zone(s, 'exile'); lib(s); ch(s, eu);
    use(s, fr, 1, 0, []); float(s); s.show('stack now'); cast(s, rr, 0, []); s.show('Rejuvenator cast'); float(s); res(s, 'Rejuvenator resolved'); att(s, [eu]); blk(s); dmg(s); s.show('damage trigger'); res(s, 'damage trigger resolved', [[/which of the cards/i, these(s, dr), 0], [/play|without paying|cast/i, true, 0]]); s.show('stack now'); each(s, 'resolved'); ch(s, dr); zone(s, 'exile'); next(s, 'end'); s.show('end step'); each(s, 'resolved'); zone(s, 'graveyard'); cards(s); all(s); zone(s, 'exile');
  },
  'R7c-108'() {
    const s = new S('R7c-108', [{ battlefield: ['Elven Chorus', 'Lab Ox', 'Lab Elf', ...n(6, 'Forest')], hand: ['Return of the Wildspeaker', 'Den Protector'] }, { battlefield: ['Lab Dragon'] }], { turn: 8 });
    const ox = bf(s, 'Lab Ox'), el = bf(s, 'Lab Elf'), dr = bf(s, 'Lab Dragon', 1), rw = inz(s, 'Return of the Wildspeaker', 'hand'), dp = downBf(s, 'Den Protector'), see = () => { for (const i of [ox, el, dp]) ch(s, i); }; say(s, 'Den Protector is put face down by set-up, not cast that way'); see(); cast(s, rw, 0, [...n(4, 'Forest'), 'Lab Elf:G'], [[/choose 1 for|mode/i, { modes: [1] }, 0]]); s.show('Return cast'); lands(s); ch(s, el); float(s); res(s, 'Return resolved'); see(); zone(s, 'graveyard'); att(s, [ox, dp]); W(s, [[/target/i, these(s, rw), 0]], () => faceUp(s, dp, 0, n(2, 'Forest'))); s.show('turned face up'); lands(s); ch(s, dp); res(s, 'face-up trigger resolved'); zone(s, 'hand'); zone(s, 'graveyard');
    tryBlk(s, 'Lab Dragon blocks Den Protector', [[dr, dp]]); blk(s); dmg(s);
  },
  'R7c-112'() {
    const s = new S('R7c-112', [{ battlefield: ['Yedora, Grave Gardener', 'Lab Bear', 'Mountain'], hand: ['Ancestral Anger'], graveyard: ['Ancestral Anger'] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const be = bf(s, 'Lab Bear'), aa = inz(s, 'Ancestral Anger', 'hand'), ox = bf(s, 'Lab Ox', 1); cast(s, aa, 0, ['Mountain'], [[/target/i, these(s, be), 0]]); res(s, 'Anger resolved'); ch(s, be); cards(s); zone(s, 'graveyard'); att(s, [be]); blk(s, [[ox, be]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Ox': 3 }), 0]]); zones(s, 'graveyard'); s.show('Yedora trigger'); res(s, 'Yedora trigger resolved', [[/return|battlefield/i, true, 0]]); s.note(`Lab Bear is in ${s.zoneOf(be)}`); ch(s, be, 'the returned card'); seenBy(s, be, 1); fx(s); next(s, 'main2'); abs(s, be); use(s, be, mana, 0, [], [], { color: 'G' }); float(s); ch(s, be, 'the returned card');
  },
  'R7c-116'() {
    const s = new S('R7c-116', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Lab Elf', ...n(4, 'Forest'), ...n(3, 'Swamp'), "Witch's Clinic"], hand: ['Duskshell Crawler', "Garruk's Uprising"] }, { battlefield: ['Lab Bear'] }], { turn: 8 });
    const sk = cmd(s, 0, { '+1/+1': 2 }), wc = bf(s, "Witch's Clinic"), el = bf(s, 'Lab Elf'), be = bf(s, 'Lab Bear', 1); ch(s, sk); cast(s, 'Duskshell Crawler', 0, ['Forest', 'Swamp']); res(s, 'Crawler resolved', [[/target/i, these(s, sk), 0]]); res(s, 'Crawler trigger resolved'); ch(s, sk); cards(s); cast(s, "Garruk's Uprising", 0, ['Forest', 'Forest', 'Swamp']); res(s, 'Uprising resolved'); s.show('Uprising trigger'); res(s, 'Uprising trigger resolved'); cards(s); attempt(s, "Witch's Clinic on Lab Elf", () => use(s, wc, other, 0, ['Forest', 'Swamp'], [[/target/i, these(s, el), 0]])); use(s, wc, other, 0, ['Forest', 'Swamp'], [[/target/i, these(s, sk), 0]]); lands(s); res(s, 'Clinic ability resolved'); ch(s, sk);
    att(s, [sk]); blk(s, [[be, sk]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Bear': 2 }), 0]]); people(s); zones(s, 'graveyard'); s.show('Skullbriar trigger'); each(s, 'resolved'); ch(s, sk);
  },
  'R7c-120'() {
    const s = new S('R7c-120', [{ battlefield: ['Pyreheart Wolf', 'Lab Ox'] }, { battlefield: ['Lab Bear', 'Lab Elf', ...SWAMPS], hand: ['Lab Kill'] }], { turn: 8 });
    const pw = bf(s, 'Pyreheart Wolf'), ox = bf(s, 'Lab Ox'), be = bf(s, 'Lab Bear', 1), el = bf(s, 'Lab Elf', 1); att(s, [pw, ox]); res(s, 'Wolf trigger resolved'); ch(s, pw); ch(s, ox); tryBlk(s, 'Lab Bear alone blocks Lab Ox', [[be, ox]]); blk(s, [[be, pw], [el, pw]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Elf': 1, 'Lab Bear': 0 }), 0]]); zones(s, 'graveyard'); ch(s, be); s.show('undying trigger'); each(s, 'resolved'); ch(s, pw); combat(s); s.show('stack now'); next(s, 'main2'); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, pw), 1]]); res(s, 'Kill resolved'); s.show('stack now'); each(s, 'resolved'); zones(s, 'graveyard'); s.note(`Pyreheart Wolf is in ${s.zoneOf(pw)}`);
  },
  'R7c-124'() {
    const s = new S('R7c-124', [{ command: ['Fynn, the Fangbearer'], battlefield: ['Swiftfoot Boots', 'Lab Bear', ...n(6, 'Forest')], hand: ['Ohran Frostfang'] }, { battlefield: ['Lab Dragon', ...SWAMPS], hand: ['Lab Kill'] }], { turn: 8 });
    const sb = bf(s, 'Swiftfoot Boots'), be = bf(s, 'Lab Bear'), of = inz(s, 'Ohran Frostfang', 'hand'), dr = bf(s, 'Lab Dragon', 1); cast(s, of, 0, n(5, 'Forest')); res(s, 'Frostfang resolved'); use(s, sb, kw('equip'), 0, ['Forest'], [[/target/i, these(s, of), 0]]); lands(s); res(s, 'equip resolved'); ch(s, of); att(s, [of, be]); ch(s, of); ch(s, be); tryCast(s, 'Lab Kill on Ohran Frostfang', 'Lab Kill', 1, of, SWAMPS); zone(s, 'hand', 1); lands(s, 1); blk(s, [[dr, of]]); ch(s, dr); dmg(s); zones(s, 'graveyard'); ch(s, of); s.show('triggers'); each(s, 'resolved'); cards(s);
  },
  'R7c-128'() {
    const s = new S('R7c-128', [{ command: ['Goro-Goro and Satoru'], battlefield: ['Elturel Survivors', 'Lab Bear', ...n(3, 'Mountain')], hand: ['Raphael, the Nightwatcher'] }, { battlefield: ['Lab Elf', ...n(4, 'Forest')] }, { battlefield: n(6, 'Forest') }], { turn: 9 });
    const es = bf(s, 'Elturel Survivors'), be = bf(s, 'Lab Bear'), ra = inz(s, 'Raphael, the Nightwatcher', 'hand'), el = bf(s, 'Lab Elf', 1), see = () => { many(s, 'Elturel Survivors'); ch(s, ra); }; att(s, [es, be]); s.show('myriad trigger'); res(s, 'myriad resolved', [[/token|create|myriad|copy/i, 0, 0]]); many(s, 'Elturel Survivors'); combat(s); blk(s, [[el, es]]); costs(s, ra); cast(s, ra, 0, n(3, 'Mountain'), [[/return|unblocked/i, these(s, be), 0]], { alt: 'sneak' }); s.show('Raphael cast'); lands(s); zone(s, 'hand'); res(s, 'Raphael resolved'); combat(s); see(); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Elf': 1 }), 0]]); zones(s, 'graveyard'); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Elf': 0 }), 0]]);
    next(s, 'end_of_combat'); s.show('end of combat'); each(s, 'resolved'); next(s, 'main2'); see(); zones(s, 'exile'); lives(s);
  },
  'R7c-132'() {
    const s = new S('R7c-132', [{ battlefield: ['Cadira, Caller of the Small'] }, { battlefield: ['Lab Bear', 'Lab Elf'] }], { turn: 8 });
    const ca = bf(s, 'Cadira, Caller of the Small'), [r1, r2] = plainTok(s, 'Rabbit', ['W'], 1, 1, 2), be = bf(s, 'Lab Bear', 1), el = bf(s, 'Lab Elf', 1); tokenSet(s, 'Treasure', 1); att(s, [ca, r1, r2]); blk(s, [[be, ca], [el, r1]]); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Bear': 2 }), 0]]); zones(s, 'graveyard'); ch(s, ca); s.show('Cadira trigger'); each(s, 'resolved'); all(s); s.note(`R1 ${s.t.players[0].zones.battlefield.includes(r1) ? 'is' : 'is not'} on the battlefield, R2 ${s.t.players[0].zones.battlefield.includes(r2) ? 'is' : 'is not'}`); combat(s);
  },
  'R7c-136'() {
    const s = new S('R7c-136', [{ battlefield: ['Reidane, God of the Worthy', ...n(3, 'Island'), ...n(2, 'Plains')], hand: ['Wan Shi Tong, Librarian'] }, { battlefield: ['Lab Dragon', 'Lab Ox', ...n(7, 'Forest')], hand: ['Return of the Wildspeaker'] }], { turn: 8 });
    const re = like(s, 'Reidane'), wt = inz(s, 'Wan Shi Tong, Librarian', 'hand'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1), rw = inz(s, 'Return of the Wildspeaker', 'hand', 1); fromEnd(s, 9, 1, 'main1'); att(s, [dr, ox], 0); costs(s, wt, 0, { x: 3 }); cast(s, wt, 0, [...n(3, 'Island'), ...n(2, 'Plains')], [], { x: 3 }); s.show('Wan Shi Tong cast'); lands(s); res(s, 'Wan Shi Tong resolved'); s.show('enter trigger'); res(s, 'enter trigger resolved'); ch(s, wt); cards(s); blk(s, [[wt, dr], [re, dr]]); costs(s, rw, 1); cast(s, rw, 1, n(7, 'Forest'), [[/choose 1 for|mode/i, { modes: [1] }, 1]]); s.show('Return cast'); lands(s, 1); res(s, 'Return resolved'); ch(s, dr); ch(s, ox);
    dmg(s, [[/divide|assign/i, dv(s, { 'Wan Shi Tong': 4, 'Reidane': 4 }), 1]]); zones(s, 'graveyard'); ch(s, dr); ch(s, ox);
  },
  'R7c-140'() {
    const s = new S('R7c-140', [{ command: ['Yarus, Roar of the Old Gods'], battlefield: ['Printlifter Ooze', ...n(3, 'Mountain'), ...n(4, 'Forest')], hand: ['Akroma, Angel of Fury', 'Greenbelt Radical'] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const po = bf(s, 'Printlifter Ooze'), ak = downBf(s, 'Akroma, Angel of Fury', 0, 'morph'), gr = downBf(s, 'Greenbelt Radical', 0, 'disguise'), ox = bf(s, 'Lab Ox', 1), see = () => { all(s); }; say(s, 'both are put face down by set-up, not cast here; how each came down is written on the record (Akroma by morph, the Radical by disguise)'); ch(s, ak, 'face down'); ch(s, gr, 'face down'); att(s, [ak, gr]); blk(s, [[ox, ak]]); faceUp(s, ak, 0, [...n(3, 'Mountain'), ...n(3, 'Forest')]); s.show('Akroma turned up'); lands(s); ch(s, ak); combat(s); res(s, 'Ooze trigger resolved'); many(s, 'Ooze'); dmg(s, [[/divide|assign/i, dv(s, { 'Lab Ox': 3 }), 0]]); zones(s, 'graveyard'); ch(s, ak);
    goto_(s, 10, 'main1'); lands(s); order(s, /^Greenbelt/i, /^Printlifter/i); faceUp(s, gr, 0, [...n(3, 'Mountain'), ...n(4, 'Forest')]); s.show('Radical turned up'); lands(s); ch(s, gr); res(s, 'top trigger resolved'); see(); res(s, 'next trigger resolved'); see(); ch(s, po);
  },
  'R7c-144'() {
    const s = new S('R7c-144', [{ command: ['Henzie "Toolbox" Torre'], battlefield: ['Ilharg, the Raze-Boar'], hand: ['Evercoat Ursine'], library: ['Lab Dragon', 'Forest', 'Forest', 'Lab Ox', 'Swamp', 'Swamp', ...n(10, 'Lab Elf')] }, {}, {}, {}], { turn: 9 });
    const il = bf(s, 'Ilharg, the Raze-Boar'), eu = inz(s, 'Evercoat Ursine', 'hand'), L = s.t.players[0].zones.library, dr = L[0], ox = L[3]; att(s, [[il, 1]]); s.show('Ilharg trigger'); res(s, 'Ilharg trigger resolved', [[/from your hand/i, these(s, eu), 0], [/attack/i, these(s, 'p2'), 0]]); ch(s, eu); combat(s); s.show('hideaway triggers'); W(s, [[/hideaway|exile/i, seq(these(s, dr), these(s, ox)), 0, true]], () => { res(s, 'first hideaway resolved'); res(s, 'second hideaway resolved'); }); zone(s, 'exile'); blk(s); dmg(s); s.show('damage trigger'); W(s, [[/which of the cards/i, these(s, dr), 0], [/play|without paying|cast/i, true, 0]], () => res(s, 'damage trigger resolved')); s.show('stack now'); each(s, 'resolved'); ch(s, dr); combat(s); zone(s, 'exile');
    next(s, 'end'); s.show('end step'); each(s, 'resolved'); zone(s, 'hand'); zone(s, 'exile'); offered(s, ox); all(s); lives(s);
  },
  'R7c-148'() {
    const s = new S('R7c-148', [{ command: ['Vihaan, Goldwaker'], battlefield: ['Knuckles the Echidna'] }, {}], { turn: 8 });
    const vi = cmd(s), kn = bf(s, 'Knuckles the Echidna'), [t1] = tokenSet(s, 'Treasure', 1), [t2] = tokenSet(s, 'Treasure', 1); longThere(s, t1); sick(s, t2); next(s, 'beginning_of_combat'); s.show('beginning of combat'); res(s, 'Vihaan trigger resolved', [[/treasure|become/i, true, 0]]); ch(s, t1, 'T1'); ch(s, t2, 'T2'); att(s, [kn, t1, t2]); ch(s, kn); ch(s, t1, 'T1'); ch(s, t2, 'T2'); blk(s); dmg(s); s.show('trigger'); each(s, 'resolved'); many(s, 'Treasure'); dmg(s); s.show('trigger'); each(s, 'resolved'); many(s, 'Treasure'); next(s, 'end_of_combat'); lives(s); s.note(`Treasures: ${perms(s, 'Treasure').length}`);
  },
  'R7c-152'() {
    const s = new S('R7c-152', [{ battlefield: ['Homeward Path', 'Terror of the Peaks', ...n(2, 'Forest')], hand: ['Lab Bear'] }, { battlefield: ['Portal to Phyrexia', 'Ravenous Amulet', ...n(6, 'Forest')], hand: ['Lab Ox'] }], { turn: 8 });
    const hp = bf(s, 'Homeward Path'), te = bf(s, 'Terror of the Peaks'), ra = bf(s, 'Ravenous Amulet', 1), ox = inz(s, 'Lab Ox', 'hand', 1), con = (i) => s.note(`${s.name(i)} is controlled by ${nm(s, s.t.cards[i].controller)}`); s.setup({ type: 'control', seat: 1, iid: te, controller: 1 }); say(s, "Terror of the Peaks is put under Opp's control by set-up; it was not returned by the Portal"); fromEnd(s, 9, 1, 'upkeep'); s.show("Opp's upkeep"); each(s, 'resolved'); goto_(s, 9, 'main1'); con(te); cast(s, ox, 1, n(3, 'Forest')); res(s, 'Ox resolved', [[/target/i, these(s, 'p0'), 1]]); s.show('Terror trigger'); use(s, hp, other, 0, []); s.show('Homeward Path activated');
    attempt(s, 'Ravenous Amulet sacrificing Terror, in response', () => use(s, ra, says(/"\{1\}"/), 1, ['Forest'], [[/sacrifice/i, these(s, te), 1]])); res(s, 'Homeward Path ability resolved'); con(te); con(ox); fx(s); res(s, 'Terror trigger resolved'); lives(s); goto_(s, 10, 'main1'); con(te); cast(s, 'Lab Bear', 0, n(2, 'Forest')); res(s, 'Bear resolved', [[/target/i, these(s, 'p1'), 0]]); s.show('Terror trigger'); res(s, 'Terror trigger resolved'); lives(s);
  },
  'R7c-156'() {
    const s = new S('R7c-156', [{ command: ['Kaalia of the Vast'], battlefield: ['Terror of the Peaks', ...n(4, 'Plains'), ...n(3, 'Swamp')], hand: ['Angel of Despair'] }, { battlefield: ['Lab Dragon', 'Swamp', 'Mountain'], hand: ['Terminate'] }], { turn: 8 });
    const te = bf(s, 'Terror of the Peaks'), ad = inz(s, 'Angel of Despair', 'hand'), dr = bf(s, 'Lab Dragon', 1); order(s, /^Angel/i, /^Terror/i); cast(s, ad, 0, [...n(4, 'Plains'), ...n(3, 'Swamp')]); lands(s); res(s, 'Angel resolved', [[/target for Angel/i, these(s, dr), 0], [/target for Terror/i, these(s, 'p1'), 0]]); s.show('two triggers'); costs(s, inz(s, 'Terminate', 'hand', 1), 1); cast(s, 'Terminate', 1, ['Swamp', 'Mountain'], [[/target/i, these(s, te), 1]]); s.show('Terminate cast'); lives(s); lands(s, 1); res(s, 'Terminate resolved'); zone(s, 'graveyard'); s.show('stack now'); res(s, 'Terror trigger resolved'); lives(s); res(s, 'Angel trigger resolved'); zones(s, 'graveyard'); lives(s);
  },
  'R7c-160'() {
    const s = new S('R7c-160', [{ battlefield: ['Soulstone Sanctuary', 'Restless Ridgeline', ...n(4, 'Mountain'), ...n(4, 'Forest')] }, { battlefield: SWAMPS, hand: ['Lab Kill'] }], { turn: 8 });
    const ss = bf(s, 'Soulstone Sanctuary'), rr = bf(s, 'Restless Ridgeline'), pay = ['Mountain', 'Mountain', 'Forest', 'Forest']; use(s, ss, other, 0, pay); res(s, 'Sanctuary ability resolved'); use(s, rr, other, 0, pay); res(s, 'Ridgeline ability resolved'); lands(s); ch(s, ss); ch(s, rr); att(s, [ss, rr], 1, [[/target/i, these(s, ss), 0]]); s.show('Ridgeline trigger'); cast(s, 'Lab Kill', 1, SWAMPS, [[/target/i, these(s, rr), 1]]); res(s, 'Kill resolved'); zone(s, 'graveyard'); res(s, 'Ridgeline trigger resolved'); ch(s, ss); blk(s); dmg(s); goto_(s, 9, 'main1'); ch(s, ss); goto_(s, 10, 'main1'); s.show('your next turn'); ch(s, ss);
  },
  'R7c-164'() {
    const s = new S('R7c-164', [{ battlefield: ['Wrenn and Realmbreaker', 'Six', ...n(6, 'Forest'), ...n(2, 'Mountain')], hand: ['Swamp'], library: ['Rampant Rejuvenator', 'Forest', 'Raucous Theater', 'Lab Rite'] }, { battlefield: n(2, 'Island'), hand: ['Lab No'] }], { turn: 8 });
    const wr = bf(s, 'Wrenn and Realmbreaker'), [rj, fo] = s.t.players[0].zones.library, sw = inz(s, 'Swamp', 'hand'); if (s.t.cards[wr].counters.loyalty !== 4) counters(s, wr, 'loyalty', 4 - (s.t.cards[wr].counters.loyalty ?? 0)); ch(s, wr); use(s, wr, loy(-2), 0, []); s.show('Wrenn activated'); ch(s, wr); res(s, 'Wrenn ability resolved', [[/hand|permanent card|put/i, these(s, fo), 0, true]]); zone(s, 'graveyard'); zone(s, 'hand'); costs(s, rj); cast(s, rj, 0, [...n(3, 'Forest'), 'Mountain'], [[/discard/i, these(s, fo), 0]], { alt: 'retrace' }, 'graveyard'); s.show('Rejuvenator cast'); lands(s); zone(s, 'hand'); zone(s, 'graveyard');
    cast(s, 'Lab No', 1, n(2, 'Island'), [[/target/i, these(s, rj), 1]]); res(s, 'Lab No resolved'); zone(s, 'graveyard'); zones(s, 'exile'); cast(s, rj, 0, [...n(3, 'Forest'), 'Mountain'], [[/discard/i, these(s, sw), 0]], { alt: 'retrace' }, 'graveyard'); s.show('Rejuvenator cast again'); lands(s); res(s, 'Rejuvenator resolved'); ch(s, rj); zone(s, 'graveyard'); zone(s, 'hand');
  },
  'R7c-168'() {
    const s = new S('R7c-168', [{ battlefield: [...n(3, 'Swamp'), ...n(3, 'Island'), ...n(3, 'Mountain')], hand: ['Valki, God of Lies', 'Counterspell'] }, { battlefield: n(3, 'Swamp'), hand: ['Lab Kill', 'Scourge of Valkas', 'Mountain'], library: ['Lab Kill'] }], { turn: 8 });
    const va = inz(s, 'Valki, God of Lies', 'hand'), k1 = inz(s, 'Lab Kill', 'hand', 1), k2 = s.t.players[1].zones.library[0], sv = inz(s, 'Scourge of Valkas', 'hand', 1); cast(s, va, 0, n(2, 'Swamp')); res(s, 'Valki resolved'); s.show('Valki trigger'); cast(s, k1, 1, SWAMPS, [[/target/i, these(s, va), 1]]); cast(s, 'Counterspell', 0, n(2, 'Island'), [[/target/i, these(s, k1), 0]]); s.show('Counterspell cast'); res(s, 'Counterspell resolved'); zones(s, 'graveyard'); s.show('stack now'); res(s, 'Valki trigger resolved', [[/exile|creature card|reveal/i, these(s, sv), 0, true]]); zones(s, 'exile'); zone(s, 'hand', 1);
    use(s, va, says(/\{X\}/), 0, ['Swamp', 'Island', ...n(3, 'Mountain')], [[/choose|copy|exiled/i, these(s, sv), 0]], { x: 5 }); s.show('X ability activated'); lands(s); res(s, 'X ability resolved', [[/choose|copy|exiled/i, these(s, sv), 0]]); ch(s, va); abs(s, va); s.show('stack now'); lives(s); zones(s, 'exile'); goto_(s, 9, 'main1'); zone(s, 'hand', 1); cast(s, k2, 1, SWAMPS, [[/target/i, these(s, va), 1]]); res(s, 'second Kill resolved'); zones(s, 'graveyard'); zones(s, 'exile'); zone(s, 'hand', 1); s.show('at the end');
  },
  'R7c-172'() {
    const s = new S('R7c-172', [{ command: ['Voja, Jaws of the Conclave'], battlefield: ['Lab Elf', 'Wirewood Lodge', 'Forest', 'Mountain', 'Mountain'], hand: ['Deflecting Swat'] }, { battlefield: ['Lab Dragon', ...SWAMPS], hand: ['Lab Kill'] }], { turn: 8 });
    const vo = cmd(s), el = bf(s, 'Lab Elf'), wl = bf(s, 'Wirewood Lodge'), dr = bf(s, 'Lab Dragon', 1), ki = inz(s, 'Lab Kill', 'hand', 1), ds = inz(s, 'Deflecting Swat', 'hand'); for (const i of [el, ...perms(s, 'Mountain')]) tapd(s, i); use(s, wl, other, 0, ['Forest'], [[/target/i, these(s, el), 0]]); cast(s, ki, 1, SWAMPS, [[/target/i, these(s, el), 1]]); costs(s, ds); cast(s, ds, 0, [], [[/target/i, these(s, ki), 0]], { alt: 'other' }); s.show('Swat cast'); lands(s); float(s); res(s, 'Swat resolved', [[/choose new targets/i, true, 0], [/new target for/i, these(s, dr), 0]]); s.show('stack now'); res(s, 'Kill resolved'); zones(s, 'graveyard'); res(s, 'Lodge ability resolved'); ch(s, el); ch(s, vo);
  },
  'R7c-176'() {
    const s = new S('R7c-176', [{ battlefield: ['Skullclamp', 'Lab Elf', 'Lab Ox', ...n(2, 'Plains')], library: ['Lab Rite', 'Forest', 'Mountain', ...n(7, 'Lab Bear')] }, { battlefield: ['Plains'], hand: ['Path to Exile'] }], { turn: 8 });
    const sc = bf(s, 'Skullclamp'), el = bf(s, 'Lab Elf'), ox = bf(s, 'Lab Ox'), L = s.t.players[0].zones.library; s.t = { ...s.t, players: s.t.players.map((p) => (p.seat ? p : { ...p, zones: { ...p.zones, library: [L[0], ...L.slice(3, 10), L[1], L[2]] } })) }; say(s, 'the Forest and the Mountain lie under the nonland cards, so that the draws leave them there; the other Forests the stage adds are taken out'); lib(s); use(s, sc, kw('equip'), 0, ['Plains'], [[/target/i, these(s, el), 0]]); res(s, 'equip resolved'); s.note(`Lab Elf is in ${s.zoneOf(el)}`); ch(s, sc); s.show('Skullclamp trigger'); res(s, 'Skullclamp trigger resolved'); cards(s);
    use(s, sc, kw('equip'), 0, ['Plains'], [[/target/i, these(s, ox), 0]]); res(s, 'equip resolved'); ch(s, ox); cast(s, 'Path to Exile', 1, ['Plains'], [[/target/i, these(s, ox), 1]]); res(s, 'Path resolved', [[/search|basic/i, (q) => { s.note(`runner: asked: ${nm(s, s.snap.pending.seat)} (${q.kind})`); return these(s, L[1])(q); }, 0, true]]); s.show('stack now'); each(s, 'resolved'); zones(s, 'exile'); lands(s); cards(s); ch(s, sc);
  },
  'R7c-180'() {
    const s = new S('R7c-180', [{ battlefield: ["Archon of Sun's Grace", ...n(2, 'Plains')], hand: ['Journey to Nowhere'] }, {}, { battlefield: ['Lab Dragon'] }, { battlefield: n(3, 'Forest'), hand: ['Beast Within'] }], { turn: 9 });
    const ar = bf(s, "Archon of Sun's Grace"), jn = inz(s, 'Journey to Nowhere', 'hand'), dr = bf(s, 'Lab Dragon', 2); order(s, /^Archon/i, /^Journey/i); cast(s, jn, 0, n(2, 'Plains')); res(s, 'Journey resolved', [[/target/i, these(s, dr), 0]]); s.show('two triggers'); cast(s, 'Beast Within', 3, n(3, 'Forest'), [[/target/i, these(s, jn), 3]]); res(s, 'Beast Within resolved'); s.show('stack now'); for (const k of [0, 3]) all(s, k); res(s, 'top trigger resolved'); zones(s, 'exile'); s.show('stack now'); res(s, 'next trigger resolved'); zones(s, 'exile'); all(s, 2); res(s, 'last trigger resolved'); all(s); each(s, 'resolved'); zones(s, 'exile'); zones(s, 'graveyard'); att(s, [[ar, 1]]); blk(s); dmg(s);
  },
  'R7c-184'() {
    const s = new S('R7c-184', [{ command: ['Tuvasa the Sunlit'], battlefield: n(7, 'Plains'), hand: ['Brilliant Restoration'], graveyard: ['Journey to Nowhere', 'Mirrormade', 'Ornithopter of Paradise', 'Lab Bear', 'Rite of Harmony'] }, { battlefield: ['Lab Relic', 'Lab Dragon'] }], { turn: 8 });
    const mm = inz(s, 'Mirrormade', 'graveyard'), re = bf(s, 'Lab Relic', 1), dr = bf(s, 'Lab Dragon', 1); cast(s, 'Brilliant Restoration', 0, n(7, 'Plains')); lands(s); res(s, 'Restoration resolved', [[/copy/i, these(s, re), 0], [/target/i, these(s, dr), 0]]); all(s); ch(s, mm); zone(s, 'graveyard'); s.show('Journey trigger'); each(s, 'resolved', [[/target/i, these(s, dr), 0]]); zones(s, 'exile'); all(s); zone(s, 'graveyard');
  },
  'R7c-188'() {
    const s = new S('R7c-188', [{ battlefield: ['Rivaz of the Claw', ...n(9, 'Mountain')], graveyard: ['Scourge of Valkas', 'Goldspan Dragon'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 8 });
    const rv = bf(s, 'Rivaz of the Claw'), sv = inz(s, 'Scourge of Valkas', 'graveyard'), gd = inz(s, 'Goldspan Dragon', 'graveyard'); abs(s, rv); offered(s, sv); use(s, rv, mana, 0, [], [[/colou?r|combination|mana/i, (q) => { s.note(`runner: ${q.kind}: ${(q.options ?? []).join(' | ')}`); return q.options ? Math.max(0, q.options.findIndex((o) => /\{?R\}?.*\{?R\}?|red/i.test(o))) : 0; }, 0, true]], { color: 'R' }); float(s); cast(s, sv, 0, n(3, 'Mountain'), [], {}, 'graveyard'); s.show('Scourge cast'); lands(s); float(s); W(s, [[/target/i, these(s, 'p1'), 0]], () => { res(s, 'top of the stack resolved'); s.show('stack now'); res(s, 'next resolved'); s.show('stack now'); each(s, 'resolved'); }); lives(s); ch(s, sv); fx(s);
    cast(s, 'Swords to Plowshares', 1, ['Plains'], [[/target/i, these(s, sv), 1]]); use(s, sv, says(/"\{R\}"/), 0, ['Mountain']); res(s, 'pump resolved'); ch(s, sv); res(s, 'Swords resolved'); s.show('stack now'); each(s, 'resolved'); lives(s); zones(s, 'exile'); zones(s, 'graveyard'); lands(s); offered(s, gd); attempt(s, 'Goldspan Dragon from the graveyard', () => cast(s, gd, 0, n(5, 'Mountain'), [], {}, 'graveyard')); zone(s, 'graveyard');
  },
  'R7c-192'() {
    const s = new S('R7c-192', [{ battlefield: ['Goreclaw, Terror of Qal Sisma', ...n(4, 'Mountain'), 'Forest'], hand: ['Dragonborn Champion', 'Wheel of Misfortune', 'Forest'], library: n(10, 'Lab Elf') }, { hand: n(4, 'Lab Bear'), library: n(10, 'Lab Elf') }, { hand: n(3, 'Lab Rite'), library: n(10, 'Lab Elf') }], { turn: 9 });
    const dc = inz(s, 'Dragonborn Champion', 'hand'), pick5 = (k, v) => [/number/i, (q) => { s.note(`runner: asked: ${nm(s, s.snap.pending.seat)} (${q.kind})`); return v; }, k]; costs(s, dc); cast(s, dc, 0, ['Mountain', 'Forest']); lands(s); res(s, 'Champion resolved'); cards(s); cast(s, 'Wheel of Misfortune', 0, n(3, 'Mountain')); s.show('Wheel cast'); lands(s); res(s, 'Wheel resolved', [pick5(0, 5), pick5(1, 5), pick5(2, 0)]); lives(s); cards(s); zones(s, 'graveyard'); s.show('Champion triggers'); each(s, 'resolved', [], () => cards(s)); lives(s); goto_(s, 9, 'end'); cards(s); W(s, [[/discard/i, (q) => { s.note(`runner: ${q.kind} ${q.min ?? ''}-${q.max ?? ''}: ${q.text}`); return (q.among ?? []).slice(0, q.min ?? 1); }, 0]], () => goto_(s, 10, 'upkeep')); cards(s); zone(s, 'hand');
  },
  'R7c-196'() {
    const s = new S('R7c-196', [{ command: ['Toph, Greatest Earthbender'], battlefield: ['Survey Mechan', ...n(3, 'Forest'), ...n(3, 'Plains'), ...n(3, 'Mountain')], hand: ['Portal to Phyrexia'] }, { battlefield: ['Lab Dragon', 'Lab Ox', 'Lab Bear', 'Lab Elf'] }, { battlefield: ['Lab Dragon', 'Lab Elf'] }, { battlefield: ['Lab Bear', 'Lab Ox', 'Survey Mechan'] }], { turn: 9 });
    const m1 = bf(s, 'Survey Mechan'), gone = ['Lab Ox', 'Lab Bear', 'Lab Elf'].map((x) => bf(s, x, 1)), cd = bf(s, 'Lab Dragon', 2); cast(s, 'Portal to Phyrexia', 0, [...n(3, 'Forest'), ...n(3, 'Plains'), ...n(3, 'Mountain')]); lands(s); res(s, 'Portal resolved'); s.show('enter trigger'); res(s, 'enter trigger resolved', [[/sacrifice/i, these(s, ...gone), 1]]); zones(s, 'graveyard'); for (const k of [0, 1, 2, 3]) all(s, k); goto_(s, 13, 'upkeep', [[/target/i, these(s, cd), 0]]); s.show('your next upkeep'); res(s, 'Portal trigger resolved'); ch(s, cd); zones(s, 'graveyard'); goto_(s, 13, 'main1'); cards(s); lands(s);
    use(s, m1, other, 0, [...n(3, 'Forest'), ...n(3, 'Plains'), 'Mountain'], [[/target/i, seq(these(s, 'p3'), these(s, 'p0')), 0, true]]); s.show('Mechan activated'); lands(s); float(s); zone(s, 'graveyard'); res(s, 'Mechan ability resolved'); lives(s); cards(s);
  },
  'R7c-200'() {
    const s = new S('R7c-200', [{ command: ['Marisi, Breaker of the Coil'], battlefield: ['Bothersome Quasit', 'Lab Ox', ...n(5, 'Mountain'), 'Forest', 'Plains'], hand: ['Disrupt Decorum', 'Naya Charm'] }, { battlefield: ['Lab Dragon', 'Lab Ox'] }, { battlefield: ['Lab Bear', 'Lab Elf'] }], { turn: 9 });
    const bq = bf(s, 'Bothersome Quasit'), ox = bf(s, 'Lab Ox'), dd = inz(s, 'Disrupt Decorum', 'hand'), dr = bf(s, 'Lab Dragon', 1), oo = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 2), el = bf(s, 'Lab Elf', 2), T = (i) => [[/target for Bothersome/i, these(s, i), 0]]; cast(s, dd, 0, n(4, 'Mountain'), T(dr)); s.show('Decorum cast'); W(s, [], () => { res(s, 'Quasit trigger resolved'); fx(s); res(s, 'Decorum resolved'); }); fx(s); att(s, [[bq, 1], [ox, 1]]); tryBlk(s, "Opp's Lab Ox blocks your Lab Ox", [[oo, ox]]); blk(s); dmg(s); next(s, 'main2'); zone(s, 'graveyard');
    cast(s, 'Naya Charm', 0, ['Mountain', 'Forest', 'Plains'], [[/choose 1 for|mode/i, { modes: [1] }, 0], [/target for Naya/i, these(s, dd), 0], ...T(be)]); s.show('Charm cast'); lands(s); res(s, 'Quasit trigger resolved'); res(s, 'Charm resolved'); zone(s, 'hand'); zone(s, 'graveyard'); goto_(s, 10, 'beginning_of_combat'); tryAtt(s, 'Lab Dragon and Lab Ox attack You', [[dr, 0], [oo, 0]]); tryNone(s); att(s, [[dr, 2], [oo, 2]]); blk(s); dmg(s); goto_(s, 11, 'beginning_of_combat'); fx(s); tryNone(s); att(s, [[be, 1], [el, 1]]); blk(s); dmg(s); lives(s); goto_(s, 12, 'upkeep'); s.show('your next turn'); fx(s);
  },
  'R7c-204'() {
    const s = new S('R7c-204', [{ command: ['Yedora, Grave Gardener'], battlefield: n(5, 'Forest'), hand: ['Earth Rumble'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Bear'] }], { turn: 9 });
    const F = perms(s, 'Forest'), fe = F[4], be = bf(s, 'Lab Bear', 3); cast(s, 'Earth Rumble', 0, F.slice(0, 4), [[/target/i, these(s, fe), 0]]); s.show('Rumble cast'); res(s, 'Rumble resolved', [[/when you do|fight/i, seq(these(s, fe), these(s, be)), 0, true]]); ch(s, fe, 'Forest E'); s.show('reflexive trigger'); W(s, [[/target/i, seq(these(s, fe), these(s, be)), 0, true]], () => res(s, 'reflexive trigger resolved')); ch(s, be); s.note(`Forest E is in ${s.zoneOf(fe)}`); zones(s, 'graveyard'); s.show('stack now'); each(s, 'resolved'); ch(s, fe, 'Forest E'); lands(s); for (const k of [1, 2, 3]) all(s, k);
  },
  'R7c-208'() {
    const s = new S('R7c-208', [{ command: ['Errant and Giada'], hand: ['Obscura Storefront', 'Plains'], library: ['Island', 'Forest', 'Skybridge Towers', ...n(7, 'Lab Elf')] }, {}], { turn: 8 });
    trimLib(s, 0, 10); const os = inz(s, 'Obscura Storefront', 'hand'), pl = inz(s, 'Plains', 'hand'), is = s.t.players[0].zones.library[0]; landNow(s, os); s.show('enter trigger'); ch(s, os); res(s, 'enter trigger resolved'); zone(s, 'graveyard'); s.show('second trigger'); res(s, 'second trigger resolved', [[/search|basic/i, these(s, is), 0]]); lands(s); lives(s); cards(s); tryLand(s, pl); zone(s, 'hand');
  },
  'R7c-212'() {
    const s = new S('R7c-212', [{ command: ['Marisi, Breaker of the Coil'], battlefield: ['Lab Ox', ...n(6, 'Forest'), 'Mountain', 'Plains'], hand: ['Naya Charm', 'Wargling'], graveyard: ['Champion of Lambholt'] }, { battlefield: ['Lab Bear', 'Lab Elf'] }], { turn: 8 });
    const ox = bf(s, 'Lab Ox'), cl = inz(s, 'Champion of Lambholt', 'graveyard'), be = bf(s, 'Lab Bear', 1), el = bf(s, 'Lab Elf', 1); say(s, 'Champion of Lambholt lies in the graveyard by set-up; it did not die here with counters'); cast(s, 'Naya Charm', 0, ['Mountain', 'Forest', 'Plains'], [[/choose 1 for|mode/i, { modes: [1] }, 0], [/target/i, these(s, cl), 0]]); res(s, 'Charm resolved'); zone(s, 'hand'); cast(s, cl, 0, n(3, 'Forest')); res(s, 'Champion resolved'); ch(s, cl); cast(s, 'Wargling', 0, n(2, 'Forest')); lands(s); res(s, 'Wargling resolved'); s.show('Champion trigger'); res(s, 'Champion trigger resolved'); ch(s, cl);
    att(s, [ox]); tryBlk(s, 'Lab Elf blocks Lab Ox', [[el, ox]]); blk(s, [[be, ox]]); dmg(s); zones(s, 'graveyard'); ch(s, ox);
  },
  'R7c-216'() {
    const s = new S('R7c-216', [{ command: ['Goro-Goro and Satoru'], battlefield: ['Orthion, Hero of Lavabrink', 'Lab Ox', ...n(9, 'Mountain'), 'Island', 'Swamp'], hand: ["Yuriko, the Tiger's Shadow"], library: ['Goldspan Dragon'] }, {}], { turn: 8 });
    const oh = bf(s, 'Orthion, Hero of Lavabrink'), ox = bf(s, 'Lab Ox'), yu = inz(s, "Yuriko, the Tiger's Shadow", 'hand'); use(s, oh, says(/\{6\}\{R\}\{R\}\{R\}/), 0, n(9, 'Mountain'), [[/target/i, these(s, ox), 0]]); s.show('Orthion activated'); lands(s); res(s, 'Orthion ability resolved'); many(s, 'Lab Ox'); const T = perms(s, 'Lab Ox').filter((i) => i !== ox); att(s, T); blk(s); use(s, yu, kw('ninjutsu'), 0, ['Island', 'Swamp'], [[/return|unblocked/i, these(s, T[0]), 0]], { zone: 'hand' }); s.show('ninjutsu activated'); lands(s); s.note(`the returned token is ${s.t.cards[T[0]] ? `in ${s.zoneOf(T[0])}` : 'gone'}`); zone(s, 'hand'); res(s, 'ninjutsu resolved'); ch(s, yu); combat(s); s.note(`casts from the command zone on record: ${JSON.stringify(s.t.players[0].commanderCasts)}`);
    dmg(s); people(s); s.show('Yuriko trigger'); each(s, 'resolved'); lives(s); zone(s, 'hand'); next(s, 'end'); s.show('end step'); each(s, 'resolved'); all(s); lives(s);
  },
  'R7c-220'() {
    const s = new S('R7c-220', [{ command: ['Ozai, the Phoenix King'], battlefield: ['Emperor of Bones', ...n(2, 'Swamp')], graveyard: ['Ragavan, Nimble Pilferer'] }, { library: ['Skullclamp'] }], { turn: 8 });
    const eb = bf(s, 'Emperor of Bones'), rg = inz(s, 'Ragavan, Nimble Pilferer', 'graveyard'), sc = s.t.players[1].zones.library[0]; next(s, 'beginning_of_combat', [[/target/i, these(s, rg), 0]]); s.show('Emperor trigger'); res(s, 'Emperor trigger resolved'); zone(s, 'exile'); use(s, eb, other, 0, n(2, 'Swamp')); lands(s); res(s, 'adapt resolved'); ch(s, eb); s.show('counter trigger'); res(s, 'counter trigger resolved', [[/battlefield|creature card|exiled/i, these(s, rg), 0]]); ch(s, rg); att(s, [eb, rg]); blk(s); dmg(s); s.show('Ragavan trigger'); each(s, 'resolved'); many(s, 'Treasure'); zones(s, 'exile'); offered(s, sc); next(s, 'main2'); costs(s, sc);
    cast(s, sc, 0, ['Treasure'], [], {}, 'exile'); s.show('Skullclamp cast'); res(s, 'Skullclamp resolved'); ch(s, sc); next(s, 'end'); s.show('end step'); each(s, 'resolved'); zones(s, 'exile'); zones(s, 'graveyard'); s.note(`Ragavan is in ${s.zoneOf(rg)}`); all(s);
  },
});
