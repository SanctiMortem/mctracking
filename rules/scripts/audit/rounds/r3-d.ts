// @ts-nocheck
// a transcript script, run with tsx
import { Stage, play } from '../stage';

const n = (k: number, c: string) => Array(k).fill(c) as string[];
const lives = (s: Stage) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}${p.poison ? ` poison ${p.poison}` : ''}`).join(', ')}`);
const bf = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.find((i) => s.name(i) === name || s.name(i).split(' // ').includes(name));
const perms = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.filter((i) => s.name(i) === name);
const zone = (s: Stage, z: string, seat = 0) => s.note(`${s.t.players[seat].name} ${z}: ${s.t.players[seat].zones[z].map((i) => s.name(i)).join(', ') || 'empty'}`);
const chars = (s: Stage, iid: string) => { if (!iid) { s.note('(not there)'); return; } const c = s.chars(iid); s.note(`${s.name(iid)}: ${JSON.stringify(c)} controller ${s.t.players[s.t.cards[iid].controller].name}`); };
const idx = (s: Stage, iid: string, f: (a: any) => boolean = (a) => a.kind === 'activated' && !a.isManaAbility, face = 0) => s.behaviourOf(s.t.cards[iid].copyOf ?? s.t.cards[iid].defId).faces[face].abilities.findIndex(f);
const hold = (s: Stage, seat = 1) => s.act({ kind: 'hold', seat, mode: 'all' }, 'raises a hand (hold all)');
/** The other player takes priority with nothing (or something) on the stack: they raise a hand and the active player passes. */
const give = (s: Stage, seat = 1) => { hold(s, seat); if (s.snap?.stack.priority !== seat) s.pass(); s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`); };
const listed = (q) => q.items.map((i) => i.id);
const order = (s: Stage, ...res: RegExp[]) => s.will(/order your/i, (q: any) => { const rank = (l: string) => { const k = res.findIndex((r) => r.test(l)); return k < 0 ? res.length : k; }; return [...q.items].sort((a: any, b: any) => rank(a.label) - rank(b.label)).map((i: any) => i.id); }, undefined, true);
const deals = (s: Stage) => s.will(/^Combat damage/, 'Deal combat damage', undefined, true);
const pick = (s: Stage, ...names: string[]) => (q) => { s.note(`offered to ${s.t.players[s.snap!.pending!.seat].name}: ${(q.among ?? []).map((i) => `${s.label(i)}`).join(', ')}`); if (q.kind === 'may') return true; const used = new Set(); return names.map((nm) => { const g = q.among.find((i) => !used.has(i) && s.label(i) === nm); used.add(g); if (!g) s.note(`SCRIPT-NOTE: ${nm} not offered`); return g; }).filter(Boolean); };
const adv = (s: Stage, until: string) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until }, `goes to ${until}`); s.replies(); return s; };
const acts = (s: Stage, a: any, label: string) => { const ok = s.act(a, label); if (ok) s.replies(); return ok; };
const unblockedDmg = (s: Stage) => { if (['declare_attackers', 'declare_blockers'].includes(s.t.step!)) adv(s, 'combat_damage'); };

const topLand = (s: Stage, seat = 0) => { const iid = s.t.players[seat].zones.library[0]; const ok = s.act({ kind: 'play_land', seat, iid }, `plays ${s.name(iid)} from the top of the library`); if (ok) s.replies(); return ok; };
const top = (s: Stage) => s.note(`top of library: ${s.t.players[0].zones.library.slice(0, 3).map((i) => s.name(i)).join(', ')}`);

play({
  'R3-084': () => {
    const s = new Stage('R3-084', [{ battlefield: ['Traveling Chocobo', 'Hearthhull, the Worldseed', 'Forest', 'Forest'], library: ['Forest', 'Lab Bear', 'Lab Elf', 'Swamp'] }, {}]);
    const ch = bf(s, 'Traveling Chocobo'), hh = bf(s, 'Hearthhull, the Worldseed'), [f1] = perms(s, 'Forest');
    s.setup({ type: 'counter', seat: 0, iid: hh, kind: 'charge', delta: 5 });
    order(s); s.abilities('Hearthhull, the Worldseed');
    const st = s.behaviourOf(s.t.cards[hh].defId).faces[0].abilities.findIndex((a) => /station/i.test(JSON.stringify(a)) && a.kind === 'activated');
    s.will(/tap|station/i, () => [ch], 0);
    s.use(hh, st, 0); s.settle(); s.show('stationed'); chars(s, hh);
    s.note(`lookTop: ${JSON.stringify(s.snap?.lookTop)}`);
    topLand(s); s.settle(); s.show('Forest from the top'); 
    s.use(f1, 0, 0);
    const dr = s.behaviourOf(s.t.cards[hh].defId).faces[0].abilities.findIndex((a) => a.kind === 'activated' && /draw/.test(JSON.stringify(a)));
    s.will(/sacrifice/i, () => [f1], 0);
    s.use(hh, dr, 0, { pay: [] }); s.show('draw ability activated'); s.resolveTop(); s.show('first resolution'); lives(s); s.resolveTop(); s.show('second resolution'); zone(s, 'hand'); top(s);
    topLand(s); s.settle(); s.show('second land'); top(s);
    s.note('third land try'); topLand(s); s.settle(); s.show('end'); lives(s);
  },
  'R3-085': () => {
    const s = new Stage('R3-085', [{ battlefield: ['Traveling Chocobo', 'Lotus Cobra'], hand: ['Bristly Bill, Spine Sower'], library: ['Underground Mortuary', 'Wall of Blossoms', 'Swamp'] }, {}]);
    order(s, /add|Cobra|mana/i, /surveil/i);
    const wall = s.t.players[0].zones.library[1];
    let k = 0;
    s.will(/surveil/i, (q) => { k++; s.note(`surveil ${k}: cards shown ${q.cards.map((i) => s.name(i)).join(', ')}`); return k === 1 ? { top: [], away: q.cards } : { top: q.cards, away: [] }; }, 0, true);
    let c = 0;
    s.will(/colou?r|mana/i, (q) => { c++; const want = c === 1 ? 'G' : 'B'; s.note(`colour asked (${c}): ${q.text} ${JSON.stringify(q.options)}`); return Math.max(0, q.options.findIndex((o) => o.includes(`{${want}}`) || (want === 'G' ? /green/i : /black/i).test(o))); }, 0, true);
    topLand(s); s.show('Mortuary played, triggers'); s.resolveTop(); s.show('1'); s.resolveTop(); s.show('2'); zone(s, 'graveyard'); top(s); s.resolveTop(); s.show('3'); s.resolveTop(); s.show('4');
    s.put('Bristly Bill, Spine Sower', 0, {}, { pay: [] }); s.settle(); s.show('end'); zone(s, 'graveyard'); top(s);
  },
  'R3-086': () => {
    const s = new Stage('R3-086', [{ battlefield: ['Branching Evolution', 'Bristly Bill, Spine Sower', 'Lab Bear', ...n(5, 'Forest')], hand: ['Forest'] }, { battlefield: ['Lab Elf'] }, {}, {}]);
    const bill = bf(s, 'Bristly Bill, Spine Sower'), bear = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf', 1), fs = perms(s, 'Forest');
    s.setup({ type: 'counter', seat: 0, iid: bear, kind: '+1/+1', delta: 1 }); s.setup({ type: 'counter', seat: 1, iid: elf, kind: '+1/+1', delta: 1 });
    order(s);
    s.will(/target/i, [bill], 0);
    s.land('Forest'); s.show('landfall trigger'); s.settle(); s.show('landfall resolved'); chars(s, bill);
    s.abilities('Bristly Bill, Spine Sower');
    s.use(bill, idx(s, bill), 0, { pay: n(5, 'Forest') }); s.show('doubling activated'); s.settle(); s.show('end'); chars(s, bill); chars(s, bear); chars(s, elf);
  },
  'R3-087': () => {
    const s = new Stage('R3-087', [{ battlefield: ['Glen Elendra Guardian', ...n(5, 'Island')], hand: ['Mockingbird'] }, { battlefield: ['Mountain', 'Mountain'], hand: ['Abrade'] }]);
    const g = bf(s, 'Glen Elendra Guardian');
    order(s);
    s.will(/cop(y|ies)/i, (q) => { s.note(`copy offered: ${(q.among ?? []).map((i) => s.label(i)).join(', ')}`); return q.kind === 'may' ? true : [g]; }, 0);
    s.put('Mockingbird', 0, { x: 2 }, { pay: n(3, 'Island') }); s.settle(); s.show('Mockingbird resolved');
    const m = s.t.players[0].zones.battlefield.find((i) => i !== g && /Guardian|Mockingbird/.test(s.name(i))); chars(s, g); chars(s, m); s.note(`copy counters ${JSON.stringify(s.t.cards[m].counters)}`);
    adv(s, 'beginning_of_combat'); s.note(`step ${s.t.step}`);
    give(s);
    s.will(/mode|choose 1/i, /damage/i, 1); s.will(/target/i, [m], 1);
    s.put('Abrade', 1, {}, { pay: ['Mountain', 'Mountain'] }); s.show('Abrade on the stack');
    s.pass(); s.note(`priority ${s.snap?.stack.priority}`);
    s.abilities(g);
    s.note('try the ORIGINAL');
    s.will(/target/i, (q) => [q.among?.[0]], 0);
    s.use(g, idx(s, g), 0, { pay: ['Island', 'Island'] }); if (s.snap?.pending) acts(s, { kind: 'cancel', seat: s.snap.pending.seat }, 'cancels'); s.show('after the original');
    s.rules = s.rules.filter((r) => r.seat !== 0);
    s.note('now the copy'); order(s);
    s.will(/target/i, (q) => { s.note(`targets: ${(q.among ?? []).map((i) => s.label(i)).join(', ')}`); return [q.among[0]]; }, 0);
    s.use(m, idx(s, m), 0, { pay: ['Island', 'Island'] }); s.show('copy ability activated'); chars(s, m); s.settle(); s.show('end'); zone(s, 'graveyard', 1); zone(s, 'hand', 1); zone(s, 'hand'); chars(s, m);
  },
  'R3-088': () => {
    const s = new Stage('R3-088', [{ battlefield: ['Shiny Impetus', 'Mountain', 'Mountain', 'Plains', 'Plains'], hand: ['Take the Bait'] }, { battlefield: ["Tilonalli's Summoner", ...n(3, 'Mountain')] }, {}, {}]);
    const sh = bf(s, 'Shiny Impetus'), su = bf(s, "Tilonalli's Summoner", 1);
    s.setup({ type: 'attach', seat: 0, iid: sh, to: su });
    order(s);
    s.to('next_turn'); s.note(`turn ${s.t.turn}, step ${s.t.step}, active ${s.t.activeSeat}`); adv(s, 'beginning_of_combat'); chars(s, su);
    s.note('first try: attack You'); s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [{ iid: su, defender: 0 }] }, 'Opp attacks You with the Summoner'); if (s.snap?.pending) s.note('a question is open after it'); s.show('after the first try');
    s.will(/pay.*\{X\}|Summoner|choose X|value of X|X =/i, (q) => { s.note(`asked: ${q.kind} ${q.text}`); return q.kind === 'number' ? 2 : q.kind === 'may' ? true : true; }, 1);
    s.will(/pay.*\{X\}|Summoner|choose X|value of X|X =/i, (q) => { s.note(`asked: ${q.kind} ${q.text}`); return q.kind === 'number' ? 2 : true; }, 1);
    s.will(/do they all attack/i, /choose for each/i, 1, true);
    let e = 0;
    s.will(/which player|attack(ing)? (whom|who|which)|defend/i, (q) => { e++; const want = e === 1 ? /You/ : /Dani/; s.note(`elemental ${e} asked: ${q.text} ${JSON.stringify(q.options ?? q.among?.map((i) => s.label(i)))}`); return q.kind === 'choose_option' ? q.options.findIndex((o) => want.test(o)) : [e === 1 ? 'p0' : 'p3']; }, 1, true);
    s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [{ iid: su, defender: 2 }] }, 'Opp attacks Cara with the Summoner'); s.show('attack triggers');
    s.resolveTop(); s.show('Impetus trigger resolved'); s.resolveTop(); s.show('Summoner trigger resolved'); s.note(`Elementals: ${perms(s, 'Elemental', 1).map((i) => `${s.t.players[s.chars(i).attackingSeat]?.name} tapped=${s.t.cards[i].tapped}`).join('; ')}`);
    give(s, 0);
    s.put('Take the Bait', 0, {}, { pay: ['Mountain', 'Mountain', 'Plains', 'Plains'] }); s.show('Take the Bait cast');
    deals(s); s.will(/block/i, () => [], undefined, true);
    let a = 0;
    const goad = (q) => { a++; lives(s); s.show('the additional combat, asking for attackers'); s.note(`asked: ${q.kind} ${q.text} offered ${(q.among ?? []).map((i) => s.label(i)).join(', ')}`); return [su]; };
    s.will(/attack.*which creatures|with which creatures/i, goad, 1);
    s.will(/whom|which player|who .*attack/i, (q) => { s.note(`asked whom: ${q.text} ${JSON.stringify(q.options)}`); return q.kind === 'choose_option' ? q.options.findIndex((o) => /Dani/.test(o)) : ['p3']; }, 1, true);
    s.will(/pay|Summoner|\{X\}/i, false, 1, true);
    s.rules = s.rules.filter((r) => !(r.seat === 1 && /defend/.test(String(r.when))));
    s.resolveTop(); acts(s, { kind: 'hold', seat: 0, on: false }, 'lowers the hand'); s.show('after Take the Bait'); lives(s);
    s.settle(); s.show('later'); lives(s);
    if (s.t.turn === 4 && s.t.step !== 'main2' && s.t.step !== 'end') { adv(s, 'main2'); s.show('main 2'); lives(s); }
    s.settle(); s.show('second combat over'); lives(s);
    for (let i = 0; i < 3 && s.t.turn === 4 && s.t.step !== 'end'; i++) adv(s, 'end');
    { s.show('end step'); s.settle(); s.show('end'); lives(s); zone(s, 'exile', 1); s.note(`Treasures: You ${perms(s, 'Treasure').length}, Opp ${perms(s, 'Treasure', 1).length}`); }
  },
  'R3-089': () => {
    const s = new Stage('R3-089', [{ battlefield: ['Vorinclex, Monstrous Raider', 'Haywire Mite', 'Forest', 'Forest'], hand: ['Snakeskin Veil'] }, { battlefield: ['Swamp', 'Swamp'], hand: ['Overlord of the Balemurk'] }]);
    const mite = bf(s, 'Haywire Mite'), ov = s.findAny('Overlord of the Balemurk', 1);
    order(s);
    s.to('next_turn');
    s.put(ov, 1, { alt: 'impending' }, { pay: ['Swamp', 'Swamp'] }); s.resolveTop(); s.show('Overlord resolved, trigger'); s.note(`counters ${JSON.stringify(s.t.cards[ov].counters)}`); chars(s, ov);
    give(s, 0);
    s.will(/target/i, [mite], 0);
    s.put('Snakeskin Veil', 0, {}, { pay: ['Forest'] }); s.resolveTop(); s.show('Veil resolved'); chars(s, mite);
    s.will(/return a non-Avatar/i, (q) => (q.kind === 'may' ? false : []), 1);
    acts(s, { kind: 'hold', seat: 0, on: false }, 'lowers the hand'); s.settle(); s.show('mill resolved');
    adv(s, 'end'); s.show('end step trigger'); s.resolveTop(); s.show('impending trigger resolved'); s.note(`counters ${JSON.stringify(s.t.cards[ov].counters)}`); chars(s, ov);
    give(s, 0);
    s.abilities('Haywire Mite');
    s.will(/target/i, (q) => { s.note(`Mite targets offered: ${q.among.map((i) => s.label(i)).join(', ')}`); return [ov]; }, 0);
    s.use(mite, idx(s, mite), 0, { pay: ['Forest'] }); s.show('Mite activated'); s.resolveTop(); s.show('first'); lives(s); s.settle(); s.show('end'); lives(s); zone(s, 'exile', 1);
  },
  'R3-090': () => {
    const s = new Stage('R3-090', [{ battlefield: ['Skullclamp', ...n(10, 'Mountain')], hand: ['Marketback Walker', "Kazuul's Fury // Kazuul's Cliffs"] }, {}]);
    const clamp = bf(s, 'Skullclamp');
    order(s);
    s.put('Marketback Walker', 0, { x: 1 }, { pay: n(2, 'Mountain') }); s.settle(); s.show('Walker'); const w = bf(s, 'Marketback Walker'); chars(s, w);
    s.abilities('Marketback Walker');
    s.use(w, idx(s, w), 0, { pay: n(4, 'Mountain') }); s.settle(); s.show('after {4}'); chars(s, w);
    s.will(/target|equip|attach/i, [w], 0);
    s.use(clamp, idx(s, clamp), 0, { pay: ['Mountain'] }); s.settle(); s.show('clamped'); chars(s, w);
    s.will(/choose a target for Kazuul's Fury/i, ['p1'], 0); s.will(/sacrifice/i, () => [w], 0);
    s.put("Kazuul's Fury // Kazuul's Cliffs", 0, {}, { pay: n(3, 'Mountain') }); s.show('Fury cast, triggers'); lives(s);
    s.resolveTop(); s.show('1'); zone(s, 'hand'); s.resolveTop(); s.show('2'); zone(s, 'hand'); s.resolveTop(); s.show('Fury resolved'); lives(s); s.settle(); s.show('end'); zone(s, 'graveyard');
  },
  'R3-091': () => {
    const s = new Stage('R3-091', [{ battlefield: ['Treasure Map', ...n(3, 'Plains')], hand: ['Exalted Sunborn'] }, {}]);
    const map = bf(s, 'Treasure Map'), sun = s.findAny('Exalted Sunborn', 0);
    s.setup({ type: 'counter', seat: 0, iid: map, kind: 'landmark', delta: 2 });
    order(s);
    s.will(/scry/i, (q) => (q.kind === 'order_library' ? { top: q.cards, away: [] } : true), 0, true);
    s.put(sun, 0, { alt: 'warp' }, { pay: n(2, 'Plains') }); s.settle(); s.show('warped');
    s.abilities('Treasure Map');
    s.use(map, idx(s, map), 0, { pay: ['Plains'] }); s.settle(); s.show('Map activated'); chars(s, map); s.note(`face ${s.t.cards[map].faceIndex} counters ${JSON.stringify(s.t.cards[map].counters)}; Treasures ${perms(s, 'Treasure').length}`);
    adv(s, 'end'); s.show('end step'); s.settle(); s.show('after end step'); zone(s, 'exile'); s.note(`zone of Sunborn ${s.zoneOf(sun)}`);
    for (let i = 0; i < 3 && !(s.t.turn === 5 && s.t.step === 'main1'); i++) s.to('next_turn'); s.note(`turn ${s.t.turn} active ${s.t.activeSeat} step ${s.t.step}`); s.show('turn 5');
    s.note(`cost now ${s.cost(sun, 0)?.lines.join(' ')}`);
    s.put(sun, 0, {}, { from: 'exile', pay: [...n(3, 'Plains'), 'Treasure:W', 'Treasure:W'] }); s.settle(); s.show('Sunborn cast'); s.note(`Treasures ${perms(s, 'Treasure').length}`);
    const cove = map; s.abilities(cove); s.will(/sacrifice/i, (q) => [q.among[0]], 0);
    s.use(cove, 1, 0, { face: 1, pay: [] }); s.settle(); s.show('Cove ability'); zone(s, 'hand'); s.note(`Treasures ${perms(s, 'Treasure').length}`);
    adv(s, 'end'); s.settle(); s.show('end step of turn 5'); zone(s, 'exile'); s.note(`turn ${s.t.turn} ${s.t.step}; zone of Sunborn ${s.zoneOf(sun)}`);
  },
  'R3-092': () => {
    const s = new Stage('R3-092', [{ battlefield: ['Beorn the Fierce', 'Lab Elf', ...n(5, 'Forest')], hand: ['Roaming Throne', 'Mosswort Bridge'], library: ['Vorinclex, Monstrous Raider'] }, {}]);
    const elf = bf(s, 'Lab Elf'), beorn = bf(s, 'Beorn the Fierce');
    order(s);
    s.will(/creature type/i, (q) => (q.kind === 'choose_option' ? q.options.indexOf('Bear') : 'Bear'), 0);
    s.put('Roaming Throne', 0, {}, { pay: n(4, 'Forest') }); s.settle(); const th = bf(s, 'Roaming Throne'); s.show('Throne'); chars(s, th);
    const vor = s.t.players[0].zones.library[0];
    s.will(/hideaway|exile one|look at/i, (q) => { s.note(`hideaway: ${q.kind} ${q.text} [${(q.cards ?? q.among ?? []).map((i) => s.name(i)).join(', ')}]`); const c = q.cards ?? q.among; return q.kind === 'dig' ? { top: [vor], away: c.filter((i) => i !== vor) } : q.kind === 'order_library' ? { top: [vor], away: c.filter((i) => i !== vor) } : [vor]; }, 0, true);
    s.land('Mosswort Bridge'); s.show('Bridge played'); s.settle(); s.show('hideaway resolved'); zone(s, 'exile'); s.note(`Vorinclex faceDown ${s.t.cards[vor].faceDown}`);
    let k = 0;
    s.will(/Beorn/i, (q) => { k++; const w = k === 1 ? elf : th; s.note(`Beorn target question ${k}: offered ${q.among.map((i) => s.label(i)).join(', ')}; answering ${s.label(w)}`); return [w]; }, 0, true);
    s.note(`hand size before combat ${s.t.players[0].zones.hand.length}`);
    s.will(/which creatures/i, () => [], 0, true);
    adv(s, 'beginning_of_combat'); s.show('Beorn triggers'); s.resolveTop(); s.show('first resolved'); zone(s, 'hand'); s.resolveTop(); s.show('second resolved'); zone(s, 'hand'); chars(s, elf); chars(s, th);
    s.to('next_turn'); s.to('next_turn'); s.note(`turn ${s.t.turn} active ${s.t.activeSeat} step ${s.t.step}`); s.show('turn 5'); chars(s, elf);
    const br = bf(s, 'Mosswort Bridge'); s.abilities(br);
    const f = perms(s, 'Forest')[0]; s.use(f, 0, 0);
    s.will(/play|cast|Mosswort|exiled card/i, (q) => (q.kind === 'may' ? true : q.among ? [vor] : 0), 0, true);
    const last = s.behaviourOf(s.t.cards[br].defId).faces[0].abilities.map((a, i) => (a.kind === 'activated' && !a.isManaAbility ? i : -1)).filter((i) => i >= 0).pop();
    s.use(br, last, 0, { pay: [] }); s.show('Bridge activated'); s.resolveTop(); s.show('ability resolved'); s.settle(); s.show('end'); s.note(`Vorinclex zone ${s.zoneOf(vor)} controller ${s.t.players[s.t.cards[vor].controller].name}`); zone(s, 'exile');
    if (s.zoneOf(vor) === 'exile') { s.note('try casting it from exile without paying'); s.put(vor, 0, { free: true }, { from: 'exile', pay: [] }); s.settle(); s.show('after'); }
  },
  'R3-093': () => {
    const s = new Stage('R3-093', [{ battlefield: ['Determined Iteration', 'Loyal Apprentice', ...n(3, 'Island')], command: ['Grazilaxx, Illithid Scholar'] }, { battlefield: ['Lab Dragon'] }]);
    order(s, /Determined|populate/i, /Apprentice|Thopter/i);
    s.put('Grazilaxx, Illithid Scholar', 0, {}, { pay: n(3, 'Island') }); s.settle(); s.show('Grazilaxx');
    let thA;
    s.will(/populate|token to copy|which creature token/i, (q) => { s.note(`populate offered: ${q.among.map((i) => s.label(i)).join(', ')}`); return [q.among[0]]; }, 0);
    const th = () => perms(s, 'Thopter'); const dr = bf(s, 'Lab Dragon', 1), la = bf(s, 'Loyal Apprentice');
    s.will(/which creatures/i, () => { th().forEach((i) => chars(s, i)); return [la, ...th()]; }, 0);
    s.will(/block with/i, () => [dr], 1); s.will(/which attacker|blocks? which|to block/i, 2, 1);
    s.will(/return/i, true, 0); deals(s);
    adv(s, 'beginning_of_combat'); s.show('beginning of combat triggers'); s.resolveTop(); s.show('first resolved'); s.resolveTop(); s.show('second resolved; attacks and blocks'); zone(s, 'hand');
    s.resolveTop(); s.show('blocked trigger resolved'); zone(s, 'hand'); adv(s, 'main2'); s.settle(); s.show('after damage'); lives(s); zone(s, 'hand'); s.note(`Dragon damage ${s.snap?.overlay.damage[dr] ?? 0}`);
    adv(s, 'end'); s.settle(); s.show('end step');
  },
  'R3-094': () => {
    const s = new Stage('R3-094', [{ battlefield: ['Enduring Courage', ...n(5, 'Swamp'), 'Mountain', 'Mountain'], hand: ['Overlord of the Balemurk'], library: ['Loyal Apprentice'] }, { battlefield: ['Mountain', 'Mountain'], hand: ['Abrade'] }]);
    const co = bf(s, 'Enduring Courage');
    order(s, /^Overlord/, /^Enduring/);
    const app = s.t.players[0].zones.library[0];
    s.will(/return a non-Avatar/i, (q) => (q.kind === 'may' ? true : [app]), 0);
    s.will(/return a non-Avatar/i, (q) => (q.kind === 'may' ? false : []), 0);
    s.will(/which card|to (your )?hand/i, () => [app], 0);
    s.put('Overlord of the Balemurk', 0, {}, { pay: n(5, 'Swamp') }); s.resolveTop(); s.show('Overlord resolved, triggers');
    const ov = bf(s, 'Overlord of the Balemurk');
    give(s);
    s.will(/mode|choose 1/i, /damage/i, 1); s.will(/target/i, [co], 1);
    s.put('Abrade', 1, {}, { pay: ['Mountain', 'Mountain'] }); s.resolveTop(); s.show('Abrade resolved'); acts(s, { kind: 'hold', seat: 1, on: false }, 'lowers the hand');
    s.resolveTop(); s.show('next'); s.resolveTop(); s.show('next'); chars(s, ov); s.settle(); s.show('mill over'); zone(s, 'hand'); zone(s, 'graveyard'); chars(s, ov); chars(s, bf(s, 'Enduring Courage'));
    s.put('Loyal Apprentice', 0, {}, { pay: ['Mountain', 'Mountain'] }); s.settle(); s.show('Apprentice'); const la = bf(s, 'Loyal Apprentice'); chars(s, la);
    deals(s); s.will(/block/i, () => [], 1, true); s.will(/which creatures/i, () => [], 0);
    s.rules = s.rules.filter((r) => !/which creatures/.test(String(r.when)));
    s.attack(['Overlord of the Balemurk', 'Loyal Apprentice']); s.show('attack'); if (s.t.step === 'declare_attackers') { s.settle(); if (s.t.step === 'declare_attackers') s.block([]); }
    adv(s, 'main2'); s.settle(); s.show('after combat'); lives(s);
  },
  'R3-095': () => {
    const s = new Stage('R3-095', [{ battlefield: ['Hallowed Haunting', 'Bow of Nylea', 'Arasta of the Endless Web', 'Branching Evolution', 'Determined Iteration', ...n(6, 'Island')], hand: ["Estrid's Invocation", 'Mirrormade'] }, {}, {}, {}]);
    const hh = bf(s, 'Hallowed Haunting'), ar = bf(s, 'Arasta of the Endless Web');
    order(s);
    s.will(/cop(y|ies)/i, (q) => { s.note(`copy offered: ${(q.among ?? []).map((i) => s.label(i)).join(', ')}`); return q.kind === 'may' ? true : [hh]; }, 0);
    s.will(/cop(y|ies)/i, (q) => { s.note(`copy offered: ${(q.among ?? []).map((i) => s.label(i)).join(', ')}`); return q.kind === 'may' ? false : []; }, 0);
    const spirits = () => { const l = s.t.players[0].zones.battlefield.filter((i) => /Spirit|Cleric/.test(s.name(i))); l.forEach((i) => chars(s, i)); };
    s.put("Estrid's Invocation", 0, {}, { pay: n(3, 'Island') }); s.show('Invocation cast'); s.resolveTop(); s.show('trigger resolved'); spirits(); s.resolveTop(); s.show('Invocation resolved'); spirits(); chars(s, ar);
    s.put('Mirrormade', 0, {}, { pay: n(3, 'Island') }); s.show('Mirrormade cast'); s.resolveTop(); s.resolveTop(); s.show('both triggers resolved'); spirits(); chars(s, ar); s.resolveTop(); s.show('Mirrormade resolved'); spirits(); chars(s, ar); s.settle(); s.show('end');
  },
  'R3-096': () => {
    const s = new Stage('R3-096', [{ battlefield: ['Vilis, Broker of Blood', 'Strionic Resonator', ...n(3, 'Swamp')] }, { battlefield: ['Lab Elf'] }]);
    const v = bf(s, 'Vilis, Broker of Blood'), sr = bf(s, 'Strionic Resonator'), elf = bf(s, 'Lab Elf', 1);
    order(s); s.abilities('Vilis, Broker of Blood');
    s.will(/target/i, [elf], 0);
    s.use(v, idx(s, v), 0, { pay: ['Swamp'] }); s.show('Vilis activated'); lives(s);
    s.abilities('Strionic Resonator');
    s.note('first try: the -1/-1 ability');
    s.will(/target/i, (q) => { const items = s.snap.stack.items; s.note(`Resonator may target: ${q.among.map((i) => { const it = items.find((x) => x.id === i); return it ? `${it.text} (${it.kind})` : s.label(i); }).join(' | ')}`); const ab = q.among.find((i) => items.find((x) => x.id === i)?.kind === 'ability' || /-1\/-1/.test(items.find((x) => x.id === i)?.text ?? '')); if (ab) { s.note('the activated ability IS offered; not chosen here'); } else s.note('the activated ability is not offered'); return [q.among.find((i) => items.find((x) => x.id === i)?.kind !== 'ability') ?? q.among[0]]; }, 0);
    s.use(sr, idx(s, sr), 0, { pay: ['Swamp', 'Swamp'] }); s.show('Resonator activated'); s.note(`stack: ${s.snap.stack.items.map((i) => `${i.text} [${i.kind}]`).join(' | ')}`);
    s.resolveTop(); s.show('Resonator resolved'); lives(s); s.resolveTop(); s.show('copy resolved'); zone(s, 'hand'); s.resolveTop(); s.show('original draw resolved'); zone(s, 'hand'); s.settle(); s.show('end'); lives(s); zone(s, 'graveyard', 1);
  },
  'R3-097': () => {
    const s = new Stage('R3-097', [{ battlefield: ['Extinguisher Battleship', 'Lab Dragon', ...n(3, 'Mountain')], hand: ['Cursed Mirror'] }, { battlefield: ['Lab Bear', 'Lab Relic'] }]);
    const ship = bf(s, 'Extinguisher Battleship'), dr = bf(s, 'Lab Dragon'), relic = bf(s, 'Lab Relic', 1), mir = s.findAny('Cursed Mirror', 0);
    s.setup({ type: 'counter', seat: 0, iid: ship, kind: 'charge', delta: 5 });
    order(s);
    s.will(/cop(y|ies)/i, (q) => { s.note(`copy offered: ${(q.among ?? []).map((i) => s.label(i)).join(', ')}`); return q.kind === 'may' ? true : [ship]; }, 0);
    s.will(/target/i, [relic], 0);
    s.put(mir, 0, {}, { pay: n(3, 'Mountain') }); s.resolveTop(); s.show('Mirror resolved, trigger'); chars(s, mir); s.note(`counters ${JSON.stringify(s.t.cards[mir].counters)}`);
    s.settle(); s.show('trigger resolved'); chars(s, ship); chars(s, dr); chars(s, mir); s.note(`damage: ship ${s.snap?.overlay.damage[ship] ?? 0}, dragon ${s.snap?.overlay.damage[dr] ?? 0}, mirror ${s.snap?.overlay.damage[mir] ?? 0}`);
    s.abilities(mir);
    const st = s.behaviourOf(s.t.cards[mir].copyOf ?? s.t.cards[mir].defId).faces[0].abilities.findIndex((a) => a.kind === 'activated' && /station/.test(JSON.stringify(a)));
    s.will(/station|tap/i, () => [dr], 0);
    s.use(mir, st, 0); s.settle(); s.show('stationed'); chars(s, mir);
    deals(s); s.will(/block/i, () => [], 1, true);
    s.attack([mir, ship]); s.show('attack'); if (s.t.step === 'declare_attackers') s.block([]); adv(s, 'main2'); s.settle(); s.show('after damage'); lives(s);
    adv(s, 'next_turn'); s.show('after cleanup'); chars(s, mir); chars(s, ship); s.note(`Mirror counters ${JSON.stringify(s.t.cards[mir].counters)}`); s.abilities(mir);
  },
  'R3-098': () => {
    const s = new Stage('R3-098', [{ battlefield: ['Midnight Crusader Shuttle', 'Cybership', ...n(3, 'Lab Bear')] }, { battlefield: ['Lab Dragon'], library: ['Forest', 'Lab Elf'] }, { battlefield: ['Lab Elf'] }]);
    const sh = bf(s, 'Midnight Crusader Shuttle'), cy = bf(s, 'Cybership'), bears = perms(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1);
    const crew = (v) => { s.abilities(v); return s.behaviourOf(s.t.cards[v].defId).faces[0].abilities.findIndex((a) => a.kind === 'activated' && /crew/i.test(JSON.stringify(a.costs))); };
    order(s);
    const c1 = crew(cy), c2 = crew(sh);
    let crewWith = [bears[0], bears[1]];
    s.will(/crew/i, (q) => { s.note(`crew offered: ${q.among.map((i) => s.label(i)).join(', ')}`); return crewWith; }, 0, true);
    s.use(cy, c1, 0); s.settle(); s.show('Cybership crewed');
    crewWith = [bears[2]]; s.use(sh, c2, 0); s.settle(); s.show('Shuttle crewed');
    s.will(/Shuttle — choose one/i, 1, 1);
    s.will(/Midnight Crusader Shuttle/i, (q) => { if (q.kind === 'choose_option') { s.note(`choice options: ${JSON.stringify(q.options)}`); return 0; } if (q.among) { s.note(`creature offered to ${s.t.players[s.snap.pending.seat].name}: ${q.among.map((i) => s.label(i)).join(', ')}`); return [q.among.includes(dr) ? dr : q.among[0]]; } return true; }, undefined, true);
    s.will(/block/i, () => [], undefined, true); deals(s);
    s.attack([sh, cy]); s.show('attack'); s.resolveTop(); s.show('Shuttle trigger resolved'); chars(s, dr);
    if (s.t.step === 'declare_attackers') s.block([]); s.show('after blocks / damage'); adv(s, 'main2'); s.settle(); s.show('main 2'); lives(s);
    const down = s.t.players.flatMap((p) => p.zones.battlefield).filter((i) => s.t.cards[i].faceDown && s.t.cards[i].controller === 0);
    s.note(`face-down creatures: ${down.length}`); down.forEach((i) => chars(s, i));
    crewWith = [down[0]]; s.use(sh, c2, 0); s.settle(); s.show('Shuttle crewed again');
    adv(s, 'next_turn'); s.show('after cleanup'); lives(s); chars(s, dr); chars(s, sh); zone(s, 'battlefield', 1);
  },
  'R3-099': () => {
    const s = new Stage('R3-099', [{ battlefield: ['Kodama of the West Tree', 'Nissa, Who Shakes the World', 'Forest', 'Forest', 'Mountain', 'Mountain'], hand: ['Toph, Greatest Earthbender'] }, { battlefield: ['Lab Bear'] }]);
    const [a, b] = perms(s, 'Forest'), ni = bf(s, 'Nissa, Who Shakes the World'), bear = bf(s, 'Lab Bear', 1);
    s.setup({ type: 'counter', seat: 0, iid: ni, kind: 'loyalty', delta: 5 });
    s.note(`Nissa counters ${JSON.stringify(s.t.cards[ni].counters)}; Forest A = ${a}, Forest B = ${b}`);
    order(s); s.abilities(ni);
    s.will(/Toph|earthbend/i, (q) => { s.note(`Toph targets offered: ${q.among.map((i) => s.label(i)).join(', ')}`); return [b]; }, 0);
    s.put('Toph, Greatest Earthbender', 0, {}, { pay: ['Forest', 'Mountain', 'Mountain'] }); s.settle(); s.show('Toph'); chars(s, b);
    s.will(/Nissa|untap/i, () => [a], 0);
    s.use(ni, idx(s, ni), 0); s.settle(); s.show('Nissa +1'); chars(s, a); s.note(`Nissa counters ${JSON.stringify(s.t.cards[ni].counters)}`);
    let found = 0;
    s.will(/search/i, (q) => { if (q.kind === 'may') return true; if (q.kind === 'choose_option') return 0; const c = q.cards ?? q.among; found++; s.note(`search ${found}: ${q.text}`); return [c.find((i) => s.name(i) === 'Forest')]; }, 0, true);
    s.will(/block with/i, () => [bear], 1); s.will(/blocks which attacker/i, 1, 1);
    s.will(/divide .* damage/i, (q) => { s.note(`damage question: ${q.text}; parts ${q.parts.map((x) => x.label).join(' | ')}; preset ${q.preset}`); return q.preset; }, 0, true);
    deals(s);
    s.attack([a, b]); s.show('attack and block'); s.settle(); s.show('after combat'); adv(s, 'main2'); s.settle(); s.show('main 2'); lives(s); s.note(`Bear zone ${s.zoneOf(bear)}; Forests on battlefield ${perms(s, 'Forest').length}; searches ${found}`); s.note(`A ${a} tapped=${s.t.cards[a].tapped}; B tapped=${s.t.cards[b].tapped}`);
  },
  'R3-100': () => {
    const s = new Stage('R3-100', [{ battlefield: ['Kambal, Profiteering Mayor', 'Skullclamp', 'Swamp'] }, { battlefield: ['Mountain', 'Forest', 'Plains', 'Plains'], hand: ['Kitt Kanto, Mayhem Diva'] }]);
    order(s);
    s.will(/which creatures/i, () => [], 1, true);
    s.note('the script starts in your turn 3 and lets the game enter Opp\'s turn 4'); s.to('next_turn');
    s.note(`turn ${s.t.turn} active ${s.t.activeSeat} step ${s.t.step}`);
    s.will(/Kitt Kanto/i, (q) => { s.note(`Kitt Kanto question to ${s.t.players[s.snap.pending.seat].name}: ${q.kind} ${q.text} [${(q.among ?? []).map((i) => s.label(i)).join(', ')}]`); return q.kind === 'may' ? false : []; }, undefined, true);
    s.put('Kitt Kanto, Mayhem Diva', 1, {}, { pay: ['Mountain', 'Forest', 'Plains', 'Plains'] }); s.resolveTop(); s.show('Kitt Kanto resolved'); s.settle(); s.show('triggers resolved'); lives(s);
    adv(s, 'beginning_of_combat'); s.settle(); s.show('beginning of combat'); adv(s, 'end'); s.settle(); s.show('end step');
    for (let i = 0; i < 3 && !(s.t.turn === 5 && s.t.step === 'main1'); i++) s.to('next_turn');
    s.show('turn 5'); lives(s); zone(s, 'hand');
    const clamp = bf(s, 'Skullclamp'); const tok = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken && /Citizen/.test(s.name(i)));
    if (!tok) s.note('You have no Citizen token');
    else { s.abilities(clamp); s.will(/Skullclamp/i, () => [tok], 0); s.use(clamp, idx(s, clamp), 0, { pay: ['Swamp'] }); s.settle(); s.show('equipped'); zone(s, 'hand'); lives(s); zone(s, 'graveyard'); }
  },
  'R3-101': () => {
    const s = new Stage('R3-101', [{ battlefield: ['Plagon, Lord of the Beach', 'Wall of Omens', 'Forest', 'Plains', ...n(3, 'Island')], hand: ['Flawless Maneuver'], command: ['Arcades, the Strategist'] }, { battlefield: ['Lab Dragon'] }]);
    const pl = bf(s, 'Plagon, Lord of the Beach'), wall = bf(s, 'Wall of Omens'), dr = bf(s, 'Lab Dragon', 1);
    order(s); s.abilities(pl);
    s.put('Arcades, the Strategist', 0, {}, { pay: ['Forest', 'Plains', 'Island', 'Island'] }); s.settle(); s.show('Arcades'); zone(s, 'hand'); chars(s, pl); chars(s, wall);
    s.will(/Plagon/i, (q) => { s.note(`Plagon targets: ${q.among.map((i) => s.label(i)).join(', ')}`); return [pl]; }, 0);
    s.use(pl, idx(s, pl), 0, { pay: ['Island'] }); s.settle(); s.show('Plagon activated'); zone(s, 'hand'); chars(s, pl);
    s.will(/block with/i, () => [dr], 1); s.will(/blocks which attacker/i, 0, 1); deals(s);
    s.will(/which creatures/i, () => [pl, wall], 0);
    s.act({ kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [{ iid: pl, defender: 1 }, { iid: wall, defender: 1 }], blockers: [{ blocker: dr, attacker: pl }] }, 'attacks with Plagon and Wall of Omens; Lab Dragon blocks Plagon'); s.replies(); s.show('blocks');
    s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}; cost of Maneuver ${s.cost(s.findAny('Flawless Maneuver', 0), 0)?.lines.join(' ')}`);
    s.put('Flawless Maneuver', 0, { free: true }, { pay: [] }); s.settle(); s.show('Maneuver resolved'); chars(s, pl); chars(s, wall);
    adv(s, 'main2'); s.settle(); s.show('after damage'); lives(s); chars(s, pl); zone(s, 'graveyard'); zone(s, 'graveyard', 1); zone(s, 'hand');
  },
  'R3-102': () => {
    const s = new Stage('R3-102', [{ battlefield: ['Bristly Bill, Spine Sower', ...n(5, 'Forest')], hand: ['Ashaya, Soul of the Wild', 'Snakeskin Veil'] }, { battlefield: ['Lab Bear'] }, {}, {}]);
    const bill = bf(s, 'Bristly Bill, Spine Sower');
    order(s);
    s.will(/Bristly Bill/i, (q) => { s.note(`Bill targets: ${q.among.map((i) => s.label(i)).join(', ')}`); return [bf(s, 'Ashaya, Soul of the Wild')]; }, 0);
    s.put('Ashaya, Soul of the Wild', 0, {}, { pay: n(5, 'Forest') }); s.settle(); s.show('Ashaya'); const ash = bf(s, 'Ashaya, Soul of the Wild'); chars(s, ash); chars(s, bill);
    s.abilities(ash); s.note('try to tap Ashaya for {G}'); s.note('index 2 is the Forest mana ability the land type gives (the printed list has two statics)'); s.use(ash, 2, 0, { pay: [] }); s.show('after try'); chars(s, ash);
    s.abilities(bill); s.use(bill, 2, 0, { pay: [] });
    s.will(/Snakeskin/i, () => [ash], 0);
    s.put('Snakeskin Veil', 0, {}, { pay: [] }); s.settle(); s.show('Veil resolved'); chars(s, ash); s.note(`Bill tapped ${s.t.cards[bill].tapped}`);
  },
  'R3-103': () => {
    const s = new Stage('R3-103', [{ battlefield: ['Mountain', 'Forest', 'Plains', 'Plains'], hand: ['Kitt Kanto, Mayhem Diva'] }, { battlefield: ['Lab Bear'] }]);
    const bear = bf(s, 'Lab Bear', 1);
    order(s);
    let use = false;
    s.will(/Kitt Kanto/i, (q) => { s.note(`Kitt Kanto question to ${s.t.players[s.snap.pending.seat].name}: ${q.kind} ${q.text} [${(q.among ?? []).map((i) => s.label(i)).join(', ')}]`); if (q.kind === 'may') return use; if (!use) return []; if (q.among.includes(bear)) return [bear]; return q.among.slice(0, 2); }, undefined, true);
    s.will(/which creatures/i, () => [], 0, true);
    s.put('Kitt Kanto, Mayhem Diva', 0, {}, { pay: ['Mountain', 'Forest', 'Plains', 'Plains'] }); s.settle(); s.show('Kitt Kanto'); const kk = bf(s, 'Kitt Kanto, Mayhem Diva');
    adv(s, 'beginning_of_combat'); s.settle(); s.show('own combat trigger resolved'); 
    s.to('next_turn'); s.show('turn 4'); s.note(`turn ${s.t.turn} active ${s.t.activeSeat} step ${s.t.step}`);
    use = true; const tok = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken);
    s.rules = s.rules.filter((r) => !/which creatures/.test(String(r.when)));
    let tries = 0; s.will(/which creatures|goaded|must attack/i, (q) => { tries++; s.note(`attack question ${tries}: ${q.text} [${(q.among ?? []).map((i) => s.label(i)).join(', ')}] min ${q.min}`); return tries === 1 ? [] : [bear]; }, 1, true);
    adv(s, 'beginning_of_combat'); s.show('beginning of combat'); s.settle(); s.show('trigger resolved'); chars(s, bear); chars(s, kk); chars(s, tok);
    use = false; s.note(`turn ${s.t.turn}, step ${s.t.step}`);
    for (let i = 0; i < 3 && s.t.turn === 4; i++) adv(s, 'next_turn'); s.show('turn 4 finished'); lives(s);
  },
  'R3-104': () => {
    const s = new Stage('R3-104', [{ battlefield: ['Tyvar the Bellicose', "Morcant's Loyalist", 'Priest of Titania'], hand: ['Branching Evolution'] }, { battlefield: ['Danny Pink', 'Lab Dragon'] }]);
    const ty = bf(s, 'Tyvar the Bellicose'), lo = bf(s, "Morcant's Loyalist"), pr = bf(s, 'Priest of Titania'), dp = bf(s, 'Danny Pink', 1), dr = bf(s, 'Lab Dragon', 1);
    order(s); s.abilities(pr);
    s.put('Branching Evolution', 0, {}, { pay: ['Priest of Titania'] }); s.settle(); s.show('Evolution'); chars(s, pr); chars(s, ty); chars(s, lo);
    s.will(/block with/i, () => [dp, dr], 1); s.will(/Danny Pink blocks which/i, 0, 1); s.will(/Lab Dragon blocks which/i, 1, 1); deals(s);
    s.will(/Loyalist/i, (q) => { s.note(`Loyalist targets: ${(q.among ?? []).map((i) => s.label(i)).join(', ')}`); return q.kind === 'may' ? true : [ty]; }, 0);
    s.act({ kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [{ iid: ty, defender: 1 }, { iid: lo, defender: 1 }], blockers: [{ blocker: dp, attacker: ty }, { blocker: dr, attacker: lo }] }, 'attacks with Tyvar and Loyalist; Danny Pink blocks Tyvar, Lab Dragon blocks the Loyalist'); s.replies(); s.show('blocks');
    adv(s, 'combat_damage'); s.settle(); s.show('after damage'); zone(s, 'graveyard'); zone(s, 'hand'); lives(s); chars(s, dp); s.note(`Tyvar zone ${s.zoneOf(ty)}`);
  },
  'R3-105': () => {
    const s = new Stage('R3-105', [{ battlefield: ['Beorn the Fierce', 'Lab Bear', 'Lab Elf', ...n(3, 'Forest')], hand: ["Tyvar's Stand"] }, { battlefield: ['Lab Dragon', 'Mountain', 'Mountain'], hand: ['Abrade'] }]);
    const elf = bf(s, 'Lab Elf'), dr = bf(s, 'Lab Dragon', 1);
    order(s);
    deals(s); s.will(/divide/i, (q) => { s.note(`divide: ${q.text}; preset ${q.preset}`); return q.preset; }, undefined, true);
    s.will(/block with/i, () => [dr], 1); s.will(/blocks which attacker/i, 0, 1); s.will(/which creatures/i, () => [elf], 0);
    s.will(/Beorn/i, (q) => { s.note(`Beorn targets: ${q.among.map((i) => s.label(i)).join(', ')}`); return [elf]; }, 0);
    adv(s, 'beginning_of_combat'); s.show('Beorn trigger');
    give(s);
    s.will(/choose 1 for Abrade/i, /damage/i, 1); s.will(/for Abrade/i, () => [elf], 1);
    s.put('Abrade', 1, {}, { pay: ['Mountain', 'Mountain'] }); s.show('Abrade cast');
    s.act({ kind: 'hold', seat: 1, on: false }, 'lowers the hand'); if (s.snap?.stack.priority === 1) s.pass();
    s.will(/Tyvar/i, () => [elf], 0);
    s.put("Tyvar's Stand", 0, { x: 2 }, { pay: n(3, 'Forest') }); s.show("Tyvar's Stand cast");
    s.resolveTop(); s.show('Stand resolved'); chars(s, elf); s.resolveTop(); s.show('Abrade resolved'); chars(s, elf); s.resolveTop(); s.show('Beorn trigger resolved'); chars(s, elf); zone(s, 'hand');
    if (s.t.turn === 3 && ['beginning_of_combat', 'main1'].includes(s.t.step)) s.attack(['Lab Elf']); s.show('attack'); adv(s, 'main2'); s.settle(); s.show('after damage'); lives(s); chars(s, elf); s.note(`Dragon damage ${s.snap?.overlay.damage[dr] ?? 0}; Elf damage ${s.snap?.overlay.damage[elf] ?? 0}`);
    adv(s, 'next_turn'); s.show('after cleanup'); chars(s, elf); zone(s, 'graveyard'); zone(s, 'graveyard', 1);
  },
  'R3-106': () => {
    const s = new Stage('R3-106', [{ battlefield: ['Bow of Nylea', 'Lab Bear', ...n(3, 'Forest')], hand: ['Snakeskin Veil'] }, { battlefield: ['Arcades, the Strategist', 'Mountain', 'Mountain'], hand: ['Abrade'] }]);
    const bear = bf(s, 'Lab Bear'), ar = bf(s, 'Arcades, the Strategist', 1), bow = bf(s, 'Bow of Nylea');
    order(s); deals(s); s.abilities(bow);
    s.will(/divide/i, (q) => { s.note(`divide: ${q.text}; preset ${q.preset}`); return q.preset; }, undefined, true);
    s.will(/block with/i, () => [ar], 1); s.will(/which creatures/i, () => [bear], 0);
    s.act({ kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [{ iid: bear, defender: 1 }], blockers: [{ blocker: ar, attacker: bear }] }, 'attacks with Lab Bear; Arcades blocks it'); s.replies(); s.show('blocks'); chars(s, bear); chars(s, ar);
    give(s);
    s.will(/choose 1 for Abrade/i, /damage/i, 1); s.will(/for Abrade/i, () => [bear], 1);
    s.put('Abrade', 1, {}, { pay: ['Mountain', 'Mountain'] }); s.show('Abrade cast');
    s.act({ kind: 'hold', seat: 1, on: false }, 'lowers the hand'); if (s.snap?.stack.priority === 1) s.pass();
    s.will(/Snakeskin/i, () => [bear], 0);
    s.put('Snakeskin Veil', 0, {}, { pay: ['Forest'] }); s.resolveTop(); s.show('Veil resolved'); s.resolveTop(); s.show('Abrade resolved'); chars(s, bear);
    s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`);
    s.will(/choose 1 for Bow|Bow of Nylea — choose/i, /counter on/i, 0); s.will(/Bow of Nylea/i, () => [bear], 0);
    s.use(bow, idx(s, bow), 0, { pay: ['Forest', 'Forest'] }); s.show('Bow activated'); s.resolveTop(); s.show('Bow resolved'); chars(s, bear);
    adv(s, 'main2'); s.settle(); s.show('after damage'); lives(s); zone(s, 'graveyard'); zone(s, 'graveyard', 1); s.note(`Arcades damage ${s.snap?.overlay.damage[ar] ?? 0}; Bear damage ${s.snap?.overlay.damage[bear] ?? 0}`);
    adv(s, 'next_turn'); s.show('turn over'); chars(s, bear);
  },
  'R3-107': () => {
    const s = new Stage('R3-107', [{ battlefield: ['Danny Pink', 'Displacer Kitten', 'Arasta of the Endless Web', 'Bow of Nylea', 'Lab Bear', ...n(3, 'Forest')], hand: ['Snakeskin Veil'] }, { battlefield: ['Mountain', 'Mountain'], hand: ['Abrade'] }]);
    const dp = bf(s, 'Danny Pink'), bear = bf(s, 'Lab Bear'), ar = bf(s, 'Arasta of the Endless Web'), bow = bf(s, 'Bow of Nylea');
    order(s); deals(s);
    s.will(/mentor|Danny Pink/i, (q) => { s.note(`${q.text} [${(q.among ?? []).map((i) => s.label(i)).join(', ')}]`); return q.kind === 'may' ? true : [bear]; }, 0);
    s.will(/which creatures/i, () => [dp, bear], 0);
    s.attack(['Danny Pink', 'Lab Bear']); s.show('attack'); s.settle(); s.show('Mentor and draw resolved'); chars(s, bear); zone(s, 'hand');
    give(s);
    s.will(/choose 1 for Abrade/i, /damage/i, 1); s.will(/for Abrade/i, () => [bear], 1);
    s.put('Abrade', 1, {}, { pay: ['Mountain', 'Mountain'] }); s.show('Abrade cast'); s.resolveTop(); s.show('Arasta trigger resolved');
    s.act({ kind: 'hold', seat: 1, on: false }, 'lowers the hand'); if (s.snap?.stack.priority === 1) s.pass();
    s.note(`priority ${s.t.players[s.snap?.stack.priority]?.name}`);
    s.will(/Snakeskin/i, () => [ar], 0);
    s.will(/Displacer Kitten/i, (q) => { s.note(`Kitten: ${q.kind} [${(q.among ?? []).map((i) => s.label(i)).join(', ')}]`); return q.kind === 'may' ? true : [bear]; }, 0, true);
    s.put('Snakeskin Veil', 0, {}, { pay: ['Forest'] }); s.show('Veil cast'); s.settle(); s.show('all resolved'); chars(s, bear); chars(s, ar); zone(s, 'graveyard'); zone(s, 'graveyard', 1); zone(s, 'hand');
    s.note(`step ${s.t.step}`);
    s.will(/choose 1 for Bow|Bow of Nylea — choose/i, /counter on/i, 0); s.will(/Bow of Nylea/i, () => [bear], 0);
    s.use(bow, idx(s, bow), 0, { pay: ['Forest', 'Forest'] }); s.settle(); s.show('Bow resolved'); chars(s, bear);
    s.will(/block/i, () => [], 1, true);
    adv(s, 'main2'); s.settle(); s.show('after damage'); lives(s);
  },
  'R3-108': () => { const run = (tryUpkeep) => {
    const s = new Stage('R3-108', [{ battlefield: ['Heliod, the Radiant Dawn', ...n(8, 'Island')], hand: ['Mirrormade'] }, { battlefield: ['Lab Relic'] }]);
    const he = bf(s, 'Heliod, the Radiant Dawn // Heliod, the Warped Eclipse') ?? bf(s, 'Heliod, the Radiant Dawn'), mm = s.findAny('Mirrormade', 0), relic = bf(s, 'Lab Relic', 1);
    order(s);
    let target = he;
    s.will(/cop(y|ies)|enters as/i, (q) => { s.note(`copy offered: ${q.among.map((i) => s.label(i)).join(', ')}`); return [target]; }, 0, true);
    s.will(/legend/i, (q) => { s.note(`legend rule: ${q.text} [${(q.among ?? []).map((i) => `${s.label(i)} ${i}`).join(', ')}]`); return [he]; }, 0, true);
    s.will(/target/i, (q) => { s.note(`targets: ${q.among.map((i) => s.label(i)).join(', ')}`); return [mm]; }, 0);
    s.put(mm, 0, {}, { pay: n(3, 'Island') }); s.resolveTop(); s.show('Mirrormade resolved'); s.settle(); s.show('trigger resolved'); zone(s, 'hand'); zone(s, 'graveyard');
    s.abilities(he); s.will(/pay 2 life/i, true, 0); s.use(he, idx(s, he), 0, { pay: n(3, 'Island') }); s.settle(); s.show('transform'); chars(s, he);
    adv(s, 'end'); s.note(`turn ${s.t.turn} ${s.t.step}`);
    s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'upkeep' }, 'ends the turn: goes to upkeep'); s.replies(); s.show("Opp's turn");
    s.note(`turn ${s.t.turn} active ${s.t.activeSeat} step ${s.t.step}`);
    give(s, 0); zone(s, 'hand');
    s.note(`cost of Mirrormade ${s.cost(mm, 0)?.lines.join(' ')}`);
    if (tryUpkeep) { s.note('try in upkeep'); s.put(mm, 0, {}, { pay: ['Island', 'Island'] }); s.show('after the upkeep try'); s.note(`spells on the stack: ${s.snap?.stack.items.length}`); zone(s, 'hand'); return true; }
    s.act({ kind: 'hold', seat: 0, on: false }, 'lowers the hand');
    s.act({ kind: 'advance', seat: 1, until: 'draw' }, 'goes to draw'); s.replies(); s.show('draw step'); s.note(`turn ${s.t.turn} step ${s.t.step}; Opp hand ${s.t.players[1].zones.hand.length}`);
    give(s, 0); s.note(`cost of Mirrormade ${s.cost(mm, 0)?.lines.join(' ')}`);
    target = relic; s.put(mm, 0, {}, { pay: ['Island', 'Island'] }); s.show('cast in draw step'); s.resolveTop(); s.show('resolved'); chars(s, mm); zone(s, 'hand');
  }; if (run(true)) { console.log('# CHANGED: the upkeep try was not refused (the spell went on the stack), so the draw-step part is played on a second fresh copy of the same setup, without the upkeep try'); run(false); } },
  'R3-109': () => {
    const s = new Stage('R3-109', [{ battlefield: n(6, 'Mountain'), hand: ['Jeering Instigator'] }, { battlefield: ['Lab Dragon', 'Mountain', 'Mountain'], hand: ['Abrade'] }]);
    const dr = bf(s, 'Lab Dragon', 1), ji = s.findAny('Jeering Instigator', 0);
    s.setup({ type: 'tap', seat: 1, iids: [dr], tapped: true });
    order(s);
    s.put(ji, 0, { faceDown: 'morph' }, { pay: n(3, 'Mountain') }); s.settle(); s.show('face down');
    s.will(/Jeering|Instigator/i, (q) => { s.note(`Instigator: ${q.kind} ${q.text} [${(q.among ?? []).map((i) => s.label(i)).join(', ')}]`); return q.kind === 'may' ? true : [dr]; }, 0);
    s.act({ kind: 'turn_face_up', seat: 0, iid: ji, pay: { sources: s.sources(n(3, 'Mountain'), 0) } }, 'turns Jeering Instigator face up, 3 Mountains'); s.replies(); s.show('turned face up');
    give(s);
    s.will(/choose 1 for Abrade/i, /damage/i, 1); s.will(/for Abrade/i, () => [ji], 1);
    s.put('Abrade', 1, {}, { pay: ['Mountain', 'Mountain'] }); s.show('Abrade cast'); s.act({ kind: 'hold', seat: 1, on: false }, 'lowers the hand');
    s.resolveTop(); s.show('Abrade resolved'); s.resolveTop(); s.show('trigger resolved'); chars(s, dr); zone(s, 'graveyard');
    deals(s); s.will(/which creatures/i, (q) => { s.note(`attack offered: ${q.among.map((i) => s.label(i)).join(', ')}`); return [dr]; }, 0); s.will(/block/i, () => [], 1, true);
    s.attack([dr]); s.show('attack'); adv(s, 'main2'); s.settle(); s.show('after damage'); lives(s); chars(s, dr); adv(s, 'next_turn'); s.show('after cleanup'); chars(s, dr);
  },
  'R3-110': () => {
    const s = new Stage('R3-110', [{ battlefield: ['Loyal Apprentice', ...n(4, 'Swamp'), ...n(6, 'Mountain')], hand: ['My Precious // Allure of Power'], command: ['Ingris Stingerquill'] }, { battlefield: ['Mountain', 'Mountain'], hand: ['Abrade'] }]);
    const app = bf(s, 'Loyal Apprentice'), card = s.t.players[0].zones.hand[0];
    order(s);
    s.put('Ingris Stingerquill', 0, {}, { pay: ['Swamp', 'Mountain', 'Mountain'] }); s.settle(); s.show('Ingris'); const ing = bf(s, 'Ingris Stingerquill');
    adv(s, 'beginning_of_combat'); s.show('Apprentice trigger');
    s.will(/sacrifice/i, (q) => { s.note(`sacrifice offered: ${q.among.map((i) => s.label(i)).join(', ')}`); return [ing]; }, 0);
    s.will(/command zone/i, (q) => (q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : [ing]), 0, true);
    s.abilities(card);
    s.put(card, 0, { half: 1 }, { pay: ['Swamp', 'Mountain'] }); s.show('Allure cast'); s.settle(); s.show('all resolved'); zone(s, 'command'); zone(s, 'exile'); zone(s, 'hand'); zone(s, 'graveyard');
    deals(s); s.will(/which creatures/i, () => [app], 0); s.will(/block/i, () => [], 1, true);
    s.attack(['Loyal Apprentice']); s.show('attack'); adv(s, 'main2'); s.settle(); if (s.t.step !== 'main2') adv(s, 'main2'); s.settle(); s.show('main 2'); lives(s);
    s.put(card, 0, { half: 0 }, { from: 'exile', pay: ['Swamp', 'Mountain', 'Mountain'] }); s.settle(); s.show('My Precious');
    s.abilities(card); s.will(/My Precious/i, (q) => (q.kind === 'may' ? true : [app]), 0);
    s.use(card, idx(s, card), 0, { pay: ['Swamp', 'Mountain'] }); s.settle(); s.show('equipped'); lives(s); chars(s, app);
    give(s);
    s.will(/choose 1 for Abrade/i, /damage/i, 1); s.will(/for Abrade/i, (q) => { s.note(`Abrade targets offered: ${q.among.map((i) => s.label(i)).join(', ')}`); return [app]; }, 1);
    s.put('Abrade', 1, {}, { pay: ['Mountain', 'Mountain'] }); s.show('after Abrade try'); s.settle(); s.show('end'); chars(s, app); zone(s, 'hand', 1); zone(s, 'graveyard', 1);
  },
});
