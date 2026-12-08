/**
 * "Can't" rules about players (static abilities and effects that last a while): "your life total
 * can't change", "players can't gain life", "you can't lose the game", "your opponents can't cast
 * spells". One place to ask, so every part of the engine gives the same answer.
 */
import type { SeatId } from '@/game/types';
import type { StaticEffect, Who } from '../behaviour/types';
import type { BehaviourOf, EngineView } from './run';
import { activeStatics, type ActiveStatic } from './statics';

type CantAction = Extract<StaticEffect, { kind: 'cant' }>['action'];

/** Does a static's `who` (from its controller's point of view) cover this seat? */
export function whoCoversSeat(who: Who | undefined, seat: SeatId, controller: SeatId): boolean {
  switch (who) {
    case 'you': return seat === controller;
    case 'each_opponent': case 'any_opponent': case 'target_opponent': return seat !== controller;
    case 'each_player': return true;
    case 'each_other_player': return seat !== controller;
    default: return false;
  }
}

/** The rule that stops `seat` from doing `action` right now (the first one), or null. */
export function playerCant(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, actions: CantAction[]): ActiveStatic | null {
  for (const s of activeStatics(view, behaviourOf)) {
    const e = s.effect;
    if (e.kind !== 'cant' || e.what || !e.who || !actions.includes(e.action) || !s.certain) continue;
    if (e.during === 'your_turn' && view.table.activeSeat !== s.controller) continue;
    if (e.during === 'opponents_turns' && view.table.activeSeat === s.controller) continue;
    if (whoCoversSeat(e.who, seat, s.controller)) return s;
  }
  return null;
}

/** What made the rule, in words, for a note. */
export function ruleSource(view: EngineView, s: ActiveStatic): string {
  const c = s.sourceIid ? view.table.cards[s.sourceIid] : undefined;
  return (c && view.table.defs[c.defId]?.name) || 'an effect';
}
