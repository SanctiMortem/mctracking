// @ts-nocheck
/** Audit round 7, chunk a1: transcripts of the described plays. `npx tsx <this file> R7a-001 …` plays some, without ids all. */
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
    return [...mine.map((x) => { const [iid, color] = x.split(':'); const made = list(this, iid).flatMap((a, i) => (a.kind === 'activated' && a.isManaAbility ? [{ i, text: JSON.stringify(a) }] : [])); return { iid, index: (color ? made.find((m) => m.text.includes(`{${color}}`) || m.text.includes(`"${color}"`)) : undefined)?.i ?? made[0]?.i ?? 0, ...(color ? { color } : {}) }; }), ...super.sources(names.filter((x) => !mine.includes(x)), seat)];
  }
  reply(say) {
    const p = this.snap?.pending, q = this.question;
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
const others = (s, seat = 0) => { for (const i of s.t.players[seat].zones.battlefield) if (!/^(Mountain|Forest|Plains|Island|Swamp)$/.test(s.name(i))) ch(s, i); };
const lands = (s, seat = 0) => s.note(`${nm(s, seat)} lands: ${s.t.players[seat].zones.battlefield.filter((i) => /Land/.test(s.t.defs[s.t.cards[i].defId].typeLine) || /Land/i.test(JSON.stringify(s.chars(i)?.types ?? ''))).map((i) => `${s.name(i)}${s.t.cards[i].tapped ? ' (tapped)' : ''}`).join(', ')}`);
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
play({
  'R7a-001'() {
    const s = new S('R7a-001', [{ battlefield: [...n(2, 'Forest'), ...n(2, 'Plains'), 'Island'], hand: ['Commander Spock'], library: ['Explore', 'Island', 'Plains', "Mirari's Wake", 'Forest'] }, {}], { turn: 8 });
    costs(s, inz(s, 'Commander Spock', 'hand')); cast(s, 'Commander Spock', 0, [...n(2, 'Forest'), ...n(2, 'Plains'), 'Island']); lands(s); res(s, 'Spock resolved'); lib(s);
    res(s, 'Spock trigger resolved', [[/cast|Explore/i, true, 0, true]]); zone(s, 'hand'); lib(s); float(s); res(s, 'Explore resolved'); zone(s, 'hand'); lib(s);
    s.land('Island'); lands(s); goto_(s, 10, 'main1'); zone(s, 'hand'); lib(s);
    att(s, ['Commander Spock']); res(s, 'attack trigger resolved', [[/cast|Wake/i, true, 0, true]]); zone(s, 'hand'); lib(s); s.show('board'); blk(s); dmg(s); next(s, 'main2'); s.show('combat finished');
  },
  'R7a-005'() {
    const s = new S('R7a-005', [{ battlefield: n(7, 'Forest'), hand: ['Cemetery Prowler', 'Champions of the Perfect', 'Lab Elf', 'Ankle Biter'], library: ['Forest'] }, { battlefield: n(2, 'Swamp'), graveyard: ['Proteus Machine'], hand: ['Lab Kill'] }], { turn: 8 });
    cast(s, 'Cemetery Prowler', 0, n(3, 'Forest')); res(s, 'Prowler resolved'); res(s, 'Prowler trigger resolved', [[/exile|graveyard/i, 'Proteus Machine', 0]]); zones(s, 'exile');
    const cp = inz(s, 'Champions of the Perfect', 'hand'); costs(s, cp); cast(s, cp, 0, n(3, 'Forest'), [[/behold|elf|exile/i, 'Lab Elf', 0, true]]); s.show('Champions cast'); lands(s); zones(s, 'exile'); zone(s, 'hand'); res(s, 'Champions resolved'); zone(s, 'hand');
    costs(s, inz(s, 'Ankle Biter', 'hand')); cast(s, 'Ankle Biter', 0, ['Forest']); s.show('Biter cast'); lands(s); res(s, 'draw trigger resolved'); zone(s, 'hand'); res(s, 'Ankle Biter resolved');
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, cp, 1]]); res(s, 'Kill resolved'); res(s, 'leaves trigger resolved'); zone(s, 'hand'); zones(s, 'exile'); zones(s, 'graveyard');
  },
  'R7a-009'() {
    const s = new S('R7a-009', [{ battlefield: ['Lab Dragon', 'Lab Ox', 'Lab Bear', 'Forest'], hand: ['Mosswort Bridge'], library: ['Craterhoof Behemoth', 'Explore', 'Lab Relic', 'Lab Shrine'] }, {}], { turn: 8 });
    const hoof = s.t.players[0].zones.library[0]; s.land('Mosswort Bridge'); lands(s); res(s, 'hideaway resolved', [[/hideaway/i, 'Craterhoof Behemoth', 0]]); zone(s, 'exile'); lib(s, 0, 4); seenBy(s, hoof, 0); seenBy(s, hoof, 1); ch(s, bf(s, 'Mosswort Bridge'));
    goto_(s, 10, 'beginning_of_combat'); s.show('beginning of combat'); use(s, bf(s, 'Mosswort Bridge'), other, 0, ['Forest']); s.show('Bridge activated'); lands(s);
    res(s, 'Bridge ability resolved', [[/play|cast/i, true, 0, true]]); lands(s); who(s); res(s, 'Craterhoof resolved'); res(s, 'its trigger resolved'); all(s); who(s);
    att(s, ['Lab Dragon', 'Lab Ox', 'Lab Bear', 'Craterhoof Behemoth']); all(s); blk(s); dmg(s);
  },
  'R7a-013'() {
    const s = new S('R7a-013', [{ battlefield: ['Earthbender Ascension', ...n(3, 'Forest')], hand: ['Proteus Machine', 'Forest'] }, {}], { turn: 8 });
    const ea = bf(s, 'Earthbender Ascension'), pm = inz(s, 'Proteus Machine', 'hand'); counters(s, ea, 'quest', 3); costs(s, pm, 0, { faceDown: 'morph' });
    cast(s, pm, 0, n(3, 'Forest'), [], { faceDown: 'morph' }); s.show('cast face down'); lands(s); seenBy(s, pm, 1); res(s, 'face-down spell resolved'); ch(s, pm); seenBy(s, pm, 1);
    s.land('Forest'); s.show('landfall trigger'); res(s, 'landfall resolved', [[/target/i, pm, 0]]); ch(s, ea); prio(s, 0); faceUp(s, pm); s.show('turned face up'); ch(s, pm); who(s);
    res(s, 'turned-face-up trigger resolved', [[/type/i, 'Treefolk', 0]]); ch(s, pm); res(s, 'follow-up trigger resolved'); ch(s, pm); ch(s, ea);
  },
  'R7a-017'() {
    const s = new S('R7a-017', [{ battlefield: ['Fist of Suns', 'Dragonspeaker Shaman', 'Rivaz of the Claw', 'Plains', 'Island', 'Swamp'], graveyard: ['Utvara Hellkite', 'Drakuseth, Maw of Flames'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 8 });
    const uh = inz(s, 'Utvara Hellkite', 'graveyard'), dk = inz(s, 'Drakuseth, Maw of Flames', 'graveyard'), rv = bf(s, 'Rivaz of the Claw'); costs(s, uh); costs(s, uh, 0, { alt: 'other' }); costs(s, dk);
    use(s, rv, mana, 0, [], [[/colou?r|mana/i, { divide: [0, 0, 0, 1, 1] }, 0]]); float(s);
    if (!cast(s, uh, 0, ['Plains', 'Island', 'Swamp'], [], { alt: 'other' }, 'graveyard')) s.note('runner: see the refusal'); s.show('Hellkite cast'); lands(s); ch(s, rv); float(s);
    res(s, 'Rivaz trigger resolved'); res(s, 'Hellkite resolved'); ch(s, uh);
    attempt(s, 'Drakuseth from the graveyard the same turn (its cost taken as paid by hand)', () => cast(s, dk, 0, 'self', [], {}, 'graveyard')); costs(s, dk);
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, uh, 1]]); res(s, 'Kill resolved'); zones(s, 'graveyard'); if (s.snap.stack.items.length) res(s, 'gained trigger resolved'); zones(s, 'graveyard'); zones(s, 'exile');
  },
  'R7a-021'() {
    const s = new S('R7a-021', [{ battlefield: ['Errant and Giada', 'Heliod, the Radiant Dawn // Heliod, the Warped Eclipse', ...n(2, 'Plains'), ...n(3, 'Island')], hand: ['Retreat to Coralhelm'], library: ['Dream Trawler', 'Fleet Captain Christopher Pike', 'Island'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Rite'] }], { turn: 8 });
    const he = bf(s, 'Heliod, the Warped Eclipse'); s.setup({ type: 'transform', seat: 0, iid: he }); ch(s, he); goto_(s, 9, 'main1'); s.note(`cards Opp has in hand: ${s.t.players[1].zones.hand.length}`);
    cast(s, 'Lab Rite', 1, n(2, 'Swamp')); res(s, 'Rite resolved'); hands(s); lib(s, 0, 4); prio(s, 0); who(s);
    const dt = s.t.players[0].zones.library[0], pk = s.t.players[0].zones.library[1]; costs(s, dt); cast(s, dt, 0, [...n(2, 'Plains'), ...n(2, 'Island')], [], {}, 'library'); lands(s); res(s, 'Trawler resolved'); lib(s, 0, 3);
    prio(s, 0); costs(s, pk); offered(s, pk); attempt(s, 'Pike from the top of the library, 1 Island', () => cast(s, pk, 0, ['Island'], [], {}, 'library'));
    const rc = inz(s, 'Retreat to Coralhelm', 'hand'); costs(s, rc); cast(s, rc, 0, ['Island']); res(s, 'Retreat resolved'); who(s); lands(s); ch(s, dt); zone(s, 'hand');
  },
  'R7a-025'() {
    const s = new S('R7a-025', [{ battlefield: ['Black Widow, Super Spy', 'Professional Face-Breaker', ...n(2, 'Mountain'), 'Swamp'], hand: ['Weftstalker Ardent'] }, { library: ['Island', "Sythis, Harvest's Hand", 'Plains'] }], { turn: 8 });
    const wa = inz(s, 'Weftstalker Ardent', 'hand'), bw = bf(s, 'Black Widow, Super Spy'); costs(s, wa); cast(s, wa, 0, ['Mountain'], [], { alt: 'warp' }); lands(s); res(s, 'Ardent resolved'); ch(s, wa);
    order(s, /Widow/, /Face-Breaker/); att(s, [bw, 'Professional Face-Breaker']); blk(s); dmg(s); const sy = s.t.players[1].zones.library[1];
    res(s, 'top trigger resolved'); lives(s); res(s, "Ardent's trigger resolved"); lives(s); res(s, "Widow's trigger resolved", [[/counter/i, false, 0]]); zones(s, 'exile'); ch(s, bw); costs(s, sy);
    attempt(s, 'Sythis still in combat', () => cast(s, sy, 0, ['Mountain', 'Swamp'])); const isl = s.t.players[1].zones.exile.find((i) => s.name(i) === 'Island'); 
    next(s, 'main2'); attempt(s, 'the exiled Island as a land', () => landNow(s, isl)); cast(s, sy, 0, ['Mountain', 'Swamp']); lands(s); res(s, 'Sythis resolved'); ch(s, sy); res(s, "Ardent's trigger resolved"); lives(s); many(s, 'Treasure');
    next(s, 'end'); s.show('end step'); res(s, 'warp trigger resolved'); zone(s, 'exile'); costs(s, wa); s.note('runner: Ardent again this turn, in the end step (its timing is refused too)'); attempt(s, 'Ardent from exile this turn', () => cast(s, wa, 0, 'self', [], {}, 'exile'));
    goto_(s, 10, 'main1'); costs(s, wa); lands(s); attempt(s, 'Ardent from exile on turn 10 for its mana cost', () => cast(s, wa, 0, [...n(2, 'Mountain'), 'Swamp'], [], {}, 'exile'));
  },
  'R7a-029'() {
    const s = new S('R7a-029', [{ battlefield: ['Forgotten Ancient', "Innkeeper's Talent", 'Lab Elf'] }, { battlefield: n(2, 'Forest'), hand: ['Lab Bear'] }, { battlefield: n(3, 'Swamp'), hand: ['Lab Kill'] }], { turn: 9 });
    const fa = bf(s, 'Forgotten Ancient'), it = bf(s, "Innkeeper's Talent"), el = bf(s, 'Lab Elf'); s.setup({ type: 'choose', seat: 0, iid: it, key: 'level', value: '3' }); startAt(s, 9, 0, 'end'); goto_(s, 10, 'main1'); ch(s, it); ch(s, fa);
    cast(s, 'Lab Bear', 1, n(2, 'Forest')); s.show('Bear cast'); res(s, 'Ancient trigger resolved', [[/counter/i, true, 0]]); ch(s, fa); res(s, 'Bear resolved');
    goto_(s, 11, 'main1'); order(s, /ward/i, /Ancient/i); cast(s, 'Lab Kill', 2, n(2, 'Swamp'), [[/target/i, fa, 2]]); s.show('Kill cast'); res(s, 'top trigger resolved', [[/counter/i, true, 0]]); ch(s, fa); res(s, 'next trigger resolved', [[/ward|pay/i, false, 2]]); s.show(); zone(s, 'graveyard', 2); if (s.snap.stack.items.length) resAll(s); ch(s, fa); lands(s, 2);
    goto_(s, 12, 'upkeep'); s.show('your upkeep'); res(s, 'upkeep trigger resolved', [[/how many|number|move/i, (q) => (q.kind === 'number' ? 3 : q.kind === 'may' ? true : /more counters/.test(q.text) ? [] : [el]), 0, true]]); ch(s, fa); ch(s, el);
    goto_(s, 12, 'beginning_of_combat', [[/target/i, fa, 0]]); s.show('beginning of combat'); res(s, 'Talent trigger resolved'); ch(s, fa); ch(s, el);
  },
  'R7a-033'() {
    const s = new S('R7a-033', [{ battlefield: ['Cybership', 'Parhelion II', ...n(2, 'Lab Dragon')] }, { library: ['Proteus Machine', 'Island', 'Plains'] }, {}, {}], { turn: 8 });
    const cy = bf(s, 'Cybership'), pa = bf(s, 'Parhelion II'), [d1, d2] = perms(s, 'Lab Dragon'), pm = s.t.players[1].zones.library[0], isl = s.t.players[1].zones.library[1];
    use(s, cy, kw('crew'), 0, [], [[/crew|tap/i, [d1], 0]]); res(s, 'Cybership crewed'); use(s, pa, kw('crew'), 0, [], [[/crew|tap/i, [d2], 0]]); res(s, 'Parhelion crewed'); all(s);
    att(s, [[cy, 1], [pa, 2]]); let k = 0; res(s, 'Parhelion trigger resolved', [[/attack/i, (q) => { if (q.options) return Math.max(0, q.options.findIndex((o) => /each/.test(o))); k++; const want = k === 1 ? 'Opp' : 'Dani'; s.note(`runner: Angel ${k} is to attack ${want}`); return [q.among?.find((i) => s.label(i) === want)]; }, 0, true]]); combat(s); many(s, 'Angel');
    blk(s); dmg(s); combat(s); dmg(s); people(s); res(s, 'Cybership trigger resolved'); for (const i of [pm, isl]) { ch(s, i); seenBy(s, i, 0); seenBy(s, i, 1); } who(s);
    attempt(s, 'turn the face-down Island up', () => faceUp(s, isl)); faceUp(s, pm); s.show('Proteus Machine turned up'); each(s, 'trigger resolved', [[/type/i, 'Human', 0]]); ch(s, pm); ch(s, isl); [cy, pa, d1, d2].forEach((i) => ch(s, i));
  },
  'R7a-037'() {
    const s = new S('R7a-037', [{ battlefield: ['Surrak and Goreclaw', 'Champion of Lambholt', ...n(2, 'Forest')], hand: ['Lab Bear'] }, { battlefield: ['Lab Elf', 'Lab Bear'] }], { turn: 8 });
    const su = bf(s, 'Surrak and Goreclaw'), cl = bf(s, 'Champion of Lambholt'), be = inz(s, 'Lab Bear', 'hand'), ob = bf(s, 'Lab Bear', 1), oe = bf(s, 'Lab Elf', 1);
    order(s, /^Champion/, /^Surrak/); cast(s, be, 0, n(2, 'Forest')); res(s, 'Bear resolved'); each(s, 'trigger resolved'); all(s); att(s, [su, cl, be]); combat(s);
    for (const a of [su, cl, be]) tryBlk(s, `Lab Elf blocks ${s.name(a)}`, [[oe, a]]);
    blk(s, [[ob, su]]); dmg(s, [[/divide|assign/i, { divide: [2, 4] }, 0]]); all(s); zones(s, 'graveyard');
  },
  'R7a-041'() {
    const s = new S('R7a-041', [{ command: ['Skullbriar, the Walking Grave'], battlefield: [...n(3, 'Swamp'), ...n(3, 'Forest')], hand: ['Duskshell Crawler'] }, { battlefield: ['Lab Bear'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], { turn: 9 });
    const sk = cmd(s, 0, { '+1/+1': 2 }); ch(s, sk); cast(s, 'Duskshell Crawler', 0, ['Forest', 'Swamp']); res(s, 'Crawler resolved', [[/target/i, sk, 0]]); res(s, 'Crawler trigger resolved'); ch(s, sk);
    att(s, [sk]); blk(s, [['Lab Bear', sk]]); dmg(s, [[/divide|assign/i, { divide: [2, 2] }, 0]]); people(s); zone(s, 'graveyard', 1); res(s, 'Skullbriar trigger resolved'); ch(s, sk);
    next(s, 'end_of_combat'); cast(s, 'Lab Kill', 2, n(2, 'Swamp'), [[/target/i, sk, 2]]); res(s, 'Kill resolved', [[/command zone/i, (q) => { s.note(`runner: when asked, Skullbriar is in the ${s.zoneOf(sk)} with counters ${JSON.stringify(s.t.cards[sk].counters)}`); return true; }, 0]]); zone(s, 'command'); zone(s, 'graveyard');
    next(s, 'main2'); costs(s, sk); lands(s); cast(s, sk, 0, [...n(2, 'Forest'), ...n(2, 'Swamp')], [], {}, 'command'); res(s, 'Skullbriar resolved'); ch(s, sk); lands(s);
  },
  'R7a-045'() {
    const s = new S('R7a-045', [{ battlefield: ['Falcon and Redwing', 'Aerial Extortionist', 'Dream Trawler'] }, { battlefield: ['Lab Ox', ...n(3, 'Plains')] }], { turn: 8 });
    s.setup({ type: 'life', seat: 0, delta: -10 }); const ox = bf(s, 'Lab Ox', 1), dt = bf(s, 'Dream Trawler'), fa = bf(s, 'Falcon and Redwing'); tapd(s, ox);
    att(s, [fa, 'Aerial Extortionist', dt]); res(s, 'Trawler trigger resolved'); each(s, 'draw trigger resolved'); ch(s, dt); zone(s, 'hand'); blk(s); order(s, /Falcon/, /Extortionist/); dmg(s, [[/target/i, ox, 0]]); res(s, 'top trigger resolved'); zones(s, 'exile'); res(s, 'next trigger resolved'); many(s, 'Bird'); ch(s, fa);
    goto_(s, 9, 'main1'); costs(s, ox, 1); seenBy(s, ox, 0); s.note(`cards in your hand: ${s.t.players[0].zones.hand.length}`); cast(s, ox, 1, n(3, 'Plains'), [], {}, 'exile'); s.show('Ox cast from exile'); lands(s, 1); res(s, 'draw trigger resolved'); zone(s, 'hand'); ch(s, dt); if (s.snap.stack.items.length) res(s, 'next resolved'); if (s.snap.stack.items.length) res(s, 'next resolved'); ch(s, dt); ch(s, ox);
  },
  'R7a-049'() {
    const s = new S('R7a-049', [{ battlefield: ['Yarus, Roar of the Old Gods', 'Printlifter Ooze', 'Forest'], hand: ['Mosswort Bridge', 'Den Protector'], graveyard: ['Lab Rite'], library: ['Lab Dragon', ...n(3, 'Forest')] }, { battlefield: ['Lab Ox'] }], { turn: 8 });
    const dp = inz(s, 'Den Protector', 'hand'), oz = bf(s, 'Printlifter Ooze'), br = bridge(s, 'Lab Dragon'); s.setup({ type: 'move', seat: 0, iids: [dp], to: 'battlefield', faceDown: true }); ch(s, dp); zone(s, 'exile');
    att(s, [dp]); blk(s, [['Lab Ox', dp]]); order(s, /^Den Protector/, /^Printlifter/); dmg(s); zone(s, 'graveyard'); res(s, 'Yarus trigger resolved', [[/target/i, 'Lab Rite', 0]]); ch(s, dp); seenBy(s, dp, 1);
    attempt(s, 'the Bridge before the token is there', () => { const ok = use(s, br, other, 0, ['Forest']); if (ok) res(s, 'Bridge ability resolved too early', [[/play|cast/i, true, 0, true]]); return ok; });
    res(s, 'top trigger resolved'); many(s, 'Ooze'); if (s.snap.stack.items.length) res(s, 'next trigger resolved'); zone(s, 'hand'); all(s); who(s);
    use(s, br, other, 0, ['Forest']); res(s, 'Bridge ability resolved', [[/play|cast/i, true, 0, true]]); res(s, 'Dragon resolved'); s.note(`cards in hand: ${s.t.players[0].zones.hand.length}`); who(s); lives(s);
  },
  'R7a-053'() {
    const s = new S('R7a-053', [{ battlefield: ['Lab Ox', 'Swiftfoot Boots', ...n(5, 'Forest')], hand: ["Hunter's Talent", 'Lab Bear'] }, { battlefield: ['Lab Dragon', 'Swiftfoot Boots'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Elf'] }], { turn: 8 });
    const ox = bf(s, 'Lab Ox'), bo = bf(s, 'Swiftfoot Boots'), dr = bf(s, 'Lab Dragon', 1), cb = bf(s, 'Lab Bear', 2), el = bf(s, 'Lab Elf', 3); wear(s, bo, ox); wear(s, bf(s, 'Swiftfoot Boots', 1), dr, 1); const be = byHand(s, 'Lab Bear'); ch(s, ox); ch(s, dr); ch(s, be);
    cast(s, "Hunter's Talent", 0, n(2, 'Forest')); res(s, 'Talent resolved', [[/target.*(damage equal|you control)|you control/i, (q) => { const g = q.among.includes(ox) ? ox : cb; return [g]; }, 0, true], [/target/i, cb, 0]]); res(s, 'trigger resolved'); ch(s, ox); ch(s, cb); zone(s, 'graveyard', 2);
    const ta = bf(s, "Hunter's Talent"); use(s, ta, says(/level/i), 0, n(2, 'Forest')); res(s, 'level 2'); ch(s, ta); use(s, bo, kw('equip'), 0, ['Forest'], [[/target|equip/i, be, 0]]); res(s, 'Boots moved'); ch(s, be); ch(s, ox);
    att(s, [[ox, 3], [be, 3]], 3, [[/target/i, be, 0]]); s.show('level 2 trigger'); res(s, 'level 2 trigger resolved'); ch(s, be); blk(s, [[el, be]]); dmg(s, [[/divide|assign/i, { divide: [1, 2] }, 0]]); ch(s, be); zone(s, 'graveyard', 3); s.note(`cards in hand: ${s.t.players[0].zones.hand.length}`); next(s, 'end'); s.show('end step'); s.note(`cards in hand: ${s.t.players[0].zones.hand.length}`);
  },
  'R7a-057'() {
    const s = new S('R7a-057', [{ battlefield: ['Ayara, First of Locthwain', 'Smothering Tithe', 'Swamp'], hand: ['Dauthi Voidwalker'] }, { battlefield: n(4, 'Swamp'), hand: ['Lab Rite'] }, { battlefield: n(2, 'Island') }], { turn: 9 });
    const ay = bf(s, 'Ayara, First of Locthwain'), dv = inz(s, 'Dauthi Voidwalker', 'hand'); startAt(s, 9, 0, 'end'); goto_(s, 10, 'draw'); s.show("Opp's draw step"); res(s, 'Tithe trigger resolved', [[/pay|Tithe/i, false, 1]]); many(s, 'Treasure');
    next(s, 'main1'); cast(s, 'Lab Rite', 1, n(2, 'Swamp')); res(s, 'Rite resolved'); res(s, 'Tithe trigger resolved', [[/pay|Tithe/i, true, 1]]); lands(s, 1); many(s, 'Treasure');
    goto_(s, 11, 'draw'); s.show("Cara's draw step"); res(s, 'Tithe trigger resolved', [[/pay|Tithe/i, true, 2]]); lands(s, 2); many(s, 'Treasure');
    goto_(s, 12, 'draw'); s.show('your draw step'); next(s, 'main1'); many(s, 'Treasure'); cast(s, dv, 0, ['Swamp', 'Treasure:B']); s.show('Voidwalker cast'); many(s, 'Treasure'); res(s, 'Voidwalker resolved'); res(s, 'Ayara trigger resolved'); lives(s);
    s.note(`cards in your hand: ${s.t.players[0].zones.hand.length}`); use(s, ay, other, 0, [], [[/sacrifice/i, dv, 0]]); s.show('Ayara activated'); ch(s, dv); res(s, 'Ayara ability resolved'); s.note(`cards in your hand: ${s.t.players[0].zones.hand.length}`); s.show('board'); zone(s, 'graveyard'); zones(s, 'exile'); lives(s);
  },
  'R7a-061'() {
    const s = new S('R7a-061', [{ battlefield: ['Sylvan Library', ...n(2, 'Forest')], hand: ['Lab Bolt'], library: ['Mosswort Bridge', 'Craterhoof Behemoth', 'Explore', 'Forest', 'Lab Dragon', 'Lab Ox', 'Mountain', 'Swamp'] }, {}, {}], { turn: 8 });
    startAt(s, 8, 2, 'end'); goto_(s, 9, 'draw'); s.show('draw step'); zone(s, 'hand'); lives(s);
    res(s, 'Library trigger resolved', [[/Sylvan Library/, (q) => (q.kind === 'may' ? true : /on top/.test(q.text) && !/drawn this turn/.test(q.text) ? q.among.filter((i) => s.name(i) === 'Craterhoof Behemoth') : ['Craterhoof Behemoth', 'Explore'].map((x) => q.among.find((i) => s.name(i) === x))), 0, true]]);
    lives(s); zone(s, 'hand'); lib(s, 0, 9); next(s, 'main1'); s.land('Mosswort Bridge'); res(s, 'hideaway resolved', [[/hideaway/i, 'Craterhoof Behemoth', 0]]); zone(s, 'exile'); lib(s, 0, 4);
    cast(s, 'Explore', 0, n(2, 'Forest')); res(s, 'Explore resolved'); zone(s, 'hand'); s.land('Mountain'); lands(s); lives(s);
  },
  'R7a-065'() {
    const s = new S('R7a-065', [{ command: ['Toph, Greatest Earthbender'], battlefield: ['Earthbender Ascension', ...n(3, 'Forest'), ...n(2, 'Mountain')], hand: ['Mountain'] }, { battlefield: ['Lab Bear'] }], { turn: 8 });
    const ea = bf(s, 'Earthbender Ascension'), fA = perms(s, 'Forest').at(-1), be = bf(s, 'Lab Bear', 1), to = s.t.players[0].zones.command[0]; counters(s, ea, 'quest', 3); costs(s, to);
    cast(s, to, 0, [...n(2, 'Mountain'), ...n(2, 'Forest')], [], {}, 'command'); lands(s); res(s, 'Toph resolved', [[/target/i, fA, 0]]); ch(s, to); res(s, 'earthbend resolved'); ch(s, fA);
    s.land('Mountain'); s.show('landfall'); res(s, 'landfall resolved', [[/target/i, fA, 0]]); ch(s, ea); res(s, 'follow-up resolved'); ch(s, fA); ch(s, to);
    att(s, [fA]); blk(s, [[be, fA]]); dmg(s, [[/divide|assign/i, { divide: [2, 3] }, 0]]); ch(s, fA); ch(s, be); dmg(s, [[/divide|assign/i, (q) => (s.note(`runner: a question about the second damage: ${q.text}`), [q.total]), 0]]); ch(s, fA);
  },
  'R7a-069'() {
    const s = new S('R7a-069', [{ battlefield: ['Olivia, Opulent Outlaw', 'Lab Ox', 'Susur Secundi, Void Altar', 'Plains', 'Mountain', 'Swamp'], hand: ['Elspeth, Storm Slayer'] }, {}], { turn: 8 });
    const el = enter(s, 'Elspeth, Storm Slayer', 0, { loyalty: 5 }), ol = bf(s, 'Olivia, Opulent Outlaw'), ox = bf(s, 'Lab Ox'), su = bf(s, 'Susur Secundi, Void Altar'); abs(s, el); abs(s, su); ch(s, el);
    use(s, el, says(/Soldier/), 0, []); res(s, '+1 resolved'); ch(s, el); many(s, 'Soldier'); att(s, [ol]); blk(s); dmg(s); res(s, 'Olivia trigger resolved'); each(s, 'more'); many(s, 'Treasure'); lives(s);
    next(s, 'main2'); use(s, ol, other, 0, ['Plains', 'Mountain', 'Swamp'], [[/sacrifice/i, (q) => perms(s, 'Treasure').slice(0, 2), 0]]); s.show('Olivia activated'); res(s, 'Olivia ability resolved'); all(s);
    const so = perms(s, 'Soldier'); [ox, so[0], so[1]].forEach((c) => { use(s, su, kw('station'), 0, [], [[/station|tap/i, [c], 0]]); res(s, `stationed with ${s.name(c)}`); ch(s, su); });
    attempt(s, 'the 12+ ability', () => use(s, su, says(/sacrifice/i), 0, 'self')); abs(s, su); lands(s);
  },
  'R7a-073'() {
    const s = new S('R7a-073', [{ battlefield: ['Lab Dragon', 'Lab Ox', 'Forest'], hand: ['Mosswort Bridge', 'Rampant Rejuvenator', 'Forest'], library: ['Fell the Profane // Fell Mire', 'Lab Relic', 'Lab Shrine', 'Lab Rite', 'Lab Rite', 'Swamp', 'Forest', 'Mountain', 'Urborg, Tomb of Yawgmoth'] }, { battlefield: n(4, 'Swamp'), hand: ['Lab Wrath'] }], { turn: 6 });
    const rr = enter(s, 'Rampant Rejuvenator', 0, { '+1/+1': 2 }), br = bridge(s, s.t.players[0].zones.library[0]), fm = s.t.players[0].zones.exile[0]; s.note('runner: the Bridge came on turn 6; the play is on turn 8 (one more card, Lab Rite, is in hand then)'); goto_(s, 8, 'main1'); ch(s, rr); zone(s, 'hand');
    use(s, br, other, 0, ['Forest']); res(s, 'Bridge ability resolved', [[/without paying|play the exiled/i, true, 0], [/face|which|Fell/i, (q) => (q.kind === 'choose_option' ? q.options.findIndex((o) => /Mire/.test(o)) : true), 0], [/3 life/i, true, 0]]); lives(s); lands(s); ch(s, fm); zone(s, 'exile');
    attempt(s, 'the Forest from hand', () => landNow(s, inz(s, 'Forest', 'hand')));
    goto_(s, 9, 'main1'); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); res(s, 'Wrath resolved'); zone(s, 'graveyard'); ch(s, rr); res(s, 'Rejuvenator trigger resolved', [[/search|basic|library/i, ['Swamp', 'Mountain'], 0]]); lands(s); lib(s, 0, 6);
  },
  'R7a-077'() {
    const s = new S('R7a-077', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Corpsejack Menace', 'Swamp', 'Forest'], hand: ['Vraska Joins Up'] }, { battlefield: ['Fleet Captain Christopher Pike'] }], { turn: 8 });
    const sk = cmd(s), co = bf(s, 'Corpsejack Menace'), pk = bf(s, 'Fleet Captain Christopher Pike', 1); cast(s, 'Vraska Joins Up', 0, ['Swamp', 'Forest']); res(s, 'Vraska resolved'); res(s, 'its trigger resolved'); ch(s, sk); ch(s, co);
    att(s, [co, sk]); blk(s, [[pk, co]]); order(s, /^Vraska/, /^Skullbriar/); dmg(s); people(s); zone(s, 'graveyard', 1); ch(s, co); res(s, 'top trigger resolved'); ch(s, sk); res(s, 'next trigger resolved'); each(s, 'more'); s.note(`cards in hand: ${s.t.players[0].zones.hand.length}`); ch(s, sk); ch(s, co);
  },
  'R7a-081'() {
    const s = new S('R7a-081', [{ battlefield: ['Valakut, the Molten Pinnacle', ...n(7, 'Mountain')], hand: ['Myojin of Roaring Blades', 'Mountain'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, { battlefield: ['Kozilek, the Broken Reality'] }], { turn: 9 });
    const my = inz(s, 'Myojin of Roaring Blades', 'hand'), ko = bf(s, 'Kozilek, the Broken Reality', 2); costs(s, my); cast(s, my, 0, ['Valakut, the Molten Pinnacle', ...n(7, 'Mountain')]); lands(s); res(s, 'Myojin resolved'); ch(s, my);
    use(s, my, other, 0, [], [[/target/i, (q) => ['p1', 'p2', ko].slice(0, q.max ?? 3), 0]]); s.show('Myojin activated'); ch(s, my); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, my, 1]]); res(s, 'Kill resolved'); ch(s, my); res(s, 'Myojin ability resolved'); lives(s); ch(s, ko);
    W(s, [[/target/i, ko, 0]], () => { s.land('Mountain'); }); s.show('Valakut trigger'); lands(s); res(s, 'Valakut trigger resolved', [[/deal|damage|Valakut/i, true, 0]]); ch(s, ko); zones(s, 'graveyard');
  },
  'R7a-085'() {
    const s = new S('R7a-085', [{ battlefield: ['Welcoming Vampire', ...n(3, 'Plains'), ...n(2, 'Swamp')], hand: ['Inkshield'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }], { turn: 8 });
    const va = bf(s, 'Welcoming Vampire'), be = bf(s, 'Lab Bear', 1); goto_(s, 9, 'main1'); att(s, ['Lab Dragon', be], 0); blk(s, [[va, be]]); costs(s, inz(s, 'Inkshield', 'hand')); cast(s, 'Inkshield', 0, [...n(3, 'Plains'), ...n(2, 'Swamp')]); lands(s); res(s, 'Inkshield resolved');
    s.note(`cards in your hand: ${s.t.players[0].zones.hand.length}`); dmg(s); ch(s, va); zones(s, 'graveyard'); s.note(`Inklings: ${perms(s, 'Inkling').length}`); ch(s, bf(s, 'Inkling')); each(s, 'trigger resolved'); s.note(`cards in your hand: ${s.t.players[0].zones.hand.length}`); lives(s);
  },
  'R7a-089'() {
    const s = new S('R7a-089', [{ battlefield: [...n(5, 'Forest'), 'Mountain'], hand: ['Forest', 'Forest', 'Solid Ground', 'Explore'], library: ['Mountain'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}], { turn: 9 });
    const fN = inz(s, 'Forest', 'hand'); landNow(s, fN, 'plays Forest N'); cast(s, 'Solid Ground', 0, n(4, 'Forest')); lands(s); res(s, 'Solid Ground resolved', [[/target/i, fN, 0]]); res(s, 'earthbend resolved'); ch(s, fN);
    cast(s, 'Explore', 0, ['Forest', 'Mountain']); res(s, 'Explore resolved'); zone(s, 'hand'); landNow(s, inz(s, 'Mountain', 'hand')); lands(s);
    att(s, [fN], 2); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, fN, 1]]); res(s, 'Kill resolved'); ch(s, fN); res(s, 'return trigger resolved'); ch(s, fN); combat(s); lives(s);
    next(s, 'main2'); lives(s); attempt(s, 'the last Forest from hand', () => landNow(s, inz(s, 'Forest', 'hand'))); lands(s);
  },
  'R7a-093'() {
    const s = new S('R7a-093', [{ battlefield: ['Voja, Jaws of the Conclave', 'Lab Elf', ...n(10, 'Forest'), 'Mountain', 'Plains'], hand: ['Craterhoof Behemoth', 'Nightpack Ambusher'] }, {}], { turn: 8 });
    const vo = bf(s, 'Voja, Jaws of the Conclave'), el = bf(s, 'Lab Elf'), cr = inz(s, 'Craterhoof Behemoth', 'hand'), am = inz(s, 'Nightpack Ambusher', 'hand'); cast(s, cr, 0, n(8, 'Forest')); res(s, 'Craterhoof resolved'); res(s, 'its trigger resolved'); all(s);
    att(s, [vo, cr, el]); s.show("Voja's trigger"); cast(s, am, 0, [...n(2, 'Forest'), 'Mountain', 'Plains']); res(s, 'Ambusher resolved'); all(s); res(s, "Voja's trigger resolved"); all(s); s.note(`cards in hand: ${s.t.players[0].zones.hand.length}`); combat(s); blk(s); dmg(s); next(s, 'end'); s.show('end step'); resAll(s); many(s, 'Wolf');
  },
  'R7a-097'() {
    const s = new S('R7a-097', [{ command: ['Yedora, Grave Gardener'], battlefield: ['Ashaya, Soul of the Wild', ...n(5, 'Forest')], hand: ['Lab Bear'] }, { battlefield: n(4, 'Swamp'), hand: n(2, 'Lab Kill') }], { turn: 8 });
    const ye = cmd(s), as = bf(s, 'Ashaya, Soul of the Wild'), be = byHand(s, 'Lab Bear'); all(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, be, 1]]); res(s, 'Kill resolved'); ch(s, as); zone(s, 'graveyard');
    res(s, 'Yedora trigger resolved', [[/return|Yedora/i, true, 0]]); ch(s, be); ch(s, as); abs(s, be); seenBy(s, be, 0); seenBy(s, be, 1); prio(s, 0); use(s, be, mana, 0, []); float(s); ch(s, be); lands(s);
    next(s, 'beginning_of_combat'); float(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, as, 1]]); res(s, 'Kill resolved'); res(s, 'Yedora trigger resolved', [[/return|Yedora/i, true, 0]]); ch(s, as); ch(s, ye); ch(s, be); abs(s, as);
    const l = s.t.players[0].zones.battlefield.filter((i) => /Land/.test(s.chars(i).typeLine)); s.note(`lands you control: ${l.length}: ${l.map((i) => `${s.name(i)}${s.t.cards[i].faceDown ? ' (face down)' : ''}`).join(', ')}`);
  },
  'R7a-101'() {
    const s = new S('R7a-101', [{ battlefield: ['Mountain', 'Forest', 'Hearthhull, the Worldseed'], hand: ['Urborg, Tomb of Yawgmoth', 'Dauthi Voidwalker'] }, { battlefield: [...n(2, 'Plains'), 'Lab Bear'], hand: ['Unexpected Fangs'] }], { turn: 8 });
    const he = bf(s, 'Hearthhull, the Worldseed'), be = bf(s, 'Lab Bear', 1), mo = bf(s, 'Mountain'), fo = bf(s, 'Forest'), pl = bf(s, 'Plains', 1); counters(s, he, 'charge', 2); s.land('Urborg, Tomb of Yawgmoth'); const ur = bf(s, 'Urborg, Tomb of Yawgmoth');
    [mo, fo, ur, pl].forEach((i) => ch(s, i)); abs(s, mo); cast(s, 'Dauthi Voidwalker', 0, ['Mountain:B', 'Forest:B']); lands(s); float(s); cast(s, 'Unexpected Fangs', 1, ['Plains', 'Plains:B'], [[/target/i, be, 1]]); lands(s, 1); res(s, 'Fangs resolved'); ch(s, be); res(s, 'Voidwalker resolved');
    abs(s, he); prio(s, 0); use(s, ur, mana, 0, []); float(s); use(s, he, says(/sacrifice/i), 0, [], [[/sacrifice/i, ur, 0]]); s.show('Hearthhull activated'); lives(s); [mo, fo, pl].forEach((i) => ch(s, i)); abs(s, mo); abs(s, pl); res(s, 'Hearthhull ability resolved'); zone(s, 'hand'); lives(s);
    attempt(s, 'another land from hand', () => landNow(s, inz(s, 'Forest', 'hand')));
  },
  'R7a-105'() {
    const s = new S('R7a-105', [{ battlefield: ['Forest'], hand: ['Earthbender Ascension', 'Exploration', 'Forest', 'Mountain', 'Swamp'] }, { battlefield: ['Lab Bear'] }], { turn: 6 });
    const fA = bf(s, 'Forest'), fB = inz(s, 'Forest', 'hand'), be = bf(s, 'Lab Bear', 1), ea = byHand(s, 'Earthbender Ascension', 0, [[/target/i, fA, 0]]); resAll(s, 'before the play: earthbend 2 on Forest A', [[/search/i, { raw: [] }, 0]]); counters(s, ea, 'quest', 3 - (s.t.cards[ea].counters.quest ?? 0)); s.note('runner: that was turn 6; the play is on turn 8 (one more card is drawn by then)');
    goto_(s, 8, 'main1'); ch(s, fA); ch(s, ea); zone(s, 'hand'); W(s, [[/target/i, fA, 0]], () => { landNow(s, fB, 'plays Forest B'); res(s, 'landfall resolved'); }); ch(s, ea); res(s, 'follow-up resolved'); ch(s, fA);
    cast(s, 'Exploration', 0, [fB]); res(s, 'Exploration resolved'); landNow(s, inz(s, 'Mountain', 'hand')); res(s, 'landfall resolved', [[/target/i, fA, 0]]); ch(s, ea); res(s, 'follow-up resolved'); ch(s, fA); abs(s, fA);
    attempt(s, 'the Swamp from hand', () => landNow(s, inz(s, 'Swamp', 'hand'))); att(s, [fA]); blk(s, [[be, fA]]); dmg(s, [[/divide|assign/i, { divide: [2, 2] }, 0]]); ch(s, fA); zone(s, 'graveyard', 1);
  },
  'R7a-109'() {
    const s = new S('R7a-109', [{ battlefield: ["Sephara, Sky's Blade", 'Lab Dragon', 'Lab Ox', ...n(3, 'Plains')], hand: ['Mithril Coat'] }, { battlefield: [...n(6, 'Swamp'), ...n(2, 'Island')], hand: ['Lab Wrath', 'Lab Bounce', 'Lab Kill'] }], { turn: 8 });
    const se = bf(s, "Sephara, Sky's Blade"), dr = bf(s, 'Lab Dragon'), co = inz(s, 'Mithril Coat', 'hand'); goto_(s, 9, 'main1'); all(s); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); cast(s, co, 0, n(3, 'Plains')); s.show('Coat cast'); lands(s); res(s, 'Coat resolved', [[/target/i, se, 0]]); res(s, 'Coat trigger resolved'); all(s);
    res(s, 'Wrath resolved'); all(s); zone(s, 'graveyard'); cast(s, 'Lab Bounce', 1, n(2, 'Island'), [[/target/i, se, 1]]); res(s, 'Bounce resolved'); ch(s, co); ch(s, dr); zone(s, 'hand'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, dr, 1]]); res(s, 'Kill resolved'); ch(s, dr); all(s); zone(s, 'graveyard');
  },
  'R7a-113'() {
    const s = new S('R7a-113', [{ battlefield: ['Unctus, Grand Metatect', 'Swiftfoot Boots', 'Island'], hand: ['Lab Relic', 'Lab Ox'], library: ['Lab Rite'] }, { battlefield: ['Mountain'], hand: ['Lab Bolt'] }], { turn: 8 });
    const un = bf(s, 'Unctus, Grand Metatect'), bo = bf(s, 'Swiftfoot Boots'), ox = byHand(s, 'Lab Ox'); use(s, bo, kw('equip'), 0, ['Island'], [[/target|equip/i, ox, 0]]); res(s, 'Boots on the Ox'); ch(s, ox);
    use(s, un, other, 0, [], [[/life|pay|\{U\/P\}/i, (q) => { s.note('runner: 2 life is paid'); return q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /life/i.test(o))) : true; }, 0], [/target/i, ox, 0]]); s.show('Unctus activated'); lives(s); res(s, 'Unctus ability resolved'); ch(s, ox); lives(s);
    att(s, [ox]); s.show('attack, tap trigger'); res(s, 'tap trigger resolved', [[/discard/i, 'Lab Relic', 0]]); zone(s, 'hand'); zone(s, 'graveyard'); attempt(s, 'Lab Bolt on Lab Ox', () => cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, ox, 1]]));
    blk(s); dmg(s); goto_(s, 9, 'upkeep'); ch(s, ox); ch(s, bo); abs(s, ox);
  },
  'R7a-117'() {
    const s = new S('R7a-117', [{ battlefield: ['Hearthhull, the Worldseed', 'Scute Swarm', ...n(2, 'Mountain'), ...n(2, 'Swamp'), ...n(2, 'Forest')], hand: ['Forest'], library: ['Swamp', 'Lab Rite'] }, {}, {}, {}], { turn: 8 });
    const he = bf(s, 'Hearthhull, the Worldseed'), sw = bf(s, 'Scute Swarm'), m1 = bf(s, 'Mountain'); counters(s, he, 'charge', 7); ch(s, he); use(s, he, kw('station'), 0, [], [[/station|tap/i, [sw], 0]]); res(s, 'stationed'); ch(s, he);
    use(s, he, says(/sacrifice/i), 0, [m1], [[/sacrifice/i, m1, 0]]); s.show('ability activated'); zone(s, 'hand'); res(s, 'top resolved'); lives(s); zone(s, 'hand'); res(s, 'next resolved'); zone(s, 'hand');
    s.land('Forest'); res(s, 'landfall resolved'); many(s, 'Scute Swarm'); many(s, 'Insect'); s.land('Swamp'); s.show('Swamp played'); each(s, 'landfall resolved'); many(s, 'Scute Swarm'); many(s, 'Insect'); lives(s); lands(s);
  },
  'R7a-121'() {
    const s = new S('R7a-121', [{ battlefield: ['Rhonas the Indomitable', 'Lab Ox', 'Den Protector', ...n(8, 'Forest')], hand: ['Return of the Wildspeaker'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Bear'] }], { turn: 9 });
    const rh = bf(s, 'Rhonas the Indomitable'), ox = bf(s, 'Lab Ox'), dp = bf(s, 'Den Protector'), dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 2); next(s, 'beginning_of_combat'); tryAtt(s, 'Rhonas attacks before the instant', [[rh, 1]]);
    cast(s, 'Return of the Wildspeaker', 0, n(5, 'Forest'), [[/choose/i, /\+3\/\+3/, 0]]); s.show('instant cast'); res(s, 'instant resolved'); [rh, ox, dp].forEach((i) => ch(s, i)); who(s);
    att(s, [[rh, 1], [ox, 2]]); blk(s, [[dr, rh], [be, ox]]); use(s, rh, other, 0, n(3, 'Forest'), [[/target/i, ox, 0]]); res(s, 'Rhonas ability resolved'); ch(s, ox); dmg(s, [[/divide|assign/i, { divide: [2, 6] }, 0]]); ch(s, rh); zones(s, 'graveyard');
  },
  'R7a-125'() {
    const s = new S('R7a-125', [{ battlefield: ['Avatar Roku, Firebender', ...n(7, 'Island')], hand: ['Sandstone Oracle', 'Lab Bear'] }, { battlefield: ['Lab Dragon'], hand: n(5, 'Lab Rite') }], { turn: 8 });
    const ro = bf(s, 'Avatar Roku, Firebender'), or = inz(s, 'Sandstone Oracle', 'hand'), dr = bf(s, 'Lab Dragon', 1), be = inz(s, 'Lab Bear', 'hand'); tapd(s, dr); cast(s, or, 0, n(7, 'Island')); res(s, 'Oracle resolved'); res(s, 'Oracle trigger resolved', [[/opponent/i, 'Opp', 0]]); s.note(`cards: You ${s.t.players[0].zones.hand.length}, Opp ${s.t.players[1].zones.hand.length}`);
    att(s, [ro]); res(s, 'Roku trigger resolved'); float(s); blk(s); float(s); use(s, ro, other, 0, [], [[/target/i, ro, 0]]); float(s); res(s, 'Roku ability resolved'); ch(s, ro); float(s); dmg(s); float(s);
    next(s, 'main2'); float(s); attempt(s, 'Lab Bear with whatever mana is left', () => cast(s, be, 0, []));
    goto_(s, 9, 'main1'); ch(s, dr); att(s, [dr], 0); res(s, 'Roku trigger resolved'); float(s); blk(s, [[or, dr]]); float(s); use(s, ro, other, 0, [], [[/target/i, or, 0]]); res(s, 'Roku ability resolved'); ch(s, or); dmg(s); zones(s, 'graveyard'); lives(s);
  },
  'R7a-129'() {
    const s = new S('R7a-129', [{ battlefield: ['Goldspan Dragon'], hand: ['Marketback Walker'] }, { battlefield: ['Lab Ox', 'Mountain'], hand: ['Lab Bolt'] }], { turn: 8 });
    const go = bf(s, 'Goldspan Dragon'), mw = enter(s, 'Marketback Walker', 0, { '+1/+1': 2 }), ox = bf(s, 'Lab Ox', 1); ch(s, mw); att(s, [go, mw]); res(s, 'attack trigger resolved'); many(s, 'Treasure');
    cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, go, 1]]); s.show('Bolt cast'); res(s, 'top resolved'); many(s, 'Treasure'); res(s, 'Bolt resolved'); ch(s, go); blk(s, [[ox, mw]]);
    const tr = perms(s, 'Treasure'); abs(s, tr[0]); for (const i of tr) use(s, i, (a) => mana(a) && /"amount":2|\{R\}\{R\}|"count":2|two/.test(JSON.stringify(a)), 0, [], [[/colou?r|mana/i, (q) => (q.options ? q.options.findIndex((o) => /R|red/i.test(o)) : true), 0]], { color: 'R' }); float(s);
    use(s, mw, other, 0, []); float(s); res(s, 'Walker ability resolved'); ch(s, mw); dmg(s); zones(s, 'graveyard'); s.note(`cards in hand before: ${s.t.players[0].zones.hand.length}`); res(s, 'Walker trigger resolved'); s.note(`cards in hand after: ${s.t.players[0].zones.hand.length}`); lives(s);
  },
  'R7a-133'() {
    const s = new S('R7a-133', [{ battlefield: ['Elturel Survivors', 'Dauthi Voidwalker'] }, { battlefield: [...n(4, 'Forest'), 'Lab Bear'] }, { battlefield: n(6, 'Forest') }, { battlefield: n(2, 'Forest') }], { turn: 8 });
    const su = bf(s, 'Elturel Survivors'), dv = bf(s, 'Dauthi Voidwalker'), be = bf(s, 'Lab Bear', 1); att(s, [su, dv]); res(s, 'myriad resolved', [[/myriad|token/i, (q) => (q.options ? Math.max(0, q.options.findIndex((o) => /attack/i.test(o) && !/no |don/i.test(o))) : q.among ? q.among.slice(0, q.max) : true), 0, true]]); combat(s); many(s, 'Elturel Survivors');
    tryBlk(s, 'Lab Bear blocks the Voidwalker', [[be, dv]]); blk(s, [[be, su]]); dmg(s, [[/divide|assign/i, { divide: [2, 2] }, 0]]); zones(s, 'graveyard'); zones(s, 'exile'); if (s.snap.stack.items.length) each(s, 'stack'); next(s, 'end_of_combat'); s.show('end of combat'); each(s, 'stack'); next(s, 'main2'); s.show('after combat'); many(s, 'Elturel Survivors'); lives(s);
  },
  'R7a-137'() {
    const s = new S('R7a-137', [{ battlefield: ["Mirari's Wake", 'Wargling', 'Lab Ox', 'Forest'], hand: ['Heroic Intervention'] }, { battlefield: ['Lab Ox', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], { turn: 8 });
    const wa = bf(s, 'Wargling'), ox = bf(s, 'Lab Ox'), oo = bf(s, 'Lab Ox', 1); ch(s, wa); ch(s, ox); att(s, [wa, ox]); s.show('attack trigger'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, ox, 1]]); cast(s, 'Heroic Intervention', 0, ['Forest']); lands(s); float(s); s.show('Intervention cast');
    res(s, 'Intervention resolved'); res(s, 'Kill resolved'); zone(s, 'graveyard', 1); res(s, 'Wargling trigger resolved'); ch(s, wa); ch(s, ox); blk(s, [[oo, wa]]); dmg(s, [[/divide|assign/i, { divide: [3, 1] }, 0]]); ch(s, wa); ch(s, ox); zones(s, 'graveyard');
  },
  'R7a-141'() {
    const s = new S('R7a-141', [{ battlefield: ['Dragon Sniper', 'Ankle Biter', 'Sword of Truth and Justice'] }, { battlefield: ['Falcon and Redwing'] }, { battlefield: ['Lab Ox'] }, {}], { turn: 8 });
    const ds = bf(s, 'Dragon Sniper'), ab = bf(s, 'Ankle Biter'), sw = bf(s, 'Sword of Truth and Justice'), fa = bf(s, 'Falcon and Redwing', 1), ox = bf(s, 'Lab Ox', 2); wear(s, sw, ab); s.setup({ type: 'poison', seat: 3, delta: 1 }); ch(s, ab); people(s);
    att(s, [[ab, 1], [ds, 2]]); ch(s, ds); tryBlk(s, 'Falcon and Redwing blocks Ankle Biter', [[fa, ab]]); blk(s, [[ox, ds]]); dmg(s); zones(s, 'graveyard'); s.show('Sword trigger');
    res(s, 'Sword trigger resolved', [[/proliferate/i, (q) => { s.note(`runner: proliferate offers ${(q.among ?? []).map((i) => s.label(i)).join(', ')}`); return (q.among ?? []).filter((i) => i === ab || s.label(i) === 'Dani'); }, 0, true], [/counter/i, ab, 0]]); ch(s, ab); people(s);
  },
  'R7a-145'() {
    const s = new S('R7a-145', [{ battlefield: ['Linvala, Shield of Sea Gate', ...n(2, 'Island'), ...n(2, 'Plains')], hand: ['The Wondrous Wasp', 'Rhys, the Evermore'] }, { battlefield: ['Lab Dragon', 'Lab Ox'] }], { turn: 8 });
    const li = bf(s, 'Linvala, Shield of Sea Gate'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); goto_(s, 9, 'beginning_of_combat'); cast(s, 'The Wondrous Wasp', 0, n(2, 'Island')); res(s, 'Wasp resolved', [[/target/i, dr, 0]]); res(s, 'Wasp trigger resolved'); ch(s, dr);
    tryAtt(s, 'Lab Dragon attacks You', [[dr, 0]]); att(s, [ox], 0); blk(s, [[li, ox]]); cast(s, 'Rhys, the Evermore', 0, n(2, 'Plains')); res(s, 'Rhys resolved', [[/target/i, li, 0]]); res(s, 'Rhys trigger resolved'); ch(s, li);
    use(s, li, says(/sacrifice/i), 0, []); s.show('Linvala sacrificed'); res(s, 'top resolved'); ch(s, li); res(s, 'next resolved', [[/Linvala.*choose/i, /indestructible/i, 0]]); all(s); combat(s); dmg(s); all(s); ch(s, ox);
  },
  'R7a-149'() {
    const s = new S('R7a-149', [{ command: ['Arcades, the Strategist'], battlefield: ['Fortified Rampart', 'Assault Formation', ...n(3, 'Forest')], hand: ['Flawless Maneuver'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}, {}], { turn: 8 });
    const ar = cmd(s), ra = bf(s, 'Fortified Rampart'), af = bf(s, 'Assault Formation'); att(s, [ar, ra]); lands(s); blk(s); use(s, af, (a) => a.kind === 'activated' && a.costs.some((c) => c.mana === '{2}{G}'), 0, n(3, 'Forest')); lands(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, ar, 1]]);
    const fm = inz(s, 'Flawless Maneuver', 'hand'); prio(s, 0); costs(s, fm); cast(s, fm, 0, [], [], { alt: 'other' }); s.show('Maneuver cast'); res(s, 'top resolved'); ch(s, ar); res(s, 'next resolved'); ch(s, ar); res(s, 'last resolved'); ch(s, ar); ch(s, ra); dmg(s); people(s); ch(s, ar); ch(s, ra);
  },
  'R7a-153'() {
    const s = new S('R7a-153', [{ battlefield: ['Lab Bear', 'Skullclamp', 'Lab Elf', 'Rhys, the Evermore', ...n(2, 'Plains')] }, { battlefield: [...n(2, 'Swamp'), ...n(2, 'Forest')], hand: ['Fell the Profane // Fell Mire'] }], { turn: 8 });
    const sc = bf(s, 'Skullclamp'), be = bf(s, 'Lab Bear'), el = bf(s, 'Lab Elf'), rh = bf(s, 'Rhys, the Evermore'); wear(s, sc, be); ch(s, be); use(s, sc, kw('equip'), 0, ['Plains'], [[/target|equip/i, el, 0]]); prio(s, 1); costs(s, inz(s, 'Fell the Profane', 'hand', 1), 1);
    cast(s, 'Fell the Profane', 1, [...n(2, 'Swamp'), ...n(2, 'Forest')], [[/target/i, el, 1]]); s.show('Fell cast'); res(s, 'Fell resolved'); zones(s, 'hand'); res(s, 'equip resolved'); ch(s, sc); ch(s, be); lands(s); zones(s, 'hand');
    use(s, sc, kw('equip'), 0, ['Plains'], [[/target|equip/i, rh, 0]]); res(s, 'second equip resolved'); ch(s, be); ch(s, rh); zones(s, 'hand'); goto_(s, 9, 'main1'); zones(s, 'graveyard'); lands(s, 1); attempt(s, 'Fell Mire as a land from the graveyard', () => s.act({ kind: 'play_land', seat: 1, iid: inz(s, 'Fell the Profane', 'graveyard', 1), face: 1 }, 'plays Fell Mire')); goto_(s, 10, 'upkeep');
  },
  'R7a-157'() {
    const s = new S('R7a-157', [{ battlefield: ['Swamp', 'Mountain'], hand: ['Terminate'] }, { battlefield: ['Skithiryx, the Blight Dragon', ...n(2, 'Swamp')] }], { turn: 8 });
    const sk = bf(s, 'Skithiryx, the Blight Dragon', 1); costs(s, inz(s, 'Terminate', 'hand')); cast(s, 'Terminate', 0, ['Swamp', 'Mountain'], [[/target/i, sk, 0]]); lands(s); use(s, sk, says(/regenerat/i), 1, n(2, 'Swamp')); s.show('regeneration activated'); res(s, 'regeneration resolved'); ch(s, sk); res(s, 'Terminate resolved'); ch(s, sk); zones(s, 'graveyard'); lands(s, 1);
  },
  'R7a-161'() {
    const s = new S('R7a-161', [{ command: ['Marisi, Breaker of the Coil'], battlefield: ['Lab Relic', 'Lab Shrine', ...n(2, 'Forest')], hand: ['Heroic Intervention'] }, { battlefield: [...n(2, 'Mountain'), 'Plains', ...n(2, 'Swamp')], hand: ['Wear // Tear', 'Lab Kill'] }, { battlefield: ['Lab Bear'] }], { turn: 9 });
    const ma = cmd(s), re = bf(s, 'Lab Relic'), sh = bf(s, 'Lab Shrine'), be = bf(s, 'Lab Bear', 2), wt = inz(s, 'Wear', 'hand', 1); tapd(s, be); prio(s, 1); costs(s, wt, 1, { half: 0 }); costs(s, wt, 1, { half: 1 });
    s.note('runner: the stage has no cost line of its own for a fused spell (it prints the left half); three lands are tapped for it, and the try shows what two lands do'); attempt(s, 'the fused spell with only the 2 Mountains', () => cast(s, wt, 1, n(2, 'Mountain'), [[/target.*artifact/i, re, 1], [/target.*enchantment/i, sh, 1]], { half: 'fuse' }));
    cast(s, wt, 1, [...n(2, 'Mountain'), 'Plains'], [[/target.*artifact/i, re, 1], [/target.*enchantment/i, sh, 1]], { half: 'fuse' }); s.show('fused spell cast'); cast(s, 'Heroic Intervention', 0, n(2, 'Forest')); res(s, 'Intervention resolved'); res(s, 'fused spell resolved'); ch(s, re); ch(s, sh); zones(s, 'graveyard');
    att(s, [ma], 2); prio(s, 1); attempt(s, 'Lab Kill on Marisi in the declare attackers step', () => cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, ma, 1]])); lands(s, 1); blk(s); dmg(s); people(s); res(s, 'Marisi trigger resolved'); ch(s, be); s.note(`goaded: ${JSON.stringify(s.snap.overlay.goaded ?? s.t.cards[be].goadedBy ?? null)}`);
    goto_(s, 11, 'main1'); ch(s, be); next(s, 'beginning_of_combat'); tryNone(s); tryAtt(s, 'Lab Bear attacks You', [[be, 0]]); att(s, [be], 1);
  },
  'R7a-165'() {
    const s = new S('R7a-165', [{ battlefield: [...n(4, 'Forest'), 'Mountain'], hand: ['Solid Ground'] }, { battlefield: n(2, 'Mountain'), hand: ['Lightning Bolt', 'Lab Bolt'] }], { turn: 8 });
    const fA = perms(s, 'Forest').at(-1); cast(s, 'Solid Ground', 0, [...n(3, 'Forest'), 'Mountain']); lands(s); res(s, 'Solid Ground resolved', [[/target/i, fA, 0]]); attempt(s, 'Lightning Bolt on Forest A before the earthbend', () => cast(s, 'Lightning Bolt', 1, ['Mountain'], [[/target/i, [fA], 1]]));
    res(s, 'earthbend resolved'); ch(s, fA); cast(s, 'Lightning Bolt', 1, ['Mountain'], [[/target/i, fA, 1]]); res(s, 'Lightning Bolt resolved'); ch(s, fA); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, fA, 1]]); res(s, 'Lab Bolt resolved'); ch(s, fA); res(s, 'return trigger resolved'); ch(s, fA);
  },
  'R7a-169'() {
    const s = new S('R7a-169', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Lab Ox', ...n(8, 'Forest'), ...n(2, 'Swamp')], hand: ['Ruinous Intrusion', 'Slippery Bogbonder', 'Unexpected Fangs'] }, { battlefield: ['Mithril Coat'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}], { turn: 8 });
    const sk = cmd(s), ox = bf(s, 'Lab Ox'), co = bf(s, 'Mithril Coat', 1); cast(s, 'Ruinous Intrusion', 0, n(4, 'Forest'), [[/artifact or enchantment/i, co, 0], [/target/i, ox, 0]]); res(s, 'Intrusion resolved'); ch(s, ox); zones(s, 'exile');
    next(s, 'beginning_of_combat'); cast(s, 'Lab Kill', 2, n(2, 'Swamp'), [[/target/i, sk, 2]]); cast(s, 'Slippery Bogbonder', 0, n(4, 'Forest')); res(s, 'Bogbonder resolved', [[/target/i, sk, 0]]);
    res(s, 'Bogbonder trigger resolved', [[/.*/, (q) => { s.note(`runner: all three +1/+1 counters of Lab Ox are to move (asked: ${q.kind})`); if (q.kind === 'number') return 3; if (q.kind === 'may') return true; if (q.kind === 'divide') return q.parts.map((p, i) => (i ? 0 : q.total)); if (q.kind === 'choose_option') return Math.max(0, q.options.findIndex((o) => /\+1\/\+1/.test(o))); return q.among?.includes(ox) ? [ox] : []; }, 0, true]]); ch(s, sk); ch(s, ox);
    res(s, 'Kill resolved'); ch(s, sk); zones(s, 'graveyard'); cast(s, 'Unexpected Fangs', 0, n(2, 'Swamp'), [[/target/i, sk, 0]]); res(s, 'Fangs resolved'); ch(s, sk); att(s, [sk]); blk(s); dmg(s); people(s); each(s, 'trigger resolved'); ch(s, sk);
  },
  'R7a-173'() {
    const s = new S('R7a-173', [{ battlefield: ['Toph, Earthbending Master', 'The Endstone'], hand: ['Forest'], library: n(6, 'Lab Relic') }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }, {}, {}], { turn: 8 });
    const to = bf(s, 'Toph, Earthbending Master'), fN = inz(s, 'Forest', 'hand'); s.setup({ type: 'player_counter', seat: 0, kind: 'experience', delta: 1 }); people(s); landNow(s, fN, 'plays Forest N'); s.show('Forest N played'); each(s, 'trigger resolved'); people(s); zone(s, 'hand');
    att(s, [to], 2, [[/target/i, fN, 0]]); res(s, 'attack trigger resolved'); ch(s, fN); cast(s, 'Swords to Plowshares', 1, ['Plains'], [[/target/i, fN, 1]]); res(s, 'Swords resolved'); lives(s); ch(s, fN); res(s, 'return trigger resolved'); ch(s, fN); each(s, 'next resolved'); people(s); zone(s, 'hand'); ch(s, fN);
    blk(s); dmg(s); next(s, 'end'); s.show('your end step'); res(s, 'Endstone trigger resolved'); lives(s);
  },
  'R7a-177'() {
    const s = new S('R7a-177', [{ battlefield: ['Insidious Fungus', ...n(4, 'Forest')], hand: ['Reap'], graveyard: ['Explore', 'Forest', 'Lab Rite'] }, { battlefield: ['Whip of Erebos', 'Ayara, First of Locthwain', 'Black Widow, Super Spy'] }], { turn: 8 });
    const fu = bf(s, 'Insidious Fungus'), wh = bf(s, 'Whip of Erebos', 1), ay = bf(s, 'Ayara, First of Locthwain', 1), bw = bf(s, 'Black Widow, Super Spy', 1), ex = inz(s, 'Explore', 'graveyard'), lr = inz(s, 'Lab Rite', 'graveyard'); ch(s, wh);
    use(s, fu, other, 0, n(2, 'Forest'), [[/choose (one|1)/i, /enchantment/i, 0], [/target/i, wh, 0]]); s.show('Fungus activated'); zone(s, 'graveyard'); res(s, 'Fungus ability resolved'); ch(s, wh); s.note(`black permanents Opp controls: ${s.t.players[1].zones.battlefield.filter((i) => s.chars(i).colors.includes('B')).map((i) => s.name(i)).join(', ')}`);
    const reap = (...ids) => cast(s, 'Reap', 0, n(2, 'Forest'), [[/Reap/, (q) => (q.among.includes('p1') ? ['p1'] : ids), 0, true]]); attempt(s, 'Reap with three target cards', () => reap(fu, ex, lr));
    reap(fu, ex); s.show('Reap cast'); use(s, ay, other, 1, [], [[/sacrifice/i, bw, 1]]); res(s, 'Ayara ability resolved'); zone(s, 'graveyard', 1); res(s, 'Reap resolved'); zones(s, 'hand'); zone(s, 'graveyard'); lands(s);
  },
  'R7a-181'() {
    const s = new S('R7a-181', [{ battlefield: ['Whip of Erebos', ...n(4, 'Swamp'), ...n(4, 'Mountain')], graveyard: ["Tilonalli's Summoner"] }, { battlefield: ['Lab Bear'] }], { turn: 8 });
    const wh = bf(s, 'Whip of Erebos'), su = inz(s, "Tilonalli's Summoner", 'graveyard'), be = bf(s, 'Lab Bear', 1), bless = () => s.note(`permanents: ${s.t.players[0].zones.battlefield.length}; the city's blessing on record: ${JSON.stringify(Object.fromEntries(Object.entries(s.snap.overlay).filter(([k]) => /bless|ascend/i.test(k))))}`);
    bless(); use(s, wh, other, 0, n(4, 'Swamp'), [[/target/i, su, 0]]); res(s, 'Whip ability resolved'); ch(s, su); bless(); att(s, [su]);
    res(s, 'Summoner trigger resolved', [[/pay|\{X\}/i, (q) => { s.note(`runner: X is 3, paid with the four Mountains (asked: ${q.kind})`); return q.kind === 'number' ? 3 : q.kind === 'may' ? true : { x: 3, sources: s.sources(n(4, 'Mountain'), 0).map((x) => ({ iid: x.iid, index: x.index })) }; }, 0, true]]); lands(s); many(s, 'Elemental'); combat(s);
    blk(s, [[be, su]]); dmg(s); zone(s, 'exile'); zones(s, 'graveyard'); ch(s, be); next(s, 'end'); s.show('end step'); each(s, 'end step trigger resolved'); many(s, 'Elemental'); bless(); zone(s, 'exile'); goto_(s, 9, 'upkeep'); many(s, 'Elemental');
  },
  'R7a-185'() {
    const s = new S('R7a-185', [{ battlefield: ["Sythis, Harvest's Hand", ...n(2, 'Plains')], hand: ['Journey to Nowhere'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Plains'], hand: ['Wear // Tear'] }, {}], { turn: 8 });
    const dr = bf(s, 'Lab Dragon', 1), jo = inz(s, 'Journey to Nowhere', 'hand'), wt = inz(s, 'Wear', 'hand', 2); cast(s, jo, 0, n(2, 'Plains')); s.show('Journey cast'); res(s, 'Sythis trigger resolved'); lives(s); zone(s, 'hand'); res(s, 'Journey resolved', [[/target/i, dr, 0]]);
    prio(s, 2); costs(s, wt, 2, { half: 1 }); cast(s, wt, 2, ['Plains'], [[/target/i, jo, 2]], { half: 1 }); lands(s, 2); res(s, 'Tear resolved'); s.show('both triggers'); zone(s, 'graveyard'); res(s, 'top trigger resolved'); ch(s, dr); res(s, 'next trigger resolved'); ch(s, dr); zones(s, 'exile'); goto_(s, 9, 'main1'); ch(s, dr);
  },
  'R7a-189'() {
    const s = new S('R7a-189', [{ battlefield: ['Lab Elf', ...n(4, 'Forest')], hand: ['Champions of the Perfect'], library: ['Lab Relic', 'Plains', 'Mountain'] }, { battlefield: ['Plains'], hand: ['Path to Exile'] }], { turn: 8 });
    const cp = inz(s, 'Champions of the Perfect', 'hand'), el = bf(s, 'Lab Elf'); cast(s, cp, 0, n(4, 'Forest'), [[/behold|elf|exile/i, el, 0, true]]); s.show('Champions cast'); lands(s); zone(s, 'exile'); zone(s, 'graveyard'); res(s, 'Champions resolved'); ch(s, cp); zone(s, 'hand');
    cast(s, 'Path to Exile', 1, ['Plains'], [[/target/i, cp, 1]]); res(s, 'Path resolved', [[/search.*\?|may/i, true, 0], [/search|basic/i, 'Plains', 0]]); s.show(); zone(s, 'exile'); lands(s); each(s, 'leaves trigger resolved'); zones(s, 'exile'); zone(s, 'hand');
    s.note('runner: is the land play of the turn still there? There is no land in hand, so a Forest is put there by hand for the try'); attempt(s, 'a land from hand after the search', () => { const f = s.t.players[0].zones.library.find((i) => s.name(i) === 'Mountain'); s.setup({ type: 'move', seat: 0, iids: [f], to: 'hand' }); return landNow(s, f); });
  },
  'R7a-193'() {
    const s = new S('R7a-193', [{ battlefield: ['Glint-Horn Buccaneer', ...n(3, 'Island'), ...n(2, 'Mountain')], hand: ['Windfall', 'Lab Rite', 'Forest', 'Lab Relic'] }, { hand: n(5, 'Lab Relic') }, { hand: n(2, 'Lab Relic') }, {}], { turn: 8 });
    const gl = bf(s, 'Glint-Horn Buccaneer'), cnt = () => s.note(`cards in hand: ${s.t.players.map((p) => `${p.name} ${p.zones.hand.length}`).join(', ')}`); cast(s, 'Windfall', 0, n(3, 'Island')); res(s, 'Windfall resolved'); cnt(); s.show('triggers'); each(s, 'trigger resolved', [], () => lives(s)); zones(s, 'graveyard');
    attempt(s, "Buccaneer's ability in the main phase", () => use(s, gl, other, 0, n(2, 'Mountain'))); att(s, [gl]); use(s, gl, other, 0, n(2, 'Mountain')); s.show('ability activated'); cnt(); lands(s); res(s, 'top resolved'); lives(s); cnt(); res(s, 'next resolved'); cnt(); blk(s); dmg(s); cnt();
  },
  'R7a-197'() {
    const s = new S('R7a-197', [{ battlefield: ['Omnath, Locus of Rage', ...n(9, 'Forest'), ...n(4, 'Mountain')], hand: ['Kozilek, the Broken Reality', "Nahiri's Lithoforming", 'Lab Bear', 'Forest', 'Forest', 'Mountain'], library: ['Lab Relic', 'Lab Shrine', 'Lab Rite', 'Lab Bolt', 'Lab Ox'] }, {}, { hand: ['Lab Ox'] }], { turn: 9 });
    const h = s.t.players[0].zones.hand, be = inz(s, 'Lab Bear', 'hand'), [fX, fY] = h.filter((i) => s.name(i) === 'Forest'), mZ = inz(s, 'Mountain', 'hand'), cx = inz(s, 'Lab Ox', 'hand', 2), om = bf(s, 'Omnath, Locus of Rage'), ko = inz(s, 'Kozilek, the Broken Reality', 'hand');
    cast(s, ko, 0, n(9, 'Forest'), [[/target|which players/i, ['You', 'Cara'], 0]]); s.show('Kozilek cast'); res(s, 'cast trigger resolved', [[/manifest/i, [be], 0], [/manifest/i, [fX], 0], [/manifest/i, [cx], 2]]); s.note(`cards in your hand: ${s.t.players[0].zones.hand.length}`); zones(s, 'hand'); [be, fX, cx].forEach((i) => ch(s, i)); s.show('Kozilek still on the stack');
    res(s, 'Kozilek resolved'); [be, fX, cx, om, ko].forEach((i) => ch(s, i)); cast(s, "Nahiri's Lithoforming", 0, n(4, 'Mountain'), [], { x: 2 }); s.show('Lithoforming cast'); const tapdF = perms(s, 'Forest').filter((i) => s.t.cards[i].tapped && i !== fX).slice(0, 2); res(s, 'Lithoforming resolved', [[/sacrifice/i, tapdF, 0]]); zone(s, 'hand'); zone(s, 'graveyard'); lands(s);
    landNow(s, fY, 'plays Forest Y'); ch(s, fY); res(s, 'Omnath trigger resolved'); landNow(s, mZ, 'plays Mountain Z'); ch(s, mZ); res(s, 'Omnath trigger resolved'); many(s, 'Elemental'); all(s); lands(s); s.note(`lands you control: ${s.t.players[0].zones.battlefield.filter((i) => /Land/.test(s.chars(i).typeLine)).length}`);
    s.note('runner: how many land plays are left: two more lands are put into the hand by hand for the try'); attempt(s, 'a third and a fourth land', () => { const ls = s.t.players[0].zones.library.filter((i) => s.name(i) === 'Forest').slice(0, 2); s.setup({ type: 'move', seat: 0, iids: ls, to: 'hand' }); const a = landNow(s, ls[0], 'plays a third land'); resAll(s); const b = landNow(s, ls[1], 'plays a fourth land'); s.note(`runner: third ${a ? 'taken' : 'refused'}, fourth ${b ? 'taken' : 'refused'}`); return a; });
  },
  'R7a-201'() {
    const s = new S('R7a-201', [{ battlefield: ['Vorinclex, Monstrous Raider', ...n(2, 'Forest')], hand: ['Well Rested'] }, {}, { battlefield: ['Lab Ox', 'Well Rested'] }], { turn: 9 });
    const vo = bf(s, 'Vorinclex, Monstrous Raider'), ox = bf(s, 'Lab Ox', 2), cw = bf(s, 'Well Rested', 2), cnt = () => s.note(`cards in hand: ${s.t.players.map((p) => `${p.name} ${p.zones.hand.length}`).join(', ')}`); tapd(s, ox); ch(s, cw); if (s.zoneOf(cw) !== 'battlefield') { s.setup({ type: 'move', seat: 2, iids: [cw ?? inz(s, 'Well Rested', 'graveyard', 2)], to: 'battlefield' }); }
    if (cw) wear(s, cw, ox, 2); ch(s, ox); cast(s, 'Well Rested', 0, n(2, 'Forest'), [[/enchant|target/i, vo, 0]]); res(s, 'Well Rested resolved'); ch(s, vo); att(s, [vo]); blk(s); dmg(s);
    goto_(s, 11, 'upkeep'); s.show("Cara's upkeep"); cnt(); ch(s, ox); res(s, "Ox's trigger resolved"); ch(s, ox); lives(s); cnt(); goto_(s, 12, 'upkeep'); s.show('your upkeep'); cnt(); ch(s, vo); res(s, "Vorinclex's trigger resolved"); ch(s, vo); lives(s); cnt(); next(s, 'main1'); cnt();
  },
  'R7a-205'() {
    const s = new S('R7a-205', [{ battlefield: ['Eirdu, Carrier of Dawn // Isilu, Carrier of Twilight', 'Lab Bear', 'Swamp', 'Plains'], hand: ['Charming Prince'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}, {}], { turn: 7 });
    const ei = bf(s, 'Eirdu, Carrier of Dawn'), be = bf(s, 'Lab Bear'); startAt(s, 7, 3, 'end'); goto_(s, 8, 'upkeep'); next(s, 'main1'); s.show('first main phase'); res(s, 'Eirdu trigger resolved', [[/pay/i, true, 0]]); lands(s); ch(s, ei); ch(s, be); s.show('is anything more on the stack?');
    cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, be, 1]]); res(s, 'Kill resolved'); res(s, 'persist resolved'); ch(s, be); goto_(s, 12, 'upkeep'); next(s, 'main1'); s.show('first main phase of turn 12'); res(s, 'Isilu trigger resolved', [[/pay/i, true, 0]]); ch(s, ei); ch(s, be); lands(s);
    const pr = inz(s, 'Charming Prince', 'hand'); costs(s, pr); cast(s, pr, 0, [], [[/convoke/i, [ei, be], 0]]); s.show('Prince cast'); lands(s); ch(s, ei); ch(s, be); res(s, 'Prince resolved', [[/choose/i, /3 life/i, 0]]); res(s, 'Prince trigger resolved', [[/choose/i, /3 life/i, 0]]); lives(s); ch(s, pr); lands(s);
  },
  'R7a-209'() {
    const s = new S('R7a-209', [{ battlefield: n(2, 'Island'), hand: ['Arcane Denial'] }, { battlefield: n(3, 'Plains'), hand: ['Lab Ox'] }], { turn: 8 });
    const cnt = () => s.note(`cards in hand: ${s.t.players.map((p) => `${p.name} ${p.zones.hand.length}`).join(', ')}`); goto_(s, 9, 'main1'); cnt(); cast(s, 'Lab Ox', 1, n(3, 'Plains')); cast(s, 'Arcane Denial', 0, n(2, 'Island'), [[/target/i, 'Lab Ox', 0]]); lands(s); res(s, 'Denial resolved'); zones(s, 'graveyard'); cnt();
    order(s, /opp|controller|up to two|draw up to/i, /you draw/i); goto_(s, 10, 'upkeep'); s.show('your upkeep'); res(s, 'top trigger resolved'); cnt(); res(s, 'next trigger resolved', [[/.*/, (q) => (q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /2|two/i.test(o))) : q.kind === 'may' ? true : 2), 1, true]]); cnt();
    next(s, 'draw'); cnt(); goto_(s, 11, 'upkeep'); s.show("Opp's next upkeep"); cnt(); goto_(s, 12, 'upkeep'); s.show('your next upkeep'); cnt();
  },
  'R7a-213'() {
    const s = new S('R7a-213', [{ battlefield: ['Shoreline Looter'], hand: ['Forest'], graveyard: [...n(3, 'Lab Rite'), ...n(3, 'Lab Bolt')], library: ['Lab Relic', 'Island', 'Lab Shrine', 'Forest'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Ox'] }], { turn: 9 });
    const lo = bf(s, 'Shoreline Looter'); att(s, [lo]); tryBlk(s, 'Lab Ox blocks the Looter', [[bf(s, 'Lab Ox', 1), lo]]); blk(s); dmg(s); s.note(`graveyard: ${s.t.players[0].zones.graveyard.length} cards`); res(s, 'Looter trigger resolved', [[/discard/i, 'Forest', 0]]); zone(s, 'hand'); s.note(`graveyard: ${s.t.players[0].zones.graveyard.length} cards`);
    goto_(s, 12, 'main1'); zone(s, 'hand'); s.note(`graveyard: ${s.t.players[0].zones.graveyard.length} cards`); att(s, [lo], 2); blk(s); dmg(s); res(s, 'Looter trigger resolved'); zone(s, 'hand'); s.note(`graveyard: ${s.t.players[0].zones.graveyard.length} cards`); lives(s);
  },
  'R7a-217'() {
    const s = new S('R7a-217', [{ battlefield: ['Elesh Norn, Mother of Machines', 'Ozolith, the Shattered Spire', ...n(2, 'Plains')], hand: ['Charming Prince', 'Rampant Rejuvenator'] }, {}, {}, {}], { turn: 8 });
    const rr = enter(s, 'Rampant Rejuvenator', 0, { '+1/+1': 2 }); ch(s, rr); let k = 0; cast(s, 'Charming Prince', 0, n(2, 'Plains')); s.will(/choose/i, (q) => { if (!q.options) return q.among?.includes(rr) ? [rr] : q.items ? q.items.map((i) => i.id) : []; k++; const want = k === 1 ? /exile/i : /3 life/i; const at = Math.max(0, q.options.findIndex((o) => want.test(o))); return q.kind === 'choose_modes' ? [String(at)] : at; }, 0, true);
    res(s, 'Prince resolved'); s.show('two triggers'); res(s, 'top trigger resolved'); lives(s); ch(s, rr); res(s, 'next trigger resolved'); lives(s); zone(s, 'exile'); zone(s, 'graveyard'); each(s, 'more'); next(s, 'end'); s.show('end step'); res(s, 'return trigger resolved'); ch(s, rr); zone(s, 'exile'); lands(s);
  },
});
