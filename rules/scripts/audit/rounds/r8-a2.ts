// @ts-nocheck
/** Audit round 8, chunk a2: transcripts of the described plays. `npx tsx <this file> R8a-002 …` plays some, without ids all. */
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
/** The answer to "order your triggers" as one of the answers of a moment: the first named goes on the stack first. */
const ord = (...res_) => [/order your/i, (q) => { const rank = (l) => { const k = res_.findIndex((r) => r.test(l)); return k < 0 ? res_.length : k; }; return [...q.items].sort((a, b) => rank(a.label) - rank(b.label)).map((i) => i.id); }];
/** A die that shows this. */
const die = (k) => (q) => (q.kind === 'roll' ? k : q.kind === 'may' ? true : 0);
const inPlay = (s, name, seat = 0) => { const iid = s.t.players[seat].zones.command.find((i) => s.name(i).split(' // ').includes(name)); toBf(s, iid, seat); return iid; };
play({
  'R8a-002'() {
    const s = new S('R8a-002', [{ command: ['Beorn the Fierce'], battlefield: ['Augur of Autumn', 'Lab Ox', 'Lab Elf', ...n(6, 'Forest')], hand: ['The Great Henge'], library: ['Haywire Mite', 'Forest', 'Lab Wrath'] }, {}, {}], T8);
    const tg = inz(s, 'The Great Henge', 'hand'), [hm, fo, wr] = s.t.players[0].zones.library; topSeen(s); costs(s, tg); cast(s, tg, 0, n(6, 'Forest')); s.show('Henge cast'); lands(s); float(s); res(s, 'Henge resolved'); ch(s, tg); use(s, tg, mana, 0, []); float(s); lives(s); stack_(s);
    offered(s, hm); costs(s, hm); cast(s, hm, 0, [], [], {}, 'library'); s.show('Mite cast'); float(s); res(s, 'Mite resolved'); stack_(s); res(s, 'Henge trigger resolved'); ch(s, hm); zone(s, 'hand'); float(s); topSeen(s); offered(s, wr); attempt(s, 'Lab Wrath from the top of the library (cost taken as paid by hand)', () => cast(s, wr, 0, 'self', [], {}, 'library')); landNow(s, fo); s.show('Forest played'); lands(s);
  },
  'R8a-006'() {
    const s = new S('R8a-006', [{ command: ['Kaalia of the Vast'], battlefield: ['Ancient Gold Dragon', 'The Reaver Cleaver', ...n(6, 'Mountain')], hand: ['Blast-Furnace Hellkite', 'Flawless Maneuver'] }, { battlefield: n(4, 'Swamp'), hand: ['Lab Kill', 'Lab Kill'] }], T8);
    const ka = cmd(s), ag = bf(s, 'Ancient Gold Dragon'), rc = bf(s, 'The Reaver Cleaver'), bh = inz(s, 'Blast-Furnace Hellkite', 'hand'), fm = inz(s, 'Flawless Maneuver', 'hand'), fd = () => s.note(`runner: You control ${mineAll(s).filter((i) => /Faerie/.test(s.name(i))).length} Faerie Dragons`); att(s, [ag]); costs(s, bh); cast(s, bh, 0, n(6, 'Mountain'), [[/offering|sacrifice/i, see(s, rc), 0]]); s.show('Hellkite cast'); lands(s); float(s); zone(s, 'graveyard'); stack_(s);
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, ag, 1]]); costs(s, fm); cast(s, fm, 0, [], [], { alt: 'other' }); stack_(s); res(s, 'Maneuver resolved'); ch(s, ag); ch(s, ka); res(s, 'first Kill resolved'); ch(s, ag); res(s, 'Hellkite resolved'); ch(s, bh); ch(s, ag); combat(s); blk(s);
    dmg(s); stack_(s); res(s, 'first Gold Dragon trigger resolved', [[/./, die(12), 0, true]]); fd(); dmg(s); stack_(s); res(s, 'second Gold Dragon trigger resolved', [[/./, die(3), 0, true]]); fd(); combat(s); lives(s); next(s, 'main2'); ch(s, bh); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, bh, 1]]); res(s, 'second Kill resolved'); ch(s, bh); zones(s, 'graveyard'); fd();
  },
  'R8a-010'() {
    const s = new S('R8a-010', [{ command: ['Yarus, Roar of the Old Gods'], battlefield: ['Panoptic Projektor', ...n(5, 'Forest')], hand: ['Experiment Twelve'] }, {}, {}], T8);
    const pp = bf(s, 'Panoptic Projektor'), et = inz(s, 'Experiment Twelve', 'hand'); costs(s, et, 0, { faceDown: 'disguise' }); use(s, pp, other, 0, []); res(s, 'Projektor ability resolved'); costs(s, et, 0, { faceDown: 'disguise' }); cast(s, et, 0, [], [], { faceDown: 'disguise' }); s.show('cast face down'); lands(s); seenBy(s, et, 1); res(s, 'face-down spell resolved'); ch(s, et); abs(s, et); seenBy(s, et, 1); seenBy(s, et, 2);
    prio(s, 0); faceUp(s, et, 0, n(5, 'Forest')); s.show('turned face up'); lands(s); ch(s, et); stack_(s); who(s); each(s, 'trigger resolved', [], () => ch(s, et));
  },
  'R8a-014'() {
    const s = new S('R8a-014', [{ command: ['Arcades, the Strategist'], battlefield: [...n(3, 'Plains'), ...n(2, 'Island'), 'Forest'], hand: ['Wingmantle Chaplain', 'The Pride of Hull Clade', 'Fierce Guardianship'] }, { battlefield: n(2, 'Island'), hand: ['Lab No'] }], T8);
    cmd(s); const wc = inz(s, 'Wingmantle Chaplain', 'hand'), ph = inz(s, 'The Pride of Hull Clade', 'hand'), fg = inz(s, 'Fierce Guardianship', 'hand'), birds = () => s.note(`runner: You control ${mineAll(s).filter((i) => /Bird/.test(s.name(i))).length} Bird(s)`); cast(s, wc, 0, [...n(3, 'Plains'), 'Island']); res(s, 'Chaplain resolved'); stack_(s); each(s, 'trigger resolved', [], () => { birds(); cntHands(s); }); all(s);
    costs(s, ph); cast(s, ph, 0, ['Island', 'Forest']); s.show('Pride cast'); lands(s); stack_(s); cast(s, 'Lab No', 1, n(2, 'Island'), [[/target/i, 'The Pride of Hull Clade', 1]]); costs(s, fg); cast(s, fg, 0, [], [[/target/i, 'Lab No', 0]], { alt: 'other' }); stack_(s); res(s, 'Guardianship resolved'); stack_(s); zones(s, 'graveyard'); res(s, 'Pride resolved'); ch(s, ph); stack_(s); each(s, 'trigger resolved', [], () => { birds(); cntHands(s); }); all(s);
  },
  'R8a-018'() {
    const s = new S('R8a-018', [{ command: ['Marisi, Breaker of the Coil'], battlefield: ['Bothersome Quasit', ...n(2, 'Mountain'), 'Plains'], hand: ['Wear // Tear'] }, { battlefield: ['Lab Relic', 'Lab Shrine', 'Lab Ox', 'Lab Bear'] }], T8);
    const wt = inz(s, 'Wear // Tear', 'hand'), qu = bf(s, 'Bothersome Quasit'), re = bf(s, 'Lab Relic', 1), sh = bf(s, 'Lab Shrine', 1), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1); costs(s, wt, 0, { half: 'fuse' }); cast(s, wt, 0, [...n(2, 'Mountain'), 'Plains'], [[/Quasit/i, see(s, ox), 0], [/target/i, aim(s, re, sh), 0, true]], { half: 'fuse' }); s.show('fused spell cast'); lands(s); stack_(s); res(s, 'Quasit trigger resolved'); ch(s, ox); s.note(`goaded: ${JSON.stringify(s.snap.overlay.goaded ?? s.t.cards[ox].goadedBy ?? null)}`); stack_(s); res(s, 'Wear // Tear resolved'); zones(s, 'graveyard');
    att(s, [qu]); tryBlk(s, 'Lab Ox and Lab Bear block', [[ox, qu], [be, qu]]); tryBlk(s, 'Lab Ox alone blocks', [[ox, qu]]); tryBlk(s, 'Lab Bear alone blocks', [[be, qu]]); blk(s); dmg(s); goto_(s, 9, 'beginning_of_combat'); ch(s, ox); tryNone(s); tryAtt(s, 'Lab Bear alone attacks', [[be, 0]]); att(s, [ox], 0); blk(s); dmg(s);
  },
  'R8a-022'() {
    const s = new S('R8a-022', [{ command: ['Daredevil, Fearless Fighter'], battlefield: n(4, 'Mountain'), library: ['Hawkeye, Young Avenger'] }, {}], T8);
    const dd = cmd(s), hk = s.t.players[0].zones.library[0]; next(s, 'beginning_of_combat'); att(s, [dd]); stack_(s); res(s, 'attack trigger resolved', [[/which opponent|target/i, 'p1', 0]]); zone(s, 'exile'); lives(s); stack_(s); offered(s, hk); res(s, 'other trigger resolved'); lives(s); costs(s, hk); attempt(s, 'Hawkeye from exile in the declare attackers step', () => cast(s, hk, 0, n(4, 'Mountain'), [], {}, 'exile'));
    blk(s); dmg(s); people(s); next(s, 'main2'); offered(s, hk); costs(s, hk); cast(s, hk, 0, n(4, 'Mountain'), [], {}, 'exile'); lands(s); res(s, 'Hawkeye resolved'); ch(s, hk);
  },
  'R8a-026'() {
    const s = new S('R8a-026', [{ command: ['Hearthhull, the Worldseed'], battlefield: ['Walk-In Closet // Forgotten Cellar', ...n(4, 'Forest'), ...n(3, 'Swamp')], graveyard: ['Baleful Mastery', 'Forest'] }, { battlefield: ['Lab Dragon'] }], T8);
    const rm = bf(s, 'Walk-In Closet'), bm = inz(s, 'Baleful Mastery', 'graveyard'), fo = inz(s, 'Forest', 'graveyard'), dr = bf(s, 'Lab Dragon', 1), old = perms(s, 'Forest'); s.setup({ type: 'choose', seat: 0, iid: rm, key: 'door0', value: '1' }); ch(s, rm); landNow(s, fo); s.show('Forest played from the graveyard'); offered(s, bm); attempt(s, 'Baleful Mastery from the graveyard before the door is unlocked', () => cast(s, bm, 0, n(2, 'Swamp'), [[/target/i, dr, 0]], { alt: 'other' }, 'graveyard'));
    prio(s, 0); if (s.act({ kind: 'unlock', seat: 0, iid: rm, door: 1, pay: { sources: s.sources([...old, 'Swamp'], 0) } }, 'unlocks Forgotten Cellar (taps the four old Forests and a Swamp)')) s.replies(); s.show('Cellar unlocked'); ch(s, rm); lands(s); stack_(s); who(s); offered(s, bm); attempt(s, 'Baleful Mastery from the graveyard with the trigger still on the stack', () => cast(s, bm, 0, n(2, 'Swamp'), [[/target/i, dr, 0]], { alt: 'other' }, 'graveyard')); res(s, 'unlock trigger resolved');
    offered(s, bm); costs(s, bm); cntHands(s); cast(s, bm, 0, n(2, 'Swamp'), [[/target/i, dr, 0]], { alt: 'other' }, 'graveyard'); s.show('Baleful Mastery cast'); lands(s); stack_(s); res(s, 'Mastery resolved', [[/opponent/i, 'p1', 0]]); cntHands(s); zones(s, 'exile'); zones(s, 'graveyard');
  },
  'R8a-030'() {
    const s = new S('R8a-030', [{ command: ['Ozai, the Phoenix King'], battlefield: ['The Irencrag', ...n(5, 'Swamp'), ...n(4, 'Mountain')], hand: ['Overlord of the Balemurk'], library: ['Electro, Assaulting Battery', 'Swamp', 'Lab Rite', 'Mountain'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const ir = bf(s, 'The Irencrag'), ob = inz(s, 'Overlord of the Balemurk', 'hand'), oz = inz(s, 'Ozai, the Phoenix King', 'command'), el = s.t.players[0].zones.library[0]; costs(s, ob); cast(s, ob, 0, n(2, 'Swamp'), [], { alt: 'impending' }); res(s, 'Overlord resolved'); ch(s, ob); stack_(s); res(s, 'Overlord trigger resolved', [[/return|hand|Balemurk/i, grab(s, 'Electro, Assaulting Battery'), 0, true]]); zone(s, 'hand'); zone(s, 'graveyard');
    costs(s, oz); cast(s, oz, 0, [...n(2, 'Swamp'), ...n(4, 'Mountain')], [], {}, 'command'); lands(s); res(s, 'Ozai resolved'); ch(s, oz); stack_(s); use(s, ir, mana, 0, []); use(s, src(s, 'Swamp')[0], mana, 0, []); float(s); res(s, 'Irencrag trigger resolved', [[/become|Irencrag/i, yes, 0]]); ch(s, ir); abs(s, ir); float(s);
    next(s, 'beginning_of_combat'); float(s); att(s, [oz]); float(s); stack_(s); res(s, 'firebending resolved'); float(s); ch(s, oz); blk(s); float(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, oz, 1]]); res(s, 'Kill resolved'); ch(s, oz); dmg(s); float(s); next(s, 'main2'); float(s); ch(s, oz);
    costs(s, el); cast(s, el, 0, []); float(s); ch(s, oz); res(s, 'Electro resolved'); stack_(s); ch(s, ir); use(s, ir, kw('equip'), 0, [], [[/target|equip/i, see(s, oz), 0]]); float(s); stack_(s); res(s, 'equip resolved'); ch(s, oz); next(s, 'end'); s.show('your end step'); stack_(s); resAll(s, 'end step triggers resolved'); ch(s, ob);
  },
  'R8a-034'() {
    const s = new S('R8a-034', [{ command: ['Kambal, Profiteering Mayor'], battlefield: ['Bennie Bracks, Zoologist', 'Smothering Tithe'] }, { battlefield: [...n(2, 'Swamp'), ...n(2, 'Mountain')], hand: ['Lab Rite'] }, { battlefield: n(2, 'Forest') }, {}], T8);
    const t_ = () => { s.note(`runner: You control ${treas(s).length} Treasure(s)`); cntHands(s); }; fromEnd(s, 9, 1, 'draw'); s.show("Opp's draw step"); stack_(s); res(s, 'Tithe trigger resolved', [[/pay/i, false, 1]]); t_(); next(s, 'main1'); cast(s, 'Lab Rite', 1, n(2, 'Swamp')); res(s, 'Rite resolved'); stack_(s); res(s, 'Tithe trigger resolved', [[/pay/i, payWith(s, 1, n(2, 'Mountain')), 1]]); t_(); lands(s, 1);
    next(s, 'end'); s.show("Opp's end step"); stack_(s); each(s, 'trigger resolved', [], () => { t_(); stack_(s); }); goto_(s, 10, 'draw'); s.show("Cara's draw step"); stack_(s); res(s, 'Tithe trigger resolved', [[/pay/i, payWith(s, 1, n(2, 'Forest')), 2]]); t_(); lands(s, 2); next(s, 'end'); s.show("Cara's end step"); stack_(s); t_();
  },
  'R8a-038'() {
    const s = new S('R8a-038', [{ command: ['Esika, God of the Tree // The Prismatic Bridge'], battlefield: n(7, 'Forest'), library: ['Forest', 'Lab Rite', 'Ojer Kaslem, Deepest Growth // Temple of Cultivation', 'Lab Bear', 'Lab Ox'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}], T8);
    const br = cmd(s), ok = s.t.players[0].zones.library[2]; s.setup({ type: 'transform', seat: 0, iid: br, enters: true }); say(s, 'the back face of Esika is put up by set-up'); begin(s, 8, 'upkeep'); ch(s, br); s.show('your upkeep'); stack_(s); lib(s); res(s, 'Bridge trigger resolved'); ch(s, ok); lib(s); next(s, 'draw'); zone(s, 'hand'); next(s, 'main1'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, ok, 1]]); res(s, 'Kill resolved'); stack_(s); zone(s, 'graveyard'); res(s, 'Kaslem trigger resolved'); ch(s, ok); abs(s, ok);
    goto_(s, 11, 'upkeep'); s.show('your next upkeep'); ch(s, ok); stack_(s); lib(s); attempt(s, "the Temple's ability before the Bridge's trigger resolves (its mana taken as paid by hand)", () => use(s, ok, other, 0, 'self', [], { face: s.t.cards[ok].faceIndex ?? 0 })); res(s, 'Bridge trigger resolved'); all(s); lib(s); next(s, 'draw'); zone(s, 'hand'); next(s, 'main1'); s.note(`runner: You control ${mineAll(s).length} permanents`);
    use(s, ok, other, 0, n(3, 'Forest'), [], { face: s.t.cards[ok].faceIndex ?? 0 }); s.show('Temple activated'); lands(s); stack_(s); res(s, 'Temple ability resolved'); ch(s, ok); stack_(s); next(s, 'beginning_of_combat'); tryAtt(s, 'Ojer Kaslem attacks', [[ok, 1]]);
  },
  'R8a-042'() {
    const s = new S('R8a-042', [{ command: ['Ingris Stingerquill'], battlefield: ['Jadar, Ghoulcaller of Nephalia', 'Hawkeye, Young Avenger'], hand: ["Urabrask's Forge"] }, {}], T8);
    const ig = cmd(s); say(s, 'the play is entered at your end step of turn 6, so that Jadar himself makes the Zombie; the Forge is put on the battlefield by set-up on turn 8'); fromEnd(s, 6, 0, 'end'); s.show('your last end step'); resAll(s, 'Jadar made the Zombie'); goto_(s, 8, 'main1'); const fo = enter(s, "Urabrask's Forge", 0, { oil: 1 }), zo = on(s, 'Zombie'); ch(s, fo); ch(s, zo); ch(s, ig); lives(s);
    next(s, 'beginning_of_combat'); s.show('beginning of combat'); stack_(s); res(s, 'Forge trigger resolved'); all(s); const ho = mineAll(s).find((i) => /Horror/.test(s.name(i))); att(s, [ho, zo]); stack_(s); each(s, 'attack trigger resolved', [], () => lives(s)); blk(s); dmg(s); stack_(s); goto_(s, 8, 'end_of_combat'); stack_(s); resAll(s, 'end of combat resolved'); all(s);
    next(s, 'end'); s.show('your end step'); stack_(s); each(s, 'end step trigger resolved', [], () => all(s)); goto_(s, 9, 'upkeep'); all(s);
  },
  'R8a-046'() {
    const s = new S('R8a-046', [{ command: ['Galadriel, Light of Valinor'], battlefield: n(2, 'Forest'), hand: ['Pond Prophet', 'Eternal Witness'], graveyard: ['Lab Rite'] }, {}], T8);
    const ga = cmd(s), pp = inz(s, 'Pond Prophet', 'hand'), ew = inz(s, 'Eternal Witness', 'hand'), lr = inz(s, 'Lab Rite', 'graveyard'); cast(s, pp, 0, n(2, 'Forest')); res(s, 'Prophet resolved', [ord(/^Pond Prophet/i, /^Galadriel/i), [/Galadriel/i, modesOf(s, /\{G\}\{G\}\{G\}/), 0]]); s.show('two triggers'); stack_(s); res(s, 'Galadriel trigger resolved'); float(s); res(s, 'Prophet trigger resolved'); float(s); cntHands(s);
    costs(s, ew); cast(s, ew, 0, []); float(s); res(s, 'Witness resolved', [ord(/^Galadriel/i, /^Eternal Witness/i), [/choose 1 for Galadriel/i, modesOf(s, /each creature/i), 0], [/target/i, see(s, lr), 0]]); s.show('two triggers'); stack_(s); res(s, 'Witness trigger resolved', [[/return/i, yes, 0]]); zone(s, 'hand'); res(s, 'Galadriel trigger resolved'); all(s); cntHands(s);
  },
  'R8a-050'() {
    const s = new S('R8a-050', [{ command: ['Scion of the Ur-Dragon'], battlefield: ['Hellkite Charger', 'Ignoble Hierarch', ...n(6, 'Mountain')] }, {}], T8);
    const hc = bf(s, 'Hellkite Charger'), ih = bf(s, 'Ignoble Hierarch'), o = ord(/exalted|Hierarch/i, /Charger/i); next(s, 'beginning_of_combat'); att(s, [hc], 1, [o]); stack_(s); res(s, 'Charger trigger resolved', [[/pay/i, payWith(s, 1, [...n(6, 'Mountain'), 'Ignoble Hierarch:G']), 0]]); lands(s); ch(s, hc); ch(s, ih); combat(s); res(s, 'exalted resolved'); ch(s, hc); blk(s); dmg(s); goto_(s, 8, 'beginning_of_combat'); s.show('second combat'); att(s, [hc], 1, [o]); stack_(s); each(s, 'trigger resolved', [[/pay/i, false, 0]]); ch(s, hc); blk(s); dmg(s); next(s, 'main2');
  },
  'R8a-054'() {
    const s = new S('R8a-054', [{ command: ['Seven of Nine'], battlefield: ['Black Market Connections', 'Metallurgic Summonings', ...n(4, 'Lab Relic'), ...n(2, 'Swamp'), ...n(5, 'Island')], hand: ['Baleful Mastery'], graveyard: ['Lab Rite', 'Lab Bear'] }, { battlefield: ['Lab Dragon'] }, {}, {}], T8);
    const ms = bf(s, 'Metallurgic Summonings'), bm = inz(s, 'Baleful Mastery', 'hand'), dr = bf(s, 'Lab Dragon', 1); W(s, [[/Connections/i, modesOf(s, /Treasure/i, /Draw a card/i, /Shapeshifter/i), 0]], () => begin(s, 8, 'main1')); s.show('your first main phase'); stack_(s); cntHands(s); res(s, 'Connections trigger resolved'); all(s); lives(s); cntHands(s); attempt(s, "Summonings' second ability with five artifacts", () => use(s, ms, other, 0, n(5, 'Island')));
    costs(s, bm); cast(s, bm, 0, n(2, 'Swamp'), [[/target/i, dr, 0]], { alt: 'other' }); s.show('Mastery cast'); stack_(s); res(s, 'Summonings trigger resolved'); all(s); res(s, 'Mastery resolved', [[/opponent|player/i, see(s, 'p2'), 0]]); cntHands(s); zones(s, 'exile'); zone(s, 'graveyard'); use(s, ms, other, 0, n(5, 'Island')); s.show('Summonings activated'); lands(s); zone(s, 'exile'); res(s, 'it resolved'); zone(s, 'hand'); zone(s, 'graveyard');
  },
  'R8a-058'() {
    const s = new S('R8a-058', [{ command: ['Marisi, Breaker of the Coil'], battlefield: ['Mirri, Weatherlight Duelist', 'Ohran Frostfang', 'Lab Bear'] }, { battlefield: ['Lab Dragon', 'Lab Ox', 'Lab Ox'] }], T8);
    const mi = bf(s, 'Mirri, Weatherlight Duelist'), fr = bf(s, 'Ohran Frostfang'), be = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1), [o1, o2] = perms(s, 'Lab Ox', 1); next(s, 'beginning_of_combat'); att(s, [mi, fr, be]); res(s, 'Mirri trigger resolved'); ch(s, mi); tryBlk(s, 'Lab Dragon blocks Mirri and a Lab Ox blocks Lab Bear', [[dr, mi], [o1, be]]); blk(s, [[dr, mi]]); dmg(s); zones(s, 'graveyard'); ch(s, mi); stack_(s); if (s.t.step !== 'combat_damage' || !s.snap.stack.items.length) dmg(s);
    stack_(s); cntHands(s); each(s, 'draw trigger resolved', [], () => cntHands(s)); goto_(s, 9, 'beginning_of_combat'); ch(s, mi); tryAtt(s, 'both Lab Oxen attack', [[o1, 0], [o2, 0]]); att(s, [o1], 0); blk(s); dmg(s);
  },
  'R8a-062'() {
    const s = new S('R8a-062', [{ command: ['Seven of Nine'], battlefield: ['Archmage Emeritus', 'Ominous Seas', 'Swamp', ...n(3, 'Island')], hand: ['Lab Rite', 'Ominous Seas'] }, {}], T8);
    say(s, 'one of the lands is a Swamp: the stock Lab Rite costs {1}{B}, which Islands alone cannot pay'); const os = bf(s, 'Ominous Seas'), o2 = inz(s, 'Ominous Seas', 'hand'), kr = (a) => other(a) && a.keyword !== 'cycling'; counters(s, os, 'foreshadow', 6); ch(s, os); cntHands(s); cast(s, 'Lab Rite', 0, ['Swamp', 'Island']); stack_(s); res(s, 'Emeritus trigger resolved'); cntHands(s); stack_(s); res(s, 'Seas trigger resolved'); ch(s, os); stack_(s); attempt(s, 'the Kraken ability with seven counters', () => use(s, os, kr, 0, []));
    res(s, 'Rite resolved'); cntHands(s); res(s, 'Seas trigger resolved'); ch(s, os); use(s, os, kr, 0, []); ch(s, os); stack_(s); res(s, 'Kraken ability resolved'); all(s); use(s, o2, kw('cycling'), 0, n(2, 'Island'), [], { zone: 'hand' }); s.show('Seas cycled'); lands(s); stack_(s); each(s, 'resolved', [], () => { ch(s, os); cntHands(s); stack_(s); }); zone(s, 'graveyard');
  },
  'R8a-066'() {
    const s = new S('R8a-066', [{ command: ['Toph, the First Metalbender'], battlefield: ['Earthbender Ascension', ...n(2, 'Forest'), 'Plains', ...n(2, 'Mountain')], hand: ['Annie Joins Up', 'Forest', 'Sol Ring'] }, { battlefield: ['Lab Dragon'] }, {}, {}], T8);
    const to = cmd(s), ea = bf(s, 'Earthbender Ascension'), aj = inz(s, 'Annie Joins Up', 'hand'), fo = inz(s, 'Forest', 'hand'), sr = inz(s, 'Sol Ring', 'hand'), dr = bf(s, 'Lab Dragon', 1); counters(s, ea, 'quest', 2); costs(s, aj); cast(s, aj, 0, [...n(2, 'Forest'), 'Plains', 'Mountain']); res(s, 'Annie resolved', [[/target/i, see(s, dr), 0]]); stack_(s); res(s, 'Annie trigger resolved'); zones(s, 'graveyard'); landNow(s, fo); stack_(s); res(s, 'Ascension trigger resolved'); ch(s, ea); stack_(s);
    cast(s, sr, 0, ['Mountain']); res(s, 'Sol Ring resolved'); ch(s, sr); stack_(s); res(s, 'Ascension trigger resolved', [[/target/i, see(s, to), 0]]); ch(s, ea); stack_(s); res(s, 'the ability that follows resolved', [[/target/i, see(s, to), 0]]); ch(s, to); stack_(s); W(s, [[/target/i, aim(s, fo, sr), 0, true]], () => next(s, 'end')); s.show('your end step'); stack_(s); each(s, 'Toph trigger resolved', [], () => { ch(s, fo); ch(s, sr); }); abs(s, sr);
  },
  'R8a-070'() {
    const s = new S('R8a-070', [{ command: ['Kolodin, Triumph Caster'], battlefield: ['Alibou, Ancient Witness', 'Lab Ox', 'Sol Ring'], hand: ['Reckoner Bankbuster'], library: ['Lab Relic', 'Lab Shrine', 'Lab Rite'] }, {}, {}], T8);
    const al = bf(s, 'Alibou, Ancient Witness'), ox = bf(s, 'Lab Ox'), sr = bf(s, 'Sol Ring'), rb = inz(s, 'Reckoner Bankbuster', 'hand'); use(s, sr, mana, 0, []); float(s); cast(s, rb, 0, []); float(s); res(s, 'Bankbuster resolved'); ch(s, rb); stack_(s); use(s, rb, kw('crew'), 0, [], [[/crew|tap/i, these(s, ox), 0]]); res(s, 'crew resolved'); ch(s, rb); ch(s, ox); W(s, [[/target/i, see(s, 'p1'), 0]], () => att(s, [[al, 1], [rb, 2]])); stack_(s);
    res(s, 'Alibou trigger resolved', [[/scry/i, keepTop, 0], [/target/i, see(s, 'p1'), 0]]); lib(s, 0, 4); lives(s); blk(s); dmg(s);
  },
  'R8a-074'() {
    const s = new S('R8a-074', [{ command: ['Tannuk, Steadfast Second'], battlefield: ['Twinflame Tyrant', ...n(9, 'Mountain')], hand: ['Myojin of Roaring Blades', 'Lightning Bolt'] }, { battlefield: ['Lab Dragon', 'Lab Ox', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const my = inz(s, 'Myojin of Roaring Blades', 'hand'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); cast(s, my, 0, n(8, 'Mountain')); res(s, 'Myojin resolved'); ch(s, my); use(s, my, other, 0, [], [[/target/i, aim(s, 'p1', dr, ox), 0, true]]); ch(s, my); stack_(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, my, 1]]); res(s, 'Kill resolved'); ch(s, my); res(s, 'Myojin ability resolved'); lives(s); zones(s, 'graveyard'); cast(s, 'Lightning Bolt', 0, ['Mountain'], [[/target/i, 'p1', 0]]); res(s, 'Bolt resolved'); lives(s);
  },
  'R8a-078'() {
    const s = new S('R8a-078', [{ command: ['Kitt Kanto, Mayhem Diva'], battlefield: ['Parallel Lives', 'Scute Swarm', ...n(5, 'Forest')], hand: ['Khalni Garden', 'Forest'] }, {}], T8);
    const kg = inz(s, 'Khalni Garden', 'hand'), fo = inz(s, 'Forest', 'hand'), cnt = () => s.note(`runner: You control ${ons(s, 'Scute Swarm').length} Scute Swarm(s), ${ons(s, 'Plant').length} Plant(s), ${ons(s, 'Insect').length} Insect(s)`); W(s, [ord(/^Khalni/i, /^Scute/i)], () => landNow(s, kg)); s.show('Khalni Garden played'); ch(s, kg); stack_(s); res(s, 'Scute Swarm trigger resolved'); cnt(); res(s, 'Khalni Garden trigger resolved'); cnt(); many(s, 'Plant'); many(s, 'Scute Swarm');
    goto_(s, 10, 'main1'); landNow(s, fo); s.show('Forest played'); stack_(s); each(s, 'trigger resolved', [], () => { cnt(); stack_(s); });
  },
  'R8a-082'() {
    const s = new S('R8a-082', [{ command: ['Henzie "Toolbox" Torre'], battlefield: ['Lab Dragon', 'Lab Ox', ...n(5, 'Forest')], hand: ['Mosswort Bridge', 'Rampant Rejuvenator'], library: ['Craterhoof Behemoth', 'Lab Rite', 'Lab Bear', 'Mountain', 'Forest', 'Swamp', 'Mountain'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const mb = inz(s, 'Mosswort Bridge', 'hand'), rr = inz(s, 'Rampant Rejuvenator', 'hand'), lb = s.t.players[0].zones.library, cb = lb[0], sw = lb[5], mo = lb[6]; landNow(s, mb); s.show('Bridge played'); ch(s, mb); stack_(s); res(s, 'hideaway resolved', [[/hideaway|exile/i, these(s, cb), 0]]); zone(s, 'exile'); seenBy(s, cb, 0); seenBy(s, cb, 1); lib(s); cast(s, rr, 0, n(4, 'Forest')); res(s, 'Rejuvenator resolved'); ch(s, rr); goto_(s, 10, 'main1');
    use(s, mb, other, 0, ['Forest']); s.show('Bridge activated'); stack_(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, rr, 1]]); res(s, 'Kill resolved'); stack_(s); res(s, 'Rejuvenator trigger resolved', [[/search|basic|library/i, these(s, sw, mo), 0, true]]); lands(s); stack_(s); res(s, 'Bridge ability resolved'); all(s); zone(s, 'exile'); ch(s, mb);
  },
  'R8a-086'() {
    const s = new S('R8a-086', [{ command: ['Aerid Konstrari'], battlefield: ['Lab Elf', 'The Great Mound', ...n(3, 'Mountain')], hand: ['Mjölnir, Hammer of Thor'] }, { battlefield: ['Lab Ox'] }], T8);
    const ae = cmd(s), elf = bf(s, 'Lab Elf'), gm = bf(s, 'The Great Mound'), mj = inz(s, 'Mjölnir, Hammer of Thor', 'hand'), ox = bf(s, 'Lab Ox', 1); fromEnd(s, 7, 1, 'end'); s.show("Opp's end step"); use(s, gm, says(/token/), 0, n(3, 'Mountain')); lands(s); res(s, 'Mound ability resolved'); const vi = mineAll(s).find((i) => /Vibranium/.test(s.name(i))); ch(s, vi); abs(s, vi); goto_(s, 8, 'main1'); ch(s, vi);
    cast(s, mj, 0, [...n(3, 'Mountain'), 'The Great Mound']); lands(s); res(s, 'Mjölnir resolved', [[/target/i, see(s, ox), 0]]); stack_(s); res(s, 'Mjölnir trigger resolved'); zones(s, 'graveyard'); attempt(s, 'Mjölnir equipped to Lab Elf', () => use(s, mj, kw('equip'), 0, ['Vibranium'], [[/target|equip/i, these(s, elf), 0]])); use(s, mj, kw('equip'), 0, ['Vibranium'], [[/target|equip/i, these(s, ae), 0]]); ch(s, vi); res(s, 'equip resolved'); ch(s, ae); att(s, [ae]); blk(s); dmg(s); people(s);
  },
  'R8a-090'() {
    const s = new S('R8a-090', [{ command: ['Tuvasa the Sunlit'], battlefield: n(3, 'Island'), hand: ['Overlord of the Hauntwoods', 'Mirrormade'] }, {}, {}, {}], T8);
    const ov = inz(s, 'Overlord of the Hauntwoods', 'hand'), mm = inz(s, 'Mirrormade', 'hand'), ev = () => mineAll(s).filter((i) => s.name(i) === 'Everywhere'); say(s, 'the Overlord is really cast for its impending cost on your turn 4, so that it is on record; the land token of that cast is taken off, as the position does not have it'); begin(s, 4, 'main1'); cast(s, ov, 0, 'self', [], { alt: 'impending' }); resAll(s, 'Overlord on the battlefield'); s.setup({ type: 'move', seat: 0, iids: ev(), to: 'exile' }); goto_(s, 8, 'main1'); const tu = cmd(s); ch(s, ov); ch(s, tu); all(s); cntHands(s);
    cast(s, mm, 0, n(3, 'Island')); stack_(s); ch(s, tu); res(s, 'Tuvasa trigger resolved'); cntHands(s); ch(s, tu); res(s, 'Mirrormade resolved', [[/as a copy|copy of/i, grab(s, 'Overlord of the Hauntwoods'), 0, true]]); ch(s, mm); ch(s, tu); stack_(s); res(s, 'its trigger resolved'); const e = ev()[0]; if (e) { ch(s, e); abs(s, e); } next(s, 'end'); s.show('your end step'); stack_(s); resAll(s, 'end step resolved'); ch(s, ov); ch(s, mm); ch(s, tu);
  },
  'R8a-094'() {
    const s = new S('R8a-094', [{ command: ['Vihaan, Goldwaker'], battlefield: ['Tempered Steel', 'The Reaver Cleaver', ...n(3, 'Plains'), ...n(3, 'Mountain')], hand: ['Bayek of Siwa'] }, {}], T8);
    const by = inz(s, 'Bayek of Siwa', 'hand'), rc = bf(s, 'The Reaver Cleaver'); begin(s, 6, 'main1'); cast(s, by, 0, n(3, 'Plains'), [], { faceDown: 'disguise' }); res(s, 'Bayek face down'); goto_(s, 8, 'main1'); const vi = cmd(s); token(s, 'Treasure', 1); const tr = treas(s)[0], cnt = () => { s.note(`runner: You control ${treas(s).length} Treasure(s)`); lives(s); }; tapd(s, tr, false); lands(s); ch(s, by); ch(s, vi); prio(s, 0); faceUp(s, by, 0, ['Plains', 'Plains', 'Mountain']); s.show('Bayek turned up'); stack_(s); who(s); ch(s, by); lands(s);
    use(s, rc, kw('equip'), 0, ['Plains', 'Mountain', 'Mountain'], [[/target|equip/i, see(s, by), 0]]); res(s, 'equip resolved'); ch(s, by); lands(s); next(s, 'beginning_of_combat'); stack_(s); res(s, 'Vihaan trigger resolved', [[/become|Vihaan/i, yes, 0]]); ch(s, tr); ch(s, by); att(s, [by, tr]); ch(s, by); ch(s, tr); blk(s); dmg(s); stack_(s); each(s, 'trigger resolved', [], cnt); dmg(s); stack_(s); each(s, 'trigger resolved', [], cnt); combat(s); all(s);
  },
  'R8a-098'() {
    const s = new S('R8a-098', [{ command: ['Kolodin, Triumph Caster'], battlefield: n(6, 'Mountain'), hand: ['Magmatic Galleon', 'Lab Bolt'] }, { battlefield: ['Lab Ox', ...n(4, 'Swamp')], hand: ['Lab Wrath'] }, {}], T8);
    const ko = cmd(s), mg = inz(s, 'Magmatic Galleon', 'hand'), ox = bf(s, 'Lab Ox', 1), cnt = () => s.note(`runner: You control ${treas(s).length} Treasure(s)`); cast(s, 'Lab Bolt', 0, ['Mountain'], [[/target/i, ox, 0]]); res(s, 'Bolt resolved'); ch(s, ox); cast(s, mg, 0, n(5, 'Mountain')); res(s, 'Galleon resolved', [ord(/^Kolodin/i, /^Magmatic/i), [/target/i, see(s, ox), 0]]); stack_(s); res(s, 'Galleon trigger resolved'); zones(s, 'graveyard'); cnt(); stack_(s); each(s, 'trigger resolved', [], () => { cnt(); ch(s, mg); });
    att(s, [mg], 2); blk(s); dmg(s); goto_(s, 9, 'main1'); ch(s, mg); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); res(s, 'Wrath resolved', [[/command/i, yes, 0]]); ch(s, mg); ch(s, ko); zones(s, 'graveyard'); zone(s, 'command'); all(s);
  },
  'R8a-102'() {
    const s = new S('R8a-102', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Lab Bear', "Witch's Clinic", ...n(3, 'Swamp'), ...n(3, 'Forest')] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const sk = cmd(s, 0, { '+1/+1': 2 }), be = bf(s, 'Lab Bear'), wc = bf(s, "Witch's Clinic"); ch(s, sk); next(s, 'beginning_of_combat'); attempt(s, "Witch's Clinic on Lab Bear", () => use(s, wc, other, 0, ['Swamp', 'Forest'], [[/target/i, these(s, be), 0]])); use(s, wc, other, 0, ['Swamp', 'Forest'], [[/target/i, these(s, sk), 0]]); res(s, 'Clinic resolved'); ch(s, sk); att(s, [sk]); blk(s); dmg(s); stack_(s); res(s, 'Skullbriar trigger resolved'); ch(s, sk); people(s); next(s, 'main2');
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, sk, 1]]); res(s, 'Kill resolved', [[/command/i, yes, 0]]); zone(s, 'command'); costs(s, sk); cast(s, sk, 0, [...n(2, 'Swamp'), ...n(2, 'Forest')], [], {}, 'command'); lands(s); res(s, 'Skullbriar resolved'); ch(s, sk); s.note(`keywords: ${JSON.stringify(s.chars(sk)?.keywords ?? null)}`); people(s);
  },
  'R8a-106'() {
    const s = new S('R8a-106', [{ command: ['Yarus, Roar of the Old Gods'], battlefield: n(6, 'Forest'), hand: ['Temur War Shaman'], library: ['Hauntwoods Shrieker'] }, { battlefield: ['Lab Ox', 'Lab Bear'] }], T8);
    cmd(s); const ts = inz(s, 'Temur War Shaman', 'hand'), hs = s.t.players[0].zones.library[0], ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1); cast(s, ts, 0, n(6, 'Forest')); res(s, 'Shaman resolved'); res(s, 'manifest resolved'); downs(s); ch(s, hs); abs(s, hs); seenBy(s, hs, 1); att(s, [hs]); blk(s, [[ox, hs]]); dmg(s); zone(s, 'graveyard'); stack_(s); res(s, 'Yarus trigger resolved', [[/target/i, see(s, be), 0]]); ch(s, hs); combat(s); cntHands(s); stack_(s); res(s, 'Shaman trigger resolved', [[/fight/i, yes, 0], [/target/i, see(s, be), 0]]); ch(s, hs); ch(s, ox); ch(s, be); zones(s, 'graveyard'); stack_(s); all(s);
  },
  'R8a-110'() {
    const s = new S('R8a-110', [{ command: ['Arcades, the Strategist'], battlefield: ['Wall of Junk', 'Wall of Frost', ...n(3, 'Island'), 'Plains'], hand: ['Plagon, Lord of the Beach'] }, { battlefield: ['Lab Ox', 'Lab Bear'] }], T8);
    const wj = bf(s, 'Wall of Junk'), wf = bf(s, 'Wall of Frost'), pl = inz(s, 'Plagon, Lord of the Beach', 'hand'), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1); cntHands(s); cast(s, pl, 0, n(3, 'Island')); res(s, 'Plagon resolved'); res(s, 'Plagon trigger resolved'); cntHands(s); goto_(s, 9, 'beginning_of_combat'); att(s, [ox, be], 0); use(s, pl, other, 0, ['Plains'], [[/target/i, these(s, wj), 0]]); res(s, 'Plagon ability resolved'); ch(s, wj); blk(s, [[wj, be], [wf, ox]]); stack_(s); if (s.snap.stack.items.length) resAll(s, 'blocking triggers resolved');
    dmg(s); ch(s, ox); ch(s, be); ch(s, wj); ch(s, wf); next(s, 'end_of_combat'); stack_(s); resAll(s, 'end of combat resolved'); zone(s, 'hand'); all(s); say(s, 'a tapped Forest is given to Opp here, to show what else untaps'); const f = s.t.players[1].zones.library.find((i) => s.name(i) === 'Forest'); toBf(s, f, 1); tapd(s, f); goto_(s, 11, 'upkeep'); ch(s, ox); ch(s, f);
  },
  'R8a-114'() {
    const s = new S('R8a-114', [{ command: ['Captain Kirk, Boldly Going'], battlefield: ['Planet Killer', ...n(3, 'Forest'), ...n(2, 'Plains')], hand: ['McCoy, Not a Bricklayer'] }, { battlefield: [...n(2, 'Swamp'), ...n(3, 'Mountain')], hand: ['Lab Kill'] }], T8);
    const pk = bf(s, 'Planet Killer'), mc = inz(s, 'McCoy, Not a Bricklayer', 'hand'); cast(s, mc, 0, [...n(3, 'Forest'), ...n(2, 'Plains')]); res(s, 'McCoy resolved'); res(s, 'McCoy trigger resolved'); ch(s, mc); ch(s, pk); next(s, 'beginning_of_combat'); tryNone(s); att(s, [pk]); blk(s); dmg(s); stack_(s); res(s, 'Planet Killer trigger resolved'); ch(s, pk); goto_(s, 9, 'main1'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, mc, 1]]); res(s, 'Kill resolved'); zone(s, 'graveyard'); ch(s, pk);
    goto_(s, 10, 'beginning_of_combat'); att(s, [pk]); blk(s); dmg(s); res(s, 'Planet Killer trigger resolved'); ch(s, pk); lives(s);
  },
  'R8a-118'() {
    const s = new S('R8a-118', [{ command: ['Toph, Hardheaded Teacher'], battlefield: ['Yedora, Grave Gardener', 'Cankerbloom', 'Forest', 'Mountain'], hand: ['Abrade'] }, { battlefield: ['Lab Relic'] }, { battlefield: ['Lab Ox'] }], T8);
    cmd(s); const ca = bf(s, 'Cankerbloom'), re = bf(s, 'Lab Relic', 1), ox = bf(s, 'Lab Ox', 2); use(s, ca, other, 0, ['Forest'], [[/target/i, these(s, re), 0], [/choose|mode/i, modesOf(s, /artifact/i), 0]]); s.show('Cankerbloom activated'); lands(s); stack_(s); res(s, 'Yedora trigger resolved', [[/return/i, yes, 0]]); ch(s, ca); abs(s, ca); seenBy(s, ca, 1); stack_(s); res(s, 'Cankerbloom ability resolved'); zones(s, 'graveyard'); lands(s);
    cast(s, 'Abrade', 0, ['Mountain', s.label(ca)], [[/target land/i, these(s, ca), 0], [/target creature/i, these(s, ox), 0], [/choose|mode/i, modesOf(s, /3 damage/i), 0]]); lands(s); stack_(s); res(s, 'Toph trigger resolved'); ch(s, ca); abs(s, ca); lands(s); res(s, 'Abrade resolved'); ch(s, ox); zones(s, 'graveyard'); ch(s, ca);
  },
  'R8a-122'() {
    const s = new S('R8a-122', [{ command: ['Seven of Nine'], battlefield: ['Vision, Synthezoid Avenger', 'Professor Onyx', 'Mountain'], hand: ['Lab Bolt'] }, { battlefield: ['Lab Ox', 'Lab Bear', ...n(2, 'Swamp')], hand: ['Lab Rite'] }], T8);
    const vi = bf(s, 'Vision, Synthezoid Avenger'), on_ = bf(s, 'Professor Onyx'), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1); counters(s, on_, 'loyalty', 5 - (s.t.cards[on_].counters.loyalty ?? 0)); fromEnd(s, 9, 1, 'main1'); ch(s, on_); cast(s, 'Lab Rite', 1, n(2, 'Swamp')); stack_(s); res(s, 'Rite resolved'); att(s, [[ox, 'Professor Onyx'], [be, 'Professor Onyx']]);
    cast(s, 'Lab Bolt', 0, ['Mountain'], [ord(/^Vision/i, /^Professor/i), [/Vision/i, modesOf(s, /counter/i), 0], [/target/i, be, 0]]); stack_(s); res(s, 'Onyx trigger resolved'); lives(s); res(s, 'Vision trigger resolved'); ch(s, vi); res(s, 'Bolt resolved'); ch(s, be); blk(s, [[vi, ox]]); dmg(s); ch(s, vi); ch(s, ox); ch(s, on_); zones(s, 'graveyard');
  },
  'R8a-126'() {
    const s = new S('R8a-126', [{ command: ['Kolodin, Triumph Caster'], battlefield: ['Weatherlight', 'Lab Ox', ...n(5, 'Plains')], hand: ['Salvation Engine'], graveyard: ['Reckoner Bankbuster'], library: ['Lab Bear', 'Alibou, Ancient Witness', 'Plains', 'Mountain', 'Lab Rite'] }, {}], T8);
    cmd(s); const we = bf(s, 'Weatherlight'), ox = bf(s, 'Lab Ox'), en = inz(s, 'Salvation Engine', 'hand'), rb = inz(s, 'Reckoner Bankbuster', 'graveyard'); cast(s, en, 0, n(5, 'Plains')); res(s, 'Engine resolved'); ch(s, en); res(s, 'Kolodin trigger resolved'); ch(s, en); use(s, we, kw('crew'), 0, [], [[/crew|tap/i, these(s, ox), 0]]); res(s, 'crew resolved'); ch(s, we); W(s, [[/target/i, these(s, rb), 0]], () => att(s, [en, we])); stack_(s); res(s, 'Engine trigger resolved', [[/target/i, these(s, rb), 0]]); ch(s, rb); ch(s, we); stack_(s); res(s, 'Kolodin trigger resolved'); ch(s, rb); combat(s);
    blk(s); dmg(s); stack_(s); res(s, 'Weatherlight trigger resolved', [[/look|reveal|hand|library|Weatherlight/i, grab(s, 'Alibou, Ancient Witness'), 0, true]]); zone(s, 'hand'); lib(s);
  },
  'R8a-130'() {
    const s = new S('R8a-130', [{ command: ['Toph, the First Metalbender'], battlefield: ['Black Panther, Wakandan King', ...n(7, 'Forest')], hand: ['The One Ring'] }, { battlefield: ['Lab Dragon', 'Lab Ox'] }], T8);
    const bp = bf(s, 'Black Panther, Wakandan King'), fo = perms(s, 'Forest').at(-1), ri = inz(s, 'The One Ring', 'hand'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); counters(s, fo, '+1/+1', 2); ch(s, fo); cast(s, ri, 0, n(4, 'Forest')); res(s, 'Ring resolved'); stack_(s); res(s, 'Ring trigger resolved'); cntHands(s); use(s, ri, other, 0, []); res(s, 'Ring ability resolved'); ch(s, ri); cntHands(s); lands(s); goto_(s, 9, 'beginning_of_combat'); att(s, [dr, ox], 0); blk(s, [[bp, ox]]);
    use(s, bp, other, 0, n(3, 'Forest'), [[/target/i, aim(s, fo, bp), 0, true]]); s.show('Panther activated'); lands(s); res(s, 'Panther ability resolved'); ch(s, fo); ch(s, bp); lives(s); cntHands(s); dmg(s); ch(s, bp); if (s.t.step !== 'combat_damage' || s.zoneOf(dr) === 'battlefield') dmg(s); zones(s, 'graveyard'); lives(s); goto_(s, 10, 'upkeep'); stack_(s); res(s, 'Ring upkeep trigger resolved'); lives(s);
  },
  'R8a-134'() {
    const s = new S('R8a-134', [{ command: ['Errant and Giada'], battlefield: ["Smuggler's Copter", 'Diversion Unit', 'Malcolm, Alluring Scoundrel', 'Island'], hand: ['Shark Typhoon', 'Island'], library: ['Lab Bear', 'Plains'] }, { battlefield: n(2, 'Island'), hand: ['Lab No'] }], T8);
    const sc = bf(s, "Smuggler's Copter"), du = bf(s, 'Diversion Unit'), ma = bf(s, 'Malcolm, Alluring Scoundrel'), st = inz(s, 'Shark Typhoon', 'hand'), be = s.t.players[0].zones.library[0]; counters(s, ma, 'chorus', 3); next(s, 'beginning_of_combat'); use(s, sc, kw('crew'), 0, [], [[/crew|tap/i, these(s, du), 0]]); res(s, 'crew resolved'); ch(s, sc); att(s, [sc, ma]); stack_(s); res(s, 'Copter trigger resolved', [[/discard/i, (q) => (q.kind === 'may' ? true : these(s, be)(q)), 0, true]]); zone(s, 'hand'); zone(s, 'graveyard'); blk(s); dmg(s); stack_(s);
    res(s, 'Malcolm trigger resolved', [[/cast/i, (q) => (q.kind === 'may' ? true : these(s, st)(q)), 0], [/discard/i, these(s, st), 0]]); ch(s, ma); zone(s, 'hand'); stack_(s); who(s); cast(s, 'Lab No', 1, n(2, 'Island'), [[/target/i, 'Shark Typhoon', 1]]); lands(s, 1); use(s, du, other, 0, ['Island'], [[/target/i, 'Lab No', 0]]); s.show('Diversion Unit activated'); stack_(s); res(s, 'its ability resolved', [[/pay/i, false, 1]]); stack_(s); if (s.snap.stack.items.length) res(s, 'next resolved'); all(s); zones(s, 'graveyard');
  },
  'R8a-138'() {
    const s = new S('R8a-138', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['Spear Spewer', 'Mountain'], library: ['Lightning Bolt'] }, { battlefield: ['Lab Ox'] }], T8);
    const dd = cmd(s), sp = bf(s, 'Spear Spewer'), lb = s.t.players[0].zones.library[0], ox = bf(s, 'Lab Ox', 1); att(s, [dd]); res(s, 'attack trigger resolved'); zone(s, 'exile'); lives(s); stack_(s); res(s, 'other trigger resolved'); lives(s); blk(s, [[ox, dd]]); offered(s, lb); costs(s, lb); cast(s, lb, 0, ['Mountain'], [[/target/i, see(s, ox), 0]], {}, 'exile'); lands(s); res(s, 'Bolt resolved'); zones(s, 'graveyard'); dmg(s); people(s); ch(s, dd); next(s, 'main2'); use(s, sp, other, 0, []); res(s, 'Spewer ability resolved'); lives(s); stack_(s); if (s.snap.stack.items.length) res(s, 'Daredevil trigger resolved'); people(s);
  },
  'R8a-142'() {
    const s = new S('R8a-142', [{ command: ['Tyvar the Bellicose'], battlefield: ['Poison-Tip Archer', 'Lab Elf', ...n(8, 'Forest')], hand: ['Craterhoof Behemoth'] }, { battlefield: ['Lab Dragon', 'Lab Ox'] }], T8);
    const ty = cmd(s), ar = bf(s, 'Poison-Tip Archer'), elf = bf(s, 'Lab Elf'), cr = inz(s, 'Craterhoof Behemoth', 'hand'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); cast(s, cr, 0, n(8, 'Forest')); res(s, 'Craterhoof resolved'); res(s, 'Craterhoof trigger resolved'); all(s); att(s, [ty, ar, elf, cr]); stack_(s); res(s, 'Tyvar trigger resolved'); for (const i of [ty, ar, elf, cr]) s.note(`${s.name(i)} keywords: ${JSON.stringify(s.chars(i)?.keywords ?? null)}`); blk(s, [[dr, ty], [ox, cr]]);
    dmg(s, [[/divide|assign/i, divideBy(s, (l) => (/Dragon/.test(l) ? 1 : 8)), 0], [/divide|assign/i, divideBy(s, (l) => (/Ox/.test(l) ? 3 : 6)), 0]]); zones(s, 'graveyard'); stack_(s); each(s, 'Archer trigger resolved', [], () => lives(s)); all(s);
  },
  'R8a-146'() {
    const s = new S('R8a-146', [{ command: ['Kitt Kanto, Mayhem Diva'], battlefield: ['Drumbellower', 'Lab Ox', ...n(2, 'Forest')], hand: ['Heroic Intervention'] }, { battlefield: ['Lab Dragon', 'Lab Bear', 'Mountain'], hand: ['Lab Bolt'] }], T8);
    const db = bf(s, 'Drumbellower'), ox = bf(s, 'Lab Ox'), dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 1); att(s, [db, ox]); blk(s); dmg(s); ch(s, db); ch(s, ox); goto_(s, 9, 'upkeep'); ch(s, db); ch(s, ox); stack_(s); next(s, 'beginning_of_combat'); att(s, [dr, be], 0); blk(s, [[db, dr], [ox, be]]); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, db, 1]]); cast(s, 'Heroic Intervention', 0, n(2, 'Forest')); stack_(s); res(s, 'Intervention resolved'); ch(s, db); res(s, 'Bolt dealt with'); ch(s, db); dmg(s); ch(s, db); s.note(`damage marked on Drumbellower: ${JSON.stringify(s.t.cards[db].damage ?? null)}`); ch(s, dr); zones(s, 'graveyard'); lives(s);
  },
  'R8a-150'() {
    const s = new S('R8a-150', [{ command: ['Tuvasa the Sunlit'], battlefield: ['Weaver of Harmony', 'Enduring Vitality', 'Brokers Ascendancy', 'Elspeth, Storm Slayer', 'Forest'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const we = bf(s, 'Weaver of Harmony'), ev = bf(s, 'Enduring Vitality'), el = bf(s, 'Elspeth, Storm Slayer'), see3 = () => { ch(s, we); ch(s, ev); ch(s, el); }; counters(s, el, 'loyalty', 5 - (s.t.cards[el].counters.loyalty ?? 0)); see3(); next(s, 'end'); s.show('your end step'); stack_(s); use(s, we, other, 0, ['Forest'], [[/target/i, yesAll(s), 0]]); s.show('Weaver activated'); lands(s); stack_(s); res(s, 'Weaver ability resolved', [[/new target/i, [], 0]]); stack_(s); res(s, 'copy resolved'); see3(); stack_(s);
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, we, 1]]); res(s, 'Kill resolved'); see3(); stack_(s); res(s, 'original resolved'); see3();
  },
  'R8a-154'() {
    const s = new S('R8a-154', [{ command: ['Ingris Stingerquill'], battlefield: n(2, 'Mountain'), hand: ['D-7 Battle Cruiser', 'Lab Ox'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const ox = byHand(s, 'Lab Ox'), dc = inz(s, 'D-7 Battle Cruiser', 'hand'); cast(s, dc, 0, n(2, 'Mountain')); res(s, 'Cruiser resolved'); ch(s, dc); use(s, dc, kw('station'), 0, [], [[/station|tap/i, these(s, ox), 0]]); s.show('station activated'); ch(s, ox); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, ox, 1]]); res(s, 'Kill resolved'); zone(s, 'graveyard'); stack_(s); res(s, 'station resolved'); ch(s, dc); abs(s, dc);
    next(s, 'beginning_of_combat'); s.show('beginning of combat'); stack_(s); res(s, 'Cruiser trigger resolved'); const kl = mineAll(s).find((i) => /Klingon/.test(s.name(i))); ch(s, kl); attempt(s, 'station by tapping the new token', () => use(s, dc, kw('station'), 0, [], [[/station|tap/i, these(s, kl), 0]])); att(s, [kl]); blk(s); dmg(s); next(s, 'end'); s.show('your end step'); stack_(s); resAll(s, 'end step resolved'); all(s);
  },
  'R8a-158'() {
    const s = new S('R8a-158', [{ command: ['Tuvasa the Sunlit'], battlefield: ['Shark Typhoon', 'Enduring Vitality', ...n(2, 'Forest'), 'Plains'], hand: ['Sterling Grove'], library: ['Forest', 'Overlord of the Hauntwoods'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, { battlefield: ['Plains'], hand: ['Wear // Tear'] }, {}], T8);
    const ty = bf(s, 'Shark Typhoon'), ev = bf(s, 'Enduring Vitality'), gr = inz(s, 'Sterling Grove', 'hand'), ov = s.t.players[0].zones.library[1], wt = inz(s, 'Wear', 'hand', 2); cast(s, gr, 0, ['Forest', 'Plains']); stack_(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, ev), 1]]); stack_(s); res(s, 'Kill resolved'); stack_(s); res(s, 'Vitality trigger resolved'); ch(s, ev); stack_(s); res(s, 'Typhoon trigger resolved'); const sh = on(s, 'Shark'); ch(s, sh); res(s, 'Grove resolved'); all(s); who(s);
    prio(s, 2); costs(s, wt, 2, { half: 1 }); attempt(s, 'Tear on Shark Typhoon', () => cast(s, wt, 2, ['Plains'], [[/target/i, these(s, ty), 2]], { half: 1 })); cast(s, wt, 2, ['Plains'], [[/target/i, these(s, gr), 2]], { half: 1 }); s.show('Tear cast'); stack_(s); abs(s, sh); attempt(s, "Sterling Grove's ability paid by tapping the Shark", () => use(s, gr, other, 0, ['Shark:G'])); use(s, gr, other, 0, ['Forest']); s.show('Grove activated'); lands(s); zone(s, 'graveyard'); stack_(s); res(s, 'Grove ability resolved', [[/search|library/i, these(s, ov), 0]]); lib(s, 0, 4); res(s, 'Tear dealt with'); all(s); zones(s, 'graveyard');
  },
  'R8a-162'() {
    const s = new S('R8a-162', [{ command: ['Scion of the Ur-Dragon'], battlefield: ['Miirym, Sentinel Wyrm', ...n(6, 'Mountain')], hand: ['Hellkite Charger', 'Noxious Revival'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}], T8);
    const mi = bf(s, 'Miirym, Sentinel Wyrm'), hc = inz(s, 'Hellkite Charger', 'hand'), nr = inz(s, 'Noxious Revival', 'hand'); cast(s, hc, 0, n(6, 'Mountain')); res(s, 'Charger resolved'); stack_(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, hc, 1]]); res(s, 'Kill resolved'); zone(s, 'graveyard'); stack_(s); costs(s, nr); cast(s, nr, 0, [], [[/pay 2 life/i, true, 0], [/target/i, these(s, hc), 0]]); lives(s); stack_(s); res(s, 'Revival resolved'); lib(s, 0, 2); zone(s, 'graveyard'); res(s, 'Miirym trigger resolved');
    const tok = mineAll(s).find((i) => s.t.cards[i].isToken); ch(s, tok); stack_(s); att(s, [mi, tok]); stack_(s); res(s, 'attack trigger resolved', [[/pay/i, false, 0]]); blk(s); dmg(s);
  },
  'R8a-166'() {
    const s = new S('R8a-166', [{ command: ['Goro-Goro and Satoru'], battlefield: [...n(3, 'Mountain'), 'Island'], hand: ['Daring Piracy', 'Swan Song'] }, { battlefield: ['Lab Bear', 'Island'], hand: ['Swan Song'] }], T8);
    cmd(s); const dp = inz(s, 'Daring Piracy', 'hand'), ss = inz(s, 'Swan Song', 'hand'), os = inz(s, 'Swan Song', 'hand', 1), be = bf(s, 'Lab Bear', 1), birds = () => s.note(`runner: Birds: You ${ons(s, 'Bird', 0).length}, Opp ${ons(s, 'Bird', 1).length}`); cast(s, dp, 0, n(3, 'Mountain')); cast(s, os, 1, ['Island'], [[/target/i, 'Daring Piracy', 1]]); stack_(s); cast(s, ss, 0, ['Island'], [[/target/i, 'Swan Song', 0]]); s.show('both Swan Songs on the stack'); stack_(s); res(s, 'your Swan Song resolved'); birds(); stack_(s); res(s, 'Piracy resolved'); birds(); all(s);
    next(s, 'beginning_of_combat'); stack_(s); res(s, 'Piracy trigger resolved'); const pi = on(s, 'Pirate'), bi = on(s, 'Bird', 1); ch(s, pi); ch(s, bi); att(s, [pi]); tryBlk(s, 'the Bird alone blocks', [[bi, pi]]); tryBlk(s, 'Bird and Lab Bear block', [[bi, pi], [be, pi]]); blk(s); dmg(s); stack_(s); res(s, 'Goro-Goro trigger resolved'); all(s); next(s, 'end'); s.show('your end step'); stack_(s); resAll(s, 'end step resolved'); all(s); zone(s, 'exile');
  },
  'R8a-170'() {
    const s = new S('R8a-170', [{ command: ['Yarus, Roar of the Old Gods'], battlefield: ['Hauntwoods Shrieker', ...n(2, 'Forest')], library: ['Experiment Twelve', 'Lab Rite'] }, { battlefield: ['Mountain'], hand: ['Lab Bolt'] }], T8);
    const hs = bf(s, 'Hauntwoods Shrieker'), et = s.t.players[0].zones.library[0]; att(s, [hs]); res(s, 'manifest dread resolved', [[/manifest|dread|face down|battlefield/i, these(s, et), 0]]); downs(s); seenBy(s, et, 0); seenBy(s, et, 1); zone(s, 'graveyard'); combat(s); use(s, hs, other, 0, n(2, 'Forest'), [[/target/i, these(s, et), 0]]); s.show('Shrieker activated'); lands(s); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, these(s, et), 1]]); stack_(s); res(s, 'Bolt resolved'); ch(s, et);
    res(s, 'Shrieker ability resolved', [[/face up|turn/i, yes, 0]]); ch(s, et); stack_(s); res(s, 'Experiment trigger resolved'); ch(s, et); blk(s); dmg(s);
  },
  'R8a-174'() {
    const s = new S('R8a-174', [{ command: ['Seven of Nine'], battlefield: ['Kobayashi Maru Scenario', 'Graviton, Fundamental Force'] }, { battlefield: ['Pond Prophet', 'Poison-Tip Archer'] }], T8);
    const km = bf(s, 'Kobayashi Maru Scenario'), gv = bf(s, 'Graviton, Fundamental Force'), pp = bf(s, 'Pond Prophet', 1), ar = bf(s, 'Poison-Tip Archer', 1); begin(s, 8, 'upkeep', [[/Kobayashi/i, modesOf(s, /Sensors|Draw two/i), 0]]); s.show('your upkeep'); stack_(s); cntHands(s); res(s, 'Sensors resolved', [[/choose 1 for Graviton/i, modesOf(s, /^Tap target/i), 0], [/target/i, these(s, ar), 0]]); cntHands(s); stack_(s); res(s, 'Graviton trigger resolved'); ch(s, ar); next(s, 'draw'); s.show('draw step'); cntHands(s); stack_(s); att(s, [gv]); blk(s); dmg(s);
    goto_(s, 9, 'end'); attempt(s, 'Sensors chosen again', () => { goto_(s, 10, 'upkeep', [[/Kobayashi/i, modesOf(s, /Sensors|Draw two/i), 0]]); return !!s.snap.stack.items.length; }); attempt(s, 'Hail with Poison-Tip Archer', () => { goto_(s, 10, 'upkeep', [[/choose 1 for Kobayashi/i, modesOf(s, /Hail|Return up to/i), 0], [/target/i, these(s, ar), 0]]); return !!s.snap.stack.items.length; });
    goto_(s, 10, 'upkeep', [[/choose 1 for Kobayashi/i, modesOf(s, /Hail|Return up to/i), 0], [/target/i, these(s, pp), 0]]); s.show('your next upkeep'); stack_(s); res(s, 'Hail resolved'); zone(s, 'hand', 1); all(s, 1); next(s, 'draw'); s.show('draw step'); cntHands(s); stack_(s); lives(s); ch(s, km);
  },
  'R8a-178'() {
    const s = new S('R8a-178', [{ command: ['Beorn the Fierce'], battlefield: ['Haywire Mite', 'Lab Bear', 'Forest'] }, { battlefield: ['Lab Shrine'] }], T8);
    const bn = cmd(s), hm = bf(s, 'Haywire Mite'), be = bf(s, 'Lab Bear'), sh = bf(s, 'Lab Shrine', 1); ch(s, bn); cntHands(s); next(s, 'beginning_of_combat', [[/target/i, these(s, hm), 0]]); s.show('beginning of combat'); stack_(s); res(s, 'Beorn trigger resolved'); ch(s, hm); ch(s, be); cntHands(s); att(s, [hm, be]); blk(s); dmg(s); next(s, 'main2'); use(s, hm, other, 0, ['Forest'], [[/target/i, these(s, sh), 0]]); s.show('Mite activated'); stack_(s); res(s, 'top of the stack resolved'); lives(s); stack_(s); res(s, 'next resolved'); lives(s); zones(s, 'exile'); zones(s, 'graveyard'); s.note(`Haywire Mite in the graveyard: ${s.t.defs[s.t.cards[hm].defId].typeLine}; counters ${JSON.stringify(s.t.cards[hm].counters)}`);
  },
  'R8a-182'() {
    const s = new S('R8a-182', [{ command: ['Vihaan, Goldwaker'], battlefield: ['Elspeth, Storm Slayer', 'Locke, Treasure Hunter', ...n(4, 'Mountain')], hand: ['Mines of Moria'], graveyard: ['Lab Rite', 'Lab Kill'], library: ['Swamp'] }, { library: ['Lightning Bolt'] }], T8);
    const el = bf(s, 'Elspeth, Storm Slayer'), lo = bf(s, 'Locke, Treasure Hunter'), mm = inz(s, 'Mines of Moria', 'hand'), sw = s.t.players[0].zones.library[0], lb = s.t.players[1].zones.library[0], [ri, ki] = ['Lab Rite', 'Lab Kill'].map((x) => inz(s, x, 'graveyard')), cnt = () => s.note(`runner: You control ${treas(s).length} Treasure(s), ${ons(s, 'Soldier').length} Soldier(s)`); counters(s, el, 'loyalty', 5 - (s.t.cards[el].counters.loyalty ?? 0)); landNow(s, mm); ch(s, mm); use(s, el, loy(1), 0, []); ch(s, el); res(s, '+1 resolved'); cnt();
    att(s, [lo]); stack_(s); res(s, 'Locke trigger resolved'); zones(s, 'graveyard'); cnt(); offered(s, lb); offered(s, sw); offered(s, ri); costs(s, lb); cast(s, lb, 0, ['Treasure:R'], [[/target/i, 'p1', 0]], {}, 'graveyard'); s.show('Bolt cast'); cnt(); res(s, 'Bolt resolved'); lives(s); zones(s, 'graveyard'); blk(s); dmg(s); next(s, 'main2'); use(s, mm, other, 0, n(4, 'Mountain'), [[/exile/i, these(s, sw, ri, ki), 0]]); s.show('Mines activated'); lands(s); zones(s, 'exile'); zone(s, 'graveyard'); res(s, 'Mines ability resolved'); cnt();
  },
  'R8a-186'() {
    const s = new S('R8a-186', [{ command: ['Toph, Greatest Earthbender'], battlefield: ['The Legend of Kyoshi', 'Bumi, Unleashed', ...n(3, 'Forest')], hand: ['Lab Rite', 'Lab Bear'], library: ['Lab Elf'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    say(s, 'the hand is two cards before the draw step, three after it'); const ky = bf(s, 'The Legend of Kyoshi'), bu = bf(s, 'Bumi, Unleashed'), fo = perms(s, 'Forest')[0]; counters(s, ky, 'lore', 1 - (s.t.cards[ky].counters.lore ?? 0)); begin(s, 8, 'main1', [[/target/i, these(s, fo), 0]]); s.show('your first main phase'); ch(s, ky); cntHands(s); stack_(s); res(s, 'chapter II resolved', [[/target/i, these(s, fo), 0]]); ch(s, fo); abs(s, fo); s.note(`sources for {U}: ${JSON.stringify(s.sources(['Forest:U'], 0))}`); att(s, [bu, fo]); blk(s); dmg(s); lands(s); stack_(s); res(s, 'Bumi trigger resolved'); lands(s); ch(s, bu);
    goto_(s, 8, 'beginning_of_combat'); s.show('additional combat'); tryAtt(s, 'Bumi attacks', [[bu, 1]]); att(s, [fo]); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, fo), 1]]); res(s, 'Kill resolved'); zone(s, 'graveyard'); stack_(s); res(s, 'earthbend trigger resolved'); ch(s, fo); abs(s, fo); lives(s); goto_(s, 10, 'main1'); s.show('your next first main phase'); ch(s, ky); stack_(s); res(s, 'chapter III resolved'); ch(s, ky); abs(s, ky); attempt(s, 'Avatar Kyoshi tapped for mana', () => use(s, ky, mana, 0, [], [], { face: s.t.cards[ky].faceIndex ?? 0, color: 'G' }));
  },
  'R8a-190'() {
    const s = new S('R8a-190', [{ command: ['Errant and Giada'], battlefield: ['Jackdaw Savior', 'Dorothea, Vengeful Victim', 'Plains', ...n(2, 'Island')], graveyard: ['Mother of Runes', 'Malcolm, Alluring Scoundrel'], exile: ['Lab Elf'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const js = bf(s, 'Jackdaw Savior'), dv = bf(s, 'Dorothea, Vengeful Victim'), mr = inz(s, 'Mother of Runes', 'graveyard'), ma = inz(s, 'Malcolm, Alluring Scoundrel', 'graveyard'); att(s, [dv]); stack_(s); if (s.snap.stack.items.length) res(s, 'attack trigger resolved'); blk(s); dmg(s); next(s, 'end_of_combat'); s.show('end of combat'); stack_(s); const was = s.t; s.setup({ type: 'move', seat: 0, iids: [inz(s, 'Lab Elf', 'exile')], to: 'graveyard' }); say(s, 'for the next try only, a Lab Elf (mana value 1) is in the graveyard too, so that the engine has to ask for the target'); attempt(s, 'Dorothea is sacrificed and Savior targets Malcolm', () => { res(s, 'Dorothea sacrificed', [[/target/i, these(s, ma), 0]]); return !!s.snap.stack.items.length; }); s.t = was; s.lastStack = ''; say(s, 'the Lab Elf is gone from the graveyard again'); res(s, 'Dorothea trigger resolved', [[/target/i, these(s, mr), 0]]); zone(s, 'graveyard'); stack_(s); res(s, 'Savior trigger resolved'); all(s);
    next(s, 'main2'); costs(s, dv); cast(s, dv, 0, ['Plains', ...n(2, 'Island')], [[/target|enchant/i, these(s, js), 0]], { alt: 'disturb' }, 'graveyard'); s.show('Dorothea cast'); lands(s); res(s, 'it resolved'); ch(s, dv); ch(s, js); goto_(s, 9, 'main1'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, js, 1]]); res(s, 'Kill resolved', [[/target/i, these(s, ma), 0]]); zone(s, 'graveyard'); zone(s, 'exile'); stack_(s); res(s, 'Savior trigger resolved'); all(s);
  },
  'R8a-194'() {
    const s = new S('R8a-194', [{ command: ['Toph, the First Metalbender'], battlefield: ['Annie Joins Up', 'Plains', 'Forest'], hand: ['Portable Hole'] }, { battlefield: ['Haywire Mite', ...n(2, 'Swamp')], hand: ['Lab Kill'] }, { battlefield: ['Pond Prophet', 'Lab Ox'] }], T8);
    cmd(s); const ph = inz(s, 'Portable Hole', 'hand'), fo = bf(s, 'Forest'), hm = bf(s, 'Haywire Mite', 1), pp = bf(s, 'Pond Prophet', 2); cast(s, ph, 0, ['Plains']); res(s, 'Hole resolved', [[/target/i, these(s, pp), 0]]); stack_(s); res(s, 'Hole trigger resolved'); zones(s, 'exile'); stack_(s); next(s, 'end', [[/target/i, aim(s, ph, fo), 0, true]]); s.show('your end step'); stack_(s); each(s, 'Toph trigger resolved', [], () => { ch(s, ph); ch(s, fo); }); goto_(s, 9, 'main1'); cntHands(s);
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, ph), 1]]); res(s, 'Kill resolved'); zones(s, 'exile'); all(s, 2); stack_(s); res(s, 'top trigger resolved', [[/target/i, these(s, hm), 0]]); ch(s, ph); stack_(s); res(s, 'next trigger resolved', [[/target/i, these(s, hm), 0]]); zones(s, 'exile'); cntHands(s); lives(s); stack_(s); if (s.snap.stack.items.length) res(s, 'last trigger resolved'); cntHands(s);
  },
  'R8a-198'() {
    const s = new S('R8a-198', [{ command: ['Kambal, Profiteering Mayor'] }, { battlefield: ['Daring Piracy'], hand: ['Khalni Garden'] }, { battlefield: ["Urabrask's Forge"] }], T8);
    cmd(s); const kg = inz(s, 'Khalni Garden', 'hand', 1), fo = bf(s, "Urabrask's Forge", 2); counters(s, fo, 'oil', 2, 2); fromEnd(s, 9, 1, 'main1'); play_(s, kg, 'plays Khalni Garden'); stack_(s); each(s, 'trigger resolved', [], () => { all(s); lives(s); stack_(s); }); next(s, 'beginning_of_combat'); s.show("Opp's combat"); stack_(s); each(s, 'trigger resolved', [], () => { all(s, 1); all(s); stack_(s); }); lives(s); next(s, 'end'); s.show("Opp's end step"); stack_(s); resAll(s, 'end step resolved'); all(s, 1);
    goto_(s, 10, 'beginning_of_combat'); s.show("Cara's combat"); stack_(s); each(s, 'trigger resolved', [], () => { all(s, 2); all(s); lives(s); stack_(s); }); next(s, 'end'); s.show("Cara's end step"); stack_(s); resAll(s, 'end step resolved'); all(s, 2); all(s); lives(s);
  },
  'R8a-202'() {
    const s = new S('R8a-202', [{ command: ['Raph & Mikey, Troublemakers'], battlefield: ['Raphael, Ninja Destroyer', ...n(10, 'Forest')], hand: ['Kogla and Yidaro', 'Apex Altisaur'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Ox'] }], T8);
    const ra = bf(s, 'Raphael, Ninja Destroyer'), ky = inz(s, 'Kogla and Yidaro', 'hand'), aa = inz(s, 'Apex Altisaur', 'hand'), dr = bf(s, 'Lab Dragon', 1), o2 = bf(s, 'Lab Ox', 2), o3 = bf(s, 'Lab Ox', 3); att(s, [ra]); attempt(s, 'Opp declares no block', () => { down(s); up(s, [s.t.activeSeat]); s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'declare_blockers', blockers: [] }, 'no blocks'); s.note(`runner: ${s.snap?.pending ? 'the question above is open' : 'nothing is asked'}; the step is ${s.t.step}`); if (s.snap?.pending) s.reply({ raw: [] }); s.note(`runner: after answering "no blocks" the step is ${s.t.step}, ${s.snap?.pending ? 'the question is still open' : 'nothing is asked'}`); return !s.snap?.pending; }); blk(s, [[dr, ra]]); dmg(s); ch(s, dr); zone(s, 'graveyard'); stack_(s); float(s); res(s, 'Raphael trigger resolved'); float(s); next(s, 'main2'); float(s);
    costs(s, ky); cast(s, ky, 0, n(2, 'Forest')); float(s); lands(s); res(s, 'Kogla resolved', [[/choose 1 for/i, modesOf(s, /fight/i), 0], [/target/i, these(s, o2), 0]]); stack_(s); res(s, 'Kogla trigger resolved'); ch(s, ky); ch(s, o2); costs(s, aa); cast(s, aa, 0, n(8, 'Forest')); float(s); lands(s); res(s, 'Altisaur resolved', [[/target/i, these(s, dr), 0]]); stack_(s); res(s, 'Altisaur trigger resolved', [[/target/i, these(s, o3), 0]]); ch(s, aa); ch(s, dr); stack_(s); res(s, 'next trigger resolved', [[/target/i, see(s, []), 0]]); ch(s, aa); ch(s, o3); stack_(s); if (s.snap.stack.items.length) res(s, 'last trigger resolved'); ch(s, aa); zones(s, 'graveyard');
  },
  'R8a-206'() {
    const s = new S('R8a-206', [{ command: ['Seven of Nine'], battlefield: ['Silent Hallcreeper', 'Vision, Synthezoid Avenger', 'Mountain'], hand: ['Lab Bolt'] }, {}], T8);
    const sh = bf(s, 'Silent Hallcreeper'), vi = bf(s, 'Vision, Synthezoid Avenger'); cntHands(s); att(s, [sh]); blk(s); dmg(s, [[/Hallcreeper/i, modesOf(s, /^Draw a card/i), 0]]); stack_(s); res(s, 'Hallcreeper trigger resolved'); cntHands(s); goto_(s, 10, 'beginning_of_combat'); att(s, [sh]); blk(s); attempt(s, 'the draw mode chosen again', () => { dmg(s, [[/Hallcreeper/i, modesOf(s, /^Draw a card/i), 0]]); return !!s.snap.stack.items.length; }); dmg(s, [[/choose 1 for/i, modesOf(s, /becomes a copy/i), 0], [/target/i, these(s, vi), 0]]); stack_(s);
    res(s, 'Hallcreeper trigger resolved', [[/legend|keep/i, these(s, sh), 0]]); ch(s, sh); s.note(`Vision (the first one) is in ${s.zoneOf(vi)}`); zone(s, 'graveyard'); goto_(s, 11, 'upkeep'); cast(s, 'Lab Bolt', 0, ['Mountain'], [[/choose 1 for/i, modesOf(s, /counter/i), 0], [/target/i, 'p1', 0]]); stack_(s); res(s, 'Vision trigger resolved'); ch(s, sh); res(s, 'Bolt resolved'); lives(s);
  },
  'R8a-210'() {
    const s = new S('R8a-210', [{ command: ['Galadriel, Light of Valinor'], battlefield: ['Eternal Witness', ...n(2, 'Plains')], hand: ['Parting Gust'] }, { battlefield: ['Lab Ox', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const ew = bf(s, 'Eternal Witness'), pg = inz(s, 'Parting Gust', 'hand'), ox = bf(s, 'Lab Ox', 1); fromEnd(s, 9, 1, 'main1'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, ew), 1]]); cast(s, pg, 0, n(2, 'Plains'), [[/gift/i, [], 0], [/target/i, these(s, ew), 0]]); stack_(s); res(s, 'Gust resolved'); zones(s, 'exile'); all(s, 1); res(s, 'Kill dealt with'); zones(s, 'graveyard'); next(s, 'end'); s.show("Opp's end step"); stack_(s); res(s, 'return resolved', [[/target/i, these(s, pg), 0]]); ch(s, ew); stack_(s); res(s, 'Witness trigger resolved', [[/return/i, yes, 0]]); zone(s, 'hand');
    goto_(s, 10, 'main1'); cast(s, pg, 0, n(2, 'Plains'), [[/gift/i, see(s, 'p1'), 0], [/target/i, these(s, ox), 0]]); stack_(s); res(s, 'Gust resolved'); all(s, 1); zones(s, 'exile'); next(s, 'end'); s.show('your end step'); stack_(s); goto_(s, 11, 'upkeep'); zones(s, 'exile'); all(s, 1);
  },
  'R8a-214'() {
    const s = new S('R8a-214', [{ command: ['Captain Howler, Sea Scourge'], battlefield: ['Shoreline Looter', 'Inkmoth Nexus', ...n(3, 'Island')], hand: ['Ominous Seas'] }, {}], T8);
    cmd(s); const sl = bf(s, 'Shoreline Looter'), nx = bf(s, 'Inkmoth Nexus'), os = inz(s, 'Ominous Seas', 'hand'), land = (q) => { if (q.kind === 'may') return true; s.note(`runner: offered: ${(q.among ?? []).map((i) => s.name(i)).join(', ')}`); return (q.among ?? []).slice(0, 1); }; next(s, 'beginning_of_combat'); use(s, nx, other, 0, ['Island']); res(s, 'Nexus ability resolved'); ch(s, nx); att(s, [nx, sl]); use(s, os, kw('cycling'), 0, n(2, 'Island'), [[/target/i, these(s, nx), 0]], { zone: 'hand' }); s.show('Seas cycled'); lands(s); stack_(s); res(s, 'Howler trigger resolved'); ch(s, nx); cntHands(s); res(s, 'cycling resolved'); cntHands(s);
    blk(s); dmg(s, [ord(/^Shoreline/i, /./)]); people(s); stack_(s); res(s, 'top trigger resolved'); cntHands(s); res(s, 'Looter trigger resolved', [[/discard/i, land, 0], [/target/i, these(s, sl), 0]]); cntHands(s); zone(s, 'graveyard'); stack_(s); res(s, 'Howler trigger resolved', [[/target/i, these(s, sl), 0]]); ch(s, sl); cntHands(s); stack_(s); people(s);
  },
  'R8a-218'() {
    const s = new S('R8a-218', [{ command: ['Ozai, the Phoenix King'], battlefield: ['Electro, Assaulting Battery', 'The Legend of Roku', ...n(4, 'Mountain')], hand: ['Lightning Bolt'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const el = bf(s, 'Electro, Assaulting Battery'), ro = bf(s, 'The Legend of Roku'); counters(s, ro, 'lore', 1 - (s.t.cards[ro].counters.lore ?? 0)); begin(s, 8, 'main1'); s.show('your first main phase'); ch(s, ro); stack_(s); res(s, 'chapter II resolved', [[/colou?r|mana/i, (q) => { s.note(`runner: asked for a colour: ${q.kind} ${JSON.stringify(q.options ?? q.colors ?? null)}`); return q.options ? Math.max(0, q.options.findIndex((o) => /red|\{?R\}?$/i.test(o))) : 'R'; }, 0]]); float(s); cast(s, 'Lightning Bolt', 0, ['Mountain'], [[/target/i, 'p1', 0]]); float(s); lands(s); stack_(s); res(s, 'Electro trigger resolved'); float(s); res(s, 'Bolt resolved'); lives(s);
    next(s, 'beginning_of_combat'); float(s); att(s, [el]); float(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, el), 1]]); res(s, 'Kill resolved'); zone(s, 'graveyard'); float(s); stack_(s); attempt(s, 'X = 6 for the trigger', () => { res(s, 'Electro trigger with X = 6', [[/pay|\bX\b/i, ((k) => (q) => (q.kind === 'number' ? 6 : q.kind === 'pay' && k++ ? false : payWith(s, 6, n(3, 'Mountain'))(q)))(0), 0, true], [/target|which player/i, see(s, 'p1'), 0]]); return s.t.cards[el] && lives(s) === undefined; }); res(s, 'Electro trigger resolved', [[/pay|\bX\b/i, (q) => { s.note(`runner: ${q.kind} ${q.min ?? ''}-${q.max ?? ''}`); return payWith(s, 5, n(3, 'Mountain'))(q); }, 0, true], [/target|which player/i, see(s, 'p1'), 0]]); float(s); lands(s); stack_(s); res(s, 'the ability that follows resolved', [[/target|which player/i, see(s, 'p1'), 0]]); lives(s); next(s, 'main2'); s.show('main phase after the combat'); lives(s);
  },
});
