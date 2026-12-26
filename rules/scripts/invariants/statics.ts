/** The few rules cards give that change what the checks may expect (they can't lose, the legend rule is off…). */
import type { SeatId, TableState } from '@/game/types';
import { legendRuleOff, playerCant } from '@/rules/engine/restrictions';
import { anyStatic, liveStatics } from '@/rules/engine/statics';
import type { BehaviourOf } from '@/rules/engine/run';
import type { RulesOverlay } from '@/rules/state/overlay';

export function levelRules(table: TableState, overlay: RulesOverlay, behaviourOf: BehaviourOf) {
  const view = { table, overlay };
  const off = anyStatic(view, behaviourOf, 'legend_rule_off');
  return {
    cantLose: new Set<SeatId>(table.players.filter((p) => playerCant(view, behaviourOf, p.seat, ['lose'])).map((p) => p.seat)),
    legendOff: (iid: string) => off && legendRuleOff(view, behaviourOf, iid),
    lethalByPower: liveStatics(view, behaviourOf).some((s) => /lethal/.test(JSON.stringify(s.effect))),
  };
}
