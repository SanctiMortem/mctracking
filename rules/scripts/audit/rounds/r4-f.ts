// @ts-nocheck
// a transcript script, run with tsx
import { Stage, play } from '../stage';
import { withAllGranted } from '../../../engine/keywordAbilities';
import { altCosts } from '../../../engine/altCosts';

const n = (k: number, c: string) => Array(k).fill(c) as string[];
const lives = (s: Stage) => s.note(`life: ${s.t.players.map((p) => `${p.name} ${p.life}${p.lost ? ' (lost)' : ''} counters ${JSON.stringify(p.counters ?? p.poison ?? {})}`).join(', ')}`);
const bf = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.find((i) => s.name(i) === name || s.name(i).split(' // ').includes(name));
const perms = (s: Stage, name: string, seat = 0) => s.t.players[seat].zones.battlefield.filter((i) => s.name(i) === name);
const zone = (s: Stage, z: string, seat = 0) => s.note(`${s.t.players[seat].name} ${z}: ${s.t.players[seat].zones[z].map((i) => s.name(i)).join(', ') || 'empty'}`);
const chars = (s: Stage, iid: string) => {
  if (!iid || !s.zoneOf(iid)) { s.note('(not there)'); return; }
  const card = s.t.cards[iid];
  if (s.zoneOf(iid) !== 'battlefield') { s.note(`${s.name(iid)} is in ${s.zoneOf(iid)} counters ${JSON.stringify(card.counters)}`); return; }
  s.note(`${s.name(iid)}${card.copyOf ? ` (copy of ${s.t.defs[card.copyOf]?.name})` : ''}${card.isToken ? ' token' : ''}: ${JSON.stringify(s.chars(iid))} counters ${JSON.stringify(card.counters)}${card.tapped ? ' TAPPED' : ' untapped'} damage ${s.snap?.overlay.damage?.[iid] ?? 0} controller ${s.t.players[card.controller].name}`);
};
const hold = (s: Stage, seat = 1) => s.act({ kind: 'hold', seat, mode: 'all' }, 'raises a hand (hold all)');
const lower = (s: Stage) => { for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, on: false }, 'lowers the hand'); };
const give = (s: Stage, seat = 1) => { for (let i = 0; i < 4 && s.snap?.stack.priority !== seat; i++) { hold(s, seat); s.pass(); } hold(s, seat); s.note(`step ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`); };
const order = (s: Stage, ...res: RegExp[]) => s.will(/^Combat damage/, 'Deal combat damage', undefined, true).will(/order your/i, (q: any) => { s.note(`order question items: ${q.items.map((i) => i.label).join(' | ')}`); const rank = (l: string) => { const k = res.findIndex((r) => r.test(l)); return k < 0 ? res.length : k; }; return [...q.items].sort((a: any, b: any) => rank(a.label) - rank(b.label)).map((i: any) => i.id); }, undefined, true);
const asked = (s: Stage, fn: (q: any) => any) => (q: any) => { const opts = q.options ?? (q.among ?? q.cards ?? []).map((i: string) => s.label(i)); s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify(opts)}`); return fn(q); };
const ab = (s: Stage, iid: string, re: RegExp) => { const c = s.t.cards[iid]; const list = withAllGranted({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, iid, s.behaviourOf(c.copyOf ?? c.defId))?.faces[c.faceIndex ?? 0]?.abilities ?? []; const k = list.findIndex((a) => a.kind === 'activated' && re.test(JSON.stringify(a))); s.note(`${s.name(iid)} ability index ${k} of ${list.length}: ${k < 0 ? list.map((a) => JSON.stringify(a).slice(0, 200)).join(' || ') : JSON.stringify(list[k]).slice(0, 200)}`); return k; };
const adv = (s: Stage, until: string) => { if (s.t.step === until) return s; s.act({ kind: 'advance', seat: s.t.activeSeat, until }, `goes to ${until}`); s.replies(); s.note(`now turn ${s.t.turn} ${s.t.step}`); return s; };
const where = (s: Stage) => s.note(`now turn ${s.t.turn} ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}; combat ${JSON.stringify(s.snap?.overlay.combat ?? null)}`);
/** answer a divide question: amounts by the part's label */
const split = (s: Stage, ...m: [RegExp, number][]) => s.will(/divide/i, (q: any) => { s.note(`divide "${q.text}" parts ${q.parts.map((p) => p.label).join(' | ')} preset ${q.preset.join('/')}`); return q.parts.map((p) => m.find(([re]) => re.test(p.label))?.[1] ?? 0); }, 0, true);

const walk = (s: Stage, until: string, max = 60) => { for (let i = 0; i < max && s.t.step !== until && !s.crashed; i++) { if (s.snap?.pending) { s.replies(); continue; } for (const p of s.t.players) if (!p.lost) s.act({ kind: 'hold', seat: p.seat, mode: 'all' }, 'raises a hand'); const pr = s.snap?.stack.priority; if (pr === null || pr === undefined) { s.act({ kind: 'advance', seat: s.t.activeSeat, until }, `goes to ${until}`); s.replies(); continue; } s.act({ kind: 'pass', seat: pr }, 'pass'); } s.note(`walked to: turn ${s.t.turn} ${s.t.step}, priority ${s.t.players[s.snap?.stack.priority]?.name ?? '-'}`); return s; };
const stay = (s: Stage) => { const top = s.snap?.stack.items.at(-1)?.id; for (let i = 0; i < 12 && top && s.snap?.stack.items.some((x) => x.id === top) && !s.crashed; i++) { if (s.snap.pending) { s.replies(); continue; } for (const p of s.t.players) s.act({ kind: 'hold', seat: p.seat, mode: 'all' }, 'raises a hand'); const pr = s.snap?.stack.priority; if (pr === null || pr === undefined) break; s.act({ kind: 'pass', seat: pr }, 'pass'); } s.replies(); return s; };
/** the defender's two block questions */
const blockWith = (s: Stage, seat: number, who: string[], extra?: () => void) => s.will(/block with which/i, asked(s, (q) => { extra?.(); const ok = who.filter((i) => q.among.includes(i)); for (const i of who) if (!q.among.includes(i)) s.note(`${s.label(i)} (${i}) is NOT offered as a blocker`); return ok; }), seat);
const blocks = (s: Stage, seat: number, blocker: string, re: RegExp) => s.will(new RegExp(`${blocker} blocks which`, 'i'), asked(s, (q) => { const k = q.options.findIndex((o) => re.test(o)); if (k < 0) s.note(`no option ${re}`); return Math.max(0, k); }), seat);
const logBlock = (s: Stage, seat: number) => s.will(/block/i, asked(s, () => []), seat, true);

const titanic = (skip: boolean) => {
    const s = new Stage(skip ? 'R4-162 (second run of the same line)' : 'R4-162', [{ battlefield: ['RMS Titanic', 'Reaver Titan', 'Lab Bear', 'Lab Elf', 'Lab Dragon', ...n(4, 'Plains')], hand: ['Nautiloid Ship'] }, { battlefield: ['Wargling', 'Plains'], hand: ['Swords to Plowshares'], graveyard: ['Blighted Agent', 'Forest'] }]);
    const ti = bf(s, 'RMS Titanic'), rt = bf(s, 'Reaver Titan'), be = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf'), dr = bf(s, 'Lab Dragon'), wa = bf(s, 'Wargling', 1);
    order(s);
    s.will(/which player/i, asked(s, () => ['p1']), 0);
    s.put('Nautiloid Ship', 0, {}, { pay: n(4, 'Plains') }); s.settle(); s.show('Ship and trigger resolved'); const sh = bf(s, 'Nautiloid Ship'); zone(s, 'graveyard', 1); zone(s, 'exile', 1); chars(s, sh);
    s.will(/crew/i, asked(s, () => [be, elf]), 0); s.use(sh, ab(s, sh, /crew/i), 0, {}); s.settle(); s.show('Ship crewed'); chars(s, sh);
    s.will(/crew/i, asked(s, () => [sh]), 0); s.use(rt, ab(s, rt, /crew/i), 0, {}); s.settle(); s.show('Titan crewed'); chars(s, rt); chars(s, sh);
    s.will(/crew/i, asked(s, () => [dr]), 0); s.use(ti, ab(s, ti, /crew/i), 0, {}); s.settle(); s.show('Titanic crewed'); chars(s, ti);
    blockWith(s, 1, [wa]); s.will(/Wargling blocks which/i, asked(s, (q) => Math.max(0, q.options.findIndex((o) => /Reaver/.test(o)))), 1); logBlock(s, 1);
    s.attack([rt, ti]); s.show('attack'); where(s); stay(s); s.show('Titan attack trigger resolved'); lives(s);
    if (skip) s.note('CHANGED: Opp does not try Swords to Plowshares on Reaver Titan here (the first run shows that the engine allowed it, which used up the only Swords); the rest of the line is played');
    else {
      give(s, 1);
      s.note('Opp tries Swords on Reaver Titan'); s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'], hold: true });
      if (s.question) { const q = s.question; s.note(`question "${q.text}" offers ${JSON.stringify((q.among ?? []).map((i) => s.label(i)))}`); s.reply([rt]); if (s.question) s.act({ kind: 'cancel', seat: 1 }, 'cancel'); }
      s.show('after the try'); zone(s, 'hand', 1); chars(s, rt);
    }
    walk(s, 'declare_blockers'); s.show('after blocks'); where(s);
    walk(s, 'combat_damage'); s.show('combat damage, Titanic trigger'); lives(s);
    if (!s.t.players[1].zones.hand.some((i) => s.name(i) === 'Swords to Plowshares')) { s.note('CHANGED: the only Swords was spent on Reaver Titan above, so none is cast in response here; the Titanic trigger just resolves'); stay(s); s.show('Titanic trigger resolved'); lives(s); s.note(`Treasures ${perms(s, 'Treasure').length}`); zone(s, 'exile'); }
    else {
      give(s, 1);
      s.rules = s.rules.filter((r) => !/target/.test(String(r.when)));
      s.will(/target/i, asked(s, () => [ti]), 1);
      s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); stay(s); s.show('Swords resolved'); lives(s); stay(s); s.show('Titanic trigger resolved'); lives(s); s.note(`Treasures ${perms(s, 'Treasure').length}`); zone(s, 'exile');
    }
    lower(s); adv(s, 'main2'); s.show('main 2'); lives(s); s.note(`Treasures ${perms(s, 'Treasure').length}`);
};

play({
  'R4-139': () => {
    const s = new Stage('R4-139', [{ battlefield: ['Voja, Jaws of the Conclave', 'Pyreheart Wolf', 'Wargling', 'Lab Elf', 'Lab Elf'] }, { battlefield: ['Lab Bear', 'Lab Dragon'] }, {}, {}]);
    const vo = bf(s, 'Voja, Jaws of the Conclave'), py = bf(s, 'Pyreheart Wolf'), wa = bf(s, 'Wargling'), be = bf(s, 'Lab Bear', 1), dr = bf(s, 'Lab Dragon', 1);
    order(s, /Pyreheart/, /Wargling/, /Voja/);
    split(s, [/Lab Bear/, 2], [/Lab Dragon/, 1]);
    blockWith(s, 1, [dr], () => { s.show('at the block question, triggers done'); zone(s, 'hand'); for (const i of s.t.players[0].zones.battlefield) chars(s, i); }); blocks(s, 1, 'Lab Dragon', /Voja/);
    blockWith(s, 1, [be, dr]); blocks(s, 1, 'Lab Bear', /Pyreheart/); blocks(s, 1, 'Lab Dragon', /Pyreheart/);
    adv(s, 'beginning_of_combat');
    s.attack([vo, py, wa]); s.show('attack triggers on the stack');
    s.settle(); where(s);
    adv(s, 'main2'); s.show('main 2'); lives(s); for (const i of [vo, py, wa]) chars(s, i); chars(s, be); chars(s, dr); zone(s, 'graveyard'); zone(s, 'graveyard', 1);
  },
  'R4-140': () => {
    const s = new Stage('R4-140', [{ battlefield: ['Starship Enterprise', 'Jefferies Tube', 'Lab Elf', ...n(3, 'Forest')], hand: ['Forest'] }, { battlefield: ['Lab Dragon'] }]);
    const en = bf(s, 'Starship Enterprise'), tu = bf(s, 'Jefferies Tube'), elf = bf(s, 'Lab Elf'), dr = bf(s, 'Lab Dragon', 1);
    s.setup({ type: 'counter', seat: 0, iid: en, kind: 'charge', delta: 11 });
    order(s); chars(s, en);
    const st = ab(s, en, /station/i);
    s.will(/station/i, asked(s, () => [elf]), 0);
    s.use(en, st, 0, {}); s.settle(); s.show('station resolved'); chars(s, en); chars(s, elf);
    const t3 = ab(s, tu, /"mana":"\{3\}"/);
    s.note('try the Tube at the Enterprise (12 counters)');
    s.use(tu, t3, 0, { hold: true });
    if (s.question) { const q = s.question; s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify((q.among ?? []).map((i) => s.label(i)))}${q.left ? ' greyed ' + JSON.stringify(Object.entries(q.left).map(([i, w]) => [s.label(i), w])) : ''}`); if ((q.among ?? []).includes(en)) { s.reply([en]); s.settle(); } else s.act({ kind: 'cancel', seat: 0 }, 'cancel'); }
    s.show('after the try'); chars(s, en);
    s.land('Forest'); s.show('landfall trigger'); s.settle(); s.show('landfall resolved'); chars(s, en);
    s.will(/target|Jefferies/i, asked(s, () => [en]), 0);
    s.use(tu, t3, 0, { pay: n(3, 'Forest') }); s.settle(); s.show('Tube resolved'); chars(s, en); chars(s, tu);
    logBlock(s, 1);
    const lib0 = s.t.players[0].zones.library.length;
    s.attack([en]); s.show('attack'); where(s); s.settle(); adv(s, 'main2'); s.settle(); s.show('main 2'); lives(s); zone(s, 'hand'); s.note(`cards drawn: ${lib0 - s.t.players[0].zones.library.length}, hand size ${s.t.players[0].zones.hand.length}`); chars(s, en);
  },
  'R4-141': () => {
    const s = new Stage('R4-141', [{ battlefield: ['Ilharg, the Raze-Boar', 'Rhythm of the Wild'], hand: ['Blightsteel Colossus'] }, {}, { battlefield: ['Lab Bear'] }]);
    const il = bf(s, 'Ilharg, the Raze-Boar'), be = bf(s, 'Lab Bear', 2), bl = s.findAny('Blightsteel Colossus', 0);
    order(s); split(s, [/Lab Bear/, 2], [/Cara/, 10]);
    s.will(/put .*(creature|onto the battlefield)|from your hand/i, asked(s, (q) => q.kind === 'may' ? true : [bl]), 0);
    s.will(/attack(s|ing)? (whom|which|who)|which (player|opponent)|who .*attack/i, asked(s, () => ['p2']), 0);
    s.will(/riot/i, asked(s, (q) => q.kind === 'may' ? true : Math.max(0, q.options.findIndex((o) => /counter/i.test(o)))), 0);
    blockWith(s, 2, [be], () => { s.show('at the block question'); chars(s, bl); chars(s, il); }); blocks(s, 2, 'Lab Bear', /Blightsteel/); logBlock(s, 1);
    s.attack([il]); s.show('Ilharg trigger'); s.settle(); where(s);
    adv(s, 'main2'); s.settle(); s.show('after damage'); lives(s); s.note(`poison ${JSON.stringify(s.t.players.map((p) => [p.name, p.counters, p.poison, p.lost]))}`); chars(s, il); chars(s, bl);
    adv(s, 'end'); s.show('end step'); s.settle(); s.show('delayed trigger resolved'); zone(s, 'hand'); zone(s, 'battlefield'); zone(s, 'graveyard'); s.note(`library size ${s.t.players[0].zones.library.length}; game phase ${s.t.phase}`); lives(s);
  },
  'R4-142': () => {
    const s = new Stage('R4-142', [{ battlefield: ['Thunderhawk Gunship', 'Skysovereign, Consul Flagship', 'Lab Bear', 'Lab Bear', 'Lab Bear', 'Lab Elf'] }, { battlefield: ['Lab Dragon', 'Lab Bear'] }]);
    const th = bf(s, 'Thunderhawk Gunship'), sk = bf(s, 'Skysovereign, Consul Flagship'), [a, b, c] = perms(s, 'Lab Bear'), elf = bf(s, 'Lab Elf'), dr = bf(s, 'Lab Dragon', 1), ob = bf(s, 'Lab Bear', 1);
    order(s, /Thunderhawk/, /Skysovereign/);
    s.note(`Bear A ${a}, B ${b}, C ${c}`);
    s.will(/crew/i, asked(s, () => [a, elf]), 0); s.use(sk, ab(s, sk, /crew/i), 0, {}); s.settle(); s.show('Skysovereign crewed'); chars(s, sk);
    s.will(/crew/i, asked(s, () => [b]), 0); s.use(th, ab(s, th, /crew/i), 0, {}); s.settle(); s.show('Gunship crewed'); chars(s, th);
    s.will(/target/i, asked(s, () => [dr]), 0);
    blockWith(s, 1, [ob, dr], () => { s.show('at the block question (triggers resolved)'); for (const i of [a, b, c, elf, sk, th]) chars(s, i); chars(s, dr); });
    blocks(s, 1, 'Lab Dragon', /Lab Bear/);
    s.attack([sk, th, c]); s.show('after attack()'); where(s); walk(s, 'declare_blockers'); s.show('after blocks'); where(s); lower(s);
    adv(s, 'main2'); s.settle(); s.show('main 2'); lives(s); chars(s, c); chars(s, dr); zone(s, 'graveyard'); zone(s, 'graveyard', 1); s.note(`Astartes tokens: ${s.t.players[0].zones.battlefield.filter((i) => s.t.cards[i].isToken).length}`);
  },
  'R4-143': () => {
    const s = new Stage('R4-143', [{ battlefield: ['Horizon Explorer', ...n(8, 'Forest')], hand: ['Up the Beanstalk', 'Return of the Wildspeaker'] }, {}]);
    const ex = bf(s, 'Horizon Explorer');
    order(s);
    const hand = () => { zone(s, 'hand'); s.note(`hand size ${s.t.players[0].zones.hand.length}`); };
    s.put('Up the Beanstalk', 0, {}, { pay: n(2, 'Forest') }); s.settle(); s.show('Beanstalk and its trigger resolved'); hand();
    s.attack([ex]); s.show('attack trigger'); s.settle(); adv(s, 'main2'); s.settle(); s.show('main 2'); lives(s); hand(); chars(s, ex);
    const toks = s.t.players[0].zones.battlefield.filter((i) => s.t.cards[i].isToken); s.note(`tokens: ${toks.map((i) => s.name(i)).join(', ')}`);
    const before = new Set(s.t.players[0].zones.battlefield);
    s.will(/search|Forest|basic land/i, asked(s, (q) => q.kind === 'may' ? true : [(q.among ?? q.cards)[0]]), 0);
    s.use(toks[0], ab(s, toks[0], /search/i), 0, { pay: n(2, 'Forest') }); s.settle(); s.show('Lander resolved');
    const nf = s.t.players[0].zones.battlefield.find((i) => !before.has(i)); chars(s, nf);
    s.will(/mode|Wildspeaker|choose/i, asked(s, (q) => q.kind === 'choose_modes' ? [String(Math.max(0, q.options.findIndex((o) => /draw/i.test(o))))] : Math.max(0, (q.options ?? []).findIndex((o) => /draw/i.test(o)))), 0);
    s.put('Return of the Wildspeaker', 0, {}, { pay: n(5, 'Forest') }); s.show('Wildspeaker cast'); hand(); s.resolveTop(); s.show('first resolved (should be Beanstalk trigger)'); hand(); s.resolveTop(); s.settle(); s.show('Wildspeaker resolved'); hand(); zone(s, 'graveyard');
  },
  'R4-144': () => {
    const s = new Stage('R4-144', [{ battlefield: ['Unctus, Grand Metatect', 'Blighted Agent', ...n(6, 'Island')], hand: ['Variable Chaser'] }, { hand: ['Forest', 'Forest'] }, { battlefield: ['Lab Bear'], hand: ['Forest'] }, { hand: ['Forest'] }]);
    const un = bf(s, 'Unctus, Grand Metatect'), ag = bf(s, 'Blighted Agent'), be = bf(s, 'Lab Bear', 2);
    order(s); logBlock(s, 2);
    const hands = () => { for (let k = 0; k < 4; k++) { zone(s, 'hand', k); s.note(`${s.t.players[k].name} hand size ${s.t.players[k].zones.hand.length}`); } };
    s.put('Variable Chaser', 0, {}, { pay: n(3, 'Island') }); s.settle(); s.show('Chaser resolved'); const ch = bf(s, 'Variable Chaser'); chars(s, ch); s.note(`prepared: ${JSON.stringify(s.t.cards[ch].chosen ?? null)}`);
    s.will(/Arc of Fortune/i, asked(s, () => true), 0);
    s.will(/Arc of Fortune/i, asked(s, () => true), 1);
    s.will(/Arc of Fortune/i, asked(s, () => false), 2);
    s.will(/Arc of Fortune/i, asked(s, () => false), 3);
    s.put(ch, 0, {}, { pay: n(3, 'Island') }); s.show('copy cast'); s.note(`prepared now: ${JSON.stringify(s.t.cards[ch].chosen ?? null)}`);
    s.note('try to cast the prepared copy a second time'); s.put(ch, 0, {}, { pay: [] });
    s.resolveTop(); s.show('prowess resolved'); chars(s, ch); s.settle(); s.show('Arc resolved'); hands(); zone(s, 'graveyard'); zone(s, 'graveyard', 1); chars(s, ch); s.note(`prepared: ${JSON.stringify(s.t.cards[ch].chosen ?? null)}; try again with the stack empty`); s.put(ch, 0, {}, { pay: [] });
    s.will(/life|Phyrexian|U\/P/i, asked(s, (q) => q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /life/i.test(o))) : true), 0);
    s.will(/target/i, asked(s, () => [ag]), 0);
    s.use(un, ab(s, un, /\{U\/P\}|life/i), 0, { pay: [] }); s.show('Unctus ability'); lives(s); s.settle(); s.show('resolved'); lives(s); chars(s, ag);
    s.will(/discard/i, asked(s, (q) => q.kind === 'may' ? true : [q.among.find((i) => s.label(i) === 'Forest')]), 0);
    s.attack([ag], 2); s.show('attack trigger'); s.settle(); s.show('trigger resolved'); hands(); zone(s, 'graveyard'); chars(s, ag);
    s.note('(Cara is asked about blocks only if the engine offers one; see above)'); adv(s, 'main2'); s.show('main 2'); lives(s); zone(s, 'graveyard'); s.note(`hand size ${s.t.players[0].zones.hand.length}`); chars(s, ag); chars(s, be);
  },
  'R4-145': () => {
    const s = new Stage('R4-145', [{ battlefield: ['Mossborn Hydra'], hand: ['Twisted Landscape'] }, { battlefield: ['Lab Bear'] }]);
    const hy = bf(s, 'Mossborn Hydra'), be = bf(s, 'Lab Bear', 1);
    s.setup({ type: 'counter', seat: 0, iid: hy, kind: '+1/+1', delta: 1 });
    order(s); split(s, [/Lab Bear/, 2], [/Opp/, 2]);
    chars(s, hy);
    s.land('Twisted Landscape'); s.settle(); s.show('landfall resolved'); const tl = bf(s, 'Twisted Landscape'); chars(s, tl); chars(s, hy);
    blockWith(s, 1, [be]); blocks(s, 1, 'Lab Bear', /Hydra/);
    s.attack([hy]); walk(s, 'declare_blockers'); s.show('blocks'); where(s);
    s.will(/search|Forest|basic/i, asked(s, (q) => q.kind === 'may' ? true : [(q.among ?? q.cards).find((i) => s.label(i) === 'Forest')]), 0);
    s.use(tl, ab(s, tl, /search/i), 0, {}); s.show('Landscape activated'); where(s); s.resolveTop(); s.show('search resolved'); for (const i of perms(s, 'Forest')) chars(s, i); s.settle(); s.show('landfall resolved'); chars(s, hy); where(s);
    s.note(`lands played this turn: ${JSON.stringify(s.snap?.overlay.landsPlayed ?? null)}`);
    lower(s); adv(s, 'main2'); s.show('main 2'); lives(s); chars(s, hy); chars(s, be); zone(s, 'graveyard'); zone(s, 'graveyard', 1);
  },
  'R4-146': () => {
    const s = new Stage('R4-146', [{ battlefield: ['Incinerator of the Guilty'], graveyard: ['Vaultborn Tyrant', 'Forest'] }, { battlefield: ['Vaultborn Tyrant', 'Lab Bear'] }]);
    const inc = bf(s, 'Incinerator of the Guilty'), ty = bf(s, 'Vaultborn Tyrant', 1), be = bf(s, 'Lab Bear', 1), gy = s.findAny('Vaultborn Tyrant', 0, 'graveyard');
    order(s); logBlock(s, 1);
    s.will(/exile any number of cards/i, asked(s, () => [gy]), 0);
    s.will(/evidence/i, asked(s, (q) => { if (q.kind === 'number') { s.note(`max offered ${q.max}`); return 6; } if (q.kind === 'may' || q.kind === 'pay') return true; if (q.kind === 'choose_option') return Math.max(0, q.options.findIndex((o) => /6/.test(o))); return [gy]; }), 0, true);
    s.attack([inc]); where(s); s.show('after attack'); lives(s);
    for (let i = 0; i < 4 && s.snap?.stack.items.length; i++) { s.resolveTop(); s.show(`after resolution ${i + 1}`); lives(s); }
    s.settle(); adv(s, 'main2'); s.show('main 2'); lives(s); chars(s, inc); const tok = bf(s, 'Vaultborn Tyrant', 1); chars(s, tok); zone(s, 'hand', 1); zone(s, 'graveyard'); zone(s, 'exile'); zone(s, 'graveyard', 1);
  },
  'R4-147': () => {
    const s = new Stage('R4-147', [{ battlefield: ['Jukai Naturalist', 'Tuvasa the Sunlit', ...n(3, 'Forest'), 'Plains'], hand: ['Up the Beanstalk', 'Felidar Retreat'] }, { battlefield: ['Lab Bear', 'Lab Bear', 'Lab Elf'] }, {}]);
    const ju = bf(s, 'Jukai Naturalist'), tu = bf(s, 'Tuvasa the Sunlit'), [a, b] = perms(s, 'Lab Bear', 1), elf = bf(s, 'Lab Elf', 1);
    order(s);
    const hand = () => { zone(s, 'hand'); s.note(`hand size ${s.t.players[0].zones.hand.length}`); };
    s.put('Up the Beanstalk', 0, {}, { pay: ['Forest'] }); s.show('Beanstalk cast'); s.resolveTop(); s.show('first resolved'); hand(); s.resolveTop(); s.show('second resolved'); hand(); s.settle(); s.show('all resolved'); hand();
    s.put('Felidar Retreat', 0, {}, { pay: ['Plains', 'Forest', 'Forest'] }); s.settle(); s.show('Retreat resolved'); hand();
    blockWith(s, 1, [a, b, elf], () => { s.show('before blocks'); chars(s, tu); chars(s, ju); });
    s.will(/blocks which/i, asked(s, (q) => q.options.findIndex((o) => /Tuvasa/.test(o))), 1);
    s.will(/blocks which/i, asked(s, (q) => q.options.findIndex((o) => /Naturalist/.test(o))), 1);
    s.will(/blocks which/i, asked(s, (q) => q.options.findIndex((o) => /Tuvasa/.test(o))), 1);
    s.note(`Bear A ${a}, Bear B ${b}, Elf ${elf}: offered order is A, B, Elf`);
    split(s, [/Elf/, 1], [/Bear/, 3]);
    s.will(/^Combat damage/, asked(s, () => { s.show('at damage'); s.note(`blocks ${JSON.stringify(s.snap?.overlay.combat)}`); chars(s, tu); return 0; }));
    s.attack([tu, ju]); s.settle(); where(s);
    adv(s, 'main2'); s.settle(); s.show('main 2'); lives(s); chars(s, tu); zone(s, 'graveyard'); zone(s, 'graveyard', 1); hand();
  },
  'R4-148': () => {
    const s = new Stage('R4-148', [{ battlefield: ['Toph, the First Metalbender', 'Bumi, Unleashed', 'Felidar Retreat', ...n(4, 'Forest'), ...n(4, 'Plains'), 'Restless Prairie'], hand: ['Portal to Phyrexia'] }, { battlefield: n(4, 'Lab Bear') }]);
    const to = bf(s, 'Toph, the First Metalbender'), bu = bf(s, 'Bumi, Unleashed'), pr = bf(s, 'Restless Prairie'), bears = perms(s, 'Lab Bear', 1);
    order(s);
    const lands = () => s.note(`lands: ${s.t.players[0].zones.battlefield.filter((i) => /Land/.test(s.chars(i)?.typeLine ?? '')).map((i) => `${s.name(i)}${s.t.cards[i].tapped ? ' T' : ' untapped'}`).join(', ')}`);
    s.will(/Retreat|mode|choose 1/i, asked(s, (q) => q.kind === 'choose_modes' ? [String(Math.max(0, q.options.findIndex((o) => /\+1\/\+1/.test(o))))] : Math.max(0, (q.options ?? []).findIndex((o) => /\+1\/\+1/.test(o)))), 0);
    s.will(/sacrifice/i, asked(s, (q) => bears.slice(0, 3)), 1);
    s.put('Portal to Phyrexia', 0, {}, { pay: [...n(4, 'Forest'), ...n(4, 'Plains'), 'Restless Prairie'] }); s.resolveTop(); s.show('Portal resolved, triggers on stack'); const po = bf(s, 'Portal to Phyrexia'); chars(s, po); s.settle(); s.show('triggers resolved'); for (const i of [to, bu, pr, po]) chars(s, i); zone(s, 'graveyard', 1);
    const left = perms(s, 'Lab Bear', 1)[0];
    blockWith(s, 1, [left]); blocks(s, 1, 'Lab Bear', /Bumi/);
    split(s, [/Lab Bear/, 2], [/Opp/, 4]);
    s.attack([bu]); walk(s, 'combat_damage'); s.show('combat damage step'); lands(); lives(s); stay(s); s.show('after Bumi trigger'); lands();
    walk(s, 'end_of_combat'); walk(s, 'beginning_of_combat'); s.show('additional combat, beginning'); lands();
    s.use(pr, ab(s, pr, /becomes|animate|creature/i), 0, { pay: ['Forest', 'Forest', 'Plains', 'Plains'] }); stay(s); s.show('Prairie activated'); chars(s, pr); chars(s, to); chars(s, bu); where(s);
    lower(s); logBlock(s, 1);
    s.note('try Toph'); s.attack([to]); where(s);
    s.note('try Bumi'); s.attack([bu]); where(s);
    s.note('attack with the Prairie'); s.attack([pr]); s.show('after attack()'); where(s); chars(s, pr); s.settle(); adv(s, 'main2'); s.show('main 2'); lives(s); chars(s, pr);
  },
  'R4-149': () => {
    const s = new Stage('R4-149', [{ battlefield: ['Garna, Bloodfist of Keld', 'Lab Bear', 'Lab Elf', ...n(3, 'Swamp')], hand: ['Deadly Dispute', 'Deadly Dispute'] }, { battlefield: ['Lab Dragon'] }]);
    const be = bf(s, 'Lab Bear'), elf = bf(s, 'Lab Elf'), dr = bf(s, 'Lab Dragon', 1);
    order(s);
    const hand = () => { zone(s, 'hand'); s.note(`hand size ${s.t.players[0].zones.hand.length}; Treasures ${perms(s, 'Treasure').length}`); };
    blockWith(s, 1, [dr]); blocks(s, 1, 'Lab Dragon', /Bear/);
    s.attack([be]); walk(s, 'declare_blockers'); s.show('blocked'); where(s);
    s.will(/sacrifice/i, asked(s, () => [be]), 0);
    s.put('Deadly Dispute', 0, {}, { pay: ['Swamp', 'Swamp'] }); s.show('Dispute cast'); where(s); s.resolveTop(); s.show('top resolved'); lives(s); hand(); s.resolveTop(); s.show('next resolved'); hand(); s.settle(); chars(s, dr);
    lower(s); adv(s, 'main2'); s.show('main 2'); lives(s); chars(s, dr);
    s.will(/sacrifice/i, asked(s, () => [elf]), 0);
    const tr = perms(s, 'Treasure')[0];
    s.put('Deadly Dispute', 0, {}, { pay: ['Swamp', 'Treasure:B'] }); s.show('second Dispute cast'); lives(s); s.resolveTop(); s.show('top resolved'); lives(s); hand(); s.settle(); s.show('all resolved'); lives(s); hand(); zone(s, 'graveyard');
  },
  'R4-150': () => {
    const s = new Stage('R4-150', [{ battlefield: ['Guardian Project', ...n(7, 'Forest')], hand: ['Vorinclex, Monstrous Raider', "Legolas's Quick Reflexes"] }, { battlefield: ['Lab Dragon', 'Plains', 'Plains'], hand: ['Swords to Plowshares', 'Swords to Plowshares'] }, {}, {}]);
    const dr = bf(s, 'Lab Dragon', 1), vo = s.findAny('Vorinclex, Monstrous Raider', 0);
    order(s); for (const k of [1, 2, 3]) logBlock(s, k);
    s.put('Vorinclex, Monstrous Raider', 0, {}, { pay: n(6, 'Forest') }); s.resolveTop(); s.show('Vorinclex resolved, Project trigger on stack');
    give(s, 1);
    s.will(/target/i, asked(s, () => [vo]), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast');
    give(s, 0);
    s.will(/target/i, asked(s, () => [vo]), 0);
    s.put("Legolas's Quick Reflexes", 0, {}, { pay: ['Forest'] }); s.show('Reflexes cast');
    give(s, 1);
    s.note('Opp tries the second Swords'); s.will(/target/i, asked(s, () => [vo]), 1); s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('after the try');
    s.resolveTop(); s.show('Reflexes resolved'); chars(s, vo); s.resolveTop(); s.show('next resolved'); lives(s); s.resolveTop(); s.show('next resolved'); zone(s, 'hand'); zone(s, 'exile'); zone(s, 'hand', 1); chars(s, vo); lower(s);
    s.rules = s.rules.filter((r) => !/target/.test(String(r.when)));
    s.will(/target/i, asked(s, () => [dr]), 0);
    s.attack([vo]); s.show('attack'); where(s); s.settle(); adv(s, 'main2'); s.show('main 2'); lives(s); chars(s, vo); zone(s, 'graveyard', 1); zone(s, 'hand'); zone(s, 'exile');
  },
  'R4-151': () => {
    const s = new Stage('R4-151', [{ battlefield: ['Ozolith, the Shattered Spire', 'Lab Bear', ...n(5, 'Forest')], hand: ['Mossborn Hydra', 'Forest'] }, { hand: ['Force of Vigor', 'Up the Beanstalk'] }]);
    const oz = bf(s, 'Ozolith, the Shattered Spire'), be = bf(s, 'Lab Bear'), bs = s.findAny('Up the Beanstalk', 1), fv = s.findAny('Force of Vigor', 1);
    order(s);
    s.will(/target/i, asked(s, () => [be]), 0);
    s.use(oz, ab(s, oz, /counter/i), 0, { pay: ['Forest', 'Forest'] }); s.settle(); s.show('Ozolith resolved'); chars(s, be);
    s.put('Mossborn Hydra', 0, {}, { pay: n(3, 'Forest') }); s.settle(); s.show('Hydra resolved'); const hy = bf(s, 'Mossborn Hydra'); chars(s, hy);
    s.land('Forest'); s.show('landfall trigger on stack');
    give(s, 1);
    s.note(`alternative costs offered: ${JSON.stringify(altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 1, fv))}`);
    const alt = altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 1, fv)[0];
    s.will(/exile/i, asked(s, () => [bs]), 1);
    s.will(/target/i, asked(s, () => [oz]), 1);
    s.put('Force of Vigor', 1, { alt: alt?.alt }, { pay: [] }); s.show('Force of Vigor cast'); zone(s, 'exile', 1);
    s.resolveTop(); s.show('Force resolved'); zone(s, 'graveyard'); chars(s, be); chars(s, hy); s.settle(); s.show('landfall resolved'); chars(s, hy); chars(s, be);
  },
  'R4-152': () => {
    const s = new Stage('R4-152', [{ command: ['Kaalia of the Vast'], battlefield: ['Ancient Brass Dragon', 'Reconnaissance', 'Command Beacon', ...n(4, 'Swamp'), ...n(2, 'Mountain'), ...n(2, 'Plains')] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'], graveyard: ['Siren Stormtamer', 'Allosaurus Shepherd'] }, {}, {}]);
    const dg = bf(s, 'Ancient Brass Dragon'), re = bf(s, 'Reconnaissance'), cb = bf(s, 'Command Beacon'), ka = s.findAny('Kaalia of the Vast', 0, 'command'), si = s.findAny('Siren Stormtamer', 1, 'graveyard'), al = s.findAny('Allosaurus Shepherd', 1, 'graveyard');
    order(s); for (const k of [1, 2, 3]) logBlock(s, k);
    s.put('Kaalia of the Vast', 0, {}, { from: 'command', pay: ['Swamp', 'Swamp', 'Mountain', 'Plains'] }); s.settle(); s.show('Kaalia resolved'); chars(s, ka);
    give(s, 1);
    s.will(/target/i, asked(s, () => [ka]), 1);
    s.will(/command zone/i, asked(s, () => true), 0, true);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.settle(); s.show('Swords resolved'); lives(s); zone(s, 'command'); zone(s, 'exile'); lower(s);
    s.will(/roll a d20$/i, asked(s, (q) => 1), 0, true);
    s.will(/choose.*target|target/i, asked(s, (q) => { s.note('first try both cards'); return [si, al]; }), 0);
    s.will(/target/i, asked(s, (q) => [si]), 0);
    s.will(/^Combat damage/, asked(s, () => { hold(s, 0); return 0; }), 0);
    s.attack([dg]); where(s); s.show('after damage'); lives(s); walk(s, 'end_of_combat'); s.show('end of combat'); chars(s, dg); chars(s, bf(s, 'Siren Stormtamer', 1)); lives(s); s.note(`combat now ${JSON.stringify(s.snap?.overlay.combat ?? null)}`);
    s.will(/target/i, asked(s, () => [dg]), 0);
    s.use(re, ab(s, re, /./), 0, { pay: [] }); stay(s); s.show('Reconnaissance resolved'); chars(s, dg); lives(s); where(s);
    lower(s); adv(s, 'main2'); s.show('main 2');
    s.use(cb, 1, 0, { pay: [] }); s.settle(); s.show('Beacon resolved'); zone(s, 'hand'); zone(s, 'command'); zone(s, 'graveyard');
    s.note(`cost now: ${JSON.stringify(s.cost(ka, 0)?.lines)}`);
    s.put('Kaalia of the Vast', 0, {}, { pay: ['Swamp', 'Swamp', 'Mountain', 'Plains'] }); s.settle(); s.show('Kaalia cast from hand'); chars(s, bf(s, 'Kaalia of the Vast'));
  },
  'R4-153': () => {
    const s = new Stage('R4-153', [{ battlefield: ['Grim Hireling', 'Lord Skitter, Sewer King', 'Swamp'] }, { battlefield: ['Lab Bear', 'Lab Elf'], graveyard: ['Blighted Agent'] }]);
    const gh = bf(s, 'Grim Hireling'), ls = bf(s, 'Lord Skitter, Sewer King'), be = bf(s, 'Lab Bear', 1), elf = bf(s, 'Lab Elf', 1), ag = s.findAny('Blighted Agent', 1, 'graveyard');
    order(s); logBlock(s, 1);
    s.will(/target/i, asked(s, () => [ag]), 0);
    s.will(/with which creatures/i, asked(s, (q) => { s.note(`greyed ${JSON.stringify(q.left)}`); return [gh, ls]; }), 0);
    adv(s, 'beginning_of_combat'); s.show('beginning of combat'); s.resolveTop(); s.show('first resolved'); s.settle(); s.show('all resolved'); zone(s, 'exile', 1); zone(s, 'graveyard', 1); where(s);
    const rat = s.t.players[0].zones.battlefield.find((i) => s.t.cards[i].isToken); chars(s, rat);
    s.show('after combat'); lives(s);
    const tr = perms(s, 'Treasure'); s.note(`Treasures ${tr.length}`);
    s.will(/sacrifice/i, asked(s, () => tr.slice(0, 2)), 0);
    s.will(/target/i, asked(s, () => [be]), 0);
    s.use(gh, ab(s, gh, /sacrifice/i), 0, { x: 2, pay: ['Swamp'] }); s.show('ability activated'); s.settle(); s.show('resolved'); chars(s, be); chars(s, elf); zone(s, 'graveyard', 1);
  },
  'R4-154': () => {
    const s = new Stage('R4-154', [{ battlefield: ['Toph, Hardheaded Teacher', 'Unctus, Grand Metatect', 'Blighted Agent', 'Forest', 'Forest'], hand: ['Viridescent Wisps'] }, {}]);
    const to = bf(s, 'Toph, Hardheaded Teacher'), un = bf(s, 'Unctus, Grand Metatect'), ag = bf(s, 'Blighted Agent'), [fa, fb] = perms(s, 'Forest');
    order(s); logBlock(s, 1);
    s.note(`Forest A ${fa}, Forest B ${fb}`); chars(s, ag);
    s.will(/earthbend/i, asked(s, () => [fb]), 0);
    s.will(/target/i, asked(s, (q) => [q.text.match(/Toph/) ? fb : ag]), 0);
    s.will(/target/i, asked(s, (q) => [q.text.match(/Toph/) ? fb : ag]), 0);
    s.put('Viridescent Wisps', 0, {}, { pay: ['Forest'] }); s.show('Wisps cast, triggers'); s.resolveTop(); s.show('earthbend resolved'); chars(s, fb); s.settle(); s.show('Wisps resolved'); chars(s, ag); zone(s, 'hand'); s.note(`hand size ${s.t.players[0].zones.hand.length}`);
    s.attack([ag, fb]); s.show('attack'); where(s); s.settle(); adv(s, 'main2'); s.show('main 2'); lives(s); zone(s, 'hand'); zone(s, 'graveyard'); s.note(`hand size ${s.t.players[0].zones.hand.length}`); chars(s, ag); chars(s, fb);
  },
  'R4-155': () => {
    const s = new Stage('R4-155', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Beast Whisperer', "Witch's Clinic", 'Swamp', ...n(8, 'Forest')], graveyard: ['Scavenged Brawler'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }]);
    const sk = s.findAny('Skullbriar, the Walking Grave', 0, 'command'), wc = bf(s, "Witch's Clinic"), br = s.findAny('Scavenged Brawler', 0, 'graveyard');
    order(s); logBlock(s, 1);
    const hand = () => { zone(s, 'hand'); s.note(`hand size ${s.t.players[0].zones.hand.length}`); };
    s.put('Skullbriar, the Walking Grave', 0, {}, { from: 'command', pay: ['Swamp', 'Forest'] }); s.show('cast'); s.resolveTop(); s.show('first resolved'); hand(); s.settle(); s.show('Skullbriar resolved'); chars(s, sk);
    s.will(/target|Brawler/i, asked(s, () => [sk]), 0);
    s.use(br, ab(s, br, /counter/i), 0, { pay: n(5, 'Forest'), zone: 'graveyard' }); s.show('Brawler activated'); zone(s, 'exile'); s.settle(); s.show('Brawler resolved'); chars(s, sk);
    s.will(/target/i, asked(s, () => [sk]), 0);
    s.use(wc, ab(s, wc, /lifelink/i), 0, { pay: n(2, 'Forest') }); s.settle(); s.show('Clinic resolved'); chars(s, sk);
    s.attack([sk]); s.show('after attack()'); where(s); lives(s); walk(s, 'combat_damage'); s.show('combat damage, trigger on the stack'); lives(s); stay(s); s.show('trigger resolved'); lives(s); chars(s, sk); walk(s, 'main2'); lower(s); s.show('main 2'); lives(s); chars(s, sk);
    give(s, 1);
    s.will(/target/i, asked(s, () => [sk]), 1);
    s.will(/command zone/i, asked(s, () => true), 0, true);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.settle(); s.show('Swords resolved'); lives(s); zone(s, 'command'); zone(s, 'exile'); chars(s, sk);
  },
  'R4-156': () => {
    const s = new Stage('R4-156', [{ battlefield: ['Sword of Truth and Justice', 'Up the Beanstalk', 'Lab Bear', 'Forest', 'Forest'] }, { hand: ['Force of Vigor', 'Wargling'] }, {}]);
    const sw = bf(s, 'Sword of Truth and Justice'), bs = bf(s, 'Up the Beanstalk'), be = bf(s, 'Lab Bear'), wa = s.findAny('Wargling', 1), fv = s.findAny('Force of Vigor', 1);
    s.setup({ type: 'poison', seat: 2, delta: 1 }); lives(s);
    order(s); logBlock(s, 2); logBlock(s, 1);
    s.will(/target/i, asked(s, () => [be]), 0);
    s.use(sw, ab(s, sw, /attach/i), 0, { pay: ['Forest', 'Forest'] }); s.settle(); s.show('equipped'); chars(s, be);
    s.attack([be], 2); walk(s, 'combat_damage'); s.show('Sword trigger on the stack'); lives(s);
    give(s, 1);
    s.will(/exile/i, asked(s, () => [wa]), 1);
    s.will(/target/i, asked(s, () => [sw, bs]), 1);
    const alt = altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 1, fv)[0]; s.note(`alternative cost offered: ${JSON.stringify(alt)}`);
    s.will(/proliferate/i, asked(s, (q) => [be, 'p2']), 0);
    s.put('Force of Vigor', 1, { alt: alt?.alt }, { pay: [] }); s.show('Force cast'); stay(s); s.show('Force resolved'); chars(s, be);
    stay(s); s.show('Sword trigger resolved'); lives(s); chars(s, be); lower(s); adv(s, 'main2'); s.show('main 2'); lives(s); chars(s, be);
  },
  'R4-157': () => {
    const s = new Stage('R4-157', [{ battlefield: ['Siren Stormtamer', 'Lab Elf', 'Island', 'Island', 'Swamp'], hand: ['Ingenious Infiltrator'] }, { battlefield: ['Lab Bear', 'Plains'], hand: ['Swords to Plowshares'] }]);
    const st = bf(s, 'Siren Stormtamer'), elf = bf(s, 'Lab Elf'), inf = s.findAny('Ingenious Infiltrator', 0), sw = s.findAny('Swords to Plowshares', 1);
    order(s); logBlock(s, 1);
    s.attack([st, elf]); walk(s, 'declare_blockers'); s.show('declare blockers'); where(s); lower(s);
    s.will(/ninjutsu/i, asked(s, () => [elf]), 0);
    s.use(inf, ab(s, inf, /ninjutsu/i), 0, { pay: ['Island', 'Swamp'], zone: 'hand' }); s.show('ninjutsu activated'); zone(s, 'hand'); stay(s); s.show('ninjutsu resolved'); chars(s, inf); where(s);
    give(s, 1);
    s.will(/target/i, asked(s, () => [inf]), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast');
    give(s, 0);
    s.will(/target/i, asked(s, (q) => [q.among.find((i) => s.label(i) === 'Swords to Plowshares')]), 0);
    s.use(st, ab(s, st, /counter/i), 0, { pay: ['Island'] }); s.show('Stormtamer activated'); stay(s); s.show('resolved'); lives(s); zone(s, 'graveyard'); zone(s, 'graveyard', 1); zone(s, 'exile'); where(s);
    lower(s); adv(s, 'main2'); s.settle(); s.show('main 2'); lives(s); zone(s, 'hand'); s.note(`hand size ${s.t.players[0].zones.hand.length}`); chars(s, inf);
  },
  'R4-158': () => {
    const s = new Stage('R4-158', [{ battlefield: ['Oran-Rief, the Vastwood', ...n(7, 'Forest'), 'Lab Elf', 'Lab Bear'], hand: ['Allosaurus Shepherd'] }, { battlefield: ['Island', 'Island'], hand: ['Counterspell'] }, {}]);
    const or = bf(s, 'Oran-Rief, the Vastwood'), elf = bf(s, 'Lab Elf'), be = bf(s, 'Lab Bear'), sh = s.findAny('Allosaurus Shepherd', 0);
    order(s); logBlock(s, 1); logBlock(s, 2);
    s.put('Allosaurus Shepherd', 0, {}, { pay: ['Forest'] }); s.show('Shepherd cast');
    give(s, 1);
    s.will(/target/i, asked(s, (q) => [q.among.find((i) => s.label(i) === 'Allosaurus Shepherd')]), 1);
    s.put('Counterspell', 1, {}, { pay: ['Island', 'Island'] }); s.show('Counterspell cast'); stay(s); s.show('Counterspell resolved'); zone(s, 'graveyard', 1); stay(s); s.show('Shepherd resolved'); chars(s, sh); lower(s);
    s.use(sh, ab(s, sh, /Dinosaur/i), 0, { pay: n(6, 'Forest') }); s.settle(); s.show('ability resolved'); for (const i of [sh, elf, be]) chars(s, i);
    s.use(or, ab(s, or, /\+1\/\+1/), 0, { pay: [] }); s.settle(); s.show('Oran-Rief resolved'); for (const i of [sh, elf, be]) chars(s, i);
    s.attack([elf]); s.settle(); adv(s, 'main2'); s.show('main 2'); lives(s); for (const i of [sh, elf, be]) chars(s, i);
  },
  'R4-159': () => {
    const s = new Stage('R4-159', [{ battlefield: ['Lab Dragon', ...n(3, 'Plains')], hand: ['Temple of Enlightenment', 'Spectacular Spider-Man'], library: ['Lab Bear'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }]);
    const dr = bf(s, 'Lab Dragon'), bear = s.findAny('Lab Bear', 0, 'library');
    order(s); logBlock(s, 1);
    const top = (t: string) => s.note(`${t}: top of your library ${s.t.players[0].zones.library.slice(0, 2).map((i) => s.name(i)).join(', ')}; bottom ${s.name(s.t.players[0].zones.library.at(-1))}`);
    top('before');
    s.will(/scry/i, asked(s, (q) => q.kind === 'order_library' ? { top: [], away: [bear] } : q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => /bottom/i.test(o))) : q.kind === 'may' ? true : [bear]), 0);
    s.land('Temple of Enlightenment'); s.show('Temple played, trigger'); const te = bf(s, 'Temple of Enlightenment'); chars(s, te);
    give(s, 1);
    s.will(/target/i, asked(s, () => [dr]), 1);
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast');
    give(s, 0);
    s.put('Spectacular Spider-Man', 0, {}, { pay: ['Plains', 'Plains'] }); s.show('Spider-Man cast'); stay(s); s.show('Spider-Man resolved'); const sm = bf(s, 'Spectacular Spider-Man'); chars(s, sm);
    s.use(sm, ab(s, sm, /hexproof/i), 0, { pay: ['Plains'] }); s.show('ability activated'); stay(s); s.show('ability resolved'); chars(s, dr);
    stay(s); s.show('next resolved'); lives(s); chars(s, dr);
    stay(s); s.show('scry resolved'); top('after');
    lower(s); s.attack([dr]); s.settle(); adv(s, 'main2'); s.show('main 2'); lives(s); zone(s, 'graveyard'); zone(s, 'graveyard', 1);
  },
  'R4-160': () => {
    const s = new Stage('R4-160', [{ battlefield: ['Anzrag, the Quake-Mole', 'Jukai Naturalist', ...n(5, 'Forest')], hand: ['Return of the Wildspeaker'] }, { battlefield: ['Lab Bear'] }]);
    const an = bf(s, 'Anzrag, the Quake-Mole'), ju = bf(s, 'Jukai Naturalist'), be = bf(s, 'Lab Bear', 1);
    order(s);
    blockWith(s, 1, [be]); blocks(s, 1, 'Lab Bear', /Anzrag/); logBlock(s, 1);
    s.attack([an]); walk(s, 'declare_blockers'); s.show('blocked, trigger on stack'); where(s); chars(s, an);
    s.will(/Wildspeaker|choose 1/i, asked(s, (q) => q.kind === 'choose_modes' ? [String(Math.max(0, q.options.findIndex((o) => /\+3\/\+3/.test(o))))] : Math.max(0, (q.options ?? []).findIndex((o) => /\+3/.test(o)))), 0);
    s.put('Return of the Wildspeaker', 0, {}, { pay: n(5, 'Forest') }); s.show('Wildspeaker cast'); stay(s); s.show('Wildspeaker resolved'); chars(s, an); chars(s, ju); stay(s); s.show('Anzrag trigger resolved'); chars(s, an); where(s);
    walk(s, 'end_of_combat'); s.show('end of first combat'); lives(s); zone(s, 'graveyard', 1); chars(s, an);
    walk(s, 'beginning_of_combat'); lower(s); s.show('next combat'); chars(s, an); where(s);
    s.attack([an]); s.show('second attack'); where(s); chars(s, an); walk(s, 'end_of_combat'); s.show('end of second combat'); lives(s); where(s);
    lower(s); s.act({ kind: 'advance', seat: 0, until: 'main2' }, 'goes on'); s.replies(); where(s); s.show('next phase'); lives(s);
  },
  'R4-161': () => {
    const s = new Stage('R4-161', [{ battlefield: ['Weaver of Harmony', 'Satyr Enchanter', 'Restless Prairie', ...n(6, 'Forest'), 'Plains'], hand: ['Up the Beanstalk'] }, {}, {}]);
    const we = bf(s, 'Weaver of Harmony'), se = bf(s, 'Satyr Enchanter'), pr = bf(s, 'Restless Prairie');
    order(s); logBlock(s, 1); logBlock(s, 2);
    const hand = () => { zone(s, 'hand'); s.note(`hand size ${s.t.players[0].zones.hand.length}`); };
    s.put('Up the Beanstalk', 0, {}, { pay: ['Forest', 'Forest'] }); s.show('cast, Enchanter trigger');
    s.note('try Weaver at the Enchanter trigger');
    const cp = ab(s, we, /copy/i);
    s.use(we, cp, 0, { pay: ['Forest'], hold: true });
    if (s.question) { const q = s.question; s.note(`question ${q.kind} "${q.text}" offers ${JSON.stringify((q.among ?? []).map((i) => s.label(i)))}`); s.act({ kind: 'cancel', seat: 0 }, 'cancel'); }
    s.show('after the try'); stay(s); s.show('Enchanter trigger resolved'); hand(); stay(s); s.show('Beanstalk resolved, enter trigger');
    s.will(/target/i, asked(s, (q) => [q.among.find((i) => s.label(i) === 'Up the Beanstalk')]), 0);
    s.use(we, cp, 0, { pay: ['Forest'] }); s.show('Weaver activated'); stay(s); s.show('Weaver ability resolved'); stay(s); s.show('copy resolved'); hand(); stay(s); s.show('original resolved'); hand(); lower(s);
    chars(s, se); chars(s, we);
    s.use(pr, ab(s, pr, /becomes|creature/i), 0, { pay: ['Forest', 'Forest', 'Forest', 'Plains'] }); s.settle(); s.show('Prairie animated'); chars(s, pr); chars(s, se); chars(s, we);
    s.attack([pr, se]); s.show('attack'); where(s); stay(s); s.show('Prairie trigger resolved'); for (const i of [pr, se, we]) chars(s, i); lower(s); adv(s, 'main2'); s.show('main 2'); lives(s); for (const i of [pr, se, we]) chars(s, i);
  },
  'R4-162': () => { titanic(false); titanic(true); },
  'R4-163': () => {
    const s = new Stage('R4-163', [{ command: ['Skullbriar, the Walking Grave'], battlefield: ['Aura Shards', 'Lurking Predators', 'Swamp', 'Forest'], hand: ['Deflecting Swat'], library: ['Lab Bear'] }, { battlefield: ['Lab Relic', 'Rhythm of the Wild', 'Staff of the Storyteller', 'Jefferies Tube'], hand: ['Force of Vigor', 'Wargling'] }]);
    const au = bf(s, 'Aura Shards'), lp = bf(s, 'Lurking Predators'), re = bf(s, 'Lab Relic', 1), rh = bf(s, 'Rhythm of the Wild', 1), sf = bf(s, 'Staff of the Storyteller', 1), tu = bf(s, 'Jefferies Tube', 1), wa = s.findAny('Wargling', 1), fv = s.findAny('Force of Vigor', 1), sw = s.findAny('Deflecting Swat', 0);
    order(s);
    s.will(/target.*Aura Shards|Aura Shards.*target/i, asked(s, () => [re]), 0);
    s.put('Skullbriar, the Walking Grave', 0, {}, { from: 'command', pay: ['Swamp', 'Forest'] }); s.resolveTop(); s.replies(); s.show('Skullbriar resolved, Shards trigger on stack');
    give(s, 1);
    s.will(/exile/i, asked(s, () => [wa]), 1);
    s.will(/Force of Vigor/i, asked(s, () => [au, lp]), 1);
    s.will(/target.*Aura Shards|Aura Shards.*target/i, asked(s, () => [rh]), 0);
    s.will(/destroy that|destroy.*\?/i, asked(s, () => true), 0, true);
    const alt = altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 1, fv)[0]; s.note(`alternative cost offered: ${JSON.stringify(alt)}`);
    s.put('Force of Vigor', 1, { alt: alt?.alt }, { pay: [] }); s.show('Force cast'); stay(s); s.replies(); s.show('Lurking Predators resolved'); stay(s); s.show('second Shards trigger resolved'); zone(s, 'graveyard', 1);
    give(s, 0);
    const sa = altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 0, sw)[0]; s.note(`alternative cost offered for Swat: ${JSON.stringify(sa)}`);
    s.will(/new target|change.*target|choose new|Deflecting Swat/i, asked(s, (q) => q.kind === 'may' ? true : q.among?.some((i) => s.label(i) === 'Force of Vigor') ? [q.among.find((i) => s.label(i) === 'Force of Vigor')] : [sf, tu].filter((i) => q.among.includes(i)).slice(0, q.max)), 0, true);
    s.put('Deflecting Swat', 0, sa ? { alt: sa.alt } : {}, { pay: [] }); s.show('Swat cast'); stay(s); s.show('Swat resolved'); where(s);
    stay(s); s.show('Force resolved'); zone(s, 'graveyard', 1); zone(s, 'graveyard');
    stay(s); s.show('first Shards trigger resolved'); zone(s, 'graveyard', 1); zone(s, 'battlefield', 1); zone(s, 'battlefield');
  },
  'R4-164': () => {
    const s = new Stage('R4-164', [{ battlefield: n(9, 'Plains'), hand: ['Staff of the Storyteller', 'Grand Crescendo', 'Resolute Reinforcements'] }, {}, {}, {}]);
    order(s);
    const story = () => { const st = bf(s, 'Staff of the Storyteller'); s.note(`Staff counters ${JSON.stringify(s.t.cards[st]?.counters)} ${s.t.cards[st]?.tapped ? 'TAPPED' : 'untapped'}`); };
    const hand = () => { zone(s, 'hand'); s.note(`hand size ${s.t.players[0].zones.hand.length}`); };
    s.put('Staff of the Storyteller', 0, {}, { pay: n(2, 'Plains') }); s.resolveTop(); s.show('Staff resolved'); s.resolveTop(); s.show('enter trigger resolved'); s.settle(); s.show('counter trigger resolved'); story();
    s.put('Grand Crescendo', 0, { x: 2 }, { pay: n(4, 'Plains') }); s.show('Crescendo cast');
    s.put('Resolute Reinforcements', 0, {}, { pay: n(2, 'Plains') }); s.show('Reinforcements cast'); stay(s); s.show('Reinforcements resolved'); stay(s); s.show('its trigger resolved'); stay(s); s.show('Staff trigger resolved'); story();
    stay(s); s.show('Crescendo resolved'); stay(s); s.show('Staff trigger resolved'); story(); lower(s); for (const i of s.t.players[0].zones.battlefield) if (!/Plains/.test(s.name(i))) chars(s, i);
    const st = bf(s, 'Staff of the Storyteller');
    hand(); s.use(st, ab(s, st, /draw/i), 0, { pay: ['Plains'] }); s.show('Staff activated'); story(); s.settle(); s.show('resolved'); hand(); story();
  },
  'R4-165': () => {
    const s = new Stage('R4-165', [{ battlefield: ['Up the Beanstalk', ...n(7, 'Forest'), 'Island'], hand: ['Gruul Turf', 'Vorinclex, Monstrous Raider', 'Double Major'] }, {}]);
    const fo = perms(s, 'Forest')[0];
    order(s); logBlock(s, 1);
    const pool = () => s.note(`pool ${JSON.stringify(s.snap?.pool ?? null)}`);
    const hand = () => { zone(s, 'hand'); s.note(`hand size ${s.t.players[0].zones.hand.length}`); };
    s.will(/return/i, asked(s, () => [fo]), 0);
    s.land('Gruul Turf'); s.show('Turf played, trigger on stack'); const gt = bf(s, 'Gruul Turf'); chars(s, gt);
    s.use(fo, Math.max(0, ab(s, fo, /add/i)), 0, { pay: [] }); s.show('Forest tapped for G'); pool();
    s.settle(); s.show('Turf trigger resolved'); pool(); zone(s, 'hand');
    s.put('Vorinclex, Monstrous Raider', 0, {}, { pay: n(5, 'Forest') }); s.show('Vorinclex cast'); pool();
    s.will(/target/i, asked(s, (q) => [q.among.find((i) => /Vorinclex/.test(s.label(i)))]), 0);
    s.put('Double Major', 0, {}, { pay: ['Forest', 'Island'] }); s.show('Double Major cast'); pool(); hand();
    stay(s); s.show('first item resolved'); stay(s); s.show('second item resolved'); hand(); const vo = () => s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Vorinclex, Monstrous Raider'); for (const i of vo()) chars(s, i); s.settle(); s.show('all resolved'); for (const i of vo()) chars(s, i); hand();
    lower(s); s.note(`Vorinclexes on battlefield: ${vo().length}`); s.attack(vo()); s.show('attack'); where(s); s.settle(); adv(s, 'main2'); s.show('main 2'); lives(s); hand(); zone(s, 'graveyard'); chars(s, gt);
  },
});
