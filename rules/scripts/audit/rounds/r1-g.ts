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
    s.will(/target for Deadly Rollick/i, ['Skullbriar, the Walking Grave'], 1, true);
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
    if (s.t.step !== 'combat_damage' && s.t.step !== 'main2') step(s, 'combat_damage'); s.show('after damage'); s.settle(); s.show('undying resolved, combat done'); dmg(s);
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
});
