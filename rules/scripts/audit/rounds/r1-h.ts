// @ts-nocheck: a transcript script, run with tsx
import { Stage, play } from '../stage';

const step = (s: Stage, until: string) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until: until as never }, `goes to ${until}`); s.replies(); return s; };
/** Pass until the top item has left the stack; what is asked afterwards is left open. */
const one = (s: Stage) => {
  const top = s.snap?.stack.items.at(-1)?.id;
  for (let i = 0; top && i < 40 && !s.crashed && !s.snap?.stuck; i++) {
    if (!s.snap?.stack.items.some((x) => x.id === top)) break;
    if (s.snap.pending) { s.reply(); continue; }
    if (s.snap.stack.priority == null || !s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass')) break;
  }
  return s;
};
const hold = (s: Stage, seat = 0) => s.act({ kind: 'hold', seat }, 'raises a hand (hold)');
/** Pass (the other seats too) until this seat has priority. */
const give = (s: Stage, seat: number) => {
  s.replies();
  if (!s.snap?.stack.items.length && seat !== s.t.activeSeat) hold(s, seat);
  for (let i = 0; i < 6 && !s.snap?.pending; i++) {
    const p = s.snap?.stack.priority ?? s.t.activeSeat;
    if (p === seat) break;
    if (!s.act({ kind: 'pass', seat: p }, 'pass')) break;
  }
  return s;
};
const hand = (s: Stage, seat = 0) => s.note(`${s.t.players[seat].name} hand: ${s.t.players[seat].zones.hand.map((i) => s.name(i)).join(', ') || 'empty'}`);
const mana = (s: Stage, when: string) => s.note(`unspent mana ${when}: pool ${JSON.stringify(s.snap?.pool?.['0'] ?? {})}; tied ${JSON.stringify((s.snap?.tied?.['0'] ?? []).map((x: any) => x.mana))}`);
const toDamage = (s: Stage) => { for (let i = 0; i < 3 && ['beginning_of_combat', 'declare_attackers', 'declare_blockers'].includes(s.t.step!) && !s.snap?.stack.items.length && !s.snap?.stuck; i++) step(s, 'combat_damage'); return s; };
const chars = (s: Stage, iid: string) => s.note(`${s.name(iid)} chars: ${JSON.stringify(s.chars(iid))}`);
const lives = (s: Stage) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}`).join(', ')}`);
const bf = (s: Stage, name: string, seat = 0) => s.find(name, seat, 'battlefield');
const dmgOf = (s: Stage, ...ids: string[]) => ids.forEach((i) => s.note(`${s.name(i)}: zone ${s.zoneOf(i)}, damage ${(s.t.cards[i] as any)?.damage ?? s.snap?.overlay?.damage?.[i] ?? 0}`));
const raw = (s: Stage, answer: unknown) => { const p = s.snap?.pending; if (p) s.act({ kind: 'answer', seat: p.seat, answer: answer as never }, `answers (unoffered, on purpose): ${JSON.stringify(answer)}`); return s; };
const order = (s: Stage) => s.will(/order/i, (q: any) => q.items.map((i: any) => i.id), undefined, true);

play({
  'R1-193': () => {
    const s = new Stage('R1-193', [{ battlefield: ['Yarus, Roar of the Old Gods', 'Forest', 'Forest', 'Forest', 'Lab Relic'], hand: ['Ainok Survivalist'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Relic'] }, {}]);
    const relic = bf(s, 'Lab Relic', 2);
    s.will(/block with which/i, ['Lab Bear'], 1); s.will(/block with which/i, [], 2, true); s.will(/block with which/i, [], 3, true);
    s.will(/target/i, [relic], 0);
    const a = s.find('Ainok Survivalist', 0, 'hand');
    s.put('Ainok Survivalist', 0, { faceDown: 'megamorph' }, { pay: ['Forest', 'Forest', 'Forest'] }); s.settle(); s.show('face down on the battlefield'); chars(s, a);
    s.attack([a]); s.show('attack declared'); s.block([['Lab Bear', a]]); s.show('blocked'); step(s, 'combat_damage'); s.show('after combat damage, triggers'); hand(s); lives(s);
    one(s); s.show("Yarus's trigger resolved"); chars(s, a);
    s.replies(); s.show("Ainok's trigger on the stack");
    s.settle(); s.show('end'); if (s.zoneOf(a) === 'battlefield') chars(s, a);
  },
  'R1-194': () => {
    const s = new Stage('R1-194', [{ battlefield: ['Temur War Shaman', ...Array(6).fill('Forest'), ...Array(4).fill('Mountain')], hand: ['Ainok Survivalist', "Chandra's Ignition"] }, { battlefield: ['Lab Elf'] }, { battlefield: ['Lab Bear', 'Lab Relic'] }]);
    const a = s.find('Ainok Survivalist', 0, 'hand'), relic = bf(s, 'Lab Relic', 2), elf = bf(s, 'Lab Elf', 1), ws = bf(s, 'Temur War Shaman');
    order(s);
    s.will(/target/i, (q: any) => !q.among ? true : [q.among.includes(relic) ? relic : q.among.includes(a) ? a : elf], 0, true);
    s.will(/fight/i, true, 0, true);
    s.put('Ainok Survivalist', 0, { faceDown: 'megamorph' }, { pay: ['Forest', 'Forest', 'Forest'] }); s.settle(); s.show('face down'); 
    hold(s);
    s.put("Chandra's Ignition", 0, {}, { pay: ['Mountain', 'Mountain', 'Mountain', 'Mountain', 'Forest'] }); s.show('Ignition on the stack');
    s.act({ kind: 'turn_face_up', seat: 0, iid: a, pay: { sources: s.sources(['Forest', 'Forest'], 0) } as never }, 'turns Ainok face up, paying with 2 Forests'); s.replies(); s.show('turned face up, triggers'); chars(s, a);
    one(s); s.replies(); s.show('first trigger resolved'); one(s); s.replies(); s.show('second trigger resolved'); chars(s, a); chars(s, ws);
    s.settle(); s.show('Ignition resolved'); lives(s);
    for (const [n, seat] of [['Temur War Shaman', 0], ['Ainok Survivalist', 0]]) { const c = s.t.cards[n === 'Temur War Shaman' ? ws : a]; s.note(`${n}: zone ${s.zoneOf(c.iid)}, damage ${JSON.stringify((c as any).damage ?? s.snap?.overlay?.damage?.[c.iid] ?? null)}, counters ${JSON.stringify(c.counters)}`); }
  },
  'R1-195': () => {
    const s = new Stage('R1-195', [{ battlefield: ['Terror of the Peaks', ...Array(4).fill('Plains'), ...Array(3).fill('Mountain'), ...Array(3).fill('Swamp')], hand: ['Kaalia of the Vast', 'Mithril Coat'] }, {}, { battlefield: ['Swamp', 'Swamp'], hand: ['Infernal Grasp'] }, { battlefield: ['Swamp', 'Swamp'], hand: ['Infernal Grasp'] }]);
    const terror = bf(s, 'Terror of the Peaks'), kaalia = s.find('Kaalia of the Vast', 0, 'hand'), coat = s.find('Mithril Coat', 0, 'hand');
    order(s);
    s.will(/Terror of the Peaks/i, ['p3'], 0);
    s.will(/Infernal Grasp/i, [kaalia], 3); s.will(/Infernal Grasp/i, [terror], 2);
    s.put('Kaalia of the Vast', 0, {}, { pay: ['Mountain', 'Plains', 'Swamp', 'Swamp'] }); s.resolveTop(); s.replies(); s.show("Kaalia resolved, Terror's trigger");
    give(s, 3); s.put('Infernal Grasp', 3, {}, { pay: ['Swamp', 'Swamp'], hold: true }); s.replies(); s.show('Grasp on Kaalia'); lives(s);
    give(s, 0); s.put('Mithril Coat', 0, {}, { pay: ['Plains', 'Plains', 'Plains'], hold: true }); s.replies(); s.show('Coat on the stack');
    one(s); s.replies(); s.show('Coat resolved, its trigger'); one(s); s.show('Coat trigger resolved'); chars(s, kaalia);
    one(s); s.show('Grasp resolved'); lives(s); one(s); s.show('Terror trigger resolved'); lives(s);
    s.settle(); s.abilities('Mithril Coat');
    const b = s.behaviourOf(s.t.cards[coat].defId); const eq = b.faces[0].abilities.findIndex((x: any) => x.kind === 'activated' || /equip/i.test(JSON.stringify(x)) && x.costs);
    s.will(/Mithril Coat/i, [terror], 0); s.use('Mithril Coat', eq, 0, { pay: ['Mountain', 'Mountain', 'Swamp'], hold: true }); s.replies(); s.settle(); s.show('equipped'); chars(s, kaalia); chars(s, terror);
    give(s, 2); s.put('Infernal Grasp', 2, {}, { pay: ['Swamp', 'Swamp'], hold: true }); s.replies(); s.show('Cara casts Grasp on Terror'); lives(s);
    s.settle(); s.show('end'); lives(s);
  },
  'R1-196': () => {
    const s = new Stage('R1-196', [{ battlefield: ['Questing Beast', 'Bloated Contaminator', 'Forest', 'Forest', 'Forest'], hand: ["Garruk's Uprising"] }, { battlefield: ['Nissa, Who Shakes the World', 'Lab Dragon', 'Lab Bear'] }, {}]);
    const nissa = bf(s, 'Nissa, Who Shakes the World', 1), qb = bf(s, 'Questing Beast'), bear = bf(s, 'Lab Bear', 1), dragon = bf(s, 'Lab Dragon', 1);
    const have = s.t.cards[nissa].counters.loyalty ?? 0; if (have !== 5) s.setup({ type: 'counter', seat: 1, iid: nissa, kind: 'loyalty', delta: 5 - have });
    order(s);
    s.will(/block with which/i, [], 2, true);
    s.will(/assign|damage/i, (q: any) => (q.parts ? q.parts.map((p: any) => (/Dragon/.test(p.label) ? 1 : 3)) : true), 0, true);
    s.will(/proliferate/i, ['p2'], 0, true);
    s.will(/target/i, [nissa], 0, true);
    s.put("Garruk's Uprising", 0, {}, { pay: ['Forest', 'Forest', 'Forest'] }); s.resolveTop(); s.show('Uprising resolved, trigger'); hand(s); s.settle(); s.show('entering trigger resolved'); hand(s);
    const con = bf(s, 'Bloated Contaminator');
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: qb, defender: 1 }, { iid: con, defender: 2 }] }, 'attacks with Questing Beast → Opp, Bloated Contaminator → Cara'); s.show('attacks declared');
    s.note('Opp first tries to block Questing Beast with Lab Bear');
    s.act({ kind: 'answer', seat: 1, answer: [bear] as never }, 'answers (unoffered, on purpose): Lab Bear blocks'); s.show('after the Bear block attempt');
    s.reply([dragon]); s.replies(); s.show('after the Dragon block');
    if (s.t.step === 'declare_blockers') step(s, 'combat_damage'); s.show('damage and triggers'); lives(s);
    one(s); s.show('one trigger resolved'); lives(s); one(s); s.show('second resolved'); s.settle(); s.show('end'); lives(s);
    s.note(`poison: ${JSON.stringify(s.t.players.map((p: any) => [p.name, p.poison, p.counters]))}`);
  },
  'R1-197': () => {
    const s = new Stage('R1-197', [{ battlefield: Array(5).fill('Swamp'), hand: ["Patriarch's Bidding"], graveyard: ['Lab Dragon', 'Lab Elf'] }, { battlefield: ['Slippery Bogbonder'], graveyard: ['Lab Bear', 'Lab Elf'] }, { battlefield: Array(7).fill('Island'), hand: ['Cyclonic Rift'], graveyard: ['Lab Dragon', 'Wall of Omens'] }]);
    s.will(/type/i, 'Dragon', 0); s.will(/type/i, 'Elf', 1); s.will(/type/i, 'Bear', 2);
    s.put("Patriarch's Bidding", 0, {}, { pay: Array(5).fill('Swamp') }); s.settle(); s.show('Bidding resolved'); hand(s, 2);
    give(s, 2); s.put('Cyclonic Rift', 2, { alt: 'overload' }, { pay: Array(7).fill('Island'), hold: true }); s.replies(); s.show('overloaded Rift on the stack');
    s.settle(); s.show('end'); hand(s, 0); hand(s, 1); hand(s, 2);
  },
  'R1-198': () => {
    const s = new Stage('R1-198', [{ battlefield: ['Tannuk, Memorial Ensign', ...Array(4).fill('Forest')], hand: ['Darksteel Citadel', 'Earth Rumble'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }, {}]);
    const cit = s.find('Darksteel Citadel', 0, 'hand'), dr = bf(s, 'Lab Dragon', 1);
    order(s);
    s.will(/Earth Rumble|earthbend|fight|target/i, (q: any) => { s.note(`choices: ${q.among?.map((i: string) => s.name(i)).join(', ')} (${q.min}-${q.max})`); return q.among.includes(dr) && q.among.includes(cit) ? [cit, dr] : q.among.includes(dr) ? [dr] : [cit]; }, 0, true);
    s.will(/Swords/i, [cit], 2);
    s.land('Darksteel Citadel'); s.show('Citadel played'); s.settle(); s.show("Tannuk's trigger resolved"); lives(s); hand(s);
    s.put('Earth Rumble', 0, {}, { pay: Array(4).fill('Forest') }); s.show('Rumble on the stack'); one(s); s.replies(); s.show('Rumble resolved, follow-up trigger'); chars(s, cit);
    s.settle(); s.show('fight done'); chars(s, cit); dmgOf(s, cit, dr);
    give(s, 2); s.put('Swords to Plowshares', 2, {}, { pay: ['Plains'], hold: true }); s.replies(); s.show('Swords on the stack');
    one(s); s.show('Swords resolved'); lives(s); one(s); s.show('next trigger resolved'); one(s); s.show('and the next'); s.settle(); s.show('end'); lives(s); hand(s); if (s.zoneOf(cit) === 'battlefield') chars(s, cit);
  },
  'R1-199': () => {
    const s = new Stage('R1-199', [{ battlefield: Array(4).fill('Plains'), hand: ['Wall of Omens'] }, { battlefield: ['Island', 'Island', 'Lab Relic'], hand: ['Cyclonic Rift'] }, { battlefield: [...Array(7).fill('Island'), 'Wall of Omens'], hand: ['Cyclonic Rift'] }]);
    const w = s.find('Wall of Omens', 0, 'hand');
    s.will(/Cyclonic Rift/i, [w], 1);
    s.put('Wall of Omens', 0, {}, { pay: ['Plains', 'Plains'] }); one(s); s.show('Wall resolved, draw trigger');
    give(s, 1); s.put('Cyclonic Rift', 1, {}, { pay: ['Island', 'Island'], hold: true }); s.replies(); s.show('Rift on the stack');
    one(s); s.show('Rift resolved'); s.settle(); s.show('draw trigger resolved'); hand(s);
    s.put('Wall of Omens', 0, {}, { pay: ['Plains', 'Plains'] }); s.settle(); s.show('Wall again, trigger resolved'); hand(s);
    give(s, 2); s.put('Cyclonic Rift', 2, { alt: 'overload' }, { pay: Array(7).fill('Island'), hold: true }); s.replies(); s.show('overload on the stack');
    s.settle(); s.show('end'); hand(s, 0); hand(s, 1); hand(s, 2);
  },
  'R1-200': () => {
    const s = new Stage('R1-200', [{ battlefield: ['Silent Arbiter', 'Aerid Konstrari', 'Mountain', 'Mountain', 'Mountain', 'Forest', 'Forest', 'Forest'] }, { battlefield: ['Lab Dragon', 'Lab Dragon'] }, {}, {}]);
    const aer = bf(s, 'Aerid Konstrari'), arb = bf(s, 'Silent Arbiter'), [d1, d2] = s.all('Lab Dragon', 1);
    order(s);
    s.abilities('Aerid Konstrari');
    const ab = s.behaviourOf(s.t.cards[aer].defId).faces[0].abilities.findIndex((x: any) => x.kind === 'activated');
    s.use(aer, ab, 0, { pay: ['Mountain', 'Mountain', 'Mountain', 'Forest', 'Forest', 'Forest'] }); s.settle(); s.show('ability resolved'); chars(s, aer);
    s.note('first try: Aerid → Opp together with Silent Arbiter → Cara');
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: aer, defender: 1 }, { iid: arb, defender: 2 }] }, 'attacks with both'); s.show('after the attempt with two');
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: aer, defender: 1 }] }, 'attacks with Aerid alone → Opp'); s.show('attack declared');
    s.note('Opp first tries to block with both Lab Dragons');
    if (s.snap?.pending) { raw(s, [d1, d2]); s.show('after the attempt with two blockers'); s.reply([d1]); }
    else { s.act({ kind: 'advance', seat: 0, until: 'declare_blockers', blockers: [{ blocker: d1, attacker: aer }, { blocker: d2, attacker: aer }] }, 'blocks with both'); s.show('after the attempt with two blockers'); s.block([[d1, aer]]); }
    s.show('blocked'); toDamage(s); s.show('damage, triggers'); dmgOf(s, aer, d1, d2); lives(s);
    s.settle(); s.show('end');
  },
  'R1-201': () => {
    const s = new Stage('R1-201', [{ battlefield: Array(7).fill('Island'), hand: ['Volatile Stormdrake', 'Brazen Borrower // Petty Theft'] }, { battlefield: ['Reidane, God of the Worthy // Valkmira, Protector\'s Shield'] }, { battlefield: Array(5).fill('Plains'), hand: ['Settle the Wreckage'] }, {}]);
    const rei = s.t.players[1].zones.battlefield[0], drake = s.find('Volatile Stormdrake', 0, 'hand'), bor = s.t.players[0].zones.hand.find((i) => i !== drake), settle = s.find('Settle the Wreckage', 2, 'hand');
    order(s);
    s.will(/Volatile Stormdrake.*(target|exchange)|target for Volatile/i, [rei], 0);
    s.will(/energy|\{E\}|pay/i, true, 0, true);
    s.will(/Petty Theft/i, [drake], 0);
    s.will(/Settle the Wreckage/i, ['p0'], 2);
    s.put(drake, 0, {}, { pay: ['Island', 'Island'] }); s.resolveTop(); s.replies(); s.show('Stormdrake resolved, trigger');
    s.settle(); s.show('trigger resolved'); s.note(`energy/counters: ${JSON.stringify(s.t.players.map((p: any) => [p.name, p.energy, p.counters]))}`);
    s.put(bor, 0, { half: 1 }, { pay: ['Island', 'Island'], hold: true }); s.replies(); s.show('Petty Theft on the stack'); s.settle(); s.show('Theft resolved'); hand(s, 0); hand(s, 1);
    s.put(bor, 0, {}, { from: 'exile', pay: ['Island', 'Island', 'Island'] }); s.settle(); s.show('Borrower cast from exile');
    give(s, 2);
    s.note(`cost of Settle the Wreckage for Cara now: ${JSON.stringify(s.cost(settle, 2)?.lines)}`);
    s.put(settle, 2, {}, { pay: Array(5).fill('Plains'), hold: true }); s.replies(); s.show('after the attempt to cast Settle'); s.settle(); s.show('after passing with it on the stack'); hand(s, 2);
  },
  'R1-202': () => {
    const s = new Stage('R1-202', [{ battlefield: ['Branching Evolution', 'Lab Bear', 'Forest', 'Forest', 'Forest'], hand: ["Archdruid's Charm"] }, { battlefield: ['Lab Elf', 'Forest', 'Forest', 'Forest'], hand: ["Archdruid's Charm"] }, { battlefield: ['Wall of Omens'] }, {}]);
    const bear = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf', 1), wall = bf(s, 'Wall of Omens', 2);
    order(s);
    const pick = (prefs: string[]) => (q: any) => { s.note(`choices: ${q.among?.map((i: string) => `${s.name(i)}(${s.t.players[s.t.cards[i].controller].name})`).join(', ')}`); return [prefs.find((x) => q.among.includes(x))]; };
    s.will(/Archdruid's Charm/i, pick([bear, wall]), 0, true);
    s.will(/Archdruid's Charm/i, pick([elf, bear]), 1, true);
    s.put("Archdruid's Charm", 0, {}, { modes: [1], pay: ['Forest', 'Forest', 'Forest'], hold: true }); s.replies(); s.show('your Charm on the stack'); s.settle(); s.show('resolved'); chars(s, bear); dmgOf(s, bear, wall);
    give(s, 1); s.put("Archdruid's Charm", 1, {}, { modes: [1], pay: ['Forest', 'Forest', 'Forest'], hold: true }); s.replies(); s.show("Opp's Charm on the stack"); s.settle(); s.show('end'); chars(s, bear); chars(s, elf); dmgOf(s, bear, elf);
  },
  'R1-203': () => {
    const s = new Stage('R1-203', [{ battlefield: ['Gix, Yawgmoth Praetor'] }, { battlefield: ['Mountain', 'Mountain'], hand: ['Abrade'] }, { battlefield: ['Lab Bear', 'Lab Elf'] }], { turn: 1 });
    const gix = bf(s, 'Gix, Yawgmoth Praetor');
    order(s);
    s.will(/block with which/i, [], 0, true); s.will(/block with which/i, [], 1, true);
    s.will(/Abrade/i, [gix], 1);
    s.will(/pay 1 life|Gix/i, true, 2);
    s.note("starts on turn 1 (You) and goes on to Cara's turn 3");
    s.to('next_turn'); s.to('next_turn'); s.show("Cara's turn 3");
    s.attack([['Lab Bear', 1], ['Lab Elf', 0]]); toDamage(s); s.show('damage, triggers'); lives(s);
    give(s, 1); s.put('Abrade', 1, {}, { modes: [0], pay: ['Mountain', 'Mountain'], hold: true }); s.replies(); s.show('Abrade on the stack');
    one(s); s.show('Abrade resolved'); s.settle(); s.show('end'); lives(s); hand(s, 0); hand(s, 2);
  },
  'R1-204': () => {
    const s = new Stage('R1-204', [{ battlefield: ['Giant Space Amoeba', 'Forest'], hand: ['Elvish Mystic'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Sam Kirk, Xenoanthropologist'] }, {}]);
    const am = bf(s, 'Giant Space Amoeba'), sam = bf(s, 'Sam Kirk, Xenoanthropologist', 2);
    order(s);
    s.will(/block with which/i, [], 1, true); s.will(/block with which/i, [], 2, true); s.will(/block with which/i, [], 3, true);
    s.will(/Giant Space Amoeba/i, (q: any) => { s.note(`choices: ${q.among?.map((i: string) => s.name(i)).join(', ')}`); return [sam]; }, 0);
    s.attack([['Giant Space Amoeba', 2]]); s.show('attack, trigger'); one(s); s.show('trigger resolved'); chars(s, sam); for (const i of s.all('Giant Space Amoeba')) chars(s, i);
    toDamage(s); s.show('after combat damage'); lives(s);
    s.to('main2'); s.put('Elvish Mystic', 0, {}, { pay: ['Forest'], hold: true }); s.replies(); s.show('Mystic on the stack'); one(s); s.show("Sam Kirk's trigger resolved"); s.settle(); s.show('end'); lives(s);
  },
  'R1-205': () => {
    const s = new Stage('R1-205', [{ battlefield: ['Venat, Heart of Hydaelyn // Hydaelyn, the Mothercrystal', 'Island', 'Island'], hand: ['Mana Drain'] }, { battlefield: [...Array(5).fill('Mountain'), 'Lab Relic'], hand: ['Goldspan Dragon'] }], { turn: 2 });
    const venat = s.t.players[0].zones.battlefield[0], relic = bf(s, 'Lab Relic', 1), gold = s.find('Goldspan Dragon', 1, 'hand');
    order(s);
    s.will(/Mana Drain/i, (q: any) => [q.among[0]], 0);
    s.note("starts on turn 2 (You) and goes on to Opp's turn 3");
    s.to('next_turn'); s.show("Opp's turn 3"); hand(s);
    s.put('Goldspan Dragon', 1, {}, { pay: Array(5).fill('Mountain'), hold: true }); s.replies();
    give(s, 0); s.put('Mana Drain', 0, {}, { pay: ['Island', 'Island'], hold: true }); s.replies(); s.show('Mana Drain on the stack');
    s.settle(); s.show('countered'); mana(s, "on Opp's turn"); hand(s);
    for (let i = 0; i < 8 && !(s.t.activeSeat === 0 && (s.snap?.stack.items.length || s.t.step === 'main1')) && !s.snap?.stuck; i++) step(s, 'next_turn');
    s.show('your turn 4, as it stops'); mana(s, 'now');
    s.settle(); s.show('trigger resolved'); mana(s, 'now');
    s.abilities('Venat, Heart of Hydaelyn // Hydaelyn, the Mothercrystal');
    const ab = s.behaviourOf(s.t.cards[venat].defId).faces[0].abilities.findIndex((x: any) => x.kind === 'activated');
    s.will(/Venat/i, [relic], 0);
    s.use(venat, ab, 0, { pay: ['Island', 'Island'], hold: true }); s.replies(); s.show('Sundering on the stack'); mana(s, 'after paying'); s.settle(); s.show('resolved'); chars(s, venat); s.note(`Venat tapped ${s.t.cards[venat].tapped}, face ${s.t.cards[venat].faceIndex}, iid ${venat}`);
    step(s, 'beginning_of_combat'); s.show('beginning of combat'); s.settle(); s.to('main2'); s.show('main 2'); hand(s); chars(s, venat);
  },
  'R1-206': () => {
    const s = new Stage('R1-206', [{ battlefield: ["Tilonalli's Summoner", 'Mountain', 'Mountain', 'Mountain'] }, { battlefield: ['Lab Bear'] }]);
    const su = bf(s, "Tilonalli's Summoner"), bear = bf(s, 'Lab Bear', 1);
    order(s);
    s.will(/block with which/i, [bear], 1);
    s.will(/which attacker|block which|Lab Bear/i, [su], 1);
    s.will(/value|choose X|X =|for X/i, 2, 0);
    s.will(/pay/i, (q: any) => ({ sources: s.sources(['Mountain', 'Mountain', 'Mountain'], 0).map((x) => ({ iid: x.iid, index: x.index })) }), 0);
    s.attack([su]); s.show('attack, trigger on the stack'); one(s); s.replies(); s.show('trigger resolved');
    s.block([['Lab Bear', su]]); s.show('blocked'); toDamage(s); s.show('after damage'); dmgOf(s, su, bear); lives(s);
    step(s, 'end'); s.show('end step, trigger'); s.settle(); s.show('after it resolved');
    s.note(`cards in exile/bf of You: ${s.t.players[0].zones.exile.map((i) => s.name(i)).join(', ') || 'none in exile'}`);
  },
});
