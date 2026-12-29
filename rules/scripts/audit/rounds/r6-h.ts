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
  'R6-194'() {
    const s = new S('R6-194', [{ battlefield: ['Karmic Justice', ...n(3, 'Plains')], hand: ['Banishing Light'] }, { battlefield: ['Lab Dragon', ...n(3, 'Plains'), ...n(3, 'Island')], hand: ['Austere Command'] }, { battlefield: ['Sol Ring', ...n(2, 'Forest')] }], { turn: 8 });
    const dr = bf(s, 'Lab Dragon', 1), pl = bf(s, 'Plains', 1), bl = inz(s, 'Banishing Light', 'hand'); s.note('runner: setup: on turn 8 Banishing Light is really cast and exiles the Lab Dragon'); cast(s, bl, 0, n(3, 'Plains')); W(s, [[/target/i, dr, 0]], () => res(s, 'Banishing Light resolved')); resAll(s, 'trigger resolved'); zones(s, 'exile');
    goto_(s, 9, 'main1'); s.show("Opp's main phase"); let k = 0; cast(s, 'Austere Command', 1, [...n(3, 'Plains'), ...n(3, 'Island')], [[/choose/i, { modes: [0, 1] }, 1]]); s.show('Command cast');
    W(s, [[/target/i, () => [[dr, pl][Math.min(k++, 1)]], 0, true]], () => res(s, 'Command resolved')); zones(s, 'graveyard'); zones(s, 'exile'); ch(s, dr); each(s, [[/destroy/i, true, 0, true]]); zones(s, 'graveyard'); lands(s, 1);
  },
  'R6-195'() {
    const s = new S('R6-195', [{ battlefield: ['Kogla, the Titan Ape', 'Vorinclex, Monstrous Raider', ...n(4, 'Forest')], hand: ['Questing Beast'] }, { battlefield: [...n(4, 'Forest'), ...n(3, 'Plains'), ...n(3, 'Swamp')], hand: ["Freyalise, Llanowar's Fury", 'Inkshield'] }, { battlefield: ['Sol Ring'] }], { turn: 5 });
    startAt(s, 5, 0, 'end'); goto_(s, 6, 'main1'); const fr = inz(s, "Freyalise, Llanowar's Fury", 'hand', 1), ko = bf(s, 'Kogla, the Titan Ape'), vo = bf(s, 'Vorinclex, Monstrous Raider'), qb = inz(s, 'Questing Beast', 'hand'), sr = bf(s, 'Sol Ring', 2);
    cast(s, fr, 1, [...n(4, 'Forest'), 'Plains']); res(s, 'Freyalise resolved'); ch(s, fr); abs(s, fr); use(s, fr, says(/Elf Druid|create_token|"token"/i), 1, []); ch(s, fr); res(s, '+2 resolved'); const el = s.t.players[1].zones.battlefield.find((i) => s.t.cards[i].isToken); ch(s, el); ch(s, fr); lands(s, 1);
    goto_(s, 8, 'main1'); cast(s, qb, 0, n(4, 'Forest')); res(s, 'Beast resolved'); ch(s, qb); ch(s, fr); lands(s, 1);
    att(s, [[qb, 1], [vo, 1], [ko, 2]], 1, [[/target/i, sr, 0]]); resAll(s, 'Kogla trigger resolved'); zone(s, 'graveyard', 2);
    cast(s, 'Inkshield', 1, [...n(2, 'Plains'), ...n(3, 'Swamp')]); res(s, 'Inkshield resolved'); lands(s, 1); tryBlk(s, 'the Elf token blocks Questing Beast', [[el, qb]]);
    blk(s); dmg(s, [[/target/i, fr, 0]]); s.note(`Inklings: ${perms(s, 'Inkling', 1).length}`); resAll(s, 'Beast trigger resolved', [[/target/i, fr, 0]]); ch(s, fr); zone(s, 'graveyard', 1); lives(s);
  },
  'R6-196'() {
    const s = new S('R6-196', [{ battlefield: ['Impact Tremors', ...n(4, 'Mountain')], hand: ['Tempt with Vengeance'] }, {}, {}], { turn: 8 });
    cast(s, 'Tempt with Vengeance', 0, n(4, 'Mountain'), [], { x: 3 }); s.show('Tempt cast'); res(s, 'Tempt resolved', [[/./, true, 1], [/./, false, 2]]); const el = perms(s, 'Elemental'); s.note(`Elementals: ${s.t.players.map((p) => `${p.name} ${perms(s, 'Elemental', p.seat).length}`).join(', ')}; items on the stack: ${s.snap.stack.items.length}`); each(s);
    att(s, el.map((i) => [i, 2])); blk(s); dmg(s);
  },
  'R6-197'() {
    const s = new S('R6-197', [{ battlefield: ['All Will Be One', 'Hardened Scales', 'Gyre Sage', ...n(2, 'Forest')], hand: ['Lab Bear', 'Lab Bear'] }, {}, { battlefield: ['Lab Bear'] }], { turn: 8 });
    const sa = bf(s, 'Gyre Sage'), cb = bf(s, 'Lab Bear', 2); ch(s, sa); cast(s, 'Lab Bear', 0, n(2, 'Forest')); res(s, 'first Bear resolved'); W(s, [[/target/i, cb, 0]], () => res(s, 'evolve resolved')); ch(s, sa); res(s, 'All Will Be One resolved'); zone(s, 'graveyard', 2); resAll(s);
    abs(s, sa); use(s, sa, mana, 0, []); float(s); cast(s, inz(s, 'Lab Bear', 'hand'), 0, []); float(s); res(s, 'second Bear resolved'); resAll(s); ch(s, sa); others(s);
  },
  'R6-198'() {
    const s = new S('R6-198', [{ battlefield: ['Sun Titan', 'Captain Kirk, Boldly Going', ...n(3, 'Forest'), ...n(2, 'Island')], hand: ["T'Pring, Never Parted"], graveyard: ['Forest', 'Lab Bear'], library: ['Lab Elf', 'Lab Blade', 'Plains', 'Island'] }, {}, { battlefield: ['Lab Dragon'] }, {}], { turn: 8 });
    const ti = bf(s, 'Sun Titan'), ki = bf(s, 'Captain Kirk, Boldly Going'), be = inz(s, 'Lab Bear', 'graveyard'), dr = bf(s, 'Lab Dragon', 2); lib(s, 0, 5);
    att(s, [[ti, 1], [ki, 1]], 1, [[/target/i, be, 0]]); resAll(s, 'triggers resolved', [[/search where/i, /Only the graveyard/, 0], [/search your|graveyard for/i, 'Forest', 0], [/return|battlefield/i, true, 0]]); zone(s, 'hand'); zone(s, 'graveyard'); lib(s, 0, 5); ch(s, be); blk(s); dmg(s); ch(s, ti); ch(s, ki);
    next(s, 'main2'); cast(s, "T'Pring, Never Parted", 0, [...n(3, 'Forest'), ...n(2, 'Island')]); W(s, [[/target/i, (q) => [q.among.find((i) => i === ti) ?? q.among.find((i) => i === dr) ?? q.among[0]], 0, true]], () => res(s, "T'Pring resolved")); res(s, 'trigger resolved', [[/fight/i, true, 0]]); zones(s, 'graveyard'); each(s); zone(s, 'hand'); lib(s, 0, 4); lives(s);
  },
  'R6-199'() {
    const s = new S('R6-199', [{ battlefield: ['Kambal, Profiteering Mayor', 'Ayara, First of Locthwain', ...n(3, 'Swamp')], hand: ['Slaughter Specialist', 'Fatal Push'] }, { battlefield: n(2, 'Plains'), hand: ['Raise the Alarm'] }, {}], { turn: 8 });
    cast(s, 'Slaughter Specialist', 0, n(2, 'Swamp')); res(s, 'Specialist resolved'); lives(s); each(s); others(s); others(s, 1); others(s, 2); const hu = bf(s, 'Human', 1);
    cast(s, 'Fatal Push', 0, ['Swamp'], [[/target/i, hu, 0]]); res(s, 'Push resolved'); each(s); ch(s, bf(s, 'Slaughter Specialist'));
    goto_(s, 8, 'end'); cast(s, 'Raise the Alarm', 1, n(2, 'Plains')); res(s, 'Alarm resolved'); each(s); s.show('end'); lives(s);
  },
  'R6-200'() {
    const s = new S('R6-200', [{ battlefield: ['Forgotten Ancient', 'Lab Elf', 'Lab Bear', 'Lightning Greaves'] }, { battlefield: n(2, 'Mountain'), hand: ['Lab Bolt', 'Lab Bolt'] }, { battlefield: n(2, 'Forest'), hand: ['Lab Bear'] }, { battlefield: n(2, 'Forest'), hand: ['Lab Bear'] }], { turn: 4 });
    const fa = bf(s, 'Forgotten Ancient'), el = bf(s, 'Lab Elf'), be = bf(s, 'Lab Bear'), yes = () => s.note(`Ancient: ${s.t.cards[fa].counters['+1/+1'] ?? 0} counters`); s.setup({ type: 'attach', seat: 0, iid: bf(s, 'Lightning Greaves'), to: be }); s.will(/Forgotten Ancient — put/i, true, 0, true); ch(s, be); startAt(s, 4, 0, 'end');
    goto_(s, 5, 'main1'); cast(s, inz(s, 'Lab Bolt', 'hand', 1), 1, ['Mountain'], [[/target/i, fa, 1]]); s.show('Bolt cast'); each(s); ch(s, fa); yes();
    goto_(s, 6, 'main1'); cast(s, 'Lab Bear', 2, n(2, 'Forest')); each(s); ch(s, fa); goto_(s, 7, 'main1'); cast(s, 'Lab Bear', 3, n(2, 'Forest')); each(s); ch(s, fa);
    goto_(s, 8, 'upkeep'); s.show('your upkeep'); cast(s, inz(s, 'Lab Bolt', 'hand', 1), 1, ['Mountain'], [[/target/i, el, 1]]); s.show('Bolt cast'); res(s, 'counter trigger resolved'); yes(); res(s, 'Bolt resolved'); zone(s, 'graveyard');
    res(s, 'upkeep trigger resolved', [[/move|how many|counter/i, (q) => (q.kind === 'number' ? 3 : q.kind === 'may' ? true : q.kind === 'divide' ? q.parts.map((p) => (p.id === be ? 3 : 0)) : q.kind === 'choose_objects' ? (q.min === 0 ? [] : [be]) : 0), 0, true]]); ch(s, be); ch(s, fa); yes();
  },
  'R6-201'() {
    const s = new S('R6-201', [{ battlefield: ['Mountain', ...n(8, 'Forest')], hand: ['Pyrotechnic Performer', 'Temur War Shaman'], library: ['Swamp', 'Lab Bear'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Elf'] }], { turn: 5 });
    const pp = inz(s, 'Pyrotechnic Performer', 'hand'), ob = bf(s, 'Lab Bear', 1), ce = bf(s, 'Lab Elf', 2), mb = inz(s, 'Lab Bear', 'library'); s.note('runner: setup: on turn 5 Performer is cast face down, paid by hand; the card drawn on turn 8 is a Swamp'); s.put(pp, 0, { faceDown: 'disguise' }, { pay: 'self' }); resAll(s, 'face down'); goto_(s, 8, 'main1'); ch(s, pp); lib(s, 0, 3); zone(s, 'hand');
    cast(s, 'Temur War Shaman', 0, n(6, 'Forest')); res(s, 'Shaman resolved'); res(s, 'manifest resolved'); ch(s, mb, 'the manifested card'); if (s.snap.stack.items.length) s.note('runner: something is on the stack'); order(s, /Performer/i, /Shaman/i);
    W(s, [[/target/i, ob, 0]], () => faceUp(s, pp, ['Mountain'], 'turns Performer face up, Mountain')); s.show('Performer face up'); ch(s, pp); res(s, 'top resolved', [[/fight/i, true, 0]]); zones(s, 'graveyard'); res(s, 'next resolved'); lives(s);
    W(s, [[/target/i, ce, 0]], () => faceUp(s, mb, n(2, 'Forest'), 'turns the manifested card face up, 2 Forests')); s.show('manifested card face up'); each(s, [[/fight/i, true, 0]]); ch(s, mb); zones(s, 'graveyard'); lives(s);
  },
  'R6-202'() {
    const s = new S('R6-202', [{ battlefield: [...n(3, 'Forest'), ...n(3, 'Plains')], hand: ['Buried in the Garden', 'Karmic Justice'] }, { battlefield: ['Lab Dragon', 'Plains', 'Swamp', 'Mountain'], hand: ['Vindicate'] }, { battlefield: ['Lab Bear'] }], { turn: 8 });
    const fs = perms(s, 'Forest'), A = fs[2], dr = bf(s, 'Lab Dragon', 1), au = inz(s, 'Buried in the Garden', 'hand'); s.note('runner: Forest A is the third Forest listed'); cast(s, au, 0, ['Forest', 'Forest', 'Plains', 'Plains'], [[/target|enchant/i, A, 0]]); ch(s, A, 'A'); W(s, [[/target/i, dr, 0]], () => res(s, 'Buried resolved')); ch(s, au); res(s, 'trigger resolved'); zones(s, 'exile');
    attempt(s, 'Forest A tapped for mana with white named in the action', () => { const r = use(s, A, mana, 0, [], [], { color: 'W' }); float(s); return r; });
    use(s, A, mana, 0, [], [[/colou?r|mana/i, /\{W\}|white/i, 0]]); s.show('A tapped for mana'); float(s); cast(s, 'Karmic Justice', 0, ['Plains']); float(s); res(s, 'Justice resolved');
    goto_(s, 9, 'main1'); cast(s, 'Vindicate', 1, ['Plains', 'Swamp', 'Mountain'], [[/target/i, A, 1]]); W(s, [[/target/i, dr, 0]], () => res(s, 'Vindicate resolved')); zones(s, 'graveyard'); ch(s, dr); each(s, [[/destroy/i, true, 0]]); ch(s, dr); zones(s, 'graveyard');
  },
  'R6-203'() {
    const s = new S('R6-203', [{ battlefield: ['Faerie Mastermind', 'Reconnaissance Mission', 'Plains', 'Plains', 'Island'], hand: ['Aven Interrupter'] }, { battlefield: n(4, 'Swamp'), hand: ["Night's Whisper"] }, {}, {}], { turn: 8 });
    const nw = inz(s, "Night's Whisper", 'hand', 1), ai = inz(s, 'Aven Interrupter', 'hand'), fm = bf(s, 'Faerie Mastermind'); goto_(s, 9, 'main1'); hands(s); cast(s, nw, 1, n(2, 'Swamp')); cast(s, ai, 0, ['Plains', 'Plains', 'Island']); W(s, [[/target/i, nw, 0]], () => res(s, 'Interrupter resolved')); res(s, 'trigger resolved'); resAll(s); zones(s, 'exile'); hands(s); lives(s); s.note(`Night's Whisper card: ${JSON.stringify(s.t.cards[nw].chosen ?? null)}`); costs(s, nw, 1);
    attempt(s, "Night's Whisper from exile on turn 9, 2 Swamps", () => cast(s, nw, 1, n(2, 'Swamp'), [], {}, 'exile')); next(s, 'main2'); attempt(s, "Night's Whisper from exile in the second main phase, free", () => cast(s, nw, 1, [], [], { alt: 'other' }, 'exile'));
    goto_(s, 12, 'main1'); hands(s); att(s, [[fm, 3], [ai, 3]]); blk(s); dmg(s); each(s, [[/draw/i, true, 0, true]]); hands(s);
    goto_(s, 13, 'main1'); hands(s); costs(s, nw, 1); lands(s, 1); const alt = altCosts(view(s), s.behaviourOf, 1, nw)[0]; s.note(`runner: the way it is offered: ${JSON.stringify(alt ?? null)}`);
    attempt(s, 'cast without paying anything', () => cast(s, nw, 1, [], [], alt ? { alt: alt.alt } : {}, 'exile')); s.note('runner: the cost words in the cast lines and cost notes are the script tool\'s own reckoning; two Swamps are given as payment'); cast(s, nw, 1, n(2, 'Swamp'), [], alt ? { alt: alt.alt } : {}, 'exile'); float(s); lands(s, 1); each(s); hands(s); lives(s); zones(s, 'graveyard');
  },
  'R6-204'() {
    const s = new S('R6-204', [{ battlefield: ['Elderfang Venom', 'Lab Elf', ...n(3, 'Forest')], hand: ["Archdruid's Charm"] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Dragon'] }], { turn: 8 });
    const el = bf(s, 'Lab Elf'), dr = bf(s, 'Lab Dragon', 2); att(s, [[el, 1]]); ch(s, el); blk(s, [['Lab Bear', el]]);
    cast(s, "Archdruid's Charm", 0, n(3, 'Forest'), [[/choose/i, { modes: [1] }, 0], [/target/i, (q) => [q.among.includes(el) ? el : dr], 0, true]]); s.show('Charm cast'); res(s, 'Charm resolved'); ch(s, el); zones(s, 'graveyard'); ch(s, dr); dmg(s); zones(s, 'graveyard'); each(s);
  },
  'R6-205'() {
    const s = new S('R6-205', [{ battlefield: ['Fortune, Loyal Steed', ...n(4, 'Plains')], hand: ['Solemn Simulacrum'], library: ['Plains', 'Island', 'Plains', 'Swamp'] }, {}], { turn: 8 });
    const fo = bf(s, 'Fortune, Loyal Steed'), so = inz(s, 'Solemn Simulacrum', 'hand'); cast(s, so, 0, n(4, 'Plains')); res(s, 'Solemn resolved'); res(s, 'trigger resolved', [[/search/i, 'Plains', 0]]); lands(s); ch(s, so); abs(s, fo);
    use(s, fo, kw('saddle'), 0, [], [[/saddle|tap/i, so, 0]]); s.show('saddle activated'); res(s, 'saddled'); ch(s, fo); ch(s, so); att(s, [fo]); resAll(s, 'attack trigger resolved'); blk(s); dmg(s); ch(s, fo);
    order(s, /Fortune/i, /Solemn/i); if (s.t.step !== 'end_of_combat') next(s, 'end_of_combat'); s.show('end of combat'); W(s, [[/up to one|saddled|exile/i, so, 0]], () => res(s, 'delayed trigger resolved')); ch(s, fo); ch(s, so); combat(s); lib(s, 0, 4);
    each(s, [[/search/i, 'Plains', 0], [/scry/i, (q) => ({ top: q.cards, away: [] }), 0]]); lib(s, 0, 4); lands(s); ch(s, fo); ch(s, so); hands(s); lives(s);
  },
  'R6-206'() {
    const s = new S('R6-206', [{ battlefield: ['Gix, Yawgmoth Praetor', 'Lab Bear', 'Talisman of Indulgence', ...n(6, 'Swamp')], hand: ['Lab Elf', 'Lab Blade'] }, { library: ['Forest', 'Lab Bear'] }], { turn: 8 });
    const gi = bf(s, 'Gix, Yawgmoth Praetor'); att(s, [gi, 'Lab Bear']); blk(s); dmg(s); res(s, 'first trigger resolved', [[/pay/i, true, 0]]); lives(s); hands(s); res(s, 'second trigger resolved', [[/pay/i, false, 0]]); lives(s); hands(s); resAll(s);
    next(s, 'main2'); zone(s, 'hand'); abs(s, gi); use(s, gi, other, 0, [...n(6, 'Swamp'), 'Talisman of Indulgence:B'], [[/discard/i, ['Lab Elf', 'Lab Blade'], 0], [/target/i, 'p1', 0]], { x: 2 }); s.show('Gix activated'); lives(s); zone(s, 'graveyard'); float(s);
    res(s, 'ability resolved', [[/play|cast/i, (q) => (q.kind === 'may' ? true : q.among.slice(0, q.max)), 0, true]]); zones(s, 'exile'); resAll(s); const fo = inz(s, 'Forest', 'exile', 1), ob = inz(s, 'Lab Bear', 'exile', 1);
    if (fo) { s.note('runner: the Forest is still in exile after the resolution; it is played from there'); s.act({ kind: 'play_land', seat: 0, iid: fo }, 'plays the exiled Forest'); s.replies(); } if (ob) { s.note('runner: Lab Bear is still in exile after the resolution; it is cast from there'); costs(s, ob); cast(s, ob, 0, [], [], { alt: 'other' }, 'exile'); resAll(s, 'Bear resolved'); } others(s); lands(s); lives(s); zones(s, 'exile');
  },
  'R6-207'() {
    const s = new S('R6-207', [{ battlefield: ['Groundchuck & Dirtbag', 'Gruul Turf', 'Forest', 'Sol Ring'], hand: ['Questing Beast', 'Llanowar Elves', 'Talisman of Indulgence'] }, { battlefield: ['Lab Bear'] }], { turn: 8 });
    const gd = bf(s, 'Groundchuck & Dirtbag'), qb = inz(s, 'Questing Beast', 'hand'); use(s, 'Gruul Turf', mana, 0, []); float(s); s.show('Turf tapped'); use(s, 'Forest', mana, 0, []); float(s); s.show('Forest tapped'); cast(s, qb, 0, []); float(s); res(s, 'Beast resolved'); cast(s, 'Llanowar Elves', 0, []); float(s); res(s, 'Elves resolved');
    use(s, 'Sol Ring', mana, 0, []); float(s); cast(s, 'Talisman of Indulgence', 0, []); float(s); res(s, 'Talisman resolved'); att(s, [gd, qb]); blk(s, [['Lab Bear', gd]]); dmg(s, [[/divide/i, { divide: [2, 6] }, 0]]); zone(s, 'graveyard', 1); resAll(s);
  },
  'R6-208'() {
    const s = new S('R6-208', [{ battlefield: ['Mountain', 'Plains'], hand: ['Deflecting Palm'] }, { battlefield: ['Twinflame Tyrant', 'Lab Dragon', 'Lightning Greaves', 'Lab Bear'] }, {}], { turn: 8 });
    const dr = bf(s, 'Lab Dragon', 1); s.setup({ type: 'attach', seat: 1, iid: bf(s, 'Lightning Greaves', 1), to: dr }); ch(s, dr); startAt(s, 8, 0, 'end'); goto_(s, 9, 'main1'); att(s, [[dr, 0], ['Lab Bear', 0]], 0); blk(s); cast(s, 'Deflecting Palm', 0, ['Mountain', 'Plains']); s.show('Palm cast'); res(s, 'Palm resolved', [[/source/i, dr, 0]]);
    dmg(s, [[/first|order|apply|which/i, (q) => (q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /Tyrant|double/i.test(o))) : q.kind === 'order_items' ? [...q.items].sort((a, b) => Number(/Palm/i.test(a.label)) - Number(/Palm/i.test(b.label))).map((i) => i.id) : q.among.slice(0, Math.max(1, q.min))), undefined, true]]); resAll(s); lives(s);
  },
  'R6-209'() {
    const s = new S('R6-209', [{ battlefield: ['Treasure Map // Treasure Cove', 'Staff of Compleation', 'Plains'], library: ['Lab Bear', 'Lab Elf'] }, {}], { turn: 8 });
    const tm = bf(s, 'Treasure Map'), st = bf(s, 'Staff of Compleation'); counters(s, tm, 'landmark', 2); abs(s, st); use(s, st, says(/prolif/i), 0, []); lives(s); res(s, 'proliferate resolved', [[/prolif/i, (q) => [tm], 0]]); ch(s, tm);
    use(s, tm, other, 0, ['Plains']); s.show('Map activated'); res(s, 'Map ability resolved', [[/scry/i, (q) => ({ top: [], away: q.cards }), 0]]); ch(s, tm); others(s); lib(s, 0, 3); abs(s, tm);
    attempt(s, 'Treasure Cove for {C}', () => use(s, tm, mana, 0, [])); attempt(s, "Treasure Cove's draw ability", () => use(s, tm, other, 0, []));
    goto_(s, 10, 'main1'); zone(s, 'hand'); ch(s, tm); use(s, tm, other, 0, []); s.show('Cove activated'); res(s, 'draw resolved'); zone(s, 'hand'); s.note(`Treasures: ${perms(s, 'Treasure').length}`); const f = inz(s, 'Forest', 'hand'); if (f) attempt(s, 'a land from hand', () => play_(s, f, 'plays Forest from hand'));
  },
  'R6-210'() {
    const s = new S('R6-210', [{ battlefield: ['The Ancient One', ...n(2, 'Island'), ...n(2, 'Swamp')], hand: ['Threefold Thunderhulk'], library: ['Island'], graveyard: ['Lab Bear', 'Lab Elf', 'Lab Dragon', 'Lab Blade', 'Sol Ring', 'Swamp', 'Forest', 'Lab Bolt'] }, {}], { turn: 8 });
    const an = bf(s, 'The Ancient One'); tryAtt(s, 'The Ancient One attacks before the activation', [[an, 1]]); abs(s, an); use(s, an, other, 0, [...n(2, 'Island'), ...n(2, 'Swamp')]); s.show('ability activated'); W(s, [[/which player/i, 'p1', 0]], () => res(s, 'ability resolved', [[/discard/i, 'Threefold Thunderhulk', 0]])); zone(s, 'hand'); zone(s, 'graveyard'); lib(s, 1); res(s, 'mill trigger resolved'); lib(s, 1); zone(s, 'graveyard', 1);
    att(s, [an]); blk(s); dmg(s);
  },
  'R6-211'() {
    const s = new S('R6-211', [{ battlefield: ['Lab Bear', 'Lab Elf', 'Sol Ring', ...n(6, 'Forest'), ...n(2, 'Island')], hand: ['Aether Channeler', "Man-o'-War", 'Natural Order'], library: ['Swamp', 'Craterhoof Behemoth'] }, { battlefield: ['Lab Dragon', 'Mountain'], hand: ['Lab Bolt'] }], { turn: 8 });
    const el = bf(s, 'Lab Elf'), be = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1), cb = inz(s, 'Craterhoof Behemoth', 'library'); cast(s, 'Aether Channeler', 0, ['Island', 'Sol Ring']); W(s, [[/choose/i, /Bird/, 0]], () => res(s, 'Channeler resolved')); res(s, 'trigger resolved'); const bi = bf(s, 'Bird'); ch(s, bi);
    cast(s, "Man-o'-War", 0, ['Island', 'Forest', 'Forest']); W(s, [[/target/i, dr, 0]], () => res(s, 'Man-o-War resolved')); res(s, 'trigger resolved'); zone(s, 'hand', 1);
    cast(s, 'Natural Order', 0, n(4, 'Forest'), [[/sacrifice/i, el, 0]]); s.show('Natural Order cast'); zone(s, 'graveyard'); res(s, 'Natural Order resolved', [[/search/i, cb, 0]]); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, bi, 1]]); res(s, 'Bolt resolved'); res(s, 'Craterhoof trigger resolved'); others(s);
    tryAtt(s, 'Aether Channeler attacks', [[bf(s, 'Aether Channeler'), 1]]); tryAtt(s, "Man-o'-War attacks", [[bf(s, "Man-o'-War"), 1]]); att(s, [cb, be]); blk(s); dmg(s);
  },
  'R6-212'() {
    const s = new S('R6-212', [{ battlefield: ['Tempestra, Dame of Games', 'Biotech Specialist', 'Twitching Doll', ...n(3, 'Mountain')] }, {}, {}, {}], { turn: 8 });
    token(s, 'Lander', 1); const la = bf(s, 'Lander'), sp = bf(s, 'Biotech Specialist'), te = bf(s, 'Tempestra, Dame of Games'), dl = bf(s, 'Twitching Doll'); counters(s, dl, 'nest', 2);
    use(s, te, other, 0, n(3, 'Mountain'), [[/which opponent/i, 'p1', 0], [/target/i, sp, 0], [/sacrifice/i, la, 0]]); s.show('Tempestra activated'); each(s); others(s); abs(s, dl);
    let k = 0; use(s, dl, other, 0, [], [[/which opponent/i, () => [['p1', 'p2'][Math.min(k++, 1)]], 0, true]]); s.show('Doll activated'); each(s); others(s); goto_(s, 8, 'end'); s.show('end step'); each(s); others(s); lives(s);
  },
  'R6-213'() {
    const s = new S('R6-213', [{ battlefield: ['The World Tree', ...n(5, 'Plains'), ...n(5, 'Forest')], library: ['Lab Elf', 'Athreos, God of Passage', 'Island', 'Valki, God of Lies // Tibalt, Cosmic Impostor'] }, { battlefield: ['Mountain'], hand: ['Lab Bolt', 'Lab Bear'] }], { turn: 12 });
    const wt = bf(s, 'The World Tree'), at = inz(s, 'Athreos, God of Passage', 'library'), va = inz(s, 'Valki, God of Lies', 'library'), ob = inz(s, 'Lab Bear', 'hand', 1); abs(s, wt); abs(s, bf(s, 'Plains'));
    use(s, wt, other, 0, ['Plains:W', 'Plains:W', 'Plains:U', 'Plains:U', 'Plains:B', 'Forest:B', 'Forest:R', 'Forest:R', 'Forest:G', 'Forest:G']); s.show('World Tree activated'); float(s); lands(s); zone(s, 'graveyard'); res(s, 'ability resolved', [[/search/i, [at, va], 0]]); ch(s, at); ch(s, va); s.note(`Valki face index ${s.t.cards[va].faceIndex ?? 0}`);
    res(s, 'Valki trigger resolved', [[/choose|exile|reveal/i, ob, 0]]); zones(s, 'exile'); zone(s, 'hand', 1); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, va, 1]]); W(s, [[/target/i, 'p1', 0]], () => res(s, 'Bolt resolved')); zone(s, 'hand', 1); zones(s, 'exile'); zone(s, 'graveyard'); res(s, 'Athreos trigger resolved', [[/pay/i, false, 1]]); lives(s); zone(s, 'hand'); resAll(s); ch(s, at);
  },
  'R6-214'() {
    const s = new S('R6-214', [{ battlefield: ['Spiteful Prankster', ...n(2, 'Mountain')], hand: ['Untimely Malfunction'] }, { battlefield: ['Lab Bear', 'Mountain'], hand: ['Lab Bolt'] }], { turn: 8 });
    const sp = bf(s, 'Spiteful Prankster'), be = bf(s, 'Lab Bear', 1), lb = inz(s, 'Lab Bolt', 'hand', 1); startAt(s, 8, 0, 'end'); goto_(s, 9, 'main1'); cast(s, lb, 1, ['Mountain'], [[/target/i, sp, 1]]);
    cast(s, 'Untimely Malfunction', 0, n(2, 'Mountain'), [[/choose/i, { modes: [1] }, 0], [/target/i, 'Lab Bolt', 0]]); s.show('Malfunction cast'); res(s, 'Malfunction resolved', [[/target|change/i, (q) => (q.kind === 'may' ? true : [be]), 0, true]]); W(s, [[/target/i, 'p1', 0]], () => res(s, 'Bolt resolved')); zones(s, 'graveyard'); ch(s, sp); each(s);
  },
  'R6-215'() {
    const s = new S('R6-215', [{ battlefield: ['Fable of the Mirror-Breaker // Reflection of Kiki-Jiki', 'Mountain'], hand: ['Threefold Thunderhulk'] }, {}], { turn: 7 });
    const fb = bf(s, 'Fable of the Mirror-Breaker'), th = inz(s, 'Threefold Thunderhulk', 'hand'); s.note('runner: setup: the Thunderhulk is moved to the battlefield by hand and gets its 4 counters'); toBf(s, th); counters(s, th, '+1/+1', 4 - (s.t.cards[th].counters['+1/+1'] ?? 0)); counters(s, fb, 'lore', 2); startAt(s, 7, 1, 'end'); goto_(s, 8, 'main1'); s.show('main phase'); ch(s, fb); ch(s, th);
    res(s, 'chapter III resolved'); ch(s, fb); abs(s, fb); resAll(s); attempt(s, 'Reflection on turn 8', () => use(s, fb, other, 0, ['Mountain'], [[/target/i, th, 0]]));
    goto_(s, 10, 'main1'); use(s, fb, other, 0, ['Mountain'], [[/target/i, th, 0]]); s.show('Reflection activated'); res(s, 'ability resolved'); const tk = perms(s, 'Threefold Thunderhulk').find((i) => i !== th); ch(s, tk, 'the token'); resAll(s, 'enter trigger resolved'); s.note(`Gnomes: ${perms(s, 'Gnome').length}`); ch(s, tk, 'the token');
    att(s, [tk]); resAll(s, 'attack trigger resolved'); s.note(`Gnomes: ${perms(s, 'Gnome').length}`); blk(s); dmg(s); goto_(s, 10, 'end'); s.show('end step'); each(s); ch(s, th); s.note(`Gnomes: ${perms(s, 'Gnome').length}`);
  },
  'R6-216'() {
    const s = new S('R6-216', [{ battlefield: ['Twinflame Tyrant', 'Neheb, the Eternal', ...n(2, 'Mountain')], hand: ['Shatterskull Smashing // Shatterskull, the Hammer Pass'] }, { hand: ['Elspeth, Storm Slayer'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Dragon'] }], { turn: 8 });
    const ty = bf(s, 'Twinflame Tyrant'), ne = bf(s, 'Neheb, the Eternal'), es = inz(s, 'Elspeth, Storm Slayer', 'hand', 1), dr = bf(s, 'Lab Dragon', 3), sm = s.t.players[0].zones.hand[0]; s.note('runner: setup: Elspeth is moved to the battlefield by hand and gets loyalty 5'); toBf(s, es, 1); counters(s, es, 'loyalty', 5 - (s.t.cards[es].counters.loyalty ?? 0), 1); ch(s, es);
    att(s, [[ty, 1], [ne, 2]]); blk(s, [[bf(s, 'Lab Bear', 2), ne]]); resAll(s, 'afflict resolved'); lives(s); dmg(s); next(s, 'main2'); s.show('second main phase'); resAll(s, "Neheb's trigger resolved"); float(s);
    cast(s, sm, 0, [], [[/divide|target/i, (q) => (q.kind === 'divide' ? q.parts.map((p) => (/Dragon/.test(p.label) ? 3 : 11)) : [dr, es]), 0, true]], { x: 7 }); s.show('Smashing cast'); float(s); lands(s); res(s, 'Smashing resolved'); zones(s, 'graveyard'); ch(s, dr); ch(s, es); lives(s);
  },
  'R6-217'() {
    const s = new S('R6-217', [{ battlefield: n(2, 'Mountain'), hand: ['Ainok Survivalist', 'Skirk Alarmist'] }, { battlefield: ['Sol Ring', 'Mountain'], hand: ['Lab Bolt'] }], { turn: 6 });
    const su = inz(s, 'Ainok Survivalist', 'hand'), al = inz(s, 'Skirk Alarmist', 'hand'), sr = bf(s, 'Sol Ring', 1); s.note('runner: setup: on turn 6 Survivalist is cast face down, paid by hand'); s.put(su, 0, { faceDown: 'megamorph' }, { pay: 'self' }); resAll(s, 'face down'); goto_(s, 8, 'main1'); ch(s, su);
    cast(s, al, 0, n(2, 'Mountain')); res(s, 'Alarmist resolved'); use(s, al, other, 0, [], [[/target/i, su, 0]]); s.show('Alarmist activated'); cast(s, 'Lab Bolt', 1, ['Mountain'], [[/target/i, al, 1]]); res(s, 'Bolt resolved'); zone(s, 'graveyard'); W(s, [[/target/i, sr, 0]], () => res(s, "Alarmist's ability resolved")); ch(s, su); res(s, 'Survivalist trigger resolved'); zone(s, 'graveyard', 1);
    att(s, [su]); blk(s); dmg(s); goto_(s, 8, 'end'); s.show('end step'); each(s); zone(s, 'graveyard'); s.show('end');
  },
  'R6-218'() {
    const s = new S('R6-218', [{ battlefield: ['Blasting Station', 'Yedora, Grave Gardener', 'Lab Bear', 'Mountain'], hand: ["Krenko's Command"] }, {}], { turn: 8 });
    const bs = bf(s, 'Blasting Station'), be = bf(s, 'Lab Bear'); use(s, bs, other, 0, [], [[/target/i, 'p1', 0], [/sacrifice/i, be, 0]]); s.show('Station activated'); each(s, [[/return|may|face down/i, true, 0]]); ch(s, be); ch(s, bs);
    use(s, be, mana, 0, []); float(s); cast(s, "Krenko's Command", 0, ['Mountain']); float(s); res(s, 'Command resolved'); ch(s, bs); res(s, 'first untap trigger resolved', [[/untap/i, true, 0]]); ch(s, bs);
    use(s, bs, other, 0, [], [[/target/i, 'p1', 0], [/sacrifice/i, 'Goblin', 0]]); s.show('Station activated'); res(s, 'Station resolved'); lives(s); ch(s, bs); res(s, 'second untap trigger resolved', [[/untap/i, true, 0]]); ch(s, bs); use(s, bs, other, 0, [], [[/target/i, 'p1', 0], [/sacrifice/i, 'Goblin', 0]]); s.show('Station activated'); each(s); others(s); lives(s);
  },
  'R6-219'() {
    const s = new S('R6-219', [{ battlefield: ['Tireless Tracker', ...n(2, 'Forest')], hand: ['Riveteers Overlook'], library: ['Lab Elf', 'Swamp', 'Lab Blade', 'Island', 'Lab Bear', 'Plains', 'Lab Dragon'] }, {}], { turn: 8 });
    trimLib(s, 0, 7); const tr = bf(s, 'Tireless Tracker'); order(s, /Tracker/i, /Overlook/i); s.land('Riveteers Overlook'); s.show('Overlook played'); res(s, 'Overlook trigger resolved'); zone(s, 'graveyard'); res(s, 'follow-up resolved', [[/search/i, 'Swamp', 0]]); lives(s); lands(s); each(s); s.note(`Clues: ${perms(s, 'Clue').length}`); ch(s, tr);
    use(s, 'Clue', other, 0, n(2, 'Forest')); s.show('Clue activated'); hands(s); res(s, 'top resolved'); ch(s, tr); hands(s); res(s, 'next resolved'); hands(s); s.note(`Clues: ${perms(s, 'Clue').length}`); ch(s, tr);
  },
  'R6-220'() {
    const s = new S('R6-220', [{ battlefield: ['Oviya, Automech Artisan', 'Forest'], hand: ['Threefold Thunderhulk', 'Mountain'] }, { battlefield: ['Lab Bear'] }], { turn: 7 });
    const ov = bf(s, 'Oviya, Automech Artisan'), th = inz(s, 'Threefold Thunderhulk', 'hand'); s.note('runner: a Mountain is in hand too, to show what is offered'); startAt(s, 7, 1, 'main2'); goto_(s, 7, 'end'); use(s, ov, other, 0, ['Forest']); s.show('Oviya activated'); res(s, 'ability resolved', [[/hand|battlefield/i, th, 0]]); ch(s, th); resAll(s, 'enter trigger resolved'); ch(s, th); s.note(`Gnomes: ${perms(s, 'Gnome').length}`);
    goto_(s, 8, 'main1'); att(s, [th]); ch(s, th); resAll(s, 'attack trigger resolved'); s.note(`Gnomes: ${perms(s, 'Gnome').length}`); blk(s, [['Lab Bear', th]]); dmg(s, [[/divide/i, { divide: [2, 3] }, 0]]); zone(s, 'graveyard', 1); ch(s, th);
  },
});
