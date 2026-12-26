/**
 * An Aura on a player (303.4: "enchant player", "enchant opponent"): the player is remembered on it as its chosen player,
 * for a player is no permanent to be attached to. Why it can't stay there, judged like an Aura on a permanent.
 */
import type { SeatId } from '@/game/types';
import type { ObjInfo } from './objects';
import { playerQualities, qualityHit, qualityWords, sourceOf } from './protection';
import type { BehaviourOf, EngineView } from './run';

/** Remembered on an Aura that came off its player (704.5p): it is asked for no new one, for it never enters again (303.4f). */
export const CAME_OFF = 'unattached';

export type OffPlayer = { why: string; to: 'graveyard' | 'unattach'; rule: string } | null;

/** `enchants`: what its enchant ability says, or null when it has none (a permanent that only chose a player). */
export function offPlayer(view: EngineView, behaviourOf: BehaviourOf, aura: ObjInfo, seat: SeatId, enchants: 'player' | 'opponent' | null): OffPlayer {
  const [types, subs = ''] = aura.typeLine.split(' — ');
  const isAura = /\bAura\b/.test(subs);
  if (!isAura) return enchants ? { why: "it is neither an Aura nor an Equipment now (704.5p)", to: 'unattach', rule: '704.5p' } : null;
  // (An Aura that is on a permanent, or that only remembers a player, isn't asked about here.)
  if (/\bcreature\b/i.test(types)) return { why: "an Aura that's also a creature can't enchant anything (303.4d)", to: 'graveyard', rule: '704.5m' };
  const hit = qualityHit(playerQualities(view, behaviourOf, seat), sourceOf(aura), seat);
  const name = view.table.players[seat]?.name ?? 'that player';
  if (hit) return { why: `${name} has protection from ${qualityWords(hit)} (702.16c)`, to: 'graveyard', rule: '704.5m' };
  if (enchants === 'opponent' && aura.controller === seat) return { why: `it enchants only an opponent of its controller, and ${name} controls it (303.4c)`, to: 'graveyard', rule: '704.5m' };
  return null;
}
