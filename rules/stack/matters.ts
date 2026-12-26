/**
 * "Choose a creature type" as a permanent enters (614.12): what it is chosen for, said in the question: the permanent's own
 * abilities that speak of the choice (607.2d). They are told as effects, which every phone has words for.
 */
import type { Ability, Effect } from '../behaviour/types';
import { askKey, doing } from './ask';
import { readersOf, type Gives } from './follows';
import type { Question } from './resolve';

/** An ability as an effect the words know: a rule, or "whenever …, …". Null for the ones with no such shape (an activated ability is on the card). */
const told = (a: Ability): Effect | null => (a.kind === 'static' ? { kind: 'rule', rule: a.effect, duration: 'permanent' } as Effect
  : a.kind === 'triggered' ? { kind: 'delayed', event: a.event, effects: a.effects, repeatsUntil: 'rest_of_game' } as unknown as Effect : null);

export function mattersFor<Q extends Question>(q: Q, abilities: readonly Ability[] | undefined, gives: Gives): Q {
  const uses = readersOf(abilities, new Set([gives])).flatMap((a) => { const e = told(a); return e ? [doing([e])] : []; }).filter((x) => x.en);
  if (!uses.length) return q;
  return { ...q, text: `${q.text.replace(/\.$/, '')}. It matters for: ${uses.map((x) => x.en).join('; ')}.`, ask: q.ask ? askKey('mattersFor', { ask: { said: [q.ask], sep: '' }, do: { said: uses.map((x) => askKey('do', { do: x })), sep: '; ' } }) : undefined };
}
