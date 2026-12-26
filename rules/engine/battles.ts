/**
 * Battles (310). The rules a battle has by itself, not printed on the card:
 *
 *   - it enters with its defense in defense counters (310.4b), and damage takes them off (310.6);
 *   - as a Siege enters, its controller chooses the opponent who protects it (310.12a). Remembered in
 *     `CardInstance.chosen.protector`; everyone but the protector may attack it, its own controller too (310.9b);
 *   - "When the last defense counter is removed from this permanent, exile it, then you may cast it transformed without
 *     paying its mana cost" (310.12b).
 *
 * In combat a battle is attacked through the same field as a planeswalker (`planeswalker`), its protector being the
 * defending player (508.5).
 */
import { GOLDFISH } from '../state/overlay';
import type { CardDef, SeatId, TableState } from '@/game/types';
import type { Ability, CardBehaviour } from '../behaviour/types';

const front = (typeLine: string | null | undefined) => (typeLine ?? '').split(' — ')[0];
export const isBattle = (typeLine: string | null | undefined): boolean => /\bbattle\b/i.test(front(typeLine));
export const isSiege = (typeLine: string | null | undefined): boolean => isBattle(typeLine) && /\bsiege\b/i.test((typeLine ?? '').split(' — ')[1] ?? '');

/** Who may protect a battle: an opponent of a Siege's controller (310.12a); only its controller for one with no battle type (310.9a). */
export function protectorsFor(table: TableState, controller: SeatId, typeLine: string): SeatId[] {
  if (!isSiege(typeLine)) return table.players[controller]?.lost ? [] : [controller];
  if (table.players.length === 1) return [GOLDFISH];
  const n = table.players.length;
  return Array.from({ length: n - 1 }, (_, k) => (controller + 1 + k) % n).filter((s) => !table.players[s].lost);
}

/** The player whose permanent this counts as when it is attacked: a battle's protector (508.5), otherwise who controls it. */
export function attackedSeat(table: TableState, iid: string, typeLine?: string | null): SeatId | undefined {
  const c = table.cards[iid];
  if (!c) return undefined;
  const d = table.defs[c.copyOf ?? c.defId];
  if (!isBattle(typeLine ?? d?.faces?.[c.faceIndex]?.typeLine ?? d?.typeLine)) return c.controller;
  return c.chosen?.protector === undefined ? undefined : Number(c.chosen.protector);
}

/** A battle's own rules as abilities of the face that is one. Its defense is in the card's record (`defense`). */
export function withBattleRules(b: CardBehaviour, def: CardDef): CardBehaviour {
  if (!/\bBattle\b/i.test(def.typeLine ?? '') && !def.faces?.some((f) => isBattle(f.typeLine))) return b;
  const faces = b.faces.map((f, i) => {
    const typeLine = def.faces?.[i]?.typeLine ?? (i === 0 ? (def.typeLine ?? '').split(' // ')[0] : '');
    if (!isSiege(typeLine)) return f;
    const defeated: Ability = {
      kind: 'triggered', event: { on: 'last_counter_removed', counter: 'defense', what: { quantifier: 'this' } },
      effects: [{ kind: 'exile', what: { quantifier: 'this' } }, { kind: 'cast_free', who: 'you', what: { quantifier: 'this', zone: 'exile' }, optional: true, transformed: true }],
    };
    return { ...f, abilities: [...f.abilities, defeated] };
  });
  return { ...b, faces } as CardBehaviour;
}
