/**
 * The words around a state on a card or a player, in the app's language: how long it lasts, how many
 * counters, where it comes from. The engine keeps durations as codes ("end_of_turn") or as its own English
 * ("until end of turn"); both are read here. Card names and keywords stay as the cards print them.
 */
import type { Continuous } from '@/rules/state/overlay';

import { tw, twHas } from './words';

const ENGLISH: Record<string, string> = {
  'until end of turn': 'end_of_turn', 'until your next turn': 'until_your_next_turn', 'until the end of your next turn': 'until_end_of_your_next_turn',
  'this combat': 'this_combat', 'while its source stays': 'while_source_on_battlefield', 'while its controller controls its source': 'while_you_control_source',
  'until your next end step': 'until_your_next_end_step', 'for the rest of the game': 'rest_of_game',
};

/** "until end of turn": a duration, from the engine's code or its English. '' for one that never ends. */
export function untilWords(u: unknown): string {
  if (typeof u !== 'string' || !u || u === 'permanent') return '';
  const code = ENGLISH[u] ?? u;
  return twHas(`until.${code}`) ? tw(`until.${code}`) : u.replace(/_/g, ' ');
}

/** `table.<key>` or, for one of something, `table.<key>_one`. */
export const twn = (key: string, n: number, vars: Record<string, string | number> = {}): string => tw(n === 1 && twHas(`${key}_one`) ? `${key}_one` : key, { n, ...vars });

/** A counter's name on its own ("escudo"), and after the word counter ("contador de escudo"). They stay in English, as the cards print them, but for the two the app names itself: shield and stun. */
export const counterLabel = (kind: string): string => (/^(shield|stun)$/i.test(kind) ? tw(`counterKind.${kind.toLowerCase()}.label`) : kind);
export const counterKind = (kind: string): string => (/^(shield|stun)$/i.test(kind) ? tw(`counterKind.${kind.toLowerCase()}.of`) : kind);

/** "3 +1/+1 counters", "1 energy counter". */
export const counterWords = (n: number, kind: string): string => twn('st.counters', n, { kind: counterKind(kind) });

/** "from Glorious Anthem"; the engine's own "an effect" in the app's language. */
export const fromWords = (source: string): string => tw('status.from', { name: sourceWords(source) });

/** What a state comes from: a card's name as it is, or one of the engine's own sources ("a flying counter", "suspected") in the app's language. */
export function sourceWords(source: string): string {
  const own: Record<string, string> = { 'an effect': 'layered.anEffect', 'a static ability': 'sc.src.static', suspected: 'sc.src.suspected', 'face down': 'sc.src.faceDown' };
  if (own[source]) return tw(own[source]);
  const counter = /^a ([a-z ]+) counter$/.exec(source);
  return counter ? tw('sc.src.counter', { kind: counter[1] }) : source;
}

/** What a one-shot effect on a permanent is, for the row that ends it ("a regeneration shield"). The engine's own English is for its log. */
export function effectKind(e: Continuous): string {
  if (e.kind === 'grant') {
    if (e.keywords.length) return e.keywords.join(', ');
    if (e.removeAll) return tw('sc.kind.loseAll');
    if (e.remove?.length) return tw('sc.loses', { keyword: e.remove.join(', ') });
  }
  return tw(`sc.kind.${/^exile_/.test(e.kind) ? 'exile' : e.kind}`);
}

/** A choice kept on a card ("green", "creature"): colours and card types have words, the rest are names as printed. */
export function choiceValue(key: string, value: string): string {
  const colour: Record<string, string> = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green', C: 'colourless', colorless: 'colourless' };
  const v = key === 'color' ? `layeredColour.${colour[value] ?? value.toLowerCase()}` : key === 'card_type' ? `st.cardType.${value.toLowerCase()}` : '';
  const said = v && twHas(v) ? tw(v) : value;
  return said ? said.charAt(0).toUpperCase() + said.slice(1) : said;
}
