/**
 * Does this ability need the combat that is going on: could it do nothing, or something else, one tap later in the second
 * main phase? Read from what its record says (never from a card's name), for the stop after combat damage (`stopsAfterDamage`
 * in live.ts): an ability that works as well in the main phase is no reason to stop there.
 *
 * It needs combat when the ability itself (a cost, a target, what it does, a mode, when it may be activated):
 *   - singles out attacking or blocking creatures (506.4: nothing is either once combat is over);
 *   - takes something out of combat, trades blocks, or ends the combat phase;
 *   - may be activated only during combat or one of its steps;
 *   - in the damage step alone: lasts "this combat", or makes something happen "at end of combat" (511.2: later in the turn
 *     that is the next combat's).
 * Abilities it gives to something else, or a token's, are that thing's own. What happened this turn ("if you attacked") is
 * as true in the main phase. "Can't be blocked", "must attack" and the like come too late after damage: not counted.
 *
 * What the reader left unread is judged by its words: one of those above, and it counts.
 */
import type { Ability } from '../behaviour/types';

const IN_COMBAT = new Set(['attacking', 'blocking', 'blocked', 'unblocked']);
const DOES = new Set(['remove_from_combat', 'trade_blocks', 'end_combat']);
const COMBAT_STEPS = new Set(['combat', 'declare_attackers', 'declare_blockers', 'combat_damage', 'end_combat']);
/** Somebody else's abilities, and what is remembered of the turn. */
const NOT_ITS_OWN = new Set(['abilities', 'token', 'thisTurn', 'event']);

/** The words of an ability nobody read. ("Can't be blocked" and "combat damage" say nothing of a creature in this combat.) */
export function wordsNeedCombat(text: string): boolean {
  return /\b(attacking|blocking|blocked|unblocked|combat)\b/i.test(text.replace(/\b(can't|can’t|cannot|must) be blocked\b|\bcombat damage\b|\b(additional|extra|each) combat\b/gi, ''));
}

export function needsCombat(a: Ability, step: 'combat_damage' | 'end_of_combat'): boolean {
  const walk = (x: unknown): boolean => {
    if (Array.isArray(x)) return x.some(walk);
    if (!x || typeof x !== 'object') return false;
    const o = x as Record<string, unknown>;
    if (o.kind === 'unparsed') return typeof o.text === 'string' && wordsNeedCombat(o.text);
    // ("Activate only if …", a condition the reader keeps as it is printed.)
    if (typeof o.restriction === 'string' && wordsNeedCombat(o.restriction)) return true;
    if (Array.isArray(o.is) && o.is.some((w) => IN_COMBAT.has(String(w)))) return true;
    if (DOES.has(String(o.kind))) return true;
    if (o.kind === 'step' && COMBAT_STEPS.has(String(o.step))) return true;
    if (step === 'combat_damage' && (o.duration === 'this_combat' || (o.on === 'step' && o.step === 'end_combat'))) return true;
    return Object.entries(o).some(([k, v]) => {
      // (Of what sets something off later, only "at end of combat" counts.)
      if (k === 'event') return step === 'combat_damage' && !!v && (v as { on?: string }).on === 'step' && (v as { step?: string }).step === 'end_combat';
      return !NOT_ITS_OWN.has(k) && walk(v);
    });
  };
  return walk(a);
}
