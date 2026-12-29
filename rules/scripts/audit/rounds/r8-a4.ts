// @ts-nocheck
/** Audit round 8, chunk a4: transcripts of the described plays. `npx tsx <this file> R8a-002 …` plays some, without ids all. */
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
  'R8a-004'() {
    const s = new S('R8a-004', [{ command: ['Toph, Hardheaded Teacher'], battlefield: [...n(4, 'Forest'), ...n(4, 'Mountain')], hand: ['Goblin Anarchomancer', 'Sol Ring'], graveyard: ['Lab Bear'] }, {}], T8);
    casts(s, 1); const to = s.t.players[0].zones.command[0], ga = inz(s, 'Goblin Anarchomancer', 'hand'), sr = inz(s, 'Sol Ring', 'hand'), last = perms(s, 'Forest')[3]; costs(s, ga); costs(s, to); cast(s, ga, 0, ['Mountain', 'Forest']); lands(s); res(s, 'Anarchomancer resolved'); costs(s, to); costs(s, sr); cast(s, to, 0, [...n(3, 'Mountain'), ...n(2, 'Forest')], [], {}, 'command'); s.show('Toph cast'); lands(s); stack_(s);
    res(s, 'Toph resolved'); s.show('enter ability'); stack_(s); if (s.snap.stack.items.length) resAll(s, 'enter ability resolved', [[/discard/i, false, 0]]); cntHands(s); attempt(s, 'Sol Ring for nothing', () => cast(s, sr, 0, [])); cast(s, sr, 0, [last], [tg(s, 0, last)]); s.show('Sol Ring cast'); stack_(s); res(s, "Toph's cast ability resolved", [tg(s, 0, last)]); ch(s, last); stack_(s); res(s, 'Sol Ring resolved'); lands(s); ch(s, sr); ch(s, to);
  },
  'R8a-008'() {
    const s = new S('R8a-008', [{ battlefield: n(2, 'Mountain'), hand: ['Lightning Axe', 'Fiery Temper'] }, { battlefield: ['Lab Dragon'] }], T8);
    const la = inz(s, 'Lightning Axe', 'hand'), ft = inz(s, 'Fiery Temper', 'hand'), dr = bf(s, 'Lab Dragon', 1); costs(s, la); attempt(s, 'the Axe with {5} instead of the discard', () => cast(s, la, 0, n(2, 'Mountain'), [[/pay which/i, pick(s, /pay \{5\}/i), 0], tg(s, 0, dr)])); cast(s, la, 0, ['Mountain'], [[/discard|pay \{5\}/i, (q) => (q.options ? pick(s, /discard/i)(q) : these(s, ft)(q)), 0, true], tg(s, 0, dr)]); s.show('Axe cast'); lands(s); zone(s, 'exile'); zone(s, 'graveyard'); stack_(s);
    res(s, 'madness resolved', [[/cast Fiery Temper/i, (q) => (q.kind === 'pay' ? { sources: s.sources(['Mountain'], 0) } : q.kind === 'may' ? true : 0), 0, true], tg(s, 0, 'p1')]); s.show('Temper cast'); lands(s); stack_(s); res(s, 'Temper resolved'); lives(s); ch(s, dr); stack_(s); res(s, 'Axe resolved'); zones(s, 'graveyard'); zones(s, 'exile'); lands(s); lives(s);
  },
  'R8a-012'() {
    const s = new S('R8a-012', [{ battlefield: ['Heliod, the Radiant Dawn', ...n(3, 'Plains'), 'Forest'], hand: ['Bala Ged Recovery'], graveyard: ['Lab Shrine'] }, { battlefield: [...n(4, 'Island'), ...n(2, 'Swamp')], hand: ['Lab Rite', 'Lab Rite'] }], T8);
    s.note('runner: Lab Rite costs {1}{B}: two of the six lands of Opp are Swamps instead of Islands'); const he = bf(s, 'Heliod, the Radiant Dawn'), bg = inz(s, 'Bala Ged Recovery', 'hand'), sh = inz(s, 'Lab Shrine', 'graveyard'); abs(s, he); use(s, he, other, 0, n(3, 'Plains'), [[/life/i, true, 0]]); s.show('transform activated'); lands(s); lives(s); res(s, 'transform resolved'); ch(s, he); stack_(s); zone(s, 'graveyard');
    costs(s, bg); goto_(s, 9, 'main1'); cntHands(s); costs(s, bg); for (const k of [1, 2]) { cast(s, 'Lab Rite', 1, ['Island', 'Swamp']); res(s, `Lab Rite ${k} resolved`); costs(s, bg); } cntHands(s); prio(s, 0); who(s); cast(s, bg, 0, ['Forest'], [tg(s, 0, sh)]); s.show('Recovery cast'); lands(s); s.note(`runner: mana value on the card: ${s.t.defs[s.t.cards[bg].defId].manaValue}`); res(s, 'Recovery resolved'); zone(s, 'hand'); zone(s, 'graveyard');
  },
  'R8a-016'() {
    const s = new S('R8a-016', [{ battlefield: ['Inti, Seneschal of the Sun', ...n(3, 'Mountain')], hand: ['Cathartic Reunion', 'Fiery Temper', 'Lab Ox'], library: ['Mountain', 'Lab Bear', 'Lab Elf', 'Lab Relic', 'Lab Shrine'] }, {}], T8);
    const cr = inz(s, 'Cathartic Reunion', 'hand'), ft = inz(s, 'Fiery Temper', 'hand'), ox = inz(s, 'Lab Ox', 'hand'), mt = s.t.players[0].zones.library[0]; cast(s, cr, 0, n(2, 'Mountain'), [[/discard/i, these(s, ft, ox), 0], ord(/^Inti/, /^Fiery/)]); s.show('Reunion cast'); stack_(s); zone(s, 'exile'); zone(s, 'graveyard');
    res(s, 'madness resolved', [[/cast Fiery Temper/i, (q) => (q.kind === 'pay' ? { sources: s.sources(['Mountain'], 0) } : q.kind === 'may' ? true : 0), 0, true], tg(s, 0, 'p1')]); stack_(s); lands(s); res(s, 'Temper resolved'); lives(s); cntHands(s); stack_(s); res(s, "Inti's ability resolved"); zone(s, 'exile'); stack_(s); res(s, 'Reunion resolved'); zone(s, 'hand'); zone(s, 'graveyard'); offered(s, mt); landNow(s, mt, 'plays the exiled Mountain'); lands(s); stack_(s); attempt(s, 'by hand a Forest comes to the hand and is played as a second land', () => { const f = inz(s, 'Forest', 'library'); s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [f], to: 'hand' }] }, 'a Forest into the hand, by hand'); return landNow(s, f); });
  },
  'R8a-020'() {
    const s = new S('R8a-020', [{ battlefield: ['Lab Elf', 'Lab Ox', ...n(2, 'Forest'), ...n(2, 'Mountain')], hand: ['Michelangelo, Improviser', 'Forest', 'Forest'] }, { battlefield: ['Lab Bear'] }], T8);
    const el = bf(s, 'Lab Elf'), ox = bf(s, 'Lab Ox'), be = bf(s, 'Lab Bear', 1), mi = inz(s, 'Michelangelo, Improviser', 'hand'), [fa, fb] = s.t.players[0].zones.hand.filter((i) => s.name(i) === 'Forest'); att(s, [el, ox]); blk(s, [[be, ox]]); costs(s, mi); cast(s, mi, 0, [...n(2, 'Mountain'), ...n(2, 'Forest')], [[/return/i, these(s, el), 0]], { alt: 'sneak' }); s.show('Michelangelo cast'); lands(s); zone(s, 'hand'); res(s, 'Michelangelo resolved'); ch(s, mi); combat(s); stack_(s);
    dmg(s); zones(s, 'graveyard'); ch(s, ox); stack_(s); res(s, 'Michelangelo trigger resolved', [[/Michelangelo/i, (q) => (q.kind === 'may' ? true : (s.note(`runner: offered: ${(q.among ?? []).map((i) => s.label(i)).join(', ')} (${q.min}-${q.max})`), [el, fa].filter((i) => q.among?.includes(i)).slice(0, q.max ?? 1))), 0, true]]); ch(s, el); ch(s, fa); combat(s); zone(s, 'hand'); next(s, 'main2'); landNow(s, fb, 'plays Forest B'); lands(s); zone(s, 'hand');
  },
  'R8a-024'() {
    const s = new S('R8a-024', [{ battlefield: ['Yedora, Grave Gardener', ...n(4, 'Forest')], hand: ['Ainok Survivalist'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, { battlefield: ['Lab Relic'] }, { battlefield: ['Lab Shrine'] }], T8);
    const as = inz(s, 'Ainok Survivalist', 'hand'), re = bf(s, 'Lab Relic', 2); costs(s, as, 0, { faceDown: 'megamorph' }); cast(s, as, 0, n(3, 'Forest'), [], { faceDown: 'megamorph' }); s.show('Survivalist cast face down'); lands(s); res(s, 'Survivalist resolved'); ch(s, as); seenBy(s, as, 1); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, as)]); res(s, 'Kill resolved'); zone(s, 'graveyard'); seenBy(s, as, 1); stack_(s); res(s, 'Yedora trigger resolved', [[/return|battlefield/i, true, 0]]); ch(s, as); seenBy(s, as, 1); stack_(s); abs(s, as);
    attempt(s, 'the face-down Forest alone taps for mana', () => use(s, as, mana, 0, [])); prio(s, 0); W(s, [tg(s, 0, re)], () => faceUp(s, as, 0, ['Forest', as])); s.show('Survivalist face up'); lands(s); ch(s, as); stack_(s); res(s, 'its trigger resolved', [tg(s, 0, re)]); zones(s, 'graveyard'); ch(s, as); float(s);
  },
  'R8a-028'() {
    const s = new S('R8a-028', [{ battlefield: ['Lab Dragon', 'Lab Dragon', 'Forest'], hand: ['Mosswort Bridge'], library: ["Rishkar's Expertise", 'Lab Relic', 'Lab Shrine', 'Lab Elf', 'Bolt Bend', ...n(4, 'Forest')] }, { battlefield: ['Lab Bear', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const [da] = perms(s, 'Lab Dragon'), re = s.t.players[0].zones.library[0], bb = s.t.players[0].zones.library[4], be = bf(s, 'Lab Bear', 1), b = bridge(s, "Rishkar's Expertise"); goto_(s, 9, 'main1'); lib(s, 0, 6); zone(s, 'exile'); ch(s, b); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, da)]); s.show('Kill cast'); use(s, b, other, 0, ['Forest']); s.show('Bridge activated'); lands(s); stack_(s); res(s, 'Bridge ability resolved', [[/play|cast/i, yes, 0]]); stack_(s); zone(s, 'hand');
    const T_ = [TG, 'Lab Kill', 0], C_ = [/cast/i, these(s, bb), 0, true]; res(s, 'Expertise resolved', [T_, C_]); zone(s, 'hand'); cntHands(s); zone(s, 'graveyard'); lands(s); stack_(s); s.show('Bolt Bend on the stack'); res(s, 'Bolt Bend resolved', [[/target|change/i, these(s, be), 0, true]]); stack_(s); res(s, 'Kill resolved'); zones(s, 'graveyard'); zone(s, 'battlefield'); zone(s, 'hand'); lands(s); ch(s, re);
  },
  'R8a-032'() {
    const s = new S('R8a-032', [{ battlefield: ['Beast Whisperer', 'Elvish Warmaster', 'Llanowar Elves', 'Forest'], hand: ['Elvish Mystic', 'Fyndhorn Elves', 'Vitalize'], library: n(4, 'Forest') }, {}], T8);
    const le = bf(s, 'Llanowar Elves'), em = inz(s, 'Elvish Mystic', 'hand'), fe = inz(s, 'Fyndhorn Elves', 'hand'); use(s, le, mana, 0, []); float(s); cast(s, em, 0); s.show('Mystic cast'); ch(s, le); stack_(s); cntHands(s); res(s, 'Whisperer trigger resolved'); cntHands(s); res(s, 'Mystic resolved'); stack_(s); res(s, 'Warmaster trigger resolved'); all(s); stack_(s);
    cast(s, 'Vitalize', 0, ['Forest']); stack_(s); res(s, 'Vitalize resolved'); cntHands(s); ch(s, le); use(s, le, mana, 0, []); float(s); cast(s, fe, 0); s.show('Fyndhorn cast'); lands(s); stack_(s); res(s, 'Whisperer trigger resolved'); cntHands(s); res(s, 'Fyndhorn resolved'); stack_(s); all(s); cntHands(s); ch(s, em); attempt(s, 'Elvish Mystic taps for mana', () => use(s, em, mana, 0, []));
  },
  'R8a-036'() {
    const s = new S('R8a-036', [{ battlefield: ['Terror of the Peaks', ...n(5, 'Mountain')], hand: ['Karlach, Fury of Avernus'] }, { battlefield: n(3, 'Swamp'), hand: ['Lab Kill'] }, { battlefield: n(3, 'Swamp'), hand: ['Lab Kill'] }, { battlefield: n(3, 'Swamp'), hand: ['Lab Kill'] }], T8);
    s.setup({ type: 'life', seat: 3, delta: -38 }); lives(s); const te = bf(s, 'Terror of the Peaks'), ka = inz(s, 'Karlach, Fury of Avernus', 'hand'); cast(s, ka, 0, n(5, 'Mountain')); res(s, 'Karlach resolved', [tg(s, 0, 'p1')]); s.show('trigger on the stack'); stack_(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, ka)]); lives(s); stack_(s); res(s, 'Kill on Karlach resolved'); zones(s, 'graveyard'); lives(s);
    attempt(s, 'Dani casts Lab Kill on Terror of the Peaks', () => cast(s, 'Lab Kill', 3, n(2, 'Swamp'), [tg(s, 3, te)])); lives(s); zone(s, 'hand', 3); cast(s, 'Lab Kill', 2, n(2, 'Swamp'), [tg(s, 2, te)]); lives(s); stack_(s); res(s, 'Kill on Terror resolved'); zones(s, 'graveyard'); stack_(s); res(s, 'Terror trigger resolved'); lives(s);
  },
  'R8a-040'() {
    const s = new S('R8a-040', [{ battlefield: ['Dragonback Assault', 'Averna, the Chaos Bloom', ...n(5, 'Island')], hand: ['Forceful Denial'], library: ['Forest', 'Goldspan Dragon', 'Island', 'Temur Ascendancy', 'Lab Relic', 'Lab Shrine'] }, { battlefield: n(4, 'Swamp'), hand: ['Lab Wrath'] }], T8);
    goto_(s, 9, 'main1'); const is = s.t.players[0].zones.library[2], fd = inz(s, 'Forceful Denial', 'hand'); lib(s, 0, 6); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); costs(s, fd); cast(s, fd, 0, n(5, 'Island'), [[TG, 'Lab Wrath', 0]]); s.show('Denial cast'); lands(s); stack_(s); res(s, 'cascade resolved', [[/\bland\b/i, these(s, is), 0], [/cast/i, yes, 0]]); stack_(s); ch(s, is); lib(s, 0, 4); s.show('after the cascade');
    res(s, 'top of the stack resolved'); all(s); stack_(s); cntHands(s); res(s, 'next resolved'); all(s); stack_(s); cntHands(s); if (s.snap.stack.items.length) res(s, 'next resolved'); stack_(s); if (s.snap.stack.items.length) resAll(s); all(s); zones(s, 'graveyard'); lib(s, 0, 4); cntHands(s);
  },
  'R8a-044'() {
    const s = new S('R8a-044', [{ battlefield: ['Meren of Clan Nel Toth', 'Llanowar Elves', ...n(5, 'Swamp')], hand: ['Archpriest of Shadows'], graveyard: ['Terror of the Peaks'] }, { battlefield: ['Lab Ox'] }], T8);
    const me = bf(s, 'Meren of Clan Nel Toth'), le = bf(s, 'Llanowar Elves'), ap = inz(s, 'Archpriest of Shadows', 'hand'), te = inz(s, 'Terror of the Peaks', 'graveyard'), ox = bf(s, 'Lab Ox', 1); cast(s, ap, 0, n(5, 'Swamp')); res(s, 'Archpriest resolved', [tg(s, 0, me)]); stack_(s); res(s, 'backup resolved', [tg(s, 0, me)]); ch(s, me); ch(s, ap); abs(s, me); att(s, [me, le]); blk(s, [[ox, le]]);
    dmg(s, [ord(/return/i, /experience/i), tg(s, 0, te)]); zones(s, 'graveyard'); stack_(s); res(s, 'experience ability resolved', [tg(s, 0, te)]); people(s); stack_(s); res(s, 'return ability resolved', [tg(s, 0, te)]); ch(s, te); combat(s); stack_(s); next(s, 'end', [tg(s, 0, le)]); s.show('end step'); stack_(s); res(s, 'Meren end step ability resolved', [tg(s, 0, 'p1')]); ch(s, le); stack_(s); res(s, 'Terror trigger resolved', [tg(s, 0, 'p1')]); lives(s); people(s);
  },
  'R8a-048'() {
    const s = new S('R8a-048', [{ battlefield: ['Kaalia of the Vast', 'Lab Ox', 'Lab Bear'], hand: ['Aurelia, the Law Above'] }, { battlefield: n(3, 'Lab Bear') }], T8);
    const ka = bf(s, 'Kaalia of the Vast'), ox = bf(s, 'Lab Ox'), be = bf(s, 'Lab Bear'), au = inz(s, 'Aurelia, the Law Above', 'hand'), three = perms(s, 'Lab Bear', 1); att(s, [ka, ox, be]); stack_(s); res(s, 'Kaalia trigger resolved', [[/Kaalia/i, these(s, au), 0, true]]); ch(s, au); combat(s); stack_(s); cntHands(s); blk(s); dmg(s); goto_(s, 9, 'main1'); cntHands(s); all(s); att(s, three, 0); stack_(s); if (s.snap.stack.items.length) res(s, 'trigger resolved'); cntHands(s); lives(s); stack_(s);
    tryBlk(s, 'Aurelia blocks a Lab Bear', [[au, three[0]]]); blk(s); dmg(s); cntHands(s);
  },
  'R8a-052'() {
    const s = new S('R8a-052', [{ battlefield: ['Balance of Terror', 'Temple of Plenty', 'Sam Kirk, Xenoanthropologist', ...n(4, 'Plains')], library: ['Forest', 'Lab Relic', 'Lab Shrine', 'Lab Ox'] }, { battlefield: n(3, 'Island'), hand: ['Spectral Sailor'] }, { battlefield: n(3, 'Island'), hand: ['Riptide Turtle'] }], T8);
    const bt = bf(s, 'Balance of Terror'), tp = bf(s, 'Temple of Plenty'), sk = bf(s, 'Sam Kirk, Xenoanthropologist'); counters(s, bt, 'lore', 1 - (s.t.cards[bt].counters.lore ?? 0)); ch(s, bt); fromEnd(s, 8, 0, 'main1', [tg(s, 0, tp)]); ch(s, bt); s.show('main phase'); stack_(s); res(s, 'chapter II resolved', [tg(s, 0, tp)]); zone(s, 'exile'); cast(s, 'Spectral Sailor', 1, ['Island']); stack_(s); res(s, 'Sam Kirk trigger resolved'); all(s); stack_(s); res(s, 'Sailor resolved');
    next(s, 'end'); s.show('end step'); stack_(s); res(s, 'return trigger resolved'); ch(s, tp); stack_(s); res(s, 'scry resolved', [[/scry/i, sendDown, 0]]); lib(s, 0, 4); goto_(s, 11, 'main1', [tg(s, 0, sk)]); ch(s, bt); s.show('main phase'); stack_(s); res(s, 'chapter III resolved', [tg(s, 0, sk)]); ch(s, bt); zone(s, 'exile'); zone(s, 'graveyard'); stack_(s); cast(s, 'Riptide Turtle', 2, n(2, 'Island')); stack_(s); res(s, 'Turtle resolved'); all(s); next(s, 'end'); s.show('end step'); stack_(s); res(s, 'return trigger resolved'); ch(s, sk); all(s); stack_(s);
  },
  'R8a-056'() {
    const s = new S('R8a-056', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Lab Bear', 'Branching Evolution', 'Swamp', 'Forest'], hand: ['Vraska Joins Up'] }, { battlefield: ['Lab Dragon', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const sk = cmd(s), be = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1); cast(s, 'Vraska Joins Up', 0, ['Swamp', 'Forest']); res(s, 'Vraska resolved'); stack_(s); res(s, 'enter ability resolved'); ch(s, sk); ch(s, be); att(s, [sk, be]); blk(s, [[dr, be]]); dmg(s); zones(s, 'graveyard'); stack_(s); cntHands(s); resAll(s, 'triggers resolved'); cntHands(s); ch(s, sk); next(s, 'main2'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, sk)]); res(s, 'Kill resolved', [[/command zone/i, true, 0]]); zone(s, 'command'); zone(s, 'graveyard'); s.note(`counters on it now: ${JSON.stringify(s.t.cards[sk].counters)}`); people(s);
  },
  'R8a-060'() {
    const s = new S('R8a-060', [{ battlefield: ['Tombstone Stairwell', 'Sephiroth, Fabled SOLDIER', ...n(2, 'Swamp')], graveyard: ['Lab Ox', 'Lab Bear'] }, { graveyard: ['Lab Elf', 'Lab Dragon'] }], T8);
    const ts = bf(s, 'Tombstone Stairwell'), se = bf(s, 'Sephiroth, Fabled SOLDIER'), opp = tg(s, 0, 'p1'); fromEnd(s, 8, 0, 'upkeep', [ord(/create/i, /upkeep|age/i)]); s.show('upkeep'); stack_(s); res(s, 'cumulative upkeep resolved', [[/upkeep|pay/i, payWith(s, 0, n(2, 'Swamp')), 0]]); ch(s, ts); lands(s); stack_(s); res(s, 'token ability resolved'); all(s); all(s, 1); goto_(s, 8, 'end'); s.show('end step'); stack_(s); res(s, 'end step ability resolved', [opp]); all(s); all(s, 1); stack_(s); lives(s); emblems(s);
    each(s, 'Sephiroth trigger resolved', [opp], () => { lives(s); ch(s, se); emblems(s); }); stack_(s); lives(s); zones(s, 'graveyard');
  },
  'R8a-064'() {
    const s = new S('R8a-064', [{ battlefield: ['Ancient Copper Dragon', 'Goldspan Dragon', ...n(4, 'Mountain')], hand: ['Spiteful Banditry', 'Emperor of Bones'] }, { battlefield: ['Lab Bear', 'Lab Elf'] }], T8);
    const ac = bf(s, 'Ancient Copper Dragon'), gd = bf(s, 'Goldspan Dragon'), eb = inz(s, 'Emperor of Bones', 'hand'), cnt = () => s.note(`runner: You control ${treas(s).length} Treasure(s)`); costs(s, inz(s, 'Spiteful Banditry', 'hand')); cast(s, 'Spiteful Banditry', 0, n(4, 'Mountain'), [], { x: 2 }); s.show('Banditry cast'); lands(s); res(s, 'Banditry resolved'); stack_(s); res(s, 'enter ability resolved'); ch(s, ac); ch(s, gd); zones(s, 'graveyard'); stack_(s); resAll(s, 'triggers resolved'); cnt();
    att(s, [ac, gd]); stack_(s); res(s, 'Goldspan trigger resolved'); cnt(); blk(s); dmg(s, [[/d20|roll/i, die(7), 0]]); stack_(s); res(s, 'Copper Dragon trigger resolved', [[/d20|roll/i, die(7), 0]]); cnt(); next(s, 'main2'); const tr = treas(s)[0]; abs(s, tr); use(s, tr, (a) => mana(a) && /amount":2|\}\{|count":2/.test(JSON.stringify(a.effects)), 0, 'self', [[/color/i, pick(s, /black|\{?B\}?/), 0]], { color: 'B' }); float(s); cnt(); cast(s, eb, 0); s.show('Emperor cast'); float(s); cnt(); res(s, 'Emperor resolved'); ch(s, eb);
  },
  'R8a-068'() {
    const s = new S('R8a-068', [{ battlefield: ['Watcher of the Spheres', ...n(4, 'Island')], hand: ['Glen Elendra Guardian'] }, { battlefield: n(4, 'Swamp'), hand: ['Lab Wrath'] }], T8);
    const wa = bf(s, 'Watcher of the Spheres'), gg = inz(s, 'Glen Elendra Guardian', 'hand'); goto_(s, 9, 'main1'); cast(s, 'Lab Wrath', 1, n(4, 'Swamp')); costs(s, gg); cast(s, gg, 0, n(2, 'Island')); s.show('Guardian cast'); lands(s); res(s, 'Guardian resolved'); ch(s, gg); stack_(s); res(s, "Watcher's trigger resolved"); ch(s, wa); ch(s, gg); cntHands(s); use(s, gg, other, 0, n(2, 'Island'), [[TG, 'Lab Wrath', 0]]); s.show('Guardian ability activated'); lands(s); ch(s, gg); stack_(s); res(s, 'Guardian ability resolved'); cntHands(s); stack_(s); if (s.snap.stack.items.length) resAll(s); people2(s); zones(s, 'graveyard'); ch(s, wa); ch(s, gg);
  },
  'R8a-072'() {
    const s = new S('R8a-072', [{ battlefield: ['The Earth Crystal', 'Lab Bear', ...n(7, 'Forest')], hand: ['Mossborn Hydra', 'Forest'] }, {}], T8);
    const ec = bf(s, 'The Earth Crystal'), be = bf(s, 'Lab Bear'), mh = inz(s, 'Mossborn Hydra', 'hand'), fo = inz(s, 'Forest', 'hand'); costs(s, mh); cast(s, mh, 0, n(2, 'Forest')); lands(s); res(s, 'Hydra resolved'); ch(s, mh); landNow(s, fo); stack_(s); res(s, 'landfall resolved'); ch(s, mh); use(s, ec, other, 0, n(6, 'Forest'), [tg(s, 0, mh, be), [/divide|distribut|how many|counter/i, divideBy(s, () => 1), 0, true]]); s.show('Crystal activated'); stack_(s); lands(s); ch(s, ec); res(s, 'Crystal ability resolved', [[/divide|distribut/i, divideBy(s, () => 1), 0]]); ch(s, mh); ch(s, be);
  },
  'R8a-076'() {
    const s = new S('R8a-076', [{ battlefield: ['Asceticism', 'Goreclaw, Terror of Qal Sisma', 'Lab Ox', ...n(2, 'Forest')] }, { battlefield: ['Lab Dragon', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const as = bf(s, 'Asceticism'), go = bf(s, 'Goreclaw, Terror of Qal Sisma'), ox = bf(s, 'Lab Ox'), dr = bf(s, 'Lab Dragon', 1); att(s, [go, ox]); stack_(s); res(s, 'Goreclaw trigger resolved'); ch(s, go); ch(s, ox); attempt(s, 'Opp casts Lab Kill on Goreclaw', () => cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, go)])); blk(s, [[dr, go]]); use(s, as, other, 0, n(2, 'Forest'), [tg(s, 0, go)]); s.show('Asceticism activated'); lands(s); res(s, 'Asceticism ability resolved'); ch(s, go); combat(s);
    dmg(s, [[/assign|damage|trample/i, divideBy(s, (l) => (/Dragon/.test(l) ? 5 : 0)), 0, true]]); zones(s, 'graveyard'); ch(s, go); ch(s, ox); combat(s);
  },
  'R8a-080'() {
    const s = new S('R8a-080', [{ battlefield: ['Bramblewood Paragon', 'Leyline of Abundance', 'Llanowar Elves', ...n(9, 'Forest')], hand: ['Elvish Warmaster', 'Elvish Mystic'] }, {}, {}, {}], T8);
    const le = bf(s, 'Llanowar Elves'), ew = inz(s, 'Elvish Warmaster', 'hand'), em = inz(s, 'Elvish Mystic', 'hand'); use(s, le, mana, 0, []); stack_(s); float(s); cast(s, ew, 0); s.show('Warmaster cast'); float(s); lands(s); res(s, 'Warmaster resolved'); ch(s, ew); cast(s, em, 0, ['Forest']); res(s, 'Mystic resolved'); ch(s, em); stack_(s); res(s, 'Warmaster trigger resolved'); all(s); use(s, bf(s, 'Leyline of Abundance'), other, 0, n(8, 'Forest')); s.show('Leyline activated'); lands(s); res(s, 'Leyline ability resolved'); all(s);
  },
  'R8a-084'() {
    const s = new S('R8a-084', [{ battlefield: ["Valgavoth's Lair", 'Temple of Plenty', ...n(2, 'Island')], hand: ["Estrid's Invocation", 'Forest'] }, {}], T8);
    const vl = bf(s, "Valgavoth's Lair"), ei = inz(s, "Estrid's Invocation", 'hand'), fo = inz(s, 'Forest', 'hand'); s.setup({ type: 'choose', seat: 0, iid: vl, key: 'color', value: 'green' }); ch(s, vl); const as_ = (c) => [[/color/i, pick(s, c), 0], [/copy/i, (q) => { if (q.among) s.note(`runner: offered: ${q.among.map((i) => s.label(i)).join(', ')} (${q.min}-${q.max})`); return q.kind === 'may' ? true : [vl]; }, 0, true]]; cast(s, ei, 0, [...n(2, 'Island'), "Valgavoth's Lair"], [[/color/i, pick(s, /green/i), 0]]); s.show('Invocation cast'); lands(s); res(s, 'Invocation resolved', as_(/white/i)); ch(s, ei); abs(s, ei); lands(s);
    landNow(s, fo); lands(s); goto_(s, 10, 'upkeep'); s.show('your next upkeep'); lands(s); stack_(s); res(s, 'upkeep trigger resolved', [[/exile/i, true, 0], ...as_(/blue/i)]); ch(s, ei); abs(s, ei); lands(s); ch(s, vl); stack_(s);
  },
  'R8a-088'() {
    const s = new S('R8a-088', [{ battlefield: ['Bloodletter of Aclazotz', 'Lord of the Void'], hand: ['Bojuka Bog'] }, { graveyard: ['Lab Dragon'], library: ['Lab Rite', 'Lab Ox', 'Forest', 'Lab Elf', 'Lab Relic', 'Lab Bolt', 'Forest'] }], T8);
    const bl = bf(s, 'Bloodletter of Aclazotz'), lv = bf(s, 'Lord of the Void'), ox = inz(s, 'Lab Ox', 'library', 1), bb = inz(s, 'Bojuka Bog', 'hand'); W(s, [tg(s, 0, 'p1')], () => landNow(s, bb)); ch(s, bb); stack_(s); res(s, 'Bog ability resolved', [tg(s, 0, 'p1')]); zones(s, 'graveyard'); zones(s, 'exile'); att(s, [bl, lv]); blk(s); dmg(s); stack_(s); res(s, 'Lord trigger resolved', [[/Lord of the Void/i, these(s, ox), 0]]); zones(s, 'exile'); ch(s, ox); combat(s); all(s);
  },
  'R8a-092'() {
    const s = new S('R8a-092', [{ battlefield: ['Dauthi Voidwalker', 'Lab Elf', 'Island', ...n(2, 'Swamp'), ...n(2, 'Mountain')], hand: ["Sakashima's Student", 'Bloodsoaked Insight'] }, { library: ['Llanowar Elves', 'Forest', 'Lab Dragon'] }], T8);
    const dv = bf(s, 'Dauthi Voidwalker'), el = bf(s, 'Lab Elf'), ss = inz(s, "Sakashima's Student", 'hand'), bi = inz(s, 'Bloodsoaked Insight', 'hand'), [le, fo, dr] = s.t.players[1].zones.library; att(s, [dv, el]); blk(s); use(s, ss, says(/ninjutsu|unblocked/i), 0, ['Island', 'Swamp'], [[/return|unblocked/i, these(s, el), 0]]); s.show('ninjutsu activated'); lands(s); zone(s, 'hand'); stack_(s); res(s, 'ninjutsu resolved', [[/copy/i, (q) => (q.kind === 'may' ? true : these(s, dv)(q)), 0, true]]); ch(s, ss); combat(s); dmg(s);
    next(s, 'main2'); costs(s, bi); cast(s, bi, 0, ['Swamp', 'Mountain'], [[/face/i, pick(s, /Insight/), 0], tg(s, 0, 'p1')]); s.show('Insight cast'); lands(s); stack_(s); res(s, 'Insight resolved'); zones(s, 'exile'); zones(s, 'graveyard'); for (const i of [le, fo, dr]) { s.note(`counters on ${s.name(i)}: ${JSON.stringify(s.t.cards[i].counters)}`); offered(s, i); } landNow(s, fo, 'plays the exiled Forest'); lands(s); costs(s, le); cast(s, le, 0, ['Mountain'], [], {}, 'exile'); s.show('Llanowar Elves cast'); lands(s); res(s, 'Llanowar Elves resolved'); ch(s, le); zones(s, 'exile'); offered(s, dr);
    tapd(s, dv, false); s.note('runner: for the last try the Voidwalker is put untapped'); attempt(s, 'a Voidwalker offers one of the exiled cards', () => use(s, dv, other, 0, 'self'));
  },
  'R8a-096'() {
    const s = new S('R8a-096', [{ command: ['Arcades, the Strategist'], battlefield: ['Lab Ox', ...n(3, 'Island'), 'Plains'], hand: ['Plagon, Lord of the Beach'] }, { battlefield: ['Mountain', 'Plains'], hand: ['Lab Bolt', 'Swords to Plowshares'] }], T8);
    const ar = cmd(s), ox = bf(s, 'Lab Ox'), pl = inz(s, 'Plagon, Lord of the Beach', 'hand'); cast(s, pl, 0, n(3, 'Island')); res(s, 'Plagon resolved'); stack_(s); cast(s, 'Lab Bolt', 1, ['Mountain'], [tg(s, 1, ox)]); stack_(s); res(s, 'Bolt resolved'); ch(s, ox); cntHands(s); res(s, 'Plagon trigger resolved'); cntHands(s); use(s, pl, other, 0, ['Plains'], [tg(s, 0, ar)]); s.show('Plagon ability activated'); lands(s); res(s, 'Plagon ability resolved'); ch(s, ar); att(s, [ar]); ch(s, ar); blk(s); dmg(s); people(s); next(s, 'main2'); ch(s, ar);
    cast(s, 'Swords to Plowshares', 1, ['Plains'], [tg(s, 1, ar)]); res(s, 'Swords resolved', [[/command zone/i, true, 0]]); lives(s); zone(s, 'command'); zone(s, 'exile');
  },
  'R8a-100'() {
    const s = new S('R8a-100', [{ battlefield: ['Emperor of Bones', 'Enduring Courage', ...n(2, 'Swamp')] }, { graveyard: ['Lab Dragon'] }], T8);
    const eb = bf(s, 'Emperor of Bones'), ec = bf(s, 'Enduring Courage'), dr = inz(s, 'Lab Dragon', 'graveyard', 1); next(s, 'beginning_of_combat', [tg(s, 0, dr)]); s.show('beginning of combat'); stack_(s); res(s, 'exile ability resolved', [tg(s, 0, dr)]); zones(s, 'exile'); who(s); use(s, eb, other, 0, n(2, 'Swamp')); s.show('adapt activated'); lands(s); res(s, 'adapt resolved'); ch(s, eb); stack_(s); res(s, 'Emperor trigger resolved', [[/creature card|exiled/i, these(s, dr), 0]]); ch(s, dr); stack_(s); res(s, 'Courage trigger resolved'); ch(s, dr); who(s);
    att(s, [dr, eb, ec]); blk(s); dmg(s); next(s, 'end'); s.show('end step'); stack_(s); res(s, 'delayed ability resolved'); zones(s, 'exile'); zones(s, 'graveyard'); all(s); stack_(s);
  },
  'R8a-104'() {
    const s = new S('R8a-104', [{ battlefield: ['Herd Heirloom', ...n(4, 'Forest')], hand: ['Evercoat Ursine'], library: ["Garruk's Uprising", 'Forest', 'Forest', 'Lab Dragon', 'Forest', 'Forest'] }, { battlefield: ['Lab Elf'] }], T8);
    const hh = bf(s, 'Herd Heirloom'), eu = inz(s, 'Evercoat Ursine', 'hand'), [gu, , , dr] = s.t.players[0].zones.library, el = bf(s, 'Lab Elf', 1); cast(s, eu, 0, ['Herd Heirloom', ...n(4, 'Forest')], [[/color/i, pick(s, /green/i), 0]]); s.show('Ursine cast'); lands(s); ch(s, hh); res(s, 'Ursine resolved'); stack_(s); const hide = [/hideaway/i, (q) => { s.note(`runner: offered: ${(q.among ?? []).map((i) => s.label(i)).join(', ')}`); return [gu, dr].filter((i) => q.among?.includes(i)).slice(0, 1); }, 0, true]; res(s, 'first hideaway resolved', [hide]); zone(s, 'exile'); stack_(s); res(s, 'second hideaway resolved', [hide]); zone(s, 'exile'); lib(s, 0, 4); seenBy(s, gu, 1);
    goto_(s, 10, 'main1'); zone(s, 'hand'); abs(s, hh); use(s, hh, other, 0, 'self', [tg(s, 0, eu)]); s.show('Heirloom activated'); ch(s, hh); res(s, 'Heirloom ability resolved'); ch(s, eu); att(s, [eu]); blk(s, [[el, eu]]); dmg(s, [ord(/draw/i, /play/i), [/assign|damage|trample/i, divideBy(s, (l) => (/Elf/.test(l) ? 1 : 5)), 0, true]]); zones(s, 'graveyard'); stack_(s); cntHands(s); const pl = [/which of the cards|play|cast/i, (q) => (q.kind === 'may' ? true : (s.note(`runner: offered: ${(q.among ?? []).map((i) => s.name(i)).join(', ')} (${q.min}-${q.max})`), q.among ? [gu] : 0)), 0, true]; res(s, "Ursine's own ability resolved", [pl]); stack_(s); who(s); each(s, 'resolved', [pl], () => { cntHands(s); stack_(s); }); zone(s, 'exile'); ch(s, gu); seenBy(s, dr, 1); lives(s);
  },
  'R8a-108'() {
    const s = new S('R8a-108', [{ command: ['Aerid Konstrari'], battlefield: ['Stridehangar Automaton', ...n(5, 'Forest'), ...n(4, 'Mountain')] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const sa = bf(s, 'Stridehangar Automaton'), ak = s.t.players[0].zones.command[0]; costs(s, ak); cast(s, ak, 0, [...n(2, 'Mountain'), ...n(2, 'Forest')], [], {}, 'command'); res(s, 'Aerid resolved'); stack_(s); res(s, 'enter ability resolved'); all(s); stack_(s); use(s, ak, other, 0, [...n(3, 'Forest'), ...n(2, 'Mountain'), 'Heartwood'], [[/color|mana/i, 0, 0]]); s.show('the ability activated'); lands(s); res(s, 'the ability resolved'); all(s); ch(s, ak); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, sa)]); res(s, 'Kill resolved'); zones(s, 'graveyard'); all(s); ch(s, ak);
  },
  'R8a-112'() {
    const s = new S('R8a-112', [{ battlefield: ['Nissa, Resurgent Animist', 'Forest', 'Swamp'], hand: ['Hearthhull, the Worldseed'], library: ['Mountain', 'Swamp', 'Lab Bear', 'Llanowar Elves'] }, {}], T8);
    const ni = bf(s, 'Nissa, Resurgent Animist'), hh = enter(s, 'Hearthhull, the Worldseed', 0, { charge: 5 }), [mo, sw] = s.t.players[0].zones.library, fo = bf(s, 'Forest'), green = [/color/i, pick(s, /green/i), 0]; ch(s, hh); use(s, hh, kw('station'), 0, [], [[/station|tap/i, these(s, ni), 0]]); s.show('station activated'); ch(s, ni); res(s, 'station resolved'); ch(s, hh); abs(s, hh); use(s, hh, (a) => !mana(a) && a.kind === 'activated' && /sacrifice/i.test(JSON.stringify(a.costs)), 0, [fo], [[/sacrifice/i, these(s, fo), 0]]); s.show('ability activated'); lands(s); ch(s, hh); stack_(s); zone(s, 'graveyard');
    res(s, 'sacrifice trigger resolved'); lives(s); cntHands(s); stack_(s); res(s, 'draw ability resolved'); zone(s, 'hand'); landNow(s, mo); stack_(s); res(s, 'Nissa trigger resolved', [green]); float(s); lib(s, 0, 3); landNow(s, sw); stack_(s); res(s, 'Nissa trigger resolved', [green]); float(s); zone(s, 'hand'); lib(s, 0, 14); lands(s);
    attempt(s, 'by hand a Forest comes to the hand and is played as a third land', () => { const f = inz(s, 'Forest', 'library'); s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [f], to: 'hand' }] }, 'a Forest into the hand, by hand'); return landNow(s, f); });
  },
  'R8a-116'() {
    const s = new S('R8a-116', [{ command: ['Raph & Mikey, Troublemakers'], battlefield: n(3, 'Forest'), hand: ["Garruk's Uprising"], library: ['Lab Relic', 'Forest', 'Goreclaw, Terror of Qal Sisma', 'Mountain', 'Lab Shrine'] }, { battlefield: ['Lab Bear'] }], T8);
    const rm = cmd(s), be = bf(s, 'Lab Bear', 1), go = s.t.players[0].zones.library[2]; cast(s, "Garruk's Uprising", 0, n(3, 'Forest')); res(s, 'Uprising resolved'); stack_(s); res(s, 'enter ability resolved'); zone(s, 'hand'); att(s, [rm]); stack_(s); res(s, 'reveal ability resolved'); ch(s, go); combat(s); stack_(s); lib(s, 0, 20); res(s, 'draw trigger resolved'); zone(s, 'hand'); stack_(s); ch(s, go); blk(s, [[be, go]]);
    dmg(s, [[/assign|damage|trample/i, divideBy(s, () => 2), 0, true]]); zones(s, 'graveyard'); ch(s, go); people(s); cntHands(s);
  },
  'R8a-120'() {
    const s = new S('R8a-120', [{ battlefield: ['Olivia, Opulent Outlaw', 'Lab Ox', ...n(5, 'Mountain')], hand: ['Great Train Heist'] }, {}], T8);
    const ol = bf(s, 'Olivia, Opulent Outlaw'), ox = bf(s, 'Lab Ox'), h = inz(s, 'Great Train Heist', 'hand'), cnt = () => s.note(`runner: You control ${treas(s).length} Treasure(s): ${treas(s).map((i) => (s.t.cards[i].tapped ? 'tapped' : 'untapped')).join(', ')}`); att(s, [ol, ox]); blk(s); costs(s, h); attempt(s, 'the Heist with both modes for four lands only', () => { prio(s, 0); return s.put(h, 0, {}, { pay: n(4, 'Mountain'), modes: [0, 2] }); }); W(s, [tg(s, 0, 'p1')], () => { prio(s, 0); s.put(h, 0, {}, { pay: n(5, 'Mountain'), modes: [0, 2] }); }); s.show('Heist cast'); lands(s); stack_(s); res(s, 'Heist resolved', [tg(s, 0, 'p1')]); ch(s, ol); ch(s, ox); combat(s);
    dmg(s); stack_(s); each(s, 'trigger resolved', [], cnt); lives(s); cnt(); next(s, 'end_of_combat'); who(s); attempt(s, "Olivia's {3} ability in the end of combat step", () => use(s, ol, says(/sacrifice/i), 0, [])); nextCombat(s); att2(s, [ol, ox]); blk(s); dmg(s); stack_(s); each(s, 'trigger resolved', [], cnt); lives(s); cnt(); who(s);
  },
  'R8a-124'() {
    const s = new S('R8a-124', [{ command: ['Toph, Greatest Earthbender'], battlefield: ['Kodama of the West Tree', 'Nissa, Vital Force', ...n(2, 'Mountain'), ...n(2, 'Forest')] }, { battlefield: ['Lab Ox'] }], T8);
    const ni = bf(s, 'Nissa, Vital Force'), to = s.t.players[0].zones.command[0], [fa] = perms(s, 'Forest'), ox = bf(s, 'Lab Ox', 1); counters(s, ni, 'loyalty', 5 - (s.t.cards[ni].counters.loyalty ?? 0)); costs(s, to); cast(s, to, 0, [...n(2, 'Mountain'), ...n(2, 'Forest')], [], {}, 'command'); lands(s); res(s, 'Toph resolved', [tg(s, 0, fa)]); stack_(s); res(s, 'enter ability resolved', [tg(s, 0, fa)]); ch(s, fa); use(s, ni, loy(1), 0, [], [tg(s, 0, fa)]); s.show('Nissa +1 activated'); ch(s, ni); res(s, 'Nissa +1 resolved'); ch(s, fa); att(s, [fa]); blk(s, [[ox, fa]]);
    const fetch_ = [/search|library|forest/i, (q) => { if (q.kind === 'may') return true; if (q.options) return pick(s, /^Only the library/i)(q); s.note(`runner: offered: ${(q.among ?? []).map((i) => s.name(i)).join(', ')} (${q.min}-${q.max})`); return (q.among ?? []).filter((i) => s.name(i) === 'Forest').slice(0, 1); }, 0, true]; dmg(s, [[/assign|damage|trample/i, divideBy(s, (l) => (/Ox/.test(l) ? 3 : 6)), 0, true]]); zones(s, 'graveyard'); stack_(s); res(s, 'Kodama trigger resolved', [fetch_]); lands(s); who(s); dmg(s, [[/assign|damage|trample/i, divideBy(s, () => 9), 0, true]]); stack_(s); res(s, 'Kodama trigger resolved', [fetch_]); lands(s); lives(s);
  },
  'R8a-128'() {
    const s = new S('R8a-128', [{ command: ['Tannuk, Steadfast Second'], battlefield: ['Passionate Archaeologist', ...n(7, 'Mountain')], hand: ['Drakuseth, Maw of Flames'] }, { battlefield: ['Lab Ox', 'Lab Bear'] }], T8);
    const ta = cmd(s), dk = inz(s, 'Drakuseth, Maw of Flames', 'hand'), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 1), opp = tg(s, 0, 'p1'); s.setup({ type: 'tap', seat: 1, iids: [ox, be], tapped: true }); costs(s, dk); cast(s, dk, 0, n(3, 'Mountain'), [opp], { alt: 'warp' }); s.show('Drakuseth cast'); lands(s); stack_(s); res(s, 'Drakuseth resolved'); ch(s, dk); const aim = [/up to two|3 damage/i, (q) => { s.note(`runner: offered: ${(q.among ?? []).map((i) => s.label(i)).join(', ')} (${q.min}-${q.max})`); return [ox, be].filter((i) => q.among?.includes(i)); }, 0, true], four = [/4 damage|any target/i, (q) => (q.among?.includes('p1') ? ['p1'] : []), 0];
    att(s, [dk], 1, [[TG, (q) => { const got = q.max > 1 ? ['p1', ox, be].slice(-q.max) : ['p1']; s.note(`runner: offered: ${(q.among ?? []).map((i) => s.label(i)).join(', ')} (${q.min}-${q.max})`); return got.filter((i) => q.among?.includes(i)); }, 0, true]]); stack_(s); res(s, 'Drakuseth trigger resolved'); lives(s); zones(s, 'graveyard'); blk(s); dmg(s); next(s, 'end'); s.show('end step'); stack_(s); res(s, 'warp exile resolved'); zone(s, 'exile'); attempt(s, 'Drakuseth cast from exile this same turn', () => cast(s, dk, 0, [], [], {}, 'exile'));
    goto_(s, 10, 'main1'); lands(s); costs(s, dk); costs(s, dk, 0, { alt: 'warp' }); attempt(s, 'Drakuseth from exile for the warp cost', () => cast(s, dk, 0, n(3, 'Mountain'), [opp], { alt: 'warp' }, 'exile')); cast(s, dk, 0, n(7, 'Mountain'), [opp], {}, 'exile'); s.show('Drakuseth cast'); lands(s); stack_(s); res(s, "Tannuk's trigger resolved", [opp]); lives(s); people(s); stack_(s); res(s, 'Drakuseth resolved'); ch(s, dk); att(s, [dk], 1, [[TG, (q) => { s.note(`runner: offered: ${(q.among ?? []).map((i) => s.label(i)).join(', ')} (${q.min}-${q.max})`); return q.among?.includes('p1') && q.min ? ['p1'] : []; }, 0, true]]); stack_(s); res(s, 'Drakuseth trigger resolved'); lives(s); blk(s); dmg(s); people(s);
  },
  'R8a-132'() {
    const s = new S('R8a-132', [{ battlefield: ['Toski, Bearer of Secrets', 'Skyhunter Skirmisher', 'Lab Bear'] }, {}, { battlefield: ['Lab Ox'] }, {}], T8);
    const to = bf(s, 'Toski, Bearer of Secrets'), sk = bf(s, 'Skyhunter Skirmisher'), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox', 2); next(s, 'beginning_of_combat'); tryAtt(s, 'an attack without Toski', [[sk, 1], [be, 3]]); att2(s, [[sk, 1], [to, 2], [be, 3]]); stack_(s); blk(s, [[ox, to]]); dmg(s); stack_(s); cntHands(s); if (s.snap.stack.items.length) res(s, 'Toski trigger resolved'); cntHands(s); who(s); dmg(s); stack_(s); each(s, 'Toski trigger resolved', [], () => cntHands(s)); ch(s, to); ch(s, ox); lives(s); cntHands(s);
  },
  'R8a-136'() {
    const s = new S('R8a-136', [{ battlefield: ['Scythecat Cub', ...n(2, 'Forest')], hand: ['Fabled Passage', 'Crop Rotation'], library: ['Lab Relic', 'Mountain', 'Forest'] }, { battlefield: ['Lab Elf'] }], T8);
    const cub = bf(s, 'Scythecat Cub'), fp = inz(s, 'Fabled Passage', 'hand'), cr = inz(s, 'Crop Rotation', 'hand'), el = bf(s, 'Lab Elf', 1), hit = tg(s, 0, cub), find_ = (x) => [/search|library/i, (q) => { if (q.kind === 'may') return true; if (q.options) return pick(s, /^Only the library/i)(q); s.note(`runner: offered: ${(q.among ?? []).map((i) => s.name(i)).join(', ')} (${q.min}-${q.max})`); return (q.among ?? []).filter((i) => s.name(i) === x).slice(0, 1); }, 0, true]; const had = perms(s, 'Forest');
    W(s, [hit], () => landNow(s, fp)); stack_(s); res(s, 'first landfall resolved', [hit]); ch(s, cub); use(s, fp, other, 0, 'self'); s.show('Passage activated'); res(s, 'Passage ability resolved', [find_('Forest'), hit]); lands(s); stack_(s); res(s, 'second landfall resolved', [hit]); ch(s, cub); const nf = perms(s, 'Forest').find((i) => !had.includes(i)); cast(s, cr, 0, [had[0]], [[/sacrifice/i, these(s, nf), 0]]); s.show('Crop Rotation cast'); lands(s); zone(s, 'graveyard'); res(s, 'Crop Rotation resolved', [find_('Mountain'), hit]); lands(s); stack_(s); res(s, 'third landfall resolved', [hit]); ch(s, cub);
    att(s, [cub]); blk(s, [[el, cub]]); dmg(s, [[/assign|damage|trample/i, divideBy(s, (l) => (/Elf/.test(l) ? 1 : 4)), 0, true]]); zones(s, 'graveyard');
  },
  'R8a-140'() {
    const s = new S('R8a-140', [{ command: ['Captain Howler, Sea Scourge'], battlefield: ['Lab Ox', 'Lab Bear', 'Connecting the Dots', ...n(2, 'Mountain')], hand: ['Lab Relic', 'Lab Shrine'], library: ['Lab Bolt', 'Island', 'Lab Elf', 'Lab Dragon', 'Lab Rite'] }, {}, {}, {}], T8);
    const ho = cmd(s), ox = bf(s, 'Lab Ox'), be = bf(s, 'Lab Bear'), cd = bf(s, 'Connecting the Dots'), three = s.t.players[0].zones.library.slice(0, 3); att(s, [[ho, 3], [ox, 2], [be, 1]]); stack_(s); each(s, 'Dots trigger resolved'); zone(s, 'exile'); three.forEach((i) => seenBy(s, i, 0)); lib(s, 0, 3); blk(s); use(s, cd, other, 0, n(2, 'Mountain'), [tg(s, 0, ho)]); s.show('Dots activated'); lands(s); zone(s, 'hand'); zone(s, 'graveyard'); stack_(s); res(s, 'Howler trigger resolved', [tg(s, 0, ho)]); ch(s, ho); stack_(s); res(s, 'Dots ability resolved'); zone(s, 'hand'); zone(s, 'exile'); zone(s, 'graveyard'); dmg(s); stack_(s); if (s.snap.stack.items.length) res(s, "Howler's draw resolved"); zone(s, 'hand'); people(s);
  },
  'R8a-144'() {
    const s = new S('R8a-144', [{ command: ['Errant and Giada'], battlefield: ['Plains', ...n(2, 'Island')], library: ['Aang, Swift Savior', 'Island', 'Lab Relic'] }, { battlefield: ['Lab Dragon', 'Lab Ox', ...n(2, 'Mountain')] }, {}, {}], T8);
    const eg = cmd(s), aa = s.t.players[0].zones.library[0], isl = s.t.players[0].zones.library[1], dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); goto_(s, 9, 'main1'); topSeen(s, 0); att(s, [[dr, 0], [ox, 2]]); offered(s, aa); costs(s, aa); cast(s, aa, 0, ['Plains', ...n(2, 'Island')], [[/face/i, pick(s, /Swift Savior/), 0]], {}, 'library'); s.show('Aang cast'); lands(s); stack_(s); topSeen(s, 0); lib(s, 0, 2); attempt(s, 'the Island on top of the library is played', () => landNow(s, isl)); res(s, 'Aang resolved', [tg(s, 0, dr)]); ch(s, aa); stack_(s); res(s, 'enter ability resolved', [tg(s, 0, dr)]); zones(s, 'exile'); combat(s); blk(s); dmg(s);
    next(s, 'main2'); offered(s, dr, 0); offered(s, dr, 1); costs(s, dr, 1); attempt(s, 'You cast the Dragon from exile', () => cast(s, dr, 0, [], [], {}, 'exile')); cast(s, dr, 1, n(2, 'Mountain'), [], {}, 'exile'); s.show('Dragon cast'); lands(s, 1); stack_(s); res(s, 'Dragon resolved'); ch(s, dr); combat(s); lives(s);
  },
  'R8a-148'() {
    const s = new S('R8a-148', [{ battlefield: ['Dwynen, Gilt-Leaf Daen', 'Poison-Tip Archer', 'Lab Elf'] }, { battlefield: ['Lab Dragon', 'Lab Ox'] }], T8);
    const dw = bf(s, 'Dwynen, Gilt-Leaf Daen'), pa = bf(s, 'Poison-Tip Archer'), el = bf(s, 'Lab Elf'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); [dw, pa, el].forEach((i) => ch(s, i)); att(s, [dw, pa, el]); stack_(s); res(s, 'Dwynen trigger resolved'); lives(s); blk(s, [[dr, pa], [ox, el]]); dmg(s); zones(s, 'graveyard'); stack_(s); ch(s, ox); ch(s, dw); each(s, 'Archer trigger resolved', [], () => lives(s)); lives(s);
  },
  'R8a-152'() {
    const s = new S('R8a-152', [{ battlefield: ['Lab Bear', ...n(7, 'Forest')], hand: ["Hunter's Talent", 'Biosynthic Burst', "Tyvar's Stand"] }, { battlefield: ['Lab Dragon', ...n(2, 'Plains')], hand: ['Lab Exile'] }], T8);
    const be = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1), ht = inz(s, "Hunter's Talent", 'hand'); tapd(s, be); const two = [TG, (q) => { s.note(`runner: offered: ${(q.among ?? []).map((i) => s.label(i)).join(', ')} (${q.min}-${q.max})`); return [be, dr].filter((i) => q.among?.includes(i)).slice(0, q.max); }, 0, true]; cast(s, ht, 0, n(2, 'Forest')); res(s, 'Talent resolved', [two]); stack_(s); cast(s, 'Biosynthic Burst', 0, n(2, 'Forest'), [tg(s, 0, be)]); res(s, 'Burst resolved'); ch(s, be); stack_(s); cast(s, 'Lab Exile', 1, n(2, 'Plains'), [tg(s, 1, be)]); stack_(s); cast(s, "Tyvar's Stand", 0, n(3, 'Forest'), [tg(s, 0, be)], { x: 2 }); s.show('Stand cast'); lands(s); stack_(s);
    res(s, 'Stand resolved'); ch(s, be); res(s, 'Lab Exile comes to resolve'); zones(s, 'graveyard'); zones(s, 'exile'); ch(s, be); stack_(s); res(s, 'Talent ability resolved'); zones(s, 'graveyard'); ch(s, be); ch(s, ht); zone(s, 'battlefield');
  },
  'R8a-156'() {
    const s = new S('R8a-156', [{ command: ['Scion of the Ur-Dragon'], battlefield: ['Temur Ascendancy', 'Plains', 'Island', 'Swamp', 'Mountain', ...n(4, 'Forest')], hand: ['Savai Triome'], library: ['Lab Relic', 'Lab Shrine', 'Lab Ox'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }, {}, {}], T8);
    const sc = s.t.players[0].zones.command[0], st = inz(s, 'Savai Triome', 'hand'); cast(s, sc, 0, ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'], [], {}, 'command'); res(s, 'Scion resolved'); stack_(s); use(s, st, kw('cycling'), 0, n(3, 'Forest'), [], { zone: 'hand' }); s.show('Triome cycled'); lands(s); zone(s, 'graveyard'); stack_(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, sc)]); stack_(s); res(s, 'Kill resolved', [[/command zone/i, true, 0]]); zone(s, 'command'); costs(s, sc); stack_(s); res(s, 'cycling resolved'); zone(s, 'hand'); res(s, 'Ascendancy trigger resolved', [[/draw/i, true, 0]]); zone(s, 'hand'); offered(s, st);
  },
  'R8a-160'() {
    const s = new S('R8a-160', [{ battlefield: ['Liquimetal Torque', ...n(2, 'Forest')], hand: ['Origin of Metalbending'] }, { battlefield: ['Lab Dragon', 'Forest'], hand: ["Nature's Claim"] }], T8);
    const lt = bf(s, 'Liquimetal Torque'), dr = bf(s, 'Lab Dragon', 1), of = bf(s, 'Forest', 1), om = inz(s, 'Origin of Metalbending', 'hand'), first = [/choose (1|one)|Origin of Metalbending/i, modesOf(s, /Destroy/i), 0]; attempt(s, 'the Origin, first mode, on the Dragon before the Torque', () => cast(s, om, 0, n(2, 'Forest'), [first, tg(s, 0, dr)])); attempt(s, "the Torque's ability on Opp's Forest", () => use(s, lt, other, 0, 'self', [tg(s, 0, of)])); use(s, lt, other, 0, 'self', [tg(s, 0, dr)]); s.show('Torque activated'); stack_(s); cast(s, "Nature's Claim", 1, ['Forest'], [tg(s, 1, lt)]); stack_(s); res(s, "Nature's Claim resolved"); lives(s); zones(s, 'graveyard'); stack_(s); res(s, 'Torque ability resolved'); ch(s, dr);
    cast(s, om, 0, n(2, 'Forest'), [first, tg(s, 0, dr)]); stack_(s); res(s, 'Origin resolved'); zones(s, 'graveyard');
  },
  'R8a-164'() {
    const s = new S('R8a-164', [{ command: ['Toph, Hardheaded Teacher'], battlefield: ['Akki Ember-Keeper', 'Sylvan Safekeeper', ...n(2, 'Forest'), 'Mountain'], hand: ['Sol Ring', 'Crop Rotation'], library: ['Lab Relic', 'Darksteel Citadel'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const to = cmd(s), ak = bf(s, 'Akki Ember-Keeper'), sf = bf(s, 'Sylvan Safekeeper'), [fa, fb] = perms(s, 'Forest'), dc = inz(s, 'Darksteel Citadel', 'library'), see = () => { ch(s, fa); ch(s, fb); lands(s); stack_(s); }; cast(s, 'Sol Ring', 0, ['Mountain'], [tg(s, 0, fa)]); stack_(s); res(s, "Toph's trigger resolved", [tg(s, 0, fa)]); ch(s, fa); res(s, 'Sol Ring resolved'); cast(s, 'Crop Rotation', 0, [fa], [[/sacrifice/i, these(s, fa), 0], ord(/^Akki/, /^Toph[^—]*— (earthbend|target)/i, /return|put .* onto the battlefield/i), tg(s, 0, fb)]); s.show('Crop Rotation cast'); see(); zone(s, 'graveyard');
    each(s, 'top of the stack resolved', [tg(s, 0, fb), [/search|library/i, (q) => { if (q.kind === 'may') return true; if (q.options) return pick(s, /^Only the library/i)(q); s.note(`runner: offered: ${(q.among ?? []).map((i) => s.name(i)).join(', ')} (${q.min}-${q.max})`); return [dc].filter((i) => q.among?.includes(i)); }, 0, true]], () => { see(); all(s); }); ch(s, dc); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, ak)]); use(s, sf, other, 0, [], [[/sacrifice/i, these(s, fb), 0], tg(s, 0, ak), ord(/^Akki/, /^Toph/)]); s.show('Safekeeper activated'); see(); each(s, 'top of the stack resolved', [tg(s, 0, ak)], () => { stack_(s); all(s); }); see(); zones(s, 'graveyard'); ch(s, ak); ch(s, dc);
  },
  'R8a-168'() {
    const s = new S('R8a-168', [{ battlefield: ['Rampant Rejuvenator'], library: ['Commercial District', 'Lab Bear', 'Lab Relic'] }, { battlefield: n(3, 'Mountain'), hand: ['Chaos Warp'] }, {}], T8);
    const rr = bf(s, 'Rampant Rejuvenator'), [cd, be] = s.t.players[0].zones.library; ch(s, rr); if (!(s.t.cards[rr].counters['+1/+1'] === 2)) counters(s, rr, '+1/+1', 2 - (s.t.cards[rr].counters['+1/+1'] ?? 0)); ch(s, rr); goto_(s, 9, 'main1'); trimLib(s, 0, 3); lib(s, 0, 4); cast(s, 'Chaos Warp', 1, n(3, 'Mountain'), [tg(s, 1, rr)]); stack_(s); shuffleTo(s, () => { const p = s.t.players[0].zones; return p.battlefield.includes(cd) ? p.library[0] === be : p.library.includes(rr) && p.library[0] === cd && p.library[1] === be; }, () => res(s, 'Chaos Warp resolved')); lands(s); lib(s, 0, 5); zones(s, 'graveyard'); ch(s, cd); stack_(s); res(s, 'surveil resolved', [[/surveil/i, (q) => { s.note(`runner: looked at: ${(q.cards ?? q.among ?? []).map((i) => s.name(i)).join(', ')}`); return sendDown(q); }, 0]]); zones(s, 'graveyard'); lib(s, 0, 5); stack_(s);
  },
  'R8a-172'() {
    const s = new S('R8a-172', [{ command: ['Skullbriar, the Walking Grave'], battlefield: n(4, 'Forest'), hand: ['Momentous Fall'] }, {}], T8);
    const sk = cmd(s, 0, { '+1/+1': 2 }); ch(s, sk); att(s, [sk]); blk(s); dmg(s); people(s); stack_(s); cast(s, 'Momentous Fall', 0, n(4, 'Forest'), [[/sacrifice/i, these(s, sk), 0], [/command zone/i, true, 0]]); s.show('Fall cast'); lands(s); stack_(s); zone(s, 'command'); zone(s, 'graveyard'); s.note(`counters on Skullbriar now: ${JSON.stringify(s.t.cards[sk].counters)}`); cntHands(s); res(s, 'Fall resolved', [[/command zone/i, true, 0]]); cntHands(s); lives(s); stack_(s); res(s, "Skullbriar's trigger resolved"); zone(s, 'command'); s.note(`counters on Skullbriar now: ${JSON.stringify(s.t.cards[sk].counters)}`); stack_(s);
  },
  'R8a-176'() {
    const s = new S('R8a-176', [{ command: ['Kolodin, Triumph Caster'], battlefield: ['Cid, Freeflier Pilot', 'Depala, Pilot Exemplar', ...n(4, 'Plains'), ...n(3, 'Mountain')], graveyard: ['Nautiloid Ship'], library: ["Smuggler's Copter", 'Lab Bear', 'Lab Shrine'] }, { graveyard: ['Lab Dragon', 'Lab Rite'] }], T8);
    cmd(s); const ci = bf(s, 'Cid, Freeflier Pilot'), de = bf(s, 'Depala, Pilot Exemplar'), ns = inz(s, 'Nautiloid Ship', 'graveyard'), dr = inz(s, 'Lab Dragon', 'graveyard', 1), opp = tg(s, 0, 'p1'); use(s, ci, other, 0, n(2, 'Plains'), [tg(s, 0, ns)]); res(s, 'Cid ability resolved'); zone(s, 'hand'); ch(s, ci); costs(s, ns); cast(s, ns, 0, [...n(2, 'Plains'), 'Mountain']); s.show('Ship cast'); lands(s); res(s, 'Ship resolved', [ord(/Kolodin/, /Nautiloid/), opp]); stack_(s); each(s, 'trigger resolved', [opp], () => { stack_(s); ch(s, ns); }); zones(s, 'exile'); zones(s, 'graveyard');
    att(s, [ns, de]); stack_(s); ch(s, de); res(s, 'Depala trigger resolved', [[/pay \{X\}/i, payWith(s, 2, n(2, 'Mountain')), 0], [/choose X/i, 2, 0], [/look at the top|reveal/i, grab(s, "Smuggler's Copter"), 0]]); lands(s); zone(s, 'hand'); lib(s, 0, 20); ch(s, ns); blk(s); dmg(s); stack_(s); res(s, 'Ship trigger resolved', [[/Nautiloid|creature card|exiled/i, (q) => (q.kind === 'may' ? true : these(s, dr)(q)), 0, true]]); ch(s, dr); combat(s); zones(s, 'exile');
  },
  'R8a-180'() {
    const s = new S('R8a-180', [{ battlefield: ['Drakuseth, Maw of Flames'], library: ['Lab Relic', 'Plains'] }, { battlefield: ['Lab Ox', 'Lab Elf', 'Plains'], hand: ['Path to Exile'] }], T8);
    const dk = bf(s, 'Drakuseth, Maw of Flames'), ox = bf(s, 'Lab Ox', 1), el = bf(s, 'Lab Elf', 1); s.setup({ type: 'tap', seat: 1, iids: [ox, el], tapped: true }); att(s, [dk], 1, [[TG, (q) => { s.note(`runner: offered: ${(q.among ?? []).map((i) => s.label(i)).join(', ')} (${q.min}-${q.max})`); return (q.max > 1 ? [ox, el] : ['p1']).filter((i) => q.among?.includes(i)); }, 0, true]]); stack_(s); cast(s, 'Path to Exile', 1, ['Plains'], [tg(s, 1, dk)]); stack_(s);
    res(s, 'Path resolved', [[/search|library|Path/i, (q) => { if (q.kind === 'may') return true; if (q.options) return pick(s, /^Only the library|yes/i)(q); s.note(`runner: offered: ${(q.among ?? []).map((i) => s.name(i)).join(', ')} (${q.min}-${q.max})`); return (q.among ?? []).filter((i) => s.name(i) === 'Plains').slice(0, 1); }, 0, true]]); zones(s, 'exile'); lands(s); stack_(s); combat(s); res(s, 'Drakuseth trigger resolved'); lives(s); zones(s, 'graveyard'); next(s, 'main2'); lives(s);
  },
  'R8a-184'() {
    const s = new S('R8a-184', [{ battlefield: ['Toph, Hardheaded Teacher', 'Darksteel Citadel', 'Forest'], hand: ["Sazh's Chocobo"] }, { battlefield: [...n(2, 'Swamp'), ...n(2, 'Plains')], hand: ['Lab Kill', 'Lab Exile'] }], T8);
    const dc = bf(s, 'Darksteel Citadel'), sc = inz(s, "Sazh's Chocobo", 'hand'); cast(s, sc, 0, ['Forest'], [tg(s, 0, dc)]); s.show('Chocobo cast'); stack_(s); res(s, "Toph's trigger resolved", [tg(s, 0, dc)]); ch(s, dc); stack_(s); res(s, 'Chocobo resolved'); ch(s, sc); stack_(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, dc)]); res(s, 'Kill resolved'); ch(s, dc); zones(s, 'graveyard'); cast(s, 'Lab Exile', 1, n(2, 'Plains'), [tg(s, 1, dc)]); res(s, 'Exile resolved'); zones(s, 'exile'); stack_(s); each(s, 'trigger resolved', [], () => { stack_(s); lands(s); ch(s, sc); }); ch(s, dc); ch(s, sc); zones(s, 'exile');
  },
  'R8a-188'() {
    const s = new S('R8a-188', [{ battlefield: ['Eladamri, Korvecdal', ...n(4, 'Forest')], hand: ['Ayula, Queen Among Bears', 'Lab Elf', 'Bala Ged Recovery'], graveyard: ['Goreclaw, Terror of Qal Sisma'], library: ['Forest'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Elf'] }, { battlefield: ['Lab Ox'] }], T8);
    const ea = bf(s, 'Eladamri, Korvecdal'), ay = enter(s, 'Ayula, Queen Among Bears'), le = enter(s, 'Lab Elf'), go = inz(s, 'Goreclaw, Terror of Qal Sisma', 'graveyard'), ce = bf(s, 'Lab Elf', 2), bg = inz(s, 'Bala Ged Recovery', 'hand'); cast(s, bg, 0, n(3, 'Forest'), [[/face/i, pick(s, /Recovery/), 0], tg(s, 0, go)]); res(s, 'Recovery resolved'); zone(s, 'hand'); zone(s, 'graveyard'); topSeen(s, 0);
    const pair = [TG, (q) => { s.note(`runner: offered: ${(q.among ?? []).map((i) => s.label(i)).join(', ')} (${q.min}-${q.max})`); const g = q.among?.includes(go) && !(q.among.includes(ce) && !q.among.includes(ay)); return (q.max > 1 ? [go, ce] : g ? [go] : [ce]).filter((i) => q.among?.includes(i)); }, 0, true]; use(s, ea, says(/reveal/i), 0, ['Forest'], [[/tap/i, these(s, ay, le), 0]]); s.show('Eladamri activated'); lands(s); [ea, ay, le].forEach((i) => ch(s, i)); stack_(s); res(s, 'Eladamri ability resolved', [[/fight|choose (1|one)/i, modesOf(s, /fight/i), 0], pair, [/reveal|Eladamri|hand/i, (q) => (q.options ? pick(s, /hand/i)(q) : q.kind === 'may' ? true : (s.note(`runner: offered: ${(q.among ?? []).map((i) => s.name(i)).join(', ')} (${q.min}-${q.max})`), [go].filter((i) => q.among?.includes(i)))), 0, true]]);
    ch(s, go); stack_(s); res(s, 'Ayula trigger resolved', [pair]); ch(s, go); zones(s, 'graveyard'); all(s, 1); all(s, 2);
  },
  'R8a-192'() {
    const s = new S('R8a-192', [{ battlefield: ['Tombstone Stairwell'], graveyard: ['Lab Ox'] }, { graveyard: ['Lab Bear', 'Lab Elf'] }, { battlefield: ['Forest'], hand: ["Nature's Claim"] }, { graveyard: ['Lab Dragon', 'Lab Bear', 'Lab Elf'] }], T8);
    const ts = bf(s, 'Tombstone Stairwell'), cnt = () => { for (let k = 0; k < 4; k++) s.note(`runner: ${nm(s, k)} controls ${mineAll(s, k).filter((i) => s.name(i) === 'Tombspawn').length} Tombspawn`); }; counters(s, ts, 'age', 1); fromEnd(s, 9, 1, 'upkeep'); s.show("Opp's upkeep"); stack_(s); ch(s, ts); res(s, 'upkeep ability resolved'); cnt(); ch(s, ts); stack_(s); next(s, 'beginning_of_combat'); const two = mineAll(s, 1).filter((i) => s.name(i) === 'Tombspawn'); ch(s, two[0]); att(s, two, 0); blk(s); dmg(s); next(s, 'main2');
    cast(s, "Nature's Claim", 2, ['Forest'], [tg(s, 2, ts)]); stack_(s); res(s, "Nature's Claim resolved"); lives(s); zones(s, 'graveyard'); stack_(s); cnt(); each(s, 'trigger resolved'); cnt(); next(s, 'end'); s.show("Opp's end step"); stack_(s); goto_(s, 10, 'upkeep'); s.show("Cara's upkeep"); stack_(s); cnt(); lives(s);
  },
  'R8a-196'() {
    const s = new S('R8a-196', [{ battlefield: ['Vorinclex, Monstrous Raider', 'Forest'], hand: ['Jungle Hollow', 'Snakeskin Veil'] }, { battlefield: [...n(2, 'Swamp'), 'Mountain'], hand: ['Lab Kill', 'Lab Bolt'] }, { battlefield: ['Lab Ox', 'Forest'], hand: ['Snakeskin Veil'] }], T8);
    const vo = bf(s, 'Vorinclex, Monstrous Raider'), jh = inz(s, 'Jungle Hollow', 'hand'), ox = bf(s, 'Lab Ox', 2), v0 = inz(s, 'Snakeskin Veil', 'hand'), v2 = inz(s, 'Snakeskin Veil', 'hand', 2); landNow(s, jh); lands(s); stack_(s); res(s, 'Hollow ability resolved'); lives(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [tg(s, 1, vo)]); cast(s, v0, 0, ['Forest'], [tg(s, 0, vo)]); s.show('your Veil cast'); lands(s); stack_(s); res(s, 'your Veil resolved'); ch(s, vo); res(s, 'Lab Kill comes to resolve'); ch(s, vo); zones(s, 'graveyard'); cast(s, v2, 2, ['Forest'], [tg(s, 2, ox)]); res(s, "Cara's Veil resolved"); ch(s, ox); zones(s, 'graveyard');
    attempt(s, 'Opp casts Lab Bolt on Lab Ox', () => cast(s, 'Lab Bolt', 1, ['Mountain'], [tg(s, 1, ox)]));
  },
  'R8a-200'() {
    const s = new S('R8a-200', [{ battlefield: ['Cool but Rude', 'Lab Bear', ...n(5, 'Mountain')], hand: ["Brass's Tunnel-Grinder", 'Mountain', 'Lab Elf', 'Lightning Axe'], library: ['Mountain', 'Lab Relic', 'Lab Shrine', 'Lab Ox', 'Lab Rite'] }, {}, {}, {}], T8);
    const cr = bf(s, 'Cool but Rude'), be = bf(s, 'Lab Bear'), tg_ = inz(s, "Brass's Tunnel-Grinder", 'hand'), ma = inz(s, 'Mountain', 'hand'), mb = s.t.players[0].zones.library[0], three = [ma, inz(s, 'Lab Elf', 'hand'), inz(s, 'Lightning Axe', 'hand')], see = () => { lives(s); stack_(s); }; ch(s, cr); abs(s, cr); use(s, cr, says(/level/i), 0, n(2, 'Mountain')); s.show('level 2 activated'); lands(s); res(s, 'level 2 resolved'); ch(s, cr); cast(s, tg_, 0, n(3, 'Mountain')); res(s, 'Tunnel-Grinder resolved'); stack_(s);
    res(s, 'enter ability resolved', [[/choose a number|how many/i, 3, 0], [/discard/i, these(s, ...three), 0, true]]); zone(s, 'hand'); zone(s, 'graveyard'); see(); each(s, 'trigger resolved', [], see); lives(s); att(s, [be], 3); stack_(s); res(s, 'attack ability resolved', [[/discard/i, (q) => (q.kind === 'may' ? true : these(s, mb)(q)), 0, true]]); zone(s, 'hand'); zone(s, 'graveyard'); stack_(s); each(s, 'trigger resolved', [], see); lives(s); blk(s); dmg(s); next(s, 'end'); s.show('end step'); stack_(s); res(s, 'end step ability resolved'); ch(s, tg_); zone(s, 'hand');
  },
  'R8a-204'() {
    const s = new S('R8a-204', [{ battlefield: ['Vision, Synthezoid Avenger', 'Mountain'], hand: ['Lab Bolt'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Rite'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const vi = bf(s, 'Vision, Synthezoid Avenger'), mode = (re) => [/choose (1|one)|Vision, Synthezoid/i, modesOf(s, re), 0]; goto_(s, 9, 'main1'); cast(s, 'Lab Rite', 1, n(2, 'Swamp')); stack_(s); res(s, 'Rite resolved'); cast(s, 'Lab Bolt', 0, ['Mountain'], [tg(s, 0, 'p1'), mode(/counter/i)]); stack_(s); res(s, 'Vision trigger resolved', [mode(/counter/i)]); ch(s, vi); lives(s); res(s, 'Bolt resolved'); lives(s); cast(s, 'Lab Kill', 2, n(2, 'Swamp'), [tg(s, 2, vi), mode(/phase/i)]); stack_(s); res(s, 'Vision trigger resolved', [mode(/phase/i)]); phased(s); stack_(s); res(s, 'Lab Kill comes to resolve'); zones(s, 'graveyard'); phased(s);
    goto_(s, 10, 'main1'); s.show("Cara's turn"); phased(s); goto_(s, 10, 'end'); phased(s); goto_(s, 11, 'upkeep'); s.show('your turn'); phased(s); zone(s, 'battlefield'); ch(s, vi);
  },
  'R8a-208'() {
    const s = new S('R8a-208', [{ battlefield: ['Determined Iteration', 'Karlach, Fury of Avernus', 'Goldspan Dragon'] }, {}], T8);
    s.act({ kind: 'manual', seat: 0, events: [{ type: 'token_create', seat: 0, def: lab('Dragon Spirit', 'Creature Token — Dragon Spirit', '', 0, ['R'], { power: '5', toughness: '5', oracleText: 'Flying' }), count: 1 }] }, 'by hand, before the play: a 5/5 red Dragon Spirit token with flying (token A)'); s.replies(); const sp = () => mineAll(s, 0).filter((i) => s.name(i) === 'Dragon Spirit'), a = sp()[0], gd = bf(s, 'Goldspan Dragon'), ka = bf(s, 'Karlach, Fury of Avernus'), cnt = () => s.note(`runner: You control ${sp().length} Dragon Spirit(s) and ${treas(s).length} Treasure(s)`), popA = [/populate|copy/i, these(s, a), 0]; ch(s, a);
    next(s, 'beginning_of_combat'); s.show('beginning of combat'); stack_(s); res(s, 'populate resolved', [popA]); cnt(); const b = sp().find((i) => i !== a); if (b) ch(s, b); att(s, [gd, b].filter(Boolean), 1, [ord(/Karlach/, /Goldspan/)]); stack_(s); each(s, 'trigger resolved', [], () => cnt()); [gd, b, ka].filter(Boolean).forEach((i) => ch(s, i)); blk(s); dmg(s); cnt(); nextCombat(s); s.show('second beginning of combat'); stack_(s); res(s, 'populate resolved', [popA]); cnt(); const c = sp().find((i) => i !== a && i !== b); if (c) ch(s, c); att2(s, [gd, b, c].filter(Boolean)); stack_(s); each(s, 'trigger resolved', [], () => cnt()); blk(s); dmg(s); if (s.t.step === 'combat_damage' || s.t.step === 'declare_blockers') dmg(s);
    cnt(); if (!/end|main2/.test(s.t.step)) next(s, 'main2'); who(s); next(s, 'end', [[/order your/i, 0, 0]]); s.show('end step'); stack_(s); each(s, 'delayed ability resolved', [], () => cnt()); s.note(`runner: token A is ${sp().includes(a) ? 'on the battlefield' : 'gone'}`); all(s);
  },
  'R8a-212'() {
    const s = new S('R8a-212', [{ battlefield: [...n(2, 'Island'), ...n(3, 'Swamp')], hand: ['Drown in the Loch', 'Lab Kill'] }, { battlefield: ['Shambling Ghast', ...n(2, 'Swamp')], hand: ['Dauthi Voidwalker'], graveyard: ['Forest'] }], T8);
    startAt(s, 9, 1, 'main1'); const dl = inz(s, 'Drown in the Loch', 'hand'), sg = bf(s, 'Shambling Ghast', 1), dv = inz(s, 'Dauthi Voidwalker', 'hand', 1), first = [/choose (1|one)|Drown in the Loch.*mode|mode.*Drown/i, modesOf(s, /Counter/i), 0], T_ = [TG, 'Dauthi Voidwalker', 0]; cast(s, dv, 1, n(2, 'Swamp')); stack_(s); attempt(s, 'Drown in the Loch, first mode, on the Voidwalker', () => cast(s, dl, 0, ['Island', 'Swamp'], [first, T_])); cast(s, 'Lab Kill', 0, n(2, 'Swamp'), [tg(s, 0, sg)]); stack_(s); res(s, 'Kill resolved', [[/choose (1|one)|Shambling/i, modesOf(s, /Treasure/i), 0]]); zones(s, 'graveyard'); stack_(s); res(s, 'Ghast trigger resolved', [[/choose (1|one)|Shambling/i, modesOf(s, /Treasure/i), 0]]);
    s.note(`runner: Opp controls ${treas(s, 1).length} Treasure(s)`); cast(s, dl, 0, ['Island', 'Swamp'], [first, T_]); s.show('Drown cast'); stack_(s); res(s, 'Drown resolved'); zones(s, 'graveyard'); zones(s, 'exile'); all(s, 1); stack_(s); s.note(`runner: Opp controls ${treas(s, 1).length} Treasure(s)`);
  },
  'R8a-216'() {
    const s = new S('R8a-216', [{ battlefield: ['Lab Bear', 'Lab Ox', ...n(4, 'Mountain')], hand: ['Ragavan, Nimble Pilferer'], graveyard: ['Phoenix Chick'] }, { library: ['Lightning Bolt'] }], T8);
    const be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox'), rg = inz(s, 'Ragavan, Nimble Pilferer', 'hand'), pc = inz(s, 'Phoenix Chick', 'graveyard'), lb = s.t.players[1].zones.library[0]; costs(s, rg); cast(s, rg, 0, n(2, 'Mountain'), [], { alt: 'dash' }); s.show('Ragavan cast'); lands(s); res(s, 'Ragavan resolved'); ch(s, rg); att(s, [rg, be, ox]); stack_(s); lands(s); res(s, 'Phoenix trigger resolved', [[/pay/i, payWith(s, 0, n(2, 'Mountain')), 0]]); lands(s); ch(s, pc); combat(s); stack_(s); blk(s); dmg(s); stack_(s); res(s, 'Ragavan trigger resolved'); zones(s, 'exile'); s.note(`runner: You control ${treas(s).length} Treasure(s)`); offered(s, lb);
    next(s, 'main2'); costs(s, lb); attempt(s, 'Lightning Bolt from exile without paying', () => cast(s, lb, 0, [], [tg(s, 0, 'p1')], {}, 'exile')); const tr = treas(s)[0]; use(s, tr, mana, 0, 'self', [[/color/i, pick(s, /red/i), 0]], { color: 'R' }); float(s); cast(s, lb, 0, undefined, [tg(s, 0, 'p1')], {}, 'exile'); s.show('Bolt cast'); float(s); res(s, 'Bolt resolved'); lives(s); zones(s, 'graveyard'); next(s, 'end'); s.show('end step'); stack_(s); if (s.snap.stack.items.length) resAll(s, 'end step resolved'); zone(s, 'hand'); all(s);
  },
  'R8a-220'() {
    const s = new S('R8a-220', [{ battlefield: ['Roiling Vortex', 'Sol Ring'], hand: ['Null Elemental Blast'] }, { battlefield: [...n(2, 'Mountain'), ...n(2, 'Forest')], hand: ['Bloodbraid Elf'], library: ['Forest', 'Temur Ascendancy', 'Lab Relic'] }], T8);
    startAt(s, 9, 1, 'main1'); const bb = inz(s, 'Bloodbraid Elf', 'hand', 1), ta = s.t.players[1].zones.library[1], nb = inz(s, 'Null Elemental Blast', 'hand'); cast(s, bb, 1, [...n(2, 'Mountain'), ...n(2, 'Forest')]); s.show('Elf cast'); stack_(s); lands(s, 1); res(s, 'cascade resolved', [[/cast/i, (q) => (q.kind === 'may' ? true : these(s, ta)(q)), 0]]); stack_(s); lib(s, 1, 20); lives(s); res(s, "Vortex's trigger resolved"); lives(s); stack_(s); costs(s, nb);
    use(s, bf(s, 'Sol Ring'), mana, 0, 'self'); float(s); cast(s, nb, 0, undefined, [[/choose (1|one)/i, modesOf(s, /Counter/i), 0], [TG, 'Temur Ascendancy', 0]]); s.show('Blast cast'); float(s); stack_(s); lives(s); res(s, 'Blast resolved'); zones(s, 'graveyard'); stack_(s); each(s, 'resolved', [], () => stack_(s)); ch(s, bb); all(s, 1); lives(s);
  },
});
