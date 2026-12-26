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
const unblockedDmg = (s: Stage) => { if (['declare_attackers', 'declare_blockers'].includes(s.t.step!)) adv(s, 'combat_damage'); };

const topLand = (s: Stage, seat = 0) => { const iid = s.t.players[seat].zones.library[0]; const ok = s.act({ kind: 'play_land', seat, iid }, `plays ${s.name(iid)} from the top of the library`); if (ok) s.replies(); return ok; };
const top = (s: Stage) => s.note(`top of library: ${s.t.players[0].zones.library.slice(0, 3).map((i) => s.name(i)).join(', ')}`);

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
    const s = new Stage('R3-113', [{ battlefield: [...n(3, 'Forest'), ...n(2, 'Mountain')], hand: ['Toph, Greatest Earthbender'] }, { battlefield: ['Lab Dragon'] }]);
    const fs = perms(s, 'Forest'), dr = bf(s, 'Lab Dragon', 1), f = fs[2];
    order(s);
    s.will(/Toph|earthbend|target/i, offer(s, 'Toph target', [f]), 0);
    s.put('Toph, Greatest Earthbender', 0, {}, { pay: ['Mountain', 'Mountain', 'Forest', 'Forest'] }); s.settle(); s.show('Toph'); chars(s, f); chars(s, bf(s, 'Toph, Greatest Earthbender')); s.note(`third Forest is ${f} tapped=${s.t.cards[f].tapped} counters ${JSON.stringify(s.t.cards[f].counters)}`);
    s.will(/block with which/i, offer(s, 'blockers', [dr]), 1);
    watch(s, () => s.note(`step ${s.t.step}; Dragon damage ${s.snap?.overlay.damage[dr] ?? 0}; Forest damage ${s.snap?.overlay.damage[f] ?? 0}`));
    s.attack([f]); s.show('after combat'); s.settle(); goto(s, 'main2'); s.settle(); s.show('end'); lives(s); s.note(`Dragon zone ${s.zoneOf(dr)}; Forest zone ${s.zoneOf(f)} tapped=${s.t.cards[f].tapped} counters ${JSON.stringify(s.t.cards[f].counters)}`); chars(s, f);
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
});
