// @ts-nocheck
// a transcript script, run with tsx
import { Stage, play } from '../stage';

const n = (k: number, c: string) => Array(k).fill(c) as string[];
const lives = (s: Stage) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}${p.poison ? ` poison ${p.poison}` : ''}`).join(', ')}`);
const bf = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.find((i) => s.name(i) === name || s.name(i).split(' // ').includes(name));
const perms = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.filter((i) => s.name(i) === name);
const zone = (s: Stage, z: string, seat = 0) => s.note(`${s.t.players[seat].name} ${z}: ${s.t.players[seat].zones[z].map((i) => s.name(i)).join(', ') || 'empty'}`);
const chars = (s: Stage, iid: string) => { if (!iid) { s.note('(not there)'); return; } const c = s.chars(iid); s.note(`${s.name(iid)}: ${JSON.stringify(c)} controller ${s.t.players[s.t.cards[iid].controller].name}`); };
const idx = (s: Stage, iid: string, f: (a: any) => boolean = (a) => a.kind === 'activated' && !a.isManaAbility, face = 0) => s.behaviourOf(s.t.cards[iid].copyOf ?? s.t.cards[iid].defId).faces[face].abilities.findIndex(f);
const hold = (s: Stage, seat = 1) => s.act({ kind: 'hold', seat, mode: 'all' }, 'raises a hand (hold all)');
/** The other player takes priority with nothing (or something) on the stack: they raise a hand and the active player passes. */
const give = (s: Stage, seat = 1) => { hold(s, seat); if (s.snap?.stack.priority !== seat) s.pass(); s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`); };
const listed = (q) => q.items.map((i) => i.id);
const order = (s: Stage, ...res: RegExp[]) => s.will(/order your/i, (q: any) => { const rank = (l: string) => { const k = res.findIndex((r) => r.test(l)); return k < 0 ? res.length : k; }; return [...q.items].sort((a: any, b: any) => rank(a.label) - rank(b.label)).map((i: any) => i.id); }, undefined, true);
const deals = (s: Stage) => s.will(/^Combat damage/, 'Deal combat damage', undefined, true);
const pick = (s: Stage, ...names: string[]) => (q) => { s.note(`offered to ${s.t.players[s.snap!.pending!.seat].name}: ${(q.among ?? []).map((i) => `${s.label(i)}`).join(', ')}`); if (q.kind === 'may') return true; const used = new Set(); return names.map((nm) => { const g = q.among.find((i) => !used.has(i) && s.label(i) === nm); used.add(g); if (!g) s.note(`SCRIPT-NOTE: ${nm} not offered`); return g; }).filter(Boolean); };
const adv = (s: Stage, until: string) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until }, `goes to ${until}`); s.replies(); return s; };
const acts = (s: Stage, a: any, label: string) => { const ok = s.act(a, label); if (ok) s.replies(); return ok; };
const unblockedDmg = (s: Stage) => { if (['declare_attackers', 'declare_blockers'].includes(s.t.step!)) adv(s, 'combat_damage'); };

play({
  'R3-056': () => {
    const s = new Stage('R3-056', [{ battlefield: ['Goldspan Dragon', 'Reckless Fireweaver', 'Mountain', 'Mountain'], hand: ['Abrade', 'Lightning Bolt'] }, { battlefield: ['Lab Bear', 'Plains'], hand: ['Swords to Plowshares'] }]);
    const d = bf(s, 'Goldspan Dragon'), bear = bf(s, 'Lab Bear', 1);
    s.attack(['Goldspan Dragon']); s.show('attack trigger');
    s.resolveTop(); s.show('Dragon attack trigger resolved'); s.resolveTop(); s.show('Fireweaver resolved'); lives(s);
    give(s);
    s.will(/target/i, [d], 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast');
    s.resolveTop(); s.show('Dragon targeted trigger resolved'); s.resolveTop(); s.show('second Fireweaver resolved'); lives(s);
    s.will(/choose 1 for/i, /damage/i, 0); s.will(/target/i, [bear], 0);
    s.use(perms(s, 'Treasure')[0], 1, 0, { color: 'R' }); s.show('Treasure sacrificed for red'); s.put('Abrade', 0, {}, { pay: [] }); s.show('Abrade on the stack'); s.resolveTop(); s.show('Abrade resolved'); zone(s, 'graveyard', 1);
    s.resolveTop(); s.show('Swords resolved'); lives(s);
    adv(s, 'main2'); s.show('main 2'); lives(s);
    s.will(/target/i, ['p1'], 0);
    s.put('Lightning Bolt', 0, {}, { pay: ['Treasure:R'] }); s.settle(); s.show('end'); lives(s);
  },
  'R3-057': () => {
    const s = new Stage('R3-057', [{ battlefield: ['Faldorn, Dread Wolf Herald', 'Mountain', 'Mountain', 'Forest', 'Forest'], hand: ['Forest'], library: ['Violent Outburst', 'Forest', 'Cultivate', 'Ignoble Hierarch'] }, {}]);
    const f = bf(s, 'Faldorn, Dread Wolf Herald'); s.abilities('Faldorn, Dread Wolf Herald');
    s.will(/discard/i, ['Forest']);
    s.use(f, idx(s, f), 0, { pay: ['Forest'] }); s.settle(); s.show('Faldorn activated and resolved'); zone(s, 'exile'); zone(s, 'graveyard');
    order(s, /cascade/i, /token|wolf|exile/i);
    s.will(/cascade/i, pick(s, 'Ignoble Hierarch'), 0);
    s.put('Violent Outburst', 0, {}, { from: 'exile', pay: ['Forest', 'Mountain', 'Mountain'] }); s.show('Outburst cast, triggers');
    s.resolveTop(); s.show('first trigger resolved');
    s.resolveTop(); s.show('cascade resolved'); zone(s, 'exile'); s.note(`library bottom: ${s.t.players[0].zones.library.slice(-4).map((i) => s.name(i)).join(', ')}`);
    s.resolveTop(); s.show('next'); s.resolveTop(); s.show('next'); s.resolveTop(); s.show('after Outburst'); s.settle(); s.show('end');
    for (const i of s.t.players[0].zones.battlefield.filter((x) => !/^(Mountain|Forest)$/.test(s.name(x)))) chars(s, i);
    zone(s, 'exile'); zone(s, 'graveyard'); s.note(`library bottom: ${s.t.players[0].zones.library.slice(-4).map((i) => s.name(i)).join(', ')}`);
  },
  'R3-058': () => {
    const s = new Stage('R3-058', [{ battlefield: ['Aura Shards', 'Realmwalker', 'Forest', 'Forest'], hand: ['Packsong Pup'] }, { battlefield: ['Sol Ring', 'Mountain'], hand: ['Lightning Bolt'] }]);
    const rw = bf(s, 'Realmwalker'), sol = bf(s, 'Sol Ring', 1);
    s.setup({ type: 'choose', seat: 0, iid: rw, key: 'creature_type', value: 'Elf' });
    s.will(/target/i, pick(s, 'Sol Ring'), 0);
    s.will(/destroy/i, true, 0);
    s.put('Packsong Pup', 0, {}, { pay: ['Forest', 'Forest'] }); s.resolveTop(); s.show('Pup resolved: Aura Shards'); s.resolveTop(); s.show('Aura Shards resolved'); zone(s, 'graveyard', 1);
    adv(s, 'beginning_of_combat'); s.show('beginning of combat'); s.resolveTop(); const pup = bf(s, 'Packsong Pup'); s.show('combat trigger resolved'); chars(s, pup);
    give(s);
    s.will(/target/i, [pup], 1);
    s.will(/attack .* which creatures/i, () => [], 0, true);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.resolveTop(); s.show('Bolt resolved'); s.resolveTop(); s.show('death trigger resolved'); lives(s); zone(s, 'graveyard');
  },
  'R3-059': () => {
    const s = new Stage('R3-059', [{ battlefield: ['Ilharg, the Raze-Boar'], hand: ['Old Gnawbone'] }, { battlefield: ['Lab Bear'] }, {}]);
    const il = bf(s, 'Ilharg, the Raze-Boar'), bear = bf(s, 'Lab Bear', 1);
    deals(s);
    s.will(/put|creature card/i, pick(s, 'Old Gnawbone'), 0);
    s.will(/which (player|opponent)|attack(ing)? (whom|which|who)|defend|who.*attack/i, (q) => { s.note(`attack choice offered: ${JSON.stringify(q.options ?? q.among?.map((x) => s.label(x)))}`); return q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /Cara/.test(o))) : ['p2']; }, 0);
    order(s);
    s.will(/assign|divide/i, (q) => { s.note(`parts: ${q.parts.map((p) => p.label).join(' | ')}; preset ${q.preset.join('/')}`); return q.parts.map((p) => (/Bear/.test(p.label) ? 2 : q.total - 2)); }, 0, true);
    s.will(/block with/i, pick(s, 'Lab Bear'), 1);
    s.attack(['Ilharg, the Raze-Boar']); s.show('Ilharg attacks: trigger');
    s.resolveTop(); s.show('trigger resolved');
    if (s.t.step === 'declare_attackers') s.block([['Lab Bear', 'Ilharg, the Raze-Boar']]);
    s.show('blocks'); unblockedDmg(s); s.show('after damage, triggers'); lives(s); s.settle(); s.show('triggers resolved'); zone(s, 'graveyard', 1); s.note(`Treasures: ${perms(s, 'Treasure').length}`);
    adv(s, 'end'); s.show('end step'); s.settle(); s.show('end'); zone(s, 'hand'); lives(s); s.note(`Treasures: ${perms(s, 'Treasure').length}`);
  },
  'R3-060': () => {
    const s = new Stage('R3-060', [{ battlefield: ['Utvara Hellkite', 'Scion of the Ur-Dragon', 'Ignoble Hierarch', 'Mountain'], library: ['Balefire Dragon'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }]);
    const sc = bf(s, 'Scion of the Ur-Dragon');
    deals(s); order(s); s.will(/block/i, () => [], 1, true);
    s.attack(['Scion of the Ur-Dragon']); s.show('attack, triggers'); s.resolveTop(); s.show('first'); s.resolveTop(); s.show('second'); chars(s, sc); chars(s, bf(s, 'Dragon'));
    s.abilities('Scion of the Ur-Dragon');
    s.will(/search/i, pick(s, 'Balefire Dragon'), 0);
    s.use(sc, idx(s, sc), 0, { pay: ['Ignoble Hierarch:B', 'Mountain'] }); s.show('Scion activation on the stack'); s.resolveTop(); s.show('Scion ability resolved'); chars(s, sc); zone(s, 'graveyard');
    if (s.t.step === 'declare_attackers') s.block([]); unblockedDmg(s); s.show('damage, trigger'); lives(s); s.settle(); s.show('end'); chars(s, sc); zone(s, 'graveyard', 1); lives(s);
  },
  'R3-061': () => {
    const s = new Stage('R3-061', [{ battlefield: ['Skullbriar, the Walking Grave', "Luxior, Giada's Gift", 'Swamp', ...n(9, 'Forest')], hand: ['Vraska Joins Up', 'Thickest in the Thicket'] }, { battlefield: ['Old Gnawbone'] }]);
    const sk = bf(s, 'Skullbriar, the Walking Grave'), lx = bf(s, "Luxior, Giada's Gift");
    s.abilities("Luxior, Giada's Gift");
    s.will(/target|equip|attach/i, [sk], 0);
    s.use(lx, 3, 0, { pay: n(3, 'Forest') }); s.settle(); s.show('equipped'); chars(s, sk);
    s.put('Vraska Joins Up', 0, {}, { pay: ['Swamp', 'Forest'] }); s.settle(); s.show('Vraska resolved'); chars(s, sk);
    s.will(/target/i, [sk], 0);
    s.put('Thickest in the Thicket', 0, {}, { pay: n(5, 'Forest') }); s.settle(); s.show('Thickest resolved'); chars(s, sk);
    deals(s); order(s); s.will(/block/i, () => [], 1, true);
    const h0 = s.t.players[0].zones.hand.length;
    s.attack(['Skullbriar, the Walking Grave']); if (s.t.step === 'declare_attackers') s.block([]); unblockedDmg(s); s.show('damage, triggers'); lives(s); s.settle(); s.show('triggers resolved'); chars(s, sk); zone(s, 'hand');
    adv(s, 'end'); s.show('end step'); s.settle(); s.show('end'); chars(s, sk); zone(s, 'hand');
  },
  'R3-062': () => {
    const s = new Stage('R3-062', [{ battlefield: ['Satyr Enchanter', ...n(4, 'Forest'), ...n(4, 'Plains'), ...n(6, 'Island')], hand: ['Overlord of the Hauntwoods', 'Restricted Office // Lecture Hall'] }, { battlefield: ['Lab Dragon', 'Plains'], hand: ['Swords to Plowshares'] }]);
    const satyr = bf(s, 'Satyr Enchanter');
    order(s);
    s.put('Overlord of the Hauntwoods', 0, { alt: 'impending' }, { pay: n(3, 'Forest') }); s.show('Overlord cast'); s.resolveTop(); s.show('Satyr trigger resolved'); zone(s, 'hand'); s.resolveTop(); s.show('Overlord resolved'); s.settle(); s.show('enters trigger resolved');
    const o = bf(s, 'Overlord of the Hauntwoods'); chars(s, o); const tok = s.t.players[0].zones.battlefield.find((i) => /Everywhere/.test(s.name(i))); chars(s, tok);
    s.put('Restricted Office // Lecture Hall', 0, { half: 0 }, { pay: n(4, 'Plains') }); s.show('Office cast'); s.resolveTop(); s.show('Satyr trigger resolved'); s.resolveTop(); s.show('Office resolved'); s.settle(); s.show('unlock trigger resolved'); zone(s, 'graveyard', 1); zone(s, 'hand');
    const room = s.t.players[0].zones.battlefield.find((i) => /Restricted Office|Lecture Hall/.test(s.name(i)));
    s.note(`hand size before unlock: ${s.t.players[0].zones.hand.length}`);
    const left = s.t.players[0].zones.battlefield.filter((i) => /^(Island|Forest)$/.test(s.name(i)) && !s.t.cards[i].tapped).map((i) => s.name(i));
    s.note(`untapped: ${left.join(', ')}`);
    acts(s, { kind: 'unlock', seat: 0, iid: room, door: 1, pay: { sources: s.sources(left.slice(0, 7), 0) } }, 'unlocks Lecture Hall'); s.settle(); s.show('Lecture Hall unlocked'); s.note(`hand size after unlock: ${s.t.players[0].zones.hand.length}`); chars(s, satyr); chars(s, room);
    give(s);
    s.will(/target/i, pick(s, 'Satyr Enchanter'), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('after the Swords attempt');
    if (s.snap?.pending) acts(s, { kind: 'cancel', seat: s.snap.pending.seat }, 'cancels the cast');
    acts(s, { kind: 'hold', seat: 1, on: false }, 'lowers the hand'); s.pass(); adv(s, 'end'); s.show('end step'); s.settle(); s.show('end'); chars(s, o);
  },
  'R3-063': () => {
    const s = new Stage('R3-063', [{ battlefield: n(10, 'Forest'), hand: ['Avenger of Zendikar', 'Spelunking', 'Temple of Mystery'], library: ['Secret Tunnel'] }, {}]);
    order(s);
    s.put('Avenger of Zendikar', 0, {}, { pay: n(7, 'Forest') }); s.settle(); s.show('Avenger and its trigger resolved'); s.note(`Plants: ${perms(s, 'Plant').length}`);
    s.will(/Spelunking.*put a land card/i, pick(s, 'Secret Tunnel'), 0, true);
    s.will(/counter/i, true, 0, true);
    s.put('Spelunking', 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show('Spelunking, its trigger and landfall resolved'); lives(s); zone(s, 'hand'); s.note(`Plants: ${perms(s, 'Plant').length}`); chars(s, perms(s, 'Plant')[0]);
    s.will(/tapped|untapped|which (effect|applies)|apply/i, /untapped/i, 0);
    s.will(/scry|look at|top/i, (q) => q.kind === 'order_library' ? { top: q.cards, away: [] } : true, 0);
    s.land('Temple of Mystery'); s.show('Temple played'); s.settle(); s.show('scry and landfall resolved'); s.note(`Plants: ${perms(s, 'Plant').length}`); chars(s, perms(s, 'Plant')[0]);
    s.use(bf(s, 'Temple of Mystery'), 2, 0, { color: 'G' }); s.abilities('Temple of Mystery'); s.show('Temple tapped for mana?'); lives(s);
  },
  'R3-064': () => {
    const s = new Stage('R3-064', [{ battlefield: ['Lab Elf', ...n(7, 'Mountain'), ...n(6, 'Forest')], hand: ['Akroma, Angel of Fury', 'Showstopping Surprise'], graveyard: ['Deathmist Raptor'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }]);
    const ak = s.findAny('Akroma, Angel of Fury', 0);
    s.put(ak, 0, { faceDown: 'morph' }, { pay: n(3, 'Forest') }); s.settle(); s.show('Akroma face down'); chars(s, ak);
    s.will(/target/i, () => [ak], 0);
    s.will(/return|Deathmist/i, true, 0); s.will(/choose one/i, /face down/i, 0);
    s.put('Showstopping Surprise', 0, {}, { pay: n(5, 'Mountain') }); s.show('Surprise on the stack'); s.resolveTop(); s.show('Surprise resolved'); s.resolveTop(); s.show('Raptor trigger resolved');
    const r = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].faceDown) ?? bf(s, 'Deathmist Raptor'); chars(s, r);
    s.note(`what You read for it: ${s.name(r)}`);
    const src = ['Mountain', 'Mountain', 'Forest', 'Forest', 'Forest'];
    acts(s, { kind: 'turn_face_up', seat: 0, iid: r, pay: { sources: s.sources(src, 0) } }, 'turns Deathmist Raptor face up'); s.show('after turning up'); chars(s, r); s.settle(); s.show('end'); zone(s, 'graveyard'); zone(s, 'graveyard', 1);
  },
  'R3-065': () => {
    const s = new Stage('R3-065', [{ battlefield: ['Toph, the First Metalbender', 'Haywire Mite', 'Lab Bear', ...n(4, 'Plains'), 'Forest', 'Forest'], hand: ['Cataclysmic Gearhulk'] }, { battlefield: ['Sol Ring', 'Lab Relic', 'Lab Bear', 'Lab Dragon'] }]);
    const sol = bf(s, 'Sol Ring', 1), mite = bf(s, 'Haywire Mite');
    s.will(/artifact/i, (q) => pick(s, 'Sol Ring')(q), 1);
    s.will(/creature/i, (q) => pick(s, q.among.some((i) => s.label(i) === 'Lab Dragon') ? 'Lab Dragon' : 'Toph, the First Metalbender')(q), undefined, true);
    s.will(/./, (q) => { s.note(`question to seat ${s.snap!.pending!.seat}: ${q.kind} ${q.text}; offered ${(q.among ?? []).map((i) => s.label(i)).join(', ')}`); const s1 = s.snap!.pending!.seat; const w = s1 === 0 ? ['Toph, the First Metalbender'] : ['Sol Ring', 'Lab Dragon']; return q.among ? q.among.filter((i) => w.includes(s.label(i))).slice(0, q.max) : true; }, undefined, true);
    s.put('Cataclysmic Gearhulk', 0, {}, { pay: [...n(4, 'Plains'), 'Forest'] }); s.resolveTop(); s.show('Gearhulk resolved, trigger on the stack'); chars(s, bf(s, 'Cataclysmic Gearhulk')); chars(s, mite);
    s.resolveTop(); s.show('after the sacrifices'); zone(s, 'graveyard'); zone(s, 'graveyard', 1); lives(s);
    s.rules = []; s.abilities('Haywire Mite');
    s.will(/target/i, [sol], 0);
    s.use(mite, idx(s, mite), 0, { pay: ['Forest'] }); s.show('Mite sacrificed'); s.resolveTop(); s.show('first resolution'); lives(s); s.settle(); s.show('end'); lives(s); zone(s, 'exile', 1); zone(s, 'graveyard', 1);
  },
  'R3-066': () => {
    const s = new Stage('R3-066', [{ battlefield: ['Goro-Goro and Satoru', 'Lab Elf', 'Lab Bear', 'Island', 'Swamp'], hand: ['Ingenious Infiltrator'] }, {}]);
    const elf = bf(s, 'Lab Elf'), inf = s.findAny('Ingenious Infiltrator', 0);
    deals(s); order(s);
    hold(s, 0); s.attack(['Lab Elf', 'Lab Bear']); s.show('attack');
    s.pass(); s.note(`step ${s.t.step}, priority ${s.snap?.stack.priority}`); s.show('after passing in declare attackers');
    s.abilities('Ingenious Infiltrator');
    s.will(/return|unblocked/i, () => [elf], 0);
    s.use(inf, idx(s, inf, (a) => /ninjutsu/i.test(JSON.stringify(a))), 0, { zone: 'hand', pay: ['Island', 'Swamp'] }); s.show('ninjutsu activated'); zone(s, 'hand');
    s.resolveTop(); s.show('ninjutsu resolved'); acts(s, { kind: 'hold', seat: 0, on: false }, 'lowers the hand');
    unblockedDmg(s); s.show('after damage'); lives(s); s.settle(); s.show('end'); lives(s); zone(s, 'hand'); const d = bf(s, 'Dragon Spirit'); chars(s, d);
  },
  'R3-067': () => {
    const s = new Stage('R3-067', [{ battlefield: ['Dragon Mage', 'Balefire Dragon'], hand: ['Forest'] }, { battlefield: ['Solemn Simulacrum', 'Lab Dragon'], hand: ['Forest', 'Lightning Bolt'] }, { battlefield: ['Lab Bear'] }]);
    deals(s); order(s, /Dragon Mage/, /Balefire/);
    s.will(/draw/i, true, 1); s.will(/block/i, () => [], 1, true);
    const lib = () => s.note(`library sizes: ${s.t.players.map((p) => `${p.name} ${p.zones.library.length}`).join(', ')}; hands ${s.t.players.map((p) => p.zones.hand.length).join(', ')}`);
    lib();
    s.attack(['Dragon Mage', 'Balefire Dragon']); if (s.t.step === 'declare_attackers') s.block([]); unblockedDmg(s); s.show('after damage, triggers'); lives(s);
    s.resolveTop(); s.show('Balefire trigger resolved'); s.resolveTop(); s.show('Solemn trigger resolved'); lib(); s.resolveTop(); s.show('Dragon Mage trigger resolved'); lib(); s.settle(); s.show('end'); zone(s, 'graveyard', 1); zone(s, 'graveyard'); zone(s, 'graveyard', 2);
  },
  'R3-068': () => {
    const s = new Stage('R3-068', [{ battlefield: ['Arcades, the Strategist', 'Lightning Greaves', ...n(4, 'Plains')], graveyard: ['Wall of Blossoms', 'Overgrown Battlement', 'Solemn Simulacrum'], hand: ['Raise the Past', 'Packsong Pup'] }, {}, {}, {}]);
    const g = bf(s, 'Lightning Greaves');
    order(s);
    s.put('Raise the Past', 0, {}, { pay: n(4, 'Plains') }); s.resolveTop(); s.show('Raise the Past resolved, triggers'); zone(s, 'graveyard'); s.settle(); s.show('triggers resolved'); zone(s, 'hand');
    const w = bf(s, 'Overgrown Battlement'); s.abilities('Overgrown Battlement');
    const i = idx(s, w, (a) => a.kind === 'activated' && a.isManaAbility);
    s.use(w, i, 0); s.show('first try to tap the Battlement');
    s.abilities('Lightning Greaves');
    s.will(/target/i, [w], 0);
    s.use(g, idx(s, g), 0, { pay: [] }); s.settle(); s.show('Greaves equipped');
    s.use(w, i, 0); s.show('Battlement tapped');
    s.put('Packsong Pup', 0, {}, { pay: [] }); s.settle(); s.show('end');
  },
  'R3-069': () => {
    const s = new Stage('R3-069', [{ battlefield: ['Lab Bear', ...n(5, 'Plains')], hand: ['Savai Triome', 'Timeless Lotus', 'Iroas, God of Victory', 'Overgrown Battlement'] }, { battlefield: ['Lab Bear', 'Lab Elf'] }]);
    const bear = bf(s, 'Lab Bear'), ob = bf(s, 'Lab Bear', 1), oe = bf(s, 'Lab Elf', 1);
    s.land('Savai Triome'); s.settle(); s.put('Timeless Lotus', 0, {}, { pay: n(5, 'Plains') }); s.settle(); s.show('turn 3');
    s.abilities('Timeless Lotus'); s.abilities('Savai Triome');
    s.use('Timeless Lotus', 1, 0); s.use('Savai Triome', 0, 0, { color: 'R' }); s.show('after trying to tap both');
    s.to('next_turn'); s.show('turn 4'); s.to('next_turn'); s.show('turn 5');
    const tri = bf(s, 'Savai Triome'), ti = s.behaviourOf(s.t.cards[tri].defId).faces[0].abilities.findIndex((a) => a.isManaAbility);
    s.use('Timeless Lotus', idx(s, bf(s, 'Timeless Lotus'), (a) => a.isManaAbility), 0); s.use(tri, ti < 0 ? 0 : ti, 0, { color: 'R' }); s.show('both tapped');
    s.put('Iroas, God of Victory', 0, {}, { pay: [] }); s.settle(); s.show('Iroas resolved'); chars(s, bf(s, 'Iroas, God of Victory'));
    s.put('Overgrown Battlement', 0, {}, { pay: [] }); s.settle(); s.show('Battlement resolved');
    deals(s); order(s);
    s.will(/assign|divide/i, (q) => { s.note(`parts: ${q.parts.map((p) => p.label).join(' | ')}`); return q.parts.map((p) => (/Bear/.test(p.label) ? q.total : 0)); }, 0, true);
    hold(s, 0); s.attack(['Lab Bear']); s.show('attack'); chars(s, bear);
    acts(s, { kind: 'hold', seat: 0, on: false }, 'lowers the hand');
    s.note('Opp tries to block with Lab Bear alone'); s.block([['Lab Bear', 'Lab Bear']]); s.show('after the single block try');
    if (s.snap?.pending) s.reply([ob, oe]); else s.block([['Lab Bear', 'Lab Bear'], ['Lab Elf', 'Lab Bear']]); s.show('blocks'); unblockedDmg(s); s.settle(); s.show('after damage'); zone(s, 'graveyard'); zone(s, 'graveyard', 1);
  },
  'R3-070': () => {
    const s = new Stage('R3-070', [{ battlefield: ['Dauthi Voidwalker', 'Mountain'], hand: ['Lightning Bolt'] }, { battlefield: ['Baleful Strix'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }, {}]);
    const strix = bf(s, 'Baleful Strix', 1), v = bf(s, 'Dauthi Voidwalker');
    order(s);
    s.will(/target/i, [strix], 0);
    s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.settle(); s.show('Bolt resolved'); zone(s, 'graveyard'); zone(s, 'graveyard', 1); zone(s, 'exile', 1); s.note(`Strix counters: ${JSON.stringify(s.t.cards[strix].counters)}`);
    s.abilities('Dauthi Voidwalker');
    s.will(/void|exiled/i, () => [strix], 0);
    s.use(v, idx(s, v), 0); s.show('Voidwalker ability'); s.resolveTop(); s.show('ability resolved'); zone(s, 'graveyard');
    s.put(strix, 0, { free: true }, { from: 'exile', pay: [] }); s.show('Strix cast'); s.resolveTop(); s.show('Strix resolved: trigger'); s.settle(); s.show('trigger resolved'); zone(s, 'hand'); s.note(`Strix controller ${s.t.cards[strix].controller}`);
    give(s, 2);
    s.will(/target/i, [strix], 2);
    s.put('Lightning Bolt', 2, {}, { pay: ['Mountain'] }); s.settle(); s.show('end'); for (let p = 0; p < 3; p++) { zone(s, 'graveyard', p); zone(s, 'exile', p); }
  },
  'R3-071': () => {
    const s = new Stage('R3-071', [{ battlefield: ['Spelunking', ...n(4, 'Island'), ...n(3, 'Plains')], hand: ["Estrid's Invocation", 'Skybridge Towers'] }, {}, {}, {}]);
    const sp = bf(s, 'Spelunking');
    order(s);
    s.will(/cop(y|ies)/i, (q) => (q.kind === 'may' ? true : [sp]), 0);
    s.will(/Spelunking.*put a land card|put a land card/i, pick(s, 'Skybridge Towers'), 0, true);
    s.will(/which do you apply|enter tapped/i, /untapped/i, 0, true);
    s.put("Estrid's Invocation", 0, {}, { pay: n(3, 'Island') }); s.resolveTop(); s.show('Invocation resolved: trigger'); s.settle(); s.show('copied trigger resolved'); lives(s); zone(s, 'hand');
    const inv = s.t.players[0].zones.battlefield.find((i) => i !== sp && /Spelunking|Estrid/.test(s.name(i)));
    s.note(`Invocation: copyOf ${s.t.cards[inv].copyOf ?? '-'} chars ${JSON.stringify(s.chars(inv))}`);
    s.note(`abilities of the copy (face 0): ${JSON.stringify(s.behaviourOf(s.t.cards[inv].copyOf ?? s.t.cards[inv].defId)?.faces[0].abilities.map((a) => a.kind + ':' + (a.event?.on ?? a.effect?.kind ?? '')))}`);
    const tw = bf(s, 'Skybridge Towers'); s.abilities('Skybridge Towers');
    s.use(tw, idx(s, tw), 0, { pay: ['Island', ...n(3, 'Plains')] }); s.settle(); s.show('end'); lives(s); zone(s, 'hand'); zone(s, 'graveyard');
    s.note('beyond the line, to see the copy\'s additional upkeep ability: on to Your next upkeep');
    s.will(/Invocation|Estrid/i, false, 0, true);
    for (let i = 0; i < 4; i++) adv(s, 'next_turn');
    s.show('Your next turn'); s.note(`upkeep stack: ${s.snap?.stack.items.map((i) => i.text).join(' | ')}`); s.resolveTop(); s.show('upkeep trigger resolved');
  },
  'R3-072': () => {
    const s = new Stage('R3-072', [{ battlefield: ['Cool but Rude', ...n(4, 'Mountain'), ...n(4, 'Island')], hand: ['Variable Chaser', 'Forest', 'Forest', 'Lightning Bolt'] }, { hand: ['Forest', 'Forest'] }]);
    const cool = bf(s, 'Cool but Rude');
    order(s);
    s.abilities('Cool but Rude');
    s.use(cool, idx(s, cool), 0, { pay: n(2, 'Mountain') }); s.settle(); s.show('level 2');
    s.put('Variable Chaser', 0, {}, { pay: n(3, 'Island') }); s.settle(); s.show('Chaser resolved'); const vc = bf(s, 'Variable Chaser'); s.note(`Chaser chosen: ${JSON.stringify(s.t.cards[vc].chosen)}`); zone(s, 'exile');
    s.will(/discard|draw|hand/i, (q) => { s.note(`asked seat ${s.snap!.pending!.seat}: ${q.text}`); return q.kind === 'may' ? true : q.among; }, 0, true);
    s.will(/discard|draw|hand/i, (q) => { s.note(`asked seat ${s.snap!.pending!.seat}: ${q.text}`); return q.kind === 'may' ? true : q.among; }, 1, true);
    s.put(vc, 0, {}, { pay: ['Island', 'Mountain', 'Mountain'] }); s.show('Arc copy cast'); s.note(`Chaser chosen: ${JSON.stringify(s.t.cards[vc].chosen)}`);
    s.resolveTop(); s.show('prowess resolved'); chars(s, vc); s.resolveTop(); s.show('Arc resolved: triggers'); lives(s); s.settle(); s.show('end'); lives(s); zone(s, 'hand'); zone(s, 'graveyard'); zone(s, 'exile'); zone(s, 'hand', 1); zone(s, 'graveyard', 1);
    s.note('tries to cast the copy again'); s.put(vc, 0, {}, { pay: [] }); s.show('after the second try');
  },
  'R3-073': () => {
    const s = new Stage('R3-073', [{ battlefield: ['Toph, Hardheaded Teacher', ...n(3, 'Forest')], hand: ['Spelunking', 'Bojuka Bog'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'], graveyard: ['Llanowar Elves'] }]);
    const f = perms(s, 'Forest')[0];
    order(s);
    s.will(/target.*(land|earthbend)|earthbend/i, () => [f], 0);
    s.will(/put a land card/i, pick(s, 'Bojuka Bog'), 0, true);
    s.will(/which do you apply|enter tapped/i, /untapped/i, 0, true);
    s.will(/which player|target player/i, ['p1'], 0);
    s.put('Spelunking', 0, {}, { pay: n(3, 'Forest') }); s.show('Spelunking cast, Toph trigger'); s.resolveTop(); s.show('Toph trigger resolved'); chars(s, f);
    s.resolveTop(); s.show('Spelunking resolved'); s.resolveTop(); s.show('enters trigger resolved'); zone(s, 'hand'); s.settle(); s.show('Bog trigger resolved'); zone(s, 'exile', 1); lives(s);
    give(s, 1);
    s.will(/target/i, () => [f], 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.resolveTop(); s.show('Bolt resolved'); zone(s, 'graveyard'); s.settle(); s.show('return trigger resolved'); const back = bf(s, 'Forest'); s.note(`Forest tapped: ${s.t.cards[f].tapped}, zone ${s.zoneOf(f)}`); chars(s, f);
    acts(s, { kind: 'hold', seat: 1, on: false }, 'lowers the hand');
    s.use(f, 0, 0); s.show('tapped the returned Forest');
  },
  'R3-074': () => {
    const s = new Stage('R3-074', [{ battlefield: ['Arwen, Weaver of Hope', ...n(7, 'Forest')], hand: ['Hardened Scales', 'Realmwalker'], library: ['Llanowar Elves', 'Packsong Pup'] }, {}]);
    const ar = bf(s, 'Arwen, Weaver of Hope');
    order(s);
    s.put('Hardened Scales', 0, {}, { pay: ['Forest'] }); s.settle();
    s.will(/creature type/i, (q) => (q.kind === 'choose_option' ? q.options.indexOf('Elf') : 'Elf'), 0);
    s.put('Realmwalker', 0, {}, { pay: n(3, 'Forest') }); s.show('Realmwalker on the stack'); s.settle(); s.show('Realmwalker resolved'); const rw = bf(s, 'Realmwalker'); chars(s, rw); s.note(`chosen: ${JSON.stringify(s.t.cards[rw].chosen)}`);
    s.put('Llanowar Elves', 0, {}, { from: 'library', pay: ['Forest'] }); s.settle(); s.show('Elves resolved'); chars(s, bf(s, 'Llanowar Elves')); chars(s, ar);
    s.note(`top of library: ${s.name(s.t.players[0].zones.library[0])}`);
    s.note(`seats the engine lets look at their own top card (the phone shows it to them): ${JSON.stringify(s.snap?.lookTop)}`);
    s.note(`cast Packsong Pup from the top`); s.put('Packsong Pup', 0, {}, { from: 'library', pay: n(2, 'Forest') }); s.show('end');
  },
  'R3-075': () => {
    const build = () => {
      const s = new Stage('R3-075', [{ battlefield: ['Hawkeye, Young Avenger', 'Legion Warboss', 'Impact Tremors', 'Mountain'], hand: ['Lightning Bolt'] }, {}]);
      deals(s); order(s);
      adv(s, 'beginning_of_combat'); s.show('beginning of combat'); s.resolveTop(); s.show('Warboss trigger resolved'); s.resolveTop(); s.show('Tremors resolved'); lives(s);
      return [s, s.t.players[0].zones.battlefield.find((i) => /Goblin/.test(s.name(i)))];
    };
    let [s, gob] = build(); chars(s, gob);
    s.note('first try: Hawkeye and Legion Warboss only');
    s.attack(['Hawkeye, Young Avenger', 'Legion Warboss']); s.show('after the first try'); chars(s, gob);
    s.note('CHANGED: the rest of the line is played on a second copy of the same setup, where the first declaration is all three');
    [s, gob] = build();
    s.will(/target/i, pick(s, s.name(gob)), 0);
    hold(s, 0); s.attack(['Hawkeye, Young Avenger', 'Legion Warboss', s.name(gob)]); s.show('attack, mentor'); s.resolveTop(); s.show('mentor resolved'); chars(s, gob); acts(s, { kind: 'hold', seat: 0, on: false }, 'lowers the hand');
    s.block([]); adv(s, 'main2'); s.show('after damage'); lives(s);
    s.rules = []; s.will(/target/i, ['p1'], 0);
    s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.settle(); s.show('end'); lives(s);
  },
  'R3-076': () => {
    const s = new Stage('R3-076', [{ battlefield: ["King T'Challa", ...n(6, 'Plains'), ...n(3, 'Island')], hand: ['Rhys, the Evermore'] }, { battlefield: ['Swamp', 'Mountain'], hand: ['Terminate'] }]);
    const k = s.t.players[0].zones.battlefield.find((i) => /T'Challa/.test(s.name(i)));
    order(s);
    s.abilities(k);
    s.use(k, idx(s, k), 0, { pay: [...n(3, 'Island'), ...n(3, 'Plains')] }); s.settle(); s.show('transformed'); chars(s, k);
    give(s);
    s.will(/target/i, [k], 1);
    s.put('Terminate', 1, {}, { pay: ['Swamp', 'Mountain'] }); s.pass(); s.note(`priority ${s.snap?.stack.priority}`);
    s.will(/Rhys.*target|persist/i, pick(s, s.name(k)), 0);
    s.put('Rhys, the Evermore', 0, {}, { pay: n(2, 'Plains') }); s.resolveTop(); s.show('Rhys resolved: trigger'); s.resolveTop(); s.show('Rhys trigger resolved'); chars(s, k);
    s.resolveTop(); s.show('Terminate resolved'); s.settle(); s.show('persist resolved'); const back = s.t.players[0].zones.battlefield.find((i) => /T'Challa/.test(s.name(i))); chars(s, back); s.note(`face ${s.t.cards[back]?.faceIndex ?? 0}`);
    acts(s, { kind: 'hold', seat: 1, on: false }, 'lowers the hand');
    const r = bf(s, 'Rhys, the Evermore'); s.abilities(r);
    s.will(/target/i, [back], 0);
    s.use(r, idx(s, r), 0, { pay: ['Plains'] }); s.show('end'); chars(s, back);
  },
  'R3-077': () => {
    const s = new Stage('R3-077', [{ battlefield: ['Vorinclex, Monstrous Raider', 'Forest', 'Forest', 'Lab Bear'], graveyard: ['Forest', 'Lightning Bolt'], hand: ['Unnatural Restoration'] }, { battlefield: ['Lab Dragon'] }, {}, {}]);
    const bear = bf(s, 'Lab Bear'), drag = bf(s, 'Lab Dragon', 1), gf = s.t.players[0].zones.graveyard.find((i) => s.name(i) === 'Forest');
    s.setup({ type: 'counter', seat: 0, iid: bear, kind: '+1/+1', delta: 1 }); s.setup({ type: 'counter', seat: 0, iid: bear, kind: 'deathtouch', delta: 1 }); s.setup({ type: 'counter', seat: 1, iid: drag, kind: '-1/-1', delta: 1 });
    s.setup({ type: 'poison', seat: 1, delta: 3 }); s.setup({ type: 'poison', seat: 2, delta: 1 });
    s.will(/target/i, (q) => { s.note(`targets offered: ${q.among.map((i) => s.label(i)).join(', ')}`); return [gf]; }, 0);
    s.will(/proliferate/i, (q) => { s.note(`proliferate offered: ${q.among.map((i) => s.label(i)).join(', ')}`); return [bear, 'p1', drag]; }, 0);
    s.put('Unnatural Restoration', 0, {}, { pay: ['Forest', 'Forest'] }); s.settle(); s.show('resolved'); lives(s); zone(s, 'hand'); zone(s, 'graveyard'); chars(s, bear); chars(s, drag);
  },
  'R3-078': () => {
    const s = new Stage('R3-078', [{ battlefield: ['Tyvar the Bellicose', 'Priest of Titania', 'Forest'], hand: ['Bojuka Bog', 'Patchwork Banner'] }, { graveyard: ['Llanowar Elves', 'Lightning Bolt'] }]);
    const pr = bf(s, 'Priest of Titania'), ty = bf(s, 'Tyvar the Bellicose');
    order(s);
    s.will(/which player|target/i, ['p1'], 0);
    s.land('Bojuka Bog'); s.settle(); s.show('Bog'); zone(s, 'exile', 1);
    s.abilities('Priest of Titania');
    s.put('Patchwork Banner', 0, {}, { pay: ['Priest of Titania', 'Forest:G'] }); s.show('Banner cast, trigger'); s.resolveTop(); s.show('Priest trigger resolved, Banner still on the stack'); chars(s, pr);
    s.will(/creature type/i, (q) => (q.kind === 'choose_option' ? q.options.indexOf('Elf') : 'Elf'), 0);
    s.settle(); s.show('Banner resolved'); const b = bf(s, 'Patchwork Banner'); s.note(`Banner chosen: ${JSON.stringify(s.t.cards[b].chosen)}`); chars(s, pr); chars(s, ty);
    s.abilities('Patchwork Banner'); s.use(b, idx(s, b, (a) => a.isManaAbility), 0, { color: 'G' }); s.show('Banner tapped'); chars(s, pr);
    deals(s); s.attack(['Tyvar the Bellicose']); s.settle(); s.show('attack'); chars(s, ty); if (s.t.step === 'declare_attackers' || s.t.step === 'declare_blockers') adv(s, 'main2'); s.show('after combat'); lives(s); chars(s, ty);
  },
  'R3-079': () => {
    const s = new Stage('R3-079', [{ battlefield: [...n(3, 'Mountain'), ...n(3, 'Plains')], hand: ['Take the Bait'] }, { battlefield: ['Esper Sentinel', 'Lab Dragon'] }]);
    const es = bf(s, 'Esper Sentinel', 1), dr = bf(s, 'Lab Dragon', 1);
    s.setup({ type: 'counter', seat: 1, iid: es, kind: '+1/+1', delta: 1 });
    order(s);
    s.to('next_turn'); s.note(`turn ${s.t.turn}, step ${s.t.step}, active ${s.t.activeSeat}`);
    s.will(/block/i, () => [], 0, true);
    s.attack(['Esper Sentinel', 'Lab Dragon'], 0); s.show('Opp attacks');
    give(s, 0);
    s.will(/Esper Sentinel|pay \{/i, true, 0, true);
    s.put('Take the Bait', 0, {}, { pay: [...n(2, 'Mountain'), ...n(2, 'Plains')] }); s.show('Take the Bait cast, Sentinel trigger');
    s.resolveTop(); s.show('Sentinel trigger resolved'); zone(s, 'hand', 1);
    deals(s);
    const goadAsk = (ans) => (q) => { s.note(`at this question: turn ${s.t.turn}, step ${s.t.step}; You life ${s.t.players[0].life}`); s.show('the additional combat, asking for attackers'); return ans; };
    s.will(/goaded: it must attack/i, goadAsk([]), 1); s.will(/goaded: it must attack/i, goadAsk([es, dr]), 1);
    s.resolveTop(); s.show('Take the Bait resolved, both combats over'); chars(s, es); chars(s, dr); lives(s);
  },
  'R3-080': () => {
    const s = new Stage('R3-080', [{ battlefield: [...n(4, 'Plains'), ...n(3, 'Island')], hand: ['Reckoner Bankbuster', 'Unidentified Hovership'] }, { battlefield: ['Vorinclex, Monstrous Raider', 'Lab Dragon', 'Mountain', 'Mountain'], hand: ['Abrade'], library: ['Llanowar Elves', 'Forest'] }]);
    const vor = bf(s, 'Vorinclex, Monstrous Raider', 1), dr = bf(s, 'Lab Dragon', 1);
    order(s);
    s.put('Reckoner Bankbuster', 0, {}, { pay: ['Island', 'Island'] }); s.settle(); s.show('Bankbuster'); const rb = bf(s, 'Reckoner Bankbuster'); s.note(`counters ${JSON.stringify(s.t.cards[rb].counters)}`);
    s.abilities('Reckoner Bankbuster');
    s.use(rb, idx(s, rb), 0, { pay: ['Island', 'Plains'] }); s.settle(); s.show('draw ability resolved'); zone(s, 'hand');
    s.will(/target/i, (q) => { s.note(`Hovership targets offered: ${q.among.map((i) => s.label(i)).join(', ')}`); return [dr]; }, 0);
    s.put('Unidentified Hovership', 0, {}, { pay: n(3, 'Plains') }); s.settle(); s.show('Hovership'); const hv = bf(s, 'Unidentified Hovership'); zone(s, 'exile', 1);
    const pilot = s.t.players[0].zones.battlefield.find((i) => /Pilot/.test(s.name(i)));
    s.abilities('Reckoner Bankbuster');
    s.will(/crew|tap/i, () => [pilot], 0);
    s.use(rb, 3, 0); s.settle(); s.show('crewed'); chars(s, rb); chars(s, pilot);
    give(s);
    s.will(/mode|choose 1/i, /destroy/i, 1); s.will(/target/i, [hv], 1);
    s.will(/manifest|dread|look/i, (q) => { s.note(`manifest asked seat ${s.snap!.pending!.seat}: ${q.kind} ${q.text}`); const c = q.cards ?? q.among; const e = c.find((i) => s.name(i) === 'Llanowar Elves'); return q.kind === 'order_library' ? { top: [e], away: c.filter((i) => i !== e) } : q.kind === 'dig' ? { top: [e], away: c.filter((i) => i !== e) } : [e]; }, 1);
    s.put('Abrade', 1, {}, { pay: ['Mountain', 'Mountain'] }); s.resolveTop(); s.show('Abrade resolved'); s.settle(); s.show('end'); zone(s, 'graveyard', 1); zone(s, 'exile', 1); zone(s, 'graveyard');
    for (const i of s.t.players[1].zones.battlefield.filter((x) => s.t.cards[x].faceDown)) { s.note(`face down is ${s.name(i)}`); chars(s, i); }
  },
  'R3-081': () => {
    const s = new Stage('R3-081', [{ battlefield: ['Branching Evolution', ...n(3, 'Swamp'), ...n(3, 'Forest')], command: ['Skullbriar, the Walking Grave'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }]);
    const sk = s.findAny('Skullbriar, the Walking Grave', 0);
    deals(s); order(s);
    s.put(sk, 0, {}, { pay: ['Swamp', 'Forest'] }); s.settle(); s.show('Skullbriar cast'); chars(s, sk);
    s.will(/block/i, () => [], 1, true);
    s.attack(['Skullbriar, the Walking Grave']); if (s.t.step === 'declare_attackers') s.block([]); adv(s, 'main2'); s.show('after damage, trigger'); s.settle(); s.show('damage and trigger'); lives(s); chars(s, sk);
    if (s.t.step !== 'main2') adv(s, 'main2'); s.note(`step ${s.t.step}`);
    give(s);
    s.will(/target/i, [sk], 1);
    s.will(/command zone/i, true, 0, true);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.settle(); s.show('Bolt resolved'); s.note(`zone ${s.zoneOf(sk)} counters ${JSON.stringify(s.t.cards[sk].counters)}`);
    acts(s, { kind: 'hold', seat: 1, on: false }, 'lowers the hand');
    s.note(`cost now: ${s.cost(sk, 0)?.lines.join(' ')}`);
    s.put(sk, 0, {}, { pay: ['Swamp', 'Swamp', 'Forest', 'Forest'] }); s.settle(); s.show('recast'); chars(s, sk);
  },
  'R3-082': () => {
    const s = new Stage('R3-082', [{ battlefield: ['Captain Kirk, Boldly Going', 'Exploration', ...n(4, 'Island'), 'Forest', 'Forest'], hand: ['Colossal Clone Master', 'Temple of Mystery', 'Risa'] }, {}]);
    const kirk = bf(s, 'Captain Kirk, Boldly Going');
    order(s);
    s.will(/cop(y|ies)/i, (q) => (q.kind === 'may' ? true : [kirk]), 0);
    s.will(/search/i, (q) => (q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : [q.among.find((i) => s.name(i) === 'Forest')]), 0, true);
    s.put('Colossal Clone Master', 0, {}, { pay: [...n(4, 'Island'), 'Forest', 'Forest'] }); s.resolveTop(); s.show('Clone resolved: trigger'); s.settle(); s.show('copied trigger resolved'); zone(s, 'hand');
    const clone = s.t.players[0].zones.battlefield.find((i) => i !== kirk && /Kirk|Clone/.test(s.name(i))); chars(s, clone); chars(s, kirk);
    s.will(/scry/i, (q) => (q.kind === 'order_library' ? { top: q.cards, away: [] } : true), 0);
    s.land('Temple of Mystery'); s.show('Temple played'); s.settle(); s.show('scry done'); chars(s, clone);
    s.land('Risa'); s.show('Risa played'); s.settle(); s.show('end'); lives(s); chars(s, clone); chars(s, kirk);
  },
  'R3-083': () => {
    const s = new Stage('R3-083', [{ battlefield: ['Exalted Sunborn', 'Mondrak, Glory Dominus', 'Swamp', 'Swamp', 'Plains', 'Plains'], hand: ['Tombstone Stairwell'], graveyard: ['Llanowar Elves', 'Baleful Strix'] }, { graveyard: ['Elvish Mystic', 'Lightning Bolt'] }, { graveyard: ['Lightning Bolt'] }, { graveyard: ['Elvish Mystic', 'Priest of Titania', 'Solemn Simulacrum'] }]);
    order(s);
    s.put('Tombstone Stairwell', 0, {}, { pay: ['Swamp', 'Swamp', 'Plains', 'Plains'] }); s.settle(); s.show('Stairwell resolved');
    s.will(/attack/i, () => [], 0, true);
    s.act({ kind: 'advance', seat: 0, until: 'end' }, 'goes to the end step'); s.replies(); s.show('Your end step'); s.settle();
    for (let i = 0; i < 6 && !(s.t.activeSeat === 1); i++) { s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'next_turn' }, 'goes to the next turn'); s.replies(); }
    s.show("Opp's upkeep"); const st = bf(s, 'Tombstone Stairwell'); s.note(`Stairwell counters ${JSON.stringify(s.t.cards[st].counters)}`);
    s.resolveTop(); s.show('upkeep trigger resolved'); s.settle();
    for (const p of s.t.players) s.note(`${p.name} controls ${p.zones.battlefield.filter((i) => /Tombspawn/.test(s.name(i))).length} Tombspawn (by owner list); controllers ${[...new Set(p.zones.battlefield.filter((i) => /Tombspawn/.test(s.name(i))).map((i) => s.t.players[s.t.cards[i].controller].name))].join(',')}`);
    const tk = s.t.players[0].zones.battlefield.find((i) => /Tombspawn/.test(s.name(i))); if (tk) chars(s, tk);
    s.note(`Stairwell counters ${JSON.stringify(s.t.cards[st].counters)}`);
    s.act({ kind: 'advance', seat: 1, until: 'end' }, 'goes to the end step'); s.replies(); s.show('Opp end step'); s.resolveTop(); s.show('end step trigger resolved'); s.settle(); s.show('end');
  },
});
