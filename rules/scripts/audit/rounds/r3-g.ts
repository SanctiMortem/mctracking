// @ts-nocheck
// a transcript script, run with tsx
import { Stage, play } from '../stage';
import { altCosts } from '../../../engine/altCosts';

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

play({
  'R3-166': () => {
    const s = new Stage('R3-166', [{ battlefield: ['Quirion Ranger', 'Wilderness Reclamation', 'Llanowar Elves', ...n(4, 'Forest')], hand: ['Harmonize', 'Elven Ambush'] }, {}]);
    const qr = bf(s, 'Quirion Ranger'), el = bf(s, 'Llanowar Elves');
    deals(s); order(s);
    s.attack(['Llanowar Elves']); adv(s, 'main2'); s.show('main 2');
    s.put('Harmonize', 0, {}, { pay: n(4, 'Forest') }); s.settle(); s.show('Harmonize resolved');
    adv(s, 'end'); s.show('end step, Reclamation trigger'); who(s);
    s.abilities('Quirion Ranger');
    s.will(/return|forest/i, ['Forest'], 0); s.will(/target/i, [el], 0);
    s.use(qr, idx(s, qr), 0, { pay: [] }); s.show('Ranger activated'); zone(s, 'hand');
    s.resolveTop(); s.show('Ranger ability resolved');
    s.will(/return|forest/i, ['Forest'], 0); s.will(/target/i, [el], 0);
    s.use(qr, idx(s, qr), 0, { pay: [] }); s.show('second activation attempt');
    s.rules = s.rules.filter((r) => r.used || r.always);
    s.resolveTop(); s.show('Reclamation resolved');
    s.put('Elven Ambush', 0, {}, { pay: ['Forest', 'Forest', 'Forest', 'Llanowar Elves'] }); s.settle(); s.show('end'); zone(s, 'hand'); s.note(`Elf Warriors: ${perms(s, 'Elf Warrior').length}`);
  },
  'R3-167': () => {
    const s = new Stage('R3-167', [{ battlefield: ['Evolution Sage', ...n(4, 'Forest')], hand: ['Forest', 'Ruinous Intrusion'] }, { battlefield: ['Wilderness Reclamation', 'Quest for Renewal'] }]);
    const sage = bf(s, 'Evolution Sage'), wr = bf(s, 'Wilderness Reclamation', 1), qfr = bf(s, 'Quest for Renewal', 1);
    s.setup({ type: 'counter', seat: 1, iid: qfr, kind: 'quest', delta: 3 });
    s.show('setup');
    s.land('Forest'); s.show('Sage trigger on the stack');
    s.will(/target/i, want(s, wr, sage), 0); s.will(/target/i, want(s, sage), 0);
    s.put('Ruinous Intrusion', 0, {}, { pay: ['Forest', 'Forest', 'Forest', 'Forest'] }); s.show('Intrusion cast');
    s.rules = s.rules.filter((r) => r.used || r.always);
    s.resolveTop(); s.show('Intrusion resolved'); zone(s, 'exile', 1); chars(s, sage);
    s.will(/proliferate|choose/i, pick(s, 'Evolution Sage'), 0);
    s.resolveTop(); s.show('landfall trigger resolved'); chars(s, sage);
  },
  'R3-168': () => {
    const s = new Stage('R3-168', [{ battlefield: ['Lab Dragon', 'Lab Elf', ...n(8, 'Swamp')], hand: ['Blood Curdle', 'Blood Curdle'] }, { battlefield: ['Lab Bear', 'Lab Elf', 'Forest'], hand: ['Snakeskin Veil'] }]);
    const bear = bf(s, 'Lab Bear', 1), oelf = bf(s, 'Lab Elf', 1), dr = bf(s, 'Lab Dragon');
    s.will(/target/i, [bear], 0);
    s.put('Blood Curdle', 0, {}, { pay: n(4, 'Swamp') }); give(s);
    s.will(/target/i, [bear], 1);
    s.put('Snakeskin Veil', 1, {}, { pay: ['Forest'] }); s.show('Veil in response');
    s.resolveTop(); s.show('Veil resolved'); chars(s, bear);
    s.resolveTop(); s.show('first Curdle resolved'); chars(s, bear); chars(s, dr); zone(s, 'graveyard');
    s.will(/target/i, pick(s, 'Lab Bear'), 0);
    s.put('Blood Curdle', 0, {}, { pay: n(4, 'Swamp') }); s.show('second Curdle aimed at the Bear');
    s.rules = s.rules.filter((r) => r.used || r.always);
    if (s.snap?.pending) acts(s, { kind: 'cancel', seat: s.snap.pending.seat }, 'cancels the cast');
    zone(s, 'hand');
    if (s.t.players[0].zones.hand.some((i) => s.name(i) === 'Blood Curdle')) {
      s.will(/target/i, [oelf], 0); s.will(/menace|counter|creature you control/i, pick(s, dr), 0);
      s.put('Blood Curdle', 0, {}, { pay: n(4, 'Swamp') }); s.show('second Curdle cast'); s.settle(); s.show('second Curdle resolved'); chars(s, dr); zone(s, 'graveyard'); zone(s, 'graveyard', 1);
      adv(s, 'next_turn'); s.show('next turn'); chars(s, dr);
    }
  },
  'R3-169': () => {
    const s = new Stage('R3-169', [{ battlefield: ['Elvish Warmaster', ...n(10, 'Forest')], hand: ['Llanowar Visionary'] }, {}]);
    const wm = bf(s, 'Elvish Warmaster');
    order(s, /token|Warmaster \(trigger/i, /draw|Visionary/i);
    s.put('Llanowar Visionary', 0, {}, { pay: n(3, 'Forest') }); s.resolveTop(); s.show('Visionary resolved, triggers');
    s.abilities('Elvish Warmaster');
    s.use(wm, idx(s, wm), 0, { pay: n(7, 'Forest') }); s.show('pump on the stack');
    s.resolveTop(); s.show('pump resolved'); const v = bf(s, 'Llanowar Visionary'); chars(s, wm); chars(s, v);
    s.resolveTop(); s.show('second resolved'); zone(s, 'hand'); s.resolveTop(); s.show('third resolved'); s.settle(); s.show('end');
    const tok = bf(s, 'Elf Warrior'); chars(s, tok); chars(s, v); s.note(`Elf Warriors: ${perms(s, 'Elf Warrior').length}`);
    s.use(v, idx(s, v, (a) => a.isManaAbility), 0, { pay: [], color: 'G' }); s.show('after trying Visionary for mana');
  },
  'R3-170': () => {
    const s = new Stage('R3-170', [{ battlefield: n(6, 'Forest'), hand: ['Harmonize'] }, { battlefield: ['Reidane, God of the Worthy // Valkmira, Protector\'s Shield', ...n(3, 'Plains')], hand: ['Aven Interrupter'] }]);
    const h = s.findAny('Harmonize', 0);
    s.note(`Harmonize costs ${s.cost(h, 0)?.lines.join(' ')}`);
    s.put('Harmonize', 0, {}, { pay: n(6, 'Forest') }); s.show('Harmonize cast'); give(s);
    s.will(/target|exile/i, want(s, 'Harmonize'), 1);
    s.will(/target|exile/i, (q) => { offered(s, q); return q.among ? [q.among.find((i) => s.label(i) === 'Harmonize') ?? q.among[0]] : true; }, 1);
    s.put('Aven Interrupter', 1, {}, { pay: n(3, 'Plains') }); s.show('Interrupter cast');
    s.resolveTop(); s.show('Interrupter resolved'); s.resolveTop(); s.show('its trigger resolved'); zone(s, 'exile'); zone(s, 'hand'); zone(s, 'graveyard');
    s.rules = s.rules.filter((r) => r.used || r.always);
    acts(s, { kind: 'hold', seat: 1, on: false }, 'lowers the hand'); who(s);
    s.put('Harmonize', 0, {}, { from: 'exile', pay: [] }); s.show('same turn attempt from exile');
    if (s.snap?.pending) acts(s, { kind: 'cancel', seat: s.snap.pending.seat }, 'cancels');
    adv(s, 'next_turn'); s.show('Opp turn'); s.settle(); adv(s, 'next_turn'); s.show('your next turn');
    if (s.t.step !== 'main1') adv(s, 'main1');
    zone(s, 'hand'); zone(s, 'exile');
    const h2 = s.findAny('Harmonize', 0);
    s.note(`Harmonize from exile costs ${s.cost(h2, 0)?.lines.join(' ')}`);
    s.put('Harmonize', 0, {}, { from: 'exile', pay: n(4, 'Forest') }); s.settle(); s.show('end'); zone(s, 'hand'); zone(s, 'graveyard'); zone(s, 'exile');
  },
  'R3-171': () => {
    const s = new Stage('R3-171', [{ battlefield: ['Daily Bugle Newspaper', ...n(5, 'Island')], hand: ["You Find the Villains' Lair", 'Lab Elf', 'Lab Bear'] }, { battlefield: n(3, 'Island'), hand: ["You Find the Villains' Lair"] }, { battlefield: n(3, 'Island'), hand: ["You Find the Villains' Lair"] }]);
    const np = bf(s, 'Daily Bugle Newspaper');
    s.abilities('Daily Bugle Newspaper');
    s.use(np, idx(s, np), 0, { pay: ['Island', 'Island'] }); s.show('Newspaper activated');
    s.will(/choose 1|mode/i, /draw/i, 0);
    s.put("You Find the Villains' Lair", 0, {}, { pay: n(3, 'Island') }); s.show('your Lair cast'); give(s, 1);
    s.will(/choose 1|mode/i, /counter/i, 1); s.will(/target/i, want(s, "You Find the Villains' Lair"), 1);
    s.put("You Find the Villains' Lair", 1, {}, { pay: n(3, 'Island') }); s.show('Opp Lair cast'); give(s, 2);
    const oppLair = () => s.snap!.stack.items.filter((i) => i.controller === 1).at(-1)?.id;
    s.note(`Opp Lair on the stack: ${oppLair()}`);
    s.will(/choose 1|mode/i, /counter/i, 2); s.will(/target/i, (q) => { offered(s, q); const all = q.among; const mine = s.snap!.stack.items.filter((i) => i.controller === 1); const g = all.find((x) => mine.some((m) => m.id === x || m.iid === x || m.source?.iid === x)) ?? all.find((x) => s.t.cards[x]?.owner === 1); return [g ?? all[0]]; }, 2);
    s.put("You Find the Villains' Lair", 2, {}, { pay: n(3, 'Island') }); s.show('Cara Lair cast');
    s.resolveTop(); s.show('Cara Lair resolved'); zone(s, 'graveyard', 1);
    s.will(/discard/i, ['Lab Elf', 'Lab Bear'], 0);
    s.resolveTop(); s.show('your Lair resolved'); zone(s, 'hand'); zone(s, 'graveyard');
    s.will(/discard/i, ['Forest'], 0);
    s.settle(); s.show('end'); zone(s, 'hand'); zone(s, 'graveyard'); chars(s, bf(s, 'Treasure'));
  },
  'R3-172': () => {
    const s = new Stage('R3-172', [{ battlefield: ['Lab Dragon', "Avacyn's Pilgrim", ...n(9, 'Forest'), ...n(2, 'Mountain')], hand: ['Pyrewood Gearhulk', 'Return of the Wildspeaker'] }, { battlefield: ['Lab Dragon', 'Plains', 'Mountain'], hand: ['Deflecting Palm'] }, { battlefield: ['Lab Bear'] }]);
    const dr = bf(s, 'Lab Dragon'), pil = bf(s, "Avacyn's Pilgrim"), odr = bf(s, 'Lab Dragon', 1), bear = bf(s, 'Lab Bear', 2);
    deals(s); order(s);
    s.put('Pyrewood Gearhulk', 0, {}, { pay: ['Mountain', 'Mountain', ...n(4, 'Forest')] }); s.resolveTop(); s.show('Gearhulk resolved, trigger');
    s.will(/choose 1|mode/i, /\+3/i, 0);
    s.put('Return of the Wildspeaker', 0, {}, { pay: n(5, 'Forest') }); s.show('Return cast');
    s.resolveTop(); const gh = bf(s, 'Pyrewood Gearhulk'); s.show('Return resolved'); chars(s, gh); chars(s, dr); chars(s, pil);
    s.resolveTop(); s.show('Gearhulk trigger resolved'); chars(s, gh); chars(s, dr); chars(s, pil);
    s.will(/block/i, pick(s, odr), 1); s.will(/block/i, () => [], 1);
    s.will(/block/i, pick(s, bear), 2); s.will(/block/i, (q) => { offered(s, q); hold(s, 1); return []; }, 2);
    s.attack([['Lab Dragon', 1], ["Avacyn's Pilgrim", 2]]); s.show('attackers declared'); s.pass(); s.replies(); s.show('after block attempts'); who(s); chars(s, dr); chars(s, pil);
    s.will(/source/i, pick(s, dr), 1);
    give(s, 1);
    s.put('Deflecting Palm', 1, {}, { pay: ['Plains', 'Mountain'] }); s.show('Palm cast'); s.resolveTop(); s.show('Palm resolved');
    adv(s, 'main2'); s.settle(); s.show('after combat');
  },
  'R3-173': () => {
    const s = new Stage('R3-173', [{ command: ['Averna, the Chaos Bloom'], battlefield: ['Rashmi, Eternities Crafter', ...n(5, 'Forest'), ...n(3, 'Island'), ...n(2, 'Mountain')], hand: ['Growth Spiral'], library: ['Cultivate', 'Llanowar Elves'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }, {}, {}]);
    order(s);
    s.will(/cast/i, pick(s, 'Cultivate'), 0);
    s.put('Averna, the Chaos Bloom', 0, {}, { from: 'command', pay: ['Forest', 'Island', 'Mountain'] }); s.show('Averna cast');
    s.resolveTop(); s.show('Rashmi trigger resolved'); zone(s, 'hand'); s.resolveTop(); s.show('Averna resolved');
    s.rules = s.rules.filter((r) => r.used || r.always);
    const av = bf(s, 'Averna, the Chaos Bloom'); give(s, 1);
    s.will(/target/i, [av], 1); s.will(/command zone/i, true, 0);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.settle(); s.show('Swords resolved'); zone(s, 'command'); zone(s, 'exile');
    acts(s, { kind: 'hold', seat: 1, on: false }, 'lowers the hand');
    s.note(`Averna costs ${s.cost(s.findAny('Averna, the Chaos Bloom', 0), 0)?.lines.join(' ')}`);
    s.put('Averna, the Chaos Bloom', 0, {}, { from: 'command', pay: ['Forest', 'Island', 'Mountain', 'Forest', 'Forest'] }); s.show('Averna cast again'); s.settle(); s.show('resolved');
    adv(s, 'next_turn'); s.show('Opp turn'); if (s.t.step !== 'main1') adv(s, 'main1'); who(s);
    give(s, 0);
    s.will(/cast/i, pick(s, 'Llanowar Elves'), 0);
    s.will(/land/i, ['Forest'], 0, true);
    s.put('Growth Spiral', 0, {}, { pay: ['Forest', 'Island'] }); s.show('Spiral cast');
    s.resolveTop(); s.show('Rashmi trigger resolved'); s.resolveTop(); s.show('top resolved'); s.settle(); s.show('end'); zone(s, 'hand'); chars(s, bf(s, 'Llanowar Elves'));
  },
  'R3-174': () => {
    const s = new Stage('R3-174', [{ command: ['Kambal, Profiteering Mayor'], battlefield: [...n(5, 'Plains'), ...n(5, 'Swamp')], hand: ['Angelic Ascension'] }, { battlefield: ['Lab Dragon', 'Plains', 'Plains'], hand: ['Angelic Ascension'] }]);
    order(s); s.will(/command zone/i, true, 0);
    s.put('Kambal, Profiteering Mayor', 0, {}, { from: 'command', pay: ['Plains', 'Swamp', 'Swamp'] }); s.settle(); s.show('Kambal resolved');
    const k = bf(s, 'Kambal, Profiteering Mayor'); give(s, 1);
    s.will(/target/i, [k], 1);
    s.put('Angelic Ascension', 1, {}, { pay: ['Plains', 'Plains'] }) ; s.settle(); s.show('first Ascension resolved'); zone(s, 'command'); zone(s, 'exile');
    acts(s, { kind: 'hold', seat: 1, on: false }, 'lowers the hand');
    s.note(`Kambal costs ${s.cost(s.findAny('Kambal, Profiteering Mayor', 0), 0)?.lines.join(' ')}`);
    s.put('Kambal, Profiteering Mayor', 0, {}, { from: 'command', pay: ['Plains', 'Plains', 'Swamp', 'Swamp', 'Swamp'] }); s.settle(); s.show('Kambal resolved again');
    const dr = bf(s, 'Lab Dragon', 1);
    s.will(/target/i, [dr], 0);
    s.put('Angelic Ascension', 0, {}, { pay: ['Plains', 'Plains'] }); s.show('your Ascension cast');
    s.resolveTop(); s.show('Ascension resolved'); s.resolveTop(); s.show('next trigger resolved'); s.resolveTop(); s.show('next'); s.settle(); s.show('end');
    for (const seat of [0, 1]) for (const i of perms(s, 'Angel', seat)) chars(s, i);
  },
  'R3-175': () => {
    const s = new Stage('R3-175', [{ battlefield: ['Daring Piracy', ...n(3, 'Mountain')], hand: ['Ragavan, Nimble Pilferer', 'Lab Elf'] }, { battlefield: ['Lab Bear'], library: ['Volcanic Spite'] }]);
    const bear = bf(s, 'Lab Bear', 1);
    order(s); deals(s); s.will(/block/i, () => [], 1, true); s.will(/which creatures/i, pick(s, 'Ragavan, Nimble Pilferer', 'Pirate'), 0, true);
    s.put('Ragavan, Nimble Pilferer', 0, { alt: 'dash' }, { pay: ['Mountain', 'Mountain'] }); s.settle(); s.show('Ragavan resolved'); chars(s, bf(s, 'Ragavan, Nimble Pilferer'));
    adv(s, 'beginning_of_combat'); s.show('beginning of combat'); s.resolveTop(); s.show('Piracy resolved'); const pi = s.t.players[0].zones.battlefield.find((i) => /Pirate/.test(s.name(i)) && s.name(i) !== 'Daring Piracy'); chars(s, pi);
    if (s.t.step === 'beginning_of_combat') s.attack(['Ragavan, Nimble Pilferer', pi]);
    s.show('after attack');
    s.settle(); if (s.t.step !== 'main2') adv(s, 'main2'); s.show('main 2'); zone(s, 'exile', 1);
    const vs = s.t.players[1].zones.exile.find((i) => s.name(i) === 'Volcanic Spite');
    if (vs) {
      s.note(`Volcanic Spite costs You ${s.cost(vs, 0)?.lines.join(' ')}`);
      s.will(/target/i, [bear], 0); s.will(/bottom/i, pick(s, 'Lab Elf'), 0, true);
      s.put(vs, 0, {}, { pay: ['Mountain', 'Treasure:R'] }); s.show('Spite cast'); s.settle(); s.show('Spite resolved'); zone(s, 'hand'); zone(s, 'graveyard', 1); zone(s, 'graveyard'); s.note(`your library bottom: ${s.name(s.t.players[0].zones.library.at(-1))}`);
    }
    adv(s, 'end'); s.show('end step'); s.settle(); s.show('end'); zone(s, 'hand'); zone(s, 'exile');
  },
  'R3-176': () => {
    const s = new Stage('R3-176', [{ battlefield: ['Plains', 'Plains'], hand: ['Fury', 'Lightning Bolt', 'Momentary Blink'] }, { battlefield: ['Lab Dragon', 'Lab Bear', 'Lab Elf'] }]);
    const dr = bf(s, 'Lab Dragon', 1), bear = bf(s, 'Lab Bear', 1), elf = bf(s, 'Lab Elf', 1);
    order(s, /sacrifice/i, /damage/i);
    s.will(/exile/i, pick(s, 'Lightning Bolt'), 0);
    s.will(/target/i, pick(s, bear, elf, dr), 0);
    s.will(/divide|damage/i, (q) => { s.note(`parts: ${q.parts.map((p) => p.label).join(' | ')}; preset ${q.preset.join('/')}`); return q.parts.map((p) => (/Bear/.test(p.label) ? 2 : 1)); }, 0);
    s.put('Fury', 0, { alt: 'evoke' }, { pay: [] }); s.show('Fury cast'); s.resolveTop(); s.show('Fury resolved, triggers'); zone(s, 'exile');
    s.rules = s.rules.filter((r) => r.used || r.always);
    const fu = bf(s, 'Fury');
    s.will(/target/i, [fu], 0); s.will(/target/i, pick(s, dr), 0);
    s.will(/divide|damage/i, (q) => { s.note(`parts: ${q.parts.map((p) => p.label).join(' | ')}; preset ${q.preset.join('/')}`); return q.parts.map(() => q.total); }, 0);
    s.put('Momentary Blink', 0, {}, { pay: ['Plains', 'Plains'] }); s.show('Blink cast'); s.resolveTop(); s.show('Blink resolved');
    s.resolveTop(); s.show('new trigger resolved'); chars(s, dr);
    s.resolveTop(); s.show('next item resolved'); zone(s, 'graveyard', 1);
    s.resolveTop(); s.show('next item resolved'); s.settle(); s.show('end'); zone(s, 'graveyard'); zone(s, 'exile');
  },
  'R3-177': () => {
    const s = new Stage('R3-177', [{ battlefield: ['Oviya, Automech Artisan', ...n(4, 'Forest'), 'Swamp'], hand: ['Takenuma, Abandoned Mire'], library: ['Honest Rutstein', 'Wall of Blossoms', 'Forest'] }, {}]);
    const ov = bf(s, 'Oviya, Automech Artisan');
    s.abilities('Takenuma, Abandoned Mire'); s.abilities('Oviya, Automech Artisan');
    const tk = s.findAny('Takenuma, Abandoned Mire', 0, 'hand');
    s.will(/return|choose|creature/i, pick(s, 'Honest Rutstein'), 0);
    s.use(tk, idx(s, tk), 0, { zone: 'hand', pay: ['Swamp', 'Forest', 'Forest'] }); s.show('channel on the stack'); zone(s, 'graveyard'); s.settle(); s.show('channel resolved'); zone(s, 'graveyard'); zone(s, 'hand');
    s.rules = s.rules.filter((r) => r.used || r.always);
    s.will(/target/i, pick(s, 'Wall of Blossoms'), 0);
    s.will(/put|creature|vehicle/i, pick(s, 'Honest Rutstein'), 0, true);
    s.use(ov, idx(s, ov), 0, { pay: ['Forest'] }); s.resolveTop(); s.show('Oviya ability resolved'); const ru = bf(s, 'Honest Rutstein'); chars(s, ru); s.resolveTop(); s.show('Rutstein trigger resolved'); zone(s, 'hand');
    s.note(`Wall of Blossoms costs ${s.cost(s.findAny('Wall of Blossoms', 0), 0)?.lines.join(' ')}`);
    s.put('Wall of Blossoms', 0, {}, { pay: ['Forest'] }); s.settle(); s.show('end'); zone(s, 'hand'); zone(s, 'graveyard');
  },
  'R3-178': () => {
    const s = new Stage('R3-178', [{ battlefield: ['Daring Piracy', 'Chandra, Acolyte of Flame', 'Hawkeye, Young Avenger', 'Mountain'], graveyard: ['Lightning Bolt'] }, {}]);
    const ch = bf(s, 'Chandra, Acolyte of Flame');
    s.setup({ type: 'counter', seat: 0, iid: ch, kind: 'loyalty', delta: 4 });
    s.abilities('Chandra, Acolyte of Flame'); order(s); deals(s);
    const bolt = s.findAny('Lightning Bolt', 0, 'graveyard');
    s.will(/target .*Chandra|for Chandra|Chandra.*target/i, [bolt], 0);
    s.will(/cast/i, true, 0); s.will(/target/i, ['p1'], 0);
    s.will(/pay/i, true, 0);
    s.use(ch, idx(s, ch, (a) => JSON.stringify(a.costs).includes('2') ), 0, { pay: [] }); s.show('-2 on the stack'); s.resolveTop(); s.show('-2 resolved'); s.settle(); s.show('Bolt resolved'); zone(s, 'exile'); zone(s, 'graveyard');
    s.rules = s.rules.filter((r) => r.used || r.always);
    const z = s.behaviourOf(s.t.cards[ch].defId).faces[0].abilities.findIndex((a) => a.kind === 'activated' && !JSON.stringify(a.costs).includes('2'));
    s.use(ch, z, 0, { pay: [] }); s.show('second loyalty ability attempt');
    s.will(/which creatures/i, pick(s, 'Hawkeye, Young Avenger', 'Pirate'), 0, true); adv(s, 'beginning_of_combat'); s.resolveTop(); s.show('Piracy resolved'); const pi = s.t.players[0].zones.battlefield.find((i) => /Pirate/.test(s.name(i)) && s.name(i) !== 'Daring Piracy');
    if (s.t.step === 'beginning_of_combat') s.attack(['Hawkeye, Young Avenger', pi]); if (s.t.step !== 'main2') adv(s, 'main2'); s.show('after combat');
    adv(s, 'end'); s.show('end step'); s.settle(); s.show('end'); zone(s, 'exile');
  },
  'R3-179': () => {
    const s = new Stage('R3-179', [{ battlefield: ['Six', 'Shigeki, Jukai Visionary', ...n(8, 'Forest')], hand: ['Forest'], library: ['Forest', 'Harmonize', 'Llanowar Visionary', 'Forest'] }, {}, {}]);
    const sh = bf(s, 'Shigeki, Jukai Visionary');
    s.abilities('Shigeki, Jukai Visionary');
    s.will(/land|battlefield/i, ['Forest'], 0);
    s.use(sh, 0, 0, { pay: ['Forest', 'Forest'] }); s.show('first ability on the stack'); zone(s, 'hand'); s.settle(); s.show('resolved'); zone(s, 'graveyard'); zone(s, 'hand');
    const yard = () => { for (const i of s.t.players[0].zones.graveyard) s.note(`graveyard ${s.name(i)}: ways to cast ${JSON.stringify(altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 0, i).map((a) => `${a.label} ${a.mana}`))}`); };
    yard();
    s.rules = s.rules.filter((r) => r.used || r.always);
    const sh2 = s.findAny('Shigeki, Jukai Visionary', 0, 'hand');
    s.will(/target|return/i, pick(s, 'Harmonize'), 0);
    s.use(sh2, idx(s, sh2, (a) => JSON.stringify(a.costs).includes('{X}')), 0, { zone: 'hand', x: 1, pay: n(4, 'Forest') }); s.show('channel on the stack'); zone(s, 'graveyard'); s.settle(); s.show('channel resolved'); zone(s, 'hand'); zone(s, 'graveyard');
    yard();
    s.will(/discard/i, ['Forest'], 0);
    s.put('Shigeki, Jukai Visionary', 0, { alt: 'retrace' }, { from: 'graveyard', pay: ['Forest', 'Forest'] }); s.show('retrace cast'); s.settle(); s.show('end'); zone(s, 'hand'); zone(s, 'graveyard');
    const sh3 = bf(s, 'Shigeki, Jukai Visionary'); chars(s, sh3);
    if (sh3) { s.use(sh3, 0, 0, { pay: [] }); s.show('tap ability attempt'); }
  },
  'R3-180': () => {
    const s = new Stage('R3-180', [{ battlefield: ['Rivaz of the Claw', ...n(4, 'Mountain'), ...n(5, 'Swamp')], hand: ['Living Death'], graveyard: ['Savage Ventmaw', 'Twinflame Tyrant'] }, { battlefield: ['Lab Bear'], graveyard: ['Lab Elf'] }]);
    const rv = bf(s, 'Rivaz of the Claw');
    s.abilities('Rivaz of the Claw'); order(s);
    s.put('Savage Ventmaw', 0, {}, { from: 'graveyard', pay: ['Rivaz of the Claw:G', ...n(4, 'Mountain')] }); s.show('Ventmaw cast');
    s.resolveTop(); s.show('Rivaz trigger resolved'); s.resolveTop(); s.show('Ventmaw resolved');
    s.put('Twinflame Tyrant', 0, {}, { from: 'graveyard', pay: n(5, 'Swamp') }); s.show('second Dragon from the graveyard attempt');
    if (s.snap?.pending) acts(s, { kind: 'cancel', seat: s.snap.pending.seat }, 'cancels');
    s.put('Living Death', 0, {}, { pay: n(5, 'Swamp') }); s.resolveTop(); s.show('Living Death resolved'); zone(s, 'graveyard'); zone(s, 'exile'); zone(s, 'graveyard', 1); zone(s, 'exile', 1);
    s.settle(); s.show('triggers resolved'); zone(s, 'graveyard'); zone(s, 'exile');
  },
  'R3-181': () => {
    const s = new Stage('R3-181', [{ command: ['Atla Palani, Nest Tender'], battlefield: [...n(3, 'Plains'), 'Mountain', ...n(3, 'Forest')], hand: ["Teferi's Protection"] }, { battlefield: ['Lab Dragon', 'Plains'], hand: ['Swords to Plowshares'] }, {}, {}]);
    order(s); deals(s); s.will(/block/i, () => [], 0, true); s.will(/command zone/i, true, 0);
    s.put('Atla Palani, Nest Tender', 0, {}, { from: 'command', pay: ['Mountain', 'Plains', 'Forest', 'Forest'] }); s.settle(); s.show('Atla resolved');
    const at = bf(s, 'Atla Palani, Nest Tender'); give(s, 1);
    s.will(/target/i, [at], 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); for (let i = 0; i < 4 && s.snap?.stack.priority !== 0; i++) s.pass(); who(s);
    s.put("Teferi's Protection", 0, {}, { pay: ['Plains', 'Plains', 'Forest'] }); s.show('Protection cast');
    s.resolveTop(); s.show('Protection resolved'); zone(s, 'exile'); zone(s, 'graveyard'); zone(s, 'phased'); s.resolveTop(); s.show('Swords resolved'); zone(s, 'exile'); zone(s, 'command'); zone(s, 'phased');
    adv(s, 'next_turn'); s.show('Opp turn'); if (s.t.step !== 'main1') adv(s, 'main1'); s.attack(['Lab Dragon'], 0); s.show('Opp attacks'); s.settle(); if (s.t.step !== 'main2') adv(s, 'main2'); s.show('Opp main 2'); zone(s, 'phased');
    adv(s, 'next_turn'); s.show('Cara turn'); zone(s, 'phased'); adv(s, 'next_turn'); s.show('Dani turn'); zone(s, 'phased'); adv(s, 'next_turn'); s.show('your turn'); zone(s, 'phased');
    if (s.t.step !== 'main1') adv(s, 'main1');
    const at2 = bf(s, 'Atla Palani, Nest Tender'); chars(s, at2);
    if (at2) { s.abilities('Atla Palani, Nest Tender'); s.use(at2, idx(s, at2), 0, { pay: ['Forest', 'Mountain'] }); s.settle(); s.show('Egg ability resolved'); chars(s, bf(s, 'Egg')); s.note(`Eggs: ${perms(s, 'Egg').length}`); }
  },
  'R3-182': () => {
    const s = new Stage('R3-182', [{ command: ['Marisi, Breaker of the Coil'], battlefield: [...n(3, 'Mountain'), ...n(3, 'Plains'), ...n(5, 'Forest')], hand: ['Naya Charm'] }, { battlefield: ['Swamp', 'Swamp'], hand: ['Infernal Grasp'] }]);
    order(s);
    s.put('Marisi, Breaker of the Coil', 0, {}, { from: 'command', pay: ['Mountain', 'Plains', 'Forest', 'Forest'] }); s.settle(); s.show('Marisi resolved');
    const m = bf(s, 'Marisi, Breaker of the Coil'); give(s, 1);
    s.will(/target/i, [m], 1); s.will(/command zone/i, (q) => { offered(s, q); return false; }, 0);
    s.put('Infernal Grasp', 1, {}, { pay: ['Swamp', 'Swamp'] }); s.settle(); s.show('Grasp resolved'); zone(s, 'graveyard'); zone(s, 'command');
    acts(s, { kind: 'hold', seat: 1, on: false }, 'lowers the hand');
    s.will(/mode|choose 1/i, /return|graveyard/i, 0); s.will(/target/i, pick(s, 'Marisi, Breaker of the Coil'), 0);
    s.put('Naya Charm', 0, {}, { pay: ['Mountain', 'Plains', 'Forest'] }); s.show('Charm cast');
    s.will(/command zone/i, (q) => { offered(s, q); return false; }, 0);
    s.settle(); s.show('Charm resolved'); zone(s, 'hand'); zone(s, 'command'); zone(s, 'graveyard');
    s.note(`Marisi costs ${s.cost(s.findAny('Marisi, Breaker of the Coil', 0), 0)?.lines.join(' ')}`);
    s.put('Marisi, Breaker of the Coil', 0, {}, { pay: ['Mountain', 'Plains', 'Forest', 'Forest'] }); s.settle(); s.show('Marisi cast from hand'); const m2 = bf(s, 'Marisi, Breaker of the Coil'); chars(s, m2);
    s.attack([m2]); s.show('tries to attack with Marisi');
  },
  'R3-183': () => {
    const s = new Stage('R3-183', [{ command: ['Skullbriar, the Walking Grave'], battlefield: [...n(4, 'Swamp'), ...n(5, 'Forest')], hand: ['Call of the Death-Dweller'], graveyard: ['Llanowar Elves'] }, { battlefield: ['Swamp', 'Swamp', 'Plains'], hand: ['Infernal Grasp', 'Swords to Plowshares'] }]);
    order(s); deals(s); s.will(/block/i, () => [], 1, true);
    s.put('Skullbriar, the Walking Grave', 0, {}, { from: 'command', pay: ['Swamp', 'Forest'] }); s.settle(); s.show('Skullbriar resolved');
    const sk = bf(s, 'Skullbriar, the Walking Grave'); chars(s, sk);
    s.attack(['Skullbriar, the Walking Grave']); if (s.t.step === 'declare_attackers') adv(s, 'combat_damage'); s.show('combat'); s.settle(); s.show('counter trigger resolved'); chars(s, sk);
    give(s, 1);
    s.will(/target/i, [sk], 1); s.will(/command zone/i, false, 0);
    s.put('Infernal Grasp', 1, {}, { pay: ['Swamp', 'Swamp'] }); s.settle(); s.show('Grasp resolved'); zone(s, 'graveyard'); for (const i of s.t.players[0].zones.graveyard) s.note(`${s.name(i)} counters ${JSON.stringify(s.t.cards[i].counters)}`);
    acts(s, { kind: 'hold', seat: 1, on: false }, 'lowers the hand'); if (s.t.step !== 'main2') adv(s, 'main2');
    s.will(/target/i, want(s, 'Skullbriar, the Walking Grave', 'Llanowar Elves'), 0); s.will(/target/i, want(s, 'Llanowar Elves'), 0);
    s.will(/deathtouch/i, pick(s, 'Skullbriar, the Walking Grave'), 0); s.will(/menace/i, pick(s, 'Skullbriar, the Walking Grave'), 0);
    s.put('Call of the Death-Dweller', 0, {}, { pay: ['Swamp', 'Forest', 'Forest'] }); s.show('Call cast'); s.settle(); s.show('Call resolved'); const sk2 = bf(s, 'Skullbriar, the Walking Grave'); chars(s, sk2); chars(s, bf(s, 'Llanowar Elves'));
    s.rules = s.rules.filter((r) => r.used || r.always);
    give(s, 1);
    s.will(/target/i, [sk2], 1); s.will(/command zone/i, true, 0);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.settle(); s.show('Swords resolved'); zone(s, 'command'); zone(s, 'exile'); for (const i of s.t.players[0].zones.command) s.note(`${s.name(i)} counters ${JSON.stringify(s.t.cards[i].counters)}`);
    acts(s, { kind: 'hold', seat: 1, on: false }, 'lowers the hand');
    s.note(`Skullbriar costs ${s.cost(s.findAny('Skullbriar, the Walking Grave', 0), 0)?.lines.join(' ')}`);
    s.put('Skullbriar, the Walking Grave', 0, {}, { from: 'command', pay: ['Swamp', 'Swamp', 'Forest', 'Forest'] }); s.settle(); s.show('end'); chars(s, bf(s, 'Skullbriar, the Walking Grave'));
  },
  'R3-184': () => {
    const s = new Stage('R3-184', [{ command: ['Henzie "Toolbox" Torre'], battlefield: [...n(10, 'Forest'), 'Swamp', 'Mountain'], hand: ['Kogla, the Titan Ape', 'Hivespine Wolverine'] }, { battlefield: ['Lab Relic'] }, { battlefield: ['Lab Dragon', 'Lab Relic'] }]);
    const rel1 = bf(s, 'Lab Relic', 1), rel2 = bf(s, 'Lab Relic', 2), dr = bf(s, 'Lab Dragon', 2);
    order(s); deals(s); s.will(/block/i, () => [], 1, true);
    s.put('Henzie "Toolbox" Torre', 0, {}, { from: 'command', pay: ['Swamp', 'Mountain', 'Forest'] }); s.settle(); s.show('Henzie resolved');
    const kg = s.findAny('Kogla, the Titan Ape', 0, 'hand'), hw = s.findAny('Hivespine Wolverine', 0, 'hand');
    s.note(`Kogla blitz costs ${s.cost(kg, 0, { alt: 'blitz' })?.lines.join(' ')}; Wolverine blitz costs ${s.cost(hw, 0, { alt: 'blitz' })?.lines.join(' ')}`);
    s.will(/target|fight/i, [dr], 0);
    s.put('Kogla, the Titan Ape', 0, { alt: 'blitz' }, { pay: n(5, 'Forest') }); s.settle(); s.show('Kogla and its trigger resolved'); const ko = bf(s, 'Kogla, the Titan Ape'); chars(s, ko);
    s.rules = s.rules.filter((r) => r.used || r.always);
    s.will(/mode|choose 1/i, /counter/i, 0); s.will(/target/i, pick(s, 'Kogla, the Titan Ape'), 0);
    s.put('Hivespine Wolverine', 0, { alt: 'blitz' }, { pay: n(4, 'Forest') }); s.settle(); s.show('Wolverine and its trigger resolved'); chars(s, ko); chars(s, bf(s, 'Hivespine Wolverine'));
    s.will(/target/i, pick(s, rel1), 0); s.will(/attack whom|whom|which player|defend/i, (q) => { offered(s, q); return q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /Opp/.test(o))) : ['p1']; }, 0, true);
    s.attack(['Kogla, the Titan Ape', 'Hivespine Wolverine']); s.show('attack declared'); adv(s, 'main2'); s.settle(); s.show('after combat');
    adv(s, 'end'); s.show('end step'); s.settle(); s.show('end'); zone(s, 'hand'); zone(s, 'graveyard');
  },
  'R3-185': () => {
    const s = new Stage('R3-185', [{ battlefield: n(8, 'Island'), hand: ['Seasoned Cryomancer', 'Seasoned Cryomancer'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }]);
    const dr = bf(s, 'Lab Dragon', 1); order(s); s.abilities('Seasoned Cryomancer');
    s.will(/discard/i, pick(s, 'Seasoned Cryomancer', 'Forest'), 0);
    s.will(/target|tap/i, pick(s, dr), 0);
    const c1 = s.t.players[0].zones.hand.find((i) => s.name(i) === 'Seasoned Cryomancer');
    s.put(c1, 0, {}, { pay: n(3, 'Island') }); s.resolveTop(); s.show('Cryomancer resolved'); s.resolveTop(); s.show('enters trigger resolved'); zone(s, 'hand'); zone(s, 'graveyard'); s.resolveTop(); s.show('follow-up resolved'); chars(s, dr); chars(s, bf(s, 'Lab Bear', 1));
    const gy = s.t.players[0].zones.graveyard.find((i) => s.name(i) === 'Seasoned Cryomancer');
    s.use(gy, idx(s, gy), 0, { zone: 'graveyard', pay: n(5, 'Island') }); s.show('graveyard ability on the stack'); zone(s, 'exile'); s.settle(); s.show('resolved'); zone(s, 'hand');
    adv(s, 'next_turn'); s.show('Opp turn'); chars(s, dr); if (s.t.step !== 'main1') adv(s, 'main1'); s.attack(['Lab Dragon'], 0); s.show('Opp tries to attack'); chars(s, dr);
  },
  'R3-186': () => {
    const s = new Stage('R3-186', [{ battlefield: ['Averna, the Chaos Bloom', 'Faldorn, Dread Wolf Herald', ...n(5, 'Forest'), 'Island', 'Mountain'], hand: ['Etherium-Horn Sorcerer'], library: ['Forest', 'Harmonize'] }, {}]);
    const f = bf(s, 'Faldorn, Dread Wolf Herald'); order(s); s.abilities('Faldorn, Dread Wolf Herald');
    s.will(/Averna|put .*land|land card/i, pick(s, 'Forest'), 0);
    s.will(/cast/i, pick(s, 'Harmonize'), 0);
    s.put('Etherium-Horn Sorcerer', 0, {}, { pay: ['Island', 'Mountain', ...n(4, 'Forest')] }); s.show('Sorcerer cast'); s.resolveTop(); s.show('cascade resolved'); zone(s, 'exile');
    s.resolveTop(); s.show('next item'); s.resolveTop(); s.show('next item'); s.resolveTop(); s.show('next item'); s.settle(); s.show('all resolved'); zone(s, 'hand'); s.note(`Wolves: ${perms(s, 'Wolf').length}`);
    s.will(/discard/i, ['Forest'], 0);
    s.use(f, idx(s, f), 0, { pay: ['Forest'] }); s.settle(); s.show('Faldorn ability resolved'); zone(s, 'exile');
    const ex = s.t.players[0].zones.exile.find((i) => s.name(i) === 'Forest');
    if (ex) { s.land(ex); s.show('plays the exiled Forest'); s.settle(); s.show('end'); }
    zone(s, 'hand'); s.note(`Wolves: ${perms(s, 'Wolf').length}`);
  },
  'R3-187': () => {
    const s = new Stage('R3-187', [{ battlefield: ['Elvish Warmaster', 'Parallel Lives', ...n(3, 'Forest')], hand: ['Llanowar Visionary'] }, { battlefield: ['Plains', 'Plains'], hand: ['Swords to Plowshares', 'Swords to Plowshares'] }]);
    const wm = bf(s, 'Elvish Warmaster');
    order(s, /token/i, /draw/i);
    s.put('Llanowar Visionary', 0, {}, { pay: n(3, 'Forest') }); s.resolveTop(); s.show('Visionary resolved, triggers'); give(s, 1);
    s.will(/target/i, [wm], 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('first Swords cast'); s.resolveTop(); s.show('Swords resolved'); zone(s, 'exile');
    acts(s, { kind: 'hold', seat: 1, on: false }, 'lowers the hand'); s.resolveTop(); s.show('next resolved'); s.resolveTop(); s.show('next resolved'); zone(s, 'hand');
    const tok = perms(s, 'Elf Warrior')[0]; give(s, 1);
    s.will(/target/i, [tok], 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.settle(); s.show('second Swords resolved'); zone(s, 'exile'); zone(s, 'graveyard'); s.note(`Elf Warriors: ${perms(s, 'Elf Warrior').length}`);
  },
  'R3-188': () => {
    const s = new Stage('R3-188', [{ battlefield: ['Avacyn, Angel of Hope', 'Lab Bear', 'Lab Elf'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }, { battlefield: ['Plains'], hand: ['Path to Exile'] }]);
    const av = bf(s, 'Avacyn, Angel of Hope'), bear = bf(s, 'Lab Bear');
    give(s, 1);
    s.will(/target/i, [bear], 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.settle(); s.show('Bolt resolved'); chars(s, bear); s.note(`damage marked: ${JSON.stringify(s.snap!.overlay.damage)} (Lab Bear is ${bear})`);
    acts(s, { kind: 'hold', seat: 1, on: false }, 'lowers the hand'); who(s);
    hold(s, 2); for (let i = 0; i < 2 && s.snap?.stack.priority !== 2; i++) s.pass(); who(s);
    s.will(/target/i, [av], 2);
    s.will(/search/i, (q) => { offered(s, q); return q.kind === 'may' ? true : [q.among[0]]; }, 0, true);
    s.put('Path to Exile', 2, {}, { pay: ['Plains'] }); s.show('Path cast'); s.resolveTop(); s.show('Path resolved'); zone(s, 'exile'); zone(s, 'graveyard'); s.settle(); s.show('end');
  },
  'R3-189': () => {
    const s = new Stage('R3-189', [{ battlefield: ["Tilonalli's Summoner", ...n(5, 'Forest'), 'Mountain'] }, { battlefield: n(4, 'Plains'), hand: ['Settle the Wreckage'] }]);
    order(s);
    s.will(/value of X|X =|choose X|how much|number/i, 3, 0); s.will(/pay/i, (q) => { if (q.kind === 'number') return 3; if (q.kind === 'may') return true; return { sources: s.sources(['Mountain', 'Forest', 'Forest', 'Forest'], 0).map(({ iid, index }) => ({ iid, index })) }; }, 0, true);
    s.attack(["Tilonalli's Summoner"]); s.show('attack trigger'); s.resolveTop(); s.show('trigger resolved'); s.note(`permanents: ${s.t.players[0].zones.battlefield.length}; blessing: ${JSON.stringify(s.t.players[0])}`.slice(0, 400));
    give(s, 1);
    s.will(/target/i, ['p0'], 1);
    s.will(/search/i, (q) => { offered(s, q); if (q.kind === 'may') return true; s.note(`max ${q.max}`); return q.among.slice(0, 3); }, 0, true);
    s.put('Settle the Wreckage', 1, {}, { pay: n(4, 'Plains') }); s.show('Settle cast'); s.settle(); s.show('Settle resolved'); zone(s, 'exile');
    s.note(`permanents: ${s.t.players[0].zones.battlefield.length}`);
    acts(s, { kind: 'hold', seat: 1, on: false }, 'lowers the hand'); if (s.t.step !== 'main2') adv(s, 'main2'); s.show('main 2'); adv(s, 'end'); s.show('end step'); s.settle(); s.show('end'); s.note(`player: ${JSON.stringify({ ...s.t.players[0], zones: undefined })}`); s.note(`overlay: ${JSON.stringify(s.snap!.overlay).slice(0, 600)}`);
  },
  'R3-190': () => {
    const s = new Stage('R3-190', [{ command: ['Toph, Hardheaded Teacher'], battlefield: [...n(5, 'Forest'), ...n(2, 'Mountain')], hand: ['Lightning Bolt'], graveyard: ['Shared Roots'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }]);
    order(s);
    s.will(/target/i, pick(s, 'Shared Roots'), 0); s.will(/discard/i, ['Lightning Bolt'], 0); s.will(/discard/i, ['Lightning Bolt'], 0);
    s.put('Toph, Hardheaded Teacher', 0, {}, { from: 'command', pay: ['Mountain', 'Mountain', 'Forest', 'Forest'] }); s.resolveTop(); s.show('Toph resolved'); s.settle(); s.show('enter trigger resolved'); zone(s, 'hand'); zone(s, 'graveyard');
    s.rules = s.rules.filter((r) => r.used || r.always);
    const free = s.t.players[0].zones.battlefield.find((i) => s.name(i) === 'Forest' && !s.t.cards[i].tapped && i !== undefined);
    const fs = s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Forest' && !s.t.cards[i].tapped); const last = fs.at(-1);
    s.will(/target|earthbend/i, (q) => { offered(s, q); return [q.among.includes(last) ? last : q.among[0]]; }, 0);
    s.will(/search|basic/i, (q) => { offered(s, q); return q.kind === 'may' ? true : [q.among[0]]; }, 0, true);
    s.put('Shared Roots', 0, {}, { pay: ['Forest', 'Forest'] }); s.show('Shared Roots cast'); s.resolveTop(); s.show('Toph trigger resolved'); chars(s, last); s.resolveTop(); s.show('Shared Roots resolved');
    give(s, 1);
    s.will(/target/i, [last], 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.resolveTop(); s.show('Bolt resolved'); s.settle(); s.show('return trigger resolved'); zone(s, 'graveyard'); chars(s, last); s.note(`lands: ${s.t.players[0].zones.battlefield.filter((i) => /^(Forest|Mountain)$/.test(s.name(i))).length}`);
  },
  'R3-191': () => {
    const s = new Stage('R3-191', [{ battlefield: ['Ilharg, the Raze-Boar', 'Avatar Roku, Firebender'], hand: ['Lab Dragon'] }, {}, {}]);
    const il = bf(s, 'Ilharg, the Raze-Boar'), rk = bf(s, 'Avatar Roku, Firebender');
    s.abilities('Avatar Roku, Firebender'); deals(s);
    order(s, /Roku/i, /Ilharg/i);
    s.will(/put|creature card/i, pick(s, 'Lab Dragon'), 0);
    s.will(/which (player|opponent)|attack(ing)? (whom|which|who)|defend|who.*attack|whom/i, (q) => { offered(s, q); return q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /Cara/.test(o))) : ['p2']; }, 0, true);
    s.attack([['Ilharg, the Raze-Boar', 1], ['Avatar Roku, Firebender', 2]]); s.show('attack, triggers'); s.resolveTop(); s.show('first resolved'); s.resolveTop(); s.show('second resolved'); chars(s, bf(s, 'Lab Dragon'));
    adv(s, 'declare_blockers'); s.show('declare blockers');
    const k = idx(s, rk);
    s.will(/target/i, [il], 0);
    s.use(rk, k, 0, { pay: [] }); s.show('Roku ability activated'); s.settle(); s.show('ability resolved'); chars(s, il);
    adv(s, 'main2'); s.settle(); s.show('main 2');
    s.will(/target/i, [il], 0);
    s.use(rk, k, 0, { pay: [] }); s.show('second use attempt'); if (s.snap?.pending) acts(s, { kind: 'cancel', seat: s.snap.pending.seat }, 'cancels');
    s.rules = s.rules.filter((r) => r.used || r.always);
    s.settle(); s.show('stack empty'); adv(s, 'end'); s.show('end step'); s.settle(); s.show('end'); zone(s, 'hand');
  },
  'R3-192': () => {
    const s = new Stage('R3-192', [{ battlefield: ['Quest for Renewal', 'Growing Rites of Itlimoc // Itlimoc, Cradle of the Sun', 'Llanowar Elves', 'Elvish Mystic', 'Lab Bear', 'Lab Dragon'], hand: ['Elven Ambush'] }, {}, {}, {}]);
    const q = bf(s, 'Quest for Renewal'), le = bf(s, 'Llanowar Elves'), gr = bf(s, 'Growing Rites of Itlimoc');
    s.setup({ type: 'counter', seat: 0, iid: q, kind: 'quest', delta: 3 });
    order(s); deals(s); s.will(/counter/i, true, 0, true);
    s.attack([['Lab Bear', 1], ['Lab Dragon', 2]]); s.show('attack triggers'); s.settle(); s.show('triggers resolved'); if (s.t.step !== 'main2') adv(s, 'main2'); s.show('after combat');
    adv(s, 'end'); s.show('end step'); s.settle(); s.show('Growing Rites resolved'); chars(s, gr);
    s.abilities('Growing Rites of Itlimoc');
    const face = s.t.cards[gr].faceIndex ?? 0, ab = s.behaviourOf(s.t.cards[gr].defId).faces[face].abilities;
    const k = ab.map((a, i) => (a.isManaAbility ? i : -1)).filter((i) => i >= 0)[1];
    s.use(gr, k, 0, { pay: [], color: 'G', face }); s.show('Itlimoc tapped');
    s.put('Elven Ambush', 0, {}, { pay: [] }); for (let i = 0; i < 3; i++) s.pass(); hold(s, 0); s.pass(); s.show('Ambush resolved'); s.note(`Elf Warriors: ${perms(s, 'Elf Warrior').length}`);
    adv(s, 'upkeep'); s.show("Opp's turn, after untap");
    give(s, 0);
    s.use(le, idx(s, le, (a) => a.isManaAbility), 0, { pay: [], color: 'G' }); s.settle(); s.show('Llanowar Elves tapped'); chars(s, le);
    acts(s, { kind: 'hold', seat: 0, on: false }, 'lowers the hand');
    adv(s, 'next_turn'); s.show("Cara's turn"); chars(s, le);
  },
  'R3-193': () => {
    const s = new Stage('R3-193', [{ battlefield: ['Aerid Konstrari', ...n(11, 'Forest'), 'Mountain'], hand: ['Gilded Goose', 'Mjölnir, Hammer of Thor'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Dragon'] }, {}]);
    const ae = bf(s, 'Aerid Konstrari'), bear = bf(s, 'Lab Bear', 1);
    order(s); deals(s); s.will(/block/i, () => [], 3, true);
    s.put('Gilded Goose', 0, {}, { pay: ['Forest'] }); s.settle(); s.show('Goose resolved, Food');
    s.will(/target/i, pick(s, bear), 0); s.will(/divide/i, (q) => q.preset, 0);
    s.put('Mjölnir, Hammer of Thor', 0, {}, { pay: ['Mountain', 'Forest', 'Forest', 'Forest'] }); s.resolveTop(); s.show('Mjolnir resolved, trigger'); s.settle(); s.show('trigger resolved'); zone(s, 'graveyard', 1);
    s.abilities('Mjölnir, Hammer of Thor'); s.abilities('Aerid Konstrari');
    const mj = bf(s, 'Mjölnir, Hammer of Thor'), goose = bf(s, 'Gilded Goose');
    const eq = s.behaviourOf(s.t.cards[mj].defId).faces[0].abilities.findIndex((a) => a.kind === 'activated' && /attach|equip/i.test(JSON.stringify(a)));
    s.will(/target|equip|attach/i, pick(s, goose), 0);
    s.use(mj, eq, 0, { pay: ['Forest'] }); s.show('equip the Goose attempt'); if (s.snap?.pending) acts(s, { kind: 'cancel', seat: s.snap.pending.seat }, 'cancels');
    s.rules = s.rules.filter((r) => r.used || r.always);
    s.will(/target|equip|attach/i, pick(s, ae), 0);
    s.use(mj, eq, 0, { pay: ['Forest'] }); s.settle(); s.show('equipped Aerid'); chars(s, ae); chars(s, goose);
    s.attack([['Aerid Konstrari', 3]]); s.show('attack declared');
    s.use(ae, idx(s, ae), 0, { pay: n(6, 'Forest') }); s.show('{6} on the stack'); s.resolveTop(); s.show('{6} resolved'); chars(s, ae);
    if (s.t.step !== 'main2') adv(s, 'main2'); s.settle(); s.show('after combat'); chars(s, ae);
  },
});
