/**
 * What a recorded game exercises: the cards that were really played and the mechanics that really ran (an effect
 * counts when something with it was on the stack, a static ability, a keyword or a replacement when its permanent was
 * on the battlefield), against everything the app's decks hold.
 */
import type { TableState } from '@/game/types';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { snapshotOf } from '@/rules/engine/live';
import type { BehaviourOf } from '@/rules/engine/run';
import { defIdOf } from '@/rules/engine/objects';

/** Every `kind` in a piece of a record, with the name of the part it is. */
function kinds(x: unknown, as: string, out: Set<string>): void {
  if (Array.isArray(x)) { for (const y of x) kinds(y, as, out); return; }
  if (typeof x !== 'object' || x === null) return;
  const o = x as Record<string, unknown>;
  if (typeof o.kind === 'string') out.add(`${as} ${o.kind}`);
  for (const [k, v] of Object.entries(o)) if (typeof v === 'object') kinds(v, k === 'condition' || k === 'if' ? 'condition' : k === 'costs' ? 'cost' : as, out);
}
type Ability = CardBehaviour['faces'][number]['abilities'][number];

/** What an ability adds just by being on the battlefield. */
function standing(a: Ability, out: Set<string>): void {
  if (a.kind === 'keyword') out.add(`keyword ${a.name.toLowerCase()}`);
  if (a.kind === 'static') { out.add(`static ${a.effect.kind}`); if (a.condition) kinds(a.condition, 'condition', out); }
  if (a.kind === 'replacement') out.add(`replacement ${a.effect.kind}`);
}
/** … and when it is used. */
function used(a: Ability, out: Set<string>): void {
  if (a.kind === 'triggered') { out.add(`trigger ${a.event.on}`); if (a.condition) kinds(a.condition, 'condition', out); kinds(a.effects, 'effect', out); }
  if (a.kind === 'activated') { kinds(a.costs, 'cost', out); kinds(a.effects, 'effect', out); }
  if (a.kind === 'spell') { kinds(a.effects, 'effect', out); kinds(a.additionalCosts ?? [], 'cost', out); }
}

/** Everything these records could show. */
export function possible(list: (CardBehaviour | null)[]): Set<string> {
  const out = new Set<string>();
  for (const b of list) for (const f of b?.faces ?? []) for (const a of f.abilities) { standing(a, out); used(a, out); }
  return out;
}

export class Coverage {
  readonly mechanics = new Set<string>();
  readonly cards = new Set<string>();
  private seenItems = new Set<string>();
  private seenField = new Set<string>();
  constructor(private behaviourOf: BehaviourOf) {}
  /** After each step. */
  see(t: TableState, action?: { kind: string } | null): void {
    if (action) this.mechanics.add(`action ${action.kind}`);
    const s = snapshotOf(t);
    const q = s?.pending ? (s.private?.[String(s.pending.seat)] as { question?: { kind: string } } | undefined)?.question : undefined;
    if (q) this.mechanics.add(`question ${q.kind}`);
    for (const i of [...(s?.stack.items ?? []), ...(s?.stack.history ?? []).map((h) => h.item)]) {
      if (this.seenItems.has(i.id)) continue;
      this.seenItems.add(i.id);
      this.mechanics.add(`stack ${i.kind}`);
      kinds(i.effects, 'effect', this.mechanics);
      const card = i.source.iid ? t.cards[i.source.iid] : undefined;
      const a = card && i.ability ? this.behaviourOf(defIdOf(card))?.faces[i.ability.face]?.abilities[i.ability.index] : undefined;
      if (a) used(a, this.mechanics);
      if (card && i.kind === 'spell') this.cards.add(defIdOf(card));
    }
    for (const p of t.players) for (const iid of p.zones.battlefield) {
      const c = t.cards[iid];
      const key = `${defIdOf(c)}|${c.faceIndex}|${c.faceDown}`;
      if (this.seenField.has(key) || c.faceDown) continue;
      this.seenField.add(key);
      if (!c.isToken) this.cards.add(defIdOf(c));
      for (const a of this.behaviourOf(defIdOf(c))?.faces[c.faceIndex]?.abilities ?? []) standing(a, this.mechanics);
    }
  }
}
