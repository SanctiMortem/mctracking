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
  'R6-140'() {
    pre((s) => tapped(s, 1, bf(s, 'Arcane Signet', 1), bf(s, 'Lab Bear', 1)));
    const s = new S('R6-140', [{ battlefield: ['Yarus, Roar of the Old Gods', ...n(3, 'Mountain'), ...n(3, 'Forest'), 'Sol Ring'], hand: ['Ainok Survivalist', 'Beast Within'] }, { battlefield: ['Arcane Signet', 'Lab Bear'] }], { turn: 8 });
    const ai = inz(s, 'Ainok Survivalist', 'hand'); s.show('start'); costs(s, ai, 0, { faceDown: 'megamorph' }); cast(s, ai, 0, n(3, 'Mountain'), [], { faceDown: 'megamorph' }); res(s, 'face-down creature resolved'); ch(s, ai);
    att(s, [ai]); blk(s); dmg(s); each(s, "Yarus's draw resolved"); zone(s, 'hand'); who(s);
    cast(s, 'Beast Within', 0, n(3, 'Forest'), [[/target/i, ai, 0]]); res(s, 'Beast Within resolved'); others(s); zone(s, 'graveyard'); lives(s);
    res(s, "Yarus's death trigger resolved", [[/target/i, 'Arcane Signet', 0]]); ch(s, ai); each(s, "Ainok's trigger resolved"); ch(s, ai); others(s, 1); others(s); zones(s, 'graveyard');
  },
  'R6-141'() {
    const s = new S('R6-141', [{ battlefield: ['Tannuk, Steadfast Second', ...n(6, 'Mountain')], hand: ['Tri-Sentinel, Act of Vengeance', 'Meteor Golem'] }, { battlefield: ['Lab Dragon', 'Lab Dragon', 'Birds of Paradise'] }, { battlefield: ['Lab Bear'] }], { turn: 8 });
    const [A, B] = perms(s, 'Lab Dragon', 1), bp = bf(s, 'Birds of Paradise', 1), be = bf(s, 'Lab Bear', 2), ts = inz(s, 'Tri-Sentinel, Act of Vengeance', 'hand'), mg = inz(s, 'Meteor Golem', 'hand');
    costs(s, ts, 0, { alt: 'warp' }); cast(s, ts, 0, n(3, 'Mountain'), [], { alt: 'warp' }); res(s, 'Tri-Sentinel resolved', [[/target/i, (q) => [A, be].filter((i) => q.among.includes(i)).slice(0, q.max), 0, true]]); each(s, 'trigger resolved'); ch(s, A, 'Lab Dragon A'); ch(s, ts); zone(s, 'graveyard', 2);
    costs(s, mg, 0, { alt: 'warp' }); cast(s, mg, 0, n(3, 'Mountain'), [], { alt: 'warp' }); res(s, 'Meteor Golem resolved', [[/target/i, B, 0]]); each(s, 'trigger resolved'); ch(s, mg); zone(s, 'graveyard', 1); s.note(`Lab Dragon A is in ${s.zoneOf(A)}, Lab Dragon B in ${s.zoneOf(B)}`);
    att(s, [[ts, 1], [mg, 2]]); tryBlk(s, 'Lab Dragon A alone blocks Tri-Sentinel', [[A, ts]]); blk(s, [[A, ts], [bp, ts]]);
    dmg(s, [[/divide/i, (q) => q.parts.map((p) => (p.id === A ? 3 : p.id === bp ? 1 : 3)), 0]]); ch(s, ts); zones(s, 'graveyard'); each(s, 'trigger resolved');
    goto_(s, 8, 'end'); s.show('end step'); each(s, 'end step trigger resolved'); zone(s, 'exile'); costs(s, ts); attempt(s, 'Tri-Sentinel cast from exile this turn', () => cast(s, ts, 0, 'self', [], {}, 'exile'));
    goto_(s, 11, 'main1'); zone(s, 'exile'); costs(s, ts); costs(s, mg); s.note(`runner: what each player may play now: ${JSON.stringify(s.snap?.overlay.mayPlay ?? s.snap?.overlay.permissions ?? null, (_, v) => (typeof v === 'string' && s.t.cards[v] ? s.name(v) : v))}`);
    attempt(s, 'Tri-Sentinel cast from exile on the later turn, cost paid by hand (6 lands)', () => cast(s, ts, 0, 'self', [], {}, 'exile'));
  },
  'R6-142'() {
    const s = new S('R6-142', [{ battlefield: ['Hellkite Charger', 'Noble Hierarch', ...n(6, 'Mountain')] }, {}], { turn: 8 });
    const hc = bf(s, 'Hellkite Charger'); order(s, /Hellkite Charger/i, /Hierarch|exalted/i);
    att(s, [hc]); res(s, 'exalted resolved'); ch(s, hc); res(s, "Charger's trigger resolved", [[/pay/i, (q, t) => (q.kind === 'may' ? true : src(t, [...n(6, 'Mountain'), 'Noble Hierarch:G'])), 0]]); others(s); lands(s); float(s);
    blk(s); dmg(s); goto_(s, 8, 'beginning_of_combat'); s.show('the additional combat'); lands(s);
    att(s, [hc]); res(s, 'exalted resolved'); ch(s, hc); res(s, "Charger's trigger resolved"); others(s); blk(s); dmg(s); ch(s, hc);
    for (let k = 0; k < 4 && s.t.step !== 'main2' && s.t.step !== 'beginning_of_combat'; k++) around(s); who(s); lives(s);
  },
  'R6-143'() {
    const s = new S('R6-143', [{ battlefield: ['Vorinclex, Voice of Hunger', 'Vaultborn Tyrant', ...n(4, 'Forest')], hand: ['Beast Within'] }, { battlefield: ['Lab Dragon', 'Mountain', 'Mountain'], hand: ['Lab Bolt'] }], { turn: 8 });
    const vo = bf(s, 'Vorinclex, Voice of Hunger'), vt = bf(s, 'Vaultborn Tyrant'), [mA, mB] = perms(s, 'Mountain', 1);
    att(s, [vo, vt]); blk(s, [['Lab Dragon', vt]]); dmg(s, [[/divide/i, { divide: [6, 0] }, 0]]); zones(s, 'graveyard'); each(s, 'trigger resolved'); lives(s); zone(s, 'hand'); const tk = bf(s, 'Vaultborn Tyrant'); ch(s, tk, 'the token');
    next(s, 'main2'); for (const f of perms(s, 'Forest').slice(0, 2)) { use(s, f, mana, 0, []); float(s); who(s); s.note(`stack: ${s.snap.stack.items.length} item(s)`); }
    cast(s, 'Beast Within', 0, [], [[/target/i, tk, 0]]); float(s); cast(s, 'Lab Bolt', 1, [mA].map(() => 'Mountain'), [[/target/i, vo, 1]]); float(s); s.note(`Mountain A tapped: ${s.t.cards[mA].tapped}, Mountain B tapped: ${s.t.cards[mB].tapped}`);
    res(s, 'Lab Bolt resolved'); ch(s, vo); res(s, 'Beast Within resolved'); each(s, 'trigger resolved'); others(s); lives(s); zone(s, 'hand'); float(s);
    tapped(s, 1, mB); s.note('runner: Mountain B is tapped by hand too, only to see which of the two untaps');
    goto_(s, 9, 'upkeep'); s.show("Opp's upkeep, turn 9"); s.note(`Mountain A tapped: ${s.t.cards[mA].tapped}, Mountain B tapped: ${s.t.cards[mB].tapped}`);
  },
  'R6-144'() {
    const s = new S('R6-144', [{ battlefield: ['Planet Killer', ...n(3, 'Forest'), ...n(3, 'Plains'), ...n(3, 'Island')], hand: ['Captain Kirk, Boldly Going'], graveyard: ['Starship Enterprise'], library: ['Sol Ring', 'Lab Bear', 'Lab Elf', 'Mind Stone', 'Forest', 'Island'] }, { battlefield: [...n(5, 'Island'), 'Dryad Arbor'] }], { turn: 8 });
    const pk = bf(s, 'Planet Killer'); lib(s); cast(s, 'Captain Kirk, Boldly Going', 0, ['Forest', 'Plains', 'Island', 'Forest']); res(s, 'Kirk resolved'); res(s, "Kirk's trigger resolved", KIRK); zone(s, 'hand'); zone(s, 'graveyard'); lib(s);
    cast(s, 'Starship Enterprise', 0, ['Forest', ...n(2, 'Plains'), ...n(2, 'Island')]); res(s, 'Enterprise resolved'); const en = bf(s, 'Starship Enterprise'); ch(s, en); abs(s, en);
    use(s, en, says(/station|charge/i), 0, [], [[/tap|station/i, 'Captain Kirk, Boldly Going', 0]]); res(s, 'station resolved'); ch(s, en); ch(s, bf(s, 'Captain Kirk, Boldly Going')); ch(s, pk);
    nobody(s, 0, ['Planet Killer']); if (s.t.step !== 'declare_attackers') att(s, [pk]); s.show('attack');
    tryBlk(s, 'Dryad Arbor blocks Planet Killer', [[bf(s, 'Dryad Arbor', 1), pk]]); blk(s); dmg(s); each(s, 'trigger resolved'); ch(s, pk); lands(s, 1);
  },
  'R6-145'() {
    const s = new S('R6-145', [{ battlefield: ['Blinding Angel', 'Linvala, Shield of Sea Gate', 'Ramunap Excavator', 'Shardless Agent', 'Bramblewood Paragon'] }, { battlefield: ['Lab Dragon', 'Plains'], hand: ['Swords to Plowshares'] }], { turn: 8 });
    const an = bf(s, 'Blinding Angel'), li = bf(s, 'Linvala, Shield of Sea Gate'), dr = bf(s, 'Lab Dragon', 1); others(s);
    next(s, 'beginning_of_combat', [[/target/i, dr, 0]]); s.show('beginning of combat'); each(s, "Linvala's trigger resolved"); ch(s, dr);
    att(s, [an]); cast(s, 'Swords to Plowshares', 1, ['Plains'], [[/target/i, an, 1]]); abs(s, li); use(s, li, other, 0, []); s.show('Linvala sacrificed'); res(s, "Linvala's ability resolved", [[/./, /hexproof/i, 0]]); ch(s, an); others(s); res(s, 'Swords resolved'); lives(s);
    tryBlk(s, 'Lab Dragon blocks Blinding Angel', [[dr, an]]); blk(s); dmg(s); each(s, 'trigger resolved');
    goto_(s, 9, 'main1'); ch(s, dr); tryAtt(s, 'Opp attacks You with Lab Dragon on turn 9', [[dr, 0]]);
    s.note('runner: the steps of turn 9 from here, one round of passing at a time'); for (let k = 0; k < 8 && s.t.turn === 9; k++) { around(s); who(s); }
    goto_(s, 11, 'main1'); goto_(s, 11, 'beginning_of_combat'); tryAtt(s, 'Opp attacks You with Lab Dragon on turn 11', [[dr, 0]]);
  },
  'R6-146'() {
    const s = new S('R6-146', [{ battlefield: ['Drumbellower', 'Lab Bear', 'Felidar Retreat', ...n(3, 'Plains')], hand: ['Fabled Passage', 'Sol Ring', 'Mind Stone'], library: ['Lab Elf', 'Plains'] }, {}], { turn: 8 });
    cast(s, 'Sol Ring', 0, ['Plains']); res(s, 'Sol Ring resolved'); cast(s, 'Mind Stone', 0, ['Sol Ring']); res(s, 'Mind Stone resolved'); s.land('Fabled Passage'); W(s, [[/choose 1|choose one/i, { modes: [0] }, 0]], () => { s.replies(); res(s, 'landfall resolved'); }); s.show('after the landfall'); const pa = bf(s, 'Fabled Passage'); ch(s, bf(s, 'Cat Beast'));
    att(s, ['Drumbellower', 'Lab Bear']); use(s, pa, other, 0, []); res(s, 'Fabled Passage resolved', [[/search|library/i, 'Plains', 0], [/choose 1|choose one/i, { modes: [1] }, 0]]); lands(s); each(s, 'landfall resolved'); others(s);
    blk(s); dmg(s); s.show('before the end of the turn'); goto_(s, 9, 'upkeep'); s.show("Opp's upkeep, turn 9"); others(s); lands(s);
  },
  'R6-147'() {
    pre((s) => tapped(s, 1, bf(s, 'Lab Bear', 1)));
    const s = new S('R6-147', [{ battlefield: ['Scourge of Valkas', 'Lab Dragon', ...n(8, 'Mountain')], hand: ['Scourge of Valkas'] }, { battlefield: ['Lab Bear', 'Plains'], hand: ['Swords to Plowshares'] }], { turn: 8 });
    const A = bf(s, 'Scourge of Valkas'), B = inz(s, 'Scourge of Valkas', 'hand'), bear = bf(s, 'Lab Bear', 1); cast(s, B, 0, n(5, 'Mountain'));
    res(s, 'Scourge B resolved', SCOURGE(bear)); s.note(`the triggers on the stack, bottom first: ${s.snap.stack.items.map((i) => `source ${i.source.iid === A ? 'A' : i.source.iid === B ? 'B' : s.name(i.source.iid)} → ${JSON.stringify(i.targets, (_, v) => (typeof v === 'string' && s.t.cards[v] ? s.name(v) : v))}`).join(' || ')}`);
    cast(s, 'Swords to Plowshares', 1, ['Plains'], [[/target/i, B, 1]]); res(s, 'Swords resolved'); lives(s); each(s, 'Scourge trigger resolved'); lives(s); zones(s, 'graveyard'); zone(s, 'exile');
    att(s, [A, 'Lab Dragon']); blk(s); for (let k = 0; k < 3; k++) { use(s, A, other, 0, ['Mountain']); res(s, 'pump resolved'); } ch(s, A); lands(s); dmg(s);
  },
  'R6-148'() {
    const s = new S('R6-148', [{ battlefield: ['Ulamog, the Infinite Gyre', 'Evolutionary Leap', 'Forest'], graveyard: ['Lightning Bolt', 'Cultivate'], library: n(10, 'Forest') }, { battlefield: [...n(3, 'Mountain'), 'Sol Ring', 'Lab Bear', 'Lab Dragon'], graveyard: ['Lab Elf'] }, { battlefield: ['Lab Dragon', 'Island', 'Swamp'] }], { turn: 8 });
    trimLib(s, 0, 10); const ul = bf(s, 'Ulamog, the Infinite Gyre'); att(s, [ul]); res(s, 'annihilator resolved', [[/sacrific/i, ['Mountain', 'Mountain', 'Mountain', 'Sol Ring'], 1]]); zones(s, 'graveyard');
    blk(s, [[bf(s, 'Lab Dragon', 1), ul]]); dmg(s); ch(s, ul); zones(s, 'graveyard'); next(s, 'main2'); lib(s, 0, 10);
    use(s, 'Evolutionary Leap', other, 0, ['Forest'], [[/sacrific/i, ul, 0]]); s.show('Leap activated'); zone(s, 'graveyard'); res(s, 'top resolved'); zones(s, 'graveyard'); lib(s, 0, 13); res(s, 'next resolved'); zone(s, 'hand'); lib(s, 0, 13); zones(s, 'graveyard');
  },
  'R6-149'() {
    const s = new S('R6-149', [{ battlefield: ['Marwyn, the Nurturer', 'Llanowar Elves', 'Elvish Mystic', ...n(7, 'Forest')], hand: ['Kindred Summons'], library: ['Forest', 'Elvish Archdruid', 'Lab Bear', 'Wood Elves', 'Sol Ring', 'Craterhoof Behemoth', 'Forest'] }, { battlefield: ['Mountain'], hand: ['Lab Bolt'] }, { battlefield: ['Lab Elf'] }], { turn: 8 });
    const mw = bf(s, 'Marwyn, the Nurturer'); lib(s); cast(s, 'Kindred Summons', 0, n(7, 'Forest')); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, 'Elvish Mystic', 1]]); res(s, 'Bolt resolved'); zone(s, 'graveyard');
    res(s, 'Summons resolved', [[/creature type/i, 'Elf', 0]]); others(s); lib(s, 0, 20); for (let k = 0; k < 5 && s.snap.stack.items.length; k++) { res(s, 'trigger resolved', [[/search|library/i, 'Forest', 0]]); ch(s, mw); } lands(s); lib(s, 0, 20);
    use(s, mw, mana, 0, []); float(s); s.note(`stack: ${s.snap.stack.items.length} item(s)`); who(s);
  },
  'R6-150'() {
    pre((s) => { const [a, b] = perms(s, 'Lab Bear'); counters(s, a, '+1/+1', 1); counters(s, b, '+1/+1', 1); counters(s, bf(s, 'Lab Elf'), '+1/+1', 2); counters(s, bf(s, 'Lab Bear', 1), '+1/+1', 1, 1); });
    const s = new S('R6-150', [{ battlefield: ['Lab Bear', 'Lab Bear', 'Lab Elf', 'Lab Dragon', ...n(3, 'Forest')], hand: ['Inspiring Call'] }, { battlefield: ['Lab Bear', ...n(4, 'Plains'), 'Mountain'], hand: ['Wrath of God', 'Lab Bolt'] }], { turn: 8 });
    const [a, b] = perms(s, 'Lab Bear'); startAt(s, 8, 0, 'end'); goto_(s, 9, 'main1'); s.show("Opp's main 1"); zone(s, 'hand');
    cast(s, 'Wrath of God', 1, n(4, 'Plains')); cast(s, 'Inspiring Call', 0, n(3, 'Forest')); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, a, 1]]);
    res(s, 'Bolt resolved'); zone(s, 'graveyard'); res(s, 'Call resolved'); zone(s, 'hand'); others(s); res(s, 'Wrath resolved'); s.note(`Bear A is in ${s.zoneOf(a)}, Bear B in ${s.zoneOf(b)}`); others(s); zones(s, 'graveyard');
  },
  'R6-151'() {
    const s = new S('R6-151', [{ battlefield: ['Aerid Konstrari', 'Forest', ...n(3, 'Mountain')], hand: ["Tyvar's Stand"] }, { battlefield: ['Swamp', 'Mountain'], hand: ['Terminate'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 8 });
    const ae = bf(s, 'Aerid Konstrari'); att(s, [ae]); cast(s, 'Swords to Plowshares', 2, ['Plains'], [[/target/i, ae, 2]]); costs(s, inz(s, "Tyvar's Stand", 'hand'), 0, { x: 3 }); cast(s, "Tyvar's Stand", 0, ['Forest', ...n(3, 'Mountain')], [[/target/i, ae, 0]], { x: 3 }); lands(s);
    res(s, 'Stand resolved'); ch(s, ae); res(s, 'Swords resolved'); ch(s, ae); lives(s); blk(s); attempt(s, 'Opp casts Terminate on Aerid', () => cast(s, 'Terminate', 1, ['Swamp', 'Mountain'], [[/target/i, ae, 1]]));
    dmg(s); goto_(s, 9, 'main1'); s.show("Opp's turn 9"); ch(s, ae); others(s);
  },
  'R6-152'() {
    const s = new S('R6-152', [{ battlefield: ['Beorn the Fierce', 'Werebear', 'Lab Elf', 'Forest'], hand: ['Worldly Tutor'], library: ['Forest', 'Sol Ring', 'Gigantic Big Bear', 'Forest', 'Forest'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 8 });
    const el = bf(s, 'Lab Elf'), bo = bf(s, 'Beorn the Fierce'); next(s, 'beginning_of_combat', [[/target/i, el, 0]]); s.show('beginning of combat');
    cast(s, 'Worldly Tutor', 0, ['Forest']); res(s, 'Tutor resolved', [[/search|library/i, 'Gigantic Big Bear', 0]]); lib(s); res(s, "Beorn's trigger resolved"); ch(s, el); others(s); zone(s, 'hand');
    next(s, 'main2'); cast(s, 'Swords to Plowshares', 1, ['Plains'], [[/target/i, bo, 1]]); res(s, 'Swords resolved'); lives(s); ch(s, el); others(s); goto_(s, 9, 'main1'); ch(s, el); goto_(s, 10, 'main1'); ch(s, el);
  },
  'R6-153'() {
    const s = new S('R6-153', [{ battlefield: ['Birthing Pod', 'Seedguide Ash', 'Swamp'], library: ['Forest', 'Cinder Glade', 'Bayou', 'Goreclaw, Terror of Qal Sisma', 'Craterhoof Behemoth', 'Kokusho, the Evening Star', 'Swamp'] }, { battlefield: ['Swamp', 'Mountain'], hand: ['Terminate'] }], { turn: 8 });
    trimLib(s, 0, 7); const po = bf(s, 'Birthing Pod'); abs(s, po); use(s, po, other, 0, ['Swamp'], [[/life|phyrexian/i, (q) => (q.kind === 'number' ? 1 : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /life/i.test(o))) : true), 0], [/sacrific/i, 'Seedguide Ash', 0]]); s.show('Pod activated'); lives(s);
    res(s, 'top resolved', [[/search|library/i, ['Forest', 'Cinder Glade', 'Bayou'], 0]]); lands(s); res(s, 'next resolved', [[/search|library/i, 'Kokusho, the Evening Star', 0]]); others(s); lib(s);
    cast(s, 'Terminate', 1, ['Swamp', 'Mountain'], [[/target/i, 'Kokusho, the Evening Star', 1]]); res(s, 'Terminate resolved'); each(s, "Kokusho's trigger resolved"); lives(s); zones(s, 'graveyard');
  },
  'R6-154'() {
    pre((s) => counters(s, bf(s, Sk), '+1/+1', 1));
    const s = new S('R6-154', [{ battlefield: [Sk, 'Hardened Scales', "Rogue's Passage", ...n(4, 'Mountain'), ...n(3, 'Forest')], hand: ['Invigorating Surge'] }, { battlefield: ['Lab Bear', 'Mountain'], hand: ['Lab Bolt'] }], { turn: 8 });
    const sk = bf(s, Sk); ch(s, sk); use(s, "Rogue's Passage", other, 0, n(4, 'Mountain'), [[/target/i, sk, 0]]); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, sk, 1]]); cast(s, 'Invigorating Surge', 0, n(3, 'Forest'), [[/target/i, sk, 0]]);
    res(s, 'Surge resolved'); ch(s, sk); res(s, 'Bolt resolved'); ch(s, sk); res(s, 'Passage ability resolved'); ch(s, sk);
    att(s, [sk]); tryBlk(s, 'Lab Bear blocks Skullbriar', [[bf(s, 'Lab Bear', 1), sk]]); blk(s); dmg(s); each(s, 'trigger resolved'); ch(s, sk);
  },
  'R6-155'() {
    const s = new S('R6-155', [{ battlefield: ['Lab Bear', 'Lab Elf', ...n(4, 'Plains'), ...n(4, 'Forest')], hand: ['Final Showdown', 'Overlord of the Hauntwoods'] }, { battlefield: ['Lab Dragon', 'Rhonas the Indomitable'] }], { turn: 6 });
    s.note('runner: Overlord of the Hauntwoods is really cast for impending on turn 6, your turn before'); const ov = inz(s, 'Overlord of the Hauntwoods', 'hand'); cast(s, ov, 0, n(3, 'Forest'), [], { alt: 'impending' }); each(s, 'top resolved'); ch(s, ov); goto_(s, 7, 'main1'); ch(s, ov); goto_(s, 8, 'main1'); s.show('turn 8, main 1'); ch(s, ov); abs(s, ov); lives(s);
    cast(s, 'Final Showdown', 0, [...n(4, 'Plains'), ...n(4, 'Forest')], [[/choose/i, { modes: [0, 1, 2] }, 0]]); s.show('Showdown cast'); lands(s);
    res(s, 'Showdown resolved', [[/choose|indestructible/i, 'Lab Bear', 0]]); others(s); others(s, 1); zones(s, 'graveyard'); ch(s, ov); abs(s, ov);
    goto_(s, 8, 'end'); s.show('your end step'); each(s, "Overlord's trigger resolved"); ch(s, ov);
  },
  'R6-156'() {
    pre((s) => { counters(s, onBoard(s), '+1/+1', 3); counters(s, bf(s, 'Lab Dragon', 1), '+1/+1', 1, 1); });
    const s = new S('R6-156', [{ command: [Sk], battlefield: ['Lab Bear', 'Branching Evolution', ...n(4, 'Swamp')], hand: ["Astarion's Thirst"] }, { battlefield: ['Lab Dragon', 'Swamp', ...n(2, 'Mountain')], hand: ['Lab Bolt', 'Terminate'] }], { turn: 8 });
    const sk = bf(s, Sk); s.will(/command zone/i, true, 0, true); ch(s, sk); ch(s, bf(s, 'Lab Dragon', 1)); cast(s, "Astarion's Thirst", 0, n(4, 'Swamp'), [[/target/i, 'Lab Dragon', 0]]); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, sk, 1]]);
    res(s, 'Bolt resolved'); ch(s, sk); res(s, 'Thirst resolved', [[/commander|counter/i, sk, 0]]); ch(s, sk); ch(s, bf(s, 'Lab Bear')); zones(s, 'exile');
    cast(s, 'Terminate', 1, ['Swamp', 'Mountain'], [[/target/i, sk, 1]]); res(s, 'Terminate resolved'); zone(s, 'command'); zone(s, 'graveyard'); s.note(`Skullbriar is in ${s.zoneOf(sk)}, counters ${JSON.stringify(s.t.cards[sk].counters)}`);
  },
  'R6-157'() {
    const s = new S('R6-157', [{ battlefield: n(8, 'Mountain'), hand: ['Myojin of Roaring Blades'] }, { battlefield: ['Lab Dragon', 'Rhonas the Indomitable', ...n(2, 'Mountain')], hand: n(2, 'Lightning Bolt') }], { turn: 8 });
    const dr = bf(s, 'Lab Dragon', 1), rh = bf(s, 'Rhonas the Indomitable', 1); cast(s, 'Myojin of Roaring Blades', 0, n(8, 'Mountain')); res(s, 'Myojin resolved'); const my = bf(s, 'Myojin of Roaring Blades'); ch(s, my); next(s, 'beginning_of_combat');
    for (let k = 0; k < 2; k++) { cast(s, 'Lightning Bolt', 1, ['Mountain'], [[/target/i, my, 1]]); res(s, 'Bolt resolved'); ch(s, my); }
    use(s, my, other, 0, [], [[/target/i, ['p1', dr, rh], 0]]); s.show('ability activated'); zone(s, 'graveyard'); who(s); res(s, "Myojin's ability resolved"); lives(s); others(s, 1); zones(s, 'graveyard');
  },
  'R6-158'() {
    const s = new S('R6-158', [{ battlefield: ['Evolutionary Leap', 'Sylvan Safekeeper', 'Lab Bear', ...n(3, 'Forest')], graveyard: ['Sol Ring', 'Cultivate', 'Rampant Growth'], hand: ['Reap'], library: ['Forest', 'Arcane Signet', 'Elvish Mystic', 'Forest'] }, { battlefield: ['Gravecrawler', 'Whip of Erebos', Sk, 'Swamp', ...n(2, 'Mountain')], hand: ['Terminate', 'Lab Bolt'] }], { turn: 8 });
    const sf = bf(s, 'Sylvan Safekeeper'), gc = bf(s, 'Gravecrawler', 1); use(s, 'Evolutionary Leap', other, 0, ['Forest'], [[/sacrific/i, 'Lab Bear', 0]]); res(s, 'Leap resolved'); zone(s, 'hand'); lib(s, 0, 16);
    const RG = (names) => [[/target/i, (q) => (q.among.includes('p1') ? ['p1'] : names.map((x) => q.among.find((i) => s.name(i) === x)).filter(Boolean)), 0, true]];
    attempt(s, 'Reap with four targets, Rampant Growth too', () => { prio(s, 0); return W4(s, RG(['Sol Ring', 'Cultivate', 'Lab Bear', 'Rampant Growth']), () => s.put('Reap', 0, {}, { pay: n(2, 'Forest'), hold: true }), 3); });
    cast(s, 'Reap', 0, n(2, 'Forest'), RG(['Sol Ring', 'Cultivate', 'Lab Bear'])); s.show('Reap cast'); lands(s);
    cast(s, 'Terminate', 1, ['Swamp', 'Mountain'], [[/target/i, sf, 1]]); use(s, sf, other, 0, [], [[/sacrific/i, 'Forest', 0], [/target/i, sf, 0]]); lands(s); res(s, "Safekeeper's ability resolved"); ch(s, sf); res(s, 'Terminate resolved'); ch(s, sf);
    cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, gc, 1]]); res(s, 'Bolt resolved'); zone(s, 'graveyard', 1); res(s, 'Reap resolved'); zone(s, 'hand'); zone(s, 'graveyard');
  },
  'R6-159'() {
    pre((s) => s.setup({ type: 'token_create', seat: 0, def: predefinedTokenDef('Treasure'), count: 8 }));
    const s = new S('R6-159', [{ battlefield: ["Caretaker's Talent", 'Revel in Riches', 'Swamp', 'Mountain', ...n(2, 'Plains'), ...n(3, 'Forest')], hand: ['Terminate'] }, { battlefield: ['Lab Dragon', ...n(3, 'Forest')], hand: ['Beast Within'] }], { turn: 8 });
    const ta = bf(s, "Caretaker's Talent"), tr = () => s.note(`Treasures: ${perms(s, 'Treasure').length}`); ch(s, ta); abs(s, ta); tr(); cast(s, 'Terminate', 0, ['Swamp', 'Mountain'], [[/target/i, 'Lab Dragon', 0]]); res(s, 'Terminate resolved'); each(s, 'trigger resolved'); tr(); zone(s, 'hand');
    use(s, ta, LEVEL(2), 0, ['Plains']); res(s, 'level 2 resolved', [[/target/i, 'Treasure', 0]]); ch(s, ta); each(s, 'trigger resolved'); tr(); zone(s, 'hand');
    use(s, ta, LEVEL(3), 0, ['Plains', ...n(3, 'Forest')]); res(s, 'level 3 resolved'); ch(s, ta); lands(s); goto_(s, 9, 'main1');
    goto_(s, 10, 'upkeep'); s.show('your upkeep, turn 10'); tr(); zone(s, 'hand'); cast(s, 'Beast Within', 1, n(3, 'Forest'), [[/target/i, 'Treasure', 1]]); res(s, 'Beast Within resolved'); tr(); ch(s, bf(s, 'Beast')); each(s, 'top resolved'); tr(); zone(s, 'hand'); who(s); s.note(`lost: ${s.t.players.map((p) => `${p.name} ${p.lost ?? 'no'}`).join(', ')}`); goto_(s, 10, 'main1'); others(s);
  },
  'R6-160'() {
    const s = new S('R6-160', [{ battlefield: n(5, 'Island'), hand: ['Forceful Denial'], library: ['Island', 'Craterhoof Behemoth', 'Shardless Agent', 'Forest', 'Cultivate', 'Sol Ring', 'Swords to Plowshares'] }, { battlefield: ['Lab Bear', ...n(4, 'Plains')], hand: ['Wrath of God'] }], { turn: 8 });
    startAt(s, 8, 0, 'end'); goto_(s, 9, 'main1'); s.show("Opp's main 1"); lib(s); cast(s, 'Wrath of God', 1, n(4, 'Plains')); cast(s, 'Forceful Denial', 0, n(5, 'Island'), [[/target/i, 'Wrath of God', 0]]);
    res(s, "Denial's cascade resolved", [[/cast/i, 'Shardless Agent', 0]]); lib(s); res(s, "Agent's cascade resolved", [[/cast/i, 'Sol Ring', 0]]); lib(s);
    for (let k = 0; k < 5 && s.snap.stack.items.length; k++) res(s, 'top resolved'); others(s); others(s, 1); zones(s, 'graveyard'); zones(s, 'exile'); lib(s); 
  },
  'R6-161'() {
    const s = new S('R6-161', [{ battlefield: ['Rhonas the Indomitable', 'Lab Bear', ...n(6, 'Forest')] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 8 });
    const rh = bf(s, 'Rhonas the Indomitable'), be = bf(s, 'Lab Bear'); tryAtt(s, 'Rhonas attacks now', [[rh, 1]]); tryAtt(s, 'Rhonas and Lab Bear attack now', [[rh, 1], [be, 1]]);
    attempt(s, "Rhonas's ability with Rhonas as the target", () => use(s, rh, other, 0, n(3, 'Forest'), [[/target/i, { raw: [rh] }, 0]], { hold: true }) && s.reply({ raw: [rh] }) && s.snap.stack.items.length > 0);
    use(s, rh, other, 0, n(3, 'Forest'), [[/target/i, be, 0]]); res(s, 'pump resolved'); ch(s, be); ch(s, rh); att(s, [rh, be]);
    cast(s, 'Swords to Plowshares', 1, ['Plains'], [[/target/i, be, 1]]); use(s, rh, other, 0, n(3, 'Forest'), [[/target/i, be, 0]]); res(s, 'pump resolved'); ch(s, be); res(s, 'Swords resolved'); lives(s); combat(s); ch(s, rh); blk(s); dmg(s);
  },
  'R6-162'() {
    const s = new S('R6-162', [{ battlefield: ['Lita, Mechanical Engineer', 'Oswald Fiddlebender', 'Meteor Golem', ...n(5, 'Plains')], library: ['Sol Ring', 'Arcane Signet', 'Solemn Simulacrum', 'Plains'] }, {}], { turn: 8 });
    const lt = bf(s, 'Lita, Mechanical Engineer'), os = bf(s, 'Oswald Fiddlebender'), mg = bf(s, 'Meteor Golem'); use(s, lt, other, 0, n(4, 'Plains')); s.show('Lita activated'); attempt(s, "Oswald's ability with Lita's on the stack", () => use(s, os, other, 0, ['Plains'], [[/sacrific/i, mg, 0]]));
    res(s, "Lita's ability resolved"); const ze = bf(s, 'Zeppelin'); ch(s, ze); abs(s, ze); use(s, os, other, 0, ['Plains'], [[/sacrific/i, ze, 0]]); s.show('Oswald activated'); res(s, "Oswald's ability resolved", [[/search|library/i, 'Sol Ring', 0]]); others(s);
    att(s, [mg]); blk(s); dmg(s); goto_(s, 8, 'end'); s.show('your end step'); each(s, "Lita's trigger resolved"); others(s);
  },
  'R6-163'() {
    const s = new S('R6-163', [{ battlefield: [...n(3, 'Forest'), ...n(3, 'Swamp')], hand: ['Aftermath Analyst'], graveyard: ['Bojuka Bog', 'Dryad Arbor', 'Forest'], library: ['Mountain', 'Sol Ring', 'Cultivate', 'Forest'] }, { battlefield: ['Mountain'], hand: ['Lab Bolt'] }, { graveyard: ['Lab Bear', 'Mind Stone'] }, { graveyard: ['Lab Elf'] }], { turn: 8 });
    cast(s, 'Aftermath Analyst', 0, ['Forest', 'Swamp']); res(s, 'Analyst resolved'); const an = bf(s, 'Aftermath Analyst'); ch(s, an); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, an, 1]]); use(s, an, other, 0, [...n(2, 'Forest'), ...n(2, 'Swamp')]); s.show('Analyst sacrificed'); zone(s, 'graveyard');
    res(s, "Analyst's ability resolved", [[/target|which player/i, 'p2', 0]]); lands(s); others(s); for (let k = 0; k < 5 && s.snap.stack.items.length; k++) { res(s, 'top resolved'); zones(s, 'graveyard'); } zones(s, 'exile'); lands(s); s.note(`land plays on record this turn: ${JSON.stringify(s.t.players[0].landsPlayed ?? s.t.landsPlayed ?? s.snap?.overlay.landsPlayed ?? null)}`);
  },
  'R6-164'() {
    const s = new S('R6-164', [{ battlefield: ['Tireless Tracker', ...n(2, 'Forest'), ...n(2, 'Island')], hand: ['Forest', 'Growth Spiral'], library: ['Sol Ring', 'Island', 'Cultivate'] }, { battlefield: ['Mountain'], hand: ['Lab Bolt'] }], { turn: 8 });
    const tt = bf(s, 'Tireless Tracker'); s.act({ kind: 'play_land', seat: 0, iid: inz(s, 'Forest', 'hand') }, 'plays Forest'); s.replies(); res(s, 'landfall resolved'); ch(s, bf(s, 'Clue')); use(s, 'Clue', other, 0, ['Forest', 'Island']); s.show('Clue sacrificed'); zone(s, 'hand'); res(s, 'top resolved'); ch(s, tt); zone(s, 'hand'); res(s, 'next resolved'); ch(s, tt); zone(s, 'hand');
    cast(s, 'Growth Spiral', 0, ['Forest', 'Island']); res(s, 'Spiral resolved', [[/land/i, 'Island', 0]]); zone(s, 'hand'); lands(s); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, tt, 1]]); res(s, 'Bolt resolved'); zone(s, 'graveyard'); each(s, 'landfall resolved'); others(s);
    use(s, 'Clue', other, 0, ['Forest', 'Island']); s.show('second Clue sacrificed'); each(s, 'top resolved'); zone(s, 'hand'); zone(s, 'graveyard'); lands(s);
  },
  'R6-165'() {
    pre((s) => { onBoard(s, 0, 0, 'hand'); s.setup({ type: 'attach', seat: 1, iid: bf(s, 'Lab Blade', 1), to: bf(s, 'Lab Bear', 1) }); });
    const s = new S('R6-165', [{ command: ['Kaalia of the Vast'], battlefield: ['Lightning Greaves', 'Mountain', 'Plains', 'Swamp', 'Forest'], hand: ['Hellkite Tyrant'] }, { battlefield: ['Lab Bear', 'Lab Blade', 'Sol Ring', 'Plains'], hand: ['Swords to Plowshares'] }, { battlefield: ['Mind Stone'] }, {}], { turn: 8 });
    const gr = bf(s, 'Lightning Greaves'); s.will(/command zone/i, true, 0, true); costs(s, inz(s, 'Kaalia of the Vast', 'hand')); cast(s, 'Kaalia of the Vast', 0, ['Mountain', 'Plains', 'Swamp', 'Forest']); res(s, 'Kaalia resolved'); const ka = bf(s, 'Kaalia of the Vast'); use(s, gr, kw('equip'), 0, [], [[/target|equip/i, ka, 0]]); res(s, 'equipped'); ch(s, ka);
    att(s, [ka]); attempt(s, 'Opp casts Swords to Plowshares on Kaalia', () => cast(s, 'Swords to Plowshares', 1, ['Plains'], [[/target/i, { raw: [ka] }, 1]])); res(s, "Kaalia's trigger resolved", [[/./, 'Hellkite Tyrant', 0]]); const ty = bf(s, 'Hellkite Tyrant'); ch(s, ty); combat(s);
    blk(s); dmg(s); each(s, "Tyrant's trigger resolved"); others(s); others(s, 1); others(s, 2); next(s, 'main2');
    use(s, gr, kw('equip'), 0, [], [[/target|equip/i, ty, 0]]); res(s, 'equipped'); ch(s, ka); ch(s, ty); cast(s, 'Swords to Plowshares', 1, ['Plains'], [[/target/i, ka, 1]]); res(s, 'Swords resolved'); lives(s); zone(s, 'command'); zone(s, 'exile'); others(s); others(s, 1);
  },
  'R6-166'() {
    const s = new S('R6-166', [{ battlefield: ['Priest of Titania', 'Llanowar Elves', 'Elvish Mystic', ...n(4, 'Forest')], hand: ['Vitalize', 'Kindred Summons'], library: ['Wood Elves', 'Lab Bear', 'Elvish Archdruid', 'Forest', 'Marwyn, the Nurturer'] }, {}], { turn: 8 });
    trimLib(s, 0, 5); const three = ['Priest of Titania', 'Llanowar Elves', 'Elvish Mystic']; for (const x of three) use(s, x, mana, 0, []); float(s); use(s, 'Forest', mana, 0, []); float(s); cast(s, 'Vitalize', 0, []); float(s); res(s, 'Vitalize resolved'); lands(s);
    for (const x of three) use(s, x, mana, 0, []); float(s); cast(s, 'Kindred Summons', 0, []); float(s); res(s, 'Summons resolved', [[/creature type/i, 'Druid', 0]]); others(s); lib(s, 0, 8); each(s, 'trigger resolved'); const mw = bf(s, 'Marwyn, the Nurturer'), ar = bf(s, 'Elvish Archdruid'); ch(s, mw); float(s); lands(s);
    attempt(s, 'Archdruid tapped for mana', () => use(s, ar, mana, 0, [])); attempt(s, 'Marwyn tapped for mana', () => use(s, mw, mana, 0, [])); s.note('runner: the order of the library was fixed by the stage, its shuffle is not random'); 
  },
});
