/**
 * Cards in your hand a "can't cast" rule stops right now (101.2), each with why: Reflector Mage's
 * "can't cast spells with the same name", "can't cast noncreature spells", "your opponents can't cast
 * spells during your turn", a legendary sorcery with no legendary creature or planeswalker (205.4e).
 * The hand draws them dimmed and says why when one is lifted; the player badge keeps the rule too.
 * Timing (sorcery speed, priority) is not a restriction here: it changes every step and is said on
 * the Cast button. Pure; worked out once per table state.
 */
import type { SeatId, TableState } from '@/game';
import { isModalDfc, spellPart } from '@/rules/engine/halves';
import { castVerdict } from '@/rules/engine/restrictions';

import type { PtEngine } from './pt';

const cache = new WeakMap<object, WeakMap<object, Map<SeatId, Map<string, string>>>>();

/** A card whose front face is a land is played, not cast (305.1, 712.8a). */
function isLandCard(state: TableState, iid: string): boolean {
  const c = state.cards[iid];
  const d = c ? state.defs[c.copyOf ?? c.defId] : undefined;
  const front = d?.faces?.[0]?.typeLine ?? d?.typeLine ?? '';
  return /\bLand\b/.test(front.split(' — ')[0]) && !/\b(Instant|Sorcery|Creature|Artifact|Enchantment|Planeswalker|Battle)\b/.test(front.split(' — ')[0]);
}

/** iid → why it can't be cast now, for the cards in `seat`'s hand. Empty without the rules engine. */
export function castBarred(state: TableState, seat: SeatId, engine?: PtEngine): Map<string, string> {
  const out = new Map<string, string>();
  if (!engine || !state.players[seat]) return out;
  const byOverlay = cache.get(state) ?? new WeakMap<object, Map<SeatId, Map<string, string>>>();
  cache.set(state, byOverlay);
  const bySeat = byOverlay.get(engine.overlay) ?? new Map<SeatId, Map<string, string>>();
  byOverlay.set(engine.overlay, bySeat);
  const hit = bySeat.get(seat);
  if (hit) return hit;
  const view = { table: state, overlay: engine.overlay };
  for (const iid of state.players[seat].zones.hand) {
    if (isLandCard(state, iid)) continue;
    try {
      // (709.3b, 712.8c: a card with a half or a back face that may still be cast isn't barred.)
      const c = state.cards[iid], def = state.defs[c.copyOf ?? c.defId];
      const parts = [spellPart(def, { half: 0 }), spellPart(def, { half: 1 }), ...(def && isModalDfc(def) && !/\bLand\b/.test(def.faces?.[1]?.typeLine ?? '') ? [spellPart(def, { back: true })] : [])].filter((p) => p !== undefined);
      const whys = [undefined, ...parts].map((p) => castVerdict(view, engine.behaviourOf, seat, iid, 'hand', p).refuse);
      const why = whys.every(Boolean) ? whys[0] : undefined;
      if (why) out.set(iid, why);
    } catch { /* an old save or a card the engine can't read: never dimmed for it */ }
  }
  bySeat.set(seat, out);
  return out;
}
