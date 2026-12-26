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
/** On to the combat damage step, only while combat is still going on (the table may already have run past it). */
const dmg = (s: Stage) => { s.replies(); if (['beginning_of_combat', 'declare_attackers', 'declare_blockers'].includes(s.t.step)) step(s, 'combat_damage'); return s; };
const who = (s: Stage, ...names: string[]) => names.forEach((n) => Object.values(s.t.cards).filter((c) => s.name(c.iid) === n).forEach((c) => s.note(`${n}: zone ${s.zoneOf(c.iid)}, controller ${s.t.players[c.controller].name}, tapped ${c.tapped}`)));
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
    s.settle(); dmg(s); s.show('after combat');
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
    s.note('the scene starts in turn 1 main phase; going on to Your turn 3'); s.to('next_turn');
    s.act({ kind: 'advance', seat: 1, until: 'next_turn' }, 'goes to turn 3'); s.show('turn 3');
    s.replies(); s.show('Klothys trigger');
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
    s.note(`goaded: ${JSON.stringify(s.snap?.overlay?.goaded ?? null)}`);
    hold(s, 0);
    s.attack(['Bothersome Quasit']); s.show('attack');
    s.note('block with both'); s.block([['Lab Dragon', 'Bothersome Quasit'], ['Lab Bear', 'Bothersome Quasit']]); s.show('after');
    s.note('block with the Bear alone'); s.block([['Lab Bear', 'Bothersome Quasit']]); s.show('after');
    s.note('no block'); s.will(/block with which/i, [], 1); s.to('main2'); s.show('after combat');
    s.to('next_turn'); s.show("Opp's turn");
    s.to('beginning_of_combat'); s.show('beginning of combat');
    const d = s.find('Lab Dragon', 1, 'battlefield');
    const decl = (attackers, label) => s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers }, label);
    s.note('declaring no attack'); decl([], 'declares no attackers'); if (s.snap?.pending) { s.reply([]); s.act({ kind: 'cancel', seat: 1 }, 'cancel'); } s.show('after');
    s.note('Lab Dragon at You'); decl([{ iid: d, defender: 0 }], 'attacks You with Lab Dragon'); if (s.snap?.pending) s.act({ kind: 'cancel', seat: 1 }, 'cancel'); s.show('after');
    s.note('Lab Dragon at Cara'); decl([{ iid: d, defender: 2 }], 'attacks Cara with Lab Dragon'); s.replies(); s.show('after'); s.to('main2'); s.show('after combat');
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
    const st = ab.findIndex((a) => /station/i.test(JSON.stringify(a))), two = ab.findIndex((a) => a.kind === 'activated' && /sacrifice/.test(JSON.stringify(a)));
    s.will(/tap/i, ['Lab Elf']);
    s.use(h, st, 0, { pay: [], hold: true }); s.replies(); s.show('station activated'); chars(s, h);
    s.settle(); s.show('station resolved'); chars(s, h);
    s.will(/sacrifice/i, ['Raucous Theater']);
    s.use(h, two, 0, { pay: ['Forest'] }); s.show('activated, trigger'); hand(s);
    one(s); s.show('top resolved'); hand(s);
    s.settle(); s.show('all resolved'); hand(s);
    s.land('Forest'); s.note('now the Swamp'); s.land('Swamp'); s.show('end');
  },
});
