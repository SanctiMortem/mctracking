// @ts-nocheck
import { Stage, play } from '../stage';
import { altCosts } from '../../../engine/altCosts';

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
    s.use(cl, eq, 0, { pay: ['Yavimaya, Cradle of Growth'] }); s.settle(); s.show('Clamp on Kyoshi'); chars(s, ky);
    s.will(/target/i, [yav], 0);
    step(s, 'beginning_of_combat'); s.show('combat trigger'); s.settle(); s.show('earthbend resolved'); chars(s, yav);
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [] }, 'attacks with nothing'); s.replies(); if (s.t.step !== 'main2') step(s, 'main2'); s.show('main phase 2');
    s.will(/equip|attach|target/i, [yav]);
    s.use(cl, eq, 0, { pay: ['Yavimaya, Cradle of Growth'] }); s.settle(); s.show('Clamp on Yavimaya'); chars(s, yav); chars(s, ky);
    give(s, 1);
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
    s.will(/block with which/i, [ob], 1); s.will(/assign|divide/i, { divide: [2, 12] });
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
    s.will(/Sunbird|cast|reveal/i, (q: any) => { s.note(`Sunbird question: ${q.text} [${q.among?.map((i: string) => s.name(i)).join(', ') ?? q.options?.join(' | ')}]`); return q.among ? [q.among.find((i: string) => s.name(i) === 'Lightning Bolt')] : q.options ? Math.max(0, q.options.findIndex((o: string) => /Bolt/.test(o))) : true; });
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

});
