// @ts-nocheck
import { Stage, play } from '../stage';
import { altCosts } from '../../../engine/altCosts';
import { parseCost } from '../../../engine/mana';
import { autoPayment } from '../../../engine/manaSources';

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

function toBoC(s: any, seat: number) {
  s.act({ kind: 'hold', seat, mode: 'all' }, 'raises a hand (hold all)');
  for (let i = 0; i < 8; i++) {
    const p = s.snap?.stack.priority;
    if (s.t.step === 'beginning_of_combat' && p === seat) break;
    if (p === null || p === undefined) { s.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' }, 'goes to beginning_of_combat'); s.replies(); }
    else { s.act({ kind: 'pass', seat: p }, 'pass'); s.replies(); if (p === seat) s.act({ kind: 'hold', seat, mode: 'all' }, 'raises a hand again (hold all)'); }
  }
  s.note(`step: ${s.t.step}, priority: seat ${s.snap?.stack.priority}`);
}

play({
  'R2-084': () => {
    const s = new Stage('R2-084', [{ battlefield: ['Gisela, Blade of Goldnight', 'Ancient Gold Dragon'] }, { battlefield: ['Gisela, Blade of Goldnight'] }]);
    const dr = bf(s, 'Ancient Gold Dragon');
    s.will(/block with which/i, [], 1, true);
    s.will(/order|which|first|apply/i, (q: any) => { const want = (l: string) => /prevent|half/i.test(l) && !/double|twice/i.test(l); if (q.options) { const k = q.options.findIndex((o: string) => want(o) || /Opp/.test(o)); return Math.max(0, k); } if (q.items) return [...q.items].sort((a, b) => Number(!want(a.label)) - Number(!want(b.label))).map((i) => i.id); if (q.among) return [q.among.find((i: string) => s.t.cards[i]?.controller === 1) ?? q.among[0]]; return true; }, 1, true);
    s.will(/roll|d20/i, 1, undefined, true);
    s.attack([dr]); s.show('attack'); if (s.t.step === 'declare_attackers') s.block([]);
    if (['declare_blockers'].includes(s.t.step!)) step(s, 'main2');
    s.show('after damage'); lives(s); s.settle(); s.show('end'); lives(s);
    s.note(`Faerie Dragon tokens: ${s.t.players[0].zones.battlefield.filter((i) => /Faerie/.test(s.name(i))).length}`);
    for (const i of s.t.players[0].zones.battlefield.filter((x) => /Faerie/.test(s.name(x)))) s.note(`token chars: ${JSON.stringify(s.chars(i))}`);
  },

  'R2-085': () => {
    const s = new Stage('R2-085', [{ battlefield: [...n(9, 'Forest'), 'Lab Bear', 'Wall of Tanglecord'], graveyard: ['Towering Titan'], hand: ['Bala Ged Recovery // Bala Ged Sanctuary', 'Forest'] }, { battlefield: ['Lab Elf', 'Lab Bear'] }]);
    s.note('CHANGED: a Forest is also in your hand, only to test at the end that the land play is unused');
    const bear = bf(s, 'Lab Bear'), wall = bf(s, 'Wall of Tanglecord'), elf = bf(s, 'Lab Elf', 1);
    s.setup({ type: 'counter', seat: 0, iid: bear, kind: '+1/+1', delta: 1 });
    const titan = s.find('Towering Titan', 0, 'graveyard');
    s.will(/target/i, [titan]);
    s.put('Bala Ged Recovery // Bala Ged Sanctuary', 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show('Recovery resolved'); hand(s);
    s.put('Towering Titan', 0, {}, { pay: n(6, 'Forest') }); s.resolveTop(); s.show('Titan resolved'); chars(s, 'Towering Titan'); s.settle();
    s.abilities('Towering Titan');
    const t = bf(s, 'Towering Titan'); const k = s.behaviourOf(s.t.cards[t].defId)!.faces[0].abilities.findIndex((x: any) => x.kind === 'activated');
    s.will(/sacrifice/i, [wall]);
    s.use(t, k, 0); s.settle(); s.show('Titan ability resolved'); chars(s, 'Towering Titan'); chars(s, 'Lab Bear');
    for (const i of s.t.players[1].zones.battlefield) s.note(`Opp ${s.name(i)} keywords: ${JSON.stringify(s.chars(i).keywords)}`);
    s.will(/block with which/i, [elf], 1); s.will(/assign|divide/i, { divide: [1, 2] });
    s.attack([bear]); s.show('attack'); if (s.t.step === 'declare_attackers') s.block([[elf, bear]]);
    if (['declare_blockers'].includes(s.t.step!)) step(s, 'main2');
    s.settle(); s.show('end'); lives(s);
    s.land('Forest'); s.settle(); s.show('after the land check');
  },

  'R2-086': () => {
    const s = new Stage('R2-086', [{ battlefield: ['Rampant Rejuvenator', 'Goblin Bombardment', 'Forest'], hand: ['Commercial District'], library: ['Mountain', 'Sheltered Thicket'] }, {}]);
    const rr = bf(s, 'Rampant Rejuvenator'), gb = bf(s, 'Goblin Bombardment');
    s.setup({ type: 'counter', seat: 0, iid: rr, kind: '+1/+1', delta: 2 });
    s.will(/sacrifice/i, [rr]); s.will(/target/i, 'p1'); s.will(/search/i, ['Mountain', 'Forest']);
    s.will(/surveil/i, (q: any) => { s.note(`surveil shows: ${(q.cards ?? []).map((i: string) => s.name(i)).join(', ')}`); return q.cards ? { top: q.cards, away: [] } : false; });
    s.land('Commercial District'); s.show('District played, surveil trigger');
    s.use(gb, 0, 0); s.show('Bombardment activated');
    s.resolveTop(); s.show('after the top item'); lives(s);
    s.resolveTop(); s.show('after the second item'); lives(s);
    s.resolveTop(); s.show('after the third item'); s.settle(); s.show('end'); lives(s); lib(s, 0, 4);
  },

  'R2-087': () => {
    const s = new Stage('R2-087', [{ battlefield: ['Torbran, Thane of Red Fell', 'Ingris Stingerquill', 'Lab Bear', 'Mountain'], hand: ['Lightning Bolt'] }, { battlefield: ['Lab Dragon'] }]);
    const to = bf(s, 'Torbran, Thane of Red Fell'), bear = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1);
    s.will(/block with which/i, [], 1, true); order(s);
    s.attack([to, bear]); s.show('attack, triggers'); s.resolveTop(); s.show('first trigger resolved'); lives(s); s.resolveTop(); s.show('second trigger resolved'); lives(s);
    s.settle(); if (s.t.step === 'declare_attackers') s.block([]);
    if (['declare_blockers'].includes(s.t.step!)) step(s, 'main2');
    s.settle(); s.show('after combat'); lives(s); chars(s, 'Torbran, Thane of Red Fell');
    s.will(/target/i, [dr]);
    s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.settle(); s.show('end'); dmgOf(s, dr);
  },

  'R2-088': () => {
    const s = new Stage('R2-088', [
      { battlefield: [...n(3, 'Forest'), 'Lab Elf', 'Lab Bear'], hand: ['Patchwork Banner', 'Bojuka Bog'] },
      { battlefield: ['Lab Elf'], graveyard: ['Viscera Seer'] },
      { battlefield: ['Forest'], hand: ["Nature's Claim"], graveyard: ['Village Rites', 'Viscera Seer'] },
    ]);
    const elf = bf(s, 'Lab Elf'), oelf = bf(s, 'Lab Elf', 1);
    s.will(/creature type|type/i, 'Elf');
    s.put('Patchwork Banner', 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show('Banner resolved'); chars(s, 'Lab Elf'); chars(s, 'Lab Bear'); s.note(`Opp Lab Elf: ${s.chars(oelf).power}/${s.chars(oelf).toughness}`);
    const banner = bf(s, 'Patchwork Banner');
    s.will(/target.*player|player/i, ['p2'], 0);
    s.act({ kind: 'hold', seat: 2 }, 'raises a hand (hold)');
    s.land('Bojuka Bog'); s.show('Bog played, trigger');
    for (let i = 0; i < 4 && s.snap?.stack.priority !== 2 && s.snap?.stack.priority != null; i++) s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass');
    s.will(/target/i, [banner], 2);
    s.put("Nature's Claim", 2, {}, { pay: ['Forest'] }); s.show("Nature's Claim cast"); s.resolveTop(); s.show('Claim resolved'); lives(s); chars(s, 'Lab Elf');
    s.settle(); s.show('end'); lives(s);
  },

  'R2-089': () => {
    const s = new Stage('R2-089', [{ battlefield: n(3, 'Forest'), hand: ['Spelunking', 'Sheltered Thicket', 'Commercial District', 'Lightning Bolt', 'Forest'] }, {}]);
    s.note('CHANGED: a Forest is also in your hand, only to test at the end that no further land may be played');
    s.will(/put a land card/i, true); s.will(/put a land card/i, 'Sheltered Thicket');
    s.will(/enters tapped|apply first|order your|replacement|which .* first/i, (q: any) => { const unt = (l: string) => /untapped|Spelunking/i.test(l); if (q.items) return [...q.items].sort((a, b) => Number(unt(a.label)) - Number(unt(b.label))).map((i) => i.id); if (q.options) return Math.max(0, q.options.findIndex((o: string) => unt(o))); return true; }, undefined, true);
    s.will(/surveil/i, (q: any) => (q.cards ? { top: q.cards, away: [] } : false));
    s.put('Spelunking', 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show('Spelunking and trigger resolved'); lives(s);
    const th = bf(s, 'Sheltered Thicket'); s.note(`Thicket tapped: ${s.t.cards[th].tapped}`);
    s.will(/target/i, 'p1');
    s.put('Lightning Bolt', 0, {}, { pay: ['Sheltered Thicket:R'] }); s.settle(); s.show('Bolt resolved'); lives(s);
    s.land('Commercial District'); s.show('District played'); s.settle(); s.show('surveil resolved');
    s.land('Forest'); s.settle(); s.show('end'); lives(s);
  },

  'R2-090': () => {
    const s = new Stage('R2-090', [{ battlefield: ['Benevolent Hydra', 'Lab Bear', 'Lightning Greaves', ...n(5, 'Swamp')], hand: ['Duskfang Mentor'] }, {}]);
    const hy = bf(s, 'Benevolent Hydra'), bear = bf(s, 'Lab Bear'), gr = bf(s, 'Lightning Greaves');
    s.setup({ type: 'counter', seat: 0, iid: hy, kind: '+1/+1', delta: 2 }); s.setup({ type: 'counter', seat: 0, iid: bear, kind: 'lifelink', delta: 1 });
    s.will(/target/i, (q: any) => { s.note(`Mentor trigger choices: ${q.among?.map((i: string) => s.name(i)).join(', ')}`); return [hy]; });
    s.put('Duskfang Mentor', 0, {}, { pay: n(3, 'Swamp') }); s.settle(); s.show('Mentor and trigger resolved');
    const m = bf(s, 'Duskfang Mentor');
    const idx = (i: string) => s.behaviourOf(s.t.cards[i].defId)!.faces[0].abilities.findIndex((x: any) => x.kind === 'activated');
    s.will(/target|equip/i, [m]);
    s.use(gr, idx(gr), 0); s.settle(); s.show('Greaves on Mentor'); chars(s, 'Duskfang Mentor');
    s.abilities('Duskfang Mentor'); s.abilities('Benevolent Hydra');
    s.use(m, idx(m), 0, { pay: n(2, 'Swamp') }); s.settle(); s.show("Mentor's ability resolved");
    s.will(/target/i, (q: any) => { s.note(`Hydra ability choices: ${q.among?.map((i: string) => s.name(i)).join(', ')}`); return [bear]; });
    s.use(hy, idx(hy), 0); s.settle(); s.show("Hydra's ability resolved"); chars(s, 'Benevolent Hydra'); chars(s, 'Lab Bear'); chars(s, 'Duskfang Mentor');
    s.attack([bear]); if (s.t.step === 'declare_attackers') s.block([]);
    if (['declare_blockers'].includes(s.t.step!)) step(s, 'main2');
    s.settle(); s.show('end'); lives(s);
  },

  'R2-091': () => {
    const s = new Stage('R2-091', [{ battlefield: ['Twinflame Tyrant', ...n(5, 'Mountain')], hand: ['Skitterbeam Battalion'] }, { battlefield: ['Lab Elf'] }]);
    const elf = bf(s, 'Lab Elf', 1);
    const card = s.find('Skitterbeam Battalion', 0, 'hand');
    const alts_ = altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 0, card);
    s.note(`other ways to cast offered: ${JSON.stringify(alts_.map((a: any) => [a.alt, a.mana, a.label]))}`);
    s.put('Skitterbeam Battalion', 0, { alt: alts_[0]?.alt }, { pay: n(5, 'Mountain') }); s.show('Battalion on the stack');
    s.note(`on the stack chars: ${JSON.stringify(s.chars(card))}`);
    s.resolveTop(); s.show('Battalion resolved'); s.settle(); s.show('trigger resolved');
    const three = s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Skitterbeam Battalion');
    for (const i of three) s.note(`${i === card ? 'original' : 'token'}: ${JSON.stringify(s.chars(i))}`);
    s.will(/block with which/i, [elf], 1); s.will(/blocks which/i, (q: any) => 0, 1); s.will(/assign|divide/i, { divide: [1, 1] });
    s.attack(three.sort((a, b) => Number(b === card) - Number(a === card))); s.show('attacks'); if (s.t.step === 'declare_attackers') s.block([[elf, card]]);
    if (['declare_blockers'].includes(s.t.step!)) step(s, 'main2');
    s.settle(); s.show('end'); lives(s);
  },

  'R2-092': () => {
    const s = new Stage('R2-092', [{ battlefield: [...n(12, 'Forest'), 'Lab Bear'], hand: ['Roaming Throne', 'Craterhoof Behemoth'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }, {}]);
    const bear = bf(s, 'Lab Bear');
    s.will(/creature type|type/i, 'Beast'); order(s);
    s.put('Roaming Throne', 0, {}, { pay: n(4, 'Forest') }); s.settle(); s.show('Throne resolved'); chars(s, 'Roaming Throne');
    s.put('Craterhoof Behemoth', 0, {}, { pay: n(8, 'Forest') }); s.resolveTop(); s.show('Behemoth resolved, triggers'); chars(s, 'Roaming Throne');
    s.resolveTop(); s.show('after the first trigger'); for (const nm of ['Lab Bear', 'Roaming Throne', 'Craterhoof Behemoth']) chars(s, nm);
    s.pass(); s.will(/target/i, [bear], 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); s.resolveTop(); s.show('Swords resolved'); lives(s);
    s.settle(); s.show('second trigger resolved'); for (const nm of ['Roaming Throne', 'Craterhoof Behemoth']) chars(s, nm);
    const th = bf(s, 'Roaming Throne'), ch = bf(s, 'Craterhoof Behemoth');
    s.note('(script) check: try to attack with Roaming Throne'); s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: th, defender: 2 }] }, 'attacks with Roaming Throne (test)'); s.show('after the try');
    s.will(/block with which/i, [], 2, true);
    s.attack([[ch, 2]]); if (s.t.step === 'declare_attackers') s.block([]);
    if (['declare_blockers'].includes(s.t.step!)) step(s, 'main2');
    s.settle(); s.show('end'); lives(s);
  },

  'R2-093': () => {
    const s = new Stage('R2-093', [{ battlefield: ['Rhythm of the Wild', 'Imperious Perfect', ...n(4, 'Forest')], hand: ['Gyre Sage', 'Llanowar Loamspeaker'] }, {}]);
    const ip = bf(s, 'Imperious Perfect');
    const riot = (want: RegExp) => (q: any) => { if (q.options) return Math.max(0, q.options.findIndex((o: string) => want.test(o))); return true; };
    s.will(/riot|haste|counter/i, riot(/haste/i));
    s.will(/riot|haste|counter/i, riot(/\+1\/\+1|counter/i));
    order(s);
    s.put('Gyre Sage', 0, {}, { pay: n(2, 'Forest') }); s.settle(); s.show('Gyre Sage resolved'); chars(s, 'Gyre Sage');
    s.put('Llanowar Loamspeaker', 0, {}, { pay: n(2, 'Forest') }); s.resolveTop(); s.show('Loamspeaker resolved, evolve'); chars(s, 'Llanowar Loamspeaker'); s.settle(); s.show('evolve resolved'); chars(s, 'Gyre Sage');
    const g = bf(s, 'Gyre Sage');
    const mi = s.behaviourOf(s.t.cards[g].defId)!.faces[0].abilities.findIndex((x: any) => x.kind === 'activated' && x.isManaAbility);
    s.act({ kind: 'activate', seat: 0, iid: g, index: mi, pay: { sources: [] } }, 'taps Gyre Sage for mana'); s.replies(); s.show('Gyre Sage tapped');
    const pi = s.behaviourOf(s.t.cards[ip].defId)!.faces[0].abilities.findIndex((x: any) => x.kind === 'activated');
    s.use(ip, pi, 0, { pay: [] }); s.show('Perfect activated'); s.settle(); s.show('end');
    for (const i of s.t.players[0].zones.battlefield.filter((x) => /Elf Warrior/.test(s.name(x)))) s.note(`token chars: ${JSON.stringify(s.chars(i))}`);
    chars(s, 'Gyre Sage');
  },

  'R2-094': () => {
    const s = new Stage('R2-094', [{ battlefield: ['Toph, the First Metalbender', 'Lightning Greaves', 'Liquimetal Coating', 'Lab Bear', 'Forest'] }, {}]);
    const toph = bf(s, 'Toph, the First Metalbender'), gr = bf(s, 'Lightning Greaves'), lc = bf(s, 'Liquimetal Coating'), bear = bf(s, 'Lab Bear');
    const idx = (i: string) => s.behaviourOf(s.t.cards[i].defId)!.faces[0].abilities.findIndex((x: any) => x.kind === 'activated' && !x.isManaAbility);
    s.will(/equip|attach|target/i, [toph]);
    s.use(gr, idx(gr), 0); s.settle(); s.show('Greaves on Toph'); chars(s, 'Toph, the First Metalbender');
    s.will(/target/i, (q: any) => { s.note(`Coating choices: ${q.among?.map((i: string) => s.name(i)).join(', ')}`); return [toph]; });
    s.use(lc, idx(lc), 0); if (s.snap?.pending) s.act({ kind: 'cancel', seat: 0 }, 'takes it back'); s.show('after trying Toph'); s.note(`Coating tapped: ${s.t.cards[lc].tapped}`);
    s.will(/target/i, [bear]);
    s.use(lc, idx(lc), 0); s.settle(); s.show('Coating resolved'); chars(s, 'Lab Bear'); s.abilities('Lab Bear');
    s.will(/target/i, (q: any) => { s.note(`Toph trigger choices: ${q.among?.map((i: string) => s.name(i)).join(', ')}`); return [gr]; });
    s.act({ kind: 'advance', seat: 0, until: 'end' }, 'goes to end'); 
    if (s.snap?.pending && /attack/i.test(s.question?.text ?? '')) s.reply([]);
    s.replies(); s.show('end step trigger'); s.settle(); s.show('end');
    chars(s, 'Lightning Greaves'); chars(s, 'Toph, the First Metalbender');
  },

  'R2-095': () => {
    const s = new Stage('R2-095', [
      { battlefield: ['Loyal Apprentice', 'Island', 'Island', 'Mountain', 'Mountain', 'Swamp'], hand: ["Sakashima's Student"], command: ['Goro-Goro and Satoru'], library: ['Lightning Bolt'] },
      { battlefield: ["Nashi, Moon Sage's Scion"], library: ['Forest'] },
    ]);
    const nashi = bf(s, "Nashi, Moon Sage's Scion", 1), la = bf(s, 'Loyal Apprentice');
    s.setup({ type: 'tap', seat: 1, iids: [nashi], tapped: true });
    order(s, /Nashi|exile/i, /Goro|Dragon/i);
    s.will(/copy/i, (q: any) => (q.among ? [nashi] : true)); s.will(/copy/i, [nashi]);
    s.will(/pay .*life|life/i, true, 0, true);
    s.put('Goro-Goro and Satoru', 0, {}, { pay: ['Island', 'Swamp', 'Mountain'] }); s.settle(); s.show('commander resolved');
    s.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' }, 'goes to beginning_of_combat'); s.replies(); s.show('Apprentice trigger'); s.settle(); s.show('Thopter');
    const th = s.t.players[0].zones.battlefield.find((i) => s.name(i) === 'Thopter')!;
    s.attack([la, th]); if (s.t.step === 'declare_attackers') s.block([]); s.show('declare blockers step');
    s.abilities("Sakashima's Student");
    const stu = s.find("Sakashima's Student", 0, 'hand');
    const ni = s.behaviourOf(s.t.cards[stu].defId)!.faces[0].abilities.findIndex((x: any) => x.kind === 'activated' || x.name === 'ninjutsu');
    s.will(/ninjutsu|return/i, [la]);
    s.use(stu, ni, 0, { zone: 'hand', pay: ['Mountain', 'Island'] }); s.show('ninjutsu activated'); s.resolveTop(); s.show('Student entered'); 
    s.note(`Student chars: ${JSON.stringify(s.chars(stu))}`); hand(s);
    s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all)');
    s.will(/^Combat damage/, () => 0, 0);
    s.act({ kind: 'advance', seat: 0, until: 'combat_damage' }, 'goes to combat damage'); s.replies(); s.show('combat damage, triggers'); lives(s);
    s.resolveTop(); s.show('after the first trigger'); s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand again (hold all)'); s.resolveTop(); s.show('after the second trigger'); lib(s, 0, 2); lib(s, 1, 2);
    const bolt = s.t.players[0].zones.exile.find((i) => s.name(i) === 'Lightning Bolt') ?? Object.keys(s.t.cards).find((i) => s.name(i) === 'Lightning Bolt')!;
    s.note(`Bolt zone: ${s.zoneOf(bolt)}; step ${s.t.step}`);
    s.will(/target/i, 'p1');
    const free = altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 0, bolt);
    s.note(`ways offered for the exiled Bolt: ${JSON.stringify(free.map((a: any) => [a.alt, a.mana, a.label]))}`);
    s.put('Lightning Bolt', 0, {}, { from: 'exile', pay: [] }); s.show('Bolt cast'); s.settle(); s.show('Bolt resolved'); lives(s);
    s.act({ kind: 'hold', seat: 0, on: false }, 'lowers the hand');
    if (s.t.step !== 'main2') step(s, 'main2'); s.settle(); s.show('main 2');
    const f = s.t.players[1].zones.exile.find((i) => s.name(i) === 'Forest');
    if (f) { s.act({ kind: 'play_land', seat: 0, iid: f }, "plays Opp's exiled Forest"); s.replies(); } else s.note("no Forest in Opp's exile");
    s.show('end'); lives(s);
  },

  'R2-096': () => {
    const s = new Stage('R2-096', [{ battlefield: ['Teysa Karlov', 'Kambal, Profiteering Mayor', "Cathars' Crusade"] }, { battlefield: ['Imperious Perfect', 'Forest'] }]);
    const ip = bf(s, 'Imperious Perfect', 1);
    order(s);
    toBoC(s, 1);
    s.show('beginning of combat, Opp has priority');
    const pi = s.behaviourOf(s.t.cards[ip].defId)!.faces[0].abilities.findIndex((x: any) => x.kind === 'activated');
    s.will(/with which creatures/i, [], 0, true); s.use(ip, pi, 1, { pay: ['Forest'] }); s.show('Perfect activated'); s.resolveTop(); s.show("Opp's token made"); s.resolveTop(); s.show("Kambal's first trigger resolved"); s.settle(); s.show('the rest resolved'); lives(s);
    for (const p of [0, 1]) for (const i of s.t.players[p].zones.battlefield.filter((x) => /Elf Warrior|Teysa|Kambal/.test(s.name(x)))) s.note(`${s.t.players[p].name} ${s.name(i)}: ${JSON.stringify(s.chars(i))}; tapped ${s.t.cards[i].tapped}`);
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [] }, 'attacks with nothing'); s.replies(); s.show('end'); lives(s);
  },

  'R2-097': () => {
    const s = new Stage('R2-097', [{ battlefield: ['Kodama of the West Tree', 'Lab Bear', 'Forest'], hand: ['Snakeskin Veil'] }, {}, { battlefield: ['Lab Elf'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }]);
    const bear = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf', 2);
    order(s);
    s.will(/block with which/i, [elf], 2); s.will(/block with which/i, [], 1, true); s.will(/block with which/i, [], 3, true);
    s.will(/assign|divide/i, { divide: [1, 2] });
    s.will(/search/i, (q: any) => (q.among ? [q.among.find((i: string) => s.name(i) === 'Forest')] : true), 0, true);
    chars(s, 'Lab Bear');
    s.act({ kind: 'hold', seat: 0 }, 'raises a hand (hold)');
    s.attack([[bear, 2]]); s.show('attack'); s.block([[elf, bear]]); s.show('blocked'); 
    for (let i = 0; i < 4 && s.snap?.stack.priority !== 0 && s.snap?.stack.priority != null; i++) s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass');
    s.note(`step when you cast: ${s.t.step}`);
    s.will(/target/i, [bear], 0);
    s.put('Snakeskin Veil', 0, {}, { pay: ['Forest'] }); s.show('Veil cast'); s.act({ kind: 'pass', seat: 0 }, 'pass'); s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all)');
    s.resolveTop(); s.show('Veil resolved'); chars(s, 'Lab Bear'); s.note(`step now: ${s.t.step}`);
    s.act({ kind: 'hold', seat: 3 }, 'raises a hand (hold)');
    for (let i = 0; i < 4 && s.snap?.stack.priority !== 3 && s.snap?.stack.priority != null; i++) s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass');
    s.will(/target/i, (q: any) => { s.note(`Bolt target choices: ${q.among?.map((x: string) => s.label(x)).join(', ')}; Lab Bear listed: ${q.among?.includes(bear)}`); return [bear]; }, 3);
    s.put('Lightning Bolt', 3, {}, { pay: ['Mountain'] }); if (s.snap?.pending) s.act({ kind: 'cancel', seat: 3 }, 'takes it back'); s.show('after the Bolt try');
    s.act({ kind: 'hold', seat: 0, on: false }, 'lowers the hand'); if (s.t.step === 'declare_blockers') step(s, 'main2');
    s.show('after damage'); s.settle(); s.show('trigger resolved'); lives(s);
    s.to('next_turn'); s.show('next turn'); chars(s, 'Lab Bear');
  },

  'R2-098': () => {
    const s = new Stage('R2-098', [{ battlefield: ['The Legend of Kyoshi // Avatar Kyoshi', 'Yavimaya, Cradle of Growth', 'Forest'], hand: ['Forest', 'Forest'] }, { battlefield: ['Swamp', 'Swamp'], hand: ['Infernal Grasp'] }]);
    const saga = bf(s, 'The Legend of Kyoshi // Avatar Kyoshi'), yav = bf(s, 'Yavimaya, Cradle of Growth');
    s.setup({ type: 'counter', seat: 0, iid: saga, kind: 'lore', delta: 1 });
    s.t = { ...s.t, step: 'upkeep' }; s.note('(script) the step is set to your upkeep of turn 3');
    s.will(/target/i, [yav]);
    s.act({ kind: 'advance', seat: 0, until: 'draw' }, 'draws for the turn'); s.replies(); s.show('draw step'); hand(s);
    s.act({ kind: 'advance', seat: 0, until: 'main1' }, 'goes to main phase 1'); s.replies(); s.show('main 1, chapter II'); hand(s);
    s.settle(); s.show('chapter II resolved'); hand(s); chars(s, 'Yavimaya, Cradle of Growth'); s.abilities('Yavimaya, Cradle of Growth');
    for (const i of s.t.players[1].zones.battlefield) s.note(`Opp ${s.name(i)}: ${s.chars(i).typeLine}`);
    const y = bf(s, 'Yavimaya, Cradle of Growth');
    toBoC(s, 1);
    s.show('beginning of combat, Opp has priority');
    s.will(/target/i, [y], 1);
    s.put('Infernal Grasp', 1, {}, { pay: ['Swamp', 'Swamp'] }); s.show('Grasp cast'); s.resolveTop(); s.show('Grasp resolved'); lives(s); chars(s, 'Forest');
    s.settle(); s.show('returned'); lives(s);
    for (const nm of ['Yavimaya, Cradle of Growth', 'Forest']) chars(s, nm);
    for (const i of s.t.players[1].zones.battlefield) s.note(`Opp ${s.name(i)}: ${s.chars(i).typeLine}`);
    const y2 = s.t.players[0].zones.battlefield.find((i) => s.name(i).startsWith('Yavimaya'));
    if (y2) s.note(`Yavimaya returned tapped: ${s.t.cards[y2].tapped}; counters ${JSON.stringify(s.t.cards[y2].counters)}`);
  },

  'R2-099': () => {
    const s = new Stage('R2-099', [{ battlefield: ['Colossal Grave-Reaver', 'Skullclamp', 'Forest'], library: ['Viscera Seer', 'Rampant Rejuvenator', 'Mountain'] }, {}]);
    const gr = bf(s, 'Colossal Grave-Reaver'), clamp = bf(s, 'Skullclamp');
    s.setup({ type: 'attach', seat: 0, iid: clamp, to: gr });
    order(s);
    s.will(/onto the battlefield|which|one of them|put/i, (q: any) => { if (!q.among) return true; s.note(`choices: ${q.among.map((i: string) => s.name(i)).join(', ')} (min ${q.min} max ${q.max})`); return [q.among.find((i: string) => s.name(i) === 'Viscera Seer')]; });
    chars(s, 'Colossal Grave-Reaver');
    s.attack([gr]); s.show('attack trigger'); s.resolveTop(); s.show('milled, last ability triggers'); s.resolveTop(); s.show('last ability resolved');
    s.settle(); if (s.t.step === 'declare_attackers') s.block([]);
    if (['declare_blockers'].includes(s.t.step!)) step(s, 'main2');
    s.settle(); s.show('after combat'); lives(s);
    const seer = s.t.players[0].zones.battlefield.find((i) => s.name(i) === 'Viscera Seer')!;
    if (seer) s.note(`Seer tapped: ${s.t.cards[seer].tapped}; chars ${JSON.stringify(s.chars(seer))}`);
    s.will(/target|equip|attach/i, [seer]);
    const k = s.behaviourOf(s.t.cards[clamp].defId)!.faces[0].abilities.findIndex((x: any) => x.kind === 'activated');
    s.use(clamp, k, 0, { pay: ['Forest'] }); s.resolveTop(); s.show('equip resolved'); s.settle(); s.show('end'); hand(s); chars(s, 'Colossal Grave-Reaver');
  },

  'R2-100': () => {
    const s = new Stage('R2-100', [{ battlefield: ['Faeburrow Elder', 'The Queen of Dale'], hand: ['Bala Ged Recovery // Bala Ged Sanctuary'], library: ['Snakeskin Veil'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }]);
    const el = bf(s, 'Faeburrow Elder');
    chars(s, 'Faeburrow Elder');
    toBoC(s, 1);
    s.will(/with which creatures/i, [], 0, true); s.will(/discard/i, 'Bala Ged Recovery // Bala Ged Sanctuary');
    s.will(/target/i, [el], 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast, Queen triggers');
    s.resolveTop(); s.show('recruit resolved'); hand(s); chars(s, 'Faeburrow Elder');
    const mi = s.behaviourOf(s.t.cards[el].defId)!.faces[0].abilities.findIndex((x: any) => x.kind === 'activated' && x.isManaAbility);
    s.act({ kind: 'activate', seat: 0, iid: el, index: mi, pay: { sources: [] } }, 'taps Faeburrow Elder for mana'); s.replies(); s.show('Elder tapped');
    s.will(/target/i, [el], 0);
    s.put('Snakeskin Veil', 0, {}, { pay: [] }); s.show('Veil cast'); s.resolveTop(); s.show('Veil resolved'); chars(s, 'Faeburrow Elder');
    s.settle(); s.show('end'); dmgOf(s, el);
  },

  'R2-101': () => {
    const s = new Stage('R2-101', [{ battlefield: ['Shuttlecraft Galileo', ...n(4, 'Forest'), ...n(3, 'Island')], hand: ['Lt. Arex, Ever-Adapting'], library: ['Plains', 'Sheltered Thicket', 'Forest'] }, {}]);
    const ga = bf(s, 'Shuttlecraft Galileo');
    order(s);
    s.will(/onto the battlefield|put|lands?/i, (q: any) => (q.among ? q.among.slice(0, q.max) : q.fit ? { top: q.fit, away: q.cards.filter((x: string) => !q.fit.includes(x)) } : true), 0, true);
    s.put('Lt. Arex, Ever-Adapting', 0, {}, { pay: [...n(4, 'Forest'), ...n(3, 'Island')] }); s.resolveTop(); s.show('Arex resolved'); chars(s, 'Lt. Arex, Ever-Adapting');
    s.resolveTop(); s.show('enter trigger resolved'); chars(s, 'Lt. Arex, Ever-Adapting'); s.settle(); s.show('landfall resolved');
    const ar = bf(s, 'Lt. Arex, Ever-Adapting');
    s.abilities('Shuttlecraft Galileo');
    const k = s.behaviourOf(s.t.cards[ga].defId)!.faces[0].abilities.findIndex((x: any) => x.kind === 'activated');
    const officers = () => s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Officer' && !s.t.cards[i].tapped);
    s.will(/tap|station|creature/i, [ar]);
    s.use(ga, k, 0, { pay: 'self' }); s.settle(); s.show('station 1'); chars(s, 'Shuttlecraft Galileo');
    for (const j of [2, 3]) { const o = officers()[0]; s.will(/tap|station|creature/i, [o]); s.use(ga, k, 0, { pay: 'self' }); s.settle(); s.show(`station ${j}`); chars(s, 'Shuttlecraft Galileo'); }
    s.will(/target/i, [], 0, true);
    s.attack([ga]); s.show('attack'); s.settle(); if (s.t.step === 'declare_attackers') s.block([]);
    if (['declare_blockers'].includes(s.t.step!)) step(s, 'main2');
    s.settle(); s.show('end'); lives(s);
  },

  'R2-102': () => {
    const s = new Stage('R2-102', [{ battlefield: ['Captain Howler, Sea Scourge', 'Lab Bear', 'Mountain', 'Island'], hand: ['Abandon Attachments', 'Mountain'] }, {}]);
    const how = bf(s, 'Captain Howler, Sea Scourge'), bear = bf(s, 'Lab Bear');
    order(s);
    s.will(/target/i, [bear], 0, true);
    s.attack([how, bear]); if (s.t.step === 'declare_attackers') s.block([]); s.show('declare blockers');
    s.will(/discard\?|you may discard|discard a card\?/i, true); s.will(/discard/i, (q: any) => (q.among ? ['Mountain'].map((m) => q.among.find((i: string) => s.name(i) === m)) : true));
    s.put('Abandon Attachments', 0, {}, { pay: ['Mountain', 'Island'] }); s.show('Attachments cast');
    s.resolveTop(); s.show('Attachments resolved, Howler trigger'); hand(s);
    s.resolveTop(); s.show('Howler trigger resolved'); chars(s, 'Lab Bear'); chars(s, 'Captain Howler, Sea Scourge');
    if (s.t.step === 'declare_blockers') step(s, 'main2');
    s.settle(); s.show('end'); lives(s); hand(s);
  },

  'R2-103': () => { for (const takeBack of [false, true]) {
    
    const s = new Stage('R2-103', [{ battlefield: ['Hearthhull, the Worldseed', 'Lab Elf', 'Urborg, Tomb of Yawgmoth', 'Mountain', 'Mountain'], hand: ['Infernal Grasp'], library: ['Swamp', 'Mountain'] }, { battlefield: ['Lab Dragon', 'Plains'] }]);
    const hh = bf(s, 'Hearthhull, the Worldseed'), elf = bf(s, 'Lab Elf'), urb = bf(s, 'Urborg, Tomb of Yawgmoth'), dr = bf(s, 'Lab Dragon', 1);
    s.setup({ type: 'counter', seat: 0, iid: hh, kind: 'charge', delta: 7 });
    s.abilities('Hearthhull, the Worldseed');
    const ab = s.behaviourOf(s.t.cards[hh].defId)!.faces[0].abilities;
    const st = ab.findIndex((x: any) => x.kind === 'activated' && JSON.stringify(x.costs).includes('station')), dk = ab.findIndex((x: any) => x.kind === 'activated' && JSON.stringify(x.costs).includes('sacrifice'));
    order(s);
    s.will(/tap|station|creature/i, [elf]);
    s.use(hh, st, 0, { pay: 'self' }); s.settle(); s.show('station'); chars(s, 'Hearthhull, the Worldseed'); chars(s, 'Urborg, Tomb of Yawgmoth'); s.note(`Opp Plains: ${s.chars(s.t.players[1].zones.battlefield.find((i) => s.name(i) === 'Plains')!).typeLine}`);
    s.will(/sacrifice/i, [urb]);
    const u = autoPayment({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 0, parseCost('{B}', 0), {}, { exclude: s.t.players[0].zones.battlefield.filter((i) => i !== urb) })?.[0]; s.note(`Urborg mana source offered: ${JSON.stringify(u)}`);
    if (u) { s.act({ kind: 'activate', seat: 0, iid: u.iid, index: u.index, ...(u.color ? { color: u.color } : {}), pay: { sources: [] } }, 'taps Urborg for {B}'); s.replies(); }
    if (!Object.values(s.snap?.pool?.['0'] ?? {}).some(Boolean)) s.note('no mana floating after tapping Urborg');
    s.show('Urborg tapped');
    s.use(hh, dk, 0, { pay: [] }); s.show('ability activated'); s.resolveTop(); s.show('trigger resolved'); lives(s); hand(s); s.resolveTop(); s.show('ability resolved'); hand(s);
    s.will(/target/i, [dr], 0, true);
    s.note('try Infernal Grasp with the two Mountains'); s.put('Infernal Grasp', 0, {}, { pay: ['Mountain', 'Mountain'], hold: takeBack }); if (takeBack) s.act({ kind: 'cancel', seat: 0 }, 'takes it back'); s.show('after the try');
    if (!takeBack) { s.note('run 1: the try was left standing'); s.settle(); s.show('what became of the try'); continue; }
    s.note('run 2: the try was taken back before a target was chosen');
    s.land('Swamp'); s.settle(); s.land('Mountain'); s.settle(); s.show('both lands played');
    s.put('Infernal Grasp', 0, {}, { pay: ['Swamp', 'Mountain'] }); s.settle(); s.show('end'); lives(s);
    s.note('(script) check: a third land'); const f = s.t.players[0].zones.hand.find((i) => s.name(i) === 'Forest'); if (f) { s.land('Forest'); } else s.note('no other land in hand to try');
    if (!takeBack) continue;
  } },

  'R2-104': () => {
    // (Rewritten 2026-12-28: the script leaned on the "Deal combat damage" button, which the game no longer has, to stop here. You hold every priority, so the table stands in the blocks before the damage.)
    const s = new Stage('R2-104', [{ battlefield: ['Lab Bear', ...n(4, 'Swamp'), ...n(4, 'Forest')], hand: ['Vraska Joins Up', 'Void Beckoner', 'Snakeskin Veil'], command: ['Skullbriar, the Walking Grave'] }, { battlefield: ['Lab Dragon'] }]);
    const bear = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1), sk = s.find('Skullbriar, the Walking Grave', 0, 'command');
    order(s);
    s.put('Vraska Joins Up', 0, {}, { pay: ['Swamp', 'Forest'] }); s.settle(); s.show('Vraska resolved');
    s.put('Skullbriar, the Walking Grave', 0, {}, { pay: ['Swamp', 'Forest'] }); s.settle(); s.show('Skullbriar resolved');
    s.abilities('Void Beckoner');
    const vb = s.find('Void Beckoner', 0, 'hand');
    const k = s.behaviourOf(s.t.cards[vb].defId)!.faces[0].abilities.findIndex((x: any) => x.kind === 'activated' && x.keyword === 'cycling');
    s.will(/target/i, [sk]);
    s.use(vb, k, 0, { zone: 'hand', pay: ['Swamp', 'Swamp', 'Forest'] }); s.show('cycled'); s.resolveTop(); s.show('after the top item'); chars(s, 'Skullbriar, the Walking Grave'); s.settle(); s.show('cycling resolved'); hand(s);
    s.will(/block with which/i, [dr], 1); s.will(/blocks which/i, 'Skullbriar', 1); s.will(/command zone|commander/i, true, 0, true); s.will(/^Combat damage/, () => 0, 0, true);
    s.stays(0); s.attack([sk, bear]); s.show('attack'); if (s.t.step === 'declare_attackers') s.block([[dr, sk]]); s.show('blocked');
    s.will(/target/i, [sk]);
    s.put('Snakeskin Veil', 0, {}, { pay: ['Forest'] }); s.resolveTop(); s.show('Veil resolved');
    if (s.t.step === 'declare_blockers') step(s, 'main2');
    s.act({ kind: 'hold', seat: 0, on: false }, 'lowers the hand'); s.settle(); s.show('end'); lives(s); hand(s); dmgOf(s, dr);
    s.note(`Skullbriar: zone ${s.zoneOf(sk)}, counters ${JSON.stringify(s.t.cards[sk].counters)}`);
  },

  'R2-105': () => {
    const s = new Stage('R2-105', [{ battlefield: ['Treetop Village', 'Llanowar Loamspeaker', ...n(5, 'Forest')], hand: ['Toph, the Blind Bandit'] }, { battlefield: ['Lab Bear'] }]);
    const tv = bf(s, 'Treetop Village'), ls = bf(s, 'Llanowar Loamspeaker'), bear = bf(s, 'Lab Bear', 1);
    const tvi = s.behaviourOf(s.t.cards[tv].defId)!.faces[0].abilities.findIndex((x: any) => x.kind === 'activated' && !x.isManaAbility);
    s.use(tv, tvi, 0, { pay: ['Forest', 'Forest'] }); s.settle(); s.show('Village animated'); chars(s, 'Treetop Village');
    s.will(/target/i, [tv]);
    s.put('Toph, the Blind Bandit', 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show('Toph and earthbend resolved'); chars(s, 'Treetop Village'); chars(s, 'Toph, the Blind Bandit');
    s.abilities('Llanowar Loamspeaker');
    const la = s.behaviourOf(s.t.cards[ls].defId)!.faces[0].abilities.map((x: any, i: number) => (x.kind === 'activated' && !x.isManaAbility ? i : -1)).filter((i: number) => i >= 0)[0];
    s.will(/target/i, [tv]);
    s.use(ls, la, 0); s.settle(); s.show('Loamspeaker resolved'); chars(s, 'Treetop Village');
    s.will(/block with which/i, [bear], 1); s.will(/assign|divide/i, { divide: [2, 3] });
    s.attack([tv]); s.show('attack'); if (s.t.step === 'declare_attackers') s.block([[bear, tv]]);
    if (s.t.step === 'declare_blockers') step(s, 'main2');
    s.settle(); s.show('after damage'); lives(s); dmgOf(s, tv);
    s.to('next_turn'); s.show('next turn'); chars(s, 'Treetop Village'); dmgOf(s, tv);
  },

  'R2-106': () => {
    const s = new Stage('R2-106', [{ battlefield: ['Skullbriar, the Walking Grave', "Luxior, Giada's Gift", ...n(4, 'Forest')], hand: ['Snakeskin Veil'] }, {}, {}, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }]);
    const sk = bf(s, 'Skullbriar, the Walking Grave'), lux = bf(s, "Luxior, Giada's Gift");
    s.setup({ type: 'counter', seat: 0, iid: sk, kind: '+1/+1', delta: 1 }); s.setup({ type: 'counter', seat: 0, iid: sk, kind: 'deathtouch', delta: 1 });
    order(s);
    s.abilities("Luxior, Giada's Gift");
    const ab = s.behaviourOf(s.t.cards[lux].defId)!.faces[0].abilities;
    const k = ab.findIndex((x: any) => x.kind === 'activated' && JSON.stringify(x).includes('{3}'));
    s.will(/equip|attach|target/i, [sk]);
    s.use(lux, k, 0, { pay: n(3, 'Forest') }); s.settle(); s.show('Luxior on Skullbriar'); chars(s, 'Skullbriar, the Walking Grave');
    s.will(/block with which/i, [], 2, true);
    s.act({ kind: 'hold', seat: 0 }, 'raises a hand (hold)');
    s.attack([[sk, 2]]); s.show('attack'); if (s.t.step === 'declare_attackers') s.block([]); s.show('declare blockers');
    for (let i = 0; i < 4 && s.snap?.stack.priority !== 0 && s.snap?.stack.priority != null; i++) s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass');
    s.note(`step when you cast: ${s.t.step}`);
    s.will(/target/i, [sk], 0);
    s.put('Snakeskin Veil', 0, {}, { pay: ['Forest'] }); s.act({ kind: 'pass', seat: 0 }, 'pass'); s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all)');
    s.resolveTop(); s.show('Veil resolved'); chars(s, 'Skullbriar, the Walking Grave'); s.note(`step now: ${s.t.step}`);
    s.act({ kind: 'hold', seat: 3 }, 'raises a hand (hold)');
    for (let i = 0; i < 4 && s.snap?.stack.priority !== 3 && s.snap?.stack.priority != null; i++) s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass');
    s.will(/target/i, (q: any) => { s.note(`Bolt target choices: ${q.among?.map((x: string) => s.label(x)).join(', ')}; Skullbriar listed: ${q.among?.includes(sk)}`); return [sk]; }, 3);
    s.put('Lightning Bolt', 3, {}, { pay: ['Mountain'] }); if (s.snap?.pending) s.act({ kind: 'cancel', seat: 3 }, 'takes it back'); s.show('after the Bolt try');
    s.act({ kind: 'hold', seat: 0, on: false }, 'lowers the hand'); if (s.t.step === 'declare_blockers') step(s, 'main2');
    s.show('after damage'); s.settle(); s.show('end'); lives(s); chars(s, 'Skullbriar, the Walking Grave');
  },

  'R2-107': () => {
    const s = new Stage('R2-107', [{ battlefield: ['Wall of Tanglecord', 'Forest', 'Forest', 'Plains', 'Island'], hand: ['Flawless Maneuver'], command: ['Arcades, the Strategist'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }]);
    const wall = bf(s, 'Wall of Tanglecord'), dr = bf(s, 'Lab Dragon', 1), bear = bf(s, 'Lab Bear', 1);
    order(s);
    s.put('Arcades, the Strategist', 0, {}, { pay: ['Forest', 'Forest', 'Plains', 'Island'] }); s.settle(); s.show('Arcades resolved'); chars(s, 'Wall of Tanglecord');
    s.will(/block with which/i, [dr, bear], 1); s.will(/assign|divide/i, { divide: [5, 1] });
    s.act({ kind: 'hold', seat: 0 }, 'raises a hand (hold)');
    s.attack([wall]); s.show('attack'); if (s.t.step === 'declare_attackers') s.block([[dr, wall], [bear, wall]]); s.show('blocked');
    for (let i = 0; i < 4 && s.snap?.stack.priority !== 0 && s.snap?.stack.priority != null; i++) s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass');
    s.note(`step when you cast: ${s.t.step}`);
    const fm = s.find('Flawless Maneuver', 0, 'hand');
    const alts_ = altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 0, fm);
    s.note(`other ways offered: ${JSON.stringify(alts_.map((a: any) => [a.alt, a.mana, a.label]))}`);
    s.put('Flawless Maneuver', 0, { alt: alts_[0]?.alt }, { pay: [] }); s.show('Maneuver cast'); s.resolveTop(); s.show('Maneuver resolved'); chars(s, 'Wall of Tanglecord');
    if (s.t.step === 'declare_blockers') step(s, 'main2');
    s.settle(); s.show('after damage'); lives(s); dmgOf(s, wall, dr, bear);
    s.to('next_turn'); s.show('next turn'); chars(s, 'Wall of Tanglecord'); dmgOf(s, wall, bear);
  },

  'R2-108': () => {
    const s = new Stage('R2-108', [{ battlefield: ['Elderfang Venom', 'Lab Elf', ...n(8, 'Forest')], hand: ['Craterhoof Behemoth'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }]);
    const elf = bf(s, 'Lab Elf'), dr = bf(s, 'Lab Dragon', 1), bear = bf(s, 'Lab Bear', 1);
    order(s);
    s.put('Craterhoof Behemoth', 0, {}, { pay: n(8, 'Forest') }); s.settle(); s.show('trigger resolved');
    const ch = bf(s, 'Craterhoof Behemoth'); chars(s, 'Lab Elf'); chars(s, 'Craterhoof Behemoth');
    s.will(/block with which/i, [dr, bear], 1); s.will(/Lab Dragon blocks which|Dragon.*blocks which/i, 'Lab Elf', 1); s.will(/Lab Bear blocks which|Bear.*blocks which/i, 'Craterhoof', 1);
    s.will(/divide Lab Elf|Lab Elf's .*damage/i, { divide: [1, 2] }); s.will(/divide Craterhoof|Craterhoof Behemoth's .*damage/i, { divide: [2, 5] });
    s.attack([elf, ch]); s.show('attack'); if (s.t.step === 'declare_attackers') s.block([[dr, elf], [bear, ch]]); s.show('blocked');
    if (s.t.step === 'declare_blockers') step(s, 'main2');
    s.settle(); s.show('end'); lives(s);
  },

  'R2-109': () => {
    const s = new Stage('R2-109', [
      { battlefield: ['Urabrask the Hidden', 'Lab Bear', ...n(5, 'Forest')], hand: ['Llanowar Loamspeaker', 'Heroic Intervention'] },
      {},
      { battlefield: ['Swamp', 'Mountain', ...n(3, 'Forest')], hand: ['Terminate', 'Beast Within'] },
      { battlefield: ['Imperious Perfect', 'Forest'] },
    ]);
    const ura = bf(s, 'Urabrask the Hidden'), ip = bf(s, 'Imperious Perfect', 3);
    order(s);
    const give = (seat: number) => { for (let i = 0; i < 5 && s.snap?.stack.priority !== seat && s.snap?.stack.priority != null; i++) s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass'); };
    s.act({ kind: 'hold', seat: 2 }, 'raises a hand (hold)');
    s.put('Llanowar Loamspeaker', 0, {}, { pay: ['Forest', 'Forest'] }); give(2);
    s.will(/target/i, [ura], 2);
    s.put('Terminate', 2, {}, { pay: ['Swamp', 'Mountain'] }); s.show('Terminate cast');
    s.act({ kind: 'hold', seat: 0 }, 'raises a hand (hold)'); give(0);
    s.put('Heroic Intervention', 0, {}, { pay: ['Forest', 'Forest'] }); s.show('Intervention cast'); s.resolveTop(); s.show('Intervention resolved'); s.resolveTop(); s.show('Terminate resolves'); s.settle(); s.show('everything resolved');
    const ls = bf(s, 'Llanowar Loamspeaker'); chars(s, 'Llanowar Loamspeaker'); chars(s, 'Urabrask the Hidden');
    const fifth = s.t.players[0].zones.battlefield.find((i) => s.name(i) === 'Forest' && !s.t.cards[i].tapped)!;
    const k = s.behaviourOf(s.t.cards[ls].defId)!.faces[0].abilities.map((x: any, i: number) => (x.kind === 'activated' && !x.isManaAbility ? i : -1)).filter((i: number) => i >= 0)[0];
    s.will(/target/i, [fifth], 0);
    s.act({ kind: 'hold', seat: 2 }, 'raises a hand (hold)');
    s.use(ls, k, 0); give(2);
    s.will(/target/i, (q: any) => { s.note(`Beast Within may target Loamspeaker: ${q.among?.includes(ls)}`); return [ls]; }, 2);
    s.put('Beast Within', 2, {}, { pay: n(3, 'Forest') }); s.show('Beast Within cast'); s.resolveTop(); s.show('Beast Within resolved'); s.settle(); s.show('ability resolved');
    s.note(`Forest chars: ${JSON.stringify(s.chars(fifth))}`);
    const beast = s.t.players[0].zones.battlefield.find((i) => s.name(i) === 'Beast')!;
    if (beast) s.note(`Beast chars: ${JSON.stringify(s.chars(beast))}; tapped ${s.t.cards[beast].tapped}`);
    toBoC(s, 3); s.show('beginning of combat, Dani has priority');
    const pi = s.behaviourOf(s.t.cards[ip].defId)!.faces[0].abilities.findIndex((x: any) => x.kind === 'activated');
    s.use(ip, pi, 3, { pay: ['Forest'] }); s.settle(); s.show('Dani token');
    for (const i of s.t.players[3].zones.battlefield.filter((x) => /Elf Warrior/.test(s.name(x)))) s.note(`Dani token: ${s.chars(i).power}/${s.chars(i).toughness}, tapped ${s.t.cards[i].tapped}`);
    s.will(/block with which/i, [], 2, true);
    s.attack([[beast, 2], [fifth, 2]]); s.show('attack'); if (s.t.step === 'declare_attackers') s.block([]);
    if (s.t.step === 'declare_blockers') step(s, 'main2');
    s.settle(); s.show('end'); lives(s);
  },

  'R2-110': () => {
    const s = new Stage('R2-110', [{ battlefield: ['Stridehangar Automaton', 'Weftstalker Ardent', ...n(8, 'Mountain'), ...n(3, 'Forest')], hand: ['Craterclaw Colossus'], command: ['Aerid Konstrari'] }, {}]);
    const au = bf(s, 'Stridehangar Automaton'), we = bf(s, 'Weftstalker Ardent'), ae = s.find('Aerid Konstrari', 0, 'command');
    order(s); order(s);
    s.put('Aerid Konstrari', 0, {}, { pay: ['Mountain', 'Mountain', 'Forest', 'Forest'] }); s.resolveTop(); s.show('Aerid resolved, triggers'); s.settle(); s.show('triggers resolved'); lives(s);
    const th = s.t.players[0].zones.battlefield.find((i) => s.name(i) === 'Thopter')!; if (th) s.note(`Thopter: ${JSON.stringify(s.chars(th))}`);
    s.put('Craterclaw Colossus', 0, {}, { pay: [...n(6, 'Mountain'), 'Forest'] }); s.resolveTop(); s.show('Colossus resolved, triggers'); s.settle(); s.show('triggers resolved'); lives(s);
    const co = bf(s, 'Craterclaw Colossus');
    for (const i of s.t.players[0].zones.battlefield) { const c = s.chars(i); if (c.power !== undefined) s.note(`${s.name(i)}: ${c.power}/${c.toughness} ${JSON.stringify(c.keywords)}`); }
    s.note('(script) check: try to attack with Aerid and the Thopter');
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: ae, defender: 1 }, { iid: th, defender: 1 }] }, 'attacks with Aerid and the Thopter (test)'); s.show('after the try');
    s.attack([co, au, we]); s.show('attack'); s.settle(); if (s.t.step === 'declare_attackers') s.block([]);
    if (s.t.step === 'declare_blockers') step(s, 'main2');
    s.settle(); s.show('end'); lives(s);
  },
});
