// @ts-nocheck
// a transcript script, run with tsx
import { Stage, play } from '../stage';
import { STEPS } from '@/game/types';
import { STOCK } from '../../judge-sim/scene';
import { altCosts } from '../../../engine/altCosts';
import { withGrantedAbilities } from '../../../engine/statics';
import { predefinedTokenDef } from '../../../engine/tokens';

/** Lab Dragon and Lab Bolt as the auditor was told they are (6/6, 3 damage). */
const LAB = [{ ...STOCK['Lab Dragon'], power: '6', toughness: '6' }, { ...STOCK['Lab Bolt'], oracleText: STOCK['Lab Bolt'].oracleText.replace('1 damage', '3 damage') }];
const n = (k: number, c: string) => Array(k).fill(c) as string[];

/** Set-up done on the table before the engine is switched on (nothing of it is seen by the engine as happening). */
const PRE = { f: null };
const pre = (f) => { PRE.f = f; };
/** The stage, with the lines about raising hands left out, passes in a row put on one line, and nobody attacking or blocking unless told. */
class S extends Stage {
  constructor(id, seats, opts = {}) { super(id, seats, { ...opts, extra: LAB }); this.note(`runner: turn ${this.t.turn}, ${this.t.players[this.t.activeSeat].name}'s ${this.t.step}; Lab Dragon is 6/6 and Lab Bolt deals 3 here`); }
  say_(l) {
    if (/^> .*: (raises a hand|lowers the hand)$/.test(l) || /^  note: .*(holds? every priority|lowers? (?:their|your) hand|asks? to hold (?:their|your) next priority)$/.test(l)) return;
    const p = l.match(/^> (.*): pass$/);
    if (p) { (this.passes ??= []).push(p[1]); return; }
    if (/^> .*: (attacks with|blocks:)/.test(l)) l = l.replace(/→(\d)\b/g, (_, k) => `→${this.t.players[Number(k)]?.name}`).replace(/\bc\d+\b/g, (i) => (this.t.cards[i] ? this.name(i) : i));
    const st = l.match(/^  stack \(top last\): (.*); priority/);
    if (st) { if (st[1] === this.lastStack) return; this.lastStack = st[1]; }
    if (this.passes?.length) { const w = this.passes; this.passes = []; this.lines.push(''); console.log(`> pass: ${w.join(', ')}`); }
    this.lines.push(l); console.log(l);
  }
  act(a, label) { if (a.kind === 'start' && PRE.f) { const f = PRE.f; PRE.f = null; f(this); } if (a.kind === 'cancel') this.taken = true; const r = super.act(a, label); if (!this.snap?.stack.items.length) this.lastStack = ''; return r; }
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
const bf = (s, name, seat = 0) => s.t.players[seat].zones.battlefield.find((i) => s.name(i) === name || s.name(i).split(' // ').includes(name));
const perms = (s, name, seat = 0) => s.t.players[seat].zones.battlefield.filter((i) => s.name(i) === name);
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
/** Attached before the play through the engine's by-hand move, one after the other, so that each gets its own later timestamp. */
const attach = (s, iid, to, seat = 0) => { s.act({ kind: 'manual', seat, events: [{ type: 'attach', seat, iid, to }] }, `by hand, before the play: ${s.name(iid)} attached to ${s.name(to)}`); s.replies(); };
const poison = (s) => s.note(`poison: ${s.t.players.map((p) => `${p.name} ${p.poison ?? 0}${p.lost ? ' (lost)' : ''}`).join(', ')}`);
/** The commander is on the battlefield, cast this many times from the command zone. */
const onBoard = (s, k = 1, seat = 0, to = 'battlefield') => { const iid = s.t.players[seat].zones.command[0]; s.setup({ type: 'move', seat, iids: [iid], to }); const d = s.t.cards[iid].defId, have = s.t.players[seat].commanderCasts[d] ?? 0; if (k !== have) s.setup({ type: 'commander_casts', seat, defId: d, delta: k - have }); s.note(`runner: ${s.name(iid)} is the commander (in: ${s.zoneOf(iid)}), cast ${s.t.players[seat].commanderCasts[d] ?? 0} time(s) from the command zone so far`); return iid; };
const each = (s, title, max = 12) => { for (let k = 0; k < max && s.snap?.stack.items.length && !s.crashed && !s.snap?.stuck; k++) { res(s, title); } };
const Sk = 'Skullbriar, the Walking Grave', Vr = 'Vraska, Golgari Queen';
/** Which free spells to cast, in this order (a list, or one at a time), and no others. */
const ETALI = (want) => [[/cast/i, (q, s) => { if (q.kind === 'may' || q.kind === 'pay') { const w = want.find((x) => q.text.includes(x)); return !!w || !/Counterspell/.test(q.text); } if (q.among) { const got = want.map((x) => q.among.find((i) => s.name(i) === x)).filter(Boolean); return q.max > 1 ? got.slice(0, q.max) : got.slice(0, 1); } return q.kind === 'order_items' ? want.map((x) => q.items.find((i) => i.label.includes(x))?.id).filter(Boolean) : 0; }, 0, true]];
/** Which player something put onto the battlefield attacking attacks. */
const ATK = (seat) => (q, s) => { if (q.kind === 'choose_option') return Math.max(0, q.options.findIndex((o) => o.includes(nm(s, seat)))); return [q.among.find((i) => i === `p${seat}`) ?? q.among[0]]; };

/** An attack with nobody, declared; when the engine asks again, the attack named instead. */
const nobody = (s, seat, instead) => { if (s.t.step !== 'beginning_of_combat') next(s, 'beginning_of_combat'); if (s.snap?.stack.items.length) resAll(s); down(s); up(s, [seat]); const ok = s.act({ kind: 'advance', seat, until: 'declare_attackers', attackers: [] }, 'attacks with nobody'); if (s.snap?.pending) s.reply({ raw: [] }); if (s.snap?.pending) { s.note(`runner: the question is still open after the answer "none"; now answered with ${instead.join(', ')}`); s.reply(instead); } up(s); combat(s); who(s); return ok; };
const tapped = (s, seat, ...iids) => s.setup({ type: 'tap', seat, iids, tapped: true });
const src = (s, names, seat = 0) => ({ sources: s.sources(names, seat).map((x) => ({ iid: x.iid, index: x.index, ...(x.color ? { color: x.color } : {}) })) });
/** Only the graveyard is searched; Starship Enterprise is taken. */
const KIRK = [[/search|graveyard|library/i, (q, s) => { if (q.kind === 'choose_option') { const k = q.options.findIndex((o) => /graveyard/i.test(o) && !/library/i.test(o)); return Math.max(0, k); } if (q.kind === 'may') return !/library/i.test(q.text) || /graveyard/i.test(q.text); return q.among.filter((i) => s.name(i) === 'Starship Enterprise').slice(0, 1); }, 0, true]];
/** First trigger asked about aims at Opp, the other at Lab Bear. */
const SCOURGE = (bear) => [[/target/i, 'p1', 0], [/target/i, bear, 0]];
const LEVEL = (k) => (a) => a.kind === 'activated' && new RegExp(`"(level|to)":\\s*${k}\\b|level[ _]?${k}`, 'i').test(JSON.stringify(a));
/** `f` leaves its questions open; the first `k` of them are answered with these answers, the rest stay open. */
const W4 = (s, asks, f, k) => { s.rules.unshift(...asks.map(([when, say, seat, always]) => ({ when, say, seat, always }))); const had = asks.length; const ok = f(); for (let i = 0; i < k && s.snap?.pending; i++) if (!s.reply()) break; s.rules.splice(0, had); return ok && !s.snap?.pending; };

play({
  'R6-113'() {
    pre((s) => { const k = onBoard(s); counters(s, k, '+1/+1', 2); s.setup({ type: 'attach', seat: 1, iid: bf(s, 'Unable to Scream', 1), to: k }); });
    const s = new S('R6-113', [{ command: [Sk], battlefield: ['Forest'], hand: ['Snakeskin Veil'] }, { battlefield: ['Unable to Scream', 'Plains', ...n(2, 'Swamp')], hand: ['Swords to Plowshares', 'Infernal Grasp'] }, { battlefield: ['Swamp', 'Mountain'], hand: ['Terminate'] }, {}], { turn: 8 });
    const sk = bf(s, Sk); s.will(/command zone/i, false, 0, true); s.show('start'); ch(s, sk); abs(s, sk);
    next(s, 'beginning_of_combat'); cast(s, 'Swords to Plowshares', 1, ['Plains'], [[/target/i, sk, 1]]);
    cast(s, 'Snakeskin Veil', 0, ['Forest'], [[/target/i, sk, 0]]); res(s, 'Veil resolved'); ch(s, sk); abs(s, sk);
    res(s, 'Swords resolved'); ch(s, sk); lives(s); zones(s, 'graveyard');
    attempt(s, 'Cara casts Terminate on Skullbriar', () => cast(s, 'Terminate', 2, ['Swamp', 'Mountain'], [[/target/i, sk, 2]])); ch(s, bf(s, 'Unable to Scream', 1));
    att(s, [sk]); blk(s); dmg(s); ch(s, sk); if (s.snap.stack.items.length) resAll(s);
    goto_(s, 9, 'main1'); ch(s, sk); cast(s, 'Infernal Grasp', 1, n(2, 'Swamp'), [[/target/i, sk, 1]]); res(s, 'Grasp resolved'); lives(s); zones(s, 'graveyard'); zone(s, 'command'); s.note(`Skullbriar's counters where it is now: ${JSON.stringify(s.t.cards[sk].counters)}`);
  },
  'R6-114'() {
    const s = new S('R6-114', [{ battlefield: ['Goro-Goro and Satoru', 'Lab Dragon', 'Lightning Greaves', ...n(2, 'Island'), ...n(2, 'Mountain')], hand: ["Saheeli, the Sun's Brilliance"] }, { hand: ['Unable to Scream'] }, {}], { turn: 8 });
    const dr = bf(s, 'Lab Dragon'), gr = bf(s, 'Lightning Greaves'), au = inz(s, 'Unable to Scream', 'hand', 1);
    s.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [au], to: 'battlefield' }, { type: 'attach', seat: 1, iid: au, to: dr }] }, 'by hand, before the play: Unable to Scream put on Lab Dragon'); s.replies();
    attach(s, gr, dr); s.show('start'); ch(s, dr); abs(s, dr);
    cast(s, "Saheeli, the Sun's Brilliance", 0, ['Island', 'Mountain']); res(s, 'Saheeli resolved'); const sa = bf(s, "Saheeli, the Sun's Brilliance"); ch(s, sa);
    attempt(s, "activate Saheeli's ability, target Lab Dragon", () => use(s, sa, other, 0, ['Island', 'Mountain'], [[/target/i, dr, 0]]));
    attempt(s, "activate Saheeli's ability, target Goro-Goro and Satoru", () => use(s, sa, other, 0, ['Island', 'Mountain'], [[/target/i, 'Goro-Goro and Satoru', 0]]));
    use(s, gr, kw('equip'), 0, [], [[/target|equip/i, sa, 0]]); res(s, 'equipped'); ch(s, sa); ch(s, dr);
    use(s, sa, other, 0, ['Island', 'Mountain'], [[/target/i, dr, 0]]); s.show('Saheeli activated'); res(s, 'Saheeli ability resolved');
    const tk = perms(s, 'Lab Dragon').find((i) => i !== dr); ch(s, tk, 'the token'); abs(s, tk); ch(s, dr, 'the original');
    att(s, [tk]); blk(s); dmg(s); each(s, 'trigger resolved'); others(s); goto_(s, 8, 'end'); s.show('end step'); each(s, 'end step trigger resolved'); others(s); lives(s);
  },
  'R6-115'() {
    const s = new S('R6-115', [{ battlefield: ['Captain Howler, Sea Scourge', 'Mountain', 'Island'], hand: ['Fear of Missing Out', 'Anger'], graveyard: ['Lightning Bolt', 'Faithless Looting', 'Sol Ring'], library: n(12, 'Island') }, { battlefield: ['Strip Mine'] }, {}, {}], { turn: 8 });
    const ho = bf(s, 'Captain Howler, Sea Scourge'); cast(s, 'Fear of Missing Out', 0, ['Mountain', 'Island']); res(s, 'FOMO resolved'); const fo = bf(s, 'Fear of Missing Out');
    res(s, 'enter ability resolved', [[/target/i, fo, 0]]); zone(s, 'hand'); zone(s, 'graveyard'); each(s, 'Howler trigger resolved'); ch(s, fo); abs(s, fo);
    att(s, [fo], 1, [[/target/i, fo, 0]]); res(s, 'attack trigger resolved'); ch(s, fo); blk(s); dmg(s); each(s, 'draw trigger resolved'); zone(s, 'hand'); lives(s);
    goto_(s, 8, 'beginning_of_combat'); s.show('the additional combat'); use(s, 'Strip Mine', other, 1, [], [[/target/i, 'Mountain', 1]]); res(s, 'Strip Mine resolved'); ch(s, fo); lands(s);
    tryAtt(s, 'FOMO attacks Opp', [[fo, 1]]); tryAtt(s, 'FOMO attacks Cara', [[fo, 2]]);
    att(s, [[ho, 2]]); blk(s); dmg(s); if (s.snap.stack.items.length) each(s, 'trigger resolved'); zone(s, 'hand'); goto_(s, 8, 'main2'); lives(s);
  },
  'R6-116'() {
    const s = new S('R6-116', [{ battlefield: ['Hive of the Eye Tyrant', ...n(8, 'Swamp'), 'Forest'], hand: ['Snakeskin Veil'] }, { battlefield: ['Lab Bear'], graveyard: ['Lightning Bolt', 'Lab Elf', 'Swords to Plowshares'] }], { turn: 9 });
    const hi = bf(s, 'Hive of the Eye Tyrant'); use(s, hi, other, 0, n(4, 'Swamp')); res(s, 'activated once'); ch(s, hi);
    cast(s, 'Snakeskin Veil', 0, ['Forest'], [[/target/i, hi, 0]]); res(s, 'Veil resolved'); ch(s, hi);
    use(s, hi, other, 0, n(4, 'Swamp')); res(s, 'activated twice'); ch(s, hi); abs(s, hi);
    att(s, [hi], 1, [[/target/i, 'Lightning Bolt', 0], [/target/i, 'Lab Elf', 0]]); each(s, 'attack trigger resolved'); zones(s, 'exile'); zone(s, 'graveyard', 1);
    tryBlk(s, 'Lab Bear alone blocks Hive', [[bf(s, 'Lab Bear', 1), hi]]); blk(s); dmg(s);
    goto_(s, 10, 'upkeep'); s.show("Opp's turn"); ch(s, hi); abs(s, hi);
  },
  'R6-117'() {
    const s = new S('R6-117', [{ battlefield: ['Kolodin, Triumph Caster', 'Depala, Pilot Exemplar', ...n(6, 'Mountain'), ...n(6, 'Plains')], hand: ['Knight Paladin', 'Magmatic Galleon'], library: ["Smuggler's Copter", 'Mountain'] }, { battlefield: ['Lab Bear'] }], { turn: 12 });
    cast(s, 'Knight Paladin', 0, n(5, 'Plains')); res(s, 'Paladin resolved'); each(s, 'trigger resolved'); const pa = bf(s, 'Knight Paladin'); ch(s, pa); lives(s);
    cast(s, 'Magmatic Galleon', 0, n(5, 'Mountain')); res(s, 'Galleon resolved', [[/target/i, 'Lab Bear', 0]]); each(s, 'trigger resolved'); const ga = bf(s, 'Magmatic Galleon'); ch(s, ga); ch(s, pa); zone(s, 'graveyard', 1); lib(s);
    use(s, ga, kw('crew'), 0, [], [[/crew|tap/i, ['Depala, Pilot Exemplar'], 0]]); s.show('crewed');
    W(s, [[/pay \{X\}/i, () => ({ x: 2, sources: s.sources(['Mountain', 'Plains'], 0).map((x) => ({ iid: x.iid, index: x.index })) }), 0]], () => each(s, 'top resolved'));
    lib(s); zone(s, 'hand'); lands(s); ch(s, ga); ch(s, pa);
    att(s, [pa, ga]); blk(s); dmg(s); lives(s);
  },
  'R6-118'() {
    pre((s) => { onBoard(s); });
    const s = new S('R6-118', [{ command: [Sk], battlefield: ['Kodama of the West Tree', 'Tyrite Sanctum', ...n(4, 'Forest'), ...n(3, 'Swamp')] }, { battlefield: ['Lab Elf', ...n(2, 'Swamp'), 'Plains'], hand: ['Infernal Grasp', 'Swords to Plowshares'] }], { turn: 8 });
    const sk = bf(s, Sk), sa = bf(s, 'Tyrite Sanctum'); s.will(/command zone/i, true, 0, true); abs(s, sa);
    use(s, sa, says(/God.*counter/), 0, n(2, 'Swamp'), [[/target/i, sk, 0]]); res(s, 'Sanctum resolved'); ch(s, sk);
    att(s, [sk]); blk(s, [['Lab Elf', sk]]); dmg(s, [[/divide/i, { divide: [1, 1] }, 0]]); each(s, 'trigger resolved'); ch(s, sk); lands(s);
    goto_(s, 9, 'main1'); goto_(s, 10, 'main1'); ch(s, sk);
    use(s, sa, says(/indestructible/), 0, n(4, 'Forest'), [[/target/i, sk, 0]]); res(s, 'Sanctum second ability resolved'); ch(s, sk); zone(s, 'graveyard');
    cast(s, 'Infernal Grasp', 1, n(2, 'Swamp'), [[/target/i, sk, 1]]); res(s, 'Grasp resolved'); ch(s, sk); lives(s);
    cast(s, 'Swords to Plowshares', 1, ['Plains'], [[/target/i, sk, 1]]); res(s, 'Swords resolved'); lives(s); zone(s, 'command'); zone(s, 'exile');
    costs(s, sk); cast(s, sk, 0, ['Forest', ...n(3, 'Swamp')]); res(s, 'Skullbriar resolved'); ch(s, sk);
  },
  'R6-119'() {
    pre((s) => counters(s, bf(s, 'Mossborn Hydra'), '+1/+1', 1));
    const s = new S('R6-119', [{ battlefield: ['Six', 'Mossborn Hydra', 'Dryad of the Ilysian Grove', ...n(3, 'Swamp')], hand: n(2, 'Swamp'), library: ['Forest', 'Sol Ring', 'Lab Bear'] }, { battlefield: ['Lab Bear'] }], { turn: 8 });
    const hy = bf(s, 'Mossborn Hydra'), be = inz(s, 'Lab Bear', 'library'), fo = s.t.players[0].zones.library[0]; ch(s, hy);
    s.land('Swamp'); res(s, 'landfall resolved'); ch(s, hy); s.land('Swamp'); res(s, 'landfall resolved'); ch(s, hy); zone(s, 'hand');
    att(s, ['Six', hy]); res(s, "Six's trigger resolved", [[/./, 'Forest', 0]]); zone(s, 'hand'); zone(s, 'graveyard');
    blk(s, [['Lab Bear', hy]]); dmg(s, [[/divide/i, { divide: [2, 2] }, 0]]); ch(s, hy); zones(s, 'graveyard');
    next(s, 'main2'); attempt(s, 'play Forest', () => play_(s, fo, 'plays Forest')); costs(s, be); lands(s); s.note(`mana of a Swamp:`); abs(s, bf(s, 'Swamp'));
    cast(s, be, 0, ['Swamp:G', 'Swamp:G'], [[/discard/i, 'Forest', 0]], { alt: 'retrace' }, 'graveyard'); zone(s, 'hand'); zone(s, 'graveyard'); lands(s); res(s, 'Lab Bear resolved'); ch(s, be);
  },
  'R6-120'() {
    const s = new S('R6-120', [{ battlefield: ['Ingris Stingerquill', 'Grenzo, Havoc Raiser', 'Lavaclaw Reaches', ...n(3, 'Mountain'), ...n(3, 'Swamp')] }, { battlefield: ['Lab Bear'], library: ['Forest', 'Lightning Bolt'] }], { turn: 8 });
    const la = bf(s, 'Lavaclaw Reaches'); use(s, la, other, 0, ['Mountain', 'Mountain', 'Swamp']); res(s, 'Lavaclaw animated'); ch(s, la); abs(s, la);
    att(s, ['Ingris Stingerquill', 'Grenzo, Havoc Raiser', la]); each(s, 'Ingris trigger resolved'); lives(s);
    blk(s); use(s, la, (a) => a.kind === 'activated' && /X/.test(JSON.stringify(a.costs)), 0, ['Mountain', 'Swamp'], [], { x: 2 }); res(s, 'X ability resolved'); ch(s, la);
    dmg(s, [[/choose 1/i, { modes: [0] }, 0], [/target/i, 'Lab Bear', 0], [/choose 1/i, { modes: [1] }, 0], [/choose 1/i, { modes: [1] }, 0]]); each(s, 'Grenzo trigger resolved'); zones(s, 'exile'); lib(s, 1);
    next(s, 'main2'); const fo = inz(s, 'Forest', 'exile', 1), bo = inz(s, 'Lightning Bolt', 'exile', 1);
    if (fo) attempt(s, 'play the exiled Forest', () => { const ok = s.act({ kind: 'play_land', seat: 0, iid: fo }, 'plays the exiled Forest'); if (ok) s.replies(); return ok; });
    if (bo) { cast(s, bo, 0, ['Swamp'], [[/target/i, 'p1', 0]]); res(s, 'Bolt resolved'); } lives(s); zones(s, 'exile'); zone(s, 'graveyard', 1); lands(s);
    goto_(s, 9, 'beginning_of_combat'); ch(s, bf(s, 'Lab Bear', 1)); down(s); up(s, [1]); s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [] }, 'attacks with nobody'); if (s.snap?.pending) s.reply({ raw: [] }); if (s.snap?.pending) { s.note('runner: the question is still open after the answer "none"; now answered with Lab Bear'); s.reply(['Lab Bear']); } up(s); s.show('attack'); combat(s); who(s);
  },
  'R6-121'() {
    const s = new S('R6-121', [{ battlefield: ['Watcher of the Spheres', 'Favorable Winds', 'Plains', ...n(4, 'Island')], hand: ['Watcher of the Spheres', 'Fear of Impostors'] }, { battlefield: [...n(4, 'Plains'), 'Island', 'Swamp'], hand: ['Restoration Angel'], library: ['Baleful Strix', 'Island'] }], { turn: 8 });
    const a = bf(s, 'Watcher of the Spheres'), b = inz(s, 'Watcher of the Spheres', 'hand'), f = inz(s, 'Fear of Impostors', 'hand'); costs(s, b); costs(s, f);
    cast(s, b, 0, ['Plains', 'Island']); res(s, 'Watcher B resolved'); each(s, 'trigger resolved'); ch(s, a, 'A'); ch(s, b, 'B');
    att(s, [a]); costs(s, inz(s, 'Restoration Angel', 'hand', 1), 1); cast(s, 'Restoration Angel', 1, n(4, 'Plains')); cast(s, f, 0, n(3, 'Island')); lands(s);
    res(s, 'Fear resolved', [[/target/i, 'Restoration Angel', 0]]); ch(s, a, 'A'); res(s, 'Fear trigger resolved', [[/./, 'Baleful Strix', 1]]); zones(s, 'graveyard'); const x = s.t.players[1].zones.battlefield.find((i) => s.t.cards[i].faceDown); ch(s, x); lib(s, 1); each(s, 'more resolved'); who(s);
    prio(s, 1); s.act({ kind: 'turn_face_up', seat: 1, iid: x, pay: { sources: s.sources(['Island', 'Swamp'], 1).map((k) => ({ iid: k.iid, index: k.index })) } }, 'turns the face-down card up, Island and Swamp'); s.replies(); s.show('turned up'); ch(s, x); zone(s, 'hand', 1); lands(s, 1);
    blk(s, [[x, a]]); dmg(s); zones(s, 'graveyard');
  },
  'R6-122'() {
    const s = new S('R6-122', [{ battlefield: ['Bloodthirster', 'Lab Bear', 'Mountain', 'Plains'], hand: ['Boros Charm'] }, { battlefield: [Vr] }], { turn: 8 });
    const bl = bf(s, 'Bloodthirster'), v = bf(s, Vr, 1); ch(s, v); if ((s.t.cards[v].counters.loyalty ?? 0) !== 4) counters(s, v, 'loyalty', 4 - (s.t.cards[v].counters.loyalty ?? 0), 1);
    att(s, [bl]); blk(s); cast(s, 'Boros Charm', 0, ['Mountain', 'Plains'], [[/choose 1|choose one/i, { modes: [2] }, 0], [/target/i, bl, 0]]); res(s, 'Charm resolved'); ch(s, bl);
    dmg(s); each(s, 'trigger resolved'); ch(s, bl); dmg(s); each(s, 'trigger resolved'); ch(s, bl);
    goto_(s, 8, 'beginning_of_combat'); s.show('combat 2'); tryAtt(s, 'Bloodthirster attacks Opp', [[bl, 1]]); att(s, [[bl, Vr]]); blk(s); dmg(s); each(s, 'trigger resolved'); zone(s, 'graveyard', 1); dmg(s); each(s, 'trigger resolved'); ch(s, bl);
    goto_(s, 8, 'beginning_of_combat'); s.show('combat 3'); tryAtt(s, 'Bloodthirster attacks Opp', [[bl, 1]]); att(s, ['Lab Bear']); blk(s); dmg(s); each(s, 'trigger resolved');
    goto_(s, 8, 'main2'); lives(s);
  },
  'R6-123'() {
    pre((s) => { const k = onBoard(s); s.setup({ type: 'attach', seat: 0, iid: bf(s, 'Well Rested'), to: k }); });
    const s = new S('R6-123', [{ command: [Sk], battlefield: ['Well Rested', ...n(3, 'Forest'), ...n(2, 'Swamp')], hand: ['Vitalize'] }, {}, { battlefield: ['Swamp', 'Mountain'], hand: ['Terminate'] }, {}], { turn: 8 });
    const sk = bf(s, Sk); s.will(/command zone/i, true, 0, true); s.show('start'); ch(s, sk);
    att(s, [[sk, 2]]); blk(s); dmg(s); each(s, 'trigger resolved'); ch(s, sk);
    goto_(s, 12, 'upkeep'); s.show('your upkeep, turn 12'); zone(s, 'hand'); each(s, 'upkeep trigger resolved'); ch(s, sk); zone(s, 'hand'); lives(s); goto_(s, 12, 'main1'); zone(s, 'hand');
    att(s, [[sk, 2]]); blk(s); dmg(s); each(s, 'trigger resolved'); ch(s, sk);
    next(s, 'main2'); cast(s, 'Vitalize', 0, ['Forest']); res(s, 'Vitalize resolved'); ch(s, sk); if (s.snap.stack.items.length) each(s, 'trigger resolved'); zone(s, 'hand'); lives(s);
    cast(s, 'Terminate', 2, ['Swamp', 'Mountain'], [[/target/i, sk, 2]]); res(s, 'Terminate resolved'); zone(s, 'command'); zone(s, 'graveyard'); s.note(`Skullbriar's counters where it is now: ${JSON.stringify(s.t.cards[sk].counters)}`);
    costs(s, sk); cast(s, sk, 0, [...n(2, 'Forest'), ...n(2, 'Swamp')]); res(s, 'Skullbriar resolved'); ch(s, sk); if (s.snap.stack.items.length) each(s, 'trigger resolved');
  },
  'R6-124'() {
    const s = new S('R6-124', [{ battlefield: ['Lab Bear', ...n(8, 'Forest')], hand: ['Questing Beast', 'Triumph of the Hordes'] }, { battlefield: ['Lab Dragon', 'Spore Frog', Vr] }], { turn: 8 });
    const v = bf(s, Vr, 1), dr = bf(s, 'Lab Dragon', 1), fr = bf(s, 'Spore Frog', 1); ch(s, v); if ((s.t.cards[v].counters.loyalty ?? 0) !== 4) counters(s, v, 'loyalty', 4 - (s.t.cards[v].counters.loyalty ?? 0), 1);
    cast(s, 'Questing Beast', 0, n(4, 'Forest')); res(s, 'Beast resolved'); const qb = bf(s, 'Questing Beast'); cast(s, 'Triumph of the Hordes', 0, n(4, 'Forest')); res(s, 'Triumph resolved'); ch(s, qb); ch(s, bf(s, 'Lab Bear'));
    att(s, [qb, 'Lab Bear']); tryBlk(s, 'Spore Frog blocks Questing Beast', [[fr, qb]]); tryBlk(s, 'Spore Frog and Lab Dragon block Questing Beast', [[fr, qb], [dr, qb]]); blk(s, [[dr, qb]]);
    use(s, fr, other, 1, []); res(s, 'Spore Frog resolved'); dmg(s, [[/divide/i, { divide: [1, 4] }, 0], [/target/i, v, 0]]); poison(s); ch(s, dr); ch(s, qb); zones(s, 'graveyard');
    each(s, 'trigger resolved', 3); ch(s, v); zones(s, 'graveyard'); poison(s); lives(s);
  },
  'R6-125'() {
    const s = new S('R6-125', [{ battlefield: ['Averna, the Chaos Bloom', 'Sabotender', ...n(4, 'Mountain')], hand: ['Mountain', 'Volcanic Torrent'], library: ['Forest', 'Apex Devastator', 'Island', 'Lab Bear'] }, { battlefield: ['Lab Bear', 'Lab Dragon', Vr] }], { turn: 8 });
    const v = bf(s, Vr, 1); if ((s.t.cards[v].counters.loyalty ?? 0) !== 4) counters(s, v, 'loyalty', 4 - (s.t.cards[v].counters.loyalty ?? 0), 1); s.show('start');
    s.land('Mountain'); res(s, 'landfall resolved'); lives(s); cast(s, 'Volcanic Torrent', 0, n(5, 'Mountain')); s.show('Torrent cast');
    res(s, 'cascade resolved', [[/onto the battlefield|land/i, 'Forest', 0]]); zone(s, 'exile'); lib(s); lands(s);
    for (let k = 0; k < 6 && s.snap.stack.items.length; k++) { res(s, 'top resolved'); lives(s); } others(s); others(s, 1); zones(s, 'graveyard'); lib(s);
    att(s, ['Sabotender']); blk(s); dmg(s);
  },
  'R6-126'() {
    pre((s) => s.setup({ type: 'poison', seat: 1, delta: 6 }));
    const s = new S('R6-126', [{ battlefield: ['Fynn, the Fangbearer', 'Moss Viper', 'Lab Bear', 'Forest'], hand: ['Wasteland Viper'] }, { battlefield: ['Lab Dragon'] }], { turn: 8 });
    poison(s); att(s, ['Fynn, the Fangbearer', 'Moss Viper', 'Lab Bear']); blk(s, [['Lab Dragon', 'Fynn, the Fangbearer']]);
    const wv = inz(s, 'Wasteland Viper', 'hand'); use(s, wv, other, 0, ['Forest'], [[/target/i, 'Lab Bear', 0]], { zone: 'hand' }); s.show('bloodrush activated'); zone(s, 'graveyard'); res(s, 'bloodrush resolved'); ch(s, bf(s, 'Lab Bear'));
    dmg(s); poison(s); zones(s, 'graveyard'); for (let k = 0; k < 4 && s.snap?.stack.items.length; k++) { res(s, 'trigger resolved'); poison(s); } lives(s); s.note(`game: ${JSON.stringify({ phase: s.t.phase, winner: s.t.winner, lost: s.t.players.map((p) => [p.name, p.lost]) })}`);
  },
  'R6-127'() {
    const s = new S('R6-127', [{ battlefield: ['Elesh Norn, Mother of Machines', 'Galadriel, Light of Valinor', ...n(3, 'Island')], hand: ['Aether Channeler'] }, { battlefield: ['Suture Priest'] }], { turn: 8 });
    order(s, /Galadriel/i, /Channeler/i); cast(s, 'Aether Channeler', 0, n(3, 'Island'));
    res(s, 'Channeler resolved', [[/Galadriel.*trigger/i, { modes: [0] }, 0], [/Galadriel.*trigger/i, { modes: [1] }, 0], [/Channeler.*trigger/i, { modes: [1] }, 0], [/target/i, 'Suture Priest', 0], [/Channeler.*trigger/i, { modes: [0] }, 0]]); lives(s);
    res(s, 'top resolved (Bird)'); ch(s, bf(s, 'Bird')); for (let k = 0; k < 8 && s.snap.stack.items.length; k++) { res(s, 'top resolved', [[/scry/i, (q) => ({ top: q.cards, away: [] }), 0]]); float(s); }
    others(s); zone(s, 'hand'); zone(s, 'hand', 1); lives(s); next(s, 'beginning_of_combat'); float(s); att(s, ['Elesh Norn, Mother of Machines', 'Galadriel, Light of Valinor']); blk(s); dmg(s); others(s);
  },
  'R6-128'() {
    const s = new S('R6-128', [{ battlefield: ['Ingris Stingerquill', ...n(4, 'Mountain')], hand: ["Chandra's Incinerator", 'Lightning Bolt'] }, { battlefield: ['Lab Bear', 'Lab Dragon'] }, { battlefield: ['Lab Elf'] }, {}], { turn: 8 });
    att(s, ['Ingris Stingerquill']); each(s, 'Ingris trigger resolved'); lives(s); blk(s); dmg(s); next(s, 'main2');
    const ci = inz(s, "Chandra's Incinerator", 'hand'); costs(s, ci); cast(s, ci, 0, n(3, 'Mountain')); res(s, 'Incinerator resolved'); cast(s, 'Lightning Bolt', 0, ['Mountain'], [[/target/i, 'p1', 0]]);
    res(s, 'Bolt resolved', [[/target/i, 'Lab Bear', 0]]); each(s, 'Incinerator trigger resolved'); lives(s); zones(s, 'graveyard');
    goto_(s, 12, 'main1'); lives(s); att(s, [[ci, 3]]); lives(s); res(s, 'Ingris trigger resolved', [[/target/i, (q) => [q.among.find((i) => ['Lab Dragon', 'Lab Elf'].includes(s.name(i)))], 0, true]]); each(s, 'Incinerator trigger resolved'); others(s, 1); others(s, 2); lives(s);
    blk(s); dmg(s); each(s, 'trigger resolved'); lives(s);
  },
  'R6-129'() {
    const s = new S('R6-129', [{ battlefield: ['Lab Bear', ...n(2, 'Plains'), ...n(9, 'Island')], hand: ['Dance of the Manse', 'Secret Invasion'], graveyard: ['Summon: Bahamut', 'Sol Ring'] }, { battlefield: ['Lab Dragon', 'Lab Elf', 'Lab Blade', 'Forest'], hand: ["Nature's Claim"] }], { turn: 11 });
    cast(s, 'Dance of the Manse', 0, [...n(2, 'Plains'), ...n(9, 'Island')], [[/target/i, ['Summon: Bahamut', 'Sol Ring'], 0]], { x: 9 }); res(s, 'Dance resolved', [[/target/i, 'Lab Dragon', 0]]); const ba = bf(s, 'Summon: Bahamut'), ri = bf(s, 'Sol Ring'); ch(s, ba); ch(s, ri);
    each(s, 'chapter I resolved'); attempt(s, 'tap Sol Ring for mana', () => use(s, ri, mana, 0, []));
    W(s, [[/target/i, 'Lab Blade', 0]], () => goto_(s, 13, 'main1')); s.show('turn 13 main 1'); ch(s, ba); each(s, 'chapter II resolved'); ch(s, ri);
    const be = bf(s, 'Lab Bear'); cast(s, 'Secret Invasion', 0, n(3, 'Island'), [[/enchant|target/i, be, 0]]); res(s, 'Secret Invasion resolved', [[/target/i, ba, 0]]); each(s, 'Secret Invasion trigger resolved'); ch(s, be); abs(s, be); zone(s, 'exile'); ch(s, bf(s, 'Secret Invasion'));
    att(s, [be]); blk(s); dmg(s); ch(s, be); cast(s, "Nature's Claim", 1, ['Forest'], [[/target/i, 'Secret Invasion', 1]]); res(s, "Nature's Claim resolved", [[/target/i, 'Lab Elf', 0]]); each(s, 'top resolved'); ch(s, be); ch(s, ba); lives(s); zones(s, 'graveyard'); zone(s, 'exile');
  },
  'R6-130'() {
    const s = new S('R6-130', [{ battlefield: ['Goreclaw, Terror of Qal Sisma', ...n(5, 'Mountain')], hand: ['Etali, Primal Conqueror // Etali, Primal Sickness'], library: ['Forest', 'Heroic Intervention'] }, { battlefield: ['Lab Dragon'], library: ['Plains', 'Wrath of God'] }, { battlefield: ['Lab Dragon'], library: ['Sol Ring'] }, { battlefield: ['Lab Dragon'], library: ['Counterspell'] }], { turn: 8 });
    const et = inz(s, 'Etali, Primal Conqueror', 'hand'); costs(s, et); cast(s, et, 0, n(5, 'Mountain')); res(s, 'Etali resolved'); zones(s, 'exile');
    let k = 0; const want = ['Sol Ring', 'Wrath of God', 'Heroic Intervention'];
    res(s, 'Etali trigger resolved', ETALI(want)); zones(s, 'exile');
    each(s, 'top resolved'); zones(s, 'exile'); zones(s, 'graveyard'); others(s);
    tryAtt(s, 'Etali attacks', [[et, 1]]); att(s, ['Goreclaw, Terror of Qal Sisma']); each(s, 'trigger resolved'); ch(s, bf(s, 'Goreclaw, Terror of Qal Sisma')); ch(s, et); blk(s); dmg(s);
  },
  'R6-131'() {
    const s = new S('R6-131', [{ battlefield: ['Goro-Goro and Satoru', 'Changeling Outcast', ...n(2, 'Mountain'), 'Island', 'Swamp'], hand: ["Yuriko, the Tiger's Shadow", 'Ragavan, Nimble Pilferer'], library: ['Terror of the Peaks'] }, { library: ['Lightning Bolt'] }], { turn: 8 });
    const ra = inz(s, 'Ragavan, Nimble Pilferer', 'hand'), yu = inz(s, "Yuriko, the Tiger's Shadow", 'hand'), ou = bf(s, 'Changeling Outcast'); costs(s, ra);
    cast(s, ra, 0, n(2, 'Mountain'), [], { alt: 'dash' }); res(s, 'Ragavan resolved'); ch(s, ra); att(s, [ra, ou]); blk(s);
    abs(s, yu); use(s, yu, says(/ninjutsu|unblocked/i), 0, ['Island', 'Swamp'], [[/which unblocked|return/i, ou, 0]], { zone: 'hand' }); s.show('ninjutsu activated'); zone(s, 'hand'); res(s, 'ninjutsu resolved'); ch(s, yu); combat(s);
    dmg(s); each(s, 'trigger resolved'); lives(s); zone(s, 'hand'); zones(s, 'exile'); others(s);
    next(s, 'main2'); const bo = inz(s, 'Lightning Bolt', 'exile', 1); if (bo) { cast(s, bo, 0, ['Treasure:R'], [[/target/i, 'p1', 0]]); res(s, 'Bolt resolved'); } lives(s);
    goto_(s, 8, 'end'); s.show('end step'); each(s, 'end step trigger resolved'); zone(s, 'hand'); others(s);
  },
  'R6-132'() {
    pre((s) => { onBoard(s); });
    const s = new S('R6-132', [{ command: ['Arcades, the Strategist'], battlefield: ['Wall of Blossoms', 'Overgrown Battlement', ...n(2, 'Plains')], hand: ['Wall of Omens'] }, { battlefield: ['Lab Bear', 'Plains'], hand: ['Swords to Plowshares'] }], { turn: 8 });
    const ar = bf(s, 'Arcades, the Strategist'); s.will(/command zone/i, true, 0, true); cast(s, 'Wall of Omens', 0, n(2, 'Plains')); res(s, 'Wall of Omens resolved'); each(s, 'draw resolved'); zone(s, 'hand'); others(s);
    next(s, 'beginning_of_combat'); tryAtt(s, 'Wall of Omens attacks too', [[bf(s, 'Wall of Omens'), 1]]); att(s, [ar, 'Wall of Blossoms', 'Overgrown Battlement']); blk(s, [['Lab Bear', 'Overgrown Battlement']]); dmg(s); zone(s, 'graveyard', 1); others(s);
    goto_(s, 9, 'main1'); goto_(s, 10, 'main1'); att(s, ['Wall of Blossoms', 'Wall of Omens']); blk(s); cast(s, 'Swords to Plowshares', 1, ['Plains'], [[/target/i, ar, 1]]); res(s, 'Swords resolved'); zone(s, 'command'); zone(s, 'exile'); combat(s); lives(s); dmg(s);
  },
  'R6-133'() {
    const s = new S('R6-133', [{ battlefield: ['Rhythm of the Wild', ...n(10, 'Forest')], hand: ['Elvish Warmaster', 'Llanowar Elves', 'Elvish Mystic'] }, { battlefield: n(2, 'Island'), hand: ['Counterspell'] }, { battlefield: ['Lab Dragon'] }], { turn: 10 });
    cast(s, 'Elvish Warmaster', 0, n(2, 'Forest')); cast(s, 'Counterspell', 1, n(2, 'Island'), [[/target/i, 'Elvish Warmaster', 1]]); res(s, 'Counterspell resolved'); res(s, 'Warmaster resolved', [[/riot|haste/i, /haste/i, 0]]); const wm = bf(s, 'Elvish Warmaster'); ch(s, wm); zones(s, 'graveyard');
    cast(s, 'Llanowar Elves', 0, ['Forest']); res(s, 'Llanowar Elves resolved', [[/riot|haste/i, /haste/i, 0]]); const ll = bf(s, 'Llanowar Elves'); ch(s, ll); each(s, 'Warmaster trigger resolved'); others(s);
    use(s, ll, mana, 0, []); float(s); cast(s, 'Elvish Mystic', 0, []); float(s); res(s, 'Mystic resolved', [[/riot|haste/i, /counter/i, 0]]); each(s, 'more resolved'); others(s);
    att(s, [[wm, 2]]); blk(s, [['Lab Dragon', wm]]); use(s, wm, other, 0, n(7, 'Forest')); res(s, 'Warmaster ability resolved'); others(s); dmg(s); zones(s, 'graveyard');
  },
  'R6-134'() {
    const s = new S('R6-134', [{ battlefield: ['Kodama of the West Tree', ...n(3, 'Forest'), ...n(2, 'Mountain')], hand: ['Toph, Greatest Earthbender'], library: ['Mountain', 'Forest', 'Mountain'] }, { battlefield: ['Lab Bear', 'Swamp', 'Mountain'], hand: ['Terminate'] }], { turn: 8 });
    const F = perms(s, 'Forest').at(-1); cast(s, 'Toph, Greatest Earthbender', 0, [...n(2, 'Forest'), ...n(2, 'Mountain')]); lands(s); res(s, 'Toph resolved', [[/target/i, F, 0]]); each(s, 'earthbend resolved'); ch(s, F, 'F'); ch(s, bf(s, 'Kodama of the West Tree'));
    att(s, [F]); blk(s, [['Lab Bear', F]]); dmg(s, [[/divide/i, { divide: [2, 2] }, 0]]); zone(s, 'graveyard', 1); ch(s, F, 'F'); res(s, 'Kodama trigger resolved', [[/search|library/i, 'Mountain', 0]]); lands(s);
    dmg(s); res(s, 'Kodama trigger resolved', [[/search|library/i, 'Forest', 0]]); lands(s); next(s, 'main2'); ch(s, F, 'F');
    cast(s, 'Terminate', 1, ['Swamp', 'Mountain'], [[/target/i, F, 1]]); res(s, 'Terminate resolved'); each(s, 'return trigger resolved'); s.show('F came back'); ch(s, F, 'F'); lands(s); zones(s, 'graveyard');
  },
  'R6-135'() {
    const s = new S('R6-135', [{ battlefield: ['Exalted Sunborn', 'Sephiroth, Fabled SOLDIER // Sephiroth, One-Winged Angel', 'Viscera Seer', 'Vault of the Archangel', ...n(3, 'Plains'), ...n(3, 'Swamp')], hand: ['Raise the Alarm'] }, {}], { turn: 8 });
    const se = bf(s, 'Sephiroth, Fabled SOLDIER'), vs = bf(s, 'Viscera Seer'); s.will(/target/i, 'p1', 0, true);
    cast(s, 'Raise the Alarm', 0, n(2, 'Plains')); res(s, 'Alarm resolved'); use(s, 'Vault of the Archangel', other, 0, ['Plains', ...n(3, 'Swamp')]); res(s, 'Vault resolved'); ch(s, se);
    att(s, [se, 'Exalted Sunborn']); W(s, [[/sacrifice/i, 'Soldier', 0]], () => each(s, 'top resolved')); zone(s, 'hand'); lives(s); s.note('runner: the attack trigger and the first death trigger have resolved');
    for (let k = 0; k < 3; k++) { const so = bf(s, 'Soldier'); s.note(`runner: Soldier ${k + 2} is sacrificed to Seer`); use(s, vs, other, 0, [], [[/sacrifice/i, so, 0]]); for (let j = 0; j < 3 && s.snap.stack.items.length; j++) { res(s, 'top resolved', []); lives(s); } ch(s, se); }
    emblems(s); combat(s); abs(s, se); blk(s); dmg(s); next(s, 'main2'); use(s, vs, other, 0, [], [[/sacrifice/i, vs, 0]]); s.show('Seer sacrificed to itself'); each(s, 'top resolved'); lives(s);
  },
  'R6-136'() {
    pre((s) => s.setup({ type: 'token_create', seat: 0, def: predefinedTokenDef('Treasure'), count: 1 }));
    const s = new S('R6-136', [{ battlefield: ['Vihaan, Goldwaker', 'Professional Face-Breaker', 'Shadow the Hedgehog'], library: ['Mountain', 'Lightning Bolt'] }, { battlefield: n(2, 'Island'), hand: ['Counterspell'] }], { turn: 8 });
    const A = bf(s, 'Treasure'), fb = bf(s, 'Professional Face-Breaker'); ch(s, A, 'Treasure A'); next(s, 'beginning_of_combat'); each(s, 'Vihaan trigger resolved'); ch(s, A, 'Treasure A');
    att(s, ['Shadow the Hedgehog', fb, A]); blk(s); dmg(s); each(s, 'Face-Breaker trigger resolved'); const B = perms(s, 'Treasure').find((i) => i !== A); others(s);
    next(s, 'main2'); use(s, fb, other, 0, [], [[/sacrifice/i, A, 0]]); s.show('Treasure A sacrificed'); each(s, 'top resolved'); zone(s, 'hand'); zone(s, 'exile'); ch(s, B, 'Treasure B');
    const bo = inz(s, 'Lightning Bolt', 'exile') ?? inz(s, 'Lightning Bolt', 'hand'); cast(s, bo, 0, ['Treasure:R'], [[/target/i, 'p1', 0]]); s.show('Bolt cast'); zone(s, 'hand');
    attempt(s, 'Opp casts Counterspell on Lightning Bolt', () => cast(s, 'Counterspell', 1, n(2, 'Island'), [[/target/i, 'Lightning Bolt', 1]])); each(s, 'top resolved'); lives(s); zone(s, 'hand');
  },
  'R6-137'() {
    pre((s) => { onBoard(s); s.setup({ type: 'life', seat: 1, delta: -30 }); });
    const s = new S('R6-137', [{ command: ['Henzie "Toolbox" Torre'], battlefield: [...n(3, 'Swamp'), ...n(2, 'Mountain')], hand: ['Kokusho, the Evening Star'] }, {}, { battlefield: n(3, 'Plains'), hand: ["Teferi's Protection"] }], { turn: 8 });
    const ko = inz(s, 'Kokusho, the Evening Star', 'hand'); lives(s); costs(s, ko, 0, { alt: 'blitz' }); cast(s, ko, 0, [...n(3, 'Swamp'), ...n(2, 'Mountain')], [], { alt: 'blitz' }); res(s, 'Kokusho resolved'); ch(s, ko); abs(s, ko);
    att(s, [ko]); blk(s); dmg(s); order(s, /opponent|loses? 5/i, /draw/i); goto_(s, 8, 'end'); s.show('end step');
    res(s, 'sacrifice resolved'); zone(s, 'graveyard'); res(s, 'top resolved'); zone(s, 'hand'); cast(s, "Teferi's Protection", 2, n(3, 'Plains')); res(s, "Teferi's Protection resolved"); zone(s, 'phased', 2);
    each(s, 'top resolved'); lives(s); s.note(`lost: ${s.t.players.map((p) => `${p.name} ${!!p.lost}`).join(', ')}`); who(s); goto_(s, 9, 'main1'); s.show('the next turn'); lives(s);
  },
  'R6-138'() {
    const s = new S('R6-138', [{ battlefield: ['Raph & Mikey, Troublemakers', 'Raphael, Tag Team Tough'], library: ['Forest', 'Lightning Bolt', 'Worldspine Wurm', 'Lab Elf'] }, {}, { battlefield: ['Swamp', 'Mountain'], hand: ['Terminate'] }, {}], { turn: 9 });
    const rm = 'Raph & Mikey, Troublemakers', ra = 'Raphael, Tag Team Tough'; att(s, [rm, ra]); res(s, 'reveal trigger resolved', [[/attack/i, ATK(2), 0]]); const wu = bf(s, 'Worldspine Wurm'); ch(s, wu); combat(s); lib(s, 0, 16);
    blk(s); dmg(s); each(s, 'trigger resolved'); others(s);
    goto_(s, 9, 'beginning_of_combat'); s.show('combat 2'); s.note('runner: the other cards went to the bottom, so Lab Elf is on top'); lib(s); tryAtt(s, 'Wurm attacks Dani', [[wu, 3]]); tryAtt(s, 'all three attack Dani', [[wu, 3], [bf(s, rm), 3], [bf(s, ra), 3]]);
    att(s, [[rm, 3], [ra, 3]]); res(s, 'reveal trigger resolved', [[/attack/i, ATK(3), 0]]); combat(s); ch(s, bf(s, 'Lab Elf')); blk(s); dmg(s); each(s, 'trigger resolved'); lives(s); next(s, 'main2');
    cast(s, 'Terminate', 2, ['Swamp', 'Mountain'], [[/target/i, wu, 2]]); res(s, 'Terminate resolved'); zone(s, 'graveyard'); each(s, 'trigger resolved'); others(s); zone(s, 'graveyard'); s.note(`Worldspine Wurm is in ${s.zoneOf(wu)}`);
  },
  'R6-139'() {
    const s = new S('R6-139', [{ battlefield: ['Horizon Explorer', 'Lab Bear', ...n(2, 'Mountain')], hand: ['Temple of Abandon', 'Lab Bear'] }, {}], { turn: 8 });
    const te = inz(s, 'Temple of Abandon', 'hand'), b2 = inz(s, 'Lab Bear', 'hand'); W(s, [[/tapped|untapped|replace|order/i, /untapped/i, 0]], () => s.land('Temple of Abandon')); s.show('Temple played'); ch(s, te);
    each(s, 'scry resolved'); lib(s); att(s, ['Horizon Explorer', 'Lab Bear']); each(s, 'attack trigger resolved'); ch(s, bf(s, 'Lander')); blk(s); dmg(s); next(s, 'main2');
    use(s, 'Lander', other, 0, n(2, 'Mountain')); res(s, 'Lander resolved', [[/search|library/i, 'Forest', 0]]); lands(s); cast(s, b2, 0, ['Forest', 'Temple of Abandon:G']); res(s, 'second Lab Bear resolved'); lands(s); lives(s);
  },
});
