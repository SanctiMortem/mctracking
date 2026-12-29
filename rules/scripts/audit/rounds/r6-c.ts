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
  act(a, label) { if (a.kind === 'cancel') this.taken = true; const r = super.act(a, label); if (!this.snap?.stack.items.length) this.lastStack = ''; return r; }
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

play({
  'R6-057'() {
    const s = new S('R6-057', [{ battlefield: n(7, 'Mountain'), hand: ["Ugin's Labyrinth", 'The One Ring', 'Cityscape Leveler', 'Mountain'] }, { battlefield: ['Lab Dragon', 'Mountain', ...n(2, 'Island')], hand: ['Lab Bolt', 'Counterspell'] }], { turn: 8 });
    W(s, [[/exile/i, 'Cityscape Leveler', 0], ], () => { s.land("Ugin's Labyrinth"); s.show('Labyrinth played'); res(s, 'trigger resolved', [[/Labyrinth.*\?|may/i, true, 0]]); });
    zone(s, 'exile'); zone(s, 'hand'); const lab = bf(s, "Ugin's Labyrinth"); abs(s, lab);
    cast(s, 'The One Ring', 0, ["Ugin's Labyrinth", 'Mountain', 'Mountain']); lands(s); float(s); res(s, 'Ring resolved'); resAll(s, 'Ring trigger resolved');
    const ring = bf(s, 'The One Ring'); ch(s, ring); abs(s, ring);
    use(s, ring, other, 0, []); res(s, 'Ring ability resolved'); ch(s, ring); zone(s, 'hand');
    goto_(s, 9, 'main1');
    attempt(s, 'Opp casts Lab Bolt on You', () => cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, 'p0', 1]])); zones(s, 'hand');
    att(s, ['Lab Dragon'], 0); blk(s); dmg(s);
    goto_(s, 10, 'upkeep'); s.show('turn 10 upkeep'); resAll(s, 'upkeep trigger resolved'); lives(s);
    goto_(s, 10, 'main1'); zone(s, 'hand'); s.land('Mountain');
    use(s, lab, other, 0, []); if (s.snap.stack.items.length) res(s, 'Labyrinth ability resolved'); s.show('Leveler returned'); zones(s, 'exile');
    cast(s, 'Cityscape Leveler', 0, n(8, 'Mountain'), [[/target/i, ring, 0]]); s.show('Leveler cast'); lands(s);
    cast(s, 'Counterspell', 1, n(2, 'Island'), [[/target/i, 'Cityscape Leveler', 1]]);
    res(s, 'Counterspell resolved'); zone(s, 'graveyard'); res(s, 'Leveler trigger resolved'); others(s); zone(s, 'hand');
    use(s, ring, other, 0, []); res(s, 'Ring ability resolved'); ch(s, ring); zone(s, 'hand'); lives(s);
  },
  'R6-058'() {
    const s = new S('R6-058', [{ battlefield: ["Enchantress's Presence", ...n(3, 'Plains'), ...n(2, 'Forest')], hand: ['Elspeth Conquers Death'], graveyard: ['Destiny Spinner'] }, { battlefield: ['Rampaging Baloths', 'Lab Bear', ...n(4, 'Island')], hand: ['Arcane Signet', 'Mind Stone'] }], { turn: 8 });
    cast(s, 'Elspeth Conquers Death', 0, [...n(3, 'Plains'), ...n(2, 'Forest')]); s.show('Saga cast'); res(s, 'top resolved'); zone(s, 'hand');
    res(s, 'Saga resolved', [[/target/i, 'Rampaging Baloths', 0]]); const e = bf(s, 'Elspeth Conquers Death'); ch(s, e); res(s, 'chapter I resolved'); zones(s, 'exile');
    goto_(s, 9, 'main1'); costs(s, inz(s, 'Arcane Signet', 'hand', 1), 1); costs(s, inz(s, 'Mind Stone', 'hand', 1), 1);
    s.note('runner: Opp has 4 untapped Islands; the engine\'s pay sheet chooses what to tap'); cast(s, 'Arcane Signet', 1); res(s, 'Signet resolved'); lands(s, 1);
    goto_(s, 10, 'main1'); s.show('your first main phase'); ch(s, e); resAll(s, 'chapter II resolved'); ch(s, e);
    goto_(s, 11, 'main1'); const ms = inz(s, 'Mind Stone', 'hand', 1); costs(s, ms, 1); s.note('runner: the cost line of a creature card for Opp, asked of the Lab Bear card'); costs(s, bf(s, 'Lab Bear', 1), 1);
    attempt(s, 'Mind Stone with 2 Islands', () => cast(s, ms, 1, n(2, 'Island')));
    attempt(s, 'the same another way: 2 Islands tapped for mana first, then Mind Stone cast from the floating mana alone', () => { for (let k = 0; k < 2; k++) use(s, s.sources(['Island'], 1)[0].iid, mana, 1, []); float(s); return cast(s, ms, 1, []); });
    cast(s, ms, 1, n(4, 'Island')); res(s, 'Mind Stone resolved'); lands(s, 1);
    W(s, [[/target/i, 'Destiny Spinner', 0]], () => goto_(s, 12, 'main1')); s.show('your first main phase, third counter'); ch(s, e); s.note('the tax now, asked of the Mind Stone card'); costs(s, ms, 1); zone(s, 'hand');
    res(s, 'chapter III resolved', [[/choose one/i, /\+1\/\+1/, 0]]); ch(s, bf(s, 'Destiny Spinner')); zone(s, 'hand'); zones(s, 'graveyard'); zones(s, 'exile'); resAll(s);
  },
  'R6-059'() {
    const s = new S('R6-059', [{ battlefield: ['The Rise of Sozin', 'The Irencrag', ...n(6, 'Swamp')] }, {}, { graveyard: ['Kodama of the West Tree', 'Lab Bear', 'Meteor Golem'] }, {}], { turn: 7 });
    counters(s, bf(s, 'The Rise of Sozin'), 'lore', 2); startAt(s, 7, 3, 'end');
    goto_(s, 8, 'main1'); s.show('first main phase'); res(s, 'chapter III resolved'); const so = bf(s, 'Fire Lord Sozin'), ir = bf(s, 'The Irencrag'); ch(s, so); ch(s, ir);
    res(s, 'Irencrag trigger resolved', [[/Irencrag/i, true, 0]]); ch(s, ir); abs(s, ir);
    use(s, ir, kw('equip'), 0, n(3, 'Swamp'), [[/target|equip/i, so, 0]]); res(s, 'equipped'); ch(s, so); ch(s, ir);
    next(s, 'beginning_of_combat'); attempt(s, 'Sozin attacks Cara on turn 8', () => { down(s); up(s, [0]); const r = s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: so, defender: 2 }] }, 'attacks with Fire Lord Sozin→Cara'); return r; }); who(s); combat(s);
    goto_(s, 12, 'main1'); ch(s, so); ch(s, ir);
    att(s, [[so, 2]]); res(s, 'firebending resolved'); float(s); blk(s); float(s); dmg(s); float(s);
    s.note('runner: X is 5, paid with the floating mana and 2 Swamps');
    res(s, 'damage trigger resolved', [[/pay \{X\}/i, () => ({ x: 5, sources: s.sources(n(2, 'Swamp'), 0).map((x) => ({ iid: x.iid, index: x.index })) }), 0], [/target/i, ['Kodama of the West Tree', 'Lab Bear'], 0]]); float(s); lands(s);
    if (s.snap.stack.items.length) resAll(s, 'reflexive trigger resolved'); others(s); zone(s, 'graveyard', 2);
  },
  'R6-060'() {
    const s = new S('R6-060', [{ battlefield: ['Elturel Survivors', 'Island', 'Swamp'], hand: ['Ingenious Infiltrator'] }, { battlefield: [...n(5, 'Forest'), 'Lab Bear'] }, { battlefield: n(3, 'Forest') }], { turn: 8 });
    const su = bf(s, 'Elturel Survivors'); att(s, [[su, 1]]); ch(s, su); res(s, 'myriad resolved', [[/myriad/i, /A copy attacking Cara/, 0]]); const tk = perms(s, 'Elturel Survivors').find((i) => i !== su); combat(s); ch(s, su, 'the original'); ch(s, tk, 'the token');
    blk(s, [['Lab Bear', su]]); ch(s, su, 'the original'); ch(s, tk, 'the token');
    const inf = inz(s, 'Ingenious Infiltrator', 'hand'); use(s, inf, kw('ninjutsu'), 0, ['Island', 'Swamp'], [[/which unblocked/i, tk, 0]], { zone: 'hand' }); s.show('ninjutsu activated'); zone(s, 'hand'); s.note(`the token is in ${s.zoneOf(tk) ?? 'no zone'}`);
    res(s, 'ninjutsu resolved'); combat(s); ch(s, inf); zone(s, 'hand');
    dmg(s, [[/divide/i, { divide: [2, 3] }, 0]]); ch(s, su); zone(s, 'graveyard', 1); if (s.snap.stack.items.length) resAll(s, 'trigger resolved'); zone(s, 'hand'); next(s, 'main2'); s.show('after combat'); lives(s);
  },
  'R6-061'() {
    const s = new S('R6-061', [{ battlefield: ['The Irencrag', ...n(6, 'Island'), ...n(3, 'Mountain')], hand: ['Captain Howler, Sea Scourge', 'Mirrormade'] }, {}, {}], { turn: 8 });
    const ir = bf(s, 'The Irencrag'); cast(s, 'Captain Howler, Sea Scourge', 0, ['The Irencrag', 'Island', 'Mountain', 'Mountain']); lands(s); ch(s, ir); res(s, 'Howler resolved');
    res(s, 'Irencrag trigger resolved', [[/Irencrag/i, true, 0]]); ch(s, ir); abs(s, ir); const ho = bf(s, 'Captain Howler, Sea Scourge');
    use(s, ir, kw('equip'), 0, ['Mountain', 'Island', 'Island'], [[/target|equip/i, ho, 0]]); res(s, 'equipped'); ch(s, ho); ch(s, ir);
    cast(s, 'Mirrormade', 0, n(3, 'Island')); const mm = s.snap.stack.items.at(-1).source.iid; res(s, 'Mirrormade resolved', [[/copy/i, (q) => (q.kind === 'may' ? true : [ir]), 0, true]]); ch(s, mm); abs(s, mm); ch(s, ir);
    if (s.snap.stack.items.length) resAll(s); use(s, mm, mana, 0, []); float(s); s.show('copy tapped'); others(s);
  },
  'R6-062'() {
    const s = new S('R6-062', [{ command: ['Atla Palani, Nest Tender'], battlefield: ['Kozilek, Butcher of Truth', 'Lab Bear', 'Plains'], hand: ['Shields of Velis Vel'], library: n(10, 'Forest') }, { battlefield: n(4, 'Plains'), hand: ['Wrath of God'] }, {}, {}], { turn: 8 });
    const at = s.t.players[0].zones.command[0]; toBf(s, at); trimLib(s, 0, 10); const ko = bf(s, 'Kozilek, Butcher of Truth'), be = bf(s, 'Lab Bear');
    s.will(/command zone/i, false, 0, true);
    goto_(s, 9, 'main1'); s.show("Opp's main phase"); lib(s);
    cast(s, 'Wrath of God', 1, n(4, 'Plains')); cast(s, 'Shields of Velis Vel', 0, ['Plains'], [[/target/i, 'p0', 0]]); res(s, 'Shields resolved'); ch(s, at); ch(s, ko); ch(s, be);
    order(s, /Atla/i, /Kozilek/i); res(s, 'Wrath resolved'); zone(s, 'graveyard'); lib(s, 0, 16);
    res(s, 'first trigger resolved'); zone(s, 'graveyard'); lib(s, 0, 16);
    for (let k = 1; k <= 3 && s.snap.stack.items.length; k++) { res(s, `next trigger resolved (${k})`); lib(s, 0, 16); }
    resAll(s); zone(s, 'hand'); zone(s, 'command'); zones(s, 'graveyard'); lib(s, 0, 16);
  },
  'R6-063'() {
    const s = new S('R6-063', [{ battlefield: ['Bitterblossom', 'Exquisite Blood', 'Kambal, Profiteering Mayor', ...n(5, 'Plains'), ...n(2, 'Swamp')], hand: ['Exalted Sunborn', 'Raise the Alarm'] }, {}], { turn: 7 });
    startAt(s, 7, 1, 'end'); goto_(s, 8, 'upkeep'); s.show('upkeep, trigger');
    for (let k = 0; k < 6 && s.snap.stack.items.length; k++) { res(s, 'top resolved'); lives(s); }
    goto_(s, 8, 'main1'); const su = inz(s, 'Exalted Sunborn', 'hand'); costs(s, su); cast(s, su, 0, n(2, 'Plains'), [], { alt: 'warp' }); res(s, 'Sunborn resolved'); ch(s, su); resAll(s); lives(s);
    cast(s, 'Raise the Alarm', 0, n(2, 'Plains')); res(s, 'Alarm resolved'); while (s.snap.stack.items.length) { res(s, 'top resolved'); lives(s); }
    goto_(s, 8, 'end'); s.show('end step'); resAll(s, 'end step trigger resolved'); zone(s, 'exile'); lives(s);
    goto_(s, 10, 'upkeep'); s.show('turn 10 upkeep'); while (s.snap.stack.items.length) { res(s, 'top resolved'); lives(s); }
    goto_(s, 10, 'main1'); costs(s, su); attempt(s, 'Sunborn from exile for warp', () => cast(s, su, 0, n(2, 'Plains'), [], { alt: 'warp' }, 'exile'));
    if (s.zoneOf(su) === 'exile') cast(s, su, 0, n(5, 'Plains'), [], {}, 'exile'); resAll(s, 'Sunborn resolved'); lands(s); goto_(s, 11, 'upkeep'); s.show("Opp's turn 11"); ch(s, su); lives(s);
  },
  'R6-064'() {
    const s = new S('R6-064', [{ battlefield: ['Toph, the First Metalbender', 'Nissa, Resurgent Animist', 'Lotus Cobra'], hand: ['Darksteel Citadel', 'Sol Ring', 'Mind Stone'], library: ['Mountain', 'Lightning Bolt', 'Elvish Mystic', 'Forest'] }, {}, {}], { turn: 8 });
    order(s, /Cobra/i, /Nissa/i); s.will(/colou?r|mana/i, (q) => { const k = (q.options ?? []).findIndex((o) => /\{G\}|green/i.test(o)); return k < 0 ? 0 : k; }, 0, true); lib(s);
    s.land('Darksteel Citadel'); s.show('Citadel played'); res(s, 'top resolved'); float(s); res(s, 'next resolved'); float(s); lib(s); zone(s, 'hand');
    cast(s, 'Sol Ring', 0, []); float(s); res(s, 'Sol Ring resolved'); ch(s, bf(s, 'Sol Ring')); res(s, 'top resolved'); float(s); lib(s); zone(s, 'hand'); res(s, 'next resolved'); float(s);
    cast(s, 'Elvish Mystic', 0, []); float(s); res(s, 'Mystic resolved'); ch(s, bf(s, 'Elvish Mystic')); resAll(s);
    cast(s, 'Mind Stone', 0, []); float(s); res(s, 'Mind Stone resolved'); res(s, 'top resolved'); float(s); lib(s); zone(s, 'hand'); res(s, 'next resolved'); float(s); resAll(s); s.note(`land plays this turn on record: ${JSON.stringify(s.t.players[0].landsPlayed ?? s.t.landsPlayed ?? null)}`);
  },
  'R6-065'() {
    const s = new S('R6-065', [{ battlefield: ["Dollmaker's Shop // Porcelain Gallery", 'Lab Bear', ...n(9, 'Plains')], hand: ['Staff of the Storyteller'] }, { battlefield: ['Mountain'], hand: ['Lab Bolt'] }], { turn: 8 });
    const room = bf(s, "Dollmaker's Shop"), be = bf(s, 'Lab Bear'); s.setup({ type: 'choose', seat: 0, iid: room, key: 'door0', value: '1' }); ch(s, room); ch(s, be);
    cast(s, 'Staff of the Storyteller', 0, n(2, 'Plains')); res(s, 'Staff resolved'); res(s, 'top resolved'); resAll(s); const st = bf(s, 'Staff of the Storyteller'), sp = bf(s, 'Spirit'); ch(s, st); ch(s, sp);
    prio(s, 0); s.act({ kind: 'unlock', seat: 0, iid: room, door: 1, pay: { sources: s.sources(n(6, 'Plains'), 0) } }, 'unlocks Porcelain Gallery, 6 Plains'); s.replies(); s.show('unlocked'); who(s); ch(s, room); ch(s, be); ch(s, sp);
    att(s, [be]); res(s, 'Shop trigger resolved'); resAll(s); ch(s, be); ch(s, sp); ch(s, bf(s, 'Toy')); ch(s, st);
    cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, sp, 1]]); res(s, 'Bolt resolved'); ch(s, be); ch(s, bf(s, 'Toy')); ch(s, sp);
    blk(s); dmg(s); next(s, 'main2'); use(s, st, other, 0, ['Plains']); s.show('Staff activated'); ch(s, st); res(s, 'Staff ability resolved'); zone(s, 'hand'); ch(s, st);
  },
  'R6-066'() {
    const s = new S('R6-066', [{ battlefield: ['Djeru and Hazoret', 'Bane, Lord of Darkness', 'Anzrag, the Quake-Mole'], hand: ['Sisay, Weatherlight Captain', 'Nylea, Keen-Eyed'], library: ['Klothys, God of Destiny', ...n(5, 'Forest'), ...n(6, 'Island')] }, { battlefield: ['Lab Dragon'] }], { turn: 8 });
    const dh = bf(s, 'Djeru and Hazoret'), an = bf(s, 'Anzrag, the Quake-Mole'), ba = bf(s, 'Bane, Lord of Darkness'); zone(s, 'hand'); ch(s, dh);
    att(s, [dh, an]); ch(s, dh); res(s, 'trigger resolved', [[/exile|look|legendary/i, 'Klothys, God of Destiny', 0]]); zone(s, 'exile'); lib(s, 0, 8); ch(s, dh);
    blk(s, [['Lab Dragon', an]]); res(s, 'Anzrag trigger resolved'); ch(s, dh); ch(s, an);
    dmg(s, [[/target/i, 'p1', 0]]); zones(s, 'graveyard'); res(s, 'Bane trigger resolved', [[/draw/i, false, 1], [/battlefield|hand/i, 'Sisay, Weatherlight Captain', 0]]); if (s.snap.stack.items.length) resAll(s); zone(s, 'hand'); ch(s, dh); ch(s, ba); ch(s, bf(s, 'Sisay, Weatherlight Captain'));
    const kl = inz(s, 'Klothys, God of Destiny', 'exile'); next(s, 'end_of_combat'); next(s, 'beginning_of_combat'); s.show('the next combat');
    if (kl) { costs(s, kl); attempt(s, 'Klothys during combat', () => cast(s, kl, 0, [], [], {}, 'exile')); }
    att(s, [dh]); ch(s, dh); res(s, 'trigger resolved'); lib(s, 0, 8); zone(s, 'exile'); blk(s); dmg(s);
    next(s, 'main2'); s.show('second main phase'); if (kl && s.zoneOf(kl) === 'exile') { costs(s, kl); cast(s, kl, 0, [], [], {}, 'exile'); resAll(s, 'Klothys resolved'); ch(s, kl); } lives(s);
  },
  'R6-067'() {
    const s = new S('R6-067', [{ battlefield: ['Marisi, Breaker of the Coil', 'Vengeful Ancestor'] }, { battlefield: ['Lab Bear', 'Lab Elf', 'Lab Dragon', 'Mountain', 'Forest'], hand: ['Moss Viper', 'Lab Bolt'] }], { turn: 8 });
    const be = bf(s, 'Lab Bear', 1), el = bf(s, 'Lab Elf', 1), dr = bf(s, 'Lab Dragon', 1), all = () => { for (const i of [be, el, dr, bf(s, 'Moss Viper', 1)]) if (i) ch(s, i); };
    att(s, ['Marisi, Breaker of the Coil', 'Vengeful Ancestor'], 1, [[/target/i, dr, 0]]); res(s, 'Ancestor trigger resolved'); all();
    attempt(s, 'Opp casts Lab Bolt in this combat', () => cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, 'p0', 1]]));
    blk(s); dmg(s); while (s.snap.stack.items.length) res(s, 'top resolved'); all(); lives(s);
    s.note(`goads on record: ${JSON.stringify(s.snap.overlay.goaded ?? s.snap.overlay.goads ?? null)}`);
    goto_(s, 9, 'main1'); s.show("Opp's turn"); cast(s, 'Moss Viper', 1, ['Forest']); resAll(s, 'Viper resolved'); all();
    next(s, 'beginning_of_combat'); let k = 0;
    W(s, [[/attack .*with which creatures/i, () => (k++ === 0 ? [] : [be, el, dr]), 1, true]], () => around(s)); s.show('attack declared'); combat(s); who(s);
    if (s.t.step !== 'declare_attackers') { s.note('runner: the attack question took "nobody"; see the lines above'); }
    while (s.snap.stack.items.length) { res(s, 'top resolved'); lives(s); }
    attempt(s, 'Opp casts Lab Bolt in this combat', () => cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, 'p0', 1]]));
    blk(s); dmg(s);
  },
  'R6-068'() {
    const s = new S('R6-068', [{ battlefield: ['Toph, Hardheaded Teacher', ...n(5, 'Forest')], hand: ['Spelunking', 'Secret Tunnel'], library: ['Forest'] }, { battlefield: ['Mountain'], hand: ['Lab Bolt'] }], { turn: 8 });
    const A = s.all('Forest')[0]; s.note(`runner: Forest A is ${A}, the first Forest listed`);
    cast(s, 'Spelunking', 0, n(3, 'Forest'), [[/target/i, A, 0]]); s.show('Spelunking cast'); ch(s, A, 'A'); res(s, 'top resolved'); ch(s, A, 'A'); res(s, 'Spelunking resolved');
    res(s, 'its trigger resolved', [[/land|battlefield/i, 'Secret Tunnel', 0]]); lives(s); ch(s, bf(s, 'Secret Tunnel')); zone(s, 'hand');
    cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, A, 1]]); res(s, 'Bolt resolved'); ch(s, A, 'A'); if (s.snap.stack.items.length) resAll(s, 'return trigger resolved'); ch(s, A, 'A'); lands(s);
    use(s, A, mana, 0, []); float(s); ch(s, A, 'A'); const f = inz(s, 'Forest', 'hand'); if (f) { s.act({ kind: 'play_land', seat: 0, iid: f }, 'plays the drawn Forest'); s.replies(); } s.show('Forest played'); lands(s); lives(s);
  },
  'R6-069'() {
    const s = new S('R6-069', [{ battlefield: ['Fynn, the Fangbearer', 'Moss Viper', 'Dolmen Gate', "Innkeeper's Talent", ...n(4, 'Forest')] }, { battlefield: n(2, 'Mountain'), hand: ['Lab Bolt'] }, { battlefield: ['Lab Dragon'] }], { turn: 8 });
    const ta = bf(s, "Innkeeper's Talent"), fy = bf(s, 'Fynn, the Fangbearer'), vi = bf(s, 'Moss Viper'), dr = bf(s, 'Lab Dragon', 2); s.setup({ type: 'choose', seat: 0, iid: ta, key: 'level', value: '2' }); ch(s, ta); abs(s, ta);
    use(s, ta, says(/\{3\}\{G\}/), 0, n(4, 'Forest')); res(s, 'level 3'); ch(s, ta);
    next(s, 'beginning_of_combat', [[/target/i, fy, 0]]); s.show('beginning of combat'); resAll(s, 'Talent trigger resolved'); ch(s, fy); ch(s, vi);
    att(s, [[fy, 1], [vi, 2]]); blk(s, [[dr, vi]]);
    cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, fy, 1]]); s.show('Bolt cast'); res(s, 'top resolved', [[/ward|pay/i, true, 1]]); lands(s, 1); res(s, 'next resolved'); ch(s, fy);
    dmg(s); ch(s, vi); ch(s, dr); if (s.snap.stack.items.length) resAll(s, 'trigger resolved'); s.note(`Opp's record: life ${s.t.players[1].life}, poison ${JSON.stringify(s.t.players[1].poison ?? s.t.players[1].counters ?? null)}`); lives(s);
  },
  'R6-070'() {
    const s = new S('R6-070', [{ battlefield: [...n(8, 'Forest'), 'Zuran Orb'], hand: ['Baloth Prime', 'Forest'] }, {}], { turn: 8 });
    cast(s, 'Baloth Prime', 0, n(4, 'Forest')); res(s, 'Baloth resolved'); const ba = bf(s, 'Baloth Prime'), orb = bf(s, 'Zuran Orb'); ch(s, ba); abs(s, ba);
    goto_(s, 10, 'upkeep'); ch(s, ba, 'after the untap step'); goto_(s, 10, 'main1'); s.land('Forest');
    const tapped = (q) => { const f = q.among.filter((i) => s.name(i) === 'Forest'); return [f.find((i) => s.t.cards[i].tapped) ?? f[0]]; };
    use(s, ba, other, 0, n(4, 'Forest'), [[/sacrifice/i, tapped, 0]]); s.show('Baloth ability activated'); ch(s, ba); res(s, 'top resolved'); ch(s, ba); lives(s); res(s, 'next resolved'); lives(s); ch(s, ba);
    for (let k = 1; k <= 5; k++) { use(s, orb, other, 0, [], [[/sacrifice/i, tapped, 0]]); s.show(`Orb ${k} activated`); while (s.snap.stack.items.length) { res(s, 'top resolved'); lives(s); } ch(s, ba, `after Orb ${k}`); }
    others(s); lands(s); att(s, [ba]); blk(s); dmg(s);
  },
  'R6-071'() {
    const s = new S('R6-071', [{ battlefield: n(7, 'Mountain'), hand: ['Reckoner Bankbuster', 'Rocky Roads'] }, {}], { turn: 8 });
    cast(s, 'Reckoner Bankbuster', 0, n(2, 'Mountain')); res(s, 'Bankbuster resolved'); const bb = bf(s, 'Reckoner Bankbuster'); ch(s, bb); abs(s, bb);
    s.land('Rocky Roads'); s.show('Roads played'); const rr = bf(s, 'Rocky Roads'); ch(s, rr); abs(s, rr);
    use(s, rr, other, 0, n(2, 'Mountain')); s.show('Roads activated'); res(s, 'Roads ability resolved'); const pi = bf(s, 'Pilot'); ch(s, pi); if (pi) abs(s, pi);
    use(s, bb, other, 0, n(2, 'Mountain')); s.show('Bankbuster activated'); res(s, 'draw resolved'); ch(s, bb); zone(s, 'hand');
    goto_(s, 10, 'main1'); use(s, bb, kw('crew'), 0, [], [[/crew|tap/i, 'Pilot', 0]]); ch(s, pi); res(s, 'crewed'); ch(s, bb); ch(s, pi);
    att(s, [bb]); blk(s); dmg(s);
  },
  'R6-072'() {
    const s = new S('R6-072', [{ battlefield: ['Twinflame Tyrant', 'The Balrog of Moria', 'Mountain'], hand: ['Lab Bolt'] }, { battlefield: ['Lab Dragon'] }], { turn: 8 });
    const bg = bf(s, 'The Balrog of Moria'), dr = bf(s, 'Lab Dragon', 1); att(s, ['Twinflame Tyrant', bg]); blk(s, [[dr, bg]]);
    s.note('runner: the first answer is 3 to the Dragon and 5 to Opp, the second 6 and 2'); dmg(s, [[/divide/i, { divide: [3, 5] }, 0], [/divide/i, { divide: [6, 2] }, 0]]);
    ch(s, bg); zone(s, 'graveyard', 1); resAll(s); next(s, 'main2'); cast(s, 'Lab Bolt', 0, ['Mountain'], [[/target/i, 'p1', 0]]); res(s, 'Bolt resolved'); lives(s);
  },
  'R6-073'() {
    const s = new S('R6-073', [{ battlefield: ['Crystal Barricade', 'Lab Bear', 'Lab Dragon'] }, { battlefield: ['Lab Bear', ...n(6, 'Mountain')], hand: ['Blasphemous Act', ...n(3, 'Lab Bolt')] }, { battlefield: ['Lab Dragon'] }, {}], { turn: 8 });
    const be = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon'), wall = bf(s, 'Crystal Barricade'); goto_(s, 9, 'main1');
    attempt(s, 'Lab Bolt on You', () => cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, 'p0', 1]]));
    cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, be, 1]]); res(s, 'Bolt resolved'); ch(s, be);
    costs(s, inz(s, 'Blasphemous Act', 'hand', 1), 1); cast(s, 'Blasphemous Act', 1, n(4, 'Mountain')); res(s, 'Act resolved'); ch(s, be); ch(s, dr); ch(s, wall); zones(s, 'graveyard');
    cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, 'p0', 1]]); res(s, 'Bolt resolved'); lives(s);
  },
  'R6-074'() {
    const s = new S('R6-074', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Winding Constrictor', ...n(4, 'Forest'), ...n(3, 'Swamp')], hand: ['Invigorating Surge'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 8 });
    const sk = s.t.players[0].zones.command[0]; toBf(s, sk); counters(s, sk, '+1/+1', 3); s.note(`runner: casts of the commander from the command zone on record: ${JSON.stringify(s.t.players[0].commanderCasts)}`); ch(s, sk);
    cast(s, 'Invigorating Surge', 0, n(3, 'Forest'), [[/target/i, sk, 0]]); res(s, 'Surge resolved'); ch(s, sk);
    att(s, [sk]); blk(s); dmg(s); ch(s, sk); resAll(s, 'trigger resolved'); ch(s, sk);
    next(s, 'main2'); cast(s, 'Swords to Plowshares', 1, ['Plains'], [[/target/i, sk, 1]]);
    res(s, 'Swords resolved', [[/command zone/i, (q) => { s.note(`runner: when asked, Skullbriar is in ${s.zoneOf(sk)} with counters ${JSON.stringify(s.t.cards[sk].counters)}`); return true; }, 0]]); lives(s); zone(s, 'exile'); zone(s, 'command');
    costs(s, sk); cast(s, sk, 0, ['Forest', ...n(3, 'Swamp')], [], {}, 'command'); res(s, 'Skullbriar resolved'); ch(s, sk); lands(s);
  },
  'R6-075'() {
    const s = new S('R6-075', [{ battlefield: ['Elspeth Conquers Death', ...n(3, 'Island')], hand: ["Estrid's Invocation"] }, { battlefield: ['Rampaging Baloths'] }, { battlefield: ['Dragonborn Champion'] }], { turn: 7 });
    const el = bf(s, 'Elspeth Conquers Death'), inv = inz(s, "Estrid's Invocation", 'hand'); counters(s, el, 'lore', 1); startAt(s, 7, 2, 'end');
    goto_(s, 8, 'main1'); s.show('first main phase'); resAll(s, 'chapter II resolved'); ch(s, el);
    cast(s, inv, 0, n(3, 'Island')); res(s, 'Invocation resolved', [[/target/i, 'Rampaging Baloths', 0], [/copy/i, (q) => (q.kind === 'may' ? true : [el]), 0, true]]); ch(s, inv, 'the copy'); abs(s, inv); ch(s, el, 'the original'); resAll(s, 'chapter I resolved'); zones(s, 'exile');
    goto_(s, 11, 'upkeep'); s.show('turn 11 upkeep'); ch(s, inv, 'the copy'); ch(s, el, 'the original');
    res(s, 'upkeep trigger resolved', [[/target/i, 'Dragonborn Champion', 0], [/copy of/i, (q) => (q.kind === 'may' ? true : [el]), 0, true], [/exile/i, true, 0]]); ch(s, inv, 'the copy'); zones(s, 'exile'); resAll(s, 'chapter I resolved'); zones(s, 'exile'); s.show();
    goto_(s, 11, 'main1'); s.show('first main phase of turn 11'); ch(s, inv, 'the copy'); ch(s, el, 'the original'); for (let k = 0; k < 4 && s.snap.stack.items.length; k++) res(s, 'top resolved'); ch(s, inv, 'the copy'); ch(s, el, 'the original'); zones(s, 'graveyard'); zones(s, 'exile');
  },
  'R6-076'() {
    const s = new S('R6-076', [{ battlefield: n(8, 'Island'), hand: ['Meticulous Archive', 'Glen Elendra Guardian', 'Hydroelectric Specimen'], library: ['Island'] }, { battlefield: ['Mountain', 'Plains'], hand: ['Lab Bolt', 'Swords to Plowshares'] }], { turn: 8 });
    s.land('Meticulous Archive'); s.show('Archive played'); res(s, 'surveil resolved', [[/surveil|graveyard|top/i, { away: ['Island'] }, 0]]); zone(s, 'graveyard');
    cast(s, 'Glen Elendra Guardian', 0, n(3, 'Island')); resAll(s, 'Guardian resolved'); const gu = bf(s, 'Glen Elendra Guardian'); ch(s, gu);
    goto_(s, 9, 'main1'); lands(s); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, gu, 1]]);
    cast(s, 'Hydroelectric Specimen', 0, n(3, 'Island')); res(s, 'Specimen resolved', [[/target/i, 'Lab Bolt', 0]]); const sp = bf(s, 'Hydroelectric Specimen'); res(s, 'its trigger resolved', [[/change|target/i, true, 0]]); res(s, 'Bolt resolved'); ch(s, sp); ch(s, gu); lands(s); zones(s, 'hand');
    cast(s, 'Swords to Plowshares', 1, ['Plains'], [[/target/i, sp, 1]]); use(s, gu, other, 0, n(2, 'Island'), [[/target/i, 'Swords to Plowshares', 0]]); s.show('Guardian activated'); ch(s, gu); res(s, 'ability resolved'); zones(s, 'hand'); zones(s, 'graveyard'); lands(s); ch(s, gu); resAll(s);
    attempt(s, "Guardian's ability again, with no counter on it", () => use(s, gu, other, 0, 'self')); lives(s);
  },
  'R6-077'() {
    const s = new S('R6-077', [{ battlefield: ['Dolmen Gate', 'Lab Bear', 'Plains', 'Mountain', 'Forest'], hand: ['Legion Leadership // Legion Stronghold', 'Snakeskin Veil'] }, { battlefield: ['Lab Dragon', 'Mountain'], hand: ['Lab Bolt'] }], { turn: 8 });
    const be = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1); att(s, [be]); blk(s, [[dr, be]]);
    cast(s, 'Legion Leadership', 0, ['Plains', 'Mountain'], [[/target/i, be, 0]]); res(s, 'Leadership resolved'); ch(s, be);
    cast(s, 'Snakeskin Veil', 0, ['Forest'], [[/target/i, be, 0]]); res(s, 'Veil resolved'); ch(s, be);
    attempt(s, 'Lab Bolt on your Lab Bear', () => cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, be, 1]]));
    dmg(s); ch(s, be); ch(s, dr); dmg(s); ch(s, be); ch(s, dr); goto_(s, 9, 'upkeep'); ch(s, be, 'after the turn'); zones(s, 'graveyard');
  },
  'R6-078'() {
    const s = new S('R6-078', [{ battlefield: ['Traveling Chocobo', 'Rampaging Baloths', ...n(3, 'Forest')], library: ['Treetop Village', 'Birds of Paradise', 'Forest'] }, {}], { turn: 8 });
    const vi = s.t.players[0].zones.library[0], bi = s.t.players[0].zones.library[1], fo = s.t.players[0].zones.library[2];
    s.act({ kind: 'play_land', seat: 0, iid: vi }, 'plays Treetop Village from the top of the library'); s.replies(); s.show('Village played'); lands(s); while (s.snap.stack.items.length) res(s, 'top resolved');
    costs(s, bi); cast(s, bi, 0, ['Forest'], [], {}, 'library'); res(s, 'Birds resolved'); lib(s); resAll(s);
    attempt(s, 'the Forest from the top of the library', () => s.act({ kind: 'play_land', seat: 0, iid: fo }, 'plays Forest from the top of the library')); lib(s);
    goto_(s, 10, 'main1'); zone(s, 'hand'); s.note(`the drawn card is that Forest: ${s.zoneOf(fo) === 'hand'}`); s.act({ kind: 'play_land', seat: 0, iid: fo }, 'plays the drawn Forest'); s.replies(); s.show('Forest played'); while (s.snap.stack.items.length) res(s, 'top resolved');
    use(s, vi, other, 0, n(2, 'Forest')); res(s, 'Village animated'); ch(s, vi); s.note(`Beasts: ${perms(s, 'Beast').length}`); att(s, [vi]); blk(s); dmg(s);
  },
  'R6-079'() {
    const s = new S('R6-079', [{ battlefield: ['Toph, the First Metalbender', 'Mountain', 'Plains', ...n(2, 'Forest')], hand: ['Annie Joins Up', 'Elegant Parlor'] }, { battlefield: n(2, 'Swamp'), hand: ['Infernal Grasp'] }, { battlefield: ['Dragonborn Champion'] }, {}], { turn: 8 });
    cast(s, 'Annie Joins Up', 0, ['Mountain', 'Plains', ...n(2, 'Forest')]); res(s, 'Annie resolved', [[/target/i, 'Dragonborn Champion', 0]]); resAll(s, 'trigger resolved'); zone(s, 'graveyard', 2);
    s.land('Elegant Parlor'); const pa = bf(s, 'Elegant Parlor'); s.show('Parlor played'); resAll(s, 'surveil resolved', [[/surveil|graveyard|top/i, (q) => ({ top: q.cards, away: [] }), 0]]); ch(s, pa);
    goto_(s, 8, 'end', [[/target/i, pa, 0, true]]); s.show('end step'); while (s.snap.stack.items.length) { res(s, 'top resolved', []); ch(s, pa); }
    goto_(s, 9, 'main1'); cast(s, 'Infernal Grasp', 1, n(2, 'Swamp'), [[/target/i, pa, 1]]); res(s, 'Grasp resolved'); lives(s); ch(s, pa); for (let k = 0; k < 5 && s.snap.stack.items.length; k++) { res(s, 'top resolved', [...(/surveil/i.test(s.snap.stack.items.at(-1).text) ? [[/surveil|graveyard|top/i, (q) => ({ top: q.cards, away: [] }), 0]] : [])]); ch(s, pa); }
    lives(s); lib(s, 0, 3); zone(s, 'graveyard');
  },
  'R6-080'() {
    const s = new S('R6-080', [{ battlefield: [...n(2, 'Mountain'), ...n(2, 'Plains')], hand: ['Deflecting Palm', 'Legion Leadership // Legion Stronghold'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }], { turn: 8 });
    const dr = bf(s, 'Lab Dragon', 1); goto_(s, 9, 'main1'); att(s, [dr, 'Lab Bear'], 0); blk(s);
    cast(s, 'Deflecting Palm', 0, ['Mountain', 'Plains']); s.show('Palm cast'); res(s, 'Palm resolved', [[/source/i, dr, 0]]);
    cast(s, 'Legion Leadership', 0, ['Mountain', 'Plains'], [[/target/i, dr, 0]]); res(s, 'Leadership resolved'); ch(s, dr);
    dmg(s); resAll(s); lives(s); if (s.t.step === 'combat_damage') dmg(s); next(s, 'main2'); lives(s);
  },
  'R6-081'() {
    const s = new S('R6-081', [{ battlefield: n(5, 'Mountain'), hand: ['Cursed Mirror', 'Izzet Boilerworks'] }, { battlefield: ['Dryad Arbor', 'Lab Dragon'] }], { turn: 8 });
    const mi = inz(s, 'Cursed Mirror', 'hand'), ar = bf(s, 'Dryad Arbor', 1), dr = bf(s, 'Lab Dragon', 1), copy = (x) => [[/copy/i, (q) => (q.kind === 'may' ? true : [x]), 0, true]];
    cast(s, mi, 0, n(3, 'Mountain')); res(s, 'Mirror resolved', copy(ar)); ch(s, mi); abs(s, mi); use(s, mi, mana, 0, []); float(s);
    s.land('Izzet Boilerworks'); s.show('Boilerworks played'); ch(s, bf(s, 'Izzet Boilerworks')); res(s, 'trigger resolved', [[/return/i, mi, 0]]); zone(s, 'hand'); float(s); costs(s, mi);
    cast(s, mi, 0, n(2, 'Mountain')); float(s); res(s, 'Mirror resolved again', copy(dr)); ch(s, mi); abs(s, mi);
    att(s, [mi]); blk(s); dmg(s); goto_(s, 8, 'end'); ch(s, mi, 'in the end step'); goto_(s, 9, 'upkeep'); ch(s, mi, 'after cleanup'); abs(s, mi);
  },
  'R6-082'() {
    const s = new S('R6-082', [{ battlefield: ['Toph, the First Metalbender', 'Ozolith, the Shattered Spire', 'Haywire Mite', ...n(3, 'Forest')] }, { battlefield: ['Sol Ring'] }], { turn: 8 });
    const mi = bf(s, 'Haywire Mite'), oz = bf(s, 'Ozolith, the Shattered Spire'); abs(s, oz);
    use(s, oz, says(/"counter|add_counter|put_counter|\+1\/\+1/), 0, n(2, 'Forest'), [[/target/i, mi, 0]]); res(s, 'Ozolith ability resolved'); ch(s, mi);
    goto_(s, 8, 'end', [[/target/i, mi, 0]]); s.show('end step'); resAll(s, 'earthbend resolved'); ch(s, mi);
    goto_(s, 9, 'upkeep'); use(s, mi, other, 0, ['Forest'], [[/target/i, bf(s, 'Sol Ring', 1), 0]]); s.show('Mite activated'); while (s.snap.stack.items.length) { res(s, 'top resolved'); lives(s); ch(s, mi); } zones(s, 'exile');
  },
  'R6-083'() {
    const s = new S('R6-083', [{ battlefield: [...n(6, 'Plains'), 'Emeria, the Sky Ruin'], hand: ['Temple of Silence', 'Inkshield'], graveyard: ['Exalted Sunborn'], library: ['Plains'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }], { turn: 8 });
    s.land('Temple of Silence'); s.show('Temple played'); res(s, 'scry resolved', [[/scry|bottom|top/i, (q) => ({ top: q.cards, away: [] }), 0]]); lib(s, 0, 3);
    goto_(s, 10, 'upkeep'); s.show('turn 10 upkeep'); resAll(s); goto_(s, 10, 'main1'); zone(s, 'hand'); s.land('Plains'); s.show('Plains played');
    goto_(s, 11, 'main1'); att(s, ['Lab Dragon', 'Lab Bear'], 0); blk(s); const ink = inz(s, 'Inkshield', 'hand'); costs(s, ink); cast(s, ink, 0, ['Temple of Silence:B', ...n(4, 'Plains')]); lands(s); res(s, 'Inkshield resolved'); dmg(s); resAll(s); ch(s, bf(s, 'Inkling')); s.note(`Inklings: ${perms(s, 'Inkling').length}`); lives(s);
    goto_(s, 12, 'upkeep', [[/target/i, 'Exalted Sunborn', 0]]); s.show('turn 12 upkeep'); res(s, 'Emeria trigger resolved', [[/return|may|Emeria/i, true, 0]]); ch(s, bf(s, 'Exalted Sunborn')); goto_(s, 12, 'end'); resAll(s, 'end step'); goto_(s, 13, 'upkeep'); ch(s, bf(s, 'Exalted Sunborn'), 'in the next turn');
  },
  'R6-084'() {
    const s = new S('R6-084', [{ battlefield: ['Parallel Lives', 'Tendershoot Dryad', ...n(6, 'Forest')] }, { battlefield: n(2, 'Mountain'), hand: ['Pyroclasm'] }], { turn: 7 });
    const bless = () => s.note(`the city's blessing on record: ${JSON.stringify(Object.fromEntries(Object.entries(s.snap.overlay).filter(([k]) => /bless|ascend/i.test(k))))}`), dry = bf(s, 'Tendershoot Dryad'), sap = () => { s.note(`Saprolings: ${perms(s, 'Saproling').length}, permanents: ${s.t.players[0].zones.battlefield.length}`); for (const i of perms(s, 'Saproling')) ch(s, i); };
    startAt(s, 7, 1, 'end'); goto_(s, 8, 'upkeep'); s.show('turn 8 upkeep'); bless(); res(s, 'Dryad trigger resolved'); sap(); bless(); resAll(s);
    goto_(s, 9, 'upkeep'); s.show("Opp's upkeep"); res(s, 'Dryad trigger resolved'); sap(); goto_(s, 9, 'main1');
    cast(s, 'Pyroclasm', 1, n(2, 'Mountain')); res(s, 'Pyroclasm resolved'); ch(s, dry); sap(); bless(); zones(s, 'graveyard');
  },
});
