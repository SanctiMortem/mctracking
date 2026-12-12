/**
 * Auto-pass, phase 1 (docs/AUTO_PASS_DESIGN.md §2.3, defaults only): could this player usefully
 * act now, as far as the catalog knows? It errs toward yes: a false yes costs one tap, a false no
 * costs a lost response. The engine passes for a player only when the answer is a sure no.
 *
 * A player can act when any of these holds:
 *   - a card in hand or in the command zone is an instant, has flash, or is given flash
 *   - a card in hand has an ability that works from the hand (cycling, channel, ninjutsu…)
 *   - a permanent they control has a non-mana activated ability without a sorcery-speed limit
 *     (and, when it costs {T}, the permanent is untapped)
 *   - a card in their graveyard has flashback or an ability that works from there
 *   - a card or ability the engine can't read could be any of the above
 * Mana isn't counted (pools aren't tracked): having the card is enough.
 */
import { loyaltyAnyTime } from './timing';
import type { SeatId } from '@/game/types';
import type { Ability, CardBehaviour } from '../behaviour/types';
import { hasFlash } from './timing';
import { charsFor, summoningSick } from './characteristics';
import { activatesAsThoughHaste } from './restrictions';
import type { BehaviourOf, EngineView } from './run';

const FROM_HAND = new Set(['cycling', 'channel', 'ninjutsu', 'commander ninjutsu', 'forecast', 'transfigure', 'bloodrush', 'plainscycling', 'islandcycling', 'swampcycling', 'mountaincycling', 'forestcycling', 'landcycling', 'basic landcycling', 'typecycling', 'wizardcycling', 'slivercycling']);
const FROM_GRAVEYARD = new Set(['flashback', 'jump-start', 'retrace', 'aftermath', 'scavenge', 'embalm', 'eternalize', 'encore', 'unearth', 'escape', 'disturb']);

/** An ability the engine couldn't read that looks like "cost: effect" (it might be activatable). */
const unreadActivated = (a: Ability) => a.kind === 'unparsed' && /^[^"“]*?:\s/.test(a.text) && !/^(When|Whenever|At)\b/.test(a.text);

function abilitiesOf(b: CardBehaviour | null, face: number): Ability[] {
  return b?.faces[face]?.abilities ?? b?.faces[0]?.abilities ?? [];
}

/**
 * `publicOnly`: only what every player can see (the table, graveyards, command zones): the hand is not
 * looked at, so a stop decided this way tells nobody what the hand holds (AUTO_PASS_DESIGN §5.1).
 */
export function canAct(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, opts: { publicOnly?: boolean } = {}): boolean {
  const { table } = view;
  const me = table.players[seat];
  if (!me || me.lost) return false;
  const bOf = (iid: string) => {
    const c = table.cards[iid];
    return c ? behaviourOf(c.copyOf ?? c.defId) : null;
  };
  const front = (iid: string) => (table.defs[table.cards[iid]?.defId]?.typeLine ?? '').split(' — ')[0];
  let charsMemo: ReturnType<typeof charsFor> | null = null;
  const chars = () => (charsMemo ??= charsFor(view, behaviourOf));

  for (const iid of [...(opts.publicOnly ? [] : me.zones.hand), ...me.zones.command]) {
    if (/\bInstant\b/.test(front(iid)) || hasFlash(view, behaviourOf, seat, iid)) return true;
    const abilities = abilitiesOf(bOf(iid), 0);
    if (abilities.some((a) => (a.kind === 'keyword' && FROM_HAND.has(a.name.toLowerCase())) || (a.kind === 'activated' && a.zone === 'hand'))) return true;
    // Commanders in the command zone count only for instant speed (above).
  }
  for (const iid of me.zones.graveyard) {
    const abilities = abilitiesOf(bOf(iid), 0);
    if (abilities.some((a) => (a.kind === 'keyword' && FROM_GRAVEYARD.has(a.name.toLowerCase())) || (a.kind === 'activated' && a.zone === 'graveyard' && a.timing !== 'sorcery'))) return true;
  }
  for (const p of table.players) {
    for (const iid of p.zones.battlefield) {
      const c = table.cards[iid];
      if (!c || c.controller !== seat) continue;
      for (const a of abilitiesOf(bOf(iid), c.faceIndex)) {
        if (unreadActivated(a)) return true;
        if (a.kind !== 'activated' || a.isManaAbility || a.timing === 'sorcery') continue;
        if ((a.zone ?? 'battlefield') !== 'battlefield') continue;
        if (a.costs.some((x) => x.kind === 'loyalty') && !loyaltyAnyTime(view, behaviourOf, seat, iid)) continue; // 606.3: sorcery speed, unless a static lifts it
        if (a.costs.some((x) => x.kind === 'tap') && c.tapped) continue;
        // 302.6: a summoning-sick creature can't pay {T} or {Q}.
        if (a.costs.some((x) => x.kind === 'tap' || x.kind === 'untap') && summoningSick(view, chars(), iid) && !activatesAsThoughHaste(view, behaviourOf, iid)) continue;
        return true;
      }
    }
  }
  return false;
}
