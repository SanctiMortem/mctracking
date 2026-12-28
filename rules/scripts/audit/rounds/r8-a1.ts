// @ts-nocheck
/** Audit round 8, chunk a1: transcripts of the described plays. `npx tsx <this file> R8a-001 …` plays some, without ids all. */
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
const see = (s, answer) => (q) => { s.note(`runner: offered: ${(q.among ?? []).map((i) => s.label(i)).join(', ') || (q.options ?? []).join(' | ')}`); return Array.isArray(answer) ? answer : [answer]; };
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
/** The first card offered (or yes) whatever is asked, saying what was offered. */
const yesAll = (s) => (q) => { if (q.among) s.note(`runner: offered: ${q.among.map((i) => s.label(i)).join(', ')}`); return q.kind === 'number' ? q.max ?? 1 : q.kind === 'choose_modes' ? q.options.slice(0, 1).map((_, i) => String(i)) : yes(q); };
/** These modes, by their words. */
const modesOf = (s, ...res_) => (q) => { s.note(`runner: modes offered: ${(q.options ?? []).map((o, i) => `${o}${q.unavailable?.[i] ? ` (off: ${q.unavailable[i]})` : ''}`).join(' | ')}`); const ks = res_.map((r) => q.options.findIndex((o) => r.test(o))).filter((k) => k >= 0); return q.kind === 'choose_modes' ? ks.map(String) : ks[0] ?? 0; };
/** For each target asked for, the first of these that is offered and not taken yet. */
const aim = (s, ...ids) => { const left = [...ids]; return (q) => { if (!q.among) return q.kind === 'may' ? true : 0; s.note(`runner: offered: ${q.among.map((i) => s.label(i)).join(', ')} (${q.min}-${q.max})`); const got = left.filter((i) => q.among.includes(i)).slice(0, Math.max(1, q.max)); for (const g of got) left.splice(left.indexOf(g), 1); if (!got.length) s.note('runner: none of the targets of the play is offered'); return got; }; };
/** The stack, bottom first. */
const stack_ = (s) => s.note(`stack (bottom first): ${s.snap?.stack.items.map((i) => `${i.source.name} [${nm(s, i.controller)}]${i.kind === 'spell' ? '' : `: ${i.text}`}`).join(' || ') || 'empty'}`);
play({
  'R8a-001'() {
    const s = new S('R8a-001', [{ battlefield: ['The Endstone', 'Icetill Explorer', 'Llanowar Elves'], hand: ['Flare of Cultivation'], graveyard: ['Mountain'], library: ['Lab Ox', ...n(10, 'Forest')] }, {}], T8);
    trimLib(s, 0, 11); lives(s); const fl = inz(s, 'Flare of Cultivation', 'hand'), el = bf(s, 'Llanowar Elves'), mt = inz(s, 'Mountain', 'graveyard'); costs(s, fl);
    cast(s, fl, 0, [], [[/sacrifice/i, these(s, el), 0]], { alt: 'other' }); s.show('Flare cast'); res(s, 'Endstone trigger resolved'); zone(s, 'hand'); res(s, 'Flare resolved', [[/search|find|basic/i, (q) => (q.among ? q.among.slice(0, q.max) : true), 0], [/battlefield|hand/i, (q) => (q.among ? q.among.slice(0, 1) : 0), 0]]); lands(s); zone(s, 'hand'); lib(s);
    res(s, 'landfall resolved'); zones(s, 'graveyard'); lib(s); landNow(s, inz(s, 'Forest', 'hand')); s.show('Forest played'); resAll(s, 'both triggers resolved'); zone(s, 'hand'); lib(s);
    landNow(s, mt); s.show('Mountain played from the graveyard'); resAll(s, 'both triggers resolved'); zone(s, 'hand'); zone(s, 'graveyard'); lib(s);
    const f3 = inz(s, 'Forest', 'hand'); attempt(s, 'a third land this turn', () => landNow(s, f3)); next(s, 'end'); s.show('end step'); res(s, 'end step trigger resolved'); lives(s); zone(s, 'hand'); zone(s, 'graveyard'); lib(s); lands(s);
  },
  'R8a-005'() {
    const s = new S('R8a-005', [{ battlefield: n(3, 'Island'), graveyard: ['Echo of Eons', 'Lab Ox', 'Lab Bear', 'Lab Relic'], hand: ['Lab Shrine', 'Lab Rite'], library: n(10, 'Forest') }, { battlefield: n(2, 'Mountain'), hand: ['Lightning Bolt', 'Lab Ox', 'Lab Bear', 'Lab Elf'], graveyard: ['Lab Relic', 'Lab Shrine'], library: n(20, 'Forest') }], T8);
    trimLib(s, 0, 10); trimLib(s, 1, 20); cntHands(s); const ec = inz(s, 'Echo of Eons', 'graveyard'); costs(s, ec, 0, { alt: 'flashback' }); cast(s, ec, 0, n(3, 'Island'), [], { alt: 'flashback' }, 'graveyard'); s.show('Echo cast'); lands(s); s.note(`runner: mana value of the spell on the stack: ${JSON.stringify(s.snap.stack.items.at(-1)?.source).slice(0, 300)}`);
    cast(s, 'Lightning Bolt', 1, ['Mountain'], [[/target/i, ['p0'], 1]]); res(s, 'Bolt resolved'); lives(s); zones(s, 'graveyard'); res(s, 'Echo resolved'); cntHands(s); zones(s, 'hand'); zones(s, 'graveyard'); zones(s, 'exile'); s.note(`runner: Lightning Bolt is now in Opp's ${['hand', 'library', 'graveyard'].find((z) => inz(s, 'Lightning Bolt', z, 1))}`);
    prio(s, 0); offered(s, ec); costs(s, ec, 0, { alt: 'flashback' }); attempt(s, 'Echo again (cost taken as paid by hand)', () => cast(s, ec, 0, 'self', [], { alt: 'flashback' })); attempt(s, 'Echo again for its mana cost (taken as paid by hand)', () => cast(s, ec, 0, 'self'));
  },
  'R8a-009'() {
    const s = new S('R8a-009', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Myth Unbound', ...n(2, 'Swamp'), ...n(2, 'Forest')], hand: ['Deadly Rollick'] }, { battlefield: ['Lab Dragon', ...n(2, 'Plains')], hand: ['Lab Exile'] }], T8);
    const sk = cmd(s, 0, { '+1/+1': 3 }), dr = bf(s, 'Lab Dragon', 1), ro = inz(s, 'Deadly Rollick', 'hand'); s.setup({ type: 'commander_casts', seat: 0, defId: s.t.cards[sk].defId, delta: 2 - (Object.values(s.t.players[0].commanderCasts ?? {})[0] ?? 0) }); s.note(`runner: casts from the command zone on record: ${JSON.stringify(s.t.players[0].commanderCasts)}`); ch(s, sk);
    cast(s, 'Lab Exile', 1, n(2, 'Plains'), [[/target/i, sk, 1]]); prio(s, 0); costs(s, ro); cast(s, ro, 0, [], [[/target/i, dr, 0]], { alt: 'other' }); s.show('Rollick cast'); lands(s); res(s, 'Rollick resolved'); zones(s, 'exile');
    res(s, 'Lab Exile resolved', [[/command zone/i, true, 0]]); zones(s, 'exile'); zone(s, 'command'); s.note(`counters on it now: ${JSON.stringify(s.t.cards[sk].counters)}`); res(s, 'Myth Unbound trigger resolved'); zone(s, 'hand'); costs(s, sk); cast(s, sk, 0, [...n(2, 'Swamp'), ...n(2, 'Forest')], [], {}, 'command'); s.show('Skullbriar cast'); lands(s); float(s); res(s, 'Skullbriar resolved'); ch(s, sk);
  },
  'R8a-013'() {
    const s = new S('R8a-013', [{ battlefield: [...n(2, 'Mountain'), 'Swamp'], hand: ['Ragavan, Nimble Pilferer'], graveyard: ['Nether Traitor'] }, { battlefield: ['Lab Ox', ...n(2, 'Swamp')], hand: ['Lab Kill'], library: ['Lightning Bolt'] }], T8);
    const rg = inz(s, 'Ragavan, Nimble Pilferer', 'hand'), ox = bf(s, 'Lab Ox', 1), nt = inz(s, 'Nether Traitor', 'graveyard'), lb = s.t.players[1].zones.library[0]; tapd(s, ox); costs(s, rg); cast(s, rg, 0, n(2, 'Mountain'), [], { alt: 'dash' }); lands(s); res(s, 'Ragavan resolved'); ch(s, rg);
    att(s, [rg]); blk(s); dmg(s); res(s, 'Ragavan trigger resolved'); zones(s, 'exile'); offered(s, lb); costs(s, lb); cast(s, lb, 0, ['Treasure:R'], [[/target/i, ox, 0]]); s.show('Bolt cast'); who(s); res(s, 'Bolt resolved'); zones(s, 'graveyard'); who(s);
    next(s, 'main2'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, rg, 1]]); res(s, 'Kill resolved'); s.show('Nether Traitor trigger?'); res(s, 'Nether Traitor trigger resolved', [[/pay/i, payWith(s, 1, ['Swamp']), 0, true]]); lands(s); ch(s, nt); next(s, 'end'); s.show('end step'); if (s.snap.stack.items.length) resAll(s); zone(s, 'hand'); zone(s, 'graveyard');
  },
  'R8a-017'() {
    const s = new S('R8a-017', [{ battlefield: ['Tannuk, Steadfast Second', 'Charred Foyer // Warped Space', ...n(3, 'Mountain')], hand: ['Skitterbeam Battalion'] }, {}], T8);
    const rm = bf(s, 'Charred Foyer'), sb = inz(s, 'Skitterbeam Battalion', 'hand'); s.setup({ type: 'choose', seat: 0, iid: rm, key: 'door1', value: '1' }); ch(s, rm); costs(s, sb); cast(s, sb, 0, n(3, 'Mountain'), [], { alt: 'warp' }); s.show('Battalion cast'); lands(s); res(s, 'Battalion resolved'); ch(s, sb); resAll(s, 'its trigger resolved'); many(s, 'Skitterbeam Battalion');
    next(s, 'end'); s.show('end step'); resAll(s, 'end step trigger resolved'); zone(s, 'exile'); many(s, 'Skitterbeam Battalion'); offered(s, sb); attempt(s, 'the Battalion from exile in the same end step', () => cast(s, sb, 0, 'self', [], {}, 'exile'));
    goto_(s, 10, 'upkeep'); s.show('your upkeep'); zone(s, 'exile'); goto_(s, 10, 'main1'); zone(s, 'exile'); offered(s, sb); costs(s, sb); cast(s, sb, 0, [], [], { alt: 'other' }, 'exile'); s.show('Battalion cast from exile'); lands(s); res(s, 'Battalion resolved'); resAll(s, 'its trigger resolved'); many(s, 'Skitterbeam Battalion');
  },
  'R8a-021'() {
    const s = new S('R8a-021', [{ command: ['Kitt Kanto, Mayhem Diva'], battlefield: ['Augur of Autumn', ...n(4, 'Plains')], hand: ['Hour of Reckoning'], library: ['Forest', 'Elvish Mystic', 'Lab Ox'] }, { battlefield: ['Lab Ox', 'Lab Dragon'] }], T8);
    const ki = cmd(s), au = bf(s, 'Augur of Autumn'), ci = plainToken(s, 'Citizen', ['G', 'W'], 1, 1), [fo, em, ox] = s.t.players[0].zones.library, ho = inz(s, 'Hour of Reckoning', 'hand'); all(s); landNow(s, fo, 'plays Forest from the top of the library'); s.show('Forest played'); lib(s); offered(s, em); costs(s, em);
    cast(s, em, 0, ['Forest'], [], {}, 'library'); lands(s); res(s, 'Mystic resolved'); ch(s, em); costs(s, ho); cast(s, ho, 0, n(4, 'Plains'), [[/convoke/i, these(s, ci, ki, em), 0]]); s.show('Hour cast'); lands(s); all(s); float(s);
    res(s, 'Hour resolved', [[/command zone/i, true, 0]]); all(s); all(s, 1); zones(s, 'graveyard'); zone(s, 'command'); lib(s, 0, 3); seenBy(s, ox, 0); offered(s, ox); attempt(s, 'Lab Ox from the top of the library (cost taken as paid by hand)', () => cast(s, ox, 0, 'self', [], {}, 'library'));
  },
  'R8a-025'() {
    const s = new S('R8a-025', [{ command: ['Galadriel, Light of Valinor'], battlefield: ['Gala Greeters', ...n(2, 'Forest'), ...n(2, 'Island')], hand: ['Rally the Galadhrim'], library: n(20, 'Forest') }, {}], T8);
    trimLib(s, 0, 20); const ga = cmd(s), gg = bf(s, 'Gala Greeters'), ra = inz(s, 'Rally the Galadhrim', 'hand'); costs(s, ra); cast(s, ra, 0, [...n(2, 'Forest'), ...n(2, 'Island')], [[/conspire/i, these(s, ga, gg), 0], [/target/i, gg, 0]]); s.show('Rally cast'); lands(s); all(s);
    res(s, 'conspire trigger resolved', [[/target|copy/i, (q) => (q.kind === 'may' ? false : q.kind === 'choose_objects' ? [] : 0), 0, true]]); s.show('the copy'); const seeModes = (re) => (q) => { s.note(`runner: modes offered: ${(q.options ?? []).map((o, i) => `${o}${q.unavailable?.[i] ? ` (off: ${q.unavailable[i]})` : ''}`).join(' | ')}`); return mode(re)(q); };
    res(s, 'the copy resolved', [[/Galadriel/i, seeModes(/each creature/i), 0], [/Gala Greeters/i, seeModes(/\+1\/\+1/), 0]]); many(s, 'Gala Greeters'); res(s, 'first trigger resolved', [[/Galadriel/i, seeModes(/each creature/i), 0], [/Gala Greeters/i, seeModes(/\+1\/\+1/), 0]]); res(s, 'second trigger resolved', [[/Galadriel/i, seeModes(/each creature/i), 0], [/Gala Greeters/i, seeModes(/\+1\/\+1/), 0]]); many(s, 'Gala Greeters'); ch(s, ga);
    const a = ons(s, 'Gala Greeters').find((i) => i !== gg); let k = 0; res(s, 'the original Rally resolved', [[/Galadriel/i, seeModes(/scry/i), 0], [/Gala Greeters/i, (q) => { k++; s.note(`runner: Greeters question ${k}`); return seeModes(k === 1 ? /Treasure/i : /\+1\/\+1/)(q); }, 0, true]]); many(s, 'Gala Greeters'); s.show('three triggers'); each(s, 'resolved', [[/scry/i, keepTop, 0, true]], () => { many(s, 'Gala Greeters'); }); ch(s, ga); treas(s).forEach((i) => ch(s, i)); zone(s, 'hand'); lives(s); s.note(`runner: the token of the copy is ${a}`);
  },
  'R8a-029'() {
    const s = new S('R8a-029', [{ battlefield: ['Surrak and Goreclaw', ...n(4, 'Forest')], hand: ['Questing Beast'] }, { battlefield: ['Lab Dragon', 'Lab Bear', 'Elspeth, Storm Slayer'] }], T8);
    const qb = inz(s, 'Questing Beast', 'hand'), dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 1), el = bf(s, 'Elspeth, Storm Slayer', 1); counters(s, el, 'loyalty', 5 - (s.t.cards[el].counters.loyalty ?? 0), 1); ch(s, el); cast(s, qb, 0, n(4, 'Forest')); res(s, 'Beast resolved'); res(s, 'Surrak trigger resolved'); ch(s, qb);
    att(s, [qb]); ch(s, qb); tryBlk(s, 'Lab Bear blocks the Beast', [[be, qb]]); blk(s, [[dr, qb]]); dmg(s, [[/assign|damage|trample/i, divideBy(s, (l) => (/Dragon/.test(l) ? 1 : 4)), 0], [/target/i, el, 0]]); zones(s, 'graveyard'); if (s.snap.stack.items.length) res(s, 'Beast trigger resolved', [[/target/i, el, 0]]); ch(s, el); lives(s);
  },
  'R8a-033'() {
    const s = new S('R8a-033', [{ battlefield: ['Archpriest of Shadows', ...n(8, 'Forest')], hand: ['Kogla, the Titan Ape'] }, { battlefield: ['Seedguide Ash', 'Mountain'], hand: ['Lightning Bolt'], library: ['Forest', "Jetmir's Garden", 'Sheltered Thicket', ...n(8, 'Lab Relic')] }], T8);
    trimLib(s, 1, 11); const ar = bf(s, 'Archpriest of Shadows'), ko = inz(s, 'Kogla, the Titan Ape', 'hand'), as = bf(s, 'Seedguide Ash', 1), three = s.t.players[1].zones.library.slice(0, 3); cast(s, ko, 0, n(6, 'Forest')); res(s, 'Kogla resolved', [[/target/i, see(s, as), 0]]); s.show('fight trigger on the stack');
    use(s, ko, other, 0, n(2, 'Forest'), [[/target/i, see(s, ar), 0]]); s.show('ability activated'); lands(s); res(s, 'ability resolved'); ch(s, ko); zone(s, 'hand'); res(s, 'fight trigger resolved'); ch(s, ko); zones(s, 'graveyard'); s.show('Ash trigger');
    res(s, 'Ash trigger resolved', [[/search|Forest/i, these(s, ...three), 1, true]]); lands(s, 1); three.forEach((i) => ch(s, i)); cast(s, 'Lightning Bolt', 1, ['Mountain'], [[/target/i, ko, 1]]); res(s, 'Bolt resolved'); ch(s, ko); goto_(s, 9, 'upkeep'); ch(s, ko);
  },
  'R8a-037'() {
    const s = new S('R8a-037', [{ battlefield: ['Ilharg, the Raze-Boar', 'It That Betrays'], hand: ['Galactus, Devourer of Worlds'] }, { battlefield: ['Lab Ox', 'Lab Relic', 'Forest'] }], T8);
    token(s, 'Treasure', 1, 1); const il = bf(s, 'Ilharg, the Raze-Boar'), it = bf(s, 'It That Betrays'), ga = inz(s, 'Galactus, Devourer of Worlds', 'hand'), ox = bf(s, 'Lab Ox', 1), re = bf(s, 'Lab Relic', 1), tr = treas(s, 1)[0];
    order(s, /Ilharg/i, /annihilator|Betrays/i); att(s, [il, it]); stack_(s); res(s, 'annihilator resolved', [[/sacrifice/i, these(s, ox, tr), 1]]); zones(s, 'graveyard'); stack_(s); res(s, 'It That Betrays trigger resolved'); ch(s, ox); res(s, 'Ilharg trigger resolved', [[/battlefield|creature|put/i, these(s, ga), 0, true], [/target/i, re, 0]]); ch(s, ga); combat(s);
    if (s.snap.stack.items.length) res(s, 'Galactus trigger resolved', [[/target/i, re, 0]]); zones(s, 'exile'); blk(s); dmg(s); next(s, 'end'); s.show('end step'); resAll(s, 'end step triggers resolved'); zone(s, 'hand'); ch(s, ox); ch(s, il);
  },
  'R8a-041'() {
    const s = new S('R8a-041', [{ battlefield: ['Warstorm Surge', ...n(5, 'Island'), ...n(5, 'Mountain'), 'Forest'], hand: ['Etherium-Horn Sorcerer', 'Forceful Denial'], library: ['Island', 'Elvish Mystic', 'Ohran Frostfang', 'Llanowar Visionary', 'Lab Ox', 'Lab Relic', 'Lab Shrine'] }, { battlefield: n(2, 'Island'), hand: ['Counterspell'] }], T8);
    const eh = inz(s, 'Etherium-Horn Sorcerer', 'hand'), fd = inz(s, 'Forceful Denial', 'hand'); costs(s, eh); costs(s, fd); cast(s, eh, 0, ['Island', ...n(5, 'Mountain')]); s.show('Sorcerer cast'); lands(s); res(s, 'cascade resolved', [[/cast/i, yes, 0]]); lib(s); s.show('Mystic on the stack'); res(s, 'Mystic resolved', [[/target/i, 'p1', 0]]); res(s, 'Surge trigger resolved', [[/target/i, 'p1', 0]]); lives(s);
    cast(s, 'Counterspell', 1, n(2, 'Island'), [[/target/i, 'Etherium-Horn Sorcerer', 1]]); cast(s, fd, 0, [...n(4, 'Island'), 'Forest'], [[/target/i, 'Counterspell', 0]]); s.show('Denial cast'); lands(s); res(s, 'its cascade resolved', [[/cast/i, yes, 0]]); lib(s); order(s, /Surge/i, /Visionary/i); res(s, 'Visionary resolved', [[/target/i, 'p1', 0]]); s.show('its triggers');
    res(s, 'top trigger resolved', [[/target/i, 'p1', 0]]); res(s, 'next trigger resolved', [[/target/i, 'p1', 0]]); zone(s, 'hand'); lives(s); s.show('stack now'); res(s, 'Denial resolved'); zones(s, 'graveyard'); res(s, 'Sorcerer resolved', [[/target/i, 'p1', 0]]); ch(s, eh); res(s, 'Surge trigger resolved', [[/target/i, 'p1', 0]]); lives(s); lib(s);
  },
  'R8a-045'() {
    const s = new S('R8a-045', [{ command: ['Arcades, the Strategist'], battlefield: ['Sram, Senior Edificer', ...n(11, 'Plains')], hand: ["Smuggler's Copter"], graveyard: ['From Father to Son'], library: ['Lab Relic', 'Lab Shrine', 'Peacewalker Colossus'] }, {}], T8);
    const sr = bf(s, 'Sram, Senior Edificer'), co = inz(s, "Smuggler's Copter", 'hand'), ff = inz(s, 'From Father to Son', 'graveyard'), pc = s.t.players[0].zones.library[2]; s.note('runner: the commander in the command zone is Arcades, the Strategist (the play names none)'); cast(s, co, 0, n(2, 'Plains')); s.show('Copter cast'); res(s, 'Sram trigger resolved'); zone(s, 'hand'); res(s, 'Copter resolved'); ch(s, co);
    costs(s, ff, 0, { alt: 'flashback' }); cast(s, ff, 0, n(7, 'Plains'), [], { alt: 'flashback' }, 'graveyard'); s.show('From Father to Son cast'); lands(s); res(s, 'it resolved', [[/search|Vehicle/i, these(s, pc), 0]]); ch(s, pc); s.show('any trigger?'); zone(s, 'hand'); zone(s, 'exile'); cntHands(s);
    attempt(s, 'crew the Colossus with Sram alone', () => use(s, pc, kw('crew'), 0, [], [[/crew|tap/i, these(s, sr), 0]])); use(s, pc, (a) => other(a) && a.keyword !== 'crew', 0, n(2, 'Plains'), [[/target/i, see(s, co), 0]]); s.show('Colossus ability activated'); lands(s); res(s, 'it resolved'); ch(s, co);
    use(s, pc, kw('crew'), 0, [], [[/crew|tap/i, these(s, sr, co), 0]]); s.show('crewed'); ch(s, sr); ch(s, co); res(s, 'crew resolved'); ch(s, pc); next(s, 'beginning_of_combat'); tryAtt(s, 'Peacewalker Colossus attacks', [[pc, 1]]);
  },
  'R8a-049'() {
    const s = new S('R8a-049', [{ battlefield: ['Mahadi, Emporium Master', 'Elspeth, Storm Slayer', ...n(2, 'Swamp'), 'Plains'], hand: ['Lab Kill', 'Swords to Plowshares'] }, { battlefield: ['Lab Ox', ...n(2, 'Swamp')], hand: ['Lab Kill'] }, { battlefield: ['Lab Dragon', 'Mountain'], hand: ['Lightning Bolt'] }], T8);
    const el = bf(s, 'Elspeth, Storm Slayer'), ox = bf(s, 'Lab Ox', 1), dr = bf(s, 'Lab Dragon', 2); counters(s, el, 'loyalty', 5 - (s.t.cards[el].counters.loyalty ?? 0)); ch(s, el); use(s, el, loy(1), 0, []); res(s, '+1 resolved'); ch(s, el); many(s, 'Soldier'); const [s1, s2] = ons(s, 'Soldier');
    cast(s, 'Lab Kill', 0, n(2, 'Swamp'), [[/target/i, ox, 0]]); res(s, 'Kill resolved'); cast(s, 'Swords to Plowshares', 0, ['Plains'], [[/target/i, dr, 0]]); res(s, 'Swords resolved'); lives(s); zones(s, 'exile'); cast(s, 'Lightning Bolt', 2, ['Mountain'], [[/target/i, s1, 2]]); res(s, 'Bolt resolved'); many(s, 'Soldier');
    next(s, 'end'); s.show('end step'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, s2, 1]]); res(s, "Opp's Kill resolved"); many(s, 'Soldier'); res(s, 'Mahadi trigger resolved'); s.note(`runner: You control ${treas(s).length} Treasures`);
  },
  'R8a-053'() {
    const s = new S('R8a-053', [{ battlefield: n(2, 'Island'), hand: ['Volatile Stormdrake'] }, { battlefield: ['Enduring Curiosity'] }], T8);
    const sd = inz(s, 'Volatile Stormdrake', 'hand'), ec = bf(s, 'Enduring Curiosity', 1); ch(s, ec); cast(s, sd, 0, n(2, 'Island')); res(s, 'Stormdrake resolved', [[/target/i, see(s, ec), 0]]); s.show('its trigger'); res(s, 'its trigger resolved', [[/pay|energy/i, false, 0, true]]); people(s); ch(s, sd); ch(s, ec); zones(s, 'graveyard'); stack_(s);
    res(s, 'Curiosity trigger resolved'); ch(s, ec); people(s); goto_(s, 9, 'main1'); cntHands(s); att(s, [sd], 0); ch(s, sd); blk(s); dmg(s); s.show('trigger?'); resAll(s, 'triggers resolved'); cntHands(s); lives(s);
  },
  'R8a-057'() {
    const s = new S('R8a-057', [{ command: ['Yedora, Grave Gardener'], battlefield: ['Tireless Tracker', 'Lab Elf'], hand: ['Forest'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    cmd(s); const tt = bf(s, 'Tireless Tracker'), elf = bf(s, 'Lab Elf'), fo = inz(s, 'Forest', 'hand'), clues = () => s.note(`runner: You control ${ons(s, 'Clue').length} Clue(s)`); landNow(s, fo); res(s, 'landfall resolved'); clues(); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, elf, 1]]); res(s, 'Kill resolved'); s.show('Yedora trigger');
    res(s, 'Yedora trigger resolved', [[/return/i, yes, 0]]); ch(s, elf); abs(s, elf); seenBy(s, elf, 1); res(s, 'landfall resolved'); clues(); const cl = ons(s, 'Clue')[0]; abs(s, cl); lands(s); use(s, cl, other, 0); s.show('Clue activated'); lands(s); ch(s, elf); float(s); clues(); stack_(s);
    res(s, 'top of the stack resolved'); ch(s, tt); cntHands(s); resAll(s, 'all resolved'); ch(s, tt); cntHands(s); zone(s, 'hand'); clues();
  },
  'R8a-061'() {
    const s = new S('R8a-061', [{ battlefield: ['Silent Hallcreeper', 'Graviton, Fundamental Force', ...n(2, 'Swamp')], hand: ['Lab Rite'] }, { battlefield: ['Lab Ox'] }], T8);
    begin(s, 8, 'main1'); const sh = bf(s, 'Silent Hallcreeper'), gr = bf(s, 'Graviton, Fundamental Force'), ox = bf(s, 'Lab Ox', 1), modes = (re) => (q) => { s.note(`runner: offered: ${(q.options ?? []).map((o, i) => `${o}${q.unavailable?.[i] ? ` (off: ${q.unavailable[i]})` : ''}`).join(' | ') || (q.among ?? []).map((i) => s.label(i)).join(', ')}`); return mode(re)(q); };
    cntHands(s); ch(s, sh); att(s, [sh]); blk(s); dmg(s, [[/Hallcreeper/i, modes(/draw/i), 0]]); res(s, 'Hallcreeper trigger resolved', [[/target/i, ox, 0], [/Graviton/i, modes(/tap/i), 0], [/Hallcreeper/i, modes(/draw/i), 0]]); cntHands(s); s.show('Graviton trigger'); res(s, 'Graviton trigger resolved', [[/target/i, ox, 0], [/Graviton/i, modes(/tap/i), 0]]); ch(s, ox);
    goto_(s, 10, 'main1'); cntHands(s); ch(s, ox); att(s, [sh]); blk(s); dmg(s, [[/target/i, see(s, gr), 0], [/Hallcreeper/i, modes(/copy/i), 0]]); s.show('its trigger'); res(s, 'Hallcreeper trigger resolved', [[/legend|keep/i, see(s, sh), 0], [/target/i, gr, 0], [/Hallcreeper/i, modes(/copy/i), 0]]); ch(s, sh); ch(s, gr); zone(s, 'graveyard'); stack_(s);
    next(s, 'main2'); cast(s, 'Lab Rite', 0, n(2, 'Swamp')); res(s, 'Rite resolved', [[/target/i, ox, 0], [/Graviton|Hallcreeper/i, modes(/flying/i), 0]]); stack_(s); res(s, 'Graviton trigger resolved', [[/target/i, ox, 0], [/Graviton|Hallcreeper/i, modes(/flying/i), 0]]); ch(s, ox); stack_(s); cntHands(s);
  },
  'R8a-065'() {
    const s = new S('R8a-065', [{ battlefield: ['Chocobo Racetrack', 'Horizon Explorer', 'Lab Ox', ...n(2, 'Forest')], hand: ['Mosswort Bridge'], library: ['Lab Dragon', 'Lab Relic', 'Lab Shrine', 'Lab Rite'] }, {}], T8);
    const he = bf(s, 'Horizon Explorer'), mb = inz(s, 'Mosswort Bridge', 'hand'), dr = s.t.players[0].zones.library[0], birds = () => { for (const i of mineAll(s).filter((x) => /Bird/.test(s.name(x)))) ch(s, i); }; firstUp(s, /hideaway|Mosswort/i, /Racetrack/i);
    W(s, [[/replac|which.*first|apply|enters/i, (q) => { s.note(`runner: offered: ${(q.options ?? q.items?.map((i) => i.label) ?? []).join(' | ')}`); if (q.kind === 'order_items') return [...q.items].sort((a, b) => Number(/Horizon/.test(a.label)) - Number(/Horizon/.test(b.label))).map((i) => i.id); return q.options ? Math.max(0, q.options.findIndex((o) => /Mosswort|itself|own/i.test(o))) : true; }, 0, true]], () => landNow(s, mb)); s.show('Bridge played'); ch(s, mb); stack_(s);
    res(s, 'top trigger resolved', [[/hideaway/i, 'Lab Dragon', 0]]); zone(s, 'exile'); seenBy(s, dr, 1); res(s, 'next trigger resolved', [[/hideaway/i, 'Lab Dragon', 0]]); birds(); att(s, [he]); res(s, 'Explorer trigger resolved'); all(s); blk(s); dmg(s); next(s, 'main2'); const la = mineAll(s).find((i) => /Lander/.test(s.name(i)));
    if (la) { abs(s, la); use(s, la, other, 0, n(2, 'Forest')); } s.show('Lander activated'); lands(s); res(s, 'Lander resolved', [[/search|find/i, 'Forest', 0]]); lands(s); stack_(s); each(s, 'landfall resolved'); birds(); all(s); ch(s, he);
    use(s, mb, says(/hideaway|play_exiled|"play|cast/i), 0, src(s, 'Forest').slice(0, 1)); s.show('Bridge activated'); lands(s); res(s, 'Bridge ability resolved', [[/play|cast/i, yes, 0]]); s.show('after it'); stack_(s); res(s, 'Dragon resolved'); ch(s, dr); lands(s);
  },
  'R8a-069'() {
    const s = new S('R8a-069', [{ battlefield: ['Toph, Hardheaded Teacher', ...n(2, 'Forest'), ...n(5, 'Mountain')], exile: ['Greater Gargadon'], hand: ['Omarthis, Ghostfire Initiate', 'Lightning Bolt'], library: n(20, 'Forest') }, {}, {}], T8);
    trimLib(s, 0, 20); const [fa, fb] = perms(s, 'Forest'), gg = inz(s, 'Greater Gargadon', 'exile'), om = inz(s, 'Omarthis, Ghostfire Initiate', 'hand'), sac = (a) => other(a) && a.keyword !== 'suspend' && /sacrifice/.test(JSON.stringify(a.costs)); counters(s, gg, 'time', 2); s.note('runner: Greater Gargadon lies in exile with two time counters by set-up; it was not suspended by the engine'); s.note(`runner: Forest A is ${fa}, Forest B is ${fb}`);
    costs(s, om, 0, { x: 3 }); cast(s, om, 0, [fa, fb, ...n(4, 'Mountain')], [[/target/i, see(s, fa), 0]], { x: 3 }); s.show('Omarthis cast'); lands(s); res(s, 'Toph trigger resolved', [[/target/i, fa, 0]]); ch(s, fa); stack_(s); res(s, 'Omarthis resolved'); ch(s, om); stack_(s);
    use(s, gg, sac, 0, [], [[/sacrifice/i, see(s, fa), 0]], { zone: 'exile' }); s.show('Forest A sacrificed'); stack_(s); each(s, 'resolved', [], () => { ch(s, fa); zone(s, 'exile'); }); lands(s); ch(s, fa);
    cast(s, 'Lightning Bolt', 0, ['Mountain'], [[/target for Lightning Bolt/i, 'p2', 0], [/target/i, see(s, fb), 0]]); s.show('Bolt cast'); stack_(s); res(s, 'Toph trigger resolved', [[/target/i, fb, 0], [/Omarthis/i, yes, 0]]); ch(s, fb); stack_(s); res(s, 'Omarthis trigger resolved', [[/Omarthis/i, yes, 0]]); ch(s, om); res(s, 'Bolt resolved'); lives(s);
    use(s, gg, sac, 0, [], [[/sacrifice/i, see(s, om), 0]], { zone: 'exile' }); s.show('Omarthis sacrificed'); stack_(s); s.note('runner: what is on top resolves first'); let k = 0; for (; k < 8 && s.snap?.stack.items.length && !s.snap?.stuck && !s.crashed; k++) { res(s, `resolved (${k + 1})`, [[/cast/i, yes, 0], [/target/i, see(s, fb), 0]]); stack_(s); zone(s, 'exile'); s.note(`cards in library: ${s.t.players[0].zones.library.length}`); }
    all(s); downs(s); ch(s, gg); ch(s, fb); lib(s);
  },
  'R8a-073'() {
    const s = new S('R8a-073', [{ command: ['Raph & Mikey, Troublemakers'], battlefield: [...n(2, 'Mountain'), ...n(2, 'Forest')], hand: ['Absorbing Man and Titania', 'Sheltered Thicket'], library: ['Lab Rite', 'Mountain', 'Lab Dragon'] }, { battlefield: ['Lab Ox'] }], T8);
    const rm = cmd(s), am = inz(s, 'Absorbing Man and Titania', 'hand'), st = inz(s, 'Sheltered Thicket', 'hand'), ox = bf(s, 'Lab Ox', 1), dr = s.t.players[0].zones.library[2]; landNow(s, st); s.show('Thicket played'); lands(s); stack_(s); costs(s, am); attempt(s, 'Absorbing Man and Titania with the four basic lands and the tapped Thicket', () => cast(s, am, 0, [...n(2, 'Mountain'), ...n(2, 'Forest'), `${st}:G`]));
    goto_(s, 10, 'main1'); zone(s, 'hand'); lands(s); lib(s); cast(s, am, 0, [...n(2, 'Mountain'), ...n(2, 'Forest'), `${st}:G`]); s.show('it is cast'); lands(s); float(s); res(s, 'it resolved'); if (s.snap.stack.items.length) { stack_(s); resAll(s, 'its trigger resolved'); } ch(s, am);
    att(s, [rm]); res(s, 'attack trigger resolved'); ch(s, dr); lib(s); combat(s); blk(s, [[ox, rm]]); dmg(s, [[/assign|divide|trample/i, divideBy(s, (l) => (/Ox/.test(l) ? 3 : 4)), 0]]); zones(s, 'graveyard'); ch(s, rm); lives(s);
  },
  'R8a-077'() {
    const s = new S('R8a-077', [{ battlefield: ['Skithiryx, the Blight Dragon', 'Hellkite Charger', "Jetmir's Garden", ...n(6, 'Mountain'), ...n(2, 'Swamp')] }, {}, {}, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const sk = bf(s, 'Skithiryx, the Blight Dragon'), hc = bf(s, 'Hellkite Charger'); att(s, [sk, hc]); res(s, 'Charger trigger resolved', [[/pay/i, payWith(s, 1, ["Jetmir's Garden:R", ...n(6, 'Mountain')]), 0]]); lands(s); ch(s, sk); ch(s, hc); combat(s); who(s);
    cast(s, 'Lab Kill', 3, n(2, 'Swamp'), [[/target/i, sk, 3]]); use(s, sk, says(/regenerate/i), 0, n(2, 'Swamp')); s.show('regeneration activated'); res(s, 'regeneration resolved'); res(s, 'Kill resolved'); ch(s, sk); combat(s); blk(s); dmg(s); people(s); goto_(s, 8, 'beginning_of_combat'); s.show('additional combat'); ch(s, sk); ch(s, hc);
    tryAtt(s, 'both attack', [[sk, 1], [hc, 1]]); att(s, [hc]); res(s, 'Charger trigger resolved', [[/pay/i, false, 0]]); ch(s, hc); blk(s); dmg(s); people(s); next(s, 'main2');
  },
  'R8a-081'() {
    const s = new S('R8a-081', [{ battlefield: ['Vengeful Ancestor', ...n(2, 'Mountain'), ...n(2, 'Plains')], hand: ['Take the Bait'] }, { battlefield: ['Lab Ox', 'Lab Dragon'] }], T8);
    fromEnd(s, 9, 1, 'main1'); const va = bf(s, 'Vengeful Ancestor'), ox = bf(s, 'Lab Ox', 1), dr = bf(s, 'Lab Dragon', 1), tb = inz(s, 'Take the Bait', 'hand'); att(s, [ox, dr], 0); stack_(s); costs(s, tb); cast(s, tb, 0, [...n(2, 'Mountain'), ...n(2, 'Plains')]); s.show('Take the Bait cast'); lands(s); res(s, 'it resolved'); ch(s, ox); ch(s, dr); combat(s); blk(s); dmg(s);
    goto_(s, 9, 'beginning_of_combat'); s.show('additional combat'); tryNone(s); tryAtt(s, 'only the Dragon attacks', [[dr, 0]]); att(s, [ox, dr], 0); s.show('triggers'); stack_(s); each(s, 'Ancestor trigger resolved', [], () => lives(s)); blk(s, [[va, ox]]); dmg(s); zones(s, 'graveyard'); ch(s, va); ch(s, dr); lives(s);
  },
  'R8a-085'() {
    const s = new S('R8a-085', [{ command: ['Arcades, the Strategist'], battlefield: n(4, 'Island'), hand: ['Corrupted Shapeshifter'] }, { battlefield: n(2, 'Island'), hand: ['Lab Bounce'] }], T8);
    cmd(s); const cs = inz(s, 'Corrupted Shapeshifter', 'hand'), pick_ = (re) => (q) => { s.note(`runner: offered: ${(q.options ?? []).join(' | ')}`); return mode(re)(q); }; costs(s, cs); cast(s, cs, 0, n(4, 'Island')); s.show('Shapeshifter cast'); res(s, 'it resolved', [[/Shapeshifter/i, pick_(/0\/12/), 0]]); ch(s, cs); stack_(s); if (s.snap.stack.items.length) res(s, 'Arcades trigger resolved'); cntHands(s);
    goto_(s, 10, 'main1'); cntHands(s); ch(s, cs); att(s, [cs]); blk(s); dmg(s); next(s, 'main2'); cast(s, 'Lab Bounce', 1, n(2, 'Island'), [[/target/i, cs, 1]]); res(s, 'Bounce resolved'); zone(s, 'hand'); cast(s, cs, 0, n(4, 'Island')); res(s, 'it resolved again', [[/Shapeshifter/i, pick_(/3\/3/), 0]]); ch(s, cs); stack_(s); resAll(s); cntHands(s);
  },
  'R8a-089'() {
    const s = new S('R8a-089', [{ command: ['Tannuk, Steadfast Second'], battlefield: ['Valakut, the Molten Pinnacle', ...n(5, 'Mountain')], hand: ['Heraldic Banner', 'Mountain', 'Skitterbeam Battalion'] }, { battlefield: ['Lab Ox'] }], T8);
    const ta = cmd(s), hb = inz(s, 'Heraldic Banner', 'hand'), mt = inz(s, 'Mountain', 'hand'), sb = inz(s, 'Skitterbeam Battalion', 'hand'), ox = bf(s, 'Lab Ox', 1); cast(s, hb, 0, ['Valakut, the Molten Pinnacle', ...n(2, 'Mountain')]); lands(s); res(s, 'Banner resolved', [[/colou?r/i, /red/i, 0]]); ch(s, hb); ch(s, ta); W(s, [[/target/i, see(s, ox), 0]], () => landNow(s, mt)); s.show('Mountain played'); stack_(s); res(s, 'Valakut trigger resolved', [[/damage/i, yes, 0]]); zones(s, 'graveyard');
    costs(s, sb); cast(s, sb, 0, ['Heraldic Banner:R', ...n(4, 'Mountain')], [], { alt: 'prototype' }); s.show('Battalion cast'); lands(s); ch(s, hb); float(s); res(s, 'Battalion resolved'); ch(s, sb); res(s, 'its trigger resolved'); many(s, 'Skitterbeam Battalion'); att(s, [ta, ...ons(s, 'Skitterbeam Battalion')]); if (s.snap.stack.items.length) resAll(s); blk(s); dmg(s);
  },
  'R8a-093'() {
    const s = new S('R8a-093', [{ command: ['Skullbriar, the Walking Grave'], battlefield: n(5, 'Forest'), hand: ['Benevolent Hydra', 'Snakeskin Veil'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}], T8);
    const sk = cmd(s), bh = inz(s, 'Benevolent Hydra', 'hand'); ch(s, sk); costs(s, bh, 0, { x: 2 }); cast(s, bh, 0, n(4, 'Forest'), [], { x: 2 }); lands(s); res(s, 'Hydra resolved'); ch(s, bh); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, sk, 1]]); cast(s, 'Snakeskin Veil', 0, ['Forest'], [[/target/i, sk, 0]]); s.show('Veil cast'); res(s, 'Veil resolved'); ch(s, sk); res(s, 'Kill resolves or not'); ch(s, sk); zones(s, 'graveyard');
    abs(s, bh); attempt(s, "the Hydra's tap ability", () => use(s, bh, other, 0, [], [[/target/i, sk, 0]])); att(s, [sk], 2); ch(s, sk); blk(s); dmg(s); s.show('trigger'); res(s, 'Skullbriar trigger resolved'); ch(s, sk);
  },
  'R8a-097'() {
    const s = new S('R8a-097', [{ command: ['Ingris Stingerquill'], battlefield: ['Mutavault', 'Skullclamp', ...n(3, 'Mountain')] }, {}], T8);
    cmd(s); const mu = bf(s, 'Mutavault'), sc = bf(s, 'Skullclamp'); abs(s, mu); use(s, mu, other, 0, ['Mountain']); res(s, 'animation resolved'); ch(s, mu); use(s, sc, kw('equip'), 0, ['Mountain'], [[/target|equip/i, see(s, mu), 0]]); res(s, 'equip resolved'); ch(s, mu); ch(s, sc); att(s, [mu]); stack_(s); res(s, 'Ingris trigger resolved', [[/target/i, 'p1', 0]]); lives(s);
    use(s, mu, other, 0, ['Mountain']); res(s, 'second animation resolved'); ch(s, mu); lands(s); blk(s); dmg(s); next(s, 'end'); ch(s, mu); cntHands(s); goto_(s, 9, 'upkeep'); ch(s, mu); ch(s, sc); cntHands(s); s.show("Opp's upkeep");
  },
  'R8a-101'() {
    const s = new S('R8a-101', [{ command: ['Esika, God of the Tree // The Prismatic Bridge'], battlefield: [...n(2, 'Mountain'), ...n(2, 'Plains'), 'Forest'], hand: ['Djeru and Hazoret', 'Lab Rite'], library: ['Forest', 'Ephara, God of the Polis', 'Lab Ox', 'Plains', 'Lab Relic', 'Lab Shrine'] }, {}], T8);
    const es = cmd(s), dh = inz(s, 'Djeru and Hazoret', 'hand'), ep = s.t.players[0].zones.library[1]; ch(s, es); costs(s, dh); cast(s, dh, 0, [...n(2, 'Mountain'), ...n(2, 'Plains'), 'Forest']); lands(s); res(s, 'it resolved'); ch(s, dh); cntHands(s); att(s, [dh]); ch(s, dh); res(s, 'attack trigger resolved', [[/exile|legendary|look/i, grab(s, 'Ephara, God of the Polis'), 0]]); zone(s, 'exile'); lib(s); offered(s, ep);
    attempt(s, 'Ephara right now, in the declare attackers step', () => cast(s, ep, 0, [], [], { alt: 'other' }, 'exile')); blk(s); dmg(s); next(s, 'main2'); costs(s, ep); offered(s, ep); const c = altCosts(view(s), s.behaviourOf, 0, ep)[0]; cast(s, ep, 0, [], [], c ? { alt: c.alt } : { free: true }, 'exile'); s.show('Ephara cast'); lands(s); res(s, 'Ephara resolved'); ch(s, ep); abs(s, ep); abs(s, dh);
    use(s, dh, mana, 0, [], [], { color: 'G' }); ch(s, dh); float(s);
  },
  'R8a-105'() {
    const s = new S('R8a-105', [{ battlefield: ['Elderfang Venom', 'Lab Elf', 'Lab Bear', ...n(2, 'Swamp'), ...n(2, 'Forest')], hand: ['Crippling Fear'] }, { battlefield: ['Kogla, the Titan Ape', 'Lab Ox', ...n(4, 'Island')], hand: ['Enduring Curiosity'] }], T8);
    const elf = bf(s, 'Lab Elf'), ko = bf(s, 'Kogla, the Titan Ape', 1), ec = inz(s, 'Enduring Curiosity', 'hand', 1); cast(s, 'Crippling Fear', 0, [...n(2, 'Swamp'), ...n(2, 'Forest')]); s.show('Fear cast'); res(s, 'Fear resolved', [[/type/i, (q) => { s.note(`runner: ${q.options ? `${q.options.length} types offered` : `asked as ${q.kind}`}`); return mode(/^Elf$/)(q); }, 0]]); ch(s, elf); ch(s, ko); zones(s, 'graveyard'); stack_(s);
    cast(s, ec, 1, n(4, 'Island')); res(s, 'Curiosity resolved'); ch(s, ec); att(s, [elf]); ch(s, elf); blk(s, [[ko, elf]]); dmg(s); zones(s, 'graveyard'); s.show('Venom trigger'); stack_(s); resAll(s, 'trigger resolved'); lives(s); ch(s, ec);
  },
  'R8a-109'() {
    const s = new S('R8a-109', [{ command: ['Averna, the Chaos Bloom'], battlefield: ["Garruk's Uprising", ...n(2, 'Forest'), ...n(2, 'Island'), 'Mountain'], hand: ['Double Major'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }], T8);
    const av = inz(s, 'Averna, the Chaos Bloom', 'command'); costs(s, av); cast(s, av, 0, ['Forest', 'Island', 'Mountain'], [], {}, 'command'); costs(s, inz(s, 'Double Major', 'hand')); cast(s, 'Double Major', 0, ['Forest', 'Island'], [[/target/i, 'Averna, the Chaos Bloom', 0]]); s.show('Double Major cast'); lands(s); res(s, 'Double Major resolved'); s.show('the copy'); stack_(s); cntHands(s);
    res(s, 'the copy resolved'); const tk = on(s, 'Averna, the Chaos Bloom'); ch(s, tk); stack_(s); cast(s, 'Lightning Bolt', 1, ['Mountain'], [[/target/i, tk, 1]]); res(s, 'Bolt resolved'); many(s, 'Averna, the Chaos Bloom'); stack_(s); cntHands(s); res(s, 'Uprising trigger resolved'); cntHands(s); res(s, 'Averna resolved'); ch(s, av); stack_(s); res(s, 'Uprising trigger resolved'); cntHands(s); zone(s, 'hand'); s.show('end');
  },
  'R8a-113'() {
    const s = new S('R8a-113', [{ battlefield: n(3, 'Forest'), hand: ['Song of the Dryads'] }, { battlefield: ['Questing Beast'] }, { battlefield: n(2, 'Forest'), hand: ['Collective Resistance', 'Lab Kill'] }], T8);
    const qb = bf(s, 'Questing Beast', 1), so = inz(s, 'Song of the Dryads', 'hand'); counters(s, qb, '+1/+1', 1, 1); ch(s, qb); cast(s, so, 0, n(3, 'Forest'), [[/target/i, see(s, qb), 0]]); res(s, 'Song resolved'); ch(s, so); ch(s, qb); abs(s, qb);
    s.note('runner: Lab Kill is put in the hand of Cara only for the check of its target'); attempt(s, 'Lab Kill on Questing Beast by Cara (cost taken as paid by hand)', () => cast(s, 'Lab Kill', 2, 'self', [[/target/i, see(s, qb), 2]])); goto_(s, 9, 'main1'); ch(s, qb); use(s, qb, mana, 1, []); ch(s, qb); float(s);
    cast(s, 'Collective Resistance', 2, n(2, 'Forest'), [[/target/i, see(s, so), 2], [/Collective|mode/i, modesOf(s, /enchantment/i), 2, true]]); s.show('Resistance cast'); lands(s, 2); res(s, 'Resistance resolved'); zones(s, 'graveyard'); ch(s, qb); abs(s, qb); next(s, 'beginning_of_combat'); tryAtt(s, 'Questing Beast attacks You', [[qb, 0]]);
  },
  'R8a-117'() {
    const s = new S('R8a-117', [{ command: ['Averna, the Chaos Bloom'], battlefield: [...n(5, 'Forest'), 'Mountain'], hand: ['Natural Reclamation', 'Llanowar Elves'], library: ['Island', 'Violent Outburst', 'Cultivate', 'Elvish Mystic', 'Lab Relic', 'Lab Shrine'] }, { battlefield: ['Lab Relic'] }, {}], T8);
    const av = cmd(s), nr = inz(s, 'Natural Reclamation', 'hand'), re = bf(s, 'Lab Relic', 1), isl = s.t.players[0].zones.library[0], el = inz(s, 'Llanowar Elves', 'hand'); costs(s, nr); cast(s, nr, 0, [...n(4, 'Forest'), 'Mountain'], [[/target/i, re, 0]]); s.show('Reclamation cast'); lands(s); res(s, 'first cascade resolved', [[/./, yesAll(s), 0, true]]); ch(s, isl); stack_(s); lib(s);
    res(s, 'second cascade resolved', [[/./, yesAll(s), 0, true]]); stack_(s); lib(s); res(s, 'Mystic resolved'); stack_(s); res(s, 'Outburst resolved'); all(s); ch(s, re); res(s, 'Reclamation resolved'); ch(s, re); cast(s, el, 0, ['Forest']); res(s, 'Elves resolved'); all(s); lands(s); att(s, [av], 2); blk(s); dmg(s);
  },
  'R8a-121'() {
    const s = new S('R8a-121', [{ command: ['Voja, Jaws of the Conclave'], battlefield: ['Lab Elf', 'Lab Elf', 'Augur of Autumn', 'Beastmaster Ascension', ...n(5, 'Forest')], hand: ['Return of the Wildspeaker'], library: n(20, 'Forest') }, { battlefield: ['Lab Ox'] }], T8);
    trimLib(s, 0, 20); const vo = cmd(s), ba = bf(s, 'Beastmaster Ascension'), [e1, e2] = perms(s, 'Lab Elf'), ox = bf(s, 'Lab Ox', 1), rw = inz(s, 'Return of the Wildspeaker', 'hand'); counters(s, ba, 'quest', 4); ch(s, vo); att(s, [vo, e1, e2]); stack_(s); each(s, 'attack trigger resolved', [[/quest|counter|Ascension/i, true, 0, true]], () => { ch(s, ba); ch(s, vo); }); all(s); cntHands(s);
    blk(s, [[ox, vo]]); cast(s, rw, 0, n(5, 'Forest'), [[/Wildspeaker/i, modesOf(s, /\+3\/\+3/), 0, true]]); lands(s); res(s, 'Return resolved', [[/Wildspeaker/i, modesOf(s, /\+3\/\+3/), 0]]); all(s); dmg(s, [[/divide|assign/i, divideBy(s, (l) => (/Ox/.test(l) ? 3 : 12)), 0]]); zones(s, 'graveyard'); all(s); lives(s);
  },
  'R8a-125'() {
    const s = new S('R8a-125', [{ command: ['Captain Howler, Sea Scourge'], battlefield: ['Cool but Rude', ...n(3, 'Mountain')], hand: ['Gamble', 'Mountain'], library: [...n(6, 'Mountain'), ...n(4, 'Lab Rite')] }, {}], T8);
    trimLib(s, 0, 10); const ho = cmd(s), cr = bf(s, 'Cool but Rude'); ch(s, cr); abs(s, cr); use(s, cr, says(/level/i), 0, n(2, 'Mountain')); s.show('level 2 activated'); res(s, 'level 2 resolved'); ch(s, cr); cast(s, 'Gamble', 0, ['Mountain']); res(s, 'Gamble resolved', [[/search/i, 'Mountain', 0], [/target/i, see(s, ho), 0]]); zone(s, 'hand'); zone(s, 'graveyard'); stack_(s);
    each(s, 'trigger resolved', [[/target/i, see(s, ho), 0]], () => { ch(s, ho); lives(s); }); cntHands(s); W(s, [[/target/i, see(s, ho), 0]], () => att(s, [ho])); stack_(s); res(s, 'attack trigger resolved', [[/target/i, see(s, ho), 0], [/discard/i, (q) => (q.among ? [q.among.find((i) => s.name(i) === 'Mountain')] : true), 0, true]]); zone(s, 'hand'); zone(s, 'graveyard'); stack_(s); cntHands(s);
    each(s, 'trigger resolved', [], () => { ch(s, ho); lives(s); }); blk(s); dmg(s); stack_(s); each(s, 'draw trigger resolved', [], () => cntHands(s)); zone(s, 'hand'); lives(s);
  },
  'R8a-129'() {
    const s = new S('R8a-129', [{ command: ['Kambal, Profiteering Mayor'], battlefield: n(2, 'Swamp'), hand: ['Hunted Horror'] }, {}], T8);
    cmd(s); const hh = inz(s, 'Hunted Horror', 'hand'); cast(s, hh, 0, n(2, 'Swamp')); res(s, 'Horror resolved', [[/target/i, 'p1', 0]]); res(s, 'Horror trigger resolved', [[/target/i, 'p1', 0]]); all(s, 1); stack_(s); res(s, "Kambal's first trigger resolved"); all(s); stack_(s); res(s, "Kambal's second trigger resolved"); lives(s); stack_(s);
    goto_(s, 10, 'main1'); att(s, [hh]); const ce = mineAll(s, 1).find((i) => /Centaur/.test(s.name(i))); blk(s, [[ce, hh]]); dmg(s, [[/divide|assign/i, divideBy(s, (l) => (/Centaur/.test(l) ? 3 : 4)), 0]]); ch(s, ce); ch(s, hh); all(s, 1); lives(s);
  },
  'R8a-133'() {
    const s = new S('R8a-133', [{ battlefield: ['Guardian Project', 'Lab Ox', ...n(5, 'Swamp')], hand: ['Archpriest of Shadows'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}, {}], T8);
    const ap = inz(s, 'Archpriest of Shadows', 'hand'), ox = bf(s, 'Lab Ox'); order(s, /backup|counter/i, /Guardian/i); costs(s, ap); cast(s, ap, 0, n(5, 'Swamp')); res(s, 'Archpriest resolved', [[/target/i, see(s, ox), 0]]); s.show('two triggers'); stack_(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, ap, 1]]); res(s, 'Kill resolved'); zones(s, 'graveyard'); stack_(s); cntHands(s);
    res(s, 'Guardian Project trigger resolved'); cntHands(s); res(s, 'backup resolved'); ch(s, ox); abs(s, ox); att(s, [ox], 2); blk(s); dmg(s, [[/target/i, see(s, ap), 0]]); stack_(s); res(s, 'Lab Ox trigger resolved', [[/target/i, see(s, ap), 0]]); ch(s, ap); stack_(s); each(s, 'trigger resolved', [], () => { cntHands(s); ch(s, ap); }); lives(s); ch(s, ox);
  },
  'R8a-137'() {
    const s = new S('R8a-137', [{ battlefield: ['Wargling', 'Lab Bear', 'Kessig Wolf Run', 'Mountain', ...n(3, 'Forest')] }, { battlefield: n(2, 'Lab Elf') }], T8);
    const wa = bf(s, 'Wargling'), be = bf(s, 'Lab Bear'), kw_ = bf(s, 'Kessig Wolf Run'), [e1, e2] = perms(s, 'Lab Elf', 1); next(s, 'beginning_of_combat'); abs(s, kw_); use(s, kw_, other, 0, ['Mountain', ...n(3, 'Forest')], [[/target/i, see(s, wa), 0]], { x: 2 }); s.show('Wolf Run activated'); lands(s); float(s); res(s, 'Wolf Run resolved'); ch(s, wa);
    att(s, [wa, be]); stack_(s); res(s, 'Wargling trigger resolved'); ch(s, wa); ch(s, be); blk(s, [[e1, wa], [e2, be]]); dmg(s, [[/divide|assign/i, divideBy(s, (l) => (/Elf/.test(l) ? 1 : -1)), 0, true]].map(([r, , k, a]) => [r, (q) => { const f = q.parts?.map((p) => (/Elf/.test(p.label) ? 1 : q.total - 1)); s.note(`runner: divides ${q.total} as ${f?.join('/')}`); return f ?? 0; }, k, a])); zones(s, 'graveyard'); ch(s, wa); ch(s, be); lives(s);
  },
  'R8a-141'() {
    const s = new S('R8a-141', [{ battlefield: ['Ohran Frostfang', 'Moss Viper', 'Inkmoth Nexus', 'Forest'] }, { battlefield: ['Lab Dragon'] }], T8);
    const fr = bf(s, 'Ohran Frostfang'), mv = bf(s, 'Moss Viper'), ik = bf(s, 'Inkmoth Nexus'), dr = bf(s, 'Lab Dragon', 1); use(s, ik, other, 0, ['Forest']); res(s, 'Nexus animated'); ch(s, ik); att(s, [ik, mv, fr]); ch(s, ik); blk(s, [[dr, ik]]); dmg(s); people(s); zones(s, 'graveyard'); stack_(s); ch(s, dr); each(s, 'Frostfang trigger resolved', [], () => cntHands(s)); people(s);
  },
  'R8a-145'() {
    const s = new S('R8a-145', [{ battlefield: ['Lightning Greaves', ...n(4, 'Forest'), ...n(2, 'Plains')], hand: ['Dragonlord Dromoka'] }, { battlefield: [...n(4, 'Island'), ...n(2, 'Swamp')], hand: ['Counterspell', 'Lab Kill'] }], T8);
    const dd = inz(s, 'Dragonlord Dromoka', 'hand'), lg = bf(s, 'Lightning Greaves'); cast(s, dd, 0, [...n(4, 'Forest'), ...n(2, 'Plains')]); cast(s, 'Counterspell', 1, n(2, 'Island'), [[/target/i, 'Dragonlord Dromoka', 1]]); stack_(s); res(s, 'Counterspell resolved'); stack_(s); zones(s, 'graveyard'); res(s, 'Dromoka resolved'); ch(s, dd); use(s, lg, kw('equip'), 0, [], [[/target|equip/i, see(s, dd), 0]]); s.show('equip activated'); stack_(s); res(s, 'equip resolved'); ch(s, dd); ch(s, lg);
    att(s, [dd]); attempt(s, 'Lab Kill by Opp in the declare attackers step', () => cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, see(s, dd), 1]])); blk(s); dmg(s); goto_(s, 9, 'main1'); attempt(s, "Lab Kill on Dromoka in Opp's own turn", () => cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, see(s, dd), 1]])); ch(s, dd);
  },
  'R8a-149'() {
    const s = new S('R8a-149', [{ battlefield: ['Glint-Horn Buccaneer', 'Geier Reach Sanitarium', ...n(4, 'Mountain')], hand: ['Mountain', 'Lab Ox'], library: ['Lab Bear', 'Lab Relic'] }, { hand: ['Lab Elf', 'Lab Shrine', 'Lab Rite'] }], T8);
    const gb = bf(s, 'Glint-Horn Buccaneer'), gr = bf(s, 'Geier Reach Sanitarium'), mt = inz(s, 'Mountain', 'hand'), ox = inz(s, 'Lab Ox', 'hand'); att(s, [gb]); abs(s, gb); use(s, gb, other, 0, n(2, 'Mountain'), [[/discard/i, see(s, mt), 0]]); s.show('Buccaneer ability activated'); stack_(s); use(s, gr, other, 0, n(2, 'Mountain')); stack_(s); res(s, 'Sanitarium resolved', [[/discard/i, see(s, ox), 0], [/discard/i, see(s, inz(s, 'Lab Elf', 'hand', 1)), 1]]); zones(s, 'hand'); zones(s, 'graveyard'); stack_(s); cntHands(s);
    each(s, 'top resolved', [], () => { lives(s); cntHands(s); stack_(s); }); blk(s); dmg(s); next(s, 'main2'); zone(s, 'hand'); attempt(s, "Buccaneer's last ability after combat (its mana taken as paid by hand)", () => use(s, gb, other, 0, 'self', [[/discard/i, yes, 0]])); lives(s); cntHands(s);
  },
  'R8a-153'() {
    const s = new S('R8a-153', [{ command: ['Averna, the Chaos Bloom'], battlefield: ["Zendikar's Roil", ...n(5, 'Forest')], hand: ['Natural Reclamation'], library: ['Mountain', 'Island', 'Growth Spiral', 'Forest', 'Lab Relic', 'Lab Ox'] }, { battlefield: ['Lab Shrine'] }], T8);
    cmd(s); const [m, i1, , f] = s.t.players[0].zones.library, sh = bf(s, 'Lab Shrine', 1); cast(s, 'Natural Reclamation', 0, n(5, 'Forest'), [[/target/i, sh, 0]]); stack_(s); res(s, 'cascade resolved', [[/./, yesAll(s), 0, true]]); ch(s, m); s.note(`runner: Island is in ${s.zoneOf(i1)}`); lib(s); stack_(s); res(s, "Roil's trigger resolved"); all(s); stack_(s); res(s, 'Growth Spiral resolved', [[/land|battlefield/i, yesAll(s), 0, true]]); ch(s, f); stack_(s);
    res(s, "Roil's second trigger resolved"); all(s); res(s, 'Reclamation resolved'); zones(s, 'graveyard'); lands(s); const x = s.t.players[0].zones.library[0]; const was = s.t; s.setup({ type: 'move', seat: 0, iids: [x], to: 'hand' }); s.note(`runner: ${s.name(x)} from the library is put in the hand for one try`); if (s.name(x) !== 'Forest') { const fx = inz(s, 'Forest', 'library'); s.setup({ type: 'move', seat: 0, iids: [fx], to: 'hand' }); } attempt(s, 'a land play now', () => landNow(s, inz(s, 'Forest', 'hand'))); s.t = was;
  },
  'R8a-157'() {
    const s = new S('R8a-157', [{ command: ['Toph, Hardheaded Teacher'], battlefield: ['Turntimber Sower', 'Lab Bear', 'Mountain', 'Forest'], hand: ['Faithless Looting', 'Mountain', 'Mountain'], library: ['Lab Ox', 'Lab Dragon'] }, {}], T8);
    cmd(s); const ts = bf(s, 'Turntimber Sower'), be = bf(s, 'Lab Bear'), fb = bf(s, 'Forest'), [mc, md] = s.t.players[0].zones.hand.filter((i) => s.name(i) === 'Mountain'), pl = () => mineAll(s).filter((i) => /Plant/.test(s.name(i))); s.note(`runner: Mountain C is ${mc}, Mountain D is ${md}, Forest B is ${fb}`); cast(s, 'Faithless Looting', 0, ['Mountain'], [[/target/i, see(s, fb), 0]]); stack_(s); res(s, 'Toph trigger resolved'); ch(s, fb); abs(s, fb);
    res(s, 'Looting resolved', [[/discard/i, these(s, mc, md), 0]]); zone(s, 'hand'); zone(s, 'graveyard'); stack_(s); res(s, 'Sower trigger resolved'); pl().forEach((i) => ch(s, i)); abs(s, ts); use(s, ts, other, 0, [fb], [[/target/i, see(s, mc), 0], [/sacrifice/i, these(s, fb, pl()[0], be), 0]]); s.show('Sower ability activated'); stack_(s); zone(s, 'graveyard'); float(s);
    each(s, 'top resolved', [], () => { ch(s, fb); zone(s, 'hand'); stack_(s); }); all(s); ch(s, fb); zone(s, 'hand'); zone(s, 'graveyard'); lands(s);
  },
  'R8a-161'() {
    const s = new S('R8a-161', [{ battlefield: ['Staff of Domination', 'Llanowar Elves', ...n(8, 'Forest')], library: n(20, 'Forest') }, {}, { battlefield: n(2, 'Forest'), hand: ['Collective Resistance'] }, {}], T8);
    trimLib(s, 0, 20); const st = bf(s, 'Staff of Domination'), le = bf(s, 'Llanowar Elves'), cost_ = (c) => (a) => other(a) && JSON.stringify(a.costs).includes(`"mana":"{${c}}"`); abs(s, st); use(s, st, cost_(5), 0, ['Llanowar Elves', ...n(4, 'Forest')]); s.show('{5} ability activated'); ch(s, st); ch(s, le); stack_(s); use(s, st, cost_(1), 0, ['Forest']); res(s, '{1} ability resolved'); ch(s, st); stack_(s);
    use(s, st, cost_(3), 0, n(3, 'Forest'), [[/target/i, see(s, le), 0]]); lands(s); stack_(s); res(s, '{3} ability resolved'); ch(s, st); ch(s, le); cntHands(s); attempt(s, 'the {5} ability again (its mana taken as paid by hand)', () => use(s, st, cost_(5), 0, 'self')); attempt(s, 'the {2} ability (its mana taken as paid by hand)', () => use(s, st, cost_(2), 0, 'self')); attempt(s, 'the {1} ability with Llanowar Elves', () => use(s, st, cost_(1), 0, ['Llanowar Elves']));
    cast(s, 'Collective Resistance', 2, n(2, 'Forest'), [[/target/i, see(s, st), 2], [/Collective|mode/i, modesOf(s, /artifact/i), 2, true]]); stack_(s); res(s, 'Resistance resolved'); zones(s, 'graveyard'); stack_(s); res(s, 'draw ability resolved'); cntHands(s);
  },
  'R8a-165'() {
    const s = new S('R8a-165', [{ command: ['Skullbriar, the Walking Grave'], battlefield: n(5, 'Forest'), hand: ['Collective Resistance', 'Snakeskin Veil'] }, { battlefield: ['Lab Relic', 'Lab Dragon', ...n(2, 'Plains')], hand: ['Lab Exile'] }, { battlefield: ['Lab Shrine'] }], T8);
    const sk = cmd(s), cr = inz(s, 'Collective Resistance', 'hand'), re = bf(s, 'Lab Relic', 1), sh = bf(s, 'Lab Shrine', 2), dr = bf(s, 'Lab Dragon', 1); costs(s, cr); cast(s, cr, 0, n(4, 'Forest'), [[/target/i, aim(s, re, sh, sk), 0, true], [/Collective|mode/i, modesOf(s, /artifact/i, /enchantment/i, /creature|indestructible/i), 0, true]]); s.show('Resistance cast'); lands(s); float(s); stack_(s);
    cast(s, 'Lab Exile', 1, n(2, 'Plains'), [[/target/i, sk, 1]]); cast(s, 'Snakeskin Veil', 0, ['Forest'], [[/target/i, sk, 0]]); res(s, 'Veil resolved'); ch(s, sk); res(s, 'Lab Exile resolves or not'); ch(s, sk); zones(s, 'exile'); res(s, 'Resistance resolved'); zones(s, 'graveyard'); ch(s, sk); att(s, [sk]); blk(s, [[dr, sk]]); dmg(s); s.show('after combat'); stack_(s); ch(s, sk); ch(s, dr); lives(s);
  },
  'R8a-169'() {
    const s = new S('R8a-169', [{ battlefield: ['Lieutenant Nyota Uhura', 'Fleet Captain Christopher Pike', 'Lab Ox', ...n(4, 'Island'), ...n(3, 'Forest'), ...n(2, 'Plains')] }, { library: ['Lightning Bolt', 'Mountain', 'Lab Ox', 'Lab Dragon', 'Cultivate', 'Island', 'Lab Relic'] }], T8);
    const uh = bf(s, 'Lieutenant Nyota Uhura'), pk = bf(s, 'Fleet Captain Christopher Pike'), ox = bf(s, 'Lab Ox'), cu = s.t.players[1].zones.library[4]; use(s, uh, other, 0, n(4, 'Island')); s.show('Uhura, first activation'); ch(s, uh); use(s, pk, says(/"untap"/), 0, ['Plains'], [[/target/i, aim(s, uh, ox), 0, true]]); stack_(s); res(s, 'Pike ability resolved'); ch(s, uh); ch(s, ox); ch(s, pk);
    use(s, uh, other, 0, [...n(3, 'Forest'), 'Plains']); s.show('Uhura, second activation'); lands(s); stack_(s); res(s, 'second activation resolved', [[/target/i, 'p1', 0], [/cast/i, yesAll(s), 0, true]]); lib(s, 1, 8); zones(s, 'exile'); stack_(s); res(s, 'Bolt resolved'); lives(s); res(s, 'first activation resolved', [[/cast/i, yesAll(s), 0, true]]); stack_(s); lib(s, 1, 8); zones(s, 'exile');
    res(s, 'Cultivate resolved', [[/search/i, (q) => (q.among ? q.among.slice(0, 2) : true), 0]]); lands(s); zone(s, 'hand'); zones(s, 'graveyard'); s.note(`runner: Cultivate is in ${s.zoneOf(cu)}`); lib(s, 1, 8);
  },
  'R8a-173'() {
    const s = new S('R8a-173', [{ command: ['Voja, Jaws of the Conclave'], battlefield: ['Aura Shards', 'Lab Elf', ...n(5, 'Forest'), ...n(2, 'Mountain'), ...n(2, 'Plains')], hand: ['Champions of the Perfect'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, { battlefield: ['Lab Relic', ...n(2, 'Swamp')], hand: ['Lab Kill'] }, { battlefield: ['Lab Shrine'] }], T8);
    const cp = inz(s, 'Champions of the Perfect', 'hand'), elf = bf(s, 'Lab Elf'), vo = inz(s, 'Voja, Jaws of the Conclave', 'command'), re = bf(s, 'Lab Relic', 2), sh = bf(s, 'Lab Shrine', 3); costs(s, cp); cast(s, cp, 0, n(4, 'Forest'), [[/behold|exile/i, see(s, elf), 0, true]]); s.show('Champions cast'); zone(s, 'exile'); res(s, 'Champions resolved', [[/target/i, see(s, re), 0]]); stack_(s); res(s, 'Aura Shards trigger resolved', [[/destroy/i, yes, 0]]); ch(s, re); cntHands(s);
    costs(s, vo); cast(s, vo, 0, ['Forest', ...n(2, 'Mountain'), ...n(2, 'Plains')], [], {}, 'command'); stack_(s); lands(s); res(s, 'Champions trigger resolved'); cntHands(s); res(s, 'Voja resolved', [[/target/i, see(s, sh), 0]]); res(s, 'Aura Shards trigger resolved', [[/destroy/i, yes, 0]]); ch(s, sh);
    cast(s, 'Lab Kill', 2, n(2, 'Swamp'), [[/target/i, vo, 2]]); stack_(s); res(s, 'ward resolved', [[/pay/i, false, 2]]); stack_(s); ch(s, vo); zones(s, 'graveyard'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, cp, 1]]); res(s, "Opp's Kill resolved"); stack_(s); ch(s, cp); res(s, 'leaves trigger resolved'); ch(s, elf); zone(s, 'hand'); zone(s, 'exile'); cntHands(s);
  },
  'R8a-177'() {
    const s = new S('R8a-177', [{ command: ['Hearthhull, the Worldseed'], battlefield: ['Wrenn and Realmbreaker', ...n(3, 'Forest')], hand: ['Swamp'], library: ['Mountain', 'Lab Ox'] }, {}], T8);
    const hh = s.t.players[0].zones.command[0]; s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [hh], to: 'battlefield' }] }, 'by hand, before the play: Hearthhull enters this turn'); s.replies(); counters(s, hh, 'charge', 2); const wr = bf(s, 'Wrenn and Realmbreaker'), [fa, fb, fc] = perms(s, 'Forest'), sw = inz(s, 'Swamp', 'hand'); counters(s, wr, 'loyalty', 7 - (s.t.cards[wr].counters.loyalty ?? 0)); s.note(`runner: Forest A is ${fa}, Forest B is ${fb}, Forest C is ${fc}`); ch(s, wr); ch(s, hh); abs(s, wr);
    use(s, wr, loy(-7), 0, []); s.show('-7 activated'); zone(s, 'graveyard'); stack_(s); res(s, '-7 resolved'); emblems(s); abs(s, hh); use(s, hh, (a) => other(a) && a.keyword !== 'station' && /sacrifice/.test(JSON.stringify(a.costs)), 0, [fa], [[/sacrifice/i, see(s, fa), 0]]); s.show('Hearthhull activated'); ch(s, hh); stack_(s); res(s, 'Hearthhull ability resolved'); zone(s, 'hand'); lives(s);
    landNow(s, sw); s.show('Swamp played'); landNow(s, fa, 'plays Forest A from the graveyard'); s.show('Forest A played'); ch(s, fa); const mt = inz(s, 'Mountain', 'hand'); if (mt) attempt(s, 'Mountain as a third land', () => landNow(s, mt)); costs(s, wr); offered(s, wr); cast(s, wr, 0, [fa, fb, sw], [], {}, 'graveyard'); lands(s); res(s, 'Wrenn resolved'); ch(s, wr);
    use(s, wr, loy(1), 0, [], [[/target/i, see(s, fc), 0]]); ch(s, wr); res(s, '+1 resolved'); ch(s, fc); ch(s, wr); lives(s);
  },
  'R8a-181'() {
    const s = new S('R8a-181', [{ battlefield: ['Ojer Axonil, Deepest Might // Temple of Power', 'Skullclamp', 'Connecting the Dots', ...n(2, 'Mountain')], library: ['Lab Relic', 'Lab Ox', 'Lab Rite'] }, { battlefield: ['Lab Dragon'] }], T8);
    const oj = bf(s, 'Ojer Axonil, Deepest Might'), sc = bf(s, 'Skullclamp'), cd = bf(s, 'Connecting the Dots'), dr = bf(s, 'Lab Dragon', 1), re = s.t.players[0].zones.library[0]; wear(s, sc, oj); ch(s, oj); att(s, [oj]); stack_(s); res(s, 'Connecting the Dots trigger resolved'); zone(s, 'exile'); seenBy(s, re, 0); seenBy(s, re, 1); blk(s, [[dr, oj]]);
    dmg(s, [[/divide|assign/i, divideBy(s, (l) => (/Dragon/.test(l) ? 5 : 0)), 0]]); stack_(s); zones(s, 'graveyard'); each(s, 'trigger resolved', [], () => { ch(s, oj); zone(s, 'hand'); }); ch(s, sc); next(s, 'main2'); use(s, cd, other, 0, n(2, 'Mountain')); s.show('Connecting the Dots activated'); zone(s, 'hand'); zone(s, 'graveyard'); res(s, 'it resolved'); zone(s, 'hand'); zone(s, 'exile'); ch(s, oj); abs(s, oj);
  },
  'R8a-185'() {
    const s = new S('R8a-185', [{ battlefield: ['Lab Ox', 'Lab Dragon', ...n(2, 'Lab Elf'), ...n(3, 'Forest')], hand: ['Growing Rites of Itlimoc // Itlimoc, Cradle of the Sun'], library: ['Elvish Mystic', 'Lab Relic', 'Plains', 'Lab Rite'] }, {}, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }, {}], T8);
    const gr = inz(s, 'Growing Rites of Itlimoc', 'hand'), dr = bf(s, 'Lab Dragon'); cast(s, gr, 0, n(3, 'Forest')); res(s, 'Growing Rites resolved'); stack_(s); res(s, 'its trigger resolved', [[/Growing Rites/i, grab(s, 'Elvish Mystic'), 0]]); zone(s, 'hand'); lib(s, 0, 4); next(s, 'end'); s.show('your end step'); stack_(s); cast(s, 'Swords to Plowshares', 2, ['Plains'], [[/target/i, dr, 2]]); res(s, 'Swords resolved'); zones(s, 'exile'); lives(s); res(s, 'end step trigger resolved'); ch(s, gr);
    goto_(s, 12, 'main1'); ch(s, gr); cast(s, 'Elvish Mystic', 0, ['Forest']); res(s, 'Mystic resolved'); next(s, 'end'); s.show('your end step'); stack_(s); res(s, 'end step trigger resolved'); ch(s, gr); abs(s, gr); const l = list(s, gr), k = l.map((a, i) => (mana(a) ? i : -1)).filter((i) => i >= 0).at(-1); prio(s, 0); if (k !== undefined) s.use(gr, k, 0, { face: s.t.cards[gr].faceIndex ?? 0, pay: [] }); ch(s, gr); float(s); who(s);
  },
  'R8a-189'() {
    const s = new S('R8a-189', [{ battlefield: ['Ephara, God of the Polis', 'Forest', ...n(4, 'Island')], hand: ['Growth Spiral', 'Enduring Curiosity', 'Island'], library: ['Lab Ox', 'Lab Rite', 'Lab Relic'] }, {}], T8);
    const ep = bf(s, 'Ephara, God of the Polis'), isl = perms(s, 'Island'), nw = inz(s, 'Island', 'hand'), ec = inz(s, 'Enduring Curiosity', 'hand'), fo = bf(s, 'Forest'); fromEnd(s, 9, 1, 'end'); cntHands(s); ch(s, ep); cast(s, 'Growth Spiral', 0, [fo, isl[0]]); s.show('Spiral cast'); res(s, 'Spiral resolved', [[/land|battlefield/i, see(s, nw), 0]]); ch(s, nw); zone(s, 'hand'); cast(s, ec, 0, [isl[1], isl[2], isl[3], nw]); lands(s); res(s, 'Curiosity resolved'); ch(s, ec); ch(s, ep); who(s);
    goto_(s, 10, 'upkeep'); s.show('your upkeep'); stack_(s); if (s.snap.stack.items.length) res(s, 'Ephara trigger resolved'); zone(s, 'hand'); next(s, 'draw'); zone(s, 'hand'); goto_(s, 11, 'upkeep'); s.show("Opp's upkeep"); stack_(s);
  },
  'R8a-193'() {
    const s = new S('R8a-193', [{ command: ['Yedora, Grave Gardener'], battlefield: ['Altar of Dementia', 'Lab Ox', 'Insidious Fungus', ...n(2, 'Forest')], exile: ['Lab Bear'], library: ['Forest', ...n(12, 'Lab Relic')] }, { library: n(12, 'Lab Relic') }, { library: n(12, 'Lab Relic') }, { library: n(12, 'Lab Relic') }], T8);
    const ye = cmd(s), al = bf(s, 'Altar of Dementia'), ox = bf(s, 'Lab Ox'), fu = bf(s, 'Insidious Fungus'), f1 = s.t.players[0].zones.library[0], alt_ = (x, p) => use(s, al, other, 0, [], [[/target/i, p, 0], [/sacrifice/i, see(s, x), 0]]); cntHands(s); alt_(ox, 'p2'); s.show('Altar activated'); stack_(s); res(s, 'Yedora trigger resolved', [[/return/i, yes, 0]]); ch(s, ox); abs(s, ox); stack_(s); res(s, 'Altar ability resolved'); cntHands(s); zone(s, 'graveyard', 2);
    use(s, fu, other, 0, n(2, 'Forest'), [[/Fungus/i, modesOf(s, /Draw a card/i), 0]]); s.show('Fungus activated'); stack_(s); res(s, 'Yedora trigger resolved', [[/return/i, yes, 0]]); ch(s, fu); stack_(s); res(s, 'Fungus ability resolved', [[/land|battlefield/i, yesAll(s), 0, true]]); ch(s, f1); lands(s); zone(s, 'hand'); s.note(`runner: You control ${mineAll(s).filter((i) => /Land/.test(s.chars(i).typeLine)).length} lands`);
    const was = s.t; toBf(s, inz(s, 'Lab Bear', 'exile')); say(s, 'for the next try only, a Lab Bear is on the battlefield too, so that the engine has to ask what is sacrificed'); attempt(s, 'the face-down Lab Ox sacrificed to the Altar', () => use(s, al, other, 0, [], [[/target/i, 'p2', 0], [/sacrifice/i, these(s, ox), 0]])); s.t = was; say(s, 'the Lab Bear is gone again'); alt_(ye, 'p3'); s.show('Yedora sacrificed'); stack_(s); zone(s, 'command'); res(s, 'Altar ability resolved', [[/command zone/i, true, 0]]); zone(s, 'command'); zone(s, 'graveyard'); zone(s, 'graveyard', 3); cntHands(s); stack_(s);
  },
  'R8a-197'() {
    const s = new S('R8a-197', [{ battlefield: ['Smothering Tithe', 'Perimeter Captain', ...n(2, 'Forest')], hand: ['Wall of Blossoms'] }, { battlefield: ['Lab Ox', 'Lab Bear', ...n(2, 'Swamp'), ...n(2, 'Mountain')], hand: ['Lab Rite'] }, { battlefield: n(2, 'Forest') }], T8);
    const wb = inz(s, 'Wall of Blossoms', 'hand'), pc = bf(s, 'Perimeter Captain'), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1), t_ = () => s.note(`runner: You control ${treas(s).length} Treasure(s)`); cast(s, wb, 0, n(2, 'Forest')); res(s, 'Wall resolved'); res(s, 'Wall trigger resolved'); stack_(s); t_(); goto_(s, 9, 'draw'); s.show("Opp's draw step"); stack_(s); res(s, 'Tithe trigger resolved', [[/pay/i, false, 1]]); t_();
    next(s, 'main1'); cast(s, 'Lab Rite', 1, n(2, 'Swamp')); res(s, 'Rite resolved'); stack_(s); res(s, 'Tithe trigger resolved', [[/pay/i, payWith(s, 1, n(2, 'Mountain')), 1]]); t_(); lands(s, 1); att(s, [ox, be], 0); blk(s, [[wb, ox], [pc, be]]); stack_(s); each(s, 'Captain trigger resolved', [[/life/i, true, 0, true]], () => lives(s)); dmg(s); zones(s, 'graveyard'); ch(s, wb); ch(s, pc);
    goto_(s, 10, 'draw'); s.show("Cara's draw step"); stack_(s); res(s, 'Tithe trigger resolved', [[/pay/i, payWith(s, 1, n(2, 'Forest')), 2]]); lands(s, 2); t_();
  },
  'R8a-201'() {
    const s = new S('R8a-201', [{ battlefield: ['The Warring Triad', 'Athreos, God of Passage', 'Volatile Stormdrake', ...n(2, 'Mountain'), ...n(3, 'Plains'), ...n(2, 'Swamp')], graveyard: ['Lab Relic', 'Lab Relic', 'Lab Shrine', 'Lab Shrine', 'Lab Rite', 'Lab Rite'], hand: ['Ruinous Ultimatum'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Relic'] }], T8);
    const wt = bf(s, 'The Warring Triad'), at = bf(s, 'Athreos, God of Passage'), sd = bf(s, 'Volatile Stormdrake'); s.setup({ type: 'control', seat: 0, iid: sd, controller: 1 }); say(s, "Volatile Stormdrake is put under Opp's control by set-up"); ch(s, sd); ch(s, wt); ch(s, at); cast(s, 'Ruinous Ultimatum', 0, [...n(2, 'Mountain'), ...n(3, 'Plains'), ...n(2, 'Swamp')]); lands(s);
    res(s, 'Ultimatum resolved', [[/which opponent|target/i, see(s, 'p2'), 0]]); zones(s, 'graveyard'); ch(s, wt); stack_(s); res(s, 'Athreos trigger resolved', [[/pay|life/i, false, 2]]); zone(s, 'hand'); zone(s, 'graveyard'); ch(s, wt); ch(s, at); lives(s); next(s, 'beginning_of_combat'); tryAtt(s, 'The Warring Triad attacks Opp', [[wt, 1]]);
  },
  'R8a-205'() {
    const s = new S('R8a-205', [{ battlefield: ['Lab Ox', ...n(2, 'Island'), ...n(3, 'Forest')], hand: ['Earth, Sector 001', "T'Pring, Never Parted"], library: n(20, 'Forest') }, { battlefield: ['Lab Bear', 'Mountain'], hand: ['Lightning Bolt'] }], T8);
    trimLib(s, 0, 20); const ea = inz(s, 'Earth, Sector 001', 'hand'), tp = inz(s, "T'Pring, Never Parted", 'hand'), ox = bf(s, 'Lab Ox'), be = bf(s, 'Lab Bear', 1); landNow(s, ea); s.show('Earth played'); ch(s, ea); res(s, 'Earth trigger resolved'); lives(s); costs(s, tp); cast(s, tp, 0, [...n(2, 'Island'), ...n(3, 'Forest')]); lands(s); res(s, "T'Pring resolved", [[/target/i, aim(s, ox, be), 0, true]]); s.show('her trigger'); stack_(s);
    res(s, 'her trigger resolved', [[/fight/i, yes, 0]]); ch(s, ox); zones(s, 'graveyard'); stack_(s); cntHands(s); res(s, 'draw trigger resolved'); cntHands(s); cast(s, 'Lightning Bolt', 1, ['Mountain'], [[/target/i, ox, 1]]); res(s, 'Bolt resolved'); stack_(s); res(s, 'draw trigger resolved'); cntHands(s); ch(s, tp); zones(s, 'graveyard');
  },
  'R8a-209'() {
    const s = new S('R8a-209', [{ battlefield: ['Cursed Recording', 'Daredevil, Fearless Fighter', 'Mountain'], hand: ['Lightning Bolt'] }, {}, {}], T8);
    const cr = bf(s, 'Cursed Recording'); counters(s, cr, 'time', 6 - (s.t.cards[cr].counters.time ?? 0)); ch(s, cr); use(s, cr, other, 0, []); res(s, 'Recording ability resolved'); ch(s, cr); order(s, /copy/i, /time/i); cast(s, 'Lightning Bolt', 0, ['Mountain'], [[/target for Lightning Bolt/i, 'p1', 0]]); s.show('Bolt cast'); stack_(s); res(s, 'top trigger resolved', [[/which opponent|target/i, see(s, 'p2'), 0]]); ch(s, cr); lives(s); stack_(s);
    res(s, 'Daredevil trigger resolved'); lives(s); stack_(s); res(s, 'copy trigger resolved', [[/target|copy/i, (q) => (q.kind === 'may' ? false : q.among ? [] : 0), 0, true]]); stack_(s); ch(s, cr); res(s, 'the copy resolved'); lives(s); stack_(s); res(s, 'Bolt resolved'); lives(s); ch(s, cr);
  },
  'R8a-213'() {
    const s = new S('R8a-213', [{ battlefield: ['Leaf-Crowned Visionary', ...n(4, 'Forest')], hand: ['Llanowar Visionary'], library: n(20, 'Forest') }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}], T8);
    trimLib(s, 0, 20); const lc = bf(s, 'Leaf-Crowned Visionary'), lv = inz(s, 'Llanowar Visionary', 'hand'); cast(s, lv, 0, n(3, 'Forest')); s.show('Visionary cast'); stack_(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, lc, 1]]); res(s, 'Kill resolved'); stack_(s); res(s, 'Leaf-Crowned trigger resolved', [[/pay/i, payWith(s, 1, ['Forest']), 0, true]]); lands(s); cntHands(s); stack_(s); res(s, 'Llanowar Visionary resolved'); ch(s, lv); stack_(s); res(s, 'its trigger resolved'); cntHands(s);
    attempt(s, 'Llanowar Visionary tapped for mana', () => use(s, lv, mana, 0, []));
  },
  'R8a-217'() {
    const s = new S('R8a-217', [{ battlefield: ["Reidane, God of the Worthy // Valkmira, Protector's Shield", 'Dream Trawler', "King T'Challa // Black Panther, Hope Enduring"], hand: ['Lab Ox'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, { battlefield: [...n(2, 'Swamp'), 'Mountain'], hand: ['Lab Kill'] }, {}], T8);
    const va = bf(s, 'Reidane, God of the Worthy'), dt = bf(s, 'Dream Trawler'), tc = bf(s, "King T'Challa"), ox = inz(s, 'Lab Ox', 'hand'); s.setup({ type: 'transform', seat: 0, iid: va, enters: true }); say(s, 'the back face Valkmira is put up by set-up'); begin(s, 8, 'main1'); ch(s, va); ch(s, dt); ch(s, tc); cntHands(s); s.note('runner: the hand is Lab Ox and the card drawn in the draw step');
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, tc, 1]]); stack_(s); res(s, 'Valkmira trigger resolved', [[/pay/i, false, 1]]); stack_(s); ch(s, tc); zones(s, 'graveyard'); att(s, [dt], 2); stack_(s); each(s, 'trigger resolved', [], () => { stack_(s); cntHands(s); ch(s, dt); }); ch(s, tc);
    cast(s, 'Lab Kill', 2, n(2, 'Swamp'), [[/target/i, dt, 2]]); stack_(s); res(s, 'Valkmira trigger resolved', [[/pay/i, payWith(s, 1, ['Mountain']), 2]]); lands(s, 2); stack_(s); use(s, dt, other, 0, [], [[/discard/i, see(s, ox), 0]]); stack_(s); res(s, 'hexproof resolved'); ch(s, dt); combat(s); res(s, 'Kill resolves or not'); ch(s, dt); zones(s, 'graveyard'); blk(s); dmg(s); lives(s);
  },
});
