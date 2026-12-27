// @ts-nocheck
// a transcript script, run with tsx
import { S as S0, play, n, who, noBlock, drop, lives, bf, perms, zone, zones, lib, chars, lands, act, kw, has, mana, acts, adv, playLand, tried, offered, prio, floating, hold, lower, to, R, walk, turnTo, mustAttack, damage, main2, cl, alts, ctr, token, commander, seenBy, topSeen, stack } from '../runnerKit';
import { applyOverlay } from '../../../state/overlay';
import { predefinedTokenDef } from '../../../engine/tokens';

// Scenes can be named as arguments as well as with ONLY=.
if (process.argv.length > 2) process.env.ONLY = process.argv.slice(2).join(',');

/** The stock cards of the brief that the stage doesn't have. */
const lab = (id, typeLine, more = {}) => ({ id, name: id, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], ...more });
const LABS = [
  lab('Lab Ox', 'Creature — Ox', { power: '3', toughness: '3', manaCost: '{2}{G}', manaValue: 3, colors: ['G'] }),
  lab('Lab Kill', 'Instant', { manaCost: '{1}{B}', manaValue: 2, colors: ['B'], oracleText: 'Destroy target creature.' }),
  lab('Lab Wrath', 'Sorcery', { manaCost: '{2}{W}{W}', manaValue: 4, colors: ['W'], oracleText: 'Destroy all creatures.' }),
];

/** Local helpers. `s.die` is the number the next dice show, however the engine asks for them. */
const S = (id, seats, turn = 8, extra = []) => {
  const s = S0(id, seats, turn, [...LABS, ...extra]);
  const plain = s.reply.bind(s); s.reply = (say) => (say === undefined && s.question?.kind === 'roll' && s.die ? plain({ raw: s.die }) : plain(say));
  // An answer given again for the same words replaces the one that found no question; `Q` queues.
  const will = s.will.bind(s); s.queue = will; s.will = (when, say, seat, always) => { s.rules = s.rules.filter((r) => r.used || r.always || String(r.when) !== String(when) || r.seat !== seat); return will(when, say, seat, always); };
  // The defenders' hands come down before blocks are declared, so the declaration isn't cut in two.
  const block = s.block.bind(s); s.block = (pairs) => { for (const p of s.t.players) if (p.seat !== s.t.activeSeat) s.act({ kind: 'hold', seat: p.seat, on: false }, 'lowers the hand'); const r = block(pairs); if (s.t.activeSeat !== 0) hold(s, 0); return r; };
  // A payment may name one particular land by its id.
  const src = s.sources.bind(s); s.sources = (names, seat) => (names.length && names.every((x) => s.t.cards[x]) ? names.map((iid) => ({ iid, index: mana(s, iid) })) : src(names, seat));
  return s;
};
/** Objects by id or name; a spell on the stack is offered under its own id, so the card's name finds it there. */
const obj = (s, ...ids) => (q) => { if (!q.among) { s.note(`(answering a ${q.kind} question with the plain yes / first option)`); return q.kind === 'may' ? true : 0; } const used = new Set(); return ids.map((w) => { const free_ = q.among.filter((i) => !used.has(i)); const g = free_.find((i) => i === w || s.label(i) === w) ?? free_.find((i) => !s.t.cards[i] && s.label(i) === s.label(w)); used.add(g); if (!g) s.note(`runner: "${s.label(w)}" was not offered here`); return g; }).filter(Boolean); };
const T = (s, seat, ...ids) => s.will(/target(?!:)/i, obj(s, ...ids), seat);
const Q = (s, seat, ...ids) => s.queue(/target(?!:)/i, obj(s, ...ids), seat);
/** Declare this attack, with every raised hand left up: a declaration the engine asks for in the middle is answered with the same attack. */
const atk = (s, whoAll, def = 1) => {
  const seat = s.t.activeSeat, t0 = s.t.turn, list = whoAll.map((w) => (Array.isArray(w) ? w : [w, def])), label = `attacks with ${list.map(([i, d]) => `${s.name(i)} → ${who(s, d)}`).join(', ')}`;
  const rules = [{ when: /attack (\w+ )?with which/i, seat, always: true, say: (q) => list.filter(([i, d]) => q.among.includes(i) && (!/attack \w+ with which/.test(q.text) || q.text.includes(`attack ${who(s, d)} `))).map(([i]) => i) }, { when: /attacks whom/i, seat, always: true, say: (q) => Math.max(0, q.options.findIndex((o) => list.some(([i, d]) => q.text.includes(s.name(i)) && o === who(s, d)))) }];
  s.rules.unshift(...rules); const done = () => s.t.step === 'declare_attackers' && list.every(([i]) => s.snap?.overlay.combat?.attackers?.some((y) => y.iid === i));
  for (let i = 0; i < 20 && !done() && !s.crashed && !s.snap?.stuck && s.t.turn === t0; i++) { const pr = s.snap?.stack.priority; if (s.snap?.pending) { if (!s.reply()) break; } else if (pr != null && (pr !== seat || s.snap.stack.items.length)) s.act({ kind: 'pass', seat: pr }, 'pass'); else if (!s.act({ kind: 'advance', seat, until: 'declare_attackers', attackers: list.map(([iid, defender]) => ({ iid, defender })) }, label)) break; }
  s.replies(); s.rules = s.rules.filter((r) => !rules.includes(r)); s.note(`attack on record: ${JSON.stringify(s.snap?.overlay.combat?.attackers?.map((x) => ({ who: s.name(x.iid), at: who(s, x.defender) })))}`); return done();
};
const die = (s, v, sides = 20) => { s.die = v; s.rng = () => (v - 0.5) / sides; s.note(`runner: dice show ${v} from here on`); };
/** Something beside the table, set up by hand (what a permanent exiled, a permission). */
const ov = (s, e, words = e.type) => { s.t = { ...s.t, rules: { ...s.t.rules, overlay: applyOverlay(s.t.rules.overlay, e) } }; s.note(`setup beside the table: ${words}`); };
/** `who` keeps or gets priority. */
const mine = (s, seat = 0) => { if (s.snap?.stack.priority !== seat) to(s, seat); };
const hand = (s, seat = 0) => zone(s, 'hand', seat);
const count = (s, name, seat = 0) => { const l = perms(s, name, seat); s.note(`${who(s, seat)} controls ${l.length} ${name}: ${l.filter((i) => s.t.cards[i].tapped).length} tapped, ${l.filter((i) => s.snap?.overlay.combat?.attackers?.some((a) => a.iid === i)).length} attacking`); return l; };
/** The attack goes on to the next stop: no more blocks than given, one move of the turn. */
const step = (s, title, blocks) => { if (s.t.step === 'declare_attackers' && blocks !== undefined) s.block(blocks); else adv(s, 'main2'); s.show(title); lives(s); stack(s); prio(s); };
/** Resolve everything on the stack one by one, looking at the board after each. */
const RR = (s, title, look = () => {}) => { for (let i = 0; i < 25 && !s.crashed && !s.snap?.stuck && (s.snap?.stack.items.length || s.snap?.pending); i++) { R(s, `${title} ${i + 1}`); look(); } };
/** Order questions: the first pattern is resolved first (the engine's own words of the question are in the transcript). */
const firstResolves = (s, seat, ...res) => s.will(/order your/i, (q) => { const rank = (l) => { const k = res.findIndex((r) => r.test(l)); return k < 0 ? res.length : k; }; return [...q.items].sort((a, b) => rank(b.label) - rank(a.label)).map((i) => i.id); }, seat);
const free = (s, re = /cast|without paying|play/i, seat = 0) => s.will(re, (q) => (q.kind === 'may' ? true : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => !/^(no|don't|not)/i.test(o))) : q.among ? q.among.slice(0, 1) : true), seat);
const no = (s, re, seat) => s.will(re, (q) => (q.kind === 'may' || q.kind === 'pay' ? false : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /^(no|don't|not|leave|keep)/i.test(o))) : q.kind === 'number' ? 0 : []), seat);
const yes = (s, re, seat) => s.will(re, true, seat);

/** Combat damage divided by hand: what each one named gets, 0 for the rest. */
const split = (s, seat, parts) => s.will(/divide/i, (q) => q.parts.map((p) => { const k = Object.keys(parts).find((w) => p.label.startsWith(w)); return k ? parts[k] : 0; }), seat);
/** The first main phase of turn k, with You holding a hand up on somebody else's turn. */
const day = (s, k) => { turnTo(s, k); hold(s, 0); if (s.t.step !== 'main1') adv(s, 'main1'); prio(s); };
const tokens = (s, seat = 0) => { const l = s.t.players[seat].zones.battlefield.filter((i) => s.t.cards[i].isToken); const by = {}; for (const i of l) (by[`${s.chars(i).name} ${s.chars(i).power ?? ''}/${s.chars(i).toughness ?? ''}`] ??= []).push(i); s.note(`${who(s, seat)}'s tokens: ${Object.entries(by).map(([k, v]) => `${v.length} × ${k}`).join(', ') || 'none'}`); return l; };
const tap = (s, ...iids) => s.setup({ type: 'tap', seat: s.t.cards[iids[0]].controller, iids, tapped: true });
/** From declared blocks to the damage. */
const hit = (s, title = 'combat damage') => {
  const key = () => JSON.stringify([s.t.step, s.snap?.overlay.damage, s.t.players.map((p) => p.life), s.snap?.stack.items.length]), k0 = key();
  for (let i = 0; i < 10 && key() === k0 && !s.crashed && !s.snap?.stuck; i++) { const pr = s.snap?.stack.priority; if (s.snap?.pending) s.replies(); else if (pr != null && pr !== s.t.activeSeat) { s.act({ kind: 'pass', seat: pr }, 'pass'); s.replies(); } else adv(s, 'main2'); }
  s.show(title); lives(s); stack(s); prio(s);
};

const zoneLine = (s, iid) => s.note(`${s.name(iid)}: in ${s.zoneOf(iid) ?? 'no zone'}`);
/** Only the first k cards of the library are left (the stage puts Forests under every library). */
const trimLib = (s, seat, k) => { const out = s.t.players[seat].zones.library.slice(k); s.t = { ...s.t, cards: Object.fromEntries(Object.entries(s.t.cards).filter(([i]) => !out.includes(i))), players: s.t.players.map((p) => (p.seat === seat ? { ...p, zones: { ...p.zones, library: p.zones.library.slice(0, k) } } : p)) }; s.note(`setup: ${who(s, seat)}'s library is only ${s.t.players[seat].zones.library.map((i) => s.name(i)).join(', ')}`); };
const gy = (s, seat = 0) => zone(s, 'graveyard', seat);
/** A declaration of attackers that may not be allowed: what the engine says to it is printed, then the table is put back. */
const tryAtk = (s, why, list) => {
  s.note(`try: ${why}`); const before = s.t, seat = s.t.activeSeat, k = s.errors.length; for (const p of s.t.players) if (p.seat !== seat) s.act({ kind: 'hold', seat: p.seat, on: false }, 'lowers the hand');
  s.act({ kind: 'advance', seat, until: 'declare_attackers', attackers: list.map(([iid, defender]) => ({ iid, defender })) }, list.length ? `attacks with ${list.map(([i, d]) => `${s.name(i)} → ${who(s, d)}`).join(', ')}` : 'declares no attackers');
  s.note(`after it: ${s.errors.length > k ? 'refused' : s.snap?.pending ? `the engine asks ${who(s, s.snap.pending.seat)}: ${s.question?.text}` : 'accepted'}; step ${s.t.step}; attack on record: ${JSON.stringify(s.snap?.overlay.combat?.attackers?.map((x) => ({ who: s.name(x.iid), at: who(s, x.defender) })))}`);
  if (s.snap?.pending && s.question?.kind === 'choose_objects') { const said = s.snap.pending.text; s.reply({ raw: list.map(([i]) => i) }); s.note(`the same declaration given as the answer: step ${s.t.step}; ${s.snap?.pending ? `asked ${s.question?.text}` : `attack on record: ${JSON.stringify(s.snap?.overlay.combat?.attackers?.map((x) => ({ who: s.name(x.iid), at: who(s, x.defender) })))}`}`); void said; }
  s.t = before; s.asked = ''; s.note('runner: the table is put back as it was before this try');
};
/** A commander put onto the battlefield (or left in the command zone) for any seat, with so many casts from the command zone on record. */
const cmd = (s, name, seat = 0, casts = 1, stay = false) => { const iid = s.findAny(name, seat, 'command'); if (!stay) s.setup({ type: 'move', seat, iids: [iid], to: 'battlefield' }); const have = Object.values(s.t.players[seat].commanderCasts ?? {}).reduce((a, b) => a + Number(b), 0); if (casts !== have) s.setup({ type: 'commander_casts', seat, defId: s.t.cards[iid].defId, delta: casts - have }); s.note(`${name}: commander ${!!s.t.cards[iid].commander}, in ${s.zoneOf(iid)}, casts from the command zone on record ${JSON.stringify(s.t.players[seat].commanderCasts ?? {})}`); return iid; };
/** On to the next beginning of combat of this turn (an additional combat), whatever triggers come first are resolved. */
const nextCombat = (s) => { const t0 = s.t.turn; for (let i = 0; i < 12 && s.t.turn === t0 && s.t.step !== 'beginning_of_combat' && s.t.step !== 'main2' && !s.crashed; i++) { s.settle(); if (s.t.step === 'beginning_of_combat') break; adv(s, 'beginning_of_combat'); } prio(s); };
/** Offered-target question printed, then answered. */
const TT = (s, seat, ...ids) => s.will(/target(?!:)/i, (q) => { s.note(`runner: targets offered: ${q.among?.map((i) => s.label(i)).join(', ')}`); return obj(s, ...ids)(q); }, seat);
/** Yes to casting what is offered, whatever the form of the question. */
const castIt = (s, seat = 0, always = true) => s.will(/cast/i, (q) => { s.note(`runner: ${q.kind}: ${q.text}`); return q.kind === 'may' ? true : q.among ? q.among.slice(0, 1) : 0; }, seat, always);
play({

  'R7a-003'() {
    const s = S('R7a-003', [{ battlefield: n(11, 'Mountain'), exile: ['Greater Gargadon'], graveyard: ['Lab Rite'], hand: ['Ulamog, the Infinite Gyre'], library: n(4, 'Forest') }, { battlefield: ['Island', 'Island', 'Lab Dragon'], hand: ['Counterspell'] }]); noBlock(s);
    const gg = s.findAny('Greater Gargadon', 0), ul = s.findAny('Ulamog, the Infinite Gyre', 0), dr = bf(s, 'Lab Dragon', 1); s.setup({ type: 'counter', seat: 0, iid: gg, kind: 'time', delta: 2 }); s.setup({ type: 'tap', seat: 1, iids: [dr], tapped: true }); zone(s, 'exile');
    cl(s, ul); T(s, 0, dr); s.put(ul, 0, {}, { pay: n(11, 'Mountain') }); s.show('Ulamog cast'); lands(s); stack(s);
    to(s, 1); T(s, 1, ul); s.put('Counterspell', 1, {}, { pay: ['Island', 'Island'] }); s.show('Counterspell cast'); R(s, 'Counterspell resolved'); lower(s, 1); stack(s); zone(s, 'graveyard'); prio(s); mine(s);
    const ms = perms(s, 'Mountain').filter((i) => s.t.cards[i].tapped);
    for (const k of [0, 1]) { s.will(/sacrifice/i, [ms[k]], 0); s.use(gg, act(s, gg), 0, { zone: 'exile', pay: [], hold: true }); s.replies(); s.show(`Gargadon ability ${k + 1} activated`); }
    R(s, 'first removal resolved'); zone(s, 'exile'); R(s, 'second removal resolved'); zone(s, 'exile'); stack(s);
    free(s); R(s, "Gargadon's trigger resolved"); lands(s); stack(s); R(s, 'Gargadon resolved'); chars(s, gg);
    R(s, 'next resolved'); zone(s, 'graveyard'); lib(s); s.note(`library: ${s.t.players[0].zones.library.map((i) => s.name(i)).filter((x) => x !== 'Forest').join(', ')} besides Forests`); R(s, 'next resolved'); zones(s, 'graveyard'); lands(s); s.settle();
    atk(s, [gg]); s.show('attack'); damage(s); lands(s);
  },
  'R7a-007'() {
    const s = S('R7a-007', [{ battlefield: ['Ancient Gold Dragon', 'Interface Ace', ...n(4, 'Mountain'), ...n(3, 'Plains')], hand: ['Blast-Furnace Hellkite'] }, {}]); noBlock(s);
    const ag = bf(s, 'Ancient Gold Dragon'), hk = s.findAny('Blast-Furnace Hellkite', 0), ace = bf(s, 'Interface Ace'); atk(s, [ag]); s.show('attack'); prio(s); cl(s, hk);
    tried(s, 'cast the Hellkite now without sacrificing anything', () => { s.will(/offering/i, () => [], 0); s.put(hk, 0, {}, { pay: [...n(4, 'Mountain'), ...n(3, 'Plains')] }); }); drop(s, /offering/);
    s.will(/offering/i, [ace], 0); s.put(hk, 0, {}, { pay: [...n(4, 'Mountain'), ...n(3, 'Plains')] }); s.show('Hellkite cast'); lands(s); zone(s, 'graveyard'); stack(s); R(s, 'Hellkite resolved'); chars(s, ag, hk);
    die(s, 12); step(s, 'no blocks', []); if (s.t.step === 'declare_blockers') step(s, 'first combat damage'); R(s, 'first trigger resolved'); const f = s.t.players[0].zones.battlefield.filter((i) => s.t.cards[i].isToken); s.note(`tokens: ${f.length}`); chars(s, f[0]); s.note(`attackers on record: ${s.snap.overlay.combat?.attackers.map((a) => s.name(a.iid)).join(', ')}`);
    die(s, 3); step(s, 'second combat damage'); R(s, 'second trigger resolved'); s.note(`tokens: ${s.t.players[0].zones.battlefield.filter((i) => s.t.cards[i].isToken).length}`); lives(s); prio(s);
  },
  'R7a-011'() {
    const s = S('R7a-011', [{ battlefield: ['Terror of the Peaks', ...n(2, 'Mountain'), ...n(2, 'Forest')], hand: ['Dragonborn Champion'] }, { battlefield: ['Plains'], hand: ['Path to Exile'] }]);
    const te = bf(s, 'Terror of the Peaks'), ch = s.findAny('Dragonborn Champion', 0); cl(s, ch); s.put(ch, 0, {}, { pay: [...n(2, 'Mountain'), ...n(2, 'Forest')] }); T(s, 0, 'p1'); R(s, 'Champion resolved'); chars(s, ch); stack(s);
    to(s, 1); drop(s, /target/); T(s, 1, te); s.will(/life/i, true, 1); cl(s, 'Path to Exile', 1); s.put('Path to Exile', 1, {}, { pay: ['Plains'] }); s.show('Path cast'); lives(s); lower(s, 1); no(s, /search|basic/i, 0); R(s, 'Path resolved'); chars(s, te); lives(s); zones(s, 'exile'); hand(s);
    R(s, "Terror's trigger resolved"); lives(s); stack(s); s.settle(); s.show('stack empty'); lives(s); hand(s);
  },
  'R7a-015'() {
    const s = S('R7a-015', [{ battlefield: n(10, 'Forest'), hand: ['Realmwalker'], library: ['Beast Whisperer', 'Llanowar Elves', 'Forest', 'Hooded Hydra'] }, {}]);
    const [bw, le, , hy] = s.t.players[0].zones.library; s.put('Realmwalker', 0, {}, { pay: n(3, 'Forest') }); s.show('Realmwalker cast'); s.will(/creature type/i, (q) => (q.options ? Math.max(0, q.options.indexOf('Elf')) : 'Elf'), 0); R(s, 'Realmwalker resolved'); stack(s); const rw = bf(s, 'Realmwalker'); s.note(`chosen: ${JSON.stringify(s.t.cards[rw].chosen)}`); topSeen(s);
    offered(s, bw); cl(s, bw); s.put(bw, 0, {}, { from: 'library', pay: n(4, 'Forest') }); s.show('Beast Whisperer cast'); lands(s); hand(s); R(s, 'Beast Whisperer resolved'); hand(s); topSeen(s);
    cl(s, le); s.put(le, 0, {}, { from: 'library', pay: ['Forest'] }); s.show('Llanowar Elves cast'); stack(s); R(s, 'top resolved'); hand(s); stack(s); R(s, 'next resolved'); lib(s, 0, 3); topSeen(s); lands(s); offered(s, hy);
    tried(s, 'cast Hooded Hydra from the library with X = 0', () => s.put(hy, 0, { x: 0 }, { from: 'library', pay: n(2, 'Forest') })); s.show('end'); hand(s);
  },
  'R7a-019'() {
    const s = S('R7a-019', [{ battlefield: ['Temur Battlecrier', 'Lab Dragon', 'Forest', 'Island', 'Mountain'], hand: ['Natural Reclamation'], library: ['Forest', "Zendikar's Roil", 'Beast Whisperer'] }, {}, { battlefield: ['Lab Shrine'] }]);
    const sh = bf(s, 'Lab Shrine', 2), size = s.t.players[0].zones.library.length; cl(s, 'Natural Reclamation'); T(s, 0, sh); s.put('Natural Reclamation', 0, {}, { pay: ['Forest', 'Island', 'Mountain'] }); s.show('Reclamation cast'); lands(s); stack(s);
    free(s); R(s, 'cascade resolved'); stack(s); zone(s, 'exile'); lib(s); s.note(`library was ${size}`); R(s, 'next resolved'); chars(s, bf(s, 'Beast Whisperer')); hand(s); stack(s); R(s, 'next resolved'); s.settle(); s.show('stack empty'); hand(s); zones(s, 'graveyard'); lib(s);
  },
  'R7a-023'() {
    const s = S('R7a-023', [{ battlefield: [...n(2, 'Forest'), ...n(2, 'Mountain')], hand: ['Spelunking', "Nature's Lore", 'Greater Gargadon', 'Mountain'], library: ['Secret Tunnel', 'Lab Bear', 'Sheltered Thicket'] }, {}]);
    const hm = s.t.players[0].zones.hand.find((i) => s.name(i) === 'Mountain'), gg = s.findAny('Greater Gargadon', 0); s.put('Spelunking', 0, {}, { pay: ['Forest', 'Mountain', 'Mountain'] }); R(s, 'Spelunking resolved'); stack(s); s.will(/land/i, (q) => (q.kind === 'may' ? true : obj(s, 'Secret Tunnel')(q)), 0, true); R(s, 'trigger resolved'); drop(s, /land/); const st = bf(s, 'Secret Tunnel'); chars(s, st); lives(s); hand(s); s.settle();
    s.will(/search|forest/i, ['Sheltered Thicket'], 0); s.put("Nature's Lore", 0, {}, { pay: ['Forest', 'Secret Tunnel'] }); s.show('Lore cast'); lands(s); R(s, 'Lore resolved'); const th = bf(s, 'Sheltered Thicket'); chars(s, th);
    s.use(th, mana(s, th), 0, { color: 'R', pay: 'self' }); floating(s); s.use(gg, kw(s, gg, 'suspend'), 0, { zone: 'hand', pay: [] }); s.show('Gargadon suspended'); stack(s); zone(s, 'exile'); floating(s); lands(s);
    const ms = perms(s, 'Mountain').filter((i) => s.t.cards[i].tapped); for (const k of [0, 1]) { s.will(/sacrifice/i, [ms[k]], 0); s.use(gg, act(s, gg), 0, { zone: 'exile', pay: [] }); s.show(`ability ${k + 1} activated`); } R(s, 'one resolved'); R(s, 'both resolved'); zone(s, 'exile');
    playLand(s, hm, 'plays Mountain from the hand'); s.show('Mountain played'); chars(s, hm); lives(s);
  },
  'R7a-027'() {
    const s = S('R7a-027', [{ battlefield: ['Forest', 'Plains', ...n(3, 'Island'), 'Command Tower', 'Savannah', 'Breeding Pool'], hand: ['Commander Spock', 'Lab Bear', 'Lab Elf'], graveyard: ['Lab Rite'], library: ['Echo of Eons', ...n(47, 'Forest')] }, { hand: n(4, 'Lab Bear'), graveyard: n(3, 'Lab Elf'), library: n(38, 'Forest') }]);
    const sizes = () => s.t.players.forEach((p) => s.note(`${p.name}: hand ${p.zones.hand.length}, library ${p.zones.library.length}, graveyard ${p.zones.graveyard.length}, exile ${p.zones.exile.map((i) => s.name(i)).join(', ') || 'none'}`)); sizes();
    const ec = s.t.players[0].zones.library[0]; s.put('Commander Spock', 0, {}, { pay: ['Forest', 'Plains', 'Island', 'Command Tower:W', 'Savannah'] }); s.show('Spock cast'); lands(s); R(s, 'Spock resolved'); stack(s);
    free(s); R(s, "Spock's trigger resolved"); stack(s); sizes(); R(s, 'next resolved'); sizes(); s.settle(); zone(s, 'graveyard'); lands(s); prio(s);
    cl(s, ec, 0, { alt: 'flashback' }); s.put(ec, 0, { alt: 'flashback' }, { from: 'graveyard', pay: ['Island', 'Island', 'Breeding Pool'] }); s.show('Echo flashed back'); lands(s); R(s, 'Echo resolved'); sizes();
  },
  'R7a-031'() {
    const s = S('R7a-031', [{ battlefield: ['Silverback Elder', 'Evercoat Ursine'], exile: ['Roxanne, Starfall Savant', 'Forest'] }, { battlefield: ['Lab Bear', 'Sol Ring'] }]);
    const ur = bf(s, 'Evercoat Ursine'), ro = s.findAny('Roxanne, Starfall Savant', 0), fo = s.findAny('Forest', 0, 'exile'), be = bf(s, 'Lab Bear', 1), sr = bf(s, 'Sol Ring', 1); for (const i of [ro, fo]) s.setup({ type: 'flip', seat: 0, iid: i, faceDown: true }); ov(s, { type: 'hidden', source: ur, iid: ro }, 'Roxanne was hidden with the Ursine'); ov(s, { type: 'exiled_with', source: ur, iids: [ro, fo] }, 'Roxanne and Forest were exiled with the Ursine'); zone(s, 'exile');
    atk(s, [ur]); s.will(/assign|damage/i, (q) => (q.kind === 'divide' ? q.parts.map((p) => (/Bear/.test(p.label) ? 2 : 4)) : 0), 0); s.block([[be, ur]]); s.show('blocked'); if (s.t.step === 'declare_blockers') step(s, 'combat damage'); drop(s, /assign/); lives(s); stack(s);
    s.will(/Evercoat|play|cast/i, (q) => (q.kind === 'may' ? true : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /Roxanne|cast|play/i.test(o))) : [ro]), 0); s.will(/play|cast/i, (q) => (q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : [ro]), 0);
    s.will(/mode|choose one|choose 1/i, /destroy/i, 0); T(s, 0, sr); hold(s, 0); R(s, "Ursine's trigger resolved"); zone(s, 'exile'); prio(s); stack(s); R(s, 'next resolved'); zones(s, 'graveyard'); R(s, 'next resolved'); chars(s, ro); drop(s, /target/); T(s, 0, 'p1');
    R(s, 'next resolved'); s.show('after'); const mt = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken); chars(s, mt); stack(s); RR(s, 'next resolved'); lives(s); chars(s, mt); zone(s, 'exile'); if (mt) tried(s, 'tap the Meteorite for mana', () => s.use(mt, mana(s, mt), 0, { color: 'R', pay: 'self' }));
  },
  'R7a-035'() {
    const s = S('R7a-035', [{ battlefield: ['Havi, the All-Father', 'Ojer Axonil, Deepest Might'], graveyard: ['Sol Ring', 'Lab Relic', 'Tomik, Izzet Sparkmage'], library: n(3, 'Forest') }, { battlefield: ['Lab Bear', 'Plains', 'Plains', 'Island', 'Island'], hand: ['Supreme Verdict'], library: n(3, 'Forest') }]);
    const ha = bf(s, 'Havi, the All-Father'), oj = bf(s, 'Ojer Axonil, Deepest Might'), tk = s.findAny('Tomik, Izzet Sparkmage', 0); chars(s, ha, oj); turnTo(s, 9); hold(s, 0); if (s.t.step !== 'main1') adv(s, 'main1');
    s.will(/target(?!:)/i, (q) => obj(s, /less than 6/.test(q.text) ? oj : tk)(q), 0, true); firstResolves(s, 0, /Havi.*less than 6/, /Havi.*less than 4/, /Ojer/);
    s.put('Supreme Verdict', 1, {}, { pay: ['Plains', 'Plains', 'Island', 'Island'] }); s.show('Verdict cast'); R(s, 'Verdict resolved'); stack(s); zones(s, 'graveyard'); RR(s, 'trigger resolved', () => { zone(s, 'graveyard'); chars(s, oj); }); for (const i of s.t.players[0].zones.battlefield) chars(s, i); s.note(`Ojer Axonil card: ${s.zoneOf(oj)}, face index ${s.t.cards[oj].faceIndex}`);
  },
  'R7a-039'() {
    const s = S('R7a-039', [{ battlefield: ['Key to the City', "Saryth, the Viper's Fang", 'Lab Ox', 'Lab Bear', 'Lab Elf', ...n(4, 'Forest')], hand: ['Forest'], library: ['Lab Relic', 'Lab Shrine'] }, { battlefield: ['Lab Dragon', ...n(2, 'Swamp')], hand: ['Infernal Grasp'], library: ['Forest'] }]);
    const key = bf(s, 'Key to the City'), sa = bf(s, "Saryth, the Viper's Fang"), ox = bf(s, 'Lab Ox'), be = bf(s, 'Lab Bear'), el = bf(s, 'Lab Elf'), dr = bf(s, 'Lab Dragon', 1), gr = s.findAny('Infernal Grasp', 1);
    s.setup({ type: 'tap', seat: 0, iids: [key], tapped: true }); turnTo(s, 9); s.show("Opp's turn before"); walk(s, 10, 'upkeep'); s.show('your upkeep'); stack(s); hand(s); s.will(/pay|\{2\}/i, true, 0); R(s, "Key's trigger resolved"); hand(s); lands(s);
    turnTo(s, 10); hold(s, 0); if (s.t.step !== 'main1') adv(s, 'main1'); hand(s); chars(s, sa, ox, be, el); s.will(/discard/i, ['Forest'], 0); T(s, 0, ox); s.use(key, act(s, key), 0, { pay: [] }); s.show('Key activated'); zone(s, 'graveyard'); stack(s); R(s, 'Key resolved'); chars(s, ox);
    atk(s, [ox, be]); s.show('attack'); chars(s, sa, ox, be, el); drop(s, /^block/i);
    tried(s, 'Lab Dragon blocks Lab Ox', () => s.block([[dr, ox]])); s.block([[dr, be]]); s.show('Dragon blocks the Bear'); prio(s); to(s, 1);
    tried(s, 'Infernal Grasp on Lab Elf', () => { s.will(/target(?!:)/i, (q) => { s.note(`targets offered: ${q.among?.map((i) => s.name(i)).join(', ')}`); return obj(s, el)(q); }, 1); s.put(gr, 1, {}, { pay: ['Swamp', 'Swamp'] }); }); lower(s, 1); step(s, 'combat damage'); zones(s, 'graveyard'); chars(s, dr, be); lives(s);
  },
  'R7a-043'() {
    const s = S('R7a-043', [{ battlefield: ['Goro-Goro and Satoru', "Urabrask's Forge", 'Island', 'Swamp', ...n(2, 'Mountain')], hand: ['Baleful Strix'], library: ['Lab Relic'] }, {}]); noBlock(s);
    const gs = bf(s, 'Goro-Goro and Satoru'), fg = bf(s, "Urabrask's Forge"); ctr(s, fg, 'oil', 1); s.put('Baleful Strix', 0, {}, { pay: ['Island', 'Swamp'] }); R(s, 'Strix resolved'); stack(s); R(s, 'Strix trigger resolved'); hand(s); const bs = bf(s, 'Baleful Strix');
    walk(s, 8, 'beginning_of_combat'); hold(s, 0); s.show('beginning of combat'); stack(s); R(s, 'Forge trigger resolved'); const ho = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken); chars(s, fg, ho, bs); prio(s);
    s.use(gs, act(s, gs), 0, { pay: n(2, 'Mountain') }); R(s, 'haste ability resolved'); chars(s, bs, ho, gs); atk(s, [bs, ho]); s.show('attack'); damage(s); stack(s); R(s, 'trigger resolved'); s.settle(); const sp = s.t.players[0].zones.battlefield.filter((i) => s.t.cards[i].isToken); chars(s, ...sp); stack(s);
    walk(s, 8, 'end'); s.show('end step'); stack(s); s.settle(); s.show('end step, stack empty'); zone(s, 'graveyard');
  },
  'R7a-047'() {
    const s = S('R7a-047', [{ battlefield: ["Zendikar's Roil", 'Aesi, Tyrant of Gyre Strait'], hand: ['Forest'], library: ['Terramorphic Expanse', ...n(6, 'Island')] }, {}]);
    const fo = s.findAny('Forest', 0, 'hand'), te = s.t.players[0].zones.library[0]; const go = (t) => { stack(s); for (let k = 0; k < 2; k++) { yes(s, /draw/i, 0); R(s, `${t}: trigger ${k + 1} resolved`); hand(s); } drop(s, /draw/); };
    const oq = () => firstResolves(s, 0, /Aesi/);
    oq(); playLand(s, fo, 'plays Forest'); go('Forest'); oq(); playLand(s, te, 'plays Terramorphic Expanse'); go('Expanse'); oq(); s.will(/search|basic/i, ['Island'], 0); s.use(te, act(s, te), 0, { pay: [] }); s.show('Expanse activated'); R(s, 'Expanse resolved'); chars(s, bf(s, 'Island')); go('Island');
    const is = s.findAny('Island', 0, 'hand'); tried(s, 'play an Island as a third land', () => playLand(s, is, 'plays Island')); for (const i of s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].isToken)) chars(s, i); hand(s); zone(s, 'graveyard'); s.show('end');
  },
  'R7a-051'() {
    const s = S('R7a-051', [{ battlefield: ['It That Betrays', 'Terror of the Peaks', 'Mountain', 'Plains'], hand: ['Boros Charm'] }, { battlefield: ['Lab Dragon', 'Lab Ox', 'Swamp', 'Swamp'] }]); noBlock(s);
    const it = bf(s, 'It That Betrays'), ox = bf(s, 'Lab Ox', 1); token(s, 'Treasure', 1, 1); const tr = bf(s, 'Treasure', 1); s.setup({ type: 'tap', seat: 1, iids: [bf(s, 'Lab Dragon', 1), ...perms(s, 'Swamp', 1)], tapped: true });
    s.will(/sacrifice|annihilator/i, [tr, ox], 1); T(s, 0, 'p1'); atk(s, [it]); s.show('attack'); stack(s); R(s, 'annihilator resolved'); zones(s, 'graveyard'); stack(s); R(s, "It That Betrays' trigger resolved"); chars(s, ox); stack(s); s.note(`attackers: ${s.snap.overlay.combat?.attackers.map((a) => s.name(a.iid)).join(', ')}`); R(s, "Terror's trigger resolved"); lives(s); prio(s);
    drop(s, /target/); T(s, 0, it); s.put('Boros Charm', 0, {}, { pay: ['Mountain', 'Plains'], modes: [2] }); s.show('Charm cast'); R(s, 'Charm resolved'); chars(s, it); damage(s, [], 2); lives(s); stack(s); s.settle(); s.show('end');
  },
  'R7a-055'() {
    const s = S('R7a-055', [{ battlefield: ['Laughing Jasper Flint', ...n(6, 'Swamp')], library: ['Lab Relic', 'Lab Relic', 'Lab Relic'] }, { library: ['Forest', 'Ancient Copper Dragon', 'Lab Bear', 'Island', 'Sol Ring'] }]); noBlock(s);
    const dr = s.findAny('Ancient Copper Dragon', 1), is = s.findAny('Island', 1, 'library'), sr = s.findAny('Sol Ring', 1), jf = bf(s, 'Laughing Jasper Flint'); turnTo(s, 9); lib(s, 1, 4); s.will(/target(?!:)/i, obj(s, 'p1'), 0, true);
    walk(s, 10, 'upkeep'); s.show('upkeep, turn 10'); stack(s); R(s, "Jasper's trigger resolved"); zone(s, 'exile', 1); lib(s, 1, 4); turnTo(s, 10); hold(s, 0); if (s.t.step !== 'main1') adv(s, 'main1'); offered(s, dr); cl(s, dr);
    s.put(dr, 0, {}, { from: 'exile', pay: n(6, 'Swamp') }); s.show('Dragon cast'); lands(s); R(s, 'Dragon resolved'); chars(s, dr, jf);
    turnTo(s, 11); hand(s, 1); walk(s, 12, 'upkeep'); s.show('upkeep, turn 12'); R(s, "Jasper's trigger resolved"); zone(s, 'exile', 1); lib(s, 1, 3); turnTo(s, 12); hold(s, 0); die(s, 4);
    atk(s, [dr]); s.show('attack'); damage(s); RR(s, 'trigger resolved'); lives(s); s.note(`Treasures: You ${perms(s, 'Treasure').length}, Opp ${perms(s, 'Treasure', 1).length}`); main2(s);
    offered(s, is); tried(s, 'play the exiled Island', () => playLand(s, is, 'plays the exiled Island')); offered(s, sr); s.put(sr, 0, {}, { from: 'exile', pay: ['Treasure'] }); s.show('Sol Ring cast'); R(s, 'Sol Ring resolved'); chars(s, sr); s.note(`Treasures: You ${perms(s, 'Treasure').length}`);
  },

  'R7a-059'() {
    const s = S('R7a-059', [{ battlefield: ['Professional Face-Breaker', 'Ojer Axonil, Deepest Might', ...n(2, 'Mountain')], library: ['Goblin Bombardment'] }, {}]); noBlock(s);
    const fb = bf(s, 'Professional Face-Breaker'), oj = bf(s, 'Ojer Axonil, Deepest Might'), gb = s.findAny('Goblin Bombardment', 0); atk(s, [fb, oj]); damage(s); RR(s, 'trigger resolved'); tokens(s); main2(s);
    s.use(fb, act(s, fb), 0, { pay: [] }); s.show('Face-Breaker activated'); floating(s); R(s, 'ability resolved'); floating(s); zone(s, 'exile'); offered(s, gb);
    cl(s, gb); s.put(gb, 0, {}, { from: 'exile', pay: n(2, 'Mountain') }); s.show('Bombardment cast'); lands(s); R(s, 'Bombardment resolved');
    T(s, 0, 'p1'); s.will(/sacrifice/i, [fb], 0); s.use(gb, act(s, gb), 0, { pay: [] }); s.show('first activation'); R(s, 'first activation resolved'); lives(s);
    T(s, 0, 'p1'); s.will(/sacrifice/i, [oj], 0); s.use(gb, act(s, gb), 0, { pay: [] }); s.show('second activation'); stack(s); RR(s, 'resolved', () => { lives(s); chars(s, oj); }); lives(s); s.show('end');
  },
  'R7a-063'() {
    const s = S('R7a-063', [{ battlefield: ['Selvala, Heart of the Wilds', 'Lab Ox', ...n(2, 'Forest')], hand: ['Caller of the Claw'], library: ['Lab Relic', 'Lab Shrine'] }, { battlefield: ['Lab Ox', ...n(2, 'Swamp')], hand: ['Infernal Grasp'] }]);
    const se = bf(s, 'Selvala, Heart of the Wilds'), ox = bf(s, 'Lab Ox'), oo = bf(s, 'Lab Ox', 1), ca = s.findAny('Caller of the Claw', 0); atk(s, [ox]); s.block([[oo, ox]]); s.show('blocked'); if (s.t.step === 'declare_blockers') hit(s); zones(s, 'graveyard'); main2(s);
    s.use(se, mana(s, se), 0, { color: 'G', pay: ['Forest'] }); floating(s); stack(s); cl(s, ca); s.put(ca, 0, {}, { pay: ['Forest'] }); s.show('Caller cast'); floating(s); lands(s); firstResolves(s, 0, /Selvala/); R(s, 'Caller resolved'); stack(s);
    to(s, 1); T(s, 1, se); s.put('Infernal Grasp', 1, {}, { pay: n(2, 'Swamp') }); s.show('Grasp cast'); R(s, 'Grasp resolved'); lower(s, 1); stack(s); lives(s); zone(s, 'graveyard');
    yes(s, /draw/i, 0); R(s, 'next resolved'); hand(s); R(s, 'next resolved'); tokens(s); RR(s, 'rest'); hand(s); lives(s); s.show('end');
  },
  'R7a-067'() {
    const s = S('R7a-067', [{ battlefield: ['Aura Shards', 'Pyreheart Wolf', 'Maskwood Nexus', 'Lab Ox', ...n(3, 'Forest')] }, { battlefield: ['Lab Bear', 'Lab Ox', 'Lab Relic', 'Lab Shrine'] }]);
    const w = bf(s, 'Pyreheart Wolf'), ox = bf(s, 'Lab Ox'), nx = bf(s, 'Maskwood Nexus'), be = bf(s, 'Lab Bear', 1), oo = bf(s, 'Lab Ox', 1), re = bf(s, 'Lab Relic', 1), sh = bf(s, 'Lab Shrine', 1); chars(s, w); atk(s, [w, ox]); stack(s); R(s, "Wolf's trigger resolved"); chars(s, w, ox);
    tried(s, 'Lab Bear alone blocks Your Lab Ox', () => s.block([[be, ox]])); tried(s, "Opp's Lab Ox alone blocks the Wolf", () => s.block([[oo, w]])); split(s, 0, { 'Lab Bear': 1 }); s.block([[be, w], [oo, w]]); s.show('double block'); T(s, 0, re); yes(s, /destroy|Aura Shards/i, 0); if (s.t.step === 'declare_blockers') hit(s); stack(s); chars(s, be);
    for (let i = 0; i < 4 && s.snap.stack.items.length; i++) { R(s, 'next resolved'); stack(s); chars(s, w); } s.note(`attackers on record: ${s.snap.overlay.combat?.attackers.map((a) => s.name(a.iid) + (a.lost ? ' (gone)' : '')).join(', ')}`); drop(s, /target|destroy/); main2(s);
    s.use(nx, act(s, nx), 0, { pay: n(3, 'Forest') }); T(s, 0, sh); yes(s, /destroy|Aura Shards/i, 0); R(s, 'Nexus resolved'); chars(s, tokens(s)[0]); stack(s); R(s, 'Shards trigger resolved'); zones(s, 'graveyard'); s.settle();
    const c = s.chars(w); s.note(`the Wolf's types: ${JSON.stringify(c.typeLine)}; every creature type: ${JSON.stringify(c.allCreatureTypes ?? c.everyType ?? c.changeling ?? null)}; keywords ${c.keywords.join(', ')}`); s.show('end');
  },
  'R7a-071'() {
    const s = S('R7a-071', [{ battlefield: n(5, 'Forest'), hand: ['Hooded Hydra'] }, { battlefield: n(3, 'Forest'), hand: ['Beast Within'], library: ['Lab Relic'] }]);
    const hy = s.findAny('Hooded Hydra', 0); s.note('runner: the Hydra is cast face down on your turn 8, so the play below starts on turn 9; its Forests are untapped by hand'); s.put(hy, 0, { faceDown: 'morph' }, { pay: n(3, 'Forest') }); R(s, 'Hydra face down'); chars(s, hy); day(s, 9); s.setup({ type: 'tap', seat: 0, iids: perms(s, 'Forest'), tapped: false }); chars(s, hy); seenBy(s, hy, 1);
    s.will(/target(?!:)/i, (q) => { s.note(`runner: targets offered: ${q.among?.map((i) => s.t.cards[i]?.faceDown ? 'face-down card' : s.label(i)).join(', ')}`); return obj(s, hy)(q); }, 1); s.put('Beast Within', 1, {}, { pay: n(3, 'Forest') }); s.show('Beast Within cast'); mine(s);
    const before = s.snap.stack.items.length; acts(s, { kind: 'turn_face_up', seat: 0, iid: hy, pay: { sources: s.sources(n(5, 'Forest'), 0) } }, 'turns the Hydra face up with 5 Forests'); s.show('face up'); s.note(`stack items before ${before}, after ${s.snap.stack.items.length}`); chars(s, hy); lands(s); prio(s); stack(s);
    R(s, 'Beast Within resolved'); stack(s); zones(s, 'graveyard'); tokens(s); RR(s, 'trigger resolved'); tokens(s); tokens(s, 1); s.show('end');
  },
  'R7a-075'() {
    const s = S('R7a-075', [{ battlefield: [...n(5, 'Plains'), 'Lab Ox', 'Lab Bear'], hand: ['Timeless Lotus', 'Iroas, God of Victory'], library: ['Lab Relic', 'Lab Relic'] }, { battlefield: ['Lab Dragon', 'Lab Elf'], library: ['Forest'] }]);
    const ox = bf(s, 'Lab Ox'), be = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1), el = bf(s, 'Lab Elf', 1), ir = s.findAny('Iroas, God of Victory', 0); s.put('Timeless Lotus', 0, {}, { pay: n(5, 'Plains') }); R(s, 'Lotus resolved'); const lo = bf(s, 'Timeless Lotus'); chars(s, lo);
    tried(s, 'tap the Lotus for mana this turn', () => s.use(lo, mana(s, lo), 0, { pay: 'self' })); turnTo(s, 9); day(s, 10); chars(s, lo); s.use(lo, mana(s, lo), 0, { pay: 'self' }); floating(s); cl(s, ir); s.put(ir, 0, {}, { pay: [] }); s.show('Iroas cast'); floating(s); lands(s); R(s, 'Iroas resolved'); chars(s, ir); floating(s);
    atk(s, [ox, be]); floating(s); chars(s, ox); tried(s, 'Lab Dragon alone blocks Lab Ox', () => s.block([[dr, ox]])); split(s, 0, { 'Lab Elf': 1, 'Lab Dragon': 2 }); s.block([[dr, ox], [el, ox]]); s.show('double block'); if (s.t.step === 'declare_blockers') hit(s); chars(s, ox, be, dr, el); lives(s); zones(s, 'graveyard');
  },
  'R7a-079'() {
    const s = S('R7a-079', [{ battlefield: ['Leyline of Anticipation', 'Donal, Herald of Wings', ...n(6, 'Plains'), ...n(2, 'Island')], hand: ['Starfield Shepherd', 'Skyhunter Skirmisher'], library: ['Lab Relic', 'Plains', 'Plains', 'Plains', 'Lab Relic'] }, { library: ['Forest'] }]);
    const sh = s.findAny('Starfield Shepherd', 0), sk = s.findAny('Skyhunter Skirmisher', 0); walk(s, 9, 'end'); mine(s); s.show("Opp's end step"); s.will(/search|basic/i, ['Plains'], 0, true);
    cl(s, sh); s.put(sh, 0, {}, { pay: [...n(2, 'Island'), ...n(3, 'Plains')] }); s.show('Shepherd cast'); stack(s); yes(s, /copy/i, 0); R(s, "Donal's trigger resolved"); stack(s); R(s, 'copy resolved'); chars(s, tokens(s)[0]); stack(s); R(s, "copy's trigger resolved"); hand(s); stack(s); R(s, 'original resolved'); chars(s, sh); R(s, "original's trigger resolved"); hand(s); stack(s); prio(s);
    mine(s); cl(s, sk); s.put(sk, 0, {}, { pay: n(3, 'Plains') }); s.show('Skirmisher cast'); stack(s); RR(s, 'resolved'); tokens(s); chars(s, sk); hand(s); prio(s); s.show('end');
  },
  'R7a-083'() {
    const s = S('R7a-083', [{ battlefield: ['Kolodin, Triumph Caster', 'Interface Ace', 'Surgehacker Mech', ...n(2, 'Plains')], hand: ['Reckoner Bankbuster'] }, {}, {}, {}]); for (const k of [1, 2, 3]) noBlock(s, k);
    const me = bf(s, 'Surgehacker Mech'), ace = bf(s, 'Interface Ace'), bb = s.findAny('Reckoner Bankbuster', 0); s.put(bb, 0, {}, { pay: n(2, 'Plains') }); R(s, 'Bankbuster resolved'); chars(s, bb); stack(s); R(s, "Kolodin's trigger resolved"); chars(s, bb); s.settle();
    s.will(/crew|tap/i, [ace], 0); s.use(me, kw(s, me, 'crew'), 0, { pay: [] }); s.show('crew activated'); stack(s); chars(s, ace); R(s, 'next resolved'); chars(s, ace); stack(s); R(s, 'next resolved'); chars(s, me);
    atk(s, [me, bb, ace], 2); s.show('attack'); stack(s); RR(s, 'attack trigger'); chars(s, me, bb, ace); damage(s); s.settle(); chars(s, ace, bb); lives(s);
  },
  'R7a-087'() {
    const s = S('R7a-087', [{ battlefield: ['Tomik, Izzet Sparkmage', 'Ojer Axonil, Deepest Might', 'Goblin Bombardment', 'Lab Elf', 'Lab Elf'] }, {}, { battlefield: ['Lab Bear'] }]);
    const gb = bf(s, 'Goblin Bombardment'), [e1, e2] = perms(s, 'Lab Elf'), be = bf(s, 'Lab Bear', 2); const ask = (q) => { s.note(`runner: ${q.kind}, asked of ${who(s, s.snap.pending.seat)}: ${JSON.stringify(q.items?.map((i) => i.label) ?? q.options ?? q.among?.map((i) => s.label(i)))}`); if (q.kind === 'order_items') return [...q.items].sort((a, b) => (/Tomik/.test(a.label) ? 0 : 1) - (/Tomik/.test(b.label) ? 0 : 1)).map((i) => i.id); if (q.options) return Math.max(0, q.options.findIndex((o) => /Tomik/.test(o))); return q.among.filter((i) => /Tomik/.test(s.label(i))).slice(0, 1); };
    s.will(/616|which .*first|apply|order/i, ask); T(s, 0, 'p1'); s.will(/sacrifice/i, [e1], 0); s.use(gb, act(s, gb), 0, { pay: [] }); s.show('first activation'); RR(s, 'resolved'); lives(s);
    s.note('second activation'); drop(s, /616/); s.will(/616|which .*first|apply|order/i, ask); T(s, 0, be); s.will(/sacrifice/i, [e2], 0); s.use(gb, act(s, gb), 0, { pay: [] }); RR(s, 'resolved'); lives(s); zones(s, 'graveyard');
  },
  'R7a-091'() {
    const s = S('R7a-091', [{ battlefield: ['Morophon, the Boundless', 'Savage Ventmaw', 'Island', 'Swamp', 'Plains'], hand: ['Twinflame Tyrant', 'Ancient Copper Dragon'] }, {}, {}, {}]); for (const k of [1, 2, 3]) noBlock(s, k);
    const mo = bf(s, 'Morophon, the Boundless'), ve = bf(s, 'Savage Ventmaw'), tt = s.findAny('Twinflame Tyrant', 0), cd = s.findAny('Ancient Copper Dragon', 0); s.setup({ type: 'choose', seat: 0, iid: mo, key: 'creature_type', value: 'Dragon' }); chars(s, mo, ve);
    cl(s, tt); s.put(tt, 0, {}, { pay: ['Island', 'Swamp', 'Plains'] }); s.show('Tyrant cast'); lands(s); R(s, 'Tyrant resolved'); chars(s, tt, mo, ve);
    atk(s, [[ve, 2], [mo, 1]]); s.show('attack'); stack(s); R(s, "Ventmaw's trigger resolved"); floating(s); damage(s); s.settle(); lives(s); main2(s); floating(s);
    cl(s, cd); s.put(cd, 0, {}, { pay: [] }); s.show('Copper Dragon cast'); floating(s); R(s, 'Copper Dragon resolved'); chars(s, cd); floating(s);
  },
  'R7a-095'() {
    const s = S('R7a-095', [{ command: ['Captain Howler, Sea Scourge'], battlefield: ['Lab Bear', 'Key to the City', 'Island', 'Mountain'], hand: ['Izzet Charm', 'Lab Relic'], library: ['Island', 'Island', 'Lab Shrine', 'Lab Rite', 'Lab Blade'] }, { battlefield: n(3, 'Plains'), hand: ['Swords to Plowshares'] }]); noBlock(s);
    const ho = commander(s, 'Captain Howler, Sea Scourge'), be = bf(s, 'Lab Bear'), key = bf(s, 'Key to the City'); T(s, 0, be); s.will(/discard/i, ['Island', 'Island'], 0); s.put('Izzet Charm', 0, {}, { pay: ['Island', 'Mountain'], modes: [2] }); s.show('Charm cast'); R(s, 'Charm resolved'); stack(s); zone(s, 'graveyard'); hand(s); R(s, "Howler's trigger resolved"); chars(s, be);
    drop(s, /discard|target/);  T(s, 0, be); Q(s, 0, be); s.use(key, act(s, key), 0, { pay: [] }); s.show('Key activated'); stack(s); R(s, 'next resolved'); chars(s, be); stack(s); R(s, 'next resolved'); chars(s, be);
    to(s, 1); T(s, 1, ho); s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); stack(s); lands(s, 1); s.will(/pay|ward/i, true, 1, true); s.will(/command zone/i, true, 0); R(s, 'ward resolved'); lands(s, 1); lives(s); R(s, 'Swords resolved'); lower(s, 1); zone(s, 'command'); lives(s); chars(s, be); s.settle();
    atk(s, [be]); s.show('attack'); damage(s); stack(s); RR(s, 'trigger'); hand(s); lives(s);
  },
  'R7a-099'() {
    const s = S('R7a-099', [{ command: ['Henzie "Toolbox" Torre'], battlefield: ['Ignoble Hierarch', ...n(4, 'Forest')], hand: ['Oviya, Automech Artisan', 'Solemn Simulacrum'], library: ['Lab Relic', 'Mountain'] }, { battlefield: ['Lab Bear'] }]);
    const he = commander(s, 'Henzie "Toolbox" Torre', 1), ov_ = s.findAny('Oviya, Automech Artisan', 0), so = s.findAny('Solemn Simulacrum', 0), be = bf(s, 'Lab Bear', 1); s.note(`casts on record: ${JSON.stringify(s.t.players[0].commanderCasts)}`); if (!Object.values(s.t.players[0].commanderCasts ?? {}).some(Boolean)) s.setup({ type: 'commander_casts', seat: 0, defId: s.t.cards[he].defId, delta: 1 }); s.note(`casts on record: ${JSON.stringify(s.t.players[0].commanderCasts)}`);
    alts(s, ov_); cl(s, ov_, 0, { alt: 'blitz' }); s.put(ov_, 0, { alt: 'blitz' }, { pay: n(3, 'Forest') }); s.show('Oviya cast'); lands(s); R(s, 'Oviya resolved'); chars(s, ov_);
    s.will(/put|hand/i, (q) => (q.kind === 'may' ? true : [so]), 0); s.use(ov_, act(s, ov_), 0, { pay: ['Forest'] }); s.show('Oviya activated'); s.will(/search|basic/i, (q) => (q.kind === 'may' ? true : obj(s, 'Mountain')(q)), 0, true); R(s, 'ability resolved'); drop(s, /put/); chars(s, so); stack(s); R(s, "Solemn's trigger resolved"); chars(s, bf(s, 'Mountain'));
    atk(s, [he]); s.show('attack'); stack(s); RR(s, 'exalted'); chars(s, he); split(s, 0, { 'Lab Bear': 2, Opp: 2 }); s.block([[be, he]]); if (s.t.step === 'declare_blockers') hit(s); zones(s, 'graveyard'); lives(s); s.settle();
    walk(s, 8, 'end'); s.show('end step'); stack(s); hand(s); RR(s, 'end step'); hand(s); zone(s, 'graveyard'); chars(s, so); walk(s, 9, 'upkeep'); s.show('after the end step');
  },
  'R7a-103'() {
    const s = S('R7a-103', [{ battlefield: ['Ojer Taq, Deepest Foundation', 'Lab Bear', 'Vault of the Archangel', ...n(4, 'Plains'), ...n(2, 'Swamp')], hand: ['Raise the Alarm'] }, { battlefield: ['Lab Dragon'] }]);
    const ta = bf(s, 'Ojer Taq, Deepest Foundation'), be = bf(s, 'Lab Bear'), va = bf(s, 'Vault of the Archangel'), dr = bf(s, 'Lab Dragon', 1); atk(s, [ta, be]); chars(s, ta, be); s.block([[dr, be]]); s.show('blocked'); prio(s);
    s.use(va, act(s, va), 0, { pay: ['Plains', 'Plains', 'Swamp', 'Swamp'] }); R(s, 'Vault resolved'); chars(s, ta, be); s.put('Raise the Alarm', 0, {}, { pay: n(2, 'Plains') }); R(s, 'Alarm resolved'); const tk = tokens(s); chars(s, tk[0]); hit(s); lives(s); zones(s, 'graveyard'); chars(s, ta);
  },
  'R7a-107'() {
    const s = S('R7a-107', [{ battlefield: ['Tyvar the Bellicose', 'Priest of Titania', 'Llanowar Elves'], hand: ['Patchwork Banner', 'Elvish Mystic', 'Fyndhorn Elves'] }, {}]);
    const ty = bf(s, 'Tyvar the Bellicose'), pr = bf(s, 'Priest of Titania'), ll = bf(s, 'Llanowar Elves'), ba = s.findAny('Patchwork Banner', 0), em = s.findAny('Elvish Mystic', 0), fe = s.findAny('Fyndhorn Elves', 0);
    s.put(ba, 0, {}, { pay: ['Priest of Titania'] }); s.show('Banner cast'); floating(s); stack(s); s.will(/creature type/i, (q) => Math.max(0, q.options.indexOf('Elf')), 0); R(s, 'next resolved'); chars(s, pr); stack(s); R(s, 'next resolved'); chars(s, pr, ty, ll); s.settle();
    s.use(ba, mana(s, ba), 0, { color: 'G', pay: 'self' }); floating(s); stack(s); s.put(fe, 0, {}, { pay: [] }); stack(s); R(s, 'Fyndhorn resolved'); chars(s, fe, ba); s.settle(); s.put(em, 0, {}, { pay: ['Llanowar Elves'] }); s.show('Mystic cast'); stack(s); RR(s, 'resolved'); chars(s, ty, pr, ll, fe, em);
  },
  'R7a-111'() {
    const s = S('R7a-111', [{ battlefield: ['Lightning Greaves', 'Lab Bear', ...n(6, 'Mountain')], hand: ['Combustible Gearhulk'], library: ["Worldsoul's Rage", 'Mountain', 'Terror of the Peaks'] }, { battlefield: ['Lab Ox', 'Plains'], hand: ['Path to Exile'] }]);
    const gr = bf(s, 'Lightning Greaves'), be = bf(s, 'Lab Bear'), gh = s.findAny('Combustible Gearhulk', 0), ox = bf(s, 'Lab Ox', 1); T(s, 0, 'p1'); s.put(gh, 0, {}, { pay: n(6, 'Mountain') }); R(s, 'Gearhulk resolved'); stack(s); no(s, /draw/i, 1); R(s, 'trigger resolved'); lives(s); zone(s, 'graveyard'); hand(s); s.settle(); drop(s, /target/);
    T(s, 0, gh); s.use(gr, kw(s, gr, 'equip'), 0, { pay: [] }); R(s, 'equipped'); chars(s, gh); atk(s, [gh]); s.show('attack'); to(s, 1); const px = s.findAny('Path to Exile', 1);
    tried(s, 'Path to Exile on the Gearhulk', () => { s.will(/target(?!:)/i, obj(s, gh), 1); s.put(px, 1, {}, { pay: ['Plains'] }); }); drop(s, /target/); lower(s, 1); s.block([[ox, gh]]); s.show('blocked'); hit(s); chars(s, gh, ox); lives(s); main2(s); hold(s, 0); if (s.t.step === 'main2') prio(s);
    T(s, 0, be); s.use(gr, kw(s, gr, 'equip'), 0, { pay: [] }); R(s, 'Greaves moved'); chars(s, gh, be); to(s, 1); drop(s, /target/); T(s, 1, gh); no(s, /search|basic/i, 0); s.put(px, 1, {}, { pay: ['Plains'] }); s.show('Path cast'); R(s, 'Path resolved'); lower(s, 1); chars(s, gh); zone(s, 'exile'); lives(s);
  },
  'R7a-115'() {
    const s = S('R7a-115', [{ command: ['Arcades, the Strategist'], battlefield: ['Lab Bear', ...n(3, 'Plains')], hand: ['Stoneskin', 'Flawless Maneuver'], library: ['Lab Relic'] }, { battlefield: ['Lab Ox', 'Forest'], hand: ["Nature's Claim"], library: ['Lab Relic'] }]);
    const ar = commander(s, 'Arcades, the Strategist'), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox', 1); day(s, 9); hold(s, 0); atk(s, [ox], 0); s.block([[be, ox]]); s.show('blocked'); mine(s); T(s, 0, be); s.put('Stoneskin', 0, {}, { pay: n(3, 'Plains') }); s.show('Stoneskin cast'); R(s, 'Stoneskin resolved'); chars(s, be); hit(s); chars(s, be, ox);
    const st = bf(s, 'Stoneskin'); main2(s); if (s.snap.stack.priority !== 1) to(s, 1); T(s, 1, st); s.put("Nature's Claim", 1, {}, { pay: ['Forest'] }); s.show('Claim cast'); mine(s); alts(s, 'Flawless Maneuver'); s.put('Flawless Maneuver', 0, { alt: 'other' }, { pay: [] }); s.show('Maneuver cast'); lands(s); stack(s); R(s, 'Maneuver resolved'); chars(s, be, ar, st); R(s, 'Claim resolved'); lives(s); chars(s, be); zones(s, 'graveyard'); lower(s, 1);
    walk(s, 10, 'upkeep'); s.show('your turn'); chars(s, be, ox);
  },
  'R7a-119'() {
    const s = S('R7a-119', [{ battlefield: ['Koth, the Geomancer', 'Terramorphic Expanse'], hand: ['Bala Ged Recovery', 'Lightning Bolt'], library: ['Lab Relic', 'Mountain'] }, { battlefield: ['Lab Dragon'] }]);
    const ko = bf(s, 'Koth, the Geomancer'), te = bf(s, 'Terramorphic Expanse'), dr = bf(s, 'Lab Dragon', 1), bg = s.t.players[0].zones.hand.find((i) => /^Bala Ged/.test(s.name(i))); acts(s, { kind: 'play_land', seat: 0, iid: bg, face: 1 }, 'plays Bala Ged Sanctuary'); s.show('Sanctuary played'); chars(s, bg); stack(s); R(s, "Koth's trigger resolved"); lives(s); floating(s); hand(s); s.settle();
    atk(s, [ko]); s.block([[dr, ko]]); s.show('blocked'); prio(s); s.will(/search|basic/i, ['Mountain'], 0); s.use(te, act(s, te), 0, { pay: [] }); R(s, 'Expanse resolved'); chars(s, bf(s, 'Mountain')); stack(s); R(s, "Koth's trigger resolved"); lives(s); floating(s); prio(s);
    T(s, 0, dr); s.put('Lightning Bolt', 0, {}, { pay: [] }); s.show('Bolt cast'); floating(s); R(s, 'Bolt resolved'); chars(s, dr); hit(s); chars(s, dr, ko); zones(s, 'graveyard'); lives(s);
  },
  'R7a-123'() {
    const s = S('R7a-123', [{ battlefield: ['Ilharg, the Raze-Boar', "Garruk's Uprising"], hand: ['Archon of Cruelty'], library: ['Forest', 'Mountain'] }, { battlefield: ['Lab Bear', 'Lab Elf'], hand: ['Lab Relic'] }]);
    const il = bf(s, 'Ilharg, the Raze-Boar'), ar = s.findAny('Archon of Cruelty', 0), be = bf(s, 'Lab Bear', 1), el = bf(s, 'Lab Elf', 1); atk(s, [il]); s.show('attack'); stack(s); s.will(/put|hand|Ilharg/i, (q) => (q.kind === 'may' ? true : [ar]), 0); T(s, 0, 'p1'); R(s, "Ilharg's trigger resolved"); chars(s, ar); stack(s); s.note(`attack on record: ${s.snap.overlay.combat.attackers.map((a) => `${s.name(a.iid)} at ${who(s, a.defender)}`).join(', ')}`);
    s.will(/sacrifice/i, [el], 1); RR(s, 'trigger resolved', () => { lives(s); hand(s); hand(s, 1); }); zones(s, 'graveyard'); split(s, 0, { 'Lab Bear': 2, Opp: 4 }); s.block([[be, il]]); s.show('blocked'); if (s.t.step === 'declare_blockers') hit(s); lives(s);
    walk(s, 8, 'end'); s.show('end step'); stack(s); RR(s, 'resolved'); hand(s); chars(s, il); zoneLine(s, ar); walk(s, 9, 'upkeep'); s.show('after the end step');
  },
  'R7a-127'() {
    const s = S('R7a-127', [{ battlefield: ['Elesh Norn, Mother of Machines', 'Soulherder', 'Solemn Simulacrum', 'Plains'], hand: ['Path to Exile'], library: ['Lab Relic', 'Island', 'Swamp'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Selvala, Heart of the Wilds'] }, {}]);
    const so = bf(s, 'Soulherder'), sm = bf(s, 'Solemn Simulacrum'), be = bf(s, 'Lab Bear', 1); chars(s, so); atk(s, [so]); s.block([[be, so]]); s.show('blocked'); T(s, 0, be); no(s, /search|basic/i, 1); s.put('Path to Exile', 0, {}, { pay: ['Plains'] }); R(s, 'Path resolved'); stack(s); R(s, "Soulherder's trigger resolved"); chars(s, so); stack(s); hit(s); lives(s);
    T(s, 0, sm); walk(s, 8, 'end'); s.show('end step'); stack(s); s.will(/exile|return/i, true, 0); let k = 0; s.will(/search|basic/i, (q) => { if (q.kind === 'may') return true; const want = ['Island', 'Swamp'][k++ % 2]; return [q.among.find((i) => s.name(i) === want) ?? q.among[0]]; }, 0, true); RR(s, 'resolved', () => { stack(s); chars(s, so); }); s.note(`lands: ${s.t.players[0].zones.battlefield.filter((i) => /Land/.test(s.chars(i).typeLine)).map((i) => `${s.name(i)} ${s.t.cards[i].tapped ? 'tapped' : 'untapped'}`).join(', ')}`); for (const p of s.t.players) hand(s, p.seat);
  },
  'R7a-131'() {
    const s = S('R7a-131', [{ battlefield: ['Wall of Glare', 'Lab Ox', ...n(6, 'Forest')], hand: ['Towering Titan'], library: ['Lab Relic'] }, { battlefield: ['Lab Dragon', 'Lab Bear', 'Lab Elf'], library: ['Forest'] }]);
    const w = bf(s, 'Wall of Glare'), ti = s.findAny('Towering Titan', 0), dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 1), el = bf(s, 'Lab Elf', 1); s.put(ti, 0, {}, { pay: n(6, 'Forest') }); R(s, 'Titan resolved'); chars(s, ti); stack(s); s.settle();
    day(s, 9); atk(s, [be, el], 0); s.block([[w, be], [w, el]]); s.show('Wall blocks both'); mine(s); hit(s); chars(s, w, be, el); lives(s);
    day(s, 10); atk(s, [ti]); s.block([[dr, ti]]); s.show('Titan blocked'); s.use(ti, act(s, ti), 0, { pay: [] }); s.show('Wall sacrificed'); R(s, 'ability resolved'); chars(s, ti, bf(s, 'Lab Ox'), dr, be, el); split(s, 0, { 'Lab Dragon': 5, Opp: 3 }); hit(s); zones(s, 'graveyard'); chars(s, ti, dr); lives(s);
  },
  'R7a-135'() {
    const s = S('R7a-135', [{ battlefield: ['It That Betrays'], library: ['Lab Relic', 'Lab Rite'] }, { battlefield: ['Vaultborn Tyrant', 'Forest', 'Island'], library: ['Lab Shrine', 'Lab Rite'] }, {}, {}]);
    const it = bf(s, 'It That Betrays'), vt = bf(s, 'Vaultborn Tyrant', 1), fo = bf(s, 'Forest', 1); tap(s, fo, bf(s, 'Island', 1)); atk(s, [it]); stack(s); s.will(/sacrifice/i, [vt, fo], 1); s.will(/order your/i, (q) => { s.note(`runner: items: ${q.items.map((i) => i.label).join(' | ')}`); return [...q.items].sort((a, b) => (/Forest/.test(a.label) ? 1 : 0) - (/Forest/.test(b.label) ? 1 : 0)).map((i) => i.id); }, 0);
    R(s, 'annihilator resolved'); stack(s); RR(s, 'resolved', () => { stack(s); lives(s); tokens(s, 1); hand(s); hand(s, 1); }); chars(s, vt, fo); const tk = tokens(s, 1)[0]; chars(s, tk);
    if (tk) { s.block([[tk, it]]); s.show('token blocks'); if (s.t.step === 'declare_blockers') hit(s); RR(s, 'after damage', () => lives(s)); } stack(s); chars(s, it); tokens(s, 1); tokens(s); zones(s, 'graveyard'); lives(s);
  },
  'R7a-139'() {
    const s = S('R7a-139', [{ battlefield: ['Ultima, Origin of Oblivion', 'Vault of the Archangel', ...n(2, 'Forest'), 'Mountain'], hand: ["Zendikar's Roil"] }, { battlefield: ['Island', 'Plains'], hand: ['Swan Song', 'Swords to Plowshares'] }]); noBlock(s);
    const ul = bf(s, 'Ultima, Origin of Oblivion'), va = bf(s, 'Vault of the Archangel'), is = bf(s, 'Island', 1), ro = s.findAny("Zendikar's Roil", 0); T(s, 0, is); atk(s, [ul]); stack(s); R(s, "Ultima's trigger resolved"); chars(s, is); damage(s); lives(s); main2(s);
    s.use(va, mana(s, va), 0, { pay: 'self' }); s.show('Vault tapped for mana'); floating(s); stack(s); for (const l of [bf(s, 'Mountain'), ...perms(s, 'Forest')]) s.use(l, mana(s, l), 0, { pay: 'self' }); floating(s); cl(s, ro); s.put(ro, 0, {}, { pay: [] }); s.show('Roil cast'); floating(s); lands(s);
    to(s, 1); tried(s, 'Swan Song paid with the blighted land', () => { T(s, 1, ro); s.put('Swan Song', 1, {}, { pay: ['Island'] }); }); floating(s); lands(s, 1); lower(s, 1); R(s, 'Roil resolved'); s.settle();
    to(s, 1); T(s, 1, ul); s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); R(s, 'Swords resolved'); lower(s, 1); lives(s); chars(s, is, ul); s.show('end');
  },
  'R7a-143'() {
    const s = S('R7a-143', [{ battlefield: ['Rhythm of the Wild', ...n(3, 'Mountain'), ...n(3, 'Forest')], hand: ['Savage Ventmaw', "Tamiyo's Safekeeping", 'Terror of the Peaks'] }, { battlefield: [...n(2, 'Island'), ...n(2, 'Swamp')], hand: ['Counterspell', 'Infernal Grasp'] }]); noBlock(s);
    const ve = s.findAny('Savage Ventmaw', 0), te = s.findAny('Terror of the Peaks', 0); s.put(ve, 0, {}, { pay: [...n(3, 'Mountain'), ...n(3, 'Forest')] }); to(s, 1); T(s, 1, ve); s.put('Counterspell', 1, {}, { pay: n(2, 'Island') }); s.show('Counterspell cast'); R(s, 'Counterspell resolved'); stack(s); zones(s, 'graveyard'); lower(s, 1); s.will(/riot|haste|counter/i, /haste/i, 0); R(s, 'Ventmaw resolved'); chars(s, ve);
    atk(s, [ve]); stack(s); R(s, "Ventmaw's trigger resolved"); floating(s); to(s, 1); drop(s, /target/); T(s, 1, ve); s.put('Infernal Grasp', 1, {}, { pay: n(2, 'Swamp') }); s.show('Grasp cast'); mine(s); T(s, 0, ve); s.put("Tamiyo's Safekeeping", 0, {}, { pay: [] }); s.show('Safekeeping cast'); floating(s); R(s, 'Safekeeping resolved'); chars(s, ve); lives(s); R(s, 'Grasp resolved'); lives(s); zones(s, 'graveyard'); lower(s, 1);
    damage(s); lives(s); main2(s); floating(s); cl(s, te); s.will(/riot|haste|counter/i, /counter/i, 0); s.put(te, 0, {}, { pay: [] }); s.show('Terror cast'); floating(s); R(s, 'Terror resolved'); chars(s, te); floating(s);
  },
  'R7a-147'() {
    const s = S('R7a-147', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Lab Bear', "Witch's Clinic", ...n(4, 'Swamp'), ...n(4, 'Forest')], hand: ['Vraska Joins Up'], library: ['Lab Relic'] }, { battlefield: ['Plains'], hand: ['Path to Exile'] }]); noBlock(s);
    const sk = commander(s, 'Skullbriar, the Walking Grave', 1), be = bf(s, 'Lab Bear'), wc = bf(s, "Witch's Clinic"); chars(s, sk); s.put('Vraska Joins Up', 0, {}, { pay: ['Swamp', 'Forest'] }); R(s, 'Vraska resolved'); stack(s); R(s, "Vraska's trigger resolved"); chars(s, sk, be);
    tried(s, "Witch's Clinic on Lab Bear", () => { s.will(/target(?!:)/i, (q) => { s.note(`runner: offered: ${q.among?.map((i) => s.label(i)).join(', ')}`); return obj(s, be)(q); }, 0); s.use(wc, act(s, wc), 0, { pay: ['Swamp', 'Forest'] }); }); T(s, 0, sk); s.use(wc, act(s, wc), 0, { pay: ['Swamp', 'Forest'] }); s.show('Clinic activated'); lands(s); R(s, 'Clinic resolved'); chars(s, sk);
    atk(s, [sk]); damage(s); stack(s); lives(s); RR(s, 'trigger resolved', () => { hand(s); chars(s, sk); }); main2(s); to(s, 1); T(s, 1, sk); no(s, /search|basic/i, 0); yes(s, /command zone/i, 0); s.put('Path to Exile', 1, {}, { pay: ['Plains'] }); R(s, 'Path resolved'); lower(s, 1); zone(s, 'command'); zone(s, 'exile'); mine(s);
    cl(s, sk); s.put(sk, 0, {}, { from: 'command', pay: ['Swamp', 'Swamp', 'Forest', 'Forest'] }); s.show('Skullbriar cast'); lands(s); R(s, 'Skullbriar resolved'); chars(s, sk); stack(s);
  },
  'R7a-151'() {
    const s = S('R7a-151', [{ battlefield: ['Captain Howler, Sea Scourge', 'Island', 'Mountain'], hand: ['Izzet Charm'] }, { battlefield: n(4, 'Plains'), hand: ['Path to Exile'] }]); noBlock(s);
    const ho = bf(s, 'Captain Howler, Sea Scourge'), pa = s.findAny('Path to Exile', 1); atk(s, [ho]); to(s, 1); T(s, 1, ho); s.put(pa, 1, {}, { pay: ['Plains'] }); s.show('Path cast'); stack(s); lower(s, 1); s.will(/pay|ward/i, (q) => { s.note(`runner: ${q.kind}: costs ${q.costs}`); return { sources: s.sources(['Plains', 'Plains'], 1).map((x) => ({ iid: x.iid, index: x.index })) }; }, 1); R(s, 'ward resolved'); lives(s); lands(s, 1); stack(s); prio(s); mine(s);
    T(s, 0, pa); s.put('Izzet Charm', 0, {}, { pay: ['Island', 'Mountain'], modes: [0] }); s.show('Charm cast'); stack(s); s.will(/pay/i, (q) => { s.note(`runner: ${q.kind}: costs ${q.costs}, cover ${q.mana?.cover}`); return false; }, 1); R(s, 'Charm resolved'); zones(s, 'graveyard'); lands(s, 1); stack(s); chars(s, ho); damage(s); stack(s); hand(s); lives(s);
  },
  'R7a-155'() {
    const s = S('R7a-155', [{ battlefield: ['Llanowar Elves', 'Crown of Skemfar', 'Lab Elf', 'Beast Whisperer', ...n(7, 'Forest')], hand: ['Kindred Summons'], library: ['Forest', 'Realmwalker', 'Lab Bear', 'Elvish Piper', 'Lab Relic'] }, { battlefield: ['Plains'], hand: ['Path to Exile'] }, {}, {}]);
    const ll = bf(s, 'Llanowar Elves'), cr = bf(s, 'Crown of Skemfar'), bw = bf(s, 'Beast Whisperer'); s.setup({ type: 'attach', seat: 0, iid: cr, to: ll }); chars(s, ll); atk(s, [ll]); chars(s, ll); s.block([]); prio(s);
    s.put('Kindred Summons', 0, {}, { pay: n(7, 'Forest') }); s.show('Summons cast'); stack(s); to(s, 1); T(s, 1, bw); no(s, /search|basic/i, 0); s.put('Path to Exile', 1, {}, { pay: ['Plains'] }); R(s, 'Path resolved'); lower(s, 1); zone(s, 'exile'); stack(s); chars(s, ll);
    s.will(/type/i, (q) => { s.note(`runner: ${q.kind} "${q.text}"`); return Math.max(0, q.options.indexOf('Elf')); }, 0, true); R(s, 'Summons resolved'); stack(s); const rw = bf(s, 'Realmwalker'), pi = bf(s, 'Elvish Piper'); chars(s, rw, pi, ll); if (rw) s.note(`Realmwalker chose ${JSON.stringify(s.t.cards[rw].chosen)}`); s.note(`library holds ${s.t.players[0].zones.library.map((i) => s.name(i)).filter((x) => x !== 'Forest').join(', ')} and ${s.t.players[0].zones.library.filter((i) => s.name(i) === 'Forest').length} Forests`); hit(s); lives(s);
  },
  'R7a-159'() {
    const s = S('R7a-159', [{ battlefield: [...n(2, 'Forest'), ...n(3, 'Plains')], hand: ['Aura Mutation', 'March of the Multitudes'] }, { battlefield: ['Spelunking'] }]); noBlock(s);
    const sp = bf(s, 'Spelunking', 1), mm = s.findAny('March of the Multitudes', 0); walk(s, 9, 'end'); mine(s); s.show("Opp's end step"); T(s, 0, sp); s.put('Aura Mutation', 0, {}, { pay: ['Forest', 'Plains'] }); R(s, 'Mutation resolved'); const sa = tokens(s); chars(s, sa[0]); zones(s, 'graveyard'); lands(s); mine(s);
    cl(s, mm, 0, { x: 3 }); const conv = () => s.will(/convoke/i, (q) => { s.note(`runner: convoke offered: ${q.among?.map((i) => s.name(i)).join(', ')}; "${q.text}" ${q.min}-${q.max}`); return sa; }, 0);
    tried(s, 'the same with X = 4', () => { conv(); s.put(mm, 0, { x: 4 }, { pay: ['Plains', 'Plains', 'Forest'] }); }); drop(s, /convoke/); conv(); s.put(mm, 0, { x: 3 }, { pay: ['Plains', 'Plains', 'Forest'] }); s.show('March cast'); lands(s); floating(s); R(s, 'March resolved'); const so = perms(s, 'Soldier'); chars(s, ...so, sa[0]);
    day(s, 10); chars(s, sa[0], so[0]); atk(s, so); s.show('attack'); damage(s); lives(s);
  },
  'R7a-163'() {
    const s = S('R7a-163', [{ battlefield: ['Chandra, Spark Hunter', 'Cloudspire Coordinator'], library: ['Lab Relic', 'Mountain'] }, { battlefield: ['Plains'], hand: ['Path to Exile'] }, {}]);
    const ch = bf(s, 'Chandra, Spark Hunter'), cc = bf(s, 'Cloudspire Coordinator'), pa = s.findAny('Path to Exile', 1); ctr(s, ch, 'loyalty', 4 - (s.t.cards[ch].counters.loyalty ?? 0)); chars(s, ch); s.use(ch, 2, 0, { pay: [] }); s.show("Chandra's 0 activated"); R(s, "Chandra's 0 resolved"); chars(s, ch); const ve = tokens(s)[0]; chars(s, ve); s.note(`loyalty ${s.t.cards[ch].counters.loyalty}`);
    to(s, 1); tried(s, 'Path to Exile on the Vehicle in the main phase', () => { s.will(/target(?!:)/i, (q) => { s.note(`runner: offered: ${q.among?.map((i) => s.label(i)).join(', ')}`); return obj(s, ve)(q); }, 1); s.put(pa, 1, {}, { pay: ['Plains'] }); }); drop(s, /target/); lower(s, 1); T(s, 0, ve);
    walk(s, 8, 'beginning_of_combat'); hold(s, 0); s.show('beginning of combat'); stack(s); R(s, "Chandra's trigger resolved"); chars(s, ve); to(s, 1); T(s, 1, ve); s.will(/search|basic/i, (q) => (q.kind === 'may' ? true : obj(s, 'Mountain')(q)), 0, true); s.put(pa, 1, {}, { pay: ['Plains'] }); R(s, 'Path resolved'); lower(s, 1); s.note(`the Vehicle: ${s.t.cards[ve] ? s.zoneOf(ve) : 'gone'}`); zones(s, 'exile'); chars(s, bf(s, 'Mountain')); mine(s);
    s.use(cc, act(s, cc), 0, { pay: [] }); s.show('Coordinator activated'); R(s, 'Coordinator resolved'); chars(s, ...tokens(s));
  },
  'R7a-167'() {
    const s = S('R7a-167', [{ battlefield: ['Lair of the Hydra', 'Restless Vinestalk', ...n(6, 'Forest'), ...n(4, 'Island')] }, { battlefield: ['Lab Dragon', 'Plains'], hand: ['Path to Exile'] }]);
    const la = bf(s, 'Lair of the Hydra'), vi = bf(s, 'Restless Vinestalk'), dr = bf(s, 'Lab Dragon', 1); s.use(vi, act(s, vi), 0, { pay: [...n(4, 'Island'), 'Forest'] }); R(s, 'Vinestalk animated'); chars(s, vi);
    tried(s, "activate Lair of the Hydra with X = 0", () => s.use(la, act(s, la), 0, { x: 0, pay: ['Forest'] })); s.use(la, act(s, la), 0, { x: 4, pay: n(5, 'Forest') }); s.show('Lair activated, X = 4'); lands(s); stack(s); to(s, 1);
    tried(s, 'Path to Exile on Lair of the Hydra', () => { s.will(/target(?!:)/i, (q) => { s.note(`runner: offered: ${q.among?.map((i) => s.label(i)).join(', ')}`); return obj(s, la)(q); }, 1); s.put('Path to Exile', 1, {}, { pay: ['Plains'] }); }); lower(s, 1); R(s, 'Lair resolved'); chars(s, la); T(s, 0, dr); atk(s, [la, vi]); s.show('attack'); stack(s); R(s, "Vinestalk's trigger resolved"); chars(s, dr);
    s.block([[dr, la]]); s.show('blocked'); if (s.t.step === 'declare_blockers') hit(s); chars(s, dr, la, vi); lives(s); zones(s, 'graveyard');
  },
  'R7a-171'() {
    const s = S('R7a-171', [{ battlefield: n(4, 'Island'), hand: ['Kiora, the Rising Tide', 'Swan Song', 'Lab Relic', 'Lab Relic'], graveyard: ['Island', 'Island', 'Lab Rite', 'Lab Bolt'], library: n(4, 'Island') }, { battlefield: ['Island'], hand: ['Swan Song'] }, { battlefield: n(3, 'Swamp'), hand: ['Toxic Deluge'] }, {}]); for (const k of [1, 2, 3]) noBlock(s, k);
    const ki = s.findAny('Kiora, the Rising Tide', 0), td = s.findAny('Toxic Deluge', 2); s.put(ki, 0, {}, { pay: n(3, 'Island') }); s.show('Kiora cast'); to(s, 1); tried(s, 'Swan Song on Kiora', () => { T(s, 1, ki); s.put('Swan Song', 1, {}, { pay: ['Island'] }); }); lower(s, 1); R(s, 'Kiora resolved'); s.will(/discard/i, ['Lab Relic', 'Lab Relic'], 0); R(s, "Kiora's trigger resolved"); hand(s); zone(s, 'graveyard'); s.note(`cards in your graveyard: ${s.t.players[0].zones.graveyard.length}`);
    day(s, 10); s.put(td, 2, { x: 3 }, { pay: n(3, 'Swamp') }); s.show('Deluge cast'); lives(s); mine(s); T(s, 0, td); s.put('Swan Song', 0, {}, { pay: ['Island'] }); s.show('Your Swan Song cast'); R(s, 'Swan Song resolved'); s.settle(); chars(s, ki); lives(s); chars(s, ...tokens(s, 2)); zones(s, 'graveyard'); s.note(`cards in your graveyard: ${s.t.players[0].zones.graveyard.length}`);
    day(s, 12); atk(s, [ki]); s.show('attack'); stack(s); s.will(/create|Kiora|token/i, true, 0); R(s, "Kiora's trigger resolved"); chars(s, ...tokens(s)); damage(s); lives(s);
  },
  'R7a-175'() {
    const s = S('R7a-175', [{ battlefield: ['Valakut Exploration', 'Forest', 'Mountain'], hand: ['Terramorphic Expanse'], library: ["Nature's Lore", 'Forest', ...n(5, 'Mountain')] }, {}]); trimLib(s, 0, 7);
    const te = s.findAny('Terramorphic Expanse', 0), nl = s.t.players[0].zones.library[0]; playLand(s, te, 'plays Terramorphic Expanse'); stack(s); R(s, 'landfall resolved'); zone(s, 'exile'); offered(s, nl); cl(s, nl); s.will(/search|forest/i, ['Forest'], 0); s.put(nl, 0, {}, { from: 'exile', pay: ['Forest', 'Mountain'] }); s.show('Lore cast'); lands(s); R(s, 'Lore resolved'); gy(s); stack(s); R(s, 'landfall resolved'); zone(s, 'exile'); lib(s);
    const mt = s.t.players[0].zones.exile.find((i) => s.name(i) === 'Mountain'); offered(s, mt); tried(s, 'play the exiled Mountain', () => playLand(s, mt, 'plays the exiled Mountain')); s.will(/search|basic/i, ['Mountain'], 0); s.use(te, act(s, te), 0, { pay: [] }); R(s, 'Expanse resolved'); stack(s); R(s, 'landfall resolved'); zone(s, 'exile');
    walk(s, 8, 'end'); s.show('end step'); stack(s); lives(s); R(s, 'end step trigger resolved'); lives(s); gy(s); zone(s, 'exile'); lib(s); offered(s, mt); tried(s, 'play the Mountain now in the graveyard', () => playLand(s, mt, 'plays the Mountain from the graveyard'));
  },
  'R7a-179'() {
    const s = S('R7a-179', [{ battlefield: ['Elvish Piper', 'Forest'], hand: ['Kozilek, Butcher of Truth', 'Lab Relic'], graveyard: ['Lab Rite', 'Forest'], library: ['Lab Shrine'] }, { battlefield: [...n(6, 'Swamp'), 'Lab Bear'], hand: ['Infernal Grasp'], library: ['Forest'] }]);
    const pi = bf(s, 'Elvish Piper'), ko = s.findAny('Kozilek, Butcher of Truth', 0); walk(s, 9, 'end'); mine(s); s.show("Opp's end step"); s.use(pi, act(s, pi), 0, { pay: ['Forest'] }); s.show('Piper activated'); s.will(/put|hand|creature card/i, (q) => (q.kind === 'may' ? true : [ko]), 0); R(s, 'Piper resolved'); chars(s, ko); hand(s); stack(s); s.settle();
    day(s, 10); hand(s); atk(s, [ko]); s.show('attack'); stack(s); to(s, 1); T(s, 1, ko); s.put('Infernal Grasp', 1, {}, { pay: n(2, 'Swamp') }); s.show('Grasp cast'); R(s, 'Grasp resolved'); lower(s, 1); lives(s); stack(s); gy(s); R(s, 'next resolved'); gy(s); lib(s, 0, 20); stack(s); const sw = perms(s, 'Swamp', 1); s.will(/sacrifice/i, (q) => { s.note(`runner: ${q.min}-${q.max} asked`); return sw.slice(0, 4); }, 1); R(s, 'next resolved'); lands(s, 1); s.settle(); main2(s); lives(s); s.show('after combat');
  },
  'R7a-183'() {
    const s = S('R7a-183', [{ battlefield: ['Dragonborn Champion', 'Lab Bear', ...n(4, 'Mountain'), ...n(4, 'Forest')], hand: ['Terminal Velocity', "Smuggler's Surprise", 'Terror of the Peaks'], library: ['Lab Relic'] }, { battlefield: ['Lab Ox', 'Lab Dragon'] }]); noBlock(s);
    const te = s.findAny('Terror of the Peaks', 0), dc = bf(s, 'Dragonborn Champion'), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox', 1), dr = bf(s, 'Lab Dragon', 1); tap(s, ox, dr); s.put('Terminal Velocity', 0, {}, { pay: [...n(4, 'Mountain'), ...n(2, 'Forest')] }); s.show('Velocity cast'); s.will(/put|hand/i, (q) => (q.kind === 'may' ? true : [te]), 0); R(s, 'Velocity resolved'); chars(s, te); stack(s);
    atk(s, [te]); damage(s); stack(s); RR(s, 'trigger resolved'); hand(s); lives(s); walk(s, 8, 'end'); s.show('end step'); stack(s); R(s, 'sacrifice trigger resolved'); stack(s); gy(s); hold(s, 0); mine(s);
    s.note(`library size ${s.t.players[0].zones.library.length}`); s.put("Smuggler's Surprise", 0, {}, { pay: n(2, 'Forest'), modes: [2] }); s.show('Surprise cast'); lands(s); floating(s); stack(s); R(s, 'Surprise resolved'); chars(s, dc, be); s.note(`library size ${s.t.players[0].zones.library.length}`); R(s, 'damage trigger resolved'); chars(s, dc, be, ox, dr); zones(s, 'graveyard'); stack(s); s.settle(); hand(s); lives(s);
  },
  'R7a-187'() {
    const s = S('R7a-187', [{ battlefield: ['Avacyn, Angel of Hope', 'Lab Bear', ...n(3, 'Plains')], hand: ["Teferi's Protection"], library: ['Lab Relic'] }, { battlefield: ['Lab Ox', ...n(3, 'Swamp'), 'Mountain'], hand: ['Toxic Deluge', 'Lightning Bolt'], library: ['Forest'] }]);
    const av = bf(s, 'Avacyn, Angel of Hope'), be = bf(s, 'Lab Bear'), pl = perms(s, 'Plains'); day(s, 9); s.put('Toxic Deluge', 1, { x: 8 }, { pay: n(3, 'Swamp') }); s.show('Deluge cast'); lives(s); mine(s); s.put("Teferi's Protection", 0, {}, { pay: n(3, 'Plains') }); s.show('Protection cast'); R(s, 'Protection resolved'); const ph = () => s.note(`phased out: ${(s.t.players[0].zones.phased ?? []).map((i) => `${s.name(i)}${s.t.cards[i].tapped ? ' (tapped)' : ''}`).join(', ') || 'nothing'}`); ph(); zone(s, 'exile'); gy(s); s.note(`your player effects: ${JSON.stringify(s.snap.overlay.playerEffects?.filter((e) => e.seat === 0).map((e) => ({ until: e.until, keywords: e.keywords, rule: e.rule?.kind })))}`);
    R(s, 'Deluge resolved'); ph(); zones(s, 'graveyard'); lives(s); tried(s, 'Lightning Bolt targeting You', () => { s.will(/target(?!:)/i, (q) => { s.note(`runner: offered: ${q.among?.map((i) => s.label(i)).join(', ')}`); return obj(s, 'p0')(q); }, 1); s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); });
    walk(s, 10, 'upkeep'); s.show('your upkeep'); ph(); chars(s, av, be); lands(s); stack(s); s.note(`your player effects: ${JSON.stringify(s.snap.overlay.playerEffects?.filter((e) => e.seat === 0) ?? [])}`); lives(s); tried(s, 'gain 1 life by hand, to see whether the life total can change', () => s.act({ kind: 'manual', seat: 0, events: [{ type: 'life', seat: 0, delta: 1 }] }, 'gains 1 life by hand')); s.show('end');
  },
  'R7a-191'() {
    const s = S('R7a-191', [{ battlefield: ['Lab Bear', ...n(5, 'Mountain'), ...n(4, 'Forest')], hand: ['Kogla and Yidaro', 'Fast Forward'] }, { battlefield: ['Lab Ox'], library: ['Forest'] }, { battlefield: ['Lab Elf'] }]); noBlock(s, 1); noBlock(s, 2);
    const ky = s.findAny('Kogla and Yidaro', 0), be = bf(s, 'Lab Bear'), ox = bf(s, 'Lab Ox', 1), el = bf(s, 'Lab Elf', 2); tap(s, ox); tap(s, el); s.put(ky, 0, {}, { pay: [...n(2, 'Mountain'), ...n(4, 'Forest')] }); s.show('Kogla and Yidaro cast'); s.will(/choose|mode/i, /haste/i, 0); R(s, 'resolved'); stack(s); R(s, 'trigger resolved'); chars(s, ky);
    cl(s, 'Fast Forward'); atk(s, [[ky, 1], [be, 2]]); damage(s); lives(s); main2(s); cl(s, 'Fast Forward'); s.put('Fast Forward', 0, {}, { pay: n(3, 'Mountain') }); s.show('Fast Forward cast'); lands(s); R(s, 'Fast Forward resolved'); s.note(`goaded by You: ${[ox, el].map((i) => `${s.name(i)} ${JSON.stringify(s.t.cards[i].goadedBy ?? [])}`).join(', ')}`);
    day(s, 9); chars(s, ox); tryAtk(s, 'Opp attacks with nothing', []); tryAtk(s, 'Opp attacks You with Lab Ox', [[ox, 0]]); atk(s, [ox], 2); s.show('Lab Ox attacks Cara'); s.block([]); hit(s);
  },
  'R7a-195'() {
    const s = S('R7a-195', [{ battlefield: ['Kogla, the Titan Ape', 'Pathbreaker Ibex', 'Lab Bear'] }, { battlefield: ['Lab Dragon', 'Sol Ring'], library: ['Forest'] }, { battlefield: ['Lab Shrine'] }]); noBlock(s, 2);
    const kg = bf(s, 'Kogla, the Titan Ape'), ib = bf(s, 'Pathbreaker Ibex'), be = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1), sr = bf(s, 'Sol Ring', 1), sh = bf(s, 'Lab Shrine', 2); s.will(/target(?!:)/i, (q) => { s.note(`runner: offered: ${q.among?.map((i) => s.label(i)).join(', ')}; Lab Shrine offered: ${q.among?.includes(sh)}`); return obj(s, sr)(q); }, 0); atk(s, [[kg, 1], [ib, 2]]); s.show('attack'); s.note(`runner: target of Kogla's trigger: ${JSON.stringify(s.snap.stack.items.map((i) => Object.values(i.targets ?? {}).flat().map((x) => (x.iid ? s.name(x.iid) : x.seat))))} (no target question means the engine took the only legal one, so Lab Shrine couldn't be tried)`); RR(s, 'trigger resolved'); zones(s, 'graveyard'); chars(s, kg, ib, be);
    split(s, 0, { 'Lab Dragon': 5, Opp: 9 }); s.block([[dr, kg]]); s.show('blocked'); if (s.t.step === 'declare_blockers') hit(s); lives(s); chars(s, kg, dr); walk(s, 9, 'upkeep'); s.show('next turn'); chars(s, kg);
  },
  'R7a-199'() {
    const s = S('R7a-199', [{ battlefield: n(8, 'Mountain'), hand: ['Magmatic Galleon', 'Surgehacker Mech'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Bear'] }, {}]);
    const ga = s.findAny('Magmatic Galleon', 0), me = s.findAny('Surgehacker Mech', 0), ox = bf(s, 'Lab Ox', 1), be = bf(s, 'Lab Bear', 2); T(s, 0, ox); s.put(ga, 0, {}, { pay: n(5, 'Mountain') }); R(s, 'Galleon resolved'); stack(s); R(s, 'enter trigger resolved'); stack(s); zones(s, 'graveyard'); R(s, 'excess trigger resolved'); tokens(s); s.settle();
    T(s, 0, be); s.put(me, 0, {}, { pay: [...n(3, 'Mountain'), 'Treasure'] }); s.show('Mech cast'); lands(s); tokens(s); R(s, 'Mech resolved'); stack(s); R(s, 'enter trigger resolved'); stack(s); zones(s, 'graveyard'); R(s, 'excess trigger resolved'); tokens(s); chars(s, ga, me); s.settle(); s.show('end');
  },
  'R7a-203'() {
    const s = S('R7a-203', [{ battlefield: ['Lab Bear', ...n(7, 'Plains')], hand: ['Ichor Wellspring', 'Cataclysmic Gearhulk'], library: ['Lab Rite', 'Lab Blade'] }, { battlefield: ['Lab Ox', 'Sol Ring', 'Lab Relic', 'Lab Shrine', ...n(2, 'Island')] }, { battlefield: ['Interface Ace', 'Lab Dragon'] }, { battlefield: n(2, 'Lab Elf') }]);
    s.put('Ichor Wellspring', 0, {}, { pay: n(2, 'Plains') }); R(s, 'Wellspring resolved'); R(s, 'trigger resolved'); hand(s); s.put('Cataclysmic Gearhulk', 0, {}, { pay: n(5, 'Plains') }); R(s, 'Gearhulk resolved'); stack(s);
    const keep = [{ artifact: 'Cataclysmic Gearhulk', creature: 'Lab Bear' }, { artifact: 'Lab Relic', creature: 'Lab Ox', enchantment: 'Lab Shrine' }, { artifact: 'Interface Ace', creature: 'Lab Dragon' }, { creature: 'Lab Elf' }];
    for (const k of [0, 1, 2, 3]) s.will(/artifact|creature|enchantment|planeswalker|keep|choose/i, (q) => { const m = q.text.replace(/^.*?—/, '').match(/\b(artifact|creature|enchantment|planeswalker)\b/gi) ?? []; s.note(`runner: ${q.kind} for ${who(s, k)}: words ${m.join(',')}; offers ${(q.among ?? q.options ?? []).map((i) => s.label(String(i))).join(', ')} ${q.min}-${q.max}`); if (!q.among) return 0; if (new Set(m.map((x) => x.toLowerCase())).size === 1) return q.among.filter((i) => s.label(i) === keep[k][m[0].toLowerCase()]).slice(0, 1); return Object.values(keep[k]).map((w) => q.among.find((i) => s.label(i) === w)).filter(Boolean).slice(0, q.max); }, k, true);
    R(s, "Gearhulk's trigger resolved"); s.rules = s.rules.filter((r) => !/planeswalker/.test(String(r.when))); zones(s, 'graveyard'); stack(s); RR(s, 'resolved'); hand(s); s.show('end');
  },
  'R7a-207'() {
    const s = S('R7a-207', [{ battlefield: n(10, 'Forest'), hand: ['Hooded Hydra'], graveyard: ['Deathmist Raptor'], library: ['Lab Relic'] }, {}, {}]);
    const hy = s.findAny('Hooded Hydra', 0), ra = s.findAny('Deathmist Raptor', 0); s.note('runner: the Hydra is cast face down on your turn 8; the play below is on your next turn, 11'); s.put(hy, 0, { faceDown: 'morph' }, { pay: n(3, 'Forest') }); R(s, 'Hydra face down'); day(s, 11); chars(s, hy); lands(s);
    acts(s, { kind: 'turn_face_up', seat: 0, iid: hy, pay: { sources: s.sources(n(5, 'Forest'), 0) } }, 'turns the Hydra face up with 5 Forests'); s.show('Hydra face up'); chars(s, hy); stack(s); s.will(/Raptor/i, (q) => (q.kind === 'may' ? true : q.options ? Math.max(0, q.options.findIndex((o) => /down/i.test(o))) : q.among.slice(0, 1)), 0, true); R(s, "Raptor's trigger resolved"); drop(s, /Raptor/); chars(s, ra); seenBy(s, ra, 1); gy(s);
    acts(s, { kind: 'turn_face_up', seat: 0, iid: ra, pay: { sources: s.sources(n(5, 'Forest'), 0) } }, 'turns the Raptor face up with 5 Forests'); s.show('Raptor face up'); chars(s, ra); stack(s); lands(s); s.settle(); s.show('end');
  },
  'R7a-211'() {
    const s = S('R7a-211', [{ command: ['Kitt Kanto, Mayhem Diva'], battlefield: ['Mountain', ...n(3, 'Forest'), ...n(4, 'Plains')], hand: ['Khalni Garden', 'March of the Multitudes'] }, { battlefield: ['Lab Ox'], library: ['Forest'] }, {}, {}]);
    const ki = s.findAny('Kitt Kanto, Mayhem Diva', 0), ox = bf(s, 'Lab Ox', 1), mm = s.findAny('March of the Multitudes', 0); s.land('Khalni Garden'); s.show('Garden played'); R(s, "Garden's trigger resolved"); tokens(s); cl(s, ki); s.put(ki, 0, {}, { from: 'command', pay: ['Mountain', 'Forest', 'Plains', 'Plains'] }); R(s, 'Kitt resolved'); stack(s); R(s, "Kitt's enter trigger resolved"); tokens(s); const pl = bf(s, 'Plant'), ci = bf(s, 'Citizen');
    walk(s, 8, 'beginning_of_combat'); hold(s, 0); s.show('your combat'); stack(s); no(s, /tap/i, 0); R(s, "Kitt's trigger resolved, nothing tapped"); chars(s, pl, ci); drop(s, /tap/); day(s, 9); walk(s, 9, 'beginning_of_combat'); hold(s, 0); s.show("Opp's beginning of combat"); stack(s);
    s.will(/tap/i, (q) => (q.kind === 'may' || q.kind === 'pay' ? true : obj(s, pl, ci)(q)), 0, true); T(s, 0, ox); R(s, "Kitt's trigger resolved"); s.rules = s.rules.filter((r) => String(r.when) !== '/tap/i'); chars(s, pl, ci); stack(s); R(s, 'second trigger resolved'); chars(s, ox); s.note(`Lab Ox goaded by ${JSON.stringify(s.t.cards[ox].goadedBy ?? [])}`);
    tryAtk(s, 'Opp attacks with nothing', []); tryAtk(s, 'Opp attacks You with Lab Ox', [[ox, 0]]); atk(s, [ox], 2); s.show('Lab Ox attacks Cara'); mine(s); cl(s, mm, 0, { x: 2 }); s.will(/convoke/i, (q) => { s.note(`runner: convoke offered: ${q.among?.map((i) => s.name(i)).join(', ')} ${q.min}-${q.max}`); return [ki]; }, 0); s.put(mm, 0, { x: 2 }, { pay: ['Plains', 'Plains', 'Forest', 'Forest'] }); s.show('March cast'); lands(s); floating(s); R(s, 'March resolved'); chars(s, ...perms(s, 'Soldier')); s.block([]); hit(s);
  },
  'R7a-215'() {
    const s = S('R7a-215', [{ battlefield: ['Meren of Clan Nel Toth', 'Llanowar Elves', 'Birthing Pod', 'Swamp'], library: ['Lab Bear', 'Goblin Anarchomancer', 'Lab Dragon'] }, {}]);
    const ll = bf(s, 'Llanowar Elves'), po = bf(s, 'Birthing Pod'); tap(s, ll); s.will(/life|phyrexian/i, (q) => (q.kind === 'number' ? 1 : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /life/i.test(o))) : true), 0); s.will(/sacrifice/i, [ll], 0); s.use(po, act(s, po), 0, { pay: ['Swamp'] }); s.show('Pod activated'); lives(s); lands(s); stack(s); R(s, 'next resolved'); s.note(`experience: ${JSON.stringify(s.t.players[0].counters ?? {})}`); drop(s, /life|sacrifice/); s.will(/search/i, ['Goblin Anarchomancer'], 0); R(s, 'Pod resolved'); chars(s, bf(s, 'Goblin Anarchomancer')); s.settle();
    s.will(/target(?!:)/i, (q) => { s.note(`runner: offered: ${q.among?.map((i) => s.label(i)).join(', ')}`); return obj(s, ll)(q); }, 0); walk(s, 8, 'end'); s.show('end step'); stack(s); R(s, "Meren's trigger resolved"); chars(s, ll); hand(s); gy(s);
  },
  'R7a-219'() {
    const s = S('R7a-219', [{ battlefield: ['Szarel, Genesis Shepherd', 'Lab Bear', ...n(3, 'Forest'), ...n(2, 'Mountain'), 'Swamp'], hand: ['Harrow', 'Entish Restoration'], library: ['Forest', 'Swamp', 'Mountain', 'Forest', 'Swamp', 'Mountain'] }, {}, {}, {}]);
    const be = bf(s, 'Lab Bear'), [f1, f2, f3] = perms(s, 'Forest'); s.will(/target(?!:)/i, obj(s, be), 0, true); s.will(/sacrifice/i, (q) => { const l = perms(s, 'Forest').filter((i) => s.t.cards[i].tapped && q.among.includes(i)); s.note(`runner: ${l.length} tapped Forests among those offered`); return l.length ? [l[0]] : [f1]; }, 0); s.put('Harrow', 0, {}, { pay: ['Forest', 'Forest', 'Swamp'] }); s.show('Harrow cast'); lands(s); gy(s); stack(s); R(s, 'next resolved'); chars(s, be);
    s.will(/search|basic/i, ['Forest', 'Swamp'], 0); R(s, 'Harrow resolved'); lands(s); gy(s); s.settle(); const used = perms(s, 'Forest').filter((i) => s.t.cards[i].tapped); s.note(`runner: tapped Forest before: ${used.length}`);
    const third = [f1, f2, f3].find((i) => s.zoneOf(i) === 'battlefield' && !s.t.cards[i].tapped); s.act({ kind: 'cast', seat: 0, iid: s.findAny('Entish Restoration', 0), pay: { sources: [third, ...perms(s, 'Mountain')].map((i) => ({ iid: i, index: mana(s, i) })) } }, 'casts Entish Restoration with the third Forest and two Mountains'); s.replies(); s.show('Restoration cast'); lands(s); stack(s);
    s.will(/sacrifice/i, [third], 0); s.will(/search|basic/i, (q) => { s.note(`runner: up to ${q.max}`); return ['Forest', 'Mountain', 'Swamp'].map((w) => q.among.find((i) => s.name(i) === w)); }, 0); R(s, 'Restoration resolved'); lands(s); gy(s); chars(s, be); stack(s); R(s, "Szarel's trigger resolved"); chars(s, be);
    const fg = s.t.players[0].zones.graveyard.find((i) => s.name(i) === 'Forest'); playLand(s, fg, 'plays Forest from the graveyard'); s.show('Forest played'); s.note(`lands: ${s.t.players[0].zones.battlefield.filter((i) => /Land/.test(s.chars(i).typeLine)).length}`); lands(s); const g2 = s.t.players[0].zones.graveyard.find((i) => s.name(i) === 'Forest'); if (g2) tried(s, 'play the other Forest too', () => playLand(s, g2, 'plays a second Forest from the graveyard'));
  },
});
