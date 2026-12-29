// @ts-nocheck
/** Audit round 8, chunk b1: transcripts of the described plays. `npx tsx <this file> R8b-001 …` plays some, without ids all. */
import { Stage, play, STOCK, n, bf, perms, seenBy, topSeen, offered } from '../runnerKit';
import { STEPS } from '@/game/types';
import { altCosts } from '../../../engine/altCosts';
import { withGrantedAbilities } from '../../../engine/statics';
import { predefinedTokenDef } from '../../../engine/tokens';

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
    return [...mine.map((x) => { const [iid, color] = x.split(':'); const made = list(this, iid).flatMap((a, i) => (a.kind === 'activated' && a.isManaAbility ? [{ i, text: JSON.stringify(a) }] : [])); return { iid, index: (color ? made.find((m) => m.text.includes(`{${color}}`) || m.text.includes(`"${color}"`)) ?? made.find((m) => /any/.test(m.text)) : undefined)?.i ?? made[0]?.i ?? 0, ...(color ? { color } : {}) }; }), ...super.sources(names.filter((x) => !mine.includes(x)), seat)];
  }
  reply(say) {
    const p = this.snap?.pending, q = this.question;
    // No card on this table lets it be played from there: the honest answer to the engine's own question.
    if (p && q && say === undefined && q.kind === 'may' && /Does a card or effect let you/i.test(q.text)) return super.reply(false);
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

play({
  'R8b-001'() {
    const s = new S('R8b-001', [{ battlefield: ['Beast Whisperer', ...n(6, 'Forest')], hand: ['Llanowar Elves', 'Inscription of Abundance'], library: ['Forest', 'Lab Relic'] }, { battlefield: ['Lab Ox'] }], T8);
    const bw = bf(s, 'Beast Whisperer'), ox = bf(s, 'Lab Ox', 1), ins = inz(s, 'Inscription of Abundance', 'hand'); lives(s); cast(s, 'Llanowar Elves', 0, ['Forest']); s.show('Elves cast'); res(s, 'Whisperer trigger resolved'); zone(s, 'hand'); lib(s); res(s, 'Elves resolved');
    costs(s, ins); costs(s, ins, 0, { kicked: 1 }); const asks = () => [[/choose|mode/i, md(s, 0, 1, 2), 0], [/counter/i, bw, 0], [/player/i, 'p0', 0], [/fight|you control/i, bw, 0], [/target/i, ox, 0, true]];
    const extra = src(s, 'Forest')[0]; attempt(s, 'kicked with only 4 Forests', () => cast(s, ins, 0, n(4, 'Forest'), asks(), { kicked: 1 })); s.note(`runner: (${s.name(extra)} left aside in that try)`);
    cast(s, ins, 0, n(5, 'Forest'), asks(), { kicked: 1 }); s.show('Inscription cast'); lands(s); stack_(s); topOf(s); zone(s, 'hand'); res(s, 'Inscription resolved'); lives(s); ch(s, bw); ch(s, ox); zones(s, 'graveyard'); zone(s, 'hand'); lib(s);
  },
  'R8b-005'() {
    const s = new S('R8b-005', [{ battlefield: [...n(5, 'Forest'), ...n(6, 'Plains'), 'Llanowar Elves', 'Resolute Reinforcements'], hand: ['Craterhoof Behemoth', 'March of the Multitudes'] }, {}], T8);
    const so = plainToken(s, 'Soldier', ['W'], 1, 1), el = bf(s, 'Llanowar Elves'), re = bf(s, 'Resolute Reinforcements'), cr = inz(s, 'Craterhoof Behemoth', 'hand'), ma = inz(s, 'March of the Multitudes', 'hand'); all(s);
    cast(s, cr, 0, [...n(5, 'Forest'), ...n(3, 'Plains')]); lands(s); res(s, 'Craterhoof resolved'); stack_(s); costs(s, ma, 0, { x: 3 });
    attempt(s, 'March with X = 2 (five mana) from 3 Plains and the two white creatures, no green source', () => cast(s, ma, 0, n(3, 'Plains'), [[/convoke/i, these(s, re, so), 0]], { x: 2 }));
    cast(s, ma, 0, n(3, 'Plains'), [[/convoke/i, these(s, el, re, so), 0]], { x: 3 }); s.show('March cast'); lands(s); float(s); [el, re, so].forEach((i) => ch(s, i)); topOf(s); res(s, 'March resolved'); all(s); stack_(s); res(s, 'Craterhoof trigger resolved'); all(s);
    const nw = tk(s, 'Soldier').find((i) => i !== so); next(s, 'beginning_of_combat'); if (nw) tryAtt(s, 'a new Soldier attacks', [[nw, 1]]); tryAtt(s, 'the Elves attack', [[el, 1]]); att(s, [cr]); blk(s); dmg(s);
  },
  'R8b-009'() {
    const s = new S('R8b-009', [{ battlefield: ['Lab Ox', ...n(4, 'Forest')], hand: ['Springheart Nantuko', 'Strip Mine'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, { battlefield: ['Jungle Hollow'] }], T8);
    const ox = bf(s, 'Lab Ox'), na = inz(s, 'Springheart Nantuko', 'hand'), sm = inz(s, 'Strip Mine', 'hand'), jh = bf(s, 'Jungle Hollow', 2); costs(s, na); cast(s, na, 0, n(2, 'Forest'), [[/target/i, ox, 0]], { alt: 'bestow' }); s.show('Nantuko cast'); topOf(s); lands(s); res(s, 'Nantuko resolved'); ch(s, na); ch(s, ox);
    landNow(s, sm); s.show('Strip Mine played'); use(s, sm, other, 0, [], [[/target/i, jh, 0]]); s.show('Strip Mine used'); zones(s, 'graveyard'); res(s, 'Strip Mine resolved'); zones(s, 'graveyard'); res(s, 'landfall resolved', [[/pay/i, payWith(s, 0, n(2, 'Forest')), 0, true]]); lands(s); all(s);
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, ox, 1]]); res(s, 'Kill resolved'); all(s); ch(s, na); zones(s, 'graveyard');
  },
  'R8b-013'() {
    const s = new S('R8b-013', [{ battlefield: ['Eladamri, Korvecdal', 'Lab Dragon', 'Lab Ox', ...n(2, 'Forest')], hand: ['Mosswort Bridge'], library: ['Craterhoof Behemoth', 'Lab Relic', 'Lab Shrine', 'Forest', 'Forest', 'Beast Whisperer', 'Forest', 'Llanowar Elves', 'Lab Rite', ...n(10, 'Forest')] }, {}], T8);
    trimLib(s, 0, 19); const L = [...s.t.players[0].zones.library], [ho, , , , fa, bw, fb, le, ri] = L, ed = bf(s, 'Eladamri, Korvecdal'), dr = bf(s, 'Lab Dragon'), ox = bf(s, 'Lab Ox'), mb = inz(s, 'Mosswort Bridge', 'hand'), old = src(s, 'Forest');
    landNow(s, mb); s.show('Bridge played'); res(s, 'hideaway resolved', [[/hideaway|exile/i, these(s, ho), 0]]); zone(s, 'exile'); lib(s); ch(s, mb); goto_(s, 10, 'main1'); zone(s, 'hand'); lib(s); lands(s); s.note(`runner: Forest A drawn: ${s.zoneOf(fa) === 'hand'}`);
    use(s, ed, says(/reveal/i), 0, [old[0]]); s.show('Eladamri activated'); lands(s); [ed, dr, ox].forEach((i) => ch(s, i)); res(s, 'Eladamri ability resolved', [[/hand|top|reveal/i, pick(s, /top|library|Whisperer/i), 0, true]]); ch(s, bw); stack_(s); zone(s, 'hand'); lib(s);
    s.note(`runner: total power now: ${mineAll(s).reduce((k, i) => k + Number(s.chars(i)?.power ?? 0), 0)}`); use(s, mb, says(/exiled|hideaway|hidden|play/i), 0, [old[1]]); s.show('Bridge activated'); lands(s); res(s, 'Bridge ability resolved'); stack_(s); zone(s, 'hand'); res(s, 'Whisperer trigger resolved'); zone(s, 'hand'); s.note(`runner: Forest B is in ${s.zoneOf(fb)}`); res(s, 'Craterhoof resolved'); res(s, 'Craterhoof trigger resolved'); all(s); lib(s);
    landNow(s, fa); lands(s); offered(s, le); costs(s, le); cast(s, le, 0, [fa], [], {}, 'library'); s.show('Elves cast from the library'); res(s, 'Whisperer trigger resolved'); s.note(`runner: Lab Rite is in ${s.zoneOf(ri)}`); zone(s, 'hand'); res(s, 'Elves resolved'); all(s); lib(s, 0, 3);
    const top = s.t.players[0].zones.library[0]; s.note(`runner: the top card is ${s.name(top)}; what lets it be played as a land from there: ${JSON.stringify(offered(s, top) ?? null)}`); attempt(s, 'the Forest on top of the library as a land (the land play of the turn is already used)', () => landNow(s, top));
  },
  'R8b-017'() {
    const s = new S('R8b-017', [{ battlefield: ["Ugin's Mastery", 'Lab Ox', ...n(3, 'Forest')], hand: ['Greenbelt Radical'], library: ['Llanowar Elves'] }, {}], T8);
    const gr = inz(s, 'Greenbelt Radical', 'hand'), ox = bf(s, 'Lab Ox'), le = s.t.players[0].zones.library[0]; costs(s, gr, 0, { faceDown: 'disguise' }); cast(s, gr, 0, n(3, 'Forest'), [], { faceDown: 'disguise' }); s.show('Radical cast face down'); lands(s); topOf(s); seenBy(s, gr, 0); seenBy(s, gr, 1);
    res(s, 'Mastery trigger resolved'); ch(s, le); res(s, 'Radical resolved'); ch(s, gr); goto_(s, 10, 'main1'); all(s); att(s, [ox, gr, le]); seenBy(s, le, 1); stack_(s); res(s, 'Mastery attack trigger resolved', [[/face-down creature/i, these(s, gr), 0, true]]); ch(s, gr); lands(s); combat(s); stack_(s); res(s, 'Radical trigger resolved'); [gr, ox, le].forEach((i) => ch(s, i)); blk(s); dmg(s); ch(s, le);
  },
  'R8b-021'() {
    const s = new S('R8b-021', [{ battlefield: ["Serpent's Soul-Jar", 'Evolution Witness', 'Lab Dragon', ...n(5, 'Forest')], hand: ['The Great Henge'], graveyard: ['Forest'], library: ['Lab Relic'] }, {}, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const gh = inz(s, 'The Great Henge', 'hand'), ew = bf(s, 'Evolution Witness'), ja = bf(s, "Serpent's Soul-Jar"), fo = inz(s, 'Forest', 'graveyard'); costs(s, gh); attempt(s, 'the Henge with only 3 Forests', () => cast(s, gh, 0, n(3, 'Forest'))); cast(s, gh, 0, n(4, 'Forest')); s.show('Henge cast'); lands(s);
    cast(s, 'Lab Kill', 2, n(2, 'Swamp'), [[/target/i, ew, 2]]); res(s, 'Kill resolved'); zones(s, 'graveyard'); stack_(s); res(s, 'Soul-Jar trigger resolved'); zones(s, 'graveyard'); zones(s, 'exile'); res(s, 'Henge resolved'); use(s, ja, other, 0, []); s.show('Jar activated'); lives(s); res(s, 'Jar resolved'); offered(s, ew); costs(s, ew);
    use(s, gh, mana, 0, []); float(s); lives(s); cast(s, ew, 0, ['Forest'], [], {}, 'exile'); s.show('Witness cast'); float(s); lands(s); res(s, 'Witness resolved'); stack_(s); res(s, 'Henge trigger resolved'); ch(s, ew); zone(s, 'hand'); stack_(s); if (!s.snap.stack.items.length) s.note('runner: nothing more on the stack'); res(s, 'Witness trigger resolved', [[/target/i, fo, 0]]); zone(s, 'hand'); zone(s, 'graveyard'); lives(s);
  },
  'R8b-025'() {
    const s = new S('R8b-025', [{ command: ['Henzie "Toolbox" Torre'], battlefield: ['Swamp', 'Forest', ...n(5, 'Mountain')], hand: ['Terror of the Peaks'], library: ['Forest'] }, { battlefield: ['Mountain'], hand: ['Lab Bolt'] }], T8);
    const hz = s.t.players[0].zones.command[0], te = inz(s, 'Terror of the Peaks', 'hand'); costs(s, hz); cast(s, hz, 0, ['Swamp', 'Forest', 'Mountain'], [], {}, 'command'); lands(s); res(s, 'Henzie resolved'); costs(s, te); costs(s, te, 0, { alt: 'blitz' }); attempt(s, 'Terror normally with the 4 Mountains', () => cast(s, te, 0, n(4, 'Mountain')));
    cast(s, te, 0, n(4, 'Mountain'), [], { alt: 'blitz' }); s.show('Terror cast'); lands(s); res(s, 'Terror resolved'); stack_(s); ch(s, te); lives(s); att(s, [te]); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, te, 1]]); s.show('Bolt cast'); lives(s); res(s, 'Bolt resolved'); ch(s, te); lives(s); blk(s); dmg(s);
    next(s, 'end'); s.show('end step'); stack_(s); each(s, 'end step trigger resolved'); zones(s, 'graveyard'); zone(s, 'hand'); lives(s);
  },
  'R8b-029'() {
    const s = new S('R8b-029', [{ battlefield: [...n(4, 'Plains'), ...n(4, 'Forest')], hand: ['Staff of the Storyteller', 'Resolute Reinforcements', 'Second Harvest'] }, {}], T8);
    cast(s, 'Staff of the Storyteller', 0, n(2, 'Plains')); res(s, 'Staff resolved'); const st = bf(s, 'Staff of the Storyteller'); res(s, 'Staff enters trigger resolved'); stack_(s); res(s, 'story trigger resolved'); ch(s, st);
    goto_(s, 9, 'end'); cast(s, 'Resolute Reinforcements', 0, n(2, 'Plains')); lands(s); res(s, 'Reinforcements resolved'); res(s, 'Reinforcements trigger resolved'); stack_(s); res(s, 'Staff trigger resolved'); ch(s, st);
    cast(s, 'Second Harvest', 0, n(4, 'Forest')); lands(s); res(s, 'Second Harvest resolved'); all(s); stack_(s); resAll(s, 'everything resolved'); ch(s, st); goto_(s, 10, 'main1'); const sp = tk(s, 'Spirit'), so = tk(s, 'Soldier'); s.note(`runner: ${sp.length} Spirit and ${so.length} Soldier tokens`); att(s, [...so, ...sp]); blk(s); dmg(s); all(s);
  },
  'R8b-033'() {
    const s = new S('R8b-033', [{ battlefield: ["Innkeeper's Talent", 'Fynn, the Fangbearer', 'Toski, Bearer of Secrets'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}], T8);
    const it = bf(s, "Innkeeper's Talent"), fy = bf(s, 'Fynn, the Fangbearer'), to = bf(s, 'Toski, Bearer of Secrets'); setLevel(s, it, 3); ch(s, it); next(s, 'beginning_of_combat', [[/target/i, fy, 0]]); stack_(s); res(s, 'Talent trigger resolved', [[/target/i, fy, 0]]); ch(s, fy);
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, fy, 1]]); s.show('Kill cast'); res(s, 'ward trigger resolved', [[/pay|ward/i, no, 1]]); stack_(s); if (s.snap.stack.items.length) res(s, 'next'); zones(s, 'graveyard'); ch(s, fy); tryAtt(s, 'Fynn attacks alone, Toski stays home', [[fy, 1]]);
    att(s, [[fy, 1], [to, 2]]); blk(s); dmg(s); people(s); stack_(s); each(s, 'trigger resolved', [], () => { people(s); cntHands(s); }); people(s); zone(s, 'hand');
  },
  'R8b-037'() {
    const s = new S('R8b-037', [{ battlefield: ['Alibou, Ancient Witness', 'Kolodin, Triumph Caster', 'Lab Relic', ...n(3, 'Mountain')], hand: ['Brotherhood Vertibird'], library: ['Lab Shrine', 'Mountain'] }, {}], T8);
    const al = bf(s, 'Alibou, Ancient Witness'), ve = inz(s, 'Brotherhood Vertibird', 'hand'); cast(s, ve, 0, n(3, 'Mountain')); lands(s); res(s, 'Vertibird resolved'); ch(s, ve); res(s, 'Kolodin trigger resolved'); ch(s, ve); att(s, [al, ve], 1, [[/target/i, 'p1', 0]]); stack_(s); all(s);
    res(s, 'Alibou trigger resolved', [[/target/i, 'p1', 0], [/scry|top/i, keep(s, 'Mountain'), 0]]); lives(s); lib(s); stack_(s); blk(s); dmg(s);
  },
  'R8b-041'() {
    const s = new S('R8b-041', [{ battlefield: ['Captain Howler, Sea Scourge', ...n(3, 'Mountain')], hand: ["Brass's Tunnel-Grinder", 'Forest', 'Lab Relic', 'Lab Rite'], library: n(10, 'Plains') }, {}], T8);
    const ho = bf(s, 'Captain Howler, Sea Scourge'), tg = inz(s, "Brass's Tunnel-Grinder", 'hand'), three = ['Forest', 'Lab Relic', 'Lab Rite'].map((x) => inz(s, x, 'hand')); cast(s, tg, 0, n(3, 'Mountain')); lands(s); res(s, 'Grinder resolved'); attempt(s, 'the number zero', () => { W(s, [[/discard|number/i, (q) => (q.kind === 'number' ? 0 : []), 0, true]], () => around(s)); cntHands(s); return true; }); res(s, 'enters trigger resolved', [[/discard|number/i, (q) => (q.kind === 'number' ? 3 : q.kind === 'may' ? true : these(s, ...three)(q)), 0, true], [/target/i, ho, 0]]);
    zone(s, 'hand'); zone(s, 'graveyard'); cntHands(s); stack_(s); res(s, 'Howler trigger resolved', [[/target/i, ho, 0]]); ch(s, ho); att(s, [ho]); blk(s); dmg(s); resAll(s, 'triggers resolved'); cntHands(s); next(s, 'end'); s.show('end step'); stack_(s); resAll(s, 'end step resolved'); ch(s, tg); zone(s, 'hand'); cntHands(s);
  },
  'R8b-045'() {
    const s = new S('R8b-045', [{ battlefield: ['Yarus, Roar of the Old Gods', ...n(3, 'Mountain')], hand: ['Branch of Vitu-Ghazi', 'Evolution Witness', 'Forest'] }, { battlefield: ['Lab Ox'] }, {}], T8);
    const ya = bf(s, 'Yarus, Roar of the Old Gods'), br = inz(s, 'Branch of Vitu-Ghazi', 'hand'), ew = inz(s, 'Evolution Witness', 'hand'), ox = bf(s, 'Lab Ox', 1); costs(s, br, 0, { faceDown: 'disguise' }); cast(s, br, 0, n(3, 'Mountain'), [], { faceDown: 'disguise' }); lands(s); res(s, 'Branch resolved'); ch(s, br); cntHands(s);
    att(s, [[br, 1], [ya, 2]]); blk(s, [[ox, br]]); dmg(s); stack_(s); zones(s, 'graveyard'); cntHands(s); res(s, 'Yarus trigger resolved'); ch(s, br); stack_(s); res(s, 'Branch trigger resolved', [[/which mana|colou?r/i, pick(s, /green|\{G\}|^G$/i), 0]]); float(s);
    next(s, 'main2'); float(s); use(s, br, mana, 0, []); float(s); cast(s, ew, 0, []); s.show('Witness cast'); float(s); res(s, 'Witness resolved'); landNow(s, inz(s, 'Forest', 'hand')); s.show('Forest played'); lands(s); lives(s); cntHands(s);
  },
  'R8b-049'() {
    const s = new S('R8b-049', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Vorinclex, Monstrous Raider', ...n(3, 'Forest'), ...n(2, 'Swamp')], hand: ['Rancor'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const sk = cmd(s), ra = inz(s, 'Rancor', 'hand'); ch(s, sk); cast(s, ra, 0, ['Forest'], [[/target|enchant/i, sk, 0]]); res(s, 'Rancor resolved'); ch(s, sk); att(s, [sk]); blk(s); dmg(s); people(s); stack_(s); res(s, 'Skullbriar trigger resolved'); ch(s, sk);
    next(s, 'main2'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, sk, 1]]); res(s, 'Kill resolved', [[/command zone/i, true, 0]]); zone(s, 'command'); zone(s, 'graveyard'); stack_(s); s.note(`counters on Skullbriar now: ${JSON.stringify(s.t.cards[sk].counters)}`); s.note(`what the engine says of it there: ${JSON.stringify(s.chars(sk) ?? null)?.slice(0, 300)}`); res(s, 'Rancor trigger resolved'); zone(s, 'hand');
    costs(s, sk); cast(s, sk, 0, [...n(2, 'Swamp'), ...n(2, 'Forest')], [], {}, 'command'); s.show('Skullbriar cast'); lands(s); res(s, 'Skullbriar resolved'); ch(s, sk); lives(s);
  },
  'R8b-053'() {
    const s = new S('R8b-053', [{ battlefield: ['Riveteers Ascendancy', 'Goblin Bombardment', 'Craterhoof Behemoth'], graveyard: ['Solemn Simulacrum', 'Sakura-Tribe Elder'], library: [...n(4, 'Lab Relic'), 'Forest', ...n(6, 'Lab Shrine')] }, {}], T8);
    trimLib(s, 0, 11); const gb = bf(s, 'Goblin Bombardment'), cr = bf(s, 'Craterhoof Behemoth'), ss = inz(s, 'Solemn Simulacrum', 'graveyard'), fo = inz(s, 'Forest', 'library'); use(s, gb, other, 0, [], [[/sacrifice/i, these(s, cr), 0], [/graveyard|return/i, these(s, ss), 0], [/target/i, 'p1', 0]]); s.show('Craterhoof sacrificed'); stack_(s);
    res(s, 'Ascendancy trigger resolved', [[/graveyard|target/i, these(s, ss), 0]]); ch(s, ss); lives(s); stack_(s); res(s, 'Simulacrum enters trigger resolved', [[/search|land/i, these(s, fo), 0, true]]); ch(s, fo); lands(s); lives(s); resAll(s, 'Bombardment resolved'); lives(s);
    use(s, gb, other, 0, [], [[/sacrifice/i, these(s, ss), 0], [/target/i, 'p1', 0]]); s.show('Simulacrum sacrificed'); stack_(s); each(s, 'resolved', [[/draw/i, true, 0]]); lives(s); zone(s, 'hand'); zone(s, 'graveyard');
  },
  'R8b-057'() {
    const s = new S('R8b-057', [{ battlefield: ['Kodama of the West Tree', 'Llanowar Elves', 'Swamp', ...n(2, 'Forest')], hand: ['Vraska Joins Up', 'Snakeskin Veil'], library: ['Lab Shrine', 'Plains', 'Island', 'Mountain', 'Swamp', ...n(9, 'Lab Relic')] }, { battlefield: ['Lab Ox', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], T8);
    trimLib(s, 0, 14); const ko = bf(s, 'Kodama of the West Tree'), el = bf(s, 'Llanowar Elves'), ox = bf(s, 'Lab Ox', 1); costs(s, inz(s, 'Vraska Joins Up', 'hand')); cast(s, 'Vraska Joins Up', 0, ['Swamp', 'Forest']); res(s, 'Vraska Joins Up resolved'); res(s, 'its trigger resolved'); ch(s, ko); ch(s, el);
    att(s, [ko, el]); blk(s, [[ox, ko]]); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, ko, 1]]); cast(s, 'Snakeskin Veil', 0, ['Forest'], [[/target/i, ko, 0]]); s.show('Veil cast'); res(s, 'Veil resolved'); ch(s, ko); res(s, 'Kill leaves the stack'); ch(s, ko); zones(s, 'graveyard');
    dmg(s, [[/assign|damage|trample/i, divideBy(s, (l) => (/Ox/.test(l) ? 1 : 3)), 0]]); ch(s, ko); zones(s, 'graveyard'); stack_(s); each(s, 'trigger resolved', [], () => { lands(s); cntHands(s); }); others(s); zone(s, 'hand');
  },
  'R8b-061'() {
    const s = new S('R8b-061', [{ battlefield: ['Guardian Project', 'Gyre Sage', ...n(4, 'Forest')], hand: ['Llanowar Elves', 'Evolution Witness'], library: n(10, 'Plains') }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const gs = bf(s, 'Gyre Sage'), le = inz(s, 'Llanowar Elves', 'hand'), ew = inz(s, 'Evolution Witness', 'hand'); cast(s, le, 0, ['Forest']); res(s, 'Elves resolved'); stack_(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, le, 1]]); res(s, 'Kill resolved'); zones(s, 'graveyard'); res(s, 'Guardian Project trigger resolved'); cntHands(s); zone(s, 'hand'); ch(s, gs);
    cast(s, ew, 0, n(3, 'Forest')); res(s, 'Witness resolved'); stack_(s); res(s, 'first trigger resolved'); ch(s, gs); cntHands(s); res(s, 'second trigger resolved'); ch(s, gs); cntHands(s); zone(s, 'hand'); float(s); use(s, gs, mana, 0, []); float(s); stack_(s); ch(s, gs);
  },
  'R8b-065'() {
    const s = new S('R8b-065', [{ battlefield: ['Evolution Witness', ...n(5, 'Forest'), 'Plains', 'Island'], graveyard: ['Reflector Mage'] }, {}, { battlefield: ['Balefire Dragon', ...n(7, 'Mountain')] }], T8);
    const ew = bf(s, 'Evolution Witness'), rm = inz(s, 'Reflector Mage', 'graveyard'), bd = bf(s, 'Balefire Dragon', 2); use(s, ew, other, 0, n(2, 'Forest')); lands(s); res(s, 'adapt resolved', [[/target/i, rm, 0]]); ch(s, ew); stack_(s); res(s, 'Witness trigger resolved', [[/target/i, rm, 0]]); zone(s, 'hand');
    costs(s, rm); cast(s, rm, 0, ['Forest', 'Plains', 'Island']); lands(s); res(s, 'Mage resolved', [[/target/i, bd, 0]]); stack_(s); res(s, 'Mage trigger resolved'); zone(s, 'hand', 2); use(s, ew, other, 0, n(2, 'Forest')); s.show('adapt again'); res(s, 'second adapt resolved'); ch(s, ew); stack_(s);
    goto_(s, 10, 'main1'); lands(s, 2); attempt(s, 'Balefire Dragon on the first of Cara\'s turns', () => cast(s, bd, 2, n(7, 'Mountain'))); goto_(s, 13, 'main1'); lands(s, 2); cast(s, bd, 2, n(7, 'Mountain')); s.show('Dragon cast'); lands(s, 2); res(s, 'Dragon resolved'); ch(s, bd);
  },
  'R8b-069'() {
    const s = new S('R8b-069', [{ battlefield: [...n(2, 'Mountain'), ...n(2, 'Plains')], hand: ['Take the Bait'] }, { battlefield: ['Lab Dragon', 'Lab Ox', 'Lab Elf'] }], T8);
    const tb = inz(s, 'Take the Bait', 'hand'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1), el = bf(s, 'Lab Elf', 1), all4 = [...n(2, 'Mountain'), ...n(2, 'Plains')]; next(s, 'beginning_of_combat'); attempt(s, 'Take the Bait in your own combat (the turn before)', () => cast(s, tb, 0, all4)); goto_(s, 9, 'main1'); attempt(s, 'Take the Bait in Opp\'s first main phase', () => cast(s, tb, 0, all4));
    att(s, [dr, ox], 0); cast(s, tb, 0, all4); lands(s); res(s, 'Take the Bait resolved'); [dr, ox, el].forEach((i) => ch(s, i)); combat(s); blk(s); dmg(s); s.note('runner: on, one step at a time, until the next combat'); for (let i = 0; i < 6 && s.t.turn === 9 && s.t.step !== 'beginning_of_combat'; i++) { around(s); who(s); }
    tryNone(s); tryAtt(s, 'only the Dragon attacks', [[dr, 0]]); att(s, [dr, ox], 0); [dr, ox, el].forEach((i) => ch(s, i)); blk(s); dmg(s); for (let i = 0; i < 6 && s.t.turn === 9 && s.t.step !== 'end'; i++) { around(s); who(s); } lives(s);
  },
  'R8b-073'() {
    const s = new S('R8b-073', [{ battlefield: ['Absorbing Man and Titania', 'Balefire Dragon'] }, { battlefield: ['Lab Ox', 'Toski, Bearer of Secrets'] }], T8);
    const bd = bf(s, 'Balefire Dragon'), am = bf(s, 'Absorbing Man and Titania'), ox = bf(s, 'Lab Ox', 1), to = bf(s, 'Toski, Bearer of Secrets', 1); ch(s, am); ch(s, bd); att(s, [bd]); blk(s); dmg(s); stack_(s); res(s, 'Dragon trigger resolved'); ch(s, ox); ch(s, to); ch(s, am); ch(s, bd); lives(s); zones(s, 'graveyard');
  },
  'R8b-077'() {
    const s = new S('R8b-077', [{ battlefield: ['Ozolith, the Shattered Spire', 'Tannuk, Memorial Ensign', 'Sakura-Tribe Elder', ...n(2, 'Forest')], hand: ['Commercial District'], library: ['Lab Relic', ...n(10, 'Forest')] }, {}, {}, {}], T8);
    trimLib(s, 0, 11); const oz = bf(s, 'Ozolith, the Shattered Spire'), ta = bf(s, 'Tannuk, Memorial Ensign'), se = bf(s, 'Sakura-Tribe Elder'), cd = inz(s, 'Commercial District', 'hand'); use(s, oz, says(/put_counters|counter/i), 0, n(2, 'Forest'), [[/target/i, ta, 0]]); s.show('Ozolith activated'); res(s, 'Ozolith ability resolved'); ch(s, ta);
    order(s, /Tannuk/i, /surveil|Commercial/i); landNow(s, cd); s.show('District played'); stack_(s); res(s, 'surveil resolved', [[/surveil/i, sendDown, 0]]); zone(s, 'graveyard'); lib(s, 0, 2); res(s, 'Tannuk trigger resolved'); lives(s); cntHands(s);
    use(s, se, other, 0, []); s.show('Elder sacrificed'); res(s, 'Elder ability resolved', [[/search|land/i, (q) => (q.among ? q.among.slice(0, 1) : true), 0, true]]); lands(s); stack_(s); res(s, 'Tannuk trigger resolved'); lives(s); cntHands(s); zone(s, 'hand');
  },
  'R8b-081'() {
    const s = new S('R8b-081', [{ battlefield: ['Pavel Chekov, First Posting', ...n(2, 'Island'), ...n(2, 'Forest'), ...n(2, 'Swamp')], hand: ['Scattered Groves', 'Lab Rite'], library: ['Lab Bear', 'Lab Relic', 'Forest', 'Island', 'Mountain', 'Lab Ox', ...n(4, 'Plains')] }, {}], T8);
    trimLib(s, 0, 10); const sg = inz(s, 'Scattered Groves', 'hand'), fo = s.t.players[0].zones.library[2]; use(s, sg, kw('cycling'), 0, n(2, 'Island')); s.show('Groves cycled'); lands(s); zone(s, 'graveyard'); res(s, 'cycling resolved', [[/instead|replace|Pavel/i, pick(s, /^land|\bland\b(?<!nonland)/i), 0, true]]); zone(s, 'hand'); lib(s, 0, 10);
    cast(s, 'Lab Rite', 0, n(2, 'Swamp')); lands(s); res(s, 'Rite resolved', [[/instead|replace|Pavel/i, pick(s, /nonland/i), 0, true]]); zone(s, 'hand'); lib(s, 0, 10); s.note(`runner: what the engine keeps of draws: ${JSON.stringify(Object.fromEntries(Object.entries(s.snap?.overlay ?? {}).filter(([k]) => /draw/i.test(k))))}`); landNow(s, fo); s.show('Forest played'); lands(s);
  },
  'R8b-085'() {
    const s = new S('R8b-085', [{ battlefield: n(6, 'Forest'), hand: ['Omarthis, Ghostfire Initiate'], library: ['Sakura-Tribe Elder', 'Forest', ...n(4, 'Lab Relic'), 'Plains', 'Swamp', ...n(4, 'Lab Shrine')] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    trimLib(s, 0, 12); const om = inz(s, 'Omarthis, Ghostfire Initiate', 'hand'), [se, fo] = s.t.players[0].zones.library; costs(s, om, 0, { x: 2 }); cast(s, om, 0, n(4, 'Forest'), [], { x: 2 }); s.show('Omarthis cast'); lands(s); res(s, 'Omarthis resolved'); ch(s, om);
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, om, 1]]); res(s, 'Kill resolved'); stack_(s); res(s, 'Omarthis trigger resolved'); ch(s, se); ch(s, fo); seenBy(s, se, 1); seenBy(s, fo, 1); seenBy(s, se, 0); attempt(s, 'the face-down Elder is sacrificed for its ability', () => use(s, se, other, 0, []));
    attempt(s, 'the manifested Forest is turned face up', () => faceUp(s, fo, 0, n(2, 'Forest'))); faceUp(s, se, 0, n(2, 'Forest')); ch(s, se); stack_(s); lands(s); use(s, se, other, 0, []); s.show('Elder sacrificed'); res(s, 'Elder ability resolved', [[/search|land/i, grab(s, 'Plains'), 0, true]]); lands(s); ch(s, fo); zones(s, 'graveyard');
  },
  'R8b-089'() {
    const s = new S('R8b-089', [{ battlefield: ['Prismatic Omen', ...n(7, 'Forest')], hand: ['Valki, God of Lies // Tibalt, Cosmic Impostor'], graveyard: ['Forest'] }, { battlefield: n(2, 'Swamp'), hand: ['Llanowar Elves', 'Lab Relic'], library: ['Lab Kill'] }, { hand: ['Evolution Witness', 'Forest'] }], T8);
    const va = inz(s, 'Valki, God of Lies', 'hand'), el = inz(s, 'Llanowar Elves', 'hand', 1), ew = inz(s, 'Evolution Witness', 'hand', 2), fo = inz(s, 'Forest', 'graveyard'), lk = inz(s, 'Lab Kill', 'library', 1); ch(s, bf(s, 'Forest')); costs(s, va); cast(s, va, 0, ['Forest:B', 'Forest:R']); s.show('Valki cast'); lands(s); res(s, 'Valki resolved');
    res(s, 'Valki trigger resolved', [[/exile|choose|reveal/i, oneOf(s, el, ew), 0, true]]); zones(s, 'exile'); zones(s, 'hand'); s.setup({ type: 'move', seat: 1, iids: [lk], to: 'hand' }); ch(s, va); abs(s, va);
    use(s, va, other, 0, n(3, 'Forest'), [], { x: 3 }); s.show('Valki activated, X = 3'); res(s, 'that ability resolved', [[/choose|copy|exiled/i, oneOf(s, ew), 0, true]]); ch(s, va); abs(s, va); use(s, va, other, 0, n(2, 'Forest')); s.show('adapt activated'); lands(s); res(s, 'adapt resolved', [[/target/i, fo, 0]]); ch(s, va); stack_(s); res(s, 'its trigger resolved', [[/target/i, fo, 0]]); zone(s, 'hand');
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, va, 1]]); res(s, 'Kill resolved'); stack_(s); zones(s, 'graveyard'); zones(s, 'hand'); zones(s, 'exile');
  },
  'R8b-093'() {
    const s = new S('R8b-093', [{ command: ['Arcades, the Strategist'], battlefield: ['Hover Barrier'], hand: ['Flawless Maneuver'] }, { battlefield: ['Lab Dragon', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const ar = cmd(s), hb = bf(s, 'Hover Barrier'), dr = bf(s, 'Lab Dragon', 1), fm = inz(s, 'Flawless Maneuver', 'hand'); ch(s, hb); att(s, [hb]); resAll(s, 'attack triggers, if any'); blk(s, [[dr, hb]]); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, hb, 1]]); prio(s, 0); costs(s, fm); cast(s, fm, 0, [], [], { alt: 'other' }); s.show('Maneuver cast'); res(s, 'Maneuver resolved'); ch(s, hb); ch(s, ar);
    res(s, 'Kill resolved'); ch(s, hb); zones(s, 'graveyard'); dmg(s); ch(s, hb); zones(s, 'graveyard');
  },
  'R8b-097'() {
    const s = new S('R8b-097', [{ battlefield: ['Bloodletter of Aclazotz', ...n(3, 'Mountain')], hand: ['Chain Lightning'] }, { battlefield: n(2, 'Mountain') }, { battlefield: n(2, 'Forest') }], T8);
    cast(s, 'Chain Lightning', 0, ['Mountain'], [[/target/i, 'p1', 0]]); s.show('Chain Lightning cast'); const pay = (seat) => [[/pay|copy/i, (q) => (q.kind === 'pay' ? { sources: s.sources(n(2, 'Mountain'), q.seat) } : q.kind === 'may' ? true : 0), seat]];
    res(s, 'Chain Lightning resolved', [...pay(1), [/copy|target/i, see(s, 'p0'), 1, true]]); lives(s); lands(s, 1); stack_(s); topOf(s); res(s, 'first copy resolved', [...pay(0), [/copy|target/i, see(s, 'p2'), 0, true]]); lives(s); lands(s); stack_(s); topOf(s); res(s, 'second copy resolved'); lives(s); lands(s, 2); stack_(s); zones(s, 'graveyard');
  },
  'R8b-101'() {
    const s = new S('R8b-101', [{ battlefield: ['Lab Elf', 'Swamp', ...n(5, 'Mountain')], hand: ['Firebender Ascension', 'My Precious // Allure of Power'], library: ['Forest', 'Plains', 'Island'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 6 });
    const fa = byHand(s, 'Firebender Ascension'); resAll(s, 'before the play: the Ascension made its token'); counters(s, fa, 'quest', 3 - (s.t.cards[fa].counters.quest ?? 0)); goto_(s, 8, 'main1'); const dn = inz(s, 'Forest', 'hand'); if (dn) s.setup({ type: 'move', seat: 0, iids: [dn], to: 'library', where: 'top' }); s.note('runner: the card drawn in that draw step is put back on the library');
    const so = tk(s, 'Soldier')[0], el = bf(s, 'Lab Elf'), mp = inz(s, 'My Precious // Allure of Power', 'hand'); ch(s, fa); ch(s, so); abs(s, so); order(s, /firebending|Soldier/i, /Ascension/i); att(s, [so]); stack_(s); res(s, 'Ascension trigger resolved', [[/copy/i, true, 0]]); ch(s, fa); stack_(s); res(s, 'copy resolved'); float(s); stack_(s); res(s, 'original resolved'); float(s);
    costs(s, mp, 0, { half: 1 }); cast(s, mp, 0, ['Swamp'], [[/sacrifice/i, these(s, el), 0]], { half: 1 }); s.show('Allure cast'); float(s); lands(s); offered(s, mp); res(s, 'Allure resolved'); zone(s, 'hand'); zone(s, 'exile'); zone(s, 'graveyard'); offered(s, mp); attempt(s, 'My Precious from exile during combat', () => cast(s, mp, 0, n(3, 'Mountain'), [], {}, 'exile'));
    float(s); blk(s); dmg(s); next(s, 'main2'); float(s); costs(s, mp); attempt(s, 'Allure of Power again from exile', () => cast(s, mp, 0, 'self', [], { half: 1 }, 'exile')); cast(s, mp, 0, n(3, 'Mountain'), [], {}, 'exile'); s.show('My Precious cast'); lands(s); res(s, 'My Precious resolved'); ch(s, mp);
    use(s, mp, kw('equip'), 0, n(2, 'Mountain'), [[/target|equip/i, so, 0]]); s.show('equip activated'); lives(s); res(s, 'equipped'); ch(s, so); ch(s, mp); attempt(s, 'Lab Kill on the token', () => cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, so), 1]])); lives(s);
  },
  'R8b-105'() {
    const s = new S('R8b-105', [{ battlefield: ['Surrak and Goreclaw', 'Vorinclex, Monstrous Raider', ...n(2, 'Forest')], hand: ['Llanowar Elves', "Tamiyo's Safekeeping"] }, { battlefield: ['Lab Elf', ...n(2, 'Swamp')], hand: ['Lab Kill'] }, {}, {}], T8);
    const le = inz(s, 'Llanowar Elves', 'hand'), vo = bf(s, 'Vorinclex, Monstrous Raider'), be = bf(s, 'Lab Elf', 1); cast(s, le, 0, ['Forest']); res(s, 'Elves resolved'); stack_(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, vo, 1]]); cast(s, "Tamiyo's Safekeeping", 0, ['Forest'], [[/target/i, vo, 0]]); s.show('Safekeeping cast'); res(s, 'Safekeeping resolved'); ch(s, vo); lives(s); res(s, 'Kill leaves the stack'); ch(s, vo); stack_(s); res(s, 'Surrak trigger resolved'); ch(s, le);
    att(s, [le]); blk(s, [[be, le]]); dmg(s, [[/assign|damage|trample/i, divideBy(s, (l) => (/Elf/.test(l) ? 1 : 2)), 0]]); ch(s, le); zones(s, 'graveyard');
  },
  'R8b-109'() {
    const s = new S('R8b-109', [{ battlefield: n(6, 'Forest'), hand: ['Forest', 'Solid Ground', 'Emergent Sequence'], library: ['Forest', ...n(10, 'Lab Relic')] }, { battlefield: ['Lab Dragon'] }], T8);
    trimLib(s, 0, 11); const old = src(s, 'Forest'), fn = inz(s, 'Forest', 'hand'), fs = s.t.players[0].zones.library[0], dr = bf(s, 'Lab Dragon', 1); landNow(s, fn); cast(s, 'Solid Ground', 0, old.slice(0, 4)); lands(s); res(s, 'Solid Ground resolved', [[/target/i, fn, 0]]); stack_(s); res(s, 'earthbend resolved'); ch(s, fn, 'Forest N');
    cast(s, 'Emergent Sequence', 0, old.slice(4)); lands(s); res(s, 'Sequence resolved', [[/search|land/i, these(s, fs), 0, true]]); ch(s, fs, 'Forest S'); next(s, 'beginning_of_combat'); tryAtt(s, 'Forest S attacks', [[fs, 1]]); att(s, [fn]); blk(s, [[dr, fn]]); dmg(s); stack_(s); ch(s, dr); zones(s, 'graveyard'); res(s, 'return trigger resolved'); ch(s, fn, 'Forest N'); ch(s, fs, 'Forest S');
    goto_(s, 9, 'main1'); ch(s, fs, 'Forest S in the next turn'); ch(s, fn, 'Forest N in the next turn');
  },
  'R8b-113'() {
    const s = new S('R8b-113', [{ battlefield: ['Llanowar Elves', ...n(11, 'Forest')], hand: ["Wren's Run Packmaster", 'Craterhoof Behemoth'] }, { battlefield: ['Lab Dragon'] }, {}, {}], T8);
    const el = bf(s, 'Llanowar Elves'), pm = inz(s, "Wren's Run Packmaster", 'hand'), cr = inz(s, 'Craterhoof Behemoth', 'hand'), dr = bf(s, 'Lab Dragon', 1); cast(s, pm, 0, n(4, 'Forest')); res(s, 'Packmaster resolved'); res(s, 'champion trigger resolved', [[/champion|exile/i, these(s, el), 0, true]]); zones(s, 'exile'); use(s, pm, other, 0, n(3, 'Forest')); res(s, 'first Wolf made'); const wa = tk(s, 'Wolf')[0]; ch(s, wa, 'Wolf A');
    goto_(s, 12, 'main1'); lands(s); cast(s, cr, 0, n(8, 'Forest')); res(s, 'Craterhoof resolved'); stack_(s); use(s, pm, other, 0, n(3, 'Forest')); res(s, 'second Wolf made'); const wb = tk(s, 'Wolf').find((i) => i !== wa); stack_(s); res(s, 'Craterhoof trigger resolved'); [pm, wa, wb, cr].forEach((i) => ch(s, i)); zones(s, 'exile');
    next(s, 'beginning_of_combat'); tryAtt(s, 'Wolf B attacks', [[wb, 1]]); att(s, [[wa, 1], [pm, 2], [cr, 3]]); blk(s, [[dr, wa]]); dmg(s, [[/divide|assign|trample/i, divideBy(s, (l) => (/Dragon/.test(l) ? 1 : 5)), 0]]); ch(s, wa, 'Wolf A'); zones(s, 'graveyard');
  },
  'R8b-117'() {
    const s = new S('R8b-117', [{ battlefield: ['Terror of the Peaks', 'Lord of the Void', ...n(3, 'Lab Dragon'), 'Plains'], hand: ["Sephara, Sky's Blade"] }, { battlefield: n(4, 'Swamp'), hand: ['Lab Wrath'], library: ['Beast Whisperer', 'Llanowar Elves', ...n(5, 'Swamp')] }], T8);
    const te = bf(s, 'Terror of the Peaks'), lv = bf(s, 'Lord of the Void'), dg = perms(s, 'Lab Dragon'), se = inz(s, "Sephara, Sky's Blade", 'hand'), [bw, le] = s.t.players[1].zones.library; s.will(/target for Terror of the Peaks/, 'p1', 0, true); att(s, [lv]); blk(s); dmg(s); stack_(s); res(s, 'Lord trigger resolved', [[/creature card|battlefield|exile/i, these(s, bw), 0, true]]); zones(s, 'exile'); ch(s, bw); s.note(`runner: Llanowar Elves is in ${s.zoneOf(le)}`); stack_(s);
    res(s, 'Terror trigger resolved'); lives(s); next(s, 'main2'); costs(s, se); attempt(s, 'Sephara when one Lab Dragon is tapped too, so that the tapped Lord of the Void would have to be the fourth', () => { tapd(s, dg[2]); return cast(s, se, 0, ['Plains'], [], { alt: 'other' }); }); cast(s, se, 0, ['Plains'], [], { alt: 'other' }); [te, ...dg].forEach((i) => ch(s, i)); s.show('Sephara cast'); costs(s, se); stack_(s); res(s, 'Beast Whisperer trigger resolved'); topOf(s); res(s, 'Sephara resolved'); ch(s, se); stack_(s); res(s, 'Terror trigger resolved'); lives(s);
    goto_(s, 9, 'main1'); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); res(s, 'Wrath resolved'); zones(s, 'graveyard'); all(s); lives(s);
  },
  'R8b-121'() {
    const s = new S('R8b-121', [{ battlefield: ['Professional Face-Breaker', 'Lab Dragon', 'Mountain'], graveyard: ['Flamewake Phoenix'], library: ['Mountain'] }, {}], T8);
    const fb = bf(s, 'Professional Face-Breaker'), dr = bf(s, 'Lab Dragon'), ph = inz(s, 'Flamewake Phoenix', 'graveyard'), mt = s.t.players[0].zones.library[0]; next(s, 'beginning_of_combat'); stack_(s); res(s, 'Phoenix trigger resolved', [[/pay/i, payWith(s, 0, ['Mountain']), 0, true]]); lands(s); ch(s, ph);
    tryAtt(s, 'Lab Dragon attacks alone', [[dr, 1]]); att(s, [ph, dr]); blk(s); dmg(s); stack_(s); resAll(s, 'triggers resolved'); s.note(`runner: ${treas(s).length} Treasure`); next(s, 'main2'); use(s, fb, other, 0, [], [[/sacrifice/i, these(s, treas(s)[0]), 0]]); s.show('Treasure sacrificed'); ch(s, fb); res(s, 'ability resolved'); zone(s, 'exile'); landNow(s, mt); s.show('Mountain played'); lands(s); lives(s);
  },
  'R8b-125'() {
    const s = new S('R8b-125', [{ battlefield: ['Goro-Goro and Satoru', ...n(7, 'Mountain')], hand: ['Terror of the Peaks'] }, {}], T8);
    const gg = bf(s, 'Goro-Goro and Satoru'), te = inz(s, 'Terror of the Peaks', 'hand'); s.will(/target for Terror of the Peaks/, 'p1', 0, true); cast(s, te, 0, n(5, 'Mountain')); res(s, 'Terror resolved'); stack_(s); lives(s); attempt(s, 'Terror attacks before the haste ability was ever activated', () => { next(s, 'beginning_of_combat'); return tryAtt(s, 'Terror attacks', [[te, 1]]); }); use(s, gg, other, 0, n(2, 'Mountain')); s.show('haste ability activated'); lands(s); res(s, 'haste ability resolved'); ch(s, te); ch(s, gg);
    att(s, [te, gg]); blk(s); dmg(s); stack_(s); res(s, 'Goro-Goro trigger resolved'); const to = tk(s, 'Dragon Spirit')[0]; ch(s, to); combat(s); stack_(s); res(s, 'Terror trigger resolved'); lives(s); all(s);
  },
  'R8b-129'() {
    const s = new S('R8b-129', [{ battlefield: ['Reaver Titan', 'Lab Ox', ...n(6, 'Plains')], hand: ['Thunderhawk Gunship'] }, { battlefield: ['Hover Barrier'] }], T8);
    const rt = bf(s, 'Reaver Titan'), ox = bf(s, 'Lab Ox'), tg = inz(s, 'Thunderhawk Gunship', 'hand'), hb = bf(s, 'Hover Barrier', 1); cast(s, tg, 0, n(6, 'Plains')); res(s, 'Gunship resolved'); res(s, 'its trigger resolved'); const [w1, w2] = mineAll(s).filter((i) => s.t.cards[i].isToken); ch(s, w1); ch(s, w2); goto_(s, 10, 'main1');
    use(s, tg, kw('crew'), 0, [], [[/crew|tap/i, these(s, w1), 0]]); ch(s, w1); res(s, 'Gunship crewed'); use(s, rt, kw('crew'), 0, [], [[/crew|tap/i, these(s, w2, ox), 0]]); ch(s, w2); ch(s, ox); res(s, 'Titan crewed'); ch(s, tg); ch(s, rt);
    att(s, [tg, rt]); stack_(s); each(s, 'attack trigger resolved'); lives(s); ch(s, rt); ch(s, tg); tryBlk(s, 'Hover Barrier blocks Reaver Titan', [[hb, rt]]); blk(s, [[hb, tg]]); dmg(s); zones(s, 'graveyard'); ch(s, tg);
  },
  'R8b-133'() {
    const s = new S('R8b-133', [{ battlefield: ['Llanowar Elves', ...n(7, 'Forest')], hand: ['Arboreal Alliance', 'Heroic Intervention'] }, { battlefield: ['Lab Ox', ...n(4, 'Swamp')], hand: n(2, 'Lab Kill') }], T8);
    const el = bf(s, 'Llanowar Elves'), aa = inz(s, 'Arboreal Alliance', 'hand'), ox = bf(s, 'Lab Ox', 1), [k1, k2] = s.t.players[1].zones.hand; costs(s, aa, 0, { x: 3 }); cast(s, aa, 0, n(5, 'Forest'), [], { x: 3 }); s.show('Alliance cast'); lands(s); res(s, 'Alliance resolved'); res(s, 'its trigger resolved'); const t1 = tk(s, 'Treefolk')[0]; ch(s, t1);
    att(s, [el]); stack_(s); cast(s, k1, 1, n(2, 'Swamp'), [[/target/i, el, 1]]); cast(s, 'Heroic Intervention', 0, n(2, 'Forest')); s.show('Intervention cast'); res(s, 'Intervention resolved'); ch(s, el); ch(s, t1); res(s, 'Kill leaves the stack'); ch(s, el); stack_(s); res(s, 'populate resolved', [[/populate|token/i, these(s, t1), 0]]); const t2 = tk(s, 'Treefolk').find((i) => i !== t1); ch(s, t1, 'first'); ch(s, t2, 'second');
    blk(s, [[ox, el]]); dmg(s); ch(s, el); next(s, 'main2'); attempt(s, 'Lab Kill on the first Treefolk', () => cast(s, k2, 1, n(2, 'Swamp'), [[/target/i, these(s, t1), 1]])); cast(s, k2, 1, n(2, 'Swamp'), [[/target/i, these(s, t2), 1]]); res(s, 'Kill resolved'); all(s); lives(s);
  },
  'R8b-137'() {
    const s = new S('R8b-137', [{ battlefield: ['Daredevil, Fearless Fighter', 'Ankh of Mishra'], library: ['Mountain'] }, { hand: ['Forest'] }], T8);
    const dd = bf(s, 'Daredevil, Fearless Fighter'), mt = s.t.players[0].zones.library[0], fo = inz(s, 'Forest', 'hand', 1); att(s, [dd]); stack_(s); res(s, 'attack trigger resolved'); zone(s, 'exile'); stack_(s); lives(s); blk(s); dmg(s); next(s, 'main2'); landNow(s, mt); s.show('Mountain played'); stack_(s); res(s, 'Ankh trigger resolved', [[/target/i, 'p1', 0]]); lives(s); stack_(s); res(s, 'Daredevil trigger resolved', [[/target/i, 'p1', 0]]); lives(s); stack_(s);
    goto_(s, 9, 'main1'); play_(s, fo, 'plays Forest'); stack_(s); res(s, 'Ankh trigger resolved'); lives(s); stack_(s);
  },
  'R8b-141'() {
    const s = new S('R8b-141', [{ battlefield: ['Ilharg, the Raze-Boar'], hand: ['Balefire Dragon'] }, { battlefield: ['Lab Ox', 'Lab Dragon', 'Lab Elf'] }], T8);
    const il = bf(s, 'Ilharg, the Raze-Boar'), bd = inz(s, 'Balefire Dragon', 'hand'), ox = bf(s, 'Lab Ox', 1); att(s, [il]); stack_(s); res(s, 'Ilharg trigger resolved', [[/hand|battlefield|creature/i, these(s, bd), 0, true]]); ch(s, bd); combat(s); blk(s, [[ox, il]]); dmg(s, [[/divide|assign|trample/i, divideBy(s, () => 3), 0]]); zones(s, 'graveyard'); stack_(s); res(s, 'Dragon trigger resolved'); zones(s, 'graveyard'); all(s, 1); ch(s, il); lives(s);
    next(s, 'end'); s.show('end step'); stack_(s); res(s, 'end step trigger resolved'); zone(s, 'hand'); ch(s, il); ch(s, bd);
  },
  'R8b-145'() {
    const s = new S('R8b-145', [{ battlefield: ['Thornglint Bridge', ...n(3, 'Forest')], hand: ['Earthbending Student'] }, { battlefield: ['Lab Ox', ...n(2, 'Plains')], hand: ['Lab Exile'] }], T8);
    const br = bf(s, 'Thornglint Bridge'), ox = bf(s, 'Lab Ox', 1); cast(s, 'Earthbending Student', 0, n(3, 'Forest')); res(s, 'Student resolved', [[/target/i, br, 0]]); stack_(s); res(s, 'earthbend resolved'); ch(s, br); att(s, [br]); ch(s, br); blk(s, [[ox, br]]); use(s, br, mana, 0, [], [[/mana|colou?r|add/i, pick(s, /\{G\}|green|^G$/i), 0]], { color: 'G' }); float(s); ch(s, br); combat(s); dmg(s); ch(s, br); ch(s, ox);
    next(s, 'main2'); cast(s, 'Lab Exile', 1, n(2, 'Plains'), [[/target/i, br, 1]]); res(s, 'Exile resolved'); zones(s, 'exile'); stack_(s); res(s, 'return trigger resolved'); ch(s, br); zones(s, 'exile');
  },
  'R8b-149'() {
    const s = new S('R8b-149', [{ battlefield: n(6, 'Plains'), hand: ['Staff of the Storyteller', 'Call the Coppercoats'], library: n(5, 'Lab Relic') }, { battlefield: ['Goblin Bombardment', 'Lab Ox', 'Lab Bear', 'Lab Elf'] }], T8);
    const cc = inz(s, 'Call the Coppercoats', 'hand'), gb = bf(s, 'Goblin Bombardment', 1), el = bf(s, 'Lab Elf', 1); cast(s, 'Staff of the Storyteller', 0, n(2, 'Plains')); res(s, 'Staff resolved'); const st = bf(s, 'Staff of the Storyteller'); res(s, 'Staff enters trigger resolved'); res(s, 'story trigger resolved'); ch(s, st); const sp = tk(s, 'Spirit')[0];
    goto_(s, 9, 'end'); costs(s, cc); cast(s, cc, 0, n(3, 'Plains'), [[/target/i, ['p1'], 0]]); s.show('Coppercoats cast'); lands(s); use(s, gb, other, 1, [], [[/target/i, these(s, sp), 1], [/sacrifice/i, these(s, el), 1]]); s.show('Elf sacrificed'); stack_(s); res(s, 'Bombardment resolved'); zones(s, 'graveyard'); res(s, 'Coppercoats resolved'); all(s); stack_(s); res(s, 'Staff trigger resolved'); ch(s, st); cntHands(s);
    use(s, st, other, 0, ['Plains']); s.show('Staff activated'); ch(s, st); lands(s); res(s, 'Staff ability resolved'); cntHands(s); zone(s, 'hand'); ch(s, st);
  },
  'R8b-153'() {
    const s = new S('R8b-153', [{ battlefield: ['Lab Dragon', ...n(3, 'Island'), ...n(3, 'Forest')], hand: ["T'Pring, Never Parted", 'Brainstorm'], library: ['Forest', 'Lab Relic', 'Lab Shrine', ...n(10, 'Plains')] }, { battlefield: ['Lab Ox', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], T8);
    trimLib(s, 0, 13); const dr = bf(s, 'Lab Dragon'), ox = bf(s, 'Lab Ox', 1), tp = inz(s, "T'Pring, Never Parted", 'hand'), [fo, re, sh] = s.t.players[0].zones.library; cast(s, tp, 0, [...n(2, 'Island'), ...n(3, 'Forest')]); lands(s); res(s, "T'Pring resolved", [[/target/i, these(s, dr), 0], [/target/i, these(s, ox), 0]]); stack_(s); cast(s, 'Brainstorm', 0, ['Island']); s.show('Brainstorm cast');
    res(s, 'Brainstorm resolved', [[/put|library|top/i, (q) => { s.note(`runner: the question is of the kind ${q.kind}`); return q.kind === 'order_library' ? { top: [sh, re], away: (q.cards ?? []).filter((i) => i !== sh && i !== re) } : q.kind === 'order_items' ? q.items.map((i) => i.id) : these(s, re, sh)(q); }, 0, true]]); zone(s, 'hand'); lib(s, 0, 4); stack_(s); res(s, "T'Pring trigger resolved", [[/fight/i, true, 0]]); zones(s, 'graveyard'); ch(s, dr); stack_(s); res(s, 'draw resolved'); zone(s, 'hand'); lib(s, 0, 3);
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, dr, 1]]); res(s, 'Kill resolved'); stack_(s); res(s, 'draw resolved'); zone(s, 'hand'); s.note(`runner: the Forest is in ${s.zoneOf(fo)}, Lab Shrine in ${s.zoneOf(sh)}, Lab Relic in ${s.zoneOf(re)}`);
  },
  'R8b-157'() {
    const s = new S('R8b-157', [{ battlefield: n(2, 'Plains'), hand: ['Soul Partition'] }, { battlefield: ['Solemn Simulacrum', ...n(7, 'Forest')], hand: ['Rancor'], library: n(3, 'Island') }], T8);
    goto_(s, 9, 'main1'); const ss = bf(s, 'Solemn Simulacrum', 1), ra = inz(s, 'Rancor', 'hand', 1); cntHands(s); cast(s, ra, 1, ['Forest'], [[/target/i, ss, 1]]); cast(s, 'Soul Partition', 0, n(2, 'Plains'), [[/target/i, ss, 0]]); s.show('Partition cast'); res(s, 'Partition resolved'); zones(s, 'exile'); stack_(s); res(s, 'Rancor dealt with'); zones(s, 'graveyard'); zones(s, 'hand'); cntHands(s); stack_(s);
    prio(s, 1); offered(s, ss, 1); offered(s, ss, 0); costs(s, ss, 1); attempt(s, 'You cast Solemn Simulacrum from exile', () => { prio(s, 0); return cast(s, ss, 0, 'self', [], {}, 'exile'); }); attempt(s, 'Opp casts it with only 5 Forests', () => cast(s, ss, 1, n(5, 'Forest'), [], {}, 'exile')); cast(s, ss, 1, n(6, 'Forest'), [], {}, 'exile'); s.show('Simulacrum cast'); lands(s, 1); res(s, 'Simulacrum resolved'); ch(s, ss); res(s, 'its trigger resolved', [[/search|land/i, (q) => (q.among ? q.among.slice(0, 1) : true), 1, true]]); lands(s, 1);
  },
  'R8b-161'() {
    const s = new S('R8b-161', [{ battlefield: ['Crawling Barrens', ...n(5, 'Swamp'), ...n(2, 'Forest')], hand: ['Collective Resistance'] }, { battlefield: ['Lab Relic', ...n(4, 'Swamp')], hand: n(2, 'Lab Kill') }], T8);
    const cb = bf(s, 'Crawling Barrens'), co = inz(s, 'Collective Resistance', 'hand'), re = bf(s, 'Lab Relic', 1), [k1, k2] = s.t.players[1].zones.hand; use(s, cb, other, 0, n(4, 'Swamp')); s.show('Barrens activated'); lands(s); res(s, 'Barrens ability resolved', [[/become|creature/i, true, 0]]); ch(s, cb); cast(s, k1, 1, n(2, 'Swamp'), [[/target/i, cb, 1]]); costs(s, co);
    const asks = (...m) => [[/choose.*(for|mode)|mode/i, md(s, ...m), 0], [/artifact/i, these(s, re), 0], [/target/i, these(s, cb), 0, true]]; attempt(s, 'one more mode than the three lands pay for (all three; Opp has no enchantment)', () => cast(s, co, 0, ['Swamp', ...n(2, 'Forest')], asks(0, 1, 2)));
    cast(s, co, 0, ['Swamp', ...n(2, 'Forest')], asks(0, 2)); s.show('Resistance cast'); lands(s); stack_(s); topOf(s); res(s, 'Resistance resolved'); zones(s, 'graveyard'); ch(s, cb); res(s, 'Kill leaves the stack'); ch(s, cb); att(s, [cb]); blk(s); dmg(s);
    goto_(s, 9, 'main1'); ch(s, cb); attempt(s, 'the second Lab Kill on Crawling Barrens', () => cast(s, k2, 1, n(2, 'Swamp'), [[/target/i, these(s, cb), 1]]));
  },
  'R8b-165'() {
    const s = new S('R8b-165', [{ battlefield: ['Lab Bear', 'Bojuka Bog', 'Plains', ...n(3, 'Swamp')], hand: ['Inkshield'] }, {}, { battlefield: ['Lab Dragon', 'Lab Ox'], hand: ['Bojuka Bog'] }, {}], T8);
    const be = bf(s, 'Lab Bear'), ik = inz(s, 'Inkshield', 'hand'), dr = bf(s, 'Lab Dragon', 2), ox = bf(s, 'Lab Ox', 2), bb = inz(s, 'Bojuka Bog', 'hand', 2); goto_(s, 10, 'main1'); att(s, [dr, ox], 0); blk(s, [[be, ox]]); costs(s, ik); cast(s, ik, 0, ['Bojuka Bog', 'Plains', ...n(3, 'Swamp')]); s.show('Inkshield cast'); lands(s); res(s, 'Inkshield resolved'); all(s);
    dmg(s); s.note(`runner: ${tk(s, 'Inkling').length} Inklings`); all(s); zones(s, 'graveyard'); next(s, 'main2'); W(s, [[/target|which player/i, 'p0', 2]], () => play_(s, bb, 'plays Bojuka Bog')); s.show('Bog played'); lands(s, 2); res(s, 'Bog trigger resolved'); zones(s, 'graveyard'); zones(s, 'exile'); all(s); lives(s);
  },
  'R8b-169'() {
    const s = new S('R8b-169', [{ battlefield: ['Reaver Titan', 'Brotherhood Vertibird', ...n(2, 'Lab Relic'), 'Lab Ox'] }, { battlefield: n(2, 'Mountain'), hand: ['Untimely Malfunction'] }, {}, {}], T8);
    const rt = bf(s, 'Reaver Titan'), ve = bf(s, 'Brotherhood Vertibird'), [ra] = perms(s, 'Lab Relic'), ox = bf(s, 'Lab Ox'), um = inz(s, 'Untimely Malfunction', 'hand', 1); use(s, ve, kw('crew'), 0, [], [[/crew|tap/i, these(s, ox), 0]]); res(s, 'Vertibird crewed'); ch(s, ve); use(s, rt, kw('crew'), 0, [], [[/crew|tap/i, these(s, ve), 0]]); s.show('Titan crew activated'); ch(s, ve);
    attempt(s, 'Untimely Malfunction on Reaver Titan', () => cast(s, um, 1, n(2, 'Mountain'), [[/choose \d|mode/i, md(s, 0), 1], [/target/i, these(s, rt), 1]])); cast(s, um, 1, n(2, 'Mountain'), [[/choose \d|mode/i, md(s, 0), 1], [/target/i, these(s, ra), 1]]); res(s, 'Malfunction resolved'); zones(s, 'graveyard'); ch(s, ve); stack_(s); res(s, 'Titan crewed'); ch(s, rt);
    att(s, [[rt, 2]]); stack_(s); res(s, 'Titan trigger resolved'); lives(s); blk(s); dmg(s);
  },
  'R8b-173'() {
    const s = new S('R8b-173', [{ battlefield: [...n(4, 'Mountain'), ...n(2, 'Forest'), 'Plains'], hand: ['Naya Charm'], graveyard: ['Vengeful Ancestor'] }, { battlefield: ['Lab Ox'] }], T8);
    const va = inz(s, 'Vengeful Ancestor', 'graveyard'), nc = inz(s, 'Naya Charm', 'hand'), ox = bf(s, 'Lab Ox', 1); costs(s, nc); cast(s, nc, 0, ['Mountain', 'Forest', 'Plains'], [[/choose \d|mode/i, md(s, 1), 0], [/target/i, these(s, va), 0]]); s.show('Charm cast'); lands(s); stack_(s); topOf(s); res(s, 'Charm resolved'); zone(s, 'hand'); zone(s, 'graveyard');
    costs(s, va); cast(s, va, 0, [...n(3, 'Mountain'), 'Forest'], [], {}, 'hand'); lands(s); res(s, 'Ancestor resolved', [[/target/i, ox, 0]]); stack_(s); res(s, 'goad resolved', [[/target/i, ox, 0]]); ch(s, ox); goto_(s, 9, 'main1'); next(s, 'beginning_of_combat'); tryNone(s); att(s, [ox], 0); stack_(s); res(s, 'Ancestor trigger resolved'); lives(s); blk(s, [[va, ox]]); dmg(s); ch(s, va); zones(s, 'graveyard');
  },
  'R8b-177'() {
    const s = new S('R8b-177', [{ battlefield: ['Raphael, Ninja Destroyer', ...n(2, 'Mountain')], hand: ['Manhole Missile', 'Flamewake Phoenix', 'Forest'], library: ['Lab Relic', ...n(10, 'Plains')] }, {}, { battlefield: ['Hover Barrier'] }, {}], T8);
    trimLib(s, 0, 11); const rp = bf(s, 'Raphael, Ninja Destroyer'), hb = bf(s, 'Hover Barrier', 2), fo = inz(s, 'Forest', 'hand'), ph = inz(s, 'Flamewake Phoenix', 'hand'); cast(s, 'Manhole Missile', 0, n(2, 'Mountain'), [[/target/i, rp, 0]]); s.show('Missile cast'); res(s, 'Missile resolved', [[/bottom|hand/i, these(s, fo), 0, true]]); ch(s, rp); zone(s, 'hand'); zone(s, 'graveyard'); lib(s); stack_(s);
    res(s, 'Raphael trigger resolved'); float(s); att(s, [[rp, 2]]); tryNoBlock(s, 2); blk(s, [[hb, rp]]); dmg(s); ch(s, rp); ch(s, hb); stack_(s); next(s, 'main2'); float(s); costs(s, ph); cast(s, ph, 0, []); s.show('Phoenix cast'); float(s); lands(s); res(s, 'Phoenix resolved'); ch(s, ph);
  },
  'R8b-181'() {
    const s = new S('R8b-181', [{ battlefield: ['Elim Garak, Simple Tailor', 'Shambling Ghast', ...n(3, 'Island'), ...n(2, 'Swamp')], hand: ['Aetherspouts'] }, { battlefield: ['Lab Dragon', 'Lab Ox', 'Mountain'], hand: ['Lab Bolt'] }, {}], T8);
    const so = plainToken(s, 'Soldier', ['W'], 1, 1, 1), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1), gh = bf(s, 'Shambling Ghast'); goto_(s, 9, 'main1'); att(s, [dr, ox, so], 0); cast(s, 'Aetherspouts', 0, [...n(3, 'Island'), ...n(2, 'Swamp')]); lands(s); res(s, 'Aetherspouts resolved', [[/Aetherspouts/i, these(s, dr, so), undefined, true]]);
    lib(s, 1); all(s, 1); lives(s); stack_(s); combat(s); goto_(s, 9, 'main2'); lives(s); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, gh, 1]]); res(s, 'Bolt resolved', [[/choose|mode/i, mode(/treasure/i), 0]]); zones(s, 'graveyard'); stack_(s); res(s, 'first resolved'); lives(s); stack_(s); res(s, 'second resolved'); lives(s); s.note(`runner: ${treas(s).length} Treasure`); stack_(s);
  },
  'R8b-185'() {
    const s = new S('R8b-185', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['The Ozolith', ...n(2, 'Swamp'), ...n(2, 'Forest')], hand: ['Jungle Hollow'] }, { battlefield: n(2, 'Swamp'), hand: ['Bojuka Bog', 'Lab Kill'] }], T8);
    const sk = cmd(s, 0, { '+1/+1': 2 }), oz = bf(s, 'The Ozolith'), jh = inz(s, 'Jungle Hollow', 'hand'), bb = inz(s, 'Bojuka Bog', 'hand', 1); ch(s, sk); goto_(s, 9, 'main1'); ch(s, sk); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, sk, 1]]); res(s, 'Kill resolved', [[/command zone/i, false, 0]]); zone(s, 'graveyard'); stack_(s); res(s, 'Ozolith trigger resolved'); ch(s, oz); zone(s, 'graveyard');
    W(s, [[/target|which player/i, 'p0', 1]], () => play_(s, bb, 'plays Bojuka Bog')); stack_(s); res(s, 'Bog trigger resolved', [[/command zone/i, true, 0]]); zone(s, 'exile'); zone(s, 'command'); goto_(s, 10, 'main1'); landNow(s, jh); s.show('Hollow played'); lands(s); res(s, 'Hollow trigger resolved'); lives(s); costs(s, sk); cast(s, sk, 0, [...n(2, 'Swamp'), ...n(2, 'Forest')], [], {}, 'command'); lands(s); res(s, 'Skullbriar resolved'); ch(s, sk);
    next(s, 'beginning_of_combat', [[/target/i, sk, 0]]); stack_(s); res(s, 'Ozolith combat trigger resolved', [[/move|counter/i, true, 0]]); ch(s, sk); ch(s, oz); att(s, [sk]); blk(s); dmg(s); people(s); res(s, 'Skullbriar trigger resolved'); ch(s, sk);
  },
  'R8b-189'() {
    const s = new S('R8b-189', [{ command: ['Captain Kirk, Boldly Going'], battlefield: ['U.S.S. Farragut, Bold Explorer', 'Janice Rand, Essential Aide', 'Island'], hand: ['Brainstorm'], library: ['Lab Dragon', 'Forest', 'Island', ...n(10, 'Plains')] }, {}], T8);
    trimLib(s, 0, 13); const ki = cmd(s), fa = bf(s, 'U.S.S. Farragut, Bold Explorer'), [dr, fo, is] = s.t.players[0].zones.library; ch(s, fa); cast(s, 'Brainstorm', 0, ['Island']); res(s, 'Brainstorm resolved', [[/put|library|top/i, these(s, is, fo), 0]]); zone(s, 'hand'); lib(s, 0, 4);
    order(s, /^Captain Kirk/i, /^Janice/i); att(s, [ki]); stack_(s); ch(s, ki); res(s, 'Janice trigger resolved'); ch(s, ki); ch(s, fo); lib(s, 0, 3); stack_(s); res(s, 'Farragut trigger resolved', [[/hand|creature|battlefield/i, these(s, dr), 0, true]]); ch(s, dr); combat(s); stack_(s); res(s, 'Kirk trigger resolved', [[/search|land|find|library/i, grab(s, 'Plains'), 0, true]]); zone(s, 'hand'); lib(s, 0, 3);
    blk(s); dmg(s); ch(s, ki); next(s, 'end'); s.show('end step'); stack_(s); cntHands(s); each(s, 'end step', [], () => { cntHands(s); zone(s, 'hand'); lib(s, 0, 2); stack_(s); }); zone(s, 'graveyard');
  },
  'R8b-193'() {
    const s = new S('R8b-193', [{ battlefield: n(3, 'Plains'), hand: ['Grasp of Fate'] }, { battlefield: ['Solemn Simulacrum'], library: n(3, 'Island') }, { battlefield: n(2, 'Swamp') }, { battlefield: ['Lab Relic', ...n(2, 'Forest')], hand: ['Collective Resistance'] }], T8);
    const so = plainToken(s, 'Soldier', ['W'], 1, 1, 2), ss = bf(s, 'Solemn Simulacrum', 1), re = bf(s, 'Lab Relic', 3); cast(s, 'Grasp of Fate', 0, n(3, 'Plains')); res(s, 'Grasp resolved', [[/target/i, these(s, ss, so, re), 0, true]]); const gf = bf(s, 'Grasp of Fate'); stack_(s); topOf(s); res(s, 'Grasp trigger resolved'); zones(s, 'exile'); s.t.players.forEach((p) => all(s, p.seat)); stack_(s);
    cast(s, 'Collective Resistance', 3, n(2, 'Forest'), [[/choose \d|mode/i, md(s, 1), 3], [/target/i, these(s, gf), 3]]); res(s, 'Resistance resolved'); zones(s, 'exile'); zones(s, 'graveyard'); s.t.players.forEach((p) => all(s, p.seat)); stack_(s); res(s, 'Simulacrum trigger resolved', [[/search|land/i, (q) => (q.among ? q.among.slice(0, 1) : true), 1, true]]); lands(s, 1); stack_(s);
  },
  'R8b-197'() {
    const s = new S('R8b-197', [{ battlefield: ['Valakut Exploration', 'Icetill Explorer'], hand: ['Forest'], library: ['Vengeful Ancestor', 'Mountain', 'Forest', 'Lab Relic', ...n(10, 'Swamp')] }, {}, {}], T8);
    trimLib(s, 0, 14); const [an, mt, f2] = s.t.players[0].zones.library; order(s, /Icetill/i, /Valakut/i); landNow(s, inz(s, 'Forest', 'hand')); s.show('Forest played'); stack_(s); res(s, 'first resolved'); zone(s, 'exile'); res(s, 'second resolved'); zone(s, 'graveyard'); zone(s, 'exile'); lib(s, 0, 3); offered(s, an);
    landNow(s, mt); s.show('Mountain played from the graveyard'); stack_(s); res(s, 'first resolved'); zone(s, 'exile'); res(s, 'second resolved'); zone(s, 'graveyard'); zone(s, 'exile'); attempt(s, 'the exiled Forest as a third land', () => landNow(s, f2)); next(s, 'end'); s.show('end step'); stack_(s); res(s, 'end step trigger resolved'); lives(s); zone(s, 'graveyard'); zone(s, 'exile');
  },
  'R8b-201'() {
    const s = new S('R8b-201', [{ command: ['Henzie "Toolbox" Torre'], battlefield: [...n(2, 'Swamp'), 'Mountain'], hand: ['Kardur, Doomscourge'] }, { battlefield: ['Lab Dragon'] }, {}, {}], T8);
    cmd(s); const ka = inz(s, 'Kardur, Doomscourge', 'hand'), dr = bf(s, 'Lab Dragon', 1); costs(s, ka, 0, { alt: 'blitz' }); cast(s, ka, 0, [...n(2, 'Swamp'), 'Mountain'], [], { alt: 'blitz' }); s.show('Kardur cast'); lands(s); res(s, 'Kardur resolved'); ch(s, ka); res(s, 'Kardur trigger resolved'); cntHands(s); att(s, [ka]); blk(s, [[dr, ka]]); dmg(s); stack_(s); each(s, 'trigger resolved', [], () => { lives(s); cntHands(s); });
    next(s, 'end'); s.show('end step'); stack_(s); goto_(s, 9, 'main1'); next(s, 'beginning_of_combat'); tryNone(s); tryAtt(s, 'Lab Dragon attacks You', [[dr, 0]]); tryAtt(s, 'Lab Dragon attacks Dani', [[dr, 3]]); att(s, [[dr, 2]]); blk(s); dmg(s);
  },
  'R8b-205'() {
    const s = new S('R8b-205', [{ hand: ['Brokers Hideout', 'Swamp'], library: ['Forest', 'Plains', 'Mountain', 'Swamp', ...n(8, 'Lab Bear')] }, {}], T8);
    trimLib(s, 0, 12); const bh = inz(s, 'Brokers Hideout', 'hand'), sw = inz(s, 'Swamp', 'hand'), fo = s.t.players[0].zones.library[0]; landNow(s, bh); s.show('Hideout played'); stack_(s); res(s, 'enters trigger resolved'); zone(s, 'graveyard'); stack_(s); who(s); res(s, 'search trigger resolved', [[/search|land/i, these(s, fo), 0, true]]); ch(s, fo); lives(s); cntHands(s); attempt(s, 'the Swamp from the hand', () => landNow(s, sw));
  },
  'R8b-209'() {
    const s = new S('R8b-209', [{ battlefield: ['Resurrection Orb', ...n(8, 'Mountain')], hand: ['Volcano Hellion'] }, { battlefield: ['Lab Dragon', 'Lab Ox', ...n(2, 'Mountain'), ...n(2, 'Swamp')], hand: ['Untimely Malfunction', 'Lab Kill'] }], T8);
    const orb = bf(s, 'Resurrection Orb'), vh = inz(s, 'Volcano Hellion', 'hand'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); cast(s, vh, 0, n(4, 'Mountain')); res(s, 'Hellion resolved', [[/target/i, dr, 0]]); stack_(s); res(s, 'Hellion trigger resolved', [[/number|amount|damage|how much/i, 5, 0]]); lives(s); zones(s, 'graveyard'); use(s, orb, kw('equip'), 0, n(4, 'Mountain'), [[/target|equip/i, vh, 0]]); res(s, 'equipped'); ch(s, vh); ch(s, orb);
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, vh, 1]]); res(s, 'Kill resolved'); stack_(s); res(s, 'Orb trigger resolved'); zone(s, 'graveyard'); cast(s, 'Untimely Malfunction', 1, n(2, 'Mountain'), [[/choose \d|mode/i, md(s, 0), 1], [/target/i, these(s, orb), 1]]); res(s, 'Malfunction resolved'); zone(s, 'graveyard'); next(s, 'end'); s.show('end step'); stack_(s);
    res(s, 'delayed trigger resolved', [[/target/i, ox, 0]]); ch(s, vh); stack_(s); res(s, 'Hellion trigger resolved', [[/number|amount|damage|how much/i, 3, 0]]); lives(s); zones(s, 'graveyard'); goto_(s, 10, 'upkeep'); s.show('your upkeep'); stack_(s); lands(s); topOf(s); res(s, 'echo trigger resolved'); ch(s, vh); zone(s, 'graveyard'); lives(s);
  },
  'R8b-213'() {
    const s = new S('R8b-213', [{ command: ['Kolodin, Triumph Caster'], battlefield: ['Fortune, Loyal Steed', ...n(4, 'Mountain')], hand: ['RMS Titanic'], library: [...n(2, 'Lab Relic'), ...n(10, 'Plains')] }, {}], T8);
    trimLib(s, 0, 12); const ko = cmd(s), fo = bf(s, 'Fortune, Loyal Steed'), rm = inz(s, 'RMS Titanic', 'hand'); cast(s, rm, 0, n(4, 'Mountain')); res(s, 'Titanic resolved'); stack_(s); res(s, 'Kolodin trigger resolved'); ch(s, rm); use(s, fo, kw('saddle'), 0, [], [[/saddle|tap/i, these(s, ko), 0]]); ch(s, ko); res(s, 'Fortune saddled'); ch(s, fo);
    att(s, [rm, fo]); stack_(s); if (s.snap.stack.items.length) resAll(s, 'attack triggers resolved'); blk(s); dmg(s); stack_(s); res(s, 'Titanic trigger resolved'); s.note(`runner: ${treas(s).length} Treasures`); zone(s, 'graveyard'); next(s, 'end_of_combat'); s.show('end of combat'); stack_(s); res(s, 'Fortune trigger resolved', [[/saddled|exile|creature/i, these(s, ko), 0, true]]); ch(s, ko); ch(s, fo); zone(s, 'command'); zone(s, 'exile'); stack_(s);
    each(s, 'resolved', [[/scry|top/i, sendDown, 0, true]], () => { ch(s, fo); lib(s, 0, 2); stack_(s); }); ch(s, fo); ch(s, ko); lib(s);
  },
  'R8b-217'() {
    const s = new S('R8b-217', [{ battlefield: ['Ilharg, the Raze-Boar', 'Forest'], hand: ['Etali, Primal Conqueror // Etali, Primal Sickness'], library: ['Forest', 'Collective Resistance', 'Lab Rite', 'Plains', 'Island', ...n(5, 'Lab Shrine')] }, { battlefield: ['Lab Relic'], library: ['Swamp', 'Solemn Simulacrum'] }], T8);
    trimLib(s, 0, 10); const il = bf(s, 'Ilharg, the Raze-Boar'), et = inz(s, 'Etali, Primal Conqueror', 'hand'), re = bf(s, 'Lab Relic', 1), cr = s.t.players[0].zones.library[1], ss = s.t.players[1].zones.library[1]; att(s, [il]); res(s, 'Ilharg trigger resolved', [[/hand|battlefield|creature/i, these(s, et), 0, true]]); ch(s, et); combat(s); stack_(s);
    res(s, 'Etali trigger resolved', [[/choose \d|mode/i, md(s, 0, 2), 0], [/artifact/i, these(s, re), 0], [/hexproof/i, these(s, et), 0], [/cast any/i, these(s, cr, ss), 0, true]]); zones(s, 'exile'); stack_(s); lands(s); s.show('after Etali'); res(s, 'top resolved'); ch(s, ss); res(s, 'Simulacrum trigger resolved', [[/search|land/i, grab(s, 'Plains'), 0, true]]); lands(s); stack_(s); res(s, 'Resistance resolved'); zones(s, 'graveyard'); ch(s, et); stack_(s);
    blk(s); dmg(s); next(s, 'end'); s.show('end step'); stack_(s); res(s, 'end step trigger resolved'); zone(s, 'hand'); all(s);
  },
});
