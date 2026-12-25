/**
 * What a boost for the turn does ("gets +2/+0", "can't be blocked", "creatures you control have base power and toughness
 * X/X"): read from the effects, put on a creature as the computer reads it, and the difference it makes in a combat whose
 * blocks are known. Pure; the player (rules/ai/player.ts) decides when to pay for one.
 */
import type { Effect, ObjectSpec } from '@/rules/behaviour/types';
import type { CharsOf } from '@/rules/engine/characteristics';
import { exchange, lifeWorth, LETHAL, type Fighter } from './combat';
import { amountNow, type UsefulCtx } from './useful';

export interface Boost {
  what: ObjectSpec;
  p: number;
  t: number;
  /** Base power and toughness become this. */
  set?: number;
  kws: string[];
  /** It becomes every creature type. */
  every?: boolean;
}

/** The boost these effects are, all of them; null when they do anything else, or nothing for the turn. */
export function boostOf(effects: Effect[], cx: UsefulCtx): Boost | null {
  let out: Boost | null = null;
  const on = (what: ObjectSpec) => { out ??= { what, p: 0, t: 0, kws: [] }; return out; };
  for (const e of effects) {
    if (e.kind === 'pump' && e.duration === 'end_of_turn') {
      const p = amountNow(e.power, cx), t = amountNow(e.toughness, cx);
      if (p === null || t === null || p < 0 || t < 0) return null;
      const b = on(e.what); b.p += p; b.t += t;
    } else if (e.kind === 'grant' && e.duration === 'end_of_turn' && e.keywords.length && !e.removeAll && !e.remove?.length) on(e.what).kws.push(...e.keywords.map((k) => k.toLowerCase()));
    else if (e.kind === 'rule' && e.duration === 'end_of_turn') {
      const r = e.rule as { kind: string; what?: ObjectSpec; action?: string; by?: unknown; power?: unknown; toughness?: unknown; subtypes?: unknown };
      if (!r.what) return null;
      if (r.kind === 'cant' && r.action === 'be_blocked') on(r.what).kws.push('unblockable');
      else if (r.kind === 'set_pt' && typeof r.power === 'number' && r.power === r.toughness) on(r.what).set = r.power;
      else if (r.kind === 'add_types') on(r.what).every = r.subtypes === 'every_creature_type';
      else return null;
    } else return null;
  }
  return out;
}

/** The table's characteristics with the boost on these creatures. */
export function boosted(chars: CharsOf, b: Boost, who: Set<string>, printed: (iid: string) => { p: number; t: number }): CharsOf {
  const seen = new Map<string, ReturnType<CharsOf>>();
  return (i) => {
    if (!who.has(i)) return chars(i);
    let c = seen.get(i);
    if (c === undefined) {
      const now = chars(i);
      const base = printed(i);
      const more = b.set === undefined || !now ? { p: b.p, t: b.t } : { p: b.set - base.p + b.p, t: b.set - base.t + b.t };
      c = now ? { ...now, power: (now.power ?? 0) + more.p, toughness: (now.toughness ?? 0) + more.t, keywords: [...now.keywords, ...b.kws] } : now;
      seen.set(i, c);
    }
    return c;
  };
}

/** What a combat with its blocks declared brings the attacking side (LETHAL: it kills). */
export function knownCombat(fights: { a: Fighter; bs: Fighter[]; blocked: boolean }[], them: { life: number; poison?: number }): number {
  let dmg = 0, poison = 0, n = 0;
  for (const { a, bs, blocked } of fights) {
    // (Blocked, and its blockers are gone: it deals nothing without trample, 509.1h.)
    const x = blocked && !bs.length && !a.trample ? null : exchange(a, bs);
    if (!x) continue;
    if (x.attackerDies) n -= a.value - (a.onDeath ?? 0);
    for (const b of x.blockersDie) n += b.value - (b.onDeath ?? 0);
    if (a.infect) poison += x.through; else dmg += x.through;
    if (x.through > 0) { n += a.onHit ?? 0; poison += a.poison ?? 0; if (a.cmd !== undefined && a.cmd + x.through >= 21) return LETHAL; }
  }
  if (dmg >= them.life || (poison > 0 && (them.poison ?? 0) + poison >= 10)) return LETHAL;
  return n + lifeWorth(them.life) - lifeWorth(them.life - dmg) + poison;
}
