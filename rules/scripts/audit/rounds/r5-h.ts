// @ts-nocheck
// a transcript script, run with tsx
import { withGrantedAbilities } from '@/rules/engine/statics';
import { Stage, play } from '../stage';
import { strictSources } from '../../../engine/manaSources';
import { canSee } from '@/game/view';

const n = (k: number, c: string) => Array(k).fill(c) as string[];
const lives = (s: Stage) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}${p.lost ? ' (lost)' : ''}`).join(', ')}`);
const bf = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.find((i) => s.name(i) === name || s.name(i).split(' // ').includes(name));
const perms = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.filter((i) => s.name(i) === name);
const zone = (s: Stage, z: string, seat = 0) => s.note(`${s.t.players[seat].name} ${z}: ${s.t.players[seat].zones[z].map((i) => s.name(i)).join(', ') || 'empty'}`);
const chars = (s: Stage, iid: string) => {
  if (!iid || !s.zoneOf(iid)) { s.note('(not there)'); return; }
  const card = s.t.cards[iid];
  if (s.zoneOf(iid) !== 'battlefield') { s.note(`${s.name(iid)} is in ${s.zoneOf(iid)}`); return; }
  s.note(`${s.name(iid)}: ${JSON.stringify(s.chars(iid))} counters ${JSON.stringify(card.counters)}${card.tapped ? ' TAPPED' : ''} damage ${s.snap?.overlay.damage?.[iid] ?? 0} controller ${s.t.players[card.controller].name}`);
};
const idx = (s: Stage, iid: string, f: (a: any) => boolean = (a) => a.kind === 'activated' && !a.isManaAbility, face = 0) => s.behaviourOf(s.t.cards[iid].copyOf ?? s.t.cards[iid].defId).faces[face].abilities.findIndex(f);
const hold = (s: Stage, seat = 1) => s.act({ kind: 'hold', seat, mode: 'all' }, 'raises a hand (hold all)');
const lower = (s: Stage, seat = 1) => s.act({ kind: 'hold', seat, on: false }, 'lowers the hand');
const give = (s: Stage, seat = 1) => { hold(s, seat); if (s.snap?.stack.priority !== seat) s.pass(); s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`); };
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
const obj = (s: Stage, ...ids: string[]) => (q: any) => { if (!q.among) { s.note(`question ${q.kind} "${q.text}" ${JSON.stringify(q.options ?? '')}`); return q.kind === 'may' ? true : 0; } s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify((q.among ?? []).map((i: string) => `${s.label(i)}${/^p\d$/.test(i) ? '' : ` (${s.t.cards[i] ? `${s.t.players[s.t.cards[i].controller].name}'s ${s.zoneOf(i)}` : 'stack'})`}`))} ${q.min}-${q.max}`); return ids.map((w) => { const g = q.among.find((i: string) => i === w || s.label(i) === w); if (!g) s.note(`SCRIPT? ${w.startsWith('p') ? w : s.name(w)} not offered`); return g; }).filter(Boolean); };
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

import { predefinedTokenDef } from '../../../engine/tokens';

const commander = (s: Stage, iid: string) => { s.t = { ...s.t, cards: { ...s.t.cards, [iid]: { ...s.t.cards[iid], commander: true } } }; s.note(`setup: ${s.name(iid)} marked as the commander`); };
const token = (s: Stage, name: string, seat = 0) => s.setup({ type: 'token_create', seat: seat as never, def: predefinedTokenDef(name)!, count: 1 } as never);
const beast = (s: Stage, seat = 1) => s.setup({ type: 'token_create', seat: seat as never, def: { id: 'tok-beast', name: 'Beast', typeLine: 'Token Creature — Beast', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: ['G'], power: '3', toughness: '3' }, count: 1 } as never);
const counter = (s: Stage, iid: string, kind: string, delta: number, seat = 0) => s.setup({ type: 'counter', seat: seat as never, iid, kind, delta } as never);
const all = (s: Stage, seat = 0) => { for (const i of s.t.players[seat].zones.battlefield) chars(s, i); };
/** Pass (no default answers) until something is asked or the stack is empty. */
const toAsk = (s: Stage) => { for (let i = 0; i < 20 && !s.snap?.pending && s.snap?.stack.items.length && s.snap.stack.priority != null && !s.crashed; i++) s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass'); return s; };
const cancel = (s: Stage) => { if (s.snap?.pending) s.act({ kind: 'cancel', seat: s.snap.pending.seat }, 'cancels'); };
const q = (s: Stage) => { const x: any = s.question; if (!x) { s.note('(nothing is asked)'); return; } s.note(`asked ${s.t.players[s.snap!.pending!.seat].name}: (${x.kind}) "${x.text}" offers ${JSON.stringify(x.options ?? (x.among ?? x.cards ?? []).map((i: string) => s.label(i)))} ${x.min ?? ''}-${x.max ?? ''}`); };
const combatState = (s: Stage) => s.note(`attackers: ${JSON.stringify((s.snap?.overlay as any)?.combat?.attackers, (_, v) => (typeof v === 'string' && s.t.cards[v] ? s.name(v) : v))}`);
const cmdDmg = (s: Stage) => s.note(`commander damage taken: ${s.t.players.map((p: any) => `${p.name} ${JSON.stringify(p.commanderDamage ?? {})}`).join('; ')}`);
const yourLands = (s: Stage, seat = 0) => s.note(`${s.t.players[seat].name} mana sources: ${s.t.players[seat].zones.battlefield.map((i) => `${s.name(i)}${s.t.cards[i].tapped ? ' (tapped)' : ''}`).join(', ')}`);

/** On to combat damage only if the engine hasn't got there by itself. */
const dmg = (s: Stage) => { if (s.t.step === 'declare_attackers' && !s.snap?.stack.items.length && !s.snap?.pending) s.block([]); if (['declare_attackers', 'declare_blockers'].includes(s.t.step) && !s.snap?.stack.items.length && !s.snap?.pending) walk(s, 'combat_damage'); s.note(`now: turn ${s.t.turn} ${s.t.step}`); };

play({
  'R5-194': () => {
    const s = new S('R5-194', [{ battlefield: [...n(8, 'Mountain'), 'Sol Ring', 'Lab Bear', 'Lab Bear', 'Lab Dragon'], hand: ['Great Train Heist', 'Vandalblast'] }, { battlefield: ['Lab Relic'] }, { battlefield: ['Sol Ring'] }, { battlefield: ['Lab Relic'] }], { turn: 6 });
    s.will(/attack whom/i, 'All attack Opp'); order(s); for (const k of [1, 2, 3]) noblock(s, k); deals(s);
    const [ba, bb] = perms(s, 'Lab Bear'), dr = bf(s, 'Lab Dragon'); s.note(`Bear A ${ba}, Bear B ${bb}`);
    s.to('beginning_of_combat'); who(s);
    s.attack([[ba, 1], [bb, 2], [dr, 1]]); s.show('attacks declared'); who(s);
    const heist = s.findAny('Great Train Heist', 0);
    s.will(/target/i, obj(s, 'p1'), 0);
    s.will(/mode/i, word(s, /Untap/i), 0);
    s.abilities('Great Train Heist');
    s.note(`cost the engine shows with no modes: ${JSON.stringify(s.cost(heist, 0, {}))}`);
    s.put(heist, 0, {}, { pay: ['Sol Ring', 'Mountain', 'Mountain', 'Mountain'], modes: [0, 2] }); s.show('Heist cast'); floating(s); yourLands(s);
    s.resolveTop(); s.show('Heist resolved'); combatState(s);
    s.show('first combat damage'); lives(s); toAsk(s); s.show('triggers resolved'); lives(s); s.note(`Treasures: ${toks(s, 'Treasure').length}, tapped ${toks(s, 'Treasure').filter((i) => s.t.cards[i].tapped).length}`); who(s); combatState(s);
    s.note('now the additional combat phase: all three attack Opp'); q(s);
    if (s.snap?.pending) s.reply({ raw: [ba, bb, dr] });
    for (let i = 0; i < 3 && s.snap?.pending; i++) { q(s); s.reply(); }
    s.show('second attack'); who(s); combatState(s);
    s.settle(); s.show('after second combat damage and triggers'); lives(s); s.note(`Treasures: ${toks(s, 'Treasure').length}, tapped ${toks(s, 'Treasure').filter((i) => s.t.cards[i].tapped).length}`);
    walk(s, 'main2'); who(s);
    const vb = s.findAny('Vandalblast', 0);
    s.note(`overload cost: ${JSON.stringify(s.cost(vb, 0, { alt: 'overload' }))}`);
    s.put(vb, 0, { alt: 'overload' }, { pay: n(5, 'Mountain') }); s.show('Vandalblast cast'); s.resolveTop(); s.show('Vandalblast resolved'); for (const k of [0, 1, 2, 3]) zone(s, 'graveyard', k); s.note(`Treasures: ${toks(s, 'Treasure').length}`);
  },
  'R5-195': () => {
    const s = new S('R5-195', [{ battlefield: ['Kaalia of the Vast', 'Swamp', 'Swamp', ...n(3, 'Mountain')], hand: ['Smaug, Wicked Worm', 'Bloodletter of Aclazotz', 'Lightning Bolt'], library: ['Lab Bear', 'Lab Elf'] }, { battlefield: ['Sol Ring', 'Lab Relic'] }, { battlefield: ['Lab Relic'] }], { turn: 6 });
    order(s); noblock(s, 1); noblock(s, 2); deals(s);
    const kaa = bf(s, 'Kaalia of the Vast'); commander(s, kaa); token(s, 'Treasure'); const tr = toks(s, 'Treasure')[0];
    const sm = s.findAny('Smaug, Wicked Worm', 0), bl = s.findAny('Bloodletter of Aclazotz', 0);
    s.put(sm, 0, {}, { pay: ['Swamp', 'Swamp', 'Mountain', 'Mountain', 'Mountain'] }); s.resolveTop(); s.show('Smaug resolved, trigger'); hands(s); s.settle(); s.show('enter trigger resolved'); hands(s); s.note(`Treasures: ${toks(s, 'Treasure').length}: ${toks(s, 'Treasure').map((i) => `${i === tr ? 'the old one' : 'new'}${s.t.cards[i].tapped ? ' tapped' : ''}`).join(', ')}`);
    s.to('beginning_of_combat'); who(s);
    s.will(/Kaalia|put|creature card|hand/i, obj(s, bl), 0, true);
    s.attack([kaa], 1); s.show('Kaalia attacks, trigger'); s.settle(); s.show('trigger resolved'); combatState(s); who(s);
    dmg(s); s.settle(); walk(s, 'main2'); s.show('after combat'); lives(s); cmdDmg(s);
    s.will(/target/i, obj(s, 'p2'), 0);
    s.put('Lightning Bolt', 0, {}, { pay: ['Treasure:R'] }); s.show('Bolt cast with the Treasure'); s.note(`Treasures: ${toks(s, 'Treasure').length}; old one still there: ${s.zoneOf(tr)}`); hands(s);
    s.resolveTop(); s.show('top of stack resolved'); lives(s); hands(s); s.resolveTop(); s.show('next resolved'); lives(s); s.settle(); lives(s); hands(s);
  },
  'R5-196': () => {
    const s = new S('R5-196', [{ battlefield: ['Summon: Bahamut', 'Enduring Vitality', 'Karmic Justice', 'Sol Ring', 'Forest', 'Forest', 'Plains', 'Plains'], library: ['Lab Bear'] }, { battlefield: n(3, 'Forest'), hand: ['Beast Within'] }, { battlefield: [...n(3, 'Forest'), 'Sol Ring'], hand: ['Beast Within'] }, {}], { turn: 12 });
    order(s);
    const bah = bf(s, 'Summon: Bahamut'), vit = bf(s, 'Enduring Vitality'), kj = bf(s, 'Karmic Justice'), csol = bf(s, 'Sol Ring', 2);
    counter(s, bah, 'lore', 3);
    startAt(s, 12, 0, 'draw'); goMain(s); s.show('your main phase'); chars(s, bah);
    s.act({ kind: 'hold', seat: 1, mode: 'all' }, 'Opp raises a hand'); s.pass(); who(s);
    s.will(/target/i, obj(s, vit), 1);
    s.put('Beast Within', 1, {}, { pay: n(3, 'Forest') }); s.show('Opp casts Beast Within'); s.resolveTop(); s.show('Beast Within resolved'); zone(s, 'graveyard');
    s.resolveTop(); s.show('Vitality trigger resolved'); chars(s, vit); chars(s, bah); s.note(`stack size ${s.snap?.stack.items.length ?? 0}`);
    lower(s, 1); hold(s, 2); who(s); for (let i = 0; i < 3 && s.snap?.stack.priority !== 2; i++) s.pass(); who(s);
    s.will(/target.*Beast Within/i, obj(s, kj), 2);
    s.will(/Karmic|target/i, obj(s, csol), 0);
    s.will(/destroy|Karmic/i, yes(s), 0);
    s.put('Beast Within', 2, {}, { pay: n(3, 'Forest') }); s.show('Cara casts Beast Within'); s.resolveTop(); s.show('Beast Within resolved, Karmic trigger'); lower(s, 2);
    s.resolveTop(); s.show('Karmic trigger resolved'); zone(s, 'graveyard', 2); zone(s, 'graveyard'); chars(s, bah); s.note(`stack size ${s.snap?.stack.items.length ?? 0}`); lives(s);
    s.settle(); s.show('chapter IV resolved'); lives(s); zone(s, 'graveyard'); s.note(`Bahamut zone ${s.zoneOf(bah)}`); all(s);
  },
  'R5-197': () => {
    const s = new S('R5-197', [{ battlefield: ['Cool but Rude', 'Evie Frye', 'Lab Bear', 'Mountain', 'Mountain', 'Island'], hand: ['Mountain'], library: ['Lab Dragon', 'Sol Ring'] }, { battlefield: ['Lab Elf'] }, {}], { turn: 5 });
    order(s, /Cool|damage|each opponent/i, /Evie/i); deals(s); noblock(s, 2);
    const cool = bf(s, 'Cool but Rude'), evie = bf(s, 'Evie Frye'), bear = bf(s, 'Lab Bear'), dr = s.findAny('Lab Dragon', 0, 'library'), hm = s.findAny('Mountain', 0, 'hand'), elf = bf(s, 'Lab Elf', 1);
    s.abilities('Cool but Rude'); s.abilities('Evie Frye');
    s.use(cool, 1, 0, { pay: ['Mountain', 'Mountain'] }); s.show('level 2 ability'); s.resolveTop(); s.show('resolved'); s.note(`Cool but Rude counters/chosen ${JSON.stringify(s.t.cards[cool])}`);
    s.will(/discard/i, obj(s, dr), 0);
    s.will(/target/i, obj(s, bear), 0);
    s.use(evie, 1, 0, { pay: ['Island'] }); s.show('Evie activated (nothing asked for a target above, if none shown)'); s.resolveTop(); s.show('Evie resolved, triggers'); zone(s, 'graveyard'); lives(s); who(s);
    s.resolveTop(); s.show('top trigger resolved'); lives(s); s.resolveTop(); s.show('second resolved'); lives(s); chars(s, bear); s.settle();
    s.rules = s.rules.filter((r) => String(r.when) !== String(/discard/i));
    s.will(/discard/i, (x: any) => { s.note(`question ${x.kind} "${x.text}" ${JSON.stringify(x.options ?? (x.among ?? []).map((i: string) => s.label(i)))}`); return x.kind === 'may' ? true : [hm]; }, 0, true);
    s.to('beginning_of_combat'); who(s);
    s.attack([bear], 1); s.show('Bear attacks, trigger'); resolveStay(s); s.show('attack trigger resolved'); hands(s); zone(s, 'graveyard'); lives(s); resolveStay(s); s.show('following trigger resolved'); lives(s); who(s);
    s.note('try: Lab Elf blocks Lab Bear'); for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, on: false }, 'lowers the hand'); s.block([['Lab Elf', 'Lab Bear']]); s.show('after the try'); who(s);
    if (s.snap?.pending && /block/i.test((s.question as any).text)) { q(s); s.reply({ raw: [] }); }
    for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, on: false }, 'lowers the hand'); if (s.t.step !== 'main2') walk(s, 'main2'); s.show('after damage'); who(s); lives(s);
    s.note('try: level 2 ability again'); tried(s, () => s.use(cool, 1, 0, { pay: [] })); s.note(`stack size ${s.snap?.stack.items.length ?? 0}`); s.show('after the try');
  },
  'R5-198': () => {
    const s = new S('R5-198', [{ battlefield: ['Dragonlord Dromoka', 'Drakuseth, Maw of Flames', ...n(3, 'Swamp'), ...n(4, 'Forest')], hand: ['Beledros Witherbloom'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }, { battlefield: ['Lab Dragon'] }, {}], { turn: 9 });
    const cd = bf(s, 'Lab Dragon', 2); s.setup({ type: 'tap', seat: 2, iids: [cd], tapped: true });
    order(s); noblock(s, 1); noblock(s, 2); noblock(s, 3); deals(s);
    const drom = bf(s, 'Dragonlord Dromoka'), dra = bf(s, 'Drakuseth, Maw of Flames');
    s.put('Beledros Witherbloom', 0, {}, { pay: [...n(3, 'Swamp'), ...n(4, 'Forest')] }); s.resolveTop(); s.show('Beledros resolved'); lives(s);
    const bel = bf(s, 'Beledros Witherbloom'); s.abilities('Beledros Witherbloom');
    s.use(bel, 2, 0, { pay: [] }); s.show('10 life ability'); lives(s); s.resolveTop(); s.show('resolved'); yourLands(s); lives(s);
    s.note('try: pay 10 life again'); tried(s, () => s.use(bel, 2, 0, { pay: [] })); s.note(`stack size ${s.snap?.stack.items.length ?? 0}`); lives(s);
    s.to('beginning_of_combat'); who(s);
    const drakTarget = (x: any) => { q(s); return /\b4\b/.test(x.text) ? ['p3'] : ['p1', cd]; };
    s.will(/target|damage/i, drakTarget, 0, true);
    s.attack([[dra, 1], [drom, 2]]); s.show('attack, trigger'); who(s);
    s.note('try: Opp casts Swords to Plowshares on Drakuseth with the trigger on the stack'); s.act({ kind: 'hold', seat: 1, mode: 'all' }, 'Opp raises a hand'); if (s.snap?.stack.priority === 0) s.act({ kind: 'pass', seat: 0 }, 'pass'); who(s);
    s.will(/target/i, obj(s, dra), 1);
    tried(s, () => s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] })); s.show('after the try'); zone(s, 'hand', 1);
    s.rules = s.rules.filter((r) => r.seat !== 1); lower(s, 1);
    s.resolveTop(); s.show('Drakuseth trigger resolved'); lives(s); chars(s, cd);
    dmg(s); walk(s, 'main2'); s.show('after combat'); lives(s); cmdDmg(s);
    s.note('you end the turn'); walk(s, 'upkeep'); who(s); s.show("Opp's upkeep, trigger"); 
    s.act({ kind: 'hold', seat: 1, mode: 'all' }, 'Opp raises a hand'); if (s.snap?.stack.priority === 0) s.act({ kind: 'pass', seat: 0 }, 'pass'); who(s);
    s.will(/target/i, obj(s, dra), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); lower(s, 1); s.resolveTop(); s.show('Swords resolved'); lives(s); zone(s, 'exile'); s.settle(); s.show('everything resolved'); lives(s); for (const k of [0, 1]) s.note(`Pests of ${s.t.players[k].name}: ${toks(s, 'Pest', k).length}`);
  },
  'R5-199': () => {
    const s = new S('R5-199', [{ battlefield: ['Hearthhull, the Worldseed', "Zendikar's Roil", 'Swamp', 'Mountain'], hand: ['Forest', 'Forest'], library: ['Swamp', 'Mountain'] }, {}, {}, {}], { turn: 7 });
    order(s);
    const hh = bf(s, 'Hearthhull, the Worldseed'); counter(s, hh, 'charge', 6); const [f1, f2] = s.t.players[0].zones.hand;
    s.abilities('Hearthhull, the Worldseed'); chars(s, hh);
    s.land(f1); s.show('Forest played, Roil trigger'); s.resolveTop(); s.show('Roil resolved'); const el = toks(s, 'Elemental')[0]; chars(s, el);
    s.will(/station|tap/i, obj(s, el), 0);
    s.use(hh, 4, 0, { pay: [] }); s.show('station activated'); s.resolveTop(); s.show('station resolved'); chars(s, hh); chars(s, el);
    s.will(/sacrifice/i, obj(s, f1), 0);
    s.use(hh, 1, 0, { pay: [f1 && 'Forest'] }); s.show('draw ability on the stack'); zone(s, 'graveyard'); hands(s); lives(s);
    s.resolveTop(); s.show('top resolved'); lives(s); hands(s); s.resolveTop(); s.show('next resolved'); lives(s); hands(s); s.settle(); who(s);
    s.land(f2); s.show('second Forest, Roil trigger'); s.settle(); s.show('resolved'); for (const i of toks(s, 'Elemental')) chars(s, i);
    s.note('try: play the Swamp'); s.land('Swamp' in {} ? '' : s.t.players[0].zones.hand.find((i) => s.name(i) === 'Swamp')!); s.show('after the try'); hands(s);
  },
  'R5-200': () => {
    const s = new S('R5-200', [{ battlefield: ['Aerid Konstrari', 'Kediss, Emberclaw Familiar', 'Lab Bear', 'Mjölnir, Hammer of Thor', ...n(3, 'Mountain'), ...n(3, 'Forest')], library: ['Lab Elf'] }, {}, {}], { turn: 8 });
    order(s); noblock(s, 1); noblock(s, 2); deals(s);
    const aer = bf(s, 'Aerid Konstrari'), bear = bf(s, 'Lab Bear'), mj = bf(s, 'Mjölnir, Hammer of Thor'); commander(s, aer); token(s, 'Heartwood');
    s.abilities('Mjölnir, Hammer of Thor'); s.abilities('Aerid Konstrari'); s.abilities('Heartwood');
    s.note('try: equip Mjölnir to Lab Bear'); s.will(/target/i, obj(s, bear), 0); tried(s, () => s.use(mj, 2, 0, { pay: ['Mountain'] })); s.note(`stack size ${s.snap?.stack.items.length ?? 0}`);
    s.rules = []; order(s); noblock(s, 1); noblock(s, 2); deals(s);
    s.will(/target/i, obj(s, aer), 0);
    if (!s.snap?.stack.items.length) { s.use(mj, 2, 0, { pay: ['Mountain'] }); } s.show('equip on the stack'); s.resolveTop(); s.show('equipped'); chars(s, aer); yourLands(s);
    const hw = toks(s, 'Heartwood')[0];
    s.use(aer, 2, 0, { pay: ['Mountain', 'Mountain', 'Forest', 'Forest', 'Forest', 'Heartwood'] }); s.show('Aerid ability'); yourLands(s); s.resolveTop(); s.show('resolved'); chars(s, aer); s.note(`Heartwoods: ${toks(s, 'Heartwood').map((i) => `${i === hw ? 'old' : 'new'}${s.t.cards[i].tapped ? ' tapped' : ''}`).join(', ')}`); floating(s);
    s.to('beginning_of_combat'); who(s); s.attack([aer], 1); s.show('Aerid attacks'); chars(s, aer); dmg(s); s.show('combat damage'); lives(s); cmdDmg(s);
    s.resolveTop(); s.show('Kediss trigger resolved'); lives(s); cmdDmg(s); s.note(`stack size ${s.snap?.stack.items.length ?? 0}`); s.settle(); lives(s);
  },
  'R5-201': () => {
    const s = new S('R5-201', [{ battlefield: ['Eternal Witness', ...n(8, 'Forest')], hand: ['Kogla, the Titan Ape'] }, { battlefield: ['Protean Hulk'], library: ['Kogla, the Titan Ape', 'Llanowar Elves', 'Eternal Witness'] }, { battlefield: ['Lab Dragon'] }], { turn: 9 });
    order(s);
    const wit = bf(s, 'Eternal Witness'), hulk = bf(s, 'Protean Hulk', 1), dr = bf(s, 'Lab Dragon', 2), kog = s.findAny('Kogla, the Titan Ape', 0), ok = s.findAny('Kogla, the Titan Ape', 1, 'library'), elves = s.findAny('Llanowar Elves', 1, 'library');
    s.will(/target/i, obj(s, hulk), 0);
    s.put(kog, 0, {}, { pay: n(6, 'Forest') }); s.resolveTop(); s.show('Kogla resolved, trigger'); who(s); s.abilities('Kogla, the Titan Ape');
    s.will(/target/i, obj(s, wit), 0);
    s.use(kog, 2, 0, { pay: n(2, 'Forest') }); s.show('ability above the trigger'); s.resolveTop(); s.show('ability resolved'); chars(s, kog); hands(s);
    s.will(/target/i, obj(s, dr), 1);
    toAsk(s); if (!s.snap?.pending) s.show('fight resolved'); else s.show('asked during resolution');
    chars(s, kog); zone(s, 'graveyard', 1);
    if (!s.snap?.pending) toAsk(s); q(s);
    if (s.question?.kind === 'may') { s.reply(true); q(s); }
    s.note('try: Opp finds Kogla and Llanowar Elves together'); s.reply({ raw: [ok, elves] }); s.show('after the try'); q(s);
    if (s.snap?.pending) { s.note('Opp finds Kogla alone'); s.reply({ raw: [ok] }); }
    s.replies(); s.show('after the search'); who(s);
    s.resolveTop(); s.show("Opp's Kogla trigger resolved"); zone(s, 'graveyard', 2); zone(s, 'graveyard', 1); chars(s, bf(s, 'Kogla, the Titan Ape', 1)); chars(s, kog); s.settle(); s.show('end');
  },
  'R5-202': () => {
    const s = new S('R5-202', [{ battlefield: [...n(6, 'Mountain'), 'Lightning Greaves', 'Lab Dragon'], hand: ["Dragonhawk, Fate's Tempest"], library: ['Mountain', 'Lightning Bolt', 'Sol Ring', 'Lab Shrine'] }, {}, {}], { turn: 7 });
    order(s); noblock(s, 1); noblock(s, 2); deals(s);
    const gr = bf(s, 'Lightning Greaves'), dr = bf(s, 'Lab Dragon'), dh = s.findAny("Dragonhawk, Fate's Tempest", 0);
    const [lm, lb, sr, sh] = s.t.players[0].zones.library;
    const where = () => s.note(`exile: ${s.t.players[0].zones.exile.map((i) => s.name(i)).join(', ') || 'empty'}`);
    s.put(dh, 0, {}, { pay: n(5, 'Mountain') }); s.resolveTop(); s.show('Dragonhawk resolved, trigger'); s.settle(); s.show('enter trigger resolved'); where();
    s.land(lm); s.show('exiled Mountain played');
    s.abilities('Lightning Greaves');
    s.will(/target/i, obj(s, dh), 0);
    s.use(gr, 1, 0, { pay: [] }); s.resolveTop(); s.show('Greaves equipped'); chars(s, dh);
    s.to('beginning_of_combat'); who(s); s.attack([[dh, 1], [dr, 2]]); s.show('attack trigger'); s.resolveTop(); s.show('attack trigger resolved'); where();
    dmg(s); walk(s, 'main2'); s.show('after combat'); lives(s);
    s.put(sr, 0, {}, { from: 'exile', pay: ['Mountain'] }); s.show('Sol Ring cast'); s.resolveTop(); s.show('Sol Ring resolved'); yourLands(s);
    walk(s, 'end'); s.show('end step, triggers on the stack'); who(s);
    s.will(/target/i, obj(s, 'p1'), 0);
    s.will(/nothing the engine sees/i, (x: any) => { s.note(`(the engine asks whether a card or effect lets it be cast; the play has none: answered no) "${x.text}"`); return false; }, 0); s.note('try: cast the exiled Lightning Bolt'); tried(s, () => s.put(lb, 0, {}, { from: 'exile', pay: ['Mountain'] })); s.show('after the try'); where();
    s.resolveTop(); s.show('first trigger resolved'); lives(s); s.resolveTop(); s.show('second trigger resolved'); lives(s); s.settle(); lives(s);
  },
  'R5-203': () => {
    const s = new S('R5-203', [{ battlefield: [...n(3, 'Plains'), 'Lab Dragon', 'Lab Bear', 'Lab Bear'], hand: ['Slaughter the Strong'] }, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Bear', 'Lab Elf', 'Lab Elf'] }, { battlefield: ['Lab Bear', 'Lab Bear', 'Lab Elf'] }], { turn: 6 });
    order(s);
    const [ya, yb] = perms(s, 'Lab Bear'), ob = bf(s, 'Lab Bear', 1), cb = bf(s, 'Lab Bear', 2), [c1, c2] = perms(s, 'Lab Elf', 2), [da, db] = perms(s, 'Lab Bear', 3), de = bf(s, 'Lab Elf', 3);
    counter(s, ob, '+1/+1', 3, 1); chars(s, ob);
    const sl = s.findAny('Slaughter the Strong', 0);
    s.note(`cost: ${JSON.stringify(s.cost(sl, 0, {}))}`);
    s.put(sl, 0, {}, { pay: n(3, 'Plains') }); s.show('Slaughter cast'); who(s); toAsk(s); q(s);
    const left = () => s.note(`creatures: ${s.t.players.map((p) => `${p.name} ${p.zones.battlefield.filter((i) => !/Plains/.test(s.name(i))).length}`).join(', ')}`);
    s.reply({ raw: [ya, yb] }); left(); q(s);
    s.note('try: Opp keeps the 5/5 Lab Bear'); s.reply({ raw: [ob] }); q(s);
    if (s.snap?.pending?.seat === 1) { s.note('Opp keeps nothing'); s.reply({ raw: [] }); q(s); }
    left(); s.note('Cara keeps all three'); if (s.snap?.pending?.seat === 2) { s.reply({ raw: [cb, c1, c2] }); q(s); }
    left(); s.note('try: Dani keeps all three'); if (s.snap?.pending?.seat === 3) { s.reply({ raw: [da, db, de] }); q(s); }
    if (s.snap?.pending?.seat === 3) { s.note('Dani keeps Lab Bear A and Lab Elf'); s.reply({ raw: [da, de] }); }
    s.replies(); s.show('after resolution'); for (const k of [0, 1, 2, 3]) zone(s, 'graveyard', k); s.note(`Bear A of Dani ${s.zoneOf(da)}, Bear B ${s.zoneOf(db)}`);
  },
  'R5-204': () => {
    const s = new S('R5-204', [{ battlefield: ['Forest', 'Forest', 'Lab Relic'], hand: ['Masked Vandal'], graveyard: ['Sol Ring'] }, { battlefield: ['Lab Relic'] }, { battlefield: ['Sol Ring', 'Mountain'], hand: ['Lightning Bolt'] }, { battlefield: ['Lab Shrine'] }], { turn: 5 });
    order(s);
    const csol = bf(s, 'Sol Ring', 2), mv = s.findAny('Masked Vandal', 0), gsol = s.findAny('Sol Ring', 0, 'graveyard');
    s.will(/target/i, obj(s, csol), 0);
    s.put(mv, 0, {}, { pay: ['Forest', 'Forest'] }); s.resolveTop(); s.show('Vandal resolved, trigger'); zone(s, 'graveyard'); zone(s, 'exile');
    hold(s, 2); s.pass(); s.pass(); who(s);
    s.will(/target/i, obj(s, mv), 2);
    s.put('Lightning Bolt', 2, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.resolveTop(); s.show('Bolt resolved'); zone(s, 'graveyard'); lower(s, 2);
    toAsk(s); s.show('trigger resolving'); q(s);
    if (s.question?.kind === 'may') { s.reply(true); q(s); }
    if (!s.snap?.pending) s.note('RUNNER: after "yes" no choice of card was offered (Masked Vandal, the only creature card there, was exiled by itself), so choosing Sol Ring could not be tried'); if (s.snap?.pending) { s.note('try: exile Sol Ring from your graveyard'); s.reply({ raw: [gsol] }); s.show('after the try'); q(s); }
    if (s.snap?.pending) { s.note('exile Masked Vandal'); s.reply({ raw: [mv] }); }
    s.replies(); s.settle(); s.show('end'); zone(s, 'exile'); zone(s, 'graveyard'); zone(s, 'exile', 2); zone(s, 'graveyard', 2);
  },
  'R5-205': () => {
    const s = new S('R5-205', [{ battlefield: ['Bumi, Unleashed', ...n(3, 'Forest'), 'Plains', 'Plains', 'Mountain'], hand: ['Badgermole Cub', 'Cataclysmic Gearhulk'] }, { battlefield: ['Lab Bear', 'Lab Elf', 'Lab Relic', 'Lab Shrine'] }, { battlefield: ['Lab Dragon', 'Lab Relic', 'Sol Ring'] }, { battlefield: ['Lab Bear'] }], { turn: 7 });
    s.will(/Plains attacks whom/i, 'Opp'); order(s); for (const k of [1, 2, 3]) noblock(s, k); deals(s);
    const bumi = bf(s, 'Bumi, Unleashed'), [pa, pb] = perms(s, 'Plains'), mt = bf(s, 'Mountain'), [fa, fb2, fc] = perms(s, 'Forest');
    s.note(`Plains A ${pa}, Plains B ${pb}`);
    const cub = s.findAny('Badgermole Cub', 0), gh = s.findAny('Cataclysmic Gearhulk', 0);
    s.will(/target/i, obj(s, pa), 0);
    s.put(cub, 0, {}, { pay: ['Forest', 'Forest'] }); s.resolveTop(); s.show('Cub resolved, trigger'); s.settle(); s.show('earthbend resolved'); chars(s, pa);
    for (const [i, c] of [[pa, 'W'], [pb, 'W'], [mt, 'R'], [fc, 'G']]) { mana(s, i, c); s.note(`stack size ${s.snap?.stack.items.length ?? 0}`); floating(s); }
    const o = bf(s, 'Lab Bear', 1), oe = bf(s, 'Lab Elf', 1), or = bf(s, 'Lab Relic', 1), osh = bf(s, 'Lab Shrine', 1), cdr = bf(s, 'Lab Dragon', 2), crel = bf(s, 'Lab Relic', 2), cso = bf(s, 'Sol Ring', 2), db = bf(s, 'Lab Bear', 3);
    const wish = [[gh, bumi], [or, o, osh], [cso, cdr], [db]];
    for (const k of [0, 1, 2, 3]) s.will(/./, (x: any) => { q(s); let g: string[] = x.among.filter((i: string) => wish[k].includes(i)); if (k === 0 && /artifact/i.test(x.text) && !/creature/i.test(x.text)) g = g.filter((i) => i === gh); if (k === 0 && /creature/i.test(x.text) && !/artifact/i.test(x.text)) g = g.filter((i) => i === bumi); return g.slice(0, x.max); }, k, true);
    s.put(gh, 0, {}, { pay: [] }); floating(s); s.show('Gearhulk cast'); s.rules = s.rules.filter((r) => String(r.when) !== '/./'); 
    for (const k of [0, 1, 2, 3]) s.will(/./, (x: any) => { q(s); let g: string[] = (x.among ?? []).filter((i: string) => wish[k].includes(i)); if (k === 0 && /artifact/i.test(x.text) && !/creature/i.test(x.text)) g = g.filter((i) => i === gh); if (k === 0 && /creature/i.test(x.text) && !/artifact/i.test(x.text)) g = g.filter((i) => i === bumi); return g.slice(0, x.max); }, k, true);
    s.resolveTop(); s.show('Gearhulk resolved, trigger'); s.settle(); s.show('trigger resolved'); for (const k of [0, 1, 2, 3]) zone(s, 'graveyard', k); chars(s, pa);
    s.rules = s.rules.filter((r) => String(r.when) !== '/./');
    s.to('beginning_of_combat'); who(s); s.attack([bumi], 2); s.show('Bumi attacks'); lives(s); who(s);
    toAsk(s); s.show("Bumi's trigger resolved"); yourLands(s); chars(s, bumi); chars(s, pa); who(s); q(s);
    s.note('try: attack with Cataclysmic Gearhulk'); if (s.snap?.pending) { s.reply({ raw: [gh] }); s.show('after the try'); q(s); }
    s.note('now attack Opp with Plains A only'); if (s.snap?.pending) { s.reply({ raw: [pa] }); q(s); } if (/attack whom/i.test((s.question as any)?.text ?? '')) s.reply('All attack Opp');
    s.settle(); s.show('after the Plains A attack'); lives(s); chars(s, pa); who(s);
  },
  'R5-206': () => {
    const s = new S('R5-206', [{ battlefield: n(7, 'Forest'), hand: ['Champions of the Perfect', "Archdruid's Charm", 'Llanowar Elves'] }, { battlefield: n(4, 'Forest'), hand: ['Champions of the Perfect', 'Llanowar Elves', "Archdruid's Charm"], library: ['Forest'] }, {}], { turn: 5 });
    order(s);
    s.note("setup: so that Opp's Champions has really exiled Opp's Llanowar Elves, Opp casts it in Opp's own turn 5 with four Forests (one Forest is taken away by hand afterwards); then the game goes on to your turn 7 (you draw a card on the way)");
    const oc = s.findAny('Champions of the Perfect', 1), oel = s.findAny('Llanowar Elves', 1);
    startAt(s, 5, 1, 'draw'); goMain(s);
    s.will(/exile|Elf|behold/i, obj(s, oel), 1);
    s.put(oc, 1, {}, { pay: n(4, 'Forest') }); s.settle(); s.show('Opp has cast Champions'); zone(s, 'exile', 1);
    const gone = perms(s, 'Forest', 1)[0]; s.setup({ type: 'move', seat: 1, iids: [gone], to: 'exile' });
    goTurn(s, 7, 'main1'); s.setup({ type: 'tap', seat: 1, iids: perms(s, 'Forest', 1), tapped: false }); s.note('setup: Opp\'s three Forests are set untapped, as the setup says (they were tapped for the Champions cast on turn 5)'); s.show('your turn 7'); hands(s);
    const mc = s.findAny('Champions of the Perfect', 0, 'hand'), ch = s.findAny("Archdruid's Charm", 0), el = s.findAny('Llanowar Elves', 0, 'hand'), och = s.findAny("Archdruid's Charm", 1), lf = s.t.players[1].zones.library.find((i) => s.name(i) === 'Forest')!;
    s.abilities('Champions of the Perfect');
    s.note(`cost: ${JSON.stringify(s.cost(mc, 0, {}))}`);
    s.will(/exile|Elf|behold/i, obj(s, el), 0);
    s.put(mc, 0, {}, { pay: n(4, 'Forest') }); s.show('Champions cast'); zone(s, 'exile'); hands(s); s.resolveTop(); s.settle(); s.show('Champions resolved'); hands(s);
    s.will(/choose one/i, word(s, /land card/i), 1);
    s.will(/target/i, (x: any) => { q(s); const t = x.among.find((i: string) => i === mc); const u = x.among.find((i: string) => i === oc); return x.max >= 2 ? [mc, oc] : [t ?? u]; }, 0, true);
    s.put(ch, 0, {}, { pay: n(3, 'Forest'), modes: [1] }); s.show('your Charm cast'); hands(s);
    hold(s, 1); s.pass(); who(s);
    s.will(/search|library|find|card/i, (x: any) => { q(s); return [x.among.find((i: string) => s.name(i) === 'Forest')]; }, 1);
    s.put(och, 1, {}, { pay: n(3, 'Forest'), modes: [0] }); s.show("Opp's Charm cast"); lower(s, 1); s.resolveTop(); s.show("Opp's Charm resolved"); zone(s, 'hand', 1); hands(s);
    s.resolveTop(); s.show('your Charm resolved'); chars(s, mc); zone(s, 'graveyard', 1); hands(s); s.settle(); s.show('trigger resolved'); zone(s, 'exile'); zone(s, 'exile', 1); hands(s); chars(s, mc);
  },
  'R5-207': () => {
    const s = new S('R5-207', [{ battlefield: ['Zendikar Resurgent', 'Lab Dragon', 'Forest', 'Forest', 'Island'], hand: ["Rishkar's Expertise"], library: ['Eternal Witness', 'Mountain', 'Forest', 'Sol Ring', 'Lightning Bolt', 'Island'] }, {}], { turn: 9 });
    order(s);
    const re = s.findAny("Rishkar's Expertise", 0), wit = s.findAny('Eternal Witness', 0, 'library');
    for (const i of [...perms(s, 'Forest'), bf(s, 'Island')]) { mana(s, i, s.name(i) === 'Island' ? 'U' : 'G'); s.note(`stack size ${s.snap?.stack.items.length ?? 0}`); floating(s); }
    s.put(re, 0, {}, { pay: [] }); floating(s); s.show('Expertise cast');
    s.will(/cast|free|without paying/i, (x: any) => { q(s); return x.kind === 'may' ? true : [wit]; }, 0, true);
    s.will(/target|return/i, (x: any) => { q(s); return x.kind === 'may' ? true : [re]; }, 0, true);
    toAsk(s); s.show('during the resolution'); q(s);
    s.replies(); s.show('Expertise finished'); hands(s); zone(s, 'graveyard');
    s.resolveTop(); s.show('top of stack resolved'); hands(s); s.resolveTop(); s.show('next resolved'); hands(s); zone(s, 'graveyard'); s.settle(); s.show('end'); hands(s); zone(s, 'graveyard');
  },
  'R5-208': () => {
    const s = new S('R5-208', [{ battlefield: ['Sephiroth, Fabled SOLDIER', 'Lab Elf', 'Lab Elf', 'Lab Elf', 'Mountain'], hand: ['Lightning Bolt'], library: ['Lab Dragon', 'Sol Ring', 'Lab Relic'] }, { battlefield: ['Lab Elf', 'Lab Elf', 'Lab Bear'] }], { turn: 9 });
    order(s); deals(s);
    const se = s.t.players[0].zones.battlefield[0], [ea, eb, ec] = perms(s, 'Lab Elf'), [x, y] = perms(s, 'Lab Elf', 1), bear = bf(s, 'Lab Bear', 1);
    s.will(/sacrifice/i, (z: any) => { q(s); return z.kind === 'may' ? true : [ea]; }, 0, true);
    s.will(/target|opponent|which player/i, obj(s, 'p1'), 0, true);
    s.to('beginning_of_combat'); s.attack([se, eb, ec], 1); s.show('attack trigger'); s.resolveTop(); s.show('attack trigger resolved'); hands(s); s.resolveTop(); s.show('death trigger resolved'); lives(s);
    s.block([[x, se], [y, eb]]); s.show('blocks'); walk(s, 'combat_damage'); s.show('combat damage, triggers on the stack'); lives(s);
    for (const k of [2, 3, 4]) { s.resolveTop(); s.show(`resolution ${k}`); lives(s); chars(s, se); }
    s.note(`Sephiroth card: ${JSON.stringify(s.t.cards[se])}`);
    s.settle(); walk(s, 'main2'); who(s); s.show('postcombat');
    s.rules = s.rules.filter((r) => String(r.when) !== String(/target|opponent|which player/i));
    s.will(/Lightning Bolt/i, obj(s, bear), 0);
    s.will(/target|opponent|which player/i, obj(s, 'p1'), 0, true);
    s.put('Lightning Bolt', 0, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.resolveTop(); s.show('Bolt resolved'); lives(s); s.note(`stack size ${s.snap?.stack.items.length ?? 0}`); s.settle(); s.show('trigger resolved'); lives(s); chars(s, se);
  },
  'R5-209': () => {
    const s = new S('R5-209', [{ battlefield: ['Forest', 'Forest', 'Plains', 'Plains', 'Island'], hand: ['Commander Spock', 'Forest'], library: ['Temple of Mystery', 'Sol Ring', 'Lab Bear'] }, {}], { turn: 6 });
    order(s);
    const sp = s.findAny('Commander Spock', 0), hf = s.findAny('Forest', 0, 'hand'), tm = s.findAny('Temple of Mystery', 0, 'library'), so = s.findAny('Sol Ring', 0, 'library');
    const top = () => s.note(`library top: ${s.t.players[0].zones.library.slice(0, 3).map((i) => s.name(i)).join(', ')}; bottom: ${s.name(s.t.players[0].zones.library.at(-1)!)}`);
    s.note(`cost: ${JSON.stringify(s.cost(sp, 0, {}))}`);
    s.put(sp, 0, {}, { pay: ['Forest', 'Forest', 'Plains', 'Plains', 'Island'] }); s.resolveTop(); s.show('Spock resolved, trigger'); who(s);
    s.will(/scry/i, (x: any) => { q(s); s.note(`cards shown: ${(x.cards ?? []).map((i: string) => s.name(i)).join(', ')}`); return x.kind === 'order_library' ? { top: [], away: x.cards } : true; }, 0, true);
    s.will(/battlefield|Temple|reveal/i, (x: any) => { q(s); return x.kind === 'may' ? true : x.kind === 'choose_option' ? 0 : [tm]; }, 0, true);
    toAsk(s); q(s); s.note(`other seat private question: ${JSON.stringify(s.snap?.private?.['1']?.question ?? null)}`);
    s.replies(); s.show('Spock trigger resolved'); hands(s); top(); chars(s, tm);
    toAsk(s); if (s.snap?.pending) { q(s); s.note(`Opp's private view: ${JSON.stringify(s.snap?.private?.['1'] ?? null).slice(0, 300)}`); s.replies(); } s.settle(); s.show('scry resolved'); top(); hands(s);
    s.land(hf); s.settle(); s.show('Forest played'); hands(s); yourLands(s); top();
  },
  'R5-210': () => {
    const s = new S('R5-210', [{ battlefield: ['The Irencrag', 'Swamp'], hand: ["Sheoldred's Edict"], library: ['Lab Bear'] }, { battlefield: ['Unstoppable Slasher', 'Lab Bear'], library: ['Lab Elf'] }], { turn: 6 });
    order(s);
    const sl = bf(s, 'Unstoppable Slasher', 1), ob = bf(s, 'Lab Bear', 1), ir = bf(s, 'The Irencrag');
    s.setup({ type: 'tap', seat: 1, iids: [ob], tapped: true }); beast(s);
    const ed = s.findAny("Sheoldred's Edict", 0);
    s.note(`cost: ${JSON.stringify(s.cost(ed, 0, {}))}`);
    s.abilities("Sheoldred's Edict");
    s.put(ed, 0, {}, { pay: ['The Irencrag', 'Swamp'], modes: [0] }); s.show('Edict cast'); floating(s); yourLands(s);
    s.will(/sacrifice/i, (x: any) => { q(s); return [sl]; }, 1);
    toAsk(s); q(s); s.replies(); s.show('Edict resolved'); zone(s, 'graveyard', 1); s.note(`stack size ${s.snap?.stack.items.length ?? 0}`);
    s.settle(); s.show("Slasher's trigger resolved"); const back = bf(s, 'Unstoppable Slasher', 1); s.note(`the returned card: ${JSON.stringify(s.t.cards[back])}`); chars(s, back);
    s.act({ kind: 'advance', seat: 0, until: 'next_turn' }, 'ends the turn'); s.replies(); who(s); s.show("Opp's turn"); chars(s, back); chars(s, ob);
  },
  'R5-211': () => {
    const s = new S('R5-211', [{ battlefield: ['The Gitrog Monster', 'Swamp', 'Forest'], hand: ['Forest', 'Forest', 'Swamp', 'Swamp'], library: ['Lab Relic', 'Lab Bear', 'Lab Elf'] }, {}], { turn: 7 });
    order(s); s.will(/attack/i, () => [], 0, true); deals(s);
    const git = bf(s, 'The Gitrog Monster'), bsw = bf(s, 'Swamp');
    const [h1, h2] = s.t.players[0].zones.hand.filter((i) => s.name(i) === 'Forest'), [w1, w2] = s.t.players[0].zones.hand.filter((i) => s.name(i) === 'Swamp');
    const lands = () => s.note(`your battlefield: ${s.t.players[0].zones.battlefield.map((i) => s.name(i)).join(', ')}`);
    s.will(/sacrifice|Gitrog/i, (x: any) => { q(s); return x.kind === 'may' || x.kind === 'pay' ? true : x.kind === 'choose_option' ? 0 : [bsw]; }, 0, true);
    startAt(s, 7, 0, 'untap'); s.act({ kind: 'advance', seat: 0, until: 'upkeep' }, 'goes to upkeep'); who(s); s.show('upkeep, trigger');
    s.resolveTop(); s.show('Gitrog trigger resolved'); zone(s, 'graveyard'); hands(s); s.resolveTop(); s.show('draw trigger resolved'); hands(s); who(s);
    goMain(s); hands(s);
    s.land(h1); s.settle(); s.land(w1); s.settle(); s.show('two lands played'); hands(s);
    s.note('try: a third land'); s.land(h2); s.show('after the try'); lands();
    s.act({ kind: 'advance', seat: 0, until: 'next_turn' }, 'ends the turn'); s.replies(); who(s);
    s.note('Opp takes a turn'); 
    s.rules = s.rules.filter((r) => !String(r.when).includes('Gitrog'));
    s.will(/sacrifice|Gitrog/i, (x: any) => { q(s); return x.kind === 'may' || x.kind === 'pay' ? false : x.kind === 'choose_option' ? (x.options.findIndex((o: string) => /no|don|Gitrog/i.test(o))) : []; }, 0, true);
    for (let i = 0; i < 6 && !(s.t.activeSeat === 0 && s.t.step === 'upkeep') && !s.crashed; i++) { s.act({ kind: 'advance', seat: s.t.activeSeat, until: s.t.activeSeat === 0 ? 'upkeep' : 'next_turn' }, 'goes on'); who(s); }
    s.show('your next upkeep'); const before = s.t.players[0].zones.hand.length; hands(s);
    s.resolveTop(); s.show('Gitrog trigger resolved'); zone(s, 'graveyard'); hands(s); s.note(`stack size ${s.snap?.stack.items.length ?? 0}`); s.settle(); goMain(s); hands(s); lands();
    const rest = s.t.players[0].zones.hand;
    const f = rest.find((i) => s.name(i) === 'Forest')!, w = rest.find((i) => s.name(i) === 'Swamp')!;
    s.land(f); s.settle(); s.show('Forest played'); s.note('try: play the Swamp'); s.land(w); s.show('after the try'); hands(s); lands();
  },
  'R5-212': () => { for (const X of [1, 2]) {
    const s = new S(X === 1 ? 'R5-212' : 'R5-212 (second stage: the same line, trying X=2)', [{ battlefield: ['Incinerator of the Guilty', ...n(5, 'Swamp')], hand: ['Archpriest of Shadows'], graveyard: ['Colossal Grave-Reaver'], library: ['Sol Ring', 'Forest', 'Llanowar Elves'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }], { turn: 9 });
    const od = bf(s, 'Lab Dragon', 1); s.setup({ type: 'tap', seat: 1, iids: [od], tapped: true });
    order(s, /evidence/i, /Grave|graveyard|return|reanimat/i); noblock(s); deals(s);
    const inc = bf(s, 'Incinerator of the Guilty'), ap = s.findAny('Archpriest of Shadows', 0), gr = s.findAny('Colossal Grave-Reaver', 0, 'graveyard'), so = s.findAny('Sol Ring', 0, 'library');
    s.will(/target/i, obj(s, inc), 0);
    s.put(ap, 0, {}, { pay: n(5, 'Swamp') }); s.resolveTop(); s.show('Archpriest resolved, backup trigger'); s.settle(); s.show('backup resolved'); chars(s, inc);
    s.will(/target|graveyard/i, obj(s, gr), 0);
    s.to('beginning_of_combat'); s.attack([inc], 1); dmg(s); s.show('combat damage, triggers'); lives(s);
    s.resolveTop(); s.show('top trigger resolved'); zone(s, 'graveyard'); s.note(`stack size ${s.snap?.stack.items.length ?? 0}`);
    for (let k = 0; k < 3 && s.snap?.stack.items.length > 1 && !s.snap?.pending; k++) { s.resolveTop(); s.show('next trigger resolved'); zone(s, 'graveyard'); }
    s.note(`Llanowar Elves in ${s.zoneOf(s.findAny('Llanowar Elves', 0))}`);
    toAsk(s); q(s);
    if (s.question?.kind === 'may') { s.reply(true); q(s); }
    if (s.question?.kind === 'number') { s.note(`X=${X}`); s.reply(X); s.show(`after X=${X}`); q(s); }
    if (X === 2) {
      if (s.snap?.pending) { s.note('try: exile Sol Ring'); s.reply({ raw: [so] }); q(s); }
      if (s.snap?.pending) { s.note('try: exile Sol Ring and Forest'); s.reply({ raw: (s.question as any).among }); q(s); }
      if (s.snap?.pending) { s.note('try: exile nothing'); s.reply({ raw: [] }); q(s); }
      s.show('after the X=2 tries'); zone(s, 'exile'); zone(s, 'graveyard'); s.note(`stack size ${s.snap?.stack.items.length ?? 0}`); continue;
    }
    if (s.snap?.pending) { s.note('exiling Sol Ring'); s.reply({ raw: [so] }); q(s); }
    s.show('evidence resolved'); zone(s, 'exile'); zone(s, 'graveyard'); s.note(`stack size ${s.snap?.stack.items.length ?? 0}`); chars(s, inc);
    s.settle(); s.show('damage trigger resolved'); lives(s); zone(s, 'graveyard', 1); zone(s, 'graveyard'); chars(s, inc);
  } },
  'R5-213': () => {
    const s = new S('R5-213', [{ battlefield: ['Nissa, Who Shakes the World', 'Forest', 'Mountain'], hand: ['Sakura-Tribe Elder', 'Eternal Witness'], graveyard: ['Lightning Bolt'], library: ['Lab Bear'] }, {}], { turn: 6 });
    order(s); noblock(s); deals(s);
    const ni = bf(s, 'Nissa, Who Shakes the World'), fo = bf(s, 'Forest'), mt = bf(s, 'Mountain'), bo = s.findAny('Lightning Bolt', 0, 'graveyard');
    counter(s, ni, 'loyalty', 5 - (s.t.cards[ni].counters.loyalty ?? 0));
    mana(s, fo, 'G'); s.note(`stack size ${s.snap?.stack.items.length ?? 0}`); floating(s);
    s.put('Sakura-Tribe Elder', 0, {}, { pay: [] }); floating(s); s.resolveTop(); s.show('Elder resolved');
    s.abilities('Nissa, Who Shakes the World');
    s.will(/target/i, obj(s, fo), 0);
    s.use(ni, 1, 0, { pay: [] }); s.resolveTop(); s.show('+1 resolved'); chars(s, fo); chars(s, ni);
    s.to('beginning_of_combat'); s.attack([fo], 1); s.show('Forest attacks'); chars(s, fo); s.block([]); walk(s, 'main2'); s.show('after damage'); lives(s); floating(s);
    mana(s, fo, 'G'); floating(s); mana(s, mt, 'R'); floating(s);
    s.will(/target|return/i, (x: any) => { q(s); return x.kind === 'may' ? true : [bo]; }, 0, true);
    s.put('Eternal Witness', 0, {}, { pay: [] }); floating(s); s.resolveTop(); s.show('Witness resolved'); s.settle(); s.show('trigger resolved'); hands(s); zone(s, 'graveyard'); floating(s);
  },
  'R5-214': () => {
    const s = new S('R5-214', [{ battlefield: ['Hellkite Charger', 'Lab Bear', 'Llanowar Elves', ...n(6, 'Mountain')], library: ['Lab Relic'] }, {}, {}], { turn: 9 });
    order(s); noblock(s, 1); noblock(s, 2); deals(s);
    const hk = bf(s, 'Hellkite Charger'), bear = bf(s, 'Lab Bear'), elf = bf(s, 'Llanowar Elves');
    s.to('beginning_of_combat'); who(s); s.attack([[hk, 1], [bear, 2]]); s.show('attack, trigger'); yourLands(s); s.note(`asked at this point: ${s.snap?.pending?.text ?? 'nothing'}`);
    toAsk(s); q(s); s.show('during resolution'); if (s.snap?.pending) s.reply(true);
    s.show('after paying (the engine goes on by itself while nobody has anything to do)'); yourLands(s); lives(s); who(s); floating(s); q(s);
    s.note('additional combat phase: both attack Cara'); if (s.snap?.pending) s.reply({ raw: [hk, bear] }); q(s); if (/attack whom/i.test((s.question as any)?.text ?? '')) s.reply('All attack Cara');
    s.show('second attack'); who(s); combatState(s); yourLands(s);
    toAsk(s); q(s); if (s.snap?.pending) { s.note('you do not pay'); s.reply(false); } s.replies(); s.settle(); s.show('after the second combat'); lives(s); yourLands(s); who(s);
  },
  'R5-215': () => {
    const s = new S('R5-215', [{ battlefield: ['Wall of Tears', 'Angelic Wall', 'Brave the Sands'] }, { battlefield: ['Lab Bear', 'Lab Bear', 'Lab Elf', 'Lab Dragon'] }, {}, {}], { turn: 7 });
    order(s); deals(s);
    const [a, b] = perms(s, 'Lab Bear', 1), elf = bf(s, 'Lab Elf', 1), dr = bf(s, 'Lab Dragon', 1), wt = bf(s, 'Wall of Tears'), aw = bf(s, 'Angelic Wall');
    s.note(`Bear A ${a}, Bear B ${b}`);
    startAt(s, 7, 1, 'draw'); goMain(s);
    s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [[a, 0], [b, 0], [elf, 0], [dr, 3]].map(([iid, defender]) => ({ iid, defender })) }, 'attacks: Bear A, Bear B, Lab Elf → You; Lab Dragon → Dani'); s.show('attacks'); combatState(s); who(s); q(s);
    s.note('both Walls are named as blockers; then each is asked which attacker'); if (s.snap?.pending) s.reply({ raw: [wt, aw] }); q(s);
    let tw = false, ta = false;
    for (let k = 0; k < 6 && s.snap?.pending && /block/i.test((s.question as any).text); k++) {
      const x: any = s.question;
      if (x.text.includes('Wall of Tears') && !tw) { tw = true; s.note('try: Wall of Tears blocks all three'); s.reply({ raw: [a, b, elf] }); s.show('after the try'); q(s); if ((s.question as any)?.text.includes('Wall of Tears')) { s.note('Wall of Tears blocks both Bears'); s.reply({ raw: [a, b] }); q(s); } }
      else if (x.text.includes('Angelic Wall') && !ta) { ta = true; s.note('extra try (the expect speaks of it): Angelic Wall blocks Lab Dragon'); s.reply({ raw: [dr] }); q(s); if ((s.question as any)?.text.includes('Angelic Wall')) { s.note('Angelic Wall blocks Lab Elf'); s.reply({ raw: [elf] }); q(s); } }
      else { q(s); break; }
    }
    s.show('after blocks, triggers'); combatState(s);
    resolveStay(s); s.show('first trigger resolved'); zone(s, 'hand', 1); resolveStay(s); s.show('second trigger resolved'); zone(s, 'hand', 1);
    s.will(/assign|damage/i, (x: any) => { q(s); s.note(`parts ${x.parts?.map((p: any) => p.label).join(' | ')} preset ${x.preset?.join('/')}`); return x.kind === 'divide' ? x.preset : 0; }, 1, true);
    walk(s, 'combat_damage'); s.show('combat damage'); lives(s); zone(s, 'graveyard'); zone(s, 'hand', 1);
    if (s.t.step !== 'end_of_combat') walk(s, 'end_of_combat'); s.show('end of combat step begins'); who(s); s.settle(); s.show('end of combat triggers resolved'); zone(s, 'hand', 1); zone(s, 'graveyard'); lives(s); who(s);
  },
  'R5-216': () => {
    const s = new S('R5-216', [{ battlefield: ['Call the Spirit Dragons', 'Dragonlord Dromoka', 'Scion of the Ur-Dragon', 'Smaug, Wicked Worm', 'Drakuseth, Maw of Flames', 'Beledros Witherbloom'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }], { turn: 10 });
    order(s, /Pest|Beledros/i, /Spirit|Dragon.*counter|\+1\/\+1|color/i);
    const drom = bf(s, 'Dragonlord Dromoka'), sci = bf(s, 'Scion of the Ur-Dragon'), sm = bf(s, 'Smaug, Wicked Worm'), dra = bf(s, 'Drakuseth, Maw of Flames'), bel = bf(s, 'Beledros Witherbloom');
    s.act({ kind: 'hold', seat: 1, mode: 'all' }, 'Opp raises a hand');
    startAt(s, 10, 0, 'untap'); s.act({ kind: 'advance', seat: 0, until: 'upkeep' }, 'upkeep begins'); s.replies(); who(s); s.show('upkeep, triggers');
    if (s.snap?.stack.priority === 0) s.act({ kind: 'pass', seat: 0 }, 'pass'); who(s);
    s.note('try: Opp casts Swords to Plowshares on Scion'); s.will(/target/i, obj(s, sci), 1); tried(s, () => s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] })); s.show('after the try'); zone(s, 'hand', 1);
    const by: [RegExp, string][] = [[/white/i, drom], [/blue/i, sci], [/black/i, sm], [/red/i, dra], [/green/i, bel]];
    s.will(/./, (x: any) => { q(s); const m = by.find(([r]) => r.test(x.text)); return m ? [m[1]] : x.among?.slice(0, x.max) ?? 0; }, 0, true);
    lower(s, 1); s.resolveTop(); s.show('Call trigger resolved'); all(s); lives(s); s.note(`phase ${s.t.phase}; stack size ${s.snap?.stack.items.length ?? 0}; Pests ${toks(s, 'Pest').length}; players ${s.t.players.map((p: any) => `${p.name}${p.lost ? ' LOST' : ''}`).join(', ')}`);
  },
  'R5-217': () => {
    const s = new S('R5-217', [{ battlefield: ['Skullclamp', 'Lab Bear', 'Forest'], exile: ['Greater Gargadon'], library: ['Lab Relic', 'Lab Elf', 'Lab Dragon'] }, { battlefield: ['It That Betrays'] }], { turn: 8 });
    order(s); noblock(s);
    const sk = bf(s, 'Skullclamp'), bear = bf(s, 'Lab Bear'), fo = bf(s, 'Forest'), gg = s.findAny('Greater Gargadon', 0, 'exile'), itb = bf(s, 'It That Betrays', 1);
    counter(s, gg, 'time', 2); const gc = () => s.note(`Gargadon: ${s.zoneOf(gg)} counters ${JSON.stringify(s.t.cards[gg].counters)}`); gc();
    s.abilities('Skullclamp'); s.abilities('Greater Gargadon');
    s.will(/target/i, obj(s, bear), 0);
    s.use(sk, 2, 0, { pay: ['Forest'] }); s.resolveTop(); s.show('equipped'); chars(s, bear);
    s.will(/sacrifice/i, obj(s, bear), 0);
    s.use(gg, 1, 0, { zone: 'exile', pay: [] }); s.show('ability and triggers'); gc(); hands(s);
    s.resolveTop(); s.show('top resolved'); gc(); hands(s); s.resolveTop(); s.show('next resolved'); gc(); hands(s); chars(s, sk); s.resolveTop(); s.show('next resolved'); gc(); hands(s); s.settle(); gc();
    s.will(/sacrifice/i, obj(s, fo), 0);
    s.will(/cast/i, yes(s), 0);
    s.use(gg, 1, 0, { zone: 'exile', pay: [] }); s.show('second activation, triggers'); chars(s, fo); gc();
    s.resolveTop(); s.show('top resolved'); gc(); chars(s, fo); s.resolveTop(); s.show('next resolved'); gc(); chars(s, fo); hands(s); s.resolveTop(); s.show('next resolved'); gc(); s.settle(); s.show('all resolved'); gc(); chars(s, gg); hands(s);
    s.to('beginning_of_combat'); who(s); s.attack([gg], 1); s.show('Gargadon attacks'); dmg(s); s.settle(); s.show('after damage'); lives(s);
  },
  'R5-218': () => {
    const s = new S('R5-218', [{ battlefield: ['Sol Ring', ...n(5, 'Mountain')], hand: ['Sandstone Oracle', 'Lab Bear', 'Lab Elf'], library: ['Lab Relic', 'Lab Dragon', 'Lab Shrine', 'Lab Blade', 'Lab Bolt'] }, { hand: n(3, 'Forest') }, { battlefield: ['Mountain'], hand: ['Lightning Bolt', ...n(5, 'Forest')] }, { hand: ['Forest'] }], { turn: 7 });
    order(s);
    const so = s.findAny('Sandstone Oracle', 0);
    s.note(`cost: ${JSON.stringify(s.cost(so, 0, {}))}`);
    s.will(/opponent|player|choose/i, obj(s, 'p2'), 0);
    s.put(so, 0, {}, { pay: ['Sol Ring', ...n(5, 'Mountain')] }); s.resolveTop(); s.show('Oracle resolved, trigger'); who(s); hands(s); s.note(`asked: ${s.snap?.pending?.text ?? 'nothing'}`);
    hold(s, 2); s.pass(); s.pass(); who(s);
    s.will(/target/i, obj(s, 'p1'), 2);
    s.put('Lightning Bolt', 2, {}, { pay: ['Mountain'] }); s.show('Bolt cast'); s.resolveTop(); s.show('Bolt resolved'); lives(s); hands(s); lower(s, 2);
    toAsk(s); q(s); s.replies(); s.settle(); s.show('trigger resolved'); hands(s);
  },
  'R5-219': () => {
    const s = new S('R5-219', [{ battlefield: ['Island', 'Mountain'], hand: ['Izzet Charm'] }, { battlefield: [...n(4, 'Forest'), 'Island', 'Island'], hand: ['Llanowar Elves', 'Cultivate'], library: ['Plains', 'Swamp'] }], { turn: 6 });
    order(s);
    const iz = s.findAny('Izzet Charm', 0), el = s.findAny('Llanowar Elves', 1), cu = s.findAny('Cultivate', 1);
    startAt(s, 6, 1, 'draw'); goMain(s); hold(s, 0);
    s.abilities('Izzet Charm');
    s.put(el, 1, {}, { pay: ['Forest'] }); s.show('Elves cast'); if (s.snap?.stack.priority === 1) s.act({ kind: 'pass', seat: 1 }, 'pass'); who(s);
    s.note('try: Izzet Charm, counter mode, on Llanowar Elves'); s.will(/target/i, obj(s, el), 0); tried(s, () => s.put(iz, 0, {}, { pay: ['Island', 'Mountain'], modes: [0] })); s.show('after the try'); hands(s);
    s.rules = []; order(s);
    s.resolveTop(); s.show('Elves resolved');
    s.put(cu, 1, {}, { pay: n(3, 'Forest') }); s.show('Cultivate cast'); if (s.snap?.stack.priority === 1) s.act({ kind: 'pass', seat: 1 }, 'pass'); who(s);
    s.will(/target/i, (x: any) => obj(s, x.among.find((i: string) => s.label(i) === 'Cultivate'))(x), 0);
    s.put(iz, 0, {}, { pay: ['Island', 'Mountain'], modes: [0] }); s.show('Charm cast'); s.note(`asked: ${s.snap?.pending?.text ?? 'nothing'}`);
    const libBefore = s.t.players[1].zones.library.join();
    s.will(/pay/i, (x: any) => { s.note(`question ${x.kind} "${x.text}" costs ${x.costs} mana ${JSON.stringify(x.mana)} asked of ${s.t.players[s.snap!.pending!.seat].name}`); return false; }, 1);
    toAsk(s); q(s); yourLands(s, 1); s.replies(); s.show('Charm resolved'); zone(s, 'graveyard', 1); zone(s, 'graveyard'); hands(s); yourLands(s, 1); s.note(`Opp library order unchanged: ${libBefore === s.t.players[1].zones.library.join()}; stack size ${s.snap?.stack.items.length ?? 0}`);
  },
  'R5-220': () => {
    const s = new S('R5-220', [{ battlefield: ['Bow of Nylea', 'Vorinclex, Monstrous Raider', ...n(4, 'Forest')], hand: ['Biosynthic Burst'] }, { battlefield: ['Bow of Nylea', 'Birds of Paradise', 'Lab Bear', 'Forest', 'Forest'] }], { turn: 8 });
    order(s); deals(s);
    const bow = bf(s, 'Bow of Nylea'), obow = bf(s, 'Bow of Nylea', 1), vor = bf(s, 'Vorinclex, Monstrous Raider'), birds = bf(s, 'Birds of Paradise', 1), bear = bf(s, 'Lab Bear', 1), bb = s.findAny('Biosynthic Burst', 0);
    s.abilities('Bow of Nylea');
    s.will(/mode|choose/i, word(s, /damage/i), 0);
    s.will(/target/i, (x: any) => { s.note(`offered targets: ${(x.among ?? []).map((i: string) => s.label(i)).join(', ')}`); return [birds]; }, 0);
    s.use(bow, 1, 0, { pay: ['Forest', 'Forest'] }); s.show('your Bow activated'); chars(s, bow);
    hold(s, 1); s.pass(); who(s);
    s.will(/mode|choose/i, word(s, /life/i), 1);
    s.use(obow, 1, 1, { pay: ['Forest', 'Forest'] }); s.show("Opp's Bow activated"); lower(s, 1);
    s.resolveTop(); s.show("Opp's ability resolved"); lives(s); s.resolveTop(); s.show('your ability resolved'); zone(s, 'graveyard', 1); lives(s);
    s.to('beginning_of_combat'); s.will(/block with which/i, obj(s, bear), 1); s.will(/blocks which attacker/i, [vor], 1);
    s.attack([vor], 1); s.show('Vorinclex attacks'); if (s.t.step === 'declare_attackers') s.block([['Lab Bear', 'Vorinclex, Monstrous Raider']]); s.show('blocked'); who(s);
    s.will(/target/i, obj(s, vor), 0);
    s.put(bb, 0, {}, { pay: ['Forest', 'Forest'] }); resolveStay(s); s.show('Burst resolved'); chars(s, vor); for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, on: false }, 'lowers the hand');
    s.rules = s.rules.filter((r) => String(r.when) !== String(/^Combat damage/));
    const assign = (x: any) => { q(s); s.note(`parts ${x.parts?.map((p: any) => p.label).join(' | ')} preset ${x.preset?.join('/')} total ${x.total}`); return x.kind === 'divide' ? x.parts.map((p: any) => (/Bear/.test(p.label) ? 1 : x.total - 1)) : x.options.findIndex((o: string) => /assign|choose|my|by hand/i.test(o)); };
    s.will(/damage|assign|lethal/i, assign, 0, true);
    walk(s, 'combat_damage'); s.replies(); s.settle(); s.show('combat damage'); lives(s); chars(s, vor); zone(s, 'graveyard', 1);
  },
});
