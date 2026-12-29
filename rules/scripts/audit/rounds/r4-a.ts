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

play({
  'R4-001': () => {
    const s = new Stage('R4-001', [{ command: ['Ozai, the Phoenix King'], battlefield: ['Birgi, God of Storytelling // Harnfel, Horn of Bounty', 'Lab Bear', ...n(5, 'Mountain')], hand: ["Sozin's Comet", 'Lightning Bolt'] }, {}]);
    noAttack(s);
    const c = s.findAny("Sozin's Comet", 0);
    s.use(c, kw(s, c, 'foretell'), 0, { zone: 'hand', pay: n(2, 'Mountain') }); s.show('foretold'); zone(s, 'exile');
    s.note('try to cast it the same turn'); alts(s, c); s.put(c, 0, { alt: 'foretell' }, { from: 'exile', pay: n(3, 'Mountain') }); s.show('after the same-turn try');
    goTurn(s, 5); s.show('turn 5 main'); alts(s, c);
    s.put(c, 0, { alt: 'foretell' }, { from: 'exile', pay: n(3, 'Mountain') }); s.show('Comet cast, Birgi trigger'); s.resolveTop(); s.show('Birgi resolved'); s.resolveTop(); s.show('Comet resolved'); all(s);
    order(s); noBlock(s, 1);
    s.attack(['Birgi, God of Storytelling', 'Lab Bear']); s.show('attack, firebending triggers'); s.resolveTop(); s.show('first firebending'); s.resolveTop(); s.show('second firebending'); s.note(`step ${s.t.step}`);
    s.will(/target/i, ['p1'], 0);
    s.note('CHANGED: no way on the pay sheet to say which floating mana pays; the Bolt is paid with no source and the engine picks from the pool'); s.put('Lightning Bolt', 0, {}, { pay: [] }); s.show('Bolt cast'); s.resolveTop(); s.show('Birgi trigger resolved'); s.resolveTop(); s.show('Bolt resolved'); lives(s);
    dmg(s); s.show('damage'); lives(s); main2(s); s.show('main 2'); lives(s); goTurn(s, 6); s.show('turn ended');
  },
  'R4-002': () => {
    const s = new Stage('R4-002', [{ command: ['Kambal, Profiteering Mayor'], battlefield: ["Cathars' Crusade", 'Lab Bear', ...n(5, 'Plains')], hand: ['Exalted Sunborn', 'Raise the Alarm'] }, {}]);
    noAttack(s); order(s);
    alts(s, 'Exalted Sunborn'); const sb = s.findAny('Exalted Sunborn', 0);
    s.put(sb, 0, { alt: 'warp' }, { pay: n(2, 'Plains') }); s.resolveTop(); s.show('Sunborn resolved'); s.settle(); s.show('Crusade trigger resolved'); all(s);
    s.put('Raise the Alarm', 0, {}, { pay: n(2, 'Plains') }); s.resolveTop(); s.show('Alarm resolved, triggers'); s.settle(); s.show('all Crusade triggers resolved'); all(s);
    adv(s, 'end', { attackers: [] }); s.show('end step'); s.settle(); s.show('warp trigger resolved'); zone(s, 'exile'); all(s);
    goTurn(s, 5); s.show('turn 5'); alts(s, sb); all(s);
    s.put(sb, 0, {}, { from: 'exile', pay: n(5, 'Plains') }); s.resolveTop(); s.show('Sunborn resolved again'); s.settle(); s.show('trigger resolved'); all(s);
  },
  'R4-003': () => {
    const s = new Stage('R4-003', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Myth Unbound', ...n(4, 'Swamp'), ...n(4, 'Forest')], hand: ['Duskfang Mentor', 'Deadly Rollick'] }, {}]);
    noAttack(s); order(s); noBlock(s, 1);
    const sk = s.findAny('Skullbriar, the Walking Grave', 0);
    s.put(sk, 0, {}, { from: 'command', pay: ['Swamp', 'Forest'] }); s.settle(); s.show('Skullbriar cast'); chars(s, sk);
    s.will(/target/i, [sk], 0);
    s.put('Duskfang Mentor', 0, {}, { pay: ['Swamp', 'Forest', 'Forest'] }); s.resolveTop(); s.show('Mentor resolved, trigger'); s.resolveTop(); s.show('trigger resolved'); chars(s, sk);
    s.will(/target/i, [sk], 0); s.will(/command zone/i, true, 0);
    const h = s.t.players[0].zones.hand.length; alts(s, 'Deadly Rollick');
    s.put('Deadly Rollick', 0, { alt: 'other' }, { pay: [] }); s.show('Rollick cast'); s.resolveTop(); s.show('Rollick resolved'); zone(s, 'command'); zone(s, 'exile'); s.note(`hand ${s.t.players[0].zones.hand.length} (before Rollick ${h})`);
    s.resolveTop(); s.show('Myth Unbound resolved'); zone(s, 'hand'); s.settle();
    s.put(sk, 0, {}, { from: 'command', pay: ['Swamp', 'Swamp', 'Forest'] }); s.settle(); s.show('cast again'); chars(s, sk);
    s.attack(['Skullbriar, the Walking Grave']); s.show('attack'); dmg(s); s.show('after damage'); s.settle(); s.show('end'); lives(s); chars(s, sk); zone(s, 'hand');
  },
  'R4-004': () => {
    const s = new Stage('R4-004', [{ command: ['Captain Howler, Sea Scourge'], battlefield: ["Hazoret's Monument", ...n(6, 'Mountain')], hand: ['Kediss, Emberclaw Familiar', "Detective's Phoenix", 'Fast Forward'], graveyard: ['Blasphemous Act'] }, { battlefield: ['Lab Bear'] }]);
    order(s); noBlock(s, 1); noBlock(s, 0);
    const kd = s.findAny('Kediss, Emberclaw Familiar', 0);
    s.will(/discard/i, (q) => q.kind === 'may' ? true : pick(s, "Detective's Phoenix")(q), 0, true);
    s.put(kd, 0, {}, { pay: ['Mountain'] }); s.show('Kediss cast, Monument trigger'); s.resolveTop(); s.show('Monument resolved'); zone(s, 'hand'); zone(s, 'graveyard'); s.resolveTop(); s.show('Kediss resolved');
    const ph = s.findAny("Detective's Phoenix", 0); alts(s, ph);
    s.will(/target/i, [kd], 0); s.will(/evidence|exile/i, pick(s, 'Blasphemous Act'), 0);
    s.put(ph, 0, { alt: 'bestow' }, { from: 'graveyard', pay: ['Mountain'] }); s.show('Phoenix cast bestowed'); s.settle(); s.show('resolved'); zone(s, 'exile'); zone(s, 'hand'); chars(s, kd); chars(s, ph);
    s.attack(['Kediss, Emberclaw Familiar']); s.show('attack'); dmg(s); s.settle(); s.show('after damage'); lives(s);
    main2(s); s.show('main 2');
    s.put('Fast Forward', 0, {}, { pay: n(4, 'Mountain') }); s.show('Fast Forward cast'); s.settle(); s.show('resolved'); all(s); all(s, 1);
    s.will(/Opp: attack .*which creatures/i, () => { s.note('Opp first tries to declare no attackers'); return []; }, 1);
    s.will(/Opp: attack .*which creatures/i, (q) => { s.note(`asked again/first real answer; offered ${q.among.map((i) => s.name(i)).join(', ')} min ${q.min}`); return ['Lab Bear'].map((x) => bf(s, x, 1)); }, 1);
    goTurn(s, 4); s.show('after reaching Opp turn');
    if (s.t.turn === 4 && s.t.step === 'main1') { s.note('nothing asked yet: Opp advances with no attackers'); s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [] }, 'declares no attackers'); s.replies(); s.show('after the no-attack try'); }
    dmg(s); s.settle(); s.show('end'); lives(s);
  },
  'R4-005': () => {
    const s = new Stage('R4-005', [{ command: ['Tannuk, Steadfast Second'], battlefield: ['The Fire Crystal', 'Lab Bear', 'Lab Dragon', ...n(8, 'Mountain')], hand: ["Dragonhawk, Fate's Tempest"], library: ['Blasphemous Act', 'Forest'] }, { battlefield: ['Lab Bear'] }]);
    order(s); noAttack(s);
    s.put("Dragonhawk, Fate's Tempest", 0, {}, { pay: n(4, 'Mountain') }); s.resolveTop(); s.show('Dragonhawk resolved, trigger'); all(s); s.settle(); s.show('enters trigger resolved'); zone(s, 'exile');
    s.put('Blasphemous Act', 0, {}, { from: 'exile', pay: n(4, 'Mountain') }); s.show('Act cast'); s.settle(); s.show('Act resolved'); zone(s, 'graveyard'); zone(s, 'graveyard', 1); zone(s, 'exile');
    adv(s, 'end', { attackers: [] }); s.show('end step'); s.note(`step ${s.t.step}, turn ${s.t.turn}`); s.settle(); s.show('delayed trigger resolved'); lives(s); zone(s, 'exile');
  },
  'R4-006': () => {
    const s = new Stage('R4-006', [{ command: ['Errant and Giada'], battlefield: ['Warden of Evos Isle', 'Lab Bear', ...n(6, 'Island')], hand: ['Windreader Sphinx'] }, { battlefield: ['Lab Dragon'] }]);
    order(s); noBlock(s, 1); noBlock(s, 0); deals(s);
    s.will(/draw/i, (q) => { s.note(`draw offered to ${s.t.players[s.snap!.pending!.seat].name}`); return true; }, undefined, true);
    s.put('Windreader Sphinx', 0, {}, { pay: n(6, 'Island') }); s.settle(); s.show('Sphinx cast');
    s.note(`hand ${s.t.players[0].zones.hand.length}`);
    s.attack(['Warden of Evos Isle', 'Lab Bear']); s.show('attack, triggers'); s.resolveTop(); s.show('first resolved'); s.note(`hand ${s.t.players[0].zones.hand.length}`); dmg(s); s.settle(); s.show('after damage'); lives(s);
    s.rules = s.rules.filter((r) => !/draw/i.test(String(r.when)));
    s.will(/draw/i, () => { s.note(`draw offered to ${s.t.players[s.snap!.pending!.seat].name}; turn ${s.t.turn}, hands You ${s.t.players[0].zones.hand.length} Opp ${s.t.players[1].zones.hand.length}`); return true; }, undefined, true);
    s.will(/Opp: attack .*which creatures/i, pick(s, 'Lab Dragon'), 1); s.will(/You: attack .*which creatures/i, () => [], 0, true);
    goTurn(s, 4); s.note(`hand You ${s.t.players[0].zones.hand.length}, Opp ${s.t.players[1].zones.hand.length}`); s.show('Opp turn'); s.attack(['Lab Dragon'], 0); s.show('Dragon attacks'); s.settle(); main2(s); /* Twice: the play counted on a fault mended 28 December 2026: "advance to main 2" declared no blocks without asking the defender (509.1). You are asked, say no blocks, and the attacker has priority in that step, 117.3a. */ main2(s); s.show('end'); lives(s); s.note(`turn ${s.t.turn}, hand You ${s.t.players[0].zones.hand.length}`);
  },
  'R4-007': () => {
    const s = new Stage('R4-007', [{ command: ['Kolodin, Triumph Caster'], battlefield: ['Cid, Freeflier Pilot', 'Parhelion II', ...n(3, 'Plains')], hand: ['Interface Ace', "Smuggler's Copter"] }, {}]);
    order(s); noBlock(s, 1); deals(s);
    const ph = bf(s, 'Parhelion II');
    s.put('Interface Ace', 0, {}, { pay: n(2, 'Plains') }); s.settle(); s.show('Ace cast'); const ace = bf(s, 'Interface Ace'); chars(s, ace);
    s.put("Smuggler's Copter", 0, {}, { pay: ['Plains'] }); s.settle(); s.show('Copter cast'); const cp = bf(s, "Smuggler's Copter");
    s.abilities('Parhelion II'); s.abilities("Smuggler's Copter");
    s.will(/crew|tap/i, pick(s, 'Interface Ace'), 0);
    s.use(ph, kw(s, ph, 'crew'), 0, { pay: [] }); s.show('Parhelion crew activated'); chars(s, ace); s.resolveTop(); s.show('top resolved'); chars(s, ace); s.resolveTop(); s.show('next resolved'); chars(s, ace); chars(s, ph);
    s.will(/crew|tap/i, pick(s, 'Interface Ace'), 0);
    s.use(cp, kw(s, cp, 'crew'), 0, { pay: [] }); s.show('Copter crew activated'); chars(s, ace); s.settle(); s.show('resolved'); chars(s, ace); chars(s, cp);
    s.attack(['Parhelion II']); s.show('attack, trigger'); s.resolveTop(); s.show('trigger resolved'); all(s); dmg(s); s.settle(); s.show('end'); lives(s);
  },
  'R4-008': () => {
    const s = new Stage('R4-008', [{ command: ['Kitt Kanto, Mayhem Diva'], battlefield: ['Lab Bear', 'Lab Dragon', ...n(11, 'Plains')], hand: ['Staff of the Storyteller', 'Everything Comes to Dust'] }, { battlefield: ['Lab Bear', 'Lab Elf', 'Lab Relic'] }]);
    order(s); noAttack(s);
    s.put('Staff of the Storyteller', 0, {}, { pay: n(2, 'Plains') }); s.resolveTop(); s.show('Staff resolved'); s.resolveTop(); s.show('token trigger resolved'); s.settle(); s.show('counter trigger resolved'); const staff = bf(s, 'Staff of the Storyteller'); chars(s, staff);
    const sp = s.t.players[0].zones.battlefield.find((i) => s.name(i) === 'Spirit'); chars(s, sp);
    const bear = bf(s, 'Lab Bear');
    s.will(/convoke/i, (q) => { s.note(`convoke offered: ${q.among.map((i) => `${s.name(i)}(${s.t.players[s.t.cards[i].controller].name})`).join(', ')}`); return [sp, bear]; });
    const ec = s.findAny('Everything Comes to Dust', 0);
    s.note(`cost line: ${s.cost(ec, 0)?.lines.join(' ')}`);
    s.act({ kind: 'cast', seat: 0, iid: ec, pay: { sources: s.sources(n(8, 'Plains'), 0) } }, 'casts Everything Comes to Dust, 8 Plains, convoke Spirit and Lab Bear'); s.replies(); s.show('Dust cast'); chars(s, sp); chars(s, bear);
    s.abilities('Staff of the Storyteller');
    s.use(staff, idx(s, staff), 0, { pay: ['Plains'] }); s.show('Staff activated'); s.note(`hand ${s.t.players[0].zones.hand.length}`); s.resolveTop(); s.show('Staff ability resolved'); zone(s, 'hand'); s.resolveTop(); s.show('Dust resolved'); zone(s, 'exile'); zone(s, 'exile', 1); zone(s, 'graveyard'); zone(s, 'graveyard', 1); s.settle(); s.show('end');
  },
  'R4-009': () => {
    const s = new Stage('R4-009', [{ command: ['Tuvasa the Sunlit'], battlefield: ['Herald of the Pantheon', ...n(2, 'Plains'), 'Island', 'Forest'], hand: ['Inquisitive Glimmer', 'Myth Unbound', 'Assemble the Players'] }, {}, {}]);
    order(s); noAttack(s);
    s.put('Inquisitive Glimmer', 0, {}, { pay: ['Plains', 'Island'] }); s.show('Glimmer cast'); s.resolveTop(); s.show('Herald trigger resolved'); lives(s); s.resolveTop(); s.show('Glimmer resolved'); chars(s, bf(s, 'Inquisitive Glimmer')); lives(s); s.settle();
    s.put('Myth Unbound', 0, {}, { pay: ['Forest'] }); s.show('Myth cast'); s.resolveTop(); s.show('trigger resolved'); s.resolveTop(); s.show('Myth resolved'); lives(s); s.settle();
    s.put('Assemble the Players', 0, {}, { pay: ['Plains'] }); s.show('Assemble cast'); s.resolveTop(); s.show('trigger resolved'); s.resolveTop(); s.show('Assemble resolved'); s.settle(); lives(s);
  },
  'R4-010': () => {
    const s = new Stage('R4-010', [{ command: ['Toph, the First Metalbender'], battlefield: ['Traveling Chocobo', 'Ramunap Excavator', 'Lotus Cobra', 'Mountain'], graveyard: ['Forest'], hand: ['Minsc & Boo, Timeless Heroes'] }, {}]);
    order(s); noBlock(s, 1); deals(s);
    s.will(/colou?r|mana/i, (q) => { s.note(`colour choice: ${JSON.stringify(q.options)}`); return q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /\bR\b|red|\{R\}/i.test(o))) : true; }, 0, true);
    s.will(/create a legendary/i, (q) => q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : [], 0, true);
    s.land('Forest'); s.show('Forest played from graveyard, triggers'); s.resolveTop(); s.show('first Cobra trigger'); s.resolveTop(); s.show('second Cobra trigger'); s.settle(); s.show('after triggers'); lives(s);
    s.put('Minsc & Boo, Timeless Heroes', 0, {}, { pay: ['Mountain', 'Forest'] }); s.show('Minsc cast'); s.resolveTop(); s.show('Minsc resolved, trigger'); s.resolveTop(); s.show('enters trigger resolved'); s.settle(); s.show('stack empty');
    const mb = bf(s, 'Minsc & Boo, Timeless Heroes'); s.note(`loyalty counters ${JSON.stringify(s.t.cards[mb]?.counters)}`); s.note(`Boo count ${s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Boo').length}`);
    const top = s.t.players[0].zones.library[0]; s.note(`top of library: ${s.name(top)}`);
    acts(s, { kind: 'play_land', seat: 0, iid: top }, 'plays the Forest on top of the library'); s.show('after the library land try'); zone(s, 'library', 0);
    s.abilities('Minsc & Boo, Timeless Heroes'); const boo = bf(s, 'Boo');
    s.will(/target/i, [boo], 0);
    s.use(mb, idx(s, mb), 0); s.show('+1 activated'); s.resolveTop(); s.show('+1 resolved'); chars(s, boo); s.note(`Minsc counters ${JSON.stringify(s.t.cards[mb]?.counters)}`);
    s.attack(['Boo']); s.show('Boo attacks'); dmg(s); s.settle(); s.show('end'); lives(s); chars(s, boo);
  },
  'R4-011': () => {
    const s = new Stage('R4-011', [{ command: ['Yarus, Roar of the Old Gods'], battlefield: ['Panoptic Projektor', ...n(5, 'Mountain'), ...n(4, 'Forest')], hand: ['Den Protector', 'Blasphemous Act'], graveyard: ['Professional Face-Breaker'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Dragon'] }]);
    order(s); noAttack(s);
    const y = s.findAny('Yarus, Roar of the Old Gods', 0), dp = s.findAny('Den Protector', 0), ba = s.findAny('Blasphemous Act', 0), fb = s.findAny('Professional Face-Breaker', 0);
    s.put(y, 0, {}, { from: 'command', pay: ['Mountain', ...n(3, 'Forest')] }); s.settle(); s.show('Yarus cast');
    s.abilities('Panoptic Projektor'); const pj = bf(s, 'Panoptic Projektor');
    s.use(pj, idx(s, pj), 0, { pay: [] }); s.show('Projektor activated'); s.settle(); s.show('Projektor resolved');
    s.put(dp, 0, { faceDown: 'megamorph' }, { pay: [] }); s.settle(); s.show('Den Protector face down'); chars(s, dp);
    s.will(/command zone/i, true, 0);
    s.will(/target/i, [ba], 0); s.will(/target/i, [fb], 0);
    s.put(ba, 0, {}, { pay: [...n(4, 'Mountain'), 'Forest'] }); s.show('Act cast'); s.resolveTop(); s.show('Act resolved'); zone(s, 'graveyard'); zone(s, 'command'); zone(s, 'graveyard', 1); zone(s, 'graveyard', 2);
    s.resolveTop(); s.show('Yarus trigger resolved'); chars(s, dp); s.resolveTop(); s.show('next trigger resolved'); zone(s, 'hand'); s.resolveTop(); s.show('next'); s.settle(); s.show('end'); chars(s, dp); zone(s, 'hand'); zone(s, 'graveyard');
  },
  'R4-012': () => {
    const s = new Stage('R4-012', [{ command: ['Fynn, the Fangbearer'], battlefield: n(2, 'Forest'), hand: ['Force of Vigor', 'Blooming Stinger', 'Faithless Looting'] }, { battlefield: ['Lab Relic', "Hazoret's Monument"] }]);
    order(s); noAttack(s);
    const fv = s.findAny('Force of Vigor', 0), st = s.findAny('Blooming Stinger', 0), rl = bf(s, 'Lab Relic', 1), hz = bf(s, "Hazoret's Monument", 1);
    const tried = () => { if (s.snap?.pending) { s.note('a question is open: cancelling'); acts(s, { kind: 'cancel', seat: s.snap.pending.seat }, 'cancels the cast'); } };
    alts(s, fv);
    s.will(/target/i, [rl, hz], 0); s.will(/exile/i, pick(s, 'Blooming Stinger'), 0);
    s.note('turn 3: try by exiling Blooming Stinger'); s.put(fv, 0, { alt: 'other' }, { pay: [] }); tried(); s.show('after the exile try'); zone(s, 'hand');
    s.rules = s.rules.filter((r) => !/target|exile/.test(r.when.source ?? ''));
    s.will(/target/i, [rl, hz], 0);
    s.note('turn 3: the try with mana (two Forests) is made on a probe stage of its own, so that it cannot disturb the rest of the line');
    const q = new Stage('R4-012 (probe: Force of Vigor for mana with two Forests)', [{ command: ['Fynn, the Fangbearer'], battlefield: n(2, 'Forest'), hand: ['Force of Vigor', 'Blooming Stinger', 'Faithless Looting'] }, { battlefield: ['Lab Relic', "Hazoret's Monument"] }]);
    q.will(/target/i, [bf(q, 'Lab Relic', 1), bf(q, "Hazoret's Monument", 1)], 0);
    q.put('Force of Vigor', 0, {}, { pay: ['Forest', 'Forest'] }); if (q.snap?.pending) acts(q, { kind: 'cancel', seat: q.snap.pending.seat }, 'cancels the cast'); q.show('after the mana try'); zone(q, 'hand'); zone(q, 'graveyard');
    s.note('back on the main stage');
    goTurn(s, 4); s.show('turn 4');
    give(s, 0); if (s.snap?.stack.priority !== 0) { adv(s, 'beginning_of_combat'); s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name}`); }
    s.will(/target/i, [rl, hz], 0); s.will(/exile/i, pick(s, 'Blooming Stinger'), 0);
    alts(s, fv);
    s.put(fv, 0, { alt: 'other' }, { pay: [] }); s.show('Force cast on Opp turn'); s.note(`Forests tapped: ${perms(s, 'Forest').map((i) => !!s.t.cards[i].tapped).join(', ')}`); s.resolveTop(); s.show('resolved'); zone(s, 'exile'); zone(s, 'graveyard'); zone(s, 'hand'); zone(s, 'graveyard', 1);
  },
  'R4-013': () => {
    const s = new Stage('R4-013', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Myth Unbound', ...n(6, 'Swamp'), ...n(6, 'Forest')], graveyard: ['Increasing Savagery'] }, { command: ['Tannuk, Steadfast Second'], battlefield: n(4, 'Swamp'), hand: ['Deadly Rollick'] }]);
    order(s); noAttack(s); noBlock(s, 1); deals(s);
    const sk = s.findAny('Skullbriar, the Walking Grave', 0), is = s.findAny('Increasing Savagery', 0), dr = s.findAny('Deadly Rollick', 1);
    s.put(sk, 0, {}, { from: 'command', pay: ['Swamp', 'Forest'] }); s.settle(); s.show('Skullbriar cast');
    s.will(/target/i, [sk], 0); alts(s, is);
    s.put(is, 0, { alt: 'flashback' }, { from: 'graveyard', pay: [...n(4, 'Forest'), ...n(3, 'Swamp')] }); s.show('Savagery cast'); s.resolveTop(); s.show('resolved'); chars(s, sk); zone(s, 'exile'); zone(s, 'graveyard');
    give(s, 1);
    alts(s, dr, 1);
    s.will(/target/i, [sk], 1); s.will(/command zone/i, true, 0);
    s.put(dr, 1, {}, { pay: n(4, 'Swamp') }); s.show('Rollick cast'); s.resolveTop(); s.show('Rollick resolved'); zone(s, 'command'); s.note(`hand ${s.t.players[0].zones.hand.length}`); s.resolveTop(); s.show('Myth Unbound resolved'); zone(s, 'hand');
    s.put(sk, 0, {}, { from: 'command', pay: ['Swamp', 'Swamp', 'Forest'] }); s.settle(); s.show('cast again'); chars(s, sk);
    s.attack(['Skullbriar, the Walking Grave']); s.show('attack'); dmg(s); s.show('damage'); s.settle(); s.show('end'); lives(s); chars(s, sk); s.note(`commander damage: ${JSON.stringify(s.t.players[1].commanderDamage)}`);
  },
  'R4-014': () => {
    const s = new Stage('R4-014', [{ command: ['Beorn the Fierce'], battlefield: ['Silverback Elder', 'Lab Bear', ...n(6, 'Forest')], hand: ["Rishkar's Expertise"], library: ['Cemetery Prowler', 'Greater Gargadon'] }, { battlefield: ['Lab Relic'] }]);
    order(s); noAttack(s);
    const rx = s.findAny("Rishkar's Expertise", 0), rl = bf(s, 'Lab Relic', 1);
    s.will(/without paying|free|cast/i, (q) => { s.note(`free cast question (${q.kind}): ${q.text} offered ${(q.among ?? []).map((i) => s.name(i)).join(', ')}; on the stack ${s.snap?.stack.items.map((i) => i.source.name).join(', ')}`); return q.kind === 'may' ? true : q.among.filter((i) => s.name(i) === 'Cemetery Prowler'); }, 0);
    s.will(/choose .*Silverback|Silverback.*choose/i, /artifact|destroy/i, 0);
    s.will(/target|destroy/i, [rl], 0);
    s.will(/Prowler.*exile|exile/i, [rx], 0);
    s.put(rx, 0, {}, { pay: n(6, 'Forest') }); s.show('Expertise cast'); s.resolveTop(); s.show('Expertise resolved, stack'); zone(s, 'hand'); zone(s, 'graveyard');
    s.resolveTop(); s.show('next resolved'); zone(s, 'graveyard', 1); s.resolveTop(); s.show('next resolved (2)'); s.settle(); s.show('end'); chars(s, bf(s, 'Cemetery Prowler')); zone(s, 'hand'); zone(s, 'exile'); zone(s, 'graveyard');
  },
  'R4-015': () => {
    const s = new Stage('R4-015', [{ command: ['Atla Palani, Nest Tender'], battlefield: ['Lurking Predators', 'Terror of the Peaks', ...n(2, 'Forest')], exile: ['Greater Gargadon'], library: ['Ramunap Excavator'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }]);
    order(s); noAttack(s);
    const gg = s.findAny('Greater Gargadon', 0), tp = bf(s, 'Terror of the Peaks');
    s.setup({ type: 'counter', seat: 0, iid: gg, kind: 'time', delta: 2 });
    goTurn(s, 4); s.show('Opp turn 4'); zone(s, 'exile'); zone(s, 'library');
    s.will(/target/i, [tp], 1);
    s.will(/pay|life/i, true, 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast, triggers'); lives(s);
    s.will(/target/i, ['p1'], 0); s.will(/target/i, ['p1'], 0);
    s.resolveTop(); s.show('Lurking Predators resolved'); s.resolveTop(); s.show('Terror trigger resolved (Excavator)'); lives(s);
    give(s, 0); s.abilities('Greater Gargadon');
    const sac = idx(s, gg, (a) => a.kind === 'activated' && /sacrifice/.test(JSON.stringify(a.costs)));
    const ex = bf(s, 'Ramunap Excavator');
    s.will(/sacrifice/i, [ex], 0);
    s.use(gg, sac, 0, { zone: 'exile', pay: [], hold: true }); s.replies(); s.show('Excavator sacrificed'); s.resolveTop(); s.show('first removal resolved'); zone(s, 'exile');
    hold(s, 0); if (s.snap?.stack.priority !== 0) s.pass(); s.note(`priority ${s.t.players[s.snap?.stack.priority]?.name}`);
    const fo = bf(s, 'Forest');
    s.will(/sacrifice/i, [fo], 0);
    s.use(gg, sac, 0, { zone: 'exile', pay: [], hold: true }); s.replies(); s.show('Forest sacrificed'); s.resolveTop(); s.show('second removal resolved, last-counter trigger'); zone(s, 'exile');
    s.will(/cast/i, (q) => { s.note(`free cast question (${q.kind}): ${q.text}; turn ${s.t.turn} active ${s.t.players[s.t.activeSeat].name}`); return q.kind === 'may' ? true : q.among?.filter((i) => i === gg) ?? true; }, 0);
    lower(s, 0); s.resolveTop(); s.show('suspend trigger resolved'); s.resolveTop(); s.show('Gargadon resolved'); chars(s, gg); s.resolveTop(); s.show('Terror trigger resolved (Gargadon)'); lives(s); s.settle(); s.show('end'); lives(s); chars(s, tp); zone(s, 'graveyard'); zone(s, 'graveyard', 1);
  },
  'R4-016': () => {
    const s = new Stage('R4-016', [{ command: ['Kaalia of the Vast'], battlefield: [...n(3, 'Lab Dragon'), ...n(4, 'Mountain'), ...n(3, 'Island'), 'Plains'], hand: ['Faithless Looting', 'Warden of Evos Isle', 'Forest'], library: ["Sephara, Sky's Blade", 'Forest'] }, {}]);
    order(s); noAttack(s);
    const fl = s.findAny('Faithless Looting', 0);
    s.will(/discard/i, pick(s, 'Forest', 'Forest'), 0);
    s.put(fl, 0, {}, { pay: ['Mountain'] }); s.show('Looting cast'); s.settle(); s.show('Looting resolved'); zone(s, 'hand'); zone(s, 'graveyard');
    s.put('Warden of Evos Isle', 0, {}, { pay: n(3, 'Island') }); s.settle(); s.show('Warden cast'); chars(s, bf(s, 'Warden of Evos Isle'));
    const sf = s.findAny("Sephara, Sky's Blade", 0); alts(s, sf);
    const flyers = [...perms(s, 'Lab Dragon'), bf(s, 'Warden of Evos Isle')];
    s.will(/tap/i, (q) => { s.note(`to tap, offered ${q.among.map((i) => s.name(i)).join(', ')} ${q.min}-${q.max}`); return flyers; }, 0);
    s.put(sf, 0, { alt: 'other' }, { pay: ['Plains'] }); s.show('Sephara cast'); s.settle(); s.show('Sephara resolved'); all(s);
    s.rules = s.rules.filter((r) => !/discard/.test(r.when.source ?? ''));
    s.will(/discard/i, (q) => { s.note(`discard ${q.min}-${q.max} from ${q.among.map((i) => s.name(i)).join(', ')}`); return q.among.slice(0, q.max); }, 0);
    alts(s, fl);
    s.put(fl, 0, { alt: 'flashback' }, { from: 'graveyard', pay: n(3, 'Mountain') }); s.show('flashback cast'); s.settle(); s.show('end'); zone(s, 'hand'); zone(s, 'graveyard'); zone(s, 'exile');
  },
  'R4-017': () => {
    const s = new Stage('R4-017', [{ command: ['Scion of the Ur-Dragon'], battlefield: ['Fist of Suns', 'Lab Dragon', 'Plains', 'Island', 'Swamp', 'Forest', ...n(5, 'Mountain')], hand: ['The Ur-Dragon', 'Terror of the Peaks'] }, {}]);
    order(s); noBlock(s, 1); deals(s);
    const ur = s.findAny('The Ur-Dragon', 0), tp = s.findAny('Terror of the Peaks', 0);
    alts(s, ur); s.note(`plain cost of The Ur-Dragon: ${s.cost(ur, 0)?.lines.join(' ')}`);
    s.put(ur, 0, { alt: 'other' }, { pay: ['Plains', 'Island', 'Swamp', 'Forest', 'Mountain'] }); s.show('Ur-Dragon cast'); s.settle(); s.show('resolved'); chars(s, ur);
    s.will(/put .*permanent|onto the battlefield/i, (q) => { s.note(`put question (${q.kind}): offered ${(q.among ?? []).map((i) => s.name(i)).join(', ')}`); return q.kind === 'may' ? true : [q.among.find((i) => s.name(i) === 'Forest')]; }, 0, true);
    s.note(`hand before attack: ${s.t.players[0].zones.hand.map((i) => s.name(i)).join(', ')}`);
    s.attack(['Lab Dragon']); s.show('attack trigger'); s.resolveTop(); s.show('trigger resolved'); zone(s, 'hand'); dmg(s); s.settle(); s.show('after damage'); lives(s);
    main2(s); alts(s, tp); s.note(`plain cost of Terror of the Peaks: ${s.cost(tp, 0)?.lines.join(' ')}`); s.note(`Fist of Suns cost for Terror: ${s.cost(tp, 0, { alt: 'other' })?.lines.join(' ')}`);
    s.put(tp, 0, {}, { pay: n(4, 'Mountain') }); s.show('Terror cast'); s.settle(); s.show('end'); lives(s);
  },
  'R4-018': () => {
    const s = new Stage('R4-018', [{ command: ['Tyvar the Bellicose'], battlefield: ['Imperious Perfect', ...n(8, 'Forest')], hand: ['Realmwalker'], library: ['Gala Greeters', 'Ramunap Excavator'] }, {}, {}, {}]);
    order(s); noAttack(s);
    s.will(/type/i, (q) => { s.note(`type question; stack now ${s.snap?.stack.items.map((i) => i.source.name).join(', ') || 'empty'}`); return q.kind === 'choose_option' ? Math.max(0, q.options.indexOf('Elf')) : 'Elf'; }, 0);
    s.will(/mode|choose .*Gala/i, (q) => { s.note(`MODE ASKED: ${q.text}`); return q.kind === 'choose_modes' ? ['0'] : 0; }, 0, true);
    const gg = s.findAny('Gala Greeters', 0), re = s.findAny('Ramunap Excavator', 0);
    s.put('Realmwalker', 0, {}, { pay: n(3, 'Forest') }); s.resolveTop(); s.show('Realmwalker resolved'); const rw = bf(s, 'Realmwalker'); chars(s, rw); s.note(`Realmwalker chosen: ${JSON.stringify(s.t.cards[rw]?.chosen)}`);
    s.note(`library top: ${s.name(s.t.players[0].zones.library[0])}; card flags: ${JSON.stringify(s.t.cards[gg])}`);
    s.note(`overlay keys: ${Object.keys(s.snap?.overlay ?? {}).join(', ')}; private view keys per seat: ${JSON.stringify(Object.fromEntries(Object.entries(s.snap?.private ?? {}).map(([k, v]) => [k, Object.keys(v)])))}`);
    s.put(gg, 0, {}, { from: 'library', pay: n(2, 'Forest') }); s.show('Greeters cast from library'); s.settle(); s.show('resolved'); chars(s, gg);
    s.note(`library top now: ${s.name(s.t.players[0].zones.library[0])}`);
    s.put(re, 0, {}, { from: 'library', pay: n(3, 'Forest') }); s.show('after the Excavator try');
  },
  'R4-019': () => {
    const s = new Stage('R4-019', [{ command: ['Henzie "Toolbox" Torre'], battlefield: ['Lab Dragon', ...n(5, 'Swamp'), ...n(3, 'Mountain'), ...n(5, 'Forest')], hand: ['The Skullspore Nexus', 'Bringer of the Last Gift', 'Deadly Rollick'], graveyard: ['Ramunap Excavator'] }, { battlefield: ['Lab Dragon', 'Lab Bear'], graveyard: ['Warden of Evos Isle'] }]);
    order(s); noAttack(s);
    const hz = s.findAny('Henzie "Toolbox" Torre', 0), br = s.findAny('Bringer of the Last Gift', 0), od = bf(s, 'Lab Dragon', 1);
    s.put(hz, 0, {}, { from: 'command', pay: ['Swamp', 'Mountain', 'Forest'] }); s.settle(); s.show('Henzie cast');
    s.put('The Skullspore Nexus', 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show('Nexus cast');
    alts(s, br);
    s.put(br, 0, { alt: 'blitz' }, { pay: [...n(4, 'Swamp'), ...n(2, 'Mountain'), 'Forest'] }); s.show('Bringer cast'); s.resolveTop(); s.show('Bringer resolved, trigger');
    alts(s, 'Deadly Rollick'); s.will(/target/i, [od], 0); s.will(/command zone/i, true, 0);
    s.put('Deadly Rollick', 0, { alt: 'other' }, { pay: [] }); s.show('Rollick in response'); s.resolveTop(); s.show('Rollick resolved'); zone(s, 'exile', 1);
    s.resolveTop(); s.show('Bringer trigger resolved'); zone(s, 'graveyard'); zone(s, 'graveyard', 1); zone(s, 'command'); s.resolveTop(); s.show('Nexus trigger resolved'); s.settle(); all(s); all(s, 1);
    adv(s, 'end', { attackers: [] }); s.show('end step, triggers'); s.settle(); s.show('end step resolved'); zone(s, 'hand'); zone(s, 'graveyard'); all(s);
  },
  'R4-020': () => {
    const s = new Stage('R4-020', [{ command: ['Averna, the Chaos Bloom'], battlefield: ['Rashmi, Eternities Crafter', ...n(8, 'Mountain')], hand: ['Call Forth the Tempest'], library: ['Ramunap Excavator', 'Forest', 'Professional Face-Breaker', 'Den Protector'] }, { battlefield: ['Lab Dragon', 'Windreader Sphinx'] }]);
    order(s, /cascade/i, /Rashmi/i); noAttack(s);
    const lib = () => s.note(`library top: ${s.t.players[0].zones.library.slice(0, 4).map((i) => s.name(i)).join(', ')}; bottom: ${s.t.players[0].zones.library.slice(-3).map((i) => s.name(i)).join(', ')}`);
    s.will(/face down|face up|how/i, (q) => { s.note(`face question ${q.text} ${JSON.stringify(q.options)}`); return q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /up|normal/i.test(o))) : false; }, 0, true);
    s.will(/cast/i, (q) => { s.note(`free-cast question (${q.kind}): ${q.text}; offered ${(q.among ?? []).map((i) => s.name(i)).join(', ')}`); return q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : q.among.slice(0, 1); }, 0, true);
    s.put('Call Forth the Tempest', 0, {}, { pay: n(8, 'Mountain') }); s.show('Call Forth cast, triggers'); lib();
    s.resolveTop(); s.show('Rashmi resolved'); lib(); s.resolveTop(); s.show('Excavator resolved (stack)'); s.resolveTop(); s.show('first cascade resolved'); lib(); s.resolveTop(); s.show('Face-Breaker resolved'); s.resolveTop(); s.show('second cascade resolved'); lib(); s.resolveTop(); s.show('Den Protector resolved'); s.resolveTop(); s.show('Call Forth resolved'); s.settle(); s.show('end'); lives(s); zone(s, 'graveyard'); zone(s, 'graveyard', 1); all(s); lib();
  },
  'R4-021': () => {
    const s = new Stage('R4-021', [{ command: ['Yedora, Grave Gardener'], battlefield: ['Solid Ground', ...n(10, 'Forest')], hand: ["Bumi's Feast Lecture", 'Den Protector'] }, {}]);
    order(s); noBlock(s, 1); deals(s);
    const forests = perms(s, 'Forest'), A = forests[forests.length - 1], lec = s.findAny("Bumi's Feast Lecture", 0), dp = s.findAny('Den Protector', 0);
    s.note(`Forest A is ${A}; the lands tapped for mana are taken from the other nine first`);
    s.will(/target/i, [A], 0);
    s.put(lec, 0, {}, { pay: n(2, 'Forest') }); s.settle(); s.show('first Lecture resolved'); chars(s, A); zone(s, 'graveyard'); s.note(`Food: ${perms(s, 'Food').length}`);
    s.put(dp, 0, { faceDown: 'megamorph' }, { pay: n(3, 'Forest') }); s.settle(); s.show('Den Protector face down');
    s.will(/target/i, [lec], 0);
    acts(s, { kind: 'turn_face_up', seat: 0, iid: dp, pay: { sources: s.sources(n(2, 'Forest'), 0) } }, 'turns Den Protector face up (megamorph)'); s.show('turned face up'); chars(s, dp); s.settle(); s.show('trigger resolved'); zone(s, 'hand');
    s.rules = s.rules.filter((r) => !/target/.test(r.when.source ?? ''));
    s.will(/target/i, [A], 0);
    s.put(lec, 0, {}, { pay: n(2, 'Forest') }); s.settle(); s.show('second Lecture resolved'); chars(s, A); s.note(`Forest A tapped ${!!s.t.cards[A].tapped}; Food: ${perms(s, 'Food').length}`);
    s.attack([A]); s.show('Forest A attacks'); dmg(s); s.settle(); s.show('end'); lives(s); chars(s, A); s.abilities('Forest');
  },
  'R4-022': () => {
    const s = new Stage('R4-022', [{ command: ['Voja, Jaws of the Conclave'], battlefield: n(9, 'Forest'), hand: ['Cemetery Prowler', 'Champions of the Perfect', 'Imperious Perfect', 'Den Protector'] }, { command: ['Tannuk, Steadfast Second'], battlefield: n(4, 'Swamp'), hand: ['Deadly Rollick'] }, { graveyard: ['Interface Ace'] }]);
    order(s); noAttack(s);
    const ace = s.findAny('Interface Ace', 2), ip = s.findAny('Imperious Perfect', 0), ch = s.findAny('Champions of the Perfect', 0), dr = s.findAny('Deadly Rollick', 1);
    s.will(/exile/i, (q) => { s.note(`Prowler/exile offered: ${(q.among ?? []).map((i) => `${s.name(i)}(${s.t.players[s.t.cards[i].owner].name})`).join(', ')}`); return q.kind === 'may' ? true : [ace]; }, 0);
    s.put('Cemetery Prowler', 0, {}, { pay: n(3, 'Forest') }); s.resolveTop(); s.show('Prowler resolved, trigger'); s.settle(); s.show('trigger resolved'); zone(s, 'exile', 2);
    s.will(/behold|Elf|exile/i, (q) => { s.note(`additional cost (${q.kind}): ${q.text}; offered ${(q.among ?? []).map((i) => s.name(i)).join(', ')}`); return q.kind === 'may' ? true : [ip]; }, 0);
    s.note(`cost line for Champions: ${s.cost(ch, 0)?.lines.join(' ')}`);
    s.put(ch, 0, {}, { pay: n(3, 'Forest') }); s.show('Champions cast'); zone(s, 'exile'); zone(s, 'hand'); s.settle(); s.show('Champions resolved'); chars(s, ch);
    s.put('Den Protector', 0, {}, { pay: ['Forest'] }); s.show('Den Protector cast, trigger'); s.note(`hand ${s.t.players[0].zones.hand.length}`); s.resolveTop(); s.show('draw trigger resolved'); zone(s, 'hand'); s.resolveTop(); s.show('Den Protector resolved'); s.settle();
    give(s, 1);
    s.will(/target/i, [ch], 1);
    alts(s, dr, 1);
    s.put(dr, 1, {}, { pay: n(4, 'Swamp') }); s.show('Rollick cast'); s.resolveTop(); s.show('Rollick resolved'); s.resolveTop(); s.show('leaves trigger resolved'); zone(s, 'hand'); zone(s, 'exile');
    s.note(`cost line for Imperious Perfect: ${s.cost(ip, 0)?.lines.join(' ')}; hand ${s.t.players[0].zones.hand.length}`);
    s.put(ip, 0, {}, { pay: n(2, 'Forest') }); s.show('Perfect cast'); s.settle(); s.show('end'); zone(s, 'hand');
  },
  'R4-023': () => {
    const s = new Stage('R4-023', [{ command: ['Galadriel, Light of Valinor'], battlefield: ['Lab Elf', ...n(2, 'Island'), ...n(5, 'Forest')], hand: ['Starfield Vocalist', 'Arboreal Alliance'] }, {}]);
    order(s); noBlock(s, 1); deals(s); noAttack(s);
    const sv = s.findAny('Starfield Vocalist', 0), elf = bf(s, 'Lab Elf');
    s.will(/populate|copy/i, (q) => { s.note(`populate question (${q.kind}): offered ${(q.among ?? []).map((i) => s.name(i)).join(', ')}`); return q.kind === 'may' ? true : [q.among.find((i) => s.name(i) === 'Treefolk')]; }, 0, true);
    alts(s, sv);
    s.put(sv, 0, { alt: 'warp' }, { pay: n(2, 'Island') }); s.settle(); s.show('Vocalist warped');
    s.put('Arboreal Alliance', 0, { x: 3 }, { pay: n(5, 'Forest') }); s.resolveTop(); s.show('Alliance resolved, triggers'); s.settle(); s.show('triggers resolved'); all(s);
    s.rules = s.rules.filter((r) => !/which creatures/.test(r.when.source ?? ''));
    s.attack(['Lab Elf']); s.show('attack, trigger'); s.note(`stack: ${s.snap?.stack.items.map((i) => i.text).join(' | ')}`); s.settle(); s.show('populate resolved'); all(s); dmg(s); s.settle(); s.show('after damage'); lives(s);
    noAttack(s); adv(s, 'end', { attackers: [] }); s.show('end step'); s.settle(); s.show('warp trigger resolved'); zone(s, 'exile'); all(s);
    goTurn(s, 5); s.show('turn 5'); alts(s, sv);
    s.put(sv, 0, {}, { from: 'exile', pay: [...n(2, 'Island'), ...n(2, 'Forest')] }); s.settle(); s.show('Vocalist cast from exile'); adv(s, 'end', { attackers: [] }); s.settle(); s.show('turn 5 end step'); zone(s, 'exile'); s.note(`turn ${s.t.turn} step ${s.t.step}`); all(s);
  },
  'R4-024': () => {
    const s = new Stage('R4-024', [{ command: ['Esika, God of the Tree // The Prismatic Bridge'], battlefield: ['Ultima, Origin of Oblivion', ...n(4, 'Forest')], hand: ['The Capitoline Triad'], graveyard: ['The Ur-Dragon', 'The Skullspore Nexus', "Sephara, Sky's Blade", "Dragonhawk, Fate's Tempest", 'Rashmi, Eternities Crafter', 'Faithless Looting'] }, {}]);
    order(s); noBlock(s, 1); deals(s);
    const forests = perms(s, 'Forest'), A = forests[0], ul = bf(s, 'Ultima, Origin of Oblivion'), tr = s.findAny('The Capitoline Triad', 0);
    s.will(/target/i, [A], 0);
    s.attack(['Ultima, Origin of Oblivion']); s.show('attack trigger'); s.resolveTop(); s.show('trigger resolved'); chars(s, A); dmg(s); s.settle(); s.show('after damage'); lives(s); main2(s); s.note(`step ${s.t.step}`);
    s.abilities('Forest'); s.note(`cost line for Triad: ${s.cost(tr, 0)?.lines.join(' ')}`);
    s.put(tr, 0, {}); s.show('Triad cast'); s.note(`Forest A tapped ${!!s.t.cards[A].tapped}; pool ${JSON.stringify(s.snap?.pool)}`); s.settle(); s.show('Triad resolved'); s.note(`pool ${JSON.stringify(s.snap?.pool)}`);
    s.abilities('The Capitoline Triad');
    const k = idx(s, tr);
    const gy = (nm: string) => s.t.players[0].zones.graveyard.find((i) => s.name(i) === nm);
    const four = ['The Ur-Dragon', 'The Skullspore Nexus', "Sephara, Sky's Blade", "Dragonhawk, Fate's Tempest"];
    s.will(/exile/i, (q) => { s.note(`exile offered: ${q.among.map((i) => s.name(i)).join(', ')} ${q.min}-${q.max}; first answer: four cards (29)`); return four.map(gy); }, 0);
    s.will(/exile/i, (q) => { s.note('asked again: five cards (33)'); return [...four, 'Rashmi, Eternities Crafter'].map(gy); }, 0);
    s.use(tr, k, 0, { pay: [], hold: true }); s.reply(); s.show('after the four-card try'); zone(s, 'exile'); zone(s, 'graveyard');
    if (s.snap?.pending) { s.reply(); } else { s.use(tr, k, 0, { pay: [] }); }
    s.show('activated with five'); s.settle(); s.show('resolved'); zone(s, 'exile'); zone(s, 'graveyard'); chars(s, ul); chars(s, tr); s.note(`overlay emblems: ${JSON.stringify(s.snap?.overlay?.emblems)}`); lives(s);
  },
  'R4-025': () => {
    const s = new Stage('R4-025', [{ command: ['Hearthhull, the Worldseed'], battlefield: ['Lab Bear', 'Swamp', 'Mountain', ...n(3, 'Forest')], hand: ['Szarel, Genesis Shepherd', 'Lightning Bolt'], graveyard: ['Evolving Wilds'] }, {}]);
    order(s); noAttack(s);
    s.setup({ type: 'token_create', seat: 0, def: predefinedTokenDef('Treasure')!, count: 1 });
    const bear = bf(s, 'Lab Bear'), ew = s.findAny('Evolving Wilds', 0);
    s.put('Szarel, Genesis Shepherd', 0, {}, { pay: ['Swamp', 'Mountain', ...n(3, 'Forest')] }); s.settle(); s.show('Szarel cast'); const sz = bf(s, 'Szarel, Genesis Shepherd');
    acts(s, { kind: 'play_land', seat: 0, iid: ew }, 'plays Evolving Wilds from the graveyard'); s.show('Wilds played'); s.note(`Wilds tapped ${!!s.t.cards[ew].tapped}`);
    s.abilities('Evolving Wilds');
    s.will(/target/i, (q) => { s.note(`Szarel target offered: ${q.among.map((i) => s.label(i)).join(', ')} ${q.min}-${q.max}`); return [bear]; }, 0);
    s.will(/search/i, (q) => { s.note(`search offered ${q.among.length} cards`); return q.among.slice(0, 1); }, 0);
    s.use(ew, idx(s, ew), 0, { pay: [] }); s.show('Wilds activated'); s.resolveTop(); s.show('first resolution'); chars(s, bear); s.resolveTop(); s.show('second resolution'); s.settle();
    s.note(`new Forest tapped: ${perms(s, 'Forest').map((i) => !!s.t.cards[i].tapped).join(', ')}`);
    acts(s, { kind: 'play_land', seat: 0, iid: ew }, 'tries to play Evolving Wilds from the graveyard again'); s.show('after the second try');
    const tre = bf(s, 'Treasure');
    s.will(/target/i, ['p1'], 0);
    s.abilities('Treasure');
    s.use(tre, idx(s, tre, (a) => a.kind === 'activated'), 0, { color: 'R' }); s.show('Treasure sacrificed'); s.put('Lightning Bolt', 0, {}, { pay: [] }); s.show('Bolt cast'); s.settle(); s.show('end'); chars(s, bear); lives(s);
  },
  'R4-026': () => {
    const s = new Stage('R4-026', [{ command: ['Arcades, the Strategist'], battlefield: ['Assemble the Players', 'Windreader Sphinx', ...n(11, 'Plains')], hand: ['Dusk // Dawn'], graveyard: ['Den Protector'], library: ['Interface Ace', 'Cid, Freeflier Pilot'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Dragon'] }]);
    order(s); noAttack(s);
    const ace = s.findAny('Interface Ace', 0), cid = s.findAny('Cid, Freeflier Pilot', 0), dd = s.findAny('Dusk // Dawn', 0);
    s.put(ace, 0, {}, { from: 'library', pay: n(2, 'Plains') }); s.settle(); s.show('Ace cast from the library');
    s.note(`library top: ${s.name(s.t.players[0].zones.library[0])}`);
    s.put(cid, 0, {}, { from: 'library', pay: n(3, 'Plains') }); s.show('after the Cid try');
    if (s.snap?.pending) acts(s, { kind: 'cancel', seat: s.snap.pending.seat }, 'cancels');
    s.settle(); s.show('state before Dusk');
    s.put(dd, 0, { half: 0 }, { pay: n(4, 'Plains') }); s.show('Dusk cast'); s.settle(); s.show('Dusk resolved'); zone(s, 'graveyard'); zone(s, 'graveyard', 2); alts(s, dd);
    s.put(dd, 0, { half: 1, alt: 'aftermath' }, { from: 'graveyard', pay: n(5, 'Plains') }); s.show('Dawn cast'); s.note('the "cost" in the cast line above is the script tool\'s own reckoning for a half; five Plains were tapped'); s.note(`floating after paying: ${JSON.stringify(s.snap?.pool)}`); s.settle(); s.show('Dawn resolved'); zone(s, 'hand'); zone(s, 'graveyard'); zone(s, 'exile');
  },
  'R4-027': () => {
    const s = new Stage('R4-027', [{ command: ['Galadriel, Light of Valinor'], battlefield: ['Gala Greeters', ...n(9, 'Forest')], hand: ['Galadhrim Brigade', 'Den Protector'] }, {}]);
    order(s); noAttack(s);
    const gg = bf(s, 'Gala Greeters');
    const want = [/Treasure/i, /counter/i, /life/i];
    s.will(/choose .*Gala|Gala.*mode|choose 1/i, (q) => { s.note(`mode question: ${q.text}; options ${JSON.stringify(q.options)}; unavailable ${JSON.stringify(q.unavailable)}`); const w = want.find((r) => q.options.some((o, i) => r.test(o) && !q.unavailable?.[i])); const k = q.options.findIndex((o, i) => w?.test(o) && !q.unavailable?.[i]); want.splice(want.indexOf(w), 1); return q.kind === 'choose_modes' ? [String(k)] : k; }, 0, true);
    s.put('Galadhrim Brigade', 0, { squad: 2 }, { pay: n(7, 'Forest') }); s.show('Brigade cast'); s.resolveTop(); s.show('Brigade resolved, triggers'); s.resolveTop(); s.show('first of the two'); s.resolveTop(); s.show('second of the two (tokens?)'); s.resolveTop(); s.show('next'); s.resolveTop(); s.show('next'); s.settle(); s.show('all resolved'); all(s); lives(s); s.note(`Treasures ${perms(s, 'Treasure').map((i) => `tapped ${!!s.t.cards[i].tapped}`).join(', ')}`);
    s.put('Den Protector', 0, {}, { pay: n(2, 'Forest') }); s.resolveTop(); s.show('Den Protector resolved'); s.settle(); s.show('end'); chars(s, bf(s, 'Den Protector')); lives(s); chars(s, gg);
  },
  'R4-028': () => {
    const s = new Stage('R4-028', [{ command: ['Aerid Konstrari'], battlefield: ['The Fire Crystal', 'Professional Face-Breaker', 'Kediss, Emberclaw Familiar', ...n(2, 'Mountain'), ...n(2, 'Forest')], hand: ['Ragavan, Nimble Pilferer'] }, { library: ['Lightning Bolt'] }]);
    order(s); noBlock(s, 1); deals(s);
    const ae = s.findAny('Aerid Konstrari', 0), rg = s.findAny('Ragavan, Nimble Pilferer', 0), fbk = bf(s, 'Professional Face-Breaker'), kd = bf(s, 'Kediss, Emberclaw Familiar');
    s.note(`cost line Aerid: ${s.cost(ae, 0)?.lines.join(' ')}`);
    s.put(ae, 0, {}, { from: 'command', pay: ['Mountain', 'Forest', 'Forest'] }); s.resolveTop(); s.show('Aerid resolved, trigger'); s.settle(); s.show('trigger resolved'); all(s);
    alts(s, rg);
    s.put(rg, 0, { alt: 'dash' }, { pay: ['Mountain'] }); s.settle(); s.show('Ragavan dashed');
    s.attack(['Aerid Konstrari', 'Ragavan, Nimble Pilferer', 'Kediss, Emberclaw Familiar']); s.show('attack'); hold(s, 0); if (s.t.step === 'declare_attackers') s.block([]); s.show('after blocks'); if (!s.snap?.stack.items.length && s.t.step === 'declare_blockers') s.pass(2); s.show('damage, triggers'); s.note(`step ${s.t.step}`); lives(s);
    s.note('CHANGED: with all three damage triggers resolved the table goes straight on to main phase 2 even with a hand raised (seen in an earlier run), so only the top one (Ragavan) is resolved before the Bolt is cast, the other two still waiting under it');
    s.resolveTop(); hold(s, 0);
    s.show('damage triggers resolved'); s.note(`step ${s.t.step}; Treasures ${perms(s, 'Treasure').length}`); zone(s, 'exile', 1); lives(s);
    const bolt = s.t.players[1].zones.exile.find((i) => s.name(i) === 'Lightning Bolt');
    const tres = perms(s, 'Treasure');
    s.use(tres[0], idx(s, tres[0], (a) => a.kind === 'activated'), 0, { color: 'R' }); s.show('Treasure sacrificed for R');
    s.will(/target/i, ['p1'], 0);
    if (bolt) { s.put(bolt, 0, {}, { pay: [] }); s.show('Bolt cast'); s.settle(); s.show('Bolt resolved'); lives(s); } else s.note('no Lightning Bolt in exile');
    lower(s, 0); main2(s); s.note(`step ${s.t.step}`);
    s.abilities('Professional Face-Breaker');
    const t2 = perms(s, 'Treasure')[0];
    s.will(/sacrifice/i, [t2], 0);
    s.use(fbk, idx(s, fbk, (a) => a.kind === 'activated'), 0, { pay: [] }); s.settle(); s.show('Face-Breaker ability resolved'); zone(s, 'exile');
    const fx = s.t.players[0].zones.exile.find((i) => s.name(i) === 'Forest');
    if (fx) { acts(s, { kind: 'play_land', seat: 0, iid: fx }, 'plays the exiled Forest'); s.show('Forest played'); }
    adv(s, 'end'); s.show('end step'); s.settle(); s.show('dash trigger resolved'); zone(s, 'hand'); lives(s);
  },
});
