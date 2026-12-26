// @ts-nocheck
import { Stage, play } from '../stage';

const n = (k: number, c: string) => Array(k).fill(c) as string[];
const step = (s: Stage, until: string) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until: until as never }, `goes to ${until}`); s.replies(); return s; };
const hand = (s: Stage, seat = 0) => s.note(`${s.t.players[seat].name} hand: ${s.t.players[seat].zones.hand.map((i) => s.name(i)).join(', ') || 'empty'}`);
const zone = (s: Stage, seat: number, z: string) => s.note(`${s.t.players[seat].name} ${z}: ${s.t.players[seat].zones[z].map((i) => s.name(i)).join(', ') || 'empty'}`);
const chars = (s: Stage, name: string, seat = 0) => { try { const i = s.findAny(name, seat, 'battlefield'); s.note(`${s.name(i)} chars: ${JSON.stringify(s.chars(i))}`); } catch (e) { s.note(`${name} is not on the battlefield`); } };
const lives = (s: Stage) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}${p.poison ? ` poison ${p.poison}` : ''}`).join(', ')}`);
const bf = (s: Stage, name: string, seat = 0) => s.find(name, seat, 'battlefield');
const cnt = (s: Stage, name: string, seat = 0, z = 'battlefield') => s.all(name, seat, z).length;
/** Try to cast at one target: the offered choices are shown; if the target isn't offered the cast is cancelled. */
function aim(s: Stage, card: string, seat: number, target: string, how: any = {}, o: any = {}) {
  const ok = s.put(card, seat, how, { ...o, hold: true });
  if (!ok) return false;
  for (let i = 0; i < 6 && s.snap?.pending; i++) {
    const q: any = s.question;
    if (!/target/i.test(q.text)) { s.reply(); continue; }
    const ids = q.among ?? [];
    const want = ids.find((x: string) => x === target || (s.t.cards[x] && s.name(x) === target));
    if (!want) { s.note(`${target} is not among the offered targets: ${ids.map((x: string) => s.label(x)).join(', ')}`); s.act({ kind: 'cancel', seat: s.snap.pending.seat }, 'cancels the cast'); return false; }
    s.note(`${target} IS offered as a target`); s.reply({ raw: [want] });
  }
  return true;
}

/** The other player raises a hand so the active player's pass hands them priority in this same step. */
function give(s: Stage, seat: number) { s.act({ kind: 'hold', seat }, 'raises a hand (hold)'); s.pass(); s.note(`step ${s.t.step}, priority seat ${s.snap?.stack.priority}`); }

play({
  'R2-166': () => {
    const s = new Stage('R2-166', [{ battlefield: ['Lab Bear', 'Lab Elf', ...n(5, 'Forest')], hand: ['Wrap in Vigor', 'Caller of the Claw'] }, { battlefield: n(8, 'Mountain'), hand: ['Blasphemous Act', 'Lightning Bolt'] }]);
    s.to('next_turn'); s.show('Opp turn');
    const bear = bf(s, 'Lab Bear');
    s.put('Blasphemous Act', 1); s.show('Act on the stack');
    s.pass(); s.put('Wrap in Vigor', 0); s.resolveTop(); s.show('after Wrap in Vigor');
    s.resolveTop(); s.show('after Blasphemous Act'); zone(s, 0, 'graveyard');
    s.will(/target/i, [bear], 1);
    s.put('Lightning Bolt', 1); s.settle(); s.show('after Bolt'); zone(s, 0, 'graveyard');
    s.pass(); s.note(`step ${s.t.step}, active ${s.t.activeSeat}, priority seat ${s.snap?.stack.priority}`);
    s.put('Caller of the Claw', 0); s.settle(); s.show('end'); lives(s);
    for (const i of s.t.players[0].zones.battlefield.filter((x) => !/Forest/.test(s.name(x)))) s.note(`${s.name(i)} tapped=${s.t.cards[i].tapped} ${JSON.stringify(s.chars(i))}`);
  },

  'R2-167': () => {
    const s = new Stage('R2-167', [{ battlefield: ['Underworld Breach', 'Inkmoth Nexus', ...n(5, 'Mountain')], graveyard: ['Untimely Malfunction', ...n(5, 'Forest')] }, { battlefield: ['Lab Bear', 'Mountain'], hand: ['Lightning Bolt'] }]);
    const nexus = bf(s, 'Inkmoth Nexus'), lb = bf(s, 'Lab Bear', 1);
    s.abilities('Inkmoth Nexus');
    s.use(nexus, 1, 0, { pay: ['Mountain'] }); s.settle(); s.show('Nexus animated'); chars(s, 'Inkmoth Nexus');
    give(s, 1);
    s.will(/target/i, [nexus], 1);
    s.put('Lightning Bolt', 1); s.pass();
    s.will(/mode/i, /target/i, 0); s.will(/exile/i, ['Forest', 'Forest', 'Forest'], 0);
    s.will(/target/i, (q: any) => { s.note(`Malfunction target offered: ${(q.among ?? []).map((x: string) => s.label(x)).join(', ')}`); return [(q.among ?? [])[0]]; }, 0);
    s.put('Untimely Malfunction', 0, { alt: 'escape' }, { from: 'graveyard', pay: ['Mountain', 'Mountain'] }); s.show('Malfunction escaped, on the stack'); zone(s, 0, 'graveyard'); zone(s, 0, 'exile');
    s.will(/target/i, [lb], 0);
    s.resolveTop(); s.show('Malfunction resolved'); zone(s, 0, 'graveyard');
    s.resolveTop(); s.show('Bolt resolved'); zone(s, 1, 'graveyard');
    s.note('now the second escape');
    s.will(/mode/i, /destroy/i, 0); s.will(/exile/i, ['Forest', 'Forest'], 0);
    s.put('Untimely Malfunction', 0, { alt: 'escape' }, { from: 'graveyard', pay: ['Mountain', 'Mountain'] }); s.show('after the second try'); zone(s, 0, 'graveyard');
    s.settle();
    s.attack(['Inkmoth Nexus']); if (s.t.step === 'declare_attackers') s.block([]);
    if (s.t.step === 'declare_blockers') step(s, 'main2');
    s.settle(); s.show('after combat'); lives(s);
    s.to('end'); s.show('end step'); zone(s, 0, 'graveyard'); zone(s, 0, 'battlefield'); lives(s);
  },

  'R2-168': () => {
    const s = new Stage('R2-168', [{ battlefield: ['Zulaport Cutthroat', ...n(5, 'Plains')], hand: ['Knight Paladin'] }, { battlefield: n(3, 'Forest'), hand: ['Beast Within'] }]);
    const z = bf(s, 'Zulaport Cutthroat');
    s.put('Knight Paladin', 0); s.resolveTop(); s.show('Paladin resolved, trigger waiting');
    const kp = bf(s, 'Knight Paladin');
    s.pass(); s.will(/target/i, [kp], 1); s.put('Beast Within', 1);
    s.pass(); s.note(`priority seat ${s.snap?.stack.priority}`);
    s.abilities('Knight Paladin');
    const k = s.behaviourOf(s.t.cards[kp].defId)!.faces[0].abilities.findIndex((x: any) => x.kind === 'activated');
    s.will(/crew|tap/i, [z]);
    s.use(kp, k < 0 ? 0 : k, 0); s.show('crew activated'); s.resolveTop(); s.show('crew resolved'); chars(s, 'Knight Paladin');
    s.resolveTop(); s.show('Beast Within resolved'); lives(s);
    s.resolveTop(); s.show('next trigger resolved'); lives(s);
    s.settle(); s.show('end'); lives(s);
  },

  'R2-169': () => {
    const s = new Stage('R2-169', [{ battlefield: ['Warren Soultrader', 'Zulaport Cutthroat', 'Lab Bear', ...n(3, 'Plains')], hand: ["Teferi's Protection"] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }, {}]);
    const lb = bf(s, 'Lab Bear'), ws = bf(s, 'Warren Soultrader'), zc = bf(s, 'Zulaport Cutthroat');
    s.abilities('Warren Soultrader');
    s.will(/sacrifice/i, [lb]);
    s.use(ws, 0, 0); s.show('Soultrader activated'); lives(s); zone(s, 0, 'graveyard');
    s.put("Teferi's Protection", 0); s.show("Protection on the stack");
    s.resolveTop(); s.show('Protection resolved'); zone(s, 0, 'phased'); zone(s, 0, 'exile'); lives(s);
    s.resolveTop(); s.show('after next item'); lives(s);
    s.resolveTop(); s.show('after the last item'); lives(s); zone(s, 0, 'battlefield'); zone(s, 0, 'phased');
    s.pass(); s.note(`priority seat ${s.snap?.stack.priority}`);
    aim(s, 'Lightning Bolt', 1, 'p0'); zone(s, 1, 'hand');
    s.settle();
    s.to('next_turn'); s.show("Opp's turn"); s.to('next_turn'); s.show("Cara's turn"); s.to('next_turn'); s.show('Your next turn'); lives(s); zone(s, 0, 'phased');
    s.will(/sacrifice/i, [zc]);
    s.use(ws, 0, 0); s.show('Soultrader activated again'); s.settle(); s.show('end'); lives(s);
  },

  'R2-170': () => {
    const s = new Stage('R2-170', [{ battlefield: n(4, 'Plains'), hand: ['Settle the Wreckage'] }, { command: ['Ragavan, Nimble Pilferer'], battlefield: ['Lab Bear', 'Lab Elf', ...n(3, 'Mountain'), ...n(3, 'Plains')], hand: ["Akroma's Will"], library: n(4, 'Forest') }, {}, {}]);
    s.to('next_turn'); s.show("Opp's turn"); hand(s, 1);
    s.put('Ragavan, Nimble Pilferer', 1, { alt: 'dash' }, { from: 'command', pay: ['Mountain', 'Mountain'] }); s.settle(); s.show('dashed'); chars(s, 'Ragavan, Nimble Pilferer', 1);
    s.attack(['Ragavan, Nimble Pilferer', 'Lab Bear'], 0); s.show('attackers declared'); s.note(`step ${s.t.step}, priority seat ${s.snap?.stack.priority}`);
    s.will(/choose 1 to 2|mode/i, { modes: [0, 1] }, 1);
    s.put("Akroma's Will", 1, {}, { pay: ['Mountain', 'Plains', 'Plains', 'Plains'] }); s.settle(); s.show('Will resolved'); chars(s, 'Ragavan, Nimble Pilferer', 1); chars(s, 'Lab Elf', 1);
    give(s, 0);
    s.will(/target/i, 'p1', 0); s.will(/search|basic/i, (q: any, st: any) => { if (q.kind === 'may') return true; const got = (q.among ?? []).filter((x: string) => st.name(x) === 'Forest').slice(0, 2); return got; }, 1, true); s.will(/command zone/i, true, 1, true);
    s.put('Settle the Wreckage', 0); s.settle(); s.show('Settle resolved'); zone(s, 1, 'exile'); zone(s, 1, 'command'); lives(s);
    step(s, 'end'); s.settle(); s.show("Opp's end step"); zone(s, 1, 'command'); zone(s, 1, 'hand'); zone(s, 1, 'exile'); lives(s);
    s.note(`Treasures: ${cnt(s, 'Treasure', 1)}`);
  },

  'R2-171': () => {
    const s = new Stage('R2-171', [{ battlefield: ['Old Gnawbone'], hand: ['Cyclonic Rift'] }, { battlefield: ["Saryth, the Viper's Fang", 'Lab Bear', 'Lab Relic', 'Island', 'Island'], hand: ['Cyclonic Rift'] }]);
    const og = bf(s, 'Old Gnawbone'), lb = bf(s, 'Lab Bear', 1);
    s.attack([og]); if (s.t.step === 'declare_attackers') s.block([]);
    if (s.t.step === 'declare_blockers') step(s, 'combat_damage');
    s.show('combat damage, trigger'); lives(s); s.note(`priority seat ${s.snap?.stack.priority}`);
    s.pass(); s.will(/target/i, [og], 1); s.put('Cyclonic Rift', 1); s.resolveTop(); s.show('Rift resolved'); hand(s);
    s.resolveTop(); s.show('Gnawbone trigger resolved'); lives(s); s.note(`Treasures: ${cnt(s, 'Treasure')}`);
    if (s.t.step !== 'main2') step(s, 'main2'); s.settle(); s.note(`step ${s.t.step}, priority seat ${s.snap?.stack.priority}`);
    s.note('try the normal cost at Lab Bear (seven Treasures are there to pay it)');
    aim(s, 'Cyclonic Rift', 0, 'Lab Bear', {}, { pay: ['Treasure:U', 'Treasure:G'] }); s.show('after the try'); hand(s);
    s.put('Cyclonic Rift', 0, { alt: 'overload' }, { pay: ['Treasure:U', ...n(6, 'Treasure:G')] }); s.settle(); s.show('overload resolved'); hand(s, 1); hand(s); s.note(`Treasures: ${cnt(s, 'Treasure')}`);
  },

  'R2-172': () => {
    const s = new Stage('R2-172', [{ battlefield: ['Treetop Village', 'Zulaport Cutthroat', 'Forest', 'Forest'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }]);
    const tv = bf(s, 'Treetop Village');
    s.abilities('Treetop Village');
    const k = s.behaviourOf(s.t.cards[tv].defId)!.faces[0].abilities.findIndex((x: any) => x.kind === 'activated' && !x.isManaAbility);
    s.use(tv, k < 0 ? 1 : k, 0, { pay: ['Forest', 'Forest'] }); s.show('animation on the stack');
    s.pass(2); s.note(`priority seat ${s.snap?.stack.priority}`);
    aim(s, 'Lightning Bolt', 2, 'Treetop Village'); zone(s, 2, 'hand');
    s.resolveTop(); s.show('animation resolved'); chars(s, 'Treetop Village');
    s.attack(['Treetop Village']); s.show('attack'); s.note(`step ${s.t.step}, priority seat ${s.snap?.stack.priority}`);
    s.pass(); s.note(`step ${s.t.step}, priority seat ${s.snap?.stack.priority}`);
    s.will(/target/i, [tv], 1); s.put('Lightning Bolt', 1); s.resolveTop(); s.show('Bolt resolved'); zone(s, 0, 'graveyard');
    s.settle(); s.show('trigger resolved'); lives(s);
    if (['declare_attackers', 'declare_blockers'].includes(s.t.step!)) step(s, 'main2');
    s.settle(); s.show('end'); lives(s);
  },

  'R2-173': () => {
    const s = new Stage('R2-173', [{ battlefield: ['Yarus, Roar of the Old Gods', 'Hooded Hydra'] }, { battlefield: n(3, 'Forest'), hand: ['Beast Within'] }]);
    const h = bf(s, 'Hooded Hydra'), y = bf(s, 'Yarus, Roar of the Old Gods');
    s.note('the face-down state is set up by hand (flip)');
    s.setup({ type: 'flip', seat: 0, iid: h, faceDown: true }); s.show('start'); chars(s, 'Hooded Hydra');
    give(s, 1);
    s.will(/target/i, [h], 1); s.put('Beast Within', 1); s.resolveTop(); s.show('Beast Within resolved'); zone(s, 0, 'graveyard');
    s.settle(); s.show('triggers done'); chars(s, 'Hooded Hydra'); chars(s, 'Beast');
    const beast = s.t.players[0].zones.battlefield.find((i) => /Beast/.test(s.name(i)));
    s.attack([h, beast]); s.show('attack'); if (s.t.step === 'declare_attackers') s.block([]);
    if (s.t.step === 'declare_blockers') step(s, 'main2');
    s.settle(); s.show('end'); lives(s); hand(s);
  },
});
