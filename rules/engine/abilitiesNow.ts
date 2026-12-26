/**
 * The abilities an object has now (613.1): the one answer to "what does this permanent say", for every reader.
 *
 *   abilitiesNow   a permanent's abilities: of the card it copies and the face that is up, with what it was given (by
 *                  another permanent, an effect, a counter, a copy's "except it has …", a basic land type) and without
 *                  what it lost; none of its card's while it is face down (708.2); none of a locked door (709.5), of a
 *                  Class level it hasn't reached (716.2a) or of the side that wasn't chosen as it entered
 *   recordNow      the same as a record, with every ability at its number (lost ones are blanks), for a menu row, an
 *                  activation or a trigger that names an ability by its place; off the battlefield, the card's own record
 *   spellAbilities the abilities of the half or face a spell on the stack was cast as (709.3b, 712.8c, 715.3b)
 *
 * Static abilities are asked of `liveStatics` and replacement effects of `liveReplacements` (rules/engine/statics.ts),
 * which take what is given and lost into account too. Any other read of a card's record in rules/engine and rules/stack
 * stands in rules/scripts/invariants/printedReads.allow.json with the reason why the printed card is right there.
 */
import type { CardInstance, TableState } from '@/game/types';
import type { Ability, CardBehaviour } from '../behaviour/types';
import { castPart } from './halves';
import { giftsNow, withAllGranted } from './keywordAbilities';
import { defIdOf } from './objects';
import type { BehaviourOf, EngineView } from './run';
import { switchedOn } from './statics';
import { oncePerMoment } from './viewCache';

export interface AbilityNow {
  ability: Ability;
  face: number;
  /** Its number in `recordNow`: what an activation or a trigger names it by. */
  index: number;
}

const field = oncePerMoment((view, behaviourOf) => {
  const gifts = giftsNow(view, behaviourOf);
  const on = new Set(view.table.players.flatMap((p) => p.zones.battlefield));
  const records = new Map<string, CardBehaviour | null>();
  const lists = new Map<string, readonly AbilityNow[]>();
  const record = (iid: string): CardBehaviour | null => {
    let r = records.get(iid);
    if (r !== undefined) return r;
    const c = view.table.cards[iid];
    const own = c ? behaviourOf(defIdOf(c)) : null;
    // (Most permanents were given nothing and lost nothing: the card's own record is the answer. A land may have been given a type.)
    r = c && on.has(iid) && (c.faceDown || gifts.changed(iid) || gifts.land(iid)) ? withAllGranted(view, behaviourOf, iid, own) : own;
    records.set(iid, r);
    return r;
  };
  const list = (iid: string): readonly AbilityNow[] => {
    let l = lists.get(iid);
    if (l) return l;
    const c = view.table.cards[iid], b = c && on.has(iid) ? record(iid) : null;
    const face = b?.faces[c.faceIndex] ? c.faceIndex : 0;
    l = (b?.faces[face]?.abilities ?? []).flatMap((ability, index) => (switchedOn(ability, c) ? [{ ability, face, index }] : []));
    lists.set(iid, l);
    return l;
  };
  return { record, list };
});

/** The abilities of a permanent now; none for a card that isn't on the battlefield. */
export const abilitiesNow = (view: EngineView, behaviourOf: BehaviourOf, iid: string): readonly AbilityNow[] => field(view, behaviourOf).list(iid);

/** A permanent's record with what it was given and without what it lost; a card's own record elsewhere. */
export const recordNow = (view: EngineView, behaviourOf: BehaviourOf, iid: string): CardBehaviour | null => field(view, behaviourOf).record(iid);

/** The abilities of a spell: those of the part of its card that was cast; none for one cast face down (708.4). */
export function spellAbilities(table: TableState, behaviourOf: BehaviourOf, card: CardInstance, cast: { half?: 0 | 1 | 'fuse'; face?: number; alt?: string; faceDown?: unknown } | undefined): Ability[] {
  if (card.faceDown || cast?.faceDown) return [];
  const b = behaviourOf(defIdOf(card));
  const face = castPart(table.defs[defIdOf(card)], cast)?.face ?? card.faceIndex;
  // (A Room's two halves share a face of the record: each ability says which door it is behind.)
  return (b?.faces[face]?.abilities ?? []).filter((a) => !('door' in a) || a.door === undefined || cast?.half === undefined || cast.half === 'fuse' || a.door === cast.half);
}
