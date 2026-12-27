// @ts-nocheck
// a transcript script, run with tsx
import { Stage, play } from '../stage';
import { altCosts } from '../../../engine/altCosts';
import { canSee } from '@/game/view';

const n = (k: number, c: string) => Array(k).fill(c) as string[];
const cmdr = (s: Stage, name: string, seat = 0) => { s.t.cards[s.findAny(name, seat)].commander = true; };
const alts = (s: Stage, name: string, seat = 0) => { const iid = s.findAny(name, seat); s.note(`${s.t.players[seat].name}, ${name}: cost ${s.cost(iid, seat)?.lines.join(' ')}; other ways offered: ${JSON.stringify(altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, seat, iid).map((a) => `${a.alt}: ${a.label}`))}`); };
const lives = (s: Stage) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}`).join(', ')}`);
const chars = (s: Stage, iid: string) => { const c = s.chars(iid); s.note(`${s.name(iid)}: ${c.power}/${c.toughness} types ${JSON.stringify(c.types)} colors ${JSON.stringify(c.colors)} kw ${JSON.stringify(c.keywords)} name ${JSON.stringify(c.name)}`); };
const bf = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.find((i) => s.name(i) === name || s.name(i).split(' // ').includes(name));
const raw = (s: Stage, answer: unknown, label: string) => { const p = s.snap?.pending; if (p) s.act({ kind: 'answer', seat: p.seat, answer: answer as never }, `answers (unoffered, on purpose): ${label}`); else s.note('nothing asked'); };
const hurt = (s: Stage, iid: string) => s.snap?.overlay.damage[iid] ?? 0;
const hand = (s: Stage, seat = 0) => s.note(`${s.t.players[seat].name} hand: ${s.t.players[seat].zones.hand.map((i) => s.name(i)).join(', ')}`);
const blk = (s: Stage, pairs: [string, string][] = []) => { s.settle(); if (s.t.step === 'declare_attackers') s.block(pairs); else s.note(`(script) combat is already past the block step: ${s.t.step}`); };
const toEnd = (s: Stage) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'end' }, 'goes to the end step'); s.replies(); s.show('end step, triggers'); s.settle(); };
const dmg = (s: Stage) => { if (['declare_attackers', 'declare_blockers'].includes(s.t.step!)) { s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'combat_damage' }); s.replies(); } };

/** Hold: All, so priority stops at You; pass with `res` to keep holding. */
const hold = (s: Stage, seat = 0, on = true) => s.act(on ? { kind: 'hold', seat, mode: 'all' } : { kind: 'hold', seat, on: false }, on ? 'raises a hand (hold all)' : 'lowers the hand');
/** Resolve the top item, every hand staying up (a plain pass would end Hold: All). */
const res = (s: Stage) => { s.replies(); const top = s.snap?.stack.items.at(-1)?.id; for (let i = 0; i < 12 && s.snap?.stack.items.some((x) => x.id === top); i++) { const p = s.snap.stack.priority; if (p === null || p === undefined || !s.act({ kind: 'pass', seat: p, keep: true }, 'passes')) break; s.replies(); } return s; };
const adv = (s: Stage, until: string) => { if (s.t.step === until && until === 'main2') return s; s.act({ kind: 'advance', seat: s.t.activeSeat, until }, `goes to ${until}`); s.replies(); return s; };
const idx = (s: Stage, iid: string, f: (a: any) => boolean = (a) => a.kind === 'activated' && !a.isManaAbility, face = 0) => s.behaviourOf(s.t.cards[iid].copyOf ?? s.t.cards[iid].defId).faces[face].abilities.findIndex(f);
const perms = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.filter((i) => s.name(i) === name);
const zone = (s: Stage, z: string, seat = 0) => s.note(`${s.t.players[seat].name} ${z}: ${s.t.players[seat].zones[z].map((i) => s.name(i)).join(', ') || 'empty'}`);
/** Somebody who is not the active player takes priority: they raise a hand and the active player passes. */
const yield_ = (s: Stage, to = 1) => { hold(s, to); s.act({ kind: 'pass', seat: s.t.activeSeat, keep: true }, 'passes'); return s; };
/** Pass, every hand staying up, until this seat holds priority. */
const passTo = (s: Stage, seat = 0) => { for (let i = 0; i < 6 && s.snap.stack.priority !== seat; i++) if (!s.act({ kind: 'pass', seat: s.snap.stack.priority, keep: true }, 'passes')) break; return s; };
const listed = (q) => q.items.map((i) => i.id);
/** The table's "Deal combat damage" button. */
const deals = (s: Stage) => s.will(/^Combat damage/, 'Deal combat damage', undefined, true);
play({
  'R2-029': () => {
    const s = new Stage('R2-029', [{ battlefield: ['Evolution Witness', ...n(6, 'Forest')], graveyard: ['Wood Elves', 'Lab Relic', 'Explore'] }, {}]);
    const w = bf(s, 'Evolution Witness'); s.abilities('Evolution Witness');
    const ab = idx(s, w);
    s.will(/target/i, (q) => { s.note(`offered: ${q.among.map((i) => s.name(i)).join(', ')}`); return [q.among.find((i) => s.name(i) === 'Wood Elves')]; });
    s.use(w, ab, 0, { pay: n(2, 'Forest') }); s.show('adapt on the stack'); res(s); s.show('adapt resolved: trigger'); chars(s, w); s.settle(); s.show('trigger resolved'); hand(s);
    s.will(/search|Wood Elves/i, (q) => (q.kind === 'may' ? true : [q.among.find((i) => s.name(i) === 'Forest')]), 0, true);
    s.put('Wood Elves', 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show('Wood Elves and its search');
    s.use(w, ab, 0, { pay: n(2, 'Forest') }); s.show('adapt again'); s.settle(); s.show('end'); chars(s, w); zone(s, 'graveyard');
  },
  'R2-030': () => {
    const s = new Stage('R2-030', [{ battlefield: [...n(6, 'Island'), 'Lab Bear'], hand: ['Variable Chaser', 'Wonder', 'Explore'] }, { battlefield: ['Lab Bear'], hand: ['Forest', 'Forest'] }, { hand: ['Forest', 'Forest'] }, { hand: ['Forest', 'Forest'] }]);
    const mine = bf(s, 'Lab Bear'), theirs = bf(s, 'Lab Bear', 1);
    s.put('Variable Chaser', 0, {}, { pay: n(3, 'Island') }); s.settle(); s.show('Chaser resolved'); const vc = bf(s, 'Variable Chaser'); s.note(`Chaser chosen/prepared: ${JSON.stringify(s.t.cards[vc].chosen)}`); zone(s, 'exile');
    s.will(/discard|draw|hand/i, (q) => (q.kind === 'may' ? true : q.among), 0);
    s.will(/discard|draw|hand/i, (q) => (q.kind === 'may' ? false : []), 1);
    s.will(/discard|draw|hand/i, (q) => (q.kind === 'may' ? true : q.among), 2);
    s.will(/discard|draw|hand/i, (q) => (q.kind === 'may' ? false : []), 3);
    s.put(vc, 0, {}, { pay: n(3, 'Island') }); s.show('Arc of Fortune copy cast'); s.note(`Chaser chosen/prepared: ${JSON.stringify(s.t.cards[vc].chosen)}`);
    res(s); s.show('prowess resolved'); chars(s, vc); s.settle(); s.show('Arc resolved'); for (let p = 0; p < 4; p++) { hand(s, p); zone(s, 'graveyard', p); zone(s, 'exile', p); }
    s.note('tries to cast the copy a second time'); s.put(vc, 0, {}, { pay: [] }); s.show('after the second try');
    chars(s, mine); chars(s, vc);
    hold(s); s.attack(['Lab Bear']); s.show('attack'); s.note('Opp tries to block with their Lab Bear'); s.block([['Lab Bear', 'Lab Bear']]); s.show('after block try'); hold(s, 0, false); s.note('no blocks'); adv(s, 'main2'); s.show('end'); lives(s);
  },
  'R2-031': () => {
    const s = new Stage('R2-031', [{ battlefield: ['Kolodin, Triumph Caster', ...n(4, 'Mountain')], hand: ['Nautiloid Ship'] }, {}, { graveyard: ['Lab Dragon', 'Explore', 'Wood Elves'] }]);
    s.will(/order your/i, listed);
    s.will(/Nautiloid.*(player|target)/i, ['p2']);
    s.will(/block/i, () => [], 1, true);
    s.put('Nautiloid Ship', 0, {}, { pay: n(4, 'Mountain') }); s.resolveTop(); s.show('Ship resolved: triggers'); s.settle(); s.show('both resolved'); zone(s, 'graveyard', 2); zone(s, 'exile', 2);
    const ship = bf(s, 'Nautiloid Ship'); chars(s, ship);
    s.will(/exiled with this/i, (q) => { if (q.kind === 'may') return true; s.note(`offered: ${q.among.map((i) => s.name(i)).join(', ')}`); return [q.among.find((i) => s.name(i) === 'Wood Elves')]; }, 0, true);
    s.will(/search/i, (q) => (q.kind === 'may' ? true : [q.among.find((i) => s.name(i) === 'Forest')]), 0, true);
    deals(s); s.attack(['Nautiloid Ship']); s.show('attack'); if (s.t.step === 'declare_attackers') s.block([]); s.settle(); s.show('after damage and triggers'); lives(s);
    adv(s, 'next_turn'); s.settle(); s.show("Opp's turn"); chars(s, ship);
  },
  'R2-032': () => {
    const s = new Stage('R2-032', [{ battlefield: ['Anim Pakal, Thousandth Moon', 'Lab Bear', ...n(8, 'Forest')], hand: ['Craterhoof Behemoth'] }, { battlefield: ['Lab Elf', 'Lab Elf'] }]);
    const [e1, e2] = perms(s, 'Lab Elf', 1), anim = bf(s, 'Anim Pakal, Thousandth Moon'), bear = bf(s, 'Lab Bear');
    s.put('Craterhoof Behemoth', 0, {}, { pay: n(8, 'Forest') }); s.settle(); s.show('Craterhoof trigger resolved'); const hoof = bf(s, 'Craterhoof Behemoth');
    deals(s);
    s.will(/block/i, () => [], 1);
    s.will(/assign|divide/i, (q) => { s.note(`parts: ${q.parts.map((p) => p.label).join(' | ')}`); return q.parts.map((p) => (/Elf/.test(p.label) ? 1 : q.total - 1)); }, 0, true);
    hold(s); s.attack(['Anim Pakal, Thousandth Moon', 'Lab Bear', 'Craterhoof Behemoth']); s.show('attack, trigger'); res(s); s.show('Anim Pakal trigger resolved'); hold(s, 0, false);
    const gnome = bf(s, 'Gnome'); if (gnome) chars(s, gnome); chars(s, anim);
    s.act({ kind: 'advance', seat: 0, until: 'declare_blockers', blockers: [{ blocker: e1, attacker: hoof }, { blocker: e2, attacker: gnome }] }, 'blocks: one Lab Elf blocks Craterhoof, the other the Gnome'); s.replies(); s.show('blocks');
    dmg(s); s.settle(); s.show('after combat'); lives(s);
  },
  'R2-033': () => {
    const s = new Stage('R2-033', [{ battlefield: ['Atla Palani, Nest Tender', 'Goblin Bombardment', 'Forest', 'Forest'], library: ['Forest', 'Explore', 'Wood Elves'] }, { battlefield: ['Lab Elf'] }]);
    const atla = bf(s, 'Atla Palani, Nest Tender'), gb = bf(s, 'Goblin Bombardment'), elf = bf(s, 'Lab Elf', 1);
    s.abilities('Atla Palani, Nest Tender'); s.abilities('Goblin Bombardment');
    s.use(atla, idx(s, atla), 0, { pay: n(2, 'Forest') }); s.settle(); s.show('Egg made');
    const egg = s.t.players[0].zones.battlefield.find((i) => /Egg/.test(s.name(i)));
    s.will(/sacrifice/i, () => [egg]); s.will(/target/i, [elf]);
    s.use(gb, idx(s, gb)); s.show('first Bombardment activation');
    s.will(/sacrifice/i, () => [atla]); s.will(/target/i, ['p1']);
    s.use(gb, idx(s, gb)); s.show('second activation');
    s.will(/search/i, (q) => (q.kind === 'may' ? true : [q.among.find((i) => s.name(i) === 'Forest')]), 0, true);
    s.resolveTop(); s.show('after first resolution'); lives(s); s.resolveTop(); s.show('after second resolution'); s.resolveTop(); s.show('after third resolution'); s.resolveTop(); s.show('after fourth'); s.settle(); s.show('end'); lives(s);
    s.note(`library bottom: ${s.t.players[0].zones.library.slice(-3).map((i) => s.name(i)).join(', ')}`);
  },
  'R2-034': () => {
    const s = new Stage('R2-034', [{ battlefield: ['Bristly Bill, Spine Sower', 'Lab Bear', ...n(10, 'Forest')], hand: ['Explore', 'Abandoned Air Temple', 'Forest'], library: ['Plains'] }, {}]);
    const bill = bf(s, 'Bristly Bill, Spine Sower'), bear = bf(s, 'Lab Bear');
    s.will(/additional land/i, true, 0, true); s.put('Explore', 0, {}, { pay: n(2, 'Forest') }); s.settle(); hand(s);
    s.will(/target/i, [bill]); s.land('Abandoned Air Temple'); s.show('Temple played'); s.settle(); s.show('landfall resolved');
    s.will(/target/i, [bear]); s.land('Plains'); s.settle(); s.show('Plains played');
    s.note('tries to play the Forest'); s.land('Forest');
    const t = bf(s, 'Abandoned Air Temple'); s.abilities('Abandoned Air Temple');
    s.use(t, idx(s, t), 0, { pay: ['Plains', ...n(3, 'Forest')] }); s.settle(); s.show('Temple ability resolved'); chars(s, bill); chars(s, bear);
    s.abilities('Bristly Bill, Spine Sower');
    s.use(bill, idx(s, bill), 0, { pay: n(5, 'Forest') }); s.settle(); s.show('end'); chars(s, bill); chars(s, bear);
  },
  'R2-035': () => {
    const s = new Stage('R2-035', [{ battlefield: ['Tannuk, Memorial Ensign', ...n(4, 'Forest')], hand: ['Harrow', 'Forest'] }, {}, {}]);
    const fs = perms(s, 'Forest');
    for (const f of fs.slice(0, 3)) s.use(f, 0); s.show('3 Forests tapped for mana');
    s.will(/sacrifice/i, () => [fs[0]]);
    s.will(/search/i, (q) => (q.kind === 'may' ? true : q.among.filter((i) => s.name(i) === 'Forest').slice(0, q.max)));
    s.will(/order your/i, listed, 0, true);
    s.put('Harrow', 0, {}, { pay: [] }); s.show('Harrow cast'); s.resolveTop(); s.show('Harrow resolved: triggers'); hand(s);
    s.resolveTop(); s.show('first Tannuk trigger'); lives(s); hand(s); s.resolveTop(); s.show('second'); lives(s); hand(s); s.settle();
    s.land('Forest'); s.settle(); s.show('end'); lives(s); hand(s);
  },
  'R2-036': () => {
    const s = new Stage('R2-036', [{ battlefield: ['Kodama of the West Tree', 'Goreclaw, Terror of Qal Sisma', 'Lab Bear'] }, { battlefield: ['Lab Elf', 'Lab Elf'] }]);
    const k = bf(s, 'Kodama of the West Tree'), g = bf(s, 'Goreclaw, Terror of Qal Sisma'), bear = bf(s, 'Lab Bear'), [e1, e2] = perms(s, 'Lab Elf', 1);
    s.setup({ type: 'counter', seat: 0, iid: k, kind: '+1/+1', delta: 1 }); s.setup({ type: 'counter', seat: 0, iid: bear, kind: '+1/+1', delta: 1 });
    deals(s); s.will(/block/i, () => [], 1); s.will(/order your/i, listed, 0, true);
    s.will(/assign|divide/i, (q) => { s.note(`parts: ${q.parts.map((p) => p.label).join(' | ')}`); return q.parts.map((p) => (/Elf/.test(p.label) ? 1 : q.total - 1)); }, 0, true);
    s.will(/search/i, (q) => (q.kind === 'may' ? true : [q.among.find((i) => s.name(i) === 'Forest')]), 0, true);
    hold(s); s.attack(['Kodama of the West Tree', 'Goreclaw, Terror of Qal Sisma', 'Lab Bear']); s.show('attack'); res(s); s.show('Goreclaw trigger resolved'); chars(s, k); chars(s, g); chars(s, bear); hold(s, 0, false);
    s.act({ kind: 'advance', seat: 0, until: 'declare_blockers', blockers: [{ blocker: e1, attacker: k }, { blocker: e2, attacker: bear }] }, 'blocks: Lab Elf on Kodama, Lab Elf on Lab Bear'); s.replies(); s.show('blocks');
    dmg(s); s.show('after damage'); lives(s); s.settle(); s.show('end'); lives(s);
  },
  'R2-037': () => {
    const s = new Stage('R2-037', [{ battlefield: ['Tannuk, Steadfast Second', ...n(8, 'Mountain')], hand: ['Maelstrom Colossus'], library: ['Forest', 'Scourge of the Throne'] }, {}, {}]);
    s.setup({ type: 'life', seat: 1, delta: 10 });
    s.will(/order your/i, listed, 0, true);
    s.will(/cascade|without paying/i, (q) => (q.kind === 'may' ? true : q.among), 0);
    s.put('Maelstrom Colossus', 0, {}, { pay: n(8, 'Mountain') }); s.show('cascade on the stack'); s.resolveTop(); s.show('cascade resolved'); s.resolveTop(); s.show('Scourge resolved'); s.settle(); s.show('Colossus resolved'); lives(s);
    const sc = bf(s, 'Scourge of the Throne'), co = bf(s, 'Maelstrom Colossus'); chars(s, sc); chars(s, co);
    s.will(/block/i, () => [], 1, true); s.will(/block/i, () => [], 2, true); deals(s);
    hold(s); s.attack([['Scourge of the Throne', 1], ['Maelstrom Colossus', 2]]); s.show('first attack, triggers'); res(s); res(s); s.show('triggers resolved'); chars(s, sc); hold(s, 0, false);
    hold(s); dmg(s); s.show('after first damage'); lives(s);
    hold(s); adv(s, 'end_of_combat'); s.show('first combat over'); s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: sc, defender: 1 }, { iid: co, defender: 2 }] }, 'attacks again: Scourge → Opp, Colossus → Cara'); s.replies(); s.show('second attack'); res(s); res(s); s.show('after its trigger'); chars(s, sc); dmg(s); s.show('after second damage'); lives(s); hold(s, 0, false);
    adv(s, 'main2'); s.settle(); s.show('on to the next phase'); lives(s);
  },
  'R2-038': () => {
    const s = new Stage('R2-038', [{ battlefield: ['Trail of Mystery', ...n(6, 'Forest')], hand: ['Den Protector', "Tamiyo's Safekeeping"] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }, {}]);
    s.will(/search|Trail/i, (q) => (q.kind === 'may' ? true : [q.among.find((i) => s.name(i) === 'Forest')]), 0, true);
    s.will(/order your/i, listed, 0, true);
    s.put('Den Protector', 0, { faceDown: 'megamorph' }, { pay: n(3, 'Forest') }); s.settle(); s.show('face down, Trail resolved'); hand(s);
    const d = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].faceDown);
    yield_(s); s.will(/Swords/i, [d], 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords on the stack'); passTo(s);
    s.will(/Safekeeping/i, [d], 0);
    s.put("Tamiyo's Safekeeping", 0, {}, { pay: ['Forest'] }); s.show('Safekeeping on the stack'); s.resolveTop(); s.show('Safekeeping resolved'); chars(s, d); lives(s);
    s.will(/target|return/i, (q) => [q.among.find((i) => s.name(i) === "Tamiyo's Safekeeping")], 0);
    s.act({ kind: 'turn_face_up', seat: 0, iid: d, pay: { sources: s.sources(n(2, 'Forest'), 0) } }, 'turns Den Protector face up, 2 Forests'); s.replies(); s.show('face up, triggers'); s.settle(); s.show('end'); chars(s, d); lives(s); hand(s);
  },
  'R2-039': () => {
    const s = new Stage('R2-039', [{ battlefield: ['Balefire Dragon', 'Atarka, World Render', 'Lab Bear'] }, { battlefield: ['Lab Dragon', 'Maelstrom Colossus'] }]);
    const dr = bf(s, 'Lab Dragon', 1), co = bf(s, 'Maelstrom Colossus', 1);
    deals(s); s.will(/block/i, () => [], 1, true);
    hold(s); s.attack(['Balefire Dragon']); s.show('attack'); res(s); s.show('Atarka trigger resolved'); chars(s, bf(s, 'Balefire Dragon')); s.block([]); s.show('no blocks'); 
    if (!s.snap.stack.items.length) dmg(s);
    s.show('first damage, trigger'); lives(s); res(s); s.show('first trigger resolved'); s.note(`damage on Colossus: ${hurt(s, co)}`);
    if (!s.snap.stack.items.length) adv(s, 'main2');
    s.show('second damage, trigger'); lives(s); res(s); s.show('second trigger resolved'); hold(s, 0, false); s.settle(); adv(s, 'main2'); s.show('end'); lives(s);
  },
  'R2-040': () => {
    const s = new Stage('R2-040', [{ battlefield: ['Fear of Missing Out', 'Electro, Assaulting Battery', 'Mountain'], hand: ['Lightning Bolt', 'Spikefield Hazard'], graveyard: ['Lab Relic', 'Forest', 'Lab Bear', 'Explore'] }, {}]);
    const el = bf(s, 'Electro, Assaulting Battery'), fo = bf(s, 'Fear of Missing Out');
    deals(s); s.will(/Fear of Missing Out.*(target|untap)/i, [el]); s.will(/Bolt/i, ['p1'], 0); s.will(/Spikefield|Hazard/i, ['p1'], 0); s.will(/order your/i, listed, 0, true);
    hold(s); s.attack(['Fear of Missing Out', 'Electro, Assaulting Battery']); s.show('attack, delirium trigger'); res(s); s.show('untap resolved');
    s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.show('Bolt cast: Electro trigger'); res(s); s.show('Electro trigger resolved'); res(s); s.show('Bolt resolved'); lives(s); hold(s, 0, false);
    s.will(/attack Opp with which/i, () => { s.show('additional combat: asked to attack'); lives(s); return [el]; });
    s.note('goes on: no blocks, damage, additional combat');
    s.act({ kind: 'hold', seat: 0, mode: 'next' }, 'raises a hand for the next priority'); 
    dmg(s); s.show('after first combat'); lives(s);
    if (s.t.step !== 'declare_attackers') { hold(s); adv(s, 'declare_attackers'); }
    s.show('second combat, declare attackers'); zone(s, 'battlefield');
    s.put('Spikefield Hazard', 0, {}, { pay: [] }); s.show('Hazard cast'); res(s); res(s); s.show('trigger and Hazard resolved'); lives(s); hold(s, 0, false);
    adv(s, 'main2'); s.settle(); s.show('postcombat main'); lives(s);
  },
  'R2-041': () => {
    const s = new Stage('R2-041', [{ battlefield: ['Captain Kirk, Boldly Going', 'Planet Killer', 'Forest', 'Forest'], hand: ['Heroic Intervention'], graveyard: ['Plains'] }, { battlefield: ['Lab Dragon', 'Plains', 'Plains', 'Plains'], hand: ['Swords to Plowshares'] }]);
    const k = bf(s, 'Captain Kirk, Boldly Going'), pk = bf(s, 'Planet Killer'), dr = bf(s, 'Lab Dragon', 1); chars(s, k); chars(s, pk);
    deals(s); s.will(/block/i, () => [], 1); s.will(/order your/i, listed, 0, true);
    s.will(/search|Kirk/i, (q) => { s.note(`asked (${q.kind}) ${q.text} ${q.options ?? ''}`); return q.kind === 'may' ? true : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /graveyard/i.test(o) && !/library/i.test(o))) : [q.among.find((i) => s.t.players[0].zones.graveyard.includes(i)) ?? q.among[0]]; }, 0, true);
    s.note('tries to attack with Captain Kirk alone');
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: k, defender: 1 }] }, 'attacks with Captain Kirk only'); s.show('after that try');
    if (s.snap.pending) s.note('a question is open');
    hold(s); s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: k, defender: 1 }, { iid: pk, defender: 1 }] }, 'attacks with Captain Kirk and Planet Killer'); s.replies(); s.show('attack'); res(s); s.show("Kirk's trigger resolved"); hand(s); hold(s, 0, false);
    hold(s, 0); s.act({ kind: 'advance', seat: 0, until: 'declare_blockers', blockers: [{ blocker: dr, attacker: k }] }, 'blocks: Lab Dragon blocks Captain Kirk'); s.replies(); s.show('blocks');
    s.act({ kind: 'pass', seat: 0, keep: true }, 'passes');
    s.will(/Swords/i, [pk], 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast');
    if (s.snap.stack.priority === 1) s.act({ kind: 'pass', seat: 1 }, 'passes');
    s.put('Heroic Intervention', 0, {}, { pay: ['Forest', 'Forest'] }); s.show('Intervention cast'); hold(s, 0, false); s.settle(); s.show('stack resolved'); lives(s);
    dmg(s); s.show('combat damage'); lives(s); s.settle(); s.show('end'); lives(s); s.note(`damage: Kirk ${hurt(s, k)}, Dragon ${hurt(s, dr)}`); chars(s, pk);
  },
  'R2-042': () => {
    const s = new Stage('R2-042', [{ battlefield: ['Elegy Acolyte', 'Lab Bear', 'Lab Elf'] }, { battlefield: ['Lab Bear'] }]);
    const elf = bf(s, 'Lab Elf'), ob = bf(s, 'Lab Bear', 1);
    deals(s); s.will(/block/i, () => [], 1); s.will(/order your/i, listed, 0, true);
    hold(s); s.attack(['Elegy Acolyte', 'Lab Bear', 'Lab Elf']); hold(s, 0, false); hold(s); s.act({ kind: 'advance', seat: 0, until: 'declare_blockers', blockers: [{ blocker: ob, attacker: elf }] }, 'blocks: Lab Bear blocks Lab Elf'); s.replies(); s.show('blocks'); 
    dmg(s); s.show('after damage, before the trigger resolves'); lives(s); hand(s); hold(s, 0, false); s.settle(); s.show('trigger resolved'); lives(s); hand(s);
    adv(s, 'end'); s.show('your end step'); s.settle(); s.show('void trigger resolved');
    if (s.t.activeSeat === 0) adv(s, 'next_turn'); s.show("Opp's turn"); if (s.t.activeSeat === 1) adv(s, 'next_turn'); s.show("back to your turn");
  },
  'R2-043': () => {
    const s = new Stage('R2-043', [{ battlefield: ['Glen Elendra Guardian', 'Plains', 'Plains', 'Island', 'Island'], hand: ['Charming Prince'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }]);
    const g = bf(s, 'Glen Elendra Guardian'); s.setup({ type: 'counter', seat: 0, iid: g, kind: '-1/-1', delta: 1 }); chars(s, g);
    s.will(/choose 1 for Charming Prince/i, { modes: [2] });
    s.will(/Charming Prince.*target|target.*Charming Prince|another target creature/i, (q) => { s.note(`Prince's target offered: ${q.among.map((i) => s.name(i)).join(', ')}`); return [g]; }, 0);
    s.put('Charming Prince', 0, {}, { pay: ['Plains', 'Plains'] }); s.resolveTop(); s.show('Prince resolved, trigger on the stack');
    s.pass(1); s.will(/Swords/i, [g], 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); s.pass(1);
    s.abilities('Glen Elendra Guardian');
    const ab = idx(s, g);
    s.will(/counter target noncreature spell/i, (q) => [q.among.find((i) => s.label(i) === 'Swords to Plowshares')], 0);
    s.use(g, ab, 0, { pay: ['Island', 'Island'] }); s.show('Guardian ability'); chars(s, g);
    s.resolveTop(); s.show('ability resolved'); lives(s); hand(s); hand(s, 1); s.settle(); s.show('Prince trigger resolved');
    adv(s, 'end'); s.show('end step'); s.settle(); s.show('end'); const g2 = bf(s, 'Glen Elendra Guardian'); if (g2) chars(s, g2);
  },
  'R2-044': () => {
    const s = new Stage('R2-044', [{ battlefield: ['Lab Elf', 'Plains', 'Plains', 'Plains'], hand: ['Unidentified Hovership'] }, { battlefield: ['Lab Bear', 'Plains', 'Forest', 'Forest', 'Forest'], hand: ['Swords to Plowshares'], library: ['Wood Elves', 'Explore'] }]);
    const elf = bf(s, 'Lab Elf'), ob = bf(s, 'Lab Bear', 1);
    s.will(/Hovership.*target|target.*creature/i, [ob], 0);
    s.put('Unidentified Hovership', 0, {}, { pay: n(3, 'Plains') }); s.settle(); s.show('Hovership resolved');
    const h = bf(s, 'Unidentified Hovership'); s.abilities('Unidentified Hovership');
    s.will(/crew|tap/i, () => [elf], 0);
    s.use(h, idx(s, h, (a) => a.kind === 'activated')); s.show('crew'); s.settle(); s.show('crewed'); chars(s, h);
    yield_(s); s.will(/Swords/i, [h], 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); s.resolveTop(); s.show('Swords resolved, leaves trigger'); lives(s);
    s.will(/manifest|face down/i, (q) => { s.note(`asked seat ${s.snap.pending.seat}: ${q.text}`); const c = q.among ?? q.cards; return q.cards ? { top: [c.find((i) => s.name(i) === 'Wood Elves')], away: c.filter((i) => s.name(i) !== 'Wood Elves') } : [c.find((i) => s.name(i) === 'Wood Elves')]; });
    s.resolveTop(); s.show('manifested');
    const fd = s.t.players[1].zones.battlefield.find((i) => s.t.cards[i].faceDown); if (fd) { chars(s, fd); s.note(`You can see the face-down card: ${canSee(s.t, fd, 0)}`); }
    s.show('after the leaves trigger'); yield_(s); s.act({ kind: 'turn_face_up', seat: 1, iid: fd, pay: { sources: s.sources(n(3, 'Forest'), 1) } }, 'Opp turns Wood Elves face up, 3 Forests'); s.replies(); s.show('face up'); s.settle(); s.show('end'); if (fd && s.zoneOf(fd) === 'battlefield') chars(s, fd);
  },
  'R2-045': () => {
    const s = new Stage('R2-045', [{ battlefield: ['Lab Bear', ...n(4, 'Forest'), ...n(5, 'Swamp')], hand: ['Champions of the Perfect', 'Wood Elves', 'Ruthless Winnower'] }, { battlefield: ['Lab Bear', 'Lab Dragon', 'Lab Elf', 'Plains'], hand: ['Swords to Plowshares'] }]);
    const ob = bf(s, 'Lab Bear', 1), we = s.findAny('Wood Elves', 0);
    s.note(`cost: ${s.cost(s.findAny('Champions of the Perfect', 0), 0)?.lines.join(' ')}`);
    s.will(/behold|exile|Elf/i, () => [we]);
    s.put('Champions of the Perfect', 0, {}, { pay: n(4, 'Forest') }); s.show('Champions cast'); s.settle(); s.show('resolved'); hand(s); zone(s, 'exile');
    s.put('Ruthless Winnower', 0, {}, { pay: n(5, 'Swamp') }); s.show('Winnower cast'); s.resolveTop(); hand(s); s.resolveTop(); s.show('Winnower resolved');
    s.will(/sacrifice/i, (q) => { s.note(`offered to ${s.t.players[s.snap.pending.seat].name}: ${q.among.map((i) => s.name(i)).join(', ')}`); return [ob]; });
    adv(s, 'upkeep'); s.show("Opp's upkeep"); hold(s, 1); res(s); s.show('Winnower trigger resolved');
    const ch = bf(s, 'Champions of the Perfect'); s.note(`step ${s.t.step}, priority ${s.snap.stack.priority}`);
    s.will(/Swords/i, [ch], 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); s.settle(); s.show('end'); lives(s); hand(s);
  },
  'R2-046': () => {
    const s = new Stage('R2-046', [{ battlefield: [...n(3, 'Forest'), 'Mountain'], hand: ['Biotech Specialist'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }]);
    s.put('Biotech Specialist', 0, {}, { pay: ['Mountain', 'Forest'] }); s.settle(); s.show('Specialist and Lander');
    const sp = bf(s, 'Biotech Specialist'), l = bf(s, 'Lander'); s.abilities('Lander');
    s.will(/target|opponent/i, ['p1'], 0, true);
    s.will(/search/i, (q) => (q.kind === 'may' ? true : [q.among.find((i) => s.name(i) === 'Forest')]), 0, true);
    s.use(l, idx(s, l), 0, { pay: n(2, 'Forest') }); s.show('Lander activated'); s.pass(1);
    s.will(/Swords/i, [sp], 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); s.resolveTop(); s.show('Swords resolved'); lives(s); s.resolveTop(); s.show('trigger resolved'); lives(s); s.settle(); s.show('end'); lives(s);
  },
  'R2-047': () => {
    const s = new Stage('R2-047', [{ battlefield: ['Leyline of Abundance', 'Ozolith, the Shattered Spire', 'Llanowar Elves', 'Elvish Mystic', 'Lab Bear', ...n(6, 'Forest')] }, {}, { battlefield: ['Lab Bear'] }, {}]);
    const le = bf(s, 'Leyline of Abundance'), oz = bf(s, 'Ozolith, the Shattered Spire'), ll = bf(s, 'Llanowar Elves'), em = bf(s, 'Elvish Mystic'), bear = bf(s, 'Lab Bear'), cb = bf(s, 'Lab Bear', 2), fs = perms(s, 'Forest');
    s.abilities('Leyline of Abundance'); s.abilities('Ozolith, the Shattered Spire');
    s.use(ll, 0); s.use(em, 0); s.show('two Elves tapped'); for (const f of fs.slice(0, 4)) s.use(f, 0); s.show('and 4 Forests');
    s.use(le, idx(s, le), 0, { pay: [] }); s.show('Leyline ability on the stack');
    s.will(/target/i, [oz], 0, true);
    s.settle(); s.show('Leyline resolved'); for (const i of [ll, em, bear, cb]) chars(s, i);
    s.use(oz, idx(s, oz), 0, { pay: ['Forest', 'Forest'] }); s.settle(); s.show('end'); for (const i of [ll, em, bear, cb, oz]) chars(s, i);
  },
  'R2-048': () => {
    const s = new Stage('R2-048', [{ battlefield: ['Terrasymbiosis', 'Bristly Bill, Spine Sower', ...n(3, 'Forest')], hand: ['Earthbender Ascension', 'Forest'] }, {}]);
    const A = perms(s, 'Forest')[0];
    s.will(/Ascension.*(target|land)|earthbend/i, () => [A]);
    s.will(/search/i, (q) => (q.kind === 'may' ? true : [q.among.find((i) => s.name(i) === 'Forest')]), 0, true);
    s.will(/order your/i, (q) => { const rank = (l) => (/Terrasymbiosis/.test(l) ? 2 : /Ascension/.test(l) ? 1 : 0); return [...q.items].sort((a, b) => rank(a.label) - rank(b.label)).map((i) => i.id); }, 0, true);
    s.will(/Bristly|target land|\+1\/\+1 counter on target/i, () => [A], 0, true);
    s.will(/draw/i, true, 0, true);
    s.put('Earthbender Ascension', 0, {}, { pay: n(3, 'Forest') }); s.resolveTop(); s.show('Ascension resolved, enter trigger'); s.resolveTop(); s.show('enter trigger resolved: three triggers'); chars(s, A);
    s.resolveTop(); s.show('first'); hand(s); s.resolveTop(); s.show('second'); s.resolveTop(); s.show('third'); s.settle();
    s.land('Forest'); s.show('Forest played'); s.settle(); s.show('end'); chars(s, A); hand(s);
  },
  'R2-049': () => {
    const s = new Stage('R2-049', [{ battlefield: ['Belladonna Took', ...n(4, 'Plains')], hand: ['Resolute Reinforcements', 'Raise the Alarm'] }, {}]);
    s.will(/order your/i, listed, 0, true);
    s.put('Resolute Reinforcements', 0, {}, { pay: n(2, 'Plains') }); s.resolveTop(); s.show('creature resolved'); s.resolveTop(); s.show('its trigger resolved'); lives(s); s.resolveTop(); s.show("Belladonna's trigger resolved"); lives(s); hand(s);
    s.put('Raise the Alarm', 0, {}, { pay: n(2, 'Plains') }); s.resolveTop(); s.show('Alarm resolved: triggers'); s.resolveTop(); s.show('first'); lives(s); hand(s); s.resolveTop(); s.show('second'); lives(s); hand(s); s.settle(); s.show('end');
  },
  'R2-050': () => {
    const s = new Stage('R2-050', [{ battlefield: ['Fear of Missing Out', 'Ozai, the Phoenix King'], graveyard: ['Lab Relic', 'Forest', 'Lab Bear', 'Explore'] }, { battlefield: ['Lab Bear', 'Lab Bear'] }]);
    const oz = bf(s, 'Ozai, the Phoenix King'), [A, B] = perms(s, 'Lab Bear', 1);
    deals(s); s.will(/Fear of Missing Out.*(target|untap)/i, [oz]); s.will(/order your/i, listed, 0, true); s.will(/block/i, () => [], 1, true);
    s.will(/assign|divide/i, (q) => { s.note(`parts: ${q.parts.map((p) => p.label).join(' | ')}`); return q.parts.map((p) => (/Bear/.test(p.label) ? 2 : q.total - 2)); }, 0, true);
    hold(s); s.attack(['Fear of Missing Out', 'Ozai, the Phoenix King']); s.show('attack, triggers'); res(s); s.show('one resolved'); res(s); s.show('both resolved'); chars(s, oz); hold(s, 0, false);
    s.will(/attack Opp with which/i, () => { s.show('additional combat: asked to attack'); lives(s); return [oz]; });
    hold(s); s.act({ kind: 'advance', seat: 0, until: 'declare_blockers', blockers: [{ blocker: A, attacker: oz }] }, 'blocks: Lab Bear A blocks Ozai'); s.replies(); s.show('blocks');
    dmg(s); s.show('after first damage'); lives(s);
    if (s.t.step !== 'declare_attackers') adv(s, 'declare_attackers');
    s.show('second attack'); res(s); s.show('firebending resolved'); chars(s, oz);
    s.note('Opp tries to block with Lab Bear B'); s.act({ kind: 'advance', seat: 0, until: 'declare_blockers', blockers: [{ blocker: B, attacker: oz }] }, 'blocks: Lab Bear B blocks Ozai'); s.replies(); s.show('after the try');
    if (s.t.step === 'declare_attackers') s.block([]);
    hold(s, 0, false); adv(s, 'main2'); s.show('postcombat main'); lives(s);
  },
  'R2-051': () => {
    const s = new Stage('R2-051', [{ battlefield: ['Loyal Apprentice', 'Fear of Missing Out', 'Swamp', 'Mountain', 'Mountain'], command: ['Ingris Stingerquill'], graveyard: ['Lab Relic', 'Forest', 'Lab Bear', 'Explore'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }, {}]);
    const ap = bf(s, 'Loyal Apprentice'), fo = bf(s, 'Fear of Missing Out');
    deals(s); s.will(/Fear of Missing Out.*(target|untap)/i, [ap]); s.will(/order your/i, listed, 0, true); s.will(/block/i, () => [], 1, true); s.will(/block/i, () => [], 2, true);
    s.will(/^You: attack with which/i, () => { s.show('asked to attack with Loyal Apprentice'); return [ap]; }); s.will(/attacks whom/i, 'Opp', 0);
    s.put('Ingris Stingerquill', 0, {}, { pay: ['Swamp', 'Mountain', 'Mountain'] }); s.settle(); s.show('Ingris'); const ing = bf(s, 'Ingris Stingerquill');
    hold(s); adv(s, 'beginning_of_combat'); s.show('beginning of combat'); res(s); s.show('Apprentice trigger resolved'); const th = s.t.players[0].zones.battlefield.find((i) => /Thopter/.test(s.name(i))); if (th) chars(s, th);
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: fo, defender: 1 }, { iid: ap, defender: 1 }, { iid: th, defender: 2 }] }, 'attacks: FoMO → Opp, Apprentice → Opp, Thopter → Cara'); s.replies(); s.show('attacks, triggers');
    for (let i = 0; i < 6 && s.snap.stack.items.length; i++) res(s); s.show('triggers resolved'); lives(s);
    dmg(s); s.show('after first combat'); lives(s);
    for (let i = 0; i < 4 && !s.snap.stack.items.length && s.t.step !== 'beginning_of_combat'; i++) adv(s, 'beginning_of_combat');
    s.show('additional combat, trigger expected');
    s.pass(1); s.will(/Swords/i, [ing], 1); s.will(/command zone/i, true, 0);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); res(s); s.show('Swords resolved'); lives(s); res(s); s.show('Apprentice trigger resolved'); hold(s, 0, false);
    s.show('last attack'); adv(s, 'main2'); s.show('end'); lives(s);
  },
  'R2-052': () => {
    const s = new Stage('R2-052', [{ battlefield: ['Inti, Seneschal of the Sun', 'Lab Bear', 'Forest', 'Forest'], hand: ['Mountain'], library: ['Explore'] }, { battlefield: ['Lab Elf'] }]);
    const inti = bf(s, 'Inti, Seneschal of the Sun'), bear = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf', 1), m = s.findAny('Mountain', 0, 'hand');
    deals(s); s.will(/block/i, () => [], 1);
    s.will(/discard/i, (q) => (q.kind === 'may' ? true : [m]));
    s.will(/order your/i, (q) => [...q.items].sort((a, b) => Number(/exile/i.test(a.label)) - Number(/exile/i.test(b.label))).map((i) => i.id), 0, true);
    s.will(/counter|target/i, (q) => { s.note(`targets offered: ${q.among.map((i) => s.name(i)).join(', ')}`); return [bear]; }, 0);
    s.will(/assign|divide/i, (q) => { s.note(`parts: ${q.parts.map((p) => p.label).join(' | ')}`); return q.parts.map((p) => (/Elf/.test(p.label) ? 1 : q.total - 1)); }, 0, true);
    hold(s); s.attack(['Inti, Seneschal of the Sun', 'Lab Bear']); s.show('attack, Inti trigger'); res(s); s.show('discarded: two triggers'); res(s); s.show('top one resolved'); res(s); s.show('both resolved'); chars(s, bear);
    const ex = s.findAny('Explore', 0); s.note(`Explore is in ${s.zoneOf(ex)}`);
    s.note('tries to cast Explore during combat'); s.put(ex, 0, {}, { pay: ['Forest', 'Forest'] }); s.show('after that try'); hold(s, 0, false);
    s.act({ kind: 'advance', seat: 0, until: 'declare_blockers', blockers: [{ blocker: elf, attacker: bear }] }, 'blocks: Lab Elf blocks Lab Bear'); s.replies(); dmg(s); s.settle(); adv(s, 'main2'); s.show('postcombat main'); lives(s);
    s.will(/additional land/i, true, 0, true); s.put(ex, 0, {}, { pay: ['Forest', 'Forest'] }); s.settle(); s.show('end'); hand(s);
  },
  'R2-053': () => {
    const s = new Stage('R2-053', [{ battlefield: ['Fynn, the Fangbearer', 'Lab Bear', ...n(8, 'Forest')], hand: ['Craterhoof Behemoth'] }, { battlefield: ['Lab Dragon'] }]);
    const f = bf(s, 'Fynn, the Fangbearer'), bear = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1);
    s.put('Craterhoof Behemoth', 0, {}, { pay: n(8, 'Forest') }); s.settle(); s.show('Craterhoof trigger resolved'); const hoof = bf(s, 'Craterhoof Behemoth');
    deals(s); s.will(/block/i, () => [], 1); s.will(/order your/i, listed, 0, true);
    s.will(/assign|divide/i, (q) => { s.note(`parts: ${q.parts.map((p) => p.label).join(' | ')}; preset ${q.preset.join('/')}`); return q.parts.map((p) => (/Lab Dragon/.test(p.label) ? 1 : q.total - 1)); }, 0, true);
    hold(s); s.attack(['Fynn, the Fangbearer', 'Lab Bear', 'Craterhoof Behemoth']); hold(s, 0, false); hold(s); s.act({ kind: 'advance', seat: 0, until: 'declare_blockers', blockers: [{ blocker: dr, attacker: f }] }, 'blocks: Lab Dragon blocks Fynn'); s.replies(); s.show('blocks');
    dmg(s); s.show('after damage'); lives(s); hold(s, 0, false); s.settle(); s.show('end'); lives(s); s.note(`poison: ${s.t.players[1].poison}; damage on Fynn: ${hurt(s, f)}`);
  },
  'R2-054': () => {
    const s = new Stage('R2-054', [{ battlefield: ['Temur Ascendancy', ...n(5, 'Mountain')], hand: ['Goldspan Dragon', "Tamiyo's Safekeeping"] }, {}]);
    s.will(/draw/i, true, 0, true); s.will(/order your/i, listed, 0, true); deals(s);
    s.put('Goldspan Dragon', 0, {}, { pay: n(5, 'Mountain') }); s.settle(); s.show('Dragon, Ascendancy resolved'); hand(s);
    const d = bf(s, 'Goldspan Dragon'); chars(s, d);
    hold(s); s.attack(['Goldspan Dragon']); s.show('attack'); res(s); s.show('Treasure made');
    const tre = bf(s, 'Treasure'); s.abilities('Treasure');
    s.note("(script) #1 is the two-mana ability Goldspan grants");
    s.use(tre, 1, 0, { color: 'G' }); s.show('Treasure sacrificed for mana');
    s.will(/Safekeeping/i, [d], 0);
    s.put("Tamiyo's Safekeeping", 0, {}, { pay: [] }); s.show('Safekeeping cast'); res(s); s.show('the trigger resolved'); res(s); s.show('Safekeeping resolved'); hold(s, 0, false);
    adv(s, 'main2'); s.show('postcombat main'); lives(s); chars(s, d);
  },
  'R2-055': () => {
    const s = new Stage('R2-055', [{ battlefield: ["Mirri's Guile", ...n(5, 'Forest'), 'Mountain', 'Mountain'], library: ['Explore', 'Etali, Primal Conqueror', 'Forest'] }, { library: ['Forest', 'Forest', 'Wood Elves'] }]);
    s.note('(script) the table starts in your main phase: it goes a full turn round to reach your upkeep; Opp draws an extra Forest placed on top for that');
    s.note('CHANGED: the upkeep is reached by passing the turn');
    adv(s, 'next_turn'); s.settle(); s.will(/look at the top 3 cards of your library/i, true, 0); s.will(/Mirri's Guile — look at the top 3/, { top: [], away: ['Etali, Primal Conqueror', 'Forest', 'Explore'] }, 0);
    s.will(/put them back/i, (q) => ['Etali', 'Forest', 'Explore'].map((x) => q.items.find((i) => i.label.startsWith(x)).id), 0);
    adv(s, 'upkeep'); s.show('your upkeep'); s.resolveTop(); s.show('Guile resolved'); s.note(`your library top: ${s.t.players[0].zones.library.slice(0, 4).map((i) => s.name(i)).join(', ')}; Opp's: ${s.t.players[1].zones.library.slice(0, 3).map((i) => s.name(i)).join(', ')}`); hand(s);
    if (!(s.t.step === 'main1' && s.t.activeSeat === 0)) adv(s, 'main1'); s.show('main phase'); hand(s);
    s.will(/additional land/i, true, 0, true);
    const et = s.findAny('Etali, Primal Conqueror', 0);
    s.will(/cast|without paying/i, (q) => { if (q.kind === 'may') return true; s.note(`offered: ${q.among.map((i) => s.name(i)).join(', ')}`); return ['Wood Elves', 'Explore'].map((x) => q.among.find((i) => s.name(i) === x)).filter(Boolean).slice(0, q.max); }, 0, true);
    s.will(/search/i, (q) => (q.kind === 'may' ? true : [q.among.find((i) => s.name(i) === 'Forest')]), 0, true);
    s.put(et, 0, {}, { pay: [...n(5, 'Forest'), 'Mountain', 'Mountain'] }); s.resolveTop(); s.show('Etali resolved, trigger'); s.resolveTop(); s.show('trigger resolved: free spells on the stack'); s.resolveTop(); s.show('first of them resolved'); hand(s); s.resolveTop(); s.show('second resolved'); s.settle(); s.show('end'); hand(s);
  },
});
