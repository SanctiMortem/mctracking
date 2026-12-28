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
const resolveStay = (s: Stage) => { const top = s.snap?.stack.items.at(-1)?.id; for (let i = 0; i < 10 && top && s.snap?.stack.items.some((x) => x.id === top) && !s.crashed; i++) { if (s.snap.pending) { s.replies(); continue; } for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, mode: 'all' }, 'raises a hand'); const pr = s.snap.stack.priority; if (pr === null || pr === undefined) break; s.act({ kind: 'pass', seat: pr }, 'pass'); } s.replies(); for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, on: false }, 'lowers the hand'); return s; };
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
const fin = (s: Stage) => { if (s.t.step !== 'main2') walk(s, 'main2'); return s; };
const goMain = (s: Stage) => { for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, on: false }, 'lowers the hand'); if (s.t.step !== 'main1') goTurn(s, s.t.turn, 'main1'); return; if (s.t.step !== 'main1') s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'main1' }, 'draws, goes to main'); s.replies(); who(s); };
const declare = (s: Stage, ids: string[], defender: number) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'declare_attackers', attackers: ids.map((iid) => ({ iid, defender })) }, `attacks with ${ids.map((i) => s.name(i)).join(', ')}`); };
const crewIdx = (s: Stage, iid: string) => idx(s, iid, (a) => a.kind === 'activated' && /crew/i.test(JSON.stringify(a)));
const colourIdx = (s: Stage, iid: string, c: string) => { const b = withGrantedAbilities({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, iid, s.behaviourOf(s.t.cards[iid].copyOf ?? s.t.cards[iid].defId)); const all = b.faces[s.t.cards[iid].faceIndex ?? 0].abilities.map((a, i) => ({ a, i })); s.note(`abilities of ${s.name(iid)} now: ${all.map((x) => `#${x.i} ${JSON.stringify(x.a).slice(0, 160)}`).join(' ;; ')}`); const got = all.filter((x) => x.a.kind === 'activated' && x.a.isManaAbility && JSON.stringify(x.a).includes(c)).pop(); return got?.i ?? all.find((x) => x.a.kind === 'activated' && x.a.isManaAbility)?.i ?? 0; };
const mana = (s: Stage, iid: string, c: string, seat = 0) => { const i = colourIdx(s, iid, c); return s.use(iid, i, seat, { color: c }); };

const ctr = (s: Stage, iid: string, kind: string, delta: number, seat = 0) => s.setup({ type: 'counter', seat: seat as never, iid, kind, delta });
const all = (s: Stage, ...seats: number[]) => { for (const p of s.t.players) zone(s, 'graveyard', p.seat); for (const p of s.t.players) zone(s, 'exile', p.seat); };
/** Every permanent with a power, in characteristics. */
const pt = (s: Stage) => { for (const p of s.t.players) for (const iid of p.zones.battlefield) { const c = s.chars(iid); if (c.power !== undefined || s.t.cards[iid].faceDown) chars(s, iid); } };
const attach = (s: Stage, what: string, to: string, seat = 0) => s.setup({ type: 'attach', seat: seat as never, iid: what, to });
/** Attack with You holding priority, so that the declare attackers step is not left; then Opp is given priority. */
const heldAttack = (s: Stage, ids: string[]) => { hold(s, 0); s.attack(ids); who(s); give(s, 1); lower(s, 0); who(s); };
const may = (s: Stage, v: boolean) => (q: any) => { s.note(`question ${q.kind} "${q.text}"`); return v; };

play({
  'R5-085': () => {
    const s = new S('R5-085', [{ battlefield: [...n(4, 'Forest'), 'Mountain'], hand: ['Rampant Rejuvenator', 'Lightning Bolt'], graveyard: ['Lab Bear'], library: ['Swamp', 'Bojuka Bog'] }, { battlefield: ['Swamp', 'Swamp'], hand: ['Bojuka Bog'] }, { graveyard: ['Lab Elf'] }], { turn: 5 });
    s.note("(library: Swamp, the second Bojuka Bog, then the script's 12 filler Forests)");
    const r = s.findAny('Rampant Rejuvenator', 0);
    s.put(r, 0, {}, { pay: n(4, 'Forest') }); s.resolveTop(); s.show('Rejuvenator resolved'); chars(s, r);
    goTurn(s, 6, 'main1'); s.show("Opp's main phase 1");
    s.will(/which player|target/i, obj(s, 'p0'), 1);
    s.land('Bojuka Bog', 1); const bog = bf(s, 'Bojuka Bog', 1); s.show('Bog played'); chars(s, bog); who(s);
    s.note('try: Opp taps the Bog for mana'); s.use(bog, manaIdx(s, bog), 1, {});
    s.note('Opp passes; so does Cara'); s.pass(); s.pass(); who(s);
    s.will(/target/i, obj(s, r), 0);
    s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.resolveTop(); s.show('Bolt resolved, Rejuvenator trigger'); zone(s, 'graveyard'); who(s);
    let got: string[] = [];
    s.will(/search/i, (q: any) => { const nm = q.among.map((i: string) => s.name(i)); s.note(`search: "${q.text}" offers ${q.among.length} cards (${[...new Set(nm)].join(', ')}) up to ${q.max} → ${q.to}; offers Bojuka Bog: ${nm.includes('Bojuka Bog')}`); got = [q.among.find((i: string) => s.name(i) === 'Forest'), q.among.find((i: string) => s.name(i) === 'Swamp')]; return got; }, 0);
    s.resolveTop(); s.show('Rejuvenator trigger resolved'); for (const i of got) chars(s, i);
    s.note(`your lands on the battlefield: ${s.t.players[0].zones.battlefield.filter((i) => ['Forest', 'Swamp', 'Mountain'].includes(s.name(i))).map((i) => `${s.name(i)}${s.t.cards[i].tapped ? ' (tapped)' : ''}`).join(', ')}`);
    s.settle(); s.show('Bog trigger resolved'); all(s);
  },
  'R5-086': () => {
    const s = new S('R5-086', [{ battlefield: ['Forgotten Ancient', 'Lab Bear', 'Forest', 'Forest'], hand: ['Ozolith, the Shattered Spire'] }, { battlefield: ['Forest'], hand: ['Llanowar Elves'] }, { battlefield: ['Island'], hand: ['Sol Ring'] }, {}], { turn: 6 });
    order(s);
    const anc = bf(s, 'Forgotten Ancient'), bear = bf(s, 'Lab Bear');
    s.will(/Forgotten Ancient/i, may(s, true), 0);
    s.put('Ozolith, the Shattered Spire', 0, {}, { pay: n(2, 'Forest') }); s.show('Ozolith cast, Ancient trigger'); s.resolveTop(); s.show('Ancient trigger resolved'); chars(s, anc); s.resolveTop(); s.show('Ozolith resolved'); chars(s, anc);
    goTurn(s, 7, 'main1');
    const el = s.findAny('Llanowar Elves', 1);
    s.will(/Forgotten Ancient/i, may(s, true), 0);
    s.put(el, 1, {}, { pay: ['Forest'] }); s.show('Elves cast, Ancient trigger'); s.resolveTop(); s.show('Ancient trigger resolved'); chars(s, anc); s.settle(); s.show('Elves resolved'); chars(s, el);
    goTurn(s, 8, 'main1');
    s.will(/Forgotten Ancient/i, may(s, false), 0);
    s.put('Sol Ring', 2, {}, { pay: ['Island'] }); s.show('Sol Ring cast'); s.resolveTop(); s.show('Ancient trigger resolved'); chars(s, anc); s.settle(); s.show('Sol Ring resolved');
    goTurn(s, 9, 'main1'); s.note("Dani's turn");
    s.rules = [];
    order(s);
    let chosen = 0, asked_ = 0;
    const move = (q: any) => { s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify(q.options ?? (q.among ?? []).map((i: string) => s.label(i)))} min ${q.min ?? '-'} max ${q.max ?? '-'}`);
      if (q.kind === 'choose_objects') { const want = chosen++ === 0 ? bear : el; return q.among.includes(want) ? [want] : []; }
      if (q.kind === 'number') return asked_++ === 0 ? 2 : 1;
      return true; };
    s.will(/./, move, 0, true);
    for (let i = 0; i < 40 && !(s.t.turn === 10 && s.t.step === 'upkeep'); i++) { const pr = s.snap?.stack.priority; if (pr !== null && pr !== undefined && pr !== s.t.activeSeat) { s.act({ kind: 'pass', seat: pr }, 'pass'); continue; } s.act({ kind: 'advance', seat: s.t.activeSeat, until: s.t.turn === 10 ? 'upkeep' : 'next_turn' }, 'goes on'); }
    who(s); s.show('your upkeep'); s.resolveTop(); s.show('upkeep trigger resolved'); s.note(`the engine asked for ${chosen} receiver(s) in this one resolution`); chars(s, anc); chars(s, bear); chars(s, el);
  },
  'R5-087': () => {
    const s = new S('R5-087', [{ battlefield: ['Toph, the First Metalbender', ...n(3, 'Forest')], hand: ['Branching Evolution', 'Slagwoods Bridge'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 6 });
    order(s);
    const br = s.findAny('Slagwoods Bridge', 0);
    s.land('Slagwoods Bridge'); s.show('Bridge played'); chars(s, br);
    s.note(`cost of Branching Evolution: ${JSON.stringify(s.cost(s.findAny('Branching Evolution', 0), 0)?.lines)}`);
    s.put('Branching Evolution', 0, {}, { pay: n(3, 'Forest') }); s.resolveTop(); s.show('Branching Evolution resolved');
    s.will(/target/i, obj(s, br), 0);
    walk(s, 'end'); s.show('end step, Toph trigger'); resolveStay(s); s.show('earthbend resolved'); chars(s, br);
    s.note(`Bridge's mana ability: ${JSON.stringify(strictSources({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 0).filter((x) => x.iid === br).map((x) => x.makes))} (empty = none listed, it is tapped)`);
    s.note(`Bridge abilities: ${JSON.stringify(withGrantedAbilities({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, br, s.behaviourOf(s.t.cards[br].defId)).faces[0].abilities).slice(0, 500)}`);
    give(s);
    s.will(/target/i, obj(s, br), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); s.resolveTop(); s.show('Swords resolved, delayed trigger'); lives(s); zone(s, 'exile'); who(s);
    lower(s, 1); resolveStay(s); s.show('return trigger resolved'); chars(s, br); who(s);
  },
  'R5-088': () => {
    const s = new S('R5-088', [{ battlefield: [...n(5, 'Forest'), 'High Market'], hand: ['Hooded Hydra'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 6 });
    order(s, /High Market/i);
    s.note('setup: on your turn 6 the Hydra is cast face down with morph, paid by hand so no land is tapped');
    const h = s.findAny('Hooded Hydra', 0);
    s.put(h, 0, { faceDown: 'morph' }, { pay: 'self' }); s.settle(); s.show('face down on the battlefield');
    goTurn(s, 7, 'main1'); s.show("Opp's turn 7"); chars(s, h);
    s.note(`You may see the card: ${canSee(s.t, h, 0)}; Opp may: ${canSee(s.t, h, 1)}`);
    s.will(/target/i, (q: any) => obj(s, h)(q), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); s.pass(); who(s);
    s.act({ kind: 'turn_face_up', seat: 0, iid: h, pay: { sources: s.sources(n(5, 'Forest'), 0).map((x) => ({ iid: x.iid, index: x.index })) } as never }, 'turns it face up, paying with 5 Forests'); s.replies(); s.show('face up'); chars(s, h); who(s);
    const mk = bf(s, 'High Market');
    s.abilities('High Market');
    s.will(/sacrifice/i, obj(s, h), 0);
    const ab = s.behaviourOf(s.t.cards[mk].defId).faces[0].abilities.findIndex((a: any) => a.kind === 'activated' && /sacrifice/.test(JSON.stringify(a.costs)));
    s.use(mk, ab, 0, { pay: [] }); s.show('High Market ability and triggers'); lives(s); zone(s, 'graveyard'); who(s);
    s.resolveTop(); s.show('top of stack resolved'); lives(s);
    s.resolveTop(); s.show('next resolved'); lives(s);
    s.settle(); s.show('all resolved'); lives(s); all(s);
  },
  'R5-089': () => {
    const s = new S('R5-089', [{ battlefield: ['Wolverine Riders', ...n(5, 'Plains')], hand: ['Elesh Norn, Mother of Machines'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }, {}], { turn: 7 });
    order(s);
    const en = s.findAny('Elesh Norn, Mother of Machines', 0);
    s.put(en, 0, {}, { pay: n(5, 'Plains') }); s.resolveTop(); s.show('Elesh Norn resolved'); lives(s);
    walk(s, 'upkeep'); s.show("Opp's upkeep, trigger"); lives(s);
    resolveStay(s); s.show('upkeep trigger resolved: life triggers'); who(s);
    give(s);
    s.will(/target/i, obj(s, en), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); s.resolveTop(); s.show('Swords resolved'); lives(s); lower(s, 1); s.settle(); s.show('stack empty'); lives(s); zone(s, 'exile');
    walk(s, 'end'); s.show("Opp's end step"); walk(s, 'upkeep'); s.show("Cara's upkeep, trigger"); resolveStay(s); s.show('upkeep trigger resolved'); s.settle(); s.show('stack empty'); lives(s); s.note(`Elf Warrior tokens: ${s.t.players[0].zones.battlefield.filter((i) => /Elf Warrior/.test(s.name(i))).length}`); who(s);
  },
  'R5-090': () => {
    const s = new S('R5-090', [{ battlefield: n(7, 'Forest'), hand: ['Baloth Prime', 'Cycle of Renewal'] }, {}], { turn: 8 });
    order(s); noblock(s);
    const bp = s.findAny('Baloth Prime', 0);
    const lands = () => s.note(`your lands: ${s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Forest').map((i) => (s.t.cards[i].tapped ? 'tapped' : 'untapped')).join(', ')}`);
    s.put(bp, 0, {}, { pay: n(4, 'Forest') }); s.resolveTop(); s.show('Baloth Prime resolved'); chars(s, bp);
    s.will(/sacrifice/i, (q: any) => { const g = q.among.find((i: string) => s.t.cards[i].tapped); s.note(`sacrifice question "${q.text}": takes a tapped Forest`); return [g]; }, 0);
    s.will(/search/i, (q: any) => { s.note(`search "${q.text}" up to ${q.max} → ${q.to}; on the stack meanwhile: ${s.snap?.stack.items.map((i) => i.text).join(' | ')}`); return q.among.filter((i: string) => s.name(i) === 'Forest').slice(0, 2); }, 0);
    s.put('Cycle of Renewal', 0, {}, { pay: n(3, 'Forest') }); s.show('Cycle cast'); lands(); s.resolveTop(); s.show('Cycle resolved, Baloth trigger'); lands();
    s.resolveTop(); s.show('Baloth trigger resolved'); pt(s);
    goTurn(s, 9, 'main1'); s.show("Opp's turn");
    goTurn(s, 10, 'main1'); s.show('your next turn, main 1'); pt(s); lands();
    s.abilities('Baloth Prime');
    s.will(/sacrifice/i, (q: any) => { const g = q.among.find((i: string) => s.t.cards[i].tapped); s.note(`sacrifice question "${q.text}" offers ${q.among.length}: takes a tapped one`); return [g ?? q.among[0]]; }, 0);
    s.use(bp, idx(s, bp, (a) => a.kind === 'activated'), 0, { pay: n(4, 'Forest') }); s.show('ability activated'); lives(s); lands();
    s.resolveTop(); s.show('top resolved'); lives(s); pt(s); s.settle(); s.show('all resolved'); lives(s); pt(s); lands();
  },
  'R5-091': () => {
    const s = new S('R5-091', [{ battlefield: ['Lab Bear', ...n(6, 'Forest')], hand: ['The Earth Crystal', 'Manglehorn'] }, { battlefield: ['Manglehorn', 'Mountain'], hand: ['Lightning Bolt'] }], { turn: 6 });
    order(s); noblock(s); noblock(s, 0);
    const bear = bf(s, 'Lab Bear'), cr = s.findAny('The Earth Crystal', 0), mh = s.findAny('Manglehorn', 0, 'hand');
    s.note(`cost of The Earth Crystal: ${JSON.stringify(s.cost(cr, 0)?.lines)}`);
    s.put(cr, 0, {}, { pay: n(4, 'Forest') }); s.resolveTop(); s.show('Crystal resolved'); chars(s, cr);
    s.note('try: activate the Crystal the turn it entered tapped'); s.abilities('The Earth Crystal');
    const ab = idx(s, cr, (a) => a.kind === 'activated');
    tried(s, () => s.use(cr, ab, 0, { pay: ['Forest', 'Forest'] }));
    s.note(`cost of your Manglehorn: ${JSON.stringify(s.cost(mh, 0)?.lines)}`);
    s.will(/destroy/i, may(s, false), 0); s.will(/target/i, obj(s, cr), 0);
    s.put(mh, 0, {}, { pay: n(2, 'Forest') }); s.resolveTop(); s.show('Manglehorn resolved, trigger'); s.resolveTop(); s.show('trigger resolved'); chars(s, cr);
    goTurn(s, 7, 'main1'); goTurn(s, 8, 'main1'); s.show('your next turn'); chars(s, cr);
    s.rules = s.rules.filter((r) => !/target/.test(String(r.when))); s.will(/target/i, obj(s, mh, bear), 0); s.will(/divide|distribute|counter/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" ${JSON.stringify(q.parts?.map((p: any) => p.label))} preset ${q.preset?.join('/')}`); return q.kind === 'divide' ? q.preset : q.kind === 'number' ? 1 : true; }, 0, true);
    s.use(cr, ab, 0, { pay: n(6, 'Forest') }); s.show('Crystal ability on the stack'); who(s);
    give(s);
    s.will(/target/i, obj(s, bear), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.resolveTop(); s.show('Bolt resolved'); lower(s, 1); s.settle(); s.show('ability resolved'); chars(s, mh); all(s);
  },
  'R5-092': () => {
    const s = new S('R5-092', [{ battlefield: ['Elspeth, Storm Slayer', ...n(6, 'Swamp')], hand: ['Species Specialist', 'Deadly Dispute'] }, {}], { turn: 7 });
    order(s);
    const el = bf(s, 'Elspeth, Storm Slayer'); ctr(s, el, 'loyalty', 5);
    const sp = s.findAny('Species Specialist', 0);
    s.will(/creature type|type/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" (${q.options?.length} options); Specialist is in ${s.zoneOf(sp)}; stack: ${s.snap?.stack.items.map((i) => i.text).join(' | ') || 'empty'}`); return q.options.findIndex((o: string) => o === 'Soldier'); }, 0);
    s.put(sp, 0, {}, { pay: n(4, 'Swamp') }); s.resolveTop(); s.show('Specialist resolved'); s.note(`chosen: ${JSON.stringify(s.t.cards[sp].chosen)}`);
    s.abilities('Elspeth, Storm Slayer');
    const plus = idx(s, el, (a) => a.kind === 'activated' && /create_token/.test(JSON.stringify(a.effects)));
    s.use(el, plus, 0, { pay: [] }); s.show('+1 activated'); s.resolveTop(); s.show('+1 resolved'); chars(s, el); s.note(`Soldiers: ${toks(s, 'Soldier').length}`); pt(s);
    s.will(/sacrifice/i, (q: any) => { s.note(`question "${q.text}" offers ${q.among.map((i: string) => s.label(i)).join(', ')}`); return [q.among.find((i: string) => s.name(i) === 'Soldier')]; }, 0);
    s.put('Deadly Dispute', 0, {}, { pay: n(2, 'Swamp') }); s.show('Dispute cast'); s.note(`Soldiers: ${toks(s, 'Soldier').length}`); hands(s); who(s);
    s.will(/draw/i, may(s, true), 0);
    s.will(/choose one/i, word(s, /draw/i), 0);
    s.resolveTop(); s.show('Specialist trigger resolved'); hands(s);
    s.resolveTop(); s.show('Dispute resolved'); hands(s); s.note(`Soldiers ${toks(s, 'Soldier').length}, Treasures ${toks(s, 'Treasure').length}`);
  },
  'R5-093': () => {
    const s = new S('R5-093', [{ battlefield: ['Arcades, the Strategist', 'Wall of Omens', ...n(8, 'Forest')], hand: ['Wall of Blossoms', 'Towering Titan'] }, { battlefield: ['Lab Elf'] }], { turn: 8 });
    order(s);
    const arc = bf(s, 'Arcades, the Strategist'), om = bf(s, 'Wall of Omens'), elf = bf(s, 'Lab Elf', 1), bl = s.findAny('Wall of Blossoms', 0), ti = s.findAny('Towering Titan', 0);
    s.put(bl, 0, {}, { pay: n(2, 'Forest') }); s.resolveTop(); s.show('Blossoms resolved, two triggers'); hands(s); s.settle(); s.show('triggers resolved'); hands(s);
    s.put(ti, 0, {}, { pay: n(6, 'Forest') }); s.resolveTop(); s.show('Titan resolved'); chars(s, ti); s.settle(); hands(s); chars(s, om);
    hold(s, 0);
    s.will(/block with which/i, obj(s, elf), 1);
    s.will(/assign|damage/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" ${JSON.stringify(q.parts?.map((p: any) => p.label))} preset ${q.preset?.join('/')} ${JSON.stringify(q.options ?? '')}`); return q.kind === 'divide' ? q.parts.map((p: any) => (/Elf/.test(p.label) ? 1 : q.total - 1)) : 0; }, 0, true);
    s.attack([arc, om]); s.show('attackers declared'); who(s);
    s.block([['Lab Elf', 'Wall of Omens']]); s.show('blocks'); who(s);
    s.abilities('Towering Titan');
    s.will(/sacrifice/i, obj(s, bl), 0);
    s.use(ti, idx(s, ti, (a) => a.kind === 'activated'), 0, { pay: [] }); s.show('ability activated'); s.resolveTop(); s.show('ability resolved'); pt(s); who(s);
    lower(s, 0); walk(s, 'main2'); s.show('after combat'); lives(s); all(s); chars(s, ti);
  },
  'R5-094': () => {
    const s = new S('R5-094', [{ battlefield: ["Garruk's Uprising", ...n(3, 'Swamp'), ...n(3, 'Mountain'), ...n(3, 'Forest')], command: ['Henzie "Toolbox" Torre'], hand: ['Terror of the Peaks', 'Llanowar Elves'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }, {}], { turn: 9 });
    deals(s); order(s); noblock(s); noblock(s, 2);
    const hz = s.findAny('Henzie "Toolbox" Torre', 0), tp = s.findAny('Terror of the Peaks', 0);
    s.setup({ type: 'commander_casts', seat: 0, defId: s.t.cards[hz].defId, delta: 1 } as never);
    s.note(`cost of Henzie: ${JSON.stringify(s.cost(hz, 0)?.lines)}`);
    s.put(hz, 0, {}, { pay: ['Swamp', 'Swamp', 'Swamp', 'Mountain', 'Forest'] }); s.resolveTop(); s.show('Henzie resolved'); s.settle(); hands(s);
    s.note(`blitz cost of Terror: ${JSON.stringify(s.cost(tp, 0, { alt: 'blitz' })?.lines)}`);
    s.put(tp, 0, { alt: 'blitz' }, { pay: ['Mountain', 'Mountain', 'Forest'] }); s.resolveTop(); s.show('Terror resolved, Uprising trigger'); s.settle(); s.show('Uprising resolved'); chars(s, tp); hands(s);
    heldAttack(s, [tp]); s.show('Terror attacks');
    s.will(/target/i, obj(s, tp), 1); s.will(/life/i, yes(s), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); lives(s); s.resolveTop(); s.show('Bolt resolved'); chars(s, tp);
    lower(s, 1); fin(s); s.show('after damage'); lives(s);
    s.will(/target/i, obj(s, 'p2'), 0);
    s.put('Llanowar Elves', 0, {}, { pay: ['Forest'] }); s.resolveTop(); s.show('Elves resolved, Terror trigger'); s.settle(); s.show('resolved'); lives(s); hands(s);
    walk(s, 'end'); s.show('end step triggers'); s.settle(); s.show('end step resolved'); hands(s); zone(s, 'graveyard'); pt(s);
  },
  'R5-095': () => {
    const s = new S('R5-095', [{ battlefield: ['Captain Lannery Storm', 'Stridehangar Automaton', 'Academy Manufactor'], hand: ['Lightning Bolt'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 6 });
    order(s, /Stridehangar/i); noblock(s);
    const lan = bf(s, 'Captain Lannery Storm'), aut = bf(s, 'Stridehangar Automaton');
    const toks4 = () => s.note(`your tokens: ${['Treasure', 'Clue', 'Food', 'Thopter'].map((k) => `${k} ${toks(s, k).length}`).join(', ')}`);
    s.will(/apply|replac|first/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify(q.options ?? q.items?.map((i: any) => i.label))}`); if (q.kind === 'order_items') { return [...q.items].sort((a: any) => (/Stridehangar/.test(a.label) ? -1 : 1)).map((i: any) => i.id); } return Math.max(0, q.options?.findIndex((o: string) => /Stridehangar/.test(o))); }, 0, true);
    s.attack([lan]); s.show('attack trigger'); resolveStay(s); s.show('trigger resolved'); toks4(); who(s);
    const th = toks(s, 'Thopter')[0]; if (th) { chars(s, th); s.note(`Thopter attacking: ${JSON.stringify((s.snap?.overlay as any).combat?.attackers?.map((a: any) => s.name(a.iid)))}`); }
    const tr = toks(s, 'Treasure')[0];
    mana(s, tr, 'R'); s.show('Treasure sacrificed'); floating(s); who(s);
    s.will(/target/i, obj(s, 'p1'), 0);
    s.put('Lightning Bolt', 0, {}, { pay: [] }); s.show('Bolt cast'); s.resolveTop(); s.show('top resolved'); chars(s, lan); lives(s); s.resolveTop(); s.show('next resolved'); lives(s);
    fin(s); s.show('after damage'); lives(s); toks4();
    give(s);
    s.will(/target/i, obj(s, aut), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); s.resolveTop(); s.show('Swords resolved'); lives(s); if (th) chars(s, th); zone(s, 'exile'); toks4();
  },
  'R5-096': () => {
    const s = new S('R5-096', [{ battlefield: ['Corpse Knight', 'Lab Elf', ...n(6, 'Swamp')], hand: ['Sephiroth, Fabled SOLDIER', 'Toxic Deluge'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Bear'] }], { turn: 7 });
    order(s, /Corpse Knight/i);
    const se = s.findAny('Sephiroth, Fabled SOLDIER // Sephiroth, One-Winged Angel', 0);
    s.will(/sacrifice/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" ${q.min ?? ''}-${q.max ?? ''}`); return q.kind === 'may' ? false : []; }, 0, true);
    s.put(se, 0, {}, { pay: n(3, 'Swamp') }); s.resolveTop(); s.show('Sephiroth resolved, triggers'); s.settle(); s.show('both resolved'); lives(s);
    s.put('Toxic Deluge', 0, { x: 2 }, { pay: n(3, 'Swamp') }); s.show('Deluge cast'); lives(s); who(s);
    s.rules = s.rules.filter((r) => !/sacrifice/i.test(String(r.when)));
    for (const k of ['p1', 'p1', 'p2', 'p2']) s.will(/which opponent|target/i, obj(s, k), 0);
    s.resolveTop(); s.show('Deluge resolved, death triggers'); lives(s); pt(s); all(s);
    for (let i = 1; i <= 4; i++) { s.resolveTop(); s.note(`after death trigger ${i}:`); lives(s); chars(s, se); }
    s.settle(); s.show('stack empty'); lives(s); chars(s, se); s.note(`face index ${s.t.cards[se].faceIndex}`); zone(s, 'command'); s.note(`emblems/command: ${s.t.players[0].zones.command.map((i) => `${s.name(i)} ${s.t.defs[s.t.cards[i].defId].oracleText}`).join(' ;; ')}`);
  },
  'R5-097': () => {
    const s = new S('R5-097', [{ battlefield: ['Unctus, Grand Metatect', 'Rielle, the Everwise', 'Mountain', 'Island'], hand: ['Sokenzan, Crucible of Defiance', 'Lightning Bolt'], library: ['Island', 'Island'] }, {}], { turn: 6 });
    deals(s); order(s, /channel|Sokenzan/i, /Rielle/i); noblock(s);
    const un = bf(s, 'Unctus, Grand Metatect'), ri = bf(s, 'Rielle, the Everwise'), so = s.findAny('Sokenzan, Crucible of Defiance', 0);
    s.abilities('Unctus, Grand Metatect'); s.abilities('Sokenzan, Crucible of Defiance');
    s.will(/target/i, obj(s, ri), 0); s.will(/pay 2 life/i, yes(s), 0);
    s.use(un, idx(s, un, (a) => a.kind === 'activated' && !a.isManaAbility), 0, { pay: [] }); s.show('Unctus ability'); lives(s); s.resolveTop(); s.show('resolved'); chars(s, ri); lives(s);
    s.use(so, idx(s, so, (a) => a.kind === 'activated' && !a.isManaAbility), 0, { zone: 'hand', pay: ['Mountain', 'Island'] }); s.show('channel activated'); hands(s); zone(s, 'graveyard'); chars(s, ri);
    s.resolveTop(); s.show('top resolved'); hands(s); s.settle(); s.show('stack empty'); hands(s); pt(s);
    const sp = toks(s, 'Spirit'); s.note(`Spirits: ${sp.length}`);
    s.will(/discard/i, (q: any) => { s.note(`question "${q.text}" offers ${q.among.map((i: string) => s.name(i)).join(', ')}`); return [q.among.find((i: string) => s.name(i) === 'Lightning Bolt')]; }, 0);
    s.attack([ri, ...sp]); s.show('attack, triggers'); resolveStay(s); s.show('trigger resolved'); hands(s); zone(s, 'graveyard'); chars(s, ri); s.note(`stack now ${s.snap?.stack.items.length}`);
    fin(s); s.show('after damage'); lives(s); hands(s);
  },
  'R5-098': () => {
    const s = new S('R5-098', [{ battlefield: n(6, 'Forest'), hand: ['Lumra, Bellow of the Woods', 'Forest'], graveyard: ['Forest'], library: ['Evolving Wilds', 'Lab Bear', 'Forest', 'Lightning Bolt'] }, { battlefield: n(2, 'Mountain'), hand: ['Lightning Bolt', 'Lightning Bolt'] }], { turn: 7 });
    order(s);
    const lu = s.findAny('Lumra, Bellow of the Woods', 0);
    const inZ = () => s.note(`Lumra in ${s.zoneOf(lu)}: ${JSON.stringify(s.chars(lu))}`);
    inZ(); s.put(lu, 0, {}, { pay: n(6, 'Forest') }); s.show('Lumra cast'); inZ(); s.resolveTop(); s.show('Lumra resolved, trigger'); chars(s, lu);
    s.pass(); who(s);
    s.will(/target/i, obj(s, lu), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.resolveTop(); s.show('Bolt resolved'); chars(s, lu);
    s.resolveTop(); s.show('Lumra trigger resolved'); chars(s, lu); all(s); s.note(`your lands: ${s.t.players[0].zones.battlefield.filter((i) => /Land/.test(s.t.defs[s.t.cards[i].defId].typeLine)).map((i) => `${s.name(i)}${s.t.cards[i].tapped ? ' (tapped)' : ''}`).join(', ')}`);
    give(s);
    s.will(/target/i, obj(s, lu), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('second Bolt'); s.resolveTop(); s.show('second Bolt resolved'); chars(s, lu);
    lower(s, 1); who(s); s.land('Forest'); s.settle(); s.show('Forest played'); chars(s, lu);
  },
  'R5-099': () => {
    const s = new S('R5-099', [{ battlefield: ['Whip of Erebos', 'Mutavault', ...n(5, 'Swamp')], graveyard: ['Llanowar Elves'] }, { battlefield: ['Lab Bear', 'Mountain'], hand: ['Lightning Bolt'] }, {}], { turn: 7 });
    deals(s); order(s);
    const whip = bf(s, 'Whip of Erebos'), mv = bf(s, 'Mutavault'), bear = bf(s, 'Lab Bear', 1), el = s.findAny('Llanowar Elves', 0);
    s.abilities('Mutavault'); s.abilities('Whip of Erebos');
    s.use(mv, idx(s, mv), 0, { pay: ['Swamp'] }); s.resolveTop(); s.show('Mutavault animated'); chars(s, mv);
    s.will(/block with which/i, obj(s, bear), 1);
    s.attack([mv]); s.block([['Lab Bear', 'Mutavault']]); walk(s, 'main2'); s.show('after damage'); lives(s); all(s);
    s.will(/target/i, obj(s, el), 0);
    s.use(whip, idx(s, whip), 0, { pay: n(4, 'Swamp') }); s.resolveTop(); s.show('Whip resolved'); chars(s, el);
    mana(s, el, 'G'); floating(s); s.show('Elves tapped');
    give(s);
    s.will(/target/i, obj(s, el), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.resolveTop(); s.show('Bolt resolved'); all(s);
    lower(s, 1); walk(s, 'end'); s.show('end step'); s.settle(); s.show('after the end step triggers'); all(s);
  },
  'R5-100': () => {
    const s = new S('R5-100', [{ battlefield: ['Toph, the First Metalbender', 'Lab Relic', ...n(3, 'Mountain'), ...n(2, 'Forest')], hand: ['Bumi, Unleashed'] }, {}], { turn: 6 });
    deals(s); order(s); noblock(s);
    const toph = bf(s, 'Toph, the First Metalbender'), rel = bf(s, 'Lab Relic'), bu = s.findAny('Bumi, Unleashed', 0);
    s.will(/target/i, obj(s, rel), 0);
    s.put(bu, 0, {}, { pay: ['Mountain', 'Mountain', 'Mountain', 'Forest', 'Forest'] }); s.resolveTop(); s.show('Bumi resolved, trigger'); s.resolveTop(); s.show('earthbend 4 resolved'); chars(s, rel);
    s.note(`Relic mana sources: ${JSON.stringify(strictSources({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 0).filter((x) => x.iid === rel).map((x) => x.makes))}`);
    s.attack([rel]); fin(s); s.show('after damage'); lives(s); s.note(`Bumi on battlefield untapped: ${!s.t.cards[bu].tapped}`);
    s.will(/target/i, obj(s, rel), 0);
    walk(s, 'end'); s.show('end step trigger'); resolveStay(s); s.show('earthbend 2 resolved'); chars(s, rel);
    s.note("(a 'You don't have priority' below is the script's own walking to the turn)"); goTurn(s, 7, 'main1'); goTurn(s, 8, 'main1'); s.show('your next turn'); chars(s, rel);
    s.attack([bu, rel]); walk(s, 'combat_damage'); s.show('combat damage, Bumi trigger'); lives(s); s.note(`tapped: Bumi ${s.t.cards[bu].tapped}, Relic ${s.t.cards[rel].tapped}, Toph ${s.t.cards[toph].tapped}; lands tapped ${s.t.players[0].zones.battlefield.filter((i) => s.t.cards[i].tapped).map((i) => s.name(i)).join(', ')}`);
    resolveStay(s); s.show('Bumi trigger resolved'); s.note(`tapped: Bumi ${s.t.cards[bu].tapped}, Relic ${s.t.cards[rel].tapped}; extra: ${JSON.stringify((s.snap?.overlay as any).extraPhases ?? (s.snap?.overlay as any).extra ?? null)}`);
    s.note('advance to the extra combat phase');
    s.will(/attack .*with which creatures/i, (q: any) => { s.note(`question "${q.text}" offers ${q.among.map((i: string) => s.label(i)).join(', ')}; greyed ${Object.values(q.left ?? {}).join('; ')}`);
      s.note('try: declare Toph as an attacker (answering with Toph)'); s.act({ kind: 'answer', seat: 0, answer: [toph] }, 'answers: Toph'); s.note(`Toph tapped ${s.t.cards[toph].tapped}; now declaring Lab Relic alone`); return [rel]; }, 0);
    hold(s, 0); hold(s, 1); for (let i = 0; i < 8 && !s.snap?.pending && s.t.step !== 'declare_attackers'; i++) { const pr = s.snap?.stack.priority; if (pr === null || pr === undefined) adv(s, 'beginning_of_combat'); else s.act({ kind: 'pass', seat: pr }, 'pass'); }
    s.replies(); who(s); s.show('extra combat');
    lower(s, 1); lower(s, 0); if (s.t.step !== 'main2') walk(s, 'main2'); s.show('after the extra combat'); lives(s); s.note(`stack ${s.snap?.stack.items.length}`); who(s);
  },
  'R5-101': () => {
    const s = new S('R5-101', [{ battlefield: ['Lab Bear', 'Sword of Hearth and Home', 'Lab Elf', ...n(8, 'Forest')], hand: ['Craterhoof Behemoth'] }, { battlefield: ['Llanowar Elves'] }, {}], { turn: 9 });
    deals(s); order(s); noblock(s, 2);
    const bear = bf(s, 'Lab Bear'), sw = bf(s, 'Sword of Hearth and Home'), elf = bf(s, 'Lab Elf'), le = bf(s, 'Llanowar Elves', 1), ch = s.findAny('Craterhoof Behemoth', 0);
    attach(s, sw, bear);
    s.put(ch, 0, {}, { pay: n(8, 'Forest') }); s.resolveTop(); s.show('Craterhoof resolved, trigger'); s.resolveTop(); s.show('trigger resolved'); pt(s);
    s.will(/target/i, obj(s, ch), 0);
    s.will(/search/i, (q: any) => { s.note(`search "${q.text}" up to ${q.max} → ${q.to}`); return [q.among.find((i: string) => s.name(i) === 'Forest')]; }, 0);
    hold(s, 0); s.attack([bear, elf, [ch, 2]]); s.show('attack'); who(s);
    s.note('try: Opp blocks Lab Bear with Llanowar Elves'); noblock(s, 1); s.block([['Llanowar Elves', 'Lab Bear']]); tried(s, () => s.replies()); who(s);
    s.note('Opp declares no blocks'); lower(s, 0); walk(s, 'combat_damage'); s.show('combat damage, Sword trigger'); lives(s); who(s);
    resolveStay(s); s.show('Sword trigger resolved'); chars(s, ch); s.note(`attacking: ${JSON.stringify((s.snap?.overlay as any).combat?.attackers?.map((a: any) => s.name(a.iid)))}; land played this turn: ${JSON.stringify((s.snap?.overlay as any).landsPlayed)}`); s.note(`Forests: ${s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Forest').map((i) => (s.t.cards[i].tapped ? 'T' : 'untapped')).join(', ')}`);
    resolveStay(s); s.show('new Craterhoof trigger resolved'); pt(s); lives(s);
  },
  'R5-102': () => {
    const s = new S('R5-102', [{ battlefield: ['Heliod, the Radiant Dawn', ...n(3, 'Plains'), ...n(2, 'Island')], hand: ['Overlord of the Floodpits', 'Plains'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }, {}], { turn: 6 });
    order(s); noblock(s); noblock(s, 2);
    const he = bf(s, 'Heliod, the Radiant Dawn'), ov = s.findAny('Overlord of the Floodpits', 0), pl = s.findAny('Plains', 0, 'hand');
    s.abilities('Heliod, the Radiant Dawn');
    s.will(/pay 2 life/i, yes(s), 0);
    s.use(he, idx(s, he), 0, { pay: n(3, 'Plains') }); s.show('transform activated'); lives(s); s.resolveTop(); s.show('resolved'); chars(s, he); lives(s);
    walk(s, 'draw'); s.show("Opp's draw step"); hands(s);
    hold(s, 0); if (s.snap?.stack.priority === 1) s.pass(); who(s);
    s.note(`impending cost: ${JSON.stringify(s.cost(ov, 0, { alt: 'impending' })?.lines)}`);
    s.put(ov, 0, { alt: 'impending' }, { pay: n(2, 'Island') }); s.show('Overlord cast'); resolveStay(s); s.show('Overlord resolved, trigger'); chars(s, ov);
    s.will(/discard/i, (q: any) => { s.note(`question "${q.text}" offers ${q.among.map((i: string) => s.name(i)).join(', ')}`); return [pl]; }, 0);
    resolveStay(s); s.show('trigger resolved'); hands(s); zone(s, 'graveyard'); lower(s, 0);
    hold(s, 1); walk(s, 'main1'); who(s);
    s.note("(deliberate try: a 'SCRIPT? … not offered' and the refusal that follows mean the engine does not offer that choice)"); s.note('try: Opp casts Swords to Plowshares on the Overlord'); s.will(/target/i, obj(s, ov), 1);
    tried(s, () => s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] })); s.show('after the try'); zone(s, 'hand', 1); lower(s, 1); s.rules = s.rules.filter((r) => r.seat !== 1); noblock(s);
    goTurn(s, 8, 'main1'); s.note("Cara's turn"); chars(s, ov);
    goTurn(s, 9, 'main1'); s.show('your next turn'); chars(s, ov);
    enter(s, 'beginning_of_combat'); s.note('try: attack with the Overlord'); declare(s, [ov], 1); tried(s, () => s.replies()); who(s); chars(s, ov);
    s.note('attack with nothing'); walk(s, 'end'); s.show('end step'); s.settle(); s.show('end step triggers resolved'); chars(s, ov);
  },
  'R5-103': () => {
    const s = new S('R5-103', [{ battlefield: ['Laughing Jasper Flint', ...n(6, 'Swamp')] }, { library: ['Goldspan Dragon', 'Mountain', 'Llanowar Elves', 'Sol Ring'] }], { turn: 6 });
    order(s); noblock(s);
    s.will(/target/i, obj(s, 'p1'), 0);
    startAt(s, 6, 1, 'end'); goTurn(s, 7, 'upkeep'); s.show('your upkeep, trigger'); resolveStay(s); s.show('resolved'); all(s);
    const dr = s.t.players[1].zones.exile.find((i) => s.name(i) === 'Goldspan Dragon')!;
    goMain(s);
    if (dr) { s.note(`cost: ${JSON.stringify(s.cost(dr, 0)?.lines)}`); s.put(dr, 0, {}, { pay: n(5, 'Swamp') }); s.show('Dragon cast'); s.resolveTop(); s.show('Dragon resolved'); chars(s, dr); s.note(`owner: ${s.t.players[(s.t.cards[dr] as any).owner]?.name}`); }
    s.attack([dr]); s.show('attack trigger'); resolveStay(s); s.show('resolved'); fin(s); s.show('after damage'); lives(s); s.note(`Treasures: ${toks(s, 'Treasure').length}`);
    goTurn(s, 8, 'main1'); hands(s); s.show("Opp's turn");
    s.will(/target/i, obj(s, 'p1'), 0);
    goTurn(s, 9, 'upkeep'); s.show('your next upkeep, trigger'); resolveStay(s); s.show('resolved'); all(s);
    goMain(s);
    const ex = (nm: string) => s.t.players[1].zones.exile.find((i) => s.name(i) === nm)!;
    const el = ex('Llanowar Elves'), so = ex('Sol Ring');
    const tr = toks(s, 'Treasure')[0];
    if (tr) { s.note('the Treasure has the two mana abilities listed here; the second (two mana of one colour) is used'); colourIdx(s, tr, 'U'); s.use(tr, 1, 0, { color: 'U' }); } floating(s);
    if (el) { s.put(el, 0, {}, { pay: [] }); s.show('Elves cast'); floating(s); s.resolveTop(); s.show('Elves resolved'); chars(s, el); }
    if (so) { s.put(so, 0, {}, { pay: [] }); s.show('Sol Ring cast'); floating(s); s.resolveTop(); s.show('Sol Ring resolved'); chars(s, so); }
  },
  'R5-104': () => {
    const s = new S('R5-104', [{ battlefield: ["Tilonalli's Summoner", 'Lab Bear', 'Lightning Greaves', 'Whispersilk Cloak', ...n(5, 'Mountain')] }, { battlefield: ['Lab Bear'] }], { turn: 6 });
    deals(s); order(s);
    const su = bf(s, "Tilonalli's Summoner"), bear = bf(s, 'Lab Bear'), gr = bf(s, 'Lightning Greaves'), cl = bf(s, 'Whispersilk Cloak'), ob = bf(s, 'Lab Bear', 1);
    attach(s, gr, su);
    const count = () => s.note(`your permanents: ${s.t.players[0].zones.battlefield.length}; city's blessing (overlay): ${JSON.stringify((s.snap?.overlay as any).blessing ?? (s.snap?.overlay as any).cityBlessing ?? (s.snap?.overlay as any).designations ?? null)}; seat: ${JSON.stringify((s.t.players[0] as any).blessing ?? (s.t.players[0] as any).cityBlessing ?? null)}`);
    const att = () => s.note(`Greaves on ${s.t.cards[gr].attachedTo ? s.name(s.t.cards[gr].attachedTo) : 'nothing'}, Cloak on ${s.t.cards[cl].attachedTo ? s.name(s.t.cards[cl].attachedTo) : 'nothing'}`);
    count();
    s.abilities('Whispersilk Cloak');
    s.note("(deliberate try: a 'SCRIPT? … not offered' and the refusal that follows mean the engine does not offer that choice)"); s.note('try: equip Cloak to Summoner'); s.will(/target/i, obj(s, su), 0); tried(s, () => s.use(cl, idx(s, cl), 0, { pay: ['Mountain', 'Mountain'] })); att(); s.show('after the try');
    s.rules = s.rules.filter((r) => !/target/.test(String(r.when)));
    s.will(/target/i, obj(s, bear), 0);
    s.use(gr, idx(s, gr), 0, { pay: [] }); s.resolveTop(); att(); chars(s, bear); chars(s, su);
    s.will(/target/i, obj(s, su), 0);
    s.use(cl, idx(s, cl), 0, { pay: ['Mountain', 'Mountain'] }); s.resolveTop(); att(); chars(s, su);
    s.note('try: equip Greaves back to Summoner'); s.will(/target/i, obj(s, su), 0); tried(s, () => s.use(gr, idx(s, gr), 0, { pay: [] })); att();
    s.rules = s.rules.filter((r) => !/target/.test(String(r.when)));
    s.will(/choose X/, (q: any) => { s.note(`question ${q.kind} "${q.text}" max ${q.max}`); return q.kind === 'number' ? 2 : true; }, 0);
    s.will(/pay/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" costs ${q.costs}`); return true; }, 0);
    s.attack([su]); s.show('attack trigger'); resolveStay(s); s.show('trigger resolved'); count(); const toksE = toks(s, 'Elemental'); for (const t of toksE) chars(s, t); s.note(`attacking: ${JSON.stringify((s.snap?.overlay as any).combat?.attackers?.map((a: any) => s.name(a.iid)))}; stack ${s.snap?.stack.items.length}`);
    s.note('try: Opp blocks the Summoner with Lab Bear'); s.block([['Lab Bear', su]]); tried(s, () => s.replies());
    s.note('Opp blocks one Elemental'); s.block([[ob, toksE[0]]]); walk(s, 'main2'); s.show('after damage'); lives(s); count(); zone(s, 'graveyard', 1);
    walk(s, 'end'); s.show('end step'); s.settle(); s.show('end step triggers resolved'); count(); zone(s, 'exile');
  },
  'R5-105': () => {
    // (Rewritten 2026-12-28: the script leaned on the "Deal combat damage" button, which the game no longer has, to stop here. It told the damage steps apart by counting the questions, the button among them; now by the damage already dealt, and You hold so the steps are two stops.)
    const s = new S('R5-105', [{ battlefield: ['Urabrask the Hidden', ...n(8, 'Plains')], hand: ['Zetalpa, Primal Dawn'] }, { battlefield: ['Lab Dragon', 'Forest', 'Plains'], hand: ['Llanowar Elves', 'Swords to Plowshares'] }], { turn: 8 });
    order(s);
    s.note("(the first 'You don't have priority' below is the script's own walking to Opp's turn)"); startAt(s, 7, 0, 'end'); goTurn(s, 8, 'main1');
    const ur = bf(s, 'Urabrask the Hidden'), dr = bf(s, 'Lab Dragon', 1), el = s.findAny('Llanowar Elves', 1), ze = s.findAny('Zetalpa, Primal Dawn', 0);
    s.put(el, 1, {}, { pay: ['Forest'] }); s.resolveTop(); s.show('Elves resolved'); chars(s, el);
    goTurn(s, 9, 'main1'); s.show('your turn'); chars(s, el);
    s.put(ze, 0, {}, { pay: n(8, 'Plains') }); s.resolveTop(); s.show('Zetalpa resolved'); chars(s, ze);
    heldAttack(s, [ze]); s.show('Zetalpa attacks'); chars(s, ze);
    s.will(/target/i, obj(s, ur), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); s.resolveTop(); s.show('Swords resolved'); lives(s); chars(s, ze); s.note(`attacking: ${JSON.stringify((s.snap?.overlay as any).combat?.attackers?.map((a: any) => s.name(a.iid)))}`);
    lower(s, 1);
    s.will(/block with which/i, obj(s, dr), 1);
    s.will(/damage|assign/i, (q: any) => { const step = s.damageSteps + 1; s.note(`question ${q.kind} "${q.text}" ${JSON.stringify(q.parts?.map((p: any) => p.label))} preset ${q.preset?.join('/')} total ${q.total} options ${JSON.stringify(q.options ?? '')}`); return q.kind === 'divide' ? q.parts.map((p: any) => (/Dragon/.test(p.label) ? (step === 1 ? 4 : 1) : step === 1 ? 0 : 3)) : 0; }, 0, true);
    s.stays(0); s.block([['Lab Dragon', ze]]); s.show('blocks'); who(s);
    for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, mode: 'all' }, 'raises a hand');
    for (let i = 0; i < 20 && s.t.step !== 'main2'; i++) { const pr = s.snap?.stack.priority; if (s.snap?.pending) s.reply(); else if (pr === null || pr === undefined) adv(s, 'main2'); else { s.act({ kind: 'pass', seat: pr }, 'pass'); } s.note(`step ${s.t.step}: life ${s.t.players.map((p) => p.life).join('/')}; Dragon ${s.zoneOf(dr)} damage ${s.snap?.overlay.damage?.[dr] ?? 0}; Zetalpa damage ${s.snap?.overlay.damage?.[ze] ?? 0}`); }
    s.show('after combat'); chars(s, ze); all(s); lives(s);
  },
  'R5-106': () => {
    const s = new S('R5-106', [{ battlefield: ['Goro-Goro and Satoru', 'Lab Elf', 'Island', 'Island'], hand: ["Sakashima's Student"] }, {}], { turn: 6 });
    deals(s); order(s); noblock(s);
    const go = bf(s, 'Goro-Goro and Satoru'), elf = bf(s, 'Lab Elf'), st = s.findAny("Sakashima's Student", 0);
    s.abilities("Sakashima's Student");
    const ab = s.behaviourOf(s.t.cards[st].defId).faces[0].abilities.findIndex((a: any) => /ninjutsu/i.test(JSON.stringify(a)));
    s.note('try: ninjutsu in main phase 1 (before any attack)'); tried(s, () => s.use(st, ab, 0, { zone: 'hand', pay: ['Island', 'Island'] }));
    hold(s, 0); s.attack([elf]); s.show('attack'); who(s); s.block([]); s.show('declare blockers'); who(s);
    s.will(/return|ninjutsu/i, (q: any) => { s.note(`question "${q.text}"`); return [elf]; }, 0);
    s.use(st, ab, 0, { zone: 'hand', pay: ['Island', 'Island'] }); s.show('ninjutsu activated'); hands(s);
    s.will(/copy/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify(q.options ?? (q.among ?? []).map((i: string) => s.label(i)))}; Student is in ${s.zoneOf(st)}`); return q.kind === 'may' ? true : [go]; }, 0, true);
    s.will(/keep|legend/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify((q.among ?? []).map((i: string) => `${s.label(i)}${i === st ? ' (the Student)' : ' (the original)'}`))}`); return [st]; }, 0);
    resolveStay(s); s.show('resolved'); chars(s, st); s.note(`copyOf ${s.t.cards[st].copyOf}; Student zone ${s.zoneOf(st)}; original in ${s.zoneOf(go)}; attacking: ${JSON.stringify((s.snap?.overlay as any).combat?.attackers?.map((a: any) => a.iid === st ? 'the Student' : s.name(a.iid)))}`); zone(s, 'graveyard'); hands(s);
    lower(s, 0); walk(s, 'combat_damage'); s.show('combat damage, trigger'); lives(s); s.settle(); s.show('trigger resolved'); pt(s);
  },
  'R5-107': () => {
    const s = new S('R5-107', [{ battlefield: ['Tannuk, Steadfast Second', ...n(3, 'Mountain')], hand: ['Ilharg, the Raze-Boar', 'Scourge of the Throne'], library: n(20, 'Forest') }, {}, {}], { turn: 6 });
    s.t.players[0].zones.library.splice(20); s.note(`your library has ${s.t.players[0].zones.library.length} cards`);
    order(s, /exile|Ilharg/i, /return|Scourge/i); noblock(s); noblock(s, 2);
    s.setup({ type: 'life', seat: 2, delta: 5 } as never);
    const il = s.findAny('Ilharg, the Raze-Boar', 0), sc = s.findAny('Scourge of the Throne', 0);
    s.note(`warp cost: ${JSON.stringify(s.cost(il, 0, { alt: 'warp' })?.lines)}`);
    s.put(il, 0, { alt: 'warp' }, { pay: n(3, 'Mountain') }); s.resolveTop(); s.show('Ilharg resolved'); chars(s, il);
    s.will(/./, (q: any) => { s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify(q.options ?? (q.among ?? []).map((i: string) => s.label(i)) ?? '')}`); return q.kind === 'may' ? true : (q.among?.includes(sc) ? [sc] : q.among?.includes('p2') ? ['p2'] : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o: string) => /Cara/.test(o))) : q.among?.slice(0, 1)); }, 0, true);
    s.attack([il]); s.show('attack trigger'); resolveStay(s); s.show('trigger resolved'); chars(s, sc); s.note(`attacking: ${JSON.stringify((s.snap?.overlay as any).combat?.attackers?.map((a: any) => `${s.name(a.iid)} → ${s.t.players[a.defender].name}`))}`);
    s.rules = s.rules.filter((r) => String(r.when) !== '/./'); order(s, /exile|Ilharg/i, /return|Scourge/i);
    walk(s, 'main2'); s.show('after damage'); lives(s); chars(s, sc); chars(s, il);
    s.will(/library|third/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" ${JSON.stringify(q.options ?? '')}`); return q.kind === 'may' ? true : Math.max(0, q.options.findIndex((o: string) => /library|third/i.test(o))); }, 0, true);
    walk(s, 'end'); s.show('end step, triggers on the stack'); who(s);
    s.resolveTop(); s.show('first resolved'); hands(s); zone(s, 'exile'); s.resolveTop(); s.show('second resolved'); zone(s, 'exile'); hands(s);
    s.settle(); s.show('all resolved'); zone(s, 'exile'); hands(s); s.note(`library top three: ${s.t.players[0].zones.library.slice(0, 4).map((i) => s.name(i)).join(', ')} (${s.t.players[0].zones.library.length} cards)`);
    s.note(`may Ilharg be cast now? zone ${s.zoneOf(il)}; grants: ${JSON.stringify((s.snap?.overlay as any).playable ?? (s.snap?.overlay as any).lets ?? null)}`);
  },
  'R5-108': () => {
    const s = new S('R5-108', [{ battlefield: ['Avatar Kyoshi, Earthbender', 'Earthbender Ascension', ...n(8, 'Forest')], hand: ['Llanowar Elves', 'Forest'] }, { battlefield: ['Lab Bear', 'Plains'], hand: ['Swords to Plowshares'] }, {}, {}], { turn: 10 });
    order(s); noblock(s, 2); noblock(s, 3);
    const ky = bf(s, 'Avatar Kyoshi, Earthbender'), as = bf(s, 'Earthbender Ascension'), fa = perms(s, 'Forest')[0], ob = bf(s, 'Lab Bear', 1);
    ctr(s, as, 'quest', 2); s.note(`Forest A is ${fa}`);
    const q = () => s.note(`Ascension counters ${JSON.stringify(s.t.cards[as].counters)}`);
    const fora = () => { s.note('Forest A:'); chars(s, fa); };
    s.land('Forest'); s.show('Forest played'); s.settle(); s.show('landfall resolved'); q();
    mana(s, fa, 'G'); floating(s); s.put('Llanowar Elves', 0, {}, { pay: [] }); s.resolveTop(); s.show('Elves resolved');
    s.will(/target/i, obj(s, fa), 0);
    enter(s, 'beginning_of_combat'); s.show('Kyoshi trigger'); resolveStay(s); s.show('resolved'); fora();
    give(s);
    s.note("(deliberate try: a 'SCRIPT? … not offered' and the refusal that follows mean the engine does not offer that choice)"); s.note('try: Opp casts Swords to Plowshares on Avatar Kyoshi'); s.will(/target/i, obj(s, ky), 1); tried(s, () => s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] })); zone(s, 'hand', 1);
    s.rules = s.rules.filter((r) => r.seat !== 1);
    s.note('Opp casts it on Forest A'); s.will(/target/i, obj(s, fa), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); s.resolveTop(); s.show('Swords resolved'); lives(s); zone(s, 'exile'); lower(s, 1);
    s.will(/target/i, obj(s, ky), 0);
    resolveStay(s); s.show('return trigger resolved'); fora(); resolveStay(s); s.show('landfall resolved'); q(); resolveStay(s); s.show('follow-up resolved'); chars(s, ky);
    s.will(/block with which/i, obj(s, ob), 1);
    s.will(/damage|assign/i, (x: any) => { s.note(`question ${x.kind} "${x.text}" ${JSON.stringify(x.parts?.map((p: any) => p.label))} preset ${x.preset?.join('/')}`); return x.kind === 'divide' ? x.parts.map((p: any) => (/Bear/.test(p.label) ? 2 : x.total - 2)) : 0; }, 0, true);
    s.attack([ky]); walk(s, 'main2'); s.show('after damage'); lives(s); zone(s, 'graveyard', 1); chars(s, ky);
  },
  'R5-109': () => {
    // (Rewritten 2026-12-28: the script leaned on the "Deal combat damage" button, which the game no longer has, to stop here. Opp holds every priority, so the table stands in the blocks before the damage.)
    const s = new S('R5-109', [{ battlefield: ['Lab Bear', ...n(5, 'Plains'), 'Forest'], hand: ['Elspeth, Storm Slayer', 'Llanowar Elves'] }, { battlefield: ['Lab Bear', 'Lab Dragon'] }, {}], { turn: 6 });
    deals(s); order(s); noblock(s, 2);
    const mb = bf(s, 'Lab Bear'), ob = bf(s, 'Lab Bear', 1), dr = bf(s, 'Lab Dragon', 1), el = s.findAny('Elspeth, Storm Slayer', 0), le = s.findAny('Llanowar Elves', 0);
    s.put(el, 0, {}, { pay: n(5, 'Plains') }); s.resolveTop(); s.show('Elspeth resolved'); chars(s, el);
    s.abilities('Elspeth, Storm Slayer');
    const ab = s.behaviourOf(s.t.cards[el].defId).faces[0].abilities;
    const plus = ab.findIndex((a: any) => a.kind === 'activated' && /create_token/.test(JSON.stringify(a.effects))), zero = ab.findIndex((a: any) => a.kind === 'activated' && /\+1\/\+1|flying/i.test(JSON.stringify(a.effects)));
    s.use(el, plus, 0, { pay: [] }); s.resolveTop(); s.show('+1 resolved'); chars(s, el);
    goTurn(s, 7, 'main1'); goTurn(s, 8, 'main1'); goTurn(s, 9, 'main1'); s.show('your next turn'); 
    s.use(el, zero, 0, { pay: [] }); s.resolveTop(); s.show('0 resolved'); pt(s); chars(s, el);
    s.note('try: a second loyalty ability'); tried(s, () => s.use(el, plus, 0, { pay: [] }));
    s.put(le, 0, {}, { pay: ['Forest'] }); s.resolveTop(); s.show('Elves resolved'); chars(s, le);
    const sold = toks(s, 'Soldier');
    hold(s, 0); s.attack(sold); s.show('attack'); s.note('try: Opp blocks a Soldier with Lab Bear'); noblock(s, 1); s.block([[ob, sold[0]]]); tried(s, () => s.replies()); s.note('Opp declares no blocks'); lower(s, 0); walk(s, 'main2'); s.show('after damage'); lives(s);
    goTurn(s, 10, 'main1'); s.show("Opp's turn"); pt(s);
    s.will(/block with which/i, obj(s, mb), 0);
    s.stays(1); s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [{ iid: dr, defender: 0, planeswalker: el }] }, 'Opp attacks Elspeth with Lab Dragon'); s.replies(); s.show('Opp attacks'); who(s);
    if (s.t.step === 'declare_attackers') s.toDamage(); if (s.t.step !== 'main2') walk(s, 'main2'); s.show('after damage'); chars(s, el); chars(s, dr); zone(s, 'graveyard'); lives(s); pt(s);
    goTurn(s, 11, 'main1'); s.note("Cara's turn"); pt(s); goTurn(s, 12, 'main1'); s.note('(the engine gives no stop in an upkeep with nothing on the stack: the table is read as your turn 12 begins, at its first stop, main 1)'); who(s); s.show('your next turn, first stop'); pt(s); chars(s, el);
  },
  'R5-110': () => {
    const s = new S('R5-110', [{ battlefield: ['Lab Shrine', 'Cave of the Frost Dragon', ...n(8, 'Island'), 'Plains'], hand: ['Mirrormade', 'Entity Tracker'] }, { battlefield: ['Sol Ring'] }], { turn: 10 });
    order(s); noblock(s);
    const sh = bf(s, 'Lab Shrine'), cave = bf(s, 'Cave of the Frost Dragon'), sol = bf(s, 'Sol Ring', 1), mm = s.findAny('Mirrormade', 0), et = s.findAny('Entity Tracker', 0);
    s.put(mm, 0, {}, { pay: n(3, 'Island') }); s.show('Mirrormade cast'); who(s);
    s.put(et, 0, {}, { pay: n(3, 'Island') }); s.show('Entity Tracker cast'); s.resolveTop(); s.show('Tracker resolved'); 
    s.will(/copy/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify(q.options ?? (q.among ?? []).map((i: string) => s.label(i)))} ${q.min}-${q.max} none=${q.none}`); return q.kind === 'may' ? true : [sol]; }, 0, true);
    hands(s); s.resolveTop(); s.show('Mirrormade resolved'); chars(s, mm); s.note(`stack ${s.snap?.stack.items.length}`); hands(s);
    s.abilities('Cave of the Frost Dragon');
    mana(s, mm, 'C'); floating(s);
    const ab = s.behaviourOf(s.t.cards[cave].defId).faces[0].abilities.findIndex((a: any) => a.kind === 'activated' && !a.isManaAbility);
    s.use(cave, ab, 0, { pay: ['Island', 'Island', 'Plains'] }); s.show('animation activated'); floating(s); s.resolveTop(); s.show('animated'); chars(s, cave);
    s.attack([cave]); fin(s); s.show('after damage'); lives(s);
  },
  'R5-111': () => {
    const s = new S('R5-111', [{ battlefield: ["Saryth, the Viper's Fang", 'Rhonas the Indomitable', ...n(4, 'Forest')] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 6 });
    deals(s); order(s); noblock(s);
    const sa = bf(s, "Saryth, the Viper's Fang"), rh = bf(s, 'Rhonas the Indomitable');
    s.note('try: declare Rhonas'); declare(s, [rh], 1); tried(s, () => s.replies()); who(s); s.note(`Rhonas tapped ${s.t.cards[rh].tapped}`);
    s.abilities('Rhonas the Indomitable'); s.abilities("Saryth, the Viper's Fang");
    const ra = idx(s, rh, (a) => a.kind === 'activated');
    s.will(/target/i, (q: any) => { s.note(`question "${q.text}" offers ${q.among.map((i: string) => s.label(i)).join(', ')}`); return [sa]; }, 0);
    s.use(rh, ra, 0, { pay: n(3, 'Forest') }); s.resolveTop(); s.show('Rhonas ability resolved'); chars(s, sa); chars(s, rh);
    s.note('try: Rhonas targets itself'); s.note('(the choices offered above are what the engine allows)');
    heldAttack(s, [rh]); s.show('Rhonas attacks'); chars(s, rh); s.note(`attacking: ${JSON.stringify((s.snap?.overlay as any).combat?.attackers?.map((a: any) => s.name(a.iid)))}`);
    s.will(/target/i, obj(s, rh), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); s.pass(); who(s);
    s.will(/target/i, obj(s, rh), 0);
    s.use(sa, idx(s, sa, (a) => a.kind === 'activated'), 0, { pay: ['Forest'] }); s.show('Saryth ability'); s.resolveTop(); s.show('Saryth ability resolved'); chars(s, rh); s.note(`attacking: ${JSON.stringify((s.snap?.overlay as any).combat?.attackers?.map((a: any) => s.name(a.iid)))}`);
    s.resolveTop(); s.show('Swords dealt with'); zone(s, 'graveyard', 1); chars(s, rh); lives(s);
    lower(s, 1); fin(s); s.show('after damage'); lives(s); chars(s, rh);
  },
  'R5-112': () => {
    const s = new S('R5-112', [{ battlefield: ['Elspeth, Storm Slayer', 'Lab Bear', "Luxior, Giada's Gift", ...n(5, 'Forest')], hand: ['Rancor'] }, {}], { turn: 8 });
    order(s); noblock(s);
    const el = bf(s, 'Elspeth, Storm Slayer'), bear = bf(s, 'Lab Bear'), lux = bf(s, "Luxior, Giada's Gift"), ra = s.findAny('Rancor', 0);
    ctr(s, el, 'loyalty', 5);
    s.note('try: cast Rancor on Elspeth'); s.will(/target|enchant/i, (q: any) => { s.note(`question "${q.text}" offers ${q.among.map((i: string) => s.label(i)).join(', ')}`); return [q.among.includes(el) ? el : el]; }, 0); tried(s, () => s.put(ra, 0, {}, { pay: ['Forest'] })); s.show('after the try'); zone(s, 'hand');
    s.rules = s.rules.filter((r) => !/target/.test(String(r.when))); if (s.snap?.stack.items.length) s.note('RUNNER: something is on the stack after the try');
    s.abilities("Luxior, Giada's Gift");
    const abs = s.behaviourOf(s.t.cards[lux].defId).faces[0].abilities.map((a: any, i: number) => ({ a, i })).filter((x: any) => x.a.kind === 'activated');
    const pw = abs.find((x: any) => /planeswalker/i.test(JSON.stringify(x.a)))?.i ?? abs[0].i, ord = abs.find((x: any) => x.i !== pw)?.i;
    s.will(/target/i, obj(s, el), 0);
    s.use(lux, pw, 0, { pay: ['Forest'] }); s.resolveTop(); s.show('Luxior on Elspeth'); chars(s, el);
    s.will(/target|enchant/i, obj(s, el), 0);
    s.put(ra, 0, {}, { pay: ['Forest'] }); s.resolveTop(); s.show('Rancor resolved'); chars(s, el);
    s.attack([el]); fin(s); s.show('after damage'); lives(s);
    s.abilities('Elspeth, Storm Slayer');
    const plus = s.behaviourOf(s.t.cards[el].defId).faces[0].abilities.findIndex((a: any) => a.kind === 'activated' && /create_token/.test(JSON.stringify(a.effects)));
    s.use(el, plus, 0, { pay: [] }); s.resolveTop(); s.show('+1 resolved'); chars(s, el); s.note(`Soldiers: ${toks(s, 'Soldier').length}; Elspeth tapped ${s.t.cards[el].tapped}`);
    s.will(/target/i, obj(s, bear), 0);
    s.use(lux, ord, 0, { pay: n(3, 'Forest') }); s.resolveTop(); s.show('Luxior on Lab Bear'); chars(s, el); chars(s, bear); zone(s, 'graveyard'); s.note(`stack ${s.snap?.stack.items.length}`); s.settle(); s.show('Rancor trigger resolved'); hands(s); zone(s, 'graveyard'); chars(s, el); chars(s, bear);
  },
});
