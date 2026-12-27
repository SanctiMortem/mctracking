// @ts-nocheck
// a transcript script, run with tsx
import { Stage, play } from '../stage';
import { withAllGranted } from '../../../engine/keywordAbilities';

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

play({
  'R4-084': () => {
    const s = new Stage('R4-084', [{ battlefield: ['Gisela, Blade of Goldnight', 'Gemstone Caverns', ...n(4, 'Mountain')], hand: ['Solid Ground', 'Lightning Bolt'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }]);
    const gc = bf(s, 'Gemstone Caverns');
    s.setup({ type: 'counter', seat: 0, iid: gc, kind: 'luck', delta: 1 });
    order(s); apply616(s);
    s.will(/target|earthbend/i, asked(s, () => [gc]), 0);
    s.put('Solid Ground', 0, {}, { pay: ['Gemstone Caverns:G', ...n(3, 'Mountain')] }); s.resolveTop(); s.show('Solid Ground resolved, earthbend trigger'); s.resolveTop(); s.show('earthbend resolved'); chars(s, gc);
    give(s, 1);
    s.will(/target/i, asked(s, () => [gc]), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.settle(); s.show('Opp Bolt resolved'); chars(s, gc); lives(s);
    s.will(/target/i, asked(s, () => ['p1']), 0);
    s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.settle(); s.show('your Bolt resolved'); lives(s);
    give(s, 2);
    s.will(/target/i, asked(s, () => ['p1']), 2);
    s.put('Lightning Bolt', 2, {}, { pay: ['Mountain'] }); s.settle(); s.show('Cara Bolt resolved'); lives(s); chars(s, gc);
  },
  'R4-085': () => {
    const s = new Stage('R4-085', [{ battlefield: ['Threefold Thunderhulk', 'The Irencrag', ...n(8, 'Mountain')], hand: ['Ragavan, Nimble Pilferer'] }, {}]);
    const hu = bf(s, 'Threefold Thunderhulk'), ir = bf(s, 'The Irencrag');
    s.setup({ type: 'counter', seat: 0, iid: hu, kind: '+1/+1', delta: 3 });
    order(s); noblock(s); apply616(s);
    chars(s, hu);
    s.will(/Irencrag/i, asked(s, () => true), 0);
    s.put('Ragavan, Nimble Pilferer', 0, {}, { pay: ['Mountain'] }); s.settle(); s.show('Ragavan and Irencrag trigger resolved'); chars(s, ir);
    const ab = granted(s, ir);
    const eq = ab.findIndex((a) => a.kind === 'activated' && /attach/.test(JSON.stringify(a)));
    s.note(`equip index ${eq}`);
    s.will(/target/i, asked(s, () => [hu]), 0);
    s.use(ir, eq, 0, { pay: n(3, 'Mountain') }); s.settle(); s.show('equipped'); chars(s, hu); chars(s, ir);
    s.attack([hu]); s.show('attack trigger'); s.settle(); s.show('attack trigger resolved'); chars(s, hu); s.note(`Gnomes: ${perms(s, 'Gnome').length}, step ${s.t.step}`);
    s.will(/sacrifice/i, (q) => { s.note(`sacrifice "${q.text}" offers ${q.among.map((i) => s.label(i)).join(', ')}`); return [perms(s, 'Gnome')[0]]; }, 0);
    s.use(hu, 2, 0, { pay: n(2, 'Mountain') }); s.settle(); s.show('first sacrifice resolved'); chars(s, hu); s.note(`step ${s.t.step}`);
    s.will(/sacrifice/i, (q) => { s.note(`sacrifice "${q.text}" offers ${q.among.map((i) => s.label(i)).join(', ')}`); return [ir]; }, 0);
    s.use(hu, 2, 0, { pay: n(2, 'Mountain') }); s.settle(); s.show('second sacrifice resolved'); chars(s, hu); s.note(`step ${s.t.step}`);
    walk(s, 'main2'); s.show('after combat'); lives(s); chars(s, hu); for (const i of perms(s, 'Gnome')) chars(s, i); s.note(`Gnomes: ${perms(s, 'Gnome').length}`);
  },
  'R4-086': () => {
    const s = new Stage('R4-086', [{ battlefield: ['Parallel Lives', 'Elspeth, Storm Slayer', 'Mountain', 'Plains'], hand: ['Boros Charm'] }, { battlefield: ['Island', 'Plains', 'Plains'], hand: ['Swan Song', 'Raise the Alarm'] }]);
    const el = bf(s, 'Elspeth, Storm Slayer');
    s.setup({ type: 'counter', seat: 0, iid: el, kind: 'loyalty', delta: 5 });
    order(s); apply616(s);
    const count = () => { for (const seat of [0, 1]) { const t = s.t.players[seat].zones.battlefield.filter((i) => s.t.cards[i].isToken); s.note(`${s.t.players[seat].name} tokens: ${t.length} (${t.map((i) => s.name(i)).join(', ')})`); } };
    s.use(el, 1, 0, {}); s.settle(); s.show('Elspeth +1'); chars(s, el); count();
    s.will(/choose .*Boros|mode/i, /4 damage/i, 0); s.will(/target/i, asked(s, () => ['p1']), 0);
    s.put('Boros Charm', 0, {}, { pay: ['Mountain', 'Plains'] }); s.show('Boros Charm cast');
    give(s, 1);
    s.will(/target/i, asked(s, (q) => [q.among.find((i) => s.label(i) === 'Boros Charm')]), 1);
    s.put('Swan Song', 1, {}, { pay: ['Island'] }); s.show('Swan Song cast'); s.settle(); s.show('Swan Song resolved'); lives(s); count(); for (const i of perms(s, 'Bird')) chars(s, i); zone(s, 'graveyard');
    give(s, 1);
    s.put('Raise the Alarm', 1, {}, { pay: ['Plains', 'Plains'] }); s.settle(); s.show('Raise the Alarm resolved'); count(); for (const i of s.t.players[0].zones.battlefield.filter((i) => s.t.cards[i].isToken)) chars(s, i); lives(s); s.note(`step ${s.t.step}`);
  },
  'R4-087': () => {
    const s = new Stage('R4-087', [{ battlefield: ['Savage Ventmaw', ...n(8, 'Swamp'), 'Plains', 'Island'], command: ['The Ur-Dragon'], hand: ['Skithiryx, the Blight Dragon'] }, { battlefield: ['Lab Dragon'] }]);
    const ve = bf(s, 'Savage Ventmaw'), ld = bf(s, 'Lab Dragon', 1);
    order(s); apply616(s);
    s.put('Skithiryx, the Blight Dragon', 0, {}, { pay: n(4, 'Swamp') }); s.settle(); s.show('Skithiryx resolved'); const sk = bf(s, 'Skithiryx, the Blight Dragon');
    s.use(sk, 2, 0, { pay: ['Swamp'] }); s.settle(); s.show('haste'); chars(s, sk);
    const lib0 = s.t.players[0].zones.library.length;
    s.attack([ve, sk]); s.show('attack triggers'); s.settle(); s.show('triggers resolved'); s.note(`step ${s.t.step}; cards drawn: ${lib0 - s.t.players[0].zones.library.length}`); zone(s, 'hand');
    s.block([['Lab Dragon', 'Skithiryx, the Blight Dragon']]); s.show('blocks'); s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name}`);
    s.use(sk, 3, 0, { pay: ['Swamp', 'Swamp'] }); s.settle(); s.show('regeneration resolved'); s.note(`step ${s.t.step}`);
    walk(s, 'main2'); s.show('main 2'); lives(s); s.note(`Opp poison/counters: ${JSON.stringify(s.t.players[1].counters ?? s.t.players[1].poison)}`); chars(s, sk); chars(s, ld); chars(s, ve); s.note(`combat: ${JSON.stringify(s.snap?.overlay.combat ?? null)}`);
    s.put('The Ur-Dragon', 0, {}, { from: 'command', pay: ['Swamp', 'Plains', 'Island'] }); s.settle(); s.show('Ur-Dragon'); chars(s, bf(s, 'The Ur-Dragon')); zone(s, 'command'); s.note(`cards drawn overall: ${lib0 - s.t.players[0].zones.library.length}`);
  },
  'R4-088': () => {
    const s = new Stage('R4-088', [{ battlefield: ['Perimeter Captain', 'Lab Elf', ...n(4, 'Island')], hand: ['Corrupted Shapeshifter'] }, { battlefield: ['Lab Bear', 'Lab Bear', 'Lab Elf'] }]);
    const cap = bf(s, 'Perimeter Captain'), me = bf(s, 'Lab Elf'), [ba, bb] = perms(s, 'Lab Bear', 1), oe = bf(s, 'Lab Elf', 1);
    order(s); apply616(s);
    s.will(/Shapeshifter/i, asked(s, (q) => Math.max(0, q.options.findIndex((o) => /0\/12/.test(o)))), 0);
    s.put('Corrupted Shapeshifter', 0, {}, { pay: n(4, 'Island') }); s.show('cast'); s.settle(); s.show('Shapeshifter resolved'); const sh = bf(s, 'Corrupted Shapeshifter'); chars(s, sh);
    s.will(/attack with/i, () => [], 0, true);
    goTurn(s, 4, 'beginning_of_combat'); s.show('Opp turn 4');
    s.will(/block with which/i, asked(s, () => [cap, sh, me]), 0);
    s.will(/Perimeter Captain blocks which/i, asked(s, (q) => q.options.findIndex((o) => /Bear.*#1/.test(o))), 0);
    s.will(/Corrupted Shapeshifter blocks which/i, asked(s, (q) => q.options.findIndex((o) => /^Lab Bear 2\/2$/.test(o))), 0);
    s.will(/Lab Elf blocks which/i, asked(s, (q) => q.options.findIndex((o) => /Elf/.test(o))), 0);
    s.will(/gain|2 life/i, asked(s, () => true), 0, true);
    s.attack([ba, bb, oe], 0); s.show('attackers');
    s.show('blocks'); s.note(`step ${s.t.step}`); s.resolveTop(); lives(s); s.settle(); s.show('triggers resolved'); lives(s); chars(s, sh);
    walk(s, 'main2'); s.show('after damage'); lives(s); chars(s, cap); chars(s, sh); chars(s, ba); chars(s, bb); zone(s, 'graveyard'); zone(s, 'graveyard', 1);
  },
  'R4-089': () => {
    const s = new Stage('R4-089', [{ battlefield: ['Ojer Taq, Deepest Foundation', 'Sephiroth, Fabled SOLDIER', 'Viscera Seer', ...n(4, 'Plains')], hand: ['Raise the Alarm', 'Raise the Alarm'] }, {}, {}, {}]);
    const oj = bf(s, 'Ojer Taq, Deepest Foundation'), se = bf(s, 'Sephiroth, Fabled SOLDIER'), vi = bf(s, 'Viscera Seer');
    order(s); apply616(s); for (const k of [1, 2, 3]) noblock(s, k);
    const sold = () => perms(s, 'Soldier');
    const lib0 = s.t.players[0].zones.library.length;
    const info = () => s.note(`Soldiers ${sold().length}; cards drawn ${lib0 - s.t.players[0].zones.library.length}; hand ${s.t.players[0].zones.hand.map((i) => s.name(i)).join(', ')}`);
    s.put('Raise the Alarm', 0, {}, { pay: ['Plains', 'Plains'] }); s.settle(); s.show('first Raise'); info();
    s.will(/target|which opponent/i, asked(s, () => ['p1']), 0, true);
    s.will(/scry/i, (q) => q.kind === 'order_library' ? { top: q.cards, away: [] } : true, 0, true);
    s.will(/Sephiroth.*sacrifice|may sacrifice|sacrifice another/i, asked(s, (q) => q.kind === 'may' ? true : [oj]), 0);
    s.will(/sacrifice|Sephiroth/i, asked(s, (q) => q.kind === 'may' ? true : [oj]), 0);
    s.attack([se]); s.show('attack trigger'); s.resolveTop(); s.show('attack trigger resolved'); info(); s.settle(); s.show('death triggers resolved'); lives(s); info(); chars(s, oj); chars(s, se); s.note(`step ${s.t.step}`);
    s.rules = s.rules.filter((r) => !/sacrifice/.test(String(r.when)));
    for (const k of [1, 2, 3, 4]) {
      s.will(/sacrifice/i, (q) => { s.note(`Seer "${q.text}" offers ${q.among.map((i) => s.label(i)).join(', ')}`); return [sold()[0]]; }, 0);
      s.use(vi, 0, 0, {}); s.show(`Soldier ${k} sacrificed`); s.settle(); s.show(`after sacrifice ${k}`); lives(s); chars(s, se); s.note(`step ${s.t.step}; Soldiers ${sold().length}; emblems: ${JSON.stringify(s.snap?.overlay.emblems ?? null).slice(0, 300)}`);
    }
    walk(s, 'main2'); s.show('main 2'); lives(s);
    s.put('Raise the Alarm', 0, {}, { pay: ['Plains', 'Plains'] }); s.settle(); s.show('second Raise'); info(); lives(s);
  },
  'R4-090': () => {
    const s = new Stage('R4-090', [{ battlefield: ['Lab Bear', ...n(5, 'Forest')], hand: ['Solid Ground', 'Snakeskin Veil'] }, { battlefield: ['Haywire Mite', 'Forest', 'Mountain'], hand: ['Lightning Bolt'] }]);
    const bear = bf(s, 'Lab Bear'), fa = perms(s, 'Forest')[0], mite = bf(s, 'Haywire Mite', 1);
    order(s); apply616(s);
    s.will(/target|earthbend/i, asked(s, () => [fa]), 0);
    s.put('Solid Ground', 0, {}, { pay: n(4, 'Forest') }); s.resolveTop(); s.show('Solid Ground resolved, trigger on stack'); chars(s, fa); const sg = bf(s, 'Solid Ground');
    s.will(/target/i, asked(s, () => [bear]), 0);
    s.put('Snakeskin Veil', 0, {}, { pay: ['Forest'] }); s.resolveTop(); s.show('Veil resolved'); chars(s, bear);
    give(s, 1);
    s.will(/target/i, asked(s, () => [sg]), 1);
    s.use(mite, 1, 1, { pay: ['Forest'] }); s.show('Mite activated'); s.resolveTop(); s.show('first of the two resolved'); lives(s); s.resolveTop(); s.show('second resolved'); lives(s); zone(s, 'exile'); zone(s, 'graveyard', 1);
    s.resolveTop(); s.show('earthbend resolved'); chars(s, fa);
    give(s, 1);
    s.will(/target/i, asked(s, () => [fa]), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.resolveTop(); s.show('Bolt resolved'); zone(s, 'graveyard'); s.settle(); s.show('triggers resolved'); chars(s, fa); zone(s, 'graveyard'); zone(s, 'battlefield');
  },
  'R4-091': () => {
    const s = new Stage('R4-091', [{ battlefield: ['Moonsnare Specialist', 'Lab Elf', ...n(3, 'Island')], hand: ["Sakashima's Student", 'Swan Song'] }, { battlefield: ['Lab Bear', 'Mountain'], hand: ['Lightning Bolt'] }, {}]);
    const sp = bf(s, 'Moonsnare Specialist'), elf = bf(s, 'Lab Elf'), bear = bf(s, 'Lab Bear', 1), st = s.findAny("Sakashima's Student", 0);
    order(s); apply616(s); noblock(s, 1); noblock(s, 2);
    s.attack([elf]); walk(s, 'declare_blockers'); s.show('declare blockers');
    s.will(/ninjutsu/i, asked(s, () => [elf]), 0);
    s.will(/enters as a copy/i, asked(s, () => [sp]), 0);
    s.will(/target/i, asked(s, () => [bear]), 0);
    s.use(st, 0, 0, { pay: ['Island', 'Island'], zone: 'hand' }); s.show('ninjutsu activated'); zone(s, 'hand'); s.resolveTop(); s.show('Student entered, trigger'); chars(s, st); s.note(`step ${s.t.step}`);
    give(s, 1);
    s.will(/target/i, asked(s, () => [st]), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast');
    give(s, 0);
    s.will(/target/i, asked(s, (q) => [q.among.find((i) => s.label(i) === 'Lightning Bolt')]), 0);
    s.put('Swan Song', 0, {}, { pay: ['Island'] }); s.show('Swan Song cast'); s.resolveTop(); s.show('Swan Song resolved'); for (const k of [0, 1]) for (const i of perms(s, 'Bird', k)) chars(s, i); zone(s, 'graveyard', 1);
    s.resolveTop(); s.show('enter trigger resolved'); zone(s, 'hand', 1); chars(s, st); s.note(`step ${s.t.step}`);
    walk(s, 'main2'); s.show('after combat'); lives(s); zone(s, 'hand'); chars(s, st);
  },
  'R4-092': () => {
    const s = new Stage('R4-092', [{ battlefield: ['Unctus, Grand Metatect', "Smuggler's Copter", ...n(6, 'Island')], hand: ['Variable Chaser', 'Lab Relic'] }, { hand: ['Lab Bear', 'Lab Elf'] }]);
    const un = bf(s, 'Unctus, Grand Metatect'), co = bf(s, "Smuggler's Copter");
    order(s); apply616(s);
    const lib0 = s.t.players[0].zones.library.length;
    s.put('Variable Chaser', 0, {}, { pay: n(3, 'Island') }); s.settle(); s.show('Chaser resolved'); const ch = bf(s, 'Variable Chaser'); chars(s, ch); zone(s, 'exile'); s.note(`prepared: ${JSON.stringify(s.t.cards[ch].chosen ?? null)}`);
    s.will(/target/i, asked(s, () => [ch]), 0);
    s.will(/life|Phyrexian|U\/P/i, asked(s, (q) => q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /life/i.test(o))) : true), 0);
    s.use(un, 2, 0, { pay: [] }); s.show('Unctus ability'); lives(s); s.settle(); s.show('resolved'); lives(s); chars(s, ch); chars(s, un);
    s.will(/Arc of Fortune/i, asked(s, () => true), 0);
    s.will(/Arc of Fortune/i, asked(s, () => false), 1);
    s.note('next: cast the prepared copy (the label and cost words name the Chaser; the engine casts the copy)');
    s.put(ch, 0, {}, { pay: n(3, 'Island') }); s.show('copy cast'); chars(s, ch); zone(s, 'exile'); s.resolveTop(); s.show('prowess resolved'); chars(s, ch); s.settle(); s.show('Arc of Fortune resolved'); zone(s, 'hand'); zone(s, 'hand', 1); zone(s, 'graveyard'); zone(s, 'exile'); s.note(`cards drawn: ${lib0 - s.t.players[0].zones.library.length}`); chars(s, ch);
    s.will(/crew/i, asked(s, () => [ch]), 0);
    s.will(/discard/i, asked(s, (q) => q.kind === 'may' ? true : [q.among.find((i) => s.label(i) === 'Forest')]), 0);
    s.use(co, 3, 0, {}); s.show('crew activated'); chars(s, ch); s.resolveTop(); s.show('Unctus trigger resolved'); zone(s, 'hand'); zone(s, 'graveyard'); s.note(`hand size ${s.t.players[0].zones.hand.length}`); s.settle(); s.show('crew resolved'); chars(s, co); chars(s, ch); zone(s, 'graveyard'); zone(s, 'exile'); s.note(`hand size ${s.t.players[0].zones.hand.length}`);
  },
  'R4-093': () => {
    const s = new Stage('R4-093', [{ battlefield: ['Averna, the Chaos Bloom', 'Lab Elf', ...n(6, 'Island')], hand: ["Sakashima's Protege", 'Forest'], library: ['Forest', 'Imperious Perfect'] }, {}, {}]);
    const av = bf(s, 'Averna, the Chaos Bloom'), elf = bf(s, 'Lab Elf'), pr = s.findAny("Sakashima's Protege", 0), fo = s.t.players[0].zones.library[0], ip = s.t.players[0].zones.library[1];
    order(s); apply616(s);
    s.will(/Averna/i, asked(s, (q) => q.kind === 'may' ? true : [fo]), 0);
    s.will(/cascade|without paying|cast Imperious/i, asked(s, (q) => q.kind === 'choose_objects' ? [ip] : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /^cast/i.test(o))) : true), 0);
    s.will(/enters as a copy/i, asked(s, (q) => q.kind === "may" ? true : [q.among.find((i) => s.label(i) === 'Imperious Perfect')]), 0, true);
    s.put("Sakashima's Protege", 0, {}, { pay: n(6, 'Island') }); s.show('Protege cast'); s.resolveTop(); s.show('cascade resolved'); zone(s, 'exile'); chars(s, fo); s.note(`lands played this turn: ${JSON.stringify(s.snap?.overlay.landsPlayed ?? s.t.players[0].landsPlayed ?? null)}`);
    s.resolveTop(); s.show('second top item resolved'); s.settle(); s.show('all resolved'); chars(s, pr); chars(s, ip); chars(s, elf); chars(s, av);
    s.note('CHANGED: an extra Forest was put in hand to show that the land drop is still unused; played after the line'); s.land(s.t.players[0].zones.hand.find((i) => s.name(i) === 'Forest')); s.show('after the land play');
  },
  'R4-094': () => {
    const s = new Stage('R4-094', [{ battlefield: [...n(4, 'Forest'), ...n(2, 'Swamp')], command: ['Skullbriar, the Walking Grave'], hand: ['Fully Grown', 'Snakeskin Veil'] }, { battlefield: ['Lab Bear', 'Swamp', 'Swamp'], hand: ['Infernal Grasp'] }]);
    const sk = s.findAny('Skullbriar, the Walking Grave', 0), be = bf(s, 'Lab Bear', 1);
    order(s); apply616(s);
    s.put('Skullbriar, the Walking Grave', 0, {}, { from: 'command', pay: ['Swamp', 'Forest'] }); s.settle(); s.show('Skullbriar resolved'); chars(s, sk);
    s.will(/target/i, asked(s, () => [sk]), 0);
    s.put('Fully Grown', 0, {}, { pay: ['Swamp', 'Forest', 'Forest'] }); s.settle(); s.show('Fully Grown resolved'); chars(s, sk);
    s.will(/target/i, asked(s, () => [sk]), 0);
    s.put('Snakeskin Veil', 0, {}, { pay: ['Forest'] }); s.settle(); s.show('Veil resolved'); chars(s, sk);
    s.will(/block with which/i, asked(s, () => [be]), 1); s.will(/blocks which/i, asked(s, () => 0), 1);
    s.will(/assign|damage.*among|trample/i, (q) => { s.note(`divide "${q.text}" parts ${q.parts?.map((p) => p.label).join(' | ')} preset ${q.preset?.join('/')}`); return q.parts.map((p) => (/Bear/.test(p.label) ? 2 : 3)); }, 0);
    s.attack([sk]); s.show('attack'); walk(s, 'main2'); s.settle(); s.show('after combat'); lives(s); chars(s, sk); zone(s, 'graveyard', 1);
    goTurn(s, 4, 'main1'); s.show('Opp main 1'); chars(s, sk); lives(s);
    give(s, 1);
    s.will(/target/i, asked(s, () => [sk]), 1);
    s.will(/command zone/i, asked(s, () => true), 0, true);
    s.put('Infernal Grasp', 1, {}, { pay: ['Swamp', 'Swamp'] }); s.show('Grasp cast'); s.settle(); s.show('Grasp resolved'); lives(s); chars(s, sk);
    goTurn(s, 5, 'main1'); s.show('turn 5'); chars(s, sk);
    s.put(sk, 0, {}, { from: 'command', pay: ['Forest', 'Forest', 'Swamp', 'Forest'] }); s.settle(); s.show('cast again'); chars(s, sk);
    s.attack([sk]); s.settle(); walk(s, 'main2'); s.settle(); s.show('after combat 2'); lives(s); chars(s, sk);
  },
  'R4-095': () => {
    const s = new Stage('R4-095', [{ battlefield: ['Skullbriar, the Walking Grave', 'Tyrite Sanctum', 'Ozolith, the Shattered Spire', 'Corpsejack Menace', ...n(3, 'Swamp'), 'Forest'] }, {}]);
    const sk = bf(s, 'Skullbriar, the Walking Grave'), ty = bf(s, 'Tyrite Sanctum'), oz = bf(s, 'Ozolith, the Shattered Spire');
    order(s); noblock(s); s.will(/^Combat damage/, 'Deal combat damage', undefined, true);
    s.will(/target/i, asked(s, () => [sk]), 0);
    s.will(/apply|replacement|first/i, first(s, /Ozolith/), 0);
    chars(s, sk);
    s.use(ty, 1, 0, { pay: ['Swamp', 'Swamp'] }); s.show('Sanctum ability'); s.settle(); s.show('resolved'); chars(s, sk);
    s.will(/target/i, asked(s, () => [oz]), 0);
    s.use(oz, 1, 0, { pay: ['Swamp', 'Forest'] }); s.settle(); s.show('Ozolith ability resolved'); chars(s, oz);
    /* The app remembers an order chosen once (council decision B06): the by-hand sheet has it asked again. */ for (const key of Object.keys(s.snap?.overlay.orderChoice ?? {})) s.act({ kind: 'by_hand', seat: 0, edit: { what: 'forget_order', key } }, `by hand: forget the order ${key}`); s.will(/apply|replacement|first/i, first(s, /Corpsejack/), 0);
    s.attack([sk]); walk(s, 'combat_damage'); s.show('at damage'); s.settle(); walk(s, 'main2'); s.show('after combat'); lives(s); chars(s, sk); chars(s, oz);
  },
  'R4-096': () => {
    const s = new Stage('R4-096', [{ battlefield: ['Goreclaw, Terror of Qal Sisma', 'Lab Bear', 'Mountain', 'Forest'], hand: ['Dragonborn Champion'] }, {}]);
    const go = bf(s, 'Goreclaw, Terror of Qal Sisma'), be = bf(s, 'Lab Bear');
    order(s); noblock(s); apply616(s);
    const lib0 = s.t.players[0].zones.library.length;
    s.put('Dragonborn Champion', 0, {}, { pay: ['Mountain', 'Forest'] }); s.settle(); s.show('Champion resolved'); const ch = bf(s, 'Dragonborn Champion'); chars(s, ch);
    s.attack([go, be]); s.show('attack trigger'); resolveStay(s); s.show('trigger resolved (still attacking)'); chars(s, go); chars(s, ch); chars(s, be);
    walk(s, 'combat_damage'); s.show('at damage'); resolveStay(s); s.show('damage triggers resolved'); walk(s, 'main2'); s.show('after combat'); lives(s); s.note(`cards drawn: ${lib0 - s.t.players[0].zones.library.length}`);
  },
  'R4-097': () => {
    const s = new Stage('R4-097', [{ battlefield: ['Faeburrow Elder', 'Lab Dragon', 'Lab Relic', 'Hive of the Eye Tyrant', ...n(4, 'Swamp')], hand: ['Goreclaw, Terror of Qal Sisma'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }, { battlefield: ['Moonsnare Specialist'] }]);
    const el = bf(s, 'Faeburrow Elder'), hi = bf(s, 'Hive of the Eye Tyrant');
    order(s); apply616(s); noblock(s, 1); noblock(s, 2);
    chars(s, el);
    s.use(hi, 2, 0, { pay: n(4, 'Swamp') }); s.settle(); s.show('Hive animated'); chars(s, hi); chars(s, el);
    s.abilities('Faeburrow Elder');
    const mi = s.behaviourOf(s.t.cards[el].defId).faces[0].abilities.findIndex((a) => a.kind === 'activated' && a.isManaAbility);
    s.use(el, mi, 0, {}); s.show('Elder tapped'); s.note(`floating: ${JSON.stringify(s.snap?.pool)} tied: ${JSON.stringify(s.snap?.tied)}`); chars(s, el);
    s.put('Goreclaw, Terror of Qal Sisma', 0, {}, { pay: [] }); s.settle(); s.show('Goreclaw resolved'); chars(s, el); s.note(`floating: ${JSON.stringify(s.snap?.pool)}`);
    give(s, 1);
    s.will(/target/i, asked(s, () => [el]), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.settle(); s.show('Bolt resolved'); chars(s, el);
    s.to('next_turn'); s.show('after your cleanup'); chars(s, el); chars(s, hi); zone(s, 'graveyard');
  },
  'R4-095-b': () => {
    const s = new Stage('R4-095-b (variant: the remembered order is forgotten by hand before the attack)', [{ battlefield: ['Skullbriar, the Walking Grave', 'Tyrite Sanctum', 'Ozolith, the Shattered Spire', 'Corpsejack Menace', ...n(3, 'Swamp'), 'Forest'] }, {}]);
    const sk = bf(s, 'Skullbriar, the Walking Grave'), ty = bf(s, 'Tyrite Sanctum');
    order(s); noblock(s); s.will(/^Combat damage/, 'Deal combat damage', undefined, true);
    s.will(/target/i, asked(s, () => [sk]), 0);
    s.will(/which applies first/i, first(s, /Ozolith/), 0);
    s.use(ty, 1, 0, { pay: ['Swamp', 'Swamp'] }); s.settle(); chars(s, sk);
    const keys = Object.keys(s.snap?.overlay.orderChoice ?? {}); s.note(`remembered orders: ${keys.join(', ')}`);
    for (const key of keys) s.act({ kind: 'by_hand', seat: 0, edit: { what: 'forget_order', key } }, `by hand: forget the order ${key}`);
    s.will(/which applies first/i, first(s, /Corpsejack/), 0);
    s.attack([sk]); walk(s, 'combat_damage'); s.settle(); walk(s, 'main2'); s.show('after combat'); lives(s); chars(s, sk);
  },
  'R4-098': () => {
    const s = new Stage('R4-098', [{ battlefield: ['Yedora, Grave Gardener', 'Llanowar Elves', 'Skullclamp', 'Zuran Orb', 'Forest'] }, {}]);
    const ye = bf(s, 'Yedora, Grave Gardener'), ll = bf(s, 'Llanowar Elves'), cl = bf(s, 'Skullclamp'), orb = bf(s, 'Zuran Orb');
    order(s, /Yedora/i, /Skullclamp/i); apply616(s);
    const lib0 = s.t.players[0].zones.library.length;
    s.will(/target/i, asked(s, () => [ll]), 0);
    s.will(/Yedora/i, asked(s, () => true), 0, true);
    s.use(cl, 2, 0, { pay: ['Forest'] }); s.show('equip activated'); s.resolveTop(); s.show('equipped, Elves dead, triggers'); chars(s, cl);
    s.resolveTop(); s.show('Skullclamp trigger resolved'); s.note(`cards drawn: ${lib0 - s.t.players[0].zones.library.length}`); s.resolveTop(); s.show('Yedora trigger resolved'); chars(s, ll); chars(s, cl); zone(s, 'graveyard');
    s.will(/target/i, asked(s, () => [ye]), 0);
    s.abilities(ll);
    s.use(cl, 2, 0, {}); s.show('equip Yedora activated'); chars(s, ll); s.settle(); s.show('equipped Yedora'); chars(s, ye);
    s.will(/sacrifice/i, asked(s, () => [ll]), 0);
    s.use(orb, 0, 0, {}); s.show('Zuran Orb activated'); zone(s, 'graveyard'); s.settle(); s.show('Orb resolved'); lives(s); zone(s, 'graveyard'); chars(s, ll); s.note(`cards drawn in all: ${lib0 - s.t.players[0].zones.library.length}`);
  },
  'R4-099': () => {
    const s = new Stage('R4-099', [{ battlefield: ['Avacyn, Angel of Hope', 'Ancient Gold Dragon', 'Hellkite Tyrant', ...n(4, 'Plains')], hand: ['Wrath of God'] }, { battlefield: ['Lab Bear', 'Skullclamp', 'Lab Relic'] }]);
    const gd = bf(s, 'Ancient Gold Dragon'), ty = bf(s, 'Hellkite Tyrant'), be = bf(s, 'Lab Bear', 1), cl = bf(s, 'Skullclamp', 1), rel = bf(s, 'Lab Relic', 1);
    s.setup({ type: 'attach', seat: 1, iid: cl, to: be });
    order(s, /Hellkite/i, /Ancient Gold/i); apply616(s); noblock(s);
    s.will(/d20|roll/i, 1, undefined, true);
    chars(s, be);
    const lib0 = s.t.players[0].zones.library.length, lib1 = s.t.players[1].zones.library.length;
    s.attack([gd, ty]); walk(s, 'combat_damage'); s.show('damage, triggers'); lives(s);
    s.resolveTop(); s.show('first trigger resolved'); for (const i of s.t.players[0].zones.battlefield.filter((i) => s.t.cards[i].isToken)) chars(s, i);
    s.resolveTop(); s.show('second trigger resolved'); chars(s, cl); chars(s, rel); chars(s, be);
    walk(s, 'main2');
    s.put('Wrath of God', 0, {}, { pay: n(4, 'Plains') }); s.settle(); s.show('Wrath resolved'); zone(s, 'battlefield'); zone(s, 'graveyard', 1); zone(s, 'battlefield', 1); chars(s, cl); s.note(`cards drawn: You ${lib0 - s.t.players[0].zones.library.length}, Opp ${lib1 - s.t.players[1].zones.library.length}`);
    for (const i of s.t.players[0].zones.battlefield.filter((i) => s.t.cards[i].isToken)) chars(s, i);
  },
  'R4-100': () => {
    const s = new Stage('R4-100', [{ battlefield: ['Eladamri, Lord of Leaves', 'Lab Elf', ...n(9, 'Forest')], hand: ['Haldir, Lórien Lieutenant'] }, { battlefield: ['Lab Bear', 'Lab Elf', 'Forest', 'Mountain'], hand: ['Lightning Bolt'] }]);
    const el = bf(s, 'Eladamri, Lord of Leaves'), me = bf(s, 'Lab Elf'), oe = bf(s, 'Lab Elf', 1);
    order(s); apply616(s);
    s.put('Haldir, Lórien Lieutenant', 0, { x: 2 }, { pay: n(3, 'Forest') }); s.settle(); s.show('Haldir resolved'); const ha = bf(s, 'Haldir, Lórien Lieutenant'); chars(s, ha); chars(s, me);
    s.use(ha, 2, 0, { pay: n(6, 'Forest') }); s.settle(); s.show('ability resolved'); for (const i of [ha, el, me, oe]) chars(s, i);
    give(s, 1);
    s.will(/target/i, asked(s, () => [el]), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.settle(); s.show('Bolt resolved'); chars(s, el);
    s.will(/block with which/i, asked(s, () => []), 1);
    s.act({ kind: 'hold', seat: 1, on: false }, 'lowers the hand');
    s.attack([el, me]); s.show('attack'); for (const i of [el, me]) chars(s, i); walk(s, 'main2'); s.show('after combat'); lives(s); for (const i of [ha, el, me]) chars(s, i);
  },
  'R4-101': () => {
    const s = new Stage('R4-101', [{ battlefield: ['Imperious Perfect', 'Lab Elf', ...n(5, 'Forest')], hand: ['Springleaf Parade', 'Boros Charm'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }, {}]);
    const ip = bf(s, 'Imperious Perfect'), me = bf(s, 'Lab Elf');
    order(s); apply616(s); noblock(s, 1); noblock(s, 2);
    const toks = () => s.t.players[0].zones.battlefield.filter((i) => s.t.cards[i].isToken);
    const all = () => { for (const i of [...toks(), me]) chars(s, i); };
    s.put('Springleaf Parade', 0, { x: 2 }, { pay: n(4, 'Forest') }); s.resolveTop(); s.show('Parade resolved, trigger'); s.settle(); s.show('tokens');
    s.use(ip, 1, 0, { pay: ['Forest'] }); s.settle(); s.show('Perfect activated'); all();
    const sh = toks().find((i) => s.name(i) === 'Shapeshifter'), wa = toks().find((i) => s.name(i) === 'Elf Warrior');
    const mana = (i: string) => granted(s, i).findIndex((a) => a.kind === 'activated' && a.isManaAbility);
    s.note('try on turn 3: tap a Shapeshifter for mana'); s.use(sh, mana(sh), 0, { color: 'W' });
    s.note('try on turn 3: tap the Elf Warrior for mana'); s.use(wa, mana(wa), 0, { color: 'R' }); s.show('after the tries');
    s.will(/attack with which/i, () => [], 0, true);
    s.to('next_turn'); s.show('turn 4');
    give(s, 1);
    s.will(/target/i, asked(s, () => [ip]), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.settle(); s.show('Bolt resolved'); all(); zone(s, 'graveyard'); for (const i of toks()) { s.note(`abilities of ${s.name(i)} now:`); granted(s, i); }
    goTurn(s, 6, 'main1'); s.show('turn 6');
    s.use(wa, mana(wa), 0, { color: 'R' }); s.use(sh, mana(sh), 0, { color: 'W' }); s.show('tokens tapped');
    s.will(/choose .*Boros|mode/i, /4 damage/i, 0); s.will(/target/i, asked(s, () => ['p1']), 0);
    s.put('Boros Charm', 0, {}, { pay: [] }); s.settle(); s.show('Boros Charm resolved'); lives(s);
  },
  'R4-102': () => {
    const s = new Stage('R4-102', [{ battlefield: ['Aurelia, the Warleader', 'Thunderhawk Gunship', ...n(4, 'Mountain'), 'Plains'], hand: ['Blast-Furnace Hellkite', 'Boros Charm'] }, { battlefield: ['Swamp', 'Swamp'], hand: ['Infernal Grasp'] }, {}]);
    const au = bf(s, 'Aurelia, the Warleader'), gun = bf(s, 'Thunderhawk Gunship'), hk = s.findAny('Blast-Furnace Hellkite', 0);
    order(s); apply616(s); noblock(s, 1); noblock(s, 2);
    s.attack([au]); s.show('attack trigger'); resolveStay(s); s.show('trigger resolved'); chars(s, au); s.note(`step ${s.t.step}`);
    s.will(/offering/i, asked(s, () => [gun]), 0);
    s.put('Blast-Furnace Hellkite', 0, {}, { pay: n(3, 'Mountain') }); s.show('Hellkite cast'); resolveStay(s); s.show('Hellkite resolved'); chars(s, au); chars(s, hk); zone(s, 'graveyard'); s.note(`step ${s.t.step}`);
    walk(s, 'end_of_combat'); s.show('end of first combat'); lives(s);
    s.will(/attack .*with which/i, asked(s, () => [au]), 0);
    walk(s, 'beginning_of_combat'); s.show('second combat begins'); chars(s, au);
    s.note('try: attack with the Hellkite too'); if (s.t.step === 'beginning_of_combat') { s.attack([au, hk]); if (s.t.step === 'beginning_of_combat') s.attack([au]); } s.show('second attack'); s.note(`step ${s.t.step}`);
    walk(s, 'combat_damage'); s.show('after first damage step of combat 2'); lives(s); s.note(`step ${s.t.step}`);
    give(s, 1);
    s.will(/target/i, asked(s, () => [hk]), 1);
    s.put('Infernal Grasp', 1, {}, { pay: ['Swamp', 'Swamp'] }); resolveStay(s); s.show('Grasp resolved'); lives(s); chars(s, au); s.note(`step ${s.t.step}`);
    give(s, 0);
    s.will(/choose .*Boros|mode/i, /double strike/i, 0); s.will(/target/i, asked(s, () => [au]), 0);
    s.put('Boros Charm', 0, {}, { pay: ['Mountain', 'Plains'] }); resolveStay(s); s.show('Charm resolved'); chars(s, au); s.note(`step ${s.t.step}`);
    walk(s, 'main2'); s.show('main 2'); lives(s);
  },
  'R4-103': () => {
    const s = new Stage('R4-103', [{ battlefield: ['U.S.S. Farragut, Bold Explorer', 'Forest', 'Forest', 'Plains', 'Island'], command: ['Captain Kirk, Boldly Going'], hand: ['Lab Dragon'] }, {}]);
    const fa = bf(s, 'U.S.S. Farragut, Bold Explorer'), kirk = s.findAny('Captain Kirk, Boldly Going', 0), dr = s.findAny('Lab Dragon', 0);
    s.setup({ type: 'counter', seat: 0, iid: fa, kind: 'charge', delta: 4 });
    order(s); apply616(s); noblock(s);
    chars(s, fa);
    s.will(/search where/i, asked(s, () => 0), 0);
    s.will(/search/i, asked(s, (q) => [q.among.find((i) => s.label(i) === 'Forest')]), 0);
    s.put('Captain Kirk, Boldly Going', 0, {}, { from: 'command', pay: ['Forest', 'Forest', 'Plains', 'Island'] }); s.settle(); s.show('Kirk resolved'); zone(s, 'hand'); chars(s, kirk);
    s.will(/put a creature card/i, asked(s, (q) => q.kind === 'may' ? true : [dr]), 0, true);
    s.land('Forest'); s.show('Forest played'); s.settle(); s.show('landfall resolved'); chars(s, dr);
    s.will(/station/i, asked(s, () => [kirk]), 0);
    s.use(fa, 4, 0, {}); s.show('station activated'); s.settle(); s.show('station resolved'); chars(s, fa); chars(s, kirk); chars(s, dr);
    s.attack([fa, dr]); s.show('attack'); walk(s, 'main2'); s.show('after combat'); lives(s);
    const lib0 = s.t.players[0].zones.library.length, h0 = s.t.players[0].zones.hand.length;
    walk(s, 'end'); s.show('end step'); s.resolveTop(); s.show('first resolved'); zone(s, 'hand'); s.note(`library ${lib0} → ${s.t.players[0].zones.library.length}; bottom card ${s.name(s.t.players[0].zones.library.at(-1))}; hand ${h0} → ${s.t.players[0].zones.hand.length}`);
    s.settle(); s.show('all resolved'); zone(s, 'hand'); s.note(`library ${s.t.players[0].zones.library.length}; bottom card ${s.name(s.t.players[0].zones.library.at(-1))}`);
  },
  'R4-104': () => {
    const s = new Stage('R4-104', [{ battlefield: ['Hive of the Eye Tyrant', ...n(4, 'Swamp'), ...n(3, 'Forest')], hand: ['Fully Grown'] }, { battlefield: ['Lab Bear', 'Lab Bear'], graveyard: ['Lightning Bolt'] }]);
    const hi = bf(s, 'Hive of the Eye Tyrant'), [a, b] = perms(s, 'Lab Bear', 1), bolt = s.findAny('Lightning Bolt', 1);
    order(s); apply616(s);
    s.use(hi, 2, 0, { pay: n(4, 'Swamp') }); s.settle(); s.show('animated'); chars(s, hi);
    s.will(/target/i, asked(s, () => [hi]), 0);
    s.put('Fully Grown', 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show('Fully Grown resolved'); chars(s, hi);
    s.note('the turn-3 trigger has one possible target (Lightning Bolt); if nothing is asked the engine took it itself');
    s.will(/block with which/i, asked(s, () => [a, b]), 1); s.will(/blocks which/i, asked(s, () => 0), 1, true);
    s.will(/divide|assign/i, (q) => { s.note(`divide "${q.text}" parts ${q.parts.map((p) => p.label).join(' | ')} preset ${q.preset.join('/')}`); return q.parts.map(() => 2); }, 0);
    s.attack([hi]); s.show('attack trigger'); resolveStay(s); s.show('trigger resolved'); zone(s, 'exile', 1); zone(s, 'graveyard', 1); chars(s, hi);
    walk(s, 'main2'); s.show('after combat'); lives(s); chars(s, hi); zone(s, 'graveyard', 1);
    goTurn(s, 4, 'main1'); s.show('Opp turn 4'); chars(s, hi);
    goTurn(s, 5, 'main1'); s.show('turn 5'); chars(s, hi);
    s.use(hi, 2, 0, { pay: n(4, 'Swamp') }); s.settle(); s.show('animated again'); chars(s, hi);
    s.will(/target/i, asked(s, (q) => [q.among[0]]), 0);
    s.will(/block with which/i, asked(s, () => []), 1, true);
    s.attack([hi]); s.show('attack trigger 2'); resolveStay(s); s.show('trigger resolved'); zone(s, 'exile', 1); zone(s, 'graveyard', 1); chars(s, hi);
    walk(s, 'main2'); s.show('after combat 2'); lives(s); chars(s, hi);
  },
  'R4-100-b': () => {
    const s = new Stage('R4-100-b (probe of the blocks: the same attack, Opp names both creatures as blockers to see what each is offered)', [{ battlefield: ['Eladamri, Lord of Leaves', 'Lab Elf', ...n(9, 'Forest')], hand: ['Haldir, Lórien Lieutenant'] }, { battlefield: ['Lab Bear', 'Lab Elf', 'Forest', 'Mountain'] }]);
    const el = bf(s, 'Eladamri, Lord of Leaves'), me = bf(s, 'Lab Elf'), be = bf(s, 'Lab Bear', 1), oe = bf(s, 'Lab Elf', 1);
    order(s);
    s.put('Haldir, Lórien Lieutenant', 0, { x: 2 }, { pay: n(3, 'Forest') }); s.settle(); s.use(bf(s, 'Haldir, Lórien Lieutenant'), 2, 0, { pay: n(6, 'Forest') }); s.settle();
    s.will(/block with which/i, asked(s, () => [be, oe]), 1); s.will(/blocks which/i, asked(s, () => 0), 1, true);
    s.attack([el, me]); walk(s, 'declare_blockers'); s.show('after blocks'); s.note(`combat: ${JSON.stringify(s.snap?.overlay.combat, (_, v) => (typeof v === 'string' && s.t.cards[v] ? s.name(v) + (s.t.cards[v].controller ? ' (Opp)' : '') : v))}`);
  },
  'R4-105': () => {
    const s = new Stage('R4-105', [{ battlefield: ['Kolodin, Triumph Caster', ...n(11, 'Plains')], hand: ['Knight Paladin', 'Thunderhawk Gunship'] }, { battlefield: ['Lab Bear'] }]);
    order(s); apply616(s);
    s.will(/target/i, asked(s, () => ['p1']), 0);
    s.put('Knight Paladin', 0, {}, { pay: n(5, 'Plains') }); s.resolveTop(); s.show('Paladin resolved, triggers'); s.settle(); s.show('triggers resolved'); lives(s); const kp = bf(s, 'Knight Paladin'); chars(s, kp);
    s.put('Thunderhawk Gunship', 0, {}, { pay: n(6, 'Plains') }); s.resolveTop(); s.show('Gunship resolved, triggers'); s.settle(); s.show('triggers resolved'); const gs = bf(s, 'Thunderhawk Gunship'); chars(s, gs); for (const i of s.t.players[0].zones.battlefield.filter((i) => s.t.cards[i].isToken)) chars(s, i);
    s.will(/block with which/i, asked(s, () => []), 1);
    s.note('try: an Astartes Warrior attacks too'); s.attack([kp, gs, s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken)]); if (s.t.step !== 'declare_attackers') s.attack([kp, gs]); s.show('attack, trigger'); resolveStay(s); s.show('attack trigger resolved'); chars(s, kp); chars(s, gs);
    walk(s, 'main2'); s.show('after combat'); lives(s);
    s.to('next_turn'); s.show('next turn'); chars(s, kp); chars(s, gs);
  },
  'R4-106': () => {
    const s = new Stage('R4-106', [{ battlefield: ['Ozai, the Phoenix King', 'Lab Bear', 'Mountain', ...n(6, 'Swamp')], hand: ['Embercleave'] }, { battlefield: ['Lab Bear'] }]);
    const oz = bf(s, 'Ozai, the Phoenix King'), bear = bf(s, 'Lab Bear');
    order(s); apply616(s);
    const floating = () => s.note(`floating: ${JSON.stringify(s.snap?.pool)} tied: ${JSON.stringify(s.snap?.tied)}`);
    s.attack([oz]); s.show('attack, firebending'); resolveStay(s); s.show('firebending resolved'); floating(); chars(s, oz);
    s.will(/target/i, asked(s, () => [oz]), 0);
    s.put('Embercleave', 0, {}, { pay: ['Mountain'] }); s.show('Embercleave cast'); resolveStay(s); s.show('Embercleave resolved, trigger'); resolveStay(s); s.show('attached'); chars(s, oz); floating(); s.note(`step ${s.t.step}`);
    for (const sw of perms(s, 'Swamp')) s.use(sw, 0, 0, { pay: [] });
    s.show('swamps tapped'); floating(); chars(s, oz); s.note(`step ${s.t.step}`);
    s.will(/block with which/i, asked(s, (q) => [q.among[0]]), 1);
    walk(s, 'declare_blockers'); s.show('declare blockers'); floating(); chars(s, oz);
    walk(s, 'combat_damage'); s.show('first damage step'); floating(); lives(s);
    walk(s, 'main2'); s.show('main 2'); floating(); lives(s); chars(s, oz);
    s.will(/target/i, asked(s, () => [bear]), 0);
    s.use(bf(s, 'Embercleave'), 5, 0, { pay: [] }); s.show('equip activated'); s.settle(); s.show('equipped Bear'); floating(); chars(s, oz); chars(s, bear);
  },
  'R4-107': () => {
    const s = new Stage('R4-107', [{ battlefield: ['Lab Dragon', 'Lab Bear', ...n(9, 'Forest')], hand: ['Concordant Crossroads', 'Tyvar, the Pummeler'] }, { battlefield: ['Swamp', 'Swamp'], hand: ['Infernal Grasp'] }, { battlefield: ['Lab Bear'] }]);
    const dr = bf(s, 'Lab Dragon'), be = bf(s, 'Lab Bear'), cb = bf(s, 'Lab Bear', 2);
    order(s); apply616(s); noblock(s, 1); noblock(s, 2);
    s.put('Concordant Crossroads', 0, {}, { pay: ['Forest'] }); s.settle(); s.put('Tyvar, the Pummeler', 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show('both resolved'); const ty = bf(s, 'Tyvar, the Pummeler'); chars(s, ty); chars(s, cb);
    s.attack([ty, dr]); s.show('attack');
    s.use(ty, 1, 0, { pay: n(5, 'Forest') }); s.show('pump activated'); resolveStay(s); s.show('pump resolved'); for (const i of [ty, dr, be]) chars(s, i); s.note(`step ${s.t.step}`);
    give(s, 1);
    s.will(/target/i, asked(s, () => [ty]), 1);
    s.put('Infernal Grasp', 1, {}, { pay: ['Swamp', 'Swamp'] }); s.show('Grasp cast');
    give(s, 0);
    s.will(/tap/i, asked(s, () => [be]), 0);
    s.use(ty, 0, 0, {}); s.show('first ability activated'); resolveStay(s); s.show('first ability resolved'); chars(s, ty); chars(s, be); resolveStay(s); s.show('Grasp resolved'); lives(s); chars(s, ty); s.note(`step ${s.t.step}`);
    walk(s, 'main2'); s.show('after combat'); lives(s); chars(s, ty);
  },
  'R4-108': () => {
    const s = new Stage('R4-108', [{ battlefield: ['Fynn, the Fangbearer', 'Lab Bear', 'Lightning Greaves', ...n(5, 'Forest')], hand: ['Ohran Frostfang'] }, { battlefield: ['Lab Dragon', 'Mountain'], hand: ['Lightning Bolt'] }, {}, {}]);
    const fy = bf(s, 'Fynn, the Fangbearer'), be = bf(s, 'Lab Bear'), gr = bf(s, 'Lightning Greaves'), ld = bf(s, 'Lab Dragon', 1);
    order(s); apply616(s); noblock(s, 2); noblock(s, 3);
    const lib0 = s.t.players[0].zones.library.length;
    s.put('Ohran Frostfang', 0, {}, { pay: n(5, 'Forest') }); s.settle(); const fr = bf(s, 'Ohran Frostfang'); chars(s, fr);
    s.will(/target/i, asked(s, () => [fr]), 0);
    s.use(gr, 1, 0, {}); s.settle(); s.show('equipped'); chars(s, fr);
    s.will(/block with which/i, asked(s, () => [ld]), 1); s.will(/blocks which/i, asked(s, (q) => q.options.findIndex((o) => /Bear/.test(o))), 1);
    s.attack([fr, be]); s.show('attack'); chars(s, fr); chars(s, be);
    s.note('probe: Opp begins Lightning Bolt to see what may be targeted, then takes it back (the line has no Bolt)');
    give(s, 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'], hold: true }); s.act({ kind: 'cancel', seat: 1 }, 'cancels the Bolt');
    s.act({ kind: 'hold', seat: 1, on: false }, 'lowers the hand');
    walk(s, 'declare_blockers'); s.show('blockers'); chars(s, fr); chars(s, be);
    walk(s, 'combat_damage'); s.show('damage, triggers'); s.settle(); walk(s, 'main2'); s.show('after combat'); lives(s); s.note(`Opp poison: ${JSON.stringify(s.t.players[1].poison ?? s.t.players[1].counters)}; cards drawn ${lib0 - s.t.players[0].zones.library.length}`); zone(s, 'graveyard'); zone(s, 'graveyard', 1); zone(s, 'hand', 1);
  },
  'R4-109': () => {
    const s = new Stage('R4-109', [{ battlefield: ['Adeline, Resplendent Cathar', 'Mountain', 'Mountain', ...n(3, 'Plains'), 'Forest'], command: ['Kitt Kanto, Mayhem Diva'], hand: ['Boros Charm'] }, {}, {}, {}]);
    const ad = bf(s, 'Adeline, Resplendent Cathar'), kitt = s.findAny('Kitt Kanto, Mayhem Diva', 0);
    order(s); apply616(s); noblock(s, 1); noblock(s, 2); noblock(s, 3);
    const cit = () => s.t.players[0].zones.battlefield.find((i) => /Citizen/.test(s.name(i)));
    s.put('Kitt Kanto, Mayhem Diva', 0, {}, { from: 'command', pay: ['Mountain', 'Forest', 'Plains', 'Plains'] }); s.resolveTop(); s.show('Kitt resolved'); s.settle(); s.show('ETB resolved'); chars(s, ad);
    s.will(/tap 2 untapped creatures you control\?/i, asked(s, () => true), 0);
    s.will(/choose 2 untapped creatures/i, asked(s, () => [kitt, cit()]), 0);
    s.will(/target creature/i, asked(s, () => [ad]), 0);
    adv(s, 'beginning_of_combat'); s.show('beginning of combat'); s.settle(); s.show('Kitt trigger and follow-up resolved'); chars(s, ad); chars(s, kitt); chars(s, cit());
    s.attack([ad], 1); s.show('Adeline attacks, trigger'); resolveStay(s); s.show('tokens'); chars(s, ad); for (const i of s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Human')) chars(s, i);
    s.will(/choose .*Boros|mode/i, /double strike/i, 0); s.will(/choose a target for Boros/i, asked(s, () => [ad]), 0);
    s.put('Boros Charm', 0, {}, { pay: ['Mountain', 'Plains'] }); resolveStay(s); s.show('Charm resolved'); chars(s, ad); s.note(`step ${s.t.step}`);
    walk(s, 'combat_damage'); s.show('first damage step'); lives(s);
    walk(s, 'main2'); s.show('after combat'); lives(s);
  },
  'R4-110': () => {
    const s = new Stage('R4-110', [{ battlefield: ["Smuggler's Copter", 'Lab Elf', ...n(5, 'Island')], hand: ['Mockingbird', 'Kitesail Larcenist'] }, { battlefield: ['Lab Dragon', 'Mountain', 'Mountain'], hand: ['Lightning Bolt'] }]);
    const co = bf(s, "Smuggler's Copter"), elf = bf(s, 'Lab Elf'), ld = bf(s, 'Lab Dragon', 1), mb = s.findAny('Mockingbird', 0);
    order(s); apply616(s);
    s.will(/crew/i, asked(s, () => [elf]), 0);
    s.use(co, 3, 0, {}); s.settle(); s.show('crewed'); chars(s, co);
    s.will(/as a copy|Mockingbird/i, asked(s, (q) => q.kind === 'may' ? true : [co]), 0);
    s.put('Mockingbird', 0, { x: 1 }, { pay: n(2, 'Island') }); s.settle(); s.show('Mockingbird resolved'); chars(s, mb);
    s.will(/target/i, asked(s, (q) => [co, ld].filter((i) => q.among.includes(i)).slice(0, q.max)), 0, true);
    s.put('Kitesail Larcenist', 0, {}, { pay: n(3, 'Island') }); s.resolveTop(); s.show('Larcenist resolved, trigger'); s.settle(); s.show('trigger resolved'); const la = bf(s, 'Kitesail Larcenist'); for (const i of [co, ld, mb, la]) chars(s, i);
    s.abilities(co); s.note('abilities of the Copter now:'); granted(s, co); s.note('abilities of the Dragon now:'); granted(s, ld);
    give(s, 1);
    s.will(/target/i, asked(s, () => [la]), 1);
    s.will(/ward|pay/i, asked(s, (q) => q.kind === 'pay' ? { sources: s.sources(['Mountain'], 1).map((g) => ({ iid: g.iid, index: g.index })) } : true), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast, ward'); s.resolveTop(); s.show('ward resolved'); s.settle(); s.show('Bolt resolved'); zone(s, 'graveyard'); for (const i of [co, ld, mb]) chars(s, i); s.note(`step ${s.t.step}`);
  },
});
