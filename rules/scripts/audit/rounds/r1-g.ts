// @ts-nocheck: a transcript script, run with tsx
import { Stage, play } from '../stage';
import { altCosts } from '../../../engine/altCosts';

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
/** One 'advance' with only what it asks answered. */
const step = (s: Stage, until: string) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until: until as never }, `goes to ${until}`); s.replies(); return s; };
const hand = (s: Stage, seat = 0) => s.note(`${s.t.players[seat].name} hand (${s.t.players[seat].zones.hand.length}): ${s.t.players[seat].zones.hand.map((i) => s.name(i)).join(', ') || 'empty'}`);
const chars = (s: Stage, iid: string) => s.note(`${s.name(iid)} chars: ${JSON.stringify(s.chars(iid))}`);
const lib = (s: Stage, seat = 0, n = 6) => s.note(`${s.t.players[seat].name} library top: ${s.t.players[seat].zones.library.slice(0, n).map((i) => s.name(i)).join(', ')} ... (${s.t.players[seat].zones.library.length} cards); bottom 4: ${s.t.players[seat].zones.library.slice(-4).map((i) => s.name(i)).join(', ')}`);
const bf = (s: Stage, name: string, seat = 0) => s.find(name, seat, 'battlefield');
const commander = (s: Stage, iid: string) => { s.t = { ...s.t, cards: { ...s.t.cards, [iid]: { ...s.t.cards[iid], commander: true } } }; s.note(`setup: ${s.name(iid)} marked as the commander`); };

const offered = (s: Stage, name: string, seat = 0) => s.note(`alternative costs offered for ${name}: ${JSON.stringify(altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, seat as never, s.findAny(name, seat as never)).map((a) => ({ alt: a.alt, label: a.label, mana: a.mana })))}`);
const mana = (s: Stage, when: string) => s.note(`unspent mana ${when}: pool ${JSON.stringify(s.snap?.pool?.['0'] ?? {})}; kept ${JSON.stringify(s.snap?.keptMana?.['0'] ?? null)}; tied ${JSON.stringify(s.snap?.tied?.['0'] ?? [])}`);
const dmg = (s: Stage) => s.note(`damage marked: ${Object.entries(s.snap?.overlay.damage ?? {}).filter(([, n]) => n).map(([i, n]) => `${s.name(i)} ${n}`).join(', ') || 'none'}`);

play({
  'R1-166': () => {
    const s = new Stage('R1-166', [{ battlefield: ['Surly Badgersaur', 'Mountain', 'Mountain'], hand: ['Thrill of Possibility', 'Lab Relic'] }, {}, { battlefield: ['Lab Bear'] }, {}]);
    s.will(/discard/i, ['Lab Relic']); s.will(/Badgersaur/i, ['Lab Bear']);
    s.put('Thrill of Possibility', 0, {}, { pay: ['Mountain', 'Mountain'] }); s.show("Thrill cast, Badgersaur's trigger on the stack"); hand(s);
    one(s); s.show('trigger resolved, Thrill still on the stack'); hand(s); dmg(s); chars(s, bf(s, 'Surly Badgersaur'));
    s.settle(); s.show('Thrill resolved'); hand(s);
  },
  'R1-167': () => {
    const s = new Stage('R1-167', [{ battlefield: ['Vito, Thorn of the Dusk Rose', 'Blood Artist', 'Lab Bear', ...Array(5).fill('Swamp')] }, { battlefield: ['Lab Bear'] }]);
    s.will(/block with which/i, ['Lab Bear'], 1, true); s.will(/blocks which attacker/i, /Lab Bear/, 1, true);
    s.will(/Blood Artist/i, ['p1'], 0, true); s.will(/Vito/i, ['p1'], 0, true);
    s.will(/order your triggers/i, (q: any) => { const l = q.items; return [...l.filter((i: any) => /Blood Artist/.test(i.label)), ...l.filter((i: any) => !/Blood Artist/.test(i.label))].map((i: any) => i.id); }, 0, true);
    s.use('Vito, Thorn of the Dusk Rose', 1, 0, { pay: Array(5).fill('Swamp') }); s.settle(); s.show('lifelink granted');
    s.attack(['Vito, Thorn of the Dusk Rose', 'Lab Bear']); s.block([['Lab Bear', 'Lab Bear']]); s.show('blocks');
    if (s.t.step !== 'combat_damage' && !s.snap?.stack.items.length) step(s, 'combat_damage');
    s.show('combat damage dealt, triggers'); s.settle(); s.show('stack empty');
  },
  'R1-168': () => {
    const s = new Stage('R1-168', [{ battlefield: ['Lab Bear', ...Array(5).fill('Forest')], hand: ['Inscription of Abundance'] }, { battlefield: ['Surly Badgersaur'] }]);
    s.will(/which player/i, ['p0']); s.will(/counters on/i, ['Lab Bear']); s.will(/fights/i, ['Lab Bear']); s.will(/fights/i, ['Surly Badgersaur']);
    s.note(`cost kicked: ${JSON.stringify(s.cost(s.find('Inscription of Abundance'), 0, { kicked: 1 })?.lines)}`);
    s.put('Inscription of Abundance', 0, { kicked: 1 }, { modes: [0, 1, 2], pay: Array(5).fill('Forest') }); s.show('on the stack');
    s.settle(); s.show('resolved'); dmg(s); if (s.zoneOf(s.find('Lab Bear')) === 'battlefield') chars(s, bf(s, 'Lab Bear'));
  },
  'R1-169': () => {
    const s = new Stage('R1-169', [{ battlefield: ['Mountain', 'Mountain', 'Mountain'], hand: ['Frantic Scapegoat', 'Thrill of Possibility', 'Lab Relic'] }, { battlefield: ['Island'], hand: ['Swan Song'] }]);
    s.put('Frantic Scapegoat', 0, {}, { pay: ['Mountain'] }); s.settle(); s.show('Scapegoat and its enters trigger resolved'); chars(s, bf(s, 'Frantic Scapegoat'));
    s.will(/discard/i, ['Lab Relic']); s.will(/target.*Swan Song|Swan Song.*target/i, ['Thrill of Possibility'], 1);
    s.will(/suspect/i, true);
    s.put('Thrill of Possibility', 0, {}, { pay: ['Mountain', 'Mountain'] }); s.show('Thrill on the stack');
    s.pass(); s.put('Swan Song', 1, {}, { pay: ['Island'] }); s.show('Swan Song on the stack');
    one(s); s.show("Swan Song resolved, Scapegoat's trigger"); hand(s);
    s.settle(); s.show('end'); hand(s);
    s.note('Scapegoat and Bird:'); chars(s, bf(s, 'Frantic Scapegoat'));
    for (const i of s.t.players[0].zones.battlefield) if (/Bird/.test(s.name(i))) chars(s, i);
  },
  'R1-170': () => {
    const s = new Stage('R1-170', [{ battlefield: ['Lab Bear', 'Plains', 'Swamp', 'Swamp'], hand: ['Anguished Unmaking'] }, { battlefield: ['Blood Artist', 'Forest', 'Forest'], hand: ['Inscription of Abundance'] }]);
    s.will(/Anguished Unmaking/i, ['Blood Artist'], 0);
    s.will(/kick/i, false, 1); s.will(/fights/i, ['Blood Artist'], 1); s.will(/fights/i, ['Lab Bear'], 1);
    s.will(/Blood Artist/i, ['p0'], 1);
    s.put('Anguished Unmaking', 0, {}, { pay: ['Plains', 'Swamp', 'Swamp'] }); s.show('Unmaking on the stack');
    s.pass(); s.put('Inscription of Abundance', 1, {}, { modes: [2], pay: ['Forest', 'Forest'] }); s.show('Inscription on the stack');
    one(s); s.show("Inscription resolved, Blood Artist's trigger"); dmg(s);
    one(s); s.show('Blood Artist trigger resolved');
    s.settle(); s.show('Unmaking done');
  },
  'R1-171': () => {
    const s = new Stage('R1-171', [{ battlefield: ['Ambush Commander', 'Quirion Ranger', 'Forest', 'Forest', 'Forest'] }, {}]);
    const [A, B, C] = s.all('Forest');
    s.note(`A=${A} B=${B} C=${C}`); chars(s, B);
    s.act({ kind: 'activate', seat: 0, iid: A, index: 0 } as never, 'taps Forest A for mana'); s.replies();
    s.act({ kind: 'activate', seat: 0, iid: B, index: 0 } as never, 'taps Forest B for mana'); s.replies(); s.show('A and B tapped');
    s.will(/return|Forest/i, [A]); s.will(/Quirion Ranger/i, [B]);
    s.use('Quirion Ranger', 0, 0, { pay: 'self' }); s.show('Ranger ability on the stack'); s.settle(); s.show('resolved');
    s.act({ kind: 'activate', seat: 0, iid: B, index: 0 } as never, 'taps Forest B again'); s.replies(); s.show('three floating');
    s.will(/sacrifice|Elf/i, (q: any) => { s.note(`sacrifice offered: ${q.among?.map((i: string) => s.name(i) + ' ' + i).join(', ')}`); return [B]; });
    s.will(/Ambush Commander/i, ['Ambush Commander']);
    s.use('Ambush Commander', 1, 0, { pay: [] }); s.show('Commander ability on the stack'); s.settle(); s.show('resolved'); chars(s, bf(s, 'Ambush Commander'));
    s.note('second Quirion Ranger activation, returning Forest C'); s.will(/return|Forest/i, [C]); s.will(/Quirion Ranger/i, [bf(s, 'Quirion Ranger')]);
    s.use('Quirion Ranger', 0, 0, { pay: 'self' }); s.show('after second activation attempt'); s.settle(); hand(s);
    s.land('Forest'); s.settle(); s.show('Forest A played');
    const a = s.t.players[0].zones.battlefield.find((i) => s.name(i) === 'Forest' && !s.t.cards[i].tapped && i !== C) ?? A;
    s.note(`Forest just played: ${a}`); chars(s, a);
    s.act({ kind: 'activate', seat: 0, iid: a, index: 0 } as never, 'taps the just played Forest for mana'); s.replies(); s.show('end');
  },
  'R1-172': () => {
    const s = new Stage('R1-172', [{ battlefield: ['Mindslaver', 'Swamp', 'Swamp', 'Swamp', 'Swamp'] }, { battlefield: ['Toph, Earthbending Master', 'Lab Bear', 'Forest', 'Forest'], hand: ['Forest'] }, {}, {}]);
    s.will(/Mindslaver/i, ['p1']);
    s.use('Mindslaver', 0, 0, { pay: Array(4).fill('Swamp') }); s.show('Mindslaver on the stack'); s.settle(); s.show('Mindslaver resolved');
    s.to('next_turn'); s.show("Opp's turn");
    s.note('You try to make Opp play the Forest (action by seat 0 on Opp card)');
    const f = s.t.players[1].zones.hand.find((i) => s.name(i) === 'Forest');
    const ok = s.act({ kind: 'play_land', seat: 0, iid: f! }, "You play Opp's Forest for Opp");
    if (!ok) { s.note('CHANGED: refused for seat 0; Opp seat makes the play itself from here'); s.act({ kind: 'play_land', seat: 1, iid: f! }, "Opp plays Forest"); }
    s.replies(); s.show('Forest played, landfall'); s.settle(); s.show('landfall resolved');
    s.will(/Toph|earthbend/i, (q: any) => { s.note(`earthbend targets offered: ${q.among?.map((i: string) => s.name(i) + '(' + s.t.players[s.t.cards[i].controller].name + ')').join(', ')}`); return [q.among.find((i: string) => s.name(i) === 'Forest' && s.t.cards[i].controller === 1)]; });
    s.will(/block with which/i, [], 2, true);
    s.attack([['Lab Bear', 2]]); s.show('attack, Toph trigger'); one(s); s.show('earthbend resolved');
    for (const i of s.t.players[1].zones.battlefield) if (s.name(i) === 'Forest' && Object.values(s.t.cards[i].counters).some(Boolean)) chars(s, i);
    s.replies(); if (s.t.step !== 'combat_damage' && s.t.step !== 'main2') step(s, 'combat_damage'); s.show('damage');
    s.to('next_turn'); s.show("Opp's turn over");
  },
  'R1-173': () => {
    const s = new Stage('R1-173', [{ battlefield: ['Vaultborn Tyrant', 'Swamp', 'Swamp', 'Swamp'], hand: ['Victimize'], graveyard: ['Wolverine Riders', 'Blood Artist'] }, {}, {}]);
    s.will(/target for Victimize/i, ['Wolverine Riders', 'Blood Artist']); s.will(/target for Victimize/i, ['Blood Artist']);
    s.will(/sacrifice/i, ['Vaultborn Tyrant']);
    s.put('Victimize', 0, {}, { pay: ['Swamp', 'Swamp', 'Swamp'] }); s.show('Victimize on the stack');
    one(s); s.show('Victimize resolved, triggers');
    s.settle(); s.show('all triggers resolved'); hand(s);
    for (const i of s.t.players[0].zones.battlefield) if (s.name(i) !== 'Swamp') chars(s, i);
  },
  'R1-174': () => {
    const s = new Stage('R1-174', [{ battlefield: ['Ilharg, the Raze-Boar'], hand: ['Galactus, Devourer of Worlds'], library: ['Lab Relic', 'Lab Bear', 'Lab Elf'] }, { battlefield: ['Lab Dragon', ...Array(4).fill('Swamp')], hand: ['Deadly Rollick'] }]);
    s.will(/block with which/i, [], 1, true);
    s.will(/Ilharg.*(put|which)|put.*onto the battlefield/i, ['Galactus, Devourer of Worlds']);
    s.will(/target for Galactus/i, ['Lab Dragon']); s.will(/target for Deadly Rollick/i, ['Ilharg, the Raze-Boar'], 1);
    s.will(/third from the top|library/i, true, 0);
    lib(s);
    s.attack(['Ilharg, the Raze-Boar']); s.show("Ilharg's trigger on the stack");
    one(s); s.show("Ilharg's trigger resolved, Galactus's trigger"); chars(s, bf(s, 'Galactus, Devourer of Worlds'));
    s.pass(); s.put('Deadly Rollick', 1, {}, { pay: Array(4).fill('Swamp') }); s.show('Rollick on the stack');
    one(s); s.show("Rollick resolved, Ilharg's leave trigger");
    one(s); s.show("Ilharg's leave trigger resolved"); lib(s);
    one(s); s.show("Galactus's trigger resolved");
    if (s.t.step !== 'combat_damage' && s.t.step !== 'main2') step(s, 'combat_damage'); s.settle(); s.show('combat damage');
    step(s, 'end'); s.show('end step'); s.settle(); s.show('end step resolved'); hand(s); lib(s);
  },
  'R1-175': () => {
    const s = new Stage('R1-175', [{ battlefield: ['Bow of Nylea', 'Surrak and Goreclaw', 'Forest', 'Forest', 'Forest'], hand: ['Quirion Ranger'] }, { battlefield: ['Kogla, the Titan Ape'] }]);
    s.abilities('Bow of Nylea');
    s.will(/block with which/i, ['Kogla, the Titan Ape'], 1); s.will(/blocks which attacker/i, /Quirion/, 1);
    s.will(/assign|damage.*(among|to)/i, (q: any) => { if (q.kind === 'divide') { s.note(`divide parts: ${q.parts.map((p: any) => p.label).join(' | ')} preset ${q.preset}`); return q.parts.map((p: any) => (/Kogla/.test(p.label) ? 1 : 1)); } if (q.kind === 'choose_option') { s.note(`damage options: ${q.options.join(' | ')}`); const k = q.options.findIndex((o: string) => /assign|change|choose/i.test(o)); return k < 0 ? 0 : k; } return q.preset ?? 0; }, 0, true);
    s.put('Quirion Ranger', 0, {}, { pay: ['Forest'] }); s.settle(); s.show('Ranger entered, Surrak trigger resolved'); chars(s, bf(s, 'Quirion Ranger'));
    s.attack(['Quirion Ranger']); s.show('attacking'); chars(s, bf(s, 'Quirion Ranger'));
    s.block([['Kogla, the Titan Ape', 'Quirion Ranger']]); s.show('blocked');
    if (s.t.step !== 'combat_damage' && s.t.step !== 'main2') step(s, 'combat_damage'); s.settle(); s.show('after damage');
    s.to('main2'); chars(s, bf(s, 'Bow of Nylea'));
    s.will(/Bow of Nylea.*choose|choose.*Bow of Nylea|mode/i, /bottom|graveyard/i); s.will(/target.*Bow|Bow.*target/i, ['Quirion Ranger']);
    s.use('Bow of Nylea', 1, 0, { pay: ['Forest', 'Forest'] }); s.show('Bow on the stack'); s.settle(); s.show('Bow resolved'); lib(s);
  },
  'R1-176': () => {
    const s = new Stage('R1-176', [{ command: ['Skullbriar, the Walking Grave'], battlefield: [...Array(6).fill('Swamp'), 'Forest', 'Forest'], graveyard: ['Daring Fiendbonder'] }, { battlefield: Array(4).fill('Swamp'), hand: ['Deadly Rollick'] }]);
    s.put('Skullbriar, the Walking Grave', 0, {}, { from: 'command', pay: ['Swamp', 'Forest'] }); s.settle(); s.show('Skullbriar resolved');
    s.will(/target for Daring/i, ['Skullbriar, the Walking Grave']);
    s.use('Daring Fiendbonder', 2, 0, { zone: 'graveyard', pay: ['Swamp', 'Swamp'] }); s.show('Fiendbonder ability on the stack'); s.settle(); s.show('counter'); chars(s, bf(s, 'Skullbriar, the Walking Grave'));
    s.will(/target for Deadly Rollick/i, ['Skullbriar, the Walking Grave'], 1, true);
    s.act({ kind: 'hold', seat: 1 } as never, 'Opp raises a hand');
    s.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' }, 'goes to beginning_of_combat'); s.replies();
    s.note(`step ${s.t.step}, priority seat ${s.snap?.stack.priority}`);
    offered(s, 'Deadly Rollick', 1);
    s.note('Opp first tries to cast Deadly Rollick for free');
    s.put('Deadly Rollick', 1, { free: true }, { pay: 'self', hold: true }); s.show('after the free attempt');
    if (s.snap?.pending) s.act({ kind: 'cancel', seat: s.snap.pending.seat }, 'cancel');
    if (s.zoneOf(s.find('Deadly Rollick', 1)) !== 'hand') s.note('the free attempt was accepted');
    s.will(/command zone|command/i, true, 0);
    s.put('Deadly Rollick', 1, {}, { pay: Array(4).fill('Swamp') }); s.show('Rollick on the stack');
    one(s); s.show('Rollick resolved'); s.settle(); s.show('after the command zone choice');
    const k = s.find('Skullbriar, the Walking Grave'); s.note(`Skullbriar zone ${s.zoneOf(k)} counters ${JSON.stringify(s.t.cards[k].counters)}`);
    s.note(`cost of the second cast: ${JSON.stringify(s.cost(k, 0)?.lines)}`);
    s.put('Skullbriar, the Walking Grave', 0, {}, { from: 'command', pay: ['Swamp', 'Swamp', 'Swamp', 'Forest'] }); s.settle(); s.show('second cast resolved');
    if (s.all('Skullbriar, the Walking Grave').length) { chars(s, bf(s, 'Skullbriar, the Walking Grave')); s.attack(['Skullbriar, the Walking Grave']); s.settle(); s.show('attacks'); }
  },
  'R1-176b': () => {
    const s = new Stage('R1-176b', [{ battlefield: ['Skullbriar, the Walking Grave'] }, { battlefield: Array(4).fill('Swamp'), hand: ['Deadly Rollick'] }]);
    commander(s, bf(s, 'Skullbriar, the Walking Grave'));
    s.note('probe for R1-176: the free attempt carried through to the end (the action is sent with free: true, although the phone lists no free way)');
    s.will(/command zone/i, true, 0); s.will(/target for Deadly Rollick/i, ['Skullbriar, the Walking Grave'], 1, true);
    s.act({ kind: 'hold', seat: 1 } as never, 'Opp raises a hand'); s.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' }, 'goes to beginning_of_combat');
    s.put('Deadly Rollick', 1, { free: true }, { pay: 'self' }); s.show('after the free attempt was completed'); s.settle(); s.show('it resolved');
  },
  'R1-177': () => {
    const s = new Stage('R1-177', [{ battlefield: ['Pyreheart Wolf', 'Wargling', 'Lab Dragon'] }, { battlefield: ['Lab Bear', 'Lab Bear'] }]);
    const [b1, b2] = s.all('Lab Bear', 1);
    s.will(/order your triggers/i, (q: any) => q.items.map((i: any) => i.id), 0, true);
    s.attack(['Pyreheart Wolf', 'Wargling']); s.show('attack triggers'); one(s); one(s); s.show('triggers resolved');
    const W = bf(s, 'Wargling'), P = bf(s, 'Pyreheart Wolf'); chars(s, W); chars(s, P);
    for (let i = 0; i < 6 && !/block with which/i.test(s.question?.text ?? '') && s.snap?.stack.priority != null; i++) s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass');
    s.note('Opp tries to block Wargling with a single Lab Bear');
    s.reply([b1]); if (/which attacker/i.test(s.question?.text ?? '')) s.reply(/Wargling/);
    s.show('after the single block attempt');
    s.note('Opp blocks Pyreheart Wolf with both Bears');
    s.will(/damage/i, (q: any) => { if (q.kind === 'divide') { s.note(`divide: ${q.total} among ${q.parts.map((p: any) => p.label).join(' | ')} preset ${q.preset}`); return q.parts.map((_: any, i: number) => (i === 0 ? 1 : 0)); } s.note(`damage question ${q.kind}: ${q.options?.join(' | ')}`); return 0; }, 0, true);
    if (/block with which/i.test(s.question?.text ?? '')) { s.reply([b1, b2]); while (/which attacker/i.test(s.question?.text ?? '')) s.reply(/Pyreheart/); }
    else s.act({ kind: 'advance', seat: 0, until: 'declare_blockers', blockers: [{ blocker: b1, attacker: P }, { blocker: b2, attacker: P }] }, 'blocks: both Lab Bears block Pyreheart Wolf');
    s.show('blocks');
    s.replies(); if (s.t.step !== 'combat_damage' && s.t.step !== 'main2') step(s, 'combat_damage'); s.show('after damage'); s.settle(); s.show('undying resolved, combat done'); dmg(s);
    if (s.all('Pyreheart Wolf').length) chars(s, bf(s, 'Pyreheart Wolf'));
  },
  'R1-178': () => {
    const s = new Stage('R1-178', [{ battlefield: ['Ozai, the Phoenix King', 'Lab Elf', ...Array(12).fill('Swamp')], hand: ['The Rise of Sozin // Fire Lord Sozin'] }, { battlefield: ['Lab Bear', 'Kogla, the Titan Ape'] }]);
    s.will(/block with which/i, [], 1, true);
    const sw = s.all('Swamp');
    s.put('The Rise of Sozin // Fire Lord Sozin', 0, {}, { pay: Array(6).fill('Swamp') }); s.show('Saga cast'); one(s); s.show('Saga entered, chapter I on the stack');
    for (const i of sw.filter((x) => !s.t.cards[x].tapped)) s.act({ kind: 'activate', seat: 0, iid: i, index: 0 } as never, 'taps a Swamp for {B}');
    mana(s, 'before chapter I resolves'); chars(s, bf(s, 'Ozai, the Phoenix King'));
    one(s); s.show('chapter I resolved'); mana(s, 'after chapter I');
    s.attack(['Ozai, the Phoenix King']); s.show('attacking, firebending'); mana(s, 'on attacking'); one(s); s.show('firebending resolved'); mana(s, 'after firebending'); chars(s, bf(s, 'Ozai, the Phoenix King'));
    s.to('main2'); s.show('damage'); mana(s, 'after damage');
    s.to('main2'); s.show('main phase 2'); mana(s, 'in main phase 2');
  },
  'R1-179': () => {
    const s = new Stage('R1-179', [{ battlefield: ['Kogla, the Titan Ape', 'Masked Vandal', ...Array(4).fill('Forest')], graveyard: ['Lab Bear'] }, { battlefield: ['Bow of Nylea'] }, { battlefield: ['Lab Relic', 'Mindslaver'] }]);
    s.will(/target for Kogla/i, (q: any) => { s.note(`first Kogla target offered: ${q.among.map((i: string) => s.name(i)).join(', ')}`); return [q.among.find((i: string) => s.name(i) === 'Masked Vandal')]; });
    s.use('Kogla, the Titan Ape', 2, 0, { pay: ['Forest', 'Forest'] }); s.settle(); s.show('Kogla ability resolved'); hand(s); chars(s, bf(s, 'Kogla, the Titan Ape'));
    s.will(/target for Masked Vandal/i, ['Lab Relic']); s.will(/Masked Vandal/i, true); s.will(/exile.*graveyard|graveyard.*exile|Masked Vandal/i, ['Lab Bear']);
    s.put('Masked Vandal', 0, {}, { pay: ['Forest', 'Forest'] }); one(s); s.show('Vandal entered, trigger on the stack');
    s.settle(); s.show('Vandal trigger resolved');
    s.will(/target for Kogla/i, (q: any) => { s.note(`attack trigger targets offered: ${q.among.map((i: string) => s.name(i) + '(' + s.t.players[s.t.cards[i].controller].name + ')').join(', ')}`); return [q.among.find((i: string) => s.name(i) === 'Bow of Nylea')]; });
    s.will(/block with which/i, [], 1, true);
    s.attack(['Kogla, the Titan Ape']); s.show('attack trigger'); one(s); s.show('trigger resolved');
    s.to('main2'); s.show('damage');
  },
  'R1-180': () => {
    const s = new Stage('R1-180', [{ battlefield: ['Wolverine Riders', 'Reclamation Sage', 'Island', 'Island', ...Array(5).fill('Forest')], hand: ['Mists of Lórien'] }, { battlefield: ['Starfleet Communicator', 'Blood Artist', 'Mindslaver'] }]);
    s.will(/target for Mists/i, ['Starfleet Communicator']); s.will(/new target|copy|Mists/i, ['Blood Artist']);
    s.note('(the script cost line below leaves out replicate; the sources named are what is paid)');
    s.put('Mists of Lórien', 0, { replicated: 1 }, { pay: ['Island', 'Island', 'Forest', 'Forest'] }); s.show('Mists cast, replicate trigger');
    one(s); s.show('replicate resolved, copy on the stack'); one(s); s.show('copy resolved'); hand(s, 1); hand(s);
    one(s); s.show('original resolved'); hand(s, 1); hand(s);
    s.will(/order your triggers/i, (q: any) => q.items.map((x: any) => x.id), 0, true);
    s.will(/target for Reclamation Sage/i, ['Mindslaver']); s.will(/destroy|Reclamation Sage/i, true); s.will(/target for Wolverine/i, ['Reclamation Sage']);
    s.put('Reclamation Sage', 0, {}, { pay: ['Forest', 'Forest', 'Forest'] }); one(s); s.show('Sage entered, triggers'); s.settle(); s.show('both resolved'); hand(s);
  },
  'R1-181': () => {
    const s = new Stage('R1-181', [{ battlefield: ['Ragavan, Nimble Pilferer', 'Mari, the Killing Quill', 'Mindslaver', 'Swamp', 'Swamp'], hand: ['Takenuma, Abandoned Mire'], library: ['Lab Relic', 'Lab Dragon', 'Swan Song'] }, {}]);
    s.will(/return|Takenuma/i, (q: any) => { s.note(`offered to return: ${q.among?.map((i: string) => s.name(i)).join(', ')}`); return [q.among.find((i: string) => s.name(i) === 'Lab Dragon')]; });
    s.use('Takenuma, Abandoned Mire', 1, 0, { zone: 'hand', pay: ['Swamp', 'Swamp'] }); s.show('channel on the stack'); s.settle(); s.show('resolved'); hand(s);
  },
  'R1-182': () => {
    const s = new Stage('R1-182', [{ battlefield: ['Mari, the Killing Quill', 'Ragavan, Nimble Pilferer', 'Lab Bear'] }, { battlefield: ['Lab Elf'], library: ['Blood Artist'] }]);
    s.will(/block with which/i, ['Lab Elf'], 1); s.will(/blocks which attacker/i, /Lab Bear/, 1);
    const rank = (l: string) => (/Ragavan/.test(l) ? 1 : /exile/i.test(l) && /Mari/.test(l) ? 2 : 0);
    s.will(/order your triggers/i, (q: any) => [...q.items].sort((a: any, b: any) => rank(a.label) - rank(b.label)).map((x: any) => x.id), 0, true);
    s.will(/hit counter|remove|Mari/i, (q: any) => { if (q.kind === 'may') return true; if (q.kind === 'choose_option') { s.note(`options: ${q.options.join(' | ')}`); return Math.max(0, q.options.findIndex((o: string) => /Elf/.test(o))); } s.note(`offered: ${q.among?.map((i: string) => s.name(i)).join(', ')}`); return [q.among.find((i: string) => s.name(i) === 'Lab Elf') ?? q.among[0]]; }, 0, true);
    s.attack(['Mari, the Killing Quill', 'Ragavan, Nimble Pilferer', 'Lab Bear']); s.show('blocks');
    if (s.t.step !== 'combat_damage' && !s.snap?.stack.items.length) step(s, 'combat_damage');
    s.show('after damage, triggers on the stack');
    one(s); s.show('top resolved'); for (const i of s.t.players[1].zones.exile) s.note(`exiled ${s.name(i)} counters ${JSON.stringify(s.t.cards[i].counters)}`);
    one(s); s.show('second resolved'); for (const i of s.t.players[1].zones.exile) s.note(`exiled ${s.name(i)} counters ${JSON.stringify(s.t.cards[i].counters)}`);
    one(s); s.show('third resolved'); hand(s); for (const i of s.t.players[1].zones.exile) s.note(`exiled ${s.name(i)} counters ${JSON.stringify(s.t.cards[i].counters)}`);
    s.to('main2'); s.show('main phase 2');
    const ba = s.t.players[1].zones.exile.find((i) => s.name(i) === 'Blood Artist');
    if (ba) { s.put(ba, 0, {}, { pay: ['Treasure:B', 'Treasure:B'] }); s.settle(); s.show('Blood Artist cast'); const b = s.t.players[0].zones.battlefield.find((i) => s.name(i) === 'Blood Artist'); if (b) chars(s, b); } else s.note('no Blood Artist in exile');
  },
  'R1-183': () => {
    const s = new Stage('R1-183', [{ battlefield: ['Lab Dragon', ...Array(6).fill('Forest')], hand: ['The Legend of Kyoshi // Avatar Kyoshi'] }, { battlefield: ['Lab Bear', 'Plains'], hand: ['Path to Exile'] }]);
    const noAttack = () => s.will(/with which creatures/i, [], undefined, true);
    noAttack();
    const F = s.all('Forest')[0];
    s.will(/target for The Legend/i, [F], 0, true);
    s.put('The Legend of Kyoshi // Avatar Kyoshi', 0, {}, { pay: Array(6).fill('Forest') }); s.settle(); s.show('turn 3: chapter I resolved'); hand(s);
    s.to('next_turn'); s.show("turn 4, Opp's"); s.to('next_turn'); s.show('turn 5: after chapter II'); hand(s); chars(s, F);
    s.to('next_turn'); s.show("turn 6, Opp's"); s.to('next_turn'); s.show('turn 7: after chapter III'); hand(s);
    const k = s.t.players[0].zones.battlefield.find((i) => /Kyoshi/.test(s.name(i)));
    if (k) { chars(s, k); s.note('trying Avatar Kyoshi mana ability'); s.use(k, 1, 0, { face: 1, pay: 'self' }); }
    s.rules = s.rules.filter((r) => !/with which/.test(String(r.when)));
    s.will(/block with which/i, [], 1);
    s.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' }, 'goes to beginning_of_combat'); s.replies();
    s.act({ kind: 'hold', seat: 1 } as never, 'Opp raises a hand (to get priority after attackers)');
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: F, defender: 1 }] }, 'attacks with the Forest alone');
    if (!s.chars(F).attacking && s.snap?.stack.priority === 1) s.act({ kind: 'pass', seat: 1 }, 'pass (still before attackers)');
    if (/with which creatures/i.test(s.question?.text ?? '')) { s.act({ kind: 'hold', seat: 1 } as never, 'Opp raises a hand again'); s.reply([F]); }
    s.note(`now step ${s.t.step}, priority seat ${s.snap?.stack.priority}, asked: ${s.question?.text ?? 'nothing'}, Forest attacking: ${s.chars(F).attacking}`);
    if (s.chars(F).attacking && !s.question && s.snap?.stack.priority === 0) s.pass();
    s.show('attacking with the Forest'); chars(s, F);
    s.note(`Opp tries Path to Exile on the attacking Forest (priority seat ${s.snap?.stack.priority}, asked: ${s.question?.text ?? 'nothing'})`);
    s.put('Path to Exile', 1, {}, { pay: ['Plains'], hold: true }); if (/Path/.test(s.question?.text ?? '')) { s.reply({ raw: [F] }); if (/Path/.test(s.question?.text ?? '')) s.act({ kind: 'cancel', seat: s.snap!.pending!.seat }, 'cancel'); }
    s.show('after the Path attempt');
    s.rules = s.rules.filter((r) => !/block with/.test(String(r.when)));
    s.will(/block with which/i, ['Lab Bear'], 1); s.will(/blocks which attacker/i, /Forest/, 1);
    s.will(/divide/i, (q: any) => { s.note(`divide: ${q.total} among ${q.parts.map((p: any) => p.label).join(' | ')} preset ${q.preset}`); return [2, 4]; });
    if (/block with which/i.test(s.question?.text ?? '')) s.replies(); else s.block([['Lab Bear', F]]);
    s.show('blocked'); s.to('main2'); s.show('after combat'); dmg(s);
  },
  'R1-184': () => {
    const s = new Stage('R1-184', [{ battlefield: ['Tuvasa the Sunlit', 'Lab Bear', ...Array(5).fill('Plains')], hand: ['Elspeth Conquers Death'] }, { battlefield: ['Kogla, the Titan Ape', 'Lab Dragon', 'Plains', 'Plains', 'Plains'], hand: ['Path to Exile'] }]);
    const T = bf(s, 'Tuvasa the Sunlit');
    s.will(/target for Elspeth/i, ['Kogla, the Titan Ape']); s.will(/target for Elspeth/i, ['Tuvasa the Sunlit']);
    s.will(/Elspeth.*choose one/i, /\+1\/\+1/, 0, true);
    s.put('Elspeth Conquers Death', 0, {}, { pay: Array(5).fill('Plains') }); s.show('cast, Tuvasa trigger'); one(s); s.show('Tuvasa trigger resolved'); hand(s); s.settle(); s.show('Saga entered, chapter I resolved'); chars(s, T);
    s.will(/Combat damage/i, 'Deal combat damage', undefined, true); s.will(/block with which/i, ['Lab Dragon'], 1); s.will(/blocks which attacker/i, /Tuvasa/, 1); s.will(/with which creatures/i, [], undefined, true);
    s.rules.sort((a, b) => (/block/.test(String(a.when)) ? -1 : /block/.test(String(b.when)) ? 1 : 0));
    s.attack([T]); s.show('attack, blocked'); s.to('main2'); s.show('after combat');
    s.to('next_turn'); s.show("turn 4, Opp's"); s.to('next_turn'); s.show('turn 5: after chapter II');
    s.to('next_turn'); s.show("turn 6, Opp's main phase");
    s.will(/target for Path/i, ['Lab Bear'], 1); s.will(/search/i, false, 0);
    s.note(`cost of Path to Exile now: ${JSON.stringify(s.cost(s.find('Path to Exile', 1), 1)?.lines)}`);
    s.put('Path to Exile', 1, {}, { pay: ['Plains', 'Plains', 'Plains'] }); s.settle(); s.show('Path resolved');
    s.to('next_turn'); s.show('turn 7: after chapter III'); s.settle(); s.show('end'); if (s.zoneOf(T) === 'battlefield') chars(s, T);
  },
  'R1-185': () => {
    const s = new Stage('R1-185', [{ battlefield: ["Tilonalli's Summoner", 'Tomik, Izzet Sparkmage', ...Array(5).fill('Mountain')] }, {}]);
    const pick = (q: any) => { if (q.kind === 'number') return 3; if (q.kind === 'may') return true; if (q.kind === 'choose_option') { s.note(`options: ${q.options.join(' | ')}`); return Math.max(0, q.options.findIndex((o: string) => /\b3\b/.test(o))); } if (q.kind === 'pay') return { sources: s.sources(Array(4).fill('Mountain'), 0).map((x: any) => ({ iid: x.iid, index: x.index })) }; return 3; };
    s.will(/Summoner/i, pick, 0);s.will(/Summoner/i, pick, 0);s.will(/Summoner/i, pick, 0);
    s.attack(["Tilonalli's Summoner", 'Tomik, Izzet Sparkmage']); s.show('attack, trigger'); one(s); s.show('trigger resolved'); 
    chars(s, bf(s, 'Tomik, Izzet Sparkmage'));
    for (const i of s.t.players[0].zones.battlefield) if (/Elemental/.test(s.name(i))) chars(s, i);
    s.to('main2'); s.show('after damage'); step(s, 'end'); s.show('end step'); s.settle(); s.show('end step resolved');
  },
  'R1-186': () => {
    const s = new Stage('R1-186', [{ battlefield: ['Ajani, Nacatl Pariah // Ajani, Nacatl Avenger', 'Masked Vandal'] }, { battlefield: ['Lab Dragon', 'Plains'], hand: ['Path to Exile'] }]);
    s.will(/Combat damage/i, 'Deal combat damage', undefined, true); s.will(/block with which/i, ['Lab Dragon'], 1); s.will(/blocks which attacker/i, /Vandal/, 1);
    s.attack(['Masked Vandal']); s.show('attack and block');
    if (!s.snap?.stack.items.length) step(s, 'combat_damage');
    if (!s.snap?.stack.items.length) step(s, 'combat_damage');
    s.show("Ajani's trigger on the stack");
    s.will(/target for Path/i, ['Ajani, Nacatl Pariah // Ajani, Nacatl Avenger'], 1); s.will(/search/i, true, 0); s.will(/search/i, ['Forest'], 0); s.will(/Ajani/i, true, 0, true);
    if (s.snap?.stack.priority === 0) s.pass(); s.put('Path to Exile', 1, {}, { pay: ['Plains'] }); s.show('Path on the stack'); one(s); s.show('Path resolved'); s.settle(); s.show('Ajani trigger resolved'); lib(s);
  },
  'R1-187': () => {
    const s = new Stage('R1-187', [{ battlefield: ["Riveteers Ascendancy", 'Kogla, the Titan Ape', 'Lab Elf'], graveyard: ['Blood Artist', 'Vaultborn Tyrant'] }, { battlefield: Array(4).fill('Swamp'), hand: ['Will of the Abzan'] }]);
    s.to('next_turn'); s.show("Opp's turn");
    s.will(/(mode|choose).*Will of the Abzan|Will of the Abzan.*choose/i, { modes: [0] }, 1);
    s.will(/target.*Will of the Abzan|Will of the Abzan.*(target|player|opponent)/i, ['p0'], 1);
    s.will(/sacrifice/i, (q: any) => { s.note(`sacrifice offered to ${s.t.players[s.snap!.pending!.seat].name}: ${q.among?.map((i: string) => s.name(i)).join(', ')}`); return ['Kogla, the Titan Ape']; }, 0);
    s.will(/target for Riveteers/i, (q: any) => { s.note(`Ascendancy targets offered: ${q.among.map((i: string) => s.name(i)).join(', ')}`); return [q.among.find((i: string) => s.name(i) === 'Blood Artist')]; }, 0);
    s.will(/Riveteers|return/i, true, 0, true);
    s.put('Will of the Abzan', 1, {}, { pay: Array(4).fill('Swamp') }); s.show('Will on the stack');
    one(s); s.show('Will resolved, Ascendancy trigger'); s.settle(); s.show('resolved'); hand(s);
  },
  'R1-188': () => {
    const s = new Stage('R1-188', [{ battlefield: ['The Regalia', 'Lab Elf'], hand: ['Plains'], library: ['Path to Exile', 'Lab Dragon', 'Ishgard, the Holy See // Faith & Grief'] }, {}, {}, {}]);
    s.abilities('The Regalia'); lib(s);
    s.to('beginning_of_combat'); s.note(`step ${s.t.step}`);
    s.will(/crew|tap/i, ['Lab Elf']);
    s.use('The Regalia', 3, 0, { pay: 'self' }); s.show('crew on the stack'); s.settle(); s.show('crewed'); chars(s, bf(s, 'The Regalia'));
    s.attack([['The Regalia', 2]]); s.show('attack trigger'); one(s); s.show('trigger resolved'); lib(s);
    s.to('main2'); s.show('main phase 2'); s.land('Plains'); s.show('after playing Plains'); hand(s);
  },
  'R1-189': () => {
    const s = new Stage('R1-189', [{ battlefield: ['Chief Montgomery Scott', 'Lab Bear', ...Array(5).fill('Forest'), ...Array(5).fill('Island'), 'Plains'], hand: ['Starfleet Communicator', 'Lab Dragon'], library: ['Mountain'] }, {}]);
    const S = bf(s, 'Chief Montgomery Scott'), B = bf(s, 'Lab Bear');
    s.put('Starfleet Communicator', 0, {}, { pay: ['Forest', 'Forest', 'Forest'] }); s.show('cast trigger on the stack'); one(s); s.show('copy made'); one(s); s.show('copy resolved'); s.settle(); s.show('original resolved');
    const [c1, c2] = s.all('Starfleet Communicator');
    s.note(`Communicators: ${[c1, c2].map((c) => c && `${c} token=${(s.t.cards[c] as any).token ?? s.chars(c).isToken}`).join('; ')}`);
    s.will(/target for Starfleet/i, [S]); s.will(/target for Starfleet/i, [B]);
    s.use(c1, 2, 0, { pay: ['Forest'] }); s.settle(); if (c2) { s.use(c2, 2, 0, { pay: ['Forest'] }); s.settle(); } s.show('equipped');
    s.will(/land|onto the battlefield|Lab Bear|Starfleet/i, (q: any) => { if (q.kind === 'may') return true; s.note(`offered: ${q.among?.map((i: string) => s.name(i)).join(', ')}`); return [q.among.find((i: string) => s.name(i) === 'Mountain')]; });
    s.attack([B]); s.show('attack, granted trigger'); one(s); s.show('trigger resolved'); hand(s);
    s.to('main2'); s.show('main phase 2');
    s.will(/Scott|onto the battlefield/i, (q: any) => { if (q.kind === 'may') return true; s.note(`offered: ${q.among?.map((i: string) => s.name(i)).join(', ')}`); return [q.among.find((i: string) => s.name(i) === 'Lab Dragon')]; }, 0, true);
    const open = s.t.players[0].zones.battlefield.filter((i) => !s.t.cards[i].tapped && /Forest|Island|Plains|Mountain/.test(s.name(i))).map((i) => s.name(i));
    s.note(`untapped lands: ${open.join(', ')}`);
    s.use(S, 0, 0, { pay: open.slice(0, 6) }); s.show('Scott ability on the stack'); s.settle(); s.show('resolved'); hand(s); for (const i of s.all('Lab Dragon')) chars(s, i);
  },
  'R1-190': () => {
    const s = new Stage('R1-190', [{ battlefield: ["Innkeeper's Talent", ...Array(6).fill('Forest'), 'Swamp', 'Swamp'], hand: ['Call of the Death-Dweller'], graveyard: ['Blood Artist', 'Quirion Ranger'] }, {}, { battlefield: ['Plains'], hand: ['Path to Exile'] }, {}], { names: ['You', 'Opp', 'Cara', 'Dani'] });
    s.note('trying level 3 while the Class is level 1');
    s.use("Innkeeper's Talent", 3, 0, { pay: ['Forest', 'Forest', 'Forest', 'Forest'], hold: true }); s.settle();
    s.use("Innkeeper's Talent", 1, 0, { pay: ['Forest'] }); s.show('level 2 on the stack'); s.settle(); s.show('level 2');
    s.use("Innkeeper's Talent", 3, 0, { pay: ['Forest', 'Forest', 'Forest', 'Forest'] }); s.show('level 3 on the stack'); s.settle(); s.show('level 3');
    s.will(/target for Call/i, ['Blood Artist', 'Quirion Ranger']); s.will(/target for Call/i, ['Quirion Ranger']);
    s.will(/deathtouch/i, ['Quirion Ranger']); s.will(/menace/i, ['Blood Artist']);
    s.put('Call of the Death-Dweller', 0, {}, { pay: ['Forest', 'Swamp', 'Swamp'] }); s.show('Call on the stack'); s.settle(); s.show('Call resolved');
    s.act({ kind: 'hold', seat: 2 } as never, 'Cara raises a hand');
    s.note(`priority seat ${s.snap?.stack.priority}; step ${s.t.step}`);
    if (s.snap?.stack.priority === 0 && s.snap.stack.items.length) s.pass();
    s.will(/target for Path/i, ['Quirion Ranger'], 2); s.will(/search/i, false, 0);
    s.will(/ward|pay/i, false, 2, true);
    s.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' }, 'goes to beginning_of_combat (Cara holds, so she gets priority in main phase 1 first)');
    s.note(`priority seat ${s.snap?.stack.priority}; step ${s.t.step}`);
    s.put('Path to Exile', 2, {}, { pay: ['Plains'] }); s.show('Path cast');
    s.settle(); s.show('Path dealt with');
    s.will(/target for Innkeeper/i, ['Blood Artist']);
    s.to('beginning_of_combat'); s.show('beginning of combat'); s.settle(); s.show('Talent trigger resolved'); chars(s, bf(s, 'Blood Artist'));
  },
  'R1-191': () => {
    const s = new Stage('R1-191', [{ battlefield: ['Generous Plunderer', 'Ragavan, Nimble Pilferer'], hand: ['Fury', 'Thrill of Possibility'] }, { battlefield: ['Lab Relic'] }, { battlefield: ['Lab Relic', 'Lab Bear'] }, { battlefield: ['Lab Bear'], library: ['Blood Artist'] }]);
    s.note('seats: You 0, Opp 1, Cara 2, Dani 3. The scene is put into Dani\'s turn and moved on to Your upkeep.');
    s.t = { ...s.t, activeSeat: 3, turn: 2, step: 'end' } as never;
    s.will(/create a Treasure|Generous Plunderer —/i, true, 0, true);
    s.will(/which opponent/i, (q: any) => { s.note(`opponents offered: ${q.among.map((i: string) => s.label(i)).join(', ')}`); return ['p2']; });
    s.act({ kind: 'advance', seat: 3, until: 'upkeep' }, 'goes to the next upkeep'); s.replies(); s.show('Your upkeep');
    one(s); s.show('first upkeep trigger resolved, second on the stack'); s.settle(); s.show('upkeep done');
    s.to('main1'); s.show('main phase 1');
    s.will(/exile.*(hand|card)|Fury.*exile|evoke/i, ['Thrill of Possibility']);
    s.will(/order your triggers/i, (q: any) => [...q.items].sort((a: any, b: any) => (/sacrifice/i.test(a.label) ? 0 : 1) - (/sacrifice/i.test(b.label) ? 0 : 1)).map((x: any) => x.id), 0, true);
    const L = bf(s, 'Lab Bear', 2), D = bf(s, 'Lab Bear', 3);
    s.will(/target for Fury/i, [L, D]); s.will(/target for Fury/i, [D]);
    s.will(/divide/i, (q: any) => { s.note(`divide: ${q.total} among ${q.parts.map((p: any) => p.label).join(' | ')} preset ${q.preset}`); return [2, 2]; });
    offered(s, 'Fury');
    s.put('Fury', 0, { alt: 'evoke' }, { pay: [] }); s.show('Fury cast'); one(s); s.show('Fury resolved, triggers'); s.settle(); s.show('both resolved'); hand(s);
    s.will(/block with which/i, [], undefined, true);
    s.attack([['Generous Plunderer', 2], ['Ragavan, Nimble Pilferer', 3]]); s.show('attack triggers'); s.settle(); s.to('main2'); s.show('after combat');
    s.note(`Opp life ${s.t.players[1].life}`);
  },
  'R1-192': () => {
    const s = new Stage('R1-192', [{ battlefield: ['Lab Dragon', 'Lab Dragon', 'Forest'], hand: ['Mosswort Bridge'], library: ['Volcanic Torrent', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Throes of Chaos', 'Fury', 'Quirion Ranger'] }, { battlefield: ['Surly Badgersaur'] }, { battlefield: ['Kogla, the Titan Ape'] }, { battlefield: ['Lab Bear'] }]);
    s.will(/with which creatures/i, [], undefined, true);
    s.will(/Mosswort|hideaway|exile/i, ['Volcanic Torrent']);
    s.land('Mosswort Bridge'); s.show('Bridge played'); s.settle(); s.show('hideaway resolved'); lib(s, 0, 6);
    for (let i = 0; i < 4; i++) s.to('next_turn');
    s.show('Your next turn'); hand(s); lib(s);
    s.will(/play the exiled card/i, true); s.will(/cast Throes of Chaos/i, ['Throes of Chaos']); s.will(/cast Quirion Ranger/i, ['Quirion Ranger']);
    s.use('Mosswort Bridge', 3, 0, { pay: ['Forest'] }); s.show('Bridge ability on the stack');
    one(s); s.show('ability resolved'); one(s); s.show('next'); one(s); s.show('next'); one(s); s.show('next'); one(s); s.show('next'); s.settle(); s.show('everything resolved'); dmg(s); lib(s, 0, 4);
  },
});
