/**
 * When a permanent leaves the battlefield, every ability that speaks of it keeps what it last was (608.2h, 113.7a):
 * the ones on the stack, the ones waiting to go there, and the ones this very step set off. One marking for all of
 * them, so none is left reading the card with its id: that is a new object (400.7).
 */
import type { CastInfo } from '@/game/types';
import { lastKnown } from '../state/lastKnown';
import type { SourceLeft } from '../state/delayed';
import type { TriggerContext } from './stack';
import type { GameEvent, Triggered } from './triggers';

type Leaves = Extract<GameEvent, { kind: 'leaves' }>;
/** One permanent leaving, with what only the engine's records knew of it as it did. */
export interface Leaving {
  event: Leaves;
  /** When it was, in the turn's memory. */
  when?: SourceLeft;
  cast?: CastInfo;
  /** The cards it had exiled (607.2a). */
  held: string[];
}

/** The context of an ability (never a spell's) after `l` left. `source`: is the ability's own source looked at too. */
export function markContext(context: TriggerContext | undefined, sourceIid: string | null, l: Leaving, source = true): TriggerContext | undefined {
  const iid = l.event.obj.iid;
  if (!iid) return context;
  let c = context;
  // "It", "them": not one whose card has moved on since it triggered, nor the one its own event took away (that is known already).
  if (c && !c.gone?.includes(iid)) {
    const one = c.iid === iid && !c.lki, many = !!c.iids?.includes(iid) && !c.lkis?.[iid];
    if (one || many) {
      const was = lastKnown(l.event.obj);
      c = { ...c, ...(one ? { lki: was } : {}), ...(many ? { lkis: { ...(c.lkis ?? {}), [iid]: was } } : {}), left: [...new Set([...(c.left ?? []), iid])] };
    }
  }
  // "This". (A trigger about its own source leaving has it as `lki`.)
  if (source && sourceIid === iid && !c?.srcLki && !(context?.iid === iid && context.lki)) {
    c = { ...(l.held.length ? { exiledWith: l.held } : {}), ...(c ?? {}), srcLki: { ...lastKnown(l.event.obj), ...(l.cast ? { cast: l.cast } : {}) }, ...(l.when ? { srcLeft: l.when } : {}) };
  }
  return c;
}

/** Events about a card that isn't a permanent: what leaves the battlefield later with its id isn't that card. */
const OF_A_CARD = new Set<GameEvent['kind']>(['discards', 'cycled', 'milled', 'left_graveyard', 'to_graveyard', 'to_command', 'cast']);

/**
 * A trigger this same step set off: what left after its event (a creature that died to a state-based action before the
 * ability reached the stack), and a source that left along with the event it looks back at (603.10a).
 * `inPlay`: is that card on the battlefield now.
 */
export function markFound(t: Triggered, happened: readonly GameEvent[], leaving: readonly Leaving[], inPlay: (iid: string) => boolean): Triggered {
  if (!leaving.length) return t;
  const at = happened.indexOf(t.event);
  let context = t.context;
  for (const l of leaving) {
    const iid = l.event.obj.iid!, k = happened.indexOf(l.event);
    if (iid !== t.sourceIid && iid !== context.iid && !context.iids?.includes(iid)) continue;
    // (Set off by what a resolution did, not by one of these events: only what is gone for good is known to have left.)
    if (at < 0 ? inPlay(iid) : k < at && happened.slice(k, at + 1).some((e) => e.kind === 'enters' && e.obj.iid === iid)) continue;
    const about = 'obj' in t.event && t.event.obj?.iid === iid;
    const after = k > at;
    // An event before it that took "it" away is no news to a trigger that found the card where it went (400.7e).
    const objects = after && !(about && OF_A_CARD.has(t.event.kind)) && at >= 0;
    const marked = markContext(objects ? context : { ...context, iid: undefined, iids: undefined }, t.sourceIid, l, !(about && context.lki));
    context = objects ? marked! : { ...marked, iid: context.iid, iids: context.iids };
  }
  return context === t.context ? t : { ...t, context: clean(context) };
}
const clean = (c: TriggerContext): TriggerContext => Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined)) as TriggerContext;
