// @ts-nocheck: a transcript script, run with tsx
import { Stage, play } from '../stage';
import { altCosts } from '../../../engine/altCosts';

/** One 'advance' with only what it asks answered: nothing on the stack is resolved. */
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
/** On through combat damage, only while combat is still going on (the table may already have run past it). */
const dmg = (s: Stage) => { s.replies(); if (['beginning_of_combat', 'declare_attackers', 'declare_blockers'].includes(s.t.step)) step(s, 'main2'); return s; };
const who = (s: Stage, ...names: string[]) => names.forEach((n) => Object.values(s.t.cards).filter((c) => s.name(c.iid) === n).forEach((c) => s.note(`${n}: zone ${s.zoneOf(c.iid)}, controller ${s.t.players[c.controller].name}, tapped ${c.tapped}`)));
/** Pass (the other seats too) until this seat has priority. */
const give = (s: Stage, seat: number) => { for (let i = 0; i < 6 && !s.snap?.pending; i++) { const p = s.snap?.stack.priority ?? s.t.activeSeat; if (p === seat) { if (s.snap?.stack.priority === seat || seat === s.t.activeSeat) break; } if (i === 0 && !s.snap?.stack.items.length && seat !== s.t.activeSeat) s.act({ kind: 'hold', seat }, 'raises a hand (hold)'); if (!s.act({ kind: 'pass', seat: p }, 'pass')) break; if (s.snap?.stack.priority === seat) break; } return s; };
/** Answer the open question with this exact answer, offered or not (to see what is refused). */
const raw = (s: Stage, answer: unknown) => { const p = s.snap?.pending; if (p) s.act({ kind: 'answer', seat: p.seat, answer: answer as never }, `answers (unoffered, on purpose): ${JSON.stringify(answer)}`); return s; };
const hand = (s: Stage, seat = 0) => s.note(`${s.t.players[seat].name} hand: ${s.t.players[seat].zones.hand.map((i) => s.name(i)).join(', ') || 'empty'}`);
const chars = (s: Stage, iid: string) => s.note(`${s.name(iid)} chars: ${JSON.stringify(s.chars(iid))}`);
const hold = (s: Stage, seat = 0) => s.act({ kind: 'hold', seat }, 'raises a hand (hold)');
const commander = (s: Stage, name: string, seat = 0) => { const i = s.find(name, seat, 'battlefield'); s.t = { ...s.t, cards: { ...s.t.cards, [i]: { ...s.t.cards[i], commander: true } } }; s.note(`setup: ${name} marked as the commander`); };
const offered = (s: Stage, iid: string, seat = 0) => s.note(`alternative costs offered for ${s.name(iid)}: ${JSON.stringify(altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, seat, iid).map((a) => a.label))}`);

play({
  'R1-138': () => {
    const s = new Stage('R1-138', [{ battlefield: ['Kaalia of the Vast'], hand: ['Valgavoth, Terror Eater'] }, { battlefield: ['Restoration Angel'] }]);
    commander(s, 'Kaalia of the Vast');
    s.will(/tapped and attacking\?/i, true); s.will(/from your hand/i, ['Valgavoth, Terror Eater']);
    s.attack(['Kaalia of the Vast']); s.show("Kaalia's trigger");
    one(s); s.show('Kaalia resolved, before blocks');
    s.will(/block with which/i, ['Restoration Angel'], 1); s.will(/which attacker/i, /Valgavoth/, 1);
    s.replies(); s.show('after blocks'); s.settle(); dmg(s); s.show('after combat damage'); s.settle();
    s.to('main2'); s.show('main phase 2');
    const a = s.all('Restoration Angel', 1, 'exile')[0];
    if (!a) return s.note('no Angel in exile');
    offered(s, a);
    s.note(`cost: ${JSON.stringify(s.cost(a, 0)?.lines)}`);
    s.will(/choose a target for Restoration Angel/i, ['Kaalia of the Vast']);
    s.put(a, 0, {}, { pay: 'self' }); s.show('Angel cast');
    s.note('the engine asks for the target now, and the "may" on resolution: a target is named, then declined'); s.will(/choose a target for Restoration Angel/i, ['Kaalia of the Vast']); s.will(/exile target non-Angel.*\?/i, false);
    s.settle(); s.show('end');
  },
  'R1-139': () => {
    const s = new Stage('R1-139', [{ battlefield: ['Birds of Paradise', ...Array(4).fill('Forest')], hand: ['Mutagen Man, Living Ooze'] }, { battlefield: ['Lab Bear'] }]);
    s.put('Mutagen Man, Living Ooze', 0, { x: 2 }, { pay: Array(4).fill('Forest') }); s.settle(); s.show('Mutagen Man and tokens'); s.abilities('Mutagen');
    s.will(/target/i, ['Birds of Paradise']);
    s.use('Mutagen', 0, 0, { pay: [] }); s.settle(); s.show('first token used');
    hold(s);
    s.attack(['Birds of Paradise']); s.show('declare attackers');
    s.note('trying the second token now');
    s.will(/target/i, ['Mutagen Man, Living Ooze']);
    s.use('Mutagen', 0, 0, { pay: [] }); s.show('after the attempt');
    s.rules.length = 0;
    s.block([['Lab Bear', 'Birds of Paradise']]); s.show('after block attempt');
    s.to('main2'); s.show('after combat');
    s.setup({ type: 'tap', seat: 0, iids: [...s.all('Forest'), ...s.all('Birds of Paradise')], tapped: true });
    s.show('main 2, all tapped');
    s.will(/target/i, ['Mutagen Man, Living Ooze']);
    s.use('Mutagen', 0, 0, { pay: [] }); s.settle(); s.show('end');
  },
  'R1-140': () => {
    const s = new Stage('R1-140', [{ battlefield: ['Lab Bear', ...Array(4).fill('Forest'), 'Swamp'], hand: ['Duskshell Crawler', 'Void Beckoner'], library: ['Forest'] }, { battlefield: ['Lab Dragon'] }]);
    s.will(/target/i, ['Lab Bear']);
    s.put('Duskshell Crawler', 0, {}, { pay: ['Forest', 'Forest'] }); s.settle(); s.show('Crawler and trigger');
    chars(s, s.find('Lab Bear')); chars(s, s.find('Duskshell Crawler'));
    s.abilities('Void Beckoner');
    s.will(/block with which/i, ['Lab Dragon'], 1);
    s.will(/divide Lab Bear/i, { divide: [1, 2] }, 0, true);
    hold(s);
    s.attack(['Lab Bear']); s.block([['Lab Dragon', 'Lab Bear']]); s.show('declare blockers');
    s.will(/target/i, ['Lab Bear']);
    s.use('Void Beckoner', 3, 0, { zone: 'hand', pay: ['Swamp', 'Forest', 'Forest'] }); s.show('cycled, on the stack'); hand(s);
    one(s); s.show('top item resolved'); hand(s);
    s.settle(); s.show('stack empty'); hand(s); chars(s, s.find('Lab Bear'));
    dmg(s); s.show('after combat damage'); s.settle(); s.show('end');
  },
  'R1-141': () => {
    const s = new Stage('R1-141', [{ battlefield: ['Noble Hierarch', 'Lab Bear', ...Array(7).fill('Plains')], hand: ['The One Ring', 'Restoration Angel'] }, { battlefield: ['Lab Dragon', 'Lab Elf'] }]);
    s.act({ kind: 'cast', seat: 0, iid: s.find('The One Ring'), pay: { sources: [...s.sources(['Plains', 'Plains', 'Plains'], 0), { iid: s.find('Noble Hierarch'), index: 1, color: 'W' }] } }, 'casts The One Ring (3 Plains + Noble Hierarch {W})'); s.replies(); s.settle(); s.show('Ring entered'); s.abilities('The One Ring');
    s.use('The One Ring', 3); s.settle(); s.show('Ring used'); hand(s);
    s.will(/block with which/i, [], 1);
    s.attack(['Lab Bear']); s.show('exalted'); chars(s, s.find('Lab Bear'));
    // (Twice: the play counted on a fault mended 28 December 2026: "advance to main 2" declared no blocks without asking the defender (509.1). Opp is asked, says no blocks, and the attacker has priority in that step, 117.3a.)
    s.settle(); dmg(s); dmg(s); s.show('after combat');
    s.to('next_turn'); s.show('turn 4, Opp'); 
    s.to('beginning_of_combat'); hold(s, 1);
    s.attack(['Lab Dragon', 'Lab Elf'], 0); s.show('Opp attacks');
    s.pass();
    s.will(/choose a target/i, ['Noble Hierarch'], 0); s.will(/exile target non-Angel.*\?/i, true, 0);
    s.will(/block with which/i, ['Restoration Angel'], 0); s.will(/blocks which attacker/i, /Lab Elf/, 0);
    s.put('Restoration Angel', 0, {}, { pay: Array(4).fill('Plains') }); s.settle(); s.show('Angel and trigger');
    s.note(`Hierarch: ${JSON.stringify(s.t.cards[s.find('Noble Hierarch', 0, 'battlefield')])}`);
    s.abilities('Noble Hierarch');
    s.note('trying to tap the returned Hierarch for mana');
    s.use('Noble Hierarch', 1, 0, { pay: 'self', color: 'G' }); s.show('after the attempt');
    s.to('main2'); s.show('after combat');
    s.to('next_turn'); s.show('turn 5');
  },
  'R1-142': () => {
    const s = new Stage('R1-142', [{ battlefield: ['Plains', 'Plains', 'Plains'], hand: ['Aven Mindcensor'] }, { battlefield: ['Lab Elf', 'Evolving Wilds', 'Terramorphic Expanse'], library: ['Forest', 'Lightning Bolt', 'Sol Ring', 'Llanowar Elves', 'Mind Stone'] }]);
    s.to('next_turn'); s.show("turn 4, Opp main");
    s.note(`Opp library top 6: ${s.t.players[1].zones.library.slice(0, 6).map((i) => s.name(i)).join(', ')} (${s.t.players[1].zones.library.length})`);
    s.abilities('Evolving Wilds', 1);
    s.to('beginning_of_combat'); hold(s, 1);
    s.attack(['Lab Elf'], 0); s.show('declare attackers');
    s.use('Evolving Wilds', 0, 1, { hold: true }); s.show('Wilds activated');
    if (s.snap?.stack.priority === 1) s.pass();
    s.put('Aven Mindcensor', 0, {}, { pay: ['Plains', 'Plains', 'Plains'] }); s.show('Mindcensor cast');
    one(s); s.show('Mindcensor resolved'); 
    s.will(/search|find|Wilds|basic/i, []);
    one(s); s.show('Wilds resolving'); s.replies(); s.show('Wilds resolved');
    s.note(`Opp library top 6: ${s.t.players[1].zones.library.slice(0, 6).map((i) => s.name(i)).join(', ')} (${s.t.players[1].zones.library.length})`);
    s.block([['Aven Mindcensor', 'Lab Elf']]); dmg(s); s.settle(); s.show('after combat');
    s.to('main2');
    s.will(/search|find|Expanse|basic/i, ['Forest']);
    s.use('Terramorphic Expanse', 0, 1); s.settle(); s.show('end');
  },
  'R1-143': () => {
    const s = new Stage('R1-143', [{ battlefield: ['Ignoble Hierarch', 'Hellkite Tyrant'], hand: ['Mind Stone'] }, { battlefield: ['Lab Dragon', 'Sol Ring', 'Lab Relic'] }]);
    s.will(/block with which/i, ['Lab Dragon'], 1); s.will(/damage/i, { divide: [5, 2] }, 0);
    s.attack(['Hellkite Tyrant']); s.show('exalted'); one(s); s.show('exalted resolved'); chars(s, s.find('Hellkite Tyrant'));
    s.replies(); dmg(s); s.show('damage, trigger'); s.note(`marked damage: ${JSON.stringify(s.snap?.overlay?.damage)}`); s.settle(); s.show('trigger resolved');
    s.to('main2');
    who(s, 'Sol Ring', 'Lab Relic');
    s.act({ kind: 'cast', seat: 0, iid: s.find('Mind Stone'), pay: { sources: [{ iid: s.find('Sol Ring', 1, 'battlefield'), index: 0 }] } }, 'casts Mind Stone, tapping Sol Ring'); s.replies(); who(s, 'Sol Ring'); s.settle(); s.show('Mind Stone'); chars(s, s.find('Hellkite Tyrant'));
    s.to('next_turn'); s.show('next turn'); chars(s, s.find('Hellkite Tyrant'));
  },
  'R1-144': () => {
    const s = new Stage('R1-144', [{ battlefield: ['Aurora Phoenix', 'Mountain', 'Mountain', 'Forest', 'Forest'], hand: ['Bloodbraid Elf'], library: ['Forest', 'Lightning Bolt'] }, { battlefield: ['Lab Dragon'] }]);
    s.will(/block with which/i, ['Lab Dragon'], 1);
    s.attack(['Aurora Phoenix']); s.show('after attack'); s.replies(); dmg(s); s.settle(); s.show('after combat');
    s.to('main2');
    s.will(/order your triggers/i, ['cascade', 'Aurora Phoenix']);
    s.will(/cast Lightning Bolt/i, ['Lightning Bolt']); s.will(/target for Lightning Bolt/i, ['p1']);
    s.put('Bloodbraid Elf', 0, {}, { pay: ['Mountain', 'Mountain', 'Forest', 'Forest'] }); s.show('both triggers on the stack'); hand(s);
    one(s); s.show('top trigger resolved'); hand(s);
    one(s); s.show('cascade resolved'); 
    one(s); s.show('next resolved'); 
    one(s); s.show('last'); s.note(`bottom of library: ${s.t.players[0].zones.library.slice(-2).map((i) => s.name(i)).join(', ')}`);
  },
  'R1-145': () => {
    const s = new Stage('R1-145', [{ battlefield: ['Klothys, God of Destiny', 'Heliod, Sun-Crowned', 'Lab Bear', 'Plains', 'Plains'] }, { graveyard: ['Lightning Bolt', 'Forest'] }], { turn: 1 });
    s.show('start of the scene');
    s.will(/Klothys/i, ['Lightning Bolt']);
    s.will(/target for Heliod/i, ['Lab Bear']);
    s.note('the scene starts in turn 1 main phase; going on to Your turn 3');
    s.to('next_turn');
    for (let k = 0; k < 40 && !(s.t.turn === 3 && (s.snap?.pending || s.snap?.stack.items.length)) && !s.snap?.stuck; k++) {
      const q = s.snap?.stack.priority;
      if (s.snap?.pending) s.reply(); else if (!(q != null && s.act({ kind: 'pass', seat: q }, 'pass'))) s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'next_turn' }, 'goes on');
    }
    s.show('Your turn 3'); s.replies(); s.show('Klothys trigger');
    one(s); s.show('Klothys resolved'); s.replies(); s.show('Heliod trigger'); s.settle(); s.show('Heliod trigger resolved');
    s.abilities('Heliod, Sun-Crowned');
    s.will(/Heliod/i, ['Lab Bear']);
    const i = s.behaviourOf(s.t.cards[s.find('Heliod, Sun-Crowned')].defId).faces[0].abilities.findIndex((a) => a.kind === 'activated');
    s.use('Heliod, Sun-Crowned', i, 0, { pay: ['Plains', 'Plains'] }); s.settle(); s.show('lifelink given'); chars(s, s.find('Lab Bear'));
    s.to('beginning_of_combat');
    chars(s, s.find('Heliod, Sun-Crowned')); chars(s, s.find('Klothys, God of Destiny'));
    s.note('trying to attack with the two Gods');
    s.attack(['Heliod, Sun-Crowned', 'Klothys, God of Destiny']); s.show('after the attempt');
    s.will(/target for Heliod/i, ['Heliod, Sun-Crowned']);
    s.attack(['Lab Bear']); s.show('attack'); dmg(s); s.show('damage'); s.settle(); s.show('trigger resolved');
    s.to('main2'); s.show('main 2'); chars(s, s.find('Heliod, Sun-Crowned'));
  },
  'R1-146': () => {
    const s = new Stage('R1-146', [{ battlefield: ['Embodiment of Fury', 'Forest', 'Forest', 'Forest', 'Forest', 'Mountain', 'Mountain', 'Forest'], hand: ['Toph, Greatest Earthbender', 'Explore', 'Forest', 'Mountain'] }, { battlefield: ['Lab Dragon'] }]);
    const G = s.all('Forest')[4]; s.note(`G is ${G}, the last Forest on the battlefield`);
    s.will(/Toph/i, [G]);
    s.put('Toph, Greatest Earthbender', 0, {}, { pay: ['Mountain', 'Mountain', 'Forest', 'Forest'] }); s.settle(); s.show('Toph and trigger'); chars(s, G);
    s.will(/choose a target for Embodiment/i, [G]); s.will(/Embodiment of Fury.*\?/i, true);
    s.land('Forest'); s.settle(); s.show('first landfall'); chars(s, G);
    s.will(/Explore.*additional land/i, true); s.put('Explore', 0, {}, { pay: ['Forest', 'Forest'] }); s.settle(); s.show('Explore'); hand(s);
    const M = s.find('Mountain', 0, 'hand');
    s.will(/choose a target for Embodiment/i, [M]); s.will(/Embodiment of Fury.*\?/i, true);
    s.land('Mountain'); s.settle(); s.show('second landfall'); chars(s, G); chars(s, M);
    s.note('trying the drawn Forest'); s.land('Forest'); s.show('after the attempt'); hand(s);
    s.will(/block with which/i, ['Lab Dragon'], 1); s.will(/blocks which attacker/i, /Forest/, 1);
    s.will(/divide Forest/i, { divide: [5, 2] });
    s.attack([G, M]); s.show('after attack'); s.replies(); dmg(s); s.settle(); s.show('after combat'); chars(s, G); chars(s, M);
    s.to('next_turn'); s.show('next turn'); chars(s, G); chars(s, M);
  },
  'R1-147': () => {
    const s = new Stage('R1-147', [{ battlefield: ['Alibou, Ancient Witness', 'Mind Stone', 'Plains', 'Plains', 'Plains'], hand: ["Cultivator's Caravan"], library: ['Mountain', 'Sol Ring', 'Plains'] }, {}]);
    s.put("Cultivator's Caravan", 0, {}, { pay: ['Plains', 'Plains', 'Plains'] }); s.settle(); s.show('Caravan'); s.abilities("Cultivator's Caravan");
    const i = s.behaviourOf(s.t.cards[s.find("Cultivator's Caravan")].defId).faces[0].abilities.findIndex((a) => a.kind === 'activated' && /crew/i.test(JSON.stringify(a)));
    s.will(/crew|tap/i, ['Alibou, Ancient Witness']);
    s.use("Cultivator's Caravan", i, 0, { pay: [] }); s.settle(); s.show('crewed'); chars(s, s.find("Cultivator's Caravan"));
    s.will(/target/i, ['p1']);
    s.will(/scry/i, { top: ['Sol Ring'], away: ['Mountain', 'Plains'] });
    s.attack(["Cultivator's Caravan"]); s.show("Alibou's trigger");
    s.abilities('Mind Stone');
    s.use('Mind Stone', 0, 0, { pay: [] }); s.show('Mind Stone tapped');
    one(s); s.show('trigger resolved'); s.note(`library top 4: ${s.t.players[0].zones.library.slice(0, 4).map((x) => s.name(x)).join(', ')}; bottom 2: ${s.t.players[0].zones.library.slice(-2).map((x) => s.name(x)).join(', ')}`);
    s.replies(); dmg(s); s.settle(); s.show('after combat');
  },
  'R1-148': () => {
    const s = new Stage('R1-148', [{ battlefield: ['Bothersome Quasit', 'Mountain'], hand: ['Sol Ring'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }, {}, {}]);
    s.will(/target/i, ['Lab Dragon']);
    s.put('Sol Ring', 0, {}, { pay: ['Mountain'] }); s.show('trigger on the stack'); one(s); s.show('goad resolved'); s.settle(); s.show('Sol Ring resolved');
    hold(s, 0);
    s.attack(['Bothersome Quasit']); s.show('attack');
    s.note('block with both'); s.block([['Lab Dragon', 'Bothersome Quasit'], ['Lab Bear', 'Bothersome Quasit']]); s.show('after');
    s.note('block with the Bear alone'); s.block([['Lab Bear', 'Bothersome Quasit']]); s.show('after');
    s.note('no block'); s.will(/block with which/i, [], 1); s.to('main2'); s.show('after combat');
    s.to('next_turn'); s.show("Opp's turn");
    s.to('beginning_of_combat'); s.show('beginning of combat');
    const d = s.find('Lab Dragon', 1, 'battlefield');
    const decl = (attackers, label) => s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers }, label);
    s.note('ORDER CHANGED: the attempt at You is made first, so that the other two go through the open question');
    s.note('Lab Dragon at You'); decl([{ iid: d, defender: 0 }], 'attacks You with Lab Dragon'); s.show('after');
    if (s.zoneOf(d) && !s.t.cards[d].tapped) {
      s.note('declaring no attack'); if (!s.snap?.pending) decl([], 'declares no attackers'); if (s.snap?.pending) s.reply([]); s.show('after no attack');
      s.note('now Lab Dragon alone, at Cara'); s.will(/attacks whom/i, /Cara/, 1); if (s.snap?.pending) s.reply(['Lab Dragon']); else decl([{ iid: d, defender: 2 }], 'attacks Cara with Lab Dragon'); s.replies(); s.show('after');
    }
    s.to('main2'); s.show('after combat');
  },
  'R1-149': () => {
    const s = new Stage('R1-149', [{ battlefield: ['Arbor Elf', 'Lab Bear', 'Beastmaster Ascension', 'Forest', 'Forest'], hand: ['Inspiring Call'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }]);
    const elf = s.find('Arbor Elf'), [A, B] = s.all('Forest');
    s.setup({ type: 'counter', seat: 0, iid: elf, kind: '+1/+1', delta: 1 });
    s.setup({ type: 'counter', seat: 0, iid: s.find('Beastmaster Ascension'), kind: 'quest', delta: 6 });
    s.will(/quest counter.*\?|Beastmaster.*\?/i, true);
    s.attack(['Lab Bear']); s.show("Ascension's trigger");
    s.act({ kind: 'pass', seat: 0 }, 'pass');
    s.will(/target for Lightning Bolt/i, ['Arbor Elf'], 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast');
    if (s.snap?.stack.priority === 1) s.act({ kind: 'pass', seat: 1 }, 'pass');
    s.abilities('Forest'); s.abilities('Arbor Elf');
    s.use(A, 0, 0, { pay: [] }); s.show('A tapped');
    s.will(/target.*Arbor Elf/i, [A]);
    s.use('Arbor Elf', 0, 0, { pay: [] }); s.show('Elf activated'); one(s); s.show('Elf resolved');
    s.put('Inspiring Call', 0, {}, { pay: ['Forest', 'Forest'] }); s.show('Call cast');
    one(s); s.show('Call resolved'); hand(s);
    one(s); s.show('Bolt resolved');
    one(s); s.show('Ascension resolved'); chars(s, elf); chars(s, s.find('Lab Bear')); s.note(`marked damage: ${JSON.stringify(s.snap?.overlay?.damage)}`);
    dmg(s); s.settle(); s.show('after combat');
  },
  'R1-150': () => {
    const s = new Stage('R1-150', [{ battlefield: ['Zookeeper Mechan', 'Lab Bear', 'Mind Stone', ...Array(5).fill('Mountain')] }, { battlefield: ['Lab Elf', 'Mountain'], hand: ['Spikefield Hazard // Spikefield Cave'] }]);
    s.abilities('Zookeeper Mechan');
    const i = s.behaviourOf(s.t.cards[s.find('Zookeeper Mechan')].defId).faces[0].abilities.findIndex((a) => a.kind === 'activated' && !a.isManaAbility);
    s.will(/target.*Zookeeper|Zookeeper.*target/i, ['Lab Bear']);
    s.use('Zookeeper Mechan', i, 0, { pay: [...Array(5).fill('Mountain'), 'Mind Stone', 'Zookeeper Mechan'] }); s.show('activated');
    s.act({ kind: 'pass', seat: 0 }, 'pass');
    s.will(/target.*Spikefield|Spikefield.*target/i, ['Lab Bear'], 1);
    s.put('Spikefield Hazard', 1, {}, { pay: ['Mountain'] }); s.show('Hazard cast');
    one(s); s.show('Hazard resolved'); s.note(`marked damage: ${JSON.stringify(s.snap?.overlay?.damage)}`); chars(s, s.find('Lab Bear'));
    s.settle(); s.show('ability resolved'); chars(s, s.find('Lab Bear')); s.note(`marked damage: ${JSON.stringify(s.snap?.overlay?.damage)}`);
    s.will(/block with which/i, ['Lab Elf'], 1);
    s.attack(['Lab Bear']); s.replies(); dmg(s); s.settle(); s.show('after combat');
  },
  'R1-151': () => {
    const s = new Stage('R1-151', [{ battlefield: ['Hearthhull, the Worldseed', 'Lab Elf', 'Forest'], hand: ['Raucous Theater', 'Swamp'], library: ['Lightning Bolt', 'Forest', 'Mind Stone'] }, {}, {}]);
    commander(s, 'Hearthhull, the Worldseed');
    const h = s.find('Hearthhull, the Worldseed');
    s.setup({ type: 'counter', seat: 0, iid: h, kind: 'charge', delta: 7 });
    s.will(/surveil/i, { top: [], away: ['Lightning Bolt'] });
    s.land('Raucous Theater'); s.settle(); s.show('Theater resolved'); chars(s, h); s.abilities('Hearthhull, the Worldseed');
    const ab = s.behaviourOf(s.t.cards[h].defId).faces[0].abilities;
    const st = ab.findIndex((a) => a.kind === 'activated' && /station/i.test(JSON.stringify(a))), two = ab.findIndex((a) => a.kind === 'activated' && /sacrifice/.test(JSON.stringify(a)));
    s.will(/tap/i, ['Lab Elf']);
    s.use(h, st, 0, { pay: [], hold: true }); s.replies(); s.show('station activated'); chars(s, h);
    s.settle(); s.show('station resolved'); chars(s, h);
    s.will(/sacrifice/i, ['Raucous Theater']);
    s.use(h, two, 0, { pay: ['Forest'] }); s.show('activated, trigger'); hand(s);
    one(s); s.show('top resolved'); hand(s);
    s.settle(); s.show('all resolved'); hand(s);
    s.land('Forest'); s.note('now the Swamp'); s.land('Swamp'); s.show('end');
  },
  'R1-152': () => {
    const opp = { battlefield: ['Mountain'], hand: ['Lightning Bolt'] };
    const s = new Stage('R1-152', [{ battlefield: ['Plains', 'Plains', 'Forest', 'Forest'], hand: ['Ajani, Nacatl Pariah // Ajani, Nacatl Avenger', 'Heroic Intervention'] }, opp, opp, opp]);
    s.put('Ajani, Nacatl Pariah', 0, {}, { pay: ['Plains', 'Plains'] }); one(s); s.show('Ajani resolved, trigger');
    give(s, 1);
    s.will(/target for Lightning Bolt/i, ['Ajani, Nacatl Pariah // Ajani, Nacatl Avenger'], 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); give(s, 0);
    s.put('Heroic Intervention', 0, {}, { pay: ['Forest', 'Forest'] }); s.show('Intervention cast');
    one(s); s.show('Intervention resolved'); one(s); s.show('Bolt resolved'); one(s); s.show('Ajani trigger resolved'); chars(s, s.find('Ajani, Nacatl Pariah // Ajani, Nacatl Avenger'));
    give(s, 2);
    s.will(/target for Lightning Bolt/i, ['Cat Warrior'], 2);
    s.put('Lightning Bolt', 2, {}, { pay: ['Mountain'] }); s.show('Cara bolts the token');
    s.will(/Ajani.*exile.*\?|exile Ajani.*\?|Ajani, Nacatl Pariah.*\?/i, true, 0);
    one(s); s.show("Bolt resolved, Ajani's death trigger"); s.settle(); s.show('trigger resolved');
    const a = s.find('Ajani, Nacatl Pariah // Ajani, Nacatl Avenger');
    if (s.zoneOf(a) === 'battlefield') chars(s, a);
    s.abilities(a);
    const face = s.t.cards[a].faceIndex ?? 0, ab = s.behaviourOf(s.t.cards[a].defId).faces[face].abilities;
    const zero = ab.findIndex((x) => /create/i.test(JSON.stringify(x)) && x.kind === 'activated');
    s.use(a, zero, 0, { pay: [] }); s.show('0 activated'); s.settle(); s.show('0 resolved');
    give(s, 3);
    s.will(/target for Lightning Bolt/i, ['Ajani, Nacatl Pariah // Ajani, Nacatl Avenger'], 3);
    s.put('Lightning Bolt', 3, {}, { pay: ['Mountain'] }); s.show('Dani bolts Ajani'); s.settle(); s.show('end');
  },
  'R1-153': () => {
    const s = new Stage('R1-153', [{ battlefield: ['Ravenous Amulet', 'Solemn Simulacrum', 'Lab Elf', ...Array(5).fill('Forest')] }, {}]);
    const am = s.find('Ravenous Amulet');
    s.setup({ type: 'counter', seat: 0, iid: am, kind: 'soul', delta: 2 });
    s.abilities('Ravenous Amulet');
    const ab = s.behaviourOf(s.t.cards[am].defId).faces[0].abilities.map((a, i) => [a, i]).filter(([a]) => a.kind === 'activated').map(([, i]) => i);
    s.will(/sacrifice/i, ['Solemn Simulacrum']); s.will(/Solemn Simulacrum.*draw/i, true);
    s.use(am, ab[0], 0, { pay: ['Forest'] }); s.show('activated, triggers'); one(s); s.show('top resolved'); hand(s); s.settle(); s.show('all resolved'); hand(s);
    s.to('next_turn'); s.show("Opp's turn");
    s.act({ kind: 'hold', seat: 0 }, 'raises a hand (hold)');
    for (let k = 0; k < 60 && !(s.t.turn === 5 && s.t.step === 'upkeep') && !s.snap?.stuck; k++) {
      const q = s.snap?.stack.priority;
      if (s.snap?.pending) s.reply();
      else if (q != null) { if (q === 0) s.act({ kind: 'hold', seat: 0 }, 'raises a hand (hold)'); s.act({ kind: 'pass', seat: q }, 'pass'); }
      else s.act({ kind: 'advance', seat: s.t.activeSeat, until: (s.t.activeSeat === 1 ? 'next_turn' : 'upkeep') as never }, 'goes on');
    }
    s.show('turn 5 upkeep'); hand(s);
    s.note('first ability, sacrificing Lab Elf, in the upkeep'); s.will(/sacrifice/i, ['Lab Elf']);
    s.use(am, ab[0], 0, { pay: ['Forest'] }); s.show('after the attempt'); s.rules.length = 0;
    s.use(am, ab[1], 0, { pay: ['Forest', 'Forest', 'Forest', 'Forest'] }); s.show('second ability activated'); s.settle(); s.show('end');
  },
  'R1-154': () => {
    const s = new Stage('R1-154', [{ battlefield: ['Raph & Mikey, Troublemakers'], hand: ['Deflecting Swat'] }, { battlefield: ['Lab Dragon', 'Plains'], hand: ['Swords to Plowshares'] }]);
    commander(s, 'Raph & Mikey, Troublemakers');
    give(s, 1);
    s.will(/target for Swords/i, ['Raph & Mikey, Troublemakers'], 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); give(s, 0);
    const sw = s.find('Deflecting Swat'); offered(s, sw);
    s.will(/target for Deflecting Swat/i, ['Swords to Plowshares']);
    const alts = altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 0, sw);
    s.put('Deflecting Swat', 0, alts.length ? { alt: alts[0].alt } : { free: true }, { pay: 'self' }); s.show('Swat cast');
    for (let k = 0; k < 10 && !s.snap?.pending && s.snap?.stack.items.some((x) => s.name(x.source.iid) === 'Deflecting Swat' || x.source.name === 'Deflecting Swat'); k++) s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass');
    s.show('Swat resolving');
    if (s.question?.kind === 'may') s.reply(true);
    s.note('choosing the player Opp as the new target'); raw(s, ['p1']);
    if (s.snap?.pending) { s.note('now Lab Dragon'); s.reply(['Lab Dragon']); }
    s.replies(); s.show('Swat resolved'); s.settle(); s.show('end');
  },
  'R1-155': () => {
    const s = new Stage('R1-155', [{ battlefield: Array(7).fill('Mountain'), hand: ["Peter Parker's Camera", 'Solemn Simulacrum'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }]);
    s.put("Peter Parker's Camera", 0, {}, { pay: ['Mountain'] }); s.settle(); s.show('Camera');
    const cam = s.find("Peter Parker's Camera");
    s.put('Solemn Simulacrum', 0, {}, { pay: Array(4).fill('Mountain') }); one(s); s.show('Solemn resolved, trigger'); s.abilities(cam);
    const i = s.behaviourOf(s.t.cards[cam].defId).faces[0].abilities.findIndex((a) => a.kind === 'activated');
    s.will(/target for Peter/i, ['Solemn Simulacrum']);
    s.use(cam, i, 0, { pay: ['Mountain', 'Mountain'] }); s.show('Camera activated'); one(s); s.show('copy on the stack');
    give(s, 1);
    s.will(/target for Lightning Bolt/i, ['Solemn Simulacrum'], 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); one(s); s.show('Bolt resolved');
    s.will(/draw .*card\?/i, true); one(s); s.show('death trigger resolved'); hand(s);
    s.will(/search your library.*\?/i, true); s.will(/search/i, ['Forest']); one(s); s.show('copy resolved');
    s.will(/search your library.*\?/i, true); s.will(/search/i, ['Forest']); one(s); s.show('original resolved'); hand(s);
  },
  'R1-156': () => {
    const s = new Stage('R1-156', [{ battlefield: ['Lab Bear', 'Lightning Greaves', 'Forest', 'Forest', 'Forest', 'Forest'], hand: ['Questing Beast'] }, { battlefield: ['Nissa, Vital Force', 'Lab Elf', 'Mountain', 'Plains'], hand: ['Lightning Bolt', 'Swords to Plowshares'] }, { battlefield: ['Wrenn and Six'] }]);
    const gr = s.find('Lightning Greaves'), nissa = s.find('Nissa, Vital Force', 1), wr = s.find('Wrenn and Six', 2);
    s.setup({ type: 'attach', seat: 0, iid: gr, to: s.find('Lab Bear') });
    for (const [iid, seat, n] of [[nissa, 1, 5], [wr, 2, 3]]) { const have = s.t.cards[iid].counters.loyalty ?? 0; if (have !== n) s.setup({ type: 'counter', seat, iid, kind: 'loyalty', delta: n - have }); }
    s.put('Questing Beast', 0, {}, { pay: Array(4).fill('Forest') }); s.settle(); s.show('Beast on the battlefield');
    const qb = s.find('Questing Beast', 0, 'battlefield');
    s.abilities(gr);
    const i = s.behaviourOf(s.t.cards[gr].defId).faces[0].abilities.findIndex((a) => a.kind === 'activated' || a.name === 'equip');
    const eq = s.behaviourOf(s.t.cards[gr].defId).faces[0].abilities.findIndex((a) => a.kind === 'activated');
    s.will(/target for Lightning Greaves/i, [qb]);
    s.use(gr, eq >= 0 ? eq : i, 0, { pay: [] }); s.show('equip on the stack');
    give(s, 1);
    s.will(/target for Lightning Bolt/i, ['Questing Beast'], 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); one(s); s.show('Bolt resolved'); s.note(`marked damage: ${JSON.stringify(s.snap?.overlay?.damage)}`); s.settle(); s.show('equip resolved'); chars(s, qb);
    s.to('beginning_of_combat'); hold(s, 0);
    s.attack([qb]); s.show('declare attackers');
    give(s, 1);
    s.note('Opp tries Swords to Plowshares on Questing Beast'); s.will(/target for Swords/i, ['Questing Beast'], 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'], hold: true }); s.show('after the attempt');
    if (s.snap?.pending) { s.note('answering with Questing Beast anyway'); raw(s, [qb]); s.act({ kind: 'cancel', seat: s.snap.pending.seat }, 'cancel'); s.show('after cancel'); }
    s.note('block attempt with Lab Elf'); s.block([['Lab Elf', 'Questing Beast']]); s.show('after block attempt');
    s.note('no block'); s.will(/block with which/i, [], 1); s.will(/target for Questing Beast/i, ['Nissa, Vital Force']);
    s.to('main2'); s.show('end');
  },
  'R1-157': () => {
    const s = new Stage('R1-157', [{ battlefield: ['Sylvan Safekeeper', 'Yedora, Grave Gardener', 'Solemn Simulacrum', 'Forest', 'Forest'] }, { battlefield: ['Plains', 'Mountain'], hand: ['Swords to Plowshares', 'Lightning Bolt'] }]);
    const sk = s.find('Sylvan Safekeeper'), sol = s.find('Solemn Simulacrum');
    give(s, 1);
    s.will(/target for Swords/i, ['Sylvan Safekeeper'], 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); give(s, 0); s.show('Swords cast');
    s.abilities('Sylvan Safekeeper');
    s.will(/sacrifice/i, ['Forest']); s.will(/target for Sylvan/i, ['Sylvan Safekeeper']);
    s.use(sk, 0, 0, { pay: [] }); s.show('ability on the stack'); s.settle(); s.show('stack empty');
    give(s, 1);
    s.will(/target for Lightning Bolt/i, ['Solemn Simulacrum'], 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast');
    s.will(/order your triggers/i, ['draw 1 card', 'Yedora']);
    s.will(/Yedora.*\?/i, true); s.will(/draw .*card\?/i, true);
    one(s); s.replies(); s.show('Bolt resolved, two triggers'); one(s); s.show("Yedora's resolved"); chars(s, sol); one(s); s.show("Solemn's resolved"); hand(s); s.settle();
    s.note(`Solemn's card: ${JSON.stringify(s.t.cards[sol])}`);
    s.will(/sacrifice/i, (q) => [sol]); s.will(/target for Sylvan/i, ['Yedora, Grave Gardener']);
    s.use(sk, 0, 0, { pay: [] }); s.show('sacrificed the face-down Forest'); s.settle(); s.show('end'); hand(s);
  },
  'R1-158': () => {
    const s = new Stage('R1-158', [{ battlefield: ['Weaver of Harmony', 'Eidolon of Blossoms', 'Forest', 'Forest', 'Forest', 'Forest', 'Island', 'Island'], hand: ['Favorable Winds', 'Thirst for Meaning'], library: ['Sterling Grove', 'Solemn Simulacrum', 'Sol Ring'] }, {}]);
    s.put('Favorable Winds', 0, {}, { pay: ['Forest', 'Island'] }); one(s); s.show('Winds resolved, Eidolon trigger');
    s.put('Thirst for Meaning', 0, {}, { pay: ['Forest', 'Forest', 'Island'] }); s.show('Thirst cast'); chars(s, s.find('Eidolon of Blossoms')); chars(s, s.find('Weaver of Harmony'));
    s.abilities('Weaver of Harmony');
    const w = s.find('Weaver of Harmony');
    const i = s.behaviourOf(s.t.cards[w].defId).faces[0].abilities.findIndex((a) => a.kind === 'activated');
    s.use(w, i, 0, { pay: ['Forest'], hold: true });
    const thirst = s.snap?.stack.items.find((x) => x.source.name === 'Thirst for Meaning')?.id, trig = s.snap?.stack.items.find((x) => x.source.name === 'Eidolon of Blossoms')?.id;
    s.note('first trying to target Thirst for Meaning'); raw(s, [thirst]);
    if (s.snap?.pending) { s.note("now Eidolon's trigger"); s.reply([trig]); } else { s.note('no target question is open; activating with the trigger'); s.will(/target for Weaver/i, [trig]); s.use(w, i, 0, { pay: ['Forest'] }); }
    s.replies(); s.show('Weaver on the stack'); one(s); s.show('Weaver resolved, the copy');
    one(s); s.show('copy resolved'); hand(s);
    s.will(/discard an enchantment/i, true); s.will(/discard/i, ['Sterling Grove']);
    one(s); s.replies(); s.show('Thirst resolved'); hand(s);
    one(s); s.show('original trigger resolved'); hand(s);
  },
  'R1-159': () => {
    const s = new Stage('R1-159', [{ battlefield: ['Lab Bear', ...Array(6).fill('Forest')], hand: ['Cold-Blooded Crew'] }, { battlefield: ['Plains', 'Mountain'], hand: ['Swords to Plowshares', 'Lightning Bolt'] }]);
    s.will(/target for Cold-Blooded/i, ['Lab Bear']);
    s.put('Cold-Blooded Crew', 0, {}, { pay: Array(6).fill('Forest') }); one(s); s.replies(); s.show('Crew resolved, trigger');
    give(s, 1);
    s.will(/target for Swords/i, ['Cold-Blooded Crew'], 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); one(s); s.show('Swords resolved'); one(s); s.show('trigger resolved'); chars(s, s.find('Lab Bear'));
    give(s, 1);
    s.will(/target for Lightning Bolt/i, ['Lab Bear'], 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.settle(); s.show('Bolt resolved'); s.note(`marked damage: ${JSON.stringify(s.snap?.overlay?.damage)}`);
  },
  'R1-160': () => {
    const s = new Stage('R1-160', [{ battlefield: ['Lightning Greaves', ...Array(8).fill('Mountain')], hand: ['Utvara Hellkite'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }]);
    const gr = s.find('Lightning Greaves');
    s.put('Utvara Hellkite', 0, {}, { pay: Array(8).fill('Mountain') }); s.settle(); s.show('Hellkite');
    const hk = s.find('Utvara Hellkite', 0, 'battlefield');
    s.will(/target for Lightning Greaves/i, [hk]); s.use(gr, 1, 0, { pay: [] }); s.settle(); s.show('equipped');
    s.to('beginning_of_combat'); hold(s, 0);
    s.attack([hk]); s.show('attack, trigger');
    give(s, 1);
    s.will(/target for Swords/i, ['Utvara Hellkite'], 1);
    s.note('Opp tries Swords on Utvara Hellkite'); s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'], hold: true }); s.show('after the attempt');
    if (s.snap?.pending) { s.note('answering with the Hellkite anyway'); raw(s, [hk]); s.act({ kind: 'cancel', seat: s.snap.pending.seat }, 'cancel'); s.show('after cancel'); }
    one(s); s.show('trigger resolved'); s.to('main2'); s.show('after combat');
    s.rules.length = 0;
    const dr = s.all('Dragon')[0];
    if (!dr) return s.note('no Dragon token found');
    chars(s, dr);
    s.will(/target for Lightning Greaves/i, [dr]); s.use(gr, 1, 0, { pay: [] }); s.show('equip on the stack');
    give(s, 1);
    s.will(/target for Swords/i, [dr], 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); s.settle(); s.show('end');
  },
  'R1-161': () => {
    const s = new Stage('R1-161', [{ battlefield: ['Lightning Greaves', 'Forest', 'Forest'], hand: ['Gilded Goose', 'Seedship Impact'] }, { battlefield: ['Forest', 'Forest'], hand: ['Seedship Impact'] }, { battlefield: ['Sol Ring'] }, {}]);
    const gr = s.find('Lightning Greaves');
    s.put('Gilded Goose', 0, {}, { pay: ['Forest'] }); s.settle(); s.show('Goose and Food');
    const g = s.find('Gilded Goose', 0, 'battlefield');
    s.will(/target for Lightning Greaves/i, [g]); s.use(gr, 1, 0, { pay: [] }); s.settle(); s.show('equipped'); s.abilities(g); chars(s, g);
    give(s, 1);
    s.will(/target for Seedship/i, ['Food'], 1);
    s.put('Seedship Impact', 1, {}, { pay: ['Forest', 'Forest'] }); give(s, 0); s.show("Opp's Impact cast");
    s.will(/target for Seedship/i, ['Sol Ring'], 0); s.will(/sacrifice/i, ['Food']);
    const ab = s.behaviourOf(s.t.cards[g].defId).faces[0].abilities.findIndex((a) => a.kind === 'activated' && a.isManaAbility);
    s.act({ kind: 'cast', seat: 0, iid: s.find('Seedship Impact', 0, 'hand'), pay: { sources: [...s.sources(['Forest'], 0), { iid: g, index: ab }] } }, 'casts Seedship Impact (Forest + Gilded Goose eating the Food)'); s.replies(); s.show('Your Impact cast');
    one(s); s.show('Your Impact resolved'); one(s); s.show("Opp's Impact resolved"); s.settle(); s.show('end');
  },
  'R1-162': () => {
    const s = new Stage('R1-162', [{ battlefield: ['Anzrag, the Quake-Mole', 'Lab Dragon'] }, { battlefield: ['Lab Bear', 'Plains'], hand: ['Swords to Plowshares'] }]);
    s.will(/block with which/i, ['Lab Bear'], 1); s.will(/blocks which attacker/i, /Anzrag/, 1);
    s.attack(['Anzrag, the Quake-Mole', 'Lab Dragon']); step(s, 'declare_blockers'); s.show("blocks declared, Anzrag's trigger");
    give(s, 1);
    s.will(/target for Swords/i, ['Anzrag, the Quake-Mole'], 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); one(s); s.show('Swords resolved'); one(s); s.show('trigger resolved');
    s.will(/attack .*with which/i, ['Lab Dragon'], 0); s.will(/block with which/i, [], 1, true);
    s.to('main2'); s.show('at the end of it all'); s.note(`marked damage: ${JSON.stringify(s.snap?.overlay?.damage)}`);
    s.to('next_turn'); s.show('next turn');
  },
  'R1-163': () => {
    const s = new Stage('R1-163', [{ battlefield: ['Beast Whisperer', 'Forest', 'Forest', 'Forest', 'Forest'], hand: ['Llanowar Elves', 'Collective Resistance'] }, { battlefield: ['Sol Ring', 'Mountain'], hand: ['Lightning Bolt'] }]);
    s.put('Llanowar Elves', 0, {}, { pay: ['Forest'] }); s.show('Elves cast');
    give(s, 1);
    s.will(/target for Lightning Bolt/i, ['Beast Whisperer'], 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); give(s, 0); s.show('Bolt cast');
    s.will(/mode|choose/i, (q) => (q.kind === 'choose_modes' ? q.options.map((o, i) => [o, i]).filter(([o]) => /artifact|hexproof/i.test(o)).map(([, i]) => String(i)) : q.among.slice(0, 1)));
    s.will(/target.*artifact/i, ['Sol Ring'], 0, true); s.will(/target.*(hexproof|creature)/i, ['Beast Whisperer'], 0, true);
    const cr = s.find('Collective Resistance');
    s.note(`cost: ${JSON.stringify(s.cost(cr, 0)?.lines)}`);
    s.act({ kind: 'cast', seat: 0, iid: cr, pay: { sources: s.sources(['Forest', 'Forest', 'Forest'], 0) } }, 'casts Collective Resistance (3 Forests)'); s.replies(); s.show('Resistance cast');
    one(s); s.show('Resistance resolved'); one(s); s.show('next resolved'); hand(s); one(s); s.show('next resolved'); hand(s); s.settle(); s.show('end'); hand(s);
  },
  'R1-164': () => {
    const s = new Stage('R1-164', [{ battlefield: [...Array(8).fill('Mountain'), 'Lab Relic', 'Lab Elf', 'Lab Bear'], hand: ['Greater Gargadon'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }, {}, {}]);
    const gg = s.find('Greater Gargadon');
    s.abilities('Greater Gargadon');
    const abs = s.behaviourOf(s.t.cards[gg].defId).faces[0].abilities;
    const sus = abs.findIndex((a) => a.kind === 'activated' && a.keyword === 'suspend'), sac = abs.findIndex((a) => a.kind === 'activated' && /sacrifice/.test(JSON.stringify(a.costs)));
    s.use(gg, sus, 0, { zone: 'hand', pay: ['Mountain'] }); s.show('suspended'); s.note(`Gargadon: ${JSON.stringify(s.t.cards[gg])}`);
    const sacrifice = (what, how = {}) => { s.will(/sacrifice/i, (q) => [what]); s.use(gg, sac, 0, { zone: 'exile', pay: [], ...how }); };
    sacrifice(s.find('Lab Elf')); s.show('Elf sacrificed');
    give(s, 1);
    s.will(/target for Swords/i, ['Lab Bear'], 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); give(s, 0); s.show('Swords cast');
    sacrifice(s.find('Lab Bear')); s.show('Bear sacrificed in response'); s.settle(); s.show('stack empty'); s.note(`Gargadon: ${JSON.stringify(s.t.cards[gg].counters)}`);
    const tapped = s.all('Mountain').find((x) => s.t.cards[x].tapped);
    const list = [s.find('Lab Relic'), tapped, ...s.all('Mountain').filter((x) => x !== tapped).slice(0, 6)];
    const last = s.all('Mountain').filter((x) => x !== tapped)[6];
    list.slice(0, 7).forEach((x) => { sacrifice(x); s.settle(); s.note(`Gargadon counters: ${JSON.stringify(s.t.cards[gg].counters)}`); });
    s.will(/cast Greater Gargadon|Greater Gargadon.*cast/i, true);
    sacrifice(list[7]); one(s); s.show('last counter removed, trigger');
    s.note('trying to sacrifice the last Mountain'); sacrifice(last); s.show('after the attempt'); s.rules = s.rules.filter((r) => !/sacrifice/.test(String(r.when)));
    s.settle(); s.show('trigger resolved, Gargadon');
    s.attack([['Greater Gargadon', 2]]); s.replies(); dmg(s); s.settle(); s.show('after combat');
  },
  'R1-165': () => {
    const bolt = { battlefield: ['Mountain'], hand: ['Lightning Bolt'] };
    const s = new Stage('R1-165', [{ battlefield: ['Lab Bear', 'Forest', 'Forest', 'Forest', 'Forest'], hand: ['Wall of Blossoms', 'Heroic Intervention'] }, bolt, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }, bolt]);
    s.put('Wall of Blossoms', 0, {}, { pay: ['Forest', 'Forest'] });
    give(s, 1);
    s.will(/target for Lightning Bolt/i, ['Lab Bear'], 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); give(s, 0); s.show('Bolt cast');
    s.put('Heroic Intervention', 0, {}, { pay: ['Forest', 'Forest'] }); s.show('Intervention cast');
    one(s); s.show('Intervention resolved'); one(s); s.show('Bolt resolved'); one(s); s.show('Wall resolved, trigger');
    give(s, 2);
    s.will(/target for Swords/i, ['Wall of Blossoms'], 2);
    s.put('Swords to Plowshares', 2, {}, { pay: ['Plains'] }); s.show('Swords cast'); s.settle(); s.show('stack empty'); hand(s);
    give(s, 3);
    s.note('Dani tries Lightning Bolt on Lab Bear'); s.will(/target for Lightning Bolt/i, ['Lab Bear'], 3);
    s.put('Lightning Bolt', 3, {}, { pay: ['Mountain'], hold: true }); s.show('after the attempt');
    if (s.snap?.pending) { s.note('answering with Lab Bear anyway'); raw(s, [s.find('Lab Bear')]); s.act({ kind: 'cancel', seat: s.snap.pending.seat }, 'cancel'); s.show('after cancel'); }
  },
});
