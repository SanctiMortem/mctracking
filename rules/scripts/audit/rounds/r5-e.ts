// @ts-nocheck
// a transcript script, run with tsx
import { withGrantedAbilities } from '@/rules/engine/statics';
import { Stage, play } from '../stage';
import { strictSources } from '../../../engine/manaSources';
import { canSee } from '@/game/view';
import { predefinedTokenDef } from '../../../engine/tokens';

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

/** A damage split, or whatever the damage question is: its words and parts are printed. */
const split = (s: Stage, parts: [RegExp, number][]) => s.will(/divide|assign|^Combat damage/i, (q: any) => {
  s.note(`question ${q.kind} "${q.text}" ${q.parts ? `parts ${q.parts.map((p: any) => p.label).join(' | ')} preset ${q.preset?.join('/')}` : JSON.stringify(q.options ?? '')}`);
  if (q.kind === 'divide') return q.parts.map((p: any) => parts.find(([r]) => r.test(p.label))?.[1] ?? 0);
  if (q.kind === 'choose_option') { const k = q.options.findIndex((o: string) => /myself|choose|change|divide|assign (it|them)|split/i.test(o)); return Math.max(0, k); }
  return true;
}, undefined, true);
const seen = (s: Stage, iid: string) => s.note(`what each seat is shown of it: ${s.t.players.map((p) => `${p.name}: ${canSee(s.t as never, iid, p.seat) ? 'card face' : 'face hidden'}`).join(', ')}`);
const heartwoods = (s: Stage) => toks(s, 'Heartwood');
const rabbit = { id: 'token:custom:rabbit', name: 'Rabbit', typeLine: 'Token Creature — Rabbit', oracleText: '', imageNormal: null, imageSmall: null, faces: null, power: '1', toughness: '1', colors: ['W'], manaValue: 0 } as never;
const all = (s: Stage) => { for (const p of s.t.players) for (const i of p.zones.battlefield) if (!/^(Forest|Island|Swamp|Mountain|Plains)$/.test(s.name(i))) chars(s, i); };
const prio = (s: Stage, seat: number) => { for (let i = 0; i < 6 && s.snap?.stack.priority !== seat && !s.crashed; i++) { hold(s, seat); const pr = s.snap?.stack.priority; if (pr === null || pr === undefined || pr === seat) break; s.act({ kind: 'pass', seat: pr }, 'pass'); } who(s); };

/** Declare these blocks only if the block question hasn't been asked and answered already. */
const blk = (s: Stage, pairs: [string, string][] = []) => { if (s.t.step === 'declare_attackers') s.block(pairs); };
const dmg = (s: Stage) => { if (s.t.step === 'declare_attackers' || s.t.step === 'declare_blockers') walk(s, 'combat_damage'); };
play({
  'R5-113': () => {
    const s = new S('R5-113', [{ battlefield: ['Crawling Barrens', 'Ozolith, the Shattered Spire', "Luxior, Giada's Gift", ...n(9, 'Forest')] }, {}], { turn: 10 });
    order(s); noblock(s); deals(s);
    const cb = bf(s, 'Crawling Barrens'), oz = bf(s, 'Ozolith, the Shattered Spire'), lux = bf(s, "Luxior, Giada's Gift");
    s.will(/creature|become/i, yes(s), 0);
    s.use(cb, 1, 0, { pay: n(4, 'Forest') }); s.resolveTop(); s.show('Barrens ability resolved'); chars(s, cb);
    s.abilities("Luxior, Giada's Gift");
    s.will(/target/i, obj(s, cb), 0);
    s.use(lux, 3, 0, { pay: n(3, 'Forest') }); s.resolveTop(); s.show('equip resolved'); chars(s, cb);
    s.will(/target/i, obj(s, cb), 0);
    s.use(oz, 1, 0, { pay: n(2, 'Forest') }); s.show('Ozolith ability on the stack'); s.resolveTop(); s.show('Ozolith ability resolved'); chars(s, cb);
    s.attack([cb]); fin(s); s.show('after damage'); lives(s); chars(s, cb);
    walk(s, 'end'); enter(s, 'upkeep'); s.show("Opp's upkeep"); chars(s, cb); chars(s, lux);
  },
  'R5-114': () => {
    const s = new S('R5-114', [{ battlefield: ['Ohran Frostfang', 'Lab Bear', 'Lab Elf'], library: n(5, 'Forest') }, { battlefield: ['Lab Dragon', 'Lab Elf'] }], { turn: 7 });
    order(s);
    const fr = bf(s, 'Ohran Frostfang'), be = bf(s, 'Lab Bear'), el = bf(s, 'Lab Elf'), dr = bf(s, 'Lab Dragon', 1), el2 = bf(s, 'Lab Elf', 1);
    s.note('before attackers:'); chars(s, fr); chars(s, be); chars(s, el);
    const kws = (when: string) => s.note(`${when}: ${[fr, be, el].map((i) => `${s.name(i)} [${s.zoneOf(i)}] ${s.zoneOf(i) === 'battlefield' ? `${s.chars(i).power}/${s.chars(i).toughness} ${JSON.stringify(s.chars(i).keywords)}` : ''}${s.t.cards[i].tapped ? ' tapped' : ''}`).join(' | ')}`);
    kws('before attackers are declared');
    s.will(/block with which/i, (q: any) => { kws('attackers declared, at the block question'); return obj(s, dr, el2)(q); }, 1); s.will(/blocks which attacker/i, ['Ohran Frostfang'], 1, true);
    split(s, [[/Dragon/, 1], [/Elf/, 1]]);
    hands(s);
    s.attack([fr, be, el]); s.note('attacking:'); chars(s, fr); chars(s, be); chars(s, el);
    blk(s, [['Lab Dragon', 'Ohran Frostfang'], [el2, fr]]); s.show('blocked');
    dmg(s); s.show('combat damage, triggers'); lives(s); zone(s, 'graveyard'); zone(s, 'graveyard', 1); who(s);
    s.settle(); s.show('triggers resolved'); hands(s); lives(s);
  },
  'R5-115': () => {
    const s = new S('R5-115', [{ battlefield: ['Alibou, Ancient Witness', 'Lab Elf', 'Sol Ring', ...n(3, 'Mountain')], hand: ['Knight Paladin'] }, { battlefield: ['Lab Bear'] }], { turn: 6 });
    order(s);
    const al = bf(s, 'Alibou, Ancient Witness'), el = bf(s, 'Lab Elf'), sol = bf(s, 'Sol Ring'), be = bf(s, 'Lab Bear', 1), kp = s.findAny('Knight Paladin', 0);
    s.put(kp, 0, {}, { pay: ['Sol Ring', ...n(3, 'Mountain')] }); s.resolveTop(); s.show('Paladin resolved, trigger'); s.settle(); s.show('enter trigger resolved'); lives(s); chars(s, kp);
    s.will(/crew|tap/i, obj(s, el), 0);
    s.use(kp, crewIdx(s, kp), 0, { pay: [] }); s.show('crew on the stack'); s.resolveTop(); s.show('crew resolved'); chars(s, kp);
    s.will(/target/i, obj(s, 'p1'), 0);
    s.will(/scry/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" shows ${(q.cards ?? []).map((i: string) => s.name(i)).join(', ')}`); return { top: q.cards, away: [] }; }, 0);
    s.will(/block with which/i, obj(s, be), 1); s.will(/blocks which attacker/i, ['Knight Paladin'], 1);
    split(s, [[/Bear/, 2], [/Opp/, 4]]);
    s.attack([kp, al]); s.show('attack, trigger(s) on the stack'); s.note(`tapped Sol Ring: ${s.t.cards[sol].tapped}`); s.resolveTop(); s.show('Alibou trigger resolved'); lives(s); s.note(`stack size ${s.snap?.stack.items.length ?? 0}`);
    blk(s, [['Lab Bear', kp]]); if (s.t.step !== 'main2') walk(s, 'main2'); s.show('after damage'); lives(s); zone(s, 'graveyard', 1);
    s.act({ kind: 'advance', seat: 0, until: 'next_turn' }, 'finishes the turn'); s.replies(); who(s); s.show('next turn'); chars(s, kp);
  },
  'R5-116': () => {
    const s = new S('R5-116', [{ battlefield: n(7, 'Swamp'), hand: ["Agadeem's Awakening"], graveyard: ['Roaming Throne', 'Solemn Simulacrum', 'Elvish Visionary', 'Llanowar Elves'], library: n(10, 'Forest') }, { battlefield: n(3, 'Mountain'), hand: ['Lightning Bolt'] }], { turn: 7 });
    order(s);
    const g = (nm: string) => s.findAny(nm, 0, 'graveyard');
    const th = g('Roaming Throne'), so = g('Solemn Simulacrum'), vi = g('Elvish Visionary'), ll = g('Llanowar Elves'), aw = s.findAny("Agadeem's Awakening", 0);
    s.note(`cost with X=4: ${JSON.stringify(s.cost(aw, 0, { x: 4 }))}`);
    s.put(aw, 0, { x: 4 }, { pay: n(7, 'Swamp'), hold: true }); s.show('announced');
    s.note('try: choose Roaming Throne and Solemn Simulacrum together');
    if (s.snap?.pending) { s.reply({ raw: [th, so] }); s.show('after the try'); }
    if (s.snap?.pending && /target|card/i.test(s.question.text)) s.reply({ raw: [th, vi, ll] });
    else if (!s.snap?.stack.items.length) s.put(aw, 0, { x: 4 }, { pay: n(7, 'Swamp') });
    s.replies(); s.show('Awakening on the stack'); hands(s);
    s.will(/creature type/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" (stack items: ${s.snap?.stack.items.map((i) => i.source.name).join(', ')})`); if (q.kind === 'choose_option') { const k = q.options.findIndex((o: string) => o === 'Elf'); return k; } return 'Elf'; }, 0);
    s.resolveTop(); s.show('Awakening resolved, triggers on the stack'); chars(s, th); hands(s);
    s.settle(); s.show('enter triggers resolved'); hands(s); chars(s, th);
    give(s, 1);
    s.will(/target/i, obj(s, th), 1); s.will(/pay/i, yes(s, true), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast, ward'); s.resolveTop(); s.show('ward resolved'); s.settle(); s.show('Bolt resolved'); chars(s, th);
  },
  'R5-117': () => {
    const s = new S('R5-117', [{ battlefield: ['Lab Dragon', ...n(6, 'Forest')], hand: ['Concordant Crossroads', 'Selvala, Heart of the Wilds', 'Colossal Dreadmaw'] }, { battlefield: ['Concordant Crossroads', 'Lab Elf'] }], { turn: 6 });
    order(s); noblock(s); deals(s);
    const dr = bf(s, 'Lab Dragon'), sv = s.findAny('Selvala, Heart of the Wilds', 0), dm = s.findAny('Colossal Dreadmaw', 0);
    s.put('Concordant Crossroads', 0, {}, { pay: ['Forest'] }); s.resolveTop(); s.show('Crossroads resolved'); zone(s, 'graveyard'); zone(s, 'graveyard', 1);
    s.put(sv, 0, {}, { pay: n(3, 'Forest') }); s.resolveTop(); s.show('Selvala resolved'); chars(s, sv);
    s.will(/mana|colou?r|how many|which/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" ${JSON.stringify(q.options ?? q.parts?.map((p: any) => p.label) ?? '')}`); if (q.kind === 'choose_option') return Math.max(0, q.options.findIndex((o: string) => /\{G\}|green|^G/i.test(o))); if (q.kind === 'divide') return q.parts.map((p: any) => (/G|green/i.test(p.label) ? q.total : 0)); if (q.kind === 'number') return 5; return true; }, 0, true);
    s.use(sv, 1, 0, { pay: ['Forest'], color: 'G' }); floating(s); s.note(`stack size ${s.snap?.stack.items.length ?? 0}`); who(s); chars(s, sv);
    s.put(dm, 0, {}, { pay: ['Forest'] }); floating(s); s.show('Dreadmaw cast');
    s.will(/draw/i, yes(s), 0);
    s.resolveTop(); s.show('Dreadmaw resolved, Selvala trigger'); hands(s); s.resolveTop(); s.show('trigger resolved'); hands(s);
    s.attack([dr, dm]); fin(s); s.show('after damage'); lives(s);
  },
  'R5-118': () => {
    const s = new S('R5-118', [{ battlefield: ['Ingris Stingerquill', ...n(5, 'Mountain')], hand: ['Burn Down the House'] }, { battlefield: ['Lab Bear', 'Mountain'], hand: ['Lightning Bolt'] }, {}], { turn: 6 });
    order(s); deals(s);
    const ing = bf(s, 'Ingris Stingerquill'), be = bf(s, 'Lab Bear', 1);
    s.put('Burn Down the House', 0, {}, { pay: n(5, 'Mountain'), modes: [1] }); s.show('cast'); s.resolveTop(); s.show('resolved'); all(s);
    const [A, B, C] = toks(s, 'Devil'); s.note(`Devils: A ${A}, B ${B}, C ${C}`);
    s.attack([[ing, 1], [A, 1], [B, 2], [C, 2]]); s.show('attack, Ingris triggers'); who(s);
    prio(s, 1);
    s.will(/target/i, obj(s, C), 1);
    s.will(/target/i, obj(s, 'p2'), 0);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); lower(s, 1); s.resolveTop(); s.show('Bolt resolved, Devil C trigger'); lives(s); s.note(`Devils still on the battlefield: ${toks(s, 'Devil').join(', ')} (A ${A}, B ${B}, C ${C})`);
    s.resolveTop(); s.show('Devil C trigger resolved'); lives(s);
    s.settle(); s.show('all triggers resolved'); lives(s);
    s.will(/block with which/i, obj(s, be), 1); s.will(/blocks which attacker/i, (q: any) => [A], 1);
    s.will(/target/i, obj(s, 'p2'), 0);
    blk(s, [['Lab Bear', A]]); dmg(s); s.show('combat damage'); lives(s); s.settle(); s.show('Devil A trigger resolved'); lives(s); chars(s, be); s.note(`damage marked on Lab Bear: ${s.snap?.overlay.damage?.[be] ?? 0}; Devils left: ${toks(s, 'Devil').join(', ')}`);
  },
  'R5-119': () => {
    const s = new S('R5-119', [{ battlefield: ['Neheb, the Eternal', 'Swamp', 'Swamp'], hand: ['Overlord of the Balemurk'], graveyard: ['Lab Dragon'], library: ['Lab Bear', 'Swamp', 'Mountain', 'Forest'] }, { battlefield: ['Lab Bear', 'Plains'], hand: ['Swords to Plowshares'] }], { turn: 6 });
    order(s);
    const nh = bf(s, 'Neheb, the Eternal'), be = bf(s, 'Lab Bear', 1), ld = s.findAny('Lab Dragon', 0), ov = s.findAny('Overlord of the Balemurk', 0);
    s.will(/block with which/i, obj(s, be), 1); s.will(/blocks which attacker/i, ['Neheb, the Eternal'], 1);
    s.attack([nh]); blk(s, [['Lab Bear', nh]]); s.show('blocked, afflict'); resolveStay(s); s.show('afflict resolved'); lives(s); who(s);
    prio(s, 1);
    s.will(/target/i, obj(s, be), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); resolveStay(s); s.show('Swords resolved'); lives(s); who(s); lower(s, 1); lower(s, 0);
    walk(s, 'main2'); s.show('postcombat main, trigger'); lives(s); floating(s);
    s.resolveTop(); s.show('Neheb trigger resolved'); floating(s); who(s);
    s.put(ov, 0, {}, { pay: ['Swamp', 'Swamp'] }); floating(s); s.show('Overlord cast');
    s.will(/return|card|graveyard|target/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify(q.options ?? (q.among ?? []).map((i: string) => s.name(i)))} ${q.min}-${q.max}`); return q.kind === 'may' ? true : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o: string) => /return|yes|Dragon/i.test(o))) : [ld]; }, 0, true);
    s.resolveTop(); s.show('Overlord resolved, trigger'); chars(s, ov); s.resolveTop(); s.show('enter trigger resolved'); zone(s, 'hand'); zone(s, 'graveyard'); lives(s); floating(s);
  },
  'R5-120': () => {
    const s = new S('R5-120', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Crawling Barrens', ...n(4, 'Forest'), ...n(4, 'Swamp')] }, { battlefield: ['Lab Bear', 'Plains'], hand: ['Swords to Plowshares'] }], { turn: 9 });
    order(s); deals(s);
    const sk = s.findAny('Skullbriar, the Walking Grave', 0), cb = bf(s, 'Crawling Barrens'), be = bf(s, 'Lab Bear', 1);
    s.setup({ type: 'move', seat: 0, iids: [sk], to: 'battlefield' });
    s.note('(putting it from the command zone onto the battlefield by hand already counts as the one earlier cast: see the record below)');
    s.setup({ type: 'counter', iid: sk, kind: '+1/+1', delta: 2 } as never);
    s.note(`commander casts on record: ${JSON.stringify(s.t.players[0].commanderCasts)}`); chars(s, sk);
    s.will(/creature|become/i, yes(s), 0);
    s.use(cb, 1, 0, { pay: ['Forest', 'Forest', 'Swamp', 'Swamp'] }); s.resolveTop(); s.show('Barrens resolved'); chars(s, cb);
    s.will(/block with which/i, obj(s, be), 1); s.will(/blocks which attacker/i, ['Crawling Barrens'], 1);
    s.attack([sk, cb]); blk(s, [['Lab Bear', cb]]); dmg(s); s.show('combat damage'); s.settle(); s.show('trigger resolved'); lives(s); zone(s, 'graveyard'); zone(s, 'graveyard', 1); chars(s, sk); s.note(`Barrens card counters: ${JSON.stringify(s.t.cards[cb].counters)}`);
    walk(s, 'main2'); who(s);
    prio(s, 1);
    s.will(/target/i, obj(s, sk), 1);
    s.will(/command zone/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" ${JSON.stringify(q.options ?? '')}; Skullbriar is in ${s.zoneOf(sk)} with ${JSON.stringify(s.t.cards[sk].counters)}`); return q.kind === 'may' ? true : 0; }, 0);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); lower(s, 1); s.resolveTop(); s.show('Swords resolved'); lives(s); zone(s, 'exile'); zone(s, 'command'); s.note(`Skullbriar in ${s.zoneOf(sk)}, counters ${JSON.stringify(s.t.cards[sk].counters)}`); who(s);
    s.note(`cost to cast from the command zone: ${JSON.stringify(s.cost(sk, 0))}`);
    s.put(sk, 0, {}, { from: 'command', pay: ['Forest', 'Forest', 'Swamp', 'Swamp'] }); s.show('recast'); s.resolveTop(); s.show('resolved'); chars(s, sk);
  },
  'R5-121': () => {
    const s = new S('R5-121', [{ battlefield: ['Overlord of the Hauntwoods', ...n(4, 'Forest'), 'Plains', 'Plains'], hand: ['Rite of Harmony', 'Llanowar Elves'] }, {}], { turn: 6 });
    order(s); noblock(s); deals(s);
    const ov = bf(s, 'Overlord of the Hauntwoods'), ri = s.findAny('Rite of Harmony', 0);
    s.setup({ type: 'counter', iid: ov, kind: 'time', delta: 1 } as never); chars(s, ov);
    s.put(ri, 0, {}, { pay: ['Forest', 'Plains'] }); s.resolveTop(); s.show('Rite resolved'); hands(s);
    walk(s, 'end'); s.show('end step'); s.settle(); s.show('end step trigger resolved'); chars(s, ov); hands(s); s.note(`your battlefield: ${s.t.players[0].zones.battlefield.map((i) => s.name(i)).join(', ')}`);
    goTurn(s, 8, 'main1'); s.show('your next turn'); hands(s);
    s.note(`flashback cost: ${JSON.stringify(s.cost(ri, 0, { alt: 'flashback' }))}`);
    s.put(ri, 0, { alt: 'flashback' }, { from: 'graveyard', pay: ['Forest', 'Forest', 'Plains', 'Plains'] }); s.show('flashback cast'); s.resolveTop(); s.show('resolved'); zone(s, 'exile'); zone(s, 'graveyard'); hands(s);
    s.attack([ov]); s.show('attack trigger'); s.resolveTop(); s.show('trigger resolved'); hands(s); s.note(`stack size ${s.snap?.stack.items.length ?? 0}`);
    for (const i of s.t.players[0].zones.battlefield.filter((x) => /Everywhere/.test(s.name(x)))) { chars(s, i); s.note(`def: ${JSON.stringify(s.t.defs[s.t.cards[i].defId])}`); }
    fin(s); s.show('postcombat'); lives(s);
    s.put('Llanowar Elves', 0, {}, { pay: ['Forest'] }); hands(s); s.resolveTop(); s.show('Elves resolved'); hands(s); s.settle(); s.show('all resolved'); hands(s);
  },
  'R5-122': () => {
    const s = new S('R5-122', [{ battlefield: n(6, 'Mountain'), hand: ['Skitterbeam Battalion', 'Lightning Bolt'] }, { battlefield: [...n(4, 'Island'), 'Lab Elf'], hand: ['The One Ring'] }], { turn: 5 });
    order(s); deals(s);
    startAt(s, 4, 0, 'end'); goTurn(s, 5, 'main1');
    s.note('(the table is walked from turn 4 into Opp\'s turn, so Opp has drawn one extra Forest)');
    const elf = bf(s, 'Lab Elf', 1), ring = s.findAny('The One Ring', 1), sb = s.findAny('Skitterbeam Battalion', 0);
    s.put(ring, 1, {}, { pay: n(4, 'Island') }); s.resolveTop(); s.show('Ring resolved, trigger'); s.settle(); s.show('enter trigger resolved'); hands(s);
    s.use(ring, 3, 1, { pay: [] }); s.show('Ring ability'); s.resolveTop(); s.show('resolved'); chars(s, ring); hands(s);
    goTurn(s, 6, 'main1'); s.show('your turn'); hands(s); lives(s);
    s.note(`prototype cost: ${JSON.stringify(s.cost(sb, 0, { alt: 'prototype' }))}`);
    s.put(sb, 0, { alt: 'prototype' }, { pay: n(5, 'Mountain') }); s.show('cast'); s.resolveTop(); s.show('resolved, trigger'); s.settle(); s.show('enter trigger resolved');
    const bats = toks(s, 'Skitterbeam Battalion'); for (const i of bats) { chars(s, i); s.note(`mana value the engine reads: ${s.chars(i)?.manaValue ?? '(not in chars)'}; def of the card: ${JSON.stringify({ mv: s.t.defs[s.t.cards[i].defId].manaValue, id: s.t.defs[s.t.cards[i].defId].id })}`); } s.note(`Battalions: ${bats.length}; stack ${s.snap?.stack.items.length ?? 0}`);
    const tokens = bats.filter((i) => i !== sb);
    s.will(/block with which/i, obj(s, elf), 1); s.will(/blocks which attacker/i, () => [tokens[0]], 1);
    split(s, [[/Elf/, 1], [/Opp/, 1]]);
    s.attack(bats); blk(s, [['Lab Elf', tokens[0]]]); s.show('blocked'); if (s.t.step !== 'main2') walk(s, 'main2'); s.show('after damage'); lives(s); zone(s, 'graveyard', 1);
    s.note('try: Lightning Bolt at Opp'); s.will(/target/i, (q: any) => { s.note(`question "${q.text}" offers ${JSON.stringify((q.among ?? []).map((i: string) => s.label(i)))}; answering Opp anyway`); return ['p1']; }, 0);
    tried(s, () => s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] })); s.show('after the try'); hands(s); lives(s); s.rules = s.rules.filter((r) => !(r.seat === 0 && String(r.when) === '/target/i'));
    enter(s, 'upkeep'); s.show("Opp's upkeep"); s.settle(); s.show('Ring trigger resolved'); lives(s);
  },
  'R5-123': () => {
    const s = new S('R5-123', [{ battlefield: ['Horizon Explorer', 'Lab Bear', 'Forest', 'Forest'], hand: ['Viridescent Wisps'], library: n(10, 'Forest') }, {}, {}], { turn: 5 });
    order(s); for (const k of [1, 2]) noblock(s, k); deals(s);
    const he = bf(s, 'Horizon Explorer'), be = bf(s, 'Lab Bear');
    s.attack([[he, 1], [be, 2]]); s.show('attack, triggers'); resolveStay(s); s.show('first resolved'); if (s.snap?.stack.items.length) resolveStay(s); s.show('all resolved'); who(s);
    const la = toks(s, 'Lander'); s.note(`Landers ${la.length}`); if (la[0]) chars(s, la[0]);
    let got = '';
    s.will(/search/i, (q: any) => { got = q.among.find((i: string) => s.name(i) === 'Forest'); s.note(`search "${q.text}" offers ${q.among.length} cards → ${q.to}`); return [got]; }, 0);
    s.use(la[0], idx(s, la[0]), 0, { pay: ['Forest', 'Forest'] }); s.show('Lander ability'); resolveStay(s); s.show('resolved'); chars(s, got); s.note(`fetched Forest tapped: ${s.t.cards[got]?.tapped}`); who(s);
    s.will(/target/i, obj(s, he), 0);
    hands(s);
    s.put('Viridescent Wisps', 0, {}, { pay: ['Forest'] }); s.show('Wisps cast'); resolveStay(s); s.show('resolved'); chars(s, he); hands(s);
    for (const p of s.t.players) lower(s, p.seat);
    blk(s, []); if (s.t.step !== 'main2') walk(s, 'main2'); s.show('after damage'); lives(s); s.note(`Landers ${toks(s, 'Lander').length}`);
  },
  'R5-124': () => {
    const s = new S('R5-124', [{ battlefield: ['Fynn, the Fangbearer', ...n(7, 'Forest')], hand: ['Tyrranax Rex'] }, { battlefield: ['Lab Bear'] }, {}, {}], { turn: 8 });
    order(s); deals(s);
    s.setup({ type: 'poison', seat: 1, delta: 5 });
    const fy = bf(s, 'Fynn, the Fangbearer'), be = bf(s, 'Lab Bear', 1), rex = s.findAny('Tyrranax Rex', 0);
    s.note(`cost: ${JSON.stringify(s.cost(rex, 0))}`);
    s.put(rex, 0, {}, { pay: n(7, 'Forest') }); s.resolveTop(); s.show('Rex resolved'); chars(s, rex);
    s.will(/block with which/i, obj(s, be), 1); s.will(/blocks which attacker/i, ['Tyrranax Rex'], 1);
    split(s, [[/Bear/, 2], [/Opp/, 6]]);
    const pois = () => s.note(`poison: ${s.t.players.map((p) => `${p.name} ${p.poison}`).join(', ')}`);
    s.attack([rex, fy]); blk(s, [['Lab Bear', rex]]); dmg(s); s.show('combat damage, triggers on the stack'); lives(s); pois(); who(s); zone(s, 'graveyard', 1);
    s.settle(); s.show('everybody passed'); lives(s); pois(); s.note(`lost: ${s.t.players.map((p) => `${p.name} ${!!p.lost}`).join(', ')}`); who(s);
  },
  'R5-125': () => {
    const s = new S('R5-125', [{ battlefield: ['Etali, Primal Storm'], library: ['Maelstrom Wanderer', 'Forest', 'Sol Ring', 'Island', 'Llanowar Elves', ...n(10, 'Swamp')] }, { library: ['Lightning Bolt'] }], { turn: 7 });
    order(s); noblock(s); deals(s);
    const et = bf(s, 'Etali, Primal Storm'), mw = s.findAny('Maelstrom Wanderer', 0, 'library'), lb = s.findAny('Lightning Bolt', 1, 'library');
    s.will(/./, (q: any) => {
      const opts = q.options ?? (q.among ?? q.cards ?? []).map((i: string) => s.label(i));
      s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify(opts)} ${q.min ?? ''}-${q.max ?? ''}; stack now: ${s.snap?.stack.items.map((i) => i.source.name).join(' || ')}; priority ${s.snap?.stack.priority ?? '-'}`);
      if (q.kind === 'may') return true;
      if (q.kind === 'order_items') return q.items.map((i: any) => i.id);
      if (q.kind === 'choose_option') return Math.max(0, q.options.findIndex((o: string) => /Wanderer/.test(o)) >= 0 ? q.options.findIndex((o: string) => /Wanderer/.test(o)) : q.options.findIndex((o: string) => /^(cast|yes)/i.test(o)));
      const among: string[] = q.among ?? [];
      if (/target/i.test(q.text) && among.includes('p1')) return ['p1'];
      if (among.includes(mw) && among.includes(lb)) return [mw, lb];
      return among.slice(0, Math.max(1, q.min));
    }, 0, true);
    s.attack([et]); s.show('attack trigger'); s.resolveTop(); s.show('Etali trigger resolved'); zone(s, 'exile'); zone(s, 'exile', 1); who(s);
    s.resolveTop(); s.show('top cascade resolved'); zone(s, 'exile');
    s.resolveTop(); s.show('next resolved'); zone(s, 'exile');
    s.resolveTop(); s.show('next resolved'); zone(s, 'exile');
    s.resolveTop(); s.show('next resolved'); lives(s);
    s.resolveTop(); s.show('next resolved'); lives(s);
    s.settle(); s.show('stack empty'); lives(s); zone(s, 'graveyard', 1); s.note(`library top: ${s.t.players[0].zones.library.slice(0, 6).map((i) => s.name(i)).join(', ')}; bottom: ${s.t.players[0].zones.library.slice(-4).map((i) => s.name(i)).join(', ')}`); chars(s, mw);
    s.note(`attackers: ${JSON.stringify(s.snap?.overlay.combat?.attackers, (_, v) => (typeof v === 'string' && s.t.cards[v] ? s.name(v) : v))}`);
    fin(s); s.show('after damage'); lives(s);
  },
  'R5-126': () => {
    const s = new S('R5-126', [{ battlefield: ['Tyrranax Rex', "Saryth, the Viper's Fang", 'Forest'], hand: ['Wasteland Viper'] }, { battlefield: ['Lab Dragon', 'Lab Bear', 'Plains'], hand: ['Swords to Plowshares'] }], { turn: 8 });
    order(s); deals(s);
    const rex = bf(s, 'Tyrranax Rex'), sa = bf(s, "Saryth, the Viper's Fang"), dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 1), vp = s.findAny('Wasteland Viper', 0);
    s.note('before attacking:'); chars(s, rex); s.note(`Rex keywords before attacking: ${JSON.stringify(s.chars(rex).keywords)}`);
    s.will(/block with which/i, obj(s, dr, be), 1); s.will(/blocks which attacker/i, ['Tyrranax Rex'], 1, true);
    split(s, [[/Dragon/, 1], [/Bear/, 1], [/Opp/, 7]]);
    s.attack([rex]); s.note('attacking:'); chars(s, rex); s.note(`Rex keywords attacking: ${JSON.stringify(s.chars(rex).keywords)}`);
    blk(s, [['Lab Dragon', rex], ['Lab Bear', rex]]); s.show('blocked'); who(s);
    s.will(/target/i, obj(s, rex), 0);
    s.use(vp, 1, 0, { zone: 'hand', pay: ['Forest'] }); s.show('bloodrush'); zone(s, 'graveyard'); zone(s, 'hand'); who(s);
    prio(s, 1);
    s.will(/target/i, obj(s, sa), 1); s.will(/pay/i, yes(s, false), 0);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); resolveStay(s); s.show('Swords resolved'); lives(s); zone(s, 'exile'); chars(s, rex);
    resolveStay(s); s.show('bloodrush resolved'); chars(s, rex); for (const p of s.t.players) lower(s, p.seat);
    walk(s, 'main2'); s.show('after damage'); lives(s); chars(s, rex); zone(s, 'graveyard', 1); s.note(`poison: ${s.t.players.map((p) => `${p.name} ${p.poison}`).join(', ')}`);
  },
  'R5-127': () => {
    const s = new S('R5-127', [{ battlefield: ['Ancient Copper Dragon', 'Call the Spirit Dragons'] }, { battlefield: [...n(3, 'Mountain'), 'Plains', 'Plains'], hand: ['Lightning Bolt', 'Lightning Strike', 'Disenchant'] }], { turn: 7 });
    order(s); noblock(s); deals(s);
    const dr = bf(s, 'Ancient Copper Dragon'), cs = bf(s, 'Call the Spirit Dragons');
    s.will(/Dragon|counter/i, (q: any) => { if (q.kind === 'roll') { const r = Math.ceil(q.sides / 2); s.note(`rolled by the script's answer: d${q.sides} "${q.text}"`); return r; } s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify(q.options ?? (q.among ?? []).map((i: string) => s.label(i)))} ${q.min}-${q.max}`); return q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : [dr]; }, 0, true);
    startAt(s, 7, 1, 'end'); enter(s, 'upkeep'); s.show('your upkeep'); s.resolveTop(); s.show('trigger resolved'); chars(s, dr); s.note(`lost: ${s.t.players.map((p) => `${p.name} ${!!p.lost}`).join(', ')}`);
    goMain(s); s.attack([dr]); blk(s, []); dmg(s); s.show('damage, trigger'); lives(s); s.settle(); s.show('damage trigger resolved'); s.note(`Treasures: ${toks(s, 'Treasure').length}`);
    walk(s, 'main2'); who(s);
    for (const [sp, lands, tgt] of [['Lightning Bolt', ['Mountain'], dr], ['Lightning Strike', ['Mountain', 'Mountain'], dr], ['Disenchant', ['Plains', 'Plains'], cs]] as const) {
      prio(s, 1); s.will(/target/i, obj(s, tgt), 1);
      s.put(sp, 1, {}, { pay: [...lands] }); s.resolveTop(); s.show(`${sp} resolved`); lower(s, 1); chars(s, dr); s.note(`Treasures: ${toks(s, 'Treasure').length}`);
    }
    zone(s, 'graveyard');
  },
  'R5-128': () => {
    const s = new S('R5-128', [{ battlefield: ['Survey Mechan', 'Rustvale Bridge', 'Mountain', 'Mountain', 'Plains', 'Forest', 'Island'], library: n(5, 'Forest') }, { battlefield: ['Lab Dragon', 'Lab Bear'] }], { turn: 7 });
    order(s); deals(s);
    startAt(s, 7, 1, 'main1');
    const mech = bf(s, 'Survey Mechan'), dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 1);
    s.will(/block with which/i, obj(s, mech), 0); s.will(/blocks which attacker/i, ['Lab Dragon'], 0);
    s.attack([[dr, 0], [be, 0]]); s.show('Opp attacks'); blk(s, [['Survey Mechan', 'Lab Dragon']]); s.show('blocked'); who(s);
    prio(s, 0);
    s.will(/target/i, (q: any) => { s.note(`question "${q.text}" offers ${JSON.stringify((q.among ?? []).map((i: string) => s.label(i)))} ${q.min}-${q.max}`); return /player/i.test(q.text) && !/any target|damage/i.test(q.text) ? ['p0'] : q.max >= 2 ? [be, 'p0'] : q.among.includes(be) && !s.note ? [be] : [q.among.includes(be) ? be : 'p0']; }, 0, true);
    s.use(mech, 2, 0, { pay: ['Rustvale Bridge:R', 'Mountain', 'Plains', 'Forest', 'Island'] }); s.show('ability on the stack'); zone(s, 'graveyard'); hands(s);
    s.note(`untapped lands: ${s.t.players[0].zones.battlefield.filter((i) => !s.t.cards[i].tapped).map((i) => s.name(i)).join(', ')}`);
    resolveStay(s); s.show('resolved'); lives(s); hands(s); zone(s, 'graveyard', 1);
    for (const p of s.t.players) lower(s, p.seat); walk(s, 'main2'); s.show('after combat damage'); lives(s); hands(s);
  },
  'R5-129': () => {
    const s = new S('R5-129', [{ battlefield: ['Toski, Bearer of Secrets', 'Dragon Sniper'] }, { battlefield: ['Dragon Sniper', 'Lab Dragon'] }], { turn: 6 });
    order(s); deals(s);
    const tk = bf(s, 'Toski, Bearer of Secrets'), m = bf(s, 'Dragon Sniper'), o = bf(s, 'Dragon Sniper', 1), dr = bf(s, 'Lab Dragon', 1);
    s.note('try: attack with Your Dragon Sniper alone'); s.attack([m]); s.show('after the try'); who(s);
    s.will(/block with which/i, obj(s, o), 1); s.will(/blocks which attacker/i, ['Toski, Bearer of Secrets'], 1);
    if (!s.t.cards[m].tapped) s.attack([tk, m]);
    s.show('attack'); blk(s, [[o, tk]]); dmg(s); s.show('damage'); s.settle(); s.show('triggers resolved'); lives(s); hands(s); zone(s, 'graveyard', 1); chars(s, tk); chars(s, m);
    walk(s, 'end'); goTurn(s, 7, 'main1'); s.show("Opp's turn"); chars(s, m);
    s.will(/block with which/i, obj(s, m), 0); s.will(/blocks which attacker/i, ['Lab Dragon'], 0);
    s.attack([[dr, 0]]); blk(s, [['Dragon Sniper', 'Lab Dragon']]); if (s.t.step !== 'main2') walk(s, 'main2'); s.show('after damage'); lives(s); zone(s, 'graveyard'); zone(s, 'graveyard', 1);
  },
  'R5-130': () => {
    const s = new S('R5-130', [{ battlefield: ['Swamp', 'Swamp', 'Plains', 'Plains', 'Mountain', 'Lab Relic'], hand: ['Smaug, Wicked Worm', 'Angel of Despair'] }, { battlefield: ['Sol Ring', 'Lab Relic'] }, { battlefield: ['Lab Relic', 'Lab Dragon'] }], { turn: 6 });
    order(s); deals(s); noblock(s, 1);
    const sm = s.findAny('Smaug, Wicked Worm', 0), an = s.findAny('Angel of Despair', 0), dr = bf(s, 'Lab Dragon', 2);
    s.put(sm, 0, {}, { pay: ['Swamp', 'Swamp', 'Plains', 'Plains', 'Mountain'] }); s.resolveTop(); s.show('Smaug resolved, trigger'); s.settle(); s.show('enter trigger resolved'); s.note(`Treasures: ${toks(s, 'Treasure').length}, tapped ${toks(s, 'Treasure').filter((i) => s.t.cards[i].tapped).length}`);
    walk(s, 'end'); goTurn(s, 9, 'main1'); s.show('your next turn'); hands(s);
    s.attack([[sm, 1]]); s.note(`step ${s.t.step}`); blk(s, []); if (s.t.step !== 'main2') walk(s, 'main2'); s.show('after damage'); lives(s);
    s.note(`Angel cost: ${JSON.stringify(s.cost(an, 0))}`);
    s.put(an, 0, {}, { pay: ['Plains', 'Plains', 'Swamp', 'Swamp', 'Treasure:R', 'Treasure:R', 'Treasure:R'] }); s.show('Angel cast'); s.note(`Treasures: ${toks(s, 'Treasure').length}`); hands(s);
    s.resolveTop(); s.show('Smaug trigger resolved'); lives(s); hands(s);
    s.will(/target/i, obj(s, dr), 0);
    s.resolveTop(); s.show('Angel resolved, trigger'); s.settle(); s.show('Angel trigger resolved'); zone(s, 'graveyard', 2); lives(s);
  },
  'R5-131': () => {
    const s = new S('R5-131', [{ battlefield: ['Ilharg, the Raze-Boar', 'Forest'], hand: ['Groundchuck & Dirtbag', 'Llanowar Elves', 'Sol Ring'] }, { battlefield: ['Lab Bear'] }], { turn: 5 });
    order(s); deals(s);
    const il = bf(s, 'Ilharg, the Raze-Boar'), fo = bf(s, 'Forest'), be = bf(s, 'Lab Bear', 1), gd = s.findAny('Groundchuck & Dirtbag', 0);
    s.will(/put|creature card|Ilharg|hand/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify(q.options ?? (q.among ?? []).map((i: string) => s.label(i)))}`); return q.kind === 'may' ? true : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o: string) => /Groundchuck|yes/i.test(o))) : [gd]; }, 0);
    s.will(/block with which/i, obj(s, be), 1); s.will(/blocks which attacker/i, ['Ilharg, the Raze-Boar'], 1);
    split(s, [[/Bear/, 2], [/Opp/, 4]]);
    s.attack([il]); s.show('attack trigger'); resolveStay(s); s.show('trigger resolved'); chars(s, gd); s.note(`attackers: ${JSON.stringify(s.snap?.overlay.combat?.attackers, (_, v) => (typeof v === 'string' && s.t.cards[v] ? s.name(v) : v))}`); who(s);
    for (const p of s.t.players) lower(s, p.seat);
    blk(s, [['Lab Bear', il]]); if (s.t.step !== 'main2') walk(s, 'main2'); s.show('postcombat'); lives(s); zone(s, 'graveyard', 1); who(s);
    mana(s, fo, 'G'); floating(s); s.note(`stack size ${s.snap?.stack.items.length ?? 0}`);
    s.put('Llanowar Elves', 0, {}, { pay: [] }); floating(s); s.resolveTop(); s.show('Elves resolved'); floating(s);
    s.put('Sol Ring', 0, {}, { pay: [] }); floating(s); s.resolveTop(); s.show('Sol Ring resolved'); floating(s);
    walk(s, 'end'); s.show('end step'); s.settle(); s.show('delayed trigger resolved'); zone(s, 'hand'); who(s);
  },
  'R5-132': () => {
    const s = new S('R5-132', [{ battlefield: ['Ancient Greenwarden', 'Giant Space Amoeba'], graveyard: ['Earth, Sector 001'], hand: ['Forest'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Bear'] }, {}], { turn: 8 });
    order(s); deals(s);
    const am = bf(s, 'Giant Space Amoeba'), dr = bf(s, 'Lab Dragon', 1), ea = s.findAny('Earth, Sector 001', 0);
    s.land('Earth, Sector 001'); s.show('Earth played, triggers'); chars(s, ea); resolveStay(s); s.show('one resolved'); lives(s); if (s.snap?.stack.items.length) resolveStay(s); s.show('all resolved'); lives(s); for (const p of s.t.players) lower(s, p.seat);
    s.note('try: play Forest'); s.land('Forest'); s.show('after the try'); hands(s);
    s.will(/target/i, obj(s, dr), 0);
    s.will(/block with which/i, obj(s, dr), 1); s.will(/blocks which attacker/i, ['Giant Space Amoeba'], 1);
    s.attack([[am, 1]]); s.show('attack trigger'); resolveStay(s); s.show('trigger resolved'); chars(s, am); chars(s, dr); for (const i of toks(s, 'Amoeba')) chars(s, i); s.note(`attackers: ${JSON.stringify(s.snap?.overlay.combat?.attackers, (_, v) => (typeof v === 'string' && s.t.cards[v] ? s.name(v) : v))}`);
    for (const p of s.t.players) lower(s, p.seat);
    blk(s, [['Lab Dragon', am]]); dmg(s); s.show('damage'); chars(s, am); chars(s, dr); lives(s);
  },
  'R5-133': () => {
    const s = new S('R5-133', [{ battlefield: ['Warden of Evos Isle', 'Island', 'Island', 'Plains', 'Plains'], hand: ['Serra Angel'] }, { battlefield: ['Lab Bear', 'Mountain'], hand: ['Lightning Bolt'] }], { turn: 6 });
    order(s); deals(s);
    const wa = bf(s, 'Warden of Evos Isle'), be = bf(s, 'Lab Bear', 1), sa = s.findAny('Serra Angel', 0);
    s.will(/block with which/i, obj(s, be), 1); s.will(/blocks which attacker/i, ['Warden of Evos Isle'], 1);
    s.attack([wa]); s.note('try: Lab Bear blocks Warden'); blk(s, [['Lab Bear', wa]]); s.show('after the try'); who(s);
    if (s.snap?.pending) { s.reply({ raw: [] }); }
    if (s.t.step === 'declare_attackers') blk(s, []); if (s.t.step !== 'main2') walk(s, 'main2'); s.show('postcombat'); lives(s);
    s.note(`Angel cost: ${JSON.stringify(s.cost(sa, 0))}`);
    s.put(sa, 0, {}, { pay: ['Plains', 'Plains', 'Island', 'Island'] }); s.show('Angel cast'); s.note(`mana value of the Serra Angel card as the engine holds it: ${s.t.defs[s.t.cards[sa].defId].manaValue}; on the stack (no battlefield characteristics), chars: ${JSON.stringify(s.chars(sa))}; the stack item: ${JSON.stringify(s.snap?.stack.items.at(-1))}`);
    prio(s, 1);
    s.will(/target/i, obj(s, wa), 1); s.will(/pay/i, yes(s, false), 0);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); resolveStay(s); s.show('Bolt resolved'); zone(s, 'graveyard'); resolveStay(s); s.show('Angel resolved'); chars(s, sa); who(s);
  },
  'R5-134': () => {
    const s = new S('R5-134', [{ battlefield: ['Toski, Bearer of Secrets', "Innkeeper's Talent", ...n(4, 'Forest')] }, {}, {}, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 7 });
    order(s); deals(s); for (const k of [1, 2, 3]) noblock(s, k);
    const tk = bf(s, 'Toski, Bearer of Secrets'), ta = bf(s, "Innkeeper's Talent");
    s.setup({ type: 'choose', seat: 0, iid: ta, key: 'level', value: '2' } as never);
    s.note(`level 3 ability record: ${JSON.stringify(s.behaviourOf(s.t.cards[ta].defId)!.faces[0].abilities[3])}`);
    s.use(ta, 3, 0, { pay: n(4, 'Forest') }); s.show('level 3 ability on the stack'); s.resolveTop(); s.show('resolved'); chars(s, ta); s.note(`Talent chosen: ${JSON.stringify(s.t.cards[ta].chosen)}`); chars(s, tk);
    s.will(/target/i, obj(s, tk), 0);
    enter(s, 'beginning_of_combat'); s.show('Talent trigger'); s.resolveTop(); s.show('resolved'); chars(s, tk); who(s);
    s.attack([[tk, 2]]); s.show('attacks Cara'); who(s); hands(s);
    prio(s, 3);
    s.will(/target/i, obj(s, tk), 3); s.will(/pay/i, yes(s, true), 3);
    s.put('Swords to Plowshares', 3, {}, { pay: ['Plains'] }); s.show('Swords cast, ward'); resolveStay(s); s.show('ward resolved'); zone(s, 'graveyard', 3); chars(s, tk);
    for (const p of s.t.players) lower(s, p.seat);
    blk(s, []); dmg(s); s.show('damage'); lives(s); s.settle(); s.show('Toski trigger resolved'); hands(s); lives(s);
  },
  'R5-135': () => {
    const s = new S('R5-135', [{ battlefield: ['Aerid Konstrari', ...n(4, 'Forest'), ...n(5, 'Mountain')], hand: ['Mutagen Man, Living Ooze'] }, {}, {}, {}], { turn: 9 });
    order(s); deals(s); for (const k of [1, 2, 3]) noblock(s, k);
    s.setup({ type: 'token_create', seat: 0, def: predefinedTokenDef('Heartwood')!, count: 1 });
    const ae = bf(s, 'Aerid Konstrari'), mm = s.findAny('Mutagen Man, Living Ooze', 0), hw = heartwoods(s)[0];
    s.show('starting table'); chars(s, ae);
    s.note(`Mutagen Man cost with X=2: ${JSON.stringify(s.cost(mm, 0, { x: 2 }))}`);
    s.put(mm, 0, { x: 2 }, { pay: n(4, 'Forest') }); s.resolveTop(); s.show('resolved, trigger'); s.settle(); s.show('tokens'); s.note(`Mutagen tokens: ${toks(s, 'Mutagen').length}`);
    const mutagen = () => { const m = toks(s, 'Mutagen')[0]; chars(s, m); s.will(/target/i, obj(s, ae), 0); s.use(m, idx(s, m), 0, { pay: [] }); s.show('Mutagen ability'); s.resolveTop(); s.show('resolved'); chars(s, ae); };
    mutagen();
    s.use(ae, 2, 0, { pay: [...n(5, 'Mountain'), 'Heartwood:R'] }); s.show('Aerid ability'); s.resolveTop(); s.show('resolved'); chars(s, ae); for (const i of heartwoods(s)) chars(s, i);
    mutagen();
    s.attack([[ae, 1]]); chars(s, ae); fin(s); s.show('after damage'); lives(s); for (const i of heartwoods(s)) chars(s, i);
  },
  'R5-136': () => {
    const s = new S('R5-136', [{ battlefield: ['Cadira, Caller of the Small', "Caretaker's Talent", ...n(5, 'Plains')] }, {}], { turn: 7 });
    order(s); noblock(s); deals(s);
    s.setup({ type: 'token_create', seat: 0, def: rabbit, count: 2 });
    const ca = bf(s, 'Cadira, Caller of the Small'), ta = bf(s, "Caretaker's Talent");
    s.show('starting table'); for (const i of toks(s, 'Rabbit')) chars(s, i); hands(s);
    s.will(/target/i, (q: any) => obj(s, toks(s, 'Rabbit')[0])(q), 0);
    s.use(ta, 1, 0, { pay: ['Plains'] }); s.resolveTop(); s.show('level 2 resolved, trigger on the stack'); s.resolveTop(); s.show('level trigger resolved'); hands(s); s.resolveTop(); s.show('draw trigger resolved'); hands(s);
    s.attack([ca]); fin(s); s.show('after combat'); lives(s); hands(s); s.note(`Rabbits ${toks(s, 'Rabbit').length}; stack ${s.snap?.stack.items.length ?? 0}`);
    s.use(ta, 3, 0, { pay: n(4, 'Plains') }); s.show('level 3 ability'); s.resolveTop(); s.show('resolved'); s.note(`Talent chosen: ${JSON.stringify(s.t.cards[ta].chosen)}; stack ${s.snap?.stack.items.length ?? 0}; Rabbits ${toks(s, 'Rabbit').length}`); for (const i of toks(s, 'Rabbit')) chars(s, i); chars(s, ca); hands(s);
  },
  'R5-137': () => {
    const s = new S('R5-137', [{ battlefield: n(5, 'Forest'), hand: ['Experiment Twelve'] }, { battlefield: ['Lab Bear', 'Mountain'], hand: ['Lightning Bolt'] }, {}, {}], { turn: 2 });
    order(s); deals(s); for (const k of [2, 3]) noblock(s, k);
    const et = s.findAny('Experiment Twelve', 0), be = bf(s, 'Lab Bear', 1);
    s.note('(the face-down creature is really cast with disguise on your previous turn, turn 2, then the table goes on to turn 6)');
    s.put(et, 0, { faceDown: 'disguise' }, { pay: n(3, 'Forest') }); s.resolveTop(); s.show('cast face down');
    goTurn(s, 6, 'main1'); s.show('your turn 6'); chars(s, et); seen(s, et); s.note(`card: faceDown ${s.t.cards[et].faceDown}; chars name ${JSON.stringify(s.chars(et))}`); zone(s, 'hand');
    s.will(/block with which/i, obj(s, be), 1); s.will(/blocks which attacker/i, () => [et], 1);
    split(s, [[/Bear/, 2], [/Opp/, 6]]);
    s.attack([[et, 1]]); blk(s, [['Lab Bear', et]]); s.show('blocked'); who(s);
    s.act({ kind: 'turn_face_up', seat: 0, iid: et, pay: { sources: s.sources(n(5, 'Forest'), 0) } as never }, 'turns Experiment Twelve face up, 5 Forests'); s.replies(); s.show('face up, trigger'); chars(s, et); who(s); s.note(`blockers: ${JSON.stringify(s.snap?.overlay.combat, (_, v) => (typeof v === 'string' && s.t.cards[v] ? s.name(v) : v))}`);
    prio(s, 1);
    s.will(/target/i, obj(s, et), 1); s.will(/pay/i, yes(s, false), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); resolveStay(s); s.show('Bolt resolved'); chars(s, et); resolveStay(s); s.show('trigger resolved'); chars(s, et);
    for (const p of s.t.players) lower(s, p.seat);
    dmg(s); s.show('damage'); lives(s); chars(s, et); zone(s, 'graveyard', 1);
  },
  'R5-138': () => {
    const s = new S('R5-138', [{ battlefield: n(7, 'Forest'), hand: ['Raph & Mikey, Troublemakers'], library: ['Forest', 'Lightning Bolt', 'Blightsteel Colossus', ...n(10, 'Island')] }, { battlefield: ['Lab Bear'] }], { turn: 8 });
    order(s); deals(s);
    const rm = s.findAny('Raph & Mikey, Troublemakers', 0), be = bf(s, 'Lab Bear', 1), bc = s.findAny('Blightsteel Colossus', 0, 'library');
    s.note(`cost: ${JSON.stringify(s.cost(rm, 0))}`);
    s.put(rm, 0, {}, { pay: n(7, 'Forest') }); s.resolveTop(); s.show('resolved'); chars(s, rm);
    s.will(/block with which/i, obj(s, be), 1); s.will(/blocks which attacker/i, ['Blightsteel Colossus'], 1);
    split(s, [[/Bear/, 2], [/Opp/, 9]]);
    s.attack([rm]); s.show('attack trigger'); resolveStay(s); s.show('trigger resolved'); chars(s, bc); s.note(`attackers: ${JSON.stringify(s.snap?.overlay.combat?.attackers, (_, v) => (typeof v === 'string' && s.t.cards[v] ? s.name(v) : v))}`); s.note(`library from the top: ${s.t.players[0].zones.library.map((i) => s.name(i)).join(', ')}`); hands(s); who(s);
    for (const p of s.t.players) lower(s, p.seat);
    blk(s, [['Lab Bear', bc]]); dmg(s); s.show('damage'); lives(s); s.note(`poison: ${s.t.players.map((p) => `${p.name} ${p.poison}`).join(', ')}; lost: ${s.t.players.map((p) => `${p.name} ${!!p.lost}`).join(', ')}`); zone(s, 'graveyard', 1); chars(s, be);
  },
  'R5-139': () => {
    const s = new S('R5-139', [{ battlefield: ['Satoru, the Infiltrator', 'Lightning Greaves', 'Swamp'], hand: ['Reanimate'], graveyard: ['Elturel Survivors'] }, { battlefield: [...n(5, 'Plains'), 'Lab Bear'] }], { turn: 6 });
    order(s); deals(s);
    const sat = bf(s, 'Satoru, the Infiltrator'), gr = bf(s, 'Lightning Greaves'), be = bf(s, 'Lab Bear', 1), es = s.findAny('Elturel Survivors', 0, 'graveyard');
    s.will(/target/i, obj(s, es), 0);
    s.put('Reanimate', 0, {}, { pay: ['Swamp'] }); s.resolveTop(); s.show('Reanimate resolved, trigger'); lives(s); hands(s); s.settle(); s.show('Satoru trigger resolved'); hands(s);
    s.will(/target/i, obj(s, es), 0);
    s.use(gr, 1, 0, { pay: [] }); s.resolveTop(); s.show('Greaves equipped'); chars(s, es);
    split(s, [[/Bear/, 2], [/Opp/, 3]]);
    s.note('try (when the block is asked): Lab Bear alone blocks Satoru; if refused, Lab Bear blocks Elturel Survivors');
    let tries = 0;
    s.will(/block with which/i, obj(s, be), 1, true); s.will(/blocks which attacker/i, (q: any) => { s.note(`question "${q.text}" offers ${JSON.stringify(q.options)}`); const want = tries++ ? /Elturel/ : /Satoru/; const k = q.options.findIndex((o: string) => want.test(o)); if (k < 0) { s.note(`${want} is not offered`); return Math.max(0, q.options.findIndex((o: string) => /Elturel/.test(o))); } return k; }, 1, true);
    s.attack([[sat, 1], [es, 1]]); s.show('attack, triggers'); chars(s, es); s.settle(); s.show('triggers resolved'); chars(s, es); hands(s); s.note(`tokens on your side: ${s.t.players[0].zones.battlefield.filter((i) => s.t.defs[s.t.cards[i].defId].typeLine?.startsWith('Token') || s.t.cards[i].token).map((i) => s.name(i)).join(', ') || 'none'}`);
    s.show('blocks'); s.note(`blockers: ${JSON.stringify(s.snap?.overlay.combat, (_, v) => (typeof v === 'string' && s.t.cards[v] ? s.name(v) : v))}`);
    if (s.t.step !== 'main2') walk(s, 'main2'); s.show('postcombat'); lives(s); chars(s, es); zone(s, 'graveyard', 1);
  },
});
