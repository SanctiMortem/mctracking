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
import { rulesStep, snapshotOf, type RulesAction, type RulesSnapshot } from './live';
import { ACT_FOR_WAIT_MS, actForAction, actForByHand, actForNote, actForRefusal, goingOnWithout, hostFrom, withoutEndedAbsences } from './actFor';

/** Every action a seat takes for itself (all of `RulesAction` but start and stop): a phone can't send one in another seat's name. */
const SEAT_ACTIONS = new Set(['manual', 'cast', 'activate', 'pass', 'answer', 'advance', 'fix', 'play_land', 'cancel', 'put_ability', 'activate_many', 'resume', 'resolve_all', 'modify', 'turn_face_up', 'unlock', 'hold', 'hold_end', 'ask_setting', 'pass_level', 'exile_top', 'let_play', 'by_hand']);
const HOST_ACTIONS = new Set(['start', 'stop', 'act_for']);

/** What the table knows about who is away (the Durable Object's presence), for `act_for`. */
export interface Presence {
  /** When the seat's phone left (closed or went to the background), in ms; undefined while it is here. */
  awaySince: (seat: SeatId) => number | undefined;
  now?: () => number;
  /** How long a seat must be away first (default ACT_FOR_WAIT_MS). */
  waitMs?: number;
}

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
export function rulesPlug(catalog: TableCatalog, rng: Rng = defaultRng, presence?: Presence): RulesPlug {
  return {
    manualEvents: (a) => (isAction(a) && a.kind === 'manual' && Array.isArray(a.events) ? a.events : []),
    step(state: TableState, a: unknown, seat: SeatId, manual: TableEvent[]) {
      if (!isAction(a)) return { events: [], error: 'Not a rules action' };
      // Only the actions listed above exist for a phone: a kind added to the engine later is refused until it is listed (never run unchecked).
      if (!SEAT_ACTIONS.has(a.kind) && !HOST_ACTIONS.has(a.kind)) return { events: [], error: 'Not a rules action' };
      // A phone acts for its own seat only; start and stop are the host's (seat 0) choice.
      if (SEAT_ACTIONS.has(a.kind) && (a as { seat?: SeatId }).seat !== seat) return { events: [], error: 'That is not your seat' };
      // (…or of the player standing in for a host who has been away a while.)
      const now = presence?.now?.() ?? Date.now();
      const waitMs = presence?.waitMs ?? ACT_FOR_WAIT_MS;
      const from = hostFrom(state, seat, (s) => presence?.awaySince(s), waitMs);
      const host = from !== null && from <= now;
      if ((a.kind === 'start' || a.kind === 'stop') && !host) return { events: [], error: 'Only the table host switches the rules engine' };
      // The host moves the game on for a seat that has been away a while (rules/engine/actFor.ts): checked here, then run in that seat's name.
      let note: string | null = null;
      let forSeat: SeatId | null = null;
      let act: RulesAction = a;
      // Whoever came back since the host passed for them: their hold stops the game again, from this very action.
      let before = withoutEndedAbsences(state, (s) => presence?.awaySince(s));
      if (a.kind === 'act_for') {
        if ((a as { seat?: SeatId }).seat !== seat) return { events: [], error: 'That is not your seat' };
        const who = (a as { for?: unknown }).for;
        if (typeof who !== 'number' || !Number.isInteger(who)) return { events: [], error: 'Act for which player?' };
        const why = actForRefusal(state, seat, who, presence?.awaySince(who), now, waitMs, host);
        if (why) return { events: [], error: why };
        const byHand = actForByHand(state, who);
        if (byHand) return { events: byHand };
        const snap0 = snapshotOf(state);
        const inner = actForAction(snap0, who);
        if ('error' in inner) return { events: [], error: inner.error };
        forSeat = who;
        act = inner.action;
        if (inner.what === 'pass') before = goingOnWithout(before, who, presence?.awaySince(who) ?? 0);
        const held = snapshotOf(before);
        note = actForNote(state, seat, who, inner.what, snap0?.pending?.text, [...(held?.holds ?? []), ...(held?.holdAll ?? []), ...(held?.holdCould ?? []), ...Object.keys(held?.holdEnd ?? {}).map(Number)].includes(who));
      }
      if (act.kind === 'fix' && (act.event as { seat?: SeatId }).seat !== seat) return { events: [], error: 'That is not your seat' };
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
      const action: RulesAction = act.kind === 'manual' ? { ...act, events: manual } : act;
      const r = rulesStep(before, action, catalog.behaviourOf, rng);
      if (r.error) return { events: [], error: r.error };
      // Acting for an away seat: said in the engine's notes on the last snapshot, for every phone.
      if (note && forSeat !== null) {
        const k = r.events.map((e) => e.type).lastIndexOf('rules');
        const end = r.events[k] as Extract<TableEvent, { type: 'rules' }> | undefined;
        if (end?.state) {
          const st = end.state as unknown as RulesSnapshot;
          r.events[k] = { ...end, state: { ...st, notes: [...(st.notes ?? []), note], recent: [...(st.recent ?? []), note] } as unknown as typeof end.state };
        }
      }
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
