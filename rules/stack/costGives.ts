/**
 * What an optional cost buys ("kick it?", "bargain it?"), for the question that asks for it as the spell is cast
 * (601.2b): the parts of the card that look at whether it was paid.
 */
import type { Ability, Condition, Effect } from '../behaviour/types';

export type PaidFor = 'kicked' | 'bargained' | 'gift_promised';

/** Told as effects, which every phone has words for. `once`: how often it was paid doesn't matter to them. */
export function boughtWith(abilities: readonly Ability[] | undefined, by: PaidFor): Effect[] {
  const marks = [`"kind":"${by}"`, ...(by === 'kicked' ? ['"ref":"times_kicked"'] : [])];
  const about = (x: unknown) => { const s = JSON.stringify(x) ?? ''; return marks.some((m) => s.includes(m)); };
  const ifPaid = (c: Condition | undefined) => typeof c === 'object' && 'kind' in c && c.kind === by;
  const isNot = (c: Condition | undefined) => typeof c === 'object' && 'kind' in c && c.kind === 'not' && ifPaid(c.of);
  // Only the part that depends on it: "if it was kicked, …" of a longer text. (What it does otherwise is said first, by the card itself.)
  const inside = (list: readonly Effect[]): Effect[] => list.flatMap((e): Effect[] => {
    if (!about(e)) return [];
    if (e.kind === 'if' && ifPaid(e.condition)) return e.then;
    if (e.kind === 'if' && isNot(e.condition)) return e.else ?? [];
    if (e.kind === 'may') return inside(e.effects).length ? inside(e.effects) : [e];
    return [e];
  });
  return (abilities ?? []).flatMap((a): Effect[] => {
    if (!about(a)) return [];
    if (a.kind === 'spell') return inside(a.effects);
    if (a.kind === 'triggered') { const does = ifPaid(a.condition) ? a.effects : inside(a.effects); return does.length ? [{ kind: 'delayed', event: a.event, effects: does } as unknown as Effect] : []; }
    if (a.kind === 'replacement' && a.effect.kind === 'enters_with_counters') return [{ kind: 'add_counters', what: { quantifier: 'that' }, counter: a.effect.counter, amount: a.effect.amount } as Effect];
    if (a.kind === 'static') return [{ kind: 'rule', rule: a.effect, duration: 'permanent' } as Effect];
    return [];
  });
}
