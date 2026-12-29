// @ts-nocheck
/** Audit round 8, chunk b3: transcripts of the described plays. `npx tsx <this file> R8b-003 …` plays some, without ids all. */
import { Stage, play, STOCK, n, bf, perms, seenBy, topSeen, offered } from '../runnerKit';
import { STEPS } from '@/game/types';
import { altCosts } from '../../../engine/altCosts';
import { withGrantedAbilities } from '../../../engine/statics';
import { predefinedTokenDef } from '../../../engine/tokens';
import { landsLeft } from '../../../engine/timing';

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
    if (q?.kind === 'roll' && this.die && say === undefined) return super.reply({ raw: this.die });
    // No card on this table lets it be played from there: the honest answer to the engine's own question.
    if (p && q && say === undefined && q.kind === 'may' && /Does a card or effect let you/i.test(q.text)) return super.reply(false);
    const has = p && q && this.rules.some((r) => (r.always || !r.used) && (r.seat === undefined || r.seat === p.seat) && (typeof r.when === 'string' ? q.text.includes(r.when) : r.when.test(q.text)));
    // An answer that names cards is ready and the engine first asks whether to do it at all: yes (the names wait for the next question).
    const first = p && q && say === undefined && this.rules.find((r) => (r.always || !r.used) && (r.seat === undefined || r.seat === p.seat) && (typeof r.when === 'string' ? q.text.includes(r.when) : r.when.test(q.text)));
    if (first && q.kind === 'may' && typeof first.say !== 'boolean' && (typeof first.say !== 'function' || first.say(q, this) === true)) { first.yes = true; return super.reply(true); }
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
  const mine = asks.map(([when, say, seat, always]) => ({ when: String(when) === '/target/i' ? /target|which (player|opponent)/i : when, say, seat, always }));
  s.rules.unshift(...mine);
  f();
  s.rules = s.rules.filter((r) => !mine.includes(r));
  for (const r of mine) if (!r.used && !r.yes) s.note(`runner: an answer was ready for a question like ${r.when}, but no such question came up here`);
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
/** The dice show this number from here on (the engine rolls them itself, or asks). */
const dice = (s, k) => { s.die = k; s.rng = () => (k - 0.5) / 20; s.note(`runner: a d20 shows ${k} from here on`); };
/** First gives this answer (to see whether the engine takes it), then, on the same question, the right one. */
const firstTry = (s, words, bad, good) => (q) => { if (q.kind === 'may') return true; const seat = s.snap.pending.seat, was = s.t; s.note(`runner: a try: ${words}`); const ok = s.act({ kind: 'answer', seat, answer: bad }, `answers: ${bad.map((i) => s.label(i)).join(', ')}`); s.note(`runner: the engine ${ok ? 'took it' : 'did not take it'}`); s.t = was; s.lastStack = ''; if (ok) s.note('runner: the table is put back as it was before this try, and the play goes on from there'); return typeof good === 'function' ? good(q) : good; };
/** These lands or creatures tapped for mana, one after the other. */
const tapFor = (s, ids, seat = 0, color) => { for (const i of ids) use(s, i, mana, seat, [], color ? [[/which mana|colou?r/i, pick(s, new RegExp(color)), seat]] : [], color && !/Basic/.test(s.t.defs[s.t.cards[i].defId].typeLine) ? { color } : {}); float(s); };
const libTop = (s, seat = 0) => s.t.players[seat].zones.library[0];

/** How many lands this seat may still play this turn, as the engine counts it. */
const drops = (s, seat = 0) => s.note(`land plays left for ${nm(s, seat)} this turn, as the engine counts them: ${landsLeft(view(s), s.behaviourOf, seat)}`);
/** Who has the city's blessing, as the engine keeps it. */
const bless = (s) => s.note(`the city's blessing on record: ${JSON.stringify(Object.fromEntries(Object.entries(s.snap?.overlay ?? {}).filter(([k]) => /bless|ascend/i.test(k))))}; permanents of You: ${mineAll(s).length}`);
/** Resolves the whole stack one item at a time, looking after each. */
const down1 = (s, title, asks = [], see_ = () => {}) => W(s, asks, () => { for (let k = 1; k < 16 && s.snap?.stack.items.length && !s.crashed && !s.snap?.stuck; k++) { stack_(s); res(s, `${title} ${k}`); see_(); } });
const lost = (s) => s.note(`lost the game: ${s.t.players.map((p) => `${p.name} ${!!p.lost}`).join(', ')}`);
/** The spell of this name on the stack, as a target (the one lowest on the stack unless `last`). */
const spell = (s, name, last = false) => (q) => { if (q.kind === 'may') return true; const l = (q.among ?? []).filter((i) => s.label(i) === name); s.note(`runner: offered: ${(q.among ?? []).map((i) => s.label(i)).join(', ')} (${q.min ?? ''}-${q.max ?? ''})`); if (!l.length) s.note(`runner: ${name} is not among what is offered`); return l.length ? [last ? l.at(-1) : l[0]] : []; };
/** The first other way to cast this card that the engine lists, for `how`. */
const otherWay = (s, iid, seat = 0) => { const a = altCosts(view(s), s.behaviourOf, seat, iid)[0]; if (!a) s.note(`runner: the engine lists no other way to cast ${s.name(iid)}`); return a ? { alt: a.alt, ...(a.mana ? { altCost: a.mana } : {}) } : {}; };
/** A word chosen (a creature type, a name), however it is asked. */
const word = (s, w) => (q) => { const k = (q.options ?? []).findIndex((o) => o === w); s.note(`runner: asked (${q.kind}) for a word; ${q.options ? `${q.options.length} choices, ${w} ${k < 0 ? 'is not' : 'is'} among them` : 'any'}`); return q.options ? Math.max(0, k) : w; };

play({
  'R8b-003'() {
    const s = new S('R8b-003', [{ battlefield: ['Yarus, Roar of the Old Gods', ...n(3, 'Mountain')], hand: ['Deathmist Raptor'], library: ['Forest'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const dr = inz(s, 'Deathmist Raptor', 'hand'); costs(s, dr, 0, { faceDown: 'megamorph' }); cast(s, dr, 0, n(3, 'Mountain'), [], { faceDown: 'megamorph' }); s.show('Raptor cast face down'); topOf(s); lands(s); res(s, 'Raptor resolved'); ch(s, dr);
    att(s, [dr]); blk(s); dmg(s); stack_(s); res(s, 'Yarus damage trigger resolved'); zone(s, 'hand'); cntHands(s); next(s, 'main2'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, dr, 1]]); res(s, 'Kill resolved'); zones(s, 'graveyard'); stack_(s); res(s, 'Yarus death trigger resolved'); ch(s, dr); stack_(s); zones(s, 'graveyard'); lands(s); lives(s); resAll(s);
  },
  'R8b-007'() {
    const s = new S('R8b-007', [{ battlefield: n(2, 'Forest'), hand: ['Arid Archway', 'Temur Charger'], library: ['Forest', 'Explore'] }, { battlefield: ['Lab Bear'] }, {}], T8);
    const [fa, fb] = src(s, 'Forest'), aa = inz(s, 'Arid Archway', 'hand'), tc = inz(s, 'Temur Charger', 'hand'), fc = libTop(s), be = bf(s, 'Lab Bear', 1); landNow(s, aa); s.show('Archway played'); stack_(s); res(s, 'Archway trigger resolved', [[/return|land/i, these(s, fa), 0]]); zone(s, 'hand'); zone(s, 'graveyard'); lib(s, 0, 3);
    goto_(s, 11, 'main1'); zone(s, 'hand'); landNow(s, fa); tapFor(s, [aa, fa]); costs(s, tc, 0, { faceDown: 'morph' }); cast(s, tc, 0, [], [], { faceDown: 'morph' }); s.show('Charger cast face down'); topOf(s); float(s); lands(s); res(s, 'Charger resolved'); ch(s, tc); zone(s, 'hand');
    attempt(s, 'turning the Charger face up with Forest C revealed', () => { let ok; W(s, [[/reveal/i, these(s, fc), 0]], () => { ok = faceUp(s, tc); }); return ok; }); ch(s, tc); goto_(s, 14, 'main1'); zone(s, 'hand'); const ex = inz(s, 'Explore', 'hand'); att(s, [tc]); blk(s, [[be, tc]]);
    W(s, [[/reveal/i, these(s, ex), 0], [/target/i, these(s, tc), 0]], () => faceUp(s, tc)); s.show('turned face up'); ch(s, tc); zone(s, 'hand'); lands(s); stack_(s); if (s.snap?.stack.items.length) res(s, 'Charger trigger resolved', [[/target/i, these(s, tc), 0]]); ch(s, tc); combat(s); dmg(s, [[/assign|damage|trample/i, divideBy(s, (l) => (/Bear/.test(l) ? 2 : 1)), 0]]); ch(s, tc); ch(s, be); zones(s, 'graveyard');
  },
  'R8b-011'() {
    const s = new S('R8b-011', [{ battlefield: ['Forest', ...n(2, 'Lab Dragon')], hand: ['Mosswort Bridge'], library: ['Ragavan, Nimble Pilferer', ...n(3, 'Lab Relic'), 'Mountain', 'Lab Rite'] }, { battlefield: ['Island'], library: ['Island', 'Explore'] }], T8);
    const rg = libTop(s), fo = bf(s, 'Forest'), mb = bridge(s, 'Ragavan, Nimble Pilferer'); zone(s, 'exile'); lib(s, 0, 3); use(s, mb, says(/exiled|hideaway|hidden|play/i), 0, [fo]); s.show('Bridge activated'); lands(s); res(s, 'Bridge ability resolved'); stack_(s); topOf(s); lands(s); res(s, 'Ragavan resolved'); ch(s, rg);
    goto_(s, 8, 'end'); stack_(s); ch(s, rg); goto_(s, 9, 'end'); ch(s, rg); lib(s, 1, 2); goto_(s, 10, 'main1'); zone(s, 'hand'); ch(s, rg); att(s, [rg]); blk(s); dmg(s); stack_(s); res(s, 'Ragavan trigger resolved'); zones(s, 'exile'); all(s); next(s, 'main2');
    const ex = inz(s, 'Explore', 'exile', 1), tr = treas(s)[0]; offered(s, ex); costs(s, ex); cast(s, ex, 0, [fo, `${tr}:R`]); s.show('Explore cast'); lands(s); all(s); res(s, 'Explore resolved'); zone(s, 'hand'); zones(s, 'graveyard'); zones(s, 'exile'); const mo = inz(s, 'Mountain', 'hand'); landNow(s, mo, 'plays Mountain (the first land of this turn)'); drops(s); lives(s);
  },
  'R8b-015'() {
    const s = new S('R8b-015', [{ battlefield: ['Electro, Assaulting Battery', ...n(4, 'Mountain'), ...n(2, 'Swamp')], graveyard: ["Kroxa, Titan of Death's Hunger", 'Lab Bear', 'Lab Ox', 'Lab Rite', 'Lab Relic', 'Forest'], library: ['Plains'] }, { battlefield: n(2, 'Swamp'), hand: ['Mountain', 'Lab Kill'], library: ['Island'] }, { hand: ['Lab Bear'] }, {}], T8);
    const el = bf(s, 'Electro, Assaulting Battery'), kr = inz(s, "Kroxa, Titan of Death's Hunger", 'graveyard'), five = s.t.players[0].zones.graveyard.filter((i) => i !== kr); fromEnd(s, 8, 0, 'upkeep'); hands(s); tapFor(s, src(s, 'Mountain')); next(s, 'main1'); float(s); zone(s, 'hand'); tapFor(s, src(s, 'Swamp')); costs(s, kr, 0, { alt: 'escape' }); order(s, /discard/i, /sacrifice/i);
    cast(s, kr, 0, [], [[/exile/i, these(s, ...five), 0]], { alt: 'escape' }, 'graveyard'); s.show('Kroxa cast'); float(s); zone(s, 'graveyard'); zone(s, 'exile'); res(s, 'Kroxa resolved'); stack_(s); res(s, 'first trigger resolved'); ch(s, kr); const d = [[/discard/i, 'Mountain', 1], [/discard/i, 'Lab Bear', 2]]; res(s, 'second trigger resolved', d); zones(s, 'graveyard'); hands(s); lives(s); float(s);
    for (const st of ['beginning_of_combat', 'main2', 'end']) { next(s, st); float(s); } cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, el, 1]]); res(s, 'Kill resolved'); zones(s, 'graveyard'); float(s); stack_(s); res(s, 'Electro trigger resolved', [[/pay|X|how much/, payX(s, 2), 0, true], [/target/i, see(s, 'p1'), 0]]); float(s); stack_(s); lives(s); if (s.snap?.stack.items.length) res(s, 'reflexive ability resolved'); lives(s); float(s);
  },
  'R8b-019'() {
    const s = new S('R8b-019', [{ battlefield: ['Heliod, the Radiant Dawn', ...n(5, 'Plains')], hand: ['Magus of the Moat'] }, { battlefield: ['Lab Dragon', 'Lab Ox', ...n(4, 'Swamp')], hand: n(2, 'Lab Rite') }, {}, {}], T8);
    const he = bf(s, 'Heliod, the Radiant Dawn'), mm = inz(s, 'Magus of the Moat', 'hand'), dr = bf(s, 'Lab Dragon', 1), ox = bf(s, 'Lab Ox', 1); costs(s, mm); use(s, he, other, 0, n(3, 'Plains'), [[/life|phyrexian|pay/i, (q) => (q.options ? Math.max(0, q.options.findIndex((o) => /life/i.test(o))) : true), 0]]); s.show('Heliod activated'); lands(s); lives(s); res(s, 'Heliod ability resolved'); ch(s, he);
    goto_(s, 9, 'main1'); cntHands(s); costs(s, mm); for (let i = 0; i < 2; i++) { cast(s, 'Lab Rite', 1, n(2, 'Swamp')); res(s, `Rite ${i + 1} resolved`); } cntHands(s); costs(s, mm); next(s, 'beginning_of_combat'); lands(s); cast(s, mm, 0, n(src(s, 'Plains').length >= 2 ? 2 : 1, 'Plains')); s.show('Magus cast'); topOf(s); lands(s); res(s, 'Magus resolved'); ch(s, mm);
    tryAtt(s, 'Opp attacks You with Lab Dragon and Lab Ox', [[dr, 0], [ox, 0]]); att(s, [dr], 0); blk(s); dmg(s);
  },
  'R8b-023'() {
    const s = new S('R8b-023', [{ battlefield: ['Daredevil, Fearless Fighter', 'Voltaic Visionary', ...n(4, 'Mountain')], hand: ['Lightning Bolt'], library: ['Repercussion', 'Lab Relic'] }, {}, {}, {}], T8);
    const vv = bf(s, 'Voltaic Visionary'), re = libTop(s); use(s, vv, other, 0, []); res(s, 'Visionary ability resolved', [[/target/i, see(s, 'p1'), 0]]); zones(s, 'exile'); lives(s); stack_(s); res(s, 'Daredevil trigger resolved'); lives(s); offered(s, re); costs(s, re); cast(s, re, 0, n(3, 'Mountain')); s.show('Repercussion cast'); lands(s); stack_(s);
    res(s, 'Visionary trigger resolved'); ch(s, vv); stack_(s); res(s, 'Repercussion resolved'); all(s); cast(s, 'Lightning Bolt', 0, ['Mountain'], [[/target/i, vv, 0]]); res(s, 'Bolt resolved'); ch(s, vv); zones(s, 'graveyard'); stack_(s); res(s, 'Repercussion trigger resolved', [[/target/i, see(s, 'p2'), 0]]); lives(s); stack_(s); res(s, 'Daredevil trigger resolved'); lives(s);
  },
  'R8b-027'() {
    const s = new S('R8b-027', [{ battlefield: ['Ojer Taq, Deepest Foundation', ...n(2, 'Plains')], hand: ['Raise the Alarm', 'Hour of Reckoning'] }, { battlefield: ['Lab Ox'] }], T8);
    plainToken(s, 'Soldier', ['W'], 1, 1, 1); const ot = bf(s, 'Ojer Taq, Deepest Foundation'), hr = inz(s, 'Hour of Reckoning', 'hand'); cast(s, 'Raise the Alarm', 0, n(2, 'Plains')); res(s, 'Raise the Alarm resolved'); const so = tk(s, 'Soldier'); s.note(`runner: You have ${so.length} Soldier tokens`); all(s); lands(s); costs(s, hr); cast(s, hr, 0, [], [[/convoke/i, these(s, ...so, ot), 0]]); s.show('Hour cast'); topOf(s); float(s); lands(s); all(s);
    res(s, 'Hour resolved'); boards(s); zones(s, 'graveyard'); stack_(s); res(s, 'Ojer Taq trigger resolved'); ch(s, ot); attempt(s, 'the Temple for {W}', () => use(s, ot, mana, 0, [])); tapd(s, ot, false); s.note('runner: for the next try only, the Temple is put untapped and three Plains are added by hand; both are taken back'); const was = s.t; s.act({ kind: 'manual', seat: 0, events: [] }, 'nothing by hand'); attempt(s, 'the transform ability of the Temple, put untapped, with no attack made (mana paid by hand)', () => use(s, ot, other, 0, 'self')); s.t = was; tapd(s, ot, true); attempt(s, 'the transform ability of the Temple as it is, tapped', () => use(s, ot, other, 0, 'self')); boards(s);
  },
  'R8b-031'() {
    const s = new S('R8b-031', [{ battlefield: [...n(2, 'Plains'), 'Island'], hand: ['Temple of Enlightenment', 'Lab Rite'], library: ['Journey to Nowhere', 'Forest'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Swamp', 'Forest'], hand: ['Abrupt Decay'] }, {}], T8);
    const te = inz(s, 'Temple of Enlightenment', 'hand'), dr = bf(s, 'Lab Dragon', 1), jo = libTop(s); landNow(s, te); s.show('Temple played'); res(s, 'scry resolved', [[/scry|top|bottom/i, keepTop, 0]]); lib(s, 0, 3); attempt(s, 'the Temple for mana', () => use(s, te, mana, 0, [])); tapd(s, bf(s, 'Island')); say(s, 'Lab Rite is paid by hand: the Island is tapped by set-up and the mana it needs beyond that is given'); cast(s, 'Lab Rite', 0, 'self'); res(s, 'Rite resolved'); zone(s, 'hand'); lands(s);
    cast(s, jo, 0, n(2, 'Plains')); lands(s); res(s, 'Journey resolved', [[/target/i, see(s, dr), 0]]); stack_(s); ch(s, jo); cast(s, 'Abrupt Decay', 2, ['Swamp', 'Forest'], [[/target/i, jo, 2]]); s.show('Decay cast'); res(s, 'Decay resolved'); zones(s, 'graveyard'); stack_(s); res(s, 'next resolved'); zones(s, 'exile'); ch(s, dr); stack_(s); res(s, 'next resolved'); ch(s, dr); zones(s, 'exile'); stack_(s); goto_(s, 9, 'main1'); ch(s, dr); zones(s, 'exile');
  },
  'R8b-035'() {
    const s = new S('R8b-035', [{ battlefield: ['Guardian Project', ...n(4, 'Forest')], hand: ['Springleaf Parade', 'Timberwatch Elf', 'Tireless Tracker'], library: ['Lab Rite'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const sp = inz(s, 'Springleaf Parade', 'hand'), te = inz(s, 'Timberwatch Elf', 'hand'), tt = inz(s, 'Tireless Tracker', 'hand'); costs(s, sp, 0, { x: 2 }); cast(s, sp, 0, n(4, 'Forest'), [], { x: 2 }); lands(s); res(s, 'Parade resolved'); stack_(s); res(s, 'Parade trigger resolved'); all(s); stack_(s); cntHands(s); const tok = mineAll(s).filter((i) => s.t.cards[i].isToken); if (tok[0]) { abs(s, tok[0]); attempt(s, 'a token for mana on the turn it came', () => use(s, tok[0], mana, 0, [], [], { color: 'G' })); }
    goto_(s, 10, 'main1'); zone(s, 'hand'); cast(s, te, 0, [...tok.map((i) => `${i}:R`), 'Forest']); s.show('Timberwatch cast'); lands(s); tok.forEach((i) => ch(s, i)); res(s, 'Timberwatch resolved'); stack_(s); cntHands(s); res(s, 'Guardian Project trigger resolved'); cntHands(s); cast(s, tt, 0, n(3, 'Forest')); res(s, 'Tracker resolved'); stack_(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, tt, 1]]); res(s, 'Kill resolved'); zone(s, 'graveyard'); stack_(s); res(s, 'Guardian Project trigger resolved'); cntHands(s); zone(s, 'hand');
  },
  'R8b-039'() {
    const s = new S('R8b-039', [{ battlefield: ['Tireless Tracker', ...n(5, 'Forest')], hand: ['Springbloom Druid'], library: ['Lab Relic', 'Forest', 'Mountain', 'Lab Rite'] }, {}], T8);
    const tt = bf(s, 'Tireless Tracker'), fo = src(s, 'Forest'), lf = inz(s, 'Forest', 'library'), lm = inz(s, 'Mountain', 'library'); cast(s, 'Springbloom Druid', 0, fo.slice(0, 3)); lands(s); res(s, 'Druid resolved'); stack_(s); res(s, 'Druid trigger resolved', [[/sacrifice/i, these(s, fo[0]), 0], [/search|basic|land card/i, these(s, lf, lm), 0]]); lands(s); zone(s, 'graveyard'); stack_(s); lib(s, 0, 3);
    s.note(`runner: Forest and Mountain from the library are ${s.zoneOf(lf)} and ${s.zoneOf(lm)}`); res(s, 'landfall 1 resolved'); res(s, 'landfall 2 resolved'); all(s); const cl = mineAll(s).filter((i) => s.name(i) === 'Clue'); cntHands(s); use(s, cl[0], other, 0, fo.slice(3, 5)); s.show('Clue sacrificed'); stack_(s); lands(s); res(s, 'first resolved'); ch(s, tt); cntHands(s); res(s, 'second resolved'); cntHands(s); all(s);
  },
  'R8b-043'() {
    const s = new S('R8b-043', [{ battlefield: ['Raph & Mikey, Troublemakers'], library: ['Forest', 'Lab Rite', 'Pathbreaker Ibex', 'Mountain', 'Mountain', 'Lab Dragon', ...n(10, 'Mountain')] }, {}], T8);
    trimLib(s, 0, 16); const rm = bf(s, 'Raph & Mikey, Troublemakers'), ib = inz(s, 'Pathbreaker Ibex', 'library'), dr = inz(s, 'Lab Dragon', 'library'); att(s, [rm]); stack_(s); res(s, 'Raph & Mikey trigger resolved'); ch(s, ib); combat(s); stack_(s); lib(s, 0, 4); blk(s); dmg(s); goto_(s, 10, 'main1'); zone(s, 'hand'); order(s, /Ibex|trample/i, /Raph|reveal/i); att(s, [rm, ib]); stack_(s); res(s, 'first trigger resolved'); ch(s, dr); combat(s); lib(s, 0, 4); stack_(s); res(s, 'second trigger resolved'); [rm, ib, dr].forEach((i) => ch(s, i)); blk(s); dmg(s); s.note(`runner: lost: ${s.t.players.map((p) => `${p.name} ${!!p.lost}`).join(', ')}`);
  },
  'R8b-047'() {
    const s = new S('R8b-047', [{ battlefield: ['Ancient Gold Dragon', 'Ancient Brass Dragon'], graveyard: ['Tireless Tracker'], library: ['Lab Relic', 'Lab Rite', 'Mountain'] }, { graveyard: ['Rune-Scarred Demon'] }, {}, { graveyard: ['Solemn Simulacrum'] }], T8);
    const ag = bf(s, 'Ancient Gold Dragon'), ab_ = bf(s, 'Ancient Brass Dragon'), rd = inz(s, 'Rune-Scarred Demon', 'graveyard', 1), so = inz(s, 'Solemn Simulacrum', 'graveyard', 3), tt = inz(s, 'Tireless Tracker', 'graveyard'), ri = inz(s, 'Lab Rite', 'library'), mo = inz(s, 'Mountain', 'library'); att(s, [[ag, 1], [ab_, 2]]); blk(s); order(s, /Faerie|Gold/i, /graveyard|Brass/i); dmg(s); stack_(s); dice(s, 11);
    order(s, /basic|Solemn/i, /Demon|search your library for a card/i); res(s, 'Brass Dragon trigger resolved', [[/target|graveyard|put/i, firstTry(s, 'Demon, Solemn and Tracker together', [rd, so, tt], these(s, rd, so)), 0]]); stack_(s); prio(s, 0); who(s); if (s.snap?.stack.items.length > 1) res(s, 'reflexive ability resolved'); ch(s, rd); ch(s, so); combat(s); stack_(s); while (s.snap?.stack.items.length > 1 && !s.crashed && !s.snap.stuck) res(s, 'enters trigger resolved', [[/search|library/i, (q) => (q.kind === 'may' ? true : (q.among ?? []).includes(ri) ? [ri] : [mo]), 0, true]]);
    zone(s, 'hand'); ch(s, mo); lib(s, 0, 3); dice(s, 5); res(s, 'Gold Dragon trigger resolved'); all(s); combat(s); lives(s);
  },
  'R8b-051'() {
    const s = new S('R8b-051', [{ battlefield: [...n(4, 'Swamp'), ...n(3, 'Forest')], graveyard: ['Skullbriar, the Walking Grave', "Sazh's Chocobo"], hand: ['Call of the Death-Dweller', 'Slippery Bogbonder'] }, { battlefield: ['Lab Ox', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const sk = inz(s, 'Skullbriar, the Walking Grave', 'graveyard'), sc = inz(s, "Sazh's Chocobo", 'graveyard'), ox = bf(s, 'Lab Ox', 1); cast(s, 'Call of the Death-Dweller', 0, n(3, 'Swamp'), [[/target/i, these(s, sk, sc), 0]]); topOf(s); lands(s); res(s, 'Call resolved', [[/deathtouch/i, these(s, sk), 0], [/menace/i, these(s, sc), 0]]); ch(s, sk); ch(s, sc);
    cast(s, 'Slippery Bogbonder', 0, ['Swamp', ...n(3, 'Forest')]); res(s, 'Bogbonder resolved', [[/target/i, these(s, sk), 0]]); stack_(s); const from = (q) => { s.note(`runner: offered: ${JSON.stringify({ kind: q.kind, among: q.among?.map((i) => s.label(i)), options: q.options, max: q.max, parts: q.parts?.map((p) => p.label) })}`); return q.kind === 'may' ? true : q.kind === 'number' ? 1 : q.kind === 'divide' ? q.parts.map((p) => (/menace/i.test(p.label) ? 1 : 0)) : q.options ? Math.max(0, q.options.findIndex((o) => /menace|1/i.test(o))) : (q.among ?? []).includes(sc) ? [sc] : []; };
    res(s, 'Bogbonder trigger resolved', [[/move|counter|from/i, from, 0, true]]); ch(s, sk); ch(s, sc); ch(s, bf(s, 'Slippery Bogbonder')); att(s, [sk]); attempt(s, 'Lab Kill on Skullbriar', () => cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, sk), 1]])); tryBlk(s, 'Lab Ox alone blocks Skullbriar', [[ox, sk]]); blk(s); dmg(s); stack_(s); res(s, 'Skullbriar trigger resolved'); ch(s, sk); lives(s);
  },
  'R8b-055'() {
    const s = new S('R8b-055', [{ battlefield: ['Ilharg, the Raze-Boar', 'It That Betrays'], hand: ['Ulamog, the Infinite Gyre'], graveyard: ['Lab Relic'] }, { battlefield: [...n(2, 'Forest'), 'Lab Bear'] }, {}, {}], T8);
    token(s, 'Treasure', 1, 1); const il = bf(s, 'Ilharg, the Raze-Boar'), it = bf(s, 'It That Betrays'), ul = inz(s, 'Ulamog, the Infinite Gyre', 'hand'), be = bf(s, 'Lab Bear', 1), tr = treas(s, 1)[0]; order(s, /sacrifice|annihilator/i, /Ilharg|hand/i); att(s, [il, it]); stack_(s); res(s, 'Ilharg trigger resolved', [[/attack|player|defend/i, (q) => (q.options ? Math.max(0, q.options.findIndex((o) => /Cara/.test(o))) : q.kind === 'may' ? true : (q.among ?? []).includes('p2') ? ['p2'] : [ul]), 0, true], [/put|hand/i, these(s, ul), 0]]); ch(s, ul); combat(s); stack_(s);
    res(s, 'annihilator resolved', [[/sacrifice/i, these(s, tr, be), 1]]); stack_(s); zones(s, 'graveyard'); while (s.snap?.stack.items.length && !s.crashed && !s.snap.stuck) res(s, 'trigger resolved'); ch(s, be); lands(s, 1); lands(s, 2); blk(s); dmg(s); next(s, 'end'); stack_(s); resAll(s, 'end step resolved'); ch(s, ul); zones(s, 'hand'); zone(s, 'graveyard'); lib(s, 0, 3);
  },
  'R8b-059'() {
    const s = new S('R8b-059', [{ battlefield: ['Kolodin, Triumph Caster', 'Illustrious Wanderglyph', ...n(5, 'Mountain')], hand: ['Plains', 'Consulate Dreadnought'], library: ['Mountain'] }, {}], T8);
    const wg = bf(s, 'Illustrious Wanderglyph'), cd = inz(s, 'Consulate Dreadnought', 'hand'); fromEnd(s, 8, 0, 'upkeep'); stack_(s); bless(s); res(s, 'Wanderglyph trigger resolved'); const gn = () => tk(s, 'Gnome')[0]; ch(s, gn()); bless(s); next(s, 'main1'); zone(s, 'hand'); landNow(s, inz(s, 'Plains', 'hand')); bless(s); cast(s, cd, 0, ['Mountain']); res(s, 'Dreadnought resolved'); bless(s); [cd, gn(), wg].forEach((i) => ch(s, i)); stack_(s);
    res(s, 'Kolodin trigger resolved'); ch(s, cd); att(s, [cd]); blk(s); dmg(s); next(s, 'end'); ch(s, cd); goto_(s, 9, 'upkeep'); ch(s, cd); bless(s); ch(s, gn()); stack_(s); res(s, "Opp's upkeep trigger resolved"); all(s); bless(s);
  },
  'R8b-063'() {
    const s = new S('R8b-063', [{ battlefield: ['Solemn Simulacrum', 'Lab Dragon', ...n(8, 'Mountain')], hand: ['Extinguisher Battleship'], library: ['Lab Relic'] }, { battlefield: ['Lab Shrine', 'Lab Ox'] }, { battlefield: ['Lab Bear'] }], T8);
    const eb = inz(s, 'Extinguisher Battleship', 'hand'), sh = bf(s, 'Lab Shrine', 1), dr = bf(s, 'Lab Dragon'); cast(s, eb, 0, n(8, 'Mountain')); lands(s); res(s, 'Battleship resolved', [[/target/i, see(s, sh), 0]]); ch(s, eb); stack_(s); if (s.snap?.pending) s.replies(); res(s, 'Battleship trigger resolved', [[/target/i, see(s, sh), 0]]); zones(s, 'graveyard'); boards(s); stack_(s); res(s, 'Solemn trigger resolved', [[/draw/i, true, 0]]); zone(s, 'hand');
    use(s, eb, kw('station'), 0, [], [[/station|tap/i, these(s, dr), 0]]); s.show('stationed'); res(s, 'station resolved'); ch(s, eb); ch(s, dr); next(s, 'beginning_of_combat'); tryAtt(s, 'the Battleship attacks Opp', [[eb, 1]]); zones(s, 'graveyard');
  },
  'R8b-067'() {
    const s = new S('R8b-067', [{ battlefield: ['Smothering Tithe', ...n(2, 'Plains')], hand: ['Wall of Omens'], library: ['Lab Rite'] }, { battlefield: n(4, 'Plains'), hand: ['Wall of Omens'], library: ['Lab Relic', 'Plains'] }], T8);
    cast(s, 'Wall of Omens', 0, n(2, 'Plains')); res(s, 'Wall resolved'); stack_(s); res(s, 'Wall trigger resolved'); stack_(s); zone(s, 'hand'); goto_(s, 9, 'draw'); stack_(s); zone(s, 'hand', 1); lands(s, 1); res(s, 'Tithe trigger resolved', [[/pay/i, payWith(s, 0, n(2, 'Plains')), 1]]); lands(s, 1); all(s); next(s, 'main1'); cast(s, 'Wall of Omens', 1, n(2, 'Plains')); lands(s, 1); res(s, "Opp's Wall resolved"); stack_(s); res(s, "Opp's Wall trigger resolved"); zone(s, 'hand', 1); stack_(s);
    attempt(s, 'Opp plays the Plains with the Tithe trigger on the stack', () => play_(s, inz(s, 'Plains', 'hand', 1), 'plays Plains')); res(s, 'Tithe trigger resolved', [[/pay/i, (q) => { s.note(`runner: Opp has no untapped mana source here; asked (${q.kind}): ${q.text}`); return q.kind === 'pay' ? s.payFor(q) : false; }, 1]]); all(s); play_(s, inz(s, 'Plains', 'hand', 1), 'plays Plains'); lands(s, 1); all(s);
  },
  'R8b-071'() {
    const s = new S('R8b-071', [{ battlefield: ['Dauthi Voidwalker', ...n(2, 'Swamp')], hand: ['Frantic Scapegoat', 'Lab Rite'] }, { battlefield: ['Island'], hand: ['Swan Song'] }, {}, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }], T8);
    const dv = bf(s, 'Dauthi Voidwalker'), sg = byHand(s, 'Frantic Scapegoat'), lr = inz(s, 'Lab Rite', 'hand'), ss = inz(s, 'Swan Song', 'hand', 1); resAll(s, 'before the play: the Scapegoat suspects itself'); ch(s, sg); say(s, 'the Scapegoat stands for one of an earlier turn'); cast(s, lr, 0, n(2, 'Swamp')); cast(s, ss, 1, ['Island'], [[/target/i, s.snap?.stack.items[0]?.id ? [s.snap.stack.items[0].id] : 'Lab Rite', 1]]); s.show('Swan Song cast'); res(s, 'Swan Song resolved'); zones(s, 'graveyard'); zones(s, 'exile'); boards(s); stack_(s);
    const bi = tk(s, 'Bird')[0]; res(s, 'Scapegoat trigger resolved', [[/suspect/i, these(s, bi), 0]]); ch(s, bi); ch(s, sg); use(s, dv, other, 0, []); s.show('Voidwalker sacrificed'); zone(s, 'graveyard'); res(s, 'Voidwalker ability resolved', [[/choose|exile|card/i, these(s, ss), 0]]); offered(s, ss); costs(s, ss);
    cast(s, 'Lightning Bolt', 3, ['Mountain'], [[/target/i, 'p0', 3]]); s.show('Bolt cast'); cast(s, ss, 0, [], [[/target/i, 'Lightning Bolt', 0]], { free: true }, 'exile'); s.show('Swan Song cast by You'); lands(s); res(s, 'Swan Song resolved'); if (s.snap?.stack.items.length) down1(s, 'next resolved'); zones(s, 'graveyard'); zones(s, 'exile'); boards(s); lives(s);
  },
  'R8b-075'() {
    const s = new S('R8b-075', [{ battlefield: ['Bloodletter of Aclazotz', 'Twinflame Tyrant', ...n(2, 'Mountain')], hand: ['Lightning Bolt'] }, { battlefield: ['Lab Dragon'] }], T8);
    tapd(s, bf(s, 'Lab Dragon', 1)); att(s, [bf(s, 'Bloodletter of Aclazotz'), bf(s, 'Twinflame Tyrant')]); blk(s); dmg(s); goto_(s, 9, 'upkeep'); lives(s); cast(s, 'Lightning Bolt', 0, ['Mountain'], [[/target/i, 'p1', 0]]); res(s, 'Bolt resolved'); lives(s);
  },
  'R8b-079'() {
    const s = new S('R8b-079', [{ battlefield: ["Innkeeper's Talent", 'Lab Ox', ...n(3, 'Forest'), ...n(2, 'Swamp')], hand: ['Temple of Malady', 'Thickest in the Thicket'], library: ['Swamp', 'Lab Rite', 'Lab Relic', 'Lab Shrine'] }, { battlefield: ['Lab Dragon'] }], T8);
    const it = bf(s, "Innkeeper's Talent"), ox = bf(s, 'Lab Ox'), tm = inz(s, 'Temple of Malady', 'hand'), th = inz(s, 'Thickest in the Thicket', 'hand'); setLevel(s, it, 3); landNow(s, tm); s.show('Temple played'); res(s, 'scry resolved', [[/scry/i, sendDown, 0]]); lib(s, 0, 3); cast(s, th, 0, [...n(3, 'Forest'), ...n(2, 'Swamp')]); lands(s); res(s, 'Thickest resolved', [[/target/i, see(s, ox), 0]]); stack_(s); res(s, 'Thickest trigger resolved'); ch(s, ox);
    next(s, 'beginning_of_combat', [[/target/i, see(s, ox), 0]]); stack_(s); res(s, 'Talent trigger resolved'); all(s); ch(s, tm); next(s, 'end'); stack_(s); res(s, 'end step trigger resolved'); zone(s, 'hand'); lib(s, 0, 3);
  },
  'R8b-083'() {
    const s = new S('R8b-083', [{ battlefield: ['Ancient Brass Dragon', 'Captain Lannery Storm', ...n(2, 'Mountain'), 'Plains'], hand: ['Windcrag Siege'], graveyard: ['Tireless Tracker'] }, { graveyard: ['Etali, Primal Storm'] }, {}, {}], T8);
    const bd = bf(s, 'Ancient Brass Dragon'), ls = bf(s, 'Captain Lannery Storm'), ws = inz(s, 'Windcrag Siege', 'hand'), et = inz(s, 'Etali, Primal Storm', 'graveyard', 1), tt = inz(s, 'Tireless Tracker', 'graveyard'); say(s, 'the third land, "any", is a second Mountain'); cast(s, ws, 0, [...n(2, 'Mountain'), 'Plains']); stack_(s); res(s, 'Siege resolved', [[/Mardu|choose/i, pick(s, /Mardu/), 0]]); ch(s, ws); stack_(s);
    att(s, [bd, ls]); stack_(s); down1(s, 'attack trigger resolved'); all(s); dice(s, 9); blk(s); dmg(s); stack_(s); down1(s, 'damage trigger resolved', [[/target|graveyard/i, these(s, et, tt), 0, true]]); ch(s, et); ch(s, tt); combat(s); all(s); lives(s);
  },
  'R8b-087'() {
    const s = new S('R8b-087', [{ battlefield: ['Culling Dais', ...n(6, 'Forest')], hand: ['Solid Ground'], library: ['Lab Relic'] }, {}], T8);
    const F = src(s, 'Forest'), cd = bf(s, 'Culling Dais'); s.note('runner: the six Forests are F1 to F6 in the order of the board; F6 is the last one'); cast(s, 'Solid Ground', 0, F.slice(0, 4)); res(s, 'Solid Ground resolved', [[/target|earthbend/i, these(s, F[5]), 0]]); stack_(s); res(s, 'Solid Ground trigger resolved'); ch(s, F[5], 'F6'); use(s, cd, says(/"tap"/), 0, [], [[/sacrifice/i, these(s, F[5]), 0]]); s.show('Dais activated'); stack_(s); s.note(`runner: F6 is in ${s.zoneOf(F[5])}`);
    res(s, 'top resolved'); ch(s, F[5], 'F6'); ch(s, cd); stack_(s); res(s, 'next resolved'); ch(s, cd); use(s, cd, says(/draw/i), 0, [F[4]]); s.show('Dais sacrificed'); lands(s); zone(s, 'graveyard'); res(s, 'draw ability resolved'); zone(s, 'hand'); cntHands(s);
  },
  'R8b-091'() {
    const s = new S('R8b-091', [{ battlefield: ['Barbarian Ring', ...n(3, 'Mountain')], hand: ['Furnace of Rath', 'Lightning Bolt'], graveyard: n(6, 'Forest'), library: ['Lab Relic', 'Lab Shrine'] }, {}], T8);
    const br = bf(s, 'Barbarian Ring'), th = says(/"sacrifice/); abs(s, br); use(s, br, mana, 0, []); lives(s); tapFor(s, src(s, 'Mountain')); cast(s, 'Furnace of Rath', 0, []); lands(s); float(s); lives(s); res(s, 'Furnace resolved'); goto_(s, 10, 'main1'); zone(s, 'graveyard'); zone(s, 'hand'); attempt(s, 'the threshold ability with six cards in the graveyard', () => use(s, br, th, 0, ['Mountain'], [[/target/i, 'p1', 0]])); use(s, br, mana, 0, []); lives(s); float(s);
    cast(s, 'Lightning Bolt', 0, [], [[/target/i, 'p1', 0]]); float(s); res(s, 'Bolt resolved'); lives(s); zone(s, 'graveyard'); goto_(s, 12, 'main1'); lands(s); use(s, br, th, 0, ['Mountain'], [[/target/i, 'p1', 0]]); s.show('threshold ability activated'); zone(s, 'graveyard'); lands(s); lives(s); res(s, 'threshold ability resolved'); lives(s);
  },
  'R8b-095'() {
    const s = new S('R8b-095', [{ battlefield: ['Adeline, Resplendent Cathar', 'Kitt Kanto, Mayhem Diva', 'Emmara, Soul of the Accord'] }, {}], T8);
    const ci = plainToken(s, 'Citizen', ['G', 'W'], 1, 1), ad = bf(s, 'Adeline, Resplendent Cathar'), em = bf(s, 'Emmara, Soul of the Accord'); s.note('runner: the Citizen is there by hand this turn; it stands for one of an earlier turn'); ch(s, ad); next(s, 'beginning_of_combat'); stack_(s); order(s, /Kitt|\+2\/\+2|goad/i, /Emmara|Soldier/i); res(s, 'Kitt Kanto trigger resolved', [[/tap/i, these(s, em, ci), 0], [/target/i, see(s, ad), 0]]); stack_(s); all(s);
    res(s, 'first of the two resolved'); all(s); stack_(s); if (s.snap?.pending) s.replies(); res(s, 'second resolved', [[/target/i, see(s, ad), 0]]); ch(s, ad); att(s, [ad]); ch(s, ad); stack_(s); res(s, 'Adeline trigger resolved'); all(s); combat(s); blk(s); dmg(s); ch(s, ad);
  },
  'R8b-099'() {
    const s = new S('R8b-099', [{ battlefield: ['Rain of Riches', ...n(5, 'Mountain')], hand: ['Nalfeshnee'], library: ['Forest', 'Mountain', 'Double Major', 'Lab Relic', 'Lab Shrine'] }, {}], T8);
    token(s, 'Treasure', 2); const na = inz(s, 'Nalfeshnee', 'hand'), tr = treas(s), dm = inz(s, 'Double Major', 'library'); cast(s, na, 0, [...n(5, 'Mountain'), `${tr[0]}:R`]); s.show('Nalfeshnee cast'); stack_(s); lands(s); res(s, 'cascade resolved', [[/cascade/i, these(s, dm), 0], [/target/i, spell(s, 'Nalfeshnee'), 0]]); stack_(s); zone(s, 'exile'); lib(s); all(s);
    s.note(`runner: Double Major is in ${s.zoneOf(dm) ?? 'no zone (on the stack)'}`); down1(s, 'resolved', [], () => all(s)); zone(s, 'graveyard'); many(s, 'Nalfeshnee'); next(s, 'end'); stack_(s); resAll(s, 'end step'); goto_(s, 9, 'upkeep'); many(s, 'Nalfeshnee');
  },
  'R8b-103'() {
    const s = new S('R8b-103', [{ battlefield: ['Timberwatch Elf', 'Dwynen, Gilt-Leaf Daen', 'Lab Elf', 'Elderfang Venom'] }, { battlefield: ['Lab Dragon', 'Lab Elf', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const tw = bf(s, 'Timberwatch Elf'), dw = bf(s, 'Dwynen, Gilt-Leaf Daen'), el = bf(s, 'Lab Elf'), dr = bf(s, 'Lab Dragon', 1); att(s, [dw, el]); stack_(s); ch(s, el); res(s, 'Dwynen trigger resolved'); lives(s); blk(s, [[dr, el]]); use(s, tw, other, 0, [], [[/target/i, see(s, el), 0]]); s.show('Timberwatch activated'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, dw, 1]]); res(s, 'Kill resolved'); lives(s); stack_(s); ch(s, el); res(s, 'Venom trigger resolved'); lives(s); res(s, 'Timberwatch ability resolved'); ch(s, el); dmg(s); boards(s); zones(s, 'graveyard'); stack_(s); res(s, 'Venom trigger resolved'); lives(s);
  },
  'R8b-107'() {
    const s = new S('R8b-107', [{ battlefield: ['Summon: Titan', "Sazh's Chocobo", 'Hearthhull, the Worldseed', 'Forest'], graveyard: ['Mountain', 'Swamp', 'Forest'], library: ['Lab Relic', 'Lab Rite', 'Lab Shrine'] }, {}, {}, {}], T8);
    const ti = bf(s, 'Summon: Titan'), sc = bf(s, "Sazh's Chocobo"), hh = bf(s, 'Hearthhull, the Worldseed'), f0 = bf(s, 'Forest'), mo = inz(s, 'Mountain', 'graveyard'); counters(s, ti, 'lore', 1 - (s.t.cards[ti].counters.lore ?? 0)); ch(s, hh); fromEnd(s, 8, 0, 'main1'); ch(s, ti); stack_(s); res(s, 'chapter II resolved'); lands(s); stack_(s); down1(s, 'landfall resolved', [], () => ch(s, sc)); lives(s);
    for (const [i, w] of [[ti, 'the Titan'], [sc, 'the Chocobo']]) { use(s, hh, kw('station'), 0, [], [[/station|tap/i, these(s, i), 0]]); res(s, `station by ${w} resolved`); ch(s, hh); ch(s, i); } att(s, [hh]); ch(s, hh); blk(s); dmg(s); ch(s, hh); next(s, 'main2'); cntHands(s); use(s, hh, says(/draw/i), 0, [f0], [[/sacrifice/i, these(s, mo), 0]]); s.show('Hearthhull activated'); ch(s, hh); lands(s); stack_(s); lives(s); down1(s, 'resolved', [], () => { lives(s); cntHands(s); }); drops(s); zone(s, 'hand');
  },
  'R8b-111'() {
    const s = new S('R8b-111', [{ battlefield: ['Grim Hireling', 'Captain Lannery Storm', 'Swamp'] }, { battlefield: ['Lab Dragon'] }, {}], T8);
    const gh = bf(s, 'Grim Hireling'), ls = bf(s, 'Captain Lannery Storm'), dr = bf(s, 'Lab Dragon', 1); tapd(s, dr); att(s, [[ls, 1], [gh, 2]]); stack_(s); res(s, 'Lannery Storm trigger resolved'); all(s); blk(s); dmg(s); stack_(s); down1(s, 'Hireling trigger resolved'); s.note(`runner: ${treas(s).length} Treasures`); next(s, 'main2'); use(s, gh, other, 0, ['Swamp'], [[/sacrifice|how many|X/, (q) => (q.kind === 'number' ? 5 : q.kind === 'may' ? true : these(s, ...treas(s))(q)), 0, true], [/target/i, see(s, dr), 0]], { x: 5 }); s.show('Hireling activated'); lands(s); all(s); stack_(s); topOf(s);
    down1(s, 'resolved', [], () => { ch(s, ls); ch(s, dr); }); ch(s, dr); zones(s, 'graveyard');
  },
  'R8b-115'() {
    const s = new S('R8b-115', [{ battlefield: ['Lathliss, Dragon Queen', 'Dragonspeaker Shaman', ...n(5, 'Mountain')], hand: ['Scourge of Valkas'] }, {}], T8);
    const la = bf(s, 'Lathliss, Dragon Queen'), sv = inz(s, 'Scourge of Valkas', 'hand'); costs(s, sv); cast(s, sv, 0, n(3, 'Mountain')); lands(s); order(s, /^Scourge/, /^Lathliss/); res(s, 'Scourge resolved', [[/target/i, see(s, 'p1'), 0]]); stack_(s); res(s, 'Lathliss trigger resolved', [[/target/i, see(s, 'p1'), 0]]); all(s); stack_(s); topOf(s); lives(s); down1(s, 'damage trigger resolved', [[/target/i, 'p1', 0]], () => lives(s)); use(s, la, other, 0, n(2, 'Mountain')); res(s, 'pump resolved'); all(s); lands(s); att(s, [la]); blk(s); dmg(s);
  },
  'R8b-119'() {
    const s = new S('R8b-119', [{ battlefield: ['Etali, Primal Storm'], library: ['Chaos Defiler', 'Lab Relic'] }, { battlefield: ['Slippery Bogbonder', 'Forest'], library: ['Explore'] }], T8);
    const et = bf(s, 'Etali, Primal Storm'), cd = libTop(s), ex = libTop(s, 1), sb = bf(s, 'Slippery Bogbonder', 1); let turnNo = 0; const pickIt = (q) => { s.note(`runner: asked (${q.kind}): ${q.text}`); if (q.kind === 'may') return true; if (q.kind === 'order_items') { const r = (l) => (/Defiler/.test(l) ? 0 : 1); return [...q.items].sort((a, b) => r(a.label) - r(b.label)).map((i) => i.id); } const l = q.among ?? q.cards ?? []; if (q.max > 1 && l.includes(cd) && l.includes(ex)) return [cd, ex]; const w = [cd, ex].filter((i) => l.includes(i)); turnNo++; return w.slice(0, 1); };
    att(s, [et]); stack_(s); res(s, 'Etali trigger resolved', [[/cast/i, pickIt, 0, true]]); stack_(s); zones(s, 'exile'); lands(s); res(s, 'top spell resolved'); stack_(s); zone(s, 'hand'); zones(s, 'graveyard'); drops(s); res(s, 'next spell resolved'); ch(s, cd); combat(s); stack_(s); res(s, 'Defiler trigger resolved', [[/choose|permanent|destroy/i, see(s, sb), 0]]); ch(s, sb); zones(s, 'graveyard'); lands(s, 1); blk(s); dmg(s);
  },
  'R8b-123'() {
    const s = new S('R8b-123', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ["Innkeeper's Talent", ...n(2, 'Swamp'), ...n(2, 'Forest')] }, { battlefield: n(3, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const sk = cmd(s), it = bf(s, "Innkeeper's Talent"); setLevel(s, it, 3); next(s, 'beginning_of_combat', [[/target/i, see(s, sk), 0]]); stack_(s); res(s, 'Talent trigger resolved'); ch(s, sk); att(s, [sk]); blk(s); dmg(s); people(s); res(s, 'Skullbriar trigger resolved'); ch(s, sk); next(s, 'main2'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, sk, 1]]); s.show('Kill cast'); stack_(s); res(s, 'ward trigger resolved', [[/pay|ward/i, payWith(s, 0, ['Swamp']), 1]]); lands(s, 1); stack_(s);
    res(s, 'Kill resolved', [[/command zone/i, true, 0]]); zone(s, 'command'); zone(s, 'graveyard'); costs(s, sk); cast(s, sk, 0, [...n(2, 'Swamp'), ...n(2, 'Forest')], [], {}, 'command'); s.show('Skullbriar cast'); lands(s); res(s, 'Skullbriar resolved'); ch(s, sk); people(s);
  },
  'R8b-127'() {
    const s = new S('R8b-127', [{ command: ['Aerid Konstrari'], battlefield: ['Kediss, Emberclaw Familiar', ...n(6, 'Forest')] }, {}, {}, {}], T8);
    const ae = cmd(s), ke = bf(s, 'Kediss, Emberclaw Familiar'); token(s, 'Heartwood', 1); s.note(`runner: ${perms(s, 'Heartwood').length} Heartwood token(s)`); att(s, [ae, ke]); blk(s); use(s, ae, other, 0, n(6, 'Forest')); lands(s); res(s, 'Aerid ability resolved'); all(s); dmg(s); people(s); stack_(s); topOf(s); res(s, 'Kediss trigger resolved'); lives(s); people(s); stack_(s);
  },
  'R8b-131'() {
    const s = new S('R8b-131', [{ battlefield: ['Kaalia of the Vast'], hand: ['Rune-Scarred Demon'], library: ['Master of Cruelties', ...n(6, 'Swamp')] }, {}, {}, {}], T8);
    trimLib(s, 0, 7); const ka = bf(s, 'Kaalia of the Vast'), rd = inz(s, 'Rune-Scarred Demon', 'hand'), mc = inz(s, 'Master of Cruelties', 'library'); att(s, [ka]); stack_(s); res(s, 'Kaalia trigger resolved', [[/put|hand|battlefield/i, these(s, rd), 0]]); ch(s, rd); combat(s); stack_(s); res(s, 'Demon trigger resolved', [[/search/i, these(s, mc), 0]]); zone(s, 'hand'); blk(s); dmg(s); goto_(s, 12, 'main1'); zone(s, 'hand'); att(s, [ka]); res(s, 'Kaalia trigger resolved', [[/put|hand|battlefield/i, these(s, mc), 0]]); ch(s, mc); combat(s); lives(s);
    blk(s); stack_(s); res(s, 'Master of Cruelties trigger resolved'); lives(s); dmg(s); lives(s); if (s.t.step !== 'main2' && !s.t.players[1].lost) dmg(s); lost(s); people(s);
  },
  'R8b-135'() {
    const s = new S('R8b-135', [{ battlefield: ['Contaminant Grafter', 'Fynn, the Fangbearer', ...n(2, 'Forest')], hand: ['Heroic Intervention', 'Forest'], library: ['Lab Relic'] }, { battlefield: n(2, 'Swamp'), hand: ['Lab Kill'] }], T8);
    const cg = bf(s, 'Contaminant Grafter'), fy = bf(s, 'Fynn, the Fangbearer'), fo = inz(s, 'Forest', 'hand'); att(s, [cg, fy]); blk(s); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, fy, 1]]); cast(s, 'Heroic Intervention', 0, n(2, 'Forest')); res(s, 'Intervention resolved'); ch(s, fy); res(s, 'Kill leaves the stack'); ch(s, fy); zones(s, 'graveyard'); order(s, /proliferate|Grafter/i, /Fynn/i); dmg(s); people(s); stack_(s); res(s, 'first trigger resolved'); people(s);
    res(s, 'second trigger resolved', [[/proliferate/i, see(s, 'p1'), 0]]); people(s); ch(s, cg); next(s, 'end'); stack_(s); res(s, 'end step trigger resolved', [[/put|land/i, these(s, fo), 0]]); zone(s, 'hand'); lands(s); drops(s);
  },
  'R8b-139'() {
    const s = new S('R8b-139', [{ battlefield: ['Odric, Master Tactician', 'Lightning, Army of One', 'Lab Bear', 'Lab Ox'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Ox'] }, {}], T8);
    const od = bf(s, 'Odric, Master Tactician'), li = bf(s, 'Lightning, Army of One'), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox'), dr = bf(s, 'Lab Dragon', 1), co = bf(s, 'Lab Ox', 2); att(s, [od, li, be, ox]); stack_(s); res(s, 'Odric trigger resolved'); const was = s.t; s.note('runner: first a look at who is asked about the blocks, with none handed in; the table is put back afterwards'); down(s); up(s, [0]); s.act({ kind: 'advance', seat: 0, until: 'declare_blockers' }, 'goes to the blocks without naming any'); if (s.snap?.pending) s.note(`runner: ${nm(s, s.snap.pending.seat)} is asked`); s.t = was; s.lastStack = ''; s.note('runner: the table is put back');
    blk(s); dmg(s); stack_(s); res(s, 'Lightning trigger resolved'); lives(s); dmg(s); goto_(s, 10, 'main1'); lives(s); att(s, [co], 1); blk(s); dmg(s);
  },
  'R8b-143'() {
    const s = new S('R8b-143', [{ battlefield: [...n(5, 'Forest'), ...n(4, 'Mountain')], hand: ['Kozilek, the Broken Reality', 'Pinnacle Monk', 'Origin of Metalbending', 'Forest'], library: ['Lab Relic', 'Lab Shrine', 'Lab Rite'] }, { battlefield: ['Lab Dragon'] }], T8);
    const ko = inz(s, 'Kozilek, the Broken Reality', 'hand'), pm = inz(s, 'Pinnacle Monk', 'hand'), om = inz(s, 'Origin of Metalbending', 'hand'), fo = inz(s, 'Forest', 'hand'), dr = bf(s, 'Lab Dragon', 1); cast(s, ko, 0, [...n(5, 'Forest'), ...n(4, 'Mountain')], [[/target/i, see(s, 'p0'), 0]]); s.show('Kozilek cast'); stack_(s); res(s, 'cast trigger resolved', [[/manifest/i, oneOf(s, pm, fo), 0, true]]); ch(s, pm); ch(s, fo); zone(s, 'hand'); stack_(s); res(s, 'Kozilek resolved'); [ko, pm, fo].forEach((i) => ch(s, i)); seenBy(s, pm, 1);
    goto_(s, 10, 'main1'); zone(s, 'hand'); att(s, [pm]); blk(s, [[dr, pm]]); cast(s, om, 0, n(2, 'Forest'), [[/choose|mode/i, md(s, 1), 0], [/target/i, see(s, pm), 0]]); s.show('Origin cast'); topOf(s); stack_(s); res(s, 'Origin resolved'); ch(s, pm); dmg(s); ch(s, pm); ch(s, dr); next(s, 'main2'); ch(s, pm); faceUp(s, pm, 0, [...n(4, 'Mountain'), 'Forest']); s.show('Monk face up'); ch(s, pm); lands(s); stack_(s); attempt(s, 'the manifested Forest is turned face up', () => faceUp(s, fo, 0, []));
    goto_(s, 11, 'upkeep'); ch(s, pm); ch(s, fo); zone(s, 'graveyard'); zone(s, 'hand');
  },
  'R8b-147'() {
    const s = new S('R8b-147', [{ battlefield: ['Goreclaw, Terror of Qal Sisma', 'Lab Ox', 'Lab Dragon', ...n(2, 'Forest')], hand: ['Heroic Intervention'] }, { battlefield: ['Lab Dragon', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const go = bf(s, 'Goreclaw, Terror of Qal Sisma'), ox = bf(s, 'Lab Ox'), dr = bf(s, 'Lab Dragon'), od = bf(s, 'Lab Dragon', 1), hi = inz(s, 'Heroic Intervention', 'hand'); att(s, [go, ox, dr]); stack_(s); res(s, 'Goreclaw trigger resolved'); [go, ox, dr].forEach((i) => ch(s, i)); blk(s, [[od, go]]); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, dr, 1]]); costs(s, hi); cast(s, hi, 0, n(2, 'Forest')); lands(s); res(s, 'Intervention resolved'); [go, ox, dr].forEach((i) => ch(s, i)); res(s, 'Kill leaves the stack'); ch(s, dr); zones(s, 'graveyard');
    dmg(s, [[/divide|assign|trample/i, (q) => { s.note(`runner: parts: ${q.parts?.map((p) => p.label).join(' | ')} preset ${q.preset?.join('/')}`); return q.kind === 'divide' ? q.parts.map((p) => (/Dragon/.test(p.label) ? q.total : 0)) : true; }, 0]]); boards(s); zones(s, 'graveyard');
  },
  'R8b-151'() {
    const s = new S('R8b-151', [{ battlefield: ['Evie Frye', 'Lab Ox', ...n(6, 'Island')], hand: ['Seasoned Cryomancer'], library: ['Island', 'Lab Rite', 'Lab Relic'] }, { battlefield: ['Lab Bear'] }], T8);
    const ev = bf(s, 'Evie Frye'), ox = bf(s, 'Lab Ox'), sc = inz(s, 'Seasoned Cryomancer', 'hand'), be = bf(s, 'Lab Bear', 1); use(s, ev, other, 0, ['Island']); s.show('Evie activated'); res(s, 'Evie ability resolved', [[/discard/i, these(s, sc), 0], [/target/i, see(s, ox), 0]]); stack_(s); topOf(s); zone(s, 'graveyard'); zone(s, 'hand'); use(s, sc, says(/exile/i), 0, n(5, 'Island')); s.show('Cryomancer activated'); lands(s); zone(s, 'exile'); zone(s, 'graveyard'); stack_(s); res(s, 'Cryomancer ability resolved'); zone(s, 'hand'); stack_(s); res(s, 'second Evie ability resolved');
    ch(s, ox); att(s, [ox]); tryBlk(s, 'Lab Bear blocks Lab Ox', [[be, ox]]); blk(s); dmg(s); ch(s, be);
  },
  'R8b-155'() {
    const s = new S('R8b-155', [{ command: ['Esika, God of the Tree'], battlefield: ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'], hand: ['Forest'], library: ['Lab Relic', 'Lab Rite', 'Lab Bear'] }, { battlefield: ['Island'], hand: ['Swan Song'] }, { battlefield: ['Island'], hand: ['Swan Song'] }, {}], T8);
    const es = s.t.players[0].zones.command[0]; costs(s, es, 0, { face: 1 }); cast(s, es, 0, ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'], [], { face: 1 }, 'command'); s.show('Bridge cast'); topOf(s); lands(s); cast(s, 'Swan Song', 1, ['Island'], [[/target/i, spell(s, s.snap?.stack.items[0]?.source.name ?? 'The Prismatic Bridge'), 1]]); s.show('Swan Song cast'); res(s, 'Swan Song resolved', [[/command zone/i, true, 0]]); zone(s, 'command'); zones(s, 'graveyard'); boards(s); s.note(`runner: casts from the command zone on record: ${JSON.stringify(s.t.players[0].commanderCasts)}`);
    goto_(s, 12, 'main1'); landNow(s, inz(s, 'Forest', 'hand')); costs(s, es); cast(s, es, 0, [...n(2, 'Forest'), 'Plains', 'Swamp', 'Mountain'], [], {}, 'command'); s.show('Esika cast'); topOf(s); lands(s); attempt(s, 'Swan Song by Cara on Esika', () => cast(s, 'Swan Song', 2, ['Island'], [[/target/i, spell(s, 'Esika, God of the Tree // The Prismatic Bridge'), 2]])); res(s, 'Esika resolved'); ch(s, es); all(s); zone(s, 'hand', 2); goto_(s, 16, 'upkeep'); stack_(s); all(s); s.show('the following upkeep');
  },
  'R8b-159'() {
    const s = new S('R8b-159', [{ battlefield: [...n(6, 'Forest'), ...n(2, 'Island')], hand: ['Rampaging Baloths', 'Double Major', 'Forest'] }, { battlefield: n(2, 'Island'), hand: ['Lab No'] }, {}, {}], T8);
    const rb = inz(s, 'Rampaging Baloths', 'hand'); cast(s, rb, 0, [...n(5, 'Forest'), 'Island']); s.show('Baloths cast'); cast(s, 'Double Major', 0, ['Forest', 'Island'], [[/target/i, spell(s, 'Rampaging Baloths'), 0]]); stack_(s); lands(s); res(s, 'Double Major resolved'); stack_(s); res(s, 'the copy resolved'); all(s); stack_(s); const tok = tk(s, 'Rampaging Baloths')[0]; ch(s, tok, 'the token'); cast(s, 'Lab No', 1, n(2, 'Island'), [[/target/i, spell(s, 'Rampaging Baloths'), 1]]); res(s, 'Lab No resolved'); zones(s, 'graveyard'); all(s); stack_(s);
    landNow(s, inz(s, 'Forest', 'hand')); stack_(s); down1(s, 'landfall resolved'); all(s); next(s, 'beginning_of_combat'); if (tok) tryAtt(s, 'the token attacks Opp', [[tok, 1]]);
  },
  'R8b-163'() {
    const s = new S('R8b-163', [{ battlefield: ['Fable of the Mirror-Breaker', 'Solemn Simulacrum', ...n(3, 'Mountain')], library: ['Lab Relic', 'Lab Rite', 'Lab Shrine', 'Lab Bear', 'Forest'] }, {}], T8);
    const fa = bf(s, 'Fable of the Mirror-Breaker'), so = bf(s, 'Solemn Simulacrum'); counters(s, fa, 'lore', 2 - (s.t.cards[fa].counters.lore ?? 0)); fromEnd(s, 8, 0, 'main1'); ch(s, fa); stack_(s); res(s, 'chapter III resolved'); ch(s, fa); zone(s, 'exile'); attempt(s, 'Reflection of Kiki-Jiki on the turn it came back', () => use(s, fa, other, 0, ['Mountain'], [[/target/i, see(s, so), 0]])); goto_(s, 10, 'main1'); ch(s, fa); use(s, fa, other, 0, ['Mountain'], [[/target/i, see(s, so), 0]]); s.show('Reflection activated'); lands(s); res(s, 'Reflection ability resolved');
    const tok = tk(s, 'Solemn Simulacrum')[0]; ch(s, tok, 'the token'); stack_(s); res(s, 'enters trigger resolved', [[/search|library/i, (q) => (q.among ? q.among.slice(0, 1) : true), 0, true]]); lands(s); att(s, [tok]); blk(s); dmg(s); next(s, 'end'); stack_(s); cntHands(s); down1(s, 'end step resolved', [[/draw/i, true, 0]], () => cntHands(s)); all(s); zone(s, 'graveyard');
  },
  'R8b-167'() {
    const s = new S('R8b-167', [{ battlefield: ["Calix, Destiny's Hand", ...n(3, 'Island'), 'Forest'], hand: ['Fear of Impostors', 'Otawara, Soaring City'], library: ['Lab Relic'] }, { battlefield: [...n(6, 'Mountain'), ...n(2, 'Swamp')], hand: ['Lab Dragon', 'Lab Kill'], library: ['Swamp', 'Lab Ox', 'Forest'] }], T8);
    const ca = bf(s, "Calix, Destiny's Hand"), fe = inz(s, 'Fear of Impostors', 'hand'), ot = inz(s, 'Otawara, Soaring City', 'hand'), ox = inz(s, 'Lab Ox', 'library', 1); counters(s, ca, 'loyalty', 4 - (s.t.cards[ca].counters.loyalty ?? 0)); fromEnd(s, 9, 1, 'main1'); say(s, 'Opp drew a Swamp in the draw step; the library of Opp now begins with Lab Ox and Forest'); lib(s, 1, 3); cast(s, 'Lab Dragon', 1, n(6, 'Mountain')); cast(s, fe, 0, [...n(2, 'Island'), 'Forest']); lands(s); res(s, 'Fear resolved', [[/target/i, spell(s, 'Lab Dragon'), 0]]); stack_(s); ch(s, fe);
    res(s, 'Fear trigger resolved', [[/manifest|dread|face down|battlefield/i, these(s, ox), 1]]); zones(s, 'graveyard'); ch(s, ox); seenBy(s, ox, 0); lib(s, 1, 2); goto_(s, 10, 'main1'); use(s, ca, loy(-3), 0, [], [[/creature or enchantment|don't control/i, these(s, ox), 0], [/target/i, these(s, fe), 0]]); s.show('Calix activated'); ch(s, ca); topOf(s); res(s, 'Calix ability resolved'); zones(s, 'exile'); s.note(`runner: the exiled card is ${s.t.cards[ox].faceDown ? 'face down' : 'face up'}`); seenBy(s, ox, 0);
    goto_(s, 11, 'main1'); cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, fe, 1]]); lands(s); use(s, ot, says(/discard/i), 0, [...n(3, 'Island'), 'Forest'], [[/target/i, see(s, fe), 0]]); s.show('Otawara channelled'); lands(s); zone(s, 'graveyard'); stack_(s); res(s, 'channel resolved'); zone(s, 'hand'); ch(s, ox); stack_(s); res(s, 'Kill leaves the stack'); zones(s, 'graveyard'); zones(s, 'exile'); boards(s); ch(s, ox);
  },
  'R8b-171'() {
    const s = new S('R8b-171', [{ battlefield: ['Forest'], hand: ['Fell the Profane', 'Abrupt Decay'] }, { battlefield: ['Tireless Tracker', 'Swamp', 'Forest', 'Mountain', ...n(2, 'Island')], hand: ['Lab No', 'Abrupt Decay'] }], T8);
    const fm = inz(s, 'Fell the Profane', 'hand'), ad = inz(s, 'Abrupt Decay', 'hand'), oa = inz(s, 'Abrupt Decay', 'hand', 1), tt = bf(s, 'Tireless Tracker', 1); say(s, 'the third land of Opp, "any", is a Mountain; two Islands are there for Lab No'); W(s, [[/life/i, true, 0]], () => s.land(fm, 0, 1)); s.show('Fell Mire played'); lives(s); ch(s, fm); drops(s); cast(s, ad, 0, [fm, 'Forest'], [[/target/i, see(s, tt), 0]]); lands(s); cast(s, 'Lab No', 1, n(2, 'Island'), [[/target/i, spell(s, 'Abrupt Decay'), 1]]); s.show('Lab No cast'); res(s, 'Lab No resolved'); stack_(s); zones(s, 'graveyard'); res(s, 'Decay resolved'); zones(s, 'graveyard'); ch(s, tt);
    lands(s, 1); attempt(s, "Opp's Abrupt Decay on Fell Mire", () => cast(s, oa, 1, ['Swamp', 'Forest'], [[/target/i, these(s, fm), 1]])); zone(s, 'hand', 1); lands(s);
  },
  'R8b-175'() {
    const B = 'Dr. Leonard "Bones" McCoy', s = new S('R8b-175', [{ battlefield: [B, 'Tempestra, Dame of Games', 'Solemn Simulacrum', ...n(3, 'Mountain')], library: ['Lab Rite'] }, {}, {}], T8);
    const mc = bf(s, B), te = bf(s, 'Tempestra, Dame of Games'), so = bf(s, 'Solemn Simulacrum'); use(s, te, other, 0, n(3, 'Mountain'), [[/target/i, see(s, mc), 0], [/sacrifice/i, these(s, so), 0]]); s.show('Tempestra activated'); lands(s); stack_(s); zone(s, 'graveyard'); res(s, 'Solemn trigger resolved', [[/draw/i, true, 0]]); zone(s, 'hand'); res(s, 'Tempestra ability resolved', [[/choose \d|mode/i, md(s, 0), 0]]); many(s, B); stack_(s); topOf(s);
    if (s.snap?.stack.items.length) res(s, 'enters trigger resolved', [[/target/i, these(s, so), 0]]); zone(s, 'hand'); zone(s, 'graveyard'); next(s, 'end'); stack_(s); res(s, 'delayed trigger resolved'); all(s); zones(s, 'graveyard'); ch(s, mc);
  },
  'R8b-179'() {
    const s = new S('R8b-179', [{ battlefield: ['Goreclaw, Terror of Qal Sisma', ...n(5, 'Forest')], hand: ['Bala Ged Recovery'], graveyard: ['Roaming Throne', 'Lab Rite'] }, {}, {}, {}], T8);
    const go = bf(s, 'Goreclaw, Terror of Qal Sisma'), rt = inz(s, 'Roaming Throne', 'graveyard'), bg = inz(s, 'Bala Ged Recovery', 'hand'); cast(s, bg, 0, n(3, 'Forest'), [[/target/i, see(s, rt), 0]]); lands(s); res(s, 'Recovery resolved'); zone(s, 'hand'); zone(s, 'graveyard'); costs(s, rt); cast(s, rt, 0, n(2, 'Forest')); lands(s); topOf(s); res(s, 'Throne resolved', [[/type/i, word(s, 'Bear'), 0]]); ch(s, rt); stack_(s); next(s, 'beginning_of_combat'); tryAtt(s, 'Roaming Throne attacks Opp', [[rt, 1]]); att(s, [go]); stack_(s); down1(s, 'attack trigger resolved', [], () => { ch(s, go); ch(s, rt); }); blk(s); dmg(s);
  },
  'R8b-183'() {
    const s = new S('R8b-183', [{ battlefield: ['Shifting Woodland', ...n(3, 'Forest'), 'Swamp'], graveyard: ['Soul of Windgrace', 'Lab Relic', 'Lab Rite', 'Mountain'], library: ['Lab Shrine'] }, { battlefield: n(2, 'Swamp'), hand: ['Baleful Mastery'] }], T8);
    const sw = bf(s, 'Shifting Woodland'), sg = inz(s, 'Soul of Windgrace', 'graveyard'), mo = inz(s, 'Mountain', 'graveyard'), bm = inz(s, 'Baleful Mastery', 'hand', 1); use(s, sw, says(/copy/i), 0, [...n(3, 'Forest'), 'Swamp'], [[/target/i, see(s, sg), 0]]); s.show('Woodland activated'); lands(s); res(s, 'Woodland ability resolved'); ch(s, sw); stack_(s); att(s, [sw]); stack_(s); costs(s, bm, 1); const how = otherWay(s, bm, 1); cast(s, bm, 1, n(2, 'Swamp'), [[/target/i, see(s, sw), 1]], how); s.show('Mastery cast'); lands(s, 1); zone(s, 'hand');
    res(s, 'Mastery resolved', [[/opponent|draw/i, see(s, 'p0'), 1]]); zone(s, 'hand'); zones(s, 'exile'); zone(s, 'graveyard'); s.note(`runner: the exiled card reads ${s.t.cards[sw].copyOf ? `as a copy of ${s.t.defs[s.t.cards[sw].copyOf]?.name}` : 'as itself'}`); stack_(s); res(s, 'attack trigger resolved', [[/land|graveyard/i, these(s, mo), 0, true]]); ch(s, mo); lands(s); combat(s); if (s.t.step === 'declare_attackers') { next(s, 'main2'); } lives(s);
  },
  'R8b-187'() {
    const s = new S('R8b-187', [{ battlefield: ['Emperor of Bones', 'The Irencrag', ...n(5, 'Swamp')], graveyard: ['Lathliss, Dragon Queen'] }, {}], T8);
    const eb = bf(s, 'Emperor of Bones'), ir = bf(s, 'The Irencrag'), la = inz(s, 'Lathliss, Dragon Queen', 'graveyard'); next(s, 'beginning_of_combat', [[/target/i, see(s, la), 0]]); stack_(s); res(s, 'Emperor trigger resolved', [[/target/i, see(s, la), 0]]); zone(s, 'exile'); use(s, eb, says(/adapt/i), 0, n(2, 'Swamp')); lands(s); res(s, 'adapt resolved'); ch(s, eb); stack_(s); res(s, 'counter trigger resolved', [[/exiled|creature card/i, these(s, la), 0]]); ch(s, la); stack_(s); all(s); res(s, 'Irencrag trigger resolved', [[/become|Everflame|Irencrag/i, true, 0]]); ch(s, ir); abs(s, ir); attempt(s, 'the former Irencrag for {C}', () => use(s, ir, mana, 0, []));
    attempt(s, 'equip in the beginning of combat', () => use(s, ir, kw('equip'), 0, n(3, 'Swamp'), [[/target/i, eb, 0]])); att(s, [la]); blk(s); dmg(s); next(s, 'main2'); use(s, ir, kw('equip'), 0, n(3, 'Swamp'), [[/target/i, see(s, eb), 0]]); res(s, 'equip resolved'); ch(s, eb); next(s, 'end'); stack_(s); res(s, 'delayed trigger resolved'); ch(s, la); zone(s, 'exile'); zone(s, 'graveyard'); goto_(s, 9, 'upkeep'); ch(s, ir); ch(s, eb);
  },
  'R8b-191'() {
    const s = new S('R8b-191', [{ battlefield: ['Dauthi Voidwalker', 'Karlach, Fury of Avernus', 'Island', 'Swamp'], hand: ["Yuriko, the Tiger's Shadow"], library: ['Rune-Scarred Demon', 'Lab Relic'] }, {}, {}], T8);
    const dv = bf(s, 'Dauthi Voidwalker'), ka = bf(s, 'Karlach, Fury of Avernus'), yu = inz(s, "Yuriko, the Tiger's Shadow", 'hand'); att(s, [dv, ka]); stack_(s); res(s, 'Karlach trigger resolved'); [dv, ka].forEach((i) => ch(s, i)); combat(s); blk(s); use(s, yu, says(/ninjutsu|unblocked/i), 0, ['Island', 'Swamp'], [[/return|unblocked/i, these(s, dv), 0]]); s.show('ninjutsu activated'); zone(s, 'hand'); lands(s); stack_(s); res(s, 'ninjutsu resolved'); ch(s, yu); ch(s, ka); combat(s);
    dmg(s); dmg(s); stack_(s); lib(s, 0, 2); res(s, 'Yuriko trigger resolved'); lives(s); zone(s, 'hand'); lib(s, 0, 2); next(s, 'beginning_of_combat'); [ka, yu].forEach((i) => ch(s, i)); tryAtt(s, 'Karlach and Yuriko attack Cara', [[ka, 2], [yu, 2]]); att(s, [[ka, 2]]); stack_(s); blk(s); dmg(s); if (s.t.step === 'combat_damage' && s.snap?.overlay.combat) dmg(s); lives(s); s.note('runner: on, one step at a time, to the end step'); for (let i = 0; i < 6 && s.t.turn === 8 && s.t.step !== 'end'; i++) { around(s); who(s); }
  },
  'R8b-195'() {
    const s = new S('R8b-195', [{ command: ['Toph, the First Metalbender'], battlefield: [...n(3, 'Forest'), ...n(2, 'Mountain'), 'Plains'], hand: ['Annie Joins Up', 'Explore', 'Forest'], library: ['Plains'] }, { battlefield: ['Lab Dragon'] }, {}, {}], T8);
    const to = cmd(s), nf = inz(s, 'Forest', 'hand'), np = libTop(s), aj = inz(s, 'Annie Joins Up', 'hand'), dr = bf(s, 'Lab Dragon', 1); cast(s, 'Explore', 0, ['Mountain', 'Forest']); res(s, 'Explore resolved'); zone(s, 'hand'); drops(s); landNow(s, nf); landNow(s, np); drops(s); lands(s); cast(s, aj, 0, ['Mountain', 'Plains', ...src(s, 'Forest').filter((i) => i !== nf).slice(0, 2)]); lands(s); res(s, 'Annie Joins Up resolved', [[/target/i, see(s, dr), 0]]); stack_(s); down1(s, 'its trigger resolved'); ch(s, dr); zones(s, 'graveyard');
    next(s, 'end', [[/target|earthbend/i, these(s, nf), 0], [/target|earthbend/i, these(s, np), 0]]); stack_(s); down1(s, 'end step trigger resolved', [], () => { ch(s, nf, 'the new Forest'); ch(s, np, 'the new Plains'); }); tapFor(s, [nf, np]); ch(s, to);
  },
  'R8b-199'() {
    const s = new S('R8b-199', [{ battlefield: ['Lab Bear', ...n(7, 'Plains'), 'Mountain'], hand: ['Elesh Norn, Grand Cenobite', 'Lightning Bolt'] }, { battlefield: ['Solemn Simulacrum'], library: ['Lab Relic'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Elf', 'Lab Ox', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const en = inz(s, 'Elesh Norn, Grand Cenobite', 'hand'), dr = bf(s, 'Lab Dragon', 2); cast(s, en, 0, n(7, 'Plains')); lands(s); res(s, 'Elesh Norn resolved'); boards(s); zones(s, 'graveyard'); stack_(s); res(s, 'Solemn trigger resolved', [[/draw/i, true, 1]]); zone(s, 'hand', 1); cast(s, 'Lightning Bolt', 0, ['Mountain'], [[/target/i, dr, 0]]); res(s, 'Bolt resolved'); ch(s, dr); zones(s, 'graveyard'); cast(s, 'Lab Kill', 3, n(2, 'Swamp'), [[/target/i, en, 3]]); res(s, 'Kill resolved'); boards(s); zones(s, 'graveyard'); lives(s);
  },
  'R8b-203'() {
    const s = new S('R8b-203', [{ battlefield: ['Plains', 'Island', 'Forest', 'Temple of Enlightenment', 'Mosswort Bridge'], hand: ['Commander Spock'], library: ['Giant Space Amoeba', 'Lab Rite', 'Swamp'] }, { battlefield: ['Lab Ox'] }, {}], T8);
    const sp = inz(s, 'Commander Spock', 'hand'), am = libTop(s), ox = bf(s, 'Lab Ox', 1); let sw = null; cast(s, sp, 0, ['Plains', 'Island', 'Forest', 'Temple of Enlightenment', 'Mosswort Bridge']); lands(s); res(s, 'Spock resolved'); stack_(s); res(s, 'Spock trigger resolved', [[/cast/i, true, 0]]); stack_(s); zone(s, 'hand'); lib(s, 0, 3); lands(s); if (s.snap?.stack.items.length) res(s, 'Amoeba resolved'); ch(s, am);
    goto_(s, 11, 'main1'); zone(s, 'hand'); sw = libTop(s); lib(s, 0, 2); firstUp(s, /^Commander Spock/, /^Giant/); att(s, [[am, 1], [sp, 2]], 1, [[/target/i, see(s, ox), 0]]); stack_(s); res(s, 'Spock trigger resolved', [[/battlefield|put|land/i, true, 0]]); ch(s, sw); zone(s, 'hand'); lands(s); stack_(s); res(s, 'Amoeba trigger resolved', [[/target/i, see(s, ox), 0]]); ch(s, ox); many(s, 'Giant Space Amoeba'); tk(s, 'Giant Space Amoeba').forEach((i) => abs(s, i)); combat(s); blk(s); dmg(s);
  },
  'R8b-207'() {
    const s = new S('R8b-207', [{ battlefield: ['Hullbreaker Horror', ...n(5, 'Island')], hand: ['School Daze'], library: ['Lab Relic'] }, { battlefield: ['Lab Dragon', ...n(2, 'Swamp'), ...n(2, 'Mountain')], hand: ["U.S.S. Reliant, From Hell's Heart"], graveyard: ['Lab Bear'], library: ['Island'] }], T8);
    const sd = inz(s, 'School Daze', 'hand'), us = inz(s, "U.S.S. Reliant, From Hell's Heart", 'hand', 1), dr = bf(s, 'Lab Dragon', 1); fromEnd(s, 9, 1, 'main1'); say(s, 'Opp drew an Island in the draw step'); cast(s, us, 1, [...n(2, 'Swamp'), ...n(2, 'Mountain')]); lands(s, 1); cast(s, sd, 0, n(5, 'Island'), [[/choose .*for School Daze/i, md(s, 1), 0], [/choose .*for Hullbreaker/i, md(s, 1), 0], [/School Daze/i, spell(s, "U.S.S. Reliant, From Hell's Heart"), 0], [/Hullbreaker/i, these(s, dr), 0]]); s.show('School Daze cast'); lands(s); stack_(s); topOf(s);
    res(s, 'Hullbreaker trigger resolved', [[/target/i, these(s, dr), 0]]); zone(s, 'hand', 1); ch(s, dr); stack_(s); res(s, 'School Daze resolved'); zones(s, 'graveyard'); zone(s, 'hand'); zones(s, 'hand'); lands(s, 1); float(s); stack_(s); boards(s);
  },
  'R8b-211'() {
    const s = new S('R8b-211', [{ battlefield: ['Inti, Seneschal of the Sun', 'Astonishing Spider-Man', 'Fear of Missing Out', 'Mountain'], hand: ['Lab Relic', 'Lab Rite', 'Forest'], graveyard: ['Lab Bear', 'Forest'], library: ['Mountain', ...n(3, 'Island'), 'Lightning Bolt'] }, {}, {}], T8);
    const it = bf(s, 'Inti, Seneschal of the Sun'), sm = bf(s, 'Astonishing Spider-Man'), fm = bf(s, 'Fear of Missing Out'), lr = inz(s, 'Lab Relic', 'hand'), lb = inz(s, 'Lightning Bolt', 'library'); order(s, /^Astonishing/, /exile the top/i, /counter|discard/i); att(s, [it, sm, fm]); stack_(s); res(s, 'Inti attack trigger resolved', [[/discard/i, these(s, lr), 0], [/target/i, see(s, sm), 0]]); stack_(s); zone(s, 'graveyard'); res(s, 'counter ability resolved', [[/target/i, see(s, sm), 0]]); ch(s, sm); res(s, 'discard trigger resolved'); zone(s, 'exile'); stack_(s);
    res(s, 'Spider-Man trigger resolved', [[/discard/i, true, 0]]); zone(s, 'hand'); zone(s, 'graveyard'); stack_(s); down1(s, 'Inti trigger resolved'); zone(s, 'exile'); offered(s, lb); costs(s, lb); cast(s, lb, 0, ['Mountain'], [[/target/i, 'p2', 0]], {}, 'exile'); s.show('Bolt cast'); lands(s); res(s, 'Bolt resolved'); lives(s); blk(s); dmg(s); s.note('runner: on, one step at a time, to the second main phase'); for (let i = 0; i < 5 && s.t.turn === 8 && s.t.step !== 'main2'; i++) { around(s); who(s); }
  },
  'R8b-215'() {
    const s = new S('R8b-215', [{ battlefield: ['Surrak and Goreclaw', "Saryth, the Viper's Fang", ...n(3, 'Forest')], hand: ['Tireless Tracker'] }, { battlefield: ['Lab Dragon', ...n(2, 'Swamp')], hand: ['Lab Kill'] }], T8);
    const sg = bf(s, 'Surrak and Goreclaw'), tt = inz(s, 'Tireless Tracker', 'hand'), dr = bf(s, 'Lab Dragon', 1); cast(s, tt, 0, n(3, 'Forest')); res(s, 'Tracker resolved'); stack_(s); ch(s, tt); res(s, 'Surrak and Goreclaw trigger resolved'); ch(s, tt); attempt(s, 'Lab Kill on Tireless Tracker', () => cast(s, 'Lab Kill', 1, n(2, 'Swamp'), [[/target/i, these(s, tt), 1]])); att(s, [tt, sg]); ch(s, tt); ch(s, sg); blk(s, [[dr, tt]]); dmg(s, [[/divide|assign|trample/i, divideBy(s, (l) => (/Dragon/.test(l) ? 1 : 3)), 0]]); ch(s, dr); ch(s, tt); boards(s); zones(s, 'graveyard');
  },
  'R8b-219'() {
    const s = new S('R8b-219', [{ battlefield: ["Ugin's Mastery", ...n(4, 'Mountain')], hand: ['Temur War Shaman', 'Solemn Simulacrum'], library: ['Lab Ox', 'Lab Relic', 'Lab Dragon'] }, {}, { battlefield: ['Lab Bear'] }, {}], { turn: 4 });
    const ox = libTop(s), be = bf(s, 'Lab Bear', 2), so = inz(s, 'Solemn Simulacrum', 'hand'); say(s, 'the War Shaman enters by hand on turn 4, a turn of You before the described one, so that Lab Ox is really manifested'); const ws = byHand(s, 'Temur War Shaman'); resAll(s, 'before the play: Lab Ox manifested'); ch(s, ox); goto_(s, 8, 'main1'); zone(s, 'hand'); const ld = libTop(s); lib(s, 0, 2); cast(s, so, 0, n(4, 'Mountain')); stack_(s); res(s, 'Mastery trigger resolved'); ch(s, ld); stack_(s); res(s, 'Solemn resolved'); res(s, 'Solemn trigger resolved', [[/search/i, false, 0]]); lands(s);
    att(s, [ws, ox]); stack_(s); res(s, 'Mastery attack trigger resolved', [[/face-down|face up/i, these(s, ox), 0, true], [/target/i, see(s, be), 0]]); ch(s, ox); combat(s); stack_(s); if (s.snap?.stack.items.length) res(s, 'War Shaman trigger resolved', [[/fight/i, true, 0], [/target/i, see(s, be), 0]]); ch(s, ox); ch(s, be); zones(s, 'graveyard'); blk(s); dmg(s);
  },
});
