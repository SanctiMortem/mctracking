/**
 * What the rules ask of every choice made while something resolves, kept in one place: who chooses first (101.4), what
 * the ones after them know of it (101.4b), and taking counters of any kind from one or several permanents (122.1, 122.5).
 * Pure: the resolver (resolve.ts) and the payment of costs (engine/live.ts) hand in how to ask.
 */
import type { SeatId } from '@/game/types';
import type { ObjectSpec } from '../behaviour/types';
import { askKey, word, type AskData } from './ask';
import type { Answer, Question } from './resolve';

/** 101.4: the order players choose in: the active player, then the others in turn order; the goldfish (seat -1) last. */
export const turnRank = (active: SeatId | undefined, players: number) => (s: SeatId): number =>
  (s < 0 || active === undefined || !(active >= 0) ? players : (s - active + players) % players);

/** Things done for several objects, one after another: those of the player who chooses first come first (608.2f); one player's own keep their order. */
export function inTurnOrder(ids: string[], seatOf: (id: string) => SeatId | undefined, rank: (s: SeatId) => number): string[] {
  const at = new Map(ids.map((x) => { const s = seatOf(x); return [x, s === undefined ? Infinity : rank(s)]; }));
  return new Set(at.values()).size < 2 ? ids : ids.map((x, k) => ({ x, k })).sort((a, b) => (at.get(a.x)! === at.get(b.x)! ? a.k - b.k : at.get(a.x)! - at.get(b.x)!)).map((o) => o.x);
}

/** One choice made so far: which instruction asked for it (never the sentence shown: a number in it may be each player's own). */
export interface Told {
  by: object | null; pass: number; seat: SeatId; kind: Question['kind'];
  /** What the question was; undefined when there was only one possible answer, so nothing was asked. */
  key?: string; words?: string;
  yes?: boolean; chose?: string[];
}

/** An answer as the players after this one may know it (101.4b); null when it is secret or about hidden cards (101.4a). */
export function saidOf(q: Question, a: Answer, open: (id: string) => boolean, nameOf: (id: string) => string): { yes: boolean } | { chose: string[] } | null {
  if (q.quiet || ('secret' in q && q.secret)) return null;
  switch (q.kind) {
    case 'may': return typeof a === 'boolean' ? { yes: a } : null;
    case 'choose_objects': return Array.isArray(a) && q.among.every(open) ? { chose: a.map((x) => nameOf(String(x))).filter(Boolean) } : null;
    case 'choose_option': {
      const said = Array.isArray(a) ? String(a[0] ?? '') : q.options[Number(a)];
      return said ? { chose: [said] } : null;
    }
    case 'choose_modes': return Array.isArray(a) ? { chose: a.map((k) => q.options[Number(k)]).filter(Boolean) } : null;
    case 'number': return typeof a === 'number' ? { chose: [String(a)] } : null;
    default: return null;
  }
}

/** What the players who answered the same instruction before this one chose, for the question put to them now (101.4b). */
export function othersSaid(told: Told[], q: Question, now: { by: object | null; pass: number; words: string }, seatName: (s: SeatId) => string): NonNullable<AskData['others']> {
  return told.flatMap((t, k): NonNullable<AskData['others']> => {
    if (t.seat === q.seat || t.kind !== q.kind || t.pass !== now.pass) return [];
    const same = t.words === now.words || (t.by === now.by && (t.key === undefined && t.words === undefined || (t.key !== undefined && t.key === q.ask?.key) || q.kind === 'pay'));
    if (!same) return [];
    const who = seatName(t.seat);
    // How it was paid ("sacrifice a permanent", then which) was chosen right after.
    const how = t.kind === 'pay' && t.yes ? told.slice(k + 1).filter((x) => x.seat === t.seat && x.by === t.by && x.pass === t.pass).flatMap((x) => x.chose ?? []) : [];
    return [how.length ? { who, chose: how } : t.yes !== undefined ? { who, yes: t.yes } : { who, chose: t.chose ?? [] }];
  });
}

/** "Remove three counters from among permanents you control": all of them together, not one of them. */
export const isPooled = (from: ObjectSpec): boolean => from.quantifier === 'each' || from.quantifier === 'another_each';
/** 118.3: the permanents N counters could come from: each of them with enough by itself, or (pooled) every one with any when they have enough together. */
export function enoughOf(ids: string[], n: number, pooled: boolean, has: (iid: string) => number): string[] {
  if (!pooled) return ids.filter((x) => has(x) >= n);
  return ids.reduce((t, x) => t + has(x), 0) >= n ? ids.filter((x) => n <= 0 || has(x) > 0) : [];
}
/** The counters on one permanent that may be taken. */
export interface CounterHolder { iid: string; name: string; counters: Record<string, number> }

/**
 * 122.1, 118.3: take `n` counters of any kind from these permanents (all of them together): which kinds, and from which,
 * is the player's choice. Fewer than `n` there: all of them. Only one way to do it: not asked. `ask` puts one question
 * and gives its answer; undefined: it couldn't be asked, and nothing is taken (undefined).
 */
export function pickCounters(
  from: CounterHolder[], n: number, o: { seat: SeatId; who: string; src: string; verb: 'remove' | 'move' }, ask: (q: Question) => Answer | undefined,
): { iid: string; kind: string; n: number }[] | undefined {
  const pools = from.flatMap((h) => Object.entries(h.counters).filter(([, k]) => k > 0).map(([kind, have]) => ({ iid: h.iid, name: h.name, kind, have })));
  const all = pools.reduce((t, p) => t + p.have, 0);
  if (n <= 0 || !pools.length) return [];
  if (all <= n) return pools.map((p) => ({ iid: p.iid, kind: p.kind, n: p.have }));
  if (pools.length === 1) return [{ iid: pools[0].iid, kind: pools[0].kind, n }];
  const several = new Set(pools.map((p) => p.iid)).size > 1;
  if (n === 1) {
    const a = ask({
      kind: 'choose_option', seat: o.seat, options: pools.map((p) => (several ? `${p.kind} (${p.name})` : p.kind)),
      text: `${o.who}: ${o.src} — ${o.verb} which counter${several ? '' : ` from ${pools[0].name}`}?`,
      ask: several ? askKey(`${o.verb}WhichCounter`, undefined, { src: o.src }) : askKey(o.verb === 'move' ? 'moveCounterFrom' : 'counterFrom', { card: pools[0].name }, { src: o.src }),
    });
    if (a === undefined) return undefined;
    const p = pools[Number(a)] ?? pools[0];
    return [{ iid: p.iid, kind: p.kind, n: 1 }];
  }
  const out: { iid: string; kind: string; n: number }[] = [];
  let left = n, after = all;
  for (const p of pools) {
    after -= p.have;
    const most = Math.min(p.have, left), least = Math.max(0, left - after);
    let take = most;
    if (least < most) {
      const a = ask({
        kind: 'number', seat: o.seat, max: most, ...(least ? { min: least } : {}),
        text: `${o.who}: ${o.src} — ${o.verb} how many ${p.kind} counters from ${p.name}? (it has ${p.have}; ${left} still to ${o.verb}${least ? `, at least ${least} here` : ''})`,
        ask: askKey(`${o.verb}HowManyOf${least ? 'AtLeast' : ''}`, { counter: p.kind, card: p.name || word('it'), x: p.have, left, ...(least ? { min: least } : {}) }, { src: o.src }),
      });
      if (typeof a !== 'number') return undefined;
      take = Math.max(least, Math.min(most, Math.floor(a)));
    }
    if (take) out.push({ iid: p.iid, kind: p.kind, n: take });
    left -= take;
  }
  return out;
}
