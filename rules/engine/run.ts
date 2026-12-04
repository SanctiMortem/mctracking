/**
 * The loop between "something happened" and "players get priority again":
 *
 *   apply the events (table + rules overlay)
 *   → state-based actions, repeated until none apply (704.3)
 *   → every ability that triggered along the way, ready for the stack (603.3)
 *
 * Leaves-the-battlefield triggers look back (603.10a): each batch of events is
 * checked against the permanents just before that batch, so creatures dying
 * to state-based actions see each other die. Every batch is added to the
 * turn's memory (once each turn, first time each turn, "this turn").
 */
import { apply } from '@/game/core';
import type { SeatId, TableEvent, TableState, ZoneId } from '@/game/types';
import type { CardBehaviour } from '../behaviour/types';
import { checkCommanderStateBasedActions, type SbaProposal } from '../sba/commander';
import { applyOverlay, currentPT, pruneOverlay, type OverlayEvent, type RulesOverlay } from '../state/overlay';
import { detectTriggers, emptyMemory, listenersOf, remember, type GameEvent, type Listener, type Triggered, type TurnMemory } from '../stack/triggers';
import { evalCondition } from './conditions';
import { objInfo, type ObjInfo } from './objects';

export interface EngineView {
  table: TableState;
  overlay: RulesOverlay;
}

export type BehaviourOf = (defId: string) => CardBehaviour | null;

/** Keywords printed on a permanent, from its behaviour record. */
export function keywordsOf(table: TableState, behaviourOf: BehaviourOf) {
  return (iid: string): string[] => {
    const c = table.cards[iid];
    const b = c && behaviourOf(c.defId);
    return b ? b.faces[c.faceIndex]?.abilities.flatMap((a) => (a.kind === 'keyword' ? [a.name.toLowerCase()] : [])) ?? [] : [];
  };
}

export interface Settled extends EngineView {
  /** Everything that triggered, in the order it happened. */
  triggered: Triggered[];
  /** State-based actions carried out, for the log. */
  sba: SbaProposal[];
  /** SBAs that need a person (a player losing, the legend rule, a commander to the command zone). */
  pendingSba: SbaProposal[];
  /** Listeners the detector couldn't check. */
  unsure: string[];
  /** Players who lost during this settle, for the stack (`player_left`). */
  lost: SeatId[];
}

function zones(t: TableState): Map<string, ZoneId> {
  const m = new Map<string, ZoneId>();
  for (const p of t.players) for (const z of Object.keys(p.zones) as ZoneId[]) for (const iid of p.zones[z]) m.set(iid, z);
  return m;
}

const isCreature = (o: ObjInfo) => /\bcreature\b/i.test(o.typeLine.split(' — ')[0]);

/**
 * Apply table events one at a time and report what happened as game events:
 * enters, leaves, dies, put into a graveyard, cards drawn, life changes,
 * tokens created. Objects leaving are described as they last were.
 */
export function applyTableEvents(
  table: TableState, events: TableEvent[], overlay?: RulesOverlay, memory?: TurnMemory,
): { table: TableState; happened: GameEvent[] } {
  const happened: GameEvent[] = [];
  const info = (t: TableState, iid: string) => {
    const c = t.cards[iid];
    return c ? objInfo(t, iid, { pt: currentPT(c, t.defs[c.defId], overlay) }) : null;
  };
  const priorDraws = (seat: SeatId) => [...(memory?.turn === table.turn ? memory.events : []), ...happened].filter((e) => e.kind === 'draws' && e.seat === seat).length;
  const drewThisDrawStep = (seat: SeatId) => {
    const evs = [...(memory?.turn === table.turn ? memory.events : []), ...happened];
    const start = evs.map((e) => e.kind === 'step' && e.step === 'draw').lastIndexOf(true);
    return evs.slice(start + 1).some((e) => e.kind === 'draws' && e.seat === seat);
  };
  let t = table;
  for (const e of events) {
    const before = t;
    t = apply(t, e);
    const zb = zones(before), za = zones(t);
    for (const iid of new Set([...zb.keys(), ...za.keys()])) {
      const from = zb.get(iid) ?? null, to = za.get(iid) ?? null;
      if (from === to) continue;
      const gone = to === null; // a token that stopped existing
      const toZone: ZoneId | null = gone && e.type === 'move' ? e.to : to;
      if (to === 'battlefield') {
        const o = info(t, iid)!;
        happened.push({ kind: 'enters', obj: o, from });
        if (from === null && e.type === 'token_create') happened.push({ kind: 'token_created', seat: e.seat, obj: o });
      }
      if (from === 'battlefield') {
        const o = info(before, iid)!;
        happened.push({ kind: 'leaves', obj: o, to: toZone });
        if (toZone === 'graveyard' && isCreature(o)) happened.push({ kind: 'dies', obj: o });
      }
      if (toZone === 'graveyard' && from !== null) {
        happened.push({ kind: 'to_graveyard', obj: (gone ? info(before, iid) : info(t, iid))!, from });
      }
    }
    if (e.type === 'draw') {
      const drawn = t.players[e.seat].zones.hand.length - before.players[e.seat].zones.hand.length;
      for (let k = 0; k < drawn; k++) {
        const first = t.step === 'draw' && e.seat === t.activeSeat && !drewThisDrawStep(e.seat);
        happened.push({ kind: 'draws', seat: e.seat, index: priorDraws(e.seat) + 1, firstInDrawStep: first });
      }
    }
    if (e.type === 'life' && e.delta !== 0) happened.push({ kind: 'life', seat: e.seat, delta: e.delta });
  }
  return { table: t, happened };
}

export interface Detected {
  overlay: RulesOverlay;
  triggered: Triggered[];
  unsure: string[];
}

/** Detect triggers for one batch of events and add the batch to the turn's memory. */
export function detectAndRemember(
  view: EngineView, events: GameEvent[], lookBack: Listener[], lookForward: Listener[], spell?: Listener,
): Detected {
  const { table, overlay } = view;
  const memory = overlay.memory?.turn === table.turn ? overlay.memory : emptyMemory(table.turn);
  const d = detectTriggers(events, lookBack, lookForward, {
    memory,
    spell,
    condition: (c, l, context) => evalCondition(c, { table, overlay, controller: l.controller, sourceIid: l.iid, context, memory }),
  });
  const next = applyOverlay(overlay, { type: 'memory', memory: remember(memory, events, d, table.turn) });
  return { overlay: next, triggered: d.triggered, unsure: d.unsure };
}

/**
 * Apply what a resolution (or a cost, or a player's action) produced, then
 * settle the game: SBAs until none apply, collecting triggers throughout.
 */
export function settle(
  view: EngineView, tableEvents: TableEvent[], overlayEvents: OverlayEvent[], behaviourOf: BehaviourOf,
  options: { eliminated?: SeatId[]; extraEvents?: GameEvent[]; keywordsOf?: (iid: string) => string[] } = {},
): Settled {
  const out: Settled = { ...view, triggered: [], sba: [], pendingSba: [], unsure: [], lost: [] };
  const batch = (events: TableEvent[], overlayEv: OverlayEvent[], extra: GameEvent[] = []) => {
    const before = out.table;
    let overlay = out.overlay;
    for (const e of overlayEv) overlay = applyOverlay(overlay, e);
    const { table, happened } = applyTableEvents(out.table, events, overlay, overlay.memory);
    overlay = pruneOverlay(overlay, table);
    const arrived = happened.flatMap((e) => (e.kind === 'enters' && e.obj.iid ? [e.obj.iid] : []));
    if (arrived.length) overlay = applyOverlay(overlay, { type: 'entered', iids: arrived, turn: table.turn });
    const d = detectAndRemember({ table, overlay }, [...extra, ...happened], listenersOf(before, behaviourOf), listenersOf(table, behaviourOf));
    out.table = table;
    out.overlay = d.overlay;
    out.triggered.push(...d.triggered);
    out.unsure.push(...d.unsure);
  };

  batch(tableEvents, overlayEvents, options.extraEvents);
  // 704.3: check, perform all at once, repeat until none apply.
  for (let guard = 0; guard < 50; guard++) {
    const proposals = checkCommanderStateBasedActions(out.table, {
      overlay: out.overlay, keywordsOf: options.keywordsOf ?? keywordsOf(out.table, behaviourOf), eliminated: options.eliminated,
      commanderDamage: out.overlay.commanderDamage as never,
    });
    // Losing is a state-based action too (704.5a-c, 704.6c): carried out at once; the table can undo it.
    const automatic = proposals.filter((p) => p.events && !p.optional);
    out.pendingSba = proposals.filter((p) => !automatic.includes(p));
    if (!automatic.length) break;
    out.sba.push(...automatic);
    batch(automatic.flatMap((p) => p.events!), []);
  }
  out.unsure = [...new Set(out.unsure)];
  out.lost = out.table.players.filter((p) => p.lost && !view.table.players[p.seat].lost).map((p) => p.seat);
  // 800.4a: a player who left takes no more part; their triggers don't go on the stack.
  out.triggered = out.triggered.filter((t) => !out.table.players[t.controller]?.lost);
  // 104.2a: one player left means the game is over; nothing more goes on the stack.
  if (out.table.players.filter((p) => !p.lost).length <= 1) out.triggered = [];
  return out;
}
