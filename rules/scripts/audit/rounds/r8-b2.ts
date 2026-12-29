// @ts-nocheck
/** Audit round 8, chunk b2: transcripts of the described plays. `npx tsx <this file> R8b-002 …` plays some, without ids all. */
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

/** Whatever was drawn in the last draw step goes back on top of the library (the described hand and library stay as they are). */
const undraw = (s, was, seat = 0) => { const nw = s.t.players[seat].zones.hand.filter((i) => !was.includes(i)); if (nw.length) s.setup({ type: 'move', seat, iids: nw, to: 'library', where: 'top' }); s.note(`runner: set-up: the card ${nm(s, seat)} drew in that draw step (${nw.map((i) => s.name(i)).join(', ') || 'none'}) is put back on top of the library`); };
/** The land cards and permanents in play as the engine calls them now. */
const pub = (s, iid, seat) => { seenBy(s, iid, seat); };
const M = [/choose \d|mode/i];

play({
  'R8b-002'() {
    const s = new S('R8b-002', [{ battlefield: ['Mirri, Weatherlight Duelist', ...n(2, 'Plains')], hand: ['Restoration Magic'] }, { battlefield: [...n(2, 'Lab Ox'), 'Lab Dragon', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const mi = bf(s, 'Mirri, Weatherlight Duelist'), [oa, ob] = perms(s, 'Lab Ox', 1), dr = bf(s, 'Lab Dragon', 1), rm = inz(s, 'Restoration Magic', 'hand'); att(s, [mi]); stack_(s); res(s, 'Mirri trigger resolved'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, mi, 1]]); prio(s, 0); costs(s, rm);
    attempt(s, 'Restoration Magic with Curaga', () => cast(s, rm, 0, n(2, 'Plains'), [[/choose|tiered|cost|mode/i, md(s, 2), 0]])); cast(s, rm, 0, n(2, 'Plains'), [[/choose \d|tiered|cost|mode/i, md(s, 1), 0], [/target/i, mi, 0]]); s.show('Magic cast'); lands(s); stack_(s); topOf(s); res(s, 'Magic resolved'); lives(s); ch(s, mi); res(s, 'Kill leaves the stack'); zones(s, 'graveyard'); ch(s, mi);
    tryBlk(s, 'both Oxen block Mirri', [[oa, mi], [ob, mi]]); blk(s, [[oa, mi]]); dmg(s); ch(s, mi); ch(s, oa); if (s.t.step === 'combat_damage') { dmg(s); ch(s, mi); } goto_(s, 9, 'main1'); ch(s, mi); next(s, 'beginning_of_combat'); tryAtt(s, 'Ox B and Lab Dragon attack You', [[ob, 0], [dr, 0]]); att(s, [dr], 0); blk(s); dmg(s);
  },
  'R8b-006'() {
    const s = new S('R8b-006', [{ battlefield: ['Lab Ox', 'Lab Dragon', ...n(7, 'Forest')], hand: ['The Great Henge', 'Champion of Lambholt'], library: n(5, 'Lab Relic') }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}], T8);
    const gh = inz(s, 'The Great Henge', 'hand'), cl = inz(s, 'Champion of Lambholt', 'hand'), dr = bf(s, 'Lab Dragon'); costs(s, gh); cast(s, gh, 0, n(4, 'Forest')); lands(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, dr, 1]]); res(s, 'Kill resolved'); res(s, 'Henge resolved'); lands(s); use(s, gh, mana, 0, []); float(s); lives(s); stack_(s);
    costs(s, cl); cast(s, cl, 0, ['Forest']); s.show('Champion cast'); float(s); lands(s); res(s, 'Champion resolved'); stack_(s); cntHands(s); cast(s, 'Lab Kill', 2, n(2, 'Swamp'), [[/target/i, cl, 2]]); res(s, 'Kill resolved'); ch(s, cl); res(s, 'Henge trigger resolved'); ch(s, cl); cntHands(s); zone(s, 'hand'); stack_(s);
  },
  'R8b-010'() {
    const s = new S('R8b-010', [{ battlefield: ['Valgavoth, Terror Eater', ...n(2, 'Swamp')], hand: ['Lab Kill'] }, { battlefield: ['Bloodthirster', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const vg = bf(s, 'Valgavoth, Terror Eater'), bt = bf(s, 'Bloodthirster', 1), k0 = inz(s, 'Lab Kill', 'hand'), k1 = inz(s, 'Lab Kill', 'hand', 1); cast(s, k0, 0, n(2, 'Swamp'), [[/target/i, bt, 0]]); res(s, 'Kill resolved'); zones(s, 'graveyard'); zones(s, 'exile'); att(s, [vg]); blk(s); dmg(s); next(s, 'main2'); offered(s, bt); costs(s, bt); const w = altCosts(view(s), s.behaviourOf, 0, bt)[0];
    attempt(s, 'Bloodthirster for its mana cost, with no lands to pay it', () => cast(s, bt, 0, [], [], {}, 'exile')); if (w) cast(s, bt, 0, [], [], { alt: w.alt }, 'exile'); else { s.note('runner: no other way to cast it is listed: it is cast plainly'); cast(s, bt, 0, [], [], {}, 'exile'); } s.show('Bloodthirster cast'); lives(s); lands(s); res(s, 'Bloodthirster resolved'); ch(s, bt); lives(s);
    goto_(s, 9, 'main1'); ch(s, bt); cast(s, k1, 1, n(2, 'Swamp'), [[/target/i, bt, 1]]); res(s, 'Kill resolved'); zones(s, 'graveyard'); zones(s, 'exile'); stack_(s);
  },
  'R8b-014'() {
    const s = new S('R8b-014', [{ battlefield: ['Icetill Explorer', 'Spore Frog'], hand: ['Forest', 'Flare of Cultivation'], library: ['Omashu City', 'Forest', 'Mountain', ...n(8, 'Lab Rite')] }, {}], T8);
    trimLib(s, 0, 11); const fl = inz(s, 'Flare of Cultivation', 'hand'), [om, f2, mt] = s.t.players[0].zones.library, sf = bf(s, 'Spore Frog'); landNow(s, inz(s, 'Forest', 'hand')); stack_(s); res(s, 'landfall resolved'); zone(s, 'graveyard'); lib(s); costs(s, fl); cast(s, fl, 0, [], [[/sacrifice/i, these(s, sf), 0]], { alt: 'other' }); s.show('Flare cast'); lands(s);
    res(s, 'Flare resolved', [[/search|find|basic/i, these(s, f2, mt), 0]]); lands(s); zone(s, 'hand'); stack_(s); res(s, 'landfall resolved'); zone(s, 'graveyard'); lib(s); landNow(s, om); s.show('Omashu City played'); lands(s); res(s, 'landfall resolved'); attempt(s, 'Mountain from the hand', () => landNow(s, mt)); zone(s, 'graveyard'); lib(s);
  },
  'R8b-018'() {
    const s = new S('R8b-018', [{ battlefield: ['Valakut Exploration', 'Forest'], hand: ['Bristling Backwoods'], library: ['Crop Rotation', 'Omashu City', ...n(8, 'Forest')] }, {}], T8);
    trimLib(s, 0, 10); const bb = inz(s, 'Bristling Backwoods', 'hand'), [cr, om] = s.t.players[0].zones.library; order(s, /^Bristling/i, /^Valakut/i); s.will(/target/i, 'p1', 0); landNow(s, bb); s.show('Backwoods played'); stack_(s); res(s, 'first resolved'); zone(s, 'exile'); res(s, 'second resolved'); lives(s); offered(s, cr); costs(s, cr);
    cast(s, cr, 0, ['Forest'], [[/sacrifice/i, these(s, bb), 0]], {}, 'exile'); s.show('Rotation cast'); lands(s); zone(s, 'graveyard'); res(s, 'Rotation resolved', [[/search|land/i, these(s, om), 0, true]]); lands(s); stack_(s); res(s, 'landfall resolved'); zone(s, 'exile'); const ef = s.t.players[0].zones.exile.find((i) => s.name(i) === 'Forest'); attempt(s, 'the exiled Forest as a land', () => landNow(s, ef));
    next(s, 'end'); s.show('end step'); stack_(s); res(s, 'end step trigger resolved'); lives(s); zone(s, 'graveyard'); zone(s, 'exile');
  },
  'R8b-022'() {
    const s = new S('R8b-022', [{ battlefield: ['Surly Badgersaur', ...n(3, 'Mountain')], graveyard: ['Faithless Looting'], library: ['Lab Dragon', 'Lab Rite', ...n(6, 'Mountain')] }, { battlefield: ['Lab Ox'] }], T8);
    const sb = bf(s, 'Surly Badgersaur'), fl = inz(s, 'Faithless Looting', 'graveyard'), ox = bf(s, 'Lab Ox', 1), [dr, ri] = s.t.players[0].zones.library; costs(s, fl, 0, { alt: 'flashback' }); cast(s, fl, 0, n(3, 'Mountain'), [], { alt: 'flashback' }, 'graveyard'); s.show('Looting cast'); lands(s); topOf(s); order(s, /fight/i, /counter/i); s.will(/target/i, ox, 0);
    res(s, 'Looting resolved', [[/discard/i, these(s, dr, ri), 0, true]]); zone(s, 'graveyard'); zone(s, 'exile'); stack_(s); ch(s, sb); res(s, 'first resolved'); ch(s, sb); res(s, 'second resolved'); ch(s, sb); ch(s, ox); stack_(s); all(s); zone(s, 'graveyard'); zone(s, 'exile');
  },
  'R8b-026'() {
    const s = new S('R8b-026', [{ battlefield: ['Locke, Treasure Hunter', 'Mondrak, Glory Dominus', 'Swamp'], library: ['Plains'] }, { battlefield: ['Lab Ox'], library: ['Captain Lannery Storm'] }], T8);
    const lo = bf(s, 'Locke, Treasure Hunter'), ls = s.t.players[1].zones.library[0], ox = bf(s, 'Lab Ox', 1); att(s, [lo]); res(s, 'Locke trigger resolved'); zones(s, 'graveyard'); s.note(`runner: ${treas(s).length} Treasures`); offered(s, ls); costs(s, ls); attempt(s, 'Lannery during combat', () => cast(s, ls, 0, ['Swamp', 'Treasure:R', 'Treasure'])); tryBlk(s, 'Lab Ox blocks Locke', [[ox, lo]]); blk(s); dmg(s);
    next(s, 'main2'); offered(s, ls); costs(s, ls); cast(s, ls, 0, ['Swamp', 'Treasure:R', 'Treasure']); s.show('Lannery cast'); lands(s); float(s); s.note(`runner: ${treas(s).length} Treasures`); stack_(s); res(s, 'Lannery resolved'); ch(s, ls); stack_(s);
  },
  'R8b-030'() {
    const s = new S('R8b-030', [{ battlefield: [...n(2, 'Swamp'), ...n(4, 'Mountain')], hand: ['Valki, God of Lies // Tibalt, Cosmic Impostor'] }, { battlefield: n(2, 'Swamp'), hand: ['Oketra the True', 'Lab Kill'] }, { battlefield: n(2, 'Plains'), hand: ['Lab Bear', 'Lab Dragon', 'Lab Exile'] }, { hand: ['Lab Rite'] }], T8);
    const va = inz(s, 'Valki, God of Lies', 'hand'), ok = inz(s, 'Oketra the True', 'hand', 1), be = inz(s, 'Lab Bear', 'hand', 2); cast(s, va, 0, n(2, 'Swamp')); lands(s); res(s, 'Valki resolved'); res(s, 'Valki trigger resolved', [[/exile|choose|reveal/i, oneOf(s, ok, be), 0, true]]); zones(s, 'hand'); zones(s, 'exile');
    use(s, va, other, 0, n(4, 'Mountain'), [], { x: 4 }); s.show('Valki activated, X = 4'); lands(s); topOf(s); res(s, 'that ability resolved', [[/choose|copy|exiled/i, oneOf(s, ok), 0, true]]); ch(s, va); abs(s, va); stack_(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, va, 1]]); res(s, 'Kill resolved'); ch(s, va); cast(s, 'Lab Exile', 2, n(2, 'Plains'), [[/target/i, va, 2]]); res(s, 'Exile resolved'); stack_(s); zones(s, 'exile'); zones(s, 'hand');
    s.note(`runner: the card in exile: ${s.name(va)}, copy of ${s.t.cards[va].copyOf ?? 'nothing'}, face ${s.t.cards[va].faceIndex ?? 0}`);
  },
  'R8b-034'() {
    const s = new S('R8b-034', [{ battlefield: ['The Legend of Roku // Avatar Roku', 'Fear of Missing Out', ...n(4, 'Mountain')], graveyard: ['Lab Bolt', 'Lab Rite', 'Lab Bear', 'Mountain'] }, {}, {}], T8);
    const ro = bf(s, 'The Legend of Roku'), fm = bf(s, 'Fear of Missing Out'); s.setup({ type: 'transform', seat: 0, iid: ro, enters: true }); ch(s, ro); s.will(/target/i, ro, 0); order(s, /firebending|Roku/i, /Fear/i); att(s, [[ro, 1], [fm, 2]]); stack_(s); res(s, 'first resolved'); ch(s, ro); float(s); res(s, 'second resolved'); ch(s, ro); float(s); combat(s); next(s, 'declare_blockers'); float(s);
    use(s, ro, other, 0, n(4, 'Mountain')); s.show('Roku activated'); lands(s); float(s); res(s, 'Dragon made'); const dt = tk(s, 'Dragon')[0]; ch(s, dt); dmg(s); for (let i = 0; i < 6 && s.t.turn === 8 && s.t.step !== 'beginning_of_combat' && s.t.step !== 'main2'; i++) { around(s); who(s); float(s); } ch(s, fm); ch(s, ro);
    if (dt) tryAtt(s, 'the Dragon token attacks', [[dt, 1]]); att(s, [ro]); stack_(s); if (s.snap.stack.items.length) res(s, 'attack trigger resolved'); float(s); blk(s); dmg(s); for (let i = 0; i < 6 && s.t.turn === 8 && s.t.step !== 'main2'; i++) { around(s); who(s); } float(s); lives(s);
  },
  'R8b-038'() {
    const s = new S('R8b-038', [{ command: ['Kaalia of the Vast'], battlefield: ['Neriv, Heart of the Storm', 'Plains', 'Swamp'], hand: ['Smaug, Wicked Worm', 'Wall of Omens'] }, { battlefield: n(3, 'Lab Relic') }], T8);
    const ka = cmd(s), ne = bf(s, 'Neriv, Heart of the Storm'), sm = inz(s, 'Smaug, Wicked Worm', 'hand'); att(s, [ka, ne]); res(s, 'Kaalia trigger resolved', [[/hand|battlefield|creature/i, these(s, sm), 0, true]]); ch(s, sm); combat(s); stack_(s); res(s, 'Smaug trigger resolved'); treas(s).forEach((i) => ch(s, i)); blk(s); dmg(s); people(s); next(s, 'main2');
    attempt(s, 'a Treasure for mana', () => use(s, treas(s)[0], mana, 0, [], [], { color: 'W' })); goto_(s, 10, 'main1'); treas(s).forEach((i) => ch(s, i)); cntHands(s); cast(s, 'Wall of Omens', 0, ['Treasure:W', 'Treasure']); s.show('Wall cast'); stack_(s); res(s, 'top resolved'); cntHands(s); lives(s); stack_(s); res(s, 'next resolved'); resAll(s, 'all resolved'); cntHands(s); lives(s);
  },
  'R8b-042'() {
    const s = new S('R8b-042', [{ battlefield: ['Yedora, Grave Gardener', 'Omashu City', ...n(2, 'Forest')], hand: ['Badgermole Cub'] }, {}, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const om = bf(s, 'Omashu City'); s.will(/target/i, om, 0); cast(s, 'Badgermole Cub', 0, n(2, 'Forest')); res(s, 'Cub resolved'); stack_(s); res(s, 'earthbend resolved'); ch(s, om); use(s, om, mana, 0, [], [[/mana|colou?r|add/i, pick(s, /\{R\}|red|^R$/i), 0]], { color: 'R' }); float(s); stack_(s); ch(s, om); order(s, /delayed|return.*tapped|^Omashu/i, /^Yedora/i);
    cast(s, 'Lab Kill', 2, n(2, 'Swamp'), [[/target/i, om, 2]]); res(s, 'Kill resolved'); zone(s, 'graveyard'); stack_(s); res(s, 'first resolved', [[/Yedora/i, true, 0]]); ch(s, om); seenBy(s, om, 0); seenBy(s, om, 1); stack_(s); res(s, 'second resolved'); ch(s, om); abs(s, om); float(s); use(s, om, mana, 0, []); float(s); ch(s, om); attempt(s, "Omashu City's own draw ability", () => use(s, om, says(/draw/i), 0, 'self'));
  },
  'R8b-046'() {
    const s = new S('R8b-046', [{ battlefield: ['Tireless Provisioner'], hand: ['Forest', 'Crop Rotation'], library: ['Lush Portico', ...n(9, 'Lab Dragon')] }, {}], T8);
    trimLib(s, 0, 10); const fo = inz(s, 'Forest', 'hand'), lp = s.t.players[0].zones.library[0]; landNow(s, fo); stack_(s); res(s, 'landfall resolved', [[/food|treasure|choose/i, pick(s, /Treasure/), 0, true]]); all(s); use(s, fo, mana, 0, []); float(s); cast(s, 'Crop Rotation', 0, [], [[/sacrifice/i, these(s, fo), 0]]); s.show('Rotation cast'); float(s); order(s, /^Tireless/i, /^Lush/i);
    res(s, 'Rotation resolved', [[/search|land/i, these(s, lp), 0, true]]); ch(s, lp); stack_(s); res(s, 'surveil resolved', [[/surveil/i, sendDown, 0, true]]); zone(s, 'graveyard'); res(s, 'landfall resolved', [[/food|treasure|choose/i, pick(s, /Food/), 0, true]]); all(s); zone(s, 'graveyard');
  },
  'R8b-050'() {
    const s = new S('R8b-050', [{ battlefield: ["Saryth, the Viper's Fang", ...n(4, 'Forest')], hand: ['Manglehorn'] }, { battlefield: ['Lab Relic', 'Lab Ox', ...n(3, 'Mountain'), ...n(4, 'Swamp')], hand: [...n(2, 'Lab Kill'), 'Reckoner Bankbuster'] }], T8);
    const sa = bf(s, "Saryth, the Viper's Fang"), ma = inz(s, 'Manglehorn', 'hand'), re = bf(s, 'Lab Relic', 1), ox = bf(s, 'Lab Ox', 1), [k1] = s.t.players[1].zones.hand, bk = inz(s, 'Reckoner Bankbuster', 'hand', 1); s.will(/target/i, re, 0); cast(s, ma, 0, n(3, 'Forest')); res(s, 'Manglehorn resolved'); stack_(s); ch(s, ma); attempt(s, 'Lab Kill on Manglehorn', () => cast(s, k1, 1, n(2, 'Swamp'), [[/target/i, these(s, ma), 1]]));
    res(s, 'Manglehorn trigger resolved', [[/destroy/i, true, 0]]); zones(s, 'graveyard'); goto_(s, 9, 'main1'); cast(s, bk, 1, n(2, 'Mountain')); res(s, 'Bankbuster resolved'); ch(s, bk); goto_(s, 10, 'main1'); att(s, [ma]); ch(s, ma); cast(s, k1, 1, n(2, 'Swamp'), [[/target/i, these(s, ma), 1]]); use(s, sa, other, 0, ['Forest'], [[/target/i, ma, 0]]); s.show('Saryth activated'); res(s, 'Saryth ability resolved'); ch(s, ma);
    res(s, 'Kill leaves the stack'); ch(s, ma); combat(s); blk(s, [[ox, ma]]); dmg(s); ch(s, ma); ch(s, ox); zones(s, 'graveyard');
  },
  'R8b-054'() {
    const s = new S('R8b-054', [{ battlefield: ['Goldspan Dragon', ...n(2, 'Mountain')], hand: ['Combustible Gearhulk'], library: ['Avatar Roku, Firebender', 'Mountain', 'Faithless Looting', ...n(6, 'Mountain')] }, { battlefield: ['Mountain'], hand: ['Lab Bolt'] }], T8);
    const gd = bf(s, 'Goldspan Dragon'), cg = inz(s, 'Combustible Gearhulk', 'hand'); att(s, [gd]); res(s, 'attack trigger resolved'); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, gd, 1]]); s.show('Bolt cast'); stack_(s); res(s, 'Dragon trigger resolved'); s.note(`runner: ${treas(s).length} Treasures`); res(s, 'Bolt resolved'); ch(s, gd); blk(s); dmg(s); next(s, 'main2'); const [t1, t2] = treas(s); abs(s, t1);
    for (const t of [t1, t2]) if (t) use(s, t, says(/"amount":2/), 0, [], [[/mana|colou?r/i, pick(s, /R|red/), 0]], { color: 'R' }); float(s); costs(s, cg); s.will(/target/i, 'p1', 0); cast(s, cg, 0, n(2, 'Mountain')); s.show('Gearhulk cast'); float(s); lands(s); res(s, 'Gearhulk resolved'); stack_(s); res(s, 'Gearhulk trigger resolved', [[/draw/i, no, 1, true]]); lives(s); zone(s, 'graveyard'); cntHands(s);
  },
  'R8b-058'() {
    const s = new S('R8b-058', [{ battlefield: ['Teysa, Opulent Oligarch', 'Anointed Procession', 'Mountain', ...n(4, 'Plains')], hand: ['Lightning Bolt'], library: n(5, 'Lab Relic') }, {}, {}], T8);
    const te = bf(s, 'Teysa, Opulent Oligarch'); cast(s, 'Lightning Bolt', 0, ['Mountain'], [[/target/i, 'p1', 0]]); res(s, 'Bolt resolved'); lives(s); att(s, [[te, 2]]); blk(s); dmg(s); next(s, 'end'); s.show('end step'); stack_(s); res(s, 'Teysa trigger resolved'); const clues = () => mineAll(s).filter((i) => s.name(i) === 'Clue'); s.note(`runner: ${clues().length} Clues`);
    use(s, clues()[0], other, 0, n(2, 'Plains')); s.show('first Clue sacrificed'); stack_(s); res(s, 'top resolved'); all(s); cntHands(s); resAll(s, 'stack empty'); cntHands(s); use(s, clues()[0], other, 0, n(2, 'Plains')); s.show('second Clue sacrificed'); stack_(s); resAll(s, 'stack empty'); s.note(`runner: ${clues().length} Clues, ${tk(s, 'Spirit').length} Spirits`); all(s); cntHands(s);
  },
  'R8b-062'() {
    const s = new S('R8b-062', [{ battlefield: ['Questing Beast', 'Lab Bear', 'Staff of Compleation', ...n(7, 'Forest')], hand: ['Craterhoof Behemoth'] }, { battlefield: ['Minsc & Boo, Timeless Heroes', 'Lab Ox', 'Lab Bear'] }, {}], T8);
    const qb = bf(s, 'Questing Beast'), be = bf(s, 'Lab Bear'), sc = bf(s, 'Staff of Compleation'), mb = bf(s, 'Minsc & Boo, Timeless Heroes', 1), ox = bf(s, 'Lab Ox', 1), ob = bf(s, 'Lab Bear', 1), cr = inz(s, 'Craterhoof Behemoth', 'hand'); counters(s, mb, 'loyalty', 8 - (s.t.cards[mb].counters.loyalty ?? 0), 1); ch(s, mb); use(s, sc, mana, 0, [], [], { color: 'G' }); float(s); lives(s); cast(s, cr, 0, n(7, 'Forest')); s.show('Craterhoof cast'); float(s); lands(s);
    res(s, 'Craterhoof resolved'); res(s, 'Craterhoof trigger resolved'); [qb, cr, be].forEach((i) => ch(s, i)); att(s, [[qb, 1], [cr, 2], [be, 2]]); tryBlk(s, "Opp's Lab Bear blocks Questing Beast", [[ob, qb]]); blk(s, [[ox, qb]]); s.will(/target/i, mb, 0); dmg(s, [[/divide|assign|trample/i, divideBy(s, (l) => (/Ox/.test(l) ? 1 : 6)), 0]]); zones(s, 'graveyard'); stack_(s); res(s, 'Beast trigger resolved'); ch(s, mb); lives(s);
  },
  'R8b-066'() {
    const s = new S('R8b-066', [{ battlefield: ['Toph, Earthbending Master', 'Lab Bear', 'Forest'], hand: ['Forest', 'Crop Rotation'], library: n(12, 'Mountain') }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    trimLib(s, 0, 12); const fa = bf(s, 'Forest'), fb = inz(s, 'Forest', 'hand'), be = bf(s, 'Lab Bear'); landNow(s, fb); res(s, 'landfall resolved'); people(s); s.will(/target/i, fa, 0); att(s, [be]); stack_(s); use(s, fb, mana, 0, []); cast(s, 'Crop Rotation', 0, [], [[/sacrifice/i, these(s, fb), 0]]); s.show('Rotation cast'); res(s, 'Rotation resolved', [[/search|land/i, (q) => (q.among ? q.among.slice(0, 1) : true), 0, true]]); stack_(s); res(s, 'landfall resolved'); people(s); res(s, 'earthbend resolved'); ch(s, fa, 'Forest A'); combat(s); abs(s, fa);
    blk(s); dmg(s); next(s, 'main2'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, fa, 1]]); res(s, 'Kill resolved'); stack_(s); each(s, 'resolved', [], () => { ch(s, fa, 'Forest A'); people(s); }); lands(s);
  },
  'R8b-070'() {
    const s = new S('R8b-070', [{ battlefield: ['Ian the Reckless', "Chandra's Incinerator", 'Mjölnir, Hammer of Thor', 'Mountain'] }, { battlefield: ['Lab Dragon'] }], T8);
    const ia = bf(s, 'Ian the Reckless'), ci = bf(s, "Chandra's Incinerator"), mj = bf(s, 'Mjölnir, Hammer of Thor'), dr = bf(s, 'Lab Dragon', 1), eq = (a) => a.kind === 'activated' && (/^equip/.test(a.keyword ?? '') || /attach/.test(JSON.stringify(a.effects ?? ''))); abs(s, mj); attempt(s, "equip Chandra's Incinerator", () => use(s, mj, eq, 0, ['Mountain'], [[/target|equip/i, these(s, ci), 0]])); use(s, mj, eq, 0, ['Mountain'], [[/target|equip/i, these(s, ia), 0]]); s.show('equip activated'); res(s, 'equipped'); ch(s, ia); ch(s, mj);
    s.will(/target for Ian/i, 'p1', 0); s.will(/target for Chandra/i, dr, 0, true); att(s, [ia]); stack_(s); res(s, 'Ian trigger resolved', [[/Ian/i, true, 0]]); lives(s); stack_(s); res(s, 'Incinerator trigger resolved'); ch(s, dr); stack_(s); blk(s); dmg(s); stack_(s);
  },
  'R8b-074'() {
    const s = new S('R8b-074', [{ battlefield: [...n(3, 'Island'), 'Swamp'], hand: ['Creeping Tar Pit', 'Nyota Uhura, Communications'], library: [...n(4, 'Lab Relic'), 'Island', 'Lab Shrine'] }, { battlefield: ['Lab Ox', 'Plains'], hand: ['Path to Exile'] }], T8);
    trimLib(s, 0, 6); const tp = inz(s, 'Creeping Tar Pit', 'hand'), ny = inz(s, 'Nyota Uhura, Communications', 'hand'), is = s.t.players[0].zones.library[4]; landNow(s, tp); ch(s, tp); attempt(s, 'the Tar Pit for mana', () => use(s, tp, mana, 0, [], [], { color: 'U' })); cast(s, ny, 0, n(3, 'Island')); lands(s); res(s, 'Uhura resolved', [[/number/i, (q) => (q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => o === '1')) : 1), 0, true]]); ch(s, ny); stack_(s);
    goto_(s, 10, 'main1'); use(s, tp, other, 0, [...n(2, 'Island'), 'Swamp']); s.show('Tar Pit activated'); lands(s); res(s, 'Tar Pit ability resolved'); ch(s, tp); cntHands(s); att(s, [tp]); cast(s, 'Path to Exile', 1, ['Plains'], [[/target/i, tp, 1]]); s.show('Path cast'); stack_(s); res(s, 'Uhura trigger resolved'); cntHands(s); s.note(`runner: the Island is in ${s.zoneOf(is)}`); res(s, 'Path resolved', [[/search|land/i, (q) => (q.among ? q.among.slice(0, 1) : true), 0, true]]); zones(s, 'exile'); lands(s); blk(s); dmg(s);
  },
  'R8b-078'() {
    const s = new S('R8b-078', [{ battlefield: ['Skysovereign, Consul Flagship', 'Lab Ox', ...n(4, 'Plains')], hand: ['Reckoner Bankbuster'] }, {}, {}, { battlefield: ['Lab Ox'] }], T8);
    const sk = bf(s, 'Skysovereign, Consul Flagship'), ox = bf(s, 'Lab Ox'), bk = inz(s, 'Reckoner Bankbuster', 'hand'), dox = bf(s, 'Lab Ox', 3); cast(s, bk, 0, n(2, 'Plains')); res(s, 'Bankbuster resolved'); ch(s, bk); use(s, bk, kw('crew'), 0, [], [[/crew|tap/i, these(s, ox), 0]]); res(s, 'Bankbuster crewed'); ch(s, bk); attempt(s, 'the draw ability of the crewed Bankbuster', () => use(s, bk, says(/"draw"/), 0, n(2, 'Plains')));
    use(s, sk, kw('crew'), 0, [], [[/crew|tap/i, these(s, bk), 0]]); s.show('Skysovereign crew activated'); res(s, 'Skysovereign crewed'); ch(s, sk); ch(s, bk); s.will(/target/i, see(s, dox), 0); att(s, [[sk, 2]]); stack_(s); res(s, 'Skysovereign trigger resolved'); zones(s, 'graveyard'); blk(s); dmg(s); ch(s, bk);
  },
  'R8b-082'() {
    const s = new S('R8b-082', [{ battlefield: ['Benevolent Hydra', 'Lab Bear', 'Forest', 'Swamp', 'Plains'], hand: ['Reyhan, Last of the Abzan'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const hy = bf(s, 'Benevolent Hydra'), be = bf(s, 'Lab Bear'), rh = inz(s, 'Reyhan, Last of the Abzan', 'hand'); counters(s, hy, '+1/+1', 2); ch(s, hy); costs(s, rh); cast(s, rh, 0, ['Swamp', 'Forest', 'Plains']); lands(s); res(s, 'Reyhan resolved'); ch(s, rh); s.will(/target/i, be, 0, true); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, rh, 1]]); res(s, 'Kill resolved'); stack_(s); res(s, 'Reyhan trigger resolved', [[/Reyhan/i, true, 0]]); ch(s, be);
    use(s, hy, other, 0, []); s.show('Hydra activated'); ch(s, hy); res(s, 'Hydra ability resolved'); ch(s, be); ch(s, hy);
  },
  'R8b-086'() {
    const s = new S('R8b-086', [{ battlefield: ['Traveling Chocobo', 'Earthbender Ascension', ...n(3, 'Forest'), 'Mountain'], hand: ['Minsc & Boo, Timeless Heroes', 'Forest'], library: n(5, 'Lab Relic') }, {}, {}, {}], T8);
    const ea = bf(s, 'Earthbender Ascension'), mb = inz(s, 'Minsc & Boo, Timeless Heroes', 'hand'), fo = inz(s, 'Forest', 'hand'); counters(s, ea, 'quest', 2); cast(s, mb, 0, [...n(3, 'Forest'), 'Mountain']); res(s, 'Minsc & Boo resolved'); stack_(s); ch(s, mb); res(s, 'its trigger resolved', [[/Boo/i, true, 0]]); all(s); const bo = tk(s, 'Boo')[0]; ch(s, bo); landNow(s, fo); s.show('Forest played'); stack_(s);
    s.will(/target/i, bo, 0); res(s, 'first landfall resolved'); ch(s, ea); stack_(s); res(s, 'second landfall resolved'); ch(s, ea); stack_(s); if (s.snap.stack.items.length) res(s, 'reflexive trigger resolved'); ch(s, bo); stack_(s); if (s.snap.stack.items.length) resAll(s, 'rest resolved'); s.will(/target/i, 'p3', 0); abs(s, mb); use(s, mb, says(/"loyalty".*-2|−2/), 0, []); s.show('-2 activated'); ch(s, mb); res(s, '-2 resolved', [[/sacrifice/i, these(s, bo), 0]]); stack_(s); res(s, 'reflexive trigger resolved'); lives(s); cntHands(s); ch(s, mb); ch(s, bo);
  },
  'R8b-090'() {
    const s = new S('R8b-090', [{ battlefield: ['Arcades, the Strategist', 'Perimeter Captain', ...n(2, 'Plains')], hand: ['Crystal Barricade'] }, { battlefield: ['Lab Ox', ...n(2, 'Mountain')], hand: n(2, 'Lab Bolt') }], T8);
    const ar = bf(s, 'Arcades, the Strategist'), pc = bf(s, 'Perimeter Captain'), cb = inz(s, 'Crystal Barricade', 'hand'), ox = bf(s, 'Lab Ox', 1), [b1, b2] = s.t.players[1].zones.hand; cast(s, cb, 0, n(2, 'Plains')); res(s, 'Barricade resolved'); stack_(s); res(s, 'Arcades trigger resolved'); cntHands(s); att(s, [ar, pc]); cast(s, b1, 1, ['Mountain'], [[/target/i, ar, 1]]); res(s, 'Bolt resolved'); ch(s, ar); attempt(s, 'Lab Bolt on You', () => cast(s, b2, 1, ['Mountain'], [[/target/i, these(s, 'p0'), 1]])); blk(s); dmg(s);
    goto_(s, 9, 'main1'); att(s, [ox], 0); blk(s, [[cb, ox]]); stack_(s); if (s.snap.stack.items.length) res(s, 'Captain trigger resolved', [[/life/i, true, 0]]); lives(s); dmg(s); ch(s, cb); zones(s, 'graveyard');
  },
  'R8b-094'() {
    const s = new S('R8b-094', [{ battlefield: ['Faeburrow Elder', 'Danny Pink'], hand: ['Inspiring Call'] }, { battlefield: ['Lab Dragon'] }], T8);
    const fe = bf(s, 'Faeburrow Elder'), dp = bf(s, 'Danny Pink'), dr = bf(s, 'Lab Dragon', 1); ch(s, fe); s.will(/target/i, see(s, fe), 0); att(s, [fe, dp]); stack_(s); ch(s, fe); res(s, 'mentor resolved'); ch(s, fe); stack_(s); res(s, 'draw trigger resolved'); cntHands(s); blk(s, [[dr, fe]]); use(s, fe, mana, 0, []); float(s); ch(s, fe); cast(s, 'Inspiring Call', 0, []); s.show('Call cast'); float(s); res(s, 'Call resolved'); cntHands(s); ch(s, fe); ch(s, dp); dmg(s); ch(s, fe); ch(s, dr); ch(s, dp);
  },
  'R8b-098'() {
    const s = new S('R8b-098', [{ battlefield: ['Mari, the Killing Quill', 'Mondrak, Glory Dominus', ...n(2, 'Swamp'), 'Plains'], hand: ['Lab Kill'] }, { battlefield: ['Lab Bear', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const ma = bf(s, 'Mari, the Killing Quill'), mo = bf(s, 'Mondrak, Glory Dominus'), be = bf(s, 'Lab Bear', 1); cast(s, inz(s, 'Lab Kill', 'hand'), 0, n(2, 'Swamp'), [[/target/i, be, 0]]); res(s, 'Kill resolved'); zones(s, 'graveyard'); stack_(s); res(s, 'Mari trigger resolved'); zones(s, 'exile'); ch(s, ma); abs(s, ma); ch(s, mo); att(s, [ma]); blk(s); dmg(s); stack_(s); res(s, 'Mari damage trigger resolved', [[/hit counter|remove/i, yes, 0, true]]); zones(s, 'exile'); cntHands(s); s.note(`runner: ${treas(s).length} Treasures`);
    next(s, 'main2'); const [t1, t2] = treas(s); use(s, mo, other, 0, ['Plains'], [[/sacrifice/i, these(s, t1, t2), 0], [/life|phyrexian/i, (q) => (q.kind === 'number' ? 2 : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /4 life|life.*life|both/i.test(o))) : true), 0, true]]); s.show('Mondrak activated'); lives(s); s.note(`runner: ${treas(s).length} Treasures`); lands(s); res(s, 'Mondrak ability resolved'); ch(s, mo); cast(s, inz(s, 'Lab Kill', 'hand', 1), 1, n(2, 'Swamp'), [[/target/i, mo, 1]]); res(s, 'Kill resolved'); ch(s, mo);
  },
  'R8b-102'() {
    const s = new S('R8b-102', [{ command: ['Captain Howler, Sea Scourge'], battlefield: ['Matzalantli, the Great Door', ...n(2, 'Island')], hand: ['You Come to a River', 'Mountain'], library: ['Lab Rite', ...n(5, 'Lab Relic')] }, { battlefield: n(2, 'Lab Ox') }], T8);
    const ho = cmd(s), mz = bf(s, 'Matzalantli, the Great Door'), mt = inz(s, 'Mountain', 'hand'), [o1, o2] = perms(s, 'Lab Ox', 1); s.will(/target for Captain Howler/i, ho, 0); use(s, mz, says(/draw/i), 0, []); res(s, 'Matzalantli resolved', [[/discard/i, these(s, mt), 0]]); zone(s, 'hand'); zone(s, 'graveyard'); stack_(s); res(s, 'Howler trigger resolved'); ch(s, ho); att(s, [ho]);
    cast(s, 'You Come to a River', 0, n(2, 'Island'), [[/choose \d|mode/i, md(s, 1), 0], [/target/i, ho, 0]]); res(s, 'River resolved'); ch(s, ho); tryBlk(s, 'one Ox blocks Howler', [[o1, ho]]); tryBlk(s, 'both Oxen block Howler', [[o1, ho], [o2, ho]]); blk(s); dmg(s); people(s); stack_(s); cntHands(s); resAll(s, 'draw trigger resolved'); cntHands(s); goto_(s, 9, 'upkeep'); ch(s, ho);
  },
  'R8b-106'() {
    const s = new S('R8b-106', [{ battlefield: ['Protean Hulk', ...n(3, 'Forest')], hand: ["Garruk's Uprising"], library: [...n(2, 'Lab Relic'), 'Ulvenwald Hydra', ...n(3, 'Forest'), ...n(4, 'Lab Shrine')] }, { battlefield: ['Lab Ox'] }, {}, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    trimLib(s, 0, 10); const ph = bf(s, 'Protean Hulk'), ox = bf(s, 'Lab Ox', 1), uh = s.t.players[0].zones.library[2]; cast(s, "Garruk's Uprising", 0, n(3, 'Forest')); res(s, 'Uprising resolved'); stack_(s); res(s, 'its trigger resolved'); cntHands(s); att(s, [ph]); blk(s, [[ox, ph]]); dmg(s, [[/divide|assign|trample/i, divideBy(s, () => 3), 0]]); zones(s, 'graveyard'); next(s, 'main2'); cast(s, 'Lab Kill', 3, n(2, 'Swamp'), [[/target/i, ph, 3]]); res(s, 'Kill resolved'); stack_(s);
    res(s, 'Hulk trigger resolved', [[/search|creature/i, these(s, uh), 0, true]]); ch(s, uh); stack_(s); cntHands(s); res(s, 'Hydra trigger resolved', [[/search|land/i, grab(s, 'Forest'), 0, true]]); ch(s, uh); lands(s); stack_(s); cntHands(s);
  },
  'R8b-110'() {
    const s = new S('R8b-110', [{ battlefield: ['Watcher of the Spheres', ...n(3, 'Plains'), ...n(2, 'Island')], hand: ['Dream Trawler', 'Lab Rite'], library: n(10, 'Lab Relic') }, {}, {}, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const wa = bf(s, 'Watcher of the Spheres'), dt = inz(s, 'Dream Trawler', 'hand'), ri = inz(s, 'Lab Rite', 'hand'); costs(s, dt); cast(s, dt, 0, [...n(3, 'Plains'), ...n(2, 'Island')]); lands(s); res(s, 'Trawler resolved'); stack_(s); res(s, 'Watcher trigger resolved'); ch(s, wa); att(s, [wa]); blk(s); dmg(s); goto_(s, 12, 'draw'); s.show('draw step'); stack_(s); if (s.snap.stack.items.length) res(s, 'Trawler draw trigger resolved'); ch(s, dt); att(s, [[dt, 2]]); stack_(s); each(s, 'attack trigger', [], () => { ch(s, dt); stack_(s); });
    cast(s, 'Lab Kill', 3, n(2, 'Swamp'), [[/target/i, dt, 3]]); use(s, dt, says(/discard/i), 0, [], [[/discard/i, these(s, ri), 0]]); s.show('Rite discarded'); res(s, 'Trawler ability resolved'); ch(s, dt); res(s, 'Kill leaves the stack'); ch(s, dt); blk(s); dmg(s);
  },
  'R8b-114'() {
    const s = new S('R8b-114', [{ battlefield: ['Lab Elf', ...n(2, 'Island'), ...n(2, 'Swamp')], hand: ["Sakashima's Student", 'Lab Kill'] }, { battlefield: ['Lab Dragon', 'Lightning Greaves', ...n(2, 'Swamp')], hand: ['Lab Kill'] }, {}], T8);
    const el = bf(s, 'Lab Elf'), st = inz(s, "Sakashima's Student", 'hand'), k0 = inz(s, 'Lab Kill', 'hand'), dr = bf(s, 'Lab Dragon', 1), gr = bf(s, 'Lightning Greaves', 1); wear(s, gr, dr, 1); ch(s, dr); att(s, [[el, 2]]); blk(s); prio(s, 0); const k = list(s, st).findIndex(kw('ninjutsu')); let ok; W(s, [[/unblocked|return/i, these(s, el), 0]], () => { ok = s.use(st, k, 0, { pay: n(2, 'Island'), zone: 'hand' }); });
    s.show('ninjutsu activated'); stack_(s); zone(s, 'hand'); lands(s); res(s, 'ninjutsu resolved', [[/copy/i, these(s, dr), 0, true]]); ch(s, st); abs(s, st); combat(s); dmg(s); next(s, 'main2'); attempt(s, "Lab Kill on Opp's Lab Dragon", () => cast(s, k0, 0, n(2, 'Swamp'), [[/target/i, these(s, dr), 0]])); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, st), 1]]); res(s, 'Kill resolved'); ch(s, st); zones(s, 'graveyard');
  },
  'R8b-118'() {
    const s = new S('R8b-118', [{ battlefield: ['Toph, the First Metalbender', 'The Legend of Kyoshi // Avatar Kyoshi', 'Lab Relic', ...n(4, 'Forest')], hand: ['Earthbending Student', ...n(2, 'Lab Rite')], library: n(5, 'Lab Shrine') }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const kl = bf(s, 'The Legend of Kyoshi'), re = bf(s, 'Lab Relic'), f = perms(s, 'Forest'); counters(s, kl, 'lore', 1 - (s.t.cards[kl].counters.lore ?? 0)); const was = [...s.t.players[0].zones.hand]; begin(s, 8, 'draw'); undraw(s, was); ch(s, kl); s.will(/target for The Legend/i, see(s, re), 0, true); next(s, 'main1'); s.show('main phase begins'); ch(s, kl); stack_(s); res(s, 'chapter II resolved'); ch(s, re); cntHands(s);
    s.will(/target for Earthbending Student/i, f[3], 0, true); s.will(/target for Toph/i, see(s, re), 0, true); cast(s, 'Earthbending Student', 0, f.slice(0, 3)); res(s, 'Student resolved'); res(s, 'Student trigger resolved'); ch(s, f[3], 'Forest 4'); ch(s, re); att(s, [re, f[3]]); ch(s, f[3], 'Forest 4'); ch(s, re); blk(s); dmg(s); next(s, 'main2'); abs(s, re); use(s, re, (a) => mana(a) && /\{U\}/.test(JSON.stringify(a)), 0, []); float(s); ch(s, re);
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, re, 1]]); res(s, 'Kill resolved'); stack_(s); res(s, 'return trigger resolved'); ch(s, re); abs(s, re); next(s, 'end'); s.show('end step'); stack_(s); res(s, 'Toph trigger resolved'); ch(s, re);
  },
  'R8b-122'() {
    const s = new S('R8b-122', [{ battlefield: ['Astonishing Spider-Man', 'Cool but Rude'], hand: n(3, 'Lab Rite'), library: n(10, 'Island') }, {}], T8);
    const sm = bf(s, 'Astonishing Spider-Man'), cr = bf(s, 'Cool but Rude'); setLevel(s, cr, 2); ch(s, cr); abs(s, cr); order(s, /^Astonishing/i, /^Cool/i); att(s, [sm]); stack_(s); res(s, 'Cool but Rude resolved', [[/discard a card|choose.*discard/i, yes, 0, true]]); zone(s, 'hand'); stack_(s); res(s, 'damage trigger resolved'); lives(s); stack_(s); res(s, 'Spider-Man trigger resolved', [[/discard/i, true, 0]]); zone(s, 'hand'); zone(s, 'graveyard'); stack_(s); lives(s); each(s, 'damage trigger', [], () => lives(s)); blk(s); dmg(s); cntHands(s);
  },
  'R8b-126'() {
    const s = new S('R8b-126', [{ battlefield: ['Aurelia, the Warleader', 'Ilharg, the Raze-Boar'], hand: ['Lab Dragon', 'Lab Ox'] }, {}], T8);
    const au = bf(s, 'Aurelia, the Warleader'), il = bf(s, 'Ilharg, the Raze-Boar'), dr = inz(s, 'Lab Dragon', 'hand'), ox = inz(s, 'Lab Ox', 'hand'); order(s, /^Aurelia/i, /^Ilharg/i); att(s, [au, il]); stack_(s); res(s, 'Ilharg trigger resolved', [[/hand/i, these(s, dr), 0, true]]); ch(s, dr); combat(s); res(s, 'Aurelia trigger resolved'); ch(s, dr); combat(s); blk(s); dmg(s);
    for (let i = 0; i < 6 && s.t.turn === 8 && s.t.step !== 'beginning_of_combat' && s.t.step !== 'main2'; i++) { around(s); who(s); } tryAtt(s, 'Lab Dragon attacks', [[dr, 1]]); att(s, [au, il]); stack_(s); res(s, 'Ilharg trigger resolved', [[/hand/i, these(s, ox), 0, true]]); ch(s, ox); combat(s); stack_(s); blk(s); dmg(s); for (let i = 0; i < 6 && s.t.turn === 8 && s.t.step !== 'main2' && s.t.step !== 'beginning_of_combat'; i++) { around(s); who(s); }
    next(s, 'end'); s.show('end step'); stack_(s); each(s, 'return trigger', [], () => zone(s, 'hand')); all(s); zone(s, 'hand');
  },
  'R8b-130'() {
    const s = new S('R8b-130', [{ command: ['Galadriel, Light of Valinor'], battlefield: ['Champion of Lambholt', 'Lab Bear', ...n(4, 'Plains')], hand: ["Akroma's Will"] }, { battlefield: ['Goldspan Dragon', 'Lab Ox'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}], T8);
    const ga = cmd(s), cl = bf(s, 'Champion of Lambholt'), be = bf(s, 'Lab Bear'), gd = bf(s, 'Goldspan Dragon', 1), ox = bf(s, 'Lab Ox', 1); counters(s, cl, '+1/+1', 3); ch(s, cl); next(s, 'beginning_of_combat'); cast(s, "Akroma's Will", 0, n(4, 'Plains'), [[/choose \d|choose one|mode|both/i, md(s, 0, 1), 0, true]]); s.show("Akroma's Will cast"); topOf(s); cast(s, 'Lab Kill', 2, n(2, 'Swamp'), [[/target/i, ga, 2]]); res(s, 'Kill resolved', [[/command/i, true, 0]]); zone(s, 'command'); zone(s, 'graveyard'); res(s, "Akroma's Will resolved"); ch(s, cl); ch(s, be);
    att(s, [cl, be]); ch(s, cl); tryBlk(s, 'Lab Ox blocks Champion', [[ox, cl]]); tryBlk(s, 'Lab Ox blocks Lab Bear', [[ox, be]]); tryBlk(s, 'Goldspan Dragon blocks Champion', [[gd, cl]]); tryBlk(s, 'Goldspan Dragon blocks Lab Bear', [[gd, be]]); blk(s); dmg(s); if (s.t.step === 'combat_damage' || s.t.step === 'first_strike_damage') dmg(s); lives(s); ch(s, cl); ch(s, be);
  },
  'R8b-134'() {
    const s = new S('R8b-134', [{ battlefield: ['Ulvenwald Hydra', ...n(6, 'Forest')], hand: ['Crop Rotation'], library: n(6, 'Forest') }, { battlefield: ['Lab Dragon'] }], T8);
    const uh = bf(s, 'Ulvenwald Hydra'), f = perms(s, 'Forest'), dr = bf(s, 'Lab Dragon', 1), lf = s.t.players[0].zones.library[0]; f.slice(1).forEach((i) => tapd(s, i)); goto_(s, 9, 'main1'); ch(s, uh); lands(s); att(s, [dr], 0); blk(s, [[uh, dr]]); dmg(s); ch(s, uh); ch(s, dr); prio(s, 0); use(s, f[0], mana, 0, []); float(s); cast(s, 'Crop Rotation', 0, [], [[/sacrifice/i, these(s, f[0]), 0]]); s.show('Rotation cast'); lands(s); ch(s, uh); stack_(s); zone(s, 'graveyard'); res(s, 'Rotation resolved', [[/search|land/i, (q) => (q.among ? q.among.slice(0, 1) : true), 0, true]]); lands(s); ch(s, uh); zone(s, 'graveyard');
  },
  'R8b-138'() {
    const s = new S('R8b-138', [{ battlefield: ['Nylea, God of the Hunt', 'Ojer Axonil, Deepest Might // Temple of Power', ...n(4, 'Forest'), 'Mountain'], hand: ['Lightning Bolt'] }, { battlefield: ['Lab Ox'] }], T8);
    const ny = bf(s, 'Nylea, God of the Hunt'), oa = bf(s, 'Ojer Axonil, Deepest Might'), ox = bf(s, 'Lab Ox', 1); ch(s, ny); next(s, 'beginning_of_combat'); tryAtt(s, 'Nylea attacks', [[ny, 1]]); att(s, [oa]); blk(s, [[ox, oa]]); use(s, ny, other, 0, n(4, 'Forest'), [[/target/i, oa, 0]]); s.show('Nylea activated'); res(s, 'Nylea ability resolved'); ch(s, oa); dmg(s, [[/divide|assign|trample/i, divideBy(s, () => 3), 0]]); zones(s, 'graveyard'); next(s, 'main2'); cast(s, 'Lightning Bolt', 0, ['Mountain'], [[/target/i, 'p1', 0]]); res(s, 'Bolt resolved'); lives(s);
  },
  'R8b-142'() {
    const s = new S('R8b-142', [{ battlefield: ['Aerial Extortionist', "King T'Challa // Black Panther, Hope Enduring", 'Plains', ...n(2, 'Island')], hand: ['Spell Queller'], library: n(10, 'Lab Relic') }, { battlefield: ['Manglehorn', ...n(3, 'Forest'), ...n(2, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const ae = bf(s, 'Aerial Extortionist'), ma = bf(s, 'Manglehorn', 1), sq = inz(s, 'Spell Queller', 'hand'); s.will(/target for Aerial/i, ma, 0); att(s, [ae]); blk(s); dmg(s); stack_(s); res(s, 'Extortionist trigger resolved'); zones(s, 'exile'); offered(s, ma, 1); goto_(s, 9, 'main1'); cntHands(s); offered(s, ma, 1); costs(s, ma, 1); cast(s, ma, 1, n(3, 'Forest'), [], {}, 'exile'); s.show('Manglehorn cast'); lands(s, 1); stack_(s); res(s, 'Extortionist draw trigger resolved'); cntHands(s);
    s.will(/target for Spell Queller/i, see(s, ma), 0); cast(s, sq, 0, ['Plains', ...n(2, 'Island')]); s.show('Queller cast'); res(s, 'Queller resolved'); stack_(s); res(s, 'Queller trigger resolved'); stack_(s); zones(s, 'exile'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, sq, 1]]); stack_(s); res(s, 'Kill resolved'); cntHands(s); stack_(s); res(s, 'Queller leave trigger resolved', [[/Manglehorn|cast/i, true, 1]]); stack_(s); cntHands(s); each(s, 'then resolved', [], () => { cntHands(s); stack_(s); }); ch(s, ma); zones(s, 'exile');
  },
  'R8b-146'() {
    const s = new S('R8b-146', [{ battlefield: ['Yarus, Roar of the Old Gods', ...n(3, 'Forest')], hand: ['Printlifter Ooze'] }, { battlefield: ['Lab Ox'] }], T8);
    const ya = bf(s, 'Yarus, Roar of the Old Gods'), po = inz(s, 'Printlifter Ooze', 'hand'), ox = bf(s, 'Lab Ox', 1); cast(s, po, 0, n(3, 'Forest'), [], { faceDown: 'disguise' }); s.show('cast face down'); lands(s); topOf(s); seenBy(s, po, 1); res(s, 'the face-down spell resolved'); ch(s, po); abs(s, po); att(s, [po]); blk(s, [[ox, po]]); dmg(s); ch(s, ox); ch(s, po); seenBy(s, po, 1); zone(s, 'graveyard'); stack_(s); res(s, 'Yarus trigger resolved'); ch(s, po); ch(s, ya); combat(s); stack_(s); res(s, 'Ooze trigger resolved'); mineAll(s).filter((i) => s.name(i) === 'Ooze').forEach((i) => ch(s, i, 'token')); all(s); cntHands(s); stack_(s);
  },
  'R8b-150'() {
    const s = new S('R8b-150', [{ battlefield: ['Anointed Procession', ...n(4, 'Forest')], hand: ['Second Harvest'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const ap = bf(s, 'Anointed Procession'); s.setup({ type: 'move', seat: 0, iids: [ap], to: 'hand' }); s.note('runner: set-up: Anointed Procession is held back while the tokens of the described table are made one by one'); token(s, 'Clue', 1); const ca = plainToken(s, 'Cat Warrior', ['W'], 2, 1), cb = plainToken(s, 'Cat Warrior', ['W'], 2, 1); counters(s, ca, '+1/+1', 1); toBf(s, ap); all(s); ch(s, ca, 'Cat A'); ch(s, cb, 'Cat B');
    cast(s, 'Second Harvest', 0, n(4, 'Forest')); s.show('Harvest cast'); topOf(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, cb, 1]]); res(s, 'Kill resolved'); ch(s, cb, 'Cat B'); res(s, 'Harvest resolved'); all(s); s.note(`runner: ${mineAll(s).filter((i) => s.name(i) === 'Clue').length} Clues, ${mineAll(s).filter((i) => s.name(i) === 'Cat Warrior').length} Cat Warriors`); ch(s, ca, 'Cat A'); ch(s, cb, 'Cat B'); zone(s, 'graveyard');
  },
  'R8b-154'() {
    const s = new S('R8b-154', [{ battlefield: ['Captain Lannery Storm', 'Smaug, Wicked Worm', 'Idol of Oblivion', 'Mountain'], hand: ['Abrade'], library: n(5, 'Lab Relic') }, { battlefield: ['Lab Ox'] }], T8);
    const la = bf(s, 'Captain Lannery Storm'), sm = bf(s, 'Smaug, Wicked Worm'), io = bf(s, 'Idol of Oblivion'), ox = bf(s, 'Lab Ox', 1); attempt(s, 'Idol of Oblivion for a card', () => use(s, io, says(/draw/i), 0, [])); att(s, [la, sm]); res(s, 'Lannery trigger resolved'); all(s); order(s, /^Smaug/i, /^Captain/i); cast(s, 'Abrade', 0, ['Mountain', 'Treasure:R'], [[/choose \d|mode/i, md(s, 0), 0], [/target/i, ox, 0]]); s.show('Abrade cast'); lands(s); stack_(s); res(s, 'first trigger resolved'); ch(s, la); lives(s); cntHands(s); res(s, 'second trigger resolved'); ch(s, la); lives(s); cntHands(s); stack_(s);
    res(s, 'Abrade resolved'); zones(s, 'graveyard'); blk(s); dmg(s); next(s, 'main2'); use(s, io, says(/draw/i), 0, []); s.show('Idol activated'); res(s, 'Idol resolved'); cntHands(s);
  },
  'R8b-158'() {
    const s = new S('R8b-158', [{ command: ['Arcades, the Strategist'], battlefield: n(2, 'Plains'), hand: ['Wall of Omens', 'Flawless Maneuver'], library: n(5, 'Lab Relic') }, { battlefield: ['Lab Ox', ...n(4, 'Swamp'), ...n(2, 'Plains')], hand: ['Lab Wrath', 'Lab Exile'] }], T8);
    const ar = cmd(s), wo = inz(s, 'Wall of Omens', 'hand'), fm = inz(s, 'Flawless Maneuver', 'hand'), ox = bf(s, 'Lab Ox', 1); cast(s, wo, 0, n(2, 'Plains')); lands(s); res(s, 'Wall resolved'); stack_(s); res(s, 'first resolved'); cntHands(s); res(s, 'second resolved'); cntHands(s); goto_(s, 9, 'main1'); lands(s); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); costs(s, fm); cast(s, fm, 0, [], [], { alt: 'other' }); s.show('Maneuver cast'); lands(s); stack_(s);
    cast(s, 'Lab Exile', 1, n(2, 'Plains'), [[/target/i, ar, 1]]); res(s, 'Exile resolved', [[/command/i, true, 0]]); zone(s, 'command'); zone(s, 'exile'); res(s, 'Maneuver resolved'); ch(s, wo); res(s, 'Wrath resolved'); ch(s, wo); ch(s, ox); zones(s, 'graveyard');
  },
  'R8b-162'() {
    const s = new S('R8b-162', [{ battlefield: ['Noble Hierarch', 'Lab Dragon', ...n(2, 'Forest')], hand: ['Heroic Intervention', 'Spore Frog'] }, { battlefield: n(4, 'Swamp'), hand: n(2, 'Lab Kill') }], T8);
    const nh = bf(s, 'Noble Hierarch'), dr = bf(s, 'Lab Dragon'), sf = inz(s, 'Spore Frog', 'hand'), [k1, k2] = s.t.players[1].zones.hand; att(s, [dr]); stack_(s); cast(s, k1, 1, n(2, 'Swamp'), [[/target/i, dr, 1]]); cast(s, 'Heroic Intervention', 0, ['Noble Hierarch:G', 'Forest']); s.show('Intervention cast'); lands(s); ch(s, nh); stack_(s); res(s, 'Intervention resolved'); ch(s, dr); res(s, 'Kill leaves the stack'); ch(s, dr); res(s, 'exalted resolved'); ch(s, dr); blk(s); dmg(s);
    next(s, 'main2'); cast(s, sf, 0, ['Forest']); res(s, 'Frog resolved'); ch(s, sf); ch(s, dr); cast(s, k2, 1, n(2, 'Swamp'), [[/target/i, see(s, sf), 1]]); res(s, 'Kill resolved'); ch(s, sf); zones(s, 'graveyard');
  },
  'R8b-166'() {
    const s = new S('R8b-166', [{ battlefield: ['Forest', ...n(2, 'Plains')], hand: ['Badgermole Cub', 'Brightglass Gearhulk'], library: ['Zuran Orb', 'Spore Frog', 'Badgermole Cub', ...n(10, 'Mountain')] }, {}], { turn: 6 });
    trimLib(s, 0, 13); const fo = bf(s, 'Forest'), [zo, sf, c2] = s.t.players[0].zones.library, bg = inz(s, 'Brightglass Gearhulk', 'hand'); s.will(/target/i, fo, 0); const cu = byHand(s, 'Badgermole Cub'); resAll(s, 'before the play: the Cub made the Forest a creature'); const was = [...s.t.players[0].zones.hand]; goto_(s, 8, 'main1'); undraw(s, was); ch(s, cu); ch(s, fo); use(s, fo, mana, 0, []); float(s); ch(s, fo); costs(s, bg); cast(s, bg, 0, n(2, 'Plains')); s.show('Gearhulk cast'); float(s); lands(s); res(s, 'Gearhulk resolved');
    res(s, 'Gearhulk trigger resolved', [[/search|librar/i, these(s, zo, sf), 0, true]]); zone(s, 'hand'); cast(s, zo, 0, []); res(s, 'Orb resolved'); use(s, zo, other, 0, [], [[/sacrifice/i, these(s, fo), 0]]); s.show('Forest sacrificed'); stack_(s); lives(s); res(s, 'first resolved'); ch(s, fo); lives(s); stack_(s); res(s, 'second resolved'); lives(s); ch(s, fo); use(s, zo, other, 0, [], [[/sacrifice/i, these(s, fo), 0]]); s.show('Forest sacrificed again'); stack_(s); resAll(s, 'all resolved'); lives(s); ch(s, fo); zone(s, 'graveyard');
  },
  'R8b-170'() {
    const s = new S('R8b-170', [{ battlefield: ['Professional Face-Breaker'], hand: ['Firebender Ascension'], library: ['Abrade', ...n(5, 'Lab Relic')] }, { battlefield: ['Lab Ox'] }], { turn: 6 });
    const ab = s.t.players[0].zones.library[0], fa = byHand(s, 'Firebender Ascension'); resAll(s, 'before the play: the Ascension made its token'); counters(s, fa, 'quest', 3 - (s.t.cards[fa].counters.quest ?? 0)); const was = [...s.t.players[0].zones.hand]; goto_(s, 8, 'main1'); undraw(s, was); const so = tk(s, 'Soldier')[0], pf = bf(s, 'Professional Face-Breaker'), ox = bf(s, 'Lab Ox', 1); ch(s, fa); ch(s, so); abs(s, so); order(s, /firebending|^Soldier/i, /Ascension/i); att(s, [so, pf]); stack_(s);
    res(s, 'Ascension trigger resolved', [[/copy/i, true, 0]]); ch(s, fa); stack_(s); each(s, 'then resolved', [], () => { float(s); stack_(s); }); tryBlk(s, 'Lab Ox blocks Face-Breaker', [[ox, pf]]); blk(s); dmg(s); float(s); stack_(s); res(s, 'Face-Breaker trigger resolved'); s.note(`runner: ${treas(s).length} Treasures`); float(s); use(s, pf, other, 0, [], [[/sacrifice/i, yes, 0]]); s.show('Treasure sacrificed'); res(s, 'Face-Breaker ability resolved'); offered(s, ab); float(s);
    cast(s, ab, 0, [], [[/choose \d|mode/i, md(s, 0), 0], [/target/i, ox, 0]], {}, 'exile'); s.show('Abrade cast'); float(s); res(s, 'Abrade resolved'); ch(s, ox); zones(s, 'graveyard'); ch(s, fa); who(s);
  },
  'R8b-174'() {
    const s = new S('R8b-174', [{ battlefield: [...n(3, 'Forest'), 'Mountain'], hand: ['Cemetery Prowler', 'Champions of the Perfect', 'Lab Elf', 'Abrade'], graveyard: ['Lab Bear'], library: n(10, 'Forest') }, { battlefield: ['Lab Ox', 'Plains'], hand: ['Path to Exile'] }], { turn: 6 });
    trimLib(s, 0, 10); const be = inz(s, 'Lab Bear', 'graveyard'), cp = byHand(s, 'Cemetery Prowler'), ox = bf(s, 'Lab Ox', 1), pe = inz(s, 'Path to Exile', 'hand', 1); resAll(s, 'before the play: the Prowler exiled Lab Bear', [[/exile/i, these(s, be), 0, true]]); const was = [...s.t.players[0].zones.hand]; goto_(s, 8, 'main1'); undraw(s, was); const cf = inz(s, 'Champions of the Perfect', 'hand'), el = inz(s, 'Lab Elf', 'hand'), ab = inz(s, 'Abrade', 'hand'); costs(s, cf);
    cast(s, cf, 0, n(3, 'Forest'), [[/behold|exile|elf/i, these(s, el), 0, true]]); s.show('Champions cast'); lands(s); zone(s, 'exile'); stack_(s); res(s, 'Champions resolved'); ch(s, cf); cntHands(s); cast(s, pe, 1, ['Plains'], [[/target/i, cf, 1]]); res(s, 'Path resolved', [[/search|land/i, (q) => (q.among ? q.among.slice(0, 1) : true), 0, true]]); lands(s); stack_(s); res(s, 'Champions leave trigger resolved'); zone(s, 'hand'); zone(s, 'exile');
    att(s, [cp]); stack_(s); res(s, 'Prowler trigger resolved', [[/exile/i, these(s, pe), 0, true]]); zones(s, 'exile'); costs(s, ab); cast(s, ab, 0, ['Mountain'], [[/choose \d|mode/i, md(s, 0), 0], [/target/i, ox, 0]]); s.show('Abrade cast'); lands(s); res(s, 'Abrade resolved'); zones(s, 'graveyard'); ch(s, cp); blk(s); dmg(s);
  },
  'R8b-178'() {
    const s = new S('R8b-178', [{ battlefield: ['Captain Howler, Sea Scourge', ...n(3, 'Island')], hand: ['Seasoned Cryomancer'], library: ['Island', 'Lab Rite', ...n(10, 'Island')] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Ox'] }, {}], T8);
    const ho = bf(s, 'Captain Howler, Sea Scourge'), dr = bf(s, 'Lab Dragon', 1), [is, ri] = s.t.players[0].zones.library; s.will(/target.*Seasoned/i, see(s, dr), 0, true); s.will(/target for Captain Howler/i, ho, 0, true); cast(s, 'Seasoned Cryomancer', 0, n(3, 'Island')); res(s, 'Cryomancer resolved'); stack_(s); res(s, 'its trigger resolved', [[/discard two|discard 2/i, these(s, is, ri), 0]]); zone(s, 'graveyard'); stack_(s); res(s, 'next resolved'); ch(s, ho); ch(s, dr); res(s, 'next resolved'); ch(s, ho); ch(s, dr);
    att(s, [ho]); tryBlk(s, 'Lab Dragon blocks Howler', [[dr, ho]]); blk(s); dmg(s); stack_(s); cntHands(s); resAll(s, 'draw trigger resolved'); cntHands(s); goto_(s, 9, 'upkeep'); ch(s, dr);
  },
  'R8b-182'() {
    const s = new S('R8b-182', [{ battlefield: ['Contaminant Grafter', ...n(3, 'Forest')], hand: ["Tyvar's Stand", 'Forest'], library: n(5, 'Lab Relic') }, { battlefield: ['Lab Ox', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const cg = bf(s, 'Contaminant Grafter'), ts = inz(s, "Tyvar's Stand", 'hand'), fo = inz(s, 'Forest', 'hand'), ox = bf(s, 'Lab Ox', 1); s.setup({ type: 'poison', seat: 1, delta: 1 }); people(s); att(s, [cg]); blk(s, [[ox, cg]]); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, cg, 1]]); cast(s, ts, 0, n(3, 'Forest'), [[/target/i, cg, 0]], { x: 2 }); s.show('Stand cast'); lands(s); topOf(s); res(s, 'Stand resolved'); ch(s, cg); res(s, 'Kill leaves the stack'); ch(s, cg);
    dmg(s, [[/divide|assign|trample/i, divideBy(s, (l) => (/Ox/.test(l) ? 3 : 4)), 0]]); people(s); stack_(s); res(s, 'proliferate resolved', [[/proliferate/i, these(s, 'p1'), 0, true]]); people(s); next(s, 'end'); s.show('end step'); stack_(s); res(s, 'corrupted trigger resolved', [[/land|battlefield/i, these(s, fo), 0, true]]); lands(s); cntHands(s); ch(s, fo);
  },
  'R8b-186'() {
    const s = new S('R8b-186', [{ battlefield: ['King Darien XLVIII', "Caretaker's Talent", ...n(3, 'Plains')], hand: ['Ajani, Nacatl Pariah // Ajani, Nacatl Avenger'], library: n(5, 'Lab Relic') }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}, {}], T8);
    const ct = bf(s, "Caretaker's Talent"), aj = inz(s, 'Ajani, Nacatl Pariah', 'hand'), cats = () => mineAll(s).filter((i) => s.name(i) === 'Cat Warrior'); abs(s, ct); cast(s, aj, 0, n(2, 'Plains')); res(s, 'Ajani resolved'); stack_(s); res(s, 'Ajani trigger resolved'); const [c1] = cats(); ch(s, c1, 'first Cat'); stack_(s); res(s, 'Talent trigger resolved'); cntHands(s); s.will(/target for Caretaker/i, see(s, c1), 0); use(s, ct, other, 0, ['Plains']); s.show('level 2 paid'); stack_(s); res(s, 'level 2 resolved'); ch(s, ct); stack_(s); res(s, 'level 2 trigger resolved'); cats().forEach((i) => ch(s, i)); stack_(s); cntHands(s);
    next(s, 'beginning_of_combat'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, c1, 1]]); res(s, 'Kill resolved'); stack_(s); res(s, 'Ajani trigger resolved', [[/Ajani/i, true, 0]]); ch(s, aj); stack_(s); next(s, 'main2'); abs(s, aj); use(s, aj, loy(2), 0, []); s.show('+2 activated'); ch(s, aj); res(s, '+2 resolved'); cats().forEach((i) => ch(s, i)); ch(s, aj);
  },
  'R8b-190'() {
    const s = new S('R8b-190', [{ battlefield: ['Diversion Unit', 'Jackdaw Savior', 'Lab Relic', 'Island', ...n(3, 'Plains')], hand: ["Aang's Iceberg"], graveyard: ['Perimeter Captain'] }, { battlefield: ['Lab Ox', ...n(4, 'Swamp'), ...n(3, 'Mountain')], hand: ['Lab Wrath'] }], T8);
    const du = bf(s, 'Diversion Unit'), js = bf(s, 'Jackdaw Savior'), re = bf(s, 'Lab Relic'), pc = inz(s, 'Perimeter Captain', 'graveyard'), ib = inz(s, "Aang's Iceberg", 'hand'), lw = inz(s, 'Lab Wrath', 'hand', 1); goto_(s, 9, 'main1'); s.will(/target for Jackdaw/i, see(s, pc), 0, true); cast(s, lw, 1, n(4, 'Swamp')); use(s, du, other, 0, ['Island'], [[/target for Diversion/i, yes, 0]]); s.show('Diversion Unit activated'); stack_(s); res(s, 'Savior trigger resolved'); ch(s, pc); stack_(s);
    res(s, 'Diversion ability resolved', [[/pay/i, (q) => (q.kind === 'may' ? true : { sources: s.sources(n(3, 'Mountain'), 1) }), 1]]); lands(s, 1); stack_(s); s.will(/target for Aang/i, see(s, js), 0, true); cast(s, ib, 0, n(3, 'Plains')); lands(s); res(s, 'Iceberg resolved'); res(s, 'Iceberg trigger resolved'); zone(s, 'exile'); stack_(s); res(s, 'Wrath resolved'); zones(s, 'graveyard'); stack_(s); all(s);
    goto_(s, 10, 'main1'); costs(s, ib); abs(s, ib); lib(s, 0, 4); use(s, ib, other, 0, n(2, 'Plains'), [[/waterbend/i, these(s, re), 0]]); s.show('waterbend activated'); lands(s); ch(s, re); ch(s, ib); res(s, 'Iceberg ability resolved', [[/scry/i, keepTop, 0, true]]); ch(s, js); zone(s, 'graveyard'); stack_(s);
  },
  'R8b-194'() {
    const s = new S('R8b-194', [{ battlefield: ['Forgotten Ancient', 'Benevolent Hydra', 'Branching Evolution', 'Lab Bear'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Rite'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Rite'] }], T8);
    const an = bf(s, 'Forgotten Ancient'), hy = bf(s, 'Benevolent Hydra'), be = bf(s, 'Lab Bear'), first = [/apply|replace|which.*first|in which order/i, pick(s, /Benevolent Hydra/), 0, true]; counters(s, hy, '+1/+1', 1); next(s, 'end'); s.note('runner: the end of Your turn; the play begins'); goto_(s, 9, 'main1'); cast(s, 'Lab Rite', 1, n(2, 'Swamp')); stack_(s); res(s, 'Ancient trigger resolved', [first, [/Forgotten Ancient/i, true, 0]]); ch(s, an); stack_(s); res(s, 'Rite resolved');
    goto_(s, 10, 'main1'); cast(s, 'Lab Rite', 2, n(2, 'Swamp')); stack_(s); res(s, 'Ancient trigger resolved', [first, [/Forgotten Ancient/i, true, 0]]); ch(s, an); res(s, 'Rite resolved'); let at = null; goto_(s, 11, 'upkeep'); s.show('upkeep'); stack_(s); res(s, 'upkeep trigger resolved', [first, [/divide|distribut|move|how many/i, (q) => { if (q.kind === 'divide') return q.parts.map((p) => (/Hydra/.test(p.label) ? 3 : /Bear/.test(p.label) ? 2 : 0)); if (q.kind === 'number') return at === hy ? 3 : 2; if (q.kind === 'may') return true; if (at === be) return []; at = at ? be : hy; return these(s, at)(q); }, 0, true]]); [an, hy, be].forEach((i) => ch(s, i));
  },
  'R8b-198'() {
    const s = new S('R8b-198', [{ battlefield: ['Lab Dragon', 'Yarus, Roar of the Old Gods', ...n(5, 'Mountain'), ...n(3, 'Forest')], hand: ["Chandra's Ignition", 'Fully Grown'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Protean Hulk'] }], T8);
    const dr = bf(s, 'Lab Dragon'), ya = bf(s, 'Yarus, Roar of the Old Gods'), ox = bf(s, 'Lab Ox', 1), ph = bf(s, 'Protean Hulk', 2); cast(s, "Chandra's Ignition", 0, n(5, 'Mountain'), [[/target/i, see(s, dr), 0]]); cast(s, 'Fully Grown', 0, n(3, 'Forest'), [[/target/i, dr, 0]]); res(s, 'Fully Grown resolved'); ch(s, dr); res(s, 'Ignition resolved'); lives(s); [dr, ya, ox, ph].forEach((i) => ch(s, i)); zones(s, 'graveyard'); stack_(s); resAll(s, 'Hulk trigger resolved', [[/search|creature/i, (q) => (q.kind === 'may' ? true : []), 2, true]]); stack_(s); goto_(s, 9, 'upkeep'); ch(s, dr);
  },
  'R8b-202'() {
    const s = new S('R8b-202', [{ battlefield: [...n(4, 'Mountain'), 'Bigger on the Inside'], hand: ['Volcanic Torrent'], library: ['Forest', 'Tireless Tracker', 'Cityscape Leveler', 'Elven Raft-Steerer', ...n(10, 'Island')] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Dragon'] }], T8);
    trimLib(s, 0, 14); const [ma, mb, mc, md_] = perms(s, 'Mountain'), bi = bf(s, 'Bigger on the Inside'), vt = inz(s, 'Volcanic Torrent', 'hand'), ox = bf(s, 'Lab Ox', 1), dr = bf(s, 'Lab Dragon', 2), [, tt, , er] = s.t.players[0].zones.library; wear(s, bi, ma); abs(s, ma); use(s, ma, other, 0, [], [[/target/i, see(s, 'p0'), 0]]); s.show('Mountain A activated'); stack_(s); float(s); res(s, 'that ability resolved', [[/mana|colou?r/i, pick(s, /\{R\}|red|^R$/i), 0, true]]); float(s); costs(s, vt);
    cast(s, vt, 0, [mb, mc, md_]); s.show('Torrent cast'); float(s); lands(s); stack_(s); lib(s, 0, 5); res(s, 'first cascade resolved', [[/cascade|cast/i, (q) => (q.among ? these(s, tt)(q) : true), 0, true]]); stack_(s); zone(s, 'exile'); res(s, 'Tracker resolved'); stack_(s); res(s, 'second cascade resolved', [[/cascade|cast/i, (q) => (q.among ? these(s, er)(q) : true), 0, true]]); stack_(s); zone(s, 'exile'); res(s, 'Raft-Steerer resolved'); stack_(s);
    res(s, 'Torrent resolved'); ch(s, ox); ch(s, dr); ch(s, tt); ch(s, er); lib(s, 0, 20); zones(s, 'graveyard');
  },
  'R8b-206'() {
    const s = new S('R8b-206', [{ battlefield: ['Furnace of Rath', ...n(4, 'Mountain')], hand: ['Elektra, Femme Fatale'] }, { battlefield: ['Lab Dragon'] }], T8);
    const el = inz(s, 'Elektra, Femme Fatale', 'hand'), dr = bf(s, 'Lab Dragon', 1); cast(s, el, 0, n(4, 'Mountain')); res(s, 'Elektra resolved'); stack_(s); topOf(s); s.will(/target/i, see(s, dr), 0); res(s, 'Elektra trigger resolved', [[/Elektra.*(deal|damage)/i, true, 0]]); lives(s); stack_(s); topOf(s); prio(s, 1); who(s); res(s, 'reflexive trigger resolved'); ch(s, dr); zones(s, 'graveyard'); lives(s);
  },
  'R8b-210'() {
    const s = new S('R8b-210', [{ battlefield: ['Elven Raft-Steerer'], hand: ['Island'] }, { battlefield: n(3, 'Mountain'), hand: ['Captain Lannery Storm'] }], T8);
    const er = bf(s, 'Elven Raft-Steerer'), is = inz(s, 'Island', 'hand'), la = inz(s, 'Captain Lannery Storm', 'hand', 1); att(s, [er]); blk(s); dmg(s); next(s, 'main2'); ch(s, er); attempt(s, 'Island, with the tap mode for the landfall trigger', () => { let ok; W(s, [[/choose|mode/i, md(s, 0), 0]], () => { ok = landNow(s, is); }); return ok; }); W(s, [[/choose \d|choose one|mode/i, md(s, 1), 0], [/target/i, see(s, er), 0]], () => landNow(s, is)); s.show('Island played'); stack_(s); topOf(s); res(s, 'landfall resolved'); ch(s, er);
    goto_(s, 9, 'main1'); cast(s, la, 1, n(3, 'Mountain')); res(s, 'Lannery resolved'); att(s, [la], 0); stack_(s); res(s, 'Lannery trigger resolved'); blk(s, [[er, la]]); dmg(s); lives(s); ch(s, er); ch(s, la); zones(s, 'graveyard'); all(s, 1);
  },
  'R8b-214'() {
    const s = new S('R8b-214', [{ battlefield: ['Yedora, Grave Gardener', 'Spore Frog', 'Tireless Tracker', ...n(2, 'Forest')], library: n(5, 'Lab Relic') }, { battlefield: ['Lab Dragon', 'Lab Ox'] }], T8);
    const sf = bf(s, 'Spore Frog'), tt = bf(s, 'Tireless Tracker'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); goto_(s, 9, 'main1'); att(s, [dr, ox], 0); blk(s, [[tt, ox]]); use(s, sf, other, 0, []); s.show('Frog sacrificed'); stack_(s); res(s, 'Yedora trigger resolved', [[/Yedora/i, true, 0]]); ch(s, sf); stack_(s); each(s, 'then resolved', [], () => stack_(s)); all(s); dmg(s); ch(s, tt); ch(s, ox); ch(s, dr); next(s, 'main2'); const cl = mineAll(s).filter((i) => s.name(i) === 'Clue'); s.note(`runner: ${cl.length} Clues`); abs(s, sf);
    attempt(s, 'the face-down Forest for {G}', () => use(s, sf, mana, 0, [])); attempt(s, 'a sacrifice ability of the face-down Forest', () => use(s, sf, other, 0, [])); if (cl[0]) use(s, cl[0], other, 0, perms(s, 'Forest').slice(0, 2)); s.show('Clue sacrificed'); stack_(s); res(s, 'top resolved'); ch(s, tt); cntHands(s); resAll(s, 'all resolved'); ch(s, tt); cntHands(s);
  },
  'R8b-218'() {
    const s = new S('R8b-218', [{ battlefield: ['Cemetery Prowler', 'Lab Bear', 'Lab Ox', 'Lab Elf', 'Lab Dragon', ...n(3, 'Forest')], hand: ['Growing Rites of Itlimoc // Itlimoc, Cradle of the Sun'], library: ['Protean Hulk', 'Forest', 'Lab Rite', 'Mountain', ...n(10, 'Lab Rite')] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'], graveyard: ['Lab Shrine'] }], T8);
    trimLib(s, 0, 14); const cp = bf(s, 'Cemetery Prowler'), be = bf(s, 'Lab Bear'), gr = inz(s, 'Growing Rites of Itlimoc', 'hand'), sh = inz(s, 'Lab Shrine', 'graveyard', 1), ph = s.t.players[0].zones.library[0]; att(s, [cp]); stack_(s); res(s, 'Prowler trigger resolved', [[/exile/i, these(s, sh), 0, true]]); zones(s, 'exile'); blk(s); dmg(s); next(s, 'main2'); costs(s, gr); cast(s, gr, 0, n(2, 'Forest')); lands(s); res(s, 'Rites resolved'); res(s, 'Rites trigger resolved', [[/top|look|reveal|creature/i, these(s, ph), 0], [/order|bottom/i, (q) => (q.kind === 'order_library' ? { top: [], away: q.cards } : q.cards ?? q.among ?? true), 0, true]]);
    zone(s, 'hand'); lib(s, 0, 20); next(s, 'end'); s.show('end step'); stack_(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, be, 1]]); res(s, 'Kill resolved'); res(s, 'Rites end trigger resolved'); ch(s, gr); abs(s, gr); goto_(s, 10, 'main1'); costs(s, ph); use(s, gr, (a) => mana(a) && /"count|each/.test(JSON.stringify(a.effects)), 0, []); float(s); ch(s, gr); cast(s, ph, 0, n(3, 'Forest')); s.show('Hulk cast'); float(s); lands(s); res(s, 'Hulk resolved'); ch(s, ph);
  },
});
