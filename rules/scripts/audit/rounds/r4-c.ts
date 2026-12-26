// @ts-nocheck
// a transcript script, run with tsx
import { Stage, play } from '../stage';
import { altCosts } from '../../../engine/altCosts';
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
const dmg = (s: Stage) => { if (s.t.step === 'declare_attackers') s.block([]); if (['declare_attackers', 'declare_blockers'].includes(s.t.step!)) adv(s, 'main2'); };
const noAttack = (s: Stage) => { s.will(/attack .*which creatures|attack with which/i, () => [], undefined, true); };
const noBlock = (s: Stage, seat: number) => s.will(/block/i, () => [], seat, true);
const alts = (s: Stage, name: string, seat = 0) => { const iid = s.findAny(name, seat); s.note(`alternative costs offered for ${name} (in ${s.zoneOf(iid)}): ${altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, seat, iid).map((a) => a.label).join(' | ') || 'none'}`); };
const goTurn = (s: Stage, k: number) => { for (let i = 0; i < 4 && s.t.turn < k; i++) s.to('next_turn'); s.note(`now turn ${s.t.turn}, ${s.t.players[s.t.activeSeat].name}, ${s.t.step}`); };
const main2 = (s: Stage) => { if (s.t.step !== 'main2') adv(s, 'main2'); };
const hold = (s: Stage, seat = 1) => s.act({ kind: 'hold', seat, mode: 'all' }, 'raises a hand (hold all)');
const lower = (s: Stage, seat = 1) => s.act({ kind: 'hold', seat, on: false }, 'lowers the hand');
const give = (s: Stage, seat = 1) => { hold(s, seat); if (s.snap?.stack.priority !== seat) s.pass(); s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`); };
const nextTurn = (s: Stage) => { s.to('next_turn'); s.note(`now turn ${s.t.turn}, ${s.t.players[s.t.activeSeat].name}, ${s.t.step}`); };

const tg = (s: Stage, ...list: any[]) => { for (const t of list) s.will(/target/i, Array.isArray(t) ? t : [t], undefined); return s; };
const zoneN = (s: Stage, seat = 0) => s.note(`${s.t.players[seat].name} hand ${s.t.players[seat].zones.hand.length}, library ${s.t.players[seat].zones.library.length}`);
const src = (s: Stage, ...ids: string[]) => ({ sources: ids.map((iid) => ({ iid, index: 0 })) });
const attackQ = (s: Stage, names: string[], whom: any, seat = 0) => {
  s.will(/attack .*which creatures|attack with which/i, (q) => { s.note(`attack question: ${q.text} [${q.among.map((i) => s.label(i)).join(', ')}]`); return names.map((x) => q.among.find((i) => s.label(i) === x)).filter(Boolean); }, seat);
  for (let i = 0; i < names.length; i++) s.will(/attack whom|whom/i, whom, seat);
};
const blockStep = (s: Stage, pairs: [string, string][], label: string) => { s.note(label); s.block(pairs); s.show(`after block try (step ${s.t.step})`); };

play({
  'R4-056': () => {
    const s = new Stage('R4-056', [{ battlefield: ['Spelunking', 'Sol Ring', ...n(7, 'Forest')], hand: ['Earthbending Student', 'Sowing Mycospawn', 'Llanowar Elves'] }, {}, {}, {}]);
    noAttack(s);
    const f = perms(s, 'Forest'), f1 = f[0];
    s.note(`F1..F7 = ${f.join(', ')}`);
    tg(s, [f1]);
    s.put('Earthbending Student', 0, {}, { pay: n(3, 'Forest') }); s.note(`F1 tapped ${!!s.t.cards[f1].tapped}`); s.resolveTop(); s.show('Student resolved'); s.resolveTop(); s.show('earthbend resolved'); chars(s, f1);
    tg(s, [f1]); order(s, /search/i, /exile/i);
    const myc = s.findAny('Sowing Mycospawn', 0);
    s.note(`cost line kicked: ${s.cost(myc, 0, { kicked: 1 })?.lines.join(' ')}`);
    s.will(/search/i, (q) => q.kind === 'search' ? [q.among[0]] : true, 0, true);
    s.put(myc, 0, { kicked: 1 }, { pay: ['Sol Ring', ...n(4, 'Forest')] }); s.show('Mycospawn cast, two triggers'); 
    s.resolveTop(); s.show('top trigger resolved (exile)'); zone(s, 'exile');
    s.resolveTop(); s.show('delayed return resolved'); chars(s, f1); s.note(`F1 zone ${s.zoneOf(f1)}`);
    s.resolveTop(); s.show('search resolved'); s.resolveTop(); s.show('Mycospawn resolved');
    const el = s.findAny('Llanowar Elves', 0);
    s.act({ kind: 'cast', seat: 0, iid: el, pay: src(s, f1) }, 'casts Llanowar Elves, tapping F1'); s.replies(); s.note(`F1 tapped ${!!s.t.cards[f1].tapped}`); s.settle(); s.show('end');
    for (const i of perms(s, 'Forest')) s.note(`Forest ${i} tapped ${!!s.t.cards[i].tapped}`);
    s.note(`lands you control: ${s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Forest').length}`);
  },
  'R4-057': () => {
    const s = new Stage('R4-057', [{ battlefield: ['Satyr Enchanter', ...n(9, 'Forest')], hand: ['Summon: Bahamut'] }, { battlefield: ['Lab Dragon', 'Lab Relic'] }, {}, {}]);
    noAttack(s); order(s);
    const dr = bf(s, 'Lab Dragon', 1), rel = bf(s, 'Lab Relic', 1);
    tg(s, [dr], [rel]);
    zoneN(s);
    s.put('Summon: Bahamut', 0, {}, { pay: n(9, 'Forest') }); s.show('Bahamut cast'); zoneN(s); s.resolveTop(); s.show('Satyr trigger resolved'); zoneN(s); s.resolveTop(); s.show('Bahamut resolved, chapter I'); zoneN(s); const bm = bf(s, 'Summon: Bahamut'); chars(s, bm);
    s.resolveTop(); s.show('chapter I resolved'); s.settle();
    for (let k = 0; k < 3; k++) { s.to('next_turn'); s.note(`now turn ${s.t.turn}, ${s.t.players[s.t.activeSeat].name}, ${s.t.step}; Bahamut counters ${JSON.stringify(s.t.cards[bm].counters)}; your hand ${s.t.players[0].zones.hand.length}`); }
    s.to('next_turn'); s.note(`now turn ${s.t.turn}, ${s.t.players[s.t.activeSeat].name}, ${s.t.step}`); s.show('your turn 7'); zoneN(s); chars(s, bm); zone(s, 'graveyard', 1);
  },
  'R4-058': () => {
    const s = new Stage('R4-058', [{ battlefield: ['Lab Bear', 'Lab Elf', 'Lab Dragon', ...n(5, 'Forest')], hand: ['Starfleet Communicator'] }, {}]);
    order(s); noBlock(s, 1);
    s.put('Starfleet Communicator', 0, {}, { pay: n(3, 'Forest') }); s.show('cast'); s.resolveTop(); s.show('cast trigger resolved'); s.resolveTop(); s.show('copy resolved'); s.resolveTop(); s.show('original resolved'); s.settle();
    const cs = s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Starfleet Communicator');
    for (const c of cs) s.note(`Communicator ${c} token ${!!s.t.cards[c].isToken}`);
    s.abilities('Starfleet Communicator');
    const bear = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf');
    for (const [c, who] of [[cs[0], bear], [cs[1], elf]]) { if (!c) continue; tg(s, [who]); s.use(c, kw(s, c, 'equip') >= 0 ? kw(s, c, 'equip') : idx(s, c), 0, { pay: ['Forest'] }); s.settle(); }
    s.show('equipped'); zoneN(s);
    let k = 0;
    s.will(/land/i, (q) => { k++; s.note(`land question #${k}: ${q.kind} ${q.text}`); if (k === 1) return q.kind === 'may' ? true : [q.among[0]]; return q.kind === 'may' ? false : []; }, 0, true);
    s.attack(['Lab Bear', 'Lab Elf', 'Lab Dragon']); s.show('attack, triggers'); s.resolveTop(); s.show('first trigger resolved'); zoneN(s); for (const i of perms(s, 'Forest')) s.note(`Forest ${i} tapped ${!!s.t.cards[i].tapped}`);
    s.resolveTop(); s.show('second trigger resolved'); zoneN(s); dmg(s); s.settle(); s.show('damage'); lives(s); zoneN(s);
  },
  'R4-059': () => {
    const s = new Stage('R4-059', [{ battlefield: ['Venerated Rotpriest', 'Guardian Project', ...n(8, 'Forest')], hand: ['Venerated Rotpriest', 'Vorinclex, Monstrous Raider', 'Snakeskin Veil'] }, {}]);
    order(s); noBlock(s, 1); deals(s);
    const pois = () => s.note(`Opp poison ${s.t.players[1].poison}, Opp life ${s.t.players[1].life}`);
    s.put('Venerated Rotpriest', 0, {}, { from: 'hand', pay: ['Forest'] }); s.settle(); s.show('Rotpriest B'); zoneN(s);
    s.put('Vorinclex, Monstrous Raider', 0, {}, { pay: n(6, 'Forest') }); s.settle(); s.show('Vorinclex'); zoneN(s);
    const vor = bf(s, 'Vorinclex, Monstrous Raider');
    tg(s, [vor], ['p1'], ['p1']);
    s.put('Snakeskin Veil', 0, {}, { pay: ['Forest'] }); s.show('Veil cast, triggers'); s.resolveTop(); pois(); s.resolveTop(); s.show('both triggers resolved'); pois(); s.resolveTop(); s.show('Veil resolved'); chars(s, vor);
    s.attack(['Vorinclex, Monstrous Raider', 'Venerated Rotpriest']); s.show('attack'); dmg(s); s.settle(); s.show('damage'); pois();
  },
  'R4-060': () => {
    const s = new Stage('R4-060', [{ battlefield: ['Guardian Project', ...n(7, 'Forest'), 'Swamp', 'Mountain'], hand: ['Bladewing, Deathless Tyrant', 'Elvish Mystic', 'Llanowar Elves'], graveyard: ['Elvish Mystic', 'Lab Bear', 'Lightning Bolt'] }, {}, {}]);
    order(s); noBlock(s, 1); noBlock(s, 2);
    s.put('Bladewing, Deathless Tyrant', 0, {}, { pay: ['Swamp', 'Mountain', ...n(5, 'Forest')] }); s.resolveTop(); s.show('Bladewing resolved, trigger'); zoneN(s); s.settle(); s.show('Project resolved'); zoneN(s);
    attackQ(s, ['Bladewing, Deathless Tyrant'], (q) => { s.note(`whom: ${q.kind} ${JSON.stringify(q.options ?? q.among)}`); return q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /Cara/.test(o))) : ['p2']; });
    s.attack(['Bladewing, Deathless Tyrant'], 2); s.show('attack Cara'); dmg(s); s.show('after damage'); s.settle(); s.show('Bladewing trigger resolved'); lives(s); zoneN(s); for (const i of s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].isToken)) chars(s, i);
    main2(s); s.note(`step ${s.t.step}`);
    s.put('Elvish Mystic', 0, {}, { from: 'hand', pay: ['Forest'] }); s.settle(); s.show('Mystic'); zoneN(s);
    s.put('Llanowar Elves', 0, {}, { pay: ['Forest'] }); s.settle(); s.show('Llanowar'); zoneN(s);
  },
  'R4-061': () => {
    const s = new Stage('R4-061', [{ battlefield: ['Beast Whisperer', "Innkeeper's Talent", ...n(8, 'Forest'), 'Swamp'], hand: ['Void Beckoner', 'Llanowar Elves'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }]);
    order(s); noAttack(s);
    const bw = bf(s, 'Beast Whisperer'), talent = bf(s, "Innkeeper's Talent");
    s.abilities("Innkeeper's Talent"); s.abilities('Void Beckoner');
    const lv = () => s.behaviourOf(s.t.cards[talent].defId).faces[0].abilities.map((a, i) => ({ a, i })).filter(({ a }) => a.kind === 'activated').map(({ i }) => i);
    s.use(talent, lv()[0], 0, { pay: ['Forest'] }); s.settle(); s.show('level 2'); s.note(`talent ${JSON.stringify(s.t.cards[talent])}`.slice(0, 300));
    s.use(talent, lv()[1], 0, { pay: n(4, 'Forest') }); s.settle(); s.show('level 3');
    const vb = s.findAny('Void Beckoner', 0);
    tg(s, [bw]); zoneN(s);
    s.use(vb, kw(s, vb, 'cycling'), 0, { zone: 'hand', pay: ['Swamp', 'Forest', 'Forest'] }); s.show('cycled'); zoneN(s); s.resolveTop(); s.show('cycle trigger resolved'); chars(s, bw); zoneN(s); s.resolveTop(); s.show('cycling draw resolved'); zoneN(s);
    s.put('Llanowar Elves', 0, {}, { pay: ['Forest'] }); s.show('Elves cast'); s.resolveTop(); s.show('Whisperer trigger resolved'); zoneN(s); s.resolveTop(); s.show('Elves resolved');
    tg(s, [bw]);
    s.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' }, 'goes to combat'); s.replies(); s.show(`combat trigger (step ${s.t.step})`); chars(s, bw);
    hold(s, 1); s.resolveTop(); s.show('Talent trigger resolved'); chars(s, bw);
    give(s, 1);
    tg(s, [bw]); s.will(/pay/i, false, 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.resolveTop(); s.show('after ward'); s.settle(); s.show('end'); chars(s, bw); zone(s, 'graveyard', 1);
  },
  'R4-062': () => {
    const s = new Stage('R4-062', [{ battlefield: ['Fable of the Mirror-Breaker // Reflection of Kiki-Jiki', "Dragonhawk, Fate's Tempest", 'Hellkite Tyrant', 'Mountain'], library: ['Mountain', 'Forest', 'Forest'] }, { battlefield: ['Lab Relic', 'Sol Ring'] }]);
    const fb = s.t.players[0].zones.battlefield[0];
    s.setup({ type: 'transform', seat: 0, iid: fb });
    order(s); noBlock(s, 1); deals(s);
    chars(s, fb);
    s.abilities(s.name(fb));
    const hk = bf(s, 'Hellkite Tyrant'), dh = bf(s, "Dragonhawk, Fate's Tempest");
    s.will(/target/i, (q) => { s.note(`Reflection target offered: ${q.among.map((i) => s.label(i)).join(', ')}${q.left ? `; greyed ${JSON.stringify(q.left)}` : ''}`); return [hk]; });
    const face = s.t.cards[fb].faceIndex ?? 0;
    s.use(fb, idx(s, fb, (a) => a.kind === 'activated' && !a.isManaAbility, face), 0, { face, pay: ['Mountain'] }); s.show('Reflection activated'); s.settle(); s.show('token made'); const tok = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken); chars(s, tok);
    s.attack([dh, hk, tok]); s.show('attack, trigger'); s.resolveTop(); s.show('Dragonhawk trigger resolved'); zone(s, 'exile');
    dmg(s); s.show('after damage'); lives(s); s.settle(); s.show('Tyrant triggers resolved'); lives(s);
    main2(s); const m = s.t.players[0].zones.exile.find((i) => s.name(i) === 'Mountain'); s.note(`step ${s.t.step}`);
    if (m) acts(s, { kind: 'play_land', seat: 0, iid: m }, 'plays the exiled Mountain'); s.show('land played'); zone(s, 'exile');
    adv(s, 'end'); s.show('end step'); s.note(`step ${s.t.step}, turn ${s.t.turn}`); s.settle(); s.show('end step triggers resolved'); lives(s); zone(s, 'exile'); zone(s, 'graveyard');
  },
  'R4-063': () => {
    const s = new Stage('R4-063', [{ battlefield: ["Nadier's Nightblade", 'Mondrak, Glory Dominus', ...n(3, 'Plains')], hand: ['Raise the Alarm'] }, { battlefield: ['Swamp', 'Swamp'], hand: ['Infernal Grasp'] }]);
    order(s); noAttack(s);
    s.put('Raise the Alarm', 0, {}, { pay: n(2, 'Plains') }); s.settle(); s.show('Alarm');
    const mon = bf(s, 'Mondrak, Glory Dominus'); s.abilities('Mondrak, Glory Dominus');
    s.will(/life/i, (q) => { s.note(`life question: ${q.kind} ${q.text} ${JSON.stringify(q.options ?? '')}`); return q.kind === 'may' ? true : q.kind === 'number' ? 2 : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /life/i.test(o))) : true; }, 0, true);
    s.will(/sacrifice/i, (q) => { const sold = q.among.filter((i) => s.name(i) === 'Soldier').slice(0, 2); s.note(`sacrifice offered: ${q.among.map((i) => s.name(i)).join(', ')}`); return sold; }, 0, true);
    s.use(mon, idx(s, mon), 0, { pay: ['Plains'] }); s.show('Mondrak ability activated'); lives(s);
    s.resolveTop(); lives(s); s.show('one resolved'); s.resolveTop(); lives(s); s.show('two resolved'); s.settle(); s.show('ability resolved'); chars(s, mon); lives(s);
    tg(s, [mon]); give(s, 1);
    s.put('Infernal Grasp', 1, {}, { pay: n(2, 'Swamp') }); s.show('Grasp cast'); s.settle(); s.show('Grasp resolved'); chars(s, mon); lives(s);
  },
  'R4-064': () => {
    const s = new Stage('R4-064', [{ battlefield: n(2, 'Forest'), hand: ['Burgeoning', 'Arboreal Grazer', 'Forest', 'Forest', 'Forest'] }, { hand: ['Forest', 'Forest', 'Arboreal Grazer'] }, {}, {}]);
    order(s); noAttack(s);
    const lands = () => { s.note(`You control ${perms(s, 'Forest').length} lands, Opp ${perms(s, 'Forest', 1).length}; tapped flags you ${perms(s, 'Forest').map((i) => !!s.t.cards[i].tapped)}, opp ${perms(s, 'Forest', 1).map((i) => !!s.t.cards[i].tapped)}`); };
    s.will(/land/i, (q) => { s.note(`land question to ${s.t.players[s.snap!.pending!.seat].name}: ${q.kind} ${q.text}`); return q.kind === 'may' ? true : [q.among[0]]; }, undefined, true);
    s.put('Burgeoning', 0, {}, { pay: ['Forest'] }); s.settle();
    s.put('Arboreal Grazer', 0, {}, { pay: ['Forest'] }); s.resolveTop(); s.show('Grazer resolved, trigger'); s.settle(); s.show('Grazer trigger resolved'); lands();
    const h = s.t.players[0].zones.hand.find((i) => s.name(i) === 'Forest');
    s.land('Forest'); s.show('land played'); s.note(`stack items ${s.snap?.stack.items.length ?? 0}`); s.settle(); lands();
    s.to('next_turn'); s.note(`turn ${s.t.turn}, ${s.t.players[s.t.activeSeat].name}, ${s.t.step}`);
    s.land('Forest', 1); s.show('Opp plays a Forest'); s.settle(); s.show('Burgeoning resolved'); lands();
    const of = s.t.players[1].zones.battlefield.find((i) => s.name(i) === 'Forest');
    s.put('Arboreal Grazer', 1, {}, { pay: ['Forest'] }); s.resolveTop(); s.show('Opp Grazer resolved'); s.settle(); s.show('end'); lands(); zone(s, 'hand'); zone(s, 'hand', 1);
  },
  'R4-065': () => {
    const s = new Stage('R4-065', [{ battlefield: ['The Soul Stone', 'Gut, True Soul Zealot', 'Lab Elf', 'Lab Bear', 'Lab Dragon', ...n(7, 'Swamp')] }, {}]);
    order(s); noBlock(s, 1); deals(s);
    const stone = bf(s, 'The Soul Stone'), elf = bf(s, 'Lab Elf'), bear = bf(s, 'Lab Bear');
    s.abilities('The Soul Stone');
    s.will(/exile/i, (q) => { s.note(`exile offered: ${q.among.map((i) => s.name(i)).join(', ')}`); return [elf]; }, 0);
    const ix = s.behaviourOf(s.t.cards[stone].defId).faces[0].abilities.findIndex((a) => a.kind === 'activated' && !a.isManaAbility);
    s.use(stone, ix, 0, { pay: n(7, 'Swamp') }); s.show('harness on the stack'); zone(s, 'exile'); s.settle(); s.show('resolved'); s.note(`Stone: ${JSON.stringify(s.t.cards[stone])}`);
    let k = 0;
    s.will(/sacrifice/i, (q) => { if (q.kind === 'may') return true; k++; s.note(`Gut sacrifice #${k}: ${q.kind} ${q.text} [${(q.among ?? []).map((i) => s.name(i)).join(', ')}]`); return [k === 1 ? bear : stone]; }, 0, true);
    s.attack(['Lab Dragon']); s.show('attack, Gut trigger'); s.resolveTop(); s.show('Gut resolved'); for (const i of s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].isToken)) chars(s, i); dmg(s); s.settle(); s.show('damage'); lives(s);
    s.to('next_turn'); s.note(`turn ${s.t.turn} ${s.t.players[s.t.activeSeat].name} ${s.t.step}`);
    s.will(/target|return/i, (q) => { s.note(`Stone target offered: ${(q.among ?? []).map((i) => `${s.name(i)} (${s.zoneOf(i)})`).join(', ')}${q.left ? `; greyed ${JSON.stringify(q.left)}` : ''}`); return [bear]; }, 0);
    adv(s, 'upkeep'); s.show(`upkeep? turn ${s.t.turn} step ${s.t.step}`); s.settle(); s.show('Stone trigger resolved'); s.note(`Lab Bear zone ${s.zoneOf(bear)}, turn ${s.t.turn} ${s.t.step}`);
    if (s.t.step === 'upkeep') adv(s, 'main1');
    s.note(`turn ${s.t.turn} ${s.t.step}; try to attack with Lab Bear`);
    s.attack(['Lab Bear', 'Lab Dragon']); s.show(`after Bear attack try (step ${s.t.step})`);
    if (s.t.step !== 'declare_attackers') s.attack(['Lab Dragon']);
    s.show('attack, Gut trigger'); s.resolveTop(); s.show('Gut resolved'); zone(s, 'graveyard'); for (const i of s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].isToken)) chars(s, i); dmg(s); s.settle(); s.show('damage'); lives(s);
  },
  'R4-066': () => {
    const s = new Stage('R4-066', [{ battlefield: ['Parallel Lives', 'Elvish Warmaster', 'Lab Dragon', ...n(4, 'Forest')], hand: ['The Great Henge', 'Llanowar Elves', 'Elvish Mystic'] }, {}]);
    order(s); noAttack(s);
    const hg = s.findAny('The Great Henge', 0);
    s.note(`Henge cost line: ${s.cost(hg, 0)?.lines.join(' ')}`);
    s.put(hg, 0, {}, { pay: n(4, 'Forest') }); s.settle(); s.show('Henge'); s.abilities('The Great Henge');
    const mi = s.behaviourOf(s.t.cards[hg].defId).faces[0].abilities.findIndex((a) => a.kind === 'activated');
    s.use(hg, mi, 0, { pay: [] }); s.show('Henge tapped'); lives(s); s.note(`stack ${s.snap?.stack.items.length ?? 0}`);
    zoneN(s);
    s.put('Llanowar Elves', 0, {}, { pay: [] }); s.show('Llanowar cast from pool'); s.resolveTop(); s.show('Elves resolved, triggers'); s.settle(); s.show('triggers resolved'); zoneN(s); chars(s, bf(s, 'Llanowar Elves'));
    for (const i of s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].isToken)) chars(s, i);
    s.put('Elvish Mystic', 0, {}, { pay: [] }); s.show('Mystic cast'); s.settle(); s.show('end'); zoneN(s); chars(s, bf(s, 'Elvish Mystic')); s.note(`tokens ${s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].isToken).length}`);
  },
  'R4-067': () => {
    const s = new Stage('R4-067', [{ battlefield: ['Aurelia, the Warleader', 'Lab Dragon', 'Lab Elf'] }, {}, {}, {}]);
    order(s); noBlock(s, 1); noBlock(s, 2); noBlock(s, 3); deals(s);
    const au = bf(s, 'Aurelia, the Warleader'), dr = bf(s, 'Lab Dragon'), elf = bf(s, 'Lab Elf');
    s.setup({ type: 'tap', seat: 0, iids: [elf], tapped: true });
    const st = () => s.note(`step ${s.t.step}; tapped: Aurelia ${!!s.t.cards[au].tapped}, Dragon ${!!s.t.cards[dr].tapped}, Elf ${!!s.t.cards[elf].tapped}`);
    adv(s, 'beginning_of_combat'); st();
    s.will(/whom/i, (q) => { s.note(`whom: ${q.text} ${JSON.stringify(q.options ?? q.among)}`); return q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /Opp/.test(o))) : ['p1']; }, 0);
    s.attack([['Aurelia, the Warleader', 1], ['Lab Dragon', 2]]); s.show('attack'); st();
    s.rules = s.rules.filter((r) => !/whom/.test(String(r.when)));
    attackQ(s, ['Aurelia, the Warleader', 'Lab Dragon', 'Lab Elf'], (q) => { s.note(`whom (second combat): ${q.text} ${JSON.stringify(q.options ?? q.among)}; step ${s.t.step}; life ${s.t.players.map((p) => p.life).join('/')}`); st(); return q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /Dani/.test(o))) : ['p3']; });
    s.resolveTop(); s.show('Aurelia trigger resolved'); st(); lives(s);
    if (s.snap?.stack.items.length) { s.note(`something on the stack: ${s.snap.stack.items.map((i) => i.source.name)}`); s.settle(); }
    if (s.t.step !== 'main2') { s.note(`step ${s.t.step}`); adv(s, 'main2'); }
    s.show('after the additional combat'); lives(s); st(); s.note(`turn ${s.t.turn}`);
  },
  'R4-068': () => {
    const s = new Stage('R4-068', [{ battlefield: ['Ozai, the Phoenix King', 'Swamp', 'Swamp'], hand: ['Lightning Bolt'] }, { battlefield: ['Lab Bear', ...n(4, 'Swamp')], hand: ['Infernal Grasp', 'Infernal Grasp'] }]);
    order(s); noBlock(s, 1); deals(s);
    const oz = bf(s, 'Ozai, the Phoenix King');
    const pool = () => s.note(`pool: ${JSON.stringify(s.snap?.pool)} tied: ${JSON.stringify(s.snap?.tied)}`);
    for (const sw of perms(s, 'Swamp')) s.use(sw, 0, 0, { pay: [] });
    pool(); adv(s, 'beginning_of_combat'); s.note(`step ${s.t.step}`); pool();
    s.attack(['Ozai, the Phoenix King']); s.show('attack'); hold(s, 1); s.resolveTop(); s.show('firebending resolved'); pool(); chars(s, oz);
    tg(s, [oz]); give(s, 1); pool();
    s.put('Infernal Grasp', 1, {}, { from: 'hand', pay: n(2, 'Swamp') }); s.show('Grasp 1 cast'); s.settle(); s.show('Grasp 1 resolved'); chars(s, oz); lives(s); pool(); lower(s, 1);
    s.note('try to block Ozai with Lab Bear'); s.block([['Lab Bear', 'Ozai, the Phoenix King']]); s.show(`after block try (step ${s.t.step})`);
    dmg(s); s.settle(); s.show('damage'); lives(s); pool(); main2(s); s.note(`step ${s.t.step}`); pool();
    tg(s, ['p1'], [oz]);
    s.note('paid with no source: the engine pays from the floating mana'); hold(s, 1); s.put('Lightning Bolt', 0, {}, { pay: [] }); s.show('Bolt cast'); pool(); chars(s, oz); give(s, 1); s.resolveTop(); s.show('Bolt resolved'); lives(s); chars(s, oz);
    give(s, 1);
    s.put('Infernal Grasp', 1, {}, { from: 'hand', pay: n(2, 'Swamp') }); s.show('Grasp 2 cast'); s.settle(); s.show('Grasp 2 resolved'); lives(s); zone(s, 'graveyard'); pool(); lower(s, 1);
    adv(s, 'end'); s.note(`step ${s.t.step}, turn ${s.t.turn}`); pool(); s.show('end step');
  },
  'R4-069': () => {
    const s = new Stage('R4-069', [{ command: ['Kolodin, Triumph Caster'], battlefield: ['Kolodin, Triumph Caster', 'Reckoner Bankbuster', ...n(4, 'Plains')], hand: ['Reckoner Bankbuster'] }, {}]);
    order(s); noBlock(s, 1); deals(s);
    const old = bf(s, 'Reckoner Bankbuster'); s.setup({ type: 'counter', seat: 0, iid: old, kind: 'charge', delta: 1 });
    s.put('Reckoner Bankbuster', 0, {}, { from: 'hand', pay: n(2, 'Plains') }); s.resolveTop(); s.show('new resolved, trigger'); s.settle(); s.show('Kolodin trigger resolved');
    const nb = s.t.players[0].zones.battlefield.find((i) => s.name(i) === 'Reckoner Bankbuster' && i !== old); chars(s, nb); chars(s, old);
    s.attack([nb]); s.show('attack'); dmg(s); s.settle(); s.show('damage'); lives(s); main2(s); s.abilities('Reckoner Bankbuster'); zoneN(s);
    s.use(old, idx(s, old, (a) => a.kind === 'activated' && !a.keyword && !a.isManaAbility), 0, { pay: n(2, 'Plains') }); s.settle(); s.show('old ability resolved'); zoneN(s); chars(s, old); for (const i of s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].isToken)) chars(s, i);
    s.to('next_turn'); s.note(`turn ${s.t.turn} ${s.t.players[s.t.activeSeat].name}`); chars(s, nb); s.show('after end of turn');
  },
  'R4-070': () => {
    const s = new Stage('R4-070', [{ battlefield: ['Gisela, Blade of Goldnight'] }, { battlefield: ['Mountain', 'Mountain'], hand: ['Lightning Bolt', 'Lightning Bolt'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }]);
    order(s); noBlock(s, 1); noBlock(s, 2); deals(s);
    const gi = bf(s, 'Gisela, Blade of Goldnight');
    s.will(/replace|apply|prevent/i, (q) => { s.note(`CHOICE ASKED: ${q.text} ${JSON.stringify(q.options ?? '')}`); return q.kind === 'may' ? true : 0; }, undefined, true);
    s.attack([['Gisela, Blade of Goldnight', 1]]); s.show('attack'); s.block([]); main2(s); s.show('damage'); lives(s);
    const dm = () => { s.note(`damage on Gisela: ${s.t.cards[gi].damage ?? s.snap?.overlay?.damage?.[gi] ?? 0}; zone ${s.zoneOf(gi)}`); };
    tg(s, ['p0'], [gi], ['p1']);
    give(s, 1); s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.settle(); s.show('first Bolt resolved'); lives(s);
    give(s, 1); s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.settle(); s.show('second Bolt resolved'); lives(s); dm(); chars(s, gi);
    lower(s, 1); hold(s, 2); if (s.snap?.stack.priority !== 2) s.pass(); if (s.snap?.stack.priority === 1) s.pass(); s.note(`priority ${s.snap?.stack.priority}`);
    s.put('Lightning Bolt', 2, {}, { pay: ['Mountain'] }); s.settle(); s.show('Cara Bolt resolved'); lives(s); dm();
  },
  'R4-071': () => {
    const s = new Stage('R4-071', [{ command: ['Beorn the Fierce'], battlefield: ['The Earth Crystal', 'Lab Bear', 'Lab Elf', ...n(10, 'Forest')] }, { battlefield: ['Lab Elf'] }]);
    order(s); deals(s);
    const bear = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf'), cr = bf(s, 'The Earth Crystal'), oe = bf(s, 'Lab Elf', 1);
    const b = s.findAny('Beorn the Fierce', 0);
    s.note(`Beorn cost line: ${s.cost(b, 0)?.lines.join(' ')}`);
    s.put(b, 0, {}, { from: 'command', pay: n(4, 'Forest') }); s.settle(); s.show('Beorn');
    s.abilities('The Earth Crystal');
    s.will(/target/i, [bear, elf], 0); s.will(/Earth Crystal.*(divide|distribut)/i, (q) => { s.note(`divide: ${q.text} ${JSON.stringify(q.parts)}`); return q.parts ? q.parts.map(() => 1) : 1; }, 0);
    s.use(cr, idx(s, cr), 0, { pay: n(6, 'Forest') }); s.show('Crystal activated'); s.settle(); s.show('resolved'); chars(s, bear); chars(s, elf);
    tg(s, [elf]); zoneN(s);
    s.will(/attack .*which creatures|attack with which/i, (q) => { s.note(`attack question: ${q.text} [${q.among.map((i) => s.label(i)).join(', ')}]; before attacking:`); chars(s, elf); chars(s, bear); chars(s, b); zoneN(s); return [bear, elf]; }, 0);
    s.will(/block with which/i, [oe], 1); s.will(/blocks which attacker/i, /Lab Elf/, 1);
    s.will(/damage/i, (q) => { s.note(`damage question: ${q.kind} ${q.text} ${JSON.stringify(q.parts ?? q.options)} preset ${q.preset}; Elf ${JSON.stringify(s.chars(elf))}`); if (q.kind === 'divide') return q.parts.map((p) => /Elf/.test(p.label) ? 1 : q.total - 1); return 0; }, 0, true);
    s.rules = s.rules.filter((r) => String(r.when) !== String(/^Combat damage/));
    s.note('Opp blocks your Lab Elf with theirs');
    adv(s, 'beginning_of_combat'); s.show(`after advancing to combat, step ${s.t.step}`);
    if (s.t.step === 'beginning_of_combat') { s.resolveTop(); s.show(`after Beorn trigger, step ${s.t.step}`); }
    if (s.t.step === 'declare_attackers') s.block([[oe, elf]]);
    if (['declare_attackers', 'declare_blockers'].includes(s.t.step)) adv(s, 'main2'); s.show(`end, step ${s.t.step}`); lives(s); zone(s, 'graveyard', 1); zoneN(s);
  },
  'R4-072': () => {
    const s = new Stage('R4-072', [{ battlefield: ['Peregrin Took', 'Idol of Oblivion', 'Idol of Oblivion', 'Marketback Walker', ...n(12, 'Forest')] }, { battlefield: ['Lab Dragon'] }]);
    order(s); deals(s);
    const [ia, ib] = perms(s, 'Idol of Oblivion'), wk = bf(s, 'Marketback Walker'), took = bf(s, 'Peregrin Took');
    s.setup({ type: 'counter', seat: 0, iid: wk, kind: '+1/+1', delta: 2 });
    s.setup({ type: 'token_create', seat: 0, def: predefinedTokenDef('Food')!, count: 2 });
    s.abilities('Idol of Oblivion'); s.abilities('Peregrin Took'); s.abilities('Marketback Walker');
    const toks = () => s.note(`tokens: ${s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].isToken).map((x) => s.name(x)).join(', ')}`);
    const drawIx = s.behaviourOf(s.t.cards[ia].defId).faces[0].abilities.map((a, i) => ({ a, i })).filter(({ a }) => a.kind === 'activated').map(({ i }) => i);
    s.use(ia, drawIx[1], 0, { pay: n(8, 'Forest') }); s.settle(); s.show('Idol A resolved'); toks(); for (const i of s.t.players[0].zones.battlefield.filter((x) => s.name(x) === 'Eldrazi')) chars(s, i);
    zoneN(s); s.use(ib, drawIx[0], 0, { pay: [] }); s.settle(); s.show('Idol B resolved'); zoneN(s);
    s.will(/sacrifice/i, (q) => { s.note(`sacrifice offered: ${q.among.map((i) => s.name(i)).join(', ')} ${q.min}-${q.max}`); return q.among.filter((i) => s.name(i) === 'Food').slice(0, 3); }, 0);
    s.use(took, idx(s, took), 0, { pay: [] }); s.settle(); s.show('Took resolved'); toks(); zoneN(s);
    s.use(wk, idx(s, wk), 0, { pay: n(4, 'Forest') }); s.settle(); s.show('Walker pumped'); chars(s, wk);
    s.attack(['Marketback Walker']); s.show('attack'); s.block([['Lab Dragon', 'Marketback Walker']]); if (['declare_attackers', 'declare_blockers'].includes(s.t.step)) adv(s, 'main2'); zoneN(s); s.show('damage'); s.settle(); s.show('Walker trigger resolved'); zoneN(s); zone(s, 'graveyard');
  },
  'R4-073': () => {
    const s = new Stage('R4-073', [{ battlefield: ['Iroas, God of Victory', 'Anzrag, the Quake-Mole', ...n(4, 'Mountain'), ...n(3, 'Forest')] }, { battlefield: ['Lab Bear', 'Lab Dragon'] }, { battlefield: ['Lab Bear'] }]);
    order(s);
    const az = bf(s, 'Anzrag, the Quake-Mole'), ir = bf(s, 'Iroas, God of Victory'), ob = bf(s, 'Lab Bear', 1), od = bf(s, 'Lab Dragon', 1), cb = bf(s, 'Lab Bear', 2);
    chars(s, ir); chars(s, az);
    s.use(az, idx(s, az), 0, { pay: [...n(4, 'Mountain'), ...n(3, 'Forest')] }); s.settle(); s.show('Anzrag ability'); 
    s.will(/damage/i, (q) => { s.note(`damage question: ${q.kind} ${q.text} ${JSON.stringify(q.parts ?? q.options)} preset ${q.preset}`); if (q.kind === 'divide') return q.parts.map((p) => /Dragon/.test(p.label) ? 5 : /Bear/.test(p.label) ? 3 : 0); return 0; }, 0, true);
    s.attack([['Anzrag, the Quake-Mole', 1]]); s.show('attack');
    s.will(/block with which/i, () => { s.note('Opp answers with Lab Bear alone'); return [ob]; }, 1);
    s.will(/block with which/i, () => { s.note('Opp answers with both'); return [ob, od]; }, 1);
    blockStep(s, [], 'Opp tries no block first');
    s.note(`Anzrag tapped ${!!s.t.cards[az].tapped}`); s.resolveTop(); s.show('Anzrag trigger resolved'); s.note(`Anzrag tapped ${!!s.t.cards[az].tapped}`);
    if (s.t.step === 'declare_blockers') adv(s, 'combat_damage'); s.show(`damage, step ${s.t.step}`); chars(s, az); zone(s, 'graveyard', 1); lives(s);
    if (s.t.step !== 'declare_attackers') { s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: az, defender: 2 }] }, 'attacks Cara with Anzrag'); s.replies(); }
    s.show(`second attack, step ${s.t.step}`); blockStep(s, [[cb, az]], 'Cara tries to block with the lone Lab Bear');
    if (['declare_attackers', 'declare_blockers'].includes(s.t.step)) { blockStep(s, [], 'Cara declares no blocks'); adv(s, 'main2'); } s.show('end'); lives(s); chars(s, az); s.note(`step ${s.t.step}`);
  },
  'R4-074': () => {
    const s = new Stage('R4-074', [{ battlefield: ['Guildless Commons', ...n(9, 'Forest')], hand: ['Solid Ground', 'Den Protector'], graveyard: ['Llanowar Elves'] }, { battlefield: ['Swamp', 'Swamp'], hand: ['Infernal Grasp'] }]);
    order(s); noAttack(s);
    const gc = bf(s, 'Guildless Commons');
    tg(s, [gc]);
    s.put('Solid Ground', 0, {}, { pay: n(4, 'Forest') }); s.settle(); s.show('earthbend'); chars(s, gc);
    tg(s, [gc]); give(s, 1);
    s.will(/return a land|return .* land|land/i, (q) => { s.note(`bounce offered: ${(q.among ?? []).map((i) => `${s.name(i)}${s.t.cards[i].tapped ? ' (tapped)' : ''}`).join(', ')}`); return [q.among.find((i) => s.name(i) === 'Forest' && s.t.cards[i].tapped)]; }, 0);
    s.put('Infernal Grasp', 1, {}, { pay: n(2, 'Swamp') }); s.show('Grasp cast'); s.resolveTop(); s.show('Grasp resolved'); lives(s); s.resolveTop(); s.show('return resolved'); chars(s, gc); s.note(`Commons zone ${s.zoneOf(gc)}`); s.resolveTop(); s.show('Commons enter trigger resolved'); lower(s, 1);
    const dp = s.findAny('Den Protector', 0);
    s.put(dp, 0, { faceDown: 'megamorph' }, { pay: n(3, 'Forest') }); s.settle(); s.show('face down'); chars(s, dp);
    const el = s.findAny('Llanowar Elves', 0); tg(s, [el]);
    s.act({ kind: 'turn_face_up', seat: 0, iid: dp, pay: { sources: s.sources(n(2, 'Forest'), 0) } }, 'turns Den Protector face up (2 Forests)'); s.replies(); s.show('face up'); chars(s, dp); s.settle(); s.show('end'); chars(s, dp); zone(s, 'hand');
  },
  'R4-075': () => {
    const s = new Stage('R4-075', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Ozolith, the Shattered Spire', 'Swamp', 'Swamp', ...n(6, 'Forest')] }, { battlefield: ['Swamp', 'Swamp'], hand: ['Infernal Grasp'] }]);
    order(s); noBlock(s, 1); deals(s);
    const sk = s.findAny('Skullbriar, the Walking Grave', 0), oz = bf(s, 'Ozolith, the Shattered Spire');
    s.put(sk, 0, {}, { from: 'command', pay: ['Swamp', 'Forest'] }); s.settle(); s.show('cast'); chars(s, sk);
    s.attack(['Skullbriar, the Walking Grave']); s.show('attack'); dmg(s); s.settle(); s.show('damage + trigger'); lives(s); chars(s, sk);
    main2(s); s.abilities('Ozolith, the Shattered Spire');
    tg(s, [sk]); s.use(oz, idx(s, oz, (a) => a.kind === 'activated' && !a.keyword), 0, { pay: n(2, 'Forest') }); s.settle(); s.show('Ozolith resolved'); chars(s, sk);
    tg(s, [sk]); s.will(/command zone/i, (q) => { s.note(`command zone asked; Skullbriar is now in ${s.zoneOf(sk)}, counters ${JSON.stringify(s.t.cards[sk].counters)}`); return true; }, 0);
    give(s, 1); s.put('Infernal Grasp', 1, {}, { pay: n(2, 'Swamp') }); s.settle(); s.show('Grasp resolved'); lives(s); chars(s, sk); s.note(`zone ${s.zoneOf(sk)}`); lower(s, 1);
    s.note(`cost line: ${s.cost(sk, 0)?.lines.join(' ')}`);
    s.put(sk, 0, {}, { from: 'command', pay: ['Swamp', ...n(3, 'Forest')] }); s.settle(); s.show('cast again'); chars(s, sk);
  },
  'R4-076': () => {
    const s = new Stage('R4-076', [{ battlefield: ['Horizon Explorer', ...n(4, 'Forest')], hand: ['Spelunking', 'Khalni Garden', 'Llanowar Elves'] }, {}]);
    order(s); noBlock(s, 1); deals(s);
    const kg = s.findAny('Khalni Garden', 0);
    s.will(/put a land card/i, (q) => q.kind === 'may' ? true : [kg], 0, true);
    s.will(/apply last/i, (q) => { s.note(`replacement question: ${q.text} ${JSON.stringify(q.options)}; answering: untapped last`); return Math.max(0, q.options.findIndex((o) => /untapped/i.test(o))); }, 0, true);
    zoneN(s);
    s.put('Spelunking', 0, {}, { pay: n(3, 'Forest') }); s.resolveTop(); s.show('Spelunking resolved, trigger'); s.resolveTop(); s.show('trigger resolved'); zoneN(s); s.note(`Garden tapped ${!!s.t.cards[kg].tapped}, zone ${s.zoneOf(kg)}`); s.settle(); s.show('Garden trigger resolved'); lives(s); for (const i of s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].isToken)) chars(s, i);
    s.attack(['Horizon Explorer']); s.show('attack, trigger'); s.resolveTop(); s.show('Lander made'); dmg(s); s.settle(); lives(s); main2(s);
    const ld = s.t.players[0].zones.battlefield.find((i) => s.name(i) === 'Lander'); s.abilities(ld);
    let found;
    s.will(/search/i, (q) => { found = q.among[0]; return q.kind === 'search' ? [found] : true; }, 0, true);
    s.use(ld, idx(s, ld), 0, { pay: ['Forest', 'Khalni Garden'] }); s.settle(); s.show('Lander resolved'); s.note(`found Forest tapped ${!!s.t.cards[found]?.tapped}; Lander zone ${s.zoneOf(ld)}`);
    s.act({ kind: 'cast', seat: 0, iid: s.findAny('Llanowar Elves', 0), pay: src(s, found) }, 'casts Llanowar Elves with the found Forest'); s.replies(); s.settle(); s.show('end'); s.note(`lands played this turn: ${JSON.stringify(s.snap?.overlay?.landsPlayed ?? s.t.landsPlayed ?? 'n/a')}`);
    const ex = s.t.players[0].zones.hand.find((i) => s.name(i) === 'Forest'); if (ex) { acts(s, { kind: 'play_land', seat: 0, iid: ex }, 'plays a Forest from hand (checks the land drop is left)'); s.show('after'); } else s.note('no land in hand to check the land drop with');
  },
  'R4-077': () => {
    const s = new Stage('R4-077', [{ command: ['Ingris Stingerquill'], battlefield: ['Ojer Axonil, Deepest Might // Temple of Power', "Tilonalli's Summoner", 'Impact Tremors', ...n(3, 'Swamp'), ...n(3, 'Mountain')], hand: ['Takenuma, Abandoned Mire'], library: ['Llanowar Elves', 'Forest', 'Forest'] }, {}]);
    order(s); noBlock(s, 1); deals(s);
    const tk = s.findAny('Takenuma, Abandoned Mire', 0); s.abilities('Takenuma, Abandoned Mire');
    const el = s.t.players[0].zones.library[0];
    s.will(/return/i, (q) => { s.note(`return offered: ${q.among.map((i) => s.name(i)).join(', ')}; graveyard now ${s.t.players[0].zones.graveyard.map((i) => s.name(i)).join(', ')}`); return [el]; }, 0);
    s.note('the return is not asked for when only one card fits; graveyard creature cards decide'); s.use(tk, idx(s, tk), 0, { zone: 'hand', pay: n(3, 'Swamp') }); s.show('channel on the stack'); s.settle(); s.show('channel resolved'); zone(s, 'hand'); zone(s, 'graveyard');
    s.will(/choose X/i, (q) => { s.note(`asked: ${q.kind} ${q.text}`); return q.kind === 'number' ? 2 : true; }, 0);
    s.will(/pay/i, (q) => { s.note(`pay question: ${q.kind} ${q.text} ${JSON.stringify(q.mana ?? '')}`); return q.kind === 'number' ? 2 : true; }, 0, true);
    s.attack(["Tilonalli's Summoner"]); s.show('attack, trigger'); s.resolveTop(); s.show('Summoner trigger resolved'); for (const i of s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].isToken)) chars(s, i); s.note(`permanents you control ${s.t.players[0].zones.battlefield.length}; blessing ${JSON.stringify(s.t.players[0].blessing ?? s.snap?.overlay?.blessing ?? 'n/a')}`);
    s.resolveTop(); s.show('one Tremors'); lives(s); s.resolveTop(); s.show('two Tremors'); lives(s); s.settle(); dmg(s); s.settle(); s.show('damage'); lives(s);
    adv(s, 'end'); s.note(`step ${s.t.step}`); s.show('end step'); s.settle(); s.show('delayed resolved'); s.note(`permanents ${s.t.players[0].zones.battlefield.length}`);
  },
  'R4-078': () => {
    const s = new Stage('R4-078', [{ battlefield: n(6, 'Forest'), hand: ['Solid Ground', "Life's Legacy"] }, {}, {}, {}]);
    order(s); noAttack(s);
    const f = perms(s, 'Forest'), f5 = f[4], f6 = f[5];
    tg(s, [f5]);
    s.put('Solid Ground', 0, {}, { pay: n(4, 'Forest') }); s.settle(); s.show('earthbend'); chars(s, f5); zoneN(s);
    s.will(/sacrifice/i, (q) => { s.note(`sacrifice offered: ${q.among.map((i) => `${s.name(i)} ${i}`).join(', ')}`); return [f5]; }, 0);
    const ll = s.findAny("Life's Legacy", 0);
    s.act({ kind: 'cast', seat: 0, iid: ll, pay: src(s, f5, f6) }, `casts Life's Legacy tapping F5 and F6, sacrificing F5`); s.replies(); s.show('Legacy cast'); s.note(`F5 zone ${s.zoneOf(f5)}`); zoneN(s);
    s.resolveTop(); s.show('return resolved'); chars(s, f5); zoneN(s); s.resolveTop(); s.show('Legacy resolved'); zoneN(s);
    for (const i of perms(s, 'Forest')) s.note(`Forest ${i} tapped ${!!s.t.cards[i].tapped}`);
  },
  'R4-079': () => {
    const s = new Stage('R4-079', [{ battlefield: ['Hangarback Walker', 'Stridehangar Automaton', 'Forest'], hand: ['Mosswort Bridge'], library: ['Threefold Thunderhulk', 'Forest', 'Forest', 'Forest'] }, { battlefield: ['Lab Dragon'] }]);
    order(s); deals(s);
    const wk = bf(s, 'Hangarback Walker'), dr = bf(s, 'Lab Dragon', 1), hk = s.findAny('Threefold Thunderhulk', 0, 'library');
    s.setup({ type: 'counter', seat: 0, iid: wk, kind: '+1/+1', delta: 4 });
    s.will(/Opp: attack .*which creatures/i, () => [], 1, true); noBlock(s, 0);
    s.will(/hideaway|exile one|look at/i, (q) => { const c = q.cards ?? q.among; s.note(`hideaway: ${q.kind} ${q.text} [${c.map((i) => s.name(i)).join(', ')}]`); return q.kind === 'dig' ? { top: [hk], away: c.filter((i) => i !== hk) } : [hk]; }, 0);
    s.land('Mosswort Bridge'); s.show('Bridge played'); s.settle(); s.show('hideaway resolved'); zone(s, 'exile'); const br = bf(s, 'Mosswort Bridge'); s.note(`Bridge tapped ${!!s.t.cards[br].tapped}; library top: ${s.t.players[0].zones.library.slice(0, 4).map((i) => s.name(i)).join(', ')}`);
    s.will(/block with which/i, [dr], 1);
    s.attack(['Hangarback Walker']); s.show('attack'); s.block([[dr, wk]]); if (['declare_attackers', 'declare_blockers'].includes(s.t.step)) adv(s, 'main2'); s.settle(); s.show('death trigger resolved'); for (const i of s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].isToken)) chars(s, i);
    goTurn(s, 5); s.note(`turn ${s.t.turn} ${s.t.players[s.t.activeSeat].name} ${s.t.step}; Bridge tapped ${!!s.t.cards[br].tapped}`);
    s.abilities('Mosswort Bridge');
    s.will(/cast|play/i, (q) => { s.note(`free cast asked: ${q.kind} ${q.text}`); return q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : [hk]; }, 0, true);
    s.use(br, idx(s, br), 0, { pay: ['Forest'] }); s.show('Bridge ability'); s.resolveTop(); s.show('after Bridge ability'); s.resolveTop(); s.show('Thunderhulk resolved'); chars(s, hk); s.settle(); s.show('end'); for (const i of s.t.players[0].zones.battlefield.filter((x) => s.name(x) !== 'Forest')) chars(s, i);
  },
  'R4-080': () => {
    const s = new Stage('R4-080', [{ battlefield: ['Panoptic Projektor', ...n(3, 'Forest')], hand: ['Den Protector', "Tamiyo's Safekeeping"], graveyard: ['Llanowar Elves'] }, { battlefield: ['Forest'], hand: ["Nature's Claim"] }, {}, {}]);
    order(s); noAttack(s);
    const pj = bf(s, 'Panoptic Projektor'), dp = s.findAny('Den Protector', 0), tk = s.findAny("Tamiyo's Safekeeping", 0), el = s.findAny('Llanowar Elves', 0);
    s.use(pj, idx(s, pj), 0, { pay: [] }); s.settle(); s.show('Projektor resolved');
    s.note(`face-down cost line: ${s.cost(dp, 0, { faceDown: 'megamorph' })?.lines.join(' ')}`);
    s.put(dp, 0, { faceDown: 'megamorph' }, { pay: [] }); s.settle(); s.show('face down'); chars(s, dp);
    tg(s, [pj], [pj]); hold(s, 0); give(s, 1);
    s.put("Nature's Claim", 1, {}, { pay: ['Forest'] }); s.show('Claim cast'); hold(s, 0); for (let i = 0; i < 4 && s.snap?.stack.priority !== 0; i++) s.pass(); s.note(`priority ${s.snap?.stack.priority}`);
    s.put(tk, 0, {}, { pay: ['Forest'] }); s.show('Safekeeping cast'); s.resolveTop(); s.show('Safekeeping resolved'); lives(s); chars(s, pj); s.resolveTop(); s.show('Claim resolved'); s.settle(); lives(s); s.note(`Projektor zone ${s.zoneOf(pj)}`);
    lower(s, 1); lower(s, 0);
    let k = 0;
    s.will(/target/i, (q) => { k++; s.note(`face-up target #${k} offered: ${q.among.map((i) => s.label(i)).join(', ')}`); return [k === 1 ? tk : el]; }, 0, true);
    s.rules = s.rules.filter((r) => !(String(r.when) === String(/target/i) && !r.always));
    s.act({ kind: 'turn_face_up', seat: 0, iid: dp, pay: { sources: s.sources(n(2, 'Forest'), 0) } }, 'turns Den Protector face up (2 Forests)'); s.replies(); s.show('face up'); chars(s, dp); s.settle(); s.show('end'); chars(s, dp); zone(s, 'hand'); zone(s, 'graveyard');
  },
  'R4-081': () => {
    const s = new Stage('R4-081', [{ battlefield: ['Lab Relic', ...n(9, 'Forest')], hand: ['Threefold Thunderhulk'] }, {}]);
    order(s); noBlock(s, 1); deals(s);
    const hk = s.findAny('Threefold Thunderhulk', 0), rel = bf(s, 'Lab Relic');
    const gn = () => s.note(`Gnomes: ${s.t.players[0].zones.battlefield.filter((x) => s.name(x) === 'Gnome').map((x) => `${s.t.cards[x].tapped ? 'T' : 'untapped'}`).join(', ')} (${s.t.players[0].zones.battlefield.filter((x) => s.name(x) === 'Gnome').length})`);
    s.put(hk, 0, {}, { pay: n(7, 'Forest') }); s.resolveTop(); s.show('Hulk resolved, trigger'); chars(s, hk);
    s.abilities('Threefold Thunderhulk');
    s.use(hk, idx(s, hk), 0, { pay: n(2, 'Forest') }); s.show('pump activated'); s.resolveTop(); s.show('pump resolved'); chars(s, hk); s.resolveTop(); s.show('enter trigger resolved'); gn();
    goTurn(s, 5);
    s.attack(['Threefold Thunderhulk']); s.show('attack, trigger');
    s.will(/sacrifice/i, (q) => { s.note(`sacrifice offered: ${q.among.map((i) => s.name(i)).join(', ')}`); return [q.among.find((i) => s.name(i) === 'Gnome')]; }, 0);
    s.use(hk, idx(s, hk), 0, { pay: n(2, 'Forest') }); s.show('pump activated'); s.resolveTop(); s.show('pump resolved'); chars(s, hk); s.resolveTop(); s.show('attack trigger resolved'); gn(); dmg(s); s.settle(); s.show('damage'); lives(s); gn();
  },
  'R4-082': () => {
    const s = new Stage('R4-082', [{ battlefield: ['Dorothea, Vengeful Victim // Dorothea\'s Retribution', ...n(3, 'Island'), ...n(3, 'Plains')], hand: ['Hydroelectric Specimen // Hydroelectric Laboratory'] }, { battlefield: ['Lab Dragon', 'Mountain'], hand: ['Lightning Bolt'] }]);
    order(s); deals(s);
    const doro = s.t.players[0].zones.battlefield[0], dr = bf(s, 'Lab Dragon', 1);
    s.will(/block with which/i, () => [], 1); s.will(/block with which/i, [dr], 1); s.will(/Opp: attack .*which creatures/i, () => [], 1, true);
    s.attack([doro]); s.show('attack'); hold(s, 1); s.resolveTop(); s.show('Dorothea trigger resolved');
    tg(s, [doro]); give(s, 1); s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast');
    hold(s, 0); if (s.snap?.stack.priority !== 0) s.pass(); s.note(`priority ${s.snap?.stack.priority}`);
    const sp = s.findAny('Hydroelectric Specimen', 0);
    s.will(/new target for Lightning Bolt/i, (q) => { s.note(`new target offered: ${q.among.map((i) => s.label(i)).join(', ')}`); return [sp]; }, 0);
    s.will(/change the target/i, (q) => { s.note(`change question: ${q.kind} ${q.text}`); return true; }, 0);
    s.will(/choose a target for Hydroelectric/i, (q) => { s.note(`specimen trigger target: ${q.text} [${q.among.map((i) => s.label(i)).join(', ')}]`); return [q.among[0]]; }, 0);
    s.put(sp, 0, {}, { pay: ['Island', 'Island', 'Plains'] }); s.show('Specimen cast'); s.resolveTop(); s.show('Specimen resolved, trigger'); s.resolveTop(); s.show('trigger resolved'); s.resolveTop(); s.show('Bolt resolved'); chars(s, sp); chars(s, doro); lower(s, 1); lower(s, 0);
    s.note(`step ${s.t.step}`); if (['declare_attackers', 'declare_blockers'].includes(s.t.step)) adv(s, 'main2'); s.settle(); s.show('after combat'); lives(s); zone(s, 'graveyard'); s.note(`step ${s.t.step}; Dorothea zone ${s.zoneOf(doro)}`);
    s.note(`disturb cost: ${altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 0, doro).map((a) => a.label + ' ' + a.mana).join(' | ')}`);
    tg(s, [sp]);
    s.put(doro, 0, { alt: 'disturb' }, { from: 'graveyard', pay: ['Island', 'Plains', 'Plains'] }); s.show('disturb cast'); s.settle(); s.show('Retribution resolved'); chars(s, doro); chars(s, sp); s.note(`attached to ${s.t.cards[doro].attachedTo ? s.name(s.t.cards[doro].attachedTo) : 'nothing'}`);
    goTurn(s, 5);
    s.will(/blocks which attacker/i, /Specimen/, 1);
    s.attack([sp]); s.show('attack, trigger'); s.resolveTop(); s.show('trigger resolved'); for (const i of s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].isToken)) chars(s, i);
    s.settle(); s.show(`end, step ${s.t.step}, turn ${s.t.turn}`); lives(s); zone(s, 'graveyard'); zone(s, 'exile'); s.note(`Spirit tokens left: ${s.t.players[0].zones.battlefield.filter((x) => s.name(x) === 'Spirit').length}`);
  },
  'R4-083': () => {
    const s = new Stage('R4-083', [{ battlefield: ['Elspeth, Storm Slayer', 'Professional Face-Breaker', 'Lab Bear'], library: ['Lightning Bolt'] }, { battlefield: ['Lab Bear'] }]);
    order(s); deals(s);
    const es = bf(s, 'Elspeth, Storm Slayer'), fb = bf(s, 'Professional Face-Breaker'), bear = bf(s, 'Lab Bear'), ob = bf(s, 'Lab Bear', 1), bolt = s.t.players[0].zones.library[0];
    s.setup({ type: 'counter', seat: 0, iid: es, kind: 'loyalty', delta: 5 });
    s.abilities('Elspeth, Storm Slayer'); s.abilities('Professional Face-Breaker');
    const zi = s.behaviourOf(s.t.cards[es].defId).faces[0].abilities.map((a, i) => ({ a, i })).filter(({ a }) => a.kind === 'activated').map(({ i }) => i);
    s.use(es, zi[1], 0, { pay: [] }); s.settle(); s.show('0 ability resolved'); chars(s, fb); chars(s, bear); s.note(`Elspeth ${JSON.stringify(s.t.cards[es].counters)}`);
    s.attack(['Professional Face-Breaker', 'Lab Bear']); s.show('attack');
    s.note('Opp tries to block the Bear with their Lab Bear'); s.block([[ob, bear]]); s.show(`after block try (step ${s.t.step})`);
    if (s.t.step === 'declare_attackers') s.block([]); if (['declare_attackers', 'declare_blockers'].includes(s.t.step)) adv(s, 'combat_damage'); s.show(`damage (step ${s.t.step})`); s.settle(); s.show('trigger resolved'); lives(s); main2(s);
    const tr = () => s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Treasure');
    s.note(`Treasures ${tr().length}`);
    const [t1, t2] = tr();
    s.will(/sacrifice/i, (q) => { s.note(`sacrifice offered: ${q.among.map((i) => s.name(i)).join(', ')}`); return [t1]; }, 0);
    s.use(fb, idx(s, fb), 0, { pay: [] }); s.show('ability activated'); s.note(`Treasure 1 zone ${s.zoneOf(t1)}; pool ${JSON.stringify(s.snap?.pool)}`); s.settle(); s.show('resolved'); zone(s, 'exile'); s.note(`Bolt faceDown ${!!s.t.cards[bolt].faceDown}`);
    tg(s, ['p1']);
    s.act({ kind: 'cast', seat: 0, iid: bolt, pay: { sources: s.sources(['Treasure:R'], 0) } }, 'casts Lightning Bolt from exile with the Treasure (R)'); s.replies(); s.settle(); s.show('end'); lives(s); s.note(`Treasures ${tr().length}`);
  },
});
