/**
 * How long something lasts, in words (611.2a). One full table: a new duration doesn't compile until it has its words,
 * and nothing prints the code's own name for one.
 *
 * `you`: to the player whose effect it is, as the card says it ("this turn", "until your next turn").
 * `named`: to the whole table, in a note: "your next turn" is one player's, so that player is named.
 * `list`: in the list of what applies to a permanent ("+2/+2 from … · until end of turn"); components/table/stateWords.ts says these in Spanish.
 */
import type { Duration } from '../behaviour/types';

export type Lasting = Duration | 'end_of_next_turn' | 'resolution';
/** Whose effect it is, for everyone: "Ana's", "Ana", and the card it comes from. */
export interface Whose { whose: string; who: string; controls: string; source: string }

const row = (then: (o: Whose) => string, more: { you?: string; list?: string } = {}) => {
  const you = more.you ?? then({ whose: 'your', who: 'you', controls: 'control', source: 'this' });
  return { you, named: then, list: more.list ?? you.trim() };
};

export const DURATION_WORDS: Record<Lasting, ReturnType<typeof row>> = {
  end_of_turn: row(() => ' until end of turn', { you: ' this turn', list: 'until end of turn' }),
  this_combat: row(() => ' until end of combat', { you: ' this combat' }),
  // (No duration printed: it lasts, and nothing needs to be said, 611.2a.)
  permanent: row(() => ''),
  rest_of_game: row(() => ' for the rest of the game'),
  until_your_next_turn: row((o) => ` until ${o.whose} next turn`),
  until_end_of_your_next_turn: row((o) => ` until the end of ${o.whose} next turn`),
  end_of_next_turn: row((o) => ` until the end of ${o.whose} next turn`),
  until_your_next_end_step: row((o) => ` until ${o.whose} next end step`),
  while_source_on_battlefield: row((o) => ` for as long as ${o.source} remains on the battlefield`, { you: ' for as long as this is on the battlefield', list: 'while its source stays' }),
  while_you_control_source: row((o) => ` for as long as ${o.who} ${o.controls} ${o.source}`, { list: 'while its controller controls its source' }),
  // (502.3: the step it stays tapped in, not one it lasts until.)
  until_controllers_next_untap: row(() => " during its controller's next untap step", { you: " until its controller's next untap step is over" }),
  resolution: row(() => ' now'),
};

/** "This turn", "until your next turn" (with a space in front; '' when nothing is to be said). */
export const lastsWords = (d: string | undefined): string => (d === undefined ? '' : DURATION_WORDS[d as Lasting]?.you ?? '');
/** The same for a note the whole table reads: "until Ana's next turn". */
export const lastsNamed = (d: string, who: string, source: string): string => DURATION_WORDS[d as Lasting]?.named({ whose: `${who}'s`, who, controls: 'controls', source }) ?? '';
/** … of the player the sentence just named: "Ana may play it until the end of their next turn". */
export const lastsTheir = (d: string, source: string): string => (d === 'end_of_turn' || d === 'this_combat' ? lastsWords(d) : DURATION_WORDS[d as Lasting]?.named({ whose: 'their', who: 'they', controls: 'control', source }) ?? '');
/** How long a card may be played from where it is: with no end, for as long as it stays exiled. */
export const playWords = (d: string): string => (d === 'permanent' || d === 'rest_of_game' ? ' for as long as it stays exiled' : lastsWords(d));
/** … in the list of what applies to a permanent: "until end of turn". */
export const lastsListed = (d: string): string => DURATION_WORDS[d as Lasting]?.list ?? '';
