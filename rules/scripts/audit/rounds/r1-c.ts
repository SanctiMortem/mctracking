// @ts-nocheck
import { Stage, play } from '../stage';

const n = (k: number, c: string) => Array(k).fill(c) as string[];

/** Finish the combat under way, if it has not finished by itself. */
const dmg = (s: Stage) => { if (['declare_attackers', 'declare_blockers'].includes(s.t.step!)) { s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'combat_damage' }); s.replies(); } };
/** Block only while attackers are declared (combat may have finished by itself when nobody could block). */
const blk = (s: Stage, pairs: [string, string][] = []) => { s.settle(); if (s.t.step === 'declare_attackers') s.block(pairs); else s.note(`(script) combat is already past the block step (step ${s.t.step}); any blocks were answered above`); };

/** The table's "Deal combat damage" button, pressed wherever it comes up. */
const deals = (s: Stage) => s.will(/^Combat damage:/, 'Deal combat damage', undefined, true);
/** Go to the end step of the turn under way and leave its triggers on the stack. */
const end = (s: Stage) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'end' }, 'goes to end'); s.replies(); };

play({
  'R1-056': () => {
    const s = new Stage('R1-056', [
      { battlefield: ['Valakut Exploration', ...n(8, 'Mountain')], hand: ['Mountain', 'Forest', 'Forest'], library: ['Kozilek, the Broken Reality'] },
      { hand: ['Lab Bear', 'Island'] },
    ]);
    s.will(/which players/i, ['p0', 'p1']);
    s.will(/manifest a card/i, 'Forest', 0, true);
    s.will(/manifest a card/i, 'Lab Bear', 1);
    s.will(/manifest a card/i, 'Island', 1);
    s.land('Mountain'); s.show('landfall trigger on the stack'); s.settle(); s.show('after landfall resolved');
    s.put('Kozilek, the Broken Reality', 0, {}, { from: 'exile' });
    s.show('Kozilek cast, trigger on the stack');
    s.resolveTop(); s.show('after the cast trigger resolved');
    s.settle(); s.show('Kozilek resolved');
    for (const iid of s.t.players.flatMap((p) => p.zones.battlefield)) if (s.t.cards[iid].faceDown) { const c = s.chars(iid); s.note(`face-down ${iid} (${s.t.players[s.t.cards[iid].controller].name}): ${c.power}/${c.toughness} types ${JSON.stringify(c.types)} colors ${JSON.stringify(c.colors)}`); }
    s.to('end'); s.show('end step');
    s.to('next_turn'); s.show('after ending the turn');
  },

  'R1-057': () => {
    const s = new Stage('R1-057', [
      { battlefield: ['Enduring Curiosity', 'Lab Bear', ...n(2, 'Plains')], hand: ['Invasion of Gobakhan // Lightshield Array'] },
      {}, {},
      { battlefield: n(3, 'Mountain'), hand: ['Lightning Bolt', 'Forest'] },
    ]);
    s.will(/protect/i, 'p1');
    s.will(/which opponent\?/i, 'p3');
    s.will(/look at Dani's hand/i, { top: [] });
    s.will(/exile a nonland card from that player's hand\?/i, true);
    s.will(/Gobakhan.*(exile|choose)/i, 'Lightning Bolt', 0);
    s.will(/order your triggers/i, ['Enduring Curiosity', 'Invasion']);
    deals(s);
    s.put('Invasion of Gobakhan // Lightshield Array');
    s.show('Invasion on the stack'); s.resolveTop(); s.show('Invasion resolved, enters trigger on the stack');
    s.settle(); s.show('after enters trigger');
    s.will(/transformed|cast/i, true, 0, true);
    const battle = s.find('Invasion of Gobakhan // Lightshield Array', 0, 'battlefield');
    s.note('the attack on the battle is declared with its protector (Opp) as the defending player');
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: s.find('Enduring Curiosity'), defender: 1, planeswalker: battle }, { iid: s.find('Lab Bear'), defender: 2 }] }, 'attacks: Enduring Curiosity -> the Invasion, Lab Bear -> Cara');
    s.replies(); s.show('attack declared');
    blk(s); dmg(s); s.settle(); s.show('after combat damage and the triggers');
    end(s); s.show('end step');
    const bolt = s.t.players[3].zones.exile.find((i) => s.name(i) === 'Lightning Bolt');
    s.note(`Bolt in exile: ${bolt ? 'yes' : 'no'}`);
    for (let i = 0; i < 3 && s.snap?.stack.priority != null && s.snap.stack.priority !== 3; i++) s.pass();
    if (bolt) { s.note(`cost to cast it: ${s.cost(bolt, 3)?.lines.join(' ')}`); s.will(/target/i, 'Enduring Curiosity'); s.put('Lightning Bolt', 3, {}, { from: 'exile' }); }
    s.show('Bolt on the stack');
    s.resolveTop(); s.show('after the Bolt'); s.resolveTop(); s.show('after the Curiosity trigger'); s.settle(); s.show('after the Array trigger');
    for (const iid of s.all('Enduring Curiosity')) { const c = s.chars(iid); s.note(`Curiosity types ${JSON.stringify((c as any).typeLine ?? c.types)} ${JSON.stringify(c)}`.slice(0, 400)); }
  },

  'R1-058': () => {
    const s = new Stage('R1-058', [
      { battlefield: ['Bitterbloom Bearer', 'Torbran, Thane of Red Fell', 'Gut, True Soul Zealot'] },
      { battlefield: ['Greenbelt Radical'] },
    ]);
    s.note('CHANGED: the table starts in a main phase, so the line is played on your turn 5 (both pass turn 3 and 4 without doing anything) to reach your upkeep');
    s.to('next_turn');
    s.act({ kind: 'advance', seat: 1, until: 'next_turn' }, 'goes to next turn');
    s.show('your upkeep');
    deals(s);
    s.settle(); s.show('after the upkeep trigger');
    s.to('beginning_of_combat');
    s.attack(['Gut, True Soul Zealot', 'Bitterbloom Bearer']);
    s.show('attack declared, Gut trigger on the stack');
    s.note('passing by hand so that the block questions can be answered one at a time');
    s.pass(2);
    s.reply(true); s.reply('Faerie'); s.show('after the Gut trigger');
    for (const iid of s.t.players[0].zones.battlefield) { const c = s.chars(iid); s.note(`${s.name(iid)} colors ${JSON.stringify(c.colors)} ${c.power}/${c.toughness} ${JSON.stringify(c.keywords)}`); }
    if (!s.question) { s.act({ kind: 'advance', seat: 0, until: 'declare_blockers' }, 'goes to declare blockers'); }
    s.note('Opp tries to block the Skeleton with the Radical alone');
    s.reply('Greenbelt Radical'); s.reply(/Skeleton/);
    s.show('after the block attempt');
    if (s.question && /block/i.test(s.question.text)) {
      s.note('Opp now blocks Gut');
      if (/with which/.test(s.question.text)) s.reply('Greenbelt Radical');
      if (s.question && /which attacker/.test(s.question.text)) s.reply(/Gut/);
    }
    s.replies(); dmg(s); s.settle(); s.show('after combat damage');
  },

  'R1-059': () => {
    const s = new Stage('R1-059', [
      { battlefield: n(5, 'Forest'), hand: ['Evercoat Ursine'], library: ['Overlord of the Boilerbilges', 'Forest', 'Forest', 'Lab Dragon', 'Forest', 'Forest'] },
      {},
    ]);
    s.will(/hideaway|exile/i, 'Overlord of the Boilerbilges', 0);
    s.will(/hideaway|exile/i, 'Lab Dragon', 0);
    s.put('Evercoat Ursine'); s.resolveTop(); s.show('Ursine resolved, hideaway triggers on the stack');
    s.resolveTop(); s.show('after first hideaway'); s.resolveTop(); s.show('after second hideaway');
    s.to('next_turn'); s.to('next_turn'); s.show('your turn 5');
    s.will(/which of the cards/i, 'Overlord of the Boilerbilges');
    s.will(/play the exiled card/i, true);
    s.will(/which opponent|target/i, 'p1', 0, true);
    s.to('beginning_of_combat');
    s.attack(['Evercoat Ursine']); blk(s); dmg(s); s.settle(); s.show('end of line');
    for (const iid of s.all('Overlord of the Boilerbilges')) s.note(`Overlord counters ${JSON.stringify(s.t.cards[iid].counters)} ${s.chars(iid).power}/${s.chars(iid).toughness}`);
  },

  'R1-060': () => {
    const s = new Stage('R1-060', [
      { battlefield: ['Ancient Gold Dragon', 'Lab Dragon', ...n(6, 'Swamp')], hand: ['Sower of Discord'] },
      {}, {}, {},
    ]);
    s.will(/choose/i, ['p1', 'p2']);
    s.put('Sower of Discord'); s.settle(); s.show('Sower entered');
    s.will(/roll a d20/i, 1);
    s.will(/order your triggers/i, (q) => (q.kind === 'order_items' ? [...q.items].sort((a, b) => Number(a.label.startsWith('Ancient')) - Number(b.label.startsWith('Ancient'))).map((i) => i.id) : []));
    deals(s);
    s.attack(['Ancient Gold Dragon', ['Lab Dragon', 2]]); s.show('attack declared'); blk(s); dmg(s);
    s.settle(); s.show('after the triggers');
  },

  'R1-061': () => {
    const s = new Stage('R1-061', [
      { battlefield: ['Lab Relic', 'Reckoner Bankbuster', ...n(7, 'Mountain')], hand: ['Depthshaker Titan'] },
      { battlefield: ['Lab Bear'] }, {},
    ]);
    s.setup({ type: 'counter', seat: 0, iid: s.find('Reckoner Bankbuster'), kind: 'charge', delta: 3 });
    s.will(/target|artifact/i, ['Lab Relic', 'Reckoner Bankbuster']);
    s.put('Depthshaker Titan'); s.resolveTop(); s.show('Titan resolved, trigger on the stack'); s.settle(); s.show('after enters trigger');
    s.will(/damage/i, { divide: [2, 3] });
    s.will(/order your triggers/i, ['Lab Relic', 'Reckoner Bankbuster', 'Depthshaker Titan']);
    s.attack(['Lab Relic', 'Reckoner Bankbuster', ['Depthshaker Titan', 2]]);
    s.show('melee triggers'); s.settle(); s.show('after melee');
    blk(s, [['Lab Bear', 'Lab Relic']]); dmg(s); s.settle(); s.show('after damage');
    end(s); s.show('end step, triggers');
    s.settle(); s.show('after end step triggers');
  },

  'R1-062': () => {
    const s = new Stage('R1-062', [
      { battlefield: ['Voja, Jaws of the Conclave', 'Lab Elf', ...n(4, 'Forest'), 'Mountain', 'Plains'], hand: ['Cemetery Prowler', 'Shalai and Hallar'] },
      { graveyard: ['Llanowar Elves'] },
    ]);
    s.will(/graveyard|exile/i, 'Llanowar Elves');
    s.will(/which opponent|target|player/i, 'p1', 0, true);
    s.put('Cemetery Prowler', 0, {}, { pay: ['Forest', 'Forest', 'Forest'] }); s.settle(); s.show('Prowler and its trigger');
    s.put('Shalai and Hallar', 0, {}, { pay: ['Mountain', 'Forest', 'Plains'] }); s.settle(); s.show('Shalai in');
    s.attack(['Voja, Jaws of the Conclave']);
    s.show('Voja trigger'); s.resolveTop(); s.show('after Voja trigger'); s.settle(); s.show('after Shalai triggers');
    blk(s); dmg(s); s.settle(); s.show('after damage');
  },

  'R1-063': () => {
    const s = new Stage('R1-063', [
      { battlefield: ['Giant Space Amoeba', 'Captain Kirk, Boldly Going'], hand: ['Temple of Enlightenment'], graveyard: ['Forest'], library: ['Lab Dragon'] },
      { battlefield: ['Lab Bear'] },
    ]);
    s.will(/scry/i, { top: ['Lab Dragon'] });
    s.land('Temple of Enlightenment'); s.settle(); s.show('Temple');
    s.will(/block with which/i, 'Lab Bear');
    s.will(/target/i, 'Lab Bear');
    s.will(/order your triggers/i, ['Captain Kirk', 'Giant Space Amoeba']);
    deals(s);
    s.will(/search your library and\/or graveyard/i, (q, st) => (q.kind === 'search' ? q.among.filter((i) => st.zoneOf(i) === 'graveyard') : []));
    s.note('the Forest answered to the search is the one in the graveyard (by its id); the question lists graveyard and library Forests together');
    s.attack(['Captain Kirk, Boldly Going', 'Giant Space Amoeba']); s.show('triggers on the stack');
    s.settle(); s.show('after the triggers');
    blk(s, [['Lab Bear', 'Captain Kirk, Boldly Going']]); dmg(s); s.settle(); s.show('after damage');
    for (const iid of s.t.players[0].zones.battlefield) { const c = s.chars(iid); if (c.power !== undefined) s.note(`${s.name(iid)} token=${!!s.t.cards[iid].isToken} tapped=${s.t.cards[iid].tapped} ${c.power}/${c.toughness} ${JSON.stringify(c.keywords)}`); }
    s.note(`library top: ${s.name(s.t.players[0].zones.library[0])}`);
  },


  'R1-064': () => {
    const s = new Stage('R1-064', [
      { battlefield: ['Hauntwoods Shrieker', ...n(2, 'Forest')], library: ['Greenbelt Radical', 'Forest'] },
      { battlefield: ['Lab Bear'] },
    ]);
    deals(s);
    s.will(/manifest/i, 'Greenbelt Radical');
    s.will(/block with which/i, 'Lab Bear');
    s.will(/divide/i, { divide: [2, 2] });
    s.attack(['Hauntwoods Shrieker']); s.show('trigger on the stack');
    s.pass(2); s.reply(); s.show('after the manifest');
    if (s.question) s.reply();
    for (const iid of s.t.players[0].zones.battlefield) if (s.t.cards[iid].faceDown) { const c = s.chars(iid); s.note(`face-down: ${c.power}/${c.toughness} colors ${JSON.stringify(c.colors)} keywords ${JSON.stringify(c.keywords)}`); }
    if (!s.t.players[0].zones.battlefield.some((i) => s.t.cards[i].faceDown)) s.note('SCENE: nothing face down');
    if (s.t.step === 'declare_attackers') { s.act({ kind: 'advance', seat: 0, until: 'declare_blockers' }, 'goes to declare blockers'); s.replies(); }
    s.show('after blocks');
    s.abilities('Hauntwoods Shrieker');
    const face = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].faceDown)!;
    s.will(/target/i, (q) => [face]);
    s.will(/turn it face up\?/i, true);
    const b = s.behaviourOf(s.t.cards[s.find('Hauntwoods Shrieker')].defId);
    const idx = b?.faces[0].abilities.findIndex((a) => a.kind === 'activated') ?? 0;
    s.use('Hauntwoods Shrieker', idx); s.show('ability on the stack');
    s.resolveTop(); s.show('ability resolved'); s.settle(); s.show('after the Radical trigger');
    dmg(s); s.settle(); s.show('after combat damage');
  },

  'R1-065': () => {
    const s = new Stage('R1-065', [
      { battlefield: ['Tannuk, Steadfast Second', ...n(3, 'Mountain')], hand: ['Cityscape Leveler'] },
      { battlefield: ['Lab Relic', 'Lab Dragon'] },
    ]);
    deals(s);
    s.will(/target/i, 'Lab Relic');
    s.will(/target/i, 'Lab Dragon');
    const lev = s.find('Cityscape Leveler');
    s.put('Cityscape Leveler', 0, { alt: 'warp' }); s.show('Leveler cast, cast trigger on the stack');
    s.resolveTop(); s.show('cast trigger resolved, Leveler still a spell');
    s.settle(); s.show('Leveler resolved');
    s.attack(['Cityscape Leveler']); s.show('attack'); s.settle(); blk(s); dmg(s); s.settle(); s.show('after combat');
    end(s); s.show('end step, warp trigger'); s.settle(); s.show('after the warp trigger');
    s.note(`Leveler zone ${s.zoneOf(lev)}; castable now from exile: ${JSON.stringify(s.cost(lev, 0)?.lines)}`);
    s.to('next_turn'); s.show('your next turn');
    s.note(`Leveler zone ${s.zoneOf(lev)}; cost ${JSON.stringify(s.cost(lev, 0)?.lines)}`);
    s.note('probe: try to cast it from exile for warp again');
    s.put('Cityscape Leveler', 0, { alt: 'warp' }, { from: 'exile', pay: ['Mountain', 'Mountain', 'Mountain'], hold: true });
  },

  'R1-066': () => {
    const s = new Stage('R1-066', [
      { battlefield: ['Raphael, Tag Team Tough', 'Balefire Dragon'] },
      { battlefield: ['Lab Bear', 'Ancient Gold Dragon'] },
    ]);
    deals(s);
    s.will(/block with which/i, [], 1, true);
    s.will(/order your triggers/i, ['Raphael', 'Balefire']);
    s.will(/attack .*with which creatures/i, ['Raphael, Tag Team Tough', 'Balefire Dragon']);
    s.note('the second attack is declared by answering the question the table asks in the additional combat phase');
    s.attack(['Raphael, Tag Team Tough', 'Balefire Dragon']);
    s.show('after the first damage step, triggers'); s.settle(); blk(s); dmg(s); s.settle(); s.show('after the combats');
  },

  'R1-067': () => {
    const s = new Stage('R1-067', [
      { battlefield: ["Sephiroth, Fabled SOLDIER // Sephiroth, One-Winged Angel", 'Exalted Sunborn', 'Lab Bear', ...n(3, 'Plains')], hand: ['Stroke of Midnight'] },
      { battlefield: ['Lab Elf', 'Lab Elf'] },
    ]);
    deals(s);
    s.will(/Sephiroth.*(target|which)/i, 'p1', 0, true);
    s.will(/target/i, 'Lab Bear');
    s.put('Stroke of Midnight'); s.resolveTop(); s.show('Stroke resolved'); s.settle(); s.show('after the death trigger');
    s.will(/sacrifice another creature|sacrifice.*\?/i, true);
    s.will(/sacrifice/i, 'Human');
    s.will(/block with which/i, ['#1 Lab Elf', '#2 Lab Elf']);
    s.will(/blocks which attacker/i, /Sephiroth/, 1, true);
    s.will(/divide/i, { divide: [2, 1] });
    s.attack(["Sephiroth, Fabled SOLDIER // Sephiroth, One-Winged Angel", 'Exalted Sunborn']); s.show('attack');
    s.settle(); s.show('after the attack triggers');
    blk(s, [['Lab Elf', 'Sephiroth, Fabled SOLDIER // Sephiroth, One-Winged Angel']]); dmg(s); s.settle(); s.show('after combat');
    for (const iid of s.t.players[0].zones.battlefield) { const c = s.chars(iid); if (c.power !== undefined) s.note(`${c.name} damage=${(s.snap?.overlay as any)?.damage?.[iid] ?? '?'} ${c.power}/${c.toughness} ${JSON.stringify(c.keywords)} faceIndex ${s.t.cards[iid].faceIndex}`); }
    s.note(`players: ${JSON.stringify(s.t.players.map((p) => [p.name, p.life]))} emblem-ish overlay keys: ${JSON.stringify(Object.keys(s.snap?.overlay ?? {}))} ${JSON.stringify((s.snap?.overlay as any)?.emblems)}`);
  },

  'R1-068': () => {
    const s = new Stage('R1-068', [
      { command: ['Skullbriar, the Walking Grave'], battlefield: ['Bristly Bill, Spine Sower', 'Swamp', ...n(8, 'Forest')], hand: ["Witch's Clinic"] },
      {}, {},
    ]);
    deals(s);
    s.will(/target/i, 'Skullbriar, the Walking Grave', 0, true);
    s.put('Skullbriar, the Walking Grave', 0, {}, { pay: ['Swamp', 'Forest'] }); s.settle(); s.show('Skullbriar');
    s.land("Witch's Clinic"); s.settle(); s.show('after landfall');
    s.abilities('Bristly Bill, Spine Sower'); s.abilities("Witch's Clinic");
    const act = (name: string) => s.behaviourOf(s.t.cards[s.find(name, 0, 'battlefield')].defId)!.faces[0].abilities.map((a, i) => ({ a, i })).filter((x) => x.a.kind === 'activated');
    s.use('Bristly Bill, Spine Sower', act('Bristly Bill, Spine Sower')[0].i, 0, { pay: n(5, 'Forest') }); s.settle(); s.show('after doubling');
    const clinic = act("Witch's Clinic").find((x) => !(x.a as { isManaAbility?: boolean }).isManaAbility)!;
    s.use("Witch's Clinic", clinic.i, 0, { pay: n(2, 'Forest') }); s.settle(); s.show('after the Clinic');
    s.attack(['Skullbriar, the Walking Grave']); blk(s); dmg(s); s.settle(); s.show('after combat');
    const sk = s.find('Skullbriar, the Walking Grave');
    s.note(`Skullbriar ${s.chars(sk).power}/${s.chars(sk).toughness} ${JSON.stringify(s.t.cards[sk].counters)} ${JSON.stringify(s.chars(sk).keywords)}; commander damage on Opp: ${JSON.stringify((s.t.players[1] as any).commanderDamage)}`);
  },

  'R1-069': () => {
    const s = new Stage('R1-069', [
      { battlefield: n(4, 'Mountain'), hand: ['Reckoner Bankbuster', 'Elegant Parlor'], library: ['Lab Dragon', 'Lightning Bolt'] },
      {},
    ]);
    s.will(/surveil/i, { away: ['Lab Dragon'] });
    s.put('Reckoner Bankbuster', 0, {}, { pay: ['Mountain', 'Mountain'] }); s.settle(); s.show('Bankbuster');
    s.land('Elegant Parlor'); s.settle(); s.show('Parlor');
    s.abilities('Reckoner Bankbuster');
    s.use('Reckoner Bankbuster', 1, 0, { pay: ['Mountain', 'Mountain'] }); s.settle(); s.show('after the draw ability');
  },

  'R1-070': () => {
    const s = new Stage('R1-070', [
      { battlefield: ['Captain Kirk, Boldly Going', ...n(5, 'Island'), 'Forest'], hand: ['Colossal Clone Master', 'Earth, Sector 001'], library: ['Plains'] },
      {},
    ]);
    s.will(/copy/i, 'Captain Kirk, Boldly Going');
    s.will(/search/i, 'Plains');
    s.put('Colossal Clone Master'); s.resolveTop(); s.show('the copy entered, trigger on the stack');
    s.settle(); s.show('after the search');
    s.land('Earth, Sector 001'); s.show('Earth played'); s.settle(); s.show('after the Earth trigger');
    for (const iid of s.t.players[0].zones.battlefield) { const c = s.chars(iid); if (c.power !== undefined) s.note(`${iid} ${c.name} [card ${s.name(iid)}] ${c.typeLine} ${c.power}/${c.toughness}`); }
    const plains = s.t.players[0].zones.hand.find((i) => s.name(i) === 'Plains');
    if (plains) { s.note('trying to play the Plains'); s.land('Plains'); s.show('after trying'); }
  },

  'R1-071': () => {
    const s = new Stage('R1-071', [
      { battlefield: ['Panoptic Projektor', ...n(7, 'Forest')], hand: ['Greenbelt Radical'], graveyard: ['Deathmist Raptor'] },
      {}, {}, {},
    ]);
    s.abilities('Panoptic Projektor'); s.abilities('Greenbelt Radical'); s.abilities('Deathmist Raptor');
    const pj = s.behaviourOf(s.t.cards[s.find('Panoptic Projektor')].defId)!.faces[0].abilities.findIndex((a) => a.kind === 'activated');
    const rad = s.find('Greenbelt Radical');
    s.use('Panoptic Projektor', pj); s.settle(); s.show('Projektor tapped');
    s.note(`cost to cast face down: ${JSON.stringify(s.cost(rad, 0, { faceDown: 'disguise' }))?.slice(0, 300)}`);
    s.put('Greenbelt Radical', 0, { faceDown: 'disguise' }); s.settle(); s.show('face down');
    s.note(`face-down chars: ${s.chars(rad).power}/${s.chars(rad).toughness} ${JSON.stringify(s.chars(rad).keywords)}`);
    s.will(/order your triggers/i, (q) => (q.kind === 'order_items' ? [...q.items].sort((a, b) => Number(a.label.startsWith('Deathmist')) - Number(b.label.startsWith('Deathmist'))).map((i) => i.id) : []));
    s.will(/choose one: .*\?$/i, true);
    s.will(/Raptor — choose one$/i, /face down/i);
    s.note('if a second Raptor trigger asks, it is declined');
    s.will(/choose one: .*\?$/i, false);
    s.act({ kind: 'turn_face_up', seat: 0, iid: rad, pay: { sources: s.sources(n(7, 'Forest'), 0) } }, 'turns the face-down Greenbelt Radical face up (pays with 7 Forests)'); s.replies(); s.show('turned face up, triggers');
    s.resolveTop(); s.show('after the Raptor trigger'); s.settle(); s.show('after the Radical triggers');
    for (const iid of s.t.players[0].zones.battlefield) { const c = s.chars(iid); if (c.power !== undefined) s.note(`${s.name(iid)} faceDown=${s.t.cards[iid].faceDown} ${c.power}/${c.toughness} ${JSON.stringify(c.keywords)}`); }
  },

  'R1-072': () => {
    const s = new Stage('R1-072', [
      { battlefield: ['Lab Bear', ...n(5, 'Plains'), ...n(3, 'Island')], hand: ['Boon of the Spirit Realm', 'Mirrormade'] },
      {},
    ]);
    s.will(/copy/i, 'Boon of the Spirit Realm');
    s.put('Boon of the Spirit Realm', 0, {}, { pay: n(5, 'Plains') }); s.resolveTop(); s.show('Boon entered'); s.settle(); s.show('after its trigger');
    s.put('Mirrormade', 0, {}, { pay: n(3, 'Island') }); s.resolveTop(); s.show('Mirrormade entered, triggers'); s.settle(); s.show('after both triggers');
    for (const iid of s.t.players[0].zones.battlefield) if (!['Plains', 'Island'].includes(s.name(iid))) { const c = s.chars(iid); s.note(`${iid} ${c.name} [card ${s.name(iid)}] ${JSON.stringify(s.t.cards[iid].counters)} ${c.power ?? ''}/${c.toughness ?? ''}`); }
  },

  'R1-073': () => {
    const s = new Stage('R1-073', [
      { battlefield: ['Toph, the First Metalbender', 'Hardened Scales', ...n(2, 'Forest'), 'Mountain', 'Plains'], hand: ['Annie Joins Up'] },
      { battlefield: ['Lab Dragon'] },
    ]);
    s.will(/Annie.*target/i, 'Lab Dragon');
    s.put('Annie Joins Up'); s.resolveTop(); s.show('Annie entered, triggers'); s.settle(); s.show('after its trigger');
    const forest = s.t.players[0].zones.battlefield.find((i) => s.name(i) === 'Forest' && s.t.cards[i].tapped)!;
    s.will(/Toph.*target|earthbend/i, () => [forest], 0, true);
    end(s); s.show('end step, Toph triggers'); s.resolveTop(); s.show('after the first'); s.settle(); s.show('after all');
    const c = s.chars(forest); s.note(`the Forest: ${c.typeLine} ${c.power}/${c.toughness} ${JSON.stringify(c.keywords)} counters ${JSON.stringify(s.t.cards[forest]?.counters)} tapped ${s.t.cards[forest]?.tapped}`);
  },

  'R1-074': () => {
    const s = new Stage('R1-074', [
      { battlefield: ['Dauthi Voidwalker', 'Dour Port-Mage', 'Lab Bear', ...n(2, 'Island')], hand: ['Forest'] },
      { battlefield: n(3, 'Island'), hand: ["Xander's Lounge"] },
    ]);
    s.abilities('Dauthi Voidwalker'); s.abilities('Dour Port-Mage'); s.abilities("Xander's Lounge", 1);
    const lounge = s.find("Xander's Lounge", 1);
    const acts = (name: string, seat: 0 | 1 = 0) => s.behaviourOf(s.t.cards[s.find(name, seat)].defId)!.faces[0].abilities.map((a, i) => ({ a: a as any, i })).filter((x) => x.a.kind === 'activated' && !x.a.isManaAbility);
    s.will(/Port-Mage.*target/i, 'Lab Bear');
    const pm = s.behaviourOf(s.t.cards[s.find('Dour Port-Mage')].defId)!.faces[0].abilities.findIndex((a) => a.kind === 'activated');
    s.use('Dour Port-Mage', pm, 0, { pay: ['Island', 'Island'] }); s.show('Port-Mage ability on the stack');
    s.pass();
    const cyc = s.behaviourOf(s.t.cards[lounge].defId)!.faces[0].abilities.findIndex((a: any) => a.kind === 'activated' && a.keyword === 'cycling');
    s.use(lounge, cyc, 1, { pay: ['Island', 'Island', 'Island'], zone: 'hand' }); s.show('Opp cycled');
    s.resolveTop(); s.show('after cycling resolved'); s.resolveTop(); s.show('after the Port-Mage ability'); s.settle(); s.show('after its trigger');
    s.will(/exiled card|choose.*play|Voidwalker/i, "Xander's Lounge", 0);
    const vw = acts('Dauthi Voidwalker')[0];
    s.use('Dauthi Voidwalker', vw.i); s.settle(); s.show('after Voidwalker');
    s.act({ kind: 'play_land', seat: 0, iid: lounge }, "plays Xander's Lounge from exile"); s.replies(); s.settle(); s.show('after playing the Lounge');
    s.note('try to play the Forest from hand too'); s.land('Forest'); s.show('end of line');
  },

  'R1-075': () => {
    const s = new Stage('R1-075', [
      { command: ['Henzie "Toolbox" Torre'], battlefield: ['Swamp', 'Mountain', ...n(4, 'Forest')], hand: ['Rampant Rejuvenator'], library: ['Lab Dragon'] },
      {},
    ]);
    deals(s);
    s.put('Henzie "Toolbox" Torre', 0, {}, { pay: ['Swamp', 'Mountain', 'Forest'] }); s.settle(); s.show('Henzie');
    const rr = s.find('Rampant Rejuvenator');
    s.note(`blitz options: ${JSON.stringify(s.cost(rr, 0, { alt: 'blitz' })?.lines)}`);
    s.put('Rampant Rejuvenator', 0, { alt: 'blitz' }, { pay: ['Forest', 'Forest', 'Forest'] }); s.settle(); s.show('Rejuvenator in');
    s.attack(['Rampant Rejuvenator']); blk(s); dmg(s); s.settle(); s.show('after combat');
    s.will(/order your triggers/i, (q) => (q.kind === 'order_items' ? [...q.items].sort((a, b) => Number(/draw/i.test(a.label)) - Number(/draw/i.test(b.label))).map((i) => i.id) : []));
    s.will(/search/i, ['Forest', 'Forest']);
    end(s); s.show('end step triggers'); s.settle(); s.show('after the death triggers');
  },

  'R1-076': () => {
    const s = new Stage('R1-076', [
      { battlefield: ['Arcades, the Strategist', 'Crystal Barricade', ...n(4, 'Island')], hand: ['Corrupted Shapeshifter'] },
      { battlefield: ['Lab Bear', ...n(3, 'Mountain')], hand: ["Brotherhood's End"] },
    ]);
    deals(s);
    s.will(/Shapeshifter/i, /0\/12/);
    s.will(/block with which/i, [], 1, true);
    s.put('Corrupted Shapeshifter'); s.resolveTop(); s.show('Shapeshifter entered'); s.settle(); s.show('after Arcades');
    s.to('next_turn'); s.show('turn 4');
    s.will(/Brotherhood.*choose|choose.*Brotherhood/i, /damage/i, 1);
    s.put("Brotherhood's End", 1, {}, { pay: ['Mountain', 'Mountain', 'Mountain'] }); s.settle(); s.show('after Brotherhood\'s End');
    for (const iid of s.all('Crystal Barricade').concat(s.all('Corrupted Shapeshifter'), s.all('Arcades, the Strategist'))) s.note(`${s.name(iid)} ${s.chars(iid).power}/${s.chars(iid).toughness} damage ${(s.snap?.overlay as any)?.damage?.[iid] ?? 0}`);
    s.to('next_turn'); s.show('turn 5');
    s.attack(['Corrupted Shapeshifter', 'Crystal Barricade']); s.show('attack'); s.settle(); blk(s); dmg(s); s.settle(); s.show('after combat');
  },

  'R1-077': () => {
    const s = new Stage('R1-077', [
      { battlefield: ['Tyvar the Bellicose', 'Branching Evolution', "Morcant's Loyalist", 'Llanowar Elves'], graveyard: ['Elvish Mystic'] },
      { battlefield: n(3, 'Plains'), hand: ['Stroke of Midnight'] },
    ]);
    s.abilities('Llanowar Elves');
    s.use('Llanowar Elves', 0); s.show('mana made, trigger'); s.settle(); s.show('after the trigger');
    s.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' }, 'goes to beginning_of_combat'); s.replies(); s.show('beginning of combat');
    for (let i = 0; i < 2 && s.snap?.stack.priority !== 1; i++) { if (s.snap?.stack.priority == null) break; s.pass(); }
    s.will(/Stroke of Midnight.*target/i, "Morcant's Loyalist");
    s.will(/Loyalist.*target/i, 'Elvish Mystic');
    s.will(/attack .*with which creatures/i, [], 0, true);
    s.put('Stroke of Midnight', 1, {}, { pay: ['Plains', 'Plains', 'Plains'] }); s.show('Stroke cast');
    s.resolveTop(); s.show('Stroke resolved'); s.settle(); s.show('after the death trigger');
  },

  'R1-078': () => {
    const s = new Stage('R1-078', [
      { battlefield: ['Vorinclex, Monstrous Raider', 'Manglehorn'] },
      { battlefield: n(4, 'Island'), hand: ['Reckoner Bankbuster'] },
    ]);
    s.will(/attack .*with which creatures/i, [], 0, true);
    s.to('next_turn'); s.show('turn 4');
    s.put('Reckoner Bankbuster', 1, {}, { pay: ['Island', 'Island'] }); s.settle(); s.show('Bankbuster');
    s.note('probe: activate it this turn');
    s.use('Reckoner Bankbuster', 1, 1, { pay: ['Island', 'Island'] }); s.settle(); s.show('after the probe');
    s.to('next_turn'); s.show('turn 5');
    s.note('where the table gives priority to somebody on the way, they pass');
    for (let i = 0; i < 8 && s.t.turn < 6; i++) { s.replies(); if (s.snap?.stack.priority != null && !s.snap.stack.items.length && s.t.step !== 'main1') s.pass(); if (s.t.turn < 6) { s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'next_turn' }, 'ends the turn'); s.replies(); } }
    s.show('turn 6');
    s.use('Reckoner Bankbuster', 1, 1, { pay: ['Island', 'Island'] }); s.settle(); s.show('after the draw ability');
  },

  'R1-079': () => {
    const s = new Stage('R1-079', [
      { battlefield: ['Lab Dragon', 'Lab Elf', ...n(3, 'Swamp'), ...n(4, 'Mountain')], hand: ['Overlord of the Balemurk'], library: ['Twinflame Tyrant', 'Overlord of the Boilerbilges', 'Forest', 'Forest'] },
      {}, {}, {},
    ]);
    deals(s);
    s.will(/return a non-Avatar.*\?$/i, true);
    s.will(/Balemurk/i, 'Twinflame Tyrant');
    s.put('Overlord of the Balemurk', 0, { alt: 'impending' }, { pay: ['Swamp', 'Swamp'] }); s.resolveTop(); s.show('Overlord entered'); s.settle(); s.show('after mill');
    s.put('Twinflame Tyrant', 0, {}, { pay: ['Swamp', ...n(4, 'Mountain')] }); s.settle(); s.show('Tyrant');
    s.attack(['Lab Dragon', ['Lab Elf', 2]]); blk(s); dmg(s); s.settle(); s.show('after combat');
    end(s); s.show('end step'); s.settle(); s.show('after end step');
    for (const iid of s.all('Overlord of the Balemurk')) s.note(`Overlord ${JSON.stringify(s.t.cards[iid].counters)} type ${s.chars(iid).typeLine}`);
  },

  'R1-080': () => {
    const s = new Stage('R1-080', [
      { battlefield: ["Innkeeper's Talent", 'Vorinclex, Monstrous Raider', 'Lab Bear', ...n(5, 'Forest')] },
      { battlefield: n(3, 'Plains'), hand: ['Stroke of Midnight'] },
    ]);
    deals(s);
    s.abilities("Innkeeper's Talent");
    const lv = s.behaviourOf(s.t.cards[s.find("Innkeeper's Talent")].defId)!.faces[0].abilities.map((a, i) => ({ a, i })).filter((x) => x.a.kind === 'activated');
    s.use("Innkeeper's Talent", lv[0].i, 0, { pay: ['Forest'] }); s.show('level 2 on the stack'); s.settle(); s.show('level 2');
    s.use("Innkeeper's Talent", lv[1]?.i ?? lv[0].i, 0, { pay: n(4, 'Forest') }); s.settle(); s.show('level 3');
    s.will(/Talent.*target|target.*Talent/i, 'Lab Bear');
    s.will(/order|apply/i, ['Innkeeper']);
    s.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' }, 'goes to beginning_of_combat'); s.replies(); s.show('Talent trigger'); s.settle(); s.show('after the trigger');
    s.note(`step ${s.t.step}`);
    for (let i = 0; i < 2 && s.snap?.stack.priority !== 1; i++) { if (s.snap?.stack.priority == null) break; s.pass(); }
    s.will(/Stroke of Midnight.*target/i, 'Lab Bear');
    s.will(/attack .*with which creatures/i, ['Lab Bear']);
    s.will(/block with which/i, [], 1, true);
    s.note('the attack with Lab Bear alone is declared by answering the question the table asks');
    s.put('Stroke of Midnight', 1, {}, { pay: ['Plains', 'Plains', 'Plains'] }); s.show('Stroke cast, ward'); s.settle(); s.show('after ward');
    if (['beginning_of_combat', 'main1'].includes(s.t.step!)) s.attack(['Lab Bear']);
    dmg(s); s.settle(); s.show('after combat');
  },

  'R1-081': () => {
    const s = new Stage('R1-081', [
      { battlefield: ['Absorbing Man and Titania', ...n(3, 'Mountain')], hand: ["Brotherhood's End"] },
      { battlefield: ['Greenbelt Radical', 'Lab Bear'] },
    ]);
    deals(s);
    s.will(/Brotherhood.*choose|choose.*Brotherhood/i, /damage/i);
    s.will(/block with which/i, [], 1, true);
    s.put("Brotherhood's End"); s.settle(); s.show('after Brotherhood\'s End');
    for (const iid of [...s.all('Absorbing Man and Titania'), ...s.all('Greenbelt Radical', 1)]) s.note(`${s.name(iid)} ${s.chars(iid).power}/${s.chars(iid).toughness} damage ${(s.snap?.overlay as any)?.damage?.[iid] ?? 0}`);
    s.attack(['Absorbing Man and Titania']); s.settle(); blk(s); dmg(s); s.settle(); s.show('after combat');
  },

  'R1-082': () => {
    const s = new Stage('R1-082', [
      { battlefield: [...n(6, 'Forest'), 'Mountain'], hand: ['Spelunking', 'Restless Ridgeline', 'Forest'] },
      {},
    ]);
    s.abilities('Restless Ridgeline');
    s.will(/put a land card from your hand onto the battlefield\?/i, true);
    s.will(/Spelunking/i, 'Restless Ridgeline');
    s.will(/order|apply|which.*first/i, 'Spelunking');
    s.put('Spelunking', 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show('after Spelunking');
    const rr = s.find('Restless Ridgeline', 0, 'battlefield');
    const an = s.behaviourOf(s.t.cards[rr].defId)!.faces[0].abilities.findIndex((a: any) => a.kind === 'activated' && !a.isManaAbility);
    s.use('Restless Ridgeline', an, 0, { pay: ['Mountain', 'Forest', 'Forest', 'Forest'] }); s.settle(); s.show('animated');
    s.land('Forest'); s.show('Forest played');
    const c = s.chars(rr); s.note(`Ridgeline: ${c.typeLine} ${c.power}/${c.toughness} ${JSON.stringify(c.colors)} ${JSON.stringify(c.keywords)}`);
    s.attack(['Restless Ridgeline']); s.show('after trying to attack');
    s.note('try to tap it for mana'); s.use('Restless Ridgeline', 1, 0, { color: 'G' }); s.show('end of line');
  },
});
