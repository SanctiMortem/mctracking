// @ts-nocheck
import { Stage, play } from '../stage';
import { altCosts } from '../../../engine/altCosts';
import { parseCost } from '../../../engine/mana';
import { autoPayment } from '../../../engine/manaSources';

const n = (k: number, c: string) => Array(k).fill(c) as string[];
const step = (s: Stage, until: string) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until: until as never }, `goes to ${until}`); s.replies(); return s; };
const hand = (s: Stage, seat = 0) => s.note(`${s.t.players[seat].name} hand: ${s.t.players[seat].zones.hand.map((i) => s.name(i)).join(', ') || 'empty'} (${s.t.players[seat].zones.hand.length})`);
const lib = (s: Stage, seat = 0, k = 6) => s.note(`${s.t.players[seat].name} library from top: ${s.t.players[seat].zones.library.slice(0, k).map((i) => s.name(i)).join(', ')} … bottom 3: ${s.t.players[seat].zones.library.slice(-3).map((i) => s.name(i)).join(', ')} (${s.t.players[seat].zones.library.length} cards)`);
const chars = (s: Stage, name: string, seat = 0) => { let i; try { i = s.t.cards[name] ? name : s.findAny(name, seat, 'battlefield'); } catch (e) { s.note(`${name}: not on the battlefield`); return; } s.note(`${s.name(i)} chars: ${JSON.stringify(s.chars(i))}; tapped ${s.t.cards[i].tapped}; counters ${JSON.stringify(s.t.cards[i].counters)}`); };
const lives = (s: Stage) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}`).join(', ')}`);
const dmgOf = (s: Stage, ...ids: string[]) => ids.forEach((i) => s.note(`${s.name(i)}: zone ${s.zoneOf(i)}, damage marked ${(s.t.cards[i] as any)?.damage ?? (s.snap?.overlay as any)?.damage?.[i] ?? 0}`));
const bf = (s: Stage, name: string, seat = 0) => s.find(name, seat, 'battlefield');
const byName = (s: Stage, re: RegExp, seat = 0, zone = 'battlefield') => s.t.players[seat].zones[zone].find((i: string) => re.test(s.name(i)))!;
/** Answers trigger ordering: first regex = put on the stack first (bottom). */
const order = (s: Stage, ...res: RegExp[]) => s.will(/order your/i, (q: any) => { const rank = (l: string) => { const k = res.findIndex((r) => r.test(l)); return k < 0 ? res.length : k; }; return [...q.items].sort((a, b) => rank(a.label) - rank(b.label)).map((i) => i.id); }, undefined, true);
const ok = (s: Stage) => { s.will(/^Combat damage/, (q: any) => (q.kind === 'choose_option' ? 0 : q.preset), undefined, true); s.will(/search where/i, 0, undefined, true); return s; };
/** The nth ability of a permanent or card whose record matches. */
const ab = (s: Stage, iid: string, re: RegExp, nth = 0) => { const list = s.behaviourOf(s.t.cards[iid].defId)!.faces[s.t.cards[iid].faceIndex ?? 0].abilities.map((a: any, i: number) => (a.kind === 'activated' && re.test(JSON.stringify(a)) ? i : -1)).filter((i: number) => i >= 0); if (list[nth] === undefined) s.note(`(script) no ability ${re} on ${s.name(iid)}`); return list[nth]; };
/** Give `seat` priority now: they raise a hand and the others pass. */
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
const fin = (s: Stage, until = 'main2') => { lower(s); s.settle(); if (['declare_attackers', 'declare_blockers', 'combat_damage', 'first_strike_damage'].includes(s.t.step!)) step(s, until); s.settle(); return s; };
const alts = (s: Stage, name: string, seat = 0, zone = 'hand') => { const i = s.findAny(name, seat, zone as never); const a = altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, seat, i); s.note(`other ways to cast ${name} offered: ${JSON.stringify(a.map((x: any) => [x.alt, x.mana, x.label]))}`); return a; };
const aim = (s: Stage, label: string, pick: (q: any) => string[], seat?: number) => s.will(/target/i, (q: any) => { s.note(`${label} choices: ${q.among?.map((i: string) => s.label(i)).join(', ')}`); return pick(q); }, seat);
/** Try a cast aimed at something: the answer is given as said, and a refusal stays in the transcript. */
play({
  'R2-139': () => {
    const s = ok(new Stage('R2-139', [{ battlefield: ['Birds of Paradise', "Caretaker's Talent", 'Tannuk, Steadfast Second', ...n(7, 'Plains'), 'Mountain'], hand: ['Raise the Alarm', 'Boros Charm'] }, { battlefield: ['Lab Dragon'] }]));
    order(s);
    const bi = bf(s, 'Birds of Paradise'), ct = bf(s, "Caretaker's Talent"), dr = bf(s, 'Lab Dragon', 1);
    const sold = () => s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Soldier');
    s.put('Raise the Alarm', 0, {}, { pay: n(2, 'Plains') }); s.resolveTop(); s.show('Raise the Alarm resolved'); hand(s); s.settle(); s.show('Talent trigger resolved'); hand(s);
    s.abilities("Caretaker's Talent");
    s.will(/target/i, (q: any) => { s.note(`level 2 trigger choices: ${q.among?.map((i: string) => s.label(i)).join(', ')}`); return [sold()[0]]; }, 0);
    s.use(ct, ab(s, ct, /./, 0), 0, { pay: ['Plains'] }); s.settle(); s.show('level 2'); hand(s);
    s.use(ct, ab(s, ct, /./, 1), 0, { pay: n(4, 'Plains') }); s.settle(); s.show('level 3'); hand(s); for (const i of sold()) chars(s, i); chars(s, bi);
    const [A, B, C] = sold();
    s.will(/block with which/i, [dr], 1); s.will(/blocks which/i, (q: any) => 0, 1);
    s.attack([A, B, C]); s.show('attack'); s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all)'); if (s.t.step === 'declare_attackers') s.block([[dr, A]]); s.note(`A is ${A}, B ${B}, C ${C}; blocked attacker must be ${A}`); give(s, 0); s.show('blocks');
    s.will(/choose 1 for Boros Charm/i, { modes: [2] }, 0); s.will(/target/i, [A], 0);
    s.put('Boros Charm', 0, {}, { pay: ['Mountain', 'Birds of Paradise:W'] }); s.show('Charm cast'); lower(s); s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all)'); s.resolveTop(); s.show('Charm resolved'); chars(s, A);
    lower(s); s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all)'); step(s, 'combat_damage'); s.show('first combat damage step (if stopped here)'); lives(s); dmgOf(s, dr, A);
    fin(s); s.show('end'); lives(s); dmgOf(s, dr, A, B, C); hand(s);
  },

  'R2-140': () => {
    const s = ok(new Stage('R2-140', [{ battlefield: ['Ingris Stingerquill', 'Ojer Axonil, Deepest Might // Temple of Power', 'Scheming Silvertongue // Sign in Blood', 'Swamp', 'Swamp'] }, {}, {}]));
    order(s);
    const ax = byName(s, /Axonil/), sv = byName(s, /Silvertongue/);
    for (const i of [1, 2]) s.will(/block with which/i, [], i, true);
    s.attack([[ax, 1], [sv, 2]]); s.show('attack triggers'); s.resolveTop(); s.show('first trigger resolved'); lives(s); s.resolveTop(); s.show('second trigger resolved'); lives(s); hand(s, 2);
    s.settle(); if (s.t.step === 'declare_attackers') s.block([]); fin(s); s.show('main 2 and Silvertongue trigger resolved'); lives(s); chars(s, sv);
    s.note(`Silvertongue's designation: ${JSON.stringify(s.t.cards[sv].chosen ?? null)}; in exile: ${Object.keys(s.t.cards).filter((i) => s.zoneOf(i) === 'exile').map((i) => s.name(i)).join(', ') || 'nothing'} (a prepare spell is cast through the prepared permanent)`);
    s.will(/target/i, 'p2', 0); s.put(sv, 0, {}, { from: 'battlefield', pay: ['Swamp', 'Swamp'] }); s.show('copy cast'); s.settle(); s.show('copy resolved'); lives(s); hand(s, 2); chars(s, sv); s.note(`designation now: ${JSON.stringify(s.t.cards[sv].chosen ?? null)}`);
    s.note('try: cast the copy a second time'); s.put(sv, 0, {}, { from: 'battlefield', pay: [] }); s.show('after the second try');
  },

  'R2-141': () => {
    const s = ok(new Stage('R2-141', [{ battlefield: ['Miirym, Sentinel Wyrm', 'Tannuk, Steadfast Second', ...n(8, 'Island')], hand: ['Ancient Silver Dragon', ...n(7, 'Forest')] }, {}, {}], { rng: () => 0.5 / 20 }));
    order(s); s.will(/roll a d20/i, 1, 0, true); for (const i of [1, 2]) s.will(/block with which/i, [], i, true);
    s.put('Ancient Silver Dragon', 0, {}, { pay: n(8, 'Island') }); s.resolveTop(); s.show('Dragon resolved'); s.settle(); s.show('Miirym trigger resolved');
    const ds = s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Ancient Silver Dragon'), card = ds.find((i) => !s.t.cards[i].isToken)!, tok = ds.find((i) => s.t.cards[i].isToken)!;
    for (const i of ds) chars(s, i);
    s.attack([[card, 1], [tok, 2]]); s.show('attack'); if (s.t.step === 'declare_attackers') s.block([]); s.show('after blocks'); if (s.t.step === 'declare_blockers') step(s, 'combat_damage'); s.show('combat damage'); lives(s); s.settle(); fin(s); s.show('main 2'); lives(s); hand(s);
    step(s, 'end'); s.settle(); s.show('end step'); s.to('next_turn'); s.show('after cleanup'); hand(s);
  },

  'R2-142': () => {
    const s = ok(new Stage('R2-142', [{ battlefield: ['The Legend of Kyoshi // Avatar Kyoshi', 'Secret Tunnel', 'Forest'], hand: ['Forest', 'Forest'], library: ['Forest'] }, { battlefield: ['Lab Bear', 'Swamp', 'Swamp'], hand: ['Infernal Grasp'] }]));
    order(s);
    const sg = byName(s, /Kyoshi/), tn = bf(s, 'Secret Tunnel'), ob = bf(s, 'Lab Bear', 1);
    s.setup({ type: 'counter', seat: 0, iid: sg, kind: 'lore', delta: 1 });
    s.t = { ...s.t, step: 'upkeep' }; s.note('(script) the step is set to your upkeep of turn 3');
    s.will(/target/i, (q: any) => { s.note(`chapter II choices: ${q.among?.map((i: string) => s.label(i)).join(', ')}`); return [tn]; }, 0);
    s.act({ kind: 'advance', seat: 0, until: 'draw' }, 'draws for the turn'); s.replies(); hand(s);
    s.act({ kind: 'advance', seat: 0, until: 'main1' }, 'goes to main phase 1'); s.replies(); s.show('main 1, chapter II on the stack'); s.settle(); s.show('chapter II resolved'); hand(s); chars(s, tn); s.abilities('Secret Tunnel');
    s.will(/block with which/i, [ob], 1); s.attack([tn]); s.show('attack');
    if (s.t.step === 'declare_attackers') { s.note('try: Lab Bear blocks Secret Tunnel'); s.act({ kind: 'advance', seat: 0, until: 'declare_blockers', blockers: [{ blocker: ob, attacker: tn }] }, 'blocks: Lab Bear blocks Secret Tunnel'); s.replies(); if (s.t.step === 'declare_attackers') s.block([]); }
    fin(s); s.show('main 2'); lives(s);
    give(s, 1); s.will(/target/i, [tn], 1);
    s.put('Infernal Grasp', 1, {}, { pay: ['Swamp', 'Swamp'] }); lower(s); s.resolveTop(); s.show('Grasp resolved'); lives(s); s.settle(); s.show('return trigger resolved'); const t2 = byName(s, /Secret Tunnel/); if (t2) chars(s, t2);
  },

  'R2-143': () => {
    const s = ok(new Stage('R2-143', [{ battlefield: ['Lab Bear', 'Forest'], hand: ['Noble Hierarch'] }, { battlefield: ['Lab Bear', 'Mountain'], hand: ['Lightning Bolt'] }]));
    order(s);
    const be = bf(s, 'Lab Bear'), ob = bf(s, 'Lab Bear', 1);
    s.put('Noble Hierarch', 0, {}, { pay: ['Forest'] }); s.settle(); s.show('Hierarch resolved');
    const nh = bf(s, 'Noble Hierarch'); chars(s, nh); s.abilities('Noble Hierarch');
    s.note('try: tap the Hierarch for mana'); s.act({ kind: 'activate', seat: 0, iid: nh, index: ab(s, nh, /add_mana/), color: 'G', pay: { sources: [] } }, 'taps Noble Hierarch for G'); s.replies(); s.show('after the try');
    s.will(/block with which/i, [ob], 1);
    s.attack([be]); s.show('attack, exalted'); give(s, 1); s.will(/target/i, [nh], 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); lower(s); s.resolveTop(); s.show('Bolt resolved'); s.resolveTop(); s.show('exalted resolved'); chars(s, be);
    if (s.t.step === 'declare_attackers') s.block([[ob, be]]); fin(s); s.show('after combat'); lives(s); dmgOf(s, be, ob); s.to('next_turn'); s.show('next turn'); chars(s, be); dmgOf(s, be);
  },

  'R2-144': () => {
    const s = ok(new Stage('R2-144', [{ battlefield: ['Scythecat Cub', 'Survey Mechan', ...n(3, 'Forest'), 'Mountain', 'Mountain', 'Secret Tunnel'], hand: ['Evolving Wilds'], library: ['Forest', 'Plains'] }, { battlefield: ['Lab Bear'] }]));
    order(s);
    const me = bf(s, 'Survey Mechan'), cub = bf(s, 'Scythecat Cub'), ob = bf(s, 'Lab Bear', 1);
    const tg = () => s.will(/target.*Scythecat|Scythecat.*target/i, (q: any) => { s.note(`Cub trigger choices: ${q.among?.map((i: string) => s.label(i)).join(', ')}`); return [me]; }, 0);
    s.will(/search/i, (q: any) => (q.among ? [q.among.find((i: string) => s.name(i) === 'Plains')] : true), 0, true);
    s.will(/block with which/i, [], 1, true);
    tg(); s.land('Evolving Wilds'); s.settle(); s.show('first landfall resolved'); chars(s, me);
    s.attack([me]); s.show('attack'); s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all)'); if (s.t.step === 'declare_attackers') s.block([]); give(s, 0); s.show('declare blockers');
    const ew = bf(s, 'Evolving Wilds'); tg();
    s.use(ew, ab(s, ew, /sacrifice/), 0, { pay: 'self' }); lower(s); s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all)'); s.resolveTop(); s.show('Wilds resolved, landfall on the stack'); s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all)'); s.resolveTop(); s.show('second landfall resolved'); chars(s, me);
    fin(s); s.show('main 2'); lives(s); s.abilities('Survey Mechan'); s.note(`untapped lands: ${s.t.players[0].zones.battlefield.filter((i) => !s.t.cards[i].tapped && /Forest|Mountain|Tunnel|Plains/.test(s.name(i))).map((i) => s.name(i)).join(', ')}`);
    s.will(/target/i, (q: any) => { s.note(`Mechan ability target question: ${q.text} :: ${q.among?.map((i: string) => s.label(i)).join(', ')}`); const opp = q.among.find((i: string) => s.label(i) === 'Opp'), you = q.among.find((i: string) => s.label(i) === 'You'); return [/draw|gain|player/i.test(q.text) && !/damage|any target/i.test(q.text) ? you : opp]; }, 0, true);
    s.use(me, ab(s, me, /sacrifice/), 0, { pay: ['Forest', 'Forest', 'Forest', 'Mountain', 'Mountain', 'Secret Tunnel'] }); s.show('Mechan activated'); s.note(`lands tapped: ${s.t.players[0].zones.battlefield.filter((i) => s.t.cards[i].tapped).map((i) => s.name(i)).join(', ')}`); s.settle(); s.show('end'); lives(s); hand(s);
  },

  'R2-145': () => {
    const s = ok(new Stage('R2-145', [{ battlefield: ['Ingris Stingerquill', 'Sword of the Animist', ...n(3, 'Mountain'), 'Swamp', 'Swamp'], graveyard: ['Undead Sprinter'], hand: ['Lightning Bolt'], library: ['Swamp'] }, { battlefield: ['Lab Elf'] }, {}, { battlefield: ['Lab Bear'] }]));
    order(s);
    const sw = bf(s, 'Sword of the Animist'), elf = bf(s, 'Lab Elf', 1), ob = bf(s, 'Lab Bear', 3), sp = s.find('Undead Sprinter', 0, 'graveyard');
    s.note('try: cast Undead Sprinter before anything has died'); alts(s, 'Undead Sprinter', 0, 'graveyard'); s.put('Undead Sprinter', 0, {}, { from: 'graveyard', pay: ['Mountain', 'Swamp'] }); s.show('after the try');
    const early = (s.snap?.stack.items ?? []).length > 0; s.note(`stack after the try: ${(s.snap?.stack.items ?? []).length} object(s)`);
    if (early) { s.note('CHANGED: the cast was accepted before anything had died; it is let resolve here, then the Bolt is cast, and there is no second cast'); s.settle(); s.show('Sprinter resolved'); chars(s, sp); }
    s.will(/target/i, [elf], 0); s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.settle(); s.show('Bolt resolved'); chars(s, sp);
    if (!early) { const a = alts(s, 'Undead Sprinter', 0, 'graveyard'); s.put('Undead Sprinter', 0, a[0] ? { alt: a[0].alt } : {}, { from: 'graveyard', pay: ['Mountain', 'Swamp'] }); s.settle(); s.show('Sprinter resolved'); chars(s, sp); }
    s.will(/equip|attach|target/i, [sp], 0); s.use(sw, ab(s, sw, /attach/), 0, { pay: ['Mountain', 'Swamp'] }); s.settle(); s.show('equipped'); chars(s, sp);
    s.will(/search|basic land/i, (q: any) => (q.among ? [q.among.find((i: string) => s.name(i) === 'Swamp')] : true), 0, true);
    s.will(/block with which/i, [ob], 3); s.will(/divide/i, (q: any) => { const tot = Number(/divide .*?'s (\d+) damage/.exec(q.text)?.[1] ?? 4); s.note(`lethal 2 to the Bear, the rest (${tot - 2}) to Dani`); return [2, tot - 2]; });
    for (const i of [1, 2]) s.will(/block with which/i, [], i, true);
    s.attack([[sp, 3]]); s.show('attack triggers'); s.resolveTop(); s.show('first trigger resolved'); lives(s); s.resolveTop(); s.show('second trigger resolved'); lives(s);
    if (s.t.step === 'declare_attackers') s.block([[ob, sp]]); fin(s); s.show('after combat'); lives(s); dmgOf(s, sp, ob);
  },

  'R2-146': () => {
    const s = ok(new Stage('R2-146', [{ battlefield: ['Fynn, the Fangbearer', 'Contaminant Grafter', 'Dragon Sniper'], hand: ['Forest', 'Forest'], library: ['Lab Relic'] }, { battlefield: ['Lab Bear'] }]));
    order(s, /Grafter|proliferate/i, /Fynn/i);
    const gr = bf(s, 'Contaminant Grafter'), sn = bf(s, 'Dragon Sniper'), ob = bf(s, 'Lab Bear', 1);
    s.will(/proliferate/i, (q: any) => { s.note(`proliferate choices: ${q.among?.map((i: string) => s.label(i)).join(', ')}`); return [q.among.find((i: string) => s.label(i) === 'Opp')]; }, 0);
    s.land('Forest'); s.settle();
    s.will(/block with which/i, [ob], 1); s.will(/blocks which/i, 'Contaminant', 1); s.will(/assign|divide/i, { divide: [2, 3] });
    s.attack([gr, sn]); s.show('attack'); if (s.t.step === 'declare_attackers') s.block([[ob, gr]]); if (s.t.step === 'declare_blockers') step(s, 'combat_damage'); s.show('combat damage, triggers'); lives(s); s.note(`poison: ${JSON.stringify(s.t.players.map((p: any) => [p.name, p.poison ?? p.counters?.poison]))}`);
    s.resolveTop(); s.show('first trigger resolved'); s.note(`poison: ${JSON.stringify(s.t.players.map((p: any) => [p.name, p.poison ?? p.counters?.poison]))}`); s.settle(); fin(s); s.show('both resolved'); s.note(`poison: ${JSON.stringify(s.t.players.map((p: any) => [p.name, p.poison ?? p.counters?.poison]))}`); chars(s, sn); hand(s);
    s.will(/put a land|onto the battlefield|Forest|may/i, (q: any) => { s.note(`question (${q.kind}): ${q.text}`); return q.among ? [q.among.find((i: string) => s.name(i) === 'Forest')] : true; }, 0, true);
    step(s, 'end'); s.show('end step'); s.settle(); s.show('end'); hand(s); lives(s);
  },

  'R2-147': () => {
    const s = ok(new Stage('R2-147', [{ battlefield: ['Mountain', 'Mountain'], hand: ['Ragavan, Nimble Pilferer'] }, { library: ['Elegant Parlor'] }, {}, {}]));
    order(s); for (const i of [1, 2, 3]) s.will(/block with which/i, [], i, true);
    const a = alts(s, 'Ragavan, Nimble Pilferer');
    s.put('Ragavan, Nimble Pilferer', 0, { alt: a.find((x: any) => /dash/i.test(x.alt))?.alt ?? a[0]?.alt }, { pay: n(2, 'Mountain') }); s.settle(); s.show('Ragavan resolved'); const rg = bf(s, 'Ragavan, Nimble Pilferer'); chars(s, rg);
    s.attack([[rg, 1]]); s.show('attack'); if (s.t.step === 'declare_attackers') s.block([]); if (s.t.step === 'declare_blockers') step(s, 'combat_damage'); s.show('combat damage'); lives(s); s.settle(); fin(s); s.show('main 2');
    const pa = s.t.players[1].zones.exile.find((i) => /Parlor/.test(s.name(i))); s.note(`Parlor in Opp's exile: ${!!pa}; your own library top untouched:`); lib(s, 0, 3);
    if (pa) { s.note('try: play the exiled Elegant Parlor'); s.act({ kind: 'play_land', seat: 0, iid: pa }, 'plays Elegant Parlor from exile'); s.replies(); s.note('try: cast it'); s.put(pa, 0, {}, { from: 'exile', pay: [] }); s.show('after the tries'); }
    step(s, 'end'); s.show('end step'); s.settle(); s.show('end'); hand(s);
  },


  'R2-148': () => {
    const s = ok(new Stage('R2-148', [{ battlefield: ['Overlord of the Hauntwoods', 'Forest', 'Forest', 'Forest'] }, { battlefield: ['Island', 'Island'], hand: ['Colossal Skyturtle'] }]));
    order(s);
    const ov = bf(s, 'Overlord of the Hauntwoods'), sk = s.find('Colossal Skyturtle', 1, 'hand');
    s.attack([ov]); s.show('attack trigger on the stack'); give(s, 1); s.abilities(sk);
    s.will(/target/i, [ov], 1); s.use(sk, ab(s, sk, /"bounce"/), 1, { zone: 'hand', pay: ['Island', 'Island'] }); s.show('channel activated'); lower(s); s.resolveTop(); s.show('channel resolved'); s.settle(); s.show('attack trigger resolved');
    const lands = () => s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Everywhere'); for (const i of lands()) chars(s, i);
    fin(s); s.show('after combat'); lives(s); hand(s);
    const a = alts(s, 'Overlord of the Hauntwoods');
    s.put('Overlord of the Hauntwoods', 0, { alt: a.find((x: any) => /impend/i.test(x.alt))?.alt ?? a[0]?.alt }, { pay: n(3, 'Forest') }); s.resolveTop(); s.show('Overlord resolved'); s.settle(); s.show('enter trigger resolved'); chars(s, ov); for (const i of lands()) chars(s, i);
    step(s, 'end'); s.show('end step'); s.settle(); s.show('impending resolved'); chars(s, ov);
  },

  'R2-149': () => {
    const s = ok(new Stage('R2-149', [{ battlefield: ['Field of the Dead', 'Plains', 'Mountain', 'High Market', 'Command Tower', 'Secret Tunnel'], hand: ['Forest', 'Boros Charm'] }, { battlefield: ['Forest', 'Forest', 'Forest', 'Swamp', 'Swamp'], hand: ['Beast Within', 'Infernal Grasp'] }]));
    order(s);
    const fd = bf(s, 'Field of the Dead');
    s.land('Forest'); s.show('Field trigger');
    give(s, 1); s.will(/target/i, [fd], 1); s.put('Beast Within', 1, {}, { pay: n(3, 'Forest') }); s.show('Beast Within cast');
    give(s, 0); s.will(/choose 1 for Boros Charm/i, { modes: [1] }, 0); s.put('Boros Charm', 0, {}, { pay: ['Mountain', 'Plains'] }); s.show('Charm cast');
    lower(s); s.resolveTop(); s.show('Boros Charm resolved'); s.resolveTop(); s.show('Beast Within resolved'); s.resolveTop(); s.show('Field trigger resolved'); s.settle();
    const z = s.t.players[0].zones.battlefield.find((i) => /Zombie/.test(s.name(i)));
    if (z) { chars(s, z); give(s, 1); s.will(/target/i, [z], 1); s.put('Infernal Grasp', 1, {}, { pay: ['Swamp', 'Swamp'] }); lower(s); s.settle(); s.show('Grasp resolved'); lives(s); }
    else s.note('no Zombie token');
  },

  'R2-150': () => {
    const s = ok(new Stage('R2-150', [{ battlefield: ['Nissa, Who Shakes the World', 'Forest'], hand: ["Sazh's Chocobo"], library: n(5, 'Forest') }, { battlefield: ['Mountain', 'Forest', 'Forest', 'Forest'], hand: ['Lightning Bolt', 'Beast Within'] }]));
    order(s);
    const ni = bf(s, 'Nissa, Who Shakes the World'), fo = bf(s, 'Forest'), om = bf(s, 'Mountain', 1);
    { const have = Number((s.t.cards[ni].counters as any).loyalty ?? 0); s.setup({ type: 'counter', seat: 0, iid: ni, kind: 'loyalty', delta: 8 - have }); }
    s.note(`Nissa loyalty at the start: ${JSON.stringify(s.t.cards[ni].counters)}`);
    s.act({ kind: 'activate', seat: 0, iid: fo, index: ab(s, fo, /add_mana/) ?? 0, pay: { sources: [] } }, 'taps the Forest for mana'); s.replies(); s.show('Forest tapped'); s.note(`pool: ${JSON.stringify(s.snap?.pool)}`);
    s.put("Sazh's Chocobo", 0, {}, { pay: [] }); s.settle(); s.show('Chocobo resolved'); s.note(`pool: ${JSON.stringify(s.snap?.pool)}`);
    const ch = bf(s, "Sazh's Chocobo");
    s.will(/search/i, (q: any) => { s.note(`search question: ${q.text} (up to ${q.max ?? q.upTo})`); return (q.among ?? []).filter((i: string) => s.name(i) === 'Forest').slice(0, 3); }, 0, true);
    s.abilities('Nissa, Who Shakes the World');
    s.use(ni, ab(s, ni, /search_library/), 0); s.show('ultimate activated'); s.resolveTop(); s.show('ultimate resolved'); s.settle(); s.show('landfall resolved'); chars(s, ch);
    const nf = s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Forest' && i !== fo); for (const i of nf.slice(0, 1)) chars(s, i);
    give(s, 1); s.will(/target/i, [ch], 1); s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); lower(s); s.settle(); s.show('Bolt resolved'); dmgOf(s, ch); chars(s, ch);
    give(s, 1); s.will(/target/i, [nf[0]], 1); s.put('Beast Within', 1, {}, { pay: n(3, 'Forest') }); lower(s); s.settle(); s.show('Beast Within resolved'); s.note(`targeted Forest is now in: ${s.zoneOf(nf[0])}`);
  },

  'R2-151': () => {
    const s = ok(new Stage('R2-151', [{ battlefield: ['Lab Elf', ...n(7, 'Island')], hand: ['Cyclonic Rift'] }, { battlefield: ['Survey Mechan', 'Colossal Skyturtle', 'Forest', 'Forest', 'Forest'], command: ['Fynn, the Fangbearer'], hand: ['Dragon Sniper'] }]));
    order(s); s.to('next_turn'); s.note('(script) Opp was reached by passing your turn 3, so Opp has drawn a Forest and is in turn 4'); s.show('start of the line');
    const fy = s.find('Fynn, the Fangbearer', 1, 'command'), me = bf(s, 'Survey Mechan', 1), sk = bf(s, 'Colossal Skyturtle', 1);
    s.put(fy, 1, {}, { from: 'command', pay: ['Forest', 'Forest'] }); s.settle(); s.show('Fynn resolved');
    s.put('Dragon Sniper', 1, {}, { pay: ['Forest'] }); s.show('Sniper on the stack'); give(s, 0);
    const a = alts(s, 'Cyclonic Rift');
    s.will(/command/i, (q: any) => { s.note(`question to ${s.t.players[q.seat]?.name ?? q.seat} (${q.kind}): ${q.text}`); return q.among ? [q.among[0]] : true; }, undefined, true);
    s.put('Cyclonic Rift', 0, { alt: a.find((x: any) => /overload/i.test(x.alt))?.alt ?? a[0]?.alt }, { pay: n(7, 'Island') }); s.show('Rift cast'); lower(s); s.resolveTop(); s.show('Rift resolved'); s.settle(); s.show('Sniper resolved');
    hand(s, 1); s.note(`Fynn is in: ${s.zoneOf(fy)}; command tax: ${JSON.stringify((s.t as any).commanderTax ?? (s.t.cards[fy] as any).castCount ?? (s.snap?.overlay as any)?.commanderCasts ?? null)}`);
    s.note(`what casting Fynn from the command zone would cost now:`); s.note(JSON.stringify(s.cost(fy, 1)?.lines));
  },

  'R2-152': () => {
    const s = ok(new Stage('R2-152', [{ battlefield: ['Raphael, Ninja Destroyer', 'Mountain', 'Mountain'], hand: ['Volcanic Spite', 'Ojer Axonil, Deepest Might // Temple of Power', 'Mountain'], library: ['Lab Relic'] }, { battlefield: ['Lab Elf'] }, {}]));
    order(s);
    const ra = bf(s, 'Raphael, Ninja Destroyer'), elf = bf(s, 'Lab Elf', 1), ax = byName(s, /Axonil/, 0, 'hand'), mt = s.find('Mountain', 0, 'hand');
    s.will(/bottom/i, (q: any) => { s.note(`question (${q.kind}): ${q.text}`); return q.among ? [mt] : true; }, 0, true);
    s.will(/target/i, [ra], 0); s.put('Volcanic Spite', 0, {}, { pay: n(2, 'Mountain') }); s.resolveTop(); s.show('Spite resolved'); hand(s); dmgOf(s, ra); s.resolveTop(); s.show('enrage resolved'); s.note(`pool: ${JSON.stringify(s.snap?.pool)}`);
    s.will(/block with which/i, [], 1); s.will(/block with which/i, [elf], 1); s.will(/blocks which/i, 'Raphael', 1);
    s.attack([[ra, 1]]); s.show('attack'); if (s.t.step === 'declare_attackers') { s.note('try: Opp declares no block'); s.block([]); s.show('after no block'); if (s.t.step === 'declare_attackers') s.block([[elf, ra]]); } s.show('blocks');
    if (s.t.step === 'declare_blockers') step(s, 'combat_damage'); s.show('combat damage'); s.settle(); fin(s); s.show('main 2'); lives(s); s.note(`pool: ${JSON.stringify(s.snap?.pool)}`);
    s.put(ax, 0, {}, { pay: [] }); s.settle(); s.show('Axonil cast'); s.note(`pool: ${JSON.stringify(s.snap?.pool)}`);
  },

  'R2-153': () => {
    const s = ok(new Stage('R2-153', [{ battlefield: ['Atla Palani, Nest Tender', 'Lab Elf', ...n(7, 'Mountain')], hand: ['Etali, Primal Conqueror // Etali, Primal Sickness'], library: ['Forest', 'Shields of Velis Vel', 'Mountain', 'Lab Bear'] }, { library: ['Forest', 'Lightning Bolt'] }]));
    order(s);
    const at_ = bf(s, 'Atla Palani, Nest Tender'), elf = bf(s, 'Lab Elf'), et = byName(s, /Etali/, 0, 'hand');
    s.will(/cast|choose|spell/i, (q: any) => { s.note(`question (${q.kind}): ${q.text} :: ${q.among?.map((i: string) => s.label(i)).join(', ') ?? ''}`); if (/target/i.test(q.text)) return q.among?.includes(elf) && !/player/i.test(q.text) ? [elf] : ['p0']; const pick = (re: RegExp) => q.among?.find((i: string) => re.test(s.name(i))); return q.among ? [pick(/Lightning Bolt/), pick(/Shields/)].filter(Boolean) : true; }, 0, true);
    s.will(/target which player/i, 'p0', 0); s.put(et, 0, {}, { pay: n(7, 'Mountain') }); s.resolveTop(); s.show('Etali resolved'); s.resolveTop(); s.show('Etali trigger resolved'); lib(s, 0, 4);
    s.resolveTop(); s.show('first of the free spells resolved'); chars(s, et); chars(s, at_); chars(s, elf); s.resolveTop(); s.show('second resolved'); s.resolveTop(); s.show('Atla trigger resolved'); s.settle();
    const be = s.t.players[0].zones.battlefield.find((i) => s.name(i) === 'Lab Bear'); if (be) chars(s, be); lib(s, 0, 4);
    for (const p of [0, 1]) s.note(`${s.t.players[p].name} exile: ${s.t.players[p].zones.exile.map((i) => s.name(i)).join(', ') || 'nothing'}; graveyard: ${s.t.players[p].zones.graveyard.map((i) => s.name(i)).join(', ') || 'nothing'}`);
  },


  'R2-154': () => {
    const s = ok(new Stage('R2-154', [{ battlefield: ['Beast Whisperer', 'Forest', 'Swamp', 'Swamp'], hand: ['Spore Frog', 'Unexpected Fangs'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }]));
    order(s);
    const bw = bf(s, 'Beast Whisperer');
    s.will(/sacrifice/i, false, 0, true);
    s.put('Spore Frog', 0, {}, { pay: ['Forest'] }); s.show('Frog cast, trigger'); give(s, 1); s.will(/target/i, [bw], 1); s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast');
    give(s, 0); s.will(/target/i, [bw], 0); s.put('Unexpected Fangs', 0, {}, { pay: ['Swamp', 'Swamp'] }); s.show('Fangs cast'); lower(s);
    s.resolveTop(); s.show('after 1st resolution'); chars(s, bw); s.resolveTop(); s.show('after 2nd'); dmgOf(s, bw); s.resolveTop(); s.show('after 3rd'); hand(s); s.resolveTop(); s.show('after 4th'); s.settle(); hand(s);
    s.attack([bw]); if (s.t.step === 'declare_attackers') s.block([]); fin(s); s.show('after combat'); lives(s);
  },

  'R2-155': () => {
    const s = ok(new Stage('R2-155', [{ battlefield: ['Threefold Thunderhulk', 'Plains', 'Plains', ...n(4, 'Island')], hand: ['Momentary Blink'] }, { battlefield: ['Mountain', 'Mountain'], hand: ['Volcanic Spite', 'Forest'] }]));
    order(s);
    const th = bf(s, 'Threefold Thunderhulk'), mb = s.find('Momentary Blink', 0, 'hand');
    s.setup({ type: 'counter', seat: 0, iid: th, kind: '+1/+1', delta: 3 }); chars(s, th);
    s.will(/bottom/i, (q: any) => { s.note(`question to ${s.t.players[q.seat]?.name} (${q.kind}): ${q.text}`); return q.among ? [] : false; }, 1, true);
    give(s, 1); s.will(/target/i, [th], 1); s.put('Volcanic Spite', 1, {}, { pay: ['Mountain', 'Mountain'] }); s.show('Spite cast');
    give(s, 0); s.will(/target/i, [th], 0); s.put('Momentary Blink', 0, {}, { pay: ['Plains', 'Plains'] }); s.show('Blink cast'); lower(s);
    s.resolveTop(); s.show('Blink resolved'); chars(s, th); s.resolveTop(); s.show('enter trigger resolved'); s.resolveTop(); s.show('Spite resolved'); dmgOf(s, th); hand(s, 1); s.settle();
    const a = alts(s, 'Momentary Blink', 0, 'graveyard'); s.will(/target/i, [th], 0);
    s.put('Momentary Blink', 0, { alt: a.find((x: any) => /flashback/i.test(x.alt))?.alt ?? a[0]?.alt }, { from: 'graveyard', pay: n(4, 'Island') }); s.show('flashback cast'); s.settle(); s.show('end'); chars(s, th); s.note(`Momentary Blink is in: ${s.zoneOf(mb)}`); hand(s, 1);
  },

  'R2-156': () => {
    const s = ok(new Stage('R2-156', [{ battlefield: ['Yedora, Grave Gardener', 'Wilderness Reclamation', 'Spore Frog', 'Forest', 'Forest'], hand: ['Beast Within'] }, { battlefield: ['Lab Relic'] }]));
    order(s);
    const fr = bf(s, 'Spore Frog'), rl = bf(s, 'Lab Relic', 1), forests = () => s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Forest' && i !== fr);
    step(s, 'end'); s.show('end step, Reclamation trigger'); give(s, 0);
    s.will(/Yedora|face down|may/i, true, 0);
    s.use(fr, ab(s, fr, /sacrifice/), 0, { pay: 'self' }); s.show('Frog activated'); s.resolveTop(); s.show('Frog ability resolved'); give(s, 0); s.resolveTop(); s.show('Yedora resolved'); chars(s, fr); give(s, 0);
    s.abilities(fr);
    s.will(/target/i, [rl], 0); s.put('Beast Within', 0, {}); s.note(`tapped after paying: ${[...forests(), fr].map((i) => `${s.name(i)} (${i}) ${s.t.cards[i].tapped}`).join(', ')}`); s.show('Beast Within cast'); s.resolveTop(); s.show('Beast Within resolved'); give(s, 0); s.resolveTop(); s.show('Reclamation resolved'); for (const i of [...forests(), fr]) s.note(`${s.name(i)} (${i}) tapped: ${s.t.cards[i]?.tapped}`);
  },

  'R2-157': () => {
    const s = ok(new Stage('R2-157', [{ battlefield: ['Lathril, Blade of the Elves', 'Ozolith, the Shattered Spire', ...n(3, 'Forest')], hand: ["Archdruid's Charm"] }, { battlefield: ['Lab Bear', 'Lab Elf', 'High Market'] }]));
    order(s);
    const la = bf(s, 'Lathril, Blade of the Elves'), ob = bf(s, 'Lab Bear', 1), oe = bf(s, 'Lab Elf', 1), hm = bf(s, 'High Market', 1);
    s.will(/choose 1 for Archdruid/i, { modes: [1] }, 0); s.will(/target.*Archdruid|Archdruid.*target/i, (q: any) => { s.note(`Charm target question: ${q.text} :: ${q.among?.map((i: string) => s.label(i)).join(', ')}`); return [q.among.includes(la) ? la : ob]; }, 0, true);
    s.put("Archdruid's Charm", 0, {}, { pay: n(3, 'Forest') }); s.show('Charm cast'); give(s, 1);
    s.will(/sacrifice/i, [ob], 1); s.use(hm, ab(s, hm, /gain_life/), 1); s.show('Market activated'); lower(s); s.resolveTop(); s.show('Market resolved'); lives(s); s.resolveTop(); s.show('Charm resolved'); chars(s, la); s.settle();
    s.will(/block with which/i, [oe], 1); s.will(/block with which/i, [], 1); s.will(/blocks which/i, 'Lathril', 1);
    s.attack([la]); s.show('attack'); if (s.t.step === 'declare_attackers') { s.note('try: Lab Elf blocks alone'); s.block([[oe, la]]); s.show('after the try'); if (s.t.step === 'declare_attackers') s.block([]); }
    if (s.t.step === 'declare_blockers') step(s, 'combat_damage'); s.show('combat damage'); s.settle(); fin(s); s.show('end'); lives(s); for (const i of s.t.players[0].zones.battlefield.filter((x) => /Elf Warrior/.test(s.name(x))).slice(0, 1)) chars(s, i); chars(s, la);
  },

  'R2-158': () => {
    const s = ok(new Stage('R2-158', [{ battlefield: ['Malcolm, Alluring Scoundrel', 'Lab Elf', 'Abandoned Air Temple', ...n(5, 'Plains')], hand: ['Swords to Plowshares'] }, { battlefield: ['Island', 'Island', 'Island'], hand: ["Tishana's Tidebinder"] }]));
    order(s);
    const ma = bf(s, 'Malcolm, Alluring Scoundrel'), elf = bf(s, 'Lab Elf'), tm = bf(s, 'Abandoned Air Temple');
    s.will(/block with which/i, [], 1, true);
    s.attack([ma]); if (s.t.step === 'declare_attackers') s.block([]); if (s.t.step === 'declare_blockers') step(s, 'combat_damage'); s.show('combat damage, Malcolm trigger'); lives(s); give(s, 1);
    s.will(/target/i, (q: any) => { s.note(`Tidebinder trigger question: ${q.text} :: ${q.among?.map((i: string) => s.label(i)).join(', ')}`); return [q.among[0]]; }, 1);
    s.put("Tishana's Tidebinder", 1, {}, { pay: n(3, 'Island') }); s.show('Tidebinder cast'); lower(s); s.act({ kind: 'hold', seat: 1, mode: 'all' }, 'raises a hand (hold all)'); s.resolveTop(); s.show('Tidebinder entered'); lower(s); s.resolveTop(); s.show('Tidebinder trigger resolved'); chars(s, ma); hand(s); s.settle(); fin(s); s.show('main 2'); hand(s); chars(s, ma);
    const tb = bf(s, "Tishana's Tidebinder", 1);
    s.use(tm, ab(s, tm, /counter/), 0, { pay: n(4, 'Plains') }); s.settle(); s.show('Temple resolved'); chars(s, ma); chars(s, elf); chars(s, tb, 1);
    s.will(/target/i, [tb], 0); s.put('Swords to Plowshares', 0, {}, { pay: ['Plains'] }); s.settle(); s.show('Swords resolved'); lives(s); chars(s, ma); s.abilities(ma);
  },

  'R2-159': () => {
    const s = ok(new Stage('R2-159', [{ battlefield: ['Kaalia of the Vast', 'Reconnaissance'], hand: ['Lab Dragon'] }, { battlefield: ['Plains', 'Swamp'], hand: ['Fracture'] }]));
    order(s);
    const ka = bf(s, 'Kaalia of the Vast'), rc = bf(s, 'Reconnaissance'), dr = s.find('Lab Dragon', 0, 'hand');
    s.will(/Kaalia.*(put|choose)|onto the battlefield/i, (q: any) => (q.among ? [dr] : true), 0, true);
    s.will(/block with which/i, [], 1, true);
    s.attack([ka]); s.show('Kaalia trigger'); s.settle(); s.show('trigger resolved'); chars(s, dr); if (s.t.step === 'declare_attackers') s.block([]); s.show('after blocks');
    give(s, 1); if (s.t.step !== 'combat_damage') at(s, 1, 'combat_damage'); s.show('combat damage step'); lives(s);
    s.will(/target/i, [rc], 1); s.put('Fracture', 1, {}, { pay: ['Plains', 'Swamp'] }); s.show('Fracture cast'); give(s, 0);
    s.will(/target/i, [ka], 0); s.use(rc, ab(s, rc, /./), 0, { pay: [] }); s.show('first activation'); give(s, 0);
    s.will(/target/i, [dr], 0); s.use(rc, ab(s, rc, /./), 0, { pay: [] }); s.show('second activation'); lower(s); s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all)'); s.resolveTop(); s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all)'); s.resolveTop(); s.show('both activations resolved'); chars(s, ka); chars(s, dr); lives(s);
    lower(s); s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all)'); s.resolveTop(); s.show('Fracture resolved');
    at(s, 0, 'end_of_combat'); s.note('try: activate Reconnaissance again'); s.use(rc, ab(s, rc, /./), 0, { pay: [] }); s.show('after the try'); lives(s);
  },

  'R2-160': () => {
    const s = ok(new Stage('R2-160', [{ battlefield: ['Mind Stone', 'Mountain'] }, { battlefield: ['Plains', 'Swamp'], hand: ['Fracture'] }, { battlefield: ['Island', 'Island', 'Island'], hand: ["Tishana's Tidebinder"] }, {}]));
    order(s);
    const ms = bf(s, 'Mind Stone'), mt = bf(s, 'Mountain');
    give(s, 1); s.will(/target/i, [ms], 1); s.put('Fracture', 1, {}, { pay: ['Plains', 'Swamp'] }); s.show('Fracture cast'); give(s, 0);
    s.use(ms, ab(s, ms, /draw/), 0, { pay: ['Mountain'] }); s.show('Mind Stone activated'); s.note(`Mind Stone in ${s.zoneOf(ms)}; Mountain tapped ${s.t.cards[mt].tapped}`); give(s, 2);
    s.will(/target/i, (q: any) => { s.note(`Tidebinder trigger question: ${q.text} :: ${q.among?.map((i: string) => s.label(i)).join(', ')}`); const hit = q.among.find((i: string) => /Mind Stone/.test(s.label(i))); return [hit ?? q.among[0]]; }, 2);
    s.put("Tishana's Tidebinder", 2, {}, { pay: n(3, 'Island') }); s.show('Tidebinder cast'); lower(s); s.act({ kind: 'hold', seat: 2, mode: 'all' }, 'raises a hand (hold all)'); s.resolveTop(); s.show('Tidebinder entered'); lower(s); s.resolveTop(); s.show('Tidebinder trigger resolved'); hand(s); s.resolveTop(); s.show('Fracture resolved'); s.settle(); hand(s);
    const tb = bf(s, "Tishana's Tidebinder", 2); chars(s, tb, 2); s.note(`Fracture in: graveyard of Opp: ${s.t.players[1].zones.graveyard.map((i) => s.name(i)).join(', ')}`);
  },


  'R2-161': () => {
    const s = ok(new Stage('R2-161', [{ battlefield: n(5, 'Island'), hand: ['Forceful Denial'], library: ['Forest', 'Sol Ring', 'Forest', 'Forest'] }, { battlefield: ['Island', 'Island'], hand: ['Sol Ring', 'Swan Song'] }]));
    order(s); s.to('next_turn'); s.note('(script) Opp was reached by passing your turn 3, so Opp has drawn a Forest and is in turn 4'); s.show('start of the line');
    const os = s.find('Sol Ring', 1, 'hand'), fd = s.find('Forceful Denial', 0, 'hand');
    s.put(os, 1, {}, { pay: ['Island'] }); s.show('Sol Ring cast'); give(s, 0);
    s.will(/target/i, (q: any) => { s.note(`Denial choices: ${q.among?.map((i: string) => s.label(i)).join(', ')}`); return [q.among[0]]; }, 0);
    s.put(fd, 0, {}, { pay: n(5, 'Island') }); s.show('Denial cast, cascade'); give(s, 1);
    s.will(/target/i, (q: any) => { s.note(`Swan Song choices: ${q.among?.map((i: string) => s.label(i)).join(', ')}`); return [q.among.find((i: string) => /Forceful/.test(s.label(i))) ?? q.among[0]]; }, 1);
    s.put('Swan Song', 1, {}, { pay: ['Island'] }); s.show('Swan Song cast'); lower(s); s.resolveTop(); s.show('Swan Song resolved');
    s.will(/cast|Sol Ring/i, (q: any) => { s.note(`question (${q.kind}): ${q.text}`); return q.among ? [q.among.find((i: string) => s.name(i) === 'Sol Ring')] : true; }, 0, true);
    s.resolveTop(); s.show('cascade resolved'); lib(s, 0, 3); s.resolveTop(); s.show('your Sol Ring resolved'); s.resolveTop(); s.show("Opp's Sol Ring resolved"); s.settle();
    for (const p of [0, 1]) for (const i of s.t.players[p].zones.battlefield.filter((x) => s.name(x) === 'Sol Ring')) s.note(`${s.t.players[p].name} has Sol Ring (${i}) tapped ${s.t.cards[i].tapped}`);
  },

  'R2-162': () => {
    const s = ok(new Stage('R2-162', [{ battlefield: ["Clive, Ifrit's Dominant // Ifrit, Warden of Inferno", ...n(6, 'Mountain')], hand: ['Forest'] }, { battlefield: ['Threefold Thunderhulk', 'Lab Relic', 'Lab Relic', ...n(4, 'Forest')] }]));
    order(s);
    const cl = byName(s, /Clive/), th = bf(s, 'Threefold Thunderhulk', 1), relics = s.t.players[1].zones.battlefield.filter((i) => s.name(i) === 'Lab Relic');
    s.setup({ type: 'counter', seat: 1, iid: th, kind: '+1/+1', delta: 3 }); chars(s, th, 1);
    s.abilities(cl);
    s.will(/target/i, (q: any) => { s.note(`chapter I question: ${q.text} :: ${q.among?.map((i: string) => s.label(i)).join(', ')}`); return [th]; }, 0);
    s.use(cl, ab(s, cl, /exile|transform/), 0, { pay: n(6, 'Mountain') }); s.show('activated'); s.resolveTop(); s.show('Ifrit entered, chapter I'); chars(s, cl); hand(s); give(s, 1);
    let k = 0; s.will(/sacrifice/i, (q: any) => { s.note(`sacrifice choices: ${q.among?.map((i: string) => s.label(i)).join(', ')}`); return [relics[k++]]; }, 1, true);
    s.use(th, ab(s, th, /sacrifice/), 1, { pay: ['Forest', 'Forest'] }); s.show('first activation'); give(s, 1);
    s.use(th, ab(s, th, /sacrifice/), 1, { pay: ['Forest', 'Forest'] }); s.show('second activation'); lower(s); s.act({ kind: 'hold', seat: 1, mode: 'all' }, 'raises a hand (hold all)'); s.resolveTop(); s.show('one resolved'); s.act({ kind: 'hold', seat: 1, mode: 'all' }, 'raises a hand (hold all)'); s.resolveTop(); s.show('two resolved'); chars(s, th, 1); lower(s); s.resolveTop(); s.show('chapter I resolved'); chars(s, cl); dmgOf(s, cl, th);
    s.settle(); s.note('try: attack with Ifrit'); s.attack([cl]); s.show('after the try');
  },

  'R2-163': () => {
    const s = ok(new Stage('R2-163', [{ battlefield: ['Vraska, Golgari Queen', 'Swamp', 'Swamp', ...n(4, 'Forest')], hand: ['Aftermath Analyst'], library: ['Forest', 'Swamp', 'Lightning Bolt', 'Lab Relic'] }, {}]));
    order(s);
    const vr = bf(s, 'Vraska, Golgari Queen');
    { const have = Number((s.t.cards[vr].counters as any).loyalty ?? 0); if (have !== 4) s.setup({ type: 'counter', seat: 0, iid: vr, kind: 'loyalty', delta: 4 - have }); }
    s.put('Aftermath Analyst', 0, {}, { pay: ['Forest', 'Swamp'] }); s.resolveTop(); s.show('Analyst resolved'); s.settle(); s.show('mill resolved');
    const an = bf(s, 'Aftermath Analyst');
    s.will(/sacrifice|Vraska/i, (q: any) => { s.note(`Vraska question (${q.kind}): ${q.text} :: ${q.among?.map((i: string) => `${s.label(i)} ${s.t.cards[i]?.tapped ? '[T]' : ''}`).join(', ') ?? ''}`); if (!q.among) return true; const back = q.among.find((i: string) => s.name(i) === 'Forest' && ret.includes(i)); return [back ?? q.among.find((i: string) => s.name(i) === 'Forest')]; }, 0, true);
    let ret: string[] = [];
    s.abilities(vr); s.use(vr, ab(s, vr, /draw/), 0, { pay: [] }); s.show('Vraska +2 on the stack'); give(s, 0);
    const before = [...s.t.players[0].zones.battlefield];
    s.use(an, ab(s, an, /sacrifice/), 0, { pay: ['Forest', 'Forest', 'Forest', 'Swamp'] }); s.show('Analyst ability'); lower(s); s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all)'); s.resolveTop(); s.show('Analyst ability resolved'); ret = s.t.players[0].zones.battlefield.filter((i) => !before.includes(i)); s.note(`returned: ${ret.map((i) => `${s.name(i)} (${i})`).join(', ')}`);
    lower(s); s.resolveTop(); s.show('Vraska ability resolved'); s.settle(); lives(s); hand(s); s.note(`lands: ${s.t.players[0].zones.battlefield.filter((i) => /Forest|Swamp/.test(s.name(i))).length}`);
  },

  'R2-164': () => {
    const s = ok(new Stage('R2-164', [{ battlefield: ['Atla Palani, Nest Tender', 'Anointed Procession', 'High Market', ...n(6, 'Plains')], hand: ['Wrath of God'], library: ['Forest', 'Lab Bear', 'Mountain', 'Lab Dragon'] }, { battlefield: ['Lab Elf'] }]));
    order(s);
    const at_ = bf(s, 'Atla Palani, Nest Tender'), hm = bf(s, 'High Market');
    s.use(at_, ab(s, at_, /create_token/), 0, { pay: n(2, 'Plains') }); s.settle(); s.show('Eggs'); const eggs = s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Egg'); for (const i of eggs) chars(s, i);
    s.put('Wrath of God', 0, {}, { pay: n(4, 'Plains') }); s.show('Wrath cast'); give(s, 0);
    s.will(/sacrifice/i, [eggs[0]], 0); s.use(hm, ab(s, hm, /gain_life/), 0); s.show('High Market activated'); lower(s);
    s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all)'); s.resolveTop(); s.show('first resolution'); lib(s, 0, 3); lives(s); s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'raises a hand (hold all)'); s.resolveTop(); s.show('second resolution'); lives(s); lower(s); s.resolveTop(); s.show('third resolution'); s.resolveTop(); s.show('Atla trigger from Wrath resolved'); s.settle(); lib(s, 0, 4);
  },

  'R2-165': () => {
    const s = ok(new Stage('R2-165', [{ battlefield: ['Mountain', 'Mountain', 'Island'], hand: ['Final Fortune', 'Swan Song'] }, { battlefield: ['Island'], hand: ['Swan Song'] }, {}, {}]));
    order(s);
    const ff = s.find('Final Fortune', 0, 'hand'), mine = s.find('Swan Song', 0, 'hand'), theirs = s.find('Swan Song', 1, 'hand');
    s.put(ff, 0, {}, { pay: ['Mountain', 'Mountain'] }); s.show('Fortune cast'); give(s, 1);
    s.will(/target/i, (q: any) => [q.among.find((i: string) => /Fortune/.test(s.label(i))) ?? q.among[0]], 1); s.put(theirs, 1, {}, { pay: ['Island'] }); s.show("Opp's Swan Song"); give(s, 0);
    s.will(/target/i, (q: any) => { s.note(`your Swan Song choices: ${q.among?.map((i: string) => s.label(i)).join(', ')}`); return [q.among.find((i: string) => /Swan/.test(s.label(i))) ?? q.among[0]]; }, 0); s.put(mine, 0, {}, { pay: ['Island'] }); s.show('your Swan Song'); lower(s);
    s.settle(); s.show('stack resolved');
    step(s, 'end'); s.show('end step of turn 3'); s.settle(); s.to('next_turn'); s.show('the next turn'); lives(s); hand(s);
    if (s.t.activeSeat === 0) { step(s, 'end'); s.show('end step of the extra turn'); s.settle(); s.show('after the delayed trigger'); lives(s); } else s.note(`the next turn is ${s.t.players[s.t.activeSeat].name}'s`);
    s.note(`active: ${s.t.players[s.t.activeSeat].name}, turn ${s.t.turn}, step ${s.t.step}; lost: ${JSON.stringify(s.t.players.map((p: any) => [p.name, p.lost ?? p.hasLost ?? false]))}`);
  },

});
