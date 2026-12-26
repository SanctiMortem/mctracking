/**
 * Turn structure (rule 500): steps in order, the turn-based actions of each
 * step, priority, and the "at the beginning of …" triggers.
 *
 *   advance(table)          the events that start the next step (or the next turn),
 *                           with that step's turn-based actions
 *   startNextStep(...)      applies them, settles state-based actions, detects step
 *                           triggers, and gives the stack its new step
 *
 * A step only ends when every player passes with an empty stack (500.2,
 * StackState.stepEnded); callers check `canAdvance` first. Combat steps are
 * named placeholders until combat is modelled (phase E4): they have priority
 * and their "beginning of combat" triggers, but nothing attacks yet.
 *
 * The engine is on once `table.step` is set. Solo goldfish play leaves it unset
 * and keeps using the one-tap `next_turn`.
 */
import type { Rng } from '@/game/actions';
import { publicName } from '@/game/faceDown';
import { STEPS, type SeatId, type Step, type TableEvent, type TableState } from '@/game/types';
import { endingCopies, type OverlayEvent, type RulesOverlay } from '../state/overlay';
import type { Answer, Question } from '../stack/resolve';
import type { GameEvent } from '../stack/triggers';
import type { CharsOf } from './characteristics';
import { combatDamage, declareAttackers, declareBlockers, needsSecondDamageStep, type AttackDecl, type Assignment, type BlockDecl } from './combat';
import { applyStack, type StackState } from '../stack/stack';
import { settle, type BehaviourOf, type EngineView, type Settled } from './run';
import { liveStatics } from './statics';
import { askKey } from '../stack/ask';
import { untapDuring } from './restrictions';

export const MAX_HAND_SIZE = 7; // 402.2

/**
 * A player's maximum hand size now (402.2): seven, set by "is N", changed by "increased / reduced by
 * N", or none at all ("You have no maximum hand size": Reliquary Tower, Thought Vessel), from the
 * static abilities of permanents on the battlefield. `why` says which cards changed it.
 */
export function maxHandSize(view: EngineView | undefined, behaviourOf: BehaviourOf | undefined, seat: SeatId): { max: number | null; why: string[] } {
  if (!view || !behaviourOf) return { max: MAX_HAND_SIZE, why: [] };
  const name = (iid: string) => publicName(view.table, iid, 'a permanent');
  const covers = (who: string, controller: SeatId) => (who === 'you' ? seat === controller : who === 'each_opponent' || who === 'opponent' ? seat !== controller : true);
  let max: number | null = MAX_HAND_SIZE;
  const why: string[] = [];
  const statics = liveStatics(view, behaviourOf);
  // 613.11: in timestamp order (the list is sorted by it): a later "is N" overrides an earlier "no maximum", and the other way round.
  for (const s of statics) {
    if (s.effect.kind === 'hand_size' && s.effect.set !== undefined && covers(s.effect.who, s.controller)) { max = s.effect.set; why.push(`${name(s.sourceIid)}: ${s.effect.set}`); }
    if (s.effect.kind === 'hand_size' && s.effect.delta && max !== null && covers(s.effect.who, s.controller)) { max += s.effect.delta; why.push(`${name(s.sourceIid)}: ${s.effect.delta > 0 ? '+' : '−'}${Math.abs(s.effect.delta)}`); }
    if (s.effect.kind === 'no_max_hand_size' && covers(s.effect.who, s.controller)) { max = null; why.push(`${name(s.sourceIid)}: no maximum`); }
  }
  return { max: max === null ? null : Math.max(0, max), why };
}

/**
 * Whom a static "skip" covers (614.10: every player it names, whoever controls it): "you" its controller,
 * "each player" everyone ("Players skip their untap steps"), "each opponent" / "each other player" the others.
 */
function skipCovers(who: string, controller: SeatId, seat: SeatId): boolean {
  if (who === 'you') return seat === controller;
  if (who === 'each_player') return true;
  if (who === 'each_opponent' || who === 'each_other_player' || who === 'opponent') return seat !== controller;
  return false;
}

/** Steps in which players get priority (502.4 untap and 514.3 cleanup don't, normally). */
export function hasPriority(step: Step): boolean {
  return step !== 'untap' && step !== 'cleanup';
}

/** The next player in turn order who is still in the game. */
export function nextLiveSeat(table: TableState, after: SeatId): SeatId {
  const n = table.players.length;
  for (let k = 1; k <= n; k++) {
    const seat = (after + k) % n;
    if (!table.players[seat].lost) return seat;
  }
  return after;
}

/**
 * 500.8: where the turn goes after a combat phase, or after the second main phase, with the additional combat
 * phases still to come. "After this main phase, there is an additional combat phase" (Full Throttle) made in the
 * second main phase: the combats come right after it and then the end step, with no main phase in between or after;
 * "… followed by an additional main phase" (Aggravated Assault) brings its own.
 */
export function afterPhase(phase: 'combat' | 'main2', o?: RulesOverlay): { step: Step; uses?: OverlayEvent } {
  if ((o?.extraCombats ?? 0) > 0) return { step: 'beginning_of_combat', uses: { type: 'extra_combat', used: true, ...(phase === 'main2' ? { noMain: true } : {}) } };
  if (phase === 'combat' && !o?.noMainAfterCombat) return { step: 'main2' };
  if ((o?.extraCombatsAfterMain ?? 0) > 0) return { step: 'beginning_of_combat', uses: { type: 'extra_combat', used: true, afterMain: true } };
  return { step: 'end' };
}

export interface Advance {
  /** The step that is starting. */
  step: Step;
  seat: SeatId;
  newTurn: boolean;
  tableEvents: TableEvent[];
  overlayEvents: OverlayEvent[];
  manual: string[];
  /** Set when a turn-based action needs a choice (discarding down to hand size). Apply nothing; ask; call again with the answer. */
  question?: Question;
  /** Game events of the step's actions (attacks, blocks, combat damage) for triggers. */
  gameEvents: GameEvent[];
  /** A declaration broke a rule: nothing applies; fix it and call again. */
  problems: string[];
  warnings: string[];
}

/** What the players chose for combat, used when its steps start. */
export interface CombatInput {
  view: EngineView;
  behaviourOf: BehaviourOf;
  attackers?: AttackDecl[];
  blockers?: BlockDecl[];
  assign?: Record<string, Assignment>;
  chars?: CharsOf;
  choose?: (q: Question) => Answer;
}

/**
 * What starts the next step. `again` repeats cleanup (514.3a: something
 * happened during cleanup, so players got priority and there's another one).
 */
export function advance(table: TableState, answers: Answer[] = [], again = false, combat?: CombatInput): Advance {
  if (table.phase !== 'playing') throw new Error('The game has not started');
  const now = table.step;
  let seat = table.activeSeat;
  let step: Step;
  let newTurn = false;
  const tableEvents: TableEvent[] = [];
  const overlayEvents: OverlayEvent[] = [];
  const manual: string[] = [];
  const gameEvents: GameEvent[] = [];
  const problems: string[] = [];
  const warnings: string[] = [];
  const view = combat?.view;

  // 511.3, 500.5a: creatures are removed from combat, and "until end of combat" ends, as the end of combat step
  // ENDS: during the step they are still attacking and blocking.
  if (now === 'end_of_combat') overlayEvents.push({ type: 'end_combat' });
  if (now === undefined) step = 'untap'; // the engine takes over at the start of the current turn
  // 725.1d-e: an effect ended the turn: straight to the cleanup step (a new one, when it was ended during cleanup);
  // the steps between are skipped, so nothing triggers "at the beginning of the end step".
  else if (view?.overlay.turnEnded) { step = 'cleanup'; overlayEvents.push({ type: 'end_combat', skip: 'done' }); }
  else if (now === 'cleanup' && again) step = 'cleanup';
  else if (now === 'cleanup') {
    // 500.7: an extra turn comes before the next player's (the most recently created first); a turn of a player
    // who left is never taken (800.4): its entries are dropped with the one taken. After the extra turns the order
    // carries on from the player whose turn (not an extra one) came last, kept in the overlay (`orderFrom`).
    const queue = view?.overlay.extraTurns ?? [];
    const at = queue.findIndex((x) => table.players[x] && !table.players[x].lost);
    const extra = at < 0 ? undefined : queue[at];
    const base = view?.overlay.orderFrom ?? table.activeSeat;
    let isExtra = extra !== undefined;
    seat = extra !== undefined ? extra : nextLiveSeat(table, base);
    for (let k = 0; k < (at < 0 ? queue.length : at + 1); k++) overlayEvents.push({ type: 'extra_turn', seat: queue[k], used: true, ...(k !== at ? { gone: true } : {}) });
    // 614.10: a player told to skip their next turn doesn't take it; one such effect is used for each turn skipped (614.10a).
    const turnSkips = (view?.overlay.skips ?? []).filter((x) => x.what === 'turn').map((x) => x.seat);
    for (let k = 0; k < 12 && turnSkips.includes(seat); k++) {
      turnSkips.splice(turnSkips.indexOf(seat), 1);
      overlayEvents.push({ type: 'skip', seat, what: 'turn', used: true });
      manual.push(`${table.players[seat]?.name} skips this turn (614.10)`);
      seat = nextLiveSeat(table, isExtra ? base : seat);
      isExtra = false;
    }
    newTurn = true;
    step = 'untap';
    // 800.4k-m: a player who left the game and whose turn would have begun now doesn't take it, but what lasted
    // "until your next turn" for them ends here (their goad, their "until my next turn" effects): never forever.
    if (!isExtra) {
      const n = table.players.length;
      for (let k = 1; k < n; k++) {
        const gone = (base + k) % n;
        if (gone === seat) break;
        if (!table.players[gone].lost) continue;
        overlayEvents.push({ type: 'turn_started', seat: gone });
        // ("Until the end of your next turn": that turn never comes; it ends here too, as that turn would have begun.)
        overlayEvents.push({ type: 'cleanup', seat: gone, turn: table.turn + 1 });
        const goaded = table.players.flatMap((p) => p.zones.battlefield).filter((iid) => table.cards[iid]?.goadedBy?.includes(gone));
        if (goaded.length) tableEvents.push({ type: 'goad', seat: gone, iids: goaded, end: true });
      }
    }
    tableEvents.push({ type: 'begin_turn', seat });
    overlayEvents.push({ type: 'turn_started', seat, turn: table.turn + 1, ...(isExtra ? { orderFrom: base } : view?.overlay.orderFrom !== undefined ? { orderFrom: null } : {}) }); // 611.2b; 302.6 needs when it began
  } else if (view?.overlay.combatEnded && now !== 'main2' && /combat|declare/.test(now)) {
    // 725.2d-e: an effect ended the combat phase: straight to the next phase (another combat phase when one
    // was added, else the postcombat main phase); the end of combat step is skipped, so nothing triggers "at end of combat".
    overlayEvents.push({ type: 'end_combat', skip: 'done' });
    const next = afterPhase('combat', view.overlay);
    step = next.step;
    if (next.uses) overlayEvents.push(next.uses);
  } else if (now === 'declare_attackers' && !view?.overlay.combat?.attackers.length && !view?.overlay.combat?.joined) step = 'end_of_combat'; // 508.8 (attackers that died since don't end it)
  else if (now === 'combat_damage' && view && needsSecondDamageStep(view)) step = 'combat_damage'; // 510.4
  else if (now === 'combat_damage') step = 'end_of_combat';
  // 500.8: additional combat phases, straight after this one or after the second main phase.
  else if (now === 'end_of_combat' || now === 'main2') {
    const next = afterPhase(now === 'main2' ? 'main2' : 'combat', view?.overlay);
    step = next.step;
    if (next.uses) overlayEvents.push(next.uses);
  }
  else step = STEPS[STEPS.indexOf(now) + 1];
  // 614.10: a step or phase a player was told to skip (Blinding Angel's "skips their next combat phase")
  // or always skips (a static "skip your draw step") doesn't happen: go straight on to what follows.
  const skips = (what: 'untap' | 'upkeep' | 'draw' | 'combat' | 'main') => {
    const once = (view?.overlay.skips ?? []).some((x) => x.seat === seat && x.what === what);
    if (once) { overlayEvents.push({ type: 'skip', seat, what, used: true }); return true; }
    return !!view && !!combat?.behaviourOf && liveStatics(view, combat.behaviourOf).some((s) => s.effect.kind === 'skip' && s.effect.step === what && skipCovers(s.effect.who, s.controller, seat));
  };
  if (!newTurn) {
    // (Said to the table, so nobody wonders where the step went.)
    const skipped = (what: 'upkeep' | 'draw' | 'combat', words: string) => { if (!skips(what)) return false; manual.push(`${table.players[seat]?.name} skips this ${words} (614.10)`); return true; };
    if (step === 'upkeep' && skipped('upkeep', 'upkeep step')) step = 'draw';
    if (step === 'draw' && skipped('draw', 'draw step')) step = 'main1';
    if (step === 'beginning_of_combat' && now !== 'end_of_combat' && skipped('combat', 'combat phase')) {
      // (One made in the second main phase has no main phase after it: on to the next such combat, or the end step.)
      const afterMain2 = overlayEvents.some((e) => e.type === 'extra_combat' && e.noMain);
      if (!afterMain2) step = 'main2';
      else if ((view?.overlay.extraCombats ?? 0) > 1 && (view?.overlay.skips ?? []).some((x) => x.seat === seat && x.what === 'combat')) overlayEvents.push({ type: 'extra_combat', used: true, noMain: true });
      else step = 'end';
    }
  }
  if (!newTurn) tableEvents.push({ type: 'step', seat, step });

  if (step === 'main2') overlayEvents.push({ type: 'main_phase' }); // 505.1b: counted, for "your second main phase"
  const turn = newTurn ? table.turn + 1 : table.turn;
  switch (step) {
    case 'untap':
      // 614.10: a skipped untap step doesn't happen at all: nothing phases (502.1) and nothing untaps (502.3).
      if (skips('untap')) { manual.push(`${table.players[seat]?.name} skips this untap step`); break; }
      // 502.1: the active player's phased-out permanents phase in first (those phased out on their own:
      // what's attached to them comes along, 702.26h), then 502.3 everything untaps. (Day/night, 502.2, isn't modelled: said when a daybound card is first seen.)
      {
        const phased = table.players[seat]?.zones.phased ?? [];
        const all = new Set(table.players.flatMap((p) => p.zones.phased ?? []));
        const direct = phased.filter((iid) => { const host = table.cards[iid]?.attachedTo; return !host || !all.has(host); });
        if (direct.length) tableEvents.push({ type: 'phase', seat, iids: direct, out: false });
        // 502.1, 702.26a: at the same time, the phased-in permanents with phasing the active player controls phase out.
        const has = (iid: string) => { const c = table.cards[iid]; const kw = combat?.chars?.(iid)?.keywords ?? (c && !c.faceDown ? (combat?.behaviourOf(c.copyOf ?? c.defId)?.faces[c.faceIndex]?.abilities ?? []).flatMap((a) => (a.kind === 'keyword' ? [a.name] : [])) : []); return kw.some((k) => k.toLowerCase() === 'phasing'); };
        const out = combat ? table.players.flatMap((p) => p.zones.battlefield).filter((iid) => table.cards[iid]?.controller === seat && has(iid)) : [];
        if (out.length) { tableEvents.push({ type: 'phase', seat, iids: out, out: true }); manual.push(`${out.map((iid) => publicName(table, iid, 'a permanent')).join(', ')}: phased out (phasing, 502.1)`); }
      }
      // (What "doesn't untap" and stun counters, 122.1d, are sorted out as the event is replaced: rules/engine/replace.ts.)
      tableEvents.push({ type: 'untap_all', seat });
      // "Untap all permanents you control during each other player's untap step" (Seedborn Muse).
      if (view && combat?.behaviourOf) tableEvents.push(...untapDuring(view, combat.behaviourOf, seat));
      break;
    case 'draw':
      // 103.8a: in a two-player game the starting player skips the first draw. Multiplayer doesn't (103.8c),
      // and neither does a solo table (one player goldfishing: 103.8a is about two players).
      if (!(turn === 1 && table.players.length === 2)) tableEvents.push({ type: 'draw', seat, count: 1 });
      break;
    case 'declare_attackers':
    case 'declare_blockers':
    case 'combat_damage': {
      if (!combat || !view) { if (step === 'declare_attackers') overlayEvents.push({ type: 'combat', combat: null }); break; }
      const r = step === 'declare_attackers' ? declareAttackers(view, combat.behaviourOf, combat.attackers ?? [], combat.chars)
        : step === 'declare_blockers' ? declareBlockers(view, combat.behaviourOf, combat.blockers ?? [], combat.chars)
        : combatDamage(view, combat.behaviourOf, { chars: combat.chars, assign: combat.assign, ...(combat.choose ? { choose: combat.choose } : {}) });
      if (r.problems.length) return { step, seat, newTurn, tableEvents: [], overlayEvents: [], manual, gameEvents: [], problems: r.problems, warnings: r.warnings };
      tableEvents.push(...r.tableEvents);
      overlayEvents.push(...r.overlayEvents);
      gameEvents.push(...r.gameEvents);
      warnings.push(...r.warnings);
      break;
    }
    case 'end':
      overlayEvents.push({ type: 'end_step', seat }); // 513.1: "until your next end step" is over (611.2b)
      break;
    case 'cleanup': {
      // 514.1: discard down to the maximum hand size (402.2), when there is one.
      const hand = table.players[seat].zones.hand;
      const limit = maxHandSize(view, combat?.behaviourOf, seat);
      const extra = limit.max === null ? 0 : hand.length - limit.max;
      if (extra > 0) {
        if (answers.length) {
          const chosen = (answers[0] as string[]).filter((iid) => hand.includes(iid)).slice(0, extra);
          for (const iid of chosen) tableEvents.push({ type: 'move', seat, iids: [iid], to: 'graveyard' });
        } else {
          return {
            step, seat, newTurn, tableEvents: [], overlayEvents: [], manual, gameEvents: [], problems: [], warnings: [],
            question: { kind: 'choose_objects', seat, among: hand, min: extra, max: extra, text: `${table.players[seat].name}: discard ${extra} — your maximum hand size is ${limit.max}${limit.why.length ? ` (${limit.why.join(', ')})` : ''} (514.1)`, ask: askKey(limit.why.length ? 'handSizeWhy' : 'handSize', { name: extra, max: limit.max ?? 0, ...(limit.why.length ? { why: limit.why.join(', ') } : {}) }) },
          };
        }
      }
      // 707.2 with a duration: a permanent that became a copy "until end of turn" is itself again.
      // Two copy effects on one permanent ending together (Scion of the Ur-Dragon activated twice): it goes
      // back to what it was before the first of them, not to the first copy (each remembered what it replaced).
      const back = new Set<string>();
      for (const c of endingCopies(view?.overlay, { type: 'cleanup', seat, turn })) {
        if (back.has(c.iid)) continue;
        back.add(c.iid);
        if (!table.players.some((p) => p.zones.battlefield.includes(c.iid))) continue;
        tableEvents.push({ type: 'become_copy', seat, iid: c.iid, of: c.was });
        // 613.2a: only this copy effect ends; the earlier one, with its exceptions, applies again.
        overlayEvents.push({ type: 'copy_exceptions', iid: c.iid, exceptions: c.wasExceptions });
      }
      overlayEvents.push({ type: 'cleanup', seat, turn }); // 514.2
      break;
    }
    default:
      break;
  }
  return { step, seat, newTurn, tableEvents, overlayEvents, manual, gameEvents, problems, warnings };
}

/** Every player passed with nothing on the stack: the step may end (500.2). */
export function canAdvance(table: TableState, stack: StackState): boolean {
  if (table.step === undefined) return true;
  if (stack.items.length || stack.pendingTriggers.length) return false;
  return !hasPriority(table.step) || stack.stepEnded;
}

export interface StepStarted extends Settled {
  stack: StackState;
  advance: Advance;
}

/**
 * Start the next step: apply its events, settle SBAs, detect "at the
 * beginning of …" triggers, and reset priority for the new step. Triggers are
 * returned (not yet on the stack) so the caller picks targets; in the untap
 * step they wait for upkeep (503.1a) — the caller just holds them.
 */
export function startNextStep(
  view: EngineView, stack: StackState, behaviourOf: BehaviourOf,
  options: { answers?: Answer[]; again?: boolean; combat?: Omit<CombatInput, 'view' | 'behaviourOf'>; rng?: Rng } = {},
): StepStarted | { question: Question } | { problems: string[] } {
  const a = advance(view.table, options.answers ?? [], options.again, { ...(options.combat ?? {}), view, behaviourOf });
  if (a.question) return { question: a.question };
  if (a.problems.length) return { problems: a.problems };
  const settled = settle(view, a.tableEvents, a.overlayEvents, behaviourOf, { ...(options.rng ? { rng: options.rng } : {}), ...(options.combat?.choose ? { choose: options.combat.choose } : {}), extraEvents: [{ kind: 'step', step: a.step, activeSeat: a.seat, ...(a.step === 'main1' ? { mainNth: 1 } : a.step === 'main2' ? { mainNth: 2 + (view.overlay.mainPhases ?? 0) } : {}) }, ...a.gameEvents] });
  const seats = settled.table.players.filter((p) => !p.lost).map((p) => p.seat);
  const next = applyStack(stack, { type: 'new_step', activeSeat: a.seat, seats });
  return {
    ...settled,
    stack: next,
    advance: a,
  };
}
