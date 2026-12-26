/**
 * Sagas (715) by the abilities they have now: a Saga that lost its chapter abilities, or isn't a Saga at the moment, gets
 * no lore counter and is never finished. One place for the counter it enters with (715.3a), the one of the main phase
 * (715.3c) and the sacrifice (704.5s).
 */
import { charsFor } from './characteristics';
import { withAllGranted } from './keywordAbilities';
import { hasType } from './objects';
import { isSaga, type BehaviourOf, type EngineView } from './run';
import type { StackItem } from '../stack/stack';

/** Is it a Saga now, with its abilities? */
export function worksAsSaga(view: EngineView, behaviourOf: BehaviourOf, iid: string): boolean {
  if (!isSaga(view.table, iid)) return false;
  const o = charsFor(view, behaviourOf)(iid);
  return !o || (hasType(o.typeLine, 'saga') && !o.noAbilities);
}

/** Its final chapter number (715.2d): 0 with no chapter ability (or when it is no Saga now), null when the engine doesn't know the card. */
export function finalChapter(view: EngineView, behaviourOf: BehaviourOf, iid: string): number | null {
  if (!isSaga(view.table, iid)) return 0;
  const o = charsFor(view, behaviourOf)(iid);
  if (o && !hasType(o.typeLine, 'saga')) return 0;
  const c = view.table.cards[iid], own = behaviourOf(c.copyOf ?? c.defId);
  if (!own) return o?.noAbilities ? 0 : null;
  const b = withAllGranted(view, behaviourOf, iid, own);
  return Math.max(0, ...(b?.faces[c.faceIndex]?.abilities ?? []).flatMap((a) => (a.kind === 'triggered' && a.event.on === 'chapter' ? a.event.chapters : [])));
}

/** Is this triggered ability on the stack (or about to be) a chapter ability of that Saga? One the engine can't look up counts as one. */
export function isChapterOf(i: Pick<StackItem, 'kind' | 'source' | 'ability'>, iid: string, own: ReturnType<BehaviourOf>): boolean {
  if (i.kind !== 'triggered' || i.source.iid !== iid) return false;
  const a = i.ability && own?.faces[i.ability.face]?.abilities[i.ability.index];
  return !a || (a.kind === 'triggered' && a.event.on === 'chapter');
}
