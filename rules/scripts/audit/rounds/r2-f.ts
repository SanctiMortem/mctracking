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
const ok = (s: Stage) => { s.will(/^Combat damage:/, (q: any) => (q.kind === 'choose_option' ? 0 : q.preset), undefined, true); s.will(/search where/i, 0, undefined, true); return s; };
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
    s.use(me, ab(s, me, /sacrifice/), 0); s.show('Mechan activated'); s.note(`lands tapped: ${s.t.players[0].zones.battlefield.filter((i) => s.t.cards[i].tapped).map((i) => s.name(i)).join(', ')}`); s.settle(); s.show('end'); lives(s); hand(s);
  },

  'R2-145': () => {
    const s = ok(new Stage('R2-145', [{ battlefield: ['Ingris Stingerquill', 'Sword of the Animist', ...n(3, 'Mountain'), 'Swamp', 'Swamp'], graveyard: ['Undead Sprinter'], hand: ['Lightning Bolt'], library: ['Swamp'] }, { battlefield: ['Lab Elf'] }, {}, { battlefield: ['Lab Bear'] }]));
    order(s);
    const sw = bf(s, 'Sword of the Animist'), elf = bf(s, 'Lab Elf', 1), ob = bf(s, 'Lab Bear', 3), sp = s.find('Undead Sprinter', 0, 'graveyard');
    s.note('try: cast Undead Sprinter before anything has died'); alts(s, 'Undead Sprinter', 0, 'graveyard'); s.put('Undead Sprinter', 0, {}, { from: 'graveyard', pay: ['Mountain', 'Swamp'] });
    s.will(/target/i, [elf], 0); s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.settle(); s.show('Bolt resolved');
    const a = alts(s, 'Undead Sprinter', 0, 'graveyard');
    s.put('Undead Sprinter', 0, a[0] ? { alt: a[0].alt } : {}, { from: 'graveyard', pay: ['Mountain', 'Swamp'] }); s.settle(); s.show('Sprinter resolved'); chars(s, sp);
    s.will(/equip|attach|target/i, [sp], 0); s.use(sw, ab(s, sw, /attach/), 0, { pay: ['Mountain', 'Swamp'] }); s.settle(); s.show('equipped'); chars(s, sp);
    s.will(/search|basic land/i, (q: any) => (q.among ? [q.among.find((i: string) => s.name(i) === 'Swamp')] : true), 0, true);
    s.will(/block with which/i, [ob], 3); s.will(/assign|divide/i, { divide: [2, 2] });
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

});
