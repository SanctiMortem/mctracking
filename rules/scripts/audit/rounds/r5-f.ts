// @ts-nocheck
// a transcript script, run with tsx
import { withGrantedAbilities } from '@/rules/engine/statics';
import { Stage, play } from '../stage';
import { strictSources } from '../../../engine/manaSources';
import { canSee } from '@/game/view';
import { altCosts } from '../../../engine/altCosts';
import { predefinedTokenDef } from '../../../engine/tokens';

const n = (k: number, c: string) => Array(k).fill(c) as string[];
const lives = (s: Stage) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}${p.lost ? ' (lost)' : ''}`).join(', ')}`);
const bf = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.find((i) => s.name(i) === name || s.name(i).split(' // ').includes(name));
const perms = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.filter((i) => s.name(i) === name);
const zone = (s: Stage, z: string, seat = 0) => s.note(`${s.t.players[seat].name} ${z}: ${s.t.players[seat].zones[z].map((i) => s.name(i)).join(', ') || 'empty'}`);
const chars = (s: Stage, iid: string) => {
  if (!iid || !s.zoneOf(iid)) { s.note('(not there)'); return; }
  const card = s.t.cards[iid];
  if (s.zoneOf(iid) !== 'battlefield') { s.note(`${s.name(iid)} is in ${s.zoneOf(iid)}`); return; }
  const c: any = s.chars(iid);
  s.note(`${s.name(iid)} [now ${c.name || '(no name)'}; ${c.typeLine}; ${c.noPt ? 'no P/T' : `${c.power}/${c.toughness}`}; ${(c.keywords ?? []).join('+') || 'no keywords'}; colours ${(c.colors ?? []).join('') || 'none'}] counters ${JSON.stringify(card.counters)} ${card.tapped ? 'TAPPED' : 'untapped'} damage ${s.snap?.overlay.damage?.[iid] ?? 0} controller ${s.t.players[card.controller].name}${c.attacking ? ' ATTACKING' : ''}${c.blocking ? ' BLOCKING' : ''}`);
};
const idx = (s: Stage, iid: string, f: (a: any) => boolean = (a) => a.kind === 'activated' && !a.isManaAbility, face = 0) => s.behaviourOf(s.t.cards[iid].copyOf ?? s.t.cards[iid].defId).faces[face].abilities.findIndex(f);
const hold = (s: Stage, seat = 1) => s.act({ kind: 'hold', seat, mode: 'all' }, 'raises a hand (hold all)');
const lower = (s: Stage, seat = 1) => s.act({ kind: 'hold', seat, on: false }, 'lowers the hand');
const give = (s: Stage, seat = 1) => { hold(s, seat); for (let i = 0; i < 6 && s.snap?.stack.priority !== seat; i++) s.pass(); s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`); };
const order = (s: Stage, ...res: RegExp[]) => s.will(/order your/i, (q: any) => { const rank = (l: string) => { const k = res.findIndex((r) => r.test(l)); return k < 0 ? res.length : k; }; return [...q.items].sort((a: any, b: any) => rank(a.label) - rank(b.label)).map((i: any) => i.id); }, undefined, true);
const pick = (s: Stage, ...names: string[]) => (q) => { s.note(`offered to ${s.t.players[s.snap!.pending!.seat].name}: ${(q.among ?? []).map((i) => `${s.label(i)}`).join(', ')}`); const used = new Set(); return names.map((nm) => { const got = q.among.find((i) => !used.has(i) && (i === nm || s.label(i) === nm)); if (!got) s.note(`SCRIPT? ${nm} not offered`); used.add(got); return got; }).filter(Boolean); };
const adv = (s: Stage, until: string) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until }, `goes to ${until}`); s.replies(); s.note(`now turn ${s.t.turn} ${s.t.step}, active ${s.t.players[s.t.activeSeat].name}`); return s; };
const noblock = (s: Stage, seat = 1) => s.will(/block/i, () => [], seat, true);
/** Pass by hand, a hand raised each time, until the step (so that nothing is skipped). */
const walk = (s: Stage, until: string, max = 60) => { for (let i = 0; i < max && s.t.step !== until && !s.crashed; i++) { if (s.snap?.pending) { s.replies(); continue; } for (const p of s.t.players) if (!p.lost) s.act({ kind: 'hold', seat: p.seat, mode: 'all' }, 'raises a hand'); const pr = s.snap?.stack.priority; if (pr === null || pr === undefined) { adv(s, until); continue; } s.act({ kind: 'pass', seat: pr }, 'pass'); } for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, on: false }, 'lowers the hand'); s.note(`walked to: turn ${s.t.turn} ${s.t.step}`); return s; };
/** Go to turn t: passing where another seat holds priority; stops at its first main phase, or with something on the stack there. */
const toTurn = (s: Stage, t: number, step = 'main1') => { for (let i = 0; i < 60 && !s.crashed; i++) { if (s.snap?.pending) { if (s.t.turn === t && s.t.step === step) break; s.replies(); continue; } if (s.t.turn === t && s.t.step === step) break; const pr = s.snap?.stack.priority; if (pr !== null && pr !== undefined && (s.snap.stack.items.length || pr !== s.t.activeSeat)) { s.act({ kind: 'pass', seat: pr }, 'pass'); continue; } s.act({ kind: 'advance', seat: s.t.activeSeat, until: s.t.turn === t ? step : 'next_turn' }, 'goes on'); } s.note(`turn ${s.t.turn} ${s.t.step} active ${s.t.players[s.t.activeSeat].name}`); return s; };
/** On to this step of turn t, passing for whoever holds priority when the step would not move on. */
const goTurn = (s: Stage, t: number, step: string) => { for (let i = 0; i < 60 && !(s.t.turn === t && s.t.step === step) && !s.crashed; i++) { if (s.snap?.pending) { s.replies(); continue; } const was = `${s.t.turn} ${s.t.step}`, pr = s.snap?.stack.priority; if (pr !== null && pr !== undefined && pr !== s.t.activeSeat) { s.act({ kind: 'pass', seat: pr }, 'pass'); continue; } s.act({ kind: 'advance', seat: s.t.activeSeat, until: s.t.turn === t ? step : 'next_turn' }, 'goes on'); if (`${s.t.turn} ${s.t.step}` === was && !s.snap?.pending && pr !== null && pr !== undefined) s.act({ kind: 'pass', seat: pr }, 'pass'); } s.note(`turn ${s.t.turn} ${s.t.step} active ${s.t.players[s.t.activeSeat].name}`); return s; };
const asked = (s: Stage, fn: (q: any) => any) => (q: any) => { const opts = q.options ?? (q.among ?? q.cards ?? []).map((i: string) => s.label(i)); s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify(opts)}`); return fn(q); };
const floating = (s: Stage) => s.note(`floating: ${JSON.stringify(s.snap?.pool)} tied: ${JSON.stringify(s.snap?.tied)}`);
const sourceIdx = (s: Stage, iid: string) => { const all = strictSources({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, s.t.cards[iid].controller).filter((x) => x.iid === iid); s.note(`a mana ability the engine lists for ${s.name(iid)} (one per permanent): ${all.map((x) => `ability #${x.index} makes ${JSON.stringify(x.makes)}${x.options ? ` of ${x.options}` : ''}`).join('; ') || 'nothing'}`); return all[0]?.index; };
/** Resolve the top of the stack with every hand raised, so that the step is not left behind. */
const resolveStay = (s: Stage) => { const top = s.snap?.stack.items.at(-1)?.id; for (let i = 0; i < 10 && top && s.snap?.stack.items.some((x) => x.id === top) && !s.crashed; i++) { if (s.snap.pending) { s.replies(); continue; } for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, mode: 'all' }, 'raises a hand'); const pr = s.snap.stack.priority; if (pr === null || pr === undefined) break; s.act({ kind: 'pass', seat: pr }, 'pass'); } s.replies(); return s; };
const manaIdx = (s: Stage, iid: string) => idx(s, iid, (a) => a.kind === 'activated' && a.isManaAbility);
const deals = (s: Stage) => s.will(/^Combat damage/, 'Deal combat damage', undefined, true);
const tried = (s: Stage, f: () => unknown) => { f(); if (s.snap?.pending) { s.act({ kind: 'cancel', seat: s.snap.pending.seat }, 'cancels'); } };

/** A question the play doesn't answer is noted. */
class S extends Stage {
  reply(say?: any) {
    const p = this.snap?.pending, q: any = this.question;
    // A combat declaration the play has nothing to say about: nobody attacks / blocks.
    if (p && q && say === undefined && q.kind === 'choose_objects' && /(attack .*|block )with which creatures/i.test(q.text) && !this.rules.some((r) => (r.always || !r.used) && (r.seat === undefined || r.seat === p.seat) && (typeof r.when === 'string' ? q.text.includes(r.when) : r.when.test(q.text)))) return super.reply({ raw: [] });
    if (p && q && say === undefined && !this.rules.some((r) => (r.always || !r.used) && (r.seat === undefined || r.seat === p.seat) && (typeof r.when === 'string' ? q.text.includes(r.when) : r.when.test(q.text)))) {
      const t = `${this.t.players[p.seat].name}: (${q.kind}) ${q.text}`;
      this.note(`UNEXPECTED QUESTION ${t}`);
    }
    return super.reply(say);
  }
}
const who = (s: Stage) => s.note(`step: turn ${s.t.turn} ${s.t.step}, active ${s.t.players[s.t.activeSeat].name}, priority ${s.snap?.stack.priority === null || s.snap?.stack.priority === undefined ? '-' : s.t.players[s.snap.stack.priority].name}`);
const toks = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.filter((i) => s.name(i) === name);
const hands = (s: Stage) => s.note(`hands: ${s.t.players.map((p) => `${p.name} ${p.zones.hand.length} [${p.zones.hand.map((i) => s.name(i)).join(', ')}]`).join('; ')}`);
const word = (s: Stage, re: RegExp) => (q: any) => { s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify(q.options ?? (q.among ?? []).map((i: string) => s.label(i)))}`); if (q.kind === 'may') return true; const k = q.options.findIndex((o: string) => re.test(o)); if (k < 0) s.note(`SCRIPT? no option ${re}`); return q.kind === 'choose_modes' ? [String(Math.max(0, k))] : Math.max(0, k); };
const obj = (s: Stage, ...ids: string[]) => (q: any) => { s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify((q.among ?? []).map((i: string) => `${s.label(i)}${/^p\d$/.test(i) ? '' : ` (${s.t.cards[i] ? `${s.t.players[s.t.cards[i].controller].name}'s ${s.zoneOf(i)}` : 'stack'})`}`))} ${q.min}-${q.max}`); return ids.map((w) => { const g = q.among.find((i: string) => i === w || s.label(i) === w); if (!g) s.note(`SCRIPT? ${w.startsWith('p') ? w : s.name(w)} not offered`); return g; }).filter(Boolean); };
const yes = (s: Stage, v = true) => (q: any) => { s.note(`question ${q.kind} "${q.text}"`); return v; };
/** Advance (one engine step at a time as the table does) to a step of turn t. */
const startAt = (s: Stage, turn: number, activeSeat: number, step: string) => { s.t = { ...s.t, turn, activeSeat, step } as never; s.note(`setup: the table is put at turn ${turn} ${step}, active ${s.t.players[activeSeat].name}, so that the engine itself walks into the turn the setup names`); };
const enter = (s: Stage, step: string) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until: step === 'main1' ? 'next_turn' : step as never }, `goes on to ${step}`); who(s); };
const fin = (s: Stage) => { if (s.t.step === 'declare_attackers') s.block([]); if (s.t.step !== 'main2') walk(s, 'main2'); return s; };
const goMain = (s: Stage) => { if (s.t.step !== 'main1') s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'main1' }, 'draws, goes to main'); s.replies(); who(s); };
const declare = (s: Stage, ids: string[], defender: number) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'declare_attackers', attackers: ids.map((iid) => ({ iid, defender })) }, `attacks with ${ids.map((i) => s.name(i)).join(', ')}`); };
const crewIdx = (s: Stage, iid: string) => idx(s, iid, (a) => a.kind === 'activated' && /crew/i.test(JSON.stringify(a)));
const colourIdx = (s: Stage, iid: string, c: string) => { const b = withGrantedAbilities({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, iid, s.behaviourOf(s.t.cards[iid].copyOf ?? s.t.cards[iid].defId)); const all = b.faces[s.t.cards[iid].faceIndex ?? 0].abilities.map((a, i) => ({ a, i })); s.note(`abilities of ${s.name(iid)} now: ${all.map((x) => `#${x.i} ${JSON.stringify(x.a).slice(0, 160)}`).join(' ;; ')}`); const got = all.filter((x) => x.a.kind === 'activated' && x.a.isManaAbility && JSON.stringify(x.a).includes(c)).pop(); return got?.i ?? all.find((x) => x.a.kind === 'activated' && x.a.isManaAbility)?.i ?? 0; };
const mana = (s: Stage, iid: string, c: string, seat = 0) => { const i = colourIdx(s, iid, c); return s.use(iid, i, seat, { color: c }); };

/** A declaration of attackers by id, each with its defending seat. */
const declare2 = (s: Stage, list: [string, number][]) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'declare_attackers', attackers: list.map(([iid, defender]) => ({ iid, defender })) as never }, `attacks with ${list.map(([i, d]) => `${s.name(i)}→${s.t.players[d].name}`).join(', ')}`); };

const tokDef = (name: string, sub: string, p: string, t: string, colors: string[]) => ({ id: `tok-${name}-${p}${t}`, name, typeLine: `Token Creature — ${sub}`, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors, power: p, toughness: t, manaCost: '', manaValue: 0 }) as never;
const commander = (s: Stage, iid: string) => { s.t = { ...s.t, cards: { ...s.t.cards, [iid]: { ...s.t.cards[iid], commander: true } } } as never; s.note(`setup: ${s.name(iid)} is marked as your commander`); };
const players = (s: Stage) => s.note(`players: ${s.t.players.map((p) => `${p.name} life ${p.life}${p.lost ? ` LOST (${p.lost})` : ''} counters ${JSON.stringify(p.counters ?? {})} cmdDamage ${JSON.stringify(p.commanderDamage ?? {})}`).join(' ; ')}`);
const alts = (s: Stage, iid: string, seat = 0) => { const a = altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, seat, iid); s.note(`alternative costs offered for ${s.name(iid)} to ${s.t.players[seat].name}: ${JSON.stringify(a)}`); return a; };
const stackNote = (s: Stage) => s.note(`stack bottom to top: ${(s.snap?.stack.items ?? []).map((i: any) => `${i.source.name} (${i.kind}, ${s.t.players[i.controller].name})`).join(' | ') || 'empty'}`);
const act = (s: Stage, iid: string, f?: (a: any) => boolean) => idx(s, iid, f);
const target = (s: Stage, seat: number, ...ids: string[]) => s.will(/target/i, obj(s, ...ids), seat);

play({
  'R5-140': () => {
    const s = new S('R5-140', [{ battlefield: ['Skullbriar, the Walking Grave', 'Swamp', 'Swamp', 'Forest', 'Forest'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 5 });
    order(s); noblock(s); deals(s);
    const sk = bf(s, 'Skullbriar, the Walking Grave'), def = s.t.cards[sk].defId;
    commander(s, sk);
    s.setup({ type: 'commander_casts', seat: 0, defId: def, delta: 1 } as never);
    s.setup({ type: 'counter', seat: 0, iid: sk, kind: '+1/+1', delta: 2 } as never);
    chars(s, sk);
    s.attack([sk]); s.block([]); if (s.t.step !== 'combat_damage') walk(s, 'combat_damage'); s.show('combat damage, trigger'); lives(s); who(s);
    s.resolveTop(); s.show('trigger resolved'); chars(s, sk); who(s);
    give(s); s.will(/command zone/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" (to owner); Skullbriar is now in ${s.zoneOf(sk)}; life ${s.t.players[0].life}`); return q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o: string) => /command|yes/i.test(o))) : true; }, 0);
    s.will(/target/i, obj(s, sk), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); lower(s, 1); s.resolveTop(); s.show('Swords resolved'); lives(s); zone(s, 'exile'); zone(s, 'command'); s.note(`Skullbriar in ${s.zoneOf(sk)}, counters ${JSON.stringify(s.t.cards[sk].counters)}`);
    walk(s, 'main2'); who(s);
    s.note(`cost of the recast: ${JSON.stringify(s.cost(sk, 0, {}))}`);
    s.put(sk, 0, {}, { pay: ['Swamp', 'Swamp', 'Forest', 'Forest'] }); s.show('recast'); s.resolveTop(); s.show('resolved'); chars(s, sk); players(s);
  },
  'R5-141': () => {
    const s = new S('R5-141', [{ battlefield: ['Haldir, Lórien Lieutenant', 'Wolverine Riders', ...n(6, 'Forest')] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }, {}], { turn: 4 });
    order(s); deals(s); noblock(s, 1); noblock(s, 2); s.will(/attack .*with which/i, () => [], undefined, true);
    const h = bf(s, 'Haldir, Lórien Lieutenant'), r = bf(s, 'Wolverine Riders');
    s.setup({ type: 'counter', seat: 0, iid: h, kind: '+1/+1', delta: 3 } as never);
    startAt(s, 4, 0, 'end');
    enter(s, 'upkeep'); s.settle(); s.note("Opp's upkeep done"); s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'main1' }, 'goes to main'); s.replies(); who(s);
    enter(s, 'upkeep'); s.settle(); s.note("Cara's upkeep done"); s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'main1' }, 'goes to main'); s.replies(); who(s);
    for (const p of s.t.players) if (p.life !== 40) s.setup({ type: 'life', seat: p.seat, delta: 40 - p.life } as never);
    s.note('setup: life put back to 40 (the setup says the life totals already include what came before this turn)');
    enter(s, 'upkeep'); s.show('your upkeep, trigger'); s.resolveTop(); s.show('token trigger resolved'); stackNote(s); s.settle(); s.show('life trigger resolved'); lives(s);
    goMain(s); hands(s);
    const [a, b, c] = toks(s, 'Elf Warrior'); s.note(`tokens: A=${a} B=${b} C=${c}`);
    enter(s, 'beginning_of_combat');
    s.abilities('Haldir, Lórien Lieutenant');
    s.use(h, act(s, h), 0, { pay: n(6, 'Forest') }); s.show('Haldir activated'); s.resolveTop(); s.show('ability resolved'); for (const i of [h, r, a, b, c]) chars(s, i); who(s);
    s.note('try: attack with Riders and A at Opp, Haldir, B and token C at Cara'); declare2(s, [[r, 1], [a, 1], [h, 2], [b, 2], [c, 2]]); s.show('after the try'); who(s);
    s.note('the declaration as written'); if (s.t.step !== 'declare_attackers') { declare2(s, [[r, 1], [a, 1], [h, 2], [b, 2]]); s.replies(); } s.show('attack'); who(s);
    give(s); s.will(/target/i, obj(s, h), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.resolveTop(); s.show('Bolt resolved'); lower(s, 1); for (const i of [h, r, a, b, c]) chars(s, i);
    walk(s, 'end_of_combat'); s.show('after damage'); lives(s); for (const i of [r, a, b, c]) chars(s, i);
    walk(s, 'end'); walk(s, 'upkeep'); who(s); s.settle(); s.show("Opp's upkeep, after trigger"); lives(s); for (const i of toks(s, 'Elf Warrior')) chars(s, i); chars(s, r);
  },
  'R5-142': () => {
    const s = new S('R5-142', [{ battlefield: ['Oketra the True', 'Venat, Heart of Hydaelyn', 'Lab Bear', 'Lab Bear', ...n(7, 'Plains')], library: ['Lab Elf', 'Lab Relic'] }, { battlefield: ['Lab Dragon', 'Mountain'], hand: ['Lightning Bolt'] }, {}, {}], { turn: 9 });
    order(s); deals(s); for (const k of [1, 2, 3]) noblock(s, k);
    const ok = bf(s, 'Oketra the True'), ve = bf(s, 'Venat, Heart of Hydaelyn'), [a, b] = perms(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1);
    s.abilities('Venat, Heart of Hydaelyn // Hydaelyn, the Mothercrystal');
    s.will(/target/i, obj(s, dr), 0);
    s.use(ve, act(s, ve), 0, { pay: n(7, 'Plains') }); s.show('Venat activated'); s.resolveTop(); s.show('resolved'); chars(s, ve); s.note(`face index ${s.t.cards[ve].faceIndex}`); zone(s, 'exile', 1); hands(s);
    s.will(/target/i, (q: any) => obj(s, ok)(q), 0);
    enter(s, 'beginning_of_combat'); s.show('Hydaelyn trigger'); s.settle(); s.show('trigger resolved'); chars(s, ok); hands(s);
    s.attack([ok]); s.show('attack'); who(s);
    give(s); s.will(/target/i, obj(s, a), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.resolveTop(); s.show('Bolt resolved'); lower(s, 1); chars(s, ok); s.note(`attackers: ${JSON.stringify(s.snap?.overlay.combat?.attackers, (_, v) => (typeof v === 'string' && s.t.cards[v] ? s.name(v) : v))}`);
    if (s.t.step === 'declare_attackers') s.block([]); if (s.t.step !== 'main2') walk(s, 'main2'); s.show('after damage'); lives(s); hands(s);
  },
  'R5-143': () => {
    const s = new S('R5-143', [{ battlefield: [...n(3, 'Mountain'), 'Plains'], graveyard: ['Thunderhawk Gunship'], hand: ['Tune Up'] }, { battlefield: ['Lab Dragon', 'Lab Bear', 'Lab Bear'] }], { turn: 6 });
    order(s); deals(s);
    const gs = s.findAny('Thunderhawk Gunship', 0, 'graveyard'), dr = bf(s, 'Lab Dragon', 1), [a, b] = perms(s, 'Lab Bear', 1);
    s.abilities('Thunderhawk Gunship');
    s.will(/target/i, obj(s, gs), 0);
    s.put('Tune Up', 0, {}, { pay: [...n(3, 'Mountain'), 'Plains'] }); s.resolveTop(); s.show('Tune Up resolved'); chars(s, gs); s.settle(); s.show('enters trigger resolved'); chars(s, gs); const ws = () => s.t.players[0].zones.battlefield.filter((i) => /Warrior/.test(s.name(i))); for (const i of ws()) chars(s, i);
    enter(s, 'beginning_of_combat');
    s.note('try: attack with the Gunship'); declare2(s, [[gs, 1]]); s.show('after the try'); who(s); chars(s, gs);
    s.act({ kind: 'advance', seat: 0, until: 'next_turn' }, 'ends the turn'); s.replies(); who(s);
    declare2(s, [[dr, 0]]); s.replies(); s.show('Opp attacks'); chars(s, gs);
    s.will(/block with which/i, obj(s, gs), 0);
    s.block([['Thunderhawk Gunship', 'Lab Dragon']]); if (s.t.step !== 'main2') walk(s, 'main2'); s.show('after damage'); chars(s, gs); zone(s, 'graveyard', 1); lives(s);
    s.act({ kind: 'advance', seat: 1, until: 'next_turn' }, 'Opp ends the turn'); s.replies(); who(s); goMain(s); chars(s, gs);
    enter(s, 'beginning_of_combat');
    const w = ws(); declare2(s, [[gs, 1], [w[0], 1], [w[1], 1]]); s.replies(); s.show('attack, trigger'); s.settle(); s.show('attack trigger resolved'); for (const i of [gs, ...w]) chars(s, i);
    s.note('try: the Bears block'); s.will(/block with which/i, obj(s, a, b), 1); s.will(/block/i, () => [], 1, true);
    s.block([[a, gs], [b, w[0]]]); s.show('after the try to block'); who(s);
    if (s.t.step === 'declare_attackers') s.block([]); if (s.t.step !== 'main2') walk(s, 'main2'); s.show('after damage'); lives(s); for (const i of [gs, ...w]) chars(s, i);
  },
  'R5-144': () => {
    const s = new S('R5-144', [{ battlefield: ['Ancient Copper Dragon', 'Lab Bear'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 8 });
    order(s); noblock(s); deals(s);
    const d = bf(s, 'Ancient Copper Dragon'), b = bf(s, 'Lab Bear');
    s.will(/roll|d20|die/i, (q: any) => { s.note(`question ${q.kind} "${q.text}"`); return q.kind === 'roll' ? 13 : true; }, 0, true);
    s.attack([d, b]); s.block([]); if (s.t.step !== 'combat_damage') walk(s, 'combat_damage'); s.show('damage, trigger'); stackNote(s); lives(s);
    give(s); s.will(/target/i, obj(s, d), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast (no die asked or logged so far?)'); stackNote(s); s.note(`Treasures ${toks(s, 'Treasure').length}`); s.resolveTop(); s.show('Swords resolved'); lives(s); zone(s, 'exile'); stackNote(s);
    lower(s, 1); s.settle(); s.show('trigger resolved'); s.note(`Treasures: ${toks(s, 'Treasure').length}, untapped ${toks(s, 'Treasure').filter((i) => !s.t.cards[i].tapped).length}`);
  },
  'R5-145': () => {
    const s = new S('R5-145', [{ battlefield: ['Toph, Earthbending Master', ...n(3, 'Forest'), ...n(2, 'Mountain')], hand: ['Forest', 'Escape to the Wilds'], library: ['Forest', 'Mountain', 'Lightning Bolt', 'Lab Bear', 'Lab Relic'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }], { turn: 6 });
    order(s); deals(s); noblock(s);
    const toph = bf(s, 'Toph, Earthbending Master'), hf = s.findAny('Forest', 0, 'hand'), libF = s.t.players[0].zones.library[0], libM = s.t.players[0].zones.library[1];
    s.land(hf); s.settle(); s.show('landfall resolved'); players(s);
    s.put('Escape to the Wilds', 0, {}, { pay: ['Forest', 'Forest', 'Forest', 'Mountain', 'Mountain'] }); s.resolveTop(); s.show('Escape resolved'); zone(s, 'exile'); hands(s);
    s.land(libF); s.settle(); s.show('exiled Forest played, landfall resolved'); players(s); zone(s, 'exile');
    s.note('try: play the exiled Mountain'); s.land(libM); zone(s, 'exile'); s.note(`Mountain is in ${s.zoneOf(libM)}`); s.note(`play permissions: ${JSON.stringify((s.snap?.overlay as any)?.mayPlay ?? (s.snap?.overlay as any)?.permissions ?? Object.keys(s.snap?.overlay ?? {}))}`);
    s.will(/target/i, obj(s, libF), 0);
    s.attack([toph]); s.show('attack trigger'); s.resolveTop(); s.show('earthbend resolved'); chars(s, libF); who(s); s.note(`attackers: ${JSON.stringify(s.snap?.overlay.combat?.attackers, (_, v) => (typeof v === 'string' && s.t.cards[v] ? s.name(v) : v))}`);
    give(s); s.will(/target/i, obj(s, libF), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.resolveTop(); s.show('Bolt resolved'); zone(s, 'graveyard'); stackNote(s); lower(s, 1); s.settle(); s.show('triggers resolved'); chars(s, libF); players(s);
    if (s.t.step === 'declare_attackers') s.block([]); if (s.t.step !== 'main2') walk(s, 'main2'); s.show('after damage'); lives(s); players(s);
  },
  'R5-146': () => {
    const s = new S('R5-146', [{ battlefield: ['Master of Cruelties', 'Terror of the Peaks', ...n(4, 'Mountain'), ...n(2, 'Swamp')], hand: ['Ancient Copper Dragon'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 9 });
    order(s); noblock(s); deals(s);
    const m = bf(s, 'Master of Cruelties'), t = bf(s, 'Terror of the Peaks'), cd = s.findAny('Ancient Copper Dragon', 0);
    enter(s, 'beginning_of_combat');
    s.note('try: both attack'); declare2(s, [[m, 1], [t, 1]]); s.show('after the try'); who(s);
    s.note('Master alone'); declare2(s, [[m, 1]]); s.replies(); s.show('Master attacks'); who(s); stackNote(s);
    if (s.t.step === 'declare_attackers') s.block([]); s.show('after no block'); who(s); stackNote(s); lives(s); s.settle(); s.show('Master trigger resolved'); lives(s); walk(s, 'main2'); s.show('after combat'); lives(s); players(s);
    s.will(/target/i, obj(s, 'p1'), 0);
    s.put(cd, 0, {}, { pay: [...n(4, 'Mountain'), ...n(2, 'Swamp')] }); s.resolveTop(); s.show('Dragon resolved, Terror trigger'); stackNote(s);
    give(s); s.note('try: Swords on Terror of the Peaks'); s.will(/target/i, obj(s, t), 1); s.will(/life/i, yes(s), 1);
    tried(s, () => s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] })); s.show('after the try'); lives(s); zone(s, 'hand', 1);
    s.rules = s.rules.filter((r) => r.seat !== 1); give(s); s.will(/target/i, obj(s, cd), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); lives(s); s.resolveTop(); s.show('Swords resolved'); lives(s); zone(s, 'exile'); lower(s, 1); s.settle(); s.show('Terror trigger resolved'); players(s);
  },
  'R5-147': () => {
    const s = new S('R5-147', [{ battlefield: ['Lab Bear', ...n(2, 'Forest')], hand: ['Scryb Ranger'] }, { battlefield: ['Lab Dragon', 'Lab Bear', 'Lab Elf'] }, {}], { turn: 4 });
    order(s); deals(s); noblock(s, 2); s.will(/attack .*with which/i, () => [], 1, true);
    const mb = bf(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon', 1), ob = bf(s, 'Lab Bear', 1), el = bf(s, 'Lab Elf', 1), [f1, f2] = perms(s, 'Forest');
    startAt(s, 4, 0, 'end'); goTurn(s, 5, 'main1'); s.setup({ type: 'tap', seat: 0, iids: [mb], tapped: true } as never); s.show("Opp's turn");
    declare2(s, [[dr, 0], [ob, 0], [el, 2]]); s.replies(); s.show('attack'); who(s);
    give(s, 0); const rg = s.findAny('Scryb Ranger', 0);
    s.put(rg, 0, {}, { pay: ['Forest', 'Forest'] }); s.show('Ranger cast'); who(s); resolveStay(s); s.show('Ranger resolved'); who(s);
    s.abilities('Scryb Ranger');
    s.will(/return|Forest/i, obj(s, f1), 0); s.will(/target|untap/i, obj(s, mb), 0);
    give(s, 0); s.use(rg, act(s, rg), 0, { pay: [] }); s.show('Ranger ability on the stack'); hands(s); chars(s, mb); resolveStay(s); s.show('ability resolved'); chars(s, mb); who(s);
    s.note('try: activate again'); s.rules = s.rules.filter((r) => r.seat !== 0); s.will(/return|Forest/i, obj(s, f2), 0); s.will(/target|untap/i, obj(s, mb), 0); tried(s, () => s.use(rg, act(s, rg), 0, { pay: [] })); s.show('after the second try'); hands(s);
    for (const p of s.t.players) lower(s, p.seat);
    s.note('try: Lab Bear blocks Lab Elf'); s.will(/block with which/i, obj(s, mb), 0); s.will(/blocks which/i, word(s, /Elf/), 0);
    s.block([[mb, el]]); s.show('after that try'); who(s);
    if (s.t.step === 'declare_attackers' || s.snap?.pending) { s.note('now the blocks as written'); if (s.snap?.pending) s.act({ kind: 'cancel', seat: s.snap.pending.seat }, 'cancels'); s.rules = s.rules.filter((r) => r.seat !== 0); s.will(/block with which/i, obj(s, rg, mb), 0); s.will(/Scryb Ranger.*block/i, word(s, /Dragon/), 0); s.will(/Lab Bear.*block/i, word(s, /Bear/), 0); s.block([[rg, dr], [mb, ob]]); }
    s.show('blocks'); if (s.t.step !== 'main2') walk(s, 'main2'); s.show('after damage'); lives(s); zone(s, 'graveyard'); zone(s, 'graveyard', 1); chars(s, dr);
  },
  'R5-148': () => {
    const s = new S('R5-148', [{ battlefield: ['Professional Face-Breaker', 'Lab Bear', ...n(3, 'Mountain'), ...n(2, 'Swamp')], hand: ['Smaug, Wicked Worm'], library: ['Lightning Bolt', 'Lab Relic'] }, { battlefield: ['Sol Ring', 'Lab Relic'] }], { turn: 7 });
    order(s); deals(s); noblock(s);
    const fb = bf(s, 'Professional Face-Breaker'), b = bf(s, 'Lab Bear'), bolt = s.t.players[0].zones.library[0];
    s.abilities('Professional Face-Breaker'); s.abilities('Smaug, Wicked Worm');
    s.put('Smaug, Wicked Worm', 0, {}, { pay: [...n(3, 'Mountain'), ...n(2, 'Swamp')] }); s.resolveTop(); s.show('Smaug resolved, enters trigger'); hands(s); s.settle(); s.show('enters trigger resolved'); hands(s); const tr = () => toks(s, 'Treasure'); const desc = () => s.note(`Treasures: ${tr().map((i) => `${i}${s.t.cards[i].tapped ? ' tapped' : ' untapped'}`).join(', ')}`); desc(); const first = [...tr()];
    s.attack([fb, b]); s.block([]); if (s.t.step !== 'combat_damage') walk(s, 'combat_damage'); s.show('damage, trigger'); stackNote(s); s.settle(); s.show('trigger resolved'); lives(s); desc();
    walk(s, 'main2'); who(s);
    s.note('try: tap a tapped Treasure for mana'); tried(s, () => mana(s, first[0], 'R')); floating(s); desc();
    s.will(/sacrifice/i, obj(s, first[0]), 0);
    s.use(fb, act(s, fb), 0, { pay: [] }); s.show('Face-Breaker activated'); desc(); s.resolveTop(); s.show('resolved'); zone(s, 'exile'); desc();
    s.will(/target/i, obj(s, 'p1'), 0);
    s.put(bolt, 0, {}, { from: 'exile', pay: ['Treasure:R'] }); s.show('Bolt cast from exile'); stackNote(s); s.resolveTop(); s.show('top resolved'); hands(s); lives(s); stackNote(s); s.resolveTop(); s.show('next resolved'); lives(s); desc();
  },
  'R5-149': () => {
    const s = new S('R5-149', [{ battlefield: ['Elemental Bond', ...n(9, 'Forest')], hand: ["Smuggler's Surprise"], library: ['Michelangelo, Improviser', 'Lab Dragon', 'Island', 'Sol Ring', 'Lab Bear', 'Lab Elf'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }], { turn: 8 });
    order(s); deals(s);
    const mi = s.t.players[0].zones.library[0], dr = s.t.players[0].zones.library[1];
    startAt(s, 8, 0, 'end'); goTurn(s, 9, 'end'); who(s); s.settle(); hands(s);
    s.abilities("Smuggler's Surprise");
    give(s, 0); who(s);
    s.will(/./, (q: any) => { s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify(q.options ?? (q.among ?? q.cards ?? []).map((i: string) => s.label(i)))} ${q.min ?? ''}-${q.max ?? ''}; graveyard now ${s.t.players[0].zones.graveyard.map((i) => s.name(i)).join(', ')}; hand now ${s.t.players[0].zones.hand.map((i) => s.name(i)).join(', ')}`); if (q.kind === 'may') return true; if (q.kind === 'order_items') return q.items.map((i: any) => i.id); const among = q.among ?? q.cards ?? []; const got = [mi, dr].filter((i) => among.includes(i)); return q.kind === 'dig' ? { top: got, away: among.filter((i: string) => !got.includes(i)) } : got; }, 0, true);
    s.note(`cost: ${JSON.stringify(s.cost(s.findAny("Smuggler's Surprise", 0), 0, {}))} (before the modes are chosen)`);
    hold(s, 1); s.note('(extra probe of the total: try all three modes with only eight Forests)'); tried(s, () => s.put("Smuggler's Surprise", 0, {}, { pay: n(8, 'Forest'), modes: [0, 1, 2] })); s.put("Smuggler's Surprise", 0, {}, { pay: n(9, 'Forest'), modes: [0, 1, 2] }); s.show('Surprise cast'); who(s); resolveStay(s); s.show('Surprise resolved'); stackNote(s); zone(s, 'graveyard'); hands(s); chars(s, mi); chars(s, dr);
    give(s, 1); s.note('try: Bolt on Michelangelo'); s.will(/target/i, obj(s, mi), 1); tried(s, () => s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] })); s.rules = s.rules.filter((r) => r.seat !== 1); give(s, 1); s.note('try: Bolt on Lab Dragon'); s.will(/target/i, obj(s, dr), 1); tried(s, () => s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] })); s.show('after the tries'); zone(s, 'hand', 1); lower(s, 1); s.settle(); s.show('triggers resolved'); hands(s);
  },
  'R5-150': () => {
    const s = new S('R5-150', [{ battlefield: ['Lightning Greaves', 'Lab Bear', ...n(3, 'Swamp')], hand: ['Valki, God of Lies'] }, { hand: ['Llanowar Elves', 'Island'] }, { battlefield: ['Mountain'], hand: ['Sol Ring', 'Lightning Bolt'] }], { turn: 5 });
    order(s); deals(s);
    const gr = bf(s, 'Lightning Greaves'), b = bf(s, 'Lab Bear'), vk = s.findAny('Valki, God of Lies', 0), elv = s.findAny('Llanowar Elves', 1);
    s.abilities('Lightning Greaves'); s.abilities('Valki, God of Lies // Tibalt, Cosmic Impostor');
    s.put(vk, 0, {}, { pay: ['Swamp', 'Swamp'] }); s.resolveTop(); s.show('Valki resolved, trigger'); stackNote(s);
    s.note('try: equip Greaves to Valki now'); s.will(/target/i, obj(s, vk), 0); tried(s, () => s.use(gr, act(s, gr), 0, { pay: [] })); s.show('after the try'); stackNote(s);
    s.rules = s.rules.filter((r) => r.seat !== 0);
    s.will(/./, (q: any) => { s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify(q.options ?? (q.among ?? q.cards ?? []).map((i: string) => s.label(i)))} ${q.min ?? ''}-${q.max ?? ''}`); if (q.kind === 'may') return true; const among = q.among ?? q.cards ?? []; return among.includes(elv) ? [elv] : []; }, 0);
    s.settle(); s.show('trigger resolved'); zone(s, 'exile', 1); zone(s, 'hand', 1); zone(s, 'hand', 2);
    s.will(/target/i, obj(s, vk), 0);
    s.use(gr, act(s, gr), 0, { pay: [] }); s.resolveTop(); s.show('equipped'); chars(s, vk);
    s.will(/./, (q: any) => { s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify(q.options ?? (q.among ?? q.cards ?? []).map((i: string) => s.label(i)))}`); const among = q.among ?? q.cards ?? []; return among.includes(elv) ? [elv] : q.kind === 'number' ? 1 : true; }, 0);
    s.use(vk, act(s, vk), 0, { x: 1, pay: ['Swamp'] }); s.show('X=1 activated'); s.resolveTop(); s.show('resolved'); s.note('(if no question is above, the engine put none: only one card was there to choose)'); s.rules = s.rules.filter((r) => r.used || String(r.when) !== String(/./)); chars(s, vk); s.note(`Valki card: copyOf ${s.t.cards[vk].copyOf}, types ${JSON.stringify(s.chars(vk))}`); s.abilities(vk);
    mana(s, vk, 'G'); floating(s); s.show('after tapping for G'); chars(s, vk);
    s.will(/target/i, obj(s, b), 0);
    s.use(gr, act(s, gr), 0, { pay: [] }); s.resolveTop(); s.show('Greaves on Lab Bear'); chars(s, vk); chars(s, b);
    give(s, 2); s.will(/target/i, obj(s, vk), 2);
    s.put('Lightning Bolt', 2, {}, { pay: ['Mountain'] }); s.show('Cara casts Bolt'); stackNote(s); s.resolveTop(); s.show('Bolt resolved'); stackNote(s); zone(s, 'graveyard'); zone(s, 'exile', 1); zone(s, 'hand', 1); zone(s, 'battlefield', 1); s.note(`the former Valki is now called ${s.name(vk)}, in ${s.zoneOf(vk)}`);
  },
  'R5-151': () => {
    const s = new S('R5-151', [{ battlefield: ['Tree of Redemption', 'Lab Relic', ...n(3, 'Forest'), 'Island'] }, { battlefield: ['Lab Bear', ...n(7, 'Island')], hand: ['Cyclonic Rift'] }], { turn: 8 });
    order(s); deals(s); s.will(/attack .*with which/i, () => [], undefined, true); noblock(s, 0); noblock(s, 1);
    const tr = bf(s, 'Tree of Redemption');
    s.setup({ type: 'life', seat: 0, delta: -36 } as never);
    s.abilities('Tree of Redemption'); s.abilities('Cyclonic Rift', 1);
    s.use(tr, act(s, tr), 0, { pay: [] }); s.resolveTop(); s.show('first activation'); chars(s, tr); lives(s);
    walk(s, 'end'); walk(s, 'upkeep'); who(s); walk(s, 'main1'); who(s); hands(s); walk(s, 'end'); walk(s, 'upkeep'); who(s); s.show('your upkeep'); chars(s, tr); s.note(`Tree tapped ${s.t.cards[tr].tapped}`);
    s.use(tr, act(s, tr), 0, { pay: [] }); s.show('second activation on the stack'); give(s, 1);
    const rift = s.findAny('Cyclonic Rift', 1); alts(s, rift, 1); s.note(`cost overloaded: ${JSON.stringify(s.cost(rift, 1, { alt: 'overload' }))}`);
    s.put(rift, 1, { alt: 'overload' }, { pay: n(7, 'Island') }); s.show('Rift cast'); s.resolveTop(); s.show('Rift resolved'); zone(s, 'hand'); lower(s, 1); stackNote(s); s.settle(); s.show('Tree ability resolved'); lives(s); zone(s, 'hand');
    goMain(s); hands(s);
    s.put('Tree of Redemption', 0, {}, { pay: [...n(3, 'Forest'), 'Island'] }); s.resolveTop(); s.show('Tree recast'); const t2 = bf(s, 'Tree of Redemption'); if (t2) chars(s, t2);
    s.note('try: activate it'); tried(s, () => s.use(t2, act(s, t2), 0, { pay: [] })); s.show('after the try'); lives(s); stackNote(s);
  },
  'R5-152': () => {
    const s = new S('R5-152', [{ battlefield: ['Kessig Wolf Run', ...n(4, 'Mountain'), ...n(5, 'Forest')], hand: ['Deathmist Raptor'], library: n(3, 'Lab Relic') }, { battlefield: ['Lab Dragon', 'Mountain'], hand: ['Lightning Bolt'] }, {}, {}], { turn: 6 });
    order(s); deals(s); for (const k of [2, 3]) noblock(s, k); s.will(/attack .*with which/i, () => [], 1, true); s.will(/attack .*with which/i, () => [], 2, true); s.will(/attack .*with which/i, () => [], 3, true); s.will(/discard/i, (q: any) => q.among.slice(0, q.min), undefined, true);
    const rp = s.findAny('Deathmist Raptor', 0), wr = bf(s, 'Kessig Wolf Run'), dr = bf(s, 'Lab Dragon', 1);
    s.note('setup by real play: the Raptor is cast face down on your turn 6, and the turns pass round to turn 10');
    s.put(rp, 0, { faceDown: 'megamorph' }, { pay: n(3, 'Forest') }); s.resolveTop(); s.show('face-down on turn 6');
    toTurn(s, 10); who(s); s.show('turn 10'); chars(s, rp);
    s.will(/attack .*with which/i, obj(s, rp), 0);
    enter(s, 'beginning_of_combat'); declare2(s, [[rp, 1]]); s.replies(); s.show('attack'); who(s);
    s.will(/block with which/i, obj(s, dr), 1);
    s.block([['Lab Dragon', rp]]); s.show('blocked'); who(s); chars(s, rp);
    s.abilities('Kessig Wolf Run'); give(s, 0);
    s.will(/target/i, obj(s, rp), 0);
    s.use(wr, act(s, wr), 0, { x: 2, pay: [...n(3, 'Mountain'), 'Forest'] }); s.show('Wolf Run on the stack'); give(s, 1);
    s.will(/target/i, obj(s, rp), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); stackNote(s); give(s, 0); who(s);
    s.act({ kind: 'turn_face_up', seat: 0, iid: rp, pay: { sources: s.sources(['Mountain', ...n(4, 'Forest')], 0) } as never }, 'turns the creature face up'); s.replies(); s.show('face up'); who(s); stackNote(s); chars(s, rp); zone(s, 'graveyard');
    s.will(/damage|assign/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" options ${JSON.stringify(q.options ?? '')} parts ${q.parts?.map((p: any) => p.label).join(' | ')} total ${q.total} preset ${q.preset?.join('/')}`); if (q.kind === 'divide') return q.parts.map((p: any) => (/Dragon/.test(p.label) ? 1 : q.total - 1)); const k = q.options.findIndex((o: string) => /assign|choose|split|myself|yourself/i.test(o)); return Math.max(0, k); }, 0, true);
    s.rules = s.rules.filter((r) => r.say !== 'Deal combat damage');
    resolveStay(s); s.show('Bolt resolved'); chars(s, rp); resolveStay(s); s.show('Wolf Run resolved'); chars(s, rp); for (const p of s.t.players) lower(s, p.seat);
    walk(s, 'main2'); s.show('after damage'); lives(s); zone(s, 'graveyard'); zone(s, 'graveyard', 1); stackNote(s); s.settle(); zone(s, 'graveyard'); s.note(`Raptor in ${s.zoneOf(rp)}`);
  },
  'R5-153': () => {
    const s = new S('R5-153', [{ battlefield: [...n(6, 'Mountain'), ...n(2, 'Island'), ...n(2, 'Swamp')], command: ['Goro-Goro and Satoru'], hand: ['Great Train Heist', 'Fierce Guardianship'] }, { battlefield: n(2, 'Island'), hand: ['Counterspell'] }], { turn: 8 });
    order(s); deals(s); noblock(s);
    const g = s.findAny('Goro-Goro and Satoru', 0, 'command');
    s.abilities('Goro-Goro and Satoru'); s.abilities('Great Train Heist');
    s.put(g, 0, {}, { from: 'command', pay: ['Island', 'Swamp', 'Mountain'] }); s.resolveTop(); s.show('Goro-Goro resolved');
    s.use(g, act(s, g), 0, { pay: ['Mountain', 'Mountain'] }); s.resolveTop(); s.show('ability resolved'); chars(s, g);
    s.attack([g]); s.block([]); s.show('declare blockers'); who(s);
    s.will(/target/i, obj(s, 'p1'), 0);
    const h = s.findAny('Great Train Heist', 0);
    give(s, 0);
    hold(s, 1);
    s.note('(extra probe of the total: the first and third modes with only four lands)'); tried(s, () => s.put(h, 0, {}, { pay: [...n(2, 'Mountain'), 'Island', 'Swamp'], modes: [0, 2] })); s.rules = s.rules.filter((r) => r.used || !(r.seat === 0 && String(r.when) === String(/target/i))); give(s, 0);
    s.put(h, 0, {}, { pay: [...n(3, 'Mountain'), 'Island', 'Swamp'], modes: [0, 2] }); if (s.rules.some((r) => !r.used && r.seat === 0 && String(r.when) === String(/target/i))) { s.note('(no target question was put for the Heist: there is only one opponent)'); s.rules = s.rules.filter((r) => r.used || !(r.seat === 0 && String(r.when) === String(/target/i))); } s.show('Heist cast'); stackNote(s); give(s, 1);
    s.will(/target/i, (q: any) => obj(s, q.among.find((i: string) => s.label(i) === 'Great Train Heist'))(q), 1);
    s.put('Counterspell', 1, {}, { pay: n(2, 'Island') }); s.show('Counterspell cast'); give(s, 0);
    const fg = s.findAny('Fierce Guardianship', 0); const al = alts(s, fg); s.note(`printed cost now: ${JSON.stringify(s.cost(fg, 0, {}))}`);
    s.will(/target/i, (q: any) => obj(s, q.among.find((i: string) => s.label(i) === 'Counterspell'))(q), 0);
    s.put(fg, 0, al.length ? { alt: al[0].alt, altCost: al[0].mana } : { free: true }, { pay: [] }); s.show('Guardianship cast'); stackNote(s); resolveStay(s); s.show('Guardianship resolved'); resolveStay(s); stackNote(s); s.settle(); s.show('stack empty'); zone(s, 'graveyard'); zone(s, 'graveyard', 1); chars(s, g); who(s); s.note(`attackers: ${JSON.stringify(s.snap?.overlay.combat?.attackers, (_, v) => (typeof v === 'string' && s.t.cards[v] ? s.name(v) : v))}`);
    for (const p of s.t.players) lower(s, p.seat);
    const sum = () => { s.note(`Dragon Spirits: ${s.t.players[0].zones.battlefield.filter((i) => /Spirit/.test(s.name(i))).length}; Treasures: ${toks(s, 'Treasure').map((i) => (s.t.cards[i].tapped ? 'tapped' : 'untapped')).join(', ')}`); players(s); };
    walk(s, 'combat_damage'); s.show('first damage, triggers'); stackNote(s); lives(s); s.settle(); s.show('triggers resolved'); sum(); for (const i of s.t.players[0].zones.battlefield.filter((x) => /Spirit/.test(s.name(x)))) chars(s, i);
    s.note('the step the game is in once the two triggers have resolved (the log lines above show how it got there):'); who(s); const sp = s.t.players[0].zones.battlefield.find((i) => /Spirit/.test(s.name(i)))!; chars(s, g);
    s.note('try: attack with Goro-Goro and the Dragon Spirit'); declare2(s, [[g, 1], [sp, 1]]); s.show('after the try'); who(s);
    declare2(s, [[g, 1]]); s.replies(); s.show('second attack'); who(s);
    if (s.t.step === 'declare_attackers') s.block([]); if (s.t.step !== 'combat_damage') walk(s, 'combat_damage'); stackNote(s); s.settle(); s.show('second damage, triggers resolved'); lives(s); sum();
  },
  'R5-154': () => {
    const s = new S('R5-154', [{ battlefield: ['Evie Frye', 'Scrounging Skyray', ...n(2, 'Island')], hand: ['Swan Song', 'Lab Bear'], library: ['Island'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }], { turn: 5 });
    order(s, /Evie/i, /Skyray/i); deals(s);
    const ev = bf(s, 'Evie Frye'), sk = bf(s, 'Scrounging Skyray'), lb = s.findAny('Lab Bear', 0), sw = s.findAny('Swan Song', 0);
    s.abilities('Evie Frye'); s.abilities('Scrounging Skyray');
    s.will(/discard/i, obj(s, lb), 0); s.will(/target/i, (q: any) => obj(s, sk)(q), 0);
    s.use(ev, act(s, ev), 0, { pay: ['Island'] }); s.show('Evie activated'); stackNote(s);
    s.note(`Evie asked for no target so far unless a question is above`);
    s.note('try: Swan Song on the ability'); const had = [...s.rules]; tried(s, () => s.put(sw, 0, {}, { pay: ['Island'] })); s.show('after the try'); hands(s);
    s.rules = had.filter((r) => !r.used || r.always);
    s.resolveTop(); s.show('Evie ability resolved'); hands(s); stackNote(s); who(s); s.replies(); stackNote(s);
    give(s, 1); s.will(/target/i, obj(s, sk), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); stackNote(s); give(s, 0);
    s.will(/target/i, (q: any) => obj(s, q.among.find((i: string) => s.label(i) === 'Lightning Bolt'))(q), 0);
    s.put(sw, 0, {}, { pay: ['Island'] }); s.show('Swan Song cast'); stackNote(s); for (const p of s.t.players) lower(s, p.seat); s.settle(); s.show('stack empty'); zone(s, 'graveyard'); zone(s, 'graveyard', 1); chars(s, sk); for (const i of s.t.players[1].zones.battlefield) chars(s, i);
    const bird = () => s.t.players[1].zones.battlefield.find((i) => /Bird/.test(s.name(i)))!;
    enter(s, 'beginning_of_combat'); s.will(/attack .*with which/i, obj(s, sk), 0); hold(s, 1); declare2(s, [[sk, 1]]); s.replies(); if (s.t.step === 'beginning_of_combat') { s.pass(); s.replies(); } s.show('attack'); who(s);
    s.note('try: the Bird blocks Skyray'); const bd = bird(); s.will(/block with which/i, obj(s, bd), 1); s.will(/block/i, () => [], 1, true);
    s.block([[bd, sk]]); s.show('after the try'); s.note(`Bird blocking: ${s.chars(bd)?.blocking}`); if (s.t.step === 'declare_attackers') walk(s, 'combat_damage'); if (s.t.step !== 'main2') walk(s, 'main2'); s.show('after damage'); lives(s); chars(s, sk); chars(s, bd);
  },
  'R5-155': () => {
    const s = new S('R5-155', [{ battlefield: [...n(4, 'Mountain'), ...n(3, 'Forest')], hand: ['Etali, Primal Conqueror'], library: ['Forest', 'Sundering Growth'] }, { battlefield: ['Lab Relic'], library: ['Island', 'Sol Ring'] }], { turn: 9 });
    order(s); deals(s);
    s.setup({ type: 'token_create', seat: 0, def: tokDef('Beast', 'Beast', '3', '3', ['G']), count: 1 } as never);
    const bt = bf(s, 'Beast'), rel = bf(s, 'Lab Relic', 1), sol = s.t.players[1].zones.library[1], sg = s.t.players[0].zones.library[1];
    s.setup({ type: 'tap', seat: 0, iids: [bt], tapped: true } as never); s.setup({ type: 'counter', seat: 0, iid: bt, kind: '+1/+1', delta: 1 } as never); chars(s, bt);
    s.note(`top of your library ${s.t.players[0].zones.library.slice(0, 2).map((i) => s.name(i)).join(', ')}; Opp's ${s.t.players[1].zones.library.slice(0, 2).map((i) => s.name(i)).join(', ')}`);
    s.put('Etali, Primal Conqueror', 0, {}, { pay: [...n(4, 'Mountain'), ...n(3, 'Forest')] }); s.resolveTop(); s.show('Etali resolved, trigger'); stackNote(s);
    let casts = 0;
    s.will(/./, (q: any) => { const among = q.among ?? q.cards ?? []; s.note(`question to ${s.t.players[s.snap!.pending!.seat].name}: ${q.kind} "${q.text}" offers ${JSON.stringify(q.options ?? among.map((i: string) => s.label(i)))} ${q.min ?? ''}-${q.max ?? ''}; stack ${(s.snap?.stack.items ?? []).map((i: any) => i.source.name).join(' | ')}; exile you [${s.t.players[0].zones.exile.map((i) => s.name(i))}] Opp [${s.t.players[1].zones.exile.map((i) => s.name(i))}]`);
      if (/target/i.test(q.text)) { if (casts === 0 || among.includes(rel)) { casts++; s.note(`is Sol Ring among the targets offered? ${among.includes(sol)}; submitting Sol Ring first`); const before = s.snap!.pending!.seat; s.act({ kind: 'answer', seat: before, answer: [sol] }, 'answers: Sol Ring (the try)'); return [rel]; } return [rel]; }
      if (q.options) { const k = q.options.findIndex((o: string) => /Sundering/.test(o)); const j = q.options.findIndex((o: string) => /Sol Ring/.test(o)); const c = q.options.findIndex((o: string) => /^cast|yes/i.test(o)); return k >= 0 ? k : j >= 0 ? j : Math.max(0, c); }
      if (q.kind === 'may') return true;
      if (/populate|copy/i.test(q.text) && among.includes(bt)) return [bt];
      if (among.includes(sg) && among.includes(sol) && /cast/i.test(q.text)) return [sg, sol]; if (among.includes(sg)) return [sg]; if (among.includes(sol)) return [sol]; return among.slice(0, Math.max(1, q.min)); }, 0, true);
    s.resolveTop(); s.show('Etali trigger resolved'); stackNote(s); zone(s, 'exile'); zone(s, 'exile', 1);
    s.settle(); s.show('stack empty'); zone(s, 'exile'); zone(s, 'exile', 1); zone(s, 'graveyard'); zone(s, 'graveyard', 1); for (const i of s.t.players[0].zones.battlefield.filter((x) => !/Mountain|Forest/.test(s.name(x)))) chars(s, i); s.note(`Sol Ring controller ${s.t.players[s.t.cards[sol].controller].name}, owner ${s.t.players[s.t.cards[sol].owner]?.name}, in ${s.zoneOf(sol)}`);
  },
  'R5-156': () => {
    const s = new S('R5-156', [{ battlefield: ['Lab Bear', ...n(4, 'Forest')], hand: ['Collective Resistance'] }, { battlefield: ['Sol Ring', 'Lab Shrine', 'Mountain', 'Plains'], hand: ['Lightning Bolt', 'Swords to Plowshares'] }], { turn: 6 });
    order(s); deals(s);
    const b = bf(s, 'Lab Bear'), sol = bf(s, 'Sol Ring', 1), sh = bf(s, 'Lab Shrine', 1), cr = s.findAny('Collective Resistance', 0);
    s.abilities('Collective Resistance');
    give(s, 1); s.will(/target/i, obj(s, b), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); give(s, 0);
    s.will(/target/i, (q: any) => obj(s, [sol, sh, b].find((i) => q.among.includes(i) && !(s as any).aimed?.has(i)) ?? q.among[0])(q), 0, true);
    (s as any).aimed = new Set<string>();
    s.rules = s.rules.filter((r) => !(r.seat === 0 && String(r.when) === String(/target/i)));
    s.will(/target/i, (q: any) => { const i = q.among.includes(sol) && !(s as any).aimed.has(sol) ? sol : q.among.includes(sh) && !(s as any).aimed.has(sh) ? sh : b; (s as any).aimed.add(i); return obj(s, i)(q); }, 0, true);
    s.note('(extra probe of the total: all three modes with only three Forests)'); tried(s, () => s.put(cr, 0, {}, { pay: n(3, 'Forest'), modes: [0, 1, 2] })); (s as any).aimed = new Set<string>(); s.put(cr, 0, {}, { pay: n(4, 'Forest'), modes: [0, 1, 2] }); s.show('Resistance cast'); stackNote(s); s.note(`mana value on the card's definition: ${s.t.defs[s.t.cards[cr].defId].manaValue}; mana spent on the spell: ${(s.snap?.stack.items.at(-1) as any)?.cast?.manaSpent}`); s.note(`stack item: ${JSON.stringify(s.snap?.stack.items.at(-1), (k, v) => (['text', 'effects', 'abilities'].includes(k) ? undefined : v))}`);
    resolveStay(s); s.show('Resistance resolved'); chars(s, b); zone(s, 'graveyard', 1); stackNote(s);
    give(s, 1); s.note('try: Swords on Lab Bear'); s.rules = s.rules.filter((r) => r.seat !== 1); s.will(/target/i, obj(s, b), 1); tried(s, () => s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] })); s.show('after the try'); zone(s, 'hand', 1);
    for (const p of s.t.players) lower(s, p.seat); s.settle(); s.show('stack empty'); chars(s, b); zone(s, 'graveyard', 1); zone(s, 'graveyard'); lives(s);
  },
  'R5-157': () => {
    const s = new S('R5-157', [{ battlefield: ["Caretaker's Talent", 'Kher Keep', ...n(4, 'Mountain'), ...n(6, 'Plains')], command: ['Lagomos, Hand of Hatred'], hand: ['Flawless Maneuver'], library: ['Lab Bear', 'Lab Elf', 'Lab Relic'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }, {}], { turn: 8 });
    order(s); deals(s);
    const ct = bf(s, "Caretaker's Talent"), kk = bf(s, 'Kher Keep'), fm = s.findAny('Flawless Maneuver', 0);
    s.abilities("Caretaker's Talent"); s.abilities('Kher Keep');
    s.use(kk, act(s, kk), 0, { pay: ['Mountain', 'Mountain'] }); s.resolveTop(); s.show('Keep resolved'); stackNote(s); s.settle(); s.show('Talent trigger resolved'); hands(s);
    const kob = () => s.t.players[0].zones.battlefield.filter((i) => /Kobold/.test(s.name(i)) && i !== kk);
    const k1 = kob()[0]; chars(s, k1);
    s.will(/target/i, obj(s, k1), 0);
    s.use(ct, idx(s, ct, (a) => a.kind === 'activated'), 0, { pay: ['Plains'] }); s.resolveTop(); s.show('level 2'); stackNote(s); s.settle(); s.show('level 2 trigger resolved'); hands(s); for (const i of kob()) { chars(s, i); s.note(`card name ${s.name(i)}, types/colors of its def ${JSON.stringify([s.t.defs[s.t.cards[i].defId].typeLine, s.t.defs[s.t.cards[i].defId].colors])}`); }
    const k2 = kob().find((i) => i !== k1)!;
    const lv3 = s.behaviourOf(s.t.cards[ct].defId)!.faces[0].abilities.map((a: any, i: number) => [a, i]).filter(([a]: any) => a.kind === 'activated')[1][1] as number;
    s.use(ct, lv3, 0, { pay: [...n(2, 'Mountain'), ...n(2, 'Plains')] }); s.show('level 3 on the stack'); give(s, 1);
    s.will(/target/i, obj(s, k2), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); give(s, 0);
    alts(s, fm); s.note(`Maneuver cost: ${JSON.stringify(s.cost(fm, 0, {}))}`);
    s.put(fm, 0, {}, { pay: n(3, 'Plains') }); s.show('Maneuver cast'); stackNote(s); resolveStay(s); s.show('Maneuver resolved'); resolveStay(s); s.show('Bolt resolved'); for (const i of kob()) chars(s, i); resolveStay(s); s.show('level 3 resolved'); for (const i of kob()) chars(s, i);
    for (const p of s.t.players) lower(s, p.seat);
    walk(s, 'end'); who(s); for (const i of kob()) chars(s, i);
    s.act({ kind: 'advance', seat: 0, until: 'next_turn' }, 'the turn goes on through cleanup'); s.replies(); who(s); s.show('after cleanup'); for (const i of kob()) chars(s, i);
  },
  'R5-158': () => {
    const s = new S('R5-158', [{ battlefield: ['Linvala, Shield of Sea Gate', 'Enduring Curiosity', 'Lab Bear'], library: ['Lab Elf', 'Lab Relic', 'Lab Shrine'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 8 });
    order(s); deals(s); for (const k of [1, 2, 3]) noblock(s, k);
    const li = bf(s, 'Linvala, Shield of Sea Gate'), ec = bf(s, 'Enduring Curiosity'), b = bf(s, 'Lab Bear');
    s.abilities('Linvala, Shield of Sea Gate'); s.abilities('Enduring Curiosity');
    give(s, 1); s.will(/target/i, obj(s, ec), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.resolveTop(); s.show('Bolt resolved'); stackNote(s); lower(s, 1); s.settle(); s.show('return trigger resolved'); chars(s, ec); s.note(`Curiosity in ${s.zoneOf(ec)}`);
    give(s, 2); s.note('try: Cara bolts Curiosity'); s.will(/target/i, obj(s, ec), 2); tried(s, () => s.put('Lightning Bolt', 2, {}, { pay: ['Mountain'] })); s.show('after the try'); zone(s, 'hand', 2); s.rules = s.rules.filter((r) => r.seat !== 2); lower(s, 2); who(s);
    enter(s, 'beginning_of_combat'); s.show('beginning of combat'); stackNote(s);
    declare2(s, [[li, 2]]); s.replies(); s.show('Linvala attacks Cara'); if (s.t.step === 'declare_attackers') s.block([]); if (s.t.step !== 'combat_damage') walk(s, 'combat_damage'); s.show('damage, trigger'); stackNote(s); lives(s);
    give(s, 3); s.will(/target/i, obj(s, li), 3);
    s.put('Swords to Plowshares', 3, {}, { pay: ['Plains'] }); s.show('Swords cast'); stackNote(s); give(s, 0);
    s.will(/hexproof|indestructible|choose|gain/i, (q: any) => { s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify(q.options)}`); return Math.max(0, q.options.findIndex((o: string) => /hexproof/i.test(o))); }, 0);
    s.use(li, idx(s, li, (a) => a.kind === 'activated'), 0, { pay: [] }); s.show('Linvala sacrificed'); stackNote(s); zone(s, 'graveyard');
    resolveStay(s); s.show('Linvala ability resolved'); chars(s, b); chars(s, ec); stackNote(s); for (const p of s.t.players) lower(s, p.seat); s.settle(); s.show('stack empty'); lives(s); zone(s, 'exile'); zone(s, 'graveyard'); zone(s, 'graveyard', 3); hands(s); chars(s, b); chars(s, ec);
  },
  'R5-159': () => {
    const s = new S('R5-159', [{ battlefield: [...n(2, 'Swamp'), ...n(2, 'Mountain')], hand: ['Raucous Theater', 'Fell the Profane // Fell Mire'], library: ['Lab Bear'] }, { battlefield: ['Lab Dragon'] }], { turn: 6 });
    order(s); deals(s);
    const th = s.findAny('Raucous Theater', 0), fp = s.findAny('Fell the Profane // Fell Mire', 0), dr = bf(s, 'Lab Dragon', 1);
    s.land(th); s.show('Theater played'); stackNote(s); who(s); chars(s, th);
    s.note('try: tap the Theater for {B}'); tried(s, () => mana(s, th, 'B')); floating(s);
    s.note('try: play the card as Fell Mire'); tried(s, () => { s.act({ kind: 'play_land', seat: 0, iid: fp, face: 1 }, 'plays Fell Mire (back face)'); }); s.note(`card in ${s.zoneOf(fp)}`);
    s.note(`cost: ${JSON.stringify(s.cost(fp, 0, {}))}`);
    s.will(/target/i, obj(s, dr), 0);
    s.will(/surveil/i, (q: any) => { s.note(`question to ${s.t.players[s.snap!.pending!.seat].name}: ${q.kind} "${q.text}" shows ${(q.cards ?? []).map((i: string) => s.name(i)).join(', ')} ${JSON.stringify(q.options ?? '')}; graveyard now ${s.t.players[0].zones.graveyard.map((i) => s.name(i))}; Opp's board ${s.t.players[1].zones.battlefield.map((i) => s.name(i))}`); return q.kind === 'order_library' ? { top: [], away: q.cards } : true; }, 0);
    s.put(fp, 0, {}, { pay: [...n(2, 'Swamp'), ...n(2, 'Mountain')] }); s.show('Fell the Profane cast'); stackNote(s);
    s.resolveTop(); s.show('top resolved'); stackNote(s); s.settle(); s.show('stack empty'); zone(s, 'graveyard'); zone(s, 'graveyard', 1); s.note(`Opp can see your graveyard's Lab Bear: ${canSee(s.t, s.t.players[0].zones.graveyard.find((i) => s.name(i) === 'Lab Bear') ?? '', 1)}`);
  },
  'R5-160': () => {
    const s = new S('R5-160', [{ battlefield: n(3, 'Plains'), hand: ['Cathar Commando'] }, { battlefield: ['Lab Bear', 'Lab Shrine', 'Plains'], hand: ['Swords to Plowshares'] }], { turn: 5 });
    order(s); deals(s);
    const b = bf(s, 'Lab Bear', 1), sh = bf(s, 'Lab Shrine', 1), cc = s.findAny('Cathar Commando', 0);
    startAt(s, 5, 0, 'end'); goTurn(s, 6, 'main1'); s.settle(); s.show("Opp's turn");
    declare2(s, [[b, 0]]); s.replies(); s.show('attack'); who(s);
    s.abilities('Cathar Commando');
    give(s, 0); s.put(cc, 0, {}, { pay: n(2, 'Plains') }); s.show('Commando cast'); resolveStay(s); s.show('resolved'); chars(s, cc);
    for (const p of s.t.players) lower(s, p.seat);
    s.will(/block with which/i, obj(s, cc), 0); s.block([[cc, b]]); s.show('blocked'); who(s);
    give(s, 1); s.will(/target/i, obj(s, cc), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); give(s, 0);
    s.will(/target/i, obj(s, sh), 0);
    s.use(cc, act(s, cc), 0, { pay: ['Plains'] }); s.show('Commando ability'); stackNote(s); zone(s, 'graveyard'); resolveStay(s); s.show('ability resolved'); zone(s, 'graveyard', 1); resolveStay(s); s.show('Swords'); lives(s); zone(s, 'graveyard'); zone(s, 'exile'); zone(s, 'graveyard', 1);
    for (const p of s.t.players) lower(s, p.seat); walk(s, 'main2'); s.show('after damage'); lives(s); chars(s, b);
  },
  'R5-161': () => {
    const s = new S('R5-161', [{ battlefield: ['Solemn Simulacrum', 'Lab Bear', ...n(4, 'Mountain')], hand: ['Embercleave'] }, { battlefield: n(3, 'Swamp'), hand: ['Fatal Push', 'Baleful Mastery'] }], { turn: 7 });
    order(s); deals(s); noblock(s);
    const so = bf(s, 'Solemn Simulacrum'), b = bf(s, 'Lab Bear'), em = s.findAny('Embercleave', 0);
    s.abilities('Embercleave'); s.abilities('Baleful Mastery', 1); s.abilities('Solemn Simulacrum');
    s.attack([so, b]); s.block([]); s.show('declare blockers'); who(s); give(s, 0);
    s.note(`Embercleave cost: ${JSON.stringify(s.cost(em, 0, {}))}`);
    s.will(/target/i, obj(s, so), 0);
    s.put(em, 0, {}, { pay: n(4, 'Mountain') }); s.show('Embercleave cast'); hold(s, 1); resolveStay(s); s.show('Embercleave resolved, trigger'); stackNote(s); give(s, 1);
    s.will(/target/i, obj(s, so), 1);
    s.put('Fatal Push', 1, {}, { pay: ['Swamp'] }); s.show('Push cast'); resolveStay(s); s.show('Push resolved'); chars(s, so); zone(s, 'graveyard', 1); stackNote(s); hands(s); give(s, 1);
    const bm = s.findAny('Baleful Mastery', 1); const al = alts(s, bm, 1);
    s.will(/target/i, obj(s, so), 1); s.will(/opponent/i, obj(s, 'p0'), 1);
    s.put(bm, 1, al.length ? { alt: al[0].alt, altCost: al[0].mana } : {}, { pay: n(2, 'Swamp') }); s.show('Mastery cast'); resolveStay(s); s.show('Mastery resolved'); zone(s, 'exile'); hands(s); stackNote(s);
    resolveStay(s); s.show('Embercleave trigger'); hands(s); chars(s, em); s.note(`Embercleave attached to ${s.t.cards[em].attachedTo ? s.name(s.t.cards[em].attachedTo!) : 'nothing'}`);
    for (const p of s.t.players) lower(s, p.seat); walk(s, 'main2'); s.show('after damage'); lives(s); hands(s);
  },
  'R5-162': () => {
    const s = new S('R5-162', [{ battlefield: ['Forest', ...n(4, 'Island')], command: ['Lagomos, Hand of Hatred'], hand: ['Pond Prophet', 'Fierce Guardianship'], library: ['Lab Elf', 'Lab Relic'] }, { battlefield: [...n(3, 'Island'), 'Mountain'], hand: ['Lightning Bolt', 'Fierce Guardianship'] }], { turn: 6 });
    order(s); deals(s);
    const pp = s.findAny('Pond Prophet', 0), my = s.findAny('Fierce Guardianship', 0), his = s.findAny('Fierce Guardianship', 1);
    hold(s, 1);
    s.put(pp, 0, {}, { pay: ['Forest', 'Island'] }); s.show('Prophet cast'); give(s, 1);
    s.note('try: Opp counters Pond Prophet'); alts(s, his, 1); s.will(/target/i, (q: any) => obj(s, q.among[0])(q), 1); tried(s, () => s.put(his, 1, {}, { pay: n(3, 'Island') })); s.show('after the try'); zone(s, 'hand', 1); s.rules = s.rules.filter((r) => r.seat !== 1);
    resolveStay(s); s.show('Prophet resolved, trigger'); stackNote(s); give(s, 1);
    s.will(/target/i, obj(s, pp), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); give(s, 0);
    alts(s, my); s.note(`my Guardianship cost: ${JSON.stringify(s.cost(my, 0, {}))}`);
    s.will(/target/i, (q: any) => obj(s, q.among.find((i: string) => s.label(i) === 'Lightning Bolt'))(q), 0);
    s.put(my, 0, {}, { pay: n(3, 'Island') }); s.show('your Guardianship'); give(s, 1);
    alts(s, his, 1); s.note(`Opp's Guardianship cost: ${JSON.stringify(s.cost(his, 1, {}))}`);
    s.will(/target/i, (q: any) => obj(s, q.among.find((i: string) => s.label(i) === 'Fierce Guardianship'))(q), 1);
    s.put(his, 1, {}, { pay: n(3, 'Island') }); s.show("Opp's Guardianship"); stackNote(s);
    for (const p of s.t.players) lower(s, p.seat); s.resolveTop(); s.show('top resolved'); stackNote(s); s.resolveTop(); s.show('next resolved'); stackNote(s); s.note(`Prophet in ${s.zoneOf(pp)}`); s.settle(); s.show('stack empty'); zone(s, 'graveyard'); zone(s, 'graveyard', 1); hands(s);
  },
  'R5-163': () => {
    const s = new S('R5-163', [{ battlefield: ['Nissa, Who Shakes the World', 'Forest', 'Forest'], hand: ['Ouroboroid'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }], { turn: 6 });
    order(s); deals(s); noblock(s);
    const ni = bf(s, 'Nissa, Who Shakes the World'), [a, b] = perms(s, 'Forest'), ob = s.findAny('Ouroboroid', 0);
    s.setup({ type: 'counter', seat: 0, iid: ni, kind: 'loyalty', delta: 5 - (s.t.cards[ni].counters.loyalty ?? 0) } as never); s.note(`Nissa loyalty ${s.t.cards[ni].counters.loyalty}`);
    s.abilities('Nissa, Who Shakes the World');
    mana(s, a, 'G'); floating(s); stackNote(s); mana(s, b, 'G'); floating(s);
    s.put(ob, 0, {}, { pay: [] }); floating(s); s.resolveTop(); s.show('Ouroboroid resolved'); chars(s, ob);
    s.will(/target/i, obj(s, a), 0);
    s.use(ni, idx(s, ni, (x) => x.kind === 'activated' && /untap/i.test(JSON.stringify(x))), 0, { pay: [] }); s.resolveTop(); s.show('+1 resolved'); s.note(`Nissa loyalty ${s.t.cards[ni].counters.loyalty}`); chars(s, a); chars(s, b);
    enter(s, 'beginning_of_combat'); s.show('Ouroboroid trigger'); stackNote(s); give(s, 1);
    s.will(/target/i, obj(s, ob), 1);
    s.put('Lightning Bolt', 1, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.resolveTop(); s.show('Bolt resolved'); zone(s, 'graveyard'); stackNote(s); lower(s, 1); resolveStay(s); for (const p of s.t.players) lower(s, p.seat); s.show('trigger resolved'); who(s); chars(s, a); chars(s, b);
    s.will(/attack .*with which/i, obj(s, a), 0); s.attack([a]); s.show('attack'); who(s); s.rules = s.rules.filter((r) => !/which creatures|with which/.test(String(r.when))); if (s.t.step === 'declare_attackers') s.block([]); if (s.t.step !== 'main2') walk(s, 'main2'); s.show('after damage'); lives(s); chars(s, a);
    mana(s, a, 'G'); floating(s); chars(s, a);
  },
  'R5-164': () => {
    const s = new S('R5-164', [{ battlefield: n(6, 'Plains'), hand: ['Enlightened Tutor'], library: ['Forest', 'Forest', 'Forest', 'The Stasis Coffin', 'Forest'] }, { battlefield: ['Lab Dragon', 'Mountain'], hand: ['Lightning Bolt'] }, { battlefield: ['Mountain'], hand: ['Lightning Bolt'] }], { turn: 6 });
    order(s); deals(s); s.will(/attack .*with which/i, () => [], 2, true); noblock(s, 0); noblock(s, 1); noblock(s, 2); s.will(/discard/i, (q: any) => q.among.slice(0, q.min), undefined, true);
    const dr = bf(s, 'Lab Dragon', 1), et = s.findAny('Enlightened Tutor', 0), co = s.findAny('The Stasis Coffin', 0, 'library'), opb = s.findAny('Lightning Bolt', 1);
    const prot = () => s.note(`turn ${s.t.turn} ${s.t.step}, active ${s.t.players[s.t.activeSeat].name}: overlay keys ${Object.keys(s.snap?.overlay ?? {}).join(',')}; entries mentioning protection: ${Object.entries(s.snap?.overlay ?? {}).filter(([, v]) => /protection/i.test(JSON.stringify(v))).map(([k, v]) => `${k}=${JSON.stringify(v).slice(0, 400)}`).join(' ') || 'none'}`);
    startAt(s, 6, 2, 'end'); enter(s, 'upkeep'); s.show('your upkeep');
    s.will(/search/i, (q: any) => { s.note(`search: "${q.text}" offers ${q.among.length} cards incl. coffin ${q.among.includes(co)}`); return [co]; }, 0);
    s.put(et, 0, {}, { pay: ['Plains'] }); s.resolveTop(); s.show('Tutor resolved'); s.note(`top of library ${s.name(s.t.players[0].zones.library[0])}`);
    goMain(s); hands(s);
    s.put(co, 0, {}, { pay: n(3, 'Plains') }); s.resolveTop(); s.show('Coffin resolved'); chars(s, co);
    s.abilities('The Stasis Coffin');
    give(s, 2); s.will(/target/i, obj(s, 'p0'), 2);
    s.put('Lightning Bolt', 2, {}, { pay: ['Mountain'] }); s.show('Cara bolts you'); give(s, 0);
    s.use(co, act(s, co), 0, { pay: n(2, 'Plains') }); s.show('Coffin activated'); zone(s, 'exile'); stackNote(s); for (const p of s.t.players) lower(s, p.seat); s.resolveTop(); s.show('ability resolved'); prot(); s.settle(); s.show('stack empty'); lives(s); zone(s, 'graveyard', 2);
    enter(s, 'upkeep'); who(s); s.settle(); s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'main1' }, 'Opp goes to main'); s.replies(); who(s); prot();
    s.note('try: Opp casts Lightning Bolt on you'); s.will(/target/i, obj(s, 'p0'), 1); tried(s, () => s.put(opb, 1, {}, { pay: ['Mountain'] })); s.show('after the try'); zone(s, 'hand', 1); lives(s);
    declare2(s, [[dr, 0]]); s.replies(); s.show('Dragon attacks'); if (s.t.step === 'declare_attackers') s.block([]); if (s.t.step !== 'main2') walk(s, 'main2'); s.show('after damage'); lives(s); prot();
    walk(s, 'end'); prot(); enter(s, 'upkeep'); s.settle(); prot(); s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'main1' }, 'Cara goes to main'); s.replies(); prot(); walk(s, 'end'); prot();
    enter(s, 'upkeep'); s.settle(); prot(); lives(s);
  },
  'R5-165': () => {
    const s = new S('R5-165', [{ battlefield: [...n(3, 'Plains'), ...n(6, 'Mountain')], hand: ['Nautiloid Ship', "Valor's Flagship", 'Surgehacker Mech'], library: ['Lab Relic', 'Lab Elf', 'Lab Shrine'] }, { battlefield: ['Lab Dragon'], graveyard: ['Lab Bear'] }], { turn: 7 });
    order(s); deals(s); noblock(s);
    const sh = s.findAny('Nautiloid Ship', 0), vf = s.findAny("Valor's Flagship", 0), me = s.findAny('Surgehacker Mech', 0), dr = bf(s, 'Lab Dragon', 1), lb = s.findAny('Lab Bear', 1, 'graveyard');
    s.note('setup by real play: Nautiloid Ship is cast on your turn 7, then the turns pass to turn 9');
    s.abilities('Nautiloid Ship'); s.abilities("Valor's Flagship"); s.abilities('Surgehacker Mech');
    s.will(/which player|whose|target/i, obj(s, 'p1'), 0);
    s.put(sh, 0, {}, { pay: n(4, 'Mountain') }); s.resolveTop(); s.settle(); s.show('turn 7, Ship resolved'); zone(s, 'exile', 1);
    s.rules = s.rules.filter((r) => String(r.when) !== String(/which player|whose|target/i));
    s.will(/attack .*with which/i, () => [], 1); s.will(/discard/i, (q: any) => q.among.slice(0, q.min), undefined, true);
    toTurn(s, 9); s.show('turn 9'); hands(s);
    const fi = s.behaviourOf(s.t.cards[vf].defId)!.faces[0].abilities.findIndex((a: any) => a.kind === 'activated' && /cycl/i.test(JSON.stringify(a)));
    s.note(`cycling ability index ${fi}`);
    s.use(vf, fi, 0, { zone: 'hand', x: 2, pay: [...n(3, 'Plains'), ...n(2, 'Mountain')] }); s.show('cycled'); stackNote(s); s.resolveTop(); s.show('top resolved'); hands(s); stackNote(s); s.settle(); s.show('stack empty'); hands(s);
    const pilots = () => s.t.players[0].zones.battlefield.filter((i) => /Pilot/.test(s.name(i)));
    for (const i of pilots()) chars(s, i);
    s.will(/target/i, obj(s, dr), 0);
    s.put(me, 0, {}, { pay: n(4, 'Mountain') }); s.resolveTop(); s.show('Mech resolved, trigger'); s.settle(); s.show('trigger resolved'); chars(s, dr);
    const [p1, p2] = pilots();
    s.will(/crew|tap/i, obj(s, p1), 0);
    s.use(sh, crewIdx(s, sh), 0, { pay: [] }); s.show('crew the Ship'); s.resolveTop(); s.show('resolved'); chars(s, sh); chars(s, p1);
    s.note('try: crew the Mech with the other Pilot alone'); s.will(/crew|tap/i, obj(s, p2), 0); tried(s, () => s.use(me, crewIdx(s, me), 0, { pay: [] })); s.show('after the try'); chars(s, me); s.note(`Pilot 2 tapped ${s.t.cards[p2].tapped}`);
    s.rules = s.rules.filter((r) => String(r.when) !== String(/crew|tap/i));
    s.will(/./, (q: any) => { const among = q.among ?? q.cards ?? []; s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify(q.options ?? among.map((i: string) => s.label(i)))}`); if (q.kind === 'may') return true; if (q.options) return Math.max(0, q.options.findIndex((o: string) => /yes|Lab Bear/i.test(o))); return among.includes(lb) ? [lb] : among.slice(0, q.min); }, 0, true);
    s.attack([sh]); s.block([]); if (s.t.step !== 'combat_damage') walk(s, 'combat_damage'); s.settle(); s.show('damage and trigger'); lives(s); s.note(`Lab Bear in ${s.zoneOf(lb)}, controller ${s.t.players[s.t.cards[lb].controller].name}, owner ${s.t.players[s.t.cards[lb].owner].name}`);
  },
  'R5-166': () => {
    const s = new S('R5-166', [{ battlefield: ['Siege-Gang Lieutenant', 'Elegy Acolyte', ...n(2, 'Mountain')], command: ['Lagomos, Hand of Hatred'], library: ['Lab Elf', 'Lab Relic', 'Lab Shrine'] }, {}, {}, {}], { turn: 9 });
    order(s); deals(s); for (const k of [1, 2, 3]) noblock(s, k);
    s.setup({ type: 'token_create', seat: 0, def: tokDef('Goblin', 'Goblin', '1', '1', ['R']), count: 2 } as never);
    const sg = bf(s, 'Siege-Gang Lieutenant'), ac = bf(s, 'Elegy Acolyte'), [a, b] = perms(s, 'Goblin');
    s.abilities('Siege-Gang Lieutenant'); s.abilities('Elegy Acolyte');
    enter(s, 'beginning_of_combat'); s.show('beginning of combat'); stackNote(s); s.note(`goblins: ${perms(s, 'Goblin').length}`);
    declare2(s, [[ac, 1], [a, 2]]); s.replies(); s.show('attack'); if (s.t.step === 'declare_attackers') s.block([]); if (s.t.step !== 'combat_damage') walk(s, 'combat_damage'); s.show('damage, triggers'); stackNote(s); lives(s);
    s.will(/sacrifice/i, obj(s, sg), 0); s.will(/target/i, obj(s, 'p3'), 0);
    s.use(sg, act(s, sg), 0, { pay: n(2, 'Mountain') }); s.show('Lieutenant activated'); stackNote(s); zone(s, 'graveyard'); s.resolveTop(); s.show('top resolved'); lives(s); stackNote(s); s.settle(); s.show('stack empty'); lives(s); hands(s); stackNote(s);
    walk(s, 'end'); s.show('end step'); stackNote(s); s.settle(); s.show('end step trigger resolved'); lives(s); hands(s); for (const i of s.t.players[0].zones.battlefield.filter((x) => !/Mountain/.test(s.name(x)))) chars(s, i);
  },
});
