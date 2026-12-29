/**
 * What pays for one spell or ability, kept while it is being paid (601.2b, 601.2g-h): every payment applies to one part
 * of the cost only (118.10), and all of it has to be there (118.3). The engine settles a cost piece by piece (its mana
 * sources are named first, a kicker's sacrifice and the additional costs are chosen before anything moves), so the table
 * alone doesn't show what is spoken for already: this does. One per spell or ability; a mana ability activated to pay for
 * it shares it (rules/engine/live.ts `withLedger`).
 */
import type { SeatId, TableEvent, TableState } from '@/game/types';
import type { Cost } from '../behaviour/types';

export class PayLedger {
  /** Permanents given up for their mana (a Treasure): gone before the other costs are paid. */
  private readonly spent = new Set<string>();
  /** Permanents tapped for mana or for a part of the cost. They can still be given up for another part. */
  private readonly tapped = new Set<string>();
  /** Cards and permanents chosen to be sacrificed, discarded, exiled or returned. They can still be tapped for another part first. */
  private readonly given = new Set<string>();
  /** The life events promised and not taken off the life total yet. */
  private readonly life = new Set<TableEvent>();
  /** Costs of the same spell chosen but not paid yet: what pays the one being paid must leave enough for them. */
  later: Cost[] = [];

  /** A mana source named for the payment: what its own ability taps or gives up. */
  source(iid: string, costs: readonly Cost[]) {
    if (costs.some((c) => c.kind === 'tap')) this.tapped.add(iid);
    if (givesItselfUp(costs)) this.spent.add(iid);
  }
  /** These events will pay for a part of it. */
  take(events: readonly TableEvent[]) {
    for (const e of events) {
      if (e.type === 'tap' && e.tapped) e.iids.forEach((x) => this.tapped.add(x));
      if (e.type === 'move' && e.to !== 'battlefield') e.iids.forEach((x) => this.given.add(x));
      if (e.type === 'life' && e.delta < 0) this.life.add(e);
    }
  }
  /** These events have happened: the life they took is off the life total now. */
  settled(events: readonly TableEvent[]) { if (this.life.size) events.forEach((e) => this.life.delete(e)); }
  /** Is it given up for its mana (a Treasure)? */
  isSpent(iid: string): boolean { return this.spent.has(iid); }
  /** Can this still be tapped for a part of the cost, or given up (sacrificed, discarded, exiled, returned) for one? */
  free(iid: string, how: 'tap' | 'give'): boolean {
    return !this.spent.has(iid) && !(how === 'tap' ? this.tapped : this.given).has(iid);
  }
  /** Life promised to other parts of the cost (119.4: all of it together must be there). */
  get lifeDue(): number { let n = 0; this.life.forEach((e) => { if (e.type === 'life') n -= e.delta; }); return n; }
  /** What can't make mana for it any more: tapped for another part, or to be given up when that is also what its mana costs. */
  notForMana(givesItself: (iid: string) => boolean): string[] { return [...this.tapped, ...this.spent, ...[...this.given].filter(givesItself)]; }
  copy(): PayLedger {
    const c = new PayLedger();
    this.spent.forEach((x) => c.spent.add(x)); this.tapped.forEach((x) => c.tapped.add(x)); this.given.forEach((x) => c.given.add(x));
    this.life.forEach((e) => c.life.add(e)); c.later = this.later;
    return c;
  }
}

/** A cost that gives up the permanent itself ("sacrifice this", "exile this"). */
export const givesItselfUp = (costs: readonly Cost[]): boolean => costs.some((c) => (c.kind === 'sacrifice' || c.kind === 'exile') && c.what.quantifier === 'this');

/** Costs may be paid in any order (601.2h): what is both tapped and given up is tapped first. */
export function tapsFirst(events: TableEvent[]): TableEvent[] {
  const gone = new Set<string>();
  const late = events.some((e) => { if (e.type === 'move') e.iids.forEach((x) => gone.add(x)); return e.type === 'tap' && e.iids.some((x) => gone.has(x)); });
  return late ? [...events.filter((e) => e.type === 'tap'), ...events.filter((e) => e.type !== 'tap')] : events;
}

/**
 * The permanents a player controls (109.4, 110.2), asked of each card: a table saved before
 * 2026-12-29 kept a card somebody took in its owner's list.
 * Never read `players[seat].zones.battlefield` for "you control".
 */
export const controlledBy = (table: TableState, seat: SeatId): string[] => table.players.flatMap((p) => p.zones.battlefield).filter((x) => table.cards[x]?.controller === seat);
