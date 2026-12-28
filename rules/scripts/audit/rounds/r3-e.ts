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
const hand = (s: Stage, seat = 1) => acts(s, { kind: 'hold', seat, on: false }, 'lowers the hand');
const abil = (s: Stage, iid: string, re: RegExp, face = 0) => s.behaviourOf(s.t.cards[iid].copyOf ?? s.t.cards[iid].defId).faces[face].abilities.findIndex((a) => a.kind === 'activated' && re.test(JSON.stringify(a)));
const offer = (s: Stage, label: string, pickNames: string[] | ((q: any) => any)) => (q) => { s.note(`${label} offered to ${s.t.players[s.snap!.pending!.seat].name}: ${q.kind} ${(q.among ?? q.options ?? []).map((i) => (q.among ? `${s.label(i)}(${s.t.players[s.t.cards[i]?.controller]?.name ?? '-'})` : i)).join(', ')}`); if (typeof pickNames === 'function') return pickNames(q); const used = new Set(); return pickNames.map((nm) => { const g = q.among.find((i) => !used.has(i) && (i === nm || s.label(i) === nm)); used.add(g); if (!g) s.note(`(${nm} is not offered)`); return g; }).filter(Boolean); };
/** Go to a step of this turn unless we are already there (or past it in main 2 / end). */
const goto = (s: Stage, until: string) => { if (s.t.step !== until) adv(s, until); return s; };
/** Combat damage buttons: show the board each time one is asked, so each damage step is seen. */
const watch = (s: Stage, f: () => void = () => {}) => s.will(/^Combat damage/, (q) => { s.show(`damage about to be dealt: ${q.text}`); lives(s); f(); return 0; }, undefined, true);
/** Pass (never answering) until something is asked, then raise a hand for `seat` and answer: the way to stand in declare blockers. */
const toBlocks = (s: Stage, seat: number) => { for (let i = 0; i < 6 && !s.snap?.pending && s.snap?.stack.priority != null; i++) s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass'); hold(s, seat); s.replies(); s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`); };
/** Pass until the turn's main phase 2. */
const passOn = (s: Stage) => { const turn = s.t.turn; for (let i = 0; i < 20; i++) { s.replies(); if (s.t.step === 'main2' || s.t.turn !== turn || s.snap?.stack.priority == null) break; s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass'); } };
const unblockedDmg = (s: Stage) => { if (['declare_attackers', 'declare_blockers'].includes(s.t.step!)) adv(s, 'combat_damage'); };

const topLand = (s: Stage, seat = 0) => { const iid = s.t.players[seat].zones.library[0]; const ok = s.act({ kind: 'play_land', seat, iid }, `plays ${s.name(iid)} from the top of the library`); if (ok) s.replies(); return ok; };
const top = (s: Stage) => s.note(`top of library: ${s.t.players[0].zones.library.slice(0, 3).map((i) => s.name(i)).join(', ')}`);

/** Pass (never answering) until something is asked. */
const toPending = (s: Stage) => { for (let i = 0; i < 8 && !s.snap?.pending && s.snap?.stack.priority != null; i++) s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass'); };
const pri = (s: Stage) => (s.snap?.stack.priority == null ? null : s.snap.stack.priority);
const where = (s: Stage) => s.note(`step ${s.t.step}, priority ${s.t.players[pri(s)]?.name ?? '-'}`);
/** Pass (answering) until `seat` has priority with the stack as it is: it raises a hand first, so it keeps it. */
const get = (s: Stage, seat: number) => { hold(s, seat); for (let i = 0; i < 6 && pri(s) !== seat && pri(s) !== null; i++) { s.act({ kind: 'pass', seat: pri(s) }, 'pass'); s.replies(); } where(s); };
/** Pass until this step, with `seat` holding priority in it. */
const till = (s: Stage, step: string, seat = 0) => { hold(s, seat); for (let i = 0; i < 20; i++) { s.replies(); const p = pri(s); if (p === null || (s.t.step === step && p === seat)) break; s.act({ kind: 'pass', seat: p }, 'pass'); if (p === seat) hold(s, seat); } where(s); };
/** Attack without answering what follows: the block question (if it comes at once) is left open. */
const att = (s: Stage, who: string[], defender: any = 1) => s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'declare_attackers', attackers: who.map((iid, i) => ({ iid, defender: Array.isArray(defender) ? defender[i] : defender })) }, `attacks with ${who.map((i) => s.label(i)).join(', ')}`);
const blockers = (s: Stage, seat: number, who: string[], at: string | RegExp = '') => { s.will(/block with which/i, offer(s, 'blockers', who), seat); if (who.length) s.will(/blocks which attacker/i, (q) => { s.note(`attackers offered to the blocker: ${q.options.join(' | ')}`); return Math.max(0, q.options.findIndex((o) => (at instanceof RegExp ? at : new RegExp(at)).test(o))); }, seat); };
/** Pass (answering) until something is on the stack. */
const toTrig = (s: Stage) => { for (let i = 0; i < 10; i++) { s.replies(); if (s.snap?.stack.items.length || pri(s) === null || s.t.step === 'main2') break; s.act({ kind: 'pass', seat: pri(s) }, 'pass'); } where(s); };
const split = (s: Stage, parts: number[]) => s.will(/divide .*damage/i, (q) => { s.note(`damage question: ${q.text}; parts ${q.parts.map((x) => x.label).join(' | ')}; preset ${q.preset}`); return parts; }, 0);
const dmg = (s: Stage, ...ids: string[]) => s.note(`damage marked: ${ids.map((i) => `${s.label(i)} ${s.snap?.overlay.damage[i] ?? 0}`).join(', ')}`);
play({
  'R3-111': () => {
    const s = new Stage('R3-111', [{ battlefield: ['Enduring Curiosity', 'Falcon and Redwing', 'Plains', 'Island', 'Forest'], graveyard: ['Dorothea, Vengeful Victim'] }, { battlefield: ['Lab Dragon'] }]);
    const cur = bf(s, 'Enduring Curiosity'), fal = bf(s, 'Falcon and Redwing'), dr = bf(s, 'Lab Dragon', 1);
    const doro = s.findAny('Dorothea, Vengeful Victim', 0);
    order(s);
    s.will(/target|enchant|Retribution|Dorothea/i, offer(s, 'aura target', [cur]), 0);
    s.put(doro, 0, { alt: 'disturb' }, { from: 'graveyard', pay: ['Plains', 'Island', 'Forest'] }); s.settle(); s.show('Retribution resolved');
    s.note(`Dorothea face ${s.t.cards[doro].faceIndex} attachedTo ${s.label(s.t.cards[doro].attachedTo)} zone ${s.zoneOf(doro)}`);
    order(s); watch(s);
    s.will(/block with which/i, offer(s, 'blockers', [dr]), 1); s.will(/blocks which attacker/i, 'Enduring Curiosity', 1);
    const sp = () => s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken && /Spirit/.test(s.name(i)));
    s.will(/Spirit|which player.*attack/i, 'Opp', 0);
    s.attack([cur, fal]); s.show('attack declared');
    s.resolveTop(); s.show('granted trigger resolved (and whatever followed)');
    if (sp()) { chars(s, sp()); s.note(`Spirit tapped=${s.t.cards[sp()].tapped}`); }
    s.replies(); s.settle(); s.show('triggers resolved'); lives(s); zone(s, 'hand'); zone(s, 'graveyard'); zone(s, 'exile'); s.note(`step ${s.t.step}; Dragon damage ${s.snap?.overlay.damage[dr] ?? 0}`);
    goto(s, 'main2'); s.settle(); s.show('main 2'); lives(s); zone(s, 'hand'); zone(s, 'graveyard'); zone(s, 'exile'); s.note(`turn ${s.t.turn}; Birds ${perms(s, 'Bird').length}; Spirits ${sp() ? 1 : 0}`);
    chars(s, bf(s, 'Enduring Curiosity')); chars(s, bf(s, 'Falcon and Redwing'));
  },
  'R3-112': () => {
    const s = new Stage('R3-112', [{ battlefield: ['Fire Nation Palace', 'Mountain', 'Mountain', 'Lab Bear', 'Lab Elf'], hand: ['Embercleave'] }, { battlefield: ['Lab Bear'] }]);
    const pal = bf(s, 'Fire Nation Palace'), my = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf'), th = bf(s, 'Lab Bear', 1);
    order(s); s.abilities(pal);
    s.will(/target|firebending|Palace/i, offer(s, 'Palace target', [my]), 0);
    s.use(pal, abil(s, pal, /irebending/), 0, { pay: ['Mountain', 'Mountain'] }); s.settle(); s.show('Palace resolved'); chars(s, my);
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: my, defender: 1 }, { iid: elf, defender: 1 }] }, 'attacks with Lab Bear and Lab Elf'); s.replies(); s.show('firebending trigger');
    s.resolveTop(); s.show('trigger resolved'); s.note(`step ${s.t.step}`);
    hold(s, 0);
    s.act({ kind: 'advance', seat: 0, until: 'declare_blockers', blockers: [{ blocker: th, attacker: my }] }, 'Opp blocks your Lab Bear with their Lab Bear'); s.replies(); s.show('declare blockers'); s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`);
    const ec = s.findAny('Embercleave', 0); s.note(`Embercleave cost ${s.cost(ec, 0)?.lines.join(' ')}`);
    s.will(/target|Embercleave|attach/i, offer(s, 'Embercleave target', [my]), 0);
    s.will(/divide|assign|damage/i, (q) => { if (q.kind !== 'divide') return 0; s.note(`damage asked: ${q.text} parts ${q.parts.map((x) => x.label).join(' | ')} preset ${q.preset} step ${s.t.step}`); return [2, 1]; }, 0);
    s.will(/divide|assign|damage/i, (q) => { if (q.kind !== 'divide') return 0; s.note(`damage asked (2nd): ${q.text} parts ${q.parts.map((x) => x.label).join(' | ')} preset ${q.preset} step ${s.t.step}`); return q.preset; }, 0);
    s.put(ec, 0, {}, { pay: [] }); s.show('Embercleave cast'); s.resolveTop(); s.show('Cleave resolved, trigger'); s.resolveTop(); s.show('attached'); chars(s, my);
    s.show('end of R3-112'); lives(s); zone(s, 'graveyard', 1); s.note(`Bear damage ${s.snap?.overlay.damage[my] ?? 0}`);
  },
  'R3-113': () => {
    // (Rewritten 2026-12-28: the script leaned on the "Deal combat damage" button, which the game no longer has, to stop here. You hold every priority, so the table stops between the two damage steps.)
    const s = new Stage('R3-113', [{ battlefield: [...n(3, 'Forest'), ...n(2, 'Mountain')], hand: ['Toph, Greatest Earthbender'] }, { battlefield: ['Lab Dragon'] }]);
    const fs = perms(s, 'Forest'), dr = bf(s, 'Lab Dragon', 1), f = fs[2];
    order(s);
    s.will(/Toph|earthbend|target/i, offer(s, 'Toph target', [f]), 0);
    s.put('Toph, Greatest Earthbender', 0, {}, { pay: ['Mountain', 'Mountain', 'Forest', 'Forest'] }); s.settle(); s.show('Toph'); chars(s, f); chars(s, bf(s, 'Toph, Greatest Earthbender')); s.note(`third Forest is ${f} tapped=${s.t.cards[f].tapped} counters ${JSON.stringify(s.t.cards[f].counters)}`);
    s.will(/block with which/i, offer(s, 'blockers', [dr]), 1);
    watch(s, () => s.note(`step ${s.t.step}; Dragon damage ${s.snap?.overlay.damage[dr] ?? 0}; Forest damage ${s.snap?.overlay.damage[f] ?? 0}`));
    s.stays(0); s.attack([f]); s.toDamage(); s.toDamage(); s.show('after combat'); s.act({ kind: 'hold', seat: 0, on: false }, 'lowers the hand'); s.settle(); goto(s, 'main2'); s.settle(); s.show('end'); lives(s); s.note(`Dragon zone ${s.zoneOf(dr)}; Forest zone ${s.zoneOf(f)} tapped=${s.t.cards[f].tapped} counters ${JSON.stringify(s.t.cards[f].counters)}`); chars(s, f);
  },
  'R3-114': () => {
    const s = new Stage('R3-114', [{ battlefield: ['Ashaya, Soul of the Wild', 'Lab Bear', ...n(3, 'Forest')], hand: ['Heroic Intervention'] }, { battlefield: ['Lab Bear', ...n(4, 'Plains'), 'Island'], hand: ['Supreme Verdict', 'Swords to Plowshares'] }]);
    const ash = bf(s, 'Ashaya, Soul of the Wild'), mb = bf(s, 'Lab Bear'), ob = bf(s, 'Lab Bear', 1);
    order(s); s.will(/which creatures/i, () => [], undefined, true);
    s.to('next_turn'); s.note(`turn ${s.t.turn} active ${s.t.activeSeat} step ${s.t.step}`);
    s.setup({ type: 'tap', seat: 0, iids: perms(s, 'Forest'), tapped: true });
    s.show('start'); chars(s, ash); chars(s, mb);
    s.put('Supreme Verdict', 1, {}, { pay: ['Island', 'Plains', 'Plains', 'Plains'] }); s.show('Verdict cast');
    s.pass(); s.note(`priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`);
    s.abilities(ash);
    s.use(ash, 2, 0, { pay: [] });
    s.use(mb, 0, 0, { pay: [] }); s.show('two mana floating');
    s.put('Heroic Intervention', 0, {}, { pay: [] }); s.show('Intervention cast'); s.resolveTop(); s.show('Intervention resolved'); chars(s, ash); chars(s, mb);
    s.resolveTop(); s.show('Verdict resolved'); zone(s, 'graveyard', 1);
    s.note(`priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`);
    s.will(/target|Swords/i, offer(s, 'Swords target', [ash]), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); if (s.snap?.pending) acts(s, { kind: 'cancel', seat: s.snap.pending.seat }, 'cancels'); s.show('after Swords try');
    s.note('the same against the Lab Bear');
    s.will(/target|Swords/i, offer(s, 'Swords target (bear)', [mb]), 1);
    if (s.zoneOf(s.findAny('Swords to Plowshares', 1)) === 'hand') s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); if (s.snap?.pending) acts(s, { kind: 'cancel', seat: s.snap.pending.seat }, 'cancels'); s.settle(); s.show('end'); zone(s, 'hand', 1);
  },
  'R3-115': () => {
    const s = new Stage('R3-115', [{ battlefield: ['Assault Formation', 'Wingmantle Chaplain', 'Plains', ...n(10, 'Forest')], hand: ['Perimeter Captain', 'Towering Titan'] }, { battlefield: ['Lab Elf'] }]);
    const af = bf(s, 'Assault Formation'), ch = bf(s, 'Wingmantle Chaplain'), elf = bf(s, 'Lab Elf', 1);
    order(s); s.abilities(af);
    s.put('Perimeter Captain', 0, {}, { pay: ['Plains'] }); s.settle(); s.show('Captain'); const cap = bf(s, 'Perimeter Captain'); s.note(`Birds: ${perms(s, 'Bird').length}`);
    s.use(af, abil(s, af, /\+0|toughness":1|modify|pt/i), 0, { pay: n(3, 'Forest') }); s.settle(); s.show('+0/+1');
    s.put('Towering Titan', 0, {}, { pay: n(6, 'Forest') }); s.settle(); s.show('Titan'); const ti = bf(s, 'Towering Titan'); chars(s, ti); s.note(`Titan counters ${JSON.stringify(s.t.cards[ti].counters)}`); s.abilities(ti);
    s.abilities(ch);
    s.will(/target|Assault/i, offer(s, 'Formation target', [ch]), 0);
    s.use(af, abil(s, af, /target/i), 0, { pay: ['Forest'] }); s.settle(); s.show('Chaplain may attack'); chars(s, ch);
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: ch, defender: 1 }] }, 'attacks with Wingmantle Chaplain'); s.replies(); s.show('attack');
    hold(s, 0);
    s.act({ kind: 'advance', seat: 0, until: 'declare_blockers', blockers: [{ blocker: elf, attacker: ch }] }, 'Opp blocks with Lab Elf'); s.replies(); s.show('blocks'); s.note(`step ${s.t.step}`);
    s.will(/sacrifice/i, offer(s, 'sacrifice', [cap]), 0);
    s.will(/divide|assign|damage/i, (q) => { if (q.kind !== 'divide') return 0; s.note(`damage asked: ${q.text} parts ${q.parts.map((x) => x.label).join(' | ')} total ${q.total} preset ${q.preset}`); return [1, q.total - 1]; }, 0);
    s.use(ti, abil(s, ti, /sacrifice/i), 0); s.settle(); s.show('Captain sacrificed'); chars(s, ti); chars(s, ch);
    deals(s); adv(s, 'main2'); s.settle(); s.show('after damage'); lives(s); zone(s, 'graveyard', 1);
  },
  'R3-116': () => {
    const s = new Stage('R3-116', [{ battlefield: ['Rhythm of the Wild', ...n(5, 'Mountain')], hand: ['Ilharg, the Raze-Boar', 'Lab Dragon'] }, { battlefield: ['Island', 'Island'], hand: ['Counterspell'] }]);
    order(s);
    const il = s.findAny('Ilharg, the Raze-Boar', 0), dr = s.findAny('Lab Dragon', 0);
    hold(s, 1);
    s.put(il, 0, {}, { pay: n(5, 'Mountain') }); s.show('Ilharg cast'); s.pass(); s.note(`priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`);
    s.will(/target|Counterspell/i, offer(s, 'Counterspell target', (q) => [q.among[0]]), 1);
    let k = 0;
    s.will(/riot/i, (q) => { k++; s.note(`riot question ${k}: ${q.kind} ${q.text} ${JSON.stringify(q.options)}`); const want = k === 1 ? /haste/i : /counter/i; return q.kind === 'may' ? (/haste/i.test(q.text) ? k === 1 : k !== 1) : q.options.findIndex((o) => want.test(o)); }, 0, true);
    s.put('Counterspell', 1, {}, { pay: ['Island', 'Island'] }); s.show('Counterspell cast'); s.resolveTop(); s.show('Counterspell resolved'); s.resolveTop(); s.show('Ilharg resolved'); chars(s, il); s.note(`zone ${s.zoneOf(il)}`);
    s.will(/Ilharg|put .*onto|onto the battlefield/i, offer(s, 'Ilharg put', (q) => (q.kind === 'may' ? true : [dr])), 0, true);
    s.attack([il]); s.show('attack'); s.settle(); s.show('trigger resolved'); chars(s, dr); s.note(`Dragon tapped=${s.t.cards[dr].tapped} zone ${s.zoneOf(dr)}`);
    goto(s, 'main2'); s.show('after damage'); lives(s); goto(s, 'end'); s.show('end step'); s.settle(); s.show('end step resolved'); zone(s, 'hand'); zone(s, 'battlefield');
  },
  'R3-117': () => {
    const s = new Stage('R3-117', [{ battlefield: [...n(4, 'Forest'), ...n(3, 'Mountain')], hand: ['Overlord of the Hauntwoods', 'Overlord of the Boilerbilges'] }, { battlefield: ['Kogla, the Titan Ape'] }]);
    order(s);
    const hw = s.findAny('Overlord of the Hauntwoods', 0), bb = s.findAny('Overlord of the Boilerbilges', 0), ko = bf(s, 'Kogla, the Titan Ape', 1);
    const st = (i) => { s.note(`${s.name(i)} zone ${s.zoneOf(i)} counters ${JSON.stringify(s.t.cards[i].counters)}`); if (s.zoneOf(i) === 'battlefield') chars(s, i); };
    s.put(hw, 0, { alt: 'impending' }, { pay: n(3, 'Forest') }); s.settle(); s.show('Hauntwoods'); st(hw); s.t.players[0].zones.battlefield.filter((i) => s.t.cards[i].isToken).forEach((i) => { chars(s, i); s.note(`token tapped=${s.t.cards[i].tapped}`); });
    s.will(/target|Boilerbilges|damage/i, offer(s, 'Boilerbilges target', ['p1']), 0);
    s.put(bb, 0, { alt: 'impending' }, { pay: [...n(3, 'Mountain'), 'Forest'] }); s.settle(); s.show('Boilerbilges'); st(bb); lives(s);
    s.will(/which creatures/i, () => [], 0, true);
    adv(s, 'end'); s.show('your end step'); s.settle(); s.show('impending triggers resolved'); st(hw); st(bb);
    s.to('next_turn'); s.note(`turn ${s.t.turn} active ${s.t.activeSeat} step ${s.t.step}`); s.show('turn 4');
    s.will(/Kogla/i, offer(s, 'Kogla target', [bb]), 1);
    s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [{ iid: ko, defender: 0 }] }, 'Opp attacks You with Kogla'); s.replies(); s.show('Kogla trigger');
    s.resolveTop(); s.show('Kogla trigger resolved'); zone(s, 'graveyard'); s.note(`step ${s.t.step}`);
    hold(s, 1);
    s.act({ kind: 'advance', seat: 1, until: 'declare_blockers', blockers: [{ blocker: hw, attacker: ko }] }, 'You try to block Kogla with Overlord of the Hauntwoods'); s.replies(); s.show('after block try');
    adv(s, 'main2'); s.settle(); s.show('after damage'); lives(s);
  },
  'R3-118': () => {
    const s = new Stage('R3-118', [{ battlefield: [...n(13, 'Mountain'), 'Lab Bear', 'Lab Relic', 'Improvised Arsenal'], hand: ['Depthshaker Titan'] }, {}]);
    order(s);
    const bear = bf(s, 'Lab Bear'), rel = bf(s, 'Lab Relic'), ars = bf(s, 'Improvised Arsenal'), ti = s.findAny('Depthshaker Titan', 0);
    s.abilities(ars);
    s.will(/target|equip|attach/i, offer(s, 'equip target', [bear]), 0);
    s.use(ars, abil(s, ars, /equip|attach/i), 0, { pay: ['Mountain'] }); s.settle(); s.show('equipped'); chars(s, bear);
    s.will(/Depthshaker|target/i, offer(s, 'Titan targets', [ars, rel]), 0);
    s.put(ti, 0, {}, { pay: n(7, 'Mountain') }); s.settle(); s.show('Titan resolved'); [ars, rel, bear, ti].forEach((i) => chars(s, i)); s.note(`Arsenal attachedTo ${s.t.cards[ars].attachedTo ?? 'nothing'}`);
    s.use(ars, abil(s, ars, /copy/i), 0, { pay: n(5, 'Mountain') }); s.settle(); s.show('token copy'); const tok = s.t.players[0].zones.battlefield.find((i) => i !== ars && /Improvised Arsenal/.test(s.name(i))); chars(s, tok);
    s.attack([ti, ars, rel, bear]); s.show('attack, melee triggers'); s.settle(); s.show('melee resolved'); [ti, ars, rel, bear].forEach((i) => chars(s, i));
    adv(s, 'main2'); s.settle(); s.show('after damage'); lives(s); adv(s, 'end'); s.show('end step'); s.settle(); s.show('end'); zone(s, 'graveyard'); zone(s, 'battlefield');
  },
  'R3-119': () => {
    const board = (title: string, quiet = false) => {
    const s = new Stage(title, [{ battlefield: ['Klauth, Unrivaled Ancient', 'Moltensteel Dragon'], hand: ['Ancient Copper Dragon'] }, {}]);
    const kl = bf(s, 'Klauth, Unrivaled Ancient'), md = bf(s, 'Moltensteel Dragon');
    order(s); s.abilities(md);
    s.will(/colou?r|mana|combination/i, (q) => { s.note(`mana question: ${q.kind} ${q.text} ${JSON.stringify(q.options ?? q.parts?.map((x) => x.label) ?? '')}`); if (q.kind === 'choose_option') return q.options.findIndex((o) => /\{R\}|red/i.test(o)); if (q.kind === 'divide') return q.parts.map((x) => (/\{R\}|red/i.test(x.label) ? q.total : 0)); return true; }, 0, true);
    s.will(/pay 2 life/i, true, 0); s.will(/pay 2 life/i, true, 0); const show = (t: string) => { if (!quiet) s.show(t); };
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: kl, defender: 1 }, { iid: md, defender: 1 }] }, 'attacks with Klauth and Moltensteel Dragon'); s.replies(); show('Klauth trigger');
    const ix = abil(s, md, /pump|power/);
    s.use(md, ix, 0, { pay: [], hold: false }); s.use(md, ix, 0, { pay: [] }); show('two activations on the stack'); lives(s);
    s.resolveTop(); s.resolveTop(); show('both pumps resolved'); chars(s, md);
    s.resolveTop(); show('Klauth trigger resolved'); s.note(`step ${s.t.step}`);
    return { s, md, ix };
    };
    { const { s, md, ix } = board('R3-119 (probe: the third activation with Klauth’s mana, on its own stage)', true);
      s.note('third activation: answer the life question with no (use the mana)'); s.will(/pay 2 life/i, false, 0);
      const ok = s.use(md, ix, 0, { pay: [] }); s.show(`after third try (accepted=${ok})`); lives(s); }
    const { s, md, ix } = board('R3-119');
    s.will(/pay 2 life/i, true, 0); s.use(md, ix, 0, { pay: [] }); s.show('third activation, life paid'); lives(s);
    s.resolveTop(); s.show('third pump'); chars(s, md);
    deals(s); adv(s, 'main2'); s.settle(); s.show('main 2'); lives(s);
    const cd = s.findAny('Ancient Copper Dragon', 0); s.put(cd, 0, {}, { pay: [] }); s.settle(); s.show('Ancient Copper Dragon cast'); s.note(`zone ${s.zoneOf(cd)}`);
  },
  'R3-120': () => {
    const s = new Stage('R3-120', [{ battlefield: ['Generous Plunderer', 'Ancient Copper Dragon', 'Xorn'] }, { battlefield: ['Lab Relic'] }], { turn: 1 });
    const pl = bf(s, 'Generous Plunderer'), acd = bf(s, 'Ancient Copper Dragon');
    const tr = () => `Treasures: You ${perms(s, 'Treasure').length}, Opp ${perms(s, 'Treasure', 1).length} (tapped ${perms(s, 'Treasure', 1).filter((i) => s.t.cards[i].tapped).length})`;
    order(s);
    s.will(/which creatures/i, () => [], undefined, true);
    let ups = 0;
    s.will(/create a Treasure|Plunderer/i, (q) => { s.show(`question for Plunderer: ${q.text} (step ${s.t.step}, turn ${s.t.turn})`); if (q.kind === 'may') { ups++; return ups === 1; } return q.among ? ['p1'] : 1; }, 0, true);
    s.note('CHANGED: the game starts two turns earlier and is passed round so that your upkeep of turn 3 happens');
    s.to('next_turn'); s.note(`turn ${s.t.turn} active ${s.t.activeSeat} step ${s.t.step}`);
    s.to('next_turn'); s.note(`turn ${s.t.turn} active ${s.t.activeSeat} step ${s.t.step}`); s.show('your turn after the upkeep'); s.note(tr());
    s.rules = s.rules.filter((r) => !/which creatures/.test(String(r.when)));
    s.will(/roll|d20/i, 1, 0, true); deals(s); s.will(/block/i, () => [], 1, true);
    s.attack([pl, acd]); s.show('attack'); s.resolveTop(); s.show('Plunderer attack trigger resolved'); lives(s);
    adv(s, 'main2'); s.settle(); s.show('end'); lives(s); s.note(tr());
  },
  'R3-121': () => {
    const s = new Stage('R3-121', [{ battlefield: ['Sabotender', ...n(4, 'Mountain')], hand: ["Nahiri's Lithoforming", 'Forest', 'Forest'], library: ['Bristling Backwoods', 'Mountain'] }, {}]);
    const sab = bf(s, 'Sabotender'), ms = perms(s, 'Mountain');
    const fs = s.t.players[0].zones.hand.filter((i) => s.name(i) === 'Forest');
    order(s);
    s.will(/sacrifice/i, (q) => { s.note(`sacrifice asked while resolving: ${q.text}`); return [ms[0], ms[1]]; }, 0);
    s.put("Nahiri's Lithoforming", 0, { x: 2 }, { pay: n(4, 'Mountain') }); s.show('Lithoforming on the stack'); s.settle(); s.show('resolved'); zone(s, 'hand'); zone(s, 'graveyard');
    s.will(/Bristling|target/i, ['p1'], 0);
    s.land('Bristling Backwoods'); s.show('Backwoods triggers'); s.settle(); s.show('Backwoods resolved'); lives(s);
    const drawn = s.t.players[0].zones.hand.find((i) => s.name(i) === 'Mountain'); s.land(drawn ?? 'Mountain'); s.settle(); s.show('Mountain'); lives(s); s.note(`Mountain tapped=${s.t.cards[drawn]?.tapped}`);
    deals(s); s.attack([sab]); goto(s, 'main2'); s.settle(); s.show('after combat'); lives(s);
    s.land(fs[0]); s.settle(); s.show('Forest'); lives(s); s.note(`Forest tapped=${s.t.cards[fs[0]].tapped}`);
    s.note('the second Forest (fourth land)'); s.land(fs[1]); s.settle(); s.show('end'); lives(s);
  },
  'R3-122': () => {
    const s = new Stage('R3-122', [{ battlefield: ['Blighted Agent', 'Lab Bear', 'Lab Elf', 'Island'], hand: ['Enter the Enigma'] }, { battlefield: ['Lab Bear', 'Lab Bear'] }]);
    const ag = bf(s, 'Blighted Agent'), mb = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf'), [b1, b2] = perms(s, 'Lab Bear', 1);
    order(s);
    s.will(/target|Enigma/i, offer(s, 'Enigma target', [mb]), 0);
    s.put('Enter the Enigma', 0, {}, { pay: ['Island'] }); s.settle(); s.show('Enigma resolved'); zone(s, 'hand');
    s.note('Opp\'s try: the question shows which attackers a bear may be put in front of');
    s.will(/block with which/i, offer(s, 'blockers', [b1]), 1); s.will(/blocks which attacker/i, (q) => { s.note(`attackers offered to the bear: ${q.options.join(' | ')}`); return Math.max(0, q.options.findIndex((o) => /Lab Elf/.test(o))); }, 1, true);
    deals(s);
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [ag, mb, elf].map((iid) => ({ iid, defender: 1 })) }, 'attacks with Blighted Agent, Lab Bear, Lab Elf'); s.replies(); s.show('after blocks and damage');
    goto(s, 'main2'); s.settle(); s.show('end'); lives(s); zone(s, 'graveyard'); s.note('the engine asked no which-attacker question of the bear: nothing but Lab Elf could be picked for it'); s.note(`Lab Elf zone ${s.zoneOf(elf)}; blocking bear zone ${s.zoneOf(b1)} damage ${s.snap?.overlay.damage[b1] ?? 0}`);
  },
  'R3-123': () => {
    const s = new Stage('R3-123', [{ battlefield: ["Alchemist's Refuge", 'Forest', ...n(2, 'Island'), ...n(3, 'Plains'), 'Lab Bear'], hand: ['Supreme Verdict'] }, { battlefield: ['Lab Dragon', 'Lab Elf'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Ulamog, the Infinite Gyre', 'Island', 'Island'], hand: ['Counterspell'] }]);
    const dr = bf(s, 'Lab Dragon', 1), elf = bf(s, 'Lab Elf', 1), ref = bf(s, "Alchemist's Refuge"), ul = bf(s, 'Ulamog, the Infinite Gyre', 3);
    order(s); s.will(/which creatures/i, () => [], 0, true); s.will(/which creatures/i, () => [], 3, true);
    s.to('next_turn'); s.note(`turn ${s.t.turn} active ${s.t.activeSeat} step ${s.t.step}`);
    s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [{ iid: dr, defender: 0 }, { iid: elf, defender: 2 }] }, 'Opp attacks You with Lab Dragon and Cara with Lab Elf'); s.replies(); hold(s, 0);
    if (s.snap?.stack.priority !== 0) s.pass(); s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`); s.show('declare attackers');
    s.note('Verdict without the Refuge'); s.put('Supreme Verdict', 0, {}, { pay: ['Island', 'Plains', 'Plains', 'Plains'] }); s.show('after try');
    s.abilities(ref);
    s.use(ref, abil(s, ref, /flash/i), 0, { pay: ['Forest', 'Island'] }); s.resolveTop(); s.show('Refuge ability resolved'); s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`);
    if (s.snap?.stack.priority !== 0) { hold(s, 0); s.pass(); }
    s.put('Supreme Verdict', 0, {}, { pay: ['Island', 'Plains', 'Plains', 'Plains'] }); s.show('Verdict cast');
    hold(s, 3); for (let i = 0; i < 4 && s.snap?.stack.priority !== 3 && s.snap?.stack.items.length; i++) s.pass();
    s.will(/target|Counterspell/i, offer(s, 'Counterspell target', (q) => [q.among[0]]), 3);
    s.put('Counterspell', 3, {}, { pay: ['Island', 'Island'] }); s.show('Counterspell cast'); s.resolveTop(); s.show('Counterspell resolved'); s.resolveTop(); s.show('Verdict resolved');
    deals(s); passOn(s); s.show('after combat'); lives(s); [0, 1, 2, 3].forEach((p) => zone(s, 'graveyard', p));
  },
  'R3-124': () => {
    const s = new Stage('R3-124', [{ battlefield: ['Ragavan, Nimble Pilferer', 'The Legend of Roku // Avatar Roku', 'The Rise of Sozin // Fire Lord Sozin'] }, { graveyard: ['Wildfire Elemental', 'Generous Plunderer'] }, { graveyard: ['Sabotender'], library: ['Lightning Bolt'] }]);
    const rag = bf(s, 'Ragavan, Nimble Pilferer'), roku = bf(s, 'The Legend of Roku // Avatar Roku'), soz = bf(s, 'The Rise of Sozin // Fire Lord Sozin');
    s.setup({ type: 'transform', seat: 0, iid: roku }); s.setup({ type: 'transform', seat: 0, iid: soz });
    const bolt = s.t.players[2].zones.library[0];
    chars(s, roku); chars(s, soz);
    order(s, /Ragavan|Treasure/i, /Sozin.*(pay|deals|\{X\})/i);
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: roku, defender: 1 }, { iid: soz, defender: 1 }, { iid: rag, defender: 2 }] }, 'attacks: Roku and Sozin at Opp, Ragavan at Cara'); s.replies(); s.show('firebending triggers');
    s.resolveTop(); s.resolveTop(); s.show('firebending resolved');
    s.will(/block/i, () => [], undefined, true); deals(s);
    s.will(/pay.*\{X\}|value of X|X =|Sozin/i, (q) => { s.note(`Sozin question: ${q.kind} ${q.text} ${q.max ?? ''} ${JSON.stringify(q.options ?? (q.among ?? []).map((i) => `${s.label(i)}(${s.t.players[s.t.cards[i]?.controller]?.name})`))}; stack: ${s.snap.stack.items.map((i) => i.text).join(' | ')}`); if (q.kind === 'number') return 6; if (q.kind === 'may' || q.kind === 'pay') return true; if (q.kind === 'choose_option') return q.options.findIndex((o) => /6/.test(o)); return q.among.filter((i) => /Wildfire|Plunderer/.test(s.label(i))); }, 0, true);
    adv(s, 'combat_damage'); s.note(`step ${s.t.step}`); s.show('combat damage, triggers on the stack'); lives(s);
    hold(s, 0); s.resolveTop(); s.show('first trigger resolved'); hold(s, 0); s.resolveTop(); s.show('second resolved'); hold(s, 0); s.resolveTop(); s.show('third resolved'); lives(s); s.note(`step ${s.t.step}; Bolt zone ${s.zoneOf(bolt)}`);
    s.will(/target|Lightning Bolt/i, offer(s, 'Bolt target', ['p2']), 0);
    s.put(bolt, 0, {}, { from: 'exile', pay: [] }); s.settle(); s.show('Bolt resolved'); lives(s); s.note(`step ${s.t.step}`); zone(s, 'graveyard', 2); zone(s, 'graveyard', 0); zone(s, 'graveyard', 1);
  },
  'R3-125': () => {
    const s = new Stage('R3-125', [{ battlefield: ['Sabotender', 'Evolving Wilds'] }, { battlefield: ['Lab Dragon', 'Mountain'], hand: ['Lightning Bolt'] }, {}, {}]);
    const sab = bf(s, 'Sabotender'), dr = bf(s, 'Lab Dragon', 1), ew = bf(s, 'Evolving Wilds');
    order(s); s.will(/which creatures/i, () => [], 0, true);
    s.to('next_turn'); s.note(`turn ${s.t.turn} active ${s.t.activeSeat} step ${s.t.step}`);
    s.rules = s.rules.filter((r) => !/which creatures/.test(String(r.when)));
    s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [{ iid: dr, defender: 0 }] }, 'Opp attacks You with Lab Dragon'); s.replies();
    s.will(/block with which/i, offer(s, 'blockers', [sab]), 0); s.will(/blocks which attacker/i, 'Lab Dragon', 0);
    toBlocks(s, 0);
    if (s.snap?.stack.priority !== 0) s.pass(); s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`); s.show('blocks');
    s.abilities(ew);
    s.will(/search/i, (q) => [q.among.find((i) => s.name(i) === 'Forest')], 0);
    s.use(ew, abil(s, ew, /search/i), 0); hold(s, 1); s.resolveTop(); s.show('Wilds resolved, landfall'); s.note(`priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`);
    if (s.snap?.stack.priority !== 1) s.pass();
    s.will(/target|Lightning Bolt/i, offer(s, 'Bolt target', [sab]), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt on the stack'); s.resolveTop(); s.show('Bolt resolved'); s.resolveTop(); s.show('trigger resolved'); lives(s);
    deals(s); passOn(s); s.show('after combat'); lives(s); zone(s, 'graveyard'); s.note(`Dragon damage ${s.snap?.overlay.damage[dr] ?? 0}`);
  },
  'R3-126': () => {
    const s = new Stage('R3-126', [{ battlefield: ['Skyhunter Skirmisher', 'Plains', 'Plains'], hand: ['Restoration Magic'] }, { battlefield: ['Lab Dragon', 'Mountain'], hand: ['Lightning Bolt'] }]);
    const sk = bf(s, 'Skyhunter Skirmisher'), dr = bf(s, 'Lab Dragon', 1);
    order(s);
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: sk, defender: 1 }] }, 'attacks with Skyhunter Skirmisher'); s.replies();
    hold(s, 0);
    s.act({ kind: 'advance', seat: 0, until: 'declare_blockers', blockers: [{ blocker: dr, attacker: sk }] }, 'Opp blocks with Lab Dragon'); s.replies(); s.show('blocks'); s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`);
    s.will(/target/i, offer(s, 'Restoration Magic target', [sk]), 0, true);
    s.note('a look at Curaga with two Plains'); s.put('Restoration Magic', 0, {}, { pay: ['Plains', 'Plains'], modes: [2] }); if (s.snap?.pending) acts(s, { kind: 'cancel', seat: s.snap.pending.seat }, 'cancels'); s.show('after the Curaga try');
    s.note('Cura'); s.put('Restoration Magic', 0, {}, { pay: ['Plains', 'Plains'], modes: [1] }); s.show('Cura cast'); s.resolveTop(); s.show('Cura resolved'); chars(s, sk); lives(s);
    hold(s, 1); if (s.snap?.stack.priority !== 1) s.pass(); s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`);
    s.will(/target|Lightning Bolt/i, offer(s, 'Bolt target', [sk]), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); if (s.snap?.pending) acts(s, { kind: 'cancel', seat: s.snap.pending.seat }, 'cancels'); s.show('after Bolt try'); s.rules = s.rules.filter((r) => r.seat !== 1);
    s.will(/^Combat damage/, (q) => { s.show(`damage about to be dealt: ${q.text}`); s.note(`Dragon damage ${s.snap?.overlay.damage[dr] ?? 0}`); return 0; }, undefined, true);
    passOn(s); s.show('after damage'); lives(s); s.note(`Dragon damage ${s.snap?.overlay.damage[dr] ?? 0}; Skirmisher damage ${s.snap?.overlay.damage[sk] ?? 0} zone ${s.zoneOf(sk)}`);
  },
  'R3-127': () => {
    const s = new Stage('R3-127', [{ battlefield: ['Vaultborn Tyrant', ...n(3, 'Mountain'), ...n(3, 'Forest')], hand: ['Kogla and Yidaro'] }, { battlefield: ['Apex Altisaur'] }]);
    const ty = bf(s, 'Vaultborn Tyrant'), al = bf(s, 'Apex Altisaur', 1), ky = s.findAny('Kogla and Yidaro', 0);
    order(s);
    s.will(/Kogla and Yidaro|choose one|mode/i, (q) => { s.note(`mode question: ${q.kind} ${JSON.stringify(q.options)}`); return q.kind === 'choose_modes' ? [String(q.options.findIndex((o) => /trample/i.test(o)))] : q.options.findIndex((o) => /trample/i.test(o)); }, 0);
    s.put(ky, 0, {}, { pay: [...n(3, 'Mountain'), ...n(3, 'Forest')] }); s.settle(); s.show('Kogla and Yidaro in'); chars(s, ky); lives(s); zone(s, 'hand');
    s.will(/block with/i, offer(s, 'blockers', [al]), 1); s.will(/blocks which attacker/i, 'Vaultborn', 1);
    let e = 0;
    s.will(/Apex Altisaur|fight/i, (q) => { e++; s.note(`Altisaur question ${e}: ${q.kind} ${q.text} [${(q.among ?? []).map((i) => s.label(i)).join(', ')}]`); return q.kind === 'may' ? true : q.among.includes(ky) ? [ky] : q.among.slice(0, q.min); }, 1, true);
    s.will(/divide|assign/i, (q) => (q.kind === 'divide' ? (s.note(`divide: ${q.text} ${q.parts.map((x) => x.label).join(' | ')}`), q.preset) : 0), 0);
    deals(s);
    s.attack([ky, ty]); s.settle(); s.show('after combat and triggers'); goto(s, 'main2'); s.settle(); s.show('end'); lives(s); zone(s, 'hand'); zone(s, 'graveyard'); zone(s, 'graveyard', 1); s.note(`Tyrant tokens ${perms(s, 'Vaultborn Tyrant').length}`); perms(s, 'Vaultborn Tyrant').forEach((i) => chars(s, i));
  },
  'R3-128': () => {
    const s = new Stage('R3-128', [{ battlefield: ['Generous Plunderer', 'Mountain', 'Mountain'], hand: ['Ragavan, Nimble Pilferer'] }, { library: ['Sabotender'] }], { turn: 1 });
    const pl = bf(s, 'Generous Plunderer'), rag = s.findAny('Ragavan, Nimble Pilferer', 0);
    const tr = () => `Treasures: You ${perms(s, 'Treasure').length}, Opp ${perms(s, 'Treasure', 1).length}`;
    order(s);
    s.will(/which creatures/i, () => [], undefined, true);
    let ups = 0;
    s.will(/create a Treasure|Plunderer/i, (q) => { s.note(`Plunderer question: ${q.kind} ${q.text} (step ${s.t.step}, turn ${s.t.turn}); ${tr()}; stack: ${s.snap.stack.items.map((i) => i.text).join(' | ')}`); if (q.kind === 'may') { ups++; return ups === 1; } return q.among ? ['p1'] : 1; }, 0, true);
    s.note('CHANGED: the game starts two turns earlier and is passed round so that your upkeep of turn 3 happens; in the first pass the card on top of Opp\'s library is put back before the game reaches your turn');
    const sab = s.t.players[1].zones.library[0];
    s.to('next_turn'); if (s.zoneOf(sab) === 'hand') s.setup({ type: 'move', seat: 1, iids: [sab], to: 'library', where: 'top' }); s.note(`turn ${s.t.turn} active ${s.t.activeSeat} step ${s.t.step}; top of Opp's library ${s.name(s.t.players[1].zones.library[0])}`);
    s.to('next_turn'); s.note(`turn ${s.t.turn} active ${s.t.activeSeat} step ${s.t.step}`); s.show('your turn after the upkeep'); s.note(`${tr()}; top of Opp's library ${s.name(s.t.players[1].zones.library[0])}`);
    s.rules = s.rules.filter((r) => !/which creatures/.test(String(r.when)));
    s.put(rag, 0, { alt: 'dash' }, { pay: ['Mountain', 'Mountain'] }); s.settle(); s.show('Ragavan dashed'); chars(s, rag);
    deals(s); s.will(/block/i, () => [], 1, true);
    s.attack([rag, pl]); s.show('attack'); s.resolveTop(); s.show('Plunderer trigger resolved'); lives(s);
    adv(s, 'combat_damage'); s.show('damage, Ragavan trigger'); hold(s, 0); s.resolveTop(); s.show('Ragavan trigger resolved'); lives(s); s.note(`step ${s.t.step}; Sabotender zone ${s.zoneOf(sab)}; ${tr()}`);
    s.note('try to cast Sabotender during combat'); s.put(sab, 0, {}, { from: 'exile', pay: ['Treasure:R', 'Treasure:R'] }); if (s.snap?.pending) acts(s, { kind: 'cancel', seat: s.snap.pending.seat }, 'cancels'); s.show('after try');
    passOn(s); s.put(sab, 0, {}, { from: 'exile', pay: ['Treasure:R', 'Treasure:R'] }); s.settle(); s.show('main 2 cast'); lives(s); s.note(`Sabotender zone ${s.zoneOf(sab)} controller ${s.t.players[s.t.cards[sab].controller].name}; ${tr()}`);
    adv(s, 'end'); s.show('end step'); s.settle(); s.show('end'); zone(s, 'hand'); zone(s, 'battlefield'); s.note(tr());
  },
  'R3-129': () => {
    const s = new Stage('R3-129', [{ battlefield: ['Sphere Grid', 'Ashaya, Soul of the Wild', 'Toph, Greatest Earthbender', 'Lab Bear', ...n(3, 'Forest')] }, { battlefield: ['Lab Elf'] }]);
    const ash = bf(s, 'Ashaya, Soul of the Wild'), br = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf', 1);
    s.setup({ type: 'counter', seat: 0, iid: br, kind: '+1/+1', delta: 1 });
    const sz = () => { s.note(`${s.name(ash)} counters ${JSON.stringify(s.t.cards[ash].counters)}, Bear counters ${JSON.stringify(s.t.cards[br].counters)}`); chars(s, ash); chars(s, br); };
    s.show('start'); sz(); order(s);
    s.will(/block with which/i, offer(s, 'blockers', [elf]), 1); s.will(/blocks which attacker/i, (q) => { s.note(`attackers offered: ${q.options.join(' | ')}`); return Math.max(0, q.options.findIndex((o) => /Lab Bear/.test(o))); }, 1);
    let k = 0; s.will(/divide .*damage/i, (q) => { k++; s.note(`damage question ${k}: ${q.text}; parts ${q.parts.map((x) => x.label).join(' | ')}; preset ${q.preset}`); return k === 1 ? [1, 2] : q.preset; }, 0, true);
    watch(s, () => s.note(`step ${s.t.step}`));
    att(s, [ash, br]); toTrig(s); s.show('after first-strike damage, triggers'); lives(s);
    hold(s, 0); s.resolveTop(); hold(s, 0); s.resolveTop(); s.show('first triggers resolved'); sz(); where(s);
    hold(s, 0); toTrig(s); s.show('after regular damage, triggers'); lives(s);
    s.settle(); s.show('triggers resolved'); sz(); lives(s); passOn(s); s.settle(); s.show('main 2'); sz(); lives(s); zone(s, 'graveyard', 1);
  },
  'R3-130': () => {
    const s = new Stage('R3-130', [{ battlefield: ['Tri-Sentinel, Act of Vengeance', ...n(7, 'Mountain')] }, { battlefield: ['Lab Dragon', 'Sabotender', 'Lab Bear'] }]);
    const tri = bf(s, 'Tri-Sentinel, Act of Vengeance'), dr = bf(s, 'Lab Dragon', 1), sab = bf(s, 'Sabotender', 1), br = bf(s, 'Lab Bear', 1);
    order(s); s.abilities(tri); chars(s, tri); deals(s);
    att(s, [tri]); toPending(s); s.show('block question');
    s.note('Dragon alone'); s.reply([dr]);
    s.note('Dragon and Bear'); s.reply({ raw: [dr, br] });
    s.note('Dragon and Sabotender'); s.reply([dr, sab]);
    let k = 0; s.will(/divide .*damage/i, (q) => { s.note(`damage question: ${q.text}; parts ${q.parts.map((x) => x.label).join(' | ')}; preset ${q.preset}`); return [5, 1, 1].slice(0, q.parts.length); }, 0, true);
    s.replies(); passOn(s); s.settle(); s.show('after combat'); lives(s); dmg(s, ...[dr, sab].filter((i) => s.zoneOf(i) === 'battlefield')); zone(s, 'graveyard', 1); zone(s, 'graveyard');
    s.will(/target/i, offer(s, 'enter trigger targets', [br]), 0);
    const g = s.findAny('Tri-Sentinel, Act of Vengeance', 0); s.note(`Tri-Sentinel is in ${s.zoneOf(g)}`); s.abilities(g);
    s.use(g, abil(s, g, /unearth|graveyard|move/i), 0, { zone: 'graveyard', pay: n(7, 'Mountain') }); s.settle(); s.show('unearthed'); chars(s, g); chars(s, br); lives(s); zone(s, 'graveyard', 1);
    till(s, 'end', 0); s.show('end step, trigger'); s.settle(); s.show('end step'); zone(s, 'exile'); zone(s, 'graveyard'); s.note(`turn ${s.t.turn} step ${s.t.step}`);
  },
  'R3-131': () => {
    const s = new Stage('R3-131', [{ battlefield: ['Michelangelo, Improviser', 'Lab Elf', ...n(3, 'Mountain')], hand: ['Raphael, the Nightwatcher', 'Lab Dragon', 'Forest', 'Forest'] }, {}]);
    const mi = bf(s, 'Michelangelo, Improviser'), elf = bf(s, 'Lab Elf'), ra = s.findAny('Raphael, the Nightwatcher', 0), dr = s.findAny('Lab Dragon', 0);
    order(s); watch(s, () => s.note(`step ${s.t.step}`));
    att(s, [mi, elf]); till(s, 'declare_blockers', 0); s.show('declare blockers');
    s.will(/return/i, offer(s, 'return for sneak', [elf]), 0);
    s.note(`sneak cost lines: ${s.cost(ra, 0, { alt: 'sneak' })?.lines.join(' ')}`);
    s.put(ra, 0, { alt: 'sneak' }, { pay: n(3, 'Mountain') }); s.show('Raphael cast'); hold(s, 0); s.resolveTop(); s.show('Raphael resolved'); chars(s, ra); zone(s, 'hand');
    let k = 0;
    const give1 = (q) => {
      s.note(`asked (${q.kind}): ${q.text} among ${(q.among ?? q.options ?? []).map((i) => (q.among ? s.label(i) : i)).join(', ')}`);
      if (q.kind === 'may') return true; if (!q.among) return 0;
      const land = q.among.every((i) => s.name(i) === 'Forest'), creature = q.among.some((i) => s.name(i) === 'Lab Elf' || s.name(i) === 'Lab Dragon');
      if (land && !creature) return k <= 1 ? [q.among[0]] : [];
      const want = k <= 1 ? 'Lab Elf' : 'Lab Dragon';
      const c = q.among.find((i) => s.name(i) === want), f = q.among.find((i) => s.name(i) === 'Forest');
      return [c, ...(k <= 1 && f && q.max > 1 ? [f] : [])].filter(Boolean);
    };
    s.will(/Michelangelo/i, give1, 0, true);
    hold(s, 0); toTrig(s); k = 1; s.show('after first-strike damage'); lives(s); s.resolveTop(); s.show('first trigger resolved'); zone(s, 'hand'); where(s);
    k = 2; hold(s, 0); toTrig(s); s.show('after regular damage'); lives(s); s.resolveTop(); s.show('second trigger resolved'); zone(s, 'hand');
    passOn(s); s.settle(); s.show('main 2'); const fo = s.t.players[0].zones.hand.find((i) => s.name(i) === 'Forest'); if (fo) s.land(fo, 0); else s.note('no Forest in hand'); s.settle(); s.show('end'); zone(s, 'hand'); lives(s);
  },
  'R3-132': () => {
    const s = new Stage('R3-132', [{ battlefield: ["Alchemist's Refuge", 'Forest', 'Island', 'Mountain', 'Mountain', 'Evolving Wilds'], hand: ['Sabotender', 'Mountain'] }, { battlefield: ['Lab Dragon'] }]);
    const ref = bf(s, "Alchemist's Refuge"), ew = bf(s, 'Evolving Wilds'), dr = bf(s, 'Lab Dragon', 1), sab = s.findAny('Sabotender', 0);
    order(s); s.abilities(ref); s.abilities(sab);
    s.to('next_turn'); s.note(`turn ${s.t.turn} active ${s.t.activeSeat} step ${s.t.step}`); zone(s, 'hand');
    deals(s); s.will(/search/i, offer(s, 'Wilds search', (q) => (q.kind === 'may' ? true : [q.among.find((i) => s.name(i) === 'Forest')])), 0, true);
    s.will(/block with which/i, offer(s, 'blockers', [sab]), 0); s.will(/blocks which attacker/i, 'Lab Dragon', 0);
    att(s, [dr], 0); get(s, 0); s.show('declare attackers');
    s.use(ref, abil(s, ref, /flash/i), 0, { pay: ['Forest', 'Island'] }); hold(s, 0); s.resolveTop(); s.show('Refuge resolved'); where(s);
    s.land('Mountain', 0);
    s.put(sab, 0, {}, { pay: ['Mountain', 'Mountain'] }); hold(s, 0); s.resolveTop(); s.show('Sabotender resolved'); where(s);
    s.use(ew, 0, 0, { pay: [] }); hold(s, 0); s.resolveTop(); s.show('Wilds resolved, trigger'); hold(s, 0); s.resolveTop(); s.show('trigger resolved'); lives(s); where(s);
    till(s, 'declare_blockers', 0); s.show('blocks'); passOn(s); s.settle(); s.show('after combat'); lives(s); zone(s, 'graveyard'); if (s.zoneOf(dr) === 'battlefield') dmg(s, dr);
  },
  'R3-133': () => {
    const s = new Stage('R3-133', [{ battlefield: ['Ingris Stingerquill', 'Wildfire Elemental', 'Talisman of Indulgence', ...n(3, 'Mountain')] }, {}]);
    const ing = bf(s, 'Ingris Stingerquill'), we = bf(s, 'Wildfire Elemental'), tal = bf(s, 'Talisman of Indulgence');
    order(s); s.abilities(ing); s.abilities(tal); s.abilities(we);
    s.use(tal, abil(s, tal, /"\{B\}"|"\{R\}"|damage/), 0, { color: 'R' }); if (s.snap?.pending) s.replies();
    perms(s, 'Mountain').forEach((i) => s.use(i, 0, 0)); s.show('mana floating'); lives(s);
    s.use(ing, abil(s, ing, /create|token/i), 0, { pay: [] }); s.settle(); s.show('ability resolved'); lives(s);
    const cad = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken); chars(s, cad);
    watch(s);
    att(s, [ing, we, cad].filter(Boolean)); s.replies(); s.show('attack declared'); s.settle(); s.show('attack triggers resolved'); lives(s); chars(s, ing); chars(s, we); chars(s, cad);
    passOn(s); s.settle(); s.show('after combat'); lives(s);
  },
  'R3-134': () => {
    const s = new Stage('R3-134', [{ battlefield: ['Lathril, Blade of the Elves', 'Tyvar the Bellicose', 'Lab Elf', 'Llanowar Elves'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Dragon'] }, { battlefield: ['Lab Dragon'] }]);
    const la = bf(s, 'Lathril, Blade of the Elves'), ty = bf(s, 'Tyvar the Bellicose'), elf = bf(s, 'Lab Elf'), le = bf(s, 'Llanowar Elves'), br = bf(s, 'Lab Bear', 1), d2 = bf(s, 'Lab Dragon', 2), d3 = bf(s, 'Lab Dragon', 3);
    order(s); s.abilities(ty);
    s.use(le, 0, 0); s.show('Elves tapped'); s.settle(); s.show('trigger resolved'); chars(s, le); s.note(`Llanowar counters ${JSON.stringify(s.t.cards[le].counters)}`);
    watch(s);
    att(s, [la, ty, elf], [1, 2, 3]); s.show('attack'); for (let i = 0; i < 6 && !s.snap?.pending && s.snap?.stack.items.length; i++) s.act({ kind: 'pass', seat: pri(s) }, 'pass');
    s.show('Tyvar trigger resolved'); chars(s, la); chars(s, ty); chars(s, elf);
    toPending(s); s.show('block question');
    if (s.snap?.pending?.seat === 1) { s.note('Opp tries the Bear alone'); s.reply([br]); if (s.snap?.pending?.seat === 1) s.reply([]); }
    s.will(/block with which/i, offer(s, 'blockers', [d2]), 2); s.will(/blocks which attacker/i, 'Tyvar the Bellicose', 2);
    s.will(/block with which/i, offer(s, 'blockers', [d3]), 3); s.will(/blocks which attacker/i, 'Lab Elf', 3);
    s.replies(); toTrig(s); s.show('after damage'); lives(s); s.settle(); s.show('Lathril trigger resolved'); lives(s); s.note(`Elf tokens ${s.t.players[0].zones.battlefield.filter((i) => s.t.cards[i].isToken).length}`); chars(s, elf); chars(s, ty);
    [la, ty, elf].forEach((i) => { if (s.zoneOf(i) === 'battlefield') dmg(s, i); else s.note(`${s.name(i)} in ${s.zoneOf(i)}`); });
  },
  'R3-135': () => {
    const s = new Stage('R3-135', [{ battlefield: ['Kodama of the West Tree', 'Wrenn and Six', 'Mutavault', 'Forest'], graveyard: ['Forest'], hand: ['Rancor'] }, { battlefield: ['Lab Elf'] }]);
    const wr = bf(s, 'Wrenn and Six'), mv = bf(s, 'Mutavault'), f1 = bf(s, 'Forest'), gf = s.findAny('Forest', 0, 'graveyard'), ran = s.findAny('Rancor', 0), elf = bf(s, 'Lab Elf', 1);
    s.setup({ type: 'counter', seat: 0, iid: wr, kind: 'loyalty', delta: 3 }); order(s); s.abilities(wr); s.abilities(mv);
    s.will(/target/i, offer(s, 'Wrenn target', [gf]), 0);
    s.use(wr, abil(s, wr, /graveyard/i), 0, { pay: [] }); s.settle(); s.show('Wrenn +1'); zone(s, 'hand'); s.note(`Wrenn counters ${JSON.stringify(s.t.cards[wr].counters)}`);
    s.land(gf, 0); s.settle(); s.show('Forest played');
    s.use(mv, abil(s, mv, /becomes/i), 0, { pay: ['Forest'] }); s.settle(); s.show('Mutavault animated'); chars(s, mv);
    s.will(/target|enchant|Rancor/i, offer(s, 'Rancor target', [mv]), 0);
    s.put(ran, 0, {}, { pay: ['Forest'] }); s.settle(); s.show('Rancor'); chars(s, mv);
    split(s, [1, 3]); watch(s);
    s.will(/search/i, offer(s, 'Kodama search', (q) => (q.kind === 'may' ? true : [q.among[0]])), 0, true);
    blockers(s, 1, [elf], 'Mutavault'); att(s, [mv]); s.replies(); passOn(s); s.settle(); s.show('after combat'); lives(s); zone(s, 'graveyard', 1); chars(s, mv); s.note(`your Forests ${perms(s, 'Forest').length} (tapped ${perms(s, 'Forest').filter((i) => s.t.cards[i].tapped).length})`);
    s.to('next_turn'); s.show('next turn'); s.note(`turn ${s.t.turn} step ${s.t.step}; Rancor in ${s.zoneOf(ran)}`); zone(s, 'hand'); zone(s, 'graveyard'); chars(s, mv);
  },
  'R3-136': () => {
    const s = new Stage('R3-136', [{ battlefield: ['Kodama of the West Tree', 'Crawling Barrens', ...n(8, 'Forest'), 'Hardened Scales'] }, { battlefield: ['Lab Bear'] }]);
    const cb = bf(s, 'Crawling Barrens'), fs = perms(s, 'Forest'), br = bf(s, 'Lab Bear', 1);
    order(s); s.abilities(cb);
    const st = () => { s.note(`Barrens counters ${JSON.stringify(s.t.cards[cb].counters)}`); chars(s, cb); };
    s.will(/become/i, (q) => { s.note(`asked: ${q.kind} ${q.text}`); return q.kind === 'may' ? true : 0; }, 0, true);
    const ix = abil(s, cb, /counter/i);
    s.use(cb, ix, 0, { pay: n(4, 'Forest') }); s.settle(); s.show('first'); st();
    s.use(cb, ix, 0, { pay: n(4, 'Forest') }); s.settle(); s.show('second'); st();
    watch(s); s.will(/divide .*damage/i, (q) => { s.note(`damage question: ${q.text}; parts ${q.parts.map((x) => x.label).join(' | ')}; preset ${q.preset}`); return [2, q.total - 2]; }, 0);
    s.will(/search/i, offer(s, 'Kodama search', (q) => (q.kind === 'may' ? true : [q.among[0]])), 0, true);
    blockers(s, 1, [br], 'Barrens'); att(s, [cb]); s.replies(); passOn(s); s.settle(); s.show('after combat'); lives(s); zone(s, 'graveyard', 1); st(); s.note(`your Forests ${perms(s, 'Forest').length} (tapped ${perms(s, 'Forest').filter((i) => s.t.cards[i].tapped).length})`);
    s.to('next_turn'); s.show('next turn'); s.note(`turn ${s.t.turn} step ${s.t.step}`); st();
  },
  'R3-137': () => {
    const s = new Stage('R3-137', [{ battlefield: ['It That Betrays', 'Ulamog, the Infinite Gyre', 'Aurelia, the Warleader'] }, { battlefield: ['Lab Bear', ...n(3, 'Forest')] }, { battlefield: ['Lab Elf', 'Forest', 'Forest'] }, {}]);
    const itb = bf(s, 'It That Betrays'), ul = bf(s, 'Ulamog, the Infinite Gyre'), au = bf(s, 'Aurelia, the Warleader'), br = bf(s, 'Lab Bear', 1);
    order(s, /It That|Ulamog|annihilat/i, /Aurelia/i); deals(s);
    s.will(/block with which/i, offer(s, 'blockers', []), undefined, true);
    let combat = 1;
    s.will(/sacrifice/i, offer(s, 'sacrifice', (q) => { s.note(`${q.text} (min ${q.min} max ${q.max})`); if (s.snap.pending.seat === 1 && combat === 1) return [br, q.among.find((i) => s.name(i) === 'Forest')]; return q.among.slice(0, q.max); }), undefined, true);
    s.will(/which creatures/i, (q) => { combat = 2; s.note(`second attack question to ${s.t.players[s.snap!.pending!.seat].name} (step ${s.t.step}): ${q.text}; offered ${q.among.map((i) => s.label(i)).join(', ')}`); return [itb, ul, au]; }, 0, true);
    s.will(/attack|which player|defend/i, (q) => { const who = /Betrays/.test(q.text) ? 'Opp' : /Ulamog/.test(q.text) ? 'Cara' : 'Dani'; s.note(`asked: ${q.kind} ${q.text} ${(q.options ?? []).join(' | ')}`); const split = (q.options ?? []).findIndex((o) => /Split them up/.test(o)); if (split >= 0) return split; return q.options ? Math.max(0, q.options.findIndex((o) => o.includes(who))) : 0; }, 0, true);
    att(s, [itb, ul, au], [1, 2, 3]); s.replies(); s.show('triggers on the stack');
    hold(s, 0); s.resolveTop(); s.show('first resolved (Aurelia)'); hold(s, 0); s.resolveTop(); s.show('second resolved'); hold(s, 0); s.resolveTop(); s.show('third resolved'); s.show('the three combat triggers gone'); for (let i = 0; i < 30 && combat === 1 && s.t.turn === 3 && s.t.step !== 'main2'; i++) { s.replies(); if (combat !== 1 || pri(s) === null) break; s.act({ kind: 'pass', seat: pri(s) }, 'pass'); }
    s.show('after first combat / second attack'); lives(s);
    s.replies(); s.settle(); s.show('second combat triggers resolved'); zone(s, 'graveyard', 1);
    passOn(s); s.settle(); s.show('main 2'); lives(s); zone(s, 'graveyard', 1); zone(s, 'graveyard', 2); s.note(`turn ${s.t.turn} step ${s.t.step}`);
  },
  'R3-138': () => {
    const s = new Stage('R3-138', [{ battlefield: ['Westvale Abbey // Ormendahl, Profane Prince', ...n(5, 'Plains'), 'Teysa Karlov', ...n(4, 'Lab Elf'), 'Zulaport Cutthroat'] }, {}]);
    const ab = bf(s, 'Westvale Abbey'), ty = bf(s, 'Teysa Karlov'), elves = perms(s, 'Lab Elf');
    order(s); s.abilities(ab);
    s.will(/sacrifice/i, offer(s, 'sacrifice', [ty, ...elves]), 0);
    s.use(ab, abil(s, ab, /transform/i), 0, { pay: n(5, 'Plains') }); s.show('ability activated'); s.note(`stack items ${s.snap?.stack.items.length}`);
    s.settle(); s.show('all resolved'); lives(s); zone(s, 'graveyard'); chars(s, ab);
    watch(s); att(s, [ab]); s.replies(); passOn(s); s.settle(); s.show('after combat'); lives(s);
  },
});
