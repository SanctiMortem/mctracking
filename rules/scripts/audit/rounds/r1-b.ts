import { Stage, play } from '../stage';
import { altCosts } from '../../../engine/altCosts';
import { parseCost } from '../../../engine/mana';
import { autoPayment } from '../../../engine/manaSources';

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
const hand = (s: Stage, seat = 0) => s.note(`${s.t.players[seat].name} hand: ${s.t.players[seat].zones.hand.map((i) => s.name(i)).join(', ') || 'empty'}`);
const chars = (s: Stage, iid: string) => s.note(`${s.name(iid)} chars: ${JSON.stringify(s.chars(iid))}`);
const mana = (s: Stage, when: string) => s.note(`unspent mana ${when}: pool ${JSON.stringify(s.snap?.pool?.['0'] ?? {})}; tied ${JSON.stringify(Object.entries((s.snap?.tied?.['0'] ?? []).reduce((m: Record<string, number>, x) => { const k = JSON.stringify(x, (key, v) => (['id', 'source', 'amount', 'turn'].includes(key) ? undefined : v)); m[k] = (m[k] ?? 0) + ((x as { amount?: number }).amount ?? 1); return m; }, {})))}`);
const offered = (s: Stage, name: string, seat: 0 | 1 = 0) => s.note(`alternative costs offered for ${name}: ${JSON.stringify(altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, seat, s.findAny(name, seat)).map((a) => a.label))}`);

play({
  'R1-028': () => {
    const s = new Stage('R1-028', [{ battlefield: ['Yarus, Roar of the Old Gods', 'Panoptic Projektor', 'Forest'], hand: ['Nervous Gardener'] }, { battlefield: ['Lab Dragon'] }, {}]);
    s.will(/search|land|forest/i, ['Forest'], 0, true);
    s.use('Panoptic Projektor', 0); s.settle();
    const g = s.find('Nervous Gardener', 0, 'hand');
    s.note(`cost of face down cast: ${JSON.stringify(s.cost(g, 0, { faceDown: 'disguise' })?.lines)}`);
    s.put('Nervous Gardener', 0, { faceDown: 'disguise' }); s.settle(); s.show('after it resolved'); chars(s, g);
    s.will(/block with which/i, ['Lab Dragon'], 1);
    s.attack([g]); s.block([['Lab Dragon', g]]); s.show('blocked'); step(s, 'combat_damage'); s.show('after damage, triggers');
    s.resolveTop(); s.show('after the first trigger resolved'); if (s.zoneOf(g) === 'battlefield') chars(s, g);
    s.resolveTop(); s.show('after the second'); s.settle(); s.show('end'); hand(s);
  },
  'R1-029': () => {
    const s = new Stage('R1-029', [{ battlefield: ['Silverback Elder', 'Necklace of Girion', 'Lab Bear', ...Array(7).fill('Forest')], hand: ['Craterhoof Behemoth'] }, {}]);
    s.will(/order your triggers/i, ['Necklace', 'Elder'], 0, true);
    s.will(/choose 1 for Silverback/i, /five/i);
    s.will(/Necklace/i, ['Lab Bear'], 0, true);
    s.will(/Silverback Elder/i, ['Forest'], 0, true);
    s.put('Craterhoof Behemoth', 0, {}, { pay: [...Array(7).fill('Forest'), 'Necklace of Girion'] }); s.show('both triggers on the stack');
    s.resolveTop(); s.show("after the Elder's trigger");
    s.settle(); s.show('everything resolved');
    s.attack(['Craterhoof Behemoth', 'Silverback Elder', 'Lab Bear']); s.show('after combat');
  },
  'R1-030': () => {
    const s = new Stage('R1-030', [{ battlefield: ['Balefire Dragon', 'Anzrag, the Quake-Mole'] }, { battlefield: ['Lab Bear', 'Lab Dragon'] }, { battlefield: ['Lab Bear'] }, {}]);
    s.will(/block with which/i, ['Lab Bear'], 1); s.will(/block with which/i, [], 1); s.will(/block with which/i, [], 2, true); s.will(/block with which/i, [], 3, true);
    s.to('beginning_of_combat');
    s.attack(['Balefire Dragon', 'Anzrag, the Quake-Mole']); s.block([['Lab Bear', 'Anzrag, the Quake-Mole']]); s.show("blocked, Anzrag's trigger");
    one(s); s.show("Anzrag's trigger resolved, before damage");
    step(s, 'combat_damage'); s.show("damage, Balefire's trigger");
    one(s); s.show("Balefire resolved");
    s.attack([['Balefire Dragon', 2], ['Anzrag, the Quake-Mole', 3]]); s.show('second attack declared');
    step(s, 'combat_damage'); s.show('second combat damage'); s.settle(); s.show('second combat done');
  },
  'R1-031': () => {
    const s = new Stage('R1-031', [{ battlefield: ['Scion of the Ur-Dragon', 'Swamp', 'Swamp', 'Swamp', 'Swamp'], hand: Array(7).fill('Forest'), library: ['Moltensteel Dragon', 'Ancient Silver Dragon'] }, {}, {}]);
    const scion = s.find('Scion of the Ur-Dragon', 0, 'battlefield');
    s.t = { ...s.t, cards: { ...s.t.cards, [scion]: { ...s.t.cards[scion], commander: true } } }; s.note('setup: Scion marked as the commander');
    s.will(/d20/i, 1);
    s.will(/pay 2 life/i, true, 0, true);
    s.attack([scion]); s.act({ kind: 'advance', seat: 0, until: 'declare_blockers', blockers: [] }, 'no blocks');
    s.use(scion, 1, 0, { pay: ['Swamp', 'Swamp'] }); s.use(scion, 1, 0, { pay: ['Swamp', 'Swamp'] }); s.show('both activations on the stack');
    s.will(/search|Scion|Dragon/i, ['Moltensteel Dragon']);
    s.resolveTop(); s.show('top activation resolved'); chars(s, scion); s.abilities(scion);
    s.use(scion, 1, 0, { pay: [] }); s.use(scion, 1, 0, { pay: [] }); s.show('two pumps on the stack');
    s.resolveTop(); s.resolveTop(); s.show('pumps resolved'); chars(s, scion);
    s.will(/search|Scion|Dragon/i, ['Ancient Silver Dragon']);
    s.resolveTop(); s.show('second copy'); chars(s, scion);
    step(s, 'combat_damage'); s.show('damage'); s.settle(); s.show('die trigger resolved'); hand(s);
    s.note(`commander damage: ${JSON.stringify((s.t.players[1] as never as { commanderDamage?: unknown }).commanderDamage)}`);
    s.to('next_turn'); s.show("next turn"); hand(s); chars(s, scion);
  },
  'R1-032': () => {
    const s = new Stage('R1-032', [{ battlefield: ['Brokers Ascendancy', 'Ojer Axonil, Deepest Might', 'Heliod, Sun-Crowned', 'Reckless Fireweaver', ...Array(5).fill('Plains')], hand: ['Sol Ring', 'Arcane Signet'] }, {}, {}, {}]);
    s.will(/Heliod/i, ['Reckless Fireweaver']); s.will(/Heliod/i, ['Ojer Axonil, Deepest Might']); s.will(/Heliod/i, ['Heliod, Sun-Crowned']);
    s.use('Heliod, Sun-Crowned', 3); s.settle(); chars(s, s.find('Reckless Fireweaver'));
    s.put('Sol Ring', 0, {}, { pay: ['Plains'] }); s.settle(); s.show('after Sol Ring');
    s.put('Arcane Signet', 0, {}, { pay: ['Plains', 'Plains'] }); s.settle(); s.show('after Signet'); chars(s, s.find('Heliod, Sun-Crowned'));
    s.to('end'); s.show('end step trigger'); s.settle(); s.show('end');
  },
  'R1-033': () => {
    const s = new Stage('R1-033', [{ battlefield: ['Kitt Kanto, Mayhem Diva', 'Lab Bear', 'Lab Elf', 'Lab Dragon', ...Array(8).fill('Plains')], hand: ["Dollmaker's Shop // Porcelain Gallery"] }, {}]);
    s.put("Dollmaker's Shop // Porcelain Gallery", 0, { half: 0 }); s.settle(); s.show('Shop resolved');
    const room = s.find("Dollmaker's Shop // Porcelain Gallery", 0, 'battlefield');
    s.act({ kind: 'unlock', seat: 0, iid: room, door: 1, pay: { sources: s.sources(Array(6).fill('Plains'), 0) } as never }, 'unlocks Porcelain Gallery'); s.replies(); s.show('unlocked');
    s.will(/Kitt/i, true); s.will(/tap/i, ['Lab Bear', 'Lab Elf']); s.will(/choose a target for Kitt/i, ['Lab Dragon'], 0, true);
    step(s, 'beginning_of_combat'); s.show('Kitt trigger');
    for (let i = 0; i < 30 && !s.snap?.stuck && !/attack Opp with which/i.test(s.question?.text ?? ''); i++) { if (s.snap?.pending) s.reply(); else if (s.snap?.stack.priority != null) s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass'); else break; }
    s.show('after Kitt, attackers asked'); chars(s, s.find('Lab Dragon'));
    s.note('trying to attack with Kitt alone'); s.reply(['Kitt Kanto, Mayhem Diva']);
    if (/attack Opp with which/i.test(s.question?.text ?? '')) s.reply(['Lab Dragon', 'Kitt Kanto, Mayhem Diva']); else s.note('the attack question is no longer open after Kitt alone');
    s.show('attack, Shop trigger');
    one(s); s.show('Shop resolved');
    s.replies(); s.show('after combat');
  },
  'R1-034': () => {
    const s = new Stage('R1-034', [{ battlefield: ['Keeper of Fables', 'Mirri, Weatherlight Duelist', 'Lab Bear', 'Lab Elf'] }, { battlefield: ['Lab Dragon'] }]);
    s.will(/block with which/i, ['Lab Dragon'], 1); s.will(/blocks which attacker/i, /Keeper/, 1);
    s.attack(['Keeper of Fables', 'Mirri, Weatherlight Duelist', 'Lab Bear', 'Lab Elf']); s.show("Mirri's trigger");
    one(s); s.reply(); s.reply(); s.show('blocks declared'); s.reply(); s.show('first strike damage dealt'); hand(s);
    one(s); s.show('after first Keeper trigger'); hand(s);
    s.reply(); s.show('regular damage dealt'); hand(s);
    one(s); s.show('after second Keeper trigger'); hand(s);
  },
  'R1-035': () => {
    const s = new Stage('R1-035', [{ battlefield: ['Ilharg, the Raze-Boar'], hand: ['Etali, Primal Conqueror'], library: ['Forest', 'Swords to Plowshares'] }, { battlefield: ['Lab Dragon'], library: ['Forest', 'Beast Whisperer'] }]);
    s.will(/block with which/i, [], 1, true);
    s.will(/target.*Swords|Swords.*target/i, ['Lab Dragon']);
    s.attack(['Ilharg, the Raze-Boar']); s.show("Ilharg's trigger");
    s.will(/Ilharg/i, ['Etali, Primal Conqueror']);
    s.note('CHANGED: the line casts Beast Whisperer first, then Swords; the engine asks about Swords first, so both are accepted in the order offered (R1-035b tries declining Swords first)');
    s.will(/cast Swords/i, true); s.will(/cast Beast Whisperer/i, true);
    one(s); s.show('after Ilharg');
    one(s); s.show('after Etali');
    one(s); s.show('one spell resolved');
    one(s); s.show('both spells resolved');
    s.replies(); step(s, 'combat_damage'); s.show('combat damage');
    step(s, 'end'); s.show('end step'); s.settle(); s.show('end step resolved'); hand(s);
  },
  'R1-035b': () => {
    const s = new Stage('R1-035b', [{ battlefield: ['Ilharg, the Raze-Boar'], hand: ['Etali, Primal Conqueror'], library: ['Forest', 'Swords to Plowshares'] }, { battlefield: ['Lab Dragon'], library: ['Forest', 'Beast Whisperer'] }]);
    s.note('order probe: decline Swords when offered first, then see whether it is offered again after Beast Whisperer is cast');
    s.will(/block with which/i, [], 1, true); s.will(/Ilharg/i, ['Etali, Primal Conqueror']);
    s.will(/cast Swords/i, false); s.will(/cast Beast Whisperer/i, true); s.will(/cast Swords/i, true); s.will(/target for Swords/i, ['Lab Dragon']);
    s.attack(['Ilharg, the Raze-Boar']); one(s); one(s); s.show('after Etali'); one(s); s.show('after Whisperer'); 
  },
  'R1-036': () => {
    const s = new Stage('R1-036', [{ battlefield: ['Beast Whisperer', ...Array(9).fill('Forest')], hand: ['Thickest in the Thicket', 'Slippery Bogbonder'] }, { battlefield: ['Lab Dragon'] }]);
    s.will(/target for Thickest/i, ['Beast Whisperer']); s.will(/target for Slippery/i, ['Slippery Bogbonder']); s.will(/move|how many/i, 2, 0, true);
    s.put('Thickest in the Thicket', 0, {}, { pay: Array(5).fill('Forest') }); s.settle(); s.show('Thickest entered'); hand(s);
    step(s, 'end'); s.show("end step, Thickest's draw trigger");
    s.put('Slippery Bogbonder', 0, {}, { pay: Array(4).fill('Forest') }); s.show('Bogbonder cast in response'); hand(s);
    one(s); s.show("after Beast Whisperer's draw"); hand(s);
    one(s); s.show('after Bogbonder resolved'); 
    one(s); s.show('after its enter trigger'); hand(s);
    one(s); s.show("after Thickest's draw"); hand(s);
  },
  'R1-037': () => {
    const s = new Stage('R1-037', [{ battlefield: ['Simic Signet', 'Lab Bear', ...Array(5).fill('Mountain')], hand: ['Dragonback Assault', 'Bala Ged Recovery // Bala Ged Sanctuary', 'Forest'] }, { battlefield: ['Lab Bear', 'Lab Dragon'] }]);
    s.use('Simic Signet', 0, 0, { pay: ['Mountain'] }); s.show('Signet used');
    s.put('Dragonback Assault', 0, {}, { pay: Array(4).fill('Mountain') }); s.settle(); s.show('Assault and its trigger resolved');
    s.land('Bala Ged Recovery // Bala Ged Sanctuary', 0, 1); s.show('land played, landfall'); s.settle(); s.show('landfall resolved');
    const sanct = s.all('Bala Ged Recovery // Bala Ged Sanctuary')[0];
    if (sanct) s.use(sanct, 1, 0, { face: 1, pay: 'self' }); else s.note('no Sanctuary on the battlefield');
    s.land('Forest'); s.show('end');
  },
  'R1-038': () => {
    const s = new Stage('R1-038', [{ battlefield: ['Enduring Curiosity', 'Lab Bear', 'Plains', 'Island', 'Island'], graveyard: ['Dorothea, Vengeful Victim'] }, { battlefield: ['Lab Dragon'] }]);
    s.will(/Dorothea/i, ['Lab Bear']);
    offered(s, 'Dorothea, Vengeful Victim');
    s.put('Dorothea, Vengeful Victim', 0, { alt: 'disturb' }, { from: 'graveyard', pay: ['Plains', 'Island', 'Island'] }); s.settle(); s.show('Aura resolved');
    s.will(/block with which/i, ['Lab Dragon'], 1); s.will(/blocks which attacker/i, /Curiosity/, 1);
    s.attack(['Lab Bear', 'Enduring Curiosity']); s.show("attack, Bear's trigger");
    one(s); s.show('Spirit made');
    s.replies(); step(s, 'combat_damage'); s.show('damage'); s.settle(); s.show('triggers resolved'); hand(s);
    s.show('main phase 2'); hand(s);
    const c = s.all('Enduring Curiosity')[0]; if (c) chars(s, c);
  },
  'R1-039': () => {
    const s = new Stage('R1-039', [{ battlefield: ['Toph, Hardheaded Teacher', 'Bumi, Unleashed', 'Lab Bear', ...Array(4).fill('Forest')], hand: ['Earthbending Lesson'] }, {}]);
    const A = s.all('Forest')[0];
    s.will(/Earthbending Lesson|Toph/i, [A], 0, true);
    s.put('Earthbending Lesson', 0, {}, { pay: Array(4).fill('Forest') }); s.show('Lesson and trigger on the stack');
    one(s); s.show("after Toph's trigger");
    one(s); s.show('after the Lesson'); chars(s, A);
    s.attack(['Bumi, Unleashed']); s.show("attack, Bumi's trigger (if before damage)");
    one(s); s.show("after Bumi's trigger, next combat's attack");
    s.note('trying to attack with Lab Bear in the next combat');
    s.reply({ raw: [s.find('Lab Bear', 0, 'battlefield')] }); s.show('after trying Lab Bear');
    s.note('attacking with Forest A alone');
    if (/which creatures/i.test(s.question?.text ?? '')) s.reply([A]); else s.attack([A]);
    s.show('after the additional combat');
  },
  'R1-040': () => {
    const s = new Stage('R1-040', [{ battlefield: ['Ozai, the Phoenix King', 'Avatar Roku, Firebender', 'Swamp', 'Swamp'], hand: ['The Rise of Sozin // Fire Lord Sozin'] }, { battlefield: ['Lab Bear'] }]);
    const o = s.find('Ozai, the Phoenix King', 0, 'battlefield');
    s.t = { ...s.t, cards: { ...s.t.cards, [o]: { ...s.t.cards[o], commander: true } } }; s.note('setup: Ozai marked as the commander');
    s.will(/order your triggers/i, ['Ozai', 'Avatar Roku']);
    s.attack(['Ozai, the Phoenix King', 'Avatar Roku, Firebender']); s.show('attack triggers');
    one(s); one(s); s.show('both triggers resolved'); chars(s, o); mana(s, 'after both triggers');
    s.note('Opp tries to block Ozai with Lab Bear');
    s.block([['Lab Bear', 'Ozai, the Phoenix King']]); s.show('after the block attempt');
    if (/block with which/i.test(s.question?.text ?? '')) s.reply([]); else if (s.t.step !== 'combat_damage' && s.t.step !== 'declare_blockers') s.block([]);
    s.to('main2'); s.show('main phase 2'); mana(s, 'in main phase 2');
    s.put('The Rise of Sozin // Fire Lord Sozin', 0, {}, { pay: ['Swamp', 'Swamp'] }); s.show('Saga cast'); mana(s, 'after casting the Saga'); s.settle(); s.show('chapter I resolved'); chars(s, o);
    s.to('end'); s.show('end step'); mana(s, 'in the end step');
  },
  'R1-041': () => {
    const s = new Stage('R1-041', [{ battlefield: ['Icetill Explorer'], hand: ['Forest'], graveyard: ['Evolving Wilds'] }, {}, {}]);
    s.will(/search/i, ['Forest'], 0, true);
    for (const turn of [1, 2]) {
      s.land('Evolving Wilds'); s.settle(); s.show(`Wilds played from the graveyard, time ${turn}`);
      s.use('Evolving Wilds', 0); s.settle(); s.show(`Wilds used, time ${turn}`);
    }
    s.note('trying a third land from the hand'); s.land('Forest');
    s.note('trying a third land from the graveyard');
    const g = s.t.players[0].zones.graveyard.find((i) => s.name(i) === 'Forest');
    if (g) s.act({ kind: 'play_land', seat: 0, iid: g }, 'plays Forest from the graveyard'); else s.note('no Forest in the graveyard');
    s.show('end');
  },
  'R1-042': () => {
    const s = new Stage('R1-042', [{ battlefield: ['Ilharg, the Raze-Boar', 'The World Tree', ...Array(5).fill('Forest')], hand: ['Beast Whisperer', 'Otawara, Soaring City'] }, { battlefield: ['Keeper of Fables'] }]);
    s.will(/Ilharg.*creature card/i, ['Beast Whisperer']); s.will(/block with which/i, ['Keeper of Fables'], 1); s.will(/blocks which attacker/i, /Ilharg/, 1);
    s.will(/target for Otawara/i, ['Keeper of Fables']);
    s.attack(['Ilharg, the Raze-Boar']); one(s); s.block([['Keeper of Fables', 'Ilharg, the Raze-Boar']]); s.show('blocked, declare blockers step');
    const ot = s.find('Otawara, Soaring City', 0, 'hand');
    const got = autoPayment({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 0, parseCost('{2}{U}'), { pool: s.snap!.pool?.['0'], tied: s.snap!.tied?.['0'] });
    s.note(`the pay sheet proposes for {2}{U}: ${got ? got.map((g) => `${s.name(g.iid)} #${g.index} ${(g as { color?: string }).color ?? ''}`).join(', ') : 'nothing'}`);
    s.act({ kind: 'activate', seat: 0, iid: ot, index: 1, pay: { sources: (got ?? []) as never } }, 'activates Otawara channel from hand'); s.reply(); s.show('channel on the stack');
    one(s); s.show('channel resolved');
    if (/damage/i.test(s.question?.text ?? '')) { s.reply(); } else step(s, 'combat_damage');
    s.show('combat damage'); s.to('end'); s.show('end step'); s.settle(); s.show('end step resolved'); hand(s); hand(s, 1);
  },
  'R1-043': () => {
    const s = new Stage('R1-043', [{ battlefield: ['Atla Palani, Nest Tender', "Ashnod's Altar", 'Forest', 'Forest'], library: ['Forest', 'Vaultborn Tyrant'] }, {}, {}, {}]);
    s.use('Atla Palani, Nest Tender', 0, 0, { pay: ['Forest', 'Forest'] }); s.settle(); s.show('Egg made');
    const altar = s.find("Ashnod's Altar", 0, 'battlefield');
    s.will(/sacrifice/i, ['Egg']);
    s.use(altar, 0, 0, { pay: 'self' }); s.show('Egg sacrificed'); one(s); s.show("after Atla's trigger"); one(s); s.show("after the Tyrant's trigger"); hand(s);
    s.will(/sacrifice/i, ['Vaultborn Tyrant']);
    s.use(altar, 0, 0, { pay: 'self' }); s.show('Tyrant sacrificed'); one(s); s.show('after its death trigger'); one(s); s.show("after the token's enter trigger"); hand(s);
    s.will(/sacrifice/i, ['Vaultborn Tyrant']);
    s.use(altar, 0, 0, { pay: 'self' }); s.settle(); s.show('token sacrificed'); hand(s); mana(s, 'at the end');
  },
  'R1-044': () => {
    const s = new Stage('R1-044', [{ battlefield: ['Voja, Jaws of the Conclave', 'Cemetery Prowler', 'Pyreheart Wolf', 'Lab Elf', 'Forest', 'Forest', 'Forest'], hand: ['Beast Whisperer'] }, { battlefield: ['Lab Bear', 'Lab Dragon'], graveyard: ['Coiling Oracle'] }]);
    s.will(/order your triggers/i, ['Voja', 'Cemetery Prowler', 'Pyreheart Wolf']);
    s.will(/Cemetery Prowler.*(exile|target|graveyard|card)/i, ['Coiling Oracle'], 0, true);
    s.attack(['Voja, Jaws of the Conclave', 'Cemetery Prowler', 'Pyreheart Wolf']); s.show('attack triggers');
    for (let i = 0; i < 3 && s.snap?.stack.items.length; i++) { one(s); s.show(`after trigger ${i + 1}`); }
    hand(s); s.note(`Opp exile: ${s.t.players[1].zones.exile.map((i) => s.name(i)).join(', ')}`);
    s.note('Opp tries to block Voja with Lab Dragon alone');
    s.will(/divide Pyreheart/i, (q) => (q.kind === 'divide' ? q.parts.map((p) => (/Lab Bear/.test(p.label) ? 2 : 0)) : 0) as never);
    s.reply(['Lab Dragon']); if (/which attacker/i.test(s.question?.text ?? '')) s.reply(/Voja/);
    s.show('after the single block attempt');
    s.note('Opp blocks Pyreheart Wolf with both');
    s.reply(['Lab Bear', 'Lab Dragon']);
    for (let i = 0; i < 2 && /which attacker/i.test(s.question?.text ?? ''); i++) s.reply(/Pyreheart/);
    s.show('double block'); s.replies(); if (s.t.step === 'declare_blockers') step(s, 'combat_damage'); s.settle(); s.show('damage');
    s.to('main2'); s.show('main 2');
    s.put('Beast Whisperer', 0, {}, { pay: ['Forest', 'Forest', 'Forest'] }); s.settle(); s.show('Whisperer cast'); hand(s);
  },
  'R1-045': () => {
    const s = new Stage('R1-045', [{ battlefield: ['Ingris Stingerquill', 'Tomik, Izzet Sparkmage', 'Master of Barbs'] }, {}]);
    const ing = s.find('Ingris Stingerquill', 0, 'battlefield');
    s.t = { ...s.t, cards: { ...s.t.cards, [ing]: { ...s.t.cards[ing], commander: true } } }; s.note('setup: Ingris marked as the commander');
    s.will(/order your triggers/i, (q) => (q.kind === 'order_items' ? q.items.map((i) => i.id) : []) as never, 0, true);
    s.attack(['Ingris Stingerquill', 'Tomik, Izzet Sparkmage', 'Master of Barbs']); s.show('attack triggers');
    for (let i = 0; i < 8 && s.snap?.stack.items.length && !s.snap.pending; i++) { one(s); s.show(`after trigger ${i + 1}`); }
    s.replies(); s.to('main2'); s.show('after combat');
    s.note(`commander damage on Opp: ${JSON.stringify((s.t.players[1] as never as { commanderDamage?: unknown }).commanderDamage)}`);
  },
  'R1-046': () => {
    const s = new Stage('R1-046', [{ battlefield: ['Vihaan, Goldwaker', 'Pitiless Plunderer', 'Mountain', 'Swamp', 'Swamp', 'Fountainport'], hand: ['Strike It Rich'] }, {}]);
    s.put('Strike It Rich', 0, {}, { pay: ['Mountain'] }); s.settle(); s.show('Treasure A');
    const a = s.all('Treasure')[0];
    s.will(/Vihaan/i, true);
    step(s, 'beginning_of_combat'); s.show("Vihaan's trigger"); one(s); s.show('after Vihaan'); if (a) chars(s, a);
    s.will(/sacrifice/i, ['Treasure']);
    s.use('Fountainport', 1, 0, { pay: ['Swamp', 'Swamp'] }); s.show('Fountainport ability activated'); 
    one(s); s.show('top of the stack resolved'); hand(s); one(s); s.show('next resolved'); hand(s); s.settle();
    const b = s.all('Treasure')[0];
    if (b) { chars(s, b); s.abilities(b); s.will(/colou?r/i, /black|\{B\}|^B$/i); s.use(b, 0, 0, { pay: 'self', color: 'B' }); s.settle(); s.show('Treasure B sacrificed'); mana(s, 'after'); } else s.note('no Treasure B');
  },
  'R1-047': () => {
    const s = new Stage('R1-047', [{ battlefield: ['Mountain', 'Mountain', 'Mountain'], hand: ['Ragavan, Nimble Pilferer'] }, { library: ['Reckless Fireweaver'] }]);
    s.will(/block with which/i, [], 1, true);
    offered(s, 'Ragavan, Nimble Pilferer');
    s.put('Ragavan, Nimble Pilferer', 0, { alt: 'dash' }, { pay: ['Mountain', 'Mountain'] }); s.settle(); s.show('dashed'); chars(s, s.find('Ragavan, Nimble Pilferer', 0, 'battlefield'));
    s.attack(['Ragavan, Nimble Pilferer']); step(s, 'combat_damage'); s.show("damage, Ragavan's trigger");
    s.act({ kind: 'hold', seat: 0 }, 'holds priority (stop after this resolves)');
    one(s); s.show('trigger resolved');
    const f = s.t.players[1].zones.exile.find((i) => s.name(i) === 'Reckless Fireweaver');
    if (!f) { s.note('Fireweaver is not in exile'); return; }
    s.note(`trying to cast it now (step ${s.t.step})`);
    const early = s.t.step !== 'main2' && s.t.step !== 'main1';
    s.put(f, 0, {}, { pay: ['Mountain', 'Treasure:R'] }); s.show('after the attempt');
    if (early && !s.snap?.stack.items.length) { s.to('main2'); s.put(f, 0, {}, { pay: ['Mountain', 'Treasure:R'] }); }
    s.settle(); s.show('cast'); s.note(`Fireweaver controller ${s.t.cards[f].controller}, owner ${s.t.cards[f].owner}`);
    s.to('end'); s.show('end step'); s.settle(); s.show('end step resolved'); hand(s);
  },
  'R1-048': () => {
    const s = new Stage('R1-048', [{ battlefield: ['Tannuk, Memorial Ensign', 'Forest', 'Forest', 'Forest'], hand: ['Evolving Wilds', 'Toph, the Blind Bandit'] }, {}]);
    s.land('Evolving Wilds'); s.settle(); s.show('Wilds played');
    s.will(/target for Toph/i, ['Evolving Wilds']); s.will(/search/i, ['Forest']);
    s.put('Toph, the Blind Bandit', 0, {}, { pay: ['Forest', 'Forest', 'Forest'] }); s.settle(); s.show('Toph in, earthbend done');
    const w = s.find('Evolving Wilds', 0, 'battlefield'); chars(s, w); chars(s, s.find('Toph, the Blind Bandit', 0, 'battlefield'));
    s.use(w, 0); s.show('Wilds activated');
    for (let i = 0; i < 6 && s.snap?.stack.items.length; i++) { one(s); s.show(`after resolution ${i + 1}`); hand(s); }
    s.replies(); s.show('end'); chars(s, s.find('Toph, the Blind Bandit', 0, 'battlefield'));
  },
  'R1-049': () => {
    const s = new Stage('R1-049', [{ battlefield: ['Arcades, the Strategist', 'Meekstone', 'Lab Dragon', 'Island', ...Array(4).fill('Forest')], hand: ['Mnemonic Wall'], graveyard: ['Swords to Plowshares'] }, {}]);
    s.will(/order your triggers/i, ['draw 1 card', 'return target']); s.will(/Mnemonic Wall.*(\?|return)/i, true); s.will(/target for Mnemonic/i, ['Swords to Plowshares']);
    s.put('Mnemonic Wall', 0, {}, { pay: ['Island', ...Array(4).fill('Forest')] }); s.settle(); s.show('Wall in'); hand(s);
    s.attack(['Lab Dragon']); s.to('main2'); s.show('turn 3 after combat');
    s.to('next_turn'); s.show("Opp's turn 4"); s.to('next_turn'); s.show('turn 5');
    s.attack(['Mnemonic Wall']); s.to('main2'); s.show('turn 5 after combat');
    s.to('next_turn'); s.to('next_turn'); s.show('turn 7'); chars(s, s.find('Mnemonic Wall', 0, 'battlefield'));
  },
  'R1-050': () => {
    const s = new Stage('R1-050', [{ battlefield: ['Avatar Kyoshi, Earthbender', 'Bumi, Eclectic Earthbender', 'Forest', 'Forest'], hand: ['Sol Ring'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }]);
    const [A] = s.all('Forest'); const k = s.find('Avatar Kyoshi, Earthbender', 0, 'battlefield'), b = s.find('Bumi, Eclectic Earthbender', 0, 'battlefield');
    s.put('Sol Ring', 0, {}, { pay: ['Forest'] }); s.settle();
    s.will(/target for Avatar Kyoshi/i, [A]);
    step(s, 'beginning_of_combat'); s.show("Kyoshi's trigger"); one(s); s.show('earthbent'); chars(s, A);
    s.attack([k, b, A]); s.show("attack, Bumi's trigger");
    s.act({ kind: 'hold', seat: 1 }, 'asks to hold priority (Opp wants to respond)');
    one(s); s.show('after Bumi'); chars(s, A);
    if (s.snap?.stack.priority === 0) s.pass();
    s.note(`Opp's window: step ${s.t.step}, priority ${s.snap?.stack.priority}`);
    s.note('Opp tries to target Kyoshi with Swords');
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'], hold: true }); s.reply({ raw: [k] }); s.note('Opp casts it on Forest A instead');
    if (/target for Swords/i.test(s.question?.text ?? '')) s.reply([A]); else { s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'], hold: true }); s.reply([A]); }
    s.show('Swords on the stack'); one(s); s.show('Swords resolved'); one(s); s.show('return trigger resolved');
    if (s.t.step === 'declare_blockers' || s.t.step === 'declare_attackers') s.to('main2'); s.show('after damage');
  },
  'R1-051': () => {
    const s = new Stage('R1-051', [{ battlefield: ['Szarel, Genesis Shepherd', 'Sylvan Safekeeper', 'Lab Bear', ...Array(5).fill('Forest')], hand: ['Scapeshift'] }, {}, {}, {}]);
    s.will(/sacrifice/i, (q) => (q.kind === 'choose_objects' ? q.among.filter((i) => s.t.cards[i].tapped).slice(0, 3) : q.kind === 'number' ? 3 : true) as never);
    s.will(/search/i, ['Forest', 'Forest', 'Forest']);
    s.will(/order your triggers/i, (q) => (q.kind === 'order_items' ? q.items.map((i) => i.id) : []) as never, 0, true);
    s.will(/target for Szarel/i, ['Sylvan Safekeeper'], 0, true);
    s.put('Scapeshift', 0, {}, { pay: Array(4).fill('Forest') }); s.show('Scapeshift on the stack'); one(s); s.show('Scapeshift resolved'); s.settle(); s.show('Szarel triggers resolved');
    s.rules = [];
    s.will(/sacrifice/i, ['Forest']); s.will(/target for Sylvan/i, ['Lab Bear']); s.will(/target for Szarel/i, ['Lab Bear']);
    s.use('Sylvan Safekeeper', 0); s.show('Safekeeper activated'); one(s); s.show('top resolved'); chars(s, s.find('Lab Bear', 0, 'battlefield')); one(s); s.show('next resolved'); chars(s, s.find('Lab Bear', 0, 'battlefield'));
    const g = s.t.players[0].zones.graveyard.find((i) => s.name(i) === 'Forest');
    if (g) s.act({ kind: 'play_land', seat: 0, iid: g }, 'plays Forest from the graveyard'); else s.note('no Forest in the graveyard');
    s.replies(); s.show('after the land'); s.settle(); s.show('end');
  },
  'R1-052': () => {
    const s = new Stage('R1-052', [{ battlefield: ['Champion of Lambholt', 'Shadowspear', 'Lab Bear', ...Array(6).fill('Forest')], hand: ['Beast Whisperer'] }, { battlefield: ['Lab Bear', 'Slippery Bogbonder'] }]);
    s.put('Beast Whisperer', 0, {}, { pay: Array(4).fill('Forest') }); s.settle(); s.show('Whisperer in');
    s.will(/target for Shadowspear/i, ['Champion of Lambholt']);
    s.use('Shadowspear', 3, 0, { pay: ['Forest', 'Forest'] }); s.settle(); s.show('equipped'); const c = s.find('Champion of Lambholt', 0, 'battlefield'); chars(s, c);
    const lb = s.find('Lab Bear', 0, 'battlefield'), ob = s.find('Lab Bear', 1, 'battlefield');
    s.attack([c, lb]); s.show('attack'); s.settle();
    s.note("Opp tries to block Your Lab Bear with its Lab Bear"); s.block([[ob, lb]]); s.show('after the attempt');
    s.note('Opp blocks it with Slippery Bogbonder'); s.block([['Slippery Bogbonder', lb]]); s.show('blocked');
    step(s, 'combat_damage'); s.settle(); s.show('after damage');
  },
  'R1-053': () => {
    const s = new Stage('R1-053', [{ battlefield: ['Mahadi, Emporium Master', 'Reckless Fireweaver', 'Lab Bear', 'Lab Elf', 'Plains'], hand: ['Swords to Plowshares'] }, { battlefield: ['Lab Bear', 'Lab Dragon'] }]);
    const lb = s.find('Lab Bear', 0, 'battlefield'), ob = s.find('Lab Bear', 1, 'battlefield');
    s.attack([lb, 'Lab Elf']); s.block([[ob, lb], ['Lab Dragon', 'Lab Elf']]); s.show('blocked'); s.to('main2'); s.show('after combat');
    s.will(/target for Swords/i, ['Lab Dragon']);
    s.put('Swords to Plowshares', 0, {}, { pay: ['Plains'] }); s.settle(); s.show('Swords resolved');
    s.to('end'); s.show('end step, triggers'); s.settle(); s.show('end');
  },
  'R1-054': () => {
    const s = new Stage('R1-054', [{ battlefield: ['Glint-Horn Buccaneer', ...Array(4).fill('Island'), 'Mountain', 'Mountain'], hand: ['Seasoned Cryomancer', 'Prismari Command', 'Simic Signet'] }, { battlefield: ['Lab Dragon'] }, {}, {}]);
    s.will(/order your triggers/i, (q) => (q.kind === 'order_items' ? q.items.map((i) => i.id) : []) as never, 0, true);
    s.will(/discard/i, ['Simic Signet', 'Forest']); s.will(/target for Seasoned/i, ['Lab Dragon']);
    s.put('Seasoned Cryomancer', 0, {}, { pay: ['Island', 'Island', 'Island'] }); one(s); s.show('Cryomancer on the battlefield'); one(s); s.show('enter trigger resolved'); hand(s); s.settle(); s.show('all resolved');
    s.will(/choose 2|Prismari.*mode/i, { modes: [0, 1] }); s.will(/damage|any target/i, ['p1']); s.will(/draw|player/i, ['p0']); s.will(/discard/i, ['Forest', 'Forest']);
    s.put('Prismari Command', 0, {}, { pay: ['Island', 'Mountain', 'Mountain'] }); s.show('Command on the stack'); one(s); s.show('Command resolved'); s.settle(); s.show('all resolved'); hand(s);
    s.to('next_turn'); s.show("Opp's turn");
  },
  'R1-055': () => {
    const s = new Stage('R1-055', [{ battlefield: ['The Queen of Dale', 'Forest', 'Island'], hand: ['Coiling Oracle'], library: ['Beast Whisperer'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }]);
    s.put('Coiling Oracle', 0, {}, { pay: ['Forest', 'Island'] }); one(s); s.show("Oracle's trigger on the stack");
    s.pass();
    s.will(/target for Swords/i, ['Coiling Oracle']); s.will(/discard/i, ['Beast Whisperer']);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast');
    one(s); s.show("Queen's trigger resolved"); hand(s); one(s); s.show('Swords resolved'); one(s); s.show("Oracle's trigger resolved"); hand(s);
  },
});
