// @ts-nocheck
/**
 * What the runner scripts of an audit round share (rounds/r7-*.ts): set up, cast, answer, walk through a turn, print what the auditor has to see.
 */
import { Stage, play } from './stage';
export { Stage, play, STOCK };
import { STOCK } from '../judge-sim/scene';
import { viewFor } from '@/game/view';
import { altCosts } from '../../engine/altCosts';
import { mayPlayNow, playFrom } from '../../engine/restrictions';
import { predefinedTokenDef } from '../../engine/tokens';

/** Extra stock: a 6/6 Lab Dragon and a Lab Bolt for 3 (the stage's own are 5/5 and 1 damage: round 7 uses those). */
export const LABS = [
  { ...STOCK['Lab Dragon'], id: 'Lab Dragon 6/6', power: '6', toughness: '6' },
  { ...STOCK['Lab Bolt'], id: 'Lab Bolt 3', oracleText: 'Lab Bolt deals 3 damage to any target.' },
];
export const n = (k: number, c: string) => Array(k).fill(c) as string[];
export const who = (s, k) => s.t.players[k]?.name ?? '-';
export const obj = (s, ...ids) => (q) => { if (!q.among) { s.note(`(answering a ${q.kind} question with the plain yes / first option)`); return q.kind === 'may' ? true : 0; } const used = new Set(); return ids.map((w) => { const g = q.among.find((i) => !used.has(i) && (i === w || s.label(i) === w)); used.add(g); if (!g) s.note(`runner: "${s.label(w)}" was not offered here`); return g; }).filter(Boolean); };
export const S = (id, seats, turn = 8) => {
  const s = new Stage(id, seats, { turn, extra: LABS });
  // A pass keeps the raised hand (Hold: All) of whoever has one, and You keep one all along, so nothing runs on by itself.
  const plain = s.act.bind(s); s.act = (a, l) => plain(a.kind === 'pass' ? { ...a, keep: true } : a, l);
  s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all), for the whole scene');
  s.will(/attack .*which creatures|attack with which/i, () => [], undefined, true);
  s.will(/^Combat damage/, 'Deal combat damage', undefined, true);
  return s;
};
export const noBlock = (s, seat = 1) => s.will(/block/i, () => [], seat, true);
export const T = (s, seat, ...ids) => s.will(/target(?!:)/i, obj(s, ...ids), seat);
export const order = (s, ...res) => s.will(/order your/i, (q) => { const rank = (l) => { const k = res.findIndex((r) => r.test(l)); return k < 0 ? res.length : k; }; return [...q.items].sort((a, b) => rank(a.label) - rank(b.label)).map((i) => i.id); }, 0);
export const drop = (s, re) => { s.rules = s.rules.filter((r) => !re.test(String(r.when))); };
export const lives = (s) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}`).join(', ')}`);
export const bf = (s, name, seat = 0) => s.t.players[seat].zones.battlefield.find((i) => s.name(i) === name || s.name(i).split(' // ').includes(name));
export const perms = (s, name, seat = 0) => s.t.players[seat].zones.battlefield.filter((i) => s.name(i) === name);
export const zone = (s, z, seat = 0) => s.note(`${who(s, seat)} ${z}: ${s.t.players[seat].zones[z].map((i) => `${s.name(i)}${s.t.cards[i].faceDown ? ' (face down)' : ''}${Object.entries(s.t.cards[i].counters).filter(([, v]) => v).map(([k, v]) => ` ${k}×${v}`).join('')}`).join(', ') || 'empty'}`);
export const zones = (s, z) => s.t.players.forEach((p) => zone(s, z, p.seat));
export const lib = (s, seat = 0, k = 6) => { const l = s.t.players[seat].zones.library; s.note(`${who(s, seat)} library (top first): ${l.slice(0, k).map((i) => s.name(i)).join(', ')}${l.length > k ? ` … bottom five: ${l.slice(-5).map((i) => s.name(i)).join(', ')}` : ''} (${l.length} cards)`); };
export const chars = (s, ...ids) => { for (const iid of ids) { if (!iid) { s.note('(not there)'); continue; } const k = s.t.cards[iid]; const z = s.zoneOf(iid); if (z !== 'battlefield') { s.note(`${s.name(iid)} is in ${z ?? 'no zone'}`); continue; } const c = s.chars(iid); s.note(`${c.name || '(no name)'}: ${c.typeLine}${c.power === undefined ? '' : ` ${c.power}/${c.toughness}`}, colours ${c.colors.join('') || 'none'}, mana value ${c.manaValue}, keywords ${c.keywords.join(', ') || 'none'}, counters ${JSON.stringify(k.counters)}, damage ${s.snap?.overlay?.damage?.[iid] ?? 0}, ${k.tapped ? 'tapped' : 'untapped'}${c.attacking ? `, attacking ${who(s, c.attackingSeat)}` : ''}${c.isToken ? ', token' : ''}${c.commander ? ', commander' : ''}${c.enteredThisTurn ? ', entered this turn' : ''}${k.attachedTo ? `, attached to ${s.name(k.attachedTo)}` : ''}, controller ${who(s, k.controller)}, owner ${who(s, k.owner)}`); } };
export const lands = (s, seat = 0) => s.note(`${who(s, seat)} untapped: ${s.t.players[seat].zones.battlefield.filter((i) => !s.t.cards[i].tapped).map((i) => s.name(i)).join(', ') || 'nothing'}; tapped: ${s.t.players[seat].zones.battlefield.filter((i) => s.t.cards[i].tapped).map((i) => s.name(i)).join(', ') || 'nothing'}`);
export const ab = (s, iid, f) => { const c = s.t.cards[iid]; return s.behaviourOf(c.copyOf ?? c.defId).faces[c.faceIndex ?? 0].abilities.findIndex(f); };
export const act = (s, iid) => ab(s, iid, (a) => a.kind === 'activated' && !a.isManaAbility && !a.keyword);
export const kw = (s, iid, word) => ab(s, iid, (a) => a.kind === 'activated' && a.keyword === word);
export const has = (s, iid, re) => ab(s, iid, (a) => a.kind === 'activated' && re.test(JSON.stringify(a)));
export const mana = (s, iid) => ab(s, iid, (a) => a.kind === 'activated' && a.isManaAbility);
export const acts = (s, a, label) => { const ok = s.act(a, label); if (ok) s.replies(); return ok; };
export const adv = (s, until, more = {}) => acts(s, { kind: 'advance', seat: s.t.activeSeat, until, ...more }, `goes to ${until}`);
export const playLand = (s, iid, label) => acts(s, { kind: 'play_land', seat: 0, iid }, label);
/** Something that may be refused: a question left open afterwards is cancelled; when it was accepted, the table is put back as it was before. */
export const tried = (s, why, f, keepIt = false) => { s.note(`try: ${why}`); const k = s.errors.length, before = s.t; f(); const refused = s.errors.length > k; if (s.snap?.pending) s.act({ kind: 'cancel', seat: s.snap.pending.seat }, 'cancels'); s.note(`the try was ${refused ? 'REFUSED (see above)' : 'NOT refused'}`); if (!refused && !keepIt) { s.show('after the accepted try'); s.t = before; s.note('runner: the table is put back as it was before this try, and the play goes on from there'); } return !refused; };
export const offered = (s, iid, seat = 0) => { const view = { table: s.t, overlay: s.snap.overlay }; const may = mayPlayNow(view, s.behaviourOf).filter((m) => m.iids.includes(iid) && m.seat === seat), pf = playFrom(view, s.behaviourOf, seat, iid, 'cast'); s.note(`what the engine lists as letting ${who(s, seat)} cast ${s.name(iid)} from the ${s.zoneOf(iid)}: ${may.length || pf ? JSON.stringify({ may, playFrom: pf }).slice(0, 300) : 'nothing'}`); };
export const prio = (s) => s.note(`turn ${s.t.turn} ${s.t.step}, active ${who(s, s.t.activeSeat)}, priority ${s.snap?.stack.priority == null ? '-' : who(s, s.snap.stack.priority)}`);
export const floating = (s) => s.note(`floating: ${JSON.stringify(s.snap?.pool)} tied: ${JSON.stringify(s.snap?.tied)}`);
export const hold = (s, ...seats) => { for (const k of seats) s.act({ kind: 'hold', seat: k, mode: 'all' }, 'raises a hand (hold all)'); };
export const lower = (s, ...seats) => { for (const k of seats) if (k !== 0) s.act({ kind: 'hold', seat: k, on: false }, 'lowers the hand'); };
/** The hand raised, priority passed until it comes to this seat. */
export const to = (s, seat) => { hold(s, seat); for (let i = 0; i < 6 && s.snap?.stack.priority != null && s.snap.stack.priority !== seat; i++) { s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass'); s.replies(); } prio(s); };
/** Resolve only the top of the stack, then show the board. */
export const R = (s, title, k = 1) => { for (let j = 0; j < k; j++) { const top = s.snap?.stack.items.at(-1)?.id; if (!top && !s.snap?.pending) { s.note(`runner: nothing on the stack for "${title}"`); break; } for (let i = 0; i < 30 && !s.crashed && !s.snap?.stuck; i++) { if (s.snap?.pending) { s.replies(); continue; } if (!s.snap?.stack.items.some((x) => x.id === top)) break; const pr = s.snap.stack.priority; if (pr == null) break; s.act({ kind: 'pass', seat: pr }, 'pass'); } } s.replies(); s.show(title); return s; };
/** Go step by step with every hand raised until this step, resolving nothing that is on the stack when the step is reached. */
export const walk = (s, turn, step) => { hold(s, ...s.t.players.filter((p) => !p.lost).map((p) => p.seat)); for (let i = 0; i < 200 && !(s.t.turn === turn && s.t.step === step) && !s.crashed && !s.snap?.stuck; i++) { if (s.snap?.pending) { s.replies(); continue; } const pr = s.snap?.stack.priority; if (pr == null) { if (!adv(s, s.t.turn === turn ? step : 'next_turn')) break; } else if (!s.act({ kind: 'pass', seat: pr }, 'pass')) break; } s.replies(); lower(s, ...s.t.players.filter((p) => !p.lost).map((p) => p.seat)); prio(s); };
/** To the first main phase of a later turn. On another player's turn You lower the hand (raised again by `to`). */
export const turnTo = (s, k) => { const n0 = s.t.players.length; for (let i = 0; i < 8 && s.t.turn < k; i++) { const next = (s.t.activeSeat + 1) % n0; if (next !== 0) s.act({ kind: 'hold', seat: 0, on: false }, 'lowers the hand'); if (s.t.turn === k - 1) hold(s, next); s.to('next_turn'); } if (!s.t.step.startsWith('main')) s.to('main1'); prio(s); };
/** Declare this attack, going on from wherever the turn is until the next declare attackers step. */
export const atk = (s, whoAll, def = 1) => { const seat = s.t.activeSeat; const attackers = whoAll.map((w) => { const [iid, d] = Array.isArray(w) ? w : [w, def]; return { iid, defender: d }; }); const label = `attacks with ${attackers.map((x) => `${s.name(x.iid)} → ${who(s, x.defender)}`).join(', ')}`; const t0 = s.t.turn; const done = () => s.t.step === 'declare_attackers' && attackers.every((x) => s.snap?.overlay.combat?.attackers?.some((y) => y.iid === x.iid)); let started = false; for (let i = 0; i < 12 && !s.crashed && !s.snap?.stuck && s.t.turn === t0; i++) { const pr = s.snap?.stack.priority; if (started && done()) break; if (pr != null && pr !== seat) { s.act({ kind: 'pass', seat: pr }, 'pass'); continue; } started = true; if (!s.act({ kind: 'advance', seat, until: 'declare_attackers', attackers }, label)) return false; s.replies(); if (done()) break; } s.note(`attack on record: ${JSON.stringify(s.snap?.overlay.combat?.attackers?.map((x) => ({ who: s.name(x.iid), at: who(s, x.defender) })))}`); return done(); };
/** The active player tries to attack with nothing, then with less than all, then as given. */
export const mustAttack = (s, seat, ...ids) => { drop(s, /attack/); s.note('try: attack with nothing'); s.act({ kind: 'advance', seat, until: 'declare_attackers', attackers: [] }, 'declares no attackers'); for (let i = 0; i < 6 && s.snap?.pending && s.t.step !== 'declare_attackers'; i++) { const q = s.question; if (q.kind === 'choose_objects') s.reply(i === 0 ? { raw: [] } : i === 1 && ids.length > 1 ? { raw: [ids[0]] } : { raw: ids }); else s.reply(); } if (s.t.step !== 'declare_attackers' && !s.snap?.pending) s.act({ kind: 'advance', seat, until: 'declare_attackers', attackers: ids.map((iid) => ({ iid, defender: 0 })) }, `attacks You with ${ids.map((i) => s.name(i)).join(', ')}`); s.show('attackers'); prio(s); s.note(`attack on record: ${JSON.stringify(s.snap?.overlay.combat?.attackers?.map((x) => ({ who: s.name(x.iid), at: who(s, x.defender) })))}`); };
/** From the declared attack to damage (`steps` 2 with first or double strike): no more blocks than given. */
export const damage = (s, blocks, steps = 1) => { if (s.t.step === 'declare_attackers') s.block(blocks ?? []); for (let i = 0; i < steps && ['declare_attackers', 'declare_blockers', 'combat_damage'].includes(s.t.step) && !s.snap?.stack.items.length; i++) { adv(s, 'main2'); s.show(steps > 1 ? `after damage step ${i + 1}` : 'after damage'); lives(s); } prio(s); };
export const main2 = (s) => { for (let i = 0; i < 8 && s.t.step !== 'main2' && !s.crashed && !s.snap?.stuck; i++) { s.settle(); const pr = s.snap?.stack.priority; if (pr != null && pr !== s.t.activeSeat) s.act({ kind: 'pass', seat: pr }, 'pass'); else adv(s, 'main2'); } prio(s); };
export const cl = (s, name, seat = 0, how = {}) => { const iid = s.findAny(name, seat); s.note(`cost line ${s.name(iid)}: ${s.cost(iid, seat, how)?.lines.join(' ')}`); };
export const alts = (s, name, seat = 0) => { const iid = s.findAny(name, seat); s.note(`other ways to cast ${s.name(iid)}: ${altCosts({ table: s.t, overlay: s.snap.overlay }, s.behaviourOf, seat, iid).map((a) => a.label).join(' | ') || 'none'}`); };
export const ctr = (s, iid, kind, delta) => s.setup({ type: 'counter', seat: s.t.cards[iid].controller, iid, kind, delta });
export const token = (s, name, count = 1, seat = 0) => s.setup({ type: 'token_create', seat, def: predefinedTokenDef(name), count });
export const commander = (s, name, total = 1) => { const iid = s.findAny(name, 0, 'command'); s.setup({ type: 'move', seat: 0, iids: [iid], to: 'battlefield' }); if (total !== 1) s.setup({ type: 'commander_casts', seat: 0, defId: s.t.cards[iid].defId, delta: total - 1 }); s.note(`${name} is a commander: ${!!s.t.cards[iid].commander}; casts from the command zone on record ${JSON.stringify(s.t.players[0].commanderCasts)}`); return iid; };
export const seenBy = (s, iid, seat) => { const v = viewFor(s.t, seat), c = v.cards[iid]; s.note(`what ${who(s, seat)}'s phone holds about that card: ${c ? `name ${JSON.stringify(v.defs[c.defId]?.name ?? null)}, face down ${!!c.faceDown}` : 'nothing'}`); };
export const topSeen = (s, seat = 0) => { const i = s.t.players[seat].zones.library[0]; s.note(`top card revealed to all: ${!!s.t.players[seat].topRevealed}; ${s.t.players.map((p) => { const v = viewFor(s.t, p.seat); return `${p.name} sees ${JSON.stringify(v.defs[v.cards[i]?.defId]?.name ?? null)}`; }).join(', ')}`); };
export const stack = (s) => s.note(`stack (bottom first): ${s.snap?.stack.items.map((i) => `${i.source.name} [${who(s, i.controller)}]${i.kind === 'spell' ? '' : `: ${i.text}`}`).join(' || ') || 'empty'}`);
