/**
 * The loop between "something happened" and "players get priority again":
 *
 *   apply the events (table + rules overlay)
 *   → state-based actions, repeated until none apply (704.3)
 *   → every ability that triggered along the way, ready for the stack (603.3)
 *
 * Leaves-the-battlefield triggers look back (603.10a): each batch of events is
 * checked against the permanents just before that batch, so creatures dying
 * to state-based actions see each other die.
 */
import { apply } from '@/game/core';
import type { SeatId, TableEvent, TableState } from '@/game/types';
import type { CardBehaviour } from '../behaviour/types';
import { checkCommanderStateBasedActions, type SbaProposal } from '../sba/commander';
import { applyOverlay, currentPT, pruneOverlay, type OverlayEvent, type RulesOverlay } from '../state/overlay';
import { detectTriggers, permanentsOf, type GameEvent, type Triggered } from '../stack/triggers';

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
}

/** Apply table events one at a time and report enters/dies (dies uses the card as it last was). */
export function applyTableEvents(table: TableState, events: TableEvent[]): { table: TableState; happened: GameEvent[] } {
  const happened: GameEvent[] = [];
  let t = table;
  for (const e of events) {
    const before = t;
    t = apply(t, e);
    const was = new Set(before.players.flatMap((p) => p.zones.battlefield));
    const now = new Set(t.players.flatMap((p) => p.zones.battlefield));
    for (const iid of now) {
      if (was.has(iid)) continue;
      const c = t.cards[iid];
      happened.push({ kind: 'enters', iid, controller: c.controller, typeLine: t.defs[c.defId]?.typeLine ?? '', isToken: c.isToken });
    }
    for (const iid of was) {
      if (now.has(iid)) continue;
      const c = before.cards[iid];
      const typeLine = before.defs[c.defId]?.typeLine ?? '';
      const toGraveyard = e.type === 'move' && e.to === 'graveyard';
      if (toGraveyard && /\bcreature\b/i.test(typeLine.split(' — ')[0])) {
        happened.push({ kind: 'dies', iid, controller: c.controller, typeLine, isToken: c.isToken });
      }
    }
  }
  return { table: t, happened };
}

/**
 * Apply what a resolution (or a cost, or a player's action) produced, then
 * settle the game: SBAs until none apply, collecting triggers throughout.
 */
export function settle(
  view: EngineView, tableEvents: TableEvent[], overlayEvents: OverlayEvent[], behaviourOf: BehaviourOf,
  options: { eliminated?: SeatId[] } = {},
): Settled {
  const out: Settled = { ...view, triggered: [], sba: [], pendingSba: [], unsure: [] };
  const power = (t: TableState, o: RulesOverlay) => (iid: string) => {
    const c = t.cards[iid];
    return c ? currentPT(c, t.defs[c.defId], o)?.power : undefined;
  };
  const batch = (events: TableEvent[], overlayEv: OverlayEvent[]) => {
    const before = out.table;
    const { table, happened } = applyTableEvents(out.table, events);
    let overlay = out.overlay;
    for (const e of overlayEv) overlay = applyOverlay(overlay, e);
    overlay = pruneOverlay(overlay, table);
    const d = detectTriggers(happened, permanentsOf(before, behaviourOf), permanentsOf(table, behaviourOf), power(table, overlay));
    out.table = table;
    out.overlay = overlay;
    out.triggered.push(...d.triggered);
    out.unsure.push(...d.unsure);
  };

  batch(tableEvents, overlayEvents);
  // 704.3: check, perform all at once, repeat until none apply.
  for (let guard = 0; guard < 50; guard++) {
    const proposals = checkCommanderStateBasedActions(out.table, {
      overlay: out.overlay, keywordsOf: keywordsOf(out.table, behaviourOf), eliminated: options.eliminated,
    });
    const automatic = proposals.filter((p) => p.events && !p.optional && p.kind !== 'player_loses');
    out.pendingSba = proposals.filter((p) => !automatic.includes(p));
    if (!automatic.length) break;
    out.sba.push(...automatic);
    batch(automatic.flatMap((p) => p.events!), []);
  }
  out.unsure = [...new Set(out.unsure)];
  return out;
}
