/**
 * "Deal combat damage" was asked right before combat damage nobody has to divide, until 28 December 2026. It was never priority: everybody
 * had passed, and the engine refused every spell and ability while it was up. The scripts below lean on the button itself, each for the reason
 * given, so they alone are still played with that stop; every other play goes as the games go. Their facts are unchanged. ends.ts plays
 * every item both ways: the same end, and priority at the same moments.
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

const LEAN: Record<string, string> = {
  // The check reads the button's own words (who was about to deal how much to whom).
  words: 'R1-058 R1-094 R1-095 R1-109 R1-116 R1-123 R1-126 R1-127 R1-138 R1-146 R2-129 R3-122 R3-127 R3-134 R3-141 R5-065 R5-068 R5-069 R5-076 R6-182 R7b-087',
  // The check reads the table at a moment the script names after the button ("before damage is dealt").
  moment: 'R1-111 R2-068 R2-104 R2-195 R2-208 R3-099 R3-112 R3-113 R3-126 R3-165 R4-115 R4-125 R4-131 R4-135 R5-059 R5-061 R5-064 R5-109',
  // The script reads the table right after everybody passed, where the button stood; without it that is after damage.
  table: 'R1-034 R1-093 R1-108 R1-120 R1-125',
  // The script tells the damage steps apart by counting the questions, the button among them; it then divides 4 and 0 instead of 1 and 3.
  counts: 'R5-105',
  // The script says "go to main 2" and leaned on the button to stop on the way: the attacker's own later stops are passed over, as they asked.
  walks: 'R3-029 R6-013 R7a-148',
};
const leaning = new Set(Object.values(LEAN).flatMap((l) => l.split(' ')));
/** The play's script leans on the button (NO_PAUSE=1: play it without all the same). */
export const leansOnPause = (id: string) => !process.env.NO_PAUSE && leaning.has(id);

/** Plays with that stop. */
export function withPause<T>(play: () => T): T {
  beforeDamage.ask = ask;
  try { return play(); } finally { delete beforeDamage.ask; }
}
