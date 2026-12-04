/**
 * A permanent's characteristics right now (rule 613): types, power and
 * toughness, keywords, colours, controller. This file starts with printed
 * values + counters + one-shot pumps; the layer system builds on it.
 */
import type { TableState } from '@/game/types';
import { currentPT } from '../state/overlay';
import { objInfo, type ObjInfo } from './objects';
import type { BehaviourOf, EngineView } from './run';

export interface Chars extends ObjInfo {
  iid: string;
  power?: number;
  toughness?: number;
  keywords: string[];
  colors: string[];
}

export type CharsOf = (iid: string) => Chars | null;

/** Printed keywords of the face that's up. */
export function printedKeywords(table: TableState, behaviourOf: BehaviourOf, iid: string): string[] {
  const c = table.cards[iid];
  const b = c && behaviourOf(c.defId);
  return b ? (b.faces[c.faceIndex]?.abilities ?? []).flatMap((a) => (a.kind === 'keyword' ? [a.name.toLowerCase()] : [])) : [];
}

export function basicChars(view: EngineView, behaviourOf: BehaviourOf): CharsOf {
  return (iid) => {
    const { table, overlay } = view;
    const c = table.cards[iid];
    if (!c) return null;
    const pt = currentPT(c, table.defs[c.defId], overlay);
    const o = objInfo(table, iid, { pt, keywords: printedKeywords(table, behaviourOf, iid) })!;
    return { ...o, iid, keywords: o.keywords ?? [], colors: table.defs[c.defId]?.colors ?? [] };
  };
}
