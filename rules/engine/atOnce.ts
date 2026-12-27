/**
 * 610.3: "exile … until this leaves the battlefield". The return is a second one-shot effect right after the event, no trigger:
 * the cards still held come back at once, all together (610.3d), under their owners' control (610.3c). In the middle of a
 * resolution too: its next instruction already finds them there (608.2c). Both `run.ts` and `rules/stack/resolve.ts` ask here.
 */
import { publicName } from '@/game/faceDown';
import type { TableEvent, TableState, ZoneId } from '@/game/types';
import type { RulesOverlay } from '../state/overlay';
import type { GameEvent } from '../stack/triggers';
import { cardFront } from './halves';

type Delayed = NonNullable<RulesOverlay['delayed']>[number];

/** Those whose permanent left in what happened. */
export const returnsNow = (delayed: RulesOverlay['delayed'], happened: readonly GameEvent[]): Delayed[] =>
  (delayed ?? []).filter((dl) => dl.atOnce && happened.some((e) => e.kind === 'leaves' && e.obj.iid && e.obj.iid === dl.source));

/** What comes back, as table events, and what is said of a card that can't. */
export function cameBack(dl: Delayed, t: TableState): { events: TableEvent[]; notes: string[] } {
  const back = dl.effects[0], events: TableEvent[] = [], notes: string[] = [];
  const to = back?.kind === 'move' && typeof back.to === 'string' && back.to !== 'library_top' && back.to !== 'library_bottom' ? back.to : 'battlefield';
  for (const iid of dl.objects) {
    if (!t.cards[iid] || !t.players.some((p) => p.zones.exile.includes(iid))) continue;
    const no = to === 'battlefield' ? cantEnter(t, iid) : null;
    if (no) notes.push(no);
    else events.push({ type: 'move', seat: t.cards[iid].owner, iids: [iid], to: to as ZoneId, ...(to === 'battlefield' ? { put: true } : {}) });
  }
  return { events, notes };
}

/** 304.4, 307.4: an instant or sorcery card (one that was face down on the battlefield, say) can't come back onto the battlefield: the note saying it stays in exile, or null. */
export function cantEnter(t: TableState, iid: string): string | null {
  const c = t.cards[iid];
  const front = c.isToken || c.copyOf ? '' : cardFront(t.defs[c.defId]).typeLine.split(' — ')[0];
  return /\b(Instant|Sorcery)\b/.test(front) ? `${publicName(t, iid, 'That card')} is ${/Instant/.test(front) ? 'an instant' : 'a sorcery'} card: it can't be put onto the battlefield and stays in exile (400.4a)` : null;
}
