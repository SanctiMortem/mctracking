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

play({
  'R5-029': () => {
    const s = new S('R5-029', [{ battlefield: ['Tireless Provisioner', ...n(8, 'Forest')], hand: ['Memnarch, the Warden', 'Forest', 'Forest'], library: n(5, 'Lab Bear') }, {}], { turn: 5 });
    order(s); noblock(s);
    s.will(/choose one/i, word(s, /treasure/i), 0);
    s.land('Forest'); s.show('first Forest, trigger'); s.settle(); s.show('landfall resolved'); 
    const tr = toks(s, 'Treasure')[0];
    mana(s, tr, 'G'); floating(s); s.note(`Treasures: ${toks(s, 'Treasure').length}`);
    const mem = s.findAny('Memnarch, the Warden', 0);
    s.put(mem, 0, {}, { pay: n(9, 'Forest') }); s.show('Memnarch cast'); floating(s); s.resolveTop(); s.show('Memnarch resolved, enters trigger'); s.settle(); s.show('enters trigger resolved'); who(s);
    s.to('next_turn'); who(s); s.to('next_turn'); who(s); s.show('your next turn'); hands(s);
    s.will(/choose one/i, word(s, /food/i), 0);
    s.land('Forest'); s.show('second Forest, trigger'); s.settle(); s.show('landfall resolved');
    s.attack(['Memnarch, the Warden']); s.show('attack, trigger on the stack'); who(s);
    const food = toks(s, 'Food')[0];
    s.use(food, idx(s, food, (a) => a.kind === 'activated'), 0, { pay: ['Forest', 'Forest'] }); s.show('Food ability on the stack'); s.resolveTop(); s.show('Food resolved'); lives(s);
    s.resolveTop(); s.show('attack trigger resolved'); hands(s);
    fin(s); s.show('after damage'); lives(s); hands(s);
  },
  'R5-030': () => {
    const s = new S('R5-030', [{ battlefield: ['Coiling Oracle', ...n(4, 'Island'), 'Forest'], hand: ["Man-o'-War", 'Forest'], library: ['Island', 'Lab Bear'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 4 });
    order(s);
    const oracle = bf(s, 'Coiling Oracle'), mw = s.findAny("Man-o'-War", 0);
    s.will(/target/i, obj(s, oracle), 0);
    s.put(mw, 0, {}, { pay: n(3, 'Island') }); s.resolveTop(); s.show('Man-o-War resolved, trigger on stack'); who(s);
    hold(s, 2); s.pass(); who(s); s.pass(); who(s);
    s.will(/target/i, obj(s, mw), 2);
    s.put('Swords to Plowshares', 2, {}, { pay: ['Plains'] }); s.show('Swords cast'); s.resolveTop(); s.show('Swords resolved'); lives(s); zone(s, 'exile');
    lower(s, 2); s.resolveTop(); s.show('Man-o-War trigger resolved'); zone(s, 'hand');
    s.put(oracle, 0, {}, { pay: ['Forest', 'Island'] }); s.show('Oracle cast'); s.resolveTop(); s.show('Oracle resolved, trigger'); s.settle(); s.show('Oracle trigger resolved'); zone(s, 'hand'); s.note(`top of library: ${s.name(s.t.players[0].zones.library[0])}`);
    s.land('Forest'); s.settle(); s.show('Forest played'); hands(s);
    const lands = s.t.players[0].zones.battlefield.filter((i) => ['Island', 'Forest'].includes(s.name(i))); s.note(`your lands ${lands.length}: untapped ${lands.filter((i) => !s.t.cards[i].tapped).map((i) => s.name(i)).join(', ')}; top of library ${s.name(s.t.players[0].zones.library[0])}`); lives(s);
  },
  'R5-031': () => {
    const s = new S('R5-031', [{ battlefield: n(2, 'Swamp'), hand: ['Raucous Theater', 'Overlord of the Balemurk'], library: ['Lab Dragon', 'Lightning Bolt', 'Swamp', 'Sol Ring', 'Mountain', 'Forest'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }]);
    order(s);
    const ov = s.findAny('Overlord of the Balemurk', 0);
    s.will(/surveil/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" shows ${(q.cards ?? []).map((i: string) => s.name(i)).join(', ')} ${JSON.stringify(q.options ?? '')}`); return q.kind === 'order_library' ? { top: [], away: q.cards } : true; }, 0);
    s.land('Raucous Theater'); s.show('Theater played'); s.settle(); s.show('surveil resolved'); zone(s, 'graveyard');
    s.note(`cost of the impending cast: ${JSON.stringify(s.cost(ov, 0, { alt: 'impending' }))}`);
    s.put(ov, 0, { alt: 'impending' }, { pay: n(2, 'Swamp') }); s.show('Overlord cast'); s.resolveTop(); s.show('Overlord resolved, trigger'); chars(s, ov);
    give(s);
    s.note('try: Opp casts Swords to Plowshares on the Overlord'); s.will(/target/i, obj(s, ov), 1);
    tried(s, () => s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] })); s.show('after the try'); zone(s, 'hand', 1);
    s.rules = s.rules.filter((r) => r.seat !== 1); lower(s, 1);
    const dr = s.findAny('Lab Dragon', 0);
    s.will(/return|Balemurk|card/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify((q.among ?? []).map((i: string) => s.name(i)))} ${q.min}-${q.max} ${JSON.stringify(q.options ?? '')} none=${q.none}`); return q.kind === 'may' ? true : [dr]; }, 0, true);
    s.settle(); s.show('enters trigger resolved'); zone(s, 'hand'); zone(s, 'graveyard');
    enter(s, 'beginning_of_combat');
    s.note('try: attack with the Overlord'); s.attack([ov]); s.show('after the try'); chars(s, ov); who(s);
    walk(s, 'end'); s.show('end step'); s.settle(); s.show('end step trigger resolved'); chars(s, ov);
  },
  'R5-032': () => {
    const s = new S('R5-032', [{ battlefield: ['Terror of the Peaks', ...n(3, 'Mountain')], hand: ['Reinforced Ronin'], library: ['Lab Bear'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 5 });
    order(s); noblock(s);
    const terr = bf(s, 'Terror of the Peaks'), ron = s.findAny('Reinforced Ronin', 0);
    s.will(/target/i, obj(s, 'p1'), 0);
    s.put(ron, 0, {}, { pay: ['Mountain'] }); s.resolveTop(); s.show('Ronin resolved, Terror trigger'); chars(s, ron);
    hold(s, 1); s.pass(); who(s);
    s.will(/target/i, obj(s, terr), 1); s.will(/life/i, yes(s), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); lives(s); s.resolveTop(); s.show('Swords resolved'); lives(s); zone(s, 'exile');
    lower(s, 1); s.resolveTop(); s.show('Terror trigger resolved'); lives(s);
    s.attack([ron]); s.show('Ronin attacks'); fin(s); s.show('after damage'); lives(s);
    walk(s, 'end'); s.show('end step'); s.settle(); s.show('Ronin trigger resolved'); zone(s, 'hand'); who(s);
    s.abilities('Reinforced Ronin');
    s.use(ron, idx(s, ron, (a) => a.kind === 'activated'), 0, { zone: 'hand', pay: ['Mountain', 'Mountain'] }); s.show('channel on the stack'); zone(s, 'graveyard'); zone(s, 'hand'); s.resolveTop(); s.show('channel resolved'); hands(s); who(s);
  },
  'R5-033': () => {
    const s = new S('R5-033', [{ battlefield: ['Avatar Kyoshi, Earthbender', ...n(8, 'Forest')], hand: ['Awakener Druid', 'Flare of Cultivation'], library: n(4, 'Forest') }, {}], { turn: 9 });
    order(s); noblock(s); deals(s);
    const fa = perms(s, 'Forest')[0]; s.note(`Forest A is ${fa}`);
    const fora = () => { s.note('Forest A:'); chars(s, fa); };
    s.will(/target/i, obj(s, fa), 0);
    s.put('Awakener Druid', 0, {}, { pay: n(3, 'Forest') }); s.resolveTop(); s.show('Druid resolved, trigger'); s.settle(); s.show('Druid trigger resolved'); fora();
    s.will(/target/i, obj(s, fa), 0); s.will(/attack Opp with which/i, obj(s, fa), 0);
    enter(s, 'beginning_of_combat'); s.show('Kyoshi trigger'); s.settle(); s.show('Kyoshi resolved'); fora();
    if (s.t.step === 'beginning_of_combat') s.attack([fa]); s.show('attack'); fin(s); s.show('after damage'); lives(s); fora();
    s.will(/sacrifice/i, obj(s, fa), 0);
    const fl = s.findAny('Flare of Cultivation', 0);
    let found: string[] = [];
    s.will(/search/i, (q: any) => { s.note(`search: "${q.text}" offers ${q.among.length} cards (${[...new Set(q.among.map((i: string) => s.name(i)))].join(', ')}) up to ${q.max} → ${q.to}; Forest A is in ${s.zoneOf(fa)}${s.t.cards[fa].tapped ? ' tapped' : ''}`); found = q.among.slice(0, q.max); return found; }, 0);
    floating(s);
    s.put(fl, 0, { alt: 'other' }, { pay: [] }); s.show('Flare cast'); zone(s, 'graveyard'); s.resolveTop(); s.show('top of stack resolved'); fora(); s.settle(); s.show('Flare resolved'); fora(); hands(s);
    s.note(`your lands on the battlefield: ${s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Forest').length}; found: ${found.map((i) => `${s.zoneOf(i)}${s.t.cards[i].tapped ? ' tapped' : ''}`).join(', ')}`);
  },
  'R5-034': () => {
    const s = new S('R5-034', [{ battlefield: ['Athreos, God of Passage', 'Ojer Kaslem, Deepest Growth', 'Forest', 'Forest', 'Plains', 'Plains', 'Swamp'], library: ['Lab Bear'] }, { battlefield: ['Lab Dragon'] }], { turn: 6 });
    order(s, /from (your|the) graveyard/i, /Athreos/i, /reveal the top/i);
    s.abilities('Athreos, God of Passage'); s.abilities('Ojer Kaslem, Deepest Growth // Temple of Cultivation');
    const oj = bf(s, 'Ojer Kaslem, Deepest Growth'), dr = bf(s, 'Lab Dragon', 1), ath = bf(s, 'Athreos, God of Passage');
    s.to('beginning_of_combat'); who(s); chars(s, ath);
        s.will(/damage|assign/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" parts ${q.parts?.map((p: any) => p.label).join(' | ')} preset ${q.preset?.join('/')} options ${JSON.stringify(q.options ?? '')}`); return q.kind === 'divide' ? q.parts.map((p: any) => (/Dragon/.test(p.label) ? 5 : 1)) : 0; }, 0);
    s.will(/target/i, obj(s, 'p1'), 0);
    s.will(/pay/i, yes(s, false), 1);
    s.will(/reveal|onto the battlefield|Ojer|put/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" cards ${(q.cards ?? q.among ?? []).map((i: string) => s.name(i)).join(', ')} fit ${(q.fit ?? []).map((i: string) => s.name(i)).join(', ')} ${JSON.stringify(q.options ?? '')}`); const bear = (q.fit ?? q.among ?? []).find((i: string) => s.name(i) === 'Lab Bear'); return q.kind === 'may' ? true : q.kind === 'dig' ? { top: [bear], away: q.cards.filter((i: string) => i !== bear) } : [bear]; }, 0, true);
    s.will(/block with which/i, obj(s, dr), 1);
    s.attack([oj]); s.note(`step ${s.t.step}`); if (s.t.step === 'declare_attackers') s.block([['Lab Dragon', oj]]); if (!s.snap?.stack.items.length) walk(s, 'combat_damage'); s.show('after combat damage, triggers on the stack'); lives(s); zone(s, 'graveyard'); zone(s, 'graveyard', 1); who(s);
    s.resolveTop(); s.show('top trigger resolved'); lives(s); s.note(`top of library ${s.name(s.t.players[0].zones.library[0])}`);
    s.resolveTop(); s.show('second trigger resolved'); lives(s); zone(s, 'hand'); zone(s, 'graveyard');
    s.settle(); s.show('last trigger resolved'); lives(s); zone(s, 'hand'); zone(s, 'graveyard'); s.note(`battlefield: ${s.t.players[0].zones.battlefield.map((i) => s.name(i)).join(', ')}`);
  },
  'R5-035': () => {
    const s = new S('R5-035', [{ battlefield: ['Nissa, Resurgent Animist', 'Abandoned Air Temple', ...n(4, 'Forest')], hand: ['Commercial District', 'Rampant Growth'], library: ['Lab Bear', 'Sol Ring', 'Lab Dragon', 'Llanowar Elves', ...n(3, 'Forest')] }, {}], { turn: 5 });
    order(s, /Nissa|mana/i, /surveil|District/i);
    s.note("(the script's usual 12 filler Forests lie under the named library)");
    const nissa = bf(s, 'Nissa, Resurgent Animist'), tem = bf(s, 'Abandoned Air Temple');
    s.will(/surveil/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" shows ${(q.cards ?? []).map((i: string) => s.name(i)).join(', ')}`); return q.kind === 'order_library' ? { top: [], away: q.cards } : true; }, 0);
    s.will(/colou?r|mana/i, word(s, /white|\{W\}|^W$/i), 0);
    s.land('Commercial District'); s.show('District played'); chars(s, bf(s, 'Commercial District'));
    s.resolveTop(); s.show('surveil resolved'); zone(s, 'graveyard'); floating(s); s.resolveTop(); s.note('(no colour question was put during that resolution: the mana floats as "any")'); s.show('Nissa resolved'); floating(s); hands(s); s.note(`library ${s.t.players[0].zones.library.length}`);
    let got = '';
    s.will(/search/i, (q: any) => { got = q.among.find((i: string) => s.name(i) === 'Forest'); s.note(`search: "${q.text}" offers ${q.among.map((i: string) => s.name(i)).join(', ')}`); return [got]; }, 0);
    s.will(/colou?r|mana/i, word(s, /white|\{W\}|^W$/i), 0);
    s.put('Rampant Growth', 0, {}, { pay: ['Forest', 'Forest'] }); floating(s); s.resolveTop(); s.show('Rampant Growth resolved, trigger'); chars(s, got);
    // (The library was just shuffled: Lab Dragon goes on top of it, so that there is something to reveal before the Elf whatever the shuffle did.)
    { const [p, ...rest] = s.t.players, lib = p.zones.library, first = lib.filter((i) => ['Lab Dragon', 'Llanowar Elves'].includes(s.name(i))).sort((x, y) => s.name(x).localeCompare(s.name(y)));
      s.t = { ...s.t, players: [{ ...p, zones: { ...p.zones, library: [...first, ...lib.filter((i) => !first.includes(i))] } }, ...rest] }; }
    s.note(`library top to bottom before Nissa's second resolution: ${s.t.players[0].zones.library.map((i) => s.name(i)).join(', ')}`);
    s.settle(); s.show('Nissa second time resolved'); floating(s); hands(s); s.note(`library top to bottom: ${s.t.players[0].zones.library.map((i) => s.name(i)).join(', ')}`);
    who(s);
    s.abilities('Abandoned Air Temple');
    s.will(/colou?r|mana/i, word(s, /white|\{W\}|^W$/i), 0);
    s.use(tem, idx(s, tem, (a) => a.kind === 'activated' && !a.isManaAbility), 0, { pay: ['Forest', 'Forest'] }); s.show('Temple activated'); floating(s); s.settle(); s.show('resolved'); chars(s, nissa);
  },
  'R5-036': () => {
    const s = new S('R5-036', [{ battlefield: ['Terror of the Peaks', 'Plains', 'Forest'], hand: ['Silence', 'Llanowar Elves'] }, { battlefield: ['Mountain', 'Plains', 'Sol Ring'], hand: ['Lightning Bolt', 'Swords to Plowshares'] }], { turn: 6 });
    order(s); noblock(s);
    const terr = bf(s, 'Terror of the Peaks'), sol = bf(s, 'Sol Ring', 1);
    s.put('Silence', 0, {}, { pay: ['Plains'] }); give(s);
    s.will(/target/i, obj(s, terr), 1); s.will(/life/i, yes(s), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); lives(s); s.resolveTop(); s.show('Bolt resolved'); chars(s, terr); lives(s); s.resolveTop(); s.show('Silence resolved'); lower(s, 1);
    s.will(/target/i, obj(s, 'p1'), 0);
    s.put('Llanowar Elves', 0, {}, { pay: ['Forest'] }); s.resolveTop(); s.show('Elves resolved, Terror trigger'); give(s);
    s.note('try: Opp casts Swords to Plowshares on Terror'); s.will(/target/i, obj(s, terr), 1);
    tried(s, () => s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] })); s.show('after the try'); zone(s, 'hand', 1); lives(s);
    s.abilities('Sol Ring', 1);
    mana(s, sol, 'C', 1); floating(s); s.show('Sol Ring tapped');
    lower(s, 1); s.settle(); s.show('trigger resolved'); lives(s);
    s.attack([terr]); fin(s); s.show('after combat'); lives(s); chars(s, terr);
  },
  'R5-037': () => {
    const s = new S('R5-037', [{ battlefield: ['Toph, Hardheaded Teacher', 'Mountain', 'Forest', 'Forest'], hand: ['Untimely Malfunction'] }, { battlefield: ['Lab Bear', 'Plains'], hand: ['Swords to Plowshares'] }], { turn: 5 });
    order(s);
    startAt(s, 5, 0, 'end'); goTurn(s, 6, 'main1'); s.show("Opp's main phase");
    s.note('(a "You don\'t have priority" refusal just above is the script\'s own walking to the turn, not part of the play)'); const toph = bf(s, 'Toph, Hardheaded Teacher'), [fb, fa] = perms(s, 'Forest'); s.note(`Forest B is ${fb}, Forest A is ${fa}`);
    const fora = () => { s.note('Forest A:'); chars(s, fa); };
    s.will(/target/i, obj(s, toph), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.pass(); who(s);
    s.abilities('Untimely Malfunction');
    s.will(/target.*Toph|Toph/i, obj(s, fa), 0);
    s.will(/target/i, (q: any) => { const sw = q.among.find((i: string) => s.label(i) === 'Swords to Plowshares'); return obj(s, sw)(q); }, 0);
    s.put('Untimely Malfunction', 0, {}, { pay: ['Mountain', 'Forest'], modes: [1] }); s.show('Malfunction cast, Toph trigger'); fora(); s.note(`B tapped ${s.t.cards[fb].tapped}, A tapped ${s.t.cards[fa].tapped}`);
    s.resolveTop(); s.show('Toph trigger resolved'); fora();
    s.will(/target/i, obj(s, fa), 0);
    s.resolveTop(); s.show('Malfunction resolved'); 
    s.resolveTop(); s.show('Swords resolved'); lives(s); zone(s, 'exile'); s.settle(); s.show('after any trigger'); fora(); lives(s); zone(s, 'exile');
  },
  'R5-038': () => {
    const s = new S('R5-038', [{ battlefield: ['Ophiomancer'], graveyard: ['Lab Elf'] }, { battlefield: ['Lab Bear', 'Mountain'], hand: ['Lightning Bolt', 'Bojuka Bog'], graveyard: ['Lab Relic'] }]);
    order(s); deals(s);
    const oph = bf(s, 'Ophiomancer'), bear = bf(s, 'Lab Bear', 1);
    startAt(s, 3, 0, 'end'); enter(s, 'upkeep'); s.show("Opp's upkeep");
    s.will(/target/i, obj(s, oph), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.resolveTop(); s.show('Bolt resolved'); zone(s, 'graveyard'); s.resolveTop(); s.show('Ophiomancer trigger resolved'); for (const i of toks(s, 'Snake')) chars(s, i);
    s.will(/block with which/i, (q: any) => obj(s, toks(s, 'Snake')[0])(q), 0); s.attack([bear], 0); s.show('Bear attacks'); if (s.t.step === 'declare_attackers') s.block([['Snake', 'Lab Bear']]); if (s.t.step !== 'main2') walk(s, 'main2'); s.show('after damage'); zone(s, 'graveyard'); zone(s, 'graveyard', 1);
    s.will(/which player|target/i, obj(s, 'p0'), 1);
    s.land('Bojuka Bog', 1); s.show('Bog played'); chars(s, bf(s, 'Bojuka Bog', 1)); s.settle(); s.show('Bog resolved'); zone(s, 'graveyard'); zone(s, 'exile'); zone(s, 'graveyard', 1);
    s.act({ kind: 'advance', seat: 1, until: 'upkeep' }, 'Opp ends the turn'); who(s);
    if (s.t.step !== 'upkeep') s.note('the advance stopped past or before the upkeep; see the log lines above');
    s.show('your turn'); s.note(`Snakes: ${toks(s, 'Snake').length}; stack ${s.snap?.stack.items.length ?? 0}`);
  },
  'R5-039': () => {
    const s = new S('R5-039', [{ battlefield: ['Wolverine Riders', 'Branching Evolution', 'Tyvar the Bellicose', 'Llanowar Elves'], hand: ['Elvish Mystic'] }, { battlefield: ['Lab Dragon'] }], { turn: 7 });
    order(s); deals(s);
    const riders = bf(s, 'Wolverine Riders'), tyv = bf(s, 'Tyvar the Bellicose'), elf = bf(s, 'Llanowar Elves'), dr = bf(s, 'Lab Dragon', 1);
    startAt(s, 6, 1, 'end'); enter(s, 'upkeep'); s.show('your upkeep'); s.resolveTop(); s.show('Riders trigger resolved'); s.resolveTop(); s.show('token trigger resolved'); lives(s);
    goMain(s); hands(s);
    s.put('Elvish Mystic', 0, {}, { pay: ['Llanowar Elves'] }); s.show('Mystic cast'); s.resolveTop(); s.show('top resolved'); chars(s, elf); s.resolveTop(); s.show('next resolved'); chars(s, elf); s.settle(); s.show('all resolved'); lives(s); chars(s, elf);
    s.will(/block with which/i, obj(s, dr), 1); s.will(/blocks which attacker/i, ['Wolverine Riders'], 1);
    s.attack([tyv, riders]); s.show('attack trigger'); s.settle(); s.show('attack trigger resolved'); for (const i of s.t.players[0].zones.battlefield) chars(s, i);
    if (s.t.step === 'declare_attackers') s.block([['Lab Dragon', riders]]); if (s.t.step !== 'main2') walk(s, 'main2'); s.show('after damage'); lives(s); zone(s, 'graveyard'); zone(s, 'graveyard', 1);
  },
  'R5-040': () => {
    const s = new S('R5-040', [{ battlefield: ['Electro, Assaulting Battery', ...n(3, 'Mountain'), 'Forest'], hand: ['Lightning Bolt'] }, {}, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }, {}], { turn: 5 });
    order(s); s.will(/attack with which|attack/i, () => [], 0, true);
    const el = bf(s, 'Electro, Assaulting Battery');
    s.abilities('Electro, Assaulting Battery');
    s.will(/target/i, obj(s, 'p1'), 0);
    s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.show('Bolt cast, Electro trigger'); floating(s); s.resolveTop(); s.show('Electro trigger resolved'); floating(s); lives(s); s.resolveTop(); s.show('Bolt resolved'); floating(s); lives(s);
    for (const i of perms(s, 'Mountain').filter((x) => !s.t.cards[x].tapped)) mana(s, i, 'R'); mana(s, perms(s, 'Forest')[0], 'G'); floating(s);
    walk(s, 'beginning_of_combat'); floating(s); walk(s, 'main2'); floating(s); walk(s, 'end'); who(s); floating(s);
    hold(s, 2); s.pass(); who(s); if (s.snap?.stack.priority === 1) { s.pass(); who(s); }
    s.will(/target/i, obj(s, el), 2);
    s.put('Swords to Plowshares', 2, {}, { pay: ['Plains'] }); s.show('Swords cast'); s.resolveTop(); s.show('Swords resolved, leaves trigger'); lives(s); floating(s); zone(s, 'exile'); who(s);
    s.will(/\bX\b|pay/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" max ${q.max} costs ${q.costs}`); return q.kind === 'number' ? 3 : true; }, 0, true);
    s.will(/which player|target/i, obj(s, 'p3'), 0);
    lower(s, 2); s.resolveTop(); s.show('leaves trigger resolved'); floating(s); who(s); lives(s); s.resolveTop(); s.show('second trigger resolved'); lives(s); floating(s);
  },
  'R5-041': () => {
    const s = new S('R5-041', [{ battlefield: ['Mountain', 'Forest', 'Forest'], hand: ['Frantic Scapegoat', 'Llanowar Elves', 'Elvish Mystic'] }, { battlefield: ['Lab Bear'] }]);
    order(s); deals(s);
    const goat = s.findAny('Frantic Scapegoat', 0), bear = bf(s, 'Lab Bear', 1);
    const sus = () => s.note(`suspected: ${s.t.players.flatMap((p) => p.zones.battlefield).filter((i) => JSON.stringify([s.t.cards[i].chosen, s.chars(i), s.snap?.overlay.suspected]).includes('suspect') || (s.snap?.overlay as any)?.suspected?.[i] || (s.t.cards[i] as any).suspected).map((i) => s.name(i)).join(', ') || '(see board)'}; goat card ${JSON.stringify(s.t.cards[goat])}`);
    s.put(goat, 0, {}, { pay: ['Mountain'] }); s.resolveTop(); s.show('Goat resolved, trigger'); s.settle(); s.show('suspect resolved'); chars(s, goat); sus();
    s.note('try: Lab Bear blocks the Goat (the block question is answered with Lab Bear; once refused, no blocks)'); s.will(/block with which/i, obj(s, bear), 1); s.will(/block with which/i, obj(s), 1);
    s.attack([goat]); s.show('after the attack and the try'); who(s);
    fin(s); s.show('after damage'); lives(s);
    const elves = s.findAny('Llanowar Elves', 0);
    s.will(/suspect/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" ${JSON.stringify(q.options ?? (q.among ?? []).map((i: string) => s.label(i)))}`); return q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : [elves]; }, 0);
    s.put(elves, 0, {}, { pay: ['Forest'] }); s.resolveTop(); s.show('Elves resolved, Goat trigger'); s.settle(); s.show('trigger resolved'); chars(s, goat); chars(s, elves); sus();
    s.put('Elvish Mystic', 0, {}, { pay: ['Forest'] }); s.resolveTop(); s.show('Mystic resolved'); s.note(`stack size ${s.snap?.stack.items.length ?? 0}`); s.settle();
    s.act({ kind: 'advance', seat: 0, until: 'next_turn' }, 'ends the turn'); who(s);
    declare(s, [bear], 0); s.show('Lab Bear attacks'); who(s);
    s.note('try: Llanowar Elves blocks Lab Bear (the answer is sent to the engine as it is, whatever it offers)'); s.reply({ raw: [elves] }); s.show('after the try'); who(s);
    if (s.snap?.pending && /block with which/i.test(s.question.text)) { s.note('now the Goat blocks. RUNNER: the Goat is still tapped from its own attack (it has not had an untap step since), so it is sent as written and then, if refused, no block'); chars(s, goat); s.reply({ raw: [goat] }); s.show('after the Goat try'); if (s.snap?.pending && /block with which/i.test(s.question.text)) s.reply({ raw: [] }); } else if (s.t.step === 'declare_attackers') s.block([['Frantic Scapegoat', 'Lab Bear']]); s.replies(); if (s.t.step !== 'main2') walk(s, 'main2'); s.show('after damage'); lives(s); chars(s, bear); zone(s, 'graveyard');
  },
  'R5-042': () => {
    const s = new S('R5-042', [{ battlefield: ['Astonishing Spider-Man', 'Mountain', 'Island', 'Island'], hand: ['Kiora, the Rising Tide', 'Anger', 'Lightning Bolt', 'Island'], graveyard: ['Lab Bear', 'Lab Elf', 'Lab Relic', 'Lab Shrine', 'Sol Ring'], library: ['Forest', 'Lab Dragon', ...n(5, 'Swamp')] }, {}, {}, {}], { turn: 5 });
    order(s, /Kiora|Scion|Octopus|threshold/i, /Spider|discard your hand/i);
    for (const k of [1, 2, 3]) noblock(s, k); deals(s);
    const spi = bf(s, 'Astonishing Spider-Man'), kio = s.findAny('Kiora, the Rising Tide', 0), anger = s.findAny('Anger', 0);
    s.will(/discard/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" offers ${(q.among ?? []).map((i: string) => s.name(i)).join(', ')}`); return [anger, q.among.find((i: string) => s.name(i) === 'Lab Dragon')]; }, 0);
    s.put(kio, 0, {}, { pay: ['Mountain', 'Island', 'Island'] }); s.resolveTop(); s.show('Kiora resolved, trigger'); s.settle(); s.show('draw and discard'); zone(s, 'graveyard'); hands(s);
    s.attack([[kio, 2], [spi, 1]]); s.show('attack, triggers'); chars(s, kio);
    s.will(/discard|Spider/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" ${JSON.stringify(q.options ?? (q.among ?? []).map((i: string) => s.name(i)))}`); return q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : q.among; }, 0);
    s.resolveTop(); s.show('Spider-Man trigger resolved'); hands(s); zone(s, 'graveyard');
    s.will(/Scion|create|Kiora|token/i, yes(s), 0);
    s.resolveTop(); s.show('Kiora trigger resolved'); for (const i of toks(s, 'Scion of the Deep')) chars(s, i); s.note(`attackers: ${JSON.stringify(s.snap?.overlay.combat?.attackers, (_, v) => (typeof v === 'string' && s.t.cards[v] ? s.name(v) : v))}`);
    fin(s); s.show('after damage'); lives(s);
  },
  'R5-043': () => {
    const s = new S('R5-043', [{ battlefield: ['Shadow the Hedgehog', 'Mountain', 'Mountain'], hand: ['Ragavan, Nimble Pilferer'], library: ['Lab Bear'] }, { battlefield: ['Lab Dragon', 'Mountain'], hand: ['Lightning Bolt'], library: ['Swords to Plowshares'] }], { turn: 4 });
    const dr = bf(s, 'Lab Dragon', 1); s.setup({ type: 'tap', seat: 1, iids: [dr], tapped: true });
    order(s); noblock(s); deals(s);
    const rag = s.findAny('Ragavan, Nimble Pilferer', 0), sw = s.findAny('Swords to Plowshares', 1, 'library');
    s.put(rag, 0, { alt: 'dash' }, { pay: ['Mountain', 'Mountain'] }); s.pass(); s.settle(); s.show('Ragavan resolved'); chars(s, rag);
    s.attack([rag]); s.block([]); walk(s, 'combat_damage'); s.show('damage'); s.settle(); s.show('trigger resolved'); lives(s); zone(s, 'exile', 1); s.note(`Treasures: ${toks(s, 'Treasure').length}`);
    walk(s, 'main2'); who(s);
    s.will(/target/i, obj(s, dr), 0);
    s.put(sw, 0, {}, { pay: ['Treasure:W'] }); s.show('Swords cast'); s.note(`Treasures: ${toks(s, 'Treasure').length}`);
    give(s); s.note('try: Opp casts Lightning Bolt on Ragavan'); s.will(/target/i, obj(s, rag), 1);
    tried(s, () => s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] })); s.show('after the try'); zone(s, 'hand', 1);
    s.rules = s.rules.filter((r) => r.seat !== 1);
    s.resolveTop(); s.show('Swords resolved'); lives(s); zone(s, 'exile', 1); zone(s, 'graveyard', 1); zone(s, 'graveyard'); who(s);
    give(s); s.will(/target/i, obj(s, rag), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.resolveTop(); s.show('Bolt resolved'); s.settle(); s.show('after triggers'); hands(s); zone(s, 'graveyard'); lower(s, 1);
    walk(s, 'end'); s.settle(); s.show('end step'); who(s); zone(s, 'graveyard'); hands(s);
  },
  'R5-044': () => {
    const s = new S('R5-044', [{ battlefield: ['Heliod, Sun-Crowned', 'Ultima, Origin of Oblivion', 'Plains', 'Plains'] }, {}, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }, {}], { turn: 6 });
    order(s); for (const k of [1, 2, 3]) noblock(s, k);
    const hel = bf(s, 'Heliod, Sun-Crowned'), ult = bf(s, 'Ultima, Origin of Oblivion'), [pa, pb] = perms(s, 'Plains'); s.note(`Plains A ${pa}, Plains B ${pb}`);
    const A = () => { s.note('Plains A:'); chars(s, pa); };
    s.to('beginning_of_combat'); who(s);
    s.will(/target/i, obj(s, pa), 0);
    s.attack([ult]); s.show('attack trigger'); s.resolveTop(); s.show('trigger resolved'); A(); who(s);
    mana(s, pa, 'C'); s.note(`stack size after tapping A: ${s.snap?.stack.items.length ?? 0}`); floating(s); mana(s, pb, 'W'); floating(s);
    s.abilities('Heliod, Sun-Crowned');
    s.will(/target/i, obj(s, ult), 0);
    s.use(hel, idx(s, hel, (a) => a.kind === 'activated'), 0, { pay: [] }); s.show('Heliod ability'); floating(s); s.resolveTop(); s.show('resolved'); chars(s, ult); floating(s); who(s);
    hold(s, 2); s.pass(); if (s.snap?.stack.priority !== 2) s.pass(); who(s);
    s.will(/target/i, obj(s, ult), 2);
    s.put('Swords to Plowshares', 2, {}, { pay: ['Plains'] }); s.show('Swords cast'); s.will(/target/i, obj(s, hel), 0); s.resolveTop(); s.show('Swords resolved, Heliod trigger'); lives(s); zone(s, 'exile'); floating(s);
    lower(s, 2); s.resolveTop(); s.show('Heliod trigger resolved'); chars(s, hel); s.note(`stack size ${s.snap?.stack.items.length ?? 0}`);
    toTurn(s, 10); s.show('your next turn'); s.note(`A tapped ${s.t.cards[pa].tapped}`); A(); floating(s); lives(s);
    mana(s, pa, 'C'); floating(s); A();
  },
  'R5-045': () => {
    const s = new S('R5-045', [{ battlefield: ['Marwyn, the Nurturer', 'The Earth Crystal', ...n(6, 'Forest')], hand: ['Bala Ged Recovery // Bala Ged Sanctuary'], graveyard: ['Llanowar Elves'] }, {}], { turn: 7 });
    order(s);
    const mar = bf(s, 'Marwyn, the Nurturer'), cry = bf(s, 'The Earth Crystal'), el = s.findAny('Llanowar Elves', 0, 'graveyard'), rec = s.findAny('Bala Ged Recovery', 0, 'hand');
    s.note(`cost of Recovery: ${JSON.stringify(s.cost(rec, 0, {}))}`);
    s.will(/target/i, obj(s, el), 0);
    s.put(rec, 0, {}, { pay: n(2, 'Forest') }); s.show('Recovery cast'); s.resolveTop(); s.show('Recovery resolved'); hands(s);
    s.note(`cost of Llanowar Elves: ${JSON.stringify(s.cost(el, 0, {}))}`);
    s.put(el, 0, {}, { pay: ['Forest'] }); s.resolveTop(); s.show('Elves resolved, Marwyn trigger'); s.settle(); s.show('trigger resolved'); chars(s, mar);
    mana(s, mar, 'G'); floating(s); s.show('Marwyn tapped');
    s.abilities('The Earth Crystal');
    s.will(/target/i, obj(s, mar, el), 0);
    s.will(/divide|distribut|counter/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" parts ${q.parts?.map((p: any) => p.label).join(' | ')} total ${q.total} preset ${q.preset?.join('/')}`); return q.parts ? q.parts.map(() => 1) : 1; }, 0, true);
    s.use(cry, idx(s, cry, (a) => a.kind === 'activated'), 0, { pay: n(3, 'Forest') }); s.show('Crystal activated'); floating(s); s.resolveTop(); s.show('resolved'); chars(s, mar); chars(s, el);
  },
  'R5-046': () => {
    const s = new S('R5-046', [{ battlefield: ['Tuvasa the Sunlit', 'Plains', 'Forest', ...n(3, 'Island')], hand: ['Spirited Companion', 'Entity Tracker'], library: ['Lab Bear', 'Lab Elf', 'Lab Dragon'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 5 });
    order(s);
    const tu = bf(s, 'Tuvasa the Sunlit'), sc = s.findAny('Spirited Companion', 0), et = s.findAny('Entity Tracker', 0);
    s.put(sc, 0, {}, { pay: ['Plains', 'Forest'] }); s.show('Companion cast, Tuvasa trigger'); chars(s, tu);
    s.put(et, 0, {}, { pay: n(3, 'Island') }); s.show('Tracker cast'); s.resolveTop(); s.show('Tracker resolved'); hands(s); chars(s, tu);
    s.resolveTop(); s.show('Tuvasa trigger resolved'); hands(s); chars(s, tu); s.resolveTop(); s.show('Companion resolved, triggers'); chars(s, tu); hands(s); s.settle(); s.show('triggers resolved'); hands(s); chars(s, tu);
    give(s); s.will(/target/i, obj(s, sc), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); s.resolveTop(); s.show('Swords resolved'); lives(s); chars(s, tu); zone(s, 'exile');
  },
  'R5-047': () => {
    const s = new S('R5-047', [{ battlefield: ["Mirari's Wake", 'Lab Dragon', 'Forest', 'Forest'], hand: ['The Great Henge', 'Llanowar Elves', 'Elvish Mystic'], library: ['Lab Bear', 'Lab Relic'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 6 });
    order(s);
    const dr = bf(s, 'Lab Dragon'), henge = s.findAny('The Great Henge', 0), el = s.findAny('Llanowar Elves', 0), my = s.findAny('Elvish Mystic', 0);
    chars(s, dr);
    for (const i of perms(s, 'Forest')) { mana(s, i, 'G'); s.note(`stack size ${s.snap?.stack.items.length ?? 0}`); floating(s); }
    s.note(`cost of the Henge: ${JSON.stringify(s.cost(henge, 0, {}))}`);
    s.put(henge, 0, {}, { pay: [] }); floating(s); s.resolveTop(); s.show('Henge resolved'); floating(s);
    s.put(el, 0, {}, { pay: [] }); s.resolveTop(); s.show('Elves resolved, Henge trigger'); floating(s); chars(s, el); give(s);
    s.will(/target/i, obj(s, el), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); s.resolveTop(); s.show('Swords resolved'); lives(s); s.resolveTop(); s.show('Henge trigger resolved'); hands(s); lower(s, 1);
    s.abilities('The Great Henge');
    mana(s, henge, 'G'); floating(s); lives(s); s.put(my, 0, {}, { pay: [] }); floating(s); s.resolveTop(); s.show('Mystic resolved, trigger'); s.settle(); s.show('trigger resolved'); chars(s, my); hands(s); floating(s); lives(s);
  },
  'R5-048': () => {
    const s = new S('R5-048', [{ battlefield: ['Forest', ...n(4, 'Island')], hand: ['Coiling Oracle'], library: ['Aether Channeler', 'Lab Bear'] }, { battlefield: ['Lab Relic', 'Mountain'], hand: ['Lightning Bolt'] }], { turn: 5 });
    order(s);
    const or = s.findAny('Coiling Oracle', 0);
    s.put(or, 0, {}, { pay: ['Forest', 'Island'] }); s.resolveTop(); s.show('Oracle resolved, trigger'); s.settle(); s.show('trigger resolved'); hands(s);
    const ch = s.findAny('Aether Channeler', 0);
    s.will(/mode|choose|Channeler/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify(q.options)} unavailable ${JSON.stringify(q.unavailable)}`); return q.kind === 'choose_modes' ? ['1'] : 1; }, 0);
    s.will(/target|return/i, obj(s, or), 0);
    s.put(ch, 0, {}, { pay: n(3, 'Island') }); s.resolveTop(); s.show('Channeler resolved, trigger'); who(s);
    give(s); s.will(/target/i, obj(s, or), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.resolveTop(); s.show('Bolt resolved'); zone(s, 'graveyard'); lower(s, 1); s.settle(); s.show('trigger dealt with'); zone(s, 'graveyard'); hands(s); s.note(`top of library ${s.name(s.t.players[0].zones.library[0])}; stack size ${s.snap?.stack.items.length ?? 0}`);
  },
  'R5-049': () => {
    const s = new S('R5-049', [{ battlefield: [...n(3, 'Island'), 'Plains'], hand: ['Misleading Signpost', 'Brainstorm', 'Swords to Plowshares'], library: ['Island', 'Forest', 'Mountain', 'Lab Bear'] }, { battlefield: ['Lab Bear', ...n(3, 'Island')], hand: ["Tishana's Tidebinder"] }], { turn: 5 });
    order(s); deals(s); s.will(/block/i, () => [], 0, true);
    const bear = bf(s, 'Lab Bear', 1), sign = s.findAny('Misleading Signpost', 0), tide = s.findAny("Tishana's Tidebinder", 1);
    startAt(s, 5, 0, 'end'); goTurn(s, 6, 'beginning_of_combat');
    s.note('(a "You don\'t have priority" refusal just above is the script\'s own walking to the turn, not part of the play)'); s.attack([bear], 0); s.show('Bear attacks'); who(s); give(s, 0); who(s);
    s.will(/for Misleading Signpost/i, obj(s, bear), 0);
    s.put(sign, 0, {}, { pay: n(3, 'Island') }); s.show('Signpost cast'); s.resolveTop(); s.show('Signpost resolved, trigger'); who(s);
    give(s, 1);
    s.will(/target/i, (q: any) => obj(s, q.among.find((i: string) => s.label(i) === 'Misleading Signpost'))(q), 1);
    s.put(tide, 1, {}, { pay: n(3, 'Island') }); s.show('Tidebinder cast'); s.resolveTop(); s.show('Tidebinder resolved, trigger'); who(s); lower(s, 1);
    give(s, 0);
    s.abilities('Misleading Signpost');
    mana(s, sign, 'U'); floating(s);
    s.put('Brainstorm', 0, {}, { pay: [] }); s.show('Brainstorm cast'); floating(s);
    s.will(/put|back|top/i, (q: any) => { const m = (q.among ?? q.cards ?? []); s.note(`question ${q.kind} "${q.text}" offers ${m.map((i: string) => s.name(i)).join(', ')} ${q.min ?? ''}-${q.max ?? ''}`); const mt = m.find((i: string) => s.name(i) === 'Mountain'), fo = m.find((i: string) => s.name(i) === 'Forest'); return q.kind === 'order_items' ? [mt, fo] : [mt, fo]; }, 0);
    s.resolveTop(); s.show('Brainstorm resolved'); hands(s); s.note(`library top: ${s.t.players[0].zones.library.slice(0, 3).map((i) => s.name(i)).join(', ')}`);
    s.resolveTop(); s.show('Tidebinder trigger resolved'); chars(s, sign);
    fin(s); s.show("Opp's second main"); lives(s); who(s);
    give(s, 0); s.will(/for Swords to Plowshares/i, obj(s, tide), 0);
    s.put('Swords to Plowshares', 0, {}, { pay: ['Plains'] }); s.show('Swords cast'); s.resolveTop(); s.show('Swords resolved'); lives(s); zone(s, 'exile', 1); chars(s, sign); s.abilities('Misleading Signpost'); lower(s, 0);
    goTurn(s, 7, 'main1'); who(s); s.replies(); hands(s); s.show('your turn');
    mana(s, sign, 'U'); floating(s); hands(s);
  },
  'R5-050': () => {
    const s = new S('R5-050', [{ battlefield: ['Valakut, the Molten Pinnacle', ...n(5, 'Mountain')], hand: ['Mountain', 'Sokenzan, Crucible of Defiance'] }, {}], { turn: 7 });
    order(s); noblock(s);
    const val = bf(s, 'Valakut, the Molten Pinnacle'), so = s.findAny('Sokenzan, Crucible of Defiance', 0);
    s.will(/target/i, obj(s, 'p1'), 0);
    s.land('Mountain'); s.show('Mountain played, Valakut trigger'); who(s);
    s.abilities('Sokenzan, Crucible of Defiance');
    s.use(so, idx(s, so, (a) => a.kind === 'activated' && !a.isManaAbility), 0, { zone: 'hand', pay: ['Valakut, the Molten Pinnacle', 'Mountain', 'Mountain', 'Mountain'] }); s.show('channel on the stack'); zone(s, 'graveyard'); s.resolveTop(); s.show('channel resolved'); for (const i of toks(s, 'Spirit')) chars(s, i);
    s.will(/damage|Valakut/i, yes(s), 0);
    s.resolveTop(); s.show('Valakut trigger resolved'); lives(s);
    s.attack(toks(s, 'Spirit')); fin(s); s.show('after combat'); lives(s);
  },
  'R5-051': () => {
    const s = new S('R5-051', [{ battlefield: ['Lagomos, Hand of Hatred', 'Morbid Opportunist', 'Lab Bear', 'Lab Bear'], library: ['Forest', 'Forest', 'Lightning Bolt'] }, { battlefield: n(3, 'Lab Bear') }], { turn: 6 });
    order(s); deals(s);
    const lag = bf(s, 'Lagomos, Hand of Hatred'), [a, b] = perms(s, 'Lab Bear'), [x, y, z] = perms(s, 'Lab Bear', 1);
    s.abilities('Lagomos, Hand of Hatred');
    const li = idx(s, lag, (q) => q.kind === 'activated');
    s.note('try: activate Lagomos in the first main phase'); s.use(lag, li, 0, { pay: [] }); s.show('after the try'); s.note(`Lagomos tapped ${s.t.cards[lag].tapped}`);
    enter(s, 'beginning_of_combat'); s.show('Lagomos trigger'); s.settle(); s.show('resolved'); const elem = () => toks(s, 'Elemental')[0]; const e = elem(); chars(s, e);
    s.will(/block with which/i, obj(s, x, y, z), 1); s.will(/blocks which attacker/i, word(s, /Elemental/), 1); s.will(/blocks which attacker/i, word(s, /Bear/), 1); s.will(/blocks which attacker/i, (q: any) => { s.note(`question ${q.text} offers ${JSON.stringify(q.options)}`); return q.options.length - 1; }, 1);
    s.attack([e, a, b]); s.show('attack'); if (s.t.step === 'declare_attackers') s.block([[x, e], [y, a], [z, b]]); if (s.t.step === 'declare_attackers' || s.t.step === 'declare_blockers') walk(s, 'combat_damage'); s.show('damage'); lives(s); zone(s, 'graveyard'); zone(s, 'graveyard', 1); s.note(`stack size ${s.snap?.stack.items.length ?? 0}`);
    hands(s); s.settle(); s.show('triggers resolved'); hands(s);
    walk(s, 'main2'); who(s);
    s.will(/search/i, (q: any) => { s.note(`search: "${q.text}" offers ${q.among.map((i: string) => s.name(i)).join(', ')}`); return [q.among.find((i: string) => s.name(i) === 'Lightning Bolt')]; }, 0);
    s.use(lag, li, 0, { pay: [] }); s.show('activated'); s.resolveTop(); s.show('resolved'); hands(s);
    walk(s, 'end'); s.settle(); s.show('end step'); who(s); hands(s);
  },
  'R5-052': () => {
    const s = new S('R5-052', [{ battlefield: ['Aurelia, the Law Above', ...n(4, 'Mountain')], hand: ['Vengeful Ancestor'], library: ['Lab Relic'] }, { battlefield: ['Lab Bear', 'Lab Elf', 'Lab Dragon'] }], { turn: 6 });
    order(s); deals(s); s.will(/attack with which/i, () => [], 0, true);
    const au = bf(s, 'Aurelia, the Law Above'), va = s.findAny('Vengeful Ancestor', 0), be = bf(s, 'Lab Bear', 1), el = bf(s, 'Lab Elf', 1), dr = bf(s, 'Lab Dragon', 1);
    s.will(/target|goad/i, obj(s, be), 0);
    s.put(va, 0, {}, { pay: n(4, 'Mountain') }); s.resolveTop(); s.show('Ancestor resolved, trigger'); s.settle(); s.show('goaded'); chars(s, be);
    s.act({ kind: 'advance', seat: 0, until: 'next_turn' }, 'ends the turn'); who(s);
    enter(s, 'beginning_of_combat');
    s.note('try: attack with Lab Elf and Lab Dragon only'); s.attack([el, dr], 0); if (s.snap?.pending) { s.note('a question is open after that try'); } s.show('after the try'); who(s);
    s.note('now all three'); s.will(/block with which/i, obj(s, va, au), 0); s.will(/Vengeful Ancestor blocks which/i, word(s, /Bear/), 0); s.will(/Aurelia.*blocks which/i, word(s, /Elf/), 0); if (s.t.step !== 'declare_attackers') s.attack([be, el, dr], 0); s.show('attack, triggers'); hands(s);
    s.settle(); s.show('triggers resolved'); hands(s); lives(s); who(s);
    if (s.t.step === 'declare_attackers') s.block([[va, be], [au, el]]); if (s.t.step !== 'main2') walk(s, 'main2'); s.show('after damage'); lives(s); zone(s, 'graveyard', 1); zone(s, 'graveyard'); hands(s);
  },
  'R5-053': () => {
    const s = new S('R5-053', [{ battlefield: ['Voja, Jaws of the Conclave', 'Parallel Lives', 'Wolverine Riders'] }, { battlefield: ['Lab Bear', 'Plains'], hand: ['Swords to Plowshares'] }], { turn: 7 });
    order(s); deals(s);
    const vo = bf(s, 'Voja, Jaws of the Conclave'), ri = bf(s, 'Wolverine Riders'), be = bf(s, 'Lab Bear', 1);
    const elves = () => { for (const i of toks(s, 'Elf Warrior')) chars(s, i); };
    startAt(s, 6, 1, 'end'); enter(s, 'upkeep'); s.show('your upkeep'); s.resolveTop(); s.show('Riders upkeep trigger resolved'); elves(); s.settle(); s.show('following triggers resolved'); lives(s);
    goMain(s); hands(s);
    enter(s, 'beginning_of_combat');
    s.rules = s.rules.filter((r) => r.say !== 'Deal combat damage'); s.will(/block with which/i, obj(s, be), 1);
    s.will(/damage|assign/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" options ${JSON.stringify(q.options ?? '')} parts ${q.parts?.map((p: any) => p.label).join(' | ')} total ${q.total} preset ${q.preset?.join('/')}`); if (q.kind === 'divide') return q.parts.map((p: any) => (/Bear/.test(p.label) ? 2 : q.total - 2)); const k = q.options.findIndex((o: string) => /assign|choose|split|yourself/i.test(o)); return Math.max(0, k); }, 0, true);
    s.attack([vo]); s.show('Voja trigger'); give(s);
    s.will(/target/i, obj(s, ri), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); s.resolveTop(); s.show('Swords resolved'); lives(s); zone(s, 'exile'); lower(s, 1);
    hands(s); s.resolveTop(); s.show('Voja trigger resolved'); chars(s, vo); elves(); hands(s);
        
    s.resolveTop(); if (s.snap?.pending) s.replies(); if (s.t.step === 'declare_attackers') s.block([['Lab Bear', vo]]); s.replies(); if (s.t.step !== 'main2') walk(s, 'main2'); s.show('after damage'); lives(s); zone(s, 'graveyard', 1); chars(s, vo);
  },
  'R5-054': () => {
    const s = new S('R5-054', [{ battlefield: ['Tyvar Kell', 'Branching Evolution', 'Llanowar Elves'], hand: ['Bojuka Bog', 'Elvish Mystic', 'Sol Ring'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'], graveyard: ['Lab Bear', 'Lab Relic'] }, { graveyard: ['Lab Dragon'] }], { turn: 5 });
    const ty = bf(s, 'Tyvar Kell'), el = bf(s, 'Llanowar Elves'), my = s.findAny('Elvish Mystic', 0), sol = s.findAny('Sol Ring', 0);
    s.setup({ type: 'counter', seat: 0, iid: ty, kind: 'loyalty', delta: 3 });
    order(s);
    mana(s, el, 'G'); floating(s); s.put(my, 0, {}, { pay: [] }); s.resolveTop(); s.show('Mystic resolved');
    s.note('try: tap Elvish Mystic for {B}'); mana(s, my, 'B'); floating(s); s.show('after the try'); s.note(`Mystic tapped ${s.t.cards[my].tapped}`);
    s.abilities('Tyvar Kell');
    s.will(/target/i, obj(s, el), 0);
    s.use(ty, idx(s, ty, (a) => a.kind === 'activated' && /untap/i.test(JSON.stringify(a))), 0, { pay: [] }); s.show('+1 activated'); s.note(`Tyvar loyalty ${s.t.cards[ty].counters.loyalty}`); s.resolveTop(); s.show('+1 resolved'); chars(s, el); s.note(`Tyvar loyalty ${s.t.cards[ty].counters.loyalty}`);
    mana(s, el, 'B'); floating(s); s.put(sol, 0, {}, { pay: [] }); floating(s); s.resolveTop(); s.show('Sol Ring resolved');
    s.will(/which player|target/i, obj(s, 'p1'), 0);
    s.land('Bojuka Bog'); s.show('Bog played'); chars(s, bf(s, 'Bojuka Bog')); give(s);
    s.will(/target/i, obj(s, el), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); chars(s, el); s.resolveTop(); s.show('Bolt resolved'); zone(s, 'graveyard'); zone(s, 'graveyard', 1); lower(s, 1);
    s.settle(); s.show('Bog trigger resolved'); zone(s, 'exile', 1); zone(s, 'graveyard', 1); zone(s, 'graveyard'); zone(s, 'graveyard', 2); zone(s, 'exile'); zone(s, 'exile', 2);
  },
  'R5-055': () => {
    const s = new S('R5-055', [{ battlefield: ['Illustrious Wanderglyph', 'The Regalia', 'Cybership', 'Lab Bear', ...n(5, 'Plains')], library: ['Lab Shrine', 'Lightning Bolt', 'Llanowar Elves', 'Forest', 'Lab Dragon'] }, { library: ['Lightning Bolt', 'Island'] }, {}, {}], { turn: 8 });
    order(s); deals(s); for (const k of [1, 2, 3]) noblock(s, k);
    const wg = bf(s, 'Illustrious Wanderglyph'), re = bf(s, 'The Regalia'), cy = bf(s, 'Cybership'), be = bf(s, 'Lab Bear');
    const bl = () => s.note(`permanents you control: ${s.t.players[0].zones.battlefield.length}; blessing: ${JSON.stringify((s.t.players[0] as any).blessing ?? (s.t.players[0] as any).cityBlessing ?? (s.snap?.overlay as any)?.blessing ?? (s.snap?.overlay as any)?.cityBlessing ?? 'no such field found')}`);
    bl();
    startAt(s, 7, 3, 'end'); enter(s, 'upkeep'); s.show('your upkeep'); s.resolveTop(); s.show('Wanderglyph trigger resolved'); bl(); const gn = () => s.t.players[0].zones.battlefield.find((i) => /Gnome/.test(s.name(i)))!; const g = gn(); chars(s, g); chars(s, wg);
    goMain(s); hands(s);
    enter(s, 'beginning_of_combat');
    s.abilities('Cybership'); s.abilities('The Regalia');
    s.will(/crew|tap/i, obj(s, g, wg), 0);
    s.use(cy, crewIdx(s, cy), 0, { pay: [] }); s.show('crew Cybership'); s.resolveTop(); s.show('resolved'); chars(s, cy);
    s.will(/crew|tap/i, obj(s, be), 0);
    s.use(re, crewIdx(s, re), 0, { pay: [] }); s.show('crew The Regalia'); s.resolveTop(); s.show('resolved'); chars(s, re); chars(s, cy);
    s.attack([[cy, 1], [re, 2]]); s.show('attack'); s.resolveTop(); s.show('Regalia trigger resolved'); s.note(`library: ${s.t.players[0].zones.library.map((i) => s.name(i)).join(', ')}`); chars(s, cy); chars(s, re);
    if (s.t.step === 'declare_attackers') { s.block([]); } if (s.t.step === 'declare_blockers') walk(s, 'combat_damage'); s.show('damage'); lives(s); s.settle(); s.show('Cybership trigger resolved'); lives(s); zone(s, 'graveyard', 1); s.note(`Opp library top: ${s.name(s.t.players[1].zones.library[0])}`);
    for (const i of [...s.t.players[0].zones.battlefield, ...s.t.players[1].zones.battlefield].filter((x) => s.t.cards[x].faceDown)) { chars(s, i); s.note(`card ${i}: listed in ${s.t.players[0].zones.battlefield.includes(i) ? 'your' : "Opp's"} battlefield list; raw ${JSON.stringify(s.t.cards[i])}`); for (const seat of [0, 1, 2, 3]) s.note(`may ${s.t.players[seat].name} look? ${canSee(s.t, i, seat)}`); }
  },
  'R5-056': () => {
    const s = new S('R5-056', [{ battlefield: ['Vorinclex, Monstrous Raider', 'Lab Bear', ...n(4, 'Forest')], hand: ['Slippery Bogbonder'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 6 });
    const vo = bf(s, 'Vorinclex, Monstrous Raider'), be = bf(s, 'Lab Bear'), bb = s.findAny('Slippery Bogbonder', 0);
    s.setup({ type: 'counter', seat: 0, iid: be, kind: '+1/+1', delta: 2 });
    order(s); noblock(s); deals(s);
    s.will(/target/i, obj(s, vo), 0);
    s.will(/move|how many|counter/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" ${JSON.stringify(q.options ?? (q.among ?? []).map((i: string) => s.label(i)) ?? '')} parts ${q.parts?.map((p: any) => p.label)} min ${q.min} max ${q.max}`); return q.kind === 'number' ? 2 : q.kind === 'choose_objects' ? [be] : q.kind === 'divide' ? q.parts.map((p: any) => (/Bear/.test(p.label) ? 2 : 0)) : q.kind === 'may' ? true : q.options.length - 1; }, 0, true);
    s.put(bb, 0, {}, { pay: n(4, 'Forest') }); s.resolveTop(); s.show('Bogbonder resolved, trigger'); chars(s, vo); chars(s, bb); s.settle(); s.show('trigger resolved'); chars(s, vo); chars(s, be);
    give(s); s.note('try: Opp casts Swords to Plowshares on Vorinclex'); s.will(/target/i, (q: any) => { obj(s)(q); return [vo]; }, 1);
    tried(s, () => s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] })); s.show('after the try'); zone(s, 'hand', 1); lower(s, 1); s.rules = s.rules.filter((r) => r.seat !== 1);
    s.attack([vo]); fin(s); s.show('after damage'); lives(s); chars(s, vo);
  },
});
