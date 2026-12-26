// @ts-nocheck
// a transcript script, run with tsx
import { withGrantedAbilities } from '@/rules/engine/statics';
import { Stage, play } from '../stage';
import { strictSources } from '../../../engine/manaSources';
import { canSee } from '@/game/view';
import { altCosts } from '../../../engine/altCosts';
import { landsLeft } from '../../../engine/timing';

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

const goMain2 = (s: Stage) => { if (s.t.step !== 'main2') walk(s, 'main2'); who(s); };
const aims = (s: Stage) => s.note(`targets on stack: ${s.snap?.stack.items.map((i) => `${i.source.name}: ${Object.values(i.targets ?? {}).flat().map((t: any) => t.iid ? s.name(t.iid) : t.seat !== undefined ? s.t.players[t.seat].name : t.stackId).join(', ')}`).join(' || ') || 'none'}`);

const all = (s: Stage) => { s.show(); lives(s); hands(s); for (const p of s.t.players) { if (p.zones.graveyard.length) zone(s, 'graveyard', p.seat); if (p.zones.exile.length) zone(s, 'exile', p.seat); } };
const stack = (s: Stage) => s.note(`stack (bottom→top): ${s.snap?.stack.items.map((i) => `${i.source.name}[${s.t.players[i.controller].name}] ${i.kind === 'spell' ? '(spell)' : i.text}`).join(' || ') || 'empty'}; priority ${s.snap?.stack.priority === null || s.snap?.stack.priority === undefined ? '-' : s.t.players[s.snap.stack.priority].name}`);
const acts = (s: Stage, a: any, label: string) => { s.act(a, label); if (s.snap?.pending) { s.replies(); } };
const attempt = (s: Stage, f: () => unknown) => { const before = s.errors.length; f(); if (s.snap?.pending) { s.note(`(it asks: ${s.question?.text})`); s.act({ kind: 'cancel', seat: s.snap.pending.seat }, 'cancels'); } s.note(s.errors.length > before ? 'refused' : 'NOT refused'); };
const cnt = (s: Stage, iid: string, kind: string, delta: number, seat = 0) => s.setup({ type: 'counter', seat: seat as never, iid, kind, delta });
const tg = (s: Stage, seat: number, ...ids: string[]) => s.will(/target(?!:)/i, obj(s, ...ids), seat as never);

console.log('# (as the table models it, a card being cast stays listed in its caster\'s hand until the spell leaves the stack; "goes on" is the active player passing to a later step)');
console.log('# (the "cost …" words in a cast line are this script\'s own reckoning; for a cast through a permission (plot) the engine\'s notes say what it really took)');
play({
  'R5-167': () => {
    const s = new S('R5-167', [{ battlefield: ['Mondrak, Glory Dominus', 'Lab Relic', ...n(3, 'Plains')], hand: ["Teferi's Protection", 'Bovine Intervention'] }, { battlefield: ['Lab Bear', ...n(2, 'Plains')], hand: ['Bovine Intervention'] }], { turn: 6 });
    order(s); noblock(s, 0);
    const mon = bf(s, 'Mondrak, Glory Dominus'), rel = bf(s, 'Lab Relic'), bear = bf(s, 'Lab Bear', 1);
    startAt(s, 5, 0, 'end'); goTurn(s, 6, 'main1'); who(s);
    tg(s, 1, mon); s.put('Bovine Intervention', 1, {}, { pay: n(2, 'Plains') }); stack(s); who(s);
    if (s.snap?.stack.priority === 1) s.pass(); who(s);
    s.put("Teferi's Protection", 0, {}, { pay: n(3, 'Plains') }); stack(s); s.resolveTop(); s.show("Teferi's Protection resolved"); zone(s, 'phased'); zone(s, 'exile'); zone(s, 'graveyard'); stack(s);
    s.resolveTop(); s.show('Opp Bovine leaves the stack'); zone(s, 'graveyard', 1); all(s);
    s.attack([bear], 0); s.show('attack declared'); walk(s, 'main2'); s.show('after combat'); lives(s);
    goTurn(s, 7, 'main1'); s.show('your turn 7 main'); zone(s, 'phased'); chars(s, mon); chars(s, rel); s.note(`your Plains: ${perms(s, 'Plains').map((i) => (s.t.cards[i].tapped ? 'tapped' : 'untapped')).join(', ')}`); lives(s);
    s.note(`Mondrak can be declared as attacker? (not declared; it is on the battlefield untapped: ${!!bf(s, 'Mondrak, Glory Dominus') && !s.t.cards[mon].tapped})`);
    tg(s, 0, rel); s.put('Bovine Intervention', 0, {}, { pay: n(2, 'Plains') }); s.settle(); s.show('your Bovine resolved'); zone(s, 'graveyard'); for (const i of perms(s, 'Ox')) chars(s, i); s.note(`Ox tokens: yours ${perms(s, 'Ox').length}, Opp ${perms(s, 'Ox', 1).length}`);
    s.note('(after the facts: go to combat and attack with Mondrak, to show it can)'); s.attack([mon]); s.show('attack try'); 
  },
  'R5-168': () => {
    const s = new S('R5-168', [{ battlefield: ['Tyvar the Bellicose', 'Haldir, Lórien Lieutenant', 'Llanowar Elves', ...n(5, 'Forest')], hand: ['Vitalize'] }, {}, {}, {}], { turn: 7 });
    order(s); noblock(s, 1); noblock(s, 2); noblock(s, 3); deals(s);
    const tyv = bf(s, 'Tyvar the Bellicose'), hal = bf(s, 'Haldir, Lórien Lieutenant'), elf = bf(s, 'Llanowar Elves');
    cnt(s, hal, '+1/+1', 2); s.show('start'); chars(s, hal); chars(s, elf); chars(s, tyv);
    s.put('Vitalize', 0, {}, { pay: ['Llanowar Elves'] }); stack(s); chars(s, elf); s.show('Vitalize cast');
    s.resolveTop(); s.show('top of stack resolved'); chars(s, elf); stack(s);
    s.settle(); s.show('stack empty'); chars(s, elf);
    s.note('activate Haldir: 5 Forests and Llanowar Elves again');
    s.use(hal, idx(s, hal), 0, { pay: [...n(5, 'Forest'), 'Llanowar Elves'] }); stack(s); chars(s, elf); s.settle(); s.show('Haldir ability resolved'); chars(s, tyv); chars(s, hal); chars(s, elf);
    enter(s, 'beginning_of_combat'); stack(s); s.settle(); who(s);
    s.attack([[tyv, 1], [hal, 2]]); s.show('attack'); stack(s); chars(s, tyv); chars(s, hal); chars(s, elf);
    s.settle(); s.show('attack triggers resolved'); chars(s, tyv); chars(s, hal); chars(s, elf); s.note(`tapped? Tyvar ${!!s.t.cards[tyv].tapped}, Haldir ${!!s.t.cards[hal].tapped}`);
    fin(s); s.show('after damage'); lives(s);
  },
  'R5-169': () => {
    const s = new S('R5-169', [{ battlefield: n(3, 'Mountain'), hand: ['Lightning Bolt', 'Untimely Malfunction'] }, { battlefield: n(3, 'Island'), hand: ["You Find the Villains' Lair"] }], { turn: 5 });
    order(s);
    const bolt = s.findAny('Lightning Bolt', 0), lair = s.findAny("You Find the Villains' Lair", 1), um = s.findAny('Untimely Malfunction', 0);
    tg(s, 0, 'p1'); s.put(bolt, 0, {}, { pay: ['Mountain'] }); stack(s); s.pass(); who(s);
    s.will(/choose|mode/i, word(s, /counter/i), 1);
    s.will(/target/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify((q.among ?? []).map((i: string) => s.label(i)))}`); return [q.among.find((i: string) => s.label(i) === 'Lightning Bolt')]; }, 1);
    s.put(lair, 1, {}, { pay: n(3, 'Island') }); stack(s); s.pass(); who(s);
    s.will(/choose|mode/i, word(s, /change the target/i), 0);
    s.will(/target/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify((q.among ?? []).map((i: string) => s.label(i)))} ${q.min}-${q.max}`); return [q.among.find((i: string) => s.label(i) === "You Find the Villains' Lair")]; }, 0);
    s.put(um, 0, {}, { pay: n(2, 'Mountain') }); stack(s); s.note('(Untimely Malfunction is cast; questions asked while casting are above)');
    s.will(/target|change/i, (q: any) => { const off = (q.among ?? []).map((i: string) => s.label(i)); s.note(`asked at resolution: ${q.kind} "${q.text}" offers ${JSON.stringify(q.options ?? off)} ${q.min ?? ''}-${q.max ?? ''} none=${q.none ?? '-'}`); if (q.kind === 'may') return true; if (q.kind === 'choose_option') { const k = q.options.findIndex((o: string) => /Untimely/.test(o)); return Math.max(0, k); } return [q.among.find((i: string) => s.label(i) === 'Untimely Malfunction') ?? q.among[0]]; }, 0);
    s.resolveTop(); s.show('Untimely Malfunction resolved'); stack(s); zone(s, 'graveyard'); zone(s, 'graveyard', 1);
    s.resolveTop(); s.show('next item resolved (Lair)'); stack(s); zone(s, 'graveyard'); zone(s, 'graveyard', 1); lives(s);
    s.settle(); s.show('empty'); all(s);
  },
  'R5-170': () => {
    const s = new S('R5-170', [{ battlefield: ['Ba Sing Se', ...n(3, 'Forest')] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 5 });
    order(s);
    const ba = bf(s, 'Ba Sing Se'); s.abilities('Ba Sing Se');
    s.will(/target|earthbend/i, asked(s, () => [ba]), 0);
    s.use(ba, idx(s, ba), 0, { pay: n(3, 'Forest') }); s.show('earthbend on the stack'); stack(s); chars(s, ba);
    s.pass(); who(s);
    s.note('Opp tries Swords to Plowshares on Ba Sing Se with the ability on the stack'); tg(s, 1, ba);
    attempt(s, () => s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] })); zone(s, 'hand', 1); s.rules = s.rules.filter((r) => r.seat !== 1);
    hold(s, 1); s.pass(); s.resolveTop(); s.show('earthbend resolved'); chars(s, ba); who(s);
    s.note('You pass priority in the main phase'); if (s.snap?.stack.priority === 0) s.pass(); who(s);
    tg(s, 1, ba); s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); stack(s); lower(s, 1);
    s.resolveTop(); s.show('Swords resolved'); lives(s); zone(s, 'exile'); stack(s); s.settle(); s.show('return trigger resolved'); lives(s); zone(s, 'exile'); const nb = bf(s, 'Ba Sing Se'); chars(s, nb); s.note(`Ba Sing Se tapped: ${!!(nb && s.t.cards[nb].tapped)}; counters ${JSON.stringify(nb ? s.t.cards[nb].counters : {})}`);
  },
  'R5-171': () => {
    const s = new S('R5-171', [{ battlefield: ['Ojer Axonil, Deepest Might', ...n(4, 'Mountain'), ...n(2, 'Swamp')], hand: ['Lightning Bolt', 'Deadly Dispute'], library: n(5, 'Lab Bear') }, {}], { turn: 7 });
    order(s);
    const ax = bf(s, 'Ojer Axonil, Deepest Might'); s.abilities('Ojer Axonil, Deepest Might // Temple of Power');
    tg(s, 0, 'p1'); s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); stack(s); who(s);
    s.will(/sacrifice/i, asked(s, () => [ax]), 0);
    s.put('Deadly Dispute', 0, {}, { pay: n(2, 'Swamp') }); stack(s); zone(s, 'graveyard');
    s.resolveTop(); s.show('first item resolved'); chars(s, ax); stack(s); hands(s);
    s.resolveTop(); s.show('second item resolved'); chars(s, ax); stack(s); hands(s); s.note(`Treasures: ${toks(s, 'Treasure').length}`); s.note(`land plays the engine says You have left this turn: ${landsLeft({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 0)}`);
    s.resolveTop(); s.show('third item resolved'); lives(s); stack(s);
    const tp = bf(s, 'Temple of Power') ?? ax; chars(s, tp); s.note(`Temple tapped: ${!!s.t.cards[tp].tapped}; untapped Mountains: ${perms(s, 'Mountain').filter((i) => !s.t.cards[i].tapped).length}`);
    s.abilities('Temple of Power'); const face = s.t.cards[tp].faceIndex ?? 1;
    const ti = s.behaviourOf(s.t.cards[tp].defId)!.faces[face].abilities.findIndex((a: any) => a.kind === 'activated' && !a.isManaAbility);
    s.note('try the last ability of Temple of Power'); attempt(s, () => s.use(tp, ti, 0, { pay: n(3, 'Mountain') })); s.show('after the try');
  },
  'R5-172': () => {
    const s = new S('R5-172', [{ battlefield: ['Lab Dragon', ...n(3, 'Mountain')], hand: ['Deflecting Swat'] }, { battlefield: [...n(9, 'Forest'), 'Lab Elf'], hand: ['Apex Altisaur'] }, { battlefield: ['Lab Bear'] }], { turn: 9 });
    order(s);
    const dr = bf(s, 'Lab Dragon'), bear = bf(s, 'Lab Bear', 2), elf = bf(s, 'Lab Elf', 1), sw = s.findAny('Deflecting Swat', 0), al = s.findAny('Apex Altisaur', 1);
    startAt(s, 8, 0, 'end'); goTurn(s, 9, 'main1'); who(s);
    tg(s, 1, dr); s.put(al, 1, {}, { pay: n(9, 'Forest') }); stack(s); s.resolveTop(); s.show('Altisaur resolved, trigger'); stack(s); who(s);
    for (let i = 0; i < 3 && s.snap?.stack.priority !== 0; i++) s.pass(); who(s);
    s.note(`Swat cost: ${JSON.stringify(s.cost(sw, 0)?.lines)}; other ways: ${JSON.stringify(altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 0, sw).map((a) => a.label))}`);
    s.will(/target/i, (q: any) => { s.note(`casting Swat: ${q.kind} "${q.text}" offers ${JSON.stringify((q.among ?? []).map((i: string) => s.label(i)))}`); return [q.among[0]]; }, 0);
    s.put(sw, 0, {}, { pay: n(3, 'Mountain') }); stack(s);
    s.will(/target|change|choose/i, (q: any) => { const off = (q.among ?? []).map((i: string) => s.label(i)); s.note(`asked: ${q.kind} "${q.text}" offers ${JSON.stringify(q.options ?? off)} ${q.min ?? ''}-${q.max ?? ''} none=${q.none ?? '-'} greyed ${JSON.stringify(q.left ? Object.entries(q.left).map(([i, w]) => `${s.label(i)}: ${w}`) : [])}`); if (q.kind === 'may') return true; if (q.kind === 'choose_option') return Math.max(0, q.options.findIndex((o: string) => /Bear/.test(o))); return [bear]; }, 0, true);
    s.resolveTop(); s.show('Swat resolved'); stack(s); zone(s, 'graveyard');
    tg(s, 1, dr); s.resolveTop(); s.show('enters ability resolved'); stack(s); chars(s, al); chars(s, dr); zone(s, 'graveyard', 2); who(s);
    s.will(/target/i, asked(s, () => []), 1);
    s.resolveTop(); s.show('first enrage resolved'); stack(s); chars(s, al); zone(s, 'graveyard'); who(s);
    s.settle(); s.show('all resolved'); chars(s, al); chars(s, elf); all(s);
  },
  'R5-173': () => {
    const s = new S('R5-173', [{ battlefield: ['Yarus, Roar of the Old Gods', ...n(3, 'Forest')], hand: ['Hooded Hydra'], library: n(5, 'Lab Bear') }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }], { turn: 6 });
    order(s); noblock(s);
    const hy = s.findAny('Hooded Hydra', 0);
    s.note(`face-down cost: ${JSON.stringify(s.cost(hy, 0, { faceDown: 'morph' })?.lines)}`);
    s.put(hy, 0, { faceDown: 'morph' }, { pay: n(3, 'Forest') }); stack(s); s.resolveTop(); s.show('resolved'); chars(s, hy);
    s.attack([hy]); s.show('attack'); walk(s, 'combat_damage'); s.show('damage'); stack(s); lives(s); s.settle(); s.show('trigger resolved'); lives(s); hands(s);
    goMain2(s); hold(s, 1); who(s); if (s.snap?.stack.priority === 0) s.pass(); who(s);
    tg(s, 1, hy); s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); stack(s); lower(s, 1);
    s.resolveTop(); s.show('Bolt resolved'); zone(s, 'graveyard'); stack(s); s.settle(); s.show('Yarus trigger resolved'); chars(s, hy); zone(s, 'graveyard'); s.note(`tokens: ${s.t.players[0].zones.battlefield.map((i) => s.name(i)).join(', ')}`);
  },
  'R5-174': () => {
    const s = new S('R5-174', [{ battlefield: ['Ilharg, the Raze-Boar', "Conjurer's Closet", ...n(5, 'Mountain')], hand: ['Lab Dragon'] }, {}, {}, {}], { turn: 8 });
    order(s, /owner's hand/i, /Closet/i); noblock(s, 1); noblock(s, 2); noblock(s, 3); deals(s);
    const il = bf(s, 'Ilharg, the Raze-Boar'), dr = s.findAny('Lab Dragon', 0);
    s.will(/put|creature card|onto/i, asked(s, (q) => (q.kind === 'may' ? true : [dr])), 0);
    s.will(/who|which (player|opponent)|attack(ing)? (which|whom)|defend/i, asked(s, (q) => (q.kind === 'choose_option' ? q.options.findIndex((o: string) => /Cara/.test(o)) : ['p2'])), 0);
    enter(s, 'beginning_of_combat'); s.attack([[il, 1]]); s.show('attack'); stack(s); s.settle(); s.show('Ilharg trigger resolved'); chars(s, dr); s.note(`combat: ${JSON.stringify(s.snap?.overlay.combat, (_, v) => (typeof v === 'string' && s.t.cards[v] ? s.name(v) : v))}`);
    fin(s); s.show('after damage'); lives(s);
    tg(s, 0, dr);
    s.will(/exile|you may|Closet/i, asked(s, (q) => (q.kind === 'may' ? true : [dr])), 0);
    walk(s, 'end'); s.show('end step'); stack(s); who(s);
    s.resolveTop(); s.show('top resolved'); chars(s, bf(s, 'Lab Dragon')); s.note(`same object id: ${bf(s, 'Lab Dragon') === dr}`); stack(s);
    s.settle(); s.show('second resolved'); if (!bf(s, 'Lab Dragon')) s.note('RUNNER: after the Closet returned it (the engine keeps the same card id), the Ilharg delayed trigger moved Lab Dragon to hand'); hands(s); chars(s, bf(s, 'Lab Dragon')); lives(s);
  },
  'R5-175': () => {
    const s = new S('R5-175', [{ battlefield: ['The Ozolith', ...n(4, 'Forest')], hand: ['Toph, the Blind Bandit'] }, { battlefield: ['Haywire Mite', 'Mountain', 'Forest'], hand: ['Lightning Bolt'] }], { turn: 5 });
    order(s, /put it onto the battlefield/i, /Ozolith/i);
    const oz = bf(s, 'The Ozolith'), mite = bf(s, 'Haywire Mite', 1), of_ = bf(s, 'Forest', 1), toph = s.findAny('Toph, the Blind Bandit', 0);
    const fs = perms(s, 'Forest'), f4 = fs[3];
    tg(s, 0, f4); s.put(toph, 0, {}, { pay: n(3, 'Forest') }); stack(s); s.resolveTop(); s.show('Toph resolved'); stack(s); s.settle(); s.show('earthbend resolved'); chars(s, f4); chars(s, toph);
    hold(s, 1); if (s.snap?.stack.priority === 0) s.pass(); who(s);
    tg(s, 1, f4); s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); stack(s); lower(s, 1);
    s.resolveTop(); s.show('Bolt resolved; triggers'); stack(s);
    s.resolveTop(); s.show('top trigger resolved'); chars(s, oz); chars(s, toph); stack(s); s.settle(); s.show('both resolved'); const nf = s.t.players[0].zones.battlefield.includes(f4) ? f4 : perms(s, 'Forest').at(-1)!; chars(s, f4); s.note(`Forest tapped ${!!s.t.cards[f4].tapped}, counters ${JSON.stringify(s.t.cards[f4].counters)}`); chars(s, oz); chars(s, toph);
    tg(s, 0, toph);
    enter(s, 'beginning_of_combat'); s.show('beginning of combat'); stack(s); who(s);
    s.abilities('Haywire Mite', 1);
    s.pass(); who(s);
    tg(s, 1, oz); s.use(mite, idx(s, mite), 1, { pay: ['Forest'] }); s.show('Mite ability activated'); stack(s); zone(s, 'graveyard', 1);
    s.will(/move|Ozolith|counter/i, asked(s, (q) => (q.kind === 'may' ? true : [toph])), 0);
    s.resolveTop(); s.show('top resolved'); lives(s); stack(s);
    s.resolveTop(); s.show('next resolved'); zone(s, 'exile'); stack(s);
    s.settle(); s.show('stack empty'); chars(s, toph); zone(s, 'exile');
  },
  'R5-176': () => {
    const s = new S('R5-176', [{ battlefield: ['Toski, Bearer of Secrets', 'Lab Bear'], library: n(5, 'Lab Elf') }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 6 });
    order(s); noblock(s);
    const to = bf(s, 'Toski, Bearer of Secrets'), bear = bf(s, 'Lab Bear');
    enter(s, 'beginning_of_combat'); who(s);
    s.note('try: declare Lab Bear alone'); attempt(s, () => declare(s, [bear], 1)); s.show('after the try'); who(s);
    s.attack([to, bear]); s.show('attack'); walk(s, 'combat_damage'); s.show('damage'); lives(s); stack(s); who(s);
    hold(s, 1); if (s.snap?.stack.priority === 0) s.pass(); who(s);
    tg(s, 1, to); s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); stack(s); lower(s, 1);
    s.resolveTop(); s.show('Swords resolved'); lives(s); zone(s, 'exile'); stack(s); s.settle(); s.show('draws resolved'); hands(s); lives(s);
  },
  'R5-177': () => {
    const s = new S('R5-177', [{ battlefield: ['Turntimber Sower', 'Evendo Brushrazer', 'Lab Bear', 'Lab Elf', 'Forest', 'Forest'], library: ['Lightning Bolt', 'Sol Ring', 'Mountain', 'Lab Dragon'] }, {}], { turn: 7 });
    order(s, /Brushrazer \(|exile the top/i, /Sower \(|Plant/i);
    const sow = bf(s, 'Turntimber Sower'), br = bf(s, 'Evendo Brushrazer'), bear = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf');
    const [fa, fb] = perms(s, 'Forest'); s.abilities('Evendo Brushrazer'); s.abilities('Turntimber Sower');
    const bolt = s.findAny('Lightning Bolt', 0, 'library'), sol = s.findAny('Sol Ring', 0, 'library'), mt = s.findAny('Mountain', 0, 'library');
    s.will(/sacrifice/i, asked(s, () => [fa]), 0);
    const mi = idx(s, br, (a) => a.kind === 'activated');
    s.use(br, mi, 0, { pay: [] }); s.show('Brushrazer mana ability'); floating(s); stack(s);
    s.resolveTop(); s.show('top trigger resolved'); stack(s); s.settle(); s.show('both resolved'); floating(s); zone(s, 'exile');
    tg(s, 0, 'p1'); s.put(bolt, 0, {}, { pay: [] }); floating(s); stack(s); s.settle(); s.show('Bolt resolved'); lives(s); floating(s);
    const gf = s.findAny('Forest', 0, 'graveyard'); zone(s, 'graveyard');
    s.will(/target/i, asked(s, () => [gf]), 0);
    s.will(/sacrifice/i, asked(s, () => [...toks(s, 'Plant'), bear, elf]), 0);
    s.use(sow, idx(s, sow), 0, { pay: ['Forest'] }); s.show('Sower activated'); stack(s); floating(s);
    s.resolveTop(); s.show('top resolved'); zone(s, 'exile'); stack(s); s.resolveTop(); s.show('next resolved'); zone(s, 'exile'); stack(s); s.settle(); s.show('all resolved'); hands(s); zone(s, 'exile'); floating(s); s.note(`Plants: ${toks(s, 'Plant').length}`);
    s.put(sol, 0, {}, { pay: [] }); stack(s); s.settle(); s.show('Sol Ring resolved'); floating(s);
    s.act({ kind: 'play_land', seat: 0, iid: mt }, 'plays the exiled Mountain'); s.replies(); s.settle(); s.show('Mountain');
    s.note('try to play the Forest from hand'); attempt(s, () => s.land('Forest')); s.show('end'); hands(s);
  },
  'R5-178': () => {
    const s = new S('R5-178', [{ battlefield: ['Lab Dragon', 'Lab Bear', 'Lab Elf', 'Island', 'Island'], hand: ['U.S.S. Defiant, Mirror Migrant'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 6 });
    order(s); noblock(s);
    const dr = bf(s, 'Lab Dragon'), bear = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf'), de = s.findAny('U.S.S. Defiant, Mirror Migrant', 0);
    s.abilities('U.S.S. Defiant, Mirror Migrant');
    startAt(s, 5, 0, 'end'); goTurn(s, 6, 'main1'); who(s);
    tg(s, 1, dr); s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); stack(s); if (s.snap?.stack.priority === 1) s.pass(); who(s);
    tg(s, 0, dr); s.put(de, 0, {}, { pay: n(2, 'Island') }); stack(s); s.resolveTop(); s.show('Defiant resolved'); stack(s); s.resolveTop(); s.show('enters ability resolved'); zone(s, 'phased'); stack(s);
    s.resolveTop(); s.show('Swords leaves the stack'); lives(s); zone(s, 'exile'); zone(s, 'graveyard', 1);
    goTurn(s, 7, 'main1'); s.show('your turn 7'); zone(s, 'phased'); stack(s); lives(s); chars(s, de); chars(s, dr);
    const si = idx(s, de, (a) => a.kind === 'activated' && (a.keyword === 'station' || /station/i.test(JSON.stringify(a))));
    for (const [who_, w] of [[dr, 'Lab Dragon'], [bear, 'Lab Bear'], [elf, 'Lab Elf']] as const) { s.note(`station, tapping ${w}`); s.will(/station|tap/i, pick(s, w), 0); s.use(de, si, 0, { pay: [] }); s.settle(); s.show('station resolved'); chars(s, de); }
    s.attack([de]); s.show('Defiant attacks'); fin(s); s.show('after damage'); lives(s);
  },
  'R5-179': () => {
    const s = new S('R5-179', [{ battlefield: ['Wall of Junk', 'The Pride of Hull Clade', 'Lab Bear', 'Sol Ring', ...n(2, 'Island'), ...n(4, 'Plains'), ...n(7, 'Forest')], hand: ['Dusk // Dawn'], graveyard: ['Lab Dragon'], library: n(25, 'Lab Elf') }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Bear'] }, {}], { turn: 13 });
    order(s); noblock(s, 1); noblock(s, 2); noblock(s, 3); deals(s);
    const pr = bf(s, 'The Pride of Hull Clade'), dusk = s.findAny('Dusk // Dawn', 0), wall = bf(s, 'Wall of Junk'); s.abilities('The Pride of Hull Clade');
    tg(s, 0, pr); s.use(pr, idx(s, pr), 0, { pay: ['Sol Ring', 'Island', 'Island'] }); stack(s); s.settle(); s.show('resolved'); chars(s, pr);
    enter(s, 'beginning_of_combat'); s.attack([pr]); s.show('attack'); fin(s); walk(s, 'main2'); s.settle(); s.show('after damage'); lives(s); s.note(`your hand ${s.t.players[0].zones.hand.length}, library ${s.t.players[0].zones.library.length}`); chars(s, pr);
    s.put(dusk, 0, { half: 0 }, { pay: ['Plains', 'Plains', 'Forest', 'Forest'] }); stack(s); s.settle(); s.show('Dusk resolved'); zone(s, 'graveyard'); zone(s, 'graveyard', 1); zone(s, 'graveyard', 2);
    s.put(dusk, 0, { half: 1 }, { pay: ['Plains', 'Plains', 'Forest', 'Forest', 'Forest'], from: 'graveyard' } as never); stack(s); s.settle(); s.show('Dawn resolved'); zone(s, 'graveyard'); zone(s, 'exile'); s.note(`Pride in ${s.zoneOf(pr)}, Lab Dragon in your graveyard: ${s.t.players[0].zones.graveyard.some((i) => s.name(i) === 'Lab Dragon')}`);
    const pid = s.findAny('The Pride of Hull Clade', 0, 'hand'); s.note(`Pride cost now: ${JSON.stringify(s.cost(pid, 0)?.lines)}; parts ${JSON.stringify(s.cost(pid, 0)?.parts)}`);
    s.put(pid, 0, {}, { pay: ['Forest', 'Forest'] }); stack(s); s.settle(); s.show('Pride resolved'); 
  },
  'R5-180': () => {
    const s = new S('R5-180', [{ battlefield: n(3, 'Plains'), hand: ['Aven Interrupter'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt', 'Mountain'] }], { turn: 4 });
    order(s); noblock(s); noblock(s, 0);
    const av = s.findAny('Aven Interrupter', 0), bolt = s.findAny('Lightning Bolt', 1);
    startAt(s, 3, 0, 'end'); goTurn(s, 4, 'main1'); who(s);
    tg(s, 1, 'p0'); s.put(bolt, 1, {}, { pay: ['Mountain'] }); stack(s); if (s.snap?.stack.priority === 1) s.pass(); who(s);
    s.will(/target/i, asked(s, (q) => [q.among[0]]), 0);
    s.put(av, 0, {}, { pay: n(3, 'Plains') }); stack(s); s.resolveTop(); s.show('Aven resolved'); stack(s); s.settle(); s.show('enters ability resolved'); lives(s); zone(s, 'exile', 1); s.note(`Bolt face down: ${!!s.t.cards[bolt].faceDown}; stack ${s.snap?.stack.items.length}`); who(s);
    s.land('Mountain', 1); s.show('second Mountain');
    const tryit = (why: string) => { s.note(`try (${why}): Opp casts Lightning Bolt from exile`); tg(s, 1, av); attempt(s, () => s.put(bolt, 1, {}, { pay: n(2, 'Mountain'), from: 'exile' } as never)); s.note(`Bolt is in ${s.zoneOf(bolt)}`); s.rules = s.rules.filter((r) => r.seat !== 1); };
    tryit('same turn');
    goTurn(s, 5, 'main1'); s.show('your turn 5'); who(s); hold(s, 1); if (s.snap?.stack.priority === 0) s.pass(); who(s); tryit('your turn, Opp has priority'); lower(s, 1);
    walk(s, 'upkeep'); who(s); hold(s, 1); if (s.snap?.stack.priority === 0) s.pass(); who(s); if (s.t.step !== 'upkeep') s.note('RUNNER: did not stop in upkeep'); tryit('Opp upkeep'); 
    lower(s, 1); goTurn(s, 6, 'main1'); who(s); stack(s); s.note(`Mountains untapped: ${perms(s, 'Mountain', 1).filter((i) => !s.t.cards[i].tapped).length}`);
    s.note(`cost if free of its mana cost: ${JSON.stringify(s.cost(bolt, 1, { free: true })?.lines)} parts ${JSON.stringify(s.cost(bolt, 1, { free: true })?.parts)}`);
    tg(s, 1, av); s.put(bolt, 1, {}, { pay: n(2, 'Mountain'), from: 'exile' } as never); stack(s); floating(s); s.settle(); s.show('resolved'); zone(s, 'graveyard'); zone(s, 'graveyard', 1); zone(s, 'exile', 1);
  },
  'R5-181': () => {
    const s = new S('R5-181', [{ battlefield: ['Cid, Freeflier Pilot', 'Kolodin, Triumph Caster', 'Plains', 'Plains', 'Mountain'], graveyard: ["Smuggler's Copter"], library: n(5, 'Lab Elf') }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 5 });
    order(s); noblock(s);
    const cid = bf(s, 'Cid, Freeflier Pilot'), co = s.findAny("Smuggler's Copter", 0); s.abilities('Cid, Freeflier Pilot');
    const b = s.behaviourOf(s.t.cards[cid].defId)!.faces[0].abilities; let last = -1; b.forEach((a: any, i) => { if (a.kind === 'activated' && !a.isManaAbility) last = i; });
    tg(s, 0, co); s.use(cid, last, 0, { pay: n(2, 'Plains') }); stack(s); s.settle(); s.show('Cid ability resolved'); hands(s);
    s.note(`Cid tapped ${!!s.t.cards[cid].tapped}; Copter cost: ${JSON.stringify(s.cost(co, 0)?.lines)} ${JSON.stringify(s.cost(co, 0)?.parts)}`);
    s.put(co, 0, {}, { pay: ['Mountain'] }); stack(s); s.resolveTop(); s.show('Copter resolved, trigger'); stack(s); chars(s, co);
    s.pass(); who(s);
    s.note('Opp tries Swords to Plowshares on the Copter'); tg(s, 1, co); attempt(s, () => s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] })); zone(s, 'hand', 1); s.rules = s.rules.filter((r) => r.seat !== 1);
    s.resolveTop(); s.show('trigger resolved'); chars(s, co);
    s.will(/discard/i, asked(s, (q) => (q.kind === 'may' ? true : [q.among[0]])), 0, true);
    enter(s, 'beginning_of_combat'); s.attack([co]); s.show('attack'); stack(s); s.settle(); s.show('loot resolved'); hands(s); zone(s, 'graveyard'); chars(s, co);
    fin(s); s.show('after damage'); lives(s);
    goTurn(s, 6, 'main1'); s.show("Opp's turn"); chars(s, co);
  },
  'R5-182': () => {
    const s = new S('R5-182', [{ battlefield: ['Tempestra, Dame of Games', 'Marketback Walker', ...n(3, 'Forest'), ...n(3, 'Mountain')], hand: ['Dr. Leonard "Bones" McCoy'], graveyard: ['Forest'], library: n(5, 'Lab Elf') }, {}], { turn: 7 });
    order(s); noblock(s);
    const tem = bf(s, 'Tempestra, Dame of Games'), wk = bf(s, 'Marketback Walker'), mc = s.findAny('Dr. Leonard "Bones" McCoy', 0), gf = s.findAny('Forest', 0, 'graveyard');
    cnt(s, wk, '+1/+1', 2); chars(s, wk); s.abilities('Dr. Leonard "Bones" McCoy'); s.abilities('Tempestra, Dame of Games');
    const mode1 = (re: RegExp) => word(s, re);
    s.will(/choose 1 /i, mode1(/other target creature/i), 0); tg(s, 0, wk);
    s.put(mc, 0, {}, { pay: n(3, 'Forest') }); stack(s); s.resolveTop(); s.show('McCoy resolved'); stack(s); s.settle(); s.show('enters ability resolved'); chars(s, wk); chars(s, mc);
    tg(s, 0, mc); s.will(/sacrifice/i, asked(s, () => [wk]), 0);
    s.use(tem, idx(s, tem), 0, { pay: n(3, 'Mountain') }); s.show('Tempestra activated'); stack(s); zone(s, 'graveyard');
    s.resolveTop(); s.show('top resolved'); stack(s); hands(s); s.resolveTop(); s.show('next resolved'); stack(s); hands(s);
    s.will(/choose 1 /i, word(s, /non-Doctor/i), 0);
    s.will(/target/i, asked(s, () => [gf]), 0);
    s.resolveTop(); s.show('Tempestra ability resolved'); stack(s); for (const i of perms(s, 'Dr. Leonard "Bones" McCoy')) { chars(s, i); s.note(`token? ${s.chars(i).isToken}`); } zone(s, 'graveyard');
    s.settle(); s.show('token enters ability resolved'); hands(s); zone(s, 'graveyard');
    walk(s, 'end'); s.show('end step'); stack(s);
    s.resolveTop(); s.show('top resolved'); stack(s); s.settle(); s.show('both resolved'); const w2 = bf(s, 'Marketback Walker'); chars(s, w2); for (const i of perms(s, 'Dr. Leonard "Bones" McCoy')) { chars(s, i); s.note(`token? ${s.chars(i).isToken}`); } zone(s, 'graveyard'); hands(s);
  },
  'R5-183': () => {
    const s = new S('R5-183', [{ battlefield: ['Commander Spock', 'Sam Kirk, Xenoanthropologist', 'Forest', 'Plains', ...n(3, 'Island')], hand: ['Starfleet Communicator', 'Mountain', 'Swamp'], library: ['Llanowar Elves', 'Sol Ring', 'Lab Bear'] }, {}, {}, {}], { turn: 8 });
    order(s, /put up to X land/i, /reveal the top/i); noblock(s, 1); noblock(s, 2); noblock(s, 3); deals(s);
    const sp = bf(s, 'Commander Spock'), kk = bf(s, 'Sam Kirk, Xenoanthropologist'), co = s.findAny('Starfleet Communicator', 0), el = s.findAny('Llanowar Elves', 0, 'library'), mt = s.findAny('Mountain', 0, 'hand');
    s.abilities('Starfleet Communicator'); s.abilities('Commander Spock');
    s.put(co, 0, {}, { pay: n(3, 'Island') }); stack(s); s.resolveTop(); s.show('cast trigger resolved'); stack(s); s.resolveTop(); s.show('copy resolved'); stack(s); s.settle(); s.show('original resolved'); s.note(`Communicators: ${perms(s, 'Starfleet Communicator').map((i) => (s.chars(i).isToken ? 'token' : 'card')).join(', ')}`);
    const [c1, c2] = perms(s, 'Starfleet Communicator');
    const eq = (c: string) => idx(s, c, (a) => a.kind === 'activated' && /equip|attach/i.test(JSON.stringify(a)));
    tg(s, 0, sp); s.use(c1, eq(c1), 0, { pay: ['Plains'] }); s.settle(); s.show('equipped Spock');
    tg(s, 0, kk); s.use(c2, eq(c2), 0, { pay: ['Forest'] }); s.settle(); s.show('equipped Kirk');
    s.note(`attached: ${perms(s, 'Starfleet Communicator').map((i) => s.name(s.t.cards[i].attachedTo ?? '') ).join(', ')}`);
    enter(s, 'beginning_of_combat'); s.attack([sp]); s.show('attack'); stack(s);
    s.will(/cast|without paying|reveal/i, asked(s, (q) => (q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : [el])), 0);
    s.will(/land|onto the battlefield|put/i, asked(s, (q) => (q.kind === 'may' ? true : [mt])), 0);
    s.resolveTop(); s.show('top resolved (Spock)'); stack(s); hands(s);
    s.resolveTop(); s.show('next resolved'); stack(s); hands(s);
    s.settle(); s.show('all resolved'); hands(s); chars(s, mt); s.note(`Clues: ${perms(s, 'Clue').length}`);
    fin(s); s.show('after damage'); lives(s); hands(s); s.note(`library top: ${s.name(s.t.players[0].zones.library[0])}; land plays left for You this turn: ${landsLeft({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 0)}`);
    s.note('(to check the land play is still available: try to play the Swamp in main phase 2)'); walk(s, 'main2'); s.land('Swamp'); s.settle(); s.show('Swamp play');
  },
  'R5-184': () => {
    const s = new S('R5-184', [{ battlefield: ['Venat, Heart of Hydaelyn', 'Anzrag, the Quake-Mole', ...n(4, 'Plains'), ...n(3, 'Forest')], library: n(5, 'Lab Elf') }, { battlefield: ['Lab Relic', 'Lab Dragon'] }, {}, {}], { turn: 9 });
    order(s); noblock(s, 2); noblock(s, 3); deals(s);
    const ve = bf(s, 'Venat, Heart of Hydaelyn'), an = bf(s, 'Anzrag, the Quake-Mole'), rel = bf(s, 'Lab Relic', 1), dr = bf(s, 'Lab Dragon', 1); s.abilities('Venat, Heart of Hydaelyn // Hydaelyn, the Mothercrystal');
    s.will(/block with which/i, obj(s, dr), 1);
    tg(s, 0, rel); s.use(ve, idx(s, ve), 0, { pay: [...n(4, 'Plains'), ...n(3, 'Forest')] }); stack(s); s.settle(); s.show('resolved'); zone(s, 'exile', 1); chars(s, ve);
    tg(s, 0, an);
    enter(s, 'beginning_of_combat'); stack(s); s.settle(); s.show('Hydaelyn resolved'); chars(s, an); hands(s);
    s.attack([an]); s.note(`step ${s.t.step}`); if (s.t.step === 'declare_attackers') s.block([['Lab Dragon', an]]); s.show('blocked'); stack(s);
    s.resolveTop(); s.show('Anzrag trigger resolved'); chars(s, an); chars(s, ve);
    tg(s, 0, an);
    walk(s, 'combat_damage'); s.show('first damage'); chars(s, an); lives(s); zone(s, 'graveyard', 1); who(s);
    walk(s, 'beginning_of_combat'); s.show('second beginning of combat?'); who(s); stack(s); s.settle(); s.show('resolved'); chars(s, an); hands(s);
    s.attack([[an, 2]]); s.show('second attack'); stack(s); s.settle(); walk(s, 'main2'); s.show('after second damage'); lives(s); hands(s); chars(s, an);
  },
  'R5-185': () => {
    const s = new S('R5-185', [{ battlefield: ['Yedora, Grave Gardener', 'Panoptic Projektor', ...n(4, 'Forest')], hand: ['Den Protector'], graveyard: ['Sol Ring', 'Llanowar Elves'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }], { turn: 7 });
    order(s);
    const pj = bf(s, 'Panoptic Projektor'), den = s.findAny('Den Protector', 0), sol = s.findAny('Sol Ring', 0, 'graveyard'), el = s.findAny('Llanowar Elves', 0, 'graveyard');
    s.abilities('Panoptic Projektor');
    s.use(pj, idx(s, pj), 0, { pay: [] }); stack(s); s.settle(); s.show('Projektor resolved');
    s.note(`face-down cost: ${JSON.stringify(s.cost(den, 0, { faceDown: 'megamorph' })?.lines)} ${JSON.stringify(s.cost(den, 0, { faceDown: 'megamorph' })?.parts)}`);
    s.put(den, 0, { faceDown: 'megamorph' }, { pay: [] }); stack(s); s.settle(); s.show('Den Protector face down'); chars(s, den);
    hold(s, 1); if (s.snap?.stack.priority === 0) s.pass(); who(s);
    tg(s, 1, den); s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); stack(s); lower(s, 1);
    s.will(/return|face down|you may/i, asked(s, (q) => (q.kind === 'may' ? true : [den])), 0);
    s.resolveTop(); s.show('Bolt resolved'); stack(s); s.settle(); s.show('Yedora resolved'); chars(s, den); s.note(`face down ${!!s.t.cards[den].faceDown}; tapped ${!!s.t.cards[den].tapped}`); s.abilities('Den Protector'); who(s);
    s.will(/target/i, asked(s, () => [sol]), 0); s.will(/target/i, asked(s, () => [el]), 0);
    s.note("RUNNER: the card's own text reads Megamorph {1}{G}, not the {3}{G} the setup gives; the 4 Forests are tapped as written and what floats is what was not needed");
    s.act({ kind: 'turn_face_up', seat: 0, iid: den, pay: { sources: s.sources(n(4, 'Forest'), 0) } as never }, 'turns the face-down Forest face up, 4 Forests'); s.replies(); s.show('face up'); chars(s, den); stack(s); aims(s); who(s);
    s.resolveTop(); s.show('one trigger resolved'); hands(s); s.settle(); s.show('both resolved'); hands(s); zone(s, 'graveyard'); chars(s, den);
  },
  'R5-186': () => {
    const s = new S('R5-186', [{ battlefield: ['Soulherder', 'Lab Dragon', 'Plains'], hand: ['Swords to Plowshares'] }, { battlefield: ['Lab Bear', 'Lab Elf', ...n(4, 'Plains')], hand: ["Galadriel's Dismissal"] }], { turn: 6 });
    order(s); noblock(s); noblock(s, 0);
    const sh = bf(s, 'Soulherder'), dr = bf(s, 'Lab Dragon'), bear = bf(s, 'Lab Bear', 1), elf = bf(s, 'Lab Elf', 1), gd = s.findAny("Galadriel's Dismissal", 1);
    startAt(s, 6, 0, 'main2'); who(s);
    s.will(/exile another target/i, asked(s, () => true), 0, true); tg(s, 0, bear); s.put('Swords to Plowshares', 0, {}, { pay: ['Plains'] }); stack(s); s.resolveTop(); s.show('Swords resolved'); lives(s); stack(s); s.settle(); s.show('Soulherder trigger resolved'); chars(s, sh); lives(s);
    tg(s, 0, dr);
    goTurn(s, 6, 'end'); s.show('end step'); stack(s); who(s);
    s.pass(); who(s);
    s.note(`Dismissal kicked cost: ${JSON.stringify(s.cost(gd, 1, { kicked: 1 })?.lines)} ${JSON.stringify(s.cost(gd, 1, { kicked: 1 })?.parts)}`);
    s.will(/target/i, asked(s, () => ['p0']), 1, true);
    s.put(gd, 1, { kicked: 1 }, { pay: n(4, 'Plains') }); stack(s); s.resolveTop(); s.show('Dismissal resolved'); zone(s, 'phased'); stack(s); s.settle(); s.show('stack empty'); chars(s, bf(s, 'Soulherder')); zone(s, 'phased'); zone(s, 'exile');
    s.rules = s.rules.filter((r) => r.seat !== 1);
    goTurn(s, 7, 'beginning_of_combat'); who(s);
    s.attack([elf], 0); s.show('Opp attacks'); walk(s, 'main2'); s.show('after combat'); lives(s);
    s.will(/exile another target/i, asked(s, (q) => (q.kind === 'may' ? true : [dr])), 0, true); tg(s, 0, dr);
    goTurn(s, 8, 'main1'); s.show('your turn 8'); zone(s, 'phased'); chars(s, sh); chars(s, dr);
    goTurn(s, 8, 'end'); s.show('your end step'); stack(s); s.settle(); s.show('resolved'); chars(s, bf(s, 'Soulherder')); chars(s, bf(s, 'Lab Dragon'));
  },
  'R5-187': () => {
    const s = new S('R5-187', [{ battlefield: ['Branching Evolution', 'Lab Bear', ...n(5, 'Forest')], graveyard: ['Scavenged Brawler'] }, { battlefield: ['Lab Dragon'] }], { turn: 8 });
    order(s);
    const bear = bf(s, 'Lab Bear'), br = s.findAny('Scavenged Brawler', 0), dr = bf(s, 'Lab Dragon', 1); s.abilities('Scavenged Brawler');
    tg(s, 0, bear); s.use(br, idx(s, br), 0, { zone: 'graveyard', pay: n(5, 'Forest') }); s.show('ability on the stack'); stack(s); zone(s, 'exile'); zone(s, 'graveyard'); s.settle(); s.show('resolved'); chars(s, bear);
    s.will(/block with which/i, obj(s, dr), 1);
    s.will(/damage|assign/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" parts ${q.parts?.map((p: any) => p.label).join(' | ')} preset ${q.preset?.join('/')}`); return q.kind === 'divide' ? { divide: q.parts.map(() => 5) } as never : 0; }, 0);
    s.rules[s.rules.length - 1].say = (q: any) => { s.note(`question ${q.kind} "${q.text}" ${q.total ?? ''} parts ${q.parts?.map((p: any) => p.label).join(' | ')} preset ${q.preset?.join('/')} options ${JSON.stringify(q.options ?? '')}`); return q.kind === 'divide' ? q.parts.map(() => 5) : 0; };
    enter(s, 'beginning_of_combat'); s.attack([bear]); s.note(`step ${s.t.step}`); if (s.t.step === 'declare_attackers') s.block([['Lab Dragon', bear]]); s.show('blocked'); s.note(`Bear tapped: ${!!s.t.cards[bear].tapped}`); walk(s, 'main2'); s.settle(); s.show('after damage'); lives(s); chars(s, bear); zone(s, 'graveyard', 1);
  },
  'R5-188': () => {
    const s = new S('R5-188', [{ battlefield: ['Turntimber Sower', 'Lab Bear', 'Lab Elf', 'Strip Mine', 'Forest'], hand: ['Pinnacle Monk // Mystic Peak'] }, { battlefield: ['Strip Mine', 'Plains'] }], { turn: 6 });
    order(s);
    const sow = bf(s, 'Turntimber Sower'), m0 = bf(s, 'Strip Mine'), m1 = bf(s, 'Strip Mine', 1), pm = s.findAny('Pinnacle Monk // Mystic Peak', 0), bear = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf');
    s.abilities('Strip Mine'); s.abilities('Pinnacle Monk // Mystic Peak'); s.abilities('Turntimber Sower');
    s.will(/pay|life/i, asked(s, () => true), 0);
    s.land('Pinnacle Monk // Mystic Peak', 0, 1); s.show('Mystic Peak played'); lives(s); chars(s, pm);
    const si = idx(s, m0, (a) => a.kind === 'activated' && !a.isManaAbility);
    tg(s, 0, m1); s.will(/sacrifice/i, asked(s, () => [m0]), 0);
    s.use(m0, si, 0, { pay: [] }); s.show('your Strip Mine activated'); stack(s); zone(s, 'graveyard');
    s.note('You pass'); s.pass(); who(s); stack(s);
    s.note('(the Sower trigger is on top; Opp responds with priority)');
    if (s.snap?.stack.priority !== 1) s.note('RUNNER: Opp does not hold priority here');
    tg(s, 1, pm); s.use(m1, si, 1, { pay: [] }); s.show("Opp's Strip Mine activated"); stack(s); zone(s, 'graveyard', 1);
    for (let i = 0; i < 4 && s.snap?.stack.items.length; i++) { s.resolveTop(); s.show('top of stack resolved'); stack(s); s.note(`Plants: ${toks(s, 'Plant').length}`); }
    lives(s); zone(s, 'graveyard'); zone(s, 'graveyard', 1); s.note(`Opp's battlefield: ${s.t.players[1].zones.battlefield.map((i) => s.name(i)).join(', ')}`);
    s.note('activate the Sower; first try the Pinnacle Monk card as target');
    const smg = s.findAny('Strip Mine', 0, 'graveyard');
    const sa = idx(s, sow); s.rules = s.rules.filter((r) => !String(r.when).includes('sacrifice'));
    s.use(sow, sa, 0, { pay: ['Forest'], hold: true });
    s.note(`target question offers ${JSON.stringify((s.question as any)?.among?.map((x: string) => s.label(x)))}; the script answers with the Pinnacle Monk card first`);
    const ok = s.act({ kind: 'answer', seat: 0, answer: [pm] }, 'answers: Pinnacle Monk // Mystic Peak'); s.note(ok ? 'RUNNER: the answer was NOT refused' : 'refused');
    s.will(/target(?!:)/i, asked(s, () => [smg]), 0);
    s.will(/sacrifice/i, asked(s, () => [...toks(s, 'Plant'), bear, elf]), 0);
    s.replies(); s.show('Sower activated'); stack(s); aims(s); s.settle(); s.show('resolved'); hands(s); zone(s, 'graveyard');
    s.note('try to play the Strip Mine this turn'); attempt(s, () => s.land('Strip Mine'));
  },
  'R5-189': () => {
    const s = new S('R5-189', [{ battlefield: [...n(4, 'Forest'), ...n(2, 'Mountain')], hand: ['Aurora Phoenix'], library: ['Forest', 'Temur Ascendancy', 'Lab Relic', ...n(10, 'Lab Elf')] }, {}], { turn: 7 });
    order(s); noblock(s); deals(s);
    const ph = s.findAny('Aurora Phoenix', 0), ta = s.findAny('Temur Ascendancy', 0, 'library'), f0 = s.t.players[0].zones.library[0];
    s.will(/cast|cascade|without paying/i, asked(s, (q) => (q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : [ta])), 0);
    s.put(ph, 0, {}, { pay: [...n(4, 'Forest'), ...n(2, 'Mountain')] }); stack(s); s.resolveTop(); s.show('cascade resolved'); stack(s); zone(s, 'exile'); s.note(`first Forest of the library is now at position ${s.t.players[0].zones.library.indexOf(f0)} of ${s.t.players[0].zones.library.length} (0 = top); top: ${s.name(s.t.players[0].zones.library[0])}`);
    s.resolveTop(); s.show('Temur Ascendancy resolved'); stack(s);
    s.resolveTop(); s.show('Phoenix resolved'); stack(s);
    s.will(/draw|may/i, asked(s, () => true), 0);
    s.settle(); s.show('trigger resolved'); hands(s); chars(s, ph);
    enter(s, 'beginning_of_combat'); s.attack([ph]); s.show('attack'); fin(s); s.show('after damage'); lives(s);
  },
  'R5-190': () => {
    const s = new S('R5-190', [{ battlefield: ['Kitt Kanto, Mayhem Diva', 'Lab Bear', 'Sol Ring', 'Lab Shrine', ...n(8, 'Plains')], hand: ['Everything Comes to Dust'] }, { battlefield: ['Llanowar Elves', 'Lab Dragon', 'Lab Relic', 'Forest'] }], { turn: 9 });
    order(s); noblock(s);
    const kk = bf(s, 'Kitt Kanto, Mayhem Diva'), bear = bf(s, 'Lab Bear');
    s.note('the Citizen token: made by putting Kitt Kanto\'s enters ability on the stack by hand before the scene (setup only)');
    const ei = s.behaviourOf(s.t.cards[kk].defId)!.faces[0].abilities.findIndex((a: any) => a.kind === 'triggered');
    s.act({ kind: 'put_ability', seat: 0, iid: kk, index: ei }, "setup: Kitt Kanto's enters ability (to make the Citizen)"); s.replies(); s.settle();
    const cz = s.t.players[0].zones.battlefield.find((i) => /Citizen/.test(s.name(i)))!; if (!cz) s.note('NOT SET UP: no Citizen token');
    s.setup({ type: 'tap', seat: 0, iids: s.all('Sol Ring'), tapped: true });
    chars(s, kk); chars(s, cz); s.show('start');
    const ec = s.findAny('Everything Comes to Dust', 0);
    s.note(`cost: ${JSON.stringify(s.cost(ec, 0)?.lines)}`);
    s.will(/convoke/i, (q: any) => { s.note(`convoke offered: ${q.among.map((i: string) => s.name(i)).join(', ')}; "${q.text}"`); return [kk, cz]; }, 0);
    s.act({ kind: 'cast', seat: 0, iid: ec, pay: { sources: s.sources(n(8, 'Plains'), 0) } } as never, 'casts Everything Comes to Dust, 8 Plains, convoke Kitt Kanto and Citizen'); s.replies(); s.show('Dust cast'); stack(s); s.note(`tapped: Kitt ${!!s.t.cards[kk].tapped}, Citizen ${!!s.t.cards[cz]?.tapped}, Bear ${!!s.t.cards[bear].tapped}`);
    s.settle(); s.show('Dust resolved'); zone(s, 'exile'); zone(s, 'exile', 1);
    s.will(/tap|target|creature/i, asked(s, (q) => (q.kind === 'may' ? true : (q.among ?? []).slice(0, q.max))), 0);
    enter(s, 'beginning_of_combat'); s.show('beginning of combat'); stack(s); s.settle(); s.show('trigger resolved'); chars(s, kk); chars(s, cz);
  },
  'R5-191': () => {
    const s = new S('R5-191', [{ battlefield: ['Hearthhull, the Worldseed', 'Soul of Windgrace', 'Lab Dragon', 'Forest', 'Mountain'], hand: ['Swamp', 'Mountain', 'Plains'], library: ['Lab Relic', 'Sol Ring', 'Lab Bear'] }, {}, {}, {}], { turn: 8 });
    order(s, /draw/i, /lose|sacrifice/i); noblock(s, 1); noblock(s, 2); noblock(s, 3); deals(s);
    const hh = bf(s, 'Hearthhull, the Worldseed'), so = bf(s, 'Soul of Windgrace'), dr = bf(s, 'Lab Dragon'), fo = bf(s, 'Forest'), mt = bf(s, 'Mountain');
    cnt(s, hh, 'charge', 3); s.abilities('Hearthhull, the Worldseed'); chars(s, hh);
    const b = s.behaviourOf(s.t.cards[hh].defId)!.faces[0].abilities.map((a: any, i: number) => ({ a, i }));
    const si = b.find((x) => x.a.kind === 'activated' && /station/i.test(JSON.stringify(x.a)))?.i ?? -1, di = b.find((x) => x.a.kind === 'activated' && /draw/i.test(JSON.stringify(x.a)))?.i ?? -1;
    s.note(`ability indexes: station ${si}, draw ${di}`);
    s.will(/station|tap/i, pick(s, 'Lab Dragon'), 0); s.use(hh, si, 0, { pay: [] }); stack(s); s.settle(); s.show('station resolved'); chars(s, hh);
    s.will(/sacrifice/i, asked(s, () => [fo]), 0);
    s.use(hh, di, 0, { pay: ['Mountain'] }); s.show('draw ability activated'); stack(s); zone(s, 'graveyard');
    s.resolveTop(); s.show('top resolved'); lives(s); hands(s); stack(s); s.settle(); s.show('all resolved'); lives(s); hands(s);
    s.will(/return|land|graveyard|onto/i, asked(s, (q) => (q.kind === 'may' ? true : [fo])), 0); 
    enter(s, 'beginning_of_combat'); s.settle(); s.attack([so]); s.show('attack'); stack(s); s.settle(); s.show('trigger resolved'); chars(s, fo); fin(s); walk(s, 'main2'); s.show('after damage'); lives(s);
    s.land('Swamp'); s.settle(); s.show('Swamp'); s.land('Mountain'); s.settle(); s.show('Mountain');
    s.note('try to play Plains'); attempt(s, () => s.land('Plains')); s.show('end'); hands(s); lives(s);
  },
  'R5-192': () => {
    const s = new S('R5-192', [{ battlefield: ['Binding the Old Gods', 'Lab Bear', 'Lab Elf', 'Forest'], hand: ['Llanowar Elves'] }, { battlefield: ['Lab Dragon', 'Swamp', 'Swamp'], hand: ['Baleful Mastery'] }, { library: n(5, 'Lab Relic') }], { turn: 8 });
    order(s); noblock(s, 2); deals(s);
    const bi = bf(s, 'Binding the Old Gods'), bear = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf'), dr = bf(s, 'Lab Dragon', 1), bm = s.findAny('Baleful Mastery', 1);
    cnt(s, bi, 'lore', 2);
    s.note('setup: the table is at your draw step, so that the first main phase begins by the engine'); startAt(s, 8, 0, 'draw'); goTurn(s, 8, 'main1'); s.show('main phase'); chars(s, bi); stack(s); who(s);
    hold(s, 1); if (s.snap?.stack.priority === 0) s.pass(); who(s);
    s.note(`Mastery ways: ${JSON.stringify(altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 1, bm).map((a) => `${a.alt}: ${a.label}`))}; mana value ${s.t.defs[s.t.cards[bm].defId].manaValue}`);
    tg(s, 1, elf);
    s.will(/opponent|draw|who|which player/i, asked(s, (q) => (q.kind === 'choose_option' ? q.options.findIndex((o: string) => /Cara/.test(o)) : ['p2'])), 1);
    const alt = altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 1, bm)[0];
    s.put(bm, 1, { alt: alt?.alt ?? 'other', altCost: alt?.mana }, { pay: n(2, 'Swamp') }); stack(s); lower(s, 1);
    s.resolveTop(); s.show('Mastery resolved'); hands(s); zone(s, 'exile'); chars(s, bi); stack(s);
    s.resolveTop(); s.show('chapter III resolved'); chars(s, bi); chars(s, bear); zone(s, 'graveyard'); stack(s);
    s.put('Llanowar Elves', 0, {}, { pay: ['Forest'] }); s.settle(); s.show('Elves'); const le = bf(s, 'Llanowar Elves'); chars(s, le); chars(s, bear);
    s.will(/block with which/i, obj(s, dr), 1);
    enter(s, 'beginning_of_combat'); s.attack([bear]); s.note(`step ${s.t.step}`); if (s.t.step === 'declare_attackers') s.block([['Lab Dragon', bear]]); walk(s, 'main2'); s.show('after damage'); lives(s); zone(s, 'graveyard'); zone(s, 'graveyard', 1);
  },
  'R5-193': () => {
    const s = new S('R5-193', [{ battlefield: ['Kaalia of the Vast', 'Plains', 'Plains', 'Swamp', 'Mountain'], hand: ['Sephara, Sky\'s Blade'] }, { battlefield: ['Lab Dragon', 'Plains'], hand: ['Swords to Plowshares'] }, {}, {}], { turn: 6 });
    order(s); noblock(s, 2); noblock(s, 3); deals(s);
    const ka = bf(s, 'Kaalia of the Vast'), dr = bf(s, 'Lab Dragon', 1), se = s.findAny("Sephara, Sky's Blade", 0);
    s.will(/put an Angel/i, asked(s, (q) => (q.kind === 'may' ? true : [se])), 0, true);
    s.will(/block with which/i, obj(s, dr), 1);
    enter(s, 'beginning_of_combat'); s.attack([[ka, 1]]); s.show('attack'); stack(s); s.resolveTop(); s.show('Kaalia trigger resolved'); chars(s, se); chars(s, ka); s.note(`combat: ${JSON.stringify(s.snap?.overlay.combat, (_, v) => (typeof v === 'string' && s.t.cards[v] ? s.name(v) : v))}`);
    if (s.t.step === 'declare_attackers') s.block([['Lab Dragon', ka]]); walk(s, 'combat_damage'); s.settle(); s.show('after damage'); lives(s); chars(s, ka); chars(s, dr);
    goMain2(s); hold(s, 1); who(s); if (s.snap?.stack.priority === 0) s.pass(); who(s);
    tg(s, 1, se); s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); stack(s); lower(s, 1);
    s.resolveTop(); s.show('Swords resolved'); lives(s); s.note(`Kaalia is in ${s.zoneOf(ka)}`); chars(s, ka); zone(s, 'graveyard'); zone(s, 'exile'); who(s); stack(s);
  },
});
