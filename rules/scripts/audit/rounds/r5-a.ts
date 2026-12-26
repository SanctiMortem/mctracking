// @ts-nocheck
// a transcript script, run with tsx
import { Stage, play } from '../stage';
import { altCosts } from '../../../engine/altCosts';
import { withGrantedAbilities } from '../../../engine/statics';
import { mayPlayNow, playFrom } from '../../../engine/restrictions';
import { predefinedTokenDef } from '../../../engine/tokens';

const n = (k: number, c: string) => Array(k).fill(c) as string[];
const lives = (s: Stage) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}`).join(', ')}`);
const bf = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.find((i) => s.name(i) === name || s.name(i).split(' // ').includes(name));
const perms = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.filter((i) => s.name(i) === name);
const zone = (s: Stage, z: string, seat = 0) => s.note(`${s.t.players[seat].name} ${z}: ${s.t.players[seat].zones[z].map((i) => `${s.name(i)}${s.t.cards[i].faceDown ? ' (face down)' : ''}${Object.entries(s.t.cards[i].counters).filter(([, v]) => v).map(([k, v]) => ` ${k}×${v}`).join('')}`).join(', ') || 'empty'}`);
const chars = (s: Stage, iid: string) => { if (!iid) { s.note('(not there)'); return; } const c = s.chars(iid); const k = s.t.cards[iid]; s.note(`${s.name(iid)}: ${JSON.stringify(c)} counters ${JSON.stringify(k.counters)} damage ${k.damage ?? s.snap?.overlay?.damage?.[iid] ?? 0} tapped ${!!k.tapped} controller ${s.t.players[k.controller].name}`); };
const all = (s: Stage, seat = 0) => { for (const i of s.t.players[seat].zones.battlefield.filter((x) => !/^(Mountain|Forest|Plains|Island|Swamp)$/.test(s.name(x)))) chars(s, i); };
const idx = (s: Stage, iid: string, f: (a: any) => boolean = (a) => a.kind === 'activated' && !a.isManaAbility, face = 0) => s.behaviourOf(s.t.cards[iid].copyOf ?? s.t.cards[iid].defId).faces[face].abilities.findIndex(f);
const kw = (s: Stage, iid: string, word: string) => idx(s, iid, (a) => a.kind === 'activated' && a.keyword === word);
const order = (s: Stage, ...res: RegExp[]) => s.will(/order your/i, (q: any) => { const rank = (l: string) => { const k = res.findIndex((r) => r.test(l)); return k < 0 ? res.length : k; }; return [...q.items].sort((a: any, b: any) => rank(a.label) - rank(b.label)).map((i: any) => i.id); }, undefined, true);
const deals = (s: Stage) => s.will(/^Combat damage/, 'Deal combat damage', undefined, true);
const pick = (s: Stage, ...names: string[]) => (q) => { s.note(`offered to ${s.t.players[s.snap!.pending!.seat].name}: ${(q.among ?? []).map((i) => `${s.label(i)}`).join(', ')}`); const used = new Set(); return names.map((nm) => { const g = q.among.find((i) => !used.has(i) && s.label(i) === nm); used.add(g); if (!g) s.note(`SCRIPT-NOTE: ${nm} not offered`); return g; }).filter(Boolean); };
const adv = (s: Stage, until: string, more: any = {}) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until, ...more }, `goes to ${until}`); s.replies(); return s; };
const acts = (s: Stage, a: any, label: string) => { const ok = s.act(a, label); if (ok) s.replies(); return ok; };
const dmg = (s: Stage) => { s.settle(); if (s.t.step === 'declare_attackers') s.block([]); if (['declare_attackers', 'declare_blockers'].includes(s.t.step!)) adv(s, 'main2'); };
const noAttack = (s: Stage) => { s.will(/attack .*which creatures|attack with which/i, () => [], undefined, true); };
const noBlock = (s: Stage, seat: number) => s.will(/block/i, () => [], seat, true);
const alts = (s: Stage, name: string, seat = 0) => { const iid = s.findAny(name, seat); s.note(`alternative costs offered for ${name} (in ${s.zoneOf(iid)}): ${altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, seat, iid).map((a) => a.label).join(' | ') || 'none'}`); };
const goTurn = (s: Stage, k: number) => { for (let i = 0; i < 4 && s.t.turn < k; i++) s.to('next_turn'); s.note(`now turn ${s.t.turn}, ${s.t.players[s.t.activeSeat].name}, ${s.t.step}`); };
const main2 = (s: Stage) => { if (s.t.step !== 'main2') adv(s, 'main2'); };
const hold = (s: Stage, seat = 1) => s.act({ kind: 'hold', seat, mode: 'all' }, 'raises a hand (hold all)');
const lower = (s: Stage, seat = 1) => s.act({ kind: 'hold', seat, on: false }, 'lowers the hand');
const give = (s: Stage, seat = 1) => { hold(s, seat); if (s.snap?.stack.priority !== seat) s.pass(); s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`); };
const nextTurn = (s: Stage) => { s.to('next_turn'); s.note(`now turn ${s.t.turn}, ${s.t.players[s.t.activeSeat].name}, ${s.t.step}`); };

const ex = (s: Stage, name: string, seat = 0) => s.find(name, seat, 'exile');
const hands = (s: Stage) => { for (const p of s.t.players) zone(s, 'hand', p.seat); };
const gy = (s: Stage) => { for (const p of s.t.players) zone(s, 'graveyard', p.seat); };
const exz = (s: Stage) => { for (const p of s.t.players) zone(s, 'exile', p.seat); };
const lib = (s: Stage, seat = 0, k = 6) => s.note(`${s.t.players[seat].name} library (top first): ${s.t.players[seat].zones.library.slice(0, k).map((i) => s.name(i)).join(', ')} (${s.t.players[seat].zones.library.length} cards)`);
const libBottom = (s: Stage, seat = 0, k = 4) => s.note(`${s.t.players[seat].name} library bottom: ${s.t.players[seat].zones.library.slice(-k).map((i) => s.name(i)).join(', ')}`);
const floating = (s: Stage) => s.note(`floating: ${JSON.stringify(s.snap?.pool)} tied: ${JSON.stringify(s.snap?.tied)}`);
const prio = (s: Stage) => s.note(`turn ${s.t.turn} ${s.t.step}, active ${s.t.players[s.t.activeSeat].name}, priority ${s.snap?.stack.priority == null ? '-' : s.t.players[s.snap.stack.priority].name}`);
const manaIdx = (s: Stage, iid: string) => idx(s, iid, (a) => a.kind === 'activated' && a.isManaAbility);
const stationIdx = (s: Stage, iid: string) => idx(s, iid, (a) => a.kind === 'activated' && a.keyword === 'station');
const offered = (s: Stage, iid: string, seat = 0) => { const view = { table: s.t, overlay: s.snap!.overlay }; const may = mayPlayNow(view, s.behaviourOf).filter((m) => m.iids.includes(iid) && m.seat === seat); const pf = playFrom(view, s.behaviourOf, seat, iid, 'cast'); s.note(`what the engine says lets ${s.t.players[seat].name} cast ${s.name(iid)} from the ${s.zoneOf(iid)}: ${may.length || pf ? JSON.stringify({ may, playFrom: pf }).slice(0, 300) : 'nothing'}`); };
/** Pass (hands raised) until this seat has priority. */
const to = (s: Stage, seat: number) => { s.act({ kind: 'hold', seat: seat as never, mode: 'all' }, 'raises a hand (hold all)'); for (let i = 0; i < 4 && s.snap?.stack.priority != null && s.snap.stack.priority !== seat; i++) s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass'); };
const elsewhere = (s: Stage, turn: number, seat: number, step: string) => { s.t = { ...s.t, turn, activeSeat: seat, step } as never; s.note(`setup: table put at turn ${turn}, ${s.t.players[seat].name}'s ${step}`); };
/** A trial: answer the open question with exactly these (refused or not), then drop the action. */
const resolveOne = (s: Stage) => { const top = s.snap?.stack.items.at(-1)?.id; for (let i = 0; i < 20 && top && s.snap?.stack.items.some((x) => x.id === top) && !s.crashed; i++) { if (s.snap.pending) { s.replies(); continue; } const pr = s.snap.stack.priority; if (pr == null) break; s.act({ kind: 'pass', seat: pr }, 'pass'); } s.replies(); return s; };

function r025(withTry: boolean) {
    const s = new Stage(withTry ? 'R5-025' : 'R5-025b (the same scene again, leaving out the first try at Llanowar Elves)', [{ battlefield: ['Augur of Autumn', 'Lieutenant Nyota Uhura', 'Lab Elf', 'Island', ...n(3, 'Forest')], library: ['Swamp', 'Llanowar Elves', 'Island', ...n(5, 'Forest')] }, { library: ['Mountain', 'Giant Growth', 'Lightning Bolt', 'Plains', 'Island'] }], { turn: 8 });
    order(s); noAttack(s);
    const sw = s.findAny('Swamp', 0, 'library'), el = s.findAny('Llanowar Elves', 0, 'library'), au = bf(s, 'Augur of Autumn'), uh = bf(s, 'Lieutenant Nyota Uhura');
    acts(s, { kind: 'play_land', seat: 0, iid: sw }, 'plays Swamp from the top of the library'); s.show('Swamp'); lib(s, 0, 3);
    if (withTry) { s.note('try Llanowar Elves'); offered(s, el); s.put(el, 0, {}, { from: 'library', pay: ['Forest'] }); s.show('after the try'); s.note(`Elves in ${s.zoneOf(el)}; stack: ${s.snap?.stack.items.map((i) => i.source.name).join(', ') || 'empty'}`); if (s.zoneOf(el) !== 'library') { s.note('RUNNER: the first try was accepted (not refused); the rest of the play is in R5-025b'); return; } }
    s.abilities('Lieutenant Nyota Uhura');
    s.will(/for Lieutenant|Lieutenant Nyota Uhura —.*target|choose a target for Lieutenant/i, (q) => { s.note(`target question: ${q.text} ${q.among.map((i) => s.label(i)).join(', ')}`); return ['p1']; }, 0);
    s.use(uh, idx(s, uh), 0, { pay: ['Island', 'Swamp', ...n(2, 'Forest')] }); s.show('Uhura activated');
    s.will(/cast|free|without paying/i, (q) => { const names = (q.among ?? q.cards ?? []).map((i) => s.label(i)); s.note(`free-cast question ${q.kind}: ${q.text} offers ${JSON.stringify(q.options ?? names)} min ${q.min} max ${q.max}`); return q.kind === 'may' ? true : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /Giant Growth/.test(o))) : [q.among[names.indexOf('Giant Growth')]].filter(Boolean); }, 0, true);
    s.will(/Giant Growth.*target|target creature/i, pick(s, 'Augur of Autumn'), 0);
    resolveOne(s); s.show('Uhura ability resolved'); exz(s); lib(s, 1, 5); libBottom(s, 1, 3); resolveOne(s); s.show('Giant Growth resolved'); chars(s, au); gy(s); exz(s);
    s.put(el, 0, {}, { from: 'library', pay: ['Forest'] }); s.show('Elves cast'); resolveOne(s); s.settle(); s.show('Elves resolved'); zone(s, 'graveyard', 1);
  }
function r017(withTry: boolean) {
    const s = new Stage(withTry ? 'R5-017' : 'R5-017b (the same scene again, leaving out the try against the Bolt)', [{ battlefield: ['Lab Dragon', 'Lab Bear'], hand: ['Not of This World'] }, { battlefield: ['Mountain', ...n(3, 'Forest'), 'Plains'], hand: ['Lightning Bolt', 'Beast Within', 'Swords to Plowshares'] }], { turn: 9 });
    order(s); noAttack(s);
    const dr = bf(s, 'Lab Dragon'), bear = bf(s, 'Lab Bear'), no = s.findAny('Not of This World', 0);
    s.setup({ type: 'counter', seat: 0, iid: dr, kind: '+1/+1', delta: 2 }); chars(s, dr);
    elsewhere(s, 9, 1, 'main1');
    give(s, 1); lower(s, 1);
    s.will(/target/i, pick(s, 'Lab Bear'), 1); s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); give(s, 0); prio(s);
    s.note(`Not of This World cost line now: ${s.cost(no, 0)?.lines.join(' ')}`);
    if (withTry) { s.will(/target/i, pick(s, 'Lightning Bolt'), 0); s.put(no, 0, {}, { pay: [] });
    if (s.snap?.pending) s.act({ kind: 'cancel', seat: s.snap.pending.seat }, 'cancels');
    s.show('after the try against Bolt'); s.note(`Not of This World is in ${s.zoneOf(no)}; stack: ${s.snap?.stack.items.map((i) => i.source.name).join(', ')}`); if (s.snap?.stack.items.some((i) => i.source.name === 'Not of This World')) { s.note('RUNNER: the try was accepted with nothing paid (a "pay it by hand" note), not refused; the rest of the play is in R5-017b'); resolveOne(s); s.show('after it resolved'); return; } }
    resolveOne(s); s.show('Bolt resolved'); gy(s);
    lower(s, 0); s.rules = s.rules.filter((r) => !/target/i.test(String(r.when)));
    give(s, 1); lower(s, 1);
    s.will(/target/i, pick(s, 'Lab Dragon'), 1); s.put('Beast Within', 1, {}, { pay: n(3, 'Forest') }); s.show('Beast Within cast'); give(s, 0); prio(s);
    s.note(`cost line: ${s.cost(no, 0)?.lines.join(' ')}`);
    s.will(/target/i, pick(s, 'Beast Within'), 0); s.put(no, 0, {}, { pay: [] }); s.show('Not of This World cast'); s.note(`stack: ${JSON.stringify(s.snap?.stack.items.map((i) => ({ name: i.source.name, targets: i.targets })))}`);
    lower(s, 0); give(s, 1); prio(s);
    s.will(/target/i, pick(s, 'Lab Dragon'), 1); s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); lower(s, 1);
    resolveOne(s); s.show('Swords resolved'); lives(s); s.settle(); s.show('stack empty'); gy(s); exz(s); lives(s);
  }

play({
  'R5-001': () => {
    const s = new Stage('R5-001', [{ battlefield: ['Cid, Freeflier Pilot', ...n(6, 'Plains'), ...n(2, 'Mountain')], hand: ['Elegant Parlor', 'Ugin, the Ineffable'], library: ['Lightning Greaves', ...n(6, 'Island')] }, { battlefield: ['Llanowar Elves'] }], { turn: 8 });
    order(s); noAttack(s);
    s.will(/surveil|graveyard|top of/i, { away: ['Lightning Greaves'] }, 0);
    s.land('Elegant Parlor'); s.show('Parlor played'); chars(s, bf(s, 'Elegant Parlor')); s.settle(); s.show('surveil resolved'); zone(s, 'graveyard'); lib(s);
    s.put('Ugin, the Ineffable', 0, {}, { pay: [...n(5, 'Plains'), 'Mountain'] }); s.show('Ugin cast'); s.settle(); s.show('Ugin resolved'); chars(s, bf(s, 'Ugin, the Ineffable'));
    const cid = bf(s, 'Cid, Freeflier Pilot'); s.abilities('Cid, Freeflier Pilot');
    const gr = s.findAny('Lightning Greaves', 0, 'graveyard');
    s.will(/target/i, [gr], 0);
    s.use(cid, idx(s, cid), 0, { pay: ['Plains', 'Mountain'] }); s.show('Cid activated'); s.settle(); s.show('resolved'); zone(s, 'hand'); zone(s, 'graveyard');
    s.note(`cost line for Greaves: ${s.cost(s.findAny('Lightning Greaves', 0), 0)?.lines.join(' ')}`);
    s.put('Lightning Greaves', 0, {}, { pay: [] }); s.show('Greaves cast'); s.settle(); s.show('Greaves resolved');
    const g = bf(s, 'Lightning Greaves'); s.abilities('Lightning Greaves');
    s.will(/target|equip/i, [cid], 0);
    s.use(g, kw(s, g, 'equip'), 0, { pay: [] }); s.settle(); s.show('equipped'); chars(s, cid);
    const ug = bf(s, 'Ugin, the Ineffable'); s.abilities('Ugin, the Ineffable');
    s.will(/target/i, pick(s, 'Llanowar Elves'), 0);
    const i3 = idx(s, ug, (a) => a.kind === 'activated' && /-3|−3/.test(JSON.stringify(a.costs)));
    s.note(`ability index for -3: ${i3}`);
    s.use(ug, i3, 0, { pay: [] }); s.show('-3 activated'); s.settle(); s.show('-3 resolved'); gy(s); chars(s, ug);
  },
  'R5-002': () => {
    const s = new Stage('R5-002', [{ battlefield: ['Grenzo, Havoc Raiser', ...n(2, 'Mountain'), ...n(3, 'Swamp')], hand: n(2, 'Lightning Bolt') }, { battlefield: ['Lab Bear'], library: ["Chandra's Incinerator"] }], { turn: 8 });
    order(s); noBlock(s, 1);
    s.setup({ type: 'tap', seat: 1, iids: s.all('Lab Bear', 1), tapped: true });
    s.will(/mode|choose/i, (q) => { s.note(`mode question ${q.kind}: ${JSON.stringify(q.options)}`); if (q.kind !== 'choose_modes' && q.kind !== 'choose_option') return []; const k = q.options.findIndex((o) => /exile/i.test(o)); return q.kind === 'choose_modes' ? [String(k)] : k; }, 0);
    s.attack(['Grenzo, Havoc Raiser']); s.show('attack'); s.block([]); adv(s, 'main2'); s.show('after combat damage (trigger)'); lives(s); hold(s, 0); hold(s, 1); resolveOne(s); s.show('trigger resolved'); exz(s); lives(s); prio(s);
    const inc = s.t.players[1].zones.exile.find((i) => s.name(i) === "Chandra's Incinerator");
    if (inc) { s.note(`Incinerator exile: faceDown ${!!s.t.cards[inc].faceDown}, owner ${s.t.players[s.t.cards[inc].owner].name}`); s.note(`try to cast it now (step ${s.t.step})`); s.put(inc, 0, {}, { from: 'exile', pay: n(3, 'Swamp') }); s.show('after the combat-time try'); }
    else s.note('(Incinerator is not in exile)');
    lower(s, 0); lower(s, 1);
    if (s.t.step !== 'main2') adv(s, 'main2'); s.show('main 2'); prio(s);
    s.will(/target/i, ['p1'], 0);
    s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.settle(); s.show('Bolt 1 resolved'); lives(s);
    if (inc) { s.note(`cost line: ${s.cost(inc, 0)?.lines.join(' ')}`); s.put(inc, 0, {}, { from: 'exile', pay: n(3, 'Swamp') }); s.show('Incinerator cast'); s.settle(); s.show('Incinerator resolved'); chars(s, inc); }
    const bear = s.all('Lab Bear', 1)[0];
    s.will(/target/i, ['p1'], 0); s.will(/target/i, pick(s, 'Lab Bear'), 0);
    s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.show('Bolt 2 cast'); s.resolveTop(); s.show('Bolt 2 resolved, trigger'); s.settle(); s.show('trigger resolved'); lives(s); gy(s); if (inc) chars(s, inc);
  },
  'R5-003': () => {
    const s = new Stage('R5-003', [{ battlefield: [...n(5, 'Mountain'), ...n(3, 'Forest')], hand: ['Forest'], graveyard: ['Throes of Chaos'], library: ['Mountain', 'Solemn Simulacrum', 'Up the Beanstalk', 'Swamp', 'Sol Ring', ...n(20, 'Forest')] }, {}, {}], { turn: 8 });
    order(s); noAttack(s);
    const th = s.findAny('Throes of Chaos', 0);
    alts(s, th);
    s.will(/discard/i, pick(s, 'Forest'), 0);
    s.note(`cost line: ${s.cost(th, 0, { alt: 'retrace' })?.lines.join(' ')}`);
    s.put(th, 0, { alt: 'retrace' }, { from: 'graveyard', pay: ['Mountain', ...n(3, 'Forest')] }); s.show('Throes cast (cascade trigger)');
    s.will(/cast|cascade|free/i, (q) => { s.note(`cascade question ${q.kind} "${q.text}" among ${JSON.stringify((q.among ?? q.cards ?? q.options ?? []).map((i) => s.label(i)))}`); return q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : q.among.slice(0, 1); }, 0, true);
    s.resolveTop(); s.show('cascade resolved'); lib(s, 0, 4); libBottom(s); exz(s);
    s.resolveTop(); s.show('next top resolved'); zone(s, 'hand'); s.resolveTop(); s.show('next top resolved'); zone(s, 'hand'); s.resolveTop(); s.show('next'); s.settle(); s.show('stack empty'); zone(s, 'hand'); gy(s);
    s.will(/discard/i, pick(s, 'Swamp'), 0);
    s.put(th, 0, { alt: 'retrace' }, { from: 'graveyard', pay: n(4, 'Mountain') }); s.show('Throes cast again'); s.resolveTop(); s.show('cascade resolved'); lib(s, 0, 4); libBottom(s); exz(s); s.resolveTop(); s.show('next top resolved'); s.settle(); s.show('all resolved'); zone(s, 'hand'); gy(s); exz(s);
  },
  'R5-004': () => {
    const s = new Stage('R5-004', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Myth Unbound', ...n(3, 'Forest'), 'Swamp'], library: ['Temple of Malady', 'Island', 'Mountain', ...n(6, 'Forest')] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 8 });
    order(s); noAttack(s);
    const sk = s.findAny('Skullbriar, the Walking Grave', 0);
    s.setup({ type: 'move', seat: 0, iids: [sk], to: 'battlefield' });
    s.setup({ type: 'commander_casts', seat: 0, defId: s.t.cards[sk].defId, delta: 1 });
    s.note(`times cast from the command zone on record: ${JSON.stringify(s.t.players[0].commanderCasts)}`); chars(s, sk);
    give(s, 1); prio(s);
    s.will(/target/i, pick(s, 'Skullbriar, the Walking Grave'), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast');
    s.will(/command zone/i, (q) => { s.note(`asked of ${s.t.players[s.snap!.pending!.seat].name} (${q.kind}): ${q.text}; Skullbriar is in ${s.zoneOf(sk)} now`); return true; }, 0);
    lower(s, 1); s.resolveTop(); s.show('Swords resolved'); lives(s); zone(s, 'command'); zone(s, 'exile'); zone(s, 'hand'); s.settle(); s.show('trigger resolved'); zone(s, 'hand');
    s.will(/scry|bottom|top of/i, { away: ['Island'] }, 0);
    s.land('Temple of Malady'); s.show('Temple played'); chars(s, bf(s, 'Temple of Malady')); s.settle(); s.show('scry resolved'); lib(s); libBottom(s); lives(s);
    s.note(`cost line: ${s.cost(sk, 0)?.lines.join(' ')}`);
    s.put(sk, 0, {}, { from: 'command', pay: [...n(3, 'Forest'), 'Swamp'] }); s.settle(); s.show('Skullbriar cast and resolved'); chars(s, sk); zone(s, 'command');
  },
  'R5-005': () => {
    const s = new Stage('R5-005', [{ battlefield: ['Lab Dragon', ...n(6, 'Forest')], hand: ['The Great Henge', 'Realmwalker'], library: ['Forest', 'Llanowar Elves', 'Island', 'Plains'] }, {}], { turn: 8 });
    order(s); noAttack(s); lives(s);
    s.note(`cost line: ${s.cost(s.findAny('The Great Henge', 0), 0)?.lines.join(' ')}`);
    s.put('The Great Henge', 0, {}, { pay: n(4, 'Forest') }); s.settle(); s.show('Henge resolved');
    const h = bf(s, 'The Great Henge'); s.use(h, manaIdx(s, h), 0, { pay: 'self' }); s.show('Henge tapped'); lives(s); floating(s);
    s.will(/creature type/i, (q) => { s.note(`type question (${q.kind}) to ${s.t.players[s.snap!.pending!.seat].name}: ${q.text}; stack now: ${s.snap?.stack.items.map((i) => i.source.name).join(' | ')}; Realmwalker is in ${s.zoneOf(s.findAny('Realmwalker', 0))}`); return q.kind === 'choose_option' ? Math.max(0, q.options.indexOf('Elf')) : ['Elf']; }, 0);
    s.put('Realmwalker', 0, {}, { pay: ['Forest'] }); s.show('Realmwalker cast'); floating(s); s.resolveTop(); s.show('Realmwalker resolved (trigger on stack)'); s.settle(); s.show('trigger resolved'); chars(s, bf(s, 'Realmwalker')); zone(s, 'hand'); lib(s);
    s.put('Llanowar Elves', 0, {}, { from: 'library', pay: ['Forest'] }); s.show('Elves cast from library'); s.resolveTop(); s.show('Elves resolved'); s.settle(); s.show('trigger resolved'); chars(s, bf(s, 'Llanowar Elves')); zone(s, 'hand'); lib(s); lives(s);
  },
  'R5-006': () => {
    const s = new Stage('R5-006', [{ command: ['Hearthhull, the Worldseed'], battlefield: ['Szarel, Genesis Shepherd', 'Tannuk, Memorial Ensign', 'Swamp', ...n(3, 'Mountain'), ...n(3, 'Forest')], library: ['Island', 'Plains', 'Swamp', ...n(6, 'Forest')] }, {}], { turn: 8 });
    order(s); noAttack(s);
    const hh = s.findAny('Hearthhull, the Worldseed', 0);
    s.setup({ type: 'commander_casts', seat: 0, defId: s.t.cards[hh].defId, delta: 1 });
    s.note(`cost line: ${s.cost(hh, 0)?.lines.join(' ')}`);
    s.put(hh, 0, {}, { from: 'command', pay: ['Swamp', ...n(2, 'Mountain'), ...n(3, 'Forest')] }); s.settle(); s.show('Hearthhull resolved'); chars(s, hh); s.abilities('Hearthhull, the Worldseed');
    s.will(/station|tap/i, pick(s, 'Szarel, Genesis Shepherd'), 0);
    s.use(hh, stationIdx(s, hh), 0, { pay: [] }); s.show('station activated'); s.settle(); s.show('station resolved'); chars(s, hh);
    const i2 = idx(s, hh, (a) => a.kind === 'activated' && !a.keyword && /sacrifice/i.test(JSON.stringify(a.costs))); s.note(`2+ ability index ${i2}`);
    const forest = s.all('Forest')[0];
    s.will(/sacrifice/i, (q) => { s.note(`sacrifice offered: ${q.among.map((i) => `${s.name(i)}${s.t.cards[i].tapped ? ' (tapped)' : ''}`).join(', ')}`); return [forest]; }, 0);
    s.will(/target/i, pick(s, 'Tannuk, Memorial Ensign'), 0);
    s.use(hh, i2, 0, { pay: ['Mountain'] }); s.show('2+ ability activated'); s.resolveTop(); s.show('top resolved'); chars(s, bf(s, 'Tannuk, Memorial Ensign')); lives(s); s.settle(); s.show('all resolved'); lives(s); zone(s, 'hand'); zone(s, 'graveyard');
    s.note('play the Forest from the graveyard'); acts(s, { kind: 'play_land', seat: 0, iid: forest }, 'plays Forest from graveyard'); s.show('Forest played'); s.note(`Forest tapped? ${!!s.t.cards[forest].tapped}, zone ${s.zoneOf(forest)}`); s.settle(); s.show('Tannuk trigger resolved'); lives(s); zone(s, 'hand');
    s.land('Island'); s.settle(); s.show('Island and trigger'); lives(s); zone(s, 'hand');
    s.land('Plains'); s.show('after trying Plains'); zone(s, 'hand');
  },
  'R5-007': () => {
    const s = new Stage('R5-007', [{ battlefield: ['Goldspan Dragon', ...n(5, 'Mountain')], exile: ['Haunting Voyage'], graveyard: ['Terror of the Peaks', 'Lab Dragon', 'Lab Dragon'] }, {}], { turn: 8 });
    order(s); noBlock(s, 1); deals(s);
    const hv = ex(s, 'Haunting Voyage');
    s.setup({ type: 'move', seat: 0, iids: [hv], to: 'hand' }); s.setup({ type: 'move', seat: 0, iids: [hv], to: 'exile', faceDown: true } as never); s.setup({ type: 'choose', seat: 0, iid: hv, key: 'foretoldTurn', value: '6' });
    s.note(`Voyage: zone ${s.zoneOf(hv)} faceDown ${!!s.t.cards[hv].faceDown}`);
    s.attack(['Goldspan Dragon']); s.show('attack, trigger'); s.resolveTop(); s.show('trigger resolved'); dmg(s); main2(s); s.show('main 2'); lives(s); prio(s);
    const tr = bf(s, 'Treasure'); if (tr) s.abilities('Treasure');
    s.note(`cost line: ${s.cost(hv, 0, { alt: 'foretell' })?.lines.join(' ')}`);
    if (tr) { const gr = withGrantedAbilities({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, tr, s.behaviourOf(s.t.cards[tr].defId)); s.note(`Treasure abilities with what others give it: ${JSON.stringify(gr?.faces[0].abilities).slice(0, 900)}`); const list = gr!.faces[0].abilities; const two = list.findIndex((a: any) => a.kind === 'activated' && a.effects?.[0]?.amount === 2); s.use(tr, two < 0 ? 0 : two, 0, { pay: 'self', color: 'B' }); s.show('Treasure sacrificed for B'); floating(s); }
    s.put(hv, 0, { alt: 'foretell' }, { from: 'exile', pay: n(5, 'Mountain') }); s.show('Voyage cast');
    s.note(`stack mana value of Voyage: ${JSON.stringify(s.snap?.stack.items.map((i) => ({ n: i.source.name, cast: i.cast })))}`);
    s.will(/creature type|type/i, (q) => { s.note(`type question: ${q.text}`); return q.kind === 'choose_option' ? Math.max(0, q.options.indexOf('Dragon')) : ['Dragon']; }, 0);
    s.will(/target/i, ['p1'], 0, true);
    s.resolveTop(); s.show('Voyage resolved'); gy(s); s.settle(); s.show('all resolved'); lives(s);
  },
  'R5-008': () => {
    const s = new Stage('R5-008', [{ battlefield: ['The Earth Crystal', 'Lab Bear', ...n(6, 'Forest'), 'Plains', 'Island', 'Swamp', 'Mountain'], hand: ['Survey Mechan'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 11 });
    order(s); noAttack(s); lives(s);
    s.note(`cost line: ${s.cost(s.findAny('Survey Mechan', 0), 0)?.lines.join(' ')}`);
    s.put('Survey Mechan', 0, {}, { pay: ['Plains', 'Island', 'Swamp', 'Mountain'] }); s.settle(); s.show('Mechan resolved');
    const cr = bf(s, 'The Earth Crystal'), bear = bf(s, 'Lab Bear'), me = bf(s, 'Survey Mechan'); chars(s, me); s.abilities('The Earth Crystal'); s.abilities('Survey Mechan');
    const k = idx(s, cr, (a) => a.kind === 'activated');
    s.note('first try: split 2 and 0');
    s.will(/target/i, pick(s, 'Lab Bear', 'Survey Mechan'), 0);
    s.will(/divide|distribut|counter/i, { divide: [2, 0] }, 0);
    s.use(cr, k, 0, { pay: n(6, 'Forest') });
    if (s.snap?.pending) { s.note('the question is still open'); s.act({ kind: 'cancel', seat: s.snap.pending.seat }, 'cancels'); }
    s.show('after the 2/0 try');
    if (!s.snap?.stack.items.length) { s.will(/target/i, pick(s, 'Lab Bear', 'Survey Mechan'), 0); s.will(/divide|distribut|counter/i, { divide: [1, 1] }, 0); s.use(cr, k, 0, { pay: n(6, 'Forest') }); }
    s.show('ability on the stack'); s.note(`stack: ${JSON.stringify(s.snap?.stack.items.map((i) => ({ t: i.text, targets: i.targets, divide: (i as any).divide ?? (i as any).division })))}`);
    give(s, 1);
    s.will(/target/i, (q) => { s.note(`Opp's Swords legal targets: ${q.among.map((i) => `${s.name(i)}(${s.t.players[s.t.cards[i].controller].name})`).join(', ')}`); return [bear]; }, 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); lower(s, 1); s.resolveTop(); s.show('Swords resolved'); lives(s); exz(s); s.settle(); s.show('ability resolved'); chars(s, me); zone(s, 'exile');
    s.note(`Mechan ability now: index ${idx(s, me)}; try to activate`);
    s.use(me, idx(s, me), 0, { pay: [] }); s.show('after trying Mechan');
  },
  'R5-009': () => {
    const s = new Stage('R5-009', [{ battlefield: ['Lab Dragon', 'Lab Dragon', 'Plains'], hand: ["Sephara, Sky's Blade", 'Terror of the Peaks', 'Ancient Brass Dragon'] }, { battlefield: n(3, 'Forest'), hand: ['Beast Within'] }], { turn: 8 });
    order(s); noAttack(s);
    s.note('setup: Ancient Brass Dragon is put onto the battlefield by hand (so it counts as arrived this turn), Terror of the Peaks after it as a permanent of an earlier turn');
    const br = s.findAny('Ancient Brass Dragon', 0), te = s.findAny('Terror of the Peaks', 0);
    s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [br], to: 'battlefield' }] }, 'by hand: Ancient Brass Dragon arrives');
    s.setup({ type: 'move', seat: 0, iids: [te], to: 'battlefield' }); s.settle(); chars(s, br); chars(s, te);
    const sp = s.findAny("Sephara, Sky's Blade", 0); alts(s, sp);
    s.will(/tap/i, pick(s, 'Terror of the Peaks', 'Ancient Brass Dragon', 'Lab Dragon', 'Lab Dragon'), 0);
    s.put(sp, 0, { alt: 'other' }, { pay: ['Plains'] }); s.show('Sephara cast');
    s.will(/target/i, ['p1'], 0);
    s.resolveTop(); s.show('Sephara resolved, Terror trigger'); s.settle(); s.show('trigger resolved'); lives(s); chars(s, br); chars(s, te);
    give(s, 1);
    s.will(/target/i, pick(s, 'Ancient Brass Dragon'), 1);
    s.note(`Beast Within cost line: ${s.cost(s.findAny('Beast Within', 1), 1)?.lines.join(' ')}`);
    s.put('Beast Within', 1, {}, { pay: n(3, 'Forest') }); s.show('Beast Within cast'); lives(s); lower(s, 1);
    s.will(/target/i, ['p1'], 0);
    s.resolveTop(); s.show('Beast Within resolved'); lives(s); s.settle(); s.show('Terror trigger resolved'); lives(s); chars(s, br); gy(s);
  },
  'R5-010': () => {
    const s = new Stage('R5-010', [{ battlefield: ['Goreclaw, Terror of Qal Sisma', ...n(3, 'Mountain'), ...n(2, 'Forest')], hand: ['Etali, Primal Conqueror'], library: ['Forest', 'Lightning Bolt'] }, { library: ['Llanowar Elves'] }, { library: ['Sol Ring'] }, { library: ['Swamp', 'Island', 'Swords to Plowshares'] }], { turn: 8 });
    order(s); noBlock(s, 1); deals(s);
    const et = s.findAny('Etali, Primal Conqueror', 0);
    s.note(`cost line: ${s.cost(et, 0)?.lines.join(' ')}`);
    s.put(et, 0, {}, { pay: [...n(3, 'Mountain'), ...n(2, 'Forest')] }); s.resolveTop(); s.show('Etali resolved, trigger');
    let k = 0; const want = ['Lightning Bolt', 'Llanowar Elves', 'Sol Ring'];
    s.will(/./, (q) => { const who = s.t.players[s.snap!.pending!.seat].name; const names = (q.among ?? q.cards ?? []).map((i) => s.label(i)); s.note(`question to ${who} (${q.kind}) "${q.text}" ${JSON.stringify(q.options ?? names)}; stack: ${s.snap?.stack.items.map((i) => i.source.name).join(' | ')}`);
      if (/target/i.test(q.text)) return ['p1'];
      if (q.kind === 'may') return !/Swords/.test(q.text);
      if (q.kind === 'choose_objects' && q.max > 1) { const got = want.filter((w) => names.includes(w)).map((w) => q.among[names.indexOf(w)]); want.length = 0; return got; }
      if (q.kind === 'choose_objects' || q.kind === 'search') { const nm = want.find((w) => names.includes(w)); if (nm) { want.splice(want.indexOf(nm), 1); return [q.among[names.indexOf(nm)]]; } return []; }
      if (q.kind === 'choose_option') { const i = q.options.findIndex((o) => want[0] && o.includes(want[0])); if (i >= 0) { want.shift(); return i; } const no = q.options.findIndex((o) => /done|none|no\b|stop/i.test(o)); return Math.max(0, no); }
      s.note('UNEXPECTED QUESTION'); return true; }, 0, true);
    s.resolveTop(); s.show('Etali trigger resolved'); exz(s); prio(s);
    s.resolveTop(); s.show('one resolved'); s.resolveTop(); s.show('one resolved'); s.resolveTop(); s.show('one resolved'); s.settle(); s.show('stack empty'); lives(s); exz(s);
    s.rules = s.rules.filter((r) => String(r.when) !== '/./');
    for (const nm of ['Llanowar Elves', 'Sol Ring']) { const i = bf(s, nm); if (i) s.note(`${nm}: controller ${s.t.players[s.t.cards[i].controller].name}, owner ${s.t.players[s.t.cards[i].owner].name}`); }
    const sw = s.t.players[3].zones.exile.find((i) => s.name(i) === 'Swords to Plowshares');
    if (sw) { s.note('try to cast Swords from Dani\'s exile'); s.put(sw, 0, {}, { from: 'exile', pay: [] }); }
    s.attack(['Goreclaw, Terror of Qal Sisma']); s.show('attack'); s.resolveTop(); s.show('Goreclaw trigger resolved'); all(s); dmg(s); s.settle(); s.show('after damage'); lives(s);
  },
  'R5-011': () => {
    const s = new Stage('R5-011', [{ battlefield: ['The Queen of Dale', "Caretaker's Talent", ...n(4, 'Plains')], hand: ['Bennie Bracks, Zoologist', 'Lab Relic'], library: n(8, 'Island') }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }], { turn: 8 });
    order(s); noAttack(s);
    const q = bf(s, 'The Queen of Dale'), ct = bf(s, "Caretaker's Talent"), be = s.findAny('Bennie Bracks, Zoologist', 0);
    s.will(/convoke/i, (qq) => { s.note(`convoke offered: ${qq.among.map((i) => s.name(i)).join(', ')}`); return [q]; }, 0);
    s.note(`cost line: ${s.cost(be, 0)?.lines.join(' ')}`);
    s.act({ kind: 'cast', seat: 0, iid: be, pay: { sources: s.sources(n(3, 'Plains'), 0) } }, 'casts Bennie Bracks, 3 Plains, convoke the Queen'); s.replies(); s.show('Bennie cast'); chars(s, q);
    give(s, 1);
    s.will(/target/i, pick(s, 'The Queen of Dale'), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); lower(s, 1);
    s.will(/discard/i, pick(s, 'Lab Relic'), 0);
    s.resolveTop(); s.show('top resolved'); zone(s, 'hand'); zone(s, 'graveyard');
    s.resolveTop(); s.show('top resolved'); zone(s, 'hand'); s.resolveTop(); s.show('top resolved'); zone(s, 'graveyard'); s.resolveTop(); s.show('top resolved'); s.settle(); s.show('stack empty'); all(s); zone(s, 'hand');
    s.abilities("Caretaker's Talent");
    const l2 = idx(s, ct, (a) => a.kind === 'activated');
    s.will(/target/i, pick(s, 'Human Soldier'), 0);
    s.use(ct, l2, 0, { pay: ['Plains'] }); s.show('Level 2 activated'); s.resolveTop(); s.show('level resolved, trigger'); s.settle(); s.show('trigger resolved'); all(s); zone(s, 'hand'); s.note(`Talent: ${JSON.stringify(s.t.cards[ct])}`);
    adv(s, 'end', { attackers: [] }); s.show('end step'); prio(s); s.settle(); s.show('end trigger resolved'); zone(s, 'hand'); all(s);
  },
  'R5-012': () => {
    const s = new Stage('R5-012', [{ battlefield: n(2, 'Plains'), hand: ['Soul Partition'] }, { battlefield: ['Gravecrawler', ...n(4, 'Swamp')] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }], { turn: 8 });
    order(s); noAttack(s);
    elsewhere(s, 8, 1, 'upkeep');
    const gc = bf(s, 'Gravecrawler', 1);
    give(s, 0); prio(s);
    s.will(/target/i, pick(s, 'Gravecrawler'), 0);
    s.put('Soul Partition', 0, {}, { pay: n(2, 'Plains') }); s.show('Partition cast'); hold(s, 1); hold(s, 2); resolveOne(s); s.show('Partition resolved'); exz(s); s.note(`Gravecrawler faceDown ${!!s.t.cards[gc].faceDown}; step ${s.t.step}`);
    s.note(`may play: ${JSON.stringify((s.t as any).rules?.overlay?.mayPlay ?? (s.snap?.overlay as any)?.mayPlay)}`);
    s.note('Opp tries it in the upkeep'); prio(s); give(s, 1); s.put(gc, 1, {}, { from: 'exile', pay: n(3, 'Swamp') }); s.show('after upkeep try');
    lower(s, 0); lower(s, 1); lower(s, 2);
    if (s.t.step !== 'main1') adv(s, 'main1'); s.show("Opp's main"); prio(s);
    offered(s, gc, 0); offered(s, gc, 2); offered(s, gc, 1);
    s.note(`cost line for Opp: ${s.cost(gc, 1)?.lines.join(' ')}`);
    s.put(gc, 1, {}, { from: 'exile', pay: n(3, 'Swamp') }); s.show('Gravecrawler cast from exile'); s.resolveTop(); s.show('resolved');
    s.note('Opp tries to attack with it'); s.note(`Gravecrawler: ${JSON.stringify(s.t.cards[gc])}`);
    const tryA = s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [{ iid: gc, defender: 0 }] }, 'tries to attack with Gravecrawler'); s.note(`attack accepted: ${tryA}`); s.replies(); s.show('after attack try'); prio(s);
    s.note('Opp passes; Cara bolts it'); give(s, 2); s.will(/target/i, pick(s, 'Gravecrawler'), 2); s.put('Lightning Bolt', 2, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); lower(s, 2); resolveOne(s); s.show('Bolt resolved'); zone(s, 'graveyard', 1); zone(s, 'exile', 1);
    prio(s); s.note(`cost line: ${s.cost(gc, 1)?.lines.join(' ')}`); offered(s, gc, 1); s.note('Opp tries to cast it from the graveyard with one untapped Swamp'); s.put(gc, 1, {}, { from: 'graveyard', pay: ['Swamp'] }); s.show('after the graveyard try'); s.note(`Gravecrawler is in ${s.zoneOf(gc)}; Zombies Opp controls besides it: none on the board above`);
  },
  'R5-013': () => {
    const s = new Stage('R5-013', [{ command: ['Arcades, the Strategist'], battlefield: ['Lab Bear', 'Lab Shrine'], hand: ['Fierce Guardianship'] }, { battlefield: [...n(7, 'Island'), 'Plains'], hand: ['Cyclonic Rift', 'Swords to Plowshares'] }], { turn: 9 });
    order(s); noAttack(s);
    const ar = s.findAny('Arcades, the Strategist', 0);
    s.setup({ type: 'move', seat: 0, iids: [ar], to: 'battlefield' }); s.note(`Arcades casts on record: ${JSON.stringify(s.t.players[0].commanderCasts)}`); chars(s, ar);
    elsewhere(s, 9, 1, 'main1');
    const rift = s.findAny('Cyclonic Rift', 1), fg = s.findAny('Fierce Guardianship', 0);
    s.note(`overload cost line: ${s.cost(rift, 1, { alt: 'overload' })?.lines.join(' ')}`);
    give(s, 1); lower(s, 1);
    s.put(rift, 1, { alt: 'overload' }, { pay: n(7, 'Island') }); s.show('Rift cast'); s.note(`stack: ${JSON.stringify(s.snap?.stack.items.map((i) => ({ name: i.source.name, targets: i.targets, cast: i.cast })))}`);
    give(s, 0); prio(s);
    alts(s, fg);
    s.will(/target/i, pick(s, 'Cyclonic Rift'), 0);
    s.put(fg, 0, { alt: 'other' }, { pay: [] }); s.show('Guardianship cast');
    lower(s, 0); give(s, 1); prio(s);
    s.will(/target/i, pick(s, 'Arcades, the Strategist'), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); lower(s, 1);
    s.will(/command zone/i, (q) => { s.note(`asked of ${s.t.players[s.snap!.pending!.seat].name}: ${q.text}`); return true; }, 0);
    hold(s, 0); resolveOne(s); s.show('Swords resolved'); lives(s); zone(s, 'command'); zone(s, 'exile');
    resolveOne(s); s.show('Guardianship resolved'); gy(s); lower(s, 0); s.settle(); s.show('end');
  },
  'R5-014': () => {
    const s = new Stage('R5-014', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Lab Dragon', 'Lab Bear', ...n(7, 'Forest'), ...n(2, 'Swamp')], hand: ["Rishkar's Expertise"], library: ['Myth Unbound', 'Island', 'Plains', 'Mountain', ...n(6, 'Forest')] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }], { turn: 9 });
    order(s); noAttack(s);
    const sk = s.findAny('Skullbriar, the Walking Grave', 0), dr = bf(s, 'Lab Dragon');
    s.setup({ type: 'commander_casts', seat: 0, defId: s.t.cards[sk].defId, delta: 1 });
    const re = s.findAny("Rishkar's Expertise", 0); s.note(`cost line: ${s.cost(re, 0)?.lines.join(' ')}`);
    s.put(re, 0, {}, { pay: n(6, 'Forest') }); s.show('Expertise cast');
    give(s, 1); s.will(/target/i, pick(s, 'Lab Dragon'), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); lower(s, 1); resolveOne(s); s.show('Swords resolved'); lives(s);
    s.will(/cast|free|without paying/i, (q) => { const names = (q.among ?? q.cards ?? []).map((i) => s.label(i)); s.note(`free-cast question ${q.kind}: ${q.text} offers ${JSON.stringify(q.options ?? names)}`); return q.kind === 'may' ? true : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /Myth/.test(o))) : [q.among[names.indexOf('Myth Unbound')]].filter(Boolean); }, 0, true);
    resolveOne(s); s.show('Expertise resolved'); zone(s, 'hand'); zone(s, 'graveyard'); resolveOne(s); s.show('Myth Unbound resolved'); zone(s, 'graveyard');
    s.note(`cost line: ${s.cost(sk, 0)?.lines.join(' ')}`);
    s.put(sk, 0, {}, { from: 'command', pay: ['Forest', 'Swamp', 'Swamp'] }); resolveOne(s); s.show('Skullbriar resolved'); chars(s, sk);
    give(s, 2); s.will(/target/i, pick(s, 'Skullbriar, the Walking Grave'), 2);
    s.put('Lightning Bolt', 2, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); lower(s, 2);
    s.will(/command zone/i, (q) => { s.note(`asked of ${s.t.players[s.snap!.pending!.seat].name}: ${q.text}`); return true; }, 0);
    resolveOne(s); s.show('Bolt resolved'); zone(s, 'command'); zone(s, 'graveyard'); s.settle(); s.show('Myth trigger resolved'); zone(s, 'hand'); lives(s);
  },
  'R5-015': () => {
    const s = new Stage('R5-015', [{ battlefield: ['Lab Dragon', 'Lab Dragon', 'Lab Bear', 'Plains'], hand: ["Sephara, Sky's Blade", 'Lab Dragon', 'Lab Dragon'] }, { battlefield: [...n(2, 'Mountain'), 'Plains'], hand: ['Lightning Bolt', 'Lightning Bolt', 'Swords to Plowshares'] }], { turn: 8 });
    order(s); noAttack(s);
    const [c, d] = s.all('Lab Dragon', 0, 'hand');
    s.note('setup: Dragons C and D are put onto the battlefield by hand, so they count as arrived this turn');
    s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [c, d], to: 'battlefield' }] }, 'by hand: C and D arrive'); s.settle();
    const [a, b] = s.all('Lab Dragon'); const bear = bf(s, 'Lab Bear');
    const tag = () => s.note(`A=${a} B=${b} C=${c} D=${d}: ${[['A', a], ['B', b], ['C', c], ['D', d]].map(([k, i]) => `${k} ${s.zoneOf(i)}${s.t.cards[i].tapped ? ' T' : ''} damage ${s.snap?.overlay.damage?.[i] ?? 0} enteredThisTurn ${s.chars(i)?.enteredThisTurn} keywords ${s.zoneOf(i) === 'battlefield' ? s.chars(i)?.keywords.join('+') : '-'}`).join('; ')}`);
    tag();
    const sp = s.findAny("Sephara, Sky's Blade", 0); alts(s, sp);
    s.note('try Lab Bear in place of a Dragon: the raw answer [A, B, C, Bear] is queued for any "tap" question');
    s.will(/tap/i, (q) => { s.note(`tap question: ${q.text} offers ${q.among.map((i) => `${s.name(i)} ${i}`).join(', ')}`); return [a, b, c, d]; }, 0);
    s.put(sp, 0, { alt: 'other' }, { pay: ['Plains'] });
    if (!s.rules.some((r) => r.used && String(r.when) === '/tap/i')) s.note('RUNNER: no question about which creatures to tap was asked (exactly four untapped flyers were on the board), so Lab Bear could not be tried; the board below shows what was tapped');
    s.show('Sephara cast'); s.note(`stack: ${JSON.stringify(s.snap?.stack.items.map((i) => ({ name: i.source.name, cast: i.cast })))}`); resolveOne(s); s.show('Sephara resolved'); chars(s, sp); tag();
    for (let k = 1; k <= 2; k++) { give(s, 1); s.will(/target/i, [a], 1); s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show(`Bolt ${k} cast`); lower(s, 1); resolveOne(s); s.show(`Bolt ${k} resolved`); tag(); }
    give(s, 1); s.will(/target/i, pick(s, "Sephara, Sky's Blade"), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); lower(s, 1); resolveOne(s); s.show('Swords resolved'); lives(s); tag(); gy(s); exz(s);
  },
  'R5-016': () => {
    const s = new Stage('R5-016', [{ battlefield: ['Nylea, Keen-Eyed', ...n(8, 'Forest')], graveyard: ['Sol Ring', 'Arcane Signet', 'Lightning Greaves', 'Solemn Simulacrum', 'Lightning Bolt'], library: ['The Capitoline Triad'] }, {}, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 9 });
    order(s); noAttack(s);
    const ny = bf(s, 'Nylea, Keen-Eyed'); chars(s, ny); s.abilities('Nylea, Keen-Eyed');
    s.use(ny, idx(s, ny), 0, { pay: n(3, 'Forest') }); s.show('Nylea activated'); resolveOne(s); s.show('resolved'); zone(s, 'hand'); lib(s);
    const tr = s.findAny('The Capitoline Triad', 0); s.note(`cost line: ${s.cost(tr, 0)?.lines.join(' ')}`);
    s.put(tr, 0, {}, { pay: n(5, 'Forest') }); resolveOne(s); s.show('Triad resolved'); chars(s, tr); s.abilities('The Capitoline Triad');
    s.note('try to activate the Triad ability, exiling the whole graveyard');
    s.will(/exile|choose/i, (q) => { s.note(`question ${q.kind}: ${q.text} offers ${(q.among ?? []).map((i) => s.label(i)).join(', ')}`); return q.among; }, 0);
    s.use(tr, idx(s, tr), 0, { pay: [] }); if (s.snap?.pending) s.act({ kind: 'cancel', seat: s.snap.pending.seat }, 'cancels'); s.show('after the try'); zone(s, 'graveyard'); zone(s, 'exile'); zone(s, 'command');
    s.rules = [];
    give(s, 2); s.will(/target/i, (q) => { s.note(`Swords legal targets: ${q.among.map((i) => s.label(i)).join(', ')}`); return [tr]; }, 2);
    s.put('Swords to Plowshares', 2, {}, { pay: ['Plains'] }); s.show('Swords cast'); lower(s, 2); resolveOne(s); s.show('resolved'); lives(s);
  },
  'R5-017': () => { r017(true); r017(false); },
  'R5-017b': () => r017(false),
  'R5-018': () => {
    const s = new Stage('R5-018', [{ battlefield: ['Odric, Master Tactician', 'Professional Face-Breaker', 'Lab Bear', 'Lab Elf', 'Plains', 'Mountain'], hand: ['Boros Charm'], library: ['Mountain', 'Sol Ring', ...n(6, 'Forest')] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }], { turn: 8 });
    order(s); deals(s);
    const fb = bf(s, 'Professional Face-Breaker'), ob = bf(s, 'Lab Bear', 1), od = bf(s, 'Lab Dragon', 1);
    s.attack(['Odric, Master Tactician', 'Professional Face-Breaker', 'Lab Bear', 'Lab Elf']); s.show('attack, Odric trigger'); hold(s, 0); resolveOne(s); s.show('Odric trigger resolved'); prio(s); chars(s, fb);
    s.note('first try: only Opp\'s Lab Bear blocks Face-Breaker');
    let tries = 0;
    s.will(/block/i, (q) => { s.note(`block question to ${s.t.players[s.snap!.pending!.seat].name} (${q.kind}): ${q.text} ${(q.among ?? []).map((i) => `${s.label(i)}(${s.t.players[s.t.cards[i].controller].name})`).join(', ') || JSON.stringify(q.options)}`); if (q.kind === 'choose_option') return Math.max(0, q.options.findIndex((o) => /Face-Breaker/.test(o))); return tries++ === 0 && q.among?.includes(ob) ? [ob] : []; }, undefined, true);
    adv(s, 'declare_blockers'); s.show('after advancing to blocks'); prio(s);
    if (s.t.step === 'declare_attackers') { s.note('the engine asked no block question: blocks are declared by hand with the advance'); s.act({ kind: 'advance', seat: 0, until: 'declare_blockers', blockers: [{ blocker: ob, attacker: fb }] }, 'You declare: Opp\'s Lab Bear blocks Face-Breaker'); s.replies(); s.show('after the one-blocker try'); }
    if (s.snap?.pending) { s.note('a question is still open after the refused try'); }
    if (s.t.step === 'declare_attackers') { s.rules = s.rules.filter((r) => !/block/i.test(String(r.when))); s.will(/block/i, (q) => { s.note(`block question again to ${s.t.players[s.snap!.pending!.seat].name}: ${q.text}; choosing none`); return []; }, undefined, true); if (s.snap?.pending) s.replies(); if (s.t.step === 'declare_attackers') { s.act({ kind: 'advance', seat: 0, until: 'declare_blockers', blockers: [] }, 'You declare no blocks'); s.replies(); } }
    s.show('blocks'); prio(s);
    const bc = s.findAny('Boros Charm', 0); s.note(`cost line: ${s.cost(bc, 0)?.lines.join(' ')}`);
    s.will(/mode|choose/i, (q) => { s.note(`mode question: ${JSON.stringify(q.options)}`); const k = q.options.findIndex((o) => /double strike/i.test(o)); return q.kind === 'choose_modes' ? [String(k)] : k; }, 0);
    s.will(/target/i, pick(s, 'Professional Face-Breaker'), 0);
    s.put(bc, 0, {}, { pay: ['Plains', 'Mountain'] }); s.show('Charm cast'); resolveOne(s); s.show('Charm resolved'); chars(s, fb); prio(s);
    for (let i = 0; i < 2 && s.t.step === 'declare_blockers' && s.snap?.stack.priority != null; i++) s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass'); s.replies(); s.show('after passing from declare blockers'); lives(s); prio(s);
    s.note(`Treasures: ${perms(s, 'Treasure').length}`);
    resolveOne(s); s.show('first Face-Breaker trigger resolved'); s.note(`Treasures: ${perms(s, 'Treasure').length}`); prio(s);
    const k = idx(s, fb, (a) => a.kind === 'activated');
    s.will(/sacrifice/i, (q) => { s.note(`sacrifice offered: ${q.among.map((i) => s.name(i)).join(', ')}`); return [perms(s, 'Treasure')[0]]; }, 0, true);
    s.use(fb, k, 0, { pay: [] }); s.show('ability activated'); resolveOne(s); s.show('ability resolved'); exz(s); prio(s);
    s.note('try to play the exiled Mountain now'); const mt = () => s.t.players[0].zones.exile.find((i) => s.name(i) === 'Mountain'); if (mt()) acts(s, { kind: 'play_land', seat: 0, iid: mt() }, 'plays Mountain from exile (during combat)');
    lower(s, 0);
    s.act({ kind: 'pass', seat: s.snap!.stack.priority ?? 0 }, 'pass'); s.replies(); s.show('going on'); prio(s); lives(s);
    hold(s, 0); if (s.snap?.stack.items.length) { resolveOne(s); s.show('second Face-Breaker trigger resolved'); } lower(s, 0); s.note(`Treasures: ${perms(s, 'Treasure').length}`);
    main2(s); s.settle(); s.show('main 2'); lives(s); prio(s); s.note(`Treasures: ${perms(s, 'Treasure').length}`);
    const m = mt(); if (m) acts(s, { kind: 'play_land', seat: 0, iid: m }, 'plays Mountain from exile'); s.show('Mountain played');
    s.use(fb, k, 0, { pay: [] }); resolveOne(s); s.show('ability resolved again'); exz(s);
    const so = s.t.players[0].zones.exile.find((i) => s.name(i) === 'Sol Ring');
    if (so) { s.note(`cost line: ${s.cost(so, 0)?.lines.join(' ')}`); s.put(so, 0, {}, { from: 'exile', pay: ['Mountain'] }); s.settle(); s.show('Sol Ring cast from exile'); }
    s.note('did the script ever ask Opp about blocks: see the block question lines above');
  },
  'R5-019': () => {
    const s = new Stage('R5-019', [{ battlefield: [...n(2, 'Plains'), ...n(2, 'Mountain')], hand: ['Exalted Sunborn', 'Ragavan, Nimble Pilferer'] }, { library: ['Sol Ring', 'Island'] }, {}], { turn: 5 });
    order(s, /warp|exile it/i, /dash|return/i); noBlock(s, 1); deals(s);
    const su = s.findAny('Exalted Sunborn', 0), ra = s.findAny('Ragavan, Nimble Pilferer', 0);
    alts(s, su); s.put(su, 0, { alt: 'warp' }, { pay: n(2, 'Plains') }); s.settle(); s.show('Sunborn resolved');
    alts(s, ra); s.put(ra, 0, { alt: 'dash' }, { pay: n(2, 'Mountain') }); s.settle(); s.show('Ragavan resolved'); chars(s, ra); chars(s, su);
    s.note('try to attack with Sunborn too'); const tryA = s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: su, defender: 1 }] }, 'tries to attack with Sunborn'); s.note(`accepted: ${tryA}`);
    s.attack(['Ragavan, Nimble Pilferer']); s.show('Ragavan attacks'); dmg(s); s.show('after damage'); lives(s); hold(s, 0); if (s.snap?.stack.items.length) resolveOne(s); s.show('Ragavan trigger resolved'); exz(s); lib(s, 1); lower(s, 0);
    main2(s); s.show('main 2'); prio(s);
    const sol = s.t.players[1].zones.exile.find((i) => s.name(i) === 'Sol Ring');
    if (sol) { s.note(`cost line: ${s.cost(sol, 0)?.lines.join(' ')}`); const t1 = perms(s, 'Treasure')[0]; s.use(t1, manaIdx(s, t1), 0, { pay: 'self', color: 'R' }); floating(s); s.put(sol, 0, {}, { from: 'exile', pay: [] }); s.settle(); s.show('Sol Ring resolved'); s.note(`Sol Ring controller ${s.t.players[s.t.cards[sol].controller].name}, owner ${s.t.players[s.t.cards[sol].owner].name}`); }
    s.act({ kind: 'advance', seat: 0, until: 'end' }, 'goes to end'); s.replies(); s.show('end step, delayed triggers'); prio(s);
    const stay = () => { const top = s.snap?.stack.items.at(-1)?.id; for (let i = 0; i < 9 && top && s.snap?.stack.items.some((x) => x.id === top); i++) { if (s.snap.pending) { s.replies(); continue; } for (const k of [0, 1, 2]) hold(s, k); const pr = s.snap.stack.priority; if (pr == null) break; s.act({ kind: 'pass', seat: pr }, 'pass'); } };
    for (const k of [0, 1, 2]) hold(s, k); stay(); s.show('first resolved'); stay(); s.show('second resolved'); prio(s); zone(s, 'hand'); zone(s, 'exile'); s.note(`Treasures: ${perms(s, 'Treasure').length}`);
    s.note(`try to cast Sunborn from exile this turn (turn ${s.t.turn}, step ${s.t.step})`); to(s, 0); prio(s); offered(s, su); alts(s, su); s.put(su, 0, {}, { from: 'exile', pay: [] }); for (const k of [0, 1, 2]) lower(s, k);
    nextTurn(s); s.show('next turn'); zone(s, 'exile'); for (let i = 0; i < 3 && s.t.activeSeat !== 0; i++) nextTurn(s); if (s.t.step !== 'main1') adv(s, 'main1');
    s.note(`your later turn: cost line for Sunborn from exile: ${s.cost(su, 0)?.lines.join(' ')}`); alts(s, su); offered(s, su); const t2 = perms(s, 'Treasure')[0]; if (t2) { s.use(t2, manaIdx(s, t2), 0, { pay: 'self', color: 'R' }); floating(s); } s.note('cast it with the 4 lands and the Treasure'); s.put(su, 0, {}, { from: 'exile', pay: [...n(2, 'Plains'), ...n(2, 'Mountain')] }); resolveOne(s); s.show('after casting it'); s.note(`Sol Ring still on the battlefield: ${!!bf(s, 'Sol Ring')}`);
  },
  'R5-020': () => {
    const s = new Stage('R5-020', [{ battlefield: [...n(5, 'Swamp'), ...n(3, 'Forest')], hand: ['Haunting Voyage'], graveyard: ['Realmwalker', 'Lab Bear', 'Lab Dragon'], library: ['Llanowar Elves', 'Lab Bear', 'Forest'] }, {}, {}, {}], { turn: 8 });
    order(s); noAttack(s);
    const hv = s.findAny('Haunting Voyage', 0), elves = s.findAny('Llanowar Elves', 0, 'library'), bear2 = s.findAny('Lab Bear', 0, 'library');
    s.note(`cost line: ${s.cost(hv, 0)?.lines.join(' ')}`);
    s.put(hv, 0, {}, { pay: [...n(5, 'Swamp'), 'Forest'] }); s.show('Voyage cast'); s.note(`stack: ${JSON.stringify(s.snap?.stack.items.map((i) => ({ name: i.source.name, targets: i.targets })))}`);
    let asks = 0;
    s.will(/choose a creature type/i, (q) => { const t = asks++ === 0 ? 'Bear' : 'Elf'; s.note(`type question ${asks} (${q.kind}): ${q.text}; choosing ${t}`); return q.kind === 'choose_option' ? Math.max(0, q.options.indexOf(t)) : [t]; }, 0, true);
    s.will(/return|up to|cards/i, (q) => { const names = (q.among ?? q.cards ?? []).map((i) => s.label(i)); s.note(`return question ${q.kind}: ${q.text} offers ${JSON.stringify(names)} greyed ${JSON.stringify(q.left)}`); return (q.among ?? q.cards).filter((i) => /Realmwalker|Lab Bear/.test(s.label(i))); }, 0, true);
    resolveOne(s); s.show('Voyage resolved'); gy(s); s.settle(); zone(s, 'graveyard'); lib(s, 0, 3);
    s.note(`who may see the top card: top_revealed ${JSON.stringify(s.t.players[0].topRevealed)}`);
    s.put(elves, 0, {}, { from: 'library', pay: ['Forest'] }); resolveOne(s); s.settle(); s.show('Elves resolved'); lib(s, 0, 3);
    s.note('check whether the new top (Lab Bear) is offered'); s.note(`top is Lab Bear: ${s.t.players[0].zones.library[0] === bear2}`); offered(s, elves); offered(s, bear2); s.put(bear2, 0, {}, { from: 'library', pay: ['Forest'] }); s.show('after the try');
  },
  'R5-021': () => {
    const s = new Stage('R5-021', [{ battlefield: ['Terror of the Peaks', 'Lab Bear', ...n(3, 'Forest')], hand: ['Primal Growth'], exile: ['Greater Gargadon'], library: n(8, 'Forest') }, {}], { turn: 8 });
    order(s); noBlock(s, 1); deals(s);
    const gg = ex(s, 'Greater Gargadon'), bear = bf(s, 'Lab Bear');
    s.setup({ type: 'counter', seat: 0, iid: gg, kind: 'time', delta: 2 }); zone(s, 'exile'); s.abilities(gg);
    const pg = s.findAny('Primal Growth', 0); s.note(`cost line: ${s.cost(pg, 0, { kicked: 1 })?.lines.join(' ')}`);
    s.will(/sacrifice/i, (q) => { s.note(`sacrifice offered: ${(q.among ?? []).map((i) => s.name(i)).join(', ')}`); return [bear]; }, 0);
    s.will(/kick/i, true, 0);
    s.put(pg, 0, { kicked: 1 }, { pay: n(3, 'Forest') }); s.show('Primal Growth cast'); zone(s, 'exile');
    const k = idx(s, gg, (a) => a.kind === 'activated' && !a.keyword);
    s.rules = s.rules.filter((r) => !/sacrifice|kick/i.test(String(r.when)));
    s.will(/sacrifice/i, (q) => { s.note(`sacrifice offered: ${q.among.map((i) => `${s.name(i)}${s.t.cards[i].tapped ? ' (tapped)' : ''}`).join(', ')}`); return [q.among.find((i) => s.name(i) === 'Forest')]; }, 0, true);
    s.will(/cast|without paying/i, (q) => { s.note(`cast question ${q.kind}: ${q.text}`); return q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : q.among.slice(0, 1); }, 0, true);
    s.will(/target/i, ['p1'], 0, true);
    s.use(gg, k, 0, { zone: 'exile', pay: [], hold: false }); s.show('first activation'); s.use(gg, k, 0, { zone: 'exile', pay: [] }); s.show('second activation');
    s.will(/Primal Growth|search/i, (q) => q.kind === 'may' ? true : q.among.slice(0, q.max), 0, true);
    for (let i = 0; i < 8 && s.snap?.stack.items.length; i++) { const top = s.snap.stack.items.at(-1)!; s.note(`resolving: ${top.source.name} (${top.kind})`); resolveOne(s); s.show('one resolved'); zone(s, 'exile'); lives(s); if (top.source.name === 'Primal Growth' && top.kind === 'spell') break; }
    s.settle(); s.show('stack empty'); gy(s); lives(s); s.note(`lands: ${s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Forest').map((i) => (s.t.cards[i].tapped ? 'T' : 'untapped')).join(', ')}; Gargadon mana value ${bf(s, 'Greater Gargadon') ? s.chars(bf(s, 'Greater Gargadon')!).manaValue : '-'}`); if (bf(s, 'Greater Gargadon')) chars(s, bf(s, 'Greater Gargadon')!);
    s.attack(['Greater Gargadon']); s.show('attack'); dmg(s); s.settle(); s.show('end'); lives(s);
  },
  'R5-022': () => {
    const s = new Stage('R5-022', [{ battlefield: n(7, 'Mountain'), hand: ['Dragonspeaker Shaman', 'Goldspan Dragon', 'Terror of the Peaks'] }, {}, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }], { turn: 7 });
    order(s); noBlock(s, 1); deals(s);
    const sh = s.findAny('Dragonspeaker Shaman', 0), go = s.findAny('Goldspan Dragon', 0), te = s.findAny('Terror of the Peaks', 0);
    s.note(`cost line Shaman: ${s.cost(sh, 0)?.lines.join(' ')}`); s.put(sh, 0, {}, { pay: n(3, 'Mountain') }); s.settle(); s.show('Shaman resolved');
    s.note(`cost line Goldspan: ${s.cost(go, 0)?.lines.join(' ')}`); s.put(go, 0, {}, { pay: n(3, 'Mountain') }); s.settle(); s.show('Goldspan resolved'); chars(s, go);
    s.attack(['Goldspan Dragon']); s.show('attack'); dmg(s); s.settle(); main2(s); s.show('main 2'); lives(s); prio(s);
    s.note(`cost line Terror: ${s.cost(te, 0)?.lines.join(' ')}`);
    const tr = perms(s, 'Treasure')[0];
    if (tr) { const gr = withGrantedAbilities({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, tr, s.behaviourOf(s.t.cards[tr].defId)); const two = gr!.faces[0].abilities.findIndex((a: any) => a.kind === 'activated' && a.effects?.[0]?.amount === 2); s.note(`Treasure ability index used: ${two}`); s.use(tr, two < 0 ? 0 : two, 0, { pay: 'self', color: 'R' }); floating(s); }
    s.put(te, 0, {}, { pay: ['Mountain'] }); s.show('Terror cast');
    to(s, 3); s.will(/target/i, pick(s, 'Dragonspeaker Shaman'), 3); s.put('Lightning Bolt', 3, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); lower(s, 3); resolveOne(s); s.show('Bolt resolved'); resolveOne(s); s.show('Terror resolved'); gy(s);
    give(s, 2); s.will(/target/i, pick(s, 'Terror of the Peaks'), 2); s.note(`Swords cost line: ${s.cost(s.findAny('Swords to Plowshares', 2), 2)?.lines.join(' ')}`); s.will(/life/i, true, 2); s.put('Swords to Plowshares', 2, {}, { pay: ['Plains'] }); s.show('Swords cast'); lives(s); lower(s, 2); resolveOne(s); s.show('Swords resolved'); lives(s); exz(s);
  },
  'R5-023': () => {
    const s = new Stage('R5-023', [{ battlefield: ["Garruk's Uprising", 'Sol Ring', ...n(5, 'Forest')], hand: ["Green Sun's Zenith"], library: ['Island', 'Goreclaw, Terror of Qal Sisma', 'Terastodon', ...n(6, 'Forest')] }, { hand: ['Force of Vigor', "Green Sun's Zenith"] }], { turn: 8 });
    order(s); noAttack(s);
    s.setup({ type: 'tap', seat: 0, iids: s.all('Sol Ring'), tapped: true });
    const z = s.findAny("Green Sun's Zenith", 0), up = bf(s, "Garruk's Uprising"), sol = bf(s, 'Sol Ring'), oz = s.findAny("Green Sun's Zenith", 1);
    s.note(`cost line X=4: ${s.cost(z, 0, { x: 4 })?.lines.join(' ')}`);
    s.put(z, 0, { x: 4 }, { pay: n(5, 'Forest') }); s.show('Zenith cast');
    s.will(/search|put onto|creature card|find/i, (q) => { s.note(`search offers: ${q.among.map((i) => s.name(i)).join(', ')}`); return q.among.filter((i) => /Goreclaw/.test(s.name(i))); }, 0);
    hold(s, 1); resolveOne(s); s.show('Zenith resolved'); zone(s, 'graveyard'); s.note(`your Zenith is in ${s.zoneOf(z)}`);
    if (s.snap?.stack.priority !== 1) s.pass(); prio(s);
    const fv = s.findAny('Force of Vigor', 1); alts(s, fv, 1);
    s.will(/exile/i, (q) => { s.note(`exile offered: ${q.among.map((i) => s.name(i)).join(', ')}`); return [oz]; }, 1);
    s.will(/target/i, (q) => { s.note(`targets offered: ${q.among.map((i) => s.label(i)).join(', ')}`); return [up, sol]; }, 1);
    s.put(fv, 1, { alt: 'other' }, { pay: [] }); s.show('Force cast'); exz(s); lower(s, 1); resolveOne(s); s.show('Force resolved'); gy(s); zone(s, 'hand'); s.settle(); s.show('Uprising trigger resolved'); zone(s, 'hand'); chars(s, bf(s, 'Goreclaw, Terror of Qal Sisma')!);
  },
  'R5-024': () => {
    const s = new Stage('R5-024', [{ battlefield: ['Lab Bear', ...n(9, 'Forest')], hand: ['Overlord of the Hauntwoods', 'The Skullspore Nexus'] }, {}, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }, {}], { turn: 9 });
    order(s); noAttack(s);
    const ov = s.findAny('Overlord of the Hauntwoods', 0), nx = s.findAny('The Skullspore Nexus', 0);
    alts(s, ov); s.put(ov, 0, { alt: 'impending' }, { pay: n(3, 'Forest') }); resolveOne(s); s.show('Overlord resolved'); chars(s, ov); resolveOne(s); s.show('trigger resolved'); const ev = bf(s, 'Everywhere'); if (ev) chars(s, ev);
    s.note(`cost line Nexus: ${s.cost(nx, 0)?.lines.join(' ')}`); s.put(nx, 0, {}, { pay: n(6, 'Forest') }); s.settle(); s.show('Nexus resolved');
    give(s, 2); s.will(/target/i, pick(s, 'Lab Bear'), 2); s.put('Lightning Bolt', 2, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); lower(s, 2); resolveOne(s); s.show('Bolt resolved'); s.settle(); s.show('Nexus trigger resolved'); all(s);
    s.act({ kind: 'advance', seat: 0, until: 'end', attackers: [] }, 'goes to end'); s.replies(); s.show('end step'); prio(s); hold(s, 0); if (s.snap?.stack.items.length) resolveOne(s); s.show('Overlord end-step trigger resolved'); prio(s); chars(s, ov);
  },
  'R5-025': () => { r025(true); r025(false); },
  'R5-025b': () => r025(false),
  'R5-026': () => {
    const s = new Stage('R5-026', [{ battlefield: ['Lab Dragon', ...n(7, 'Forest')], hand: ['The Earth Crystal', 'The Great Henge', 'Llanowar Elves', 'Elvish Mystic'], library: n(8, 'Island') }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }], { turn: 8 });
    order(s); noAttack(s);
    const cr = s.findAny('The Earth Crystal', 0), he = s.findAny('The Great Henge', 0), le = s.findAny('Llanowar Elves', 0), em = s.findAny('Elvish Mystic', 0);
    s.note(`cost line Crystal: ${s.cost(cr, 0)?.lines.join(' ')}`); s.put(cr, 0, {}, { pay: n(4, 'Forest') }); s.settle(); s.show('Crystal resolved');
    s.note(`cost line Henge: ${s.cost(he, 0)?.lines.join(' ')}`); s.put(he, 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show('Henge resolved');
    s.use(he, manaIdx(s, he), 0, { pay: 'self' }); floating(s); lives(s);
    s.note(`cost lines: Elves ${s.cost(le, 0)?.lines.join(' ')} / Mystic ${s.cost(em, 0)?.lines.join(' ')}`);
    s.put(le, 0, {}, { pay: [] }); s.show('Elves cast'); floating(s); resolveOne(s); s.show('Elves resolved'); resolveOne(s); s.show('Henge trigger resolved'); chars(s, le); zone(s, 'hand');
    s.put(em, 0, {}, { pay: [] }); floating(s); resolveOne(s); s.show('Mystic resolved, trigger on stack');
    give(s, 1); s.will(/target/i, pick(s, 'Elvish Mystic'), 1); s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); lower(s, 1); resolveOne(s); s.show('Bolt resolved'); resolveOne(s); s.show('trigger resolved'); zone(s, 'hand'); gy(s); lives(s); chars(s, le);
  },
  'R5-027': () => {
    const s = new Stage('R5-027', [{ command: ['Tuvasa the Sunlit'], battlefield: [...n(3, 'Plains'), 'Island', ...n(2, 'Forest')], hand: ['Inquisitive Glimmer', 'Jukai Naturalist', 'Smothering Tithe'], library: n(8, 'Swamp') }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }], { turn: 7 });
    order(s); noAttack(s);
    const tu = s.findAny('Tuvasa the Sunlit', 0), gl = s.findAny('Inquisitive Glimmer', 0), ju = s.findAny('Jukai Naturalist', 0), ti = s.findAny('Smothering Tithe', 0);
    s.setup({ type: 'move', seat: 0, iids: [tu], to: 'battlefield' }); chars(s, tu);
    s.note(`cost line Glimmer: ${s.cost(gl, 0)?.lines.join(' ')}`); s.put(gl, 0, {}, { pay: ['Plains', 'Island'] }); s.show('Glimmer cast'); resolveOne(s); s.show('top resolved'); zone(s, 'hand'); resolveOne(s); s.show('Glimmer resolved'); chars(s, tu);
    s.note(`cost line Naturalist: ${s.cost(ju, 0)?.lines.join(' ')}`); s.put(ju, 0, {}, { pay: ['Forest', 'Plains'] }); s.settle(); s.show('Naturalist resolved'); zone(s, 'hand'); chars(s, tu);
    s.note(`cost line Tithe: ${s.cost(ti, 0)?.lines.join(' ')}`); s.put(ti, 0, {}, { pay: ['Plains', 'Forest'] }); s.settle(); s.show('Tithe resolved'); zone(s, 'hand'); chars(s, tu);
    give(s, 2); s.will(/target/i, pick(s, 'Tuvasa the Sunlit'), 2); s.put('Lightning Bolt', 2, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); lower(s, 2); resolveOne(s); s.show('Bolt resolved'); chars(s, tu);
    give(s, 1); s.will(/target/i, pick(s, 'Inquisitive Glimmer'), 1); s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); lower(s, 1);
    s.will(/command zone/i, (q) => { s.note(`asked of ${s.t.players[s.snap!.pending!.seat].name}: ${q.text}; Tuvasa is in ${s.zoneOf(tu)}`); return true; }, 0);
    s.will(/pay \{2\}|tithe/i, false, undefined, true);
    resolveOne(s); s.settle(); s.show('Swords resolved'); lives(s); zone(s, 'command'); zone(s, 'graveyard'); zone(s, 'exile');
  },
  'R5-028': () => {
    const s = new Stage('R5-028', [{ command: ['Tuvasa the Sunlit'], battlefield: ['Obscuring Aether', ...n(7, 'Forest'), ...n(2, 'Mountain')], hand: ['Threats Around Every Corner', 'Deflecting Swat'], library: ['Sol Ring', 'Plains', ...n(4, 'Forest'), ...n(4, 'Mountain')] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }], { turn: 8 });
    order(s); noAttack(s);
    s.note('setup: the unnamed commander is Tuvasa the Sunlit, in the command zone');
    const ae = bf(s, 'Obscuring Aether'), th = s.findAny('Threats Around Every Corner', 0), sw = s.findAny('Deflecting Swat', 0), sol = s.findAny('Sol Ring', 0, 'library');
    s.note(`cost line Threats: ${s.cost(th, 0)?.lines.join(' ')}`); s.put(th, 0, {}, { pay: n(4, 'Forest') }); resolveOne(s); s.show('Threats resolved');
    s.will(/manifest|dread/i, (q) => { const ids = q.among ?? q.cards; const names = ids.map((i) => s.label(i)); s.note(`manifest question ${q.kind}: ${q.text} ${names.join(', ')}`); const x = ids[names.indexOf('Sol Ring')]; return q.kind === 'choose_objects' ? [x] : { top: [x], away: ids.filter((i) => i !== x) }; }, 0);
    s.will(/search|find|basic/i, (q) => { s.note(`search offers: ${q.among.map((i) => s.name(i)).join(', ')}`); return q.among.filter((i) => s.name(i) === 'Forest').slice(0, 1); }, 0);
    resolveOne(s); s.show('manifest resolved'); zone(s, 'graveyard'); s.note(`Sol Ring card: ${JSON.stringify(s.t.cards[sol])}`); if (s.zoneOf(sol) === 'battlefield') chars(s, sol); s.note(`log lines above are what seat You reads`);
    resolveOne(s); s.settle(); s.show('second trigger resolved');
    s.abilities('Obscuring Aether');
    s.use(ae, idx(s, ae), 0, { pay: n(2, 'Forest') }); s.show('Aether activated'); resolveOne(s); s.show('resolved'); chars(s, ae); s.note(`stack: ${s.snap?.stack.items.map((i) => i.source.name).join(', ') || 'empty'}`);
    give(s, 1); s.will(/target/i, (q) => { s.note(`Bolt targets offered: ${q.among.map((i) => (s.t.cards[i]?.faceDown ? `face-down ${i}` : s.label(i))).join(', ')}`); return [ae]; }, 1); s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); lower(s, 1); s.pass(); hold(s, 0); if (s.snap?.stack.priority !== 0) s.pass(); prio(s);
    s.note(`Swat cost line: ${s.cost(sw, 0)?.lines.join(' ')}`); alts(s, sw);
    s.will(/new target|target/i, (q) => { s.note(`question ${q.kind}: ${q.text} ${(q.among ?? []).map((i) => (s.t.cards[i]?.faceDown ? `face-down ${i}` : s.label(i))).join(', ') || JSON.stringify(q.options)}`); if (q.kind === 'may') return true; const b = q.among.find((i) => s.label(i) === 'Lightning Bolt'); if (b) return [b]; return ['p1']; }, 0, true);
    s.put(sw, 0, {}, { pay: ['Forest', ...n(2, 'Mountain')] }); s.show('Swat cast'); lower(s, 0); resolveOne(s); s.show('Swat resolved'); resolveOne(s); s.show('Bolt resolved'); lives(s); chars(s, ae); s.note(`face-down Aether record: ${JSON.stringify(s.t.cards[ae])}`);
    s.note('try to turn Aether face up'); acts(s, { kind: 'turn_face_up', seat: 0, iid: ae }, 'tries to turn Obscuring Aether face up'); s.show('end');
  },
});
