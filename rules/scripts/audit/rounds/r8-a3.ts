// @ts-nocheck
/** Audit round 8, chunk a3: transcripts of the described plays. `npx tsx <this file> R8a-002 …` plays some, without ids all. */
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
  for (const r of mine) if (!r.used && r.when !== TG) s.note(`runner: an answer was ready for a question like ${r.when}, but no such question came up here`);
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
/** The words with which a target is asked for. */
const TG = /target|which opponent|which player/i;
/** Put this on every target question of a moment, saying what is offered. */
const tg = (s, seat, ...ids) => [TG, these(s, ...ids), seat];
const people2 = (s) => { lives(s); people(s); };
/** On to the next beginning of combat of this turn. */
const nextCombat = (s) => { for (let k = 0; k < 8 && !(k && s.t.step === 'beginning_of_combat') && !s.crashed; k++) { around(s); if (s.t.step === 'beginning_of_combat') break; } who(s); };
/** Declared from the beginning of combat the table is in already. */
const att2 = (s, list_, def = 1, asks = []) => { down(s); up(s, [s.t.activeSeat]); W(s, asks, () => s.attack(list_, def)); up(s); s.show('attack'); combat(s); who(s); };
const casts = (s, k, seat = 0) => { const iid = s.t.players[seat].zones.command[0]; s.setup({ type: 'commander_casts', seat, defId: s.t.cards[iid].defId, delta: k }); s.note(`runner: casts from the command zone on record: ${JSON.stringify(s.t.players[seat].commanderCasts)}`); };
/** After a shuffle: these cards on top of the library, in this order (the dice of a shuffle are not the play's). */
const stackLib = (s, seat, names) => { const lb = [...s.t.players[seat].zones.library], top = names.map((x) => { const k = lb.findIndex((i) => s.name(i) === x); return k < 0 ? null : lb.splice(k, 1)[0]; }).filter(Boolean); s.t = { ...s.t, players: s.t.players.map((p) => (p.seat === seat ? { ...p, zones: { ...p.zones, library: [...top, ...lb] } } : p)) }; s.note(`runner: setup: after the shuffle ${nm(s, seat)}'s library is put in this order from the top: ${names.join(', ')}`); };
/** A shuffle that comes out as the play says: silent tries with other dice until `ok`, then once aloud with those dice. */
const shuffleTo = (s, ok, f) => { const was = s.t, wasL = s.lastStack, wasN = s.lines.length, seq = (seed) => { let a = seed; return () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; }; }, log = console.log; for (let k = 1; k < 400; k++) { s.rng = seq(k * 7919); console.log = () => {}; let good = false; try { f(); good = ok(); } finally { console.log = log; } s.t = was; s.lastStack = wasL; s.lines.length = wasN; if (good) { s.note(`runner: the dice are set so that the shuffle comes out in the order the play names`); s.rng = seq(k * 7919); f(); s.rng = undefined; return; } } s.rng = undefined; s.note('runner: no dice found for that shuffle'); f(); };
play({
  'R8a-003'() {
    const s = new S('R8a-003', [{ command: ['Skullbriar, the Walking Grave'], battlefield: [...n(3, 'Swamp'), ...n(3, 'Forest')], hand: ['Dig Up'], library: ['Lab Ox', 'Forest', 'Swamp', 'Duskshell Crawler', 'Forest', 'Swamp'] }, { battlefield: ['Lab Elf'] }], T8);
    const sk = cmd(s), du = inz(s, 'Dig Up', 'hand'), dc = inz(s, 'Duskshell Crawler', 'library'), el = bf(s, 'Lab Elf', 1); ch(s, sk); costs(s, du); costs(s, du, 0, { alt: 'cleave' });
    cast(s, du, 0, [...n(3, 'Swamp'), 'Forest'], [], { alt: 'cleave' }); s.show('Dig Up cast'); lands(s); s.note(`runner: mana value on the table's card: ${s.t.defs[s.t.cards[du].defId].manaValue}`); res(s, 'Dig Up resolved', [[/search/i, these(s, dc), 0]]); zone(s, 'hand'); seenBy(s, dc, 1); seenBy(s, dc, 0);
    cast(s, dc, 0, n(2, 'Forest')); lands(s); res(s, 'Crawler resolved', [[TG, sk, 0]]); res(s, 'its trigger resolved', [[TG, sk, 0]]); ch(s, sk); att(s, [sk]); blk(s, [[el, sk]]); dmg(s, [[/assign|damage|trample/i, divideBy(s, (l) => 1), 0]]); zones(s, 'graveyard'); ch(s, sk); res(s, 'Skullbriar trigger resolved'); ch(s, sk); lives(s);
  },
  'R8a-007'() {
    const s = new S('R8a-007', [{ battlefield: ['Plains', ...n(4, 'Swamp'), 'Lab Elf', 'Lab Bear'], hand: ['Temple of Silence', 'Sephiroth, Fabled SOLDIER', 'Bennie Bracks, Zoologist'], library: ['Lab Relic', 'Forest'] }, {}], T8);
    const te = inz(s, 'Temple of Silence', 'hand'), se = inz(s, 'Sephiroth, Fabled SOLDIER', 'hand'), bb = inz(s, 'Bennie Bracks, Zoologist', 'hand'), el = bf(s, 'Lab Elf'), be = bf(s, 'Lab Bear'); landNow(s, te); s.show('Temple played'); ch(s, te); res(s, 'scry resolved', [[/scry|top/i, keepTop, 0]]); lib(s, 0, 3); attempt(s, 'the Temple taps for mana', () => use(s, te, mana, 0, []));
    cast(s, se, 0, n(3, 'Swamp')); res(s, 'Sephiroth resolved'); s.show('enter trigger'); res(s, 'enter trigger resolved', [[/sacrifice/i, these(s, el), 0, true], [TG, 'p1', 0]]); zone(s, 'hand'); res(s, 'death trigger resolved', [[TG, 'p1', 0]]); lives(s); ch(s, se);
    costs(s, bb); cast(s, bb, 0, ['Plains', 'Swamp'], [[/convoke|tap/i, these(s, se, be), 0]]); s.show('Bennie cast'); lands(s); ch(s, se); ch(s, be); float(s); res(s, 'Bennie resolved'); ch(s, bb); next(s, 'end'); s.show('end step'); cntHands(s); zone(s, 'hand');
  },
  'R8a-011'() {
    const s = new S('R8a-011', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['Valakut, the Molten Pinnacle', ...n(5, 'Mountain')], hand: ['Resurrection Orb', 'Mountain'], library: ['Wildfire Elemental'] }, {}, {}, {}], T8);
    const dd = cmd(s), va = bf(s, 'Valakut, the Molten Pinnacle'), or = inz(s, 'Resurrection Orb', 'hand'), we = s.t.players[0].zones.library[0]; costs(s, or); cast(s, or, 0, n(2, 'Mountain')); res(s, 'Orb resolved'); use(s, or, kw('equip'), 0, [...n(3, 'Mountain'), va], [[TG, dd, 0]]); s.show('equip activated'); lands(s); res(s, 'equip resolved'); ch(s, dd); ch(s, or);
    W(s, [[TG, see(s, 'p0'), 0]], () => landNow(s, inz(s, 'Mountain', 'hand'))); s.show('Mountain played'); stack_(s); res(s, 'Valakut resolved', [[/damage/i, true, 0], [TG, see(s, 'p2'), 0]]); lives(s); stack_(s); res(s, 'Daredevil trigger resolved', [[TG, see(s, 'p2'), 0]]); lives(s);
    att(s, [dd], 3); res(s, 'attack trigger resolved', [[TG, see(s, 'p1'), 0]]); lives(s); zone(s, 'exile'); ch(s, we); offered(s, we); stack_(s); res(s, 'the trigger that follows resolved', [[TG, see(s, 'p1'), 0]]); lives(s); blk(s); dmg(s); people(s);
  },
  'R8a-015'() {
    const s = new S('R8a-015', [{ battlefield: ['Variable Chaser', ...n(5, 'Mountain'), ...n(4, 'Island')], hand: ['Snort', 'Mountain'], library: n(15, 'Forest') }, { hand: ['Lab Ox', 'Forest'], library: n(15, 'Forest') }], T8);
    const vc = bf(s, 'Variable Chaser'), sn = inz(s, 'Snort', 'hand'); s.setup({ type: 'choose', seat: 0, iid: vc, key: 'prepared', value: '1' }); s.note('runner: the copy of the prepare spell is cast through the prepared creature'); ch(s, vc); costs(s, vc); cast(s, vc, 0, n(3, 'Island')); s.show('Arc of Fortune copy cast'); lands(s); ch(s, vc); 
    res(s, 'prowess resolved'); res(s, 'Arc resolved', [[/discard|hand/i, true, 0], [/discard|hand/i, false, 1]]); cntHands(s); zones(s, 'hand'); zones(s, 'graveyard'); zones(s, 'exile'); ch(s, vc); attempt(s, 'the copy a second time (cost taken as paid by hand)', () => cast(s, vc, 0, 'self'));
    costs(s, sn); cast(s, sn, 0, [...n(5, 'Mountain'), 'Island'], [], { alt: 'flashback' }, 'graveyard'); s.show('Snort cast'); lands(s); res(s, 'prowess resolved'); res(s, 'Snort resolved', [[/discard|hand/i, false, 0], [/discard|hand/i, true, 1]]); cntHands(s); zones(s, 'graveyard'); zones(s, 'exile'); lives(s); ch(s, vc); att(s, [vc]); blk(s); dmg(s);
  },
  'R8a-019'() {
    const s = new S('R8a-019', [{ battlefield: ['Realmwalker', ...n(6, 'Forest')], hand: ['Springleaf Parade'], library: ['Lab Relic', 'Mirror Entity', 'Lab Bear'] }, {}, {}, {}], T8);
    const rw = bf(s, 'Realmwalker'), sp = inz(s, 'Springleaf Parade', 'hand'), [re, me, be] = s.t.players[0].zones.library; s.setup({ type: 'choose', seat: 0, iid: rw, key: 'creature_type', value: 'Elf' }); ch(s, rw); costs(s, sp, 0, { x: 4 }); cast(s, sp, 0, n(6, 'Forest'), [[/X/, 4, 0]], { x: 4 }); s.show('Parade cast'); lands(s); res(s, 'Parade resolved'); res(s, 'enter trigger resolved');
    const tk = () => mineAll(s).filter((i) => s.t.cards[i].isToken); s.note(`runner: ${tk().length} tokens`); tk().forEach((i) => ch(s, i)); abs(s, tk()[0]); attempt(s, 'a token taps for mana this turn', () => use(s, tk()[0], mana, 0, [], [], { color: 'W' }));
    goto_(s, 12, 'main1'); s.show("You's next turn"); zone(s, 'hand'); lib(s, 0, 3); ch(s, me, 'on top'); topSeen(s, 0); offered(s, me); costs(s, me); cast(s, me, 0, [`${tk()[0]}:W`, ...n(2, 'Forest')], [], {}, 'library'); s.show('Mirror Entity cast'); lands(s); ch(s, tk()[0]); res(s, 'Mirror Entity resolved'); ch(s, me); lib(s, 0, 2);
    seenBy(s, be, 0); offered(s, be); attempt(s, 'Lab Bear from the top of the library', () => cast(s, be, 0, n(2, 'Forest'), [], {}, 'library')); abs(s, me); abs(s, rw);
  },
  'R8a-023'() {
    const s = new S('R8a-023', [{ battlefield: ['Stick, Fearless Mentor', ...n(6, 'Mountain')], hand: ['Pyrohemia'], library: ['Mountain'] }, { battlefield: ['Lab Ox'] }], T8);
    const st = bf(s, 'Stick, Fearless Mentor'), py = inz(s, 'Pyrohemia', 'hand'), ox = bf(s, 'Lab Ox', 1), mt = s.t.players[0].zones.library[0]; cast(s, py, 0, n(4, 'Mountain')); res(s, 'Pyrohemia resolved'); use(s, py, other, 0, ['Mountain']); res(s, 'first activation resolved'); lives(s); ch(s, st); ch(s, ox); stack_(s); res(s, 'Stick trigger resolved'); zone(s, 'exile'); lib(s, 0, 2);
    offered(s, mt); landNow(s, mt, 'plays the exiled Mountain'); s.show('Mountain played'); use(s, py, other, 0, ['Mountain']); res(s, 'second activation resolved'); lives(s); ch(s, ox); stack_(s); use(s, py, other, 0, [mt]); res(s, 'third activation resolved'); lives(s); ch(s, ox); stack_(s); zone(s, 'exile'); lands(s);
    next(s, 'end'); s.show('end step'); stack_(s); res(s, 'end step trigger resolved'); ch(s, py);
  },
  'R8a-027'() {
    const s = new S('R8a-027', [{ battlefield: ['Jodah, the Unifier', ...n(2, 'Forest'), ...n(2, 'Island'), ...n(2, 'Mountain')], hand: ['The Capitoline Triad'], graveyard: ['Resurrection Orb', 'Skullclamp', 'Swiftfoot Boots', 'Glistening Sphere'], library: ['Forest', 'Lab Relic', 'Valki, God of Lies', 'Lab Ox', 'Lab Shrine', 'Lab Elf'] }, { library: ['Lab Bear', 'Lab Dragon'] }], T8);
    const jo = bf(s, 'Jodah, the Unifier'), tr = inz(s, 'The Capitoline Triad', 'hand'), va = s.t.players[0].zones.library[2], ox = s.t.players[0].zones.library[3], be = s.t.players[1].zones.library[0]; ch(s, jo); costs(s, tr); ch(s, tr); cast(s, tr, 0, [...n(2, 'Forest'), ...n(2, 'Island'), ...n(2, 'Mountain')]); s.show('Triad cast'); lands(s); stack_(s);
    res(s, 'Jodah trigger resolved', [[/which face/i, pick(s, /Tibalt/), 0], [/cast/i, yes, 0]]); stack_(s); lib(s, 0, 4); zone(s, 'exile'); res(s, 'Tibalt resolved'); ch(s, va); emblems(s); res(s, 'Triad resolved'); ch(s, jo); ch(s, tr); use(s, va, loy(2), 0); res(s, '+2 resolved'); ch(s, va); zones(s, 'exile'); offered(s, ox); offered(s, be); costs(s, be); seenBy(s, ox, 1);
  },
  'R8a-031'() {
    const s = new S('R8a-031', [{ battlefield: ['The Queen of Dale', 'Soulherder'], hand: ['Lush Portico', 'Forest'], library: ['Lab Bear', 'Lab Relic'] }, { battlefield: n(4, 'Mountain'), hand: ['Lab Bolt', 'Lab Bolt'] }], T8);
    const qu = bf(s, 'The Queen of Dale'), so = bf(s, 'Soulherder'), lp = inz(s, 'Lush Portico', 'hand'), be = s.t.players[0].zones.library[0]; landNow(s, lp); s.show('Portico played'); ch(s, lp); res(s, 'surveil resolved', [[/surveil|graveyard|top/i, keepTop, 0]]); lib(s, 0, 2);
    cast(s, 'Lab Bolt', 1, ['Mountain'], [[TG, 'p0', 1]]); stack_(s); res(s, 'Queen trigger resolved', [[/discard/i, these(s, be), 0]]); zone(s, 'hand'); zone(s, 'graveyard'); all(s); res(s, 'Bolt resolved'); lives(s);
    next(s, 'end', [[TG, see(s, qu), 0]]); s.show('end step'); stack_(s); res(s, 'Soulherder trigger resolved', [[/exile|may/i, true, 0]]); ch(s, qu); ch(s, so); stack_(s); if (s.snap.stack.items.length) res(s, "Soulherder's other trigger resolved"); ch(s, so); cast(s, 'Lab Bolt', 1, ['Mountain'], [[TG, 'p0', 1]]); stack_(s); res(s, 'second Bolt resolved'); lives(s); zone(s, 'hand'); all(s);
  },
  'R8a-035'() {
    const s = new S('R8a-035', [{ battlefield: ["Kroxa, Titan of Death's Hunger", 'Aggravated Assault', ...n(5, 'Mountain')] }, { hand: ['Forest'] }], T8);
    const kr = bf(s, "Kroxa, Titan of Death's Hunger"), aa = bf(s, 'Aggravated Assault'); att(s, [kr]); res(s, 'attack trigger resolved', [[/discard/i, 'Forest', 1]]); lives(s); zones(s, 'graveyard'); blk(s); dmg(s); next(s, 'main2'); use(s, aa, other, 0, n(5, 'Mountain')); lands(s); res(s, 'Assault resolved'); ch(s, kr); lands(s);
    around(s); who(s); if (s.t.step === 'main2') around(s); who(s); down(s); up(s, [0]); s.attack([kr], 1); up(s); s.show('second attack'); combat(s); who(s); res(s, 'attack trigger resolved'); lives(s); cntHands(s); blk(s); dmg(s); ch(s, kr); for (let i = 0; i < 4 && s.t.turn === 8 && !/^main/.test(s.t.step); i++) around(s); who(s); lands(s); ch(s, kr);
  },
  'R8a-039'() {
    const s = new S('R8a-039', [{ battlefield: ['Kozilek, Butcher of Truth'], graveyard: ['Lab Shrine', 'Lab Rite', 'Lab Elf'] }, { battlefield: [...n(2, 'Plains'), 'Lab Bear', 'Lab Ox', 'Lab Relic'], hand: ['Swords to Plowshares'] }], T8);
    const ko = bf(s, 'Kozilek, Butcher of Truth'), be = bf(s, 'Lab Bear', 1), ox = bf(s, 'Lab Ox', 1), re = bf(s, 'Lab Relic', 1); att(s, [ko]); stack_(s); cast(s, 'Swords to Plowshares', 1, ['Plains'], [[TG, ko, 1]]); lands(s, 1); res(s, 'Swords resolved'); lives(s); zones(s, 'exile'); stack_(s); const pl = perms(s, 'Plains', 1).find((i) => s.t.cards[i].tapped);
    res(s, 'annihilator resolved', [[/sacrifice/i, these(s, be, ox, re, pl), 1]]); zones(s, 'battlefield'); lands(s, 1); zones(s, 'graveyard'); stack_(s); combat(s); goto_(s, 8, 'main2'); lives(s); zones(s, 'graveyard');
  },
  'R8a-043'() {
    const s = new S('R8a-043', [{ battlefield: ['Vorinclex, Monstrous Raider', 'Lab Ox', ...n(3, 'Forest'), ...n(4, 'Swamp'), ...n(2, 'Plains')], hand: ['Thickest in the Thicket', 'Lab Exile'] }, { battlefield: ['Kozilek, Butcher of Truth', 'Lab Bear'], graveyard: ['Lab Rite'] }], T8);
    const ox = bf(s, 'Lab Ox'), ko = bf(s, 'Kozilek, Butcher of Truth', 1); cast(s, 'Thickest in the Thicket', 0, [...n(3, 'Forest'), ...n(2, 'Swamp')]); lands(s); res(s, 'Thicket resolved', [[TG, ox, 0]]); stack_(s); res(s, 'enter trigger resolved', [[TG, ox, 0]]); ch(s, ox);
    next(s, 'end'); s.show('end step'); stack_(s); cast(s, 'Lab Exile', 0, n(2, 'Plains'), [[TG, ko, 0]]); res(s, 'Lab Exile resolved'); zones(s, 'exile'); zone(s, 'graveyard', 1); cntHands(s); stack_(s); res(s, 'end step trigger resolved'); cntHands(s); stack_(s);
  },
  'R8a-047'() {
    const s = new S('R8a-047', [{ battlefield: ['Ouroboroid', ...n(5, 'Forest')], hand: ['Solid Ground'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const ou = bf(s, 'Ouroboroid'), f5 = perms(s, 'Forest').at(-1), four = perms(s, 'Forest').slice(0, 4); cast(s, 'Solid Ground', 0, four); lands(s); res(s, 'Solid Ground resolved', [[TG, f5, 0]]); stack_(s); res(s, 'earthbend resolved', [[TG, f5, 0]]); ch(s, f5); next(s, 'beginning_of_combat'); stack_(s); res(s, 'Ouroboroid trigger resolved'); ch(s, ou); ch(s, f5);
    att(s, [f5]); blk(s); dmg(s); next(s, 'main2'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[TG, f5, 1]]); res(s, 'Kill resolved'); ch(s, f5); stack_(s); res(s, 'return trigger resolved'); ch(s, f5); stack_(s); ch(s, ou);
  },
  'R8a-051'() {
    const s = new S('R8a-051', [{ command: ['Kitt Kanto, Mayhem Diva'], battlefield: ['Scute Swarm', ...n(3, 'Forest'), 'Mountain', 'Plains'], hand: ['Forest'] }, { battlefield: ['Lab Elf'] }], T8);
    const sc = bf(s, 'Scute Swarm'), el = bf(s, 'Lab Elf', 1), ki = s.t.players[0].zones.command[0]; landNow(s, inz(s, 'Forest', 'hand')); res(s, 'landfall resolved'); all(s); const st = ons(s, 'Scute Swarm').find((i) => i !== sc); costs(s, ki); cast(s, ki, 0, ['Mountain', 'Plains', ...n(2, 'Forest')], [], {}, 'command'); lands(s); res(s, 'Kitt Kanto resolved'); res(s, 'enter trigger resolved'); all(s); const ci = on(s, 'Citizen');
    next(s, 'beginning_of_combat'); s.show('beginning of combat'); stack_(s); res(s, 'Kitt Kanto trigger resolved', [[/tap/i, these(s, ci, st), 0, true], [TG, see(s, sc), 0]]); s.show('the follow-up trigger'); stack_(s); ch(s, ci); ch(s, st); res(s, 'follow-up resolved', [[TG, see(s, sc), 0]]); ch(s, sc); ch(s, st);
    tryNone(s); att(s, [sc]); blk(s, [[el, sc]]); dmg(s, [[/assign|damage|trample/i, divideBy(s, (l) => (/Elf/.test(l) ? 1 : 2)), 0]]); zones(s, 'graveyard'); all(s);
  },
  'R8a-055'() {
    const s = new S('R8a-055', [{ command: ['Aerid Konstrari'], battlefield: ['Fountainport', ...n(4, 'Forest'), ...n(4, 'Mountain')], hand: ['Heartwood Crafter'] }, {}, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const hc = inz(s, 'Heartwood Crafter', 'hand'), ae = s.t.players[0].zones.command[0], fp = bf(s, 'Fountainport'); cast(s, hc, 0, ['Forest']); res(s, 'Crafter resolved'); ch(s, hc); costs(s, hc); s.note('runner: the copy of the prepare spell is cast through the prepared creature'); cast(s, hc, 0, n(3, 'Mountain')); s.show('Soul Tether copy cast'); lands(s); ch(s, hc); res(s, 'Soul Tether resolved'); zones(s, 'graveyard'); zones(s, 'exile'); const A = ons(s, 'Heartwood')[0]; ch(s, A);
    costs(s, ae); cast(s, ae, 0, ['Mountain', ...n(3, 'Forest')], [], {}, 'command'); lands(s); res(s, 'Aerid resolved'); res(s, 'enter trigger resolved'); const B = ons(s, 'Heartwood').find((i) => i !== A); ch(s, B); abs(s, fp);
    use(s, fp, says(/"sacrifice"/i), 0, [`${A}:R`, `${B}:G`], [[/sacrifice/i, these(s, A), 0]]); s.show('Fountainport activated'); ch(s, A); ch(s, B); ch(s, fp); cntHands(s); res(s, 'draw resolved'); cntHands(s); cast(s, 'Lab Kill', 2, n(2, 'Swamp'), [[TG, ae, 2]]); res(s, 'Kill resolved', [[/command zone/i, true, 0]]); zone(s, 'command'); stack_(s); res(s, 'death trigger resolved', [[/command zone/i, true, 0]]); zone(s, 'command'); all(s); costs(s, ae);
  },
  'R8a-059'() {
    const s = new S('R8a-059', [{ command: ['Voja, Jaws of the Conclave'], battlefield: ['Realmwalker', 'Lab Elf'] }, { battlefield: ['Mountain'], hand: ['Lab Bolt'] }], T8);
    const vo = cmd(s), rw = bf(s, 'Realmwalker'), el = bf(s, 'Lab Elf'); att(s, [vo]); stack_(s); ch(s, vo); cast(s, 'Lab Bolt', 1, ['Mountain'], [tg(s, 1, el)]); res(s, 'Bolt resolved'); zones(s, 'graveyard'); stack_(s); cntHands(s); res(s, 'Voja trigger resolved'); ch(s, vo); ch(s, rw); cntHands(s); blk(s); dmg(s); people(s);
  },
  'R8a-063'() {
    const s = new S('R8a-063', [{ command: ['Beorn the Fierce'], battlefield: n(7, 'Forest'), hand: ['Beast Whisperer', 'Duskshell Crawler', 'Skullclamp'] }, { battlefield: [...n(2, 'Island'), ...n(2, 'Forest')], hand: ['Lab No', 'Lab Bear'] }], T8);
    const dc = inz(s, 'Duskshell Crawler', 'hand'); cntHands(s); cast(s, 'Beast Whisperer', 0, n(4, 'Forest')); stack_(s); res(s, 'Whisperer resolved'); cntHands(s); cast(s, dc, 0, n(2, 'Forest')); stack_(s); who(s); cast(s, 'Lab No', 1, n(2, 'Island'), [[TG, 'Duskshell Crawler', 1]]); stack_(s); res(s, 'Lab No resolved'); zones(s, 'graveyard'); stack_(s); cntHands(s); res(s, 'Whisperer trigger resolved'); cntHands(s); stack_(s);
    cast(s, 'Skullclamp', 0, ['Forest']); stack_(s); res(s, 'Skullclamp resolved'); cntHands(s); goto_(s, 9, 'main1'); cntHands(s); cast(s, 'Lab Bear', 1, n(2, 'Forest')); stack_(s); res(s, 'Lab Bear resolved'); cntHands(s); zones(s, 'graveyard');
  },
  'R8a-067'() {
    const s = new S('R8a-067', [{ command: ['Ingris Stingerquill'], battlefield: ['Wildfire Elemental', 'Purphoros, God of the Forge', ...n(4, 'Mountain')] }, {}, {}, {}], T8);
    const ig = cmd(s), we = bf(s, 'Wildfire Elemental'), pu = bf(s, 'Purphoros, God of the Forge'); ch(s, ig); ch(s, we); ch(s, pu); use(s, ig, other, 0, n(4, 'Mountain')); s.show('ability activated'); res(s, 'ability resolved'); all(s); stack_(s); const ca = on(s, 'Cadet'); res(s, 'Purphoros trigger resolved'); lives(s); stack_(s); each(s, 'Wildfire trigger'); all(s);
    att(s, [ca]); stack_(s); res(s, 'Ingris trigger resolved'); lives(s); stack_(s); each(s, 'Wildfire trigger'); all(s); blk(s); dmg(s); stack_(s);
  },
  'R8a-071'() {
    const s = new S('R8a-071', [{ battlefield: ["Innkeeper's Talent", 'Lab Bear', ...n(6, 'Forest')], hand: ['Unnatural Restoration'], graveyard: ['Strip Mine'] }, {}], T8);
    const it = bf(s, "Innkeeper's Talent"), be = bf(s, 'Lab Bear'), sm = inz(s, 'Strip Mine', 'graveyard'); s.setup({ type: 'choose', seat: 0, iid: it, key: 'level', value: '2' }); counters(s, be, '+1/+1', 1); s.setup({ type: 'poison', seat: 1, delta: 3 }); ch(s, it); ch(s, be); people(s); abs(s, it);
    use(s, it, says(/\{3\}\{G\}/), 0, n(4, 'Forest')); s.show('level 3 activated'); lands(s); res(s, 'level 3 resolved'); ch(s, it); cast(s, 'Unnatural Restoration', 0, n(2, 'Forest'), [tg(s, 0, sm)]); s.show('Restoration cast'); res(s, 'Restoration resolved', [[/proliferate/i, these(s, 'p1', be), 0]]); zone(s, 'hand'); people(s); ch(s, be); ch(s, it);
    next(s, 'beginning_of_combat', [tg(s, 0, be)]); stack_(s); res(s, 'Talent trigger resolved', [tg(s, 0, be)]); ch(s, be);
  },
  'R8a-075'() {
    const s = new S('R8a-075', [{ battlefield: ['Ancient Greenwarden', ...n(4, 'Forest')], graveyard: ['Underground Mortuary'], library: ['Fanatic of Rhonas', 'Mountain', 'Lab Bear'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const gw = bf(s, 'Ancient Greenwarden'), um = inz(s, 'Underground Mortuary', 'graveyard'), fr = s.t.players[0].zones.library[0]; landNow(s, um, 'plays Underground Mortuary from the graveyard'); s.show('Mortuary played'); ch(s, um); stack_(s); res(s, 'first surveil resolved', [[/surveil/i, sendDown, 0]]); zone(s, 'graveyard'); lib(s, 0, 3); res(s, 'second surveil resolved', [[/surveil/i, keepTop, 0]]); zone(s, 'graveyard'); lib(s, 0, 3); stack_(s);
    abs(s, fr); prio(s, 0); use(s, fr, kw('eternalize'), 0, n(4, 'Forest')); s.show('eternalize activated'); lands(s); zone(s, 'graveyard'); zone(s, 'exile'); res(s, 'eternalize resolved'); const tk = mineAll(s).find((i) => s.t.cards[i].isToken); ch(s, tk); stack_(s); abs(s, tk); attempt(s, 'the token taps for {G}{G}{G}{G} this turn', () => use(s, tk, (a) => mana(a) && /ferocious|power/i.test(JSON.stringify(a)), 0, [])); attempt(s, 'the token taps for {G} this turn', () => use(s, tk, mana, 0, []));
    goto_(s, 9, 'main1'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, gw)]); res(s, 'Kill resolved'); ch(s, gw); goto_(s, 10, 'main1'); zone(s, 'hand'); ch(s, tk); use(s, tk, (a) => mana(a) && /ferocious|power/i.test(JSON.stringify(a)), 0, []); float(s); ch(s, tk);
  },
  'R8a-079'() {
    const s = new S('R8a-079', [{ battlefield: ['Cankerbloom', ...n(4, 'Forest')], hand: ['Glistening Sphere'] }, {}], T8);
    const cb = bf(s, 'Cankerbloom'), gs = inz(s, 'Glistening Sphere', 'hand'); counters(s, cb, '+1/+1', 1); s.setup({ type: 'poison', seat: 1, delta: 1 }); ch(s, cb); people(s); cast(s, gs, 0, n(3, 'Forest')); res(s, 'Sphere resolved'); ch(s, gs); stack_(s); res(s, 'its trigger resolved', [[/proliferate/i, these(s, 'p1', cb), 0]]); people(s); ch(s, cb); ch(s, gs);
    use(s, cb, other, 0, ['Forest'], [[/choose 1 for/i, modesOf(s, /proliferate/i), 0]]); s.show('Cankerbloom activated'); zone(s, 'graveyard'); stack_(s); res(s, 'its ability resolved', [[/proliferate/i, these(s, 'p1'), 0]]); people(s); abs(s, gs); attempt(s, 'the Sphere taps for one mana', () => use(s, gs, mana, 0, [], [], { color: 'G' })); attempt(s, 'the Sphere taps for three mana', () => use(s, gs, (a) => mana(a) && /"amount":3/.test(JSON.stringify(a)), 0, [], [], { color: 'G' }));
    goto_(s, 10, 'main1'); people(s); ch(s, gs); use(s, gs, (a) => mana(a) && /"amount":3/.test(JSON.stringify(a)), 0, [], [[/colou?r/i, pick(s, /green|\{G\}/i), 0]], { color: 'G' }); float(s); ch(s, gs);
  },
  'R8a-083'() {
    const s = new S('R8a-083', [{ battlefield: ['Ozolith, the Shattered Spire', 'Galadriel, Light of Valinor', ...n(3, 'Forest'), ...n(2, 'Plains')], hand: ['Wood Elves', 'Charming Prince'], library: ['Lab Relic', 'Forest'] }, {}], T8);
    const oz = bf(s, 'Ozolith, the Shattered Spire'), ga = bf(s, 'Galadriel, Light of Valinor'), we = inz(s, 'Wood Elves', 'hand'), cp = inz(s, 'Charming Prince', 'hand'); cast(s, we, 0, [...n(2, 'Forest'), 'Plains']); res(s, 'Wood Elves resolved', [ord(/^Wood Elves/, /^Galadriel/), [/Galadriel/i, modesOf(s, /\+1\/\+1/), 0]]); stack_(s); res(s, 'Galadriel trigger resolved', [[/Galadriel/i, modesOf(s, /\+1\/\+1/), 0]]); ch(s, ga); ch(s, we); res(s, 'Wood Elves trigger resolved'); lands(s); ch(s, we);
    cast(s, cp, 0, ['Plains', 'Forest']); res(s, 'Prince resolved', [ord(/^Galadriel/, /^Charming/), [/Galadriel/i, modesOf(s, /\{G\}/), 0], [/Charming Prince/i, modesOf(s, /3 life/i), 0]]); stack_(s); res(s, 'Prince trigger resolved', [[/Charming Prince/i, modesOf(s, /3 life/i), 0]]); lives(s); res(s, 'Galadriel trigger resolved', [[/Galadriel/i, modesOf(s, /\{G\}/), 0]]); float(s); stack_(s);
    use(s, oz, says(/put_counters|counter/i), 0, undefined, [tg(s, 0, cp)]); s.show('Ozolith activated'); float(s); lands(s); res(s, 'Ozolith ability resolved'); ch(s, cp); ch(s, ga); ch(s, we); float(s); lives(s);
  },
  'R8a-087'() {
    const s = new S('R8a-087', [{ command: ['Yarus, Roar of the Old Gods'], battlefield: ['Panoptic Projektor', 'Lab Bear', ...n(4, 'Forest')], hand: ['Printlifter Ooze'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}], T8);
    const pp = bf(s, 'Panoptic Projektor'), oo = inz(s, 'Printlifter Ooze', 'hand'); costs(s, oo, 0, { faceDown: 'disguise' }); use(s, pp, other, 0, []); stack_(s); if (s.snap.stack.items.length) res(s, 'Projektor ability resolved'); costs(s, oo, 0, { faceDown: 'disguise' }); cast(s, oo, 0, [], [], { faceDown: 'disguise' }); s.show('Ooze cast face down'); lands(s); res(s, 'Ooze resolved'); ch(s, oo); seenBy(s, oo, 1); costs(s, oo);
    faceUp(s, oo, 0, n(4, 'Forest')); s.show('Ooze face up'); lands(s); ch(s, oo); stack_(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, oo)]); s.show('Kill cast'); stack_(s); res(s, 'Kill resolved'); zones(s, 'graveyard'); stack_(s); res(s, 'first trigger resolved'); all(s); stack_(s); res(s, 'second trigger resolved'); all(s); stack_(s);
  },
  'R8a-091'() {
    const s = new S('R8a-091', [{ command: ['Atla Palani, Nest Tender'], battlefield: [...n(3, 'Forest'), ...n(3, 'Mountain'), ...n(3, 'Plains')], hand: ['Annie Joins Up', 'Lab Bolt'], library: ['Forest', 'Lab Bear', 'Plains', 'Lab Ox', 'Lab Relic'] }, { battlefield: ['Lab Dragon'] }], T8);
    const at = cmd(s), dr = bf(s, 'Lab Dragon', 1); cast(s, 'Annie Joins Up', 0, [...n(2, 'Forest'), 'Mountain', 'Plains']); res(s, 'Annie resolved', [tg(s, 0, dr)]); stack_(s); res(s, 'its trigger resolved', [tg(s, 0, dr)]); stack_(s); zones(s, 'graveyard'); use(s, at, other, 0, n(2, 'Plains')); stack_(s); res(s, 'Atla ability resolved'); stack_(s); all(s); const eg = on(s, 'Egg');
    cast(s, 'Lab Bolt', 0, ['Mountain'], [tg(s, 0, eg)]); res(s, 'Bolt resolved'); stack_(s); lib(s, 0, 6); res(s, 'first Atla trigger resolved'); all(s); lib(s, 0, 6); stack_(s); res(s, 'second Atla trigger resolved'); all(s); lib(s, 0, 6); stack_(s);
  },
  'R8a-095'() {
    const s = new S('R8a-095', [{ command: ['Scion of the Ur-Dragon'], battlefield: ['Temur Ascendancy', ...n(2, 'Forest'), 'Mountain', ...n(4, 'Island')], hand: ['Noble Hierarch', 'Atarka, World Render'] }, {}, {}, {}], T8);
    const nh = inz(s, 'Noble Hierarch', 'hand'), at = inz(s, 'Atarka, World Render', 'hand'); cast(s, nh, 0, ['Forest']); res(s, 'Hierarch resolved'); ch(s, nh); stack_(s); costs(s, at); cast(s, at, 0, [`${nh}:G`, 'Forest', 'Mountain', ...n(4, 'Island')]); s.show('Atarka cast'); lands(s); ch(s, nh); cntHands(s); res(s, 'Atarka resolved'); stack_(s); res(s, 'Ascendancy trigger resolved', [[/draw/i, true, 0]]); cntHands(s); ch(s, at);
    att(s, [at], 2); stack_(s); each(s, 'attack trigger resolved'); ch(s, at); blk(s); dmg(s); dmg(s); people(s);
  },
  'R8a-099'() {
    const s = new S('R8a-099', [{ command: ['Errant and Giada'], battlefield: ['Watcher of the Spheres', ...n(3, 'Plains'), ...n(3, 'Island')], hand: ['Jackdaw Savior', 'Cathar Commando'] }, { battlefield: n(2, 'Mountain'), hand: ['Lab Bolt', 'Lab Bolt'] }, {}], T8);
    const wa = bf(s, 'Watcher of the Spheres'), js = inz(s, 'Jackdaw Savior', 'hand'), eg = s.t.players[0].zones.command[0], cc = inz(s, 'Cathar Commando', 'hand'); costs(s, js); costs(s, eg); costs(s, cc); cast(s, js, 0, ['Plains', 'Island']); lands(s); res(s, 'Savior resolved'); stack_(s); res(s, 'Watcher trigger resolved'); ch(s, wa); cast(s, eg, 0, ['Plains', 'Island'], [], {}, 'command'); lands(s); res(s, 'Errant and Giada resolved'); stack_(s); res(s, 'Watcher trigger resolved'); ch(s, wa);
    costs(s, cc); cast(s, cc, 0, ['Plains', 'Island']); lands(s); res(s, 'Commando resolved'); stack_(s); ch(s, wa); att(s, [wa]); blk(s); dmg(s); next(s, 'main2'); for (const k of [1, 2]) { cast(s, 'Lab Bolt', 1, ['Mountain'], [tg(s, 1, wa)]); res(s, `Bolt ${k} resolved`); ch(s, wa); } next(s, 'end'); ch(s, wa); goto_(s, 9, 'upkeep'); ch(s, wa);
  },
  'R8a-103'() {
    const s = new S('R8a-103', [{ command: ['Goro-Goro and Satoru'], battlefield: ['Lab Elf', ...n(4, 'Mountain'), ...n(3, 'Swamp')], hand: ['Raphael, the Nightwatcher', 'Great Train Heist'] }, {}, {}, {}], T8);
    const gg = cmd(s), el = bf(s, 'Lab Elf'), ra = inz(s, 'Raphael, the Nightwatcher', 'hand'), h = inz(s, 'Great Train Heist', 'hand'); att(s, [gg, el], 2); blk(s); costs(s, ra); cast(s, ra, 0, [...n(2, 'Mountain'), 'Swamp'], [[/return/i, these(s, el), 0]], { alt: 'sneak' }); s.show('Raphael cast'); zone(s, 'hand'); lands(s); res(s, 'Raphael resolved'); ch(s, ra); combat(s); stack_(s);
    costs(s, h); attempt(s, 'the Heist with both modes for three lands only', () => { prio(s, 0); return s.put(h, 0, {}, { pay: [...n(2, 'Mountain'), 'Swamp'], modes: [1, 2] }); }); W(s, [[/choose one or more|spree|mode/i, modesOf(s, /get \+1\/\+0/i, /opponent/i), 0], tg(s, 0, 'p2')], () => { prio(s, 0); s.put(h, 0, {}, { pay: [...n(2, 'Mountain'), ...n(2, 'Swamp')], modes: [1, 2] }); }); s.show('Heist cast'); lands(s); stack_(s); res(s, 'Heist resolved', [tg(s, 0, 'p2')]); ch(s, gg); ch(s, ra); dmg(s); stack_(s); each(s, 'trigger resolved'); all(s); dmg(s); stack_(s); each(s, 'trigger resolved'); all(s); people(s); who(s);
  },
  'R8a-107'() {
    const s = new S('R8a-107', [{ command: ['Toph, the First Metalbender'], battlefield: ['Earthbender Ascension', ...n(2, 'Mountain'), ...n(2, 'Forest')], hand: ['Claws of Gix', 'Toph, Greatest Earthbender'] }, {}], T8);
    const tm = cmd(s), ea = bf(s, 'Earthbender Ascension'), cg = inz(s, 'Claws of Gix', 'hand'), tg_ = inz(s, 'Toph, Greatest Earthbender', 'hand'); counters(s, ea, 'quest', 3); ch(s, ea); cast(s, cg, 0, []); res(s, 'Claws resolved'); ch(s, cg); stack_(s); res(s, 'Ascension trigger resolved', [tg(s, 0, tm)]); ch(s, ea); stack_(s); res(s, 'follow-up trigger resolved', [tg(s, 0, tm)]); ch(s, tm); attempt(s, 'by hand a Forest comes to the hand and is played as the land of the turn', () => { const f = s.t.players[0].zones.library[0]; s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [f], to: 'hand' }] }, 'a Forest into the hand, by hand'); return landNow(s, f); });
    cast(s, tg_, 0, [...n(2, 'Mountain'), ...n(2, 'Forest')]); lands(s); res(s, 'Toph resolved', [tg(s, 0, cg)]); stack_(s); all(s); res(s, 'enter trigger resolved', [tg(s, 0, cg)]); ch(s, cg); att(s, [cg, tm]); blk(s); dmg(s); ch(s, cg); dmg(s); next(s, 'end', [tg(s, 0, cg)]); s.show('end step'); stack_(s); res(s, 'Metalbender trigger resolved', [tg(s, 0, cg)]); ch(s, cg); ch(s, tm);
  },
  'R8a-111'() {
    const s = new S('R8a-111', [{ battlefield: ['Skullclamp', 'Lab Bear', ...n(13, 'Forest')], hand: ['Finale of Devastation'], library: ['Forest', 'Avatar Kyoshi, Earthbender', 'Lab Ox', 'Forest'] }, {}], T8);
    const sk = bf(s, 'Skullclamp'), be = bf(s, 'Lab Bear'), ky = s.t.players[0].zones.library[1], fd = inz(s, 'Finale of Devastation', 'hand'), f1 = perms(s, 'Forest')[0]; costs(s, fd, 0, { x: 10 }); cast(s, fd, 0, n(12, 'Forest'), [], { x: 10 }); s.show('Finale cast'); lands(s); res(s, 'Finale resolved', [[/where|zone/i, pick(s, /^Only the library/i), 0], [/search|find/i, these(s, ky), 0]]); ch(s, ky); ch(s, be); lib(s, 0, 4);
    use(s, sk, kw('equip'), 0, ['Forest'], [tg(s, 0, ky)]); res(s, 'equip resolved'); ch(s, ky); next(s, 'beginning_of_combat', [tg(s, 0, f1)]); stack_(s); res(s, 'Kyoshi trigger resolved', [tg(s, 0, f1)]); ch(s, f1); ch(s, ky); ch(s, be); att(s, [ky, be, f1]); blk(s); dmg(s);
  },
  'R8a-115'() {
    const s = new S('R8a-115', [{ battlefield: ["Innkeeper's Talent", 'Lab Bear', 'Lab Ox', ...n(5, 'Forest')] }, { battlefield: n(6, 'Swamp'), hand: ['Lab Kill', 'Lab Kill'] }], T8);
    const it = bf(s, "Innkeeper's Talent"), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox'); ch(s, it); attempt(s, 'level 3 first', () => use(s, it, says(/\{3\}\{G\}/), 0, n(4, 'Forest'))); use(s, it, says(/"mana":"\{G\}"/), 0, ['Forest']); lands(s); res(s, 'level 2 resolved'); ch(s, it); use(s, it, says(/\{3\}\{G\}/), 0, n(4, 'Forest')); lands(s); res(s, 'level 3 resolved'); ch(s, it);
    next(s, 'beginning_of_combat', [tg(s, 0, be)]); stack_(s); res(s, 'Talent trigger resolved', [tg(s, 0, be)]); ch(s, be); ch(s, ox); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, be)]); stack_(s); res(s, 'ward resolved', [[/ward|pay/i, false, 1]]); zones(s, 'graveyard'); ch(s, be); lands(s, 1); stack_(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, ox)]); stack_(s); res(s, 'second Kill resolved'); zones(s, 'graveyard'); ch(s, be); ch(s, ox); lands(s, 1);
  },
  'R8a-119'() {
    const s = new S('R8a-119', [{ command: ['Skullbriar, the Walking Grave'], hand: ['Benevolent Hydra'], battlefield: [...n(2, 'Swamp'), ...n(2, 'Forest')] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}], T8);
    const sk = cmd(s), hy = enter(s, 'Benevolent Hydra', 0, { '+1/+1': 2 }); ch(s, sk); ch(s, hy); att(s, [sk], 2); blk(s); use(s, hy, other, 0, [], [tg(s, 0, sk)]); s.show('Hydra activated'); ch(s, hy); res(s, 'Hydra ability resolved'); ch(s, sk); ch(s, hy); dmg(s); stack_(s); res(s, 'Skullbriar trigger resolved'); ch(s, sk); people(s);
    next(s, 'main2'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, sk)]); res(s, 'Kill resolved', [[/command zone/i, true, 0]]); zone(s, 'command'); zone(s, 'graveyard'); s.note(`counters on it now: ${JSON.stringify(s.t.cards[sk].counters)}`); costs(s, sk); cast(s, sk, 0, [...n(2, 'Swamp'), ...n(2, 'Forest')], [], {}, 'command'); lands(s); res(s, 'Skullbriar resolved'); ch(s, sk); ch(s, hy); stack_(s);
  },
  'R8a-123'() {
    const s = new S('R8a-123', [{ command: ['Captain Kirk, Boldly Going'], battlefield: ['Commander Spock', 'Sun Titan', ...n(2, 'Forest'), 'Plains', 'Island'], graveyard: ['Strip Mine', 'Swan Song'], library: ['Archaeomancer', 'Lab Relic', 'Forest'] }, {}], T8);
    const ki = cmd(s), sp = bf(s, 'Commander Spock'), su = bf(s, 'Sun Titan'), sm = inz(s, 'Strip Mine', 'graveyard'), ss = inz(s, 'Swan Song', 'graveyard'), ar = s.t.players[0].zones.library[0], fo = s.t.players[0].zones.library[2]; att(s, [ki, sp, su], 1, [ord(/^Captain Kirk/, /^Commander Spock/, /^Sun Titan/), tg(s, 0, sm)]); stack_(s); res(s, 'Titan trigger resolved', [[/return|may/i, true, 0]]); ch(s, sm); lands(s);
    res(s, 'Spock trigger resolved', [[/cast/i, yes, 0]]); s.show('Archaeomancer on the stack'); stack_(s); cntHands(s); res(s, 'Archaeomancer resolved', [tg(s, 0, ss)]); stack_(s); res(s, 'its trigger resolved', [tg(s, 0, ss)]); zone(s, 'hand'); stack_(s); res(s, 'Kirk trigger resolved', [[/where/i, pick(s, /^Only the library/i), 0], [/search|find/i, these(s, fo), 0]]); zone(s, 'hand'); seenBy(s, fo, 1); lib(s, 0, 3); cntHands(s); blk(s); dmg(s); ch(s, ki); ch(s, sp); ch(s, su); people(s);
  },
  'R8a-127'() {
    const s = new S('R8a-127', [{ command: ['Yarus, Roar of the Old Gods'], battlefield: ['Hauntwoods Shrieker', ...n(2, 'Forest')], hand: ['Wood Elves'], library: ['Lab Bolt', 'Lab Bear', 'Forest'] }, { battlefield: ['Lab Ox'] }], T8);
    const ya = cmd(s), hs = bf(s, 'Hauntwoods Shrieker'), we = downBf(s, 'Wood Elves'), lb = s.t.players[0].zones.library[0], ox = bf(s, 'Lab Ox', 1); ch(s, we); lib(s, 0, 3);
    att(s, [hs, we]); stack_(s); res(s, 'manifest dread resolved', [[/manifest|dread|face down|battlefield/i, these(s, lb), 0]]); downs(s); seenBy(s, lb, 1); zone(s, 'graveyard'); combat(s); use(s, hs, other, 0, n(2, 'Forest'), [tg(s, 0, lb)]); stack_(s); res(s, 'Shrieker ability resolved', [[/turn .*face up/i, true, 0]]); ch(s, lb); seenBy(s, lb, 1); downs(s);
    blk(s, [[ox, we]]); dmg(s); ch(s, ox); ch(s, we); zones(s, 'graveyard'); cntHands(s); stack_(s); res(s, 'Yarus trigger resolved'); ch(s, we); combat(s); stack_(s); if (s.snap.stack.items.length) resAll(s, 'what is still on the stack resolved'); lands(s); cntHands(s);
  },
  'R8a-131'() {
    const s = new S('R8a-131', [{ battlefield: ['Bloodletter of Aclazotz', 'Resurrection Orb', 'Lab Ox', ...n(2, 'Mountain')], hand: ['Lab Bolt', 'Lab Bolt'] }, {}], T8);
    const bl = bf(s, 'Bloodletter of Aclazotz'), or = bf(s, 'Resurrection Orb'), ox = bf(s, 'Lab Ox'); wear(s, or, bl); ch(s, bl); att(s, [bl, ox]); blk(s); dmg(s); next(s, 'main2'); cast(s, 'Lab Bolt', 0, ['Mountain'], [tg(s, 0, 'p1')]); res(s, 'Bolt resolved'); lives(s); goto_(s, 9, 'upkeep'); lands(s); cast(s, 'Lab Bolt', 0, ['Mountain'], [tg(s, 0, 'p1')]); res(s, 'second Bolt resolved'); lives(s); who(s);
  },
  'R8a-135'() {
    const s = new S('R8a-135', [{ command: ['Toph, Greatest Earthbender'], battlefield: ['Kodama of the West Tree', ...n(4, 'Forest'), ...n(3, 'Mountain')], library: ['Lab Relic', 'Mountain', 'Forest', 'Mountain'] }, { battlefield: ['Lab Elf'] }], T8);
    casts(s, 1); const to = s.t.players[0].zones.command[0], fs = perms(s, 'Forest'), f4 = fs[3], el = bf(s, 'Lab Elf', 1), [, mt, fo] = s.t.players[0].zones.library; costs(s, to); cast(s, to, 0, [...fs.slice(0, 3), ...n(3, 'Mountain')], [], {}, 'command'); lands(s); res(s, 'Toph resolved', [tg(s, 0, f4)]); stack_(s); res(s, 'enter trigger resolved', [tg(s, 0, f4)]); ch(s, f4); att(s, [f4]); blk(s, [[el, f4]]);
    dmg(s, [[/assign|damage|trample/i, divideBy(s, (l) => (/Elf/.test(l) ? 1 : 5)), 0]]); zones(s, 'graveyard'); stack_(s); res(s, 'Kodama trigger resolved', [[/search|find/i, these(s, mt), 0]]); lands(s); dmg(s, [[/assign|damage|trample/i, divideBy(s, (l) => 6), 0]]); stack_(s); res(s, 'Kodama trigger resolved', [[/search|find/i, these(s, fo), 0]]); lands(s); ch(s, mt); ch(s, fo); lives(s);
  },
  'R8a-139'() {
    const s = new S('R8a-139', [{ battlefield: ['Kozilek, Butcher of Truth', 'Vorinclex, Voice of Hunger'] }, { battlefield: [...n(4, 'Plains'), 'Lab Bear', 'Lab Ox'], hand: ['Swords to Plowshares'] }], T8);
    const ko = bf(s, 'Kozilek, Butcher of Truth'), vo = bf(s, 'Vorinclex, Voice of Hunger'), be = bf(s, 'Lab Bear', 1), p = perms(s, 'Plains', 1); att(s, [ko, vo]); stack_(s); cast(s, 'Swords to Plowshares', 1, [p[0]], [tg(s, 1, vo)]); s.show('Swords cast'); stack_(s); res(s, 'Vorinclex trigger resolved'); stack_(s); res(s, 'Swords resolved'); lives(s); zones(s, 'exile'); stack_(s);
    res(s, 'annihilator resolved', [[/sacrifice/i, these(s, be, ...p.slice(1)), 1]]); lands(s, 1); zones(s, 'battlefield'); blk(s); dmg(s); goto_(s, 9, 'upkeep'); lands(s, 1); goto_(s, 11, 'upkeep'); lands(s, 1);
  },
  'R8a-143'() {
    const s = new S('R8a-143', [{ command: ['Scion of the Ur-Dragon'], battlefield: ['Atarka, World Render', 'Hellkite Charger', ...n(3, 'Mountain'), ...n(4, 'Forest')] }, { battlefield: ['Lab Dragon'] }], T8);
    const at = bf(s, 'Atarka, World Render'), hc = bf(s, 'Hellkite Charger'), dr = bf(s, 'Lab Dragon', 1), O = ord(/^Hellkite/, /^Atarka/); att(s, [at, hc], 1, [O]); stack_(s); each(s, 'attack trigger resolved', [[/pay/i, payWith(s, 1, [...n(3, 'Mountain'), ...n(4, 'Forest')]), 0]]); lands(s); ch(s, at); ch(s, hc); combat(s); blk(s, [[dr, at]]);
    dmg(s, [[/assign|damage|trample/i, divideBy(s, (l) => (/Dragon/.test(l) ? 5 : 1)), 0]]); ch(s, at); zones(s, 'graveyard'); dmg(s, [[/assign|damage|trample/i, divideBy(s, (l) => 6), 0]]); nextCombat(s); who(s); lands(s); att2(s, [at, hc], 1, [O]); stack_(s); each(s, 'attack trigger resolved', [[/pay/i, false, 0]]); ch(s, at); ch(s, hc); blk(s); dmg(s); dmg(s); for (let k = 0; k < 4 && s.t.turn === 8 && !['main2', 'beginning_of_combat'].includes(s.t.step); k++) around(s); who(s); lives(s);
  },
  'R8a-147'() {
    const s = new S('R8a-147', [{ command: ['Yedora, Grave Gardener'], battlefield: ['Ulvenwald Hydra', 'Claws of Gix', ...n(6, 'Forest')] }, {}, { battlefield: ['Lab Dragon', 'Strip Mine'] }], T8);
    const hy = bf(s, 'Ulvenwald Hydra'), cg = bf(s, 'Claws of Gix'), f1 = bf(s, 'Forest'), dr = bf(s, 'Lab Dragon', 2), sm = bf(s, 'Strip Mine', 2); ch(s, hy); att(s, [hy], 2); blk(s, [[dr, hy]]); dmg(s); zones(s, 'graveyard'); ch(s, hy); next(s, 'main2'); use(s, sm, says(/"sacrifice"/), 2, [], [tg(s, 2, f1)]); s.show('Strip Mine activated'); zones(s, 'graveyard'); stack_(s);
    use(s, cg, other, 0, [f1], [[/sacrifice/i, these(s, f1), 0]]); s.show('Claws activated'); zones(s, 'graveyard'); ch(s, hy); stack_(s); lands(s); res(s, 'Claws ability resolved'); lives(s); stack_(s); res(s, 'Strip Mine ability resolved'); lands(s); zones(s, 'graveyard'); lives(s);
  },
  'R8a-151'() {
    const s = new S('R8a-151', [{ command: ['Toph, Greatest Earthbender'], battlefield: ['Evolutionary Leap', 'Evendo Brushrazer', 'Lab Bear', 'Forest'], library: ['Mountain', 'Lab Ox', 'Forest', 'Lab Relic'] }, {}], T8);
    const le = bf(s, 'Evolutionary Leap'), eb = bf(s, 'Evendo Brushrazer'), be = bf(s, 'Lab Bear'), [mt, ox, fo] = s.t.players[0].zones.library; use(s, le, other, 0, ['Forest'], [[/sacrifice/i, these(s, be), 0]]); s.show('Leap activated'); zone(s, 'graveyard'); stack_(s); res(s, 'Brushrazer trigger resolved'); zone(s, 'exile'); stack_(s); res(s, 'Leap resolved'); zone(s, 'hand'); lib(s, 0, 4); offered(s, mt);
    landNow(s, mt, 'plays the exiled Mountain'); s.show('Mountain played'); use(s, mt, mana, 0, []); float(s); ch(s, mt); use(s, eb, mana, 0, [], [[/sacrifice/i, these(s, mt), 0]]); s.show('Brushrazer activated'); float(s); ch(s, eb); stack_(s); zone(s, 'graveyard'); res(s, 'Brushrazer trigger resolved'); zone(s, 'exile'); float(s); offered(s, fo); attempt(s, 'the exiled Forest is played this turn', () => landNow(s, fo));
  },
  'R8a-155'() {
    const s = new S('R8a-155', [{ battlefield: ['Forest', 'Mountain', ...n(3, 'Island')], hand: ['Temur Ascendancy', 'Mana Drain'] }, { battlefield: ['Island'], hand: ['Swan Song'] }], T8);
    cast(s, 'Temur Ascendancy', 0, ['Forest', 'Mountain', 'Island']); s.show('Ascendancy cast'); cast(s, 'Swan Song', 1, ['Island'], [[TG, 'Temur Ascendancy', 1]]); stack_(s); cast(s, 'Mana Drain', 0, n(2, 'Island'), [[TG, 'Swan Song', 0]]); s.show('Drain cast'); stack_(s); lands(s); res(s, 'Drain resolved'); zones(s, 'graveyard'); zones(s, 'battlefield'); stack_(s); res(s, 'Ascendancy resolved'); zones(s, 'battlefield'); next(s, 'main2'); s.show('postcombat main'); stack_(s); float(s); if (s.snap.stack.items.length) res(s, 'delayed trigger resolved'); float(s); next(s, 'end'); float(s);
  },
  'R8a-159'() {
    const s = new S('R8a-159', [{ battlefield: ['Lab Ox', ...n(6, 'Forest'), ...n(5, 'Mountain')], hand: ['Ulamog, the Infinite Gyre'] }, { battlefield: ['Lab Relic', 'Lab Bear', ...n(2, 'Forest')], hand: ['Heroic Intervention'] }], T8);
    const ox = bf(s, 'Lab Ox'), ul = inz(s, 'Ulamog, the Infinite Gyre', 'hand'), re = bf(s, 'Lab Relic', 1), be = bf(s, 'Lab Bear', 1); cast(s, ul, 0, [...n(6, 'Forest'), ...n(5, 'Mountain')], [tg(s, 0, re)]); s.show('Ulamog cast'); lands(s); stack_(s); cast(s, 'Heroic Intervention', 1, n(2, 'Forest')); stack_(s); res(s, 'Intervention resolved'); ch(s, re); ch(s, be); stack_(s); res(s, 'Ulamog trigger resolved'); ch(s, re); zones(s, 'graveyard'); res(s, 'Ulamog resolved'); ch(s, ul);
    att(s, [ox]); blk(s, [[be, ox]]); dmg(s); ch(s, be); ch(s, ox); goto_(s, 9, 'upkeep'); ch(s, be); ch(s, ox); lives(s);
  },
  'R8a-163'() {
    const s = new S('R8a-163', [{ command: ['Kaalia of the Vast'], battlefield: ['Swiftfoot Boots', 'Command Beacon', ...n(3, 'Plains'), 'Swamp', 'Mountain'], hand: ['Hellkite Charger'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    casts(s, 2); const ka = s.t.players[0].zones.command[0], cb = bf(s, 'Command Beacon'), bo = bf(s, 'Swiftfoot Boots'), hc = inz(s, 'Hellkite Charger', 'hand'); costs(s, ka); use(s, cb, says(/"sacrifice"/), 0, []); s.show('Beacon activated'); res(s, 'Beacon resolved', [[/command zone/i, false, 0]]); zone(s, 'hand'); zone(s, 'command'); costs(s, ka); cast(s, ka, 0, [...n(2, 'Plains'), 'Swamp', 'Mountain'], [], {}, 'hand'); lands(s); res(s, 'Kaalia resolved'); ch(s, ka);
    use(s, bo, kw('equip'), 0, ['Plains'], [tg(s, 0, ka)]); res(s, 'equip resolved'); ch(s, ka); attempt(s, 'Opp casts Lab Kill on Kaalia', () => cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, ka)])); att(s, [ka]); stack_(s); res(s, 'Kaalia trigger resolved', [[/battlefield|put|may/i, these(s, hc), 0, true]]); ch(s, hc); combat(s); stack_(s); blk(s); dmg(s); people(s); s.note(`runner: casts from the command zone on record: ${JSON.stringify(s.t.players[0].commanderCasts)}`);
  },
  'R8a-167'() {
    const s = new S('R8a-167', [{ battlefield: n(2, 'Forest'), hand: ['Crop Rotation'], library: ['Lab Relic', 'Strip Mine'] }, { battlefield: ['Strip Mine', ...n(2, 'Forest')] }], T8);
    goto_(s, 9, 'main1'); const [fa, fb] = perms(s, 'Forest'), os = bf(s, 'Strip Mine', 1), of = bf(s, 'Forest', 1), sm = inz(s, 'Strip Mine', 'library'); use(s, os, says(/"sacrifice"/), 1, [], [tg(s, 1, fa)]); s.show('Strip Mine activated'); zones(s, 'graveyard'); stack_(s); cast(s, 'Crop Rotation', 0, [fa], [[/sacrifice/i, these(s, fa), 0]]); s.show('Rotation cast'); zones(s, 'graveyard'); lands(s); stack_(s); res(s, 'Rotation resolved', [[/search|find/i, these(s, sm), 0]]); ch(s, sm); stack_(s);
    use(s, sm, says(/"sacrifice"/), 0, [], [tg(s, 0, of)]); s.show("You's Strip Mine activated"); stack_(s); res(s, "You's ability resolved"); lands(s, 1); stack_(s); res(s, "Opp's ability resolved"); lands(s); lands(s, 1); zones(s, 'graveyard'); ch(s, fb);
  },
  'R8a-171'() {
    const s = new S('R8a-171', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['Eidolon of the Great Revel', 'Strip Mine'], hand: ['Null Elemental Blast'] }, { battlefield: [...n(3, 'Plains'), 'Island', ...n(3, 'Mountain')], hand: ['Watcher of the Spheres', 'Aurelia, the Law Above'] }], T8);
    goto_(s, 9, 'main1'); const ei = bf(s, 'Eidolon of the Great Revel'), nb = inz(s, 'Null Elemental Blast', 'hand'); cast(s, 'Watcher of the Spheres', 1, ['Plains', 'Island']); s.show('Watcher cast'); stack_(s); costs(s, nb); attempt(s, 'the Blast with its other mode on Eidolon', () => cast(s, nb, 0, ['Strip Mine'], [[/choose (1|one)/i, modesOf(s, /destroy/i), 0], [TG, these(s, ei), 0]]));
    cast(s, nb, 0, ['Strip Mine'], [[/choose (1|one)/i, modesOf(s, /counter/i), 0], [TG, 'Watcher of the Spheres', 0]]); s.show('Blast cast'); lands(s); stack_(s); res(s, "Eidolon's trigger for the Blast resolved"); lives(s); stack_(s); res(s, 'Blast resolved'); zones(s, 'graveyard'); stack_(s); res(s, "Eidolon's trigger for Watcher resolved"); lives(s); stack_(s); cast(s, 'Aurelia, the Law Above', 1, [...n(2, 'Plains'), ...n(3, 'Mountain')]); s.show('Aurelia cast'); stack_(s); res(s, 'Aurelia resolved'); lives(s); zones(s, 'battlefield');
  },
  'R8a-175'() {
    const s = new S('R8a-175', [{ battlefield: ['Portal to Phyrexia'], hand: ['Evolving Wilds'], library: ['Lab Shrine', 'Forest', 'Lab Bear', 'Wood Elves', 'Lab Ox', 'Lab Relic'] }, { battlefield: n(2, 'Swamp'), graveyard: ['Nissa, Resurgent Animist'], hand: ['Lab Kill'] }], T8);
    trimLib(s, 0, 6); const ew = inz(s, 'Evolving Wilds', 'hand'), ni = inz(s, 'Nissa, Resurgent Animist', 'graveyard', 1), fo = s.t.players[0].zones.library[1], green = [/colou?r/i, pick(s, /green|\{G\}|^G$/i), 0]; fromEnd(s, 8, 0, 'upkeep', [tg(s, 0, ni)]); s.show('upkeep'); stack_(s); res(s, 'Portal trigger resolved', [tg(s, 0, ni)]); ch(s, ni); goto_(s, 8, 'main1'); zone(s, 'hand');
    landNow(s, ew); stack_(s); res(s, 'Nissa trigger resolved', [green]); float(s); lib(s, 0, 6); use(s, ew, other, 0, []); s.show('Wilds activated'); res(s, 'Wilds ability resolved', [[/search|find/i, these(s, fo), 0]]); ch(s, fo); stack_(s); stackLib(s, 0, ['Lab Bear', 'Lab Ox', 'Wood Elves', 'Lab Relic']); lib(s, 0, 6); res(s, 'Nissa trigger resolved', [green]); float(s); zone(s, 'hand'); lib(s, 0, 6); who(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, ni)]); res(s, 'Kill resolved'); zones(s, 'graveyard'); float(s);
  },
  'R8a-179'() {
    const s = new S('R8a-179', [{ command: ['Marisi, Breaker of the Coil'], battlefield: ['Aurelia, the Law Above', 'Lab Dragon', 'Lab Ox', 'Lab Bear', 'Lab Elf'], library: ['Lab Relic', 'Forest', 'Lab Relic', 'Plains', 'Lab Relic', 'Mountain'] }, { battlefield: n(4, 'Plains'), hand: ['Settle the Wreckage'] }], T8);
    trimLib(s, 0, 6); const five = ['Aurelia, the Law Above', 'Lab Dragon', 'Lab Ox', 'Lab Bear', 'Lab Elf'].map((x) => bf(s, x)), basics = ['Forest', 'Plains', 'Mountain'].map((x) => inz(s, x, 'library')); att(s, five); stack_(s); cast(s, 'Settle the Wreckage', 1, n(4, 'Plains'), [tg(s, 1, 'p0')]); s.show('Settle cast'); stack_(s); res(s, 'Settle resolved', [[/search|find/i, these(s, ...basics), 0, true]]); zones(s, 'exile'); lands(s); lib(s, 0, 6); cntHands(s); stack_(s);
    res(s, 'top trigger resolved'); lives(s); zone(s, 'hand'); res(s, 'other trigger resolved'); lives(s); zone(s, 'hand'); stack_(s); combat(s); goto_(s, 8, 'main2'); lives(s);
  },
  'R8a-183'() {
    const s = new S('R8a-183', [{ battlefield: ['Jackdaw Savior', 'Cathar Commando', 'Plains', 'Island'], graveyard: ['Lita, Mechanical Engineer'] }, { battlefield: ['Lab Relic'] }, { battlefield: ['Lab Shrine'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const js = bf(s, 'Jackdaw Savior'), cc = bf(s, 'Cathar Commando'), sh = bf(s, 'Lab Shrine', 2), re = bf(s, 'Lab Relic', 1); use(s, cc, other, 0, ['Island'], [tg(s, 0, sh)]); s.show('Commando activated'); zone(s, 'graveyard'); stack_(s); res(s, 'its ability resolved'); zones(s, 'graveyard'); cast(s, 'Lab Kill', 3, n(2, 'Swamp'), [tg(s, 3, js)]); res(s, 'Kill resolved', [tg(s, 0, cc)]); zones(s, 'graveyard'); stack_(s); res(s, 'Savior trigger resolved', [tg(s, 0, cc)]); ch(s, cc);
    use(s, cc, other, 0, ['Plains'], [tg(s, 0, re)]); s.show('Commando activated again'); res(s, 'its ability resolved'); zones(s, 'graveyard'); stack_(s);
  },
  'R8a-187'() {
    const s = new S('R8a-187', [{ battlefield: ['Archaeomancer', 'Plains', 'Island'], hand: ['Charming Prince'], graveyard: ["Galadriel's Dismissal", 'Lab Bear'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const ar = bf(s, 'Archaeomancer'), cp = inz(s, 'Charming Prince', 'hand'), gd = inz(s, "Galadriel's Dismissal", 'graveyard'); counters(s, ar, '+1/+1', 1); ch(s, ar); cast(s, cp, 0, ['Plains', 'Island']); res(s, 'Prince resolved', [[/choose (1|one)/i, modesOf(s, /exile/i), 0], tg(s, 0, ar)]); stack_(s); res(s, 'its trigger resolved'); zone(s, 'exile'); stack_(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, cp)]); res(s, 'Kill resolved'); zones(s, 'graveyard'); zone(s, 'exile');
    next(s, 'end'); s.show('end step'); stack_(s); res(s, 'return trigger resolved', [tg(s, 0, gd)]); ch(s, ar); stack_(s); res(s, 'Archaeomancer trigger resolved', [tg(s, 0, gd)]); zone(s, 'hand'); zone(s, 'graveyard');
  },
  'R8a-191'() {
    const s = new S('R8a-191', [{ command: ['Galadriel, Light of Valinor'], battlefield: [...n(3, 'Forest'), ...n(3, 'Plains')], hand: ['Wood Elves', "Galadriel's Dismissal"], library: ['Lab Relic', 'Forest'] }, { battlefield: ['Lab Ox', ...n(4, 'Swamp')], hand: ['Lab Wrath'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Elf'] }], T8);
    const ga = cmd(s), we = inz(s, 'Wood Elves', 'hand'), gd = inz(s, "Galadriel's Dismissal", 'hand'), fo = inz(s, 'Forest', 'library'); cast(s, we, 0, n(3, 'Forest')); res(s, 'Wood Elves resolved', [ord(/^Galadriel/, /^Wood Elves/), [/Galadriel/i, modesOf(s, /\+1\/\+1/), 0]]); stack_(s); res(s, 'Wood Elves trigger resolved', [[/search|find/i, these(s, fo), 0]]); ch(s, fo); res(s, 'Galadriel trigger resolved'); ch(s, ga); ch(s, we); goto_(s, 9, 'main1');
    cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); stack_(s); costs(s, gd); costs(s, gd, 0, { kicked: 1 }); cast(s, gd, 0, [...n(3, 'Plains'), fo], [tg(s, 0, 'p0')], { kicked: 1 }); s.show('Dismissal cast'); lands(s); stack_(s); res(s, 'Dismissal resolved'); phased(s); zones(s, 'command'); stack_(s); res(s, 'Wrath resolved'); zones(s, 'graveyard'); zones(s, 'battlefield'); phased(s);
    goto_(s, 10, 'main1'); phased(s); goto_(s, 11, 'main1'); phased(s); goto_(s, 12, 'upkeep'); phased(s); zone(s, 'battlefield'); ch(s, ga); ch(s, we); stack_(s); lands(s);
  },
  'R8a-195'() {
    const s = new S('R8a-195', [{ battlefield: n(6, 'Swamp'), hand: ["Sheoldred's Edict", 'Torment of Hailfire'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Enduring Courage'] }, { hand: ['Lab Rite'] }], T8);
    const ec = bf(s, 'Enduring Courage', 2), th = inz(s, 'Torment of Hailfire', 'hand'); cast(s, "Sheoldred's Edict", 0, n(2, 'Swamp'), [[/choose (1|one)/i, modesOf(s, /nontoken creature/i), 0]]); s.show('Edict cast'); res(s, 'Edict resolved'); zones(s, 'graveyard'); stack_(s); res(s, 'Courage trigger resolved'); ch(s, ec); costs(s, th, 0, { x: 2 }); cast(s, th, 0, n(4, 'Swamp'), [], { x: 2 }); s.show('Torment cast'); lands(s); stack_(s);
    res(s, 'Torment resolved', [[/Torment/i, (q) => { const k = (q.options ?? []).findIndex((o) => (s.snap.pending.seat === 2 ? /sacrifice/i : s.snap.pending.seat === 3 ? /discard/i : /lose/i).test(o)); return q.kind === 'may' || q.kind === 'pay' ? s.snap.pending.seat !== 1 : q.options ? Math.max(0, k) : q.among ? q.among.slice(0, 1) : 0; }, undefined, true]]); lives(s); zones(s, 'graveyard'); zones(s, 'hand'); ch(s, ec); stack_(s); if (s.snap.stack.items.length) resAll(s);
  },
  'R8a-199'() {
    const s = new S('R8a-199', [{ command: ['Daredevil, Fearless Fighter'], battlefield: ['Lab Ox', 'Lab Bear', 'Mjölnir, Hammer of Thor', ...n(6, 'Mountain')], hand: ["Chandra's Ignition"] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Dragon'] }], T8);
    const dd = cmd(s), be = bf(s, 'Lab Bear'), mj = bf(s, 'Mjölnir, Hammer of Thor'); abs(s, mj); attempt(s, 'Mjölnir equips Lab Bear', () => { const ok = use(s, mj, kw('equip'), 0, ['Mountain'], [tg(s, 0, be)]); return ok && !s.snap?.pending; }); use(s, mj, kw('equip'), 0, ['Mountain'], [tg(s, 0, dd)]); stack_(s); res(s, 'equip resolved'); ch(s, mj); ch(s, dd); cast(s, "Chandra's Ignition", 0, n(5, 'Mountain'), [tg(s, 0, dd)]); s.show('Ignition cast'); stack_(s); res(s, 'Ignition resolved'); lives(s); zones(s, 'graveyard'); ch(s, dd); stack_(s); people(s);
  },
  'R8a-203'() {
    const s = new S('R8a-203', [{ command: ['Kitt Kanto, Mayhem Diva'], battlefield: [...n(4, 'Plains'), ...n(3, 'Forest')], hand: ['Call the Coppercoats'] }, { battlefield: ['Lab Bear', 'Lab Bear', 'Mountain'], hand: ['Lab Bolt'] }, { battlefield: ['Lab Ox', 'Lab Bear', 'Lab Elf'] }, { battlefield: ['Lab Dragon'] }], T8);
    const cc = inz(s, 'Call the Coppercoats', 'hand'), el = bf(s, 'Lab Elf', 2), three = tg(s, 0, 'p1', 'p2', 'p3'), fl = [/keep which mana/i, pick(s, /^\{W\}\{W\}\{G\}/), 0]; fromEnd(s, 11, 3, 'end'); costs(s, cc); attempt(s, 'the Call with three targets for six lands only', () => cast(s, cc, 0, [...n(4, 'Plains'), ...n(2, 'Forest')], [fl, three])); cast(s, cc, 0, [...n(4, 'Plains'), ...n(3, 'Forest')], [fl, three]); s.show('Call cast'); lands(s); stack_(s); s.note(`runner: mana value on the card: ${s.t.defs[s.t.cards[cc].defId].manaValue}`);
    cast(s, 'Lab Bolt', 1, ['Mountain'], [tg(s, 1, el)]); res(s, 'Bolt resolved'); zones(s, 'graveyard'); res(s, 'Call resolved'); const so = ons(s, 'Human Soldier'); s.note(`runner: ${so.length} Human Soldier tokens under You`); all(s);
  },
  'R8a-207'() {
    const s = new S('R8a-207', [{ battlefield: ['Depala, Pilot Exemplar', 'Lita, Mechanical Engineer', ...n(2, 'Mountain'), 'Plains'], library: ['Swamp', "Smuggler's Copter", 'Lab Relic', 'Magda, Brazen Outlaw', 'Forest'] }, {}], { turn: 6 });
    const de = bf(s, 'Depala, Pilot Exemplar'), li = bf(s, 'Lita, Mechanical Engineer'); s.note('runner: before the play, on turn 6, Lita makes Zeppelin (paid by hand); the Swamp on top of the library is the draw of turn 8'); use(s, li, other, 0, 'self'); resAll(s, 'Zeppelin made'); goto_(s, 8, 'main1'); const ze = on(s, 'Zeppelin'); all(s); lib(s, 0, 4); zone(s, 'hand'); abs(s, ze);
    use(s, ze, says(/crew|becomes/i), 0, [], [[/crew|tap/i, these(s, de), 0]]); s.show('Zeppelin crewed'); ch(s, de); stack_(s); ch(s, ze); res(s, 'Depala trigger resolved', [[/pay \{X\}/i, payWith(s, 3, ['Mountain', 'Mountain', 'Plains']), 0], [/choose X/i, 3, 0], [/look at the top|reveal/i, grab(s, "Smuggler's Copter", 'Magda, Brazen Outlaw'), 0]]); lands(s); zone(s, 'hand'); lib(s, 0, 3); stack_(s); res(s, 'crew resolved'); ch(s, ze); att(s, [ze, li]); blk(s); dmg(s); ch(s, li); next(s, 'end'); stack_(s); s.show('end step'); res(s, 'Lita trigger resolved'); ch(s, ze); ch(s, de);
  },
  'R8a-211'() {
    const s = new S('R8a-211', [{ command: ['Goro-Goro and Satoru'], battlefield: ['Lab Dragon', 'Mountain'], graveyard: ['Flamewake Phoenix'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const dr = bf(s, 'Lab Dragon'), fp = inz(s, 'Flamewake Phoenix', 'graveyard'); next(s, 'beginning_of_combat'); s.show('beginning of combat'); stack_(s); res(s, 'Phoenix trigger resolved', [[/pay/i, payWith(s, 1, ['Mountain']), 0]]); lands(s); ch(s, fp); tryNone(s); att(s, [fp]); blk(s); dmg(s); next(s, 'main2'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, dr)]); res(s, 'Kill resolved'); ch(s, fp); goto_(s, 9, 'upkeep'); ch(s, fp); zones(s, 'graveyard');
  },
  'R8a-215'() {
    const s = new S('R8a-215', [{ command: ['Kolodin, Triumph Caster'], battlefield: ["Smuggler's Copter", ...n(4, 'Mountain')], hand: ['Chandra, Spark Hunter', 'Plains'], library: ['Lab Relic'] }, {}, {}, {}], T8);
    const co = bf(s, "Smuggler's Copter"), cs = inz(s, 'Chandra, Spark Hunter', 'hand'), pl = inz(s, 'Plains', 'hand'); cast(s, cs, 0, n(4, 'Mountain')); res(s, 'Chandra resolved'); ch(s, cs); abs(s, cs); use(s, cs, loy(2), 0, []); s.show('+2 activated'); ch(s, cs); res(s, '+2 resolved', [[/Chandra, Spark Hunter/i, (q) => (q.options ? pick(s, /discard/i)(q) : these(s, pl)(q)), 0, true]]); zone(s, 'hand'); zone(s, 'graveyard'); ch(s, co); attempt(s, "Chandra's 0 ability in the same turn", () => use(s, cs, loy(0), 0, []));
    next(s, 'beginning_of_combat', [tg(s, 0, co)]); stack_(s); res(s, 'Chandra trigger resolved', [tg(s, 0, co)]); ch(s, co); att(s, [co], 2); stack_(s); res(s, 'Copter trigger resolved', [[/draw/i, false, 0]]); cntHands(s); blk(s); dmg(s);
  },
  'R8a-219'() {
    const s = new S('R8a-219', [{ battlefield: ['The Balrog of Moria', 'Orthion, Hero of Lavabrink', ...n(2, 'Mountain')] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }], T8);
    const ba = bf(s, 'The Balrog of Moria'), or = bf(s, 'Orthion, Hero of Lavabrink'), dr = bf(s, 'Lab Dragon', 1), keep = (q) => { const l = q.among ?? []; s.note(`runner: offered: ${l.map((i) => `${s.label(i)}${i === ba ? ' (the card)' : ' (the token)'}`).join(', ')}; the token is kept`); return l.filter((i) => i !== ba).slice(0, 1); }; abs(s, or); use(s, or, says(/"\{1\}\{R\}"/), 0, n(2, 'Mountain'), [tg(s, 0, ba)]); stack_(s); res(s, 'Orthion ability resolved', [[/legend|keep/i, keep, 0]]); many(s, 'The Balrog of Moria'); zone(s, 'graveyard'); stack_(s); const tk = ons(s, 'The Balrog of Moria').find((i) => s.t.cards[i].isToken);
    res(s, 'death trigger resolved', [[/exile/i, true, 0], tg(s, 0, dr)]); zone(s, 'exile'); stack_(s); res(s, 'follow-up trigger resolved', [tg(s, 0, dr)]); zones(s, 'exile'); att(s, [tk]); blk(s); dmg(s); next(s, 'end'); s.show('end step'); stack_(s); res(s, 'end step trigger resolved'); stack_(s); zone(s, 'graveyard'); if (s.snap.stack.items.length) res(s, "the token's death trigger resolved", [[/exile/i, true, 0]]); stack_(s); if (s.snap.stack.items.length) resAll(s); zones(s, 'exile'); zones(s, 'battlefield');
  },
});
