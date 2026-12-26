// @ts-nocheck
// a transcript script, run with tsx
import { Stage, play } from '../stage';
import { altCosts } from '../../../engine/altCosts';
import { canSee } from '@/game/view';

const n = (k: number, c: string) => Array(k).fill(c) as string[];
const cmdr = (s: Stage, name: string, seat = 0) => { s.t.cards[s.findAny(name, seat)].commander = true; };
const alts = (s: Stage, name: string, seat = 0) => { const iid = s.findAny(name, seat); s.note(`${s.t.players[seat].name}, ${name}: cost ${s.cost(iid, seat)?.lines.join(' ')}; other ways offered: ${JSON.stringify(altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, seat, iid).map((a) => `${a.alt}: ${a.label}`))}`); };
const lives = (s: Stage) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}`).join(', ')}`);
const chars = (s: Stage, iid: string) => { const c = s.chars(iid); s.note(`${s.name(iid)}: ${c.power}/${c.toughness} types ${JSON.stringify(c.types)} colors ${JSON.stringify(c.colors)} kw ${JSON.stringify(c.keywords)} name ${JSON.stringify(c.name)}`); };
const bf = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.find((i) => s.name(i) === name || s.name(i).split(' // ').includes(name));
const raw = (s: Stage, answer: unknown, label: string) => { const p = s.snap?.pending; if (p) s.act({ kind: 'answer', seat: p.seat, answer: answer as never }, `answers (unoffered, on purpose): ${label}`); else s.note('nothing asked'); };
const hurt = (s: Stage, iid: string) => s.snap?.overlay.damage[iid] ?? 0;
const hand = (s: Stage, seat = 0) => s.note(`${s.t.players[seat].name} hand: ${s.t.players[seat].zones.hand.map((i) => s.name(i)).join(', ')}`);
const blk = (s: Stage, pairs: [string, string][] = []) => { s.settle(); if (s.t.step === 'declare_attackers') s.block(pairs); else s.note(`(script) combat is already past the block step: ${s.t.step}`); };
const toEnd = (s: Stage) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'end' }, 'goes to the end step'); s.replies(); s.show('end step, triggers'); s.settle(); };
const dmg = (s: Stage) => { if (['declare_attackers', 'declare_blockers'].includes(s.t.step!)) { s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'combat_damage' }); s.replies(); } };

play({
  'R2-001': () => {
    const s = new Stage('R2-001', [{ battlefield: ['Kaalia of the Vast', 'Valgavoth, Terror Eater', 'Lab Elf', ...n(4, 'Swamp')] }, { battlefield: ['Kambal, Profiteering Mayor', 'Lab Bear'], hand: ['Deadly Rollick'] }]);
    cmdr(s, 'Kaalia of the Vast'); cmdr(s, 'Kambal, Profiteering Mayor', 1);
    s.act({ kind: 'pass', seat: 0 }, 'passes in main phase 1, empty stack');
    s.will(/attack/i, [], 0, true);
    alts(s, 'Deadly Rollick', 1);
    s.will(/Rollick|target/i, 'Lab Elf', 1);
    s.put('Deadly Rollick', 1, { alt: 'other' }); s.show('Opp Rollick on the stack');
    s.settle(); s.show('resolved');
    alts(s, s.t.players[1].zones.exile.find((i) => s.name(i) === 'Deadly Rollick') ?? 'Deadly Rollick', 0);
    s.will(/Rollick|target/i, 'Lab Bear', 0);
    const r = s.t.players[1].zones.exile.find((i) => s.name(i) === 'Deadly Rollick');
    s.put(r ?? 'Deadly Rollick', 0); s.show('your Rollick on the stack'); lives(s);
    s.settle(); s.show('end'); lives(s);
    s.note(`Lab Bear playable by you? ${s.t.players[1].zones.exile.includes(s.findAny('Lab Bear', 1))}`);
    const bear = s.findAny('Lab Bear', 1); alts(s, bear, 0); s.note('check: trying to cast the exiled Lab Bear, which should carry no permission'); s.put(bear, 0, {}, { pay: ['Swamp', 'Swamp'] });
  },
  'R2-002': () => {
    const s = new Stage('R2-002', [{ battlefield: [...n(5, 'Mountain'), 'Lab Relic'], hand: ['Vandalblast'] }, { battlefield: ['Noxious Gearhulk', 'Lightning Greaves', 'Lab Relic'] }]);
    const gear = bf(s, 'Noxious Gearhulk', 1), mine = bf(s, 'Lab Relic'), gr = bf(s, 'Lightning Greaves', 1);
    s.setup({ type: 'attach', seat: 1, iid: gr, to: gear }); s.show('before');
    s.put('Vandalblast', 0, {}, { pay: ['Mountain'], hold: true }); s.show('casting for R: the question');
    raw(s, [gear], 'Noxious Gearhulk as the target'); raw(s, [mine], 'your own Lab Relic as the target');
    if (s.snap?.pending) s.act({ kind: 'cancel', seat: 0 }, 'cancels the cast'); s.show('after cancel');
    alts(s, 'Vandalblast');
    s.put('Vandalblast', 0, { alt: 'overload' }, { pay: n(5, 'Mountain') }); s.show('overloaded on the stack'); s.settle(); s.show('end');
  },
  'R2-003': () => {
    const s = new Stage('R2-003', [{ battlefield: [...n(5, 'Swamp'), 'High Market'], hand: ['Hunted Bonebrute'], command: ['Kambal, Profiteering Mayor'] }, {}]);
    s.put('Hunted Bonebrute', 0, { faceDown: 'disguise' }, { pay: n(3, 'Swamp') }); s.show('face down on the stack');
    s.note(`Opp reads the card: ${s.snap?.stack.items.map((i) => i.source.name).join()}`);
    s.settle(); s.show('face down resolved');
    const b = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].faceDown); if (b) chars(s, b);
    s.act({ kind: 'turn_face_up', seat: 0, iid: b, pay: { sources: s.sources(['Swamp', 'Swamp'], 0) } as never }, 'turns it face up, paying {1}{B} with 2 Swamps'); s.replies(); s.show('face up'); chars(s, b);
    s.abilities('High Market');
    s.will(/sacrifice/i, 'Hunted Bonebrute');
    s.use('High Market', 1); s.show('High Market activated'); s.settle(); s.show('end'); lives(s);
  },
  'R2-004': () => {
    const s = new Stage('R2-004', [{ battlefield: ['Ancient Greenwarden', ...n(4, 'Forest'), ...n(3, 'Island')], hand: ["T'Pring, Never Parted", 'U.S.S. Defiant, Mirror Migrant'], graveyard: ['Forest'] }, { battlefield: ['Lab Dragon'] }, {}]);
    const green = bf(s, 'Ancient Greenwarden'), dr = bf(s, 'Lab Dragon', 1);
    s.will(/T'Pring/i, (q) => (q.kind === 'may' ? true : q.among.includes(dr) && q.among.includes(green) ? [green, dr] : q.among.includes(dr) ? [dr] : [green]), 0, true);
    s.will(/fight/i, true, 0, true);
    s.will(/Defiant|phase/i, (q) => (q.kind === 'may' ? true : [green]), 0, true);
    s.put("T'Pring, Never Parted", 0, {}, { pay: ['Forest', 'Forest', 'Forest', 'Island', 'Island'] }); s.resolveTop(); s.show("T'Pring resolved, ability on the stack");
    alts(s, 'U.S.S. Defiant, Mirror Migrant');
    s.put('U.S.S. Defiant, Mirror Migrant', 0, {}, { pay: ['Forest', 'Island'] }); s.show('Defiant cast'); s.resolveTop(); s.show('Defiant resolved'); s.resolveTop(); s.show('Defiant ability resolved'); s.settle(); s.show("T'Pring's ability resolved"); lives(s); hand(s); s.note(`damage on Lab Dragon: ${hurt(s, dr)}`);
    const yf = s.t.players[0].zones.graveyard.find((i) => s.name(i) === 'Forest');
    s.note('tries to play the Forest from the graveyard'); s.act({ kind: 'play_land', seat: 0, iid: yf }, 'plays Forest from graveyard'); s.show('after the try');
    s.to('next_turn'); s.show("Opp's turn"); s.to('next_turn'); s.show("Cara's turn"); s.to('next_turn'); s.show('your next turn'); hand(s);
    s.act({ kind: 'play_land', seat: 0, iid: yf }, 'plays Forest from graveyard'); s.replies(); s.settle(); s.show('end');
  },
  'R2-005': () => {
    const s = new Stage('R2-005', [{ battlefield: n(7, 'Forest'), hand: ['Avenger of Zendikar', 'Mosswort Bridge'], library: ['Second Harvest', ...n(3, 'Forest')] }, {}, {}, {}]);
    s.will(/order your/i, (q) => (q.kind === 'order_items' ? [...q.items].sort((a, b) => Number(/hideaway|exile/i.test(a.label)) - Number(/hideaway|exile/i.test(b.label))).map((i) => i.id) : true), 0, true);
    s.will(/hideaway|exile.*face down|Mosswort/i, (q) => (q.among ? [q.among.find((i) => s.name(i) === 'Second Harvest')] : q.cards ? { top: [q.cards.find((i) => s.name(i) === 'Second Harvest')], away: q.cards.filter((i) => s.name(i) !== 'Second Harvest') } : true), 0);
    s.will(/counter|landfall|Avenger/i, true, 0, true);
    s.put('Avenger of Zendikar', 0, {}, { pay: n(7, 'Forest') }); s.settle(); s.show('Avenger and its Plants');
    s.land('Mosswort Bridge'); s.show('Bridge played'); s.resolveTop(); s.show('first trigger resolved'); s.settle(); s.show('both resolved');
    s.note(`library bottom: ${s.t.players[0].zones.library.slice(-4).map((i) => s.name(i)).join(', ')}; total power ${s.t.players[0].zones.battlefield.reduce((a, i) => a + (s.chars(i).power ?? 0), 0)}`);
    s.to('next_turn'); s.to('next_turn'); s.to('next_turn'); s.to('next_turn'); s.show('your next turn'); hand(s);
    s.abilities('Mosswort Bridge');
    const ab = s.behaviourOf(s.t.cards[bf(s, 'Mosswort Bridge')].defId).faces[0].abilities.map((a, i) => [a, i]).filter(([a]) => a.kind === 'activated').at(-1)[1];
    s.will(/play|cast|Second Harvest/i, (q) => (q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : q.among), 0, true);
    s.use('Mosswort Bridge', ab, 0, { pay: ['Forest'] }); s.show('Bridge ability on the stack'); s.settle(); s.show('end');
    s.note(`total power ${s.t.players[0].zones.battlefield.reduce((a, i) => a + (s.chars(i).power ?? 0), 0)}`);
  },
  'R2-006': () => {
    const s = new Stage('R2-006', [{ battlefield: ['Lab Dragon', ...n(9, 'Forest')], hand: ["Rishkar's Expertise", 'Vaultborn Tyrant'], library: [...n(4, 'Forest'), 'Inscription of Abundance'] }, { battlefield: ['Ancient Greenwarden'] }]);
    const dr = bf(s, 'Lab Dragon'), gw = bf(s, 'Ancient Greenwarden', 1);
    s.put("Rishkar's Expertise", 0, {}, { pay: n(6, 'Forest') }); s.show('Expertise on the stack');
    s.will(/without paying|cast/i, (q) => { if (q.kind === 'may') return true; if (q.among) { s.note(`offered: ${q.among.map((i) => s.name(i)).join(', ')}`); return [q.among.find((i) => s.name(i) === 'Inscription of Abundance')]; } return 0; });
    s.will(/kick/i, (q) => (q.kind === 'pay' ? (q.mana ? { sources: s.sources(n(3, 'Forest'), 0).map((x) => ({ iid: x.iid, index: x.index })) } : true) : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /kick/i.test(o) && !/no|don't|without/i.test(o))) : q.kind === 'number' ? 1 : true), 0, true);
    s.will(/mode|choose/i, (q) => (q.kind === 'choose_modes' ? q.options.map((_, i) => String(i)) : true), 0);
    s.will(/counter/i, [dr], 0, true); s.will(/life|player/i, ['p0'], 0, true); s.will(/fight/i, (q) => (q.among.includes(dr) && !q.among.includes(gw) ? [dr] : q.among.includes(gw) && !q.among.includes(dr) ? [gw] : [dr, gw]), 0, true);
    s.resolveTop(); s.show('after Expertise resolves'); lives(s); hand(s);
    s.settle(); s.show('end'); lives(s);
    const c = s.findAny('Lab Dragon', 0); s.note(`damage marked on Lab Dragon: ${hurt(s, c)}`);
    s.note('SECOND WAY for the kicker: a fresh table; the 3 spare Forests are tapped for mana while Expertise is on the stack, then the same answers');
    const t = new Stage('R2-006 (second way: mana floated first)', [{ battlefield: ['Lab Dragon', ...n(9, 'Forest')], hand: ["Rishkar's Expertise", 'Vaultborn Tyrant'], library: [...n(4, 'Forest'), 'Inscription of Abundance'] }, { battlefield: ['Ancient Greenwarden'] }]);
    const dr2 = bf(t, 'Lab Dragon'), gw2 = bf(t, 'Ancient Greenwarden', 1);
    t.put("Rishkar's Expertise", 0, {}, { pay: n(6, 'Forest') });
    for (const f of t.t.players[0].zones.battlefield.filter((i) => t.name(i) === 'Forest' && !t.t.cards[i].tapped)) t.use(f, 0);
    t.show('mana floated');
    t.will(/without paying|cast/i, (q) => (q.kind === 'may' ? true : q.among ? [q.among.find((i) => t.name(i) === 'Inscription of Abundance')] : 0));
    t.will(/kick/i, true, 0, true); t.will(/choose 1 to 3/i, { modes: [0, 1, 2] });
    t.will(/counter/i, [dr2], 0, true); t.will(/which player/i, ['p0'], 0, true); t.will(/fight/i, (q) => (q.among.includes(dr2) ? [dr2] : [gw2]), 0, true);
    t.settle(); t.show('end (second way)');
  },
  'R2-007': () => {
    const s = new Stage('R2-007', [{ battlefield: ["Nadier's Nightblade", 'Plains', 'Plains', ...n(4, 'Swamp'), 'High Market'], hand: ['Raise the Alarm', 'Hour of Reckoning'], command: ['Kambal, Profiteering Mayor'] }, { battlefield: ['Lab Bear'] }]);
    s.put('Raise the Alarm', 0, {}, { pay: ['Plains', 'Swamp'] }); s.settle(); s.show('two Soldiers');
    const sold = s.t.players[0].zones.battlefield.filter((i) => /Soldier/.test(s.name(i))), blade = bf(s, "Nadier's Nightblade");
    s.will(/convoke/i, (q) => { s.note(`convoke offered: ${q.among.map((i) => s.name(i)).join(', ')}`); return [...sold, blade].filter((i) => q.among.includes(i)); });
    s.put('Hour of Reckoning', 0, {}, { pay: ['Plains', 'Swamp', 'Swamp', 'Swamp'] }); s.show('Hour on the stack');
    s.abilities('High Market');
    s.will(/sacrifice/i, () => [sold[0]]);
    s.use('High Market', 1); s.show('Market activated'); s.resolveTop(); s.show('after first resolution'); lives(s); s.resolveTop(); s.show('after second resolution'); lives(s); s.settle(); s.show('end'); lives(s);
  },
  'R2-008': () => {
    const s = new Stage('R2-008', [{ battlefield: n(10, 'Swamp'), hand: ['Noxious Gearhulk', 'Deadly Rollick'], command: ['Henzie "Toolbox" Torre'] }, { battlefield: ['Arcades, the Strategist', 'Ancient Greenwarden'], hand: ['Deadly Rollick'] }]);
    cmdr(s, 'Arcades, the Strategist', 1);
    const gw = bf(s, 'Ancient Greenwarden', 1), arc = bf(s, 'Arcades, the Strategist', 1);
    alts(s, 'Noxious Gearhulk');
    s.will(/Gearhulk.*(target|creature)/i, [gw], 0);
    s.put('Noxious Gearhulk', 0, {}, { pay: n(6, 'Swamp') }); s.resolveTop(); s.show('Gearhulk resolved, ability on the stack');
    const gear = bf(s, 'Noxious Gearhulk');
    s.pass(1); alts(s, 'Deadly Rollick', 1);
    s.will(/Rollick/i, [gear], 1);
    s.put('Deadly Rollick', 1, { alt: 'other' }); s.show('Opp Rollick on the stack');
    s.will(/destroy/i, true, 0);
    s.resolveTop(); s.show('Rollick resolved'); s.resolveTop(); s.show('Gearhulk ability resolved'); lives(s); s.settle();
    alts(s, 'Deadly Rollick', 0);
    s.will(/Rollick/i, [arc], 0); s.will(/command zone/i, true, 1);
    s.put('Deadly Rollick', 0, {}, { pay: n(4, 'Swamp') }); s.show('your Rollick'); s.settle(); s.show('end'); lives(s);
  },
  'R2-009': () => {
    const s = new Stage('R2-009', [{ battlefield: ['Hearthhull, the Worldseed', 'Swamp', 'Swamp', 'Forest', 'Forest'], hand: ['Iridescent Vinelasher', 'Forest', 'Forest', 'Forest'] }, {}]);
    cmdr(s, 'Hearthhull, the Worldseed');
    const hh = bf(s, 'Hearthhull, the Worldseed');
    s.setup({ type: 'counter', seat: 0, iid: hh, kind: 'charge', delta: 7 });
    s.put('Iridescent Vinelasher', 0, { offspring: true }, { pay: ['Swamp', 'Swamp', 'Forest'] }); s.settle(); s.show('Vinelasher and token');
    const tok = s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Iridescent Vinelasher').find((i) => s.chars(i).toughness === 1);
    s.note(`the offspring cost {2} is paid with the sources named; 1/1 copy found: ${!!tok}`); if (tok) chars(s, tok);
    s.abilities('Hearthhull, the Worldseed');
    const abs = s.behaviourOf(s.t.cards[hh].defId).faces[0].abilities;
    const station = abs.findIndex((a) => a.kind === 'activated' && /station/i.test(JSON.stringify(a)));
    const two = abs.findIndex((a, i) => a.kind === 'activated' && i !== station);
    s.will(/station|tap/i, () => [tok], 0);
    s.use(hh, station); s.show('station activated'); s.settle(); s.show('after station'); chars(s, hh);
    s.will(/sacrifice/i, (q) => [q.among.find((i) => s.name(i) === 'Swamp' && s.t.cards[i].tapped)]);
    s.use(hh, two, 0, { pay: ['Forest'] }); s.show('2+ ability activated'); s.settle(); s.show('resolved'); lives(s); hand(s);
    const target = () => { s.will(/target|opponent/i, ['p1'], 0); s.will(/target|opponent/i, ['p1'], 0); };
    target(); s.land('Forest'); s.show('first Forest'); s.settle(); s.show('after first landfall'); lives(s);
    target(); s.land('Forest'); s.show('second Forest'); s.settle(); s.show('after second landfall'); lives(s);
    s.note('tries a third land'); s.act({ kind: 'play_land', seat: 0, iid: s.findAny('Forest', 0, 'hand') }, 'plays a third land'); s.show('end');
  },
  'R2-010': () => {
    const s = new Stage('R2-010', [{ battlefield: ['Vaultborn Tyrant', ...n(3, 'Forest')], hand: ['Michelangelo, Improviser', 'Forest', 'Forest'] }, { battlefield: ['Lab Bear'] }]);
    const ty = bf(s, 'Vaultborn Tyrant');
    s.land('Forest');
    s.note('before combat: offered ways'); alts(s, 'Michelangelo, Improviser');
    s.will(/block/i, [], 1, true);
    s.attack(['Vaultborn Tyrant']); s.show('attack declared');
    blk(s); s.show('declare blockers step');
    alts(s, 'Michelangelo, Improviser');
    s.will(/return/i, () => [ty]);
    s.put('Michelangelo, Improviser', 0, { alt: 'sneak' }, { pay: n(4, 'Forest') }); s.show('sneak cast, on the stack');
    s.will(/put|creature|land/i, (q) => { if (q.kind === 'may') return true; const c = q.among.find((i) => s.name(i) === 'Vaultborn Tyrant'), l = q.among.find((i) => s.name(i) === 'Forest'); s.note(`offered: ${q.among.map((i) => s.name(i)).join(', ')} ${q.min}-${q.max}`); return q.max > 1 ? [c, l].filter(Boolean) : [c ?? l]; }, 0, true);
    s.resolveTop(); s.show('Michelangelo resolved'); lives(s);
    dmg(s); s.show('combat damage'); lives(s); s.settle(); s.show('end'); lives(s); hand(s);
  },
  'R2-011': () => {
    const s = new Stage('R2-011', [{ battlefield: [...n(8, 'Mountain'), 'Lab Elf'], hand: ['Call Forth the Tempest'], graveyard: ['Aurora Phoenix'], library: ['Forest', "Nadier's Nightblade", 'The Pride of Hull Clade', 'Vaultborn Tyrant'] }, { battlefield: ['Ancient Greenwarden', 'The Pride of Hull Clade'] }]);
    s.will(/order your triggers/i, (q) => [...q.items].sort((a, b) => Number(/Phoenix/i.test(a.label)) - Number(/Phoenix/i.test(b.label))).map((i) => i.id), 0, true);
    s.will(/cast|without paying/i, (q) => (q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : q.among), 0, true);
    s.put('Call Forth the Tempest', 0, {}, { pay: n(8, 'Mountain') }); s.show('cast triggers on the stack');
    s.resolveTop(); s.show('after the first trigger'); hand(s);
    s.resolveTop(); s.show('after first cascade'); s.resolveTop(); s.show('after next'); s.resolveTop(); s.show('after next'); lives(s);
    s.settle(); s.show('end'); lives(s); hand(s);
    const pr = bf(s, 'The Pride of Hull Clade', 1); if (pr) s.note(`damage marked on Opp's Pride: ${hurt(s, pr)}`);
    s.note(`library bottom: ${s.t.players[0].zones.library.slice(-3).map((i) => s.name(i)).join(', ')}`);
  },
  'R2-012': () => {
    const s = new Stage('R2-012', [{ battlefield: ['Arcades, the Strategist', 'Lab Dragon', 'Plains', 'Plains', ...n(3, 'Forest')], hand: ['Assemble the Players', 'Fierce Guardianship'], library: ['The Pride of Hull Clade', 'Forest', 'Gyre Sage'] }, { battlefield: ['Kambal, Profiteering Mayor'], hand: ['Fierce Guardianship'] }]);
    cmdr(s, 'Arcades, the Strategist'); cmdr(s, 'Kambal, Profiteering Mayor', 1);
    s.put('Assemble the Players', 0, {}, { pay: ['Plains', 'Plains'] }); s.show('Assemble on the stack');
    s.pass(1); alts(s, 'Fierce Guardianship', 1);
    const asm = () => s.snap.stack.items.find((i) => i.source.name === 'Assemble the Players');
    s.will(/Guardianship/i, (q) => [q.among.find((i) => s.label(i) === 'Assemble the Players')], 1);
    s.put('Fierce Guardianship', 1, { alt: 'other' }); s.show("Opp's Guardianship");
    s.pass(1); alts(s, 'Fierce Guardianship', 0);
    s.will(/Guardianship/i, (q) => [q.among.find((i) => s.label(i) === 'Fierce Guardianship')], 0);
    s.put('Fierce Guardianship', 0, { alt: 'other' }); s.show('your Guardianship'); s.settle(); s.show('all resolved');
    const pr = s.t.players[0].zones.library[0];
    s.note(`top of library: ${s.name(pr)}; cost: ${s.cost(pr, 0)?.lines.join(' ')}`);
    s.will(/order your/i, (q) => q.items.map((i) => i.id));
    s.put(pr, 0, {}, { pay: ['Forest'] }); s.show('Pride cast'); s.settle(); s.show('resolved'); hand(s);
    const g = s.t.players[0].zones.library[0];
    s.note(`top of library: ${s.name(g)} (power ${s.t.defs[s.t.cards[g].defId].power})`);
    s.put(g, 0, {}, { pay: ['Forest', 'Forest'] }); s.show('end');
  },
  'R2-013': () => {
    const s = new Stage('R2-013', [{ battlefield: ['Locke, Treasure Hunter', ...n(3, 'Mountain'), ...n(4, 'Swamp')], hand: ['Ragavan, Nimble Pilferer'], command: ['Vihaan, Goldwaker'], library: ['Forest'] }, { battlefield: ['Forest'], library: ['Hunted Bonebrute'] }, { battlefield: ['Lab Relic', 'Forest'], library: ["Nadier's Nightblade", 'Vandalblast'] }]);
    const relic = bf(s, 'Lab Relic', 2);
    s.will(/block/i, [], 1, true); s.will(/block/i, [], 2, true); s.will(/order your/i, (q) => q.items.map((i) => i.id));
    alts(s, 'Ragavan, Nimble Pilferer');
    s.put('Ragavan, Nimble Pilferer', 0, { alt: 'dash' }, { pay: ['Mountain', 'Mountain'] }); s.settle(); s.show('Ragavan resolved'); const rag = bf(s, 'Ragavan, Nimble Pilferer'); if (rag) chars(s, rag);
    s.attack([['Locke, Treasure Hunter', 1], ['Ragavan, Nimble Pilferer', 2]]); s.show('attacks'); s.settle(); s.show("Locke's trigger resolved");
    blk(s); dmg(s); s.settle(); s.show('after damage'); lives(s);
    s.to('main2'); s.show('main phase 2');
    const tre = () => s.t.players[0].zones.battlefield.filter((i) => /Treasure/.test(s.name(i)));
    const nb = s.findAny("Nadier's Nightblade", 2);
    s.note(`cost: ${s.cost(nb, 0)?.lines.join(' ')}; treasures: ${tre().length}`);
    s.will(/colou?r|Treasure/i, (q) => (q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /B|black/.test(o))) : true), 0);
    s.act({ kind: 'cast', seat: 0, iid: nb, pay: { sources: s.sources(['Treasure:B', 'Treasure:B', 'Swamp'], 0) } }, "casts Nadier's Nightblade from Cara's graveyard with both Treasures and a Swamp"); s.replies(); s.show('Nightblade cast'); s.settle(); s.show('resolved');
    const bb = s.findAny('Hunted Bonebrute', 1); s.note(`Bonebrute is in Opp's ${s.zoneOf(bb)}`);
    s.put(bb, 0, {}, { pay: ['Swamp', 'Swamp', 'Swamp'] }); s.show('after the Bonebrute try');
    const vb = s.findAny('Vandalblast', 2);
    s.will(/Vandalblast/i, [relic], 0);
    s.put(vb, 0, {}, { pay: ['Mountain'] }); s.show('Vandalblast cast'); s.settle(); s.show('resolved');
    toEnd(s); s.show('end step'); hand(s);
  },
  'R2-014': () => {
    const s = new Stage('R2-014', [{ battlefield: ['Professional Face-Breaker', 'Lab Bear', ...n(8, 'Forest')], hand: ['Toski, Bearer of Secrets'], library: ['Forest', 'Forest', 'Beast Whisperer'] }, { battlefield: ['Island', 'Island'], hand: ['Counterspell'] }]);
    s.put('Toski, Bearer of Secrets', 0, {}, { pay: n(4, 'Forest') }); s.show('Toski on the stack'); s.pass(1);
    s.will(/Counterspell/i, (q) => [q.among.find((i) => s.label(i) === 'Toski, Bearer of Secrets')], 1);
    s.put('Counterspell', 1, {}, { pay: ['Island', 'Island'] }); s.show('Counterspell on the stack'); s.settle(); s.show('both resolved');
    s.will(/block/i, [], 1, true); s.will(/order your/i, (q) => q.items.map((i) => i.id));
    s.attack(['Professional Face-Breaker', 'Lab Bear']); s.show('attack'); blk(s); dmg(s); s.settle(); s.show('after damage'); lives(s); hand(s);
    s.to('main2'); s.show('main 2');
    s.abilities('Professional Face-Breaker');
    const fb = bf(s, 'Professional Face-Breaker');
    const ab = s.behaviourOf(s.t.cards[fb].defId).faces[0].abilities.findIndex((a) => a.kind === 'activated');
    s.will(/sacrifice/i, (q) => [q.among[0]]);
    s.use(fb, ab, 0); s.show('activated'); s.settle(); s.show('resolved');
    const bw = s.findAny('Beast Whisperer', 0); s.note(`Beast Whisperer is in ${s.zoneOf(bw)}; cost ${s.cost(bw, 0)?.lines.join(' ')}`);
    s.put(bw, 0, {}, { pay: n(4, 'Forest') }); s.settle(); s.show('end');
  },

  'R2-015': () => {
    const s = new Stage('R2-015', [{ battlefield: n(10, 'Forest'), hand: ['Hardened Scales', 'Beast Whisperer', 'Inscription of Abundance'], command: ['Skullbriar, the Walking Grave'] }, { battlefield: ['Lab Dragon'] }]);
    const dr = bf(s, 'Lab Dragon', 1);
    s.put('Hardened Scales', 0, {}, { pay: ['Forest'] }); s.settle(); s.put('Beast Whisperer', 0, {}, { pay: n(4, 'Forest') }); s.settle(); s.show('both resolved'); hand(s);
    const bw = bf(s, 'Beast Whisperer');
    s.will(/choose [01] to 3/i, { modes: [0, 1, 2] });
    s.will(/counter/i, [bw], 0, true); s.will(/life|player/i, ['p0'], 0, true); s.will(/fight/i, (q) => (q.max >= 2 ? [bw, dr] : q.among.includes(dr) && !q.among.includes(bw) ? [dr] : [bw]), 0, true);
    s.put('Inscription of Abundance', 0, { kicked: 1 }, { pay: n(5, 'Forest') }); s.show('Inscription on the stack'); hand(s); s.settle(); s.show('end'); lives(s); hand(s);
    if (bf(s, 'Beast Whisperer')) s.note(`damage marked on Beast Whisperer: ${hurt(s, bw)}`);
  },
  'R2-016': () => {
    const s = new Stage('R2-016', [{ battlefield: ['Herald of the Pantheon', 'Plains', 'Plains', ...n(5, 'Forest')], hand: ['Heliod, the Radiant Dawn'], graveyard: ["Garruk's Uprising", 'Nylea, Keen-Eyed'], command: ['Tuvasa the Sunlit'] }, {}]);
    const gu = s.findAny("Garruk's Uprising", 0);
    s.will(/order your/i, (q) => q.items.map((i) => i.id));
    s.will(/Heliod.*(target|return)|enchantment card/i, (q) => { s.note(`offered: ${q.among.map((i) => s.name(i)).join(', ')}`); return [gu]; });
    s.put('Heliod, the Radiant Dawn', 0, {}, { pay: ['Plains', 'Plains', 'Forest'] }); s.show('Heliod cast'); s.settle(); s.show('resolved'); lives(s); hand(s);
    const h = bf(s, 'Heliod, the Radiant Dawn');
    s.abilities('Heliod, the Radiant Dawn');
    const ab = s.behaviourOf(s.t.cards[h].defId).faces[0].abilities.findIndex((a) => a.kind === 'activated');
    s.will(/life|phyrexian/i, (q) => (q.kind === 'number' ? 1 : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /life/i.test(o))) : true));
    s.use(h, ab, 0, { pay: n(3, 'Forest') }); s.show('transform activated'); s.settle(); s.show('transformed'); lives(s); chars(s, h);
    s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all), so that priority comes on Opp\'s turn');
    s.act({ kind: 'advance', seat: 0, until: 'upkeep' }, 'passes the turn: goes to upkeep'); s.replies(); s.show("Opp's turn, expected upkeep");
    if (s.snap.stack.priority === 1) s.act({ kind: 'pass', seat: 1 }, 'passes');
    s.note(`step ${s.t.step}, priority ${s.snap.stack.priority}; cost: ${s.cost(gu, 0)?.lines.join(' ')}`);
    const save = s.t;
    s.put(gu, 0, {}, { pay: ['Forest'] }); s.show('try in upkeep with the one untapped Forest');
    s.note('(script) the try is then taken back by restoring the state from before it, so that the line can go on'); s.t = save;
    s.note('moving on to the draw step');
    for (let i = 0; i < 2 && s.t.step === 'upkeep'; i++) { const p = s.snap.stack.priority; if (p === null || p === undefined) break; s.act({ kind: 'pass', seat: p, ...(p === 0 ? { keep: true } : {}) }, 'passes'); }
    if (s.snap.stack.priority === 1) s.act({ kind: 'pass', seat: 1 }, 'passes');
    s.show('draw step'); s.note(`step ${s.t.step}, turn ${s.t.turn}, priority ${s.snap.stack.priority}; cost: ${s.cost(gu, 0)?.lines.join(' ')}`);
    s.put(gu, 0, {}, { pay: ['Forest'] }); s.show('cast'); s.settle(); s.show('end'); lives(s); hand(s);
  },
  'R2-017': () => {
    const s = new Stage('R2-017', [{ battlefield: ['Lab Bear', ...n(10, 'Forest')], hand: ['Temur Charger', 'Avenger of Zendikar', 'Forest'], command: ['Yedora, Grave Gardener'] }, { battlefield: ['Lab Elf'] }, {}, {}]);
    const bear = bf(s, 'Lab Bear'), av = s.findAny('Avenger of Zendikar', 0);
    s.put('Temur Charger', 0, { faceDown: 'morph' }, { pay: n(3, 'Forest') }); s.show('face down on the stack'); s.settle(); s.show('resolved');
    const fd = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].faceDown); if (fd) chars(s, fd);
    s.will(/block/i, () => [], 2, true); s.will(/block/i, () => [], 3, true);
    s.will(/Lab Elf.*block|block/i, () => [bf(s, 'Lab Elf', 1)], 1);
    s.attack(['Lab Bear']); s.show('attack'); s.block([['Lab Elf', 'Lab Bear']]); s.show('blocks declared');
    s.will(/reveal/i, (q) => (q.among ? [av] : true));
    s.will(/assign|damage/i, (q) => (q.parts ? q.parts.map(() => 1) : true), 0, true);
    s.will(/trample|target/i, [bear], 0, true);
    s.act({ kind: 'turn_face_up', seat: 0, iid: fd, pay: { sources: [] } }, 'turns Temur Charger face up (reveal cost)'); s.replies(); s.show('turned face up'); hand(s); s.resolveTop(); s.show('trigger resolved'); chars(s, bear);
    dmg(s); s.settle(); s.show('after combat'); lives(s);
    s.to('main2');
    s.put('Avenger of Zendikar', 0, {}, { pay: n(7, 'Forest') }); s.settle(); s.show('Avenger resolved');
    s.will(/counter|landfall|Avenger/i, true, 0, true);
    s.land('Forest'); s.settle(); s.show('end'); lives(s);
  },
  'R2-018': () => {
    const s = new Stage('R2-018', [{ battlefield: ['Exploration', 'Lab Elf', 'Beast Whisperer', 'Lab Bear', ...n(3, 'Mountain'), ...n(3, 'Forest')], hand: ['Valakut Exploration', 'Forest'], library: ['Secret Tunnel', 'Vandalblast'], command: ['Toph, the First Metalbender'] }, { battlefield: ['Lab Dragon'] }]);
    const elf = bf(s, 'Lab Elf'), bear = bf(s, 'Lab Bear'), bw = bf(s, 'Beast Whisperer'), dr = bf(s, 'Lab Dragon', 1);
    s.put('Valakut Exploration', 0, {}, { pay: n(3, 'Mountain') }); s.settle();
    s.land('Forest'); s.settle(); s.show('first landfall');
    const tun = s.findAny('Secret Tunnel', 0);
    s.land(tun); s.settle(); s.show('Secret Tunnel played, landfall');
    s.abilities('Secret Tunnel');
    const ab = s.behaviourOf(s.t.cards[tun].defId).faces[0].abilities.map((a, i) => [a, i]).filter(([a]) => a.kind === 'activated' && !a.isManaAbility).at(-1)[1];
    s.use(tun, ab, 0, { pay: n(4, 'Forest'), hold: true }); s.show('activating: question');
    raw(s, [elf, bear], 'Lab Elf and Lab Bear');
    s.will(/target|Tunnel/i, (q) => (q.max >= 2 ? [elf, bw] : [q.among.includes(elf) ? elf : bw]), 0, true);
    s.replies(); s.show('activated'); s.settle(); s.show('resolved');
    s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all), to stop after the attack');
    s.attack(['Lab Elf', 'Beast Whisperer']); s.show('attack');
    s.note('Opp tries to block with Lab Dragon');
    s.block([['Lab Dragon', 'Lab Elf']]); s.show('after block try');
    s.act({ kind: 'hold', seat: 0, on: false }, 'lowers the hand');
    if (s.t.step === 'declare_attackers') s.block([]);
    if (s.t.activeSeat !== 0) { s.show('after your turn'); lives(s); return; }
    dmg(s); s.settle(); s.show('after combat'); lives(s);
    toEnd(s); s.show('end step'); lives(s);
  },
  'R2-019': () => {
    const s = new Stage('R2-019', [{ battlefield: n(10, 'Mountain'), hand: ['Goldspan Dragon', 'Great Train Heist'], command: ['Vihaan, Goldwaker'] }, {}]);
    s.put('Goldspan Dragon', 0, {}, { pay: n(5, 'Mountain') }); s.settle(); s.show('Dragon');
    s.attack(['Goldspan Dragon']); s.show('attack declared'); s.settle(); s.show('attack trigger resolved'); blk(s); s.show('declare blockers step');
    const gts = s.findAny('Great Train Heist', 0);
    const tre = () => s.t.players[0].zones.battlefield.filter((i) => /Treasure/.test(s.name(i)));
    s.note(`Treasures: ${tre().length}; step ${s.t.step}`);
    s.will(/target|opponent/i, ['p1'], 0, true);
    s.abilities('Treasure');
    s.note('(script) #0 is the Treasure\'s own ability; if it does not cover the cost, #1 (the one Goldspan Dragon grants) is tried');
    const heist = (idx: number) => s.act({ kind: 'cast', seat: 0, iid: gts, modes: [0, 1, 2], pay: { sources: [...s.sources(n(5, 'Mountain'), 0), { iid: tre()[0], index: idx, color: 'R' }] } }, `casts Great Train Heist, all three modes, 5 Mountains and the Treasure (its ability #${idx}) for R`);
    if (!heist(0)) if (!heist(1)) {
      s.note('second way: activate the Treasure for R first, then cast with the 5 Mountains');
      s.use(tre()[0], 0, 0, { color: 'R' }); s.show('Treasure used');
      s.act({ kind: 'cast', seat: 0, iid: gts, modes: [0, 1, 2], pay: { sources: s.sources(n(5, 'Mountain'), 0) } }, 'casts Great Train Heist with 5 Mountains and the floating mana');
    }
    s.will(/attack Opp with which/i, () => { s.show('additional combat phase: asked to attack'); lives(s); return ['Goldspan Dragon'].map(() => bf(s, 'Goldspan Dragon')); });
    s.replies(); s.show('Heist on the stack'); s.settle(); s.show('after it all (main phase 2 expected)'); lives(s);
  },
  'R2-020': () => {
    const s = new Stage('R2-020', [{ battlefield: ['Lab Dragon', ...n(6, 'Forest')], hand: ['Hooded Hydra', 'Mosswort Bridge'], library: ['Vaultborn Tyrant'], command: ['Yarus, Roar of the Old Gods'] }, {}]);
    s.will(/hideaway/i, (q) => [q.among.find((i) => s.name(i) === 'Vaultborn Tyrant')], 0);
    s.land('Mosswort Bridge'); s.show('Bridge played'); s.settle(); s.show('hideaway resolved');
    s.note(`Opp can see the exiled card: ${canSee(s.t, s.findAny('Vaultborn Tyrant', 0), 1)}`);
    s.put('Hooded Hydra', 0, { faceDown: 'morph' }, { pay: n(3, 'Forest') }); s.show('Hydra cast face down'); s.settle(); s.show('resolved');
    const fd = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].faceDown); if (fd) chars(s, fd);
    s.to('next_turn'); s.to('next_turn'); s.show('your next turn'); hand(s);
    s.act({ kind: 'turn_face_up', seat: 0, iid: fd, pay: { sources: s.sources(n(5, 'Forest'), 0) } }, 'turns Hooded Hydra face up, 5 Forests'); s.replies(); s.show('face up'); chars(s, fd);
    const br = bf(s, 'Mosswort Bridge');
    s.abilities('Mosswort Bridge');
    const ab = s.behaviourOf(s.t.cards[br].defId).faces[0].abilities.map((a, i) => [a, i]).filter(([a]) => a.kind === 'activated').at(-1)[1];
    s.will(/play|cast|Vaultborn/i, (q) => (q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : q.among), 0, true);
    s.use(br, ab, 0, { pay: ['Forest'] }); s.show('Bridge ability'); s.settle(); s.show('end'); lives(s); hand(s);
  },
  'R2-021': () => {
    const s = new Stage('R2-021', [{ battlefield: [...n(3, 'Plains'), ...n(4, 'Island')], command: ['Errant and Giada'], library: ['Dorothea, Vengeful Victim', 'U.S.S. Defiant, Mirror Migrant', 'Fierce Guardianship'] }, {}]);
    alts(s, 'Errant and Giada');
    s.put('Errant and Giada', 0, {}, { pay: ['Plains', 'Island', 'Island'] }); s.settle(); s.show('Errant and Giada');
    const d = s.t.players[0].zones.library[0];
    s.note(`top: ${s.name(d)}; cost ${s.cost(d, 0)?.lines.join(' ')}`);
    s.put(d, 0, {}, { pay: ['Plains', 'Island'] }); s.settle(); s.show('Dorothea'); { const x = bf(s, 'Dorothea, Vengeful Victim'); if (x) chars(s, x); }
    const u = s.t.players[0].zones.library[0];
    s.note(`top: ${s.name(u)}; cost ${s.cost(u, 0)?.lines.join(' ')}`);
    s.will(/phase/i, () => [], 0, true);
    s.put(u, 0, {}, { pay: ['Plains', 'Island'] }); s.show('Defiant on the stack');
    const f = s.t.players[0].zones.library[0];
    s.note(`top: ${s.name(f)}`); alts(s, f);
    s.will(/Guardianship/i, (q) => [q.among[0]], 0, true);
    const save = s.t;
    s.put(f, 0); s.show('after a plain try (no untapped land is left)');
    s.note('(script) state restored to before that try'); s.t = save;
    s.put(f, 0, { alt: 'other' }); s.show('after a try as the free alternative (none was offered above)');
    s.note('(script) state restored to before that try, so the line can go on'); s.t = save;
    s.settle(); s.show('end');
  },
  'R2-022': () => {
    const s = new Stage('R2-022', [{ battlefield: ['Lab Elf', ...n(6, 'Mountain')], hand: ['Terminal Velocity', 'Dragonhawk, Fate\'s Tempest'], library: ['Forest', 'Vandalblast'], command: ['Raph & Mikey, Troublemakers'] }, { battlefield: ['Lab Bear', 'Vaultborn Tyrant'] }]);
    const dh = s.findAny("Dragonhawk, Fate's Tempest", 0);
    s.will(/order your/i, (q) => [...q.items].sort((a, b) => Number(/sacrific/i.test(a.label)) - Number(/sacrific/i.test(b.label))).map((i) => i.id), 0, true);
    s.will(/onto the battlefield|Terminal/i, (q) => (q.kind === 'may' ? true : [dh]));
    s.will(/cast Vandalblast|Vandalblast/i, false, 0, true);
    s.will(/block/i, () => [], 1, true);
    s.put('Terminal Velocity', 0, {}, { pay: n(6, 'Mountain') }); s.resolveTop(); s.show('Velocity resolved'); s.settle(); s.show('Dragonhawk trigger resolved');
    s.land('Forest'); s.settle(); s.show('Forest played');
    s.attack(["Dragonhawk, Fate's Tempest"]); s.show('attack'); s.settle(); s.show('attack trigger resolved'); blk(s); dmg(s); s.settle(); s.show('after combat'); lives(s);
    s.act({ kind: 'advance', seat: 0, until: 'end' }, 'goes to end step'); s.replies(); s.show('end step triggers');
    s.resolveTop(); s.show('after first'); lives(s); s.resolveTop(); s.show('after second'); lives(s); s.resolveTop(); s.show('after third'); lives(s); s.settle(); s.show('end'); lives(s);
  },
  'R2-023': () => {
    const s = new Stage('R2-023', [{ battlefield: ['Michelangelo, Improviser', ...n(7, 'Forest')], hand: ["Garruk's Uprising", "Hunter's Talent", 'Force of Vigor', 'Gyre Sage'], command: ['Fynn, the Fangbearer'] }, { battlefield: ['Lab Elf'], hand: ['Force of Vigor', 'Herald of the Pantheon'] }, { battlefield: ['Lab Bear', 'Lab Relic'] }, {}]);
    s.will(/^Combat damage/, 'Deal combat damage', undefined, true);
    const mi = bf(s, 'Michelangelo, Improviser'), bear = bf(s, 'Lab Bear', 2), relic = bf(s, 'Lab Relic', 2);
    s.put("Garruk's Uprising", 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show('Uprising'); hand(s);
    s.will(/Talent/i, (q) => (q.kind === 'may' ? true : q.among.includes(bear) && q.among.includes(mi) ? [mi, bear] : q.among.includes(bear) ? [bear] : [mi]), 0, true);
    s.put("Hunter's Talent", 0, {}, { pay: n(2, 'Forest') }); s.settle(); s.show("Talent entered and trigger resolved");
    s.abilities("Hunter's Talent");
    const ht = bf(s, "Hunter's Talent"), up = bf(s, "Garruk's Uprising");
    const ab = s.behaviourOf(s.t.cards[ht].defId).faces[0].abilities.findIndex((a) => a.kind === 'activated');
    s.use(ht, ab, 0, { pay: n(2, 'Forest') }); s.show('level 2 on the stack');
    s.pass(1); const hop = s.findAny('Herald of the Pantheon', 1);
    alts(s, 'Force of Vigor', 1);
    s.will(/exile/i, (q) => [hop], 1); s.will(/Vigor/i, (q) => (q.max >= 2 ? [up, ht] : [q.among.includes(up) ? up : ht]), 1, true);
    s.put('Force of Vigor', 1, { alt: 'other' }); s.show("Opp's Force of Vigor"); s.resolveTop(); s.show('Force resolved'); s.settle(); s.show('level ability resolved');
    s.note('tries to cast your Force of Vigor by exiling Gyre Sage'); alts(s, 'Force of Vigor', 0);
    s.will(/Vigor/i, [relic], 0); s.will(/exile/i, (q) => q.among.slice(0, 1), 0);
    s.put('Force of Vigor', 0, { alt: 'other' }); s.show('after try'); s.settle();
    s.will(/block/i, () => [bf(s, 'Lab Elf', 1)], 1); s.will(/block/i, () => [], 2, true); s.will(/block/i, () => [], 3, true);
    s.attack(['Michelangelo, Improviser']); s.show('attack'); chars(s, mi); s.settle(); s.block([['Lab Elf', 'Michelangelo, Improviser']]); dmg(s); s.settle(); s.show('after combat'); lives(s);
  },
  'R2-024': () => {
    const s = new Stage('R2-024', [{ battlefield: ['Dorothea, Vengeful Victim', 'Lab Bear', 'Plains', 'Plains', 'Island', 'High Market'] }, {}]);
    const bear = bf(s, 'Lab Bear'), d = bf(s, 'Dorothea, Vengeful Victim');
    s.will(/block/i, () => [], 1, true); s.will(/order your/i, (q) => q.items.map((i) => i.id), 0, true);
    s.attack(['Dorothea, Vengeful Victim']); s.show('attack'); blk(s); s.show('blockers step');
    dmg(s); s.show('combat damage'); lives(s); s.settle(); s.to('main2'); s.show('main phase 2');
    alts(s, d);
    s.will(/Dorothea|Retribution|target|enchant/i, [bear]);
    s.put(d, 0, { alt: 'disturb' }, { pay: ['Plains', 'Plains', 'Island'] }); s.show('disturb on the stack'); s.settle(); s.show('resolved');
    s.to('next_turn'); s.to('next_turn'); s.show('your next turn');
    s.attack(['Lab Bear']); s.show('attack'); s.settle(); s.show('granted trigger resolved'); blk(s); dmg(s); s.show('damage'); lives(s); s.settle(); s.to('main2'); s.show('after combat');
    s.will(/sacrifice/i, () => [bear]);
    s.use('High Market', 1); s.show('Market'); s.settle(); s.show('end'); lives(s); alts(s, d);
  },
  'R2-025': () => {
    const s = new Stage('R2-025', [{ battlefield: ['Ilharg, the Raze-Boar', ...n(3, 'Forest')], hand: ['Nylea, Keen-Eyed', 'Beast Whisperer'], command: ['Esika, God of the Tree'] }, {}]);
    s.will(/block/i, () => [], 1, true);
    s.will(/onto the battlefield|Ilharg/i, (q) => (q.kind === 'may' ? true : [s.findAny('Nylea, Keen-Eyed', 0)]));
    s.attack(['Ilharg, the Raze-Boar']); s.show('attack'); s.settle(); s.show('trigger resolved'); { const ny = bf(s, 'Nylea, Keen-Eyed'); if (ny) chars(s, ny); }
    s.to('main2'); s.show('after damage'); lives(s);
    const bw = s.findAny('Beast Whisperer', 0); s.note(`cost ${s.cost(bw, 0)?.lines.join(' ')}`);
    s.put(bw, 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show('Whisperer'); { const ny = bf(s, 'Nylea, Keen-Eyed'); if (ny) chars(s, ny); }
    s.act({ kind: 'advance', seat: 0, until: 'end' }, 'goes to end step'); s.replies(); s.show('end step'); s.settle(); s.show('end'); hand(s);
  },
  'R2-026': () => {
    const s = new Stage('R2-026', [{ battlefield: ['Nylea, Keen-Eyed', ...n(4, 'Forest'), 'Plains', 'Island', 'Swamp', 'Mountain'], hand: ['Fist of Suns', 'Vaultborn Tyrant'], command: ['Scion of the Ur-Dragon'] }, {}]);
    const ny = bf(s, 'Nylea, Keen-Eyed');
    alts(s, 'Fist of Suns');
    s.put('Fist of Suns', 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show('Fist of Suns');
    alts(s, 'Vaultborn Tyrant');
    s.put('Vaultborn Tyrant', 0, { alt: 'other' }, { pay: ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'] }); s.show('Tyrant cast'); s.settle(); s.show('end'); lives(s); hand(s); chars(s, ny);
  },
  'R2-027': () => {
    const s = new Stage('R2-027', [{ battlefield: ['Voja, Jaws of the Conclave', 'Gyre Sage', ...n(4, 'Forest')], hand: ['Michelangelo, Improviser', 'Deflecting Swat', 'Hardened Scales'] }, { battlefield: ['Kambal, Profiteering Mayor'], hand: ['Deadly Rollick'] }, { battlefield: ['Lab Dragon'] }]);
    cmdr(s, 'Voja, Jaws of the Conclave'); cmdr(s, 'Kambal, Profiteering Mayor', 1);
    const sage = bf(s, 'Gyre Sage'), dr = bf(s, 'Lab Dragon', 2);
    s.will(/order your/i, (q) => q.items.map((i) => i.id), 0, true);
    s.put('Michelangelo, Improviser', 0, {}, { pay: n(4, 'Forest') }); s.resolveTop(); s.show('Michelangelo resolved, evolve on the stack');
    s.pass(1); s.will(/Rollick/i, [sage], 1);
    s.put('Deadly Rollick', 1, { alt: 'other' }); s.show("Opp's Rollick");
    s.pass(2); alts(s, 'Deflecting Swat', 0);
    s.will(/Swat/i, (q) => (q.kind === 'may' ? true : [q.among.find((i) => s.label(i) === 'Deadly Rollick')]), 0);
    s.put('Deflecting Swat', 0, { alt: 'other' }); s.show('Swat on the stack');
    s.will(/choose new targets for target spell or ability\?/i, true, 0); s.will(/new target for/i, [dr], 0);
    s.resolveTop(); s.show('Swat resolved'); s.resolveTop(); s.show('Rollick resolved'); s.resolveTop(); s.show('evolve resolved'); s.settle(); chars(s, sage);
    s.abilities('Gyre Sage');
    s.use(sage, s.behaviourOf(s.t.cards[sage].defId).faces[0].abilities.findIndex((a) => a.kind === 'activated'), 0); s.show('Sage tapped for mana');
    s.put('Hardened Scales', 0, {}, { pay: [] }); s.show('Scales cast'); s.settle(); s.show('end');
  },
  'R2-028': () => {
    const s = new Stage('R2-028', [{ battlefield: ['Beast Whisperer', ...n(8, 'Forest')], hand: ['Realmwalker', 'Solemn Simulacrum'], library: ['Forest', 'Cemetery Prowler', 'Forest', 'Lab Bear'], command: ['Voja, Jaws of the Conclave'] }, { graveyard: ['Noxious Gearhulk'] }, {}]);
    s.will(/type/i, 'Wolf', 0);
    s.put('Realmwalker', 0, {}, { pay: n(3, 'Forest') }); s.show('Realmwalker cast'); s.resolveTop(); s.show("Whisperer's trigger resolved"); hand(s); s.resolveTop(); s.show('Realmwalker resolved'); s.settle();
    const cp = s.t.players[0].zones.library[0];
    s.note(`top: ${s.name(cp)}; cost ${s.cost(cp, 0)?.lines.join(' ')}`);
    s.will(/graveyard|Prowler|exile/i, (q) => (q.kind === 'may' ? true : [q.among.find((i) => s.name(i) === 'Noxious Gearhulk')]), 0);
    s.put(cp, 0, {}, { pay: n(3, 'Forest') }); s.show('Prowler cast'); s.resolveTop(); hand(s); s.resolveTop(); s.show('Prowler resolved'); s.settle(); s.show('enters ability resolved');
    const lb = s.t.players[0].zones.library[0];
    s.note(`top: ${s.name(lb)}`);
    const save = s.t;
    s.put(lb, 0, {}, { pay: n(2, 'Forest') }); s.show('after try');
    s.note('(script) state restored to before that try, so the line can go on'); s.t = save;
    const so = s.findAny('Solemn Simulacrum', 0); s.note(`Solemn cost ${s.cost(so, 0)?.lines.join(' ')}`);
    s.will(/search|Solemn/i, (q) => (q.kind === 'may' ? false : []), 0, true);
    s.put(so, 0, {}, { pay: n(2, 'Forest') }); s.show('Solemn cast'); s.settle(); s.show('end'); hand(s);
  },

});
