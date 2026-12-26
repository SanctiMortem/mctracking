// @ts-nocheck
// a transcript script, run with tsx
import { Stage, play } from '../stage';
import { altCosts } from '../../../engine/altCosts';
import { canSee } from '@/game/view';

const n = (k: number, c: string) => Array(k).fill(c) as string[];
const bf = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.find((i) => s.name(i) === name || s.name(i).split(' // ').includes(name));
const perms = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.filter((i) => s.name(i) === name);
const zone = (s: Stage, z: string, seat = 0) => s.note(`${s.t.players[seat].name} ${z}: ${s.t.players[seat].zones[z].map((i) => s.name(i)).join(', ') || 'empty'}`);
const hand = (s: Stage, seat = 0) => zone(s, 'hand', seat);
const lives = (s: Stage) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}`).join(', ')}`);
const chars = (s: Stage, iid: string) => { if (!iid || s.zoneOf(iid) !== 'battlefield') return s.note('not on the battlefield'); const c = s.chars(iid); s.note(`${s.name(iid)}: ${c.power}/${c.toughness} ${c.types ? `types ${JSON.stringify(c.types)} ` : ''}colors ${JSON.stringify(c.colors)} kw ${JSON.stringify(c.keywords)} controller ${s.t.players[s.t.cards[iid].controller].name}${s.t.cards[iid].tapped ? ' tapped' : ''}`); };
const alts = (s: Stage, name: string, seat = 0) => { const iid = s.findAny(name, seat); s.note(`${s.t.players[seat].name}, ${name} (${s.zoneOf(iid)}): cost ${s.cost(iid, seat)?.lines.join(' ')}; other ways offered: ${JSON.stringify(altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, seat, iid).map((a) => `${a.alt}: ${a.label}`))}`); };
const hold = (s: Stage, seat = 0, on = true) => s.act(on ? { kind: 'hold', seat, mode: 'all' } : { kind: 'hold', seat, on: false }, on ? 'raises a hand (hold all)' : 'lowers the hand');
const res = (s: Stage) => { s.replies(); const top = s.snap?.stack.items.at(-1)?.id; for (let i = 0; i < 12 && s.snap?.stack.items.some((x) => x.id === top); i++) { const p = s.snap.stack.priority; if (p === null || p === undefined || !s.act({ kind: 'pass', seat: p, keep: true }, 'passes')) break; s.replies(); } return s; };
const adv = (s: Stage, until: string) => { for (let i = 0; i < 4; i++) { s.settle(); if (s.t.step === until) break; if (!s.act({ kind: 'advance', seat: s.t.activeSeat, until }, `goes to ${until}`)) break; s.replies(); } return s; };
const noblock = (s: Stage, seat = 1) => s.will(/block with which/i, () => [], seat, true);
const idx = (s: Stage, iid: string, f: (a: any) => boolean = (a) => a.kind === 'activated' && !a.isManaAbility, face = 0) => s.behaviourOf(s.t.cards[iid].copyOf ?? s.t.cards[iid].defId).faces[face].abilities.findIndex(f);
/** Pass, every hand staying up, until this seat holds priority. */
const passTo = (s: Stage, seat = 0) => { for (let i = 0; i < 6 && s.snap.stack.priority !== seat; i++) if (!s.act({ kind: 'pass', seat: s.snap.stack.priority, keep: true }, 'passes')) break; return s; };
const yield_ = (s: Stage, to = 1) => { hold(s, to); s.act({ kind: 'pass', seat: s.t.activeSeat, keep: true }, 'passes'); return s; };
const deals = (s: Stage) => s.will(/^Combat damage/, 'Deal combat damage', undefined, true);
const offered = (s: Stage, pick: (q: any) => any) => (q: any) => { s.note(`offered: ${(q.among ?? q.options ?? []).map((i: string) => (q.options ? i : `${s.label(i)}${s.t.cards[i] ? `(${s.t.players[s.t.cards[i].controller].name})` : ''}`)).join(', ')}`); return pick(q); };
const byName = (s: Stage, name: string) => (q: any) => [q.among.find((i: string) => s.label(i) === name)];

play({
  'R3-001': () => {
    const seats = () => [{ battlefield: [...n(4, 'Mountain'), 'Lab Bear', 'Lab Elf'], hand: ['Fast Forward'] }, { battlefield: ['Lab Bear', 'Lab Dragon'] }];
    const p = new Stage('R3-001 (probe: the refused main 1 try, on its own stage)', seats());
    p.note('main 1: tries Fast Forward before any attack'); alts(p, 'Fast Forward'); p.put('Fast Forward', 0, {}, { pay: n(4, 'Mountain') }); p.show('after the try');
    const s = new Stage('R3-001', seats());
    const oBear = bf(s, 'Lab Bear', 1), dragon = bf(s, 'Lab Dragon', 1), bear = bf(s, 'Lab Bear');
    noblock(s); deals(s); s.attack(['Lab Bear', 'Lab Elf']); s.show('attacks'); adv(s, 'main2'); lives(s); s.show('main 2');
    alts(s, 'Fast Forward'); s.put('Fast Forward', 0, {}, { pay: n(4, 'Mountain') }); s.settle(); s.show('Fast Forward resolved'); chars(s, oBear); chars(s, dragon); chars(s, bear);
    s.to('next_turn'); s.show("Opp's turn"); adv(s, 'beginning_of_combat');
    s.note('Opp tries, in this order, when asked: no attack; the Bear only; Bear and Dragon');
    const q = /attack You with which creatures/; s.will(q, () => [], 1); s.will(q, () => [oBear], 1); s.will(q, () => [oBear, dragon], 1);
    noblock(s, 0); s.attack([], 0); s.show('after the attack'); adv(s, 'main2'); s.show('after combat'); lives(s);
  },
  'R3-002': () => {
    const s = new Stage('R3-002', [{ battlefield: ['Swamp', 'Mountain', ...n(3, 'Plains'), 'Lab Relic'], hand: ['Smaug, Wicked Worm', 'Damn'] }, { battlefield: ['Lab Relic', 'Emerald Medallion', 'Slippery Bogbonder', 'Lab Bear'] }]);
    const bog = bf(s, 'Slippery Bogbonder', 1);
    s.put('Smaug, Wicked Worm', 0, {}, { pay: ['Swamp', 'Mountain', ...n(3, 'Plains')] }); s.settle(); s.show('Smaug and its trigger');
    const tre = () => perms(s, 'Treasure');
    s.note(`Treasures: ${tre().length}, tapped ${tre().filter((i) => s.t.cards[i].tapped).length}`);
    s.note('tries to use a new Treasure for mana'); s.abilities('Treasure'); s.use(tre()[0], 0, 0, { color: 'B' }); s.show('after the try');
    s.to('next_turn'); s.show("Opp's turn"); s.to('next_turn'); s.show('turn 5'); hand(s);
    s.note('tries Damn for {B}{B} on the Bogbonder');
    s.will(/target/i, offered(s, () => [bog]));
    s.put('Damn', 0, {}, { pay: ['Swamp', 'Treasure:B'] }); s.show('after the hexproof try'); s.settle(); s.show('(settled)');
    s.rules = [];
    alts(s, 'Damn'); s.note('casts Damn overloaded');
    s.put('Damn', 0, { alt: 'overload' }, { pay: [...n(3, 'Plains'), 'Treasure:B'] }); s.show('Damn cast, triggers'); res(s); s.show('Smaug trigger resolved'); lives(s); hand(s); s.settle(); s.show('Damn resolved'); hand(s); lives(s);
    s.note(`Treasures: ${tre().length}, tapped ${tre().filter((i) => s.t.cards[i].tapped).length}`);
  },
  'R3-003': () => {
    const s = new Stage('R3-003', [{ battlefield: [...n(4, 'Forest'), 'Professional Face-Breaker'], hand: ['Mutagen Man, Living Ooze'], library: ['Forest'] }, { battlefield: ['Lab Bear'] }]);
    const fbk = bf(s, 'Professional Face-Breaker'), bear = bf(s, 'Lab Bear', 1);
    deals(s); hold(s); s.attack(['Professional Face-Breaker']); s.show('attack'); hold(s, 0, false); s.note('Opp tries to block with the lone Lab Bear'); s.block([['Lab Bear', 'Professional Face-Breaker']]); s.show('after block try');
    adv(s, 'main2'); s.show('main 2'); lives(s);
    s.put('Mutagen Man, Living Ooze', 0, { x: 2 }, { pay: n(4, 'Forest') }); s.settle(); s.show('Mutagen Man and trigger');
    const muts = perms(s, 'Mutagen'); s.abilities('Mutagen');
    const ab = idx(s, muts[0]);
    s.will(/target/i, offered(s, () => [fbk])); s.use(muts[0], ab, 0, { pay: [] }); s.show('first Mutagen ability on the stack');
    const mm = bf(s, 'Mutagen Man, Living Ooze');
    s.note('tries the second Mutagen with the first on the stack'); s.will(/target/i, [mm]); s.use(muts[1], ab, 0, { pay: [] }); s.show('after the try'); s.rules = s.rules.filter((r) => r.used);
    res(s); s.show('first resolved');
    if (s.zoneOf(muts[1]) === 'battlefield') { s.will(/target/i, offered(s, () => [mm])); s.use(muts[1], ab, 0, { pay: [] }); s.show('second on the stack'); s.settle(); }
    s.show('second resolved'); chars(s, fbk); chars(s, mm);
    s.abilities('Professional Face-Breaker'); s.will(/sacrifice/i, offered(s, (q) => [q.among.find((i) => s.name(i) === 'Treasure')]));
    s.use(fbk, idx(s, fbk), 0); s.show('Face-Breaker ability'); s.settle(); s.show('resolved'); zone(s, 'exile');
    const ex = s.t.players[0].zones.exile.find((i) => s.name(i) === 'Forest'); if (ex) s.land(ex); s.show('end'); lives(s);
  },
  'R3-004': () => {
    const s = new Stage('R3-004', [{ battlefield: ['Mountain', ...n(5, 'Forest'), 'Emerald Medallion', 'Lab Bear', 'Lab Elf'], hand: ['Greater Gargadon', 'Ramunap Excavator'] }, {}, {}, {}]);
    const gg = s.findAny('Greater Gargadon', 0), mtn = bf(s, 'Mountain'), forests = perms(s, 'Forest'), med = bf(s, 'Emerald Medallion'), bear = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf');
    { const p = new Stage('R3-004 (probe: casting Gargadon from hand, on its own stage)', [{ battlefield: ['Mountain', ...n(5, 'Forest'), 'Emerald Medallion', 'Lab Bear', 'Lab Elf'], hand: ['Greater Gargadon', 'Ramunap Excavator'] }, {}, {}, {}]); alts(p, 'Greater Gargadon'); p.put('Greater Gargadon', 0, {}, { pay: ['Mountain', ...n(5, 'Forest')] }); p.show('after the try'); }
    s.note('(back on the main R3-004 stage; the lines above under the probe header were another stage)');
    s.abilities('Greater Gargadon');
    const abs = s.behaviourOf(s.t.cards[gg].defId).faces[0].abilities;
    const sus = abs.findIndex((a) => a.kind === 'activated' && a.keyword === 'suspend'), sac = abs.findIndex((a) => a.kind === 'activated' && a.keyword !== 'suspend');
    s.use(gg, sus, 0, { zone: 'hand', pay: ['Mountain'] }); s.show('suspended'); s.note(`Gargadon: zone ${s.zoneOf(gg)} ${JSON.stringify(s.t.cards[gg])}`);
    s.put('Ramunap Excavator', 0, {}, { pay: n(2, 'Forest') }); s.show('Excavator on the stack');
    const counters = () => s.note(`Gargadon zone ${s.zoneOf(gg)} counters ${JSON.stringify(s.t.cards[gg].counters)}`);
    let ex;
    const sacr = (iid: string, words: string) => { s.note(`sacrifices ${words}`); s.will(/sacrifice/i, () => [iid]); s.use(gg, sac, 0, { zone: 'exile' }); };
    sacr(med, 'Emerald Medallion'); s.show('ability on the stack over Excavator'); res(s); s.show('ability resolved'); counters(); res(s); s.show('Excavator resolved'); counters();
    ex = bf(s, 'Ramunap Excavator');
    s.will(/may cast|cast it|without paying/i, offered(s, (q) => (q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : q.among.slice(0, 1))), 0, false);
    const rest = [[bear, 'Lab Bear'], [elf, 'Lab Elf'], [ex, 'Ramunap Excavator'], [mtn, 'the tapped Mountain']];
    const tappedF = forests.filter((i) => s.t.cards[i].tapped), untappedF = forests.filter((i) => !s.t.cards[i].tapped);
    for (const i of tappedF) rest.push([i, 'a tapped Forest']); for (const i of untappedF) rest.push([i, 'an untapped Forest']);
    for (const [i, w] of rest) { sacr(i, w); s.settle(); counters(); }
    s.settle(); s.show('after the last removal'); chars(s, bf(s, 'Greater Gargadon'));
    noblock(s, 3); deals(s); s.attack([['Greater Gargadon', 3]]); s.show('attack'); adv(s, 'main2'); s.show('end'); lives(s);
  },
  'R3-005': () => {
    const s = new Stage('R3-005', [{ battlefield: [...n(2, 'Plains'), 'Forest', 'Gloryheath Lynx', 'Lab Bear', 'Chandra, Acolyte of Flame'], hand: ['Fyndhorn Elves', 'Hour of Reckoning'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Slippery Bogbonder'] }, { battlefield: ['Lab Bear'] }]);
    const ch = bf(s, 'Chandra, Acolyte of Flame'), lynx = bf(s, 'Gloryheath Lynx'), bear = bf(s, 'Lab Bear');
    s.setup({ type: 'counter', seat: 0, iid: ch, kind: 'loyalty', delta: 4 });
    s.abilities('Chandra, Acolyte of Flame');
    const abs = s.behaviourOf(s.t.cards[ch].defId).faces[0].abilities;
    s.use(ch, abs.findIndex((a) => /token/i.test(JSON.stringify(a))), 0); s.settle(); s.show('Elementals');
    const toks = s.t.players[0].zones.battlefield.filter((i) => /Elemental/.test(s.name(i)));
    s.put('Fyndhorn Elves', 0, {}, { pay: ['Forest'] }); s.settle(); const fy = bf(s, 'Fyndhorn Elves'); s.show('Elves');
    alts(s, 'Hour of Reckoning');
    s.note('the refused try (Bear standing for the third {W}) is on its own stage, above this one’s casting: see the probe after this scene');
    const hr = s.findAny('Hour of Reckoning', 0);
    s.will(/convoke/i, offered(s, (q) => [lynx, ...toks, bear, fy].filter((i) => q.among.includes(i)))); s.act({ kind: 'cast', seat: 0, iid: hr, pay: { sources: s.sources(n(2, 'Plains'), 0) } }, 'casts Hour of Reckoning, 2 Plains, convoke with Lynx, 2 Elementals, Bear, Elves'); s.replies();
    s.show('cast'); for (const i of [lynx, ...toks, bear, fy]) s.note(`${s.name(i)} tapped ${s.t.cards[i].tapped}`);
    s.settle(); s.show('resolved'); for (let p = 0; p < 4; p++) zone(s, 'graveyard', p);
    s.act({ kind: 'advance', seat: 0, until: 'end' }, 'goes to the end step'); s.replies(); s.show('end step, triggers'); s.settle(); s.show('end step done');
    const p = new Stage('R3-005 (probe: Lab Bear pays the third {W}, on its own stage)', [{ battlefield: [...n(2, 'Plains'), 'Forest', 'Gloryheath Lynx', 'Lab Bear', 'Chandra, Acolyte of Flame'], hand: ['Fyndhorn Elves', 'Hour of Reckoning'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Slippery Bogbonder'] }, { battlefield: ['Lab Bear'] }]);
    const c2 = bf(p, 'Chandra, Acolyte of Flame'), bear2 = bf(p, 'Lab Bear');
    p.setup({ type: 'counter', seat: 0, iid: c2, kind: 'loyalty', delta: 4 });
    p.use(c2, p.behaviourOf(p.t.cards[c2].defId).faces[0].abilities.findIndex((a) => /token/i.test(JSON.stringify(a))), 0); p.settle();
    const toks2 = p.t.players[0].zones.battlefield.filter((i) => /Elemental/.test(p.name(i)));
    p.put('Fyndhorn Elves', 0, {}, { pay: ['Forest'] }); p.settle(); const fy2 = bf(p, 'Fyndhorn Elves');
    p.will(/convoke/i, offered(p, (q) => q.among.filter((i) => [bear2, ...toks2, fy2].includes(i))));
    p.act({ kind: 'cast', seat: 0, iid: p.findAny('Hour of Reckoning', 0), pay: { sources: p.sources(n(2, 'Plains'), 0) } }, 'casts Hour of Reckoning, 2 Plains, convoke with Bear, 2 Elementals, Elves only'); p.replies(); p.show('after the try');
  },
  'R3-006': () => {
    const seats = () => [{ battlefield: n(4, 'Swamp'), hand: ['Damn'] }, { battlefield: ['Jubilant Skybonder', ...n(3, 'Plains')], hand: ['Aven Interrupter'] }, { battlefield: ['Lab Dragon'] }];
    const s = new Stage('R3-006', seats());
    const sky = bf(s, 'Jubilant Skybonder', 1), drag = bf(s, 'Lab Dragon', 2), damn = s.findAny('Damn', 0);
    { const p = new Stage('R3-006 (probe: Damn with 2 Swamps only, on its own stage)', [{ battlefield: n(4, 'Swamp'), hand: ['Damn'] }, { battlefield: ['Jubilant Skybonder', ...n(3, 'Plains')], hand: ['Aven Interrupter'] }, { battlefield: ['Lab Dragon'] }]); p.will(/target/i, offered(p, () => [bf(p, 'Jubilant Skybonder', 1)])); alts(p, 'Damn'); p.put('Damn', 0, {}, { pay: n(2, 'Swamp') }); p.show('after the 2-Swamp try'); }
    hold(s); s.will(/target/i, offered(s, () => [sky])); s.put(damn, 0, {}, { pay: n(4, 'Swamp') });
    s.show('Damn cast');
    s.will(/target/i, offered(s, (q) => [q.among.find((i) => s.label(i) === 'Damn')]), 1);
    passTo(s, 1); s.put('Aven Interrupter', 1, {}, { pay: n(3, 'Plains') }); s.show('Interrupter cast'); res(s); s.show('Interrupter resolved, trigger'); res(s); s.show('trigger resolved');
    s.note(`Damn: zone ${s.zoneOf(damn)} ${JSON.stringify(s.t.cards[damn])}`); zone(s, 'exile'); zone(s, 'graveyard');
    hold(s, 0, false); s.settle();
    s.note('tries to cast Damn from exile this same turn'); s.put(damn, 0, {}, { pay: [] }, ); s.show('after the same-turn try'); s.rules = [];
    s.to('next_turn'); s.show('turn 4'); s.to('next_turn'); s.show('turn 5'); s.to('next_turn'); s.show('turn 6');
    alts(s, 'Damn');
    { const p = new Stage('R3-006 (probe: the turn 6 aim at Cara’s Dragon, same line replayed on its own stage)', seats());
      const d2 = p.findAny('Damn', 0), sky2 = bf(p, 'Jubilant Skybonder', 1), drag2 = bf(p, 'Lab Dragon', 2);
      hold(p); p.will(/target/i, offered(p, () => [sky2])); p.put(d2, 0, {}, { pay: n(4, 'Swamp') }); p.will(/target/i, offered(p, (q) => [q.among.find((i) => p.label(i) === 'Damn')]), 1);
      passTo(p, 1); p.put('Aven Interrupter', 1, {}, { pay: n(3, 'Plains') }); res(p); res(p); hold(p, 0, false); p.settle();
      p.to('next_turn'); p.to('next_turn'); p.to('next_turn'); p.note(`turn ${p.t.turn}, step ${p.t.step}`); alts(p, 'Damn');
      p.will(/target/i, offered(p, () => [drag2])); p.act({ kind: 'cast', seat: 0, iid: d2, pay: { sources: p.sources(n(4, 'Swamp'), 0).slice(0, 0) } }, 'casts Damn from exile at the Dragon, no mana offered (to see the price)'); p.replies(); p.show('after aiming at the Dragon'); }
    s.note('(back on the main R3-006 stage, turn 6, nothing cast from exile here yet)');
    s.will(/target/i, offered(s, () => [sky])); s.put(damn, 0, {}, { pay: n(4, 'Swamp') }); s.show('cast at Skybonder'); s.settle(); s.show('resolved'); zone(s, 'graveyard'); zone(s, 'exile');
  },
  'R3-007': () => {
    const s = new Stage('R3-007', [{ battlefield: [...n(2, 'Forest'), ...n(2, 'Island'), 'Starfield Vocalist', 'Coiling Oracle'], hand: ['Rally the Galadhrim'], library: ['Fyndhorn Elves', 'Forest', 'Ramunap Excavator'] }, {}]);
    const voc = bf(s, 'Starfield Vocalist'), orc = bf(s, 'Coiling Oracle');
    s.will(/conspire/i, offered(s, () => [voc, orc]));
    s.will(/new target for the copy/i, offered(s, (q) => (q.kind === 'may' ? true : [voc])));
    s.will(/choose a target for Rally/i, offered(s, () => [orc]));
    hold(s); s.put('Rally the Galadhrim', 0, {}, { pay: [...n(2, 'Forest'), ...n(2, 'Island')] }); s.show('Rally cast'); chars(s, voc); chars(s, orc);
    res(s); s.show('conspire trigger resolved: copy'); hold(s); res(s); s.show('copy resolved'); s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Starfield Vocalist').forEach((i) => chars(s, i));
    res(s); s.show('next resolved'); hand(s);
    hold(s, 0, false); s.settle(); s.show('end'); hand(s); s.note(`lands: ${s.t.players[0].zones.battlefield.filter((i) => ['Forest', 'Island'].includes(s.name(i))).length}`);
    s.to('next_turn'); s.show('next turn: the token Vocalist is still there?');
  },
  'R3-008': () => {
    const s = new Stage('R3-008', [{ battlefield: [...n(6, 'Forest'), 'Ilharg, the Raze-Boar', 'Lurking Predators'], hand: ['Ancient Greenwarden', 'Fyndhorn Elves'], library: ['Salt Road Ambushers'] }, { battlefield: n(2, 'Plains'), hand: ["Bilbo's Gambit"] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }]);
    const il = bf(s, 'Ilharg, the Raze-Boar'), ag = s.findAny('Ancient Greenwarden', 0), fy = s.findAny('Fyndhorn Elves', 0);
    hold(s); s.put(ag, 0, {}, { pay: n(6, 'Forest') }); s.show('Greenwarden cast');
    s.will(/gift/i, offered(s, () => ['p0']), 1); s.will(/target/i, offered(s, (q) => [q.among.find((i) => s.label(i) === 'Ancient Greenwarden')]), 1);
    passTo(s, 1); alts(s, "Bilbo's Gambit", 1); s.put("Bilbo's Gambit", 1, {}, { pay: n(2, 'Plains') }); s.show('Gambit cast, triggers');
    res(s); s.show('Lurking Predators trigger resolved'); res(s); s.show('Gambit resolved'); hold(s, 0, false); s.settle(); zone(s, 'hand');
    s.note('tries to cast Fyndhorn Elves with the Treasure'); s.put(fy, 0, {}, { pay: ['Treasure:G'] }); s.show('after the Elves try');
    s.will(/put|onto the battlefield|creature card/i, offered(s, (q) => (q.kind === 'may' ? true : [q.among.find((i) => s.label(i) === 'Ancient Greenwarden')])), 0);
    s.will(/attack(ing)?.*(whom|which|who)|which.*attack|defend/i, offered(s, (q) => (q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /Cara/.test(o))) : ['p2'])), 0);
    noblock(s, 1); noblock(s, 2); deals(s);
    s.attack(['Ilharg, the Raze-Boar']); s.show('attack, Ilharg trigger'); hold(s); res(s); s.show('Ilharg trigger resolved'); s.note(`combat: ${JSON.stringify(s.snap.overlay.combat?.attackers?.map((a) => ({ who: s.name(a.iid), at: s.t.players[a.defender]?.name })))}`);
    s.note('Cara tries Swords to Plowshares on Ilharg'); s.will(/target/i, offered(s, (q) => [il]), 2); passTo(s, 2); s.put('Swords to Plowshares', 2, {}, { pay: ['Plains'] }); s.show('after the Swords try'); hold(s, 0, false);
    adv(s, 'main2'); s.show('after combat'); lives(s);
    s.act({ kind: 'advance', seat: 0, until: 'end' }, 'goes to the end step'); s.replies(); s.show('end step, triggers'); s.settle(); s.show('end step done');
  },
  'R3-009': () => {
    const seats = () => [{ battlefield: [...n(3, 'Mountain'), 'Vihaan, Goldwaker', 'Professional Face-Breaker'], hand: ['Blasphemous Act'] }, { battlefield: ['Lab Bear', 'Lab Dragon'] }];
    const line = (s: Stage, stopAt: 'main1' | 'all') => {
      noblock(s, 1); deals(s);
      s.will(/Treasures.*3\/3|become|Vihaan/i, offered(s, () => true), 0);
      adv(s, 'beginning_of_combat'); s.settle(); s.attack(['Professional Face-Breaker']); s.show('turn 3 attack'); adv(s, 'main2'); s.show('after turn 3 combat');
      s.to('next_turn'); s.show('turn 4'); s.to('next_turn'); s.show('turn 5'); lives(s);
    };
    { const p = new Stage('R3-009 (probe: the turn 5 main 1 try, same line replayed on its own stage)', seats()); line(p, 'main1'); alts(p, 'Blasphemous Act'); p.note('tries Blasphemous Act with 3 Mountains and the Treasure'); p.put('Blasphemous Act', 0, {}, { pay: [...n(3, 'Mountain'), 'Treasure:R'] }); p.show('after the try'); }
    const s = new Stage('R3-009', seats()); line(s, 'all');
    s.will(/Treasures.*3\/3|become|Vihaan|animate|artifact creatures/i, offered(s, () => true), 0, true);
    adv(s, 'beginning_of_combat'); s.show('turn 5 beginning of combat'); s.settle(); const tr = bf(s, 'Treasure'); chars(s, tr);
    s.note('declares no attackers'); s.attack([]); adv(s, 'main2'); s.show('main 2'); chars(s, tr); alts(s, 'Blasphemous Act');
    s.put('Blasphemous Act', 0, {}, { pay: [...n(3, 'Mountain'), 'Treasure:R'] }); s.show('cast'); s.settle(); s.show('resolved'); lives(s); zone(s, 'graveyard'); zone(s, 'graveyard', 1); zone(s, 'command');
  },
  'R3-010': () => {
    const seats = () => [{ battlefield: n(10, 'Forest'), hand: ['Morophon, the Boundless', 'Smaug, Wicked Worm'], command: ['Scion of the Ur-Dragon'] }, {}];
    { const p = new Stage('R3-010 (probe: Scion before Morophon, on its own stage)', seats()); alts(p, 'Scion of the Ur-Dragon'); p.put('Scion of the Ur-Dragon', 0, {}, { from: 'command', pay: n(10, 'Forest') }); p.show('after the try'); }
    const s = new Stage('R3-010', seats());
    s.will(/type/i, offered(s, (q) => Math.max(0, q.options.findIndex((o) => o === 'Dragon'))));
    hold(s); s.put('Morophon, the Boundless', 0, {}, { pay: n(7, 'Forest') }); s.show('Morophon cast'); res(s); s.show('Morophon resolving/resolved'); hold(s, 0, false); s.settle();
    s.note(`Morophon chosen: ${JSON.stringify(s.t.cards[bf(s, 'Morophon, the Boundless')]?.chosen)}`);
    alts(s, 'Scion of the Ur-Dragon'); s.put('Scion of the Ur-Dragon', 0, {}, { from: 'command', pay: [] }); s.settle(); s.show('Scion');
    alts(s, 'Smaug, Wicked Worm'); s.put('Smaug, Wicked Worm', 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show('Smaug and trigger');
    for (const x of ['Morophon, the Boundless', 'Scion of the Ur-Dragon', 'Smaug, Wicked Worm']) chars(s, bf(s, x));
  },
  'R3-011': () => {
    const s = new Stage('R3-011', [{ battlefield: [...n(3, 'Forest'), 'Salt Road Ambushers', 'Skirk Alarmist'], hand: ['Mosswort Bridge', 'Hooded Hydra'], library: ['Ancient Greenwarden'] }, {}]);
    const amb = bf(s, 'Salt Road Ambushers'), al = bf(s, 'Skirk Alarmist');
    s.will(/exile|hideaway|Mosswort/i, offered(s, (q) => { const g = (q.cards ?? q.among).find((i) => s.name(i) === 'Ancient Greenwarden'); return q.kind === 'dig' ? { top: [g], away: q.cards.filter((i) => i !== g) } : [g]; }));
    s.land('Mosswort Bridge'); s.show('Bridge played'); s.settle(); s.show('hideaway resolved'); zone(s, 'exile');
    const br = bf(s, 'Mosswort Bridge');
    alts(s, 'Hooded Hydra'); s.put('Hooded Hydra', 0, { faceDown: 'morph' }, { pay: n(3, 'Forest') }); s.settle(); s.show('face down Hydra');
    const hy = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].faceDown); if (hy) { const c = s.chars(hy); s.note(`face-down: name ${JSON.stringify(c.name)} ${c.power}/${c.toughness} colors ${JSON.stringify(c.colors)}`); }
    s.to('next_turn'); s.show('turn 4'); s.to('next_turn'); s.show('turn 5');
    s.abilities('Skirk Alarmist'); s.abilities('Mosswort Bridge');
    s.will(/target/i, offered(s, () => [hy])); hold(s); s.use(al, idx(s, al), 0); s.show('Alarmist ability'); res(s); s.show('Alarmist resolved'); chars(s, hy); res(s); s.show('next resolved'); chars(s, hy); hold(s, 0, false); s.settle();
    s.note(`counters on Hydra: ${JSON.stringify(s.t.cards[hy].counters)}; total power ${[hy, amb, al].map((i) => s.chars(i).power).join('+')}`);
    s.will(/play|cast|Greenwarden/i, offered(s, (q) => (q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : q.among.slice(0, 1))), 0, true);
    s.use(br, idx(s, br), 0, { pay: ['Forest'] }); s.show('Bridge ability'); s.settle(); s.show('resolved');
    s.act({ kind: 'advance', seat: 0, until: 'end' }, 'goes to the end step'); s.replies(); s.show('end step, triggers'); s.settle(); s.show('end step done'); zone(s, 'graveyard');
    s.note(`Snakes: ${perms(s, 'Snake').length}`);
  },
  'R3-012': () => {
    const s = new Stage('R3-012', [{ battlefield: [...n(6, 'Forest'), ...n(2, 'Island'), 'Ancient Greenwarden', 'Bristly Bill, Spine Sower'], hand: ['Temporal Tribulation'] }, {}]);
    const ag = bf(s, 'Ancient Greenwarden'), bill = bf(s, 'Bristly Bill, Spine Sower'), A = perms(s, 'Forest')[0];
    s.will(/order your/i, offered(s, (q) => q.items.map((i) => i.id)), 0, true);
    s.will(/put a \+1\/\+1|Bristly Bill.*target|target.*counter/i, offered(s, () => [bill]), 0, true);
    s.will(/choose a target.*Temporal|exile two/i, offered(s, () => [ag, A]), 0, true);
    s.put('Temporal Tribulation', 0, {}, { pay: ['Island', ...n(2, 'Forest')] }); s.show('cast'); s.note(`Forest A tapped: ${s.t.cards[A].tapped}`); s.settle(); s.show('resolved');
    s.act({ kind: 'advance', seat: 0, until: 'end' }, 'goes to the end step'); s.replies(); s.show('end step, return trigger'); res(s); s.show('returned: landfall triggers'); s.settle(); s.show('Bill triggers resolved'); chars(s, bill);
    const A2 = perms(s, 'Forest').find((i) => i === A); s.note(`Forest A tapped: ${s.t.cards[A].tapped}`);
    alts(s, 'Temporal Tribulation'); s.put('Temporal Tribulation', 0, { alt: 'flashback' }, { pay: ['Island', ...n(5, 'Forest')] }); s.show('flashback cast'); s.settle(); s.show('resolved'); zone(s, 'exile');
    s.to('next_turn'); s.show('turn 4'); zone(s, 'exile'); s.act({ kind: 'advance', seat: 1, until: 'end' }, 'Opp goes to the end step'); s.replies(); s.show('Opp end step, triggers'); s.settle(); s.show('after'); chars(s, bill);
  },
  'R3-013': () => {
    const s = new Stage('R3-013', [{ battlefield: [...n(9, 'Mountain'), 'Lab Dragon', 'Lab Bear'], hand: ['Embercleave', 'Great Train Heist'] }, {}]);
    const dr = bf(s, 'Lab Dragon'), be = bf(s, 'Lab Bear');
    deals(s); s.will(/target/i, offered(s, () => [dr]));
    s.will(/attack Opp with which creatures/i, offered(s, () => [dr, be]), 0, true);
    hold(s); s.attack(['Lab Dragon', 'Lab Bear']); s.show('attack'); if (s.t.step === 'declare_attackers') s.block([]); s.show('declare blockers');
    alts(s, 'Embercleave'); s.put('Embercleave', 0, {}, { pay: n(4, 'Mountain') }); s.show('Embercleave cast'); res(s); res(s); s.show('Embercleave attached');
    s.will(/opponent|target/i, offered(s, () => ['p1']), 0, true);
    s.put('Great Train Heist', 0, {}, { modes: [0, 2], pay: n(5, 'Mountain') }); s.show('Heist cast'); res(s); s.show('Heist resolved'); chars(s, dr);
    hold(s, 0, false);
    s.act({ kind: 'advance', seat: 0, until: 'combat_damage' }, 'goes to combat damage'); s.replies(); s.show('after damage (first combat)'); lives(s); s.settle(); s.show('triggers resolved'); lives(s);
    s.note(`step now: ${s.t.step}; Treasures ${perms(s, 'Treasure').length}`);
    s.note('(the additional combat was asked for and played inside the passing above)'); s.show('end'); lives(s); s.note(`Treasures ${perms(s, 'Treasure').length}, tapped ${perms(s, 'Treasure').filter((i) => s.t.cards[i].tapped).length}`);
  },
  'R3-014': () => {
    const seats = () => [{ battlefield: n(2, 'Plains'), hand: ['Journey to Nowhere', 'Force of Vigor', 'Fyndhorn Elves'] }, { battlefield: ['Lab Bear'], hand: ['Force of Vigor', 'Fyndhorn Elves', 'Suture Priest'] }, { battlefield: ['Lab Relic'] }];
    { const p = new Stage('R3-014 (probe: casting your own Force of Vigor, on its own stage)', seats()); const mine = p.findAny('Force of Vigor', 0); alts(p, mine);
      p.note('tries its own Force of Vigor by exiling Fyndhorn Elves'); p.put(mine, 0, { alt: 'other' }, { pay: [] }); p.show('after the exile-cost try');
      p.note('tries it with the 2 Plains'); p.will(/target/i, () => []); p.put(mine, 0, {}, { pay: n(2, 'Plains') }); p.show('after the mana try'); }
    const s = new Stage('R3-014', seats());
    const rel = bf(s, 'Lab Relic', 2), bear = bf(s, 'Lab Bear', 1), theirs = s.findAny('Force of Vigor', 1), pr = s.findAny('Suture Priest', 1), fy = s.findAny('Fyndhorn Elves', 1);
    let j;
    s.will(/Journey.*target|target.*Journey|exile target creature/i, offered(s, () => [bear]), 0);
    hold(s); s.put('Journey to Nowhere', 0, {}, { pay: n(2, 'Plains') }); s.show('Journey cast'); res(s); s.show('Journey resolved, trigger'); j = bf(s, 'Journey to Nowhere');
    s.note('if Opp is asked which card to exile, Opp names Suture Priest first');
    const rule = () => { s.will(/target/i, offered(s, () => [j, rel]), 1); };
    s.will(/exile/i, offered(s, () => [pr]), 1); rule();
    passTo(s, 1); alts(s, theirs, 1); s.put(theirs, 1, { alt: 'other' }, { pay: [] }); s.show('after the try with Suture Priest');
    s.show('Force of Vigor cast'); zone(s, 'exile', 1); res(s); s.show('Force of Vigor resolved, leave trigger'); res(s); s.show('next resolved'); res(s); s.show('next resolved'); hold(s, 0, false); s.settle(); s.show('end'); zone(s, 'exile', 1); zone(s, 'graveyard'); zone(s, 'graveyard', 2);
  },
  'R3-015': () => {
    const s = new Stage('R3-015', [{ battlefield: ['Forest', 'Mountain'], hand: ['Fyndhorn Elves'], graveyard: ["Detective's Phoenix", 'Fast Forward', 'Emerald Medallion'] }, { battlefield: ['Lab Bear', 'Plains'], hand: ['Swords to Plowshares'] }]);
    const ph = s.findAny("Detective's Phoenix", 0), ff = s.findAny('Fast Forward', 0), md = s.findAny('Emerald Medallion', 0);
    s.put('Fyndhorn Elves', 0, {}, { pay: ['Forest'] }); s.settle(); const elf = bf(s, 'Fyndhorn Elves');
    alts(s, ph);
    s.will(/target/i, offered(s, () => [elf]), 0); s.will(/exile which cards/i, offered(s, (q) => [ff, md].filter((i) => q.among.includes(i))), 0);
    s.put(ph, 0, { alt: 'bestow' }, { from: 'graveyard', pay: ['Mountain'] }); s.show('Phoenix cast'); zone(s, 'exile'); s.settle(); s.show('resolved'); chars(s, elf);
    deals(s); noblock(s); hold(s); s.attack(['Fyndhorn Elves']); s.show('attack'); hold(s, 0, false); s.note('Opp tries to block with Lab Bear'); s.rules = s.rules.filter((r) => !/block/.test(String(r.when))); s.block([['Lab Bear', 'Fyndhorn Elves']]); s.show('after the block try'); noblock(s); adv(s, 'main2'); s.show('main 2'); lives(s);
    s.will(/target/i, offered(s, () => [elf]), 1); yield_(s, 1); s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); hold(s, 1, false); s.settle(); s.show('resolved'); lives(s); zone(s, 'graveyard'); zone(s, 'exile'); chars(s, bf(s, "Detective's Phoenix"));
  },
  'R3-016': () => {
    const s = new Stage('R3-016', [{ battlefield: [...n(5, 'Plains'), 'Kambal, Profiteering Mayor', 'Suture Priest'], hand: ['Exalted Sunborn'] }, { battlefield: ['Chandra, Acolyte of Flame'] }]);
    const ch = bf(s, 'Chandra, Acolyte of Flame', 1);
    s.setup({ type: 'counter', seat: 1, iid: ch, kind: 'loyalty', delta: 4 });
    s.will(/Suture Priest|gain 1 life|lose 1 life/i, true, 0, true);
    s.will(/order your/i, offered(s, (q) => [...q.items].sort((a, b) => Number(/Suture/.test(a.label)) - Number(/Suture/.test(b.label))).map((i) => i.id)), 0, true);
    alts(s, 'Exalted Sunborn'); s.put('Exalted Sunborn', 0, {}, { pay: n(5, 'Plains') }); s.settle(); s.show('Sunborn resolved'); lives(s);
    s.to('next_turn'); s.show('turn 4: Opp main 1'); zone(s, 'exile');
    const i = s.behaviourOf(s.t.cards[ch].defId).faces[0].abilities.findIndex((a) => /token/i.test(JSON.stringify(a)));
    hold(s); s.use(ch, i, 1); s.show('Chandra ability'); res(s); s.show('Elementals made, triggers'); res(s); s.show('one resolved'); lives(s); res(s); s.show('two resolved'); lives(s); res(s); s.show('Kambal copy resolved, new triggers'); lives(s); hold(s, 0, false); s.settle(); s.show('all resolved'); lives(s);
    s.note('Opp does not attack; goes to the end step'); s.attack([]); s.act({ kind: 'advance', seat: 1, until: 'end' }, 'Opp goes to the end step'); s.replies(); s.show('end step, triggers'); s.settle(); s.show('end step done'); lives(s);
  },
  'R3-017': () => {
    const s = new Stage('R3-017', [{ battlefield: [...n(2, 'Forest'), 'Plains', 'Starfield Mystic'], hand: ['Overlord of the Hauntwoods', 'Journey to Nowhere'] }, { battlefield: ['Lab Dragon'], hand: ['Force of Vigor', 'Fyndhorn Elves'] }]);
    const dr = bf(s, 'Lab Dragon', 1), myst = bf(s, 'Starfield Mystic'), ov = s.findAny('Overlord of the Hauntwoods', 0), fov = s.findAny('Force of Vigor', 1);
    alts(s, ov); alts(s, 'Journey to Nowhere');
    s.put(ov, 0, { alt: 'impending' }, { pay: n(2, 'Forest') }); s.settle(); s.show('Overlord and trigger'); chars(s, ov); const ev = bf(s, 'Everywhere'); chars(s, ev); if (ev) s.abilities('Everywhere');
    s.will(/target/i, offered(s, () => [dr]), 0);
    s.put('Journey to Nowhere', 0, {}, { pay: ['Plains'] }); s.settle(); s.show('Journey resolved'); const j = bf(s, 'Journey to Nowhere');
    adv(s, 'beginning_of_combat'); s.show('beginning of combat');
    s.will(/target/i, offered(s, () => [ov, j]), 1); s.will(/order your/i, offered(s, (q) => q.items.map((i) => i.id)), 0); s.will(/attack Opp with which/i, offered(s, () => []), 0, true); yield_(s, 1); s.put(fov, 1, { alt: 'other' }, { pay: [] }); s.show('Force of Vigor cast'); hold(s, 1, false); res(s); s.show('Force resolved, triggers'); s.settle(); s.show('end'); chars(s, myst); chars(s, dr); zone(s, 'graveyard'); zone(s, 'exile', 1);
  },
  'R3-018': () => {
    const s = new Stage('R3-018', [{ battlefield: [...n(2, 'Plains'), ...n(4, 'Mountain'), 'Gloryheath Lynx'], hand: ['Cid, Freeflier Pilot', 'Embercleave'], library: ['Forest', 'Plains'] }, {}, {}, {}]);
    const lx = bf(s, 'Gloryheath Lynx');
    s.put('Cid, Freeflier Pilot', 0, {}, { pay: n(2, 'Plains') }); s.settle(); const cid = bf(s, 'Cid, Freeflier Pilot'); s.abilities('Gloryheath Lynx');
    s.will(/saddle|tap/i, offered(s, () => [cid])); s.use(lx, idx(s, lx, (a) => a.kind === 'activated'), 0); s.show('saddle activated'); s.settle(); s.show('saddled'); chars(s, lx); s.note(`Cid tapped: ${s.t.cards[cid].tapped}`);
    s.will(/search/i, offered(s, (q) => (q.kind === 'may' ? true : [q.among.find((i) => s.name(i) === 'Plains')])), 0, true);
    s.will(/target/i, offered(s, () => [lx]));
    deals(s); noblock(s, 2); s.attack([['Gloryheath Lynx', 2]]); hold(s); s.show('attack, trigger'); res(s); s.show('trigger resolved'); hand(s);
    alts(s, 'Embercleave'); s.put('Embercleave', 0, {}, { pay: n(4, 'Mountain') }); s.show('Embercleave cast'); res(s); res(s); s.show('attached'); chars(s, lx); hold(s, 0, false);
    adv(s, 'main2'); s.show('after combat'); lives(s);
    s.land('Plains'); s.show('end'); hand(s);
  },
  'R3-019': () => {
    const s = new Stage('R3-019', [{ battlefield: [...n(11, 'Forest'), 'Lab Bear', 'Lab Elf'], hand: ['Slippery Bogbonder'], graveyard: ['Increasing Savagery'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }]);
    const bear = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf'), is = s.findAny('Increasing Savagery', 0);
    alts(s, is); s.will(/target/i, offered(s, () => [bear]), 0); s.put(is, 0, { alt: 'flashback' }, { from: 'graveyard', pay: n(7, 'Forest') }); s.settle(); s.show('Savagery resolved'); chars(s, bear); zone(s, 'exile'); zone(s, 'graveyard');
    deals(s); noblock(s); s.attack(['Lab Bear', 'Lab Elf']); s.show('attack');
    s.will(/target/i, offered(s, () => [bear]), 1); yield_(s, 1); s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); passTo(s, 0);
    s.will(/hexproof counter|Bogbonder.*target|target.*hexproof/i, offered(s, () => [elf]), 0);
    s.will(/move|from which|how many/i, offered(s, (q) => (q.kind === 'number' ? 10 : q.kind === 'may' ? true : q.kind === 'divide' ? q.parts.map((p) => (/Bear/.test(p.label) ? 10 : 0)) : q.kind === 'choose_option' ? q.options.length - 1 : [q.among.find((i) => i === bear) ?? q.among[0]])), 0, true);
    hold(s); s.put('Slippery Bogbonder', 0, {}, { pay: n(4, 'Forest') }); s.show('Bogbonder cast'); res(s); s.show('Bogbonder resolved, trigger'); res(s); s.show('trigger resolved'); chars(s, bear); chars(s, elf);
    res(s); s.show('Swords resolved'); lives(s); hold(s, 0, false); hold(s, 1, false); adv(s, 'main2'); s.show('after combat'); lives(s);
  },
  'R3-020': () => {
    const s = new Stage('R3-020', [{ battlefield: n(7, 'Forest'), hand: ['Cemetery Prowler', 'Fyndhorn Elves', 'Overlord of the Hauntwoods'], graveyard: ['Forest'] }, { graveyard: ["Detective's Phoenix"] }]);
    const ph = s.findAny("Detective's Phoenix", 1);
    alts(s, 'Cemetery Prowler'); s.will(/exile a card|graveyard/i, offered(s, (q) => (q.kind === 'may' ? true : [ph])), 0, true);
    hold(s); s.put('Cemetery Prowler', 0, {}, { pay: n(3, 'Forest') }); res(s); s.show('Prowler resolved, trigger'); res(s); s.show('trigger resolved'); hold(s, 0, false); s.settle(); zone(s, 'exile', 1);
    alts(s, 'Fyndhorn Elves'); s.put('Fyndhorn Elves', 0, {}, { pay: ['Forest'] }); s.settle(); const fy = bf(s, 'Fyndhorn Elves'); s.note('tries to tap the new Elves for mana'); s.abilities('Fyndhorn Elves'); s.use(fy, 0, 0); s.show('after the try');
    alts(s, 'Overlord of the Hauntwoods'); s.put('Overlord of the Hauntwoods', 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show('Overlord and trigger'); const ov = bf(s, 'Overlord of the Hauntwoods'); chars(s, ov); s.note(`counters: ${JSON.stringify(s.t.cards[ov]?.counters)}`);
  },
  'R3-021': () => {
    const s = new Stage('R3-021', [{ battlefield: [...n(7, 'Mountain'), 'Tomik, Izzet Sparkmage'], hand: ['Chandra, Acolyte of Flame'], graveyard: ['Collective Defiance'] }, { battlefield: ['Lab Dragon'] }]);
    const tom = bf(s, 'Tomik, Izzet Sparkmage'), dr = bf(s, 'Lab Dragon', 1), cd = s.findAny('Collective Defiance', 0);
    s.put('Chandra, Acolyte of Flame', 0, {}, { pay: n(3, 'Mountain') }); s.show('Chandra cast'); s.settle(); s.show('resolved'); chars(s, tom);
    const ch = bf(s, 'Chandra, Acolyte of Flame'); s.note(`loyalty ${s.t.cards[ch].counters.loyalty}`);
    const i = s.behaviourOf(s.t.cards[ch].defId).faces[0].abilities.findIndex((a) => a.costs?.some((c) => c.amount === -2));
    s.will(/choose a target for Chandra/i, offered(s, () => [cd]), 0);
    s.will(/choose 1 to 3 for Collective Defiance/i, { modes: [1, 2] }, 0, true);
    s.will(/4 damage|target which creature|Defiance.*creature/i, offered(s, () => [dr]), 0);
    s.will(/3 damage|opponent or planeswalker|target which (player|opponent)/i, offered(s, () => ['p1']), 0);
    s.will(/cast Collective Defiance\?|may cast/i, true, 0);
    s.will(/pay/i, true, 0);
    s.will(/pay/i, (q) => { s.note('second try: offers 4 Mountains at the pay sheet'); return { sources: s.sources(n(4, 'Mountain'), 0).map((x) => ({ iid: x.iid, index: x.index })) }; }, 0);
    hold(s); s.use(ch, i, 0); s.show('-2 on the stack'); res(s); s.show('-2 resolved, Defiance cast'); chars(s, tom); res(s); s.show('prowess resolved'); chars(s, tom); res(s); s.show('Defiance resolved'); lives(s); hold(s, 0, false); s.settle(); zone(s, 'exile'); zone(s, 'graveyard'); zone(s, 'graveyard', 1); s.note(`loyalty ${s.t.cards[ch]?.counters.loyalty}`);
    deals(s); noblock(s); s.attack(['Tomik, Izzet Sparkmage']); adv(s, 'main2'); s.show('after combat'); lives(s); chars(s, tom);
  },
  'R3-022': () => {
    const s = new Stage('R3-022', [{ battlefield: [...n(6, 'Forest'), 'Eladamri, Korvecdal', 'Lab Bear', 'Lab Elf'], hand: ['Guardian Project'], library: ['Fyndhorn Elves', 'Forest', 'Lab Bear'] }, {}]);
    const ela = bf(s, 'Eladamri, Korvecdal'), elf = bf(s, 'Lab Elf');
    s.put('Guardian Project', 0, {}, { pay: n(4, 'Forest') }); s.settle(); s.show('Guardian Project');
    const top = () => s.t.players[0].zones.library[0];
    s.note(`top card ${s.name(top())}; seen by You ${canSee(s.t, top(), 0)}, by Opp ${canSee(s.t, top(), 1)}`);
    const fy = top(); s.put(fy, 0, {}, { from: 'library', pay: ['Forest'] }); s.settle(); s.show('Elves cast from top, trigger resolved'); hand(s);
    s.abilities('Eladamri, Korvecdal');
    s.will(/tap/i, offered(s, () => [elf, fy]), 0); s.will(/reveal|top card|hand or/i, offered(s, (q) => (q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /top|library/i.test(o))) : q.kind === 'may' ? true : [top()])), 0, true);
    hold(s); s.use(ela, idx(s, ela), 0, { pay: ['Forest'] }); s.show('Eladamri ability'); s.note(`tapped: ${[ela, elf, fy].map((i) => `${s.name(i)} ${s.t.cards[i].tapped}`).join(', ')}`); res(s); s.show('resolved'); hold(s, 0, false); s.settle(); s.show('end'); hand(s);
  },
  'R3-023': () => {
    const s = new Stage('R3-023', [{ battlefield: n(8, 'Forest'), hand: ['Walk-In Closet // Forgotten Cellar', 'Forest'], graveyard: ['Ramunap Excavator', 'Evolving Wilds'] }, {}, {}]);
    const room = s.findAny('Walk-In Closet // Forgotten Cellar', 0), ex = s.findAny('Ramunap Excavator', 0), ew = s.findAny('Evolving Wilds', 0);
    alts(s, room); s.put(room, 0, { half: 1 }, { pay: n(5, 'Forest') }); s.show('Cellar cast'); s.settle(); s.show('resolved, unlock trigger'); s.note(`room: ${JSON.stringify(s.t.cards[room])}`);
    s.note('tries to play Evolving Wilds from the graveyard'); s.land(ew); s.show('after the try');
    s.put(ex, 0, {}, { from: 'graveyard', pay: n(3, 'Forest') }); s.settle(); s.show('Excavator');
    s.note('plays Evolving Wilds'); s.land(ew); s.show('Wilds played');
    s.abilities('Evolving Wilds'); s.will(/search/i, offered(s, (q) => (q.kind === 'may' ? true : [q.among.find((i) => s.name(i) === 'Forest')])), 0, true);
    s.use(ew, idx(s, ew), 0); s.settle(); s.show('Wilds used'); zone(s, 'exile'); zone(s, 'graveyard');
    s.note('tries to play the Forest from hand'); s.land(s.findAny('Forest', 0, 'hand')); s.show('end');
  },
  'R3-024': () => {
    const s = new Stage('R3-024', [{ battlefield: [...n(4, 'Mountain'), 'Plains', 'Venat, Heart of Hydaelyn // Hydaelyn, the Mothercrystal'], hand: ['Djeru and Hazoret'], library: ['Forest', 'Fast Forward', 'Anzrag, the Quake-Mole', 'Greater Gargadon', 'Forest', 'Forest', 'Forest'] }, {}]);
    const az = s.findAny('Anzrag, the Quake-Mole', 0);
    hold(s); s.put('Djeru and Hazoret', 0, {}, { pay: [...n(4, 'Mountain'), 'Plains'] }); s.show('cast, Venat trigger'); res(s); s.show('Venat resolved'); hand(s); hold(s, 0, false); s.settle(); const dj = bf(s, 'Djeru and Hazoret'); chars(s, dj);
    s.will(/legendary|exile|look at/i, offered(s, (q) => (q.kind === 'may' ? true : q.kind === 'dig' ? { top: [az], away: q.cards.filter((i) => i !== az) } : [az])), 0);
    deals(s); noblock(s); s.attack(['Djeru and Hazoret']); hold(s); s.show('attack, trigger'); res(s); s.show('trigger resolved'); zone(s, 'exile');
    s.note('tries to cast Anzrag during combat'); alts(s, az); s.put(az, 0, {}, { from: 'exile', pay: [] }); s.show('after the try'); hold(s, 0, false);
    adv(s, 'main2'); s.show('main 2'); lives(s); alts(s, az); s.put(az, 0, {}, { from: 'exile', pay: [] }); s.settle(); s.show('Anzrag resolved'); hand(s);
  },
  'R3-025': () => {
    const s = new Stage('R3-025', [{ battlefield: ['Valgavoth, Terror Eater', 'Lab Relic', 'Guardian Project'] }, { battlefield: [...n(2, 'Mountain'), 'Plains', 'Emerald Medallion'], hand: ['Wear // Tear'] }]);
    const rel = bf(s, 'Lab Relic'), gp = bf(s, 'Guardian Project'), med = bf(s, 'Emerald Medallion', 1), wt = s.findAny('Wear // Tear', 1);
    adv(s, 'beginning_of_combat'); s.show('beginning of combat');
    s.will(/Wear.*artifact|destroy target artifact/i, offered(s, () => [rel]), 1); s.will(/destroy target enchantment/i, offered(s, () => [gp]), 1);
    yield_(s, 1); alts(s, wt, 1); s.put(wt, 1, { half: 'fuse' }, { pay: [...n(2, 'Mountain'), 'Plains'] }); s.show('fused cast'); hold(s, 1, false); s.settle(); s.show('resolved'); zone(s, 'graveyard'); zone(s, 'exile', 1); zone(s, 'graveyard', 1);
    s.attack([]); adv(s, 'main2'); s.show('main 2');
    s.note('tries both halves from exile');
    s.will(/destroy target artifact/i, offered(s, () => [med]), 0); s.will(/destroy target enchantment/i, () => [], 0);
    alts(s, wt); s.act({ kind: 'cast', seat: 0, iid: wt, info: { half: 'fuse' }, pay: { sources: [] } }, 'casts Wear // Tear fused from exile'); if (s.snap?.pending) s.act({ kind: 'cancel', seat: 0 }, 'takes it back'); s.show('after the fuse try'); s.rules = [];
    s.will(/destroy target artifact/i, offered(s, () => [med]), 0);
    s.put(wt, 0, { half: 0 }, { from: 'exile', pay: [] }); s.show('Wear cast'); lives(s); s.settle(); s.show('resolved'); lives(s); zone(s, 'exile'); zone(s, 'exile', 1); zone(s, 'graveyard', 1);
    const m = s.t.players[1].zones.exile.find((i) => s.name(i) === 'Emerald Medallion');
    if (m) { s.put(m, 0, {}, { from: 'exile', pay: [] }); s.settle(); s.show('Medallion'); s.note(`Medallion controller ${s.t.players[s.t.cards[m].controller].name} zone ${s.zoneOf(m)}`); lives(s); }
      { const p = new Stage('R3-025 (probe, CHANGED: the same line with one extra enchantment, Lab Shrine, on Opp’s board so that Tear has a legal target from exile)', [{ battlefield: ['Valgavoth, Terror Eater', 'Lab Relic', 'Guardian Project'] }, { battlefield: [...n(2, 'Mountain'), 'Plains', 'Emerald Medallion', 'Lab Shrine'], hand: ['Wear // Tear'] }]);
      const rel2 = bf(p, 'Lab Relic'), gp2 = bf(p, 'Guardian Project'), med2 = bf(p, 'Emerald Medallion', 1), sh = bf(p, 'Lab Shrine', 1), wt2 = p.findAny('Wear // Tear', 1);
      adv(p, 'beginning_of_combat'); p.will(/destroy target artifact/i, () => [rel2], 1); p.will(/destroy target enchantment/i, () => [gp2], 1);
      yield_(p, 1); p.put(wt2, 1, { half: 'fuse' }, { pay: [...n(2, 'Mountain'), 'Plains'] }); hold(p, 1, false); p.settle(); p.attack([]); adv(p, 'main2');
      p.will(/destroy target artifact/i, () => [med2], 0); p.will(/destroy target enchantment/i, () => [sh], 0);
      p.act({ kind: 'cast', seat: 0, iid: wt2, info: { half: 'fuse' }, pay: { sources: [] } }, 'casts Wear // Tear fused from exile'); p.replies(); p.show('after the fuse try'); lives(p); }
  },
  'R3-026': () => {
    const s = new Stage('R3-026', [{ battlefield: n(9, 'Forest'), hand: ['Traveling Chocobo', 'Bristly Bill, Spine Sower'], library: ['Forest', 'Fyndhorn Elves'] }, {}]);
    s.put('Traveling Chocobo', 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.put('Bristly Bill, Spine Sower', 0, {}, { pay: n(2, 'Forest') }); s.settle(); const ch = bf(s, 'Traveling Chocobo'), bill = bf(s, 'Bristly Bill, Spine Sower'); s.show('both');
    const top = () => s.t.players[0].zones.library[0];
    s.note(`top card ${s.name(top())}; seen by You ${canSee(s.t, top(), 0)}, by Opp ${canSee(s.t, top(), 1)}`);
    s.will(/order your/i, offered(s, (q) => q.items.map((i) => i.id)), 0);
    s.will(/counter on target/i, offered(s, () => [bill]), 0); s.will(/counter on target/i, offered(s, () => [ch]), 0);
    const f = top(); s.land(f); s.show('Forest played, triggers'); s.settle(); s.show('resolved'); chars(s, bill); chars(s, ch);
    s.note(`top card ${s.name(top())}; seen by You ${canSee(s.t, top(), 0)}, by Opp ${canSee(s.t, top(), 1)}`);
    s.note('(the try to cast Fyndhorn Elves from the top is replayed on its own stage, after this one)');
    s.use(bill, idx(s, bill), 0, { pay: n(5, 'Forest') }); s.settle(); s.show('end'); chars(s, bill); chars(s, ch);
    { const p = new Stage('R3-026 (probe: casting Fyndhorn Elves from the top of the library, on its own stage)', [{ battlefield: n(9, 'Forest'), hand: ['Traveling Chocobo', 'Bristly Bill, Spine Sower'], library: ['Forest', 'Fyndhorn Elves'] }, {}]);
      p.put('Traveling Chocobo', 0, {}, { pay: n(3, 'Forest') }); p.settle(); p.put('Bristly Bill, Spine Sower', 0, {}, { pay: n(2, 'Forest') }); p.settle();
      p.will(/counter on target/i, () => [bf(p, 'Bristly Bill, Spine Sower')]); p.will(/counter on target/i, () => [bf(p, 'Traveling Chocobo')]); p.will(/order your/i, (q) => q.items.map((i) => i.id));
      p.land(p.t.players[0].zones.library[0]); p.settle(); const fy = p.t.players[0].zones.library[0];
      p.note(`top card ${p.name(fy)}; tries to cast it`); p.put(fy, 0, {}, { from: 'library', pay: ['Forest'] }); p.show('after the try'); }
  },
  'R3-027': () => {
    const s = new Stage('R3-027', [{ battlefield: [...n(7, 'Forest'), 'Lab Bear'], hand: ['The Earth Crystal', 'Necklace of Girion', 'Eladamri, Korvecdal', 'Forest'], library: ['Fyndhorn Elves'] }, {}]);
    const bear = bf(s, 'Lab Bear'), fy = s.findAny('Fyndhorn Elves', 0);
    alts(s, 'The Earth Crystal'); s.put('The Earth Crystal', 0, {}, { pay: n(4, 'Forest') }); s.settle(); alts(s, 'Necklace of Girion'); s.put('Necklace of Girion', 0, {}, { pay: n(2, 'Forest') }); s.settle(); s.show('Crystal and Necklace'); const neck = bf(s, 'Necklace of Girion');
    s.will(/order your/i, offered(s, (q) => q.items.map((i) => i.id)), 0, true);
    s.land('Forest'); s.show('Forest played'); s.settle(); s.show('resolved'); chars(s, bear);
    alts(s, 'Eladamri, Korvecdal'); alts(s, fy);
    hold(s); s.put('Eladamri, Korvecdal', 0, {}, { pay: n(2, 'Forest') }); s.show('Eladamri cast, trigger'); res(s); s.show('trigger resolved'); chars(s, bear); res(s); hold(s, 0, false); s.settle(); const ela = bf(s, 'Eladamri, Korvecdal'); s.show('Eladamri resolved');
    s.will(/counter on target/i, offered(s, () => [ela]), 0); hold(s); s.put(fy, 0, {}, { from: 'library', pay: ['Necklace of Girion'] }); s.show('Elves cast, trigger'); res(s); s.show('trigger resolved'); chars(s, ela); hold(s, 0, false); s.settle(); s.show('end'); chars(s, ela); chars(s, bear);
  },
  'R3-028': () => {
    const s = new Stage('R3-028', [{ battlefield: [...n(8, 'Mountain'), 'Lab Bear', 'Lab Elf'], hand: ['Fast Forward', 'Collective Defiance'] }, { battlefield: ['Lab Bear', 'Lab Dragon'] }, { battlefield: ['Salt Road Ambushers'], hand: ['Swords to Plowshares', 'Forest'] }]);
    const mb = bf(s, 'Lab Bear'), ob = bf(s, 'Lab Bear', 1), dr = bf(s, 'Lab Dragon', 1), am = bf(s, 'Salt Road Ambushers', 2), cd = s.findAny('Collective Defiance', 0);
    deals(s); noblock(s, 1); noblock(s, 2); s.attack([['Lab Bear', 1], ['Lab Elf', 2]]); adv(s, 'main2'); s.show('after combat'); lives(s);
    alts(s, 'Fast Forward'); s.put('Fast Forward', 0, {}, { pay: n(3, 'Mountain') }); s.settle(); s.show('Fast Forward resolved');
    s.will(/choose 1 to 3 for Collective Defiance/i, { modes: [0, 1, 2] }, 0); s.will(/discards|target which player/i, offered(s, () => ['p2']), 0); s.will(/4 damage to target creature/i, offered(s, () => [ob]), 0); s.will(/3 damage to target/i, offered(s, () => ['p1']), 0);
    hand(s, 2); alts(s, cd); s.put(cd, 0, {}, { pay: n(5, 'Mountain') }); s.show('Defiance cast'); s.settle(); s.show('resolved'); hand(s, 2); zone(s, 'graveyard', 2); lives(s);
    s.to('next_turn'); s.show("Opp's turn"); adv(s, 'beginning_of_combat');
    s.note('Opp tries: no attack (answered so when asked), then attacks Cara with Lab Dragon. The try at You is on its own stage below');
    const q = /with which creatures/i; s.will(q, () => [], 1); s.will(q, () => [dr], 1); noblock(s, 0); noblock(s, 2);
    s.attack([], 2); s.show('after the attack'); adv(s, 'main2'); s.show('end'); lives(s);
    const line = (p: Stage) => { p.to('next_turn'); adv(p, 'beginning_of_combat'); };
    const board = () => { const p = new Stage('R3-028 (probe: Lab Dragon sent at You on turn 4, same line replayed on its own stage)', [{ battlefield: [...n(8, 'Mountain'), 'Lab Bear', 'Lab Elf'], hand: ['Fast Forward', 'Collective Defiance'] }, { battlefield: ['Lab Bear', 'Lab Dragon'] }, { battlefield: ['Salt Road Ambushers'], hand: ['Swords to Plowshares', 'Forest'] }]);
      noblock(p, 1); noblock(p, 2); noblock(p, 0); p.attack([['Lab Bear', 1], ['Lab Elf', 2]]); adv(p, 'main2'); p.put('Fast Forward', 0, {}, { pay: n(3, 'Mountain') }); p.settle(); line(p); return p; };
    { const p = board(); const d = bf(p, 'Lab Dragon', 1); p.will(/with which creatures/i, () => [d], 1); p.attack([[d, 0]]); p.show('after sending the Dragon at You'); lives(p); }
    { const p = board(); p.note('side observation: takes the attack question back instead of answering it'); p.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [] }, 'attacks with nothing'); p.act({ kind: 'cancel', seat: 1 }, 'takes the question back'); p.act({ kind: 'advance', seat: 1, until: 'main2' }, 'tries to go on to main 2'); p.show('after'); }
  },
});
