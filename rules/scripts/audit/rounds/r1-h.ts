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
/** Yes to a "search?" question; the named card to a search. */
const find = (name: string) => (q: any) => (q.among ? [q.among.find((i: string) => cur.name(i) === name)] : true);
let cur: Stage;
const order = (s: Stage) => (cur = s).will(/order/i, (q: any) => q.items.map((i: any) => i.id), undefined, true);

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
    s.will(/block with which/i, (q: any) => { s.show('when blocks are asked for'); return [bear]; }, 1);
    s.will(/which attacker/i, 'Summoner', 1);
    s.will(/value|choose X|X =|for X/i, 2, 0);
    s.will(/pay/i, (q: any) => ({ sources: s.sources(['Mountain', 'Mountain', 'Mountain'], 0).map((x) => ({ iid: x.iid, index: x.index })) }), 0);
    s.attack([su]); s.show('attack declared, trigger on the stack'); s.settle(); toDamage(s); s.show('after combat damage'); dmgOf(s, su, bear); lives(s);
    step(s, 'end'); s.show('end step, trigger'); s.settle(); s.show('after it resolved');
    s.note(`cards in exile/bf of You: ${s.t.players[0].zones.exile.map((i) => s.name(i)).join(', ') || 'none in exile'}`);
  },
  'R1-207': () => {
    const s = new Stage('R1-207', [{ battlefield: ['Charismatic Conqueror'] }, { battlefield: ['Forest'], hand: ['Darksteel Citadel', 'Sol Ring', 'Elvish Mystic'] }], { turn: 2 });
    order(s);
    s.will(/Citadel/i, true, 1); s.will(/Sol Ring/i, true, 1); s.will(/Elvish Mystic/i, false, 1);
    s.note("starts on turn 2 (You) and goes on to Opp's turn 3"); s.to('next_turn'); s.show("Opp's turn 3");
    const cit = s.find('Darksteel Citadel', 1, 'hand');
    s.land('Darksteel Citadel', 1); s.show('Citadel played, trigger');
    s.abilities('Darksteel Citadel', 1); s.use(cit, 1, 1, { hold: true }); s.replies(); s.show('Opp tapped the Citadel');
    one(s); s.replies(); s.show('first trigger resolved'); s.note(`floating: ${JSON.stringify(s.snap?.pool)}`);
    s.put('Sol Ring', 1, {}, { pay: [], hold: true }); s.replies(); s.show('Sol Ring on the stack'); one(s); s.show('Sol Ring resolved, trigger'); one(s); s.replies(); s.show('Sol Ring trigger resolved'); s.settle();
    s.put('Elvish Mystic', 1, {}, { pay: ['Forest'], hold: true }); s.replies(); one(s); s.show('Mystic resolved, trigger'); one(s); s.replies(); s.show('Mystic trigger resolved'); s.settle(); s.show('end');
  },
  'R1-208': () => {
    const s = new Stage('R1-208', [{ battlefield: ['Captain Howler, Sea Scourge', 'Magmakin Artillerist', 'Island', 'Island', 'Island'], hand: ['Seasoned Cryomancer', 'Sol Ring'] }, { battlefield: ['Lab Dragon'] }]);
    const how = bf(s, 'Captain Howler, Sea Scourge'), dr = bf(s, 'Lab Dragon', 1);
    order(s);
    s.will(/discard/i, ['Sol Ring', 'Forest'], 0);
    s.will(/Cryomancer/i, (q: any) => { s.note(`Cryomancer follow-up: ${q.min}-${q.max} of ${q.among?.map((i: string) => s.name(i)).join(', ')}`); return [dr]; }, 0);
    s.will(/Captain Howler/i, (q: any) => { s.note(`Howler target choices: ${q.among?.map((i: string) => s.name(i)).join(', ')}`); return [how]; }, 0);
    s.put('Seasoned Cryomancer', 0, {}, { pay: ['Island', 'Island', 'Island'], hold: true }); s.replies(); one(s); s.show('Cryomancer resolved, trigger'); one(s); s.replies(); s.show('draw and discard done, triggers'); hand(s);
    s.settle(); s.show('three triggers resolved'); chars(s, how); chars(s, dr); lives(s);
    s.attack([how]); toDamage(s); s.show('combat'); s.settle(); s.show('draw trigger resolved'); hand(s); lives(s);
    s.to('next_turn'); s.show("Opp's turn, after untap"); s.note(`Lab Dragon tapped ${s.t.cards[dr].tapped}, counters ${JSON.stringify(s.t.cards[dr].counters)}`);
  },
  'R1-209': () => {
    const s = new Stage('R1-209', [{ battlefield: ['The Fire Crystal', 'Solemn Simulacrum', ...Array(6).fill('Mountain')] }, {}]);
    const cr = bf(s, 'The Fire Crystal'), so = bf(s, 'Solemn Simulacrum');
    order(s);
    s.will(/The Fire Crystal/i, [so], 0);
    s.will(/search|basic land/i, find('Forest'), 0, true);
    s.will(/draw/i, true, 0, true);
    s.abilities('The Fire Crystal');
    const ab = s.behaviourOf(s.t.cards[cr].defId).faces[0].abilities.findIndex((x: any) => x.kind === 'activated');
    s.use(cr, ab, 0, { pay: Array(6).fill('Mountain'), hold: true }); s.replies(); s.show('activated'); one(s); s.show('ability resolved, token trigger'); one(s); s.replies(); s.show('token trigger resolved');
    const tok = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken)!;
    chars(s, tok);
    s.attack([tok]); toDamage(s); s.show('after combat'); lives(s);
    step(s, 'end'); s.show('end step, delayed trigger'); one(s); s.show('delayed trigger resolved'); s.replies(); s.settle(); s.show('end'); hand(s);
  },
  'R1-210': () => {
    const s = new Stage('R1-210', [{ battlefield: ['Yedora, Grave Gardener', 'Culling Dais', 'Lab Bear'], hand: ['Jungle Basin'] }, {}]);
    const dais = bf(s, 'Culling Dais'), bear = bf(s, 'Lab Bear');
    order(s);
    s.will(/sacrifice 1 for/i, [bear], 0);
    s.will(/Yedora/i, true, 0, true);
    s.abilities('Culling Dais');
    s.use(dais, 0, 0, { hold: true }); s.replies(); s.show('Dais activated'); s.note(`order on stack: ${s.snap?.stack.items.map((i) => i.source.name).join(' < ')}`);
    one(s); s.show('top item resolved'); one(s); s.show('next resolved'); s.settle(); chars(s, bear); s.note(`Dais counters ${JSON.stringify(s.t.cards[dais].counters)}; bear tapped ${s.t.cards[bear].tapped}`);
    s.note('tapping the face-down Forest for {G}'); s.use(bear, 0, 0); s.show('after trying to tap the Forest by itself'); s.use(dais, 1, 0, { hold: true }); s.replies(); s.show('second ability'); s.settle(); s.show('resolved'); hand(s);
    s.will(/Jungle Basin/i, (q: any) => { s.note(`Jungle Basin question ${q.kind}: ${JSON.stringify(q.options ?? q.among?.map((i: string) => s.name(i)))}`); return q.kind === 'may' || q.kind === 'pay' ? true : q.kind === 'choose_option' ? 0 : q.among.slice(0, 1); }, 0, true);
    s.land('Jungle Basin'); s.show('Jungle Basin played'); s.settle(); s.show('end'); hand(s); chars(s, bear);
  },
  'R1-211': () => {
    const s = new Stage('R1-211', [{ battlefield: ['Lagomos, Hand of Hatred', 'Mountain', 'Mountain'], hand: ['Pyroclasm'], library: ['Forest', 'Forest', 'Sol Ring'] }, { battlefield: Array(4).fill('Lab Elf') }]);
    const lag = bf(s, 'Lagomos, Hand of Hatred');
    order(s);
    s.will(/search/i, find('Sol Ring'), 0, true);
    s.put('Pyroclasm', 0, {}, { pay: ['Mountain', 'Mountain'] }); s.settle(); s.show('Pyroclasm resolved'); dmgOf(s, lag);
    step(s, 'beginning_of_combat'); s.show('beginning of combat, trigger'); one(s); s.show('trigger resolved');
    s.abilities('Lagomos, Hand of Hatred');
    const ab = s.behaviourOf(s.t.cards[lag].defId).faces[0].abilities.findIndex((x: any) => x.kind === 'activated');
    s.use(lag, ab, 0, { hold: true }); s.replies(); s.show('after trying the tap ability in combat');
    const tok = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken)!;
    chars(s, tok);
    s.attack([tok]); toDamage(s); s.show('after combat'); lives(s);
    step(s, 'end'); s.show('end step, delayed trigger'); s.settle(); s.show('delayed trigger resolved');
    s.use(lag, ab, 0, { hold: true }); s.replies(); s.show('tap ability activated'); s.settle(); s.show('end'); hand(s);
  },
  'R1-212': () => {
    const s = new Stage('R1-212', [{ battlefield: ['Scute Swarm', 'High Market', 'Forest', 'Forest', 'Forest'], hand: ['Disciple of Freyalise // Garden of Freyalise', 'Rampant Growth'] }, {}]);
    const sw = bf(s, 'Scute Swarm'), hm = bf(s, 'High Market');
    order(s);
    s.will(/3 life/i, true, 0);
    s.will(/search|basic land/i, find('Forest'), 0, true);
    s.will(/High Market|sacrifice a creature/i, [sw], 0);
    s.land('Disciple of Freyalise // Garden of Freyalise', 0, 1); s.show('Garden played'); s.settle(); s.show('first landfall resolved'); lives(s);
    s.put('Rampant Growth', 0, {}, { pay: ['Forest', 'Forest'], hold: true }); s.replies(); one(s); s.show('Rampant Growth resolved, landfall trigger');
    s.abilities('High Market');
    const ab = s.behaviourOf(s.t.cards[hm].defId).faces[0].abilities.findIndex((x: any) => x.kind === 'activated' && !x.isManaAbility);
    s.use(hm, ab, 0, { hold: true }); s.replies(); s.show('High Market activated'); one(s); s.show('High Market resolved'); lives(s); s.settle(); s.show('landfall resolved');
  },
  'R1-213': () => {
    const s = new Stage('R1-213', [{ battlefield: ["Saheeli, the Sun's Brilliance", 'Lab Dragon', 'Island', 'Mountain'] }, {}, {}]);
    const sa = bf(s, "Saheeli, the Sun's Brilliance"), dr = bf(s, 'Lab Dragon');
    order(s);
    s.will(/Saheeli/i, (q: any) => { s.note(`Saheeli target choices: ${q.among?.map((i: string) => s.name(i)).join(', ')}`); return [dr]; }, 0);
    s.abilities("Saheeli, the Sun's Brilliance");
    const ab = s.behaviourOf(s.t.cards[sa].defId).faces[0].abilities.findIndex((x: any) => x.kind === 'activated');
    s.use(sa, ab, 0, { pay: ['Island', 'Mountain'], hold: true }); s.replies(); s.show('activated'); s.settle(); s.show('token made');
    const tok = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken)!;
    chars(s, tok); chars(s, dr);
    s.attack([[dr, 1], [tok, 2]]); toDamage(s); s.show('after combat'); lives(s);
    step(s, 'end'); s.show('end step trigger'); s.settle(); s.show('end');
  },
  'R1-214': () => {
    const s = new Stage('R1-214', [{ battlefield: ['Plains', 'Plains', 'Plains'], hand: ['The Restoration of Eiganjo // Architect of Restoration', 'Wall of Omens'], library: ['Forest', 'Forest', 'Plains'] }, {}]);
    const saga = s.find('The Restoration of Eiganjo // Architect of Restoration', 0, 'hand'), wall = s.find('Wall of Omens', 0, 'hand'), plains = s.find('Plains', 0, 'library');
    order(s);
    s.will(/search/i, find('Plains'), 0, true);
    s.will(/discard|Eiganjo|return/i, (q: any) => { s.note(`Eiganjo question ${q.kind} ${q.min ?? ''}-${q.max ?? ''}: ${q.among?.map((i: string) => s.name(i)).join(', ') ?? ''}`); return q.among ? [wall] : true; }, 0, true);
    s.put(saga, 0, {}, { pay: ['Plains', 'Plains', 'Plains'], hold: true }); s.replies(); one(s); s.show('Saga resolved, chapter I on the stack'); s.settle(); s.show('chapter I resolved'); hand(s);
    for (let i = 0; i < 8 && !(s.t.turn > 3 && s.t.activeSeat === 0 && (s.snap?.stack.items.length || s.t.step === 'main1')) && !s.snap?.stuck; i++) { step(s, 'next_turn'); if (s.t.activeSeat === 1 && s.t.step === 'main1') s.show("Opp's turn"); }
    s.show('your next turn, as it stops'); hand(s);
    one(s); s.replies(); s.show('chapter II resolved'); one(s); s.show('follow-up resolved'); s.settle(); s.show('end'); hand(s); chars(s, wall);
  },
  'R1-215': () => {
    const s = new Stage('R1-215', [{ battlefield: ['Ilharg, the Raze-Boar'], hand: ['Raph & Mikey, Troublemakers'] }, { battlefield: ['Lab Bear'] }]);
    const il = bf(s, 'Ilharg, the Raze-Boar'), rm = s.find('Raph & Mikey, Troublemakers', 0, 'hand'), bear = bf(s, 'Lab Bear', 1);
    order(s);
    s.will(/put up to one creature card/i, (q: any) => (q.among ? [rm] : true), 0, true);
    s.will(/block with which/i, (q: any) => { s.show('when blocks are asked for'); return [bear]; }, 1);
    s.will(/which attacker/i, 'Raph', 1);
    s.will(/divide/i, (q: any) => q.parts.map((p: any) => (/Bear/.test(p.label) ? 2 : 5)), 0, true);
    s.attack([il]); s.show('attack declared, trigger'); s.settle(); toDamage(s); s.show('after combat'); dmgOf(s, il, rm, bear); lives(s); s.note(`library size ${s.t.players[0].zones.library.length}`);
    step(s, 'end'); s.show('end step, trigger'); s.settle(); s.show('after it resolved'); hand(s);
  },
  'R1-216': () => {
    const s = new Stage('R1-216', [{ battlefield: ['Insidious Fungus', 'Yedora, Grave Gardener', 'Forest', 'Forest'] }, { battlefield: ['Lab Relic'] }]);
    const fu = bf(s, 'Insidious Fungus'), relic = bf(s, 'Lab Relic', 1);
    order(s);
    s.will(/Fungus|Yedora|choose/i, (q: any) => (q.kind === 'choose_modes' ? ['0'] : q.kind === 'choose_option' ? 0 : q.among ? [relic] : true), 0, true);
    s.abilities('Insidious Fungus');
    s.use(fu, 0, 0, { pay: ['Forest', 'Forest'], hold: true }); s.replies(); s.show('activated');
    one(s); s.show('top item resolved'); chars(s, fu); one(s); s.show('next resolved'); s.settle();
    s.note('tapping the face-down Forest for mana (the ability it was given comes after the card\'s own one)'); s.use(fu, 1, 0); s.show('after tapping it'); chars(s, fu);
  },
  'R1-217': () => {
    const s = new Stage('R1-217', [{ battlefield: ['Balefire Dragon', 'Mountain', 'Plains'], hand: ['Boros Charm'] }, { battlefield: ['Lab Bear', 'Lab Elf', 'Mountain', 'Plains'], hand: ['Boros Charm'] }]);
    const bd = bf(s, 'Balefire Dragon'), bear = bf(s, 'Lab Bear', 1), elf = bf(s, 'Lab Elf', 1);
    order(s);
    s.will(/block with which/i, [], 1, true);
    s.will(/Boros Charm/i, (q: any) => (q.kind === 'choose_modes' ? ['2'] : q.among ? [bd] : true), 0, true);
    s.will(/Boros Charm/i, (q: any) => (q.kind === 'choose_modes' ? ['1'] : true), 1, true);
    s.to('beginning_of_combat'); hold(s, 0);
    s.attack([bd]); step(s, 'declare_blockers'); s.show('declare blockers step');
    s.put('Boros Charm', 0, {}, { modes: [2], pay: ['Mountain', 'Plains'], hold: true }); s.replies(); s.show('your Charm on the stack'); one(s); s.show('your Charm resolved'); chars(s, bd);
    hold(s, 0); step(s, 'combat_damage'); s.show('first damage, trigger'); lives(s);
    give(s, 1); s.put('Boros Charm', 1, {}, { modes: [1], pay: ['Mountain', 'Plains'], hold: true }); s.replies(); s.show("Opp's Charm on the stack"); one(s); s.show("Opp's Charm resolved"); chars(s, bear);
    one(s); s.show("Balefire's trigger resolved"); dmgOf(s, bear, elf); lives(s);
    hold(s, 0); step(s, 'combat_damage'); if (!s.snap?.stack.items.length) step(s, 'main2'); s.show('second damage step'); lives(s);
    one(s); s.show('second trigger resolved'); dmgOf(s, bear, elf);
    s.to('next_turn'); s.show('next turn'); dmgOf(s, bear, elf); chars(s, bear);
  },
  'R1-218': () => {
    const s = new Stage('R1-218', [{ battlefield: ['Cankerbloom', 'Lab Bear', 'The Ozolith', ...Array(5).fill('Forest')], hand: ['Slippery Bogbonder'] }, { battlefield: ['Lab Relic'] }]);
    const ck = bf(s, 'Cankerbloom'), bear = bf(s, 'Lab Bear'), oz = bf(s, 'The Ozolith'), relic = bf(s, 'Lab Relic', 1);
    s.setup({ type: 'counter', seat: 0, iid: bear, kind: '+1/+1', delta: 2 });
    order(s);
    const say = (pref: string[]) => (q: any) => { s.note(`question ${q.kind} ${q.min ?? ''}-${q.max ?? ''} among: ${q.among?.map((i: string) => s.name(i)).join(', ') ?? q.options?.join(' | ') ?? ''}`); if (q.kind === 'choose_modes') return ['0']; if (q.among) return [pref.find((x) => q.among.includes(x)) ?? q.among[0]]; if (q.kind === 'number') return q.max ?? 2; if (q.parts) return q.preset; return q.kind === 'choose_option' ? 0 : true; };
    s.will(/Bogbonder/i, (q: any) => (/target/i.test(q.text) ? say([ck])(q) : q.among ? (s.note(`question ${q.kind} ${q.min}-${q.max}: ${q.text} among ${q.among.map((i: string) => s.name(i)).join(', ')}`), [bear]) : say([bear])(q)), 0, true);
    s.will(/Cankerbloom/i, say([relic]), 0, true);
    s.will(/attack Opp with which/i, [], 0, true);
    s.will(/Ozolith/i, say([bear]), 0, true);
    s.put('Slippery Bogbonder', 0, {}, { pay: Array(4).fill('Forest'), hold: true }); s.replies(); one(s); s.show('Bogbonder resolved, trigger'); s.settle(); s.show('Bogbonder trigger resolved'); chars(s, ck); chars(s, bear);
    s.abilities('Cankerbloom');
    s.use(ck, 0, 0, { pay: ['Forest'], hold: true }); s.replies(); s.show('Cankerbloom activated'); one(s); s.show("Ozolith's trigger resolved"); one(s); s.show("Cankerbloom's ability resolved");
    step(s, 'beginning_of_combat'); s.show('beginning of combat'); s.settle(); s.show('after it'); chars(s, bear); chars(s, oz);
  },
  'R1-219': () => {
    const s = new Stage('R1-219', [{ battlefield: ['Lab Bear', ...Array(5).fill('Forest')], hand: ['Springheart Nantuko', 'Rampant Growth', 'Forest'] }, {}]);
    const bear = bf(s, 'Lab Bear'), nan = s.find('Springheart Nantuko', 0, 'hand');
    order(s);
    s.will(/search/i, find('Forest'), 0, true);
    let pays = 0;
    s.will(/Nantuko/i, (q: any) => { if (q.among) return [bear]; if (q.kind !== 'pay') return true; pays++; if (pays > 1) return false; const free = s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Forest' && !s.t.cards[i].tapped).slice(0, 2); return { sources: free.map((iid) => ({ iid, index: 0 })) }; }, 0, true);
    s.put(nan, 0, { alt: 'bestow' }, { pay: ['Forest', 'Forest'], hold: true }); s.replies(); s.show('bestow on the stack'); s.settle(); s.show('bestow resolved'); chars(s, bear); chars(s, nan);
    s.land('Forest'); s.show('Forest played, trigger'); s.settle(); s.show('first landfall resolved');
    s.put('Rampant Growth', 0, {}, { pay: ['Forest', 'Forest'], hold: true }); s.replies(); one(s); s.show('Rampant Growth resolved, trigger'); s.settle(); s.show('end'); chars(s, bear); for (const i of s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].isToken)) chars(s, i);
  },
  'R1-220': () => {
    const s = new Stage('R1-220', [{ battlefield: ["Urabrask's Forge", 'Cankerbloom', 'Forest'] }, {}]);
    const fg = bf(s, "Urabrask's Forge"), ck = bf(s, 'Cankerbloom');
    order(s);
    s.will(/Cankerbloom|proliferate/i, (q: any) => (q.kind === 'choose_modes' ? ['2'] : q.among ? [fg] : true), 0, true);
    s.will(/attack Opp with which/i, (q: any) => [q.among[0]], 0, true);
    s.abilities('Cankerbloom');
    const horror = () => s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken)!;
    step(s, 'beginning_of_combat'); s.show('beginning of combat, trigger'); one(s); s.show('Forge trigger resolved'); const h1 = horror(); chars(s, h1);
    s.use(ck, 0, 0, { pay: ['Forest'], hold: true }); s.replies(); s.show('Cankerbloom activated'); one(s); s.show('proliferate resolved'); s.note(`Forge counters ${JSON.stringify(s.t.cards[fg].counters)}`); chars(s, h1);
    s.attack([h1]); toDamage(s); s.show('after combat'); lives(s);
    step(s, 'end'); s.show('end step, trigger'); s.settle(); s.show('after sacrifice');
    for (let i = 0; i < 8 && !(s.t.turn > 3 && s.t.activeSeat === 0 && (s.snap?.stack.items.length || ['beginning_of_combat'].includes(s.t.step!))) && !s.snap?.stuck; i++) { if (s.t.activeSeat === 0 && s.t.turn > 3) step(s, 'beginning_of_combat'); else step(s, 'next_turn'); }
    s.show('your next turn, Forge trigger'); one(s); s.show('trigger resolved'); const h2 = horror(); chars(s, h2);
    s.attack([h2]); toDamage(s); s.show('after combat'); lives(s);
    step(s, 'end'); s.show('end step, trigger'); s.settle(); s.show('end'); s.note(`Forge counters ${JSON.stringify(s.t.cards[fg].counters)}`);
  },
});
