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

/** The commander of a seat, put on the battlefield as if it had been there. */
const cmdBf = (s, seat = 0) => { const c = s.t.players[seat].zones.command[0]; toBf(s, c, seat); return c; };
const tokDef = (name, sub, p, t, colors) => ({ id: `tok-${name.toLowerCase().replace(/ /g, '-')}`, name, typeLine: `Token Creature — ${sub}`, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors, power: p, toughness: t });
const tok = (s, def, count = 1, seat = 0) => s.setup({ type: 'token_create', seat, def, count });
/** Resolve one item after another, with the life totals after each. */
const each = (s, asks = [], max = 12) => W(s, asks, () => { for (let k = 0; k < max && s.snap.stack.items.length && !s.crashed && !s.snap.stuck; k++) { res(s, 'top resolved'); lives(s); } });
const putAb = (s, iid, f, words, asks = [], seat = 0) => { const k = list(s, iid).findIndex(f); if (k < 0) { s.note('runner: ability for the setup not found'); abs(s, iid); return; } W(s, asks, () => { s.act({ kind: 'put_ability', seat, iid, index: k }, `setup by hand: ${words}`); s.replies(); resAll(s, 'setup done'); }); };
const faceUp = (s, iid, names, words, seat = 0) => { prio(s, seat); const ok = s.act({ kind: 'turn_face_up', seat, iid, pay: { sources: s.sources(names, seat) } }, words); if (ok) s.replies(); return ok; };
const keepTop = [/scry|top|bottom/i, (q) => ({ top: q.cards, away: [] })];
const hands = (s) => s.note(`cards in hand: ${s.t.players.map((p) => `${p.name} ${p.zones.hand.length}`).join(', ')}`);

play({
  'R6-167'() {
    const s = new S('R6-167', [{ command: ['Goro-Goro and Satoru'], battlefield: n(2, 'Mountain'), hand: ['Final Fortune', 'Fierce Guardianship'] }, { battlefield: ['Island', 'Island', 'Plains'], hand: ['Counterspell', 'Swords to Plowshares'] }], { turn: 8 });
    const g = cmdBf(s); s.will(/command zone/i, true, 0, true); s.show('start');
    cast(s, 'Final Fortune', 0, n(2, 'Mountain')); cast(s, 'Counterspell', 1, n(2, 'Island'), [[/target/i, 'Final Fortune', 1]]);
    prio(s, 0); const fg = inz(s, 'Fierce Guardianship', 'hand'); costs(s, fg); cast(s, fg, 0, [], [[/target/i, 'Counterspell', 0]], { alt: 'other' }); s.show('Guardianship cast');
    cast(s, 'Swords to Plowshares', 1, ['Plains'], [[/target/i, g, 1]]); s.show('Swords cast');
    res(s, 'Swords resolved'); lives(s); zone(s, 'command'); res(s, 'Guardianship resolved'); res(s, 'next resolved'); resAll(s); zones(s, 'graveyard');
    goto_(s, 8, 'end'); s.show('end step of turn 8'); lives(s); goto_(s, 9, 'upkeep'); s.show('turn 9'); goto_(s, 9, 'main1');
    goto_(s, 9, 'end'); s.show('end step of turn 9'); if (s.snap.stack.items.length) res(s, 'trigger resolved'); s.note(`lost on record: ${s.t.players.map((p) => `${p.name} ${JSON.stringify(p.lost ?? null)}`).join(', ')}; phase ${s.t.phase}, winner ${JSON.stringify(s.t.winner ?? null)}`);
  },
  'R6-168'() {
    const s = new S('R6-168', [{ battlefield: ['Scute Swarm', 'Plains', ...n(3, 'Forest')], hand: ['Forest', 'Path to Exile'], library: ['Mountain', 'Plains', 'Swamp'] }, {}], { turn: 8 });
    const sc = bf(s, 'Scute Swarm'); s.land('Forest'); s.show('Forest played'); cast(s, 'Path to Exile', 0, ['Plains'], [[/target/i, sc, 0]]);
    res(s, 'Path resolved', [[/search/i, 'Plains', 0]]); zone(s, 'exile'); lands(s); if (s.snap.stack.items.length > 1) s.note('runner: more than one item is on the stack'); res(s, 'top resolved'); resAll(s); others(s); lands(s); for (const i of perms(s, 'Scute Swarm')) abs(s, i);
  },
  'R6-169'() {
    const s = new S('R6-169', [{ command: ['Captain Kirk, Boldly Going'], battlefield: ['Island', 'Island', 'Plains', 'Forest', 'Forest'], hand: ['Temple of Mystery', 'Reality Shift'], library: ['Llanowar Visionary', 'Mountain', 'Swamp', 'Forest'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 8 });
    const k = cmdBf(s), v = inz(s, 'Llanowar Visionary', 'library'); s.will(/command zone/i, true, 0, true);
    s.land('Temple of Mystery'); s.show('Temple played'); res(s, 'scry resolved', [keepTop]); lib(s); lands(s);
    att(s, [k]); cast(s, 'Swords to Plowshares', 1, ['Plains'], [[/target/i, k, 1]]); cast(s, 'Reality Shift', 0, ['Island', 'Plains'], [[/target/i, k, 0]]); s.show('Shift cast');
    res(s, 'Shift resolved'); zone(s, 'command'); ch(s, v); combat(s); res(s, 'Swords'); lives(s); zones(s, 'graveyard');
    res(s, "Kirk's trigger resolved", [[/search where/i, 0, 0], [/search your library/i, 'Forest', 0]]); zone(s, 'hand'); lib(s); who(s);
    faceUp(s, v, ['Island', 'Forest', 'Forest'], 'turns the manifested card face up, Island and 2 Forests'); s.show('face up'); ch(s, v); lands(s); zone(s, 'hand'); hands(s); if (s.snap.stack.items.length) resAll(s); combat(s); next(s, 'main2'); lives(s);
  },
  'R6-170'() {
    const s = new S('R6-170', [{ battlefield: ['Ozai, the Phoenix King', 'Swamp'], hand: ['Dark Ritual', 'Baleful Mastery'] }, { battlefield: ['Lab Dragon', 'Viscera Seer'], hand: ['Mountain', 'Lab Elf'] }], { turn: 8 });
    cast(s, 'Dark Ritual', 0, ['Swamp']); res(s, 'Ritual resolved'); float(s); const m = inz(s, 'Baleful Mastery', 'hand'), d = bf(s, 'Lab Dragon', 1); costs(s, m);
    attempt(s, 'Baleful Mastery for its mana cost, from the floating mana', () => cast(s, m, 0, [], [[/target/i, d, 0]]));
    attempt(s, 'the same with the pay sheet choosing the sources', () => cast(s, m, 0, undefined, [[/target/i, d, 0]]));
    cast(s, m, 0, [], [[/target/i, d, 0]], { alt: 'other' }); float(s); s.show('Mastery cast');
    use(s, 'Viscera Seer', other, 1, [], [[/sacrifice/i, d, 1]]); s.show('Seer activated'); res(s, 'scry resolved', [keepTop]); res(s, 'Mastery'); zones(s, 'graveyard'); zones(s, 'hand'); hands(s); float(s);
    next(s, 'beginning_of_combat'); float(s); s.show('combat'); who(s); others(s);
  },
  'R6-171'() {
    const s = new S('R6-171', [{ battlefield: ['Lab Dragon', 'Forest'], hand: ['Branch of Vitu-Ghazi', "Tamiyo's Safekeeping", "Ugin's Mastery"], library: ['Lab Bear'] }, { battlefield: ['Plains', 'Island', 'Island'], hand: ['Swords to Plowshares'] }], { turn: 6 });
    const b = inz(s, 'Branch of Vitu-Ghazi', 'hand'), dr = bf(s, 'Lab Dragon'); s.note("runner: setup: on turn 6 Branch is cast face down, paid by hand, and then Ugin's Mastery is put on the battlefield");
    s.put(b, 0, { faceDown: 'disguise' }, { pay: 'self' }); resAll(s, 'face down'); toBf(s, inz(s, "Ugin's Mastery", 'hand')); goto_(s, 8, 'main1'); s.show('turn 8'); zone(s, 'hand'); ch(s, b, 'the face-down card');
    att(s, [b, dr]); cast(s, 'Swords to Plowshares', 1, ['Plains'], [[/target/i, b, 1]]); s.show('Swords cast'); res(s, 'ward resolved', [[/ward|pay/i, true, 1]]); lands(s, 1);
    cast(s, "Tamiyo's Safekeeping", 0, ['Forest'], [[/target/i, b, 0]]); res(s, 'Safekeeping resolved'); lives(s); ch(s, b); res(s, 'Swords'); lives(s); zones(s, 'graveyard');
    res(s, "Ugin's trigger resolved", [[/face up|turn/i, b, 0]]); ch(s, b); combat(s); res(s, "Branch's trigger resolved", [[/colou?r|mana/i, /\{G\}|green/i, 0]]); float(s);
    blk(s); dmg(s); next(s, 'main2'); float(s); cast(s, 'Lab Bear', 0, []); float(s); res(s, 'Bear resolved'); others(s); lives(s);
  },
  'R6-172'() {
    const s = new S('R6-172', [{ battlefield: ['Hearthhull, the Worldseed', 'Szarel, Genesis Shepherd', ...n(3, 'Forest'), 'Swamp', 'Mountain'], hand: ['Entish Restoration'], library: n(8, 'Swamp') }, {}], { turn: 8 });
    const h = bf(s, 'Hearthhull, the Worldseed'), z = bf(s, 'Szarel, Genesis Shepherd'), swamp = bf(s, 'Swamp'); counters(s, h, 'charge', 6); ch(s, h); ch(s, z); abs(s, h);
    const tapF = (q) => [q.among.find((i) => s.name(i) === 'Forest' && s.t.cards[i].tapped) ?? q.among[0]];
    use(s, h, kw('station'), 0, [], [[/station|tap/i, z, 0]]); s.show('station activated'); res(s, 'station resolved'); ch(s, h); ch(s, z);
    cast(s, 'Entish Restoration', 0, n(3, 'Forest')); lands(s); W(s, [[/target/i, h, 0]], () => res(s, 'Entish resolved', [[/sacrifice/i, tapF, 0], [/search/i, n(3, 'Swamp'), 0]])); lands(s); lives(s); each(s); ch(s, h);
    play_(s, inz(s, 'Forest', 'graveyard'), 'plays the Forest from the graveyard'); s.show('Forest played'); lands(s);
    const di = list(s, h).findIndex((a) => a.kind === 'activated' && /"draw/i.test(JSON.stringify(a)));
    use(s, h, di, 0, [swamp].map(() => 'Swamp'), [[/sacrifice/i, tapF, 0], [/target/i, h, 0]]); s.show('Hearthhull activated'); lands(s); lives(s); zone(s, 'hand'); each(s); ch(s, h); zone(s, 'hand');
    const f = inz(s, 'Forest', 'graveyard'); if (f) play_(s, f, 'plays the second Forest from the graveyard'); else zone(s, 'graveyard'); lands(s); s.note(`lands: ${s.t.players[0].zones.battlefield.filter((i) => /Land/.test(s.t.defs[s.t.cards[i].defId].typeLine)).length}`); s.show('end'); lives(s);
  },
  'R6-173'() {
    const s = new S('R6-173', [{ battlefield: ['Variable Chaser', ...n(4, 'Mountain'), ...n(4, 'Island')], hand: ['Living Laser', 'Mountain', 'Mountain'] }, { hand: ['Mountain', 'Lab Elf', 'Lab Bear'] }], { turn: 8 });
    const vc = bf(s, 'Variable Chaser'); s.setup({ type: 'choose', seat: 0, iid: vc, key: 'prepared', value: '1' }); ch(s, vc);
    cast(s, 'Living Laser', 0, [...n(4, 'Mountain'), 'Island']); res(s, 'Laser resolved'); const la = bf(s, 'Living Laser'); s.note('runner: the copy of Arc of Fortune is cast through the prepared Chaser on the battlefield'); cast(s, vc, 0, n(3, 'Island')); s.show('Arc cast'); ch(s, vc);
    attempt(s, 'the copy a second time', () => s.put(vc, 0, {}, { pay: 'self' })); res(s, 'prowess resolved'); ch(s, vc); res(s, 'Arc resolved', [[/discard/i, true, 0], [/discard/i, true, 1]]); hands(s); zones(s, 'graveyard'); ch(s, vc);
    att(s, [la, vc]); res(s, 'Laser trigger resolved'); combat(s); for (const i of perms(s, 'Living Laser')) ch(s, i); s.note(`tokens: ${perms(s, 'Living Laser').filter((i) => i !== la).length}`); blk(s); dmg(s);
    goto_(s, 8, 'end'); s.show('end step'); resAll(s, 'end step trigger resolved'); others(s); lives(s);
  },
  'R6-174'() {
    const s = new S('R6-174', [{ battlefield: ['Atla Palani, Nest Tender', 'Ilharg, the Raze-Boar', 'Plains'], hand: ['Kozilek, Butcher of Truth', 'Shields of Velis Vel'], library: ['Forest', 'Forest', 'Mountain', 'Lab Elf'] }, { battlefield: ['Lab Dragon', 'Mountain', ...n(4, 'Forest')], hand: ['Lab Bolt'] }], { turn: 8 });
    const il = bf(s, 'Ilharg, the Raze-Boar'), at = bf(s, 'Atla Palani, Nest Tender'), dr = bf(s, 'Lab Dragon', 1), ko = inz(s, 'Kozilek, Butcher of Truth', 'hand'); lib(s, 0, 6);
    att(s, [il]); cast(s, 'Shields of Velis Vel', 0, ['Plains'], [[/target/i, 'p0', 0]]); res(s, 'Shields resolved'); ch(s, il); ch(s, at);
    res(s, "Ilharg's trigger resolved", [[/hand|battlefield/i, ko, 0]]); ch(s, ko); combat(s); lands(s, 1); blk(s, [[dr, il]]); dmg(s, [[/divide/i, { divide: [6, 0] }, 0]]); ch(s, il); zone(s, 'graveyard', 1); if (s.snap.stack.items.length) s.note('runner: something is on the stack after damage');
    order(s, /Atla/i, /Ilharg/i); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, il, 1]]); res(s, 'Bolt resolved'); zone(s, 'graveyard');
    res(s, 'first trigger resolved', [[/library|third/i, true, 0]]); lib(s, 0, 6); res(s, 'second trigger resolved'); lib(s, 0, 6); ch(s, il); combat(s);
    goto_(s, 8, 'end'); s.show('end step'); resAll(s); zone(s, 'hand'); others(s); lives(s);
  },
  'R6-175'() {
    const s = new S('R6-175', [{ battlefield: ['Galadriel, Light of Valinor', 'Archaeomancer', 'Plains', 'Plains', 'Island'], hand: ['Momentary Blink'] }, {}], { turn: 8 });
    const ar = bf(s, 'Archaeomancer'), ga = bf(s, 'Galadriel, Light of Valinor'), mb = inz(s, 'Momentary Blink', 'hand'); order(s, /Galadriel/i, /Archaeomancer/i);
    cast(s, mb, 0, ['Plains', 'Island'], [[/target/i, ar, 0]]); W(s, [[/target/i, mb, 0], [/choose/i, /Add/, 0]], () => around(s)); s.show('Blink resolved'); zone(s, 'graveyard'); res(s, 'top resolved'); zone(s, 'hand'); float(s); res(s, 'next resolved'); float(s);
    cast(s, mb, 0, ['Plains'], [[/target/i, ar, 0]]); float(s); lands(s); W(s, [[/target/i, mb, 0], [/choose/i, /counter/i, 0]], () => around(s)); s.show('Blink resolved again'); each(s); zone(s, 'hand'); zone(s, 'graveyard'); zone(s, 'exile'); float(s); ch(s, bf(s, 'Archaeomancer')); ch(s, ga);
  },
  'R6-176'() {
    const s = new S('R6-176', [{ battlefield: ['Goblin Bombardment', 'Fanatic of Rhonas', 'Mountain', ...n(3, 'Forest')], hand: ['Rumble Arena', 'Toph, Greatest Earthbender'] }, {}], { turn: 8 });
    const fa = bf(s, 'Fanatic of Rhonas'); abs(s, fa); const big = list(s, fa).map((a, i) => [a, i]).filter(([a]) => mana(a)).at(-1)[1];
    s.land('Rumble Arena'); s.show('Arena played'); res(s, 'scry resolved', [keepTop]); const ra = bf(s, 'Rumble Arena'); ch(s, ra);
    attempt(s, "Fanatic's four-mana ability before Toph", () => use(s, fa, big, 0, []));
    cast(s, 'Toph, Greatest Earthbender', 0, ['Mountain', ...n(3, 'Forest')]); W(s, [[/target/i, ra, 0]], () => res(s, 'Toph resolved')); attempt(s, "Fanatic's four-mana ability with Toph's trigger on the stack", () => use(s, fa, big, 0, [])); res(s, 'earthbend resolved'); ch(s, ra); abs(s, ra);
    use(s, fa, big, 0, []); float(s); use(s, 'Goblin Bombardment', other, 0, [], [[/sacrifice/i, fa, 0], [/target/i, 'p1', 0]]); float(s); s.show('Bombardment activated'); res(s, 'Bombardment resolved'); lives(s); float(s);
    abs(s, fa); use(s, fa, kw('eternalize'), 0, [], [], { zone: 'graveyard' }); float(s); zone(s, 'exile'); res(s, 'eternalize resolved'); const tk = bf(s, 'Fanatic of Rhonas'); ch(s, tk); if (tk) attempt(s, 'the token taps for mana', () => use(s, tk, mana, 0, []));
    att(s, [ra]); ch(s, ra); blk(s); dmg(s); if (s.t.step === 'combat_damage' || s.t.step === 'first_strike_damage') dmg(s); next(s, 'main2'); ch(s, ra); lives(s); use(s, ra, mana, 0, []); float(s); ch(s, ra);
  },
  'R6-177'() {
    const s = new S('R6-177', [{ battlefield: ['Contaminant Grafter', 'Fynn, the Fangbearer', ...n(3, 'Forest')], hand: ['Swamp', 'Forest'], library: ['Mountain'] }, { battlefield: ['Lab Elf'] }], { turn: 8 });
    const pois = () => s.note(`poison: ${s.t.players.map((p) => `${p.name} ${p.poison ?? 0}`).join(', ')}`); s.note('runner: the land already played this turn is a Swamp, played now from the hand'); s.land('Swamp');
    const g = bf(s, 'Contaminant Grafter'), f = bf(s, 'Fynn, the Fangbearer'); order(s, /prolif|Grafter/i, /Fynn/i); att(s, [g, f]); blk(s, [['Lab Elf', g]]); dmg(s, [[/divide/i, { divide: [1, 4] }, 0]]); pois(); zone(s, 'graveyard', 1);
    while (s.snap.stack.items.length && !s.crashed) { res(s, 'top resolved', /prolif/i.test(s.snap.stack.items.at(-1).text) ? [[/prolif/i, 'p1', 0]] : []); pois(); }
    goto_(s, 8, 'end'); s.show('end step'); if (s.snap.stack.items.length) res(s, 'end step trigger resolved', [[/land|battlefield/i, 'Forest', 0]]); zone(s, 'hand'); lands(s); pois(); lives(s);
  },
  'R6-178'() {
    const s = new S('R6-178', [{ battlefield: ['Portal to Phyrexia', ...n(6, 'Mountain')], graveyard: ["Clive, Ifrit's Dominant // Ifrit, Warden of Inferno"], hand: ['Drakuseth, Maw of Flames', 'Mountain'], library: n(10, 'Mountain') }, { battlefield: ['Lab Dragon'] }], { turn: 7 });
    const cl = s.t.players[0].zones.graveyard[0], dk = inz(s, 'Drakuseth, Maw of Flames', 'hand'), dr = bf(s, 'Lab Dragon', 1); startAt(s, 7, 1, 'end');
    goto_(s, 8, 'upkeep', [[/target/i, cl, 0]]); s.show('upkeep'); res(s, "Portal's trigger resolved"); ch(s, cl); res(s, "Clive's trigger resolved", [[/discard/i, true, 0]]); zone(s, 'hand'); zone(s, 'graveyard');
    goto_(s, 8, 'main1'); zone(s, 'hand'); abs(s, cl); attempt(s, "Clive's ability on turn 8", () => use(s, cl, other, 0, n(6, 'Mountain')));
    goto_(s, 10, 'upkeep', [[/target/i, dk, 0]]); s.show('turn 10 upkeep'); res(s, "Portal's trigger resolved"); ch(s, dk); resAll(s); goto_(s, 10, 'main1');
    use(s, cl, other, 0, n(6, 'Mountain')); s.show('Clive activated'); W(s, [[/target/i, dr, 0]], () => res(s, 'ability resolved')); ch(s, cl); s.note(`face index ${s.t.cards[cl].faceIndex ?? 0}`); each(s); ch(s, cl); zone(s, 'graveyard', 1); zone(s, 'hand');
    next(s, 'beginning_of_combat'); tryAtt(s, 'Drakuseth attacks on turn 10', [[dk, 1]]);
  },
  'R6-179'() {
    const s = new S('R6-179', [{ battlefield: ['Fable of the Mirror-Breaker // Reflection of Kiki-Jiki', 'Etali, Primal Storm', ...n(3, 'Mountain')], hand: ['Raphael, the Nightwatcher', 'Mountain'], library: ['Mountain', 'Mountain', 'Mountain', 'Lab Bolt'] }, { library: ['Forest', 'Lab Dragon'] }], { turn: 6 });
    const fb = s.t.players[0].zones.battlefield[0], et = bf(s, 'Etali, Primal Storm'), ra = inz(s, 'Raphael, the Nightwatcher', 'hand'); abs(s, fb);
    s.act({ kind: 'put_ability', seat: 0, iid: fb, index: 0 }, 'setup by hand on turn 6: chapter I (makes the Goblin Shaman token)'); s.replies(); resAll(s, 'setup'); if (!s.t.cards[fb].counters.lore) counters(s, fb, 'lore', 1); const gb = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken); ch(s, gb);
    goto_(s, 8, 'main1'); s.show('turn 8'); zone(s, 'hand'); ch(s, fb); lib(s, 0, 5); lib(s, 1, 4);
    res(s, 'chapter II resolved', [[/choose one|discard/i, (q) => (q.kind === 'may' ? true : q.kind === 'number' ? 2 : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /2|two/.test(o))) : q.among.filter((i) => s.name(i) === 'Mountain').slice(0, q.max)), 0, true]]); zone(s, 'hand'); zone(s, 'graveyard'); lib(s, 0, 4);
    att(s, [et, gb]); each(s, [[/cast/i, (q) => (q.kind === 'may' ? true : ['Lab Bolt', 'Lab Dragon'].map((x) => q.among.find((i) => s.name(i) === x)).filter(Boolean).slice(0, q.max)), 0, true], [/target/i, 'p1', 0]]); combat(s); others(s); zones(s, 'exile');
    prio(s, 0); costs(s, ra); attempt(s, 'Raphael for sneak in the declare attackers step', () => cast(s, ra, 0, n(3, 'Mountain'), [], { alt: 'sneak' }));
    blk(s); costs(s, ra); cast(s, ra, 0, n(3, 'Mountain'), [[/return/i, gb, 0]], { alt: 'sneak' }); s.show('Raphael cast'); s.note(`the Goblin token is in ${s.t.cards[gb] ? s.zoneOf(gb) ?? 'no zone' : 'no zone (gone)'}`); res(s, 'Raphael resolved'); ch(s, ra); ch(s, et); combat(s);
    dmg(s); if (s.t.step === 'combat_damage' || s.t.step === 'first_strike_damage') dmg(s); next(s, 'main2'); lives(s); others(s);
  },
  'R6-180'() {
    const s = new S('R6-180', [{ battlefield: ['The Guardian of Forever', 'Giant Space Amoeba', 'Balance of Terror', ...n(4, 'Island')] }, { battlefield: ['Lab Dragon'] }], { turn: 7 });
    const gu = bf(s, 'The Guardian of Forever'), am = bf(s, 'Giant Space Amoeba'), ba = bf(s, 'Balance of Terror'), dr = bf(s, 'Lab Dragon', 1); counters(s, ba, 'lore', 1); startAt(s, 7, 1, 'end');
    goto_(s, 8, 'main1', [[/target/i, gu, 0]]); s.show('chapter II on the stack'); abs(s, gu); use(s, gu, other, 0, n(4, 'Island'), [[/sacrifice/i, am, 0]]); s.show('Guardian activated'); res(s, 'Guardian ability resolved'); zone(s, 'graveyard'); res(s, 'chapter II resolved'); zone(s, 'exile');
    goto_(s, 8, 'end'); s.show('end step'); each(s); zone(s, 'exile'); zone(s, 'graveyard'); others(s);
    goto_(s, 10, 'main1', [[/target/i, { raw: [] }, 0]]); s.show('turn 10, chapter III'); resAll(s); ch(s, ba); zone(s, 'graveyard');
    att(s, [am], 1, [[/target/i, dr, 0]]); use(s, gu, other, 0, n(4, 'Island'), [[/sacrifice/i, am, 0]]); s.show('Guardian activated'); res(s, 'Guardian ability resolved'); res(s, "Amoeba's trigger resolved"); ch(s, dr); const tk = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken); ch(s, tk); combat(s);
    attempt(s, 'the Guardian sacrifices the token (mana paid by hand)', () => use(s, gu, other, 0, 'self', [[/sacrifice/i, tk, 0]]));
    if (s.t.step === 'declare_attackers') blk(s); goto_(s, 10, 'end'); s.show('end step'); lives(s); each(s); others(s); lives(s);
  },
  'R6-181'() {
    const s = new S('R6-181', [{ command: ['Marisi, Breaker of the Coil'], battlefield: ['Odric, Master Tactician', 'Lab Bear', ...n(2, 'Plains'), ...n(2, 'Forest'), ...n(4, 'Mountain')], hand: ['Settle the Wreckage'], library: ['Plains', 'Forest', 'Plains', 'Forest', 'Swamp'] }, { battlefield: ['Lab Elf', 'Lab Dragon'] }, { battlefield: ['Lab Dragon'] }, {}], { turn: 8 });
    const m = cmdBf(s); tok(s, tokDef('Soldier', 'Soldier', '1', '1', ['W'])); const so = bf(s, 'Soldier'), od = bf(s, 'Odric, Master Tactician'), be = bf(s, 'Lab Bear'); s.will(/command zone/i, true, 0, true);
    att(s, [[od, 1], [be, 1], [m, 2], [so, 2]]); res(s, 'Odric trigger resolved'); const opp = [bf(s, 'Lab Elf', 1), bf(s, 'Lab Dragon', 1)], cd = bf(s, 'Lab Dragon', 2);
    W(s, [[/for Opp\).*with which creatures/i, 'Lab Elf', 0], [/for Cara\).*with which creatures/i, 'Lab Dragon', 0], [/Lab Elf/i, /Lab Bear/, 0], [/Lab Dragon/i, /Soldier/, 0]], () => around(s)); s.show('blocks'); combat(s); who(s);
    dmg(s); if (s.snap.stack.items.length) resAll(s, 'Marisi trigger resolved'); for (const i of [...opp, cd]) ch(s, i); s.note(`goads on record: ${JSON.stringify(s.snap.overlay.goaded ?? s.snap.overlay.goads ?? null)}; on the cards ${JSON.stringify([...opp, cd].map((i) => s.t.cards[i].goadedBy ?? s.t.cards[i].goaded ?? null))}`); who(s);
    cast(s, 'Settle the Wreckage', 0, ['Plains', 'Plains', 'Mountain', 'Mountain'], [[/target/i, 'p0', 0]]); res(s, 'Settle resolved', [[/search|basic/i, (q) => (q.kind === 'may' ? true : q.among.slice(0, q.max)), 0, true]]); zone(s, 'exile'); zone(s, 'command'); lands(s); combat(s);
    for (const i of [...opp, cd]) ch(s, i); s.note(`goads on record: ${JSON.stringify([...opp, cd].map((i) => s.t.cards[i].goadedBy ?? s.t.cards[i].goaded ?? null))}`); next(s, 'main2'); lives(s);
  },
  'R6-182'() {
    const s = new S('R6-182', [{ battlefield: ['Arcades, the Strategist', 'Wall of Junk', 'Crashing Drawbridge', ...n(4, 'Forest')] }, { battlefield: ['Lab Bear'] }], { turn: 6 });
    const w = bf(s, 'Wall of Junk'), b = bf(s, 'Lab Bear', 1); startAt(s, 6, 0, 'end'); goto_(s, 7, 'main1'); att(s, [b], 0); blk(s, [[w, b]]); if (s.snap.stack.items.length) resAll(s, 'block trigger resolved'); ch(s, w); dmg(s); ch(s, w); zone(s, 'graveyard', 1);
    if (s.t.step !== 'end_of_combat') next(s, 'end_of_combat'); s.show('end of combat'); resAll(s); ch(s, w); zone(s, 'hand');
    goto_(s, 8, 'main1'); zone(s, 'hand'); cast(s, w, 0, n(2, 'Forest')); res(s, 'Wall resolved'); resAll(s, 'draw resolved'); zone(s, 'hand'); ch(s, w);
    tryAtt(s, 'the Wall attacks without the Drawbridge', [[w, 1]]);
    use(s, 'Crashing Drawbridge', other, 0, []); res(s, 'Drawbridge resolved'); ch(s, w); att(s, [w]); blk(s); dmg(s); next(s, 'end_of_combat'); resAll(s); goto_(s, 8, 'end'); ch(s, w); lives(s);
  },
  'R6-183'() {
    const s = new S('R6-183', [{ battlefield: ['Mazemind Tome', 'The Ooze', 'Lab Bear', ...n(3, 'Forest'), 'Mountain'] }, { battlefield: [...n(3, 'Forest'), 'Plains'], hand: ['Beast Within', 'Swords to Plowshares'] }], { turn: 8 });
    const to = bf(s, 'Mazemind Tome'), be = bf(s, 'Lab Bear'); counters(s, to, 'page', 3); abs(s, to);
    use(s, to, says(/"draw/i), 0, n(2, 'Forest')); s.show('Tome activated'); ch(s, to); cast(s, 'Beast Within', 1, n(3, 'Forest'), [[/target/i, to, 1]]); res(s, 'Beast Within resolved'); zone(s, 'graveyard'); lives(s); res(s, "Tome's trigger"); zones(s, 'exile'); zone(s, 'graveyard'); lives(s); res(s, 'draw ability'); zone(s, 'hand'); resAll(s);
    use(s, 'The Ooze', other, 0, [], [[/target/i, to, 0]]); res(s, 'Ooze ability resolved'); zones(s, 'exile'); lives(s); const mu = bf(s, 'Mutagen'); ch(s, mu);
    use(s, mu, other, 0, ['Forest'], [[/target/i, be, 0]]); res(s, 'Mutagen resolved'); ch(s, be); cast(s, 'Swords to Plowshares', 1, ['Plains'], [[/target/i, be, 1]]); res(s, 'Swords resolved'); lives(s); if (s.snap.stack.items.length) resAll(s, 'Ooze trigger resolved'); others(s); s.note(`Mutagens: ${perms(s, 'Mutagen').length}`);
  },
  'R6-184'() {
    const s = new S('R6-184', [{ battlefield: ['Necropotence', 'Vito, Thorn of the Dusk Rose', 'Lab Bear', ...n(6, 'Swamp')], hand: n(6, 'Swamp'), library: n(3, 'Plains') }, {}], { turn: 7 });
    const v = bf(s, 'Vito, Thorn of the Dusk Rose'), nc = bf(s, 'Necropotence'); startAt(s, 7, 1, 'end'); goto_(s, 8, 'upkeep'); hands(s); goto_(s, 8, 'main1'); s.show('main phase'); hands(s); lib(s);
    for (let k = 1; k <= 3; k++) { use(s, nc, other, 0, []); lives(s); res(s, `Necropotence ${k} resolved`); zone(s, 'exile'); }
    hands(s); use(s, v, other, 0, n(5, 'Swamp')); res(s, "Vito's ability resolved"); ch(s, v); ch(s, bf(s, 'Lab Bear'));
    att(s, [v, 'Lab Bear']); blk(s); dmg(s, [[/target/i, 'p1', 0, true]]); s.show('after damage'); each(s, []); goto_(s, 8, 'end'); s.show('end step'); each(s); hands(s); zone(s, 'hand'); zone(s, 'exile');
    goto_(s, 8, 'cleanup', [[/discard/i, ['Swamp', 'Swamp'], 0]]); s.show('cleanup'); zone(s, 'graveyard'); each(s); zone(s, 'graveyard'); zone(s, 'exile'); hands(s); goto_(s, 9, 'upkeep'); s.show("Opp's turn"); zone(s, 'hand'); zone(s, 'graveyard'); zone(s, 'exile'); lives(s);
  },
  'R6-185'() {
    const s = new S('R6-185', [{ battlefield: ["Multani, Yavimaya's Avatar", ...n(7, 'Forest')], graveyard: ['Forest'], hand: ['The Legend of Kyoshi // Avatar Kyoshi', 'Forest'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 8 });
    const mu = bf(s, "Multani, Yavimaya's Avatar"), ky = s.t.players[0].zones.hand[0]; ch(s, mu); cast(s, ky, 0, n(6, 'Forest')); res(s, 'Kyoshi resolved'); ch(s, ky); hands(s); res(s, 'chapter I resolved'); hands(s); ch(s, mu); s.land('Forest'); ch(s, mu); hands(s);
    goto_(s, 9, 'upkeep'); s.show("Opp's turn"); hands(s); zone(s, 'graveyard'); ch(s, mu); const A = bf(s, 'Forest');
    goto_(s, 10, 'main1', [[/target/i, A, 0]]); s.show('chapter II on the stack'); hands(s); res(s, 'chapter II resolved'); ch(s, A, 'the Forest'); abs(s, A); ch(s, mu);
    cast(s, 'Swords to Plowshares', 1, ['Plains'], [[/target/i, A, 1]]); res(s, 'Swords resolved'); lives(s); ch(s, A, 'the Forest'); ch(s, mu); resAll(s, 'return trigger resolved'); ch(s, A, 'the Forest'); abs(s, A); ch(s, mu); lands(s); zone(s, 'graveyard');
  },
  'R6-186'() {
    const s = new S('R6-186', [{ battlefield: ['Daring Piracy', 'Goblin Bombardment', ...n(8, 'Mountain')], hand: ['Spiked Corridor // Torture Pit'] }, {}], { turn: 8 });
    const rm = s.t.players[0].zones.hand[0], bo = bf(s, 'Goblin Bombardment'); costs(s, rm, 0, { half: 0 }); cast(s, rm, 0, n(4, 'Mountain'), [], { half: 0 }); res(s, 'Corridor resolved'); ch(s, rm); res(s, 'trigger resolved'); others(s);
    prio(s, 0); s.act({ kind: 'unlock', seat: 0, iid: rm, door: 1, pay: { sources: s.sources(n(4, 'Mountain'), 0) } }, 'unlocks Torture Pit, 4 Mountains'); s.replies(); s.show('unlocked'); ch(s, rm); lands(s);
    const dv = bf(s, 'Devil'); use(s, bo, other, 0, [], [[/sacrifice/i, dv, 0], [/target/i, 'p1', 0], [/target/i, 'p1', 0]]); s.show('Bombardment activated'); each(s);
    next(s, 'beginning_of_combat'); s.show('beginning of combat'); resAll(s, 'Piracy trigger resolved'); const pi = bf(s, 'Pirate'); ch(s, pi); const d2 = bf(s, 'Devil'); if (d2) tryAtt(s, 'a Devil attacks', [[d2, 1]]);
    att(s, [pi]); blk(s); dmg(s); goto_(s, 8, 'end'); s.show('end step'); lives(s); use(s, bo, other, 0, [], [[/sacrifice/i, pi, 0], [/target/i, 'p1', 0]]); s.show('Pirate sacrificed'); each(s); others(s); lives(s);
  },
  'R6-187'() {
    const s = new S('R6-187', [{ battlefield: ['Valakut Exploration', 'Bumi, Unleashed', 'Forest', ...n(4, 'Mountain')], library: ['Mountain', 'Lab Bolt', 'Forest'] }, { battlefield: ['Lab Dragon'] }], { turn: 6 });
    const A = bf(s, 'Forest'), bu = bf(s, 'Bumi, Unleashed'), dr = bf(s, 'Lab Dragon', 1); putAb(s, bu, (a) => a.kind === 'triggered' && /earthbend/i.test(JSON.stringify(a)), "Bumi's enter ability on turn 6", [[/target/i, A, 0]]); ch(s, A, 'Forest A');
    goto_(s, 8, 'main1'); s.show('turn 8'); zone(s, 'hand'); lib(s, 0, 4); ch(s, A, 'Forest A'); s.land('Mountain'); s.show('Mountain played'); res(s, 'landfall resolved'); zone(s, 'exile'); const bolt = inz(s, 'Lab Bolt', 'exile');
    order(s, /Bumi/i, /return|Forest/i); att(s, [bu, A]); blk(s, [[dr, A]]); dmg(s); zone(s, 'graveyard'); ch(s, A, 'Forest A');
    while (s.snap.stack.items.length && !s.crashed) { res(s, 'top resolved'); ch(s, A, 'Forest A'); zone(s, 'exile'); } lands(s);
    next(s, 'end_of_combat'); next(s, 'beginning_of_combat'); s.show('the next combat'); tryAtt(s, 'Bumi attacks in the additional combat', [[bu, 1]]); tryAtt(s, 'Forest A attacks in the additional combat', [[A, 1]]);
    next(s, 'main2'); s.show('second main phase'); cast(s, bolt, 0, ['Mountain'], [[/target/i, 'p1', 0]], {}, 'exile'); res(s, 'Bolt resolved'); lives(s); const f = inz(s, 'Forest', 'exile'); if (f) attempt(s, 'plays the exiled Forest', () => play_(s, f, 'plays the exiled Forest')); else zone(s, 'exile');
    goto_(s, 8, 'end'); s.show('end step'); zone(s, 'exile'); each(s); zone(s, 'exile'); zone(s, 'graveyard'); lives(s);
  },
  'R6-188'() {
    const s = new S('R6-188', [{ command: ['Skullbriar, the Walking Grave'], battlefield: [...n(6, 'Swamp'), ...n(2, 'Forest')], hand: ['Daring Fiendbonder', 'Rancor'] }, { battlefield: ['Lab Dragon', 'Mountain', 'Plains'], hand: ['Lab Bolt', 'Swords to Plowshares'] }], { turn: 8 });
    const sk = cmdBf(s); counters(s, sk, '+1/+1', 2); const fi = inz(s, 'Daring Fiendbonder', 'hand'), rn = inz(s, 'Rancor', 'hand'), dr = bf(s, 'Lab Dragon', 1); ch(s, sk);
    cast(s, fi, 0, n(4, 'Swamp')); res(s, 'Fiendbonder resolved'); cast(s, rn, 0, ['Forest'], [[/target|enchant/i, fi, 0]]); res(s, 'Rancor resolved'); ch(s, fi); next(s, 'beginning_of_combat'); s.note('runner: first nobody is declared as an attacker, then Fiendbonder alone'); let k = 0;
    W(s, [[/attack .*with which creatures/i, () => (k++ === 0 ? [] : [fi]), 0, true]], () => around(s)); s.show('attack declared'); combat(s); who(s); blk(s, [[dr, fi]]); dmg(s, [[/divide/i, { divide: [6, 1] }, 0]]); zones(s, 'graveyard'); resAll(s, 'Rancor trigger resolved'); zone(s, 'hand'); next(s, 'main2');
    cast(s, rn, 0, ['Forest'], [[/target|enchant/i, sk, 0]]); res(s, 'Rancor resolved'); ch(s, sk); abs(s, fi); use(s, fi, other, 0, n(2, 'Swamp'), [[/target/i, sk, 0]], { zone: 'graveyard' }); s.show('Fiendbonder ability activated'); zone(s, 'exile'); res(s, 'ability resolved'); ch(s, sk);
    cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, sk, 1]]); res(s, 'Bolt resolved'); ch(s, sk);
    cast(s, 'Swords to Plowshares', 1, ['Plains'], [[/target/i, sk, 1]]); res(s, 'Swords resolved', [[/command zone/i, (q) => { s.note(`runner: when asked, Skullbriar is in ${s.zoneOf(sk)} with counters ${JSON.stringify(s.t.cards[sk].counters)}`); return true; }, 0]]); lives(s); zone(s, 'command'); zone(s, 'graveyard'); resAll(s, 'Rancor trigger resolved'); zone(s, 'hand');
  },
  'R6-189'() {
    const s = new S('R6-189', [{ command: ['Henzie "Toolbox" Torre'], battlefield: ['Lab Bear', ...n(6, 'Swamp')], hand: ['Archpriest of Shadows', 'Deadly Rollick'] }, { battlefield: ['Lab Dragon', ...n(2, 'Swamp')], hand: ['Infernal Grasp'] }, {}, {}], { turn: 8 });
    cmdBf(s); const ap = inz(s, 'Archpriest of Shadows', 'hand'), be = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1), ro = inz(s, 'Deadly Rollick', 'hand'); costs(s, ap); cast(s, ap, 0, n(6, 'Swamp')); W(s, [[/target/i, be, 0]], () => res(s, 'Archpriest resolved')); ch(s, ap);
    cast(s, 'Infernal Grasp', 1, n(2, 'Swamp'), [[/target/i, ap, 1]]); res(s, 'Grasp resolved'); lives(s); zone(s, 'graveyard'); res(s, 'backup resolved'); ch(s, be); abs(s, be);
    costs(s, ro); cast(s, ro, 0, [], [[/target/i, dr, 0]], { alt: 'other' }); res(s, 'Rollick resolved'); zones(s, 'exile');
    att(s, [[be, 1]]); blk(s); dmg(s, [[/target/i, ap, 0]]); W(s, [[/target/i, ap, 0]], () => res(s, 'damage trigger resolved')); ch(s, ap); resAll(s, 'backup resolved'); ch(s, ap); ch(s, be); others(s); lives(s);
  },
  'R6-190'() {
    const s = new S('R6-190', [{ command: ['Kitt Kanto, Mayhem Diva'], battlefield: ['Parallel Lives', 'Ajani, Nacatl Pariah // Ajani, Nacatl Avenger', ...n(2, 'Plains')], hand: ['Resolute Reinforcements'] }, { battlefield: ['Lab Dragon', 'Mountain'], hand: ['Lab Bolt'] }], { turn: 7 });
    cmdBf(s); tok(s, tokDef('Cat Warrior', 'Cat Warrior', '2', '1', ['W']), 2); const aj = s.t.players[0].zones.battlefield[1], c = bf(s, 'Cat Warrior'), dr = bf(s, 'Lab Dragon', 1); startAt(s, 7, 1, 'end'); goto_(s, 8, 'upkeep');
    cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, c, 1]]); res(s, 'Bolt resolved'); res(s, 'Ajani trigger resolved', [[/exile|Ajani/i, true, 0]]); ch(s, aj); goto_(s, 8, 'main1'); ch(s, aj); abs(s, aj);
    cast(s, 'Resolute Reinforcements', 0, n(2, 'Plains')); res(s, 'Reinforcements resolved'); resAll(s, 'trigger resolved'); others(s);
    let k = 0; W(s, [[/target/i, () => [['p1', dr][Math.min(k++, 1)]], 0, true]], () => { use(s, aj, says(/token/i), 0, []); s.show('0 activated'); ch(s, aj); res(s, '0 resolved'); s.note(`items on the stack now: ${s.snap.stack.items.length}`); others(s); each(s); }); zone(s, 'graveyard', 1); ch(s, aj); lives(s);
  },
  'R6-191'() {
    const s = new S('R6-191', [{ battlefield: ['Neheb, the Eternal', ...n(2, 'Mountain'), ...n(6, 'Swamp')], hand: ['Cut // Ribbons'] }, {}, { battlefield: ['Lab Bear', 'Lab Elf'] }, {}], { turn: 8 });
    const cu = s.t.players[0].zones.hand[0], ne = bf(s, 'Neheb, the Eternal'), el = bf(s, 'Lab Elf', 2); attempt(s, 'Ribbons from the hand, X = 2', () => cast(s, cu, 0, 'self', [], { half: 1, x: 2 })); cast(s, cu, 0, n(2, 'Mountain'), [[/target/i, bf(s, 'Lab Bear', 2), 0]], { half: 0 }); res(s, 'Cut resolved'); zones(s, 'graveyard'); lives(s);
    att(s, [[ne, 2]]); blk(s, [[el, ne]]); resAll(s, 'afflict resolved'); lives(s); dmg(s); zone(s, 'graveyard', 2);
    next(s, 'main2'); s.show('second main phase'); resAll(s, "Neheb's trigger resolved"); float(s); costs(s, cu); attempt(s, 'Ribbons with X = 8', () => cast(s, cu, 0, n(6, 'Swamp'), [], { half: 1, alt: 'aftermath', x: 8 }, 'graveyard'));
    cast(s, cu, 0, n(6, 'Swamp'), [], { half: 1, alt: 'aftermath', x: 7 }, 'graveyard'); float(s); lands(s); res(s, 'Ribbons resolved'); lives(s); zone(s, 'exile'); zone(s, 'graveyard'); float(s); resAll(s);
  },
  'R6-192'() {
    const s = new S('R6-192', [{ battlefield: ['Altar of Dementia', 'Yedora, Grave Gardener', 'Lab Dragon', 'Rancor'] }, {}, {}], { turn: 8 });
    const dr = bf(s, 'Lab Dragon'), rn = bf(s, 'Rancor'), al = bf(s, 'Altar of Dementia'); s.setup({ type: 'attach', seat: 0, iid: rn, to: dr }); trimLib(s, 2, 7); ch(s, dr);
    use(s, al, other, 0, [], [[/sacrifice/i, dr, 0], [/target/i, 'p2', 0]]); s.show('Altar activated'); for (let k = 0; k < 6 && s.snap.stack.items.length; k++) { res(s, 'top resolved', /Yedora/.test(s.snap.stack.items.at(-1).source.name) ? [[/return|may|face down/i, true, 0]] : []); zone(s, 'hand'); ch(s, dr); lib(s, 2); } zones(s, 'graveyard'); abs(s, dr); s.note(`lost on record: ${s.t.players.map((p) => `${p.name} ${JSON.stringify(p.lost ?? null)}`).join(', ')}`);
    attempt(s, 'the returned card is sacrificed to the Altar', () => use(s, al, other, 0, [], [[/sacrifice/i, dr, 0], [/target/i, 'p2', 0]]));
    attempt(s, 'the returned card taps for mana', () => { const r = use(s, dr, mana, 0, []); float(s); return r; });
    goto_(s, 9, 'main1'); goto_(s, 10, 'upkeep'); lives(s); around(s); s.show("Cara's draw step"); who(s); s.note(`lost on record: ${s.t.players.map((p) => `${p.name} ${JSON.stringify(p.lost ?? null)}`).join(', ')}; phase ${s.t.phase}`); for (let k = 0; k < 3; k++) around(s); who(s); s.show('later');
  },
  'R6-193'() {
    const s = new S('R6-193', [{ battlefield: ['Captain Howler, Sea Scourge', 'Magmakin Artillerist', 'Island', 'Mountain', 'Mountain'], hand: ['Dack Fayden', 'Forest'], library: ['Plains', 'Swamp'] }, {}, {}, {}], { turn: 8 });
    const da = inz(s, 'Dack Fayden', 'hand'), ma = bf(s, 'Magmakin Artillerist'); cast(s, da, 0, ['Island', 'Mountain', 'Mountain']); res(s, 'Dack resolved'); ch(s, da); abs(s, da);
    use(s, da, says(/discard/i), 0, [], [[/target/i, 'p0', 0]]); ch(s, da); W(s, [[/target/i, ma, 0]], () => res(s, '+1 resolved', [[/discard/i, ['Plains', 'Swamp'], 0]])); zone(s, 'hand'); zone(s, 'graveyard'); each(s); ch(s, ma); hands(s);
    att(s, [[ma, 2]]); blk(s); dmg(s); resAll(s, 'draw resolved'); hands(s); zone(s, 'hand'); lives(s);
  },
});
