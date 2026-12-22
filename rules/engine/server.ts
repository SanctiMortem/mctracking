/**
 * The rules engine on the table server: the plug `game/engine.ts` calls for a seat's rules
 * action. The server holds every hidden card, so searches, "look at the top N" and scry resolve
 * there; the seat being asked gets to see the cards of its question (a peek), nobody else.
 */
import { defaultRng, type Rng } from '@/game/actions';
import { apply } from '@/game/core';
import { validateByHand } from '@/game/validate';
import type { RulesPlug } from '@/game/engine';
import type { SeatId, TableEvent, TableState } from '@/game/types';
import type { Question } from '../stack/resolve';
import type { TableCatalog } from './catalog';
import { rulesStep, snapshotOf, type RulesAction } from './live';

/** Every action a seat takes for itself (all of `RulesAction` but start and stop): a phone can't send one in another seat's name. */
const SEAT_ACTIONS = new Set(['manual', 'cast', 'activate', 'pass', 'answer', 'advance', 'fix', 'play_land', 'cancel', 'put_ability', 'activate_many', 'resume', 'resolve_all', 'modify', 'turn_face_up', 'unlock', 'hold', 'pass_level', 'exile_top', 'let_play', 'by_hand']);
const HOST_ACTIONS = new Set(['start', 'stop']);

function isAction(a: unknown): a is RulesAction {
  return !!a && typeof a === 'object' && typeof (a as { kind?: unknown }).kind === 'string';
}

/** Cards a question shows (scry, search, look at the top N, choose among your hand). */
function questionCards(q: Question): string[] {
  switch (q.kind) {
    case 'choose_objects': return q.among;
    case 'order_library': return q.cards;
    case 'search': return [...q.among, ...q.unsure];
    case 'dig': return q.cards;
    default: return [];
  }
}

/** `rng`: the dice for who goes first (the server's secure source unless a test gives its own). */
export function rulesPlug(catalog: TableCatalog, rng: Rng = defaultRng): RulesPlug {
  return {
    manualEvents: (a) => (isAction(a) && a.kind === 'manual' && Array.isArray(a.events) ? a.events : []),
    step(state: TableState, a: unknown, seat: SeatId, manual: TableEvent[]) {
      if (!isAction(a)) return { events: [], error: 'Not a rules action' };
      // Only the actions listed above exist for a phone: a kind added to the engine later is refused until it is listed (never run unchecked).
      if (!SEAT_ACTIONS.has(a.kind) && !HOST_ACTIONS.has(a.kind)) return { events: [], error: 'Not a rules action' };
      // A phone acts for its own seat only; start and stop are the host's (seat 0) choice.
      if (SEAT_ACTIONS.has(a.kind) && (a as { seat?: SeatId }).seat !== seat) return { events: [], error: 'That is not your seat' };
      if ((a.kind === 'start' || a.kind === 'stop') && seat !== 0) return { events: [], error: 'Only the table host switches the rules engine' };
      if (a.kind === 'fix' && (a.event as { seat?: SeatId }).seat !== seat) return { events: [], error: 'That is not your seat' };
      // By hand on anyone's public things (another player's permanent, their life…): checked here, one by one, against
      // the table as each leaves it; never anything hidden (game/validate.ts validateByHand). The log says who did it.
      if (a.kind === 'by_hand') {
        const evs = a.events ?? [];
        if (!Array.isArray(evs) || evs.length > 50) return { events: [], error: 'Too much at once' };
        let check = state;
        for (const e of evs) {
          const why = validateByHand(check, e, seat);
          if (why) return { events: [], error: why };
          try { check = apply(check, e); } catch (err) { return { events: [], error: (err as Error).message }; }
        }
      }
      // Moves by hand as the server checked them (its own shuffle order and dice).
      const action: RulesAction = a.kind === 'manual' ? { ...a, events: manual } : a;
      const r = rulesStep(state, action, catalog.behaviourOf, rng);
      if (r.error) return { events: [], error: r.error };
      // The question being asked: its library cards are shown to that seat alone.
      let after = state;
      for (const e of r.events) after = apply(after, e);
      const snap = snapshotOf(after);
      const peeks: Record<number, string[]> = {};
      if (snap?.pending) {
        const q = snap.private[String(snap.pending.seat)]?.question;
        const lib = new Set(after.players[snap.pending.seat]?.zones.library ?? []);
        const ids = q ? questionCards(q).filter((iid) => lib.has(iid)) : [];
        if (ids.length) peeks[snap.pending.seat] = ids;
      }
      return { events: r.events as TableEvent[], ...(Object.keys(peeks).length ? { peeks } : {}) };
    },
  };
}
