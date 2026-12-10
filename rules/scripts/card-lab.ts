/**
 * Card lab: every card of the app's decks, one at a time, through the real engine on a stock board.
 *
 * For each card: cast it (or play it, if a land), answer what the engine asks (yes to "you may",
 * the first legal targets), resolve, use each of its activated abilities, then play two turns on
 * with it attacking. Everything the engine leaves to the players ("by hand" notes), refuses or
 * crashes on is collected, per card and ranked by how many cards hit it.
 *
 *   npx tsx rules/scripts/card-lab.ts                 # every app-deck card
 *   npx tsx rules/scripts/card-lab.ts --only "Teferi's Protection,Rancor"
 *   npx tsx rules/scripts/card-lab.ts --json out.json
 *   npx tsx rules/scripts/card-lab.ts --names list.txt            # exact names, one per line (names with commas)
 *   npx tsx rules/scripts/card-lab.ts --records draft.json        # try draft records ({ oracleId: { faces } }) over records.json
 *
 * Needs the same local, gitignored files as judge-sim (app-decks.json, the Scryfall oracle bulk).
 * It is a gap finder, not a judge: a clean run means the engine did something for every part of
 * the card, not that what it did is right.
 */
import fs from 'node:fs';
import { apply, createTable } from '@/game/core';
import type { CardDef, TableEvent, TableState } from '@/game/types';
import RECORDS from '../data/records.json';
import { behaviourFor, type CouncilRecords } from '../engine/catalog';
import { rulesStep, snapshotOf, type RulesAction } from '../engine/live';
import { withTokens } from '../engine/tokens';
import type { CardBehaviour } from '../behaviour/types';
import { looseEnds } from '../behaviour/types';
import type { Answer, Question } from '../stack/resolve';
import { appDecks, defOf, oracleCards } from './judge-sim/decks';

const args = process.argv.slice(2);
const opt = (k: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
const ONLY = opt('only')?.split(',').map((s) => s.trim().toLowerCase());
const JSON_OUT = opt('json');
const NAMES = opt('names') ? new Set(fs.readFileSync(opt('names')!, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean)) : null;
/** Draft records tried over the committed ones (a writer's file, or a checker's `agreed`). */
const DRAFT: CouncilRecords = (() => {
  if (!opt('records')) return {};
  const j = JSON.parse(fs.readFileSync(opt('records')!, 'utf8')) as Record<string, unknown>;
  return ((j.agreed ?? j.records ?? j) as CouncilRecords);
})();
const VERBOSE = args.includes('--verbose');

const filler = (id: string, typeLine: string, extra: Partial<CardDef> = {}): CardDef => ({ id, name: id, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], ...extra });
const FILLER: CardDef[] = [
  filler('Lab Bear', 'Creature — Bear', { power: '2', toughness: '2', manaCost: '{1}{G}', manaValue: 2, colors: ['G'] }),
  filler('Lab Elf', 'Creature — Elf Druid', { power: '1', toughness: '1', manaCost: '{G}', manaValue: 1, colors: ['G'] }),
  filler('Lab Dragon', 'Creature — Dragon', { power: '5', toughness: '5', manaCost: '{4}{R}{R}', manaValue: 6, colors: ['R'], oracleText: 'Flying' }),
  filler('Lab Relic', 'Artifact', { manaCost: '{2}', manaValue: 2 }),
  filler('Lab Blade', 'Artifact — Equipment', { manaCost: '{1}', manaValue: 1, oracleText: 'Equipped creature gets +1/+1.\nEquip {1}' }),
  filler('Lab Shrine', 'Enchantment', { manaCost: '{1}{W}', manaValue: 2, colors: ['W'] }),
  filler('Lab Bolt', 'Instant', { manaCost: '{R}', manaValue: 1, colors: ['R'], oracleText: 'Lab Bolt deals 1 damage to any target.' }),
  filler('Lab Rite', 'Sorcery', { manaCost: '{1}{B}', manaValue: 2, colors: ['B'], oracleText: 'Draw a card.' }),
  filler('Forest', 'Basic Land — Forest'), filler('Island', 'Basic Land — Island'), filler('Swamp', 'Basic Land — Swamp'),
  filler('Mountain', 'Basic Land — Mountain'), filler('Plains', 'Basic Land — Plains'),
];
const BOARD = ['Lab Bear', 'Lab Bear', 'Lab Elf', 'Lab Dragon', 'Lab Relic', 'Lab Blade', 'Lab Shrine', 'Forest', 'Island', 'Swamp', 'Mountain', 'Plains', 'Forest', 'Island', 'Swamp', 'Mountain', 'Plains'];
const YARD = ['Lab Bear', 'Lab Dragon', 'Lab Bolt', 'Lab Relic', 'Forest'];
const HAND = ['Lab Bear', 'Lab Bolt', 'Forest', 'Lab Rite'];
const LIBRARY = ['Lab Bear', 'Forest', 'Lab Bolt', 'Lab Elf', 'Island', 'Lab Relic', 'Lab Dragon', 'Swamp', 'Lab Rite', 'Lab Shrine', 'Mountain', 'Lab Bear', 'Plains', 'Lab Blade', 'Forest', 'Lab Elf'];

interface Report { name: string; source: 'council' | 'reader' | 'none'; loose: string[]; notes: string[]; errors: string[]; crashed?: string; steps: number }

/** The plain choice that exercises the most: yes to "you may", the first legal picks, 2 for a number. */
function answerFor(q: Question): Answer {
  switch (q.kind) {
    case 'may': return true;
    case 'pay': return false;
    case 'choose_objects': return q.among.slice(0, Math.max(q.min, Math.min(1, q.max)));
    case 'order_library': return { top: q.cards.slice(0, 1), away: q.cards.slice(1) };
    case 'choose_option': return 0;
    case 'search': return q.among.slice(0, q.max);
    case 'number': return 2;
    case 'dig': return { top: q.fit.slice(0, Math.max(q.min, Math.min(1, q.max))), away: q.cards };
    case 'roll': return Math.ceil(q.sides / 2);
    case 'choose_modes': return q.options.map((_, i) => String(i)).filter((i) => !q.unavailable?.[i]).slice(0, Math.max(q.min, 1));
    case 'order_items': return q.items.map((i) => i.id);
    case 'divide': return q.preset;
  }
}

function runCard(def: CardDef, behaviour: CardBehaviour | null, source: Report['source']): Report {
  const rep: Report = { name: def.name, source, loose: behaviour ? looseEnds(behaviour.faces) : [], notes: [], errors: [], steps: 0 };
  const defs = [...FILLER, def];
  const behaviours: Record<string, CardBehaviour | null> = Object.fromEntries(defs.map((d) => [d.id, d === def ? behaviour : behaviourFor(d, {})]));
  const behaviourOf = withTokens((id: string) => behaviours[id] ?? null);
  const byName = (n: string) => defs.find((d) => d.name === n)!;
  const deckOf = (seat: number) => ({ deckId: `d${seat}`, name: 'lab', commanders: [], library: [...(seat === 0 ? [def] : []), ...[...BOARD, ...YARD, ...HAND, ...LIBRARY].map(byName)].map((d) => ({ def: d, quantity: 1 })) });
  let t: TableState = createTable([{ name: 'You', deck: deckOf(0) }, { name: 'Opp', deck: deckOf(1) }]);
  t = { ...t, phase: 'playing', turn: 3 };
  const take = (seat: number, name: string) => t.players[seat].zones.library.find((i) => t.defs[t.cards[i].defId].name === name)!;
  const setup = (e: TableEvent) => { t = apply(t, e); };
  for (const seat of [0, 1]) {
    for (const n of BOARD) setup({ type: 'move', seat, iids: [take(seat, n)], to: 'battlefield' });
    for (const n of YARD) setup({ type: 'move', seat, iids: [take(seat, n)], to: 'graveyard' });
    for (const n of HAND) setup({ type: 'move', seat, iids: [take(seat, n)], to: 'hand' });
  }
  const cut = take(0, def.name);
  setup({ type: 'move', seat: 0, iids: [cut], to: 'hand' });

  const seen = new Set<string>();
  const act = (a: RulesAction, label: string): boolean => {
    rep.steps++;
    let r;
    try { r = rulesStep(t, a, behaviourOf); } catch (err) { rep.crashed = `${label}: ${(err as Error).message}`; return false; }
    if (r.error) { rep.errors.push(`${label}: ${r.error}`); return false; }
    for (const e of r.events) t = apply(t, e);
    const s = snapshotOf(t);
    for (const n of s?.recent ?? []) if (!seen.has(n)) { seen.add(n); if (!INFORMATIONAL.test(n) && !INFORMATIONAL_CASTING.test(n) && !INFORMATIONAL_PLAYER.test(n)) rep.notes.push(n); }
    if (s?.stuck) rep.errors.push(`${label}: STUCK on ${s.stuck.what}`);
    return true;
  };
  /** Answer questions and pass until the stack is empty and nothing is asked (or it stops moving). */
  const drain = (label: string) => {
    for (let i = 0; i < 120; i++) {
      const s = snapshotOf(t);
      if (!s || s.stuck || rep.crashed) return;
      if (s.pending) {
        const q = s.private[String(s.pending.seat)]?.question;
        if (!q) { rep.errors.push(`${label}: asked "${s.pending.text}" with no question`); return; }
        if (!act({ kind: 'answer', seat: s.pending.seat, answer: answerFor(q) }, `${label} answer(${q.kind})`)) {
          // Crew / saddle: one creature wasn't enough power; tap everything offered instead (not a gap).
          if (q.kind === 'choose_objects' && /total power \d+, (crew|saddle) needs/.test(rep.errors[rep.errors.length - 1] ?? '')) {
            rep.errors.pop();
            if (act({ kind: 'answer', seat: s.pending.seat, answer: q.among.slice(0, q.max) }, `${label} answer(all)`)) continue;
          }
          if (!act({ kind: 'cancel', seat: s.pending.seat }, `${label} cancel`)) return;
        }
        continue;
      }
      if (!s.stack.items.length) return;
      const seat = s.stack.priority;
      if (seat === null || seat === undefined) return;
      if (!act({ kind: 'pass', seat }, `${label} pass`)) return;
    }
    rep.errors.push(`${label}: still not settled after 120 steps`);
  };
  const where = () => (['battlefield', 'graveyard', 'exile', 'hand', 'library', 'command'] as const).find((z) => t.players.some((p) => p.zones[z].includes(cut)));

  act({ kind: 'start' }, 'start');
  // Abilities that work from the hand (cycling, channel) or the graveyard (unearth, eternalize): each on its
  // own copy of the table, so the card is still in hand for the cast below.
  for (const zone of ['hand', 'graveyard'] as const) {
    (behaviour?.faces[0]?.abilities ?? []).forEach((ab, index) => {
      if (ab.kind !== 'activated' || (ab.zone ?? 'battlefield') !== zone || rep.crashed) return;
      const saved = t;
      if (zone === 'graveyard') setup({ type: 'move', seat: 0, iids: [cut], to: 'graveyard' });
      // (a card moved to the graveyard keeps its id at this two-seat table only if ids aren't hidden: find it by name)
      const iid = t.players[0].zones[zone].find((i) => t.cards[i].defId === def.id) ?? cut;
      if (act({ kind: 'activate', seat: 0, iid, index, face: 0, pay: { self: true }, x: 2 }, `activate from ${zone} #${index}`)) drain(`activate from ${zone} #${index}`);
      t = saved;
    });
  }
  const isLand = /\bLand\b/.test((def.faces?.[0]?.typeLine ?? def.typeLine ?? '').split(' — ')[0]);
  if (isLand) act({ kind: 'play_land', seat: 0, iid: cut }, 'play land');
  else act({ kind: 'cast', seat: 0, iid: cut, pay: { self: true }, info: { x: 2 } }, 'cast');
  drain('cast');
  /** Its activated abilities, each once (mana abilities too); a refusal for timing reasons is tried again later. */
  const done = new Set<number>();
  const activateAll = (label: string, last: boolean) => {
    if (where() !== 'battlefield' || !behaviour) return;
    const face = t.cards[cut].faceIndex;
    (behaviour.faces[face]?.abilities ?? []).forEach((ab, index) => {
      if (ab.kind !== 'activated' || rep.crashed || done.has(index)) return;
      if ((ab.zone ?? 'battlefield') !== 'battlefield' || where() !== 'battlefield') return;
      // Untapped for each one, so "it is already tapped" isn't what stops it.
      if (t.cards[cut]?.tapped) setup({ type: 'tap', seat: 0, iids: [cut], tapped: false });
      const before = rep.errors.length;
      const ok = act({ kind: 'activate', seat: 0, iid: cut, index, face, pay: { self: true }, x: 2 }, `${label} #${index}`);
      if (ok) { done.add(index); drain(`${label} #${index}`); }
      // Summoning sickness, loyalty already used, sorcery timing: not a gap; try again next turn.
      else if (!last && /summoning sickness|already used a loyalty|only as a sorcery|Only after blockers|during your turn/i.test(rep.errors[rep.errors.length - 1] ?? '')) rep.errors.length = before;
    });
  };
  activateAll('activate', false);
  // Two turns on: the opponent's, then ours (its abilities again in our main phase, then attacking with everything).
  for (let turn = 0; turn < 2 && !rep.crashed; turn++) {
    for (let i = 0; i < 40; i++) {
      const s = snapshotOf(t);
      if (!s || s.stuck || rep.crashed) break;
      const startTurn = t.turn;
      if (s.pending || s.stack.items.length) { drain(`turn+${turn + 1}`); if (snapshotOf(t)?.pending) break; continue; }
      if (!act({ kind: 'advance', seat: t.activeSeat, until: 'next_turn' }, `turn+${turn + 1} advance`)) break;
      if (t.turn !== startTurn && !snapshotOf(t)?.pending && !snapshotOf(t)?.stack.items.length) break;
    }
  }
  drain('next turn');
  // On to our main phase with priority (past upkeep and draw triggers).
  for (let i = 0; i < 12 && t.activeSeat === 0 && t.step !== 'main1' && !rep.crashed; i++) {
    const s = snapshotOf(t);
    if (!s || s.stuck) break;
    if (s.pending || s.stack.items.length) { drain('to main'); continue; }
    if (!act({ kind: 'pass', seat: s.stack.priority ?? 0 }, 'to main pass')) break;
  }
  if (t.activeSeat === 0 && t.step === 'main1' && snapshotOf(t)?.stack.priority === 0) activateAll('activate (next turn)', true);
  // Combat on our turn: attack with everything that can, then on to the end step.
  for (let i = 0; i < 30 && !rep.crashed; i++) {
    const s = snapshotOf(t);
    if (!s || s.stuck || t.activeSeat !== 0 || t.step === 'end' || t.step === 'cleanup') break;
    if (s.pending) {
      const q = s.private[String(s.pending.seat)]?.question;
      const attackAll = q?.kind === 'choose_objects' && s.pending.kind === 'combat' && s.pending.seat === 0 ? q.among.slice(0, q.max) : null;
      if (!q || !act({ kind: 'answer', seat: s.pending.seat, answer: attackAll ?? answerFor(q) }, 'combat answer')) break;
      continue;
    }
    if (s.stack.items.length) { drain('combat'); continue; }
    if (!act({ kind: 'pass', seat: s.stack.priority ?? 0 }, 'combat pass')) break;
  }
  drain('end');
  return rep;
}

/** Notes that only say what the engine did (a pump, a keyword granted, a rule applied): not gaps. */
/** What the mana and casting paths say for everyone to see (mana with strings attached, an adventure, a door, a copy). */
const INFORMATIONAL_CASTING = /adds [^(]+ \((only for|a spell it pays|it stays|its ability triggers)|the copy becomes a token|exiled on an adventure|\bunlocked \w|can't be countered \(the mana spent|is shuffled into its owner's library/;
const INFORMATIONAL = /gets [+−-]\d|gains? [a-z ,]+ until|can't [a-z ]+ until|regenerated:|nothing revealed, so it entered tapped|the order best for|entered tapped; its controller could|\bchose \w+$|no legal target, so the trigger is removed|fizzled, no legal targets|is now level|strive,|phased (out|in)|adds [WUBRGC\d]+ \(floating|has the city's blessing|foretold a card|\(when you do\)/;

/** What a resolved effect did to a player, said for everyone (a locked life total, protection, mana of a colour still to be named, a prepare spell cast). */
const INFORMATIONAL_PLAYER = /can't gain or lose life \(|gains protection from everything \(|adds any \d+ \(floating|was prepared: | casts costs \{[^}]+\} (less|more)/;

/** A note with the names and numbers taken out, so the same gap on different cards counts together. */
function normalize(note: string, name: string): string {
  let n = note;
  for (const part of [name, ...name.split(' // ')]) n = n.split(part).join('<card>');
  return n.replace(/\b(You|Opp)\b/g, '<player>').replace(/\b\d+\b/g, 'N').replace(/Lab (Bear|Elf|Dragon|Relic|Blade|Shrine|Bolt|Rite)/g, '<x>').slice(0, 140);
}

function main() {
  const by = oracleCards();
  const names = new Map<string, number>();
  for (const d of appDecks()) for (const c of new Set([...d.cards, ...d.commanders])) names.set(c, (names.get(c) ?? 0) + 1);
  const basics = new Set(['Forest', 'Island', 'Swamp', 'Mountain', 'Plains', 'Wastes']);
  const reports: Report[] = [];
  const missing: string[] = [];
  for (const name of [...names.keys()].sort()) {
    if (basics.has(name)) continue;
    if (ONLY && !ONLY.some((o) => name.toLowerCase().includes(o))) continue;
    if (NAMES && !NAMES.has(name)) continue;
    const c = by.get(name);
    if (!c) { missing.push(name); continue; }
    const def = defOf(c);
    const draft = DRAFT[def.id] as { name?: string; faces: unknown } | undefined;
    const b = behaviourFor(def, draft ? ({ ...(RECORDS as unknown as CouncilRecords), [def.id]: { name: def.name, ...draft } } as CouncilRecords) : (RECORDS as unknown as CouncilRecords));
    const source = !b ? 'none' : b.source === 'council' ? 'council' : 'reader';
    const rep = runCard(def, b, source);
    reports.push(rep);
    if (VERBOSE || ONLY || NAMES) console.log(`\n${rep.name} [${rep.source}]${rep.crashed ? `\n  CRASH ${rep.crashed}` : ''}${rep.errors.map((e) => `\n  ERR ${e}`).join('')}${rep.notes.map((n) => `\n  note ${n}`).join('')}${rep.loose.map((l) => `\n  loose ${l}`).join('')}`);
  }
  const tally = (pick: (r: Report) => string[]) => {
    const m = new Map<string, Set<string>>();
    for (const r of reports) for (const x of pick(r)) { const k = normalize(x, r.name); (m.get(k) ?? m.set(k, new Set()).get(k)!).add(r.name); }
    return [...m.entries()].sort((a, b) => b[1].size - a[1].size);
  };
  const clean = reports.filter((r) => !r.crashed && !r.errors.length && !r.notes.length && !r.loose.length);
  console.log(`\n${reports.length} cards: ${clean.length} clean, ${reports.filter((r) => r.crashed).length} crashed, ${reports.filter((r) => r.errors.length).length} with refusals, ${reports.filter((r) => r.notes.length).length} with notes, ${reports.filter((r) => r.loose.length).length} with parts left in words${missing.length ? `; ${missing.length} not in the card file` : ''}`);
  const show = (title: string, rows: [string, Set<string>][], max = 80) => {
    console.log(`\n## ${title}`);
    for (const [k, cards] of rows.slice(0, max)) console.log(`${String(cards.size).padStart(4)}  ${k}   e.g. ${[...cards].slice(0, 3).join('; ')}`);
  };
  show('Crashes', tally((r) => (r.crashed ? [r.crashed] : [])));
  show('Refusals', tally((r) => r.errors));
  show('Notes (left to the players)', tally((r) => r.notes), 150);
  if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify({ reports, missing }, null, 1));
}

main();
