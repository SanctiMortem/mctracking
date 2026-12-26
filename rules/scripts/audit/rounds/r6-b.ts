// @ts-nocheck
// a transcript script, run with tsx
import { Stage, play } from '../stage';
import { STOCK } from '../../judge-sim/scene';
import { viewFor } from '@/game/view';
import { altCosts } from '../../../engine/altCosts';
import { mayPlayNow, playFrom } from '../../../engine/restrictions';
import { predefinedTokenDef } from '../../../engine/tokens';

// The auditors' helper cards: a 6/6 flying Lab Dragon and a Lab Bolt for 3 (the stage's own are 5/5 and 1 damage).
const LABS = [
  { ...STOCK['Lab Dragon'], id: 'Lab Dragon 6/6', power: '6', toughness: '6' },
  { ...STOCK['Lab Bolt'], id: 'Lab Bolt 3', oracleText: 'Lab Bolt deals 3 damage to any target.' },
];
const n = (k: number, c: string) => Array(k).fill(c) as string[];
const who = (s, k) => s.t.players[k]?.name ?? '-';
const obj = (s, ...ids) => (q) => { if (!q.among) { s.note(`(answering a ${q.kind} question with the plain yes / first option)`); return q.kind === 'may' ? true : 0; } const used = new Set(); return ids.map((w) => { const g = q.among.find((i) => !used.has(i) && (i === w || s.label(i) === w)); used.add(g); if (!g) s.note(`runner: "${s.label(w)}" was not offered here`); return g; }).filter(Boolean); };
const S = (id, seats, turn = 8) => {
  const s = new Stage(id, seats, { turn, extra: LABS });
  // A pass keeps the raised hand (Hold: All) of whoever has one, and You keep one all along, so nothing runs on by itself.
  const plain = s.act.bind(s); s.act = (a, l) => plain(a.kind === 'pass' ? { ...a, keep: true } : a, l);
  s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all), for the whole scene');
  s.will(/attack .*which creatures|attack with which/i, () => [], undefined, true);
  s.will(/^Combat damage/, 'Deal combat damage', undefined, true);
  return s;
};
const noBlock = (s, seat = 1) => s.will(/block/i, () => [], seat, true);
const T = (s, seat, ...ids) => s.will(/target(?!:)/i, obj(s, ...ids), seat);
const order = (s, ...res) => s.will(/order your/i, (q) => { const rank = (l) => { const k = res.findIndex((r) => r.test(l)); return k < 0 ? res.length : k; }; return [...q.items].sort((a, b) => rank(a.label) - rank(b.label)).map((i) => i.id); }, 0);
const drop = (s, re) => { s.rules = s.rules.filter((r) => !re.test(String(r.when))); };
const lives = (s) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}`).join(', ')}`);
const bf = (s, name, seat = 0) => s.t.players[seat].zones.battlefield.find((i) => s.name(i) === name || s.name(i).split(' // ').includes(name));
const perms = (s, name, seat = 0) => s.t.players[seat].zones.battlefield.filter((i) => s.name(i) === name);
const zone = (s, z, seat = 0) => s.note(`${who(s, seat)} ${z}: ${s.t.players[seat].zones[z].map((i) => `${s.name(i)}${s.t.cards[i].faceDown ? ' (face down)' : ''}${Object.entries(s.t.cards[i].counters).filter(([, v]) => v).map(([k, v]) => ` ${k}×${v}`).join('')}`).join(', ') || 'empty'}`);
const zones = (s, z) => s.t.players.forEach((p) => zone(s, z, p.seat));
const lib = (s, seat = 0, k = 6) => { const l = s.t.players[seat].zones.library; s.note(`${who(s, seat)} library (top first): ${l.slice(0, k).map((i) => s.name(i)).join(', ')}${l.length > k ? ` … bottom five: ${l.slice(-5).map((i) => s.name(i)).join(', ')}` : ''} (${l.length} cards)`); };
const chars = (s, ...ids) => { for (const iid of ids) { if (!iid) { s.note('(not there)'); continue; } const k = s.t.cards[iid]; const z = s.zoneOf(iid); if (z !== 'battlefield') { s.note(`${s.name(iid)} is in ${z ?? 'no zone'}`); continue; } const c = s.chars(iid); s.note(`${c.name || '(no name)'}: ${c.typeLine}${c.power === undefined ? '' : ` ${c.power}/${c.toughness}`}, colours ${c.colors.join('') || 'none'}, mana value ${c.manaValue}, keywords ${c.keywords.join(', ') || 'none'}, counters ${JSON.stringify(k.counters)}, damage ${s.snap?.overlay?.damage?.[iid] ?? 0}, ${k.tapped ? 'tapped' : 'untapped'}${c.attacking ? `, attacking ${who(s, c.attackingSeat)}` : ''}${c.isToken ? ', token' : ''}${c.commander ? ', commander' : ''}${c.enteredThisTurn ? ', entered this turn' : ''}${k.attachedTo ? `, attached to ${s.name(k.attachedTo)}` : ''}, controller ${who(s, k.controller)}, owner ${who(s, k.owner)}`); } };
const lands = (s, seat = 0) => s.note(`${who(s, seat)} untapped: ${s.t.players[seat].zones.battlefield.filter((i) => !s.t.cards[i].tapped).map((i) => s.name(i)).join(', ') || 'nothing'}; tapped: ${s.t.players[seat].zones.battlefield.filter((i) => s.t.cards[i].tapped).map((i) => s.name(i)).join(', ') || 'nothing'}`);
const ab = (s, iid, f) => { const c = s.t.cards[iid]; return s.behaviourOf(c.copyOf ?? c.defId).faces[c.faceIndex ?? 0].abilities.findIndex(f); };
const act = (s, iid) => ab(s, iid, (a) => a.kind === 'activated' && !a.isManaAbility && !a.keyword);
const kw = (s, iid, word) => ab(s, iid, (a) => a.kind === 'activated' && a.keyword === word);
const has = (s, iid, re) => ab(s, iid, (a) => a.kind === 'activated' && re.test(JSON.stringify(a)));
const mana = (s, iid) => ab(s, iid, (a) => a.kind === 'activated' && a.isManaAbility);
const acts = (s, a, label) => { const ok = s.act(a, label); if (ok) s.replies(); return ok; };
const adv = (s, until, more = {}) => acts(s, { kind: 'advance', seat: s.t.activeSeat, until, ...more }, `goes to ${until}`);
const playLand = (s, iid, label) => acts(s, { kind: 'play_land', seat: 0, iid }, label);
/** Something that may be refused: a question left open afterwards is cancelled; when it was accepted, the table is put back as it was before. */
const tried = (s, why, f, keepIt = false) => { s.note(`try: ${why}`); const k = s.errors.length, before = s.t; f(); const refused = s.errors.length > k; if (s.snap?.pending) s.act({ kind: 'cancel', seat: s.snap.pending.seat }, 'cancels'); s.note(`the try was ${refused ? 'REFUSED (see above)' : 'NOT refused'}`); if (!refused && !keepIt) { s.show('after the accepted try'); s.t = before; s.note('runner: the table is put back as it was before this try, and the play goes on from there'); } return !refused; };
const offered = (s, iid, seat = 0) => { const view = { table: s.t, overlay: s.snap.overlay }; const may = mayPlayNow(view, s.behaviourOf).filter((m) => m.iids.includes(iid) && m.seat === seat), pf = playFrom(view, s.behaviourOf, seat, iid, 'cast'); s.note(`what the engine lists as letting ${who(s, seat)} cast ${s.name(iid)} from the ${s.zoneOf(iid)}: ${may.length || pf ? JSON.stringify({ may, playFrom: pf }).slice(0, 300) : 'nothing'}`); };
const prio = (s) => s.note(`turn ${s.t.turn} ${s.t.step}, active ${who(s, s.t.activeSeat)}, priority ${s.snap?.stack.priority == null ? '-' : who(s, s.snap.stack.priority)}`);
const floating = (s) => s.note(`floating: ${JSON.stringify(s.snap?.pool)} tied: ${JSON.stringify(s.snap?.tied)}`);
const hold = (s, ...seats) => { for (const k of seats) s.act({ kind: 'hold', seat: k, mode: 'all' }, 'raises a hand (hold all)'); };
const lower = (s, ...seats) => { for (const k of seats) if (k !== 0) s.act({ kind: 'hold', seat: k, on: false }, 'lowers the hand'); };
/** The hand raised, priority passed until it comes to this seat. */
const to = (s, seat) => { hold(s, seat); for (let i = 0; i < 6 && s.snap?.stack.priority != null && s.snap.stack.priority !== seat; i++) { s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass'); s.replies(); } prio(s); };
/** Resolve only the top of the stack, then show the board. */
const R = (s, title, k = 1) => { for (let j = 0; j < k; j++) { const top = s.snap?.stack.items.at(-1)?.id; if (!top && !s.snap?.pending) { s.note(`runner: nothing on the stack for "${title}"`); break; } for (let i = 0; i < 30 && !s.crashed && !s.snap?.stuck; i++) { if (s.snap?.pending) { s.replies(); continue; } if (!s.snap?.stack.items.some((x) => x.id === top)) break; const pr = s.snap.stack.priority; if (pr == null) break; s.act({ kind: 'pass', seat: pr }, 'pass'); } } s.replies(); s.show(title); return s; };
/** Go step by step with every hand raised until this step, resolving nothing that is on the stack when the step is reached. */
const walk = (s, turn, step) => { hold(s, ...s.t.players.filter((p) => !p.lost).map((p) => p.seat)); for (let i = 0; i < 200 && !(s.t.turn === turn && s.t.step === step) && !s.crashed && !s.snap?.stuck; i++) { if (s.snap?.pending) { s.replies(); continue; } const pr = s.snap?.stack.priority; if (pr == null) { if (!adv(s, s.t.turn === turn ? step : 'next_turn')) break; } else if (!s.act({ kind: 'pass', seat: pr }, 'pass')) break; } s.replies(); lower(s, ...s.t.players.filter((p) => !p.lost).map((p) => p.seat)); prio(s); };
/** To the first main phase of a later turn. On another player's turn You lower the hand (raised again by `to`). */
const turnTo = (s, k) => { const n0 = s.t.players.length; for (let i = 0; i < 8 && s.t.turn < k; i++) { const next = (s.t.activeSeat + 1) % n0; if (next !== 0) s.act({ kind: 'hold', seat: 0, on: false }, 'lowers the hand'); if (s.t.turn === k - 1) hold(s, next); s.to('next_turn'); } if (!s.t.step.startsWith('main')) s.to('main1'); prio(s); };
/** Declare this attack, going on from wherever the turn is until the next declare attackers step. */
const atk = (s, whoAll, def = 1) => { const seat = s.t.activeSeat; const attackers = whoAll.map((w) => { const [iid, d] = Array.isArray(w) ? w : [w, def]; return { iid, defender: d }; }); const label = `attacks with ${attackers.map((x) => `${s.name(x.iid)} → ${who(s, x.defender)}`).join(', ')}`; const t0 = s.t.turn; const done = () => s.t.step === 'declare_attackers' && attackers.every((x) => s.snap?.overlay.combat?.attackers?.some((y) => y.iid === x.iid)); let started = false; for (let i = 0; i < 12 && !s.crashed && !s.snap?.stuck && s.t.turn === t0; i++) { const pr = s.snap?.stack.priority; if (started && done()) break; if (pr != null && pr !== seat) { s.act({ kind: 'pass', seat: pr }, 'pass'); continue; } started = true; if (!s.act({ kind: 'advance', seat, until: 'declare_attackers', attackers }, label)) return false; s.replies(); if (done()) break; } s.note(`attack on record: ${JSON.stringify(s.snap?.overlay.combat?.attackers?.map((x) => ({ who: s.name(x.iid), at: who(s, x.defender) })))}`); return done(); };
/** The active player tries to attack with nothing, then with less than all, then as given. */
const mustAttack = (s, seat, ...ids) => { drop(s, /attack/); s.note('try: attack with nothing'); s.act({ kind: 'advance', seat, until: 'declare_attackers', attackers: [] }, 'declares no attackers'); for (let i = 0; i < 6 && s.snap?.pending && s.t.step !== 'declare_attackers'; i++) { const q = s.question; if (q.kind === 'choose_objects') s.reply(i === 0 ? { raw: [] } : i === 1 && ids.length > 1 ? { raw: [ids[0]] } : { raw: ids }); else s.reply(); } if (s.t.step !== 'declare_attackers' && !s.snap?.pending) s.act({ kind: 'advance', seat, until: 'declare_attackers', attackers: ids.map((iid) => ({ iid, defender: 0 })) }, `attacks You with ${ids.map((i) => s.name(i)).join(', ')}`); s.show('attackers'); prio(s); s.note(`attack on record: ${JSON.stringify(s.snap?.overlay.combat?.attackers?.map((x) => ({ who: s.name(x.iid), at: who(s, x.defender) })))}`); };
/** From the declared attack to damage (`steps` 2 with first or double strike): no more blocks than given. */
const damage = (s, blocks, steps = 1) => { if (s.t.step === 'declare_attackers') s.block(blocks ?? []); for (let i = 0; i < steps && ['declare_attackers', 'declare_blockers', 'combat_damage'].includes(s.t.step) && !s.snap?.stack.items.length; i++) { adv(s, 'main2'); s.show(steps > 1 ? `after damage step ${i + 1}` : 'after damage'); lives(s); } prio(s); };
const main2 = (s) => { for (let i = 0; i < 8 && s.t.step !== 'main2' && !s.crashed && !s.snap?.stuck; i++) { s.settle(); const pr = s.snap?.stack.priority; if (pr != null && pr !== s.t.activeSeat) s.act({ kind: 'pass', seat: pr }, 'pass'); else adv(s, 'main2'); } prio(s); };
const cl = (s, name, seat = 0, how = {}) => { const iid = s.findAny(name, seat); s.note(`cost line ${s.name(iid)}: ${s.cost(iid, seat, how)?.lines.join(' ')}`); };
const alts = (s, name, seat = 0) => { const iid = s.findAny(name, seat); s.note(`other ways to cast ${s.name(iid)}: ${altCosts({ table: s.t, overlay: s.snap.overlay }, s.behaviourOf, seat, iid).map((a) => a.label).join(' | ') || 'none'}`); };
const ctr = (s, iid, kind, delta) => s.setup({ type: 'counter', seat: s.t.cards[iid].controller, iid, kind, delta });
const token = (s, name, count = 1, seat = 0) => s.setup({ type: 'token_create', seat, def: predefinedTokenDef(name), count });
const commander = (s, name, total = 1) => { const iid = s.findAny(name, 0, 'command'); s.setup({ type: 'move', seat: 0, iids: [iid], to: 'battlefield' }); if (total !== 1) s.setup({ type: 'commander_casts', seat: 0, defId: s.t.cards[iid].defId, delta: total - 1 }); s.note(`${name} is a commander: ${!!s.t.cards[iid].commander}; casts from the command zone on record ${JSON.stringify(s.t.players[0].commanderCasts)}`); return iid; };
const seenBy = (s, iid, seat) => { const v = viewFor(s.t, seat), c = v.cards[iid]; s.note(`what ${who(s, seat)}'s phone holds about that card: ${c ? `name ${JSON.stringify(v.defs[c.defId]?.name ?? null)}, face down ${!!c.faceDown}` : 'nothing'}`); };
const topSeen = (s, seat = 0) => { const i = s.t.players[seat].zones.library[0]; s.note(`top card revealed to all: ${!!s.t.players[seat].topRevealed}; ${s.t.players.map((p) => { const v = viewFor(s.t, p.seat); return `${p.name} sees ${JSON.stringify(v.defs[v.cards[i]?.defId]?.name ?? null)}`; }).join(', ')}`); };
const stack = (s) => s.note(`stack (bottom first): ${s.snap?.stack.items.map((i) => `${i.source.name} [${who(s, i.controller)}]${i.kind === 'spell' ? '' : `: ${i.text}`}`).join(' || ') || 'empty'}`);

const drain = (s, title, f = () => {}) => { for (let i = 0; i < 25 && s.snap?.stack.items.length && !s.crashed && !s.snap.stuck; i++) { R(s, title); f(); } };
const treasures = (s, seat = 0) => s.note(`${who(s, seat)}'s Treasures: ${perms(s, 'Treasure', seat).map((i) => (s.t.cards[i].tapped ? 'tapped' : 'untapped')).join(', ') || 'none'} (${perms(s, 'Treasure', seat).length})`);
const facedown = (s, name, seat = 0) => { const iid = s.findAny(name, seat); s.setup({ type: 'flip', seat, iid, faceDown: true }); return iid; };
play({
  'R6-029'() {
    const s = S('R6-029', [{ battlefield: ['Tireless Provisioner', 'Esper Sentinel', 'Ozolith, the Shattered Spire', ...n(2, 'Forest')], hand: ['Plains'] }, { battlefield: n(5, 'Mountain'), hand: ['Lab Bolt', 'Lab Bolt'] }]);
    const [b1, b2] = s.t.players[1].zones.hand.filter((i) => s.label(i) === 'Lab Bolt'); const es = bf(s, 'Esper Sentinel'), oz = bf(s, 'Ozolith, the Shattered Spire'); s.land('Plains'); s.show('Plains played'); s.will(/Provisioner — choose one/, /Treasure/, 0); R(s, 'landfall resolved'); treasures(s);
    T(s, 0, es); s.use(oz, act(s, oz), 0, { pay: n(2, 'Forest') }); s.show('Ozolith activated'); R(s, 'Ozolith resolved'); chars(s, es);
    turnTo(s, 9); s.show("Opp's turn 9"); T(s, 1, 'p0'); s.put(b1, 1, {}, { pay: ['Mountain'] }); s.show('Bolt 1 cast'); stack(s); prio(s); if (s.snap.stack.priority !== 1) to(s, 1);
    T(s, 1, es); s.put(b2, 1, {}, { pay: ['Mountain'] }); s.show('Bolt 2 cast'); stack(s); lands(s, 1); hold(s, 1); R(s, 'Bolt 2 resolved'); zone(s, 'graveyard'); stack(s);
    s.will(/pay/i, true, 1); R(s, 'Sentinel trigger resolved'); lands(s, 1); zone(s, 'hand'); R(s, 'Bolt 1 resolved'); lives(s); zone(s, 'hand');
  },
  'R6-030'() {
    const s = S('R6-030', [{ battlefield: ['Lab Bear', 'Lab Dragon', ...n(12, 'Forest')], hand: ['Thickest in the Thicket'], graveyard: ['Increasing Savagery'], library: ['Lab Elf', 'Lab Relic', 'Lab Shrine'] }, { battlefield: ['Lab Dragon', 'Plains'], hand: ['Swords to Plowshares'] }], 12);
    const be = bf(s, 'Lab Bear'), sv = s.findAny('Increasing Savagery', 0); cl(s, sv, 0, { alt: 'flashback' }); T(s, 0, be); s.put(sv, 0, { alt: 'flashback' }, { from: 'graveyard', pay: n(7, 'Forest') }); s.show('Savagery cast'); lands(s); R(s, 'Savagery resolved'); chars(s, be); zone(s, 'exile'); zone(s, 'graveyard');
    s.put('Thickest in the Thicket', 0, {}, { pay: n(5, 'Forest') }); T(s, 0, be); R(s, 'Thicket resolved'); R(s, 'its trigger resolved'); chars(s, be);
    walk(s, 12, 'end'); s.show('end step'); stack(s); to(s, 1); T(s, 1, be); s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); R(s, 'Swords resolved'); lives(s); zone(s, 'exile'); R(s, 'end step trigger resolved'); zone(s, 'hand'); lives(s);
  },
  'R6-031'() {
    const s = S('R6-031', [{ battlefield: ['Etali, Primal Storm', 'Ojer Kaslem, Deepest Growth // Temple of Cultivation'], library: ['Overlord of the Boilerbilges', 'Forest', 'Lab Bear', 'Mountain', 'Lab Dragon', 'Lab Elf', ...n(5, 'Swamp')] }, { battlefield: ['Lab Bear'], library: ['Lab Bolt'] }]);
    const et = bf(s, 'Etali, Primal Storm'), ka = bf(s, 'Ojer Kaslem, Deepest Growth'), ob = bf(s, 'Lab Bear', 1), ov = s.findAny('Overlord of the Boilerbilges', 0), bolt = s.findAny('Lab Bolt', 1);
    atk(s, [et, ka]); s.show('attack'); const want = [ov, bolt];
    s.will(/cast|without paying/i, (q) => { if (q.kind === 'may') return true; if (q.kind === 'choose_option') { const w = want.find((x) => q.options.some((o) => o.includes(s.label(x)))); want.splice(want.indexOf(w), 1); return Math.max(0, q.options.findIndex((o) => w && o.includes(s.label(w)))); } if (q.kind === 'choose_objects' && q.max > 1) return want.splice(0).filter((x) => q.among.includes(x)); const g = want.find((x) => (q.among ?? []).includes(x)); if (g) want.splice(want.indexOf(g), 1); return g ? [g] : []; }, 0, true);
    s.will(/target(?!:)/i, obj(s, 'p1'), 0, true); R(s, 'Etali trigger resolved'); drop(s, /without paying/); zones(s, 'exile'); stack(s); R(s, 'top resolved'); lives(s); R(s, 'next resolved'); chars(s, bf(s, 'Overlord of the Boilerbilges')); drain(s, 'next resolved'); lives(s); zones(s, 'graveyard'); lib(s, 0, 6);
    drop(s, /target/); s.will(/assign|divide|damage/i, (q) => { if (q.kind === 'divide') { s.note(`parts: ${q.parts.map((p) => p.label).join(' | ')}, answering 2 to the Bear and 4 to Opp`); return q.parts.map((p) => (/Bear/.test(p.label) ? 2 : 4)); } return q.kind === 'choose_option' ? 0 : q.kind === 'may' ? true : []; }, 0, true); damage(s, [[ob, ka]]); stack(s); drop(s, /divide/);
    s.will(/creature|land|put/i, (q) => (q.kind === 'dig' ? { top: q.fit.filter((i) => ['Lab Dragon', 'Forest'].includes(s.label(i))), away: q.cards.filter((i) => !['Lab Dragon', 'Forest'].includes(s.label(i))) } : q.kind === 'may' ? true : (q.among ?? []).filter((i) => ['Lab Dragon', 'Forest'].includes(s.label(i))).slice(0, q.max)), 0, true); drain(s, 'Kaslem trigger resolved'); lib(s, 0, 4); chars(s, bf(s, 'Lab Dragon'), bf(s, 'Forest')); main2(s); lives(s); zones(s, 'graveyard');
  },
  'R6-032'() {
    const s = S('R6-032', [{ battlefield: ["Ugin's Mastery", 'Lab Dragon', ...n(3, 'Forest'), 'Mountain'], hand: ['Nantuko Vigilante'], library: ['Lab Bolt'] }, {}, { battlefield: ['Sol Ring'] }, {}]); noBlock(s);
    const vi = s.findAny('Nantuko Vigilante', 0), lb = s.findAny('Lab Bolt', 0), dr = bf(s, 'Lab Dragon'), um = bf(s, "Ugin's Mastery"); cl(s, vi, 0, { faceDown: 'morph' }); s.put(vi, 0, { faceDown: 'morph' }, { pay: n(3, 'Forest') }); s.show('Vigilante cast face down'); stack(s); R(s, 'Mastery trigger resolved'); chars(s, lb); seenBy(s, lb, 0); seenBy(s, lb, 1); R(s, 'Vigilante resolved'); chars(s, vi);
    tried(s, 'turn the manifested Lab Bolt face up, paying with the Mountain', () => acts(s, { kind: 'turn_face_up', seat: 0, iid: lb, pay: { sources: s.sources(['Mountain'], 0) } }, 'turns the manifested card face up'));
    s.will(/face up|face-down|turn/i, (q) => (q.kind === 'may' ? true : [vi]), 0, true); atk(s, [dr], 1); s.show('attack'); s.will(/target(?!:)/i, obj(s, 'Sol Ring'), 0); s.rules.unshift(s.rules.pop()); R(s, 'Mastery attack trigger resolved'); chars(s, vi, lb); if (s.snap.stack.items.length) R(s, 'Vigilante trigger resolved'); zones(s, 'graveyard'); damage(s); main2(s);
  },
  'R6-032b'() {
    const s = S('R6-032b', [{ battlefield: ["Ugin's Mastery", 'Lab Dragon', ...n(3, 'Forest'), 'Mountain'], hand: ['Nantuko Vigilante'], library: ['Lab Bolt'] }, {}, { battlefield: ['Sol Ring'] }, {}]);
    const vi = s.findAny('Nantuko Vigilante', 0), lb = s.findAny('Lab Bolt', 0); s.note('runner: R6-032 once more up to the cast, this time with the plain cast action instead of the stage\'s put');
    acts(s, { kind: 'cast', seat: 0, iid: vi, info: { faceDown: 'morph' }, pay: { sources: s.sources(n(3, 'Forest'), 0) } }, 'casts Nantuko Vigilante face down for {3}'); s.show('Vigilante cast face down'); stack(s); drain(s, 'top resolved'); chars(s, vi, lb);
  },
  'R6-033'() {
    const s = S('R6-033', [{ battlefield: ['Old Gnawbone', 'Hellkite Charger', ...n(7, 'Mountain')] }, {}]); noBlock(s);
    const og = bf(s, 'Old Gnawbone'), hc = bf(s, 'Hellkite Charger');
    for (const k of [1, 2, 3]) { atk(s, [og, hc]); s.show(`combat ${k}: attack`); s.will(/pay/i, k < 3, 0); R(s, 'Charger trigger resolved'); lands(s); treasures(s); damage(s); drain(s, 'Gnawbone trigger resolved'); treasures(s); lives(s); prio(s); }
    main2(s); s.show('main 2'); chars(s, og, hc); treasures(s); lives(s);
  },
  'R6-034'() {
    const s = S('R6-034', [{ battlefield: ['Elemental Bond', 'Lab Bear', 'Lab Dragon', ...n(3, 'Mountain'), ...n(5, 'Forest')], hand: ['Pyrewood Gearhulk', 'Lab Bear'], library: ['Lab Elf', 'Lab Relic'] }, { battlefield: ['Spore Frog'] }]);
    const [b1, b2] = [bf(s, 'Lab Bear'), s.find('Lab Bear', 0, 'hand')], dr = bf(s, 'Lab Dragon'), pg = s.findAny('Pyrewood Gearhulk', 0), fr = bf(s, 'Spore Frog', 1);
    s.put(pg, 0, {}, { pay: [...n(3, 'Mountain'), ...n(3, 'Forest')] }); R(s, 'Gearhulk resolved'); stack(s); drain(s, 'trigger resolved'); zone(s, 'hand'); chars(s, pg, b1, dr);
    tried(s, 'attack with Gearhulk too', () => s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [b1, dr, pg].map((iid) => ({ iid, defender: 1 })) }, 'attacks Opp with the Bear, the Dragon and Gearhulk')); prio(s);
    atk(s, [b1, dr]); s.show('attack'); s.block([]); prio(s); to(s, 1); s.use(fr, act(s, fr), 1, { pay: [] }); s.show('Frog sacrificed'); R(s, 'Frog ability resolved'); lower(s, 1); damage(s); main2(s); chars(s, b1, dr);
    s.put(b2, 0, {}, { pay: n(2, 'Forest') }); R(s, 'second Bear resolved'); stack(s); chars(s, b2); zone(s, 'hand');
  },
  'R6-035'() {
    const s = S('R6-035', [{ battlefield: ['Ilharg, the Raze-Boar'], hand: ['Overlord of the Boilerbilges'], library: n(5, 'Swamp') }, { battlefield: ['Lab Dragon'] }, {}]);
    const il = bf(s, 'Ilharg, the Raze-Boar'), ov = s.findAny('Overlord of the Boilerbilges', 0), dr = bf(s, 'Lab Dragon', 1); atk(s, [il], 1); s.show('attack');
    s.will(/target(?!:)/i, obj(s, 'p2'), 0); s.will(/attack|which player|defend/i, (q) => (q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /Cara/.test(o))) : q.among?.includes('p2') ? ['p2'] : q.among?.includes(ov) ? [ov] : q.kind === 'may' ? true : []), 0, true); s.will(/hand|creature card/i, (q) => (q.kind === 'may' ? true : [ov]), 0);
    R(s, 'Ilharg trigger resolved'); drop(s, /attack/); chars(s, ov); s.note(`attack on record: ${JSON.stringify(s.snap.overlay.combat?.attackers?.map((x) => ({ who: s.name(x.iid), at: who(s, x.defender) })))}`); stack(s); R(s, 'Overlord trigger resolved'); lives(s); s.will(/attack .*which creatures/i, () => [], undefined, true);
    s.will(/assign|divide/i, (q) => (q.kind === 'divide' ? q.parts.map((p) => (/Dragon/.test(p.label) ? 6 : 0)) : 0), 0, true); s.block([[dr, il]]); s.show('blocks'); s.will(/library|third/i, (q) => (q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : [il]), 0);
    damage(s); stack(s); zones(s, 'graveyard'); drain(s, 'trigger resolved'); lib(s, 0, 5); zones(s, 'graveyard'); lives(s);
    walk(s, 8, 'end'); s.show('end step'); stack(s); drain(s, 'end step trigger resolved'); zone(s, 'hand');
  },
  'R6-036'() {
    const s = S('R6-036', [{ battlefield: ['Felidar Retreat', 'Lab Bear', 'Lab Elf', ...n(2, 'Forest')], hand: ['Lush Portico', 'Lab Bear'], library: ['Lab Bolt'] }, { battlefield: ['Mountain'], hand: ['Lab Bolt'] }]); noBlock(s);
    const b1 = bf(s, 'Lab Bear'), b2 = s.find('Lab Bear', 0, 'hand'), el = bf(s, 'Lab Elf'); order(s, /Felidar/, /Portico|surveil/); s.will(/choose 1|mode/i, /\+1\/\+1 counter/, 0); s.will(/surveil/i, { away: ['Lab Bolt'] }, 0);
    s.land('Lush Portico'); s.show('Portico played'); stack(s); chars(s, bf(s, 'Lush Portico')); R(s, 'surveil resolved'); zone(s, 'graveyard'); stack(s);
    to(s, 1); T(s, 1, el); s.put('Lab Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); lower(s, 1); R(s, 'Bolt resolved'); R(s, 'Retreat trigger resolved'); chars(s, b1); zones(s, 'graveyard');
    atk(s, [b1]); s.show('attack'); damage(s); main2(s); chars(s, b1); s.put(b2, 0, {}, { pay: n(2, 'Forest') }); R(s, 'second Bear resolved'); chars(s, b2); lands(s);
  },
  'R6-037'() {
    const s = S('R6-037', [{ battlefield: ['Raph & Mikey, Troublemakers'], library: ['Forest', 'Lab Bolt', 'Raphael, Tag Team Tough', 'Mountain', 'Lab Dragon', ...n(10, 'Swamp')] }, {}]); noBlock(s);
    const rm = bf(s, 'Raph & Mikey, Troublemakers'), ra = s.findAny('Raphael, Tag Team Tough', 0); atk(s, [rm]); s.show('combat 1: attack'); R(s, 'trigger resolved'); const rec = () => s.note(`attack on record: ${JSON.stringify(s.snap.overlay.combat?.attackers?.map((x) => ({ who: s.name(x.iid), at: who(s, x.defender) })))}`); rec(); chars(s, ra); lib(s, 0, 3); damage(s); drain(s, 'Raphael trigger resolved'); chars(s, rm, ra); prio(s);
    s.note('try in combat 2: Raph & Mikey and Raphael both attack'); const keep = s.t; const ok = atk(s, [rm, ra]); s.note(`accepted: ${ok}`); if (ok) { s.t = keep; s.note('runner: put back as before this try'); }
    if (s.snap?.pending) { s.act({ kind: 'cancel', seat: 0 }, 'cancels'); } atk(s, [rm]); s.show('combat 2: attack'); R(s, 'trigger resolved'); rec(); chars(s, ra, bf(s, 'Lab Dragon')); lib(s, 0, 3); damage(s); drain(s, 'trigger resolved'); prio(s); main2(s); s.show('main 2'); lives(s);
  },
  'R6-038'() {
    const s = S('R6-038', [{ battlefield: ['The Soul Stone', 'Tomik, Izzet Sparkmage', 'Lab Bear', ...n(6, 'Swamp'), 'Mountain'], hand: ['Lab Bolt'], graveyard: ['Torbran, Thane of Red Fell', 'Lab Elf'] }, {}]); noBlock(s);
    const st = bf(s, 'The Soul Stone'), be = bf(s, 'Lab Bear'), to0 = bf(s, 'Tomik, Izzet Sparkmage'), tb = s.findAny('Torbran, Thane of Red Fell', 0); s.abilities(st);
    s.will(/exile/i, obj(s, be), 0); s.use(st, act(s, st), 0, { pay: [...n(6, 'Swamp'), 'Mountain'] }); s.show('Stone activated'); zone(s, 'exile'); lands(s); R(s, 'Stone ability resolved'); s.note(`Stone on record: ${JSON.stringify({ counters: s.t.cards[st].counters, chosen: s.t.cards[st].chosen })}`); drop(s, /exile/);
    T(s, 0, tb); walk(s, 10, 'upkeep'); s.show('your upkeep, turn 10'); stack(s); drain(s, 'Stone trigger resolved'); chars(s, tb); zone(s, 'hand'); s.to('main1'); prio(s); zone(s, 'hand');
    T(s, 0, 'p1'); s.put('Lab Bolt', 0, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); stack(s); while (s.snap.stack.items.length) { R(s, 'one resolved'); lives(s); } chars(s, to0);
    tried(s, 'attack with Torbran too', () => s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [to0, tb].map((iid) => ({ iid, defender: 1 })) }, 'attacks Opp with Tomik and Torbran')); atk(s, [to0]); s.show('attack'); damage(s); main2(s); lives(s);
  },
  'R6-039'() {
    const s = S('R6-039', [{ battlefield: ['Turntimber Sower', 'Akki Ember-Keeper', 'Lab Bear', ...n(3, 'Forest'), 'Mountain'], hand: ['Badgermole Cub'], graveyard: ['Mountain'] }, {}, {}]);
    const [a, b, c] = perms(s, 'Forest'), so = bf(s, 'Turntimber Sower'), ak = bf(s, 'Akki Ember-Keeper'), gm = s.find('Mountain', 0, 'graveyard'); s.note(`Forest A = ${a}, B = ${b}, C = ${c}; Mountain in the graveyard = ${gm}`);
    s.act({ kind: 'cast', seat: 0, iid: s.findAny('Badgermole Cub', 0), pay: { sources: [{ iid: a, index: mana(s, a) }, { iid: bf(s, 'Mountain'), index: mana(s, bf(s, 'Mountain')) }] } }, 'casts Badgermole Cub with Forest A and the Mountain'); s.replies(); s.show('Cub cast'); T(s, 0, c); s.will(/earthbend/i, obj(s, c), 0); R(s, 'Cub resolved'); const cu = bf(s, 'Badgermole Cub'); drain(s, 'earthbend resolved'); drop(s, /earthbend|target/); chars(s, c);
    T(s, 0, gm); s.will(/sacrifice/i, obj(s, c, ak, cu), 0); s.act({ kind: 'activate', seat: 0, iid: so, index: act(s, so), pay: { sources: [{ iid: b, index: mana(s, b) }] } }, 'activates Turntimber Sower with Forest B'); s.replies(); s.show('Sower activated'); stack(s); zone(s, 'graveyard');
    drain(s, 'one resolved', () => { zone(s, 'graveyard'); zone(s, 'hand'); }); s.note(`Plants ${perms(s, 'Plant').length}, Spirits ${perms(s, 'Spirit').length}`); s.note(`Forest C (${c}) is in ${s.zoneOf(c)}`); chars(s, c); zone(s, 'hand'); lands(s);
  },
  'R6-040'() {
    const s = S('R6-040', [{ battlefield: ['Hellkite Tyrant', 'Bloodthirster'] }, { battlefield: ['Lab Bear', 'Lab Blade', 'Sol Ring'] }, {}]); noBlock(s, 1); noBlock(s, 2);
    const ty = bf(s, 'Hellkite Tyrant'), bl = bf(s, 'Bloodthirster'), be = bf(s, 'Lab Bear', 1), la = bf(s, 'Lab Blade', 1), sr = bf(s, 'Sol Ring', 1); s.setup({ type: 'attach', seat: 1, iid: la, to: be }); chars(s, be, la);
    atk(s, [ty, bl], 1); s.show('combat 1: attack'); damage(s); stack(s); drain(s, 'trigger resolved'); chars(s, la, sr, be, ty, bl); prio(s);
    const tryAtk = (why, l) => { const keep = s.t; s.note(`try: ${why}`); const ok = atk(s, l); s.note(`the try was ${ok ? 'NOT refused' : 'REFUSED (see above)'}`); if (s.snap?.pending) s.note(`still asked: ${s.snap.pending.text}`); s.t = keep; s.note('runner: the table is put back as it was before this try'); };
    tryAtk('Hellkite Tyrant attacks Cara in combat 2', [[ty, 2]]); tryAtk('Bloodthirster attacks Opp in combat 2', [[bl, 1]]); atk(s, [bl], 2); s.show('combat 2: attack'); damage(s); drain(s, 'trigger resolved'); lives(s); chars(s, ty, bl); prio(s);
    tryAtk('Bloodthirster attacks Opp in combat 3', [[bl, 1]]); tryAtk('Bloodthirster attacks Cara in combat 3', [[bl, 2]]); main2(s); s.show('main 2'); chars(s, la, sr, be); lives(s);
  },
  'R6-041'() {
    const s = S('R6-041', [{ battlefield: ['Tireless Provisioner', ...n(2, 'Forest'), 'Mountain'], hand: ['Gruul Turf', 'Lab Bear'] }, {}]);
    const [a, b] = perms(s, 'Forest'); s.note(`Forest A = ${a}, Forest B = ${b}`); order(s, /^Gruul Turf/, /^Tireless/); s.land('Gruul Turf'); s.show('Turf played'); stack(s); chars(s, bf(s, 'Gruul Turf'));
    s.will(/Provisioner — choose one/, /Treasure/, 0); R(s, 'landfall resolved'); stack(s); s.use(a, mana(s, a), 0, { pay: 'self' }); s.show('Forest A tapped'); floating(s); s.will(/return|land/i, obj(s, a), 0); R(s, 'return trigger resolved'); zone(s, 'hand'); floating(s);
    s.put('Lab Bear', 0, {}, { pay: ['Mountain'] }); s.show('Bear cast'); floating(s); R(s, 'Bear resolved'); lands(s); tried(s, 'play Forest A again', () => playLand(s, a, 'plays Forest A'));
  },
  'R6-042'() {
    const s = S('R6-042', [{ command: ['Galadriel, Light of Valinor'], battlefield: [...n(3, 'Forest'), 'Island'], hand: ['Coiling Oracle', 'Lab Bear'], library: ['Fierce Guardianship', ...n(6, 'Swamp')] }, { battlefield: n(2, 'Island'), hand: ['Counterspell'] }]);
    const ga = commander(s, 'Galadriel, Light of Valinor'), be = s.findAny('Lab Bear', 0); s.put('Coiling Oracle', 0, {}, { pay: ['Forest', 'Island'] }); s.will(/choose 1|choose one|mode/i, /\+1\/\+1 counter/, 0); R(s, 'Oracle resolved'); stack(s); drain(s, 'trigger resolved', () => zone(s, 'hand')); chars(s, ga, bf(s, 'Coiling Oracle'));
    s.put(be, 0, {}, { pay: n(2, 'Forest') }); s.show('Bear cast'); to(s, 1); s.will(/target/i, obj(s, 'Lab Bear'), 1); s.put('Counterspell', 1, {}, { pay: n(2, 'Island') }); s.show('Counterspell cast'); lower(s, 1); to(s, 0); lands(s); alts(s, 'Fierce Guardianship'); s.will(/target/i, obj(s, 'Counterspell'), 0); s.put('Fierce Guardianship', 0, { alt: 'other' }, { pay: [] }); s.show('Guardianship cast');
    R(s, 'Guardianship resolved'); zones(s, 'graveyard'); s.will(/choose 1|choose one|mode/i, /\{G\}\{G\}\{G\}/, 0); R(s, 'next resolved'); chars(s, be); stack(s); drain(s, 'alliance resolved'); floating(s);
  },
  'R6-043'() {
    const s = S('R6-043', [{ battlefield: ['Aerid Konstrari', 'Marketback Walker', ...n(5, 'Forest'), ...n(5, 'Mountain')], library: ['Lab Elf', 'Lab Relic', 'Lab Shrine', 'Lab Blade'] }, { battlefield: [...n(5, 'Mountain'), 'Sol Ring'], hand: ['Vandalblast'] }]);
    const ae = bf(s, 'Aerid Konstrari'), wa = bf(s, 'Marketback Walker'), va = s.findAny('Vandalblast', 1); ctr(s, wa, '+1/+1', 2); token(s, 'Heartwood'); chars(s, ae, wa); turnTo(s, 9); s.show("Opp's turn 9");
    if (s.zoneOf(wa) !== 'battlefield') s.note('runner: Walker is not on the battlefield');
    cl(s, va, 1, { alt: 'overload' }); s.put(va, 1, { alt: 'overload' }, { pay: n(5, 'Mountain') }); s.show('Vandalblast cast'); lands(s, 1); s.note(`its targets: ${JSON.stringify(s.snap.stack.items.at(-1)?.targets)}`); to(s, 0);
    s.use(wa, act(s, wa), 0, { pay: n(4, 'Forest') }); R(s, 'Walker ability resolved'); chars(s, wa); if (s.snap.stack.priority !== 0) to(s, 0); s.use(ae, act(s, ae), 0, { pay: ['Forest', ...n(5, 'Mountain')] }); R(s, 'Aerid ability resolved'); chars(s, ae); s.note(`Heartwoods: ${perms(s, 'Heartwood').length}`);
    R(s, 'Vandalblast resolved'); zones(s, 'graveyard'); stack(s); drain(s, 'trigger resolved'); zone(s, 'hand'); chars(s, ae); chars(s, bf(s, 'Sol Ring', 1));
  },
  'R6-044'() {
    const s = S('R6-044', [{ battlefield: ['Ilharg, the Raze-Boar', 'Mountain'], hand: ['The Warring Triad', 'Lab Bolt'], graveyard: n(7, 'Swamp') }, {}]); noBlock(s);
    const tr = s.findAny('The Warring Triad', 0); atk(s, [bf(s, 'Ilharg, the Raze-Boar')]); s.show('attack'); s.will(/hand|creature card|put/i, (q) => (q.kind === 'may' ? true : [tr]), 0, true); R(s, 'Ilharg trigger resolved'); drop(s, /creature card/); chars(s, tr); s.note(`attack on record: ${JSON.stringify(s.snap.overlay.combat?.attackers?.map((x) => ({ who: s.name(x.iid), at: who(s, x.defender) })))}`);
    damage(s); main2(s); T(s, 0, 'p1'); s.put('Lab Bolt', 0, {}, { pay: ['Mountain'] }); R(s, 'Bolt resolved'); lives(s); zone(s, 'graveyard'); chars(s, tr); walk(s, 8, 'end'); s.show('end step'); stack(s); drain(s, 'end step trigger resolved'); zone(s, 'hand'); chars(s, tr);
  },
  'R6-045'() {
    const s = S('R6-045', [{ battlefield: ['Neriv, Heart of the Storm', 'Bloodthirster', ...n(2, 'Mountain'), ...n(2, 'Plains'), ...n(2, 'Swamp')], hand: ['Aurelia, the Warleader'] }, {}]); noBlock(s);
    const ne = bf(s, 'Neriv, Heart of the Storm'), bl = bf(s, 'Bloodthirster'), au = s.findAny('Aurelia, the Warleader', 0);
    cl(s, au); s.note('runner: the setup lists 5 lands (2 Mountain, 2 Plains, 1 Swamp); a second Swamp was added, so there are 6'); s.put(au, 0, {}, { pay: [...n(2, 'Mountain'), ...n(2, 'Plains'), ...n(2, 'Swamp')] }); s.show('Aurelia cast'); R(s, 'Aurelia resolved'); chars(s, au);
    atk(s, [au, ne, bl]); s.show('combat 1: attack'); stack(s); R(s, 'Aurelia trigger resolved'); chars(s, au, ne, bl); damage(s); stack(s); drain(s, 'Bloodthirster trigger resolved'); chars(s, au, ne, bl); prio(s);
    const keep = s.t; s.note('try in combat 2: Bloodthirster attacks Opp again'); const ok = atk(s, [bl]); s.note(`the try was ${ok ? 'NOT refused' : 'REFUSED (see above)'}`); s.t = keep; s.note('runner: the table is put back as it was before this try');
    atk(s, [au, ne]); s.show('combat 2: attack'); stack(s); s.block([]); adv(s, 'combat_damage'); s.show('after damage'); lives(s); stack(s); chars(s, au, ne, bl); prio(s); atk(s, [au]); s.show('combat 3: attack'); damage(s); drain(s, 'trigger resolved'); prio(s); main2(s); s.show('main 2'); lives(s);
  },
  'R6-046'() {
    const s = S('R6-046', [{ battlefield: ['Gix, Yawgmoth Praetor', 'Satoru, the Infiltrator', ...n(7, 'Swamp')], hand: [...n(3, 'Lab Elf'), 'Swamp'], library: ['Lab Relic', 'Lab Shrine'] }, { library: ['Lab Bear', 'Lightning Bolt', 'Island'] }, { battlefield: ['Lab Dragon'], library: ['Lab Blade', 'Lab Shrine'] }, {}]); noBlock(s, 1);
    const gx = bf(s, 'Gix, Yawgmoth Praetor'), [be, lb, is] = s.t.players[1].zones.library, sw = s.find('Swamp', 0, 'hand'), dr = bf(s, 'Lab Dragon', 2); s.abilities(gx);
    s.will(/discard/i, obj(s, ...n(3, 'Lab Elf')), 0); s.will(/target|opponent/i, (q) => (q.among?.includes('p1') ? ['p1'] : 0), 0); s.use(gx, act(s, gx), 0, { x: 3, pay: n(7, 'Swamp') }); s.show('Gix activated'); zone(s, 'hand'); zone(s, 'graveyard'); lands(s); drop(s, /discard|target/);
    const want = [is, be, lb]; s.will(/target(?!:)/i, obj(s, 'p3'), 0); s.will(/play|cast|without paying/i, (q) => { if (q.kind === 'may') return true; const list = q.among ?? []; if (q.kind === 'choose_objects' && q.max > 1) return want.splice(0).filter((x) => list.includes(x)); const g = want.find((x) => list.includes(x)); if (g) want.splice(want.indexOf(g), 1); return g ? [g] : q.kind === 'choose_option' ? 0 : []; }, 0, true);
    R(s, 'Gix ability resolved'); drop(s, /play/); zones(s, 'exile'); stack(s); chars(s, is, be); drain(s, 'one resolved', () => { lives(s); zone(s, 'hand'); }); chars(s, be); zones(s, 'graveyard'); zones(s, 'exile');
    tried(s, 'play the Swamp from the hand', () => playLand(s, sw, 'plays Swamp'));
    turnTo(s, 10); s.show("Cara's turn 10"); atk(s, [dr], 1); s.show('Dragon attacks Opp'); hold(s, 2); s.will(/pay|life/i, true, 2); s.will(/pay|life/i, (q) => { s.note('runner: this was asked of You'); return true; }, 0); damage(s); stack(s); drain(s, 'Gix trigger resolved'); lives(s); zones(s, 'hand');
  },
  'R6-047'() {
    const s = S('R6-047', [{ battlefield: n(3, 'Island'), hand: ['Kitesail Larcenist'] }, { battlefield: ['Lab Dragon', 'Mountain'], hand: ['Lab Bolt'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Elf'] }]);
    const la = s.findAny('Kitesail Larcenist', 0), dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 2), el = bf(s, 'Lab Elf', 3); s.put(la, 0, {}, { pay: n(3, 'Island') }); s.will(/target|choose/i, (q) => { const g = (q.among ?? []).filter((i) => [dr, be, el].includes(i)); return q.max > 1 ? g : g.slice(0, 1); }, 0, true);
    R(s, 'Larcenist resolved'); stack(s); R(s, 'trigger resolved'); drop(s, /target\|choose/); chars(s, dr, be, el, la); const k = s.behaviourOf(s.t.cards[dr].defId).faces[0].abilities.length; to(s, 1);
    s.note('Opp taps and sacrifices the Dragon for {R}'); for (const index of [k, 0]) if (s.zoneOf(dr) === 'battlefield') s.act({ kind: 'activate', seat: 1, iid: dr, index, color: 'R', pay: { sources: [] } }, `activates ability #${index} of Lab Dragon for {R}`); s.replies(); s.show('Dragon sacrificed'); floating(s); zone(s, 'graveyard', 1);
    s.will(/target/i, obj(s, la), 1); s.put('Lab Bolt', 1, {}, { pay: [] }); s.show('Bolt cast'); floating(s); stack(s); s.will(/pay|ward/i, true, 1); R(s, 'ward resolved'); lands(s, 1); stack(s); R(s, 'Bolt resolved'); zones(s, 'graveyard'); chars(s, be, el, dr); s.settle(); s.show('end');
  },
  'R6-048'() {
    const s = S('R6-048', [{ battlefield: ['Birgi, God of Storytelling // Harnfel, Horn of Bounty', ...n(2, 'Mountain')], hand: ['Talisman of Indulgence', 'Lab Bolt', 'Lab Bolt'] }, {}, {}]);
    s.put('Talisman of Indulgence', 0, {}, { pay: n(2, 'Mountain') }); s.show('Talisman cast'); stack(s); R(s, 'Birgi trigger resolved'); floating(s); R(s, 'Talisman resolved'); floating(s); const ta = bf(s, 'Talisman of Indulgence'); s.abilities(ta);
    s.use(ta, has(s, ta, /damage/i), 0, { pay: 'self', color: 'B' }); s.show('Talisman tapped'); floating(s); lives(s); prio(s); s.to('beginning_of_combat'); s.show('beginning of combat'); prio(s); floating(s);
    T(s, 0, 'p1'); s.put('Lab Bolt', 0, {}, { pay: [] }); s.show('Bolt 1 cast'); floating(s); R(s, 'Birgi trigger resolved'); floating(s); R(s, 'Bolt 1 resolved'); lives(s); main2(s); s.show('main 2'); floating(s);
    T(s, 0, 'p1'); s.put('Lab Bolt', 0, {}, { pay: [] }); s.show('Bolt 2 cast'); floating(s); R(s, 'Birgi trigger resolved'); R(s, 'Bolt 2 resolved'); lives(s); floating(s); walk(s, 8, 'end'); floating(s); turnTo(s, 9); s.show("Opp's turn 9"); floating(s); lives(s);
  },
  'R6-049'() {
    const s = S('R6-049', [{ battlefield: n(5, 'Forest'), hand: ['Scute Swarm', 'Jungle Basin'] }, {}]);
    const fs = perms(s, 'Forest'); s.note(`Forests 1 to 5: ${fs.join(', ')}`); s.act({ kind: 'cast', seat: 0, iid: s.findAny('Scute Swarm', 0), pay: { sources: fs.slice(0, 3).map((iid) => ({ iid, index: mana(s, iid) })) } }, 'casts Scute Swarm with Forests 1 to 3'); s.replies(); R(s, 'Swarm resolved');
    order(s, /Scute/, /Basin/); s.land('Jungle Basin'); s.show('Basin played'); stack(s); chars(s, bf(s, 'Jungle Basin')); s.will(/return|forest|sacrifice/i, (q) => { s.note(`offered: ${(q.among ?? []).map((i) => `${i}${s.t.cards[i]?.tapped ? ' (tapped)' : ' (untapped)'}`).join(', ') || JSON.stringify(q.options ?? q.kind)}`); return q.kind === 'may' || q.kind === 'pay' ? true : q.among ? [fs[3]] : Math.max(0, (q.options ?? []).findIndex((o) => /return/i.test(o))); }, 0, true);
    R(s, 'Basin trigger resolved'); zone(s, 'hand'); stack(s); R(s, 'Swarm trigger resolved'); for (const i of s.t.players[0].zones.battlefield.filter((x) => s.chars(x)?.isToken)) { chars(s, i); s.abilities(i); } s.note(`Forest 4 (${fs[3]}) is in ${s.zoneOf(fs[3])}`); tried(s, 'play Forest 4 again', () => playLand(s, fs[3], 'plays Forest 4'));
  },
  'R6-050'() {
    const s = S('R6-050', [{ battlefield: ['Szarel, Genesis Shepherd', 'Soul of Windgrace', ...n(2, 'Forest'), 'Mountain'], hand: ['Springbloom Druid'], library: ['Swamp'] }, { graveyard: ['Island'] }, {}, {}]); noBlock(s);
    const sw = bf(s, 'Soul of Windgrace'), mt = bf(s, 'Mountain'), isl = s.findAny('Island', 1); s.put('Springbloom Druid', 0, {}, { pay: [...n(2, 'Forest'), 'Mountain'] }); R(s, 'Druid resolved');
    s.will(/sacrifice/i, (q) => (q.kind === 'may' ? true : obj(s, mt)(q)), 0, true); s.will(/search|basic/i, (q) => { const f = q.among.find((i) => s.label(i) === 'Forest'), w = q.among.find((i) => s.label(i) === 'Swamp'); return [f, w]; }, 0); s.will(/target(?!:)/i, obj(s, sw), 0); R(s, 'Druid trigger resolved'); lands(s); stack(s); drop(s, /sacrifice/); drain(s, 'Szarel trigger resolved'); chars(s, sw);
    atk(s, [sw], 1); s.show('attack'); s.will(/land|graveyard/i, (q) => (q.kind === 'may' ? true : obj(s, isl)(q)), 0, true); R(s, 'Soul trigger resolved'); drop(s, /land/); chars(s, isl); damage(s); main2(s); lives(s); zone(s, 'graveyard');
    playLand(s, mt, 'plays Mountain from the graveyard'); s.show('Mountain played'); chars(s, mt);
  },
  'R6-051'() {
    const s = S('R6-051', [{ battlefield: ['Omnath, Locus of Rage'], hand: ['Reliquary Tower', ...n(8, 'Swamp')] }, { battlefield: [...n(2, 'Plains'), ...n(2, 'Island'), 'Lab Bear'], hand: ['Supreme Verdict'] }, {}, {}]);
    s.land('Reliquary Tower'); s.show('Tower played'); R(s, 'landfall resolved'); chars(s, bf(s, 'Elemental')); turnTo(s, 9); s.show("Opp's turn 9"); s.note(`cards in your hand: ${s.t.players[0].zones.hand.length}`);
    s.put('Supreme Verdict', 1, {}, { pay: [...n(2, 'Plains'), ...n(2, 'Island')] }); s.show('Verdict cast'); T(s, 0, 'p1'); T(s, 0, 'p2'); R(s, 'Verdict resolved'); zones(s, 'graveyard'); stack(s); drain(s, 'trigger resolved', () => lives(s));
  },
  'R6-052'() {
    const s = S('R6-052', [{ battlefield: ['Jeering Instigator', ...n(5, 'Mountain')], hand: ['Showstopping Surprise'] }, { battlefield: ['Lab Bear', 'Lab Dragon'] }]); noBlock(s);
    const ji = facedown(s, 'Jeering Instigator'), dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 1); s.setup({ type: 'tap', seat: 1, iids: [dr], tapped: true }); s.show('start'); chars(s, ji);
    T(s, 0, ji); s.put('Showstopping Surprise', 0, {}, { pay: n(5, 'Mountain') }); s.show('Surprise cast'); T(s, 0, dr); R(s, 'Surprise resolved'); chars(s, ji, be, dr); zones(s, 'graveyard'); stack(s); drain(s, 'Instigator trigger resolved'); chars(s, dr);
    atk(s, [dr, ji]); s.show('attack'); damage(s); main2(s); lives(s); turnTo(s, 9); s.show("Opp's turn 9"); chars(s, dr);
  },
  'R6-053'() {
    const s = S('R6-053', [{ battlefield: ['Marwyn, the Nurturer', 'The Earth Crystal', ...n(5, 'Forest')], hand: ['Turntimber Sower'] }, {}]);
    const ma = bf(s, 'Marwyn, the Nurturer'), cr = bf(s, 'The Earth Crystal'), so = s.findAny('Turntimber Sower', 0); cl(s, so); s.put(so, 0, {}, { pay: n(2, 'Forest') }); s.show('Sower cast'); lands(s); R(s, 'Sower resolved'); drain(s, 'Marwyn trigger resolved'); chars(s, ma, so);
    s.use(ma, mana(s, ma), 0, { pay: 'self' }); s.show('Marwyn tapped'); floating(s); stack(s);
    drop(s, /divide|target\(/); T(s, 0, ma, so); s.will(/divide/i, { divide: [1, 1] }, 0); s.use(cr, act(s, cr), 0, { pay: n(3, 'Forest') }); s.show('Crystal activated'); floating(s); lands(s); R(s, 'Crystal resolved'); chars(s, ma, so);
  },
  'R6-054'() {
    const s = S('R6-054', [{ battlefield: ['Reckless Fireweaver', 'Lab Bear', ...n(6, 'Mountain')], hand: ['Spiteful Banditry', 'Lab Bolt', 'Lab Bolt'] }, { battlefield: ['Lab Bear', 'Lab Elf', 'Turntimber Sower', ...n(2, 'Forest')], hand: ['Lab Bear'] }]);
    const sb = s.findAny('Spiteful Banditry', 0), so = bf(s, 'Turntimber Sower', 1), ob = s.find('Lab Bear', 1, 'hand'); s.put(sb, 0, { x: 2 }, { pay: n(4, 'Mountain') }); s.show('Banditry cast'); lands(s); R(s, 'Banditry resolved'); drain(s, 'trigger resolved', () => { lives(s); treasures(s); }); zones(s, 'graveyard'); chars(s, bf(s, 'Reckless Fireweaver'), so);
    T(s, 0, so); s.put('Lab Bolt', 0, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); R(s, 'Bolt resolved'); stack(s); drain(s, 'trigger resolved'); lives(s); treasures(s); zones(s, 'graveyard');
    turnTo(s, 9); s.show("Opp's turn 9"); s.put(ob, 1, {}, { pay: n(2, 'Forest') }); R(s, 'Bear resolved'); to(s, 0); T(s, 0, ob); s.put('Lab Bolt', 0, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); R(s, 'Bolt resolved'); stack(s); drain(s, 'trigger resolved', () => { lives(s); treasures(s); });
  },
  'R6-055'() {
    const s = S('R6-055', [{ battlefield: ['Captain Kirk, Boldly Going', 'Starship Enterprise', 'Lab Bear'], hand: ['Risa'], library: ['Lab Elf', 'Plains', ...n(4, 'Swamp'), ...n(6, 'Island')] }, {}, {}, {}]); for (const k of [1, 2]) noBlock(s, k);
    const ki = bf(s, 'Captain Kirk, Boldly Going'), en = bf(s, 'Starship Enterprise'), be = bf(s, 'Lab Bear'); ctr(s, en, 'charge', 10); chars(s, en); s.abilities(en); s.will(/station|tap/i, obj(s, be), 0); s.use(en, kw(s, en, 'station'), 0, { pay: [] }); s.show('station activated'); R(s, 'station resolved'); chars(s, en); drop(s, /station/);
    s.land('Risa'); s.show('Risa played'); chars(s, bf(s, 'Risa')); stack(s); drain(s, 'trigger resolved', () => lives(s)); chars(s, en);
    s.will(/search|find|graveyard|basic/i, (q) => (q.kind === 'may' ? true : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /library/i.test(o))) : (q.among ?? []).filter((i) => s.label(i) === 'Plains').slice(0, 1)), 0, true); atk(s, [[en, 1], [ki, 2]]); s.show('attack'); R(s, 'Kirk trigger resolved'); zone(s, 'hand'); drop(s, /search/); damage(s); drain(s, 'Enterprise trigger resolved'); lives(s); s.note(`cards in your hand: ${s.t.players[0].zones.hand.length}`); chars(s, ki, en);
  },
  'R6-056'() {
    const s = S('R6-056', [{ battlefield: ['Zendikar Resurgent', 'Rashmi, Eternities Crafter', 'Mountain', 'Forest'], hand: ['Bloodbraid Elf'], library: ['Lab Bear', 'Forest', 'Island', 'Mountain', 'Omnath, Locus of Rage', 'Lab Bolt', ...n(5, 'Swamp')] }, {}]);
    const mo = bf(s, 'Mountain'), fo = bf(s, 'Forest'), bb = s.findAny('Bloodbraid Elf', 0); s.use(mo, mana(s, mo), 0, { pay: 'self' }); s.show('Mountain tapped'); floating(s); stack(s); s.use(fo, mana(s, fo), 0, { pay: 'self' }); floating(s); stack(s);
    order(s, /cascade|Bloodbraid/i, /Zendikar|draw/i, /Rashmi/); s.put(bb, 0, {}, { pay: [] }); s.show('Bloodbraid Elf cast'); floating(s); stack(s);
    s.will(/target(?!:)/i, obj(s, 'p1'), 0); s.will(/cast|without paying|cascade/i, (q) => (q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : q.kind === 'dig' ? { top: q.fit.slice(0, 1), away: q.cards.filter((i) => i !== q.fit[0]) } : q.among.slice(0, 1)), 0, true); R(s, 'Rashmi trigger resolved'); stack(s); zone(s, 'hand'); drain(s, 'next resolved', () => { zone(s, 'hand'); lives(s); stack(s); }); lib(s, 0, 4); chars(s, bb, bf(s, 'Lab Bear')); zone(s, 'exile'); zone(s, 'graveyard');
  },
});
