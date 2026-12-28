// @ts-nocheck
// a transcript script, run with tsx
import { withGrantedAbilities } from '@/rules/engine/statics';
import { Stage, play } from '../stage';
import { strictSources } from '../../../engine/manaSources';
import { canSee } from '@/game/view';

const n = (k: number, c: string) => Array(k).fill(c) as string[];
const lives = (s: Stage) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}${p.lost ? ' (lost)' : ''}`).join(', ')}`);
const bf = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.find((i) => s.name(i) === name || s.name(i).split(' // ').includes(name));
const perms = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.filter((i) => s.name(i) === name);
const zone = (s: Stage, z: string, seat = 0) => s.note(`${s.t.players[seat].name} ${z}: ${s.t.players[seat].zones[z].map((i) => s.name(i)).join(', ') || 'empty'}`);
const chars = (s: Stage, iid: string) => {
  if (!iid || !s.zoneOf(iid)) { s.note('(not there)'); return; }
  const card = s.t.cards[iid];
  if (s.zoneOf(iid) !== 'battlefield') { s.note(`${s.name(iid)} is in ${s.zoneOf(iid)}`); return; }
  s.note(`${s.name(iid)}: ${JSON.stringify(s.chars(iid))} counters ${JSON.stringify(card.counters)}${card.tapped ? ' TAPPED' : ''} damage ${s.snap?.overlay.damage?.[iid] ?? 0} controller ${s.t.players[card.controller].name}`);
};
const idx = (s: Stage, iid: string, f: (a: any) => boolean = (a) => a.kind === 'activated' && !a.isManaAbility, face = 0) => s.behaviourOf(s.t.cards[iid].copyOf ?? s.t.cards[iid].defId).faces[face].abilities.findIndex(f);
const hold = (s: Stage, seat = 1) => s.act({ kind: 'hold', seat, mode: 'all' }, 'raises a hand (hold all)');
const lower = (s: Stage, seat = 1) => s.act({ kind: 'hold', seat, on: false }, 'lowers the hand');
const give = (s: Stage, seat = 1) => { hold(s, seat); if (s.snap?.stack.priority !== seat) s.pass(); s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`); };
const order = (s: Stage, ...res: RegExp[]) => s.will(/order your/i, (q: any) => { const rank = (l: string) => { const k = res.findIndex((r) => r.test(l)); return k < 0 ? res.length : k; }; return [...q.items].sort((a: any, b: any) => rank(a.label) - rank(b.label)).map((i: any) => i.id); }, undefined, true);
const pick = (s: Stage, ...names: string[]) => (q) => { s.note(`offered to ${s.t.players[s.snap!.pending!.seat].name}: ${(q.among ?? []).map((i) => `${s.label(i)}`).join(', ')}`); const used = new Set(); return names.map((nm) => { const got = q.among.find((i) => !used.has(i) && (i === nm || s.label(i) === nm)); if (!got) s.note(`SCRIPT? ${nm} not offered`); used.add(got); return got; }).filter(Boolean); };
const adv = (s: Stage, until: string) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until }, `goes to ${until}`); s.replies(); s.note(`now turn ${s.t.turn} ${s.t.step}, active ${s.t.players[s.t.activeSeat].name}`); return s; };
const noblock = (s: Stage, seat = 1) => s.will(/block/i, () => [], seat, true);
/** Pass by hand, a hand raised each time, until the step (so that nothing is skipped). */
const walk = (s: Stage, until: string, max = 60) => { for (let i = 0; i < max && s.t.step !== until && !s.crashed; i++) { if (s.snap?.pending) { s.replies(); continue; } for (const p of s.t.players) if (!p.lost) s.act({ kind: 'hold', seat: p.seat, mode: 'all' }, 'raises a hand'); const pr = s.snap?.stack.priority; if (pr === null || pr === undefined) { adv(s, until); continue; } s.act({ kind: 'pass', seat: pr }, 'pass'); } for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, on: false }, 'lowers the hand'); s.note(`walked to: turn ${s.t.turn} ${s.t.step}`); return s; };
/** Go to turn t: passing where another seat holds priority; stops at its first main phase, or with something on the stack there. */
const toTurn = (s: Stage, t: number, step = 'main1') => { for (let i = 0; i < 60 && !s.crashed; i++) { if (s.snap?.pending) { if (s.t.turn === t && s.t.step === step) break; s.replies(); continue; } if (s.t.turn === t && s.t.step === step) break; const pr = s.snap?.stack.priority; if (pr !== null && pr !== undefined && (s.snap.stack.items.length || pr !== s.t.activeSeat)) { s.act({ kind: 'pass', seat: pr }, 'pass'); continue; } s.act({ kind: 'advance', seat: s.t.activeSeat, until: s.t.turn === t ? step : 'next_turn' }, 'goes on'); } s.note(`turn ${s.t.turn} ${s.t.step} active ${s.t.players[s.t.activeSeat].name}`); return s; };
/** On to this step of turn t, passing for whoever holds priority when the step would not move on. */
const goTurn = (s: Stage, t: number, step: string) => { for (let i = 0; i < 60 && !(s.t.turn === t && s.t.step === step) && !s.crashed; i++) { if (s.snap?.pending) { s.replies(); continue; } const was = `${s.t.turn} ${s.t.step}`, pr = s.snap?.stack.priority; if (pr !== null && pr !== undefined && pr !== s.t.activeSeat) { s.act({ kind: 'pass', seat: pr }, 'pass'); continue; } s.act({ kind: 'advance', seat: s.t.activeSeat, until: s.t.turn === t ? step : 'next_turn' }, 'goes on'); if (`${s.t.turn} ${s.t.step}` === was && !s.snap?.pending && pr !== null && pr !== undefined) s.act({ kind: 'pass', seat: pr }, 'pass'); } s.note(`turn ${s.t.turn} ${s.t.step} active ${s.t.players[s.t.activeSeat].name}`); return s; };
const asked = (s: Stage, fn: (q: any) => any) => (q: any) => { const opts = q.options ?? (q.among ?? q.cards ?? []).map((i: string) => s.label(i)); s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify(opts)}`); return fn(q); };
const floating = (s: Stage) => s.note(`floating: ${JSON.stringify(s.snap?.pool)} tied: ${JSON.stringify(s.snap?.tied)}`);
const sourceIdx = (s: Stage, iid: string) => { const all = strictSources({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, s.t.cards[iid].controller).filter((x) => x.iid === iid); s.note(`a mana ability the engine lists for ${s.name(iid)} (one per permanent): ${all.map((x) => `ability #${x.index} makes ${JSON.stringify(x.makes)}${x.options ? ` of ${x.options}` : ''}`).join('; ') || 'nothing'}`); return all[0]?.index; };
/** Resolve the top of the stack with every hand raised, so that the step is not left behind. */
const resolveStay = (s: Stage) => { const top = s.snap?.stack.items.at(-1)?.id; for (let i = 0; i < 10 && top && s.snap?.stack.items.some((x) => x.id === top) && !s.crashed; i++) { if (s.snap.pending) { s.replies(); continue; } for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, mode: 'all' }, 'raises a hand'); const pr = s.snap.stack.priority; if (pr === null || pr === undefined) break; s.act({ kind: 'pass', seat: pr }, 'pass'); } s.replies(); return s; };
const manaIdx = (s: Stage, iid: string) => idx(s, iid, (a) => a.kind === 'activated' && a.isManaAbility);
const deals = (s: Stage) => s.will(/^Combat damage/, 'Deal combat damage', undefined, true);
const tried = (s: Stage, f: () => unknown) => { f(); if (s.snap?.pending) { s.act({ kind: 'cancel', seat: s.snap.pending.seat }, 'cancels'); } };

/** A question the play doesn't answer is noted. */
class S extends Stage {
  reply(say?: any) {
    const p = this.snap?.pending, q: any = this.question;
    // A combat declaration the play has nothing to say about: nobody attacks / blocks.
    if (p && q && say === undefined && q.kind === 'choose_objects' && /(attack .*|block )with which creatures/i.test(q.text) && !this.rules.some((r) => (r.always || !r.used) && (r.seat === undefined || r.seat === p.seat) && (typeof r.when === 'string' ? q.text.includes(r.when) : r.when.test(q.text)))) return super.reply({ raw: [] });
    if (p && q && say === undefined && !this.rules.some((r) => (r.always || !r.used) && (r.seat === undefined || r.seat === p.seat) && (typeof r.when === 'string' ? q.text.includes(r.when) : r.when.test(q.text)))) {
      const t = `${this.t.players[p.seat].name}: (${q.kind}) ${q.text}`;
      this.note(`UNEXPECTED QUESTION ${t}`);
    }
    return super.reply(say);
  }
}
const who = (s: Stage) => s.note(`step: turn ${s.t.turn} ${s.t.step}, active ${s.t.players[s.t.activeSeat].name}, priority ${s.snap?.stack.priority === null || s.snap?.stack.priority === undefined ? '-' : s.t.players[s.snap.stack.priority].name}`);
const toks = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.filter((i) => s.name(i) === name);
const hands = (s: Stage) => s.note(`hands: ${s.t.players.map((p) => `${p.name} ${p.zones.hand.length} [${p.zones.hand.map((i) => s.name(i)).join(', ')}]`).join('; ')}`);
const word = (s: Stage, re: RegExp) => (q: any) => { s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify(q.options ?? (q.among ?? []).map((i: string) => s.label(i)))}`); if (q.kind === 'may') return true; const k = q.options.findIndex((o: string) => re.test(o)); if (k < 0) s.note(`SCRIPT? no option ${re}`); return q.kind === 'choose_modes' ? [String(Math.max(0, k))] : Math.max(0, k); };
const obj = (s: Stage, ...ids: string[]) => (q: any) => { s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify((q.among ?? []).map((i: string) => `${s.label(i)}${/^p\d$/.test(i) ? '' : ` (${s.t.cards[i] ? `${s.t.players[s.t.cards[i].controller].name}'s ${s.zoneOf(i)}` : 'stack'})`}`))} ${q.min}-${q.max}`); return ids.map((w) => { const g = q.among.find((i: string) => i === w || s.label(i) === w); if (!g) s.note(`SCRIPT? ${w.startsWith('p') ? w : s.name(w)} not offered`); return g; }).filter(Boolean); };
const yes = (s: Stage, v = true) => (q: any) => { s.note(`question ${q.kind} "${q.text}"`); return v; };
/** Advance (one engine step at a time as the table does) to a step of turn t. */
const startAt = (s: Stage, turn: number, activeSeat: number, step: string) => { s.t = { ...s.t, turn, activeSeat, step } as never; s.note(`setup: the table is put at turn ${turn} ${step}, active ${s.t.players[activeSeat].name}, so that the engine itself walks into the turn the setup names`); };
const enter = (s: Stage, step: string) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until: step === 'main1' ? 'next_turn' : step as never }, `goes on to ${step}`); who(s); };
const fin = (s: Stage) => { if (s.t.step === 'declare_attackers') s.block([]); if (s.t.step !== 'main2') walk(s, 'main2'); return s; };
const goMain = (s: Stage) => { if (s.t.step !== 'main1') s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'main1' }, 'draws, goes to main'); s.replies(); who(s); };
const declare = (s: Stage, ids: string[], defender: number) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'declare_attackers', attackers: ids.map((iid) => ({ iid, defender })) }, `attacks with ${ids.map((i) => s.name(i)).join(', ')}`); };
const crewIdx = (s: Stage, iid: string) => idx(s, iid, (a) => a.kind === 'activated' && /crew/i.test(JSON.stringify(a)));
const colourIdx = (s: Stage, iid: string, c: string) => { const b = withGrantedAbilities({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, iid, s.behaviourOf(s.t.cards[iid].copyOf ?? s.t.cards[iid].defId)); const all = b.faces[s.t.cards[iid].faceIndex ?? 0].abilities.map((a, i) => ({ a, i })); s.note(`abilities of ${s.name(iid)} now: ${all.map((x) => `#${x.i} ${JSON.stringify(x.a).slice(0, 160)}`).join(' ;; ')}`); const got = all.filter((x) => x.a.kind === 'activated' && x.a.isManaAbility && JSON.stringify(x.a).includes(c)).pop(); return got?.i ?? all.find((x) => x.a.kind === 'activated' && x.a.isManaAbility)?.i ?? 0; };
const mana = (s: Stage, iid: string, c: string, seat = 0) => { const i = colourIdx(s, iid, c); return s.use(iid, i, seat, { color: c }); };

/** The library exactly as listed: the stage's filler Forests are taken off the bottom. */
const trim = (s: Stage, seat: number, k: number) => { s.t = { ...s.t, players: s.t.players.map((p: any) => (p.seat === seat ? { ...p, zones: { ...p.zones, library: p.zones.library.slice(0, k) } } : p)) } as never; };
const lib = (s: Stage, seat = 0, k = 40) => { const l = s.t.players[seat].zones.library; s.note(`${s.t.players[seat].name} library (${l.length}) top to bottom: ${l.slice(0, k).map((i) => s.name(i)).join(', ')}${l.length > k ? ' …' : ''}`); };
const stack = (s: Stage) => s.note(`stack (bottom first): ${s.snap?.stack.items.map((i: any) => `${i.source.name} [${s.t.players[i.controller].name}]${i.kind === 'spell' ? '' : `: ${i.text}`}`).join(' || ') || 'empty'}`);
/** Note the question and answer with fn. */
const q = (s: Stage, fn: (q: any) => any) => asked(s, fn);
const named = (s: Stage, ...names: string[]) => (x: any) => { const among: string[] = x.among ?? x.cards ?? []; s.note(`question ${x.kind} "${x.text}" offers ${JSON.stringify(among.map((i) => `${s.label(i)}${s.t.cards[i] ? ` (${s.t.players[s.t.cards[i].controller].name}'s ${s.zoneOf(i)})` : ''}`))} ${x.min ?? ''}-${x.max ?? ''}`); const used = new Set<string>(); return names.map((n) => { const g = among.find((i) => !used.has(i) && (i === n || s.label(i) === n)); if (!g) s.note(`SCRIPT? ${n} not offered`); else used.add(g); return g; }).filter(Boolean); };
const aims = (s: Stage) => s.note(`targets of the items on the stack: ${s.snap?.stack.items.map((i: any) => `${i.source.name}: ${Object.values(i.targets ?? {}).flat().map((x: any) => (x.iid ? `${s.name(x.iid)} (in ${s.zoneOf(x.iid)})` : s.t.players[x.seat]?.name ?? x.stackId)).join(', ') || 'none recorded'}`).join(' | ') || '(empty stack)'}`);
const all = (s: Stage, seat = 0) => { for (const i of s.t.players[seat].zones.battlefield) chars(s, i); };
const exileZ = (s: Stage, seat = 0) => zone(s, 'exile', seat);
const gy = (s: Stage, seat = 0) => zone(s, 'graveyard', seat);

const STEPS = ['upkeep', 'draw', 'main1', 'beginning_of_combat', 'declare_attackers', 'declare_blockers', 'combat_damage', 'end_of_combat', 'main2', 'end', 'cleanup'];
/** On to a later step of this same turn, a hand raised each time; nothing when the game is already there or past it. */
const upto = (s: Stage, step: string) => { const turn = s.t.turn; const there = () => s.t.turn !== turn || STEPS.indexOf(s.t.step as string) >= STEPS.indexOf(step); if (there()) return s; for (let i = 0; i < 60 && !there() && !s.crashed; i++) { if (s.snap?.pending) { s.replies(); continue; } for (const p of s.t.players) if (!p.lost) s.act({ kind: 'hold', seat: p.seat, mode: 'all' }, 'raises a hand'); const pr = s.snap?.stack.priority; if (pr === null || pr === undefined) { s.act({ kind: 'advance', seat: s.t.activeSeat, until: step as never }, `goes to ${step}`); continue; } s.act({ kind: 'pass', seat: pr }, 'pass'); } for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, on: false }, 'lowers the hand'); s.note(`now: turn ${s.t.turn} ${s.t.step}`); return s; };
const toMain2 = (s: Stage) => upto(s, 'main2');
/** Send blocks only if the game still waits for them. */
const blk = (s: Stage, pairs: [string, string][] = []) => { if (s.t.step === 'declare_attackers' && !s.snap?.stack.items.length) s.block(pairs); };

/** Pass, a hand raised each time, only until the step changes (or a question stays open). */
const nextStep = (s: Stage) => { const was = `${s.t.turn} ${s.t.step}`; for (let i = 0; i < 12 && `${s.t.turn} ${s.t.step}` === was && !s.crashed; i++) { if (s.snap?.pending) { s.replies(); continue; } for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, mode: 'all' }, 'raises a hand'); const pr = s.snap?.stack.priority; if (pr === null || pr === undefined) break; s.act({ kind: 'pass', seat: pr }, 'pass'); } s.replies(); s.note(`now: turn ${s.t.turn} ${s.t.step}`); return s; };

play({
  'R5-057': () => {
    const s = new S('R5-057', [{ battlefield: ['Inferno Titan', ...n(7, 'Mountain')], hand: ['Trumpeting Carnosaur'], library: ['Mountain', "Dragonhawk, Fate's Tempest", 'Lightning Bolt', 'Mountain', 'Lab Dragon', ...n(20, 'Mountain')] }, {}, {}, {}], { turn: 6 });
    trim(s, 0, 25);
    order(s); for (const k of [1, 2, 3]) noblock(s, k); deals(s);
    const titan = bf(s, 'Inferno Titan'), car = s.findAny('Trumpeting Carnosaur', 0);
    s.will(/cast|discover/i, (x: any) => { s.note(`question ${x.kind} "${x.text}" ${JSON.stringify(x.options ?? (x.among ?? []).map((i: string) => s.label(i)))}`); if (x.kind === 'may') return true; if (x.kind === 'choose_option') return Math.max(0, x.options.findIndex((o: string) => /^cast/i.test(o))); return x.among.slice(0, 1); }, 0);
    s.put(car, 0, {}, { pay: n(6, 'Mountain') }); s.resolveTop(); s.show('Carnosaur resolved, trigger on the stack');
    s.resolveTop(); s.show('discover resolved'); exileZ(s); lib(s);
    s.resolveTop(); s.show('Dragonhawk resolved, trigger on the stack');
    s.resolveTop(); s.show('Dragonhawk trigger resolved'); exileZ(s); lib(s);
    const em = s.t.players[0].zones.exile.find((i) => s.name(i) === 'Mountain'), bolt = s.t.players[0].zones.exile.find((i) => s.name(i) === 'Lightning Bolt');
    if (em) s.land(em); else s.note('no Mountain in exile');
    s.will(/target/i, obj(s, 'p1'), 0);
    if (bolt) { s.note(`cost of the exiled Bolt: ${JSON.stringify(s.cost(bolt, 0, {}))}`); s.put(bolt, 0, {}, { pay: ['Mountain'] }); s.resolveTop(); } s.show('Bolt resolved'); lives(s);
    s.note(`your Mountains: ${perms(s, 'Mountain').map((i) => (s.t.cards[i].tapped ? 'T' : 'untapped')).join(' ')} (the exiled one is ${em && !s.t.cards[em].tapped ? 'untapped' : 'tapped'})`);
    s.will(/target/i, obj(s, 'p1', 'p2', 'p3'), 0);
    s.will(/divide/i, q(s, (x) => { s.note(`parts ${x.parts.map((p: any) => p.label).join(' | ')} preset ${x.preset.join('/')}`); return [1, 1, 1]; }), 0);
    s.attack([titan]); s.show('attack, trigger on the stack'); lives(s);
    s.resolveTop(); s.show('Titan trigger resolved'); lives(s); toMain2(s); s.show('postcombat main'); lives(s); who(s);
    s.note('(Lab Dragon is not played)'); upto(s, 'end'); who(s); s.show('end step'); stack(s); s.settle(); s.show('end step trigger resolved'); lives(s); exileZ(s);
  },
  'R5-058': () => {
    const s = new S('R5-058', [{ battlefield: n(2, 'Mountain'), hand: ['Gamble'], library: ['Fiery Temper', ...n(30, 'Mountain')] }, {}], { turn: 4 });
    trim(s, 0, 31);
    order(s);
    s.will(/search/i, named(s, 'Fiery Temper'), 0);
    s.will(/discard(?!.*madness)/i, q(s, (x) => (x.among ? x.among.slice(0, 1) : true)), 0);
    const ft = s.findAny('Fiery Temper', 0, 'library');
    s.put('Gamble', 0, {}, { pay: ['Mountain'] }); s.note('at Gamble on the stack'); stack(s);
    s.pass(2); s.replies(); s.show('Gamble resolved'); zone(s, 'graveyard'); zone(s, 'hand'); exileZ(s); stack(s); lib(s, 0, 3);
    s.will(/cast|madness/i, (x: any) => { s.note(`question ${x.kind} "${x.text}" ${JSON.stringify(x.options ?? '')}; at this moment graveyard: ${s.t.players[0].zones.graveyard.map((i) => s.name(i)).join(', ')}; Gamble is in ${s.zoneOf(s.findAny('Gamble', 0))}`); if (x.kind === 'may') return true; if (x.kind === 'pay') { const m = perms(s, 'Mountain').find((i) => !s.t.cards[i].tapped)!; s.note(`Fiery Temper is in ${s.zoneOf(ft)} as the question is asked; exile: ${s.t.players[0].zones.exile.map((i) => s.name(i)).join(', ') || 'empty'}`); s.note('tapping the second Mountain for {R} now, for the madness cost'); s.use(m, 0, 0, { pay: [], color: 'R', hold: true }); floating(s); s.note('RUNNER: the madness question is a plain yes/no; answering yes after floating {R} leaves the {R} in the pool afterwards (see floating mana after the resolution), and in an earlier try answering yes with nothing floating cast it with that Mountain left untapped. Fiery Temper is also in the graveyard, not exile, while the madness trigger waits.'); return true; } if (x.kind === 'choose_option') return Math.max(0, x.options.findIndex((o: string) => /cast/i.test(o))); return x.among.slice(0, 1); }, 0);
        s.will(/target/i, obj(s, 'p1'), 0);
    s.show('search and discard done, madness trigger on the stack'); zone(s, 'graveyard'); exileZ(s); stack(s);
    s.pass(2); s.show('madness trigger resolved'); stack(s);
    s.settle(); s.show('Fiery Temper resolved'); lives(s); hands(s); zone(s, 'graveyard'); exileZ(s); s.note(`untapped Mountains: ${perms(s, 'Mountain').filter((i) => !s.t.cards[i].tapped).length}`);
  },
  'R5-059': () => {
    const s = new S('R5-059', [{ battlefield: ['Yedora, Grave Gardener', ...n(4, 'Forest'), 'Lab Bear'], hand: ['Solid Ground'], library: ['Forest'] }, { battlefield: ['Lab Dragon', 'Mountain'], hand: ['Lightning Bolt'] }], { turn: 5 });
    order(s, /Yedora|Grave Gardener/i, /earthbend|return it|Solid/i); deals(s);
    const bear = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1), sg = s.findAny('Solid Ground', 0);
    startAt(s, 5, 1, 'end'); enter(s, 'upkeep'); s.show('your upkeep');
    give(s); s.will(/target/i, obj(s, bear), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); lower(s, 1); s.resolveTop(); s.show('Bolt resolved, Yedora trigger');
    s.will(/return/i, yes(s), 0);
    s.resolveTop(); s.show('Yedora trigger resolved'); chars(s, bear); s.note(`Lab Bear card: faceDown ${s.t.cards[bear].faceDown}, tapped ${s.t.cards[bear].tapped}`);
    goMain(s); hands(s);
    s.will(/target/i, obj(s, bear), 0);
    s.put(sg, 0, {}, { pay: n(4, 'Forest') }); s.show('Solid Ground cast'); s.resolveTop(); s.show('Solid Ground resolved, trigger'); s.settle(); s.show('earthbend resolved'); chars(s, bear);
    enter(s, 'beginning_of_combat'); s.will(/return/i, yes(s), 0, true);
    s.will(/block with which/i, obj(s, dr), 1); s.will(/blocks which attacker/i, 'Face-down', 1);
    s.attack([bear]); s.show('face-down Forest attacks'); blk(s, [[dr, bear]]); if (!s.snap?.stack.items.length) upto(s, 'combat_damage'); s.replies(); s.show('after combat damage, triggers on the stack'); stack(s); chars(s, dr); gy(s);
    s.resolveTop(); s.show('first (top) trigger resolved'); chars(s, bear); gy(s); stack(s);
    s.resolveTop(); s.show('second trigger resolved'); chars(s, bear); gy(s); stack(s);
  },
  'R5-060': () => {
    const s = new S('R5-060', [{ battlefield: ['Myth Unbound', 'Beast Whisperer', 'Swamp', 'Forest', 'Forest'], hand: ['Bojuka Bog'], command: ['Skullbriar, the Walking Grave'], library: n(30, 'Forest') }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }], { turn: 6 });
    order(s);
    const sk = s.findAny('Skullbriar, the Walking Grave', 0, 'command');
    s.setup({ type: 'move', seat: 0, iids: [sk], to: 'battlefield' }); s.note(`setup: the move out of the command zone itself counts one earlier cast (casts now ${JSON.stringify(Object.values(s.t.players[0].commanderCasts))})`);
    startAt(s, 6, 1, 'end'); enter(s, 'upkeep'); s.show('your upkeep'); chars(s, sk); hands(s);
    s.will(/command zone/i, yes(s, false), 0); s.will(/command zone/i, yes(s, true), 0);
    give(s); s.will(/target/i, obj(s, sk), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); lower(s, 1); s.resolveTop(); s.settle(); s.show('Bolt resolved'); gy(s); zone(s, 'command'); hands(s); lib(s, 0, 1);
    goMain(s); hands(s);
    s.will(/which player|target/i, obj(s, 'p0'), 0);
    s.land('Bojuka Bog'); s.show('Bog played'); chars(s, bf(s, 'Bojuka Bog')); stack(s); s.resolveTop(); s.show('Bog trigger resolved'); zone(s, 'command'); exileZ(s); gy(s); stack(s); hands(s);
    s.settle(); s.show('Myth Unbound resolved'); hands(s);
    s.note(`cost of Skullbriar from the command zone: ${JSON.stringify(s.cost(sk, 0, {}))}`);
    s.put(sk, 0, {}, { pay: ['Swamp', 'Forest', 'Forest'] }); s.show('Skullbriar cast'); hands(s); stack(s); s.resolveTop(); s.show('Beast Whisperer trigger resolved'); hands(s); stack(s); s.resolveTop(); s.show('Skullbriar resolved'); chars(s, sk); hands(s);
  },
  'R5-061': () => {
    const s = new S('R5-061', [{ battlefield: ['Aurelia, the Warleader', 'Kozilek, Butcher of Truth', ...n(6, 'Mountain')] }, { battlefield: [...n(4, 'Plains'), 'Lab Relic', 'Lab Bear', 'Lab Elf'] }], { turn: 11 });
    order(s, /annihilator|Kozilek/i, /Aurelia|untap/i); deals(s);
    const au = bf(s, 'Aurelia, the Warleader'), ko = bf(s, 'Kozilek, Butcher of Truth'), bear = bf(s, 'Lab Bear', 1);
    s.to('beginning_of_combat'); who(s);
    s.will(/sacrifice/i, q(s, (x) => { const pl = x.among.filter((i: string) => s.label(i) === 'Plains'); s.note(`offered ${x.among.map((i: string) => s.label(i)).join(', ')} ${x.min}-${x.max}; seat asked ${s.t.players[s.snap!.pending!.seat].name}`); return pl.length >= x.min ? pl.slice(0, x.max) : x.among.slice(0, x.max); }), 1, true);
    const ta = () => s.note(`tapped: Aurelia ${s.t.cards[au].tapped}, Kozilek ${s.t.cards[ko]?.tapped}`);
    s.will(/block with which/i, q(s, () => { s.note(`asked to block at step ${s.t.step}; Opp has ${s.t.players[1].zones.battlefield.map((i) => s.name(i)).join(', ')}`); return [bear]; }), 1);
    s.will(/blocks which attacker/i, 'Kozilek', 1);
    s.will(/block with which/i, q(s, () => { s.note('second combat: no blocks'); return []; }), 1, true);
    s.will(/attack Opp with which/i, q(s, () => { s.note('the second attack. State as this attack is asked for:'); s.show('between the combats'); lives(s); zone(s, 'graveyard', 1); who(s); ta(); return [au, ko]; }), 0);
    s.attack([au, ko]); s.show('attack, two triggers'); stack(s); ta();
    s.resolveTop(); s.show('top trigger resolved'); ta(); stack(s); s.note(`attackers: ${JSON.stringify(s.snap?.overlay.combat?.attackers.map((a: any) => s.name(a.iid)))}`);
    s.resolveTop(); s.replies(); s.note('annihilator resolved; the game has flowed on (see the log and questions above)'); s.show('now'); stack(s); who(s); zone(s, 'graveyard', 1);
    s.settle(); s.replies(); s.show('after everything'); lives(s); zone(s, 'graveyard', 1); who(s); stack(s);
  },
  'R5-062': () => {
    const s = new S('R5-062', [{ battlefield: ["Sunbird's Invocation", ...n(7, 'Mountain'), 'Forest'], hand: ['Throes of Chaos', 'Mountain'], library: ['Mountain', 'Lightning Bolt', 'Island', 'Forest', 'Mountain', 'Llanowar Elves', 'Island', 'Sol Ring', ...n(25, 'Forest')] }, {}], { turn: 9 });
    trim(s, 0, 33);
    order(s, /cascade/i, /Invocation|reveal/i);
    const th = s.findAny('Throes of Chaos', 0), bolt = s.findAny('Lightning Bolt', 0, 'library'), hm = s.findAny('Mountain', 0, 'hand');
    s.will(/target/i, obj(s, 'p1'), 0);
    s.will(/cast|reveal|cascade|free/i, (x: any) => { const among: string[] = x.among ?? x.cards ?? []; s.note(`question ${x.kind} "${x.text}" cards ${among.map((i) => s.name(i)).join(', ')} fit ${(x.fit ?? []).map((i: string) => s.name(i)).join(', ')} ${JSON.stringify(x.options ?? '')}`); if (x.kind === 'may') return true; if (x.kind === 'choose_option') return Math.max(0, x.options.findIndex((o: string) => /^cast/i.test(o))); const want = among.find((i) => i === bolt) ?? among[0]; return x.kind === 'dig' ? { top: [want], away: x.cards.filter((i: string) => i !== want) } : [want]; }, 0, true);
    s.put(th, 0, {}, { pay: n(4, 'Mountain') }); s.show('Throes cast'); stack(s);
    s.resolveTop(); s.show('top trigger (Invocation) resolved'); stack(s); lib(s); lives(s);
    s.resolveTop(); s.show('next item resolved (Bolt if cast)'); stack(s); lives(s);
    s.resolveTop(); s.show('cascade resolved'); stack(s); lib(s); exileZ(s);
    s.settle(); s.show('everything resolved'); gy(s); lives(s);
    s.note(`Elves in ${s.zoneOf(s.findAny('Llanowar Elves', 0))}; cost of retrace: ${JSON.stringify(s.cost(th, 0, { alt: 'retrace' }))}`);
    s.will(/discard/i, named(s, hm), 0);
    s.put(th, 0, { alt: 'retrace' }, { pay: ['Mountain', 'Mountain', 'Mountain', 'Forest'] }); s.show('Throes cast with retrace'); stack(s); gy(s); hands(s);
    s.resolveTop(); s.show('cascade resolved'); stack(s); lib(s); exileZ(s); s.settle(); s.show('everything resolved'); gy(s); exileZ(s); lives(s); hands(s); lib(s);
  },
  'R5-063': () => {
    const s = new S('R5-063', [{ battlefield: ['Blasting Station', 'Lab Bear', ...n(5, 'Forest')], hand: ['Den Protector'] }, {}], { turn: 5 });
    order(s);
    const st = bf(s, 'Blasting Station'), bear = bf(s, 'Lab Bear'), den = s.findAny('Den Protector', 0);
    s.abilities('Blasting Station'); s.abilities('Den Protector');
    const ai = idx(s, st);
    s.will(/sacrifice/i, named(s, bear), 0); s.will(/target/i, obj(s, 'p1'), 0);
    s.use(st, ai, 0, { pay: [] }); s.show('Station activated'); s.settle(); s.show('resolved'); lives(s); gy(s);
    s.will(/untap/i, yes(s), 0, true);
    s.note(`cost face down: ${JSON.stringify(s.cost(den, 0, { faceDown: 'megamorph' }))}`);
    s.put(den, 0, { faceDown: 'megamorph' }, { pay: n(3, 'Forest') }); s.show('face-down spell'); stack(s); s.resolveTop(); s.show('it resolved'); chars(s, den); stack(s); s.note(`what Opp's view can see of it: ${canSee ? String(canSee(s.t, 1, den)) : '?'}`); s.settle(); s.show('untap trigger resolved'); s.note(`Station tapped ${s.t.cards[st].tapped}`);
    s.will(/target/i, obj(s, bear), 0);
    s.act({ kind: 'turn_face_up', seat: 0, iid: den, pay: { sources: s.sources(n(2, 'Forest'), 0) } }, 'turns it face up'); s.replies(); s.show('face up'); chars(s, den); stack(s); who(s); aims(s); s.rules = s.rules.filter((r) => r.always);
    s.will(/sacrifice/i, named(s, den), 0); s.will(/target/i, obj(s, 'p1'), 0);
    s.use(st, ai, 0, { pay: [] }); s.show('Station activated again'); stack(s); gy(s); s.settle(); s.show('everything resolved'); lives(s); hands(s); gy(s); s.note(`Station tapped ${s.t.cards[st].tapped}`);
  },
  'R5-064': () => {
    // (Rewritten 2026-12-28: the script leaned on the "Deal combat damage" button, which the game no longer has, to stop here. Opp keeps holding after passing, so the table stops once the Bolt has resolved.)
    const s = new S('R5-064', [{ battlefield: ['Omnath, Locus of Rage', ...n(3, 'Forest')], hand: ['Cycle of Renewal'], library: [...n(5, 'Forest'), ...n(5, 'Mountain')] }, { battlefield: ['Lab Bear', 'Mountain'], hand: ['Lightning Bolt'] }], { turn: 6 });
    trim(s, 0, 10);
    order(s); deals(s); s.note('(Opp is active; turn 6)');
    const bear = bf(s, 'Lab Bear', 1), cy = s.findAny('Cycle of Renewal', 0);
    startAt(s, 6, 1, 'main1'); s.to('beginning_of_combat'); who(s);
    s.will(/block with which/i, (x: any) => { const tk = toks(s, 'Elemental')[0]; s.note(`question "${x.text}" at step ${s.t.step}, offers ${x.among.map((i: string) => s.label(i)).join(', ')}`); return tk ? [tk] : []; }, 0, true);
    s.will(/blocks which attacker/i, 'Lab Bear', 0);
    s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand');
    s.will(/attack You with which/i, ['Lab Bear'], 1, true);
    for (let i = 0; i < 6 && s.t.step === 'beginning_of_combat'; i++) { if (s.snap?.pending) { s.replies(); continue; } const pr = s.snap?.stack.priority; if (pr === 0) s.pass(); else { s.act({ kind: 'advance', seat: 1, until: 'declare_attackers' }, 'goes to the declaration of attackers'); s.replies(); } }
    s.show('Bear attacks'); who(s); chars(s, bear);
    if (s.snap?.stack.priority !== 0) s.pass(); who(s);
    s.put(cy, 0, {}, { pay: n(3, 'Forest') }); s.show('Cycle of Renewal on the stack'); stack(s); s.note(`your Forests on the battlefield now: ${perms(s, 'Forest').length}`);
    s.will(/sacrifice/i, q(s, (x) => { s.note(`offered ${x.among.map((i: string) => s.label(i)).join(', ')}`); return x.among.slice(0, 1); }), 0);
    s.will(/search/i, q(s, (x) => [x.among.find((i: string) => s.name(i) === 'Forest'), x.among.find((i: string) => s.name(i) === 'Mountain')]), 0);
    s.resolveTop(); s.show('Cycle resolved, landfall triggers'); stack(s); resolveStay(s); resolveStay(s); s.show('both resolved'); gy(s); who(s);
    const tok = toks(s, 'Elemental')[0];
    for (const i of s.t.players[0].zones.battlefield) chars(s, i);
    s.stays(1);
    s.act({ kind: 'hold', seat: 0, on: false }, 'lowers the hand'); for (let i = 0; i < 4 && s.t.step === 'declare_attackers' && !s.crashed; i++) { if (s.snap?.pending) s.replies(); else s.pass(); } s.replies(); s.show('after blocks'); who(s);
    if (s.snap?.stack.priority === 0) s.pass(); who(s);
    s.will(/target/i, obj(s, tok), 1); s.will(/target/i, obj(s, 'p1'), 0);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.resolveTop(); s.show('Bolt resolved'); chars(s, tok);
    lower(s, 1); upto(s, 'combat_damage'); s.replies(); s.show('after damage'); stack(s); s.settle(); s.show('trigger resolved'); lives(s); gy(s); gy(s, 1); all(s);
  },
  'R5-065': () => {
    const s = new S('R5-065', [{ hand: ['Balefire Dragon', 'Lab Elf'], command: ['Kaalia of the Vast'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }], { turn: 6 });
    order(s); deals(s);
    const ka = s.findAny('Kaalia of the Vast', 0, 'command'), bal = s.findAny('Balefire Dragon', 0), dr = bf(s, 'Lab Dragon', 1);
    s.setup({ type: 'move', seat: 0, iids: [ka], to: 'battlefield' }); s.note(`setup: the move out of the command zone itself counts one earlier cast (casts now ${JSON.stringify(Object.values(s.t.players[0].commanderCasts))})`);
    s.to('beginning_of_combat'); who(s);
    s.will(/block with which/i, obj(s, dr), 1); s.will(/blocks which attacker/i, 'Kaalia', 1);
    s.will(/onto the battlefield/i, q(s, (x) => { if (x.kind === 'may') return true; const a = x.among ?? x.cards; s.note(`offers ${a.map((i: string) => s.name(i)).join(', ')} ${x.min}-${x.max} none=${x.none}`); return [bal]; }), 0, true);
    s.will(/command zone/i, q(s, () => { s.note(`asked at step ${s.t.step}; stack: ${s.snap?.stack.items.map((i: any) => i.source.name).join(', ') || 'empty'}; Kaalia is in ${s.zoneOf(ka)}`); return true; }), 0);
    s.attack([ka]); s.show('Kaalia attacks'); stack(s); who(s); s.resolveTop(); s.show('Kaalia trigger resolved'); chars(s, bal); hands(s); s.note(`attackers: ${JSON.stringify(s.snap?.overlay.combat?.attackers.map((a: any) => `${s.name(a.iid)}→${s.t.players[a.defender].name}`))}`); s.note(`untapped lands of yours: none (no lands on your side)`);
    blk(s, [[dr, ka]]); s.show('blocks'); upto(s, 'combat_damage'); s.replies(); s.show('after combat damage'); lives(s); zone(s, 'command'); gy(s); stack(s); chars(s, dr);
    s.settle(); s.show('Balefire trigger resolved'); lives(s); gy(s, 1); zone(s, 'command'); chars(s, bal);
  },
  'R5-066': () => {
    const s = new S('R5-066', [{ battlefield: ['Hearthhull, the Worldseed', 'Iridescent Vinelasher', 'Forest', 'Forest', 'Mountain', 'Swamp'], hand: ['Tireless Tracker', 'Swamp'], library: ['Mountain', 'Lightning Bolt', 'Forest', ...n(20, 'Forest')] }, {}, {}], { turn: 7 });
    trim(s, 0, 23);
    order(s, /Tracker|investigate|Clue/i, /Vinelasher|1 damage/i);
    const hh = bf(s, 'Hearthhull, the Worldseed'), sw = bf(s, 'Swamp'), hsw = s.findAny('Swamp', 0, 'hand'), tt = s.findAny('Tireless Tracker', 0);
    s.setup({ type: 'counter', seat: 0, iid: hh, kind: 'charge', delta: 5 });
    s.abilities('Hearthhull, the Worldseed');
    s.put(tt, 0, {}, { pay: ['Forest', 'Forest', 'Mountain'] }); s.resolveTop(); s.show('Tracker resolved');
    const acts = s.behaviourOf(s.t.cards[hh].defId)!.faces[0].abilities.map((a: any, i: number) => ({ a, i })).filter((x: any) => x.a.kind === 'activated');
    const station = acts.find((x: any) => /station/i.test(JSON.stringify(x.a)))?.i ?? acts[0].i, draw = acts.find((x: any) => /draw/i.test(JSON.stringify(x.a)))?.i ?? acts.at(-1).i;
    s.will(/tap|station/i, named(s, tt), 0);
    s.use(hh, station, 0, { pay: [] }); s.show('station activated'); s.settle(); s.show('station resolved'); chars(s, hh);
    s.will(/sacrifice/i, named(s, sw), 0);
    s.use(hh, draw, 0, { pay: ['Swamp'] }); s.show('draw ability and trigger on the stack'); stack(s); lives(s);
    s.resolveTop(); s.show('top resolved'); lives(s); hands(s); stack(s); s.resolveTop(); s.show('next resolved'); lives(s); hands(s);
    s.will(/which opponent|target/i, obj(s, 'p1'), 0);
    s.land(hsw); s.show('Swamp played'); stack(s); s.settle(); s.show('both resolved'); lives(s); s.note(`Clues ${toks(s, 'Clue').length}`);
    s.will(/which opponent|target/i, obj(s, 'p2'), 0);
    const mt = s.t.players[0].zones.hand.find((i) => s.name(i) === 'Mountain'); s.land(mt); s.show('Mountain played'); stack(s); s.settle(); s.show('both resolved'); lives(s); s.note(`Clues ${toks(s, 'Clue').length}`);
    const cl = toks(s, 'Clue')[0];
    s.will(/sacrifice/i, q(s, (x) => x.among.slice(0, 1)), 0);
    s.use(cl, idx(s, cl, (a) => a.kind === 'activated'), 0, { pay: [sw && 'Swamp', 'Mountain'].filter(Boolean) as string[] }); s.show('Clue sacrificed'); stack(s); s.resolveTop(); s.show('top resolved'); chars(s, tt); hands(s); stack(s); s.resolveTop(); s.show('next resolved'); chars(s, tt); hands(s); lives(s);
    s.note(`Clues ${toks(s, 'Clue').length}; library ${s.t.players[0].zones.library.length}`);
    const f = s.t.players[0].zones.hand.find((i) => s.name(i) === 'Forest'); s.note('try: a third land play (the Forest in hand)'); if (f) s.land(f); else s.note('no Forest in hand'); hands(s);
  },
  'R5-067': () => {
    const s = new S('R5-067', [{ battlefield: ['Lieutenant Hikaru Sulu', 'Island', 'Forest', 'Forest'], library: ['Lab Bear', ...n(20, 'Forest')] }, {}, { battlefield: ['Mountain', 'Lab Elf'], hand: ['Lightning Bolt'] }], { turn: 5 });
    trim(s, 0, 21);
    order(s); deals(s); noblock(s, 2);
    const su = bf(s, 'Lieutenant Hikaru Sulu');
    s.abilities('Lieutenant Hikaru Sulu');
    s.to('beginning_of_combat'); who(s); hands(s);
    s.will(/target/i, obj(s, su), 0);
    s.use(su, idx(s, su), 0, { pay: ['Island', 'Forest', 'Forest'] }); s.show('ability on the stack'); s.resolveTop(); s.show('resolved'); chars(s, su); who(s);
    s.attack([su], 2); s.show('Sulu attacks Cara'); stack(s); who(s); chars(s, su);
    s.act({ kind: 'hold', seat: 2, mode: 'all' }, 'raises a hand'); s.pass(); who(s); if (s.snap?.stack.priority === 1) { s.pass(); who(s); }
    s.will(/target/i, obj(s, su), 2);
    s.put('Lightning Bolt', 2, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); stack(s); lower(s, 2); s.resolveTop(); s.show('Bolt resolved'); chars(s, su); gy(s); stack(s);
    s.will(/graveyard|top|explore/i, (x: any) => { s.note(`question ${x.kind} "${x.text}" ${JSON.stringify(x.options ?? (x.cards ?? x.among ?? []).map((i: string) => s.name(i)))}`); return x.kind === 'order_library' ? { top: [], away: x.cards } : x.kind === 'may' ? true : x.kind === 'choose_option' ? Math.max(0, x.options.findIndex((o: string) => /graveyard/i.test(o))) : x.among.slice(0, 1); }, 0);
    s.resolveTop(); s.show('explore resolved'); gy(s); hands(s); lives(s); lib(s, 0, 2); for (const i of s.t.players[0].zones.battlefield) chars(s, i);
    toMain2(s); s.show('after combat'); lives(s); hands(s); gy(s);
  },
  'R5-068': () => {
    const s = new S('R5-068', [{ command: ['Arcades, the Strategist'], battlefield: ['Wall of Blossoms', 'Forest', 'Island'], library: n(30, 'Forest') }, { battlefield: ['Wall of Tears'] }], { turn: 6 });
    order(s, /Arcades|whenever a creature with defender/i, /Blossoms|enters/i); deals(s);
    const ar = s.findAny('Arcades, the Strategist', 0, 'command'), wb = bf(s, 'Wall of Blossoms'), wt = bf(s, 'Wall of Tears', 1);
    s.setup({ type: 'move', seat: 0, iids: [ar], to: 'battlefield' }); s.note(`setup: the move out of the command zone itself counts one earlier cast (casts now ${JSON.stringify(Object.values(s.t.players[0].commanderCasts))})`);
    s.to('beginning_of_combat'); who(s); hands(s);
    s.will(/block with which/i, obj(s, wt), 1); s.will(/blocks which attacker/i, 'Wall of Blossoms', 1);
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: wb, defender: 1 }] }, 'attacks with Wall of Blossoms');
    if (s.snap?.pending) { for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, mode: 'all' }, 'raises a hand'); }
    s.replies(); s.show('blocked, block trigger on the stack'); stack(s); who(s);
    resolveStay(s); s.show('block trigger resolved'); zone(s, 'hand'); s.note(`Blossoms in ${s.zoneOf(wb)}`); who(s);
    nextStep(s); s.show('the next step'); lives(s); gy(s, 1); s.note(`Blossoms in ${s.zoneOf(wb)}, damage ${s.snap?.overlay.damage?.[wb] ?? 0}`);
    if (s.t.step === 'combat_damage') { nextStep(s); s.show('the step after damage'); }
    stack(s); s.note(`Blossoms in ${s.zoneOf(wb)}`); if (s.snap?.stack.items.length) { resolveStay(s); s.show('end of combat trigger resolved'); } s.note(`Blossoms in ${s.zoneOf(wb)}`); zone(s, 'hand');
    for (const p of s.t.players) lower(s, p.seat); upto(s, 'main2'); who(s); hands(s);
    s.put(wb, 0, {}, { pay: ['Forest', 'Island'] }); s.resolveTop(); s.show('Blossoms resolved, two triggers'); stack(s); hands(s); s.resolveTop(); s.show('top resolved'); hands(s); s.resolveTop(); s.show('second resolved'); hands(s); lives(s); chars(s, wb);
    s.note('(this turn has had its only combat phase; no further attack declaration exists to be tried)');
  },
  'R5-069': () => {
    const s = new S('R5-069', [{ battlefield: ['Bloodletter of Aclazotz', 'Drakuseth, Maw of Flames'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }], { turn: 9 });
    order(s); deals(s);
    const bl = bf(s, 'Bloodletter of Aclazotz'), dk = bf(s, 'Drakuseth, Maw of Flames'), dr = bf(s, 'Lab Dragon', 1), br = bf(s, 'Lab Bear', 1);
    s.to('beginning_of_combat'); who(s);
    s.will(/block with which/i, q(s, () => { s.note('Opp is asked to block; the trigger has resolved. State now:'); s.show('before blocks'); lives(s); chars(s, dr); gy(s, 1); return [dr]; }), 1);
    s.will(/blocks which attacker/i, 'Bloodletter', 1);
    let k = 0;
    s.will(/target/i, q(s, (x) => { k++; s.note(`target question ${k}: offers ${x.among.map((i: string) => s.label(i)).join(', ')} ${x.min}-${x.max}`); if (k === 1) return ['p1']; if (x.max >= 2) return [dr, br]; return [dr]; }), 0, true);
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: bl, defender: 1 }, { iid: dk, defender: 1 }] }, 'attacks with both');
    if (s.snap?.pending) { s.note('the first target question is open'); s.reply(); }
    if (s.snap?.pending && /target/i.test(s.question!.text)) { s.note('try: Opp (already chosen for the 4) as a target for a 3'); s.reply({ raw: ['p1'] }); s.show('after the try'); }
    s.replies(); s.show('trigger on the stack'); stack(s); s.resolveTop(); s.show('after the trigger was resolved (combat may have flowed on)');
    s.replies(); s.show('after combat damage'); lives(s); gy(s); gy(s, 1); who(s);
  },
  'R5-070': () => {
    const s = new S('R5-070', [{ battlefield: ['Kambal, Profiteering Mayor', 'Plains', 'Plains'], hand: ['Exalted Sunborn'] }, { battlefield: ['Plains', 'Plains'], hand: ['Raise the Alarm'] }, { battlefield: ['Plains', 'Plains'], hand: ['Raise the Alarm'] }, {}], { turn: 5 });
    order(s); for (const k of [1, 2, 3]) noblock(s, k); s.will(/attack.*with which/i, obj(s), 0, true);
    const su = s.findAny('Exalted Sunborn', 0);
    s.note(`cost by warp: ${JSON.stringify(s.cost(su, 0, { alt: 'warp' }))}`);
    s.put(su, 0, { alt: 'warp' }, { pay: ['Plains', 'Plains'] }); s.resolveTop(); s.settle(); s.show('Sunborn resolved'); chars(s, su);
    s.to('beginning_of_combat'); who(s); give(s, 1);
    s.put('Raise the Alarm', 1, {}, { pay: ['Plains', 'Plains'] }); lower(s, 1); s.resolveTop(); s.show('Raise resolved'); stack(s); lives(s); s.settle(); s.show('all triggers resolved'); lives(s);
    const count = () => { for (const p of s.t.players) { const t = p.zones.battlefield.filter((i) => s.name(i) === 'Soldier'); s.note(`${p.name} Soldier tokens: ${t.length} (${t.map((i) => `${s.chars(i).power}/${s.chars(i).toughness}${s.t.cards[i].tapped ? ' T' : ''}`).join(', ')})`); } };
    count();
    s.note('no attacks'); hold(s, 0); hold(s, 1); hold(s, 2);
    for (let i = 0; i < 20 && !(s.t.step === 'main2' && s.snap?.stack.priority === 2) && !s.crashed; i++) { if (s.snap?.pending) { s.replies(); continue; } for (const p of s.t.players) hold(s, p.seat); const pr = s.snap?.stack.priority; if (pr === null || pr === undefined) s.act({ kind: 'advance', seat: 0, until: 'main2' }, 'goes on to postcombat main'); else { s.act({ kind: 'pass', seat: pr }, 'pass'); } s.note(`now ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`); }
    for (const p of s.t.players) lower(s, p.seat); who(s);
    s.put('Raise the Alarm', 2, {}, { pay: ['Plains', 'Plains'] }); lower(s, 1); lower(s, 2); s.resolveTop(); s.show("Cara's Raise resolved"); stack(s); s.settle(); s.show('any triggers resolved'); lives(s); count();
    upto(s, 'end'); who(s); s.show('end step'); stack(s); for (let i = 0; i < 8 && s.snap?.stack.items.length && !s.crashed; i++) { if (s.snap?.pending) { s.replies(); continue; } for (const p of s.t.players) hold(s, p.seat); s.pass(); } s.replies(); who(s); s.show('delayed trigger resolved'); exileZ(s); count(); lives(s);
    s.note('try (check, not part of the play): cast Sunborn from exile in this end step, "paid by hand"'); tried(s, () => s.put(su, 0, {}, { pay: 'self', hold: true })); s.note(`Sunborn now in ${s.zoneOf(su)}`); s.show('after the try'); for (const p of s.t.players) lower(s, p.seat);
    toTurn(s, 9); who(s); s.note('try (check): on your next turn, main phase, cast Sunborn from exile, "paid by hand"'); s.put(su, 0, {}, { pay: 'self', hold: true }); s.note(`Sunborn now in ${s.zoneOf(su)}`); stack(s);
  },
  'R5-071': () => {
    const s = new S('R5-071', [{ battlefield: ['Lab Bear', ...n(5, 'Swamp')], hand: ['Living Death'], graveyard: ['Rampant Rejuvenator'] }, { battlefield: ['Rampant Rejuvenator', 'Lab Elf', ...n(3, 'Forest')], graveyard: ['Lab Dragon'], library: [...n(3, 'Forest'), ...n(3, 'Mountain')] }], { turn: 7 });
    order(s);
    const or = bf(s, 'Rampant Rejuvenator', 1), mr = s.findAny('Rampant Rejuvenator', 0);
    s.setup({ type: 'counter', seat: 1, iid: or, kind: '+1/+1', delta: 2 }); chars(s, or);
    s.will(/search/i, q(s, (x) => { s.note(`asked seat ${s.t.players[s.snap!.pending!.seat].name}, up to ${x.max}`); return [x.among.find((i: string) => s.name(i) === 'Forest'), x.among.find((i: string) => s.name(i) === 'Mountain')]; }), 1);
    s.put('Living Death', 0, {}, { pay: n(5, 'Swamp') }); s.pass(2); s.show('Living Death resolved'); chars(s, mr); gy(s); gy(s, 1); exileZ(s); exileZ(s, 1); stack(s);
    s.settle(); s.show('trigger resolved'); all(s, 1); chars(s, mr); lib(s, 1, 3); zone(s, 'hand');
  },
  'R5-072': () => {
    const s = new S('R5-072', [{ battlefield: ['Stridehangar Automaton', ...n(4, 'Forest')], hand: ['Mutagen Man, Living Ooze'] }, {}], { turn: 5 });
    order(s);
    const au = bf(s, 'Stridehangar Automaton'), mm = s.findAny('Mutagen Man, Living Ooze', 0);
    s.note(`cost with X=2: ${JSON.stringify(s.cost(mm, 0, { x: 2 }))}`);
    s.put(mm, 0, { x: 2 }, { pay: n(4, 'Forest') }); s.resolveTop(); s.show('Mutagen Man resolved, trigger'); s.settle(); s.show('trigger resolved'); all(s);
    const muts = () => toks(s, 'Mutagen'), th = () => toks(s, 'Thopter')[0];
    s.note(`Mutagen tokens ${muts().length}, Thopter tokens ${toks(s, 'Thopter').length}; untapped Forests ${perms(s, 'Forest').filter((i) => !s.t.cards[i].tapped).length}`);
    const [a, b] = muts(); s.abilities(a); const ai = idx(s, a, (x) => x.kind === 'activated');
    s.will(/sacrifice/i, q(s, (x) => x.among.slice(0, 1)), 0, true);
    s.will(/target/i, obj(s, th()), 0);
    s.use(a, ai, 0, { pay: [] }); s.show('first activation'); stack(s);
    s.note('try (check): the second token while the first ability is on the stack'); s.will(/target/i, obj(s, mm), 0); tried(s, () => s.use(b, ai, 0, { pay: [], hold: true })); s.show('after the try'); stack(s);
    s.rules = s.rules.filter((r) => !(r.when.toString().includes('target') && !r.used));
    s.resolveTop(); s.show('first resolved'); chars(s, th());
    s.will(/target/i, obj(s, mm), 0);
    s.use(b, ai, 0, { pay: [] }); s.show('second activation'); stack(s); s.resolveTop(); s.show('second resolved'); all(s); s.note(`Mutagen tokens ${muts().length}`); gy(s);
  },
  'R5-073': () => {
    const s = new S('R5-073', [{ battlefield: ['Courser of Kruphix', 'Restless Prairie', ...n(3, 'Forest'), 'Plains'], hand: ["Estrid's Invocation", 'Forest'], library: n(30, 'Island') }, {}], { turn: 5 });
    trim(s, 0, 30);
    order(s); noblock(s); deals(s);
    const co = bf(s, 'Courser of Kruphix'), rp = bf(s, 'Restless Prairie'), es = s.findAny("Estrid's Invocation", 0);
    const copyQ = q(s, (x) => { if (x.kind === 'may') return true; const a = x.among ?? []; return x.kind === 'choose_option' ? 0 : [a.find((i: string) => i === co)]; });
    s.note('SETUP METHOD: "Estrid\'s Invocation entered last turn as a copy of Courser" is made by the engine itself: it is cast on your turn 5 (paid by hand, no land tapped), then the game goes on to your turn 7 upkeep. Nothing of this is part of the play.');
    s.will(/copy|Invocation|enter/i, copyQ, 0);
    s.put(es, 0, {}, { pay: 'self' }); s.resolveTop(); s.settle(); s.show('setup: turn 5, Invocation on the battlefield'); chars(s, es);
    s.will(/exile|Invocation/i, yes(s), 0);
    s.will(/copy|enter/i, copyQ, 0);
    startAt(s, 6, 1, 'end'); enter(s, 'upkeep'); s.t.turn; who(s); s.show('your upkeep, turn 7'); stack(s); s.note(`life: ${s.t.players[0].life}`);
    s.resolveTop(); s.show('upkeep trigger resolved'); chars(s, es); chars(s, co); s.note(`lands untapped: ${s.t.players[0].zones.battlefield.filter((i) => ['Forest', 'Plains', 'Restless Prairie'].includes(s.name(i))).map((i) => `${s.name(i)} ${s.t.cards[i].tapped ? 'T' : 'u'}`).join(', ')}`);
    goMain(s); hands(s);
    const f = s.t.players[0].zones.hand.find((i) => s.name(i) === 'Forest'); s.land(f); s.show('Forest played'); stack(s); s.settle(); s.show('both resolved'); lives(s);
    s.abilities('Restless Prairie');
    s.use(rp, idx(s, rp), 0, { pay: ['Forest', 'Forest', 'Forest', 'Plains'] }); s.settle(); s.show('Prairie animated'); chars(s, rp);
    enter(s, 'beginning_of_combat');
    s.note('try (check): the returned Invocation as an attacker'); s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: es, defender: 1 }, { iid: rp, defender: 1 }, { iid: co, defender: 1 }] }, 'tries to attack with the Invocation too');
    s.attack([rp, co]); s.show('attack, trigger'); stack(s); s.settle(); s.show('trigger resolved'); chars(s, rp); chars(s, co); chars(s, es); toMain2(s); s.show('after damage'); lives(s);
  },
  'R5-074': () => {
    const s = new S('R5-074', [{ battlefield: ['Elspeth, Storm Slayer', 'Lab Bear', 'Forest', 'Forest', 'Mountain', 'Plains'], hand: ['Kitt Kanto, Mayhem Diva'] }, { battlefield: ['Lab Elf'] }], { turn: 7 });
    order(s); deals(s);
    const el = bf(s, 'Elspeth, Storm Slayer'), bear = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf', 1), kk = s.findAny('Kitt Kanto, Mayhem Diva', 0);
    s.setup({ type: 'counter', seat: 0, iid: el, kind: 'loyalty', delta: 5 - (s.t.cards[el].counters.loyalty ?? 0) });
    s.note(`cost: ${JSON.stringify(s.cost(kk, 0, {}))}`);
    s.put(kk, 0, {}, { pay: ['Forest', 'Forest', 'Mountain', 'Plains'] }); s.resolveTop(); s.show('Kitt Kanto resolved, trigger'); s.settle(); s.show('trigger resolved'); all(s);
    s.abilities('Elspeth, Storm Slayer');
    s.use(el, idx(s, el, (a) => a.kind === 'activated'), 0, { pay: [] }); s.settle(); s.show('+1 resolved'); chars(s, el); s.note(`tokens: ${s.t.players[0].zones.battlefield.filter((i) => ['Citizen', 'Soldier'].includes(s.name(i))).map((i) => s.name(i)).join(', ')}`);
    const cit = toks(s, 'Citizen');
    s.will(/tap/i, q(s, (x) => { if (x.kind === 'may') return true; s.note(`offers ${x.among.map((i: string) => s.label(i)).join(', ')} ${x.min}-${x.max}; stack: ${s.snap?.stack.items.map((i: any) => i.text).join(' | ')}; any target chosen yet: ${JSON.stringify(s.snap?.stack.items.map((i: any) => i.targets))}`); return cit.slice(0, 2); }), 0, true);
    s.will(/target/i, obj(s, bear), 0);
    enter(s, 'beginning_of_combat'); s.show('combat trigger on the stack'); stack(s); s.resolveTop(); s.show('first trigger resolved'); stack(s); who(s); s.note(`Citizens tapped: ${cit.map((i) => s.t.cards[i].tapped)}`);
    s.note('(the next declaration may be asked for by the game as soon as the second trigger is done: the answers below try an attack without Lab Bear first)');
    let k = 0;
    s.will(/attack .*with which creatures/i, q(s, (x) => { k++; s.note(`attack question ${k} "${x.text}" must: ${JSON.stringify(x.must ?? '')}; try ${['no attackers at all', 'Lab Bear'][Math.min(k, 2) - 1]}`); return k === 1 ? [] : [bear]; }), 0, true);
    s.will(/block with which/i, obj(s, elf), 1); s.will(/blocks which attacker/i, 'Lab Bear', 1);
    s.will(/divide|assign|damage/i, q(s, (x) => { s.note(`parts ${x.parts?.map((p: any) => p.label).join(' | ')} total ${x.total} preset ${x.preset?.join('/')}`); return x.parts.map((p: any) => (/Elf/.test(p.label) ? 1 : 3)); }), 0);
    s.resolveTop(); s.replies(); s.show('second trigger resolved (the game may have flowed on into combat)'); chars(s, bear);
    s.note('(if the game has not asked for attackers yet, the script declares them now)'); if (s.t.step === 'beginning_of_combat') { s.act({ kind: 'advance', seat: 0, until: 'declare_attackers' }, 'goes to the declaration of attackers'); s.replies(); } s.show('after the declaration, blocks and damage'); who(s); lives(s); gy(s, 1); gy(s);
  },
  'R5-075': () => {
    const s = new S('R5-075', [{ battlefield: ["Innkeeper's Talent", 'Fynn, the Fangbearer', ...n(4, 'Forest')] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }], { turn: 6 });
    order(s); deals(s); noblock(s);
    const ta = bf(s, "Innkeeper's Talent"), fy = bf(s, 'Fynn, the Fangbearer');
    s.setup({ type: 'choose', seat: 0, iid: ta, key: 'level', value: '2' });
    s.abilities("Innkeeper's Talent");
    const lv = s.behaviourOf(s.t.cards[ta].defId)!.faces[0].abilities.map((a: any, i: number) => ({ a, i })).filter((x: any) => x.a.kind === 'activated');
    s.use(ta, lv.at(-1).i, 0, { pay: n(4, 'Forest') }); s.show('level 3 ability on the stack'); stack(s); s.settle(); s.show('resolved'); s.note(`Talent level: ${s.t.cards[ta].chosen?.level}`);
    s.will(/target/i, obj(s, fy), 0);
    enter(s, 'beginning_of_combat'); s.show('Talent trigger'); stack(s); s.settle(); s.show('trigger resolved'); chars(s, fy);
    s.attack([fy]); s.show('Fynn attacks'); stack(s); give(s, 1);
    s.will(/target/i, obj(s, fy), 1); s.will(/pay/i, q(s, () => true), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast, ward'); stack(s); lower(s, 1); s.resolveTop(); s.show('ward resolved'); stack(s); gy(s, 1); chars(s, fy);
    s.settle(); blk(s, []); upto(s, 'combat_damage'); s.replies(); s.show('after damage'); stack(s); s.settle(); s.show('Fynn trigger resolved'); lives(s); s.note(`Opp poison: ${s.t.players[1].poison}; Opp lost: ${!!s.t.players[1].lost}`);
  },
  'R5-076': () => {
    const s = new S('R5-076', [{ battlefield: ['Absorbing Man and Titania', 'Lab Elf', 'Mountain', 'Forest'], hand: ['Volcanic Spite', 'Mountain'], library: n(30, 'Forest') }, { battlefield: ['Lab Dragon'] }], { turn: 7 });
    trim(s, 0, 30);
    order(s); deals(s);
    const am = bf(s, 'Absorbing Man and Titania'), elf = bf(s, 'Lab Elf'), dr = bf(s, 'Lab Dragon', 1), hm = s.findAny('Mountain', 0, 'hand');
    s.will(/target/i, obj(s, dr), 0);
    s.will(/bottom/i, q(s, (x) => (x.kind === 'may' ? true : [hm])), 0, true);
    s.put('Volcanic Spite', 0, {}, { pay: ['Mountain', 'Forest'] }); s.resolveTop(); s.show('Spite resolved'); chars(s, dr); hands(s); lib(s, 0, 2); s.note(`bottom of library: ${s.name(s.t.players[0].zones.library.at(-1)!)}`);
    s.to('beginning_of_combat');
    s.will(/block with which/i, obj(s, dr), 1); s.will(/blocks which attacker/i, 'Lab Elf', 1);
    s.attack([am, elf]); s.show('attack'); stack(s); s.settle(); blk(s, [[dr, elf]]); upto(s, 'combat_damage'); s.replies(); s.show('after damage'); lives(s); gy(s); gy(s, 1); chars(s, am); all(s, 1);
    for (const e of s.lines.filter((l) => /damage|deals/i.test(l) && /log:/.test(l))) s.note(`log repeated: ${e.trim()}`);
  },
  'R5-077': () => {
    const s = new S('R5-077', [{ battlefield: ['Panoptic Projektor', 'High Market', ...n(5, 'Forest')], hand: ['Thelonite Hermit'] }, {}], { turn: 7 });
    order(s);
    const pj = bf(s, 'Panoptic Projektor'), hm = bf(s, 'High Market'), th = s.findAny('Thelonite Hermit', 0);
    s.abilities('Panoptic Projektor'); s.abilities('High Market');
    s.use(pj, idx(s, pj), 0, { pay: [] }); s.settle(); s.show('Projektor ability resolved');
    s.note(`cost face down: ${JSON.stringify(s.cost(th, 0, { faceDown: 'morph' }))}`);
    s.put(th, 0, { faceDown: 'morph' }, { pay: [] }); s.show('face-down spell'); s.resolveTop(); s.settle(); s.show('resolved'); chars(s, th); s.note(`tapped Forests: ${perms(s, 'Forest').filter((i) => s.t.cards[i].tapped).length}`);
    s.act({ kind: 'turn_face_up', seat: 0, iid: th, pay: { sources: s.sources(n(5, 'Forest'), 0) } }, 'turns it face up'); s.replies(); s.show('face up'); chars(s, th); stack(s); who(s);
    const saps = () => { const t = toks(s, 'Saproling'); s.note(`Saprolings ${t.length}: ${t.map((i) => `${s.chars(i).power}/${s.chars(i).toughness}`).join(', ')}`); };
    s.resolveTop(); s.show('first trigger resolved'); stack(s); saps();
    s.will(/sacrifice/i, named(s, th), 0);
    s.use(hm, idx(s, hm, (a) => a.kind === 'activated' && !a.isManaAbility), 0, { pay: [] }); s.show('High Market activated'); stack(s); s.resolveTop(); s.show('High Market resolved'); lives(s); saps(); stack(s);
    s.resolveTop(); s.show('second trigger resolved'); saps(); lives(s); gy(s);
  },
  'R5-078': () => {
    const s = new S('R5-078', [{ battlefield: ['Solid Ground', 'Toph, Earthbending Master', 'Lab Bear', ...n(4, 'Forest')], hand: ['Forest'] }, {}, {}], { turn: 6 });
    order(s); for (const k of [1, 2]) noblock(s, k); deals(s);
    const bear = bf(s, 'Lab Bear'), f = perms(s, 'Forest')[0], hf = s.findAny('Forest', 0, 'hand'), toph = bf(s, 'Toph, Earthbending Master');
    const xp = () => { const p: any = s.t.players[0]; s.note(`your experience counters: ${p.counters?.experience ?? p.experience ?? JSON.stringify(p.counters ?? {})}`); };
    s.abilities('Toph, Earthbending Master'); xp();
    s.to('beginning_of_combat'); who(s);
    s.will(/target/i, obj(s, f), 0);
    s.attack([bear]); s.show('attack, Toph trigger'); stack(s); s.note(`the targeted Forest is ${f}`); s.resolveTop(); s.show('Toph trigger resolved'); chars(s, f); gy(s); stack(s); xp();
    let k = 0; while (s.snap?.stack.items.length && k++ < 5) { s.resolveTop(); s.show('next trigger resolved'); s.note(`Forest is in ${s.zoneOf(f)}`); chars(s, f); stack(s); xp(); }
    blk(s, []); if (s.t.step !== 'main2') upto(s, 'main2'); s.show('postcombat main'); lives(s); who(s);
    s.land(hf); s.show('Forest played from hand'); stack(s); s.settle(); s.show('resolved'); xp(); s.note(`your Forests on the battlefield: ${perms(s, 'Forest').length}`); all(s);
  },
  'R5-079': () => {
    const s = new S('R5-079', [{ battlefield: ['Ancient Greenwarden', ...n(6, 'Forest')], graveyard: ['Bojuka Bog', 'Swamp'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'], graveyard: ['Lab Bear', 'Lightning Bolt'] }], { turn: 8 });
    order(s);
    const gw = bf(s, 'Ancient Greenwarden'), bog = s.findAny('Bojuka Bog', 0, 'graveyard'), sw = s.findAny('Swamp', 0, 'graveyard');
    s.will(/which player|target/i, obj(s, 'p0'), 0); s.will(/which player|target/i, obj(s, 'p1'), 0);
    s.land(bog); s.show('Bog played from graveyard'); chars(s, bog); stack(s); who(s);
    give(s, 1); s.will(/target/i, obj(s, gw), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); lower(s, 1); s.resolveTop(); s.show('Swords resolved'); lives(s); exileZ(s); stack(s);
    s.resolveTop(); s.show('first Bog trigger resolved'); exileZ(s, 0); exileZ(s, 1); gy(s); gy(s, 1); stack(s);
    s.resolveTop(); s.show('second Bog trigger resolved'); exileZ(s, 0); exileZ(s, 1); gy(s); gy(s, 1); chars(s, bog);
    s.note(`try: another land from your graveyard (your graveyard: ${s.t.players[0].zones.graveyard.length} cards). The Swamp that was there is now in ${s.zoneOf(sw)}; the engine is asked to play it from there all the same`); s.land(sw); s.show('after the try');
  },
  'R5-080': () => {
    const s = new S('R5-080', [{ battlefield: [...n(5, 'Mountain'), 'Forest', 'Forest', 'Island', 'Island'], hand: ['Simic Growth Chamber', 'Call Forth the Tempest'], library: ['Forest', "Sakashima's Protege", 'Island', 'Llanowar Elves', 'Mountain', 'Sol Ring', ...n(20, 'Mountain')] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }], { turn: 10 });
    trim(s, 0, 26);
    order(s);
    const gc = s.findAny('Simic Growth Chamber', 0), cf = s.findAny('Call Forth the Tempest', 0), fo = perms(s, 'Forest')[0], pr = s.findAny("Sakashima's Protege", 0, 'library'), el = s.findAny('Llanowar Elves', 0, 'library');
    s.will(/return/i, q(s, (x) => (x.kind === 'may' ? true : [fo])), 0);
    s.land(gc); s.show('Growth Chamber played'); stack(s); s.settle(); s.show('trigger resolved'); hands(s);
    let copyWhat = gc;
    s.will(/enters as a copy/i, q(s, (x) => { if (x.kind === 'may') return true; const a = x.among ?? []; s.note(`may copy: ${a.map((i: string) => s.label(i)).join(', ')}`); return x.kind === 'choose_option' ? 0 : [a.find((i: string) => i === copyWhat)]; }), 0, true);
    s.will(/cast/i, (x: any) => { s.note(`question ${x.kind} "${x.text}" ${JSON.stringify(x.options ?? (x.among ?? []).map((i: string) => s.label(i)))}`); if (x.kind === 'may') return true; if (x.kind === 'choose_option') return Math.max(0, x.options.findIndex((o: string) => /^cast/i.test(o))); return x.among.slice(0, 1); }, 0, true);
    s.note(`cost of Call Forth: ${JSON.stringify(s.cost(cf, 0, {}))}`);
    s.put(cf, 0, {}, { pay: [...n(5, 'Mountain'), 'Forest', 'Island', 'Island'] }); s.show('Call Forth cast'); stack(s);
    s.resolveTop(); s.show('first cascade resolved'); stack(s); lib(s, 0, 8); exileZ(s);
    s.resolveTop(); s.show("Protege's cascade resolved"); stack(s); exileZ(s);
    s.resolveTop(); s.show('Elves resolved'); stack(s);
    s.will(/return/i, q(s, (x) => { if (x.kind === 'may') return true; s.note(`offers ${x.among.map((i: string) => `${s.label(i)}${i === pr ? ' (the Protege)' : ''}${i === gc ? ' (the real Chamber)' : ''}`).join(', ')}`); return [pr]; }), 0);
    s.resolveTop(); s.show('Protege resolved (copy)'); chars(s, pr); stack(s); hands(s);
    s.resolveTop(); s.show("the copy's trigger resolved"); hands(s); stack(s);
    s.resolveTop(); s.show('second cascade resolved'); stack(s); exileZ(s);
    s.settle(); s.show('all resolved'); lives(s); hands(s); gy(s); gy(s, 1); all(s); all(s, 1); lib(s, 0, 30);
  },
  'R5-081': () => {
    const s = new S('R5-081', [{ battlefield: ['Pavel Chekov, First Posting', 'Forest', 'Island', 'Island'], hand: ['Divination'], library: ['Forest', 'Island', 'Llanowar Elves', 'Sol Ring', 'Lab Bear'] }, {}, {}], { turn: 5 });
    trim(s, 0, 5);
    order(s);
    let k = 0;
    const answers = [['yes', 'nonland'], ['yes', 'land'], ['no', '']];
    let cur = 0;
    s.will(/Chekov|draw|land|replace/i, (x: any) => { s.note(`question ${x.kind} "${x.text}" ${JSON.stringify(x.options ?? '')} [answers given so far ${cur}]`); const [use, kind] = answers[cur] ?? ['no', '']; if (x.kind === 'may') { if (use === 'no') cur++; return use === 'yes'; } if (x.kind === 'choose_option') { const want = use === 'no' ? /normal|don'?t|no\b|draw a card|keep/i : kind === 'nonland' ? /non-?land/i : /(^|[^-n])\bland\b/i; let j = x.options.findIndex((o: string) => want.test(o)); if (j < 0) { s.note(`SCRIPT? no option for ${use} ${kind}`); j = 0; } cur++; return j; } return x.among?.slice(0, 1) ?? true; }, 0, true);
    startAt(s, 4, 2, 'end'); enter(s, 'upkeep'); who(s); lib(s); hands(s);
    s.act({ kind: 'advance', seat: 0, until: 'main1' }, 'draws (draw step), goes to main'); s.replies(); who(s); hands(s); lib(s);
    s.put('Divination', 0, {}, { pay: ['Forest', 'Island', 'Island'] }); s.resolveTop(); s.show('Divination resolved'); hands(s); lib(s);
  },
  'R5-082': () => {
    const s = new S('R5-082', [{ battlefield: ['Evendo, Waking Haven', ...n(5, 'Forest'), 'Lab Bear'], hand: ['Realmwalker'], library: ['Llanowar Elves', 'Elvish Mystic', 'Forest', ...n(20, 'Forest')] }, {}], { turn: 8 });
    trim(s, 0, 23);
    order(s); deals(s); noblock(s);
    const ev = bf(s, 'Evendo, Waking Haven'), rw = s.findAny('Realmwalker', 0), bear = bf(s, 'Lab Bear'), el = s.findAny('Llanowar Elves', 0, 'library'), my = s.findAny('Elvish Mystic', 0, 'library');
    s.setup({ type: 'counter', seat: 0, iid: ev, kind: 'charge', delta: 10 });
    s.t = { ...s.t, players: s.t.players.map((p: any) => (p.seat === 0 ? { ...p, landsPlayed: 1 } : p)) } as never; s.note('setup: the land play is marked used (landsPlayed 1; check the refusal at the end)');
    s.will(/type/i, q(s, (x) => Math.max(0, x.options?.indexOf('Elf') ?? 0)), 0);
    s.put(rw, 0, {}, { pay: n(3, 'Forest') }); s.show('Realmwalker cast'); s.resolveTop(); s.show('Realmwalker resolved'); s.note(`Realmwalker chosen: ${JSON.stringify(s.t.cards[rw].chosen)}; stack ${s.snap?.stack.items.length ?? 0}`); who(s);
    const top = () => { const t = s.t.players[0].zones.library[0]; s.note(`top of library: ${s.name(t)}; You can see it: ${canSee(s.t, 0, t)}; Opp can see it: ${canSee(s.t, 1, t)}; seats the engine lets look at their top card: ${JSON.stringify(s.snap?.lookTop ?? [])}`); };
    top();
    s.note(`cost of Llanowar Elves from the top: ${JSON.stringify(s.cost(el, 0, {}))}`);
    s.put(el, 0, {}, { pay: ['Forest'] }); s.show('Elves cast from the top'); top(); s.resolveTop(); s.show('Elves resolved'); top();
    s.abilities('Evendo, Waking Haven');
    const acts = s.behaviourOf(s.t.cards[ev].defId)!.faces[0].abilities.map((a: any, i: number) => ({ a, i }));
    const station = acts.find((x: any) => x.a.kind === 'activated' && /station/i.test(JSON.stringify(x.a)))?.i ?? acts.find((x: any) => x.a.kind === 'activated' && !x.a.isManaAbility)?.i;
    const big = acts.find((x: any) => x.a.kind === 'activated' && x.a.isManaAbility && /creature/i.test(JSON.stringify(x.a)))?.i ?? acts.filter((x: any) => x.a.kind === 'activated' && x.a.isManaAbility).at(-1)?.i;
    s.will(/tap|station/i, named(s, rw), 0);
    s.use(ev, station, 0, { pay: [] }); s.settle(); s.show('station resolved'); chars(s, ev);
    s.use(ev, big, 0, { pay: ['Forest'], color: 'G' }); s.show('12+ mana ability'); floating(s); stack(s); chars(s, ev);
    s.note(`cost of Elvish Mystic: ${JSON.stringify(s.cost(my, 0, {}))}`);
    s.put(my, 0, {}, { pay: [] }); s.show('Mystic cast'); floating(s); stack(s); s.resolveTop(); s.show('Mystic resolved'); floating(s); top();
    const t = s.t.players[0].zones.library[0];
    s.note('try (check): play the Forest on top of the library'); s.land(t); s.note(`top card now ${s.name(s.t.players[0].zones.library[0])}`);
    s.to('beginning_of_combat'); who(s); floating(s);
  },
  'R5-083': () => {
    const s = new S('R5-083', [{ command: ['Voja, Jaws of the Conclave'], battlefield: ['Shalai and Hallar', 'Llanowar Elves', 'Parallel Lives', 'Plains', 'Forest'], hand: ['Raise the Alarm'] }, {}], { turn: 8 });
    order(s); deals(s); noblock(s);
    const vo = s.findAny('Voja, Jaws of the Conclave', 0, 'command');
    s.setup({ type: 'move', seat: 0, iids: [vo], to: 'battlefield' }); s.note(`setup: the move out of the command zone itself counts one earlier cast (casts now ${JSON.stringify(Object.values(s.t.players[0].commanderCasts))})`);
    s.put('Raise the Alarm', 0, {}, { pay: ['Plains', 'Forest'] }); s.resolveTop(); s.show('Raise resolved'); s.note(`Soldiers: ${toks(s, 'Soldier').length}`);
    s.will(/target/i, obj(s, 'p1'), 0, true);
    s.to('beginning_of_combat'); hands(s);
    s.attack([vo]); s.show('Voja attacks'); stack(s); s.resolveTop(); s.show('Voja trigger resolved, Shalai triggers'); stack(s); hands(s); all(s);
    s.note(`Shalai triggers on the stack: ${s.snap?.stack.items.filter((i: any) => /Shalai/.test(i.source.name)).length}`);
    s.settle(); s.show('all resolved'); lives(s); hands(s);
    blk(s, []); if (s.t.step !== 'main2') upto(s, 'main2'); s.show('after damage'); lives(s); all(s); s.note(`Voja tapped ${s.t.cards[vo].tapped}; cards in your hand ${s.t.players[0].zones.hand.length}`);
  },
  'R5-084': () => {
    const s = new S('R5-084', [{ battlefield: ['Vaultborn Tyrant', ...n(4, 'Forest'), 'Mountain'], hand: ['Rampant Rejuvenator', 'Lightning Bolt'], library: [...n(10, 'Forest'), ...n(10, 'Mountain')] }, { battlefield: n(4, 'Plains'), hand: ['Bojuka Bog', 'Wrath of God'] }, {}, {}], { turn: 9 });
    trim(s, 0, 20);
    order(s);
    const vt = bf(s, 'Vaultborn Tyrant'), rr = s.findAny('Rampant Rejuvenator', 0), bolt = s.findAny('Lightning Bolt', 0);
    s.will(/attack.*with which/i, obj(s), 0, true);
    s.put(rr, 0, {}, { pay: n(4, 'Forest') }); s.resolveTop(); s.settle(); s.show('Rejuvenator resolved'); chars(s, rr); lives(s); hands(s);
    s.act({ kind: 'advance', seat: 0, until: 'next_turn' }, 'ends the turn'); s.replies(); who(s); if (s.t.step !== 'main1') { s.act({ kind: 'advance', seat: 1, until: 'main1' }, 'Opp goes to main'); s.replies(); } who(s); hands(s);
    s.will(/which player|target/i, obj(s, 'p0'), 1);
    s.land('Bojuka Bog', 1); s.show('Bog played'); stack(s); who(s);
    hold(s, 0); for (let i = 0; i < 5 && s.snap?.stack.priority !== 0; i++) s.pass(); who(s);
    s.will(/target/i, obj(s, rr), 0);
    s.put(bolt, 0, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); stack(s); s.resolveTop(); s.show('Bolt resolved, Rejuvenator trigger'); stack(s); gy(s);
    s.will(/search/i, q(s, (x) => { s.note(`up to ${x.max} → ${x.to}`); return [x.among.find((i: string) => s.name(i) === 'Forest'), x.among.find((i: string) => s.name(i) === 'Mountain')]; }), 0);
    s.resolveTop(); s.show('Rejuvenator trigger resolved'); stack(s); gy(s);
    lower(s, 0); s.resolveTop(); s.show('Bog trigger resolved'); exileZ(s); gy(s); gy(s, 1);
    s.put('Wrath of God', 1, {}, { pay: n(4, 'Plains') }); s.resolveTop(); s.show('Wrath resolved'); stack(s); gy(s); s.settle(); s.show('triggers resolved'); lives(s); hands(s); all(s); gy(s);
    for (const i of s.t.players[0].zones.battlefield.filter((x) => s.name(x) === 'Vaultborn Tyrant')) chars(s, i);
  },
});
