// @ts-nocheck
// a transcript script, run with tsx
import { Stage, play } from '../stage';
import { altCosts } from '../../../engine/altCosts';
import { parseCost } from '../../../engine/mana';
import { autoPayment } from '../../../engine/manaSources';

const n = (k: number, c: string) => Array(k).fill(c) as string[];
const lives = (s: Stage) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}`).join(', ')}`);
const bf = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.find((i) => s.name(i) === name || s.name(i).split(' // ').includes(name));
const perms = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.filter((i) => s.name(i) === name);
const zone = (s: Stage, z: string, seat = 0) => s.note(`${s.t.players[seat].name} ${z}: ${s.t.players[seat].zones[z].map((i) => `${s.name(i)}${s.t.cards[i].faceDown ? ' (face down)' : ''}${Object.entries(s.t.cards[i].counters).filter(([, v]) => v).map(([k, v]) => ` ${k}×${v}`).join('')}`).join(', ') || 'empty'}`);
const chars = (s: Stage, iid: string) => { if (!iid) { s.note('(not there)'); return; } const c = s.chars(iid); const k = s.t.cards[iid]; s.note(`${s.name(iid)}: ${JSON.stringify(c)} counters ${JSON.stringify(k.counters)} damage ${k.damage ?? s.snap?.overlay?.damage?.[iid] ?? 0} tapped ${!!k.tapped} controller ${s.t.players[k.controller].name}`); };
const all = (s: Stage, seat = 0) => { for (const i of s.t.players[seat].zones.battlefield.filter((x) => !/^(Mountain|Forest|Plains|Island|Swamp)$/.test(s.name(x)))) chars(s, i); };
const idx = (s: Stage, iid: string, f: (a: any) => boolean = (a) => a.kind === 'activated' && !a.isManaAbility, face = 0) => s.behaviourOf(s.t.cards[iid].copyOf ?? s.t.cards[iid].defId).faces[face].abilities.findIndex(f);
const kw = (s: Stage, iid: string, word: string) => idx(s, iid, (a) => a.kind === 'activated' && a.keyword === word);
const order = (s: Stage, ...res: RegExp[]) => s.will(/order your/i, (q: any) => { const rank = (l: string) => { const k = res.findIndex((r) => r.test(l)); return k < 0 ? res.length : k; }; return [...q.items].sort((a: any, b: any) => rank(a.label) - rank(b.label)).map((i: any) => i.id); }, undefined, true);
const deals = (s: Stage) => s.will(/^Combat damage/, 'Deal combat damage', undefined, true);
const pick = (s: Stage, ...names: string[]) => (q) => { s.note(`offered to ${s.t.players[s.snap!.pending!.seat].name}: ${(q.among ?? []).map((i) => `${s.label(i)}`).join(', ')}`); const used = new Set(); return names.map((nm) => { const g = q.among.find((i) => !used.has(i) && s.label(i) === nm); used.add(g); if (!g) s.note(`SCRIPT-NOTE: ${nm} not offered`); return g; }).filter(Boolean); };
const adv = (s: Stage, until: string, more: any = {}) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until, ...more }, `goes to ${until}`); s.replies(); return s; };
const acts = (s: Stage, a: any, label: string) => { const ok = s.act(a, label); if (ok) s.replies(); return ok; };
const dmg = (s: Stage) => { if (s.t.step === 'declare_attackers') s.block([]); if (['declare_attackers', 'declare_blockers'].includes(s.t.step!)) adv(s, 'main2'); };
const noAttack = (s: Stage) => { s.will(/attack .*which creatures|attack with which/i, () => [], undefined, true); };
const noBlock = (s: Stage, seat: number) => s.will(/block/i, () => [], seat, true);
const alts = (s: Stage, name: string, seat = 0) => { const iid = s.findAny(name, seat); s.note(`alternative costs offered for ${name} (in ${s.zoneOf(iid)}): ${altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, seat, iid).map((a) => a.label).join(' | ') || 'none'}`); };
const goTurn = (s: Stage, k: number) => { for (let i = 0; i < 4 && s.t.turn < k; i++) s.to('next_turn'); s.note(`now turn ${s.t.turn}, ${s.t.players[s.t.activeSeat].name}, ${s.t.step}`); };
const main2 = (s: Stage) => { if (s.t.step !== 'main2') adv(s, 'main2'); };
const hold = (s: Stage, seat = 1) => s.act({ kind: 'hold', seat, mode: 'all' }, 'raises a hand (hold all)');
const lower = (s: Stage, seat = 1) => s.act({ kind: 'hold', seat, on: false }, 'lowers the hand');
const give = (s: Stage, seat = 1) => { hold(s, seat); if (s.snap?.stack.priority !== seat) s.pass(); s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`); };
const nextTurn = (s: Stage) => { s.to('next_turn'); s.note(`now turn ${s.t.turn}, ${s.t.players[s.t.activeSeat].name}, ${s.t.step}`); };
const tg = (s: Stage, ...list: any[]) => { for (const t of list) s.will(/target/i, Array.isArray(t) ? t : [t], undefined); return s; };
const src = (s: Stage, ...ids: string[]) => ({ sources: ids.map((iid) => ({ iid, index: 0 })) });
const canMake = (s: Stage, iid: string, sym: string, seat = 0) => { const got = autoPayment({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, seat, parseCost(sym), {}, { exclude: s.t.players[seat].zones.battlefield.filter((x) => x !== iid) }); s.note(`pay sheet: could ${s.name(iid)} ${iid} alone pay ${sym}? ${got?.length ? 'yes' : 'no'}`); };
const tapFor = (s: Stage, iid: string, sym: string, color?: string, seat = 0) => { const got = autoPayment({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, seat, parseCost(sym), {}, { exclude: s.t.players[seat].zones.battlefield.filter((x) => x !== iid) }); const idxm = got?.[0]?.index ?? 0; s.note(`pay sheet for ${sym} from ${s.name(iid)}: ${got?.length ? `ability index ${idxm}` : 'offers nothing'}`); return acts(s, { kind: 'activate', seat, iid, index: idxm, ...(color ? { color } : {}), pay: { sources: [] } }, `taps ${s.name(iid)} for mana (${sym})`); };
const fromPool = (s: Stage, name: string, seat = 0, info: any = {}, from?: string) => { const iid = s.findAny(name, seat, from as any); const ok = acts(s, { kind: 'cast', seat, iid, info, pay: { sources: [] } }, `casts ${name} with the floating mana only`); return ok; };
const pool = (s: Stage) => s.note(`floating mana: ${JSON.stringify(s.snap?.pool ?? {})} with conditions: ${JSON.stringify(s.snap?.tied ?? {})}`);
const zoneN = (s: Stage, seat = 0) => s.note(`${s.t.players[seat].name} hand ${s.t.players[seat].zones.hand.length}, library ${s.t.players[seat].zones.library.length}`);
const basicRe = /^(Mountain|Forest|Plains|Island|Swamp)$/;
const where = (s: Stage, iid: string, label = '') => s.note(`${label || s.name(iid)} is in ${s.zoneOf(iid)}`);
const src0 = (s: Stage, name: string) => s.name(name);
const step = (s: Stage) => s.note(`turn ${s.t.turn}, ${s.t.players[s.t.activeSeat].name}, step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`);
const lib = (s: Stage, seat = 0, k = 4) => s.note(`${s.t.players[seat].name} library top ${k}: ${s.t.players[seat].zones.library.slice(0, k).map((i) => s.name(i)).join(', ')} (${s.t.players[seat].zones.library.length} cards)`);
const tryCast = (s: Stage, name: string, seat = 0, how: any = {}) => { const iid = s.findAny(name, seat); alts(s, name, seat); s.act({ kind: 'cast', seat, iid, info: how, pay: { self: true } }, `tries to cast ${name} ${JSON.stringify(how)}`); if (s.snap?.pending) { s.act({ kind: 'cancel', seat: s.snap.pending.seat }, 'cancels'); } };

play({
  'R4-111': () => {
    const s = new Stage('R4-111', [{ battlefield: ['Sterling Grove', ...n(3, 'Forest'), ...n(3, 'Island'), 'Plains'], hand: ['Overlord of the Hauntwoods', 'Mirrormade'], library: ['Forest', 'Forest', 'Forest', 'Exploration', 'Forest'] }, {}]);
    order(s); noAttack(s);
    alts(s, 'Overlord of the Hauntwoods');
    s.put('Overlord of the Hauntwoods', 0, { alt: 'impending' }, { pay: n(3, 'Forest') }); s.show('Overlord cast'); s.resolveTop(); s.show('Overlord resolved'); s.settle(); s.show('enters trigger resolved');
    const orig = bf(s, 'Overlord of the Hauntwoods'); chars(s, orig);
    s.will(/copy/i, pick(s, 'Overlord of the Hauntwoods'));
    s.put('Mirrormade', 0, {}, { pay: n(3, 'Island') }); s.show('Mirrormade cast'); s.resolveTop(); s.show('Mirrormade resolved'); s.settle(); s.show('copy trigger resolved');
    const both = s.t.players[0].zones.battlefield.filter((i) => !basicRe.test(s.name(i)));
    for (const i of both) chars(s, i);
    const grove = bf(s, 'Sterling Grove');
    s.will(/search/i, ['Exploration']);
    s.use(grove, idx(s, grove), 0, { pay: ['Plains'] }); s.show('Grove activated (ability on the stack)'); where(s, grove, 'Sterling Grove');
    for (const i of s.t.players[0].zones.battlefield.filter((i) => !basicRe.test(s.name(i)))) chars(s, i);
    s.settle(); s.show('search resolved'); lib(s);
    adv(s, 'end'); step(s); s.show('end step, trigger on the stack'); s.settle(); s.show('end step triggers resolved');
    for (const i of s.t.players[0].zones.battlefield.filter((i) => !basicRe.test(s.name(i)))) chars(s, i);
  },
  'R4-112': () => {
    const s = new Stage('R4-112', [{ battlefield: ['Swiftfoot Boots', ...n(6, 'Mountain')], hand: ['Misty Knight, Hero for Hire', 'Faithless Looting', 'Island', 'Plains'] }, { battlefield: ['Swamp', 'Forest'], hand: ['Abrupt Decay'] }]);
    order(s);
    s.put('Misty Knight, Hero for Hire', 0, {}, { pay: n(2, 'Mountain') }); s.settle();
    const misty = bf(s, 'Misty Knight, Hero for Hire'), boots = bf(s, 'Swiftfoot Boots');
    s.will(/discard/i, ['Island', 'Plains']);
    s.put('Faithless Looting', 0, {}, { pay: ['Mountain'] }); s.settle(); s.show('Looting'); zone(s, 'hand'); zone(s, 'graveyard');
    tg(s, [misty]);
    s.use(boots, kw(s, boots, 'equip') >= 0 ? kw(s, boots, 'equip') : idx(s, boots), 0, { pay: ['Mountain'] }); s.settle(); s.show('equipped'); chars(s, misty);
    s.will(/discard/i, ['Forest']);
    s.use(misty, idx(s, misty), 0, { pay: n(2, 'Mountain') }); s.show('Misty ability on the stack'); zone(s, 'hand'); chars(s, misty);
    s.pass(); step(s);
    s.will(/target/i, pick(s, 'Swiftfoot Boots'), 1);
    s.put('Abrupt Decay', 1, {}, { pay: ['Swamp', 'Forest'] }); s.show('Decay cast');
    s.resolveTop(); s.show('Decay resolved'); chars(s, misty); zone(s, 'graveyard');
    s.settle(); s.show('Misty ability resolved'); zone(s, 'hand'); zone(s, 'graveyard'); chars(s, misty);
  },
  'R4-113': () => {
    const s = new Stage('R4-113', [{ battlefield: ['Tannuk, Steadfast Second', ...n(5, 'Mountain')], hand: ['Terror of Mount Velus', 'Sabotender'] }, {}]);
    order(s); noBlock(s, 1); deals(s);
    alts(s, 'Terror of Mount Velus');
    s.put('Terror of Mount Velus', 0, { alt: 'warp' }, { pay: n(3, 'Mountain') }); s.show('Terror cast'); s.resolveTop(); s.show('Terror resolved'); s.settle(); s.show('enters trigger resolved');
    s.put('Sabotender', 0, {}, { pay: n(2, 'Mountain') }); s.settle(); s.show('Sabotender');
    const tan = bf(s, 'Tannuk, Steadfast Second'), ter = bf(s, 'Terror of Mount Velus'), sab = bf(s, 'Sabotender');
    for (const i of [tan, ter, sab]) chars(s, i);
    s.attack([tan, ter, sab]); s.show('attack'); lives(s);
    step(s); adv(s, 'end'); step(s); s.show('end step, warp trigger on the stack'); s.pass(); hold(s, 0); s.pass(); step(s); s.show('end step triggers resolved'); where(s, ter, 'Terror');
    tryCast(s, 'Terror of Mount Velus', 0, { alt: 'warp' }); tryCast(s, 'Terror of Mount Velus'); lower(s, 0); s.settle();
    nextTurn(s); nextTurn(s); alts(s, 'Terror of Mount Velus'); s.note(`cost line: ${s.cost(ter, 0)?.lines.join(' ')}`); where(s, ter, 'Terror');
  },
  'R4-114': () => {
    const s = new Stage('R4-114', [{ battlefield: ['The Legend of Kyoshi // Avatar Kyoshi', 'Exploration', ...n(4, 'Forest')], hand: ['Earthbender Ascension', 'Forest', 'Forest', 'Swiftfoot Boots', 'Sword of the Animist'] }, { battlefield: ['Lab Bear'] }]);
    const saga = s.t.players[0].zones.battlefield[0];
    s.setup({ type: 'counter', seat: 0, iid: saga, kind: 'lore', delta: 1 });
    order(s); s.will(/block with which/i, ['Lab Bear'], 1);
    const f = perms(s, 'Forest'), A = f[0]; s.note(`A = ${A}; other forests ${f.slice(1).join(', ')}`);
    const sagaState = () => s.note(`Saga: zone ${s.zoneOf(saga)}, lore ${s.t.cards[saga].counters.lore}, face ${s.t.cards[saga].faceIndex ?? 0}; Ascension quest ${s.t.cards[bf(s, 'Earthbender Ascension')]?.counters.quest ?? '-'}`);
    const lands = () => { chars(s, A); for (const i of perms(s, 'Forest').filter((x) => x !== A && Object.values(s.t.cards[x].counters).some(Boolean))) chars(s, i); };
    tg(s, [A]); s.will(/search/i, (q) => [q.among[0]]);
    s.act({ kind: 'cast', seat: 0, iid: s.findAny('Earthbender Ascension', 0), pay: src(s, ...f.slice(1)) }, 'casts Earthbender Ascension, tapping the three Forests other than A'); s.replies(); 
    s.note(`A tapped after casting: ${!!s.t.cards[A].tapped}`);
    s.resolveTop(); s.show('Ascension resolved'); s.settle(); s.show('enters trigger and followers'); lands(); sagaState();
    s.land('Forest'); s.settle(); s.show('first hand Forest'); sagaState();
    s.land('Forest'); s.settle(); s.show('second hand Forest'); lands(); sagaState();
    nextTurn(s); sagaState();
    s.will(/earthbend 3/i, (q) => { s.note(`chapter II target offered: ${q.among.map((i) => s.label(i) + (i === A ? '(A)' : '')).join(', ')}`); return [A]; });
    nextTurn(s); step(s); sagaState(); s.show('your turn 5'); zone(s, 'hand'); lands();
    s.settle(); s.show('chapter II resolved'); lands(); canMake(s, A, '{G}'); canMake(s, A, '{U}'); sagaState(); zone(s, 'hand');
    s.will(/target/i, (q) => { s.note(`reflexive target offered: ${q.among.map((i) => s.label(i) + (i === A ? '(A)' : '')).join(', ')}`); return [A]; });
    s.land('Forest'); s.show('turn-5 Forest, triggers'); s.settle(); s.show('landfall resolved'); lands(); sagaState();
    s.note(`A abilities/mana: ${JSON.stringify(s.chars(A))}`);
    s.will(/divide/i, (q) => { s.show(`before damage (step ${s.t.step})`); chars(s, A); return q.parts.map((p) => (/Bear/.test(p.label) ? 2 : q.total - 2)); }, 0, true);
    s.attack([A]); s.settle(); step(s); s.show('after combat'); lives(s); lands(); sagaState(); zone(s, 'graveyard', 1);
  },
  'R4-115': () => {
    const s = new Stage('R4-115', [{ battlefield: ['Embodiment of Fury', ...n(3, 'Forest'), ...n(2, 'Mountain')], hand: ['Toph, Greatest Earthbender', 'Forest'] }, { battlefield: ['Lab Bear'] }]);
    order(s); s.will(/block with which/i, ['Lab Bear'], 1);
    const f = perms(s, 'Forest'), A = f[0]; s.note(`A = ${A}`);
    tg(s, [A]);
    s.act({ kind: 'cast', seat: 0, iid: s.findAny('Toph, Greatest Earthbender', 0), pay: src(s, ...perms(s, 'Mountain'), f[1], f[2]) }, 'casts Toph, tapping the two Mountains and the two Forests other than A'); s.replies(); s.note(`A tapped by the payment: ${!!s.t.cards[A].tapped}`);
    s.resolveTop(); s.show('Toph resolved'); s.settle(); s.show('earthbend resolved'); chars(s, A);
    s.will(/target/i, [A]); s.will(/become|3\/3|may/i, true);
    s.land('Forest'); s.show('Forest played, Embodiment trigger'); s.settle(); s.show('Embodiment resolved'); chars(s, A); canMake(s, A, '{G}');
    const emb = bf(s, 'Embodiment of Fury'), toph = bf(s, 'Toph, Greatest Earthbender'); chars(s, emb); chars(s, toph);
    const div = [[2, 5], [0, 7]]; let k = 0;
    deals(s); s.will(/divide/i, (q) => { const [b] = div[k++] ?? [0]; s.show(`before damage assignment (step ${s.t.step})`); chars(s, A); lives(s); return q.parts.map((p) => (/Bear/.test(p.label) ? b : q.total - (q.parts.length > 1 ? b : 0))); }, 0, true);
    s.attack([A]); s.settle(); step(s); lives(s);
    s.show('after combat'); chars(s, A); zone(s, 'graveyard', 1);
    nextTurn(s); s.show("Opp's turn 4"); chars(s, A); where(s, A, 'A');
  },
  'R4-116': () => {
    const s = new Stage('R4-116', [{ battlefield: ['Skullbriar, the Walking Grave', ...n(2, 'Mountain'), ...n(2, 'Plains'), ...n(2, 'Forest')], hand: ['Annie Joins Up', 'Boros Charm'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }]);
    order(s); noBlock(s, 1);
    const sk = bf(s, 'Skullbriar, the Walking Grave'), dr = bf(s, 'Lab Dragon', 1);
    s.will(/target/i, (q) => { s.note(`Annie target offered: ${q.among.map((i) => s.label(i)).join(', ')}`); return [dr]; });
    s.put('Annie Joins Up', 0, {}, { pay: ['Mountain', 'Plains', 'Forest', 'Forest'] }); s.resolveTop(); s.show('Annie resolved, trigger'); s.settle(); s.show('trigger resolved'); zone(s, 'graveyard', 1);
    s.attack([sk]); s.show('attack'); s.block([]); s.show(`declare blockers (step ${s.t.step})`); step(s);
    s.will(/mode|choose/i, /double strike/i); s.will(/target/i, (q) => { s.note(`Charm target offered: ${q.among.map((i) => s.label(i)).join(', ')}`); return [sk]; });
    s.put('Boros Charm', 0, {}, { pay: ['Mountain', 'Plains'] }); s.show('Charm cast'); s.resolveTop(); s.show('Charm resolved'); chars(s, sk); lives(s);
    for (let j = 0; j < 10 && s.t.step !== 'main2'; j++) { if (s.snap?.stack.priority != null) { if (s.snap.stack.items.length) { s.resolveTop(); s.show('a trigger resolved'); } else s.pass(); } else adv(s, 'main2'); step(s); lives(s); chars(s, sk); }
    s.show('after combat'); chars(s, sk);
  },
  'R4-117': () => {
    const s = new Stage('R4-117', [{ battlefield: ['Faeburrow Elder', ...n(2, 'Forest')], hand: ['Pond Prophet', 'Errant and Giada'] }, { battlefield: ['Swamp', 'Forest'], hand: ['Abrupt Decay'] }]);
    order(s);
    const el = bf(s, 'Faeburrow Elder'); chars(s, el);
    s.put('Pond Prophet', 0, {}, { pay: ['Forest', 'Forest'] }); s.show('Pond Prophet cast'); s.resolveTop(); s.show('Prophet resolved'); s.settle(); s.show('draw'); zone(s, 'hand');
    const pp = bf(s, 'Pond Prophet'); chars(s, pp); chars(s, el);
    s.abilities('Faeburrow Elder');
    s.use(el, idx(s, el, (a) => a.kind === 'activated'), 0); s.show('Elder tapped for mana');
    const eg = s.findAny('Errant and Giada', 0);
    s.act({ kind: 'cast', seat: 0, iid: eg, pay: { sources: [] } }, 'casts Errant and Giada from the floating mana'); s.replies(); s.show('Errant and Giada on the stack'); chars(s, el);
    s.pass(); step(s);
    tg(s, [pp]);
    s.put('Abrupt Decay', 1, {}, { pay: ['Swamp', 'Forest'] }); s.show('Decay cast'); s.resolveTop(); s.show('Decay resolved'); chars(s, el);
    s.settle(); s.show('Errant and Giada resolved'); chars(s, el); const e2 = bf(s, 'Errant and Giada'); chars(s, e2);
  },
  'R4-119': () => {
    const s = new Stage('R4-119', [{ battlefield: ['Ultima, Origin of Oblivion', 'Ojer Axonil, Deepest Might // Temple of Power', ...n(4, 'Mountain'), 'Plains'], hand: ['Boros Charm', 'Swiftfoot Boots'] }, {}]);
    const tp = s.t.players[0].zones.battlefield[1];
    s.setup({ type: 'transform', seat: 0, iid: tp });
    order(s); noBlock(s, 1); deals(s);
    s.note(`face ${s.t.cards[tp].faceIndex}`); chars(s, tp);
    s.will(/choose 1 for Boros/i, /4 damage/i); s.will(/target/i, ['p1']);
    s.put('Boros Charm', 0, {}, { pay: ['Mountain', 'Plains'] }); s.settle(); s.show('Charm resolved'); lives(s);
    s.will(/blight|target/i, (q) => { s.note(`Ultima target offered: ${q.among.map((i) => s.label(i)).join(', ')}`); return [tp]; });
    s.attack([bf(s, 'Ultima, Origin of Oblivion')]); s.show('attack, trigger'); s.settle(); s.show('blight trigger resolved'); chars(s, tp); s.note(`counters ${JSON.stringify(s.t.cards[tp].counters)}`);
    dmg(s); s.settle(); main2(s); step(s); lives(s); s.show('main phase 2');
    s.note("abilities printed on Temple of Power's face, by index:"); (s.behaviourOf(s.t.cards[tp].defId).faces[1].abilities).forEach((a, i) => s.note(`face 1 ability ${i}: ${JSON.stringify(a).slice(0, 220)}`));
    canMake(s, tp, '{R}'); canMake(s, tp, '{C}'); s.note(`pay sheet: {C}{C} from the Temple alone: ${autoPayment({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 0, parseCost('{2}'), {}, { exclude: s.t.players[0].zones.battlefield.filter((x) => x !== tp) }) ? 'yes' : 'no'}`);
    const ti = s.behaviourOf(s.t.cards[tp].defId).faces[1].abilities.findIndex((a) => a.kind === 'activated' && !a.isManaAbility);
    const before = s.t.cards[tp].faceIndex;
    s.use(tp, ti, 0, { face: 1, pay: n(3, 'Mountain') }); s.note(`Temple face index now ${s.t.cards[tp].faceIndex} (was ${before}), tapped ${!!s.t.cards[tp].tapped}`);
    tapFor(s, tp, '{C}'); pool(s); s.show('Temple tapped');
    fromPool(s, 'Swiftfoot Boots'); s.show('Boots cast'); s.settle(); s.show('Boots resolved'); pool(s);
  },
  'R4-120': () => {
    const s = new Stage('R4-120', [{ battlefield: ['Lab Dragon', ...n(2, 'Forest'), 'Swamp'], hand: ['Arboreal Grazer', 'Abrupt Decay', 'Forest', 'Forest'] }, { battlefield: ['Arboreal Grazer'] }]);
    order(s); deals(s);
    const f0 = perms(s, 'Forest'), drg = bf(s, 'Lab Dragon'), og = bf(s, 'Arboreal Grazer', 1);
    s.will(/land|battlefield|put/i, (q) => { s.note(`Grazer question: ${q.kind} ${q.text}`); return q.kind === 'may' ? true : [q.among[0]]; }, 0, true);
    s.put('Arboreal Grazer', 0, {}, { pay: ['Forest'] }); s.settle(); s.show('Grazer and trigger');
    s.rules = []; order(s); deals(s); // the Grazer's answers must not answer the Decay's target question ("nonland")
    for (const i of perms(s, 'Forest')) s.note(`Forest ${i} tapped ${!!s.t.cards[i].tapped}`);
    s.land('Forest'); s.settle(); s.show('second Forest played'); for (const i of perms(s, 'Forest')) s.note(`Forest ${i} tapped ${!!s.t.cards[i].tapped}`);
    s.attack([drg]); s.show(`attack (step ${s.t.step})`);
    s.block([['Arboreal Grazer', drg]]); s.show(`after block (step ${s.t.step})`); step(s);
    s.will(/target/i, (q) => { s.note(`Decay targets offered: ${q.among.map((i) => `${s.label(i)}(${s.t.players[s.t.cards[i].controller].name})`).join(', ')}`); return [og]; });
    const orig = f0.find((i) => !!s.t.cards[i]); 
    const unt = f0[f0.length - 1];
    s.note(`original Forests: ${f0.join(', ')} tapped ${f0.map((i) => !!s.t.cards[i].tapped).join(', ')}`);
    const sw = bf(s, 'Swamp'); const of = f0.find((i) => !s.t.cards[i].tapped);
    acts(s, { kind: 'cast', seat: 0, iid: s.findAny('Abrupt Decay', 0), pay: src(s, of, sw) }, 'casts Abrupt Decay with the untapped original Forest and the Swamp'); s.show('Decay cast'); s.resolveTop(); s.show('Decay resolved');
    dmg(s); s.settle(); s.show('after combat'); lives(s); chars(s, drg); zone(s, 'graveyard', 1);
  },
  'R4-121': () => {
    const s = new Stage('R4-121', [{ battlefield: ['Nelly Borca, Impulsive Accuser', 'Sword of the Animist', ...n(2, 'Mountain')] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }]);
    const nel = bf(s, 'Nelly Borca, Impulsive Accuser'), sw = bf(s, 'Sword of the Animist'), dr = bf(s, 'Lab Dragon', 1), br = bf(s, 'Lab Bear', 1);
    tg(s, [nel]);
    s.use(sw, kw(s, sw, 'equip') >= 0 ? kw(s, sw, 'equip') : idx(s, sw), 0, { pay: n(2, 'Mountain') }); s.settle(); s.show('equipped'); chars(s, nel);
    s.will(/order your/i, (q) => { s.note(`order question items: ${q.items.map((i) => i.label).join(' || ')}`); return [...q.items].sort((a, b) => (/Sword/i.test(a.label) ? 0 : 1) - (/Sword/i.test(b.label) ? 0 : 1)).map((i) => i.id); });
    s.will(/target/i, (q) => { s.note(`Nelly target offered: ${q.among.map((i) => s.label(i)).join(', ')}`); return [dr]; });
    s.will(/search/i, (q) => { s.note(`search question: ${q.kind} ${q.text}`); return q.kind === 'may' ? true : [q.among[0]]; }, 0, true);
    s.will(/block with/i, (q) => { s.note(`block question to Opp: among ${q.among.map((i) => s.label(i)).join(', ')}; greyed ${JSON.stringify(Object.fromEntries(Object.entries(q.left ?? {}).map(([i, w]) => [s.label(i), w])))}`); return []; }, 1);
    s.attack([nel]); s.show('attack, triggers on the stack'); s.resolveTop(); s.show('first trigger resolved'); chars(s, dr); chars(s, br); s.resolveTop(); s.show('second trigger resolved');
    for (const i of perms(s, 'Forest')) s.note(`Forest ${i} tapped ${!!s.t.cards[i].tapped}`); chars(s, nel);
    dmg(s); s.settle(); s.show('after damage'); lives(s); chars(s, nel);
    nextTurn(s); step(s); s.show("Opp's turn"); chars(s, dr);
    s.note('first trying a declaration without the Dragon');
    s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [{ iid: br, defender: 0 }] }, 'tries to attack with Lab Bear only'); step(s);
    s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [] }, 'tries to declare no attackers'); step(s);
    if (s.snap?.pending) s.note(`pending: ${s.snap.pending.text}`);
    if (s.snap?.pending) s.reply([]); zoneN(s, 0); zoneN(s, 1); s.will(/attack You with which/i, ['Lab Dragon']); if (s.snap?.pending) s.replies(); s.show(`Dragon attacks (step ${s.t.step})`); s.settle(); s.show('after damage'); lives(s); zoneN(s, 0); zoneN(s, 1);
  },
  'R4-122': () => {
    const s = new Stage('R4-122', [{ battlefield: ['Lab Bear', ...n(7, 'Forest')], hand: ['Duskshell Crawler'], graveyard: ['Scavenged Brawler'] }, { battlefield: ['Arboreal Grazer', 'Swamp', 'Forest'], hand: ['Abrupt Decay'] }]);
    order(s); deals(s);
    const br = bf(s, 'Lab Bear'), gz = bf(s, 'Arboreal Grazer', 1);
    tg(s, [br]);
    s.put('Duskshell Crawler', 0, {}, { pay: n(2, 'Forest') }); s.settle(); s.show('Crawler and trigger'); chars(s, br);
    const cr = bf(s, 'Duskshell Crawler'); chars(s, cr);
    const sb = s.findAny('Scavenged Brawler', 0, 'graveyard');
    tg(s, [br]);
    s.use(sb, idx(s, sb), 0, { zone: 'graveyard', pay: n(5, 'Forest') }); s.show('Brawler activated'); where(s, sb, 'Scavenged Brawler'); s.settle(); s.show('resolved'); chars(s, br);
    s.attack([br]); s.show(`attack (step ${s.t.step})`); chars(s, br);
    s.will(/divide/i, (q) => { s.show(`before damage (step ${s.t.step})`); chars(s, br); return q.parts.map((p) => (/Grazer/.test(p.label) ? 3 : q.total - 3)); }, 0, true);
    s.block([['Arboreal Grazer', br]]); s.show(`after block (step ${s.t.step})`); step(s);
    s.will(/target/i, (q) => { s.note(`Decay targets offered: ${q.among.map((i) => s.label(i)).join(', ')}`); return [cr]; }, 1);
    s.put('Abrupt Decay', 1, {}, { pay: ['Swamp', 'Forest'] }); s.resolveTop(); s.show('Decay resolved'); chars(s, br);
    dmg(s); s.settle(); s.show('after combat'); lives(s); zone(s, 'graveyard', 1); chars(s, br);
  },
  'R4-123': () => {
    const s = new Stage('R4-123', [{ battlefield: ['Yedora, Grave Gardener', 'Sabotender', 'Lab Bear', 'Forest'], hand: ['Enter the Unknown', 'Forest'], library: ['Forest'] }, { battlefield: ['Lab Dragon'] }]);
    order(s);
    const br = bf(s, 'Lab Bear'), sab = bf(s, 'Sabotender'), dr = bf(s, 'Lab Dragon', 1), yed = bf(s, 'Yedora, Grave Gardener');
    tg(s, [br]);
    s.will(/additional land/i, true);
    s.put('Enter the Unknown', 0, {}, { pay: ['Forest'] }); s.settle(); s.show('Enter the Unknown'); zone(s, 'hand'); chars(s, br);
    s.land('Forest'); s.settle(); lives(s); s.show('first land'); s.land('Forest'); s.settle(); lives(s); s.show('second land');
    s.will(/return|face down|Yedora/i, (q) => { s.note(`Yedora question to ${s.t.players[s.snap!.pending!.seat].name}: ${q.kind} ${q.text}`); return q.kind === 'may' ? true : [q.among[0]]; });
    s.will(/block with/i, ['Lab Dragon'], 1); s.will(/which attacker|block which/i, ['Lab Bear'], 1);
    deals(s); s.attack([sab, br]); s.show(`after attack and blocks (step ${s.t.step})`);
    s.settle(); s.show('after combat and triggers'); lives(s); where(s, br, 'the Lab Bear card'); chars(s, br); s.note(`face down ${!!s.t.cards[br].faceDown}`); zone(s, 'graveyard');
    main2(s); step(s); canMake(s, br, '{G}'); tapFor(s, br, '{G}'); pool(s); s.show('tapped for mana'); chars(s, br);
  },
  'R4-124': () => {
    const s = new Stage('R4-124', [{ battlefield: ['Olivia, Opulent Outlaw', ...n(4, 'Mountain'), ...n(4, 'Swamp')], hand: ['Smaug, Wicked Worm', 'Phoenix Chick'] }, { battlefield: ['Swiftfoot Boots', 'Sword of the Animist', 'Lab Relic'] }]);
    order(s); noBlock(s, 1); deals(s);
    const ol = bf(s, 'Olivia, Opulent Outlaw');
    const tres = () => { for (const i of s.t.players[0].zones.battlefield.filter((x) => s.name(x) === 'Treasure')) s.note(`Treasure ${i} tapped ${!!s.t.cards[i].tapped}`); };
    zoneN(s);
    s.put('Smaug, Wicked Worm', 0, {}, { pay: [...n(2, 'Mountain'), ...n(3, 'Swamp')] }); s.settle(); s.show('Smaug and trigger'); tres(); zoneN(s); const sm = bf(s, 'Smaug, Wicked Worm'); chars(s, sm);
    s.attack([ol]); s.show(`attack (step ${s.t.step})`); dmg(s); s.settle(); s.show('after damage and trigger'); lives(s); tres();
    main2(s); step(s); s.abilities('Olivia, Opulent Outlaw');
    const ai = s.behaviourOf(s.t.cards[ol].defId).faces[0].abilities.map((a, i) => ({ a, i })).filter(({ a }) => a.kind === 'activated').at(-1).i;
    s.will(/sacrifice/i, (q) => { s.note(`sacrifice offered: ${q.among.map((i) => `${s.label(i)} ${i}${s.t.cards[i].tapped ? ' (tapped)' : ''}`).join(', ')}`); return q.among.filter((i) => s.t.cards[i].tapped).slice(0, 2); }, 0, true);
    const lands = s.t.players[0].zones.battlefield.filter((x) => basicRe.test(s.name(x)) && !s.t.cards[x].tapped); s.note(`untapped lands: ${lands.map((i) => s.name(i)).join(', ')}`);
    s.use(ol, ai, 0, { pay: lands.map((i) => s.name(i)) }); s.show('Olivia ability on the stack'); tres(); s.settle(); s.show('ability resolved'); chars(s, ol); chars(s, sm); tres(); zoneN(s); lives(s);
    s.put('Phoenix Chick', 0, {}, { pay: ['Treasure:R'] }); s.show('Chick cast'); tres(); s.resolveTop(); s.show('Smaug trigger resolved'); zoneN(s); lives(s); s.settle(); s.show('Chick resolved'); tres(); zoneN(s); lives(s);
  },
  'R4-125': () => {
    // (Rewritten 2026-12-28: the script leaned on the "Deal combat damage" button, which the game no longer has, to stop here. You hold every priority, so the table stands in the blocks before the damage.)
    const s = new Stage('R4-125', [{ battlefield: ['Toph, Earthbending Master', 'Exploration', ...n(4, 'Forest')], hand: ['Earthbender Ascension', 'Forest', 'Forest'] }, {}, { battlefield: ['Lab Dragon'] }, {}]);
    order(s);
    const f = perms(s, 'Forest'), A = f[0], toph = bf(s, 'Toph, Earthbending Master'), dr = bf(s, 'Lab Dragon', 2);
    s.note(`A = ${A}`); chars(s, toph);
    const st = () => { const asc = bf(s, 'Earthbender Ascension'); s.note(`your player counters: ${JSON.stringify(s.t.players[0].counters ?? {})} experience ${s.t.players[0].experience ?? '-'}; Toph counters ${JSON.stringify(s.t.cards[toph].counters)}; Ascension quest ${s.t.cards[asc]?.counters.quest ?? 0}`); };
    tg(s, [A]); s.will(/search/i, (q) => (q.kind === 'may' ? true : [q.among[0]]), 0, true);
    acts(s, { kind: 'cast', seat: 0, iid: s.findAny('Earthbender Ascension', 0), pay: src(s, f[1], f[2], f[3]) }, 'casts Earthbender Ascension with the three Forests other than A'); s.settle(); s.show('Ascension and triggers'); chars(s, A); st();
    s.land('Forest'); s.settle(); st(); s.land('Forest'); s.settle(); st(); s.show('both lands played');
    s.will(/target/i, (q) => { s.note(`Toph attack target offered: ${q.among.map((i) => s.label(i) + (i === A ? '(A)' : '')).join(', ')}`); return [A]; });
    s.will(/block with/i, ['Lab Dragon'], 2); s.will(/block with/i, [], 1);
    s.will(/^Combat damage/, (q) => { s.show(`before damage (step ${s.t.step})`); chars(s, A); return 0; });
    s.stays(0); s.attack([[toph, 1], [A, 2]]); s.show(`attack (step ${s.t.step})`); s.resolveTop(); s.show('Toph trigger resolved'); chars(s, A); st();
    s.will(/when you do|reflexive|\+1\/\+1|trample|quest/i, (q) => { s.note(`reflexive target offered: ${(q.among ?? []).map((i) => s.label(i)).join(', ')}`); return [toph]; });
    s.settle(); s.toDamage(); s.act({ kind: 'hold', seat: 0, on: false }, 'lowers the hand'); s.settle(); step(s); s.show('after combat and triggers'); lives(s); where(s, A, 'A'); chars(s, A); st(); chars(s, toph); zone(s, 'graveyard'); zone(s, 'graveyard', 2);
  },
  'R4-126': () => {
    const s = new Stage('R4-126', [{ battlefield: ['Raph & Mikey, Troublemakers'], library: ['Evercoat Ursine', 'Etali, Primal Conqueror // Etali, Primal Sickness', 'Forest', 'Forest', 'Sword of the Animist', 'Forest', 'Forest', 'Forest', 'Phoenix Chick'] }, { library: ['Forest', 'Exploration'] }, { library: ['Swiftfoot Boots'] }]);
    order(s);
    const rm = bf(s, 'Raph & Mikey, Troublemakers'); chars(s, rm);
    s.will(/whom|which player|attack/i, (q) => { s.note(`Ursine attack question to ${s.t.players[s.snap!.pending!.seat].name}: ${q.kind} ${q.text} ${JSON.stringify(q.options ?? q.among)}`); return q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /Cara/.test(o))) : ['p2']; });
    let h = 0;
    s.will(/hideaway|exile (one|a card|it)|look at|one of them/i, (q) => { h++; s.note(`hideaway question #${h}: ${q.kind} ${q.text} offered ${(q.cards ?? q.among ?? []).map((i) => s.label(i)).join(', ')}`); const list = q.cards ?? q.among; const want = list.find((i) => (h === 1 ? /^Etali/ : /^Sword/).test(s.label(i))) ?? list[0]; return q.kind === 'dig' ? { top: [want], away: list.filter((x) => x !== want) } : [want]; }, 0, true);
    s.attack([rm], 1); s.show('attack, trigger'); s.resolveTop(); s.show('Raph & Mikey trigger resolved'); s.resolveTop(); s.show('hideaway 1'); s.resolveTop(); s.show('hideaway 2'); zone(s, 'exile');
    lives(s);
    s.will(/play|cast/i, (q) => { s.note(`question to ${s.t.players[s.snap!.pending!.seat].name}: ${q.kind} ${q.text} ${(q.among ?? q.cards ?? q.options ?? []).map((i) => s.label(i)).join(', ')}`); if (q.kind === 'may') return true; if (q.kind === 'choose_option') return Math.max(0, q.options.findIndex((o) => /Etali/.test(o))); const list = q.among ?? q.cards; const e = list.find((i) => /Etali/.test(s.label(i))); return [e ?? list[0]]; });
    s.will(/which of the cards it hid/i, ['Etali, Primal Conqueror']);
    s.resolveTop(); s.show('Ursine damage trigger resolved'); zone(s, 'exile');
    const et = bf(s, 'Etali, Primal Conqueror'); if (et) chars(s, et); else s.note('Etali is not on the battlefield yet');
    if (s.snap?.stack.items.length && !bf(s, 'Etali, Primal Conqueror')) { s.resolveTop(); s.show('Etali resolved'); }
    const want = ['Phoenix Chick', 'Swiftfoot Boots', 'Exploration']; let k = 0;
    s.will(/cast|order|which/i, (q) => { s.note(`Etali question: ${q.kind} ${q.text} [${(q.among ?? q.cards ?? q.items?.map((i) => i.label) ?? q.options ?? []).map((i) => s.label(i)).join(', ')}] min ${q.min} max ${q.max}`); if (q.kind === 'may') return true; if (q.kind === 'order_items') return want.map((w) => q.items.find((i) => i.label.includes(w))?.id).filter(Boolean); if (q.kind === 'choose_option') { const i = q.options.findIndex((o) => want.slice(k).some((w) => o.includes(w))); k++; return Math.max(0, i); } const list = q.among ?? q.cards; if (q.max >= 3) return want.map((w) => list.find((i) => s.label(i) === w)).filter(Boolean); const got = want.map((w) => list.find((i) => s.label(i) === w)).find(Boolean); return got ? [got] : []; }, 0, true);
    s.resolveTop(); s.show('Etali trigger resolved'); zone(s, 'exile'); zone(s, 'exile', 1); zone(s, 'exile', 2);
    s.settle(); s.show('all resolved'); lives(s);
    for (const i of s.t.players.flatMap((p) => p.zones.battlefield)) { chars(s, i); s.note(`${s.name(i)} owner ${s.t.players[s.t.cards[i].owner].name}`); }
    zone(s, 'exile'); zone(s, 'exile', 1); zone(s, 'exile', 2);
  },
  'R4-127': () => {
    const s = new Stage('R4-127', [{ battlefield: ['Swiftfoot Boots', 'Plains', 'Island', 'Swamp', 'Mountain', ...n(4, 'Forest')], command: ['Scion of the Ur-Dragon'], library: ['Ancient Copper Dragon', 'Forest'] }, {}, {}, {}]);
    order(s); noBlock(s, 1); deals(s);
    s.will(/d20|roll/i, 7, undefined, true);
    const sc0 = s.findAny('Scion of the Ur-Dragon', 0, 'command'); s.note(`cost line from the command zone: ${s.cost(sc0, 0)?.lines.join(' ')}`);
    s.put('Scion of the Ur-Dragon', 0, {}, { from: 'command', pay: ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'] }); s.settle(); s.show('Scion resolved');
    const sc = bf(s, 'Scion of the Ur-Dragon'), boots = bf(s, 'Swiftfoot Boots');
    tg(s, [sc]); s.use(boots, kw(s, boots, 'equip') >= 0 ? kw(s, boots, 'equip') : idx(s, boots), 0, { pay: ['Forest'] }); s.settle(); s.show('equipped'); chars(s, sc);
    s.attack([sc], 1); s.show(`attack (step ${s.t.step})`); s.block([]); s.show(`declare blockers (step ${s.t.step})`); step(s);
    s.will(/search/i, (q) => { s.note(`search question: ${q.kind} ${q.text} offered ${q.among.map((i) => s.label(i)).join(', ')}`); return [q.among.find((i) => s.label(i) === 'Ancient Copper Dragon')]; });
    s.use(sc, idx(s, sc), 0, { pay: n(2, 'Forest') }); s.show('Scion ability activated'); s.resolveTop(); s.show('ability resolved'); chars(s, sc); zone(s, 'graveyard'); where(s, boots, 'Boots');
    s.note(`Boots attached to ${s.t.cards[boots].attachedTo === sc ? 'the Scion card' : s.t.cards[boots].attachedTo}`);
    s.note(`activated abilities the permanent has now: ${JSON.stringify((s.behaviourOf(s.t.cards[sc].copyOf ?? s.t.cards[sc].defId)?.faces[0].abilities ?? []).filter((a) => a.kind === 'activated'))}`);
    for (let j = 0; j < 8 && s.t.step !== 'main2'; j++) { if (s.snap?.stack.priority != null) { if (s.snap.stack.items.length) { s.show('trigger on the stack'); s.resolveTop(); } else s.pass(); } else adv(s, 'main2'); step(s); lives(s); }
    s.show('after combat'); chars(s, sc); s.note(`Opp commander damage record: ${JSON.stringify(s.t.players[1].commanderDamage ?? s.t.players[1].cmdDamage ?? null)}`);
    for (const i of perms(s, 'Treasure')) s.note(`Treasure ${i} tapped ${!!s.t.cards[i].tapped}`); s.note(`Treasures: ${perms(s, 'Treasure').length}`);
    nextTurn(s); s.show("Opp's turn"); chars(s, sc);
  },
  'R4-128': () => {
    const s = new Stage('R4-128', [{ battlefield: ['Goro-Goro and Satoru', 'Lab Bear', 'Lab Elf', 'Lab Dragon', ...n(2, 'Mountain')], graveyard: ['Phoenix Chick'] }, {}, {}, {}]);
    order(s); deals(s);
    const br = bf(s, 'Lab Bear'), el = bf(s, 'Lab Elf'), dr = bf(s, 'Lab Dragon');
    const chick = s.findAny('Phoenix Chick', 0, 'graveyard');
    s.will(/pay/i, (q) => { s.note(`question to ${s.t.players[s.snap!.pending!.seat].name}: ${q.kind} ${q.text}`); return q.kind === 'pay' ? s.act && true : true; });
    s.will(/whom|which player/i, (q) => { s.note(`Chick attack question to ${s.t.players[s.snap!.pending!.seat].name}: ${q.text} ${JSON.stringify(q.options ?? q.among)}`); return q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /Dani/.test(o))) : ['p3']; });
    s.attack([[br, 1], [el, 2], [dr, 2]]); s.show('attack, trigger'); zone(s, 'graveyard');
    s.resolveTop(); s.show('Chick trigger resolved'); where(s, chick, 'Phoenix Chick'); chars(s, chick); for (const i of perms(s, 'Mountain')) s.note(`Mountain ${i} tapped ${!!s.t.cards[i].tapped}`);
    s.block([]); dmg(s); s.settle(); s.show('after damage and triggers'); lives(s);
    for (const i of s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].isToken)) chars(s, i);
  },
  'R4-129': () => {
    const s = new Stage('R4-129', [{ battlefield: ['Firebending Student', 'Mountain', 'Plains'], hand: ['Boros Charm', 'Lightning Bolt'] }, {}]);
    order(s); noBlock(s, 1); deals(s);
    const st = bf(s, 'Firebending Student'); chars(s, st);
    s.attack([st]); s.show('attack: firebending trigger on the stack');
    s.will(/choose 1 for Boros/i, /double strike/i); tg(s, [st]);
    s.put('Boros Charm', 0, {}, { pay: ['Mountain', 'Plains'] }); s.show('Charm cast in response'); s.resolveTop(); s.show('prowess resolved'); chars(s, st); s.resolveTop(); s.show('Charm resolved'); chars(s, st); s.resolveTop(); s.show('firebending resolved'); pool(s);
    s.block([]); s.show(`declare blockers (step ${s.t.step})`); step(s); pool(s);
    s.will(/target/i, ['p1']);
    fromPool(s, 'Lightning Bolt'); s.show('Bolt cast'); s.resolveTop(); s.show('prowess resolved'); chars(s, st); pool(s); s.pass(); hold(s, 0); hold(s, 1); s.pass(); s.show('Bolt resolved'); step(s); lives(s); pool(s);
    for (let j = 0; j < 12 && s.t.step !== 'main2'; j++) { if (s.snap?.stack.priority != null) { hold(s, 0); hold(s, 1); s.pass(); } else adv(s, 'main2'); step(s); lives(s); pool(s); }
    lower(s, 0); lower(s, 1);
    s.show('main phase 2'); chars(s, st);
  },
  'R4-130': () => {
    const s = new Stage('R4-130', [{ battlefield: ['Yarus, Roar of the Old Gods', 'Elven Chorus', ...n(3, 'Forest')], library: ['Experiment Twelve', 'Forest'] }, { battlefield: ['Lab Dragon'] }]);
    order(s); deals(s);
    const dr = bf(s, 'Lab Dragon', 1), ex = s.findAny('Experiment Twelve', 0, 'library');
    s.note(`cost line face down: ${s.cost(ex, 0, { faceDown: 'disguise' })?.lines.join(' ')}`);
    const first = s.put(ex, 0, { faceDown: 'disguise' }, { from: 'library', pay: n(3, 'Forest') }); s.show('cast face down from the library');
    if (!first) { s.note('CHANGED: the face-down cast from the library was refused; to test the rest, the card is moved to hand by hand and cast face down from there for {3}'); s.setup({ type: 'move', seat: 0, iids: [ex], to: 'hand' }); s.put(ex, 0, { faceDown: 'disguise' }, { from: 'hand', pay: n(3, 'Forest') }); s.show('cast face down from hand'); }
    s.settle(); s.show('resolved'); chars(s, ex);
    s.will(/block with/i, ['Lab Dragon'], 1);
    s.will(/which of|turn.*face up|Yarus/i, (q) => { s.note(`question: ${q.kind} ${q.text}`); return q.kind === 'may' ? true : [q.among[0]]; });
    s.attack([ex]); if (s.t.step === 'declare_attackers') s.block([[dr, ex]]); if (s.t.step === 'declare_blockers' && !s.snap?.stack.items.length) adv(s, 'main2'); s.show(`attack, block and damage (step ${s.t.step})`); lives(s); zone(s, 'graveyard');
    s.resolveTop(); s.show('first trigger resolved'); chars(s, ex); s.note(`face down ${!!s.t.cards[ex].faceDown}`); zone(s, 'hand');
    s.settle(); s.show('triggers resolved'); chars(s, ex); zone(s, 'hand'); lives(s);
    main2(s); step(s); s.note(`untapped Forests: ${perms(s, 'Forest').filter((i) => !s.t.cards[i].tapped).length}`);
    canMake(s, ex, '{U}'); tapFor(s, ex, '{U}', 'U'); pool(s); s.show('tapped for blue'); chars(s, ex);
  },
  'R4-131': () => {
    // (Rewritten 2026-12-28: the script leaned on the "Deal combat damage" button, which the game no longer has, to stop here. You hold every priority, so the table stands in the blocks before the damage.)
    const s = new Stage('R4-131', [{ battlefield: ['Tyvar the Bellicose', 'Elvish Archdruid', 'Lab Elf'], hand: ['Overgrown Battlement', 'Exploration'] }, {}, { battlefield: ['Lab Dragon'] }]);
    order(s);
    const ty = bf(s, 'Tyvar the Bellicose'), ar = bf(s, 'Elvish Archdruid'), el = bf(s, 'Lab Elf'), dr = bf(s, 'Lab Dragon', 2);
    for (const i of [ty, ar, el]) chars(s, i);
    s.abilities('Elvish Archdruid');
    s.use(ar, idx(s, ar, (a) => a.kind === 'activated'), 0); s.show('Archdruid tapped'); pool(s); s.resolveTop(); s.show('Tyvar granted trigger resolved'); chars(s, ar); chars(s, el); chars(s, ty); pool(s);
    fromPool(s, 'Overgrown Battlement'); s.settle(); s.show('Battlement'); pool(s);
    fromPool(s, 'Exploration'); s.settle(); s.show('Exploration'); pool(s);
    s.will(/block with/i, ['Lab Dragon'], 2); s.will(/block with/i, [], 1);
    s.will(/^Combat damage/, (q) => { s.show(`before damage (step ${s.t.step})`); for (const i of [ty, el, dr]) chars(s, i); return 0; });
    s.stays(0); s.attack([[ty, 1], [el, 2]]); s.show('attack, trigger'); s.settle(); s.toDamage(); s.act({ kind: 'hold', seat: 0, on: false }, 'lowers the hand'); s.settle(); step(s); s.show('after combat'); lives(s); zone(s, 'graveyard'); zone(s, 'graveyard', 2);
  },
  'R4-132': () => {
    const s = new Stage('R4-132', [{ battlefield: ['Hearthhull, the Worldseed', 'The Gitrog Monster', 'Iridescent Vinelasher', 'Swamp', 'Forest'], hand: ['Forest'] }, {}]);
    const hh = bf(s, 'Hearthhull, the Worldseed');
    s.setup({ type: 'counter', seat: 0, iid: hh, kind: 'charge', delta: 4 });
    order(s); noBlock(s, 1); deals(s);
    const gi = bf(s, 'The Gitrog Monster'), vl = bf(s, 'Iridescent Vinelasher'), fo = bf(s, 'Forest'), sw = bf(s, 'Swamp');
    chars(s, hh); s.abilities('Hearthhull, the Worldseed');
    const abs = s.behaviourOf(s.t.cards[hh].defId).faces[0].abilities;
    const station = abs.findIndex((a) => a.kind === 'activated' && /station/i.test(JSON.stringify(a)));
    const draw = abs.findIndex((a) => a.kind === 'activated' && /draw/.test(JSON.stringify(a)));
    s.note(`station index ${station}, draw ability index ${draw}`);
    s.will(/tap|station/i, (q) => { s.note(`station question: ${q.kind} ${q.text} [${(q.among ?? []).map((i) => s.label(i)).join(', ')}]`); return [gi]; });
    s.use(hh, station, 0); s.settle(); s.show('stationed'); chars(s, hh); s.note(`charge ${s.t.cards[hh].counters.charge}`);
    s.attack([hh]); s.show(`attack (step ${s.t.step})`); dmg(s); s.settle(); main2(s); step(s); lives(s); chars(s, hh);
    s.will(/sacrifice/i, (q) => { s.note(`sacrifice offered: ${q.among.map((i) => s.label(i)).join(', ')}`); return [fo]; });
    s.will(/target/i, ['p1'], undefined, true);
    zoneN(s);
    s.use(hh, draw, 0, { pay: ['Swamp'] }); s.show('draw ability activated, triggers'); lives(s); zoneN(s); s.resolveTop(); s.show('first resolved'); lives(s); zoneN(s); s.resolveTop(); s.show('second resolved'); lives(s); zoneN(s); s.settle(); s.show('ability resolved'); lives(s); zoneN(s); zone(s, 'hand');
    for (let k = 1; k <= 4; k++) { s.note(`land attempt ${k}`); if (!s.land('Forest')) break; s.settle(); lives(s); }
    s.show('end'); zone(s, 'hand'); lives(s); chars(s, vl);
  },
  'R4-133': () => {
    const s = new Stage('R4-133', [{ battlefield: ['Overgrown Battlement', ...n(3, 'Island')], hand: ['Wall of Frost', 'Pond Prophet'] }, { battlefield: ['Lab Bear', 'Lab Elf'] }]);
    order(s); deals(s);
    const ob = bf(s, 'Overgrown Battlement'), br = bf(s, 'Lab Bear', 1), el = bf(s, 'Lab Elf', 1);
    noAttack(s);
    s.put('Wall of Frost', 0, {}, { pay: n(3, 'Island') }); s.settle(); s.show('Wall of Frost');
    const wf = bf(s, 'Wall of Frost');
    s.use(ob, idx(s, ob, (a) => a.kind === 'activated'), 0); pool(s); s.show('Battlement tapped');
    fromPool(s, 'Pond Prophet'); s.settle(); s.show('Pond Prophet'); pool(s); zone(s, 'hand');
    s.rules = s.rules.filter((r) => !/attack with which/i.test(String(r.when)) && !/which creatures/.test(String(r.when)));
    nextTurn(s); step(s); s.show("Opp's turn 4"); zone(s, 'hand');
    s.will(/block with/i, (q) => { s.note(`block question: among ${q.among.map((i) => s.label(i)).join(', ')}; greyed ${JSON.stringify(Object.fromEntries(Object.entries(q.left ?? {}).map(([i, w]) => [s.label(i), w])))}`); return [wf]; }, 0);
    s.will(/blocks which/i, /Lab Bear/, 0);
    s.attack([br, el], 0); s.show(`attack and blocks (step ${s.t.step})`); s.settle(); if (s.t.step === 'declare_attackers') dmg(s); s.show('after damage'); lives(s); chars(s, br); chars(s, wf); chars(s, ob);
    nextTurn(s); step(s); s.show('your turn 5'); chars(s, br); chars(s, el);
    nextTurn(s); step(s); s.show("Opp's turn 6, after the untap step"); chars(s, br); chars(s, el); chars(s, ob);
  },
  'R4-134': () => {
    const s = new Stage('R4-134', [{ battlefield: ["Archon of Sun's Grace", 'Gremlin Tamer', ...n(8, 'Forest')], hand: ['Sandwurm Convergence'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }, {}]);
    order(s);
    const ar = bf(s, "Archon of Sun's Grace"), dr = bf(s, 'Lab Dragon', 1), br = bf(s, 'Lab Bear', 1);
    s.put('Sandwurm Convergence', 0, {}, { pay: n(8, 'Forest') }); s.resolveTop(); s.show('Convergence resolved, triggers'); s.settle(); s.show('triggers resolved'); for (const i of s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].isToken)) chars(s, i);
    noBlock(s, 1);
    s.attack([ar], 1); s.show(`attack (step ${s.t.step})`); if (s.t.step === 'declare_attackers') dmg(s); s.settle(); lives(s); s.show('after damage');
    adv(s, 'end'); step(s); s.show('your end step'); s.settle(); s.show('end step trigger resolved'); for (const i of s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].isToken)) chars(s, i);
    if (s.t.turn === 3) nextTurn(s); step(s);
    s.note("first trying Lab Dragon attacking You"); s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [{ iid: dr, defender: 0 }] }, 'tries to attack You with Lab Dragon'); step(s);
    const wurm = bf(s, 'Wurm'), peg = bf(s, 'Pegasus');
    s.rules = s.rules.filter((r) => !(r.seat === 1 && /block/i.test(String(r.when))));
    s.will(/block with/i, (q) => { s.note(`block question to ${s.t.players[s.snap!.pending!.seat].name}: among ${q.among.map((i) => s.label(i)).join(', ')}; greyed ${JSON.stringify(Object.fromEntries(Object.entries(q.left ?? {}).map(([i, w]) => [s.label(i), w])))}`); return [wurm, peg]; }, 0);
    s.will(/block with/i, [], 2);
    s.will(/blocks which/i, /Lab Bear/, 0, true);
    s.will(/divide/i, (q) => { s.note(`divide: ${q.parts.map((p) => p.label).join(' | ')}`); return q.parts.map((p) => (/Wurm/.test(p.label) ? 2 : 0)); }, 1);
    s.will(/^Combat damage/, (q) => { s.show(`before damage (step ${s.t.step})`); for (const i of [wurm, peg, br, dr]) if (i) chars(s, i); return 0; });
    s.attack([[dr, 2], [br, 0]]); s.show(`attacks declared (step ${s.t.step})`); s.settle(); step(s); s.show('after combat'); lives(s); where(s, br, 'Lab Bear'); if (wurm) chars(s, wurm); if (peg) chars(s, peg);
  },
  'R4-135': () => {
    // (Rewritten 2026-12-28: the script leaned on the "Deal combat damage" button, which the game no longer has, to stop here. You hold every priority, so the table stands in the blocks before the damage.)
    const s = new Stage('R4-135', [{ battlefield: ['Charismatic Conqueror', 'Ojer Taq, Deepest Foundation // Temple of Civilization'] }, { battlefield: ['Plains', 'Plains', 'Island'], hand: ['Errant and Giada'] }]);
    order(s);
    const cq = bf(s, 'Charismatic Conqueror'), tq = bf(s, 'Ojer Taq, Deepest Foundation');
    hold(s, 1); adv(s, 'beginning_of_combat'); step(s); for (let j = 0; j < 4 && s.t.step === 'main1'; j++) { hold(s, 1); if (s.snap?.stack.priority != null) s.pass(); else adv(s, 'beginning_of_combat'); step(s); } if (s.snap?.stack.priority === 0) { hold(s, 1); s.pass(); step(s); }
    s.put('Errant and Giada', 1, {}, { pay: ['Plains', 'Plains', 'Island'] }); s.show('Errant and Giada cast'); s.resolveTop(); s.show('Errant and Giada resolved, trigger');
    s.will(/Charismatic Conqueror — tap/i, (q) => { s.note(`question to ${s.t.players[s.snap!.pending!.seat].name}: ${q.kind} ${q.text}`); return false; });
    s.will(/attack Opp with which/i, ['Charismatic Conqueror', 'Ojer Taq, Deepest Foundation // Temple of Civilization']);
    s.will(/block with/i, ['Errant and Giada'], 1); s.will(/blocks which/i, /Charismatic/, 1);
    s.will(/^Combat damage/, (q) => { s.show(`before damage (step ${s.t.step})`); const g = bf(s, 'Errant and Giada', 1); for (const i of [cq, tq, g]) chars(s, i); for (const i of s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].isToken)) chars(s, i); return 0; });
    s.stays(0); s.resolveTop(); step(s); s.show('Conqueror trigger resolved, then the attack'); s.settle(); step(s);
    if (s.t.step === 'beginning_of_combat') { s.attack([cq, tq], 1); s.settle(); s.toDamage(); s.act({ kind: 'hold', seat: 0, on: false }, 'lowers the hand'); step(s); }
    const giada = bf(s, 'Errant and Giada', 1); s.show('after combat'); lives(s); zone(s, 'graveyard'); chars(s, tq); chars(s, giada);
  },
  'R4-136': () => {
    const s = new Stage('R4-136', [{ battlefield: ['Lathliss, Dragon Queen', 'Noble Hierarch', ...n(8, 'Mountain')], hand: ['Atarka, World Render'] }, {}]);
    order(s); deals(s); noBlock(s, 1);
    const la = bf(s, 'Lathliss, Dragon Queen'), nh = bf(s, 'Noble Hierarch');
    s.put('Atarka, World Render', 0, {}, { pay: ['Noble Hierarch:G', ...n(6, 'Mountain')] }); s.resolveTop(); s.show('Atarka resolved, trigger'); s.settle(); s.show('Lathliss trigger resolved'); for (const i of s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].isToken)) chars(s, i);
    s.attack([la], 1); s.show('attack, triggers'); s.resolveTop(); s.show('first attack trigger resolved'); chars(s, la); s.resolveTop(); s.show('second attack trigger resolved'); chars(s, la); step(s);
    s.abilities('Lathliss, Dragon Queen');
    s.use(la, idx(s, la), 0, { pay: n(2, 'Mountain') }); s.show('pump activated'); s.resolveTop(); s.show('pump resolved'); for (const i of s.t.players[0].zones.battlefield.filter((x) => !basicRe.test(s.name(x)))) chars(s, i); step(s);
    if (s.t.step === 'declare_attackers') s.block([]); s.show(`after blocks (step ${s.t.step})`); lives(s);
    for (let j = 0; j < 8 && s.t.step !== 'main2'; j++) { if (s.snap?.stack.priority != null) s.pass(); else adv(s, 'main2'); step(s); lives(s); }
    s.show('after combat'); chars(s, la);
  },
  'R4-137': () => {
    const s = new Stage('R4-137', [{ battlefield: ['Rivaz of the Claw', 'Lab Bear', ...n(5, 'Swamp')], graveyard: ['Klauth, Unrivaled Ancient', 'Atarka, World Render'], hand: ['Ancient Copper Dragon'] }, { battlefield: ['Lab Dragon'] }]);
    order(s); deals(s);
    const ri = bf(s, 'Rivaz of the Claw'), br = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1), kl = s.findAny('Klauth, Unrivaled Ancient', 0, 'graveyard'), at = s.findAny('Atarka, World Render', 0, 'graveyard');
    s.abilities('Rivaz of the Claw');
    let c = 0; s.will(/colou?r|mana/i, (q) => { s.note(`mana question: ${q.kind} ${q.text} ${JSON.stringify(q.options ?? q.parts?.map((p) => p.label) ?? '')}`); if (q.kind === 'divide') return q.parts.map((p) => (/red|\{R\}|^R$/i.test(p.label) ? (q.total === 2 ? 1 : q.total) : /green|\{G\}|^G$/i.test(p.label) ? (q.total === 2 ? 1 : 0) : 0)); if (q.kind === 'choose_option') { c++; return Math.max(0, q.options.findIndex((o) => (q.total === undefined && c === 2 ? /green|\{G\}|^G$/i : /red|\{R\}|^R$/i).test(o))); } return true; }, 0, true);
    s.use(ri, idx(s, ri, (a) => a.kind === 'activated'), 0); pool(s); s.show('Rivaz tapped'); s.note('the line: one red and one green; see above whether a colour was asked');
    s.put(kl, 0, {}, { from: 'graveyard', pay: n(5, 'Swamp') }); s.show('Klauth cast'); pool(s); s.resolveTop(); s.show('Rivaz trigger resolved'); s.resolveTop(); s.show('Klauth resolved'); chars(s, kl);
    s.will(/block with/i, ['Lab Dragon'], 1); s.will(/blocks which/i, /Klauth/, 1);
    s.attack([kl, br], 1); s.show('attack, trigger'); s.resolveTop(); s.show(`Klauth trigger resolved (step ${s.t.step})`); s.note('the line: take only red; see above whether a colour was asked'); pool(s);
    if (s.t.step === 'declare_attackers') s.block([['Lab Dragon', kl]]); if (s.t.step !== 'main2') dmg(s); s.settle(); s.show('after combat and triggers'); lives(s); where(s, kl, 'Klauth'); chars(s, dr); zone(s, 'graveyard'); zone(s, 'exile');
    main2(s); step(s); pool(s);
    alts(s, 'Atarka, World Render'); acts(s, { kind: 'cast', seat: 0, iid: at, pay: { self: true } }, 'tries to cast Atarka from the graveyard');
    fromPool(s, 'Ancient Copper Dragon'); s.show('Copper Dragon cast'); s.settle(); s.show('Copper Dragon resolved'); pool(s);
  },
  'R4-138': () => {
    const s = new Stage('R4-138', [{ battlefield: ['Vorinclex, Monstrous Raider', 'Winding Constrictor', ...n(2, 'Forest')], hand: ['Duskshell Crawler'] }, { battlefield: ['Lab Bear'] }]);
    order(s);
    const vo = bf(s, 'Vorinclex, Monstrous Raider'), wc = bf(s, 'Winding Constrictor'), br = bf(s, 'Lab Bear', 1);
    tg(s, [wc]);
    s.will(/which applies first|several effects/i, (q) => { s.note(`replacement question to ${s.t.players[s.snap!.pending!.seat].name}: ${q.kind} ${q.text} ${JSON.stringify(q.options ?? q.items?.map((i) => i.label))}`); if (q.kind === 'order_items') return [...q.items].sort((a, b) => (/Constrictor/.test(a.label) ? 0 : 1) - (/Constrictor/.test(b.label) ? 0 : 1)).map((i) => i.id); if (q.kind === 'choose_option') return Math.max(0, q.options.findIndex((o) => /Constrictor/.test(o))); return true; }, 0, true);
    s.put('Duskshell Crawler', 0, {}, { pay: n(2, 'Forest') }); s.settle(); s.show('Crawler and trigger'); chars(s, wc); const cr = bf(s, 'Duskshell Crawler'); chars(s, cr); chars(s, vo);
    s.will(/block with/i, ['Lab Bear'], 1); s.will(/blocks which/i, /Constrictor/, 1);
    s.will(/divide/i, (q) => { s.show(`before damage (step ${s.t.step})`); chars(s, wc); s.note(`divide: ${q.total} among ${q.parts.map((p) => p.label).join(' | ')}`); return q.parts.map((p) => (/Bear/.test(p.label) ? 2 : q.total - 2)); }, 0, true);
    s.will(/^Combat damage/, 'Deal combat damage', undefined, true);
    s.attack([vo, wc], 1); s.show(`attack (step ${s.t.step})`); if (s.t.step === 'declare_attackers') { s.block([['Lab Bear', wc]]); dmg(s); } s.settle(); step(s); s.show('after combat'); lives(s); zone(s, 'graveyard', 1);
  },
  'R4-118': () => {
    const s = new Stage('R4-118', [{ battlefield: ['Dream Trawler', ...n(6, 'Island')], hand: ['Mockingbird'] }, {}, {}]);
    const tr = s.t.players[0].zones.battlefield[0];
    s.setup({ type: 'counter', seat: 0, iid: tr, kind: '+1/+1', delta: 1 });
    order(s); noBlock(s, 1); noBlock(s, 2); deals(s);
    chars(s, tr);
    s.will(/copy/i, pick(s, 'Dream Trawler'));
    s.put('Mockingbird', 0, { x: 5 }, { pay: n(6, 'Island') }); s.show('Mockingbird cast'); s.settle(); s.show('copy on the battlefield');
    const mb = s.t.players[0].zones.battlefield.find((i) => i !== tr && !basicRe.test(s.name(i)));
    chars(s, mb); s.note(`copy printed card ${mb}, name ${s.name(mb)}`);
    s.note('trying to declare the copy as an attacker first'); s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: mb, defender: 2 }] }, 'tries to attack Cara with the copy'); step(s);
    s.attack([tr], 2); s.show('attack Cara, attack trigger'); s.resolveTop(); s.show('attack trigger resolved (draw)'); zone(s, 'hand'); s.resolveTop(); s.show('first draw trigger resolved'); s.resolveTop(); s.show('second draw trigger resolved'); chars(s, tr); chars(s, mb);
    s.note('can the copy be declared attacking? (checked by the engine at declare; only the original was declared)');
    dmg(s); s.settle(); s.show('damage'); lives(s); main2(s); step(s);
    s.abilities('Mockingbird'); 
    s.will(/discard/i, ['Forest']);
    const i = s.behaviourOf(s.t.cards[mb].copyOf ?? s.t.cards[mb].defId).faces[0].abilities.findIndex((a) => a.kind === 'activated');
    s.use(mb, i, 0); s.show('discard ability on the stack'); zone(s, 'graveyard'); s.settle(); s.show('resolved'); chars(s, mb); chars(s, tr); zone(s, 'hand');
  },
});
