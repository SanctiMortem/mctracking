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

const r008 = (floated) => {
    const s = S(floated ? 'R6-008b (the same scene, the two lands tapped for mana before the Expertise resolves)' : 'R6-008', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Lab Bear', 'Myth Unbound', 'Swamp', ...n(7, 'Forest')], hand: ["Rishkar's Expertise", 'Solidarity of Heroes'], library: ['Lab Elf', 'Lab Relic', 'Lab Shrine', 'Lab Blade', 'Lab Bear'] }, { battlefield: ['Swamp', 'Mountain'], hand: ['Terminate'] }, {}]);
    const sk = commander(s, 'Skullbriar, the Walking Grave', 2), b = bf(s, 'Lab Bear'); ctr(s, sk, '+1/+1', 3); ctr(s, b, '+1/+1', 1); chars(s, sk, b);
    s.put("Rishkar's Expertise", 0, {}, { pay: n(6, 'Forest') }); s.show('Expertise cast');
    s.will(/cast|without paying/i, (q) => (q.kind === 'may' ? true : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /Solidarity/.test(o))) : obj(s, 'Solidarity of Heroes')(q)), 0); T(s, 0, sk, b); s.will(/pay|\{1\}\{G\}/i, true, 0);
    if (floated) { for (const l of [bf(s, 'Swamp'), perms(s, 'Forest').find((i) => !s.t.cards[i].tapped)]) s.use(l, mana(s, l), 0, { pay: 'self' }); floating(s); }
    R(s, 'Expertise resolved'); floating(s); zone(s, 'hand'); lands(s); stack(s); chars(s, sk, b); if (s.snap.stack.items.length) R(s, 'Solidarity resolved'); chars(s, sk, b); drop(s, /pay|cast/);
    turnTo(s, 9); if (s.t.step !== 'main1') adv(s, 'main1'); zone(s, 'hand'); s.will(/command zone/i, true, 0); T(s, 1, sk); s.put('Terminate', 1, {}, { pay: ['Swamp', 'Mountain'] }); s.show('Terminate cast'); R(s, 'Terminate resolved'); zone(s, 'command'); zone(s, 'graveyard'); stack(s); if (s.snap.stack.items.length) R(s, 'trigger resolved'); zone(s, 'hand'); s.settle();
    turnTo(s, 11); if (s.t.step !== 'main1') adv(s, 'main1'); s.show('your turn 11'); cl(s, sk); s.put(sk, 0, {}, { from: 'command', pay: ['Swamp', ...n(3, 'Forest')] }); s.show('Skullbriar cast'); lands(s); R(s, 'Skullbriar resolved'); chars(s, sk);
};
play({
  'R6-001'() {
    const s = S('R6-001', [{ battlefield: ['Scythecat Cub', ...n(6, 'Forest')], hand: ['Oracle of Mul Daya'], library: ['Evolving Wilds', 'Forest', 'Plains', 'Lab Bear', 'Swamp'] }, {}, {}]);
    const cub = bf(s, 'Scythecat Cub'), [wilds, forest, plains] = s.t.players[0].zones.library;
    cl(s, 'Oracle of Mul Daya'); topSeen(s); s.put('Oracle of Mul Daya', 0, {}, { pay: n(4, 'Forest') }); R(s, 'Oracle resolved'); topSeen(s); lands(s);
    const or = bf(s, 'Oracle of Mul Daya');
    T(s, 0, cub); playLand(s, wilds, 'plays Evolving Wilds from the library'); R(s, 'landfall 1 resolved'); chars(s, cub); topSeen(s);
    T(s, 0, cub); playLand(s, forest, 'plays Forest from the library'); R(s, 'landfall 2 resolved'); chars(s, cub); topSeen(s);
    tried(s, 'play the Plains on top', () => playLand(s, plains, 'plays Plains from the library')); lib(s, 0, 3);
    s.will(/search|basic/i, ['Swamp'], 0); T(s, 0, or); s.use(wilds, act(s, wilds), 0); R(s, 'Wilds resolved'); chars(s, bf(s, 'Swamp')); if (s.snap.stack.items.length) R(s, 'landfall 3 resolved'); chars(s, cub, or);
  },
  'R6-002'() {
    const s = S('R6-002', [{ battlefield: [...n(3, 'Swamp'), ...n(2, 'Mountain')], hand: ['Hunted Bonebrute'] }, { battlefield: n(3, 'Mountain'), hand: ['Lab Bolt'] }]);
    const b = s.findAny('Hunted Bonebrute', 0); cl(s, b, 0, { faceDown: 'disguise' });
    s.put(b, 0, { faceDown: 'disguise' }, { pay: ['Swamp', 'Mountain', 'Mountain'] }); s.show('cast face down'); seenBy(s, b, 1); R(s, 'resolved'); chars(s, b); seenBy(s, b, 1); lands(s);
    to(s, 1); T(s, 1, b); s.put('Lab Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); lower(s, 1);
    s.will(/pay|ward/i, true, 1); hold(s, 0); R(s, 'ward resolved'); lands(s, 1); prio(s); if (s.snap.stack.priority !== 0) to(s, 0);
    acts(s, { kind: 'turn_face_up', seat: 0, iid: b, pay: { sources: s.sources(['Swamp', 'Swamp'], 0) } }, 'turns Bonebrute face up, 2 Swamps'); s.show('face up'); chars(s, b); stack(s); prio(s); seenBy(s, b, 1); lower(s, 0);
    R(s, 'Bolt resolved'); s.settle(); s.show('stack empty'); lives(s); zones(s, 'graveyard'); s.note(`Dog tokens of Opp: ${perms(s, 'Dog', 1).length}`);
  },
  'R6-003'() {
    const s = S('R6-003', [{ battlefield: ['Smaug, Wicked Worm', 'Lab Bear', 'Elspeth, Storm Slayer', ...n(5, 'Mountain')], hand: ['Great Train Heist'] }, {}]); noBlock(s);
    token(s, 'Treasure', 2); const el = bf(s, 'Elspeth, Storm Slayer'), sm = bf(s, 'Smaug, Wicked Worm'), be = bf(s, 'Lab Bear');
    ctr(s, el, 'loyalty', 5 - (s.t.cards[el].counters.loyalty ?? 0)); s.abilities('Elspeth, Storm Slayer');
    const loy = [0, 1, 2].map((k) => s.behaviourOf(s.t.cards[el].defId).faces[0].abilities.map((a, i) => (a.kind === 'activated' ? i : -1)).filter((i) => i >= 0)[k]); 
    s.use(el, loy[1], 0, { pay: [] }); R(s, "Elspeth's 0 resolved"); chars(s, sm, be, el);
    atk(s, [sm, be]); s.show('attack'); prio(s);
    s.put('Great Train Heist', 0, {}, { pay: [...n(5, 'Mountain'), 'Treasure:R', 'Treasure:R'], modes: [0, 1, 2] }); s.show('Heist cast'); lands(s); floating(s); stack(s);
    R(s, 'top resolved'); lives(s); zone(s, 'hand'); if (s.snap.stack.items.length) R(s, 'Heist resolved'); chars(s, sm, be);
    hold(s, 0); damage(s); s.note(`Treasures: ${perms(s, 'Treasure').length}`); while (s.snap.stack.items.length) R(s, 'one trigger resolved'); lower(s, 0); s.note(`Treasures: ${perms(s, 'Treasure').map((i) => (s.t.cards[i].tapped ? 'tapped' : 'untapped')).join(', ')}`); prio(s);
    atk(s, [sm, be]); s.show('second attack'); chars(s, sm, be); damage(s); s.settle(); s.show('triggers resolved'); s.note(`Treasures: ${perms(s, 'Treasure').map((i) => (s.t.cards[i].tapped ? 'tapped' : 'untapped')).join(', ')}`); lives(s); main2(s); chars(s, el);
    tried(s, "a second loyalty ability this turn (Elspeth's +1)", () => s.use(el, loy[0], 0, { pay: [] }));
  },
  'R6-004'() {
    const s = S('R6-004', [{ battlefield: ['Winding Constrictor', 'Lab Bear', ...n(4, 'Forest'), ...n(2, 'Swamp')], hand: ['Solidarity of Heroes'] }, {}, { battlefield: ['Lab Bear'] }]);
    const wc = bf(s, 'Winding Constrictor'), b = bf(s, 'Lab Bear'), cb = bf(s, 'Lab Bear', 2); ctr(s, b, '+1/+1', 3); ctr(s, cb, '+1/+1', 2); chars(s, wc, b, cb); cl(s, 'Solidarity of Heroes');
    T(s, 0, b, wc, cb); s.put('Solidarity of Heroes', 0, {}, { pay: [...n(4, 'Forest'), ...n(2, 'Swamp')] }); s.show('Solidarity cast'); lands(s); floating(s); R(s, 'resolved'); chars(s, wc, b, cb);
  },
  'R6-005'() {
    const s = S('R6-005', [{ battlefield: ['Grenzo, Havoc Raiser', 'Professional Face-Breaker', 'Lab Bear', ...n(4, 'Mountain')], library: ['Mountain'] }, { battlefield: ['Lab Dragon'], library: ['Forest', 'Lab Bear', 'Swamp'] }]); noBlock(s);
    const [forest, bear] = s.t.players[1].zones.library, mt = s.t.players[0].zones.library[0], fb = bf(s, 'Professional Face-Breaker'), dr = bf(s, 'Lab Dragon', 1);
    atk(s, ['Grenzo, Havoc Raiser', 'Professional Face-Breaker', 'Lab Bear'].map((x) => bf(s, x)));
    const modes = ['exile', 'exile', 'goad']; s.will(/choose 1|choose one|mode/i, (q) => { const m = modes.shift(); const k = q.options.findIndex((o) => new RegExp(m, 'i').test(o)); return q.kind === 'choose_modes' ? [String(k)] : k; }, 0, true); T(s, 0, dr);
    hold(s, 0); damage(s); stack(s); while (s.snap.stack.items.length) { R(s, 'one trigger resolved'); zones(s, 'exile'); } lower(s, 0); main2(s); s.show('main 2');
    s.note(`Forest is in ${s.zoneOf(forest)}, face down ${!!s.t.cards[forest].faceDown}; Lab Bear is in ${s.zoneOf(bear)}, face down ${!!s.t.cards[bear].faceDown}`); seenBy(s, forest, 1);
    tried(s, "play Opp's Forest", () => playLand(s, forest, "plays Opp's Forest from exile"));
    s.put(bear, 0, {}, { from: 'exile', pay: n(2, 'Mountain') }); s.show("Opp's Lab Bear cast"); lands(s); R(s, 'Bear resolved'); chars(s, bear);
    s.will(/sacrifice/i, ['Treasure'], 0); s.use(fb, act(s, fb), 0, { pay: [] }); R(s, 'Face-Breaker ability resolved'); zone(s, 'exile'); playLand(s, mt, 'plays the exiled Mountain'); s.show('Mountain played');
    turnTo(s, 9); s.show("Opp's turn 9"); mustAttack(s, 1, dr);
  },
  'R6-006'() {
    const s = S('R6-006', [{ battlefield: ['Terror of the Peaks', ...n(2, 'Forest'), ...n(5, 'Mountain')], hand: ['Vaultborn Tyrant'], library: ['Lab Elf', 'Lab Bear', 'Lab Relic'] }, { battlefield: ['Mountain', ...n(2, 'Swamp')], hand: ['Lab Bolt', 'Infernal Grasp'] }]);
    const te = bf(s, 'Terror of the Peaks'), ty = s.findAny('Vaultborn Tyrant', 0); s.will(/target(?!:)/i, obj(s, 'p1'), 0, true);
    s.put(ty, 0, {}, { pay: [...n(5, 'Mountain'), ...n(2, 'Forest')] }); R(s, 'Tyrant resolved'); stack(s); hold(s, 0);
    to(s, 1); T(s, 1, te); s.will(/life/i, true, 1); cl(s, 'Lab Bolt', 1); s.put('Lab Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); lives(s); R(s, 'Bolt resolved'); chars(s, te); lives(s);
    if (s.snap.stack.priority !== 1) to(s, 1); drop(s, /life/); T(s, 1, ty); s.put('Infernal Grasp', 1, {}, { pay: n(2, 'Swamp') }); s.show('Grasp cast'); lives(s); R(s, 'Grasp resolved'); lives(s); stack(s);
    for (let i = 0; i < 12 && s.snap.stack.items.length; i++) { R(s, 'one resolved'); lives(s); zone(s, 'hand'); } lower(s, 0, 1); for (const i of perms(s, 'Vaultborn Tyrant')) chars(s, i); zones(s, 'graveyard'); zone(s, 'hand');
  },
  'R6-007'() {
    const s = S('R6-007', [{ battlefield: ['Traveling Chocobo', 'Scythecat Cub', ...n(3, 'Forest'), ...n(4, 'Mountain')], hand: ['The Endstone'], library: ['Forest', 'Mountain', 'Birds of Paradise', 'Swamp', 'Lab Bear'] }, {}]);
    s.setup({ type: 'life', seat: 0, delta: -7 }); lives(s); const cub = bf(s, 'Scythecat Cub'), fo = s.t.players[0].zones.library[0], birds = s.findAny('Birds of Paradise', 0);
    s.put('The Endstone', 0, {}, { pay: [...n(3, 'Forest'), ...n(4, 'Mountain')] }); s.show('Endstone cast'); R(s, 'Endstone resolved'); zone(s, 'hand');
    T(s, 0, cub); T(s, 0, cub); playLand(s, fo, 'plays Forest from the library'); s.show('Forest played'); stack(s); while (s.snap.stack.items.length) { R(s, 'one resolved'); chars(s, cub); zone(s, 'hand'); } lib(s, 0, 4);
    s.put(birds, 0, {}, { from: 'library', pay: ['Forest'] }); s.show('Birds cast'); while (s.snap.stack.items.length) { R(s, 'one resolved'); zone(s, 'hand'); } lib(s, 0, 4);
    walk(s, 8, 'end'); s.show('end step'); stack(s); while (s.snap.stack.items.length) R(s, 'end step trigger resolved'); lives(s);
  },
  'R6-008'() { r008(false); },
  'R6-008b'() { r008(true); },
  'R6-009'() {
    const s = S('R6-009', [{ command: ['Captain Howler, Sea Scourge'], battlefield: ['Matzalantli, the Great Door // The Core', ...n(4, 'Mountain'), ...n(4, 'Island')], hand: ['Snort', 'Lab Bear', 'Forest', 'Sol Ring', 'Impact Tremors'] }, {}, { hand: n(7, 'Swamp') }]); noBlock(s, 2);
    const ho = commander(s, 'Captain Howler, Sea Scourge'), mz = bf(s, 'The Core'); s.abilities(mz); const tr = has(s, mz, /transform/i);
    tried(s, 'transform Matzalantli', () => s.use(mz, tr, 0, { pay: n(4, 'Island') })); lands(s);
    s.put('Snort', 0, {}, { pay: n(4, 'Mountain') }); s.show('Snort cast'); s.will(/discard/i, true, 0); s.will(/discard/i, true, 1); s.will(/discard/i, false, 2); T(s, 0, ho);
    R(s, 'Snort resolved'); zones(s, 'hand'); lives(s); zone(s, 'graveyard'); stack(s); R(s, 'Howler trigger resolved'); chars(s, ho);
    s.use(mz, tr, 0, { pay: n(4, 'Island') }); s.show('transform on the stack'); R(s, 'transformed'); chars(s, mz);
    atk(s, [ho], 2); s.show('attack'); damage(s); s.settle(); s.show('trigger resolved'); lives(s); zone(s, 'hand');
  },
  'R6-010'() {
    const s = S('R6-010', [{ battlefield: ['Augur of Autumn', 'Silverback Elder', 'Lab Bear', 'The Earth Crystal', ...n(8, 'Forest')], library: ['Lab Bear', 'Lab Dragon', 'Swamp', 'Sol Ring', 'Lab Elf', 'Cultivate', 'Mountain'] }, {}]);
    const top = s.t.players[0].zones.library[0], mt = s.findAny('Mountain', 0, 'library'), b = bf(s, 'Lab Bear'), cr = bf(s, 'The Earth Crystal');
    offered(s, top); tried(s, 'cast the Lab Bear on top of the library', () => s.put(top, 0, {}, { from: 'library', pay: ['Forest'] })); stack(s); lib(s, 0, 3);
    T(s, 0, b); s.use(cr, act(s, cr), 0, { pay: n(6, 'Forest') }); s.show('Crystal activated'); R(s, 'Crystal resolved'); chars(s, b);
    offered(s, top); drop(s, /choose 1/); cl(s, top); s.will(/choose 1|choose one|mode/i, /top five|look at/i, 0); s.put(top, 0, {}, { from: 'library', pay: ['Forest'] }); s.show('Bear cast'); s.will(/land|top|put/i, ['Swamp'], 0); R(s, 'Elder trigger resolved'); lib(s, 0, 3); chars(s, bf(s, 'Swamp')); R(s, 'Bear resolved');
    playLand(s, mt, 'plays Mountain from the library'); s.show('Mountain played'); lib(s, 0, 3);
  },
  'R6-011'() {
    const s = S('R6-011', [{ battlefield: [...n(5, 'Forest'), 'Scavenger Grounds'], hand: ['Emerald Medallion', 'Claws of Gix', 'Arid Archway', 'Lab Bear'], library: ['Lab Dragon'] }, {}]);
    const sg = bf(s, 'Scavenger Grounds'); cl(s, 'Emerald Medallion'); s.put('Emerald Medallion', 0, {}, { pay: n(2, 'Forest') }); R(s, 'Medallion resolved');
    cl(s, 'Claws of Gix'); s.put('Claws of Gix', 0, {}, { pay: [] }); s.show('Claws cast'); R(s, 'Claws resolved'); const cg = bf(s, 'Claws of Gix');
    hold(s, 0); s.land('Arid Archway'); s.show('Archway played'); stack(s); prio(s); const aa = bf(s, 'Arid Archway');
    s.will(/sacrifice/i, obj(s, aa), 0); s.use(cg, act(s, cg), 0, { pay: ['Scavenger Grounds'] }); s.show('Claws activated'); R(s, 'Claws ability resolved'); lives(s); stack(s);
    s.will(/return|land/i, obj(s, sg), 0); s.will(/surveil|graveyard|top/i, { away: ['Lab Dragon'] }, 0); R(s, 'Archway trigger resolved'); zone(s, 'hand'); zone(s, 'graveyard'); lib(s, 0, 2); lower(s, 0);
    cl(s, 'Lab Bear'); s.put('Lab Bear', 0, {}, { pay: ['Forest'] }); R(s, 'Bear resolved'); tried(s, 'play Scavenger Grounds again', () => playLand(s, sg, 'plays Scavenger Grounds')); lands(s);
  },
  'R6-012'() {
    const s = S('R6-012', [{ command: ['Arcades, the Strategist'], battlefield: ['Wall of Frost', 'Forest', ...n(2, 'Island'), ...n(2, 'Plains')], hand: ['The Pride of Hull Clade', 'Fierce Guardianship'], library: ['Lab Elf', 'Lab Relic', 'Lab Shrine', 'Lab Blade', 'Lab Bear', 'Lab Dragon', 'Sol Ring'] }, { battlefield: ['Lab Bear', ...n(2, 'Island')], hand: ['Counterspell'] }, {}, {}]);
    const ar = commander(s, 'Arcades, the Strategist'), wall = bf(s, 'Wall of Frost'), ob = bf(s, 'Lab Bear', 1), pr = s.findAny('The Pride of Hull Clade', 0); ctr(s, ob, '+1/+1', 6); chars(s, ar, ob);
    cl(s, pr); s.put(pr, 0, {}, { pay: ['Forest'] }); s.show('Pride cast'); hold(s, 0); to(s, 1); T(s, 1, pr, 'The Pride of Hull Clade'); s.rules.at(-1).say = obj(s, 'The Pride of Hull Clade'); s.put('Counterspell', 1, {}, { pay: n(2, 'Island') }); s.show('Counterspell cast');
    to(s, 0); alts(s, 'Fierce Guardianship'); T(s, 0, 'Counterspell'); s.put('Fierce Guardianship', 0, { alt: 'other' }, { pay: [] }); s.show('Guardianship cast'); lower(s, 0, 1); R(s, 'Guardianship resolved'); if (s.snap.stack.items.length) R(s, 'next resolved'); while (s.snap.stack.items.length) R(s, 'one more resolved'); zone(s, 'hand'); zones(s, 'graveyard');
    T(s, 0, ar); s.use(pr, act(s, pr), 0, { pay: [...n(2, 'Island'), ...n(2, 'Plains')] }); R(s, "Pride's ability resolved"); chars(s, ar);
    tried(s, 'attack with The Pride of Hull Clade', () => s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: pr, defender: 1 }] }, 'attacks Opp with The Pride of Hull Clade')); prio(s);
    atk(s, [ar], 1); s.show('attack'); damage(s); while (s.snap.stack.items.length) R(s, 'trigger resolved'); zone(s, 'hand');
    s.will(/discard/i, (q) => q.among.slice(0, q.min), undefined, true); turnTo(s, 9); if (s.t.step !== 'main1') adv(s, 'main1'); s.show("Opp's turn 9"); atk(s, [ob], 0); s.show('Bear attacks'); s.block([[wall, ob]]); s.show('blocks'); s.settle(); adv(s, 'main2'); s.settle(); s.show('after damage'); chars(s, ob); lives(s); zones(s, 'graveyard');
    turnTo(s, 13); s.show("Opp's turn 13"); chars(s, ob);
  },
  'R6-013'() {
    // (Rewritten 2026-12-28: the script leaned on the "Deal combat damage" button, which the game no longer has, to stop here. You hold every priority, so each damage step is a stop.)
    const s = S('R6-013', [{ battlefield: ['Kolodin, Triumph Caster', 'Cid, Freeflier Pilot', ...n(4, 'Mountain'), ...n(4, 'Plains')], hand: ["Smuggler's Copter", 'Embercleave'], graveyard: ['Sol Ring', 'Swiftfoot Boots'] }, { battlefield: ['Lab Bear'] }, {}, {}]);
    const ko = bf(s, 'Kolodin, Triumph Caster'), cid = bf(s, 'Cid, Freeflier Pilot'), ob = bf(s, 'Lab Bear', 1);
    cl(s, "Smuggler's Copter"); s.put("Smuggler's Copter", 0, {}, { pay: ['Plains'] }); s.show('Copter cast'); R(s, 'Copter resolved'); if (s.snap.stack.items.length) R(s, 'Kolodin trigger resolved'); const co = bf(s, "Smuggler's Copter"); chars(s, co);
    s.will(/draw/i, false, 0); atk(s, [cid, ko, co], 1); s.show('attack'); R(s, 'Copter trigger resolved'); prio(s);
    cl(s, 'Embercleave'); T(s, 0, cid); s.put('Embercleave', 0, {}, { pay: n(2, 'Mountain') }); s.show('Embercleave cast'); lands(s); R(s, 'Embercleave resolved'); if (s.snap.stack.items.length) R(s, 'its trigger resolved'); chars(s, cid, bf(s, 'Embercleave')); prio(s);
    for (const a of [cid, co]) if (s.t.step === 'declare_attackers') tried(s, `Opp blocks ${s.name(a)} with Lab Bear`, () => s.block([[ob, a]]));
    if (s.t.step === 'declare_attackers') s.block([[ob, ko]]); s.show('blocks'); prio(s); s.stays(0); for (const k of [1, 2]) { s.toDamage(); s.show(`after damage step ${k}`); lives(s); } prio(s); s.act({ kind: 'hold', seat: 0, on: false }, 'lowers the hand'); s.settle(); main2(s); s.show('main 2'); chars(s, ko); zones(s, 'graveyard');
    const em = bf(s, 'Embercleave'); s.will(/target|equip/i, obj(s, ko), 0); tried(s, 'equip Embercleave to Kolodin with 2 lands', () => s.use(em, kw(s, em, 'equip'), 0, { pay: n(2, 'Plains') }));
    if (!s.snap.stack.items.length) { drop(s, /target\|equip/); s.will(/target|equip/i, obj(s, ko), 0); s.use(em, kw(s, em, 'equip'), 0, { pay: n(3, 'Plains') }); } s.show('equip activated'); lands(s); R(s, 'equipped'); chars(s, ko, cid);
    T(s, 0, 'Swiftfoot Boots'); tried(s, "Cid's ability on Swiftfoot Boots", () => s.use(cid, act(s, cid), 0, { pay: n(2, 'Mountain') })); zone(s, 'graveyard');
  },
  'R6-014'() {
    const s = S('R6-014', [{ battlefield: ['Lab Bear', ...n(2, 'Forest'), ...n(5, 'Swamp'), 'Mountain'], hand: ['Mutagen Man, Living Ooze', 'Blasphemous Act'] }, { battlefield: ['Lab Bear', 'Lab Bear', 'Lab Dragon', 'Lab Elf'] }]);
    const mm = s.findAny('Mutagen Man, Living Ooze', 0); cl(s, mm, 0, { x: 3 }); s.put(mm, 0, { x: 3 }, { pay: [...n(2, 'Forest'), ...n(3, 'Swamp')] }); R(s, 'Mutagen Man resolved'); if (s.snap.stack.items.length) R(s, 'trigger resolved');
    const tk = s.t.players[0].zones.battlefield.filter((i) => /Mutagen$/.test(s.name(i))); s.note(`Mutagen tokens: ${tk.length}`); if (tk[0]) s.abilities(tk[0]);
    for (const k of [0, 1]) { T(s, 0, mm); s.use(tk[k], act(s, tk[k]), 0, { pay: [] }); s.show(`Mutagen ${k + 1} activated`); R(s, 'resolved'); chars(s, mm); }
    lands(s); cl(s, 'Blasphemous Act'); s.put('Blasphemous Act', 0, {}, { pay: ['Mountain', ...n(2, 'Swamp')] }); s.show('Act cast');
    T(s, 0, mm); tried(s, 'the third Mutagen with the Act on the stack', () => s.use(tk[2], act(s, tk[2]), 0, { pay: [] })); drop(s, /target/);
    R(s, 'Act resolved'); zones(s, 'graveyard'); tried(s, 'the third Mutagen again', () => s.use(tk[2], act(s, tk[2]), 0, { pay: [] })); s.show('end');
  },
  'R6-015'() {
    const s = S('R6-015', [{ command: ['Kitt Kanto, Mayhem Diva'], battlefield: ['Lab Bear', 'Sol Ring', ...n(2, 'Plains'), ...n(3, 'Mountain'), ...n(3, 'Forest')], hand: ['Everything Comes to Dust', 'Flawless Maneuver'] }, { battlefield: ['Lab Bear', 'Lab Dragon', 'Llanowar Elves', 'Sol Ring', 'Impact Tremors', 'Mountain'], hand: ['Lab Bolt'] }]);
    const ki = commander(s, 'Kitt Kanto, Mayhem Diva'), be = bf(s, 'Lab Bear');
    s.setup({ type: 'token_create', seat: 0, def: { id: 'tok-citizen', name: 'Citizen', typeLine: 'Token Creature — Citizen', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: ['G', 'W'], power: '1', toughness: '1' }, count: 1 }); s.show('start');
    cl(s, 'Everything Comes to Dust'); s.will(/convoke/i, obj(s, ki, be), 0); s.put('Everything Comes to Dust', 0, {}, { pay: [...n(2, 'Plains'), ...n(3, 'Mountain'), ...n(3, 'Forest')] }); s.show('Dust cast'); lands(s); floating(s);
    hold(s, 0); to(s, 1); T(s, 1, be); s.put('Lab Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); lower(s, 1); to(s, 0); alts(s, 'Flawless Maneuver'); s.put('Flawless Maneuver', 0, { alt: 'other' }, { pay: [] }); s.show('Maneuver cast');
    R(s, 'Maneuver resolved'); R(s, 'Bolt resolved'); chars(s, be); lower(s, 0); R(s, 'Dust resolved'); zones(s, 'exile'); zones(s, 'graveyard');
  },
  'R6-016'() {
    const s = S('R6-016', [{ battlefield: ['Satyr Enchanter', ...n(5, 'Forest'), ...n(3, 'Plains')], hand: ['Rite of Harmony', 'Destiny Spinner'], library: ['Lab Elf', 'Lab Relic', 'Lab Shrine', 'Lab Blade', 'Lab Bear'] }, {}]);
    const ri = s.findAny('Rite of Harmony', 0); cl(s, ri); s.put(ri, 0, {}, { pay: ['Forest', 'Plains'] }); s.show('Rite cast'); R(s, 'Rite resolved'); zone(s, 'graveyard'); zone(s, 'hand');
    cl(s, ri, 0, { alt: 'flashback' }); s.put(ri, 0, { alt: 'flashback' }, { from: 'graveyard', pay: [...n(2, 'Forest'), ...n(2, 'Plains')] }); s.show('Rite flashed back'); R(s, 'Rite resolved'); zone(s, 'exile'); zone(s, 'hand');
    tried(s, 'cast Rite from exile', () => s.put(ri, 0, { alt: 'flashback' }, { from: 'exile', pay: [] }));
    s.put('Destiny Spinner', 0, {}, { pay: n(2, 'Forest') }); s.show('Spinner cast'); stack(s); while (s.snap.stack.items.length) { R(s, 'one resolved'); zone(s, 'hand'); } lands(s);
  },
  'R6-017'() {
    const s = S('R6-017', [{ battlefield: ['Goreclaw, Terror of Qal Sisma', 'Lab Bear', 'The Earth Crystal', ...n(8, 'Forest')], hand: ['Questing Beast'] }, {}]); noBlock(s);
    const go = bf(s, 'Goreclaw, Terror of Qal Sisma'), be = bf(s, 'Lab Bear'), cr = bf(s, 'The Earth Crystal'), qb = s.findAny('Questing Beast', 0);
    cl(s, qb); s.put(qb, 0, {}, { pay: n(2, 'Forest') }); s.show('Beast cast'); lands(s); R(s, 'Beast resolved');
    T(s, 0, be, go); s.will(/divide|distribut/i, { divide: [1, 1] }, 0); s.use(cr, act(s, cr), 0, { pay: n(6, 'Forest') }); s.show('Crystal activated'); R(s, 'Crystal resolved'); chars(s, be, go);
    atk(s, [go, be, qb]); s.show('attack'); R(s, 'Goreclaw trigger resolved'); chars(s, go, be, qb); damage(s); s.settle(); lives(s); chars(s, go, be, qb);
  },
  'R6-018'() {
    const s = S('R6-018', [{ command: ['Marisi, Breaker of the Coil'], battlefield: ['Bothersome Quasit'], hand: ['Flawless Maneuver'] }, { battlefield: ['Lab Bear', 'Lab Elf', 'Lab Dragon'] }]);
    const ma = commander(s, 'Marisi, Breaker of the Coil'), qu = bf(s, 'Bothersome Quasit'), [b, e, d] = ['Lab Bear', 'Lab Elf', 'Lab Dragon'].map((x) => bf(s, x, 1));
    hold(s, 0); s.to('beginning_of_combat'); prio(s); alts(s, 'Flawless Maneuver'); T(s, 0, d); s.put('Flawless Maneuver', 0, { alt: 'other' }, { pay: [] }); s.show('Maneuver cast'); R(s, 'top resolved'); chars(s, d); R(s, 'next resolved'); chars(s, ma, qu); lower(s, 0);
    atk(s, [ma, qu]); s.show('attack'); tried(s, 'Opp blocks Marisi with Lab Dragon', () => s.block([[d, ma]])); if (s.t.step === 'declare_attackers') tried(s, 'Opp blocks Quasit with Lab Bear alone', () => s.block([[b, qu]])); if (s.t.step === 'declare_attackers') s.block([[b, ma]]); s.show('blocks'); prio(s);
    hold(s, 0); if (s.t.step === 'declare_blockers') adv(s, 'main2'); s.show('after damage'); lives(s); stack(s); while (s.snap.stack.items.length) R(s, 'trigger resolved'); lower(s, 0); chars(s, d, e); zones(s, 'graveyard');
    turnTo(s, 9); mustAttack(s, 1, d, e);
  },
  'R6-019'() {
    const s = S('R6-019', [{ battlefield: ['Oketra the True', 'Lab Elf', ...n(2, 'Swamp'), ...n(6, 'Plains')], hand: ['Valki, God of Lies // Tibalt, Cosmic Impostor', 'The Capitoline Triad'], graveyard: ['The Great Henge', 'The Endstone', 'Ozai, the Phoenix King', 'Goreclaw, Terror of Qal Sisma', 'The Earth Crystal', 'Smaug, Wicked Worm'] }, { hand: ['Lab Bear', 'Lab Dragon'] }, { hand: ['Llanowar Elves'] }]); noBlock(s);
    const ok = bf(s, 'Oketra the True'), va = s.findAny('Valki, God of Lies', 0), tr = s.findAny('The Capitoline Triad', 0);
    s.put(va, 0, {}, { pay: n(2, 'Swamp') }); R(s, 'Valki resolved'); s.will(/Opp|exile|Lab Bear/i, (q) => { const g = (q.among ?? []).find((i) => s.label(i) === 'Lab Bear') ?? (q.among ?? []).find((i) => s.label(i) === 'Llanowar Elves'); return g ? [g] : true; }, 0, true); if (s.snap.stack.items.length) R(s, 'Valki trigger resolved'); drop(s, /Lab Bear/); zones(s, 'hand'); zones(s, 'exile');
    cl(s, tr); s.put(tr, 0, {}, { pay: n(4, 'Plains') }); R(s, 'Triad resolved'); lands(s);
    s.abilities(va); s.will(/exiled|copy|choose/i, ['Lab Bear'], 0); s.use(va, act(s, va), 0, { x: 2, pay: n(2, 'Plains') }); R(s, 'Valki ability resolved'); drop(s, /exiled/); s.note('Valki now:'); chars(s, va); s.abilities(va); zones(s, 'exile');
    s.abilities(tr); const four = ['The Great Henge', 'The Endstone', 'Ozai, the Phoenix King', 'Goreclaw, Terror of Qal Sisma'];
    s.will(/exile/i, obj(s, ...four), 0); tried(s, 'Triad: exile those four', () => s.use(tr, act(s, tr), 0, { pay: [] })); zone(s, 'graveyard'); stack(s); drop(s, /exile/);
    if (!s.snap.stack.items.length) { s.will(/exile/i, obj(s, ...four, 'The Earth Crystal'), 0); s.use(tr, act(s, tr), 0, { pay: [] }); } s.show('Triad activated'); R(s, 'emblem'); zone(s, 'graveyard'); chars(s, va, ok, bf(s, 'Lab Elf'), tr);
    atk(s, [ok], 1); s.show('attack'); damage(s, [], 2); s.settle(); main2(s); lives(s);
  },
  'R6-020'() {
    const s = S('R6-020', [{ battlefield: n(9, 'Swamp'), hand: ['Haunting Voyage', 'Bojuka Bog'], graveyard: ['Llanowar Elves', 'Lab Elf', 'Realmwalker', 'Lab Bear'] }, {}, { graveyard: ['Lab Bolt', 'Lab Dragon'] }]);
    const hv = s.findAny('Haunting Voyage', 0); s.abilities(hv); s.use(hv, kw(s, hv, 'foretell'), 0, { zone: 'hand', pay: n(2, 'Swamp') }); s.show('foretold'); lands(s); zone(s, 'exile'); seenBy(s, hv, 0); seenBy(s, hv, 1); stack(s);
    s.will(/Bojuka Bog|target/i, ['p2'], 0); s.land('Bojuka Bog'); s.show('Bog played'); R(s, 'Bog trigger resolved'); zones(s, 'graveyard'); zones(s, 'exile');
    alts(s, hv); tried(s, 'cast the foretold Voyage this turn', () => s.put(hv, 0, { alt: 'foretell' }, { from: 'exile', pay: n(7, 'Swamp') })); lands(s);
    turnTo(s, 11); if (s.t.step !== 'main1') adv(s, 'main1'); s.show('your turn 11'); alts(s, hv); cl(s, hv, 0, { alt: 'foretell' });
    s.put(hv, 0, { alt: 'foretell' }, { from: 'exile', pay: ['Bojuka Bog', ...n(6, 'Swamp')] }); s.show('Voyage cast'); lands(s);
    const ty = ['Elf', 'Bear']; s.will(/creature type/i, (q) => { const t = ty.shift(); s.note(`answering ${t}; Realmwalker is in ${s.zoneOf(s.findAny('Realmwalker', 0))}`); return q.kind === 'choose_option' ? Math.max(0, q.options.indexOf(t)) : [t]; }, 0, true);
    R(s, 'Voyage resolved'); zone(s, 'graveyard'); const rw = bf(s, 'Realmwalker'); if (rw) { chars(s, rw); s.note(`Realmwalker's choice on record: ${JSON.stringify(s.t.cards[rw].chosen)}`); }
  },
  'R6-021'() {
    const s = S('R6-021', [{ command: ['Voja, Jaws of the Conclave'], battlefield: [...n(2, 'Forest'), ...n(2, 'Mountain')], hand: ['Realmwalker', 'Deflecting Swat'], library: ['Llanowar Elves', 'Nightpack Ambusher', 'Forest', 'Swamp'] }, { battlefield: ['Mountain'], hand: ['Lab Bolt'] }]); noBlock(s);
    const vo = commander(s, 'Voja, Jaws of the Conclave'), rw = s.findAny('Realmwalker', 0), le = s.findAny('Llanowar Elves', 0), na = s.findAny('Nightpack Ambusher', 0);
    s.put(rw, 0, {}, { pay: ['Forest', ...n(2, 'Mountain')] }); s.will(/creature type/i, (q) => { s.note(`Realmwalker is in ${s.zoneOf(rw) ?? 'no zone (on the stack)'} while this is asked`); return q.kind === 'choose_option' ? Math.max(0, q.options.indexOf('Elf')) : ['Elf']; }, 0); R(s, 'Realmwalker resolved');
    s.put(le, 0, {}, { from: 'library', pay: ['Forest'] }); s.show('Elves cast'); R(s, 'Elves resolved'); lib(s, 0, 3); offered(s, na); tried(s, 'cast Nightpack Ambusher from the top (its cost not the question: paid with nothing)', () => s.put(na, 0, {}, { from: 'library', pay: 'self' })); lib(s, 0, 3); stack(s);
    hold(s, 0); to(s, 1); T(s, 1, rw); s.put('Lab Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); lower(s, 1); to(s, 0); alts(s, 'Deflecting Swat'); T(s, 0, 'Lab Bolt'); s.put('Deflecting Swat', 0, { alt: 'other' }, { pay: [] }); s.show('Swat cast');
    s.will(/new target|target/i, (q) => (q.among ? obj(s, 'p1')(q) : q.kind === 'may' ? true : 0), 0, true); R(s, 'Swat resolved'); drop(s, /new target/); R(s, 'Bolt resolved'); lives(s); chars(s, rw); lower(s, 0);
    atk(s, [vo]); s.show('attack'); R(s, 'Voja trigger resolved'); chars(s, vo, rw, le); zone(s, 'hand'); damage(s); lives(s);
  },
  'R6-022'() {
    const s = S('R6-022', [{ battlefield: ['Fynn, the Fangbearer', ...n(6, 'Forest')], hand: ['Champion of Lambholt', 'Lab Bear', 'Llanowar Elves', 'Force of Vigor', 'Cultivate', 'Sol Ring'] }, { battlefield: ['Lab Bear', 'Lab Dragon', 'Sol Ring', 'Impact Tremors'] }]);
    const fy = bf(s, 'Fynn, the Fangbearer'), ob = bf(s, 'Lab Bear', 1), od = bf(s, 'Lab Dragon', 1), osr = bf(s, 'Sol Ring', 1), oit = bf(s, 'Impact Tremors', 1), fv = s.findAny('Force of Vigor', 0);
    s.put('Champion of Lambholt', 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show('Champion resolved'); const ch = bf(s, 'Champion of Lambholt'); s.put('Lab Bear', 0, {}, { pay: n(2, 'Forest') }); s.settle(); chars(s, ch); s.put('Llanowar Elves', 0, {}, { pay: ['Forest'] }); s.settle(); s.show('Elves resolved'); chars(s, ch);
    atk(s, [fy]); s.show('attack'); tried(s, 'Opp blocks Fynn with Lab Bear', () => s.block([[ob, fy]]));
    if (s.t.step === 'declare_attackers') { const keep = s.t; s.note('runner: a look at Lab Dragon as the blocker, taken back afterwards'); s.block([[od, fy]]); prio(s); s.t = keep; s.note('taken back'); }
    damage(s); s.settle(); main2(s); s.show('main 2'); s.note(`Opp poison: ${JSON.stringify(s.t.players[1].poison ?? s.t.players[1].counters)}`);
    alts(s, fv); s.will(/exile/i, ['Cultivate'], 0); T(s, 0, osr, oit); tried(s, 'Force of Vigor exiling Cultivate, on your own turn', () => s.put(fv, 0, { alt: 'other' }, { pay: [] })); drop(s, /exile|target/); s.show('after the try'); lands(s);
    walk(s, 9, 'upkeep'); hold(s, 0); to(s, 0); alts(s, fv); s.will(/exile/i, ['Cultivate'], 0); T(s, 0, osr, oit); s.put(fv, 0, { alt: 'other' }, { pay: [] }); s.show('Force cast'); zone(s, 'exile'); lower(s, 0); R(s, 'Force resolved'); zones(s, 'graveyard'); zones(s, 'exile');
  },
  'R6-023'() {
    const s = S('R6-023', [{ battlefield: ['Eladamri, Korvecdal', 'Lab Elf', ...n(8, 'Forest')], hand: ['Llanowar Elves', 'The Great Henge'], library: ['Lab Dragon', 'Forest', 'Lab Bear', 'Swamp'] }, {}, {}]);
    const el = bf(s, 'Eladamri, Korvecdal'), bear = s.findAny('Lab Bear', 0, 'library'), le = s.findAny('Llanowar Elves', 0);
    s.put(le, 0, {}, { pay: ['Forest'] }); R(s, 'Elves resolved'); cl(s, 'The Great Henge'); s.put('The Great Henge', 0, {}, { pay: n(6, 'Forest') }); R(s, 'Henge resolved'); lands(s); const he = bf(s, 'The Great Henge');
    s.use(he, mana(s, he), 0, { pay: 'self' }); s.show('Henge tapped'); lives(s); floating(s); stack(s); s.abilities(el);
    s.will(/tap/i, obj(s, 'Lab Elf', le), 0); s.use(el, act(s, el), 0, { pay: [] }); s.show('Eladamri activated'); floating(s); s.will(/reveal|hand|top/i, (q) => (q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /top/i.test(o))) : q.kind === 'may' ? true : obj(s, 'Lab Dragon')(q)), 0); R(s, 'ability resolved'); if (s.snap.stack.items.length) R(s, 'Henge trigger resolved'); chars(s, bf(s, 'Lab Dragon')); zone(s, 'hand'); lib(s, 0, 3); floating(s);
    cl(s, bear); s.put(bear, 0, {}, { from: 'library', pay: ['Forest'] }); s.show('Bear cast'); floating(s); R(s, 'Bear resolved'); if (s.snap.stack.items.length) R(s, 'Henge trigger resolved'); chars(s, bear); zone(s, 'hand'); lives(s);
  },
  'R6-024'() {
    const s = S('R6-024', [{ battlefield: ['Lab Bear', ...n(2, 'Swamp'), ...n(2, 'Forest'), ...n(4, 'Plains')], hand: ['Overlord of the Hauntwoods', 'Archpriest of Shadows'], graveyard: ['Lab Dragon'] }, {}]); noBlock(s);
    const ov = s.findAny('Overlord of the Hauntwoods', 0), ap = s.findAny('Archpriest of Shadows', 0), be = bf(s, 'Lab Bear'); alts(s, ov); cl(s, ov, 0, { alt: 'impending' });
    s.put(ov, 0, { alt: 'impending' }, { pay: ['Plains', ...n(2, 'Forest')] }); R(s, 'Overlord resolved'); chars(s, ov); R(s, 'trigger resolved'); chars(s, bf(s, 'Everywhere'));
    T(s, 0, be); s.put(ap, 0, {}, { pay: [...n(2, 'Swamp'), ...n(3, 'Plains')] }); R(s, 'Archpriest resolved'); R(s, 'backup resolved'); chars(s, be, ap);
    T(s, 0, 'Lab Dragon'); atk(s, [be]); s.show('attack'); damage(s); R(s, 'trigger resolved'); lives(s); zone(s, 'graveyard'); s.settle();
    walk(s, 8, 'end'); s.show('end step'); stack(s); while (s.snap.stack.items.length) R(s, 'end step trigger resolved'); chars(s, ov);
  },
  'R6-025'() {
    const s = S('R6-025', [{ battlefield: n(7, 'Forest'), hand: ['Cemetery Prowler', 'Realmwalker', 'Sol Ring'], library: ['Elvish Archdruid', 'Nightpack Ambusher'] }, { graveyard: ['Solemn Simulacrum', 'Lab Bolt'] }]);
    const ad = s.findAny('Elvish Archdruid', 0), na = s.findAny('Nightpack Ambusher', 0), rw = s.findAny('Realmwalker', 0); cl(s, 'Cemetery Prowler'); s.put('Cemetery Prowler', 0, {}, { pay: n(3, 'Forest') }); R(s, 'Prowler resolved'); stack(s); s.will(/exile/i, ['Solemn Simulacrum'], 0); if (s.snap.stack.items.length) R(s, 'trigger resolved'); zones(s, 'exile');
    cl(s, rw); s.will(/creature type/i, (q) => (q.kind === 'choose_option' ? Math.max(0, q.options.indexOf('Elf')) : ['Elf']), 0); s.put(rw, 0, {}, { pay: n(2, 'Forest') }); R(s, 'Realmwalker resolved');
    cl(s, ad); s.put(ad, 0, {}, { from: 'library', pay: n(2, 'Forest') }); s.show('Archdruid cast'); lands(s); R(s, 'Archdruid resolved'); chars(s, rw, bf(s, 'Cemetery Prowler')); lib(s, 0, 2);
    offered(s, na); tried(s, 'cast Nightpack Ambusher from the top (paid by hand)', () => s.put(na, 0, {}, { from: 'library', pay: 'self' })); lib(s, 0, 2); stack(s);
    cl(s, 'Sol Ring'); s.put('Sol Ring', 0, {}, { pay: [] }); R(s, 'Sol Ring resolved'); lands(s);
  },
  'R6-026'() {
    const s = S('R6-026', [{ command: ['Ozai, the Phoenix King'], battlefield: [...n(4, 'Swamp'), ...n(4, 'Mountain')], hand: ['Seize the Day'] }, { battlefield: ['Lab Bear'] }]);
    const oz = s.findAny('Ozai, the Phoenix King', 0), ob = bf(s, 'Lab Bear', 1), sd = s.findAny('Seize the Day', 0); cl(s, oz); s.put(oz, 0, {}, { from: 'command', pay: [...n(2, 'Swamp'), ...n(4, 'Mountain')] }); R(s, 'Ozai resolved'); chars(s, oz); lands(s);
    const cd = () => s.note(`commander damage on record: ${JSON.stringify(s.t.players.map((p) => p.commanderDamage))}; lost: ${s.t.players.map((p) => `${p.name} ${!!p.lost}`).join(', ')}`);
    atk(s, [oz]); s.show('attack 1'); if (s.snap.stack.items.length) R(s, 'firebending resolved'); floating(s); damage(s); main2(s); floating(s); cd();
    T(s, 0, oz); cl(s, sd); s.put(sd, 0, {}, { pay: [] }); s.show('Seize cast'); floating(s); R(s, 'Seize resolved'); chars(s, oz); prio(s);
    atk(s, [oz]); s.show('attack 2'); if (s.snap.stack.items.length) R(s, 'firebending resolved'); floating(s); damage(s); main2(s); floating(s); cd();
    T(s, 0, oz); cl(s, sd, 0, { alt: 'flashback' }); s.put(sd, 0, { alt: 'flashback' }, { from: 'graveyard', pay: [] }); s.show('Seize flashed back'); floating(s); R(s, 'Seize resolved'); zone(s, 'exile'); prio(s);
    atk(s, [oz]); s.show('attack 3'); if (s.snap.stack.items.length) R(s, 'firebending resolved'); floating(s); chars(s, oz); lands(s); for (const w of perms(s, 'Swamp').filter((i) => !s.t.cards[i].tapped)) s.use(w, mana(s, w), 0, { pay: 'self' }); floating(s); chars(s, oz); prio(s);
    tried(s, 'Opp blocks Ozai with Lab Bear', () => s.block([[ob, oz]])); floating(s); if (s.t.step === 'declare_attackers') s.block([]); s.show('blocks'); floating(s); chars(s, oz); adv(s, 'main2'); s.show('after damage'); lives(s); cd();
  },
  'R6-027'() {
    const s = S('R6-027', [{ battlefield: ['Lieutenant Nyota Uhura', 'Lab Dragon', 'Lab Bear', ...n(4, 'Island'), ...n(2, 'Forest'), 'Plains'], hand: ['Mosswort Bridge'], library: ['Forest', 'The Endstone', 'Lab Bear', 'Lab Elf'] }, { library: ['Lab Bolt', 'Cultivate', 'Forest', 'Lab Bear', 'Mountain'] }]);
    const uh = bf(s, 'Lieutenant Nyota Uhura'), es = s.findAny('The Endstone', 0); s.will(/exile|hideaway/i, (q) => { const c = q.among ?? q.cards; const g = c.find((i) => s.label(i) === 'The Endstone'); return q.kind === 'dig' ? { top: [g], away: c.filter((i) => i !== g) } : [g]; }, 0);
    s.land('Mosswort Bridge'); s.show('Bridge played'); R(s, 'hideaway resolved'); zone(s, 'exile'); seenBy(s, es, 0); seenBy(s, es, 1); lib(s, 0, 3); drop(s, /hideaway/);
    s.abilities(uh); s.will(/target(?!:)/i, obj(s, 'p1'), 0, true); s.use(uh, act(s, uh), 0, { pay: n(4, 'Island') }); s.show('Uhura activated');
    s.will(/cast|without paying/i, (q) => (q.kind === 'may' ? true : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /Lab Bolt/.test(o))) : obj(s, 'Lab Bolt')(q)), 0); hold(s, 0); R(s, 'Uhura ability resolved'); zones(s, 'exile'); lib(s, 1, 3); stack(s); while (s.snap.stack.items.length) R(s, 'next resolved'); lives(s); zones(s, 'graveyard'); zones(s, 'exile'); lib(s, 1, 3); lower(s, 0); drop(s, /cast/);
    s.will(/discard/i, (q) => q.among.slice(0, q.min), undefined, true); turnTo(s, 10); if (s.t.step !== 'main1') adv(s, 'main1'); s.show('your turn 10'); const br = bf(s, 'Mosswort Bridge'); s.abilities(br);
    s.will(/play|without paying/i, (q) => (q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : [es]), 0); s.use(br, ab(s, br, (a) => a.kind === 'activated' && !a.isManaAbility), 0, { pay: ['Forest'] }); s.show('Bridge activated'); R(s, 'Bridge ability resolved'); stack(s); zone(s, 'hand'); if (s.snap.stack.items.length) R(s, 'next resolved'); zone(s, 'hand'); lives(s);
    walk(s, 10, 'end'); s.show('end step'); while (s.snap.stack.items.length) R(s, 'end step trigger resolved'); lives(s);
  },
  'R6-028'() {
    const s = S('R6-028', [{ battlefield: ['Scion of the Ur-Dragon', 'Swamp', ...n(2, 'Mountain')], hand: ['Reanimate'], library: ['Lab Elf', 'Terror of the Peaks'] }, { battlefield: ['Mountain'], hand: ['Lab Bolt'] }]);
    const sc = bf(s, 'Scion of the Ur-Dragon'), te = s.findAny('Terror of the Peaks', 0); s.will(/search|Dragon/i, ['Terror of the Peaks'], 0);
    s.use(sc, act(s, sc), 0, { pay: n(2, 'Mountain') }); s.show('Scion activated'); R(s, 'Scion ability resolved'); chars(s, sc); zone(s, 'graveyard'); drop(s, /search/);
    T(s, 0, te); s.put('Reanimate', 0, {}, { pay: ['Swamp'] }); s.show('Reanimate cast'); T(s, 0, 'p1'); R(s, 'Reanimate resolved'); lives(s); stack(s); chars(s, te); while (s.snap.stack.items.length) R(s, 'trigger resolved'); lives(s);
    to(s, 1); T(s, 1, sc); s.will(/life/i, true, 1); cl(s, 'Lab Bolt', 1); s.put('Lab Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); lives(s); lower(s, 1); R(s, 'Bolt resolved'); chars(s, sc);
    turnTo(s, 9); s.show("Opp's turn 9"); chars(s, sc, te); lives(s);
  },
});
