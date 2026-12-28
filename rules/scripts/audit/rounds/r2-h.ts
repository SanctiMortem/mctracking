// @ts-nocheck
import { Stage, play } from '../stage';
import { altCosts } from '../../../engine/altCosts';
import { predefinedTokenDef } from '../../../engine/tokens';

const n = (k: number, c: string) => Array(k).fill(c) as string[];
const step = (s: Stage, until: string) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until: until as never }, `goes to ${until}`); s.replies(); return s; };
const hand = (s: Stage, seat = 0) => s.note(`${s.t.players[seat].name} hand: ${s.t.players[seat].zones.hand.map((i) => s.name(i)).join(', ') || 'empty'}`);
const zone = (s: Stage, seat: number, z: string) => s.note(`${s.t.players[seat].name} ${z}: ${s.t.players[seat].zones[z].map((i) => s.name(i)).join(', ') || 'empty'}`);
const chars = (s: Stage, name: string, seat = 0) => { try { const i = s.findAny(name, seat, 'battlefield'); s.note(`${s.name(i)} chars: ${JSON.stringify(s.chars(i))}`); } catch (e) { s.note(`${name} is not on the battlefield`); } };
const lives = (s: Stage) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}${p.poison ? ` poison ${p.poison}` : ''}`).join(', ')}`);
const bf = (s: Stage, name: string, seat = 0) => s.find(name, seat, 'battlefield');
const cnt = (s: Stage, name: string, seat = 0, z = 'battlefield') => s.all(name, seat, z).length;
/** Try to cast at one target: the offered choices are shown; if the target isn't offered the cast is cancelled. */
function aim(s: Stage, card: string, seat: number, target: string, how: any = {}, o: any = {}) {
  const ok = s.put(card, seat, how, { ...o, hold: true });
  if (!ok) return false;
  for (let i = 0; i < 6 && s.snap?.pending; i++) {
    const q: any = s.question;
    if (!/target/i.test(q.text)) { s.reply(); continue; }
    const ids = q.among ?? [];
    const want = ids.find((x: string) => x === target || (s.t.cards[x] && s.name(x) === target));
    if (!want) { s.note(`${target} is not among the offered targets: ${ids.map((x: string) => s.label(x)).join(', ')}`); s.act({ kind: 'cancel', seat: s.snap.pending.seat }, 'cancels the cast'); return false; }
    s.note(`${s.label(want)} IS offered as a target`);
    if (!s.reply({ raw: [want] })) { s.act({ kind: 'cancel', seat: s.snap.pending.seat }, 'cancels the cast'); return false; }
  }
  return true;
}

/** The other player raises a hand so the active player's pass hands them priority in this same step. */
function give(s: Stage, seat: number) { s.act({ kind: 'hold', seat }, 'raises a hand (hold)'); s.pass(); s.note(`step ${s.t.step}, priority seat ${s.snap?.stack.priority}`); }

const order = (s: Stage, ...res: RegExp[]) => s.will(/order your/i, (q: any) => { s.note(`order asked of seat ${s.snap!.pending!.seat}`); const rank = (l: string) => { const k = res.findIndex((r) => r.test(l)); return k < 0 ? res.length : k; }; return [...q.items].sort((a: any, b: any) => rank(a.label) - rank(b.label)).map((i: any) => i.id); }, undefined, true);

const dmg = (s: Stage, i: string) => (s.t.cards[i] as any).damage ?? (s.snap?.overlay as any)?.damage?.[i] ?? 0;
const find = (s: Stage, name: string, seat: number, z: any) => s.find(name, seat, z);
const flags = (s: Stage, name: string, seat = 0) => { try { const i = s.findAny(name, seat, 'battlefield'); const c = s.chars(i); s.note(`${s.name(i)}: ${c.power}/${c.toughness} ${c.typeLine} tapped=${s.t.cards[i].tapped} counters=${JSON.stringify(s.t.cards[i].counters)} keywords=${JSON.stringify(c.keywords)} attacking=${c.attacking}${c.attacking ? ` seat ${c.attackingSeat}` : ''} controller=${s.t.players[c.controller].name}`); } catch { s.note(`${name} is not on ${s.t.players[seat].name}'s battlefield`); } };
/** Index of the activated ability whose text fits. */
const abil = (s: Stage, iid: string, re?: RegExp) => s.behaviourOf(s.t.cards[iid].defId)!.faces[0].abilities.findIndex((x: any) => x.kind === 'activated' && !x.isManaAbility && (!re || re.test(JSON.stringify(x))));
/** Combat damage steps: show the board whenever a damage question comes, and deal it. */
/** Get to Your own upkeep of a fresh turn (nothing drawn yet): through Opp's turn, then stop on the way with a hand up. */
function yourUpkeep(s: Stage) {
  s.to('next_turn');
  for (let i = 0; i < 20 && !(s.t.activeSeat === 0 && s.t.step === 'upkeep'); i++) {
    s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all)');
    const p = s.snap?.stack.priority;
    if (p === null || p === undefined) s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'next_turn' }, 'goes on'); else s.act({ kind: 'pass', seat: p }, 'pass');
    s.replies();
  }
  s.note(`CHANGED: the scene starts in Your upkeep of turn ${s.t.turn} (the scene opens at turn 3 main phase, so it went round the table once); step ${s.t.step}, active seat ${s.t.activeSeat}`);
}
const mi = (s: Stage, i: string) => { const all = s.behaviourOf(s.t.cards[i].defId)?.faces[0].abilities ?? []; const k = all.findIndex((x: any) => x.isManaAbility); return k < 0 ? 1 : k; };
const damageSteps = (s: Stage) => { let k = 0; s.will(/^(?!.*target which player).*combat damage/i, () => { s.show(`before damage is dealt (question ${++k})`); lives(s); return 0; }, undefined, true); };
play({
  'R2-194': () => {
    const s = new Stage('R2-194', [{ battlefield: ['Kaalia of the Vast', 'Swamp', 'Swamp'], hand: ['Twinflame Tyrant', 'Sign in Blood'] }, {}, {}]);
    const ka = bf(s, 'Kaalia of the Vast'), tt = s.find('Twinflame Tyrant', 0, 'hand');
    s.will(/Kaalia/i, (q: any) => (q.kind === 'may' ? true : q.among ? [q.among.includes(tt) ? tt : q.among[0]] : 0), 0, true);
    s.attack([ka]); s.show('attack'); s.settle(); s.show('trigger resolved'); flags(s, 'Twinflame Tyrant');
    if (s.t.step === 'declare_attackers') s.block([]); if (['declare_attackers', 'declare_blockers'].includes(s.t.step!)) step(s, 'main2');
    s.settle(); s.show('after damage'); lives(s); s.note(`step ${s.t.step}`);
    s.will(/target/i, 'p1', 0);
    s.put('Sign in Blood', 0, {}, { pay: ['Swamp', 'Swamp'] }); s.settle(); s.show('end'); lives(s); hand(s, 1);
  },

  'R2-195': () => {
    // (Rewritten 2026-12-28: the script leaned on the "Deal combat damage" button, which the game no longer has, to stop here. You hold every priority, so the blocks and the two damage steps are three stops.)
    const s = new Stage('R2-195', [{ battlefield: ['Kaalia of the Vast', 'Gisela, Blade of Goldnight'], hand: ['Ancient Copper Dragon'] }, {}, { battlefield: ['Lab Dragon'] }, {}]);
    s.will(/roll a d20/i, 1, 0, true);
    const ka = bf(s, 'Kaalia of the Vast'), gi = bf(s, 'Gisela, Blade of Goldnight'), cd = s.find('Ancient Copper Dragon', 0, 'hand'), ld = bf(s, 'Lab Dragon', 2);
    s.will(/Kaalia of the Vast/i, (q: any) => (q.kind === 'may' ? true : q.among ? [q.among.includes(cd) ? cd : q.among[0]] : 0), 0, true);
    s.will(/block with which/i, [ld], 2); s.will(/blocks which attacker/i, /Kaalia/, 2); s.will(/block with which/i, [], 1, true); s.will(/block with which/i, [], 3, true);
    damageSteps(s);
    s.stays(0); s.attack([[ka, 2], [gi, 1]]); s.show('attack'); s.resolveTop(); s.show('Kaalia trigger resolved'); flags(s, 'Ancient Copper Dragon');
    if (s.t.step === 'declare_attackers') s.block([[ld, ka]]); s.toDamage(); s.toDamage(); s.act({ kind: 'hold', seat: 0, on: false }, 'lowers the hand');
    s.show('after damage, trigger'); lives(s); s.settle(); if (['declare_blockers'].includes(s.t.step!)) step(s, 'main2'); s.settle(); s.show('end'); lives(s); s.note(`Treasures: ${cnt(s, 'Treasure')}; damage on Lab Dragon ${dmg(s, ld)}`);
  },

  'R2-196': () => {
    const s = new Stage('R2-196', [{ battlefield: ['Valakut Exploration', 'Exploration'], hand: ["Valgavoth's Lair"], library: ['Treetop Village', 'Forest', 'Forest'] }, {}, {}]);
    const tv = s.t.players[0].zones.library[0], f2 = s.t.players[0].zones.library[1];
    s.will(/colou?r/i, (q: any) => Math.max(0, q.options.findIndex((o: string) => /red|\{R\}/i.test(o))), 0);
    s.land("Valgavoth's Lair"); s.show('Lair played'); s.note(`Lair chosen: ${JSON.stringify(s.t.cards[bf(s, "Valgavoth's Lair")].chosen)}`);
    s.settle(); s.show('landfall resolved'); zone(s, 0, 'exile');
    s.act({ kind: 'play_land', seat: 0, iid: tv }, 'plays Treetop Village from exile'); s.replies(); s.show('Village played'); s.settle(); s.show('landfall resolved again'); zone(s, 0, 'exile');
    const ex = s.t.players[0].zones.exile[0];
    s.act({ kind: 'play_land', seat: 0, iid: ex }, 'plays the exiled Forest'); s.replies(); s.show('after the try');
    step(s, 'end'); s.show('end step'); s.settle(); s.show('end'); lives(s); zone(s, 0, 'graveyard'); zone(s, 0, 'exile');
  },

  'R2-197': () => {
    const s = new Stage('R2-197', [{ battlefield: ['Jungle Basin', ...n(5, 'Forest')], hand: ['Earth Rumble'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Bear'] }]);
    const jb = bf(s, 'Jungle Basin'), cb = bf(s, 'Lab Bear', 2);
    let k = 0;
    s.will(/Earth Rumble/i, (q: any) => { k++; s.note(`Earth Rumble question ${k} offers: ${(q.among ?? q.options ?? []).map((i: string) => `${s.label(i)}(${s.t.players[s.t.cards[i]?.controller]?.name})`).join(', ')}`); if (q.kind === 'may') return true; const want = [jb, cb].filter((i) => q.among.includes(i)); return k === 1 ? [jb] : [want[0] ?? q.among[0]]; }, 0, true);
    s.put('Earth Rumble', 0, {}, { pay: n(4, 'Forest') }); s.show('cast'); s.resolveTop(); s.show('Earth Rumble resolved'); flags(s, 'Jungle Basin');
    s.will(/Jungle Basin/i, (q: any) => { s.note(`Basin question: ${q.kind} ${(q.among ?? q.options ?? []).map((i: string) => `${s.label(i)}${s.t.cards[i]?.tapped ? ' (tapped)' : ''}`).join(', ')}`); if (q.kind === 'may' || q.kind === 'pay') return true; if (q.among) return [q.among.find((i: string) => !s.t.cards[i].tapped) ?? q.among[0]]; return Math.max(0, q.options.findIndex((o: string) => /return/i.test(o))); }, 0, true);
    s.resolveTop(); s.show('after the fight trigger'); zone(s, 0, 'graveyard');
    for (let i = 0; i < 5 && s.snap?.stack.items.length; i++) { s.resolveTop(); s.show(`after stack item ${i + 1}`); }
    s.show('end'); flags(s, 'Jungle Basin'); hand(s); zone(s, 0, 'graveyard');
  },

  'R2-198': () => {
    const s = new Stage('R2-198', [{ battlefield: ['Sam Kirk, Xenoanthropologist', 'Lab Dragon', "Saryth, the Viper's Fang", 'Forest', 'Forest'], hand: ['Mosswort Bridge'], library: ['Twinflame Tyrant', 'Forest', 'Forest', 'Forest'] }, {}, { battlefield: ['Sam Kirk, Xenoanthropologist'] }]);
    const tt = s.t.players[0].zones.library[0], sar = bf(s, "Saryth, the Viper's Fang");
    s.will(/hideaway|Mosswort Bridge — (exile|choose|look)/i, (q: any) => { s.note(`hideaway shows: ${(q.cards ?? q.among ?? []).map((i: string) => s.name(i)).join(', ')}`); if (q.kind === 'dig') return { top: [tt], away: q.cards.filter((i: string) => i !== tt) }; return [tt]; }, 0);
    s.land('Mosswort Bridge'); s.show('Bridge played'); s.settle(); s.show('hideaway resolved'); zone(s, 0, 'exile'); s.note(`library bottom 3: ${s.t.players[0].zones.library.slice(-3).map((i) => s.name(i)).join(', ')}; exiled card face down: ${s.t.cards[tt].faceDown}`);
    const br = bf(s, 'Mosswort Bridge');
    s.abilities(sar); s.abilities(br);
    s.will(/target/i, [br], 0);
    s.use(sar, abil(s, sar), 0, { pay: ['Forest'] }); s.settle(); s.show('Bridge untapped');
    s.will(/Mosswort Bridge|play|cast|without paying/i, (q: any) => { s.note(`asked: ${q.text}`); return q.kind === 'may' ? true : q.among ? [q.among[0]] : 0; }, 0, true);
    s.use(br, abil(s, br), 0, { pay: ['Forest'] }); s.show('Bridge ability activated');
    for (let i = 0; i < 6 && s.snap?.stack.items.length; i++) { s.resolveTop(); s.show(`after stack item ${i + 1}`); }
    s.show('end'); [0, 2].forEach((p) => s.note(`${s.t.players[p].name} Clues: ${cnt(s, 'Clue', p)}`));
  },

  'R2-199': () => {
    const s = new Stage('R2-199', [{ battlefield: ['Lieutenant Nyota Uhura', ...n(4, 'Forest'), ...n(4, 'Island'), 'Plains'], hand: ["T'Pring, Never Parted"] }, { battlefield: ['Lab Bear'] }, {}, { library: ['Lightning Bolt', 'Lab Bear', 'Forest'] }]);
    const uh = bf(s, 'Lieutenant Nyota Uhura'), lb = bf(s, 'Lab Bear', 1), bolt = s.t.players[3].zones.library[0];
    let k = 0;
    s.will(/T'Pring/i, (q: any) => { k++; if (q.kind === 'may') return true; if (q.options) return Math.max(0, q.options.findIndex((o: string) => /fight/i.test(o))); return q.max > 1 ? [uh, lb].filter((i) => q.among.includes(i)) : [q.among.includes(uh) && k === 1 ? uh : q.among.includes(lb) ? lb : q.among[0]]; }, 0, true);
    s.put("T'Pring, Never Parted", 0, {}, { pay: ['Forest', 'Forest', 'Forest', 'Island', 'Island'] }); s.resolveTop(); s.show("T'Pring resolved"); s.resolveTop(); s.show('enters trigger resolved'); hand(s);
    s.settle(); s.show('draw trigger resolved'); hand(s); s.note(`damage on Uhura ${dmg(s, uh)}`);
    s.abilities(uh);
    s.will(/target/i, 'p3', 0);
    s.use(uh, abil(s, uh), 0, { pay: ['Forest', 'Island', 'Island', 'Plains'] }); s.show('Uhura activated');
    s.will(/Uhura|Lightning Bolt|cast|without paying/i, (q: any) => { s.note(`asked: ${q.text}; offered ${(q.among ?? q.options ?? []).map((i: string) => s.label(i)).join(', ')}`); if (q.kind === 'may') return true; if (/target/i.test(q.text)) return [uh]; return q.among ? [q.among.includes(bolt) ? bolt : q.among[0]] : 0; }, 0, true);
    s.resolveTop(); s.show('Uhura ability resolved'); s.settle(); s.show('end'); hand(s); zone(s, 3, 'graveyard'); zone(s, 3, 'exile'); s.note(`Dani library bottom 3: ${s.t.players[3].zones.library.slice(-3).map((i) => s.name(i)).join(', ')} (of ${s.t.players[3].zones.library.length})`);
  },

  'R2-200': () => {
    const s = new Stage('R2-200', [{ battlefield: ['Djeru and Hazoret'], graveyard: n(7, 'Forest'), library: ['Lab Bear', 'The Warring Triad', 'Forest', 'Forest', 'Forest', 'Forest', 'Swamp'] }, {}, {}, {}]);
    const dj = bf(s, 'Djeru and Hazoret'), wt = s.t.players[0].zones.library[1];
    s.will(/Djeru and Hazoret/i, (q: any) => { s.note(`offered: ${(q.among ?? q.cards ?? q.fit ?? []).map((i: string) => s.name(i)).join(', ')}${q.fit ? ` (may take: ${q.fit.map((i: string) => s.name(i)).join(', ')})` : ''}`); if (q.kind === 'may') return true; if (q.kind === 'dig') return { top: [wt], away: q.cards.filter((i: string) => i !== wt) }; return [wt]; }, 0, true);
    s.will(/block with which/i, [], 1, true);
    s.attack([dj]); s.show('attack'); flags(s, 'Djeru and Hazoret'); s.settle(); s.show('trigger resolved'); zone(s, 0, 'exile');
    if (s.t.step === 'declare_attackers') s.block([]); if (['declare_attackers', 'declare_blockers'].includes(s.t.step!)) step(s, 'main2'); s.settle(); s.show('after damage'); lives(s); s.note(`step ${s.t.step}; library top is ${s.name(s.t.players[0].zones.library[0])}`);
    s.put(wt, 0, {}, { from: 'exile', pay: 'self' }); s.settle(); s.show('Triad resolved'); flags(s, 'The Warring Triad');
    const tr = bf(s, 'The Warring Triad');
    s.note(`library top before the activation: ${s.t.players[0].zones.library.slice(0, 2).map((i) => s.name(i)).join(', ')}`);
    s.abilities(tr);
    s.will(/target/i, 'p2', 0); s.will(/which mana|colou?r/i, (q: any) => { s.note(`asked of ${s.t.players[s.snap!.pending!.seat].name}`); return Math.max(0, q.options.findIndex((o: string) => /\{G\}/.test(o))); }, undefined, true);
    const k = s.behaviourOf(s.t.cards[tr].defId)!.faces[0].abilities.findIndex((x: any) => x.kind === 'activated');
    s.use(tr, k, 0); s.show('Triad ability activated'); flags(s, 'The Warring Triad'); zone(s, 0, 'graveyard'); s.note(`graveyard count ${s.t.players[0].zones.graveyard.length}; floating ${JSON.stringify(s.snap?.pool)}`);
    s.settle(); s.show('ability resolved'); s.note(`floating ${JSON.stringify(s.snap?.pool)}`);
  },

  'R2-201': () => {
    const s = new Stage('R2-201', [{ battlefield: [...n(4, 'Swamp'), ...n(3, 'Forest')], hand: ['Binding the Old Gods', 'Iridescent Vinelasher'], library: ['Forest', 'Forest', 'Forest', 'Underground Mortuary'] }, { battlefield: ['Lab Elf'] }, { battlefield: ['Lab Relic'] }]);
    s.note('seats: You, Opp (Lab Elf), Cara (Lab Relic)');
    const rel = bf(s, 'Lab Relic', 2), mort = s.t.players[0].zones.library.find((i) => s.name(i) === 'Underground Mortuary')!;
    s.put('Iridescent Vinelasher', 0, { offspring: true } as any, { pay: ['Swamp', 'Swamp', 'Swamp'] }); s.settle(); s.show('Vinelasher and token');
    for (const i of s.t.players[0].zones.battlefield.filter((x) => /Vinelasher/.test(s.name(x)))) s.note(`${s.name(i)} token=${s.chars(i).isToken} ${s.chars(i).power}/${s.chars(i).toughness}`);
    s.will(/target/i, [rel], 0);
    s.put('Binding the Old Gods', 0, {}, { pay: ['Swamp', 'Forest', 'Forest', 'Forest'] }); s.settle(); s.show('chapter I resolved'); flags(s, 'Binding the Old Gods');
    s.rules = [];
    let t = 0;
    s.will(/search|Binding the Old Gods/i, (q: any) => { if (q.kind === 'may') return true; s.note(`search offers: ${[...new Set((q.among ?? []).map((i: string) => s.name(i)))].join(', ')}`); return [q.among.find((i: string) => s.name(i) === 'Underground Mortuary') ?? q.among[0]]; }, 0, true);
    s.will(/target/i, (q: any) => { const p = ['p1', 'p2'][t++ % 2]; s.note(`target question ${t}: ${q.text} → ${p}`); return [p]; }, 0, true);
    order(s);
    s.will(/which opponent/i, () => [['p1', 'p2'][t++ % 2]], 0, true);
    s.will(/surveil/i, (q: any) => (q.kind === 'may' ? true : { top: q.cards, away: [] }), 0, true);
    s.to('next_turn'); s.show("Opp's turn"); flags(s, 'Binding the Old Gods'); s.to('next_turn'); s.show("Cara's turn"); flags(s, 'Binding the Old Gods');
    s.to('next_turn'); s.show('Your next turn'); flags(s, 'Binding the Old Gods'); flags(s, 'Underground Mortuary'); lives(s); s.note(`turn ${s.t.turn}, step ${s.t.step}; lands in hand not played`);
  },

  'R2-202': () => {
    const s = new Stage('R2-202', [{ battlefield: n(8, 'Swamp'), hand: ['Archon of Cruelty'] }, { battlefield: ['Kokusho, the Evening Star'], hand: ['Forest'] }, {}, {}]);
    s.setup({ type: 'life', seat: 3, delta: -36 });
    s.will(/target|which opponent/i, 'p1', 0);
    s.put('Archon of Cruelty', 0, {}, { pay: n(8, 'Swamp') }); s.resolveTop(); s.show('Archon resolved, trigger');
    s.resolveTop(); s.show('Archon trigger resolved'); lives(s); hand(s); hand(s, 1); zone(s, 1, 'graveyard');
    s.resolveTop(); s.show('Kokusho trigger resolved'); lives(s); s.note(`lost: ${s.t.players.map((p) => `${p.name} ${(p as any).lost ?? (p as any).out ?? false}`).join(', ')}; phase ${s.t.phase}, active ${s.t.activeSeat}`); s.pass(); s.note(`step ${s.t.step}, priority seat ${s.snap?.stack.priority}`);
  },

  'R2-203': () => {
    const s = new Stage('R2-203', [{ battlefield: [...n(4, 'Forest'), ...n(5, 'Mountain'), ...n(2, 'Swamp'), 'Lab Elf'], hand: ['Threats Around Every Corner', "Chandra's Ignition"], library: ['Hunted Horror', 'Lightning Bolt'] }, { battlefield: ['Lab Dragon'] }, {}, {}]);
    const hh = s.t.players[0].zones.library[0], ld = bf(s, 'Lab Dragon', 1), le = bf(s, 'Lab Elf');
    s.will(/manifest/i, (q: any) => { s.note(`manifest dread shows: ${(q.cards ?? q.among ?? []).map((i: string) => s.name(i)).join(', ')}`); return q.kind === 'dig' ? { top: [hh], away: q.cards.filter((i: string) => i !== hh) } : [hh]; }, 0);
    s.will(/search/i, (q: any) => (q.kind === 'may' ? true : [q.among.find((i: string) => s.name(i) === 'Forest')]), 0, true);
    order(s);
    s.put('Threats Around Every Corner', 0, {}, { pay: n(4, 'Forest') }); s.resolveTop(); s.show('Threats resolved'); s.resolveTop(); s.show('manifest dread resolved'); zone(s, 0, 'graveyard'); s.settle(); s.show('land fetched');
    for (const i of s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].faceDown)) s.note(`face-down: ${JSON.stringify(s.chars(i))}`);
    s.will(/target/i, [hh], 0);
    s.put("Chandra's Ignition", 0, {}, { pay: n(5, 'Mountain') }); s.show('Ignition on the stack');
    s.act({ kind: 'turn_face_up', seat: 0, iid: hh, pay: { sources: s.sources(['Swamp', 'Swamp'], 0).map((x) => ({ iid: x.iid, index: x.index })) } }, 'turns Hunted Horror face up (2 Swamps)'); s.replies(); s.show('turned face up'); flags(s, 'Hunted Horror');
    s.settle(); s.show('Ignition resolved'); lives(s); s.note(`Centaurs: ${[1, 2, 3].map((p) => cnt(s, 'Centaur', p)).join(',')}; damage on Horror ${dmg(s, hh)}`);
  },
  'R2-204': () => {
    const s = new Stage('R2-204', [{ battlefield: ['Lab Dragon', 'Lab Bear', ...n(7, 'Mountain')], hand: ['Great Train Heist'] }, {}, {}]);
    const ld = bf(s, 'Lab Dragon'), lb = bf(s, 'Lab Bear');
    s.will(/block with which/i, [], 1, true); s.will(/block with which/i, [], 2, true);
    damageSteps(s);
    s.attack([[ld, 1], [lb, 2]]); s.show('attack'); s.note(`step ${s.t.step}, priority ${s.snap?.stack.priority}`);
    if (s.t.step === 'declare_attackers') { step(s, 'declare_blockers'); } s.note(`step ${s.t.step}, priority ${s.snap?.stack.priority}`);
    s.will(/Great Train Heist.*choose|choose .*Great Train Heist|spree/i, { modes: [0, 1, 2] }, 0); s.will(/opponent|target/i, 'p1', 0);
    s.put('Great Train Heist', 0, {}, { pay: n(7, 'Mountain') }); s.show('Heist on the stack'); s.resolveTop(); s.show('Heist resolved'); flags(s, 'Lab Dragon'); flags(s, 'Lab Bear');
    let k = 0;
    s.will(/with which creatures/i, () => { s.show(`combat question ${++k}: second combat, attackers asked`); lives(s); s.note(`Treasures: ${cnt(s, 'Treasure')}`); flags(s, 'Lab Dragon'); flags(s, 'Lab Bear'); return [ld, lb]; }, 0, true);
    s.will(/attack whom/i, /All attack Opp/i, 0, true);
    if (s.t.step === 'declare_blockers') step(s, 'main2'); s.settle(); s.replies(40); s.settle(); s.show('end'); lives(s); s.note(`step ${s.t.step}, turn ${s.t.turn}`);
    for (const i of s.t.players[0].zones.battlefield.filter((x) => s.name(x) === 'Treasure')) s.note(`Treasure tapped=${s.t.cards[i].tapped}`);
  },

  'R2-205': () => {
    const s = new Stage('R2-205', [{ battlefield: ['Copperhorn Scout', 'Lab Bear', ...n(18, 'Forest')], hand: ['Finale of Devastation'], library: ['Forest', 'Allosaurus Shepherd'] }, {}]);
    const sc = bf(s, 'Copperhorn Scout'), lb = bf(s, 'Lab Bear'), sh = s.t.players[0].zones.library.find((i) => s.name(i) === 'Allosaurus Shepherd')!;
    s.will(/search|Finale/i, (q: any) => { if (q.kind === 'may') return true; if (q.options) return Math.max(0, q.options.findIndex((o: string) => /library/i.test(o))); s.note(`Finale offers: ${[...new Set(q.among.map((i: string) => s.name(i)))].join(', ')}`); return [sh]; }, 0, true);
    s.put('Finale of Devastation', 0, { x: 10 }, { pay: n(12, 'Forest') }); s.settle(); s.show('Finale resolved'); flags(s, 'Allosaurus Shepherd');
    s.rules = [];
    s.will(/target/i, (q: any) => { s.note(`Scout trigger offers: ${q.among.map((i: string) => s.label(i)).join(', ')}`); return [sh]; }, 0, true);
    s.will(/block with which/i, [], 1, true); damageSteps(s);
    s.attack([sc, sh]); s.show('attack'); s.settle(); s.show('Scout trigger resolved'); flags(s, 'Allosaurus Shepherd'); flags(s, 'Copperhorn Scout');
    if (s.t.step === 'declare_attackers') step(s, 'declare_blockers'); s.note(`step ${s.t.step}, priority ${s.snap?.stack.priority}`);
    s.abilities(sh);
    s.use(sh, abil(s, sh), 0, { pay: n(6, 'Forest') }); s.show('ability on the stack'); s.resolveTop(); s.show('ability resolved'); flags(s, 'Allosaurus Shepherd'); flags(s, 'Copperhorn Scout'); flags(s, 'Lab Bear');
    if (['declare_attackers', 'declare_blockers'].includes(s.t.step!)) step(s, 'main2'); s.settle(); s.show('end'); lives(s);
  },

  'R2-206': () => {
    const s = new Stage('R2-206', [{ battlefield: ['Swamp'], hand: ['Fatal Push', 'Fatal Push'] }, { battlefield: ['Kaalia of the Vast'] }]);
    s.setup({ type: 'token_create', seat: 0, def: predefinedTokenDef('Treasure') ?? predefinedTokenDef('treasure')!, count: 1 });
    const ka = bf(s, 'Kaalia of the Vast', 1); s.show('start');
    s.will(/target/i, [ka], 0, true);
    s.put('Fatal Push', 0, {}, { pay: ['Swamp'] }); s.show('first on the stack'); s.settle(); s.show('first resolved'); zone(s, 0, 'graveyard');
    s.put('Fatal Push', 0, {}, { pay: ['Treasure:B'] }); s.show('second on the stack'); s.settle(); s.show('second resolved'); zone(s, 1, 'graveyard'); zone(s, 0, 'graveyard');
  },

  'R2-207': () => {
    const s = new Stage('R2-207', [{ battlefield: ['Sylvan Library', 'Surrak and Goreclaw', ...n(4, 'Forest')], hand: ['Sign in Blood'], library: ['Glistening Sphere', 'Copperhorn Scout', 'Allosaurus Shepherd'] }, {}]);
    s.setup({ type: 'poison', seat: 1, delta: 2 });
    yourUpkeep(s);
    const [gs, sc, al] = s.t.players[0].zones.library.slice(0, 3);
    let pays = 0;
    s.will(/Sylvan Library/i, (q: any) => {
      s.note(`Sylvan Library asks (${q.kind}): offered ${(q.among ?? q.options ?? []).map((i: string) => s.label(i)).join(', ')}`);
      if (/which do you put on top/i.test(q.text)) return [al];
      if (/put .*back|choose two|drawn this turn/i.test(q.text) && q.among && q.max >= 2) return /on top/i.test(q.text) ? [al] : [gs, al];
      if (q.kind === 'may') { if (/draw 2 cards\?/i.test(q.text)) return true; pays++; return /Glistening/i.test(q.text); }
      if (q.kind === 'pay') { pays++; return /Glistening/i.test(q.text); }
      if (q.options) { pays++; const wantPay = /Glistening/i.test(q.text); return Math.max(0, q.options.findIndex((o: string) => (wantPay ? /pay/i.test(o) : /top|back|library/i.test(o)))); }
      return q.among.filter((i: string) => i === gs || i === al).slice(0, q.max);
    }, 0, true);
    s.act({ kind: 'advance', seat: 0, until: 'draw' }, 'goes to the draw step'); s.replies(); s.show('draw step'); hand(s);
    s.settle(); s.show('Sylvan Library resolved'); hand(s); lives(s); s.note(`library top: ${s.name(s.t.players[0].zones.library[0])}; payment questions seen: ${pays}`);
    if (s.t.step !== 'main1') step(s, 'main1'); s.note(`step ${s.t.step}, turn ${s.t.turn}`);
    s.put(sc, 0, {}, { pay: ['Forest'] }); s.resolveTop(); s.show('Scout resolved'); s.settle(); s.show('Surrak trigger resolved'); flags(s, 'Copperhorn Scout');
    s.will(/proliferate/i, (q: any) => { s.note(`proliferate offers: ${q.among.map((i: string) => s.label(i)).join(', ')}`); return [sc, 'p1'].filter((i) => q.among.includes(i)); }, 0);
    s.put(gs, 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show('end'); flags(s, 'Copperhorn Scout'); flags(s, 'Glistening Sphere'); lives(s); hand(s);
  },

  'R2-208': () => {
    // (Rewritten 2026-12-28: the script leaned on the "Deal combat damage" button, which the game no longer has, to stop here. You hold every priority until Inkshield has resolved.)
    const s = new Stage('R2-208', [{ battlefield: [...n(3, 'Plains'), ...n(2, 'Swamp'), 'Lab Elf'], hand: ['Inkshield'] }, { battlefield: ['Lab Dragon', 'Lab Elf', 'Lab Bear', 'Lab Bear'] }, {}, {}]);
    s.to('next_turn'); s.show("Opp's turn");
    const me = bf(s, 'Lab Elf'), ld = bf(s, 'Lab Dragon', 1), oe = bf(s, 'Lab Elf', 1), [ba, bb] = s.all('Lab Bear', 1);
    s.will(/block with which/i, [], 2, true);
    s.will(/with which creatures/i, () => { s.act({ kind: 'hold', seat: 0 }, 'raises a hand (hold)'); return [ld, oe, ba, bb]; }, 1, true);
    s.will(/attack whom/i, /Split/i, 1); s.will(/which player|attack.*whom|whom does|attacks/i, (q: any) => { const bear = /Bear/.test(q.text) && /4|fourth/.test(q.text); if (q.options) { const k = q.options.findIndex((o: string) => /You/.test(o)); return Math.max(0, k); } return ['p0']; }, 1, true);
    damageSteps(s);
    s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [{ iid: ld, defender: 0 }, { iid: oe, defender: 0 }, { iid: ba, defender: 0 }, { iid: bb, defender: 2 }] }, 'attacks: Dragon, Elf, Bear A → You; Bear B → Cara'); s.replies(); s.show('attack'); s.note(`step ${s.t.step}, priority ${s.snap?.stack.priority}`);
    s.pass();
    s.stays(0); s.reply([me]); s.reply(/Lab Bear/);
    s.show('blocks'); s.note(`step ${s.t.step}, priority ${s.snap?.stack.priority}`);
    s.put('Inkshield', 0, {}, { pay: ['Plains', 'Plains', 'Plains', 'Swamp', 'Swamp'] }); s.resolveTop(); s.show('Inkshield resolved'); s.note(`Inklings now: ${cnt(s, 'Inkling')}`);
    s.act({ kind: 'hold', seat: 0, on: false }, 'lowers the hand'); if (['declare_attackers', 'declare_blockers'].includes(s.t.step!)) step(s, 'main2'); s.settle(); s.show('end'); lives(s); s.note(`Inklings: ${cnt(s, 'Inkling')}`);
    for (const i of s.t.players[0].zones.battlefield.filter((x) => s.name(x) === 'Inkling').slice(0, 1)) s.note(`Inkling: ${JSON.stringify(s.chars(i))}`);
    s.note(`Bear A damage ${dmg(s, ba)}`);
  },

  'R2-209': () => {
    const s = new Stage('R2-209', [{ battlefield: ['Lab Dragon', ...n(2, 'Plains'), ...n(2, 'Mountain'), ...n(4, 'Forest')], hand: ['Ajani, Nacatl Pariah // Ajani, Nacatl Avenger', 'Lightning Bolt', 'Pest Infestation', 'Artifact Mutation'] }, { battlefield: ['Glistening Sphere', 'Lab Relic'] }]);
    const sph = bf(s, 'Glistening Sphere', 1), rel = bf(s, 'Lab Relic', 1);
    const aj = s.find('Ajani, Nacatl Pariah // Ajani, Nacatl Avenger', 0, 'hand');
    s.put(aj, 0, {}, { pay: ['Plains', 'Plains'] }); s.settle(); s.show('Ajani resolved');
    const cat = s.t.players[0].zones.battlefield.find((i) => /Cat/.test(s.name(i)))!;
    s.will(/target/i, [cat], 0); s.will(/Ajani/i, (q: any) => (q.kind === 'may' ? true : 0), 0);
    s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.settle(); s.show('Bolt and Ajani trigger resolved'); flags(s, 'Ajani, Nacatl Pariah // Ajani, Nacatl Avenger');
    s.will(/target/i, [rel], 0);
    s.put('Pest Infestation', 0, { x: 1 }, { pay: n(3, 'Forest') }); s.settle(); s.show('Infestation resolved'); zone(s, 1, 'graveyard'); s.note(`Pests: ${cnt(s, 'Pest')}`);
    s.will(/target/i, [sph], 0);
    s.put('Artifact Mutation', 0, {}, { pay: ['Mountain', 'Forest'] }); s.settle(); s.show('Mutation resolved'); zone(s, 1, 'graveyard'); s.note(`Saprolings: ${cnt(s, 'Saproling')}`);
    s.abilities(aj);
    const faceAbs = s.behaviourOf(s.t.cards[aj].defId)!.faces[1].abilities;
    const k = faceAbs.findIndex((x: any) => x.kind === 'activated' && x.costs.some((c: any) => c.kind === 'loyalty' && c.amount === 0));
    s.will(/target/i, (q: any) => { s.note(`target asked: ${q.text}`); return ['p1']; }, 0, true);
    s.use(aj, k, 0, { face: 1 }); s.show('0 activated'); s.resolveTop(); s.show('0 ability resolved'); s.settle(); s.show('end'); lives(s); flags(s, 'Ajani, Nacatl Pariah // Ajani, Nacatl Avenger');
  },

  'R2-210': () => {
    const s = new Stage('R2-210', [{ battlefield: ["Clive, Ifrit's Dominant // Ifrit, Warden of Inferno", ...n(6, 'Mountain')] }, { battlefield: ['Lab Dragon'] }]);
    const cl = bf(s, "Clive, Ifrit's Dominant // Ifrit, Warden of Inferno"), ld = bf(s, 'Lab Dragon', 1);
    s.abilities(cl);
    const k = s.behaviourOf(s.t.cards[cl].defId)!.faces[0].abilities.findIndex((x: any) => x.kind === 'activated');
    s.will(/target/i, [ld], 0, true);
    s.will(/discard your hand|discard|Clive/i, (q: any) => { s.note(`asked: ${q.text}`); return q.kind === 'may' ? true : q.among ? q.among.slice(0, q.max) : 0; }, 0, true);
    s.use(cl, k, 0, { pay: n(6, 'Mountain') }); s.resolveTop(); s.show('transform resolved'); flags(s, "Clive, Ifrit's Dominant // Ifrit, Warden of Inferno"); s.settle(); s.show('chapter I resolved'); s.note(`Ifrit damage ${dmg(s, cl)}`);
    s.to('next_turn'); s.show('turn 4'); s.to('next_turn'); s.show('turn 5'); flags(s, "Clive, Ifrit's Dominant // Ifrit, Warden of Inferno"); s.note(`turn ${s.t.turn}, step ${s.t.step}, floating ${JSON.stringify(s.snap?.pool)}`);
    s.to('next_turn'); s.note(`after leaving turn 5: floating ${JSON.stringify(s.snap?.pool)}`); s.show('turn 6');
    s.to('next_turn'); s.show('turn 7'); flags(s, "Clive, Ifrit's Dominant // Ifrit, Warden of Inferno"); hand(s); s.note(`turn ${s.t.turn}, step ${s.t.step}, floating ${JSON.stringify(s.snap?.pool)}`); zone(s, 0, 'graveyard');
    s.note('try the transform again'); s.use(cl, k, 0, { pay: n(6, 'Mountain') }); s.show('after the try');
  },

  'R2-211': () => {
    const s = new Stage('R2-211', [{ battlefield: [...n(3, 'Forest'), ...n(2, 'Mountain'), 'Glistening Sphere'], hand: ['Roxanne, Starfall Savant', 'Lightning Bolt', 'Lightning Bolt', 'Lightning Bolt'] }, {}]);
    s.setup({ type: 'token_create', seat: 0, def: predefinedTokenDef('Treasure') ?? predefinedTokenDef('treasure')!, count: 1 });
    const sph = bf(s, 'Glistening Sphere'), tr = bf(s, 'Treasure');
    s.will(/target/i, 'p1', 0, true);
    s.put('Roxanne, Starfall Savant', 0, {}, { pay: [...n(3, 'Forest'), ...n(2, 'Mountain')] }); s.settle(); s.show('Roxanne resolved'); lives(s);
    const met = s.t.players[0].zones.battlefield.find((i) => /Meteorite/.test(s.name(i)))!;
    s.note('try the Meteorite for mana'); s.abilities(met); s.use(met, mi(s, met), 0, { color: 'R' }); s.show('after the Meteorite try');
    s.abilities(tr);
    s.will(/which mana|colou?r/i, (q: any) => { s.note(`colour question offers: ${(q.options ?? []).join(' | ')}`); return Math.max(0, (q.options ?? []).findIndex((o: string) => /\{R\}/.test(o))); }, 0, true);
    s.use(tr, 0, 0, { color: 'R' }); s.show('Treasure sacrificed'); s.note(`floating ${JSON.stringify(s.snap?.pool)}`);
    s.put('Lightning Bolt', 0, {}, { pay: [] }); s.settle(); s.show('first Bolt'); lives(s); s.put('Lightning Bolt', 0, {}, { pay: [] }); s.settle(); s.show('second Bolt'); lives(s); s.note(`floating ${JSON.stringify(s.snap?.pool)}`);
    s.abilities(sph); s.use(sph, mi(s, sph), 0, { color: 'R' }); s.show('Sphere tapped'); s.note(`floating ${JSON.stringify(s.snap?.pool)}`);
    s.put('Lightning Bolt', 0, {}, { pay: [] }); s.settle(); s.show('end'); lives(s); s.note(`floating ${JSON.stringify(s.snap?.pool)}`);
  },

  'R2-212': () => {
    const s = new Stage('R2-212', [{ battlefield: ['Malcolm, Alluring Scoundrel', "King T'Challa // Black Panther, Hope Enduring", 'Reconnaissance Mission'], hand: ['Sign in Blood'] }, {}]);
    const mal = bf(s, 'Malcolm, Alluring Scoundrel'), sib = s.find('Sign in Blood', 0, 'hand');
    s.setup({ type: 'counter', seat: 0, iid: mal, kind: 'chorus', delta: 3 });
    yourUpkeep(s); s.show('upkeep'); hand(s);
    s.act({ kind: 'advance', seat: 0, until: 'draw' }, 'goes to the draw step'); s.replies(); s.show('draw step'); hand(s);
    if (s.t.step !== 'main1') step(s, 'main1'); s.note(`step ${s.t.step}`);
    s.will(/block with which/i, [], 1, true); damageSteps(s);
    order(s, /Reconnaissance/i, /Malcolm/i);
    s.will(/discard/i, [sib], 0); s.will(/cast|without paying/i, (q: any) => { s.note(`asked: ${q.text}`); return q.kind === 'may' ? true : q.among ? [sib] : 0; }, 0, true);
    s.will(/target/i, 'p1', 0); s.will(/Reconnaissance Mission/i, true, 0);
    s.attack([mal]); s.show('after attack'); lives(s);
    if (s.t.step === 'declare_attackers') s.block([]); if (s.t.step === 'declare_blockers') step(s, 'combat_damage'); s.show('damage, triggers'); lives(s);
    for (let i = 0; i < 8 && s.snap?.stack.items.length; i++) { s.resolveTop(); s.show(`after stack item ${i + 1}`); lives(s); hand(s);
      if (i === 0 && s.zoneOf(sib) === 'graveyard') { s.note('try to cast the discarded Sign in Blood from the graveyard without paying'); s.put(sib, 0, { free: true }, { from: 'graveyard' }); s.show('after the try'); lives(s); hand(s); hand(s, 1); }
    }
    s.show('end'); hand(s); hand(s, 1); zone(s, 0, 'graveyard');
  },
  'R2-213': () => {
    const s = new Stage('R2-213', [{ battlefield: ['Plains', ...n(7, 'Forest')], hand: ['Buried in the Garden', 'Artifact Mutation', 'Pest Infestation'] }, { battlefield: ['Lab Dragon', 'Glistening Sphere'] }]);
    const fs = s.all('Forest'), ench = fs[6], ld = bf(s, 'Lab Dragon', 1), sph = bf(s, 'Glistening Sphere', 1);
    const aura = s.find('Buried in the Garden', 0, 'hand');
    let k = 0;
    s.will(/target|enchant|Buried in the Garden/i, (q: any) => { if (q.kind === 'may') return true; s.note(`asked: ${q.text}; offered ${q.among.map((i: string) => s.label(i)).join(', ')}`); return [q.among.includes(ld) ? ld : ench]; }, 0, true);
    s.put(aura, 0, {}, { pay: ['Plains', 'Forest', 'Forest', 'Forest'] }); s.settle(); s.show('Buried resolved'); s.note(`Aura attached to ${s.t.cards[aura].attachedTo === ench ? 'the chosen Forest' : s.t.cards[aura].attachedTo}`); zone(s, 1, 'exile');
    s.rules = [];
    s.will(/which mana|colou?r|add/i, (q: any) => { s.note(`colour question offers: ${(q.options ?? []).join(' | ')}`); return Math.max(0, (q.options ?? []).findIndex((o: string) => /\{R\}/.test(o))); }, 0, true);
    s.use(ench, 0, 0, { color: 'G' }); s.show('enchanted Forest tapped'); s.note(`floating ${JSON.stringify(s.snap?.pool)}`);
    s.rules = [];
    s.will(/target/i, [sph], 0);
    s.put('Artifact Mutation', 0, {}, { pay: [] }); s.settle(); s.show('Mutation resolved'); s.note(`Saprolings: ${cnt(s, 'Saproling')}; floating ${JSON.stringify(s.snap?.pool)}`);
    s.will(/target/i, [aura], 0);
    s.put('Pest Infestation', 0, { x: 1 }, { pay: s.all('Forest').filter((i) => !s.t.cards[i].tapped).map(() => 'Forest') }); s.resolveTop(); s.show('Infestation resolved'); s.note(`stack now: ${s.snap?.stack.items.map((i) => i.text).join(' | ') || 'empty'}`); s.settle(); s.show('end'); s.note(`Pests: ${cnt(s, 'Pest')}; Lab Dragon zone ${s.zoneOf(ld)}, controller ${s.t.players[s.t.cards[ld].controller].name}; the Forest chars ${JSON.stringify(s.chars(ench))}`);
  },

  'R2-214': () => {
    const s = new Stage('R2-214', [{ battlefield: ['Whip of Erebos', ...n(4, 'Swamp')], graveyard: ['Kokusho, the Evening Star'] }, {}, {}, {}]);
    const wh = bf(s, 'Whip of Erebos'), ko = s.find('Kokusho, the Evening Star', 0, 'graveyard');
    s.abilities(wh);
    s.will(/target/i, [ko], 0); s.will(/block with which/i, [], 2, true);
    s.use(wh, abil(s, wh), 0, { pay: n(4, 'Swamp') }); s.settle(); s.show('Whip resolved'); flags(s, 'Kokusho, the Evening Star');
    s.attack([ko], 2); if (s.t.step === 'declare_attackers') s.block([]); if (['declare_attackers', 'declare_blockers'].includes(s.t.step!)) step(s, 'main2'); s.settle(); s.show('after damage'); lives(s);
    step(s, 'end'); s.show('end step'); s.note(`stack: ${s.snap?.stack.items.map((i) => i.text).join(' | ') || 'empty'}`); s.settle(); s.show('end'); lives(s); zone(s, 0, 'exile'); zone(s, 0, 'graveyard');
  },

  'R2-215': () => {
    const s = new Stage('R2-215', [{ battlefield: [...n(4, 'Swamp'), 'Mountain'], hand: ['Stitch Together', 'Stitch Together', 'Lightning Bolt'], graveyard: ['Archaeomancer', 'Kokusho, the Evening Star', ...n(4, 'Forest')] }, {}]);
    const ar = s.find('Archaeomancer', 0, 'graveyard'), ko = s.find('Kokusho, the Evening Star', 0, 'graveyard');
    s.will(/target/i, [ar], 0);
    s.put('Stitch Together', 0, {}, { pay: ['Swamp', 'Swamp'] }); s.settle(); s.show('first Stitch resolved'); hand(s); zone(s, 0, 'graveyard');
    s.will(/target/i, 'p1', 0);
    s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.settle(); s.show('Bolt resolved'); lives(s); zone(s, 0, 'graveyard'); s.note(`graveyard count ${s.t.players[0].zones.graveyard.length}`);
    s.will(/target/i, [ko], 0);
    s.put('Stitch Together', 0, {}, { pay: ['Swamp', 'Swamp'] }); s.settle(); s.show('second Stitch resolved'); hand(s); zone(s, 0, 'graveyard'); s.note(`graveyard count ${s.t.players[0].zones.graveyard.length}`);
  },

  'R2-216': () => {
    const s = new Stage('R2-216', [{ battlefield: ['Galadriel, Light of Valinor', 'Forest', ...n(4, 'Island')], hand: ['Noble Hierarch', 'Archaeomancer', 'Copperhorn Scout'], graveyard: ['Sign in Blood'], library: ['Lightning Bolt', 'Swamp', 'Fatal Push'] }, {}]);
    const ga = bf(s, 'Galadriel, Light of Valinor'), sib = s.find('Sign in Blood', 0, 'graveyard');
    const mode = (re: RegExp) => (q: any) => { const k = q.options.findIndex((o: string, i: number) => re.test(o) && !q.unavailable?.[i]); if (k < 0) s.note(`# wanted mode ${re} is not available`); return q.kind === 'choose_modes' ? [String(Math.max(0, k))] : Math.max(0, k); };
    s.will(/Galadriel/i, mode(/scry/i), 0);
    s.will(/scry/i, (q: any) => { if (!q.cards) return 0; s.note(`scry sees: ${q.cards.map((i: string) => s.name(i)).join(', ')}`); return { top: [], away: q.cards }; }, 0);
    s.put('Noble Hierarch', 0, {}, { pay: ['Forest'] }); s.settle(); s.show('Hierarch and trigger resolved'); hand(s); s.note(`library top ${s.name(s.t.players[0].zones.library[0])}; bottom 2: ${s.t.players[0].zones.library.slice(-2).map((i) => s.name(i)).join(', ')}`);
    s.rules = [];
    s.will(/Galadriel/i, mode(/add|\{G\}/i), 0); s.will(/target/i, [sib], 0); order(s, /Galadriel/i, /Archaeomancer/i);
    s.put('Archaeomancer', 0, {}, { pay: n(4, 'Island') }); s.resolveTop(); s.show('Archaeomancer resolved, triggers'); s.resolveTop(); s.show('top trigger resolved'); hand(s); s.note(`floating ${JSON.stringify(s.snap?.pool)}`); s.resolveTop(); s.show('second trigger resolved'); s.note(`floating ${JSON.stringify(s.snap?.pool)}`);
    s.rules = [];
    s.will(/Galadriel/i, mode(/counter/i), 0);
    s.put('Copperhorn Scout', 0, {}, { pay: [] }); s.settle(); s.show('end'); hand(s); s.note(`floating ${JSON.stringify(s.snap?.pool)}`);
    for (const x of ['Galadriel, Light of Valinor', 'Noble Hierarch', 'Archaeomancer', 'Copperhorn Scout']) flags(s, x);
  },

  'R2-217': () => {
    const s = new Stage('R2-217', [{ battlefield: ['Daring Piracy', 'Dour Port-Mage', 'Mountain'], hand: ['Frantic Scapegoat'] }, { battlefield: ['Lab Bear'] }]);
    const lb = bf(s, 'Lab Bear', 1);
    s.put('Frantic Scapegoat', 0, {}, { pay: ['Mountain'] }); s.settle(); s.show('Scapegoat and trigger resolved'); flags(s, 'Frantic Scapegoat'); s.note(`Scapegoat mark ${JSON.stringify(s.t.cards[bf(s, 'Frantic Scapegoat')].chosen)}`);
    s.will(/Frantic Scapegoat|suspect/i, (q: any) => { s.note(`asked: ${q.text}`); return q.kind === 'may' ? true : [q.among[0]]; }, 0, true);
    step(s, 'beginning_of_combat'); s.show('combat begins'); s.settle(); s.show('triggers resolved'); flags(s, 'Frantic Scapegoat'); flags(s, 'Pirate');
    const pi = s.t.players[0].zones.battlefield.find((i) => /Pirate/.test(s.name(i)))!;
    s.will(/block with which/i, [lb], 1); s.will(/block with which/i, [], 1, true); s.will(/blocks which/i, 0, 1);
    s.attack([pi]); s.show('attack'); if (s.t.step === 'declare_attackers') s.act({ kind: 'advance', seat: 0, until: 'declare_blockers', blockers: [{ blocker: lb, attacker: pi }] }, 'blocks: Lab Bear blocks the Pirate'); s.replies();
    if (s.t.step === 'declare_attackers') s.block([]); if (['declare_attackers', 'declare_blockers'].includes(s.t.step!)) step(s, 'main2'); s.settle(); s.show('after combat'); lives(s);
    step(s, 'end'); s.show('end step'); s.settle(); s.show('end'); hand(s); s.note(`Pirates anywhere: ${Object.keys(s.t.cards).filter((i) => /Pirate/.test(s.name(i)) && s.zoneOf(i)).map((i) => s.zoneOf(i)).join(', ') || 'none'}`);
  },

  'R2-218': () => {
    const s = new Stage('R2-218', [{ battlefield: n(8, 'Swamp'), hand: ['Haunting Voyage', 'Haunting Voyage'], graveyard: ['Kokusho, the Evening Star', 'Twinflame Tyrant', 'Ancient Copper Dragon', 'Lab Dragon', 'Lab Dragon', 'Archaeomancer'] }, {}]);
    const [h1, h2] = s.all('Haunting Voyage', 0, 'hand'), ko = s.find('Kokusho, the Evening Star', 0, 'graveyard'), tt = s.find('Twinflame Tyrant', 0, 'graveyard');
    s.abilities(h1);
    const k = s.behaviourOf(s.t.cards[h1].defId)!.faces[0].abilities.findIndex((x: any) => /foretell/i.test(JSON.stringify(x)) && x.kind === 'activated');
    s.use(h1, k < 0 ? 0 : k, 0, { zone: 'hand', pay: ['Swamp', 'Swamp'] }); s.show('foretold'); s.note(`stack: ${s.snap?.stack.items.length ?? 0}; face down ${s.t.cards[h1].faceDown}`);
    s.note('try to cast the foretold one now'); s.put(h1, 0, { alt: 'foretell' }, { from: 'exile' }); s.show('after the try');
    const say = (q: any) => { if (q.options && !q.among) { const i = q.options.findIndex((o: string) => o === 'Dragon' || /(^|\W)Dragon(\W|$)/.test(o)); s.note(`asked: ${q.text} (${q.options.length} options)`); return i < 0 ? 0 : i; } s.note(`asked: ${q.text} ${q.min}-${q.max}; offered ${q.among.map((i: string) => s.label(i)).join(', ')}`); return [ko, tt].filter((i) => q.among.includes(i)); };
    s.will(/Haunting Voyage/i, say, 0, true);
    s.put(h2, 0, {}, { pay: n(6, 'Swamp') }); s.show('cast from hand'); s.settle(); s.show('resolved'); zone(s, 0, 'graveyard');
    s.to('next_turn'); s.note(`turn ${s.t.turn} active ${s.t.activeSeat}`); s.to('next_turn'); s.show('turn 5');
    s.put(h1, 0, { alt: 'foretell' }, { from: 'exile' }); s.settle(); s.show('foretold one resolved'); zone(s, 0, 'graveyard'); s.note(`Dragons on the battlefield: ${s.t.players[0].zones.battlefield.filter((i) => /Dragon/.test(s.chars(i).typeLine)).map((i) => s.name(i)).join(', ')}`);
  },

  'R2-219': () => {
    const s = new Stage('R2-219', [{ battlefield: ['Entity Tracker', ...n(4, 'Forest'), ...n(2, 'Plains')], hand: ["Mirari's Wake", 'Journey to Nowhere'] }, {}, { battlefield: ['Lab Dragon', 'Mountain'], hand: ['Lightning Bolt'] }]);
    const et = bf(s, 'Entity Tracker'), ld = bf(s, 'Lab Dragon', 2), mt = bf(s, 'Mountain', 2);
    s.put("Mirari's Wake", 0, {}, { pay: [...n(4, 'Forest'), 'Plains'] }); s.settle(); s.show('Wake and Tracker trigger resolved'); hand(s); flags(s, 'Entity Tracker');
    const pl = s.all('Plains').find((i) => !s.t.cards[i].tapped)!;
    s.use(pl, 0, 0); s.show('Plains tapped'); s.note(`floating ${JSON.stringify(s.snap?.pool)}`);
    s.will(/target/i, [ld], 0); order(s, /Entity Tracker/i, /Journey/i);
    s.put('Journey to Nowhere', 0, {}, { pay: [] }); s.resolveTop(); s.show('Journey resolved, triggers'); s.note(`floating ${JSON.stringify(s.snap?.pool)}`);
    s.pass(2); s.note(`priority seat ${s.snap?.stack.priority}`);
    s.use(mt, 0, 2); s.show("Cara's Mountain tapped"); s.note(`floating ${JSON.stringify(s.snap?.pool)}`);
    s.will(/target/i, [et], 2); s.put('Lightning Bolt', 2, {}, { pay: [] }); s.resolveTop(); s.show('Bolt resolved'); flags(s, 'Entity Tracker'); s.note(`damage on Tracker ${dmg(s, et)}; floating ${JSON.stringify(s.snap?.pool)}`);
    s.settle(); s.show('end'); hand(s); zone(s, 2, 'exile'); flags(s, 'Entity Tracker');
  },

  'R2-220': () => {
    const s = new Stage('R2-220', [{ battlefield: ['Exploration', 'Lab Bear', ...n(4, 'Forest')], hand: ['Springheart Nantuko', 'Underground Mortuary', 'Cabaretti Courtyard'], library: ['Lightning Bolt', 'Forest', 'Forest', 'Plains', 'Treetop Village'] }, {}]);
    const lb = bf(s, 'Lab Bear'), na = s.find('Springheart Nantuko', 0, 'hand');
    s.will(/target|enchant/i, [lb], 0);
    s.put(na, 0, { alt: 'bestow' }, { pay: ['Forest', 'Forest'] }); s.settle(); s.show('bestowed'); flags(s, 'Lab Bear'); flags(s, 'Springheart Nantuko');
    s.rules = [];
    order(s);
    s.will(/surveil/i, (q: any) => (q.kind === 'may' ? true : { top: [], away: q.cards }), 0);
    s.will(/pay \{1\}\{G\}|Springheart/i, (q: any) => { s.note(`asked: ${q.text}`); return true; }, 0);
    s.land('Underground Mortuary'); s.show('Mortuary played, triggers'); s.settle(); s.show('Mortuary triggers resolved'); zone(s, 0, 'graveyard'); for (const i of s.t.players[0].zones.battlefield.filter((x) => s.name(x) === 'Lab Bear')) s.note(`Lab Bear token=${s.chars(i).isToken} ${s.chars(i).power}/${s.chars(i).toughness}`);
    s.rules = [];
    order(s, /sacrifice this/i, /create a 1\/1 green Insect/i);
    s.will(/pay \{1\}\{G\}|Springheart/i, (q: any) => { s.note(`asked: ${q.text} (declined)`); return false; }, 0, true);
    s.will(/search/i, (q: any) => { if (q.kind === 'may') return true; s.note(`search offers: ${[...new Set(q.among.map((i: string) => s.name(i)))].join(', ')}`); return [q.among.find((i: string) => s.name(i) === 'Plains') ?? q.among[0]]; }, 0, true);
    s.land('Cabaretti Courtyard'); s.show('Courtyard played, triggers');
    for (let i = 0; i < 8 && s.snap?.stack.items.length; i++) { s.resolveTop(); s.show(`after stack item ${i + 1}`); }
    s.show('end'); lives(s); zone(s, 0, 'graveyard'); s.note(`Insects ${cnt(s, 'Insect')}, Lab Bears ${cnt(s, 'Lab Bear')}`);
  },
});
