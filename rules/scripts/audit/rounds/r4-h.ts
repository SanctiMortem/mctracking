// @ts-nocheck
// a transcript script, run with tsx
import { Stage, play } from '../stage';

const n = (k: number, c: string) => Array(k).fill(c) as string[];
const lives = (s: Stage) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}${p.poison ? ` poison ${p.poison}` : ''}${p.lost ? ' (lost)' : ''}`).join(', ')}`);
const bf = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.find((i) => s.name(i) === name || s.name(i).split(' // ').includes(name));
const perms = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.filter((i) => s.name(i) === name);
const zone = (s: Stage, z: string, seat = 0) => s.note(`${s.t.players[seat].name} ${z}: ${s.t.players[seat].zones[z].map((i) => s.name(i)).join(', ') || 'empty'}`);
const chars = (s: Stage, iid: string) => {
  if (!iid || !s.zoneOf(iid)) { s.note('(not there)'); return; }
  const card = s.t.cards[iid];
  if (s.zoneOf(iid) !== 'battlefield') { s.note(`${s.name(iid)} is in ${s.zoneOf(iid)} counters ${JSON.stringify(card.counters)}`); return; }
  s.note(`${s.name(iid)}${card.copyOf ? ` (copy of ${s.t.defs[card.copyOf]?.name})` : ''}${card.isToken ? ' token' : ''}: ${JSON.stringify(s.chars(iid))} counters ${JSON.stringify(card.counters)}${card.tapped ? ' TAPPED' : ' untapped'}${card.faceDown ? ' FACE DOWN' : ''}${card.faceIndex ? ` face ${card.faceIndex}` : ''} damage ${s.snap?.overlay.damage?.[iid] ?? 0} controller ${s.t.players[card.controller].name}`);
};
const hold = (s: Stage, seat = 1) => s.act({ kind: 'hold', seat, mode: 'all' }, 'raises a hand (hold all)');
const give = (s: Stage, seat = 1) => { for (let i = 0; i < 4 && s.snap?.stack.priority !== seat; i++) { hold(s, seat); s.pass(); } hold(s, seat); s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`); };
const order = (s: Stage, ...res: RegExp[]) => s.will(/order your/i, (q: any) => { const rank = (l: string) => { const k = res.findIndex((r) => r.test(l)); return k < 0 ? res.length : k; }; return [...q.items].sort((a: any, b: any) => rank(a.label) - rank(b.label)).map((i: any) => i.id); }, undefined, true);
const asked = (s: Stage, fn: (q: any) => any) => (q: any) => { const opts = q.options ?? (q.among ?? q.cards ?? []).map((i: string) => s.label(i)); s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify(opts)}`); return fn(q); };
const pick = (s: Stage, ...names: string[]) => asked(s, (q) => { if (q.kind === 'may') return true; const used = new Set(); return names.map((nm) => { const got = q.among.find((i) => !used.has(i) && (i === nm || s.label(i) === nm)); if (!got) s.note(`SCRIPT? ${s.label(nm)} not offered`); used.add(got); return got; }).filter(Boolean); });
const adv = (s: Stage, until: string) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until }, `goes to ${until}`); s.replies(); s.note(`now turn ${s.t.turn} ${s.t.step}, active ${s.t.players[s.t.activeSeat].name}`); return s; };
const noblock = (s: Stage, seat = 1) => s.will(/block/i, () => [], seat, true);
const goTurn = (s: Stage, t: number, step: string) => { for (let i = 0; i < 60 && !(s.t.turn === t && s.t.step === step) && !s.crashed; i++) { if (s.snap?.pending) { s.replies(); continue; } const was = `${s.t.turn} ${s.t.step}`, pr = s.snap?.stack.priority; if (pr !== null && pr !== undefined && pr !== s.t.activeSeat) { s.act({ kind: 'pass', seat: pr }, 'pass'); continue; } s.act({ kind: 'advance', seat: s.t.activeSeat, until: s.t.turn === t ? step : 'next_turn' }, 'goes on'); if (`${s.t.turn} ${s.t.step}` === was && !s.snap?.pending && pr !== null && pr !== undefined) s.act({ kind: 'pass', seat: pr }, 'pass'); } s.note(`turn ${s.t.turn} ${s.t.step} active ${s.t.players[s.t.activeSeat].name}`); return s; };
const idx = (s: Stage, iid: string, re: RegExp, face = 0) => { const k = s.behaviourOf(s.t.cards[iid].copyOf ?? s.t.cards[iid].defId).faces[face].abilities.findIndex((a) => a.kind === 'activated' && re.test(JSON.stringify(a))); s.note(`ability index ${k} of ${s.name(iid)}`); return k; };

const noattack = (s: Stage, seat = 0) => s.will(/attack( \w+)? with which/i, () => [], seat, true);
/** Every seat holds, so steps and the stack go one pass at a time, until this turn and step. */
const walk = (s: Stage, turn: number, step: string, max = 200) => { for (let i = 0; i < max && !(s.t.turn === turn && s.t.step === step) && !s.crashed && !s.snap?.stuck; i++) { if (s.snap?.pending) { s.replies(); continue; } for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, mode: 'all' }, 'raises a hand'); const pr = s.snap?.stack.priority; if (pr === null || pr === undefined) { adv(s, s.t.turn === turn ? step : 'next_turn'); continue; } const was = `${s.t.turn} ${s.t.step} ${s.snap?.stack.items.length}`; s.act({ kind: 'pass', seat: pr }, 'pass'); if (`${s.t.turn} ${s.t.step} ${s.snap?.stack.items.length}` === was && !s.snap?.pending && s.snap?.stack.priority === pr) adv(s, s.t.turn === turn ? step : 'next_turn'); } for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, on: false }, 'lowers the hand'); s.replies(); s.note(`walked to: turn ${s.t.turn} ${s.t.step}, active ${s.t.players[s.t.activeSeat].name}`); return s; };
const down = (s: Stage) => { for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, on: false }, 'lowers the hand'); };
const toks = (s: Stage, seat = 0) => s.t.players[seat].zones.battlefield.filter((i) => s.t.cards[i].isToken);
const hands = (s: Stage) => s.note(`hand sizes: ${s.t.players.map((p) => `${p.name} ${p.zones.hand.length} (${p.zones.hand.map((i) => s.name(i)).join(', ')})`).join('; ')}`);

/** Resolve what is on the stack with every hand up, so the step doesn't move on. */
const resolveStay = (s: Stage) => { for (let i = 0; i < 40 && (s.snap?.pending || s.snap?.stack.items.length) && !s.crashed && !s.snap?.stuck; i++) { if (s.snap?.pending) { s.replies(); continue; } for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, mode: 'all' }, 'raises a hand'); const pr = s.snap?.stack.priority; if (pr === null || pr === undefined) break; s.act({ kind: 'pass', seat: pr }, 'pass'); } s.replies(); return s; };
const each = (s: Stage, seat = 0) => { for (const i of s.t.players[seat].zones.battlefield) if (!/^(Plains|Island|Swamp|Mountain)$/.test(s.name(i))) chars(s, i); };
const scenes: Record<string, () => void> = {
  'R4-194': () => {
    const s = new Stage('R4-194', [{ battlefield: ['Venerated Rotpriest', 'Vorinclex, Monstrous Raider', 'Lab Bear', "Innkeeper's Talent", ...n(5, 'Forest')] }, { battlefield: ['Plains', 'Plains'], hand: ['Swords to Plowshares'] }, {}, {}]);
    const bear = bf(s, 'Lab Bear'), tal = bf(s, "Innkeeper's Talent");
    order(s); noattack(s); s.abilities("Innkeeper's Talent");
    s.use(tal, idx(s, tal, /"to":2/), 0, { pay: ['Forest'] }); s.settle(); s.show('level 2');
    s.use(tal, idx(s, tal, /"to":3/), 0, { pay: n(4, 'Forest') }); s.settle(); s.show('level 3');
    s.will(/target/i, pick(s, bear), 0);
    adv(s, 'beginning_of_combat'); s.show('Talent trigger'); lives(s); s.resolveTop(); s.show('Talent trigger resolved'); chars(s, bear); lives(s);
    give(s, 1);
    s.will(/target/i, pick(s, bear), 1);
    s.will(/opponent|target/i, pick(s, 'p2'), 0);
    s.will(/pay/i, asked(s, () => false), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast, triggers'); lives(s);
    s.settle(); s.show('end'); chars(s, bear); lives(s); zone(s, 'graveyard', 1); zone(s, 'exile'); s.note(`step ${s.t.step}`);
  },
  'R4-195': () => {
    const s = new Stage('R4-195', [{ battlefield: ['Purphoros, God of the Forge', 'All Will Be One', ...n(9, 'Mountain')], hand: ['Spiked Corridor // Torture Pit', 'Lightning Bolt'] }, {}, {}]);
    const pu = bf(s, 'Purphoros, God of the Forge');
    order(s);
    s.put('Spiked Corridor // Torture Pit', 0, { half: 1 }, { pay: n(4, 'Mountain') }); s.settle(); s.show('Torture Pit resolved'); chars(s, pu); lives(s);
    const room = bf(s, 'Spiked Corridor // Torture Pit') ?? bf(s, 'Spiked Corridor') ?? bf(s, 'Torture Pit');
    const ok = s.act({ kind: 'unlock', seat: 0, iid: room, door: 0, pay: { sources: s.sources(n(4, 'Mountain'), 0) } }, 'unlocks Spiked Corridor'); if (ok) s.replies();
    s.show('just unlocked'); chars(s, pu); lives(s);
    s.resolveTop(); s.show('unlock trigger resolved'); chars(s, pu); lives(s);
    s.settle(); s.show('Purphoros triggers resolved'); lives(s); chars(s, pu);
    const devils = s.t.players[0].zones.battlefield.filter((i) => /Devil/.test(s.name(i)));
    for (const d of devils) chars(s, d);
    s.will(/target/i, pick(s, devils[0]), 0); s.will(/target/i, pick(s, 'p2'), 0);
    s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.resolveTop(); s.show('Bolt resolved, death trigger'); lives(s); s.settle(); s.show('death trigger resolved'); lives(s);
  },
  'R4-196': () => {
    const s = new Stage('R4-196', [{ battlefield: n(7, 'Plains'), hand: ['Aerial Extortionist', 'Rhys, the Evermore'] }, { battlefield: ['Sol Ring', 'Swamp', 'Swamp', 'Swamp'], hand: ['Infernal Grasp'] }, { battlefield: ['Arcane Signet', 'Forest', 'Forest'] }]);
    const sol = bf(s, 'Sol Ring', 1), sig = bf(s, 'Arcane Signet', 2);
    order(s);
    const hands = () => { zone(s, 'hand'); lives(s); };
    s.will(/target|exile/i, pick(s, sol), 0);
    s.put('Aerial Extortionist', 0, {}, { pay: n(5, 'Plains') }); s.settle(); s.show('Extortionist, trigger resolved'); zone(s, 'exile', 1); hands();
    s.to('next_turn'); s.show('turn 4');
    s.put('Sol Ring', 1, {}, { from: 'exile', pay: ['Swamp'] }); s.show('Sol Ring cast, draw trigger'); hands(); s.resolveTop(); s.show('draw trigger resolved'); hands(); s.resolveTop(); s.show('Sol Ring resolved'); hands();
    const ex = bf(s, 'Aerial Extortionist');
    s.will(/target/i, pick(s, ex), 1);
    s.put('Infernal Grasp', 1, {}, { pay: ['Swamp', 'Swamp'] }); hands();
    give(s, 0);
    s.put('Rhys, the Evermore', 0, {}, { pay: n(2, 'Plains') }); s.show('Rhys cast'); hands(); s.resolveTop(); s.show('Rhys resolved, trigger'); s.resolveTop(); s.show('Rhys trigger resolved'); chars(s, ex);
    s.will(/target|exile/i, pick(s, sig), 0);
    s.resolveTop(); s.show('Grasp resolved'); hands(); s.resolveTop(); s.show('persist resolved'); { const e = bf(s, 'Aerial Extortionist'); chars(s, e); }
    s.settle(); s.show('new enter trigger resolved'); { const e = bf(s, 'Aerial Extortionist'); chars(s, e); } zone(s, 'exile', 2); hands();
    s.to('next_turn'); s.show('turn 5');
    s.put('Arcane Signet', 2, {}, { from: 'exile', pay: ['Forest', 'Forest'] }); s.show('Signet cast'); s.settle(); s.show('end'); hands();
  },
  'R4-197': () => {
    const s = new Stage('R4-197', [{ battlefield: ['Poison-Tip Archer', 'Lab Elf', ...n(5, 'Forest'), ...n(4, 'Plains')], hand: ['Champions of the Perfect', 'Llanowar Elves', 'Wrath of God'] }, { battlefield: ['Lab Bear'] }, {}, {}]);
    const elf = bf(s, 'Lab Elf');
    order(s);
    s.will(/behold|exile|Elf/i, pick(s, elf), 0);
    s.put('Champions of the Perfect', 0, {}, { pay: n(4, 'Forest') }); s.show('Champions cast'); zone(s, 'exile'); lives(s); zone(s, 'hand');
    s.settle(); s.show('Champions resolved'); lives(s); zone(s, 'hand');
    s.put('Llanowar Elves', 0, {}, { pay: ['Forest'] }); s.show('Elves cast'); s.resolveTop(); s.show('draw resolved'); zone(s, 'hand'); s.resolveTop(); s.show('Elves resolved'); zone(s, 'hand');
    s.put('Wrath of God', 0, {}, { pay: n(4, 'Plains') }); zone(s, 'hand'); s.resolveTop(); s.show('Wrath resolved, triggers'); s.settle(); s.show('end'); lives(s); zone(s, 'hand'); zone(s, 'graveyard'); zone(s, 'exile'); zone(s, 'graveyard', 1);
  },
  'R4-198': () => {
    const s = new Stage('R4-198', [{ battlefield: ['Dauthi Voidwalker', 'Goro-Goro and Satoru', 'Swamp', 'Swamp', 'Mountain', 'Mountain'], hand: ['Terminate'] }, { battlefield: ['Geode Rager'] }, {}, {}]);
    const v = bf(s, 'Dauthi Voidwalker'), rg = bf(s, 'Geode Rager', 1), go = bf(s, 'Goro-Goro and Satoru');
    order(s); for (const k of [1, 2, 3]) noblock(s, k);
    s.will(/target/i, pick(s, rg), 0);
    s.put('Terminate', 0, {}, { pay: ['Swamp', 'Mountain'] }); s.settle(); s.show('Terminate resolved'); chars(s, rg); zone(s, 'exile', 1); zone(s, 'graveyard', 1); zone(s, 'graveyard');
    s.abilities('Dauthi Voidwalker');
    s.will(/choose|exile|play/i, pick(s, rg), 0);
    s.use(v, idx(s, v, /sacrifice/i), 0); s.settle(); s.show('Voidwalker ability resolved'); zone(s, 'graveyard'); zone(s, 'exile', 1);
    s.put(rg, 0, {}, { from: 'exile', pay: [] }); s.show('Rager cast'); s.settle(); s.show('Rager resolved'); chars(s, rg); s.note(`Rager owner ${s.t.players[s.t.cards[rg].owner]?.name}`);
    s.abilities('Goro-Goro and Satoru');
    s.use(go, idx(s, go, /haste/i), 0, { pay: ['Swamp', 'Mountain'] }); s.settle(); s.show('haste resolved'); chars(s, rg);
    s.attack([[rg, 1], [go, 2]]); s.show('attacks'); s.settle(); adv(s, 'main2'); s.settle(); s.to('main2'); s.settle(); s.show('after combat'); lives(s);
    for (const i of s.t.players[0].zones.battlefield.filter((i) => s.t.cards[i].isToken)) chars(s, i);
  },
  'R4-199': () => {
    const s = new Stage('R4-199', [{ battlefield: ['Marisi, Breaker of the Coil', 'Geode Rager', 'Mountain', 'Forest', 'Plains'], hand: ['Naya Charm', 'Forest'] }, { battlefield: ['Lab Bear', 'Mountain'], hand: ['Lightning Bolt'] }, { battlefield: ['Lab Elf'] }]);
    const ma = bf(s, 'Marisi, Breaker of the Coil'), bear = bf(s, 'Lab Bear', 1), elf = bf(s, 'Lab Elf', 2);
    const goads = () => s.note(`goad: ${JSON.stringify(s.snap?.overlay.goaded ?? s.snap?.overlay.goad ?? null)}; Bear ${JSON.stringify(s.chars(bear))} tapped ${s.t.cards[bear].tapped}; Elf tapped ${s.t.cards[elf].tapped}`);
    order(s); noblock(s, 1); noblock(s, 2); noblock(s, 0);
    s.will(/which player/i, pick(s, 'p1'), 0);
    s.land('Forest'); s.settle(); s.show('landfall resolved'); goads();
    s.will(/target/i, pick(s, 'p2'), 0);
    s.put('Naya Charm', 0, {}, { pay: ['Mountain', 'Forest', 'Plains'], modes: [2] }); s.show('Charm cast'); s.settle(); s.show('Charm resolved'); goads();
    adv(s, 'beginning_of_combat'); hold(s, 1); s.act({ kind: 'advance', seat: 0, until: 'declare_attackers' }, 'goes to declare attackers (Opp has a hand raised)');
    if (s.question) { s.reply(['Marisi, Breaker of the Coil']); if (s.question?.kind === 'choose_option') s.reply(/Cara/); }
    s.show('declare attackers'); s.note(`step ${s.t.step}; combat ${JSON.stringify(s.snap?.overlay.combat ?? null)}`);
    if (!s.snap?.overlay.combat) { down(s); s.attack([[ma, 2]]); s.note(`CHANGED: the attack did not stop in declare attackers for Opp (no priority given there; with a raised hand the advance declared nothing), so Opp tries the Bolt at step ${s.t.step}`); }
    give(s, 1);
    s.will(/target/i, pick(s, 'p0'), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('after Bolt try'); lives(s);
    s.rules = s.rules.filter((r) => !(r.seat === 1 && /target/.test(String(r.when))));
    for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, on: false }, 'lowers the hand');
    adv(s, 'main2'); s.settle(); s.show('after combat'); lives(s); goads();
    s.to('next_turn'); s.note(`turn ${s.t.turn} ${s.t.step}`);
    adv(s, 'beginning_of_combat'); s.settle(); goads();
    const C = () => s.note(`step ${s.t.step}; turn ${s.t.turn}; combat ${JSON.stringify(s.snap?.overlay.combat ?? null)}; asked: ${s.question?.text ?? '-'}`);
    const raw = (attackers, label) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'declare_attackers', ...(attackers ? { attackers } : {}) }, label); C(); };
    s.note('Opp tries to attack You with Lab Bear'); raw([{ iid: bear, defender: 0 }], 'attacks You with Lab Bear'); 
    if (s.t.step === 'beginning_of_combat') { if (!s.question) raw(undefined, 'goes to declare attackers'); }
    if (s.question) { s.note('Opp tries to declare no attackers'); s.reply([]); C(); }
    if (s.question) { s.note('Opp picks Lab Bear'); s.reply(['Lab Bear']); C(); }
    if (s.question?.kind === 'choose_option') { s.note(`defenders offered: ${s.question.options.join(' | ')}`); s.reply(/Cara/); C(); }
    s.show('Bear attacks'); if (s.t.step !== 'main2') adv(s, 'main2'); s.settle(); lives(s); goads();
    s.to('next_turn'); s.note(`turn ${s.t.turn} ${s.t.step}`); s.show('turn 5'); goads();
    adv(s, 'beginning_of_combat'); s.settle(); C();
    s.note('Cara goes to declare attackers'); if (!s.question) raw(undefined, 'goes to declare attackers');
    if (s.question) { s.note('Cara picks Lab Elf'); s.reply(['Lab Elf']); C(); }
    if (s.question?.kind === 'choose_option') { s.note(`defenders offered: ${s.question.options.join(' | ')}`); s.reply(/Opp/); C(); }
    if (s.t.step !== 'main2') adv(s, 'main2'); s.settle(); s.show('end'); lives(s); goads();
  },
  'R4-200': () => {
    const s = new Stage('R4-200', [{ battlefield: ['All Will Be One', 'Mountain', 'Mountain', 'Forest', 'Forest'], hand: ['Minsc & Boo, Timeless Heroes'] }, {}, {}, { battlefield: ['Lab Bear'] }]);
    const bear = bf(s, 'Lab Bear', 3);
    order(s); s.will(/create a legendary/i, true, 0);
    s.will(/target|damage/i, pick(s, 'p1'), 0);
    s.put('Minsc & Boo, Timeless Heroes', 0, {}, { pay: ['Mountain', 'Mountain', 'Forest', 'Forest'] }); s.resolveTop(); s.show('Minsc resolved, triggers'); s.settle(); s.show('both resolved'); lives(s);
    const mb = bf(s, 'Minsc & Boo, Timeless Heroes'), boo = bf(s, 'Boo'); chars(s, mb); chars(s, boo);
    s.abilities('Minsc & Boo, Timeless Heroes');
    s.will(/target|damage/i, pick(s, boo), 0); s.will(/target|damage/i, pick(s, 'p2'), 0);
    s.use(mb, idx(s, mb, /"loyalty":1|\+1\/\+1/i), 0); s.show('+1 activated'); s.resolveTop(); s.show('AWBO trigger resolved'); lives(s); chars(s, boo);
    s.will(/target|damage/i, pick(s, bear), 0);
    s.resolveTop(); s.show('+1 resolved, trigger'); chars(s, boo); s.settle(); s.show('end'); lives(s); chars(s, mb); chars(s, boo); zone(s, 'graveyard', 3);
  },
  'R4-201': () => {
    const s = new Stage('R4-201', [{ battlefield: ['Vorinclex, Monstrous Raider', 'Lab Bear', ...n(8, 'Forest')], hand: ["Hydra's Growth", 'Inscription of Abundance'] }, { battlefield: ['Lab Dragon', 'Lab Elf', ...n(3, 'Forest')], hand: ["Hydra's Growth"] }, {}, {}]);
    const vo = bf(s, 'Vorinclex, Monstrous Raider'), bear = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1), elf = bf(s, 'Lab Elf', 1);
    order(s); noattack(s, 0); noattack(s, 1); for (const k of [0, 1, 2, 3]) noblock(s, k);
    s.will(/target|enchant/i, pick(s, bear), 0);
    s.put("Hydra's Growth", 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show("Hydra's Growth and trigger resolved"); chars(s, bear);
    s.will(/\+1\/\+1 counters on target/i, pick(s, bear), 0); s.will(/Inscription of Abundance, target which player/i, pick(s, 'p0'), 0);
    s.will(/fight/i, asked(s, (q) => { const want = q.among.includes(bear) ? bear : dr; return [want]; }), 0); s.will(/fight/i, asked(s, (q) => [q.among.includes(dr) ? dr : bear]), 0);
    s.put('Inscription of Abundance', 0, { kicked: 1 }, { pay: n(5, 'Forest'), modes: [0, 1, 2] }); s.show('Inscription cast'); s.settle(); s.show('Inscription resolved'); chars(s, bear); chars(s, dr); lives(s);
    s.to('next_turn'); s.note(`turn ${s.t.turn} ${s.t.step}`);
    s.will(/target|enchant/i, pick(s, elf), 1);
    s.put("Hydra's Growth", 1, {}, { pay: n(3, 'Forest') }); s.settle(); s.show("Opp's Growth"); chars(s, elf);
    walk(s, 7, 'upkeep'); s.show('turn 7 upkeep, trigger'); chars(s, bear); s.settle(); s.show('trigger resolved'); chars(s, bear); chars(s, elf); lives(s);
  },
  'R4-202': () => {
    const s = new Stage('R4-202', [{ battlefield: n(4, 'Plains'), hand: ['Smothering Tithe'] }, { battlefield: n(5, 'Island'), hand: ['Brainstorm'] }, {}]);
    order(s);
    const state = () => { s.note(`Treasures: ${perms(s, 'Treasure').length} (tapped ${perms(s, 'Treasure').filter((i) => s.t.cards[i].tapped).length}); Opp untapped Islands ${perms(s, 'Island', 1).filter((i) => !s.t.cards[i].tapped).length}`); hands(s); };
    s.put('Smothering Tithe', 0, {}, { pay: n(4, 'Plains') }); s.settle(); s.show('Tithe resolved');
    s.will(/pay/i, asked(s, () => true), 1);
    s.will(/pay/i, asked(s, (q) => ({ sources: s.sources(['Island', 'Island'], 1).map((x) => ({ iid: x.iid, index: x.index })) })), 1);
    s.will(/pay/i, asked(s, () => false), 1, true);
    s.rules[s.rules.length - 3].say = asked(s, () => ({ sources: s.sources(['Island', 'Island'], 1).map((x) => ({ iid: x.iid, index: x.index })) }));
    s.will(/Brainstorm — put back/i, asked(s, (q) => q.among.slice(0, 2)), 1);
    s.to('next_turn'); s.show('turn 4'); state();
    s.put('Brainstorm', 1, {}, { pay: ['Island'] }); state(); s.resolveTop(); s.show('Brainstorm resolved'); state(); s.settle(); s.show('Tithe triggers resolved'); state();
    s.to('next_turn'); s.show('turn 5'); state();
  },
  'R4-203': () => {
    const s = new Stage('R4-203', [{ battlefield: n(4, 'Swamp'), hand: ['Tombstone Stairwell', 'Bojuka Bog'], graveyard: ['Lab Bear', 'Lab Elf'] }, { graveyard: ['Lab Bear', 'Lab Elf', 'Sol Ring'] }, { graveyard: ['Lab Bear', 'Lightning Bolt'] }]);
    order(s, /create|Tombspawn/i, /upkeep|sacrifice|age/i);
    noblock(s, 1); noblock(s, 0);
    const spawn = () => { for (const k of [0, 1, 2]) { const t = toks(s, k); s.note(`${s.t.players[k].name} tokens: ${t.length}`); if (t[0]) chars(s, t[0]); } lives(s); };
    s.put('Tombstone Stairwell', 0, {}, { pay: n(4, 'Swamp') }); s.settle(); s.show('Stairwell resolved');
    s.will(/which player|target/i, pick(s, 'p1'), 0);
    s.land('Bojuka Bog'); s.settle(); s.show('Bog resolved'); for (const k of [0, 1, 2]) zone(s, 'graveyard', k); chars(s, bf(s, 'Bojuka Bog'));
    s.will(/attack( \w+)? with which/i, () => [], 0, true); s.will(/attack( \w+)? with which/i, () => [], 1, true); s.will(/block/i, () => [], 2, true);
    s.will(/attack( \w+)? with which/i, ['Tombspawn'], 2); s.will(/attacks whom/i, /Opp/, 2);
    walk(s, 4, 'upkeep'); s.show('turn 4 upkeep, trigger'); resolveStay(s); s.show('turn 4 upkeep resolved'); spawn();
    walk(s, 4, 'end'); s.show('turn 4 end step, trigger'); resolveStay(s); s.show('turn 4 end resolved'); spawn();
    walk(s, 5, 'upkeep'); resolveStay(s); s.show('turn 5 upkeep resolved'); spawn();
    walk(s, 5, 'combat_damage'); s.note(`step ${s.t.step}`); resolveStay(s); s.show('after Cara combat'); lives(s);
    walk(s, 5, 'end'); resolveStay(s); s.show('turn 5 end resolved'); spawn();
    s.will(/pay/i, asked(s, () => false), 0, true);
    walk(s, 6, 'upkeep'); s.show('turn 6 upkeep, triggers'); s.resolveTop(); s.show('first resolved'); spawn(); s.settle(); s.show('rest resolved'); spawn(); zone(s, 'graveyard');
  },
  'R4-204': () => {
    const s = new Stage('R4-204', [{ battlefield: ['Lab Bear', ...n(5, 'Forest'), ...n(3, 'Plains')], hand: ['Earthbender Ascension', 'Cataclysmic Gearhulk', 'Forest'] }, { battlefield: ['Lab Bear', 'Lab Dragon'] }, { battlefield: ['Lab Relic', 'Sol Ring', 'Lab Bear'] }, { battlefield: ['Solemn Simulacrum', 'Lab Relic', 'Lab Elf'] }]);
    order(s);
    const f = perms(s, 'Forest'), target = f[0];
    const quest = () => { const a = bf(s, 'Earthbender Ascension'); s.note(`Ascension counters ${JSON.stringify(s.t.cards[a]?.counters)}`); };
    s.will(/search your library/i, ['Forest'], 0);
    s.will(/choose a target for Earthbender Ascension/i, asked(s, () => [target]), 0);
    s.put('Earthbender Ascension', 0, {}, { pay: n(3, 'Forest') }); s.resolveTop(); s.show('Ascension resolved, enter trigger'); s.resolveTop(); s.show('earthbend and search resolved'); chars(s, target); quest(); s.settle(); s.show('landfall resolved'); quest(); chars(s, target);
    s.land('Forest'); s.settle(); s.show('second landfall'); quest(); chars(s, target);
    const gh = (seat: number, wants: (t: string) => string[]) => s.will(/./, asked(s, (q) => { if (q.kind !== 'choose_objects') return q.kind === 'may' ? true : 0; const names = wants(q.text); const got = []; for (const nm of names) { const i = q.among.find((x) => s.label(x) === nm && !got.includes(x)); if (i) got.push(i); } return got.slice(0, q.max); }), seat, true);
    gh(0, (t) => /artifact/i.test(t) && !/creature/i.test(t) ? ['Cataclysmic Gearhulk'] : /enchantment/i.test(t) ? ['Earthbender Ascension'] : /creature/i.test(t) ? ['Cataclysmic Gearhulk'] : []);
    gh(1, (t) => /creature/i.test(t) ? ['Lab Dragon'] : []);
    gh(2, (t) => /artifact/i.test(t) && !/creature/i.test(t) ? ['Sol Ring'] : /creature/i.test(t) ? ['Lab Bear'] : []);
    gh(3, (t) => /artifact/i.test(t) && !/creature/i.test(t) ? ['Lab Relic'] : /creature/i.test(t) ? ['Solemn Simulacrum'] : []);
    s.put('Cataclysmic Gearhulk', 0, {}, { pay: ['Plains', 'Plains', 'Plains', 'Forest', 'Forest'] }); s.settle(); s.show('Gearhulk resolved'); for (let k = 0; k < 4; k++) zone(s, 'graveyard', k); chars(s, target); quest();
  },
  'R4-205': () => {
    const s = new Stage('R4-205', [{ battlefield: ['Gala Greeters', 'Island', 'Island', 'Forest', 'Forest'], hand: ['Starfield Vocalist', "Innkeeper's Talent"] }, { battlefield: ['Island'], hand: ['Swan Song'] }]);
    const gg = bf(s, 'Gala Greeters');
    order(s); noattack(s);
    const st = () => { lives(s); chars(s, gg); for (const i of toks(s, 0)) chars(s, i); };
    s.will(/Gala Greeters/i, asked(s, () => ['2']), 0); s.will(/Gala Greeters/i, asked(s, () => ['1']), 0);
    s.put('Starfield Vocalist', 0, { alt: 'warp' }, { pay: ['Island', 'Forest'] }); s.resolveTop(); s.show('Vocalist resolved, triggers'); s.settle(); s.show('both resolved'); st();
    s.put("Innkeeper's Talent", 0, {}, { pay: ['Forest', 'Island'] });
    give(s, 1);
    s.will(/counter target|Swan/i, asked(s, (q) => [q.among.find((i) => s.label(i) === "Innkeeper's Talent")]), 1);
    s.put('Swan Song', 1, {}, { pay: ['Island'] }); s.show('Swan Song cast');
    s.will(/Gala Greeters/i, asked(s, () => ['0']), 0);
    s.resolveTop(); s.show('Swan Song resolved'); zone(s, 'graveyard'); toks(s, 0).forEach((i) => chars(s, i)); s.settle(); s.show('Bird triggers resolved'); st();
    down(s);
    walk(s, 3, 'end'); s.show('end step'); resolveStay(s); s.show('after end step'); zone(s, 'exile'); hands(s); lives(s);
    s.note(`may cast from exile: ${JSON.stringify(s.snap?.overlay.mayPlay ?? s.snap?.overlay.grants ?? s.snap?.overlay.permissions ?? null).slice(0, 400)}`);
  },
  'R4-206': () => {
    const s = new Stage('R4-206', [{ battlefield: ['Esper Sentinel'] }, { battlefield: ['Forest', ...n(5, 'Mountain')], hand: ['Llanowar Elves', 'Sol Ring', 'Lightning Bolt'] }]);
    const es = bf(s, 'Esper Sentinel');
    s.setup({ type: 'counter', seat: 0, iid: es, kind: '+1/+1', delta: 2 });
    order(s); noattack(s, 0); noattack(s, 1);
    s.will(/pay/i, asked(s, () => false), 1, true);
    s.to('next_turn'); s.note(`turn ${s.t.turn} ${s.t.step}`); chars(s, es);
    s.put('Llanowar Elves', 1, {}, { pay: ['Forest'] }); s.show('Elves cast'); s.settle(); s.show('Elves resolved'); hands(s);
    s.put('Sol Ring', 1, {}, { pay: ['Mountain'] }); s.show('Sol Ring cast'); hands(s);
    s.will(/target/i, pick(s, es), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.resolveTop(); s.show('Bolt resolved'); chars(s, es); hands(s);
    s.resolveTop(); s.show('Sentinel trigger resolved'); hands(s); s.note(`Opp untapped Mountains ${perms(s, 'Mountain', 1).filter((i) => !s.t.cards[i].tapped).length}`); s.resolveTop(); s.show('Sol Ring resolved'); hands(s);
  },
  'R4-207': () => {
    const s = new Stage('R4-207', [{ battlefield: [...n(5, 'Plains'), 'Lab Bear', 'Lab Elf'], hand: ['Ajani, Nacatl Pariah', 'Eerie Interlude'] }, { battlefield: n(4, 'Plains'), hand: ['Wrath of God'] }, { battlefield: ['Lab Dragon'] }, {}]);
    const bear = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf');
    s.setup({ type: 'counter', seat: 0, iid: bear, kind: '+1/+1', delta: 2 });
    order(s); for (const k of [0, 1, 2, 3]) { noattack(s, k); noblock(s, k); }
    s.put('Ajani, Nacatl Pariah', 0, {}, { pay: ['Plains', 'Plains'] }); s.settle(); s.show('Ajani resolved'); const aj = bf(s, 'Ajani, Nacatl Pariah'), cat = toks(s, 0)[0]; chars(s, cat); chars(s, bear);
    s.to('next_turn'); s.note(`turn ${s.t.turn} ${s.t.step}`);
    s.put('Wrath of God', 1, {}, { pay: n(4, 'Plains') });
    give(s, 0);
    s.will(/target|exile/i, asked(s, () => [aj, cat, bear]), 0);
    s.put('Eerie Interlude', 0, {}, { pay: n(3, 'Plains') }); s.show('Interlude cast'); s.resolveTop(); s.show('Interlude resolved'); zone(s, 'exile'); down(s); s.resolveTop(); s.show('Wrath resolved'); zone(s, 'graveyard'); zone(s, 'graveyard', 2);
    walk(s, 4, 'end'); s.show('Opp end step'); resolveStay(s); s.show('end step resolved'); for (const i of s.t.players[0].zones.battlefield.filter((i) => s.name(i) !== 'Plains')) chars(s, i); zone(s, 'exile');
  },
  'R4-208': () => {
    const s = new Stage('R4-208', [{ battlefield: ['Fable of the Mirror-Breaker // Reflection of Kiki-Jiki', 'Goro-Goro and Satoru', 'Solemn Simulacrum', ...n(4, 'Mountain')] }, {}]);
    const fa = bf(s, 'Fable of the Mirror-Breaker'), go = bf(s, 'Goro-Goro and Satoru'), so = bf(s, 'Solemn Simulacrum');
    s.setup({ type: 'counter', seat: 0, iid: fa, kind: 'lore', delta: 2 });
    order(s); noblock(s, 1);
    s.will(/attack( \w+)? with which/i, () => [], 0); s.will(/search/i, (q) => q.kind === 'may' ? true : [q.among.find((i) => s.label(i) === 'Forest')], 0, true);
    walk(s, 5, 'main1'); s.show('turn 5 main 1'); chars(s, bf(s, 'Fable of the Mirror-Breaker') ?? fa); resolveStay(s); s.show('chapter III resolved');
    const rf = bf(s, 'Reflection of Kiki-Jiki') ?? bf(s, 'Fable of the Mirror-Breaker'); chars(s, rf); down(s);
    s.use(go, idx(s, go, /haste/i), 0, { pay: ['Mountain', 'Mountain'] }); s.settle(); s.show('haste'); chars(s, rf);
    s.abilities('Fable of the Mirror-Breaker // Reflection of Kiki-Jiki');
    s.will(/target/i, pick(s, so), 0);
    s.use(rf, idx(s, rf, /copy/i, 1), 0, { face: 1, pay: ['Mountain'] }); s.show('Reflection ability'); s.resolveTop(); s.show('ability resolved'); s.settle(); s.show('token trigger resolved');
    const tok = toks(s, 0).find((i) => /Solemn/.test(s.name(i)) || /Solemn/.test(s.t.defs[s.t.cards[i].copyOf]?.name ?? '')); chars(s, tok);
    s.attack([tok]); s.settle(); if (s.t.step !== 'main2') adv(s, 'main2'); s.settle(); s.show('after combat'); lives(s); for (const i of toks(s, 0)) chars(s, i);
    s.will(/draw/i, true, 0);
    walk(s, 5, 'end'); s.show('end step, sacrifice trigger'); resolveStay(s); s.show('end step resolved'); zone(s, 'graveyard'); zone(s, 'hand'); chars(s, so);
  },
  'R4-209': () => {
    const s = new Stage('R4-209', [{ battlefield: ['Conduit of Worlds', ...n(6, 'Forest')], hand: ['Lightning Bolt'], graveyard: ['Aftermath Analyst', 'Mountain'], library: ['Forest', 'Lab Bear', 'Forest'] }, {}, {}, {}]);
    const co = bf(s, 'Conduit of Worlds'), an = s.findAny('Aftermath Analyst', 0, 'graveyard'), mt = s.findAny('Mountain', 0, 'graveyard');
    order(s); for (const k of [0, 1, 2, 3]) { noattack(s, k); }
    s.abilities('Conduit of Worlds');
    s.will(/target/i, pick(s, an), 0);
    s.will(/cast/i, asked(s, (q) => q.kind === 'pay' ? { sources: s.sources(['Forest', 'Forest'], 0).map((x) => ({ iid: x.iid, index: x.index })) } : true), 0, true);
    s.will(/pay/i, asked(s, (q) => ({ sources: s.sources(['Forest', 'Forest'], 0).map((x) => ({ iid: x.iid, index: x.index })) })), 0);
    s.use(co, idx(s, co, /tap/i), 0); s.show('Conduit ability'); s.resolveTop(); s.show('Conduit resolved'); lives(s); s.settle(); s.show('Analyst and mill resolved'); zone(s, 'graveyard');
    s.land(mt); s.settle(); s.show('Mountain from graveyard');
    const gf = s.t.players[0].zones.graveyard.find((i) => s.name(i) === 'Forest'); s.note('second land: a Forest from the graveyard'); s.land(gf);
    s.note('try Lightning Bolt'); s.will(/target/i, pick(s, 'p1'), 0); s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.show('after Bolt try'); lives(s);
    s.rules = s.rules.filter((r) => !/target/.test(String(r.when)));
    const ana = bf(s, 'Aftermath Analyst');
    s.use(ana, idx(s, ana, /sacrifice/i), 0, { pay: n(4, 'Forest') }); s.settle(); s.show('Analyst activated'); zone(s, 'graveyard'); each(s);
    s.to('next_turn'); s.note(`turn ${s.t.turn} ${s.t.step}`);
    give(s, 0);
    s.will(/target/i, pick(s, 'p1'), 0); s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.settle(); s.show('turn 4 Bolt'); lives(s);
  },
  'R4-210': () => {
    const s = new Stage('R4-210', [{ battlefield: ['Master of Ceremonies'] }, {}]);
    order(s); for (const k of [0, 1]) { noattack(s, k); noblock(s, k); }
    const st = () => { for (const seat of [0, 1]) s.note(`${s.t.players[seat].name} tokens: ${toks(s, seat).map((i) => `${s.name(i)}${s.t.cards[i].tapped ? ' (tapped)' : ''}`).join(', ') || 'none'}`); hands(s); };
    s.will(/Master of Ceremonies/i, asked(s, (q) => q.options.findIndex((o) => /Citizen/i.test(o))), 1);
    s.will(/Master of Ceremonies/i, asked(s, (q) => q.options.findIndex((o) => /draw/i.test(o))), 1);
    s.will(/Master of Ceremonies/i, asked(s, (q) => q.options.findIndex((o) => /Treasure/i.test(o))), 1);
    walk(s, 4, 'upkeep'); st(); s.show('turn 4 upkeep');
    for (const turn of [5, 7, 9]) { walk(s, turn, 'upkeep'); s.show(`turn ${turn} upkeep`); st(); resolveStay(s); s.show(`turn ${turn} upkeep resolved`); st(); chars(s, toks(s, 0)[0]); }
    s.note(`stopped at turn ${s.t.turn} ${s.t.step}`);
  },
  'R4-211': () => {
    const s = new Stage('R4-211', [{ battlefield: ['Kolodin, Triumph Caster', ...n(4, 'Plains')], hand: ['Tune Up'], graveyard: ['Surgehacker Mech'] }, { battlefield: ['Lab Bear', 'Lab Elf'] }]);
    const me = s.findAny('Surgehacker Mech', 0, 'graveyard'), bear = bf(s, 'Lab Bear', 1), elf = bf(s, 'Lab Elf', 1);
    order(s);
    s.will(/target/i, pick(s, me), 0); s.will(/target/i, pick(s, bear), 0);
    s.put('Tune Up', 0, {}, { pay: n(4, 'Plains') }); s.resolveTop(); s.show('Tune Up resolved, triggers'); chars(s, me); s.settle(); s.show('triggers resolved'); chars(s, me); zone(s, 'graveyard', 1);
    s.will(/block with which/i, asked(s, () => [elf]), 1); s.will(/block with which/i, () => [], 1, true);
    s.will(/attack( \w+)? with which/i, () => [], 1, true);
    s.attack([me]); s.show('attacks'); s.note(`step ${s.t.step}`);
    if (s.t.step === 'declare_attackers' && !s.question) { s.note('Opp tries Lab Elf as the only blocker'); s.block([['Lab Elf', 'Surgehacker Mech']]); s.note(`after try: step ${s.t.step}; combat ${JSON.stringify(s.snap?.overlay.combat ?? null)}`); }
    if (s.t.step === 'declare_attackers') s.block([]);
    if (s.t.step !== 'main2') adv(s, 'main2'); s.settle(); s.show('after combat'); lives(s);
    s.to('next_turn'); s.note(`turn ${s.t.turn} ${s.t.step}`); s.to('next_turn'); s.note(`turn ${s.t.turn} ${s.t.step}`); s.show('turn 5'); chars(s, me);
    s.attack([me]); s.show('uncrewed attack'); if (s.t.step === 'declare_attackers') s.block([]); if (s.t.step !== 'main2') adv(s, 'main2'); s.settle(); s.show('end'); lives(s); chars(s, me);
  },
  'R4-212': () => {
    const s = new Stage('R4-212', [{ battlefield: ['Tribble Cluster', 'Tranquil Landscape', ...n(3, 'Plains')], hand: ['Balance of Terror'] }, { battlefield: ['Sol Ring'] }]);
    const tr = bf(s, 'Tribble Cluster'), tl = bf(s, 'Tranquil Landscape'), sol = bf(s, 'Sol Ring', 1);
    order(s); noattack(s, 0); noattack(s, 1); noblock(s, 1); noblock(s, 0);
    const st = () => { const b = bf(s, 'Balance of Terror'); s.note(`Balance of Terror ${b ? JSON.stringify(s.t.cards[b].counters) : 'not on the battlefield'}; tokens ${toks(s, 0).map((i) => s.name(i)).join(', ') || 'none'}`); chars(s, tr); };
    s.will(/target|destroy/i, pick(s, sol), 0);
    s.put('Balance of Terror', 0, {}, { pay: n(3, 'Plains') }); s.settle(); s.show('chapter I resolved'); zone(s, 'graveyard', 1);
    walk(s, 3, 'beginning_of_combat'); s.show('combat turn 3'); resolveStay(s); st();
    walk(s, 4, 'main1'); st();
    s.will(/target|exile/i, pick(s, tr), 0);
    walk(s, 5, 'main1'); s.show('turn 5 chapter II'); resolveStay(s); s.show('chapter II resolved'); st();
    walk(s, 5, 'beginning_of_combat'); resolveStay(s); st();
    walk(s, 5, 'end'); s.show('turn 5 end step'); resolveStay(s); s.show('turn 5 end resolved'); st();
    walk(s, 6, 'main1'); st();
    s.will(/target|exile/i, pick(s, tl), 0);
    walk(s, 7, 'main1'); s.show('turn 7 chapter III'); s.abilities('Tranquil Landscape'); s.use(tl, 0, 0, { hold: true }); s.show('Landscape tapped for C'); resolveStay(s); s.show('chapter III resolved'); st(); zone(s, 'graveyard'); zone(s, 'exile');
    walk(s, 7, 'beginning_of_combat'); s.show('turn 7 combat'); resolveStay(s); st();
    walk(s, 7, 'end'); s.show('turn 7 end step'); resolveStay(s); s.show('Landscape returned'); const l2 = bf(s, 'Tranquil Landscape'); chars(s, l2);
    s.will(/search/i, ['Forest'], 0);
    s.use(l2, idx(s, l2, /search/i), 0); resolveStay(s); s.show('end'); zone(s, 'graveyard'); for (const i of perms(s, 'Forest')) chars(s, i); st(); lives(s);
  },
  'R4-213': () => {
    const s = new Stage('R4-213', [{ battlefield: ['Mountain', 'Mountain', 'Forest', 'Forest'], hand: ['Minsc & Boo, Timeless Heroes'] }, {}]);
    order(s); noblock(s, 1); noattack(s, 1);
    const st = () => { const m = bf(s, 'Minsc & Boo, Timeless Heroes'); s.note(`Minsc ${JSON.stringify(s.t.cards[m]?.counters)}`); for (const b of perms(s, 'Boo')) chars(s, b); hands(s); lives(s); };
    s.will(/create a legendary/i, true, 0, true);
    s.put('Minsc & Boo, Timeless Heroes', 0, {}, { pay: ['Mountain', 'Mountain', 'Forest', 'Forest'] }); s.settle(); s.show('Boo made'); s.note('(upkeep of turn 5 below: with two Boos, one is offered under an internal id)');
    const mb = bf(s, 'Minsc & Boo, Timeless Heroes'), boo = bf(s, 'Boo');
    s.will(/put 3/i, pick(s, boo), 0);
    s.use(mb, idx(s, mb, /"loyalty","amount":1\}/), 0); s.settle(); s.show('+1 resolved'); st();
    s.attack([boo]); s.settle(); if (s.t.step !== 'main2') adv(s, 'main2'); s.settle(); s.show('after attack'); st();
    s.to('next_turn'); s.note(`turn ${s.t.turn} ${s.t.step}`);
    s.will(/attack( \w+)? with which/i, () => [], 0, true);
    s.will(/legend|keep/i, asked(s, (q) => q.kind === 'choose_objects' ? [boo] : Math.max(0, q.options.findIndex((o) => /4\/4|counter/i.test(o)))), 0, true);
    walk(s, 5, 'upkeep'); s.show('turn 5 upkeep'); resolveStay(s); s.show('upkeep trigger resolved'); st(); zone(s, 'graveyard'); zone(s, 'exile');
    walk(s, 5, 'main1'); down(s);
    s.will(/sacrifice/i, asked(s, () => [boo]), 0);
    s.will(/is it true that it is a Hamster/i, asked(s, () => true), 0);
    s.will(/target|damage/i, asked(s, (q) => ['p1']), 0);
    s.use(mb, idx(s, mb, /"loyalty","amount":-2\}/), 0); s.show('-2 activated'); st(); s.resolveTop(); s.show('-2 resolved, reflexive trigger'); st(); s.resolveTop(); s.show('reflexive resolved'); st(); zone(s, 'graveyard');
  },
  'R4-214': () => {
    const s = new Stage('R4-214', [{ battlefield: ['Klothys, God of Destiny', 'Forest', 'Forest'], hand: ['Lightning Bolt'] }, { graveyard: ['Forest', 'Lab Bear'] }]);
    const kl = bf(s, 'Klothys, God of Destiny'), gf = s.findAny('Forest', 1, 'graveyard'), gb = s.findAny('Lab Bear', 1, 'graveyard');
    order(s); noattack(s, 0); noattack(s, 1); noblock(s, 0); noblock(s, 1);
    s.will(/target|exile/i, pick(s, gf), 0);
    s.will(/add|mana|colou?r|\{R\}/i, asked(s, (q) => Math.max(0, q.options.findIndex((o) => /\{R\}|red/i.test(o)))), 0);
    walk(s, 4, 'main1'); s.show('turn 4'); lives(s);
    walk(s, 5, 'main1'); s.show('turn 5 trigger'); chars(s, kl); resolveStay(s); s.show('resolved'); lives(s); zone(s, 'exile', 1); s.note(`pool: ${JSON.stringify(s.snap?.pool)}`);
    s.will(/target/i, pick(s, 'p1'), 0);
    s.put('Lightning Bolt', 0, {}, { pay: [] }); s.show('Bolt cast'); resolveStay(s); s.show('Bolt resolved'); lives(s); s.note(`pool: ${JSON.stringify(s.snap?.pool)}`);
    down(s);
    walk(s, 6, 'main1'); lives(s);
    s.will(/target|exile/i, pick(s, gb), 0);
    walk(s, 7, 'main1'); s.show('turn 7 trigger'); resolveStay(s); s.show('resolved'); lives(s); zone(s, 'exile', 1); zone(s, 'graveyard', 1); s.note(`pool: ${JSON.stringify(s.snap?.pool)}`); chars(s, kl);
  },
  'R4-215': () => {
    const s = new Stage('R4-215', [{ battlefield: ['Nalfeshnee', 'Vorinclex, Monstrous Raider', 'Forest'], hand: ['Mosswort Bridge'], library: ['Geode Rager', 'Forest', 'Forest', 'Forest'] }, {}]);
    order(s); noblock(s, 1);
    s.will(/attack( \w+)? with which/i, () => [], 0);
    s.will(/exile|hideaway|Mosswort/i, asked(s, (q) => { const r = (q.among ?? q.cards).find((i) => s.label(i) === 'Geode Rager'); return q.kind === 'dig' ? { top: [r], away: q.cards.filter((i) => i !== r) } : [r]; }), 0);
    s.land('Mosswort Bridge'); s.settle(); s.show('Bridge and hideaway'); zone(s, 'exile'); const br = bf(s, 'Mosswort Bridge'), rg = s.findAny('Geode Rager', 0); s.note(`Rager in ${s.zoneOf(rg)}, face down ${s.t.cards[rg].faceDown}; library bottom: ${s.t.players[0].zones.library.slice(-4).map((i) => s.name(i)).join(', ')} (size ${s.t.players[0].zones.library.length})`);
    s.to('next_turn'); s.note(`turn ${s.t.turn} ${s.t.step}`); s.to('next_turn'); s.note(`turn ${s.t.turn} ${s.t.step}`); s.show('turn 5');
    s.abilities('Mosswort Bridge');
    s.will(/Mosswort|without paying|play/i, asked(s, (q) => q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : [rg]), 0, true);
    s.will(/copy|new targets/i, asked(s, () => false), 0, true);
    s.use(br, idx(s, br, /power|without/i), 0, { pay: ['Forest'] }); s.show('Bridge ability'); s.resolveTop(); s.show('ability resolved'); s.resolveTop(); s.show('Nalfeshnee trigger resolved'); s.resolveTop(); s.show('copy resolved'); for (const i of perms(s, 'Geode Rager')) chars(s, i); s.resolveTop(); s.show('original resolved'); s.settle(); for (const i of perms(s, 'Geode Rager')) chars(s, i);
    const tok = toks(s, 0).find((i) => s.name(i) === 'Geode Rager' || s.t.defs[s.t.cards[i].copyOf]?.name === 'Geode Rager');
    s.attack([tok]); s.show('attack'); if (s.t.step !== 'main2') adv(s, 'main2'); s.settle(); s.show('after combat'); lives(s);
    walk(s, 5, 'end'); s.show('end step'); resolveStay(s); s.show('end step resolved'); for (const i of perms(s, 'Geode Rager')) chars(s, i); zone(s, 'graveyard'); zone(s, 'exile');
  },
  'R4-216': () => {
    const s = new Stage('R4-216', [{ battlefield: n(9, 'Plains'), hand: ['Ajani, Nacatl Pariah', "White Sun's Twilight"] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Klothys, God of Destiny', 'Lab Relic'] }]);
    order(s);
    s.put('Ajani, Nacatl Pariah', 0, {}, { pay: ['Plains', 'Plains'] }); s.settle(); s.show('Ajani resolved'); const aj = bf(s, 'Ajani, Nacatl Pariah'); chars(s, bf(s, 'Klothys, God of Destiny', 3));
    s.will(/Ajani/i, asked(s, (q) => q.kind === 'may' ? true : 0), 0, true);
    s.put("White Sun's Twilight", 0, { x: 5 }, { pay: n(7, 'Plains') }); s.show('Twilight cast'); lives(s); s.resolveTop(); s.show('Twilight resolved, Ajani trigger'); lives(s); for (const i of toks(s, 0)) chars(s, i); s.settle(); s.show('end'); zone(s, 'graveyard'); zone(s, 'exile'); zone(s, 'graveyard', 1); zone(s, 'graveyard', 2);
  },
  'R4-217': () => {
    const s = new Stage('R4-217', [{ battlefield: ['The Guardian of Forever', 'Tribble Cluster', ...n(8, 'Plains')] }, {}, {}]);
    const g = bf(s, 'The Guardian of Forever'), tr = bf(s, 'Tribble Cluster');
    s.setup({ type: 'counter', seat: 0, iid: tr, kind: '+1/+1', delta: 2 });
    order(s); noattack(s, 0); noattack(s, 1); noattack(s, 2); noblock(s, 0); noblock(s, 1); noblock(s, 2);
    const st = () => { s.note(`Tribble tokens ${toks(s, 0).length}`); const c = bf(s, 'Tribble Cluster'); if (c) chars(s, c); else s.note(`Tribble Cluster in ${s.zoneOf(tr)}`); if (toks(s, 0)[0]) chars(s, toks(s, 0)[0]); };
    s.abilities('The Guardian of Forever');
    s.will(/sacrifice/i, asked(s, () => [tr]), 0);
    s.use(g, idx(s, g, /sacrifice/i), 0, { pay: n(4, 'Plains') }); s.note('(if no sacrifice question appears above, the engine took the only legal creature itself)'); s.show('Guardian activated'); st(); s.settle(); s.show('resolved'); st();
    walk(s, 3, 'end'); s.show('turn 3 end step'); resolveStay(s); s.show('return resolved'); st();
    walk(s, 4, 'end'); st(); give(s, 0);
    const tok = toks(s, 0)[0]; s.note('the line: try first to sacrifice a Tribble token; this needs a sacrifice question offering it');
    s.will(/sacrifice/i, asked(s, () => ({ raw: null })), 0);
    s.rules[s.rules.length - 1].say = asked(s, () => { s.note('tries a Tribble token'); return [tok]; });
    s.will(/sacrifice/i, asked(s, () => [bf(s, 'Tribble Cluster')]), 0);
    s.use(g, idx(s, g, /sacrifice/i), 0, { pay: n(4, 'Plains') }); s.note('(no sacrifice question above means a token could not be tried: the only nontoken other creature was taken without asking)'); s.show('activated in Opp end step'); resolveStay(s); s.show('resolved'); st(); zone(s, 'exile'); zone(s, 'graveyard');
    walk(s, 5, 'main1'); st();
    walk(s, 5, 'end'); s.show('turn 5 end step'); resolveStay(s); s.show('turn 5 end resolved'); st();
  },
  'R4-218': () => {
    const s = new Stage('R4-218', [{ battlefield: ['Ghostly Pilferer', 'Island', 'Island'], hand: ['Lab Bear', 'Forest'] }, { battlefield: ['Lab Elf', 'Mountain', 'Plains'], command: ['Kolodin, Triumph Caster'] }]);
    const gp = bf(s, 'Ghostly Pilferer'), elf = bf(s, 'Lab Elf', 1);
    order(s); noattack(s, 1);
    s.abilities('Ghostly Pilferer');
    s.attack([gp]); s.show('attack'); s.note(`step ${s.t.step}; asked ${s.question?.text ?? '-'}`);
    s.will(/discard/i, asked(s, (q) => [q.among.find((i) => s.label(i) === 'Lab Bear')]), 0);
    s.use(gp, idx(s, gp, /discard/i), 0); resolveStay(s); s.show('discard ability resolved'); chars(s, gp);
    down(s); s.note('Opp tries to block with Lab Elf'); s.block([['Lab Elf', 'Ghostly Pilferer']]); s.note(`after try: step ${s.t.step}; combat ${JSON.stringify(s.snap?.overlay.combat ?? null)}`);
    if (s.t.step === 'declare_attackers') s.block([]);
    if (s.t.step !== 'main2') adv(s, 'main2'); s.settle(); s.show('after combat'); lives(s);
    s.to('next_turn'); s.note(`turn ${s.t.turn} ${s.t.step}`); hands(s);
    s.put('Kolodin, Triumph Caster', 1, {}, { from: 'command', pay: ['Mountain', 'Plains'] }); s.show('Kolodin cast'); hands(s); s.resolveTop(); s.show('draw resolved'); hands(s); s.settle(); s.show('Kolodin resolved'); hands(s);
    s.will(/pay/i, asked(s, (q) => ({ sources: s.sources(['Island', 'Island'], 0).map((x) => ({ iid: x.iid, index: x.index })) })), 0, true);
    walk(s, 5, 'upkeep'); s.show('turn 5 upkeep, trigger'); hands(s); resolveStay(s); s.show('untap trigger resolved'); hands(s);
    walk(s, 5, 'main1'); s.show('main 1'); hands(s); lives(s); zone(s, 'graveyard');
  },
  'R4-219': () => {
    const s = new Stage('R4-219', [{ battlefield: ['Lab Dragon', ...n(5, 'Mountain'), 'Forest', 'Forest'], hand: ['Dragonhawk, Fate\'s Tempest'], graveyard: ['Lightning Bolt'], library: ['Regrowth', 'Lab Bear'] }, {}]);
    const bolt = s.findAny('Lightning Bolt', 0, 'graveyard'), rg = s.findAny('Regrowth', 0, 'library'), lb = s.findAny('Lab Bear', 0, 'library');
    order(s); noblock(s, 1); noattack(s, 1);
    const ex = () => { zone(s, 'exile'); zone(s, 'hand'); lives(s); s.note(`may play: ${JSON.stringify(s.snap?.overlay.mayPlay ?? []).slice(0, 500)}`); };
    s.put("Dragonhawk, Fate's Tempest", 0, {}, { pay: n(5, 'Mountain') }); s.settle(); s.show('Dragonhawk and trigger resolved'); ex();
    s.will(/target/i, pick(s, bolt), 0);
    s.put(rg, 0, {}, { from: 'exile', pay: ['Forest', 'Forest'] }); s.settle(); s.show('Regrowth resolved'); zone(s, 'graveyard'); ex();
    s.will(/attack( \w+)? with which/i, () => [], 0);
    walk(s, 3, 'end'); s.show('turn 3 end step'); resolveStay(s); s.show('end step resolved'); ex();
    walk(s, 4, 'main1'); ex();
    walk(s, 5, 'main1'); down(s); s.show('turn 5'); ex();
    s.attack([bf(s, "Dragonhawk, Fate's Tempest")]); s.show('attack trigger'); s.settle(); s.show('attack trigger resolved'); ex();
    if (s.t.step !== 'main2') adv(s, 'main2'); s.settle(); s.show('main 2'); ex();
    const fx = s.t.players[0].zones.exile.filter((i) => s.name(i) === 'Forest'); s.note('play one exiled Forest'); s.land(fx[0]); s.settle(); s.show('land played'); ex();
    s.note('try to cast the exiled Lab Bear (no card allows it: if the engine offers to do it by hand, the answer is no)'); s.will(/does a card or effect let you/i, false, 0); s.put(lb, 0, {}, { from: 'exile', pay: ['Forest', 'Forest'] }); ex();
    walk(s, 5, 'end'); s.show('turn 5 end step'); resolveStay(s); s.show('end step resolved'); ex();
  },
  'R4-220': () => {
    const s = new Stage('R4-220', [{ battlefield: n(10, 'Forest'), hand: ['Guildless Commons', 'Badgermole', 'Earth Rumble'] }, { battlefield: ['Lab Dragon'] }]);
    const dr = bf(s, 'Lab Dragon', 1), gc = s.findAny('Guildless Commons', 0, 'hand');
    order(s); noattack(s, 0); noattack(s, 1);
    const st = () => { chars(s, gc); if (s.zoneOf(dr) === 'battlefield') chars(s, dr); else s.note(`Lab Dragon in ${s.zoneOf(dr)}`); s.note(`Forests on battlefield ${perms(s, 'Forest').length} (tapped ${perms(s, 'Forest').filter((i) => s.t.cards[i].tapped).length}); hand ${s.t.players[0].zones.hand.map((i) => s.name(i)).join(', ')}`); };
    s.will(/return/i, asked(s, (q) => [q.among.find((i) => s.label(i) === 'Forest' && !s.t.cards[i].tapped)]), 0);
    s.land('Guildless Commons'); s.settle(); s.show('Commons played'); st();
    s.will(/earthbend|target/i, asked(s, () => [gc]), 0);
    s.put('Badgermole', 0, {}, { pay: n(5, 'Forest') }); s.settle(); s.show('Badgermole and earthbend resolved'); st();
    s.will(/Earth Rumble.*earthbend|earthbend 2 on target land/i, asked(s, () => [gc]), 0);
    s.will(/fight/i, asked(s, (q) => [q.among.includes(gc) ? gc : dr]), 0); s.will(/fight/i, asked(s, (q) => [q.among.includes(dr) ? dr : gc]), 0);
    s.will(/return/i, asked(s, (q) => [q.among.find((i) => s.label(i) === 'Forest' && s.t.cards[i].tapped)]), 0);
    s.put('Earth Rumble', 0, {}, { pay: n(4, 'Forest') }); s.show('Earth Rumble cast'); s.resolveTop(); s.show('Rumble resolved, fight trigger'); st(); s.resolveTop(); s.show('fight resolved, return triggers'); st(); s.settle(); s.show('end'); st(); zone(s, 'graveyard'); zone(s, 'graveyard', 1); zone(s, 'exile');
  },
};
play(scenes);
