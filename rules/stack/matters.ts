/**
 * "Choose a creature type" as a permanent enters (614.12): what it is chosen for, said in the question: the permanent's own
 * abilities that speak of the choice (607.2d). They are told as effects, which every phone has words for.
 */
import type { Ability, Effect } from '../behaviour/types';
import { askKey, doing, type Ask, type AskParam } from './ask';
import { readersOf, type Gives } from './follows';
import type { Question } from './resolve';

const own = (en: string, key: string, params?: Record<string, AskParam>): { en: string; ask: Ask } => ({ en, ask: askKey(key, params) });

/** An ability as words every phone has: an effect (a rule, or "whenever …, …"), or a line of its own. Null for the ones with no such shape. */
function told(a: Ability): { en: string; ask: Ask } | null {
  const e = a.kind === 'static' ? { kind: 'rule', rule: a.effect, duration: 'permanent' } as Effect
    : a.kind === 'triggered' ? { kind: 'delayed', event: a.event, effects: a.effects, repeatsUntil: 'rest_of_game' } as unknown as Effect : null;
  if (e) { const x = doing([e]); return x.en ? { en: x.en, ask: askKey('do', { do: x }) } : null; }
  if (a.kind !== 'replacement') return null;
  // "If a triggered ability of another creature you control of the chosen type triggers, it triggers an additional time" (603.2d).
  if (a.effect.kind === 'multiply' && a.effect.what === 'triggers') return own('the triggered abilities of your other creatures of that type trigger an additional time', 'mattersTriggers');
  if (a.effect.kind === 'enters_with_counters' && typeof a.effect.what === 'object') return own(`your other creatures of that type enter with an additional ${a.effect.counter} counter`, 'mattersCounters', { counter: a.effect.counter });
  if (a.effect.kind === 'enters_with_counters') return own(`how many ${a.effect.counter} counters this enters with`, 'mattersOwnCounters', { counter: a.effect.counter });
  return null;
}

export function mattersFor<Q extends Question>(q: Q, abilities: readonly Ability[] | undefined, gives: Gives): Q {
  const readers = readersOf(abilities, new Set([gives]));
  if (!readers.length) return q;
  const uses = readers.flatMap((a) => told(a) ?? []);
  // (Never a list that looks whole and isn't: an ability with no words here is said to be there.)
  if (uses.length < readers.length) uses.push(uses.length ? own('other abilities printed on it', 'mattersMore') : own('what its printed abilities do', 'mattersCard'));
  return { ...q, text: `${q.text.replace(/\.$/, '')}. It matters for: ${uses.map((x) => x.en).join('; ')}.`, ask: q.ask ? askKey('mattersFor', { ask: { said: [q.ask], sep: '' }, do: { said: uses.map((x) => x.ask), sep: '; ' } }) : undefined };
}
