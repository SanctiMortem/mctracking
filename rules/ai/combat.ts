/**
 * The computer's combat arithmetic: what an attack brings once the other side has blocked as well as it can,
 * what the swing back then does, and which blocks to make. Pure numbers: the board is read into `Fighter`s
 * by the player (rules/ai/player.ts, from its seat's view and the engine's own characteristics), nothing
 * here knows cards, zones or the engine, so many attacks are weighed in a few milliseconds.
 *
 * One scale for everything (the player's `value`): a creature is worth its mana value plus power and
 * toughness, a card about 3, and life by `lifeWorth`: a point matters little at 40 (0.4) and a lot at 5 (1.8).
 * Combat splits up by attacker (each block stands alone, 509.1, 510.1), so a block's outcome is worked out
 * once per pair and the best blocks are found greedily, then checked against dying.
 */

export interface Fighter {
  id: string;
  /** Combat damage it deals (its toughness when it "assigns damage equal to its toughness"), and what it takes to kill it now. */
  p: number;
  t: number;
  /** What losing it costs its controller. */
  value: number;
  first?: boolean;
  double?: boolean;
  trample?: boolean;
  deathtouch?: boolean;
  lifelink?: boolean;
  menace?: boolean;
  indestructible?: boolean;
  vigilance?: boolean;
  /** Its damage to a player is poison, not life (702.90b). */
  infect?: boolean;
  /** Poison counters it gives besides (toxic, triggers). */
  poison?: number;
  /** Commander damage it has already dealt to the defending player (903.10a); undefined: not a commander. */
  cmd?: number;
  /** What its controller gains when it attacks, when it connects with a player, and when it dies (all on the same scale). */
  onAttack?: number;
  onHit?: number;
  onDeath?: number;
  /** It goes away at end of turn anyway (blitz, dash, a token to sacrifice): it can't block next turn, and dying costs little. */
  fleeting?: boolean;
  /** What one land drop of its controller's adds to it ("whenever a land enters, +1/+1 counter"): counted in its swing back. */
  grow?: number;
  /** A rule keeps it from attacking me in its controller's turn: it blocks, but there is no swing back from it. */
  grounded?: boolean;
}

export interface Player { life: number; poison?: number }

/** What a life total is worth: each point is worth more the fewer there are (about 0.3 at 40, 0.5 at 20, 1 at 8, 2 at 2). */
export function lifeWorth(life: number): number {
  return life <= 0 ? -LETHAL : 18 * Math.log(1 + life / 5);
}
export const LETHAL = 1000;

export type CanBlock = (blocker: Fighter, attacker: Fighter) => boolean;

/** What happens between one attacker and what blocks it. */
export interface Exchange { through: number; attackerDies: boolean; blockersDie: Fighter[]; dealt: number; back: number }

/** The same pairs come up in every attack weighed: each is worked out once per fighter. */
const alone1 = new WeakMap<Fighter, Exchange>();
const pairs1 = new WeakMap<Fighter, Map<Fighter, Exchange>>();

/** One attacker against its blockers (none: it connects), first strike and regular damage (510.4). */
export function exchange(a: Fighter, bs: Fighter[]): Exchange {
  if (bs.length > 1) return fight(a, bs);
  if (!bs.length) { let x = alone1.get(a); if (!x) alone1.set(a, (x = fight(a, bs))); return x; }
  let mine = pairs1.get(a);
  if (!mine) pairs1.set(a, (mine = new Map()));
  let x = mine.get(bs[0]);
  if (!x) mine.set(bs[0], (x = fight(a, bs)));
  return x;
}

function fight(a: Fighter, bs: Fighter[]): Exchange {
  if (!bs.length) { const n = Math.max(0, a.p) * (a.double ? 2 : 1); return { through: n, attackerDies: false, blockersDie: [], dealt: n, back: 0 }; }
  const left = bs.map((b) => b.t);
  const dead = bs.map(() => false);
  let aLeft = a.t, aDead = false, through = 0, dealt = 0, back = 0;
  const strike = (attackerHits: boolean, who: (b: Fighter) => boolean) => {
    const hits = bs.map((b, i) => (!dead[i] && who(b) ? Math.max(0, b.p) : 0));
    const deadly = bs.some((b, i) => hits[i] > 0 && !!b.deathtouch);
    if (attackerHits && !aDead) {
      // The attacker kills what it can, the most valuable first; the rest tramples over or goes on the last blocker (510.1c).
      let n = Math.max(0, a.p);
      const order = bs.map((_, i) => i).filter((i) => !dead[i]).sort((x, y) => bs[y].value - bs[x].value);
      const wouldTake = (i: number) => (a.deathtouch ? 1 : Math.max(1, left[i]));
      for (const i of order) {
        const need = wouldTake(i);
        if (n < need) { if (!a.trample) { left[i] -= n; dealt += n; n = 0; } continue; }
        n -= need; dealt += need; left[i] = 0;
        if (!bs[i].indestructible) dead[i] = true;
      }
      if (n > 0) { dealt += n; if (a.trample) through += n; }
    }
    const sum = hits.reduce((x, y) => x + y, 0);
    back += sum;
    aLeft -= sum;
    if (!a.indestructible && (aLeft <= 0 || deadly)) aDead = true;
  };
  const early = a.first || a.double || bs.some((b) => b.first || b.double);
  if (early) strike(!!(a.first || a.double), (b) => !!(b.first || b.double));
  strike(!a.first || !!a.double, (b) => !b.first || !!b.double);
  return { through, attackerDies: aDead, blockersDie: bs.filter((_, i) => dead[i]), dealt, back };
}

export interface Dials {
  /** How much the attacker's side cares about the damage it deals (1: as life; above 1: it is the beatdown). */
  press: number;
}

/** What one attacker with these blockers brings the attacking side, with a point of the defender's life at `price`. */
function gainOf(a: Fighter, bs: Fighter[], x: Exchange, price: number, atkPrice: number, venom: number): number {
  let n = 0;
  if (x.attackerDies) n -= (a.fleeting ? 0.3 : 1) * a.value - (a.onDeath ?? 0);
  for (const b of x.blockersDie) n += b.value - (b.onDeath ?? 0);
  if (x.through > 0) n += (a.infect ? 0 : x.through * price) + (a.onHit ?? 0) + poisonFrom(a, x) * venom;
  if (a.lifelink) n += x.dealt * atkPrice;
  for (const b of bs) if (b.lifelink) n -= Math.max(0, b.p) * price;
  return n;
}
/** What one more poison counter is worth against a player who has `n`: little at first, more than a card near ten (704.5c). */
const poisonPrice = (n: number) => 0.8 + 0.55 * n;
const poisonFrom = (a: Fighter, x: Exchange) => (x.through > 0 ? (a.infect ? x.through : 0) + (a.poison ?? 0) * (a.double ? 2 : 1) : 0);

export interface Result {
  /** Attacker id → blocker ids. */
  blocks: Map<string, string[]>;
  dmg: number;
  poison: number;
  /** The defender is dead after this combat. */
  lethal: boolean;
  deadAttackers: Fighter[];
  deadBlockers: Fighter[];
  /** What it brought the attacking side in all (lethal: LETHAL). */
  score: number;
}

/**
 * The defender's best blocks against this attack, and what then happens: each block that is good for it (most
 * first), two blockers on one attacker when only together they kill it, and, when it would die, whatever saves it
 * at the least cost. `must`: blockers that aren't free to choose are the caller's to leave out.
 */
export function bestBlocks(attackers: Fighter[], blockers: Fighter[], defender: Player, attacker: Player, canBlock: CanBlock, dials: Dials = { press: 1 }): Result {
  // A point of the defender's life at the total it would fall to if nothing were blocked (never less than now).
  const all = attackers.reduce((n, a) => n + (a.infect ? 0 : Math.max(0, a.p) * (a.double ? 2 : 1)), 0);
  const floor = Math.max(1, defender.life - all);
  const price = (all > 0 ? (lifeWorth(defender.life) - lifeWorth(floor)) / Math.max(1, defender.life - floor) : 0.3) * dials.press;
  const atkPrice = 18 / (5 + Math.max(1, attacker.life));
  const venom = poisonPrice(defender.poison ?? 0);
  const open = attackers.map((a) => gainOf(a, [], exchange(a, []), price, atkPrice, venom));
  const on: Fighter[][] = attackers.map(() => []);
  const free = new Set(blockers);
  const now = attackers.map((_, i) => open[i]);
  type Option = { i: number; bs: Fighter[]; save: number; x: Exchange; gain: number };
  const options: Option[] = [];
  const able = attackers.map((a) => blockers.filter((b) => canBlock(b, a)));
  const add = (i: number, bs: Fighter[]) => {
    const a = attackers[i], x = exchange(a, bs), gain = gainOf(a, bs, x, price, atkPrice, venom);
    // A blocker thrown in front of something it can't kill holds it off once, and the attacker is back next turn: while
    // there is life to spare that is worth half.
    const chump = !x.attackerDies && x.blockersDie.length > 0 && !x.blockersDie.some((b) => b.fleeting);
    const kept = chump ? Math.max(0, open[i] - gainOf(a, [], { ...x, blockersDie: [] }, price, atkPrice, venom)) : 0;
    options.push({ i, bs, x, gain, save: open[i] - gain - (floor > 10 ? 0.5 : 0.25) * kept });
  };
  attackers.forEach((a, i) => {
    if (!a.menace) for (const b of able[i]) add(i, [b]);
    // Pairs: against menace, or when no single blocker kills it (the few best for the job are enough to look at).
    const few = able[i].length < 2 || (!a.menace && (a.indestructible || able[i].some((b) => exchange(a, [b]).attackerDies))) ? [] : [...able[i]].sort((x, y) => y.p - x.p || x.value - y.value).slice(0, 4);
    if (few.length >= 2) for (let j = 0; j < few.length; j++) for (let k = j + 1; k < few.length; k++) add(i, [few[j], few[k]]);
  });
  options.sort((x, y) => y.save - x.save || x.bs.length - y.bs.length || val(x.bs) - val(y.bs));
  const put = (o: Option) => { on[o.i] = o.bs; now[o.i] = o.gain; for (const b of o.bs) free.delete(b); };
  for (const o of options) {
    if (o.save <= 0.01) break;
    if (on[o.i].length || o.bs.some((b) => !free.has(b))) continue;
    put(o);
  }
  // Dying: more blocks, the most damage kept off for the least given up, and swaps to a block that keeps off more.
  const taken = () => tally(attackers, on);
  let t = taken();
  for (let n = 0; n < attackers.length + blockers.length && deadly(t, defender); n++) {
    // Trample goes through one blocker's toughness at a time: one more on the same attacker counts too.
    attackers.forEach((a, i) => { if (a.trample && on[i].length) for (const b of able[i]) if (free.has(b) && !options.some((o) => o.i === i && o.bs.length === on[i].length + 1 && o.bs.includes(b) && on[i].every((c) => o.bs.includes(c)))) add(i, [...on[i], b]); });
    let best: { o: Option; rate: number; frees: Fighter[] } | null = null;
    for (const o of options) {
      if (o.bs.some((b) => !free.has(b) && !on[o.i].includes(b))) continue;
      const before = on[o.i];
      if (before.length === o.bs.length && before.every((b) => o.bs.includes(b))) continue;
      const was = exchange(attackers[o.i], before);
      const a = attackers[o.i];
      const kept = (was.through - o.x.through) + (a.cmd !== undefined && a.cmd + was.through >= 21 && a.cmd + o.x.through < 21 ? 100 : 0) + (poisonFrom(a, was) - poisonFrom(a, o.x)) * 3;
      if (kept <= 0) continue;
      const rate = kept / (1 + Math.max(0, o.gain - now[o.i] + kept * price));
      if (!best || rate > best.rate) best = { o, rate, frees: before };
    }
    if (!best) break;
    for (const b of best.frees) free.add(b);
    put(best.o);
    t = taken();
  }
  // Still dying: from the start again, one blocker each (two for menace) on what kills most, those with the fewest
  // attackers they can block first. (The steps above never take a pair apart.)
  if (deadly(t, defender) && blockers.length) {
    attackers.forEach((_, i) => { on[i] = []; });
    const left = new Set(blockers);
    const choice = new Map(blockers.map((b) => [b, able.filter((x) => x.includes(b)).length]));
    const hurts = attackers.map((a, i) => { const x = exchange(a, []); return { i, n: x.through * (a.infect ? 0 : 1) + (a.cmd !== undefined && a.cmd + x.through >= 21 ? 100 : 0) + poisonFrom(a, x) * 3 }; }).sort((x, y) => y.n - x.n);
    for (const { i, n } of hurts) {
      const need = attackers[i].menace ? 2 : 1;
      const who = able[i].filter((b) => left.has(b)).sort((x, y) => (attackers[i].trample ? y.t - x.t : 0) || choice.get(x)! - choice.get(y)! || x.value - y.value).slice(0, need);
      if (n <= 0 || who.length < need) continue;
      on[i] = who;
      for (const b of who) left.delete(b);
      if (!deadly(taken(), defender)) break;
    }
    t = taken();
  }
  const lethal = deadly(t, defender);
  // (Nothing saves it: they stay in front of what hits hardest. Nothing is lost by it, and the count above may be too high.)
  const xs = attackers.map((a, i) => exchange(a, on[i]));
  // Life at its real worth for the damage that did get through (the price above was a guess).
  const material = attackers.reduce((n, a, i) => n + gainOf(a, on[i], xs[i], 0, atkPrice, venom), 0);
  const life = (lifeWorth(defender.life) - lifeWorth(Math.max(0.5, defender.life - t.dmg))) * dials.press;
  return {
    blocks: new Map(attackers.flatMap((a, i) => (on[i].length ? [[a.id, on[i].map((b) => b.id)] as [string, string[]]] : []))),
    dmg: t.dmg, poison: t.poison, lethal,
    deadAttackers: attackers.filter((_, i) => xs[i].attackerDies),
    deadBlockers: xs.flatMap((x) => x.blockersDie),
    score: lethal ? LETHAL : material + life + attackers.reduce((n, a) => n + (a.onAttack ?? 0), 0),
  };
}
const val = (bs: Fighter[]) => bs.reduce((n, b) => n + b.value, 0);

function tally(attackers: Fighter[], on: Fighter[][]) {
  let dmg = 0, poison = 0, cmd = false;
  attackers.forEach((a, i) => {
    const x = exchange(a, on[i]);
    if (!a.infect) dmg += x.through;
    poison += poisonFrom(a, x);
    if (a.cmd !== undefined && x.through > 0 && a.cmd + x.through >= 21) cmd = true;
  });
  return { dmg, poison, cmd };
}
const deadly = (t: { dmg: number; poison: number; cmd: boolean }, p: Player) => t.dmg >= p.life || t.cmd || (t.poison > 0 && (p.poison ?? 0) + t.poison >= 10);

export interface AttackAsk {
  /** My creatures that may attack, and those that may not but can block next turn. */
  ready: Fighter[];
  home: Fighter[];
  /** Theirs: able to block now, and tapped or otherwise out of this combat (they all swing back). */
  blockers: Fighter[];
  others: Fighter[];
  me: Player;
  them: Player;
  canBlock: CanBlock;
  dials: Dials;
  /** Damage they may add to the swing back that isn't on the table yet (haste, burn): kept in hand as a margin. */
  unseen?: number;
  /** The attackers as they fight once their attack triggers have resolved ("creatures you control get +X/+X and gain trample"); absent: as they are. */
  swell?: (who: Fighter[]) => Fighter[];
  /** Does this attack bring another combat after this one (Aurelia, Karlach)? */
  again?: (who: Fighter[]) => boolean;
  /** Attackers that must attack if able (goad). */
  forced?: Set<string>;
  /**
   * More than one opponent: the others, each with what it can swing with in its own turn (`others` above are then only the
   * defender's). They come one after the other, not together, and each may go for somebody else: `share` is how likely it
   * is that a player's attack comes my way (`backShare`: the defender's own).
   */
  foes?: { swing: Fighter[]; who: Player; share: number; unseen: number }[];
  backShare?: number;
  /** Only whether it kills is asked: what comes back isn't weighed. */
  killOnly?: boolean;
}

export interface AttackPlan { attack: Fighter[]; score: number; result: Result; /** What attacking with nobody comes to. */ idle: number; /** Their best swing back at what stays: its damage, and whether it kills. */ back: { dmg: number; lethal: boolean }; weighed: { who: Fighter[]; score: number; /** Without the swing back. */ gross: number }[] }

/** Attacks weighed at most in one decision: wide boards settle on the best found so far. */
const MOST = 90;
const kind = (f: Fighter) => [f.p, f.t, f.value, f.first, f.double, f.trample, f.deathtouch, f.lifelink, f.menace, f.indestructible, f.vigilance, f.infect, f.poison, f.cmd, f.onAttack, f.onHit, f.onDeath, f.fleeting].join();

/**
 * The attack worth most: what it brings through their best blocks, less what their swing back then costs. Looked for
 * from several starts (nobody, everybody, those whose attack is good on its own), one creature in or out at a time.
 */
export function bestAttack(q: AttackAsk): AttackPlan {
  const forced = q.ready.filter((f) => q.forced?.has(f.id));
  const seen = new Map<string, { score: number; result: Result; back: { dmg: number; lethal: boolean } }>();
  const weigh = (who: Fighter[]) => {
    const key = who.map((f) => f.id).sort().join('|');
    let hit = seen.get(key);
    if (!hit) seen.set(key, (hit = attackScore(q, who)));
    return hit;
  };
  const alone = q.ready.filter((f) => forced.includes(f) || bestBlocks([f], q.blockers, q.them, q.me, q.canBlock, q.dials).score > 0);
  let best = forced, top = weigh(forced);
  for (const start of [alone, q.ready]) {
    let who = [...start];
    let now = weigh(who);
    if (now.score >= LETHAL / 2) { best = who; top = now; break; }
    for (let n = 0; n < 2 * q.ready.length && seen.size < MOST; n++) {
      const tried = new Set<string>();
      let step: { who: Fighter[]; at: ReturnType<typeof weigh> } | null = null;
      for (const f of q.ready) {
        if (forced.includes(f)) continue;
        // Copies of a creature are one choice.
        const like = `${who.includes(f)}|${kind(f)}`;
        if (tried.has(like)) continue;
        tried.add(like);
        const next = who.includes(f) ? who.filter((x) => x !== f) : [...who, f];
        const at = weigh(next);
        if (at.score > (step?.at.score ?? now.score) + 0.01) step = { who: next, at };
      }
      if (!step) break;
      who = step.who; now = step.at;
    }
    if (now.score > top.score + 0.01) { best = who; top = now; }
  }
  const byId = new Map(q.ready.map((f) => [f.id, f]));
  const weighed = [...seen].map(([k, v]) => ({ who: k ? k.split('|').map((i) => byId.get(i)!) : [], score: v.score, gross: v.result.score })).sort((a, b) => b.score - a.score).slice(0, 5);
  return { attack: best, score: top.score, idle: weigh([]).score, result: top.result, back: top.back, weighed };
}

function attackScore(q: AttackAsk, who: Fighter[]) {
  const hits = who.length && q.swell ? q.swell(who) : who;
  let result = who.length ? bestBlocks(hits, q.blockers, q.them, q.me, q.canBlock, q.dials) : { blocks: new Map(), dmg: 0, poison: 0, lethal: false, deadAttackers: [], deadBlockers: [], score: 0 } as Result;
  // Another combat: those left attack again into what is left to block.
  if (who.length && !result.lethal && q.again?.(who)) {
    const gone = new Set([...result.deadAttackers, ...result.deadBlockers].map((x) => x.id));
    const second = bestBlocks(hits.filter((x) => !gone.has(x.id)).map((x) => ({ ...x, onAttack: 0, ...(x.cmd !== undefined && !result.blocks.has(x.id) ? { cmd: x.cmd + x.p } : {}) })), q.blockers.filter((x) => !gone.has(x.id)), { life: q.them.life - result.dmg, poison: (q.them.poison ?? 0) + result.poison }, q.me, q.canBlock, q.dials);
    result = { ...second, dmg: result.dmg + second.dmg, poison: result.poison + second.poison, deadAttackers: [...result.deadAttackers, ...second.deadAttackers], deadBlockers: [...result.deadBlockers, ...second.deadBlockers], score: second.lethal ? LETHAL : result.score + second.score };
  }
  if (result.lethal && !q.foes?.length) return { score: LETHAL, result, back: { dmg: 0, lethal: false } };
  if (q.killOnly && !result.lethal) return { score: result.score, result, back: { dmg: 0, lethal: false } };
  const dead = new Set([...result.deadAttackers, ...result.deadBlockers].map((f) => f.id));
  const stay = [...q.home, ...q.ready.filter((f) => !who.includes(f) || f.vigilance)].filter((f) => !dead.has(f.id) && !f.fleeting);
  if (q.foes?.length) return severalScore(q, result, stay);
  const swing = [...q.blockers, ...q.others].filter((f) => !dead.has(f.id) && !f.fleeting && !f.grounded && f.p + (f.grow ?? 0) > 0).map(grown);
  let back = swingBack(swing, stay, q.me, q.them, q.canBlock, q.unseen ?? 0);
  // They need not block: a creature their block would lose is worth more alive when the swing back then kills.
  if (!back.lethal && result.deadBlockers.length && hits.reduce((n, f) => n + f.p * (f.double ? 2 : 1), 0) < q.them.life) {
    const all = [...q.blockers, ...q.others].filter((f) => !f.fleeting && !f.grounded && f.p + (f.grow ?? 0) > 0).map(grown);
    const home = [...q.home, ...q.ready.filter((f) => !who.includes(f) || f.vigilance)].filter((f) => !f.fleeting);
    const open = swingBack(all, home, q.me, q.them, q.canBlock, q.unseen ?? 0);
    if (open.lethal) back = open;
  }
  // Their swing is not certain, and it opens them to my next one: less so the more life there is to spare. (Damage
  // nobody can block is not left at home for a swing that takes less than half my life.)
  return { score: result.score - back.cost * (back.lethal ? 1 : fear(back.dmg, q.me.life)), result, back: { dmg: back.dmg, lethal: back.lethal } };
}

const grown = (f: Fighter): Fighter => (f.grow ? { ...f, p: f.p + f.grow, t: f.t + f.grow } : f);
/** How much of their swing back's cost counts: a fifth while it takes less than half the life, more and more from there. */
const fear = (dmg: number, life: number) => Math.max(0.2, Math.min(0.7, 0.2 + 1.6 * (dmg / Math.max(1, life) - 0.5)));

/** A player out of the game is worth this much while others go on (attacked by somebody else no more, one hand and board fewer). */
export const KNOCKOUT = 60;
/** The same with several opponents: each has a turn of its own before mine, and may attack somebody else in it. */
function severalScore(q: AttackAsk, result: Result, stay: Fighter[]) {
  const dead = new Set([...result.deadAttackers, ...result.deadBlockers].map((f) => f.id));
  const own = result.lethal ? [] : [...q.blockers, ...q.others].filter((f) => !dead.has(f.id) && !f.fleeting && !f.grounded && f.p + (f.grow ?? 0) > 0).map(grown);
  const turns = [{ swing: own, who: q.them, share: q.backShare ?? 1, unseen: result.lethal ? 0 : q.unseen ?? 0 }, ...q.foes!];
  let cost = 0, dmg = 0, all = 0, sum = 0, lethal = false;
  for (const x of turns) {
    if (!x.swing.length) continue;
    const back = swingBack(x.swing, stay, q.me, x.who, q.canBlock, x.unseen);
    cost += back.cost * (back.lethal ? 1 : fear(back.dmg, q.me.life)) * x.share;
    dmg = Math.max(dmg, back.dmg); all += back.dmg * x.share; sum += back.dmg; lethal ||= back.lethal;
  }
  // (Hurt by one after the other, it is dead as well.)
  if (!lethal && sum >= q.me.life) cost += all >= q.me.life ? 25 : 12;
  return { score: (result.lethal ? KNOCKOUT : result.score) - cost, result, back: { dmg, lethal } };
}

/** Their best attack at `me` with these blockers: all of it when it kills, else those that are good for them; what it costs me. */
export function swingBack(swing: Fighter[], stay: Fighter[], me: Player, them: Player, canBlock: CanBlock, unseen = 0): { dmg: number; lethal: boolean; cost: number } {
  const target = { ...me, life: Math.max(0.5, me.life - unseen) };
  const full = bestBlocks(swing, stay, target, them, canBlock);
  if (full.lethal) return { dmg: full.dmg + unseen, lethal: true, cost: LETHAL * 0.6 };
  const mood = new Map<string, boolean>();
  let who = swing.filter((f) => { const k = kind(f); let ok = mood.get(k); if (ok === undefined) mood.set(k, (ok = bestBlocks([f], stay, target, them, canBlock).score > 0)); return ok; });
  let at = who.length ? bestBlocks(who, stay, target, them, canBlock) : null;
  if (full.score > (at?.score ?? 0)) { who = swing; at = full; }
  return { dmg: at?.dmg ?? 0, lethal: false, cost: Math.max(0, at?.score ?? 0) };
}
