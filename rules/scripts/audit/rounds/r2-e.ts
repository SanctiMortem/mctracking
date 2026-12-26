// @ts-nocheck
import { Stage, play } from '../stage';
import { altCosts } from '../../../engine/altCosts';
import { parseCost } from '../../../engine/mana';
import { autoPayment } from '../../../engine/manaSources';

const n = (k: number, c: string) => Array(k).fill(c) as string[];
const step = (s: Stage, until: string) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until: until as never }, `goes to ${until}`); s.replies(); return s; };
const hand = (s: Stage, seat = 0) => s.note(`${s.t.players[seat].name} hand: ${s.t.players[seat].zones.hand.map((i) => s.name(i)).join(', ') || 'empty'}`);
const lib = (s: Stage, seat = 0, k = 8) => s.note(`${s.t.players[seat].name} library from top: ${s.t.players[seat].zones.library.slice(0, k).map((i) => s.name(i)).join(', ')} … bottom 3: ${s.t.players[seat].zones.library.slice(-3).map((i) => s.name(i)).join(', ')} (${s.t.players[seat].zones.library.length} cards)`);
const chars = (s: Stage, name: string, seat = 0) => { let i; try { i = s.t.cards[name] ? name : s.findAny(name, seat, 'battlefield'); } catch (e) { s.note(`${name}: not on the battlefield`); return; } s.note(`${s.name(i)} chars: ${JSON.stringify(s.chars(i))}; tapped ${s.t.cards[i].tapped}; counters ${JSON.stringify(s.t.cards[i].counters)}`); };
const lives = (s: Stage) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}`).join(', ')}`);
const dmgOf = (s: Stage, ...ids: string[]) => ids.forEach((i) => s.note(`${s.name(i)}: zone ${s.zoneOf(i)}, damage marked ${(s.t.cards[i] as any)?.damage ?? (s.snap?.overlay as any)?.damage?.[i] ?? 0}`));
const bf = (s: Stage, name: string, seat = 0) => s.find(name, seat, 'battlefield');
const order = (s: Stage, ...res: RegExp[]) => s.will(/order your/i, (q: any) => { const rank = (l: string) => { const k = res.findIndex((r) => r.test(l)); return k < 0 ? res.length : k; }; return [...q.items].sort((a, b) => rank(a.label) - rank(b.label)).map((i) => i.id); }, undefined, true);
const abIdx = (s: Stage, iid: string, f: (a: any) => boolean = (a) => a.kind === 'activated' && !a.isManaAbility) => s.behaviourOf(s.t.cards[iid].defId)!.faces[s.t.cards[iid].faceIndex ?? 0].abilities.findIndex(f);
/** Give `seat` priority now: they raise a hand and the others pass, without leaving the step. */
function give(s: any, seat: number) {
  s.act({ kind: 'hold', seat, mode: 'all' }, 'raises a hand (hold all)');
  for (let i = 0; i < 4 && s.snap?.stack.priority !== seat && s.snap?.stack.priority != null; i++) { const p = s.snap.stack.priority; s.act({ kind: 'pass', seat: p }, 'pass'); s.replies(); }
  s.note(`step: ${s.t.step}, priority: ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`);
}
/** Go to a step of this turn and hold there with `seat` having priority. */
function at(s: any, seat: number, stp: string) {
  s.act({ kind: 'hold', seat, mode: 'all' }, 'raises a hand (hold all)');
  for (let i = 0; i < 10; i++) {
    const p = s.snap?.stack.priority;
    if (s.t.step === stp && p === seat) break;
    if (p === null || p === undefined) { s.act({ kind: 'advance', seat: s.t.activeSeat, until: stp }, `goes to ${stp}`); s.replies(); }
    else { s.act({ kind: 'pass', seat: p }, 'pass'); s.replies(); if (p === seat && s.t.step !== stp) s.act({ kind: 'hold', seat, mode: 'all' }, 'raises a hand again (hold all)'); }
  }
  s.note(`step: ${s.t.step}, priority: ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`);
}
const lower = (s: any) => s.t.players.forEach((p: any) => { if (s.snap?.holdAll?.includes(p.seat) || s.snap?.holds?.includes(p.seat)) s.act({ kind: 'hold', seat: p.seat, on: false }, 'lowers the hand'); });
/** Finish the combat under way. */
const fin = (s: Stage, until = 'main2') => { lower(s); s.settle(); if (['declare_attackers', 'declare_blockers', 'combat_damage', 'first_strike_damage'].includes(s.t.step!) || s.t.step!.includes('combat')) step(s, until); s.settle(); return s; };
const alts = (s: Stage, name: string, seat = 0) => { const i = s.findAny(name, seat, 'hand'); const a = altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, seat, i); s.note(`other ways to cast ${name} offered: ${JSON.stringify(a.map((x: any) => [x.alt, x.mana, x.label]))}`); return a; };
const ok = (s: Stage) => { s.will(/^Combat damage:/, (q: any) => (q.kind === 'choose_option' ? 0 : q.preset), undefined, true); return s; };
const aim = (s: Stage, label: string, pick: () => string[], seat?: number) => s.will(/target/i, (q: any) => { s.note(`${label} choices: ${q.among?.map((i: string) => s.label(i)).join(', ')}`); return pick(); }, seat);

const Mk = Stage;
play({
  'R2-111': () => {
    const s = new Stage('R2-111', [{ battlefield: ['Lab Bear', 'Lab Relic', ...n(5, 'Forest'), 'Mountain', 'Plains'], hand: ['Flawless Maneuver', 'Heroic Intervention', 'Llanowar Elves'], command: ['Marisi, Breaker of the Coil'] }, { battlefield: ['Swamp', 'Mountain', 'Mountain', ...n(3, 'Forest')], hand: ['Terminate', 'Beast Within', 'Lightning Bolt'] }]);
    ok(s);
    const bear = bf(s, 'Lab Bear'), relic = bf(s, 'Lab Relic');
    s.put('Marisi, Breaker of the Coil', 0, {}, { pay: ['Mountain', 'Plains', 'Forest', 'Forest'] }); s.settle(); s.show('Marisi resolved');
    const mar = bf(s, 'Marisi, Breaker of the Coil');
    give(s, 1); s.will(/target/i, [bear], 1);
    s.put('Terminate', 1, {}, { pay: ['Swamp', 'Mountain'] }); give(s, 0);
    const a = alts(s, 'Flawless Maneuver');
    s.put('Flawless Maneuver', 0, { alt: a[0]?.alt }, { pay: [] }); s.show('Maneuver cast in response'); lower(s); s.resolveTop(); s.show('Maneuver resolved'); chars(s, bear); s.resolveTop(); s.show('Terminate resolved');
    give(s, 1); s.will(/target/i, [relic], 1);
    s.put('Beast Within', 1, {}, { pay: n(3, 'Forest') }); give(s, 0);
    s.put('Heroic Intervention', 0, {}, { pay: n(2, 'Forest') }); lower(s); s.resolveTop(); s.show('Intervention resolved'); chars(s, relic); s.settle(); s.show('Beast Within left the stack');
    s.put('Llanowar Elves', 0, {}, { pay: ['Forest'] }); s.settle(); s.show('Elves resolved');
    const elf = bf(s, 'Llanowar Elves');
    give(s, 1);
    for (const [nm, x] of [['Lab Bear', bear], ['Marisi', mar], ['Lab Relic', relic]]) { s.note(`try the Bolt on ${nm}`); s.will(/target/i, (q: any) => { s.note(`Bolt choices: ${q.among?.map((i: string) => s.label(i)).join(', ')}; ${nm} listed: ${q.among?.includes(x)}`); return [x]; }, 1); s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); if (s.snap?.stack.items.length) { s.note('the cast stood'); break; } }
    s.will(/target/i, [elf], 1); s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); lower(s); s.settle(); s.show('end'); chars(s, bear); chars(s, mar);
  },

  'R2-112': () => {
    const s = new Stage('R2-112', [{ battlefield: ['Ohran Frostfang', 'Lab Bear', 'Lab Elf', 'Sword of the Animist', ...n(3, 'Plains'), 'Forest', 'Forest'], hand: ['Flawless Maneuver'], command: ['Marisi, Breaker of the Coil'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }]);
    ok(s);
    const fr = bf(s, 'Ohran Frostfang'), bear = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf'), sw = bf(s, 'Sword of the Animist'), dr = bf(s, 'Lab Dragon', 1), ob = bf(s, 'Lab Bear', 1);
    s.will(/equip|attach|target/i, [bear]);
    s.use(sw, abIdx(s, sw), 0, { pay: ['Forest', 'Forest'] }); s.settle(); s.show('equipped'); chars(s, bear);
    order(s);
    s.will(/search|basic land/i, (q: any) => { if (!q.among) return true; return [q.among.find((i: string) => s.name(i) === 'Forest')]; }, 0, true);
    s.will(/block with which/i, [dr, ob], 1); s.will(/which .*block|blocks which|does .* block/i, (q: any) => { s.note(`block question: ${q.text}`); if (/Dragon/.test(q.text)) return q.among ? [bear] : q.options.findIndex((o: string) => /Bear/.test(o)); return q.among ? [elf] : q.options.findIndex((o: string) => /Elf/.test(o)); }, 1, true);
    s.attack([fr, bear, elf]); s.show('attack trigger'); s.settle(); s.show('Sword trigger resolved'); s.note(`lands you control: ${s.t.players[0].zones.battlefield.filter((i) => /Forest|Plains/.test(s.name(i))).map((i) => `${s.name(i)}${s.t.cards[i].tapped ? ' (tapped)' : ''}`).join(', ')}`);
    s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all)');
    if (s.t.step === 'declare_attackers') s.block([[dr, bear], [ob, elf]]); s.show('blocked');
    give(s, 0);
    const a = alts(s, 'Flawless Maneuver');
    s.put('Flawless Maneuver', 0, {}, { pay: n(3, 'Plains') }); s.show('Maneuver cast'); lower(s); s.resolveTop(); s.show('Maneuver resolved (or the game went on)');
    fin(s); s.show('end'); lives(s); hand(s); dmgOf(s, bear, elf, dr, ob);
  },

  'R2-113': () => {
    const s = new Stage('R2-113', [{ battlefield: ['Avatar Kyoshi, Earthbender', 'Skullclamp', 'Yavimaya, Cradle of Growth'] }, { battlefield: ['Swamp', 'Mountain'], hand: ['Terminate'] }].map((x, i) => x));
    ok(s);
    const ky = bf(s, s.t.players[0].zones.battlefield.map((i) => s.name(i)).find((x) => /Kyoshi/.test(x))!), cl = bf(s, 'Skullclamp'), yav = bf(s, 'Yavimaya, Cradle of Growth');
    order(s);
    s.note(`Opp lands: ${s.t.players[1].zones.battlefield.map((i) => `${s.name(i)}: ${s.chars(i).typeLine}`).join('; ')}`); chars(s, yav); chars(s, ky);
    const eq = abIdx(s, cl);
    s.will(/equip|attach|target/i, [ky]);
    s.use(cl, eq, 0); s.settle(); s.show('Clamp on Kyoshi'); chars(s, ky);
    s.will(/target/i, [yav], 0);
    step(s, 'beginning_of_combat'); s.show('combat trigger'); s.settle(); s.show('earthbend resolved'); chars(s, yav);
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [] }, 'attacks with nothing'); s.replies(); if (s.t.step !== 'main2') step(s, 'main2'); s.show('main phase 2');
    s.will(/equip|attach|target/i, [yav]);
    s.use(cl, eq, 0); s.settle(); s.show('Clamp on Yavimaya'); chars(s, yav); chars(s, ky);
    s.rules = s.rules.filter((r) => String(r.when) !== String(/target/i) && String(r.when) !== String(/equip|attach|target/i)); give(s, 1);
    s.note('try Terminate on Kyoshi'); s.will(/target/i, (q: any) => { s.note(`Terminate choices: ${q.among?.map((i: string) => s.label(i)).join(', ')}; Kyoshi listed: ${q.among?.includes(ky)}`); return [ky]; }, 1); s.put('Terminate', 1, {}, { pay: ['Swamp', 'Mountain'] });
    s.will(/target/i, [yav], 1);
    s.put('Terminate', 1, {}, { pay: ['Swamp', 'Mountain'] }); s.show('Terminate cast'); lower(s); s.resolveTop(); s.show('Terminate resolved, triggers'); s.settle(); s.show('end'); hand(s); chars(s, yav); chars(s, ky); chars(s, cl);
  },

  'R2-114': () => {
    const s = new Stage('R2-114', [{ battlefield: ['Wargling', 'Priest of Titania', 'Lab Elf', 'Lab Elf', ...n(8, 'Forest')], hand: ['Finale of Devastation'], library: ['Nightpack Ambusher'] }, { battlefield: ['Lab Elf', 'Lab Bear'] }]);
    ok(s);
    const wa = bf(s, 'Wargling'), ob = bf(s, 'Lab Bear', 1);
    s.setup({ type: 'tap', seat: 1, iids: [bf(s, 'Lab Elf', 1)], tapped: true });
    order(s);
    s.will(/search where/i, 0); s.will(/search/i, (q: any) => { s.note(`search offers: ${[...new Set(q.among.map((i: string) => s.name(i)))].join(', ')}`); return [q.among.find((i: string) => s.name(i) === 'Nightpack Ambusher')]; });
    s.put('Finale of Devastation', 0, { x: 10 }, { pay: ['Priest of Titania', ...n(8, 'Forest')] }); s.settle(); s.show('Finale resolved'); chars(s, 'Nightpack Ambusher'); chars(s, wa);
    const am = s.t.players[0].zones.battlefield.find((i) => s.name(i) === 'Nightpack Ambusher');
    if (!am) return;
    s.will(/block with which/i, [ob], 1); s.will(/blocks which/i, 'Nightpack', 1); s.will(/assign|divide/i, { divide: [2, 12] });
    s.attack([wa, am]); s.show('attack trigger'); s.settle(); s.show('Wargling trigger resolved'); chars(s, am); chars(s, wa);
    if (s.t.step === 'declare_attackers') s.block([[ob, am]]); fin(s); s.show('end'); lives(s);
  },

  'R2-115': () => {
    const s = new Stage('R2-115', [{ battlefield: ['Nalfeshnee', "Sunbird's Invocation", 'Mountain', 'Mountain', 'Forest', 'Forest'], hand: ['Bloodbraid Elf'], library: ['Forest', 'Sakura-Tribe Elder', 'Forest', 'Lightning Bolt', 'Forest', 'Forest'] }, {}, {}, {}]);
    ok(s);
    order(s, /Sunbird/i, /cascade/i);
    for (const i of [1, 2, 3]) s.will(/block with which/i, [], i, true);
    s.will(/cascade|cast (it|Sakura)|Sakura/i, (q: any) => (q.among ? [q.among[0]] : q.options ? 0 : true), 0);
    s.put('Bloodbraid Elf', 0, {}, { pay: ['Mountain', 'Mountain', 'Forest', 'Forest'] }); s.show('Bloodbraid cast, two triggers');
    s.resolveTop(); s.show('cascade resolved'); s.resolveTop(); s.show('after the next item (Nalfeshnee)'); s.resolveTop(); s.show('after the copy'); s.resolveTop(); s.show('after the Elder card');
    s.will(/cast one of these/i, { top: ['Lightning Bolt'] });
    s.will(/target/i, 'p1');
    s.resolveTop(); s.show("Sunbird's trigger resolved"); lib(s); s.resolveTop(); s.show('Bolt resolved'); lives(s); s.settle(); s.show('Bloodbraid resolved');
    const el = s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Sakura-Tribe Elder');
    for (const i of el) s.note(`Elder ${s.t.cards[i].isToken ? 'token' : 'card'}: ${JSON.stringify(s.chars(i))}`);
    const tok = el.find((i) => s.t.cards[i].isToken), card = el.find((i) => !s.t.cards[i].isToken);
    if (tok && card) {
      s.note('try to attack with both'); s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: tok, defender: 1 }, { iid: card, defender: 1 }] }, 'attacks with token and card'); s.replies();
      s.attack([tok]); s.show('attack'); if (s.t.step === 'declare_attackers') s.block([]); fin(s); lives(s); step(s, 'end'); s.show('end step'); s.settle(); s.show('end'); lives(s);
    }
  },

  'R2-116': () => {
    const s = new Stage('R2-116', [{ battlefield: ['Swamp', 'Mountain', ...n(6, 'Forest')], hand: ['Kogla, the Titan Ape'], command: ['Henzie "Toolbox" Torre'] }, { battlefield: ['Lab Dragon', 'Lab Relic'] }, { battlefield: ['Lab Bear'] }]);
    ok(s);
    const dr = bf(s, 'Lab Dragon', 1), rel = bf(s, 'Lab Relic', 1);
    order(s);
    for (const i of [1, 2]) s.will(/block with which/i, [], i, true);
    s.put('Henzie "Toolbox" Torre', 0, {}, { pay: ['Swamp', 'Mountain', 'Forest'] }); s.settle(); s.show('Henzie resolved');
    const a = alts(s, 'Kogla, the Titan Ape'); const blitz = a.find((x: any) => /blitz/i.test(x.alt)) ?? a[0];
    s.note(`normal cost now: ${JSON.stringify(s.cost(s.find('Kogla, the Titan Ape', 0, 'hand'), 0, {})?.lines)}; blitz: ${JSON.stringify(s.cost(s.find('Kogla, the Titan Ape', 0, 'hand'), 0, { alt: blitz?.alt })?.lines)}`);
    s.will(/fight|target/i, [dr]);
    s.put('Kogla, the Titan Ape', 0, { alt: blitz?.alt }, { pay: n(5, 'Forest') }); s.resolveTop(); s.show('Kogla resolved, enter trigger'); s.settle(); s.show('fight resolved'); chars(s, 'Kogla, the Titan Ape'); const ko = bf(s, 'Kogla, the Titan Ape'); dmgOf(s, ko, dr);
    aim(s, 'attack trigger', () => [rel]);
    s.attack([ko]); s.show('attack trigger'); s.settle(); s.show('trigger resolved'); if (s.t.step === 'declare_attackers') s.block([]); fin(s); s.show('after combat'); lives(s);
    step(s, 'end'); s.show('end step'); s.settle(); s.show('end'); hand(s);
  },

  'R2-117': () => {
    const s = new Stage('R2-117', [{ battlefield: ['Lab Bear', 'Lab Elf', ...n(5, 'Forest')], hand: ['Triumph of the Hordes', "Tamiyo's Safekeeping"] }, { battlefield: ['Lab Dragon'] }, {}]);
    ok(s);
    const bear = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf'), dr = bf(s, 'Lab Dragon', 1);
    order(s); s.will(/block with which/i, [], 2, true); s.will(/block with which/i, [dr], 1);
    s.put('Triumph of the Hordes', 0, {}, { pay: n(4, 'Forest') }); s.settle(); s.show('Triumph resolved'); chars(s, bear); chars(s, elf);
    s.attack([bear, elf]); s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all)');
    if (s.t.step === 'declare_attackers') s.block([[dr, bear]]); s.show('blocked');
    give(s, 0); s.will(/target/i, [bear], 0);
    s.put("Tamiyo's Safekeeping", 0, {}, { pay: ['Forest'] }); lower(s); s.resolveTop(); s.show('Safekeeping resolved (or the game went on)'); chars(s, bear);
    fin(s); s.show('after damage'); lives(s); s.note(`poison: ${JSON.stringify(s.t.players.map((p: any) => [p.name, p.poison ?? p.counters?.poison]))}`); dmgOf(s, bear, dr, elf);
    s.to('next_turn'); s.show('next turn'); lives(s); s.note(`poison: ${JSON.stringify(s.t.players.map((p: any) => [p.name, p.poison ?? p.counters?.poison]))}`); chars(s, bear); chars(s, dr); dmgOf(s, bear);
  },

  'R2-118': () => {
    const s = new Stage('R2-118', [{ battlefield: ['Reyhan, Last of the Abzan', 'Lab Dragon', ...n(4, 'Swamp'), ...n(4, 'Forest')], graveyard: ['Daring Fiendbonder'], hand: ['Collective Resistance', 'Toxic Deluge'] }, { battlefield: ['Lab Relic', 'Plains'], hand: ['Swords to Plowshares'] }]);
    ok(s);
    const re = bf(s, 'Reyhan, Last of the Abzan'), dr = bf(s, 'Lab Dragon'), rel = bf(s, 'Lab Relic', 1);
    s.setup({ type: 'counter', seat: 0, iid: re, kind: '+1/+1', delta: 3 });
    order(s);
    const fb = s.find('Daring Fiendbonder', 0, 'graveyard');
    s.abilities('Daring Fiendbonder');
    s.will(/target/i, [re]);
    s.use(fb, abIdx(s, fb), 0, { zone: 'graveyard', pay: ['Swamp', 'Swamp'] }); s.settle(); s.show('Fiendbonder resolved'); chars(s, re);
    give(s, 1); s.will(/target/i, [re], 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); give(s, 0);
    s.will(/mode|choose/i, (q: any) => { s.note(`modes: ${q.options?.join(' | ')}`); return { x: 1 } && q.options.map((o: string, i: number) => (/destroy target artifact|hexproof/i.test(o) ? String(i) : null)).filter((x: any) => x !== null); }, 0);
    s.will(/target/i, (q: any) => { s.note(`Resistance target question: ${q.text}: ${q.among?.map((i: string) => s.label(i)).join(', ')}`); return [q.among.includes(rel) && !/hexproof|creature/i.test(q.text) ? rel : q.among.includes(re) ? re : rel]; }, 0, true);
    s.put('Collective Resistance', 0, {}, { pay: n(3, 'Forest') }); s.show('Resistance cast'); lower(s); s.resolveTop(); s.show('Resistance resolved'); chars(s, re); s.settle(); s.show('Swords left the stack'); lives(s); chars(s, re);
    s.will(/life|X|value/i, 3, 0);
    s.will(/put .*counters|counters on|may/i, true, 0, true); s.will(/target/i, [dr], 0, true);
    s.rules = s.rules.filter((r) => !(r.always && String(r.when) === '/target/i' && r !== s.rules[s.rules.length - 1]));
    s.put('Toxic Deluge', 0, { x: 3 }, { pay: ['Swamp', 'Swamp', 'Forest'] }); s.show('Deluge cast'); lives(s); s.resolveTop(); s.show('Deluge resolved'); chars(s, dr); s.settle(); s.show('end'); lives(s); chars(s, dr);
  },

  'R2-119': () => {
    const s = new Stage('R2-119', [{ battlefield: ['Kaalia of the Vast'], hand: ['Gisela, the Broken Blade', 'Adeline, Resplendent Cathar'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }]);
    ok(s); order(s); s.will(/block with which/i, [], 1, true);
    const ka = bf(s, 'Kaalia of the Vast');
    s.attack([ka]); s.show('attack trigger'); give(s, 1); s.will(/target/i, [ka], 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); lower(s); s.resolveTop(); s.show('Bolt resolved');
    s.will(/put|onto the battlefield|may/i, (q: any) => { if (!q.among) return true; s.note(`Kaalia offers: ${q.among.map((i: string) => s.name(i)).join(', ')}`); return [q.among.find((i: string) => s.name(i) === 'Gisela, the Broken Blade')]; }, 0, true);
    s.settle(); s.show('Kaalia trigger resolved'); const gi = s.t.players[0].zones.battlefield.find((i) => /Gisela/.test(s.name(i))); if (gi) chars(s, gi);
    if (s.t.step === 'declare_attackers') s.block([]); s.show('after blocks');
    fin(s); s.show('after combat'); lives(s); step(s, 'end'); s.show('end step'); s.settle(); s.show('end'); lives(s);
  },

  'R2-120': () => {
    const s = new Stage('R2-120', [{ battlefield: ['Adeline, Resplendent Cathar', 'Lab Bear', 'Yavimaya, Cradle of Growth', ...n(3, 'Plains'), ...n(4, 'Island')], hand: ["Dollmaker's Shop // Porcelain Gallery"] }, { battlefield: ['Mountain'], hand: ["Nature's Claim"] }]);
    ok(s); order(s); s.will(/block with which/i, [], 1, true);
    const ad = bf(s, 'Adeline, Resplendent Cathar'), be = bf(s, 'Lab Bear'), mo = bf(s, 'Mountain', 1);
    s.put("Dollmaker's Shop // Porcelain Gallery", 0, { half: 0 }, { pay: ['Plains', 'Island'] }); s.settle(); s.show('Shop resolved');
    const room = s.t.players[0].zones.battlefield.find((i) => /Dollmaker|Porcelain/.test(s.name(i)))!;
    { const got = autoPayment({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 0, parseCost('{4}{W}{W}', 0), {}, {}); s.note(`autopay proposes: ${got?.map((g: any) => s.name(g.iid)).join(', ')}`); s.act({ kind: 'unlock', seat: 0, iid: room, door: 1, pay: { sources: (got ?? []).map((g: any) => ({ iid: g.iid, index: g.index, ...(g.color ? { color: g.color } : {}) })) } }, 'unlocks Porcelain Gallery'); s.replies(); }
    s.show('unlocked'); chars(s, ad); chars(s, be);
    s.attack([ad, be]); s.show('attack triggers'); s.settle(); s.show('triggers resolved'); for (const i of s.t.players[0].zones.battlefield.filter((x) => /Adeline|Bear|Human|Toy/.test(s.name(x)))) { chars(s, i); }
    give(s, 1); s.will(/target/i, [room], 1);
    s.put("Nature's Claim", 1); lower(s); s.settle(); s.show('Claim resolved'); lives(s); for (const i of s.t.players[0].zones.battlefield.filter((x) => /Adeline|Bear|Human|Toy/.test(s.name(x)))) chars(s, i);
    if (s.t.step === 'declare_attackers') s.block([]); fin(s); s.show('end'); lives(s);
  },

  'R2-121': () => {
    const s = new Stage('R2-121', [{ battlefield: ['Anzrag, the Quake-Mole', 'Ojer Kaslem, Deepest Growth'], library: ['Forest', 'Llanowar Elves', 'Island', 'Forest', 'Forest', 'Forest'] }, { battlefield: ['Lab Bear'] }]);
    ok(s); order(s);
    const an = bf(s, 'Anzrag, the Quake-Mole'), ka = bf(s, s.t.players[0].zones.battlefield.map((i) => s.name(i)).find((x) => /Kaslem/.test(x))!), ob = bf(s, 'Lab Bear', 1);
    let second = false;
    s.will(/block with which/i, [ob], 1); s.will(/blocks which/i, 'Anzrag', 1); s.will(/block with which/i, [], 1, true);
    const pick = (q: any) => { s.note(`Kaslem question (${q.kind}): ${q.text} :: ${(q.cards ?? q.among ?? []).map((i: string) => s.name(i)).join(', ')}${q.fit ? ` / fit: ${q.fit.map((i: string) => s.name(i)).join(', ')}` : ''} max ${q.max}`); const all = q.among ?? q.fit ?? []; const names = second ? ['Forest'] : ['Llanowar Elves', 'Island']; const got: string[] = []; for (const nm of names) { const x = all.find((i: string) => s.name(i) === nm && !got.includes(i)); if (x) got.push(x); } return q.kind === 'dig' ? { top: got, away: q.cards.filter((x: string) => !got.includes(x)) } : got; };
    s.will(/Kaslem|onto the battlefield|reveal/i, pick, 0, true);
    s.attack([an, ka]); s.show('attack'); if (s.t.step === 'declare_attackers') s.block([[ob, an]]); s.show('blocked (Anzrag trigger)'); s.resolveTop(); s.show('Anzrag trigger resolved'); chars(s, an); chars(s, ka);
    if (s.t.step === 'declare_blockers') step(s, 'combat_damage'); s.show('first combat damage'); lives(s); s.resolveTop(); s.show('Kaslem trigger resolved'); lib(s, 0, 6); s.settle(); s.show('after first combat triggers');
    second = true;
    const elf = s.t.players[0].zones.battlefield.find((i) => s.name(i) === 'Llanowar Elves');
    s.note(`step before second attack: ${s.t.step}`);
    if (elf) { s.note('try to attack with Llanowar Elves too'); s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: an, defender: 1 }, { iid: ka, defender: 1 }, { iid: elf, defender: 1 }] }, 'attacks with Anzrag, Kaslem, Elves'); s.replies(); s.show('after the try'); }
    s.attack([an, ka]); s.show('second attack'); if (s.t.step === 'declare_attackers') s.block([]);
    if (s.t.step === 'declare_blockers') step(s, 'combat_damage'); s.show('second combat damage'); lives(s); s.settle(); fin(s); s.show('end'); lives(s); lib(s, 0, 6);
  },

  'R2-122': () => {
    const s = new Stage('R2-122', [{ battlefield: ['Captain Kirk, Boldly Going', 'Shuttlecraft Galileo', 'Lab Bear', 'Lab Elf'], library: ['Forest', 'Forest', 'Island'] }, { battlefield: ['Lab Bear'] }]);
    ok(s); order(s);
    const kk = bf(s, 'Captain Kirk, Boldly Going'), ga = bf(s, 'Shuttlecraft Galileo'), be = bf(s, 'Lab Bear'), el = bf(s, 'Lab Elf'), ob = bf(s, 'Lab Bear', 1);
    s.setup({ type: 'counter', seat: 0, iid: ga, kind: 'charge', delta: 3 });
    const k = abIdx(s, ga);
    for (const [i, c] of [[1, be], [2, el]] as const) { s.will(/station|tap which/i, [c]); s.use(ga, k, 0, { pay: 'self' }); s.settle(); s.show(`station ${i}`); chars(s, ga); if (i === 1) { s.note('check: attack with Galileo now'); s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: ga, defender: 1 }] }, 'attacks with Galileo (test)'); s.show('after the test'); } }
    s.will(/search where/i, 0, 0); s.will(/search/i, (q: any) => (q.among ? [q.among.find((i: string) => s.name(i) === 'Island')] : true), 0, true);
    s.will(/target/i, (q: any) => { s.note(`Galileo trigger (${q.min}-${q.max}): ${q.among?.map((i: string) => s.label(i)).join(', ')}`); return [kk, ga].filter((x) => q.among.includes(x)).slice(0, q.max); }, 0, true);
    s.will(/block with which/i, [], 1, true);
    s.attack([kk, ga]); s.show('attack triggers'); s.settle(); s.show('triggers resolved'); chars(s, kk); chars(s, ga); hand(s);
    s.note(`step after the triggers: ${s.t.step}`);
    if (s.t.step === 'declare_attackers') { for (const [nm, a] of [['Kirk', kk], ['Galileo', ga]]) { if (s.t.step !== 'declare_attackers') break; s.note(`try to block ${nm}`); s.act({ kind: 'advance', seat: 0, until: 'declare_blockers', blockers: [{ blocker: ob, attacker: a }] }, `blocks: Lab Bear blocks ${nm}`); s.replies(); } if (s.t.step === 'declare_attackers') s.block([]); fin(s); }
    else s.note('the game went on past blocks by itself: Opp was never asked to block, so no block could be tried');
    s.show('main 2'); lives(s);
    s.land('Island'); s.show('Island played'); s.settle(); s.show('end'); for (const i of s.t.players[0].zones.battlefield.filter((x) => /Officer/.test(s.name(x)))) chars(s, i);
  },

  'R2-123': () => {
    const s = new Stage('R2-123', [{ battlefield: ['Voja, Jaws of the Conclave', 'Nightpack Ambusher', 'Doubling Season', 'Lab Elf'] }, { battlefield: ['Lab Bear'] }, {}, {}]);
    ok(s); order(s);
    const vo = bf(s, 'Voja, Jaws of the Conclave'), am = bf(s, 'Nightpack Ambusher'), el = bf(s, 'Lab Elf'), ob = bf(s, 'Lab Bear', 1);
    chars(s, vo); chars(s, am);
    s.will(/block with which/i, [ob], 1); s.will(/assign|divide/i, { divide: [2, 6] });
    s.attack([vo]); s.show('attack trigger'); s.settle(); s.show('trigger resolved'); chars(s, vo); chars(s, am); chars(s, el); hand(s);
    if (s.t.step === 'declare_attackers') s.block([[ob, vo]]); fin(s); s.show('after combat'); lives(s);
    step(s, 'end'); s.show('end step'); s.settle(); s.show('end'); for (const i of s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].isToken)) chars(s, i);
  },

  'R2-124': () => {
    const s = new Stage('R2-124', [{ battlefield: ['Skittering Precursor', 'Omarthis, Ghostfire Initiate', 'Scythecat Cub', 'Evolving Wilds'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }]);
    ok(s); order(s);
    const pr = bf(s, 'Skittering Precursor'), om = bf(s, 'Omarthis, Ghostfire Initiate'), cub = bf(s, 'Scythecat Cub'), ew = bf(s, 'Evolving Wilds'), dr = bf(s, 'Lab Dragon', 1), ob = bf(s, 'Lab Bear', 1);
    s.setup({ type: 'counter', seat: 0, iid: om, kind: '+1/+1', delta: 2 });
    chars(s, pr);
    s.will(/search/i, (q: any) => (q.among ? [q.among.find((i: string) => s.name(i) === 'Forest')] : true), 0, true);
    s.will(/target/i, [pr], 0, true);
    s.will(/counter|may/i, true, 0, true);
    s.use(ew, abIdx(s, ew), 0, { pay: 'self' }); s.show('Wilds sacrificed'); s.resolveTop(); s.show('Precursor trigger resolved'); s.resolveTop(); s.show('Wilds ability resolved'); s.resolveTop(); s.show('Cub trigger resolved'); s.settle(); s.show('Omarthis trigger resolved'); chars(s, pr); chars(s, om);
    s.note('the first block answer is the try: Lab Bear alone on Precursor');
    s.will(/block with which/i, [ob], 1); s.will(/blocks which/i, 'Precursor', 1); s.will(/block with which/i, [dr], 1); s.will(/blocks which/i, 'Omarthis', 1);
    s.attack([pr, om]); s.show('attack'); s.settle();
    if (s.t.step === 'declare_attackers') s.block([[dr, om]]); s.show('blocked'); if (s.t.step === 'declare_blockers') step(s, 'combat_damage'); s.show('after damage'); lives(s); s.settle(); fin(s); s.show('end'); lives(s);
    for (const i of s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].faceDown)) chars(s, i);
  },

  'R2-125': () => {
    const s = new Stage('R2-125', [{ battlefield: ['Errant and Giada', 'Lab Elf', ...n(6, 'Plains')], hand: ['Invasion of Gobakhan // Lightshield Array'], library: ["Archon of Sun's Grace"] }, { battlefield: ['Lab Bear', ...n(3, 'Mountain')], hand: ['Lightning Bolt', 'Mountain'] }, { battlefield: ['Lab Dragon'] }]);
    ok(s); order(s);
    const eg = bf(s, 'Errant and Giada'), el = bf(s, 'Lab Elf');
    s.will(/protect/i, (q: any) => (q.options ? Math.max(0, q.options.findIndex((o: string) => /Opp/.test(o))) : q.among ? [q.among[0]] : true), 0);
    s.will(/target.*(opponent|player)|player|opponent/i, ['p1'], 0);
    s.will(/exile a nonland/i, (q: any) => (q.kind === 'may' ? true : [q.among.find((i: string) => s.name(i) === 'Lightning Bolt') ?? q.among[0]]), 0);
    s.will(/exile|choose/i, (q: any) => { s.note(`Invasion's choice: ${q.text} [${q.among?.map((i: string) => s.name(i)).join(', ')}]`); return [q.among.find((i: string) => s.name(i) === 'Lightning Bolt') ?? q.among[0]]; }, 0);
    s.put('Invasion of Gobakhan // Lightshield Array', 0, {}, { pay: ['Plains', 'Plains'] }); s.settle(); s.show('Invasion resolved, trigger resolved');
    const inv = s.t.players[0].zones.battlefield.find((i) => /Gobakhan/.test(s.name(i)))!; chars(s, inv); s.note(`protector: ${JSON.stringify(s.t.cards[inv].chosen)}`);
    s.will(/block with which/i, [], 1, true); s.will(/block with which/i, [], 2, true);
    s.will(/cast.*transformed|Lightshield|cast it/i, (q: any) => (q.among ? [q.among[0]] : q.options ? 0 : true), 0);
    s.attack([[eg, s.name(inv)], [el, s.name(inv)]]); s.show('attacks the Invasion');
    s.note('check: Cara tries to block'); if (s.t.step === 'declare_attackers') { s.act({ kind: 'advance', seat: 0, until: 'declare_blockers', blockers: [{ blocker: bf(s, 'Lab Dragon', 2), attacker: eg }] }, 'blocks: Cara Lab Dragon blocks Errant and Giada'); s.replies(); }
    if (s.t.step === 'declare_attackers') s.block([]); if (s.t.step === 'declare_blockers') step(s, 'combat_damage'); s.show('after damage'); lives(s); s.settle(); s.show('Invasion trigger and Array resolved'); fin(s); s.show('main 2');
    const top = s.t.players[0].zones.library[0]; s.note(`top of your library: ${s.name(top)}`);
    s.put("Archon of Sun's Grace", 0, {}, { from: 'library', pay: n(4, 'Plains') }); s.settle(); s.show('Archon resolved');
    give(s, 1); const bolt = s.t.players[1].zones.exile.find((i) => s.name(i) === 'Lightning Bolt'); s.note(`Bolt in Opp exile: ${!!bolt}`);
    if (bolt) { s.note(`cost of the exiled Bolt for Opp: ${JSON.stringify(s.cost(bolt, 1)?.lines)}`); s.will(/target/i, 'p0', 1); s.put(bolt, 1, {}, { from: 'exile', pay: n(3, 'Mountain') }); }
    lower(s); s.settle(); s.show('Bolt resolved'); lives(s);
    step(s, 'end'); s.show('end step'); s.settle(); s.show('end'); chars(s, eg); chars(s, el); lives(s);
  },

  'R2-126': () => {
    const s = new Stage('R2-126', [{ battlefield: ['Raph & Mikey, Troublemakers', ...n(4, 'Forest')], hand: ['Michelangelo, Improviser', 'Forest'], library: ['Forest', 'Sol Ring', 'Llanowar Elves'] }, {}]);
    ok(s); order(s); s.will(/block with which/i, [], 1, true);
    const rm = bf(s, 'Raph & Mikey, Troublemakers');
    s.will(/onto the battlefield|reveal|put/i, (q: any) => { s.note(`question (${q.kind}): ${q.text} :: ${(q.cards ?? q.among ?? []).map((i: string) => s.name(i)).join(', ')}`); if (q.kind === 'dig') return { top: q.fit.slice(0, q.max), away: q.cards.filter((x: string) => !q.fit.slice(0, q.max).includes(x)) }; if (q.among) return q.among.slice(0, q.max); return true; }, 0);
    s.attack([rm]); s.show('attack trigger'); s.settle(); s.show('trigger resolved'); lib(s, 0, 3);
    s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all)');
    if (s.t.step === 'declare_attackers') s.block([]); give(s, 0); s.show('declare blockers');
    const a = alts(s, 'Michelangelo, Improviser');
    s.will(/return|unblocked/i, [rm]);
    s.put('Michelangelo, Improviser', 0, { alt: a[0]?.alt }, { pay: n(4, 'Forest') }); s.show('Michelangelo cast'); hand(s);
    lower(s); s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all)'); s.resolveTop(); s.show('Michelangelo resolved'); const mi = s.t.players[0].zones.battlefield.find((i) => /Michelangelo/.test(s.name(i))); if (mi) chars(s, mi);
    lower(s);
    s.will(/onto the battlefield|put|creature.*land|may/i, (q: any) => { s.note(`question (${q.kind}): ${q.text} :: ${(q.cards ?? q.among ?? []).map((i: string) => s.name(i)).join(', ')} max ${q.max}`); if (q.among) return q.among.filter((i: string) => ['Raph & Mikey, Troublemakers', 'Forest'].includes(s.name(i))).slice(0, q.max); return true; }, 0, true);
    fin(s); s.show('end'); lives(s); hand(s); const rm2 = s.t.players[0].zones.battlefield.find((i) => /Raph/.test(s.name(i))); if (rm2) chars(s, rm2);
  },

  'R2-127': () => {
    const s = new Stage('R2-127', [{ battlefield: ['Chandra, Spark Hunter', 'Colossal Plow', 'Skullclamp', 'Sram, Senior Edificer'], hand: ['Armed and Armored', 'Swords to Plowshares'] }, { battlefield: ['Lab Bear'] }]);
    ok(s); order(s); s.will(/block with which/i, [], 1, true);
    const ch = bf(s, 'Chandra, Spark Hunter'), pl = bf(s, 'Colossal Plow'), sc = bf(s, 'Skullclamp'), sr = bf(s, 'Sram, Senior Edificer'), ob = bf(s, 'Lab Bear', 1);
    s.setup({ type: 'counter', seat: 0, iid: ch, kind: 'loyalty', delta: s.t.cards[ch].counters.loyalty ? 0 : 4 }); s.setup({ type: 'tap', seat: 1, iids: [ob], tapped: true });
    s.use(ch, 2, 0, { pay: 'self' }); s.settle(); s.show('0 ability resolved'); chars(s, ch);
    s.will(/target/i, [pl], 0);
    step(s, 'beginning_of_combat'); s.show('combat trigger'); s.settle(); s.show('trigger resolved'); chars(s, pl);
    s.attack([pl, sr]); s.show('attack'); s.settle(); s.show('Plow trigger resolved'); lives(s);
    s.will(/Armed and Armored/i, (q: any) => { s.note(`Armed question (${q.kind}): ${q.text} :: ${(q.among ?? q.options ?? []).map((i: string) => (q.options ? i : s.label(i))).join(', ')}`); if (q.kind === 'may') return true; if (/Equipment to|which equipment|attach any/i.test(q.text)) return q.among?.includes(sc) ? [sc] : q.among.slice(0, q.max); return q.among?.includes(sr) ? [sr] : q.among?.includes(sc) ? [sc] : q.among ? q.among.slice(0, 1) : 0; }, 0, true);
    s.put('Armed and Armored', 0, {}, { pay: [] }); s.settle(); s.show('Armed and Armored resolved'); chars(s, sr); const v = s.t.players[0].zones.battlefield.find((i) => s.name(i) === 'Vehicle'); if (v) chars(s, v);
    if (s.t.step === 'declare_attackers') s.block([]); fin(s); s.show('main 2'); lives(s);
    s.will(/target/i, [ob], 0);
    s.put('Swords to Plowshares', 0, {}, { pay: [] }); s.settle(); s.show('end'); lives(s); chars(s, ch);
  },

  'R2-128': () => {
    const s = new Stage('R2-128', [{ battlefield: ['Twinflame Tyrant', 'The Rise of Sozin // Fire Lord Sozin', ...n(3, 'Mountain')], hand: ['Lightning Bolt'] }, { battlefield: ['Lab Bear'], graveyard: ['Bloodbraid Elf', 'Llanowar Elves'] }]);
    ok(s); order(s);
    const ty = bf(s, 'Twinflame Tyrant'), so = s.t.players[0].zones.battlefield.find((i) => /Sozin/.test(s.name(i)))!, ob = bf(s, 'Lab Bear', 1), be = s.find('Bloodbraid Elf', 1, 'graveyard'), le = s.find('Llanowar Elves', 1, 'graveyard');
    s.setup({ type: 'transform', seat: 0, iid: so }); chars(s, so);
    s.will(/block with which/i, [], 1, true);
    s.will(/choose X for/i, 5, 0);
    s.will(/pay|value of X|X =|how much/i, (q: any) => { s.note(`payment question (${q.kind}): ${q.text} ${q.max !== undefined ? `max ${q.max}` : ''}`); if (q.kind === 'number') return 5; if (q.kind === 'may') return true; if (q.kind === 'pay') { const m = s.all('Mountain').filter((i) => !s.t.cards[i].tapped).slice(0, 2); s.note('paying with the floating RRR and 2 Mountains'); return { sources: m.map((i) => ({ iid: i, index: 0 })) }; } return 0; }, 0, true);
    s.will(/target/i, (q: any) => { s.note(`target question (${q.min}-${q.max}): ${q.text} :: ${q.among?.map((i: string) => s.label(i)).join(', ')}`); return [be, le].filter((x) => q.among.includes(x)); }, 0);
    s.attack([so, ty]); s.show('attack'); s.settle(); s.show('firebending resolved');
    s.note('try: Lab Bear blocks Sozin'); if (s.t.step === 'declare_attackers') { s.act({ kind: 'advance', seat: 0, until: 'declare_blockers', blockers: [{ blocker: ob, attacker: so }] }, 'blocks: Lab Bear blocks Sozin'); s.replies(); }
    if (s.t.step === 'declare_attackers') s.block([]); if (s.t.step === 'declare_blockers') step(s, 'combat_damage'); s.show('combat damage'); lives(s); s.settle(); s.show('triggers resolved');
    fin(s); s.show('main 2'); s.will(/target/i, 'p1', 0);
    for (const i of [be, le]) s.note(`${s.name(i)}: zone ${s.zoneOf(i)}, owner ${s.t.players[s.t.cards[i].owner].name}, controller ${s.t.players[s.t.cards[i].controller].name} (the board below lists a permanent under its owner)`);
    s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.settle(); s.show('end'); lives(s);
  },

  'R2-129': () => {
    const s = new Stage('R2-129', [{ battlefield: ['The Seriema', 'Captain Kirk, Boldly Going', 'Mutavault', 'Plains'].map((x) => (x === 'The Seriema' ? 'Planet Killer' : x)), library: ['Forest', 'Forest', 'Island'] }, { battlefield: ['Mutavault', ...n(3, 'Mountain')] }]);
    ok(s); order(s);
    const pk = bf(s, 'Planet Killer'), kk = bf(s, 'Captain Kirk, Boldly Going'), mv = bf(s, 'Mutavault'), om = bf(s, 'Mutavault', 1);
    s.will(/search where/i, 0, 0); s.will(/search/i, (q: any) => (q.among ? [q.among.find((i: string) => s.name(i) === 'Island')] : true), 0, true);
    s.use(mv, 1, 0, { pay: ['Plains'] }); s.settle(); s.show('your Mutavault animated'); chars(s, mv); chars(s, pk);
    step(s, 'beginning_of_combat');
    s.note('try: attack with Kirk and Mutavault only'); s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: kk, defender: 1 }, { iid: mv, defender: 1 }] }, 'attacks with Kirk and Mutavault'); s.replies();
    s.will(/block with which/i, [om], 1); s.will(/blocks which/i, 'Captain Kirk', 1);
    s.attack([pk, kk, mv]); s.show('attack'); s.act({ kind: 'hold', seat: 1, mode: 'all' }, 'raises a hand (hold all)'); s.resolveTop(); s.act({ kind: 'hold', seat: 1, mode: 'all' }, 'raises a hand again (hold all)'); s.show('Kirk trigger resolved'); give(s, 1);
    s.use(om, 1, 1, { pay: ['Mountain'] }); s.act({ kind: 'hold', seat: 1, mode: 'all' }, 'raises a hand again (hold all)'); s.resolveTop(); s.show('Opp Mutavault animated'); chars(s, om);
    lower(s); if (s.t.step === 'declare_attackers') s.block([[om, kk]]); s.show('blocked'); if (s.t.step === 'declare_blockers') step(s, 'combat_damage'); s.show('after damage'); lives(s); chars(s, pk); s.settle(); s.show('trigger resolved'); chars(s, pk); fin(s); s.show('end'); lives(s); hand(s);
  },

  'R2-130': () => {
    const s = new Stage('R2-130', [{ battlefield: ['Ragavan, Nimble Pilferer', 'Lab Relic', ...n(7, 'Mountain')], hand: ['Depthshaker Titan'] }, {}, {}, { library: ['Lightning Bolt'] }]);
    ok(s); order(s); for (const i of [1, 2, 3]) s.will(/block with which/i, [], i, true);
    const rg = bf(s, 'Ragavan, Nimble Pilferer'), rl = bf(s, 'Lab Relic');
    s.will(/target/i, (q: any) => { s.note(`Titan trigger (${q.min}-${q.max}): ${q.among?.map((i: string) => s.label(i)).join(', ')}`); return [rl]; }, 0);
    s.put('Depthshaker Titan', 0, {}, { pay: n(7, 'Mountain') }); s.settle(); s.show('Titan and trigger resolved'); const ti = bf(s, 'Depthshaker Titan'); chars(s, rl); chars(s, ti); chars(s, rg);
    s.attack([[rl, 1], [ti, 2], [rg, 3]]); s.show('attack triggers'); s.settle(); s.show('melee resolved'); chars(s, rl); chars(s, ti); chars(s, rg);
    if (s.t.step === 'declare_attackers') s.block([]); if (s.t.step === 'declare_blockers') step(s, 'combat_damage'); s.show('combat damage'); lives(s); s.settle(); s.show('Ragavan trigger resolved'); fin(s); s.show('main 2');
    const tr = s.t.players[0].zones.battlefield.find((i) => s.name(i) === 'Treasure')!;
    if (tr) { chars(s, tr); s.use(tr, abIdx(s, tr, (a) => a.kind === 'activated'), 0, { pay: 'self', color: 'R' }); s.show('Treasure sacrificed'); }
    const bolt = s.t.players[3].zones.exile.find((i) => s.name(i) === 'Lightning Bolt'); s.note(`Bolt in Dani's exile: ${!!bolt}`);
    if (bolt) { s.will(/target/i, 'p1', 0); s.put(bolt, 0, {}, { from: 'exile', pay: [] }); s.settle(); s.show('Bolt resolved'); lives(s); }
    step(s, 'end'); s.show('end step'); s.settle(); s.show('end'); lives(s);
  },

  'R2-131': () => {
    const s = new Stage('R2-131', [{ battlefield: ['Fear of Missing Out', 'Ragavan, Nimble Pilferer', 'Island', 'Mountain', 'Mountain'], hand: ['Sokenzan, Crucible of Defiance'], graveyard: ['Wonder', 'Lightning Bolt', 'Finale of Devastation'] }, { battlefield: ['Lab Bear'] }]);
    ok(s); order(s); s.will(/block with which/i, [], 1, true);
    const fe = bf(s, 'Fear of Missing Out'), ob = bf(s, 'Lab Bear', 1), so = s.find('Sokenzan, Crucible of Defiance', 0, 'hand');
    s.use(so, 1, 0, { zone: 'hand', pay: ['Island', 'Mountain', 'Mountain'] }); s.show('channel activated'); hand(s); s.settle(); s.show('channel resolved');
    const sp = s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Spirit'); for (const i of sp) chars(s, i); chars(s, fe);
    s.will(/target/i, (q: any) => { s.note(`Fear trigger choices: ${q.among?.map((i: string) => s.label(i)).join(', ')}`); return [fe]; }, 0);
    s.will(/attack Opp with which/i, [fe], 0);
    s.attack([fe, ...sp]); s.show('attack trigger'); s.settle(); s.show('trigger resolved'); for (const i of [fe, ...sp]) chars(s, i);
    s.note(`step: ${s.t.step}`);
    if (s.t.step === 'declare_attackers') { s.note('try: Lab Bear blocks Fear of Missing Out'); s.act({ kind: 'advance', seat: 0, until: 'declare_blockers', blockers: [{ blocker: ob, attacker: fe }] }, 'blocks: Lab Bear blocks Fear of Missing Out'); s.replies(); if (s.t.step === 'declare_attackers') s.block([]); }
    else s.note('Opp was not asked to block');
    if (s.t.step === 'declare_blockers') step(s, 'combat_damage'); s.show('first combat damage'); lives(s); s.note(`step: ${s.t.step}`);
    if (s.t.step === 'beginning_of_combat') { s.attack([fe]); s.show('second attack'); s.settle(); s.show('after second attack'); if (s.t.step === 'declare_attackers') s.block([]); } else s.note('the second combat was already played (see the attack question above)'); fin(s); s.show('end'); lives(s);
  },

  'R2-132': () => {
    const s = new Stage('R2-132', [{ battlefield: ['Scythecat Cub', 'Lab Bear', 'Lightning Greaves', 'Evolving Wilds', 'Evolving Wilds'], hand: ['Forest'] }, { battlefield: ['Lab Bear'] }]);
    ok(s); order(s);
    const cub = bf(s, 'Scythecat Cub'), be = bf(s, 'Lab Bear'), gr = bf(s, 'Lightning Greaves'), ob = bf(s, 'Lab Bear', 1), [w1, w2] = s.all('Evolving Wilds');
    s.will(/search/i, (q: any) => (q.among ? [q.among.find((i: string) => s.name(i) === 'Forest')] : true), 0, true);
    const tg = (label: string, x: string) => s.will(/choose a target for Scythecat/i, (q: any) => { s.note(`Cub trigger choices: ${q.among?.map((i: string) => s.label(i)).join(', ')}; answering ${label}`); return [x]; }, 0);
    tg('Cub', cub); s.land('Forest'); s.settle(); s.show('first landfall'); chars(s, cub);
    const eq = abIdx(s, gr);
    s.will(/equip|attach|choose a target for Lightning Greaves/i, [cub], 0); s.use(gr, eq, 0, { pay: 'self' }); s.settle(); s.show('Greaves on Cub'); chars(s, cub);
    tg('Cub', cub); tg('Lab Bear', be); s.use(w1, abIdx(s, w1), 0, { pay: 'self' }); s.resolveTop(); s.show('second landfall trigger on the stack'); s.settle(); s.show('second landfall'); chars(s, cub); chars(s, be);
    s.will(/choose a target for Lightning Greaves/i, [be], 0); s.use(gr, eq, 0, { pay: 'self' }); s.settle(); s.show('Greaves on Lab Bear'); chars(s, cub); chars(s, be);
    tg('Cub', cub); s.use(w2, abIdx(s, w2), 0, { pay: 'self' }); s.resolveTop(); s.show('third landfall trigger on the stack'); s.settle(); s.show('third landfall'); chars(s, cub); chars(s, be);
    s.will(/block with which/i, [ob], 1); s.will(/assign|divide/i, { divide: [2, 2] });
    s.attack([cub]); if (s.t.step === 'declare_attackers') s.block([[ob, cub]]); fin(s); s.show('end'); lives(s);
  },

  'R2-133': () => {
    const s = new Stage('R2-133', [{ battlefield: ["Archon of Sun's Grace", 'Tuvasa the Sunlit', ...n(3, 'Plains'), 'Island', 'Island'], hand: ['The Restoration of Eiganjo // Architect of Restoration', 'Favorable Winds'], library: ['Forest', 'Forest', 'Plains'] }, { battlefield: ['Lab Bear', 'Forest'], hand: ["Nature's Claim"] }, {}]);
    ok(s); order(s, /Restoration|search|Pegasus/i, /Tuvasa|draw/i); s.will(/block with which/i, [], 2, true);
    const ar = bf(s, "Archon of Sun's Grace"), tu = bf(s, 'Tuvasa the Sunlit'), ob = bf(s, 'Lab Bear', 1);
    s.will(/search where/i, 0, 0); s.will(/search/i, (q: any) => (q.among ? [q.among.find((i: string) => s.name(i) === 'Plains')] : true), 0, true);
    s.put('The Restoration of Eiganjo // Architect of Restoration', 0, {}, { pay: n(3, 'Plains') }); s.show('Restoration cast, trigger'); hand(s); s.resolveTop(); s.show('after the top item'); hand(s); s.settle(); s.show('everything resolved'); hand(s);
    s.put('Favorable Winds', 0, {}, { pay: n(2, 'Island') }); s.show('Winds cast'); s.settle(); s.show('Winds and constellation resolved'); hand(s); chars(s, tu); chars(s, ar);
    for (const i of s.t.players[0].zones.battlefield.filter((x) => /Pegasus/.test(s.name(x)))) chars(s, i);
    s.will(/block with which/i, [ob], 1); s.will(/blocks which/i, 'Tuvasa', 1);
    s.attack([ar, tu]); s.act({ kind: 'hold', seat: 1, mode: 'all' }, 'raises a hand (hold all)'); if (s.t.step === 'declare_attackers') s.block([[ob, tu]]); s.show('blocked'); at(s, 1, 'combat_damage'); s.show('after damage, Opp has priority'); lives(s); dmgOf(s, tu, ob);
    s.will(/target/i, (q: any) => [q.among.find((i: string) => s.name(i) === 'Favorable Winds')], 1);
    s.put("Nature's Claim", 1, {}, { pay: ['Forest'] }); lower(s); s.settle(); s.show('Claim resolved'); lives(s); chars(s, ar); dmgOf(s, tu);
  },

  'R2-134': () => {
    const s = new Stage('R2-134', [{ battlefield: ['Goldlust Triad', 'Mountain'], graveyard: ['Flamewake Phoenix'] }, { battlefield: ['Lab Bear'] }]);
    ok(s); order(s); s.will(/block with which/i, [], 1, true);
    const tr = bf(s, 'Goldlust Triad'), ph = s.find('Flamewake Phoenix', 0, 'graveyard');
    s.will(/pay/i, (q: any) => { s.note(`question (${q.kind}): ${q.text}`); return q.kind === 'pay' && q.mana ? (s as any).payFor(q) : true; }, 0);
    s.note('the first attack answer is the try: Goldlust Triad alone');
    s.will(/attack Opp with which/i, [tr], 0); s.will(/attack Opp with which/i, [tr, ph], 0);
    step(s, 'beginning_of_combat'); s.show('Phoenix trigger'); s.settle(); s.show('after the trigger and the attack'); chars(s, ph); fin(s); s.show('end'); lives(s);
    for (const i of s.t.players[0].zones.battlefield.filter((x) => /Treasure|Phoenix/.test(s.name(x)))) chars(s, i);
  },

  'R2-135': () => {
    const s = new Stage('R2-135', [{ battlefield: ['Ultima, Origin of Oblivion', 'Oketra the True', 'Mountain', 'Mountain', 'Mountain', 'Plains', 'Plains'], hand: ['Sokenzan, Crucible of Defiance'] }, {}]);
    ok(s); order(s); s.will(/block with which/i, [], 1, true);
    const ul = bf(s, 'Ultima, Origin of Oblivion'), ok_ = bf(s, 'Oketra the True'), [m1, m2, m3] = s.all('Mountain'), so = s.find('Sokenzan, Crucible of Defiance', 0, 'hand');
    s.note(`channel: trying with 2 Mountains`);
    s.use(so, 1, 0, { zone: 'hand', pay: ['Mountain', 'Mountain'] }); s.show('channel activated'); s.settle(); s.show('channel resolved');
    const sp = s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Spirit');
    const third = [m1, m2, m3].find((i) => !s.t.cards[i].tapped)!;
    s.will(/target/i, (q: any) => { s.note(`Ultima trigger choices: ${q.among?.map((i: string) => `${s.label(i)}${i === third ? ' (the untapped one)' : ''}`).join(', ')}`); return [third]; }, 0);
    s.attack([ul, ok_, ...sp]); s.show('attack trigger'); s.settle(); s.show('trigger resolved'); chars(s, third);
    if (s.t.step === 'declare_attackers') s.block([]); fin(s); s.show('main 2'); lives(s);
    { const g = autoPayment({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 0, parseCost('{C}', 0), {}, { exclude: s.t.players[0].zones.battlefield.filter((i) => i !== third) })?.[0]; s.note(`mana source the pay sheet offers on the blighted land: ${JSON.stringify(g)}`); if (g) { s.act({ kind: 'activate', seat: 0, iid: third, index: g.index, pay: { sources: [] } }, 'taps the blighted Mountain for mana'); s.replies(); } chars(s, third); s.show('blighted land tapped'); s.note(`pool: ${JSON.stringify(s.snap?.pool)} tied: ${JSON.stringify(s.snap?.tied)}`); }
    for (const i of s.all('Plains')) { s.act({ kind: 'activate', seat: 0, iid: i, index: 0, pay: { sources: [] } }, 'taps Plains'); s.replies(); }
    s.note(`pool: ${JSON.stringify(s.snap?.pool)}`);
    s.use(ok_, abIdx(s, ok_), 0, { pay: [] }); s.show('Oketra activated'); s.settle(); s.show('end'); lives(s);
    for (const i of s.t.players[0].zones.battlefield.filter((x) => s.name(x) === 'Warrior')) chars(s, i);
  },

  'R2-136': () => {
    const s = new Stage('R2-136', [{ battlefield: ['Ilharg, the Raze-Boar'], hand: ['Bloodbraid Elf'] }, { battlefield: ['Lab Dragon', 'Swamp', 'Mountain'], hand: ['Terminate'] }]);
    ok(s); order(s);
    const il = bf(s, 'Ilharg, the Raze-Boar'), dr = bf(s, 'Lab Dragon', 1), be = s.find('Bloodbraid Elf', 0, 'hand');
    s.will(/put a creature card|onto the battlefield/i, (q: any) => (q.among ? [be] : true), 0);
    s.will(/block with which/i, [dr], 1);
    s.will(/blocks which/i, 'Ilharg', 1);
    s.attack([il]); s.show('attack trigger'); s.settle(); s.show('Ilharg trigger resolved'); chars(s, be);
    if (s.t.step === 'declare_attackers') s.block([[dr, il]]); s.show('blocked'); s.note(`step: ${s.t.step}`); give(s, 1);
    s.will(/target/i, [il], 1);
    s.will(/library|third/i, (q: any) => { s.note(`question (${q.kind}): ${q.text} ${q.options?.join(' | ') ?? ''}`); return q.kind === 'may' ? true : q.options ? Math.max(0, q.options.findIndex((o: string) => /library|third|yes/i.test(o))) : q.among?.slice(0, 1); }, 0, true);
    s.put('Terminate', 1, {}, { pay: ['Swamp', 'Mountain'] }); lower(s); s.resolveTop(); s.show('Terminate resolved'); s.settle(); s.show('death trigger resolved'); lib(s, 0, 4);
    fin(s); s.show('after combat'); lives(s); dmgOf(s, dr); step(s, 'end'); s.show('end step'); s.settle(); s.show('end'); hand(s);
  },

  'R2-137': () => {
    const s = new Stage('R2-137', [{ battlefield: ['Yarus, Roar of the Old Gods', ...n(3, 'Forest')], hand: ['Experiment Twelve'] }, { battlefield: ['Swamp', ...n(3, 'Mountain')], hand: ['Terminate'] }]);
    ok(s); order(s, /Yarus/i, /Experiment/i); s.will(/block with which/i, [], 1, true);
    const ya = bf(s, 'Yarus, Roar of the Old Gods'), ex = s.find('Experiment Twelve', 0, 'hand');
    s.put('Experiment Twelve', 0, { faceDown: 'disguise' }, { pay: n(3, 'Forest') }); s.settle(); s.show('face-down creature resolved'); chars(s, ex); hand(s);
    s.attack([ya, ex]); s.show('attack'); s.settle(); if (s.t.step === 'declare_attackers') s.block([]); if (s.t.step === 'declare_blockers') step(s, 'combat_damage'); s.show('combat damage'); lives(s); s.settle(); s.show('draw trigger resolved'); hand(s); fin(s); s.show('main 2'); hand(s);
    give(s, 1);
    s.will(/target/i, [ex], 1); s.will(/ward|pay/i, (q: any) => { s.note(`question to ${s.t.players[s.snap!.pending!.seat].name} (${q.kind}): ${q.text}`); return q.kind === 'pay' && q.mana ? (s as any).payFor(q) : true; }, 1);
    s.put('Terminate', 1, {}, { pay: ['Swamp', 'Mountain'] }); s.show('Terminate cast, ward'); lower(s); s.resolveTop(); s.show('after the ward trigger'); s.resolveTop(); s.show('Terminate resolved'); chars(s, ex); s.resolveTop(); s.show('Yarus death trigger resolved'); chars(s, ex); s.settle(); s.show('end'); chars(s, ex); chars(s, ya);
  },

  'R2-138': () => {
    const s = new Stage('R2-138', [{ battlefield: ['The Restoration of Eiganjo // Architect of Restoration', ...n(5, 'Plains')], hand: ['Cave of the Frost Dragon'] }, { battlefield: ['Lab Bear'] }]);
    ok(s); order(s);
    const sg = s.t.players[0].zones.battlefield.find((i) => /Restoration/.test(s.name(i)))!, cv = s.find('Cave of the Frost Dragon', 0, 'hand'), ob = bf(s, 'Lab Bear', 1);
    s.setup({ type: 'counter', seat: 0, iid: sg, kind: 'lore', delta: 1 });
    s.t = { ...s.t, step: 'upkeep' }; s.note('(script) the step is set to your upkeep of turn 3');
    s.will(/discard/i, (q: any) => { s.note(`question (${q.kind}): ${q.text}`); return q.kind === 'may' ? true : [cv]; }, 0, true);
    s.will(/target/i, (q: any) => { s.note(`target question: ${q.text} :: ${q.among?.map((i: string) => s.label(i)).join(', ')}`); return [cv]; }, 0);
    s.act({ kind: 'advance', seat: 0, until: 'draw' }, 'draws for the turn'); s.replies(); hand(s);
    s.act({ kind: 'advance', seat: 0, until: 'main1' }, 'goes to main phase 1'); s.replies(); s.show('main 1, chapter II');
    s.settle(); s.show('chapter II resolved'); hand(s);
    s.will(/with which creatures/i, [], 0, true); s.will(/with which creatures/i, [], 1);
    s.to('next_turn'); s.show("Opp's turn 4");
    s.to('next_turn'); s.show('turn 5'); s.settle(); s.show('chapter III resolved');
    const ar = s.t.players[0].zones.battlefield.find((i) => /Architect/.test(s.name(i)) && i !== cv)!; if (ar) chars(s, ar);
    s.use(cv, 2, 0, { pay: n(5, 'Plains') }); s.settle(); s.show('Cave animated'); chars(s, cv);
    if (ar) { s.note('try: attack with Architect too'); s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: cv, defender: 1 }, { iid: ar, defender: 1 }] }, 'attacks with Cave and Architect'); s.replies(); }
    s.will(/block with which/i, [], 1); s.attack([cv]); s.settle(); if (s.t.step === 'declare_attackers') s.block([]); fin(s); s.show('after the attack'); lives(s);
    s.rules = s.rules.filter((r) => !/creatures/.test(String(r.when)));
    s.will(/with which creatures/i, [ob], 1); s.will(/block with which/i, (q: any) => [ar], 0);
    s.to('next_turn'); s.show('turn 6'); if (s.t.step !== 'declare_attackers' && s.t.step !== 'declare_blockers') s.attack([ob], 0);
    if (s.t.step === 'declare_attackers') s.block([[ar, ob]]); s.show('blocked'); s.settle(); s.show('block trigger resolved'); if (s.t.step === 'declare_blockers') step(s, 'main2'); s.settle(); s.show('end'); lives(s); dmgOf(s, ar, ob);
  },

});
