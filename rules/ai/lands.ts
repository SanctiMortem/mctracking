/**
 * What a land costs to put in play and what it is good for, read from its record: lands that make their controller
 * give up or return others as they enter, lands better kept in hand for their other use, and which land to play now
 * by what it lets the hand cast this turn and the next. Pure; the opponent (player.ts) supplies what it can reach.
 */
import type { Ability, Condition, Effect, ObjectSpec } from '@/rules/behaviour/types';

/** What a land takes from its controller as it enters. */
export interface EntersPrice {
  /** Lands it makes them sacrifice. */
  gives: number;
  /** A land goes back to hand (a turn's drop spent again), and which it may be. */
  returns: ObjectSpec | null;
  /** …and without one it is sacrificed itself. */
  orDies: boolean;
}

export function entersPrice(abilities: readonly Ability[]): EntersPrice {
  const out: EntersPrice = { gives: 0, returns: null, orDies: false };
  const landish = (w: ObjectSpec | undefined) => !!w && (!!w.types?.includes('land') || (w.subtypes ?? []).some((s) => /^(plains|island|swamp|mountain|forest)$/i.test(s)));
  for (const a of abilities) {
    if (a.kind !== 'triggered' || a.event.on !== 'enters' || a.event.what.quantifier !== 'this') continue;
    for (const e of a.effects as Effect[]) {
      if (e.kind === 'sacrifice' && landish(e.what)) out.gives += typeof e.what.count === 'number' ? e.what.count : 1;
      else if (e.kind === 'bounce' && e.what.controller === 'you' && landish(e.what)) out.returns = e.what;
      else if (e.kind === 'unless_pays' && e.effects.some((x) => x.kind === 'sacrifice' && x.what.quantifier === 'this')) {
        const back = e.costs.find((c) => c.kind === 'return_to_hand') as { what?: ObjectSpec } | undefined;
        const fed = e.costs.find((c) => c.kind === 'sacrifice') as { what?: ObjectSpec } | undefined;
        if (back?.what && landish(back.what)) { out.returns = back.what; out.orDies = true; }
        else if (fed?.what && landish(fed.what)) { out.gives += typeof fed.what.count === 'number' ? fed.what.count : 1; out.orDies = true; }
      }
    }
  }
  return out;
}

/** The other lands it needs in play to be more than a loss: the ones it takes, and enough left to go on with. */
export const landsNeeded = (p: EntersPrice) => (p.gives ? p.gives + 2 : p.returns ? 1 : 0);

/** Its use from the hand (channel, a discard for an effect; not plain cycling): worth more than one more land late. */
export function handUse(abilities: readonly Ability[]): boolean {
  return abilities.some((a) => a.kind === 'activated' && a.zone === 'hand' && !a.keyword && a.costs.some((c) => c.kind === 'discard'));
}

/** It enters tapped on this board: null when the "unless" can't be told. */
export function entersTapped(abilities: readonly Ability[], holds: (c: Condition) => boolean | null, canPay: (costs: readonly { kind: string; what?: ObjectSpec; amount?: unknown }[]) => boolean): boolean {
  for (const a of abilities) {
    if (a.kind !== 'replacement' || a.effect.kind !== 'enters_tapped') continue;
    const e = a.effect as { what?: ObjectSpec; unless?: Condition; unlessPays?: { kind: string; what?: ObjectSpec; amount?: unknown }[] };
    if (e.what && e.what.quantifier !== 'this') continue;
    if (e.unless) { if (holds(e.unless) !== true) return true; continue; }
    if (e.unlessPays?.length) { if (!canPay(e.unlessPays)) return true; continue; }
    return true;
  }
  return false;
}

/** The land that puts its controller's commander from the command zone into their hand (its cost: itself), by index; -1. */
export function commanderToHand(abilities: readonly Ability[]): number {
  return abilities.findIndex((a) => a.kind === 'activated' && (a.zone ?? 'battlefield') === 'battlefield' && a.costs.every((c) => c.kind === 'tap' || (c.kind === 'sacrifice' && c.what.quantifier === 'this'))
    && a.effects.some((e) => e.kind === 'move' && (e as { from?: string }).from === 'command' && (e as { to?: string }).to === 'hand'));
}

export interface LandChoice {
  tapped: boolean;
  /** The dearest spell it lets its controller cast this turn beyond what they can already. */
  now: number;
  /** The dearest spell castable next turn, with the best of the other lands played then. */
  next: number;
  /** Colours it adds, mana, more uses (player.ts `landWorth`). */
  worth: number;
  price: EntersPrice;
  /** Kept for its use from the hand while another land will do. */
  keep: boolean;
}

/**
 * How good this land is to play now. Mana this turn first; then the turn after (a tapped land now is an untapped one
 * then, so one with nothing to cast this turn goes first on its own); then what it is worth for the rest of the game.
 */
export function landScore(x: LandChoice): number {
  return x.now * 5 + x.next * 2.5 + x.worth * 0.25 + (x.tapped ? 0.5 : 0) - x.price.gives * 2 - (x.price.returns ? 0.5 : 0) - (x.keep ? 8 : 0);
}
