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
const hand = (s: Stage, seat = 1) => acts(s, { kind: 'hold', seat, on: false }, 'lowers the hand');
const abil = (s: Stage, iid: string, re: RegExp, face = 0) => s.behaviourOf(s.t.cards[iid].copyOf ?? s.t.cards[iid].defId).faces[face].abilities.findIndex((a) => a.kind === 'activated' && re.test(JSON.stringify(a)));
const offer = (s: Stage, label: string, pickNames: string[] | ((q: any) => any)) => (q) => { s.note(`${label} offered to ${s.t.players[s.snap!.pending!.seat].name}: ${q.kind} ${(q.among ?? q.options ?? []).map((i) => (q.among ? `${s.label(i)}(${s.t.players[s.t.cards[i]?.controller]?.name ?? '-'})` : i)).join(', ')}`); if (typeof pickNames === 'function') return pickNames(q); const used = new Set(); return pickNames.map((nm) => { const g = q.among.find((i) => !used.has(i) && (i === nm || s.label(i) === nm)); used.add(g); if (!g) s.note(`(${nm} is not offered)`); return g; }).filter(Boolean); };
/** Go to a step of this turn unless we are already there (or past it in main 2 / end). */
const goto = (s: Stage, until: string) => { if (s.t.step !== until) adv(s, until); return s; };
/** Combat damage buttons: show the board each time one is asked, so each damage step is seen. */
const watch = (s: Stage, f: () => void = () => {}) => s.will(/^Combat damage/, (q) => { s.show(`damage about to be dealt: ${q.text}`); lives(s); f(); return 0; }, undefined, true);
/** Pass (never answering) until something is asked, then raise a hand for `seat` and answer: the way to stand in declare blockers. */
const toBlocks = (s: Stage, seat: number) => { for (let i = 0; i < 6 && !s.snap?.pending && s.snap?.stack.priority != null; i++) s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass'); hold(s, seat); s.replies(); s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`); };
/** Pass until the turn's main phase 2. */
const passOn = (s: Stage) => { const turn = s.t.turn; for (let i = 0; i < 20; i++) { s.replies(); if (s.t.step === 'main2' || s.t.turn !== turn || s.snap?.stack.priority == null) break; s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass'); } };
const unblockedDmg = (s: Stage) => { if (['declare_attackers', 'declare_blockers'].includes(s.t.step!)) adv(s, 'combat_damage'); };

const topLand = (s: Stage, seat = 0) => { const iid = s.t.players[seat].zones.library[0]; const ok = s.act({ kind: 'play_land', seat, iid }, `plays ${s.name(iid)} from the top of the library`); if (ok) s.replies(); return ok; };
const top = (s: Stage) => s.note(`top of library: ${s.t.players[0].zones.library.slice(0, 3).map((i) => s.name(i)).join(', ')}`);

const pri = (s: Stage) => (s.snap?.stack.priority == null ? null : s.snap.stack.priority);
const where = (s: Stage) => s.note(`step ${s.t.step}, priority ${s.t.players[pri(s)]?.name ?? '-'}`);
/** Pass (answering) until `seat` has priority with the stack as it is: it raises a hand first, so it keeps it. */
const get = (s: Stage, seat: number) => { hold(s, seat); for (let i = 0; i < 6 && pri(s) !== seat && pri(s) !== null; i++) { s.act({ kind: 'pass', seat: pri(s) }, 'pass'); s.replies(); } where(s); };
/** Pass until this step, with `seat` holding priority in it. */
const till = (s: Stage, step: string, seat = 0) => { hold(s, seat); for (let i = 0; i < 20; i++) { s.replies(); const p = pri(s); if (p === null || (s.t.step === step && p === seat)) break; s.act({ kind: 'pass', seat: p }, 'pass'); if (p === seat) hold(s, seat); } where(s); };
/** Attack without answering what follows: the block question (if it comes at once) is left open. */
const att = (s: Stage, who: string[], defender: any = 1) => s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'declare_attackers', attackers: who.map((iid, i) => ({ iid, defender: Array.isArray(defender) ? defender[i] : defender })) }, `attacks with ${who.map((i) => s.label(i)).join(', ')}`);
const blockers = (s: Stage, seat: number, who: string[], at: string | RegExp = '') => { s.will(/block with which/i, offer(s, 'blockers', who), seat); if (who.length) s.will(/blocks which attacker/i, (q) => { s.note(`attackers offered to the blocker: ${q.options.join(' | ')}`); return Math.max(0, q.options.findIndex((o) => (at instanceof RegExp ? at : new RegExp(at)).test(o))); }, seat); };
/** Pass (answering) until something is on the stack. */
const toTrig = (s: Stage) => { for (let i = 0; i < 10; i++) { s.replies(); if (s.snap?.stack.items.length || pri(s) === null || s.t.step === 'main2') break; s.act({ kind: 'pass', seat: pri(s) }, 'pass'); } where(s); };
const dmgShow = (s: Stage, f: () => void = () => {}) => s.will(/^Combat damage/, (q) => { s.note(`damage about to be dealt: ${q.text}`); f(); return 0; }, undefined, true);
const split = (s: Stage, parts: number[]) => s.will(/divide .*damage/i, (q) => { s.note(`damage question: ${q.text}; parts ${q.parts.map((x) => x.label).join(' | ')}; preset ${q.preset}`); return parts; }, 0);
const dmg = (s: Stage, ...ids: string[]) => s.note(`damage marked: ${ids.map((i) => `${s.label(i)} ${s.snap?.overlay.damage[i] ?? 0}`).join(', ')}`);
const noAtk = (s: Stage) => (s.rules = s.rules.filter((r) => !/which creatures/.test(String(r.when))));

play({
  'R3-139': () => {
    const s = new Stage('R3-139', [{ battlefield: ['The Gitrog Monster', 'Lightning Greaves', ...n(6, 'Forest'), 'Evolving Wilds'], hand: ['Lumra, Bellow of the Woods'], library: ['Forest', 'Swamp', 'Lab Bear', 'Forest', 'Lab Elf', 'Lab Relic'] }, { battlefield: ['Lab Dragon'] }]);
    const git = bf(s, 'The Gitrog Monster'), lg = bf(s, 'Lightning Greaves'), ew = bf(s, 'Evolving Wilds'), dr = bf(s, 'Lab Dragon', 1), lu = s.findAny('Lumra, Bellow of the Woods', 0);
    order(s);
    s.put(lu, 0, {}, { pay: n(6, 'Forest') }); s.resolveTop(); s.show('Lumra resolved, enter trigger'); s.resolveTop(); s.show('enter trigger resolved'); chars(s, lu);
    s.resolveTop(); s.show('Gitrog draw resolved'); zone(s, 'hand'); zone(s, 'graveyard'); s.note(`lands ${s.t.players[0].zones.battlefield.filter((i) => /Forest|Swamp|Wilds/.test(s.name(i))).length}`);
    s.abilities(lg);
    s.will(/Greaves|target|attach/i, offer(s, 'Greaves target', [lu]), 0);
    s.use(lg, abil(s, lg, /attach|equip/i), 0); s.settle(); s.show('equipped'); chars(s, lu);
    blockers(s, 1, [dr], 'Lumra'); dmgShow(s, () => dmg(s, lu, git, dr));
    att(s, [lu, git]); till(s, 'declare_blockers', 0); s.show('blocks');
    s.will(/search/i, (q) => [q.among.find((i) => s.name(i) === 'Forest')], 0);
    s.use(ew, abil(s, ew, /search/i), 0); s.show('Wilds activated'); chars(s, lu);
    s.resolveTop(); s.show('top of the stack resolved'); zone(s, 'hand'); hold(s, 0); s.resolveTop(); s.show('Wilds ability resolved'); zone(s, 'hand'); chars(s, lu);
    passOn(s); s.show('main 2'); lives(s); dmg(s, lu); zone(s, 'graveyard'); zone(s, 'graveyard', 1);
  },
  'R3-140': () => {
    const s = new Stage('R3-140', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Vorinclex, Monstrous Raider', ...n(3, 'Forest'), ...n(3, 'Swamp')] }, { battlefield: ['Lab Bear', 'Plains'], hand: ['Path to Exile'] }]);
    const sk = s.findAny('Skullbriar, the Walking Grave', 0), vo = bf(s, 'Vorinclex, Monstrous Raider'), bear = bf(s, 'Lab Bear', 1);
    order(s);
    s.put(sk, 0, {}, { pay: ['Swamp', 'Forest'] }); s.settle(); s.show('Skullbriar cast'); chars(s, sk);
    blockers(s, 1, [bear], 'Vorinclex'); split(s, [2, 4]); dmgShow(s);
    att(s, [sk, vo]); toTrig(s); s.show('after damage, trigger'); lives(s); s.note(`commander damage: ${JSON.stringify(s.t.players[1].commanderDamage ?? s.t.players[1].cmdDamage)}`);
    hold(s, 1); s.resolveTop(); s.show('Skullbriar trigger resolved'); chars(s, sk);
    till(s, 'end_of_combat', 1);
    s.will(/target/i, offer(s, 'Path target', [sk]), 1);
    s.will(/search/i, (q) => { s.note(`search question to ${s.t.players[s.snap.pending.seat].name}: ${q.kind} ${q.text}`); return q.kind === 'may' ? false : []; }, 0, true);
    s.will(/command zone/i, (q) => { s.note(`asked ${s.t.players[s.snap.pending.seat].name}: ${q.text}`); return q.kind === 'may' ? true : Math.max(0, q.options.findIndex((o) => /command/i.test(o))); }, undefined, true);
    s.put('Path to Exile', 1, {}, { pay: ['Plains'] }); s.show('Path on the stack'); s.resolveTop(); s.show('Path resolved'); s.settle(); s.note(`Skullbriar zone ${s.zoneOf(sk)} counters ${JSON.stringify(s.t.cards[sk].counters)}`);
    passOn(s); s.show('main 2'); s.note(`cost now ${s.cost(sk, 0)?.lines.join(' ')}`);
    s.put(sk, 0, {}, { pay: ['Forest', 'Forest', 'Swamp', 'Swamp'] }); s.settle(); s.show('second cast'); s.note(`zone ${s.zoneOf(sk)} counters ${JSON.stringify(s.t.cards[sk].counters)}`); chars(s, sk); lives(s);
  },
  'R3-141': () => {
    const s = new Stage('R3-141', [{ battlefield: ['Lab Dragon', 'Lab Bear', 'Mountain', 'Mountain'], hand: ['Untimely Malfunction'] }, { battlefield: ['Lab Dragon', 'Lab Bear', 'Lab Elf', 'Mountain'], hand: ['Bolt Bend'] }]);
    const md = bf(s, 'Lab Dragon'), mb = bf(s, 'Lab Bear'), od = bf(s, 'Lab Dragon', 1), ob = bf(s, 'Lab Bear', 1), oe = bf(s, 'Lab Elf', 1);
    order(s);
    att(s, [md, mb]); hold(s, 0); s.replies(); where(s); s.show('attack (or block question)');
    s.note(`pending: ${s.snap?.pending?.text ?? 'none'}`);
    s.will(/target/i, offer(s, 'Malfunction targets', [od, ob]), 0);
    s.put('Untimely Malfunction', 0, {}, { pay: ['Mountain', 'Mountain'], modes: [2] }); s.show('Malfunction cast');
    get(s, 1); s.will(/target|Bolt Bend/i, offer(s, 'Bolt Bend targets', (q) => q.among.slice(0, 1)), 1);
    s.put('Bolt Bend', 1, {}, { pay: ['Mountain'] }); if (s.snap?.pending) acts(s, { kind: 'cancel', seat: s.snap.pending.seat }, 'cancels'); s.show('after Bolt Bend try');
    blockers(s, 1, [oe], 'Lab Bear'); dmgShow(s);
    s.resolveTop(); s.show('Malfunction resolved'); passOn(s); s.show('main 2'); lives(s); dmg(s, mb, md); zone(s, 'graveyard', 1); zone(s, 'hand', 1);
  },
  'R3-142': () => {
    const s = new Stage('R3-142', [{ battlefield: ['Lightning Greaves', ...n(5, 'Mountain')], hand: ['Moltensteel Dragon'] }, { battlefield: ['Lab Bear', 'Plains'], hand: ['Path to Exile'] }]);
    const lg = bf(s, 'Lightning Greaves'), bear = bf(s, 'Lab Bear', 1), md = s.findAny('Moltensteel Dragon', 0);
    order(s);
    s.will(/pay 2 life/i, true, 0); s.will(/pay 2 life/i, true, 0);
    s.put(md, 0, {}, { pay: n(4, 'Mountain') }); s.show('Dragon cast'); s.settle(); s.show('Dragon resolved'); lives(s);
    s.will(/Greaves|target|attach/i, offer(s, 'Greaves target', [md]), 0);
    s.use(lg, abil(s, lg, /attach|equip/i), 0); s.settle(); s.show('equipped'); chars(s, md);
    att(s, [md]); where(s); s.show('attack');
    get(s, 1); s.will(/target/i, offer(s, 'Path target', (q) => { s.note(q.among.includes(md) ? 'Dragon IS offered' : 'Dragon is not offered'); return q.among.includes(md) ? [md] : []; }), 1);
    s.put('Path to Exile', 1, {}, { pay: ['Plains'] }); if (s.snap?.pending) acts(s, { kind: 'cancel', seat: s.snap.pending.seat }, 'cancels'); s.show('after Path try'); s.rules = s.rules.filter((r) => r.seat !== 1);
    dmgShow(s);
    till(s, 'declare_blockers', 0);
    const ix = abil(s, md, /pump|power/);
    s.will(/pay 2 life/i, false, 0); s.will(/pay 2 life/i, true, 0); s.will(/pay 2 life/i, true, 0);
    s.use(md, ix, 0, { pay: ['Mountain'] }); s.use(md, ix, 0, { pay: [] }); s.use(md, ix, 0, { pay: [] }); s.show('three pumps on the stack'); lives(s);
    hold(s, 0); s.resolveTop(); hold(s, 0); s.resolveTop(); hold(s, 0); s.resolveTop(); s.show('pumps resolved'); chars(s, md); lives(s);
    passOn(s); s.show('main 2'); lives(s);
  },
  'R3-143': () => {
    const s = new Stage('R3-143', [{ battlefield: ['Vorinclex, Monstrous Raider', 'Toski, Bearer of Secrets', 'Fynn, the Fangbearer'] }, { battlefield: ['Lab Bear', 'Lab Dragon'] }]);
    const vo = bf(s, 'Vorinclex, Monstrous Raider'), to = bf(s, 'Toski, Bearer of Secrets'), fy = bf(s, 'Fynn, the Fangbearer'), ob = bf(s, 'Lab Bear', 1), od = bf(s, 'Lab Dragon', 1);
    order(s);
    s.note('first try: without Toski'); att(s, [vo, fy]); s.note(`pending: ${s.snap?.pending?.text ?? 'none'}; step ${s.t.step}; Toski tapped=${s.t.cards[to].tapped}`); s.show('after the first try');
    if (s.t.step !== 'declare_attackers') {
      s.will(/block with which/i, offer(s, 'blockers', [ob, od]), 1); s.will(/Lab Bear blocks which/i, 'Vorinclex', 1); s.will(/Lab Dragon blocks which/i, 'Toski', 1);
      split(s, [2, 4]); dmgShow(s);
      att(s, [vo, to, fy]); s.replies(); s.show('after damage, triggers'); lives(s); s.settle(); s.show('triggers resolved'); lives(s); zone(s, 'hand'); dmg(s, to); zone(s, 'graveyard', 1);
    }
  },
  'R3-144': () => {
    const s = new Stage('R3-144', [{ battlefield: ['Nylea, Keen-Eyed', 'Vorinclex, Monstrous Raider', 'Lumra, Bellow of the Woods', ...n(3, 'Forest')], hand: ['Nightpack Ambusher'] }, { battlefield: ['Plains'], hand: ['Path to Exile'] }]);
    const ny = bf(s, 'Nylea, Keen-Eyed'), vo = bf(s, 'Vorinclex, Monstrous Raider'), am = s.findAny('Nightpack Ambusher', 0);
    order(s); chars(s, ny);
    s.will(/block/i, () => [], 1, true); dmgShow(s);
    att(s, [ny, vo]); where(s); till(s, 'declare_blockers', 1); s.show('declare blockers');
    s.will(/target/i, offer(s, 'Path target', [vo]), 1);
    s.will(/search/i, (q) => (q.kind === 'may' ? false : []), 0, true);
    s.put('Path to Exile', 1, {}, { pay: ['Plains'] }); s.resolveTop(); s.show('Path resolved'); chars(s, ny);
    get(s, 0); s.note(`cost of Ambusher ${s.cost(am, 0)?.lines.join(' ')}`);
    s.put(am, 0, {}, { pay: n(3, 'Forest') }); s.resolveTop(); s.show('Ambusher resolved'); chars(s, ny); chars(s, am);
    passOn(s); s.show('main 2'); lives(s); s.note(`Nylea tapped=${s.t.cards[ny].tapped}`);
  },
  'R3-145': () => {
    const s = new Stage('R3-145', [{ battlefield: ['Cadira, Caller of the Small', 'Skullclamp', ...n(4, 'Plains')], hand: ['Raise the Alarm'] }, { battlefield: ['Lab Bear'] }]);
    const ca = bf(s, 'Cadira, Caller of the Small'), cl = bf(s, 'Skullclamp'), ob = bf(s, 'Lab Bear', 1);
    order(s, /Skullclamp/, /Cadira/);
    s.put('Raise the Alarm', 0, {}, { pay: n(2, 'Plains') }); s.settle(); s.show('Soldiers');
    s.will(/Skullclamp|target/i, offer(s, 'Skullclamp target', [ca]), 0);
    s.use(cl, abil(s, cl, /attach|equip/i), 0, { pay: ['Plains'] }); s.settle(); s.show('equipped'); chars(s, ca);
    blockers(s, 1, [ob], 'Cadira'); split(s, [2, 2]); dmgShow(s);
    att(s, [ca]); s.replies(); s.show('after damage, triggers'); lives(s); s.settle(); s.show('triggers resolved'); zone(s, 'hand'); zone(s, 'graveyard'); zone(s, 'graveyard', 1);
    passOn(s);
    const rab = perms(s, 'Rabbit');
    s.note(`Rabbits ${rab.length}`);
    s.will(/Skullclamp|target/i, offer(s, 'Skullclamp target', [rab[0]]), 0);
    s.use(cl, abil(s, cl, /attach|equip/i), 0, { pay: ['Plains'] }); s.settle(); s.show('end'); zone(s, 'hand'); s.note(`Rabbits ${perms(s, 'Rabbit').length}, Soldiers ${perms(s, 'Soldier').length}, clamp attached to ${s.t.cards[cl].attachedTo ?? 'nothing'}`); lives(s);
  },
  'R3-146': () => {
    const s = new Stage('R3-146', [{ battlefield: ['Kaalia of the Vast'], hand: ['Ancient Copper Dragon', 'Toski, Bearer of Secrets'] }, { battlefield: ['Lab Bear', 'Mountain'], hand: ['Lightning Bolt'] }]);
    const ka = bf(s, 'Kaalia of the Vast'), cd = s.findAny('Ancient Copper Dragon', 0);
    order(s);
    att(s, [ka]); s.show('Kaalia trigger');
    get(s, 1); s.will(/target/i, offer(s, 'Bolt target', [ka]), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.resolveTop(); s.show('Bolt resolved');
    s.will(/Kaalia/i, offer(s, 'Kaalia put', (q) => (q.kind === 'may' ? true : [cd])), 0, true);
    s.will(/block/i, () => [], 1, true); s.will(/roll|d20/i, 1, 0, true); dmgShow(s);
    hold(s, 0); s.resolveTop(); s.show('Kaalia trigger resolved'); chars(s, cd); s.note(`Dragon tapped=${s.t.cards[cd].tapped}; step ${s.t.step}`);
    passOn(s); s.settle(); s.show('main 2'); lives(s); s.note(`Treasures ${perms(s, 'Treasure').length}`); zone(s, 'hand'); zone(s, 'graveyard');
  },
  'R3-147': () => {
    const s = new Stage('R3-147', [{ battlefield: ['Ashcloud Phoenix', 'Panoptic Projektor', ...n(6, 'Mountain')] }, { battlefield: ['Lab Dragon'] }]);
    const ph = bf(s, 'Ashcloud Phoenix'), od = bf(s, 'Lab Dragon', 1);
    order(s); blockers(s, 1, [od], 'Phoenix'); dmgShow(s);
    att(s, [ph]); toTrig(s); s.show('after damage, dies trigger'); dmg(s, od);
    hold(s, 0); s.resolveTop(); s.show('Phoenix returned'); chars(s, ph); where(s); s.note(`faceDown ${s.t.cards[ph].faceDown} tapped ${s.t.cards[ph].tapped}`);
    acts(s, { kind: 'turn_face_up', seat: 0, iid: ph, pay: { sources: s.sources(n(6, 'Mountain'), 0) } }, 'turns the face-down Phoenix face up, paying {4}{R}{R}');
    s.show('turned face up'); chars(s, ph);
    hold(s, 0); s.resolveTop(); s.show('one resolved'); lives(s); hold(s, 0); s.resolveTop(); s.show('second resolved'); lives(s); dmg(s, od); chars(s, ph); passOn(s); s.show('main 2'); lives(s);
  },
  'R3-148': () => {
    const s = new Stage('R3-148', [{ battlefield: ['Goldlust Triad', 'Siren Stormtamer', ...n(7, 'Mountain'), 'Island'], hand: ['Great Train Heist'] }, { battlefield: ['Plains'], hand: ['Path to Exile'] }]);
    const tr = bf(s, 'Goldlust Triad'), si = bf(s, 'Siren Stormtamer');
    const ts = () => s.note(`Treasures: ${perms(s, 'Treasure').length} (tapped ${perms(s, 'Treasure').filter((i) => s.t.cards[i].tapped).length})`);
    order(s); dmgShow(s);
    att(s, [tr, si]); s.show('myriad trigger'); hold(s, 0); s.resolveTop(); s.show('myriad resolved'); till(s, 'declare_blockers', 0);
    s.will(/Great Train Heist|target/i, offer(s, 'Heist target', ['p1']), 0);
    s.put('Great Train Heist', 0, {}, { pay: n(7, 'Mountain'), modes: [0, 1, 2] }); s.show('Heist cast'); hold(s, 0); s.resolveTop(); s.show('Heist resolved'); chars(s, tr); chars(s, si);
    s.will(/which creatures/i, (q) => { s.note(`second attack question (step ${s.t.step}): offered ${q.among.map((i) => s.label(i)).join(', ')}`); s.show('at the second attack'); ts(); return [tr, si]; }, 0);
    for (let i = 0; i < 12 && !s.snap?.stack.items.length && !s.snap?.pending; i++) s.act({ kind: 'pass', seat: pri(s) }, 'pass');
    s.replies(); s.show('after first combat damage / triggers'); lives(s);
    hold(s, 0); s.resolveTop(); hold(s, 0); s.resolveTop(); s.replies(); ts(); where(s);
    for (let i = 0; i < 20 && !(s.snap?.stack.items.some((x) => /myriad/i.test(x.text))) && s.t.turn === 3 && s.t.step !== 'main2'; i++) { s.replies(); if (s.snap?.stack.items.some((x) => /myriad/i.test(x.text))) break; if (pri(s) === null) break; s.act({ kind: 'pass', seat: pri(s) }, 'pass'); }
    s.replies(); s.show('second combat, myriad'); where(s);
    get(s, 1); s.will(/target/i, offer(s, 'Path target', [tr]), 1); s.will(/search/i, (q) => (q.kind === 'may' ? false : []), undefined, true);
    s.put('Path to Exile', 1, {}, { pay: ['Plains'] }); get(s, 0);
    s.abilities(si);
    s.will(/target/i, offer(s, 'Stormtamer targets', (q) => q.among.slice(0, 1)), 0);
    s.use(si, abil(s, si, /counter/i), 0, { pay: ['Island'] }); s.show('Stormtamer activated'); hold(s, 0); s.resolveTop(); s.show('Stormtamer resolved');
    s.settle(); passOn(s); s.settle(); s.show('main 2'); lives(s); ts(); zone(s, 'graveyard', 1);
  },
  'R3-149': () => {
    const s = new Stage('R3-149', [{ battlefield: ['Llanowar Loamspeaker', 'Skullclamp', 'Forest', 'Forest'], hand: ['Crop Rotation'], library: ['Lab Bear', 'Lab Elf', 'Oran-Rief, the Vastwood'] }, {}]);
    const lo = bf(s, 'Llanowar Loamspeaker'), cl = bf(s, 'Skullclamp'), [a, b] = perms(s, 'Forest');
    order(s); s.abilities(lo); s.note(`Forest A ${a}, Forest B ${b}`);
    s.will(/target/i, offer(s, 'Loamspeaker target', [a]), 0);
    s.use(lo, abil(s, lo, /animate|become|Elemental|set_pt|base/i), 0); s.settle(); s.show('Forest A animated'); chars(s, a);
    s.use(b, 0, 0); s.show('B tapped');
    s.will(/Skullclamp|target/i, offer(s, 'Skullclamp target', [a]), 0);
    s.use(cl, abil(s, cl, /attach|equip/i), 0, { pay: [] }); s.settle(); s.show('equipped'); chars(s, a);
    s.use(a, 0, 0); s.show('A tapped');
    s.will(/sacrifice/i, offer(s, 'sacrifice for Crop Rotation', [a]), 0);
    s.will(/search/i, offer(s, 'search', (q) => [q.among.find((i) => s.name(i) === 'Oran-Rief, the Vastwood')]), 0);
    s.put('Crop Rotation', 0, {}, { pay: [] }); s.show('Crop Rotation cast'); hold(s, 0); s.resolveTop(); s.show('top resolved'); zone(s, 'hand'); s.settle(); s.show('end'); zone(s, 'hand'); zone(s, 'graveyard'); s.note(`clamp attached to ${s.t.cards[cl].attachedTo ?? 'nothing'}`);
  },
  'R3-150': () => {
    const s = new Stage('R3-150', [{ battlefield: ['Solemn Simulacrum', 'Lab Relic', ...n(9, 'Island')], hand: ['Temporal Tribulation'], library: n(6, 'Island') }, {}, { battlefield: ['Plains'], hand: ['Path to Exile'] }, {}]);
    const so = bf(s, 'Solemn Simulacrum'), re = bf(s, 'Lab Relic'), is = perms(s, 'Island'), tt = s.findAny('Temporal Tribulation', 0);
    const lands = () => s.note(`your lands ${s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Island').length} (tapped ${s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Island' && s.t.cards[i].tapped).length})`);
    order(s); s.will(/which creatures/i, () => [], undefined, true);
    s.will(/search/i, offer(s, 'search', (q) => (q.kind === 'may' ? true : [q.among.find((i) => s.name(i) === 'Island')])), 0, true);
    get(s, 2); s.will(/target/i, offer(s, 'Path target', [so]), 2);
    s.will(/search/i, (q) => { s.note('CARA IS OFFERED A SEARCH'); return q.kind === 'may' ? false : []; }, 2, true);
    s.put('Path to Exile', 2, {}, { pay: ['Plains'] }); get(s, 0);
    is.slice(0, 3).forEach((i) => s.use(i, 0, 0));
    s.will(/target/i, offer(s, 'Tribulation targets', [so, is[0]]), 0);
    s.put(tt, 0, {}, { pay: [] }); s.show('Tribulation cast'); s.resolveTop(); s.show('Tribulation resolved'); s.settle(); s.show('stack empty'); zone(s, 'exile'); zone(s, 'graveyard'); zone(s, 'hand', 2);
    s.abilities(tt);
    hold(s, 0); till(s, 'end', 0); s.show('end step, delayed trigger'); hold(s, 0); s.resolveTop(); s.show('cards return'); hold(s, 0); s.resolveTop(); s.show('Solemn enter trigger resolved'); lands(); where(s);
    s.note(`graveyard: ${s.t.players[0].zones.graveyard.map((i) => s.name(i)).join(', ')}`);
    s.will(/target/i, offer(s, 'Tribulation targets (flashback)', [so, re]), 0);
    s.put(tt, 0, { alt: 'flashback' }, { from: 'graveyard', pay: n(6, 'Island') }); s.show('flashback cast'); s.resolveTop(); s.show('flashback resolved'); s.settle(); s.show('your end step'); zone(s, 'exile'); lands();
    s.to('next_turn'); s.note(`turn ${s.t.turn} active ${s.t.activeSeat} step ${s.t.step}`); s.show('Opp\'s main phase'); zone(s, 'exile'); lands();
    till(s, 'end', 0); s.show('Opp\'s end step'); hold(s, 0); s.resolveTop(); s.show('cards return'); hold(s, 0); s.resolveTop(); s.show('enter trigger'); lands(); zone(s, 'exile');
  },
  'R3-151': () => {
    const s = new Stage('R3-151', [{ battlefield: ['Lazotep Quarry', ...n(6, 'Mountain')], graveyard: ['Solemn Simulacrum', 'Satyr Wayfinder'], library: ['Lab Bear', 'Mountain', 'Mountain'] }, { battlefield: n(3, 'Plains'), hand: ['Generous Gift'] }]);
    const lq = bf(s, 'Lazotep Quarry'), so = s.findAny('Solemn Simulacrum', 0), sw = s.findAny('Satyr Wayfinder', 0);
    order(s); s.abilities(lq);
    s.will(/target/i, offer(s, 'Quarry targets', (q) => { s.note(q.among.includes(sw) ? 'Wayfinder IS offered' : 'Wayfinder is not offered'); return [so]; }), 0);
    s.will(/sacrifice/i, offer(s, 'sacrifice', [lq]), 0);
    s.use(lq, abil(s, lq, /Zombie/i), 0, { x: 4, pay: n(6, 'Mountain') }); s.show('Quarry activated'); s.resolveTop(); s.show('ability resolved');
    const tok = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken); chars(s, tok);
    get(s, 1); s.will(/target/i, offer(s, 'Gift target', [tok]), 1);
    s.put('Generous Gift', 1, {}, { pay: n(3, 'Plains') });
    s.will(/draw/i, (q) => { s.note(`asked: ${q.text}`); return true; }, 0, true);
    s.will(/search/i, (q) => { s.note(`asked: ${q.kind} ${q.text}`); return q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : [q.among.find((i) => s.name(i) === 'Mountain')]; }, 0, true);
    s.resolveTop(); s.show('Gift resolved'); hold(s, 0); s.resolveTop(); s.show('top trigger resolved'); zone(s, 'hand'); s.resolveTop(); s.settle(); s.show('end'); zone(s, 'hand'); zone(s, 'exile'); zone(s, 'graveyard'); s.note(`token still around: ${s.zoneOf(tok)}`);
  },
});
