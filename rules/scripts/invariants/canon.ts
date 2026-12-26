/** A table said without what doesn't count: which id a new object got, how the battlefield is laid out, which effect is first in a list. */
import type { SeatId, TableState } from '@/game/types';
import { computeChars } from '@/rules/engine/characteristics';
import { snapshotOf } from '@/rules/engine/live';
import type { BehaviourOf } from '@/rules/engine/run';

/** Every object by what it is, not by its id. */
export function things(t: TableState, behaviourOf: BehaviourOf): string[] {
  const s = snapshotOf(t), chars = s ? computeChars({ table: t, overlay: s.overlay }, behaviourOf) : null;
  const out: string[] = [];
  const name = (iid: string | null | undefined): string => { const c = iid ? t.cards[iid] : undefined; return c ? `${t.defs[c.copyOf ?? c.defId]?.name}${c.isToken ? '*' : ''}` : '-'; };
  for (const p of t.players) {
    out.push(`${p.name}: life ${p.life}, poison ${p.poison}, ${JSON.stringify(p.counters ?? {})}${p.lost ? ', out' : ''}`);
    for (const [z, list] of Object.entries(p.zones) as [string, string[]][]) for (const iid of list) {
      const c = t.cards[iid];
      if (!c) continue;
      if (z !== 'battlefield') { out.push(`${p.name} ${z}: ${name(iid)}`); continue; }
      const o = chars?.of(iid) as { power?: number; toughness?: number; typeLine?: string; keywords?: string[] } | undefined;
      out.push(`${t.players[c.controller]?.name} controls ${name(iid)}${c.tapped ? ' tapped' : ''}${c.faceDown ? ' face down' : ''}${c.faceIndex ? ' back' : ''} ${JSON.stringify(Object.entries(c.counters).filter(([, n]) => n).sort())} on ${name(c.attachedTo)} ${o?.power ?? ''}/${o?.toughness ?? ''} ${o?.typeLine ?? ''} ${[...(o?.keywords ?? [])].sort().join()} ${JSON.stringify(Object.entries(c.chosen ?? {}).filter(([, v]) => !/^c\d+$/.test(v)).sort())} damage ${s?.overlay.damage[iid] ?? 0}`);
    }
  }
  for (const [k, m] of Object.entries(s?.pool ?? {})) if (Object.values(m ?? {}).some(Boolean)) out.push(`mana of ${t.players[Number(k)].name}: ${JSON.stringify(Object.entries(m).filter(([, n]) => n).sort())}`);
  return out.sort();
}
export function whatsNext(t: TableState): string[] {
  const s = snapshotOf(t);
  const who = (x: unknown): string => { const o = x as { iid?: string; seat?: SeatId; stackId?: string }; return o.iid ? t.defs[t.cards[o.iid]?.copyOf ?? t.cards[o.iid]?.defId ?? '']?.name ?? '?' : o.seat !== undefined ? t.players[o.seat]?.name : 'a spell or ability'; };
  return [`${t.turn} ${t.step} priority ${s?.stack.priority}`, `asked: ${s?.pending ? `${s.pending.seat} ${s.pending.text}` : '-'}`, ...(s?.stack.items ?? []).map((i) => `on the stack: ${i.controller} ${i.text} ${Object.values(i.targets).flat().map(who).sort().join()}`).sort()];
}
export const canon = (t: TableState, b: BehaviourOf): string[] => [...things(t, b), ...whatsNext(t)];

/** The first things only one of the two has. */
export function apart(a: string[], b: string[]): string | null {
  const left = [...b], only: string[] = [];
  for (const x of a) { const i = left.indexOf(x); if (i >= 0) left.splice(i, 1); else only.push(x); }
  return only.length || left.length ? `${only.slice(0, 3).join(' + ') || 'nothing'} | against | ${left.slice(0, 3).join(' + ') || 'nothing'}` : null;
}
