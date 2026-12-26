// @ts-nocheck
// a transcript script, run with tsx
import { Stage, play } from '../stage';
import { withAllGranted } from '../../../engine/keywordAbilities';
import { altCosts } from '../../../engine/altCosts';

const n = (k: number, c: string) => Array(k).fill(c) as string[];
const lives = (s: Stage) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}${p.lost ? ' (lost)' : ''}`).join(', ')}`);
const bf = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.find((i) => s.name(i) === name || s.name(i).split(' // ').includes(name));
const perms = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.filter((i) => s.name(i) === name);
const zone = (s: Stage, z: string, seat = 0) => s.note(`${s.t.players[seat].name} ${z}: ${s.t.players[seat].zones[z].map((i) => s.name(i)).join(', ') || 'empty'}`);
const chars = (s: Stage, iid: string) => {
  if (!iid || !s.zoneOf(iid)) { s.note('(not there)'); return; }
  const card = s.t.cards[iid];
  if (s.zoneOf(iid) !== 'battlefield') { s.note(`${s.name(iid)} is in ${s.zoneOf(iid)} counters ${JSON.stringify(card.counters)}`); return; }
  s.note(`${s.name(iid)}${card.copyOf ? ` (copy of ${s.t.defs[card.copyOf]?.name})` : ''}${card.isToken ? ' token' : ''}: ${JSON.stringify(s.chars(iid))} counters ${JSON.stringify(card.counters)}${card.tapped ? ' TAPPED' : ' untapped'}${card.faceDown ? ' FACE DOWN' : ''}${card.faceIndex ? ` face ${card.faceIndex}` : ''} damage ${s.snap?.overlay.damage?.[iid] ?? 0} controller ${s.t.players[card.controller].name}${card.attachedTo ? ` attached to ${s.name(card.attachedTo)}` : ''}`);
};
const each = (s: Stage, seat = 0) => { for (const i of s.t.players[seat].zones.battlefield) if (!/^(Forest|Island|Swamp|Mountain|Plains)$/.test(s.name(i))) chars(s, i); };
const hold = (s: Stage, seat = 1) => s.act({ kind: 'hold', seat, mode: 'all' }, 'raises a hand (hold all)');
/** Get priority to this seat. */
const give = (s: Stage, seat = 1) => { for (let i = 0; i < 4 && s.snap?.stack.priority !== seat; i++) { hold(s, seat); s.pass(); } hold(s, seat); s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`); };
const order = (s: Stage, ...res: RegExp[]) => s.will(/order your/i, (q: any) => { const rank = (l: string) => { const k = res.findIndex((r) => r.test(l)); return k < 0 ? res.length : k; }; return [...q.items].sort((a: any, b: any) => rank(a.label) - rank(b.label)).map((i: any) => i.id); }, undefined, true);
const pick = (s: Stage, ...names: string[]) => (q) => { s.note(`offered: ${(q.among ?? []).map((i) => `${s.label(i)}`).join(', ')}`); const used = new Set(); return names.map((nm) => { const got = q.among.find((i) => !used.has(i) && (i === nm || s.label(i) === nm)); if (!got) s.note(`SCRIPT? ${s.label(nm)} not offered`); used.add(got); return got; }).filter(Boolean); };
const asked = (s: Stage, fn: (q: any) => any) => (q: any) => { const opts = q.options ?? (q.among ?? q.cards ?? []).map((i: string) => s.label(i)); s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify(opts)}`); return fn(q); };
const adv = (s: Stage, until: string) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until }, `goes to ${until}`); s.replies(); s.note(`now turn ${s.t.turn} ${s.t.step}, active ${s.t.players[s.t.activeSeat].name}`); return s; };
const noblock = (s: Stage, seat = 1) => s.will(/block/i, () => [], seat, true);
const walk = (s: Stage, until: string, max = 60) => { for (let i = 0; i < max && s.t.step !== until && !s.crashed; i++) { if (s.snap?.pending) { s.replies(); continue; } for (const p of s.t.players) if (!p.lost) s.act({ kind: 'hold', seat: p.seat, mode: 'all' }, 'raises a hand'); const pr = s.snap?.stack.priority; if (pr === null || pr === undefined) { adv(s, until); continue; } s.act({ kind: 'pass', seat: pr }, 'pass'); } for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, on: false }, 'lowers the hand'); s.note(`walked to: turn ${s.t.turn} ${s.t.step}`); return s; };
const goTurn = (s: Stage, t: number, step: string) => { for (let i = 0; i < 60 && !(s.t.turn === t && s.t.step === step) && !s.crashed; i++) { if (s.snap?.pending) { s.replies(); continue; } const was = `${s.t.turn} ${s.t.step}`, pr = s.snap?.stack.priority; if (pr !== null && pr !== undefined && pr !== s.t.activeSeat) { s.act({ kind: 'pass', seat: pr }, 'pass'); continue; } s.act({ kind: 'advance', seat: s.t.activeSeat, until: s.t.turn === t ? step : 'next_turn' }, 'goes on'); if (`${s.t.turn} ${s.t.step}` === was && !s.snap?.pending && pr !== null && pr !== undefined) s.act({ kind: 'pass', seat: pr }, 'pass'); } s.note(`turn ${s.t.turn} ${s.t.step} active ${s.t.players[s.t.activeSeat].name}`); return s; };
const resolveStay = (s: Stage) => { const top = s.snap?.stack.items.at(-1)?.id; for (let i = 0; i < 12 && top && s.snap?.stack.items.some((x) => x.id === top) && !s.crashed; i++) { if (s.snap.pending) { s.replies(); continue; } for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, mode: 'all' }, 'raises a hand'); const pr = s.snap?.stack.priority; if (pr === null || pr === undefined) break; s.act({ kind: 'pass', seat: pr }, 'pass'); } s.replies(); return s; };
const granted = (s: Stage, iid: string) => { const b = withAllGranted({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, iid, s.behaviourOf(s.t.cards[iid].copyOf ?? s.t.cards[iid].defId)); const f = b?.faces[s.t.cards[iid].faceIndex ?? 0]?.abilities ?? []; f.forEach((a, i) => s.note(`${s.name(iid)} ability ${i}: ${JSON.stringify(a).slice(0, 200)}`)); return f; };
const apply616 = (s: Stage) => { s.will(/^Combat damage/, 'Deal combat damage', undefined, true); s.will(/which.*apply|apply first|616/i, asked(s, () => 0), undefined, true); };
/** Answer a "which replacement first" question with the one matching. */
const first = (s: Stage, re: RegExp) => asked(s, (q) => q.kind === 'order_items' ? [...q.items].sort((a: any, b: any) => (re.test(a.label) ? -1 : re.test(b.label) ? 1 : 0)).map((i: any) => i.id) : Math.max(0, (q.options ?? []).findIndex((o: string) => re.test(o))));

const low = (s: Stage) => { for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, on: false }, 'lowers the hand'); };
const alts = (s: Stage, name: string, seat = 0) => { const iid = s.findAny(name, seat); const a = altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, seat, iid); s.note(`alternative ways offered for ${name}: ${a.map((x) => `[${x.alt}] ${x.label}`).join('; ') || 'none'}`); return a; };
const poison = (s: Stage) => s.note(`pool: ${JSON.stringify(s.snap?.pool ?? {})} tied: ${JSON.stringify(s.snap?.tied ?? {})}`);
const tg = (s: Stage, seat: number, ...names: string[]) => s.will(/target|choose/i, asked(s, pick(s, ...names)), seat);
play({
  'R4-166': () => {
    const s = new Stage('R4-166', [{ battlefield: ['Plains', 'Island', 'Swamp', 'Mountain', ...n(6, 'Forest')], command: ['Esika, God of the Tree // The Prismatic Bridge'] }, { battlefield: ['Island', 'Island'], hand: ['Mana Drain'] }]);
    const es = s.findAny('Esika, God of the Tree', 0);
    order(s); apply616(s);
    s.will(/command zone/i, asked(s, () => true), 0, true);
    s.put(es, 0, { face: 1 }, { from: 'command', pay: ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'] }); s.show('Bridge cast');
    give(s, 1);
    s.will(/target/i, asked(s, (q) => [q.among[0]]), 1);
    s.put('Mana Drain', 1, {}, { pay: ['Island', 'Island'] }); s.show('Drain cast'); s.settle(); s.show('Drain resolved'); zone(s, 'graveyard'); zone(s, 'command'); zone(s, 'battlefield'); poison(s); s.note(`step ${s.t.step}`);
    low(s);
    const c = s.cost(es, 0, {}); s.note(`front face cost now: ${c?.lines.join(' | ')} total ${c?.total}`);
    s.put(es, 0, {}, { from: 'command', pay: n(5, 'Forest') }); s.show('Esika cast'); s.settle(); s.show('Esika resolved'); chars(s, es); poison(s);
    low(s);
    adv(s, 'beginning_of_combat'); s.show('combat'); poison(s);
    adv(s, 'main2'); s.show('your main 2'); poison(s);
    low(s);
    s.act({ kind: 'advance', seat: 0, until: 'next_turn' }, 'ends the turn'); s.replies(); s.show('after ending the turn'); poison(s);
    for (let i = 0; i < 4 && s.t.step !== 'main1' && !s.snap?.stack.items.length; i++) { s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'main1' }, 'goes to main1'); s.replies(); }
    s.note(`turn ${s.t.turn} ${s.t.step} active ${s.t.players[s.t.activeSeat].name}`); s.show('Opp main 1, as it starts'); poison(s);
    s.settle(); s.show('after resolving'); poison(s); s.note(`step ${s.t.step}`);
  },
  'R4-167': () => {
    const s = new Stage('R4-167', [{ battlefield: ['Mondrak, Glory Dominus', 'Lab Relic', 'Lab Bear', 'Lab Elf', ...n(3, 'Swamp')], hand: ['Deadly Dispute'] }, { battlefield: ['Swamp', 'Mountain'], hand: ['Terminate'] }]);
    const mo = bf(s, 'Mondrak, Glory Dominus'), rel = bf(s, 'Lab Relic'), be = bf(s, 'Lab Bear'), el = bf(s, 'Lab Elf');
    order(s); apply616(s);
    s.will(/sacrifice/i, asked(s, pick(s, rel)), 0);
    s.put('Deadly Dispute', 0, {}, { pay: ['Swamp', 'Swamp'] }); s.show('Dispute cast');
    give(s, 1);
    s.will(/target/i, asked(s, () => [mo]), 1);
    s.put('Terminate', 1, {}, { pay: ['Swamp', 'Mountain'] }); s.show('Terminate cast');
    give(s, 0);
    s.will(/pay 2 life/i, asked(s, () => true), 0, true);
    s.will(/sacrifice/i, asked(s, pick(s, be, el)), 0);
    s.use(mo, 1, 0, { pay: ['Swamp'] }); s.show('Mondrak activated'); lives(s); zone(s, 'graveyard');
    resolveStay(s); s.show('ability resolved'); chars(s, mo);
    resolveStay(s); s.show('Terminate resolved'); chars(s, mo);
    resolveStay(s); s.show('Dispute resolved'); zone(s, 'hand'); lives(s); zone(s, 'graveyard'); each(s);
  },
  'R4-168': () => {
    const s = new Stage('R4-168', [{ battlefield: ['Lab Bear', ...n(4, 'Mountain'), 'Plains', 'Mountain'], hand: ['Spiteful Banditry', 'Path to Exile', 'Lightning Bolt'] }, { battlefield: ['Lab Bear', 'Lab Elf', 'Lab Elf', 'Lab Dragon'] }]);
    const mine = bf(s, 'Lab Bear'), ob = bf(s, 'Lab Bear', 1), dr = bf(s, 'Lab Dragon', 1);
    order(s); apply616(s);
    s.put('Spiteful Banditry', 0, { x: 2 }, { pay: n(4, 'Mountain') }); s.resolveTop(); s.show('Banditry resolved, ETB trigger');
    s.will(/target/i, asked(s, () => [ob]), 0);
    s.will(/search|basic land/i, asked(s, (q) => q.kind === 'search' ? [q.among[0]] : true), 1, true);
    s.put('Path to Exile', 0, {}, { pay: ['Plains'] }); resolveStay(s); s.show('Path resolved'); zone(s, 'exile', 1); s.note(`Opp battlefield: ${s.t.players[1].zones.battlefield.map((i) => `${s.name(i)}${s.t.cards[i].tapped ? ' (T)' : ''}`).join(', ')}`);
    resolveStay(s); s.show('ETB resolved'); chars(s, dr); zone(s, 'graveyard'); zone(s, 'graveyard', 1);
    s.settle(); s.show('death triggers resolved'); s.note(`Treasures: ${perms(s, 'Treasure').length}`);
    s.will(/target/i, asked(s, () => [dr]), 0);
    s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); resolveStay(s); s.show('Bolt resolved'); chars(s, dr); s.settle(); s.show('end'); s.note(`Treasures: ${perms(s, 'Treasure').length}`);
  },
  'R4-169': () => {
    const s = new Stage('R4-169', [{ battlefield: ['Aerid Konstrari', 'Lab Relic', ...n(8, 'Forest')], hand: ['Heroic Intervention'] }, { battlefield: ['Plains', 'Plains', 'Plains', 'Forest'], hand: ['Generous Gift', "Nature's Claim"] }]);
    const ae = bf(s, 'Aerid Konstrari'), rel = bf(s, 'Lab Relic');
    order(s); apply616(s);
    s.use(ae, 2, 0, { pay: n(6, 'Forest') }); s.show('Aerid ability activated');
    give(s, 1);
    s.will(/target/i, asked(s, () => [ae]), 1);
    s.put('Generous Gift', 1, {}, { pay: n(3, 'Plains') }); s.show('Gift cast');
    give(s, 0);
    s.put('Heroic Intervention', 0, {}, { pay: n(2, 'Forest') }); resolveStay(s); s.show('HI resolved'); chars(s, ae);
    resolveStay(s); s.show('Gift resolved'); zone(s, 'graveyard', 1); s.note(`Elephants: ${perms(s, 'Elephant').length + perms(s, 'Elephant', 1).length}`);
    resolveStay(s); s.show('Aerid ability resolved'); chars(s, ae); const hw = bf(s, 'Heartwood'); chars(s, hw); chars(s, rel); lives(s);
    give(s, 1); s.note(`step ${s.t.step}`);
    s.will(/target/i, asked(s, () => [hw]), 1);
    s.put("Nature's Claim", 1, {}, { pay: ['Forest'] }); s.show('Claim cast'); s.settle(); s.show('Claim resolved'); lives(s); chars(s, ae); zone(s, 'graveyard');
  },
  'R4-170': () => {
    const s = new Stage('R4-170', [{ battlefield: ['Olivia, Opulent Outlaw', 'Slither Blade', 'Lab Bear', ...n(3, 'Swamp')] }, {}, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }]);
    const ol = bf(s, 'Olivia, Opulent Outlaw'), sb = bf(s, 'Slither Blade'), be = bf(s, 'Lab Bear');
    order(s); apply616(s); noblock(s, 1); noblock(s, 2);
    chars(s, ol); chars(s, sb);
    s.attack([[ol, 1], [sb, 2]]); s.show('attack');
    walk(s, 'main2'); s.show('after combat'); lives(s); s.note(`Treasures: ${perms(s, 'Treasure').length}; step ${s.t.step}`);
    s.will(/sacrifice/i, asked(s, (q) => q.among.slice(0, 2)), 0);
    s.use(ol, 3, 0, { pay: n(3, 'Swamp') }); s.show('ability activated'); s.note(`Treasures: ${perms(s, 'Treasure').length}`);
    give(s, 2);
    s.will(/target/i, asked(s, () => [ol]), 2);
    s.put('Swords to Plowshares', 2, {}, { pay: ['Plains'] }); resolveStay(s); s.show('Swords resolved'); lives(s); zone(s, 'exile');
    s.settle(); s.show('ability resolved'); chars(s, sb); chars(s, be); lives(s); s.note(`Treasures: ${perms(s, 'Treasure').length}`);
  },
  'R4-171': () => {
    const s = new Stage('R4-171', [{ battlefield: ['Tyvar the Bellicose', 'Ozolith, the Shattered Spire', 'Llanowar Elves', ...n(3, 'Forest')], hand: ['Heroic Intervention'] }, { battlefield: ['Swamp', 'Mountain'], hand: ['Terminate'] }]);
    const ty = bf(s, 'Tyvar the Bellicose'), oz = bf(s, 'Ozolith, the Shattered Spire'), el = bf(s, 'Llanowar Elves');
    order(s); apply616(s);
    chars(s, el);
    s.will(/target/i, asked(s, () => [el]), 0);
    s.use(oz, 1, 0, { pay: n(2, 'Forest') }); s.show('Ozolith activated');
    give(s, 1);
    s.will(/target/i, asked(s, () => [el]), 1);
    s.put('Terminate', 1, {}, { pay: ['Swamp', 'Mountain'] }); s.show('Terminate cast');
    give(s, 0);
    s.put('Heroic Intervention', 0, {}, { pay: ['Llanowar Elves', 'Forest'] }); s.show('HI cast'); chars(s, el);
    resolveStay(s); s.show('top item resolved'); chars(s, el);
    resolveStay(s); s.show('next resolved'); chars(s, el);
    resolveStay(s); s.show('next resolved'); chars(s, el); zone(s, 'graveyard', 1);
    s.settle(); s.show('end'); chars(s, el);
  },
  'R4-172': () => {
    const s = new Stage('R4-172', [{ battlefield: ['Mountain', 'Plains', 'Swamp', 'Forest'], command: ['Kaalia of the Vast'], hand: ['Deadly Rollick'] }, { battlefield: ['Dragon Tempest', 'Lab Dragon', ...n(7, 'Mountain')], hand: ['Balefire Dragon'] }]);
    const ka = s.findAny('Kaalia of the Vast', 0), ld = bf(s, 'Lab Dragon', 1);
    order(s, /damage/i, /haste/i); apply616(s); noblock(s, 1);
    s.will(/attack with/i, () => [], 0, true); s.will(/attack with/i, () => [], 1, true);
    s.put(ka, 0, {}, { from: 'command', pay: ['Mountain', 'Plains', 'Swamp', 'Forest'] }); s.settle(); s.show('Kaalia resolved'); chars(s, ka);
    low(s); goTurn(s, 4, 'main1'); s.show('Opp turn 4 main 1');
    s.will(/target/i, asked(s, () => [ka]), 1);
    s.put('Balefire Dragon', 1, {}, { pay: n(7, 'Mountain') }); s.resolveTop(); s.show('Balefire resolved, Tempest triggers'); const ba = bf(s, 'Balefire Dragon', 1);
    give(s, 0); s.show('you have priority');
    alts(s, 'Deadly Rollick');
    s.will(/target/i, asked(s, () => [ba]), 0);
    s.put('Deadly Rollick', 0, { alt: 'other' }, { pay: [] }); s.show('Rollick cast'); resolveStay(s); s.show('Rollick resolved'); zone(s, 'exile', 1);
    resolveStay(s); s.show('next trigger resolved'); chars(s, ka);
    resolveStay(s); s.show('last trigger resolved'); chars(s, ka); chars(s, ld);
  },
  'R4-173': () => {
    const s = new Stage('R4-173', [{ battlefield: ['Dragon Tempest', ...n(4, 'Mountain'), ...n(3, 'Plains'), ...n(3, 'Swamp')], command: ['Kaalia of the Vast'], hand: ['Drakuseth, Maw of Flames'] }, { battlefield: ['Plains'], hand: ['Path to Exile'] }]);
    const ka = s.findAny('Kaalia of the Vast', 0), dk = s.findAny('Drakuseth, Maw of Flames', 0);
    order(s); apply616(s); noblock(s, 1);
    s.put(ka, 0, {}, { from: 'command', pay: ['Mountain', 'Mountain', 'Plains', 'Swamp'] }); s.settle(); s.show('Kaalia resolved'); chars(s, ka);
    s.attack([ka], 1); s.show('attack trigger');
    give(s, 1);
    s.will(/target/i, asked(s, () => [ka]), 1);
    s.will(/search|basic land/i, asked(s, (q) => q.kind === 'search' ? [q.among[0]] : true), 0, true);
    s.will(/search|basic land/i, asked(s, () => false), 1, true);
    s.will(/command zone/i, asked(s, () => true), 0, true);
    s.put('Path to Exile', 1, {}, { pay: ['Plains'] }); resolveStay(s); s.show('Path resolved'); zone(s, 'exile'); zone(s, 'command'); s.note(`your Forests on battlefield: ${perms(s, 'Forest').map((i) => (s.t.cards[i].tapped ? 'tapped' : 'untapped')).join(', ')}`);
    s.will(/onto the battlefield|put/i, asked(s, (q) => q.kind === 'may' ? true : [dk]), 0);
    s.will(/onto the battlefield/i, asked(s, () => [dk]), 0);
    s.will(/damage|any target|Dragon Tempest/i, asked(s, () => ['p1']), 0, true);
    resolveStay(s); s.show('Kaalia trigger resolved'); chars(s, dk); s.note(`combat ${JSON.stringify(s.snap?.overlay.combat ?? null)}`);
    s.settle(); s.show('Tempest triggers resolved'); lives(s);
    walk(s, 'main2'); s.show('main 2'); lives(s); s.note(`step ${s.t.step}`);
    const c = s.cost(ka, 0, {}); s.note(`Kaalia cost now: ${c?.lines.join(' | ')} total ${c?.total}`);
    s.put(ka, 0, {}, { from: 'command', pay: ['Mountain', 'Mountain', 'Plains', 'Plains', 'Swamp', 'Swamp'] }); s.settle(); s.show('Kaalia cast again'); chars(s, ka);
  },
  'R4-174': () => {
    const s = new Stage('R4-174', [{ battlefield: [...n(6, 'Forest'), ...n(3, 'Mountain')], hand: ['Solid Ground', "Worldsoul's Rage", 'Forest', 'Plains'], graveyard: ['Mountain', 'Swamp'] }, { battlefield: ['Swamp', 'Mountain'], hand: ['Terminate'] }]);
    const a = perms(s, 'Forest')[5], hf = s.findAny('Forest', 0, 'hand'), gm = s.findAny('Mountain', 0, 'graveyard');
    order(s); apply616(s);
    s.will(/target|earthbend/i, asked(s, () => [a]), 0);
    s.put('Solid Ground', 0, {}, { pay: n(4, 'Forest') }); resolveStay(s); s.show('Solid Ground resolved, trigger'); resolveStay(s); s.show('earthbend resolved'); chars(s, a);
    s.will(/target/i, asked(s, () => ['p1']), 0);
    s.put("Worldsoul's Rage", 0, { x: 2 }, { pay: [...n(3, 'Mountain'), 'Forest'] }); s.show('Rage cast'); chars(s, a);
    give(s, 1);
    s.will(/target/i, asked(s, () => [a]), 1);
    s.put('Terminate', 1, {}, { pay: ['Swamp', 'Mountain'] }); s.show('Terminate cast');
    resolveStay(s); s.show('Terminate resolved'); zone(s, 'graveyard'); resolveStay(s); s.show('return trigger resolved'); chars(s, a);
    s.will(/land/i, asked(s, (q) => q.kind === 'may' ? true : [gm, hf].filter((i) => q.among.includes(i)).slice(0, q.max)), 0, true);
    s.settle(); s.show('Rage resolved'); lives(s); for (const i of s.t.players[0].zones.battlefield) if (/Forest|Mountain/.test(s.name(i)) && (i === a || i === hf || i === gm)) chars(s, i);
    low(s);
    s.land('Plains'); s.show('Plains played'); const lands = s.t.players[0].zones.battlefield.filter((i) => /Land/.test(s.chars(i)?.typeLine ?? '')); s.note(`lands you control: ${lands.length}`); chars(s, bf(s, 'Plains')); zone(s, 'graveyard');
  },
  'R4-175': () => {
    const s = new Stage('R4-175', [{ battlefield: ['Eladamri, Korvecdal', 'Kodama of the West Tree', 'Lab Bear', 'Lab Elf', 'Lab Elf', 'Forest'], library: ['Beorn the Fierce'] }, { battlefield: ['Lab Elf'] }]);
    const el = bf(s, 'Eladamri, Korvecdal'), ko = bf(s, 'Kodama of the West Tree'), be = bf(s, 'Lab Bear'), [ea, eb] = perms(s, 'Lab Elf'), oe = bf(s, 'Lab Elf', 1), bo = s.findAny('Beorn the Fierce', 0, 'library');
    order(s); apply616(s);
    s.will(/tap/i, asked(s, () => [ko, eb]), 0);
    s.use(el, 2, 0, { pay: ['Forest'] }); s.show('Eladamri activated');
    s.will(/reveal|which|choose|card/i, asked(s, (q) => q.kind === 'may' ? true : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /top|library/i.test(o))) : [bo]), 0, true);
    s.settle(); s.show('ability resolved'); chars(s, bf(s, 'Beorn the Fierce')); s.note(`cast this turn? step ${s.t.step}`);
    const lib0 = s.t.players[0].zones.library.length;
    s.rules = s.rules.filter((r) => !/reveal/.test(String(r.when)));
    s.will(/order your/i, (q) => q.items.map((i) => i.id), 0, true);
    s.will(/target/i, asked(s, () => [ea]), 0);
    low(s); adv(s, 'beginning_of_combat'); s.show('beginning of combat'); resolveStay(s); s.show('Beorn trigger resolved'); chars(s, ea); chars(s, be); zone(s, 'hand'); s.note(`cards drawn: ${lib0 - s.t.players[0].zones.library.length}`);
    s.will(/divide|assign/i, asked(s, (q) => q.kind === 'divide' ? q.parts.map((p) => (/Lab Elf/.test(p.label) ? 1 : 2)) : 0), 0, true);
    s.will(/block with which/i, asked(s, () => [oe]), 1);
    s.will(/blocks which/i, asked(s, (q) => q.options.findIndex((o) => /Elf/.test(o))), 1);
    s.will(/search|basic land|Kodama/i, asked(s, (q) => q.kind === 'search' ? [q.among[0]] : true), 0, true);
    low(s); s.attack([be, ea]); s.show('attack'); chars(s, ea);
    walk(s, 'main2'); s.show('after combat'); lives(s); chars(s, ea); chars(s, be); zone(s, 'graveyard', 1); s.note(`cards drawn total: ${lib0 - s.t.players[0].zones.library.length}`); s.note(`your Forests: ${perms(s, 'Forest').map((i) => (s.t.cards[i].tapped ? 'tapped' : 'untapped')).join(', ')}`);
  },
  'R4-176': () => {
    const s = new Stage('R4-176', [{ battlefield: ['Plains'], hand: ['Path to Exile'] }, { battlefield: ['Ilharg, the Raze-Boar'] }]);
    const il = bf(s, 'Ilharg, the Raze-Boar', 1);
    order(s); apply616(s);
    const top = () => s.note(`Opp library top 4: ${s.t.players[1].zones.library.slice(0, 4).map((i) => s.name(i)).join(', ')} (size ${s.t.players[1].zones.library.length})`);
    top();
    s.will(/target/i, asked(s, () => [il]), 0);
    s.will(/search|basic land/i, asked(s, (q) => q.kind === 'search' ? [q.among[0]] : true), 1, true);
    s.will(/Ilharg.*(library|third)|third from the top/i, asked(s, () => true), 1, true);
    s.put('Path to Exile', 0, {}, { pay: ['Plains'] }); resolveStay(s); s.show('Path resolved'); zone(s, 'exile', 1); top();
    s.settle(); s.show('trigger resolved'); top(); zone(s, 'exile', 1); zone(s, 'graveyard', 1); zone(s, 'graveyard'); zone(s, 'hand', 1); s.note(`Ilharg is in ${s.zoneOf(il)}, position from top ${s.t.players[1].zones.library.indexOf(il) + 1}`);
  },
  'R4-177': () => {
    const s = new Stage('R4-177', [{ battlefield: ['Lab Bear', ...n(6, 'Swamp')], hand: ['Fury', 'Lightning Bolt', 'The Rise of Sozin // Fire Lord Sozin'] }, { battlefield: ['Unstoppable Slasher'] }, { battlefield: ['Lab Elf', 'Lab Dragon'] }]);
    const sl = bf(s, 'Unstoppable Slasher', 1), el = bf(s, 'Lab Elf', 2), bolt = s.findAny('Lightning Bolt', 0), mine = bf(s, 'Lab Bear');
    order(s, /sacrific/i, /damage/i); apply616(s);
    s.will(/exile/i, asked(s, () => [bolt]), 0);
    s.will(/target/i, asked(s, () => [sl, el]), 0);
    s.will(/divide|damage/i, asked(s, (q) => q.kind === 'divide' ? q.parts.map((p) => (/Slasher/.test(p.label) ? 3 : 1)) : q.kind === 'number' ? 3 : 0), 0, true);
    alts(s, 'Fury');
    s.put('Fury', 0, { alt: 'evoke' }, { pay: [] }); s.show('Fury cast'); zone(s, 'exile'); resolveStay(s); s.show('Fury resolved, triggers'); 
    resolveStay(s); s.show('top trigger resolved'); zone(s, 'graveyard', 1); zone(s, 'graveyard', 2);
    resolveStay(s); s.show('next resolved'); chars(s, bf(s, 'Unstoppable Slasher', 1));
    resolveStay(s); s.show('last resolved'); zone(s, 'graveyard');
    low(s);
    const rs = s.findAny('The Rise of Sozin', 0);
    s.put(rs, 0, {}, { pay: n(6, 'Swamp') }); resolveStay(s); s.show('Rise resolved, chapter I'); chars(s, rs); s.settle(); s.show('after chapter I'); zone(s, 'graveyard'); zone(s, 'graveyard', 1); zone(s, 'graveyard', 2); chars(s, rs);
  },
  'R4-178': () => {
    const s = new Stage('R4-178', [{ battlefield: ['Yedora, Grave Gardener', 'Spore Frog', 'Lab Bear'], hand: ['Spore Frog'] }, { battlefield: ['Lab Dragon'] }]);
    const ye = bf(s, 'Yedora, Grave Gardener'), fr = bf(s, 'Spore Frog'), be = bf(s, 'Lab Bear'), ld = bf(s, 'Lab Dragon', 1), f2 = s.findAny('Spore Frog', 0, 'hand');
    order(s); apply616(s);
    s.attack([be]); s.show('attack');
    hold(s, 0); s.block([[ld, be]]); s.show('blocks'); s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`);
    s.will(/return|face down|Yedora/i, asked(s, () => true), 0, true);
    s.use(fr, 0, 0, { hold: true }); s.show('Frog sacrificed'); zone(s, 'graveyard');
    resolveStay(s); s.show('Yedora trigger resolved'); chars(s, fr);
    resolveStay(s); s.show('Frog ability resolved'); s.note(`step ${s.t.step}`);
    walk(s, 'main2'); s.show('main 2'); chars(s, be); chars(s, ld); chars(s, fr); lives(s);
    low(s);
    s.put(f2, 0, {}, {}); s.settle(); s.show('second Frog'); chars(s, f2); chars(s, fr);
  },
  'R4-179': () => {
    const s = new Stage('R4-179', [{ battlefield: ['Plains', 'Plains'], hand: ['Soul Partition'] }, { battlefield: ['Hunted Bonebrute', ...n(5, 'Swamp')] }]);
    const bb = bf(s, 'Hunted Bonebrute', 1);
    order(s); apply616(s);
    s.will(/attack with/i, () => [], 0, true); s.will(/attack with/i, () => [], 1, true);
    s.will(/target/i, asked(s, () => [bb]), 0);
    s.put('Soul Partition', 0, {}, { pay: ['Plains', 'Plains'] }); s.settle(); s.show('Partition resolved'); zone(s, 'exile', 1); lives(s);
    s.note('probe: Opp tries to cast it on your turn (not part of the line)');
    give(s, 1); s.put(bb, 1, {}, { from: 'exile', pay: n(5, 'Swamp') }); if (s.snap?.pending) s.act({ kind: 'cancel', seat: 1 }, 'cancel');
    low(s); goTurn(s, 4, 'main1'); s.show('Opp turn 4 main 1');
    const c = s.cost(bb, 1, {}); s.note(`cost for Opp now: ${c?.lines.join(' | ')} total ${c?.total}`);
    s.will(/target/i, asked(s, () => ['p0']), 1);
    s.put(bb, 1, {}, { from: 'exile', pay: n(5, 'Swamp') }); s.show('cast from exile'); resolveStay(s); s.show('resolved, ETB'); resolveStay(s); s.show('ETB resolved'); chars(s, bb); for (const i of perms(s, 'Dog')) chars(s, i); lives(s);
  },
  'R4-180': () => {
    const s = new Stage('R4-180', [{ battlefield: [...n(7, 'Swamp'), 'Forest'], hand: ['Colossal Grave-Reaver'], library: ['Junji, the Midnight Sky', 'Ojer Kaslem, Deepest Growth', 'Forest'] }, { battlefield: ['Swamp', 'Swamp', 'Mountain', 'Mountain'], hand: ['Terminate', 'Terminate'] }]);
    const ju = s.findAny('Junji, the Midnight Sky', 0), oj = s.findAny('Ojer Kaslem, Deepest Growth', 0);
    order(s); apply616(s);
    s.put('Colossal Grave-Reaver', 0, {}, { pay: [...n(7, 'Swamp'), 'Forest'] }); resolveStay(s); s.show('Reaver resolved, trigger'); 
    s.will(/put|onto the battlefield|which|choose/i, asked(s, (q) => q.kind === 'may' ? true : [ju]), 0, true);
    resolveStay(s); s.show('mill resolved'); zone(s, 'graveyard'); resolveStay(s); s.show('second ability resolved'); zone(s, 'graveyard'); chars(s, ju);
    s.rules = s.rules.filter((r) => !/onto the battlefield/.test(String(r.when)));
    s.will(/order your/i, (q) => q.items.map((i) => i.id), 0, true);
    give(s, 1);
    s.will(/target/i, asked(s, () => [ju]), 1);
    s.will(/mode|choose/i, asked(s, (q) => q.kind === 'choose_modes' ? ['1'] : q.kind === 'choose_option' ? 1 : q.kind === 'may' ? true : [oj]), 0);
    s.will(/target/i, asked(s, () => [oj]), 0);
    s.put('Terminate', 1, {}, { pay: ['Swamp', 'Mountain'] }); resolveStay(s); s.show('first Terminate resolved'); resolveStay(s); s.show('Junji trigger resolved'); lives(s); chars(s, oj);
    give(s, 1); s.note(`step ${s.t.step}`);
    s.will(/target/i, asked(s, () => [oj]), 1);
    s.put('Terminate', 1, {}, { pay: ['Swamp', 'Mountain'] }); resolveStay(s); s.show('second Terminate resolved'); resolveStay(s); s.show('Kaslem trigger resolved'); chars(s, oj); lives(s); zone(s, 'graveyard'); zone(s, 'graveyard', 1);
  },
  'R4-181': () => {
    const s = new Stage('R4-181', [{ battlefield: ['Lab Dragon', 'Lab Bear', 'Lab Relic', 'Forest', ...n(4, 'Island')], hand: ['Growth Spiral', 'The Pride of Hull Clade', 'Forest'], library: ['Yavimaya, Cradle of Growth'] }, { battlefield: ['Mountain'], hand: ["Nature's Claim"] }]);
    const rel = bf(s, 'Lab Relic'), ya = s.findAny('Yavimaya, Cradle of Growth', 0), mt = bf(s, 'Mountain', 1);
    order(s); apply616(s);
    s.will(/land/i, asked(s, (q) => q.kind === 'may' ? true : [ya]), 0, true);
    s.put('Growth Spiral', 0, {}, { pay: ['Forest', 'Island'] }); s.settle(); s.show('Spiral resolved'); chars(s, ya);
    s.rules = s.rules.filter((r) => !/^\/land/.test(String(r.when)));
    const pr = s.findAny('The Pride of Hull Clade', 0);
    const c = s.cost(pr, 0, {}); s.note(`Pride cost now: ${c?.lines.join(' | ')} total ${c?.total}`);
    s.put(pr, 0, {}, { pay: ['Island:G', 'Island', 'Island', 'Yavimaya, Cradle of Growth:G'] }); if (s.zoneOf(pr) === 'hand') { s.note('second way: the pay sheet proposal (autopay)'); s.put(pr, 0, {}, {}); } s.settle(); s.show('Pride resolved'); chars(s, pr);
    low(s);
    s.land('Forest'); s.show('Forest played');
    give(s, 1); s.note(`step ${s.t.step}`);
    chars(s, mt);
    s.will(/target/i, asked(s, () => [rel]), 1);
    s.put("Nature's Claim", 1, {}, {}); s.show('Claim cast'); s.settle(); s.show('Claim resolved'); lives(s); zone(s, 'graveyard');
  },
  'R4-182': () => {
    const s = new Stage('R4-182', [{ battlefield: ['Pyreheart Wolf', 'Lab Bear', ...n(8, 'Forest')], hand: ['Craterhoof Behemoth'] }, { battlefield: ['Lab Bear', 'Lab Bear', 'Swamp', 'Mountain'], hand: ['Terminate'] }]);
    const wo = bf(s, 'Pyreheart Wolf'), be = bf(s, 'Lab Bear'), [ba, bb] = perms(s, 'Lab Bear', 1);
    order(s); apply616(s);
    s.put('Craterhoof Behemoth', 0, {}, { pay: n(8, 'Forest') }); resolveStay(s); s.show('Hoof resolved, trigger'); resolveStay(s); s.show('pump resolved'); const ho = bf(s, 'Craterhoof Behemoth'); for (const i of [ho, wo, be]) chars(s, i);
    low(s); s.attack([ho, wo, be]); s.show('attack');
    give(s, 1);
    s.will(/target/i, asked(s, () => [wo]), 1);
    s.put('Terminate', 1, {}, { pay: ['Swamp', 'Mountain'] }); s.show('Terminate cast');
    resolveStay(s); s.show('Terminate resolved'); zone(s, 'graveyard'); resolveStay(s); s.show('next resolved'); chars(s, wo); resolveStay(s); s.show('next resolved'); chars(s, ho); chars(s, be); chars(s, wo);
    s.will(/divide|assign/i, asked(s, (q) => q.kind === 'divide' ? q.parts.map((p) => (/Lab Bear/.test(p.label) ? 2 : q.total - 4)) : 0), 0, true);
    low(s);
    s.note('Opp tries the split block');
    s.block([[ba, ho], [bb, be]]); s.show('after split attempt'); s.note(`step ${s.t.step}; combat ${JSON.stringify(s.snap?.overlay.combat)}`);
    s.note('Opp blocks Craterhoof with both');
    s.block([[ba, ho], [bb, ho]]); s.show('after double block'); s.note(`step ${s.t.step}`);
    walk(s, 'main2'); s.show('after combat'); lives(s); chars(s, ho); chars(s, be); chars(s, wo); zone(s, 'graveyard', 1); s.note(`combat ${JSON.stringify(s.snap?.overlay.combat ?? null)}`);
  },
  'R4-183': () => {
    const s = new Stage('R4-183', [{ battlefield: ['Grand Warlord Radha', 'Lab Bear', 'Lab Dragon', 'Lab Elf'], hand: ['Kodama of the West Tree'] }, { battlefield: n(4, 'Plains'), hand: ['Settle the Wreckage'] }]);
    const ra = bf(s, 'Grand Warlord Radha'), be = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon'), ko = s.findAny('Kodama of the West Tree', 0);
    order(s); apply616(s); noblock(s, 1);
    s.will(/Radha|mana|\{R\}|colou?r|how many|\{G\}/i, asked(s, (q) => q.kind === 'number' ? 1 : q.kind === 'divide' ? q.parts.map((p) => (/R/.test(p.label) ? 1 : /G/.test(p.label) ? 2 : 0)) : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /\{R\}.*\{G\}.*\{G\}|1.*R.*2.*G/.test(o))) : true), 0, true);
    s.will(/search|basic land/i, asked(s, (q) => q.kind === 'search' ? q.among.slice(0, 3) : true), 0, true);
    s.attack([ra, be, dr], 1); s.show('attack, Radha trigger');
    give(s, 1);
    s.will(/target/i, asked(s, () => ['p0']), 1);
    s.put('Settle the Wreckage', 1, {}, { pay: n(4, 'Plains') }); resolveStay(s); s.show('Settle resolved'); zone(s, 'exile'); zone(s, 'battlefield'); 
    resolveStay(s); s.show('Radha trigger resolved'); poison(s);
    walk(s, 'main2'); s.show('main 2'); poison(s);
    s.put(ko, 0, {}, {}); s.settle(); s.show('Kodama'); poison(s); chars(s, ko);
  },
  'R4-184': () => {
    const s = new Stage('R4-184', [{ battlefield: ['Jefferies Tube', ...n(6, 'Forest'), 'Plains', 'Island'], command: ['Captain Kirk, Boldly Going'], hand: ['Forest'], graveyard: ['Mountain'], library: ['Lightning Bolt'] }, {}]);
    const tu = bf(s, 'Jefferies Tube'), kirk = s.findAny('Captain Kirk, Boldly Going', 0), mt = s.findAny('Mountain', 0, 'graveyard');
    order(s); apply616(s);
    const lib = () => s.note(`top of library: ${s.name(s.t.players[0].zones.library[0])}`);
    s.will(/graveyard|library|search|where|zone/i, asked(s, (q) => q.kind === 'may' ? true : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /graveyard/i.test(o) && !/library/i.test(o))) : q.kind === 'choose_modes' ? [String(q.options.findIndex((o) => /graveyard/i.test(o)))] : [mt]), 0, true);
    lib();
    s.put(kirk, 0, {}, { from: 'command', pay: ['Plains', 'Island', 'Forest', 'Forest'] }); resolveStay(s); s.show('Kirk resolved'); resolveStay(s); s.show('search resolved'); zone(s, 'hand'); zone(s, 'graveyard'); lib();
    s.rules = s.rules.filter((r) => !/graveyard/.test(String(r.when)));
    s.will(/put|land/i, asked(s, (q) => q.kind === 'may' ? true : [mt]), 0, true);
    s.use(tu, 2, 0, { pay: n(4, 'Forest') }); s.settle(); s.show('Tube resolved'); zone(s, 'hand'); chars(s, mt); lib();
    low(s);
    const hf = s.findAny('Forest', 0, 'hand'); s.land('Forest'); s.show('Forest played'); chars(s, hf); zone(s, 'hand'); zone(s, 'graveyard'); s.note(`lands you control: ${s.t.players[0].zones.battlefield.filter((i) => /Land/.test(s.chars(i)?.typeLine ?? '')).length}`);
  },
  'R4-185': () => {
    const s = new Stage('R4-185', [{ battlefield: ['Kogla, the Titan Ape', "Avacyn's Pilgrim", ...n(3, 'Forest')], hand: ["Legolas's Quick Reflexes"] }, { battlefield: ['Lab Relic', 'Lab Dragon', 'Swamp', 'Mountain', 'Island', 'Island'], hand: ['Terminate', 'Counterspell'] }]);
    const ko = bf(s, 'Kogla, the Titan Ape'), pi = bf(s, "Avacyn's Pilgrim"), rel = bf(s, 'Lab Relic', 1), dr = bf(s, 'Lab Dragon', 1);
    order(s); apply616(s); noblock(s, 1);
    s.will(/attack with/i, () => [], 0);
    adv(s, 'beginning_of_combat'); s.show('beginning of combat');
    give(s, 1); s.note(`step ${s.t.step}`);
    s.will(/target/i, asked(s, () => [ko]), 1);
    s.put('Terminate', 1, {}, { pay: ['Swamp', 'Mountain'] }); s.show('Terminate cast');
    give(s, 0);
    s.will(/target/i, asked(s, () => [ko]), 0);
    s.put("Legolas's Quick Reflexes", 0, {}, { pay: ['Forest'] }); s.show('Reflexes cast');
    give(s, 1); s.note('Opp tries Counterspell');
    s.put('Counterspell', 1, {}, { pay: ['Island', 'Island'] }); if (s.snap?.pending) { s.act({ kind: 'cancel', seat: 1 }, 'cancel'); }
    resolveStay(s); s.show('Reflexes resolved'); chars(s, ko);
    resolveStay(s); s.show('Terminate resolved'); chars(s, ko);
    s.will(/order your/i, (q) => q.items.map((i) => i.id), 0, true);
    s.will(/deal 7 damage|damage equal|deals damage/i, asked(s, () => [dr]), 0);
    s.will(/destroy|artifact or enchantment/i, asked(s, () => [rel]), 0);
    low(s); s.attack([ko], 1); s.show('attack, triggers'); resolveStay(s); resolveStay(s); s.show('triggers resolved'); zone(s, 'graveyard'); zone(s, 'graveyard', 1); s.note(`step ${s.t.step}`);
    s.will(/target/i, asked(s, () => [pi]), 0);
    s.use(ko, 2, 0, { pay: n(2, 'Forest') }); s.show('Kogla ability activated'); resolveStay(s); s.show('ability resolved'); zone(s, 'hand'); chars(s, ko);
    walk(s, 'main2'); s.show('after combat'); lives(s); chars(s, ko);
  },
  'R4-186': () => {
    const s = new Stage('R4-186', [{ battlefield: ['Averna, the Chaos Bloom', ...n(5, 'Forest'), 'Island', 'Island', 'Mountain', 'Mountain'], hand: ['Etherium-Horn Sorcerer'], library: ['Forest', 'Craterhoof Behemoth', 'Lightning Bolt'] }, {}]);
    const so = s.findAny('Etherium-Horn Sorcerer', 0), f0 = s.t.players[0].zones.library[0], cr = s.findAny('Craterhoof Behemoth', 0), lb = s.findAny('Lightning Bolt', 0);
    order(s); apply616(s);
    const lib = () => s.note(`library (${s.t.players[0].zones.library.length}) top 3: ${s.t.players[0].zones.library.slice(0, 3).map((i) => s.name(i)).join(', ')}; bottom 3: ${s.t.players[0].zones.library.slice(-3).map((i) => s.name(i)).join(', ')}`);
    s.will(/Averna|onto the battlefield/i, asked(s, (q) => q.kind === 'may' ? true : [f0]), 0, true);
    s.will(/without paying its mana cost/i, asked(s, (q) => q.kind === 'may' ? true : [lb]), 0);
    s.will(/target/i, asked(s, () => ['p1']), 0);
    s.put(so, 0, {}, { pay: [...n(4, 'Forest'), 'Island', 'Mountain'] }); s.show('Sorcerer cast, cascade trigger');
    resolveStay(s); s.show('cascade resolved'); zone(s, 'exile'); lib(); chars(s, f0); lives(s);
    resolveStay(s); s.show('next resolved (Bolt)'); lives(s); zone(s, 'graveyard');
    resolveStay(s); s.show('next resolved (Sorcerer)'); chars(s, so); zone(s, 'exile'); lib();
    s.use(so, 0, 0, { pay: ['Forest', 'Island', 'Mountain'] }); s.settle(); s.show('bounce resolved'); zone(s, 'hand'); chars(s, f0); zone(s, 'battlefield');
  },
  'R4-187': () => {
    const s = new Stage('R4-187', [{ battlefield: ['Ilharg, the Raze-Boar', ...n(5, 'Swamp'), 'Mountain', 'Forest'], command: ['Henzie "Toolbox" Torre'], hand: ['Will of the Abzan'] }, { battlefield: ['Lab Dragon', 'Lab Bear', 'Swamp', 'Swamp', 'Mountain', 'Mountain'], hand: ['Terminate', 'Terminate'] }]);
    const il = bf(s, 'Ilharg, the Raze-Boar'), he = s.findAny('Henzie "Toolbox" Torre', 0), dr = bf(s, 'Lab Dragon', 1), be = bf(s, 'Lab Bear', 1);
    order(s); apply616(s);
    s.will(/third from the top|into (its|your|their) .*library/i, asked(s, () => false), 0);
    s.will(/blitz/i, asked(s, () => false), 0, true);
    s.put(he, 0, {}, { from: 'command', pay: ['Swamp', 'Mountain', 'Forest'] }); s.show('Henzie cast');
    give(s, 1);
    s.will(/target/i, asked(s, () => [il]), 1);
    s.put('Terminate', 1, {}, { pay: ['Swamp', 'Mountain'] }); s.show('Terminate cast'); resolveStay(s); s.show('Terminate resolved'); resolveStay(s); s.show('Ilharg trigger resolved'); zone(s, 'graveyard'); resolveStay(s); s.show('Henzie resolved'); chars(s, he);
    s.will(/mode|choose/i, asked(s, (q) => q.kind === 'choose_modes' ? q.options.map((_, i) => String(i)) : q.kind === 'may' ? true : [il]), 0);
    s.will(/opponent/i, asked(s, () => ['p1']), 0);
    s.will(/creature card|graveyard/i, asked(s, () => [il]), 0);
    s.will(/sacrifice/i, asked(s, (q) => q.among.slice(0, 1)), 1);
    low(s); s.put('Will of the Abzan', 0, {}, { pay: n(4, 'Swamp') }); s.show('Will cast'); resolveStay(s); s.show('Will resolved'); lives(s); zone(s, 'graveyard', 1); zone(s, 'graveyard'); chars(s, bf(s, 'Ilharg, the Raze-Boar'));
    give(s, 1); s.note(`step ${s.t.step}`);
    s.will(/third from the top|into (its|your|their) .*library/i, asked(s, () => true), 0);
    s.will(/target/i, asked(s, () => [il]), 1);
    s.put('Terminate', 1, {}, { pay: ['Swamp', 'Mountain'] }); resolveStay(s); s.show('second Terminate resolved'); resolveStay(s); s.show('Ilharg trigger resolved'); zone(s, 'graveyard'); s.note(`Ilharg is in ${s.zoneOf(il)}, position from top ${s.t.players[0].zones.library.indexOf(il) + 1}`);
  },
  'R4-188': () => {
    const s = new Stage('R4-188', [{ battlefield: ['Galadriel, Light of Valinor', 'Lab Bear', ...n(3, 'Plains'), ...n(3, 'Forest'), 'Island'], hand: ['Ephemerate', 'Momentary Blink'] }, {}]);
    const ga = bf(s, 'Galadriel, Light of Valinor'), be = bf(s, 'Lab Bear'), ep = s.findAny('Ephemerate', 0), mb = s.findAny('Momentary Blink', 0);
    order(s); apply616(s);
    const mode = (re: RegExp) => asked(s, (q) => q.kind === 'choose_modes' ? (s.note(`unavailable: ${JSON.stringify(q.unavailable ?? null)}`), [String(q.options.findIndex((o) => re.test(o)))]) : q.kind === 'choose_option' ? q.options.findIndex((o) => re.test(o)) : true);
    s.will(/attack with/i, () => [], 0, true); s.will(/attack with/i, () => [], 1, true);
    s.will(/target/i, asked(s, () => [be]), 0);
    s.will(/Galadriel/i, mode(/counter/i), 0);
    s.put(ep, 0, {}, { pay: ['Plains'] }); s.settle(); s.show('Ephemerate resolved'); chars(s, ga); chars(s, be); zone(s, 'exile');
    s.will(/target/i, asked(s, () => [ga]), 0);
    s.put(mb, 0, {}, { pay: ['Plains', 'Forest'] }); s.settle(); s.show('Blink resolved'); chars(s, ga); chars(s, be);
    s.will(/target/i, asked(s, () => [be]), 0);
    s.will(/Galadriel/i, mode(/counter/i), 0);
    s.put(mb, 0, { alt: 'flashback' }, { from: 'graveyard', pay: ['Island', 'Plains', 'Forest', 'Forest'] }); s.settle(); s.show('flashback resolved'); chars(s, ga); chars(s, be); zone(s, 'exile'); zone(s, 'graveyard');
    low(s);
    s.will(/target/i, asked(s, () => [be]), 0, true);
    s.will(/Galadriel/i, mode(/scry/i), 0);
    s.will(/cast|rebound|Ephemerate/i, asked(s, () => true), 0, true);
    s.will(/scry/i, asked(s, (q) => q.kind === 'order_library' ? { top: q.cards, away: [] } : true), 0, true);
    let lib0 = 0;
    goTurn(s, 4, 'main1'); s.show('Opp turn 4'); lib0 = s.t.players[0].zones.library.length;
    goTurn(s, 5, 'upkeep'); s.show('your upkeep'); zone(s, 'exile'); zone(s, 'hand');
    s.settle(); s.show('rebound resolved'); chars(s, ga); chars(s, be); zone(s, 'hand'); zone(s, 'exile'); zone(s, 'graveyard'); s.note(`step ${s.t.step}; library went from ${lib0} to ${s.t.players[0].zones.library.length}`);
  },
  'R4-189': () => {
    const s = new Stage('R4-189', [{ battlefield: [...n(6, 'Forest'), 'Mountain', 'Mountain'], command: ['Toph, Hardheaded Teacher'], hand: ['Lightning Bolt'], graveyard: ['Regrowth'] }, {}]);
    const to = s.findAny('Toph, Hardheaded Teacher', 0), lb = s.findAny('Lightning Bolt', 0), rg = s.findAny('Regrowth', 0), a = perms(s, 'Forest')[5];
    order(s); apply616(s); noblock(s, 1);
    s.will(/discard/i, asked(s, (q) => q.kind === 'may' ? true : [lb]), 0, true);
    s.put(to, 0, {}, { from: 'command', pay: ['Mountain', 'Forest', 'Forest', 'Forest'] }); resolveStay(s); s.show('Toph resolved, ETB trigger'); resolveStay(s); s.show('ETB resolved'); zone(s, 'hand'); zone(s, 'graveyard');
    s.will(/earthbend/i, asked(s, () => [a]), 0, true);
    s.will(/for Regrowth/i, asked(s, () => [lb]), 0);
    s.will(/for Lightning Bolt/i, asked(s, () => ['p1']), 0);
    s.put(rg, 0, {}, { pay: ['Forest', 'Forest'] }); s.show('Regrowth cast'); resolveStay(s); s.show('Toph trigger resolved'); chars(s, a); resolveStay(s); s.show('Regrowth resolved'); zone(s, 'hand'); zone(s, 'graveyard');
    s.put(lb, 0, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); resolveStay(s); s.show('Toph trigger resolved'); chars(s, a); resolveStay(s); s.show('Bolt resolved'); lives(s);
    low(s); s.attack([a], 1); s.show('attack'); chars(s, a); walk(s, 'main2'); s.show('after combat'); lives(s); chars(s, a);
  },
  'R4-190': () => {
    const s = new Stage('R4-190', [{ battlefield: ['Insidious Fungus', 'Yedora, Grave Gardener', 'Forest', 'Forest'], hand: ['Mountain', 'Spore Frog'], library: ['Regrowth'] }, { battlefield: ['Swamp', 'Mountain'], hand: ['Terminate'] }]);
    const fu = bf(s, 'Insidious Fungus'), ye = bf(s, 'Yedora, Grave Gardener'), mt = s.findAny('Mountain', 0, 'hand'), sf = s.findAny('Spore Frog', 0);
    order(s); apply616(s);
    s.will(/mode|choose 1/i, asked(s, (q) => q.kind === 'choose_modes' ? [String(q.options.findIndex((o) => /draw/i.test(o)))] : Math.max(0, q.options.findIndex((o) => /draw/i.test(o)))), 0);
    s.use(fu, 0, 0, { pay: ['Forest', 'Forest'] }); s.show('Fungus activated'); zone(s, 'graveyard');
    give(s, 1);
    s.will(/target/i, asked(s, () => [ye]), 1);
    s.put('Terminate', 1, {}, { pay: ['Swamp', 'Mountain'] }); s.show('Terminate cast');
    s.will(/face down|Yedora/i, asked(s, () => true), 0, true);
    resolveStay(s); s.show('Terminate resolved'); zone(s, 'graveyard'); resolveStay(s); s.show('Yedora trigger resolved'); chars(s, fu);
    s.will(/put .*land|land card/i, asked(s, (q) => q.kind === 'may' ? true : [mt]), 0, true);
    resolveStay(s); s.show('Fungus ability resolved'); zone(s, 'hand'); zone(s, 'graveyard'); chars(s, mt); chars(s, fu);
    low(s);
    s.put(sf, 0, {}, {}); s.settle(); s.show('Spore Frog'); chars(s, fu); chars(s, sf);
  },
  'R4-191': () => {
    const s = new Stage('R4-191', [{ battlefield: ['Silent Arbiter', 'Lab Relic', 'Lab Bear', 'Lab Dragon', ...n(5, 'Mountain')], hand: ['Vandalblast'] }, { battlefield: ['Lab Relic', 'Lab Elf', 'Lab Elf'] }, { battlefield: ['Silent Arbiter'] }]);
    const be = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon'), [e1, e2] = perms(s, 'Lab Elf', 1);
    order(s); apply616(s); noblock(s, 2);
    alts(s, 'Vandalblast');
    const c = s.cost(s.findAny('Vandalblast', 0), 0, { alt: 'overload' }); s.note(`overload cost: ${c?.lines.join(' | ')}`);
    s.put('Vandalblast', 0, { alt: 'overload' }, { pay: n(5, 'Mountain') }); s.settle(); s.show('Vandalblast resolved'); zone(s, 'graveyard'); zone(s, 'graveyard', 1); zone(s, 'graveyard', 2);
    low(s);
    s.note('first try: Lab Bear at Opp and Lab Dragon at Cara');
    s.attack([[be, 1], [dr, 2]]); s.show('after first try'); s.note(`step ${s.t.step}; combat ${JSON.stringify(s.snap?.overlay.combat ?? null)}`);
    s.note('then Lab Bear at Opp only; Opp answers the block question with both Elves first, then with one');
    s.will(/block with which/i, asked(s, () => [e1, e2]), 1);
    s.will(/block with which/i, asked(s, () => [e1]), 1);
    s.attack([be], 1); s.show('after blocks'); s.note(`step ${s.t.step}; combat ${JSON.stringify(s.snap?.overlay.combat ?? null)}`);
    walk(s, 'main2'); s.show('after combat'); lives(s); chars(s, be); zone(s, 'graveyard', 1);
  },
  'R4-192': () => {
    const s = new Stage('R4-192', [{ battlefield: ['Twinflame Tyrant', 'Etali, Primal Storm'], library: ['Forest'] }, { library: ['Lightning Bolt'] }, { library: ['Insidious Fungus'] }]);
    const ty = bf(s, 'Twinflame Tyrant'), et = bf(s, 'Etali, Primal Storm'), lb = s.t.players[1].zones.library[0], fu = s.t.players[2].zones.library[0], fo = s.t.players[0].zones.library[0];
    order(s); apply616(s); noblock(s, 1); noblock(s, 2);
    s.will(/which|next|cast|Etali/i, asked(s, (q) => { if (q.kind === 'may') return true; if (q.kind === 'choose_option') { const k = q.options.findIndex((o) => /Fungus/.test(o)); return k >= 0 ? k : Math.max(0, q.options.findIndex((o) => /Bolt/.test(o))); } if (q.among) { const g = q.among.includes(fu) ? fu : q.among.includes(lb) ? lb : q.among[0]; return q.max > 1 ? [fu, lb].filter((i) => q.among.includes(i)) : [g]; } if (q.kind === 'order_items') return q.items.map((i) => i.id); return true; }), 0, true);
    s.will(/target/i, asked(s, () => ['p2']), 0);
    s.attack([et], 1); s.show('attack trigger');
    resolveStay(s); s.show('Etali trigger resolved'); zone(s, 'exile'); zone(s, 'exile', 1); zone(s, 'exile', 2);
    resolveStay(s); s.show('next resolved'); lives(s); zone(s, 'graveyard'); zone(s, 'graveyard', 1);
    resolveStay(s); s.show('next resolved'); chars(s, fu);
    walk(s, 'main2'); s.show('after combat'); lives(s); zone(s, 'exile'); zone(s, 'graveyard', 1); chars(s, fu);
  },
  'R4-193': () => {
    const s = new Stage('R4-193', [{ battlefield: ['Lab Bear', ...n(7, 'Forest'), ...n(3, 'Mountain')], hand: ['Ainok Survivalist', "Chandra's Ignition"] }, { battlefield: ['Lab Relic', 'Lab Bear'] }, { battlefield: ['Lab Dragon'] }]);
    const me = bf(s, 'Lab Bear'), ai = s.findAny('Ainok Survivalist', 0), rel = bf(s, 'Lab Relic', 1), ob = bf(s, 'Lab Bear', 1), dr = bf(s, 'Lab Dragon', 2);
    order(s); apply616(s);
    s.put(ai, 0, { faceDown: 'megamorph' }, { pay: n(3, 'Forest') }); s.settle(); s.show('face down resolved'); chars(s, ai);
    s.will(/target/i, asked(s, () => [ai]), 0);
    s.put("Chandra's Ignition", 0, {}, { pay: [...n(3, 'Mountain'), 'Forest', 'Forest'] }); s.show('Ignition cast');
    s.will(/target|destroy/i, asked(s, () => [rel]), 0);
    s.act({ kind: 'turn_face_up', seat: 0, iid: ai, pay: { sources: s.sources(['Forest', 'Forest'], 0).map((g) => ({ iid: g.iid, index: g.index })) } }, 'turns the face-down creature face up'); s.replies(); s.show('turned face up'); chars(s, ai);
    resolveStay(s); s.show('turned-up trigger resolved'); zone(s, 'graveyard', 1);
    resolveStay(s); s.show('Ignition resolved'); lives(s); chars(s, ai); chars(s, dr); zone(s, 'graveyard'); zone(s, 'graveyard', 1); zone(s, 'graveyard', 2);
  },
});
