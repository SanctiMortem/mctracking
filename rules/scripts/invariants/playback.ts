/** A recorded game or scene of the replay library, played again step by step with the checks watching. */
import { apply } from '@/game/core';
import type { TableState } from '@/game/types';
import { bare, patched, type LogEntry } from '@/components/table/soloLogFormat';
import { rngOf } from '@/rules/ai/types';
import { rulesStep } from '@/rules/engine/live';
import { behaviourOfGame, logOf, type Game } from '../replay/library';
import type { readCards } from '../replay/library';
import { unhurried } from '../replay/record';
import { Watch, type Check, type Violation } from './index';

export function watchGame(g: Game, cards: ReturnType<typeof readCards>, checks: Check[], every: number, tell: (line: number, found: Violation[], /** Not a step: what was still waiting as the watching ended. */ over?: boolean) => void): void {
  const behaviourOf = behaviourOfGame(g, cards), log = logOf(g, cards), w = new Watch(behaviourOf, checks, every);
  let t = log.header.table as TableState, base = t;
  g.entries.forEach((e: LogEntry, i) => {
    if (e.k === 'do' || e.k === 'ev') {
      const r = e.k === 'do' && !e.ev ? unhurried(() => rulesStep(t, e.a!, behaviourOf, rngOf(e.seed ?? 0))) : { events: e.ev ?? [] };
      const after = r.events.reduce(apply, t);
      tell(i + 2, unhurried(() => w.step(t, e.k === 'do' ? e.a! : null, r.events, after)));
      t = after;
    } else tell(i + 2, unhurried(() => w.jump()), true);
    if (e.key) { const exact = patched(e.key.from === 'start' ? (bare(log.header.table as TableState) as TableState) : base, e.key.diff) as TableState; base = exact; if (e.k !== 'do' && e.k !== 'ev') t = exact; }
  });
  tell(g.entries.length + 2, unhurried(() => w.end()), true);
}
