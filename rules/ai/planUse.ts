/**
 * LABS "Smart AI": what the plan of a deck (plan.ts) says about the play at hand, as numbers the opponent (player.ts)
 * adds to its own judgement: a plan tilts a choice between sound plays, it never makes a senseless one good or
 * rules out what the board asks for. Names only, from public zones and its own hand; pure.
 */
import { normName, type GamePlan, type PlanCombo } from './plan';

/** Where its cards are, by normalised name. `ready`: in hand or in the command zone. */
export interface PlanSight {
  out: ReadonlySet<string>;
  ready: ReadonlySet<string>;
  /** Lands in play, mana it can make now, and the lowest life among the opponents. */
  lands: number;
  mana: number;
  theirLife: number;
}

const has = (s: ReadonlySet<string>, n: string) => s.has(normName(n)) || s.has(normName(n.split(' // ')[0]));

const PAYOFF: Record<string, number> = { win: 16, damage: 7, cards: 9, mana: 8, tokens: 7, board: 7 };
/** What having the whole of a combo is worth (damage that kills them now: a win). */
export function comboWorth(c: PlanCombo, theirLife: number): number {
  return c.damage && c.damage >= theirLife ? 20 : PAYOFF[c.payoff] ?? 7;
}

/** The pieces of a combo still missing: from play (`near` false), or from play, hand and command zone together. */
export function comboMissing(c: PlanCombo, s: PlanSight, near: boolean): string[] {
  const there = (n: string) => has(s.out, n) || (near && has(s.ready, n));
  const out = c.cards.filter((n) => !there(n));
  if (c.oneOf?.length && !c.oneOf.some(there)) out.push(c.oneOf[0]);
  return out;
}

const isPiece = (c: PlanCombo, name: string) => [...c.cards, ...(c.oneOf ?? [])].some((n) => normName(n) === normName(name));
/** Would this card fill a gap (a second outlet beside the first fills none)? */
const fills = (c: PlanCombo, name: string, s: PlanSight, near: boolean) => c.cards.some((n) => normName(n) === normName(name) && !has(s.out, n) && !(near && has(s.ready, n)))
  || ((c.oneOf ?? []).some((n) => normName(n) === normName(name)) && !(c.oneOf ?? []).some((n) => has(s.out, n) || (near && has(s.ready, n))));

/** What putting this card into play now does for the plan's combos: the last piece most, one the hand can finish a part of it. */
export function comboStep(plan: GamePlan, name: string, s: PlanSight): { score: number; why?: string } {
  let best: { score: number; why?: string } = { score: 0 };
  for (const c of plan.combos ?? []) {
    if (!fills(c, name, s, false)) continue;
    const left = comboMissing(c, s, false).filter((n) => normName(n) !== normName(name) && !((c.oneOf ?? []).some((o) => normName(o) === normName(name)) && (c.oneOf ?? []).includes(n)));
    const w = comboWorth(c, s.theirLife);
    const n = c.cards.length + (c.oneOf?.length ? 1 : 0);
    const others = [...c.cards, ...(c.oneOf ?? [])].filter((x) => normName(x) !== normName(name) && has(s.out, x)).slice(0, 2);
    const score = !left.length ? w : left.every((x) => has(s.ready, x) || ((c.oneOf ?? []).includes(x) && c.oneOf!.some((o) => has(s.ready, o)))) ? w * 0.35 : left.length < n - 1 ? 1.5 : 0;
    if (score > best.score) best = { score, why: !left.length ? `the last piece with ${others.join(' and ')}` : `it goes with ${left.join(' and ')}` };
  }
  return best;
}

/** What finding this card (a tutor, a choice among cards) is worth to the plan, beyond the card itself. */
export function findWorth(plan: GamePlan, name: string, s: PlanSight, to: 'hand' | 'battlefield'): number {
  const n = normName(name);
  let w = 0;
  const at = (plan.fetch ?? []).findIndex((x) => normName(x) === n);
  if (at >= 0) w = Math.max(3, 9 - at * 1.5);
  for (const c of plan.combos ?? []) {
    if (!fills(c, name, s, to === 'hand')) continue;
    const left = comboMissing(c, s, to === 'hand').length - 1;
    if (left <= 0) w = Math.max(w, comboWorth(c, s.theirLife) + (to === 'battlefield' ? 4 : 0));
    else if (left === 1 && c.cards.length + (c.oneOf?.length ? 1 : 0) > 2) w = Math.max(w, 5);
  }
  const card = plan.cards.find((x) => normName(x.name) === n);
  return w || (card ? Math.max(0, card.priority - 5) * 0.8 : 0);
}

/** Two or more cards to find at once: those that finish a combo together, the best one; null when none does. */
export function findTogether(plan: GamePlan, names: readonly string[], max: number, s: PlanSight): string[] | null {
  if (max < 2) return null;
  let best: { names: string[]; w: number } | null = null;
  for (const c of plan.combos ?? []) {
    const need = comboMissing(c, s, false);
    if (need.length < 2 || need.length > max || !need.every((n) => names.some((x) => normName(x) === normName(n)))) continue;
    const w = comboWorth(c, s.theirLife);
    if (!best || w > best.w) best = { names: need, w };
  }
  return best?.names ?? null;
}

/**
 * The commander now, or something else first? `taxed`: the extra mana its earlier casts cost; a dear recast isn't
 * the plan's opening any more.
 */
export function commanderTiming(plan: GamePlan, s: PlanSight, taxed: number, cost: number): number {
  if (taxed >= 4) return -taxed;
  const when = plan.commander;
  if (when === 'late') return s.mana - cost >= 2 || s.lands >= 7 ? 0 : -6;
  if (when === 'protected') {
    const shield = plan.cards.some((c) => c.role === 'protection' && (has(s.out, c.name) || has(s.ready, c.name)));
    return shield || s.lands >= 6 ? 3 : 0;
  }
  return when === 'early' ? 4 : 0;
}

/** A named card that hurts this deck (its answers go there first); what it may ignore costs a little. */
export function threatWorth(plan: GamePlan, name: string): number {
  const n = normName(name);
  let w = 0;
  for (const t of plan.threats ?? []) if (t.cards.some((c) => normName(c) === n)) w = Math.max(w, 10);
  return w;
}

/** How the deck's part in the game leans on attacks: the one that must win early presses, the one that wins late doesn't. */
export const roleLean = (plan: GamePlan | null) => (plan?.role === 'beatdown' ? 1.1 : plan?.role === 'control' ? 0.92 : 1);

/** Is this card of mine better dead than alive now (a creature its engine turns into something)? */
export function gladToDie(plan: GamePlan | null, card: { name: string; token: boolean; creature: boolean }, out: ReadonlySet<string>): boolean {
  const d = plan?.deaths;
  if (!d || d.good === 'none' || (d.needs && !has(out, d.needs))) return false;
  if (d.needs && normName(d.needs) === normName(card.name)) return false;
  return d.good === 'listed' ? d.cards.some((n) => normName(n) === normName(card.name)) : card.creature && (d.good === 'any' || !card.token);
}

/** Keep this card over others of its size (a discard): the plan's own cards, and the pieces of a combo under way. */
export function keepLean(plan: GamePlan, name: string, s: PlanSight): number {
  const card = plan.cards.find((x) => normName(x.name) === normName(name));
  const piece = (plan.combos ?? []).some((c) => isPiece(c, name) && comboMissing(c, s, true).length <= 1);
  return (card ? (card.priority - 5) * 0.8 : 0) + (piece ? 5 : 0);
}
