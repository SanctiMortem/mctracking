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
 *   npx tsx rules/scripts/ai-audit.ts --merge a.json,b.json --out both.json   # two parts of one run, as one table
 *
 * Flags: --skip K walks past the first K games, keeping every later game's decks and seed (seed = --seed + g), so a run
 * can be split: --skip 0 --games 88 and --skip 88 --games 87. --out is rewritten every 10 games.
 * --games N (20) --turns N (30) --seed N (1) --decks "a,b" (all) --players 2|3|4 (2) --examples N (5)
 * --out file.json (none) --trace --logs dir (each game's trace in its own file). The engine's wall-time budget is raised to 10 minutes here (BUDGET.ms; no pause for work either, BUDGET.work) so a loaded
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
 *    effects search or shuffle (a search that found nothing). A scry, surveil or look that left the cards never counts. Not counted (unclear): the step that resolved it also
 *    resolved or removed another stack item, moved to another step or turn, or left a note for the players.
 *  refused_action — a cast, activation or land play the computer chose that the engine refused (the driver fell back to a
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
 *  self_harm_target — an item the computer cast or activated whose effect on a target is harmful (destroy, exile without
 *    a return, damage, bounce, shuffle away, tap, goad, -N/-N, can't attack / block, gain control, counter a spell; also
 *    inside "if" and "you may") had its own permanent, its own spell or itself as that target. Counted also when no
 *    opposing target was legal (it needn't have used it; the reason says which). Not counted: a slot that only takes
 *    "you control" things, a flicker, a target that is helped as well, fights,
 *    a card in its own graveyard. Triggers' targets are not looked at.
 *  bad_discard — a discard at its own cleanup that put a land away while it had fewer than 5 lands on the
 *    battlefield and no land left in hand, or a nonland card while it had 7+ lands and kept a land in hand.
 *  unused_mana — mana in its pool (from its own mana abilities, its payments, or its own triggers) that was gone after
 *    a step or phase ended (no cast or activation in that step).
 *    Counted once per step end with mana lost; the JSON also has the total mana lost.
 *  idle_turn — an own turn after turn 3 with no cast and no non-mana activation by it, where at its last main-phase
 *    pass a permanent card (not an Aura, no {X}, not Equipment while it has no creature) in its hand was payable now by the computer's own check and the
 *    timing allowed it, and it wasn't refused that turn.
 *
 *  animated_no_attack — a permanent whose activated ability made itself a creature until end of turn, on its controller's
 *    turn (it wasn't one already), that was not in any attack that turn and is still on the battlefield. Once per
 *    permanent and turn. (Such an effect is over before anyone else's turn, so it can't have blocked.)
 *  help_to_opponent — an item it cast or activated whose effect on a target is helpful (pump, +N/+N counters, untap,
 *    keywords, can't be blocked, regenerate; cards or life for a chosen player) aimed at an opponent or an opponent's
 *    permanent. Not counted: a slot that only takes opponents' things, a target that is harmed as well (Threaten),
 *    a draw that empties their library or comes with a loss of life that kills them.
 *  lost_main_phase — a refused cast, activation or land play, then a pass that ended that main phase while the engine (asked in a
 *    dry run) would have taken a land drop or a cast of a card worth casting: a permanent (no Aura, no {X}, Equipment
 *    only with a creature) or a sorcery that does no harm and has its targets; hand and command zone.
 *  ability_before_spell — in its main phase, a non-mana activation (no search, draw, look or Treasure in it) after which
 *    the best such card in hand (castable before, in a dry run) could no longer be paid, and that turn it cast neither
 *    that card nor anything as big. Tapping a land or creature for the ability's {T} counts like spending its mana.
 *  attack_tax_unpaid — per attacker: declared, then its attack tax (508.1h) not paid, so it doesn't attack; or the tax
 *    agreed to with no mana for it (the engine leaves a note to pay by hand).
 *  no_attack_when_dominating — an own turn without any attack where, as it answered "no attack", one of its creatures
 *    with damage to deal, able to attack an opponent untaxed, could not be blocked by any untapped creature there
 *    (blockChoices), and all opposing creatures together deal less than its life. Not judged with infect or toxic, or
 *    a commander near 21, against it. Creatures with a {T} ability of their own are left out.
 *  haste_no_attack — a creature it cast this turn that has haste (its own or given) and didn't attack that turn: asked
 *    which creatures attack and left out, or cast only after combat with main 1 behind it when it was payable there. Once per creature and turn.
 *  haste_held — the same with a good reason on the table, apart: it deals no damage, attacking is taxed, all opposing
 *    creatures together deal its life or more, or (with no "whenever this attacks" of its own) every opponent has an
 *    untapped creature that would kill it, or two that would together. The why of both ends with the computer's words.
 *  no_development — turn N of its own (its own turns counted, not the table's), N from 4: at its end it has no permanent
 *    besides lands (tokens count as permanents) or fewer than N-3 lands, while at its last main-phase pass a card worth
 *    casting whenever it can be (`castables`) was payable. A plan's "not now" is no excuse. The report also gives the
 *    mana it spent on casts and abilities and the cards it cast, per own turn (per seat and game in the JSON: `play`).
 *
 * --plan "Bedats=plan.json": that deck's Smart AI plan (rules/ai/plan.ts), for every seat that plays it.
 *
 * Needs (gitignored, local): rules/data/generated/app-decks.json and the Scryfall oracle bulk file.
 */
import fs from 'node:fs';
import RECORDS from '../data/records.json';
import { buildCatalog, type CouncilRecords } from '../engine/catalog';
import { apply, createTable } from '@/game/core';
import { startEvents } from '@/game/actions';
import type { SeatId, TableState } from '@/game/types';
import { rulesStep, snapshotOf, targetCheck, type RulesAction, type RulesSnapshot } from '@/rules/engine/live';
import type { BehaviourOf, EngineView } from '@/rules/engine/run';
import { aiStep, waitingOn, type AiStep } from '../ai/driver';
import { defaultAnswer } from '@/rules/engine/sandbox';
import { AiPlayer } from '../ai/player';
import { validatePlan } from '../ai/plan';
import { rngOf, type Opponent } from '../ai/types';
import { charsFor } from '@/rules/engine/characteristics';
import { attackChoices, blockChoices, combatDamageOf } from '@/rules/engine/combat';
import { playerCant } from '@/rules/engine/restrictions';
import { landsLeft, timingProblem } from '@/rules/engine/timing';
import { costTotal, manaCostValue, parseCost, poolTotal } from '@/rules/engine/mana';
import { tableRules } from '@/rules/engine/restrictions';
import { targetLegal, targetSlots } from '@/rules/stack/resolve';
import type { StackItem, Target } from '@/rules/stack/stack';
import type { CombatState } from '@/rules/state/overlay';
import { BUDGET } from '@/rules/engine/budget';
import { appDecks, tableDeckOf } from './judge-sim/decks';

// The engine stops a step after 8 s of wall time (rules/engine/budget.ts): on a loaded machine that reports engines
// stuck that aren't (and breaks replay). The audit gives it 10 minutes; the rounds limit still catches real loops.
// Steps slower than 8 s are listed apart as slow_step (seed, turn, step), not counted as anything the computer did.
BUDGET.ms = 600000;
BUDGET.work = Infinity;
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
/** Games to walk past before the first one played: game g keeps its decks and its seed (FROM + g). */
const SKIP = Number(opt('skip', '0'));
const MERGE = opt('merge', '').split(',').map((s) => s.trim()).filter(Boolean);
/** `--logs dir`: every game's trace in dir/<seed>.txt, and the board of each finding (nothing extra on the screen). */
const LOGS = opt('logs', '');
if (LOGS) fs.mkdirSync(LOGS, { recursive: true });
const SHOW = args.includes('--trace') || !!process.env.TRACE;
const TRACE = SHOW || !!LOGS;
/** Smart AI plans by deck name ("name=file,name=file"). */
const PLANS = new Map(opt('plan', '').split(',').filter(Boolean).map((x) => { const i = x.lastIndexOf('='); return [x.slice(0, i).trim(), JSON.parse(fs.readFileSync(x.slice(i + 1), 'utf8')) as unknown] as const; }));
/** Names split by "|" when there is one (a deck name may hold a comma), else by ",". */
const only = opt('decks', '').split(opt('decks', '').includes('|') ? '|' : ',').map((s) => s.trim()).filter(Boolean);

const CATS = ['wasted_activation', 'wasted_spell', 'refused_action', 'missed_land_drop', 'held_commander', 'no_block_lethal', 'suicide_attack', 'self_harm_target', 'bad_discard', 'unused_mana', 'idle_turn', 'animated_no_attack', 'help_to_opponent', 'lost_main_phase', 'ability_before_spell', 'attack_tax_unpaid', 'no_attack_when_dominating', 'haste_no_attack', 'haste_held', 'no_development'] as const;
type Cat = (typeof CATS)[number];
interface Finding { cat: Cat; seed: number; turn: number; step: string; seat: SeatId; deck: string; card: string; why: string }

/** Every finding; totals, examples and top cards are worked out from it (so outputs can be merged). */
const findings: Finding[] = [];
let manaLost = 0;
const unclear = { resolution: 0, reasons: {} as Record<string, number> };
/** How much each detector looked at (so a 0 means "looked and found none"). */
const judged = { turns: 0, resolutions: 0, combats: 0, discards: 0, attackersDied: 0, combatDeaths: 0, harmfulTargets: 0, helpfulTargets: 0, animated: 0, noAttackAnswers: 0, hasty: 0, attacks: 0, attackers: 0 };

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

type Eff = { kind: string } & Record<string, unknown>;
type Spec = { quantifier?: string; controller?: string };
const HARM_KINDS = new Set(['destroy', 'exile', 'damage', 'bounce', 'tap', 'gain_control', 'sacrifice', 'counter_spell', 'shuffle', 'goad', 'phase_out', 'remove_counters']);
const BAD_COUNTERS = /^(-|stun|finality)/i;
/** An effect with those inside "if", "you may", "unless pays" and "choose one". */
function leaves(e: Eff): Eff[] {
  const inside = [e.then, e.else, e.effects, e.ifDo, e.ifNot, ...(Array.isArray(e.options) ? e.options as unknown[] : [])].filter(Array.isArray).flat().filter((x) => !!x && typeof x === 'object' && 'kind' in (x as object)) as Eff[];
  return e.kind === 'if' || e.kind === 'may' || e.kind === 'unless_pays' || e.kind === 'choose_one' ? inside.flatMap(leaves) : [e];
}
const neg = (x: unknown) => (typeof x === 'number' ? x < 0 : typeof x === 'string' ? x.startsWith('-') : !!x && typeof x === 'object' && /negat|"times":-|"minus"/.test(JSON.stringify(x)));
/** What one effect does to the object it is about: harm, help, or neither / not known. */
function polarity(e: Eff): 'harm' | 'help' | null {
  switch (e.kind) {
    case 'pump': return neg(e.toughness) ? 'harm' : neg(e.power) ? 'harm' : 'help';
    case 'add_counters': return BAD_COUNTERS.test(String(e.counter)) ? 'harm' : /^\+/.test(String(e.counter)) ? 'help' : null;
    case 'untap': case 'regenerate': return 'help';
    case 'grant': return e.removeAll || (e.remove as unknown[] | undefined)?.length || (e.keywords as string[] | undefined)?.some((k) => /defender|decayed|can't/i.test(k)) || !(e.keywords as string[] | undefined)?.length ? null : 'help';
    case 'rule': {
      const r = e.rule as { kind?: string; action?: string; unless?: unknown } | undefined;
      if (r?.kind !== 'cant') return null;
      return r.action === 'be_blocked' ? 'help' : /^(attack|block|untap)/.test(r.action ?? '') ? 'harm' : null;
    }
    case 'move': return /^(library|hand|graveyard|exile)$/.test(String(e.to)) && (!e.from || e.from === 'battlefield') ? 'harm' : null;
    default: return HARM_KINDS.has(e.kind) ? 'harm' : null;
  }
}
const isTargeted = (x: unknown): x is Spec => !!x && typeof x === 'object' && /target/.test((x as Spec).quantifier ?? '');
const isThat = (x: unknown) => !!x && typeof x === 'object' && (x as Spec).quantifier === 'that' && !(x as { zone?: string }).zone;
/** The object an effect acts on ("what", or who takes the damage). */
const objOf = (e: Eff): unknown => (e.kind === 'damage' ? e.to : e.kind === 'rule' ? (e.rule as { what?: unknown })?.what : e.what);

interface Tracked { id: string; seat: SeatId; iid: string; kind: 'cast' | 'activate'; card: string; before: TableState; selfHarmChecked?: boolean }
interface TurnInfo { seat: SeatId; turn: number; landPlayed: boolean; acted: boolean; maxCastMv: number; refused: Set<string>; lastMain: TableState | null; cast: Set<string>; attacked: Set<string>; animated: Map<string, { card: string; state: TableState }>; blockedSpell: { iid: string; mv: number; by: string; state: TableState; maxAfter: number }[]; noAttack: TableState | null; hasty: Map<string, { state: TableState; cast2: boolean; said: string }>; main1: TableState | null; cast2: Set<string> }

function runGame(seed: number, decks: ReturnType<typeof tableDeckOf>[]) {
  const names = decks.map((d) => d.deck.name);
  const catalog = buildCatalog(decks.map((s, seat) => ({ seat, defs: [...s.deck.commanders, ...s.deck.library.map((l) => l.def)] })), RECORDS as unknown as CouncilRecords);
  const bO: BehaviourOf = catalog.behaviourOf;
  const real = Math.random;
  let m = seed * 7919 >>> 0;
  Math.random = () => { m = (m + 0x6d2b79f5) >>> 0; let x = m; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  const lines: string[] = [];
  const trace = (l: string) => { if (SHOW) console.log('  ', l); if (LOGS) lines.push(l); };

  const find = (cat: Cat, t: TableState, seat: SeatId, card: string, why: string) => {
    const f: Finding = { cat, seed, turn: t.turn, step: t.step ?? t.phase, seat, deck: names[seat], card, why };
    findings.push(f);
    trace(`   !! ${cat}: seat ${seat} ${card} — ${why}`);
  };

  // The game, as rules/ai/simulate.ts plays it.
  const rng = rngOf(seed);
  let t: TableState = createTable(decks.map((d, i) => ({ name: names[i], deck: d.deck })));
  for (const e of startEvents(t, rng)) t = apply(t, e);
  const planOf = (d: (typeof decks)[number]) => {
    const v = PLANS.has(d.deck.name) ? validatePlan(PLANS.get(d.deck.name), d.deck) : null;
    if (PLANS.has(d.deck.name) && !v) throw new Error(`The plan for ${d.deck.name} is rejected`);
    return v?.plan ?? null;
  };
  const inner = decks.map((d, i) => new AiPlayer(i, bO, { rng: rngOf(seed * 31 + i), plan: planOf(d) }));
  /** Per seat: its own turns so far, the mana spent on casts and abilities, the cards cast. */
  const play = decks.map(() => ({ turns: 0, mana: 0, cast: 0 }));
  // The opponent each seat plays with, wrapped so the audit knows what it chose before the driver's fallbacks.
  let decided: RulesAction | null = null;
  let choices: RulesAction[] = [];
  const players: Opponent[] = inner.map((ai) => ({
    get seat() { return ai.seat; },
    decide(view: TableState) { decided = null; const a = ai.decide(view); decided = a; if (a) choices.push(a); return a; },
    noteRefusal(k: string, turn: number) { ai.noteRefusal(k, turn); },
    get why() { return ai.why; },
    get stayedHome() { return (ai as unknown as { stayedHome?: { what: string; why: string }[] }).stayedHome; }, // (older code has none)
    plan: (ai as unknown as { plan?: unknown }).plan ?? null,
  }) as unknown as Opponent);
  // Separate players for the audit's own "can it pay" checks (no state of theirs is shared with the game).
  const checkers = decks.map((_, i) => new AiPlayer(i, bO, { rng: rngOf(1) }));

  const tracked = new Map<string, Tracked>();
  const intents: { seat: SeatId; iid: string; kind: 'cast' | 'activate'; turn: number; index: number; face: number; state: TableState }[] = [];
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

  /** Would the engine take this action from S? (A dry run; the game's Math.random is put back.) */
  function accepted(S: TableState, action: RulesAction): boolean {
    const saved = m;
    try { const r = rulesStep(S, action, bO, rngOf(seed)); return !r.error && r.events.length > 0; } catch { return false; } finally { m = saved; }
  }
  /** Mana value; for a card with two halves, the first half's (what the pay check prices). */
  const mvOf = (S: TableState, iid: string) => { const d = S.defs[S.cards[iid]?.defId]; return d?.manaCost?.includes(' // ') ? manaCostValue(d.manaCost.split(' // ')[0]) : d?.manaValue ?? 0; };
  const payOf = (S: TableState, seat: SeatId, iid: string) => { try { return checkers[seat].payFor(S, iid); } catch { return null; } };
  const wouldCast = (S: TableState, seat: SeatId, iid: string) => {
    const pay = payOf(S, seat, iid);
    return pay !== null && accepted(S, { kind: 'cast', seat, iid, ...(pay !== 'none' ? { pay } : {}) });
  };
  /**
   * Cards in hand (and the commander) worth casting whenever they can be: permanents that aren't Auras (Equipment only
   * with a creature), and sorceries with a legal target whose effects do no harm (a held removal spell or wipe is a
   * choice). Never {X}, never one the engine can't read, payable now, right timing; biggest first.
   */
  function castables(S: TableState, seat: SeatId, refused: Set<string>): string[] {
    const s = snap(S)!;
    const p = S.players[seat];
    const own = S.players.flatMap((x) => x.zones.battlefield).some((i) => S.cards[i]?.controller === seat && /\bCreature\b/.test(S.defs[S.cards[i].defId]?.typeLine ?? ''));
    return [...p.zones.hand, ...p.zones.command].filter((iid) => {
      const def = S.defs[S.cards[iid]?.defId];
      if (!def || refused.has(iid) || isLandDef(S, iid) || /\{X\}/.test(def.manaCost ?? '')) return false;
      const ft = frontType(def.typeLine), tl = def.typeLine ?? '';
      if (/\bAura\b/.test(tl) || (/\bEquipment\b/.test(tl) && !own)) return false;
      if (!/\b(Creature|Artifact|Enchantment|Planeswalker|Battle)\b/.test(ft)) {
        if (!/\bSorcery\b/.test(ft)) return false;
        const abs = bO(S.cards[iid].defId)?.faces[0]?.abilities ?? [];
        const ix = abs.findIndex((x) => x.kind === 'spell');
        const ab = abs[ix];
        if (!ab || ab.kind !== 'spell') return false;
        const js = JSON.stringify(ab.effects);
        if (/"unparsed"|"kind":"(destroy|exile|damage|bounce|sacrifice|counter_spell|tap|discard|gain_control|fight|lose_life|shuffle)"/.test(js)) return false;
        try { if (targetCheck(S, bO, seat, iid, 0, ix).problem) return false; } catch { return false; }
      }
      try { if (timingProblem(evOf(S), { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain }, bO, seat, iid, { kind: 'cast' })) return false; } catch { return false; }
      return payOf(S, seat, iid) !== null;
    }).sort((x, y) => mvOf(S, y) - mvOf(S, x));
  }

  /** An activation it chose is on the stack, costs paid (`now`); `ix.state` is the table as it chose it. */
  function onActivated(ix: (typeof intents)[number], now: TableState) {
    const S = ix.state, s = snap(S)!;
    if (!turnInfo || turnInfo.seat !== ix.seat || S.activeSeat !== ix.seat || turnInfo.turn !== S.turn) return;
    const c = S.cards[ix.iid];
    const ab = c ? bO(c.copyOf ?? c.defId)?.faces[ix.face]?.abilities[ix.index] : undefined;
    if (!ab || !c) return;
    const effs = (ab.kind === 'activated' ? ab.effects as unknown as Eff[] : []).flatMap(leaves);
    if (effs.some((e) => e.kind === 'becomes' && (e.what as Spec)?.quantifier === 'this' && e.duration === 'end_of_turn' && /creature/i.test(JSON.stringify([e.addTypes ?? [], e.setTypes ?? []]))) && !turnInfo.animated.has(ix.iid)) {
      let already = true;
      try { already = /\bCreature\b/.test(charsFor(evOf(S), bO)(ix.iid)?.typeLine ?? ''); } catch { /* unclear */ }
      if (!already) { judged.animated++; turnInfo.animated.set(ix.iid, { card: nameOf(S, ix.iid), state: S }); }
    }
    // ability_before_spell
    if (!isMain(S) || s.stack.items.length || /"kind":"(search_library|draw|dig|impulse|add_mana)"|Treasure/.test(JSON.stringify(effs))) return;
    const best = S.players[ix.seat].zones.hand.length ? castables(S, ix.seat, turnInfo.refused).find((i) => S.players[ix.seat].zones.hand.includes(i) && wouldCast(S, ix.seat, i)) : undefined;
    if (!best || turnInfo.blockedSpell.some((x) => x.iid === best) || !now.players[ix.seat].zones.hand.includes(best)) return;
    if (payOf(now, ix.seat, best) === null) turnInfo.blockedSpell.push({ iid: best, mv: mvOf(S, best), by: nameOf(S, ix.iid), state: S, maxAfter: -1 });
  }

  /** It answered "no attack" at S: was there an attacker nothing of theirs could block, and no danger in sending it? */
  /** A hasty creature cast this turn that stayed home, on the table where it was decided: with a good reason or not. */
  function stayed(S: TableState, seat: SeatId, iid: string, cast2: boolean, said: string) {
    try {
      const ev = evOf(S);
      const chars = charsFor(ev, bO);
      const dmg = combatDamageOf(ev, bO, chars);
      const c = S.cards[iid], me = S.players[seat];
      const theirs = S.players.flatMap((p) => p.zones.battlefield).filter((i) => S.cards[i] && S.cards[i].controller !== seat && !S.players[S.cards[i].controller]?.lost && /\bCreature\b/.test(chars(i)?.typeLine ?? ''));
      const swing = theirs.reduce((n, i) => n + dmg(i), 0);
      const pays = (bO(c.copyOf ?? c.defId)?.faces[c.faceIndex]?.abilities ?? []).some((a) => a.kind === 'triggered' && a.event.on === 'attacks' && (a.event.what as Spec)?.quantifier === 'this');
      const opts = attackChoices(ev, bO, chars).find((x) => x.iid === iid)?.options.filter((o) => !o.planeswalker && !S.players[o.defender]?.lost) ?? [];
      const tough = (chars(iid)?.toughness ?? 0), solid = chars(iid)?.keywords.includes('indestructible');
      const killedBy = (d: SeatId): string | null => {
        const combat: CombatState = { attackingSeat: seat, attackers: [{ iid, defender: d, blockedBy: [], blocked: false }], blockers: {}, struckFirst: [], damageSteps: 0 };
        const able = [...blockChoices({ table: S, overlay: { ...ev.overlay, combat } }, bO, d)].filter(([, l]) => l.includes(iid)).map(([b]) => b).sort((x, y) => dmg(y) - dmg(x));
        if (solid || !able.length) return null;
        const one = able.find((b) => dmg(b) >= tough || (dmg(b) > 0 && chars(b)?.keywords.includes('deathtouch')));
        return one ? nameOf(S, one) : able.length > 1 && dmg(able[0]) + dmg(able[1]) >= tough ? `${nameOf(S, able[0])} and ${nameOf(S, able[1])}` : null;
      };
      const kills = opts.map((o) => killedBy(o.defender));
      const reason = cast2 ? null : dmg(iid) <= 0 ? 'it deals no damage'
        : opts.length && opts.every((o) => o.taxes.length) ? 'attacking is taxed'
        : swing >= me.life ? `all of theirs swing back for ${swing}, its life ${me.life}`
        : !pays && opts.length && kills.every(Boolean) ? `${kills[0]} would kill it` : null;
      find(reason ? 'haste_held' : 'haste_no_attack', S, seat, nameOf(S, iid), `${cast2 ? 'cast after combat, though payable in main 1' : `cast this turn with haste and left at home${pays ? ' (it has an attack trigger)' : ''}`}; ${reason ?? (kills.find(Boolean) ? `${kills.find(Boolean)} would kill it` : 'no block there kills it')}; life ${me.life}, theirs deal ${swing} [${said}]`);
    } catch { /* unclear */ }
  }

  function dominating(S: TableState, seat: SeatId) {
    try {
      const ev = evOf(S);
      const chars = charsFor(ev, bO);
      const dmgOf = combatDamageOf(ev, bO, chars);
      const creature = (i: string) => /\bCreature\b/.test(chars(i)?.typeLine ?? '');
      const hit = (i: string) => dmgOf(i) * (chars(i)?.keywords.includes('double strike') ? 2 : 1);
      const theirs = S.players.flatMap((p) => p.zones.battlefield).filter((i) => S.cards[i] && S.cards[i].controller !== seat && !S.players[S.cards[i].controller]?.lost && creature(i));
      const me = S.players[seat];
      // Strict: everything of theirs hits back at once and none of it is blocked; poison and commander damage: not judged.
      if (process.env.AUDIT_DEBUG) trace(`   no attack at life ${me.life}: theirs ${theirs.map((i) => `${nameOf(S, i)}${S.cards[i].tapped ? '(T)' : ''} ${hit(i)}`).join(', ')}`);
      if (theirs.reduce((n, i) => n + hit(i), 0) >= me.life) return;
      if (theirs.some((i) => chars(i)?.keywords.some((k) => /infect|toxic|poisonous/.test(k)) || (S.cards[i].commander && Object.values(me.commanderDamage ?? {}).some((n) => n + hit(i) >= 21)))) return;
      const good: { iid: string; d: SeatId }[] = [];
      for (const ch of attackChoices(ev, bO, chars)) {
        const c = S.cards[ch.iid];
        if (process.env.AUDIT_DEBUG) trace(`   no attack: ${nameOf(S, ch.iid)} hits for ${hit(ch.iid)}, options ${ch.options.length}`);
        if (hit(ch.iid) <= 0) continue;
        // A creature kept home for its own {T} ability is a choice.
        const abs = bO(c.copyOf ?? c.defId)?.faces[c.faceIndex]?.abilities ?? [];
        if (abs.some((a) => a.kind === 'activated' && a.costs.some((x) => x.kind === 'tap'))) continue;
        for (const o of ch.options) {
          if (o.planeswalker || o.taxes.length || S.players[o.defender]?.lost) continue;
          const combat: CombatState = { attackingSeat: seat, attackers: [{ iid: ch.iid, defender: o.defender, blockedBy: [], blocked: false }], blockers: {}, struckFirst: [], damageSteps: 0 };
          const can = blockChoices({ table: S, overlay: { ...ev.overlay, combat } }, bO, o.defender);
          if (![...can.values()].some((l) => l.includes(ch.iid))) { good.push({ iid: ch.iid, d: o.defender }); break; }
        }
      }
      if (good.length) {
        const top = good.sort((x, y) => hit(y.iid) - hit(x.iid))[0];
        find('no_attack_when_dominating', S, seat, nameOf(S, top.iid), `didn't attack: ${good.length} creature(s) nothing of theirs could block (${good.reduce((n, x) => n + hit(x.iid), 0)} damage; ${nameOf(S, top.iid)} at player ${top.d}, life ${S.players[top.d].life}); all their creatures together deal ${theirs.reduce((n, i) => n + hit(i), 0)}, its life ${me.life}`);
      }
    } catch { /* unclear */ }
  }

  const endTurn = (ti: TurnInfo, endState: TableState) => {
    if (!endState.players[ti.seat]?.lost) {
      for (const [iid, a] of ti.animated) if (!ti.attacked.has(iid) && onBattlefield(endState, iid)) find('animated_no_attack', a.state, ti.seat, a.card, 'made itself a creature until end of turn on its own turn and did not attack');
      for (const x of ti.blockedSpell) if (!ti.cast.has(x.iid) && x.maxAfter < x.mv && endState.players[ti.seat].zones.hand.includes(x.iid)) find('ability_before_spell', x.state, ti.seat, x.by, `activated first; ${nameOf(x.state, x.iid)} (mana value ${x.mv}) was castable before it, not after, and wasn't cast that turn`);
      for (const i of ti.cast2) if (!ti.hasty.has(i) && onBattlefield(endState, i) && ti.main1 && ti.main1.players[ti.seat].zones.hand.includes(i)) {
        try { if (/\bCreature\b/.test(charsFor(evOf(endState), bO)(i)?.typeLine ?? '') && charsFor(evOf(endState), bO)(i)?.keywords.includes('haste') && payOf(ti.main1, ti.seat, i) !== null) ti.hasty.set(i, { state: ti.main1, cast2: true, said: '' }); } catch { /* unclear */ }
      }
      for (const [i, h] of ti.hasty) if (!ti.attacked.has(i)) stayed(h.state, ti.seat, i, h.cast2, h.said);
      if (ti.noAttack && !ti.attacked.size) dominating(ti.noAttack, ti.seat);
    }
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
      try { left = playerCant(ev, bO, ti.seat, ['play_lands']) ? 0 : landsLeft(ev, bO, ti.seat); } catch { left = 0; }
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
    // no_development
    const own = play[ti.seat].turns;
    if (own >= 4) {
      const mine = endState.players.flatMap((p) => p.zones.battlefield).filter((i) => endState.cards[i]?.controller === ti.seat);
      const lands = mine.filter((i) => { try { return /\bLand\b/.test(charsFor(evOf(endState), bO)(i)?.typeLine ?? ''); } catch { return isLandDef(endState, i); } }).length;
      const short = lands < own - 3, bare = mine.length === lands;
      const could = short || bare ? castables(L, ti.seat, ti.refused).find((i) => wouldCast(L, ti.seat, i)) : undefined;
      if (could) find('no_development', L, ti.seat, nameOf(L, could), `turn ${own} of its own: ${lands} land(s)${bare ? ', nothing else on the battlefield' : ''}, ${nameOf(L, could)} (mana value ${mvOf(L, could)}) could be cast; cast this turn: ${[...ti.cast].map((i) => nameOf(L, i)).join(', ') || 'nothing'}`);
    }
  };

  const selfHarm = (tr: Tracked, item: StackItem, S: TableState) => {
    tr.selfHarmChecked = true;
    let slots: ReturnType<typeof targetSlots> = [];
    try { slots = targetSlots(item.effects); } catch { return; }
    const s = snap(S)!;
    const live = S.players.filter((p) => !p.lost).map((p) => p.seat);
    const stackIds = s.stack.items.map((x) => x.id);
    let extra: Parameters<typeof targetLegal>[6] = { overlay: s.overlay };
    try { const ev = evOf(S); extra = { overlay: s.overlay, charsOf: charsFor(ev, bO), rules: tableRules(ev, bO, s.stack.items) }; } catch { /* the plain check */ }
    const flat = (item.effects as unknown as Eff[]).map(leaves);
    const objectSlots = slots.filter((x) => x.kind !== 'player').length;
    // A flicker: exiled, then "that card" comes back.
    const comesBack = flat.flat().some((e) => e.kind === 'return_exiled' || ((e.kind === 'move' || e.kind === 'return') && e.to === 'battlefield' && isThat(e.what) && (e.from === 'exile' || !e.from))) || /"kind":"delayed"[^]*"to":"battlefield"/.test(JSON.stringify(item.effects));
    for (const slot of slots) {
      const chosen = item.targets?.[slot.slot] ?? [];
      if (!chosen.length) continue;
      const isMine = (x: Target) => ('iid' in x && S.cards[x.iid]?.controller === tr.seat) || ('seat' in x && x.seat === tr.seat) || ('stackId' in x && s.stack.items.find((i) => i.id === x.stackId)?.controller === tr.seat);
      const word = (x: Target) => ('iid' in x ? nameOf(S, x.iid) : 'seat' in x ? `player ${x.seat}` : 'a spell on the stack');
      const cands: Target[] = [
        ...S.players.filter((p) => !p.lost).map((p) => ({ seat: p.seat })),
        ...S.players.flatMap((p) => p.zones.battlefield).map((iid) => ({ iid })),
        ...s.stack.items.map((i) => ({ stackId: i.id })),
      ];
      const legalOf = (mine: boolean) => cands.find((c) => { try { return isMine(c) === mine && targetLegal(S, item, slot, c, live, stackIds, extra); } catch { return false; } });
      const spec = slot.spec as Spec | undefined;
      if (slot.kind === 'player') {
        // Cards or life for the chosen player.
        const about = flat.flat().filter((e) => e.who === 'target_player');
        const draw = about.find((e) => e.kind === 'draw'), life = about.find((e) => e.kind === 'gain_life'), lose = about.find((e) => e.kind === 'lose_life');
        if (!draw && !life) continue;
        judged.helpfulTargets++;
        const them = chosen.find((x) => !isMine(x));
        if (!them || !('seat' in them)) continue;
        const pl = S.players[them.seat];
        const cards = typeof draw?.amount === 'number' ? draw.amount : item.cast?.x ?? 99;
        if (draw && cards >= pl.zones.library.length) continue; // draws them out
        if (lose && !(typeof lose.amount === 'number' && lose.amount < pl.life)) continue; // may be lethal
        find('help_to_opponent', S, tr.seat, tr.card, `${[draw && 'cards', life && 'life'].filter(Boolean).join(' and ')} for ${word(them)}`);
        continue;
      }
      // What happens to this slot's object: the effects of its own part, and later "that creature" when it is the only target.
      const own = flat[slot.effectIndex] ?? [];
      const about = [
        ...own.filter((e) => isTargeted(objOf(e)) || (e.kind === 'damage' && typeof e.to === 'string') || (e.kind === 'target') || (objectSlots === 1 && isThat(objOf(e)))),
        ...(objectSlots === 1 ? flat.slice(slot.effectIndex + 1).flat().filter((e) => isThat(objOf(e)) && e.kind !== 'reveal') : []),
      ];
      // ("Deals damage equal to its power to …": the first target is the source, a fight's is a fighter: not judged.)
      if (own.some((e) => e.kind === 'fight' || e.kind === 'exchange_control' || e.kind === 'move_counters') || slot.slot.startsWith('u')) continue;
      const pol = new Set(about.map(polarity));
      if (pol.has('harm') && !pol.has('help')) {
        judged.harmfulTargets++;
        // (A card in its own graveyard exiled or put away for a benefit is not harm: permanents, players and spells only.)
        const mineT = chosen.find((x) => isMine(x) && !('iid' in x && !onBattlefield(S, x.iid)));
        if (!mineT || spec?.controller === 'you') continue; // the card only takes its own
        if (about.some((e) => e.kind === 'exile') && comesBack) continue;
        const legal = legalOf(false);
        const kind = about.find((e) => polarity(e) === 'harm')!.kind;
        find('self_harm_target', S, tr.seat, tr.card, `${kind} aimed at its own ${word(mineT)}${legal ? ` while ${word(legal)} was a legal target` : ': no opposing target was legal, so it needn\'t have been used'}`);
      } else if (pol.has('help') && !pol.has('harm')) {
        judged.helpfulTargets++;
        const them = chosen.find((x) => !isMine(x));
        if (!them || spec?.controller === 'opponent' || 'stackId' in them) continue;
        const legal = legalOf(true);
        find('help_to_opponent', S, tr.seat, tr.card, `${about.find((e) => polarity(e) === 'help')!.kind} aimed at ${word(them)} (an opponent's)${legal ? ` while its own ${word(legal)} was a legal target` : ': none of its own was legal, so it needn\'t have been used'}`);
      }
    }
  };

  const observe = (before: TableState, after: TableState, seat: SeatId | null, step: AiStep | null, choice: RulesAction | null, all: RulesAction[] = []) => {
    const sb = snap(before), sa = snap(after);
    if (!sa) return;
    const act = step?.action ?? null;
    // ── Refusals and what the computer did this turn.
    const refusedNow = seat !== null && step ? all.filter((c): c is Extract<RulesAction, { kind: 'cast' | 'activate' | 'play_land' }> => (c.kind === 'cast' || c.kind === 'activate' || c.kind === 'play_land') && JSON.stringify(act) !== JSON.stringify(c)) : [];
    for (const c of refusedNow) {
      find('refused_action', before, seat!, nameOf(before, c.iid), `${c.kind} refused by the engine; the driver did ${act?.kind ?? 'nothing'} (${step!.why})`);
      turnInfo?.refused.add(c.iid);
    }
    // lost_main_phase: the pass that followed the refusal ended the main phase with something left to do.
    if (refusedNow.length && act?.kind === 'pass' && turnInfo?.seat === seat && isMain(before) && sb && !sb.stack.items.length && !sb.pending && stepKey(before) !== stepKey(after)) {
      const land = before.players[seat!].zones.hand.find((i) => isLandDef(before, i) && accepted(before, { kind: 'play_land', seat: seat!, iid: i }));
      const spell = castables(before, seat!, turnInfo.refused).find((i) => wouldCast(before, seat!, i));
      if (land || spell) find('lost_main_phase', before, seat!, nameOf(before, refusedNow[0].iid), `refused, then ${before.step} ended with ${[land && `land ${nameOf(before, land)} playable`, spell && `${nameOf(before, spell)} castable`].filter(Boolean).join(' and ')}`);
    }
    if (seat !== null && step && choice?.kind === 'answer' && act?.kind === 'cancel') {
      const tr = [...tracked.values()].find((x) => x.seat === seat);
      const it = intents.find((x) => x.seat === seat);
      find('refused_action', before, seat, tr?.card ?? (it ? nameOf(before, it.iid) : '?'), `its answer was refused; question dropped (${sb?.pending ? sb.pending.text.slice(0, 60) : ''})`);
    }
    if (seat !== null && act && turnInfo && turnInfo.seat === seat && after.turn === turnInfo.turn) {
      if (act.kind === 'play_land') turnInfo.landPlayed = true;
      if (act.kind === 'cast') {
        const c = before.cards[act.iid], me = before.players[seat], tax = me.zones.command.includes(act.iid) ? 2 * (me.commanderCasts?.[c?.defId] ?? 0) : 0;
        play[seat].cast++;
        play[seat].mana += (act.info as { faceDown?: unknown } | undefined)?.faceDown ? 3 : mvOf(before, act.iid) + (act.info?.x ?? 0) + tax;
      } else if (act.kind === 'activate' && !isManaAbility(before, act)) {
        const c = before.cards[act.iid];
        const ab = bO(c?.copyOf ?? c?.defId)?.faces[act.face ?? c?.faceIndex ?? 0]?.abilities[act.index];
        if (ab?.kind === 'activated') play[seat].mana += ab.costs.reduce((n, x) => n + (x.kind === 'mana' ? costTotal(parseCost(x.mana, act.x ?? 0)) : 0), 0);
      }
      if (act.kind === 'cast') { turnInfo.acted = true; turnInfo.cast.add(act.iid); if (before.step === 'main2') turnInfo.cast2.add(act.iid); const c = before.cards[act.iid]; const mv = before.defs[c?.defId]?.manaValue ?? 0; const paid = mv + (act.info?.x ?? 0); turnInfo.maxCastMv = Math.max(turnInfo.maxCastMv, paid); for (const x of turnInfo.blockedSpell) x.maxAfter = Math.max(x.maxAfter, paid); }
      if (act.kind === 'activate' && !isManaAbility(before, act)) turnInfo.acted = true;
    }
    if (seat !== null && act && choice && JSON.stringify(act) === JSON.stringify(choice) && (act.kind === 'cast' || (act.kind === 'activate' && !isManaAbility(before, act)))) {
      intents.push({ seat, iid: act.iid, kind: act.kind, turn: before.turn, index: act.kind === 'activate' ? act.index : -1, face: (act.kind === 'activate' ? act.face : undefined) ?? before.cards[act.iid]?.faceIndex ?? 0, state: before });
    }
    // The last main-phase pass of the active seat (the moment it said "nothing more").
    if (seat !== null && choice?.kind === 'pass' && turnInfo && turnInfo.seat === seat && before.activeSeat === seat && isMain(before) && sb && !sb.stack.items.length && !sb.pending) { turnInfo.lastMain = before; if (before.step === 'main1') turnInfo.main1 = before; }

    // ── The stack: new items it chose, and items leaving.
    if (sb) {
      const idsB = new Set(sb.stack.items.map((x) => x.id));
      for (const it of sa.stack.items) {
        if (idsB.has(it.id) || tracked.has(it.id) || (it.kind !== 'spell' && it.kind !== 'activated') || it.copy) continue;
        const k = intents.findIndex((x) => x.seat === it.controller && x.iid === it.source.iid && (it.kind === 'spell') === (x.kind === 'cast'));
        if (k < 0) continue;
        const ix = intents.splice(k, 1)[0];
        tracked.set(it.id, { id: it.id, seat: ix.seat, iid: ix.iid, kind: ix.kind, card: it.source.name, before: after });
        if (ix.kind === 'activate') onActivated(ix, after);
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
        const split = resolveAlone(B, tr.id, act, sb?.pending?.text ?? null);
        if (split) [B0, A0, guessed] = split;
        else why = left.length !== 1 ? `resolved with ${left.length - 1} other item(s)${TRACE ? ` [${left.map((x) => `${x.kind}:${x.source.name}`).join(', ')}]` : ''}` : 'the step changed';
      }
      if (why) { unclear.resolution++; unclear.reasons[why.replace(/ \[.*$/, '')] = (unclear.reasons[why.replace(/ \[.*$/, '')] ?? 0) + 1; trace(`   ?? unclear resolution of ${tr.card}: ${why}`); continue; }
      judged.resolutions++;
      const d = diffTables(B0, A0, tr.id, tr.kind === 'cast' && !onBattlefield(A0, tr.iid) ? tr.iid : null);
      // A search that only shuffled (found nothing) counts; one that put the card found on top of the library does not.
      const effJson = JSON.stringify(item.effects);
      const shuffles = /"kind":"(search_library|shuffle)"/.test(effJson) && !/library_top|"top"/.test(effJson);
      // A look at the top of the library that left it as it was (scry, surveil) still told the computer something.
      const looked = /scry|surveil|"kind":"(look_at|dig)"/.test(effJson);
      if (!d.changes.length && !looked && (!d.libraryOrderOnly || shuffles)) {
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
    if (ca && turnInfo && ca.attackingSeat === turnInfo.seat) for (const x of ca.attackers) turnInfo.attacked.add(x.iid);
    const q = seat !== null && sb?.pending?.seat === seat ? sb.private[String(seat)]?.question : undefined;
    if (seat !== null && act?.kind === 'answer' && q && turnInfo?.seat === seat) {
      if (q.kind === 'choose_objects' && /: attack\b.* with which creatures\?/.test(q.text) && Array.isArray(act.answer)) {
        if (act.answer.length) { judged.attacks++; judged.attackers += act.answer.length; }
        const said = (step as unknown as { stayedHome?: { what: string; why: string }[] } | null)?.stayedHome ?? [];
        for (const i of q.among) if (turnInfo.cast.has(i)) { judged.hasty++; if (!(act.answer as string[]).includes(i) && !turnInfo.hasty.has(i)) turnInfo.hasty.set(i, { state: before, cast2: false, said: said.find((x) => x.what.startsWith(nameOf(before, i)))?.why ?? step?.why ?? '' }); }
      }
      if (q.kind === 'choose_objects' && /: attack\b.* with which creatures\?/.test(q.text) && Array.isArray(act.answer) && !act.answer.length) { judged.noAttackAnswers++; turnInfo.noAttack = before; }
      if (q.kind === 'pay' && /508\.1h/.test(q.text) && act.answer === false) find('attack_tax_unpaid', before, seat, /for (.+) to attack /.exec(q.text)?.[1] ?? '?', `declared as an attacker, then ${q.costs} not paid: it doesn't attack (${step?.why})`);
    }
    if (seat !== null && turnInfo) {
      const old = new Set(sb?.notes ?? []);
      for (const x of sa.notes ?? []) if (!old.has(x) && / attacks .*: pay .* by hand/.test(x)) find('attack_tax_unpaid', before, turnInfo.seat, x.split(' attacks ')[0], `agreed to the tax with no mana for it: ${x}`);
    }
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
      play[after.activeSeat].turns++;
      turnInfo = { seat: after.activeSeat, turn: after.turn, landPlayed: false, acted: false, maxCastMv: -1, refused: new Set(), lastMain: null, cast: new Set(), attacked: new Set(), animated: new Map(), blockedSpell: [], noAttack: null, hasty: new Map(), main1: null, cast2: new Set() };
    }
  };

  /**
   * From B (the item on the stack), replay with a stop at every priority (the engine's "Resolve one" for every seat),
   * passing for whoever has priority, until the item leaves the stack: the state just before and after the step that
   * resolved it alone. `answer`: the computer's real answer from the game's step, used once for a question on the way
   * (only for the very question it answered, `asked`). Null when another question comes up, another item left with it, or the
   * step changed. The game's Math.random is put back afterwards.
   */
  function resolveAlone(B: TableState, id: string, answer: RulesAction | null, asked: string | null): [TableState, TableState, boolean] | null {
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
          if (!used && answer?.kind === 'answer' && answer.seat === s.pending.seat && s.pending.text === asked) { action = answer; used = true; }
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
      choices = [];
      const t1 = Date.now();
      const step = aiStep(t, seat, players[seat], bO, rng);
      const took = Date.now() - t1;
      if (took > SLOW_MS) { slowSteps.push({ seed, turn: t.turn, step: t.step ?? t.phase, ms: took, what: step?.why ?? 'no move' }); trace(`   slow step: ${took} ms`); }
      if (!step) { end = 'stall'; detail = `seat ${seat} had no accepted move at turn ${t.turn} ${t.step} (${s?.pending ? `asked: ${s.pending.text}` : `priority ${s?.stack.priority}`})`; break; }
      refusals += step.refused;
      trace(`T${t.turn} ${t.step ?? '-'} seat ${seat}: ${step.action?.kind ?? 'events'} — ${step.why}${step.text ? ` [${step.text}]` : ''}${step.refused ? ` (${step.refused} refused)` : ''} | life ${t.players.map((p) => p.life).join('/')}`);
      if (TRACE) for (const x of step.refusals ?? []) trace(`   refused: ${x.action.kind} — ${x.error} ${JSON.stringify(x.action).slice(0, 160)}`);
      // Why it left its other cards where they are (its own notes; only read for the trace).
      if (TRACE && ['pass', 'cast', 'activate'].includes(step.action?.kind ?? '') && t.activeSeat === seat && /^main/.test(t.step ?? '')) {
        const notes = (inner[seat] as unknown as { notes?: Map<string, { iid: string | null; value?: number; why?: string }> }).notes;
        for (const [k, n] of notes ?? []) if (n.iid) trace(`   · ${k.split(':')[0]} ${t.defs[t.cards[n.iid]?.defId]?.name ?? n.iid}: ${n.why ?? ''} ${n.value === undefined ? '' : `(${n.value.toFixed(1)})`}`);
      }
      const b = t;
      for (const e of step.events) t = apply(t, e);
      if (t.phase === 'playing' && b.phase === 'playing') observe(b, t, seat, step, decided, choices);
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
  if (LOGS) fs.writeFileSync(`${LOGS}/${seed}.txt`, lines.join('\n'));
  return { seed, decks: names, end, detail, turns: t.turn, steps, refusals, winner: alive.length === 1 ? names[alive[0].seat] : null, lost: t.players.filter((p) => p.lost).map((p) => String(p.lost)), play };
}

// ─── Main ───────────────────────────────────────────────────────────────────

const all = appDecks();
const pick = (n: string) => all.find((x) => x.name === n) ?? all.find((x) => x.commanders.some((c) => c.toLowerCase().includes(n.toLowerCase())));
const pool = (only.length ? only.map((n) => { const d = pick(n); if (!d) throw new Error(`No deck ${n}`); return d; }) : all).map(tableDeckOf);

type Row = ReturnType<typeof runGame>;
interface Report { games: number; players: number; turns: number; seconds: number; judged: typeof judged; manaLost: number; unclearResolutions: number; unclearReasons: Record<string, number>; slowSteps: typeof slowSteps; results: Row[]; findings: Finding[] }

/** The printed table of a report. */
function words(r: Report): string {
  const n = r.results.length || 1;
  const by = (e: string) => r.results.filter((x) => x.end === e).length;
  const per = (x: number) => (Math.round(x / n * 1000) / 10).toFixed(1);
  const seeds = r.results.map((x) => x.seed);
  const out: string[] = [];
  out.push(`\nAI AUDIT: ${r.results.length} games, ${r.players} players, seeds ${Math.min(...seeds)}-${Math.max(...seeds)}, turn limit ${r.turns}, ${r.seconds}s`);
  out.push(`ends: wins ${by('win')}, turn limit ${by('turn_limit')}, stalls ${by('stall')}, engine stuck ${by('engine_stuck')}, exceptions ${by('exception')}, step limit ${by('step_limit')}; average turns ${per(r.results.reduce((x, y) => x + y.turns, 0) / 100)}; driver refusals ${r.results.reduce((x, y) => x + y.refusals, 0)}`);
  out.push(`slow_step (over ${SLOW_MS / 1000} s of wall time; engine budget raised to ${BUDGET.ms / 1000} s): ${r.slowSteps.length}${r.slowSteps.length ? ` — ${r.slowSteps.slice(0, 20).map((x) => `seed ${x.seed} T${x.turn} ${x.step} ${Math.round(x.ms / 1000)}s`).join(', ')}` : ''}`);
  for (const x of r.results) if (['stall', 'engine_stuck', 'exception', 'step_limit'].includes(x.end)) out.push(`  ${x.end} seed ${x.seed} (${x.decks.join(' vs ')}): ${x.detail}`);
  out.push('', `${'category'.padEnd(26)} ${'total'.padStart(7)} ${'per 100 games'.padStart(14)} ${'games with one'.padStart(15)}`);
  const of = (c: Cat) => r.findings.filter((f) => f.cat === c);
  for (const c of CATS) out.push(`${c.padEnd(26)} ${String(of(c).length).padStart(7)} ${per(of(c).length).padStart(14)} ${String(new Set(of(c).map((f) => f.seed)).size).padStart(15)}`);
  const j = r.judged;
  out.push(`(looked at: ${j.turns} own turns, ${j.resolutions} resolutions of its casts and activations, ${j.harmfulTargets} harmful and ${j.helpfulTargets} helpful targets chosen, ${j.animated} self-animations, ${j.noAttackAnswers} "no attack" answers, ${j.hasty ?? 0} hasty creatures at an attack, ${j.attacks ?? 0} attacks declared with ${j.attackers ?? 0} attackers, ${j.combats} combats (${j.attackersDied} attackers died, ${j.combatDeaths} seats died in combat), ${j.discards} cleanup discards)`);
  const seats = r.results.flatMap((x) => (x.play ?? []).map((y, k) => ({ ...y, deck: x.decks[k] })));
  const sum = (l: typeof seats) => { const t = Math.max(1, l.reduce((a, y) => a + y.turns, 0)); return `${(l.reduce((a, y) => a + y.mana, 0) / t).toFixed(2)} mana spent and ${(l.reduce((a, y) => a + y.cast, 0) / t).toFixed(2)} cards cast per own turn (${t} turns)`; };
  if (seats.length) out.push(`(play: ${sum(seats)}${new Set(seats.map((y) => y.deck)).size <= 4 ? `; ${[...new Set(seats.map((y) => y.deck))].map((d) => `${d}: ${sum(seats.filter((y) => y.deck === d))}`).join('; ')}` : ''})`);
  out.push(`(unused mana: ${r.manaLost} mana in all, ${per(r.manaLost)} per 100 games; resolutions too mixed to judge: ${r.unclearResolutions} — ${Object.entries(r.unclearReasons).map(([k, v]) => `${k} ${v}`).join(', ')})`);
  for (const c of CATS) {
    if (!of(c).length) continue;
    out.push(`\n${c} — top cards: ${topCards(of(c)).slice(0, 10).map(([k, v]) => `${k} ${v}`).join(', ')}`);
    for (const f of of(c).slice(0, EXAMPLES)) out.push(`  seed ${f.seed} T${f.turn} ${f.step} seat ${f.seat} (${f.deck}): ${f.card} — ${f.why}`);
  }
  return out.join('\n');
}
function topCards(list: Finding[]): [string, number][] {
  const m = new Map<string, number>();
  for (const f of list) m.set(f.card, (m.get(f.card) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]);
}
/** The JSON: the report plus totals per category. Written whole through a temporary file, so a reader never sees half of one. */
function save(r: Report) {
  if (!OUT) return;
  const n = r.results.length || 1;
  const categories = Object.fromEntries(CATS.map((c) => { const l = r.findings.filter((f) => f.cat === c); return [c, { total: l.length, per100: Math.round(l.length / n * 1000) / 10, topCards: topCards(l).slice(0, 20) }]; }));
  fs.writeFileSync(`${OUT}.tmp`, JSON.stringify({ ...r, categories }, null, 1));
  fs.renameSync(`${OUT}.tmp`, OUT);
}

if (MERGE.length) {
  const parts = MERGE.map((f) => JSON.parse(fs.readFileSync(f, 'utf8')) as Report);
  const add = (list: Record<string, number>[]) => list.reduce<Record<string, number>>((acc, x) => { for (const [k, v] of Object.entries(x)) acc[k] = (acc[k] ?? 0) + v; return acc; }, {});
  const results = parts.flatMap((p) => p.results).sort((a, b) => a.seed - b.seed);
  if (new Set(results.map((x) => x.seed)).size !== results.length) throw new Error('The same seed is in two of the files');
  const merged: Report = {
    games: results.length, players: parts[0].players, turns: parts[0].turns, seconds: parts.reduce((x, p) => x + p.seconds, 0),
    judged: add(parts.map((p) => p.judged)) as typeof judged, manaLost: parts.reduce((x, p) => x + p.manaLost, 0),
    unclearResolutions: parts.reduce((x, p) => x + p.unclearResolutions, 0), unclearReasons: add(parts.map((p) => p.unclearReasons)),
    slowSteps: parts.flatMap((p) => p.slowSteps), results, findings: parts.flatMap((p) => p.findings).sort((a, b) => a.seed - b.seed),
  };
  console.log(words(merged));
  save(merged);
} else {
  const all = appDecks();
  const pick = (n: string) => all.find((x) => x.name === n) ?? all.find((x) => x.commanders.some((c) => c.toLowerCase().includes(n.toLowerCase())));
  const pool = (only.length ? only.map((n) => { const d = pick(n); if (!d) throw new Error(`No deck ${n}`); return d; }) : all).map(tableDeckOf);
  const results: Row[] = [];
  const t0 = Date.now();
  const report = (): Report => ({ games: results.length, players: PLAYERS, turns: TURNS, seconds: Math.round((Date.now() - t0) / 1000), judged, manaLost, unclearResolutions: unclear.resolution, unclearReasons: unclear.reasons, slowSteps, results, findings });
  for (let g = SKIP; g < SKIP + GAMES; g++) {
    const seed = FROM + g;
    const decks = PLAYERS === 2 ? [pool[g % pool.length], pool[(g * 7 + 3) % pool.length]] : Array.from({ length: PLAYERS }, (_, k) => pool[(g * PLAYERS + k) % pool.length]);
    const r = runGame(seed, decks);
    results.push(r);
    console.log(JSON.stringify({ seed, decks: r.decks, end: r.end, winner: r.winner, turns: r.turns, steps: r.steps, refusals: r.refusals, ...(r.detail ? { detail: r.detail } : {}), lost: r.lost }));
    if (results.length % 10 === 0) save(report());
  }
  console.log(words(report()));
  save(report());
  if (OUT) console.log(`written ${OUT}`);
}
