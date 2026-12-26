// @ts-nocheck
// a transcript script, run with tsx
import { Stage, play } from '../stage';
import { altCosts } from '../../../engine/altCosts';
import { canSee } from '@/game/view';
import { withAllGranted } from '../../../engine/keywordAbilities';

const n = (k: number, c: string) => Array(k).fill(c) as string[];
const bf = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.find((i) => s.name(i) === name || s.name(i).split(' // ').includes(name));
const perms = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.filter((i) => s.name(i) === name);
const zone = (s: Stage, z: string, seat = 0) => s.note(`${s.t.players[seat].name} ${z}: ${s.t.players[seat].zones[z].map((i) => s.name(i)).join(', ') || 'empty'}`);
const hand = (s: Stage, seat = 0) => zone(s, 'hand', seat);
const lives = (s: Stage) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}`).join(', ')}`);
const chars = (s: Stage, iid: string) => { if (!iid || s.zoneOf(iid) !== 'battlefield') return s.note('not on the battlefield'); const c = s.chars(iid); s.note(`${s.name(iid)}: ${c.power}/${c.toughness} ${c.types ? `types ${JSON.stringify(c.types)} ` : ''}colors ${JSON.stringify(c.colors)} kw ${JSON.stringify(c.keywords)} controller ${s.t.players[s.t.cards[iid].controller].name}${s.t.cards[iid].tapped ? ' tapped' : ''}`); };
const alts = (s: Stage, name: string, seat = 0) => { const iid = s.findAny(name, seat); s.note(`${s.t.players[seat].name}, ${name} (${s.zoneOf(iid)}): cost ${s.cost(iid, seat)?.lines.join(' ')}; other ways offered: ${JSON.stringify(altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, seat, iid).map((a) => `${a.alt}: ${a.label}`))}`); };
const hold = (s: Stage, seat = 0, on = true) => s.act(on ? { kind: 'hold', seat, mode: 'all' } : { kind: 'hold', seat, on: false }, on ? 'raises a hand (hold all)' : 'lowers the hand');
const res = (s: Stage) => { s.replies(); const top = s.snap?.stack.items.at(-1)?.id; for (let i = 0; i < 12 && s.snap?.stack.items.some((x) => x.id === top); i++) { const p = s.snap.stack.priority; if (p === null || p === undefined || !s.act({ kind: 'pass', seat: p, keep: true }, 'passes')) break; s.replies(); } return s; };
const adv = (s, until) => { const turn = s.t.turn; const at = () => s.t.step === until || (until === 'end_step' && s.t.step === 'end'); for (let i = 0; i < 4; i++) { s.settle(); if (at() || s.t.turn !== turn) break; if (!s.act({ kind: 'advance', seat: s.t.activeSeat, until }, `goes to ${until}`)) break; s.replies(); if (at()) { s.settle(); break; } } return s; };
const noblock = (s: Stage, seat = 1) => s.will(/block with which/i, () => [], seat, true);
const idx = (s: Stage, iid: string, f: (a: any) => boolean = (a) => a.kind === 'activated' && !a.isManaAbility, face = 0) => s.behaviourOf(s.t.cards[iid].copyOf ?? s.t.cards[iid].defId).faces[face].abilities.findIndex(f);
/** Pass, every hand staying up, until this seat holds priority. */
const passTo = (s: Stage, seat = 0) => { for (let i = 0; i < 6 && s.snap.stack.priority !== seat; i++) if (!s.act({ kind: 'pass', seat: s.snap.stack.priority, keep: true }, 'passes')) break; return s; };
const yield_ = (s: Stage, to = 1) => { hold(s, to); s.act({ kind: 'pass', seat: s.t.activeSeat, keep: true }, 'passes'); return s; };
const deals = (s: Stage) => s.will(/^Combat damage/, 'Deal combat damage', undefined, true);
const offered = (s: Stage, pick: (q: any) => any) => (q: any) => { s.note(`offered: ${(q.among ?? q.options ?? []).map((i: string) => (q.options ? i : `${s.label(i)}${s.t.cards[i] ? `(${s.t.players[s.t.cards[i].controller].name})` : ''}`)).join(', ')}`); return pick(q); };
const byName = (s: Stage, name: string) => (q: any) => [q.among.find((i: string) => s.label(i) === name)];

/** An object asked for by name, in the order named. */
const pick = (s: Stage, ...ids: (() => string | string[])[]) => offered(s, (q) => ids.flatMap((f) => f()).filter((i) => q.among.includes(i)));
const mode = (s: Stage, re: RegExp) => offered(s, (q) => [String(q.options.findIndex((o: string) => re.test(o)))]);
/** Order triggers: the labels matching these, in this order (the first goes on the stack first). */
const order = (s: Stage, ...res: RegExp[]) => offered(s, (q) => { const k = (l: string) => { const i = res.findIndex((r) => r.test(l)); return i < 0 ? res.length : i; }; return [...q.items].sort((x: any, y: any) => k(x.label) - k(y.label)).map((i: any) => i.id); });
/** Answers to the block questions of a defending seat: [blocker id, words of the attacker]. */
const blocks = (s: Stage, seat: number, pairs: [() => string, RegExp][]) => { s.will(/block with which/i, offered(s, () => pairs.map(([b]) => b())), seat); for (const [, a] of pairs) s.will(/blocks which attacker/i, offered(s, (q) => Math.max(0, q.options.findIndex((o: string) => a.test(o)))), seat); };
const cmdr = (s: Stage, iid: string) => s.note(`${s.name(iid)}: zone ${s.zoneOf(iid)}, counters ${JSON.stringify(s.t.cards[iid].counters)}`);

/** A permanent's abilities with the granted ones, printed; returns the index of the first activated one that isn't a mana ability. */
const granted = (s: Stage, iid: string) => { const c = s.t.cards[iid]; const b = withAllGranted({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, iid, s.behaviourOf(c.copyOf ?? c.defId)); const l = b.faces[c.faceIndex ?? 0].abilities; s.note(`${s.name(iid)} abilities now: ${JSON.stringify(l.map((a, i) => `${i}: ${a.kind}${a.keyword ? ` ${a.keyword}` : ''} ${JSON.stringify(a.costs ?? '')}`))}`); return l.findIndex((a) => a.kind === 'activated' && !a.isManaAbility); };

play({
  'R3-029': () => {
    const s = new Stage('R3-029', [{ battlefield: ['Kolodin, Triumph Caster', ...n(8, 'Plains')], hand: ['Parhelion II'] }, { battlefield: ['Lab Dragon'] }]);
    const dr = bf(s, 'Lab Dragon', 1), kol = bf(s, 'Kolodin, Triumph Caster');
    s.put('Parhelion II', 0, {}, { pay: n(8, 'Plains') }); s.settle(); const par = bf(s, 'Parhelion II'); s.show('Parhelion and Kolodin trigger'); chars(s, par);
    deals(s); s.attack(['Parhelion II']); s.show('attack, trigger'); hold(s); res(s); s.show('attack trigger resolved'); chars(s, par); const angels = perms(s, 'Angel'); angels.forEach((i) => chars(s, i)); s.note(`combat: ${JSON.stringify(s.snap.overlay.combat?.attackers?.map((x) => ({ who: s.name(x.iid), at: s.t.players[x.defender]?.name })))}`); hold(s, 0, false);
    blocks(s, 1, [[() => dr, /Parhelion/]]); s.block([['Lab Dragon', 'Parhelion II']]); s.show('blocks'); adv(s, 'main2'); s.show('after combat'); s.note(`damage marked on Parhelion: ${s.snap.overlay.damage[par] ?? 0}`); lives(s);
    s.to('next_turn'); s.show("Opp's turn"); chars(s, par);
  },
  'R3-030': () => {
    const s = new Stage('R3-030', [{ battlefield: [...n(11, 'Island'), ...n(2, 'Plains')], hand: ['Wingmantle Chaplain', 'Corrupted Shapeshifter', 'Mnemonic Wall'], graveyard: ['Ponder'] }, {}]);
    const po = s.findAny('Ponder', 0);
    const birds = () => s.note(`Birds: ${perms(s, 'Bird').length}`);
    s.put('Wingmantle Chaplain', 0, {}, { pay: ['Plains', ...n(3, 'Island')] }); hold(s); res(s); s.show('Chaplain entered, trigger'); res(s); s.show('trigger resolved'); birds(); hold(s, 0, false);
    s.will(/becomes|which form|as it enters|Corrupted Shapeshifter/i, offered(s, (q) => (q.kind === 'choose_modes' ? [String(q.options.findIndex((o) => /0\/12/.test(o)))] : Math.max(0, q.options.findIndex((o) => /0\/12/.test(o))))));
    hold(s); s.put('Corrupted Shapeshifter', 0, {}, { pay: n(4, 'Island') }); s.show('Shapeshifter cast'); res(s); s.show('Shapeshifter resolved'); const cs = bf(s, 'Corrupted Shapeshifter'); chars(s, cs); hold(s, 0, false); s.settle(); birds();
    s.will(/order your/i, order(s, /Mnemonic/, /Chaplain/)); s.will(/choose a target/i, offered(s, () => [po])); s.will(/return target instant/i, true);
    hold(s); s.put('Mnemonic Wall', 0, {}, { pay: ['Plains', ...n(4, 'Island')] }); res(s); s.show('Wall entered, triggers'); res(s); s.show('top resolved'); res(s); s.show('next resolved'); hold(s, 0, false); s.settle(); s.show('end'); birds(); hand(s); perms(s, 'Bird').forEach((i) => chars(s, i));
  },
  'R3-031': () => {
    const s = new Stage('R3-031', [{ battlefield: ['The Queen of Dale', 'Galadriel, Light of Valinor', 'Arasta of the Endless Web'], hand: ['Rampant Growth'] }, { battlefield: n(2, 'Island'), hand: ['Ponder', 'Brainstorm'] }]);
    const rg = s.findAny('Rampant Growth', 0), q = bf(s, 'The Queen of Dale'), g = bf(s, 'Galadriel, Light of Valinor'), ar = bf(s, 'Arasta of the Endless Web');
    s.to('next_turn'); s.show("Opp's turn");
    const all = () => { [q, g, ar, ...perms(s, 'Human Soldier'), ...perms(s, 'Spider')].forEach((i) => chars(s, i)); };
    s.will(/order your/i, order(s, /Arasta/, /Queen/));
    s.will(/discard/i, offered(s, () => [rg]), 0);
    s.will(/choose 1 for Galadriel/i, mode(s, /\+1\/\+1/), 0); s.will(/choose 1 for Galadriel/i, mode(s, /Scry/), 0); s.will(/choose 1 for Galadriel/i, mode(s, /\{G\}\{G\}\{G\}/), 0);
    s.will(/scry/i, offered(s, (x) => ({ top: x.cards, away: [] })), 0);
    s.will(/shuffle/i, false, 1);
    s.will(/Ponder/i, offered(s, (x) => (x.kind === 'dig' ? { top: x.fit.slice(0, x.min), away: x.cards } : x.kind === 'order_library' ? { top: x.cards, away: [] } : x.kind === 'may' ? false : x.kind === 'order_items' ? x.items.map((i) => i.id) : x.among.slice(0, x.max))), 1, true);
    s.will(/Brainstorm/i, offered(s, (x) => (x.kind === 'dig' ? { top: x.fit.slice(0, x.max), away: x.cards.filter((c) => !x.fit.slice(0, x.max).includes(c)) } : x.kind === 'order_library' ? { top: x.cards.slice(0, 2), away: x.cards.slice(2) } : x.kind === 'order_items' ? x.items.map((i) => i.id) : x.among.slice(0, 2))), 1, true);
    s.put('Ponder', 1, {}, { pay: ['Island'] }); s.show('Ponder cast, triggers');
    res(s); s.show('Queen trigger resolved, Galadriel triggers'); res(s); s.show('counter mode resolved'); all();
    res(s); s.show('Arasta resolved, Galadriel triggers'); res(s); s.show('scry mode resolved'); hand(s);
    res(s); s.show('Ponder resolved');
    s.put('Brainstorm', 1, {}, { pay: ['Island'] }); s.show('Brainstorm cast'); res(s); s.show('Arasta resolved, Galadriel triggers'); res(s); s.show('next resolved'); all(); res(s); s.show('end'); all(); hand(s);
  },
  'R3-032': () => {
    const s = new Stage('R3-032', [{ battlefield: ['Yedora, Grave Gardener', 'Arcane Signet', ...n(7, 'Forest')], hand: ['Ainok Survivalist'] }, { battlefield: ['Sol Ring'] }, { battlefield: ['Lab Relic', 'Mountain'], hand: ['Lightning Bolt'] }]);
    const sol = bf(s, 'Sol Ring', 1), rel = bf(s, 'Lab Relic', 2), ai = s.findAny('Ainok Survivalist', 0);
    const fdn = () => { const c = s.chars(ai); if (c) s.note(`that permanent: name ${JSON.stringify(c.name)} ${c.power}/${c.toughness} types ${JSON.stringify(c.types ?? c.typeLine)} subtypes ${JSON.stringify(c.subtypes)} colors ${JSON.stringify(c.colors)} counters ${JSON.stringify(s.t.cards[ai].counters)} tapped ${s.t.cards[ai].tapped} faceDown ${s.t.cards[ai].faceDown}`); };
    alts(s, ai); s.put(ai, 0, { faceDown: 'megamorph' }, { pay: n(3, 'Forest') }); s.settle(); s.show('face down'); fdn();
    s.will(/target|destroy/i, offered(s, () => [sol]), 0);
    s.act({ kind: 'turn_face_up', seat: 0, iid: ai, pay: { sources: s.sources(n(2, 'Forest'), 0) } }, 'turns it face up (megamorph), 2 Forests'); s.replies(); s.show('face up, trigger'); fdn(); s.settle(); s.show('resolved');
    s.will(/target/i, offered(s, () => [ai]), 2); s.will(/face down|return/i, true, 0); yield_(s, 2); s.put('Lightning Bolt', 2, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); hold(s, 2, false); res(s); s.show('Bolt resolved'); s.settle(); s.show('Yedora resolved'); s.note(`zone ${s.zoneOf(ai)}`); fdn();
    s.will(/target|destroy/i, offered(s, () => [rel]), 0);
    s.act({ kind: 'turn_face_up', seat: 0, iid: ai, pay: { sources: s.sources(n(2, 'Forest'), 0) } }, 'turns the face-down Forest face up, 2 Forests'); s.replies(); s.show('face up, trigger'); s.settle(); s.show('end'); fdn();
  },
  'R3-033': () => {
    const s = new Stage('R3-033', [{ battlefield: ['Tyvar the Bellicose', 'Elvish Warmaster', 'High Perfect Morcant', 'Llanowar Elves'], hand: ['Elvish Mystic'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }]);
    const ty = bf(s, 'Tyvar the Bellicose'), wm = bf(s, 'Elvish Warmaster'), mo = bf(s, 'High Perfect Morcant'), ll = bf(s, 'Llanowar Elves'), dr = bf(s, 'Lab Dragon', 1), bear = bf(s, 'Lab Bear', 1), my = s.findAny('Elvish Mystic', 0);
    s.will(/-1\/-1|blight/i, offered(s, () => [dr]), 1, true); s.will(/order your/i, order(s, /Morcant/, /Warmaster/), 0);
    s.put(my, 0, {}, { pay: ['Llanowar Elves'] }); s.show('Mystic cast, Tyvar trigger'); hold(s); res(s); s.show('top resolved'); chars(s, ll); res(s); s.show('Mystic resolved, triggers'); res(s); s.show('next'); res(s); s.show('next'); hold(s, 0, false); s.settle(); s.show('all resolved'); chars(s, dr);
    s.abilities('High Perfect Morcant'); const tok = perms(s, 'Elf Warrior')[0];
    s.will(/tap/i, offered(s, () => [wm, my, tok])); s.will(/proliferate/i, offered(s, () => [ll, dr]));
    s.use(mo, idx(s, mo), 0); s.show('Morcant ability'); s.note(`tapped: ${[wm, my, tok].map((i) => `${s.name(i)} ${s.t.cards[i].tapped}`).join(', ')}`); s.settle(); s.show('proliferated'); chars(s, ll); chars(s, dr);
    deals(s); s.attack(['Tyvar the Bellicose', 'High Perfect Morcant']); s.show('attack'); hold(s); res(s); s.show('attack trigger resolved'); chars(s, ty); chars(s, mo); hold(s, 0, false);
    s.block([['Lab Bear', 'Tyvar the Bellicose']]); s.show('blocks');
    adv(s, 'main2'); s.show('after combat'); lives(s); s.note(`damage on Tyvar: ${s.snap.overlay.damage[ty] ?? 0}`);
  },
  'R3-034': () => {
    const s = new Stage('R3-034', [{ battlefield: n(16, 'Mountain'), hand: ['Etali, Primal Conqueror // Etali, Primal Sickness'], library: ['Mountain', 'Wall of Omens'] }, { battlefield: ['Lab Bear'], library: ['Forest', 'Lightning Greaves'] }]);
    const bear = bf(s, 'Lab Bear', 1), et = s.findAny('Etali, Primal Conqueror // Etali, Primal Sickness', 0), wo = s.findAny('Wall of Omens', 0), gr = s.findAny('Lightning Greaves', 1);
    s.will(/cast any of them/i, offered(s, () => [wo, gr]), 0);
    hold(s); s.put(et, 0, {}, { pay: n(7, 'Mountain') }); res(s); s.show('Etali entered, trigger'); res(s); s.show('trigger resolved'); zone(s, 'exile'); zone(s, 'exile', 1);
    res(s); s.show('next resolved'); res(s); s.show('next resolved'); res(s); s.show('next resolved'); hold(s, 0, false); s.settle(); s.show('all resolved'); s.note(`Greaves controller ${s.t.players[s.t.cards[gr].controller].name}`); hand(s);
    s.abilities('Etali, Primal Conqueror');
    s.will(/pay 2 life/i, true, 0, true);
    s.use(et, idx(s, et), 0, { pay: n(9, 'Mountain') }); s.show('transform activated'); lives(s); s.settle(); s.show('transformed'); chars(s, et);
    s.will(/target/i, offered(s, () => [et]), 0); s.use(gr, idx(s, gr), 0, { pay: [] }); s.settle(); s.show('equipped'); chars(s, et);
    deals(s); s.will(/assign|divide/i, offered(s, (q) => { s.note(`parts: ${q.parts.map((p) => p.label).join(' | ')}; total ${q.total}`); return q.parts.map((p) => (/Bear/.test(p.label) ? 2 : q.total - 2)); }), 0, true);
    s.will(/block with which/i, offered(s, () => [bear]), 1); s.attack([et]); s.show('attack and block'); adv(s, 'main2'); s.show('after combat'); lives(s); s.note(`Opp poison: ${s.t.players[1].poison}, lost ${s.t.players[1].lost ?? false}`);
  },
  'R3-035': () => {
    const s = new Stage('R3-035', [{ battlefield: n(6, 'Island'), hand: ['Archaeomancer', 'Arcane Signet'], graveyard: ['Mana Drain'] }, { battlefield: ['Plains', ...n(2, 'Forest')], hand: ['Swords to Plowshares', 'Heroic Intervention'] }]);
    const md = s.findAny('Mana Drain', 0), am = s.findAny('Archaeomancer', 0), hi = s.findAny('Heroic Intervention', 1);
    s.will(/instant or sorcery|Archaeomancer/i, offered(s, (q) => (q.kind === 'may' ? true : [md])), 0, true);
    hold(s); s.put(am, 0, {}, { pay: n(4, 'Island') }); res(s); s.show('Archaeomancer entered, trigger');
    s.will(/target/i, offered(s, () => [am]), 1); hold(s, 0, false); yield_(s, 1); s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); hold(s, 1, false); res(s); s.show('Swords resolved'); lives(s); s.settle(); s.show('trigger resolved'); hand(s);
    yield_(s, 1); s.put(hi, 1, {}, { pay: n(2, 'Forest') }); s.show('Intervention cast'); passTo(s, 0);
    s.will(/target/i, offered(s, (q) => [q.among.find((i) => s.label(i) === 'Heroic Intervention')]), 0); s.put(md, 0, {}, { pay: n(2, 'Island') }); s.show('Mana Drain cast'); hold(s, 1, false); res(s); s.show('Drain resolved'); s.settle(); zone(s, 'graveyard', 1);
    adv(s, 'beginning_of_combat'); s.show('beginning of combat (no mana yet?)');
    s.act({ kind: 'advance', seat: 0, until: 'main2' }, 'goes to main 2'); s.replies(); s.show('delayed trigger'); s.settle(); s.note(`step ${s.t.step}, turn ${s.t.turn}`); s.show('trigger resolved');
    s.put('Arcane Signet', 0, {}, { pay: [] }); s.settle(); s.show('Signet'); lives(s);
  },
  'R3-036': () => {
    const s = new Stage('R3-036', [{ battlefield: ['Beorn the Fierce', 'Silverback Elder', ...n(2, 'Forest')], hand: ['Masked Vandal'], graveyard: ['Lab Bear'] }, { battlefield: ['Sol Ring', 'Lab Relic'] }]);
    const beo = bf(s, 'Beorn the Fierce'), eld = bf(s, 'Silverback Elder'), sol = bf(s, 'Sol Ring', 1), rel = bf(s, 'Lab Relic', 1), lb = s.findAny('Lab Bear', 0), mv = s.findAny('Masked Vandal', 0);
    s.will(/choose 1 for Silverback/i, mode(s, /Destroy/), 0); s.will(/Silverback Elder.*target/i, offered(s, () => [sol]), 0);
    hold(s); s.put(mv, 0, {}, { pay: n(2, 'Forest') }); s.show('Vandal cast, Elder trigger');
    s.will(/choose a target for Masked Vandal/i, offered(s, () => [rel]), 0); res(s); s.show('Elder trigger resolved'); res(s); s.show('Vandal resolved, trigger');
    s.will(/exile a creature card/i, true, 0); s.will(/Masked Vandal/i, offered(s, () => [lb]), 0); res(s); s.show('Vandal trigger resolved'); zone(s, 'exile'); zone(s, 'exile', 1); zone(s, 'graveyard', 1); chars(s, mv); chars(s, eld); hold(s, 0, false);
    s.will(/Beorn.*target/i, offered(s, () => [eld]), 0); s.will(/attack .* with which/i, () => [], 0); s.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' }, 'goes to beginning of combat'); s.replies(); res(s); s.note(`step ${s.t.step}, turn ${s.t.turn}`); s.show('beginning of combat'); chars(s, eld); chars(s, mv); chars(s, beo); hand(s);
  },
  'R3-037': () => {
    const s = new Stage('R3-037', [{ command: ['Skullbriar, the Walking Grave'], battlefield: [...n(5, 'Swamp'), ...n(4, 'Forest')], hand: ['Void Beckoner'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }]);
    const sk = s.findAny('Skullbriar, the Walking Grave', 0), vb = s.findAny('Void Beckoner', 0);
    s.put(sk, 0, {}, { pay: ['Swamp', 'Forest'] }); s.settle(); s.show('Skullbriar cast');
    s.abilities('Void Beckoner'); s.will(/target/i, offered(s, () => [sk]), 0);
    s.use(vb, idx(s, vb, (a) => a.kind === 'activated'), 0, { pay: n(3, 'Swamp') }); s.show('cycled, triggers'); res(s); s.show('top resolved'); cmdr(s, sk); hand(s); res(s); s.show('next resolved'); hand(s); chars(s, sk);
    deals(s); hold(s, 0); s.attack([sk]); s.show('attack'); for (let i = 0; i < 12 && s.t.step !== 'combat_damage'; i++) { if (!s.act({ kind: 'pass', seat: s.snap.stack.priority ?? 0, keep: true }, 'passes')) break; s.replies(); } s.show('combat damage, trigger'); res(s); s.show('trigger resolved'); cmdr(s, sk); lives(s); s.note(`step ${s.t.step}`);
    s.will(/command zone/i, true, 0, true); s.will(/target for Swords/i, offered(s, () => [sk]), 1); hold(s, 1); s.act({ kind: 'pass', seat: 0, keep: true }, 'passes'); s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'], hold: true }); res(s); s.show('Swords resolved'); s.note(`step ${s.t.step}, turn ${s.t.turn}`); cmdr(s, sk); lives(s); hold(s, 1, false); hold(s, 0, false);
    adv(s, 'main2'); s.note(`cost now ${s.cost(sk, 0)?.lines.join(' ')}`); s.put(sk, 0, {}, { pay: ['Swamp', ...n(3, 'Forest')] }); s.settle(); s.show('recast'); cmdr(s, sk); chars(s, sk);
  },
  'R3-038': () => {
    const s = new Stage('R3-038', [{ battlefield: ['Evolution Sage', 'Lab Bear', 'Lab Elf', ...n(4, 'Forest')], hand: ['Evolving Wilds', 'Slippery Bogbonder'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }]);
    const bear = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf');
    s.setup({ type: 'counter', iid: elf, kind: '+1/+1', delta: 2 });
    const two = () => { cmdr(s, bear); cmdr(s, elf); chars(s, bear); chars(s, elf); };
    hold(s); s.land('Evolving Wilds'); s.show('Wilds played, Sage trigger'); const ew = bf(s, 'Evolving Wilds');
    s.will(/target/i, offered(s, () => [bear]), 1); hold(s, 0, false); yield_(s, 1); s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); hold(s, 1, false); passTo(s, 0);
    s.will(/Bogbonder.*target/i, offered(s, () => [bear]), 0);
    s.will(/move how many/i, 2, 0, true); s.will(/Slippery Bogbonder.*(from|which)/i, offered(s, () => [elf]), 0, true);
    s.will(/proliferate/i, offered(s, () => [bear]), 0, true);
    hold(s); s.put('Slippery Bogbonder', 0, {}, { pay: n(4, 'Forest') }); s.show('Bogbonder cast'); res(s); s.show('Bogbonder entered, trigger'); res(s); s.show('Bogbonder trigger resolved'); two();
    res(s); s.show('Swords resolves'); lives(s); two(); res(s); s.show('Sage trigger resolves'); two();
    s.will(/search/i, offered(s, (q) => q.among.slice(0, 1)), 0); s.abilities('Evolving Wilds'); s.use(ew, idx(s, ew), 0); s.show('Wilds activated'); res(s); s.show('search resolved'); res(s); s.show('Sage trigger resolved'); two(); hold(s, 0, false);
  },
  'R3-039': () => {
    const s = new Stage('R3-039', [{ battlefield: ['Havi, the All-Father', 'Toph, Earthbending Master'], graveyard: ['Galadriel, Light of Valinor', 'Marisi, Breaker of the Coil', 'The Queen of Dale'] }, { battlefield: n(4, 'Plains'), hand: ['Wrath of God'] }]);
    const g = s.findAny('Galadriel, Light of Valinor', 0), q = s.findAny('The Queen of Dale', 0);
    s.to('next_turn'); s.show("Opp's turn");
    s.will(/order your/i, order(s, /Toph/, /Havi/), 0);
    s.will(/Toph.*target|target.*Toph/i, offered(s, () => [q]), 0); s.will(/Havi.*target|target.*Havi/i, offered(s, () => [g]), 0);
    s.will(/choose 1 for Galadriel/i, mode(s, /\+1\/\+1/), 0);
    s.put('Wrath of God', 1, {}, { pay: n(4, 'Plains') }); res(s); s.show('Wrath resolved, triggers'); zone(s, 'graveyard');
    res(s); s.show('top resolved'); res(s); s.show('next resolved'); res(s); s.show('Galadriel trigger resolved'); s.settle(); s.show('end'); chars(s, g); chars(s, q); zone(s, 'graveyard');
  },
  'R3-040': () => {
    const s = new Stage('R3-040', [{ battlefield: ['Toph, the First Metalbender', 'Lotus Cobra'], hand: ['Slagwoods Bridge', 'Sol Ring'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }]);
    const br = s.findAny('Slagwoods Bridge', 0), so = s.findAny('Sol Ring', 0);
    s.will(/mana|color/i, offered(s, (q) => (q.options ? (q.kind === 'choose_modes' ? [String(q.options.findIndex((o) => /green|\{G\}/i.test(o)))] : Math.max(0, q.options.findIndex((o) => /green|\{G\}|^G$/i.test(o)))) : q.among)), 0, true);
    s.will(/attack .* with which/i, () => [], 0, true); hold(s); s.land(br); s.show('Bridge played, Cobra trigger'); res(s); s.show('resolved');
    hold(s, 0, false); s.put(so, 0, {}, {}); s.show('Sol Ring cast'); s.settle(); s.show('Sol Ring and triggers resolved'); chars(s, so); chars(s, br); s.abilities('Sol Ring');
    s.will(/Toph.*target|target.*Toph|earthbend/i, offered(s, (x) => { s.note(`offered ids: ${x.among.map((i) => s.name(i)).join(', ')}`); return [br]; }), 0);
    adv(s, 'end_step'); s.note(`step ${s.t.step}`); s.show('end step'); chars(s, br);
    s.will(/target/i, offered(s, () => [br]), 1); if (s.snap.stack.items.length) res(s); if (s.snap.stack.priority === 0) s.act({ kind: 'pass', seat: 0, keep: true }, 'passes'); s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); hold(s); res(s); s.show('Bolt resolved'); chars(s, br); cmdr(s, br); s.note(`damage: ${s.snap.overlay.damage[br] ?? 0}`);
  },
  'R3-041': () => {
    const s = new Stage('R3-041', [{ battlefield: ['Aura Shards', 'Mountain', ...n(2, 'Forest')], hand: ['Agitator Ant'] }, { battlefield: ['Lab Dragon', 'Lab Bear', 'Sol Ring', 'Lab Relic'] }]);
    const sol = bf(s, 'Sol Ring', 1), dr = bf(s, 'Lab Dragon', 1), bear = bf(s, 'Lab Bear', 1), ant = s.findAny('Agitator Ant', 0);
    s.will(/Aura Shards.*target|target.*Aura Shards/i, offered(s, () => [sol]), 0); s.will(/destroy|Aura Shards/i, (q) => true, 0);
    s.put(ant, 0, {}, { pay: ['Mountain', 'Forest', 'Forest'] }); s.settle(); s.show('Ant cast, Shards resolved');
    s.will(/attack .* with which/i, () => [], 0, true); s.will(/Agitator Ant/i, offered(s, (q) => (q.kind === 'may' ? true : [ant])), 0, true); s.will(/Agitator Ant/i, offered(s, (q) => (q.kind === 'may' ? true : [dr])), 1, true);
    adv(s, 'end_step'); s.note(`step ${s.t.step}`); s.show('end step, trigger resolved'); chars(s, ant); chars(s, dr); chars(s, bear); s.note(`goad: ${JSON.stringify(s.snap.overlay.goaded ?? s.snap.overlay.goad)}`);
    s.will(/attack .* with which/i, offered(s, () => []), 1); s.will(/attack .* with which/i, offered(s, () => [dr]), 1); noblock(s, 0);
    s.show("Opp's turn has begun"); s.act({ kind: 'advance', seat: 1, until: 'declare_attackers' }, 'goes to the declaration of attackers'); s.replies(); s.show('after the declaration'); s.note(`step ${s.t.step}, turn ${s.t.turn}`); lives(s);
  },
  'R3-042': () => {
    const s = new Stage('R3-042', [{ battlefield: ['Henzie "Toolbox" Torre', 'Silverback Elder', ...n(8, 'Swamp')], hand: ['Archon of Cruelty'] }, { battlefield: ['Lab Dragon', 'Lab Bear'], hand: n(2, 'Forest') }]);
    const ar = s.findAny('Archon of Cruelty', 0), dr = bf(s, 'Lab Dragon', 1), bear = bf(s, 'Lab Bear', 1);
    alts(s, ar);
    s.will(/choose 1 for Silverback/i, mode(s, /gain 4/i), 0); s.will(/sacrifice/i, offered(s, () => [bear]), 1); s.will(/sacrifice a creature|Archon.*sacrific/i, offered(s, () => [dr]), 1); s.will(/discard/i, offered(s, (q) => q.among.slice(0, 1)), 1, true);
    hold(s); s.put(ar, 0, { alt: 'blitz' }, { pay: n(8, 'Swamp') }); s.show('cast for blitz'); res(s); s.show('Elder trigger resolved'); lives(s); res(s); s.show('Archon resolved, trigger'); res(s); s.show('ETB resolved'); lives(s); chars(s, ar); hold(s, 0, false);
    deals(s); noblock(s); s.attack([ar]); s.show('attack, trigger'); s.settle(); s.show('trigger resolved'); adv(s, 'main2'); s.show('after combat'); lives(s); hand(s);
    adv(s, 'end_step'); s.note(`step ${s.t.step}`); s.settle(); s.show('end step'); hand(s); zone(s, 'graveyard'); lives(s);
  },
  'R3-043': () => {
    const s = new Stage('R3-043', [{ command: ['Ozai, the Phoenix King'], battlefield: ['The Irencrag', 'Enduring Courage', ...n(7, 'Mountain'), ...n(4, 'Swamp')] }, { battlefield: ['Lab Bear'] }]);
    const oz = s.findAny('Ozai, the Phoenix King', 0), ic = bf(s, 'The Irencrag'), bear = bf(s, 'Lab Bear', 1);
    s.will(/order your/i, order(s, /Courage/, /Irencrag/), 0); s.will(/this becomes/i, true, 0, true);
    s.put(oz, 0, {}, { pay: [...n(4, 'Mountain'), ...n(2, 'Swamp')] }); s.settle(); s.show('Ozai entered, triggers resolved'); chars(s, oz); const ev = () => { const c = s.chars(ic); s.note(`the Irencrag now: name ${JSON.stringify(c.name)} type line ${JSON.stringify(c.typeLine)} tapped ${s.t.cards[ic].tapped}`); }; ev();
    const eq = granted(s, ic); s.will(/target/i, offered(s, () => [oz]), 0); s.use(ic, eq, 0, { pay: n(3, 'Mountain') }); s.settle(); s.show('equipped'); chars(s, oz);
    s.will(/attack .* with which/i, () => [], 0, true); hold(s); s.attack([oz]); s.show('attack, trigger'); res(s); s.show('firebending resolved'); chars(s, oz);
    for (const sw of perms(s, 'Swamp').filter((i) => !s.t.cards[i].tapped)) s.use(sw, 0, 0, { pay: [] }); s.show('two Swamps tapped, nothing spent'); chars(s, oz);
    noblock(s, 1); s.block([['Lab Bear', 'Ozai, the Phoenix King']]); hold(s, 1); s.show('after the block attempt'); s.note(`step ${s.t.step}`);
    for (let i = 0; i < 4 && s.t.step === 'declare_attackers'; i++) { if (!s.act({ kind: 'pass', seat: s.snap.stack.priority ?? 0, keep: true }, 'passes')) break; s.replies(); }
    s.show('next step'); s.note(`step ${s.t.step}, floating ${JSON.stringify(s.snap.pool)} tied ${JSON.stringify(s.snap.tied)}`); chars(s, oz); hold(s, 1, false); hold(s, 0, false);
    s.act({ kind: 'advance', seat: 0, until: 'main2' }, 'goes to main 2'); s.replies(); s.settle(); s.show('main 2'); s.note(`step ${s.t.step}, turn ${s.t.turn}, floating ${JSON.stringify(s.snap.pool)} tied ${JSON.stringify(s.snap.tied)}`); chars(s, oz); lives(s);
  },
  'R3-044': () => {
    const s = new Stage('R3-044', [{ battlefield: ['Masked Vandal', ...n(5, 'Forest')], hand: ['Amanda Grayson, Logic\'s Link', 'Farseek', 'Forest'], library: ['Irrigated Farmland'] }, {}]);
    const am = s.findAny("Amanda Grayson, Logic's Link", 0), mv = bf(s, 'Masked Vandal'), fm = s.findAny('Irrigated Farmland', 0), fo = s.findAny('Forest', 0, 'hand');
    alts(s, am); s.put(am, 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show('Amanda cast'); perms(s, 'Forest').forEach((i) => s.note(`Forest tapped ${s.t.cards[i].tapped}`));
    s.will(/search/i, offered(s, (q) => { s.note(`Farmland offered: ${q.among.includes(fm)}`); return [fm]; }), 0);
    s.will(/target/i, offered(s, () => [am]), 0); s.will(/target/i, offered(s, () => [mv]), 0);
    s.put('Farseek', 0, {}, { pay: n(2, 'Forest') }); s.settle(); s.show('Farseek and Amanda trigger'); chars(s, am); s.note(`Farmland tapped ${s.t.cards[fm].tapped}`); chars(s, fm);
    s.land(fo, 0); s.settle(); s.show('Forest played, trigger'); chars(s, mv); chars(s, am);
  },
  'R3-045': () => {
    const s = new Stage('R3-045', [{ battlefield: ['Savage Ventmaw', 'Forest'], hand: ['Temple of Abandon', 'Surrak and Goreclaw'], library: ['Lightning Bolt'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }]);
    const vm = bf(s, 'Savage Ventmaw'), fo = bf(s, 'Forest'), bolt = s.findAny('Lightning Bolt', 0), sg = s.findAny('Surrak and Goreclaw', 0);
    const pool = () => s.note(`step ${s.t.step}, floating ${JSON.stringify(s.snap.pool)} tied ${JSON.stringify(s.snap.tied)}`);
    const go = (seat) => s.act({ kind: 'pass', seat, keep: true }, 'passes') && s.replies();
    hold(s, 0); s.attack([vm]); s.show('attack, trigger'); hold(s, 1); res(s); s.show('trigger resolved'); pool();
    s.use(fo, 0, 0, { pay: [] }); pool();
    go(s.snap.stack.priority); go(s.snap.stack.priority); s.show('after both pass'); pool();
    if (s.snap.stack.priority === 0) go(0);
    s.will(/target/i, offered(s, () => [vm]), 1); s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'], hold: true }); res(s); s.show('Swords resolved'); lives(s); pool(); hold(s, 1, false); hold(s, 0, false);
    adv(s, 'main2'); s.show('main 2'); pool(); lives(s);
    s.will(/scry/i, offered(s, (q) => ({ top: [], away: q.cards })), 0); s.land('Temple of Abandon'); s.settle(); s.show('Temple played, scry'); chars(s, bf(s, 'Temple of Abandon')); s.note(`top card: ${s.name(s.t.players[0].zones.library[0])}; bottom card: ${s.name(s.t.players[0].zones.library.at(-1))}`); pool();
    s.put(sg, 0, {}, { pay: [] }); s.settle(); s.show('Surrak and Goreclaw'); pool();
  },
  'R3-046': () => {
    const s = new Stage('R3-046', [{ battlefield: ['Combat Celebrant', 'Elturel Survivors'] }, { battlefield: n(3, 'Forest') }, { battlefield: n(5, 'Forest') }]);
    const cc = bf(s, 'Combat Celebrant'), es = bf(s, 'Elturel Survivors');
    const who = () => { [cc, ...perms(s, 'Elturel Survivors')].forEach((i) => chars(s, i)); s.note(`combat: ${JSON.stringify(s.snap.overlay.combat?.attackers?.map((x) => ({ who: s.name(x.iid), at: s.t.players[x.defender]?.name })))}`); };
    s.will(/exert/i, offered(s, (q) => (q.kind === 'may' ? true : [cc])), 0);
    s.will(/order your/i, order(s, /Celebrant/, /Elturel|myriad/i), 0); s.will(/myriad.*create a token|create a token copy/i, offered(s, (q) => (q.kind === 'may' ? true : q.kind === 'choose_modes' ? ['0'] : 0)), 0, true);
    s.will(/attack with which creatures/i, offered(s, () => [es]), 0); s.will(/attacks whom/i, offered(s, (q) => q.options.indexOf('Cara')), 0); s.will(/copy of Elturel Survivors attacking Opp/i, 0, 0);
    deals(s); noblock(s, 1); noblock(s, 2); hold(s);
    s.attack([cc, es]); s.show('attack, triggers'); res(s); s.show('myriad resolved'); who(); res(s); s.show('Celebrant trigger resolved'); who(); hold(s, 0, false);
    s.act({ kind: 'advance', seat: 0, until: 'end_of_combat' }, 'goes through the first combat'); s.replies(); s.settle(); s.note(`step ${s.t.step}, turn ${s.t.turn}`); s.show('after both combats'); lives(s); s.note(`tokens left: ${perms(s, 'Elturel Survivors').length - 1}`);
    who();
  },
  'R3-047': () => {
    const s = new Stage('R3-047', [{ command: ['Tannuk, Steadfast Second'], battlefield: n(3, 'Mountain'), hand: ['Ugin\'s Labyrinth', 'The Irencrag', 'Kozilek, Butcher of Truth', 'Void Beckoner'] }, {}]);
    const ko = s.findAny('Kozilek, Butcher of Truth', 0), ic = s.findAny('The Irencrag', 0), ta = s.findAny('Tannuk, Steadfast Second', 0);
    s.will(/exile|Imprint|Labyrinth/i, offered(s, (q) => (q.kind === 'may' ? true : [ko])), 0, true);
    s.land("Ugin's Labyrinth"); s.settle(); s.show('Labyrinth, trigger resolved'); zone(s, 'exile'); const lab = bf(s, "Ugin's Labyrinth");
    s.put(ic, 0, {}, { pay: ["Ugin's Labyrinth"] }); s.settle(); s.show('Irencrag');
    s.will(/this becomes/i, true, 0, true); s.put(ta, 0, {}, { pay: ['The Irencrag', ...n(3, 'Mountain')] }); s.settle(); s.show('Tannuk, trigger resolved'); chars(s, ic); { const c = s.chars(ic); s.note(`the Irencrag now: name ${JSON.stringify(c.name)} type line ${JSON.stringify(c.typeLine)}`); } chars(s, ta); granted(s, ic); zone(s, 'exile');
    s.abilities("Ugin's Labyrinth"); s.use(lab, idx(s, lab), 0, { pay: [] }); s.settle(); s.show('tried the return ability');
  },
  'R3-048': () => {
    const s = new Stage('R3-048', [{ battlefield: ['Lab Bear', ...n(3, 'Swamp')], hand: ['Victimize'], graveyard: ['Kogla, the Titan Ape', 'Archon of Cruelty'] }, { battlefield: ['Lab Elf'] }, { battlefield: ['Lab Dragon'], hand: ['Forest'] }, {}]);
    const bear = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 2), ko = s.findAny('Kogla, the Titan Ape', 0), ar = s.findAny('Archon of Cruelty', 0);
    s.will(/choose.*target.*Victimize/i, offered(s, () => [ko, ar]), 0); s.will(/Victimize.*sacrifice/i, offered(s, () => [bear]), 0);
    s.will(/order your/i, order(s, /Kogla/, /Archon/), 0); s.will(/which opponent/i, offered(s, (q) => [q.among[1]]), 0); s.will(/target for Kogla/i, offered(s, () => [dr]), 0); s.will(/target for Archon/i, offered(s, (q) => { s.note(`seats offered: ${JSON.stringify(q.among ?? q.options)}`); return [(q.among ?? []).find((x) => /2/.test(String(x))) ?? 'Cara']; }), 0);
    s.will(/sacrifice a creature or planeswalker/i, offered(s, () => [dr]), 2); s.will(/discard/i, offered(s, (q) => q.among.slice(0, 1)), 2);
    hold(s); s.put('Victimize', 0, {}, { pay: n(3, 'Swamp') }); s.show('Victimize cast'); res(s); s.show('Victimize resolved, triggers'); chars(s, bf(s, 'Kogla, the Titan Ape')); chars(s, bf(s, 'Archon of Cruelty'));
    res(s); s.show('top resolved'); lives(s); res(s); s.show('next resolved'); hold(s, 0, false); s.settle(); s.show('end'); s.note(`damage on Kogla: ${s.snap.overlay.damage[ko] ?? 0}`); zone(s, 'graveyard'); lives(s);
  },
  'R3-049': () => {
    const s = new Stage('R3-049', [{ battlefield: n(6, 'Mountain'), hand: ['Rain of Riches', 'Arcane Signet', 'Lightning Bolt'], library: ['Mountain', 'Sylvan Library', 'Sol Ring'] }, {}]);
    const sr = s.findAny('Sol Ring', 0), mt = s.findAny('Mountain', 0, 'library'), sy = s.findAny('Sylvan Library', 0);
    s.put('Rain of Riches', 0, {}, { pay: n(5, 'Mountain') }); s.settle(); s.show('Rain of Riches'); s.note(`Treasures: ${perms(s, 'Treasure').length}`);
    s.will(/cast/i, offered(s, (q) => (q.kind === 'may' ? true : q.among?.slice(0, 1) ?? true)), 0, true);
    hold(s); s.put('Arcane Signet', 0, {}, { pay: ['Mountain', 'Treasure:R'] }); s.show('Signet cast, cascade trigger'); res(s); s.show('cascade resolved'); res(s); s.show('next resolved'); res(s); s.show('next resolved'); hold(s, 0, false); s.settle(); s.show('after'); s.note(`library bottom two: ${s.t.players[0].zones.library.slice(-2).map((i) => s.name(i)).join(', ')}; zones ${[sr, mt, sy].map((i) => s.zoneOf(i)).join(', ')}`);
    s.will(/target/i, 'Opp', 0); hold(s); s.put('Lightning Bolt', 0, {}, { pay: ['Treasure:R'] }); s.show('Bolt cast'); res(s); s.show('resolved'); hold(s, 0, false); lives(s);
  },
  'R3-050': () => {
    const s = new Stage('R3-050', [{ battlefield: ['Yedora, Grave Gardener', 'Lightning Greaves', ...n(8, 'Forest')], hand: ['Proteus Machine', 'Bumi, Eclectic Earthbender'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }]);
    const pm = s.findAny('Proteus Machine', 0), bu = s.findAny('Bumi, Eclectic Earthbender', 0), gr = bf(s, 'Lightning Greaves');
    const it = () => { const c = s.chars(pm); s.note(`that permanent: zone ${s.zoneOf(pm)}; name ${JSON.stringify(c?.name)} ${c?.power}/${c?.toughness} type line ${JSON.stringify(c?.typeLine)} kw ${JSON.stringify(c?.keywords)} counters ${JSON.stringify(s.t.cards[pm].counters)} faceDown ${s.t.cards[pm].faceDown} tapped ${s.t.cards[pm].tapped} chosen ${JSON.stringify(s.t.cards[pm].chosen)}`); };
    s.put(pm, 0, { faceDown: 'morph' }, { pay: n(3, 'Forest') }); s.settle(); it();
    s.will(/target/i, offered(s, () => [pm]), 1); s.will(/face down|return/i, true, 0); yield_(s, 1); s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); hold(s, 1, false); res(s); s.settle(); s.show('Bolt and Yedora resolved'); it();
    s.will(/target for Bumi/i, offered(s, () => [pm]), 0); s.put(bu, 0, {}, { pay: n(5, 'Forest') }); s.settle(); s.show('Bumi entered'); it();
    s.will(/creature type/i, offered(s, (q) => { s.note(`question kind ${q.kind}`); return q.options ? Math.max(0, q.options.findIndex((o) => o === 'Elf')) : 'Elf'; }), 0);
    s.act({ kind: 'turn_face_up', seat: 0, iid: pm, pay: { sources: [] } }, 'turns it face up (morph {0})'); s.replies(); s.settle(); s.show('face up'); it();
    s.will(/target/i, offered(s, () => [bu]), 0); s.use(gr, idx(s, gr), 0, { pay: [] }); s.settle(); s.show('Greaves equipped');
    deals(s); noblock(s); hold(s); s.attack([bu, pm]); s.show('attack, trigger'); res(s); s.show('Bumi trigger resolved'); it(); chars(s, bu); hold(s, 0, false); adv(s, 'main2'); s.show('after combat'); lives(s);
  },
  'R3-051': () => {
    const s = new Stage('R3-051', [{ battlefield: ['Sylvan Library', ...n(8, 'Forest')], hand: ['Lab Bear'], library: ['Elvish Warmaster', 'Surrak and Goreclaw', 'Cultivate'] }, { battlefield: ['Lab Elf'] }]);
    const wm = s.findAny('Elvish Warmaster', 0), sg = s.findAny('Surrak and Goreclaw', 0), cu = s.findAny('Cultivate', 0), elf = bf(s, 'Lab Elf', 1);
    s.t = { ...s.t, step: 'upkeep' }; s.note('(script) the step is set to your upkeep of turn 3');
    s.will(/draw (two|2)/i, true, 0);
    s.will(/Sylvan Library/i, offered(s, (q) => { if (q.kind === 'may' || q.kind === 'pay') return /Cultivate/.test(q.text) ? false : true; if (q.kind === 'choose_objects') { s.note(`from: ${q.among.map((i) => s.name(i)).join(', ')}`); if (q.max >= 2 && /choose/i.test(q.text)) return [sg, cu]; return /top|put/i.test(q.text) ? [cu] : [sg]; } if (q.kind === 'order_library') return { top: q.cards, away: [] }; if (q.options) { const i = q.options.findIndex((o) => (/Cultivate/.test(q.text) ? /top|back|put/i : /pay|4 life/i).test(o)); return q.kind === 'choose_modes' ? [String(Math.max(0, i))] : Math.max(0, i); } return true; }), 0, true);
    s.act({ kind: 'advance', seat: 0, until: 'draw' }, 'goes to the draw step'); s.replies(); s.settle(); s.show('draw step, Library resolved'); s.note(`step ${s.t.step}`); hand(s); lives(s); s.note(`library top: ${s.t.players[0].zones.library.slice(0, 3).map((i) => s.name(i)).join(', ')}`);
    adv(s, 'main1'); s.note(`step ${s.t.step}`);
    s.put(sg, 0, {}, { pay: n(6, 'Forest') }); s.settle(); s.put(wm, 0, {}, { pay: n(2, 'Forest') }); s.settle(); s.show('both cast, triggers resolved'); chars(s, wm); chars(s, sg);
    deals(s); s.will(/assign|divide/i, offered(s, (q) => { s.note(`parts: ${q.parts.map((p) => p.label).join(' | ')}; total ${q.total}`); return q.parts.map((p) => (/Elf/.test(p.label) ? 1 : q.total - 1)); }), 0, true);
    s.attack([wm]); s.show('attack'); s.block([['Lab Elf', 'Elvish Warmaster']]); s.show('block'); adv(s, 'main2'); s.show('after combat'); lives(s); s.note(`Warmaster damage ${s.snap.overlay.damage[wm] ?? 0}`);
  },
  'R3-052': () => {
    const s = new Stage('R3-052', [{ battlefield: ['The Queen of Dale', 'Lab Dragon', 'Lab Relic'], hand: ['Rampant Growth'] }, { battlefield: [...n(7, 'Plains'), 'Lab Bear'], hand: ['White Sun\'s Twilight'] }]);
    const rg = s.findAny('Rampant Growth', 0);
    s.to('next_turn'); s.show("Opp's turn");
    s.will(/discard/i, offered(s, () => [rg]), 0);
    hold(s); s.put("White Sun's Twilight", 1, { x: 5 }, { pay: n(7, 'Plains') }); s.show('Twilight cast, Queen trigger'); res(s); s.show('Queen resolved'); hand(s); res(s); s.show('Twilight resolved'); lives(s); perms(s, 'Phyrexian Mite', 1).slice(0, 1).forEach((i) => chars(s, i)); s.note(`Opp permanents: ${s.t.players[1].zones.battlefield.map((i) => s.name(i)).join(', ')}`); hold(s, 0, false);
  },
  'R3-053': () => {
    const s = new Stage('R3-053', [{ battlefield: ['Avatar Kyoshi, Earthbender', 'Toph, Earthbending Master', 'Mountain'], hand: ['Evolving Wilds', 'Sol Ring'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }, {}, {}]);
    const mt = bf(s, 'Mountain'), ky = bf(s, 'Avatar Kyoshi, Earthbender');
    const xp = () => s.note(`experience: ${JSON.stringify(s.t.players[0].counters ?? s.t.players[0].experience)}`);
    s.land('Evolving Wilds'); s.settle(); const ew = bf(s, 'Evolving Wilds'); s.will(/search/i, offered(s, (q) => q.among.slice(0, 1)), 0); s.use(ew, idx(s, ew), 0); s.settle(); xp();
    s.put('Sol Ring', 0, {}, { pay: ['Mountain'] }); s.settle(); s.show('lands and Sol Ring');
    s.will(/target for Avatar Kyoshi/i, offered(s, () => [mt]), 0); s.will(/target for Toph/i, offered(s, () => [mt]), 0); s.will(/attack .* with which/i, () => [], 0, true);
    s.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' }, 'goes to beginning of combat'); s.replies(); res(s); s.note(`step ${s.t.step}`); s.show('Kyoshi trigger resolved'); chars(s, mt); chars(s, ky);
    hold(s); s.attack([[ky, 2], [mt, 1]]); s.show('attack, Toph trigger'); res(s); s.show('Toph trigger resolved'); chars(s, mt);
    hold(s, 1); s.act({ kind: 'pass', seat: 0, keep: true }, 'passes'); s.replies(); s.act({ kind: 'pass', seat: 1, keep: true }, 'passes'); s.replies(); s.note(`step ${s.t.step}, priority ${s.t.players[s.snap.stack.priority]?.name}`); if (s.snap.stack.priority === 0) s.act({ kind: 'pass', seat: 0, keep: true }, 'passes');
    s.will(/choose a target for Swords/i, offered(s, () => [mt]), 1); s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'], hold: true }); res(s); s.show('Swords resolved, triggers'); res(s); s.show('next'); res(s); s.show('next'); lives(s); chars(s, mt); xp(); hold(s, 1, false); hold(s, 0, false);
    deals(s); adv(s, 'main2'); s.show('after damage'); lives(s); chars(s, mt); cmdr(s, mt); xp();
  },
  'R3-054': () => {
    const s = new Stage('R3-054', [{ battlefield: ['Combat Celebrant', 'Crystalline Giant'] }, {}, { battlefield: ['Lab Dragon'] }]);
    const cc = bf(s, 'Combat Celebrant'), gi = bf(s, 'Crystalline Giant'), dr = bf(s, 'Lab Dragon', 2);
    for (const kind of ['flying', 'first strike', 'deathtouch', 'hexproof', 'lifelink', 'menace', 'reach', 'trample', '+1/+1']) s.setup({ type: 'counter', seat: 0, iid: gi, kind, delta: 1 });
    s.will(/exert/i, offered(s, (q) => (q.kind === 'may' ? true : [cc])), 0);
    s.will(/attack with which creatures/i, offered(s, () => [gi, cc]), 0); s.will(/attack with which creatures/i, offered(s, () => [gi]), 0); s.will(/Giant attacks whom/i, offered(s, (q) => q.options.indexOf('Cara')), 0, true); s.will(/Celebrant attacks whom/i, offered(s, (q) => q.options.indexOf('Opp')), 0, true);
    s.will(/: attack whom\?/i, offered(s, (q) => q.options.indexOf('Split them up')), 0);
    const pass = () => { s.act({ kind: 'pass', seat: s.snap.stack.priority ?? 0, keep: true }, 'passes'); s.replies(); };
    hold(s); s.act({ kind: 'advance', seat: 0, until: 'beginning_of_combat' }, 'goes to beginning of combat'); s.replies(); s.show('Giant trigger'); res(s); s.note(`step ${s.t.step}`); s.show('Giant trigger resolved'); cmdr(s, gi); chars(s, gi);
    deals(s); noblock(s, 1); s.will(/block with which/i, offered(s, () => [dr]), 2); s.will(/block with which/i, offered(s, () => []), 2, true); s.will(/blocks which attacker/i, 0, 2);
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers' }, 'goes to the declaration of attackers'); s.replies(); s.show('attack'); s.note(`combat: ${JSON.stringify(s.snap.overlay.combat?.attackers?.map((x) => ({ who: s.name(x.iid), at: s.t.players[x.defender]?.name })))}`); chars(s, gi); res(s); s.show('Celebrant trigger resolved');
    s.block([['Lab Dragon', 'Crystalline Giant']]); s.show('after the block attempt'); s.note(`step ${s.t.step}`);
    for (let i = 0; i < 14 && !(s.snap.stack.items.length && s.t.step === 'beginning_of_combat'); i++) pass(); s.note(`step ${s.t.step}, turn ${s.t.turn}`); s.show('the additional combat, Giant trigger'); lives(s);
    res(s); s.show('Giant trigger resolved again'); cmdr(s, gi); chars(s, gi);
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers' }, 'goes to the second declaration of attackers'); s.replies(); s.show('second attack'); s.note(`combat: ${JSON.stringify(s.snap.overlay.combat?.attackers?.map((x) => ({ who: s.name(x.iid), at: s.t.players[x.defender]?.name })))}`); hold(s, 0, false);
    s.act({ kind: 'advance', seat: 0, until: 'main2' }, 'goes to main 2'); s.replies(); s.show('after'); lives(s);
  },
  'R3-055': () => {
    const s = new Stage('R3-055', [{ battlefield: ['Kolodin, Triumph Caster', 'The Regalia', ...n(7, 'Plains')], hand: ['Gloryheath Lynx', 'Salvation Engine'], graveyard: ['Sol Ring'], library: ['Lab Bear', 'Mountain', 'Plains'] }, {}]);
    const kol = bf(s, 'Kolodin, Triumph Caster'), reg = bf(s, 'The Regalia'), ly = s.findAny('Gloryheath Lynx', 0), se = s.findAny('Salvation Engine', 0), so = s.findAny('Sol Ring', 0), bear = s.findAny('Lab Bear', 0), mt = s.findAny('Mountain', 0, 'library'), pl = s.findAny('Plains', 0, 'library');
    s.put(ly, 0, {}, { pay: n(2, 'Plains') }); s.settle(); chars(s, ly); s.put(se, 0, {}, { pay: n(5, 'Plains') }); s.settle(); s.show('both cast, Kolodin resolved'); chars(s, ly); chars(s, se);
    s.abilities('The Regalia'); s.will(/crew|tap/i, offered(s, () => [kol]), 0); s.use(reg, idx(s, reg, (a) => a.keyword === 'crew' || a.kind === 'activated'), 0, { pay: [] }); s.settle(); s.show('Regalia crewed'); chars(s, reg); chars(s, se); chars(s, ly);
    s.will(/order your/i, order(s, /Lynx/, /Salvation/, /Regalia/), 0); s.will(/target/i, offered(s, () => [so]), 0); s.will(/search/i, offered(s, (q) => [q.among.includes(pl) ? pl : q.among[0]]), 0); s.will(/Lynx/i, true, 0, true);
    deals(s); hold(s); s.attack([ly, se, reg]); s.show('attack, triggers'); res(s); s.show('top resolved'); res(s); s.show('next resolved'); res(s); s.show('last resolved'); zone(s, 'hand'); s.note(`Mountain: ${s.zoneOf(mt)} tapped ${s.t.cards[mt].tapped}; Sol Ring: ${s.zoneOf(so)}; library bottom: ${s.name(s.t.players[0].zones.library.at(-1))}`); hold(s, 0, false);
    adv(s, 'main2'); s.show('after damage'); lives(s);
  },
});
