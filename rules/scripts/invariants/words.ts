/** What a player reads is made of words: no ids, no code, no empty numbers, in both languages, with the same numbers. */
import { describe } from '@/game/describe';
import type { TableState } from '@/game/types';
import type { Question } from '@/rules/stack/resolve';
import { type Check, type Step } from './types';

const CODE: [RegExp, string][] = [
  [/\bundefined\b|\bNaN\b|\[object|\bnull\b/, 'a hole'], [/\bc\d{1,5}\b(?!:)/, 'the id of a card'], [/\b[a-z]+_[a-z_]+\b/, 'a word of the code'],
  [/\{\{|\}\}|\$\{/, 'an unfilled blank'], [/[−-]0\b(?!\.)/, 'minus nothing'], [/ {2,}|\( *\)|: *$|, *,/, 'a missing word'], [/\b(token|oracle|basic):\S/, 'the id of a card'],
  [/\b(?!that\b)([A-Za-z]{3,}) \1\b/i, 'a word twice'],
];
/** A player alone at the table is called "You", and is spoken to as one (rules/stack/secondPerson.ts). */
const THIRD = /(?<![\p{L}"“])(?:You|Tú)(?:'s\b| (?!this\b|unless\b|as\b|always\b)(?:[a-z]+[^s\W]s|has|does|is|passes|chooses|loses|guesses|misses|doesn't|isn't|hasn't|wasn't|was)\b)/u;
export function odd(text: string): [string, string] | null {
  for (const [re, what] of CODE) { const m = re.exec(text); if (m && !(what === 'minus nothing' && /[−-]0\/|\/[−-]0/.test(text))) return [what, m[0]]; }
  return null;
}
/** Every text the step showed somebody, with where. */
export function textsOf(s: Step): [string, string][] {
  const out: [string, string][] = [];
  s.events.forEach((e, k) => { if (e.type !== 'rules' && e.type !== 'hand_note') out.push(['log', describe(s.tables[k] as TableState, e)]); });
  for (const n of s.now?.recent ?? []) out.push(['note', n]);
  for (const i of s.now?.stack.items ?? []) out.push(['stack', i.text]);
  if (s.now?.pending) {
    out.push(['question', s.now.pending.text]);
    const q: Question | undefined = s.now.private[String(s.now.pending.seat)]?.question;
    if (q) out.push(['question', q.text], ...optionsOf(q).map((o): [string, string] => ['option', o]));
  }
  return out;
}
export const optionsOf = (q: Question): string[] => (q.kind === 'choose_option' || q.kind === 'choose_modes' ? q.options : q.kind === 'order_items' ? q.items.map((i) => i.label) : q.kind === 'divide' ? q.parts.map((p) => p.label) : []);

export const readable: Check = {
  name: 'readable words',
  asserts: 'no log line, note, question, option or stack line shows a hole, an id, a word of the code, an unfilled blank, minus nothing, a missing word or "You casts"',
  rules: '(owner\'s rule: a line that would mislead is a fault)',
  run: (s, say) => {
    const names = new Set(Object.values(s.after.defs).map((d) => d.name));
    for (const [where, text] of textsOf(s)) {
      // (A card's own name may hold such a word twice.)
      let t = text;
      if (/\b([A-Za-z]{3,}) \1\b/i.test(t)) for (const n of names) if (t.includes(n)) t = t.split(n).join('X');
      // (In a question to somebody else "you" is that player, and "You" a name.)
      const other = (where === 'question' || where === 'option') && !/^(?:You|Tú)$/.test(s.after.players[s.now!.pending!.seat]?.name ?? '');
      const third = other ? null : THIRD.exec(t);
      if (third) say(`${where}: a verb or a possessive that doesn't go with "you"`, `"${text}" (${third[0]})`);
      const o = odd(t);
      if (o) say(`${where}: ${o[0]}`, `"${text}" (${o[1]})`);
    }
  },
};
