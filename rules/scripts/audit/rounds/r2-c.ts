// @ts-nocheck
import { Stage, play } from '../stage';

const n = (k: number, c: string) => Array(k).fill(c) as string[];
const step = (s: Stage, until: string) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until: until as never }, `goes to ${until}`); s.replies(); return s; };
/** Finish the combat under way, if it has not finished by itself. */
const dmg = (s: Stage) => { s.settle(); if (['declare_attackers', 'declare_blockers'].includes(s.t.step!)) { step(s, 'combat_damage'); } return s; };
const hand = (s: Stage, seat = 0) => s.note(`${s.t.players[seat].name} hand: ${s.t.players[seat].zones.hand.map((i) => s.name(i)).join(', ') || 'empty'}`);
const lib = (s: Stage, seat = 0, k = 8) => s.note(`${s.t.players[seat].name} library from top: ${s.t.players[seat].zones.library.slice(0, k).map((i) => s.name(i)).join(', ')} … bottom 3: ${s.t.players[seat].zones.library.slice(-3).map((i) => s.name(i)).join(', ')}`);
const chars = (s: Stage, name: string, seat = 0) => { const i = s.findAny(name, seat, 'battlefield'); s.note(`${s.name(i)} chars: ${JSON.stringify(s.chars(i))}`); };
const lives = (s: Stage) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}`).join(', ')}`);
const dmgOf = (s: Stage, ...ids: string[]) => ids.forEach((i) => s.note(`${s.name(i)}: zone ${s.zoneOf(i)}, damage marked ${(s.t.cards[i] as any)?.damage ?? (s.snap?.overlay as any)?.damage?.[i] ?? 0}`));
const bf = (s: Stage, name: string, seat = 0) => s.find(name, seat, 'battlefield');
/** Order triggers: the regexes in the order they are to be put on the stack (first = bottom). */
const order = (s: Stage, ...res: RegExp[]) => s.will(/order/i, (q: any) => { const rank = (l: string) => { const k = res.findIndex((r) => r.test(l)); return k < 0 ? res.length : k; }; return [...q.items].sort((a, b) => rank(a.label) - rank(b.label)).map((i) => i.id); });

play({
  'R2-056': () => {
    const s = new Stage('R2-056', [
      { battlefield: ['Up the Beanstalk', ...n(8, 'Mountain')], graveyard: ['Aurora Phoenix'], hand: ['Call Forth the Tempest'], library: ['Forest', 'Forest', 'Warstorm Surge', 'Forest', 'Forest', 'Blasting Station'] },
      { battlefield: ['Lab Dragon', 'Tree of Redemption'] },
    ]);
    const dragon = bf(s, 'Lab Dragon', 1), tree = bf(s, 'Tree of Redemption', 1);
    // first on the stack = bottom: cascade, cascade, Phoenix, Beanstalk on top
    order(s, /cascade/i, /Phoenix|return/i, /draw|Beanstalk/i);
    s.will(/cast Warstorm Surge/i, 'Warstorm Surge'); s.will(/cast Blasting Station/i, 'Blasting Station');
    s.put('Call Forth the Tempest', 0, {}, { pay: n(8, 'Mountain') }); s.show('cast, triggers on the stack');
    s.resolveTop(); s.show('after the top trigger (Beanstalk) resolves'); hand(s);
    s.resolveTop(); s.show('after the Phoenix trigger resolves'); hand(s); lib(s);
    s.resolveTop(); s.show('after the first cascade resolves'); lib(s);
    s.resolveTop(); s.show('after the next item'); hand(s);
    s.resolveTop(); s.show('after the next item (Warstorm Surge)'); lib(s);
    s.resolveTop(); s.show('after the next item (second cascade)'); lib(s);
    s.resolveTop(); s.show('after the next item (Blasting Station)');
    s.settle(); s.show('all resolved'); hand(s); lib(s); lives(s); dmgOf(s, dragon, tree);
  },

  'R2-057': () => {
    const s = new Stage('R2-057', [{ battlefield: ['Horizon Explorer', 'Lab Bear', 'Mountain'], hand: ['Pinnacle Monk // Mystic Peak', 'Elvish Mystic'] }, {}]);
    s.will(/pay 3 life/i, false);
    s.will(/apply|order|first|which/i, (q: any) => { if (q.kind === 'order_items') { const x = [...q.items].sort((a, b) => Number(/Horizon|untapped/i.test(a.label)) - Number(/Horizon|untapped/i.test(b.label))); return x.map((i) => i.id); } if (q.options) { const k = q.options.findIndex((o: string) => /Peak|pay|tapped/i.test(o) && !/Horizon|untapped/i.test(o)); return Math.max(0, k); } return true; });
    s.will(/search/i, 'Forest');
    s.land('Pinnacle Monk // Mystic Peak', 0, 1); s.settle(); s.show('Mystic Peak played'); lives(s);
    const ex = bf(s, 'Horizon Explorer'), bear = bf(s, 'Lab Bear');
    s.attack([ex, bear]); s.show('attack declared, trigger'); s.settle(); s.show('Explorer trigger resolved'); s.block([]); step(s, 'main2'); s.settle(); s.show('after damage'); lives(s);
    s.show('main 2');
    const lander = s.t.players[0].zones.battlefield.find((i) => s.name(i) === 'Lander');
    s.note(`Landers on your battlefield: ${s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Lander').length}`);
    if (lander) { s.abilities('Lander'); s.use('Lander', 0, 0, { pay: ['Pinnacle Monk // Mystic Peak:R', 'Mountain'] }); s.settle(); s.show('after the Lander'); }
    s.put('Elvish Mystic', 0, {}, { pay: ['Forest'] }); s.settle(); s.show('end'); lives(s);
  },

  'R2-058': () => {
    const s = new Stage('R2-058', [{ battlefield: ['Anzrag, the Quake-Mole', 'Thassa, God of the Sea', 'Lab Bear', 'Island', 'Island'] }, { battlefield: ['Lab Bear', 'Lab Elf'] }]);
    const az = bf(s, 'Anzrag, the Quake-Mole'), mybear = bf(s, 'Lab Bear'), th = bf(s, 'Thassa, God of the Sea'), obear = bf(s, 'Lab Bear', 1), oelf = bf(s, 'Lab Elf', 1);
    chars(s, 'Thassa, God of the Sea');
    s.to('beginning_of_combat'); s.show('beginning of combat');
    s.note('(script) first try to declare Thassa as an attacker (the line expects she cannot attack)');
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: th, defender: 1 }] }, 'attacks with Thassa (test)'); s.replies(); s.show('after trying Thassa');
    s.attack([az, mybear]); s.show('attacks declared');
    s.block([[obear, az]]); s.show('blocked, trigger');
    s.settle(); s.show('after the Anzrag trigger'); step(s, 'beginning_of_combat'); s.settle(); s.show('after combat damage 1'); dmgOf(s, az, mybear, obear); lives(s);
    s.show('additional combat phase: beginning of combat');
    s.abilities('Thassa, God of the Sea');
    s.will(/target/i, (q: any) => { s.note(`Thassa target choices: ${q.among?.map((i: string) => s.name(i)).join(', ')}`); return [az]; });
    { const a = s.behaviourOf(s.t.cards[th].defId)!.faces[0].abilities; const k = a.findIndex((x: any) => x.kind === 'activated'); s.use(th, k, 0, { pay: ['Island', 'Island'] }); }
    s.settle(); s.show('after Thassa');
    s.attack([az]); s.show('second attack');
    s.note('Opp tries to block with Lab Elf'); s.block([[oelf, az]]); s.show('after the try');
    if (s.t.step === 'declare_attackers') s.block([]);
    s.settle(); step(s, 'main2'); s.settle(); s.show('after combat damage 2, next phase'); lives(s); dmgOf(s, az);
  },

  'R2-059': () => {
    const s = new Stage('R2-059', [{ battlefield: ['Blasting Station', 'Lab Elf', ...n(5, 'Forest')], hand: ['Ainok Survivalist'], command: ['Yedora, Grave Gardener'] }, { battlefield: ['Lab Relic'] }]);
    const relic = bf(s, 'Lab Relic', 1), elf = bf(s, 'Lab Elf'), st = bf(s, 'Blasting Station');
    const a = s.find('Ainok Survivalist', 0, 'hand');
    s.abilities('Blasting Station');
    s.will(/sacrifice/i, [elf]); s.will(/target/i, 'p1');
    s.use('Blasting Station', 0, 0); s.settle(); s.show('first activation resolved'); lives(s);
    s.will(/untap/i, true);
    s.put('Ainok Survivalist', 0, { faceDown: 'megamorph' }, { pay: n(3, 'Forest') }); s.show('face down on the stack');
    s.resolveTop(); s.show('face down resolved, trigger'); chars(s, a);
    s.settle(); s.show('Station trigger resolved');
    s.note('(script) no answer is queued for the Survivalist trigger\'s target; if none is asked, the engine chose it');
    s.act({ kind: 'turn_face_up', seat: 0, iid: a, pay: { sources: s.sources(['Forest', 'Forest'], 0).map((x) => ({ iid: x.iid, index: x.index })) } }, 'turns the Survivalist face up (megamorph, 2 Forests)');
    s.replies(); s.show('turned face up, trigger on the stack'); chars(s, a);
    s.will(/sacrifice/i, [a]); s.will(/target/i, 'p1');
    s.use('Blasting Station', 0, 0); s.show('second activation, both on the stack');
    s.settle(); s.show('all resolved'); lives(s);
  },

  'R2-060': () => {
    const s = new Stage('R2-060', [{ battlefield: ['Hellkite Tyrant', ...n(3, 'Mountain')] }, { battlefield: ['Anzrag, the Quake-Mole', 'Lab Relic', 'Treetop Village', ...n(3, 'Plains')], hand: ['Mithril Coat'] }]);
    const az = bf(s, 'Anzrag, the Quake-Mole', 1), ty = bf(s, 'Hellkite Tyrant');
    s.setup({ type: 'tap', seat: 1, iids: [az], tapped: true });
    s.will(/target/i, (q: any) => { s.note(`Coat trigger choices: ${q.among?.map((i: string) => s.name(i)).join(', ')}`); return [az]; }, 1);
    s.attack([ty]); s.show('attack declared');
    const coat = s.find('Mithril Coat', 1, 'hand'); s.put('Mithril Coat', 1); s.show('Coat on the stack'); s.resolveTop(); s.show('Coat resolved'); s.settle(); s.show('trigger resolved'); chars(s, 'Anzrag, the Quake-Mole', 1);
    s.block([]); dmg(s); s.settle(); s.show('after damage and trigger'); lives(s);
    s.to('main2'); s.show('main 2');
    s.abilities(coat);
    const a = s.behaviourOf(s.t.cards[coat].defId)!.faces[0].abilities; const k = a.findIndex((x: any) => x.kind === 'activated');
    s.note('try to equip Anzrag, then the Tyrant');
    s.will(/target|equip/i, (q: any) => { s.note(`equip choices offered: ${q.among?.map((i: string) => s.name(i)).join(', ')}`); return [az]; });
    s.will(/target|equip/i, [ty]);
    s.use(coat, k < 0 ? 0 : k, 0, { pay: n(3, 'Mountain') }); s.show('after trying Anzrag'); s.use(coat, k, 0, { pay: n(3, 'Mountain') }); s.show('equip activated'); s.settle(); s.show('end');
    chars(s, 'Hellkite Tyrant'); chars(s, 'Anzrag, the Quake-Mole', 1);
    s.note(`Coat: controller ${s.t.players[s.t.cards[coat].controller].name}, attached to ${s.t.cards[coat].attachedTo ? s.name(s.t.cards[coat].attachedTo) : 'nothing'}`);
  },

  'R2-061': () => {
    const s = new Stage('R2-061', [{ battlefield: ['Setessan Champion', ...n(3, 'Island')], hand: ['Fear of Impostors'] }, { battlefield: n(4, 'Forest'), hand: ['Toski, Bearer of Secrets'], library: ['Forest', 'Evolution Sage', 'Forest'] }]);
    s.to('next_turn'); s.note('CHANGED: an extra Forest on top of Opp\'s library is what Opp draws for the turn, so the manifest looks at Evolution Sage and a Forest as written'); s.show("Opp's turn");
    const champ = bf(s, 'Setessan Champion');
    order(s, /counter target|counter/i, /Champion|draw|\+1\/\+1/i);
    const toski = s.find('Toski, Bearer of Secrets', 1, 'hand');
    s.put('Toski, Bearer of Secrets', 1, {}, { pay: n(4, 'Forest') }); s.show('Toski on the stack');
    s.pass(); s.will(/target/i, (q: any) => { s.note(`Fear target choices: ${q.among?.join(', ')}`); return q.among ? [q.among.find((i: string) => s.label(i) === 'Toski, Bearer of Secrets') ?? q.among[0]] : true; });
    s.put('Fear of Impostors', 0, {}, { pay: n(3, 'Island') }); s.show('Fear on the stack');
    s.resolveTop(); s.show('Fear resolved, triggers');
    s.will(/manifest|look|dread/i, (q: any) => (q.among ?? q.cards) ? [(q.among ?? q.cards).find((i: string) => s.name(i) === 'Evolution Sage')] : true, 1);
    s.resolveTop(); s.show('after the Champion trigger'); hand(s);
    s.resolveTop(); s.show('after the counter trigger');
    s.settle(); s.show('all resolved'); chars(s, 'Setessan Champion'); hand(s); lib(s, 1, 3);
    const fd = s.t.players[1].zones.battlefield.find((i) => s.t.cards[i].faceDown);
    if (fd) { const { canSee } = require('@/game/view'); s.note(`face-down card under Opp: ${s.name(fd)}; you see it: ${canSee(s.t, fd, 0)}; Opp sees it: ${canSee(s.t, fd, 1)}; chars ${JSON.stringify(s.chars(fd))}`); }
    hand(s, 1);
  },

  'R2-062': () => {
    const s = new Stage('R2-062', [{ battlefield: ['Evolution Sage', 'Skullbriar, the Walking Grave', ...n(3, 'Forest')], hand: ['Springbloom Druid'] }, { battlefield: ['Lab Bear'] }]);
    const sk = bf(s, 'Skullbriar, the Walking Grave'), bear = bf(s, 'Lab Bear', 1);
    s.setup({ type: 'counter', seat: 0, iid: sk, kind: '+1/+1', delta: 1 }); s.setup({ type: 'counter', seat: 1, iid: bear, kind: '+1/+1', delta: 1 }); s.setup({ type: 'poison', seat: 1, delta: 1 });
    s.will(/sacrifice a land\?/i, true);
    s.will(/sacrifice a land$/i, (q: any) => [q.among.find((i: string) => s.name(i) === 'Forest' && s.t.cards[i].tapped)]);
    s.will(/search/i, ['Forest', 'Forest']);
    s.will(/proliferate/i, [sk, 'p1'], undefined, true);
    s.put('Springbloom Druid', 0, {}, { pay: n(3, 'Forest') }); s.settle.bind(s);
    s.resolveTop(); s.show('Druid resolved, trigger');
    s.resolveTop(); s.show("Druid's ability resolved, Sage triggers on the stack");
    s.resolveTop(); s.show('after the first proliferate');
    s.resolveTop(); s.show('after the second proliferate');
    s.settle(); s.show('end'); chars(s, 'Skullbriar, the Walking Grave');
    s.note(`poison: ${s.t.players.map((p) => `${p.name} ${p.poison}`).join(', ')}`);
  },

  'R2-063': () => {
    const s = new Stage('R2-063', [{ battlefield: ['Warstorm Surge', 'Zendikar Resurgent', 'Forest', 'Forest'], hand: ['Spelunking', 'Treetop Village', 'Evolution Sage'] }, {}]);
    const [f1, f2] = s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Forest');
    s.abilities('Forest');
    s.act({ kind: 'activate', seat: 0, iid: f1, index: 0, pay: { sources: [] } }, 'taps Forest 1 for mana'); s.replies(); s.show('one Forest tapped');
    s.act({ kind: 'activate', seat: 0, iid: f2, index: 0, pay: { sources: [] } }, 'taps Forest 2 for mana'); s.replies(); s.show('both Forests tapped');
    s.will(/put a land card/i, true);
    s.will(/put a land card|which land/i, 'Treetop Village');
    s.will(/enters tapped|apply|order|first/i, (q: any) => { if (q.kind === 'order_items') return [...q.items].sort((a, b) => Number(/Spelunking|untapped/i.test(a.label)) - Number(/Spelunking|untapped/i.test(b.label))).map((i) => i.id); if (q.options) { const k = q.options.findIndex((o: string) => /Treetop|tapped/i.test(o) && !/Spelunking|untapped/i.test(o)); return Math.max(0, k); } return true; });
    s.will(/target/i, 'p1');
    s.put('Spelunking', 0, {}, { pay: [] }); s.show('Spelunking cast'); s.settle(); s.show('Spelunking and its trigger resolved'); hand(s); lives(s);
    const tv = s.t.players[0].zones.battlefield.find((i) => s.name(i) === 'Treetop Village');
    if (tv) { s.note(`Treetop Village tapped: ${s.t.cards[tv].tapped}`); s.abilities(tv); s.act({ kind: 'activate', seat: 0, iid: tv, index: s.behaviourOf(s.t.cards[tv].defId)!.faces[0].abilities.findIndex((x: any) => x.isManaAbility), pay: { sources: [] } }, 'taps Treetop Village for mana'); s.replies(); s.show('Village tapped'); }
    s.put('Evolution Sage', 0, {}, { pay: [] }); s.show('Sage cast');
    s.resolveTop(); s.show('after the draw'); hand(s);
    s.resolveTop(); s.show('Sage resolved');
    s.settle(); s.show('end'); hand(s); lives(s);
    s.note('(script) check of the unused land play: play a Forest from hand'); s.land('Forest'); s.settle(); s.show('after the check');
  },

  'R2-064': () => {
    const s = new Stage('R2-064', [{ battlefield: ['Szarel, Genesis Shepherd', 'Forest', 'Forest', 'Treetop Village'], hand: ['Springbloom Druid', 'Forest'] }, {}]);
    s.note('CHANGED: a Forest is also in your hand, only to test afterwards that no second land can be played');
    s.will(/sacrifice a land\?/i, true); s.will(/sacrifice a land$/i, 'Treetop Village'); s.will(/search/i, ['Forest', 'Forest']);
    const sz = bf(s, 'Szarel, Genesis Shepherd');
    s.put('Springbloom Druid', 0, {}, { pay: ['Forest', 'Forest', 'Treetop Village:G'] });
    s.resolveTop(); s.show('Druid resolved, trigger');
    s.will(/target/i, (q: any) => { s.note(`Szarel trigger choices: ${q.among?.map((i: string) => s.name(i)).join(', ')} (min ${q.min} max ${q.max})`); return [q.among.find((i: string) => s.name(i) === 'Springbloom Druid')]; });
    s.resolveTop(); s.show("Druid's ability resolved");
    s.settle(); s.show('Szarel trigger resolved'); chars(s, 'Springbloom Druid');
    s.land('Treetop Village'); s.settle(); s.show('Village played from graveyard');
    s.land('Forest'); s.settle(); s.show('end');
  },

  'R2-065': () => {
    const s = new Stage('R2-065', [{ battlefield: ['Trail of Mystery', ...n(6, 'Forest')], hand: ['Threats Around Every Corner'], library: ['Ainok Survivalist', 'Swamp'] }, { battlefield: ['Lab Relic'] }]);
    s.will(/manifest/i, (q: any) => ((q.among ?? q.cards) ? [(q.among ?? q.cards).find((i: string) => s.name(i) === 'Ainok Survivalist')] : true));
    order(s, /Threats/i, /Trail/i);
    s.will(/search/i, (q: any) => (q.among ? [q.among.find((i: string) => s.name(i) === 'Forest')] : true));
    s.will(/search/i, (q: any) => (q.among ? [q.among.find((i: string) => s.name(i) === 'Forest')] : true));
    s.will(/search/i, (q: any) => (q.among ? [q.among.find((i: string) => s.name(i) === 'Forest')] : true));
    s.will(/search/i, (q: any) => (q.among ? [q.among.find((i: string) => s.name(i) === 'Forest')] : true));
    s.put('Threats Around Every Corner', 0, {}, { pay: n(4, 'Forest') });
    s.resolveTop(); s.show('Threats resolved, enter trigger');
    s.resolveTop(); s.show('manifest dread done, two triggers');
    s.resolveTop(); s.show('after the first trigger (Trail)'); hand(s);
    s.settle(); s.show('after the second trigger (Threats)'); hand(s);
    const fd = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].faceDown)!;
    s.act({ kind: 'turn_face_up', seat: 0, iid: fd, pay: { sources: s.sources(['Forest', 'Forest'], 0).map((x) => ({ iid: x.iid, index: x.index })) } }, 'turns it face up, paying {1}{G} with 2 Forests');
    s.replies(); s.show('face up, triggers');
    s.settle(); s.show('end'); chars(s, 'Ainok Survivalist'); hand(s);
    s.note(`lands on your battlefield: ${s.t.players[0].zones.battlefield.filter((i) => /Forest|Swamp/.test(s.name(i))).length}`);
  },

  'R2-066': () => {
    const s = new Stage('R2-066', [{ battlefield: ['Goro-Goro and Satoru', 'Mountain'], hand: ['Frantic Scapegoat'] }, { battlefield: ['Lab Bear'] }]);
    const gg = bf(s, 'Goro-Goro and Satoru'), bear = bf(s, 'Lab Bear', 1);
    s.will(/suspect/i, true, 0, true);
    order(s, /Scapegoat|suspect/i, /Goro|Dragon/i);
    s.put('Frantic Scapegoat', 0, {}, { pay: ['Mountain'] }); s.settle(); s.show('Scapegoat on the battlefield'); chars(s, 'Frantic Scapegoat');
    const sc = bf(s, 'Frantic Scapegoat');
    s.attack([gg, sc]); s.show('attack declared');
    s.note('Opp tries to block the Scapegoat with Lab Bear alone'); s.block([[bear, sc]]); s.show('after the try');
    if (s.t.step === 'declare_attackers') s.block([]);
    step(s, 'combat_damage'); s.show('damage dealt, triggers'); lives(s);
    s.settle(); s.show('triggers resolved'); chars(s, 'Frantic Scapegoat');
    const d = s.t.players[0].zones.battlefield.find((i) => /Spirit|Dragon/.test(s.name(i)));
    if (d) s.note(`token chars: ${JSON.stringify(s.chars(d))}`);
  },

  'R2-067': () => {
    const build = (note: string) => {
      const s = new Stage('R2-067', [
        { battlefield: ['Marisi, Breaker of the Coil', 'Lab Bear', "Trailblazer's Boots", 'Forest', 'Forest'] },
        { battlefield: ['Lab Dragon', 'Lab Elf', 'Treetop Village', 'Mountain'], hand: ['Lightning Bolt'] },
        { battlefield: ['Lab Elf'] },
      ]);
      s.note(note);
      const ids = { ma: bf(s, 'Marisi, Breaker of the Coil'), bear: bf(s, 'Lab Bear'), boots: bf(s, "Trailblazer's Boots"), dragon: bf(s, 'Lab Dragon', 1), oelf: bf(s, 'Lab Elf', 1), celf: bf(s, 'Lab Elf', 2) };
      const a = s.behaviourOf(s.t.cards[ids.boots].defId)!.faces[0].abilities; const k = a.findIndex((x: any) => x.kind === 'activated');
      s.will(/target|equip/i, [ids.ma]);
      s.will(/block with which/i, [], undefined, true);
      order(s);
      s.use(ids.boots, k, 0, { pay: ['Forest', 'Forest'] }); s.settle(); s.show('Boots equipped');
      s.attack([[ids.ma, 1], [ids.bear, 2]]); s.show('attacks declared');
      s.note('Opp tries to cast Lightning Bolt'); s.will(/target/i, [ids.ma], 1); s.put('Lightning Bolt', 1); s.show('after the try');
      s.note('Opp tries to block Marisi with Lab Dragon'); s.block([[ids.dragon, ids.ma]]); s.show('after the block try');
      if (s.t.step === 'declare_attackers') s.block([]);
      if (s.t.step !== 'main2') step(s, 'combat_damage');
      s.show('damage, triggers'); lives(s);
      s.settle(); s.show('triggers resolved');
      for (const [i, c] of [[1, ids.dragon], [1, ids.oelf], [2, ids.celf]] as [number, string][]) s.note(`${s.name(c)} (${s.t.players[i].name}) chars: ${JSON.stringify(s.chars(c))}`);
      s.to('next_turn'); s.to('beginning_of_combat'); s.show('Opp: beginning of combat');
      return { s, ...ids };
    };
    {
      const { s } = build('(script) run 1 of 2: Opp tries to attack with nothing, then to attack You');
      s.note('Opp tries to attack with nothing'); s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [] }, 'attacks with nothing');
      if (s.snap?.pending) s.reply({ raw: [] });
      s.show('after the empty attack');
    }
    {
      const { s, dragon, oelf } = build('(script) run 2 of 2 (same line replayed): Opp tries to attack You, then attacks Cara');
      s.note('Opp tries to attack You with Lab Dragon and Lab Elf'); s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [{ iid: dragon, defender: 0 }, { iid: oelf, defender: 0 }] }, 'attacks You with both'); s.show('after attacking You');
      s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [{ iid: dragon, defender: 2 }, { iid: oelf, defender: 2 }] }, 'attacks Cara with both'); s.replies(); s.show('after attacking Cara');
    }
  },

  'R2-068': () => {
    const s = new Stage('R2-068', [{ battlefield: ['Knuckles the Echidna', 'Lab Bear', 'Lab Elf'] }, { battlefield: ['Lab Elf'] }, {}, {}]);
    const kn = bf(s, 'Knuckles the Echidna'), bear = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf'), oelf = bf(s, 'Lab Elf', 1);
    s.will(/assign|divide/i, { divide: [1, 1] });
    order(s);
    s.will(/block with which/i, [oelf], 1);
    s.attack([[kn, 1], [bear, 2], [elf, 2]]); s.show('after the first damage step, trigger on the stack'); lives(s);
    s.resolveTop(); s.show('after the next item'); lives(s);
    s.settle(); s.show('everything resolved'); lives(s); dmgOf(s, kn);
    s.note(`Treasures: ${s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Treasure').length}`);
  },

  'R2-069': () => {
    const s = new Stage('R2-069', [{ battlefield: ['Anointed Procession', 'Ojer Taq, Deepest Foundation // Temple of Civilization', 'Reckoner Bankbuster', 'Plains', 'Plains'], command: ['Kambal, Profiteering Mayor'] }, {}]);
    const bb = bf(s, 'Reckoner Bankbuster');
    s.setup({ type: 'counter', seat: 0, iid: bb, kind: 'charge', delta: 1 });
    s.abilities('Reckoner Bankbuster');
    s.will(/order|which|first|apply/i, (q: any) => { if (q.kind === 'order_items') return [...q.items].sort((a, b) => Number(!/Procession/.test(a.label)) - Number(!/Procession/.test(b.label))).map((i) => i.id); if (q.options) return Math.max(0, q.options.findIndex((o: string) => /Procession/.test(o))); if (q.among) return [q.among.find((i: string) => s.label(i) === 'Anointed Procession') ?? q.among[0]]; return true; }, undefined, true);
    const a = s.behaviourOf(s.t.cards[bb].defId)!.faces[0].abilities; const k = a.findIndex((x: any) => x.kind === 'activated');
    s.use(bb, k, 0, { pay: ['Plains', 'Plains'] }); s.show('activated'); s.settle(); s.show('resolved'); hand(s);
    const toks = s.t.players[0].zones.battlefield.filter((i) => ['Treasure', 'Pilot'].includes(s.name(i)));
    s.note(`Treasures: ${toks.filter((i) => s.name(i) === 'Treasure').length}, Pilots: ${toks.filter((i) => s.name(i) === 'Pilot').length}`);
    const p = toks.find((i) => s.name(i) === 'Pilot'); if (p) { s.note(`Pilot chars: ${JSON.stringify(s.chars(p))}`); s.abilities(p); s.note(`Pilot def: ${JSON.stringify(s.t.defs[s.t.cards[p].defId]?.oracleText)}`); }
  },

  'R2-070': () => {
    const s = new Stage('R2-070', [{ battlefield: ["Innkeeper's Talent", 'Vorinclex, Monstrous Raider', 'Toski, Bearer of Secrets', ...n(5, 'Forest')] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }]);
    const tal = bf(s, "Innkeeper's Talent"), tos = bf(s, 'Toski, Bearer of Secrets');
    s.abilities("Innkeeper's Talent");
    const a = s.behaviourOf(s.t.cards[tal].defId)!.faces[0].abilities;
    const lv = a.map((x: any, i: number) => (x.kind === 'activated' ? i : -1)).filter((i: number) => i >= 0);
    s.note(`activated ability indexes: ${lv.join(', ')}`);
    s.use(tal, lv[0], 0, { pay: ['Forest'] }); s.show('level 2 on the stack'); s.settle(); s.show('level 2');
    s.use(tal, lv[1], 0, { pay: n(4, 'Forest') }); s.settle(); s.show('level 3');
    s.note(`Talent: counters ${JSON.stringify(s.t.cards[tal].counters)}, chars ${JSON.stringify(s.chars(tal))}`);
    s.will(/target/i, [tos], 0);
    s.will(/apply first|order your|which .*(first|replacement)/i, (q: any) => { if (q.options) return Math.max(0, q.options.findIndex((o: string) => /Talent/.test(o))); if (q.items) return [...q.items].sort((x, y) => Number(!/Talent/.test(x.label)) - Number(!/Talent/.test(y.label))).map((i) => i.id); return true; });
    s.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' }, 'goes to beginning_of_combat'); s.replies(); s.show('combat trigger on the stack');
    s.settle(); s.show('trigger resolved'); chars(s, 'Toski, Bearer of Secrets');
    s.note('try to declare no attackers'); s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [] }, 'attacks with nothing'); if (s.snap?.pending) s.reply({ raw: [] }); s.show('after the empty attack');
    if (s.snap?.pending) s.reply({ raw: [tos] }); else s.attack([tos]);
    s.show('Toski attacks');
    s.will(/target/i, [tos], 1); s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt and ward');
    s.settle(); s.show('ward resolved');
    if (s.t.step === 'declare_attackers') s.block([]); s.settle(); s.show('after damage'); lives(s); hand(s);
  },

  'R2-071': () => {
    const s = new Stage('R2-071', [{ battlefield: [...n(4, 'Plains'), ...n(4, 'Island')], hand: ['Wingmantle Chaplain', 'Corrupted Shapeshifter'], command: ['Arcades, the Strategist'] }, {}]);
    s.put('Wingmantle Chaplain', 0, {}, { pay: n(4, 'Plains') }); s.resolveTop(); s.show('Chaplain resolved, trigger'); s.settle(); s.show('after the first trigger');
    s.will(/choose|enters|as /i, /0\/12/);
    s.put('Corrupted Shapeshifter', 0, {}, { pay: n(4, 'Island') }); s.show('Shapeshifter on the stack');
    s.resolveTop(); s.show('Shapeshifter resolved'); 
    s.settle(); s.show('end'); chars(s, 'Corrupted Shapeshifter');
    s.note(`Birds: ${s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Bird').length}`);
  },
  'R2-072': () => {
    const s = new Stage('R2-072', [{ battlefield: ['Treetop Village', ...n(6, 'Forest')], hand: ['Solid Ground'] }, { battlefield: ['Lab Bear'] }]);
    const tv = bf(s, 'Treetop Village'), bear = bf(s, 'Lab Bear', 1);
    s.will(/target/i, [tv]); s.will(/block with which/i, [bear], 1);
    s.will(/assign|divide/i, { divide: [2, 5] });
    s.put('Solid Ground', 0, {}, { pay: n(4, 'Forest') }); s.resolveTop(); s.show('Solid Ground resolved, trigger'); s.settle(); s.show('earthbend resolved'); chars(s, 'Treetop Village');
    const a = s.behaviourOf(s.t.cards[tv].defId)!.faces[0].abilities; const k = a.findIndex((x: any) => x.kind === 'activated' && !x.isManaAbility);
    s.use(tv, k, 0, { pay: ['Forest', 'Forest'] }); s.settle(); s.show('Village ability resolved'); chars(s, 'Treetop Village');
    s.attack([tv]); s.show('attacked');
    if (s.t.step === 'declare_attackers') s.block([[bear, tv]]);
    s.show('blocked');
    if (['declare_blockers'].includes(s.t.step!)) { step(s, 'main2'); }
    s.settle(); s.show('after damage'); lives(s); dmgOf(s, tv, bear);
    s.to('next_turn'); s.show('next turn'); chars(s, 'Treetop Village');
  },

  'R2-073': () => {
    const s = new Stage('R2-073', [{ battlefield: ['The Earth Crystal', 'Lab Bear', ...n(9, 'Forest')], hand: ['Rampant Rejuvenator'], command: ['Toph, the First Metalbender'] }, {}, {}, {}]);
    const cr = bf(s, 'The Earth Crystal'), bear = bf(s, 'Lab Bear');
    s.put('Rampant Rejuvenator', 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show('Rejuvenator resolved'); chars(s, 'Rampant Rejuvenator');
    const rr = bf(s, 'Rampant Rejuvenator');
    s.abilities('The Earth Crystal');
    s.will(/target/i, (q: any) => { s.note(`Crystal targets asked: min ${q.min} max ${q.max}`); return [rr, bear]; });
    s.will(/divide|distribute|counter/i, { divide: [1, 1] });
    const a = s.behaviourOf(s.t.cards[cr].defId)!.faces[0].abilities; const k = a.findIndex((x: any) => x.kind === 'activated');
    s.use(cr, k, 0, { pay: n(6, 'Forest') }); s.show('Crystal activated'); s.settle(); s.show('end');
    chars(s, 'Rampant Rejuvenator'); chars(s, 'Lab Bear');
  },

  'R2-074': () => {
    const s = new Stage('R2-074', [{ battlefield: ['Leyline of Anticipation', ...n(5, 'Forest')], hand: ['Temple of Enlightenment', 'Up the Beanstalk', 'Evolution Sage'], library: ['Island', 'Plains', 'Swamp'] }, {}]);
    s.will(/scry/i, (q: any) => { s.note(`scry shows: ${(q.cards ?? []).map((i: string) => s.name(i)).join(', ')}`); return { top: [], away: q.cards }; });
    s.land('Temple of Enlightenment'); s.show('Temple played, scry trigger');
    s.put('Up the Beanstalk', 0, {}, { pay: ['Forest', 'Forest'] }); s.show('Beanstalk cast over the scry trigger');
    s.resolveTop(); s.show('Beanstalk resolved'); s.resolveTop(); s.show('Beanstalk draw resolved'); hand(s);
    s.resolveTop(); s.show('scry resolved'); lib(s, 0, 4);
    s.to('next_turn'); s.show("Opp's turn");
    s.act({ kind: 'hold', seat: 0 }, 'raises a hand (hold)'); if (s.snap?.stack.priority !== 0) s.act({ kind: 'pass', seat: s.snap?.stack.priority ?? 1 }, 'pass');
    s.show('you have priority');
    s.land('Island'); s.show('after trying Island');
    s.put('Evolution Sage', 0, {}, { pay: n(3, 'Forest') }); s.show('Sage cast'); s.settle(); s.show('end');
  },

  'R2-075': () => {
    const s = new Stage('R2-075', [{ battlefield: ['Iroas, God of Victory', 'Ultima, Origin of Oblivion', "Jetmir's Garden"], hand: ["Trailblazer's Boots"] }, { battlefield: ['Lab Dragon', 'Lab Dragon'] }]);
    const ul = bf(s, 'Ultima, Origin of Oblivion'), gd = bf(s, "Jetmir's Garden");
    const [d1, d2] = s.t.players[1].zones.battlefield;
    chars(s, 'Iroas, God of Victory');
    s.will(/target/i, [gd]);
    s.note('when asked to block, Opp first names one Lab Dragon, then both');
    s.will(/block with which/i, [d1], 1); s.will(/block with which/i, [d1, d2], 1);
    s.will(/blocks which/i, 'Ultima', 1, true);
    s.will(/assign|divide/i, { divide: [4, 0] });
    s.attack([ul]); s.show('attack, trigger'); s.resolveTop(); s.show('trigger resolved, blocks'); chars(s, 'Ultima, Origin of Oblivion'); chars(s, "Jetmir's Garden");
    if (s.t.step === 'declare_attackers') s.block([[d1, ul], [d2, ul]]);
    if (['declare_blockers'].includes(s.t.step!)) step(s, 'main2');
    s.settle(); s.show('after damage'); lives(s); dmgOf(s, ul, d1, d2);
    s.abilities("Jetmir's Garden");
    s.note('(script) check: ask the Garden for red');
    const r = s.act({ kind: 'activate', seat: 0, iid: gd, index: 0, color: 'R', pay: { sources: [] } }, 'taps the Garden asking for R'); s.replies(); s.show(`after asking for R (${r ? 'accepted' : 'refused'})`);
    s.put("Trailblazer's Boots", 0); s.show('Boots cast'); s.settle(); s.show('end');
  },

  'R2-076': () => {
    const s = new Stage('R2-076', [{ battlefield: ['Reckoner Bankbuster', 'Midnight Crusader Shuttle', 'Plains', 'Plains'], command: ['Kolodin, Triumph Caster'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }]);
    const bb = bf(s, 'Reckoner Bankbuster'), sh = bf(s, 'Midnight Crusader Shuttle'), dr = bf(s, 'Lab Dragon', 1);
    s.setup({ type: 'counter', seat: 0, iid: bb, kind: 'charge', delta: 1 });
    const idx = (i: string) => s.behaviourOf(s.t.cards[i].defId)!.faces[0].abilities.findIndex((x: any) => x.kind === 'activated');
    s.use(bb, idx(bb), 0, { pay: ['Plains', 'Plains'] }); s.settle(); s.show('Bankbuster resolved'); hand(s);
    s.abilities('Midnight Crusader Shuttle');
    const crew = s.behaviourOf(s.t.cards[sh].defId)!.faces[0].abilities.findIndex((x: any) => x.kind === 'activated' && JSON.stringify(x.costs).includes('crew'));
    s.will(/crew/i, ['Pilot']);
    s.use(sh, crew, 0, { pay: 'self' }); s.settle(); s.show('crewed'); chars(s, 'Midnight Crusader Shuttle');
    s.will(/choose|vote|option|shuttle|denial|cooperat/i, (q: any) => { if (q.options) return q.options.length > 1 ? 1 : 0; if (q.among) return [q.among.includes(dr) ? dr : q.among[0]]; return true; }, 1);
    s.will(/.*/, (q: any) => (q.among ? [q.among.includes(dr) ? dr : q.among[0]] : true), 0);
    s.attack([sh]); s.show('attack, trigger'); s.settle(); s.show('trigger resolved');
    if (s.t.step === 'declare_attackers') s.block([]);
    if (['declare_blockers'].includes(s.t.step!)) step(s, 'main2');
    s.settle(); s.show('after damage'); lives(s);
    s.to('next_turn'); s.show('next turn'); chars(s, 'Midnight Crusader Shuttle');
  },

  'R2-077': () => {
    const run = (way: 'all' | 'button') => {
      const s = new Stage('R2-077', [
        { battlefield: ['Enduring Courage', ...n(4, 'Mountain')], hand: ['Roaming Throne'], command: ['Ozai, the Phoenix King'] },
        { battlefield: ['Lab Bear'] },
        { battlefield: ['Mountain'], hand: ['Spikefield Hazard // Spikefield Cave'] },
      ]);
      s.note(way === 'all' ? '(script) run 1 of 2: Cara presses Hold: All before the attack' : '(script) run 2 of 2: Cara raises a hand while the combat damage button is up');
      const ec = bf(s, 'Enduring Courage'), bear = bf(s, 'Lab Bear', 1);
      s.will(/creature type|type/i, 'Dog'); order(s);
      s.will(/block with which/i, [bear], 1); s.will(/block with which/i, [], 2, true); s.will(/blocks which attacker/i, 'Enduring Courage', 1);
      s.put('Roaming Throne', 0, {}, { pay: n(4, 'Mountain') }); s.show('Throne on the stack'); s.resolveTop(); s.show('Throne resolved, triggers'); s.settle(); s.show('triggers resolved');
      const th = bf(s, 'Roaming Throne'); chars(s, 'Roaming Throne');
      if (way === 'all') s.act({ kind: 'hold', seat: 2, mode: 'all' }, 'raises a hand (hold all)');
      else s.will(/^Combat damage/, () => { s.act({ kind: 'hold', seat: 2 }, 'raises a hand (hold) with the damage button up'); return 0; });
      s.will(/attack with which/i, ['Roaming Throne', 'Enduring Courage']); s.will(/attack whom/i, 'All attack Opp');
      s.attack([th, ec]); s.show('after the attack');
      dmgOf(s, ec);
      for (let i = 0; i < 4 && s.snap?.stack.priority !== 2 && s.snap?.stack.priority != null && !s.snap?.pending; i++) s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass');
      s.note(`step when Cara casts: ${s.t.step}`);
      s.will(/target/i, [ec], 2);
      s.put('Spikefield Hazard // Spikefield Cave', 2, {}, { pay: ['Mountain'] }); s.show('Hazard cast'); s.settle(); s.show('end'); lives(s); dmgOf(s, ec);
    };
    run('all'); run('button');
  },

  'R2-078': () => {
    const s = new Stage('R2-078', [{ battlefield: ['Absorbing Man and Titania', ...n(3, 'Mountain'), ...n(3, 'Forest')], hand: ['Kogla and Yidaro'] }, { battlefield: ['Tree of Redemption'] }]);
    const am = bf(s, 'Absorbing Man and Titania'), tree = bf(s, 'Tree of Redemption', 1);
    s.will(/choose 1|choose one|for Kogla/i, /fight/i);
    s.will(/target/i, (q: any) => { s.note(`fight target choices: ${q.among?.map((i: string) => s.name(i)).join(', ')}`); return [tree]; });
    s.put('Kogla and Yidaro', 0, {}, { pay: [...n(3, 'Mountain'), ...n(3, 'Forest')] }); s.resolveTop(); s.show('Kogla resolved, trigger on the stack'); s.settle(); s.show('trigger resolved'); chars(s, 'Kogla and Yidaro');
    const k = bf(s, 'Kogla and Yidaro'); dmgOf(s, k, tree);
    s.note('(script) check: try to attack with Kogla and Yidaro');
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: k, defender: 1 }] }, 'attacks with Kogla and Yidaro (test)'); s.show('after the try');
    s.attack([am]); s.show('attacked'); if (s.t.step === 'declare_attackers') s.block([]);
    if (['declare_blockers'].includes(s.t.step!)) step(s, 'main2');
    s.settle(); s.show('end'); lives(s);
  },

  'R2-079': () => {
    const s = new Stage('R2-079', [{ battlefield: ['Blasting Station', ...n(4, 'Forest')], hand: ['Rampant Rejuvenator', 'Forest'], command: ['Henzie "Toolbox" Torre'], library: ["Ziatora's Proving Ground", 'Swamp', 'Mountain'] }, {}]);
    s.note('CHANGED: a Forest is also in your hand, only to test at the end that the land play is unused');
    const bs = bf(s, 'Blasting Station');
    s.will(/untap/i, false); s.will(/search/i, ['Swamp', 'Mountain']);
    s.put('Rampant Rejuvenator', 0, {}, { pay: n(4, 'Forest') }); s.resolveTop(); s.show('Rejuvenator resolved'); chars(s, 'Rampant Rejuvenator'); s.settle(); s.show('untap declined');
    const rr = bf(s, 'Rampant Rejuvenator');
    s.will(/sacrifice/i, [rr]); s.will(/target/i, 'p1');
    s.use(bs, 0, 0); s.show('both on the stack'); s.resolveTop(); s.show('after the top item'); s.settle(); s.show('all resolved'); lives(s);
    const sw = s.t.players[0].zones.battlefield.find((i) => s.name(i) === 'Swamp');
    if (sw) { s.act({ kind: 'activate', seat: 0, iid: sw, index: 0, pay: { sources: [] } }, 'taps the Swamp for mana'); s.replies(); s.show('Swamp tapped'); }
    s.land('Forest'); s.settle(); s.show('end');
  },

  'R2-080': () => {
    const s = new Stage('R2-080', [{ battlefield: ['Lab Dragon', ...n(3, 'Mountain')], hand: ['Heraldic Banner', 'Spikefield Hazard // Spikefield Cave'], command: ['Tannuk, Steadfast Second'] }, { battlefield: ['Marketback Walker'] }]);
    const mw = bf(s, 'Marketback Walker', 1), dr = bf(s, 'Lab Dragon');
    s.setup({ type: 'counter', seat: 1, iid: mw, kind: '+1/+1', delta: 1 });
    s.will(/color|colour/i, (q: any) => { s.note(`colour options: ${q.options?.join(', ')}`); return Math.max(0, q.options.findIndex((o: string) => /red|\{R\}|^R$/i.test(o))); });
    s.put('Heraldic Banner', 0, {}, { pay: n(3, 'Mountain') }); s.settle(); s.show('Banner resolved');
    s.abilities('Heraldic Banner');
    const hb = bf(s, 'Heraldic Banner');
    s.will(/target/i, [mw]);
    s.put('Spikefield Hazard // Spikefield Cave', 0, {}, { pay: ['Heraldic Banner:R'] }); s.show('Hazard cast'); s.settle(); s.show('Hazard resolved'); hand(s, 1);
    s.attack([dr]); s.show('attacked'); if (s.t.step === 'declare_attackers') s.block([]);
    if (['declare_blockers'].includes(s.t.step!)) step(s, 'main2');
    s.settle(); s.show('end'); lives(s);
  },

  'R2-081': () => {
    const s = new Stage('R2-081', [{ battlefield: ['Beorn the Fierce', 'Lab Elf', ...n(4, 'Forest')], hand: ['Roaming Throne'] }, {}]);
    const be = bf(s, 'Beorn the Fierce'), elf = bf(s, 'Lab Elf');
    s.will(/creature type|type/i, 'Bear');
    s.put('Roaming Throne', 0, {}, { pay: n(4, 'Forest') }); s.settle(); s.show('Throne resolved'); chars(s, 'Roaming Throne'); chars(s, 'Beorn the Fierce');
    const th = bf(s, 'Roaming Throne');
    order(s);
    s.will(/target/i, (q: any) => { s.note(`first Beorn target choices: ${q.among?.map((i: string) => s.name(i)).join(', ')}`); return [elf]; });
    s.will(/target/i, (q: any) => { s.note(`second Beorn target choices: ${q.among?.map((i: string) => s.name(i)).join(', ')}`); return [th]; });
    s.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' }, 'goes to beginning_of_combat'); s.replies(); s.show('both triggers on the stack');
    s.resolveTop(); s.show('after the top trigger'); chars(s, 'Roaming Throne'); hand(s);
    s.will(/attack Opp with which/i, ['Beorn the Fierce', 'Lab Elf']); s.will(/attacks whom/i, 'Opp', 0, true);
    s.resolveTop(); s.show('after the other trigger'); chars(s, 'Lab Elf'); hand(s);
    if (s.t.step === 'beginning_of_combat') s.attack([be, elf]);
    s.show('attacked'); if (s.t.step === 'declare_attackers') s.block([]);
    if (['declare_blockers'].includes(s.t.step!)) step(s, 'main2');
    s.settle(); s.show('end'); lives(s); hand(s);
  },

  'R2-082': () => {
    const s = new Stage('R2-082', [{ battlefield: ['Ninja Pizza', 'Blasting Station', ...n(3, 'Forest')], hand: ['Marketback Walker'] }, {}]);
    const bs = bf(s, 'Blasting Station');
    s.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' }, 'goes to beginning_of_combat'); s.replies(); s.show('combat');
    step(s, 'main2'); s.show('main 2, trigger'); s.settle(); s.show('Food made');
    s.will(/untap/i, false);
    s.put('Marketback Walker', 0, { x: 2 }); s.show('Walker cast'); s.resolveTop(); s.show('Walker resolved'); chars(s, 'Marketback Walker'); s.settle(); s.show('untap declined'); lives(s);
    const w = bf(s, 'Marketback Walker');
    s.will(/sacrifice/i, [w]); s.will(/target/i, 'p1');
    s.use(bs, 0, 0); s.show('activated'); s.settle(); s.show('end'); lives(s); hand(s);
  },

  'R2-083': () => {
    const s = new Stage('R2-083', [
      { battlefield: ['Lab Elf', 'Lab Bear', "Trailblazer's Boots", 'Lab Relic', ...n(7, 'Forest')], hand: ['Roaming Throne', 'Silkguard'], command: ['Beorn the Fierce'] },
      { battlefield: n(5, 'Forest'), hand: ['Beast Within'] },
      { battlefield: ['Mountain'], hand: ['Lightning Bolt'] },
    ]);
    const elf = bf(s, 'Lab Elf'), bear = bf(s, 'Lab Bear');
    s.will(/creature type|type/i, 'Bear'); order(s);
    s.put('Roaming Throne', 0, {}, { pay: n(4, 'Forest') }); s.settle(); s.show('Throne resolved'); chars(s, 'Roaming Throne');
    const th = bf(s, 'Roaming Throne');
    s.act({ kind: 'hold', seat: 1 }, 'raises a hand (hold)');
    s.act({ kind: 'pass', seat: 0 }, 'passes with the stack empty'); s.show('Opp has priority');
    s.will(/target/i, [th], 1); s.will(/pay/i, true, 1);
    s.put('Beast Within', 1, {}, { pay: n(3, 'Forest') }); s.show('Beast Within cast, ward'); s.resolveTop(); s.show('ward resolved');
    s.will(/target/i, [th, elf], 0);
    s.put('Silkguard', 0, { x: 2 }, { pay: n(3, 'Forest') }); s.show('Silkguard cast'); s.resolveTop(); s.show('Silkguard resolved');
    for (const i of [th, elf, bear]) s.note(`${s.name(i)} chars: ${JSON.stringify(s.chars(i))}`);
    chars(s, "Trailblazer's Boots"); chars(s, 'Lab Relic');
    s.act({ kind: 'hold', seat: 2 }, 'raises a hand (hold)');
    s.resolveTop(); s.show('after Beast Within');
    for (let i = 0; i < 4 && s.snap?.stack.priority !== 2; i++) { const p = s.snap?.stack.priority ?? s.t.activeSeat; if (!s.act({ kind: 'pass', seat: p }, 'pass')) break; }
    s.show('Cara has priority');
    s.note('Cara tries Lightning Bolt. The target list shows what it may be aimed at; Lab Elf is not picked even if listed (there is one Bolt and one Mountain), Lab Bear is');
    s.will(/target/i, (q: any) => { s.note(`Bolt target choices: ${q.among?.map((x: string) => s.label(x)).join(', ')}; Roaming Throne listed: ${q.among?.includes(th)}; Lab Elf listed: ${q.among?.includes(elf)}`); return [bear]; }, 2);
    s.put('Lightning Bolt', 2, {}, { pay: ['Mountain'] }); s.show('Bolt on Lab Bear'); s.resolveTop(); s.show('end');
  },
});
