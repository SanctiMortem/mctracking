/**
 * Audit of the computer opponent: plays computer-vs-computer games like ai-sim.ts (same deck pairing for two
 * seats, same Math.random seeding per game) with its own game loop, and looks at the WHOLE table before and
 * after every step (the audit sees everything; the computer does not) to count pointless or harmful plays.
 * Meant for before/after numbers per 100 games: copy this one file into an older checkout and run it there.
 *
 *   npx tsx rules/scripts/ai-audit.ts --games 175 --turns 40 --seed 1 --out audit.json
 *   npx tsx rules/scripts/ai-audit.ts --players 4 --games 36 --seed 1001 --turns 30 --examples 8
 *   npx tsx rules/scripts/ai-audit.ts --decks "Kaalia,Beorn" --games 4 --trace      # every step, and each finding where it happens
 *
 * Flags: --games N (20) --turns N (30) --seed N (1) --decks "a,b" (all) --players 2|3|4 (2) --examples N (5)
 * --out file.json (none) --trace. The engine's wall-time budget is raised to 10 minutes here (BUDGET.ms) so a loaded
 * machine doesn't end games as "engine stuck"; steps over 8 s are listed as slow_step. Two seats: the decks of ai-sim.ts (pool[g], pool[(7g+3)]); more seats: seat k of
 * game g plays pool[(g·P + k) mod pool], so the pool is walked and every deck plays.
 *
 * What each category counts (a finding is per seat; "the computer chose" = the action the opponent's decide()
 * returned and the engine accepted; when unsure a detector does not count):
 *
 *  wasted_activation / wasted_spell — a non-mana activation / a cast the computer chose, followed on the stack until it
 *    left it. The table and the rules overlay just before the step that resolved it are compared with just after.
 *    Ignored in the comparison: mana pools, the log, priority and pass bookkeeping, the stack item itself, the spell's
 *    own card going to a graveyard or exile (or back to hand/command zone), the turn's memory ("activated this
 *    turn", "once each turn"), loyalty and mode use, timestamps, card positions, minted-id counter, cards revealed.
 *    Counted when nothing else changed: no card, player, counter, zone, token, pump, continuous or delayed effect,
 *    permission, new stack item or trigger. A resolution that ONLY shuffled the library counts when the item's own
 *    effects search or shuffle (a search that found nothing). Not counted (unclear): the step that resolved it also
 *    resolved or removed another stack item, moved to another step or turn, or left a note for the players.
 *  refused_action — a cast or activation the computer chose that the engine refused (the driver fell back to a
 *    pass or the plain answer), or a question of its own cast it answered in a way the engine refused, so the
 *    driver dropped it ("question dropped"). Mana abilities count too.
 *  missed_land_drop — an own turn whose last main-phase pass (empty stack) had a land card (front face) in hand,
 *    land plays left (the engine's landsLeft), and no land played that turn.
 *  held_commander — an own turn, turn 4 or later: at its last main-phase pass a commander of its was in the command
 *    zone, the computer's own pay check (AiPlayer.payFor: spellCost with tax, suggestSources over untapped sources and
 *    the pool) said it can pay it and the timing allows a cast, it wasn't refused that turn, and no spell it cast that
 *    turn had a mana value at least the commander's cost with tax.
 *  no_block_lethal — a seat that went from alive to 0 life or lost by life in a combat, declared fewer blockers than
 *    it could, where a simple estimate says blocks would have kept it alive: the attackers on it (damage as the
 *    engine's combat maths gives it, doubled for double strike) sorted biggest first, each gets one of its untapped
 *    able blockers (the engine's blockChoices: flying, reach, "can't be blocked" counted), menace attackers are
 *    left unblocked, trample lets the excess through. Only counted when the same estimate with the blocks it really
 *    made says the hit was lethal (so pumps or triggers after blocks didn't decide it).
 *  suicide_attack — an attacker that died in that combat (no longer on the battlefield when combat ended), dealt no
 *    combat damage to a player or planeswalker, and no blocker it damaged died. Not counted: an attack where the
 *    attackers' total damage on that defender reached its life (an all-in), a defender that died in the combat,
 *    an attacker that was goaded, has an "attacks" trigger, or was cast with blitz or dash.
 *  self_harm_target — an item the computer cast or activated whose harmful part (destroy, exile without a return,
 *    damage, bounce, tap, -N toughness pump, gain control, sacrifice, counter a spell) had one of its own permanents,
 *    itself, or its own spell as a target, while an opponent, an opponent's permanent or spell was a legal target
 *    for that slot (the engine's targetLegal).
 *  bad_discard — a discard at its own cleanup that put a land away while it had fewer than 5 lands on the
 *    battlefield and no land left in hand, or a nonland card while it had 7+ lands and kept a land in hand.
 *  unused_mana — mana in its pool (from its own mana abilities, its payments, or its own triggers) that was gone after
 *    a step or phase ended (no cast or activation in that step).
 *    Counted once per step end with mana lost; the JSON also has the total mana lost.
 *  idle_turn — an own turn after turn 3 with no cast and no non-mana activation by it, where at its last main-phase
 *    pass a permanent card (not an Aura, no {X}, not Equipment while it has no creature) in its hand was payable now by the computer's own check and the
 *    timing allowed it, and it wasn't refused that turn.
 *
 * Needs (gitignored, local): rules/data/generated/app-decks.json and the Scryfall oracle bulk file.
 */
import fs from 'node:fs';
import RECORDS from '../data/records.json';
import { buildCatalog, type CouncilRecords } from '../engine/catalog';
import { apply, createTable } from '@/game/core';
import { startEvents } from '@/game/actions';
import type { SeatId, TableState } from '@/game/types';
import { rulesStep, snapshotOf, type RulesAction, type RulesSnapshot } from '@/rules/engine/live';
import type { BehaviourOf, EngineView } from '@/rules/engine/run';
import { aiStep, waitingOn, type AiStep } from '../ai/driver';
import { defaultAnswer } from '@/rules/engine/sandbox';
import { AiPlayer } from '../ai/player';
import { rngOf, type Opponent } from '../ai/types';
import { charsFor } from '@/rules/engine/characteristics';
import { blockChoices, combatDamageOf } from '@/rules/engine/combat';
import { landsLeft, timingProblem } from '@/rules/engine/timing';
import { poolTotal } from '@/rules/engine/mana';
import { targetLegal, targetSlots } from '@/rules/stack/resolve';
import type { StackItem, Target } from '@/rules/stack/stack';
import type { CombatState } from '@/rules/state/overlay';
import { BUDGET } from '@/rules/engine/budget';
import { appDecks, tableDeckOf } from './judge-sim/decks';

// The engine stops a step after 8 s of wall time (rules/engine/budget.ts): on a loaded machine that reports engines
// stuck that aren't (and breaks replay). The audit gives it 10 minutes; the rounds limit still catches real loops.
// Steps slower than 8 s are listed apart as slow_step (seed, turn, step), not counted as anything the computer did.
BUDGET.ms = 600000;
const SLOW_MS = 8000;
const slowSteps: { seed: number; turn: number; step: string; ms: number; what: string }[] = [];

const args = process.argv.slice(2);
const opt = (k: string, d: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const GAMES = Number(opt('games', '20'));
const TURNS = Number(opt('turns', '30'));
const FROM = Number(opt('seed', '1'));
const PLAYERS = Math.max(2, Math.min(4, Number(opt('players', '2'))));
const EXAMPLES = Number(opt('examples', '5'));
const OUT = opt('out', '');
const TRACE = args.includes('--trace') || !!process.env.TRACE;
const only = opt('decks', '').split(',').map((s) => s.trim()).filter(Boolean);

const CATS = ['wasted_activation', 'wasted_spell', 'refused_action', 'missed_land_drop', 'held_commander', 'no_block_lethal', 'suicide_attack', 'self_harm_target', 'bad_discard', 'unused_mana', 'idle_turn'] as const;
type Cat = (typeof CATS)[number];
interface Finding { cat: Cat; seed: number; turn: number; step: string; seat: SeatId; deck: string; card: string; why: string }

const counts = new Map<Cat, number>(CATS.map((c) => [c, 0]));
const examples = new Map<Cat, Finding[]>(CATS.map((c) => [c, []]));
const cardsBy = new Map<Cat, Map<string, number>>(CATS.map((c) => [c, new Map()]));
const deckBy = new Map<string, Record<string, number>>();
let manaLost = 0;
const unclear = { resolution: 0, reasons: {} as Record<string, number> };
/** How much each detector looked at (so a 0 means "looked and found none"). */
const judged = { turns: 0, resolutions: 0, combats: 0, discards: 0, attackersDied: 0, combatDeaths: 0, harmfulTargets: 0 };

// ─── Small helpers ──────────────────────────────────────────────────────────

const snap = (t: TableState) => snapshotOf(t) as RulesSnapshot | null;
const frontType = (tl: string | null | undefined) => (tl ?? '').split(' — ')[0].split(' // ')[0];
const isLandDef = (t: TableState, iid: string) => /\bLand\b/.test(frontType(t.defs[t.cards[iid]?.defId]?.typeLine));
const nameOf = (t: TableState, iid: string | null | undefined) => (iid && t.defs[t.cards[iid]?.defId]?.name) || iid || '?';
const onBattlefield = (t: TableState, iid: string) => t.players.some((p) => p.zones.battlefield.includes(iid));
const zoneOf = (t: TableState, iid: string) => { for (const p of t.players) for (const [z, l] of Object.entries(p.zones)) if ((l as string[]).includes(iid)) return z; return null; };
const stepKey = (t: TableState) => `${t.turn}|${t.step ?? t.phase}`;
const evOf = (t: TableState): EngineView => ({ table: t, overlay: snap(t)!.overlay });
const poolOf = (t: TableState, seat: SeatId) => {
  const s = snap(t);
  if (!s) return 0;
  return poolTotal(s.pool?.[String(seat)]) + (s.tied?.[String(seat)] ?? []).reduce((n, x) => n + poolTotal(x.mana), 0);
};
const isMain = (t: TableState) => t.step === 'main1' || t.step === 'main2';
function stableJson(x: unknown): string {
  if (x === null || typeof x !== 'object') return JSON.stringify(x) ?? 'undefined';
  if (Array.isArray(x)) return `[${x.map(stableJson).join(',')}]`;
  const o = x as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stableJson(o[k])}`).join(',')}}`;
}

/** Overlay fields that are bookkeeping, not game state that matters. */
const OVERLAY_IGNORE = new Set(['memory', 'seq', 'unspent', 'stamps', 'loyaltyUsed', 'modesUsed', 'orderChoice', 'castOf', 'hurtBy']);
/** Snapshot fields compared besides the overlay and the stack (the rest is priority, pass, pool, notes, log). */
const SNAP_KEEP = ['held', 'adventures', 'handsShown', 'lookTop', 'topRevealed', 'keptMana'] as const;

/**
 * What changed between two tables, as a list of short labels (empty: nothing that matters). `ignoreCard`: the spell's
 * own card (its trip to the graveyard). `ignoreItem`: the stack item itself.
 */
function diffTables(a: TableState, b: TableState, ignoreItem: string, ignoreCard: string | null): { changes: string[]; libraryOrderOnly: boolean } {
  const out: string[] = [];
  let libOrder = false;
  const sa = snap(a)!, sb = snap(b)!;
  // Players: everything but the zones (compared below).
  a.players.forEach((pa, i) => {
    const pb = b.players[i];
    const { zones: za, ...ra } = pa;
    const { zones: zb, ...rb } = pb;
    if (stableJson(ra) !== stableJson(rb)) {
      for (const k of new Set([...Object.keys(ra), ...Object.keys(rb)])) if (stableJson((ra as never)[k]) !== stableJson((rb as never)[k])) out.push(`p${i}.${k}`);
    }
    for (const z of new Set([...Object.keys(za), ...Object.keys(zb)])) {
      const la = ((za as Record<string, string[]>)[z] ?? []).filter((x) => x !== ignoreCard);
      const lb = ((zb as Record<string, string[]>)[z] ?? []).filter((x) => x !== ignoreCard);
      if (la.join(',') === lb.join(',')) continue;
      if (z === 'library' && [...la].sort().join(',') === [...lb].sort().join(',')) { libOrder = true; continue; }
      out.push(`p${i}.${z}`);
    }
  });
  // Cards: every instance (positions aside), new ones included.
  for (const iid of new Set([...Object.keys(a.cards), ...Object.keys(b.cards)])) {
    if (iid === ignoreCard) continue;
    const ca = a.cards[iid], cb = b.cards[iid];
    if (!ca || !cb) { out.push(`card ${nameOf(ca ? a : b, iid)} ${ca ? 'gone' : 'new'}`); continue; }
    if (ca === cb) continue;
    const { pos: _pa, ...xa } = ca;
    const { pos: _pb, ...xb } = cb;
    if (stableJson(xa) !== stableJson(xb)) {
      for (const k of new Set([...Object.keys(xa), ...Object.keys(xb)])) if (stableJson((xa as never)[k]) !== stableJson((xb as never)[k])) out.push(`${nameOf(b, iid)}.${k}`);
    }
  }
  if (Object.keys(a.defs).length !== Object.keys(b.defs).length) out.push('defs');
  if (a.monarch !== b.monarch) out.push('monarch');
  if (a.initiative !== b.initiative) out.push('initiative');
  // The overlay.
  const oa = sa.overlay as unknown as Record<string, unknown>, ob = sb.overlay as unknown as Record<string, unknown>;
  for (const k of new Set([...Object.keys(oa), ...Object.keys(ob)])) {
    if (OVERLAY_IGNORE.has(k)) continue;
    if (oa[k] === ob[k]) continue;
    if (stableJson(oa[k]) !== stableJson(ob[k])) out.push(`overlay.${k}`);
  }
  for (const k of SNAP_KEEP) if (stableJson((sa as never)[k]) !== stableJson((sb as never)[k])) out.push(k);
  // New stack items or pending triggers (what the resolution set off).
  const idsA = new Set([...sa.stack.items, ...sa.stack.pendingTriggers].map((x) => x.id));
  const added = [...sb.stack.items, ...sb.stack.pendingTriggers].filter((x) => !idsA.has(x.id) && x.id !== ignoreItem);
  if (added.length) out.push(`stack+${added.map((x) => x.source.name).join('+')}`);
  return { changes: out, libraryOrderOnly: libOrder && !out.length };
}

// ─── The game ───────────────────────────────────────────────────────────────

const HARM_KINDS = new Set(['destroy', 'exile', 'damage', 'bounce', 'tap', 'gain_control', 'sacrifice', 'counter_spell', 'pump']);

interface Tracked { id: string; seat: SeatId; iid: string; kind: 'cast' | 'activate'; card: string; before: TableState; selfHarmChecked?: boolean }
interface TurnInfo { seat: SeatId; turn: number; landPlayed: boolean; acted: boolean; maxCastMv: number; refused: Set<string>; lastMain: TableState | null }

function runGame(seed: number, decks: ReturnType<typeof tableDeckOf>[]) {
  const names = decks.map((d) => d.deck.name);
  const catalog = buildCatalog(decks.map((s, seat) => ({ seat, defs: [...s.deck.commanders, ...s.deck.library.map((l) => l.def)] })), RECORDS as unknown as CouncilRecords);
  const bO: BehaviourOf = catalog.behaviourOf;
  const real = Math.random;
  let m = seed * 7919 >>> 0;
  Math.random = () => { m = (m + 0x6d2b79f5) >>> 0; let x = m; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  const trace = (l: string) => { if (TRACE) console.log('  ', l); };

  const find = (cat: Cat, t: TableState, seat: SeatId, card: string, why: string) => {
    counts.set(cat, counts.get(cat)! + 1);
    const f: Finding = { cat, seed, turn: t.turn, step: t.step ?? t.phase, seat, deck: names[seat], card, why };
    const ex = examples.get(cat)!;
    if (ex.length < EXAMPLES) ex.push(f);
    const cm = cardsBy.get(cat)!;
    cm.set(card, (cm.get(card) ?? 0) + 1);
    const d = deckBy.get(names[seat]) ?? {};
    d[cat] = (d[cat] ?? 0) + 1;
    deckBy.set(names[seat], d);
    trace(`   !! ${cat}: seat ${seat} ${card} — ${why}`);
  };

  // The game, as rules/ai/simulate.ts plays it.
  const rng = rngOf(seed);
  let t: TableState = createTable(decks.map((d, i) => ({ name: names[i], deck: d.deck })));
  for (const e of startEvents(t, rng)) t = apply(t, e);
  const inner = decks.map((_, i) => new AiPlayer(i, bO, { rng: rngOf(seed * 31 + i) }));
  // The opponent each seat plays with, wrapped so the audit knows what it chose before the driver's fallbacks.
  let decided: RulesAction | null = null;
  const players: Opponent[] = inner.map((ai) => ({
    get seat() { return ai.seat; },
    decide(view: TableState) { decided = null; const a = ai.decide(view); decided = a; return a; },
    noteRefusal(k: string, turn: number) { ai.noteRefusal(k, turn); },
    get why() { return ai.why; },
    plan: (ai as unknown as { plan?: unknown }).plan ?? null,
  }) as unknown as Opponent);
  // Separate players for the audit's own "can it pay" checks (no state of theirs is shared with the game).
  const checkers = decks.map((_, i) => new AiPlayer(i, bO, { rng: rngOf(1) }));

  const tracked = new Map<string, Tracked>();
  const intents: { seat: SeatId; iid: string; kind: 'cast' | 'activate'; turn: number }[] = [];
  let turnInfo: TurnInfo | null = null;
  let preBlock: TableState | null = null;
  let lastCombat: { combat: CombatState; state: TableState } | null = null;
  /** Every block declared in the current combat (blocker → attackers), kept as blockers die and leave it. */
  let blocksSeen = new Map<string, string[]>();
  let steps = 0, refusals = 0, window = 0, windowKey = '';
  let end = 'step_limit', detail = '';

  const isManaAbility = (tb: TableState, a: RulesAction) => {
    if (a.kind !== 'activate') return false;
    const c = tb.cards[a.iid];
    const ab = c ? bO(c.copyOf ?? c.defId)?.faces[a.face ?? c.faceIndex]?.abilities[a.index] : undefined;
    return !!ab && ab.kind === 'activated' && !!ab.isManaAbility;
  };

  const endTurn = (ti: TurnInfo, endState: TableState) => {
    const L = ti.lastMain;
    const me = endState.players[ti.seat];
    if (!L || !me || me.lost || L.players[ti.seat]?.lost) return;
    judged.turns++;
    const hand = L.players[ti.seat].zones.hand;
    const ev = evOf(L);
    const s = snap(L)!;
    const timing = { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain };
    // missed_land_drop
    if (!ti.landPlayed) {
      const land = hand.find((i) => isLandDef(L, i));
      let left = 0;
      try { left = landsLeft(ev, bO, ti.seat); } catch { left = 0; }
      if (land && left > 0) find('missed_land_drop', L, ti.seat, nameOf(L, land), `${hand.filter((i) => isLandDef(L, i)).length} land(s) in hand, ${left} land play(s) left, none played`);
    }
    const payable = (iid: string) => {
      try {
        if (timingProblem(ev, timing, bO, ti.seat, iid, { kind: 'cast' })) return false;
        return checkers[ti.seat].payFor(L, iid) !== null;
      } catch { return false; }
    };
    // held_commander
    if (L.turn >= 4) {
      for (const iid of L.players[ti.seat].zones.command) {
        const c = L.cards[iid];
        if (!c?.commander || ti.refused.has(iid) || isLandDef(L, iid)) continue;
        const def = L.defs[c.defId];
        const tax = 2 * (L.players[ti.seat].commanderCasts?.[c.defId] ?? 0);
        const total = (def?.manaValue ?? 0) + tax;
        if (/\{X\}/.test(def?.manaCost ?? '')) continue;
        if (ti.maxCastMv >= total) continue;
        if (payable(iid)) find('held_commander', L, ti.seat, nameOf(L, iid), `in the command zone and payable (cost ${total} with tax ${tax}); biggest spell cast this turn: ${ti.maxCastMv < 0 ? 'none' : ti.maxCastMv}`);
      }
    }
    // idle_turn
    if (L.turn > 3 && !ti.acted) {
      const ownCreatures = L.players[ti.seat].zones.battlefield.some((i) => L.cards[i]?.controller === ti.seat && /\bCreature\b/.test(L.defs[L.cards[i].defId]?.typeLine ?? ''));
      const card = hand.find((iid) => {
        const def = L.defs[L.cards[iid]?.defId];
        if (!def || isLandDef(L, iid) || ti.refused.has(iid)) return false;
        const ft = frontType(def.typeLine);
        if (!/\b(Creature|Artifact|Enchantment|Planeswalker|Battle)\b/.test(ft) || /\bAura\b/.test(def.typeLine ?? '')) return false;
        if (/\bEquipment\b/.test(def.typeLine ?? '') && !ownCreatures) return false;
        if (/\{X\}/.test(def.manaCost ?? '')) return false;
        return payable(iid);
      });
      if (card) find('idle_turn', L, ti.seat, nameOf(L, card), `cast and activated nothing; ${nameOf(L, card)} (mana value ${L.defs[L.cards[card].defId]?.manaValue ?? '?'}) was payable at its last main-phase pass`);
    }
  };

  const selfHarm = (tr: Tracked, item: StackItem, S: TableState) => {
    tr.selfHarmChecked = true;
    let slots: ReturnType<typeof targetSlots> = [];
    try { slots = targetSlots(item.effects); } catch { return; }
    const s = snap(S)!;
    const live = S.players.filter((p) => !p.lost).map((p) => p.seat);
    const stackIds = s.stack.items.map((x) => x.id);
    const effJson = JSON.stringify(item.effects);
    for (const slot of slots) {
      const chosen = item.targets?.[slot.slot] ?? [];
      const eff = item.effects[slot.effectIndex] as { kind: string; toughness?: unknown } | undefined;
      if (!eff || !HARM_KINDS.has(eff.kind)) continue;
      if (eff.kind === 'pump' && !(typeof eff.toughness === 'number' && eff.toughness < 0)) continue;
      if (eff.kind === 'exile' && /"to":"battlefield"|"kind":"return/.test(effJson)) continue; // a flicker
      if (chosen.length) judged.harmfulTargets++;
      const own = chosen.find((x: Target) => ('iid' in x && S.cards[x.iid]?.controller === tr.seat) || ('seat' in x && x.seat === tr.seat) || ('stackId' in x && s.stack.items.find((i) => i.id === x.stackId)?.controller === tr.seat));
      if (!own) continue;
      const cands: Target[] = [
        ...S.players.filter((p) => p.seat !== tr.seat && !p.lost).map((p) => ({ seat: p.seat })),
        ...S.players.filter((p) => p.seat !== tr.seat).flatMap((p) => p.zones.battlefield).filter((i) => S.cards[i]?.controller !== tr.seat).map((iid) => ({ iid })),
        ...s.stack.items.filter((i) => i.controller !== tr.seat).map((i) => ({ stackId: i.id })),
      ];
      const legal = cands.find((cand) => { try { return targetLegal(S, item, slot, cand, live, stackIds, { overlay: s.overlay }); } catch { return false; } });
      if (legal) {
        const ownWord = 'iid' in own ? nameOf(S, own.iid) : 'seat' in own ? 'itself' : 'its own spell';
        const altWord = 'iid' in legal ? nameOf(S, legal.iid) : 'seat' in legal ? `player ${legal.seat}` : 'a spell';
        find('self_harm_target', S, tr.seat, tr.card, `${eff.kind} aimed at ${ownWord} while ${altWord} was a legal target`);
      }
    }
  };

  const observe = (before: TableState, after: TableState, seat: SeatId | null, step: AiStep | null, choice: RulesAction | null) => {
    const sb = snap(before), sa = snap(after);
    if (!sa) return;
    const act = step?.action ?? null;
    // ── Refusals and what the computer did this turn.
    if (seat !== null && step && choice && (choice.kind === 'cast' || choice.kind === 'activate' || choice.kind === 'play_land')) {
      const took = act && JSON.stringify(act) === JSON.stringify(choice);
      if (!took) {
        if (choice.kind !== 'play_land') {
          find('refused_action', before, seat, nameOf(before, choice.iid), `${choice.kind} refused by the engine; the driver did ${act?.kind ?? 'nothing'} (${step.why})`);
          turnInfo?.refused.add(choice.iid);
        }
      }
    }
    if (seat !== null && step && choice?.kind === 'answer' && act?.kind === 'cancel') {
      const tr = [...tracked.values()].find((x) => x.seat === seat);
      const it = intents.find((x) => x.seat === seat);
      find('refused_action', before, seat, tr?.card ?? (it ? nameOf(before, it.iid) : '?'), `its answer was refused; question dropped (${sb?.pending ? sb.pending.text.slice(0, 60) : ''})`);
    }
    if (seat !== null && act && turnInfo && turnInfo.seat === seat && after.turn === turnInfo.turn) {
      if (act.kind === 'play_land') turnInfo.landPlayed = true;
      if (act.kind === 'cast') { turnInfo.acted = true; const c = before.cards[act.iid]; const mv = before.defs[c?.defId]?.manaValue ?? 0; turnInfo.maxCastMv = Math.max(turnInfo.maxCastMv, mv + (act.info?.x ?? 0)); }
      if (act.kind === 'activate' && !isManaAbility(before, act)) turnInfo.acted = true;
    }
    if (seat !== null && act && choice && JSON.stringify(act) === JSON.stringify(choice) && (act.kind === 'cast' || (act.kind === 'activate' && !isManaAbility(before, act)))) {
      intents.push({ seat, iid: act.iid, kind: act.kind, turn: before.turn });
    }
    // The last main-phase pass of the active seat (the moment it said "nothing more").
    if (seat !== null && choice?.kind === 'pass' && turnInfo && turnInfo.seat === seat && before.activeSeat === seat && isMain(before) && sb && !sb.stack.items.length && !sb.pending) turnInfo.lastMain = before;

    // ── The stack: new items it chose, and items leaving.
    if (sb) {
      const idsB = new Set(sb.stack.items.map((x) => x.id));
      for (const it of sa.stack.items) {
        if (idsB.has(it.id) || tracked.has(it.id) || (it.kind !== 'spell' && it.kind !== 'activated') || it.copy) continue;
        const k = intents.findIndex((x) => x.seat === it.controller && x.iid === it.source.iid && (it.kind === 'spell') === (x.kind === 'cast'));
        if (k < 0) continue;
        const ix = intents.splice(k, 1)[0];
        tracked.set(it.id, { id: it.id, seat: ix.seat, iid: ix.iid, kind: ix.kind, card: it.source.name, before: after });
      }
    }
    // Intents of an earlier turn that never reached the stack: forgotten.
    for (let i = intents.length - 1; i >= 0; i--) if (intents[i].turn !== after.turn) intents.splice(i, 1);
    for (const tr of [...tracked.values()]) {
      const itemNow = sa.stack.items.find((x) => x.id === tr.id);
      const resolving = sa.pending?.kind === 'resolve' && sa.pending.itemId === tr.id;
      if (itemNow) {
        if (!resolving) tr.before = after;
        continue;
      }
      if (resolving) continue;
      tracked.delete(tr.id);
      const B = tr.before;
      const sB = snap(B)!;
      const item = sB.stack.items.find((x) => x.id === tr.id);
      if (!item) continue;
      if (!tr.selfHarmChecked) selfHarm(tr, item, B);
      if (act?.kind === 'cancel') continue; // taken back, not resolved
      const left = sB.stack.items.filter((x) => !sa.stack.items.some((y) => y.id === x.id));
      let B0 = B, A0 = after;
      let why = '';
      let guessed = false;
      if (left.length !== 1 || stepKey(B) !== stepKey(after)) {
        // Other items resolved in the same step (a cast trigger above the spell): replay from B one item at a time.
        const split = resolveAlone(B, tr.id, act);
        if (split) [B0, A0, guessed] = split;
        else why = left.length !== 1 ? `resolved with ${left.length - 1} other item(s)${TRACE ? ` [${left.map((x) => `${x.kind}:${x.source.name}`).join(', ')}]` : ''}` : 'the step changed';
      }
      if (why) { unclear.resolution++; unclear.reasons[why.replace(/ \[.*$/, '')] = (unclear.reasons[why.replace(/ \[.*$/, '')] ?? 0) + 1; trace(`   ?? unclear resolution of ${tr.card}: ${why}`); continue; }
      judged.resolutions++;
      const d = diffTables(B0, A0, tr.id, tr.kind === 'cast' && !onBattlefield(A0, tr.iid) ? tr.iid : null);
      // A search that only shuffled (found nothing) counts; one that put the card found on top of the library does not.
      const effJson = JSON.stringify(item.effects);
      const shuffles = /"kind":"(search_library|shuffle)"/.test(effJson) && !/library_top|"top"/.test(effJson);
      if (!d.changes.length && (!d.libraryOrderOnly || shuffles)) {
        // The engine left part of it to the players (a note naming the card): not judged.
        const nb = new Set(snap(B0)?.notes ?? []);
        const note = (snap(A0)?.notes ?? []).find((x) => !nb.has(x) && x.includes(tr.card));
        if (guessed) { unclear.resolution++; unclear.reasons['replayed with a guessed answer'] = (unclear.reasons['replayed with a guessed answer'] ?? 0) + 1; trace(`   ?? unclear resolution of ${tr.card}: replayed with a guessed answer`); continue; }
        if (note) { unclear.resolution++; unclear.reasons['a note for the players'] = (unclear.reasons['a note for the players'] ?? 0) + 1; trace(`   ?? unclear resolution of ${tr.card}: note ${note}`); continue; }
        const cat: Cat = tr.kind === 'cast' ? 'wasted_spell' : 'wasted_activation';
        const where = zoneOf(A0, tr.iid);
        if (TRACE) for (const p of B0.players.filter((x) => x.seat !== tr.seat)) trace(`   board of seat ${p.seat}: ${p.zones.battlefield.filter((i) => !isLandDef(B0, i)).map((i) => nameOf(B0, i)).join(', ')}`);
        if (TRACE) trace(`   board of seat ${tr.seat}: ${B0.players[tr.seat].zones.battlefield.map((i) => `${nameOf(B0, i)}${B0.cards[i].tapped ? '(T)' : ''}`).join(', ')} | hand ${B0.players[tr.seat].zones.hand.map((i) => nameOf(B0, i)).join(', ')} | targets ${JSON.stringify(item.targets)}`);
        find(cat, B, tr.seat, tr.card, `${d.libraryOrderOnly ? 'only shuffled the library' : 'resolved and changed nothing'} (${item.text.slice(0, 80)})${tr.kind === 'cast' ? `; card now in ${where}` : ''}${B0 !== B ? ' [replayed alone]' : ''}`);
      } else if (TRACE) trace(`   .. ${tr.card} resolved: ${d.changes.slice(0, 6).join(', ')}${d.libraryOrderOnly ? ' (library order)' : ''}`);
    }

    if (process.env.AUDIT_DEBUG) for (const p of after.players) { const x = poolOf(before, p.seat), y = poolOf(after, p.seat); if (x !== y) trace(`   pool seat ${p.seat}: ${x} → ${y} ${JSON.stringify(sa.pool?.[String(p.seat)] ?? {})} tied ${JSON.stringify(sa.tied?.[String(p.seat)] ?? [])} kept ${JSON.stringify(sa.keptMana?.[String(p.seat)] ?? null)}`); }
    // ── Mana left in a pool as a step ended.
    if (stepKey(before) !== stepKey(after) && !(act && (act.kind === 'cast' || act.kind === 'activate'))) {
      for (const p of before.players) {
        const lost = poolOf(before, p.seat) - poolOf(after, p.seat);
        if (lost > 0 && !p.lost) {
          manaLost += lost;
          const src = (sb?.manaFrom?.[String(p.seat)] ?? []).map((x) => x.typeLine.split(' — ')[0]);
          find('unused_mana', before, p.seat, nameOf(before, sb?.manaFrom?.[String(p.seat)]?.[0]?.iid) || 'mana', `${lost} mana emptied at the end of ${before.step}${src.length ? ` (from ${src.join(', ')})` : ''}`);
        }
      }
    }

    // ── Combat.
    const cb = sb?.overlay.combat ?? null, ca = sa.overlay.combat ?? null;
    if (ca && ca.attackers.length && !Object.keys(ca.blockers).length && ca.attackers.every((x) => !x.blocked && !x.blockedBy.length) && !ca.damageSteps) preBlock = after;
    if (ca) {
      lastCombat = { combat: ca, state: after };
      for (const [bl, ats] of Object.entries(ca.blockers)) if (ats.length) blocksSeen.set(bl, ats);
      for (const x of ca.attackers) for (const bl of x.blockedBy) if (!blocksSeen.has(bl)) blocksSeen.set(bl, [x.iid]);
    }
    // A seat dying in combat with blocks left on the table.
    if (lastCombat && preBlock) {
      for (const p of before.players) {
        const pa = after.players[p.seat];
        const died = !p.lost && p.life > 0 && (pa.life <= 0 || pa.lost === 'life');
        if (!died) continue;
        const combat = ca ?? lastCombat.combat;
        if (!combat.attackers.some((x) => x.defender === p.seat) || !combat.damageSteps) continue;
        judged.combatDeaths++;
        noBlockLethal(preBlock, combat, p.seat);
      }
    }
    // Combat over: who died for nothing.
    if (cb && !ca && lastCombat && preBlock) {
      judged.combats++;
      suicide(preBlock, lastCombat.combat, after);
      preBlock = null;
      lastCombat = null;
      blocksSeen = new Map();
    }

    // ── Discards at cleanup.
    if (seat !== null && act?.kind === 'answer' && before.step === 'cleanup' && before.activeSeat === seat) {
      const hb = before.players[seat].zones.hand, ha = after.players[seat].zones.hand;
      const gone = hb.filter((i) => !ha.includes(i) && after.players[seat].zones.graveyard.includes(i));
      if (gone.length) {
        judged.discards++;
        const lands = before.players[seat].zones.battlefield.filter((i) => isLandDef(before, i)).length;
        const landsKept = ha.filter((i) => isLandDef(after, i)).length;
        for (const g of gone) {
          if (isLandDef(before, g) && lands < 5 && !landsKept) find('bad_discard', before, seat, nameOf(before, g), `discarded a land with ${lands} lands out and none left in hand (${step?.why})`);
          if (!isLandDef(before, g) && lands >= 7 && landsKept) find('bad_discard', before, seat, nameOf(before, g), `discarded a spell with ${lands} lands out, keeping ${landsKept} land(s) in hand (${step?.why})`);
        }
      }
    }

    // ── Turns.
    if (after.phase === 'playing' && (!turnInfo || turnInfo.turn !== after.turn || turnInfo.seat !== after.activeSeat)) {
      if (turnInfo) endTurn(turnInfo, after);
      turnInfo = { seat: after.activeSeat, turn: after.turn, landPlayed: false, acted: false, maxCastMv: -1, refused: new Set(), lastMain: null };
    }
  };

  /**
   * From B (the item on the stack), replay with a stop at every priority (the engine's "Resolve one" for every seat),
   * passing for whoever has priority, until the item leaves the stack: the state just before and after the step that
   * resolved it alone. `answer`: the computer's real answer from the game's step, used once for a question on the way
   * (the same question, as the engine is pure). Null when another question comes up, another item left with it, or the
   * step changed. The game's Math.random is put back afterwards.
   */
  function resolveAlone(B: TableState, id: string, answer: RulesAction | null): [TableState, TableState, boolean] | null {
    const saved = m;
    try {
      let S = B;
      let used = false;
      let guessed = false;
      for (let k = 0; k < 16; k++) {
        const s = snap(S);
        if (!s || s.stuck) return null;
        let action: RulesAction;
        if (s.pending) {
          if (!used && answer?.kind === 'answer' && answer.seat === s.pending.seat) { action = answer; used = true; }
          else {
            // Later questions (ordering triggers, a choice as it enters): the engine's plain answer. A replay that
            // needed one is only trusted when it shows a change (never counted as "nothing changed").
            const q = s.private[String(s.pending.seat)]?.question;
            if (!q) return null;
            action = { kind: 'answer', seat: s.pending.seat, answer: defaultAnswer(q) };
            guessed = true;
          }
        } else {
          if (s.stack.priority === null) return null;
          action = { kind: 'pass', seat: s.stack.priority, one: true };
        }
        const live = S.players.filter((p) => !p.lost).map((p) => p.seat);
        const S1 = { ...S, rules: { ...s, stopAfter: live } as never };
        const r = rulesStep(S1, action, bO, rngOf(seed * 13 + k));
        if (r.error || !r.events.length) return null;
        const N = r.events.reduce(apply, S1);
        const sn = snap(N)!;
        if (sn.stack.items.some((x) => x.id === id)) { S = N; continue; }
        const gone = s.stack.items.filter((x) => !sn.stack.items.some((y) => y.id === x.id));
        if (gone.length !== 1 || stepKey(S) !== stepKey(N)) { if (process.env.AUDIT_DEBUG) trace(`   resolveAlone k=${k} ${action.kind}: gone ${gone.map((x) => x.source.name).join('+')} ${stepKey(S)}→${stepKey(N)} pending=${s.pending?.kind}`); return null; }
        return [S, N, guessed];
      }
      return null;
    } catch { return null; } finally { m = saved; }
  }

  const counted = new Set<string>();
  function noBlockLethal(S: TableState, combat: CombatState, d: SeatId) {
    const key = `${S.turn}:${d}`;
    if (counted.has(key)) return;
    counted.add(key);
    try {
      const ev = evOf(S);
      const chars = charsFor(ev, bO);
      const dmgOf = combatDamageOf(ev, bO, chars);
      const kw = (iid: string) => chars(iid)?.keywords ?? [];
      const hit = (iid: string) => dmgOf(iid) * (kw(iid).includes('double strike') ? 2 : 1);
      const attackers = (snap(S)!.overlay.combat ?? combat).attackers.filter((x) => x.defender === d && !x.planeswalker).map((x) => x.iid).filter((i) => S.cards[i]);
      const choices = blockChoices(ev, bO, d, chars);
      const able = [...choices.keys()].filter((b) => (choices.get(b) ?? []).length);
      const used = [...blocksSeen.keys()].filter((b) => S.cards[b]?.controller === d);
      if (used.length >= able.length) return;
      const life = S.players[d].life;
      const through = (blocks: Map<string, string>) => attackers.reduce((n, a) => {
        const b = [...blocks].filter(([, at]) => at === a).map(([bl]) => bl);
        if (!b.length) return n + hit(a);
        if (!kw(a).includes('trample')) return n;
        return n + Math.max(0, hit(a) - b.reduce((m, bl) => m + Math.max(0, (chars(bl)?.toughness ?? 0)), 0));
      }, 0);
      const real = new Map<string, string>();
      for (const [bl, ats] of blocksSeen) if (ats[0] && S.cards[bl]?.controller === d) real.set(bl, ats[0]);
      if (through(real) < life) return; // the estimate doesn't see this hit as lethal: something else decided it
      const plan = new Map<string, string>();
      const free = new Set(able);
      for (const a of [...attackers].sort((x, y) => hit(y) - hit(x))) {
        if (kw(a).includes('menace')) continue;
        const b = [...free].filter((bl) => (choices.get(bl) ?? []).includes(a)).sort((x, y) => (chars(y)?.toughness ?? 0) - (chars(x)?.toughness ?? 0))[0];
        if (!b) continue;
        plan.set(b, a);
        free.delete(b);
      }
      const est = through(plan);
      if (est < life) find('no_block_lethal', S, d, nameOf(S, attackers.sort((x, y) => hit(y) - hit(x))[0]), `died at ${life} life to ${through(real)} combat damage with ${used.length} of ${able.length} possible blockers; blocking the biggest attackers lets ${est} through`);
    } catch { /* unclear: not counted */ }
  }

  function suicide(S: TableState, combat: CombatState, E: TableState) {
    if (!combat.damageSteps) return;
    const a = combat.attackingSeat;
    try {
      const ev = evOf(S);
      const chars = charsFor(ev, bO);
      const dmgOf = combatDamageOf(ev, bO, chars);
      const dealt = combat.dealt ?? [];
      // The attackers as declared (dead ones leave the combat).
      const declared = snap(S)!.overlay.combat?.attackers ?? combat.attackers;
      const byDefender = new Map<SeatId, number>();
      for (const x of declared) byDefender.set(x.defender, (byDefender.get(x.defender) ?? 0) + dmgOf(x.iid));
      const castOf = snap(S)!.overlay.castOf ?? {};
      for (const x of declared) {
        const c = S.cards[x.iid];
        if (!c || c.controller !== a) continue;
        if (onBattlefield(E, x.iid)) continue;
        judged.attackersDied++;
        const def = E.players[x.defender];
        if (!def || def.lost || def.life <= 0) continue;
        if ((byDefender.get(x.defender) ?? 0) >= (S.players[x.defender]?.life ?? 99)) continue;
        if (c.goadedBy?.length) continue;
        if (castOf[x.iid]?.alt === 'blitz' || castOf[x.iid]?.alt === 'dash') continue;
        const ab = bO(c.copyOf ?? c.defId)?.faces[c.faceIndex]?.abilities ?? [];
        if (ab.some((t) => t.kind === 'triggered' && /attack/.test((t.event as { on?: string }).on ?? ''))) continue;
        const mine = dealt.filter((l) => l.source === x.iid);
        if (mine.some((l) => 'seat' in l.to || l.kind === 'unblocked' || l.kind === 'trample')) continue;
        const killed = mine.some((l) => 'iid' in l.to && !onBattlefield(E, l.to.iid));
        if (killed) continue;
        const blockers = [...blocksSeen].filter(([, ats]) => ats.includes(x.iid)).map(([b]) => nameOf(S, b)).join(', ') || 'nothing';
        find('suicide_attack', S, a, nameOf(S, x.iid), `${nameOf(S, x.iid)} (${chars(x.iid)?.power ?? '?'}/${chars(x.iid)?.toughness ?? '?'}) attacked, was blocked by ${blockers}, died and killed nothing`);
      }
    } catch { /* unclear */ }
  }

  try {
    for (; steps < 20000; steps++) {
      if (t.players.filter((p) => !p.lost).length <= 1) { end = 'win'; break; }
      if (t.turn > TURNS) { end = 'turn_limit'; break; }
      if (t.phase === 'playing' && !t.rules) {
        const r = rulesStep(t, { kind: 'start', flow: 'auto' }, bO, rng);
        if (r.error) { end = 'exception'; detail = `start refused: ${r.error}`; break; }
        const b = t;
        for (const e of r.events) t = apply(t, e);
        observe(b, t, null, null, null);
        continue;
      }
      const s = snap(t);
      if (s?.stuck) { end = 'engine_stuck'; detail = s.stuck.what; break; }
      const seat = waitingOn(t);
      if (seat === null) { end = 'stall'; detail = `nobody to move at turn ${t.turn} ${t.step}`; break; }
      decided = null;
      const t1 = Date.now();
      const step = aiStep(t, seat, players[seat], bO, rng);
      const took = Date.now() - t1;
      if (took > SLOW_MS) { slowSteps.push({ seed, turn: t.turn, step: t.step ?? t.phase, ms: took, what: step?.why ?? 'no move' }); trace(`   slow step: ${took} ms`); }
      if (!step) { end = 'stall'; detail = `seat ${seat} had no accepted move at turn ${t.turn} ${t.step} (${s?.pending ? `asked: ${s.pending.text}` : `priority ${s?.stack.priority}`})`; break; }
      refusals += step.refused;
      trace(`T${t.turn} ${t.step ?? '-'} seat ${seat}: ${step.action?.kind ?? 'events'} — ${step.why}${step.text ? ` [${step.text}]` : ''}${step.refused ? ` (${step.refused} refused)` : ''} | life ${t.players.map((p) => p.life).join('/')}`);
      const b = t;
      for (const e of step.events) t = apply(t, e);
      if (t.phase === 'playing' && b.phase === 'playing') observe(b, t, seat, step, decided);
      const key = `${t.turn}|${t.step}|${t.phase}`;
      window = key === windowKey ? window + 1 : 0;
      windowKey = key;
      if (window > 400) { end = 'stall'; detail = `400 moves without leaving turn ${t.turn} ${t.step}: ${step.why}`; break; }
    }
  } catch (e) {
    end = 'exception';
    detail = (e as Error).stack?.split('\n').slice(0, 4).join(' | ') ?? String(e);
  }
  Math.random = real;
  const alive = t.players.filter((p) => !p.lost);
  return { seed, decks: names, end, detail, turns: t.turn, steps, refusals, winner: alive.length === 1 ? names[alive[0].seat] : null, lost: t.players.filter((p) => p.lost).map((p) => String(p.lost)) };
}

// ─── Main ───────────────────────────────────────────────────────────────────

const all = appDecks();
const pick = (n: string) => all.find((x) => x.name === n) ?? all.find((x) => x.commanders.some((c) => c.toLowerCase().includes(n.toLowerCase())));
const pool = (only.length ? only.map((n) => { const d = pick(n); if (!d) throw new Error(`No deck ${n}`); return d; }) : all).map(tableDeckOf);

const results: ReturnType<typeof runGame>[] = [];
const t0 = Date.now();
for (let g = 0; g < GAMES; g++) {
  const seed = FROM + g;
  const decks = PLAYERS === 2 ? [pool[g % pool.length], pool[(g * 7 + 3) % pool.length]] : Array.from({ length: PLAYERS }, (_, k) => pool[(g * PLAYERS + k) % pool.length]);
  const r = runGame(seed, decks);
  results.push(r);
  console.log(JSON.stringify({ seed, decks: r.decks, end: r.end, winner: r.winner, turns: r.turns, steps: r.steps, refusals: r.refusals, ...(r.detail ? { detail: r.detail } : {}), lost: r.lost }));
}
const by = (e: string) => results.filter((r) => r.end === e).length;
const n = results.length || 1;
const lines: string[] = [];
lines.push(`\nAI AUDIT: ${results.length} games, ${PLAYERS} players, seeds ${FROM}-${FROM + GAMES - 1}, turn limit ${TURNS}, ${Math.round((Date.now() - t0) / 1000)}s`);
lines.push(`ends: wins ${by('win')}, turn limit ${by('turn_limit')}, stalls ${by('stall')}, engine stuck ${by('engine_stuck')}, exceptions ${by('exception')}, step limit ${by('step_limit')}; average turns ${Math.round(results.reduce((x, r) => x + r.turns, 0) / n * 10) / 10}; driver refusals ${results.reduce((x, r) => x + r.refusals, 0)}`);
lines.push(`slow_step (over ${SLOW_MS / 1000} s of wall time; engine budget raised to ${BUDGET.ms / 1000} s): ${slowSteps.length}${slowSteps.length ? ` — ${slowSteps.slice(0, 20).map((x) => `seed ${x.seed} T${x.turn} ${x.step} ${Math.round(x.ms / 1000)}s`).join(', ')}` : ''}`);
for (const r of results) if (['stall', 'engine_stuck', 'exception', 'step_limit'].includes(r.end)) lines.push(`  ${r.end} seed ${r.seed} (${r.decks.join(' vs ')}): ${r.detail}`);
lines.push('');
lines.push(`${'category'.padEnd(20)} ${'total'.padStart(7)} ${'per 100 games'.padStart(14)}`);
for (const c of CATS) lines.push(`${c.padEnd(20)} ${String(counts.get(c)).padStart(7)} ${(Math.round(counts.get(c)! / n * 1000) / 10).toFixed(1).padStart(14)}`);
lines.push(`(looked at: ${judged.turns} own turns, ${judged.resolutions} resolutions of its casts and activations, ${judged.harmfulTargets} harmful targets chosen, ${judged.combats} combats (${judged.attackersDied} attackers died, ${judged.combatDeaths} seats died in combat), ${judged.discards} cleanup discards)`);
lines.push(`(unused mana: ${manaLost} mana in all, ${(Math.round(manaLost / n * 1000) / 10).toFixed(1)} per 100 games; resolutions too mixed to judge: ${unclear.resolution} — ${Object.entries(unclear.reasons).map(([k, v]) => `${k} ${v}`).join(', ')})`);
for (const c of CATS) {
  const top = [...cardsBy.get(c)!].sort((a, b) => b[1] - a[1]).slice(0, 10);
  if (!top.length) continue;
  lines.push(`\n${c} — top cards: ${top.map(([k, v]) => `${k} ${v}`).join(', ')}`);
  for (const f of examples.get(c)!) lines.push(`  seed ${f.seed} T${f.turn} ${f.step} seat ${f.seat} (${f.deck}): ${f.card} — ${f.why}`);
}
console.log(lines.join('\n'));
if (OUT) {
  fs.writeFileSync(OUT, JSON.stringify({
    games: results.length, players: PLAYERS, seedFrom: FROM, turns: TURNS,
    ends: { win: by('win'), turn_limit: by('turn_limit'), stall: by('stall'), engine_stuck: by('engine_stuck'), exception: by('exception'), step_limit: by('step_limit') },
    categories: Object.fromEntries(CATS.map((c) => [c, { total: counts.get(c), per100: Math.round(counts.get(c)! / n * 1000) / 10, topCards: [...cardsBy.get(c)!].sort((a, b) => b[1] - a[1]).slice(0, 20), examples: examples.get(c) }])),
    slowSteps, judged, manaLost, unclearResolutions: unclear.resolution, unclearReasons: unclear.reasons,
    byDeck: Object.fromEntries(deckBy),
    results,
  }, null, 2));
  console.log(`written ${OUT}`);
}
