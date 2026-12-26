// @ts-nocheck: a transcript script, run with tsx
import { Stage, play } from '../stage';
import { altCosts } from '../../../engine/altCosts';
import { canSee } from '@/game/view';

const n = (k: number, c: string) => Array(k).fill(c) as string[];
/** The table's "Deal combat damage" button, pressed wherever it comes up. */
const deals = (s: Stage) => s.will(/^Combat damage/, 'Deal combat damage', undefined, true);
/** Finish the combat under way, if it has not finished by itself. */
const dmg = (s: Stage) => { if (['declare_attackers', 'declare_blockers'].includes(s.t.step!)) { s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'combat_damage' }); s.replies(); } };
const blk = (s: Stage, pairs: [string, string][] = []) => { s.settle(); if (s.t.step === 'declare_attackers') s.block(pairs); else s.note(`(script) combat is already past the block step (step ${s.t.step})`); };
/** Go to the end step of the turn under way and leave its triggers on the stack. */
const end = (s: Stage) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'end' }, 'goes to end'); s.replies(); };
/** The other ways the phone offers to cast a card. */
const alts = (s: Stage, name: string, seat = 0) => { const iid = s.findAny(name, seat); s.note(`${s.t.players[seat].name}, ${name}: printed cost ${s.cost(iid, seat)?.lines.join(' ')}; other ways offered: ${JSON.stringify(altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, seat, iid).map((a) => a.label))}`); };
const top = (s: Stage, seat = 0) => s.t.players[seat].zones.library[0];
const peek = (s: Stage) => { const i = top(s); s.note(`top card of your library: ${s.name(i)}; you see it: ${canSee(s.t, i, 0)}; Opp sees it: ${canSee(s.t, i, 1)}`); };
const pt = (s: Stage) => { for (const p of s.t.players) for (const iid of p.zones.battlefield) { const c = s.chars(iid); if (c.power !== undefined || s.t.cards[iid].faceDown) s.note(`${s.name(iid)} (${p.name}): ${c.power}/${c.toughness} types ${JSON.stringify(c.types)} colors ${JSON.stringify(c.colors)} kw ${JSON.stringify(c.keywords)}`); } };

play({
  'R1-001': () => {
    const s = new Stage('R1-001', [{ battlefield: n(8, 'Forest'), hand: ['Den Protector', 'Forest'], graveyard: ['Earthbender Ascension'] }, {}]);
    s.put('Den Protector', 0, { faceDown: 'megamorph' });
    s.show('face down on the stack'); s.settle(); s.show('face down resolved'); pt(s);
    const dp = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].faceDown)!;
    s.note(`cost of the face-down spell shown above; face-down permanent id ${dp}`);
    s.act({ kind: 'turn_face_up', seat: 0, iid: dp, pay: { sources: s.sources(['Forest', 'Forest'], 0).map((x) => ({ iid: x.iid, index: x.index })) } }, 'turns it face up, paying with 2 Forests');
    s.replies(); s.show('turned face up, trigger'); s.settle(); s.show('after the return'); pt(s);
    s.will(/earthbend 2 on target land/i, (q, st) => { const id = q.among.find((i) => st.label(i) === 'Forest' && st.t.cards[i]?.tapped); return [id]; });
    s.will(/search/i, 'Forest');
    s.will(/when you do/i, 'Forest', 0, true);
    s.put('Earthbender Ascension');
    s.resolveTop(); s.show('Ascension resolved, enters trigger');
    s.resolveTop(); s.show('after the enters trigger'); pt(s); s.settle(); s.show('after landfall');
    s.land('Forest'); s.settle(); s.show('after the Forest from hand');
  },

  'R1-002': () => {
    const s = new Stage('R1-002', [
      { battlefield: ['Averna, the Chaos Bloom', ...n(6, 'Forest'), 'Island', 'Mountain'], hand: ['Maelstrom Wanderer'], library: ['Forest', 'Craterhoof Behemoth', 'Beast Whisperer', 'Mountain', 'Ragavan, Nimble Pilferer', 'Island'] },
      {},
    ]);
    s.will(/onto the battlefield|which land|a land/i, 'Forest');
    s.will(/onto the battlefield|which land|a land/i, 'Mountain');
    s.will(/cast Beast Whisperer/i, 'Beast Whisperer');
    s.will(/cast Ragavan/i, 'Ragavan, Nimble Pilferer');
    deals(s);
    s.put('Maelstrom Wanderer'); s.show('Wanderer on the stack with cascades');
    s.resolveTop(); s.show('after the first cascade');
    s.resolveTop(); s.show('after Beast Whisperer resolves (or next item)');
    s.resolveTop(); s.show('after the next item');
    s.settle(); s.show('all resolved');
    s.attack(['Maelstrom Wanderer', 'Beast Whisperer']); blk(s); dmg(s); s.settle(); s.show('after combat');
  },

  'R1-003': () => {
    const s = new Stage('R1-003', [
      { battlefield: ['Ramunap Excavator', ...n(5, 'Forest'), 'Reliquary Tower'], hand: ['Sowing Mycospawn'], library: ['Forest', 'Forest', 'Evolving Wilds', 'Forest', 'Forest'] },
      { battlefield: ['Mountain'] },
    ]);
    s.will(/order/i, (q) => (q.kind === 'order_items' ? [...q.items].sort((a, b) => Number(/search/i.test(a.label)) - Number(/search/i.test(b.label))).map((i) => i.id) : true));
    s.will(/target|exile/i, 'Mountain');
    s.will(/search/i, 'Evolving Wilds');
    s.put('Sowing Mycospawn', 0, { kicked: 1 }); s.show('cast triggers on the stack');
    s.note('(script) the line wants the exile trigger put on the stack first, the search on top; if no order question was asked above, the order is the engine\'s');
    s.resolveTop(); s.show('after the first trigger resolves'); s.resolveTop(); s.show('after the second trigger resolves'); s.settle(); s.show('Mycospawn resolved'); pt(s);
    s.abilities('Evolving Wilds');
    s.will(/search/i, 'Forest'); s.will(/search/i, 'Forest');
    s.use('Evolving Wilds', 0); s.settle(); s.show('after first Wilds');
    s.land('Evolving Wilds'); s.settle(); s.show('Wilds played from graveyard');
    s.use('Evolving Wilds', 0); s.settle(); s.show('after second Wilds');
    s.land('Evolving Wilds'); s.settle(); s.show('end');
  },

  'R1-004': () => {
    const s = new Stage('R1-004', [
      { battlefield: ['Mountain', 'Mountain', ...n(5, 'Forest')], hand: ['Weftstalker Ardent', 'Ragavan, Nimble Pilferer', 'Mutagen Man, Living Ooze'].map((x) => x) },
      {},
    ]);
    deals(s);
    s.will(/order your triggers/i, ['deal 1 damage', 'create X']);
    s.put('Weftstalker Ardent', 0, { alt: 'warp' }, { pay: ['Mountain'] }); s.settle(); s.show('Ardent resolved');
    s.put('Ragavan, Nimble Pilferer', 0, { alt: 'dash' }, { pay: ['Mountain', 'Forest'] }); s.settle(); s.show('Ragavan resolved');
    s.put('Mutagen Man, Living Ooze', 0, { x: 2 }, { pay: n(4, 'Forest') }); s.settle(); s.show('Mutagen Man resolved');
    const tok = s.t.players[0].zones.battlefield.find((i) => /Mutagen/.test(s.name(i)) && s.name(i) !== 'Mutagen Man, Living Ooze')!;
    s.note(`token: ${tok ? s.name(tok) : 'none'}`);
    s.abilities(tok);
    s.will(/target/i, 'Ragavan, Nimble Pilferer');
    s.use(tok, 0, 0, { pay: [] }); s.settle(); s.show('after the token'); pt(s);
    s.to('beginning_of_combat');
    s.attack(['Ragavan, Nimble Pilferer']); blk(s); dmg(s); s.settle(); s.show('after combat');
    s.will(/order your triggers/i, (q) => q.items.map((i) => i.id));
    end(s); s.show('end step, delayed triggers'); s.resolveTop(); s.resolveTop(); s.show('after both delayed triggers');
    s.note(`Ardent: faceDown=${s.t.players[0].zones.exile.map((i) => `${s.name(i)}:${!!s.t.cards[i].faceDown}`)}`);
    const a = s.t.players[0].zones.exile.find((i) => s.name(i) === 'Weftstalker Ardent');
    if (a) {
      s.note(`cost to cast from exile: ${s.cost(a, 0)?.lines.join(' ')}`); s.note('trying to cast the Ardent from exile in this same turn'); s.put(a, 0, {}, { from: 'exile' });
      s.to('next_turn'); s.show('your next turn'); s.note('casting it from exile on a later turn'); s.put(a, 0, {}, { from: 'exile' }); s.settle(); s.show('end');
    }
  },

  'R1-005': () => {
    const s = new Stage('R1-005', [
      { battlefield: ['Ancient Greenwarden', ...n(3, 'Plains'), 'Island', ...n(5, 'Forest')], hand: ['Sun Titan'], graveyard: ['Echo of Eons', 'Simic Growth Chamber', 'Evolving Wilds', 'Blood Artist'] },
      { hand: ['Lab Bear', 'Lab Elf'], graveyard: ['Lab Relic'] },
    ]);
    s.will(/choose a target for Sun Titan/i, 'Simic Growth Chamber');
    s.will(/Sun Titan.*\?$/i, true);
    s.will(/Growth Chamber/i, 'Forest', 0, true);
    s.put('Sun Titan', 0, {}, { pay: [...n(3, 'Plains'), ...n(3, 'Forest')] }); s.show('Titan on the stack');
    s.resolveTop(); s.show('Titan resolved, trigger');
    s.resolveTop(); s.show('after the Titan trigger');
    s.resolveTop(); s.show('after one Chamber trigger'); s.settle(); s.show('after both Chamber triggers');
    s.land('Evolving Wilds'); s.show('Wilds played');
    s.put('Echo of Eons', 0, { alt: 'flashback' }, { from: 'graveyard', pay: ['Island', 'Forest', 'Forest'] }); s.show('Echo on the stack');
    s.settle(); s.show('after Echo');
    s.note(`lands you control: ${s.t.players[0].zones.battlefield.filter((i) => /Plains|Island|Forest|Wilds|Chamber/.test(s.name(i))).length}; hand sizes ${s.t.players.map((p) => p.zones.hand.length)}`);
  },

  'R1-006': () => {
    const s = new Stage('R1-006', [
      { battlefield: ['The Fire Crystal', 'Lab Dragon', ...n(11, 'Mountain')], hand: ['Mizzium Mortars', 'Blasphemous Act'] },
      { battlefield: ['Lab Dragon', 'Lab Bear', 'Lab Elf'] },
    ]);
    alts(s, 'Mizzium Mortars');
    s.put('Mizzium Mortars', 0, { alt: 'overload' }); s.show('Mortars on the stack'); s.settle(); s.show('after Mortars');
    for (const p of s.t.players) for (const i of p.zones.battlefield) if (s.name(i) === 'Lab Dragon') s.note(`${p.name}'s Lab Dragon damage: ${JSON.stringify(s.t.cards[i].damage ?? s.snap?.overlay.damage?.[i] ?? null)}`);
    s.put('Blasphemous Act'); s.show('Act on the stack'); s.settle(); s.show('after Act');
  },

  'R1-007': () => {
    const s = new Stage('R1-007', [
      { command: ['Skullbriar, the Walking Grave'], battlefield: ['Myth Unbound', 'Swamp', 'Swamp', ...n(7, 'Forest')], hand: ['Beast Whisperer'] },
      { battlefield: n(4, 'Swamp'), hand: ['Deadly Rollick'] },
    ]);
    deals(s);
    s.will(/command zone/i, true, 0, true);
    s.put('Beast Whisperer', 0, {}, { pay: n(4, 'Forest') }); s.settle(); s.show('Whisperer resolved');
    alts(s, 'Skullbriar, the Walking Grave');
    s.put('Skullbriar, the Walking Grave', 0, {}, { pay: ['Swamp', 'Forest'] }); s.show('Skullbriar on the stack'); s.settle(); s.show('Skullbriar resolved'); pt(s);
    s.attack(['Skullbriar, the Walking Grave']); blk(s); dmg(s); s.settle(); s.show('after combat');
    s.to('main2'); pt(s);
    s.note('passing with an empty stack moves the step on, so Opp first asks to be given priority (hold), then You pass');
    s.act({ kind: 'hold', seat: 1 }, 'asks to hold'); s.pass(); alts(s, 'Deadly Rollick', 1);
    s.will(/target/i, 'Skullbriar, the Walking Grave');
    s.put('Deadly Rollick', 1, {}, { pay: n(4, 'Swamp') }); s.show('Rollick on the stack');
    s.settle(); s.show('after Rollick and the draw trigger');
    alts(s, 'Skullbriar, the Walking Grave');
    s.put('Skullbriar, the Walking Grave'); s.settle(); s.show('second cast'); pt(s);
    s.note(`cards in your hand: ${s.t.players[0].zones.hand.length} (1 card at the start, Beast Whisperer, which was cast)`);
  },

  'R1-008': () => {
    const s = new Stage('R1-008', [
      { battlefield: ["Serpent's Soul-Jar", 'Llanowar Elves', ...n(8, 'Swamp'), 'Forest'], hand: ['Haunting Voyage', 'Infernal Grasp'], graveyard: ['Beast Whisperer', 'Realmwalker', 'Champions of the Perfect', 'Blood Artist'] },
      {},
    ]);
    s.will(/target/i, 'Llanowar Elves');
    s.put('Infernal Grasp', 0, {}, { pay: n(2, 'Swamp') }); s.resolveTop(); s.show('Grasp resolved, Jar trigger'); s.settle(); s.show('after the Jar trigger');
    s.will(/Haunting Voyage.*type|choose a creature type/i, 'Elf');
    s.will(/Haunting Voyage/i, ['Beast Whisperer', 'Realmwalker']);
    s.will(/Realmwalker.*type|creature type/i, 'Elf');
    s.put('Haunting Voyage', 0, {}, { pay: n(6, 'Swamp') }); s.show('Voyage on the stack'); s.settle(); s.show('after Voyage');
    s.abilities("Serpent's Soul-Jar");
    s.use("Serpent's Soul-Jar", 1); s.settle(); s.show('after the Jar ability');
    s.put('Llanowar Elves', 0, {}, { from: 'exile', pay: ['Forest'] }); s.show('Elves on the stack'); s.resolveTop(); s.show('after the top item'); s.settle(); s.show('end');
  },

  'R1-009': () => {
    const s = new Stage('R1-009', [
      { battlefield: ['Lab Elf', 'Lab Dragon', ...n(4, 'Forest'), 'Plains', 'Plains', ...n(3, 'Mountain')], hand: ['Augur of Autumn', 'Burn Down the House'], library: ['Forest', 'Belladonna Took'] },
      {},
    ]);
    s.put('Augur of Autumn', 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show('Augur resolved'); peek(s);
    s.act({ kind: 'play_land', seat: 0, iid: top(s) }, 'plays the top card of the library'); s.replies(); s.settle(); s.show('land from the top'); peek(s);
    const bt = s.find('Belladonna Took', 0, 'library');
    s.put(bt, 0, {}, { pay: n(2, 'Plains') }); s.settle(); s.show('Belladonna resolved'); peek(s);
    s.put('Burn Down the House', 0, {}, { pay: [...n(3, 'Mountain'), 'Forest', 'Forest'], modes: [1] }); s.show('Burn Down the House on the stack');
    s.will(/order your triggers/i, (q) => q.items.map((i) => i.id));
    s.resolveTop(); s.show('devils made, Belladonna triggers');
    s.resolveTop(); s.show('after trigger 1'); s.resolveTop(); s.show('after trigger 2'); s.resolveTop(); s.show('after trigger 3'); pt(s); peek(s);
    s.act({ kind: 'play_land', seat: 0, iid: top(s) }, 'tries to play the next top card (a Forest)'); s.show('end');
  },

  'R1-010': () => {
    const board = () => new Stage('R1-010', [
      { command: ['Goro-Goro and Satoru'], battlefield: ['Island', 'Swamp', 'Mountain'], hand: ['Deadly Rollick'] },
      { battlefield: ['Toski, Bearer of Secrets'] },
    ]);
    let s = board();
    s.note('first part, on its own copy of the board: trying to cast Rollick with the 3 lands');
    alts(s, 'Deadly Rollick');
    s.will(/target/i, 'Toski, Bearer of Secrets', 0, true);
    s.put('Deadly Rollick', 0, {}, { pay: ['Island', 'Swamp', 'Mountain'] }); s.show('after the first try');
    s.note('second part, on a fresh copy of the same board (the line goes on as if the first try had not happened)');
    s = board();
    s.will(/target/i, 'Toski, Bearer of Secrets', 0, true);
    s.put('Goro-Goro and Satoru', 0, {}, { pay: ['Island', 'Swamp', 'Mountain'] }); s.settle(); s.show('Goro-Goro resolved');
    alts(s, 'Deadly Rollick');
    s.put('Deadly Rollick', 0, { alt: 'other' }); s.show('Rollick on the stack'); s.settle(); s.show('after Rollick');
    s.to('next_turn'); s.show('next turn');
  },

  'R1-011': () => {
    const s = new Stage('R1-011', [
      { battlefield: ['Odric, Master Tactician', 'Lab Bear', 'Lab Bear', 'Lab Elf', ...n(5, 'Plains')], hand: ['Restoration Magic'] },
      { battlefield: ['Lab Dragon', 'Lab Bear'] },
    ]);
    deals(s);
    s.attack(['Odric, Master Tactician', 'Lab Bear', 'Lab Bear', 'Lab Elf']); s.show('attack declared, Odric trigger');
    s.resolveTop(); s.show('after the Odric trigger');
    s.will(/block with which creatures/i, ['Lab Dragon', 'Lab Bear']);
    s.will(/Lab Dragon.*(which|block)/i, /Lab Elf/);
    s.will(/Lab Bear.*(which|block)/i, /Odric/);
    s.act({ kind: 'advance', seat: 0, until: 'declare_blockers' }, 'goes to declare blockers'); s.replies(); s.show('blocks declared');
    alts(s, 'Restoration Magic');
    s.put('Restoration Magic', 0, {}, { pay: n(5, 'Plains'), modes: [2] }); s.show('Restoration Magic on the stack'); s.resolveTop(); s.show('after Restoration Magic'); pt(s);
    dmg(s); s.settle(); s.show('after damage');
    for (const p of s.t.players) for (const i of p.zones.battlefield) if (/Elf|Dragon/.test(s.name(i))) s.note(`${p.name}'s ${s.name(i)} damage: ${JSON.stringify(s.t.cards[i].damage ?? s.snap?.overlay.damage?.[i] ?? null)}`);
  },

  'R1-012': () => {
    const s = new Stage('R1-012', [
      { battlefield: ['Blood Artist', 'Beast Whisperer', ...n(4, 'Island')], hand: ['Mists of Lórien'] },
      { battlefield: ['Arasta of the Endless Web', 'Emerald Medallion', ...n(4, 'Plains')], hand: ["Akroma's Will"] },
    ]);
    s.will(/new target|copy/i, 'Emerald Medallion');
    s.will(/target/i, 'Arasta of the Endless Web');
    s.put('Mists of Lórien', 0, { replicated: 1 }, { pay: n(4, 'Island') }); s.show('Mists cast');
    s.resolveTop(); s.show('after the top trigger'); s.resolveTop(); s.show('after the replicate trigger'); s.resolveTop(); s.show('after the copy');
    s.pass(); s.show('Opp has priority?');
    s.note('first Opp tries to choose two modes');
    s.put("Akroma's Will", 1, {}, { pay: n(4, 'Plains'), modes: [0, 1] });
    s.abilities("Akroma's Will", 1);
    if (s.t.players[1].zones.hand.some((i) => s.name(i) === "Akroma's Will")) { s.will(/mode|Akroma/i, { modes: [1] }, 1); s.put("Akroma's Will", 1, {}, { pay: n(4, 'Plains'), modes: [1] }); }
    s.show('Akroma on the stack'); s.resolveTop(); s.show('after Akroma'); pt(s); s.settle(); s.show('after the original Mists');
  },

  'R1-013': () => {
    const s = new Stage('R1-013', [
      { battlefield: ['Locke, Treasure Hunter', ...n(5, 'Mountain')], library: ['Great Train Heist'] },
      {},
    ]);
    deals(s);
    s.will(/opponent|target/i, 'p1', 0, true);
    s.will(/attack Opp with which creatures/i, ['Locke, Treasure Hunter']);
    s.note('You hold priority (the table\'s hold button), so the step does not run on once the trigger has resolved');
    s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'holds priority');
    s.attack(['Locke, Treasure Hunter']); s.show('attack declared, Locke trigger');
    s.resolveTop(); s.show('after Locke trigger');
    alts(s, 'Great Train Heist');
    s.put('Great Train Heist', 0, {}, { from: 'graveyard', pay: n(5, 'Mountain'), modes: [0, 2] }); s.show('Heist on the stack'); s.resolveTop(); s.show('after the Heist');
    s.act({ kind: 'hold', seat: 0, on: false }, 'lets go of the hold');
    s.note('(script) from here the engine runs on by itself; the extra combat, if one comes, is answered by the attack rule');
    s.resolveTop(); s.show('after the first Treasure trigger of the Heist (if it waited)');
    s.settle(); s.show('after everything');
  },

  'R1-014': () => {
    const s = new Stage('R1-014', [
      { battlefield: ['Emerald Medallion', 'Arasta of the Endless Web', 'Lab Bear', ...n(7, 'Forest')], hand: ['Craterhoof Behemoth'] },
      { hand: ['Force of Vigor', 'Beast Whisperer'] },
    ]);
    deals(s);
    s.will(/exile/i, 'Beast Whisperer', 1);
    s.will(/target/i, ['Arasta of the Endless Web', 'Emerald Medallion'], 1);
    s.put('Craterhoof Behemoth', 0, {}, { pay: n(7, 'Forest') }); s.resolveTop(); s.show('Craterhoof resolved, trigger on the stack');
    s.pass(); alts(s, 'Force of Vigor', 1);
    s.put('Force of Vigor', 1, { alt: 'other' }); s.show('Force on the stack');
    s.resolveTop(); s.show('after Arasta trigger'); s.resolveTop(); s.show('after Force'); s.resolveTop(); s.show('after the Craterhoof trigger'); pt(s);
    s.attack(['Craterhoof Behemoth', 'Lab Bear']); blk(s); dmg(s); s.settle(); s.show('after combat');
  },

  'R1-015': () => {
    const s = new Stage('R1-015', [
      { command: ['Henzie "Toolbox" Torre'], battlefield: ['Swamp', 'Mountain', ...n(5, 'Forest')], hand: ['Overlord of the Hauntwoods'] },
      {}, {},
    ]);
    deals(s);
    s.put('Henzie "Toolbox" Torre', 0, {}, { pay: ['Swamp', 'Mountain', 'Forest'] }); s.settle(); s.show('Henzie resolved');
    alts(s, 'Overlord of the Hauntwoods');
    s.put('Overlord of the Hauntwoods', 0, { alt: 'blitz' }, { pay: n(4, 'Forest') }); s.resolveTop(); s.show('Overlord resolved, trigger'); s.settle(); s.show('after its trigger'); pt(s);
    s.attack([['Overlord of the Hauntwoods', 2]]); s.show('attack declared'); s.resolveTop(); s.show('after attack trigger'); blk(s); dmg(s); s.settle(); s.show('after combat');
    s.note(`lands you control: ${s.t.players[0].zones.battlefield.filter((i) => /Swamp|Mountain|Forest|Everywhere/.test(s.name(i))).length}`);
    for (const i of s.t.players[0].zones.battlefield) if (/Everywhere/.test(s.name(i))) s.note(`Everywhere: ${JSON.stringify(s.chars(i))}`.slice(0, 400));
    s.will(/order your triggers/i, ['sacrifice', 'draw']);
    end(s); s.show('end step triggers'); s.resolveTop(); s.show('after the first'); s.resolveTop(); s.show('after the second');
  },

  'R1-016': () => {
    const s = new Stage('R1-016', [
      { command: ['Skullbriar, the Walking Grave'], battlefield: ['Swamp', ...n(8, 'Forest')], hand: ['Ozolith, the Shattered Spire', 'Inscription of Abundance'] },
      {}, {},
      { battlefield: ['Lab Bear'] },
    ]);
    deals(s);
    s.put('Ozolith, the Shattered Spire', 0, {}, { pay: n(2, 'Forest') }); s.settle();
    s.put('Skullbriar, the Walking Grave', 0, {}, { pay: ['Swamp', 'Forest'] }); s.settle(); s.show('Ozolith and Skullbriar resolved');
    alts(s, 'Inscription of Abundance');
    s.will(/mode/i, { modes: [0, 1, 2] });
    s.will(/which player/i, 'p0', 0, true);
    s.will(/put 2 \+1\/\+1 counters/i, 'Skullbriar, the Walking Grave');
    s.will(/fights|target creature you control|put two/i, 'Skullbriar, the Walking Grave');
    s.will(/fights|you don't control|creature you don't/i, 'Lab Bear');
    s.put('Inscription of Abundance', 0, { kicked: 1 }, { pay: n(5, 'Forest'), modes: [0, 1, 2] }); s.show('Inscription on the stack'); s.settle(); s.show('after Inscription'); pt(s);
    s.attack([['Skullbriar, the Walking Grave', 2]]); s.show('attack'); blk(s); dmg(s); s.settle(); s.show('after combat'); pt(s);
  },

  'R1-017': () => {
    const s = new Stage('R1-017', [
      { battlefield: ['Emerald Medallion', ...n(9, 'Forest')], hand: ['Temur Charger', 'Avenger of Zendikar', 'Forest'] },
      {},
    ]);
    alts(s, 'Temur Charger');
    s.put('Temur Charger', 0, { faceDown: 'morph' }, { pay: n(3, 'Forest') }); s.settle(); s.show('face down resolved');
    const fd = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].faceDown)!;
    s.will(/reveal/i, 'Avenger of Zendikar');
    s.will(/target/i, (q, st) => [q.among.find((i) => i === fd)]);
    s.act({ kind: 'turn_face_up', seat: 0, iid: fd }, 'turns it face up (morph cost: reveal a green card)'); s.replies(); s.show('face up, trigger'); s.settle(); s.show('after its trigger'); pt(s);
    s.put('Avenger of Zendikar', 0, {}, { pay: n(6, 'Forest') }); s.resolveTop(); s.show('Avenger resolved, trigger'); s.settle(); s.show('Plants made'); pt(s);
    s.will(/counter|put|may/i, true, 0, true);
    s.land('Forest'); s.settle(); s.show('after landfall'); pt(s);
  },

  'R1-018': () => {
    const s = new Stage('R1-018', [
      { battlefield: ['Liquimetal Torque', 'Mountain', 'Mountain', 'Plains'], hand: ['Wear // Tear'] },
      { battlefield: ['Terror of the Peaks', 'Myth Unbound'] },
    ]);
    s.note('looking for targets for Wear // Tear fused: starting the cast and reading the choices offered for Wear, then cancelling');
    s.put('Wear // Tear', 0, { half: 'fuse' }, { pay: ['Mountain', 'Mountain', 'Plains'], hold: true });
    if (s.question) s.act({ kind: 'cancel', seat: 0 }, 'cancel');
    s.show('after looking');
    s.abilities('Liquimetal Torque');
    s.will(/Liquimetal/i, 'Terror of the Peaks');
    s.use('Liquimetal Torque', 1); s.show('Torque ability on the stack'); s.settle(); s.show('after the Torque'); pt(s);
    s.will(/Wear.*artifact|destroy target artifact/i, 'Terror of the Peaks');
    s.will(/Tear|destroy target enchantment/i, 'Myth Unbound');
    s.put('Wear // Tear', 0, { half: 'fuse' }, { pay: ['Mountain', 'Mountain', 'Plains'] }); s.show('fused spell on the stack'); s.settle(); s.show('after it');
  },

  'R1-019': () => {
    const s = new Stage('R1-019', [
      { battlefield: ['Master of Barbs', ...n(9, 'Mountain')], hand: ['Burn Down the House', "Chandra's Incinerator", 'Lightning Bolt'] },
      { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Bear'] },
    ]);
    deals(s);
    s.put('Burn Down the House', 0, {}, { pay: n(5, 'Mountain'), modes: [1] }); s.settle(); s.show('devils');
    const devils = s.all('Devil');
    s.note('attacking with the three Devils, one at each opponent');
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: devils.map((iid, k) => ({ iid, defender: k + 1 })) }, 'attacks: Devil 1 → Opp, Devil 2 → Cara, Devil 3 → Dani'); s.replies(); s.show('attack declared');
    // Each opponent blocks the Devil coming at them with their own Bear.
    devils.forEach((d, k) => {
      const bear = s.t.players[k + 1].zones.battlefield.find((i) => s.name(i) === 'Lab Bear')!;
      s.will(/block with which creatures/i, [bear]);
    });
    s.will(/which attacker/i, /Devil/, undefined, true);
    s.will(/target/i, (q) => { const want = ['p1', 'p2', 'p3'].find((p) => q.among.includes(p) && !done.has(p)) ?? q.among[0]; done.add(want); return [want]; }, 0, true);
    const done = new Set<string>();
    s.act({ kind: 'advance', seat: 0, until: 'declare_blockers' }, 'goes to declare blockers'); s.replies(); s.show('blocks');
    dmg(s); s.settle(); s.show('after damage and triggers'); pt(s);
    s.note(`step now: ${s.t.step}`);
    s.rules = s.rules.filter((r) => !String(r.when).includes('target'));
    alts(s, "Chandra's Incinerator");
    s.put("Chandra's Incinerator", 0, {}, { pay: n(3, 'Mountain') }); s.settle(); s.show('Incinerator resolved');
    const dani = s.t.players[3].zones.battlefield.find((i) => s.name(i) === 'Lab Bear');
    s.will(/Lightning Bolt/i, 'p3');
    s.will(/order your triggers/i, ['Master of Barbs', "Chandra's Incinerator (trigger)"]);
    s.will(/Incinerator/i, [dani]);
    s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.show('Bolt on the stack'); s.resolveTop(); s.show('after the Bolt'); s.settle(); s.show('all resolved'); pt(s);
  },

  'R1-020': () => {
    const s = new Stage('R1-020', [
      { battlefield: ['Jodah, the Unifier', ...n(6, 'Forest')], hand: ['The Capitoline Triad'], graveyard: ['The Great Henge', 'The Skullspore Nexus', 'The Endstone', 'Kogla, the Titan Ape', 'Beast Whisperer'], library: ['Forest', 'Craterhoof Behemoth', 'Old Gnawbone'] },
      {},
    ]);
    alts(s, 'The Capitoline Triad');
    s.will(/cast Old Gnawbone/i, 'Old Gnawbone');
    s.put('The Capitoline Triad', 0, {}, { pay: n(6, 'Forest') }); s.show('Triad on the stack'); s.resolveTop(); s.show('after Jodah trigger'); s.resolveTop(); s.show('after the next item'); pt(s); s.settle(); s.show('all resolved'); pt(s);
    s.abilities('The Capitoline Triad');
    s.will(/exile/i, ['The Great Henge', 'The Skullspore Nexus', 'The Endstone', 'Kogla, the Titan Ape']);
    const idx = s.behaviourOf(s.t.cards[s.findAny('The Capitoline Triad', 0)].defId)!.faces[0].abilities.findIndex((a) => a.kind === 'activated');
    s.use('The Capitoline Triad', idx); s.show('ability on the stack'); s.settle(); s.show('after the ability'); pt(s);
  },

  'R1-021': () => {
    const s = new Stage('R1-021', [
      { battlefield: n(8, 'Forest'), hand: ['Realmwalker', 'Llanowar Elves'], library: ['Champions of the Perfect', 'Beast Whisperer'] },
      { battlefield: ['Swamp', 'Swamp'], hand: ['Infernal Grasp'] },
    ]);
    s.will(/creature type/i, 'Elf');
    s.put('Realmwalker', 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show('Realmwalker resolved'); peek(s);
    const champ = s.find('Champions of the Perfect', 0, 'library');
    s.will(/behold an Elf/i, (q) => { s.note(`offered for the cost: ${q.among.map((i) => s.name(i)).join(', ')}`); return [q.among.find((i) => s.name(i) === 'Realmwalker')]; });
    s.put(champ, 0, {}, { pay: n(4, 'Forest') }); s.show('Champions on the stack'); s.settle(); s.show('Champions resolved'); pt(s); peek(s);
    s.note('trying to cast Beast Whisperer from the top of the library');
    { const saved = s.t; s.put(s.find('Beast Whisperer', 0, 'library'), 0, {}, { pay: ['Forest'] }); s.show('after trying'); s.note('(script) the table is put back to what it was before that attempt, to go on with the line'); s.t = saved; }
    s.put('Llanowar Elves', 0, {}, { pay: ['Forest'] }); s.show('Elves on the stack'); s.resolveTop(); s.show('after the Champions trigger'); s.settle(); s.show('Elves resolved');
    s.pass(); s.will(/target/i, 'Champions of the Perfect', 1);
    s.put('Infernal Grasp', 1, {}, { pay: n(2, 'Swamp') }); s.show('Grasp on the stack'); s.resolveTop(); s.show('after Grasp'); s.settle(); s.show('after the leave trigger');
  },

  'R1-022': () => {
    const s = new Stage('R1-022', [
      { battlefield: ['Plains', 'Plains', 'Swamp', 'Swamp', ...n(6, 'Mountain')], hand: ['Exalted Sunborn', 'Blood Artist', 'Burn Down the House', 'Blasphemous Act'] },
      {},
    ]);
    alts(s, 'Exalted Sunborn');
    s.put('Exalted Sunborn', 0, { alt: 'warp' }, { pay: n(2, 'Plains') }); s.settle();
    s.put('Blood Artist', 0, {}, { pay: n(2, 'Swamp') }); s.settle(); s.show('Sunborn and Artist resolved');
    s.put('Burn Down the House', 0, {}, { pay: n(5, 'Mountain'), modes: [1] }); s.settle(); s.show('Devils'); pt(s);
    s.will(/which player|choose a target/i, 'p1', 0, true);
    s.will(/order your triggers/i, (q) => q.items.map((i) => i.id), 0, true);
    alts(s, 'Blasphemous Act');
    s.put('Blasphemous Act', 0, {}, { pay: ['Mountain'] }); s.show('Act on the stack'); s.resolveTop(); s.show('after the Act, triggers'); s.settle(); s.show('all triggers resolved');
    end(s); s.settle(); s.show('after the end step');
  },

  'R1-023': () => {
    const s = new Stage('R1-023', [
      { command: ['Scion of the Ur-Dragon'], battlefield: ['Rivaz of the Claw', 'Plains', 'Island', 'Swamp', ...n(4, 'Forest'), ...n(4, 'Mountain')], hand: ['Terror of the Peaks'], graveyard: ['The Ur-Dragon', 'Vengeful Ancestor'] },
      { battlefield: ['Swamp', 'Swamp'], hand: ['Infernal Grasp'] },
    ]);
    alts(s, 'The Ur-Dragon');
    s.put('The Ur-Dragon', 0, {}, { from: 'graveyard', pay: ['Rivaz of the Claw:R', 'Plains', 'Island', 'Swamp', ...n(4, 'Forest')] }); s.show('Ur-Dragon on the stack'); s.settle(); s.show('Ur-Dragon resolved');
    alts(s, 'Vengeful Ancestor');
    s.put('Vengeful Ancestor', 0, {}, { from: 'graveyard', pay: n(4, 'Mountain') });
    alts(s, 'Terror of the Peaks');
    s.put('Terror of the Peaks', 0, {}, { pay: n(4, 'Mountain') }); s.settle(); s.show('Terror resolved');
    s.pass(); s.will(/target/i, 'The Ur-Dragon', 1);
    s.will(/destroy|deal|target/i, 'p1', 0, true);
    s.put('Infernal Grasp', 1, {}, { pay: n(2, 'Swamp') }); s.show('Grasp on the stack'); s.resolveTop(); s.show('after Grasp'); s.settle(); s.show('after the trigger that follows');
  },

  'R1-024': () => {
    const s = new Stage('R1-024', [
      { command: ['Goro-Goro and Satoru'], battlefield: ['Lab Bear', 'Lab Elf', 'Island', 'Swamp', ...n(6, 'Mountain')], hand: ['Bloodsoaked Insight // Sanguine Morass'] },
      { battlefield: ['Forest', 'Forest'], hand: ['Emerald Medallion'] },
      {},
      { library: ['Fierce Guardianship', 'Llanowar Elves', 'Forest'] },
    ]);
    deals(s);
    s.put('Goro-Goro and Satoru', 0, {}, { pay: ['Island', 'Swamp', 'Mountain'] }); s.settle(); s.show('Goro-Goro resolved');
    s.attack([['Lab Bear', 1], ['Lab Elf', 2]]); blk(s); s.to('main2'); s.show('after combat');
    alts(s, 'Bloodsoaked Insight // Sanguine Morass');
    s.will(/target/i, 'p3');
    s.put('Bloodsoaked Insight // Sanguine Morass', 0, {}, { pay: n(4, 'Mountain') }); s.show('Insight on the stack'); s.settle(); s.show('after Insight');
    const ex = (name: string) => s.t.players[3].zones.exile.find((i) => s.name(i) === name)!;
    s.act({ kind: 'play_land', seat: 0, iid: ex('Forest') }, 'plays the exiled Forest'); s.replies(); s.show('Forest played');
    s.put(ex('Llanowar Elves'), 0, {}, { pay: ['Mountain'] }); s.settle(); s.show('Elves resolved');
    s.note('You end your turn');
    s.to('next_turn');
    s.note(`turn ${s.t.turn}, step ${s.t.step}, active ${s.t.players[s.t.activeSeat].name}`);
    s.put('Emerald Medallion', 1, {}, { pay: n(2, 'Forest') }); s.show('Medallion on the stack'); s.pass(3);
    const fg = ex('Fierce Guardianship');
    s.note(`Guardianship: printed cost ${s.cost(fg, 0)?.lines.join(' ')}; other ways offered: ${JSON.stringify(altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 0, fg).map((a) => a.label))}`);
    s.rules = []; s.will(/target/i, (q) => [q.among[0]]);
    s.put(fg, 0, { alt: 'other' }); s.show('Guardianship on the stack'); s.settle(); s.show('after it');
  },

  'R1-025': () => {
    const s = new Stage('R1-025', [
      { battlefield: ['Toph, the First Metalbender', ...n(6, 'Forest')], hand: ['Bristly Bill, Spine Sower', 'Icetill Explorer', 'Forest', 'Emerald Medallion'] },
      {},
    ]);
    s.will(/Bristly Bill|\+1\/\+1 counter/i, 'Bristly Bill, Spine Sower', 0, true);
    s.will(/earthbend/i, 'Emerald Medallion', 0, true);
    s.will(/order your triggers/i, (q) => q.items.map((i) => i.id), 0, true);
    s.put('Bristly Bill, Spine Sower', 0, {}, { pay: n(2, 'Forest') }); s.settle();
    s.put('Icetill Explorer', 0, {}, { pay: n(4, 'Forest') }); s.settle(); s.show('Bill and Explorer resolved');
    s.land('Forest'); s.settle(); s.show('after the Forest from hand');
    const gy = () => s.t.players[0].zones.graveyard.find((i) => s.name(i) === 'Forest')!;
    s.act({ kind: 'play_land', seat: 0, iid: gy() }, 'plays the milled Forest from the graveyard'); s.replies(); s.settle(); s.show('after the Forest from the graveyard');
    s.act({ kind: 'play_land', seat: 0, iid: gy() }, 'tries to play another Forest from the graveyard'); s.show('third land tried');
    const fresh = s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Forest' && !s.t.cards[i].tapped);
    s.put('Emerald Medallion', 0, {}, { pay: ['Forest', 'Forest'] }); s.settle(); s.show('after the Medallion'); pt(s);
    end(s); s.show('end step'); s.settle(); s.show('after the end step trigger'); 
  },

  'R1-026': () => {
    const s = new Stage('R1-026', [
      { command: ['Tuvasa the Sunlit'], battlefield: [...n(5, 'Forest'), ...n(3, 'Plains'), 'Island'], hand: ['Overlord of the Hauntwoods', 'The Restoration of Eiganjo // Architect of Restoration'], library: ['Forest', 'Plains'] },
      {}, {},
    ]);
    s.put('Tuvasa the Sunlit', 0, {}, { pay: ['Forest', 'Plains', 'Island'] }); s.settle(); s.show('Tuvasa resolved'); pt(s);
    alts(s, 'Overlord of the Hauntwoods');
    s.put('Overlord of the Hauntwoods', 0, { alt: 'impending' }, { pay: n(3, 'Forest') }); s.show('Overlord on the stack');
    s.resolveTop(); s.show('after Tuvasa trigger'); s.resolveTop(); s.show('Overlord resolved'); s.settle(); s.show('after its trigger'); pt(s);
    s.will(/search/i, 'Plains');
    s.put('The Restoration of Eiganjo // Architect of Restoration', 0, {}, { pay: ['Plains', 'Plains', 'Forest'] }); s.show('Restoration on the stack'); s.settle(); s.show('after chapter I'); pt(s);
    end(s); s.show('end step'); s.resolveTop(); s.show('after the impending trigger'); pt(s);
  },

  'R1-027': () => {
    const s = new Stage('R1-027', [
      { command: ['Kolodin, Triumph Caster'], battlefield: [...n(7, 'Mountain'), 'Plains'], hand: ['Ugin, the Ineffable', 'Consulate Dreadnought'], library: ['Lightning Bolt', ...n(3, 'Mountain')] },
      { battlefield: ['Swamp', 'Swamp'], hand: ['Infernal Grasp'] },
      {},
    ]);
    deals(s);
    s.will(/look at the face-down card/i, []);
    s.put('Kolodin, Triumph Caster', 0, {}, { pay: ['Plains', 'Mountain'] }); s.settle();
    alts(s, 'Ugin, the Ineffable');
    s.put('Ugin, the Ineffable', 0, {}, { pay: n(6, 'Mountain') }); s.settle(); s.show('Kolodin and Ugin resolved');
    s.abilities('Ugin, the Ineffable');
    s.use('Ugin, the Ineffable', 1); s.settle(); s.show('after +1');
    for (const i of s.t.players[0].zones.exile) s.note(`exiled card ${s.name(i)}: faceDown=${!!s.t.cards[i].faceDown}; You see it: ${canSee(s.t, i, 0)}; Opp: ${canSee(s.t, i, 1)}; Cara: ${canSee(s.t, i, 2)}`);
    pt(s);
    alts(s, 'Consulate Dreadnought');
    s.put('Consulate Dreadnought', 0, {}, { pay: [] }); s.show('Dreadnought on the stack'); s.resolveTop(); s.show('Dreadnought resolved'); s.settle(); s.show('after Kolodin trigger'); pt(s);
    s.attack([['Consulate Dreadnought', 2]]); blk(s); s.to('main2'); s.show('after combat');
    s.to('main2');
    s.act({ kind: 'hold', seat: 1 }, 'asks to hold'); s.pass();
    s.will(/target/i, 'Spirit', 1);
    s.put('Infernal Grasp', 1, {}, { pay: n(2, 'Swamp') }); s.show('Grasp on the stack'); s.resolveTop(); s.show('after Grasp'); s.settle(); s.show('after the trigger that follows');
  },
});
