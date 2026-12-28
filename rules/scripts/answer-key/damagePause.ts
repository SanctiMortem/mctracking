/**
 * The judged plays stop right before combat damage that nobody has to divide, as every game did until 28 December 2026 ("Deal combat
 * damage"): some of their checks read the table at that moment. The games themselves ask nothing there, and how a play ends is the
 * same either way (ends.ts plays every item both ways and compares).
 */
import { damageAsk, damagePlan, damageWords, plannedDamage } from '../../engine/combat';
import { beforeDamage } from '../../engine/live';
import { askKey } from '../../stack/ask';

const ask: NonNullable<typeof beforeDamage.ask> = (view, behaviourOf, chars, name, seatName) => {
  const plan = damagePlan(view, behaviourOf, { chars }), lines = plannedDamage(view, behaviourOf, { chars });
  return !plan.lines.length ? null : {
    kind: 'choose_option', seat: view.overlay.combat!.attackingSeat, options: ['Deal combat damage'],
    text: `Combat damage${plan.firstStrike ? ' (first strike)' : ''}: ${lines.map((l) => damageWords(l, name, seatName)).join(' · ')}`,
    ask: askKey(plan.firstStrike ? 'combatFirst' : 'combatDamage', { lines: { said: lines.map((l) => damageAsk(l, name, seatName)), sep: ' · ' } }), optionAsks: [askKey('opt.dealDamage')],
  };
};

/** Plays with that stop. */
export function withPause<T>(play: () => T): T {
  beforeDamage.ask = ask;
  try { return play(); } finally { delete beforeDamage.ask; }
}
