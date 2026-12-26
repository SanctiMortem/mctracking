// @ts-nocheck
// a transcript script, run with tsx
import { Stage, play } from '../stage';

const n = (k: number, c: string) => Array(k).fill(c) as string[];
const bf = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.find((i) => s.name(i) === name || s.name(i).split(' // ').includes(name));
const perms = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.filter((i) => s.name(i) === name);
const zone = (s: Stage, z: string, seat = 0) => s.note(`${s.t.players[seat].name} ${z}: ${(s.t.players[seat].zones[z] ?? []).map((i) => s.name(i)).join(', ') || 'empty'}`);
const chars = (s: Stage, iid: string) => { if (!iid) { s.note('(not there)'); return; } const c = s.chars(iid); s.note(`${s.name(iid)}: ${JSON.stringify(c)} controller ${s.t.players[s.t.cards[iid].controller].name}${s.t.cards[iid].tapped ? ' TAPPED' : ''}`); };
const idx = (s: Stage, iid: string, f: (a: any) => boolean = (a) => a.kind === 'activated' && !a.isManaAbility, face = 0) => s.behaviourOf(s.t.cards[iid].copyOf ?? s.t.cards[iid].defId).faces[face].abilities.findIndex(f);
const hold = (s: Stage, seat = 1) => s.act({ kind: 'hold', seat, mode: 'all' }, 'raises a hand (hold all)');
const who = (s: Stage) => s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`);
/** Another player takes priority: they raise a hand and whoever has it passes. */
const give = (s: Stage, seat = 1) => { hold(s, seat); if (s.snap?.stack.priority !== seat) s.pass(); who(s); };
const order = (s: Stage, ...res: RegExp[]) => s.will(/order your/i, (q: any) => { const rank = (l: string) => { const k = res.findIndex((r) => r.test(l)); return k < 0 ? res.length : k; }; return [...q.items].sort((a: any, b: any) => rank(a.label) - rank(b.label)).map((i: any) => i.id); }, undefined, true);
const offered = (s: Stage, q: any) => s.note(`offered to ${s.t.players[s.snap!.pending!.seat].name}: ${(q.among ?? []).map((i) => `${s.label(i)}${s.t.cards[i] ? `(${s.t.players[s.t.cards[i].controller].name})` : ''}`).join(', ') || q.options?.join(' | ')}`);
const pick = (s: Stage, ...names: string[]) => (q) => { offered(s, q); if (q.kind === 'may') return true; const used = new Set(); return names.map((nm) => { const g = q.among.find((i) => !used.has(i) && (i === nm || s.label(i) === nm)); if (g) used.add(g); else s.note(`NOTE: ${nm} not offered`); return g; }).filter(Boolean); };
/** Of these names / ids, those this question offers. */
const want = (s: Stage, ...names: string[]) => (q) => { offered(s, q); const used = new Set(); return names.flatMap((nm) => { if (used.size >= q.max) return []; const g = q.among.find((i) => !used.has(i) && (i === nm || s.label(i) === nm)); if (!g) return []; used.add(g); return [g]; }); };
const adv = (s: Stage, until: string) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until }, `goes to ${until}`); s.replies(); return s; };
const acts = (s: Stage, a: any, label: string) => { const ok = s.act(a, label); if (ok) s.replies(); return ok; };
const deals = (s: Stage) => s.will(/^Combat damage/, 'Deal combat damage', undefined, true);
const unblockedDmg = (s: Stage) => { if (['declare_attackers', 'declare_blockers'].includes(s.t.step!)) adv(s, 'main2'); };

/** One advance, leaving whatever it puts on the stack there. */
const go = (s: Stage, until: string) => { if (s.snap?.stack.priority !== s.t.activeSeat && s.snap?.stack.priority != null) s.pass(); s.act({ kind: 'advance', seat: s.t.activeSeat, until }, `goes to ${until}`); s.replies(); };
/** Pass a turn round (no attacks) until it is You's upkeep. */
const toMyUpkeep = (s: Stage) => {
  s.will(/which creatures/i, () => [], undefined, true); const mine = s.rules.at(-1);
  for (let i = 0; i < 30 && !(s.t.turn > 3 && s.t.activeSeat === 0); i++) go(s, s.t.activeSeat === s.t.players.length - 1 ? 'upkeep' : 'next_turn');
  s.rules = s.rules.filter((r) => r !== mine); who(s);
};
/** Go on to this step of turn `turn`. */
const toTurn = (s: Stage, turn: number, step: string) => { for (let i = 0; i < 40 && !(s.t.turn === turn && s.t.step === step); i++) { s.settle(); if (s.t.turn === turn && s.t.step === step) break; go(s, s.t.turn < turn - 1 || (s.t.turn === turn - 1 && s.t.step === step) ? 'next_turn' : step); } who(s); };
/** Attacks nothing whenever asked, until `off` is called. */
const noAttacks = (s: Stage) => { s.will(/which creatures/i, () => [], undefined, true); const mine = s.rules.at(-1); return () => { s.rules = s.rules.filter((r) => r !== mine); }; };
const lives = (s: Stage) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}${p.poison ? ` poison ${p.poison}` : ''}`).join(', ')}`);

play({
  'R3-194': () => {
    const s = new Stage('R3-194', [{ battlefield: ['Lab Bear', ...n(3, 'Forest'), ...n(2, 'Island'), ...n(2, 'Mountain')], hand: ["T'Pring, Never Parted", 'Lightning Bolt', 'Lightning Bolt'] }, {}, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Elf'] }]);
    const bear = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 2), elf = bf(s, 'Lab Elf', 3); order(s);
    s.will(/target/i, want(s, bear, dr), 0); s.will(/target/i, want(s, dr), 0);
    s.put("T'Pring, Never Parted", 0, {}, { pay: ['Forest', 'Forest', 'Forest', 'Island', 'Island'] }); s.resolveTop(); s.show("T'Pring resolved, trigger");
    s.rules = s.rules.filter((r) => r.used || r.always);
    s.will(/fight/i, true, 0);
    s.resolveTop(); s.show('enter trigger resolved'); s.note(`damage: ${JSON.stringify(s.snap!.overlay.damage)}`); zone(s, 'hand');
    s.settle(); s.show('death trigger resolved'); zone(s, 'hand');
    s.will(/target/i, [dr], 0);
    s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.settle(); s.show('first Bolt and its triggers resolved'); zone(s, 'hand');
    s.will(/target/i, [elf], 0);
    s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.settle(); s.show('second Bolt resolved'); zone(s, 'hand');
  },
  'R3-195': () => {
    const s = new Stage('R3-195', [{ battlefield: ['Klothys, God of Destiny', 'Raphael, Tag Team Tough', 'Silverback Elder'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }, {}, { graveyard: ['Lab Elf'] }]);
    order(s); deals(s); s.will(/block/i, () => [], undefined, true);
    const elf = s.findAny('Lab Elf', 3, 'graveyard');
    s.will(/target/i, pick(s, elf), 0);
    toMyUpkeep(s); s.show('your upkeep'); s.to('draw'); s.show('draw step'); s.to('main1'); s.show('first main phase'); s.settle(); s.show('Klothys trigger resolved'); lives(s); zone(s, 'exile', 3);
    const kl = bf(s, 'Klothys, God of Destiny'), ra = bf(s, 'Raphael, Tag Team Tough'); chars(s, kl);
    s.attack([['Raphael, Tag Team Tough', 1], ['Klothys, God of Destiny', 2]]); s.show('first attack');
    for (let i = 0; i < 8 && !(s.t.step === 'combat_damage' && s.snap?.stack.items.length); i++) s.pass();
    s.show('first combat damage'); lives(s);
    // Pass by hand until the second combat's attack is asked, so that Opp's hand is up before it is answered.
    for (let i = 0; i < 12 && !(s.snap?.pending && /which creatures/i.test(s.question?.text ?? '')); i++) s.act({ kind: 'pass', seat: s.snap!.stack.priority }, 'pass');
    s.show('Raphael trigger resolved'); chars(s, ra); chars(s, kl);
    hold(s, 1);
    s.reply(pick(s, 'Raphael, Tag Team Tough', 'Klothys, God of Destiny'));
    if (s.snap?.pending) s.reply(/Dani/);
    s.show('second combat: declare attackers'); who(s);
    chars(s, ra); chars(s, kl); if (s.snap?.stack.priority !== 1) give(s, 1); who(s);
    s.will(/target/i, [ra], 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); s.resolveTop(); s.show('Swords resolved'); chars(s, kl); lives(s);
    s.will(/command zone/i, true, 0);
    acts(s, { kind: 'hold', seat: 1, on: false }, 'lowers the hand');
    if (s.t.step !== 'main2') s.to('main2'); s.show('second main phase'); lives(s); chars(s, bf(s, 'Klothys, God of Destiny'));
  },
  'R3-196': () => {
    const s = new Stage('R3-196', [{ battlefield: ['Plains', ...n(5, 'Swamp')], hand: ['Silence', "Patriarch's Bidding"], graveyard: ['Lab Dragon', 'Lab Elf'] }, { battlefield: n(2, 'Island'), hand: ['Counterspell'], graveyard: ['Lab Elf', 'Lab Bear'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'], graveyard: ['Lab Dragon', 'Lab Bear', 'Morophon, the Boundless'] }]);
    order(s);
    s.put('Silence', 0, {}, { pay: ['Plains'] }); s.show('Silence cast'); hold(s, 2); for (let i = 0; i < 3 && s.snap?.stack.priority !== 2; i++) s.pass(); who(s);
    s.will(/target/i, ['p0'], 2);
    s.put('Lightning Bolt', 2, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.resolveTop(); s.show('Bolt resolved'); acts(s, { kind: 'hold', seat: 2, on: false }, 'lowers the hand'); s.resolveTop(); s.show('Silence resolved'); lives(s);
    s.put("Patriarch's Bidding", 0, {}, { pay: n(5, 'Swamp') }); s.show('Bidding cast'); give(s, 1);
    s.put('Counterspell', 1, {}, { pay: ['Island', 'Island'] }); s.show('Counterspell attempt');
    if (s.snap?.pending) acts(s, { kind: 'cancel', seat: s.snap.pending.seat }, 'cancels');
    acts(s, { kind: 'hold', seat: 1, on: false }, 'lowers the hand');
    const type = (t: string) => (q) => { offered(s, q); if (q.kind === 'choose_option') { const k = q.options.findIndex((o) => o === t || o.startsWith(t)); if (k < 0) s.note(`NOTE: ${t} not among the options`); return Math.max(0, k); } return t; };
    s.will(/type/i, type('Dragon'), 0); s.will(/type/i, type('Elf'), 1); s.will(/type/i, type('Dragon'), 2); s.will(/type/i, type('Dragon'), 2);
    s.resolveTop(); s.show('Bidding resolved'); s.settle(); s.show('end');
    for (const p of [0, 2]) for (const i of s.t.players[p].zones.battlefield.filter((x) => /Dragon|Morophon|Elf/.test(s.name(x)))) chars(s, i);
    const mo = bf(s, 'Morophon, the Boundless', 2); if (mo) s.note(`Morophon chosen: ${JSON.stringify(s.t.cards[mo].chosen)}`);
  },
  'R3-197': () => {
    const s = new Stage('R3-197', [{ battlefield: ['The Queen of Dale', 'Elesh Norn, Mother of Machines', 'Impact Tremors'], library: ['Lab Bear', 'Forest'] }, { battlefield: n(4, 'Plains'), hand: ['Banishing Light', 'Sol Ring'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }]);
    order(s); s.will(/which creatures/i, () => [], undefined, true); adv(s, 'next_turn'); s.show("Opp's turn"); if (s.t.step !== 'main1') adv(s, 'main1'); zone(s, 'hand');
    s.will(/target/i, (q) => { offered(s, q); return [q.among[0]]; }, 1);
    s.put('Banishing Light', 1, {}, { pay: n(3, 'Plains') }); s.show('Banishing Light cast'); s.resolveTop(); s.show('Queen trigger resolved'); zone(s, 'graveyard');
    for (let i = 0; i < 4 && s.snap?.stack.items.length > 1; i++) { s.resolveTop(); s.show('a trigger resolved'); }
    lives(s); s.resolveTop(); s.show('Banishing Light resolved'); s.settle(); s.show('stack empty'); zone(s, 'exile');
    s.put('Sol Ring', 1, {}, { pay: ['Plains'] }); s.show('Sol Ring cast'); s.settle(); s.show('Sol Ring resolved');
    hold(s, 2); for (let i = 0; i < 2 && s.snap?.stack.priority !== 2; i++) s.pass(); who(s);
    s.will(/target/i, ['p1'], 2);
    s.put('Lightning Bolt', 2, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.resolveTop(); s.show('first resolves'); s.settle(); s.show('end'); lives(s); zone(s, 'graveyard'); s.note(`Soldiers: ${perms(s, 'Human Soldier').length || perms(s, 'Soldier').length}`);
  },
  'R3-198': () => {
    const s = new Stage('R3-198', [{ battlefield: ['Viscera Seer', 'Lab Elf', 'Lab Bear', 'Lab Bear', ...n(3, 'Swamp'), 'Mountain'], hand: ['Sephiroth, Fabled SOLDIER', 'Lightning Bolt'] }, {}, { battlefield: ['Charismatic Conqueror'] }, {}]);
    const seer = bf(s, 'Viscera Seer'), elf = bf(s, 'Lab Elf'), [a, b] = perms(s, 'Lab Bear'); order(s);
    s.will(/tap /i, (q) => { offered(s, q); return false; }, 0);
    s.will(/sacrifice/i, (q) => { offered(s, q); return q.kind === 'may' ? true : [elf]; }, 0); s.will(/sacrifice/i, (q) => { offered(s, q); return [elf]; }, 0);
    s.will(/scry/i, (q) => (q.kind === 'order_library' ? { top: q.cards, away: [] } : q.kind === 'choose_objects' ? [] : true), 0, true);
    const target = (seat: number) => s.will(/which opponent|target/i, (q) => { offered(s, q); return [`p${seat}`]; }, 0);
    target(1);
    s.put('Sephiroth, Fabled SOLDIER', 0, {}, { pay: n(3, 'Swamp') }); s.resolveTop(); s.show('Sephiroth resolved, triggers'); s.resolveTop(); s.show('first trigger resolved'); zone(s, 'hand'); s.resolveTop(); s.show('second trigger resolved'); zone(s, 'hand'); s.settle(); s.show('death trigger resolved'); lives(s);
    s.rules = s.rules.filter((r) => r.used || r.always);
    const sacBy = (victim: string, seat: number, label: string) => { s.will(/sacrifice/i, (q) => { offered(s, q); return [victim]; }, 0); target(seat); s.use(seer, idx(s, seer), 0, { pay: [] }); s.show(`${label}: on the stack`); s.settle(); s.show(`${label}: resolved`); lives(s); chars(s, bf(s, 'Sephiroth, Fabled SOLDIER') ?? bf(s, "Sephiroth, One-Winged Angel")); };
    sacBy(a, 2, 'Bear A'); sacBy(b, 3, 'Bear B'); sacBy(seer, 1, 'Viscera Seer itself');
    const vamp = bf(s, 'Vampire', 2); chars(s, vamp);
    s.will(/target/i, [vamp], 0); target(3);
    s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.settle(); s.show('end'); lives(s); zone(s, 'hand');
  },
  'R3-199': () => {
    const s = new Stage('R3-199', [{ battlefield: ['Hearthhull, the Worldseed', 'Lab Dragon', 'Lab Bear', 'Lab Bear', 'Evolving Wilds', 'Forest', 'Forest'], hand: ['Forest', 'Forest', 'Forest'], library: ['Forest', 'Forest', 'Swamp'] }, {}, {}, {}]);
    const h = bf(s, 'Hearthhull, the Worldseed'), ew = bf(s, 'Evolving Wilds'), dr = bf(s, 'Lab Dragon'), [a, b] = perms(s, 'Lab Bear'), [f1, f2] = perms(s, 'Forest'); order(s);
    s.abilities('Hearthhull, the Worldseed');
    const ab = s.behaviourOf(s.t.cards[h].defId).faces[0].abilities;
    const st = ab.findIndex((x) => x.keyword === 'station' || /station/i.test(JSON.stringify(x.costs ?? []))), dra = ab.findIndex((x) => x.kind === 'activated' && x.effects?.some((e) => e.kind === 'draw'));
    s.note(`station is #${st}, draw is #${dra}`);
    s.use(h, dra, 0, { pay: ['Forest'] }); s.show('draw ability at 0'); if (s.snap?.pending) acts(s, { kind: 'cancel', seat: 0 }, 'cancels');
    const station = (x: string, l: string) => { s.will(/station/i, [x], 0); s.use(h, st, 0, { pay: [] }); s.settle(); s.show(l); chars(s, h); };
    station(dr, 'stationed with the Dragon');
    s.will(/search|swamp|basic/i, (q) => { offered(s, q); return q.kind === 'may' ? true : [q.among.find((i) => s.label(i) === 'Swamp')]; }, 0, true);
    s.use(ew, idx(s, ew), 0, { pay: [] }); s.settle(); s.show('Wilds resolved'); lives(s);
    station(a, 'stationed with Bear A'); station(b, 'stationed with Bear B');
    s.will(/sacrifice/i, (q) => { offered(s, q); return q.kind === 'may' ? true : [f2]; }, 0);
    const i1 = s.t.cards[f1].tapped ? 'none' : 'Forest';
    s.use(h, dra, 0, { pay: ['Forest'] }); s.show('draw ability on the stack'); s.resolveTop(); s.show('top resolved'); lives(s); s.settle(); s.show('all resolved'); lives(s); zone(s, 'hand');
    for (let k = 0; k < 3; k++) { s.land('Forest'); s.settle(); s.show(`land attempt ${k + 1}`); lives(s); }
  },
  'R3-200': () => {
    const s = new Stage('R3-200', [{ battlefield: ['Lab Dragon', 'Lab Elf', 'Plains', 'Plains'], hand: ['Invasion of Gobakhan // Lightshield Array'] }, { battlefield: n(8, 'Island'), hand: ['Faerie Mastermind', 'Forest'] }, {}]);
    order(s); deals(s);
    toMyUpkeep(s); s.show('your upkeep'); zone(s, 'hand'); s.to('draw'); s.show('draw step'); zone(s, 'hand'); s.to('main1');
    s.will(/protect/i, (q) => { offered(s, q); return q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /Cara/.test(o))) : ['p2']; }, 0);
    s.will(/which opponent|target/i, (q) => { offered(s, q); return ['p1']; }, 0);
    s.will(/look at/i, (q) => ({ top: [], away: q.cards }), 0);
    s.will(/choose a nonland/i, pick(s, 'Faerie Mastermind'), 0);
    s.will(/exile a nonland/i, true, 0);
    s.put('Invasion of Gobakhan // Lightshield Array', 0, {}, { pay: ['Plains', 'Plains'] }); s.resolveTop(); s.show('Invasion resolved'); s.settle(); s.show('enters trigger resolved'); zone(s, 'exile', 1); zone(s, 'hand', 1);
    give(s, 1);
    const fm = s.t.players[1].zones.exile.find((i) => s.name(i) === 'Faerie Mastermind');
    s.note(`Faerie Mastermind costs Opp ${fm && s.cost(fm, 1)?.lines.join(' ')}`);
    if (fm) { s.put(fm, 1, {}, { pay: n(4, 'Island') }); s.show('Mastermind cast'); s.settle(); s.show('resolved'); }
    acts(s, { kind: 'hold', seat: 1, on: false }, 'lowers the hand');
    const inv = s.t.players[0].zones.battlefield.find((i) => /Gobakhan/.test(s.name(i))); chars(s, inv); s.note(`Invasion: ${JSON.stringify(s.t.cards[inv])}`);
    s.will(/block/i, () => [], undefined, true);
    s.will(/cast|transformed|Lightshield/i, true, 0, true);
    // Opp's hand is up, so the game stops after attackers are declared and the block can be tried.
    hold(s, 1); s.to('beginning_of_combat');
    for (let i = 0; i < 9 && !s.snap?.pending; i++) s.act({ kind: 'pass', seat: s.snap!.stack.priority }, 'pass');
    s.reply(pick(s, 'Lab Dragon', 'Lab Elf'));
    for (let i = 0; i < 4 && s.snap?.pending && /whom/i.test(s.question?.text ?? ''); i++) { const q = s.question; offered(s, q); s.reply(q.options.some((o) => /Split/.test(o)) ? /Split/ : /Invasion/); }
    s.note('CHANGED: Opp is never asked for blocks (the attack goes straight to damage), so no block by Faerie Mastermind was tried');
    s.show('attack and damage'); lives(s); s.settle(); s.show('defeat trigger and Array resolved'); zone(s, 'exile'); lives(s);
    acts(s, { kind: 'hold', seat: 1, on: false }, 'lowers the hand');
    s.rules = s.rules.filter((r) => r.used || r.always);
    if (s.t.step !== 'main2') s.to('main2'); s.show('main 2'); give(s, 1);
    const fm2 = bf(s, 'Faerie Mastermind', 1);
    s.use(fm2, idx(s, fm2), 1, { pay: n(4, 'Island') }); s.show('Mastermind ability on the stack'); s.resolveTop(); s.show('ability resolved'); s.settle(); s.show('triggers resolved'); zone(s, 'hand'); zone(s, 'hand', 1); zone(s, 'hand', 2);
    acts(s, { kind: 'hold', seat: 1, on: false }, 'lowers the hand');
    adv(s, 'end'); s.show('end step'); s.settle(); s.show('end'); chars(s, bf(s, 'Lab Dragon')); chars(s, bf(s, 'Lab Elf')); chars(s, bf(s, 'Faerie Mastermind', 1));
  },
  'R3-201': () => {
    const s = new Stage('R3-201', [{ battlefield: n(9, 'Forest'), hand: ['Solid Ground', 'Earth Rumble'] }, {}, { battlefield: ['Lab Dragon'] }, {}]);
    const [A, B, C, D, E, F, G, H, I] = perms(s, 'Forest'), dr = bf(s, 'Lab Dragon', 2); order(s); deals(s); s.will(/block/i, () => [], undefined, true);
    const tapWith = (ids: string[]) => ids.map((iid) => ({ iid, index: 0 }));
    const cast = (card: string, ids: string[]) => { const iid = s.findAny(card, 0, 'hand'); const ok = s.act({ kind: 'cast', seat: 0, iid, info: {}, pay: { sources: tapWith(ids) } }, `casts ${card} (cost ${s.cost(iid, 0)?.lines.join(' ')}; taps Forests ${ids.map((x) => 'ABCDEFGHI'[[A, B, C, D, E, F, G, H, I].indexOf(x)]).join(',')})`); if (ok) s.replies(); };
    s.note(`A=${A} B=${B}`);
    s.will(/target/i, pick(s, A), 0);
    cast('Solid Ground', [C, D, E, F]); s.resolveTop(); s.show('Solid Ground resolved, trigger'); s.resolveTop(); s.show('its trigger resolved'); chars(s, A);
    s.rules = s.rules.filter((r) => r.used || r.always);
    s.will(/target/i, pick(s, B), 0);
    s.will(/target/i, (q) => { offered(s, q); return want(s, B, dr)(q); }, 0); s.will(/target/i, want(s, dr), 0);
    cast('Earth Rumble', [B, G, H, I]); s.show('Earth Rumble cast'); s.resolveTop(); s.show('Earth Rumble resolved'); chars(s, B); s.resolveTop(); s.show('fight resolved'); s.note(`damage: ${JSON.stringify(s.snap!.overlay.damage)}`); chars(s, B); chars(s, dr); s.settle(); s.show('return trigger resolved'); chars(s, B);
    s.note(`lands: ${perms(s, 'Forest').length}`);
    s.attack([A]); adv(s, 'main2'); s.settle(); s.show('after combat'); lives(s);
  },
  'R3-202': () => {
    const s = new Stage('R3-202', [{ battlefield: ['Venerated Rotpriest', 'Bloated Contaminator', ...n(5, 'Forest')], hand: ["Hunter's Talent", 'Snakeskin Veil'] }, {}, {}, { battlefield: ['Lab Bear'] }]);
    const bc = bf(s, 'Bloated Contaminator'), bear = bf(s, 'Lab Bear', 3); order(s); deals(s); s.will(/block/i, () => [], undefined, true);
    s.will(/target/i, want(s, bc, bear), 0); s.will(/target/i, want(s, bear), 0);
    s.put("Hunter's Talent", 0, {}, { pay: ['Forest', 'Forest'] }); s.resolveTop(); s.show('Talent resolved, trigger'); s.resolveTop(); s.show('enter trigger resolved'); s.settle(); zone(s, 'graveyard', 3); lives(s);
    s.rules = s.rules.filter((r) => r.used || r.always);
    s.abilities("Hunter's Talent");
    const ht = bf(s, "Hunter's Talent");
    s.use(ht, idx(s, ht), 0, { pay: ['Forest', 'Forest'] }); s.settle(); s.show('level 2'); s.note(`Talent: ${JSON.stringify({ c: s.t.cards[ht].counters, level: s.t.cards[ht].level, chosen: s.t.cards[ht].chosen })}`);
    s.will(/target/i, [bc], 0);
    s.attack(['Bloated Contaminator']); s.show('attack, level 2 trigger'); s.resolveTop(); s.show('trigger resolved'); chars(s, bc);
    s.will(/target/i, [bc], 0); s.will(/which opponent/i, (q) => { offered(s, q); return ['p2']; }, 0);
    s.put('Snakeskin Veil', 0, {}, { pay: ['Forest'] }); s.show('Veil cast'); s.resolveTop(); s.show('top resolved'); lives(s); s.resolveTop(); s.show('next resolved'); chars(s, bc);
    s.will(/proliferate/i, (q) => { offered(s, q); return want(s, 'p1', 'p2', bc)(q); }, 0);
    adv(s, 'combat_damage'); s.show('combat damage'); lives(s); s.settle(); s.show('end'); lives(s); chars(s, bc); s.note(`Talent: ${JSON.stringify({ c: s.t.cards[ht].counters, level: s.t.cards[ht].level, chosen: s.t.cards[ht].chosen })}`);
  },
  'R3-203': () => {
    const s = new Stage('R3-203', [{ battlefield: ['Yarus, Roar of the Old Gods', ...n(3, 'Mountain')], hand: ['Ashcloud Phoenix'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }, { battlefield: n(3, 'Forest'), hand: ['Beast Within'] }], { names: ['You', 'Opp', 'Cara'] });
    order(s); deals(s); s.will(/block/i, () => [], undefined, true); s.will(/which creatures/i, pick(s, 'Ashcloud Phoenix'), 0);
    const ph = s.findAny('Ashcloud Phoenix', 0);
    s.put(ph, 0, { faceDown: 'morph' }, { pay: n(3, 'Mountain') }); s.settle(); s.show('face down creature resolved'); chars(s, ph);
    s.attack([ph]); adv(s, 'combat_damage'); s.show('damage'); lives(s); s.settle(); s.show('Yarus draw resolved'); zone(s, 'hand');
    if (s.t.step !== 'main2') adv(s, 'main2'); s.show('main 2');
    hold(s, 2); for (let i = 0; i < 2 && s.snap?.stack.priority !== 2; i++) s.pass(); who(s);
    s.will(/target/i, [ph], 2);
    s.put('Beast Within', 2, {}, { pay: n(3, 'Forest') }); s.show('Beast Within cast'); s.resolveTop(); s.show('Beast Within resolved'); acts(s, { kind: 'hold', seat: 2, on: false }, 'lowers the hand'); s.settle(); s.show('everything resolved'); chars(s, bf(s, 'Ashcloud Phoenix') ?? ph); lives(s); zone(s, 'graveyard');
    give(s, 1);
    s.will(/target/i, pick(s, ph), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.settle(); s.show('end'); chars(s, ph); s.note(`card: ${JSON.stringify(s.t.cards[ph])}`); lives(s); zone(s, 'graveyard');
  },
  'R3-204': () => {
    const s = new Stage('R3-204', [{ battlefield: ['Portal to Phyrexia', 'Lab Dragon', ...n(3, 'Mountain')], library: ['Anger of the Gods', 'Forest'] }, { battlefield: ['Lab Bear'] }, { graveyard: ["Dragonhawk, Fate's Tempest"] }, { battlefield: ['Lab Elf'] }]);
    order(s); deals(s); s.will(/block/i, () => [], undefined, true);
    const hawk = s.findAny("Dragonhawk, Fate's Tempest", 2, 'graveyard');
    s.will(/target/i, (q) => { offered(s, q); return [hawk]; }, 0);
    toMyUpkeep(s); s.show('your upkeep'); s.settle(); s.show('Portal and Dragonhawk triggers resolved'); zone(s, 'exile'); zone(s, 'hand');
    if (s.t.step !== 'main1') s.to('main1'); s.show('after the draw step'); zone(s, 'hand');
    s.put('Anger of the Gods', 0, {}, { from: 'exile', pay: n(3, 'Mountain') }); s.show('Anger cast'); s.settle(); s.show('Anger resolved'); zone(s, 'exile'); zone(s, 'graveyard'); zone(s, 'exile', 1); zone(s, 'exile', 3);
    const h = bf(s, "Dragonhawk, Fate's Tempest", 2);
    s.note('try to attack with Dragonhawk'); if (h) s.attack([h]); else s.note('Dragonhawk is not on the battlefield'); s.show('after the Dragonhawk attack try');
    const off = noAttacks(s); go(s, 'end'); off(); s.show('end step'); s.settle(); s.show('end'); lives(s); zone(s, 'exile');
  },
  'R3-205': () => {
    const s = new Stage('R3-205', [{ battlefield: ['Garna, Bloodfist of Keld', 'Lab Bear', 'Lab Elf', 'Mountain'], hand: ['Lightning Bolt'] }, { battlefield: ['Lab Dragon'] }]);
    const bear = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf'), dr = bf(s, 'Lab Dragon', 1); order(s); deals(s);
    s.will(/block with/i, () => [dr], 1); s.will(/blocks which/i, 0, 1);
    s.attack([bear]); s.show('attack'); if (s.t.step === 'declare_attackers') s.block([['Lab Dragon', 'Lab Bear']]); s.show('blocks / damage'); s.settle(); s.show('Garna trigger resolved'); zone(s, 'hand'); lives(s); zone(s, 'graveyard');
    if (s.t.step !== 'main2') s.to('main2'); s.show('main 2');
    s.will(/target/i, (q) => { offered(s, q); return [elf]; }, 0);
    s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.settle(); s.show('end'); zone(s, 'hand'); lives(s); zone(s, 'graveyard');
  },
  'R3-206': () => {
    const s = new Stage('R3-206', [{ battlefield: ['Peregrin Took', 'Marketback Walker', ...n(7, 'Forest')], hand: ["Lifestream's Blessing"] }, {}, { battlefield: n(3, 'Forest'), hand: ['Beast Within'] }], { names: ['You', 'Opp', 'Cara'] });
    order(s); deals(s);
    const mw = bf(s, 'Marketback Walker'), lb = s.findAny("Lifestream's Blessing", 0);
    s.setup({ type: 'counter', seat: 0, iid: mw, counter: '+1/+1', delta: 4 }); s.show('start'); chars(s, mw);
    s.abilities("Lifestream's Blessing");
    s.use(lb, idx(s, lb, (a) => a.keyword === 'foretell' || a.name === 'foretell'), 0, { zone: 'hand', pay: ['Forest', 'Forest'] }); s.settle(); s.show('foretold');
    s.note('try to cast it the same turn'); s.put(lb, 0, { alt: 'foretell' }, { from: 'exile', pay: n(5, 'Forest') }); s.show('after the same-turn try');
    const off = noAttacks(s); go(s, 'upkeep'); off(); s.show("Opp's upkeep");
    give(s, 0);
    s.put(lb, 0, { alt: 'foretell' }, { from: 'exile', pay: n(5, 'Forest') }); s.show('Blessing cast');
    give(s, 2);
    s.will(/target/i, (q) => { offered(s, q); return [mw]; }, 2);
    s.put('Beast Within', 2, {}, { pay: n(3, 'Forest') }); s.show('Beast Within cast'); acts(s, { kind: 'hold', seat: 2, on: false }, 'Cara lowers the hand'); acts(s, { kind: 'hold', seat: 0, on: false }, 'You lower the hand');
    s.settle(); s.show('stack resolved'); zone(s, 'hand'); zone(s, 'graveyard'); zone(s, 'exile'); lives(s);
  },
  'R3-207': () => {
    const s = new Stage('R3-207', [{ battlefield: ['Ancient Brass Dragon'], graveyard: ['Marketback Walker'] }, { graveyard: ['Llanowar Elves', 'Viscera Seer'] }]);
    order(s); deals(s); s.will(/block/i, () => [], undefined, true);
    const wa = s.findAny('Marketback Walker', 0, 'graveyard'), el = s.findAny('Llanowar Elves', 1, 'graveyard'), se = s.findAny('Viscera Seer', 1, 'graveyard');
    s.will(/d20|roll/i, 1, undefined, true);
    s.will(/target/i, (q) => { offered(s, q); s.note(`question: ${JSON.stringify({ min: q.min, max: q.max })}; trying Llanowar Elves and Viscera Seer`); return [el, se]; }, 0);
    s.attack(['Ancient Brass Dragon']); if (s.t.step === 'declare_attackers') s.block([]); s.show('damage, trigger'); lives(s); s.settle(); s.show('after the first target try');
    if (s.snap?.pending) { s.note('now Llanowar Elves and Marketback Walker'); s.reply([el, wa]); s.show('targets chosen'); s.settle(); }
    else s.note(`no question open after the first try`);
    s.show('end'); zone(s, 'graveyard'); zone(s, 'graveyard', 1); lives(s);
  },
  'R3-208': () => {
    const s = new Stage('R3-208', [{ battlefield: ['Tireless Provisioner', 'Forest'], hand: ['Evolving Wilds'] }, {}]);
    order(s);
    const mode = (re: RegExp) => (q) => { offered(s, q); if (q.kind === 'may') return re.test('Treasure'); const k = q.options.findIndex((o) => re.test(o)); return q.kind === 'choose_modes' ? [String(k)] : k; };
    s.will(/Provisioner/i, mode(/Treasure/), 0); s.land('Evolving Wilds'); s.settle(); s.show('first landfall resolved');
    const ew = bf(s, 'Evolving Wilds');
    s.will(/search/i, want(s, 'Forest'), 0); s.will(/Provisioner/i, mode(/Food/), 0);
    s.use(ew, idx(s, ew), 0, { pay: [] }); s.settle(); s.show('Wilds resolved, second landfall resolved');
    const food = bf(s, 'Food');
    s.use(food, idx(s, food), 0, { pay: ['Forest', 'Treasure'] }); s.show('Food activated'); s.settle(); s.show('end'); lives(s); zone(s, 'graveyard');
  },
  'R3-209': () => {
    const s = new Stage('R3-209', [{ battlefield: ['Forest', 'Island'], hand: ['Coiling Oracle', 'Ephemerate'], library: ['Plains', 'Forest', 'Lightning Bolt'] }, { battlefield: ['Faerie Mastermind'] }]);
    order(s);
    toMyUpkeep(s); s.show('your upkeep'); s.to('draw'); s.show('draw step'); zone(s, 'hand'); s.to('main1');
    s.land('Plains');
    s.put('Coiling Oracle', 0, {}, { pay: ['Forest', 'Island'] }); s.resolveTop(); s.show('Oracle resolved'); s.settle(); s.show('Oracle trigger resolved'); zone(s, 'hand');
    const co = bf(s, 'Coiling Oracle'), newF = perms(s, 'Forest').at(-1);
    s.will(/target/i, (q) => { offered(s, q); return [co]; }, 0);
    s.put('Ephemerate', 0, {}, { pay: ['Plains'] }); s.resolveTop(); s.show('Ephemerate resolved'); s.settle(); s.show('new enters trigger resolved'); zone(s, 'hand'); zone(s, 'exile');
    s.note(`the Forest the Oracle put in: ${newF}, ${s.t.cards[newF]?.tapped ? 'tapped' : 'untapped'}`);
    s.use(newF, 0, 0, { pay: [] }); s.show('after tapping it');
  },
  'R3-210': () => {
    const s = new Stage('R3-210', [{ battlefield: ['Earthbender Ascension', 'Lab Bear'], hand: ['Evolving Wilds'] }, { battlefield: ['Lab Elf'] }]);
    const asc = bf(s, 'Earthbender Ascension'), bear = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf', 1); order(s);
    s.setup({ type: 'counter', seat: 0, iid: asc, counter: 'quest', delta: 2 }); s.show('start'); s.note(`Ascension: ${JSON.stringify(s.t.cards[asc].counters)}`);
    s.land('Evolving Wilds'); s.settle(); s.show('first landfall resolved'); s.note(`Ascension: ${JSON.stringify(s.t.cards[asc].counters)}`);
    const ew = bf(s, 'Evolving Wilds');
    s.will(/search/i, want(s, 'Forest'), 0); s.will(/target/i, (q) => { offered(s, q); return [bear]; }, 0);
    s.use(ew, idx(s, ew), 0, { pay: [] }); s.settle(); s.show('Wilds and landfall resolved'); s.note(`Ascension: ${JSON.stringify(s.t.cards[asc].counters)}`); chars(s, bear);
    s.will(/block with/i, () => [elf], 1); s.will(/blocks which/i, 0, 1);
    s.will(/damage/i, (q) => { s.note(`damage question: ${JSON.stringify(q)}`); if (q.kind === 'divide') return [1, 2]; if (q.kind === 'may') return true; return Math.max(0, q.options.findIndex((o) => /assign|choose|myself|split/i.test(o))); }, 0);
    s.will(/damage|assign/i, (q) => { s.note(`damage question: ${JSON.stringify(q)}`); return q.kind === 'divide' ? [1, 2] : true; }, 0);
    s.attack([bear]); s.show('attack'); if (s.t.step === 'declare_attackers') s.block([['Lab Elf', 'Lab Bear']]); s.show('blocks / damage'); lives(s); zone(s, 'graveyard', 1);
    s.to('next_turn'); s.show('turn ended'); chars(s, bear);
  },
  'R3-211': () => {
    const s = new Stage('R3-211', [{ battlefield: ['Felidar Retreat', 'Earthbender Ascension', 'Inkmoth Nexus', 'Lab Bear', 'Plains'], hand: ['Forest'] }, {}]);
    const asc = bf(s, 'Earthbender Ascension'), nx = bf(s, 'Inkmoth Nexus'), bear = bf(s, 'Lab Bear'); order(s, /Ascension/i, /Retreat/i); deals(s); s.will(/block/i, () => [], undefined, true);
    s.setup({ type: 'counter', seat: 0, iid: asc, counter: 'quest', delta: 3 });
    s.abilities('Inkmoth Nexus');
    s.use(nx, idx(s, nx), 0, { pay: ['Plains'] }); s.settle(); s.show('Nexus animated'); chars(s, nx);
    s.will(/Retreat|mode/i, (q) => { offered(s, q); const k = q.options.findIndex((o) => /counter/i.test(o)); return q.kind === 'choose_modes' ? [String(k)] : k; }, 0);
    s.will(/target/i, (q) => { offered(s, q); return [nx]; }, 0);
    s.land('Forest'); s.show('two triggers'); s.resolveTop(); s.show('Retreat resolved'); s.resolveTop(); s.show('Ascension resolved'); s.settle(); s.show('follow-up resolved'); chars(s, nx); chars(s, bear); s.note(`Ascension: ${JSON.stringify(s.t.cards[asc].counters)}`);
    s.attack([nx, bear]); s.show('attack'); if (s.t.step === 'declare_attackers') s.block([]); unblockedDmg(s); s.settle(); s.show('after damage'); lives(s);
    s.to('next_turn'); s.show("Opp's turn"); chars(s, nx); chars(s, bear);
  },
  'R3-212': () => {
    const s = new Stage('R3-212', [{ battlefield: ['Orthion, Hero of Lavabrink', 'Solemn Simulacrum', 'Mountain', 'Mountain'] }, {}]);
    const or = bf(s, 'Orthion, Hero of Lavabrink'), so = bf(s, 'Solemn Simulacrum'); order(s); deals(s); s.will(/block/i, () => [], undefined, true);
    s.setup({ type: 'counter', seat: 0, iid: so, counter: '+1/+1', delta: 1 }); s.setup({ type: 'tap', seat: 0, iids: [so], tapped: true }); s.show('start'); chars(s, so);
    s.abilities('Orthion, Hero of Lavabrink');
    s.will(/target/i, (q) => { offered(s, q); return [so]; }, 0);
    s.will(/search/i, (q) => { offered(s, q); return q.kind === 'may' ? true : want(s, 'Forest')(q); }, 0);
    s.will(/search/i, want(s, 'Forest'), 0);
    s.use(or, idx(s, or), 0, { pay: ['Mountain', 'Mountain'] }); s.resolveTop(); s.show('Orthion resolved'); s.settle(); s.show('token enters trigger resolved');
    const tok = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken); chars(s, tok);
    s.attack([tok]); s.show('attack'); if (s.t.step === 'declare_attackers') s.block([]); unblockedDmg(s); s.show('after damage'); lives(s);
    s.will(/draw/i, (q) => { offered(s, q); return true; }, 0);
    go(s, 'end'); s.show('end step'); s.resolveTop(); s.show('sacrifice resolved'); zone(s, 'hand'); s.settle(); s.show('end'); zone(s, 'hand');
  },
  'R3-213': () => {
    const s = new Stage('R3-213', [{ battlefield: [...n(4, 'Plains'), ...n(4, 'Island')], hand: ['Dance of the Manse'], graveyard: ['Eidolon of Blossoms', 'Ghostly Prison', 'Sol Ring', 'Darksteel Citadel', 'Stoneskin'] }, { battlefield: ['Lab Bear'] }, { battlefield: n(7, 'Plains'), hand: ['Final Showdown'] }, {}]);
    order(s);
    const ids = ['Eidolon of Blossoms', 'Ghostly Prison', 'Sol Ring', 'Darksteel Citadel'].map((c) => s.findAny(c, 0, 'graveyard'));
    s.will(/target/i, want(s, ...ids), 0);
    s.put('Dance of the Manse', 0, { x: 6 }, { pay: [...n(4, 'Plains'), ...n(4, 'Island')] }); s.show('Dance cast'); s.resolveTop(); s.show('Dance resolved'); s.settle(); s.show('Eidolon triggers resolved'); zone(s, 'hand'); zone(s, 'graveyard');
    for (const i of ids) chars(s, i);
    const sr = ids[2];
    s.note('try to tap Sol Ring for mana'); s.use(sr, 0, 0, { pay: [] }); s.show('after the Sol Ring try');
    give(s, 2);
    s.will(/mode|Showdown/i, (q) => { offered(s, q); return q.kind === 'choose_modes' ? ['0', '2'] : 0; }, 2);
    s.put('Final Showdown', 2, {}, { pay: n(7, 'Plains'), modes: [0, 2] }); s.show('Showdown cast'); s.settle(); s.show('Showdown resolved'); zone(s, 'graveyard'); zone(s, 'graveyard', 1); zone(s, 'graveyard', 2); zone(s, 'hand'); lives(s);
    for (const i of ids) if (s.zoneOf(i) === 'battlefield') chars(s, i);
  },
  'R3-214': () => {
    const s = new Stage('R3-214', [{ battlefield: ['Bane, Lord of Darkness', 'Lab Bear', 'Mountain'], hand: ['Lightning Bolt', 'Wingmantle Chaplain', 'Lab Dragon'] }, {}, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }, {}]);
    const bear = bf(s, 'Lab Bear'); order(s);
    s.setup({ type: 'counter', seat: 0, iid: bear, counter: '+1/+1', delta: 1 }); s.show('start'); chars(s, bear);
    s.will(/target|which opponent/i, (q) => { offered(s, q); return [bear]; }, 0); s.will(/target|which opponent/i, (q) => { offered(s, q); return ['p3']; }, 0);
    s.will(/draw/i, (q) => { offered(s, q); return false; }, 3);
    s.will(/put|onto the battlefield/i, (q) => { offered(s, q); return q.kind === 'may' ? true : want(s, 'Wingmantle Chaplain')(q); }, 0); s.will(/put|onto the battlefield/i, want(s, 'Wingmantle Chaplain'), 0);
    s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.resolveTop(); s.show('Bolt resolved, Bane trigger'); s.resolveTop(); s.show('Bane trigger resolved'); zone(s, 'hand'); s.settle(); s.show('Chaplain trigger resolved');
    const bird = bf(s, 'Bird');
    give(s, 2);
    s.will(/target/i, (q) => { offered(s, q); return [bird]; }, 2);
    s.put('Lightning Bolt', 2, {}, { pay: ['Mountain'] }); s.show('Bolt on the Bird'); s.settle(); s.show('end'); zone(s, 'hand'); zone(s, 'graveyard'); lives(s);
  },
  'R3-215': () => {
    const s = new Stage('R3-215', [{ battlefield: ['Mogis, God of Slaughter', 'Swamp', 'Swamp'] }, { battlefield: ['Lab Bear', 'Forest', 'Forest'] }]);
    const mo = bf(s, 'Mogis, God of Slaughter'), bear = bf(s, 'Lab Bear', 1); order(s); noAttacks(s); chars(s, mo);
    s.will(/sacrifice|Mogis/i, (q) => { offered(s, q); return q.kind === 'may' ? false : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /damage|don|no/i.test(o))) : []; }, 1);
    toTurn(s, 4, 'upkeep'); s.settle(); s.show("Opp's upkeep, turn 4"); lives(s);
    s.will(/sacrifice|Mogis/i, (q) => { offered(s, q); return q.kind === 'may' ? true : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /sacrifice/i.test(o))) : [bear]; }, 1);
    s.will(/sacrifice|Mogis/i, (q) => { offered(s, q); return [bear]; }, 1);
    s.to('main1'); toTurn(s, 5, 'main1'); s.show('your turn 5');
    toTurn(s, 6, 'upkeep'); s.settle(); s.show("Opp's upkeep, turn 6"); lives(s); zone(s, 'graveyard', 1);
  },
  'R3-216': () => {
    const s = new Stage('R3-216', [{ battlefield: ['Generous Plunderer', 'Roaming Throne', ...n(4, 'Mountain')], hand: ['Great Train Heist'] }, {}]);
    const gp = bf(s, 'Generous Plunderer'), rt = bf(s, 'Roaming Throne'); order(s); deals(s); s.will(/block/i, () => [], undefined, true);
    s.setup({ type: 'choose', seat: 0, iid: rt, key: 'creature_type', value: 'Rogue' }); s.note(`Throne chosen: ${JSON.stringify(s.t.cards[rt].chosen)}`); chars(s, rt);
    s.will(/create|Treasure\?/i, (q) => { offered(s, q); return q.kind === 'may' ? true : 0; }, 0, true);
    s.will(/which opponent|target/i, (q) => { offered(s, q); return ['p1']; }, 0, true);
    toMyUpkeep(s); s.show('your upkeep'); s.settle(); s.show('upkeep triggers resolved'); s.to('main1');
    s.attack([gp, rt]); s.show('attack'); s.settle(); s.show('attack triggers resolved'); lives(s);
    if (s.t.step === 'declare_attackers') s.block([]); who(s); s.show('declare blockers');
    s.will(/mode/i, (q) => { offered(s, q); return q.kind === 'choose_modes' ? ['1', '2'] : 0; }, 0);
    s.put('Great Train Heist', 0, {}, { pay: n(4, 'Mountain'), modes: [1, 2] }); s.show('Heist cast'); s.resolveTop(); s.show('Heist resolved'); chars(s, gp); chars(s, rt);
    s.to('combat_damage'); s.show('combat damage'); lives(s); s.settle(); s.show('end'); lives(s);
  },
  'R3-217': () => {
    const s = new Stage('R3-217', [{ battlefield: ['Silverback Elder', 'Forest', 'Swamp'], hand: ['Llanowar Elves', 'Viscera Seer'], library: ['Lightning Bolt', 'Swamp', 'Lab Bear', 'Forest', 'Sol Ring', 'Lab Dragon'] }, {}]);
    order(s);
    const mode = (re: RegExp) => (q) => { offered(s, q); const k = q.options.findIndex((o) => re.test(o)); return q.kind === 'choose_modes' ? [String(k)] : k; };
    s.will(/mode|choose one|Silverback/i, mode(/five|look/i), 0);
    s.will(/look|Silverback|land/i, want(s, 'Swamp'), 0);
    s.put('Llanowar Elves', 0, {}, { pay: ['Forest'] }); s.show('Elves cast, trigger'); s.resolveTop(); s.show('trigger resolved'); s.resolveTop(); s.show('Elves resolved');
    s.will(/mode|choose one|Silverback/i, mode(/life/i), 0);
    s.put('Viscera Seer', 0, {}, { pay: ['Swamp'] }); s.show('Seer cast, trigger'); s.settle(); s.show('end'); lives(s); zone(s, 'hand');
  },
  'R3-218': () => {
    const s = new Stage('R3-218', [{ battlefield: ['Necropotence'], hand: n(6, 'Forest'), library: ['Lightning Bolt', 'Lab Bear', 'Lab Elf', 'Lab Dragon'] }, {}, {}], { names: ['You', 'Opp', 'Cara'] });
    order(s);
    const np = bf(s, 'Necropotence');
    toMyUpkeep(s); const mine = s.t.turn; s.show('your upkeep'); zone(s, 'hand');
    s.to('main1'); s.show('main phase 1'); zone(s, 'hand'); lives(s);
    for (let k = 0; k < 3; k++) { s.use(np, idx(s, np), 0, { pay: [] }); s.settle(); s.show(`activation ${k + 1}`); lives(s); }
    zone(s, 'exile');
    go(s, 'end'); s.show('end step'); s.settle(); s.show('triggers resolved'); zone(s, 'hand');
    s.will(/discard/i, pick(s, 'Lightning Bolt', 'Lab Bear'), 0);
    toTurn(s, mine + 1, 'main1'); s.settle(); s.show("Opp's main phase"); zone(s, 'hand'); zone(s, 'graveyard'); zone(s, 'exile');
    give(s, 0);
    s.use(np, idx(s, np), 0, { pay: [] }); s.settle(); s.show('activation in Opp\'s turn'); lives(s); zone(s, 'hand'); zone(s, 'exile');
    acts(s, { kind: 'hold', seat: 0, on: false }, 'lowers the hand');
    toTurn(s, mine + 2, 'main1'); s.show("Cara's turn 5"); zone(s, 'hand'); zone(s, 'exile');
    toTurn(s, mine + 3, 'main1'); s.show('your turn 6, main'); zone(s, 'hand'); zone(s, 'exile');
    go(s, 'end'); s.show('your turn 6, end step'); s.settle(); s.show('end'); zone(s, 'hand'); zone(s, 'exile'); zone(s, 'graveyard'); lives(s);
  },
  'R3-219': () => {
    const s = new Stage('R3-219', [{ battlefield: ['Wall of Junk', 'Wingmantle Chaplain', ...n(3, 'Plains')], hand: ['Stoneskin'] }, { battlefield: ['Lab Bear'] }, {}], { names: ['You', 'Opp', 'Cara'] });
    const wall = bf(s, 'Wall of Junk'), bear = bf(s, 'Lab Bear', 1); order(s); deals(s);
    s.setup({ type: 'counter', seat: 1, iid: bear, counter: '+1/+1', delta: 6 });
    let off = noAttacks(s); s.to('next_turn'); if (s.t.step !== 'main1') s.to('main1'); off(); who(s); s.show("Opp's main phase"); chars(s, bear); const theirs = s.t.turn;
    s.will(/block with/i, () => { hold(s, 0); return [wall]; }, 0); s.will(/blocks which/i, 0, 0);
    s.attack([[bear, 0]]); s.show('attack'); for (let i = 0; i < 4 && s.t.step === 'declare_attackers'; i++) s.pass(); s.replies(); s.show('blocks'); who(s);
    s.settle(); s.show('block trigger resolved'); chars(s, wall);
    if (s.snap?.stack.priority !== 0) give(s, 0);
    s.will(/target|enchant/i, (q) => { offered(s, q); return [wall]; }, 0);
    s.put('Stoneskin', 0, {}, { pay: n(3, 'Plains') }); s.show('Stoneskin cast'); s.resolveTop(); s.show('Stoneskin resolved'); chars(s, wall);
    acts(s, { kind: 'hold', seat: 0, on: false }, 'lowers the hand');
    s.to('combat_damage'); s.show('combat damage'); s.to('end_of_combat'); s.show('end of combat'); s.settle(); s.show('after end of combat'); lives(s); zone(s, 'hand'); zone(s, 'graveyard');
    off = noAttacks(s); toTurn(s, theirs + 1, 'main1'); s.show("Cara's turn 5"); toTurn(s, theirs + 2, 'main1'); s.show('your turn 6');
    s.put('Wall of Junk', 0, {}, { pay: n(2, 'Plains') }); s.resolveTop(); s.show('Wall resolved'); s.settle(); s.show('end'); zone(s, 'graveyard'); off();
  },
  'R3-220': () => {
    const s = new Stage('R3-220', [{ battlefield: ['Junji, the Midnight Sky', 'Ojer Kaslem, Deepest Growth // Temple of Cultivation', ...n(8, 'Swamp')], hand: ['Bringer of the Last Gift'], graveyard: ['Lab Elf'] }, { battlefield: ['Lab Bear'], graveyard: ['Lab Dragon'] }]);
    order(s, /Ojer/i, /Junji/i);
    const ojer = bf(s, 'Ojer Kaslem, Deepest Growth');
    s.will(/mode|Junji/i, (q) => { offered(s, q); const k = q.options?.findIndex((o) => /return|graveyard|onto the battlefield/i.test(o)); return q.kind === 'choose_modes' ? [String(k)] : q.kind === 'choose_option' ? k : [ojer]; }, 0);
    s.will(/target/i, (q) => { offered(s, q); return [ojer]; }, 0);
    s.put('Bringer of the Last Gift', 0, {}, { pay: n(8, 'Swamp') }); s.resolveTop(); s.show('Bringer resolved'); s.resolveTop(); s.show('enters trigger resolved'); zone(s, 'graveyard'); zone(s, 'graveyard', 1);
    s.resolveTop(); s.show("Junji's trigger resolved"); s.resolveTop(); s.show("Ojer Kaslem's trigger resolved"); s.settle(); s.show('end'); zone(s, 'graveyard'); zone(s, 'graveyard', 1); lives(s);
  },
});
