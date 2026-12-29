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
  'R6-085'() {
    const s = new S('R6-085', [{ battlefield: ['Plains', 'Mountain', ...n(2, 'Forest')], hand: ["Jetmir's Garden", 'Take the Bait'] }, { battlefield: ['Lab Dragon', 'Lab Bear', 'Lab Elf'] }, {}], { turn: 8 });
    const dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 1), el = bf(s, 'Lab Elf', 1);
    s.land("Jetmir's Garden"); s.show('Garden played'); const ga = bf(s, "Jetmir's Garden");
    goto_(s, 9, 'main1'); lands(s); att(s, [[dr, 0], [be, 2]]); blk(s);
    attempt(s, "Jetmir's Garden for mana", () => use(s, ga, mana, 0, [], [], { color: 'W' }));
    cast(s, 'Take the Bait', 0, ['Plains', 'Mountain', ...n(2, 'Forest')]); s.show('Take the Bait cast'); res(s, 'Take the Bait resolved'); for (const i of [dr, be, el]) ch(s, i); combat(s); who(s);
    dmg(s); goto_(s, 9, 'beginning_of_combat'); s.show('the additional combat');
    tryAtt(s, 'Lab Dragon attacking You', [[dr, 0], [be, 2], [el, 0]]); tryAtt(s, 'Lab Bear staying home', [[dr, 2], [el, 0]]);
    att(s, [[dr, 2], [be, 2], [el, 0]]); blk(s); dmg(s); next(s, 'main2'); lives(s);
  },
  'R6-086'() {
    const s = new S('R6-086', [{ battlefield: n(5, 'Forest'), hand: ['The World Tree', 'Timeless Lotus'], library: [...n(6, 'Island'), 'Purphoros, God of the Forge', 'Heliod, God of the Sun', 'Birgi, God of Storytelling // Harnfel, Horn of Bounty', ...n(6, 'Island')] }, {}], { turn: 8 });
    trimLib(s, 0, 15); s.land('The World Tree'); s.show('Tree played'); cast(s, 'Timeless Lotus', 0, n(5, 'Forest')); res(s, 'Lotus resolved'); const tr = bf(s, 'The World Tree'), lo = bf(s, 'Timeless Lotus'), fs = s.all('Forest'); ch(s, tr); ch(s, lo);
    attempt(s, 'Timeless Lotus for mana', () => use(s, lo, mana, 0, [])); attempt(s, 'The World Tree for mana', () => use(s, tr, mana, 0, []));
    goto_(s, 10, 'main1'); s.show('turn 10'); abs(s, fs[0]); use(s, lo, mana, 0, []); float(s);
    ['W', 'U', 'B', 'R', 'G'].forEach((c, k) => { const l = list(s, fs[k]), any = l.findIndex((a) => mana(a) && /any/i.test(JSON.stringify(a.effects))); use(s, fs[k], any < 0 ? mana : any, 0, [], [[/colou?r/i, (q) => { const o = { W: /white|\{W\}/i, U: /blue|\{U\}/i, B: /black|\{B\}/i, R: /red|\{R\}/i, G: /green|\{G\}/i }[c]; return Math.max(0, (q.options ?? []).findIndex((x) => o.test(x))); }, 0]].slice(0, 0), { color: c }); float(s); });
    abs(s, tr); use(s, tr, other, 0, []); s.show('Tree activated'); float(s);
    res(s, 'Tree ability resolved', [[/search|god/i, ['Purphoros, God of the Forge', 'Heliod, God of the Sun', 'Birgi, God of Storytelling'], 0]]); for (const x of ['Purphoros, God of the Forge', 'Heliod, God of the Sun', 'Birgi, God of Storytelling']) ch(s, bf(s, x));
    resAll(s, 'triggers resolved'); lives(s); abs(s, fs[0]); zone(s, 'graveyard'); lib(s);
  },
  'R6-087'() {
    const s = new S('R6-087', [{ battlefield: ['Traveling Chocobo', 'Tatyova, Benthic Druid', ...n(3, 'Swamp')], hand: ['Takenuma, Abandoned Mire'], graveyard: ['Arasta of the Endless Web'], library: ['Brawn', 'Mountain', 'Lightning Greaves', 'Forest', 'Swamp', 'Island', 'Plains'] }, {}], { turn: 8 });
    const tk = inz(s, 'Takenuma, Abandoned Mire', 'hand'), [, , , fo, sw] = s.t.players[0].zones.library; abs(s, tk);
    use(s, tk, other, 0, n(3, 'Swamp'), [], { zone: 'hand' }); s.show('channel activated'); lands(s); zone(s, 'graveyard'); res(s, 'channel resolved', [[/return|choose/i, 'Brawn', 0]]); zone(s, 'graveyard'); zone(s, 'hand'); lib(s);
    play_(s, fo, 'plays Forest from the top of the library'); s.show('Forest played'); while (s.snap.stack.items.length) { res(s, 'top resolved'); lives(s); zone(s, 'hand'); }
    lib(s); s.note(`what the table says of who may look at the top card: ${JSON.stringify(s.t.players[0].topRevealed ?? s.snap.overlay.topVisible ?? null)}`); attempt(s, 'the drawn Swamp', () => play_(s, sw, 'plays the drawn Swamp'));
  },
  'R6-088'() {
    const s = new S('R6-088', [{ battlefield: ['Galadriel, Light of Valinor', 'Ozolith, the Shattered Spire', 'Arasta of the Endless Web', ...n(2, 'Island')], hand: ['Starfield Vocalist'], library: ['Forest', 'Plains', 'Island'] }, { battlefield: ['Mountain'], hand: ['Lab Bolt'] }], { turn: 8 });
    const vo = inz(s, 'Starfield Vocalist', 'hand'), all = () => { for (const x of ['Galadriel, Light of Valinor', 'Arasta of the Endless Web', 'Starfield Vocalist', 'Spider']) for (const i of perms(s, x)) ch(s, i); }; costs(s, vo);
    cast(s, vo, 0, n(2, 'Island'), [], { alt: 'warp' }); res(s, 'Vocalist resolved', [[/Galadriel/i, /\+1\/\+1/, 0], [/Galadriel/i, /scry/i, 0]]);
    for (let k = 0; k < 4 && s.snap.stack.items.length; k++) { res(s, 'top resolved', /scry/i.test(JSON.stringify(s.snap.stack.items.at(-1).effects ?? '')) ? [[/scry/i, (q) => ({ top: q.cards, away: [] }), 0]] : []); all(); lib(s, 0, 4); }
    cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, 'p0', 1]]); s.show('Bolt cast'); for (let k = 0; k < 5 && s.snap.stack.items.length; k++) { res(s, 'top resolved'); all(); float(s); lives(s); }
    goto_(s, 8, 'end'); s.show('end step'); resAll(s, 'end step trigger resolved'); zone(s, 'exile'); costs(s, vo); attempt(s, 'Vocalist from exile this turn', () => cast(s, vo, 0, 'self', [], {}, 'exile'));
  },
  'R6-089'() {
    const s = new S('R6-089', [{ battlefield: ['Ancient Greenwarden', ...n(6, 'Plains')], hand: ['Sun Titan'], graveyard: ['Bojuka Bog', 'Forest'] }, { graveyard: ['Brawn'] }, { graveyard: ['Lightning Greaves'] }, { graveyard: ['Whip of Erebos'] }], { turn: 8 });
    const fo = inz(s, 'Forest', 'graveyard'); cast(s, 'Sun Titan', 0, n(6, 'Plains')); res(s, 'Titan resolved', [[/target/i, 'Bojuka Bog', 0]]);
    res(s, 'Titan trigger resolved', [[/Titan/i, true, 0], [/which player|target/i, 'p1', 0], [/which player|target/i, 'p2', 0]]); ch(s, bf(s, 'Bojuka Bog')); while (s.snap.stack.items.length) { res(s, 'top resolved'); zones(s, 'graveyard'); }
    zones(s, 'exile'); play_(s, fo, 'plays Forest from the graveyard'); s.show('Forest played'); lands(s); zones(s, 'graveyard');
  },
  'R6-090'() {
    const s = new S('R6-090', [{ battlefield: [...n(4, 'Swamp'), ...n(5, 'Forest')], exile: ['Rampant Rejuvenator'], hand: ['Fell the Profane // Fell Mire', 'Return of the Wildspeaker'], library: [...n(3, 'Forest'), ...n(2, 'Swamp'), 'Mountain', 'Bojuka Bog', 'Yavimaya, Cradle of Growth'] }, {}], { turn: 8 });
    const ra = inz(s, 'Rampant Rejuvenator', 'exile'); toBf(s, ra); counters(s, ra, '+1/+1', 2); trimLib(s, 0, 8); s.note('runner: setup: Rejuvenator is put onto the battlefield with its two counters by the stage'); ch(s, ra);
    cast(s, 'Fell the Profane', 0, n(4, 'Swamp'), [[/target/i, ra, 0]]); cast(s, 'Return of the Wildspeaker', 0, n(5, 'Forest'), [[/choose 1/i, { modes: [1] }, 0]]); s.show('both cast');
    res(s, 'Wildspeaker resolved'); ch(s, ra); res(s, 'Fell resolved'); zone(s, 'graveyard'); const old = [...s.t.players[0].zones.battlefield];
    res(s, 'dies trigger resolved', [[/search|basic/i, ['Forest', 'Forest', 'Swamp', 'Swamp', 'Mountain'], 0]]); lands(s); lib(s); const m = s.t.players[0].zones.battlefield.find((i) => !old.includes(i)); if (m) { use(s, m, mana, 0, []); float(s); lands(s); }
    s.note('runner: no land card is in hand; a Forest is put into the hand by the stage for this one try of the land play'); const h = inz(s, 'Forest', 'library'); attempt(s, 'a land play this turn', () => { if (!h) return false; s.setup({ type: 'move', seat: 0, iids: [h], to: 'hand' }); return play_(s, h, 'plays Forest'); }); zone(s, 'graveyard');
    const fe = inz(s, 'Fell the Profane', 'graveyard'); s.note(`Fell in the graveyard: ${s.t.defs[s.t.cards[fe].defId].name}, face ${s.t.cards[fe].faceIndex ?? 0}`);
  },
  'R6-091'() {
    const s = new S('R6-091', [{ battlefield: n(5, 'Forest'), hand: ['Solid Ground'] }, { battlefield: n(3, 'Forest'), hand: ['Beast Within'] }, {}, {}], { turn: 8 });
    const F = s.all('Forest')[4]; cast(s, 'Solid Ground', 0, n(4, 'Forest')); res(s, 'Solid Ground resolved', [[/target/i, F, 0]]); s.note(`runner: F is ${F}, the untapped one`); res(s, 'its trigger resolved'); ch(s, F, 'F'); abs(s, F);
    cast(s, 'Beast Within', 1, n(3, 'Forest'), [[/target/i, F, 1]]); res(s, 'Beast Within resolved'); ch(s, F, 'F'); ch(s, bf(s, 'Beast')); resAll(s, 'return trigger resolved'); ch(s, F, 'F'); ch(s, bf(s, 'Beast')); s.note(`Opp's Beasts: ${perms(s, 'Beast', 1).length}`); lands(s);
  },
  'R6-092'() {
    const s = new S('R6-092', [{ battlefield: ['Ozolith, the Shattered Spire', ...n(5, 'Forest')], hand: ['Studious First-Year'], library: ['Brawn', 'Lab Bear', 'Forest', 'Sol Ring', 'Lightning Greaves', 'Lab Elf'] }, { battlefield: ['Mountain'], hand: ['Lab Bolt'] }, {}, {}], { turn: 8 });
    trimLib(s, 0, 6); const fy = inz(s, 'Studious First-Year', 'hand'), oz = bf(s, 'Ozolith, the Shattered Spire'); cast(s, fy, 0, ['Forest']); res(s, 'First-Year resolved'); ch(s, fy); zone(s, 'exile');
    use(s, oz, other, 0, n(2, 'Forest'), [[/target/i, fy, 0]]); res(s, 'Ozolith ability resolved'); ch(s, fy);
    s.note('runner: the prepared copy is cast through the permanent, so the "casts" line and its cost words name First-Year'); lands(s); cast(s, fy, 0, n(2, 'Forest')); s.show('copy cast'); lands(s); float(s); ch(s, fy);
    cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, fy, 1]]); res(s, 'Bolt resolved'); ch(s, fy); res(s, 'Rampant Growth resolved', [[/search|basic/i, 'Forest', 0]]); lands(s); zone(s, 'graveyard'); zone(s, 'exile'); lib(s);
    attempt(s, 'Rampant Growth again', () => cast(s, fy, 0, 'self', [], {}, s.zoneOf(fy)));
  },
  'R6-093'() {
    const s = new S('R6-093', [{ battlefield: ['Inkmoth Nexus', ...n(4, 'Island')], hand: ['You Come to a River'] }, { battlefield: ['Lab Dragon'] }], { turn: 8 });
    const ink = bf(s, 'Inkmoth Nexus'), dr = bf(s, 'Lab Dragon', 1); use(s, ink, other, 0, ['Island']); res(s, 'animated'); ch(s, ink);
    attempt(s, 'the return mode on Inkmoth', () => cast(s, 'You Come to a River', 0, n(2, 'Island'), [[/choose 1/i, { modes: [0] }, 0], [/target/i, ink, 0]]));
    cast(s, 'You Come to a River', 0, n(2, 'Island'), [[/choose 1/i, { modes: [1] }, 0], [/target/i, ink, 0]]); res(s, 'River resolved'); ch(s, ink);
    use(s, ink, other, 0, ['Island']); res(s, 'animated again'); ch(s, ink); att(s, [ink]); tryBlk(s, 'Lab Dragon blocks Inkmoth', [[dr, ink]]); blk(s); dmg(s); s.note(`Opp: life ${s.t.players[1].life}, poison ${s.t.players[1].poison ?? 0}`);
  },
  'R6-094'() {
    const s = new S('R6-094', [{ battlefield: ['Pyreheart Wolf', 'Lab Bear', ...n(5, 'Forest')], hand: ['Return of the Wildspeaker'] }, { battlefield: [...n(2, 'Lab Bear'), 'Lab Elf'] }, {}, {}], { turn: 8 });
    const wo = bf(s, 'Pyreheart Wolf'), be = bf(s, 'Lab Bear'), [b1, b2] = perms(s, 'Lab Bear', 1), el = bf(s, 'Lab Elf', 1);
    att(s, [[wo, 1], [be, 1]]); res(s, 'Wolf trigger resolved'); ch(s, wo); ch(s, be); cast(s, 'Return of the Wildspeaker', 0, n(5, 'Forest'), [[/choose 1/i, { modes: [1] }, 0]]); res(s, 'Wildspeaker resolved'); ch(s, wo); ch(s, be);
    tryBlk(s, 'only Lab Elf blocks your Lab Bear', [[el, be]]); blk(s, [[b1, wo], [b2, wo]]);
    dmg(s, [[/divide/i, { divide: [2, 2] }, 0]]); zones(s, 'graveyard'); ch(s, wo); resAll(s, 'undying resolved'); ch(s, wo); ch(s, be); combat(s); zones(s, 'graveyard');
  },
  'R6-095'() {
    const s = new S('R6-095', [{ battlefield: ['Sephiroth, Fabled SOLDIER', 'Vito, Thorn of the Dusk Rose', 'Lab Elf', ...n(3, 'Swamp')], hand: ['Toxic Deluge'] }, { battlefield: [...n(2, 'Lab Bear'), 'Lab Elf'] }], { turn: 8 });
    const se = bf(s, 'Sephiroth, Fabled SOLDIER'), vi = bf(s, 'Vito, Thorn of the Dusk Rose'); cast(s, 'Toxic Deluge', 0, n(3, 'Swamp'), [], { x: 2 }); lives(s); s.show('Deluge cast');
    W(s, [[/target/i, 'p1', 0, true]], () => { res(s, 'Deluge resolved'); ch(s, se); ch(s, vi); lives(s); for (let k = 0; k < 14 && s.snap.stack.items.length; k++) { res(s, 'top resolved'); lives(s); ch(s, se); } }); emblems(s); ch(s, vi); zones(s, 'graveyard');
  },
  'R6-096'() {
    const s = new S('R6-096', [{ battlefield: [...n(10, 'Plains'), 'Lab Bear', 'Lab Elf'], hand: ['Nautiloid Ship', 'Thunderhawk Gunship'] }, { graveyard: ['Brawn', "Smuggler's Copter"] }, { battlefield: ['Lab Bear'] }], { turn: 8 });
    const br = inz(s, 'Brawn', 'graveyard', 1), be = bf(s, 'Lab Bear'), el = bf(s, 'Lab Elf'), cb = bf(s, 'Lab Bear', 2); cast(s, 'Nautiloid Ship', 0, n(4, 'Plains')); res(s, 'Nautiloid resolved', [[/which player|target/i, 'p1', 0]]); res(s, 'its trigger resolved'); zones(s, 'exile');
    cast(s, 'Thunderhawk Gunship', 0, n(6, 'Plains')); res(s, 'Gunship resolved'); resAll(s, 'its trigger resolved'); const na = bf(s, 'Nautiloid Ship'), gu = bf(s, 'Thunderhawk Gunship'), wa = s.t.players[0].zones.battlefield.filter((i) => s.t.cards[i].isToken); for (const i of wa) ch(s, i);
    goto_(s, 11, 'main1'); next(s, 'beginning_of_combat');
    attempt(s, 'crew Nautiloid with one Warrior alone', () => use(s, na, kw('crew'), 0, [], [[/crew|tap/i, [wa[0]], 0]]));
    use(s, na, kw('crew'), 0, [], [[/crew|tap/i, wa, 0]]); res(s, 'Nautiloid crewed'); use(s, gu, kw('crew'), 0, [], [[/crew|tap/i, [be], 0]]); res(s, 'Gunship crewed'); ch(s, na); ch(s, gu);
    att(s, [[na, 2], [gu, 2], [el, 2]]); res(s, 'Gunship trigger resolved'); ch(s, el); tryBlk(s, "Cara's Lab Bear blocks Lab Elf", [[cb, el]]); blk(s); dmg(s);
    resAll(s, 'Nautiloid trigger resolved', [[/exiled|battlefield/i, 'Brawn', 0]]); ch(s, br); zones(s, 'exile');
  },
  'R6-097'() {
    const s = new S('R6-097', [{ battlefield: ['Ulamog, the Infinite Gyre', 'Forest'], hand: ["Legolas's Quick Reflexes"] }, { battlefield: ['Lab Dragon', 'Lab Bear', 'Mountain', ...n(4, 'Forest')], hand: ['Lab Bolt'] }, {}], { turn: 8 });
    const ul = bf(s, 'Ulamog, the Infinite Gyre'), dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 1), fs = s.all('Forest', 1); next(s, 'beginning_of_combat');
    cast(s, "Legolas's Quick Reflexes", 0, ['Forest'], [[/target/i, ul, 0]]); attempt(s, 'Opp casts Lab Bolt in response', () => cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, 'p0', 1]])); res(s, 'Reflexes resolved'); ch(s, ul); abs(s, ul);
    order(s, /defending player sacrifices|annihilator/i, /damage/i); att(s, [[ul, 1]], 1, [[/target/i, dr, 0]]); res(s, 'top resolved'); zones(s, 'graveyard'); res(s, 'next resolved', [[/sacrifice/i, [be, ...fs.slice(0, 3)], 1]]); zones(s, 'graveyard'); lands(s, 1);
    attempt(s, 'Opp casts Lab Bolt on Ulamog', () => cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, ul, 1]])); blk(s); dmg(s);
  },
  'R6-098'() {
    const s = new S('R6-098', [{ battlefield: ['Yedora, Grave Gardener', 'Embodiment of Insight', ...n(4, 'Forest')], hand: ['Earthbender Ascension'], library: ['Brawn', 'Forest', 'Sol Ring', 'Lab Bear', 'Lab Elf'] }, { battlefield: n(4, 'Swamp'), hand: ['Fell the Profane // Fell Mire'] }, {}], { turn: 8 });
    trimLib(s, 0, 5); const A = s.all('Forest')[3], fe = inz(s, 'Forest', 'library'), as_ = inz(s, 'Earthbender Ascension', 'hand'); s.note(`runner: Forest A is ${A}, the one left untapped; the fetched one is ${fe}`);
    order(s, /^Forest \(/i, /^Yedora/i, /Embodiment/i, /Ascension/i);
    cast(s, as_, 0, n(3, 'Forest')); res(s, 'Ascension resolved', [[/target/i, A, 0]]); res(s, 'its trigger resolved', [[/search|basic/i, fe, 0], [/target/i, A, 0]]); ch(s, A, 'A'); ch(s, as_);
    res(s, 'top resolved'); ch(s, as_); res(s, 'next resolved', [[/Embodiment/i, true, 0]]); ch(s, A, 'A'); resAll(s);
    cast(s, 'Fell the Profane', 1, n(4, 'Swamp'), [[/target/i, A, 1]]); res(s, 'Fell resolved'); ch(s, A, 'A');
    res(s, 'top resolved', [[/Yedora/i, true, 0], [/target/i, fe, 0]]); ch(s, A, 'A'); lands(s);
    for (let k = 0; k < 5 && s.snap.stack.items.length; k++) { const emb = /Embodiment/.test(s.snap.stack.items.at(-1).source.name); res(s, 'top resolved', emb ? [[/Embodiment/i, false, 0]] : []); ch(s, A, 'A'); ch(s, as_); }
    lands(s);
  },
  'R6-099'() {
    const s = new S('R6-099', [{ battlefield: ['Miirym, Sentinel Wyrm', ...n(5, 'Mountain'), ...n(2, 'Forest')], hand: ['Goldspan Dragon', 'Heroic Intervention'] }, { battlefield: n(6, 'Swamp'), hand: ['Fell the Profane // Fell Mire'] }, {}, {}], { turn: 8 });
    const mi = bf(s, 'Miirym, Sentinel Wyrm'), go = inz(s, 'Goldspan Dragon', 'hand'); cast(s, go, 0, n(5, 'Mountain')); res(s, 'Goldspan resolved'); cast(s, 'Heroic Intervention', 0, n(2, 'Forest')); res(s, 'Intervention resolved'); ch(s, mi); ch(s, go); ch(s, s.all('Forest')[0]);
    res(s, 'Miirym trigger resolved'); const tk = perms(s, 'Goldspan Dragon').find((i) => i !== go); ch(s, tk, 'the token'); resAll(s);
    attempt(s, 'Fell the Profane on Miirym', () => cast(s, 'Fell the Profane', 1, n(4, 'Swamp'), [[/target/i, mi, 1]])); attempt(s, 'Fell the Profane on the Goldspan Dragon card', () => cast(s, 'Fell the Profane', 1, n(4, 'Swamp'), [[/target/i, go, 1]]));
    cast(s, 'Fell the Profane', 1, n(4, 'Swamp'), [[/target/i, tk, 1]]); s.show('Fell cast on the token'); res(s, 'top resolved'); s.note(`Treasures: ${perms(s, 'Treasure').length}`); resAll(s); others(s); s.note(`Treasures: ${perms(s, 'Treasure').length}`); zones(s, 'graveyard');
  },
  'R6-100'() {
    const s = new S('R6-100', [{ battlefield: ["Smuggler's Copter", ...n(2, 'Forest')], hand: ['Lab Bear', 'Plains'], library: ['Brawn'] }, { battlefield: ['Mountain'], hand: ['Lab Bolt'] }], { turn: 8 });
    const co = bf(s, "Smuggler's Copter"); cast(s, 'Lab Bear', 0, n(2, 'Forest')); res(s, 'Bear resolved'); const be = bf(s, 'Lab Bear'); next(s, 'beginning_of_combat');
    use(s, co, kw('crew'), 0, [], [[/crew|tap/i, [be], 0]]); s.show('crew activated'); ch(s, co); ch(s, be); attempt(s, 'Lab Bolt on the Copter in response', () => cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, co, 1]])); res(s, 'crewed'); ch(s, co);
    att(s, [co]); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, co, 1]]); res(s, 'Bolt resolved'); ch(s, co); res(s, 'Copter trigger resolved', [[/discard/i, (q) => (q.kind === 'may' ? true : [q.among.find((i) => s.name(i) === 'Brawn')]), 0, true]]); zone(s, 'hand'); zone(s, 'graveyard'); next(s, 'main2'); lives(s);
  },
  'R6-101'() {
    const s = new S('R6-101', [{ battlefield: ['Vihaan, Goldwaker', 'Goldspan Dragon'], hand: ['Lab Bolt'] }, {}, {}], { turn: 8 });
    token(s, 'Treasure', 2); const [A, B] = perms(s, 'Treasure'), go = bf(s, 'Goldspan Dragon'), t = () => { ch(s, A, 'A'); ch(s, B, 'B'); }; t();
    next(s, 'beginning_of_combat'); s.show('beginning of combat'); res(s, 'Vihaan trigger resolved', [[/Vihaan/i, true, 0]]); t(); abs(s, A);
    att(s, [go, A, B]); t(); res(s, 'Goldspan trigger resolved'); const C = perms(s, 'Treasure').find((i) => i !== A && i !== B); ch(s, C, 'C');
    const two = list(s, A).findIndex((a) => mana(a) && /"amount":2/.test(JSON.stringify(a.effects))); s.note(`runner: the ability of A used is #${two}`); use(s, A, two < 0 ? mana : two, 0, [], [], { color: 'R' }); float(s); ch(s, A, 'A');
    cast(s, 'Lab Bolt', 0, [], [[/target/i, 'p1', 0]]); float(s); res(s, 'Bolt resolved'); lives(s); blk(s); dmg(s); t(); ch(s, C, 'C');
  },
  'R6-102'() {
    const s = new S('R6-102', [{ battlefield: ['High Alert', 'Fortified Rampart', 'Lab Bear', "Smuggler's Copter", ...n(2, 'Plains'), ...n(2, 'Island')] }, { battlefield: ['Starfield Vocalist'] }], { turn: 8 });
    const ra = bf(s, 'Fortified Rampart'), be = bf(s, 'Lab Bear'), co = bf(s, "Smuggler's Copter"), vo = bf(s, 'Starfield Vocalist', 1), ha = bf(s, 'High Alert'); ch(s, ra);
    attempt(s, 'crew the Copter with Rampart alone', () => use(s, co, kw('crew'), 0, [], [[/crew|tap/i, [ra], 0]])); att(s, [ra, be]); blk(s, [[vo, ra]]); dmg(s); ch(s, ra); ch(s, vo); zones(s, 'graveyard'); next(s, 'main2');
    use(s, ha, other, 0, [...n(2, 'Plains'), ...n(2, 'Island')], [[/target/i, ra, 0]]); res(s, 'High Alert ability resolved'); ch(s, ra); ch(s, be);
  },
  'R6-103'() {
    const s = new S('R6-103', [{ battlefield: n(10, 'Forest'), hand: ["Smuggler's Surprise", 'Collective Resistance', 'Ancient Greenwarden', 'Brawn'] }, { battlefield: ["Smuggler's Copter", ...n(4, 'Swamp')], hand: ['Fell the Profane // Fell Mire'] }], { turn: 8 });
    const gr = inz(s, 'Ancient Greenwarden', 'hand'), br = inz(s, 'Brawn', 'hand'), co = bf(s, "Smuggler's Copter", 1); goto_(s, 9, 'beginning_of_combat');
    cast(s, "Smuggler's Surprise", 0, n(7, 'Forest'), [[/choose/i, { modes: [1, 2] }, 0]]); float(s); lands(s); res(s, 'Surprise resolved', [[/hand|battlefield/i, [gr, br], 0]]); ch(s, gr); ch(s, br);
    attempt(s, 'Fell the Profane on Greenwarden', () => cast(s, 'Fell the Profane', 1, n(4, 'Swamp'), [[/target/i, gr, 1]])); cast(s, 'Fell the Profane', 1, n(4, 'Swamp'), [[/target/i, br, 1]]);
    cast(s, 'Collective Resistance', 0, n(3, 'Forest'), [[/choose \d/i, { modes: [0, 2] }, 0], [/target/i, co, 0], [/target/i, br, 0]]); float(s); lands(s); res(s, 'Resistance resolved'); ch(s, br); ch(s, co); res(s, 'Fell resolved'); ch(s, br); zones(s, 'graveyard');
  },
  'R6-104'() {
    const s = new S('R6-104', [{ battlefield: ['Lord of the Void', 'Swiftfoot Boots', ...n(7, 'Mountain')], hand: ['Bloodthirster'] }, { library: ['Brawn', 'Embodiment of Insight', ...n(5, 'Island')] }], { turn: 8 });
    const br = inz(s, 'Brawn', 'library', 1), lo = bf(s, 'Lord of the Void'), bo = bf(s, 'Swiftfoot Boots'); cast(s, 'Bloodthirster', 0, n(6, 'Mountain')); res(s, 'Bloodthirster resolved'); const bl = bf(s, 'Bloodthirster'); use(s, bo, kw('equip'), 0, ['Mountain'], [[/target|equip/i, bl, 0]]); res(s, 'equipped'); ch(s, bl);
    order(s, /Bloodthirster/i, /Lord/i); att(s, [lo, bl]); blk(s); dmg(s); res(s, 'Lord trigger resolved', [[/battlefield|creature/i, 'Brawn', undefined]]); zones(s, 'exile'); ch(s, br); res(s, 'Bloodthirster trigger resolved'); ch(s, bl); ch(s, lo);
    next(s, 'end_of_combat'); next(s, 'beginning_of_combat'); s.show('additional combat'); tryAtt(s, 'Bloodthirster attacks Opp', [[bl, 1]]); tryAtt(s, 'Brawn attacks Opp', [[br, 1]]); attempt(s, 'Boots moved to Brawn now', () => use(s, bo, kw('equip'), 0, 'self', [[/target|equip/i, br, 0]]));
    next(s, 'main2'); s.show('after the combats'); lives(s);
  },
  'R6-105'() {
    const s = new S('R6-105', [{ battlefield: ['Whip of Erebos', 'Lab Bear', ...n(4, 'Swamp')], graveyard: ['Professional Face-Breaker'], library: ['Swamp'] }, { battlefield: ['Mountain'], hand: ['Lab Bolt'] }], { turn: 8 });
    const sw = s.t.players[0].zones.library[0], fb = inz(s, 'Professional Face-Breaker', 'graveyard'), wh = bf(s, 'Whip of Erebos'); use(s, wh, other, 0, n(4, 'Swamp'), [[/target/i, fb, 0]]); res(s, 'Whip ability resolved'); ch(s, fb);
    att(s, [fb, 'Lab Bear']); blk(s); dmg(s); resAll(s, 'trigger resolved'); s.note(`Treasures: ${perms(s, 'Treasure').length}`); next(s, 'main2');
    use(s, fb, other, 0, [], [[/sacrifice/i, 'Treasure', 0]]); s.show('Face-Breaker ability activated'); res(s, 'ability resolved'); zone(s, 'exile'); play_(s, sw, 'plays the exiled Swamp'); s.show('Swamp played'); lands(s);
    cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, fb, 1]]); res(s, 'Bolt resolved'); ch(s, fb); zone(s, 'exile'); zone(s, 'graveyard'); lives(s);
  },
  'R6-106'() {
    const s = new S('R6-106', [{ battlefield: ['Lab Dragon', ...n(13, 'Mountain')], hand: ['Terror of Mount Velus', 'Stormscale Scion'] }, {}], { turn: 8 });
    const all = () => { for (const x of ['Lab Dragon', 'Terror of Mount Velus', 'Stormscale Scion']) for (const i of perms(s, x)) ch(s, i); };
    cast(s, 'Terror of Mount Velus', 0, n(7, 'Mountain')); res(s, 'Terror resolved'); resAll(s, 'its trigger resolved'); all(); cast(s, 'Stormscale Scion', 0, n(6, 'Mountain')); s.show('Scion cast'); while (s.snap.stack.items.length) { res(s, 'top resolved'); all(); }
    next(s, 'beginning_of_combat'); tryAtt(s, 'Terror attacks this turn', [[bf(s, 'Terror of Mount Velus'), 1]]); tryAtt(s, 'a Scion attacks this turn', [[bf(s, 'Stormscale Scion'), 1]]); att(s, ['Lab Dragon']); blk(s); dmg(s); dmg(s); next(s, 'main2'); lives(s);
  },
  'R6-107'() {
    const s = new S('R6-107', [{ battlefield: ['Brawn', 'Lightning Greaves', ...n(2, 'Forest')], hand: ['Lab Bear'] }, { battlefield: ['Lab Elf', 'Mountain'], hand: ['Lab Bolt'] }, {}], { turn: 8 });
    const br = bf(s, 'Brawn'), gr = bf(s, 'Lightning Greaves'), el = bf(s, 'Lab Elf', 1); cast(s, 'Lab Bear', 0, n(2, 'Forest')); res(s, 'Bear resolved'); const be = bf(s, 'Lab Bear'); use(s, gr, kw('equip'), 0, [], [[/target|equip/i, be, 0]]); res(s, 'equipped'); ch(s, be);
    att(s, [[be, 1], [br, 1]]); blk(s, [[el, be]]); attempt(s, 'Lab Bolt on Lab Bear', () => cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, be, 1]])); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, br, 1]]); res(s, 'Bolt resolved'); ch(s, br); ch(s, be);
    dmg(s, [[/divide/i, { divide: [1, 1] }, 0]]); zones(s, 'graveyard');
  },
  'R6-108'() {
    const s = new S('R6-108', [{ battlefield: ['Aerid Konstrari', 'Tempestra, Dame of Games', ...n(9, 'Mountain')] }, {}, {}], { turn: 8 });
    s.setup({ type: 'token_create', seat: 0, def: predefinedTokenDef('Heartwood'), count: 1 }); const H1 = bf(s, 'Heartwood'), ae = bf(s, 'Aerid Konstrari'), te = bf(s, 'Tempestra, Dame of Games'); ch(s, H1, 'H1');
    use(s, te, other, 0, n(3, 'Mountain'), [[/choose a target for Tempestra/i, ae, 0], [/sacrifice 1 for/i, H1, 0]]); s.show('Tempestra activated'); res(s, 'ability resolved'); const tk = perms(s, 'Aerid Konstrari').find((i) => i !== ae); ch(s, tk, 'the token'); ch(s, ae, 'the original'); res(s, 'enter trigger resolved'); const hw = () => s.note(`Heartwoods: ${perms(s, 'Heartwood').length}`); hw();
    att(s, [[ae, 1], [tk, 1]]); blk(s); use(s, tk, other, 0, n(6, 'Mountain')); s.show('{6} ability activated'); res(s, 'ability resolved'); hw(); ch(s, tk, 'the token'); ch(s, ae, 'the original'); dmg(s);
    goto_(s, 8, 'end'); s.show('end step'); res(s, 'sacrifice trigger resolved'); ch(s, tk, 'the token'); hw(); if (s.snap.stack.items.length) res(s, 'dies trigger resolved'); resAll(s); hw(); ch(s, ae, 'the original');
  },
  'R6-109'() {
    const s = new S('R6-109', [{ battlefield: ['Yavimaya, Cradle of Growth', ...n(6, 'Swamp'), 'Poison-Tip Archer', 'Lab Elf'], hand: ['Crown of Skemfar'] }, { battlefield: ['Mountain', ...n(4, 'Swamp')], hand: ['Lab Bolt', 'Fell the Profane // Fell Mire'] }], { turn: 8 });
    const ar = bf(s, 'Poison-Tip Archer'), cr = inz(s, 'Crown of Skemfar', 'hand'); abs(s, s.all('Swamp')[0]); ch(s, s.all('Swamp')[0]); abs(s, bf(s, 'Yavimaya, Cradle of Growth'));
    cast(s, cr, 0, ['Swamp:G', 'Swamp:G', 'Swamp:B', 'Swamp:B'], [[/enchant|target|attach/i, ar, 0]]); float(s); lands(s); res(s, 'Crown resolved'); ch(s, ar); ch(s, cr);
    cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, bf(s, 'Lab Elf'), 1]]); res(s, 'Bolt resolved'); ch(s, ar); resAll(s, 'trigger resolved'); lives(s);
    cast(s, 'Fell the Profane', 1, n(4, 'Swamp'), [[/target/i, ar, 1]]); res(s, 'Fell resolved'); if (s.snap.stack.items.length) resAll(s); lives(s); zone(s, 'graveyard'); lands(s);
    use(s, cr, other, 0, ['Yavimaya, Cradle of Growth:G', 'Swamp:B', 'Swamp:B'], [], { zone: 'graveyard' }); res(s, 'Crown ability resolved'); zone(s, 'hand'); zone(s, 'graveyard'); lands(s);
  },
  'R6-110'() {
    const s = new S('R6-110', [{ battlefield: ['Spiteful Prankster', 'Inkmoth Nexus', ...n(5, 'Mountain')], hand: ["Nahiri's Lithoforming", ...n(3, 'Mountain')], library: n(2, 'Island') }, {}], { turn: 8 });
    const ink = bf(s, 'Inkmoth Nexus'), hm = s.all('Mountain', 0, 'hand'); use(s, ink, other, 0, ['Mountain']); res(s, 'animated'); ch(s, ink);
    cast(s, "Nahiri's Lithoforming", 0, n(4, 'Mountain'), [], { x: 2 }); s.show('Lithoforming cast'); W(s, [[/target/i, 'p1', 0]], () => res(s, 'Lithoforming resolved', [[/sacrifice/i, [ink, 'Mountain'], 0]])); zone(s, 'hand'); zone(s, 'graveyard'); lands(s); resAll(s, 'Prankster trigger resolved'); lives(s);
    hm.forEach((m, k) => { play_(s, m, `plays Mountain ${k + 1}`); lands(s); }); attempt(s, 'an Island as a fourth land', () => play_(s, inz(s, 'Island', 'hand'), 'plays Island')); s.show('end');
  },
  'R6-111'() {
    const s = new S('R6-111', [{ battlefield: ['Ashaya, Soul of the Wild', ...n(5, 'Forest')], hand: ['Forest', 'Lab Bear', 'Emergent Sequence'], library: ['Lab Elf', 'Island'] }, {}], { turn: 8 });
    const as_ = bf(s, 'Ashaya, Soul of the Wild'), is = inz(s, 'Island', 'library'); ch(s, as_); play_(s, inz(s, 'Forest', 'hand'), 'plays Forest'); ch(s, as_); cast(s, 'Lab Bear', 0, n(2, 'Forest')); res(s, 'Bear resolved'); const be = bf(s, 'Lab Bear'); ch(s, be); ch(s, as_); abs(s, be);
    attempt(s, 'Lab Bear for {G}', () => use(s, be, mana, 0, [])); cast(s, 'Emergent Sequence', 0, n(2, 'Forest')); res(s, 'Sequence resolved', [[/search|basic/i, is, 0]]); ch(s, is); abs(s, is); ch(s, as_); lands(s);
  },
  'R6-112'() {
    const s = new S('R6-112', [{ battlefield: ['Yedora, Grave Gardener', 'Whisperwood Elemental', 'Lab Bear', ...n(7, 'Forest')], hand: ['Greenbelt Radical'], library: ['Island', 'Plains'] }, { battlefield: ['Mountain'], hand: ['Lab Bolt'] }], { turn: 8 });
    s.note('runner: setup: Greenbelt Radical is cast face down for real with 3 Forests, which are then untapped by the stage; so it arrived this turn, not on an earlier one'); const ra = inz(s, 'Greenbelt Radical', 'hand'), isl = s.t.players[0].zones.library[0]; cast(s, ra, 0, n(3, 'Forest'), [], { faceDown: 'disguise' }); resAll(s, 'Radical face down'); s.setup({ type: 'tap', seat: 0, iids: s.all('Forest'), tapped: false }); s.show('the play begins here');
    const ye = bf(s, 'Yedora, Grave Gardener'), wh = bf(s, 'Whisperwood Elemental'), be = bf(s, 'Lab Bear'), all = () => { ch(s, ye); ch(s, wh, 'Whisperwood'); ch(s, be, 'Lab Bear'); ch(s, ra, 'Radical'); ch(s, isl, 'the Island card'); }; all();
    use(s, wh, other, 0, []); s.show('Whisperwood sacrificed'); res(s, 'Yedora trigger resolved', [[/Yedora/i, true, 0]]); ch(s, wh, 'Whisperwood'); res(s, 'Whisperwood ability resolved'); for (const i of [ye, be, ra]) abs(s, i);
    order(s, /Yedora/i, /manifest/i); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, be, 1]]); res(s, 'Bolt resolved'); W(s, [[/Yedora/i, true, 0]], () => { res(s, 'top resolved'); res(s, 'next resolved'); }); all(); lib(s, 0, 3);
    prio(s, 0); s.act({ kind: 'turn_face_up', seat: 0, iid: ra, pay: { sources: s.sources(n(7, 'Forest'), 0).map((x) => ({ iid: x.iid, index: x.index })) } }, 'turns Greenbelt Radical face up, 7 Forests'); s.replies(); s.show('turned face up'); ch(s, ra); abs(s, ra); res(s, 'its trigger resolved'); all(); lands(s);
  },
});
