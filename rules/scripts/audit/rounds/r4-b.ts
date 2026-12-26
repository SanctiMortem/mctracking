// @ts-nocheck
// a transcript script, run with tsx
import { withGrantedAbilities } from '@/rules/engine/statics';
import { Stage, play } from '../stage';
import { strictSources } from '../../../engine/manaSources';

const n = (k: number, c: string) => Array(k).fill(c) as string[];
const lives = (s: Stage) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}${p.lost ? ' (lost)' : ''}`).join(', ')}`);
const bf = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.find((i) => s.name(i) === name || s.name(i).split(' // ').includes(name));
const perms = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.filter((i) => s.name(i) === name);
const zone = (s: Stage, z: string, seat = 0) => s.note(`${s.t.players[seat].name} ${z}: ${s.t.players[seat].zones[z].map((i) => s.name(i)).join(', ') || 'empty'}`);
const chars = (s: Stage, iid: string) => {
  if (!iid || !s.zoneOf(iid)) { s.note('(not there)'); return; }
  const card = s.t.cards[iid];
  if (s.zoneOf(iid) !== 'battlefield') { s.note(`${s.name(iid)} is in ${s.zoneOf(iid)}`); return; }
  s.note(`${s.name(iid)}: ${JSON.stringify(s.chars(iid))} counters ${JSON.stringify(card.counters)}${card.tapped ? ' TAPPED' : ''} damage ${s.snap?.overlay.damage?.[iid] ?? 0} controller ${s.t.players[card.controller].name}`);
};
const idx = (s: Stage, iid: string, f: (a: any) => boolean = (a) => a.kind === 'activated' && !a.isManaAbility, face = 0) => s.behaviourOf(s.t.cards[iid].copyOf ?? s.t.cards[iid].defId).faces[face].abilities.findIndex(f);
const hold = (s: Stage, seat = 1) => s.act({ kind: 'hold', seat, mode: 'all' }, 'raises a hand (hold all)');
const lower = (s: Stage, seat = 1) => s.act({ kind: 'hold', seat, on: false }, 'lowers the hand');
const give = (s: Stage, seat = 1) => { hold(s, seat); if (s.snap?.stack.priority !== seat) s.pass(); s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`); };
const order = (s: Stage, ...res: RegExp[]) => s.will(/order your/i, (q: any) => { const rank = (l: string) => { const k = res.findIndex((r) => r.test(l)); return k < 0 ? res.length : k; }; return [...q.items].sort((a: any, b: any) => rank(a.label) - rank(b.label)).map((i: any) => i.id); }, undefined, true);
const pick = (s: Stage, ...names: string[]) => (q) => { s.note(`offered to ${s.t.players[s.snap!.pending!.seat].name}: ${(q.among ?? []).map((i) => `${s.label(i)}`).join(', ')}`); const used = new Set(); return names.map((nm) => { const got = q.among.find((i) => !used.has(i) && (i === nm || s.label(i) === nm)); if (!got) s.note(`SCRIPT? ${nm} not offered`); used.add(got); return got; }).filter(Boolean); };
const adv = (s: Stage, until: string) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until }, `goes to ${until}`); s.replies(); s.note(`now turn ${s.t.turn} ${s.t.step}, active ${s.t.players[s.t.activeSeat].name}`); return s; };
const noblock = (s: Stage, seat = 1) => s.will(/block/i, () => [], seat, true);
/** Pass by hand, a hand raised each time, until the step (so that nothing is skipped). */
const walk = (s: Stage, until: string, max = 60) => { for (let i = 0; i < max && s.t.step !== until && !s.crashed; i++) { if (s.snap?.pending) { s.replies(); continue; } for (const p of s.t.players) if (!p.lost) s.act({ kind: 'hold', seat: p.seat, mode: 'all' }, 'raises a hand'); const pr = s.snap?.stack.priority; if (pr === null || pr === undefined) { adv(s, until); continue; } s.act({ kind: 'pass', seat: pr }, 'pass'); } for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, on: false }, 'lowers the hand'); s.note(`walked to: turn ${s.t.turn} ${s.t.step}`); return s; };
/** Go to turn t: passing where another seat holds priority; stops at its first main phase, or with something on the stack there. */
const toTurn = (s: Stage, t: number, step = 'main1') => { for (let i = 0; i < 60 && !s.crashed; i++) { if (s.snap?.pending) { if (s.t.turn === t && s.t.step === step) break; s.replies(); continue; } if (s.t.turn === t && s.t.step === step) break; const pr = s.snap?.stack.priority; if (pr !== null && pr !== undefined && (s.snap.stack.items.length || pr !== s.t.activeSeat)) { s.act({ kind: 'pass', seat: pr }, 'pass'); continue; } s.act({ kind: 'advance', seat: s.t.activeSeat, until: s.t.turn === t ? step : 'next_turn' }, 'goes on'); } s.note(`turn ${s.t.turn} ${s.t.step} active ${s.t.players[s.t.activeSeat].name}`); return s; };
/** On to this step of turn t, passing for whoever holds priority when the step would not move on. */
const goTurn = (s: Stage, t: number, step: string) => { for (let i = 0; i < 60 && !(s.t.turn === t && s.t.step === step) && !s.crashed; i++) { if (s.snap?.pending) { s.replies(); continue; } const was = `${s.t.turn} ${s.t.step}`, pr = s.snap?.stack.priority; if (pr !== null && pr !== undefined && pr !== s.t.activeSeat) { s.act({ kind: 'pass', seat: pr }, 'pass'); continue; } s.act({ kind: 'advance', seat: s.t.activeSeat, until: s.t.turn === t ? step : 'next_turn' }, 'goes on'); if (`${s.t.turn} ${s.t.step}` === was && !s.snap?.pending && pr !== null && pr !== undefined) s.act({ kind: 'pass', seat: pr }, 'pass'); } s.note(`turn ${s.t.turn} ${s.t.step} active ${s.t.players[s.t.activeSeat].name}`); return s; };
const asked = (s: Stage, fn: (q: any) => any) => (q: any) => { const opts = q.options ?? (q.among ?? q.cards ?? []).map((i: string) => s.label(i)); s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify(opts)}`); return fn(q); };
const floating = (s: Stage) => s.note(`floating: ${JSON.stringify(s.snap?.pool)} tied: ${JSON.stringify(s.snap?.tied)}`);
const sourceIdx = (s: Stage, iid: string) => { const all = strictSources({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, s.t.cards[iid].controller).filter((x) => x.iid === iid); s.note(`a mana ability the engine lists for ${s.name(iid)} (one per permanent): ${all.map((x) => `ability #${x.index} makes ${JSON.stringify(x.makes)}${x.options ? ` of ${x.options}` : ''}`).join('; ') || 'nothing'}`); return all[0]?.index; };
/** Resolve the top of the stack with every hand raised, so that the step is not left behind. */
const resolveStay = (s: Stage) => { const top = s.snap?.stack.items.at(-1)?.id; for (let i = 0; i < 10 && top && s.snap?.stack.items.some((x) => x.id === top) && !s.crashed; i++) { if (s.snap.pending) { s.replies(); continue; } for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, mode: 'all' }, 'raises a hand'); const pr = s.snap.stack.priority; if (pr === null || pr === undefined) break; s.act({ kind: 'pass', seat: pr }, 'pass'); } s.replies(); return s; };
const manaIdx = (s: Stage, iid: string) => idx(s, iid, (a) => a.kind === 'activated' && a.isManaAbility);
const deals = (s: Stage) => s.will(/^Combat damage/, 'Deal combat damage', undefined, true);
const tried = (s: Stage, f: () => unknown) => { f(); if (s.snap?.pending) { s.act({ kind: 'cancel', seat: s.snap.pending.seat }, 'cancels'); } };

play({
  'R4-029': () => {
    const s = new Stage('R4-029', [{ battlefield: ['Fire Nation Turret', 'Emperor of Bones', 'Swamp', 'Swamp'] }, { graveyard: ['Lab Dragon'] }]);
    const em = bf(s, 'Emperor of Bones'), tu = bf(s, 'Fire Nation Turret'), dr = s.findAny('Lab Dragon', 1);
    order(s); noblock(s);
    s.will(/target/i, (q) => { s.note(`target offered: ${q.among.map((i) => `${s.label(i)}`).join(', ')}`); return [q.among.includes(dr) ? dr : em]; }, 0, true);
    adv(s, 'beginning_of_combat'); s.show('beginning of combat triggers'); s.settle(); s.show('both resolved'); chars(s, em); zone(s, 'exile', 1); zone(s, 'graveyard', 1);
    s.abilities('Emperor of Bones');
    s.use(em, idx(s, em, (a) => /adapt/i.test(JSON.stringify(a))), 0, { pay: ['Swamp', 'Swamp'] }); s.show('adapt on the stack'); s.resolveTop(); s.show('adapt resolved'); s.settle(); s.show('counter trigger resolved'); chars(s, em); chars(s, dr); s.note(`step ${s.t.step}`);
    s.attack([em, dr]); s.show('attackers declared'); s.settle(); s.show('firebending resolved'); chars(s, em); chars(s, dr); s.note(`step ${s.t.step}`);
    walk(s, 'combat_damage');
    s.show('after damage'); lives(s);
    s.abilities('Fire Nation Turret');
    s.use(tu, idx(s, tu, (a) => a.kind === 'activated'), 0, { pay: [] }); s.resolveTop(); s.show('charge ability'); chars(s, tu);
    walk(s, 'main2'); s.show('main 2'); chars(s, tu);
    walk(s, 'end'); s.show('end step'); s.settle(); s.show('end'); zone(s, 'exile', 1); zone(s, 'graveyard', 1); zone(s, 'battlefield', 0); chars(s, em);
  },
  'R4-030': () => {
    const s = new Stage('R4-030', [{ battlefield: [...n(3, 'Forest'), 'Evolving Wilds'], hand: ['Mossborn Hydra', 'Commercial District'], library: ['Sol Ring'] }, {}, {}]);
    const w = bf(s, 'Evolving Wilds');
    order(s, /Hydra|double|counter/i, /surveil/i);
    s.put('Mossborn Hydra', 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show('Hydra resolved'); const h = bf(s, 'Mossborn Hydra'); chars(s, h);
    s.will(/surveil/i, (q) => { s.note(`surveil shows: ${(q.cards ?? []).map((i) => s.name(i)).join(', ')}`); return q.kind === 'order_library' ? { top: [], away: q.cards } : true; }, 0);
    s.land('Commercial District'); s.show('District played, triggers'); chars(s, bf(s, 'Commercial District'));
    s.resolveTop(); s.show('surveil resolved'); zone(s, 'graveyard'); chars(s, h);
    s.abilities('Evolving Wilds');
    s.will(/search/i, ['Forest'], 0);
    s.use(w, idx(s, w), 0, { pay: [] }); s.show('Wilds activated'); s.resolveTop(); s.show('Wilds resolved, new trigger'); chars(s, h);
    s.resolveTop(); s.show('first of the Hydra triggers resolved'); chars(s, h); s.resolveTop(); s.show('second resolved'); chars(s, h); s.settle(); s.show('end');
  },
  'R4-031': () => {
    const s = new Stage('R4-031', [{ battlefield: ['Determined Iteration', 'Miirym, Sentinel Wyrm', ...n(5, 'Mountain')], hand: ['Goldspan Dragon', 'Abrade'] }, { battlefield: ['Lab Bear'] }]);
    const bear = bf(s, 'Lab Bear', 1);
    order(s); noblock(s);
    s.put('Goldspan Dragon', 0, {}, { pay: n(5, 'Mountain') }); s.resolveTop(); s.show('Dragon resolved, Miirym trigger'); s.settle(); s.show('Miirym token'); zone(s, 'battlefield');
    s.will(/populate/i, (q) => { s.note(`populate offers: ${q.among.map((i) => `${s.label(i)}${s.t.cards[i].isToken || s.t.cards[i].token ? ' (token)' : ''}`).join(', ')}`); return [q.among[0]]; }, 0, true);
    adv(s, 'beginning_of_combat'); s.show('beginning of combat'); s.settle(); s.show('populated'); for (const i of perms(s, 'Goldspan Dragon')) chars(s, i);
    s.attack(perms(s, 'Goldspan Dragon')); s.show('attack triggers'); s.settle(); s.show('triggers resolved'); s.note(`Treasures: ${perms(s, 'Treasure').length}`);
    walk(s, 'main2'); s.show('main 2'); lives(s); s.note(`Treasures: ${perms(s, 'Treasure').length}`);
    s.abilities('Treasure');
    s.use(perms(s, 'Treasure')[0], 1, 0, { color: 'R' }); s.show('Treasure sacrificed for red'); s.note(`Treasures: ${perms(s, 'Treasure').length}`);
    s.will(/choose 1 for|mode|Abrade/i, /damage/i, 0); s.will(/target/i, [bear], 0);
    s.put('Abrade', 0, {}, { pay: [] }); s.show('Abrade cast'); s.settle(); s.show('Abrade resolved'); zone(s, 'graveyard', 1); zone(s, 'graveyard');
    walk(s, 'end'); s.show('end step'); for (const i of perms(s, 'Goldspan Dragon')) chars(s, i); s.settle(); s.show('end'); zone(s, 'battlefield'); zone(s, 'graveyard'); for (const i of perms(s, 'Goldspan Dragon')) chars(s, i);
  },
  'R4-032': () => {
    const s = new Stage('R4-032', [{ battlefield: ['Karlach, Fury of Avernus', 'Elturel Survivors'] }, { battlefield: n(3, 'Forest') }, { battlefield: ['Forest'] }, { battlefield: n(5, 'Forest') }]);
    const su = bf(s, 'Elturel Survivors');
    order(s, /Karlach|untap|first strike/i, /myriad/i);
    for (const k of [1, 2, 3]) noblock(s, k);
    s.will(/myriad/i, (q) => { s.note(`myriad question to You: ${q.kind} "${q.text}" ${JSON.stringify(q.options ?? (q.among ?? []).map((i) => s.label(i)))}`); if (q.kind === 'may') return true; if (q.kind === 'choose_option') { const k = q.options.findIndex((o) => !/planeswalker|don|no /i.test(o)); return Math.max(0, k); } return (q.among ?? []).slice(0, Math.max(1, q.min)); }, 0, true);
    const toks = () => s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Elturel Survivors');
    const where = () => { s.note(`attacking: ${JSON.stringify((s.snap?.overlay.combat?.attackers ?? s.snap?.overlay.attackers ?? []), (_, v) => (typeof v === 'string' && s.t.cards[v] ? s.name(v) : v))}`); for (const i of toks()) chars(s, i); };
    s.attack(['Elturel Survivors']); s.show('attack, triggers'); s.resolveTop(); s.show('myriad resolved'); where(); s.resolveTop(); s.show('Karlach resolved'); where();
    const second = [];
    s.will(/attack with which/i, (q) => { s.note(`asked "${q.text}" offered ${q.among.map((i) => `${s.label(i)}${s.t.cards[i].isToken ? ' token' : ''}`).join(', ')}`); return [su]; }, 0);
    s.will(/attacks whom/i, 'Cara', 0);
    walk(s, 'end_of_combat'); s.show('end of first combat damage'); lives(s); for (const i of toks()) chars(s, i);
    walk(s, 'declare_attackers'); s.show('second combat attack'); zone(s, 'exile'); lives(s);
    s.resolveTop(); s.show('myriad 2 resolved'); where(); s.settle(); s.show('triggers settled'); where();
    lives(s); zone(s, 'battlefield'); zone(s, 'exile');
  },
  'R4-033': () => {
    const s = new Stage('R4-033', [{ battlefield: ['Nelly Borca, Impulsive Accuser', 'Aurelia, the Law Above'] }, { battlefield: ['Skyhunter Skirmisher', 'Lab Bear', 'Lab Elf'] }, {}, {}]);
    const sk = bf(s, 'Skyhunter Skirmisher', 1);
    const hands = () => s.note(`hands: ${s.t.players.map((p) => `${p.name} ${p.zones.hand.length}`).join(', ')}`);
    order(s); deals(s); for (const k of [1, 2, 3]) noblock(s, k); s.will(/block/i, () => [], 0, true);
    s.will(/target/i, [sk], 0);
    hands(); s.attack(['Nelly Borca, Impulsive Accuser', 'Aurelia, the Law Above']); s.show('attack trigger'); s.settle(); s.show('trigger resolved'); chars(s, sk); hands();
    walk(s, 'main2'); s.show('damage'); lives(s); hands();
    for (let i = 0; i < 40 && !(s.t.turn === 4 && s.t.step === 'beginning_of_combat'); i++) { if (s.snap?.pending) s.replies(); else s.act({ kind: 'advance', seat: s.t.activeSeat, until: s.t.turn === 4 ? 'beginning_of_combat' : 'next_turn' }, 'goes on'); }
    s.show('Opp turn, beginning of combat'); hands();
    if (!s.snap?.pending) s.act({ kind: 'advance', seat: 1, until: 'declare_attackers' }, 'goes to attacks');
    const el = bf(s, 'Lab Elf', 1), be = bf(s, 'Lab Bear', 1);
    chars(s, sk);
    s.note('try: attack without the Skirmisher'); s.reply([el, be]); s.show('after that try'); s.note(`step ${s.t.step}`);
    const whom = () => { if (s.snap?.pending && /attack whom/i.test(s.question.text)) s.reply('Split them up'); for (let i = 0; i < 5 && s.snap?.pending && /attacks whom/.test(s.question.text); i++) s.reply(/Bear/.test(s.question.text) ? 'Dani' : 'Cara'); };
    whom();
    s.note('now all three; each creature is asked in turn, and the Skirmisher\'s options show whether You may be chosen');
    if (s.snap?.pending && /with which/.test(s.question.text)) s.reply([sk, el, be]);
    whom();
    s.show('attack'); hands();
    s.settle(); s.show('attack triggers resolved'); hands(); lives(s);
    s.show('after damage'); hands(); lives(s);
  },
  'R4-033-b': () => {
    const s = new Stage('R4-033-b (the same turn-4 position, the other illegal attack handed in directly)', [{ battlefield: ['Nelly Borca, Impulsive Accuser', 'Aurelia, the Law Above'] }, { battlefield: ['Skyhunter Skirmisher', 'Lab Bear', 'Lab Elf'] }, {}, {}]);
    const sk = bf(s, 'Skyhunter Skirmisher', 1), el = bf(s, 'Lab Elf', 1), be = bf(s, 'Lab Bear', 1);
    order(s); deals(s); for (const k of [1, 2, 3]) noblock(s, k); s.will(/block/i, () => [], 0, true); s.will(/target/i, [sk], 0);
    s.attack(['Nelly Borca, Impulsive Accuser', 'Aurelia, the Law Above']); s.settle(); walk(s, 'main2');
    for (let i = 0; i < 40 && !(s.t.turn === 4 && s.t.step === 'beginning_of_combat'); i++) { if (s.snap?.pending) s.replies(); else s.act({ kind: 'advance', seat: s.t.activeSeat, until: s.t.turn === 4 ? 'beginning_of_combat' : 'next_turn' }, 'goes on'); }
    s.note(`turn ${s.t.turn} ${s.t.step}`);
    s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [{ iid: sk, defender: 0 }, { iid: el, defender: 2 }, { iid: be, defender: 3 }] }, 'attacks with Skirmisher at You, Elf at Cara, Bear at Dani'); s.show('after that try');
    s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [{ iid: el, defender: 2 }, { iid: be, defender: 3 }] }, 'attacks without the Skirmisher'); s.show('after that try');
  },
  'R4-034': () => {
    const s = new Stage('R4-034', [{ battlefield: ['Sabotender'], hand: ['Bristling Backwoods'] }, {}, {}]);
    s.setup({ type: 'life', seat: 1, delta: -39 }); lives(s);
    order(s, /^Bristling Backwoods/i, /^Sabotender/i); noblock(s, 2);
    s.will(/which opponent|target/i, pick(s, 'p1'), 0);
    s.land('Bristling Backwoods'); s.show('triggers'); chars(s, bf(s, 'Bristling Backwoods'));
    s.resolveTop(); s.show('first resolved'); lives(s); s.settle(); s.show('settled'); lives(s);
    s.will(/which creatures/i, pick(s, 'Sabotender'), 0, true);
    s.attack(['Sabotender'], 2); s.settle(); s.show('after combat'); lives(s);
  },
  'R4-035': () => {
    const s = new Stage('R4-035', [{ battlefield: ['Lab Bear', 'Lab Elf', ...n(5, 'Mountain')], hand: ['There and Back Again', 'Lightning Bolt'], library: ['Forest', 'Forest', 'Blood Crypt'] }, { battlefield: ['Lab Dragon'] }]);
    const drg = bf(s, 'Lab Dragon', 1), bear = bf(s, 'Lab Bear');
    order(s); deals(s);
    s.will(/target/i, [drg], 0); s.will(/ring/i, pick(s, 'Lab Bear'), 0, true);
    const saga = s.findAny('There and Back Again', 0);
    s.put(saga, 0, {}, { pay: n(5, 'Mountain') }); s.resolveTop(); s.show('Saga resolved, chapter I'); chars(s, saga); s.settle(); s.show('chapter I resolved'); chars(s, bear);
    s.will(/attack/i, () => [], 1, true); s.will(/block/i, () => [], 0, true); s.will(/search/i, pick(s, 'Blood Crypt'), 0); s.will(/2 life/i, true, 0);
    s.attack(['Lab Elf']);
    s.note('try: Lab Dragon blocks Lab Elf'); tried(s, () => s.block([['Lab Dragon', 'Lab Elf']])); s.show('after the try'); s.note(`step ${s.t.step}`);
    if (s.t.step === 'declare_attackers') { noblock(s); s.block([]); }
    walk(s, 'main2'); s.show('combat over'); lives(s);
    toTurn(s, 5); s.show('turn 5 main phase begins'); chars(s, saga); s.settle(); s.show('chapter II resolved'); lives(s); chars(s, saga); chars(s, bf(s, 'Blood Crypt'));
    toTurn(s, 7); s.show('turn 7 main phase begins'); chars(s, saga); s.resolveTop(); s.show('chapter III resolved'); chars(s, saga); s.settle(); s.show('settled'); chars(s, saga);
    const sm = bf(s, 'Smaug'); chars(s, sm);
    s.rules = s.rules.filter((r) => !/block/.test(String(r.when)));
    s.will(/block/i, () => [drg], 1); s.will(/block|which attacker/i, () => [sm], 1); s.will(/block/i, () => [], 0, true);
    s.attack([sm]); s.show('Smaug attacks'); s.block([['Lab Dragon', sm]]); s.show('Dragon blocks Smaug'); walk(s, 'end_of_combat'); s.show('damage'); chars(s, sm); chars(s, drg); zone(s, 'graveyard', 1); lives(s);
    walk(s, 'main2'); s.show('main 2'); chars(s, sm);
    s.will(/target/i, [sm], 0);
    s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.settle(); s.show('Bolt and after'); zone(s, 'graveyard'); s.note(`Treasures: ${perms(s, 'Treasure').length}`);
  },
  'R4-036': () => {
    const s = new Stage('R4-036', [{ battlefield: ['Guardian Project', ...n(5, 'Forest'), 'Evolving Wilds'], hand: ['Scute Swarm', 'Llanowar Elves', 'Forest'] }, {}]);
    const w = bf(s, 'Evolving Wilds');
    order(s);
    const lib = () => s.note(`hand: ${s.t.players[0].zones.hand.map((i) => s.name(i)).join(', ')}; library ${s.t.players[0].zones.library.length}; Scute Swarms ${perms(s, 'Scute Swarm').length}, Insects ${perms(s, 'Insect').length}`);
    lib();
    s.put('Scute Swarm', 0, {}, { pay: n(3, 'Forest') }); s.resolveTop(); s.show('Swarm resolved, Project trigger'); lib();
    s.will(/search/i, ['Forest'], 0);
    s.use(w, idx(s, w), 0, { pay: [] }); s.resolveTop(); s.show('Wilds resolved'); s.resolveTop(); s.show('Swarm trigger resolved'); lib(); s.resolveTop(); s.show('Project trigger resolved'); lib();
    for (const i of perms(s, 'Scute Swarm')) chars(s, i);
    s.land('Forest'); s.show('Forest played'); s.settle(); s.show('settled'); lib();
    s.put('Llanowar Elves', 0, {}, { pay: ['Forest'] }); s.settle(); s.show('end'); lib();
  },
  'R4-037': () => {
    const s = new Stage('R4-037', [{ battlefield: ['Savage Ventmaw', 'Noble Hierarch'], hand: ['Inferno Titan'] }, {}, {}]);
    const v = bf(s, 'Savage Ventmaw'), h = bf(s, 'Noble Hierarch');
    order(s); noblock(s, 1); noblock(s, 2); deals(s);
    s.attack(['Savage Ventmaw']); s.show('attack triggers'); s.resolveTop(); s.show('first resolved'); floating(s); for (let i = 0; i < 6 && s.snap?.stack.items.length; i++) { for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, mode: 'all' }, 'raises a hand'); s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass'); } s.show('second resolved'); floating(s); chars(s, v); s.note(`step ${s.t.step}`);
    s.abilities('Noble Hierarch');
    s.use(h, manaIdx(s, h), 0, { color: 'U' }); s.show('Hierarch tapped for blue'); floating(s);
    walk(s, 'declare_blockers'); s.show('declare blockers step'); floating(s);
    walk(s, 'main2'); s.show('main 2'); floating(s); lives(s);
    s.will(/target/i, asked(s, () => ['p1', 'p2']), 0);
    s.will(/divide/i, (q) => { s.note(`parts: ${q.parts.map((p) => p.label).join(' | ')}; preset ${q.preset.join('/')}`); return q.parts.map((p) => (/Cara/.test(p.label) ? 2 : 1)); }, 0);
    s.put('Inferno Titan', 0, {}, { pay: [] }); floating(s); s.resolveTop(); s.show('Titan resolved, trigger'); floating(s); s.settle(); s.show('end'); lives(s); floating(s);
  },
  'R4-038': () => {
    const s = new Stage('R4-038', [{ battlefield: ['Chocobo Racetrack', 'Exploration', 'Forest', 'Mountain'], hand: ['Izzet Boilerworks', 'Forest'] }, {}]);
    order(s, /Boilerworks \(trigger\)|return/i, /Racetrack|Bird/i);
    s.will(/return|Boilerworks/i, asked(s, (q) => { if (q.kind === 'may') return true; return [q.among.find((i) => s.label(i) === 'Forest')]; }), 0);
    s.land('Izzet Boilerworks'); s.show('Boilerworks played'); chars(s, bf(s, 'Izzet Boilerworks'));
    s.resolveTop(); s.show('first resolved'); const birds = () => s.t.players[0].zones.battlefield.filter((i) => /Bird/.test(s.name(i))); for (const i of birds()) chars(s, i);
    s.resolveTop(); s.show('second resolved'); zone(s, 'hand'); s.settle(); for (const i of birds()) chars(s, i);
    s.land('Forest'); s.show('second land'); s.resolveTop(); s.show('one resolved'); s.settle(); s.show('both resolved'); for (const i of birds()) chars(s, i); zone(s, 'hand');
    s.note('try: third land'); s.land('Forest'); s.show('after the try'); zone(s, 'hand');
  },
  'R4-039': () => {
    const s = new Stage('R4-039', [{ battlefield: ['Elemental Bond', 'The Great Henge', ...n(4, 'Mountain')], hand: ['Captain Lannery Storm', 'Hissing Iguanar'] }, { battlefield: n(3, 'Forest'), hand: ['Collective Resistance'] }]);
    const henge = bf(s, 'The Great Henge'), bond = bf(s, 'Elemental Bond'), lib0 = s.t.players[0].zones.library.length;
    const drawn = () => s.note(`cards drawn so far: ${lib0 - s.t.players[0].zones.library.length}; hand ${s.t.players[0].zones.hand.map((i) => s.name(i)).join(', ')}`);
    order(s);
    s.abilities('The Great Henge');
    s.use(henge, manaIdx(s, henge), 0); s.show('Henge tapped'); floating(s); lives(s);
    s.put('Captain Lannery Storm', 0, {}, { pay: ['Mountain'] }); s.show('Lannery cast'); s.resolveTop(); s.show('Lannery resolved, triggers'); s.settle(); s.show('settled'); const lan = bf(s, 'Captain Lannery Storm'); chars(s, lan); drawn();
    s.put('Hissing Iguanar', 0, {}, { pay: n(3, 'Mountain') }); s.resolveTop(); s.show('Iguanar resolved, triggers'); const ig = bf(s, 'Hissing Iguanar'); chars(s, ig);
    give(s);
    s.will(/choose .* for Collective|mode/i, asked(s, (q) => q.options.map((o, i) => [o, i]).filter(([o]) => /artifact|enchantment/i.test(o)).map(([, i]) => String(i))), 1);
    s.will(/artifact/i, asked(s, () => [henge]), 1); s.will(/enchantment/i, asked(s, () => [bond]), 1);
    s.put('Collective Resistance', 1, {}, { pay: n(3, 'Forest') }); s.show('Resistance cast');
    s.resolveTop(); s.show('Resistance resolved'); zone(s, 'graveyard'); zone(s, 'graveyard', 1); s.settle(); s.show('triggers resolved'); chars(s, ig); drawn();
  },
  'R4-040': () => {
    const s = new Stage('R4-040', [{ battlefield: ['The Ozolith', 'Lab Bear', ...n(5, 'Forest')], hand: ['Solid Ground'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }, {}]);
    const oz = bf(s, 'The Ozolith'), bear = bf(s, 'Lab Bear'), f5 = perms(s, 'Forest')[4];
    order(s); noblock(s, 1); noblock(s, 2); deals(s);
    s.will(/earthbend|Solid Ground/i, asked(s, () => [f5]), 0);
    s.put('Solid Ground', 0, {}, { pay: n(4, 'Forest') }); s.resolveTop(); s.show('Solid Ground resolved, trigger'); s.settle(); s.show('earthbend resolved'); chars(s, f5);
    give(s);
    s.will(/target/i, asked(s, () => [f5]), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); s.resolveTop(); s.show('Swords resolved, triggers'); lives(s); zone(s, 'exile'); s.settle(); s.show('triggers resolved'); chars(s, f5); chars(s, oz);
    s.will(/choose a target for The Ozolith/i, asked(s, () => [bear]), 0);
    s.will(/move all counters/i, asked(s, () => true), 0);
    s.will(/attack with which/i, pick(s, 'Lab Bear'), 0, true); s.will(/attacks whom/i, 'Opp', 0, true);
    adv(s, 'beginning_of_combat'); s.show('beginning of combat'); s.settle(); s.show('Ozolith resolved'); chars(s, bear); chars(s, oz);
    if (s.t.step === 'beginning_of_combat') { s.attack(['Lab Bear']); s.settle(); walk(s, 'main2'); } s.show('after combat'); lives(s); chars(s, bear);
  },
  'R4-041': () => {
    const s = new Stage('R4-041', [{ battlefield: ['Ramunap Excavator', ...n(3, 'Forest')], hand: ['Spelunking'], graveyard: ['Evolving Wilds'], library: ['Cave of the Frost Dragon'] }, {}]);
    order(s);
    s.will(/Spelunking.*put a land/i, asked(s, (q) => q.kind === 'may' ? true : [q.among.find((i) => s.label(i) === 'Cave of the Frost Dragon')]), 0, true);
    s.will(/616|which do you apply/i, asked(s, (q) => Math.max(0, (q.options ?? []).findIndex((o) => /untapped/i.test(o)))), 0, true);
    s.put('Spelunking', 0, {}, { pay: n(3, 'Forest') }); s.resolveTop(); s.show('Spelunking resolved, trigger'); s.settle(); s.show('trigger resolved'); lives(s); chars(s, bf(s, 'Cave of the Frost Dragon')); zone(s, 'hand');
    s.land('Evolving Wilds'); s.show('Wilds played from graveyard'); const w = bf(s, 'Evolving Wilds'); chars(s, w);
    s.will(/search your library/i, ['Forest'], 0);
    s.use(w, idx(s, w), 0, { pay: [] }); s.settle(); s.show('Wilds used'); for (const i of perms(s, 'Forest')) chars(s, i); lives(s);
    s.note('try: play Evolving Wilds again'); s.land('Evolving Wilds'); s.show('after the try'); zone(s, 'graveyard');
  },
  'R4-042': () => {
    const s = new Stage('R4-042', [{ battlefield: ["Innkeeper's Talent", 'Lab Bear', 'Lab Elf', ...n(3, 'Forest')], hand: ['Rancor'] }, { battlefield: n(2, 'Mountain'), hand: ['Lightning Bolt'] }]);
    const talent = bf(s, "Innkeeper's Talent"), bear = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf');
    order(s); noblock(s); s.will(/attack .*which/i, () => [], 0, true);
    s.abilities("Innkeeper's Talent");
    s.use(talent, idx(s, talent, (a) => /"level_up","to":2|"to":2/.test(JSON.stringify(a))), 0, { pay: ['Forest'] }); s.show('level 2 on the stack'); s.settle(); s.show('level 2'); chars(s, talent);
    s.will(/target|enchant/i, [bear], 0);
    s.put('Rancor', 0, {}, { pay: ['Forest'] }); s.settle(); s.show('Rancor on Bear'); chars(s, bear);
    s.will(/target/i, asked(s, () => [bear]), 0);
    adv(s, 'beginning_of_combat'); s.show('beginning of combat'); s.settle(); s.show('Talent trigger resolved'); chars(s, bear); chars(s, talent);
    give(s);
    s.will(/target/i, asked(s, () => [bear]), 1);
    s.will(/pay/i, asked(s, () => true), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.resolveTop(); s.show('ward resolved'); s.resolveTop(); s.show('Bolt resolved'); zone(s, 'graveyard'); s.settle(); s.show('after triggers'); zone(s, 'graveyard'); zone(s, 'hand');
    walk(s, 'main2'); s.show('main 2'); zone(s, 'hand');
    s.will(/target|enchant/i, [elf], 0);
    s.put('Rancor', 0, {}, { pay: ['Forest'] }); s.settle(); s.show('Rancor on Elf'); chars(s, elf);
  },
  'R4-043': () => {
    const s = new Stage('R4-043', [{ battlefield: ['Groundchuck & Dirtbag', 'Ilharg, the Raze-Boar', ...n(5, 'Forest')], hand: ['Etali, Primal Conqueror'], library: ['Forest', 'Lightning Bolt'] }, { library: ['Island', 'Sol Ring'] }]);
    const et = s.findAny('Etali, Primal Conqueror', 0), il = bf(s, 'Ilharg, the Raze-Boar'), gd = bf(s, 'Groundchuck & Dirtbag');
    order(s); noblock(s); deals(s);
    s.will(/put|creature card/i, asked(s, (q) => q.kind === 'may' ? true : [et]), 0);
    s.will(/pay 2 life/i, asked(s, () => false), 0, true);
    s.will(/cast any/i, asked(s, (q) => { if (q.kind === 'may') return true; const by = (nm) => (q.among ?? []).find((i) => s.label(i) === nm); if (q.kind === 'choose_objects') return [by('Sol Ring'), by('Lightning Bolt')].filter(Boolean); if (q.kind === 'order_items') return [...q.items].sort((a) => (/Sol Ring/.test(a.label) ? -1 : 1)).map((i) => i.id); const k = (q.options ?? []).findIndex((o) => /Sol Ring/.test(o)); const l = (q.options ?? []).findIndex((o) => /Bolt/.test(o)); return k >= 0 ? k : Math.max(0, l); }), 0, true);
    s.will(/Lightning Bolt|target/i, asked(s, () => ['p1']), 0, true);
    s.attack(['Ilharg, the Raze-Boar', 'Groundchuck & Dirtbag']); s.show('attack, Ilharg trigger'); s.resolveTop(); s.show('Ilharg resolved'); chars(s, et); zone(s, 'exile'); zone(s, 'exile', 1);
    s.resolveTop(); s.show('Etali trigger resolved'); lives(s); zone(s, 'exile'); zone(s, 'exile', 1); s.settle(); s.show('spells resolved'); chars(s, bf(s, 'Sol Ring', 0) ?? s.t.players[1].zones.battlefield.find((i) => s.name(i) === 'Sol Ring')); lives(s);
    walk(s, 'main2'); s.show('main 2'); chars(s, et); lives(s);
    for (const f of perms(s, 'Forest')) if (!s.t.cards[f].tapped) s.use(f, manaIdx(s, f), 0, { pay: [] });
    s.show('forests tapped'); floating(s); lives(s);
    s.abilities('Etali, Primal Conqueror');
    s.use(et, idx(s, et), 0, { pay: [] }); s.show('transform activated'); floating(s); lives(s); s.settle(); s.show('transformed'); chars(s, et); s.note(`face ${s.t.cards[et].faceIndex}; id ${et}`);
    walk(s, 'end'); s.show('end step'); s.settle(); s.show('end'); zone(s, 'hand'); s.note(`Etali: zone ${s.zoneOf(et)}, face ${s.t.cards[et].faceIndex ?? 0}, name ${s.name(et)}`);
  },
  'R4-044': () => {
    const s = new Stage('R4-044', [{ battlefield: ['Lab Elf', ...n(5, 'Forest')], hand: ['Leaf-Crowned Visionary', 'Llanowar Elves', 'Elvish Mystic'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }]);
    const elf = bf(s, 'Lab Elf'), lib0 = s.t.players[0].zones.library.length;
    const drawn = () => s.note(`cards drawn: ${lib0 - s.t.players[0].zones.library.length}`);
    order(s);
    s.put('Leaf-Crowned Visionary', 0, {}, { pay: n(2, 'Forest') }); s.show('Visionary cast'); s.settle(); s.show('Visionary resolved'); const vis = bf(s, 'Leaf-Crowned Visionary'); chars(s, vis); chars(s, elf); drawn();
    s.put('Llanowar Elves', 0, {}, { pay: ['Forest'] }); s.show('Elves cast, trigger');
    give(s);
    s.will(/target/i, [vis], 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.resolveTop(); s.show('Bolt resolved'); chars(s, elf);
    s.will(/pay/i, asked(s, (q) => q.kind === 'may' ? true : q.kind === 'pay' ? { sources: s.sources(['Forest'], 0).map((g) => ({ iid: g.iid, index: g.index })) } : true), 0);
    s.resolveTop(); s.show('Visionary trigger resolved'); drawn(); s.resolveTop(); s.show('Elves resolved'); chars(s, bf(s, 'Llanowar Elves'));
    s.put('Elvish Mystic', 0, {}, { pay: ['Forest'] }); s.show('Mystic cast'); s.settle(); s.show('end'); drawn(); chars(s, elf);
  },
  'R4-045': () => {
    const s = new Stage('R4-045', [{ battlefield: ['Captain Howler, Sea Scourge', 'Key to the City', ...n(4, 'Island'), ...n(2, 'Mountain')], hand: ['Full Throttle', 'Forest'] }, { battlefield: ['Lab Bear'] }]);
    const how = bf(s, 'Captain Howler, Sea Scourge'), key = bf(s, 'Key to the City'), lib0 = s.t.players[0].zones.library.length;
    const drawn = () => s.note(`cards drawn: ${lib0 - s.t.players[0].zones.library.length}`);
    order(s); deals(s);
    s.abilities('Key to the City');
    s.will(/discard/i, ['Forest'], 0); s.will(/target/i, asked(s, () => [how]), 0, true); s.will(/draw|pay \{2\}/i, asked(s, () => false), 0, true);
    s.use(key, idx(s, key), 0, { pay: [] }); s.show('Key activated, trigger'); s.resolveTop(); s.show('first resolved'); chars(s, how); s.resolveTop(); s.show('second resolved'); chars(s, how); chars(s, key);
    s.put('Full Throttle', 0, {}, { pay: [...n(4, 'Island'), ...n(2, 'Mountain')] }); s.settle(); s.show('Full Throttle resolved');
    s.will(/attack .*which/i, asked(s, () => [how]), 0, true);
    for (const c of [1, 2, 3]) {
      s.note(`--- combat ${c}`);
      if (c > 1) { walk(s, 'beginning_of_combat'); s.show(`beginning of combat ${c}`); chars(s, how); chars(s, key); }
      walk(s, 'declare_attackers'); s.show(`attack ${c}`); chars(s, how); chars(s, key);
      if (c === 1) { s.note('try: Lab Bear blocks Howler'); tried(s, () => s.block([['Lab Bear', how]])); s.show('after the try'); s.note(`step ${s.t.step}`); }
      walk(s, 'end_of_combat'); s.show(`end of combat ${c}`); lives(s); drawn(); chars(s, how); chars(s, key);
    }
    walk(s, 'main2'); s.show('main 2'); lives(s); drawn();
  },
  'R4-046': () => {
    const s = new Stage('R4-046', [{ battlefield: ['Chromatic Lantern', 'Ultima, Origin of Oblivion', 'Nylea, Keen-Eyed', ...n(3, 'Forest')], library: ['Captain Lannery Storm'] }, {}]);
    const [a, b, c] = perms(s, 'Forest'), ny = bf(s, 'Nylea, Keen-Eyed');
    order(s); noblock(s); deals(s);
    chars(s, ny);
    s.will(/target|blight/i, asked(s, () => [a]), 0);
    s.attack(['Ultima, Origin of Oblivion']); s.show('attack trigger'); s.settle(); s.show('trigger resolved'); chars(s, a);
    walk(s, 'main2'); s.show('main 2'); lives(s); chars(s, a);
    s.abilities('Forest'); s.abilities('Chromatic Lantern');
    const ai = sourceIdx(s, a);
    if (ai !== undefined) { s.note('try: Forest A for green'); s.use(a, ai, 0, { color: 'G' }); floating(s); chars(s, a); if (!s.t.cards[a].tapped) s.use(a, ai, 0); }
    s.show('after Forest A'); floating(s);
    const bi = sourceIdx(s, b); s.use(b, bi ?? 0, 0, { color: 'G' }); s.show('after Forest B'); floating(s);
    sourceIdx(s, c); sourceIdx(s, bf(s, 'Chromatic Lantern'));
    s.abilities('Nylea, Keen-Eyed');
    s.use(ny, idx(s, ny), 0, { pay: [] }); s.show('Nylea activated'); floating(s); s.settle(); s.show('resolved'); zone(s, 'hand');
    const lan = s.findAny('Captain Lannery Storm', 0); const cost = s.cost(lan, 0); s.note(`Lannery cost now: ${cost?.lines.join(' ')}`);
    // Every mana ability each Forest has now (Forest C may use the Lantern's, Forest A may not), then the payment by hand: C for red, the Lantern for one.
    const all = (iid: string) => withGrantedAbilities({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, iid, s.behaviourOf(s.t.cards[iid].defId))!.faces[0].abilities.map((x, i) => ({ i, x: JSON.stringify(x) })).filter((x) => /add_mana/.test(x.x));
    for (const [w, i] of [['A', a], ['C', c]] as const) s.note(`mana abilities of Forest ${w}: ${all(i).map((x) => `#${x.i} ${x.x}`).join(' | ')}`);
    const red = all(c).find((x) => /any/.test(x.x))!, lamp = bf(s, 'Chromatic Lantern')!;
    s.act({ kind: 'cast', seat: 0, iid: lan, pay: { sources: [{ iid: c, index: red?.i ?? 0, color: 'R' }, { iid: lamp, index: 1, color: 'W' }] } } as never, `casts Captain Lannery Storm, Forest C for red through ability #${red?.i}, the Lantern for one`); s.replies(); s.settle(); s.show('end'); floating(s); chars(s, ny);
  },
  'R4-047': () => {
    const s = new Stage('R4-047', [{ battlefield: ['Crystal Barricade', 'Wall of Tears', ...n(3, 'Forest')], hand: ['Carven Caryatid'] }, { battlefield: ['Inferno Titan'] }]);
    const bar = bf(s, 'Crystal Barricade'), wall = bf(s, 'Wall of Tears'), ti = bf(s, 'Inferno Titan', 1);
    order(s); noblock(s); deals(s);
    const h0 = s.t.players[0].zones.library.length;
    s.put('Carven Caryatid', 0, {}, { pay: n(3, 'Forest') }); s.resolveTop(); s.show('Caryatid resolved'); s.settle(); s.show('draw resolved'); s.note(`cards drawn: ${h0 - s.t.players[0].zones.library.length}`);
    const car = bf(s, 'Carven Caryatid');
    s.note('try: attack with the three'); tried(s, () => s.attack([bar, wall, car])); s.show('after the try'); s.note(`step ${s.t.step}`);
    goTurn(s, 4, 'beginning_of_combat');
    s.will(/target/i, asked(s, () => ['p0']), 1); s.will(/target/i, asked(s, () => [car, wall, bar]), 1);
    s.will(/divide/i, (q) => { s.note(`parts: ${q.parts.map((p) => p.label).join(' | ')}`); return [1, 1, 1]; }, 1);
    s.attack(['Inferno Titan'], 0); s.show('Titan attacks, trigger'); s.resolveTop(); s.show('trigger resolved'); for (const i of [car, wall, bar]) chars(s, i);
    s.rules = s.rules.filter((r) => !/block/.test(String(r.when)));
    s.will(/block with/i, asked(s, () => [wall]), 0); s.will(/block|which attacker/i, () => [ti], 0);
    s.block([['Wall of Tears', 'Inferno Titan']]); s.show('blocked, trigger'); s.resolveTop(); s.show('block trigger resolved');
    walk(s, 'end_of_combat'); s.show('end of combat step'); zone(s, 'graveyard'); lives(s); s.settle(); s.show('after end of combat'); zone(s, 'hand', 1); zone(s, 'graveyard'); chars(s, bar); lives(s);
  },
  'R4-048': () => {
    const s = new Stage('R4-048', [{ battlefield: ['Hissing Iguanar', 'Orcish Lumberjack', ...n(5, 'Forest')], hand: ['Solid Ground', 'Abrade'] }, { battlefield: ['Lab Bear'] }]);
    const f5 = perms(s, 'Forest')[4], lj = bf(s, 'Orcish Lumberjack'), bear = bf(s, 'Lab Bear', 1), ig = bf(s, 'Hissing Iguanar');
    order(s);
    s.will(/earthbend|Solid Ground/i, asked(s, () => [f5]), 0);
    s.put('Solid Ground', 0, {}, { pay: n(4, 'Forest') }); s.settle(); s.show('Solid Ground and earthbend'); chars(s, f5);
    s.abilities('Orcish Lumberjack'); s.abilities('Hissing Iguanar');
    s.will(/sacrifice/i, asked(s, (q) => q.kind === 'may' ? true : [f5]), 0, true);
    s.will(/choose 1 for|mode/i, /damage/i, 0); s.will(/choose a target for Abrade/i, asked(s, () => [bear]), 0);
    s.will(/Iguanar/i, asked(s, (q) => q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : ['p1']), 0, true);
    s.put('Abrade', 0, {}, { pay: ['Orcish Lumberjack:R'] }); s.show('Abrade cast, triggers'); floating(s); zone(s, 'graveyard');
    s.resolveTop(); s.show('first trigger resolved'); lives(s); s.resolveTop(); s.show('second trigger resolved'); lives(s); chars(s, f5); s.resolveTop(); s.show('Abrade resolved'); s.settle(); s.show('end'); lives(s); chars(s, f5); floating(s); zone(s, 'graveyard', 1);
  },
  'R4-049': () => {
    const s = new Stage('R4-049', [{ battlefield: ['Gix, Yawgmoth Praetor', ...n(7, 'Swamp'), 'Mountain'], hand: ['Weftstalker Ardent', 'Forest', 'Forest'] }, { library: ['Sol Ring', 'Llanowar Elves'] }, {}, {}]);
    const gix = bf(s, 'Gix, Yawgmoth Praetor'), ard = s.findAny('Weftstalker Ardent', 0), lib0 = () => s.t.players[0].zones.library.length;
    order(s); noblock(s, 1); noblock(s, 2); noblock(s, 3); deals(s);
    s.put('Weftstalker Ardent', 0, { alt: 'warp' }, { pay: ['Mountain'] }); s.show('Ardent cast for warp'); s.settle(); s.show('Ardent resolved'); lives(s);
    s.abilities('Gix, Yawgmoth Praetor');
    s.will(/discard/i, asked(s, (q) => q.among.slice(0, 2)), 0);
    s.will(/target/i, asked(s, () => ['p1']), 0);
    s.will(/cast|play|Gix/i, asked(s, (q) => { if (q.kind === 'may') return true; if (q.kind === 'choose_objects') return q.among.slice(0, 2); return 0; }), 0, true);
    s.use(gix, idx(s, gix), 0, { x: 2, pay: n(7, 'Swamp') }); s.show('Gix ability on the stack'); zone(s, 'graveyard'); s.resolveTop(); s.show('Gix ability resolved'); zone(s, 'exile', 1); s.settle(); s.show('all resolved'); lives(s);
    for (const i of s.t.players[0].zones.battlefield.filter((x) => /Sol Ring|Llanowar/.test(s.name(x)))) chars(s, i);
    s.rules = s.rules.filter((r) => !/cast\|play/.test(String(r.when.source ?? r.when)));
    s.will(/pay 1 life/i, asked(s, () => true), 0);
    const h0 = lib0();
    s.attack(['Gix, Yawgmoth Praetor']); s.settle(); walk(s, 'main2'); s.show('after combat'); lives(s); s.note(`cards drawn in combat: ${h0 - lib0()}`);
    walk(s, 'end'); s.show('end step'); s.settle(); s.show('end step resolved'); zone(s, 'exile');
    s.note('try: cast the Ardent from exile now'); s.put(ard, 0, {}, { from: 'exile', pay: [] }); tried(s, () => 0); s.show('after the try');
    goTurn(s, 7, 'main1'); s.note('a later turn of Yours: cast it from exile'); s.put(ard, 0, {}, { from: 'exile', pay: ['Mountain', 'Swamp', 'Swamp'] }); s.settle(); s.show('cast from exile'); zone(s, 'exile'); lives(s);
  },
  'R4-050': () => {
    const s = new Stage('R4-050', [{ battlefield: ['Marisi, Breaker of the Coil', 'Drumbellower'] }, { battlefield: ['Lab Bear', 'Mountain'], hand: ['Lightning Bolt'] }]);
    const ma = bf(s, 'Marisi, Breaker of the Coil'), dr = bf(s, 'Drumbellower'), be = bf(s, 'Lab Bear', 1);
    order(s); noblock(s); deals(s);
    s.attack([ma, dr]); s.settle(); walk(s, 'combat_damage'); s.settle(); walk(s, 'main2'); s.show('after combat'); lives(s); chars(s, be); chars(s, ma); chars(s, dr);
    goTurn(s, 4, 'beginning_of_combat'); s.show('Opp turn, beginning of combat'); chars(s, ma); chars(s, dr);
    s.note('try: not attacking'); s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [] }, 'declares no attackers'); s.show('after the try'); s.note(`step ${s.t.step}`);
    if (s.snap?.pending) s.reply([be]); s.show('Bear attacks'); s.note(`step ${s.t.step}`);
    s.rules = s.rules.filter((r) => !/block/.test(String(r.when)));
    s.will(/block with/i, asked(s, () => [ma]), 0); s.will(/block|which attacker/i, () => [be], 0);
    s.block([['Marisi, Breaker of the Coil', 'Lab Bear']]); s.show('blocked'); s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name}`);
    s.will(/target/i, asked(s, () => [dr]), 1, true);
    s.note('try: Bolt on Drumbellower after blocks'); tried(s, () => s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }));
    walk(s, 'end_of_combat'); s.show('end of combat'); chars(s, ma); zone(s, 'graveyard', 1);
    walk(s, 'main2'); s.show('Opp main 2');
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.settle(); s.show('end'); zone(s, 'graveyard'); zone(s, 'graveyard', 1); lives(s);
  },
  'R4-051': () => {
    const s = new Stage('R4-051', [{ battlefield: ['Etali, Primal Storm'], library: ['Inferno Titan'] }, { battlefield: ['Lab Bear'], library: ['Lightning Bolt'] }]);
    const be = bf(s, 'Lab Bear', 1), ti = s.findAny('Inferno Titan', 0);
    order(s); noblock(s); deals(s);
    s.will(/choose a target for Lightning Bolt/i, asked(s, () => ['p1']), 0);
    s.will(/choose.*target.*Inferno Titan/i, asked(s, () => [be, 'p1']), 0);
    s.will(/divide/i, (q) => { s.note(`parts: ${q.parts.map((p) => p.label).join(' | ')}`); return q.parts.map((p) => (/Bear/.test(p.label) ? 2 : 1)); }, 0);
    s.will(/cast any/i, asked(s, (q) => { if (q.kind === 'may') return true; const by = (nm) => (q.among ?? []).find((i) => s.label(i) === nm); if (q.kind === 'choose_objects') return [by('Inferno Titan'), by('Lightning Bolt')].filter(Boolean); if (q.kind === 'order_items') return [...q.items].sort((a) => (/Titan/.test(a.label) ? -1 : 1)).map((i) => i.id); const k = (q.options ?? []).findIndex((o) => /Titan/.test(o)); return Math.max(0, k >= 0 ? k : (q.options ?? []).findIndex((o) => /Bolt/.test(o))); }), 0, true);
    s.attack(['Etali, Primal Storm']); s.show('attack trigger'); zone(s, 'exile'); s.resolveTop(); s.show('Etali trigger resolved'); lives(s);
    s.resolveTop(); s.show('Bolt resolved'); lives(s); zone(s, 'graveyard', 1); s.resolveTop(); s.show('Titan resolved'); chars(s, ti); s.note(`step ${s.t.step}`);
    s.settle(); s.show('Titan trigger resolved'); lives(s); zone(s, 'graveyard', 1); s.note(`step ${s.t.step}`);
    walk(s, 'end_of_combat'); s.show('after combat'); lives(s); walk(s, 'main2'); lives(s);
  },
  'R4-052': () => {
    const s = new Stage('R4-052', [{ battlefield: ['Knuckles the Echidna', 'Captain Lannery Storm', 'Goldspan Dragon'], hand: ['Abrade', 'Inferno Titan'] }, { battlefield: ['Lab Bear'] }]);
    const kn = bf(s, 'Knuckles the Echidna'), lan = bf(s, 'Captain Lannery Storm'), dr = bf(s, 'Goldspan Dragon'), be = bf(s, 'Lab Bear', 1);
    order(s); noblock(s); deals(s);
    const tr = () => s.note(`Treasures: ${perms(s, 'Treasure').length}`);
    s.attack([kn, lan, dr]); s.show('attack triggers'); s.settle(); s.show('resolved'); tr(); s.note(`step ${s.t.step}`);
    s.use(perms(s, 'Treasure')[0], 1, 0, { color: 'R' }); s.show('Treasure sacrificed'); floating(s); chars(s, lan); resolveStay(s); s.show('Lannery trigger from the sacrifice'); chars(s, lan); tr(); s.note(`step ${s.t.step}`);
    s.will(/choose 1 for|mode/i, /damage/i, 0); s.will(/choose a target for Abrade/i, asked(s, () => [be]), 0);
    s.put('Abrade', 0, {}, { pay: [] }); s.show('Abrade cast'); resolveStay(s); s.show('Abrade resolved'); floating(s); tr(); chars(s, lan); s.note(`step ${s.t.step}`);
    walk(s, 'combat_damage'); s.show('first damage step'); lives(s); tr(); resolveStay(s); s.show('its triggers resolved'); tr(); lives(s); s.note(`step ${s.t.step}`);
    walk(s, 'main2'); s.show('main 2'); lives(s); tr(); chars(s, lan);
    for (const t of perms(s, 'Treasure')) { s.use(t, 1, 0, { color: 'R' }); floating(s); }
    s.settle(); chars(s, lan); floating(s); tr();
    s.will(/target/i, asked(s, () => ['p1']), 0, true);
    s.will(/divide/i, () => [3], 0);
    s.put('Inferno Titan', 0, {}, { pay: [] }); s.show('Titan cast'); s.settle(); s.show('end'); floating(s); lives(s); chars(s, lan);
  },
  'R4-053': () => {
    const s = new Stage('R4-053', [{ battlefield: ['Marisi, Breaker of the Coil'] }, { battlefield: ['Lab Bear', 'Lab Elf', 'Swamp', ...n(5, 'Mountain')], hand: ['Lightning Bolt', 'Terminate', 'Captain Lannery Storm'] }]);
    const ma = bf(s, 'Marisi, Breaker of the Coil'), be = bf(s, 'Lab Bear', 1), el = bf(s, 'Lab Elf', 1);
    order(s); noblock(s); deals(s);
    s.will(/target/i, asked(s, () => [ma]), 1);
    s.attack([ma]); give(s);
    s.note('try: Bolt on Marisi in Your combat'); tried(s, () => s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] })); lower(s);
    walk(s, 'main2'); s.settle(); s.show('after combat'); lives(s); chars(s, be); chars(s, el);
    goTurn(s, 4, 'main1');
    s.rules = s.rules.filter((r) => !/target/.test(String(r.when)));
    s.will(/target/i, asked(s, () => [ma]), 1);
    s.put('Terminate', 1, {}, { pay: ['Swamp', 'Mountain'] }); s.settle(); s.show('Terminate resolved'); zone(s, 'graveyard');
    s.put('Captain Lannery Storm', 1, {}, { pay: n(3, 'Mountain') }); s.settle(); s.show('Lannery resolved'); const lan = bf(s, 'Captain Lannery Storm', 1); chars(s, lan); chars(s, be); chars(s, el);
    adv(s, 'beginning_of_combat'); s.show('beginning of combat');
    s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [{ iid: be, defender: 0 }] }, 'attacks with Lab Bear alone'); if (s.snap?.pending) s.note(`asked: ${s.question?.text}`); s.show('after the try'); s.note(`step ${s.t.step}`);
    if (s.t.step !== 'declare_attackers') s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [{ iid: be, defender: 0 }, { iid: el, defender: 0 }] }, 'attacks You with Lab Bear and Lab Elf');
    s.replies(); s.show('attack'); s.note(`step ${s.t.step}`); s.settle();
    s.will(/target/i, asked(s, () => ['p0']), 1);
    s.rules = s.rules.filter((r) => !(r.seat === 1 && !r.used && /target/.test(String(r.when)))).concat([{ when: /target/i, say: asked(s, () => ['p0']), seat: 1 }]);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.settle(); s.show('Bolt resolved'); lives(s);
    s.note(`step ${s.t.step}`); s.will(/block/i, () => [], 0, true); walk(s, 'main2'); s.show('after combat'); lives(s);
  },
  'R4-054': () => {
    const s = new Stage('R4-054', [{ battlefield: ['Adeline, Resplendent Cathar', 'Lab Bear', "Dollmaker's Shop // Porcelain Gallery", ...n(6, 'Plains')] }, {}]);
    const ad = bf(s, 'Adeline, Resplendent Cathar'), be = bf(s, 'Lab Bear'), room = bf(s, "Dollmaker's Shop // Porcelain Gallery");
    s.setup({ type: 'choose', seat: 0, iid: room, key: 'door0', value: '1' });
    order(s); noblock(s); deals(s);
    s.show('before'); chars(s, ad); chars(s, be); chars(s, room);
    s.act({ kind: 'unlock', seat: 0, iid: room, door: 1, pay: { sources: s.sources(n(6, 'Plains'), 0) } }, 'unlocks Porcelain Gallery'); s.replies(); s.show('unlocked'); chars(s, room); chars(s, ad); chars(s, be); s.note(`door0 ${s.t.cards[room].chosen?.door0}, door1 ${s.t.cards[room].chosen?.door1}`);
    s.will(/attack|Human|Adeline/i, asked(s, (q) => q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : ['p1']), 0, true);
    s.attack([ad, be]); s.show('attack triggers'); s.resolveTop(); s.show('first resolved'); s.settle(); s.show('both resolved'); for (const i of s.t.players[0].zones.battlefield.filter((x) => s.chars(x).power !== undefined)) chars(s, i);
    if (s.t.step === 'declare_attackers') s.block([]); walk(s, 'main2'); s.show('after combat'); lives(s);
  },
  'R4-055': () => {
    const s = new Stage('R4-055', [{ battlefield: n(5, 'Mountain'), hand: ['Branch of Vitu-Ghazi', 'Skirk Alarmist', 'Elemental Bond'] }, {}]);
    const br = s.findAny('Branch of Vitu-Ghazi', 0);
    order(s); noblock(s);
    s.put(br, 0, { faceDown: 'disguise' }, { pay: n(3, 'Mountain') }); s.show('Branch cast face down'); s.settle(); s.show('resolved'); chars(s, br);
    s.put('Skirk Alarmist', 0, {}, { pay: n(2, 'Mountain') }); s.settle(); s.show('Alarmist resolved'); const al = bf(s, 'Skirk Alarmist'); chars(s, al);
    s.abilities('Skirk Alarmist'); s.abilities('Branch of Vitu-Ghazi');
    s.will(/target|face.down/i, asked(s, () => [br]), 0);
    s.will(/add which mana/i, asked(s, (q) => Math.max(0, q.options.findIndex((o) => /green|\{G\}|^G/i.test(o)))), 0);
    s.use(al, idx(s, al), 0, { pay: [] }); s.show('Alarmist activated'); s.resolveTop(); s.show('turned face up, trigger'); chars(s, br); s.resolveTop(); s.show('trigger resolved'); floating(s);
    walk(s, 'main2'); s.show('main 2'); floating(s); chars(s, br);
    s.use(br, manaIdx(s, br), 0, { color: 'C' }); s.show('Branch tapped'); floating(s);
    s.put('Elemental Bond', 0, {}, { pay: [] }); s.settle(); s.show('Bond resolved'); floating(s);
    walk(s, 'end'); s.show('end step'); s.settle(); s.show('end'); zone(s, 'battlefield'); zone(s, 'graveyard');
  },
});
