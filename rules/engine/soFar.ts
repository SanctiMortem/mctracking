/**
 * The board in the middle of a resolution (608.2c, 608.2h): the table, what lasts beside it and what happened this turn
 * as a list of the resolution's own events leaves them, each event as the replacement effects in play make it (614.6).
 * Nothing is applied and nothing is recorded; `rules/stack/resolve.ts` reads it before each instruction.
 */
import type { SeatId, TableEvent, TableState } from '@/game/types';
import type { CopyExceptions } from '../behaviour/types';
import { uncounted } from './budget';
import { applyOverlay, type OverlayEvent, type RulesOverlay } from '../state/overlay';
import type { Answer, Question } from '../stack/resolve';
import { memoryFor, type GameEvent, type TurnMemory } from '../stack/triggers';
import { recordNow } from './abilitiesNow';
import { charsFor } from './characteristics';
import { cardsIn } from './objects';
import { aurasStayPut, drawInstead, eventsAsReplaced, lifeReplaced } from './replace';
import { tableRules, type TableRules } from './restrictions';
import { boardIf, copiesExcept, madeWith, tableIf, withoutFollowUps, type BehaviourOf, type EngineView } from './run';

export interface BoardSoFar {
  table: TableState;
  overlay: RulesOverlay;
  /** What happened this turn, these events included. */
  memory?: TurnMemory;
  charsOf: ReturnType<typeof charsFor>;
  keywordsOf: (iid: string) => string[];
  /** The table events, as the replacement effects make them. */
  events: TableEvent[];
  /** What those events amount to. */
  happened: GameEvent[];
  /** The tokens a replacement effect added, each with the one of the resolution's own it goes with. */
  twins?: Map<string, string>;
  rules: TableRules;
  drawInstead: (seat: SeatId) => ReturnType<typeof drawInstead>;
  lifeReplaced: () => boolean;
}

/** Whose events they are: the permanent whose ability resolves, and what its token copies are except for. */
export interface Made {
  by?: string | null;
  copies?: { defId: string; seat: SeatId; exceptions: CopyExceptions }[];
  /** The resolution already knows a card by the new id a library gave it (400.7). */
  renamed?: boolean;
  /** The board some of its events left, and then only the events since: a long loop isn't worked out from the start at every pass. */
  from?: BoardSoFar;
}

/** The goldfish (a solo table's dummy opponent) has no seat: its life and poison are kept beside the table. */
const fishEvent = (e: TableEvent): OverlayEvent[] => (e.type === 'life' && e.delta ? [{ type: 'goldfish', life: e.delta }] : e.type === 'poison' && e.delta ? [{ type: 'goldfish', poison: e.delta }] : []);

export function boardSoFar(before: EngineView, behaviourOf: BehaviourOf, tableEvents: TableEvent[], overlayEvents: OverlayEvent[], gameEvents: GameEvent[], choose: (q: Question) => Answer, of: Made = {}): BoardSoFar {
  return uncounted(() => work(before, behaviourOf, tableEvents, overlayEvents, gameEvents, choose, of));
}

function work(before: EngineView, behaviourOf: BehaviourOf, tableEvents: TableEvent[], overlayEvents: OverlayEvent[], gameEvents: GameEvent[], choose: (q: Question) => Answer, of: Made): BoardSoFar {
  const view: EngineView = of.from ? { table: of.from.table, overlay: of.from.overlay } : before;
  const made = eventsAsReplaced(tableEvents, overlayEvents, view, behaviourOf, choose);
  const seated = (e: TableEvent) => e.seat >= 0;
  let overlay = [...made.overlayEvents, ...made.events.filter((e) => !seated(e)).flatMap(fishEvent)].reduce(applyOverlay, view.overlay);
  // (Ids stay what the resolution knows them by: a card put into a hidden zone gets a new one only when that really happens.)
  const table0 = view.table.hiddenIds && !of.renamed ? { ...view.table, hiddenIds: undefined } : view.table;
  const mine = made.events.filter(seated);
  // 303.4g: an Aura with nothing to enchant doesn't enter, nor does what was to be done to it.
  const events = mine.some((e) => cardsIn(e).length) ? withoutFollowUps(tableEvents, aurasStayPut(mine, { table: table0, overlay }, behaviourOf, []), table0) : mine;
  const { table: table1, happened } = events.length ? boardIf(table0, events, overlay, overlay.memory, behaviourOf) : { table: view.table, happened: [] };
  // 601.2a, 701.6a: a spell this ability countered, exiled or returned isn't on the stack any more: its card counts where it went.
  const gone = new Set(events.flatMap((e) => (e.type === 'move' ? e.iids : [])));
  if (overlay.spells?.some((x) => gone.has(x))) overlay = { ...overlay, spells: overlay.spells.filter((x) => !gone.has(x)) };
  // (What just entered did so this turn: "each creature that entered this turn", and it is summoning sick.)
  const arrived = happened.flatMap((e) => (e.kind === 'enters' && e.obj.iid ? [e.obj.iid] : []));
  overlay = copiesExcept(table1, happened, of.copies, overlay);
  if (arrived.length) overlay = applyOverlay(overlay, { type: 'entered', iids: arrived, turn: table1.turn });
  // 607.2a: "cards exiled with this", "tokens created with this": the ones this very ability just exiled or made are among them.
  const marks = of.by && table1.cards[of.by] ? madeWith(table1, of.by, happened, events, tableEvents, recordNow({ table: table1, overlay }, behaviourOf, of.by)) : [];
  const table = marks.length ? tableIf(table1, marks, overlay, overlay.memory, behaviourOf) : table1;
  const past = overlay.memory;
  const memory = past ? memoryFor(past, view.table.turn) : undefined;
  if (memory && (happened.length || gameEvents.length)) overlay = { ...overlay, memory: { ...memory, events: [...memory.events, ...happened, ...gameEvents] } };
  const now: EngineView = { table: table.hiddenIds === view.table.hiddenIds ? table : { ...table, hiddenIds: view.table.hiddenIds }, overlay };
  const charsOf = charsFor(now, behaviourOf);
  return {
    ...now, memory: overlay.memory, charsOf, keywordsOf: (iid) => charsOf(iid)?.keywords ?? [], events: of.from ? [...of.from.events, ...events] : events, happened: of.from ? [...of.from.happened, ...happened] : happened, ...(made.twins ? { twins: made.twins } : {}),
    rules: tableRules(now, behaviourOf), drawInstead: (seat) => drawInstead(now, behaviourOf, seat), lifeReplaced: () => lifeReplaced(now, behaviourOf),
  };
}
