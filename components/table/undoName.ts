/**
 * What Undo would take back, in a word or two ("Bolt", "Turn 4"), for its button. Read from the board as this phone
 * sees it, before and after each change, so another player's hidden card is never named. Null: just "Undo".
 */
import { useRef } from 'react';

import type { TableState } from '@/game';
import { shownDef } from '@/game/faceDown';

import { stepName } from './steps';
import { tw } from './words';

const PUBLIC = ['battlefield', 'graveyard', 'exile', 'command'] as const;

function zones(s: TableState, me: number): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of s.players) {
    for (const z of PUBLIC) for (const id of p.zones[z] ?? []) out.set(id, `${p.seat}${z}`);
    if (p.seat === me) for (const id of p.zones.hand) out.set(id, `${p.seat}hand`);
  }
  return out;
}

const stackOf = (s: TableState) => (s.rules as { stack?: { items?: { id: string; source: { name: string } }[] } } | undefined)?.stack?.items ?? [];

function named(s: TableState, ids: string[]): string | null {
  const names = ids.filter((id) => !s.cards[id]?.faceDown).map((id) => shownDef(s, s.cards[id])?.name).filter((n): n is string => !!n);
  if (!names.length) return null;
  return names.length === 1 ? names[0] : tw('undo.more', { name: names[0], n: names.length - 1 });
}

export function undoName(before: TableState, after: TableState, me = 0): string | null {
  const had = new Set(stackOf(before).map((i) => i.id));
  const cast = stackOf(after).filter((i) => !had.has(i.id));
  if (cast.length) return cast[0].source.name;
  if (after.turn !== before.turn) return tw('undo.turn', { n: after.turn });
  if (after.step && after.step !== before.step) return stepName(after.step);
  const a = zones(before, me);
  const b = zones(after, me);
  // Drawn cards last: what was played or died says more.
  const moved = [...b].filter(([id, z]) => a.get(id) !== z).sort((x, y) => Number(x[1].endsWith('hand')) - Number(y[1].endsWith('hand'))).map(([id]) => id);
  const mv = named(after, moved);
  if (mv) return mv;
  const ids = [...b.keys()].filter((id) => before.cards[id] && after.cards[id] && before.cards[id] !== after.cards[id]);
  const turned = named(after, ids.filter((id) => before.cards[id].tapped !== after.cards[id].tapped));
  if (turned) return turned;
  if (after.players.some((p, i) => p.life !== before.players[i]?.life)) return tw('undo.life');
  return named(after, ids);
}

/** The name of the last step on this board; steps taken back leave the list. */
export function useUndoName(state: TableState): string | null {
  const steps = useRef<{ seq: number; what: string | null }[]>([]);
  const last = useRef(state);
  if (last.current !== state) {
    const prev = last.current;
    last.current = state;
    if (state.seq > prev.seq) steps.current = [...steps.current.slice(-49), { seq: state.seq, what: undoName(prev, state) ?? steps.current[steps.current.length - 1]?.what ?? null }]; // (the engine's own bookkeeping after a play keeps the play's name)
    else if (state.seq < prev.seq) steps.current = steps.current.filter((s) => s.seq <= state.seq);
  }
  const top = steps.current[steps.current.length - 1];
  return top?.what ?? null;
}
