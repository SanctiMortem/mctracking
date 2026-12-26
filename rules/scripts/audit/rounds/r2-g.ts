// @ts-nocheck
import { Stage, play } from '../stage';
import { altCosts } from '../../../engine/altCosts';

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
    s.note(`${s.label(want)} IS offered as a target`);
    if (!s.reply({ raw: [want] })) { s.act({ kind: 'cancel', seat: s.snap.pending.seat }, 'cancels the cast'); return false; }
  }
  return true;
}

/** The other player raises a hand so the active player's pass hands them priority in this same step. */
function give(s: Stage, seat: number) { s.act({ kind: 'hold', seat }, 'raises a hand (hold)'); s.pass(); s.note(`step ${s.t.step}, priority seat ${s.snap?.stack.priority}`); }

const order = (s: Stage, ...res: RegExp[]) => s.will(/order your/i, (q: any) => { s.note(`order asked of seat ${s.snap!.pending!.seat}`); const rank = (l: string) => { const k = res.findIndex((r) => r.test(l)); return k < 0 ? res.length : k; }; return [...q.items].sort((a: any, b: any) => rank(a.label) - rank(b.label)).map((i: any) => i.id); }, undefined, true);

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
    s.will(/choose 1 for/i, /change the target/i, 0); s.will(/exile/i, ['Forest', 'Forest', 'Forest'], 0);
    s.will(/target/i, (q: any) => { s.note(`Malfunction target offered: ${(q.among ?? []).map((x: string) => s.label(x)).join(', ')}`); return [(q.among ?? [])[0]]; }, 0);
    s.put('Untimely Malfunction', 0, { alt: 'escape' }, { from: 'graveyard', pay: ['Mountain', 'Mountain'] }); s.show('Malfunction escaped, on the stack'); zone(s, 0, 'graveyard'); zone(s, 0, 'exile');
    s.will(/target/i, [lb], 0);
    s.resolveTop(); s.show('Malfunction resolved'); zone(s, 0, 'graveyard');
    s.resolveTop(); s.show('Bolt resolved'); zone(s, 1, 'graveyard');
    s.note('now the second escape');
    s.will(/choose 1 for/i, /destroy/i, 0); s.will(/exile/i, ['Forest', 'Forest'], 0);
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
    aim(s, 'Cyclonic Rift', 0, 'Lab Bear', {}, { pay: 'self' }); s.show('after the try'); hand(s);
    s.put('Cyclonic Rift', 0, { alt: 'overload' }, { pay: ['Treasure:U', ...n(6, 'Treasure:G')] }); s.settle(); s.show('overload resolved'); hand(s, 1); hand(s); s.note(`Treasures: ${cnt(s, 'Treasure')}`);
    s.note('EXTRA (a replay of the same line on a second table): the same normal-cost try, but paid with two Treasures as the pay sheet would, then taken back');
    const e = new Stage('R2-171', [{ battlefield: ['Old Gnawbone'], hand: ['Cyclonic Rift'] }, { battlefield: ["Saryth, the Viper's Fang", 'Lab Bear', 'Lab Relic'] }]);
    e.attack([bf(e, 'Old Gnawbone')]); if (e.t.step === 'declare_attackers') e.block([]); if (e.t.step === 'declare_blockers') step(e, 'combat_damage'); e.settle(); if (e.t.step !== 'main2') step(e, 'main2');
    aim(e, 'Cyclonic Rift', 0, 'Lab Bear', {}, { pay: ['Treasure:U', 'Treasure:G'] }); e.show('after the try paid with two Treasures');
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
  'R2-174': () => {
    const s = new Stage('R2-174', [{ battlefield: n(11, 'Forest'), hand: ['Planewide Celebration'], graveyard: ["Saryth, the Viper's Fang"] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }]);
    s.setup({ type: 'poison', seat: 1, delta: 2 });
    const sar = s.find("Saryth, the Viper's Fang", 0, 'graveyard');
    s.will(/Planewide Celebration.*choose|choose .*Planewide/i, { modes: [0, 1, 2, 3] }); s.will(/target/i, [sar], 0); s.will(/proliferate/i, ['p1'], 0);
    s.put('Planewide Celebration', 0, {}, { pay: n(7, 'Forest') }); s.show('on the stack'); s.settle(); s.show('resolved'); lives(s); hand(s); chars(s, 'Citizen');
    s.put("Saryth, the Viper's Fang", 0, {}, { pay: n(4, 'Forest') }); s.settle(); s.show('Saryth resolved'); chars(s, 'Citizen'); chars(s, "Saryth, the Viper's Fang");
    give(s, 1);
    const cit = s.t.players[0].zones.battlefield.find((i) => /Citizen/.test(s.name(i)))!;
    aim(s, 'Lightning Bolt', 1, cit); zone(s, 1, 'hand');
    if (s.snap?.stack.priority !== 1) give(s, 1);
    s.will(/target/i, [bf(s, "Saryth, the Viper's Fang")], 1);
    s.put('Lightning Bolt', 1); s.settle(); s.show('end'); lives(s);
  },

  'R2-175': () => {
    const s = new Stage('R2-175', [{ battlefield: ['Lab Elf', ...n(6, 'Mountain')], hand: ['Terminal Velocity', 'Dragonborn Champion'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Bear'] }]);
    s.will(/Terminal Velocity/i, (q: any, st: any) => (q.kind === 'may' ? true : [q.among.find((i: string) => st.name(i) === 'Dragonborn Champion')]), 0);
    s.put('Terminal Velocity', 0, {}, { pay: n(6, 'Mountain') }); s.show('Terminal Velocity on the stack'); s.settle(); s.show('resolved'); chars(s, 'Dragonborn Champion');
    const dc = bf(s, 'Dragonborn Champion');
    s.will(/block with which/i, [], 1);
    s.attack([dc]); s.show('attack'); if (s.t.step === 'declare_attackers') s.block([]);
    if (s.t.step === 'declare_blockers') step(s, 'main2');
    s.settle(); s.show('after combat'); lives(s); hand(s);
    if (s.t.step !== 'end') step(s, 'end'); s.show('end step, trigger'); s.resolveTop(); s.show('after the sacrifice trigger'); s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all), to read the board before cleanup'); s.resolveTop(); s.show('after the leaves trigger'); lives(s); hand(s);
    for (const i of s.t.players[1].zones.battlefield) s.note(`Lab Dragon damage: ${(s.t.cards[i] as any).damage ?? (s.snap?.overlay as any)?.damage?.[i] ?? 0}`);
  },

  'R2-176': () => {
    const s = new Stage('R2-176', [{ battlefield: ['Esper Sentinel', 'Lab Elf', 'Anointed Procession', ...n(10, 'Plains')], hand: ['Everything Comes to Dust'] }, { battlefield: ['Esper Sentinel', 'Zulaport Cutthroat', 'Lab Bear', 'Lab Relic'] }]);
    const es = bf(s, 'Esper Sentinel');
    s.will(/convoke/i, (q: any) => { s.note(`convoke offered: ${q.among.map((i: string) => s.name(i)).join(', ')}`); return [es]; });
    s.put('Everything Comes to Dust', 0, {}, { pay: n(9, 'Plains') }); s.show('cast'); hand(s, 1);
    s.will(/pay/i, true, 0);
    s.resolveTop(); s.show('after the Sentinel trigger'); hand(s, 1);
    s.settle(); s.show('end'); lives(s); zone(s, 0, 'exile'); zone(s, 1, 'exile'); hand(s, 1);
  },

  'R2-177': () => {
    const s = new Stage('R2-177', [{ battlefield: ['Turntimber Sower', 'Tributary Instructor', 'Lab Bear', 'Lab Elf', ...n(4, 'Forest')], hand: ['Bala Ged Recovery // Bala Ged Sanctuary'], graveyard: ['Forest', 'Lab Bear'] }, {}]);
    const ts = bf(s, 'Turntimber Sower'), ti = bf(s, 'Tributary Instructor'), lb = bf(s, 'Lab Bear'), le = bf(s, 'Lab Elf');
    s.setup({ type: 'counter', seat: 0, iid: ti, kind: '+1/+1', delta: 1 }); s.setup({ type: 'counter', seat: 0, iid: lb, kind: '+1/+1', delta: 1 });
    const gf = s.find('Forest', 0, 'graveyard'), gb = s.find('Lab Bear', 0, 'graveyard'), rec = s.find('Bala Ged Recovery // Bala Ged Sanctuary', 0, 'hand');
    s.will(/target/i, [gb]);
    s.put(rec, 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show('Recovery resolved'); hand(s); zone(s, 0, 'graveyard');
    s.abilities('Turntimber Sower');
    const k = s.behaviourOf(s.t.cards[ts].defId)!.faces[0].abilities.findIndex((x: any) => x.kind === 'activated');
    s.will(/sacrifice/i, [ti, lb, le]);
    s.will(/target/i, (q: any) => { s.note(`targets offered: ${q.among.map((i: string) => s.label(i)).join(', ')}; Bala Ged Recovery ${q.among.includes(rec) ? 'IS' : 'is not'} on offer`); return [gf]; });
    s.use(ts, k, 0, { pay: ['Forest'] }); s.show('activated');
    for (let i = 0; i < 6 && s.snap?.stack.items.length; i++) { s.resolveTop(); s.show(`after stack item ${i + 1}`); hand(s); }
    zone(s, 0, 'graveyard'); zone(s, 0, 'battlefield');
  },

  'R2-178': () => {
    const s = new Stage('R2-178', [{ battlefield: n(5, 'Swamp'), hand: ['Call of the Death-Dweller'], graveyard: ['Daring Fiendbonder', 'Zulaport Cutthroat', 'Ragavan, Nimble Pilferer'] }, { battlefield: n(3, 'Forest'), hand: ['Beast Within'] }]);
    const df = s.find('Daring Fiendbonder', 0, 'graveyard'), zc = s.find('Zulaport Cutthroat', 0, 'graveyard'), rg = s.find('Ragavan, Nimble Pilferer', 0, 'graveyard');
    s.note('first try: target Daring Fiendbonder');
    aim(s, 'Call of the Death-Dweller', 0, df, {}, { pay: n(3, 'Swamp') }); hand(s); s.show('after the first try');
    s.will(/target/i, [zc, rg]);
    s.put('Call of the Death-Dweller', 0, {}, { pay: n(3, 'Swamp') }); s.show('on the stack');
    s.abilities('Daring Fiendbonder');
    const k = s.behaviourOf(s.t.cards[df].defId)!.faces[0].abilities.findIndex((x: any) => x.kind === 'activated');
    s.note('try the graveyard ability with Call on the stack');
    s.will(/Fiendbonder.*target|target.*Fiendbonder/i, (q: any) => [q.among[0]]);
    s.use(df, k, 0, { zone: 'graveyard' }); s.show('after the try');
    if (s.snap?.pending) { s.note(`asked: ${s.question?.text}`); s.act({ kind: 'cancel', seat: 0 }, 'cancel'); }
    s.rules = [];
    s.will(/deathtouch/i, [zc]); s.will(/menace/i, [zc]); s.will(/counter/i, [zc], 0, true);
    s.resolveTop(); s.settle(); s.show('Call resolved'); chars(s, 'Zulaport Cutthroat'); chars(s, 'Ragavan, Nimble Pilferer');
    s.will(/target/i, (q: any) => [zc], 0);
    s.use(df, k, 0, { zone: 'graveyard' }); s.show('ability activated'); zone(s, 0, 'exile'); s.settle(); s.show('ability resolved'); chars(s, 'Zulaport Cutthroat');
    give(s, 1);
    s.will(/target/i, [zc], 1); s.put('Beast Within', 1); s.settle(); s.show('end'); chars(s, 'Zulaport Cutthroat'); lives(s);
  },

  'R2-179': () => {
    const s = new Stage('R2-179', [{ battlefield: ['Liliana of the Veil'], hand: ['Lab Elf', 'Lab Bear'] }, { battlefield: ['Swamp', 'Swamp'], hand: ['Baleful Mastery', 'Lab Dragon'] }, {}, {}]);
    const lil = bf(s, 'Liliana of the Veil');
    if (!s.t.cards[lil].counters.loyalty) s.setup({ type: 'counter', seat: 0, iid: lil, kind: 'loyalty', delta: 3 });
    s.show('start');
    const bm = s.find('Baleful Mastery', 1, 'hand');
    const alts = altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 1, bm); s.note(`Baleful Mastery other costs: ${JSON.stringify(alts).slice(0, 300)}`);
    s.abilities('Liliana of the Veil');
    s.use(lil, 0, 0); s.show('+1 activated');
    s.pass(); s.note(`priority seat ${s.snap?.stack.priority}`);
    s.will(/target/i, [lil], 1); s.will(/opponent|who|draw/i, (q: any) => (q.options ? Math.max(0, q.options.findIndex((o: string) => /Cara/.test(o))) : q.among ? ['p2'] : true), 1, true);
    s.put(bm, 1, { alt: alts[0]?.alt, altCost: alts[0]?.mana }); s.show('Mastery on the stack');
    const le = s.find('Lab Elf', 0, 'hand');
    s.will(/discard/i, [le], 0);
    s.resolveTop(); s.show('Mastery resolved'); hand(s, 2); zone(s, 0, 'exile');
    s.settle(); s.show('end'); [0, 1, 2, 3].forEach((i) => { hand(s, i); zone(s, i, 'graveyard'); }); zone(s, 0, 'exile');
  },

  'R2-180': () => {
    const s = new Stage('R2-180', [{ battlefield: ['Fanatic of Rhonas', ...n(6, 'Forest')], graveyard: ['Fanatic of Rhonas'], hand: ['Disciple of Freyalise // Garden of Freyalise'] }, {}, {}, {}]);
    const orig = bf(s, 'Fanatic of Rhonas'), gy = s.find('Fanatic of Rhonas', 0, 'graveyard');
    s.abilities(orig);
    const abs = s.behaviourOf(s.t.cards[orig].defId)!.faces[0].abilities;
    const acts = abs.map((a: any, i: number) => [a, i]).filter(([a]) => a.kind === 'activated');
    const mana1 = acts[0][1], mana4 = acts[1][1], et = abs.findIndex((a: any) => /eternalize/i.test(JSON.stringify(a)) && a.kind === 'activated');
    s.note(`indexes: one mana ${mana1}, four mana ${mana4}, eternalize ${et}`);
    s.use(orig, mana4, 0, { color: 'G' }); s.show('after trying the four-mana ability');
    if (et >= 0) s.use(gy, et, 0, { zone: 'graveyard', pay: n(4, 'Forest') }); else s.use(gy, abs.length - 1, 0, { zone: 'graveyard', pay: n(4, 'Forest') });
    s.show('eternalize activated'); zone(s, 0, 'exile'); s.settle(); s.show('eternalize resolved');
    const tok = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken || (s.name(i) === 'Fanatic of Rhonas' && i !== orig))!;
    s.note(`token chars: ${JSON.stringify(s.chars(tok))}`);
    s.note('try the token tap abilities');
    s.use(tok, mana1, 0, { color: 'G' }); s.use(tok, mana4, 0, { color: 'G' }); s.show('after the token tries');
    s.use(orig, mana4, 0, { color: 'G' }); s.show('original tapped for four');
    const dis = s.find('Disciple of Freyalise // Garden of Freyalise', 0, 'hand');
    s.will(/sacrifice/i, (q: any) => (q.kind === 'may' ? true : [tok]), 0, true);
    s.put(dis, 0, {}, { pay: ['Forest', 'Forest'] }); s.show('Disciple on the stack'); s.settle(); s.show('end'); lives(s); hand(s); zone(s, 0, 'graveyard'); zone(s, 0, 'exile'); chars(s, 'Disciple of Freyalise // Garden of Freyalise');
  },

  'R2-181': () => {
    const s = new Stage('R2-181', [{ battlefield: [...n(4, 'Forest'), ...n(2, 'Mountain')], hand: ['Simic Growth Chamber', 'Aurora Phoenix'], library: ['Forest', 'Lightning Bolt'] }, {}]);
    const f1 = bf(s, 'Forest'), libF = s.t.players[0].zones.library[0];
    s.note(`top of library before anything: ${s.t.players[0].zones.library.slice(0, 2).map((i) => s.name(i)).join(', ')}`);
    s.land('Simic Growth Chamber'); s.show('Chamber played, trigger');
    s.use(f1, 0, 0); s.show('tapped a Forest for G');
    s.will(/return/i, (q: any) => { s.note(`lands offered to return: ${q.among.map((i: string) => s.name(i)).join(', ')}`); return [f1]; });
    s.settle(); s.show('trigger resolved'); hand(s);
    s.will(/cascade/i, (q: any) => (q.kind === 'may' ? true : [q.among[0]]), 0); s.will(/target/i, 'p1');
    s.put('Aurora Phoenix', 0, {}, { pay: ['Forest', 'Forest', 'Forest', 'Mountain', 'Mountain'] }); s.show('Phoenix cast');
    s.resolveTop(); s.show('cascade resolved'); s.resolveTop(); s.show('after the next item'); lives(s); s.settle(); s.show('end'); lives(s); chars(s, 'Aurora Phoenix'); zone(s, 0, 'exile');
    s.note(`library top: ${s.t.players[0].zones.library.slice(0, 3).map((i) => s.name(i)).join(', ')}; the exiled Forest is now at position ${s.t.players[0].zones.library.indexOf(libF) + 1} of ${s.t.players[0].zones.library.length}`);
    s.land('Forest'); s.show('after trying the returned Forest'); hand(s);
  },

  'R2-182': () => {
    const s = new Stage('R2-182', [{ battlefield: n(6, 'Forest'), hand: ['Glimpse the Core', 'Regrowth', 'Forest'], graveyard: ['Secret Tunnel', 'Forest'] }, {}]);
    const st = s.find('Secret Tunnel', 0, 'graveyard'), gf = s.find('Forest', 0, 'graveyard'), gc = s.find('Glimpse the Core', 0, 'hand');
    s.note('first try: the graveyard mode at the Forest card');
    s.will(/choose .*Glimpse|Glimpse the Core/i, /Cave|graveyard/i);
    aim(s, gc, 0, gf, {}, { pay: ['Forest', 'Forest'] }); s.show('after the first try'); hand(s);
    s.rules = [];
    s.will(/choose .*Glimpse|Glimpse the Core/i, /search|library/i);
    s.will(/search/i, (q: any) => [q.among.find((i: string) => s.name(i) === 'Forest')], 0);
    s.put(gc, 0, {}, { pay: ['Forest', 'Forest'] }); s.settle(); s.show('Glimpse (search) resolved');
    s.rules = [];
    s.will(/target/i, (q: any) => { s.note(`Regrowth targets offered: ${q.among.map((i: string) => s.label(i)).join(', ')}`); return [gc]; });
    s.put('Regrowth', 0, {}, { pay: ['Forest', 'Forest'] }); s.settle(); s.show('Regrowth resolved'); hand(s);
    s.rules = [];
    s.will(/choose .*Glimpse|Glimpse the Core/i, /Cave|graveyard/i);
    s.will(/target/i, (q: any) => { s.note(`Glimpse targets offered: ${q.among.map((i: string) => s.label(i)).join(', ')}`); return [st]; });
    s.put(gc, 0, {}, { pay: ['Forest', 'Forest'] }); s.settle(); s.show('Glimpse (Cave) resolved');
    s.land('Forest'); s.show('end'); zone(s, 0, 'graveyard'); s.note(`lands on the battlefield: ${s.t.players[0].zones.battlefield.length}`);
  },

  'R2-183': () => {
    const s = new Stage('R2-183', [{ battlefield: ['Lab Elf', ...n(5, 'Mountain'), ...n(4, 'Forest')], hand: ['Mjölnir, Hammer of Thor', 'Regrowth'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Fanatic of Rhonas'] }]);
    const mj = s.find('Mjölnir, Hammer of Thor', 0, 'hand'), dr = bf(s, 'Lab Dragon', 1), fr = bf(s, 'Fanatic of Rhonas', 3);
    s.abilities(mj);
    const k = s.behaviourOf(s.t.cards[mj].defId)!.faces[0].abilities.findIndex((x: any) => x.kind === 'activated' && /damage/i.test(JSON.stringify(x.effects)));
    s.use(mj, k, 0, { zone: 'hand', pay: n(3, 'Mountain') }); s.show('ability on the stack'); zone(s, 0, 'graveyard'); hand(s);
    s.note('try Regrowth now');
    s.put('Regrowth', 0, {}, { pay: ['Forest', 'Forest'] }); if (s.snap?.pending) s.act({ kind: 'cancel', seat: 0 }, 'cancel'); s.show('after the try');
    s.settle(); s.show('ability resolved'); lives(s);
    const dm = (i: string) => (s.t.cards[i] as any).damage ?? (s.snap?.overlay as any)?.damage?.[i] ?? 0;
    s.note(`damage: Lab Dragon ${dm(dr)}, Fanatic ${dm(fr)}`);
    s.will(/target/i, [mj]);
    s.put('Regrowth', 0, {}, { pay: ['Forest', 'Forest'] }); s.settle(); s.show('Regrowth resolved'); hand(s);
    s.rules = [];
    s.will(/target/i, [dr]);
    s.put(mj, 0, {}, { pay: ['Mountain', 'Mountain', 'Forest', 'Forest'] }); s.resolveTop(); s.show('Mjölnir resolved, trigger'); s.settle(); s.show('end'); lives(s);
    s.note(`attached: ${s.t.cards[mj].attachedTo ? s.name(s.t.cards[mj].attachedTo) : 'nothing'}`);
  },

  'R2-184': () => {
    const s = new Stage('R2-184', [{ battlefield: ['Anointed Procession', 'Lab Elf', ...n(3, 'Forest')], hand: ['Beast Within'] }, { battlefield: ['Plains', ...n(3, 'Forest')], hand: ['Swords to Plowshares', 'Beast Within'] }]);
    const elf = bf(s, 'Lab Elf'), ap = bf(s, 'Anointed Procession');
    s.will(/target/i, [elf], 0); s.put('Beast Within', 0); s.settle(); s.show('first Beast Within');
    const beasts = s.t.players[0].zones.battlefield.filter((i) => /Beast/.test(s.name(i)) && s.t.cards[i].isToken !== false);
    give(s, 1);
    s.will(/target/i, [beasts[0]], 1); s.put('Swords to Plowshares', 1); s.settle(); s.show('Swords resolved'); lives(s); zone(s, 0, 'exile');
    give(s, 1);
    s.will(/target/i, [ap], 1); s.put('Beast Within', 1); s.settle(); s.show('end'); lives(s); zone(s, 0, 'graveyard');
  },
  'R2-185': () => {
    const s = new Stage('R2-185', [{ battlefield: ['Ragavan, Nimble Pilferer', 'Lab Bear', 'Lab Relic', 'Arcane Signet', ...n(3, 'Plains')], hand: ['Minas Tirith', 'Dispatch'] }, { battlefield: ['Lab Dragon'], library: ['Forest'] }]);
    const rg = bf(s, 'Ragavan, Nimble Pilferer'), lb = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1), top = s.t.players[1].zones.library[0];
    s.land('Minas Tirith'); s.show('Minas Tirith played');
    const mt = bf(s, 'Minas Tirith');
    s.abilities('Minas Tirith');
    const k = s.behaviourOf(s.t.cards[mt].defId)!.faces[0].abilities.findIndex((x: any) => x.kind === 'activated' && !x.isManaAbility);
    s.use(mt, k, 0, { pay: ['Plains', 'Plains'] }); s.show('after trying the draw ability before combat');
    s.will(/block with which/i, [], 1);
    s.attack([rg, lb]); if (s.t.step === 'declare_attackers') s.block([]);
    if (s.t.step === 'declare_blockers') step(s, 'main2');
    s.settle(); s.show('after combat'); lives(s); zone(s, 1, 'exile'); s.note(`Treasures: ${cnt(s, 'Treasure')}`);
    if (s.t.step !== 'main2') step(s, 'main2');
    s.note('try to play the exiled Forest'); s.act({ kind: 'play_land', seat: 0, iid: top }, 'plays the exiled Forest'); s.replies(); s.show('after the try');
    s.will(/target/i, [dr]);
    s.put('Dispatch', 0, {}, { pay: ['Plains'] }); s.settle(); s.show('Dispatch resolved'); zone(s, 1, 'exile');
    s.use(mt, k, 0, { pay: ['Plains', 'Plains'] }); s.settle(); s.show('end'); hand(s); lives(s);
  },

  'R2-186': () => {
    const s = new Stage('R2-186', [{ command: ['Arcades, the Strategist'], battlefield: ['Arcane Signet', ...n(4, 'Forest'), ...n(4, 'Plains'), 'Island'] }, { battlefield: ['Island', 'Island'], hand: ['Cyclonic Rift'] }]);
    const sig = bf(s, 'Arcane Signet'), ar = s.find('Arcades, the Strategist', 0, 'command');
    s.abilities(sig);
    s.note('look at the colours Arcane Signet offers: activate it with no colour named, then cancel');
    s.use(sig, 0, 0, { hold: true }); if (s.snap?.pending) s.act({ kind: 'cancel', seat: 0 }, 'cancel'); s.show('after looking');
    for (const c of ['R', 'B']) { s.note(`and try to take ${c}`); s.use(sig, 0, 0, { color: c, hold: true }); if (s.snap?.pending) s.act({ kind: 'cancel', seat: 0 }, 'cancel'); }
    if (s.t.cards[sig].tapped || Object.values(s.snap?.pool?.['0'] ?? {}).some(Boolean)) { s.note('the look tapped the Signet: put back untapped by hand'); s.show('state'); }
    s.put(ar, 0, {}, { from: 'command', pay: ['Forest', 'Plains', 'Plains', 'Island'] }); s.settle(); s.show('Arcades resolved'); hand(s);
    give(s, 1);
    s.will(/target/i, [ar], 1); s.will(/command zone/i, true, 0);
    s.put('Cyclonic Rift', 1); s.settle(); s.show('Rift resolved'); zone(s, 0, 'command'); hand(s);
    s.note(`second cost: ${JSON.stringify(s.cost(ar, 0)?.lines)}`);
    s.put(ar, 0, {}, { from: 'command', pay: ['Arcane Signet:U', 'Forest', 'Plains', 'Forest', 'Forest', 'Plains'] }); s.settle(); s.show('cast again'); hand(s);
  },

  'R2-187': () => {
    const s = new Stage('R2-187', [{ battlefield: ['Living Laser', 'Mountain'], hand: ['Faithless Looting'] }, { battlefield: ['Island', 'Island'], hand: ['You Come to a River'] }, {}, {}]);
    const ll = bf(s, 'Living Laser');
    s.will(/discard/i, (q: any) => q.among.slice(0, 2), 0);
    s.put('Faithless Looting', 0); s.settle(); s.show('Looting resolved'); zone(s, 0, 'graveyard'); hand(s);
    s.will(/block with which/i, [], 1, true); s.will(/block with which/i, [], 2, true); s.will(/block with which/i, [], 3, true);
    s.attack([ll]); s.show('attack, trigger'); s.note(`step ${s.t.step}, priority seat ${s.snap?.stack.priority}`);
    s.pass(); s.note(`priority seat ${s.snap?.stack.priority}`);
    s.will(/choose .*River|You Come to a River/i, /return|hand/i, 1); s.will(/target/i, [ll], 1);
    s.will(/do they all attack/i, /Choose for each/i, 0);
    s.will(/Living Laser/i, (q: any, st: any) => { const pick = st.lasers++ === 0 ? 'Cara' : 'Dani'; if (q.options) return Math.max(0, q.options.findIndex((o: string) => o.includes(pick))); if (q.among) return [pick === 'Cara' ? 'p2' : 'p3']; return true; }, 0, true);
    (s as any).lasers = 0;
    s.put('You Come to a River', 1); s.resolveTop(); s.show('River resolved'); hand(s);
    s.resolveTop(); s.show('Laser trigger resolved');
    for (const i of s.t.players[0].zones.battlefield.filter((x) => /Laser/.test(s.name(x)))) s.note(`token: ${JSON.stringify(s.chars(i))}`);
    if (s.t.step === 'declare_attackers') s.block([]);
    if (['declare_attackers', 'declare_blockers'].includes(s.t.step!)) step(s, 'main2');
    s.settle(); s.show('after combat'); lives(s);
    step(s, 'end'); s.settle(); s.show('end step'); hand(s); zone(s, 0, 'exile');
  },

  'R2-188': () => {
    const s = new Stage('R2-188', [{ battlefield: ['Eladamri, Korvecdal', 'Lab Elf', ...n(6, 'Forest')], library: ['Champions of the Perfect', 'Fanatic of Rhonas', 'Regrowth'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }]);
    const le = bf(s, 'Lab Elf'), cp = s.find('Champions of the Perfect', 0, 'library'), fr = s.find('Fanatic of Rhonas', 0, 'library');
    s.will(/behold|exile|Elf/i, (q: any) => { s.note(`offered for the cost: ${q.among.map((i: string) => s.name(i)).join(', ')}`); return [le]; });
    s.put(cp, 0, {}, { from: 'library', pay: n(4, 'Forest') }); s.show('Champions cast'); zone(s, 0, 'exile'); s.settle(); s.show('Champions resolved'); hand(s);
    s.put(fr, 0, {}, { from: 'library', pay: n(2, 'Forest') }); s.show('Fanatic cast from the library'); s.resolveTop(); s.show('draw trigger resolved'); hand(s); s.settle(); s.show('Fanatic resolved'); hand(s);
    give(s, 1);
    s.will(/target/i, [cp], 1); s.put('Swords to Plowshares', 1); s.settle(); s.show('end'); lives(s); hand(s); zone(s, 0, 'exile');
  },

  'R2-189': () => {
    const s = new Stage('R2-189', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ["Garruk's Uprising", ...n(5, 'Swamp'), ...n(5, 'Forest')], hand: ["Astarion's Thirst"] }, { battlefield: ['Lab Dragon', ...n(3, 'Forest')], hand: ['Beast Within'] }, {}]);
    s.note("CHANGED: the line's second Skullbriar cast ({2}{B}{G} from 'the last four lands') has no black source left: Skullbriar took 1 Swamp + 1 Forest and Astarion's Thirst took 4 Swamps, so the four untapped lands are all Forests. It is cast by tapping those four Forests.");
    const sk = s.find('Skullbriar, the Walking Grave', 0, 'command'), dr = bf(s, 'Lab Dragon', 1);
    s.put(sk, 0, {}, { from: 'command', pay: ['Swamp', 'Forest'] }); s.settle(); s.show('Skullbriar resolved'); hand(s); chars(s, 'Skullbriar, the Walking Grave');
    s.will(/target/i, [dr], 0); s.will(/counters|commander/i, [sk], 0);
    s.put("Astarion's Thirst", 0, {}, { pay: ['Swamp', 'Swamp', 'Swamp', 'Swamp'] }); s.settle(); s.show('Thirst resolved'); hand(s); chars(s, 'Skullbriar, the Walking Grave');
    give(s, 1);
    s.will(/target/i, [sk], 1); s.will(/command zone/i, true, 0);
    s.put('Beast Within', 1); s.settle(); s.show('Beast Within resolved'); zone(s, 0, 'command'); hand(s); s.note(`Skullbriar counters: ${JSON.stringify(s.t.cards[sk].counters)}`);
    s.note(`second cost: ${JSON.stringify(s.cost(sk, 0)?.lines)}`);
    s.put(sk, 0, {}, { from: 'command', pay: ['Forest', 'Forest', 'Forest', 'Forest'] }); if (cnt(s, 'Skullbriar, the Walking Grave') === 0 && !s.snap?.stack.items.length) { s.note('that payment has no black: pay with what is left'); s.put(sk, 0, {}, { from: 'command' }); }
    s.resolveTop(); s.show('Skullbriar back'); hand(s); chars(s, 'Skullbriar, the Walking Grave'); s.settle(); s.show('end'); hand(s);
  },

  'R2-190': () => {
    const s = new Stage('R2-190', [{ battlefield: ['Fortune, Loyal Steed', 'Lab Bear', 'Lab Elf', ...n(6, 'Mountain')], hand: ['Full Throttle'], library: ['Lightning Bolt', 'Sol Ring'] }, {}]);
    const fo = bf(s, 'Fortune, Loyal Steed'), lb = bf(s, 'Lab Bear'), le = bf(s, 'Lab Elf');
    s.put('Full Throttle', 0); s.settle(); s.show('Full Throttle resolved');
    s.abilities(fo);
    const k = s.behaviourOf(s.t.cards[fo].defId)!.faces[0].abilities.findIndex((x: any) => x.kind === 'activated');
    s.will(/saddle|tap/i, [le]);
    s.use(fo, k < 0 ? 0 : k, 0); s.settle(); s.show('saddled'); chars(s, 'Fortune, Loyal Steed');
    s.will(/exile|saddled|Fortune/i, (q: any) => { s.note(`offered: ${(q.among ?? q.options ?? []).map((i: string) => s.label(i)).join(', ')}`); return q.kind === 'may' ? true : [le]; });
    s.will(/scry/i, (q: any) => { s.note(`scry shows: ${q.cards.map((i: string) => s.name(i)).join(', ')}`); return { top: q.cards, away: [] }; });
    s.will(/block with which/i, [], 1, true);
    let combat = 0;
    s.will(/with which creatures/i, (q: any) => {
      combat++;
      s.show(`combat ${combat}: attackers are asked for`); lives(s); chars(s, 'Lab Bear'); chars(s, 'Fortune, Loyal Steed');
      if (combat === 1) return [fo, lb];
      if (combat === 2) { s.note('try to attack with Fortune'); s.act({ kind: 'answer', seat: 0, answer: [fo] }, 'answers: Fortune, Loyal Steed'); }
      return [lb];
    }, 0, true);
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers' }, 'goes to combat'); s.replies(40); s.settle(); s.replies(40); s.show('after the combats'); lives(s); s.note(`step ${s.t.step}, turn ${s.t.turn}, combats asked ${combat}`); chars(s, 'Fortune, Loyal Steed'); chars(s, 'Lab Elf');
  },

  'R2-191': () => {
    const s = new Stage('R2-191', [{ battlefield: ['Species Specialist', 'Lab Bear', ...n(2, 'Mountain'), ...n(3, 'Plains'), ...n(2, 'Swamp')], hand: ['Ruinous Ultimatum'] }, { battlefield: ['Lab Bear', 'Lab Relic', 'Forest', 'Forest'] }, { battlefield: ['Lab Bear', "Saryth, the Viper's Fang", 'Forest', 'Forest'] }, { battlefield: ['Species Specialist', 'Swamp', 'Swamp'] }]);
    const mine = bf(s, 'Species Specialist'), dani = bf(s, 'Species Specialist', 3);
    s.abilities(mine);
    const b: any = s.behaviourOf(s.t.cards[mine].defId);
    const m = JSON.stringify(b).match(/"choice":"([a-z_]+)"/);
    const key = m ? (m[1] === 'card_name' ? 'name' : m[1]) : 'creature_type';
    s.note(`the chosen type is set by hand (key ${key})`);
    s.setup({ type: 'choose', seat: 0, iid: mine, key, value: 'Bear' }); s.setup({ type: 'choose', seat: 3, iid: dani, key, value: 'Bear' });
    s.will(/draw/i, true, undefined, true);
    order(s);
    s.put('Ruinous Ultimatum', 0); s.resolveTop(); s.show('Ultimatum resolved'); hand(s); hand(s, 3);
    for (let i = 0; i < 6 && s.snap?.stack.items.length; i++) { s.resolveTop(); s.show(`after trigger ${i + 1}`); hand(s); hand(s, 3); }
    s.show('end'); zone(s, 0, 'graveyard'); zone(s, 3, 'graveyard');
  },

  'R2-192': () => {
    const build = () => {
      const s = new Stage('R2-192', [{ battlefield: ['Agitator Ant', ...n(4, 'Mountain'), ...n(4, 'Plains')], hand: ['Disrupt Decorum', 'Settle the Wreckage'] }, { battlefield: ['Lab Bear', 'Lab Elf'], library: n(4, 'Forest') }, { battlefield: ['Lab Elf'] }]);
      const ids = { ant: bf(s, 'Agitator Ant'), ob: bf(s, 'Lab Bear', 1), oe: bf(s, 'Lab Elf', 1), ce: bf(s, 'Lab Elf', 2) };
      const goaded = () => s.note(`goaded: ${JSON.stringify(Object.values(ids).map((i) => [s.name(i), (s.t.cards[i] as any).goadedBy]))}`);
      s.put('Disrupt Decorum', 0, {}, { pay: n(4, 'Mountain') }); s.settle(); s.show('Decorum resolved'); goaded();
      s.will(/Agitator Ant/i, (q: any, st: any) => { const seat = st.snap.pending.seat; if (q.kind === 'may') return seat !== 2; if (seat === 0) return [ids.ant]; return [ids.ob]; }, undefined, true);
      step(s, 'end'); s.show('end step, trigger'); s.settle(); s.show('Ant resolved'); goaded();
      s.to('next_turn'); s.show("Opp's turn");
      return { s, ...ids };
    };
    {
      const { s } = build();
      s.note('Try A (this copy only): Opp tries to attack with nothing');
      s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [] }, 'attacks with nothing');
      if (s.snap?.pending) s.reply([]);
      s.show('after trying no attack'); s.note(`step ${s.t.step}; asked now: ${s.question?.text ?? 'nothing'}`);
    }
    {
      const { s, ob, oe } = build();
      s.note('Try B (this copy only): Opp tries Lab Bear at You, Lab Elf at Cara');
      s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [{ iid: ob, defender: 0 }, { iid: oe, defender: 2 }] }, 'attacks: Lab Bear → You, Lab Elf → Cara');
      s.show('after that try'); s.note(`step ${s.t.step}; asked now: ${s.question?.text ?? 'nothing'}; defenders: ${[ob, oe].map((i) => `${s.name(i)} attacking=${s.chars(i).attacking} seat=${s.chars(i).attackingSeat}`).join(', ')}`);
    }
    const { s, ant, ob, oe, ce } = build();
    s.note('The line: Opp attacks Cara with both (You raise a hand first, so You get priority in the declare attackers step)');
    s.will(/attack whom/i, /All attack Cara/, 1); s.will(/block with which/i, [], 2, true); s.will(/with which creatures/i, () => { s.act({ kind: 'hold', seat: 0 }, 'raises a hand (hold)'); return [ob, oe]; }, 1, true);
    s.act({ kind: 'advance', seat: 1, until: 'declare_attackers' }, 'goes to combat'); s.replies();
    for (let i = 0; i < 6 && !s.chars(ob).attacking && s.t.activeSeat === 1; i++) { if (s.snap?.stack.priority !== null && s.snap?.stack.priority !== undefined) s.pass(); else { s.act({ kind: 'advance', seat: 1, until: 'declare_attackers' }, 'goes to declare attackers'); s.replies(); } }
    if (s.snap?.stack.priority !== 0) s.pass();
    s.show('attack on Cara'); s.note(`step ${s.t.step}, priority ${s.snap?.stack.priority}; ${[ob, oe].map((i) => `${s.name(i)} attacking=${s.chars(i).attacking} seat=${s.chars(i).attackingSeat}`).join(', ')}`);
    s.will(/target/i, 'p1', 0); s.will(/search|basic/i, (q: any, st: any) => (q.kind === 'may' ? true : (q.among ?? []).filter((x: string) => st.name(x) === 'Forest').slice(0, 2)), 1, true);
    s.put('Settle the Wreckage', 0, {}, { pay: n(4, 'Plains') }); s.resolveTop(); s.show('Settle resolved'); lives(s); zone(s, 1, 'exile');
    if (s.t.activeSeat !== 2) { s.to('next_turn'); }
    s.show("Cara's turn"); s.note(`turn ${s.t.turn}, active ${s.t.activeSeat}, step ${s.t.step}`);
    s.note('Cara tries Lab Elf at You');
    s.act({ kind: 'advance', seat: 2, until: 'declare_attackers', attackers: [{ iid: ce, defender: 0 }] }, 'attacks: Lab Elf → You'); s.show('after that try'); s.note(`step ${s.t.step}; asked now: ${s.question?.text ?? 'nothing'}; Lab Elf attacking=${s.chars(ce)?.attacking} seat=${s.chars(ce)?.attackingSeat}`);
    if (s.t.step === 'main1' || s.t.step === 'beginning_of_combat') { s.act({ kind: 'advance', seat: 2, until: 'declare_attackers', attackers: [{ iid: ce, defender: 1 }] }, 'attacks: Lab Elf → Opp'); }
    s.replies(); if (s.t.activeSeat === 2 && ['declare_attackers', 'declare_blockers'].includes(s.t.step!)) step(s, 'main2'); s.settle(); s.show('end'); lives(s);
  },

  'R2-193': () => {
    const s = new Stage('R2-193', [{ battlefield: ['It That Betrays', 'Forest'], hand: ["Legolas's Quick Reflexes"] }, { battlefield: ['Lab Dragon', 'Lab Relic', 'Forest', 'Plains'], hand: ['Swords to Plowshares'] }, { battlefield: ['Lab Bear'] }, {}]);
    const it = bf(s, 'It That Betrays'), dr = bf(s, 'Lab Dragon', 1), rel = bf(s, 'Lab Relic', 1), fo = bf(s, 'Forest', 1);
    s.will(/target/i, [it], 0);
    s.put("Legolas's Quick Reflexes", 0); s.show('Reflexes on the stack');
    s.pass(); s.note(`priority seat ${s.snap?.stack.priority}`);
    aim(s, 'Swords to Plowshares', 1, it); zone(s, 1, 'hand');
    s.resolveTop(); s.show('Reflexes resolved'); chars(s, 'It That Betrays');
    give(s, 1); aim(s, 'Swords to Plowshares', 1, it); zone(s, 1, 'hand');
    order(s, /annihilat/i);
    s.will(/target/i, [dr], 0);
    s.will(/block with which/i, [], 1, true);
    s.will(/sacrifice/i, (q: any) => { s.note(`asked of seat ${s.snap!.pending!.seat}: ${q.among.map((i: string) => s.label(i)).join(', ')}`); return [rel, fo]; }, 1);
    s.attack([it]); s.show('attack, triggers');
    for (let i = 0; i < 6 && s.snap?.stack.items.length; i++) { s.resolveTop(); s.show(`after stack item ${i + 1}`); }
    if (s.t.step === 'declare_attackers') s.block([]); if (['declare_attackers', 'declare_blockers'].includes(s.t.step!)) step(s, 'main2'); s.settle(); s.show('end'); lives(s);
    for (const i of [rel, fo]) s.note(`${s.name(i)}: zone ${s.zoneOf(i)}, controller ${s.t.players[s.t.cards[i].controller].name}, owner ${s.t.players[s.t.cards[i].owner].name}`);
  },
});
