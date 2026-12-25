/**
 * What to spend this turn's mana on, and in which order. Pure numbers: the player (rules/ai/player.ts) says what each
 * play costs, is worth and brings (mana, cheaper spells, triggers it has when others follow), this file picks the set
 * of plays worth most together and the order that makes the most of them, looking one turn ahead: what is left in hand
 * is counted with next turn's mana, so a mana rock now is worth the bigger spell it makes possible, and two small spells
 * are weighed against one big one.
 *
 * Mana kept for an instant (a counterspell, a protection spell) is a play like the others: it costs its mana and is worth
 * what it would save; when it is part of the best set, its mana is not spent.
 */

export interface Play {
  id: string;
  cost: number;
  worth: number;
  /** Mana it makes this very turn once it is there (an untapped mana rock). */
  mana?: number;
  /** Mana it adds from next turn on. */
  ramp?: number;
  /** Other plays it makes cheaper, and by how much. */
  cuts?: { ids: string[]; by: number };
  /** What it brings each time one of these comes after it: a land, a creature, any spell. */
  feeds?: { on: 'land' | 'creature' | 'spell'; worth: number; mana: number };
  /** What it brings more for each of these that is there before it ("a token for each Elf you control"). */
  grows?: { ids: string[]; worth: number };
  /** It chooses the card the others draw: before them. */
  leads?: boolean;
  /** It sweeps creatures away, mine too: before any creature is cast. */
  clears?: boolean;
  creature?: boolean;
  spell?: boolean;
  /** Mana to keep, not to spend: the card stays in hand. */
  hold?: boolean;
  /** Held although nothing else is played: the board wins already, and what is held keeps it. */
  firm?: boolean;
  /** Not castable at the moment for want of mana (it may be once the land or a rock is there). */
  short?: boolean;
  /** Counted next turn when it isn't done now (a card in hand; an ability too). */
  later?: boolean;
}

export interface TurnAsk {
  plays: Play[];
  /** Mana it has now, and next turn (what is made this turn not counted). */
  mana: number;
  next: number;
  /** A land about to be played: the mana it gives now (0: it enters tapped). */
  land?: { mana: number; /** How many lands enter in all (two for a fetch land). */ enter?: number } | null;
  /** A spell was cast this turn already: holding the rest isn't an idle turn. */
  busy?: boolean;
}
export interface TurnPlan { order: string[]; hold: string[]; score: number }

/** The most plays weighed (every set of them is tried). */
export const MOST = 9;
/** What is done next turn counts for this much of the same now. */
export const LATER = 0.6;

/** The best worth of these for this much mana. */
function best(plays: Play[], mana: number): number {
  const at = new Array<number>(mana + 1).fill(0);
  for (const p of plays) for (let m = mana; m >= p.cost; m--) at[m] = Math.max(at[m], at[m - p.cost] + p.worth);
  return at[mana];
}

/** Rank in the order of play: mana first, then what makes others cheaper, then what others feed, then the rest by worth. */
const rank = (p: Play) => (p.leads ? -1 : (p.mana ?? 0) >= p.cost && p.mana ? 0 : p.mana ? 1 : p.cuts?.ids.length ? 2 : p.feeds ? 3 : p.hold ? 9 : p.grows ? 6 : 5);

/** With a sweeper among them: what makes mana and stays, the sweeper, then the rest. */
const swept = (xs: Play[]) => { const at = (p: Play) => (p.clears ? 1 : p.mana && !p.creature ? 0 : 2); return [...xs].sort((a, b) => at(a) - at(b)); };

/** The set and the order: every set of plays that can be paid, best first (the caller checks colours). */
export function turnPlans(q: TurnAsk): TurnPlan[] {
  const able = q.plays.filter((p) => !p.hold).sort((a, b) => b.worth - a.worth);
  const holds = q.plays.filter((p) => p.hold).sort((a, b) => b.worth - a.worth).slice(0, 1);
  // Those that do something for the others are never left out for being small.
  const picked = [...able].sort((a, b) => Number(!!(b.mana || b.cuts || b.feeds)) - Number(!!(a.mana || a.cuts || a.feeds)) || Number(!!a.short) - Number(!!b.short) || b.worth - a.worth).slice(0, MOST - holds.length);
  const rest = able.filter((p) => !picked.includes(p) && p.later !== false);
  const plays = [...picked, ...holds].sort((a, b) => rank(a) - rank(b) || b.worth - a.worth);
  const out: TurnPlan[] = [];
  for (let set = 0; set < 1 << plays.length; set++) {
    const chosen = plays.filter((_, i) => set & (1 << i));
    // One order for each set, and a second one where mana makers and what the others feed are both in it (a card for
    // each elf that follows, or the elves' mana first).
    let got = run(chosen.some((p) => p.clears) ? swept(chosen) : chosen, q);
    if (chosen.some((p) => p.feeds && p.feeds.on !== 'land') && chosen.some((p) => p.mana)) {
      const fed = run([...chosen].sort((a, b) => Number(!!b.feeds) - Number(!!a.feeds)), q);
      if (fed && (!got || fed.worth > got.worth)) got = fed;
    }
    if (!got) continue;
    const left = [...plays.filter((p, i) => !(set & (1 << i)) && !p.hold && p.later !== false), ...rest];
    const next = Math.max(0, Math.min(20, q.next + chosen.reduce((n, p) => n + (p.hold ? 0 : p.ramp ?? 0), 0)));
    // (What was made cheaper stays cheaper.)
    const cut = chosen.filter((p) => p.cuts?.ids.length);
    const then = best(cut.length ? left.map((p) => ({ ...p, cost: Math.max(0, p.cost - cut.reduce((n, c) => n + (c.cuts!.ids.includes(p.id) ? c.cuts!.by : 0), 0)) })) : left, next);
    out.push({ order: got.order, hold: chosen.filter((p) => p.hold).map((p) => p.id), score: got.worth + LATER * then });
  }
  return out.sort((a, b) => b.score - a.score || b.order.length - a.order.length);
}

/** A card as part of a kill without combat damage: what it costs this way, the life it takes by itself, and from each creature cast after it. */
export interface Burn { id: string; way: string | null; cost: number; own: number; /** Taken for each creature that enters later, by that creature's power or a fixed number. */ each?: { power: number; flat: number }; creature: boolean; power: number }

/** The fewest of these that take `life` for `mana` (the caller checks the colours), in the order to play them; null: they can't. */
export function burnOut(cards: Burn[], mana: number, life: number, pays: (set: Burn[]) => boolean): Burn[] | null {
  // What makes the others hurt comes first.
  const list = [...cards].sort((a, b) => Number(!!b.each) - Number(!!a.each) || b.own - a.own || a.cost - b.cost).slice(0, 8);
  const sets: { set: Burn[]; cost: number }[] = [];
  for (let m = 1; m < 1 << list.length; m++) {
    const set = list.filter((_, i) => m & (1 << i));
    const cost = set.reduce((n, x) => n + x.cost, 0);
    if (cost > mana || new Set(set.map((x) => x.id)).size < set.length) continue;
    let taken = 0;
    set.forEach((x, i) => { taken += x.own; if (x.creature) for (const y of set.slice(0, i)) if (y.each) taken += y.each.flat + y.each.power * x.power; });
    if (taken >= life) sets.push({ set, cost });
  }
  return sets.sort((a, b) => a.set.length - b.set.length || a.cost - b.cost).find((x) => pays(x.set))?.set ?? null;
}

/**
 * Damage divided among targets: the creatures it kills that are worth most together, at most `most` of them. What is left
 * over is the caller's (a player, when one can be chosen).
 */
export function divided(total: number, most: number, kills: { id: string; need: number; worth: number }[]): { ids: string[]; left: number } {
  const list = kills.filter((k) => k.need <= total).sort((a, b) => b.worth - a.worth).slice(0, 8);
  let best = { ids: [] as string[], left: total, worth: 0 };
  for (let m = 1; m < 1 << list.length; m++) {
    const set = list.filter((_, i) => m & (1 << i));
    const need = set.reduce((n, x) => n + x.need, 0), worth = set.reduce((n, x) => n + x.worth, 0);
    if (set.length <= most && need <= total && (worth > best.worth || (worth === best.worth && total - need > best.left))) best = { ids: set.map((x) => x.id), left: total - need, worth };
  }
  return { ids: best.ids, left: best.left };
}

/** These plays one after the other, the land among them: null when the mana doesn't reach. */
function run(chosen: Play[], q: TurnAsk): { order: string[]; worth: number } | null {
  let mana = q.mana, worth = 0, landed = !q.land;
  const order: string[] = [];
  const out: Play[] = [];
  const land = () => {
    landed = true;
    order.push('land');
    mana += q.land!.mana;
    for (const p of out) if (p.feeds?.on === 'land') { worth += p.feeds.worth * (q.land!.enter ?? 1); mana += p.feeds.mana * (q.land!.enter ?? 1); }
  };
  const idle = !q.busy && q.plays.some((p) => !p.hold && !p.short) && !chosen.some((p) => !p.hold);
  const costOf = (p: Play) => Math.max(0, p.cost - out.reduce((n, c) => n + (c.cuts?.ids.includes(p.id) ? c.cuts.by : 0), 0));
  // Before the land: only what the land feeds (and the rocks that pay for it).
  const first = q.land && chosen.some((p) => p.feeds?.on === 'land') ? chosen.filter((p) => p.feeds?.on === 'land' || (p.mana ?? 0) > 0).sort((a, b) => (b.feeds?.mana ?? 0) - (a.feeds?.mana ?? 0)) : [];
  const waits = chosen.filter((p) => !first.includes(p));
  const play = (p: Play): boolean => {
    const c = costOf(p);
    if (c > mana) return false;
    mana -= c;
    // (Mana held while nothing at all is played: the opponent may never do anything worth it, and the turn is gone.)
    if (p.hold) { worth += p.worth * (idle && !p.firm ? 0.6 : 1); return true; }
    if (p.grows) worth += p.grows.worth * out.filter((o) => p.grows!.ids.includes(o.id)).length;
    for (const o of out) if (o.feeds && ((o.feeds.on === 'creature' && p.creature) || (o.feeds.on === 'spell' && p.spell))) { worth += o.feeds.worth; mana += o.feeds.mana; }
    out.push(p); order.push(p.id);
    mana += p.mana ?? 0;
    worth += p.worth;
    return true;
  };
  for (const p of first) if (p.short || !play(p)) waits.unshift(p);
  if (!landed) land();
  for (const p of waits) if (!play(p)) return null;
  return { order, worth };
}
